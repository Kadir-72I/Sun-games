import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  ChevronDown,
  ChevronUp,
  Crosshair,
  LogOut,
  Map as MapIcon,
  Megaphone,
  Shield,
  ShieldAlert,
  Skull,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
} from 'lucide-react';
import { MpReconnectBanner } from '../../components/MpReconnectBanner';
import { MpPingBadge } from '../../components/MpRoomTools';
import { coreAudio } from '../../engine/audio';
import { getRecommended2dDpr } from '../../engine/gpuPerf';
import { SnapshotInterpolator } from '../../engine/mpNet';
import { loadMpProfile, reportMpMatchResult } from '../../engine/mpProfile';
import { consumePendingInvite, type MpChatMessage } from '../../engine/mpUtils';
import type { GameComponentProps } from '../../engine/types';
import { useParty } from '../../portal/PartyContext';
import { amongAudio, type FootstepSurface } from './audio';
import { resetStaticShipCache } from './shipArt';
import {
  KillCutsceneOverlay,
  MeetingAlertOverlay,
  ShhhRoleRevealOverlay,
  VictoryPodiumOverlay,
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
  COLOR_BY_ID,
  DEFAULT_AMONG_SETTINGS,
  ROLE_INFO,
} from './constants';
import { PetFollowerTracker } from './cosmeticsRenderer';
import {
  ADMIN_CONSOLE,
  CAFETERIA_TABLE,
  CORRIDORS,
  getRoomAt,
  getRoomNameAt,
  MAP_HEIGHT,
  MAP_WIDTH,
  ROOM_BY_ID,
  ROOMS,
  SABOTAGE_PANELS,
  SECURITY_CONSOLE,
  VENT_BY_ID,
  VENTS,
} from './map';
import { AmongMpClient } from './multiplayer';
import { renderAmongWorld, screenToWorldAmong } from './renderer';
import { loadAmongSave, saveAmongData, unlockAmongAchievements } from './save';
import { AmongSunSimulation } from './simulation';
import type {
  AmongClientAction,
  AmongMatchSettings,
  AmongRoomListing,
  AmongRoomState,
  AmongSaveData,
  DropshipPose,
  KillBannerEvent,
  PublicAmongView,
  SabotageKind,
  TaskInstance,
} from './types';

const SOFT_FLOOR_ROOMS = new Set([
  'cafeteria',
  'medbay',
  'admin',
  'security',
  'navigation',
  'o2',
  'communications',
]);
function getFloorSurface(x: number, y: number): FootstepSurface {
  const room = getRoomAt(x, y);
  return room && SOFT_FLOOR_ROOMS.has(room.id) ? 'soft' : 'metal';
}

type ActionButtonTone = 'emerald' | 'rose' | 'cyan' | 'amber' | 'fuchsia';

const ACTION_TONE_STYLES: Record<
  ActionButtonTone,
  {
    ring: string;
    fill: string;
    glow: string;
    icon: string;
    badge: string;
    stroke: string;
  }
> = {
  emerald: {
    ring: 'border-emerald-400/90 hover:border-emerald-300',
    fill: 'bg-[#0B1220]/90 bg-gradient-to-b from-emerald-500/25 to-emerald-950/65',
    glow: 'shadow-[0_0_24px_rgba(16,185,129,0.34)]',
    icon: 'text-emerald-300',
    badge: 'bg-emerald-400 text-[#04140d]',
    stroke: '#34d399',
  },
  rose: {
    ring: 'border-rose-500/90 hover:border-rose-300',
    fill: 'bg-[#0B1220]/90 bg-gradient-to-b from-rose-500/25 to-rose-950/65',
    glow: 'shadow-[0_0_24px_rgba(239,68,68,0.36)]',
    icon: 'text-rose-300',
    badge: 'bg-rose-500 text-white',
    stroke: '#f87171',
  },
  cyan: {
    ring: 'border-cyan-400/90 hover:border-cyan-200',
    fill: 'bg-[#0B1220]/90 bg-gradient-to-b from-cyan-500/25 to-slate-900/80',
    glow: 'shadow-[0_0_24px_rgba(34,211,238,0.32)]',
    icon: 'text-cyan-300',
    badge: 'bg-cyan-400 text-[#04121b]',
    stroke: '#22d3ee',
  },
  amber: {
    ring: 'border-amber-400/90 hover:border-amber-200',
    fill: 'bg-[#0B1220]/90 bg-gradient-to-b from-amber-500/25 to-amber-950/60',
    glow: 'shadow-[0_0_24px_rgba(245,158,11,0.32)]',
    icon: 'text-amber-300',
    badge: 'bg-amber-400 text-[#181003]',
    stroke: '#fbbf24',
  },
  fuchsia: {
    ring: 'border-fuchsia-400/90 hover:border-fuchsia-200',
    fill: 'bg-[#0B1220]/90 bg-gradient-to-b from-fuchsia-500/25 to-fuchsia-950/65',
    glow: 'shadow-[0_0_24px_rgba(217,70,239,0.34)]',
    icon: 'text-fuchsia-300',
    badge: 'bg-fuchsia-400 text-[#19051f]',
    stroke: '#e879f9',
  },
};

/** Static HUD icon elements so React.memo on TacticalActionButton never invalidates on icon prop */
const ICON_SHIELD = <Shield className="h-6 w-6" />;
const ICON_CROSSHAIR = <Crosshair className="h-6 w-6" />;
const ICON_ACTIVITY = <Activity className="h-5 w-5" />;
const ICON_SPARKLES = <Sparkles className="h-5 w-5" />;
const ICON_SABOTAGE = <ShieldAlert className="h-5 w-5" />;
const ICON_WIND = <Wind className="h-5 w-5" />;
const ICON_SKULL = <Skull className="h-6 w-6" />;
const ICON_MAP = <MapIcon className="h-5 w-5" />;
const ICON_MEGAPHONE = <Megaphone className="h-6 w-6" />;
const ICON_CAMERA = <Camera className="h-6 w-6" />;
const ICON_WRENCH = <Wrench className="h-6 w-6" />;

/** Returns true when a state delta requires an immediate React HUD sync (bypassing ~10-11 Hz throttle) */
function shouldForceUiSync(prev: PublicAmongView | null, next: PublicAmongView): boolean {
  if (!prev) return true;
  if (prev.phase !== next.phase) return true;
  if (prev.commsSabotaged !== next.commsSabotaged) return true;
  if (prev.totalTasksCompleted !== next.totalTasksCompleted) return true;
  if (prev.totalTasksCount !== next.totalTasksCount) return true;
  if (prev.bodies.length !== next.bodies.length) return true;
  if (prev.killEvent?.id !== next.killEvent?.id) return true;

  // Immediate sync on any new network event (SFX/toast/achievement/chat/vote)
  if (prev.events.length !== next.events.length) return true;
  if (
    prev.events.length > 0 &&
    prev.events[prev.events.length - 1].id !== next.events[next.events.length - 1].id
  ) {
    return true;
  }

  // Sabotage start/stop/panel progress/light switch/reactor hold changes
  const pSab = prev.sabotage;
  const nSab = next.sabotage;
  if (Boolean(pSab) !== Boolean(nSab)) return true;
  if (pSab && nSab) {
    if (pSab.kind !== nSab.kind) return true;
    if (pSab.fixedPanels.length !== nSab.fixedPanels.length) return true;
    if (pSab.kind === 'lights') {
      for (let i = 0; i < 5; i++) {
        if (pSab.lightSwitches[i] !== nSab.lightSwitches[i]) return true;
      }
    } else if (pSab.kind === 'reactor') {
      const pTop = pSab.holdingReactorPanels?.panel_reactor_top?.length ?? 0;
      const nTop = nSab.holdingReactorPanels?.panel_reactor_top?.length ?? 0;
      const pBot = pSab.holdingReactorPanels?.panel_reactor_bot?.length ?? 0;
      const nBot = nSab.holdingReactorPanels?.panel_reactor_bot?.length ?? 0;
      if (pTop !== nTop || pBot !== nBot) return true;
    }
  }

  // Meeting state transitions & chat/vote reveals
  const pMeet = prev.meeting;
  const nMeet = next.meeting;
  if (Boolean(pMeet) !== Boolean(nMeet)) return true;
  if (pMeet && nMeet) {
    if (
      pMeet.startedAt !== nMeet.startedAt ||
      pMeet.chat.length !== nMeet.chat.length ||
      pMeet.voteRevealStartedAt !== nMeet.voteRevealStartedAt ||
      pMeet.resolved !== nMeet.resolved
    ) {
      return true;
    }
  }

  // Alive count or local player vent/death state change
  let prevAlive = 0;
  let nextAlive = 0;
  let prevMeVent: string | null = null;
  let nextMeVent: string | null = null;
  for (let i = 0; i < prev.actors.length; i++) {
    const a = prev.actors[i];
    if (a.alive) prevAlive += 1;
    if (a.id === prev.myId) prevMeVent = a.inVentId;
  }
  for (let i = 0; i < next.actors.length; i++) {
    const a = next.actors[i];
    if (a.alive) nextAlive += 1;
    if (a.id === next.myId) nextMeVent = a.inVentId;
  }
  if (prevAlive !== nextAlive || prevMeVent !== nextMeVent) return true;

  // Local player task completion count change
  let prevMyDone = 0;
  let nextMyDone = 0;
  for (let i = 0; i < prev.myTasks.length; i++) {
    if (prev.myTasks[i].completed) prevMyDone += 1;
  }
  for (let i = 0; i < next.myTasks.length; i++) {
    if (next.myTasks[i].completed) nextMyDone += 1;
  }
  if (prevMyDone !== nextMyDone) return true;

  return false;
}

/** Circular Ergonomic Tactical Action Button with Radial SVG Cooldown Ring & Corner Keycap */
const TacticalActionButton: React.FC<{
  label: string;
  keyBadge: string;
  subLabel?: string;
  icon: React.ReactNode;
  disabled?: boolean;
  cooldownLeft?: number;
  cooldownMax?: number;
  tone: ActionButtonTone;
  size?: 'md' | 'lg';
  onClick: () => void;
}> = React.memo(({
  label,
  keyBadge,
  subLabel,
  icon,
  disabled = false,
  cooldownLeft = 0,
  cooldownMax = 1,
  tone,
  size = 'md',
  onClick,
}) => {
  const pct = cooldownLeft > 0 ? Math.min(1, cooldownLeft / Math.max(1, cooldownMax)) : 0;
  const r = 34;
  const circ = 2 * Math.PI * r;
  const circleDim = size === 'lg' ? 'h-16 w-16' : 'h-[58px] w-[58px]';
  const palette = ACTION_TONE_STYLES[tone];

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="group flex flex-col items-center gap-1 transition active:scale-95 disabled:opacity-38 disabled:grayscale-[35%] cursor-pointer disabled:cursor-not-allowed"
    >
      <div
        className={`relative flex ${circleDim} items-center justify-center rounded-full border-2 transition duration-150 group-hover:scale-[1.04] ${palette.ring} ${palette.fill} ${disabled ? '' : palette.glow}`}
      >
        {pct > 0 && (
          <svg
            viewBox="0 0 76 76"
            className="pointer-events-none absolute -inset-0.5 h-[calc(100%+4px)] w-[calc(100%+4px)] -rotate-90"
          >
            <circle
              cx="38"
              cy="38"
              r={r}
              fill="none"
              stroke="rgba(15,23,42,0.7)"
              strokeWidth="4"
            />
            <circle
              cx="38"
              cy="38"
              r={r}
              fill="none"
              stroke={palette.stroke}
              strokeWidth="4"
              strokeDasharray={circ}
              strokeDashoffset={circ * (1 - pct)}
              strokeLinecap="round"
            />
          </svg>
        )}

        <div className={`relative z-10 flex flex-col items-center justify-center ${palette.icon}`}>
          {pct > 0 ? (
            <span className="font-mono text-sm font-black tabular-nums text-white drop-shadow">
              {Math.ceil(cooldownLeft)}s
            </span>
          ) : (
            icon
          )}
        </div>

        {/* Bottom-right mini keycap pill */}
        <span
          className={`pointer-events-none absolute -bottom-0.5 -right-0.5 z-20 flex min-w-[20px] items-center justify-center rounded-md px-1 py-0.5 font-mono text-[9px] font-black leading-none shadow-md ${palette.badge}`}
        >
          {keyBadge}
        </span>
      </div>

      <span className="max-w-[76px] truncate font-mono text-[10px] font-black tracking-wide text-slate-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
        {subLabel ?? `${label} [${keyBadge}]`}
      </span>
    </button>
  );
});

const HudTaskProgressCard = React.memo<{
  commsSabotaged: boolean;
  taskPct: number;
}>(({ commsSabotaged, taskPct }) => (
  <div className="rounded-xl border border-slate-400/20 bg-[#0B1220]/94 px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
    <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] font-black uppercase tracking-wider">
      <span className={commsSabotaged ? 'text-rose-400' : 'text-slate-300'}>
        {commsSabotaged ? 'İLETİŞİM KESİLDİ' : 'TOPLAM GÖREV'}
      </span>
      <span
        className={`tabular-nums ${
          commsSabotaged ? 'text-rose-400 animate-pulse' : 'text-emerald-400'
        }`}
      >
        {commsSabotaged ? 'SİNYAL YOK' : `%${taskPct}`}
      </span>
    </div>
    <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-slate-700/80 bg-[#060b14]">
      {commsSabotaged ? (
        <div className="h-full w-full bg-rose-600/65 animate-pulse" />
      ) : (
        <div
          className="h-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-teal-300 transition-all duration-300"
          style={{ width: `${taskPct}%` }}
        />
      )}
      <div className="pointer-events-none absolute inset-0 flex justify-evenly">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <span key={i} className="h-full w-px bg-[#0B1220]/65" />
        ))}
      </div>
    </div>
  </div>
));

const HudTaskListPanel = React.memo<{
  commsSabotaged: boolean;
  myTeam: PublicAmongView['myTeam'];
  myTasks: TaskInstance[];
  myDoneTasks: number;
  tasksCollapsed: boolean;
  sabotageTaskLine: string | null;
  onToggleCollapse: () => void;
}>(({
  commsSabotaged,
  myTeam,
  myTasks,
  myDoneTasks,
  tasksCollapsed,
  sabotageTaskLine,
  onToggleCollapse,
}) => (
  <div className="overflow-hidden rounded-xl border border-slate-400/20 bg-[#0B1220]/94 shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
    <button
      type="button"
      onClick={onToggleCollapse}
      className="flex w-full items-center justify-between px-3 py-2 font-mono text-[10px] font-black uppercase tracking-wider text-slate-200 hover:bg-white/[0.04] cursor-pointer"
    >
      <span className="truncate tabular-nums">
        {commsSabotaged
          ? 'SİNYAL YOK'
          : myTeam === 'crew'
            ? `GÖREVLER (${myDoneTasks}/${myTasks.length})`
            : myTeam === 'neutral'
              ? 'SAHTE GÖREVLER (KENDİNİ ATTIR)'
              : 'SAHTE GÖREV LİSTESİ'}
      </span>
      {tasksCollapsed ? (
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      ) : (
        <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      )}
    </button>

    {!tasksCollapsed && (
      <div className="border-t border-slate-400/12">
        {sabotageTaskLine && (
          <div className="border-b border-rose-500/30 bg-rose-950/55 px-3 py-2 font-mono text-[10px] font-bold text-rose-200 animate-pulse">
            {sabotageTaskLine}
          </div>
        )}
        {commsSabotaged ? (
          <div className="px-3 py-2.5 font-mono text-[10px] font-semibold text-rose-300/90">
            Görev listesi için Yönetim odasındaki radyoyu hizala.
          </div>
        ) : (
          <ul className="space-y-1.5 px-3 py-2 text-[11px]">
            {myTasks.map((t) => {
              const roomLabel = ROOM_BY_ID[t.roomId]?.name ?? '';
              const showRoom =
                roomLabel && !t.title.toLowerCase().includes(roomLabel.toLowerCase());
              return (
                <li
                  key={t.id}
                  className={`flex items-start gap-1.5 leading-snug ${
                    t.completed ? 'text-emerald-400/80' : 'text-slate-100'
                  }`}
                >
                  <span
                    className={`mt-0.5 shrink-0 font-mono text-[10px] font-black ${
                      t.completed ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {t.completed ? '✓' : '•'}
                  </span>
                  <span className={`truncate ${t.completed ? 'line-through' : ''}`}>
                    {t.title}
                    {showRoom && <span className="text-slate-400"> — {roomLabel}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    )}
  </div>
));

const HudTelemetryPill = React.memo<{
  sabotageHeadline: string | null;
  elapsedMins: string;
  elapsedSecs: string;
  aliveCount: number;
  currentRoomName: string;
  roleToast: string | null;
  taskDoneBanner: string | null;
}>(({
  sabotageHeadline,
  elapsedMins,
  elapsedSecs,
  aliveCount,
  currentRoomName,
  roleToast,
  taskDoneBanner,
}) => (
  <div className="hidden md:flex flex-col items-center gap-1.5">
    {sabotageHeadline ? (
      <div className="rounded-xl border border-rose-500/65 bg-[#1b0910]/95 px-4 py-1.5 font-mono text-xs font-black tracking-wide text-rose-100 shadow-[0_0_20px_rgba(239,68,68,0.35)] animate-pulse tabular-nums">
        {sabotageHeadline}
      </div>
    ) : (
      <div className="flex items-center gap-2.5 rounded-xl border border-slate-400/20 bg-[#0B1220]/94 px-4 py-1.5 font-mono text-[11px] font-bold text-slate-200 shadow-[0_8px_24px_rgba(0,0,0,0.4)] tabular-nums">
        <span className="font-black text-white">
          {elapsedMins}:{elapsedSecs}
        </span>
        <span className="text-slate-600">•</span>
        <span className="text-slate-300">{aliveCount} OYUNCU HAYATTA</span>
        <span className="text-slate-600">•</span>
        <span className="text-cyan-300">{currentRoomName}</span>
      </div>
    )}

    {roleToast && (
      <div className="rounded-xl border border-cyan-400/60 bg-[#071926]/95 px-4 py-1.5 text-center font-mono text-[11px] font-black tracking-wide text-cyan-200 shadow-[0_0_18px_rgba(34,211,238,0.3)]">
        {roleToast}
      </div>
    )}

    {taskDoneBanner && (
      <div className="rounded-xl border border-emerald-400/60 bg-[#061c14]/95 px-4 py-1.5 text-center font-mono text-[11px] font-black tracking-wide text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.3)]">
        {taskDoneBanner}
      </div>
    )}
  </div>
));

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
  const petTrackerRef = useRef(new PetFollowerTracker());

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
  const remoteDropshipPosesRef = useRef<Record<string, DropshipPose>>({});
  const partyNotifiedCodeRef = useRef<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasSizeRef = useRef({ width: 0, height: 0 });
  const simRef = useRef<AmongSunSimulation | null>(null);
  const localIdRef = useRef('local_player');
  const mpClientRef = useRef<AmongMpClient | null>(null);
  const mpRoomRef = useRef<AmongRoomState | null>(null);
  const mpPlayerIdRef = useRef('');
  const isMpMatchRef = useRef(false);
  const viewRef = useRef<PublicAmongView | null>(null);
  const lastUiViewRef = useRef<PublicAmongView | null>(null);
  const lastGuestUiSyncRef = useRef<number>(0);
  const keysRef = useRef<Set<string>>(new Set());
  const lastMoveSentRef = useRef({ vx: 0, vy: 0, at: 0 });
  const prevPhaseRef = useRef<string>('');
  const matchRecordedRef = useRef(false);
  const lastSoloSettingsRef = useRef<AmongMatchSettings>(DEFAULT_AMONG_SETTINGS);
  const saveRef = useRef<AmongSaveData>(save);
  const playTimeStartMsRef = useRef<number | null>(null);
  const pendingPlaySecRef = useRef<number>(0);
  const timeoutsRef = useRef<Set<number>>(new Set());
  const mountedRef = useRef(true);

  const modalFlagsRef = useRef({
    openTask,
    openSabotagePanelId,
    showCameras,
    showAdminMap,
    showVitals,
    showSabotageMenu,
    showShapeshift,
    mpIsSpectator,
  });
  modalFlagsRef.current = {
    openTask,
    openSabotagePanelId,
    showCameras,
    showAdminMap,
    showVitals,
    showSabotageMenu,
    showShapeshift,
    mpIsSpectator,
  };

  mpRoomRef.current = mpRoom;
  mpPlayerIdRef.current = mpPlayerId;
  isMpMatchRef.current = isMpMatch;
  saveRef.current = save;

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timeoutsRef.current.delete(id);
      if (mountedRef.current) fn();
    }, ms);
    timeoutsRef.current.add(id);
    return id;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const timers = timeoutsRef.current;
    return () => {
      mountedRef.current = false;
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  const collectPendingPlaySec = useCallback(() => {
    if (playTimeStartMsRef.current === null) return;
    const now = performance.now();
    const wholeSec = Math.floor((now - playTimeStartMsRef.current) / 1000);
    if (wholeSec > 0) {
      pendingPlaySecRef.current += wholeSec;
      playTimeStartMsRef.current += wholeSec * 1000;
    }
  }, []);

  const flushPlayTime = useCallback(
    (syncReactState: boolean) => {
      collectPendingPlaySec();
      const delta = pendingPlaySecRef.current;
      if (delta <= 0) return;
      pendingPlaySecRef.current = 0;
      const updated: AmongSaveData = {
        ...saveRef.current,
        playTimeSeconds: saveRef.current.playTimeSeconds + delta,
      };
      saveRef.current = updated;
      saveAmongData(updated);
      if (syncReactState && mountedRef.current) {
        setSave(updated);
      }
    },
    [collectPendingPlaySec],
  );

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
      collectPendingPlaySec();
      const pendingPlayDelta = pendingPlaySecRef.current;
      pendingPlaySecRef.current = 0;
      setSave((prev) => {
        const basePrev =
          pendingPlayDelta > 0
            ? { ...prev, playTimeSeconds: prev.playTimeSeconds + pendingPlayDelta }
            : prev;
        const { next, extraAchievements = [] } = updater(basePrev);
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
        saveRef.current = withAch;
        saveAmongData(withAch);
        return withAch;
      });
    },
    [collectPendingPlaySec],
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
        amongAudio.setDuckChannel('meeting_splash', 0.12, 350);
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
          scheduleTimeout(() => setRoleToast(null), 5000);
        }
      },
    }),
    [recordStatPatch, scheduleTimeout],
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
            skinId: save.skinId || 'none',
            petId: save.petId || 'none',
          },
        ],
        settings,
        hooks: buildSimulationHooks('local_player'),
      });
      petTrackerRef.current.reset();
      simRef.current = sim;
      const initialView = sim.buildViewForPlayer('local_player', false);
      viewRef.current = initialView;
      lastUiViewRef.current = initialView;
      lastGuestUiSyncRef.current = 0;
      setView(initialView);
      setScreen('game');
      amongAudio.playShhh();
    },
    [
      buildSimulationHooks,
      closeAllPanels,
      save.colorId,
      save.hatId,
      save.skinId,
      save.petId,
      save.playerName,
    ],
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
        scheduleTimeout(() => setMpHostMigratedName(null), 4500);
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
            lastUiViewRef.current = fresh;
            setView(fresh);
            setRoleToast('👑 Yeni oda kurucusu sensin — maç kesintisiz devralındı!');
            scheduleTimeout(() => setRoleToast(null), 4000);
          } else {
            simRef.current = null;
            mpClientRef.current?.returnLobby();
            setIsMpMatch(false);
            viewRef.current = null;
            lastUiViewRef.current = null;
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
          remoteDropshipPosesRef.current = {};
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
        remoteDropshipPosesRef.current = {};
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
              skinId: p.skinId || 'none',
              petId: p.petId || 'none',
              isBot: false,
            })),
            settings: room.settings,
            hooks: buildSimulationHooks(myPid),
          });
          petTrackerRef.current.reset();
          simRef.current = sim;
          const initialView = sim.buildViewForPlayer(myPid, false);
          viewRef.current = initialView;
          lastUiViewRef.current = initialView;
          lastGuestUiSyncRef.current = 0;
          setView(initialView);
          setScreen('game');
          amongAudio.playShhh();
        } else {
          petTrackerRef.current.reset();
          simRef.current = null;
          viewRef.current = null;
          lastUiViewRef.current = null;
          lastGuestUiSyncRef.current = 0;
          setView(null);
          setScreen('game');
          amongAudio.playShhh();
        }
      },
      onClientAction: (fromId, action) => {
        simRef.current?.applyAction(fromId, action);
      },
      onHostView: (remoteView) => {
        actorInterpRef.current.push(remoteView.actors);
        viewRef.current = remoteView;
        const now = performance.now();
        if (
          shouldForceUiSync(lastUiViewRef.current, remoteView) ||
          now - lastGuestUiSyncRef.current >= 95
        ) {
          lastGuestUiSyncRef.current = now;
          lastUiViewRef.current = remoteView;
          setView(remoteView);
        }
      },
      onDropshipPose: (pose) => {
        remoteDropshipPosesRef.current[pose.playerId] = pose;
      },
      onDropshipPosesSnapshot: (poses) => {
        const map: Record<string, DropshipPose> = {};
        for (const p of poses) map[p.playerId] = p;
        remoteDropshipPosesRef.current = map;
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
        skinId: s.skinId || 'none',
        petId: s.petId || 'none',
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
      amongAudio.dispose();
      client.disconnect();
    };
  }, [buildSimulationHooks, closeAllPanels, notifyRoomReady, scheduleTimeout]);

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
          scheduleTimeout(() => setRoleToast(null), 5000);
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
  }, [view, recordStatPatch, scheduleTimeout]);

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
      amongAudio.setDuckChannel('meeting_splash', 0.12, 350);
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
        amongAudio.duckMusic(0.18, 2400, 900);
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
      if (openTask && view.killEvent && view.simTime - view.killEvent.at < 1.2 && view.killEvent.victimId === localActor.id) {
        setOpenTask(null);
      }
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

  // Active play time RAM accumulation — flushed ONLY on match end, meaningful stat change, unmount, visibilitychange(hidden) & pagehide!
  useEffect(() => {
    if (screen !== 'game') return;
    playTimeStartMsRef.current = document.hidden ? null : performance.now();

    const onVisibilityChange = () => {
      if (document.hidden) {
        flushPlayTime(true);
        playTimeStartMsRef.current = null;
      } else {
        playTimeStartMsRef.current = performance.now();
      }
    };
    const onPageHide = () => {
      flushPlayTime(false);
      playTimeStartMsRef.current = null;
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      flushPlayTime(true);
      playTimeStartMsRef.current = null;
    };
  }, [screen, flushPlayTime]);

  // === CENTRALIZED HYBRID MP3 MUSIC STATE & SMART CROSSFADE ===
  const viewPhase = view?.phase ?? null;
  const hasSabotage = Boolean(view?.sabotage);
  const sabotageUrgent = Boolean(
    view?.sabotage &&
      view.sabotage.deadlineAt !== null &&
      view.sabotage.deadlineAt - view.simTime <= 15,
  );
  const meetingUrgent = Boolean(
    view?.meeting && view.meeting.votingEndsAt - view.simTime <= 10,
  );
  const isMeetingSplash = Boolean(
    screen === 'game' &&
      viewPhase === 'meeting' &&
      view?.meeting &&
      activeMeetingAlertAt === view.meeting.startedAt,
  );
  const isTaskConsoleOpen = Boolean(
    screen === 'game' &&
      view &&
      (openTask ||
        (openSabotagePanelId &&
          view.sabotage &&
          !view.sabotage.fixedPanels.includes(openSabotagePanelId))),
  );

  useEffect(() => {
    if (screen === 'menu' || screen === 'dropship') {
      amongAudio.setMusicMode('lobby', false);
      amongAudio.setDuckChannel('task_modal', null, 250);
      amongAudio.setDuckChannel('kill_cutscene', null, 250);
      amongAudio.setDuckChannel('meeting_splash', null, 250);
      amongAudio.setDuckChannel('ejection', null, 250);
      amongAudio.setDuckChannel('role_reveal', null, 250);
      return;
    }

    if (!viewPhase) return;

    if (viewPhase === 'role_reveal') {
      // 1.1s lobby -> explore crossfade under the ŞŞŞT! duck
      amongAudio.setMusicMode('explore', false);
    } else if (viewPhase === 'playing') {
      amongAudio.startAmbience();
      if (hasSabotage) {
        amongAudio.setMusicMode('crisis', sabotageUrgent);
      } else {
        amongAudio.setMusicMode('explore', false);
      }
    } else if (viewPhase === 'meeting') {
      // Hold off switching to bgm_meeting until the 1.85s report/emergency splash finishes
      if (!isMeetingSplash) {
        amongAudio.setMusicMode('meeting', meetingUrgent);
      }
    } else if (viewPhase === 'ejecting') {
      // Keep low ducked background ambience beneath airlock vacuum & typewriter ticks
      amongAudio.stopAmbience();
    } else if (viewPhase === 'game_over') {
      // Transition cleanly into calm lobby ambience underneath victory/defeat fanfare duck
      amongAudio.stopAmbience();
      amongAudio.setMusicMode('lobby', false);
    }
  }, [screen, viewPhase, hasSabotage, sabotageUrgent, meetingUrgent, isMeetingSplash]);

  // === DYNAMIC DUCKING FOR CINEMATICS & INTERACTIVE CONSOLES ===
  useEffect(() => {
    amongAudio.setDuckChannel('kill_cutscene', activeKillCutscene ? 0.15 : null, 600);
    return () => amongAudio.setDuckChannel('kill_cutscene', null, 600);
  }, [activeKillCutscene]);

  useEffect(() => {
    amongAudio.setDuckChannel('meeting_splash', isMeetingSplash ? 0.12 : null, 350);
    return () => amongAudio.setDuckChannel('meeting_splash', null, 350);
  }, [isMeetingSplash]);

  useEffect(() => {
    const isEjecting = screen === 'game' && viewPhase === 'ejecting';
    amongAudio.setDuckChannel('ejection', isEjecting ? 0.16 : null, 550);
    return () => amongAudio.setDuckChannel('ejection', null, 550);
  }, [screen, viewPhase]);

  useEffect(() => {
    const isRoleReveal = screen === 'game' && viewPhase === 'role_reveal';
    amongAudio.setDuckChannel('role_reveal', isRoleReveal ? 0.18 : null, 550);
    return () => amongAudio.setDuckChannel('role_reveal', null, 550);
  }, [screen, viewPhase]);

  useEffect(() => {
    amongAudio.setDuckChannel('task_modal', isTaskConsoleOpen ? 0.72 : null, 350);
    return () => amongAudio.setDuckChannel('task_modal', null, 350);
  }, [isTaskConsoleOpen]);

  // Release ~18 MB offscreen ship canvas & sprite caches when leaving AMONG SUN -> portal
  useEffect(() => {
    return () => {
      resetStaticShipCache();
    };
  }, []);

  // Track canvas CSS dimensions via ResizeObserver (eliminates per-frame getBoundingClientRect!)
  const hasView = Boolean(view);
  useEffect(() => {
    if (screen !== 'game' || !hasView) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const syncSize = () => {
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      if (w > 0 && h > 0) {
        canvasSizeRef.current = { width: w, height: h };
      }
    };
    syncSize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            canvasSizeRef.current = { width, height };
            return;
          }
        }
        syncSize();
      });
      ro.observe(canvas);
    }
    window.addEventListener('resize', syncSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncSize);
    };
  }, [screen, hasView]);

  // Main 60 FPS Simulation + Render + 20 Hz MP Broadcast + Failover Checkpoint + Live Footsteps & Music
  // Strictly depends ONLY on [screen] so toggling modals NEVER tears down RAF or kills audio!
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
      if (document.hidden) {
        lastTime = now;
        return;
      }
      const dt = Math.min(0.5, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const flags = modalFlagsRef.current;
      const activeSab = viewRef.current?.sabotage;
      const sabotageModalActive = Boolean(
        flags.openSabotagePanelId &&
          activeSab &&
          !activeSab.fixedPanels.includes(flags.openSabotagePanelId),
      );
      const anyModal = Boolean(
        flags.openTask ||
          sabotageModalActive ||
          flags.showCameras ||
          flags.showAdminMap ||
          flags.showVitals ||
          flags.showSabotageMenu ||
          flags.showShapeshift,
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

        if (shouldForceUiSync(lastUiViewRef.current, fresh) || now - lastUiSync >= 90) {
          lastUiSync = now;
          lastUiViewRef.current = fresh;
          setView(fresh);
        }

        // Balanced 20 Hz (50ms) Host MP broadcast (smooth with client SnapshotInterpolator)
        if (
          isMpMatchRef.current &&
          mpClientRef.current &&
          mpRoomRef.current &&
          now - lastBroadcast >= 50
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
      } else if (isMpMatchRef.current && mpClientRef.current && !flags.mpIsSpectator) {
        const last = lastMoveSentRef.current;
        const dirChanged = last.vx !== vx || last.vy !== vy;
        if (dirChanged || ((vx !== 0 || vy !== 0) && now - last.at >= 120)) {
          lastMoveSentRef.current = { vx, vy, at: now };
          mpClientRef.current.sendClientAction({ type: 'move', vx, vy }, !dirChanged);
        }
      }

      const curView = viewRef.current;
      if (curView) {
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
        let myDoneNow = 0;
        for (let i = 0; i < curView.myTasks.length; i++) {
          if (curView.myTasks[i].completed) myDoneNow += 1;
        }
        if (
          curView.phase === 'playing' &&
          !curView.isSpectator &&
          myDoneNow > prevDoneCountRef.current &&
          prevDoneCountRef.current >= 0 &&
          curView.simTime > 1.5
        ) {
          setTaskDoneBanner('✓ GÖREV TAMAMLANDI!');
          scheduleTimeout(() => setTaskDoneBanner(null), 2050);
        }
        prevDoneCountRef.current = myDoneNow;
      }

      // Pause redundant full-screen world drawing while the 4-cam CCTV modal covers the viewport!
      const canvas = canvasRef.current;
      if (canvas && curView && !flags.showCameras) {
        let cssW = canvasSizeRef.current.width;
        let cssH = canvasSizeRef.current.height;
        if (cssW <= 0 || cssH <= 0) {
          cssW = canvas.clientWidth || window.innerWidth;
          cssH = canvas.clientHeight || window.innerHeight;
          if (cssW > 0 && cssH > 0) {
            canvasSizeRef.current = { width: cssW, height: cssH };
          }
        }
        const dpr = getRecommended2dDpr();
        const cw = Math.max(1, Math.floor(cssW * dpr));
        const ch = Math.max(1, Math.floor(cssH * dpr));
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
          const trackedPets = petTrackerRef.current.updateAndCollect(
            viewToDraw.actors,
            viewToDraw.bodies,
            dt,
          );
          shakeMagRef.current = Math.max(0, shakeMagRef.current - dt * 26);
          const shake =
            shakeMagRef.current > 0.2
              ? {
                  x: (Math.random() - 0.5) * shakeMagRef.current * 2,
                  y: (Math.random() - 0.5) * shakeMagRef.current * 2,
                }
              : undefined;
          renderAmongWorld(ctx, cssW, cssH, viewToDraw, undefined, {
            smoothCam: smoothCamRef.current ?? undefined,
            shake,
            pets: trackedPets,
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
  }, [screen]);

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

  const interactablesRef = useRef(interactables);
  interactablesRef.current = interactables;

  const handleUseAction = useCallback(() => {
    const inter = interactablesRef.current;
    if (inter.nearSabPanel) {
      setOpenSabotagePanelId(inter.nearSabPanel.id);
    } else if (inter.nearTask) {
      setOpenTask(inter.nearTask);
    } else if (inter.nearSecurity) {
      setShowCameras(true);
      dispatchAction({ type: 'set_cameras', active: true });
    } else if (inter.nearAdmin) {
      setShowAdminMap(true);
    } else if (inter.nearEmergency) {
      dispatchAction({ type: 'call_emergency' });
    }
  }, [dispatchAction]);

  const handleGuardianProtect = useCallback(() => {
    const target = interactablesRef.current.nearProtectTarget;
    if (target) dispatchAction({ type: 'guardian_protect', targetId: target.id });
  }, [dispatchAction]);

  const handleSheriffShoot = useCallback(() => {
    const target = interactablesRef.current.nearSheriffTarget;
    if (target) dispatchAction({ type: 'sheriff_shoot', targetId: target.id });
  }, [dispatchAction]);

  const handleOpenVitals = useCallback(() => setShowVitals(true), []);
  const handleOpenShapeshift = useCallback(() => setShowShapeshift(true), []);
  const handleOpenSabotage = useCallback(() => setShowSabotageMenu(true), []);
  const handleVentToggle = useCallback(
    () => dispatchAction({ type: 'vent_toggle' }),
    [dispatchAction],
  );
  const handleKillTarget = useCallback(() => {
    const target = interactablesRef.current.nearKillTarget;
    if (target) dispatchAction({ type: 'kill', targetId: target.id });
  }, [dispatchAction]);
  const handleToggleMinimap = useCallback(() => setShowMinimap((v) => !v), []);
  const handleReportBody = useCallback(
    () => dispatchAction({ type: 'report_body' }),
    [dispatchAction],
  );
  const handleToggleTasksCollapsed = useCallback(() => setTasksCollapsed((c) => !c), []);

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
    flushPlayTime(true);
    viewRef.current = null;
    lastUiViewRef.current = null;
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
    (patch: {
      playerName?: string;
      colorId?: string;
      hatId?: string;
      skinId?: string;
      petId?: string;
    }) => {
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
          skinId: patch.skinId,
          petId: patch.petId,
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
            {
              name: save.playerName || 'Astronot',
              colorId: save.colorId,
              hatId: save.hatId,
              skinId: save.skinId || 'none',
              petId: save.petId || 'none',
            },
            settings,
            password,
          );
        }}
        onJoinRoom={(code, host, opts) => {
          const profile = {
            name: save.playerName || 'Astronot',
            colorId: save.colorId,
            hatId: save.hatId,
            skinId: save.skinId || 'none',
            petId: save.petId || 'none',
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
        remotePosesRef={remoteDropshipPosesRef}
        onSendDropshipPose={(pose, droppable) =>
          mpClientRef.current?.sendDropshipPose(pose, droppable)
        }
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
  const aliveCount = view.actors.filter((a) => a.alive).length;
  const elapsedMins = String(Math.floor(view.simTime / 60)).padStart(2, '0');
  const elapsedSecs = String(Math.floor(view.simTime % 60)).padStart(2, '0');
  const useShortLabel = interactables.nearSabPanel
    ? 'TAMİR'
    : interactables.nearTask
      ? 'GÖREV'
      : interactables.nearSecurity
        ? 'KAMERA'
        : interactables.nearAdmin
          ? 'RADAR'
          : interactables.nearEmergency
            ? 'TOPLANTI'
            : 'KULLAN';
  const canUseAnything = Boolean(
    interactables.nearSabPanel ||
      interactables.nearTask ||
      interactables.nearSecurity ||
      interactables.nearAdmin ||
      interactables.nearEmergency,
  );
  const sabotageHeadline = view.sabotage
    ? view.sabotage.kind === 'lights'
      ? '⚡ IŞIKLAR KESİLDİ — ELEKTRİK'
      : view.sabotage.kind === 'comms'
        ? '📡 İLETİŞİM KESİLDİ — İLETİŞİM'
        : view.sabotage.kind === 'reactor'
          ? `☢️ REAKTÖR ERİMESİ: ${Math.max(0, Math.ceil((view.sabotage.deadlineAt ?? 0) - view.simTime))}s`
          : `🫧 OKSİJEN KRİZİ: ${Math.max(0, Math.ceil((view.sabotage.deadlineAt ?? 0) - view.simTime))}s`
    : null;
  const sabotageTaskLine = view.sabotage
    ? view.sabotage.kind === 'lights'
      ? '⚡ Işıkları Tamir Et — Elektrik'
      : view.sabotage.kind === 'comms'
        ? '📡 Radyoyu Hizala — İletişim'
        : view.sabotage.kind === 'reactor'
          ? '☢️ Üst & Alt Paneli Eşzamanlı Tut — Reaktör'
          : '🫧 Acil Kodu Gir — O₂ & Yönetim'
    : null;

  // Dramatic 2-stage Role Reveal: 0..1.05s = "ŞŞŞT!", 1.05s+ = Role + Squad Lineup
  const isShhhStage = view.phase === 'role_reveal' && view.simTime < 1.05;
  const showKillFlash =
    Boolean(view.killEvent) &&
    view.simTime - (view.killEvent?.at ?? -99) < 0.75 &&
    (view.killEvent?.victimName === me?.name || view.killEvent?.killerName === me?.name);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#03060a] text-white select-none">
      {/* Main 60 FPS Game Canvas (supports direct clicks on on-canvas Vent travel arrows!) */}
      <canvas
        ref={canvasRef}
        onClick={(e) => {
          if (!curVent || !me) return;
          const canvas = canvasRef.current;
          if (!canvas) return;
          const rect = canvas.getBoundingClientRect();
          const cam = smoothCamRef.current ?? { x: me.x, y: me.y };
          const world = screenToWorldAmong(
            e.clientX - rect.left,
            e.clientY - rect.top,
            rect.width,
            rect.height,
            cam.x,
            cam.y,
          );
          for (const linkId of curVent.links) {
            const dest = VENT_BY_ID[linkId];
            if (!dest) continue;
            const ang = Math.atan2(dest.y - curVent.y, dest.x - curVent.x);
            const ax = curVent.x + Math.cos(ang) * 62;
            const ay = curVent.y + Math.sin(ang) * 62;
            if (Math.hypot(world.x - ax, world.y - ay) <= 26) {
              dispatchAction({ type: 'vent_move', ventId: linkId });
              return;
            }
          }
        }}
        className="block h-full w-full"
      />

      {/* Brief Crimson Kill Vignette Flash */}
      {showKillFlash && (
        <div className="pointer-events-none fixed inset-0 z-30 bg-[radial-gradient(circle_at_center,transparent_35%,rgba(225,29,72,0.58)_100%)] animate-pulse" />
      )}

      {/* === TOP SPACE-STATION HUD BAR === */}
      <div className="pointer-events-none absolute inset-x-3.5 top-3.5 z-20 flex items-start justify-between gap-2">
        {/* Top-Left: Ship Title Pill + Slim Segmented Total Task Bar + Collapsible Tasks */}
        <div className="pointer-events-auto flex w-[230px] sm:w-[258px] flex-col gap-1.5">
          {/* Brand & Ship ID Pill */}
          <div className="flex items-center gap-2 rounded-xl border border-slate-400/20 bg-[#0B1220]/94 px-3 py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-amber-400/70 bg-amber-500/15">
              <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-tr from-amber-500 to-yellow-200 shadow-[0_0_8px_rgba(245,158,11,0.8)]" />
            </span>
            <span className="font-display text-xs font-black tracking-[0.1em] text-white">
              AMONG SUN
            </span>
            <span className="text-slate-600">•</span>
            <span className="font-mono text-[10px] font-bold tracking-wider text-slate-400">
              SKELD-01
            </span>
          </div>

          {/* Slim Segmented Total Task Progress Card */}
          <HudTaskProgressCard commsSabotaged={view.commsSabotaged} taskPct={taskPct} />

          {/* Collapsible Tasks Card */}
          {!view.isSpectator && view.myTasks.length > 0 && (
            <HudTaskListPanel
              commsSabotaged={view.commsSabotaged}
              myTeam={view.myTeam}
              myTasks={view.myTasks}
              myDoneTasks={myDoneTasks}
              tasksCollapsed={tasksCollapsed}
              sabotageTaskLine={sabotageTaskLine}
              onToggleCollapse={handleToggleTasksCollapsed}
            />
          )}
        </div>

        {/* Top-Center: Slim Match Telemetry Pill (Switches to Red Sabotage Alarm on Crisis) */}
        <HudTelemetryPill
          sabotageHeadline={sabotageHeadline}
          elapsedMins={elapsedMins}
          elapsedSecs={elapsedSecs}
          aliveCount={aliveCount}
          currentRoomName={currentRoomName}
          roleToast={roleToast}
          taskDoneBanner={taskDoneBanner}
        />

        {/* Top-Right: Single Compact Tool Row (Ping + Map + Audio + Exit) */}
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
            title="Gemi Haritası [TAB]"
            onClick={() => setShowMinimap((v) => !v)}
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-400/20 bg-[#0B1220]/94 text-slate-200 transition hover:border-cyan-400/60 hover:text-cyan-200 cursor-pointer"
          >
            <MapIcon className="h-4 w-4" />
            <span className="pointer-events-none absolute -bottom-1 -right-1 rounded bg-slate-800 px-1 py-[1px] font-mono text-[7px] font-black text-slate-300 border border-slate-600/80">
              TAB
            </span>
          </button>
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
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-400/20 bg-[#0B1220]/94 text-slate-200 transition hover:border-cyan-400/60 cursor-pointer"
          >
            {ambienceOn ? (
              <Volume2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-400" />
            )}
          </button>
          <button
            type="button"
            title="Maçtan Çık"
            onClick={handleExitMatch}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-400/20 bg-[#0B1220]/94 text-slate-300 transition hover:border-rose-500/60 hover:bg-rose-950/60 hover:text-rose-200 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Mobile Sabotage/Toast Pill fallback on small widths */}
      {sabotageHeadline && (
        <div className="pointer-events-none fixed inset-x-4 top-16 z-20 flex justify-center md:hidden">
          <div className="rounded-xl border border-rose-500/65 bg-[#1b0910]/92 px-3 py-1 font-mono text-[11px] font-black text-rose-100 animate-pulse tabular-nums">
            {sabotageHeadline}
          </div>
        </div>
      )}

      {/* === BOTTOM-LEFT: CLEAN ROLE BADGE ONLY (No Live Walking Chat) === */}
      <div className="pointer-events-none absolute bottom-4 left-4 z-20 flex flex-col items-start gap-1.5">
        {view.myDisguiseEndsAt && view.myDisguiseName && (
          <div className="rounded-lg border border-fuchsia-400/50 bg-[#1a0b24]/94 px-2.5 py-1 font-mono text-[10px] font-black text-fuchsia-200 tabular-nums">
            🎭 {view.myDisguiseName} ({COLOR_BY_ID[view.myDisguiseColorId ?? '']?.name ?? ''}) •{' '}
            {Math.max(0, Math.ceil(view.myDisguiseEndsAt - view.simTime))}s
          </div>
        )}
        <div
          className="flex items-center gap-2 rounded-xl border bg-[#0B1220]/94 px-3.5 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
          style={{
            borderColor: view.isSpectator ? 'rgba(148,163,184,0.35)' : `${roleMeta.color}66`,
          }}
        >
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{
              backgroundColor: view.isSpectator ? '#94a3b8' : roleMeta.color,
              boxShadow: `0 0 10px ${view.isSpectator ? '#94a3b8' : roleMeta.color}`,
            }}
          />
          <span
            className="font-mono text-xs font-black uppercase tracking-[0.14em]"
            style={{ color: view.isSpectator ? '#cbd5e1' : roleMeta.color }}
          >
            {view.isSpectator ? 'SEYİRCİ' : roleMeta.name}
          </span>
          {me && !me.alive && (
            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-black text-cyan-300">
              HAYALET
            </span>
          )}
        </div>
      </div>

      {/* Vent Travel Quick Buttons when inside a Vent */}
      {curVent && (
        <div className="absolute bottom-24 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-cyan-400/45 bg-[#0B1220]/96 px-4 py-2 text-xs font-bold shadow-2xl">
          <span className="font-mono text-[11px] font-black text-cyan-300">HAVALANDIRMA:</span>
          {curVent.links.map((linkId, idx) => {
            const dest = VENT_BY_ID[linkId];
            if (!dest) return null;
            const rName = dest.label ?? (ROOMS.find((r) => r.id === dest.roomId)?.name ?? linkId);
            return (
              <button
                key={linkId}
                type="button"
                onClick={() => dispatchAction({ type: 'vent_move', ventId: linkId })}
                className="rounded-lg bg-cyan-400 px-3 py-1 font-mono text-xs font-black text-[#04121b] hover:bg-cyan-300 cursor-pointer"
              >
                [{idx + 1}] {rName}
              </button>
            );
          })}
          {view.myRole === 'engineer' && (
            <span className="font-mono text-amber-300 tabular-nums">
              {Math.ceil(view.myVentStayTimer)}s
            </span>
          )}
        </div>
      )}

      {/* === BOTTOM-RIGHT CIRCULAR ERGONOMIC TACTICAL ACTION BUTTONS === */}
      {view.phase === 'playing' && !view.isSpectator && (
        <div className="absolute bottom-4 right-4 z-20 flex max-w-[290px] sm:max-w-[350px] flex-wrap-reverse items-end justify-end gap-x-3.5 gap-y-2.5">
          {view.myRole === 'guardian_angel' && me && !me.alive && (
            <TacticalActionButton
              size="lg"
              label="KALKAN"
              keyBadge="C"
              icon={ICON_SHIELD}
              disabled={!interactables.nearProtectTarget || view.myProtectCooldown > 0}
              cooldownLeft={view.myProtectCooldown > 0 ? Math.round(view.myProtectCooldown * 10) / 10 : 0}
              cooldownMax={32}
              tone="cyan"
              onClick={handleGuardianProtect}
            />
          )}

          {view.myRole === 'sheriff' && me?.alive && (
            <TacticalActionButton
              size="lg"
              label="VUR"
              keyBadge="F"
              icon={ICON_CROSSHAIR}
              disabled={!interactables.nearSheriffTarget || view.mySheriffCooldown > 0}
              cooldownLeft={view.mySheriffCooldown > 0 ? Math.round(view.mySheriffCooldown * 10) / 10 : 0}
              cooldownMax={view.settings.sheriffCooldownSec ?? 24}
              tone="amber"
              onClick={handleSheriffShoot}
            />
          )}

          {view.myRole === 'scientist' && me?.alive && (
            <TacticalActionButton
              label="VİTALS"
              keyBadge="C"
              icon={ICON_ACTIVITY}
              tone="cyan"
              onClick={handleOpenVitals}
            />
          )}

          {view.myRole === 'shapeshifter' && me?.alive && (
            <TacticalActionButton
              label="KILIK"
              keyBadge="X"
              subLabel={
                view.myDisguiseEndsAt
                  ? `KILIK ${Math.ceil(view.myDisguiseEndsAt - view.simTime)}s`
                  : undefined
              }
              icon={ICON_SPARKLES}
              disabled={view.myShapeshiftCooldown > 0 && !view.myDisguiseEndsAt}
              cooldownLeft={
                view.myDisguiseEndsAt
                  ? 0
                  : view.myShapeshiftCooldown > 0
                    ? Math.round(view.myShapeshiftCooldown * 10) / 10
                    : 0
              }
              cooldownMax={25}
              tone="fuchsia"
              onClick={handleOpenShapeshift}
            />
          )}

          {view.myTeam === 'impostor' && (
            <TacticalActionButton
              label="SABOTAJ"
              keyBadge="F"
              icon={ICON_SABOTAGE}
              cooldownLeft={view.sabotageCooldownLeft > 0 ? Math.round(view.sabotageCooldownLeft * 10) / 10 : 0}
              cooldownMax={22}
              tone="amber"
              onClick={handleOpenSabotage}
            />
          )}

          {(view.myTeam === 'impostor' || view.myRole === 'engineer') && me?.alive && (
            <TacticalActionButton
              label={me.inVentId ? 'ÇIK' : 'HAVALANDIR'}
              keyBadge="V"
              icon={ICON_WIND}
              disabled={
                !me.inVentId &&
                (!interactables.nearVent ||
                  (view.myRole === 'engineer' && view.myVentCooldown > 0))
              }
              cooldownLeft={
                view.myRole === 'engineer' && view.myVentCooldown > 0
                  ? Math.round(view.myVentCooldown * 10) / 10
                  : 0
              }
              cooldownMax={18}
              tone="cyan"
              onClick={handleVentToggle}
            />
          )}

          {view.myTeam === 'impostor' && me?.alive && (
            <TacticalActionButton
              size="lg"
              label="ÖLDÜR"
              keyBadge="Q"
              icon={ICON_SKULL}
              disabled={!interactables.nearKillTarget || view.myKillCooldown > 0}
              cooldownLeft={view.myKillCooldown > 0 ? Math.round(view.myKillCooldown * 10) / 10 : 0}
              cooldownMax={view.settings.killCooldownSec}
              tone="rose"
              onClick={handleKillTarget}
            />
          )}

          <TacticalActionButton
            label="HARİTA"
            keyBadge="TAB"
            icon={ICON_MAP}
            tone="amber"
            onClick={handleToggleMinimap}
          />

          {me?.alive && (
            <TacticalActionButton
              size="lg"
              label="BİLDİR"
              keyBadge="R"
              icon={ICON_MEGAPHONE}
              disabled={!interactables.nearBody}
              tone="rose"
              onClick={handleReportBody}
            />
          )}

          <TacticalActionButton
            size="lg"
            label={useShortLabel}
            keyBadge="E"
            icon={interactables.nearSecurity ? ICON_CAMERA : ICON_WRENCH}
            disabled={!canUseAnything}
            tone="emerald"
            onClick={handleUseAction}
          />
        </div>
      )}

      {/* === FULL-SHIP HOLOGRAPHIC MINIMAP OVERLAY ([TAB]) === */}
      {showMinimap && (
        <div
          onClick={() => setShowMinimap(false)}
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#02060d]/82 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl border border-slate-400/20 bg-[#0B1220] p-4 shadow-2xl"
          >
            <div className="mb-2.5 flex items-center justify-between border-b border-slate-400/15 pb-2.5 font-mono text-xs font-bold text-cyan-300">
              <span>TAKTİK GEMİ HARİTASI • Sarı: Görevler • Yeşil: Konumun</span>
              <button
                type="button"
                onClick={() => setShowMinimap(false)}
                className="rounded-lg border border-slate-400/20 bg-[#111A2E] px-2.5 py-1 text-slate-200 hover:border-cyan-400/50 hover:text-white cursor-pointer"
              >
                Kapat [TAB]
              </button>
            </div>
            <svg
              viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
              className="h-auto w-full rounded-xl border border-slate-400/10 bg-[#060b14]"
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
                  <polygon
                    points={r.polygon.map((p) => `${p.x},${p.y}`).join(' ')}
                    fill="#0f2336"
                    stroke="#2a577f"
                    strokeWidth={8}
                    strokeLinejoin="round"
                  />
                  <text
                    x={r.rect.x + r.rect.w / 2}
                    y={r.rect.y + r.rect.h / 2 + 12}
                    textAnchor="middle"
                    fill="#e0f2fe"
                    fontSize={34}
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

      {/* === DRAMATIC 2-STAGE FULL-SCREEN ROLE REVEAL (ŞŞŞT! -> SQUAD LINEUP WITH SKINS & PETS) === */}
      {view.phase === 'role_reveal' && (
        <ShhhRoleRevealOverlay
          isShhhStage={isShhhStage}
          myTeam={view.myTeam}
          myRole={view.myRole}
          myColorId={me?.colorId ?? save.colorId}
          myHatId={me?.hatId ?? save.hatId}
          mySkinId={me?.skinId ?? save.skinId}
          roleName={roleMeta.name}
          roleDesc={roleMeta.desc}
          roleColor={roleMeta.color}
          impostorCount={view.settings.impostorCount}
          squad={(view.myTeam === 'impostor'
            ? view.actors.filter(
                (a) => a.knownRole === 'impostor' || a.knownRole === 'shapeshifter',
              )
            : view.myTeam === 'neutral'
              ? view.actors.filter((a) => a.id === view.myId)
              : view.actors.slice(0, 8)
          ).map((m) => ({
            id: m.id,
            name: m.name,
            colorId: m.colorId,
            hatId: m.hatId,
            skinId: m.skinId,
            petId: m.petId,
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
          playerColorId={me?.colorId ?? save.colorId}
          playerName={me?.name ?? save.playerName}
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

      {/* === FULL-SCREEN GAME OVER VICTORY / DEFEAT PODIUM === */}
      {view.phase === 'game_over' && view.gameOver && (
        <VictoryPodiumOverlay
          view={view}
          newlyUnlocked={newlyUnlocked}
          isMpMatch={isMpMatch}
          rematchVotesCount={mpRoom?.rematchVotes.length ?? 0}
          connectedPlayersCount={Math.max(
            1,
            mpRoom?.players.filter((p) => p.connected).length ?? 1,
          )}
          hasVotedRematch={Boolean(mpRoom?.rematchVotes.includes(mpPlayerId))}
          onPlayAgainSolo={() => startSoloMatch(lastSoloSettingsRef.current ?? view.settings)}
          onVoteRematch={() => mpClientRef.current?.voteRematch()}
          onReturnLobby={handleExitMatch}
        />
      )}
    </div>
  );
};
