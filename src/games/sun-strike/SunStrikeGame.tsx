import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Award, RotateCcw } from 'lucide-react';
import type { GameComponentProps } from '../../engine/types';
import { consumePendingInvite, type MpChatMessage } from '../../engine/mpUtils';
import { loadMpProfile, saveMpProfile } from '../../engine/mpProfile';
import { strikeAudio } from './audio';
import { ArsenalAndSettingsModal } from './components/ArsenalAndSettingsModal';
import { BuyMenuModal } from './components/BuyMenuModal';
import { Strike3DViewport } from './components/Strike3DViewport';
import { StrikeHud } from './components/StrikeHud';
import { StrikeLobby } from './components/StrikeLobby';
import { Cs2PremierRatingBadge, CtCrestIcon, TCrestIcon } from './components/Cs2Icons';
import { StrikeMpClient } from './multiplayer';
import { stepPlayerPhysics } from './physics';
import { loadStrikeSave, saveStrikeSave, unlockWeaponSkin } from './save';
import { StrikeSimulation } from './simulation';
import { getRankForElo } from './skins';
import type {
  BotDifficulty,
  EquippedSlot,
  SkinId,
  StrikeGameState,
  StrikeMatchConfig,
  StrikeMode,
  StrikePlayerInput,
  StrikeRoomListing,
  StrikeRoomState,
  StrikeSaveData,
  StrikeUserSettings,
  TeamId,
  WeaponId,
} from './types';
import { WEAPONS } from './weapons';

export const SunStrikeGame: React.FC<GameComponentProps> = ({ onExitToPortal }) => {
  const [save, setSave] = useState<StrikeSaveData>(() => loadStrikeSave());
  const [playerName, setPlayerName] = useState(() => loadMpProfile().name || 'Operatör');
  const [screen, setScreen] = useState<'lobby' | 'game'>('lobby');
  const [uiState, setUiState] = useState<StrikeGameState | null>(null);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [showBuyMenu, setShowBuyMenu] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [showRadio, setShowRadio] = useState(false);
  const [modalTab, setModalTab] = useState<'arsenal' | 'settings' | null>(null);
  const [assetsLoaded, setAssetsLoaded] = useState(false);
  const [hitmarker, setHitmarker] = useState<{ at: number; head: boolean }>({ at: -10, head: false });
  const [spectateIndex, setSpectateIndex] = useState(0);
  const [multiKill, setMultiKill] = useState<{ streak: number; at: number; headshot: boolean } | null>(null);

  // Multiplayer state
  const [mpConnected, setMpConnected] = useState(false);
  const [mpPingMs, setMpPingMs] = useState<number | null>(null);
  const [mpP2PActive, setMpP2PActive] = useState(false);
  const [mpLocalHost, setMpLocalHost] = useState('');
  const [mpPlayerId, setMpPlayerId] = useState('local_player');
  const [mpRooms, setMpRooms] = useState<StrikeRoomListing[]>([]);
  const [mpRoom, setMpRoom] = useState<StrikeRoomState | null>(null);
  const [mpChat, setMpChat] = useState<MpChatMessage[]>([]);
  const [mpError, setMpError] = useState<string | null>(null);
  const [isMpMatch, setIsMpMatch] = useState(false);

  const simRef = useRef<StrikeSimulation | null>(null);
  const stateRef = useRef<StrikeGameState | null>(null);
  const mpClientRef = useRef<StrikeMpClient | null>(null);
  const mpRoomRef = useRef<StrikeRoomState | null>(null);
  const mpPlayerIdRef = useRef('local_player');
  const isMpMatchRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const saveRef = useRef(save);
  const showBuyRef = useRef(showBuyMenu);
  const modalTabRef = useRef(modalTab);

  // Local input refs (read at 60Hz with zero React re-render overhead!)
  const keysRef = useRef<Set<string>>(new Set());
  const mouseDownRef = useRef({ left: false, right: false });
  const lookRef = useRef({ yaw: 0, pitch: 0, initialized: false });
  const pendingSlotRef = useRef<EquippedSlot | undefined>(undefined);
  const pendingQuickSwitchRef = useRef(false);
  const pendingBuyRef = useRef<StrikePlayerInput['buyItem']>(undefined);
  const pendingRadioRef = useRef<string | undefined>(undefined);
  const processedAudioEvRef = useRef(0);
  const lastC4BeepAtRef = useRef(0);
  const matchSavedRef = useRef(false);

  useEffect(() => {
    saveRef.current = save;
    strikeAudio.setVolume(save.settings.volume);
  }, [save]);
  useEffect(() => {
    showBuyRef.current = showBuyMenu;
  }, [showBuyMenu]);
  useEffect(() => {
    modalTabRef.current = modalTab;
  }, [modalTab]);
  useEffect(() => {
    mpRoomRef.current = mpRoom;
  }, [mpRoom]);
  useEffect(() => {
    mpPlayerIdRef.current = mpPlayerId;
  }, [mpPlayerId]);
  useEffect(() => {
    isMpMatchRef.current = isMpMatch;
  }, [isMpMatch]);

  const handleChangeName = (next: string) => {
    setPlayerName(next);
    const prof = loadMpProfile();
    saveMpProfile({ ...prof, name: next || 'Operatör' });
  };

  const handleUpdateSettings = (next: StrikeUserSettings) => {
    setSave((prev) => {
      const updated = { ...prev, settings: next };
      saveStrikeSave(updated);
      return updated;
    });
  };

  const handleUnlockOrEquipSkin = (weaponId: WeaponId, skinId: SkinId, cost: number) => {
    strikeAudio.playUiClick();
    setSave((prev) => {
      const next = unlockWeaponSkin(prev, weaponId, skinId, cost);
      saveStrikeSave(next);
      // Apply live to current player in match if active
      if (simRef.current) {
        const me = simRef.current.state.players.find((p) => p.id === mpPlayerIdRef.current || p.isLocal);
        if (me) me.equippedSkins = { ...next.equippedSkins };
      }
      return next;
    });
  };

  const startMatchWithConfig = useCallback(
    (
      config: StrikeMatchConfig,
      humanRoster?: Array<{ id: string; name: string; team: TeamId; equippedSkins?: Partial<Record<WeaponId, SkinId>> }>,
    ) => {
      matchSavedRef.current = false;
      processedAudioEvRef.current = 0;
      lastC4BeepAtRef.current = 0;
      pendingQuickSwitchRef.current = false;
      mpClientRef.current?.resetMatchSync();
      lookRef.current.initialized = false;
      setSpectateIndex(0);
      setMultiKill(null);
      setShowBuyMenu(false);
      setShowRadio(false);
      setShowScoreboard(false);
      setModalTab(null);
      setIsMpMatch(config.isMultiplayer);

      if (!config.isMultiplayer || config.isHost) {
        const sim = new StrikeSimulation(config, humanRoster);
        simRef.current = sim;
        stateRef.current = sim.state;
        setUiState({ ...sim.state });
      } else {
        simRef.current = null;
        stateRef.current = null;
        setUiState(null);
      }
      setScreen('game');
    },
    [],
  );

  // Connect /ws/strike multiplayer client once
  useEffect(() => {
    const client = new StrikeMpClient({
      onConnectChange: setMpConnected,
      onWelcome: (pid, host) => {
        setMpPlayerId(pid);
        if (host) setMpLocalHost(host);
        const inv = consumePendingInvite('sun-strike-2');
        if (inv) {
          if (inv.host) client.setServerHost(inv.host);
          client.joinRoom(inv.code, loadMpProfile().name || 'Operatör', inv.password ?? '', inv.spectator);
        }
      },
      onRoomsList: (rooms, host) => {
        setMpRooms(rooms);
        if (host) setMpLocalHost(host);
      },
      onRoomState: (room) => {
        setMpRoom(room);
        setMpError(null);
      },
      onMatchStart: (room, spectator) => {
        const pid = mpPlayerIdRef.current;
        const isHost = room.hostId === pid;
        const me = room.players.find((p) => p.id === pid);
        const targetCount = room.settings.fillBots
          ? room.settings.mode === 'wingman'
            ? 4
            : 10
          : 0;
        const cfg: StrikeMatchConfig = {
          mode: room.settings.mode,
          maxRounds: room.settings.maxRounds,
          botCount: targetCount,
          botDifficulty: room.settings.botDifficulty,
          playerTeam: me?.team ?? 'ct',
          isMultiplayer: true,
          isHost,
          localPlayerId: spectator ? room.players[0]?.id ?? pid : pid,
          localPlayerName: me?.name ?? 'Operatör',
        };
        const roster = room.players.map((p) => ({
          id: p.id,
          name: p.name,
          team: p.team,
          equippedSkins: p.id === pid ? saveRef.current.equippedSkins : undefined,
        }));
        startMatchWithConfig(cfg, roster);
      },
      onHostState: (remoteState) => {
        if (simRef.current) return; // Host runs authoritative sim
        // Preserve guest's smooth local predicted position unless diverged > 1.2m
        const prev = stateRef.current;
        if (prev) {
          const prevMe = prev.players.find((p) => p.id === mpPlayerIdRef.current);
          const nextMe = remoteState.players.find((p) => p.id === mpPlayerIdRef.current);
          if (prevMe && nextMe && prevMe.alive && nextMe.alive) {
            const err = Math.hypot(prevMe.x - nextMe.x, prevMe.z - nextMe.z);
            if (err < 1.2 && Math.abs(prevMe.y - nextMe.y) < 0.8) {
              nextMe.x = prevMe.x + (nextMe.x - prevMe.x) * 0.28;
              nextMe.y = prevMe.y + (nextMe.y - prevMe.y) * 0.35;
              nextMe.z = prevMe.z + (nextMe.z - prevMe.z) * 0.28;
            }
            nextMe.yaw = lookRef.current.yaw;
            nextMe.pitch = lookRef.current.pitch;
          }
          // Merge delta-only events from host so fast packets never get overwritten before RAF reads them
          if (prev.events.length > 0) {
            const seen = new Set(remoteState.events.map((e) => e.id));
            const merged = [...prev.events.filter((e) => !seen.has(e.id)), ...remoteState.events];
            remoteState.events = merged.slice(-24);
          }
        }
        stateRef.current = remoteState;
      },
      onClientInput: (fromId, input) => {
        simRef.current?.setPlayerInput(fromId, input);
      },
      onChat: (msg) => setMpChat((prev) => [...prev.slice(-39), msg]),
      onPing: setMpPingMs,
      onP2PChange: (active) => setMpP2PActive(active),
      onError: setMpError,
    });
    mpClientRef.current = client;
    client.connect();
    return () => {
      client.disconnect();
      mpClientRef.current = null;
    };
  }, [startMatchWithConfig]);

  // Pointer Lock + Mouse Look + Keyboard Controls
  const requestPointerLock = useCallback(() => {
    const c = canvasRef.current;
    if (c && c.isConnected && document.pointerLockElement !== c) {
      try {
        Promise.resolve(c.requestPointerLock?.()).catch(() => {});
      } catch {
        // ignore if pointer lock is restricted
      }
    }
  }, []);

  useEffect(() => {
    if (screen !== 'game') return;

    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvasRef.current) return;
      const st = stateRef.current;
      const me = st?.players.find((p) => p.id === mpPlayerIdRef.current || p.isLocal);
      const zoomMult = me && me.scopeLevel > 0 ? saveRef.current.settings.zoomSensitivity * 0.45 : 1.0;
      const sens = 0.0021 * saveRef.current.settings.sensitivity * zoomMult;
      lookRef.current.yaw -= e.movementX * sens;
      lookRef.current.pitch = Math.max(
        -1.46,
        Math.min(1.46, lookRef.current.pitch - e.movementY * sens),
      );
    };

    const onMouseDown = (e: MouseEvent) => {
      if (showBuyRef.current || modalTabRef.current) return;
      if (document.pointerLockElement !== canvasRef.current) return;
      const st = stateRef.current;
      const myId = isMpMatchRef.current ? mpPlayerIdRef.current : 'local_player';
      const me = st?.players.find((p) => p.id === myId) ?? st?.players.find((p) => p.isLocal);
      if (me && !me.alive) {
        if (e.button === 0) setSpectateIndex((idx) => idx + 1);
        if (e.button === 2) setSpectateIndex((idx) => idx - 1);
        return;
      }
      if (e.button === 0) mouseDownRef.current.left = true;
      if (e.button === 2) mouseDownRef.current.right = true;
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) mouseDownRef.current.left = false;
      if (e.button === 2) mouseDownRef.current.right = false;
    };

    const onContextMenu = (e: MouseEvent) => {
      if (document.pointerLockElement === canvasRef.current) e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setShowScoreboard(true);
        return;
      }
      if (e.code === 'KeyB') {
        e.preventDefault();
        setShowBuyMenu((prev) => {
          const next = !prev;
          if (next) document.exitPointerLock?.();
          else window.setTimeout(() => requestPointerLock(), 40);
          return next;
        });
        return;
      }
      if (e.code === 'Escape') {
        if (showBuyRef.current) setShowBuyMenu(false);
        if (modalTabRef.current) setModalTab(null);
        setShowRadio(false);
        return;
      }
      if (e.code === 'KeyZ' || e.code === 'KeyX' || e.code === 'KeyC') {
        setShowRadio((prev) => !prev);
        return;
      }

      keysRef.current.add(e.code);
      if (e.code === 'Space' && !showBuyRef.current && !modalTabRef.current) {
        const st = stateRef.current;
        const myId = isMpMatchRef.current ? mpPlayerIdRef.current : 'local_player';
        const me = st?.players.find((p) => p.id === myId) ?? st?.players.find((p) => p.isLocal);
        if (me && !me.alive) {
          setSpectateIndex((idx) => idx + 1);
        }
      }
      if (e.code === 'KeyQ' && !showBuyRef.current && !modalTabRef.current) {
        pendingQuickSwitchRef.current = true;
        strikeAudio.playEquip();
      }
      if (e.code === 'Digit1') { pendingSlotRef.current = 'primary'; strikeAudio.playEquip(); }
      if (e.code === 'Digit2') { pendingSlotRef.current = 'secondary'; strikeAudio.playEquip(); }
      if (e.code === 'Digit3') { pendingSlotRef.current = 'knife'; strikeAudio.playEquip(); }
      if (e.code === 'Digit4') { pendingSlotRef.current = 'grenade'; strikeAudio.playEquip(); }
      if (e.code === 'Digit5') { pendingSlotRef.current = 'c4'; strikeAudio.playEquip(); }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') setShowScoreboard(false);
      keysRef.current.delete(e.code);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      keysRef.current.clear();
      mouseDownRef.current = { left: false, right: false };
    };
  }, [screen, requestPointerLock]);

  // Main 60 Hz Game Simulation + 30 Hz MP Sync + Audio Event Loop
  useEffect(() => {
    if (screen !== 'game') return;
    let rafId = 0;
    let lastMs = performance.now();
    let lastUiSync = 0;
    let lastNetSync = 0;

    const loop = (nowMs: number) => {
      rafId = window.requestAnimationFrame(loop);
      if (document.hidden) {
        lastMs = nowMs;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const cur = stateRef.current;
      const myId = isMpMatchRef.current ? mpPlayerIdRef.current : 'local_player';
      const me = cur?.players.find((p) => p.id === myId) ?? cur?.players[0];

      if (me && !lookRef.current.initialized) {
        lookRef.current.yaw = me.yaw;
        lookRef.current.pitch = me.pitch;
        lookRef.current.initialized = true;
      }

      const menuBlocking = Boolean(showBuyRef.current || modalTabRef.current);
      const keys = keysRef.current;
      const forward = menuBlocking ? 0 : (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
      const right = menuBlocking ? 0 : (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);

      const input: StrikePlayerInput = {
        forward,
        right,
        yaw: lookRef.current.yaw,
        pitch: lookRef.current.pitch,
        jump: !menuBlocking && keys.has('Space'),
        crouch: !menuBlocking && (keys.has('ControlLeft') || keys.has('ControlRight')),
        walk: !menuBlocking && (keys.has('ShiftLeft') || keys.has('ShiftRight')),
        fire: !menuBlocking && mouseDownRef.current.left,
        altFire: !menuBlocking && mouseDownRef.current.right,
        reload: !menuBlocking && keys.has('KeyR'),
        use: !menuBlocking && keys.has('KeyE'),
        drop: !menuBlocking && keys.has('KeyG'),
        inspect: !menuBlocking && keys.has('KeyF'),
        quickSwitch: !menuBlocking && pendingQuickSwitchRef.current,
        selectSlot: pendingSlotRef.current,
        buyItem: pendingBuyRef.current,
        radioCode: pendingRadioRef.current,
      };
      pendingSlotRef.current = undefined;
      pendingQuickSwitchRef.current = false;
      pendingBuyRef.current = undefined;
      pendingRadioRef.current = undefined;

      if (simRef.current) {
        simRef.current.setPlayerInput(myId, input);
        simRef.current.tick(dt);
        stateRef.current = simRef.current.state;

        // Adaptive 20 Hz host state broadcast in multiplayer (backs off cleanly if socket buffer has queued bytes!)
        const netInterval = mpClientRef.current && mpClientRef.current.getBufferedAmount() > 4096 ? 90 : 50;
        if (isMpMatchRef.current && mpClientRef.current && nowMs - lastNetSync >= netInterval) {
          lastNetSync = nowMs;
          mpClientRef.current.sendHostState(simRef.current.state);
        }
      } else if (isMpMatchRef.current && mpClientRef.current) {
        // Guest: instant client-side local movement prediction + 30 Hz input upload!
        if (cur && me && me.alive && cur.phase !== 'freeze') {
          const fwdX = -Math.sin(input.yaw);
          const fwdZ = -Math.cos(input.yaw);
          const rightX = Math.cos(input.yaw);
          const rightZ = -Math.sin(input.yaw);
          const wepId = me.activeSlot === 'primary' && me.primary ? me.primary : me.secondary ?? 'knife';
          me.crouching = input.crouch;
          me.walking = input.walk;
          me.yaw = input.yaw;
          me.pitch = input.pitch;
          stepPlayerPhysics(
            me,
            fwdX * input.forward + rightX * input.right,
            fwdZ * input.forward + rightZ * input.right,
            WEAPONS[wepId].moveSpeed,
            input.jump,
            dt,
            cur.mode === 'wingman',
          );
        }
        const urgent = Boolean(
          input.fire || input.altFire || input.buyItem || input.selectSlot || input.quickSwitch || input.reload || input.drop,
        );
        if (urgent || nowMs - lastNetSync >= 45) {
          lastNetSync = nowMs;
          mpClientRef.current.sendClientInput(input, !urgent);
        }
      }

      // Process Spatial Audio & Hitmarker Events
      const st = stateRef.current;
      if (st) {
        const listener = st.players.find((p) => p.id === myId) ?? st.players[0];
        for (const ev of st.events) {
          if (ev.id <= processedAudioEvRef.current) continue;
          processedAudioEvRef.current = ev.id;
          const dist = listener ? Math.hypot(ev.x - listener.x, ev.z - listener.z) : 0;
          if (ev.kind === 'shot' && ev.weaponId) {
            strikeAudio.playShot(ev.weaponId, ev.actorId === myId ? 0 : dist, ev.suppressed);
          } else if (ev.kind === 'reload' && ev.actorId === myId && ev.weaponId) {
            strikeAudio.playReload(ev.weaponId);
          } else if (ev.kind === 'silencer_toggle' && (ev.actorId === myId || dist < 12)) {
            strikeAudio.playSilencerToggle();
          } else if (ev.kind === 'burst_toggle' && ev.actorId === myId) {
            strikeAudio.playUiClick();
          } else if (ev.kind === 'knife_stab' && (ev.actorId === myId || dist < 10)) {
            strikeAudio.playKnifeStab();
          } else if (ev.kind === 'bomb_plant') {
            strikeAudio.playBombPlanted();
          } else if (ev.kind === 'bomb_defuse') {
            strikeAudio.playBombDefused();
          } else if (ev.kind === 'hit' && ev.actorId === myId) {
            setHitmarker({ at: st.simTime, head: ev.hitZone === 'head' });
            if (ev.hitZone === 'head') strikeAudio.playHeadshotDink();
            else strikeAudio.playBodyHit();
          } else if (ev.kind === 'kill' && ev.actorId === myId) {
            const streak = ev.killStreak ?? 1;
            strikeAudio.playKillConfirm(Boolean(ev.headshot), streak);
            if (streak >= 2) {
              setMultiKill({ streak, at: st.simTime, headshot: Boolean(ev.headshot) });
            }
          } else if (ev.kind === 'footstep') {
            strikeAudio.playFootstep(ev.actorId === myId ? 0 : dist);
          } else if (ev.kind === 'explosion' || ev.kind === 'c4_explode') {
            strikeAudio.playExplosion(dist);
          } else if (ev.kind === 'flash_pop' && listener && listener.flashStrength > 0.35) {
            strikeAudio.playFlashRing();
          } else if (ev.kind === 'smoke_bloom') {
            strikeAudio.playSmokeHiss(dist);
          }
        }

        // Accelerating C4 Beep Audio!
        if (st.c4) {
          const rem = Math.max(0.4, st.c4.explodeAt - st.simTime);
          const interval = rem < 5 ? 0.18 : rem < 12 ? 0.38 : 0.85;
          if (st.simTime - lastC4BeepAtRef.current >= interval) {
            lastC4BeepAtRef.current = st.simTime;
            const dC4 = listener ? Math.hypot(st.c4.x - listener.x, st.c4.z - listener.z) : 0;
            strikeAudio.playC4Beep(dC4);
          }
        }

        // Persist match stats, ELO, Credits & Achievements when match finishes!
        if (st.phase === 'match_end' && !matchSavedRef.current && listener) {
          matchSavedRef.current = true;
          document.exitPointerLock?.();
          const won = st.matchWinner === listener.team;
          const hsCount = st.killFeed.filter((k) => k.killerId === listener.id && k.headshot).length;
          const wbCount = st.killFeed.filter((k) => k.killerId === listener.id && k.wallbang).length;
          const earnedCredits = 120 + listener.kills * 25 + (won ? 180 : 40);
          const eloDelta = won ? 380 + listener.kills * 12 : -180 + listener.kills * 10;

          setSave((prev) => {
            const nextElo = Math.max(1000, prev.premierElo + eloDelta);
            const nextKills = prev.kills + listener.kills;
            const nextHs = prev.headshots + hsCount;
            const nextWb = prev.wallbangKills + wbCount;
            const ach = new Set(prev.unlockedAchievements);
            if (nextKills >= 1) ach.add('first_blood');
            if (nextHs >= 10) ach.add('one_tap');
            if (nextWb >= 1) ach.add('wallbanger');
            if (won) ach.add('first_win');
            if (nextKills >= 100) ach.add('veteran_100');
            if (nextElo >= 6000) ach.add('gold_nova');
            if (nextElo >= 17000) ach.add('eagle_eye');
            if (nextElo >= 25000) ach.add('global_elite');
            const updated: StrikeSaveData = {
              ...prev,
              premierElo: nextElo,
              matchesPlayed: prev.matchesPlayed + 1,
              matchesWon: prev.matchesWon + (won ? 1 : 0),
              kills: nextKills,
              deaths: prev.deaths + listener.deaths,
              headshots: nextHs,
              wallbangKills: nextWb,
              credits: prev.credits + earnedCredits,
              unlockedAchievements: Array.from(ach),
            };
            saveStrikeSave(updated);
            return updated;
          });
        }

        // Sync React HUD at ~20 Hz for buttery performance
        if (nowMs - lastUiSync >= 50) {
          lastUiSync = nowMs;
          setUiState({ ...st });
        }
      }
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [screen]);

  // Playtime tracker
  useEffect(() => {
    if (screen !== 'game') return;
    const iv = window.setInterval(() => {
      setSave((prev) => {
        const next = { ...prev, playTimeSeconds: prev.playTimeSeconds + 5 };
        saveStrikeSave(next);
        return next;
      });
    }, 5000);
    return () => window.clearInterval(iv);
  }, [screen]);

  const activePlayerId = isMpMatch ? mpPlayerId : 'local_player';
  const localPlayer =
    uiState?.players.find((p) => p.id === activePlayerId) ??
    uiState?.players.find((p) => p.isLocal) ??
    uiState?.players[0] ??
    null;

  const spectatingPlayer = (() => {
    if (!uiState || !localPlayer || localPlayer.alive) return null;
    const mates = uiState.players.filter((p) => p.alive && p.team === localPlayer.team);
    const pool = mates.length > 0 ? mates : uiState.players.filter((p) => p.alive);
    if (pool.length === 0) return null;
    return pool[Math.abs(spectateIndex) % pool.length] ?? null;
  })();

  const handleLeaveToLobby = () => {
    document.exitPointerLock?.();
    simRef.current = null;
    stateRef.current = null;
    setScreen('lobby');
    if (isMpMatch && mpRoom?.hostId === mpPlayerId) {
      mpClientRef.current?.returnLobby();
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      {screen === 'lobby' ? (
        <StrikeLobby
          save={save}
          playerName={playerName}
          onChangePlayerName={handleChangeName}
          mpConnected={mpConnected}
          mpPingMs={mpPingMs}
          mpLocalHost={mpLocalHost}
          mpPlayerId={mpPlayerId}
          mpRooms={mpRooms}
          mpRoom={mpRoom}
          mpChat={mpChat}
          mpError={mpError}
          onStartSolo={(opts) => {
            startMatchWithConfig(
              {
                ...opts,
                isMultiplayer: false,
                isHost: true,
                localPlayerId: 'local_player',
                localPlayerName: playerName || 'Operatör',
              },
              [
                {
                  id: 'local_player',
                  name: playerName || 'Operatör',
                  team: opts.playerTeam,
                  equippedSkins: save.equippedSkins,
                },
              ],
            );
          }}
          onCreateRoom={(opts) => {
            mpClientRef.current?.createRoom(
              playerName || 'Operatör',
              opts.team,
              {
                mode: opts.mode,
                maxRounds: opts.maxRounds,
                fillBots: opts.fillBots,
                botDifficulty: opts.botDifficulty,
              },
              opts.password,
            );
          }}
          onJoinRoom={(code, password, spec) => {
            mpClientRef.current?.joinRoom(code, playerName || 'Operatör', password, spec);
          }}
          onRefreshRooms={() => mpClientRef.current?.requestRooms()}
          onUpdateMember={(patch) => mpClientRef.current?.updateMember(patch)}
          onStartMpMatch={() => mpClientRef.current?.startMatch()}
          onLeaveRoom={() => mpClientRef.current?.leaveRoom()}
          onSendChat={(text) => mpClientRef.current?.sendChat(text)}
          onOpenArsenal={() => setModalTab('arsenal')}
          onOpenSettings={() => setModalTab('settings')}
          onExitToPortal={onExitToPortal}
        />
      ) : (
        <div className="relative h-full w-full">
          <Strike3DViewport
            stateRef={stateRef}
            localPlayerId={activePlayerId}
            spectateIndex={spectateIndex}
            quality={save.settings.quality}
            fov={save.settings.fov}
            onPointerLockChange={setPointerLocked}
            onCanvasReady={(c) => {
              canvasRef.current = c;
            }}
            onAssetsLoaded={() => setAssetsLoaded(true)}
          />

          {!assetsLoaded && (
            <div className="cs2-font absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#090d13] text-white">
              <div
                className="absolute inset-0 bg-cover bg-center opacity-30"
                style={{ backgroundImage: "url('/covers/sun-strike-2.webp?v=2')" }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#090d13] via-[#090d13]/70 to-[#090d13]/85" />
              <div className="relative z-10 flex w-[480px] max-w-[90vw] flex-col items-center text-center">
                <div className="border border-white/25 bg-black/60 px-3 py-0.5 text-xs font-bold tracking-[0.22em] uppercase text-slate-300">
                  DE_DUST2 • İMHA GÖREVİ
                </div>
                <div className="mt-2 text-5xl font-black tracking-[0.14em] uppercase text-white">
                  DUST II
                </div>
                <div className="mt-5 h-1.5 w-full overflow-hidden bg-white/15">
                  <div className="h-full w-2/3 animate-pulse bg-[#4ade80]" />
                </div>
                <div className="mt-2.5 text-xs font-bold tracking-[0.18em] uppercase text-slate-300">
                  POLY HAVEN PBR HARİTA &amp; SİLAHLAR YÜKLENİYOR...
                </div>
              </div>
            </div>
          )}

          {uiState && localPlayer && (
            <StrikeHud
              state={uiState}
              localPlayer={localPlayer}
              spectatingPlayer={spectatingPlayer}
              multiKill={multiKill}
              crosshair={save.settings.crosshair}
              pointerLocked={pointerLocked || showBuyMenu || Boolean(modalTab) || uiState.phase === 'match_end'}
              showScoreboard={showScoreboard}
              showRadio={showRadio}
              hitmarkerAt={hitmarker.at}
              hitmarkerHead={hitmarker.head}
              isMultiplayer={isMpMatch}
              mpConnected={mpConnected}
              mpPingMs={mpPingMs}
              mpP2PActive={mpP2PActive}
              onRequestLock={requestPointerLock}
              onOpenBuyMenu={() => {
                document.exitPointerLock?.();
                setShowBuyMenu(true);
              }}
              onOpenSettings={() => {
                document.exitPointerLock?.();
                setModalTab('settings');
              }}
              onLeaveLobby={handleLeaveToLobby}
              onRadioSelect={(code) => {
                pendingRadioRef.current = code;
                setShowRadio(false);
              }}
            />
          )}

          {/* CS2 5-Column Buy Menu Modal */}
          {showBuyMenu && uiState && localPlayer && (
            <BuyMenuModal
              player={localPlayer}
              teammates={uiState.players.filter((p) => p.team === localPlayer.team && p.id !== localPlayer.id)}
              buyTimeLeftSec={uiState.phase === 'freeze' ? Math.max(0, uiState.phaseEndsAt - uiState.simTime) : undefined}
              lossStreak={localPlayer.team === 'ct' ? uiState.ctLossStreak : uiState.tLossStreak}
              canBuy={simRef.current ? simRef.current.canBuy(localPlayer) : uiState.phase === 'freeze' || uiState.mode === 'deathmatch'}
              isDeathmatch={uiState.mode === 'deathmatch'}
              onBuy={(kind, id) => {
                strikeAudio.playUiClick();
                pendingBuyRef.current = { kind, id };
              }}
              onClose={() => {
                setShowBuyMenu(false);
                window.setTimeout(() => requestPointerLock(), 40);
              }}
            />
          )}

          {/* Authentic CS2 Match End & Premier Rating Summary Overlay */}
          {uiState && uiState.phase === 'match_end' && localPlayer && (
            <div className="cs2-font fixed inset-0 z-40 flex items-center justify-center bg-[#06090e]/82 p-4 backdrop-blur-md">
              <div
                className="cs2-glass-strong w-[620px] max-w-[95vw] border border-white/15 text-center text-white shadow-2xl"
                style={{
                  borderTop: `4px solid ${
                    uiState.matchWinner === 'ct'
                      ? '#6ea8e6'
                      : uiState.matchWinner === 't'
                        ? '#e5a94c'
                        : '#ffffff'
                  }`,
                }}
              >
                <div className="bg-black/45 px-6 py-5">
                  <div className="mx-auto mb-2 flex justify-center">
                    {uiState.matchWinner === 'ct' ? (
                      <CtCrestIcon className="h-12 w-12 text-[#6ea8e6]" />
                    ) : uiState.matchWinner === 't' ? (
                      <TCrestIcon className="h-12 w-12 text-[#e5a94c]" />
                    ) : (
                      <Award className="h-12 w-12 text-white" />
                    )}
                  </div>
                  <h2 className="text-4xl font-black tracking-[0.14em] uppercase">
                    {uiState.matchWinner === localPlayer.team
                      ? 'ZAFER'
                      : uiState.matchWinner === 'draw'
                        ? 'BERABERE'
                        : 'MAĞLUBİYET'}
                  </h2>
                  <div className="mt-1 flex items-center justify-center gap-4 text-3xl font-black tabular-nums">
                    <span className="text-[#8ec5ff]">CT {uiState.ctScore}</span>
                    <span className="text-slate-500">:</span>
                    <span className="text-[#f5c774]">{uiState.tScore} T</span>
                  </div>
                </div>

                <div className="p-6">
                  <div className="grid grid-cols-3 gap-3 border border-white/10 bg-black/40 p-4">
                    <div>
                      <div className="text-[11px] font-bold tracking-widest text-slate-400 uppercase">K / D</div>
                      <div className="font-mono text-2xl font-black">
                        {localPlayer.kills} / {localPlayer.deaths}
                      </div>
                    </div>
                    <div className="border-x border-white/10">
                      <div className="text-[11px] font-bold tracking-widest text-slate-400 uppercase">TOPLAM HASAR</div>
                      <div className="font-mono text-2xl font-black text-[#f5c774]">
                        {localPlayer.damageDealt}
                      </div>
                    </div>
                    <div className="flex flex-col items-center justify-center">
                      <div className="mb-1 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                        PREMIER DERECE
                      </div>
                      <Cs2PremierRatingBadge elo={save.premierElo} compact />
                    </div>
                  </div>

                  <div className="mt-5 flex justify-center gap-3">
                    {!isMpMatch && simRef.current && (
                      <button
                        type="button"
                        onClick={() => startMatchWithConfig(simRef.current!.config)}
                        className="inline-flex items-center gap-2 border border-[#86efac]/60 bg-gradient-to-b from-[#39b54a] to-[#268434] px-7 py-2.5 text-base font-black tracking-[0.14em] uppercase text-white hover:brightness-110"
                      >
                        <RotateCcw className="h-4 w-4" /> TEKRAR OYNA
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleLeaveToLobby}
                      className="border border-white/25 bg-white/10 px-7 py-2.5 text-base font-extrabold tracking-[0.14em] uppercase text-white hover:bg-white/20"
                    >
                      ANA MENÜYE DÖN
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Arsenal / Skin & Settings Modal */}
      {modalTab && (
        <ArsenalAndSettingsModal
          initialTab={modalTab}
          save={save}
          onUnlockOrEquipSkin={handleUnlockOrEquipSkin}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => {
            setModalTab(null);
            if (screen === 'game') window.setTimeout(() => requestPointerLock(), 40);
          }}
        />
      )}
    </div>
  );
};
