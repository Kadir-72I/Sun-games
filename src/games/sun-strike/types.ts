export type TeamId = 'ct' | 't';

export type StrikeMode = 'competitive' | 'wingman' | 'deathmatch';

export type BotDifficulty = 'easy' | 'medium' | 'hard';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type RoundPhase = 'freeze' | 'live' | 'bomb_planted' | 'round_end' | 'halftime' | 'match_end';

export type WeaponId =
  | 'knife'
  | 'glock18'
  | 'usps'
  | 'deagle'
  | 'mp9'
  | 'mac10'
  | 'ak47'
  | 'm4a1s'
  | 'awp'
  | 'nova';

export type GrenadeId = 'he' | 'flash' | 'smoke' | 'molotov';

export type EquippedSlot = 'primary' | 'secondary' | 'knife' | 'grenade' | 'c4';

export type WeaponCategory = 'knife' | 'pistol' | 'smg' | 'rifle' | 'sniper' | 'shotgun';

export type HitZone = 'head' | 'chest' | 'stomach' | 'limb';

export type SkinId =
  | 'default'
  | 'fade'
  | 'redline'
  | 'asiimov'
  | 'sun_lore'
  | 'gold_arabesque'
  | 'hyper_beast'
  | 'vulcan'
  | 'printstream'
  | 'doppler_sapphire'
  | 'doppler_ruby';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RoundHistoryEntry {
  round: number;
  winner: TeamId;
  winType: 'elim' | 'bomb' | 'defuse' | 'time';
  mvpName?: string;
}

export interface DeathImpulseMeta {
  x: number;
  y: number;
  z: number;
  hitZone: HitZone;
  weapon: WeaponId | GrenadeId | 'c4';
  killerId: string;
  killerName: string;
  killerTeam: TeamId;
  killerDmg: number;
  killerHits: number;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  category: WeaponCategory;
  slot: 'primary' | 'secondary' | 'knife';
  teamOnly?: TeamId;
  price: number;
  killReward: number;
  baseDamage: number;
  armorPen: number; // 0..1
  rpm: number;
  automatic: boolean;
  magSize: number;
  reserveMax: number;
  reloadSec: number;
  moveSpeed: number; // m/s (CS2 250u ≈ 5.4 m/s)
  rangeFalloff: number; // per 15m
  pellets: number;
  baseSpread: number; // radians
  moveSpread: number;
  crouchFactor: number;
  hasScope?: boolean;
  suppressed?: boolean;
  modelFile: string;
  recoilPattern: ReadonlyArray<readonly [number, number]>; // [pitchUpDeg, yawDeg]
}

export interface CrosshairSettings {
  color: string;
  size: number; // 3..14 px
  thickness: number; // 1..4 px
  gap: number; // 0..10 px
  dot: boolean;
  outline: boolean;
  dynamic: boolean;
  followRecoil: boolean;
}

export interface StrikeUserSettings {
  sensitivity: number; // 0.3..3.5
  zoomSensitivity: number; // 0.4..1.6
  fov: number; // 70..100
  quality: GraphicsQuality;
  volume: number; // 0..1
  crosshair: CrosshairSettings;
}

export interface StrikePlayer {
  id: string;
  name: string;
  team: TeamId;
  isBot: boolean;
  isLocal?: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  armor: number;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  hasC4: boolean;
  alive: boolean;
  crouching: boolean;
  walking: boolean;
  grounded: boolean;
  money: number;
  kills: number;
  deaths: number;
  assists: number;
  damageDealt: number;
  mvps: number;
  primary: WeaponId | null;
  secondary: WeaponId | null;
  activeSlot: EquippedSlot;
  activeGrenade: GrenadeId;
  grenades: Record<GrenadeId, number>;
  ammoInMag: Partial<Record<WeaponId, number>>;
  ammoReserve: Partial<Record<WeaponId, number>>;
  reloadingUntil: number;
  nextFireAt: number;
  sprayIndex: number;
  lastShotAt: number;
  switchedAt: number;
  lastSlot: EquippedSlot;
  aimPunchPitch: number;
  aimPunchYaw: number;
  scopeLevel: 0 | 1 | 2;
  burstMode: boolean;
  silencerAttached: boolean;
  silencerToggleUntil: number;
  lastAltActionAt: number;
  roundKills: number;
  inspectUntil: number;
  flashBlindUntil: number;
  flashStrength: number; // 0..1
  flashedById?: string;
  flashedByAt?: number;
  spawnProtectUntil: number;
  plantingProgress: number; // 0..1
  defusingProgress: number; // 0..1
  deathAt: number;
  respawnAt: number;
  deathImpulse?: DeathImpulseMeta;
  equippedSkins: Partial<Record<WeaponId, SkinId>>;
  lastAnim: 'Idle' | 'Run' | 'CrouchIdle' | 'CrouchWalk' | 'Shoot' | 'Reload' | 'Death';
  lastHitAt: number;
  /** Used in buy phase to allow selling back same-round purchases */
  roundPurchases: Array<{ kind: 'weapon' | 'armor' | 'helmet' | 'kit' | 'grenade'; id: string; price: number }>;
}

export interface DroppedWeapon {
  id: string;
  weaponId: WeaponId | 'c4';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  settled: boolean;
  ammoInMag: number;
  ammoReserve: number;
  skinId?: SkinId;
}

export interface ThrownGrenade {
  id: string;
  kind: GrenadeId;
  ownerId: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  detonateAt: number;
  bounces: number;
}

export interface ActiveSmoke {
  id: string;
  x: number;
  y: number;
  z: number;
  createdAt: number;
  expiresAt: number;
  radius: number;
}

export interface ActiveFire {
  id: string;
  ownerId: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  createdAt: number;
  expiresAt: number;
  radius: number;
}

export interface PlantedC4 {
  site: 'A' | 'B';
  x: number;
  y: number;
  z: number;
  plantedAt: number;
  explodeAt: number;
  planterId: string;
  defuserId: string | null;
  defuseStartedAt: number;
  defuseDuration: number;
}

export interface KillFeedEntry {
  id: number;
  ts: number;
  killerId: string;
  killerName: string;
  killerTeam: TeamId;
  assisterName?: string;
  assisterTeam?: TeamId;
  flashAssist?: boolean;
  victimId: string;
  victimName: string;
  victimTeam: TeamId;
  weapon: WeaponId | GrenadeId | 'c4';
  headshot: boolean;
  wallbang: boolean;
  throughSmoke: boolean;
  blindKill: boolean;
}

export interface StrikeVfxEvent {
  id: number;
  kind:
    | 'shot'
    | 'hit'
    | 'kill'
    | 'reload'
    | 'silencer_toggle'
    | 'burst_toggle'
    | 'knife_stab'
    | 'bomb_plant'
    | 'bomb_defuse'
    | 'explosion'
    | 'flash_pop'
    | 'smoke_bloom'
    | 'molotov_break'
    | 'c4_explode'
    | 'footstep'
    | 'radio';
  x: number;
  y: number;
  z: number;
  tx?: number;
  ty?: number;
  tz?: number;
  actorId?: string;
  weaponId?: WeaponId;
  suppressed?: boolean;
  hitZone?: HitZone;
  headshot?: boolean;
  wallbang?: boolean;
  killStreak?: number;
  surface?: 'stone' | 'wood' | 'metal' | 'flesh';
  text?: string;
}

export interface StrikeMatchConfig {
  mode: StrikeMode;
  maxRounds: number; // e.g., 12 (MR6 -> first to 7) or 24 (MR12 -> first to 13) or 16 (MR8 -> first to 9)
  botCount: number; // total target players per match (e.g. 10 for 5v5, 4 for 2v2, 0 for no bots)
  botDifficulty: BotDifficulty;
  playerTeam: TeamId;
  isMultiplayer: boolean;
  isHost: boolean;
  localPlayerId: string;
  localPlayerName: string;
}

export interface StrikeGameState {
  simTime: number;
  mode: StrikeMode;
  phase: RoundPhase;
  phaseEndsAt: number;
  roundNumber: number;
  maxRounds: number;
  overtime: boolean;
  ctScore: number;
  tScore: number;
  ctLossStreak: number;
  tLossStreak: number;
  roundWinner: TeamId | null;
  roundEndReason: string;
  roundMvp: { playerId: string; playerName: string; team: TeamId; reason: string } | null;
  roundHistory: RoundHistoryEntry[];
  matchWinner: TeamId | 'draw' | null;
  players: StrikePlayer[];
  droppedWeapons: DroppedWeapon[];
  grenades: ThrownGrenade[];
  smokes: ActiveSmoke[];
  fires: ActiveFire[];
  c4: PlantedC4 | null;
  killFeed: KillFeedEntry[];
  events: StrikeVfxEvent[];
  radioBanner: { text: string; from: string; until: number } | null;
}

export interface StrikePlayerInput {
  forward: number; // -1..1
  right: number; // -1..1
  yaw: number;
  pitch: number;
  jump: boolean;
  crouch: boolean;
  walk: boolean;
  fire: boolean;
  altFire: boolean;
  reload: boolean;
  use: boolean;
  drop: boolean;
  inspect: boolean;
  quickSwitch?: boolean;
  selectSlot?: EquippedSlot;
  selectGrenade?: GrenadeId;
  buyItem?: { kind: 'weapon' | 'armor' | 'helmet' | 'kit' | 'grenade' | 'refund'; id: string };
  radioCode?: string;
}

export interface StrikeSaveData {
  version: 1;
  playTimeSeconds: number;
  premierElo: number;
  matchesPlayed: number;
  matchesWon: number;
  kills: number;
  deaths: number;
  headshots: number;
  bombsPlanted: number;
  bombsDefused: number;
  wallbangKills: number;
  credits: number;
  unlockedSkins: Record<string, SkinId[]>;
  equippedSkins: Partial<Record<WeaponId, SkinId>>;
  settings: StrikeUserSettings;
  unlockedAchievements: string[];
  lastPlayedAt?: string;
}

export interface StrikeRoomMember {
  id: string;
  name: string;
  team: TeamId;
  ready: boolean;
  connected: boolean;
}

export interface StrikeRoomSettings {
  mode: StrikeMode;
  maxRounds: number;
  fillBots: boolean;
  botDifficulty: BotDifficulty;
  maxPlayers: number;
}

export interface StrikeRoomState {
  code: string;
  hostId: string;
  hasPassword: boolean;
  inGame: boolean;
  settings: StrikeRoomSettings;
  players: StrikeRoomMember[];
  spectatorCount: number;
  rematchVotes: string[];
}

export interface StrikeRoomListing {
  code: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  inGame: boolean;
  hasPassword: boolean;
  label: string;
}
