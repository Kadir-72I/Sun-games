export type AmongRole = 'crewmate' | 'impostor' | 'engineer' | 'scientist' | 'shapeshifter';

export type AmongTeam = 'crew' | 'impostor';

export type BotTaskSpeed = 'slow' | 'balanced' | 'fast';
export type BotDifficulty = 'standard' | 'detective';
export type BotPersonality = 'detective' | 'anxious' | 'calm' | 'aggressive' | 'observer';
export type KillAnimationKind = 'knife' | 'tongue' | 'gun' | 'neck_snap';

export type AmongPhase =
  | 'role_reveal'
  | 'playing'
  | 'meeting'
  | 'ejecting'
  | 'game_over';

export type TaskKind =
  | 'fix_wiring'
  | 'swipe_card'
  | 'start_reactor'
  | 'clear_asteroids'
  | 'download_data'
  | 'medbay_scan'
  | 'empty_chute'
  | 'prime_shields'
  | 'unlock_manifolds'
  | 'calibrate_distributor'
  | 'stabilize_steering'
  | 'align_engine_output';

export type SabotageKind = 'lights' | 'reactor' | 'o2';

export type RoomId =
  | 'cafeteria'
  | 'reactor'
  | 'upper_engine'
  | 'lower_engine'
  | 'security'
  | 'medbay'
  | 'electrical'
  | 'storage'
  | 'admin'
  | 'weapons_o2'
  | 'navigation';

export interface AmongColorSpec {
  id: string;
  name: string;
  body: string;
  shade: string;
  visor: string;
}

export interface AmongHatSpec {
  id: string;
  name: string;
}

export interface AmongMatchSettings {
  maxPlayers: number;
  impostorCount: 1 | 2;
  tasksPerPlayer: number;
  botTaskSpeed: BotTaskSpeed;
  botDifficulty: BotDifficulty;
  killCooldownSec: number;
  playerSpeed: number;
  discussionSec: number;
  votingSec: number;
  enableEngineer: boolean;
  enableScientist: boolean;
  enableShapeshifter: boolean;
  confirmEjects: boolean;
}

export interface TaskInstance {
  id: string;
  kind: TaskKind;
  title: string;
  roomId: RoomId;
  x: number;
  y: number;
  completed: boolean;
  visual?: boolean;
}

export interface PlayerDisguise {
  targetId: string;
  name: string;
  colorId: string;
  hatId: string;
  expiresAt: number;
}

export interface AmongActor {
  id: string;
  name: string;
  colorId: string;
  hatId: string;
  isBot: boolean;
  role: AmongRole;
  team: AmongTeam;
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  walkPhase: number;
  inVentId: string | null;
  ventCooldown: number;
  ventStayTimer: number;
  ventAnimAt?: number;
  ventAnimDir?: 'in' | 'out';
  ventAnimVentId?: string;
  killCooldown: number;
  shapeshiftCooldown: number;
  disguise: PlayerDisguise | null;
  medbayScanningUntil: number;
  workingTaskUntil: number;
  watchingCameras: boolean;
  emergencyCallsLeft: number;
  tasks: TaskInstance[];
  diedAt?: number;
  disconnected?: boolean;
}

export interface DeadBody {
  id: string;
  victimId: string;
  victimName: string;
  colorId: string;
  hatId: string;
  roomId: RoomId;
  x: number;
  y: number;
  createdAt: number;
}

export interface ShapeshiftEvidence {
  id: string;
  colorId: string;
  x: number;
  y: number;
  expiresAt: number;
}

export interface WorldVisualEffect {
  id: number;
  kind:
    | 'kill_slash'
    | 'vent_poof'
    | 'shapeshift_egg'
    | 'task_spark'
    | 'weapons_laser'
    | 'shields_glow'
    | 'trash_eject'
    | 'door_slam';
  x: number;
  y: number;
  colorId: string;
  at: number;
}

export interface ActiveSabotage {
  kind: SabotageKind;
  startedAt: number;
  deadlineAt: number | null; // null for lights
  fixedPanels: string[]; // panel IDs fixed (reactor needs 2, o2 needs 2, lights needs 1)
  lightSwitches: boolean[]; // 5 switches for electrical lights
}

export interface LockedDoor {
  doorId: string;
  roomId: RoomId;
  x: number;
  y: number;
  w: number;
  h: number;
  unlockAt: number;
  lockedAt?: number;
}

export interface MeetingChatMessage {
  id: string;
  fromId: string;
  fromName: string;
  colorId: string;
  text: string;
  isGhost: boolean;
  ts: number;
}

export interface MeetingState {
  reason: 'emergency' | 'body';
  callerId: string;
  callerName: string;
  callerColorId: string;
  victimName?: string;
  victimColorId?: string;
  bodyRoomName?: string;
  startedAt: number;
  discussionEndsAt: number;
  votingEndsAt: number;
  votes: Record<string, string>; // voterId -> targetId | 'skip'
  chat: MeetingChatMessage[];
  typingActors: { id: string; name: string; colorId: string }[];
  voteRevealStartedAt: number | null;
  voteRevealEndsAt: number | null;
  resolved: boolean;
  resultText?: string;
}

export interface EjectionState {
  ejectedId: string | null;
  ejectedName: string | null;
  ejectedColorId: string | null;
  ejectedHatId: string | null;
  wasImpostor: boolean;
  confirmEjects: boolean;
  remainingImpostors: number;
  reasonText: string;
  endsAt: number;
}

export interface KillBannerEvent {
  id: number;
  killerId: string;
  killerName: string;
  killerColorId: string;
  killerHatId: string;
  victimId: string;
  victimName: string;
  victimColorId: string;
  victimHatId: string;
  animation: KillAnimationKind;
  at: number;
}

export interface GameOverState {
  winner: AmongTeam;
  reason: string;
  impostorIds: string[];
}

export interface PublicActorView {
  id: string;
  name: string;
  colorId: string;
  hatId: string;
  isBot: boolean;
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  walkPhase: number;
  inVentId: string | null;
  ventAnimAt?: number;
  ventAnimDir?: 'in' | 'out';
  ventAnimVentId?: string;
  medbayScanning: boolean;
  workingTask: boolean;
  watchingCameras: boolean;
  /** Revealed only for self, fellow impostors (if viewer is impostor), ghosts, or game_over */
  knownRole?: AmongRole;
  /** Disguised appearance seen by other players */
  displayName: string;
  displayColorId: string;
  displayHatId: string;
  isDisguised?: boolean;
  diedAt?: number;
}

export interface PublicAmongView {
  simTime: number;
  phase: AmongPhase;
  phaseEndsAt: number;
  myId: string;
  isSpectator: boolean;
  myRole: AmongRole;
  myTeam: AmongTeam;
  myTasks: TaskInstance[];
  myKillCooldown: number;
  myVentCooldown: number;
  myVentStayTimer: number;
  myShapeshiftCooldown: number;
  myDisguiseEndsAt: number | null;
  myDisguiseName?: string | null;
  myDisguiseColorId?: string | null;
  myEmergencyCallsLeft: number;
  emergencyCooldownLeft: number;
  sabotageCooldownLeft: number;
  doorCooldowns: Partial<Record<RoomId, number>>;
  totalTasksCompleted: number;
  totalTasksCount: number;
  actors: PublicActorView[];
  bodies: DeadBody[];
  evidences: ShapeshiftEvidence[];
  worldEffects: WorldVisualEffect[];
  sabotage: ActiveSabotage | null;
  lockedDoors: LockedDoor[];
  meeting: MeetingState | null;
  ejection: EjectionState | null;
  killEvent: KillBannerEvent | null;
  gameOver: GameOverState | null;
  settings: AmongMatchSettings;
  camerasActiveCount: number;
}

export type AmongClientAction =
  | { type: 'move'; vx: number; vy: number }
  | { type: 'complete_task'; taskId: string }
  | { type: 'start_medbay_scan' }
  | {
      type: 'trigger_visual_task';
      kind: 'medbay_scan' | 'clear_asteroids' | 'prime_shields' | 'empty_chute';
    }
  | { type: 'kill'; targetId: string }
  | { type: 'vent_toggle' }
  | { type: 'vent_move'; ventId: string }
  | { type: 'sabotage'; kind: SabotageKind }
  | { type: 'lock_door'; roomId: RoomId }
  | { type: 'fix_sabotage_panel'; panelId: string }
  | { type: 'toggle_light_switch'; index: number }
  | { type: 'report_body' }
  | { type: 'call_emergency' }
  | { type: 'shapeshift'; targetId: string | null }
  | { type: 'set_cameras'; active: boolean }
  | { type: 'meeting_chat'; text: string }
  | {
      type: 'meeting_quick_claim';
      claimKind: 'kill_saw' | 'accuse' | 'vent_saw' | 'vouch' | 'alibi';
      targetId?: string;
      roomId?: RoomId;
    }
  | { type: 'cast_vote'; targetId: string }; // playerId or 'skip'

export interface AmongRoomMember {
  id: string;
  name: string;
  colorId: string;
  hatId: string;
  ready: boolean;
  connected: boolean;
}

export interface AmongRoomState {
  code: string;
  hostId: string;
  hasPassword: boolean;
  settings: AmongMatchSettings;
  inGame: boolean;
  spectatorCount: number;
  rematchVotes: string[];
  players: AmongRoomMember[];
}

export interface AmongRoomListing {
  code: string;
  hostName: string;
  hostIp: string;
  port: number;
  playerCount: number;
  maxPlayers: number;
  inGame: boolean;
  label: string;
  isLocal: boolean;
  hasPassword?: boolean;
  spectatorCount?: number;
}

export interface AmongSaveData {
  playerName: string;
  colorId: string;
  hatId: string;
  playTimeSeconds: number;
  matchesPlayed: number;
  crewWins: number;
  impostorWins: number;
  tasksCompleted: number;
  impostorKills: number;
  correctEjects: number;
  sabotagesFixed: number;
  unlockedAchievements: string[];
  lastPlayedAt?: string;
}
