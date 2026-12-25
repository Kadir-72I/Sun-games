import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  LogOut,
  Map as MapIcon,
  Shield,
  ShieldAlert,
  Skull,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { MpReconnectBanner } from '../../components/MpReconnectBanner';
import { MpPingBadge } from '../../components/MpRoomTools';
import { coreAudio } from '../../engine/audio';
import { SnapshotInterpolator } from '../../engine/mpNet';
import { loadMpProfile, reportMpMatchResult } from '../../engine/mpProfile';
import { consumePendingInvite, type MpChatMessage } from '../../engine/mpUtils';
import type { GameComponentProps } from '../../engine/types';
import { useParty } from '../../portal/PartyContext';
import { amongAudio, type FootstepSurface } from './audio';
import {
  KillCutsceneOverlay,
  MeetingAlertOverlay,
  ShhhRoleRevealOverlay,
} from './components/AmongCinematicOverlays';
import { AmongSunMainMenu } from './components/AmongSunMainMenu';
import { DropshipLobby } from './components/DropshipLobby';
import { MeetingModal } from './components/MeetingModal';
import {
  AdminMapModal,
  EjectionOverlay,
  SabotageModal,
  SecurityModal,
  ShapeshiftModal,
  VitalsModal,
} from './components/ShipUtilityModals';
import { TaskModal } from './components/TaskModal';
import {
  AMONG_ACHIEVEMENTS,
  COLOR_BY_ID,
  DEFAULT_AMONG_SETTINGS,
  ROLE_INFO,
} from './constants';
import {
  ADMIN_CONSOLE,
  CAFETERIA_TABLE,
  CORRIDORS,
  getRoomAt,
  getRoomNameAt,
  MAP_HEIGHT,
  MAP_WIDTH,
  ROOMS,
  SABOTAGE_PANELS,
  SECURITY_CONSOLE,
  VENT_BY_ID,
  VENTS,
} from './map';
import { AmongMpClient } from './multiplayer';
import { drawAstronautPortrait, renderAmongWorld } from './renderer';
import { loadAmongSave, saveAmongData, unlockAmongAchievements } from './save';
import { AmongSunSimulation } from './simulation';
import type {
  AmongClientAction,
  AmongMatchSettings,
  AmongRoomListing,
  AmongRoomState,
  AmongSaveData,
  KillBannerEvent,
  PublicAmongView,
  SabotageKind,
  TaskInstance,
} from './types';

const SOFT_FLOOR_ROOMS = new Set(['cafeteria', 'medbay', 'admin', 'security', 'bridge']);
function getFloorSurface(x: number, y: number): FootstepSurface {
  const room = getRoomAt(x, y);
  return room && SOFT_FLOOR_ROOMS.has(room.id) ? 'soft' : 'metal';
}

/** Reusable Canvas Astronaut Portrait for Role Reveal Squad & Victory Cards */
const SquadPortrait: React.FC<{
  colorId: string;
  hatId: string;
  alive?: boolean;
  size?: number;
}> = React.memo(({ colorId, hatId, alive = true, size = 64 }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = size * dpr;
    c.height = size * dpr;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawAstronautPortrait(ctx, size, colorId, hatId, alive, 0);
    ctx.restore();
  }, [colorId, hatId, alive, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} className="block" />;
});

/** Tactical Action Button with Radial SVG Cooldown Sweep Ring */
const TacticalActionButton: React.FC<{
  label: string;
  subLabel?: string;
  icon: React.ReactNode;
  disabled?: boolean;
  cooldownLeft?: number;
  cooldownMax?: number;
  accentClass: string;
  size?: 'md' | 'lg';
  onClick: () => void;
}> = ({
  label,
  subLabel,
  icon,
  disabled = false,
  cooldownLeft = 0,
  cooldownMax = 1,
  accentClass,
  size = 'md',
  onClick,
}) => {
  const pct = cooldownLeft > 0 ? Math.min(1, cooldownLeft / Math.max(1, cooldownMax)) : 0;
  const r = size === 'lg' ? 36 : 30;
  const circ = 2 * Math.PI * r;
  const dim = size === 'lg' ? 'h-20 w-24' : 'h-16 w-20';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`relative flex ${dim} flex-col items-center justify-center overflow-hidden rounded-2xl border-2 text-[11px] font-black transition active:scale-95 disabled:opacity-35 cursor-pointer ${accentClass}`}
    >
      {pct > 0 && (
        <svg
          viewBox="0 0 84 84"
          className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
        >
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="4"
          />
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.88)"
            strokeWidth="4"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - pct)}
            strokeLinecap="round"
          />
        </svg>
      )}
      <div className="relative z-10 flex flex-col items-center">
        {icon}
        <span className="mt-0.5 leading-tight">{subLabel ?? label}</span>
      </div>
    </button>
  );
};

export const AmongSunGame: React.FC<GameComponentProps> = ({ onExitToPortal }) => {
  const { notifyRoomReady } = useParty();
  const [save, setSave] = useState<AmongSaveData>(() => loadAmongSave());
  const [soloSettings, setSoloSettings] = useState<AmongMatchSettings>(() => ({
    ...DEFAULT_AMONG_SETTINGS,
  }));
  const [screen, setScreen] = useState<'menu' | 'dropship' | 'game'>('menu');
  const [view, setView] = useState<PublicAmongView | null>(null);
  const [newlyUnlocked, setNewlyUnlocked] = useState<string[]>([]);
  const [tasksCollapsed, setTasksCollapsed] = useState(false);

  // Active overlays during gameplay
  const [openTask, setOpenTask] = useState<TaskInstance | null>(null);
  const [openSabotagePanelId, setOpenSabotagePanelId] = useState<string | null>(null);
  const [showCameras, setShowCameras] = useState(false);
  const [showAdminMap, setShowAdminMap] = useState(false);
  const [showVitals, setShowVitals] = useState(false);
  const [showSabotageMenu, setShowSabotageMenu] = useState(false);
  const [showShapeshift, setShowShapeshift] = useState(false);
  const [showMinimap, setShowMinimap] = useState(false);
  const [activeKillCutscene, setActiveKillCutscene] = useState<KillBannerEvent | null>(null);
  const [activeMeetingAlertAt, setActiveMeetingAlertAt] = useState<number | null>(null);
  const [taskDoneBanner, setTaskDoneBanner] = useState<string | null>(null);
  const [roleToast, setRoleToast] = useState<string | null>(null);
  const [ambienceOn, setAmbienceOn] = useState<boolean>(
    () => !coreAudio.getSettings().muted && amongAudio.isAmbienceEnabled(),
  );
  const seenKillCutsceneIdRef = useRef<number>(0);
  const seenMeetingAlertAtRef = useRef<number>(-1);
  const seenDoorSlamIdRef = useRef<number>(0);
  const lastProcessedEventIdRef = useRef<number>(0);
  const myStepAccumRef = useRef<number>(0);
  const nearbyStepAccumRef = useRef<number>(0);
  const smoothCamRef = useRef<{ x: number; y: number } | null>(null);
  const shakeMagRef = useRef<number>(0);
  const prevDoneCountRef = useRef<number>(0);

  // Multiplayer state
  const [mpConnected, setMpConnected] = useState(false);
  const [mpLocalHost, setMpLocalHost] = useState('');
  const [mpRooms, setMpRooms] = useState<AmongRoomListing[]>([]);
  const [mpRoom, setMpRoom] = useState<AmongRoomState | null>(null);
  const [mpPlayerId, setMpPlayerId] = useState('');
  const [mpIsSpectator, setMpIsSpectator] = useState(false);
  const [mpPingMs, setMpPingMs] = useState<number | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpChat, setMpChat] = useState<MpChatMessage[]>([]);
  const [autoOpenMp, setAutoOpenMp] = useState(false);
  const [isMpMatch, setIsMpMatch] = useState(false);
  const [mpReconnectAttempt, setMpReconnectAttempt] = useState(0);
  const [mpHostMigratedName, setMpHostMigratedName] = useState<string | null>(null);
  const [mpBotTakeovers, setMpBotTakeovers] = useState<Record<string, string>>({});
  const actorInterpRef = useRef(
    new SnapshotInterpolator<PublicAmongView['actors'][number]>(38, 220),
  );
  const partyNotifiedCodeRef = useRef<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<AmongSunSimulation | null>(null);
  const localIdRef = useRef('local_player');
  const mpClientRef = useRef<AmongMpClient | null>(null);
  const mpRoomRef = useRef<AmongRoomState | null>(null);
  const mpPlayerIdRef = useRef('');
  const isMpMatchRef = useRef(false);
  const viewRef = useRef<PublicAmongView | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const lastMoveSentRef = useRef({ vx: 0, vy: 0, at: 0 });
  const prevPhaseRef = useRef<string>('');
  const matchRecordedRef = useRef(false);
  const lastSoloSettingsRef = useRef<AmongMatchSettings>(DEFAULT_AMONG_SETTINGS);

  mpRoomRef.current = mpRoom;
  mpPlayerIdRef.current = mpPlayerId;
  isMpMatchRef.current = isMpMatch;
  viewRef.current = view;

  const closeAllPanels = useCallback(() => {
    setOpenTask(null);
    setOpenSabotagePanelId(null);
    setShowCameras(false);
    setShowAdminMap(false);
    setShowVitals(false);
    setShowSabotageMenu(false);
    setShowShapeshift(false);
  }, []);

  const dispatchAction = useCallback((action: AmongClientAction) => {
    if (simRef.current) {
      simRef.current.applyAction(localIdRef.current, action);
    } else if (isMpMatchRef.current && mpClientRef.current) {
      mpClientRef.current.sendClientAction(action);
    }
  }, []);

  const recordStatPatch = useCallback(
    (updater: (prev: AmongSaveData) => { next: AmongSaveData; extraAchievements?: string[] }) => {
      setSave((prev) => {
        const { next, extraAchievements = [] } = updater(prev);
        const candidates = [...extraAchievements];
        if (next.crewWins >= 1) candidates.push('first_crew_win');
        if (next.impostorWins >= 1) candidates.push('first_imp_win');
        if (next.tasksCompleted >= 25) candidates.push('task_master');
        if (next.correctEjects >= 3) candidates.push('sherlock_space');
        if (next.sabotagesFixed >= 3) candidates.push('sabotage_hero');
        if (next.impostorKills >= 10) candidates.push('silent_hunter');
        if (next.matchesPlayed >= 10) candidates.push('veteran_astronaut');
        if (next.sheriffKills >= 1) candidates.push('sheriff_justice');
        if (next.jesterWins >= 1) candidates.push('jester_master');
        if (next.guardianSaves >= 1) candidates.push('guardian_savior');

        const { next: withAch, newlyUnlocked: unlocked } = unlockAmongAchievements(
          next,
          candidates,
        );
        if (unlocked.length > 0) {
          setNewlyUnlocked((old) => Array.from(new Set([...old, ...unlocked])));
        }
        saveAmongData(withAch);
        return withAch;
      });
    },
    [],
  );

  const buildSimulationHooks = useCallback(
    (myId: string) => ({
      onKill: (killerId: string, victimId: string, animation: KillBannerEvent['animation']) => {
        if (killerId === myId || victimId === myId) {
          amongAudio.playKillAnimation(animation);
        } else {
          amongAudio.playKill();
        }
        if (killerId === myId) {
          recordStatPatch((p) => ({ next: { ...p, impostorKills: p.impostorKills + 1 } }));
        }
      },
      onTaskCompleted: (actorId: string, task: TaskInstance, wasGhost: boolean) => {
        if (actorId === myId) {
          amongAudio.playTaskComplete();
          const extra: string[] = [];
          if (task.kind === 'medbay_scan') extra.push('medbay_clear');
          if (wasGhost) extra.push('ghost_helper');
          recordStatPatch((p) => ({
            next: { ...p, tasksCompleted: p.tasksCompleted + 1 },
            extraAchievements: extra,
          }));
        }
      },
      onSabotageFixed: (actorId: string) => {
        amongAudio.playTaskComplete();
        if (actorId === myId) {
          recordStatPatch((p) => ({ next: { ...p, sabotagesFixed: p.sabotagesFixed + 1 } }));
        }
      },
      onMeetingStarted: (reason: 'emergency' | 'body') => {
        if (reason === 'body') amongAudio.playReportHorn();
        else amongAudio.playEmergencyKlaxon();
      },
      onMeetingChat: () => {
        amongAudio.playChatPop();
      },
      onVoteReveal: () => {
        amongAudio.playVoteReveal();
      },
      onEjected: (_ejectedId: string | null, wasImpostor: boolean, voters: string[]) => {
        amongAudio.playEject();
        if (wasImpostor && voters.includes(myId)) {
          recordStatPatch((p) => ({ next: { ...p, correctEjects: p.correctEjects + 1 } }));
        }
      },
      onVent: (actorId: string) => {
        if (actorId === myId) amongAudio.playVent();
      },
      onSabotageStarted: (kind: SabotageKind) => {
        amongAudio.playSabotageAlert(kind);
      },
      onShapeshift: (actorId: string) => {
        if (actorId === myId) amongAudio.playShapeshift();
      },
      onSheriffShot: (sheriffId: string, _targetId: string, hitImpostor: boolean) => {
        amongAudio.playSheriffShot(hitImpostor);
        if (sheriffId === myId && hitImpostor) {
          recordStatPatch((p) => ({
            next: { ...p, sheriffKills: p.sheriffKills + 1 },
            extraAchievements: ['sheriff_justice'],
          }));
        }
      },
      onShieldCast: (guardianId: string) => {
        if (guardianId === myId) amongAudio.playShieldCast();
      },
      onShieldBlock: (guardianId: string) => {
        amongAudio.playShieldBreak();
        if (guardianId === myId) {
          recordStatPatch((p) => ({
            next: { ...p, guardianSaves: p.guardianSaves + 1 },
            extraAchievements: ['guardian_savior'],
          }));
        }
      },
      onGuardianAwakened: (actorId: string) => {
        if (actorId === myId) {
          amongAudio.playGuardianAwaken();
          setRoleToast('👼 KORUYUCU MELEK UYANDI! [C] tuşuyla canlı bir oyuncuya 10sn kalkan ver!');
          window.setTimeout(() => setRoleToast(null), 5000);
        }
      },
    }),
    [recordStatPatch],
  );

  const startSoloMatch = useCallback(
    (settings: AmongMatchSettings) => {
      lastSoloSettingsRef.current = settings;
      setSoloSettings(settings);
      closeAllPanels();
      setNewlyUnlocked([]);
      matchRecordedRef.current = false;
      lastProcessedEventIdRef.current = 0;
      setIsMpMatch(false);
      setMpIsSpectator(false);
      localIdRef.current = 'local_player';

      const sim = new AmongSunSimulation({
        humans: [
          {
            id: 'local_player',
            name: save.playerName.trim() || 'Astronot',
            colorId: save.colorId,
            hatId: save.hatId,
          },
        ],
        settings,
        hooks: buildSimulationHooks('local_player'),
      });
      simRef.current = sim;
      setView(sim.buildViewForPlayer('local_player', false));
      setScreen('game');
      amongAudio.playShhh();
    },
    [buildSimulationHooks, closeAllPanels, save.colorId, save.hatId, save.playerName],
  );

  // Connect /ws/among multiplayer client once
  useEffect(() => {
    const client = new AmongMpClient();
    mpClientRef.current = client;

    client.connect({
      onOpen: () => {
        setMpConnected(true);
        setMpReconnectAttempt(0);
        setMpError(null);
      },
      onClose: () => setMpConnected(false),
      onReconnecting: (attempt) => setMpReconnectAttempt(attempt),
      onHostMigrated: (newHostId, newHostName, room, checkpoint) => {
        setMpRoom(room);
        setMpHostMigratedName(newHostName);
        window.setTimeout(() => setMpHostMigratedName(null), 4500);
        const myPid = mpPlayerIdRef.current;
        if (room.inGame && newHostId === myPid) {
          if (checkpoint) {
            const restored = AmongSunSimulation.fromCheckpoint(
              checkpoint,
              buildSimulationHooks(myPid),
            );
            for (const p of room.players) {
              if (!p.connected) restored.setBotTakeover(p.id, true);
            }
            simRef.current = restored;
            localIdRef.current = myPid;
            const fresh = restored.buildViewForPlayer(myPid, false);
            viewRef.current = fresh;
            setView(fresh);
            setRoleToast('👑 Yeni oda kurucusu sensin — maç kesintisiz devralındı!');
            window.setTimeout(() => setRoleToast(null), 4000);
          } else {
            simRef.current = null;
            mpClientRef.current?.returnLobby();
            setIsMpMatch(false);
            setView(null);
            setScreen('dropship');
            setMpError('Önceki kurucu bağlantı koptuğu için maç Dropship lobisine döndürüldü.');
          }
        }
      },
      onBotTakeover: (pid, playerName, active) => {
        simRef.current?.setBotTakeover(pid, active);
        setMpBotTakeovers((prev) => {
          const next = { ...prev };
          if (active) next[pid] = playerName;
          else delete next[pid];
          return next;
        });
      },
      onWelcome: (pid) => setMpPlayerId(pid),
      onRoomsList: (rooms, localHost) => {
        setMpRooms(rooms);
        if (localHost) setMpLocalHost(localHost);
      },
      onRoomState: (room) => {
        setMpRoom(room);
        setMpError(null);
        if (
          room &&
          room.hostId === mpPlayerIdRef.current &&
          !room.inGame &&
          partyNotifiedCodeRef.current !== room.code
        ) {
          partyNotifiedCodeRef.current = room.code;
          notifyRoomReady({ gameId: 'among-sun', code: room.code });
        }
        if (!room) {
          partyNotifiedCodeRef.current = null;
          setMpIsSpectator(false);
          setMpBotTakeovers({});
          setMpChat([]);
          setScreen((prev) => (prev === 'game' ? 'menu' : prev));
        } else if (!room.inGame) {
          simRef.current = null;
          setIsMpMatch(false);
          setMpBotTakeovers({});
          setScreen('dropship');
        }
      },
      onSpectatorJoined: (room) => {
        setMpRoom(room);
        setMpIsSpectator(true);
        if (room.inGame) {
          setIsMpMatch(true);
          setScreen('game');
        } else {
          setScreen('dropship');
        }
      },
      onKicked: (msg) => {
        simRef.current = null;
        setMpRoom(null);
        setMpIsSpectator(false);
        setIsMpMatch(false);
        setScreen('menu');
        setMpError(msg);
      },
      onChat: (msg) => setMpChat((prev) => [...prev.slice(-59), msg]),
      onEmote: (ev) =>
        setMpChat((prev) => [
          ...prev.slice(-59),
          {
            id: `em_${ev.ts}_${Math.random()}`,
            fromId: ev.fromId,
            fromName: ev.fromName,
            text: ev.emote,
            ts: ev.ts,
          },
        ]),
      onMatchStart: (room, opts) => {
        closeAllPanels();
        setMpRoom(room);
        setNewlyUnlocked([]);
        matchRecordedRef.current = false;
        lastProcessedEventIdRef.current = 0;
        setIsMpMatch(true);

        const myPid = mpPlayerIdRef.current;
        const isHost = room.hostId === myPid;
        const isSpec = Boolean(opts?.spectator || !room.players.some((p) => p.id === myPid));
        setMpIsSpectator(isSpec);
        localIdRef.current = myPid;

        if (isHost) {
          const sim = new AmongSunSimulation({
            humans: room.players.map((p) => ({
              id: p.id,
              name: p.name,
              colorId: p.colorId,
              hatId: p.hatId,
              isBot: false,
            })),
            settings: room.settings,
            hooks: buildSimulationHooks(myPid),
          });
          simRef.current = sim;
          setView(sim.buildViewForPlayer(myPid, false));
          setScreen('game');
          amongAudio.playShhh();
        } else {
          simRef.current = null;
          setScreen('game');
          amongAudio.playShhh();
        }
      },
      onClientAction: (fromId, action) => {
        simRef.current?.applyAction(fromId, action);
      },
      onHostView: (remoteView) => {
        actorInterpRef.current.push(remoteView.actors);
        setView(remoteView);
      },
      onPing: (ms) => setMpPingMs(ms),
      onError: (msg) => setMpError(msg),
    });

    const invite = consumePendingInvite('among-sun');
    if (invite) {
      setAutoOpenMp(true);
      const s = loadAmongSave();
      const profile = {
        name: s.playerName || 'Astronot',
        colorId: s.colorId,
        hatId: s.hatId,
      };
      if (invite.host) {
        client.joinRoomAtHost(
          invite.host,
          invite.code,
          profile,
          invite.password ?? '',
          Boolean(invite.spectator),
        );
      } else {
        client.joinRoom(invite.code, profile, invite.password ?? '', Boolean(invite.spectator));
      }
    }

    return () => {
      amongAudio.stopAll();
      client.disconnect();
    };
  }, [buildSimulationHooks, closeAllPanels, notifyRoomReady]);

  // Process sequential network events (Guest SFX + Guest Cloud Stats/Achievements + Nearby Distance SFX!)
  useEffect(() => {
    if (!view || !view.events || view.events.length === 0) return;
    const isHostSim = Boolean(simRef.current);
    const me = view.actors.find((a) => a.id === view.myId);

    const calcDistGain = (ex?: number, ey?: number, maxRange = 420): number => {
      if (ex === undefined || ey === undefined || !me) return 1;
      const d = Math.hypot(ex - me.x, ey - me.y);
      if (d >= maxRange) return 0;
      return Math.max(0.12, 1 - d / maxRange);
    };

    for (const ev of view.events) {
      if (ev.id <= lastProcessedEventIdRef.current) continue;
      lastProcessedEventIdRef.current = ev.id;

      // Distance-filtered spatial SFX (both host & guest for OTHER players' nearby actions!)
      if (ev.kind === 'vent_enter' || ev.kind === 'vent_exit') {
        if (!isHostSim || ev.actorId !== view.myId) {
          const g = ev.actorId === view.myId ? 1 : calcDistGain(ev.x, ev.y, 380);
          if (g > 0.08) amongAudio.playVent(g);
        }
        continue;
      }
      if (ev.kind === 'door_close') {
        const g = calcDistGain(ev.x, ev.y, 520);
        if (g > 0.05) {
          amongAudio.playDoorSlam(g);
          shakeMagRef.current = Math.max(shakeMagRef.current, 5 * g);
        }
        continue;
      }
      if (ev.kind === 'shapeshift') {
        if (!isHostSim || ev.actorId !== view.myId) {
          const g = ev.actorId === view.myId ? 1 : calcDistGain(ev.x, ev.y, 360);
          if (g > 0.1) amongAudio.playShapeshift(g);
        }
        continue;
      }

      // Remaining events are already handled on Host by simulation hooks — run strictly on Guest!
      if (isHostSim) continue;

      if (ev.kind === 'task_done') {
        if (ev.actorId === view.myId) {
          amongAudio.playTaskComplete();
          const [kindStr, ghostStr] = (ev.meta ?? '').split('|');
          const extra: string[] = [];
          if (kindStr === 'medbay_scan') extra.push('medbay_clear');
          if (ghostStr === 'ghost') extra.push('ghost_helper');
          recordStatPatch((p) => ({
            next: { ...p, tasksCompleted: p.tasksCompleted + 1 },
            extraAchievements: extra,
          }));
        }
      } else if (ev.kind === 'kill_confirmed') {
        if (ev.actorId === view.myId) {
          recordStatPatch((p) => ({ next: { ...p, impostorKills: p.impostorKills + 1 } }));
        } else if (ev.targetId !== view.myId) {
          const g = calcDistGain(ev.x, ev.y, 360);
          if (g > 0.15) amongAudio.playKill();
        }
      } else if (ev.kind === 'sheriff_shot') {
        amongAudio.playSheriffShot(true, calcDistGain(ev.x, ev.y, 580));
        if (ev.actorId === view.myId) {
          recordStatPatch((p) => ({
            next: { ...p, sheriffKills: p.sheriffKills + 1 },
            extraAchievements: ['sheriff_justice'],
          }));
        }
      } else if (ev.kind === 'sheriff_misfire') {
        amongAudio.playSheriffShot(false, calcDistGain(ev.x, ev.y, 580));
      } else if (ev.kind === 'shield_cast') {
        const g = ev.actorId === view.myId ? 1 : calcDistGain(ev.x, ev.y, 400);
        if (g > 0.08) amongAudio.playShieldCast(g);
      } else if (ev.kind === 'shield_block') {
        amongAudio.playShieldBreak(calcDistGain(ev.x, ev.y, 520));
        if (ev.actorId === view.myId) {
          recordStatPatch((p) => ({
            next: { ...p, guardianSaves: p.guardianSaves + 1 },
            extraAchievements: ['guardian_savior'],
          }));
        }
      } else if (ev.kind === 'guardian_awakened') {
        if (ev.actorId === view.myId) {
          amongAudio.playGuardianAwaken();
          setRoleToast('👼 KORUYUCU MELEK UYANDI! [C] tuşuyla canlı bir oyuncuya 10sn kalkan ver!');
          window.setTimeout(() => setRoleToast(null), 5000);
        }
      } else if (ev.kind === 'sabotage_start') {
        amongAudio.playSabotageAlert((ev.meta as SabotageKind) || undefined);
      } else if (ev.kind === 'sabotage_fixed') {
        amongAudio.playTaskComplete();
        if (ev.actorId === view.myId) {
          recordStatPatch((p) => ({ next: { ...p, sabotagesFixed: p.sabotagesFixed + 1 } }));
        }
      } else if (ev.kind === 'chat_pop') {
        amongAudio.playChatPop();
      } else if (ev.kind === 'vote_reveal_tick') {
        amongAudio.playVoteReveal();
      } else if (ev.kind === 'ejection_start' && ev.meta) {
        try {
          const parsed = JSON.parse(ev.meta) as {
            wasImpostor?: boolean;
            voters?: string[];
          };
          if (parsed.wasImpostor && Array.isArray(parsed.voters) && parsed.voters.includes(view.myId)) {
            recordStatPatch((p) => ({ next: { ...p, correctEjects: p.correctEjects + 1 } }));
          }
        } catch {
          // ignore
        }
      }
    }
  }, [view, recordStatPatch]);

  // Trigger Authentic Kill / Death Cutscene Overlay whenever YOU kill or get killed!
  useEffect(() => {
    const ke = view?.killEvent;
    if (!view || !ke || ke.id === seenKillCutsceneIdRef.current) return;
    if (ke.killerId === view.myId || ke.victimId === view.myId) {
      seenKillCutsceneIdRef.current = ke.id;
      setActiveKillCutscene(ke);
      if (!simRef.current) {
        amongAudio.playKillAnimation(ke.animation);
      }
    }
  }, [view]);

  // Trigger Authentic "CESET RAPORLANDI!" / "ACİL TOPLANTI!" 2.15s Splash BEFORE MeetingModal opens!
  useEffect(() => {
    const mt = view?.meeting;
    if (!view || view.phase !== 'meeting' || !mt) {
      setActiveMeetingAlertAt(null);
      return;
    }
    if (mt.startedAt !== seenMeetingAlertAtRef.current) {
      seenMeetingAlertAtRef.current = mt.startedAt;
      setActiveKillCutscene(null);
      setActiveMeetingAlertAt(mt.startedAt);
      if (!simRef.current) {
        if (mt.reason === 'body') amongAudio.playReportHorn();
        else amongAudio.playEmergencyKlaxon();
      }
    }
  }, [view?.phase, view?.meeting?.startedAt, view?.meeting?.reason]);

  // Close overlays automatically whenever phase leaves 'playing'
  useEffect(() => {
    if (!view) return;
    if (view.phase !== prevPhaseRef.current) {
      if (view.phase !== 'playing') {
        closeAllPanels();
      }
      if (view.phase === 'ejecting' && !simRef.current) {
        amongAudio.playEject();
      }
      if (view.phase === 'game_over' && view.gameOver && !matchRecordedRef.current) {
        matchRecordedRef.current = true;
        const isJesterWin = view.gameOver.winner === 'neutral';
        const won =
          !view.isSpectator &&
          (isJesterWin
            ? view.gameOver.jesterWinnerId === view.myId
            : view.gameOver.winner === view.myTeam);
        if (isJesterWin) {
          amongAudio.playJesterVictory();
        } else {
          amongAudio.playVictory(won);
        }
        if (isMpMatchRef.current && simRef.current) {
          mpClientRef.current?.notifyMatchEnd();
          const roomPlayers = mpRoomRef.current?.players ?? [];
          const winnerTeam = view.gameOver.winner;
          const jesterWinnerId = view.gameOver.jesterWinnerId;
          const myProf = loadMpProfile();
          const parts = roomPlayers.map((rp) => {
            const actor = simRef.current?.getActor(rp.id);
            const pWon = isJesterWin
              ? rp.id === jesterWinnerId
              : actor
                ? actor.team === winnerTeam
                : false;
            return {
              id: rp.id === mpPlayerIdRef.current ? myProf.id : rp.id,
              name: rp.name,
              won: pWon,
            };
          });
          reportMpMatchResult({
            matchId: `among_${Date.now()}_${mpRoomRef.current?.code ?? 'lan'}`,
            game: 'among',
            mode: `${view.settings.impostorCount}imp`,
            won,
            participants:
              parts.length > 0
                ? parts
                : [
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
        if (!view.isSpectator) {
          const flawless =
            won &&
            view.myTeam === 'impostor' &&
            (simRef.current?.receivedVotesByActor.get(view.myId) ?? 1) === 0;
          const extraAch: string[] = [];
          if (flawless) extraAch.push('flawless_impostor');
          if (won && isJesterWin) extraAch.push('jester_master');
          recordStatPatch((p) => ({
            next: {
              ...p,
              matchesPlayed: p.matchesPlayed + 1,
              crewWins: p.crewWins + (won && view.myTeam === 'crew' ? 1 : 0),
              impostorWins: p.impostorWins + (won && view.myTeam === 'impostor' ? 1 : 0),
              jesterWins: p.jesterWins + (won && isJesterWin ? 1 : 0),
            },
            extraAchievements: extraAch,
          }));
        }
      }
      prevPhaseRef.current = view.phase;
    }
  }, [view, closeAllPanels, recordStatPatch]);

  // Auto-close sabotage / task / alive-only panels if resolved by someone else (or on death)
  // so stale modal state can NEVER freeze WASD movement or hotkeys!
  useEffect(() => {
    if (!view) return;
    if (openSabotagePanelId) {
      if (!view.sabotage || view.sabotage.fixedPanels.includes(openSabotagePanelId)) {
        setOpenSabotagePanelId(null);
      }
    }
    if (openTask) {
      const currentTask = view.myTasks.find((t) => t.id === openTask.id);
      if (!currentTask || currentTask.completed) {
        setOpenTask(null);
      }
    }
    const localActor = view.actors.find((a) => a.id === view.myId);
    if (localActor && !localActor.alive) {
      if (openSabotagePanelId) setOpenSabotagePanelId(null);
      if (showCameras) {
        setShowCameras(false);
        dispatchAction({ type: 'set_cameras', active: false });
      }
      if (showAdminMap) setShowAdminMap(false);
      if (showVitals) setShowVitals(false);
      if (showSabotageMenu) setShowSabotageMenu(false);
      if (showShapeshift) setShowShapeshift(false);
    }
  }, [
    view,
    openSabotagePanelId,
    openTask,
    showCameras,
    showAdminMap,
    showVitals,
    showSabotageMenu,
    showShapeshift,
    dispatchAction,
  ]);

  // Active play time counter
  useEffect(() => {
    if (screen !== 'game') return;
    const iv = window.setInterval(() => {
      setSave((prev) => {
        const next = { ...prev, playTimeSeconds: prev.playTimeSeconds + 5 };
        saveAmongData(next);
        return next;
      });
    }, 5000);
    return () => window.clearInterval(iv);
  }, [screen]);

  // Main 60 FPS Simulation + Render + 30 Hz MP Broadcast + Failover Checkpoint + Live Footsteps & Music
  useEffect(() => {
    if (screen !== 'game') return;
    let rafId = 0;
    let lastTime = performance.now();
    let lastBroadcast = 0;
    let lastCheckpointSent = 0;
    let lastCheckpointEventId = 0;
    let lastUiSync = 0;

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dt = Math.min(0.5, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const activeSab = viewRef.current?.sabotage;
      const sabotageModalActive = Boolean(
        openSabotagePanelId && activeSab && !activeSab.fixedPanels.includes(openSabotagePanelId),
      );
      const anyModal = Boolean(
        openTask ||
          sabotageModalActive ||
          showCameras ||
          showAdminMap ||
          showVitals ||
          showSabotageMenu ||
          showShapeshift,
      );

      let vx = 0;
      let vy = 0;
      if (!anyModal && viewRef.current?.phase === 'playing' && !viewRef.current.isSpectator) {
        const keys = keysRef.current;
        if (keys.has('KeyW') || keys.has('ArrowUp')) vy -= 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) vy += 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) vx -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) vx += 1;
      }

      if (simRef.current) {
        simRef.current.applyAction(localIdRef.current, { type: 'move', vx, vy });
        simRef.current.tick(dt);
        const prevPhase = viewRef.current?.phase;
        const fresh = simRef.current.buildViewForPlayer(localIdRef.current, false);
        viewRef.current = fresh;

        if (fresh.phase !== prevPhase || now - lastUiSync >= 50) {
          lastUiSync = now;
          setView(fresh);
        }

        if (
          isMpMatchRef.current &&
          mpClientRef.current &&
          mpRoomRef.current &&
          now - lastBroadcast >= 33
        ) {
          lastBroadcast = now;
          for (const p of mpRoomRef.current.players) {
            if (p.id === mpPlayerIdRef.current) continue;
            mpClientRef.current.sendHostView(simRef.current.buildViewForPlayer(p.id, false), p.id);
          }
          if (mpRoomRef.current.spectatorCount > 0) {
            mpClientRef.current.sendHostView(
              simRef.current.buildViewForPlayer('', true),
              '__SPECTATORS__',
            );
          }
        }

        // Send private server-RAM Host Failover Checkpoint every 2s OR on critical events/phase change!
        if (isMpMatchRef.current && mpClientRef.current && mpRoomRef.current) {
          const latestEvent = fresh.events[fresh.events.length - 1];
          const criticalEventFired = Boolean(
            latestEvent &&
              latestEvent.id > lastCheckpointEventId &&
              (latestEvent.kind === 'kill_confirmed' ||
                latestEvent.kind === 'sheriff_shot' ||
                latestEvent.kind === 'sheriff_misfire' ||
                latestEvent.kind === 'sabotage_start' ||
                latestEvent.kind === 'sabotage_fixed' ||
                latestEvent.kind === 'meeting_called' ||
                latestEvent.kind === 'ejection_start' ||
                latestEvent.kind === 'task_done'),
          );
          if (fresh.phase !== prevPhase || criticalEventFired || now - lastCheckpointSent >= 2000) {
            lastCheckpointSent = now;
            if (latestEvent) lastCheckpointEventId = latestEvent.id;
            mpClientRef.current.sendHostCheckpoint(simRef.current.exportCheckpoint());
          }
        }
      } else if (isMpMatchRef.current && mpClientRef.current && !mpIsSpectator) {
        const last = lastMoveSentRef.current;
        const dirChanged = last.vx !== vx || last.vy !== vy;
        if (dirChanged || ((vx !== 0 || vy !== 0) && now - last.at >= 120)) {
          lastMoveSentRef.current = { vx, vy, at: now };
          mpClientRef.current.sendClientAction({ type: 'move', vx, vy }, !dirChanged);
        }
      }

      const curView = viewRef.current;
      if (curView) {
        // 4-State Dynamic Tension Music + Ship Ambience
        if (curView.phase === 'playing') {
          amongAudio.startAmbience();
          if (curView.sabotage) {
            const urgent =
              curView.sabotage.deadlineAt !== null &&
              curView.sabotage.deadlineAt - curView.simTime <= 15;
            amongAudio.setMusicMode('crisis', urgent);
          } else {
            amongAudio.setMusicMode('explore', false);
          }
        } else if (curView.phase === 'meeting') {
          const urgent = Boolean(
            curView.meeting && curView.meeting.votingEndsAt - curView.simTime <= 10,
          );
          amongAudio.setMusicMode('meeting', urgent);
        } else if (curView.phase === 'game_over' || curView.phase === 'ejecting') {
          amongAudio.setMusicMode('none');
          amongAudio.stopAmbience();
        } else {
          amongAudio.setMusicMode('none');
        }

        // Live Footsteps (self + audible nearby walking players within <320px; ghosts are completely silent!)
        if (curView.phase === 'playing') {
          const localA = curView.actors.find((a) => a.id === curView.myId);
          if (localA && localA.alive && !localA.inVentId && Math.hypot(localA.vx, localA.vy) > 0.1) {
            myStepAccumRef.current += dt;
            if (myStepAccumRef.current >= 0.265) {
              myStepAccumRef.current = 0;
              amongAudio.playStep(getFloorSurface(localA.x, localA.y), 0.9);
            }
          } else {
            myStepAccumRef.current = 0.2;
          }

          if (localA) {
            let closestWalker: { x: number; y: number; d: number } | null = null;
            for (const other of curView.actors) {
              if (
                other.id === localA.id ||
                !other.alive ||
                other.inVentId ||
                Math.hypot(other.vx, other.vy) <= 0.1
              ) {
                continue;
              }
              const d = Math.hypot(other.x - localA.x, other.y - localA.y);
              if (d < 320 && (!closestWalker || d < closestWalker.d)) {
                closestWalker = { x: other.x, y: other.y, d };
              }
            }
            if (closestWalker) {
              nearbyStepAccumRef.current += dt;
              if (nearbyStepAccumRef.current >= 0.29) {
                nearbyStepAccumRef.current = 0;
                const falloff = ((320 - closestWalker.d) / 320) * 0.55;
                amongAudio.playStep(getFloorSurface(closestWalker.x, closestWalker.y), falloff);
              }
            } else {
              nearbyStepAccumRef.current = 0.18;
            }
          }
        }

        if (curView.phase === 'playing' && curView.killEvent) {
          shakeMagRef.current = Math.max(shakeMagRef.current, 9);
        }
        if (curView.worldEffects) {
          for (const fx of curView.worldEffects) {
            if (fx.kind === 'door_slam' && fx.id > seenDoorSlamIdRef.current) {
              seenDoorSlamIdRef.current = fx.id;
              shakeMagRef.current = Math.max(shakeMagRef.current, 6);
            }
          }
        }
        const myDoneNow = curView.myTasks.filter((t) => t.completed).length;
        if (
          curView.phase === 'playing' &&
          !curView.isSpectator &&
          myDoneNow > prevDoneCountRef.current &&
          prevDoneCountRef.current >= 0 &&
          curView.simTime > 1.5
        ) {
          setTaskDoneBanner('✓ GÖREV TAMAMLANDI!');
          window.setTimeout(() => setTaskDoneBanner(null), 2050);
        }
        prevDoneCountRef.current = myDoneNow;
      }

      const canvas = canvasRef.current;
      if (canvas && curView) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cw = Math.max(1, Math.floor(rect.width * dpr));
        const ch = Math.max(1, Math.floor(rect.height * dpr));
        if (canvas.width !== cw || canvas.height !== ch) {
          canvas.width = cw;
          canvas.height = ch;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const viewToDraw =
            !simRef.current && curView.phase === 'playing'
              ? { ...curView, actors: actorInterpRef.current.sample() }
              : curView;
          const meActor =
            viewToDraw.actors.find((a) => a.id === viewToDraw.myId) ?? viewToDraw.actors[0];
          if (meActor) {
            const targetX = meActor.x + meActor.vx * 18;
            const targetY = meActor.y + meActor.vy * 18;
            if (!smoothCamRef.current || Math.hypot(targetX - smoothCamRef.current.x, targetY - smoothCamRef.current.y) > 420) {
              smoothCamRef.current = { x: targetX, y: targetY };
            } else {
              const lerp = 1 - Math.exp(-10 * dt);
              smoothCamRef.current.x += (targetX - smoothCamRef.current.x) * lerp;
              smoothCamRef.current.y += (targetY - smoothCamRef.current.y) * lerp;
            }
          }
          shakeMagRef.current = Math.max(0, shakeMagRef.current - dt * 26);
          const shake =
            shakeMagRef.current > 0.2
              ? {
                  x: (Math.random() - 0.5) * shakeMagRef.current * 2,
                  y: (Math.random() - 0.5) * shakeMagRef.current * 2,
                }
              : undefined;
          renderAmongWorld(ctx, rect.width, rect.height, viewToDraw, undefined, {
            smoothCam: smoothCamRef.current ?? undefined,
            shake,
          });
          ctx.restore();
        }
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      amongAudio.stopAll();
    };
  }, [
    screen,
    openTask,
    openSabotagePanelId,
    showCameras,
    showAdminMap,
    showVitals,
    showSabotageMenu,
    showShapeshift,
    mpIsSpectator,
  ]);

  // Compute nearest interactables for HUD buttons & keyboard shortcuts
  const interactables = useMemo(() => {
    if (!view || view.phase !== 'playing' || view.isSpectator) {
      return {
        me: null,
        nearTask: null as TaskInstance | null,
        nearSabPanel: null as (typeof SABOTAGE_PANELS)[number] | null,
        nearBody: false,
        nearEmergency: false,
        nearSecurity: false,
        nearAdmin: false,
        nearVent: null as (typeof VENTS)[number] | null,
        nearKillTarget: null as PublicAmongView['actors'][number] | null,
        nearSheriffTarget: null as PublicAmongView['actors'][number] | null,
        nearProtectTarget: null as PublicAmongView['actors'][number] | null,
      };
    }
    const me = view.actors.find((a) => a.id === view.myId) ?? null;
    if (!me) {
      return {
        me: null,
        nearTask: null,
        nearSabPanel: null,
        nearBody: false,
        nearEmergency: false,
        nearSecurity: false,
        nearAdmin: false,
        nearVent: null,
        nearKillTarget: null,
        nearSheriffTarget: null,
        nearProtectTarget: null,
      };
    }

    const nearTask =
      view.myTeam === 'crew'
        ? view.myTasks.find((t) => !t.completed && Math.hypot(t.x - me.x, t.y - me.y) <= 98) ?? null
        : null;

    const nearSabPanel =
      me.alive && view.sabotage
        ? SABOTAGE_PANELS.find(
            (p) =>
              p.kind === view.sabotage!.kind &&
              !view.sabotage!.fixedPanels.includes(p.id) &&
              Math.hypot(p.x - me.x, p.y - me.y) <= 105,
          ) ?? null
        : null;

    const nearBody =
      me.alive &&
      !me.inVentId &&
      view.bodies.some((b) => Math.hypot(b.x - me.x, b.y - me.y) <= 135);

    const nearEmergency =
      me.alive &&
      !me.inVentId &&
      view.myEmergencyCallsLeft > 0 &&
      view.emergencyCooldownLeft <= 0 &&
      (!view.sabotage || view.sabotage.kind === 'lights' || view.sabotage.kind === 'comms') &&
      Math.hypot(CAFETERIA_TABLE.x - me.x, CAFETERIA_TABLE.y - me.y) <=
        CAFETERIA_TABLE.interactRadius;

    const nearSecurity =
      me.alive &&
      !me.inVentId &&
      Math.hypot(SECURITY_CONSOLE.x - me.x, SECURITY_CONSOLE.y - me.y) <= 95;

    const nearAdmin =
      me.alive &&
      !me.inVentId &&
      Math.hypot(ADMIN_CONSOLE.x - me.x, ADMIN_CONSOLE.y - me.y) <= 95;

    const canVent = me.alive && (view.myTeam === 'impostor' || view.myRole === 'engineer');
    const nearVent = canVent
      ? VENTS.find((v) => Math.hypot(v.x - me.x, v.y - me.y) <= 78) ?? null
      : null;

    const nearKillTarget =
      me.alive && !me.inVentId && view.myTeam === 'impostor'
        ? view.actors.find(
            (a) =>
              a.id !== me.id &&
              a.alive &&
              a.knownRole !== 'impostor' &&
              a.knownRole !== 'shapeshifter' &&
              !a.inVentId &&
              Math.hypot(a.x - me.x, a.y - me.y) <= 102,
          ) ?? null
        : null;

    const nearSheriffTarget =
      me.alive && !me.inVentId && view.myRole === 'sheriff'
        ? view.actors
            .filter((a) => a.id !== me.id && a.alive && !a.inVentId && Math.hypot(a.x - me.x, a.y - me.y) <= 102)
            .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0] ?? null
        : null;

    const nearProtectTarget =
      !me.alive && view.myRole === 'guardian_angel'
        ? view.actors
            .filter(
              (a) =>
                a.id !== me.id &&
                a.alive &&
                !a.inVentId &&
                !a.isProtected &&
                Math.hypot(a.x - me.x, a.y - me.y) <= 155,
            )
            .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0] ?? null
        : null;

    return {
      me,
      nearTask,
      nearSabPanel,
      nearBody,
      nearEmergency,
      nearSecurity,
      nearAdmin,
      nearVent,
      nearKillTarget,
      nearSheriffTarget,
      nearProtectTarget,
    };
  }, [view]);

  const handleUseAction = useCallback(() => {
    if (interactables.nearSabPanel) {
      setOpenSabotagePanelId(interactables.nearSabPanel.id);
    } else if (interactables.nearTask) {
      setOpenTask(interactables.nearTask);
    } else if (interactables.nearSecurity) {
      setShowCameras(true);
      dispatchAction({ type: 'set_cameras', active: true });
    } else if (interactables.nearAdmin) {
      setShowAdminMap(true);
    } else if (interactables.nearEmergency) {
      dispatchAction({ type: 'call_emergency' });
    }
  }, [dispatchAction, interactables]);

  // Keyboard listeners (WASD + action hotkeys)
  useEffect(() => {
    if (screen !== 'game') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      keysRef.current.add(e.code);

      if (e.repeat) return;
      const cur = viewRef.current;
      if (!cur || cur.phase !== 'playing') return;

      if (e.code === 'Escape') {
        if (showCameras) dispatchAction({ type: 'set_cameras', active: false });
        closeAllPanels();
        setShowMinimap(false);
        return;
      }

      if (e.code === 'Tab' || e.code === 'KeyM') {
        e.preventDefault();
        setShowMinimap((v) => !v);
        return;
      }

      const sabotageModalActive = Boolean(
        openSabotagePanelId &&
          cur.sabotage &&
          !cur.sabotage.fixedPanels.includes(openSabotagePanelId),
      );
      if (
        openTask ||
        sabotageModalActive ||
        showCameras ||
        showAdminMap ||
        showVitals ||
        showSabotageMenu ||
        showShapeshift
      ) {
        return;
      }

      const me = cur.actors.find((a) => a.id === cur.myId);
      if (me?.inVentId && (e.key === '1' || e.key === '2')) {
        const curVent = VENT_BY_ID[me.inVentId];
        const link = curVent?.links[Number(e.key) - 1];
        if (link) dispatchAction({ type: 'vent_move', ventId: link });
        return;
      }

      if (e.code === 'KeyE') {
        handleUseAction();
      } else if (e.code === 'KeyR' && interactables.nearBody) {
        dispatchAction({ type: 'report_body' });
      } else if (e.code === 'KeyQ' && interactables.nearKillTarget && cur.myKillCooldown <= 0) {
        dispatchAction({ type: 'kill', targetId: interactables.nearKillTarget.id });
      } else if (e.code === 'KeyV' && (interactables.nearVent || me?.inVentId)) {
        dispatchAction({ type: 'vent_toggle' });
      } else if (e.code === 'KeyF' && cur.myTeam === 'impostor') {
        setShowSabotageMenu(true);
      } else if (
        e.code === 'KeyF' &&
        cur.myRole === 'sheriff' &&
        me?.alive &&
        interactables.nearSheriffTarget &&
        cur.mySheriffCooldown <= 0
      ) {
        dispatchAction({ type: 'sheriff_shoot', targetId: interactables.nearSheriffTarget.id });
      } else if (
        e.code === 'KeyX' &&
        cur.myRole === 'shapeshifter' &&
        me?.alive &&
        (cur.myShapeshiftCooldown <= 0 || Boolean(cur.myDisguiseEndsAt))
      ) {
        setShowShapeshift(true);
      } else if (e.code === 'KeyC' && cur.myRole === 'scientist' && me?.alive) {
        setShowVitals(true);
      } else if (
        e.code === 'KeyC' &&
        cur.myRole === 'guardian_angel' &&
        me &&
        !me.alive &&
        interactables.nearProtectTarget &&
        cur.myProtectCooldown <= 0
      ) {
        dispatchAction({
          type: 'guardian_protect',
          targetId: interactables.nearProtectTarget.id,
        });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const onBlur = () => keysRef.current.clear();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    screen,
    closeAllPanels,
    dispatchAction,
    handleUseAction,
    interactables,
    openTask,
    openSabotagePanelId,
    showCameras,
    showAdminMap,
    showVitals,
    showSabotageMenu,
    showShapeshift,
  ]);

  const handleExitMatch = () => {
    closeAllPanels();
    if (isMpMatch && mpRoomRef.current) {
      if (mpRoomRef.current.hostId === mpPlayerIdRef.current) {
        mpClientRef.current?.returnLobby();
        simRef.current = null;
        setIsMpMatch(false);
        setView(null);
        setScreen('dropship');
        return;
      }
      mpClientRef.current?.leaveRoom();
      simRef.current = null;
      setIsMpMatch(false);
      setView(null);
      setScreen('menu');
      return;
    }
    simRef.current = null;
    setIsMpMatch(false);
    setView(null);
    setScreen('dropship');
  };

  const handleProfilePatch = useCallback(
    (patch: { playerName?: string; colorId?: string; hatId?: string }) => {
      setSave((prev) => {
        const next = { ...prev, ...patch };
        saveAmongData(next);
        return next;
      });
      if (mpRoomRef.current) {
        mpClientRef.current?.updateMember({
          name: patch.playerName,
          colorId: patch.colorId,
          hatId: patch.hatId,
        });
      }
    },
    [],
  );

  // === SCREEN 1: AUTHENTIC AMONG US MAIN MENU ===
  if (screen === 'menu') {
    return (
      <AmongSunMainMenu
        save={save}
        mpConnected={mpConnected}
        mpRooms={mpRooms}
        mpPingMs={mpPingMs}
        mpError={mpError}
        autoOpenOnline={autoOpenMp}
        onEnterSoloDropship={() => {
          setAutoOpenMp(false);
          setScreen('dropship');
        }}
        onSetHostIp={(host) => mpClientRef.current?.setServerHost(host)}
        onRefreshRooms={() => mpClientRef.current?.requestRoomsList()}
        onCreateRoom={(settings, password) => {
          setSoloSettings(settings);
          mpClientRef.current?.createRoom(
            { name: save.playerName || 'Astronot', colorId: save.colorId, hatId: save.hatId },
            settings,
            password,
          );
        }}
        onJoinRoom={(code, host, opts) => {
          const profile = {
            name: save.playerName || 'Astronot',
            colorId: save.colorId,
            hatId: save.hatId,
          };
          if (host) {
            mpClientRef.current?.joinRoomAtHost(
              host,
              code,
              profile,
              opts?.password ?? '',
              Boolean(opts?.spectator),
            );
          } else {
            mpClientRef.current?.joinRoom(
              code,
              profile,
              opts?.password ?? '',
              Boolean(opts?.spectator),
            );
          }
        }}
        onBackToPortal={onExitToPortal}
      />
    );
  }

  // === SCREEN 2: WALKABLE DROPSHIP WAITING CABIN ===
  if (screen === 'dropship' || !view) {
    return (
      <DropshipLobby
        save={save}
        settings={soloSettings}
        mpRoom={mpRoom}
        mpPlayerId={mpPlayerId}
        mpIsSpectator={mpIsSpectator}
        mpConnected={mpConnected}
        mpLocalHost={mpLocalHost}
        mpPingMs={mpPingMs}
        mpChat={mpChat}
        onUpdateProfile={handleProfilePatch}
        onUpdateSettings={(patch) => {
          if (mpRoom) {
            mpClientRef.current?.updateSettings(patch);
          } else {
            setSoloSettings((prev) => ({ ...prev, ...patch }));
          }
        }}
        onLaunchMatch={() => {
          if (mpRoom) {
            mpClientRef.current?.startMatch();
          } else {
            startSoloMatch(soloSettings);
          }
        }}
        onKickPlayer={(id) => mpClientRef.current?.kickPlayer(id)}
        onSendChat={(text) => mpClientRef.current?.sendChat(text)}
        onSendEmote={(em) => mpClientRef.current?.sendEmote(em)}
        onExitDropship={() => {
          if (mpRoom) {
            setAutoOpenMp(false);
            setMpIsSpectator(false);
            mpClientRef.current?.leaveRoom();
          }
          setScreen('menu');
        }}
      />
    );
  }

  // === SCREEN 3: LIVE GAMEPLAY ===
  const me = interactables.me;
  const roleMeta = ROLE_INFO[view.myRole];
  const taskPct =
    view.totalTasksCount > 0
      ? Math.round((view.totalTasksCompleted / view.totalTasksCount) * 100)
      : 0;
  const myDoneTasks = view.myTasks.filter((t) => t.completed).length;
  const currentRoomName = me ? getRoomNameAt(me.x, me.y) : 'Uzay Gemisi';
  const curVent = me?.inVentId ? VENT_BY_ID[me.inVentId] : null;
  const useLabel = interactables.nearSabPanel
    ? 'TAMİR [E]'
    : interactables.nearTask
      ? 'GÖREV [E]'
      : interactables.nearSecurity
        ? 'KAMERA [E]'
        : interactables.nearAdmin
          ? 'RADAR [E]'
          : interactables.nearEmergency
            ? 'TOPLANTI [E]'
            : 'KULLAN [E]';
  const canUseAnything = Boolean(
    interactables.nearSabPanel ||
      interactables.nearTask ||
      interactables.nearSecurity ||
      interactables.nearAdmin ||
      interactables.nearEmergency,
  );

  // Dramatic 2-stage Role Reveal: 0..1.05s = "ŞŞŞT!", 1.05s+ = Role + Squad Lineup
  const isShhhStage = view.phase === 'role_reveal' && view.simTime < 1.05;
  const showKillFlash =
    Boolean(view.killEvent) &&
    view.simTime - (view.killEvent?.at ?? -99) < 0.75 &&
    (view.killEvent?.victimName === me?.name || view.killEvent?.killerName === me?.name);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#03060a] text-white select-none">
      {/* Main 60 FPS Game Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Brief Crimson Kill Vignette Flash */}
      {showKillFlash && (
        <div className="pointer-events-none fixed inset-0 z-30 bg-[radial-gradient(circle_at_center,transparent_35%,rgba(225,29,72,0.58)_100%)] animate-pulse" />
      )}

      {/* === TOP HOLOGRAPHIC HUD BAR === */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-start justify-between gap-2">
        {/* Left: Segmented Holographic Task Bar + Role Badge + Collapsible Task Clipboard */}
        <div className="pointer-events-auto flex flex-col gap-1.5">
          <div className="flex items-center gap-3 rounded-2xl border border-sky-400/35 bg-[#040c16]/85 px-3.5 py-2 backdrop-blur-md shadow-[0_6px_25px_rgba(0,0,0,0.45)]">
            <div className="w-40 sm:w-52">
              <div className="mb-1 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-sky-200/80">
                <span>{view.commsSabotaged ? '📡 İLETİŞİM KESİLDİ' : 'TOPLAM GÖREV'}</span>
                <span className={`font-mono ${view.commsSabotaged ? 'text-rose-400 animate-pulse' : 'text-emerald-300'}`}>
                  {view.commsSabotaged ? 'SİNYAL YOK' : `${view.totalTasksCompleted}/${view.totalTasksCount} (%${taskPct})`}
                </span>
              </div>
              <div className="relative h-3 w-full overflow-hidden rounded-full border border-emerald-400/30 bg-[#02080d]">
                {view.commsSabotaged ? (
                  <div className="h-full w-full bg-rose-950/80 animate-pulse" />
                ) : (
                  <div
                    className="h-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-teal-300 transition-all duration-300"
                    style={{ width: `${taskPct}%` }}
                  />
                )}
                {/* Holographic segment ticks */}
                <div className="pointer-events-none absolute inset-0 flex justify-evenly">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span key={i} className="h-full w-px bg-black/45" />
                  ))}
                </div>
              </div>
            </div>

            <div className="h-8 w-px bg-sky-400/20" />

            <div className="text-xs">
              <div className="font-black tracking-wide" style={{ color: roleMeta.color }}>
                {view.isSpectator ? '👁️ SEYİRCİ' : roleMeta.name}
              </div>
              <div className="text-[10px] text-slate-300">
                📍 {currentRoomName}
                {me && !me.alive ? ' • 👻 HAYALET' : ''}
              </div>
              {view.myDisguiseEndsAt && view.myDisguiseName && (
                <div className="mt-0.5 font-mono text-[10px] font-black text-fuchsia-300">
                  🎭 {view.myDisguiseName} (
                  {COLOR_BY_ID[view.myDisguiseColorId ?? '']?.name ?? ''}) •{' '}
                  {Math.max(0, Math.ceil(view.myDisguiseEndsAt - view.simTime))}s
                </div>
              )}
            </div>
          </div>

          {/* Collapsible Holographic Task Clipboard */}
          {!view.isSpectator && view.myTasks.length > 0 && (
            <div className="w-64 rounded-2xl border border-sky-400/25 bg-[#040c16]/80 backdrop-blur-md shadow-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setTasksCollapsed((c) => !c)}
                className="flex w-full items-center justify-between px-3 py-2 text-[10px] font-black uppercase tracking-wider text-sky-300 hover:bg-white/5 cursor-pointer"
              >
                <span>
                  {view.commsSabotaged
                    ? '📡 SİNYAL YOK...'
                    : view.myTeam === 'crew'
                      ? `📋 Görevlerin (${myDoneTasks}/${view.myTasks.length})`
                      : view.myTeam === 'neutral'
                        ? '🤡 Sahte Görevler (Kendini Attır!)'
                        : '🎭 Sahte Görev Listesi'}
                </span>
                {tasksCollapsed ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5" />
                )}
              </button>
              {!tasksCollapsed && (
                view.commsSabotaged ? (
                  <div className="border-t border-rose-500/30 bg-rose-950/35 px-3 py-2.5 font-mono text-[11px] font-bold text-rose-300">
                    📡 İletişim sabotajı aktif! Görev listesi için Yönetim odasındaki radyoyu hizala.
                  </div>
                ) : (
                <ul className="space-y-1 border-t border-white/10 px-3 py-2 text-[11px]">
                  {view.myTasks.map((t) => (
                    <li
                      key={t.id}
                      className={`flex items-center justify-between gap-1.5 ${
                        t.completed
                          ? 'text-emerald-400 line-through opacity-70'
                          : 'text-slate-100'
                      }`}
                    >
                      <span className="truncate">
                        {t.completed ? '✓' : '◦'} {t.title}
                      </span>
                    </li>
                  ))}
                </ul>
                )
              )}
            </div>
          )}
        </div>

        {/* Center: Task Completed, Role Toast & Sabotage Emergency Banners */}
        <div className="flex flex-col items-center gap-1.5">
          {roleToast && (
            <div className="rounded-xl border-2 border-cyan-400 bg-cyan-950/92 px-5 py-1.5 text-center font-mono text-xs font-black tracking-wider text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,0.5)]">
              {roleToast}
            </div>
          )}

          {taskDoneBanner && (
            <div className="rounded-xl border-2 border-emerald-400 bg-emerald-950/92 px-5 py-1.5 text-center font-mono text-xs font-black tracking-wider text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.5)] animate-bounce">
              {taskDoneBanner}
            </div>
          )}

          {view.sabotage && (
            <div className="rounded-xl border-2 border-rose-500 bg-rose-950/90 px-4 py-2 text-center font-mono text-xs font-black text-rose-100 shadow-[0_0_25px_rgba(244,63,94,0.5)] animate-pulse">
              {view.sabotage.kind === 'lights'
                ? '⚡ IŞIKLAR KESİLDİ — ELEKTRİK ODASINA GİT!'
                : view.sabotage.kind === 'comms'
                  ? '📡 İLETİŞİM KESİLDİ — YÖNETİM ODASINDA RADYOYU HİZALA!'
                  : view.sabotage.kind === 'reactor'
                    ? `☢️ REAKTÖR ERİMESİ: ${Math.max(0, Math.ceil((view.sabotage.deadlineAt ?? 0) - view.simTime))}s — ÜST + ALT PANELİ EŞZAMANLI TUT!`
                    : `🫧 OKSİJEN TÜKENİYOR: ${Math.max(0, Math.ceil((view.sabotage.deadlineAt ?? 0) - view.simTime))}s — SİLAH & YÖNETİM!`}
            </div>
          )}
        </div>

        {/* Right Utility Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {isMpMatch && <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />}
          {isMpMatch && (
            <MpReconnectBanner
              reconnecting={!mpConnected && mpReconnectAttempt > 0}
              attempt={mpReconnectAttempt}
              onRetryNow={() => mpClientRef.current?.retryNow()}
              hostMigratedName={mpHostMigratedName}
              botTakeoverNames={Object.values(mpBotTakeovers)}
            />
          )}
          <button
            type="button"
            title={ambienceOn ? 'Oyun Seslerini/Müziği Kapat' : 'Oyun Seslerini/Müziği Aç'}
            onClick={() => {
              const next = !ambienceOn;
              setAmbienceOn(next);
              amongAudio.setAmbienceEnabled(next);
              if (coreAudio.getSettings().muted === next) {
                coreAudio.toggleMute();
              }
            }}
            className="inline-flex items-center justify-center rounded-xl border border-sky-400/30 bg-[#040c16]/85 p-1.5 text-slate-100 hover:border-sky-300 backdrop-blur-md cursor-pointer"
          >
            {ambienceOn ? (
              <Volume2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-400" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowMinimap((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-[#040c16]/85 px-3 py-1.5 text-xs font-bold text-slate-100 hover:border-sky-300 backdrop-blur-md cursor-pointer"
          >
            <MapIcon className="h-3.5 w-3.5 text-sky-400" /> Harita [TAB]
          </button>
          <button
            type="button"
            onClick={handleExitMatch}
            className="inline-flex items-center gap-1 rounded-xl border border-rose-500/45 bg-[#12060a]/85 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-950 backdrop-blur-md cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" /> Çık
          </button>
        </div>
      </div>

      {/* Vent Travel Quick Buttons when inside a Vent */}
      {curVent && (
        <div className="absolute bottom-28 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-2xl border-2 border-sky-400/60 bg-[#040c16]/92 px-4 py-2.5 text-xs font-bold shadow-2xl backdrop-blur-md">
          <span className="text-sky-300">🕳️ Havalandırma:</span>
          {curVent.links.map((linkId, idx) => {
            const dest = VENT_BY_ID[linkId];
            if (!dest) return null;
            const rName = ROOMS.find((r) => r.id === dest.roomId)?.name ?? linkId;
            return (
              <button
                key={linkId}
                type="button"
                onClick={() => dispatchAction({ type: 'vent_move', ventId: linkId })}
                className="rounded-lg bg-sky-400 px-3 py-1 font-black text-[#03101a] hover:bg-sky-300 cursor-pointer"
              >
                [{idx + 1}] {rName}
              </button>
            );
          })}
          {view.myRole === 'engineer' && (
            <span className="font-mono text-amber-300">{Math.ceil(view.myVentStayTimer)}s</span>
          )}
        </div>
      )}

      {/* === BOTTOM-RIGHT TACTICAL ACTION BUTTONS (With Radial SVG Cooldown Rings) === */}
      {view.phase === 'playing' && !view.isSpectator && (
        <div className="absolute bottom-4 right-4 z-20 flex flex-wrap items-end justify-end gap-2.5">
          {view.myRole === 'guardian_angel' && me && !me.alive && (
            <TacticalActionButton
              size="lg"
              label="KALKAN [C]"
              subLabel={
                view.myProtectCooldown > 0
                  ? `${Math.ceil(view.myProtectCooldown)}s`
                  : 'KALKAN [C]'
              }
              icon={<Shield className="h-6 w-6" />}
              disabled={!interactables.nearProtectTarget || view.myProtectCooldown > 0}
              cooldownLeft={view.myProtectCooldown}
              cooldownMax={32}
              accentClass="border-cyan-400 bg-cyan-950/92 text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,0.4)] hover:bg-cyan-900"
              onClick={() =>
                interactables.nearProtectTarget &&
                dispatchAction({
                  type: 'guardian_protect',
                  targetId: interactables.nearProtectTarget.id,
                })
              }
            />
          )}

          {view.myRole === 'sheriff' && me?.alive && (
            <TacticalActionButton
              size="lg"
              label="VUR [F]"
              subLabel={
                view.mySheriffCooldown > 0 ? `${Math.ceil(view.mySheriffCooldown)}s` : 'VUR [F]'
              }
              icon={<Crosshair className="h-6 w-6" />}
              disabled={!interactables.nearSheriffTarget || view.mySheriffCooldown > 0}
              cooldownLeft={view.mySheriffCooldown}
              cooldownMax={view.settings.sheriffCooldownSec ?? 24}
              accentClass="border-amber-400 bg-amber-950/92 text-amber-100 shadow-[0_0_24px_rgba(250,204,21,0.4)] hover:bg-amber-900"
              onClick={() =>
                interactables.nearSheriffTarget &&
                dispatchAction({
                  type: 'sheriff_shoot',
                  targetId: interactables.nearSheriffTarget.id,
                })
              }
            />
          )}

          {view.myRole === 'scientist' && me?.alive && (
            <TacticalActionButton
              label="VİTALS [C]"
              icon={<Activity className="h-5 w-5" />}
              accentClass="border-teal-400 bg-teal-950/90 text-teal-200 hover:bg-teal-900"
              onClick={() => setShowVitals(true)}
            />
          )}

          {view.myRole === 'shapeshifter' && me?.alive && (
            <TacticalActionButton
              label="ŞEKİL [X]"
              subLabel={
                view.myDisguiseEndsAt
                  ? `KILIK ${Math.ceil(view.myDisguiseEndsAt - view.simTime)}s`
                  : view.myShapeshiftCooldown > 0
                    ? `${Math.ceil(view.myShapeshiftCooldown)}s`
                    : 'ŞEKİL [X]'
              }
              icon={<Sparkles className="h-5 w-5" />}
              disabled={view.myShapeshiftCooldown > 0 && !view.myDisguiseEndsAt}
              cooldownLeft={view.myDisguiseEndsAt ? 0 : view.myShapeshiftCooldown}
              cooldownMax={25}
              accentClass="border-fuchsia-400 bg-fuchsia-950/90 text-fuchsia-200 hover:bg-fuchsia-900"
              onClick={() => setShowShapeshift(true)}
            />
          )}

          {view.myTeam === 'impostor' && (
            <TacticalActionButton
              label="SABOTAJ [F]"
              subLabel={
                view.sabotageCooldownLeft > 0
                  ? `SAB ${Math.ceil(view.sabotageCooldownLeft)}s`
                  : 'SABOTAJ [F]'
              }
              icon={<ShieldAlert className="h-5 w-5" />}
              cooldownLeft={view.sabotageCooldownLeft}
              cooldownMax={22}
              accentClass="border-amber-400 bg-amber-950/90 text-amber-200 hover:bg-amber-900"
              onClick={() => setShowSabotageMenu(true)}
            />
          )}

          {(view.myTeam === 'impostor' || view.myRole === 'engineer') && me?.alive && (
            <TacticalActionButton
              label="VENT [V]"
              subLabel={
                me.inVentId
                  ? 'ÇIK [V]'
                  : view.myRole === 'engineer' && view.myVentCooldown > 0
                    ? `${Math.ceil(view.myVentCooldown)}s`
                    : 'VENT [V]'
              }
              icon={<Eye className="h-5 w-5" />}
              disabled={
                !me.inVentId &&
                (!interactables.nearVent ||
                  (view.myRole === 'engineer' && view.myVentCooldown > 0))
              }
              cooldownLeft={view.myRole === 'engineer' ? view.myVentCooldown : 0}
              cooldownMax={18}
              accentClass="border-sky-400 bg-sky-950/90 text-sky-200 hover:bg-sky-900"
              onClick={() => dispatchAction({ type: 'vent_toggle' })}
            />
          )}

          {view.myTeam === 'impostor' && me?.alive && (
            <TacticalActionButton
              size="lg"
              label="ÖLDÜR [Q]"
              subLabel={
                view.myKillCooldown > 0 ? `${Math.ceil(view.myKillCooldown)}s` : 'ÖLDÜR [Q]'
              }
              icon={<Skull className="h-6 w-6" />}
              disabled={!interactables.nearKillTarget || view.myKillCooldown > 0}
              cooldownLeft={view.myKillCooldown}
              cooldownMax={view.settings.killCooldownSec}
              accentClass="border-rose-500 bg-rose-950/92 text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.4)] hover:bg-rose-900"
              onClick={() =>
                interactables.nearKillTarget &&
                dispatchAction({ type: 'kill', targetId: interactables.nearKillTarget.id })
              }
            />
          )}

          {me?.alive && (
            <TacticalActionButton
              size="lg"
              label="RAPORLA [R]"
              icon={<AlertTriangle className="h-6 w-6" />}
              disabled={!interactables.nearBody}
              accentClass="border-amber-400 bg-rose-900/90 text-amber-100 shadow-[0_0_20px_rgba(251,191,36,0.3)] hover:bg-rose-800"
              onClick={() => dispatchAction({ type: 'report_body' })}
            />
          )}

          <TacticalActionButton
            size="lg"
            label={useLabel}
            icon={
              interactables.nearSecurity ? (
                <Camera className="h-6 w-6" />
              ) : (
                <Wrench className="h-6 w-6" />
              )
            }
            disabled={!canUseAnything}
            accentClass="border-emerald-400 bg-emerald-900/92 text-emerald-100 shadow-[0_0_24px_rgba(16,185,129,0.4)] hover:bg-emerald-800"
            onClick={handleUseAction}
          />
        </div>
      )}

      {/* === FULL-SHIP HOLOGRAPHIC MINIMAP OVERLAY ([TAB]) === */}
      {showMinimap && (
        <div
          onClick={() => setShowMinimap(false)}
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#02060d]/80 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl border-2 border-sky-400/50 bg-[#050e18] p-4 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between text-xs font-bold text-sky-300">
              <span>🗺️ TAKTİK GEMİ HARİTASI (Sarı: Görevler • Yeşil: Konumun)</span>
              <button
                type="button"
                onClick={() => setShowMinimap(false)}
                className="rounded-lg bg-slate-800 px-2.5 py-1 text-white hover:bg-slate-700 cursor-pointer"
              >
                Kapat [TAB]
              </button>
            </div>
            <svg
              viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
              className="h-auto w-full rounded-xl bg-[#02060b]"
            >
              {CORRIDORS.map((c, i) => (
                <rect
                  key={i}
                  x={c.x}
                  y={c.y}
                  width={c.w}
                  height={c.h}
                  rx={12}
                  fill="#0b1a29"
                  stroke="#1e3a5f"
                  strokeWidth={5}
                />
              ))}
              {ROOMS.map((r) => (
                <g key={r.id}>
                  <rect
                    x={r.rect.x}
                    y={r.rect.y}
                    width={r.rect.w}
                    height={r.rect.h}
                    rx={16}
                    fill="#0f2336"
                    stroke="#2a577f"
                    strokeWidth={8}
                  />
                  <text
                    x={r.rect.x + r.rect.w / 2}
                    y={r.rect.y + r.rect.h / 2 + 12}
                    textAnchor="middle"
                    fill="#e0f2fe"
                    fontSize={36}
                    fontWeight="bold"
                  >
                    {r.name}
                  </text>
                </g>
              ))}
              {view.myTasks
                .filter((t) => !t.completed)
                .map((t) => (
                  <circle
                    key={t.id}
                    cx={t.x}
                    cy={t.y}
                    r={28}
                    fill="#facc15"
                    stroke="#000"
                    strokeWidth={6}
                  />
                ))}
              {view.sabotage &&
                SABOTAGE_PANELS.filter(
                  (p) =>
                    p.kind === view.sabotage!.kind && !view.sabotage!.fixedPanels.includes(p.id),
                ).map((p) => (
                  <circle
                    key={p.id}
                    cx={p.x}
                    cy={p.y}
                    r={36}
                    fill="#f43f5e"
                    stroke="#fff"
                    strokeWidth={7}
                  />
                ))}
              {me && (
                <circle
                  cx={me.x}
                  cy={me.y}
                  r={30}
                  fill="#34d399"
                  stroke="#fff"
                  strokeWidth={8}
                />
              )}
            </svg>
          </div>
        </div>
      )}

      {/* === DRAMATIC 2-STAGE ROLE REVEAL (ŞŞŞT! -> SQUAD LINEUP) === */}
      {view.phase === 'role_reveal' && (
        <ShhhRoleRevealOverlay
          isShhhStage={isShhhStage}
          myTeam={view.myTeam}
          myColorId={me?.colorId ?? save.colorId}
          myHatId={me?.hatId ?? save.hatId}
          roleName={roleMeta.name}
          roleDesc={roleMeta.desc}
          roleColor={roleMeta.color}
          impostorCount={view.settings.impostorCount}
          squad={(view.myTeam === 'impostor'
            ? view.actors.filter(
                (a) => a.knownRole === 'impostor' || a.knownRole === 'shapeshifter',
              )
            : view.actors.slice(0, 8)
          ).map((m) => ({
            id: m.id,
            name: m.name,
            colorId: m.colorId,
            hatId: m.hatId,
            isMe: m.id === view.myId,
          }))}
          onSkip={() => simRef.current?.skipRoleReveal()}
        />
      )}

      {/* === TASK & SABOTAGE INTERACTIVE MODAL === */}
      {(openTask ||
        (openSabotagePanelId &&
          view.sabotage &&
          !view.sabotage.fixedPanels.includes(openSabotagePanelId))) && (
        <TaskModal
          key={openTask?.id ?? openSabotagePanelId ?? 'task_modal'}
          task={openTask}
          sabotage={openSabotagePanelId ? view.sabotage : null}
          sabotagePanelId={openSabotagePanelId}
          onCompleteTask={(taskId) => dispatchAction({ type: 'complete_task', taskId })}
          onStartMedbayScan={() => dispatchAction({ type: 'start_medbay_scan' })}
          onTriggerVisualTask={(kind) => dispatchAction({ type: 'trigger_visual_task', kind })}
          onToggleLightSwitch={(idx) => dispatchAction({ type: 'toggle_light_switch', index: idx })}
          onFixSabotagePanel={(panelId) => dispatchAction({ type: 'fix_sabotage_panel', panelId })}
          onHoldReactorPanel={(panelId, holding) =>
            dispatchAction({ type: 'hold_reactor_panel', panelId, holding })
          }
          aliveCount={view.actors.filter((a) => a.alive).length}
          onClose={() => {
            setOpenTask(null);
            setOpenSabotagePanelId(null);
          }}
        />
      )}

      {/* === UTILITY MODALS === */}
      {showCameras && (
        <SecurityModal
          view={view}
          onClose={() => {
            setShowCameras(false);
            dispatchAction({ type: 'set_cameras', active: false });
          }}
        />
      )}
      {showAdminMap && <AdminMapModal view={view} onClose={() => setShowAdminMap(false)} />}
      {showVitals && <VitalsModal view={view} onClose={() => setShowVitals(false)} />}
      {showSabotageMenu && (
        <SabotageModal
          view={view}
          onSabotage={(kind) => dispatchAction({ type: 'sabotage', kind })}
          onLockDoor={(roomId) => dispatchAction({ type: 'lock_door', roomId })}
          onClose={() => setShowSabotageMenu(false)}
        />
      )}
      {showShapeshift && (
        <ShapeshiftModal
          view={view}
          onShift={(targetId) => dispatchAction({ type: 'shapeshift', targetId })}
          onClose={() => setShowShapeshift(false)}
        />
      )}

      {/* === KILL / DEATH CINEMATIC OVERLAY (Authentic Among Us Knife / Tongue / Gun / Neck Snap!) === */}
      {activeKillCutscene && (
        <KillCutsceneOverlay
          killEvent={activeKillCutscene}
          isVictim={activeKillCutscene.victimId === view.myId}
          onFinish={() => setActiveKillCutscene(null)}
        />
      )}

      {/* === REPORT DEAD BODY / EMERGENCY MEETING SPLASH -> MEETING & VOTING MODAL === */}
      {view.phase === 'meeting' && view.meeting && activeMeetingAlertAt === view.meeting.startedAt && (
        <MeetingAlertOverlay
          meeting={view.meeting}
          onFinish={() => setActiveMeetingAlertAt(null)}
        />
      )}
      {view.phase === 'meeting' && view.meeting && activeMeetingAlertAt !== view.meeting.startedAt && (
        <MeetingModal
          view={view}
          onChat={(text) => dispatchAction({ type: 'meeting_chat', text })}
          onQuickClaim={(claimKind, targetId, roomId) =>
            dispatchAction({ type: 'meeting_quick_claim', claimKind, targetId, roomId })
          }
          onVote={(targetId) => {
            amongAudio.playVoteLock();
            dispatchAction({ type: 'cast_vote', targetId });
          }}
        />
      )}

      {/* === SPACE EJECTION CINEMATIC === */}
      {view.phase === 'ejecting' && <EjectionOverlay view={view} />}

      {/* === GAME OVER VICTORY / DEFEAT OVERLAY === */}
      {view.phase === 'game_over' && view.gameOver && (() => {
        const isNeutralWin = view.gameOver.winner === 'neutral';
        const connectedPlayersCount = Math.max(
          1,
          mpRoom?.players.filter((p) => p.connected).length ?? 1,
        );
        const hasVotedRematch = Boolean(mpRoom?.rematchVotes.includes(mpPlayerId));
        const jesterWinner = isNeutralWin
          ? view.actors.find((a) => a.id === view.gameOver?.jesterWinnerId)
          : null;
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050b]/90 p-4 backdrop-blur-md">
          <div
            className={`w-full max-w-xl rounded-2xl border-2 bg-[#07111c] p-6 text-center shadow-2xl ${
              isNeutralWin
                ? 'border-fuchsia-400 shadow-[0_0_55px_rgba(217,70,239,0.34)]'
                : view.gameOver.winner === 'crew'
                  ? 'border-sky-400 shadow-[0_0_55px_rgba(56,189,248,0.28)]'
                  : 'border-rose-500 shadow-[0_0_55px_rgba(244,63,94,0.3)]'
            }`}
          >
            <div className="font-mono text-xs font-bold uppercase tracking-[0.3em] text-slate-400">
              MAÇ SONA ERDİ
            </div>
            <h2
              className={`mt-2 font-display text-4xl sm:text-5xl font-black ${
                isNeutralWin
                  ? 'text-fuchsia-400'
                  : view.gameOver.winner === 'crew'
                    ? 'text-sky-400'
                    : 'text-rose-500'
              }`}
            >
              {isNeutralWin
                ? '🤡 SOYTARI KAZANDI!'
                : view.gameOver.winner === 'crew'
                  ? 'MÜRETTEBAT KAZANDI!'
                  : 'SAHTEKÂRLAR KAZANDI!'}
            </h2>
            <p className="mt-2 text-sm text-slate-200">{view.gameOver.reason}</p>

            {jesterWinner && (
              <div className="mt-4 flex items-center justify-center gap-3 rounded-xl border border-fuchsia-400/45 bg-fuchsia-950/40 p-3">
                <SquadPortrait colorId={jesterWinner.colorId} hatId={jesterWinner.hatId} size={46} />
                <div className="text-left">
                  <div className="text-sm font-black text-fuchsia-200">{jesterWinner.name}</div>
                  <div className="text-[11px] text-fuchsia-300/90">🤡 Soytarı — Tek Başına Zafer!</div>
                </div>
              </div>
            )}

            {/* Impostor Lineup with Real Portraits */}
            <div className="mt-5 rounded-xl border border-rose-500/30 bg-[#0d060a]/80 p-3.5">
              <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-rose-300">
                🔪 SAHTEKÂRLAR KİMLERDİ?
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                {view.actors
                  .filter((a) => view.gameOver!.impostorIds.includes(a.id))
                  .map((imp) => (
                    <div
                      key={imp.id}
                      className="flex items-center gap-2 rounded-xl border border-rose-500/45 bg-rose-950/50 px-3 py-1.5"
                    >
                      <SquadPortrait colorId={imp.colorId} hatId={imp.hatId} size={40} />
                      <div className="text-left">
                        <div className="text-xs font-black text-rose-200">{imp.name}</div>
                        <div className="text-[10px] text-rose-300/80">
                          {ROLE_INFO[imp.knownRole ?? 'impostor'].name}
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            {newlyUnlocked.length > 0 && (
              <div className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-950/35 p-3 text-left text-xs">
                <div className="mb-1 font-bold text-emerald-300">🏆 YENİ BAŞARIMLAR</div>
                {newlyUnlocked.map((id) => {
                  const ach = AMONG_ACHIEVEMENTS.find((a) => a.id === id);
                  return ach ? (
                    <div key={id} className="text-emerald-100">
                      ★ <strong>{ach.name}</strong> — {ach.description}
                    </div>
                  ) : null;
                })}
              </div>
            )}

            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              {!isMpMatch ? (
                <button
                  type="button"
                  onClick={() => startSoloMatch(lastSoloSettingsRef.current ?? view.settings)}
                  className="rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-black text-[#03120a] hover:bg-emerald-400 cursor-pointer"
                >
                  🔄 YENİDEN OYNA
                </button>
              ) : (
                !view.isSpectator && (
                  <button
                    type="button"
                    disabled={hasVotedRematch}
                    onClick={() => mpClientRef.current?.voteRematch()}
                    className="rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-black text-[#03120a] hover:bg-emerald-400 disabled:opacity-60 disabled:cursor-default cursor-pointer"
                  >
                    {hasVotedRematch
                      ? `✓ RÖVANŞ OYLANDI (${mpRoom?.rematchVotes.length ?? 0}/${connectedPlayersCount})`
                      : `🔄 RÖVANŞ OYLA (${mpRoom?.rematchVotes.length ?? 0}/${connectedPlayersCount})`}
                  </button>
                )
              )}
              <button
                type="button"
                onClick={handleExitMatch}
                className="rounded-xl border border-sky-400/40 bg-slate-800 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-700 cursor-pointer"
              >
                🚀 DROPSHİP LOBİSİNE DÖN
              </button>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
};
