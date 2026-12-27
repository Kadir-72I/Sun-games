import { useEffect, useRef, useState } from 'react';
import {
  Users,
  Swords,
  Shield,
  Copy,
  Check,
  Play,
  LogOut,
  Crown,
  Sparkles,
  Heart,
  Zap,
  AlertTriangle,
  Trophy,
  Globe,
  RefreshCw,
  Eye,
  Lock,
  UserMinus,
  RotateCcw,
} from 'lucide-react';
import { MpChatBox, MpInviteCard, MpPingBadge } from '../../../components/MpRoomTools';
import { coreAudio } from '../../../engine/audio';
import { getRecommended2dDpr } from '../../../engine/gpuPerf';
import { InputManager } from '../../../engine/input';
import { damp } from '../../../engine/math';
import { consumePendingInvite, type MpChatMessage } from '../../../engine/mpUtils';
import { solarisAudio } from '../audio';
import { BIOMES, getHeroById, HEROES } from '../data';
import { clearFloorTextureCache } from '../floorTextures';
import { renderMultiplayerWorld } from '../multiplayer/mpRenderer';
import { MultiplayerSimulation } from '../multiplayer/mpSimulation';
import {
  SolarisMpClient,
  type MpEnemySnap,
  type MpMatchSummary,
  type MpMode,
  type MpPlayerSnap,
  type MpProjSnap,
  type MpRoomState,
  type MpWorldSnapshot,
  type SolarisRoomListing,
} from '../multiplayer/protocol';
import type { BiomeId, HeroId, SolarisSaveData } from '../types';

interface MultiplayerViewProps {
  save: SolarisSaveData;
  onAwardEssence: (amount: number) => void;
}

export function MultiplayerView({ save, onAwardEssence }: MultiplayerViewProps) {
  const [connected, setConnected] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<MpRoomState | null>(null);
  const [publicRooms, setPublicRooms] = useState<SolarisRoomListing[]>([]);
  const [localHost, setLocalHost] = useState('');
  const [serverHostInput, setServerHostInput] = useState('');
  const [nickname, setNickname] = useState(() => `Güneş_${Math.floor(10 + Math.random() * 89)}`);
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [chosenHero, setChosenHero] = useState<HeroId>(save.lastHero);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedIp, setCopiedIp] = useState(false);
  const [isSpectator, setIsSpectator] = useState(false);
  const [chatMsgs, setChatMsgs] = useState<MpChatMessage[]>([]);
  const [emoteToast, setEmoteToast] = useState<string | null>(null);

  const [inMatch, setInMatch] = useState(false);
  const [snap, setSnap] = useState<MpWorldSnapshot | null>(null);
  const [summary, setSummary] = useState<MpMatchSummary | null>(null);

  const clientRef = useRef<SolarisMpClient | null>(null);
  const simRef = useRef<MultiplayerSimulation | null>(null);
  const latestSnapRef = useRef<MpWorldSnapshot | null>(null);
  const lastSnapAtRef = useRef<number>(0);
  const hasHudSnapRef = useRef<boolean>(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const rafRef = useRef<number>(0);
  const pendingCardPickRef = useRef<number>(-1);
  const playerIdRef = useRef<string | null>(null);
  const rewardedRef = useRef(false);

  useEffect(() => {
    const client = new SolarisMpClient({
      onOpen: () => {
        setConnected(true);
        setErrorMsg(null);
      },
      onClose: () => {
        setConnected(false);
        stopMatchLoop();
        setInMatch(false);
        setRoom((prev) => {
          if (prev) {
            setErrorMsg('Sunucu bağlantısı koptu — otomatik yeniden bağlanılıyor...');
          }
          return null;
        });
      },
      onWelcome: (id) => {
        playerIdRef.current = id;
        setPlayerId(id);
      },
      onRoomsList: (rooms, hostAddr) => {
        setPublicRooms(rooms);
        if (hostAddr) setLocalHost(hostAddr);
      },
      onRoomState: (r) => {
        setRoom(r);
        setErrorMsg(null);
        if (!r.inGame) {
          stopMatchLoop();
          setInMatch(false);
          setSummary(null);
        }
      },
      onSpectatorJoined: (r) => {
        setIsSpectator(true);
        setRoom(r);
        setErrorMsg(null);
      },
      onKicked: (msg) => {
        stopMatchLoop();
        setRoom(null);
        setInMatch(false);
        setIsSpectator(false);
        setSummary(null);
        setErrorMsg(msg);
      },
      onChat: (msg) => {
        setChatMsgs((prev) => [...prev.slice(-39), msg]);
      },
      onEmote: (ev) => {
        setEmoteToast(`${ev.fromName}: ${ev.emote}`);
        window.setTimeout(() => setEmoteToast(null), 2600);
      },
      onMatchStart: (startedRoom, opts) => {
        setRoom(startedRoom);
        setSummary(null);
        rewardedRef.current = false;
        const spec = Boolean(opts?.spectator) || !startedRoom.players.some((p) => p.id === playerIdRef.current);
        setIsSpectator(spec);
        setInMatch(true);
        solarisAudio.setMusicMode(startedRoom.biomeId);
        startMatchLoop(startedRoom);
      },
      onClientInput: (fromId, input) => {
        simRef.current?.setPlayerInput(fromId, input);
      },
      onHostState: (state) => {
        latestSnapRef.current = state;
        lastSnapAtRef.current = performance.now();
        // Only push immediately for initial HUD mount; subsequent Guest HUD updates are throttled to ~10 Hz in RAF loop
        if (!hasHudSnapRef.current) {
          hasHudSnapRef.current = true;
          setSnap(state);
        }
      },
      onPing: (ms) => setPingMs(ms),
      onMatchEnd: (matchSummary) => {
        stopMatchLoop();
        setSummary(matchSummary);
        solarisAudio.setMusicMode('menu');
        if (matchSummary.victory) {
          solarisAudio.playVictory();
        }
        if (!rewardedRef.current) {
          rewardedRef.current = true;
          const myRes = matchSummary.results.find((r) => r.id === playerIdRef.current);
          if (myRes && myRes.essenceReward > 0) {
            onAwardEssence(myRes.essenceReward);
          }
        }
      },
      onHostLeft: () => {
        stopMatchLoop();
        setInMatch(false);
        setErrorMsg('Oda kurucusu ayrıldı — yeni kurucu atandı.');
      },
      onPlayerLeft: (leftId) => {
        simRef.current?.removePlayer(leftId);
      },
      onError: (msg) => setErrorMsg(msg),
    });

    clientRef.current = client;
    client.connect();

    const inv = consumePendingInvite('solaris-eclipse');
    if (inv) {
      client.joinRoomAtHost(
        inv.host ?? '',
        inv.code,
        nickname,
        chosenHero,
        inv.password ?? '',
        Boolean(inv.spectator),
      );
    }

    return () => {
      stopMatchLoop();
      solarisAudio.setMusicMode('menu');
      client.disconnect();
      clearFloorTextureCache();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopMatchLoop = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    resizeObserverRef.current?.disconnect();
    resizeObserverRef.current = null;
    inputRef.current?.detach();
    inputRef.current = null;
    simRef.current = null;
    hasHudSnapRef.current = false;
  };

  const startMatchLoop = (startedRoom: MpRoomState) => {
    stopMatchLoop();
    const isHost = startedRoom.hostId === playerIdRef.current;

    let mountAttempts = 0;
    const tryMountCanvas = () => {
      const canvas = canvasRef.current;
      if (!canvas) {
        if (++mountAttempts < 24) {
          rafRef.current = requestAnimationFrame(tryMountCanvas);
        }
        return;
      }
      const input = new InputManager();
      input.attach(canvas);
      inputRef.current = input;

      if (isHost) {
        const sim = new MultiplayerSimulation(startedRoom, (matchSummary) => {
          clientRef.current?.send({ type: 'match_end', summary: matchSummary });
        });
        simRef.current = sim;
      }

      // Track canvas dimensions via ResizeObserver (zero per-frame getBoundingClientRect!)
      let viewW = canvas.clientWidth || window.innerWidth || 1280;
      let viewH = canvas.clientHeight || window.innerHeight || 720;
      let currentDpr = getRecommended2dDpr();

      const syncCanvasSize = (w: number, h: number) => {
        viewW = Math.max(320, w);
        viewH = Math.max(240, h);
        currentDpr = getRecommended2dDpr();
        const tw = Math.max(320, Math.floor(viewW * currentDpr));
        const th = Math.max(240, Math.floor(viewH * currentDpr));
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
      };

      const initRect = canvas.getBoundingClientRect();
      syncCanvasSize(initRect.width || viewW, initRect.height || viewH);

      resizeObserverRef.current?.disconnect();
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver((entries) => {
          const entry = entries[0];
          if (entry) syncCanvasSize(entry.contentRect.width, entry.contentRect.height);
        });
        ro.observe(canvas);
        resizeObserverRef.current = ro;
      }

      const ctx = canvas.getContext('2d');
      let camX = 0;
      let camY = 0;
      let lastTime = performance.now();
      let netTimer = 0.045; // trigger initial host snapshot immediately on frame 1
      let uiSyncTimer = 0.1;
      let lastMpAttackSfxAt = 0;
      let lastKnownLevel = 1;
      let lastKnownKills = 0;
      let lastKnownHp = 9999;
      let bossSoundPlayed = false;
      let hostLastBroadcastSnap: MpWorldSnapshot | null = null;

      // Preallocated Host render snapshot (reused in-place at 60 FPS; createSnapshot() only runs at ~24 Hz broadcast!)
      const hostRenderSnap: MpWorldSnapshot = {
        mode: startedRoom.mode,
        biomeId: startedRoom.biomeId,
        arenaRadius: 880,
        elapsed: 0,
        wave: 1,
        totalWaves: 10,
        waveRemaining: 0,
        pvpRound: 1,
        pvpMaxRounds: 3,
        banner: null,
        bannerSub: null,
        players: [],
        enemies: [],
        projectiles: [],
        slashes: [],
        runes: [],
        shockwaves: [],
      };

      // Preallocated Guest interpolation & scratch render buffers (zero per-frame .map({...}) or new Set()!)
      const smoothPlayers = new Map<string, { x: number; y: number }>();
      const smoothEnemies = new Map<number, { x: number; y: number }>();
      const activeEnemyIds = new Set<number>();
      const interpPlayersBuf: MpPlayerSnap[] = [];
      const interpEnemiesBuf: MpEnemySnap[] = [];
      const interpProjBuf: MpProjSnap[] = [];
      const guestRenderSnap: MpWorldSnapshot = {
        mode: startedRoom.mode,
        biomeId: startedRoom.biomeId,
        arenaRadius: 880,
        elapsed: 0,
        wave: 1,
        totalWaves: 10,
        waveRemaining: 0,
        pvpRound: 1,
        pvpMaxRounds: 3,
        banner: null,
        bannerSub: null,
        players: interpPlayersBuf,
        enemies: interpEnemiesBuf,
        projectiles: interpProjBuf,
        slashes: [],
        runes: [],
        shockwaves: [],
      };

      let predLocal: { x: number; y: number; initialized: boolean } = {
        x: 0,
        y: 0,
        initialized: false,
      };
      let lastSentKey = '';

      const loop = (now: number) => {
        rafRef.current = requestAnimationFrame(loop);
        if (document.hidden) {
          lastTime = now;
          return;
        }
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;

        const curCanvas = canvasRef.current;
        const curInput = inputRef.current;
        if (!curCanvas || !curInput) return;

        try {
          // Quick 1/2/3 card hotkeys in Co-op
          if (curInput.wasPressed('Digit1')) pendingCardPickRef.current = 0;
          if (curInput.wasPressed('Digit2')) pendingCardPickRef.current = 1;
          if (curInput.wasPressed('Digit3')) pendingCardPickRef.current = 2;

          const move = curInput.getMoveVector();
          const myId = playerIdRef.current ?? '';
          const mySnap = latestSnapRef.current?.players.find((p) => p.id === myId);
          const refX = !isHost && predLocal.initialized ? predLocal.x : (mySnap?.x ?? 0);
          const refY = !isHost && predLocal.initialized ? predLocal.y : (mySnap?.y ?? 0);

          const worldMouseX = curInput.mouseX - viewW * 0.5 + camX;
          const worldMouseY = curInput.mouseY - viewH * 0.5 + camY;
          const aimAngle = Math.atan2(worldMouseY - refY, worldMouseX - refX);

          const localInput = {
            moveX: Number(move.x.toFixed(2)),
            moveY: Number(move.y.toFixed(2)),
            aimAngle: Number(aimAngle.toFixed(2)),
            attack: curInput.isMouseDown(0) || curInput.isDown('KeyJ'),
            dash:
              curInput.wasPressed('Space') ||
              curInput.wasPressed('ShiftLeft') ||
              curInput.wasPressed('ShiftRight'),
            active:
              curInput.wasMousePressed(2) ||
              curInput.wasPressed('KeyE') ||
              curInput.wasPressed('KeyQ'),
            pickCardIdx: pendingCardPickRef.current,
          };
          pendingCardPickRef.current = -1;

          // Lightweight MP combat SFX cues (local input + snapshot state diffs)
          if (mySnap && !mySnap.downed) {
            if (localInput.attack && now - lastMpAttackSfxAt > 240) {
              lastMpAttackSfxAt = now;
              solarisAudio.playHeroPrimary(mySnap.heroId as HeroId);
            }
            if (localInput.dash && mySnap.dashRatio >= 0.95) {
              solarisAudio.playDash();
            }
            if (localInput.active && mySnap.activeRatio >= 0.95) {
              solarisAudio.playHeroUlt(mySnap.heroId as HeroId);
            }
            if (mySnap.level > lastKnownLevel) {
              lastKnownLevel = mySnap.level;
              solarisAudio.playLevelUp();
            }
            if (mySnap.kills > lastKnownKills) {
              lastKnownKills = mySnap.kills;
              solarisAudio.playHit(false);
            }
            if (mySnap.hp < lastKnownHp && lastKnownHp < 9999) {
              solarisAudio.playPlayerHurt();
            }
            lastKnownHp = mySnap.hp;
          }
          const hasBossNow = Boolean(latestSnapRef.current?.enemies.some((e) => e.kind === 'boss'));
          if (hasBossNow && !bossSoundPlayed) {
            bossSoundPlayed = true;
            solarisAudio.setMusicMode('boss');
            solarisAudio.playBossHorn();
          } else if (!hasBossNow && bossSoundPlayed) {
            bossSoundPlayed = false;
            solarisAudio.setMusicMode(startedRoom.biomeId);
          }

          netTimer += dt;
          uiSyncTimer += dt;

          let renderSnap: MpWorldSnapshot | null = null;
          if (isHost && simRef.current) {
            simRef.current.setPlayerInput(myId, localInput);
            simRef.current.update(dt);

            // Zero-GC in-place render state for smooth 60 FPS Host canvas
            renderSnap = simRef.current.populateRenderSnapshot(hostRenderSnap);
            latestSnapRef.current = renderSnap;
            lastSnapAtRef.current = now;

            // Only build & send a fresh network snapshot when actually broadcasting (~24 Hz)
            if (netTimer >= 0.042) {
              netTimer = 0;
              hostLastBroadcastSnap = simRef.current.createSnapshot();
              clientRef.current?.send({ type: 'host_state', state: hostLastBroadcastSnap }, true);
            }
            // Throttle React HUD updates to ~10 Hz using the broadcast snapshot
            if (uiSyncTimer >= 0.1) {
              uiSyncTimer = 0;
              const hudSnap = hostLastBroadcastSnap ?? simRef.current.createSnapshot();
              hostLastBroadcastSnap = hudSnap;
              hasHudSnapRef.current = true;
              setSnap(hudSnap);
            }
          } else {
            // Client-Side Prediction for zero-lag local movement even on 250ms internet!
            if (mySnap && latestSnapRef.current) {
              if (!predLocal.initialized) {
                predLocal = { x: mySnap.x, y: mySnap.y, initialized: true };
              }
              const drift = Math.hypot(mySnap.x - predLocal.x, mySnap.y - predLocal.y);
              if (mySnap.downed || drift > 190) {
                // Hard snap on round reset / revive / huge drift
                predLocal.x = mySnap.x;
                predLocal.y = mySnap.y;
              } else {
                const heroSpd = getHeroById(mySnap.heroId).stats.speed;
                predLocal.x += localInput.moveX * heroSpd * dt;
                predLocal.y += localInput.moveY * heroSpd * dt;
                // Gentle authoritative reconciliation
                predLocal.x = damp(predLocal.x, mySnap.x, 7.5, dt);
                predLocal.y = damp(predLocal.y, mySnap.y, 7.5, dt);
                const dLim = Math.hypot(predLocal.x, predLocal.y);
                const maxLim = latestSnapRef.current.arenaRadius - 29;
                if (dLim > maxLim && dLim > 0.01) {
                  predLocal.x = (predLocal.x / dLim) * maxLim;
                  predLocal.y = (predLocal.y / dLim) * maxLim;
                }
              }
            }

            // Bandwidth-saving input delta + urgent flush
            const urgent = localInput.dash || localInput.active || localInput.pickCardIdx >= 0;
            const key = `${localInput.moveX},${localInput.moveY},${localInput.attack},${Math.round(localInput.aimAngle * 8)}`;
            if (urgent || (netTimer >= 0.05 && key !== lastSentKey) || netTimer >= 0.14) {
              netTimer = 0;
              lastSentKey = key;
              clientRef.current?.send({ type: 'client_input', input: localInput }, !urgent);
            }

            const rawSnap = latestSnapRef.current;
            if (rawSnap) {
              // Throttle Guest React HUD updates to ~10 Hz while canvas reads latestSnapRef at 60 FPS
              if (uiSyncTimer >= 0.1) {
                uiSyncTimer = 0;
                hasHudSnapRef.current = true;
                setSnap(rawSnap);
              }

              // Zero-allocation in-place 60 FPS entity interpolation into preallocated scratch buffers
              const dtSinceSnap = Math.min(0.12, Math.max(0, (now - lastSnapAtRef.current) / 1000));
              activeEnemyIds.clear();

              const rawPlayers = rawSnap.players;
              for (let i = 0; i < rawPlayers.length; i++) {
                const pl = rawPlayers[i];
                let slot = interpPlayersBuf[i];
                if (!slot) {
                  slot = { ...pl };
                  interpPlayersBuf[i] = slot;
                } else {
                  slot.id = pl.id;
                  slot.name = pl.name;
                  slot.heroId = pl.heroId;
                  slot.color = pl.color;
                  slot.hp = pl.hp;
                  slot.maxHp = pl.maxHp;
                  slot.shield = pl.shield;
                  slot.downed = pl.downed;
                  slot.reviveProgress = pl.reviveProgress;
                  slot.dashRatio = pl.dashRatio;
                  slot.activeRatio = pl.activeRatio;
                  slot.activeCooldownSec = pl.activeCooldownSec;
                  slot.berserk = pl.berserk;
                  slot.furyTimer = pl.furyTimer;
                  slot.kills = pl.kills;
                  slot.damageDealt = pl.damageDealt;
                  slot.roundWins = pl.roundWins;
                  slot.level = pl.level;
                  slot.xpRatio = pl.xpRatio;
                  slot.pendingCards = pl.pendingCards;
                  slot.orbitalsCount = pl.orbitalsCount;
                  slot.orbitalAngle = pl.orbitalAngle;
                  slot.auraRadius = pl.auraRadius;
                }

                if (pl.id === myId && predLocal.initialized) {
                  slot.x = predLocal.x;
                  slot.y = predLocal.y;
                  slot.aimAngle = aimAngle;
                } else {
                  let prev = smoothPlayers.get(pl.id);
                  if (!prev) {
                    prev = { x: pl.x, y: pl.y };
                    smoothPlayers.set(pl.id, prev);
                  }
                  const jump = Math.hypot(pl.x - prev.x, pl.y - prev.y);
                  const nx = jump > 220 ? pl.x : damp(prev.x, pl.x, 16, dt);
                  const ny = jump > 220 ? pl.y : damp(prev.y, pl.y, 16, dt);
                  prev.x = nx;
                  prev.y = ny;
                  slot.x = nx;
                  slot.y = ny;
                  slot.aimAngle = pl.aimAngle;
                }
              }
              interpPlayersBuf.length = rawPlayers.length;

              const rawEnemies = rawSnap.enemies;
              for (let i = 0; i < rawEnemies.length; i++) {
                const e = rawEnemies[i];
                activeEnemyIds.add(e.id);
                let prev = smoothEnemies.get(e.id);
                if (!prev) {
                  prev = { x: e.x, y: e.y };
                  smoothEnemies.set(e.id, prev);
                }
                const nx = damp(prev.x, e.x, 15, dt);
                const ny = damp(prev.y, e.y, 15, dt);
                prev.x = nx;
                prev.y = ny;

                let slot = interpEnemiesBuf[i];
                if (!slot) {
                  slot = { ...e, x: nx, y: ny };
                  interpEnemiesBuf[i] = slot;
                } else {
                  slot.id = e.id;
                  slot.kind = e.kind;
                  slot.name = e.name;
                  slot.title = e.title;
                  slot.x = nx;
                  slot.y = ny;
                  slot.radius = e.radius;
                  slot.hp = e.hp;
                  slot.maxHp = e.maxHp;
                  slot.color = e.color;
                  slot.coreColor = e.coreColor;
                  slot.hitFlash = e.hitFlash;
                  slot.bossPhase = e.bossPhase;
                }
              }
              interpEnemiesBuf.length = rawEnemies.length;
              for (const id of smoothEnemies.keys()) {
                if (!activeEnemyIds.has(id)) smoothEnemies.delete(id);
              }

              // Smooth dead-reckoning for projectiles between snapshots (in-place)
              const rawProjs = rawSnap.projectiles;
              for (let i = 0; i < rawProjs.length; i++) {
                const pr = rawProjs[i];
                let slot = interpProjBuf[i];
                if (!slot) {
                  slot = {
                    x: pr.x + pr.vx * dtSinceSnap,
                    y: pr.y + pr.vy * dtSinceSnap,
                    vx: pr.vx,
                    vy: pr.vy,
                    r: pr.r,
                    color: pr.color,
                    core: pr.core,
                    ownerId: pr.ownerId,
                  };
                  interpProjBuf[i] = slot;
                } else {
                  slot.x = pr.x + pr.vx * dtSinceSnap;
                  slot.y = pr.y + pr.vy * dtSinceSnap;
                  slot.vx = pr.vx;
                  slot.vy = pr.vy;
                  slot.r = pr.r;
                  slot.color = pr.color;
                  slot.core = pr.core;
                  slot.ownerId = pr.ownerId;
                }
              }
              interpProjBuf.length = rawProjs.length;

              guestRenderSnap.mode = rawSnap.mode;
              guestRenderSnap.biomeId = rawSnap.biomeId;
              guestRenderSnap.arenaRadius = rawSnap.arenaRadius;
              guestRenderSnap.elapsed = rawSnap.elapsed;
              guestRenderSnap.wave = rawSnap.wave;
              guestRenderSnap.totalWaves = rawSnap.totalWaves;
              guestRenderSnap.waveRemaining = rawSnap.waveRemaining;
              guestRenderSnap.pvpRound = rawSnap.pvpRound;
              guestRenderSnap.pvpMaxRounds = rawSnap.pvpMaxRounds;
              guestRenderSnap.banner = rawSnap.banner;
              guestRenderSnap.bannerSub = rawSnap.bannerSub;
              guestRenderSnap.slashes = rawSnap.slashes;
              guestRenderSnap.runes = rawSnap.runes;
              guestRenderSnap.shockwaves = rawSnap.shockwaves;
              renderSnap = guestRenderSnap;
            }
          }

          if (renderSnap) {
            const me = renderSnap.players.find((p) => p.id === myId) ?? renderSnap.players[0];
            if (me) {
              camX = damp(camX, me.x, 10, dt);
              camY = damp(camY, me.y, 10, dt);
            }
            if (ctx) {
              ctx.save();
              ctx.scale(currentDpr, currentDpr);
              renderMultiplayerWorld(ctx, renderSnap, myId, camX, camY, viewW, viewH);
              ctx.restore();
            }
          }
        } catch (err) {
          console.error('[SOLARIS MP loop error]', err);
        }

        curInput.endFrame();
      };

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(tryMountCanvas);
  };

  const isHost = Boolean(room && playerId && room.hostId === playerId);
  const myRoomPlayer = room?.players.find((p) => p.id === playerId) ?? null;

  const handleCreateRoom = (mode: MpMode) => {
    coreAudio.playUiClick(740);
    setErrorMsg(null);
    setIsSpectator(false);
    clientRef.current?.send({
      type: 'create_room',
      name: nickname,
      heroId: chosenHero,
      mode,
      biomeId: 'temple',
      password: createPassword,
    });
  };

  const handleJoinRoom = (spectator = false) => {
    if (!joinCode.trim()) return;
    coreAudio.playUiClick(700);
    setErrorMsg(null);
    clientRef.current?.joinRoomAtHost(
      serverHostInput.trim(),
      joinCode.trim().toUpperCase(),
      nickname,
      chosenHero,
      joinPassword,
      spectator,
    );
  };

  const handleQuickJoinListing = (listing: SolarisRoomListing, spectator = false) => {
    coreAudio.playUiClick(720);
    setErrorMsg(null);
    const targetHost = listing.isLocal ? '' : `${listing.hostIp}:${listing.port}`;
    clientRef.current?.joinRoomAtHost(
      targetHost,
      listing.code,
      nickname,
      chosenHero,
      joinPassword,
      spectator,
    );
  };

  const handleCopyCode = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // === LIVE MULTIPLAYER ARENA OVERLAY ===
  if (inMatch) {
    const me = snap?.players.find((p) => p.id === playerId) ?? null;
    const boss = snap?.enemies.find((e) => e.kind === 'boss') ?? null;

    return (
      <div className="fixed inset-0 top-12 z-30 bg-[#07060c] overflow-hidden">
        <canvas ref={canvasRef} className="block w-full h-full cursor-crosshair" />

        {/* Live Match HUD */}
        {snap && me && (
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4">
            {/* Top Bar */}
            <div className="flex items-start justify-between gap-4">
              {/* Party / Opponent Roster */}
              <div className="space-y-1.5 min-w-[200px]">
                {snap.players.map((pl) => (
                  <div
                    key={pl.id}
                    className={`px-3 py-1.5 rounded-xl bg-black/88 border text-xs flex items-center justify-between gap-3 ${
                      pl.id === playerId ? 'border-amber-400/60' : 'border-white/15'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: pl.downed ? '#f43f5e' : pl.color }}
                      />
                      <span className="font-bold text-white">{pl.name}</span>
                      {snap.mode === 'pvp' && (
                        <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                          {pl.roundWins}G
                        </span>
                      )}
                    </div>
                    <span className="font-mono-num text-[11px] text-emerald-300">
                      {pl.downed ? 'DÜŞTÜ' : `${pl.hp}/${pl.maxHp}`}
                    </span>
                  </div>
                ))}
              </div>

              {/* Center Mode / Boss Header */}
              <div className="flex flex-col items-center">
                {boss ? (
                  <div className="w-[min(480px,50vw)] rounded-2xl bg-black/75 border border-purple-400/50 px-4 py-2">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-display font-bold text-amber-200">
                        {boss.name} — {boss.title}
                      </span>
                      <span className="font-mono-num text-purple-200">
                        {boss.hp}/{boss.maxHp}
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-purple-500 to-amber-400"
                        style={{ width: `${Math.max(0, (boss.hp / Math.max(1, boss.maxHp)) * 100)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="px-5 py-2 rounded-2xl bg-black/65 border border-amber-500/30 text-center">
                    <div className="font-display text-sm font-extrabold text-amber-200">
                      {snap.mode === 'coop'
                        ? `CO-OP • DALGA ${snap.wave} / ${snap.totalWaves}`
                        : `ARENA PvP • RAUND ${snap.pvpRound} / ${snap.pvpMaxRounds}`}
                    </div>
                    <div className="text-[11px] text-amber-100/70">
                      {snap.mode === 'coop'
                        ? `Kalan Düşman: ${snap.waveRemaining} • Eşit Güç`
                        : 'İlk 2 Raundu Kazanan Şampiyon!'}
                    </div>
                  </div>
                )}

                {/* Non-blocking 1-2-3 Quick Card Strip for Local Player (Co-op) */}
                {me.pendingCards.length > 0 && (
                  <div className="pointer-events-auto mt-3 flex items-center gap-2 bg-[#0a0c12]/94 border border-amber-400/50 rounded-2xl p-2 shadow-2xl">
                    <span className="text-[10px] font-extrabold text-amber-300 px-2">
                      SEVİYE {me.level}!
                    </span>
                    {me.pendingCards.map((c, idx) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          coreAudio.playUiClick(780);
                          pendingCardPickRef.current = idx;
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white/8 hover:bg-amber-500/25 border border-amber-400/35 text-left transition cursor-pointer"
                      >
                        <div className="text-[11px] font-bold text-white flex items-center gap-1.5">
                          <span className="px-1.5 rounded bg-amber-400 text-stone-950 font-mono-num text-[10px]">
                            {idx + 1}
                          </span>
                          {c.title}
                        </div>
                        <div className="text-[10px] font-semibold" style={{ color: c.color }}>
                          {c.tag}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Ping + Leave Match */}
              <div className="pointer-events-auto flex items-center gap-2">
                {pingMs !== null && (
                  <span
                    className={`px-2.5 py-2 rounded-xl bg-black/65 border font-mono-num text-[11px] font-bold ${
                      pingMs < 70
                        ? 'border-emerald-400/40 text-emerald-300'
                        : pingMs < 150
                          ? 'border-amber-400/40 text-amber-300'
                          : 'border-rose-400/40 text-rose-300'
                    }`}
                  >
                    {pingMs} ms
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    coreAudio.playUiClick(500);
                    stopMatchLoop();
                    clientRef.current?.send({ type: 'leave_room' });
                    setRoom(null);
                    setInMatch(false);
                  }}
                  className="px-3 py-2 rounded-xl bg-black/65 hover:bg-rose-500/25 border border-white/15 text-xs font-semibold text-amber-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-400" />
                  Odadan Çık
                </button>
              </div>
            </div>

            {/* Banner */}
            {snap.banner && (
              <div className="absolute top-28 left-1/2 -translate-x-1/2 px-7 py-3 rounded-2xl bg-black/70 border border-amber-400/40 text-center">
                <div className="font-display text-2xl font-extrabold text-amber-300 whitespace-nowrap">
                  {snap.banner}
                </div>
                {snap.bannerSub && (
                  <div className="text-xs text-amber-100/80 mt-0.5">{snap.bannerSub}</div>
                )}
              </div>
            )}

            {/* Bottom Local Player Bar */}
            <div className="w-full max-w-2xl mx-auto rounded-2xl bg-black/75 border border-amber-500/30 p-3 flex items-center gap-4">
              <div className="flex-1 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-bold text-emerald-300">
                    <Heart className="w-3.5 h-3.5" />
                    <span className="font-mono-num">
                      {me.hp} / {me.maxHp}
                    </span>
                    {me.shield > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 font-mono-num text-[10px]">
                        +{me.shield}
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] text-amber-200/70">
                    {getHeroById(me.heroId).name} • Eşit Mod
                  </span>
                </div>
                <div className="h-3 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-lime-300"
                    style={{ width: `${Math.max(0, (me.hp / Math.max(1, me.maxHp)) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="w-24 rounded-xl bg-white/5 border border-white/10 p-2">
                <div className="flex justify-between text-[10px] text-amber-200 mb-1">
                  <span>DASH</span>
                  <span>SPACE</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-amber-400" style={{ width: `${me.dashRatio * 100}%` }} />
                </div>
              </div>

              <div className="min-w-40 rounded-xl bg-white/5 border border-amber-400/35 p-2">
                <div className="flex justify-between gap-2 text-[10px] text-amber-200 mb-1">
                  <span className="flex items-center gap-1 font-bold whitespace-nowrap">
                    <Zap className="w-3 h-3 text-amber-400" />
                    {getHeroById(me.heroId).activeName}
                  </span>
                  <span className="font-mono-num">
                    {me.activeRatio >= 1 ? 'SAĞ / E' : `${me.activeCooldownSec}s`}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-orange-400"
                    style={{ width: `${me.activeRatio * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Match End Scoreboard Modal */}
        {summary && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-md p-6">
            <div className="w-full max-w-xl rounded-3xl bg-[#151024] border border-amber-400/40 p-7 shadow-2xl">
              <div className="text-center">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-bold mb-2">
                  <Trophy className="w-4 h-4" />
                  {summary.mode === 'pvp'
                    ? 'ARENA PvP SONUCU'
                    : summary.victory
                      ? 'CO-OP ZAFERİ!'
                      : 'CO-OP SONA ERDİ'}
                </div>
                <h2 className="font-display text-3xl font-extrabold text-white">
                  {summary.mode === 'pvp'
                    ? `Şampiyon: ${summary.winnerName}`
                    : summary.victory
                      ? 'Takım Zaferi!'
                      : `Dalga ${summary.waveReached}’de Yenildiniz`}
                </h2>
              </div>

              <div className="mt-5 space-y-2">
                {summary.results.map((r, idx) => (
                  <div
                    key={r.id}
                    className="p-3 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono-num font-bold text-amber-400">#{idx + 1}</span>
                      <div>
                        <div className="font-bold text-white">
                          {r.name}{' '}
                          <span className="text-amber-300/80 font-normal">
                            ({getHeroById(r.heroId).name})
                          </span>
                        </div>
                        <div className="text-[11px] text-amber-100/60">
                          {summary.mode === 'pvp'
                            ? `${r.roundWins} Raund • ${r.damageDealt} Hasar`
                            : `${r.kills} Öldürme • ${r.damageDealt} Hasar`}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono-num font-bold text-amber-300 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />+{r.essenceReward} Öz
                    </span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 mt-6">
                {!isSpectator && (
                  <button
                    type="button"
                    onClick={() => {
                      coreAudio.playUiClick(760);
                      clientRef.current?.send({ type: 'rematch_vote' });
                    }}
                    className="py-3 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-500 text-stone-950 font-extrabold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Tekrar Oyna ({room?.rematchVotes?.length ?? 0}/{room?.players.length ?? 0})
                  </button>
                )}
                {isHost && (
                  <button
                    type="button"
                    onClick={() => {
                      coreAudio.playUiClick(700);
                      clientRef.current?.send({ type: 'return_lobby' });
                    }}
                    className="py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-stone-950 font-extrabold text-sm cursor-pointer"
                  >
                    Lobiye Dön
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    coreAudio.playUiClick(520);
                    clientRef.current?.leaveRoom();
                    setRoom(null);
                    setInMatch(false);
                    setIsSpectator(false);
                    setSummary(null);
                  }}
                  className={`py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-amber-100 font-bold text-sm cursor-pointer ${
                    !isHost ? 'col-span-1' : 'col-span-2'
                  }`}
                >
                  Odadan Ayrıl
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // === LOBBY VIEW ===
  return (
    <div className="space-y-5">
      {/* Strict Equality Rules Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-amber-500/15 via-purple-500/12 to-sky-500/15 border border-amber-400/35 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <div className="font-display text-sm font-extrabold text-amber-200">
              TAM EŞİTLİK KURALLI ÇOK OYUNCULU (2–4 OYUNCU)
            </div>
            <p className="text-xs text-amber-100/75 mt-0.5">
              Kalıcı Güneş Ocağı yükseltmeleri ve özel büyüler bu modda geçersizdir — yalnızca
              seçtiğin kahramanın temel gücü geçerlidir!
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <MpPingBadge pingMs={pingMs} connected={connected} />
          {!connected && (
            <button
              type="button"
              onClick={() => clientRef.current?.reconnectNow()}
              className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-200 cursor-pointer"
            >
              Tekrar Dene
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          {errorMsg}
        </div>
      )}

      {!room ? (
        <div className="space-y-5">
          {/* Live Open Rooms (Local & LAN) */}
          <div className="rounded-2xl bg-[#120e1e] border border-emerald-400/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-400" />
                <h3 className="font-display text-sm font-bold text-emerald-100">
                  Açık Odalar (Yerel &amp; Aynı Ağ)
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">
                  {publicRooms.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {localHost && (
                  <span className="hidden sm:inline-block px-2 py-1 rounded-lg bg-black/45 border border-white/10 font-mono-num text-[10px] text-amber-100/70">
                    Bu PC: {localHost}
                  </span>
                )}
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => clientRef.current?.requestRoomsList()}
                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-emerald-500/15 border border-white/10 text-[11px] font-semibold text-amber-100 flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <RefreshCw className="w-3 h-3" />
                  Yenile
                </button>
              </div>
            </div>

            {publicRooms.length === 0 ? (
              <div className="rounded-xl bg-black/35 border border-white/10 px-4 py-3 text-center text-xs text-amber-100/55">
                Şu an aynı ağda açık SOLARIS odası görünmüyor. Yeni oda kurabilir veya aşağıdan oda koduyla katılabilirsin.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {publicRooms.map((r) => {
                  const isFull = r.playerCount >= r.maxPlayers || r.inGame;
                  return (
                    <div
                      key={`${r.hostIp}:${r.port}:${r.code}`}
                      className="flex items-center justify-between gap-3 rounded-xl bg-black/45 border border-white/10 hover:border-emerald-400/40 px-3.5 py-2.5 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-num text-sm font-extrabold tracking-widest text-amber-300">
                            {r.code}
                          </span>
                          {r.hasPassword && <Lock className="w-3 h-3 text-amber-400" />}
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              r.isLocal
                                ? 'bg-sky-500/20 text-sky-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {r.isLocal ? 'Bu PC' : 'LAN'}
                          </span>
                          {r.inGame && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">
                              Maçta
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-white truncate mt-0.5">
                          {r.hostName} • <span className="text-amber-100/65">{r.label}</span>
                        </div>
                        <div className="text-[10px] text-amber-100/50">
                          {r.playerCount}/{r.maxPlayers} Oyuncu {!r.isLocal && `• ${r.hostIp}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={!connected}
                          onClick={() => handleQuickJoinListing(r, true)}
                          title="Seyirci Olarak İzle"
                          className="p-1.5 rounded-lg bg-sky-400/20 hover:bg-sky-400/35 text-sky-200 cursor-pointer disabled:opacity-40"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!connected || (r.playerCount >= r.maxPlayers && !r.inGame)}
                          onClick={() => handleQuickJoinListing(r, false)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-stone-950 font-extrabold text-xs cursor-pointer disabled:opacity-40"
                        >
                          {r.inGame ? 'Geri Dön' : isFull ? 'Dolu' : 'Katıl'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Player Name & Hero Selection */}
          <div className="lg:col-span-6 rounded-2xl bg-[#120e1e] border border-white/10 p-5 space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-amber-200/70 mb-1.5">
                Oyuncu Adın
              </label>
              <input
                type="text"
                maxLength={16}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/45 border border-amber-500/25 focus:border-amber-400 outline-none text-sm text-white"
              />
            </div>

            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-200/70 mb-2">
                Kahramanını Seç (Eşit Taban Statlar)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {HEROES.map((h) => {
                  const unlocked = save.unlockedHeroes.includes(h.id);
                  const active = chosenHero === h.id;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        coreAudio.playUiClick(620);
                        setChosenHero(h.id);
                      }}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-amber-500/20 border-amber-400'
                          : 'bg-black/35 border-white/10 hover:border-amber-400/40'
                      }`}
                    >
                      <div className="font-display text-xs font-bold text-white">{h.name}</div>
                      <div className="text-[10px]" style={{ color: h.color }}>
                        {unlocked ? h.title : 'Kilitli'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Create or Join Room */}
          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-2xl bg-[#120e1e] border border-amber-500/25 p-5 space-y-3">
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-amber-400" />
                Yeni Oda Kur
              </h3>
              <p className="text-xs text-amber-100/65">
                Oda kurunca 4 haneli kod, Davet Linki ve QR Kod oluşur. İstersen şifre ekleyebilirsin.
              </p>
              <input
                type="password"
                maxLength={16}
                placeholder="Oda Şifresi (opsiyonel)"
                value={createPassword}
                onChange={(e) => setCreatePassword(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black/45 border border-white/15 focus:border-amber-400 outline-none text-xs text-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => handleCreateRoom('coop')}
                  className="py-3.5 px-4 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 text-stone-950 font-extrabold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-40"
                >
                  <Shield className="w-4 h-4" />
                  Co-op Dalga & Boss Odası
                </button>
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => handleCreateRoom('pvp')}
                  className="py-3.5 px-4 rounded-2xl bg-gradient-to-r from-rose-500 to-purple-600 hover:from-rose-400 text-white font-extrabold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-40"
                >
                  <Swords className="w-4 h-4" />
                  Arena PvP Düello Odası
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-[#120e1e] border border-white/10 p-5 space-y-3">
              <h3 className="font-display text-lg font-bold text-white">Oda Koduyla Katıl</h3>
              <div className="flex gap-2.5">
                <input
                  type="text"
                  maxLength={6}
                  placeholder="Örn: A7K9"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  className="flex-1 px-4 py-3 rounded-xl bg-black/50 border border-white/15 focus:border-amber-400 outline-none font-mono-num text-base tracking-widest uppercase text-amber-200"
                />
                <button
                  type="button"
                  disabled={!connected || joinCode.trim().length < 3}
                  onClick={() => handleJoinRoom(false)}
                  className="px-5 py-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-bold text-sm transition cursor-pointer disabled:opacity-40"
                >
                  Katıl
                </button>
                <button
                  type="button"
                  disabled={!connected || joinCode.trim().length < 3}
                  onClick={() => handleJoinRoom(true)}
                  title="Seyirci Olarak İzle"
                  className="px-3.5 py-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 font-bold text-sm transition cursor-pointer disabled:opacity-40"
                >
                  <Eye className="w-4 h-4" />
                </button>
              </div>
              <input
                type="password"
                maxLength={16}
                placeholder="Oda Şifresi (varsa)"
                value={joinPassword}
                onChange={(e) => setJoinPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black/45 border border-white/10 focus:border-amber-400 outline-none text-xs text-white"
              />
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-200/55 mb-1">
                  Host IP veya Uzak Tünel URL (Opsiyonel)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Örn: 192.168.1.42:5173"
                    value={serverHostInput}
                    onChange={(e) => setServerHostInput(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-black/45 border border-white/10 focus:border-amber-400 outline-none font-mono-num text-xs text-amber-100 placeholder:text-amber-100/30"
                  />
                  <button
                    type="button"
                    onClick={() => clientRef.current?.setServerHost(serverHostInput)}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 font-bold text-[11px] cursor-pointer"
                  >
                    {serverHostInput.trim() ? 'Bağlan' : 'Yerel'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>
      ) : (
        /* === ACTIVE ROOM LOBBY === */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-2xl bg-[#120e1e] border border-amber-500/25 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-amber-200/60">
                  Oda Kodu (Arkadaşına Paylaş)
                </div>
                <div className="flex items-center gap-2.5 mt-0.5">
                  <span className="font-mono-num text-3xl font-extrabold tracking-[0.2em] text-amber-300">
                    {room.code}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-amber-500/20 border border-white/15 text-xs text-amber-100 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Kopyalandı' : 'Kopyala'}
                  </button>
                </div>
                {localHost && (
                  <div className="mt-1.5 flex items-center gap-2 text-[11px] text-amber-200/75">
                    <span className="font-mono-num">
                      Ağ IP: <strong className="text-amber-100">{localHost}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(localHost).catch(() => {});
                        setCopiedIp(true);
                        setTimeout(() => setCopiedIp(false), 1800);
                      }}
                      className="px-2 py-0.5 rounded bg-white/8 hover:bg-amber-500/20 text-[10px] font-semibold text-amber-200 cursor-pointer"
                    >
                      {copiedIp ? 'Kopyalandı' : 'IP Kopyala'}
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  coreAudio.playUiClick(500);
                  clientRef.current?.leaveRoom();
                  setRoom(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 text-xs font-semibold text-rose-300 flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Odadan Ayrıl
              </button>
            </div>

            <MpInviteCard
              gameId="solaris-eclipse"
              code={room.code}
              host={localHost}
              hasPassword={room.hasPassword}
              spectatorCount={room.spectatorCount ?? 0}
            />

            {isSpectator && (
              <div className="rounded-xl border border-sky-400/50 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-200">
                👁️ Seyirci modundasın — maç başladığında arenayı canlı izleyebileceksin!
              </div>
            )}

            {emoteToast && (
              <div className="rounded-xl bg-amber-400/20 border border-amber-400/50 px-3 py-1.5 text-xs font-bold text-amber-200">
                {emoteToast}
              </div>
            )}

            {/* Players in room */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-amber-200/70">
                Oyuncular ({room.players.length}/4)
              </div>
              {room.players.map((pl) => {
                const hero = getHeroById(pl.heroId);
                return (
                  <div
                    key={pl.id}
                    className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-3.5 h-3.5 rounded-full"
                        style={{ backgroundColor: hero.color, boxShadow: `0 0 10px ${hero.color}` }}
                      />
                      <div>
                        <div className="text-sm font-bold text-white flex items-center gap-1.5">
                          {pl.name}
                          {pl.id === room.hostId && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                          {pl.id === playerId && (
                            <span className="text-[10px] text-amber-300/70">(Sen)</span>
                          )}
                        </div>
                        <div className="text-xs" style={{ color: hero.color }}>
                          {hero.name} — {hero.title}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                          pl.ready
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                            : 'bg-white/5 text-amber-100/50'
                        }`}
                      >
                        {pl.ready ? 'Hazır ✓' : 'Bekliyor'}
                      </span>
                      {isHost && pl.id !== playerId && (
                        <button
                          type="button"
                          onClick={() => clientRef.current?.send({ type: 'kick_player', targetId: pl.id })}
                          title="Odadan Çıkar"
                          className="p-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 cursor-pointer"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <MpChatBox
              messages={chatMsgs}
              onSend={(text) => clientRef.current?.send({ type: 'chat', text })}
              onEmote={(emote) => clientRef.current?.send({ type: 'emote', emote })}
              quickEmotes={['Hazırım! 👍', 'Boss zamanı! 🔥', 'Kaldır beni! ❤️', 'GG! ⭐']}
            />

            {/* Switch Hero inside Lobby */}
            <div className="pt-2 border-t border-white/10">
              <div className="text-xs font-semibold text-amber-200/70 mb-2">Kahraman Değiştir:</div>
              <div className="flex flex-wrap gap-1.5">
                {HEROES.filter((h) => save.unlockedHeroes.includes(h.id)).map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      coreAudio.playUiClick(620);
                      setChosenHero(h.id);
                      clientRef.current?.send({ type: 'update_member', heroId: h.id });
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      myRoomPlayer?.heroId === h.id
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-white/5 border-white/10 text-amber-100/70'
                    }`}
                  >
                    {h.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Room Mode & Launch */}
          <div className="lg:col-span-5 rounded-2xl bg-[#120e1e] border border-white/10 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-amber-200/70 mb-2">
                  Oyun Modu {isHost ? '(Kurucu Seçimi)' : ''}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: 'coop' as const, label: 'Co-op Dalga & Boss', desc: 'Arkadaş kaldırma + 1-2-3 kart' },
                    { id: 'pvp' as const, label: 'Arena PvP Düello', desc: '3 Raund + Güç Rünleri' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => {
                        coreAudio.playUiClick(640);
                        clientRef.current?.send({ type: 'update_settings', mode: m.id });
                      }}
                      className={`p-3 rounded-xl border text-left transition ${
                        room.mode === m.id
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-black/35 border-white/10 text-amber-100/60'
                      } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      <div className="font-display text-xs font-bold">{m.label}</div>
                      <div className="text-[10px] text-amber-200/65 mt-0.5">{m.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {room.mode === 'coop' && (
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-200/70 mb-2">
                    Co-op Haritası
                  </div>
                  <div className="space-y-1.5">
                    {BIOMES.filter((b) => ['temple', 'desert', 'citadel'].includes(b.id)).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        disabled={!isHost}
                        onClick={() => {
                          coreAudio.playUiClick(600);
                          clientRef.current?.send({
                            type: 'update_settings',
                            biomeId: b.id as BiomeId,
                          });
                        }}
                        className={`w-full px-3 py-2 rounded-xl border text-left text-xs flex justify-between items-center ${
                          room.biomeId === b.id
                            ? 'bg-amber-500/20 border-amber-400 text-white font-bold'
                            : 'bg-black/35 border-white/10 text-amber-100/65'
                        } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        <span>{b.name}</span>
                        <span className="text-[10px] text-amber-300">{b.totalWaves} Dalga</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {isHost ? (
              <button
                type="button"
                onClick={() => {
                  coreAudio.ensureContext();
                  coreAudio.playUiClick(820);
                  clientRef.current?.send({ type: 'start_match' });
                }}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 hover:from-amber-300 text-stone-950 font-display font-extrabold text-base tracking-wider flex items-center justify-center gap-2 shadow-xl shadow-amber-500/25 cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                MAÇI BAŞLAT
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  coreAudio.playUiClick(700);
                  clientRef.current?.send({
                    type: 'update_member',
                    ready: !(myRoomPlayer?.ready ?? false),
                  });
                }}
                className={`w-full py-4 rounded-2xl font-display font-extrabold text-base cursor-pointer ${
                  myRoomPlayer?.ready
                    ? 'bg-emerald-500/25 border border-emerald-400 text-emerald-200'
                    : 'bg-amber-500 text-stone-950'
                }`}
              >
                {myRoomPlayer?.ready ? 'HAZIRSIN (Kurucu Başlatacak)' : 'HAZIR OL'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
