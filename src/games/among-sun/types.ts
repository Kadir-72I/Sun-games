export type AmongRole =
  | 'crewmate'
  | 'impostor'
  | 'engineer'
  | 'scientist'
  | 'shapeshifter'
  | 'sheriff'
  | 'jester'
  | 'guardian_angel';

export type AmongTeam = 'crew' | 'impostor' | 'neutral';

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

export type SabotageKind = 'lights' | 'reactor' | 'o2' | 'comms';

export type RoomId =
  | 'cafeteria'
  | 'weapons'
  | 'o2'
  | 'navigation'
  | 'shields'
  | 'communications'
  | 'storage'
  | 'admin'
  | 'electrical'
  | 'lower_engine'
  | 'reactor'
  | 'security'
  | 'upper_engine'
  | 'medbay';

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

export interface AmongSkinSpec {
  id: string;
  name: string;
  desc: string;
}

export interface AmongPetSpec {
  id: string;
  name: string;
  desc: string;
}

export interface AmongMatchSettings {
  maxPlayers: number;
  impostorCount: 1 | 2;
  tasksPerPlayer: number;
  botTaskSpeed: BotTaskSpeed;
  botDifficulty: BotDifficulty;
  killCooldownSec: number;
  sheriffCooldownSec: number;
  playerSpeed: number;
  discussionSec: number;
  votingSec: number;
  enableEngineer: boolean;
  enableScientist: boolean;
  enableShapeshifter: boolean;
  enableSheriff: boolean;
  enableJester: boolean;
  enableGuardianAngel: boolean;
  visualTasksEnabled: boolean;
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
  skinId: string;
  petId: string;
  expiresAt: number;
}

export interface AmongActor {
  id: string;
  name: string;
  colorId: string;
  hatId: string;
  skinId: string;
  petId: string;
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
  sheriffCooldown: number;
  protectCooldown: number;
  protectedUntil: number;
  protectedById?: string | null;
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
  skinId?: string;
  petId?: string;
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
    | 'door_slam'
    | 'shield_cast'
    | 'shield_break'
    | 'sheriff_shot';
  x: number;
  y: number;
  colorId: string;
  at: number;
}

export type AmongNetEventKind =
  | 'task_done'
  | 'sabotage_start'
  | 'sabotage_fixed'
  | 'vent_enter'
  | 'vent_exit'
  | 'door_close'
  | 'kill_confirmed'
  | 'shield_cast'
  | 'shield_block'
  | 'sheriff_shot'
  | 'sheriff_misfire'
  | 'shapeshift'
  | 'chat_pop'
  | 'vote_cast'
  | 'vote_reveal_tick'
  | 'meeting_called'
  | 'ejection_start'
  | 'guardian_awakened'
  | 'game_over';

export interface AmongNetEvent {
  id: number;
  at: number;
  kind: AmongNetEventKind;
  x?: number;
  y?: number;
  actorId?: string;
  targetId?: string;
  meta?: string;
}

export interface ActiveSabotage {
  kind: SabotageKind;
  startedAt: number;
  deadlineAt: number | null; // null for lights & comms
  fixedPanels: string[]; // panel IDs fixed (o2 needs 2, lights/comms need 1)
  lightSwitches: boolean[]; // 5 switches for electrical lights
  holdingReactorPanels?: Record<string, string[]>; // panelId -> active holding actor IDs
  reactorBothHeldSec?: number; // simultaneous hold progress (0..0.6s)
  commsTargetFreq?: number; // 0..100 radio target frequency for Comms sabotage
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
  callerHatId?: string;
  callerSkinId?: string;
  victimName?: string;
  victimColorId?: string;
  victimSkinId?: string;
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
  ejectedSkinId?: string | null;
  ejectedPetId?: string | null;
  wasImpostor: boolean;
  wasJester?: boolean;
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
  killerSkinId?: string;
  victimId: string;
  victimName: string;
  victimColorId: string;
  victimHatId: string;
  victimSkinId?: string;
  animation: KillAnimationKind;
  at: number;
}

export interface GameOverState {
  winner: AmongTeam;
  reason: string;
  impostorIds: string[];
  jesterWinnerId?: string | null;
}

export interface PublicActorView {
  id: string;
  name: string;
  colorId: string;
  hatId: string;
  skinId: string;
  petId: string;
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
  /** Visible ONLY to ghosts, spectators, or Guardian Angel */
  isProtected?: boolean;
  /** Revealed only for self, fellow impostors (if viewer is impostor), ghosts, or game_over */
  knownRole?: AmongRole;
  /** Disguised appearance seen by other players */
  displayName: string;
  displayColorId: string;
  displayHatId: string;
  displaySkinId: string;
  displayPetId: string;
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
  mySheriffCooldown: number;
  myProtectCooldown: number;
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
  commsSabotaged: boolean;
  totalTasksCompleted: number;
  totalTasksCount: number;
  actors: PublicActorView[];
  bodies: DeadBody[];
  evidences: ShapeshiftEvidence[];
  worldEffects: WorldVisualEffect[];
  events: AmongNetEvent[];
  sabotage: ActiveSabotage | null;
  lockedDoors: LockedDoor[];
  meeting: MeetingState | null;
  ejection: EjectionState | null;
  killEvent: KillBannerEvent | null;
  gameOver: GameOverState | null;
  settings: AmongMatchSettings;
  camerasActiveCount: number;
}

/** Compact serializable host failover snapshot stored strictly in server RAM (never broadcast to guests!) */
export interface AmongSimulationCheckpoint {
  v: 1;
  simTime: number;
  phase: AmongPhase;
  phaseEndsAt: number;
  settings: AmongMatchSettings;
  actors: AmongActor[];
  bodies: DeadBody[];
  evidences: ShapeshiftEvidence[];
  sabotage: ActiveSabotage | null;
  lockedDoors: LockedDoor[];
  meeting: MeetingState | null;
  ejection: EjectionState | null;
  gameOver: GameOverState | null;
  emergencyCooldownUntil: number;
  sabotageCooldownUntil: number;
  doorCooldownUntil: Partial<Record<RoomId, number>>;
  guardianAssigned: boolean;
  botTakeoverIds: string[];
  nextEventId: number;
  receivedVotesByActor: [string, number][];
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
  | { type: 'sheriff_shoot'; targetId: string }
  | { type: 'guardian_protect'; targetId: string }
  | { type: 'vent_toggle' }
  | { type: 'vent_move'; ventId: string }
  | { type: 'sabotage'; kind: SabotageKind }
  | { type: 'lock_door'; roomId: RoomId }
  | { type: 'fix_sabotage_panel'; panelId: string }
  | { type: 'hold_reactor_panel'; panelId: string; holding: boolean }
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

export interface DropshipPose {
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  moving: boolean;
  inLaptop: boolean;
}

export interface AmongRoomMember {
  id: string;
  name: string;
  colorId: string;
  hatId: string;
  skinId?: string;
  petId?: string;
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
  skinId: string;
  petId: string;
  playTimeSeconds: number;
  matchesPlayed: number;
  crewWins: number;
  impostorWins: number;
  jesterWins: number;
  tasksCompleted: number;
  impostorKills: number;
  sheriffKills: number;
  guardianSaves: number;
  correctEjects: number;
  sabotagesFixed: number;
  unlockedAchievements: string[];
  lastPlayedAt?: string;
}
