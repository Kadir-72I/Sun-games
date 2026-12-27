import { Camera2D } from '../../engine/camera';
import { InputManager } from '../../engine/input';
import {
  angleDiff,
  clamp,
  dist,
  pointToSegmentDist,
  randRange,
  TAU,
} from '../../engine/math';
import { VFXSystem } from '../../engine/particles';
import { solarisAudio } from './audio';
import { SpatialGrid2D } from './spatialGrid';
import {
  ACHIEVEMENTS,
  BIOMES,
  BOONS,
  getBiomeById,
  getDifficultyById,
  getHeroById,
  PASSIVES,
  RARITY_META,
  SPELLS,
} from './data';
import type {
  AchievementDefinition,
  BiomeDefinition,
  BiomeId,
  BoonId,
  CardRarity,
  DifficultyDefinition,
  DifficultyId,
  HeroDefinition,
  HeroId,
  HudSnapshot,
  PassiveId,
  RunSummary,
  SolarisSaveData,
  SpellId,
  UpgradeChoice,
} from './types';

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  aimAngle: number;
  walkPhase: number;
  hp: number;
  maxHp: number;
  shield: number;
  xp: number;
  xpToNext: number;
  level: number;
  dashTimer: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  dashDirX: number;
  dashDirY: number;
  invulnTimer: number;
  hurtFlash: number;
  primaryTimer: number;
  activeCooldown: number;
  activeMaxCooldown: number;
  speedBoostTimer: number;
  berserkTimer: number;
  revivesLeft: number;
  // Hero Passive & Buff states
  guaranteedCrit: boolean;
  dashPhasedEnemy: boolean;
  focusStacks: number;
  overchargeLinked: boolean;
  buffSpeedTimer: number;
  buffFuryTimer: number;
  // Visual animation state
  attackAnimTimer: number;
  attackSwingDir: number;
  moveAngle: number;
  isMoving: boolean;
}

export type EnemyKind =
  | 'wisp'
  | 'stalker'
  | 'brute'
  | 'caster'
  | 'charger'
  | 'sniper'
  | 'sentinel'
  | 'volatile'
  | 'acolyte'
  | 'elite'
  | 'boss';

export interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  bossType?: 'malakor' | 'azrath' | 'noctis';
  name?: string;
  title?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  color: string;
  coreColor: string;
  xpValue: number;
  essenceChance: number;
  hitFlash: number;
  slowTimer: number;
  animPhase: number;
  attackTimer: number;
  state: 'intro' | 'phaseShift' | 'chase' | 'windup' | 'dash' | 'laser' | 'recover';
  stateTimer: number;
  targetAngle: number;
  facingAngle: number;
  bossPhase: number;
  bossPatternIdx: number;
  orbitHitCooldown: number;
  introTimer: number;
  phaseInvulnTimer: number;
  sealStacks: number;
  buffTimer: number;
  buffSourceId?: number;
  chainDashRemaining: number;
  spiralShotsLeft: number;
  spiralAngle: number;
  primedExplode: boolean;
  dead?: boolean;
}

export interface TrailRing {
  xs: Float32Array;
  ys: Float32Array;
  head: number;
  count: number;
  capacity: number;
}

export function createTrailRing(capacity: number): TrailRing {
  return {
    xs: new Float32Array(capacity),
    ys: new Float32Array(capacity),
    head: 0,
    count: 0,
    capacity,
  };
}

export function pushTrailPoint(ring: TrailRing, x: number, y: number): void {
  ring.xs[ring.head] = x;
  ring.ys[ring.head] = y;
  ring.head = (ring.head + 1) % ring.capacity;
  if (ring.count < ring.capacity) ring.count++;
}

export interface ProjectileEntity {
  id: number;
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  color: string;
  coreColor: string;
  life: number;
  maxLife: number;
  pierce: number;
  hitIds: Set<number>;
  homing?: boolean;
  splashRadius?: number;
  bonusCrit?: number;
  appliesSeal?: boolean;
  ignoreShield?: boolean;
  fromArcherPrimary?: boolean;
  spawnX?: number;
  spawnY?: number;
  trail?: TrailRing;
  dead?: boolean;
  kind:
    | 'spear'
    | 'dagger'
    | 'homing'
    | 'blade'
    | 'plasma'
    | 'enemyOrb'
    | 'bossOrb'
    | 'sniperBeam'
    | 'starBeam'
    | 'magmaWave';
}

export interface SlashArcEffect {
  x: number;
  y: number;
  angle: number;
  arc: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface HazardZone {
  id: number;
  kind:
    | 'playerMeteor'
    | 'playerBurn'
    | 'sacredSigil'
    | 'bossMeteor'
    | 'bossLaser'
    | 'chargeLine'
    | 'sniperLine'
    | 'volatileBlast'
    | 'enemyBurn'
    | 'magmaGeyser'
    | 'templeBeam'
    | 'shadowRift'
    | 'voidAnomaly'
    | 'solarPillar';
  x: number;
  y: number;
  radius: number;
  angle?: number;
  rotSpeed?: number;
  length?: number;
  width?: number;
  timer: number;
  maxTimer: number;
  active: boolean;
  damage: number;
  tickTimer: number;
  color: string;
  ownerId?: number;
}

export interface ArenaObstacle {
  id: number;
  x: number;
  y: number;
  radius: number;
  hitFlash: number;
  style: 'pillar' | 'obelisk';
}

export interface BreakableProp {
  id: number;
  x: number;
  y: number;
  radius: number;
  kind: 'vase' | 'urn';
  variant: number;
  broken?: boolean;
}

export interface SolarDecoyEntity {
  id: number;
  x: number;
  y: number;
  timer: number;
  maxTimer: number;
  radius: number;
  damage: number;
}

export interface ShadowDomainState {
  x: number;
  y: number;
  radius: number;
  timer: number;
  maxTimer: number;
  slashTimer: number;
  slashesLeft: number;
  damage: number;
}

export interface SandstormState {
  active: boolean;
  timer: number;
  maxTimer: number;
  dirX: number;
  dirY: number;
  cooldown: number;
}

export interface BossDeathSequence {
  x: number;
  y: number;
  color: string;
  coreColor: string;
  name: string;
  timer: number;
  maxTimer: number;
  nextBurst: number;
}

export interface BeamLink {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface GroundDecal {
  kind: 'crater' | 'scorch' | 'slash' | 'stain';
  x: number;
  y: number;
  radius: number;
  angle: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface HeroAfterimage {
  x: number;
  y: number;
  aimAngle: number;
  moveAngle: number;
  walkPhase: number;
  life: number;
  maxLife: number;
}

export interface BlackHoleEntity {
  id: number;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  damage: number;
  tickTimer: number;
  evolved: boolean;
  swallowBullets: boolean;
}

export interface TurretEntity {
  id: number;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  fireTimer: number;
  fireRate: number;
  damage: number;
  pierce: number;
  range: number;
  angle: number;
  evolved: boolean;
  color: string;
}

export interface PhoenixEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  trail: TrailRing;
  hitCooldowns: Map<number, number>;
  evolved: boolean;
}

export interface PickupEntity {
  id: number;
  kind: 'xpSmall' | 'xpMed' | 'xpLarge' | 'essence' | 'heal' | 'magnet' | 'buffSpeed' | 'buffFury';
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  magnetized: boolean;
  life: number;
}

export interface SolarShrine {
  x: number;
  y: number;
  radius: number;
  progress: number;
  active: boolean;
  pulse: number;
}

export interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

export interface ArenaLandmark {
  x: number;
  y: number;
  radius: number;
  rotation: number;
  kind: 'obelisk' | 'runePad';
}

export interface SolarisCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onLevelUpChoices: (choices: UpgradeChoice[]) => void;
  onRunEnd: (summary: RunSummary) => void;
  onPauseToggle: () => void;
}

export class SolarisSimulation {
  readonly hero: HeroDefinition;
  readonly biome: BiomeDefinition;
  readonly difficulty: DifficultyDefinition;
  readonly arenaRadius: number;
  readonly saveSnapshot: SolarisSaveData;
  readonly camera = new Camera2D();
  readonly vfx = new VFXSystem();
  readonly input = new InputManager();

  player: PlayerState;
  enemies: EnemyEntity[] = [];
  projectiles: ProjectileEntity[] = [];
  slashes: SlashArcEffect[] = [];
  hazards: HazardZone[] = [];
  blackHoles: BlackHoleEntity[] = [];
  turrets: TurretEntity[] = [];
  phoenixes: PhoenixEntity[] = [];
  pickups: PickupEntity[] = [];
  shrine: SolarShrine | null = null;
  ambientMotes: AmbientMote[] = [];
  landmarks: ArenaLandmark[] = [];
  arenaObstacles: ArenaObstacle[] = [];
  breakables: BreakableProp[] = [];
  decoys: SolarDecoyEntity[] = [];
  decals: GroundDecal[] = [];
  heroAfterimages: HeroAfterimage[] = [];
  acolyteLinks: BeamLink[] = [];
  overchargeLinks: BeamLink[] = [];
  prismLinks: BeamLink[] = [];
  shadowDomain: ShadowDomainState | null = null;
  bossDeathSeq: BossDeathSequence | null = null;
  sandstorm: SandstormState = {
    active: false,
    timer: 0,
    maxTimer: 4.2,
    dirX: 1,
    dirY: 0,
    cooldown: 9.0,
  };

  spells = new Map<SpellId, { level: number; evolved: boolean }>();
  passives = new Map<PassiveId, number>();
  boons = new Map<BoonId, number>();

  elapsed = 0;
  kills = 0;
  essenceEarned = 0;
  damageDealt = 0;
  comboCount = 0;
  comboTimer = 0;
  maxCombo = 0;
  evolvedAny = false;
  bossDefeated = false;
  divineCardsFound = 0;
  rerollsLeft = 0;

  // Wave progression
  wave = 1;
  waveEnemiesTotal = 0;
  waveEnemiesToSpawn = 0;
  waveElitesPending = 0;
  isWaveBoss = false;
  isIntermission = false;
  intermissionTimer = 0;
  private waveSpawnTimer = 0.6;
  private waveMaxConcurrent = 18;

  // Cinematic & special combat timers
  eclipseDarknessTimer = 0;
  ultCinematicTimer = 0;
  prismNetworkTimer = 0;
  private prismNetworkTick = 0;
  private timeScale = 1;
  private timeScaleTimer = 0;
  private bossIntroFocusTimer = 0;
  private bossRecentDmg = 0;
  private pendingArcherSparks: { timer: number; count: number; damage: number; angle: number } | null = null;
  private orbitalClearCd = 0;
  private critVortexCd = 0;
  private emberStreakKills = 0;
  private biomeHazardTimer = 6.2;

  paused = false;
  ended = false;

  // Spell & boon timers
  orbitalAngle = 0;
  laserAngle = 0;
  laserActiveTimer = 0;
  private laserCooldown = 1.5;
  private laserTickTimer = 0;
  private chainTimer = 1.4;
  private novaTimer = 1.2;
  private homingTimer = 1.1;
  private auraTickTimer = 0.28;
  private meteorTimer = 2.6;
  private blackHoleTimer = 2.2;
  private turretSpawnTimer = 1.0;
  private shieldPulseTimer = 12;
  private divineSmiteTimer = 5.5;
  private magmaGeyserTimer = 5.0;

  private shrineTimer = 26;
  private nextId = 1;
  private hudSyncTimer = 0;
  private lastHudSignature = '';
  private bannerText: string | null = null;
  private bannerSubtext: string | null = null;
  private bannerTimer = 0;
  private callbacks: SolarisCallbacks;

  readonly enemyGrid = new SpatialGrid2D<EnemyEntity>(112);
  readonly breakableGrid = new SpatialGrid2D<BreakableProp>(112);
  private inEnemyLoop = false;
  private inProjectileLoop = false;
  private shadowDomainBuf: EnemyEntity[] = [];

  viewW = 1280;
  viewH = 720;

  constructor(
    heroId: HeroId,
    biomeId: BiomeId,
    difficultyId: DifficultyId,
    save: SolarisSaveData,
    callbacks: SolarisCallbacks,
  ) {
    this.hero = getHeroById(heroId);
    this.biome = getBiomeById(biomeId);
    this.difficulty = getDifficultyById(difficultyId);
    this.arenaRadius = this.biome.arenaRadius;
    this.saveSnapshot = save;
    this.callbacks = callbacks;

    const r = save.skillRanks;
    const maxHp = this.hero.stats.maxHp + (r.vitality ?? 0) * 22;
    const cdFactor = 1 - (r.cooldown ?? 0) * 0.07;
    this.rerollsLeft = r.reroll ?? 0;

    this.player = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 19,
      aimAngle: 0,
      walkPhase: 0,
      hp: maxHp,
      maxHp,
      shield: 0,
      xp: 0,
      xpToNext: 90,
      level: 1,
      dashTimer: 0,
      dashCooldown: 0,
      dashMaxCooldown: this.hero.stats.dashCooldown * cdFactor,
      dashDirX: 1,
      dashDirY: 0,
      invulnTimer: 0.9,
      hurtFlash: 0,
      primaryTimer: 0,
      activeCooldown: 0,
      activeMaxCooldown: this.hero.activeCooldown * cdFactor,
      speedBoostTimer: 0,
      berserkTimer: 0,
      revivesLeft: r.revive ?? 0,
      guaranteedCrit: false,
      dashPhasedEnemy: false,
      focusStacks: 0,
      overchargeLinked: false,
      buffSpeedTimer: 0,
      buffFuryTimer: 0,
      attackAnimTimer: 0,
      attackSwingDir: 1,
      moveAngle: 0,
      isMoving: false,
    };

    // Apply player's chosen starting spell (if unlocked) or Hero default
    const chosenStart =
      save.selectedStartingSpell !== 'hero_default' &&
      save.unlockedSpells.includes(save.selectedStartingSpell)
        ? save.selectedStartingSpell
        : this.hero.defaultSpell;
    this.spells.set(chosenStart, { level: 1, evolved: false });

    // Generate deterministic physical pillars & obelisks per biome
    this.generateArenaObstacles();
    // Spawn initial breakable ancient vases / solar urns
    this.spawnBreakables(14);

    // Generate spacious biome landmarks
    const landmarkCount = Math.round(this.arenaRadius / 155);
    for (let i = 0; i < landmarkCount; i++) {
      const ring = i % 2 === 0 ? 0.42 : 0.74;
      const a = (i / landmarkCount) * TAU + randRange(-0.12, 0.12);
      const distR = this.arenaRadius * ring + randRange(-140, 140);
      this.landmarks.push({
        x: Math.cos(a) * distR,
        y: Math.sin(a) * distR,
        radius: i % 3 === 0 ? randRange(70, 105) : randRange(38, 56),
        rotation: Math.random() * TAU,
        kind: i % 3 === 0 ? 'runePad' : 'obelisk',
      });
    }

    const moteCount = Math.round(this.arenaRadius / 18);
    for (let i = 0; i < moteCount; i++) {
      const a = Math.random() * TAU;
      const rad = Math.sqrt(Math.random()) * this.arenaRadius;
      this.ambientMotes.push({
        x: Math.cos(a) * rad,
        y: Math.sin(a) * rad,
        vx: randRange(-14, 14),
        vy: randRange(-22, -6),
        size: randRange(1.6, 4.2),
        alpha: randRange(0.22, 0.72),
        phase: Math.random() * TAU,
      });
    }

    this.camera.reset(0, 0, 1);
    solarisAudio.setMusicMode(this.biome.id);
    this.startWave(1);
    this.rebuildSpatialGrids();
    this.emitHud(true);
  }

  private rebuildEnemyGrid(): void {
    this.enemyGrid.clear();
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.dead && e.hp > 0) this.enemyGrid.insert(e);
    }
  }

  private rebuildSpatialGrids(): void {
    this.rebuildEnemyGrid();
    this.breakableGrid.clear();
    const props = this.breakables;
    for (let i = 0; i < props.length; i++) {
      const br = props[i];
      if (!br.broken) this.breakableGrid.insert(br);
    }
  }

  private compactEnemies(): void {
    const arr = this.enemies;
    let write = 0;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (!e.dead && e.hp > 0) {
        if (write !== i) arr[write] = e;
        write++;
      }
    }
    arr.length = write;
  }

  private compactProjectiles(): void {
    const arr = this.projectiles;
    let write = 0;
    for (let i = 0; i < arr.length; i++) {
      const pr = arr[i];
      if (!pr.dead) {
        if (write !== i) arr[write] = pr;
        write++;
      }
    }
    arr.length = write;
  }

  private seededRandom(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  private generateArenaObstacles(): void {
    const seedMap: Record<BiomeId, number> = {
      temple: 104729,
      desert: 224737,
      citadel: 350377,
      magma: 479909,
      void: 611953,
      endless: 746773,
    };
    const rng = this.seededRandom(seedMap[this.biome.id] ?? 104729);
    const rings = [
      { frac: 0.25, count: 4, minR: 34, maxR: 44 },
      { frac: 0.52, count: 6, minR: 38, maxR: 50 },
      { frac: 0.78, count: 6, minR: 40, maxR: 52 },
    ];
    for (let rIdx = 0; rIdx < rings.length; rIdx++) {
      const ring = rings[rIdx];
      const baseAngle = rIdx * 0.52 + rng() * 0.35;
      for (let i = 0; i < ring.count; i++) {
        const a = baseAngle + (i / ring.count) * TAU + (rng() - 0.5) * 0.22;
        const radDist = this.arenaRadius * ring.frac + (rng() - 0.5) * 90;
        const x = Math.cos(a) * radDist;
        const y = Math.sin(a) * radDist;
        const radius = ring.minR + rng() * (ring.maxR - ring.minR);
        // Keep spawn area and neighbors clear
        if (Math.hypot(x, y) < 280) continue;
        if (this.arenaObstacles.some((ob) => dist(ob.x, ob.y, x, y) < ob.radius + radius + 160)) continue;
        this.arenaObstacles.push({
          id: this.nextId++,
          x,
          y,
          radius,
          hitFlash: 0,
          style: (i + rIdx) % 2 === 0 ? 'pillar' : 'obelisk',
        });
      }
    }
  }

  private resolveObstacleCollision(x: number, y: number, entityRadius: number): { x: number; y: number } {
    let rx = x;
    let ry = y;
    for (const ob of this.arenaObstacles) {
      const dx = rx - ob.x;
      const dy = ry - ob.y;
      const minD = ob.radius + entityRadius;
      const dSq = dx * dx + dy * dy;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq) || 0.001;
        const nx = dx / d;
        const ny = dy / d;
        rx = ob.x + nx * minD;
        ry = ob.y + ny * minD;
      }
    }
    return { x: rx, y: ry };
  }

  private clipRayToObstacles(x: number, y: number, angle: number, maxLen: number): number {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let bestT = maxLen;
    for (const ob of this.arenaObstacles) {
      const fx = x - ob.x;
      const fy = y - ob.y;
      const b = 2 * (fx * dx + fy * dy);
      const c = fx * fx + fy * fy - ob.radius * ob.radius;
      const disc = b * b - 4 * c;
      if (disc >= 0) {
        const sqrtD = Math.sqrt(disc);
        const t1 = (-b - sqrtD) * 0.5;
        if (t1 > 0 && t1 < bestT) bestT = t1;
      }
    }
    return bestT;
  }

  private spawnBreakables(count: number): void {
    const maxBreakables = 18;
    let attempts = 0;
    while (this.breakables.length < maxBreakables && count > 0 && attempts < 140) {
      attempts++;
      const a = Math.random() * TAU;
      const r = randRange(240, this.arenaRadius - 170);
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (dist(x, y, this.player.x, this.player.y) < 180) continue;
      if (this.arenaObstacles.some((ob) => dist(ob.x, ob.y, x, y) < ob.radius + 54)) continue;
      if (this.breakables.some((br) => dist(br.x, br.y, x, y) < 95)) continue;
      const br: BreakableProp = {
        id: this.nextId++,
        x,
        y,
        radius: 17,
        kind: Math.random() < 0.55 ? 'vase' : 'urn',
        variant: Math.floor(Math.random() * 3),
      };
      this.breakables.push(br);
      this.breakableGrid.insert(br);
      count--;
    }
  }

  private breakProp(br: BreakableProp): void {
    if (br.broken) return;
    br.broken = true;
    const idx = this.breakables.indexOf(br);
    if (idx === -1) return;
    const last = this.breakables.length - 1;
    if (idx !== last) this.breakables[idx] = this.breakables[last];
    this.breakables.pop();
    solarisAudio.playVaseBreak();
    this.vfx.burst(br.x, br.y, 16, {
      color: ['#d97706', '#fbbf24', '#fef3c7', '#92400e'],
      speedMin: 60,
      speedMax: 210,
      sizeMin: 2.5,
      sizeMax: 5.5,
      shape: 'diamond',
    });

    const roll = Math.random();
    if (roll < 0.34) {
      this.pickups.push({
        id: this.nextId++,
        kind: 'heal',
        x: br.x,
        y: br.y,
        vx: randRange(-40, 40),
        vy: randRange(-40, 40),
        value: 1, // small vase heal handled in collectPickup (15% maxHp when value===1 vs 28% elite)
        magnetized: false,
        life: 45,
      });
    } else if (roll < 0.68) {
      this.pickups.push({
        id: this.nextId++,
        kind: 'essence',
        x: br.x,
        y: br.y,
        vx: randRange(-55, 55),
        vy: randRange(-55, 55),
        value: 2 + Math.floor(Math.random() * 3),
        magnetized: false,
        life: 55,
      });
    } else if (roll < 0.84) {
      this.pickups.push({
        id: this.nextId++,
        kind: 'buffSpeed',
        x: br.x,
        y: br.y,
        vx: randRange(-45, 45),
        vy: randRange(-45, 45),
        value: 6,
        magnetized: false,
        life: 45,
      });
    } else {
      this.pickups.push({
        id: this.nextId++,
        kind: 'buffFury',
        x: br.x,
        y: br.y,
        vx: randRange(-45, 45),
        vy: randRange(-45, 45),
        value: 6,
        magnetized: false,
        life: 45,
      });
    }
  }

  private addGroundDecal(
    kind: GroundDecal['kind'],
    x: number,
    y: number,
    radius: number,
    color: string,
    angle = Math.random() * TAU,
    duration = randRange(6.5, 9.8),
  ): void {
    if (this.decals.length >= 60) {
      this.decals.shift();
    }
    this.decals.push({ kind, x, y, radius, angle, color, life: duration, maxLife: duration });
  }

  private setAutoAbilityPrep(minSec: number): void {
    this.chainTimer = Math.max(this.chainTimer, minSec);
    this.novaTimer = Math.max(this.novaTimer, minSec);
    this.homingTimer = Math.max(this.homingTimer, minSec);
    this.meteorTimer = Math.max(this.meteorTimer, minSec + 0.35);
    this.blackHoleTimer = Math.max(this.blackHoleTimer, minSec + 0.5);
    if (this.laserActiveTimer <= 0) {
      this.laserCooldown = Math.max(this.laserCooldown, minSec + 0.25);
    }
    this.divineSmiteTimer = Math.max(this.divineSmiteTimer, minSec + 0.8);
    for (const t of this.turrets) {
      t.fireTimer = Math.max(t.fireTimer, minSec);
    }
  }

  private showBanner(title: string, subtitle: string, duration = 2.8): void {
    this.bannerText = title;
    this.bannerSubtext = subtitle;
    this.bannerTimer = duration;
  }

  private startWave(waveNum: number): void {
    this.wave = waveNum;
    this.isIntermission = false;
    this.intermissionTimer = 0;
    this.isWaveBoss = waveNum % this.biome.bossEveryWaves === 0;

    // Prevent primed auto-spells/boons from dumping on frame 0 of a new wave or boss!
    this.setAutoAbilityPrep(this.isWaveBoss ? 2.35 : 0.75);

    if (waveNum > 1) {
      this.spawnBreakables(3);
    }

    if (this.isWaveBoss) {
      const escortCount = Math.min(
        14,
        Math.round((6 + Math.floor(waveNum / 5) * 3) * this.difficulty.spawnCountMult),
      );
      const isDoubleBoss = this.biome.id === 'void' && waveNum >= 10;
      this.waveEnemiesTotal = (isDoubleBoss ? 2 : 1) + escortCount;
      this.waveEnemiesToSpawn = escortCount;
      this.waveElitesPending = 0;
      this.waveMaxConcurrent = 7;
      this.waveSpawnTimer = 3.2;

      const bossTier = Math.floor(waveNum / this.biome.bossEveryWaves);
      const scale =
        (0.96 + (bossTier - 1) * 0.34) *
        this.biome.difficultyScale *
        this.difficulty.enemyHpMult;

      if (isDoubleBoss) {
        this.spawnBoss('azrath', scale * 0.82, -0.55);
        this.spawnBoss('noctis', scale * 0.84, 0.55);
        this.showBanner(`DALGA ${waveNum} • ÇİFT BOSS!`, 'AZRATH & NOCTIS Arenaya İndi!', 3.6);
      } else {
        const bossType = this.pickBossForWave(waveNum);
        this.spawnBoss(bossType, scale, 0);
      }
      this.emitHud(true);
    } else {
      // Target ~4-5 min for Map 1 (5 waves): rich continuous enemy stream & tactical pressure
      const total = Math.round(
        (24 + waveNum * 12) *
          (0.94 + this.biome.difficultyScale * 0.12) *
          this.difficulty.spawnCountMult,
      );
      let elites = waveNum >= 3 ? 1 : 0;
      if (this.biome.id === 'void') elites += 1;
      if (this.difficulty.id === 'eclipse' && waveNum >= 2) elites += 1;

      this.waveEnemiesTotal = total + elites;
      this.waveEnemiesToSpawn = total;
      this.waveElitesPending = elites;
      this.waveMaxConcurrent = Math.min(
        46,
        Math.round((16 + waveNum * 4) * this.difficulty.spawnCountMult),
      );
      this.waveSpawnTimer = 0.45;

      const waveLabel =
        this.biome.totalWaves > 0
          ? `DALGA ${waveNum} / ${this.biome.totalWaves}`
          : `DALGA ${waveNum}`;
      const sub =
        waveNum === 1
          ? `${this.biome.name} (${this.difficulty.name}) • ${this.biome.bossEveryWaves}. Dalgada Boss`
          : `${this.waveEnemiesTotal} düşman yaklaşıyor`;
      this.showBanner(waveLabel, sub, 2.4);
      this.emitHud(true);
    }
  }

  private pickBossForWave(waveNum: number): 'malakor' | 'azrath' | 'noctis' {
    if (this.biome.id === 'temple') return 'malakor';
    if (this.biome.id === 'desert' || this.biome.id === 'magma') {
      return waveNum >= 10 ? 'azrath' : 'malakor';
    }
    if (this.biome.id === 'citadel' || this.biome.id === 'void') {
      if (waveNum >= 15) return 'noctis';
      if (waveNum >= 10) return 'azrath';
      return 'malakor';
    }
    const tier = Math.floor(waveNum / this.biome.bossEveryWaves);
    const list: ('malakor' | 'azrath' | 'noctis')[] = ['malakor', 'azrath', 'noctis'];
    return list[(tier - 1) % list.length];
  }

  private getWaveStatScale(): number {
    return (0.94 + (this.wave - 1) * 0.22) * this.biome.difficultyScale;
  }

  private getWaveXpMultiplier(): number {
    return 1.0 + (this.wave - 1) * 0.14;
  }

  /** Ignis Passive — Kor Kanı: up to +45% damage/speed/reach based on missing HP */
  getBerserkerBloodBonus(): number {
    if (this.hero.id !== 'berserker') return 0;
    const missingRatio = clamp(1 - this.player.hp / Math.max(1, this.player.maxHp), 0, 1);
    return missingRatio * 0.45;
  }

  private getDamageMultiplier(): number {
    // Additive base bonus pool + soft diminishing returns above 2.4x so Boss fights last 25-40s!
    const basePool =
      1 +
      (this.saveSnapshot.skillRanks.power ?? 0) * 0.08 +
      (this.passives.get('might') ?? 0) * 0.14 +
      (this.passives.get('vampirism') ?? 0) * 0.06 +
      (this.boons.get('supernova_heart') ?? 0) * 0.28 +
      (this.boons.get('divine_seal') ?? 0) * 0.45;
    const tempMult =
      (this.player.berserkTimer > 0 ? 1.24 : 1) *
      (1 + this.getBerserkerBloodBonus() * 0.85) *
      (this.player.buffFuryTimer > 0 ? 1.25 : 1);
    const raw = basePool * tempMult;
    return raw > 2.4 ? 2.4 + (raw - 2.4) * 0.42 : raw;
  }

  private getHasteMultiplier(): number {
    const perm = 1 + (this.saveSnapshot.skillRanks.cooldown ?? 0) * 0.07;
    const haste = 1 + (this.passives.get('haste') ?? 0) * 0.13;
    const timeLord = 1 + (this.boons.get('time_lord') ?? 0) * 0.28;
    const chronos = 1 + (this.boons.get('divine_chronos') ?? 0) * 0.5;
    const berserk = this.player.berserkTimer > 0 ? 1.3 : 1;
    const korKani = 1 + this.getBerserkerBloodBonus();
    const overcharge = this.player.overchargeLinked ? 1.25 : 1;
    return perm * haste * timeLord * chronos * berserk * korKani * overcharge;
  }

  private getCritChance(): number {
    const perm = (this.saveSnapshot.skillRanks.critMastery ?? 0) * 0.05;
    const pass = (this.passives.get('crit') ?? 0) * 0.09;
    const boons =
      (this.boons.get('crit_spark') ?? 0) * 0.08 +
      (this.boons.get('supernova_heart') ?? 0) * 0.15 +
      (this.boons.get('divine_seal') ?? 0) * 0.25;
    return clamp(this.hero.stats.critChance + perm + pass + boons, 0, 0.96);
  }

  private getCritMultiplier(): number {
    return 1.62 + (this.passives.get('crit') ?? 0) * 0.14;
  }

  private getMoveSpeed(): number {
    const perm = 1 + (this.saveSnapshot.skillRanks.agility ?? 0) * 0.06;
    const pass = 1 + (this.passives.get('swiftness') ?? 0) * 0.1;
    const chronos = 1 + (this.boons.get('divine_chronos') ?? 0) * 0.25;
    const boost = this.player.speedBoostTimer > 0 ? 1.32 : 1;
    const berserk = this.player.berserkTimer > 0 ? 1.15 : 1;
    const vaseSpeed = this.player.buffSpeedTimer > 0 ? 1.3 : 1;
    return this.hero.stats.speed * perm * pass * chronos * boost * berserk * vaseSpeed;
  }

  private getPickupRadius(): number {
    return 122 * (1 + (this.passives.get('magnet') ?? 0) * 0.45);
  }

  private getArmor(): number {
    return (this.saveSnapshot.skillRanks.armor ?? 0) * 3;
  }

  private getEssenceMultiplier(): number {
    const perm = 1 + (this.saveSnapshot.skillRanks.greed ?? 0) * 0.1;
    const luckEss = 1 + (this.passives.get('luck') ?? 0) * 0.08;
    const goldenRain = 1 + (this.boons.get('golden_rain') ?? 0) * 0.35;
    return perm * luckEss * goldenRain * this.biome.essenceMultiplier * this.difficulty.essenceMult;
  }

  private getLuckFactor(): number {
    const permLuck = (this.saveSnapshot.skillRanks.luck ?? 0) * 0.22;
    const passLuck = (this.passives.get('luck') ?? 0) * 0.25;
    const waveLuck = Math.min(0.45, (this.wave - 1) * 0.035);
    return 1 + permLuck + passLuck + this.difficulty.rarityBonus + waveLuck;
  }

  update(rawDt: number): void {
    if (!Number.isFinite(rawDt) || rawDt <= 0) return;
    const realDt = Math.min(rawDt, 0.05);

    if (this.input.wasPressed('Escape') || this.input.wasPressed('KeyP')) {
      if (!this.ended && !this.bossDeathSeq) {
        this.callbacks.onPauseToggle();
      }
      this.input.endFrame();
      return;
    }

    if (this.paused || this.ended) {
      this.input.endFrame();
      return;
    }

    if (!this.camera.consumeHitStop(realDt)) {
      this.input.endFrame();
      return;
    }

    // Dramatic 1.8s Slow-Motion Boss Death Sequence before Victory modal!
    if (this.bossDeathSeq) {
      const seq = this.bossDeathSeq;
      seq.timer -= realDt;
      seq.nextBurst -= realDt;
      const slowDt = realDt * 0.25;
      this.elapsed += slowDt;
      this.player.invulnTimer = Math.max(this.player.invulnTimer, 0.5);
      if (this.bannerTimer > 0) {
        this.bannerTimer = Math.max(0, this.bannerTimer - realDt);
      }
      if (seq.nextBurst <= 0) {
        seq.nextBurst = 0.22;
        const ox = seq.x + randRange(-75, 75);
        const oy = seq.y + randRange(-75, 75);
        this.vfx.shockwave(ox, oy, randRange(130, 290), Math.random() < 0.5 ? seq.color : '#fde047', 0.45, 6);
        this.vfx.burst(ox, oy, 26, {
          color: [seq.color, seq.coreColor, '#fde047', '#ffffff'],
          speedMin: 80,
          speedMax: 380,
          sizeMin: 3,
          sizeMax: 7.5,
        });
        this.camera.addTrauma(0.42);
      }
      this.vfx.update(slowDt);
      this.updateAmbientMotes(slowDt);
      this.camera.update(
        this.player.x * 0.4 + seq.x * 0.6,
        this.player.y * 0.4 + seq.y * 0.6,
        realDt,
        5.5,
      );
      this.hudSyncTimer += realDt;
      if (this.hudSyncTimer >= 0.11) {
        this.hudSyncTimer = 0;
        this.emitHud();
      }
      if (seq.timer <= 0) {
        this.bossDeathSeq = null;
        this.finishRun(true);
      }
      this.input.endFrame();
      return;
    }

    // Micro slow-motion for impactful hero ultimates
    let dt = realDt;
    if (this.timeScaleTimer > 0) {
      this.timeScaleTimer = Math.max(0, this.timeScaleTimer - realDt);
      dt = realDt * this.timeScale;
      if (this.timeScaleTimer <= 0) this.timeScale = 1;
    }

    this.elapsed += dt;
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - realDt);
      if (this.bannerTimer === 0) {
        this.bannerText = null;
        this.bannerSubtext = null;
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }
    if (this.eclipseDarknessTimer > 0) {
      this.eclipseDarknessTimer = Math.max(0, this.eclipseDarknessTimer - dt);
    }
    if (this.ultCinematicTimer > 0) {
      this.ultCinematicTimer = Math.max(0, this.ultCinematicTimer - realDt);
    }
    if (this.bossIntroFocusTimer > 0) {
      this.bossIntroFocusTimer = Math.max(0, this.bossIntroFocusTimer - realDt);
    }
    if (this.orbitalClearCd > 0) this.orbitalClearCd = Math.max(0, this.orbitalClearCd - dt);
    if (this.critVortexCd > 0) this.critVortexCd = Math.max(0, this.critVortexCd - dt);
    if (this.bossRecentDmg > 0) {
      const boss = this.enemies.find((e) => e.kind === 'boss');
      const decayPerSec = boss ? boss.maxHp * 0.045 : 300;
      this.bossRecentDmg = Math.max(0, this.bossRecentDmg - decayPerSec * dt);
    }

    for (const ob of this.arenaObstacles) {
      if (ob.hitFlash > 0) ob.hitFlash = Math.max(0, ob.hitFlash - realDt * 6);
    }
    for (let i = this.decals.length - 1; i >= 0; i--) {
      this.decals[i].life -= dt;
      if (this.decals[i].life <= 0) this.decals.splice(i, 1);
    }
    for (let i = this.heroAfterimages.length - 1; i >= 0; i--) {
      this.heroAfterimages[i].life -= realDt;
      if (this.heroAfterimages[i].life <= 0) this.heroAfterimages.splice(i, 1);
    }

    this.rebuildSpatialGrids();
    this.updatePlayer(dt);
    this.updateWaveSpawning(dt);
    this.updateSpells(dt);
    this.updateBoons(dt);
    this.updateDecoys(dt);
    this.updateShadowDomain(dt);
    this.updatePrismNetwork(dt);
    this.updatePendingArcherSparks(dt);
    this.updateBlackHoles(dt);
    this.updateTurrets(dt);
    this.updatePhoenixes(dt);
    this.rebuildEnemyGrid();
    this.updateProjectiles(dt);
    this.updateEnemies(dt);
    if (this.hazards.length > 0 || (this.shrine && this.shrine.active)) {
      this.rebuildEnemyGrid();
    }
    this.updateHazards(dt);
    this.updateSlashes(dt);
    this.updatePickups(dt);
    this.updateShrine(dt);
    this.updateBiomeHazards(dt);
    this.updateAmbientMotes(dt);
    this.vfx.update(dt);

    const worldMouse = this.camera.screenToWorld(
      this.input.mouseX,
      this.input.mouseY,
      this.viewW,
      this.viewH,
    );
    const lookX = clamp((worldMouse.x - this.player.x) * 0.12, -95, 95);
    const lookY = clamp((worldMouse.y - this.player.y) * 0.12, -70, 70);
    let camTargetX = this.player.x + lookX;
    let camTargetY = this.player.y + lookY;

    // Gently frame emerging Boss during its 2.2s intro sequence
    if (this.bossIntroFocusTimer > 0) {
      const introBoss = this.enemies.find((e) => e.kind === 'boss');
      if (introBoss) {
        camTargetX = this.player.x * 0.58 + introBoss.x * 0.42;
        camTargetY = this.player.y * 0.58 + introBoss.y * 0.42;
      }
    }
    this.camera.update(camTargetX, camTargetY, realDt, 8.5);

    this.hudSyncTimer += realDt;
    if (this.hudSyncTimer >= 0.11) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }

    this.input.endFrame();
  }

  private updatePlayer(dt: number): void {
    const p = this.player;

    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt * 4);
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.activeCooldown > 0) p.activeCooldown = Math.max(0, p.activeCooldown - dt);
    if (p.primaryTimer > 0) p.primaryTimer = Math.max(0, p.primaryTimer - dt);
    if (p.speedBoostTimer > 0) p.speedBoostTimer = Math.max(0, p.speedBoostTimer - dt);
    if (p.berserkTimer > 0) p.berserkTimer = Math.max(0, p.berserkTimer - dt);
    if (p.buffSpeedTimer > 0) p.buffSpeedTimer = Math.max(0, p.buffSpeedTimer - dt);
    if (p.buffFuryTimer > 0) p.buffFuryTimer = Math.max(0, p.buffFuryTimer - dt);
    if (p.attackAnimTimer > 0) p.attackAnimTimer = Math.max(0, p.attackAnimTimer - dt);

    // Ignis Passive (Kor Kanı) rises -> shed glowing ember sparks from body!
    if (this.hero.id === 'berserker') {
      const korBonus = this.getBerserkerBloodBonus();
      if (korBonus > 0.08 && Math.random() < korBonus * 0.9) {
        this.vfx.emit({
          x: p.x + randRange(-14, 14),
          y: p.y + randRange(-14, 14),
          vx: randRange(-35, 35),
          vy: randRange(-65, -20),
          size: randRange(2, 4),
          color: Math.random() < 0.5 ? '#fde047' : '#f97316',
          maxLife: 0.35,
          shape: 'spark',
        });
      }
    }

    // Solon Passive — Aşırı Yük Bağlantısı: tether to nearby turrets for +25% fire rate!
    this.overchargeLinks = [];
    p.overchargeLinked = false;
    if (this.hero.id === 'engineer' && this.turrets.length > 0) {
      for (const t of this.turrets) {
        if (dist(p.x, p.y, t.x, t.y) <= 245) {
          p.overchargeLinked = true;
          this.overchargeLinks.push({ x1: p.x, y1: p.y, x2: t.x, y2: t.y });
        }
      }
    }

    const worldMouse = this.camera.screenToWorld(
      this.input.mouseX,
      this.input.mouseY,
      this.viewW,
      this.viewH,
    );
    if (this.input.mouseInside) {
      p.aimAngle = Math.atan2(worldMouse.y - p.y, worldMouse.x - p.x);
    }

    const move = this.input.getMoveVector();
    const wantsDash =
      this.input.wasPressed('Space') ||
      this.input.wasPressed('ShiftLeft') ||
      this.input.wasPressed('ShiftRight');

    if (wantsDash && p.dashCooldown <= 0 && p.dashTimer <= 0) {
      const swiftFactor = Math.pow(0.88, this.passives.get('swiftness') ?? 0);
      const cdPerm = 1 - (this.saveSnapshot.skillRanks.cooldown ?? 0) * 0.07;
      const chronosFactor = this.boons.has('divine_chronos') ? 0.55 : 1;
      const timeLordFactor = Math.pow(0.75, this.boons.get('time_lord') ?? 0);
      p.dashMaxCooldown = Math.max(
        0.36,
        this.hero.stats.dashCooldown * swiftFactor * cdPerm * chronosFactor * timeLordFactor,
      );
      p.dashCooldown = p.dashMaxCooldown;
      p.dashTimer = 0.21;
      p.dashPhasedEnemy = false;
      p.invulnTimer = Math.max(p.invulnTimer, 0.3);
      if (Math.hypot(move.x, move.y) > 0.1) {
        p.dashDirX = move.x;
        p.dashDirY = move.y;
      } else {
        p.dashDirX = Math.cos(p.aimAngle);
        p.dashDirY = Math.sin(p.aimAngle);
      }
      solarisAudio.playDash();
      this.vfx.shockwave(p.x, p.y, 68, this.hero.color, 0.24, 3);
      this.vfx.burst(p.x, p.y, 12, {
        color: [this.hero.color, '#ffffff'],
        speedMin: 60,
        speedMax: 185,
        sizeMin: 2,
        sizeMax: 4.5,
      });

      // Epic Boon: Alevli Dash explosion!
      const dashBlast = this.boons.get('dash_blast') ?? 0;
      if (dashBlast > 0) {
        const rad = 145 + dashBlast * 35;
        const dmg = 55 * dashBlast * this.getDamageMultiplier();
        this.vfx.shockwave(p.x, p.y, rad, '#f97316', 0.35, 5);
        solarisAudio.playExplosion(false);
        this.enemyGrid.forEachInRadius(p.x, p.y, rad, (e) => {
          if (e.hp <= 0 || e.dead) return;
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          this.damageEnemy(e, dmg, Math.cos(a) * 300, Math.sin(a) * 300, false, 0, p.x, p.y);
        });
      }

      // Tactical Epic Boon: Güneş Kopyası (delayed exploding decoy left behind on Dash!)
      const decoyStacks = this.boons.get('solar_decoy') ?? 0;
      if (decoyStacks > 0) {
        this.decoys.push({
          id: this.nextId++,
          x: p.x,
          y: p.y,
          timer: 1.2,
          maxTimer: 1.2,
          radius: 170 + decoyStacks * 25,
          damage: 85 * decoyStacks * this.getDamageMultiplier(),
        });
      }
    }

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      const dashSpeed = this.getMoveSpeed() * 3.1;
      p.vx = p.dashDirX * dashSpeed;
      p.vy = p.dashDirY * dashSpeed;
      if (Math.random() < 0.72) {
        if (this.heroAfterimages.length >= 24) this.heroAfterimages.shift();
        this.heroAfterimages.push({
          x: p.x,
          y: p.y,
          aimAngle: p.aimAngle,
          moveAngle: Math.atan2(p.dashDirY, p.dashDirX),
          walkPhase: p.walkPhase,
          life: 0.24,
          maxLife: 0.24,
        });
      }

      // Kael Passive — Gölge Adımı: phasing through an enemy refunds 45% Dash CD & guarantees next crit!
      if (this.hero.id === 'reaper' && !p.dashPhasedEnemy) {
        this.enemyGrid.forEachInRadius(p.x, p.y, p.radius + 14, (e) => {
          if (e.hp <= 0 || e.dead || e.introTimer > 0) return;
          p.dashPhasedEnemy = true;
          p.dashCooldown = Math.max(0.08, p.dashCooldown - p.dashMaxCooldown * 0.45);
          p.guaranteedCrit = true;
          this.vfx.shockwave(p.x, p.y, 85, '#c084fc', 0.26, 3.5);
          this.vfx.floatingText(p.x, p.y - 30, 'GÖLGE ADIMI!', '#e879f9', true, 14);
          return false;
        });
      }

      // Dashing breaks vases cleanly
      this.breakableGrid.forEachInRadius(p.x, p.y, p.radius + 8, (br) => {
        if (!br.broken) this.breakProp(br);
      });
    } else {
      const speed = this.getMoveSpeed();
      const targetVx = move.x * speed;
      const targetVy = move.y * speed;
      p.vx += (targetVx - p.vx) * Math.min(1, 16 * dt);
      p.vy += (targetVy - p.vy) * Math.min(1, 16 * dt);
    }

    // Desert Sandstorm environmental wind push
    if (this.sandstorm.active) {
      p.x += this.sandstorm.dirX * 110 * dt;
      p.y += this.sandstorm.dirY * 110 * dt;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Smooth circular pushout against physical stone pillars
    const resolved = this.resolveObstacleCollision(p.x, p.y, p.radius);
    p.x = resolved.x;
    p.y = resolved.y;

    const spdMag = Math.hypot(p.vx, p.vy);
    p.isMoving = spdMag > 22;
    if (p.isMoving) {
      p.walkPhase += dt * 11.5;
      p.moveAngle = Math.atan2(p.vy, p.vx);
    }

    const dFromCenter = Math.hypot(p.x, p.y);
    const limit = this.arenaRadius - p.radius - 12;
    if (dFromCenter > limit) {
      p.x = (p.x / dFromCenter) * limit;
      p.y = (p.y / dFromCenter) * limit;
    }

    if ((this.input.isMouseDown(0) || this.input.isDown('KeyJ')) && p.primaryTimer <= 0) {
      this.firePrimaryAttack();
    }

    if (
      (this.input.wasMousePressed(2) ||
        this.input.wasPressed('KeyE') ||
        this.input.wasPressed('KeyQ')) &&
      p.activeCooldown <= 0
    ) {
      this.triggerActiveSkill(worldMouse.x, worldMouse.y);
    }
  }

  private firePrimaryAttack(): void {
    const p = this.player;
    const rate = this.hero.stats.attackRate * this.getHasteMultiplier();
    p.primaryTimer = 1 / rate;
    p.attackAnimTimer = 0.2;
    p.attackSwingDir = p.attackSwingDir > 0 ? -1 : 1;

    const baseDmg = this.hero.stats.damage * this.getDamageMultiplier();
    const guaranteedCritBonus = p.guaranteedCrit ? 1.0 : 0;
    if (p.guaranteedCrit) p.guaranteedCrit = false;

    const isChargedArcher = this.hero.id === 'archer' && p.focusStacks >= 5;
    if (isChargedArcher) {
      solarisAudio.playShoot('bowCharged');
    } else {
      solarisAudio.playHeroPrimary(this.hero.id);
    }

    if (this.hero.id === 'paladin' || this.hero.id === 'berserker') {
      const isBersek = this.hero.id === 'berserker';
      const korKaniReach = isBersek ? 1 + this.getBerserkerBloodBonus() : 1;
      const slashRadius = (isBersek ? 148 : 132) * korKaniReach;
      const slashArc = Math.min(Math.PI * 1.38, (isBersek ? Math.PI * 1.02 : Math.PI * 0.82) * (1 + (korKaniReach - 1) * 0.55));
      this.slashes.push({
        x: p.x,
        y: p.y,
        angle: p.aimAngle,
        arc: slashArc,
        radius: slashRadius,
        color: isBersek && p.berserkTimer > 0 ? '#fde047' : this.hero.color,
        life: 0.22,
        maxLife: 0.22,
      });
      // Ground gouge decal along melee sword/axe swing
      this.addGroundDecal(
        'slash',
        p.x + Math.cos(p.aimAngle) * (slashRadius * 0.62),
        p.y + Math.sin(p.aimAngle) * (slashRadius * 0.62),
        slashRadius * 0.55,
        isBersek ? '#f97316' : '#fbbf24',
        p.aimAngle,
        6.5,
      );

      // Breakable vases hit by melee arc
      this.breakableGrid.forEachInRadius(p.x, p.y, slashRadius, (br) => {
        if (br.broken) return;
        const d = dist(p.x, p.y, br.x, br.y);
        const ang = Math.atan2(br.y - p.y, br.x - p.x);
        if (Math.abs(angleDiff(p.aimAngle, ang)) <= slashArc * 0.58 || d < 54) {
          this.breakProp(br);
        }
      });

      let hits = 0;
      this.enemyGrid.forEachInRadius(p.x, p.y, slashRadius, (e) => {
        if (e.hp <= 0 || e.dead) return;
        const d = dist(p.x, p.y, e.x, e.y);
        const ang = Math.atan2(e.y - p.y, e.x - p.x);
        if (Math.abs(angleDiff(p.aimAngle, ang)) <= slashArc * 0.56 || d < 54) {
          this.damageEnemy(
            e,
            baseDmg,
            Math.cos(ang) * (isBersek ? 340 : 250),
            Math.sin(ang) * (isBersek ? 340 : 250),
            false,
            guaranteedCritBonus,
            p.x,
            p.y,
          );
          hits++;
        }
      });
      if (hits > 0) {
        this.camera.addTrauma(isBersek ? 0.16 : 0.1);
        if (p.berserkTimer > 0) {
          p.hp = Math.min(p.maxHp, p.hp + Math.min(12, hits * 3));
        }
      }

      if (!isBersek) {
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: true,
          x: p.x + Math.cos(p.aimAngle) * 26,
          y: p.y + Math.sin(p.aimAngle) * 26,
          vx: Math.cos(p.aimAngle) * 660,
          vy: Math.sin(p.aimAngle) * 660,
          radius: 14,
          damage: baseDmg * 0.66,
          color: '#fbbf24',
          coreColor: '#fffbeb',
          life: 0.38,
          maxLife: 0.38,
          pierce: 3,
          bonusCrit: guaranteedCritBonus,
          hitIds: new Set(),
          trail: createTrailRing(7),
          kind: 'blade',
        });
      } else if (p.berserkTimer > 0) {
        // Ignis Ulti (Volkanik Gazap): every axe swing launches a forward flame shockwave!
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: true,
          x: p.x + Math.cos(p.aimAngle) * 30,
          y: p.y + Math.sin(p.aimAngle) * 30,
          vx: Math.cos(p.aimAngle) * 760,
          vy: Math.sin(p.aimAngle) * 760,
          radius: 22,
          damage: baseDmg * 0.9,
          color: '#f97316',
          coreColor: '#fde047',
          life: 0.55,
          maxLife: 0.55,
          pierce: 6,
          splashRadius: 56,
          bonusCrit: guaranteedCritBonus,
          hitIds: new Set(),
          trail: createTrailRing(7),
          kind: 'magmaWave',
        });
      }
    } else if (this.hero.id === 'oracle') {
      // Selene Passive (Ay Mührü): primary spears apply Moon Seal stacks!
      this.projectiles.push({
        id: this.nextId++,
        fromPlayer: true,
        x: p.x + Math.cos(p.aimAngle) * 24,
        y: p.y + Math.sin(p.aimAngle) * 24,
        vx: Math.cos(p.aimAngle) * 850,
        vy: Math.sin(p.aimAngle) * 850,
        radius: 11,
        damage: baseDmg,
        color: '#fb923c',
        coreColor: '#fef9c3',
        life: 1.0,
        maxLife: 1.0,
        pierce: 3,
        appliesSeal: true,
        bonusCrit: guaranteedCritBonus,
        hitIds: new Set(),
        trail: createTrailRing(7),
        kind: 'spear',
      });
    } else if (this.hero.id === 'archer') {
      // Lyra Passive (Yıldız Odağı): at 5 stacks, fire colossal armor-piercing Starbeam!
      if (p.focusStacks >= 5) {
        p.focusStacks = 0;
        this.camera.addTrauma(0.24);
        this.vfx.shockwave(p.x, p.y, 90, '#38bdf8', 0.25, 4);
        this.vfx.floatingText(p.x, p.y - 30, 'YILDIZ IŞINI!', '#7dd3fc', true, 16);
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: true,
          x: p.x + Math.cos(p.aimAngle) * 26,
          y: p.y + Math.sin(p.aimAngle) * 26,
          vx: Math.cos(p.aimAngle) * 1380,
          vy: Math.sin(p.aimAngle) * 1380,
          radius: 16,
          damage: baseDmg * 2.6,
          color: '#38bdf8',
          coreColor: '#fef08a',
          life: 1.15,
          maxLife: 1.15,
          pierce: 10,
          bonusCrit: 1.0,
          ignoreShield: true,
          hitIds: new Set(),
          trail: createTrailRing(7),
          kind: 'starBeam',
        });
      } else {
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: true,
          x: p.x + Math.cos(p.aimAngle) * 24,
          y: p.y + Math.sin(p.aimAngle) * 24,
          vx: Math.cos(p.aimAngle) * 1060,
          vy: Math.sin(p.aimAngle) * 1060,
          radius: 9,
          damage: baseDmg,
          color: '#38bdf8',
          coreColor: '#ffffff',
          life: 1.15,
          maxLife: 1.15,
          pierce: 5,
          bonusCrit: 0.1 + guaranteedCritBonus,
          fromArcherPrimary: true,
          spawnX: p.x,
          spawnY: p.y,
          hitIds: new Set(),
          trail: createTrailRing(7),
          kind: 'spear',
        });
      }
    } else if (this.hero.id === 'engineer') {
      this.projectiles.push({
        id: this.nextId++,
        fromPlayer: true,
        x: p.x + Math.cos(p.aimAngle) * 22,
        y: p.y + Math.sin(p.aimAngle) * 22,
        vx: Math.cos(p.aimAngle) * 710,
        vy: Math.sin(p.aimAngle) * 710,
        radius: 11,
        damage: baseDmg,
        color: '#34d399',
        coreColor: '#fef08a',
        life: 0.9,
        maxLife: 0.9,
        pierce: 0,
        splashRadius: 74,
        bonusCrit: guaranteedCritBonus,
        hitIds: new Set(),
        trail: createTrailRing(7),
        kind: 'plasma',
      });
    } else {
      // Reaper twin daggers
      [-0.075, 0.075].forEach((offset) => {
        const a = p.aimAngle + offset;
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: true,
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20,
          vx: Math.cos(a) * 920,
          vy: Math.sin(a) * 920,
          radius: 8,
          damage: baseDmg * 0.76,
          color: guaranteedCritBonus > 0 ? '#fde047' : '#c084fc',
          coreColor: '#fef08a',
          life: 0.66,
          maxLife: 0.66,
          pierce: 1,
          bonusCrit: guaranteedCritBonus,
          hitIds: new Set(),
          trail: createTrailRing(7),
          kind: 'dagger',
        });
      });
    }
  }

  private triggerActiveSkill(mouseWorldX: number, mouseWorldY: number): void {
    const p = this.player;
    const cdPerm = 1 - (this.saveSnapshot.skillRanks.cooldown ?? 0) * 0.07;
    const hasteDiv = 1 + (this.passives.get('haste') ?? 0) * 0.09;
    const timeLordFactor = Math.pow(0.75, this.boons.get('time_lord') ?? 0);
    p.activeMaxCooldown = Math.max(
      2.4,
      ((this.hero.activeCooldown * cdPerm) / hasteDiv) * timeLordFactor,
    );
    p.activeCooldown = p.activeMaxCooldown;

    // Cinematic micro slow-motion + subtle 0.22s edge vignette + signature hero ultimate audio!
    this.timeScaleTimer = 0.15;
    this.timeScale = 0.28;
    this.ultCinematicTimer = 0.22;
    solarisAudio.playHeroUlt(this.hero.id);

    const dmg = this.hero.stats.damage * this.getDamageMultiplier();

    if (this.hero.id === 'paladin') {
      // Aurelius Ulti — Güneş Yargısı: giant sky solar pillar + 3s burning Sacred Sigil + bullet clear
      const dx = mouseWorldX - p.x;
      const dy = mouseWorldY - p.y;
      const d = Math.hypot(dx, dy);
      const maxRange = 360;
      const tx = clamp(
        d > maxRange ? p.x + (dx / d) * maxRange : mouseWorldX,
        -this.arenaRadius + 100,
        this.arenaRadius - 100,
      );
      const ty = clamp(
        d > maxRange ? p.y + (dy / d) * maxRange : mouseWorldY,
        -this.arenaRadius + 100,
        this.arenaRadius - 100,
      );
      p.shield = Math.min(80, p.shield + 32);
      this.clearEnemyProjectilesInRadius(p.x, p.y, 185);
      this.camera.addTrauma(0.5);
      this.camera.triggerFlash('#fbbf24', 0.22);
      this.hazards.push({
        id: this.nextId++,
        kind: 'solarPillar',
        x: tx,
        y: ty,
        radius: 185,
        timer: 0.28,
        maxTimer: 0.28,
        active: false,
        damage: dmg * 3.6,
        tickTimer: 0,
        color: '#fbbf24',
      });
      this.vfx.floatingText(p.x, p.y - 34, 'GÜNEŞ YARGISI! +32 KALKAN', '#fde047', true, 16);
    } else if (this.hero.id === 'oracle') {
      // Selene Ulti — Meteor Yağmuru: 5 staggered red-telegraphed meteors around cursor!
      const cx = clamp(mouseWorldX, -this.arenaRadius + 130, this.arenaRadius - 130);
      const cy = clamp(mouseWorldY, -this.arenaRadius + 130, this.arenaRadius - 130);
      this.camera.addTrauma(0.42);
      this.camera.triggerFlash('#fb923c', 0.18);
      for (let i = 0; i < 5; i++) {
        const a = (i / 4) * TAU + Math.random() * 0.4;
        const rad = i === 0 ? 0 : randRange(75, 165);
        const mx = clamp(cx + Math.cos(a) * rad, -this.arenaRadius + 90, this.arenaRadius - 90);
        const my = clamp(cy + Math.sin(a) * rad, -this.arenaRadius + 90, this.arenaRadius - 90);
        this.hazards.push({
          id: this.nextId++,
          kind: 'playerMeteor',
          x: mx,
          y: my,
          radius: 118,
          timer: 0.36 + i * 0.16,
          maxTimer: 0.36 + i * 0.16,
          active: false,
          damage: dmg * 2.15,
          tickTimer: 0,
          color: '#f43f5e',
        });
      }
      this.vfx.floatingText(cx, cy - 28, 'METEOR YAĞMURU!', '#fb923c', true, 17);
    } else if (this.hero.id === 'berserker') {
      // Ignis Ulti — Volkanik Gazap: seismic magma wave + 5s flaming shockwave axe buff!
      p.berserkTimer = 5.0;
      const rad = 250;
      this.vfx.shockwave(p.x, p.y, rad, '#f43f5e', 0.48, 8);
      this.vfx.shockwave(p.x, p.y, rad * 0.65, '#fde047', 0.36, 5);
      this.vfx.burst(p.x, p.y, 38, {
        color: ['#f43f5e', '#f97316', '#fde047'],
        speedMin: 110,
        speedMax: 360,
        sizeMin: 3,
        sizeMax: 7,
      });
      this.camera.addTrauma(0.55);
      this.camera.triggerFlash('#f43f5e', 0.22);
      this.enemyGrid.forEachInRadius(p.x, p.y, rad, (e) => {
        if (e.hp <= 0 || e.dead) return;
        const a = Math.atan2(e.y - p.y, e.x - p.x);
        this.damageEnemy(e, dmg * 2.8, Math.cos(a) * 520, Math.sin(a) * 520, false, 0, p.x, p.y);
      });
      this.breakableGrid.forEachInRadius(p.x, p.y, rad, (br) => {
        if (!br.broken && dist(p.x, p.y, br.x, br.y) <= rad) this.breakProp(br);
      });
      this.vfx.floatingText(p.x, p.y - 36, 'VOLKANİK GAZAP!', '#fb7185', true, 18);
    } else if (this.hero.id === 'archer') {
      // Lyra Ulti — Takımyıldız Yağmuru: piercing star volley + delayed homing starlight sparks!
      const count = 7;
      for (let i = 0; i < count; i++) {
        const a = p.aimAngle + (i - (count - 1) / 2) * 0.16;
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: true,
          x: p.x + Math.cos(a) * 22,
          y: p.y + Math.sin(a) * 22,
          vx: Math.cos(a) * 1120,
          vy: Math.sin(a) * 1120,
          radius: 10,
          damage: dmg * 1.7,
          color: '#38bdf8',
          coreColor: '#fde047',
          life: 1.05,
          maxLife: 1.05,
          pierce: 5,
          bonusCrit: 0.35,
          ignoreShield: true,
          hitIds: new Set(),
          trail: createTrailRing(7),
          kind: 'spear',
        });
      }
      this.pendingArcherSparks = {
        timer: 0.16,
        count: 8,
        damage: dmg * 1.15,
        angle: p.aimAngle,
      };
      this.vfx.shockwave(p.x, p.y, 120, '#38bdf8', 0.32, 5);
      this.camera.addTrauma(0.35);
      this.camera.triggerFlash('#38bdf8', 0.16);
      this.vfx.floatingText(p.x, p.y - 34, 'TAKIMYILDIZ YAĞMURU!', '#7dd3fc', true, 16);
    } else if (this.hero.id === 'engineer') {
      // Solon Ulti — Prizma Ağı: deploy upgraded Prism Turret + 3s lethal laser network linking all turrets!
      const rawTx = clamp(p.x + Math.cos(p.aimAngle) * 85, -this.arenaRadius + 90, this.arenaRadius - 90);
      const rawTy = clamp(p.y + Math.sin(p.aimAngle) * 85, -this.arenaRadius + 90, this.arenaRadius - 90);
      const pos = this.resolveObstacleCollision(rawTx, rawTy, 26);
      if (this.turrets.length >= 4) this.turrets.shift();
      this.turrets.push({
        id: this.nextId++,
        x: pos.x,
        y: pos.y,
        life: 15,
        maxLife: 15,
        fireTimer: 0.15,
        fireRate: 3.8,
        damage: dmg * 1.2,
        pierce: 2,
        range: 560,
        angle: p.aimAngle,
        evolved: true,
        color: '#34d399',
      });
      this.prismNetworkTimer = 3.0;
      this.prismNetworkTick = 0.05;
      this.vfx.shockwave(pos.x, pos.y, 130, '#34d399', 0.4, 5);
      this.camera.addTrauma(0.35);
      this.camera.triggerFlash('#34d399', 0.16);
      this.vfx.floatingText(pos.x, pos.y - 28, 'PRİZMA AĞI!', '#6ee7b7', true, 17);
    } else {
      // Kael Ulti — Tutulma Kesiği: 1.6s 65%-slow Shadow Domain + rapid criss-cross radiant cuts!
      p.speedBoostTimer = 2.4;
      this.shadowDomain = {
        x: p.x,
        y: p.y,
        radius: 295,
        timer: 1.6,
        maxTimer: 1.6,
        slashTimer: 0.06,
        slashesLeft: 8,
        damage: dmg * 1.35,
      };
      this.vfx.shockwave(p.x, p.y, 295, '#c084fc', 0.42, 6);
      this.camera.addTrauma(0.42);
      this.camera.triggerFlash('#c084fc', 0.2);
      this.vfx.floatingText(p.x, p.y - 34, 'TUTULMA KESİĞİ!', '#e879f9', true, 17);
    }
  }

  private updateDecoys(dt: number): void {
    for (let i = this.decoys.length - 1; i >= 0; i--) {
      const dec = this.decoys[i];
      dec.timer -= dt;
      // Softly draw nearby regular enemies toward decoy
      this.enemyGrid.forEachInRadius(dec.x, dec.y, 250, (e) => {
        if (e.hp <= 0 || e.dead || e.kind === 'boss' || e.introTimer > 0) return;
        const d = dist(e.x, e.y, dec.x, dec.y);
        if (d < 250 && d > 18) {
          const a = Math.atan2(dec.y - e.y, dec.x - e.x);
          e.x += Math.cos(a) * 105 * dt;
          e.y += Math.sin(a) * 105 * dt;
        }
      });
      if (dec.timer <= 0) {
        solarisAudio.playExplosion(false);
        this.vfx.shockwave(dec.x, dec.y, dec.radius, '#fbbf24', 0.36, 5);
        this.vfx.burst(dec.x, dec.y, 24, {
          color: ['#fde047', '#f97316', '#ffffff'],
          speedMin: 80,
          speedMax: 290,
        });
        this.enemyGrid.forEachInRadius(dec.x, dec.y, dec.radius, (e) => {
          if (e.hp <= 0 || e.dead) return;
          const a = Math.atan2(e.y - dec.y, e.x - dec.x);
          this.damageEnemy(e, dec.damage, Math.cos(a) * 320, Math.sin(a) * 320, false, 0.25, dec.x, dec.y);
        });
        this.decoys.splice(i, 1);
      }
    }
  }

  private updateShadowDomain(dt: number): void {
    const dom = this.shadowDomain;
    if (!dom) return;
    dom.timer -= dt;
    dom.slashTimer -= dt;

    // 65% slow on all enemies inside the Shadow Domain
    this.enemyGrid.forEachInRadius(dom.x, dom.y, dom.radius, (e) => {
      if (e.hp > 0 && !e.dead && e.introTimer <= 0) {
        e.slowTimer = Math.max(e.slowTimer, 0.45);
      }
    });

    if (dom.slashesLeft > 0 && dom.slashTimer <= 0) {
      dom.slashesLeft--;
      dom.slashTimer = 0.16;
      const buf = this.shadowDomainBuf;
      buf.length = 0;
      this.enemyGrid.forEachInRadius(dom.x, dom.y, dom.radius, (e) => {
        if (e.hp > 0 && !e.dead && e.introTimer <= 0 && e.phaseInvulnTimer <= 0) {
          buf.push(e);
        }
      });
      if (buf.length > 0) {
        const target = buf[dom.slashesLeft % buf.length];
        const a = Math.random() * TAU;
        const len = 82;
        this.vfx.lightning(
          target.x - Math.cos(a) * len,
          target.y - Math.sin(a) * len,
          target.x + Math.cos(a) * len,
          target.y + Math.sin(a) * len,
          '#e879f9',
          4.2,
        );
        solarisAudio.playHeroPrimary('reaper');
        this.enemyGrid.forEachInRadius(target.x, target.y, 105, (e) => {
          if (e.hp <= 0 || e.dead || e.introTimer > 0 || e.phaseInvulnTimer > 0) return;
          this.damageEnemy(e, dom.damage, 0, 0, false, 0.55, target.x, target.y, true);
        });
      }
    }

    if (dom.timer <= 0) {
      this.shadowDomain = null;
    }
  }

  private updatePrismNetwork(dt: number): void {
    this.prismLinks = [];
    if (this.prismNetworkTimer <= 0) return;
    this.prismNetworkTimer = Math.max(0, this.prismNetworkTimer - dt);

    // Build laser links between all active turrets (or player <-> turret if only 1 turret exists)
    if (this.turrets.length >= 2) {
      for (let i = 0; i < this.turrets.length; i++) {
        for (let j = i + 1; j < this.turrets.length; j++) {
          this.prismLinks.push({
            x1: this.turrets[i].x,
            y1: this.turrets[i].y,
            x2: this.turrets[j].x,
            y2: this.turrets[j].y,
          });
        }
      }
    } else if (this.turrets.length === 1) {
      this.prismLinks.push({
        x1: this.player.x,
        y1: this.player.y,
        x2: this.turrets[0].x,
        y2: this.turrets[0].y,
      });
    }

    this.prismNetworkTick -= dt;
    if (this.prismNetworkTick <= 0 && this.prismLinks.length > 0) {
      this.prismNetworkTick = 0.18;
      const tickDmg = this.hero.stats.damage * this.getDamageMultiplier() * 0.95;
      for (const link of this.prismLinks) {
        const minX = Math.min(link.x1, link.x2) - 16;
        const maxX = Math.max(link.x1, link.x2) + 16;
        const minY = Math.min(link.y1, link.y2) - 16;
        const maxY = Math.max(link.y1, link.y2) + 16;
        this.enemyGrid.forEachInRect(minX, minY, maxX, maxY, (e) => {
          if (e.hp <= 0 || e.dead) return;
          if (pointToSegmentDist(e.x, e.y, link.x1, link.y1, link.x2, link.y2) <= e.radius + 16) {
            this.damageEnemy(e, tickDmg, 0, 0, true, 0.15, (link.x1 + link.x2) * 0.5, (link.y1 + link.y2) * 0.5, true);
          }
        });
      }
    }
  }

  private updatePendingArcherSparks(dt: number): void {
    const req = this.pendingArcherSparks;
    if (!req) return;
    req.timer -= dt;
    if (req.timer <= 0) {
      this.pendingArcherSparks = null;
      const p = this.player;
      for (let i = 0; i < req.count; i++) {
        const a = req.angle + (i - (req.count - 1) / 2) * 0.42;
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: true,
          x: p.x + Math.cos(a) * 18,
          y: p.y + Math.sin(a) * 18,
          vx: Math.cos(a) * 580,
          vy: Math.sin(a) * 580,
          radius: 8,
          damage: req.damage,
          color: '#fde047',
          coreColor: '#ffffff',
          life: 2.2,
          maxLife: 2.2,
          pierce: 1,
          homing: true,
          bonusCrit: 0.25,
          hitIds: new Set(),
          trail: createTrailRing(7),
          kind: 'homing',
        });
      }
      solarisAudio.playShoot('auto');
    }
  }

  private updateBiomeHazards(dt: number): void {
    // Update active desert sandstorm
    if (this.sandstorm.active) {
      this.sandstorm.timer -= dt;
      if (this.sandstorm.timer <= 0) {
        this.sandstorm.active = false;
      }
    }
    if (this.isIntermission) return;

    // Endless rotates biome hazard style every 5 waves!
    const activeBiome: BiomeId =
      this.biome.id === 'endless'
        ? (['temple', 'desert', 'citadel', 'magma', 'void'] as BiomeId[])[
            Math.floor((this.wave - 1) / 5) % 5
          ]
        : this.biome.id;

    if (activeBiome === 'desert') {
      if (!this.sandstorm.active) {
        this.sandstorm.cooldown -= dt;
        if (this.sandstorm.cooldown <= 0) {
          const ang = Math.random() * TAU;
          this.sandstorm = {
            active: true,
            timer: 4.2,
            maxTimer: 4.2,
            dirX: Math.cos(ang),
            dirY: Math.sin(ang),
            cooldown: randRange(9.0, 12.5),
          };
          this.vfx.floatingText(this.player.x, this.player.y - 44, 'KUM FIRTINASI!', '#fb923c', true, 16);
        }
      }
      return;
    }

    if (activeBiome === 'magma') {
      this.magmaGeyserTimer -= dt;
      if (this.magmaGeyserTimer <= 0) {
        this.magmaGeyserTimer = randRange(3.8, 5.2);
        for (let i = 0; i < 2; i++) {
          const gx = clamp(this.player.x + randRange(-340, 340), -this.arenaRadius + 150, this.arenaRadius - 150);
          const gy = clamp(this.player.y + randRange(-260, 260), -this.arenaRadius + 150, this.arenaRadius - 150);
          this.hazards.push({
            id: this.nextId++,
            kind: 'magmaGeyser',
            x: gx,
            y: gy,
            radius: 90,
            timer: 1.15,
            maxTimer: 1.15,
            active: false,
            damage: Math.round(24 * this.difficulty.enemyDmgMult),
            tickTimer: 0,
            color: '#f97316',
          });
        }
      }
      return;
    }

    this.biomeHazardTimer -= dt;
    if (this.biomeHazardTimer > 0) return;

    if (activeBiome === 'temple') {
      this.biomeHazardTimer = randRange(5.8, 7.6);
      for (let i = 0; i < 2; i++) {
        const tx = clamp(this.player.x + randRange(-320, 320), -this.arenaRadius + 160, this.arenaRadius - 160);
        const ty = clamp(this.player.y + randRange(-250, 250), -this.arenaRadius + 160, this.arenaRadius - 160);
        this.hazards.push({
          id: this.nextId++,
          kind: 'templeBeam',
          x: tx,
          y: ty,
          radius: 86,
          timer: 1.2,
          maxTimer: 1.2,
          active: false,
          damage: Math.round(21 * this.difficulty.enemyDmgMult),
          tickTimer: 0,
          color: '#fde047',
        });
      }
    } else if (activeBiome === 'citadel') {
      this.biomeHazardTimer = randRange(5.4, 7.2);
      for (let i = 0; i < 2; i++) {
        const rx = clamp(this.player.x + randRange(-340, 340), -this.arenaRadius + 160, this.arenaRadius - 160);
        const ry = clamp(this.player.y + randRange(-260, 260), -this.arenaRadius + 160, this.arenaRadius - 160);
        this.hazards.push({
          id: this.nextId++,
          kind: 'shadowRift',
          x: rx,
          y: ry,
          radius: 102,
          timer: 1.15,
          maxTimer: 1.15,
          active: false,
          damage: Math.round(25 * this.difficulty.enemyDmgMult),
          tickTimer: 0,
          color: '#c084fc',
        });
      }
    } else if (activeBiome === 'void') {
      this.biomeHazardTimer = randRange(7.2, 9.6);
      const vx = clamp(this.player.x + randRange(-260, 260), -this.arenaRadius + 220, this.arenaRadius - 220);
      const vy = clamp(this.player.y + randRange(-220, 220), -this.arenaRadius + 220, this.arenaRadius - 220);
      this.hazards.push({
        id: this.nextId++,
        kind: 'voidAnomaly',
        x: vx,
        y: vy,
        radius: 215,
        timer: 3.2,
        maxTimer: 3.2,
        active: true,
        damage: Math.round(19 * this.difficulty.enemyDmgMult),
        tickTimer: 0,
        color: '#38bdf8',
      });
    }
  }

  private clearEnemyProjectilesInRadius(cx: number, cy: number, radius: number): void {
    const rSq = radius * radius;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      if (!pr.fromPlayer && !pr.dead) {
        const dx = pr.x - cx;
        const dy = pr.y - cy;
        if (dx * dx + dy * dy <= rSq) {
          this.vfx.burst(pr.x, pr.y, 4, { color: ['#fde047', '#ffffff'], speedMin: 30, speedMax: 90, sizeMin: 1.5, sizeMax: 3 });
          pr.dead = true;
          if (!this.inProjectileLoop) {
            const last = this.projectiles.length - 1;
            if (i !== last) this.projectiles[i] = this.projectiles[last];
            this.projectiles.pop();
          }
        }
      }
    }
  }

  private updateBoons(dt: number): void {
    const p = this.player;
    // Epic Boon: Güneş Bariyeri
    const shieldStacks = this.boons.get('shield_pulse') ?? 0;
    if (shieldStacks > 0) {
      this.shieldPulseTimer -= dt;
      if (this.shieldPulseTimer <= 0) {
        this.shieldPulseTimer = 12;
        const gain = 30 * shieldStacks;
        p.shield = Math.min(100, p.shield + gain);
        this.vfx.shockwave(p.x, p.y, 90, '#38bdf8', 0.3, 3);
        this.vfx.floatingText(p.x, p.y - 28, `+${gain} BARİYER`, '#38bdf8', true, 14);
      }
    }

    // Divine Boon: Ebedi Anka'nın Kalbi regen
    if (this.boons.has('divine_phoenix') && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + 6 * dt);
    }

    // Divine Boon: Tutulma Kıyameti (do NOT prime during wave intermission!)
    if (this.boons.has('divine_smite') && !this.isIntermission) {
      this.divineSmiteTimer -= dt;
      const targets = this.enemies.filter(
        (e) => e.hp > 0 && e.introTimer <= 0 && e.phaseInvulnTimer <= 0 && dist(p.x, p.y, e.x, e.y) < 760,
      );
      if (this.divineSmiteTimer <= 0 && targets.length > 0) {
        this.divineSmiteTimer = 5.5;
        solarisAudio.playExplosion(true);
        solarisAudio.playLightning();
        this.camera.addTrauma(0.45);
        this.camera.triggerFlash('#fef08a', 0.22);
        this.clearEnemyProjectilesInRadius(p.x, p.y, 700);
        const smiteDmg = 140 * this.getDamageMultiplier();
        for (const t of targets) {
          this.vfx.lightning(t.x, t.y - 420, t.x, t.y, '#fef08a', 4.5);
          this.vfx.shockwave(t.x, t.y, 95, '#fde047', 0.3, 4);
          this.damageEnemy(t, smiteDmg, 0, 0, false, 0, t.x, t.y, true);
        }
      }
    }
  }

  private updateSpells(dt: number): void {
    const p = this.player;
    const dmgMult = this.getDamageMultiplier();
    const haste = this.getHasteMultiplier();

    // 1. Orbitals (always rotate visually; bullet clear now has internal 0.45s cooldown so player still dashes!)
    const orb = this.spells.get('orbitals');
    if (orb) {
      const count = orb.evolved ? 6 : 1 + orb.level;
      const orbitRadius = orb.evolved ? 136 : 88 + orb.level * 9;
      const swiftBonus = 1 + (this.passives.get('swiftness') ?? 0) * 0.14;
      this.orbitalAngle += (orb.evolved ? 4.4 : 2.35 + orb.level * 0.28) * swiftBonus * dt;
      const orbDmg = (orb.evolved ? 52 : 18 + orb.level * 7) * dmgMult;
      const orbSize = orb.evolved ? 18 : 12 + orb.level * 0.9;

      for (let i = 0; i < count; i++) {
        const a = this.orbitalAngle + (i / count) * TAU;
        const ox = p.x + Math.cos(a) * orbitRadius;
        const oy = p.y + Math.sin(a) * orbitRadius;
        if (this.orbitalClearCd <= 0) {
          for (let k = this.projectiles.length - 1; k >= 0; k--) {
            const pr = this.projectiles[k];
            if (!pr.fromPlayer && !pr.dead && pr.kind !== 'sniperBeam' && dist(ox, oy, pr.x, pr.y) <= orbSize + pr.radius + 4) {
              this.vfx.burst(pr.x, pr.y, 5, { color: ['#fde047', '#ffffff'], speedMin: 40, speedMax: 120, sizeMin: 1.5, sizeMax: 3.5 });
              pr.dead = true;
              const last = this.projectiles.length - 1;
              if (k !== last) this.projectiles[k] = this.projectiles[last];
              this.projectiles.pop();
              this.orbitalClearCd = orb.evolved ? 0.24 : 0.45;
              break;
            }
          }
        }
        this.enemyGrid.forEachInRadius(ox, oy, orbSize, (e) => {
          if (e.hp <= 0 || e.dead || e.orbitHitCooldown > 0 || e.introTimer > 0 || e.phaseInvulnTimer > 0) return;
          e.orbitHitCooldown = orb.evolved ? 0.2 : 0.34;
          const pushAng = Math.atan2(e.y - p.y, e.x - p.x);
          this.damageEnemy(e, orbDmg, Math.cos(pushAng) * 210, Math.sin(pushAng) * 210, false, 0, ox, oy);
          if (orb.evolved) this.vfx.shockwave(ox, oy, 68, '#fbbf24', 0.22, 3);
        });
      }
    }

    // 5 (Passive Regen part of Sacred Aura always ticks gently)
    const aura = this.spells.get('aura');
    if (aura) {
      const regenPerSec = aura.evolved ? 4.5 : 0.4 + aura.level * 0.7;
      if (p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + regenPerSec * dt);
    }

    // Do NOT count down offensive auto-cast spell timers during wave intermission!
    if (this.isIntermission) return;

    // 2. Chain Lightning
    const chain = this.spells.get('chain');
    if (chain) {
      this.chainTimer -= dt * haste;
      if (this.chainTimer <= 0 && this.enemies.length > 0) {
        let first: EnemyEntity | null = null;
        let firstD = 520;
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.introTimer > 0 || e.phaseInvulnTimer > 0) continue;
          const d = dist(p.x, p.y, e.x, e.y);
          if (d < firstD) {
            firstD = d;
            first = e;
          }
        }
        if (first) {
          this.chainTimer = chain.evolved ? 1.05 : Math.max(1.15, 2.35 - chain.level * 0.22);
          const maxBounces = chain.evolved ? 8 : 2 + chain.level;
          const chainDmg = (chain.evolved ? 68 : 26 + chain.level * 8) * dmgMult;
          const hit = new Set<number>();
          let currX = p.x;
          let currY = p.y;
          let target: EnemyEntity | null = first;

          for (let b = 0; b < maxBounces && target; b++) {
            hit.add(target.id);
            this.vfx.lightning(currX, currY, target.x, target.y, chain.evolved ? '#fef08a' : '#fde047', chain.evolved ? 4 : 2.6);
            target.slowTimer = Math.max(target.slowTimer, chain.evolved ? 1.0 : 0.45);
            this.damageEnemy(target, chainDmg, 0, 0, false, 0, currX, currY, true);
            if (chain.evolved) this.vfx.shockwave(target.x, target.y, 58, '#fde047', 0.18, 2.5);
            currX = target.x;
            currY = target.y;

            let nextTarget: EnemyEntity | null = null;
            let bestD = 320;
            for (const e of this.enemies) {
              if (hit.has(e.id) || e.hp <= 0 || e.introTimer > 0 || e.phaseInvulnTimer > 0) continue;
              const d = dist(currX, currY, e.x, e.y);
              if (d < bestD) {
                bestD = d;
                nextTarget = e;
              }
            }
            target = nextTarget;
          }
          solarisAudio.playLightning();
        }
      }
    }

    // 3. Solar Nova
    const nova = this.spells.get('nova');
    if (nova) {
      this.novaTimer -= dt * haste;
      if (this.novaTimer <= 0) {
        const radius = nova.evolved ? 300 : 172 + nova.level * 22;
        let hasNovaTarget = false;
        this.enemyGrid.forEachInRadius(p.x, p.y, radius, (e) => {
          if (e.hp > 0 && !e.dead && e.introTimer <= 0 && e.phaseInvulnTimer <= 0) {
            hasNovaTarget = true;
            return false;
          }
        });
        if (hasNovaTarget) {
          this.novaTimer = nova.evolved ? 2.6 : Math.max(2.4, 4.3 - nova.level * 0.34);
          const novaDmg = (nova.evolved ? 88 : 32 + nova.level * 11) * dmgMult;
          solarisAudio.playExplosion(nova.evolved);
          this.vfx.shockwave(p.x, p.y, radius, nova.evolved ? '#f97316' : '#fb923c', 0.45, 6);
          if (nova.level >= 3 || nova.evolved) {
            this.clearEnemyProjectilesInRadius(p.x, p.y, nova.evolved ? radius * 0.85 : radius * 0.65);
          }
          if (nova.evolved) {
            this.vfx.shockwave(p.x, p.y, radius * 0.68, '#fde047', 0.35, 4);
            this.hazards.push({
              id: this.nextId++,
              kind: 'playerBurn',
              x: p.x,
              y: p.y,
              radius: radius * 0.65,
              timer: 2.8,
              maxTimer: 2.8,
              active: true,
              damage: novaDmg * 0.18,
              tickTimer: 0.25,
              color: '#f97316',
            });
          }
          this.enemyGrid.forEachInRadius(p.x, p.y, radius, (e) => {
            if (e.hp <= 0 || e.dead) return;
            const ang = Math.atan2(e.y - p.y, e.x - p.x);
            this.damageEnemy(e, novaDmg, Math.cos(ang) * 340, Math.sin(ang) * 340, false, 0, p.x, p.y);
          });
        }
      }
    }

    // 4. Homing Light Arrows
    const homing = this.spells.get('homing');
    if (homing) {
      this.homingTimer -= dt * haste;
      if (this.homingTimer <= 0 && this.enemies.some((e) => e.introTimer <= 0 && e.phaseInvulnTimer <= 0 && dist(p.x, p.y, e.x, e.y) < 760)) {
        this.homingTimer = homing.evolved ? 0.9 : Math.max(0.95, 1.85 - homing.level * 0.15);
        const count = homing.evolved ? 6 : 1 + homing.level;
        const hDmg = (homing.evolved ? 48 : 22 + homing.level * 7) * dmgMult;
        solarisAudio.playShoot('auto');
        for (let i = 0; i < count; i++) {
          const a = p.aimAngle + (i - (count - 1) / 2) * 0.34;
          this.projectiles.push({
            id: this.nextId++,
            fromPlayer: true,
            x: p.x,
            y: p.y,
            vx: Math.cos(a) * 520,
            vy: Math.sin(a) * 520,
            radius: homing.evolved ? 10 : 8,
            damage: hDmg,
            color: homing.evolved ? '#fde047' : '#38bdf8',
            coreColor: '#ffffff',
            life: 2.3,
            maxLife: 2.3,
            pierce: homing.evolved ? 4 : homing.level >= 3 ? 2 : 1,
            hitIds: new Set(),
            homing: true,
            bonusCrit: homing.evolved ? 0.3 : 0.15,
            trail: createTrailRing(7),
            kind: 'homing',
          });
        }
      }
    }

    // 5. Sacred Aura damage tick
    if (aura) {
      this.auraTickTimer -= dt * haste;
      if (this.auraTickTimer <= 0) {
        this.auraTickTimer = aura.evolved ? 0.24 : 0.35;
        const radius = aura.evolved ? 196 : 110 + aura.level * 17;
        const aDmg = (aura.evolved ? 26 : 10 + aura.level * 4) * dmgMult;
        this.enemyGrid.forEachInRadius(p.x, p.y, radius, (e) => {
          if (e.hp <= 0 || e.dead || e.introTimer > 0 || e.phaseInvulnTimer > 0) return;
          e.slowTimer = Math.max(e.slowTimer, 0.65);
          const killed = this.damageEnemy(e, aDmg, 0, 0, true, 0, p.x, p.y, true);
          if (killed && aura.evolved) p.hp = Math.min(p.maxHp, p.hp + 2);
        });
      }
    }

    // 6. Meteor Call
    const meteor = this.spells.get('meteor');
    if (meteor) {
      this.meteorTimer -= dt * haste;
      if (this.meteorTimer <= 0 && this.enemies.length > 0) {
        const targets = this.findDensestTargets(meteor.evolved ? 3 : meteor.level >= 3 ? 2 : 1);
        if (targets.length > 0) {
          this.meteorTimer = meteor.evolved ? 2.3 : Math.max(2.5, 4.1 - meteor.level * 0.3);
          const mDmg = (meteor.evolved ? 102 : 48 + meteor.level * 15) * dmgMult;
          const radius = meteor.evolved ? 145 : 94 + meteor.level * 11;
          targets.forEach((pos, idx) => {
            this.hazards.push({
              id: this.nextId++,
              kind: 'playerMeteor',
              x: pos.x,
              y: pos.y,
              radius,
              timer: 0.48 + idx * 0.14,
              maxTimer: 0.48 + idx * 0.14,
              active: false,
              damage: mDmg,
              tickTimer: 0,
              color: '#f43f5e',
            });
          });
        }
      }
    }

    // 7. ARCANE: Black Hole (Kara Delik / Olay Ufku)
    const bh = this.spells.get('blackhole');
    if (bh) {
      this.blackHoleTimer -= dt * haste;
      if (this.blackHoleTimer <= 0 && this.enemies.length > 0) {
        const targets = this.findDensestTargets(1);
        if (targets.length > 0) {
          this.blackHoleTimer = bh.evolved ? 4.2 : Math.max(4.4, 6.2 - bh.level * 0.3);
          const dur = bh.evolved ? 3.8 : 2.4 + bh.level * 0.25;
          this.blackHoles.push({
            id: this.nextId++,
            x: targets[0].x,
            y: targets[0].y,
            radius: bh.evolved ? 210 : 125 + bh.level * 14,
            life: dur,
            maxLife: dur,
            damage: (bh.evolved ? 38 : 14 + bh.level * 5) * dmgMult,
            tickTimer: 0.2,
            evolved: bh.evolved,
            swallowBullets: bh.level >= 3 || bh.evolved,
          });
          solarisAudio.playShoot('plasma');
        }
      }
    }

    // 8. ARCANE: Solar Laser (Solar Lazer / Hiper Işın)
    const laser = this.spells.get('laser');
    if (laser) {
      if (this.laserActiveTimer > 0) {
        this.laserActiveTimer -= dt;
        const rotSpeed = laser.evolved ? 2.4 : 1.55 + laser.level * 0.16;
        this.laserAngle += rotSpeed * dt;
        this.laserTickTimer -= dt;
        if (this.laserTickTimer <= 0) {
          this.laserTickTimer = 0.12;
          const beamLen = laser.evolved ? 420 : 240 + laser.level * 30;
          const beamDmg = (laser.evolved ? 34 : 14 + laser.level * 4.5) * dmgMult;
          const beams = laser.evolved ? [this.laserAngle, this.laserAngle + Math.PI] : [this.laserAngle];
          for (const a of beams) {
            const bx = p.x + Math.cos(a) * beamLen;
            const by = p.y + Math.sin(a) * beamLen;
            const pad = laser.evolved ? 20 : 14;
            const minX = Math.min(p.x, bx) - pad;
            const maxX = Math.max(p.x, bx) + pad;
            const minY = Math.min(p.y, by) - pad;
            const maxY = Math.max(p.y, by) + pad;
            this.enemyGrid.forEachInRect(minX, minY, maxX, maxY, (e) => {
              if (e.hp <= 0 || e.dead) return;
              if (pointToSegmentDist(e.x, e.y, p.x, p.y, bx, by) <= e.radius + pad) {
                this.damageEnemy(e, beamDmg, 0, 0, true);
              }
            });
          }
        }
      } else {
        this.laserCooldown -= dt * haste;
        if (this.laserCooldown <= 0) {
          this.laserActiveTimer = laser.evolved ? 4.8 : 2.1 + laser.level * 0.35;
          this.laserCooldown = laser.evolved ? 0.8 : Math.max(1.6, 3.6 - laser.level * 0.35);
          this.laserAngle = p.aimAngle;
          solarisAudio.playLightning();
        }
      }
    }

    // 9. ARCANE: Phoenix Companion (Anka Kuşu / Ebedi Anka)
    const phx = this.spells.get('phoenix');
    if (phx) {
      const desiredCount = phx.evolved ? 2 : phx.level >= 4 ? 2 : 1;
      while (this.phoenixes.length < desiredCount) {
        this.phoenixes.push({
          x: p.x + randRange(-40, 40),
          y: p.y + randRange(-40, 40),
          vx: 260,
          vy: 0,
          angle: 0,
          trail: createTrailRing(12),
          hitCooldowns: new Map(),
          evolved: phx.evolved,
        });
      }
      for (const bird of this.phoenixes) bird.evolved = phx.evolved;
    }

    // 10. ARCANE: Solar Turret (Güneş Kulesi / Prizma Bataryası)
    const tur = this.spells.get('turret');
    if (tur) {
      this.turretSpawnTimer -= dt * haste;
      const maxTurrets = tur.evolved ? 3 : tur.level >= 3 ? 2 : 1;
      if (this.turretSpawnTimer <= 0 && this.turrets.length < maxTurrets + (this.hero.id === 'engineer' ? 1 : 0)) {
        this.turretSpawnTimer = tur.evolved ? 4.0 : 5.5;
        const a = Math.random() * TAU;
        const tx = clamp(p.x + Math.cos(a) * 110, -this.arenaRadius + 90, this.arenaRadius - 90);
        const ty = clamp(p.y + Math.sin(a) * 110, -this.arenaRadius + 90, this.arenaRadius - 90);
        this.turrets.push({
          id: this.nextId++,
          x: tx,
          y: ty,
          life: tur.evolved ? 15 : 11,
          maxLife: tur.evolved ? 15 : 11,
          fireTimer: 0.2,
          fireRate: tur.evolved ? 4.8 : 2.3 + tur.level * 0.4,
          damage: (tur.evolved ? 42 : 18 + tur.level * 6) * dmgMult,
          pierce: tur.evolved ? 3 : tur.level >= 4 ? 2 : 0,
          range: tur.evolved ? 620 : 420 + tur.level * 35,
          angle: 0,
          evolved: tur.evolved,
          color: tur.evolved ? '#fde047' : '#34d399',
        });
        this.vfx.shockwave(tx, ty, 75, tur.evolved ? '#fde047' : '#34d399', 0.3, 3);
      }
    }
  }

  private updateBlackHoles(dt: number): void {
    for (let i = this.blackHoles.length - 1; i >= 0; i--) {
      const bh = this.blackHoles[i];
      bh.life -= dt;

      if (bh.swallowBullets) {
        this.clearEnemyProjectilesInRadius(bh.x, bh.y, bh.radius * 0.9);
      }

      // Gravitational pull on enemies
      this.enemyGrid.forEachInRadius(bh.x, bh.y, bh.radius, (e) => {
        if (e.hp <= 0 || e.dead) return;
        const d = dist(bh.x, bh.y, e.x, e.y);
        if (d < bh.radius && d > 8) {
          const pullStr = (e.kind === 'boss' ? 80 : 340) * (1 - d / bh.radius + 0.35);
          const ang = Math.atan2(bh.y - e.y, bh.x - e.x);
          e.x += Math.cos(ang) * pullStr * dt;
          e.y += Math.sin(ang) * pullStr * dt;
        }
      });

      bh.tickTimer -= dt;
      if (bh.tickTimer <= 0) {
        bh.tickTimer = 0.28;
        this.enemyGrid.forEachInRadius(bh.x, bh.y, bh.radius * 0.85, (e) => {
          if (e.hp <= 0 || e.dead) return;
          this.damageEnemy(e, bh.damage, 0, 0, true);
        });
      }

      if (bh.life <= 0) {
        // Collapse implosion explosion!
        solarisAudio.playExplosion(bh.evolved);
        this.vfx.shockwave(bh.x, bh.y, bh.radius, '#c084fc', 0.4, 6);
        this.vfx.burst(bh.x, bh.y, 24, { color: ['#a855f7', '#fde047', '#ffffff'], speedMin: 90, speedMax: 300 });
        this.enemyGrid.forEachInRadius(bh.x, bh.y, bh.radius, (e) => {
          if (e.hp <= 0 || e.dead) return;
          this.damageEnemy(e, bh.damage * (bh.evolved ? 4.5 : 2.6), 0, 0);
        });
        this.blackHoles.splice(i, 1);
      }
    }
  }

  private updateTurrets(dt: number): void {
    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const t = this.turrets[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.turrets.splice(i, 1);
        continue;
      }
      t.fireTimer -= dt;
      if (t.fireTimer <= 0 && this.enemies.length > 0 && !this.isIntermission) {
        let best: EnemyEntity | null = null;
        let bestD = t.range;
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.introTimer > 0 || e.phaseInvulnTimer > 0) continue;
          const d = dist(t.x, t.y, e.x, e.y);
          if (d < bestD) {
            bestD = d;
            best = e;
          }
        }
        if (best) {
          const isLinked =
            this.hero.id === 'engineer' && dist(this.player.x, this.player.y, t.x, t.y) <= 245;
          const rateBoost = isLinked ? 1.25 : 1;
          t.fireTimer = 1 / (t.fireRate * rateBoost);
          t.angle = Math.atan2(best.y - t.y, best.x - t.x);
          this.projectiles.push({
            id: this.nextId++,
            fromPlayer: true,
            x: t.x + Math.cos(t.angle) * 16,
            y: t.y + Math.sin(t.angle) * 16,
            vx: Math.cos(t.angle) * 860,
            vy: Math.sin(t.angle) * 860,
            radius: t.evolved ? 9 : 7,
            damage: t.damage,
            color: t.color,
            coreColor: '#ffffff',
            life: 0.85,
            maxLife: 0.85,
            pierce: t.pierce,
            hitIds: new Set(),
            trail: createTrailRing(7),
            kind: 'spear',
          });
        }
      }
    }
  }

  private updatePhoenixes(dt: number): void {
    const phxSpell = this.spells.get('phoenix');
    if (!phxSpell || this.phoenixes.length === 0) return;
    const dmg = (phxSpell.evolved ? 72 : 30 + phxSpell.level * 11) * this.getDamageMultiplier();
    const speed = phxSpell.evolved ? 520 : 350 + phxSpell.level * 30;

    for (const bird of this.phoenixes) {
      for (const [eid, cd] of bird.hitCooldowns.entries()) {
        if (cd - dt <= 0) bird.hitCooldowns.delete(eid);
        else bird.hitCooldowns.set(eid, cd - dt);
      }

      // Steer toward closest enemy within 700px of player, or orbit player gracefully
      let targetX = this.player.x + Math.cos(this.elapsed * 2.1) * 140;
      let targetY = this.player.y + Math.sin(this.elapsed * 2.1) * 140;
      let best: EnemyEntity | null = null;
      let bestD = 720;
      for (const e of this.enemies) {
        if (bird.hitCooldowns.has(e.id) || e.introTimer > 0 || e.phaseInvulnTimer > 0) continue;
        const d = dist(bird.x, bird.y, e.x, e.y);
        if (d < bestD && dist(this.player.x, this.player.y, e.x, e.y) < 820) {
          bestD = d;
          best = e;
        }
      }
      if (best) {
        targetX = best.x;
        targetY = best.y;
      }

      const desired = Math.atan2(targetY - bird.y, targetX - bird.x);
      bird.angle += angleDiff(bird.angle, desired) * Math.min(1, 7.5 * dt);
      bird.vx = Math.cos(bird.angle) * speed;
      bird.vy = Math.sin(bird.angle) * speed;
      bird.x += bird.vx * dt;
      bird.y += bird.vy * dt;

      pushTrailPoint(bird.trail, bird.x, bird.y);

      if (Math.random() < 0.45) {
        this.vfx.emit({
          x: bird.x,
          y: bird.y,
          vx: randRange(-30, 30),
          vy: randRange(-30, 30),
          size: bird.evolved ? 5 : 3.5,
          color: bird.evolved ? '#fde047' : '#fb923c',
          maxLife: 0.35,
          shape: 'spark',
        });
      }

      this.enemyGrid.forEachInRadius(bird.x, bird.y, bird.evolved ? 34 : 24, (e) => {
        if (e.hp <= 0 || e.dead || bird.hitCooldowns.has(e.id)) return;
        bird.hitCooldowns.set(e.id, 0.55);
        this.damageEnemy(e, dmg, bird.vx * 0.35, bird.vy * 0.35);
        if (phxSpell.level >= 3 || bird.evolved) {
          this.vfx.shockwave(bird.x, bird.y, bird.evolved ? 95 : 65, '#fb923c', 0.25, 3);
        }
        if (bird.evolved) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
        }
      });
    }
  }

  private findDensestTargets(count: number): { x: number; y: number }[] {
    const candidates = this.enemies.filter(
      (e) => e.hp > 0 && e.introTimer <= 0 && e.phaseInvulnTimer <= 0 && dist(this.player.x, this.player.y, e.x, e.y) < 780,
    );
    if (candidates.length === 0) return [];
    const scored = candidates.map((e) => {
      let score = e.kind === 'boss' ? 12 : e.kind === 'elite' ? 5 : 1;
      for (const other of candidates) {
        if (other.id !== e.id && dist(e.x, e.y, other.x, other.y) < 150) score++;
      }
      return { e, score };
    });
    scored.sort((a, b) => b.score - a.score);
    const chosen: { x: number; y: number }[] = [];
    for (const item of scored) {
      if (chosen.length >= count) break;
      if (!chosen.some((c) => dist(c.x, c.y, item.e.x, item.e.y) < 130) || chosen.length === 0) {
        chosen.push({ x: item.e.x, y: item.e.y });
      }
    }
    return chosen;
  }

  private updateWaveSpawning(dt: number): void {
    if (this.bossDeathSeq) return;

    if (this.isIntermission) {
      this.intermissionTimer -= dt;
      if (this.intermissionTimer <= 0) this.startWave(this.wave + 1);
      return;
    }

    if (this.waveEnemiesToSpawn > 0 && this.enemies.length < this.waveMaxConcurrent) {
      this.waveSpawnTimer -= dt;
      if (this.waveSpawnTimer <= 0) {
        const batch = this.isWaveBoss
          ? 1
          : Math.min(
              this.waveEnemiesToSpawn,
              this.wave >= 4 ? 3 : this.wave >= 2 ? 2 : this.waveEnemiesToSpawn < this.waveEnemiesTotal * 0.5 ? 2 : 1,
            );
        this.waveSpawnTimer = this.isWaveBoss
          ? 4.2
          : Math.max(0.32, (0.94 - this.wave * 0.048) / Math.sqrt(this.difficulty.spawnCountMult));
        const scale = this.getWaveStatScale();
        for (let i = 0; i < batch; i++) {
          this.spawnRegularEnemy(scale);
          this.waveEnemiesToSpawn--;
        }
      }
    }

    if (
      this.waveElitesPending > 0 &&
      this.waveEnemiesToSpawn <= Math.floor(this.waveEnemiesTotal * 0.55)
    ) {
      this.waveElitesPending--;
      this.spawnElite();
    }

    if (this.waveEnemiesToSpawn === 0 && this.waveElitesPending === 0 && this.enemies.length === 0) {
      if (this.biome.totalWaves > 0 && this.wave >= this.biome.totalWaves) {
        this.finishRun(true);
        return;
      }
      this.enterWaveIntermission();
    }

    if (!this.shrine) {
      this.shrineTimer -= dt;
      if (this.shrineTimer <= 0) {
        this.shrineTimer = 42;
        const a = Math.random() * TAU;
        const r = randRange(380, Math.min(960, this.arenaRadius * 0.52));
        const rawX = clamp(this.player.x + Math.cos(a) * r, -this.arenaRadius + 240, this.arenaRadius - 240);
        const rawY = clamp(this.player.y + Math.sin(a) * r, -this.arenaRadius + 240, this.arenaRadius - 240);
        const pos = this.resolveObstacleCollision(rawX, rawY, 96);
        this.shrine = {
          x: pos.x,
          y: pos.y,
          radius: 84,
          progress: 0,
          active: true,
          pulse: 0,
        };
        this.showBanner('GÜNEŞ SUNAĞI BELİRDİ', 'Altın oku takip et ve ödülü kap!', 2.6);
      }
    }
  }

  private enterWaveIntermission(): void {
    this.isIntermission = true;
    this.intermissionTimer = 2.6;
    for (const pk of this.pickups) {
      if (pk.kind.startsWith('xp') || pk.kind === 'essence') pk.magnetized = true;
    }
    // Reduced free between-wave healing (4% instead of 10%) so dodging & sustain matter!
    const waveHeal = Math.max(4, Math.round(this.player.maxHp * 0.04));
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + waveHeal);
    this.vfx.floatingText(this.player.x, this.player.y - 34, `+${waveHeal} DALGA ŞİFASI`, '#34d399', true, 14);
    solarisAudio.playXpPickup(15);

    const nextWave = this.wave + 1;
    const nextIsBoss = nextWave % this.biome.bossEveryWaves === 0;
    this.showBanner(
      `DALGA ${this.wave} TEMİZLENDİ!`,
      nextIsBoss ? `Dikkat! Dalga ${nextWave}: BOSS YAKLAŞIYOR!` : `Dalga ${nextWave} başlıyor...`,
      2.3,
    );
  }

  private getSpawnPos(): { x: number; y: number } {
    const a = Math.random() * TAU;
    const r = randRange(580, 810);
    let x = this.player.x + Math.cos(a) * r;
    let y = this.player.y + Math.sin(a) * r;
    const d = Math.hypot(x, y);
    const maxR = this.arenaRadius - 80;
    if (d > maxR) {
      x = (x / d) * maxR;
      y = (y / d) * maxR;
    }
    return this.resolveObstacleCollision(x, y, 28);
  }

  private spawnRegularEnemy(scale: number): void {
    const pos = this.getSpawnPos();
    const roll = Math.random();
    let kind: EnemyKind = 'wisp';

    if (this.wave >= 4 && roll < 0.11) kind = 'charger';
    else if (this.wave >= 3 && roll < 0.22) kind = 'acolyte';
    else if (this.wave >= 2 && roll < 0.34) kind = 'sniper';
    else if (this.wave >= 2 && roll < 0.46) kind = 'sentinel';
    else if (this.wave >= 2 && roll < 0.58) kind = 'volatile';
    else if (this.wave >= 3 && roll < 0.68) kind = 'caster';
    else if (this.wave >= 2 && roll < 0.78) kind = 'brute';
    else if (roll < 0.45) kind = 'stalker';
    else if (this.wave === 1 && roll > 0.88) kind = 'volatile';

    const specs: Record<
      Exclude<EnemyKind, 'elite' | 'boss'>,
      { hp: number; spd: number; r: number; dmg: number; c: string; core: string; xp: number }
    > = {
      wisp: { hp: 44, spd: 152, r: 13, dmg: 11, c: '#a855f7', core: '#f3e8ff', xp: 11 },
      stalker: { hp: 72, spd: 170, r: 16, dmg: 14, c: '#f43f5e', core: '#ffe4e6', xp: 14 },
      brute: { hp: 175, spd: 96, r: 24, dmg: 22, c: '#ea580c', core: '#fef08a', xp: 22 },
      caster: { hp: 82, spd: 115, r: 16, dmg: 16, c: '#8b5cf6', core: '#f472b6', xp: 18 },
      charger: { hp: 116, spd: 136, r: 18, dmg: 21, c: '#e11d48', core: '#fde047', xp: 20 },
      sniper: { hp: 74, spd: 112, r: 15, dmg: 24, c: '#ef4444', core: '#fef08a', xp: 20 },
      sentinel: { hp: 155, spd: 108, r: 21, dmg: 18, c: '#0ea5e9', core: '#e0f2fe', xp: 22 },
      volatile: { hp: 52, spd: 196, r: 14, dmg: 26, c: '#f97316', core: '#fef08a', xp: 15 },
      acolyte: { hp: 92, spd: 118, r: 17, dmg: 14, c: '#c084fc', core: '#fae8ff', xp: 22 },
    };

    const spec = specs[kind as Exclude<EnemyKind, 'elite' | 'boss'>];
    const hp = Math.round(spec.hp * scale * this.difficulty.enemyHpMult);
    const dmg = Math.max(11, Math.round(spec.dmg * 1.32 * (0.88 + scale * 0.24) * this.difficulty.enemyDmgMult));
    const angToPlayer = Math.atan2(this.player.y - pos.y, this.player.x - pos.x);

    const spawned: EnemyEntity = {
      id: this.nextId++,
      kind,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      radius: spec.r,
      hp,
      maxHp: hp,
      speed: spec.spd * this.difficulty.enemySpeedMult * (0.94 + Math.random() * 0.12),
      damage: dmg,
      color: spec.c,
      coreColor: spec.core,
      xpValue: Math.round(spec.xp * this.getWaveXpMultiplier()),
      essenceChance: kind === 'brute' || kind === 'sentinel' || kind === 'acolyte' ? 0.08 : 0.03,
      hitFlash: 0,
      slowTimer: 0,
      animPhase: Math.random() * TAU,
      attackTimer: kind === 'sniper' ? randRange(1.4, 2.2) : randRange(1.5, 2.8),
      state: 'chase',
      stateTimer: 0,
      targetAngle: angToPlayer,
      facingAngle: angToPlayer,
      bossPhase: 1,
      bossPatternIdx: 0,
      orbitHitCooldown: 0,
      introTimer: 0,
      phaseInvulnTimer: 0,
      sealStacks: 0,
      buffTimer: 0,
      chainDashRemaining: 0,
      spiralShotsLeft: 0,
      spiralAngle: 0,
      primedExplode: false,
    };
    this.enemies.push(spawned);
    this.enemyGrid.insert(spawned);
  }

  private spawnElite(): void {
    const pos = this.getSpawnPos();
    const scale = this.getWaveStatScale();
    const hp = Math.round(520 * scale * this.difficulty.enemyHpMult);
    const angToPlayer = Math.atan2(this.player.y - pos.y, this.player.x - pos.x);
    const elite: EnemyEntity = {
      id: this.nextId++,
      kind: 'elite',
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      radius: 30,
      hp,
      maxHp: hp,
      speed: 126 * this.difficulty.enemySpeedMult,
      damage: Math.round(32 * (0.88 + scale * 0.2) * this.difficulty.enemyDmgMult),
      color: '#fbbf24',
      coreColor: '#c084fc',
      xpValue: Math.round(62 * this.getWaveXpMultiplier()),
      essenceChance: 1,
      hitFlash: 0,
      slowTimer: 0,
      animPhase: 0,
      attackTimer: 2.1,
      state: 'chase',
      stateTimer: 0,
      targetAngle: angToPlayer,
      facingAngle: angToPlayer,
      bossPhase: 1,
      bossPatternIdx: 0,
      orbitHitCooldown: 0,
      introTimer: 0,
      phaseInvulnTimer: 0,
      sealStacks: 0,
      buffTimer: 0,
      chainDashRemaining: 0,
      spiralShotsLeft: 0,
      spiralAngle: 0,
      primedExplode: false,
    };
    this.enemies.push(elite);
    this.enemyGrid.insert(elite);
    this.vfx.shockwave(pos.x, pos.y, 130, '#c084fc', 0.5, 4);
  }

  private spawnBoss(bossType: 'malakor' | 'azrath' | 'noctis', scale: number, angleOffset = 0): void {
    const meta = {
      malakor: { name: 'MALAKOR', title: 'Karanlık Rahip', hp: 6400, color: '#a855f7', core: '#fde047', speed: 120 },
      azrath: { name: 'AZRATH', title: 'Güneş Yutan', hp: 9200, color: '#f97316', core: '#fef08a', speed: 136 },
      noctis: { name: 'NOCTIS', title: 'Tutulma Hükümdarı', hp: 13500, color: '#e879f9', core: '#fbbf24', speed: 132 },
    }[bossType];
    this.bossRecentDmg = 0;

    // Spawn at clearly visible distance (~315 px) and safely outside stone pillars!
    const ang = Math.atan2(-this.player.y, -this.player.x) + angleOffset;
    const rawX = clamp(this.player.x + Math.cos(ang) * 320, -this.arenaRadius + 240, this.arenaRadius - 240);
    const rawY = clamp(this.player.y + Math.sin(ang) * 320, -this.arenaRadius + 240, this.arenaRadius - 240);
    const pos = this.resolveObstacleCollision(rawX, rawY, 54);
    const maxHp = Math.round(meta.hp * scale);

    const boss: EnemyEntity = {
      id: this.nextId++,
      kind: 'boss',
      bossType,
      name: meta.name,
      title: meta.title,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      radius: 48,
      hp: maxHp,
      maxHp,
      speed: meta.speed * this.difficulty.enemySpeedMult,
      damage: Math.round(34 * Math.sqrt(scale) * this.difficulty.enemyDmgMult),
      color: meta.color,
      coreColor: meta.core,
      xpValue: Math.round(200 * this.getWaveXpMultiplier()),
      essenceChance: 1,
      hitFlash: 0,
      slowTimer: 0,
      animPhase: 0,
      attackTimer: 1.5,
      state: 'intro',
      stateTimer: 2.2,
      targetAngle: ang + Math.PI,
      facingAngle: ang + Math.PI,
      bossPhase: 1,
      bossPatternIdx: 0,
      orbitHitCooldown: 0,
      introTimer: 2.2,
      phaseInvulnTimer: 0,
      sealStacks: 0,
      buffTimer: 0,
      chainDashRemaining: 0,
      spiralShotsLeft: 0,
      spiralAngle: 0,
      primedExplode: false,
    };
    this.enemies.push(boss);
    this.enemyGrid.insert(boss);

    this.bossIntroFocusTimer = 1.95;
    solarisAudio.setMusicMode('boss');
    solarisAudio.playBossHorn();
    this.camera.addTrauma(0.6);
    this.camera.triggerFlash(meta.color, 0.25);
    this.vfx.shockwave(pos.x, pos.y, 340, meta.color, 0.8, 7);
    if (angleOffset === 0) {
      this.showBanner(`DALGA ${this.wave} • ${meta.name}`, `${meta.title} Tutulmadan Yükseliyor!`, 3.4);
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    this.acolyteLinks.length = 0;

    // Rebuild Acolyte energy tethers before movement using spatial grid
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const ac = list[i];
      if (ac.hp <= 0 || ac.dead || ac.kind !== 'acolyte') continue;
      let linked = 0;
      this.enemyGrid.forEachInRadius(ac.x, ac.y, 270, (ally) => {
        if (ally.hp <= 0 || ally.dead || ally.id === ac.id || ally.kind === 'acolyte' || ally.kind === 'boss') return;
        if (dist(ac.x, ac.y, ally.x, ally.y) <= 270) {
          ally.buffTimer = Math.max(ally.buffTimer, 0.35);
          ally.buffSourceId = ac.id;
          this.acolyteLinks.push({ x1: ac.x, y1: ac.y, x2: ally.x, y2: ally.y });
          linked++;
          if (linked >= 3) return false;
        }
      });
    }

    this.inEnemyLoop = true;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (!e || e.dead || e.hp <= 0) continue;
      e.animPhase += dt * 5.2;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.orbitHitCooldown > 0) e.orbitHitCooldown = Math.max(0, e.orbitHitCooldown - dt);
      if (e.buffTimer > 0) e.buffTimer = Math.max(0, e.buffTimer - dt);

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const angToPlayer = Math.atan2(dy, dx);

      // Boss intro / phase shift invulnerability freeze
      if (e.introTimer > 0) {
        e.introTimer = Math.max(0, e.introTimer - dt);
        e.facingAngle = angToPlayer;
        if (e.introTimer <= 0) {
          e.state = 'chase';
          e.attackTimer = 0.85;
          this.vfx.shockwave(e.x, e.y, 280, e.color, 0.55, 6);
          this.camera.addTrauma(0.35);
        }
        continue;
      }
      if (e.phaseInvulnTimer > 0) {
        e.phaseInvulnTimer = Math.max(0, e.phaseInvulnTimer - dt);
        e.vx *= 0.85;
        e.vy *= 0.85;
        if (e.phaseInvulnTimer <= 0) {
          e.state = 'chase';
          e.attackTimer = 0.55;
        }
        continue;
      }

      const inShadowDomain =
        this.shadowDomain !== null &&
        dist(this.shadowDomain.x, this.shadowDomain.y, e.x, e.y) <= this.shadowDomain.radius + e.radius;
      const slowFactor = inShadowDomain
        ? e.kind === 'boss'
          ? 0.55
          : 0.35
        : e.slowTimer > 0
          ? e.kind === 'boss'
            ? 0.84
            : 0.62
          : 1;
      const buffSpeedMult = e.buffTimer > 0 ? 1.28 : 1;

      if (e.kind === 'boss') {
        this.updateBossAI(e, dt, angToPlayer);
      } else if (e.kind === 'sniper') {
        if (e.state === 'chase') {
          const pref = 400;
          const mult = d > pref + 50 ? 1 : d < pref - 80 ? -0.65 : 0.12;
          e.vx += (Math.cos(angToPlayer) * e.speed * mult * slowFactor * buffSpeedMult - e.vx) * Math.min(1, 5 * dt);
          e.vy += (Math.sin(angToPlayer) * e.speed * mult * slowFactor * buffSpeedMult - e.vy) * Math.min(1, 5 * dt);
          e.facingAngle = angToPlayer;
          e.attackTimer -= dt;
          if (e.attackTimer <= 0 && d < 660) {
            e.state = 'windup';
            e.stateTimer = 0.85;
            e.targetAngle = angToPlayer;
            e.vx *= 0.15;
            e.vy *= 0.15;
            solarisAudio.playSniperLock();
            const len = this.clipRayToObstacles(e.x, e.y, angToPlayer, 780);
            this.hazards.push({
              id: this.nextId++,
              kind: 'sniperLine',
              x: e.x,
              y: e.y,
              radius: 0,
              angle: angToPlayer,
              length: len,
              width: 4,
              timer: 0.85,
              maxTimer: 0.85,
              active: false,
              damage: 0,
              tickTimer: 0,
              color: '#ef4444',
              ownerId: e.id,
            });
          }
        } else if (e.state === 'windup') {
          e.vx *= 0.82;
          e.vy *= 0.82;
          // Gently track player during first 55% of lock-on, then lock angle so player can dodge!
          if (e.stateTimer > 0.35) {
            e.targetAngle += angleDiff(e.targetAngle, angToPlayer) * Math.min(1, 3.2 * dt);
          }
          e.facingAngle = e.targetAngle;
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.state = 'chase';
            e.attackTimer = randRange(2.8, 3.8);
            solarisAudio.playSniperShot();
            const a = e.targetAngle;
            this.projectiles.push({
              id: this.nextId++,
              fromPlayer: false,
              x: e.x + Math.cos(a) * 18,
              y: e.y + Math.sin(a) * 18,
              vx: Math.cos(a) * 1280,
              vy: Math.sin(a) * 1280,
              radius: 7,
              damage: e.damage,
              color: '#ef4444',
              coreColor: '#fef08a',
              life: 0.8,
              maxLife: 0.8,
              pierce: 0,
              hitIds: new Set(),
              kind: 'sniperBeam',
            });
          }
        }
      } else if (e.kind === 'sentinel') {
        // Slowly rotates its front directional energy shield toward the player so player can flank/dash behind!
        const turnRate = (e.slowTimer > 0 ? 1.5 : 2.5) * dt;
        const diff = angleDiff(e.facingAngle, angToPlayer);
        e.facingAngle += clamp(diff, -turnRate, turnRate);
        e.vx += (Math.cos(angToPlayer) * e.speed * slowFactor * buffSpeedMult - e.vx) * Math.min(1, 4.5 * dt);
        e.vy += (Math.sin(angToPlayer) * e.speed * slowFactor * buffSpeedMult - e.vy) * Math.min(1, 4.5 * dt);
      } else if (e.kind === 'volatile') {
        e.facingAngle = angToPlayer;
        e.vx += (Math.cos(angToPlayer) * e.speed * slowFactor * buffSpeedMult - e.vx) * Math.min(1, 7 * dt);
        e.vy += (Math.sin(angToPlayer) * e.speed * slowFactor * buffSpeedMult - e.vy) * Math.min(1, 7 * dt);
        if (!e.primedExplode && d < 92) {
          e.primedExplode = true;
          this.triggerVolatileHazard(e);
          // Volatile orb sacrifices itself into its primed blast!
          e.hp = 0;
          e.dead = true;
          continue;
        }
      } else if (e.kind === 'acolyte') {
        const pref = 330;
        const mult = d > pref + 50 ? 0.9 : d < pref - 70 ? -0.65 : 0.15;
        e.facingAngle = angToPlayer;
        e.vx += (Math.cos(angToPlayer) * e.speed * mult * slowFactor - e.vx) * Math.min(1, 4.5 * dt);
        e.vy += (Math.sin(angToPlayer) * e.speed * mult * slowFactor - e.vy) * Math.min(1, 4.5 * dt);
        e.attackTimer -= dt;
        if (e.attackTimer <= 0 && d < 540) {
          e.attackTimer = randRange(3.2, 4.2);
          this.projectiles.push({
            id: this.nextId++,
            fromPlayer: false,
            x: e.x,
            y: e.y,
            vx: Math.cos(angToPlayer) * 285,
            vy: Math.sin(angToPlayer) * 285,
            radius: 7,
            damage: e.damage,
            color: '#c084fc',
            coreColor: '#ffffff',
            life: 2.6,
            maxLife: 2.6,
            pierce: 0,
            hitIds: new Set(),
            kind: 'enemyOrb',
          });
        }
      } else if (e.kind === 'charger') {
        if (e.state === 'chase') {
          e.facingAngle = angToPlayer;
          e.vx += (Math.cos(angToPlayer) * e.speed * slowFactor * buffSpeedMult - e.vx) * Math.min(1, 5 * dt);
          e.vy += (Math.sin(angToPlayer) * e.speed * slowFactor * buffSpeedMult - e.vy) * Math.min(1, 5 * dt);
          e.attackTimer -= dt;
          if (e.attackTimer <= 0 && d < 430) {
            e.state = 'windup';
            e.stateTimer = 0.7;
            e.targetAngle = angToPlayer;
            e.vx *= 0.2;
            e.vy *= 0.2;
            this.hazards.push({
              id: this.nextId++,
              kind: 'chargeLine',
              x: e.x,
              y: e.y,
              radius: 16,
              angle: angToPlayer,
              length: 420,
              width: 24,
              timer: 0.7,
              maxTimer: 0.7,
              active: false,
              damage: 0,
              tickTimer: 0,
              color: '#f43f5e',
            });
          }
        } else if (e.state === 'windup') {
          e.vx *= 0.85;
          e.vy *= 0.85;
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.state = 'dash';
            e.stateTimer = 0.44;
            e.vx = Math.cos(e.targetAngle) * 570;
            e.vy = Math.sin(e.targetAngle) * 570;
          }
        } else if (e.state === 'dash') {
          e.stateTimer -= dt;
          if (Math.random() < 0.7) {
            this.vfx.afterimage(e.x, e.y, e.radius, e.targetAngle, '#f43f5e', 0.16);
            this.vfx.emit({
              x: e.x - Math.cos(e.targetAngle) * e.radius,
              y: e.y - Math.sin(e.targetAngle) * e.radius,
              vx: -Math.cos(e.targetAngle) * randRange(40, 120) + randRange(-40, 40),
              vy: -Math.sin(e.targetAngle) * randRange(40, 120) + randRange(-40, 40),
              size: randRange(2.5, 5),
              color: Math.random() < 0.5 ? '#fde047' : '#a8a29e',
              maxLife: 0.28,
              shape: 'spark',
            });
          }
          if (e.stateTimer <= 0) {
            e.state = 'chase';
            e.attackTimer = randRange(2.8, 4.0);
          }
        }
      } else if (e.kind === 'caster' || e.kind === 'elite') {
        e.facingAngle = angToPlayer;
        const preferredDist = e.kind === 'caster' ? 290 : 170;
        const moveMult = d > preferredDist ? 1 : d < preferredDist - 60 ? -0.5 : 0.2;
        e.vx += (Math.cos(angToPlayer) * e.speed * moveMult * slowFactor * buffSpeedMult - e.vx) * Math.min(1, 5 * dt);
        e.vy += (Math.sin(angToPlayer) * e.speed * moveMult * slowFactor * buffSpeedMult - e.vy) * Math.min(1, 5 * dt);
        e.attackTimer -= dt;
        if (e.attackTimer <= 0 && d < 620) {
          e.attackTimer = e.kind === 'elite' ? 2.4 : randRange(2.5, 3.6);
          const count = e.kind === 'elite' ? 4 : 1;
          for (let k = 0; k < count; k++) {
            const spread = count === 1 ? 0 : (k - (count - 1) / 2) * 0.24;
            const a = angToPlayer + spread;
            this.projectiles.push({
              id: this.nextId++,
              fromPlayer: false,
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * 315,
              vy: Math.sin(a) * 315,
              radius: 7,
              damage: e.damage,
              color: e.kind === 'elite' ? '#fbbf24' : '#f43f5e',
              coreColor: '#ffffff',
              life: 2.8,
              maxLife: 2.8,
              pierce: 0,
              hitIds: new Set(),
              kind: 'enemyOrb',
            });
          }
        }
      } else {
        e.facingAngle = angToPlayer;
        e.vx += (Math.cos(angToPlayer) * e.speed * slowFactor * buffSpeedMult - e.vx) * Math.min(1, 6 * dt);
        e.vy += (Math.sin(angToPlayer) * e.speed * slowFactor * buffSpeedMult - e.vy) * Math.min(1, 6 * dt);
      }

      this.enemyGrid.forEachInRadius(e.x, e.y, e.radius + 4, (o) => {
        if (o.id >= e.id || o.dead || o.hp <= 0) return;
        const sdx = e.x - o.x;
        const sdy = e.y - o.y;
        const minDist = e.radius + o.radius;
        const sdSq = sdx * sdx + sdy * sdy;
        if (sdSq > 0.01 && sdSq < minDist * minDist) {
          const sd = Math.sqrt(sdSq);
          const push = ((minDist - sd) / minDist) * 140 * dt;
          e.x += (sdx / sd) * push;
          e.y += (sdy / sd) * push;
          o.x -= (sdx / sd) * push;
          o.y -= (sdy / sd) * push;
        }
      });

      // Sandstorm push on non-boss enemies
      if (this.sandstorm.active && e.kind !== 'boss') {
        e.x += this.sandstorm.dirX * 85 * dt;
        e.y += this.sandstorm.dirY * 85 * dt;
      }

      e.x += e.vx * dt;
      e.y += e.vy * dt;

      // Soft circular collision with physical stone pillars
      const resolved = this.resolveObstacleCollision(e.x, e.y, e.radius);
      e.x = resolved.x;
      e.y = resolved.y;

      const distCenter = Math.hypot(e.x, e.y);
      if (distCenter > this.arenaRadius - e.radius) {
        e.x = (e.x / distCenter) * (this.arenaRadius - e.radius);
        e.y = (e.y / distCenter) * (this.arenaRadius - e.radius);
      }

      if (dist(p.x, p.y, e.x, e.y) < p.radius + e.radius - 3) {
        this.damagePlayer(e.damage, e.x, e.y);
      }
    }
    this.inEnemyLoop = false;
    this.compactEnemies();
  }

  private triggerVolatileHazard(e: EnemyEntity): void {
    this.vfx.shockwave(e.x, e.y, 112, '#f97316', 0.35, 3);
    this.hazards.push({
      id: this.nextId++,
      kind: 'volatileBlast',
      x: e.x,
      y: e.y,
      radius: 108,
      timer: 0.65,
      maxTimer: 0.65,
      active: false,
      damage: e.damage,
      tickTimer: 0,
      color: '#f97316',
    });
  }

  private updateBossAI(boss: EnemyEntity, dt: number, angToPlayer: number): void {
    // Noctis Phase 3 continuous spiral burst stream
    if (boss.spiralShotsLeft > 0) {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.stateTimer = 0.14;
        boss.spiralShotsLeft--;
        boss.spiralAngle += 0.32;
        for (let arm = 0; arm < 4; arm++) {
          const a = boss.spiralAngle + (arm / 4) * TAU;
          this.projectiles.push({
            id: this.nextId++,
            fromPlayer: false,
            x: boss.x,
            y: boss.y,
            vx: Math.cos(a) * 320,
            vy: Math.sin(a) * 320,
            radius: 8,
            damage: boss.damage * 0.8,
            color: '#e879f9',
            coreColor: '#fde047',
            life: 3.4,
            maxLife: 3.4,
            pierce: 0,
            hitIds: new Set(),
            kind: 'bossOrb',
          });
        }
      }
    }

    if (boss.state === 'dash') {
      boss.stateTimer -= dt;
      if (Math.random() < 0.85) {
        this.vfx.afterimage(boss.x, boss.y, boss.radius, boss.targetAngle, boss.color, 0.24);
      }
      // Azrath Phase 2 leaves burning flame trail pools behind during chained dashes!
      if (boss.bossType === 'azrath' && boss.bossPhase >= 2 && Math.random() < 0.24) {
        this.hazards.push({
          id: this.nextId++,
          kind: 'enemyBurn',
          x: boss.x,
          y: boss.y,
          radius: 58,
          timer: 3.2,
          maxTimer: 3.2,
          active: true,
          damage: Math.round(boss.damage * 0.45),
          tickTimer: 0.35,
          color: '#f97316',
        });
      }
      if (boss.stateTimer <= 0) {
        this.vfx.shockwave(boss.x, boss.y, 175, boss.color, 0.35, 5);
        solarisAudio.playExplosion(false);
        if (boss.chainDashRemaining > 0) {
          boss.chainDashRemaining--;
          boss.state = 'windup';
          boss.stateTimer = 0.48;
          boss.targetAngle = angToPlayer;
          this.hazards.push({
            id: this.nextId++,
            kind: 'chargeLine',
            x: boss.x,
            y: boss.y,
            radius: 46,
            angle: angToPlayer,
            length: 560,
            width: 68,
            timer: 0.48,
            maxTimer: 0.48,
            active: false,
            damage: 0,
            tickTimer: 0,
            color: '#f97316',
          });
        } else {
          boss.state = 'chase';
          boss.attackTimer = 1.65;
        }
      }
      return;
    }

    if (boss.state === 'windup') {
      boss.vx *= 0.86;
      boss.vy *= 0.86;
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.state = 'dash';
        boss.stateTimer = 0.48;
        const spd = boss.bossPhase >= 2 ? 700 : 640;
        boss.vx = Math.cos(boss.targetAngle) * spd;
        boss.vy = Math.sin(boss.targetAngle) * spd;
        solarisAudio.playDash();
      }
      return;
    }

    boss.vx += (Math.cos(angToPlayer) * boss.speed - boss.vx) * Math.min(1, 3.5 * dt);
    boss.vy += (Math.sin(angToPlayer) * boss.speed - boss.vy) * Math.min(1, 3.5 * dt);

    boss.attackTimer -= dt;
    if (boss.attackTimer > 0) return;

    const patternCount = boss.bossPhase >= 2 ? 4 : 3;
    const pattern = boss.bossPatternIdx % patternCount;
    boss.bossPatternIdx++;
    const phaseSpeed =
      (boss.bossPhase === 3 ? 0.76 : boss.bossPhase === 2 ? 0.86 : 1.0) /
      Math.sqrt(this.difficulty.enemySpeedMult);

    if (pattern === 0) {
      // Bullet ring (Noctis Phase 3 fires a continuous multi-arm spiral + Eclipse Darkness!)
      if (boss.bossType === 'noctis' && boss.bossPhase >= 3) {
        this.eclipseDarknessTimer = Math.max(this.eclipseDarknessTimer, 4.2);
        boss.spiralShotsLeft = 10;
        boss.spiralAngle = angToPlayer;
        boss.stateTimer = 0.05;
        solarisAudio.playBossHorn();
        boss.attackTimer = 3.1 * phaseSpeed;
      } else {
        const bullets = boss.bossPhase >= 2 ? 16 : 12;
        const offset = Math.random() * TAU;
        for (let i = 0; i < bullets; i++) {
          const a = offset + (i / bullets) * TAU;
          this.projectiles.push({
            id: this.nextId++,
            fromPlayer: false,
            x: boss.x,
            y: boss.y,
            vx: Math.cos(a) * 305,
            vy: Math.sin(a) * 305,
            radius: 9,
            damage: boss.damage * 0.85,
            color: boss.color,
            coreColor: boss.coreColor,
            life: 3.4,
            maxLife: 3.4,
            pierce: 0,
            hitIds: new Set(),
            kind: 'bossOrb',
          });
        }
        solarisAudio.playShoot('plasma');
        this.vfx.shockwave(boss.x, boss.y, 140, boss.color, 0.3, 4);
        boss.attackTimer = 2.3 * phaseSpeed;
      }
    } else if (pattern === 1) {
      if (boss.bossType === 'azrath') {
        // Phase 2 unlocks 3-hit chained dash with burning fire trail!
        boss.state = 'windup';
        boss.stateTimer = boss.bossPhase >= 2 ? 0.62 : 0.78;
        boss.chainDashRemaining = boss.bossPhase >= 2 ? 2 : 0;
        boss.targetAngle = angToPlayer;
        this.hazards.push({
          id: this.nextId++,
          kind: 'chargeLine',
          x: boss.x,
          y: boss.y,
          radius: 46,
          angle: angToPlayer,
          length: 560,
          width: 68,
          timer: boss.stateTimer,
          maxTimer: boss.stateTimer,
          active: false,
          damage: 0,
          tickTimer: 0,
          color: '#f97316',
        });
      } else {
        // Malakor Phase 2: Dual Counter-Rotating Eclipse Lasers!
        if (boss.bossType === 'malakor' && boss.bossPhase >= 2) {
          for (let pair = 0; pair < 2; pair++) {
            const rotDir = pair === 0 ? 0.48 : -0.48;
            for (let b = 0; b < 2; b++) {
              this.hazards.push({
                id: this.nextId++,
                kind: 'bossLaser',
                x: boss.x,
                y: boss.y,
                radius: 0,
                angle: angToPlayer + pair * (Math.PI * 0.5) + b * Math.PI,
                rotSpeed: rotDir,
                length: 950,
                width: 30,
                timer: 0.95,
                maxTimer: 0.95,
                active: false,
                damage: boss.damage * 1.15,
                tickTimer: 0,
                color: pair === 0 ? '#a855f7' : '#fbbf24',
                ownerId: boss.id,
              });
            }
          }
          boss.attackTimer = 3.2 * phaseSpeed;
        } else {
          const beamCount = boss.bossPhase >= 2 ? 4 : 3;
          const baseA = angToPlayer;
          for (let b = 0; b < beamCount; b++) {
            this.hazards.push({
              id: this.nextId++,
              kind: 'bossLaser',
              x: boss.x,
              y: boss.y,
              radius: 0,
              angle: baseA + (b / beamCount) * TAU,
              rotSpeed: 0.4,
              length: 920,
              width: 30,
              timer: 0.98,
              maxTimer: 0.98,
              active: false,
              damage: boss.damage * 1.15,
              tickTimer: 0,
              color: boss.color,
              ownerId: boss.id,
            });
          }
          boss.attackTimer = 3.0 * phaseSpeed;
        }
      }
    } else if (pattern === 2) {
      const count = boss.bossPhase >= 3 ? 6 : boss.bossPhase === 2 ? 5 : 3;
      for (let m = 0; m < count; m++) {
        const mx = this.player.x + (m === 0 ? 0 : randRange(-260, 260));
        const my = this.player.y + (m === 0 ? 0 : randRange(-260, 260));
        this.hazards.push({
          id: this.nextId++,
          kind: 'bossMeteor',
          x: mx,
          y: my,
          radius: 92,
          timer: 1.0 + m * 0.15,
          maxTimer: 1.0 + m * 0.15,
          active: false,
          damage: boss.damage * 1.05,
          tickTimer: 0,
          color: boss.color,
        });
      }
      boss.attackTimer = 2.8 * phaseSpeed;
    } else {
      // Phase 2+ signature attack!
      if (boss.bossType === 'malakor') {
        // Sequential Solar Pillars erupting along player's path
        const count = 6;
        for (let k = 0; k < count; k++) {
          const a = angToPlayer + (k - 2.5) * 0.32;
          const rad = 140 + k * 72;
          const px = clamp(boss.x + Math.cos(a) * rad, -this.arenaRadius + 120, this.arenaRadius - 120);
          const py = clamp(boss.y + Math.sin(a) * rad, -this.arenaRadius + 120, this.arenaRadius - 120);
          this.hazards.push({
            id: this.nextId++,
            kind: 'templeBeam',
            x: px,
            y: py,
            radius: 88,
            timer: 0.78 + k * 0.18,
            maxTimer: 0.78 + k * 0.18,
            active: false,
            damage: boss.damage * 1.05,
            tickTimer: 0,
            color: '#fde047',
          });
        }
        boss.attackTimer = 2.9 * phaseSpeed;
      } else if (boss.bossType === 'azrath') {
        // Blazing radial fire-pool ring + orbs
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * TAU + angToPlayer;
          const fx = clamp(this.player.x + Math.cos(a) * 175, -this.arenaRadius + 120, this.arenaRadius - 120);
          const fy = clamp(this.player.y + Math.sin(a) * 175, -this.arenaRadius + 120, this.arenaRadius - 120);
          this.hazards.push({
            id: this.nextId++,
            kind: 'bossMeteor',
            x: fx,
            y: fy,
            radius: 95,
            timer: 0.92 + k * 0.12,
            maxTimer: 0.92 + k * 0.12,
            active: false,
            damage: boss.damage * 1.0,
            tickTimer: 0,
            color: '#f97316',
          });
        }
        boss.attackTimer = 2.7 * phaseSpeed;
      } else {
        // Noctis Phase 2/3: Eclipse Shadow Rifts + Spiral Stream
        if (boss.bossPhase >= 3) {
          this.eclipseDarknessTimer = Math.max(this.eclipseDarknessTimer, 4.0);
        }
        boss.spiralShotsLeft = boss.bossPhase >= 3 ? 10 : 6;
        boss.spiralAngle = angToPlayer;
        boss.stateTimer = 0.06;
        boss.attackTimer = 3.0 * phaseSpeed;
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;
    // Cap projectiles for guaranteed 60 FPS under extreme late-game haste
    if (this.projectiles.length > 320) {
      this.projectiles.splice(0, this.projectiles.length - 320);
    }

    this.inProjectileLoop = true;
    const projs = this.projectiles;
    for (let i = projs.length - 1; i >= 0; i--) {
      const pr = projs[i];
      if (!pr || pr.dead) continue;

      pr.life -= dt;
      if (pr.life <= 0) {
        pr.dead = true;
        continue;
      }

      if (pr.fromPlayer && pr.homing && this.enemies.length > 0) {
        let best: EnemyEntity | null = null;
        let bestScore = -Infinity;
        this.enemyGrid.forEachInRadius(pr.x, pr.y, 680, (e) => {
          if (e.dead || e.hp <= 0 || pr.hitIds.has(e.id) || e.introTimer > 0 || e.phaseInvulnTimer > 0) return;
          const d = dist(pr.x, pr.y, e.x, e.y);
          if (d > 680) return;
          const prio = e.kind === 'boss' ? 280 : e.kind === 'elite' ? 180 : e.kind === 'acolyte' || e.kind === 'sniper' ? 140 : 0;
          if (prio - d > bestScore) {
            bestScore = prio - d;
            best = e;
          }
        });
        if (best) {
          const b = best as EnemyEntity;
          const speed = Math.hypot(pr.vx, pr.vy) || 520;
          const desired = Math.atan2(b.y - pr.y, b.x - pr.x);
          const cur = Math.atan2(pr.vy, pr.vx);
          const nextA = cur + angleDiff(cur, desired) * Math.min(1, 10.5 * dt);
          pr.vx = Math.cos(nextA) * speed;
          pr.vy = Math.sin(nextA) * speed;
        }
      }

      if (pr.trail) {
        pushTrailPoint(pr.trail, pr.x, pr.y);
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (pr.fromPlayer) {
        // Player projectiles shatter breakable vases cleanly
        this.breakableGrid.forEachInRadius(pr.x, pr.y, pr.radius, (br) => {
          if (!br.broken) this.breakProp(br);
        });

        this.enemyGrid.forEachInRadius(pr.x, pr.y, pr.radius, (e) => {
          if (pr.dead) return false;
          if (e.dead || e.hp <= 0 || pr.hitIds.has(e.id) || e.introTimer > 0 || e.phaseInvulnTimer > 0) return;
          pr.hitIds.add(e.id);
          const sp = Math.hypot(pr.vx, pr.vy) || 1;
          const srcX = pr.x - (pr.vx / sp) * 40;
          const srcY = pr.y - (pr.vy / sp) * 40;
          this.damageEnemy(
            e,
            pr.damage,
            (pr.vx / sp) * 145,
            (pr.vy / sp) * 145,
            false,
            pr.bonusCrit ?? 0,
            srcX,
            srcY,
            Boolean(pr.ignoreShield),
          );

          // Lyra Passive — Yıldız Odağı: long-range hits (>= 220 px) charge Focus stacks!
          if (pr.fromArcherPrimary && pr.spawnX !== undefined && pr.spawnY !== undefined) {
            if (dist(pr.spawnX, pr.spawnY, e.x, e.y) >= 220 && p.focusStacks < 5) {
              p.focusStacks++;
              if (p.focusStacks === 5) {
                this.vfx.shockwave(p.x, p.y, 70, '#38bdf8', 0.25, 3);
                this.vfx.floatingText(p.x, p.y - 30, 'ODAK HAZIR!', '#7dd3fc', true, 14);
              }
            }
          }

          // Selene Passive — Ay Mührü: 3 seals trigger Starlight AoE Detonation!
          if (pr.appliesSeal && e.hp > 0 && !e.dead) {
            e.sealStacks = (e.sealStacks ?? 0) + 1;
            if (e.sealStacks >= 3) {
              e.sealStacks = 0;
              const sealDmg = this.hero.stats.damage * this.getDamageMultiplier() * 2.1;
              solarisAudio.playExplosion(false);
              this.vfx.shockwave(e.x, e.y, 125, '#fde047', 0.35, 5);
              this.vfx.burst(e.x, e.y, 20, {
                color: ['#fde047', '#fb923c', '#ffffff'],
                speedMin: 70,
                speedMax: 240,
              });
              this.vfx.floatingText(e.x, e.y - e.radius - 18, 'AY MÜHRÜ!', '#fde047', true, 15);
              this.enemyGrid.forEachInRadius(e.x, e.y, 125, (other) => {
                if (other.hp > 0 && !other.dead) {
                  this.damageEnemy(other, sealDmg, 0, 0, true, 0.25, e.x, e.y, true);
                }
              });
            }
          }

          if (pr.splashRadius) {
            this.vfx.shockwave(pr.x, pr.y, pr.splashRadius, pr.color, 0.22, 3);
            this.enemyGrid.forEachInRadius(pr.x, pr.y, pr.splashRadius, (other) => {
              if (other.hp > 0 && !other.dead && other.id !== e.id) {
                this.damageEnemy(other, pr.damage * 0.65, 0, 0, true, 0, pr.x, pr.y, true);
              }
            });
          }

          if (pr.pierce > 0) {
            pr.pierce--;
          } else {
            pr.dead = true;
            return false;
          }
        });
      } else {
        // Enemy projectiles & sniper beams are BLOCKED by physical stone pillars (real cover!)
        let blockedByPillar = false;
        const obs = this.arenaObstacles;
        for (let k = 0; k < obs.length; k++) {
          const ob = obs[k];
          const dx = pr.x - ob.x;
          const dy = pr.y - ob.y;
          const sumR = pr.radius + ob.radius;
          if (dx * dx + dy * dy <= sumR * sumR) {
            ob.hitFlash = 1;
            solarisAudio.playPillarBlock();
            this.vfx.burst(pr.x, pr.y, 7, {
              color: ['#cbd5e1', pr.color, '#ffffff'],
              speedMin: 40,
              speedMax: 150,
              sizeMin: 1.8,
              sizeMax: 3.6,
            });
            pr.dead = true;
            blockedByPillar = true;
            break;
          }
        }
        if (blockedByPillar) continue;

        const pdx = pr.x - p.x;
        const pdy = pr.y - p.y;
        const hitR = pr.radius + p.radius - 4;
        if (pdx * pdx + pdy * pdy <= hitR * hitR) {
          pr.dead = true;
          this.damagePlayer(pr.damage, pr.x, pr.y);
        }
      }
    }
    this.inProjectileLoop = false;
    this.compactProjectiles();
  }

  private updateHazards(dt: number): void {
    const p = this.player;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (!h) continue;
      h.timer -= dt;

      if (h.kind === 'playerMeteor') {
        if (h.timer <= 0) {
          solarisAudio.playExplosion(true);
          this.camera.addTrauma(0.32);
          this.vfx.shockwave(h.x, h.y, h.radius * 1.15, '#fb923c', 0.42, 6);
          this.vfx.burst(h.x, h.y, 26, { color: ['#fde047', '#f97316', '#f43f5e'], speedMin: 80, speedMax: 320, sizeMin: 3, sizeMax: 7 });
          this.enemyGrid.forEachInRadius(h.x, h.y, h.radius, (e) => {
            if (e.hp <= 0 || e.dead) return;
            const ang = Math.atan2(e.y - h.y, e.x - h.x);
            this.damageEnemy(e, h.damage, Math.cos(ang) * 280, Math.sin(ang) * 280, false, 0, h.x, h.y, true);
          });
          this.breakableGrid.forEachInRadius(h.x, h.y, h.radius, (br) => {
            if (!br.broken && dist(h.x, h.y, br.x, br.y) <= h.radius) this.breakProp(br);
          });
          this.addGroundDecal('crater', h.x, h.y, h.radius * 0.82, '#f97316', Math.random() * TAU, 9.5);
          this.hazards.push({
            id: this.nextId++,
            kind: 'playerBurn',
            x: h.x,
            y: h.y,
            radius: h.radius * 0.8,
            timer: 3.2,
            maxTimer: 3.2,
            active: true,
            damage: h.damage * 0.17,
            tickTimer: 0.25,
            color: '#f97316',
          });
          this.hazards.splice(i, 1);
        }
      } else if (h.kind === 'solarPillar') {
        // Aurelius Ulti — Güneş Yargısı impact -> leaves 3s Sacred Sigil!
        if (h.timer <= 0) {
          solarisAudio.playExplosion(true);
          this.camera.addTrauma(0.5);
          this.camera.triggerFlash('#fde047', 0.24);
          this.clearEnemyProjectilesInRadius(h.x, h.y, h.radius);
          this.vfx.shockwave(h.x, h.y, h.radius * 1.2, '#fde047', 0.5, 8);
          this.vfx.burst(h.x, h.y, 38, { color: ['#fde047', '#fbbf24', '#ffffff'], speedMin: 90, speedMax: 360, sizeMin: 3, sizeMax: 7.5 });
          this.enemyGrid.forEachInRadius(h.x, h.y, h.radius, (e) => {
            if (e.hp <= 0 || e.dead) return;
            const ang = Math.atan2(e.y - h.y, e.x - h.x);
            this.damageEnemy(e, h.damage, Math.cos(ang) * 420, Math.sin(ang) * 420, false, 0.2, h.x, h.y, true);
          });
          this.breakableGrid.forEachInRadius(h.x, h.y, h.radius, (br) => {
            if (!br.broken && dist(h.x, h.y, br.x, br.y) <= h.radius) this.breakProp(br);
          });
          this.addGroundDecal('crater', h.x, h.y, h.radius * 0.9, '#fbbf24', Math.random() * TAU, 9.5);
          this.hazards.push({
            id: this.nextId++,
            kind: 'sacredSigil',
            x: h.x,
            y: h.y,
            radius: h.radius * 0.86,
            timer: 3.0,
            maxTimer: 3.0,
            active: true,
            damage: h.damage * 0.14,
            tickTimer: 0.25,
            color: '#fbbf24',
          });
          this.hazards.splice(i, 1);
        }
      } else if (h.kind === 'playerBurn' || h.kind === 'sacredSigil') {
        h.tickTimer -= dt;
        if (h.tickTimer <= 0) {
          h.tickTimer = 0.32;
          this.enemyGrid.forEachInRadius(h.x, h.y, h.radius, (e) => {
            if (e.hp <= 0 || e.dead) return;
            if (h.kind === 'sacredSigil') e.slowTimer = Math.max(e.slowTimer, 0.45);
            this.damageEnemy(e, h.damage, 0, 0, true, 0, h.x, h.y, true);
          });
        }
        if (h.timer <= 0) this.hazards.splice(i, 1);
      } else if (h.kind === 'enemyBurn') {
        h.tickTimer -= dt;
        if (h.tickTimer <= 0) {
          h.tickTimer = 0.42;
          if (dist(p.x, p.y, h.x, h.y) <= h.radius + p.radius - 6) {
            this.damagePlayer(h.damage, h.x, h.y);
          }
        }
        if (h.timer <= 0) this.hazards.splice(i, 1);
      } else if (h.kind === 'volatileBlast') {
        if (h.timer <= 0) {
          solarisAudio.playExplosion(false);
          this.camera.addTrauma(0.28);
          this.vfx.shockwave(h.x, h.y, h.radius, '#f97316', 0.35, 5);
          this.vfx.burst(h.x, h.y, 24, { color: ['#f97316', '#f43f5e', '#fde047'], speedMin: 70, speedMax: 270 });
          if (dist(p.x, p.y, h.x, h.y) <= h.radius + p.radius - 6) {
            this.damagePlayer(h.damage, h.x, h.y);
          }
          // Volatile blast also damages nearby enemies (chain reactions!)
          this.enemyGrid.forEachInRadius(h.x, h.y, h.radius, (e) => {
            if (e.hp > 0 && !e.dead && e.kind !== 'boss') {
              this.damageEnemy(e, 55, 0, 0, true, 0, h.x, h.y, true);
            }
          });
          this.addGroundDecal('scorch', h.x, h.y, h.radius * 0.72, '#f97316', Math.random() * TAU, 8.0);
          this.hazards.push({
            id: this.nextId++,
            kind: 'enemyBurn',
            x: h.x,
            y: h.y,
            radius: h.radius * 0.65,
            timer: 2.2,
            maxTimer: 2.2,
            active: true,
            damage: Math.max(8, Math.round(h.damage * 0.42)),
            tickTimer: 0.35,
            color: '#f97316',
          });
          this.hazards.splice(i, 1);
        }
      } else if (
        h.kind === 'bossMeteor' ||
        h.kind === 'magmaGeyser' ||
        h.kind === 'templeBeam' ||
        h.kind === 'shadowRift'
      ) {
        if (h.timer <= 0) {
          solarisAudio.playExplosion(h.kind === 'templeBeam');
          this.camera.addTrauma(0.24);
          this.vfx.shockwave(h.x, h.y, h.radius, h.color, 0.38, 5);
          this.vfx.burst(h.x, h.y, 22, { color: [h.color, '#fde047', '#ffffff'], speedMin: 80, speedMax: 260 });
          this.addGroundDecal(
            h.kind === 'shadowRift' ? 'scorch' : 'crater',
            h.x,
            h.y,
            h.radius * 0.78,
            h.color,
            Math.random() * TAU,
            8.5,
          );
          if (dist(p.x, p.y, h.x, h.y) <= h.radius + p.radius - 7) {
            this.damagePlayer(h.damage, h.x, h.y);
          }
          if (h.kind === 'magmaGeyser' || h.kind === 'templeBeam') {
            this.enemyGrid.forEachInRadius(h.x, h.y, h.radius, (e) => {
              if (e.hp > 0 && !e.dead && e.kind !== 'boss') {
                this.damageEnemy(e, h.kind === 'templeBeam' ? 52 : 48, 0, 0, true, 0, h.x, h.y, true);
              }
            });
          }
          if (h.kind === 'magmaGeyser') {
            this.hazards.push({
              id: this.nextId++,
              kind: 'enemyBurn',
              x: h.x,
              y: h.y,
              radius: h.radius * 0.68,
              timer: 2.2,
              maxTimer: 2.2,
              active: true,
              damage: Math.max(8, Math.round(h.damage * 0.45)),
              tickTimer: 0.4,
              color: '#f97316',
            });
          }
          this.hazards.splice(i, 1);
        }
      } else if (h.kind === 'voidAnomaly') {
        // Void Biome Gravity Anomaly — pulls player & enemies gently toward center!
        const dp = dist(h.x, h.y, p.x, p.y);
        if (dp < h.radius && dp > 14 && p.dashTimer <= 0) {
          const ang = Math.atan2(h.y - p.y, h.x - p.x);
          const pull = 148 * (1 - dp / h.radius + 0.3);
          p.x += Math.cos(ang) * pull * dt;
          p.y += Math.sin(ang) * pull * dt;
        }
        this.enemyGrid.forEachInRadius(h.x, h.y, h.radius, (e) => {
          if (e.hp <= 0 || e.dead || e.kind === 'boss') return;
          const de = dist(h.x, h.y, e.x, e.y);
          if (de < h.radius && de > 12) {
            const ang = Math.atan2(h.y - e.y, h.x - e.x);
            e.x += Math.cos(ang) * 210 * dt;
            e.y += Math.sin(ang) * 210 * dt;
          }
        });
        if (h.timer <= 0) {
          solarisAudio.playExplosion(false);
          this.vfx.shockwave(h.x, h.y, h.radius * 0.72, '#38bdf8', 0.36, 5);
          if (dist(p.x, p.y, h.x, h.y) <= h.radius * 0.55) {
            this.damagePlayer(h.damage, h.x, h.y);
          }
          this.hazards.splice(i, 1);
        }
      } else if (h.kind === 'bossLaser') {
        const owner = this.enemies.find((e) => e.id === h.ownerId);
        if (owner) {
          h.x = owner.x;
          h.y = owner.y;
        }
        if (!h.active && h.timer <= 0) {
          h.active = true;
          h.timer = 0.76;
          h.maxTimer = 0.76;
          solarisAudio.playLightning();
          this.camera.addTrauma(0.18);
        } else if (h.active) {
          h.angle = (h.angle ?? 0) + dt * (h.rotSpeed ?? 0.4);
          const len = h.length ?? 900;
          const bx = h.x + Math.cos(h.angle) * len;
          const by = h.y + Math.sin(h.angle) * len;
          if (pointToSegmentDist(p.x, p.y, h.x, h.y, bx, by) <= (h.width ?? 28) * 0.5 + p.radius - 4) {
            this.damagePlayer(h.damage, h.x, h.y);
          }
          if (h.timer <= 0) this.hazards.splice(i, 1);
        }
      } else if (h.kind === 'sniperLine') {
        const owner = this.enemies.find((e) => e.id === h.ownerId && e.hp > 0);
        if (!owner) {
          this.hazards.splice(i, 1);
          continue;
        }
        h.x = owner.x;
        h.y = owner.y;
        h.angle = owner.targetAngle;
        h.length = this.clipRayToObstacles(owner.x, owner.y, owner.targetAngle, 780);
        if (h.timer <= 0) this.hazards.splice(i, 1);
      } else if (h.kind === 'chargeLine') {
        if (h.timer <= 0) this.hazards.splice(i, 1);
      }
    }
  }

  private updateSlashes(dt: number): void {
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }
  }

  private updatePickups(dt: number): void {
    const p = this.player;
    const pullRadius = this.getPickupRadius();

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.life -= dt;
      if (pk.life <= 0) {
        this.pickups.splice(i, 1);
        continue;
      }

      const d = dist(p.x, p.y, pk.x, pk.y);
      if (d < pullRadius) pk.magnetized = true;
      if (pk.magnetized) {
        const ang = Math.atan2(p.y - pk.y, p.x - pk.x);
        pk.vx += (Math.cos(ang) * 640 - pk.vx) * Math.min(1, 13 * dt);
        pk.vy += (Math.sin(ang) * 640 - pk.vy) * Math.min(1, 13 * dt);
      } else {
        pk.vx *= Math.exp(-5 * dt);
        pk.vy *= Math.exp(-5 * dt);
      }
      pk.x += pk.vx * dt;
      pk.y += pk.vy * dt;

      if (d <= p.radius + 16) {
        this.pickups.splice(i, 1);
        this.collectPickup(pk);
        if (this.paused || this.ended) break;
      }
    }
  }

  private nextXpThreshold(level: number): number {
    return Math.round(90 + level * 42 + Math.pow(level, 1.48) * 14);
  }

  private collectPickup(pk: PickupEntity): void {
    const p = this.player;
    if (pk.kind === 'xpSmall' || pk.kind === 'xpMed' || pk.kind === 'xpLarge') {
      const xpBonus =
        (1 + (this.passives.get('magnet') ?? 0) * 0.14) *
        (1 + (this.boons.get('golden_rain') ?? 0) * 0.3);
      p.xp += pk.value * xpBonus;
      solarisAudio.playXpPickup(this.comboCount);
      while (p.xp >= p.xpToNext) {
        p.xp -= p.xpToNext;
        p.level++;
        p.xpToNext = this.nextXpThreshold(p.level);
        this.triggerLevelUp();
        break;
      }
    } else if (pk.kind === 'essence') {
      const amt = Math.max(1, Math.round(pk.value * this.getEssenceMultiplier()));
      this.essenceEarned += amt;
      solarisAudio.playXpPickup(12);
      this.vfx.floatingText(p.x, p.y - 26, `+${amt} ÖZ`, '#fbbf24', true, 15);
    } else if (pk.kind === 'heal') {
      const pct = pk.value === 1 ? 0.15 : 0.28;
      const heal = Math.round(p.maxHp * pct);
      p.hp = Math.min(p.maxHp, p.hp + heal);
      solarisAudio.playXpPickup(18);
      this.vfx.shockwave(p.x, p.y, 74, '#34d399', 0.3, 3);
      this.vfx.floatingText(p.x, p.y - 26, `+${heal} CAN`, '#34d399', true, 16);
    } else if (pk.kind === 'magnet') {
      solarisAudio.playLevelUp();
      this.vfx.shockwave(p.x, p.y, 260, '#38bdf8', 0.45, 5);
      for (const other of this.pickups) {
        if (other.kind.startsWith('xp') || other.kind === 'essence') other.magnetized = true;
      }
      this.vfx.floatingText(p.x, p.y - 30, 'GÜNEŞ MIKNATISI!', '#38bdf8', true, 17);
    } else if (pk.kind === 'buffSpeed') {
      p.buffSpeedTimer = Math.max(p.buffSpeedTimer, pk.value || 6);
      solarisAudio.playDash();
      this.vfx.shockwave(p.x, p.y, 90, '#38bdf8', 0.3, 4);
      this.vfx.floatingText(p.x, p.y - 28, 'HIZ KÜRESİ! (6sn)', '#7dd3fc', true, 15);
    } else if (pk.kind === 'buffFury') {
      p.buffFuryTimer = Math.max(p.buffFuryTimer, pk.value || 6);
      solarisAudio.playExplosion(false);
      this.vfx.shockwave(p.x, p.y, 95, '#f97316', 0.3, 4);
      this.vfx.floatingText(p.x, p.y - 28, 'ÖFKE KÜRESİ! +%35 HASAR', '#fb923c', true, 15);
    }
  }

  private updateShrine(dt: number): void {
    if (!this.shrine || !this.shrine.active) return;
    this.shrine.pulse += dt * 3;
    const d = dist(this.player.x, this.player.y, this.shrine.x, this.shrine.y);
    if (d <= this.shrine.radius) {
      this.shrine.progress = Math.min(1, this.shrine.progress + dt / 2.4);
      if (Math.random() < 0.45) {
        this.vfx.emit({
          x: this.shrine.x + randRange(-this.shrine.radius, this.shrine.radius),
          y: this.shrine.y + randRange(-this.shrine.radius, this.shrine.radius),
          vx: 0,
          vy: randRange(-90, -40),
          size: 3.5,
          color: '#fde047',
          maxLife: 0.45,
          shape: 'diamond',
        });
      }
      if (this.shrine.progress >= 1) {
        const sx = this.shrine.x;
        const sy = this.shrine.y;
        this.shrine = null;
        solarisAudio.playExplosion(true);
        solarisAudio.playLevelUp();
        this.camera.addTrauma(0.45);
        this.camera.triggerFlash('#fbbf24', 0.24);
        this.vfx.shockwave(sx, sy, 360, '#fde047', 0.55, 7);
        this.enemyGrid.forEachInRadius(sx, sy, 360, (e) => {
          if (e.hp > 0 && !e.dead && dist(sx, sy, e.x, e.y) < 360) {
            const a = Math.atan2(e.y - sy, e.x - sx);
            this.damageEnemy(e, 150 * this.getDamageMultiplier(), Math.cos(a) * 420, Math.sin(a) * 420);
          }
        });
        const bonusEssence = Math.max(4, Math.round(7 * this.getEssenceMultiplier()));
        this.essenceEarned += bonusEssence;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.38));
        this.vfx.floatingText(sx, sy - 20, `SUNAK LÜTFU! +${bonusEssence} ÖZ`, '#fde047', true, 19);
      }
    } else if (this.shrine.progress > 0) {
      this.shrine.progress = Math.max(0, this.shrine.progress - dt * 0.15);
    }
  }

  private updateAmbientMotes(dt: number): void {
    for (const m of this.ambientMotes) {
      m.phase += dt * 2;
      m.x += (m.vx + Math.sin(m.phase) * 8) * dt;
      m.y += m.vy * dt;
      if (Math.hypot(m.x, m.y) > this.arenaRadius) {
        const a = Math.random() * TAU;
        const r = Math.random() * this.arenaRadius * 0.85;
        m.x = Math.cos(a) * r;
        m.y = Math.sin(a) * r;
      }
    }
  }

  private damageEnemy(
    e: EnemyEntity,
    rawAmount: number,
    kbX: number,
    kbY: number,
    silent = false,
    bonusCrit = 0,
    srcX?: number,
    srcY?: number,
    ignoreShield = false,
  ): boolean {
    if (e.hp <= 0 || e.introTimer > 0 || e.phaseInvulnTimer > 0) return false;

    let effectiveRaw = rawAmount;

    // Sentinel directional front shield: reduces frontal damage by 65% unless flanked or armor-pierced!
    let blockedByFrontShield = false;
    if (e.kind === 'sentinel' && !ignoreShield && srcX !== undefined && srcY !== undefined) {
      const incomingAng = Math.atan2(srcY - e.y, srcX - e.x);
      if (Math.abs(angleDiff(e.facingAngle, incomingAng)) <= 1.18) {
        effectiveRaw *= 0.35;
        blockedByFrontShield = true;
      }
    }

    // Acolyte ally buff: 30% damage reduction while tethered!
    if (e.buffTimer > 0) {
      effectiveRaw *= 0.7;
    }

    // Boss-only innate armor + per-hit soft cap (4.8% maxHP, excess at 30%) + burst DPS cushion!
    // Normal enemies & elites remain 100% untouched.
    if (e.kind === 'boss') {
      effectiveRaw *= 0.84;
    }

    const isCrit = !blockedByFrontShield && Math.random() < clamp(this.getCritChance() + bonusCrit, 0, 0.96);
    let finalDmg = Math.max(1, Math.round(effectiveRaw * (isCrit ? this.getCritMultiplier() : 1)));

    if (e.kind === 'boss') {
      const perHitSoftCap = Math.max(45, Math.round(e.maxHp * 0.048));
      if (finalDmg > perHitSoftCap) {
        finalDmg = Math.round(perHitSoftCap + (finalDmg - perHitSoftCap) * 0.3);
      }
      // Smooth burst DPS cushion if multiple hits stack in the same second (>9.5% maxHP)
      const burstWindow = e.maxHp * 0.095;
      if (this.bossRecentDmg > burstWindow) {
        finalDmg = Math.max(1, Math.round(finalDmg * 0.52));
      }
      this.bossRecentDmg += finalDmg;
    }

    // Boss Phase Gate: clamp HP at phase threshold so boss can NEVER be one-shot past a phase!
    if (e.kind === 'boss') {
      const nextThreshold =
        e.bossType === 'noctis'
          ? e.bossPhase === 1
            ? 0.7
            : e.bossPhase === 2
              ? 0.35
              : 0
          : e.bossPhase === 1
            ? 0.5
            : 0;

      if (nextThreshold > 0) {
        const floorHp = Math.ceil(e.maxHp * nextThreshold);
        if (e.hp - finalDmg <= floorHp) {
          const dealt = Math.max(1, e.hp - floorHp);
          e.hp = floorHp;
          this.damageDealt += dealt;
          e.bossPhase++;
          e.phaseInvulnTimer = 1.1;
          e.state = 'phaseShift';
          e.stateTimer = 1.1;
          e.chainDashRemaining = 0;
          e.spiralShotsLeft = 0;
          e.hitFlash = 1;

          // Clear local hazards/bullets & push player back gently during phase transition
          this.clearEnemyProjectilesInRadius(e.x, e.y, 380);
          const pd = dist(e.x, e.y, this.player.x, this.player.y);
          if (pd < 340 && pd > 1) {
            const pa = Math.atan2(this.player.y - e.y, this.player.x - e.x);
            this.player.vx += Math.cos(pa) * 420;
            this.player.vy += Math.sin(pa) * 420;
          }

          solarisAudio.playBossHorn();
          this.camera.addTrauma(0.65);
          this.camera.triggerHitStop(0.08);
          this.camera.triggerFlash(e.color, 0.28);
          this.vfx.shockwave(e.x, e.y, 350, e.coreColor, 0.6, 8);
          this.showBanner(`${e.name} — FAZ ${e.bossPhase}!`, 'Yeni tutulma saldırıları açıldı!', 2.6);
          this.emitHud(true);
          return false;
        }
      }
    }

    e.hp -= finalDmg;
    e.hitFlash = 0.07; // Crisp 70ms pure white impact flash!
    this.damageDealt += finalDmg;

    const kbResist =
      e.kind === 'boss' ? 0.05 : e.kind === 'brute' || e.kind === 'elite' || e.kind === 'sentinel' ? 0.25 : 1;
    e.vx += kbX * kbResist;
    e.vy += kbY * kbResist;

    // Epic Boon: Kritik Kıvılcımı
    const critSpark = this.boons.get('crit_spark') ?? 0;
    if (isCrit && critSpark > 0 && !silent) {
      let sparkTarget: EnemyEntity | null = null;
      this.enemyGrid.forEachInRadius(e.x, e.y, 220, (o) => {
        if (o.id !== e.id && !o.dead && o.hp > 0 && o.introTimer <= 0 && dist(e.x, e.y, o.x, o.y) < 220) {
          sparkTarget = o;
          return false;
        }
      });
      if (sparkTarget) {
        const st = sparkTarget as EnemyEntity;
        this.vfx.lightning(e.x, e.y, st.x, st.y, '#fde047', 2.2);
        this.damageEnemy(st, finalDmg * (0.45 * critSpark), 0, 0, true, 0, e.x, e.y, true);
      }
    }

    // Tactical Epic Boon: Çekim Kıvılcımı (crit triggers mini inward gravity pulse!)
    const critVortex = this.boons.get('crit_vortex') ?? 0;
    if (isCrit && critVortex > 0 && !silent && this.critVortexCd <= 0) {
      this.critVortexCd = 0.35;
      const pullRad = 165 + critVortex * 35;
      this.vfx.shockwave(e.x, e.y, pullRad, '#a855f7', 0.25, 3);
      this.enemyGrid.forEachInRadius(e.x, e.y, pullRad, (other) => {
        if (other.id === e.id || other.dead || other.hp <= 0 || other.kind === 'boss') return;
        const d2 = dist(e.x, e.y, other.x, other.y);
        if (d2 < pullRad && d2 > 14) {
          const a = Math.atan2(e.y - other.y, e.x - other.x);
          other.vx += Math.cos(a) * (240 + critVortex * 80);
          other.vy += Math.sin(a) * (240 + critVortex * 80);
        }
      });
    }

    if (!silent) {
      if (blockedByFrontShield) {
        solarisAudio.playPillarBlock();
        this.vfx.floatingText(e.x, e.y - e.radius * 0.85, `${finalDmg} (KALKAN)`, '#7dd3fc', false, 12);
      } else {
        solarisAudio.playHit(isCrit);
        this.vfx.floatingText(
          e.x,
          e.y - e.radius * 0.8,
          isCrit ? `${finalDmg}!` : `${finalDmg}`,
          isCrit ? '#fde047' : '#fffbeb',
          isCrit,
        );
      }
    }

    const impactAng =
      srcX !== undefined && srcY !== undefined
        ? Math.atan2(e.y - srcY, e.x - srcX)
        : Math.atan2(kbY, kbX);
    this.vfx.burst(e.x, e.y, isCrit ? 9 : 4, {
      color: blockedByFrontShield
        ? ['#38bdf8', '#ffffff']
        : isCrit
          ? ['#fde047', '#fb7185', '#ffffff']
          : [e.color, '#fde047', '#ffffff'],
      speedMin: isCrit ? 120 : 80,
      speedMax: isCrit ? 320 : 210,
      sizeMin: isCrit ? 2.4 : 1.8,
      sizeMax: isCrit ? 4.8 : 3.6,
      shape: 'spark',
      angleCenter: impactAng,
      angleSpread: isCrit ? 1.25 : 0.85,
    });

    if (e.hp <= 0) {
      this.killEnemy(e);
      return true;
    }
    return false;
  }

  private killEnemy(e: EnemyEntity): void {
    if (e.dead) return;
    e.dead = true;
    e.hp = 0;
    if (!this.inEnemyLoop) {
      const idx = this.enemies.indexOf(e);
      if (idx !== -1) {
        const last = this.enemies.length - 1;
        if (idx !== last) this.enemies[idx] = this.enemies[last];
        this.enemies.pop();
      }
    }

    this.kills++;
    this.comboCount++;
    this.comboTimer = 3.5;
    if (this.comboCount > this.maxCombo) this.maxCombo = this.comboCount;

    // Acolyte death immediately clears tethered ally buffs
    if (e.kind === 'acolyte') {
      for (const ally of this.enemies) {
        if (ally.buffSourceId === e.id) {
          ally.buffTimer = 0;
          ally.buffSourceId = undefined;
        }
      }
    }

    // Volatile death triggers delayed warning blast hazard!
    if (e.kind === 'volatile' && !e.primedExplode) {
      e.primedExplode = true;
      this.triggerVolatileHazard(e);
    }

    // Tactical Boon: Kor Halkası (every 10 kills unleashes burning ember ring!)
    const emberStacks = this.boons.get('ember_streak') ?? 0;
    if (emberStacks > 0) {
      this.emberStreakKills++;
      if (this.emberStreakKills >= 10) {
        this.emberStreakKills = 0;
        const rad = 215 + emberStacks * 45;
        const eDmg = 72 * emberStacks * this.getDamageMultiplier();
        solarisAudio.playExplosion(false);
        this.vfx.shockwave(this.player.x, this.player.y, rad, '#f97316', 0.42, 6);
        this.vfx.floatingText(this.player.x, this.player.y - 34, 'KOR HALKASI!', '#fb923c', true, 16);
        this.enemyGrid.forEachInRadius(this.player.x, this.player.y, rad, (other) => {
          if (other.hp <= 0 || other.dead) return;
          const a = Math.atan2(other.y - this.player.y, other.x - this.player.x);
          this.damageEnemy(other, eDmg, Math.cos(a) * 380, Math.sin(a) * 380, true, 0, this.player.x, this.player.y, true);
        });
      }
    }

    // Vampirism passive + Immortal Blood legendary boon lifesteal on kills
    const vampLv = this.passives.get('vampirism') ?? 0;
    if (vampLv > 0 && this.kills % Math.max(2, 7 - vampLv) === 0) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 3 + vampLv);
    }
    const immortalStacks = this.boons.get('immortal_blood') ?? 0;
    if (immortalStacks > 0) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2 * immortalStacks);
    }

    const isBig = e.kind === 'boss' || e.kind === 'elite' || e.kind === 'brute' || e.kind === 'sentinel';
    this.addGroundDecal(
      'stain',
      e.x,
      e.y,
      e.kind === 'boss' ? 78 : isBig ? 34 : 20,
      e.color,
      Math.random() * TAU,
      randRange(6.5, 9.5),
    );
    this.vfx.burst(e.x, e.y, e.kind === 'boss' ? 75 : isBig ? 24 : 11, {
      color: [e.color, e.coreColor, '#fbbf24'],
      speedMin: 70,
      speedMax: e.kind === 'boss' ? 460 : 230,
      sizeMin: 2.5,
      sizeMax: e.kind === 'boss' ? 8 : 5,
      lifeMin: 0.25,
      lifeMax: e.kind === 'boss' ? 0.95 : 0.5,
    });
    if (isBig) this.vfx.shockwave(e.x, e.y, e.kind === 'boss' ? 360 : 120, e.color, 0.45, 5);

    const xpKind = e.xpValue >= 45 ? 'xpLarge' : e.xpValue >= 18 ? 'xpMed' : 'xpSmall';
    // Cap active pickups cleanly by merging into existing XP orb if map gets crowded
    if (this.pickups.length > 200) {
      const existing = this.pickups.find((pk) => pk.kind.startsWith('xp'));
      if (existing) {
        existing.value += e.xpValue;
      }
    } else {
      this.pickups.push({
        id: this.nextId++,
        kind: xpKind,
        x: e.x,
        y: e.y,
        vx: randRange(-60, 60),
        vy: randRange(-60, 60),
        value: e.xpValue,
        magnetized: false,
        life: 55,
      });
    }

    if (Math.random() < e.essenceChance) {
      const val = e.kind === 'boss' ? 18 : e.kind === 'elite' ? 4 : 1;
      this.pickups.push({
        id: this.nextId++,
        kind: 'essence',
        x: e.x + randRange(-14, 14),
        y: e.y + randRange(-14, 14),
        vx: randRange(-90, 90),
        vy: randRange(-90, 90),
        value: val,
        magnetized: e.kind === 'boss',
        life: 65,
      });
    }

    if (e.kind === 'elite' || Math.random() < 0.018) {
      this.pickups.push({
        id: this.nextId++,
        kind: 'heal',
        x: e.x + randRange(-18, 18),
        y: e.y + randRange(-18, 18),
        vx: randRange(-60, 60),
        vy: randRange(-60, 60),
        value: e.kind === 'elite' ? 2 : 1,
        magnetized: false,
        life: 50,
      });
    } else if (Math.random() < 0.008) {
      this.pickups.push({
        id: this.nextId++,
        kind: 'magnet',
        x: e.x,
        y: e.y,
        vx: 0,
        vy: 0,
        value: 1,
        magnetized: false,
        life: 50,
      });
    }

    if (e.kind === 'boss') {
      this.camera.addTrauma(0.85);
      this.camera.triggerHitStop(0.14);
      this.camera.triggerFlash('#fde047', 0.45);
      this.bossDefeated = true;
      this.eclipseDarknessTimer = 0;

      // Check if another Boss is still alive (Double Boss Finale in Void!)
      const otherBossAlive = this.enemies.some((en) => en.kind === 'boss' && !en.dead && en.hp > 0);
      if (otherBossAlive) {
        solarisAudio.playExplosion(true);
        this.showBanner(`${e.name} ALT EDİLDİ!`, 'Diğer Boss hâlâ ayakta!', 2.8);
        return;
      }

      this.waveEnemiesToSpawn = 0;
      for (let m = this.enemies.length - 1; m >= 0; m--) {
        const minion = this.enemies[m];
        if (minion.kind !== 'boss' && !minion.dead) {
          this.vfx.burst(minion.x, minion.y, 10, { color: ['#fbbf24', minion.color] });
        }
        minion.hp = 0;
        minion.dead = true;
      }
      if (!this.inEnemyLoop) this.enemies.length = 0;
      this.clearEnemyProjectilesInRadius(e.x, e.y, 1500);

      if (this.biome.totalWaves > 0 && this.wave >= this.biome.totalWaves) {
        // Trigger 1.8s slow-motion Boss Collapse sequence instead of instant Victory jump!
        solarisAudio.playBossDeath();
        this.bossDeathSeq = {
          x: e.x,
          y: e.y,
          color: e.color,
          coreColor: e.coreColor,
          name: e.name ?? 'BOSS',
          timer: 1.8,
          maxTimer: 1.8,
          nextBurst: 0.08,
        };
        this.showBanner(`${e.name} ALT EDİLDİ!`, 'Tutulma çöküyor...', 1.8);
        this.emitHud(true);
      } else {
        solarisAudio.playExplosion(true);
        solarisAudio.setMusicMode(this.biome.id);
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.5));
        this.showBanner(`${e.name} ALT EDİLDİ!`, '+%50 Can & +18 Güneş Özü!', 3.0);
        this.enterWaveIntermission();
      }
    }
  }

  private damagePlayer(rawDmg: number, srcX: number, srcY: number): void {
    const p = this.player;
    if (p.invulnTimer > 0 || this.ended || this.bossDeathSeq) return;

    // Aurelius Passive — Güneş Siperi: active shield reduces incoming damage by 30%
    const shieldWas = p.shield;
    const shieldMitigated = this.hero.id === 'paladin' && shieldWas > 0 ? rawDmg * 0.7 : rawDmg;
    const dmg = Math.max(3, Math.round(shieldMitigated - this.getArmor()));

    p.invulnTimer = 0.42; // Tighter post-hit invuln so positioning & dashing matter!
    p.hurtFlash = 1;
    solarisAudio.playPlayerHurt();
    this.camera.addTrauma(0.4);
    this.camera.triggerFlash('#f43f5e', 0.18);

    const ang = Math.atan2(p.y - srcY, p.x - srcX);
    p.vx += Math.cos(ang) * 235;
    p.vy += Math.sin(ang) * 235;

    let remaining = dmg;
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, remaining);
      p.shield -= absorbed;
      remaining -= absorbed;
    }

    // Aurelius Passive — Güneş Siperi: shield break triggers dazzling golden knockback shockwave!
    if (this.hero.id === 'paladin' && shieldWas > 0 && p.shield <= 0) {
      solarisAudio.playShieldBreak();
      const blastRad = 235;
      const blastDmg = this.hero.stats.damage * this.getDamageMultiplier() * 1.45;
      this.vfx.shockwave(p.x, p.y, blastRad, '#fde047', 0.45, 7);
      this.vfx.burst(p.x, p.y, 26, { color: ['#fde047', '#fbbf24', '#ffffff'], speedMin: 100, speedMax: 320 });
      this.vfx.floatingText(p.x, p.y - 38, 'GÜNEŞ SİPERİ KIRILDI!', '#fde047', true, 16);
      this.enemyGrid.forEachInRadius(p.x, p.y, blastRad, (e) => {
        if (e.hp <= 0 || e.dead) return;
        const pushA = Math.atan2(e.y - p.y, e.x - p.x);
        e.slowTimer = Math.max(e.slowTimer, 1.8);
        this.damageEnemy(e, blastDmg, Math.cos(pushA) * 480, Math.sin(pushA) * 480, true, 0, p.x, p.y, true);
      });
    }

    p.hp -= remaining;
    this.vfx.floatingText(p.x, p.y - 26, `-${dmg}`, '#fb7185', true, 17);

    if (p.hp <= 0) {
      if (p.revivesLeft > 0) {
        p.revivesLeft--;
        p.hp = Math.round(p.maxHp * 0.8);
        p.invulnTimer = 2.4;
        solarisAudio.playExplosion(true);
        solarisAudio.playLevelUp();
        this.camera.addTrauma(0.65);
        this.camera.triggerFlash('#fde047', 0.4);
        this.vfx.shockwave(p.x, p.y, 400, '#fde047', 0.65, 8);
        this.clearEnemyProjectilesInRadius(p.x, p.y, 420);
        this.enemyGrid.forEachInRadius(p.x, p.y, 400, (e) => {
          if (e.hp > 0 && !e.dead && e.kind !== 'boss' && dist(p.x, p.y, e.x, e.y) < 400) {
            const a = Math.atan2(e.y - p.y, e.x - p.x);
            this.damageEnemy(e, 240, Math.cos(a) * 520, Math.sin(a) * 520);
          }
        });
        this.showBanner('ANKA DİRİLİŞİ!', 'Güneşin ateşi seni hayata döndürdü!', 2.6);
      } else {
        p.hp = 0;
        this.finishRun(false);
      }
    }
  }

  private triggerLevelUp(): void {
    this.vfx.shockwave(this.player.x, this.player.y, 180, '#fde047', 0.45, 5);
    this.paused = true;
    const choices = this.generateUpgradeChoices();
    if (choices.some((c) => c.rarity === 'divine' || c.rarity === 'legendary')) {
      solarisAudio.playDivineFanfare();
    } else {
      solarisAudio.playLevelUp();
    }
    this.emitHud(true);
    this.callbacks.onLevelUpChoices(choices);
  }

  rerollChoices(): UpgradeChoice[] | null {
    if (this.rerollsLeft <= 0) return null;
    this.rerollsLeft--;
    const choices = this.generateUpgradeChoices();
    if (choices.some((c) => c.rarity === 'divine' || c.rarity === 'legendary')) {
      solarisAudio.playDivineFanfare();
    } else {
      solarisAudio.playLevelUp();
    }
    this.emitHud(true);
    return choices;
  }

  private canDropRarity(rarity: CardRarity): boolean {
    if (rarity === 'epic') return this.player.level >= 3;
    if (rarity === 'legendary') return this.player.level >= 4 || this.wave >= 3;
    if (rarity === 'divine') return this.player.level >= 6 || this.wave >= 3;
    return true;
  }

  private rollCardRarity(): CardRarity {
    const luck = this.getLuckFactor();
    const wCommon = Math.max(22, RARITY_META.common.baseWeight / Math.sqrt(luck));
    const wRare = RARITY_META.rare.baseWeight * (1 + (luck - 1) * 0.35);
    const wEpic = this.canDropRarity('epic')
      ? RARITY_META.epic.baseWeight * (1 + (luck - 1) * 0.75)
      : 0;
    const wLeg = this.canDropRarity('legendary')
      ? RARITY_META.legendary.baseWeight * (1 + (luck - 1) * 1.15)
      : 0;
    const wDiv = this.canDropRarity('divine')
      ? RARITY_META.divine.baseWeight * (1 + (luck - 1) * 1.55)
      : 0;
    const total = wCommon + wRare + wEpic + wLeg + wDiv;
    let r = Math.random() * total;
    if ((r -= wDiv) <= 0) return 'divine';
    if ((r -= wLeg) <= 0) return 'legendary';
    if ((r -= wEpic) <= 0) return 'epic';
    if ((r -= wRare) <= 0) return 'rare';
    return 'common';
  }

  private buildCandidatePools(): Record<CardRarity, UpgradeChoice[]> {
    const pools: Record<CardRarity, UpgradeChoice[]> = {
      common: [],
      rare: [],
      epic: [],
      legendary: [],
      divine: [],
    };

    const unlockedSpells = new Set(this.saveSnapshot.unlockedSpells);

    // 1. Ready Evolutions -> Divine & Legendary
    for (const [id, state] of this.spells.entries()) {
      const def = SPELLS[id];
      if (!state.evolved && state.level >= 5 && (this.passives.get(def.requiredPassive) ?? 0) >= 1) {
        pools.divine.push({
          id: `evo:${id}`,
          kind: 'evolution',
          rarity: 'divine',
          spellId: id,
          title: def.evolvedName,
          shortSummary: def.evolvedSummary,
          tags: def.evolvedTags,
          synergyHint: `İLAHİ EVRİM: ${def.name} + ${PASSIVES[def.requiredPassive].name}`,
          color: '#fef08a',
          isEvolution: true,
        });
      }
    }

    // 2. Spells (only unlocked spells!)
    for (const def of Object.values(SPELLS)) {
      if (!unlockedSpells.has(def.id)) continue;
      const cur = this.spells.get(def.id);
      if (cur && cur.level >= 5) continue;
      if (!cur && this.spells.size >= 4) continue;
      const nextLvl = (cur?.level ?? 0) + 1;
      const partner = PASSIVES[def.requiredPassive];
      const hasPartner = (this.passives.get(def.requiredPassive) ?? 0) > 0;
      const card: UpgradeChoice = {
        id: `spell:${def.id}`,
        kind: 'spell',
        rarity: def.baseRarity,
        spellId: def.id,
        title: def.name,
        shortSummary: def.shortSummary,
        tags: def.levelTags[nextLvl - 1] ?? [],
        synergyHint: hasPartner
          ? `Evrim Hazır: ${partner.name} ✓`
          : `Evrim Eşi: ${partner.name}`,
        color: def.color,
        currentLevel: cur?.level ?? 0,
        nextLevel: nextLvl,
      };
      pools[def.baseRarity].push(card);
    }

    // 3. Passives (balanced — no free +2 stat inflation spam!)
    for (const def of Object.values(PASSIVES)) {
      const cur = this.passives.get(def.id) ?? 0;
      if (cur >= def.maxLevel) continue;
      if (cur === 0 && this.passives.size >= 5) continue;
      const pairedSpells = Object.values(SPELLS).filter(
        (s) => s.requiredPassive === def.id && this.spells.has(s.id),
      );
      const card: UpgradeChoice = {
        id: `passive:${def.id}`,
        kind: 'passive',
        rarity: def.baseRarity,
        passiveId: def.id,
        title: def.name,
        shortSummary: def.shortSummary,
        tags: def.tagsPerLevel,
        synergyHint:
          pairedSpells.length > 0
            ? `Sinerji: ${pairedSpells[0].name} ★`
            : undefined,
        color: def.color,
        currentLevel: cur,
        nextLevel: cur + 1,
      };
      pools[def.baseRarity].push(card);
    }

    // 4. Epic, Legendary & Divine Boons (gated by level/wave so early Level 2 never drops Divine!)
    for (const b of Object.values(BOONS)) {
      const cur = this.boons.get(b.id) ?? 0;
      if (cur >= b.maxStacks) continue;
      if (!this.canDropRarity(b.rarity)) continue;
      pools[b.rarity].push({
        id: `boon:${b.id}`,
        kind: 'boon',
        rarity: b.rarity,
        boonId: b.id,
        title: b.name,
        shortSummary: b.shortSummary,
        tags: b.tags,
        color: b.color,
      });
    }

    return pools;
  }

  private generateUpgradeChoices(): UpgradeChoice[] {
    const pools = this.buildCandidatePools();
    const picked: UpgradeChoice[] = [];
    const usedEntities = new Set<string>();

    const entityKey = (c: UpgradeChoice) =>
      c.spellId ? `s:${c.spellId}` : c.passiveId ? `p:${c.passiveId}` : c.id;

    // Always guarantee a ready Evolution appears in slot 1!
    const readyEvo = pools.divine.find((c) => c.isEvolution);
    if (readyEvo) {
      picked.push(readyEvo);
      usedEntities.add(entityKey(readyEvo));
    }

    const fallbackOrder: Record<CardRarity, CardRarity[]> = {
      divine: ['divine', 'legendary', 'epic', 'rare', 'common'],
      legendary: ['legendary', 'epic', 'rare', 'common'],
      epic: ['epic', 'rare', 'common'],
      rare: ['rare', 'common', 'epic'],
      common: ['common', 'rare', 'epic'],
    };

    while (picked.length < 3) {
      const targetRarity = this.rollCardRarity();
      let chosen: UpgradeChoice | null = null;
      for (const r of fallbackOrder[targetRarity]) {
        if (!this.canDropRarity(r)) continue;
        const avail = pools[r].filter((c) => !usedEntities.has(entityKey(c)));
        if (avail.length > 0) {
          chosen = avail[Math.floor(Math.random() * avail.length)];
          break;
        }
      }
      if (!chosen) break;
      picked.push(chosen);
      usedEntities.add(entityKey(chosen));
    }

    while (picked.length < 3) {
      picked.push({
        id: `heal:${picked.length}`,
        kind: 'heal',
        rarity: 'rare',
        title: 'Güneş İksiri',
        shortSummary: 'Anında can yeniler ve Güneş Özü verir.',
        tags: ['+%55 Can', '+8 Güneş Özü'],
        color: '#34d399',
      });
    }

    return picked;
  }

  applyUpgrade(choice: UpgradeChoice): void {
    if (choice.rarity === 'divine') {
      this.divineCardsFound++;
    }

    if (choice.kind === 'evolution' && choice.spellId) {
      const cur = this.spells.get(choice.spellId);
      if (cur) {
        cur.evolved = true;
        this.evolvedAny = true;
        this.showBanner(choice.title, 'İLAHİ SİLAH EVRİMİ AÇILDI!', 2.8);
        this.camera.triggerFlash('#fde047', 0.35);
      }
    } else if (choice.kind === 'spell' && choice.spellId) {
      const cur = this.spells.get(choice.spellId);
      const gain = choice.bonusLevels ?? 1;
      if (cur) cur.level = Math.min(5, cur.level + gain);
      else this.spells.set(choice.spellId, { level: Math.min(5, gain), evolved: false });
    } else if (choice.kind === 'passive' && choice.passiveId) {
      const gain = choice.bonusLevels ?? 1;
      const cur = this.passives.get(choice.passiveId) ?? 0;
      const actualGain = Math.min(5 - cur, gain);
      this.passives.set(choice.passiveId, cur + actualGain);
      if (choice.passiveId === 'vitality' && actualGain > 0) {
        this.player.maxHp += 40 * actualGain;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 40 * actualGain);
      }
    } else if (choice.kind === 'boon' && choice.boonId) {
      this.boons.set(choice.boonId, (this.boons.get(choice.boonId) ?? 0) + 1);
      if (choice.boonId === 'double_level') {
        const upgradable = Array.from(this.spells.entries()).filter(([, s]) => s.level < 5);
        if (upgradable.length > 0) {
          const [, st] = upgradable[Math.floor(Math.random() * upgradable.length)];
          st.level = Math.min(5, st.level + 2);
        }
      } else if (choice.boonId === 'immortal_blood') {
        this.player.maxHp += 75;
        this.player.hp = this.player.maxHp;
      } else if (choice.boonId === 'golden_rain') {
        this.essenceEarned += 10;
      } else if (choice.boonId === 'all_spells_up' || choice.boonId === 'divine_seal') {
        for (const st of this.spells.values()) {
          if (st.level < 5) st.level++;
        }
        if (choice.boonId === 'divine_seal') {
          this.showBanner('GÜNEŞ TANRISI’NIN MÜHRÜ', 'İLAHİ GÜÇ DAMARLARINDA AKIYOR!', 3.0);
          this.camera.triggerFlash('#fef08a', 0.35);
        }
      } else if (choice.boonId === 'divine_phoenix') {
        this.player.maxHp += 140;
        this.player.hp = this.player.maxHp;
        this.player.revivesLeft += 1;
        this.showBanner('EBEDİ ANKA’NIN KALBİ', '+140 Can, +1 Diriliş & +7 Can/sn!', 3.0);
      } else if (choice.boonId === 'divine_chronos') {
        this.showBanner('ZAMANIN EFENDİSİ', 'Zaman senin emrinde!', 3.0);
      } else if (choice.boonId === 'divine_smite') {
        this.divineSmiteTimer = 0.4;
        this.showBanner('TUTULMA KIYAMETİ', 'Gökten İlahi Yıldırım inecek!', 3.0);
      }
    } else if (choice.kind === 'heal') {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.55));
      this.essenceEarned += 8;
    }

    // If player still has enough XP for another level (e.g., big wave magnet), trigger next level cleanly
    if (!this.ended && this.player.xp >= this.player.xpToNext) {
      this.player.xp -= this.player.xpToNext;
      this.player.level++;
      this.player.xpToNext = this.nextXpThreshold(this.player.level);
      this.triggerLevelUp();
      return;
    }

    this.paused = false;
    this.emitHud(true);
  }

  private finishRun(victory: boolean): void {
    if (this.ended) return;
    this.ended = true;
    solarisAudio.setMusicMode('menu');
    if (victory) solarisAudio.playVictory();

    const victoryBonus = victory ? Math.round(16 * this.getEssenceMultiplier()) : 0;
    const waveBonus = Math.round(this.wave * 2.5 * this.getEssenceMultiplier());
    let totalEssence = this.essenceEarned + victoryBonus + waveBonus;

    const already = new Set(this.saveSnapshot.unlockedAchievements);
    const newlyUnlocked: AchievementDefinition[] = [];
    const checkAch = (id: string, cond: boolean) => {
      if (cond && !already.has(id)) {
        const def = ACHIEVEMENTS.find((a) => a.id === id);
        if (def) {
          newlyUnlocked.push(def);
          totalEssence += def.rewardEssence;
        }
      }
    };

    checkAch('first_blood', this.kills >= 100);
    checkAch('slayer_500', this.saveSnapshot.totalKills + this.kills >= 500);
    checkAch('clear_temple', victory && this.biome.id === 'temple');
    checkAch('clear_desert', victory && this.biome.id === 'desert');
    checkAch('clear_citadel', victory && this.biome.id === 'citadel');
    checkAch('clear_magma', victory && this.biome.id === 'magma');
    checkAch('clear_void', victory && this.biome.id === 'void');
    checkAch('first_evolution', this.evolvedAny);
    checkAch('divine_pull', this.divineCardsFound > 0);
    checkAch('endless_wave10', this.biome.id === 'endless' && this.wave >= 10);
    checkAch('combo_50', this.maxCombo >= 50);

    let newlyUnlockedBiome: BiomeId | undefined;
    if (victory) {
      const nextBiome = BIOMES.find((b) => b.requiredBiome === this.biome.id && !b.essenceExclusive);
      if (nextBiome && !this.saveSnapshot.unlockedBiomes.includes(nextBiome.id)) {
        newlyUnlockedBiome = nextBiome.id;
      }
    }

    this.emitHud(true);
    this.callbacks.onRunEnd({
      victory,
      heroId: this.hero.id,
      biomeId: this.biome.id,
      difficultyId: this.difficulty.id,
      elapsed: this.elapsed,
      waveReached: this.wave,
      kills: this.kills,
      level: this.player.level,
      essenceEarned: totalEssence,
      damageDealt: this.damageDealt,
      bossDefeated: this.bossDefeated,
      divineCardsFound: this.divineCardsFound,
      newAchievements: newlyUnlocked,
      newlyUnlockedBiome,
    });
  }

  emitHud(force = false): void {
    const p = this.player;
    let liveEnemies = 0;
    let bossCount = 0;
    let totalBossHp = 0;
    let totalBossMaxHp = 0;
    let maxBossPhase = 1;
    let firstBoss: EnemyEntity | null = null;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.dead || e.hp <= 0) continue;
      liveEnemies++;
      if (e.kind === 'boss') {
        if (!firstBoss) firstBoss = e;
        bossCount++;
        totalBossHp += Math.max(0, e.hp);
        totalBossMaxHp += e.maxHp;
        if (e.bossPhase > maxBossPhase) maxBossPhase = e.bossPhase;
      }
    }

    const remaining = this.waveEnemiesToSpawn + this.waveElitesPending + liveEnemies;
    const hpCeil = Math.ceil(p.hp);
    const maxHpCeil = Math.ceil(p.maxHp);
    const shieldCeil = Math.ceil(p.shield);
    const dashRatio = p.dashMaxCooldown > 0 ? clamp(1 - p.dashCooldown / p.dashMaxCooldown, 0, 1) : 1;
    const activeRatio = p.activeMaxCooldown > 0 ? clamp(1 - p.activeCooldown / p.activeMaxCooldown, 0, 1) : 1;
    const shrinePct = Math.round((this.shrine?.progress ?? 0) * 100);
    const bossHpCeil = Math.ceil(totalBossHp);

    // Cheap visible-HUD fingerprint check: skip React re-render & snapshot array allocs when unchanged
    const sig =
      `${hpCeil}|${maxHpCeil}|${shieldCeil}|${Math.floor(p.xp)}|${p.level}|${Math.floor(this.elapsed)}|` +
      `${this.wave}|${remaining}|${this.isIntermission ? Math.ceil(this.intermissionTimer) : 0}|` +
      `${this.essenceEarned}|${this.comboCount >= 5 ? this.comboCount : 0}|` +
      `${Math.round(dashRatio * 50)}|${Math.round(activeRatio * 50)}|${Math.round(p.activeCooldown * 10)}|` +
      `${bossCount}|${bossHpCeil}|${maxBossPhase}|${shrinePct}|${this.bannerText ?? ''}|${p.revivesLeft}|${this.rerollsLeft}|` +
      `${this.spells.size}|${this.passives.size}`;

    if (!force && sig === this.lastHudSignature) return;
    this.lastHudSignature = sig;

    this.callbacks.onHudUpdate({
      hp: hpCeil,
      maxHp: maxHpCeil,
      shield: shieldCeil,
      xp: p.xp,
      xpToNext: p.xpToNext,
      level: p.level,
      elapsed: this.elapsed,
      wave: this.wave,
      totalWaves: this.biome.totalWaves,
      bossEveryWaves: this.biome.bossEveryWaves,
      waveEnemiesRemaining: remaining,
      waveEnemiesTotal: this.waveEnemiesTotal,
      isWaveBoss: this.isWaveBoss,
      isIntermission: this.isIntermission,
      intermissionTimer: this.intermissionTimer,
      isEndless: this.biome.totalWaves === 0,
      difficultyName: this.difficulty.name,
      kills: this.kills,
      essenceEarned: this.essenceEarned,
      dashCooldownRatio: dashRatio,
      activeCooldownRatio: activeRatio,
      activeCooldownSeconds: p.activeCooldown,
      activeName: this.hero.activeName,
      comboCount: this.comboCount,
      comboTimer: this.comboTimer,
      spells: Array.from(this.spells.entries()).map(([id, s]) => ({
        id,
        level: s.level,
        evolved: s.evolved,
      })),
      passives: Array.from(this.passives.entries()).map(([id, level]) => ({ id, level })),
      boonsCount: Array.from(this.boons.values()).reduce((a, b) => a + b, 0),
      boss: firstBoss
        ? {
            name: bossCount > 1 ? 'AZRATH & NOCTIS' : (firstBoss.name ?? this.biome.bossName),
            title: bossCount > 1 ? 'Çift Boss Finali' : (firstBoss.title ?? this.biome.bossTitle),
            hp: bossHpCeil,
            maxHp: Math.ceil(totalBossMaxHp),
            phase: maxBossPhase,
            count: bossCount,
          }
        : null,
      shrineProgress: this.shrine?.progress ?? 0,
      bannerText: this.bannerText,
      bannerSubtext: this.bannerSubtext,
      revivesLeft: p.revivesLeft,
      rerollsLeft: this.rerollsLeft,
    });
  }
}
