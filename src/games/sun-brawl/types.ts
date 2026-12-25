export type BrawlMode = 'showdown' | 'gem_grab' | 'brawl_ball' | 'knockout' | 'heist';
export type BrawlMapId =
  | 'wild_canyon'
  | 'crystal_mine'
  | 'super_stadium'
  | 'knockout_ruins'
  | 'heist_vault';
export type BrawlDifficulty = 'easy' | 'normal' | 'hard';

export type BrawlerId =
  | 'roxy'
  | 'revolt'
  | 'titan'
  | 'melody'
  | 'spark'
  | 'boomer'
  | 'snipa'
  | 'phantom';

export type BrawlerRarity =
  | 'starter'
  | 'rare'
  | 'super_rare'
  | 'epic'
  | 'mythic'
  | 'legendary';

export type StarrDropRarity = 'rare' | 'super_rare' | 'epic' | 'mythic' | 'legendary';

export interface BrawlerSpec {
  id: BrawlerId;
  name: string;
  title: string;
  role: string;
  rarity: BrawlerRarity;
  unlockCostGold: number;
  unlockTrophies: number;
  // Base Level 1 stats (scaled +10% per power level up to Lv 11!)
  baseHp: number;
  baseDamage: number;
  baseSuperDamage: number;
  speed: number; // world units / sec
  range: number; // world units
  reloadSec: number; // seconds per 1 ammo bar (max 3)
  attackType: 'shotgun' | 'stream' | 'melee' | 'wave' | 'bounce' | 'lob' | 'sniper' | 'poison_fan';
  attackSpreadDeg: number;
  superName: string;
  superDesc: string;
  gadgetName: string;
  gadgetDesc: string;
  starPowerName: string;
  starPowerDesc: string;
  hyperName: string;
  hyperDesc: string;
  // Stylized cartoon visual palette
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  hatStyle: 'bandana' | 'pompadour' | 'mask' | 'sombrero' | 'goggles' | 'helmet' | 'umbrella_hat' | 'hood';
}

export interface TrophyRoadMilestone {
  trophies: number;
  rewardType: 'gold' | 'starr_drop' | 'brawler';
  amount?: number;
  brawlerId?: BrawlerId;
  label: string;
}

export interface BrawlQuest {
  id: string;
  title: string;
  kind: 'wins' | 'kills' | 'damage' | 'matches';
  target: number;
  progress: number;
  rewardXp: number;
  rewardGold: number;
  claimed: boolean;
}

export interface BrawlSaveData {
  trophies: number;
  highestTrophies: number;
  gold: number;
  gems: number;
  pendingStarrDrops: number;
  passXp: number;
  passTier: number;
  claimedPassTiers: number[];
  quests: BrawlQuest[];
  brawlerLevels: Record<BrawlerId, number>; // 1..11
  brawlerTrophies: Record<BrawlerId, number>;
  unlockedBrawlers: BrawlerId[];
  unlockedStarPowers: BrawlerId[];
  claimedMilestones: number[];
  selectedBrawler: BrawlerId;
  selectedMode: BrawlMode;
  botDifficulty: BrawlDifficulty;
  matchesPlayed: number;
  matchesWon: number;
  totalKills: number;
  totalGoals: number;
  unlockedAchievements: string[];
  lastPlayedAt: number;
}

export type TileKind =
  | 'floor'
  | 'wall'
  | 'steel'
  | 'bush'
  | 'water'
  | 'gem_mine'
  | 'goal_blue'
  | 'goal_red'
  | 'jump_pad'
  | 'speed_tile';

export interface BrawlArenaMap {
  id: BrawlMapId;
  name: string;
  mode: BrawlMode;
  theme: 'canyon' | 'mine' | 'stadium';
  cols: number;
  rows: number;
  tileSize: number;
  tiles: TileKind[]; // length cols * rows
  spawnsBlue: { x: number; y: number }[];
  spawnsRed: { x: number; y: number }[];
  spawnsShowdown: { x: number; y: number }[];
  crateSpawns: { x: number; y: number }[];
  safeBlue?: { x: number; y: number };
  safeRed?: { x: number; y: number };
}

export type BrawlPinKind = 'happy' | 'thumbs' | 'angry' | 'fire';

export interface FighterMatchStat {
  id: string;
  name: string;
  brawlerId: BrawlerId;
  team: 'blue' | 'red' | 'ffa';
  isPlayer: boolean;
  kills: number;
  deaths: number;
  damageDealt: number;
  rank?: number;
  isMvp: boolean;
  highlightTag?: 'En çok alaşağı' | 'En çok hasar';
}

export interface FighterAfterimage {
  x: number;
  y: number;
  facing: number;
  jumpZ: number;
  alpha: number;
  color: string;
}

export interface FighterEntity {
  id: string;
  name: string;
  brawlerId: BrawlerId;
  team: 'blue' | 'red' | 'ffa';
  isPlayer: boolean;
  isHuman: boolean;
  powerLevel: number;
  hasStarPower: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  radius: number;
  hp: number;
  displayHp: number;
  maxHp: number;
  ammo: number; // 0..3
  superCharge: number; // 0..100
  hyperCharge: number; // 0..100
  hyperTimer: number; // 0..5.5s active hypercharge
  gadgetsLeft: number; // 0..3
  gadgetCooldown: number;
  alive: boolean;
  respawnTimer: number;
  respawnBeamTimer: number;
  outOfCombatSec: number;
  healTickAccum: number;
  hitFlashTimer: number;
  hitTilt: number;
  shieldTimer: number; // 50% dmg reduction
  slowTimer: number;
  poisonTimer: number;
  poisonDps: number;
  poisonAttackerId: string | null;
  burnTimer: number;
  burnDps: number;
  burnAttackerId: string | null;
  speedBoostTimer: number;
  // Jump / Leap state (Titan, Snipa, Phantom, Jump Pad)
  jumpZ: number;
  jumpTimer: number;
  jumpDuration: number;
  jumpStartX: number;
  jumpStartY: number;
  jumpEndX: number;
  jumpEndY: number;
  jumpKind: 'none' | 'titan_slam' | 'snipa_escape' | 'phantom_storm' | 'jump_pad';
  // Interactive tile state & animation VFX
  jumpPadTimer: number;
  onSpeedTile: boolean;
  wasInBush: boolean;
  dustAccum: number;
  afterimages: FighterAfterimage[];
  // Mode pickups
  powerCubes: number;
  gems: number;
  hasBall: boolean;
  kills: number;
  deaths: number;
  damageDealt: number;
  inBush: boolean;
  revealedTimer: number;
  walkCycle: number;
  idlePhase: number;
  superCastTimer: number;
  superReadyFlash: number;
  activePin: BrawlPinKind | null;
  pinTimer: number;
  multiKillCount: number;
  multiKillWindow: number;
  // Stream burst queue (Revolt)
  burstQueue: { delay: number; angle: number; damage: number; isSuper: boolean; speed: number; range: number; color: string }[];
  // Bot AI
  aiSlotIndex: number;
  aiTargetX: number;
  aiTargetY: number;
  aiPath: { x: number; y: number }[];
  aiThinkTimer: number;
  aiFireCooldown: number;
  aiBurstLeft: number;
  aiStuckSec: number;
  aiLastX: number;
  aiLastY: number;
  aiStrafeDir: number;
  aiSightSec: number;
  recoilKick: number;
}

export interface ProjectileEntity {
  id: number;
  ownerId: string;
  team: 'blue' | 'red' | 'ffa';
  kind: 'bullet' | 'wave' | 'bounce' | 'lob' | 'sniper' | 'poison' | 'super_shotgun' | 'turret_bolt';
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX?: number;
  targetY?: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  maxRange: number;
  traveled: number;
  color: string;
  breaksWalls: boolean;
  piercing: boolean;
  isSuper: boolean;
  isHyper?: boolean;
  slowDuration?: number;
  crit?: boolean;
  hitIds: string[];
  bouncesLeft: number;
  // Lob arc fields
  flightTime?: number;
  flightDuration?: number;
  explosionRadius?: number;
  poisonDps?: number;
  knockback?: number;
}

export interface TurretEntity {
  id: number;
  ownerId: string;
  team: 'blue' | 'red' | 'ffa';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  damage: number;
  fireTimer: number;
  angle: number;
  hitFlash: number;
}

export interface CrateEntity {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
}

export interface PickupEntity {
  id: number;
  kind: 'power_cube' | 'gem';
  x: number;
  y: number;
  vx: number;
  vy: number;
  bobPhase: number;
}

export interface GroundZoneEntity {
  id: number;
  ownerId: string;
  team: 'blue' | 'red' | 'ffa';
  kind: 'heal_ring' | 'mine_bomb' | 'fire_ring';
  x: number;
  y: number;
  radius: number;
  ttl: number;
  tickAccum: number;
  value: number;
}

export interface SafeEntity {
  id: string;
  team: 'blue' | 'red';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  hitFlash: number;
}

export interface GroundDecalFx {
  kind: 'crater' | 'scorch' | 'poison' | 'crack';
  x: number;
  y: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  rot: number;
}

export interface ComboBannerFx {
  text: string;
  sub: string;
  color: string;
  ttl: number;
  maxTtl: number;
}

export interface BallEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  carrierId: string | null;
  lastKickerTeam: 'blue' | 'red' | null;
  superKickTimer: number; // breaks walls!
  pickupLockTimer: number;
  spin: number;
}

export interface ParticleFx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  ttl: number;
  maxTtl: number;
  ring?: boolean;
  shape?:
    | 'circle'
    | 'ring'
    | 'note'
    | 'brick'
    | 'spark'
    | 'smoke'
    | 'confetti'
    | 'crater'
    | 'muzzle'
    | 'leaf'
    | 'coin'
    | 'slash'
    | 'flame';
  rot?: number;
  vrot?: number;
  text?: string;
  drag?: number;
}

export interface LightningArcFx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  ttl: number;
  maxTtl: number;
}

export interface FloatingTextFx {
  x: number;
  y: number;
  text: string;
  color: string;
  scale: number;
  ttl: number;
  maxTtl: number;
}

export interface MatchResultSummary {
  mode: BrawlMode;
  won: boolean;
  rank: number; // 1..10 for Showdown, 1 or 2 for 3v3
  kills: number;
  deaths: number;
  damageDealt: number;
  goalsScored?: number;
  trophiesDelta: number;
  goldEarned: number;
  xpEarned: number;
  starrDropEarned: boolean;
  hyperUsed?: boolean;
  isMultiplayer: boolean;
  brawlerId: BrawlerId;
  headline: string;
  subline: string;
  mvpId: string;
  playerStats: FighterMatchStat[];
}

export type BrawlNetEvent =
  | { kind: 'attack'; x: number; y: number; angle: number; attackType: string; color: string; isSuper?: boolean }
  | { kind: 'hit'; x: number; y: number; dmg: number; heavy?: boolean; crit?: boolean; heal?: boolean }
  | { kind: 'explosion'; x: number; y: number; radius: number; color: string; big?: boolean }
  | { kind: 'wall_break'; x: number; y: number }
  | { kind: 'kill'; x: number; y: number; color: string }
  | { kind: 'super'; x: number; y: number; color: string }
  | { kind: 'hyper'; x: number; y: number }
  | { kind: 'gadget'; x: number; y: number; color: string }
  | { kind: 'goal'; x: number; y: number }
  | { kind: 'pickup'; x: number; y: number; isGem: boolean }
  | { kind: 'overtime' }
  | { kind: 'gong' };

export interface BrawlRoomListing {
  game: 'solaris' | 'imperium' | 'brawl' | 'buckshot';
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

export interface BrawlRoomPlayer {
  id: string;
  name: string;
  brawlerId: BrawlerId;
  team: 'blue' | 'red';
  ready: boolean;
  connected?: boolean;
}

export interface BrawlRoomState {
  code: string;
  hostId: string;
  mode: BrawlMode;
  botDifficulty?: BrawlDifficulty;
  hasPassword?: boolean;
  spectatorCount?: number;
  rematchVotes?: string[];
  inGame: boolean;
  players: BrawlRoomPlayer[];
}

export interface KillFeedItem {
  id: number;
  killerName: string;
  killerBrawler: BrawlerId;
  victimName: string;
  victimBrawler: BrawlerId;
  killerTeam: 'blue' | 'red' | 'ffa';
  victimTeam: 'blue' | 'red' | 'ffa';
  ttl: number;
}

export interface BrawlPlayerInput {
  moveX: number;
  moveY: number;
  aimAngle: number;
  aimDist: number;
  fire: boolean;
  autoFire: boolean;
  superFire: boolean;
  autoSuper: boolean;
  gadget: boolean;
  autoGadget: boolean;
  hyperFire?: boolean;
  pin?: BrawlPinKind | null;
}
