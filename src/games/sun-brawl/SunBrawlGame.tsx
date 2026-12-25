import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  Flame,
  LogOut,
  MessageSquare,
  Skull,
  Zap,
} from 'lucide-react';
import { MpReconnectBanner } from '../../components/MpReconnectBanner';
import { MpChatBox, MpPingBadge } from '../../components/MpRoomTools';
import { InputManager } from '../../engine/input';
import { damp } from '../../engine/math';
import { loadMpProfile, reportMpMatchResult } from '../../engine/mpProfile';
import { consumePendingInvite, type MpChatMessage } from '../../engine/mpUtils';
import type { GameComponentProps } from '../../engine/types';
import { useParty } from '../../portal/PartyContext';
import { preloadBrawlAssets } from './assets';
import { brawlAudio } from './audio';
import { BrawlLobby } from './components/BrawlLobby';
import { PostMatchScreen } from './components/PostMatchScreen';
import { StarrDropModal } from './components/StarrDropModal';
import { BRAWLERS, MODE_META } from './data';
import { BrawlMpClient } from './multiplayer';
import { computeBrawlCameraZoom, renderBrawlArena, type ActiveAimPreview } from './renderer';
import { applyMatchProgression, hasStarPowerUnlocked, loadBrawlSave } from './save';
import { SunBrawlSimulation, type MatchStartConfig } from './simulation';
import type {
  BrawlerId,
  BrawlMode,
  BrawlPinKind,
  BrawlPlayerInput,
  BrawlRoomListing,
  BrawlRoomState,
  BrawlSaveData,
  KillFeedItem,
  MatchResultSummary,
} from './types';

interface LiveHudState {
  mode: BrawlMode;
  introTimer: number;
  aliveCount: number;
  blueGems: number;
  redGems: number;
  countdownTeam: 'blue' | 'red' | null;
  countdownSec: number;
  blueGoals: number;
  redGoals: number;
  overtimeActive: boolean;
  knockoutRoundsBlue: number;
  knockoutRoundsRed: number;
  knockoutRoundNum: number;
  knockoutBlueAlive: number;
  knockoutRedAlive: number;
  knockoutGasInSec: number;
  blueSafePct: number;
  redSafePct: number;
  matchTimerSec: number;
  hpRatio: number;
  ammo: number;
  superCharge: number;
  hyperCharge: number;
  hyperTimer: number;
  superReadyBannerTtl: number;
  gadgetsLeft: number;
  gadgetCooldown: number;
  brawlerId: BrawlerId;
  alive: boolean;
  respawnTimer: number;
  powerCubes: number;
  kills: number;
  banner: { text: string; sub: string; color: string } | null;
  multiKillBanner: { text: string; color: string } | null;
  killFeed: KillFeedItem[];
}

const TAP_THRESHOLD_MS = 175;
const CANCEL_DIST_PX = 42;

const PIN_BUTTONS: { key: string; code: string; kind: BrawlPinKind; emoji: string; label: string }[] = [
  { key: '1', code: 'Digit1', kind: 'happy', emoji: '😄', label: 'Mutlu' },
  { key: '2', code: 'Digit2', kind: 'thumbs', emoji: '👍', label: 'Alkış' },
  { key: '3', code: 'Digit3', kind: 'angry', emoji: '😡', label: 'Kızgın' },
  { key: '4', code: 'Digit4', kind: 'fire', emoji: '🔥', label: 'Alev' },
];

export const SunBrawlGame: React.FC<GameComponentProps> = () => {
  const { notifyRoomReady } = useParty();
  const [save, setSave] = useState<BrawlSaveData>(() => loadBrawlSave());
  const [activeMatch, setActiveMatch] = useState<{
    config: MatchStartConfig;
    isHost: boolean;
    isSpectator?: boolean;
  } | null>(null);
  const [hud, setHud] = useState<LiveHudState | null>(null);
  const [result, setResult] = useState<MatchResultSummary | null>(null);
  const [openRewardStarr, setOpenRewardStarr] = useState(false);
  const [matchChatOpen, setMatchChatOpen] = useState(false);
  const [spectateIndex, setSpectateIndex] = useState(0);
  const spectateIndexRef = useRef(0);
  const [emoteToast, setEmoteToast] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<SunBrawlSimulation | null>(null);
  const rewardedRef = useRef(false);
  const queuedPinRef = useRef<BrawlPinKind | null>(null);
  const queuedHyperRef = useRef(false);
  const queuedAutoFireRef = useRef(false);
  const queuedAutoGadgetRef = useRef(false);
  const queuedAutoSuperRef = useRef(false);

  // === LAN MULTIPLAYER ===
  const mpClientRef = useRef<BrawlMpClient | null>(null);
  if (!mpClientRef.current) mpClientRef.current = new BrawlMpClient();
  const [mpConnected, setMpConnected] = useState(false);
  const [mpPlayerId, setMpPlayerId] = useState('');
  const mpPlayerIdRef = useRef('');
  const [mpPingMs, setMpPingMs] = useState<number | null>(null);
  const [mpRoom, setMpRoom] = useState<BrawlRoomState | null>(null);
  const [mpIsSpectator, setMpIsSpectator] = useState(false);
  const [mpChat, setMpChat] = useState<MpChatMessage[]>([]);
  const [autoOpenMp, setAutoOpenMp] = useState(false);
  const [mpPublicRooms, setMpPublicRooms] = useState<BrawlRoomListing[]>([]);
  const [mpLocalHost, setMpLocalHost] = useState('');
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpReconnectAttempt, setMpReconnectAttempt] = useState(0);
  const [mpHostMigratedName, setMpHostMigratedName] = useState<string | null>(null);
  const [mpBotTakeovers, setMpBotTakeovers] = useState<Record<string, string>>({});
  const partyNotifiedCodeRef = useRef<string | null>(null);
  const mpRoomRef = useRef<BrawlRoomState | null>(null);
  mpRoomRef.current = mpRoom;

  useEffect(() => {
    preloadBrawlAssets();
    return () => {
      brawlAudio.stopMusic();
      mpClientRef.current?.disconnect();
    };
  }, []);

  // Dynamic Brawl Stars Style Music Mode Switcher (Lobby / Match / Final-Stretch Intense)
  useEffect(() => {
    if (!activeMatch) {
      brawlAudio.setMusicMode('lobby');
      return;
    }
    if (result) {
      brawlAudio.setMusicMode('none');
      return;
    }
    const isIntense = Boolean(
      hud &&
        (hud.overtimeActive ||
          hud.countdownTeam !== null ||
          (hud.mode === 'showdown' && hud.aliveCount <= 3) ||
          ((hud.mode === 'brawl_ball' || hud.mode === 'heist') && hud.matchTimerSec <= 20) ||
          (hud.mode === 'knockout' && hud.knockoutGasInSec <= 10)),
    );
    brawlAudio.setMusicMode(isIntense ? 'match_intense' : 'match');
  }, [
    activeMatch,
    result,
    hud?.overtimeActive,
    hud?.countdownTeam,
    hud?.mode,
    hud?.aliveCount,
    hud?.matchTimerSec,
    hud?.knockoutGasInSec,
  ]);

  const applyMatchRewards = useCallback((res: MatchResultSummary) => {
    if (rewardedRef.current) return;
    rewardedRef.current = true;
    setResult(res);
    setSave((prev) => applyMatchProgression(prev, res));
    if (mpRoomRef.current) {
      const myProf = loadMpProfile();
      const won = res.won;
      reportMpMatchResult({
        matchId: `brawl_${Date.now()}_${mpRoomRef.current.code}`,
        game: 'brawl',
        mode: res.mode,
        won,
        participants: [
          {
            id: myProf.id,
            name: myProf.name,
            avatarId: myProf.avatarId,
            title: myProf.selectedTitle,
            won,
          },
        ],
      }).catch(() => {});
    }
  }, []);

  const ensureMpConnected = useCallback(() => {
    const client = mpClientRef.current!;
    client.connect({
      onOpen: () => {
        setMpConnected(true);
        setMpReconnectAttempt(0);
        setMpError(null);
      },
      onClose: () => setMpConnected(false),
      onReconnecting: (attempt) => setMpReconnectAttempt(attempt),
      onHostMigrated: (_newHostId, newHostName, room) => {
        setMpRoom(room);
        setMpHostMigratedName(newHostName);
        window.setTimeout(() => setMpHostMigratedName(null), 4000);
      },
      onBotTakeover: (pid, playerName, active) => {
        simRef.current?.setPlayerBotTakeover(pid, active);
        setMpBotTakeovers((prev) => {
          const next = { ...prev };
          if (active) next[pid] = playerName;
          else delete next[pid];
          return next;
        });
      },
      onWelcome: (pid) => {
        mpPlayerIdRef.current = pid;
        setMpPlayerId(pid);
      },
      onRoomsList: (rooms, host) => {
        setMpPublicRooms(rooms);
        if (host) setMpLocalHost(host);
      },
      onRoomState: (r) => {
        setMpRoom(r);
        setMpError(null);
        if (r && r.hostId === mpPlayerIdRef.current && !r.inGame && partyNotifiedCodeRef.current !== r.code) {
          partyNotifiedCodeRef.current = r.code;
          notifyRoomReady({ gameId: 'sun-brawl', code: r.code });
        }
        if (!r) {
          partyNotifiedCodeRef.current = null;
          setMpBotTakeovers({});
        }
      },
      onSpectatorJoined: (r) => {
        setMpIsSpectator(true);
        setMpRoom(r);
        setMpError(null);
      },
      onKicked: (msg) => {
        setMpRoom(null);
        setMpIsSpectator(false);
        setActiveMatch(null);
        setResult(null);
        setMpError(msg);
      },
      onHostLeft: () => {
        setActiveMatch(null);
        setResult(null);
        setMpError('Oda kurucusu ayrıldı — yeni kurucu atandı, lobiye dönüldü.');
      },
      onChat: (msg) => {
        setMpChat((prev) => [...prev.slice(-39), msg]);
      },
      onEmote: (ev) => {
        setEmoteToast(`${ev.fromName}: ${ev.emote}`);
        window.setTimeout(() => setEmoteToast(null), 2600);
      },
      onMatchStart: (r, opts) => {
        setMpRoom(r);
        const myId = mpPlayerIdRef.current;
        const me = r.players.find((p) => p.id === myId);
        const isSpec = Boolean(opts?.spectator) || !me;
        setMpIsSpectator(isSpec);
        rewardedRef.current = false;
        setResult(null);
        setActiveMatch({
          isHost: !isSpec && r.hostId === myId,
          isSpectator: isSpec,
          config: {
            mode: r.mode,
            playerId: isSpec ? (r.players[0]?.id ?? myId) : myId,
            playerName: me?.name ?? 'Seyirci',
            playerBrawler: me?.brawlerId ?? r.players[0]?.brawlerId ?? 'roxy',
            playerLevel: 11,
            playerHasStarPower: true,
            botDifficulty: r.botDifficulty ?? 'normal',
            isMultiplayer: true,
            humanPlayers: r.players.map((p) => ({
              id: p.id,
              name: p.name,
              brawlerId: p.brawlerId,
              team: p.team,
            })),
          },
        });
      },
      onClientInput: (fromId, input) => {
        simRef.current?.setInput(fromId, input);
      },
      onHostState: (snap) => {
        const sim = simRef.current;
        if (!sim) return;
        sim.applyNetworkSnapshot(snap);
        if (snap.finished && snap.result) applyMatchRewards(snap.result);
      },
      onPing: (ms) => setMpPingMs(ms),
      onError: (msg) => setMpError(msg),
    });
  }, [applyMatchRewards, notifyRoomReady]);

  // Auto-handle invite links & Launcher Multiplayer Hub join requests!
  useEffect(() => {
    const inv = consumePendingInvite('sun-brawl');
    if (!inv) return;
    setAutoOpenMp(true);
    ensureMpConnected();
    const savedName = (() => {
      try {
        return localStorage.getItem('sun_brawl_name') || 'YıldızTR';
      } catch {
        return 'YıldızTR';
      }
    })();
    mpClientRef.current?.joinRoomAtHost(
      inv.host ?? '',
      inv.code,
      savedName,
      save.selectedBrawler,
      inv.password ?? '',
      Boolean(inv.spectator),
    );
  }, [ensureMpConnected, save.selectedBrawler]);

  // === LIVE 60 FPS MATCH LOOP WITH EXACT BRAWL STARS TAP-AUTO-AIM / HOLD-MANUAL-AIM + PINS ===
  useEffect(() => {
    if (!activeMatch) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const sim = new SunBrawlSimulation(activeMatch.config, (res) => {
      applyMatchRewards(res);
    });
    simRef.current = sim;

    const input = new InputManager();
    input.attach(canvas);

    let holdKind: 'none' | 'primary' | 'super' | 'gadget' = 'none';
    let holdStartMs = 0;
    let prevPrimaryDown = false;
    let prevSuperDown = false;
    let prevGadgetDown = false;
    let prevHyperDown = false;
    const prevPinDown: Record<string, boolean> = {};

    let camX = sim.getLocalFighter()?.x ?? sim.worldWidth * 0.5;
    let camY = sim.getLocalFighter()?.y ?? sim.worldHeight * 0.5;
    let lastTs = performance.now();
    let hudTimer = 0;
    let netTimer = 0;
    let raf = 0;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const cw = Math.max(320, Math.floor(rect.width * dpr));
      const ch = Math.max(240, Math.floor(rect.height * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }

      const local = sim.getLocalFighter();
      const mv = input.getMoveVector();
      const camZoom = computeBrawlCameraZoom(rect.width, rect.height);
      const worldMouseX = (input.mouseX - rect.width * 0.5) / camZoom + camX;
      const worldMouseY = (input.mouseY - rect.height * 0.5) / camZoom + camY;
      const aimAngle = local ? Math.atan2(worldMouseY - local.y, worldMouseX - local.x) : 0;
      const aimDist = local ? Math.hypot(worldMouseX - local.x, worldMouseY - local.y) : 200;

      const primaryDown = input.isMouseDown(0) || input.isDown('Space');
      const superDown = input.isMouseDown(2) || input.isDown('KeyE');
      const gadgetDown = input.isDown('KeyQ') || input.isDown('KeyF');
      const hyperDown = input.isDown('KeyC') || input.isDown('ShiftLeft') || input.isDown('ShiftRight');

      let hyperFire = queuedHyperRef.current;
      queuedHyperRef.current = false;
      if (hyperDown && !prevHyperDown) {
        hyperFire = true;
      }
      prevHyperDown = hyperDown;

      // Check 1-4 Keyboard Pin Hotkeys or UI click queue!
      let pin: BrawlPinKind | null = queuedPinRef.current;
      queuedPinRef.current = null;
      for (const pb of PIN_BUTTONS) {
        const down = input.isDown(pb.code);
        if (down && !prevPinDown[pb.code]) {
          pin = pb.kind;
        }
        prevPinDown[pb.code] = down;
      }

      let fire = false;
      let autoFire = queuedAutoFireRef.current;
      let superFire = false;
      let autoSuper = queuedAutoSuperRef.current;
      let gadget = false;
      let autoGadget = queuedAutoGadgetRef.current;
      queuedAutoFireRef.current = false;
      queuedAutoSuperRef.current = false;
      queuedAutoGadgetRef.current = false;

      if (primaryDown && !prevPrimaryDown) {
        holdKind = 'primary';
        holdStartMs = now;
      }
      if (superDown && !prevSuperDown && (local?.superCharge ?? 0) >= 100) {
        holdKind = 'super';
        holdStartMs = now;
      }
      if (gadgetDown && !prevGadgetDown && (local?.gadgetsLeft ?? 0) > 0 && (local?.gadgetCooldown ?? 0) <= 0) {
        holdKind = 'gadget';
        holdStartMs = now;
      }

      if (!primaryDown && prevPrimaryDown && holdKind === 'primary') {
        const heldMs = now - holdStartMs;
        if (heldMs < TAP_THRESHOLD_MS) autoFire = true;
        else if (aimDist >= CANCEL_DIST_PX) fire = true;
        holdKind = 'none';
      }
      if (!superDown && prevSuperDown && holdKind === 'super') {
        const heldMs = now - holdStartMs;
        if (heldMs < TAP_THRESHOLD_MS) autoSuper = true;
        else if (aimDist >= CANCEL_DIST_PX) superFire = true;
        holdKind = 'none';
      }
      if (!gadgetDown && prevGadgetDown && holdKind === 'gadget') {
        const heldMs = now - holdStartMs;
        if (heldMs < TAP_THRESHOLD_MS) autoGadget = true;
        else if (aimDist >= CANCEL_DIST_PX) gadget = true;
        holdKind = 'none';
      }

      if (!primaryDown && !superDown && !gadgetDown) holdKind = 'none';

      prevPrimaryDown = primaryDown;
      prevSuperDown = superDown;
      prevGadgetDown = gadgetDown;

      const showAimPreview = holdKind !== 'none' && now - holdStartMs >= 90;
      const aimPreview: ActiveAimPreview = {
        kind: showAimPreview ? holdKind : 'none',
        angle: aimAngle,
        dist: aimDist,
        cancelled: showAimPreview && aimDist < CANCEL_DIST_PX,
      };

      const playerInput: BrawlPlayerInput = {
        moveX: Number(mv.x.toFixed(2)),
        moveY: Number(mv.y.toFixed(2)),
        aimAngle: Number(aimAngle.toFixed(2)),
        aimDist: Math.round(aimDist),
        fire,
        autoFire,
        superFire,
        autoSuper,
        gadget,
        autoGadget,
        hyperFire,
        pin,
      };

      if (!activeMatch.config.isMultiplayer || activeMatch.isHost) {
        sim.setInput(activeMatch.config.playerId, playerInput);
        sim.update(dt);
        if (activeMatch.config.isMultiplayer) {
          netTimer += dt;
          if (netTimer >= 0.033) {
            netTimer = 0;
            mpClientRef.current?.send({ type: 'host_state', snap: sim.serializeSnapshot() }, true);
          }
        }
      } else {
        sim.interpolateClientState(dt);
        if (!activeMatch.isSpectator) {
          netTimer += dt;
          const urgent = fire || autoFire || superFire || autoSuper || gadget || autoGadget || hyperFire || Boolean(pin);
          if (urgent || netTimer >= 0.033) {
            netTimer = 0;
            mpClientRef.current?.send({ type: 'client_input', input: playerInput }, !urgent);
          }
        }
      }

      const camTarget = activeMatch.isSpectator
        ? (sim.fighters.filter((f) => f.alive)[
            spectateIndexRef.current % Math.max(1, sim.fighters.filter((f) => f.alive).length)
          ] ?? local)
        : local;
      if (camTarget) {
        camX = damp(camX, camTarget.x, 9, dt);
        camY = damp(camY, camTarget.y, 9, dt);
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);
        renderBrawlArena(ctx, sim, rect.width, rect.height, camX, camY, aimPreview, now * 0.001);
        ctx.restore();
      }

      hudTimer += dt;
      if (hudTimer >= 0.06 && local) {
        hudTimer = 0;
        const bSafe = sim.safes.find((s) => s.team === 'blue');
        const rSafe = sim.safes.find((s) => s.team === 'red');
        setHud({
          mode: sim.mode,
          introTimer: sim.introTimer,
          aliveCount: sim.aliveCount,
          blueGems: sim.blueGems,
          redGems: sim.redGems,
          countdownTeam: sim.countdownTeam,
          countdownSec: Math.ceil(sim.countdownSec),
          blueGoals: sim.blueGoals,
          redGoals: sim.redGoals,
          overtimeActive: sim.overtimeActive,
          knockoutRoundsBlue: sim.knockoutRoundsBlue,
          knockoutRoundsRed: sim.knockoutRoundsRed,
          knockoutRoundNum: sim.knockoutRoundNum,
          knockoutBlueAlive: sim.fighters.filter((f) => f.alive && f.team === 'blue').length,
          knockoutRedAlive: sim.fighters.filter((f) => f.alive && f.team === 'red').length,
          knockoutGasInSec: Math.max(0, Math.ceil(35 - sim.knockoutRoundElapsed)),
          blueSafePct: bSafe ? Math.ceil((bSafe.hp / Math.max(1, bSafe.maxHp)) * 100) : 0,
          redSafePct: rSafe ? Math.ceil((rSafe.hp / Math.max(1, rSafe.maxHp)) * 100) : 0,
          matchTimerSec: Math.ceil(sim.matchTimerSec),
          hpRatio: local.hp / Math.max(1, local.maxHp),
          ammo: local.ammo,
          superCharge: Math.round(local.superCharge),
          hyperCharge: Math.round(local.hyperCharge),
          hyperTimer: Number(local.hyperTimer.toFixed(1)),
          superReadyBannerTtl: sim.superReadyBannerTtl,
          gadgetsLeft: local.gadgetsLeft,
          gadgetCooldown: Math.ceil(local.gadgetCooldown),
          brawlerId: local.brawlerId,
          alive: local.alive,
          respawnTimer: Math.ceil(local.respawnTimer),
          powerCubes: local.powerCubes,
          kills: local.kills,
          banner: sim.banner ? { text: sim.banner.text, sub: sim.banner.sub, color: sim.banner.color } : null,
          multiKillBanner: sim.multiKillBanner
            ? { text: sim.multiKillBanner.text, color: sim.multiKillBanner.color }
            : null,
          killFeed: [...sim.killFeed],
        });
      }

      input.endFrame();
    };

    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      input.detach();
      simRef.current = null;
    };
  }, [activeMatch, applyMatchRewards]);

  if (!activeMatch) {
    return (
      <BrawlLobby
        save={save}
        onUpdateSave={setSave}
        onStartSolo={(mode, brawlerId, playerName, difficulty) => {
          rewardedRef.current = false;
          setResult(null);
          setActiveMatch({
            isHost: true,
            config: {
              mode,
              playerId: 'local_player',
              playerName,
              playerBrawler: brawlerId,
              playerLevel: save.brawlerLevels[brawlerId] ?? 1,
              playerHasStarPower: hasStarPowerUnlocked(save, brawlerId),
              botDifficulty: difficulty,
              isMultiplayer: false,
            },
          });
        }}
        mpClient={mpClientRef.current!}
        mpConnected={mpConnected}
        mpPlayerId={mpPlayerId}
        mpPingMs={mpPingMs}
        mpRoom={mpRoom}
        mpIsSpectator={mpIsSpectator}
        mpChat={mpChat}
        autoOpenMp={autoOpenMp}
        mpPublicRooms={mpPublicRooms}
        mpLocalHost={mpLocalHost}
        mpError={mpError}
        onOpenMpTab={ensureMpConnected}
      />
    );
  }

  const spec = hud ? BRAWLERS[hud.brawlerId] : BRAWLERS.roxy;
  const lowHp = Boolean(hud && hud.alive && hud.hpRatio <= 0.25 && !result);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0a1438] select-none">
      <canvas ref={canvasRef} className="block h-full w-full cursor-crosshair" />

      {/* === LOW-HP RED HEARTBEAT VIGNETTE === */}
      {lowHp && (
        <div
          className="pointer-events-none absolute inset-0 animate-pulse"
          style={{
            boxShadow: 'inset 0 0 90px 26px rgba(225, 29, 72, 0.52)',
          }}
        />
      )}

      {/* === ACTIVE HYPERCHARGE PURPLE EDGE GLOW === */}
      {hud && hud.hyperTimer > 0 && !result && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: 'inset 0 0 80px 18px rgba(217, 70, 239, 0.5)',
          }}
        />
      )}

      {/* === SUPER READY GOLDEN EDGE GLINT === */}
      {hud && hud.superReadyBannerTtl > 0 && !result && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: 'inset 0 0 55px 12px rgba(250, 204, 21, 0.42)',
          }}
        />
      )}

      {/* === CINEMATIC MATCH INTRO SPLASH ("KAVGA!") === */}
      {hud && hud.introTimer > 0 && !result && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          {hud.introTimer > 0.48 ? (
            <div className="-skew-x-6 rounded-3xl border-4 border-black bg-gradient-to-r from-[#1d4ed8]/95 via-[#0f172a]/95 to-[#dc2626]/95 px-10 py-4 text-center shadow-[0_10px_0_#000]">
              <div className="skew-x-6 text-xs font-black uppercase tracking-[0.3em] text-amber-300">
                {MODE_META[hud.mode].mapName}
              </div>
              <div className="mt-1 skew-x-6 text-4xl font-black tracking-wider text-white drop-shadow-[0_4px_0_#000]">
                {MODE_META[hud.mode].name}
              </div>
              <div className="mt-1 skew-x-6 text-xs font-bold text-sky-200">
                {hud.mode === 'showdown' ? '10 SAVAŞÇI • SON KALAN KAZANIR' : 'MAVİ TAKIM  VS  KIRMIZI TAKIM'}
              </div>
            </div>
          ) : (
            <div className="-skew-x-6 animate-bounce rounded-3xl border-4 border-black bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 px-12 py-4 shadow-[0_10px_0_#000]">
              <div className="skew-x-6 text-6xl font-black italic tracking-widest text-slate-950 drop-shadow-[0_3px_0_rgba(255,255,255,0.6)]">
                KAVGA!
              </div>
            </div>
          )}
        </div>
      )}

      {/* === LIVE PRO BRAWL STARS HUD === */}
      {mpRoom && (
        <MpReconnectBanner
          reconnecting={!mpConnected && mpReconnectAttempt > 0}
          attempt={mpReconnectAttempt}
          onRetryNow={() => mpClientRef.current?.retryNow()}
          hostMigratedName={mpHostMigratedName}
          botTakeoverNames={Object.values(mpBotTakeovers)}
        />
      )}
      {hud && !result && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3.5">
          {/* Top Bar: Score + Kill Feed + Exit */}
          <div className="flex items-start justify-between gap-3">
            {/* Angled Mode Score Pill */}
            <div className="flex -skew-x-6 items-center gap-3 rounded-2xl border-3 border-black bg-[#0b1842]/92 px-4 py-2 text-white shadow-[0_4px_0_#000]">
              <span
                className="rounded-md border border-black px-2 py-0.5 text-[10px] font-black text-slate-950"
                style={{ backgroundColor: MODE_META[hud.mode].color }}
              >
                <span className="inline-block skew-x-6">{MODE_META[hud.mode].name}</span>
              </span>
              <div className="skew-x-6">
                {hud.mode === 'showdown' && (
                  <div className="flex items-center gap-3 text-xs font-black">
                    <span className="text-emerald-300">KALAN: {hud.aliveCount}/10</span>
                    <span className="text-amber-300">⚡ {hud.powerCubes}</span>
                    <span className="text-rose-300">☠ {hud.kills}</span>
                  </div>
                )}
                {hud.mode === 'gem_grab' && (
                  <div className="flex items-center gap-3 font-mono text-sm font-black">
                    <span className="text-sky-400">💎 {hud.blueGems}</span>
                    <span className="text-slate-400">VS</span>
                    <span className="text-rose-400">💎 {hud.redGems}</span>
                    {hud.countdownTeam && (
                      <span className="animate-pulse rounded border border-black bg-amber-400 px-2 py-0.5 text-xs text-slate-950">
                        {hud.countdownSec}s!
                      </span>
                    )}
                  </div>
                )}
                {hud.mode === 'brawl_ball' && (
                  <div className="flex items-center gap-3 font-mono text-base font-black">
                    <span className="text-sky-400">{hud.blueGoals}</span>
                    <span className="text-slate-400">-</span>
                    <span className="text-rose-400">{hud.redGoals}</span>
                    {hud.overtimeActive && (
                      <span className="animate-pulse rounded border border-black bg-amber-400 px-1.5 py-0.5 text-[10px] text-slate-950">
                        ⚡ UZATMA
                      </span>
                    )}
                    <span className="text-xs text-slate-300">
                      ({Math.floor(hud.matchTimerSec / 60)}:
                      {String(hud.matchTimerSec % 60).padStart(2, '0')})
                    </span>
                  </div>
                )}
                {hud.mode === 'knockout' && (
                  <div className="flex items-center gap-3 text-xs font-black">
                    <span className="text-amber-300">R{hud.knockoutRoundNum}</span>
                    <div className="flex items-center gap-1">
                      {[0, 1].map((i) => (
                        <span
                          key={`kb_${i}`}
                          className={`h-3 w-3 rounded-full border border-black ${
                            i < hud.knockoutRoundsBlue ? 'bg-sky-400' : 'bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono text-sky-300">{hud.knockoutBlueAlive}v{hud.knockoutRedAlive}</span>
                    <div className="flex items-center gap-1">
                      {[0, 1].map((i) => (
                        <span
                          key={`kr_${i}`}
                          className={`h-3 w-3 rounded-full border border-black ${
                            i < hud.knockoutRoundsRed ? 'bg-rose-500' : 'bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                    {hud.knockoutGasInSec <= 12 && (
                      <span className="animate-pulse rounded border border-black bg-emerald-400 px-1.5 py-0.5 text-[10px] text-slate-950">
                        {hud.knockoutGasInSec > 0 ? `GAZ ${hud.knockoutGasInSec}s` : 'GAZ!'}
                      </span>
                    )}
                  </div>
                )}
                {hud.mode === 'heist' && (
                  <div className="flex items-center gap-3 font-mono text-xs font-black">
                    <span className="text-sky-400">🛡️ %{hud.blueSafePct}</span>
                    <span className="text-slate-400">VS</span>
                    <span className="text-rose-400">💰 %{hud.redSafePct}</span>
                    <span className="text-slate-300">
                      ({Math.floor(hud.matchTimerSec / 60)}:
                      {String(hud.matchTimerSec % 60).padStart(2, '0')})
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Ping + Chat + Spectator Switch + Kill Feed & Exit */}
            <div className="flex flex-col items-end gap-1.5">
              <div className="pointer-events-auto flex items-center gap-1.5">
                {activeMatch.config.isMultiplayer && (
                  <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />
                )}
                {activeMatch.isSpectator && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = spectateIndex + 1;
                      spectateIndexRef.current = next;
                      setSpectateIndex(next);
                    }}
                    className="flex items-center gap-1 rounded-xl border-2 border-black bg-sky-500 px-2.5 py-1.5 text-xs font-black text-slate-950 shadow-[0_3px_0_#000]"
                  >
                    <Eye className="h-3.5 w-3.5" /> Kamera Değiştir
                  </button>
                )}
                {activeMatch.config.isMultiplayer && (
                  <button
                    type="button"
                    onClick={() => setMatchChatOpen((v) => !v)}
                    className="flex items-center gap-1 rounded-xl border-2 border-black bg-[#102052] px-2.5 py-1.5 text-xs font-black text-amber-300 shadow-[0_3px_0_#000]"
                  >
                    <MessageSquare className="h-3.5 w-3.5" /> Sohbet
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (mpRoom && activeMatch.isHost) mpClientRef.current?.send({ type: 'return_lobby' });
                    setActiveMatch(null);
                    setResult(null);
                  }}
                  className="flex items-center gap-1.5 rounded-xl border-2 border-black bg-rose-600 px-3 py-1.5 text-xs font-black text-white shadow-[0_3px_0_#000] hover:bg-rose-500"
                >
                  <LogOut className="h-3.5 w-3.5" /> Çık
                </button>
              </div>

              {emoteToast && (
                <div className="rounded-xl border-2 border-black bg-amber-400 px-3 py-1 text-xs font-black text-slate-950 shadow">
                  {emoteToast}
                </div>
              )}

              {matchChatOpen && activeMatch.config.isMultiplayer && (
                <div className="pointer-events-auto w-72">
                  <MpChatBox
                    messages={mpChat}
                    onSend={(text) => mpClientRef.current?.sendChat(text)}
                    onEmote={(em) => mpClientRef.current?.sendEmote(em)}
                    quickEmotes={['GG! 🔥', 'Yardım! 🆘', 'Süperim hazır ⚡', 'Helal! 👏']}
                    compact
                    title="Maç Sohbeti"
                  />
                </div>
              )}

              {hud.killFeed.map((kf) => (
                <div
                  key={kf.id}
                  className="flex items-center gap-1.5 rounded-lg border-2 border-black bg-[#0b1842]/88 px-2.5 py-1 text-[11px] font-black shadow"
                >
                  <span className={kf.killerTeam === 'red' ? 'text-rose-400' : 'text-sky-300'}>
                    {kf.killerName}
                  </span>
                  <Skull className="h-3 w-3 text-amber-300" />
                  <span className={kf.victimTeam === 'red' ? 'text-rose-400' : 'text-sky-300'}>
                    {kf.victimName}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Center Multi-Kill / Super Ready / Event Banners */}
          <div className="flex flex-col items-center gap-2">
            {hud.multiKillBanner && (
              <div className="-skew-x-6 animate-bounce rounded-2xl border-4 border-black bg-[#0c1638]/95 px-7 py-2 shadow-[0_7px_0_#000]">
                <div
                  className="skew-x-6 text-2xl font-black tracking-wider drop-shadow-[0_3px_0_#000]"
                  style={{ color: hud.multiKillBanner.color }}
                >
                  {hud.multiKillBanner.text}
                </div>
              </div>
            )}

            {hud.superReadyBannerTtl > 0 && !hud.multiKillBanner && (
              <div className="-skew-x-6 rounded-2xl border-3 border-black bg-gradient-to-r from-amber-400 to-yellow-300 px-5 py-1 text-sm font-black text-slate-950 shadow-[0_5px_0_#000]">
                <span className="inline-block skew-x-6">
                  ★ SÜPER HAZIR! [SAĞ TIK / E]
                </span>
              </div>
            )}

            {hud.banner && hud.introTimer <= 0 && (
              <div className="-skew-x-6 rounded-3xl border-4 border-black bg-[#0b1842]/92 px-8 py-3 text-center shadow-[0_8px_0_#000]">
                <div
                  className="skew-x-6 text-3xl font-black tracking-wider drop-shadow-[0_3px_0_#000]"
                  style={{ color: hud.banner.color }}
                >
                  {hud.banner.text}
                </div>
                <div className="mt-0.5 skew-x-6 text-xs font-bold text-white">{hud.banner.sub}</div>
              </div>
            )}

            {!hud.alive && hud.mode !== 'showdown' && (
              <div className="rounded-2xl border-2 border-black bg-black/80 px-5 py-2 text-sm font-black text-amber-300">
                {hud.mode === 'knockout'
                  ? 'Elendin! Sonraki rauntta yeniden doğacaksın...'
                  : `Yeniden Doğuş: ${hud.respawnTimer} sn...`}
              </div>
            )}
          </div>

          {/* Bottom Controls: Center-Left Pin/WASD Bar (clear of bottom-left minimap!) + Bottom-Right Action Circles with Explicit Keybinds */}
          <div className="flex items-end justify-end gap-3 pl-[168px]">
            {/* Bottom-Center: [WASD] Move Pill + Interactive [1-4] Rozet (Pin) Bar */}
            <div className="mr-auto hidden flex-col items-start gap-1.5 md:flex">
              <div className="flex items-center gap-1.5">
                {PIN_BUTTONS.map((pb) => (
                  <button
                    key={pb.kind}
                    type="button"
                    onClick={() => {
                      queuedPinRef.current = pb.kind;
                    }}
                    title={`${pb.label} Rozeti (${pb.key} tuşu)`}
                    className="pointer-events-auto flex items-center gap-1 rounded-xl border-2 border-black bg-[#101f4d]/92 px-2 py-1 text-xs font-black text-white shadow-[0_3px_0_#000] transition hover:scale-105 hover:bg-[#1c357d] active:translate-y-0.5"
                  >
                    <span className="rounded bg-amber-400 px-1 py-0.5 font-mono text-[9px] font-black leading-none text-slate-950">
                      {pb.key}
                    </span>
                    <span className="text-sm leading-none">{pb.emoji}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-xl border-2 border-black bg-[#0b1842]/88 px-3 py-1 text-[10px] font-black text-sky-100 shadow">
                <span className="rounded border border-black bg-sky-400 px-1.5 py-0.5 font-mono text-[9px] text-slate-950">
                  WASD
                </span>
                <span>Hareket</span>
                <span className="text-white/30">•</span>
                <span className="text-amber-300">Kısa Tık = Oto-Nişan</span>
                <span className="text-white/30">•</span>
                <span className="text-emerald-300">Basılı Tut = Manuel Nişan</span>
              </div>
            </div>

            {/* Bottom-Right: Clickable Attack + Gadget + Hypercharge + SUPER Circles with Key Badges! */}
            <div className="flex items-end gap-3">
              {/* Primary Attack Circular Button (Clickable Auto-Aim + Keybind Indicator) */}
              <div className="flex flex-col items-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    queuedAutoFireRef.current = true;
                  }}
                  title="Ana Saldırı — Tıkla: Oto-Nişan (Sol Tık / Space)"
                  className="pointer-events-auto flex h-15 w-15 flex-col items-center justify-center rounded-full border-4 border-black bg-gradient-to-b from-rose-400 to-red-600 text-white shadow-[0_4px_0_#000] transition hover:scale-105 active:translate-y-0.5"
                >
                  <Crosshair className="h-5 w-5" />
                  <div className="font-mono text-[10px] font-black">{Math.floor(hud.ammo)}/3</div>
                </button>
                <span className="mt-1 rounded-md border-2 border-black bg-slate-950/92 px-1.5 py-0.5 font-mono text-[9px] font-black text-rose-300 shadow">
                  SOL / SPACE
                </span>
              </div>

              {/* Emerald Gadget Circular Button (Clickable Auto-Aim + [Q / F] Badge) */}
              <div className="flex flex-col items-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (hud.gadgetsLeft > 0 && hud.gadgetCooldown <= 0) {
                      queuedAutoGadgetRef.current = true;
                    }
                  }}
                  title={`${spec.gadgetName}: ${spec.gadgetDesc}`}
                  className={`pointer-events-auto flex h-16 w-16 flex-col items-center justify-center rounded-full border-4 border-black text-center shadow-[0_4px_0_#000] transition ${
                    hud.gadgetsLeft > 0 && hud.gadgetCooldown <= 0
                      ? 'bg-gradient-to-b from-emerald-300 to-emerald-500 text-slate-950 hover:scale-105 active:translate-y-0.5'
                      : 'cursor-not-allowed bg-slate-800/90 text-slate-400'
                  }`}
                >
                  <Zap className="h-4 w-4" />
                  <div className="text-[9px] font-black leading-none">AKSESUAR</div>
                  <div className="font-mono text-[11px] font-black">
                    {hud.gadgetCooldown > 0 ? `${hud.gadgetCooldown}s` : `${hud.gadgetsLeft}/3`}
                  </div>
                </button>
                <span className="mt-1 rounded-md border-2 border-black bg-slate-950/92 px-2 py-0.5 font-mono text-[9px] font-black text-emerald-300 shadow">
                  Q / F
                </span>
              </div>

              {/* Purple HYPERCHARGE Circular Button with Explicit [C / SHIFT] Badge */}
              <div className="flex flex-col items-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (hud.hyperCharge >= 100 && hud.hyperTimer <= 0) {
                      queuedHyperRef.current = true;
                    }
                  }}
                  title={`${spec.hyperName}: ${spec.hyperDesc}`}
                  className={`pointer-events-auto relative flex h-16 w-16 flex-col items-center justify-center rounded-full border-4 border-black text-center shadow-[0_4px_0_#000] transition ${
                    hud.hyperTimer > 0
                      ? 'animate-pulse bg-gradient-to-b from-fuchsia-400 via-purple-500 to-fuchsia-700 text-white shadow-[0_0_24px_rgba(217,70,239,0.95)]'
                      : hud.hyperCharge >= 100
                        ? 'animate-bounce bg-gradient-to-b from-fuchsia-300 via-purple-400 to-fuchsia-600 text-slate-950 shadow-[0_0_22px_rgba(217,70,239,0.9)] hover:scale-105'
                        : 'bg-[#1a103b]/95 text-fuchsia-200'
                  }`}
                  style={{
                    backgroundImage:
                      hud.hyperCharge < 100 && hud.hyperTimer <= 0
                        ? `conic-gradient(#d946ef ${hud.hyperCharge * 3.6}deg, #1a103b 0deg)`
                        : undefined,
                  }}
                >
                  <div
                    className={`flex h-12 w-12 flex-col items-center justify-center rounded-full ${
                      hud.hyperCharge >= 100 || hud.hyperTimer > 0 ? '' : 'bg-[#120b2a]'
                    }`}
                  >
                    <Flame className="h-4 w-4" />
                    <div className="text-[8px] font-black leading-none">
                      {hud.hyperTimer > 0 ? `${hud.hyperTimer}s` : hud.hyperCharge >= 100 ? 'HİPER!' : `${hud.hyperCharge}%`}
                    </div>
                  </div>
                </button>
                <span className="mt-1 rounded-md border-2 border-black bg-slate-950/92 px-2 py-0.5 font-mono text-[9px] font-black text-fuchsia-300 shadow">
                  C / SHIFT
                </span>
              </div>

              {/* Golden SUPER Circular Charge Gauge (Clickable Auto-Super + [SAĞ / E] Badge) */}
              <div className="flex flex-col items-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (hud.superCharge >= 100) {
                      queuedAutoSuperRef.current = true;
                    }
                  }}
                  title={`${spec.superName}: ${spec.superDesc}`}
                  className={`pointer-events-auto relative flex h-22 w-22 flex-col items-center justify-center rounded-full border-4 border-black text-center shadow-[0_5px_0_#000] transition ${
                    hud.superCharge >= 100
                      ? 'animate-pulse bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 text-slate-950 shadow-[0_0_28px_rgba(250,204,21,0.9)] hover:scale-105 active:translate-y-0.5'
                      : 'cursor-not-allowed bg-[#0e1f52]/95 text-amber-200'
                  }`}
                  style={{
                    backgroundImage:
                      hud.superCharge < 100
                        ? `conic-gradient(#facc15 ${hud.superCharge * 3.6}deg, #10204f 0deg)`
                        : undefined,
                  }}
                >
                  <div
                    className={`flex h-16 w-16 flex-col items-center justify-center rounded-full ${
                      hud.superCharge >= 100 ? '' : 'bg-[#0b1842]'
                    }`}
                  >
                    <Flame className="h-5 w-5" />
                    <div className="text-[10px] font-black leading-tight">
                      {hud.superCharge >= 100 ? 'SÜPER!' : `${hud.superCharge}%`}
                    </div>
                    <div className="max-w-[54px] truncate text-[8px] font-bold">{spec.superName}</div>
                  </div>
                </button>
                <span className="mt-1 rounded-md border-2 border-black bg-slate-950/92 px-2 py-0.5 font-mono text-[9px] font-black text-amber-300 shadow">
                  SAĞ TIK / E
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* === 2-STAGE BRAWL STARS POST-MATCH MVP & REWARDS SCREEN === */}
      {result && (
        <PostMatchScreen
          result={result}
          save={save}
          isMultiplayer={activeMatch.config.isMultiplayer}
          isSpectator={Boolean(activeMatch.isSpectator)}
          rematchVotes={mpRoom?.rematchVotes?.length ?? 0}
          rematchTotal={mpRoom ? mpRoom.players.filter((p) => p.connected !== false).length : 0}
          hasVotedRematch={Boolean(mpRoom?.rematchVotes?.includes(mpPlayerId))}
          onOpenStarrDrop={() => setOpenRewardStarr(true)}
          onReplay={() => {
            if (activeMatch.config.isMultiplayer) {
              mpClientRef.current?.voteRematch();
              return;
            }
            const prevCfg = { ...activeMatch.config };
            rewardedRef.current = false;
            setResult(null);
            setActiveMatch(null);
            setTimeout(() => setActiveMatch({ isHost: true, config: prevCfg }), 20);
          }}
          onExit={() => {
            if (mpRoom && activeMatch.isHost) mpClientRef.current?.send({ type: 'return_lobby' });
            setActiveMatch(null);
            setResult(null);
          }}
        />
      )}

      {openRewardStarr && save.pendingStarrDrops > 0 && (
        <StarrDropModal
          save={save}
          onClaimed={(next) => setSave(next)}
          onClose={() => setOpenRewardStarr(false)}
        />
      )}
    </div>
  );
};
