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
}

export type EnemyKind = 'wisp' | 'stalker' | 'brute' | 'caster' | 'charger' | 'elite' | 'boss';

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
  state: 'chase' | 'windup' | 'dash' | 'laser' | 'recover';
  stateTimer: number;
  targetAngle: number;
  bossPhase: number;
  bossPatternIdx: number;
  orbitHitCooldown: number;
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
  trail: { x: number; y: number }[];
  kind: 'spear' | 'dagger' | 'homing' | 'blade' | 'plasma' | 'enemyOrb' | 'bossOrb';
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
  kind: 'playerMeteor' | 'playerBurn' | 'bossMeteor' | 'bossLaser' | 'chargeLine' | 'magmaGeyser';
  x: number;
  y: number;
  radius: number;
  angle?: number;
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
  trail: { x: number; y: number }[];
  hitCooldowns: Map<number, number>;
  evolved: boolean;
}

export interface PickupEntity {
  id: number;
  kind: 'xpSmall' | 'xpMed' | 'xpLarge' | 'essence' | 'heal' | 'magnet';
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
  private waveMaxConcurrent = 10;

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
  private magmaGeyserTimer = 5.5;

  private shrineTimer = 26;
  private nextId = 1;
  private hudSyncTimer = 0;
  private bannerText: string | null = null;
  private bannerSubtext: string | null = null;
  private bannerTimer = 0;
  private callbacks: SolarisCallbacks;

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
      xpToNext: 34,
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
    };

    // Apply player's chosen starting spell (if unlocked) or Hero default
    const chosenStart =
      save.selectedStartingSpell !== 'hero_default' &&
      save.unlockedSpells.includes(save.selectedStartingSpell)
        ? save.selectedStartingSpell
        : this.hero.defaultSpell;
    this.spells.set(chosenStart, { level: 1, evolved: false });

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
    this.emitHud();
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

    if (this.isWaveBoss) {
      const escortCount = Math.min(10, Math.round((4 + Math.floor(waveNum / 5) * 2) * this.difficulty.spawnCountMult));
      const isDoubleBoss = this.biome.id === 'void' && waveNum >= 10;
      this.waveEnemiesTotal = (isDoubleBoss ? 2 : 1) + escortCount;
      this.waveEnemiesToSpawn = escortCount;
      this.waveElitesPending = 0;
      this.waveMaxConcurrent = 8;
      this.waveSpawnTimer = 2.2;

      const bossTier = Math.floor(waveNum / this.biome.bossEveryWaves);
      const scale =
        (0.96 + (bossTier - 1) * 0.36) *
        this.biome.difficultyScale *
        this.difficulty.enemyHpMult;

      if (isDoubleBoss) {
        this.spawnBoss('azrath', scale * 0.85, -0.5);
        this.spawnBoss('noctis', scale * 0.88, 0.5);
        this.showBanner(`DALGA ${waveNum} • ÇİFT BOSS!`, 'AZRATH & NOCTIS Arenaya İndi!', 3.6);
      } else {
        const bossType = this.pickBossForWave(waveNum);
        this.spawnBoss(bossType, scale, 0);
      }
    } else {
      const total = Math.round(
        (9 + waveNum * 3.6) *
          (0.92 + this.biome.difficultyScale * 0.1) *
          this.difficulty.spawnCountMult,
      );
      let elites = waveNum >= 3 && waveNum % 2 === 1 ? 1 : 0;
      if (this.biome.id === 'void') elites += 1;
      if (this.difficulty.id === 'eclipse' && waveNum >= 2) elites += 1;

      this.waveEnemiesTotal = total + elites;
      this.waveEnemiesToSpawn = total;
      this.waveElitesPending = elites;
      this.waveMaxConcurrent = Math.min(28, Math.round((8 + waveNum * 1.5) * this.difficulty.spawnCountMult));
      this.waveSpawnTimer = 0.5;

      const waveLabel =
        this.biome.totalWaves > 0
          ? `DALGA ${waveNum} / ${this.biome.totalWaves}`
          : `DALGA ${waveNum}`;
      const sub =
        waveNum === 1
          ? `${this.biome.name} (${this.difficulty.name}) • ${this.biome.bossEveryWaves}. Dalgada Boss`
          : `${this.waveEnemiesTotal} düşman yaklaşıyor`;
      this.showBanner(waveLabel, sub, 2.4);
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
    // Sweet spot: Wave 1-2 approachable, Wave 3+ ramps solidly!
    return (0.86 + (this.wave - 1) * 0.16) * this.biome.difficultyScale;
  }

  private getWaveXpMultiplier(): number {
    return 1.2 + (this.wave - 1) * 0.22;
  }

  private getDamageMultiplier(): number {
    const perm = 1 + (this.saveSnapshot.skillRanks.power ?? 0) * 0.1;
    const might = 1 + (this.passives.get('might') ?? 0) * 0.18;
    const vamp = 1 + (this.passives.get('vampirism') ?? 0) * 0.08;
    const supernova = 1 + (this.boons.get('supernova_heart') ?? 0) * 0.45;
    const divineSeal = 1 + (this.boons.get('divine_seal') ?? 0) * 0.75;
    const berserk = this.player.berserkTimer > 0 ? 1.45 : 1;
    return perm * might * vamp * supernova * divineSeal * berserk;
  }

  private getHasteMultiplier(): number {
    const perm = 1 + (this.saveSnapshot.skillRanks.cooldown ?? 0) * 0.07;
    const haste = 1 + (this.passives.get('haste') ?? 0) * 0.14;
    const timeLord = 1 + (this.boons.get('time_lord') ?? 0) * 0.32;
    const chronos = 1 + (this.boons.get('divine_chronos') ?? 0) * 0.55;
    const berserk = this.player.berserkTimer > 0 ? 1.45 : 1;
    return perm * haste * timeLord * chronos * berserk;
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
    return 1.88 + (this.passives.get('crit') ?? 0) * 0.22;
  }

  private getMoveSpeed(): number {
    const perm = 1 + (this.saveSnapshot.skillRanks.agility ?? 0) * 0.06;
    const pass = 1 + (this.passives.get('swiftness') ?? 0) * 0.1;
    const chronos = 1 + (this.boons.get('divine_chronos') ?? 0) * 0.25;
    const boost = this.player.speedBoostTimer > 0 ? 1.35 : 1;
    const berserk = this.player.berserkTimer > 0 ? 1.18 : 1;
    return this.hero.stats.speed * perm * pass * chronos * boost * berserk;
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
    const dt = Math.min(rawDt, 0.05);

    if (this.input.wasPressed('Escape') || this.input.wasPressed('KeyP')) {
      if (!this.ended) {
        this.callbacks.onPauseToggle();
      }
      this.input.endFrame();
      return;
    }

    if (this.paused || this.ended) {
      this.input.endFrame();
      return;
    }

    if (!this.camera.consumeHitStop(dt)) {
      this.input.endFrame();
      return;
    }

    this.elapsed += dt;
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) {
        this.bannerText = null;
        this.bannerSubtext = null;
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }

    this.updatePlayer(dt);
    this.updateWaveSpawning(dt);
    this.updateSpells(dt);
    this.updateBoons(dt);
    this.updateBlackHoles(dt);
    this.updateTurrets(dt);
    this.updatePhoenixes(dt);
    this.updateProjectiles(dt);
    this.updateEnemies(dt);
    this.updateHazards(dt);
    this.updateSlashes(dt);
    this.updatePickups(dt);
    this.updateShrine(dt);
    this.updateAmbientMotes(dt);
    this.vfx.update(dt);

    // Magma biome environmental geysers!
    if (this.biome.id === 'magma' && !this.isIntermission) {
      this.magmaGeyserTimer -= dt;
      if (this.magmaGeyserTimer <= 0) {
        this.magmaGeyserTimer = randRange(4.0, 5.8);
        const count = 2;
        for (let i = 0; i < count; i++) {
          const gx = clamp(
            this.player.x + randRange(-360, 360),
            -this.arenaRadius + 150,
            this.arenaRadius - 150,
          );
          const gy = clamp(
            this.player.y + randRange(-280, 280),
            -this.arenaRadius + 150,
            this.arenaRadius - 150,
          );
          this.hazards.push({
            id: this.nextId++,
            kind: 'magmaGeyser',
            x: gx,
            y: gy,
            radius: 92,
            timer: 1.25,
            maxTimer: 1.25,
            active: false,
            damage: Math.round(18 * this.difficulty.enemyDmgMult),
            tickTimer: 0,
            color: '#f97316',
          });
        }
      }
    }

    const worldMouse = this.camera.screenToWorld(
      this.input.mouseX,
      this.input.mouseY,
      this.viewW,
      this.viewH,
    );
    const lookX = clamp((worldMouse.x - this.player.x) * 0.12, -95, 95);
    const lookY = clamp((worldMouse.y - this.player.y) * 0.12, -70, 70);
    this.camera.update(this.player.x + lookX, this.player.y + lookY, dt, 8.5);

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.075) {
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
        0.32,
        this.hero.stats.dashCooldown * swiftFactor * cdPerm * chronosFactor * timeLordFactor,
      );
      p.dashCooldown = p.dashMaxCooldown;
      p.dashTimer = 0.21;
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
        for (const e of [...this.enemies]) {
          if (e.hp <= 0) continue;
          if (dist(p.x, p.y, e.x, e.y) <= rad + e.radius) {
            const a = Math.atan2(e.y - p.y, e.x - p.x);
            this.damageEnemy(e, dmg, Math.cos(a) * 300, Math.sin(a) * 300);
          }
        }
      }
    }

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      const dashSpeed = this.getMoveSpeed() * 3.1;
      p.vx = p.dashDirX * dashSpeed;
      p.vy = p.dashDirY * dashSpeed;
      if (Math.random() < 0.78) {
        this.vfx.afterimage(p.x, p.y, p.radius, p.aimAngle, this.hero.color, 0.22);
      }
    } else {
      const speed = this.getMoveSpeed();
      const targetVx = move.x * speed;
      const targetVy = move.y * speed;
      p.vx += (targetVx - p.vx) * Math.min(1, 16 * dt);
      p.vy += (targetVy - p.vy) * Math.min(1, 16 * dt);
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (Math.hypot(p.vx, p.vy) > 20) p.walkPhase += dt * 11;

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

    const baseDmg = this.hero.stats.damage * this.getDamageMultiplier();

    if (this.hero.id === 'paladin' || this.hero.id === 'berserker') {
      solarisAudio.playSlash();
      const isBersek = this.hero.id === 'berserker';
      const slashRadius = isBersek ? 152 : 134;
      const slashArc = isBersek ? Math.PI * 1.02 : Math.PI * 0.82;
      this.slashes.push({
        x: p.x,
        y: p.y,
        angle: p.aimAngle,
        arc: slashArc,
        radius: slashRadius,
        color: this.hero.color,
        life: 0.22,
        maxLife: 0.22,
      });

      let hits = 0;
      for (const e of [...this.enemies]) {
        if (e.hp <= 0) continue;
        const d = dist(p.x, p.y, e.x, e.y);
        if (d <= slashRadius + e.radius) {
          const ang = Math.atan2(e.y - p.y, e.x - p.x);
          if (Math.abs(angleDiff(p.aimAngle, ang)) <= slashArc * 0.56 || d < 54) {
            this.damageEnemy(
              e,
              baseDmg,
              Math.cos(ang) * (isBersek ? 340 : 260),
              Math.sin(ang) * (isBersek ? 340 : 260),
            );
            hits++;
          }
        }
      }
      if (hits > 0) {
        this.camera.addTrauma(isBersek ? 0.16 : 0.11);
        if (p.berserkTimer > 0) {
          p.hp = Math.min(p.maxHp, p.hp + Math.min(16, hits * 4));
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
          radius: 15,
          damage: baseDmg * 0.68,
          color: '#fbbf24',
          coreColor: '#fffbeb',
          life: 0.4,
          maxLife: 0.4,
          pierce: 3,
          hitIds: new Set(),
          trail: [],
          kind: 'blade',
        });
      }
    } else if (this.hero.id === 'oracle') {
      solarisAudio.playShoot(740);
      this.projectiles.push({
        id: this.nextId++,
        fromPlayer: true,
        x: p.x + Math.cos(p.aimAngle) * 24,
        y: p.y + Math.sin(p.aimAngle) * 24,
        vx: Math.cos(p.aimAngle) * 840,
        vy: Math.sin(p.aimAngle) * 840,
        radius: 11,
        damage: baseDmg,
        color: '#fb923c',
        coreColor: '#fef9c3',
        life: 1.0,
        maxLife: 1.0,
        pierce: 3,
        hitIds: new Set(),
        trail: [],
        kind: 'spear',
      });
    } else if (this.hero.id === 'archer') {
      solarisAudio.playShoot(980);
      this.projectiles.push({
        id: this.nextId++,
        fromPlayer: true,
        x: p.x + Math.cos(p.aimAngle) * 24,
        y: p.y + Math.sin(p.aimAngle) * 24,
        vx: Math.cos(p.aimAngle) * 1050,
        vy: Math.sin(p.aimAngle) * 1050,
        radius: 9,
        damage: baseDmg,
        color: '#38bdf8',
        coreColor: '#ffffff',
        life: 1.15,
        maxLife: 1.15,
        pierce: 5,
        bonusCrit: 0.1,
        hitIds: new Set(),
        trail: [],
        kind: 'spear',
      });
    } else if (this.hero.id === 'engineer') {
      solarisAudio.playShoot(580);
      this.projectiles.push({
        id: this.nextId++,
        fromPlayer: true,
        x: p.x + Math.cos(p.aimAngle) * 22,
        y: p.y + Math.sin(p.aimAngle) * 22,
        vx: Math.cos(p.aimAngle) * 700,
        vy: Math.sin(p.aimAngle) * 700,
        radius: 11,
        damage: baseDmg,
        color: '#34d399',
        coreColor: '#fef08a',
        life: 0.9,
        maxLife: 0.9,
        pierce: 0,
        splashRadius: 72,
        hitIds: new Set(),
        trail: [],
        kind: 'plasma',
      });
    } else {
      // Reaper twin daggers
      solarisAudio.playShoot(940);
      [-0.075, 0.075].forEach((offset) => {
        const a = p.aimAngle + offset;
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: true,
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20,
          vx: Math.cos(a) * 900,
          vy: Math.sin(a) * 900,
          radius: 8,
          damage: baseDmg * 0.75,
          color: '#c084fc',
          coreColor: '#fef08a',
          life: 0.66,
          maxLife: 0.66,
          pierce: 1,
          hitIds: new Set(),
          trail: [],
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
      1.8,
      ((this.hero.activeCooldown * cdPerm) / hasteDiv) * timeLordFactor,
    );
    p.activeCooldown = p.activeMaxCooldown;

    const dmg = this.hero.stats.damage * this.getDamageMultiplier();

    if (this.hero.id === 'paladin') {
      solarisAudio.playExplosion(true);
      p.shield = Math.min(100, p.shield + 50);
      const radius = 240;
      this.clearEnemyProjectilesInRadius(p.x, p.y, radius);
      this.vfx.shockwave(p.x, p.y, radius, '#fbbf24', 0.45, 7);
      this.vfx.burst(p.x, p.y, 32, { color: ['#fbbf24', '#f97316', '#ffffff'], speedMin: 120, speedMax: 360 });
      this.camera.addTrauma(0.42);
      this.camera.triggerFlash('#fbbf24', 0.2);
      for (const e of [...this.enemies]) {
        if (e.hp <= 0) continue;
        if (dist(p.x, p.y, e.x, e.y) <= radius + e.radius) {
          const ang = Math.atan2(e.y - p.y, e.x - p.x);
          this.damageEnemy(e, dmg * 2.8, Math.cos(ang) * 480, Math.sin(ang) * 480);
        }
      }
      this.vfx.floatingText(p.x, p.y - 34, '+50 KALKAN', '#fde047', true, 16);
    } else if (this.hero.id === 'oracle') {
      solarisAudio.playShoot(420);
      const tx = clamp(mouseWorldX, -this.arenaRadius + 90, this.arenaRadius - 90);
      const ty = clamp(mouseWorldY, -this.arenaRadius + 90, this.arenaRadius - 90);
      this.hazards.push({
        id: this.nextId++,
        kind: 'playerMeteor',
        x: tx,
        y: ty,
        radius: 160,
        timer: 0.38,
        maxTimer: 0.38,
        active: false,
        damage: dmg * 4.0,
        tickTimer: 0,
        color: '#f97316',
      });
    } else if (this.hero.id === 'berserker') {
      solarisAudio.playBossRoar();
      p.berserkTimer = 5.0;
      this.vfx.shockwave(p.x, p.y, 190, '#f43f5e', 0.4, 6);
      this.vfx.burst(p.x, p.y, 26, { color: ['#f43f5e', '#fb923c', '#fde047'], speedMin: 90, speedMax: 280 });
      this.vfx.floatingText(p.x, p.y - 34, 'KAN ALEVİ ÖFKESİ!', '#fb7185', true, 17);
      this.camera.addTrauma(0.32);
    } else if (this.hero.id === 'archer') {
      solarisAudio.playShoot(1080);
      const count = 7;
      for (let i = 0; i < count; i++) {
        const a = p.aimAngle + (i - (count - 1) / 2) * 0.14;
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: true,
          x: p.x + Math.cos(a) * 22,
          y: p.y + Math.sin(a) * 22,
          vx: Math.cos(a) * 1080,
          vy: Math.sin(a) * 1080,
          radius: 10,
          damage: dmg * 1.9,
          color: '#38bdf8',
          coreColor: '#fde047',
          life: 1.0,
          maxLife: 1.0,
          pierce: 4,
          bonusCrit: 0.3,
          hitIds: new Set(),
          trail: [],
          kind: 'spear',
        });
      }
      this.vfx.shockwave(p.x, p.y, 95, '#38bdf8', 0.25, 4);
      this.camera.addTrauma(0.24);
    } else if (this.hero.id === 'engineer') {
      solarisAudio.playLevelUp();
      const tx = clamp(p.x + Math.cos(p.aimAngle) * 70, -this.arenaRadius + 90, this.arenaRadius - 90);
      const ty = clamp(p.y + Math.sin(p.aimAngle) * 70, -this.arenaRadius + 90, this.arenaRadius - 90);
      if (this.turrets.length >= 4) this.turrets.shift();
      this.turrets.push({
        id: this.nextId++,
        x: tx,
        y: ty,
        life: 14,
        maxLife: 14,
        fireTimer: 0.15,
        fireRate: 3.4,
        damage: dmg * 1.15,
        pierce: 2,
        range: 540,
        angle: p.aimAngle,
        evolved: false,
        color: '#34d399',
      });
      this.vfx.shockwave(tx, ty, 90, '#34d399', 0.35, 4);
      this.vfx.floatingText(tx, ty - 26, 'GÜNEŞ KULESİ!', '#34d399', true, 15);
    } else {
      solarisAudio.playExplosion(false);
      p.speedBoostTimer = 3.0;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + p.aimAngle;
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: true,
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20,
          vx: Math.cos(a) * 780,
          vy: Math.sin(a) * 780,
          radius: 12,
          damage: dmg * 2.0,
          color: '#c084fc',
          coreColor: '#fbbf24',
          life: 0.75,
          maxLife: 0.75,
          pierce: 4,
          hitIds: new Set(),
          trail: [],
          kind: 'blade',
        });
      }
      this.vfx.shockwave(p.x, p.y, 150, '#c084fc', 0.34, 5);
      this.camera.addTrauma(0.28);
    }
  }

  private clearEnemyProjectilesInRadius(cx: number, cy: number, radius: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      if (!pr.fromPlayer && dist(cx, cy, pr.x, pr.y) <= radius) {
        this.vfx.burst(pr.x, pr.y, 4, { color: ['#fde047', '#ffffff'], speedMin: 30, speedMax: 90, sizeMin: 1.5, sizeMax: 3 });
        this.projectiles.splice(i, 1);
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
        const gain = 35 * shieldStacks;
        p.shield = Math.min(120, p.shield + gain);
        this.vfx.shockwave(p.x, p.y, 90, '#38bdf8', 0.3, 3);
        this.vfx.floatingText(p.x, p.y - 28, `+${gain} BARİYER`, '#38bdf8', true, 14);
      }
    }

    // Divine Boon: Ebedi Anka'nın Kalbi regen
    if (this.boons.has('divine_phoenix') && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + 7 * dt);
    }

    // Divine Boon: Tutulma Kıyameti (screen-wide divine lightning smite every 5.5s!)
    if (this.boons.has('divine_smite')) {
      this.divineSmiteTimer -= dt;
      if (this.divineSmiteTimer <= 0 && this.enemies.length > 0) {
        this.divineSmiteTimer = 5.5;
        solarisAudio.playExplosion(true);
        solarisAudio.playLightning();
        this.camera.addTrauma(0.5);
        this.camera.triggerFlash('#fef08a', 0.25);
        this.clearEnemyProjectilesInRadius(p.x, p.y, 750);
        const smiteDmg = 145 * this.getDamageMultiplier();
        const targets = this.enemies.filter((e) => dist(p.x, p.y, e.x, e.y) < 760);
        for (const t of targets) {
          this.vfx.lightning(t.x, t.y - 420, t.x, t.y, '#fef08a', 4.5);
          this.vfx.shockwave(t.x, t.y, 95, '#fde047', 0.3, 4);
          this.damageEnemy(t, smiteDmg, 0, 0);
        }
      }
    }
  }

  private updateSpells(dt: number): void {
    const p = this.player;
    const dmgMult = this.getDamageMultiplier();
    const haste = this.getHasteMultiplier();

    // 1. Orbitals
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
        for (let k = this.projectiles.length - 1; k >= 0; k--) {
          const pr = this.projectiles[k];
          if (!pr.fromPlayer && dist(ox, oy, pr.x, pr.y) <= orbSize + pr.radius + 5) {
            this.vfx.burst(pr.x, pr.y, 5, { color: ['#fde047', '#ffffff'], speedMin: 40, speedMax: 120, sizeMin: 1.5, sizeMax: 3.5 });
            this.projectiles.splice(k, 1);
          }
        }
        for (const e of [...this.enemies]) {
          if (e.hp <= 0 || e.orbitHitCooldown > 0) continue;
          if (dist(ox, oy, e.x, e.y) <= orbSize + e.radius) {
            e.orbitHitCooldown = orb.evolved ? 0.2 : 0.34;
            const pushAng = Math.atan2(e.y - p.y, e.x - p.x);
            this.damageEnemy(e, orbDmg, Math.cos(pushAng) * 210, Math.sin(pushAng) * 210);
            if (orb.evolved) this.vfx.shockwave(ox, oy, 68, '#fbbf24', 0.22, 3);
          }
        }
      }
    }

    // 2. Chain Lightning
    const chain = this.spells.get('chain');
    if (chain) {
      this.chainTimer -= dt * haste;
      if (this.chainTimer <= 0 && this.enemies.length > 0) {
        let first: EnemyEntity | null = null;
        let firstD = 520;
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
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
            this.damageEnemy(target, chainDmg, 0, 0);
            if (chain.evolved) this.vfx.shockwave(target.x, target.y, 58, '#fde047', 0.18, 2.5);
            currX = target.x;
            currY = target.y;

            let nextTarget: EnemyEntity | null = null;
            let bestD = 320;
            for (const e of this.enemies) {
              if (hit.has(e.id) || e.hp <= 0) continue;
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
        if (this.enemies.some((e) => dist(p.x, p.y, e.x, e.y) <= radius + e.radius)) {
          this.novaTimer = nova.evolved ? 2.6 : Math.max(2.4, 4.3 - nova.level * 0.34);
          const novaDmg = (nova.evolved ? 88 : 32 + nova.level * 11) * dmgMult;
          solarisAudio.playExplosion(nova.evolved);
          this.vfx.shockwave(p.x, p.y, radius, nova.evolved ? '#f97316' : '#fb923c', 0.45, 6);
          if (nova.level >= 3 || nova.evolved) {
            this.clearEnemyProjectilesInRadius(p.x, p.y, nova.evolved ? radius : radius * 0.72);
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
          for (const e of [...this.enemies]) {
            if (e.hp <= 0) continue;
            if (dist(p.x, p.y, e.x, e.y) <= radius + e.radius) {
              const ang = Math.atan2(e.y - p.y, e.x - p.x);
              this.damageEnemy(e, novaDmg, Math.cos(ang) * 340, Math.sin(ang) * 340);
            }
          }
        }
      }
    }

    // 4. Homing Light Arrows
    const homing = this.spells.get('homing');
    if (homing) {
      this.homingTimer -= dt * haste;
      if (this.homingTimer <= 0 && this.enemies.some((e) => dist(p.x, p.y, e.x, e.y) < 760)) {
        this.homingTimer = homing.evolved ? 0.9 : Math.max(0.95, 1.85 - homing.level * 0.15);
        const count = homing.evolved ? 6 : 1 + homing.level;
        const hDmg = (homing.evolved ? 48 : 22 + homing.level * 7) * dmgMult;
        solarisAudio.playShoot(860);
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
            trail: [],
            kind: 'homing',
          });
        }
      }
    }

    // 5. Sacred Aura
    const aura = this.spells.get('aura');
    if (aura) {
      const regenPerSec = aura.evolved ? 5.5 : 0.5 + aura.level * 0.9;
      if (p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + regenPerSec * dt);
      this.auraTickTimer -= dt * haste;
      if (this.auraTickTimer <= 0) {
        this.auraTickTimer = aura.evolved ? 0.24 : 0.35;
        const radius = aura.evolved ? 196 : 110 + aura.level * 17;
        const aDmg = (aura.evolved ? 26 : 10 + aura.level * 4) * dmgMult;
        for (const e of [...this.enemies]) {
          if (e.hp <= 0) continue;
          if (dist(p.x, p.y, e.x, e.y) <= radius + e.radius) {
            e.slowTimer = Math.max(e.slowTimer, 0.65);
            const killed = this.damageEnemy(e, aDmg, 0, 0, true);
            if (killed && aura.evolved) p.hp = Math.min(p.maxHp, p.hp + 2);
          }
        }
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
          solarisAudio.playShoot(180);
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
            for (const e of [...this.enemies]) {
              if (e.hp <= 0) continue;
              if (pointToSegmentDist(e.x, e.y, p.x, p.y, bx, by) <= e.radius + (laser.evolved ? 20 : 14)) {
                this.damageEnemy(e, beamDmg, 0, 0, true);
              }
            }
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
          trail: [],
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
      for (const e of this.enemies) {
        const d = dist(bh.x, bh.y, e.x, e.y);
        if (d < bh.radius && d > 8) {
          const pullStr = (e.kind === 'boss' ? 80 : 340) * (1 - d / bh.radius + 0.35);
          const ang = Math.atan2(bh.y - e.y, bh.x - e.x);
          e.x += Math.cos(ang) * pullStr * dt;
          e.y += Math.sin(ang) * pullStr * dt;
        }
      }

      bh.tickTimer -= dt;
      if (bh.tickTimer <= 0) {
        bh.tickTimer = 0.28;
        for (const e of [...this.enemies]) {
          if (e.hp <= 0) continue;
          if (dist(bh.x, bh.y, e.x, e.y) <= bh.radius * 0.85 + e.radius) {
            this.damageEnemy(e, bh.damage, 0, 0, true);
          }
        }
      }

      if (bh.life <= 0) {
        // Collapse implosion explosion!
        solarisAudio.playExplosion(bh.evolved);
        this.vfx.shockwave(bh.x, bh.y, bh.radius, '#c084fc', 0.4, 6);
        this.vfx.burst(bh.x, bh.y, 24, { color: ['#a855f7', '#fde047', '#ffffff'], speedMin: 90, speedMax: 300 });
        for (const e of [...this.enemies]) {
          if (e.hp <= 0) continue;
          if (dist(bh.x, bh.y, e.x, e.y) <= bh.radius + e.radius) {
            this.damageEnemy(e, bh.damage * (bh.evolved ? 4.5 : 2.6), 0, 0);
          }
        }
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
      if (t.fireTimer <= 0 && this.enemies.length > 0) {
        let best: EnemyEntity | null = null;
        let bestD = t.range;
        for (const e of this.enemies) {
          const d = dist(t.x, t.y, e.x, e.y);
          if (d < bestD) {
            bestD = d;
            best = e;
          }
        }
        if (best) {
          t.fireTimer = 1 / t.fireRate;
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
            trail: [],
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
        if (bird.hitCooldowns.has(e.id)) continue;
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

      bird.trail.push({ x: bird.x, y: bird.y });
      if (bird.trail.length > 12) bird.trail.shift();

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

      for (const e of [...this.enemies]) {
        if (e.hp <= 0 || bird.hitCooldowns.has(e.id)) continue;
        if (dist(bird.x, bird.y, e.x, e.y) <= (bird.evolved ? 34 : 24) + e.radius) {
          bird.hitCooldowns.set(e.id, 0.55);
          this.damageEnemy(e, dmg, bird.vx * 0.35, bird.vy * 0.35);
          if (phxSpell.level >= 3 || bird.evolved) {
            this.vfx.shockwave(bird.x, bird.y, bird.evolved ? 95 : 65, '#fb923c', 0.25, 3);
          }
          if (bird.evolved) {
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
          }
        }
      }
    }
  }

  private findDensestTargets(count: number): { x: number; y: number }[] {
    const candidates = this.enemies.filter((e) => dist(this.player.x, this.player.y, e.x, e.y) < 780);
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
    if (this.isIntermission) {
      this.intermissionTimer -= dt;
      if (this.intermissionTimer <= 0) this.startWave(this.wave + 1);
      return;
    }

    if (this.waveEnemiesToSpawn > 0 && this.enemies.length < this.waveMaxConcurrent) {
      this.waveSpawnTimer -= dt;
      if (this.waveSpawnTimer <= 0) {
        const batch = this.isWaveBoss ? 1 : Math.min(this.waveEnemiesToSpawn, this.wave >= 5 ? 2 : 1);
        this.waveSpawnTimer = this.isWaveBoss
          ? 3.2
          : Math.max(0.46, (1.18 - this.wave * 0.048) / Math.sqrt(this.difficulty.spawnCountMult));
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
        this.shrineTimer = 36;
        const a = Math.random() * TAU;
        const r = randRange(360, Math.min(940, this.arenaRadius * 0.5));
        this.shrine = {
          x: clamp(this.player.x + Math.cos(a) * r, -this.arenaRadius + 240, this.arenaRadius - 240),
          y: clamp(this.player.y + Math.sin(a) * r, -this.arenaRadius + 240, this.arenaRadius - 240),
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
    this.intermissionTimer = 2.5;
    for (const pk of this.pickups) {
      if (pk.kind.startsWith('xp') || pk.kind === 'essence') pk.magnetized = true;
    }
    const waveHeal = Math.round(this.player.maxHp * 0.1);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + waveHeal);
    this.vfx.floatingText(this.player.x, this.player.y - 34, `+${waveHeal} DALGA ŞİFASI`, '#34d399', true, 15);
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
    const r = randRange(580, 790);
    let x = this.player.x + Math.cos(a) * r;
    let y = this.player.y + Math.sin(a) * r;
    const d = Math.hypot(x, y);
    const maxR = this.arenaRadius - 80;
    if (d > maxR) {
      x = (x / d) * maxR;
      y = (y / d) * maxR;
    }
    return { x, y };
  }

  private spawnRegularEnemy(scale: number): void {
    const pos = this.getSpawnPos();
    const roll = Math.random();
    let kind: EnemyKind = 'wisp';

    if (this.wave >= 5 && roll < 0.16) kind = 'charger';
    else if (this.wave >= 3 && roll < 0.34) kind = 'caster';
    else if (this.wave >= 2 && roll < 0.52) kind = 'brute';
    else if (this.wave >= 2 && roll < 0.8) kind = 'stalker';
    else if (roll < 0.38) kind = 'stalker';

    const specs: Record<
      Exclude<EnemyKind, 'elite' | 'boss'>,
      { hp: number; spd: number; r: number; dmg: number; c: string; core: string; xp: number }
    > = {
      wisp: { hp: 36, spd: 144, r: 13, dmg: 10, c: '#a855f7', core: '#f3e8ff', xp: 14 },
      stalker: { hp: 58, spd: 162, r: 16, dmg: 13, c: '#f43f5e', core: '#ffe4e6', xp: 18 },
      brute: { hp: 142, spd: 94, r: 24, dmg: 20, c: '#ea580c', core: '#fef08a', xp: 30 },
      caster: { hp: 68, spd: 112, r: 16, dmg: 15, c: '#8b5cf6', core: '#f472b6', xp: 24 },
      charger: { hp: 96, spd: 130, r: 18, dmg: 19, c: '#e11d48', core: '#fde047', xp: 28 },
    };

    const spec = specs[kind as Exclude<EnemyKind, 'elite' | 'boss'>];
    const hp = Math.round(spec.hp * scale * this.difficulty.enemyHpMult);
    const dmg = Math.max(8, Math.round(spec.dmg * (0.84 + scale * 0.2) * this.difficulty.enemyDmgMult));

    this.enemies.push({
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
      essenceChance: kind === 'brute' ? 0.08 : 0.03,
      hitFlash: 0,
      slowTimer: 0,
      animPhase: Math.random() * TAU,
      attackTimer: randRange(1.6, 3.0),
      state: 'chase',
      stateTimer: 0,
      targetAngle: 0,
      bossPhase: 1,
      bossPatternIdx: 0,
      orbitHitCooldown: 0,
    });
  }

  private spawnElite(): void {
    const pos = this.getSpawnPos();
    const scale = this.getWaveStatScale();
    const hp = Math.round(390 * scale * this.difficulty.enemyHpMult);
    this.enemies.push({
      id: this.nextId++,
      kind: 'elite',
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      radius: 30,
      hp,
      maxHp: hp,
      speed: 122 * this.difficulty.enemySpeedMult,
      damage: Math.round(22 * (0.85 + scale * 0.16) * this.difficulty.enemyDmgMult),
      color: '#fbbf24',
      coreColor: '#c084fc',
      xpValue: Math.round(75 * this.getWaveXpMultiplier()),
      essenceChance: 1,
      hitFlash: 0,
      slowTimer: 0,
      animPhase: 0,
      attackTimer: 2.3,
      state: 'chase',
      stateTimer: 0,
      targetAngle: 0,
      bossPhase: 1,
      bossPatternIdx: 0,
      orbitHitCooldown: 0,
    });
    this.vfx.shockwave(pos.x, pos.y, 130, '#c084fc', 0.5, 4);
  }

  private spawnBoss(bossType: 'malakor' | 'azrath' | 'noctis', scale: number, angleOffset = 0): void {
    const meta = {
      malakor: { name: 'MALAKOR', title: 'Karanlık Rahip', hp: 1950, color: '#a855f7', core: '#fde047', speed: 116 },
      azrath: { name: 'AZRATH', title: 'Güneş Yutan', hp: 2950, color: '#f97316', core: '#fef08a', speed: 132 },
      noctis: { name: 'NOCTIS', title: 'Tutulma Hükümdarı', hp: 4100, color: '#e879f9', core: '#fbbf24', speed: 128 },
    }[bossType];

    const ang = Math.atan2(-this.player.y, -this.player.x) + angleOffset;
    const bx = clamp(this.player.x + Math.cos(ang) * 460, -this.arenaRadius + 240, this.arenaRadius - 240);
    const by = clamp(this.player.y + Math.sin(ang) * 460, -this.arenaRadius + 240, this.arenaRadius - 240);
    const maxHp = Math.round(meta.hp * scale);

    this.enemies.push({
      id: this.nextId++,
      kind: 'boss',
      bossType,
      name: meta.name,
      title: meta.title,
      x: bx,
      y: by,
      vx: 0,
      vy: 0,
      radius: 48,
      hp: maxHp,
      maxHp,
      speed: meta.speed * this.difficulty.enemySpeedMult,
      damage: Math.round(25 * Math.sqrt(scale) * this.difficulty.enemyDmgMult),
      color: meta.color,
      coreColor: meta.core,
      xpValue: Math.round(220 * this.getWaveXpMultiplier()),
      essenceChance: 1,
      hitFlash: 0,
      slowTimer: 0,
      animPhase: 0,
      attackTimer: 2.0,
      state: 'chase',
      stateTimer: 0,
      targetAngle: 0,
      bossPhase: 1,
      bossPatternIdx: 0,
      orbitHitCooldown: 0,
    });

    solarisAudio.setMusicMode('boss');
    solarisAudio.playBossRoar();
    this.camera.addTrauma(0.55);
    this.camera.triggerFlash(meta.color, 0.22);
    this.vfx.shockwave(bx, by, 340, meta.color, 0.7, 7);
    if (angleOffset === 0) {
      this.showBanner(`DALGA ${this.wave} • ${meta.name}`, `${meta.title} Arenaya İndi!`, 3.4);
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    const snapshot = [...this.enemies];
    for (let i = snapshot.length - 1; i >= 0; i--) {
      const e = snapshot[i];
      if (!e || e.hp <= 0) continue;
      e.animPhase += dt * 5.2;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 6);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.orbitHitCooldown > 0) e.orbitHitCooldown = Math.max(0, e.orbitHitCooldown - dt);

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const angToPlayer = Math.atan2(dy, dx);
      const slowFactor = e.slowTimer > 0 ? (e.kind === 'boss' ? 0.84 : 0.62) : 1;

      if (e.kind === 'boss') {
        this.updateBossAI(e, dt, angToPlayer);
      } else if (e.kind === 'charger') {
        if (e.state === 'chase') {
          e.vx += (Math.cos(angToPlayer) * e.speed * slowFactor - e.vx) * Math.min(1, 5 * dt);
          e.vy += (Math.sin(angToPlayer) * e.speed * slowFactor - e.vy) * Math.min(1, 5 * dt);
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
          if (Math.random() < 0.6) this.vfx.afterimage(e.x, e.y, e.radius, e.targetAngle, '#f43f5e', 0.16);
          if (e.stateTimer <= 0) {
            e.state = 'chase';
            e.attackTimer = randRange(2.8, 4.0);
          }
        }
      } else if (e.kind === 'caster' || e.kind === 'elite') {
        const preferredDist = e.kind === 'caster' ? 290 : 170;
        const moveMult = d > preferredDist ? 1 : d < preferredDist - 60 ? -0.5 : 0.2;
        e.vx += (Math.cos(angToPlayer) * e.speed * moveMult * slowFactor - e.vx) * Math.min(1, 5 * dt);
        e.vy += (Math.sin(angToPlayer) * e.speed * moveMult * slowFactor - e.vy) * Math.min(1, 5 * dt);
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
              trail: [],
              kind: 'enemyOrb',
            });
          }
        }
      } else {
        e.vx += (Math.cos(angToPlayer) * e.speed * slowFactor - e.vx) * Math.min(1, 6 * dt);
        e.vy += (Math.sin(angToPlayer) * e.speed * slowFactor - e.vy) * Math.min(1, 6 * dt);
      }

      for (let j = i - 1; j >= Math.max(0, i - 14); j--) {
        const o = snapshot[j];
        if (!o || o.hp <= 0) continue;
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
      }

      e.x += e.vx * dt;
      e.y += e.vy * dt;

      const distCenter = Math.hypot(e.x, e.y);
      if (distCenter > this.arenaRadius - e.radius) {
        e.x = (e.x / distCenter) * (this.arenaRadius - e.radius);
        e.y = (e.y / distCenter) * (this.arenaRadius - e.radius);
      }

      if (dist(p.x, p.y, e.x, e.y) < p.radius + e.radius - 3) {
        this.damagePlayer(e.damage, e.x, e.y);
      }
    }
  }

  private updateBossAI(boss: EnemyEntity, dt: number, angToPlayer: number): void {
    const hpRatio = boss.hp / boss.maxHp;
    const targetPhase =
      boss.bossType === 'noctis'
        ? hpRatio < 0.35
          ? 3
          : hpRatio < 0.7
            ? 2
            : 1
        : hpRatio < 0.5
          ? 2
          : 1;

    if (targetPhase > boss.bossPhase) {
      boss.bossPhase = targetPhase;
      solarisAudio.playBossRoar();
      this.camera.addTrauma(0.55);
      this.camera.triggerHitStop(0.07);
      this.camera.triggerFlash(boss.color, 0.22);
      this.vfx.shockwave(boss.x, boss.y, 320, boss.coreColor, 0.55, 7);
      this.showBanner(`${boss.name} — FAZ ${boss.bossPhase}`, 'Tutulma gücü yükseliyor!', 2.4);
    }

    if (boss.state === 'dash') {
      boss.stateTimer -= dt;
      if (Math.random() < 0.8) this.vfx.afterimage(boss.x, boss.y, boss.radius, boss.targetAngle, boss.color, 0.24);
      if (boss.stateTimer <= 0) {
        boss.state = 'chase';
        boss.attackTimer = 1.75;
        this.vfx.shockwave(boss.x, boss.y, 170, boss.color, 0.35, 5);
        solarisAudio.playExplosion(false);
      }
      return;
    }

    if (boss.state === 'windup') {
      boss.vx *= 0.86;
      boss.vy *= 0.86;
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.state = 'dash';
        boss.stateTimer = 0.5;
        boss.vx = Math.cos(boss.targetAngle) * 650;
        boss.vy = Math.sin(boss.targetAngle) * 650;
        solarisAudio.playDash();
      }
      return;
    }

    boss.vx += (Math.cos(angToPlayer) * boss.speed - boss.vx) * Math.min(1, 3.5 * dt);
    boss.vy += (Math.sin(angToPlayer) * boss.speed - boss.vy) * Math.min(1, 3.5 * dt);

    boss.attackTimer -= dt;
    if (boss.attackTimer > 0) return;

    const pattern = boss.bossPatternIdx % 3;
    boss.bossPatternIdx++;
    const phaseSpeed =
      (boss.bossPhase === 3 ? 0.72 : boss.bossPhase === 2 ? 0.84 : 1.0) /
      Math.sqrt(this.difficulty.enemySpeedMult);

    if (pattern === 0) {
      const bullets = boss.bossPhase >= 2 ? 16 : 12;
      const offset = Math.random() * TAU;
      for (let i = 0; i < bullets; i++) {
        const a = offset + (i / bullets) * TAU;
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: false,
          x: boss.x,
          y: boss.y,
          vx: Math.cos(a) * 300,
          vy: Math.sin(a) * 300,
          radius: 9,
          damage: boss.damage * 0.85,
          color: boss.color,
          coreColor: boss.coreColor,
          life: 3.4,
          maxLife: 3.4,
          pierce: 0,
          hitIds: new Set(),
          trail: [],
          kind: 'bossOrb',
        });
      }
      solarisAudio.playShoot(260);
      this.vfx.shockwave(boss.x, boss.y, 140, boss.color, 0.3, 4);
      boss.attackTimer = 2.4 * phaseSpeed;
    } else if (pattern === 1) {
      if (boss.bossType === 'azrath') {
        boss.state = 'windup';
        boss.stateTimer = 0.75;
        boss.targetAngle = angToPlayer;
        this.hazards.push({
          id: this.nextId++,
          kind: 'chargeLine',
          x: boss.x,
          y: boss.y,
          radius: 46,
          angle: angToPlayer,
          length: 560,
          width: 66,
          timer: 0.75,
          maxTimer: 0.75,
          active: false,
          damage: 0,
          tickTimer: 0,
          color: '#f97316',
        });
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
    } else {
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
          timer: 1.02 + m * 0.14,
          maxTimer: 1.02 + m * 0.14,
          active: false,
          damage: boss.damage * 1.05,
          tickTimer: 0,
          color: boss.color,
        });
      }
      boss.attackTimer = 2.8 * phaseSpeed;
    }
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;
    // Cap projectiles for guaranteed 60 FPS under extreme late-game haste
    if (this.projectiles.length > 320) {
      this.projectiles.splice(0, this.projectiles.length - 320);
    }
    const projSnapshot = [...this.projectiles];
    for (let i = projSnapshot.length - 1; i >= 0; i--) {
      const pr = projSnapshot[i];
      if (!pr) continue;
      const liveIdx = this.projectiles.indexOf(pr);
      if (liveIdx === -1) continue;

      pr.life -= dt;
      if (pr.life <= 0) {
        this.projectiles.splice(liveIdx, 1);
        continue;
      }

      if (pr.fromPlayer && pr.homing && this.enemies.length > 0) {
        let best: EnemyEntity | null = null;
        let bestScore = -Infinity;
        for (const e of this.enemies) {
          if (pr.hitIds.has(e.id) || e.hp <= 0) continue;
          const d = dist(pr.x, pr.y, e.x, e.y);
          if (d > 680) continue;
          const prio = e.kind === 'boss' ? 280 : e.kind === 'elite' ? 180 : e.kind === 'caster' ? 120 : 0;
          if (prio - d > bestScore) {
            bestScore = prio - d;
            best = e;
          }
        }
        if (best) {
          const speed = Math.hypot(pr.vx, pr.vy) || 520;
          const desired = Math.atan2(best.y - pr.y, best.x - pr.x);
          const cur = Math.atan2(pr.vy, pr.vx);
          const nextA = cur + angleDiff(cur, desired) * Math.min(1, 10.5 * dt);
          pr.vx = Math.cos(nextA) * speed;
          pr.vy = Math.sin(nextA) * speed;
        }
      }

      pr.trail.push({ x: pr.x, y: pr.y });
      if (pr.trail.length > 7) pr.trail.shift();

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (pr.fromPlayer) {
        let removed = false;
        for (const e of [...this.enemies]) {
          if (!e || e.hp <= 0 || pr.hitIds.has(e.id)) continue;
          if (dist(pr.x, pr.y, e.x, e.y) <= pr.radius + e.radius) {
            pr.hitIds.add(e.id);
            const sp = Math.hypot(pr.vx, pr.vy) || 1;
            this.damageEnemy(e, pr.damage, (pr.vx / sp) * 145, (pr.vy / sp) * 145, false, pr.bonusCrit ?? 0);

            if (pr.splashRadius) {
              this.vfx.shockwave(pr.x, pr.y, pr.splashRadius, pr.color, 0.22, 3);
              for (const other of [...this.enemies]) {
                if (
                  other &&
                  other.hp > 0 &&
                  other.id !== e.id &&
                  dist(pr.x, pr.y, other.x, other.y) <= pr.splashRadius + other.radius
                ) {
                  this.damageEnemy(other, pr.damage * 0.65, 0, 0, true);
                }
              }
            }

            if (pr.pierce > 0) {
              pr.pierce--;
            } else {
              const curIdx = this.projectiles.indexOf(pr);
              if (curIdx !== -1) this.projectiles.splice(curIdx, 1);
              removed = true;
              break;
            }
          }
        }
        if (removed) continue;
      } else {
        if (dist(pr.x, pr.y, p.x, p.y) <= pr.radius + p.radius - 4) {
          const curIdx = this.projectiles.indexOf(pr);
          if (curIdx !== -1) this.projectiles.splice(curIdx, 1);
          this.damagePlayer(pr.damage, pr.x, pr.y);
        }
      }
    }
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
          this.camera.addTrauma(0.36);
          this.vfx.shockwave(h.x, h.y, h.radius * 1.15, '#fb923c', 0.42, 6);
          this.vfx.burst(h.x, h.y, 28, { color: ['#fde047', '#f97316', '#f43f5e'], speedMin: 80, speedMax: 320, sizeMin: 3, sizeMax: 7 });
          for (const e of [...this.enemies]) {
            if (e.hp <= 0) continue;
            if (dist(h.x, h.y, e.x, e.y) <= h.radius + e.radius) {
              const ang = Math.atan2(e.y - h.y, e.x - h.x);
              this.damageEnemy(e, h.damage, Math.cos(ang) * 280, Math.sin(ang) * 280);
            }
          }
          this.hazards.push({
            id: this.nextId++,
            kind: 'playerBurn',
            x: h.x,
            y: h.y,
            radius: h.radius * 0.8,
            timer: 3.4,
            maxTimer: 3.4,
            active: true,
            damage: h.damage * 0.17,
            tickTimer: 0.25,
            color: '#f97316',
          });
          this.hazards.splice(i, 1);
        }
      } else if (h.kind === 'playerBurn') {
        h.tickTimer -= dt;
        if (h.tickTimer <= 0) {
          h.tickTimer = 0.34;
          for (const e of [...this.enemies]) {
            if (e.hp <= 0) continue;
            if (dist(h.x, h.y, e.x, e.y) <= h.radius + e.radius) {
              this.damageEnemy(e, h.damage, 0, 0, true);
            }
          }
        }
        if (h.timer <= 0) this.hazards.splice(i, 1);
      } else if (h.kind === 'bossMeteor' || h.kind === 'magmaGeyser') {
        if (h.timer <= 0) {
          solarisAudio.playExplosion(false);
          this.camera.addTrauma(0.24);
          this.vfx.shockwave(h.x, h.y, h.radius, h.color, 0.36, 5);
          this.vfx.burst(h.x, h.y, 20, { color: [h.color, '#fde047'], speedMin: 80, speedMax: 250 });
          if (dist(p.x, p.y, h.x, h.y) <= h.radius + p.radius - 7) {
            this.damagePlayer(h.damage, h.x, h.y);
          }
          if (h.kind === 'magmaGeyser') {
            for (const e of [...this.enemies]) {
              if (e.hp > 0 && e.kind !== 'boss' && dist(e.x, e.y, h.x, h.y) <= h.radius + e.radius) {
                this.damageEnemy(e, 45, 0, 0, true);
              }
            }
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
          h.timer = 0.74;
          h.maxTimer = 0.74;
          solarisAudio.playLightning();
          this.camera.addTrauma(0.18);
        } else if (h.active) {
          h.angle = (h.angle ?? 0) + dt * 0.4;
          const len = h.length ?? 900;
          const bx = h.x + Math.cos(h.angle) * len;
          const by = h.y + Math.sin(h.angle) * len;
          if (pointToSegmentDist(p.x, p.y, h.x, h.y, bx, by) <= (h.width ?? 28) * 0.5 + p.radius - 4) {
            this.damagePlayer(h.damage, h.x, h.y);
          }
          if (h.timer <= 0) this.hazards.splice(i, 1);
        }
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

  private collectPickup(pk: PickupEntity): void {
    const p = this.player;
    if (pk.kind === 'xpSmall' || pk.kind === 'xpMed' || pk.kind === 'xpLarge') {
      const xpBonus =
        (1 + (this.passives.get('magnet') ?? 0) * 0.16) *
        (1 + (this.boons.get('golden_rain') ?? 0) * 0.4);
      p.xp += pk.value * xpBonus;
      solarisAudio.playXpPickup(this.comboCount);
      while (p.xp >= p.xpToNext) {
        p.xp -= p.xpToNext;
        p.level++;
        p.xpToNext = Math.round(34 + p.level * 24 + Math.pow(p.level, 1.35) * 5.5);
        this.triggerLevelUp();
        break;
      }
    } else if (pk.kind === 'essence') {
      const amt = Math.max(1, Math.round(pk.value * this.getEssenceMultiplier()));
      this.essenceEarned += amt;
      solarisAudio.playXpPickup(12);
      this.vfx.floatingText(p.x, p.y - 26, `+${amt} ÖZ`, '#fbbf24', true, 15);
    } else if (pk.kind === 'heal') {
      const heal = Math.round(p.maxHp * 0.3);
      p.hp = Math.min(p.maxHp, p.hp + heal);
      solarisAudio.playLevelUp();
      this.vfx.shockwave(p.x, p.y, 74, '#34d399', 0.3, 3);
      this.vfx.floatingText(p.x, p.y - 26, `+${heal} CAN`, '#34d399', true, 16);
    } else if (pk.kind === 'magnet') {
      solarisAudio.playLevelUp();
      this.vfx.shockwave(p.x, p.y, 260, '#38bdf8', 0.45, 5);
      for (const other of this.pickups) {
        if (other.kind.startsWith('xp') || other.kind === 'essence') other.magnetized = true;
      }
      this.vfx.floatingText(p.x, p.y - 30, 'GÜNEŞ MIKNATISI!', '#38bdf8', true, 17);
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
        for (const e of [...this.enemies]) {
          if (e.hp > 0 && dist(sx, sy, e.x, e.y) < 360) {
            const a = Math.atan2(e.y - sy, e.x - sx);
            this.damageEnemy(e, 150 * this.getDamageMultiplier(), Math.cos(a) * 420, Math.sin(a) * 420);
          }
        }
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
  ): boolean {
    if (e.hp <= 0) return false;
    const isCrit = Math.random() < clamp(this.getCritChance() + bonusCrit, 0, 0.96);
    const finalDmg = Math.max(1, Math.round(rawAmount * (isCrit ? this.getCritMultiplier() : 1)));

    e.hp -= finalDmg;
    e.hitFlash = 1;
    this.damageDealt += finalDmg;

    const kbResist = e.kind === 'boss' ? 0.06 : e.kind === 'brute' || e.kind === 'elite' ? 0.28 : 1;
    e.vx += kbX * kbResist;
    e.vy += kbY * kbResist;

    // Epic Boon: Kritik Kıvılcımı
    const critSpark = this.boons.get('crit_spark') ?? 0;
    if (isCrit && critSpark > 0 && !silent) {
      const other = this.enemies.find((o) => o.id !== e.id && o.hp > 0 && dist(e.x, e.y, o.x, o.y) < 220);
      if (other) {
        this.vfx.lightning(e.x, e.y, other.x, other.y, '#fde047', 2.2);
        this.damageEnemy(other, finalDmg * (0.45 * critSpark), 0, 0, true);
      }
    }

    if (!silent) {
      solarisAudio.playHit(isCrit);
      this.vfx.floatingText(e.x, e.y - e.radius * 0.8, isCrit ? `${finalDmg}!` : `${finalDmg}`, isCrit ? '#fde047' : '#fffbeb', isCrit);
    }

    this.vfx.burst(e.x, e.y, isCrit ? 7 : 3, {
      color: isCrit ? ['#fde047', '#ffffff'] : [e.color, '#fbbf24'],
      speedMin: 45,
      speedMax: 165,
      sizeMin: 1.8,
      sizeMax: 3.8,
    });

    if (e.hp <= 0) {
      this.killEnemy(e);
      return true;
    }
    return false;
  }

  private killEnemy(e: EnemyEntity): void {
    const idx = this.enemies.indexOf(e);
    if (idx !== -1) this.enemies.splice(idx, 1);

    this.kills++;
    this.comboCount++;
    this.comboTimer = 3.5;
    if (this.comboCount > this.maxCombo) this.maxCombo = this.comboCount;

    // Vampirism passive + Immortal Blood legendary boon lifesteal on kills
    const vampLv = this.passives.get('vampirism') ?? 0;
    if (vampLv > 0 && this.kills % Math.max(2, 7 - vampLv) === 0) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 3 + vampLv);
    }
    const immortalStacks = this.boons.get('immortal_blood') ?? 0;
    if (immortalStacks > 0) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2 * immortalStacks);
    }

    const isBig = e.kind === 'boss' || e.kind === 'elite' || e.kind === 'brute';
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

    const xpKind = e.xpValue >= 55 ? 'xpLarge' : e.xpValue >= 24 ? 'xpMed' : 'xpSmall';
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

    if (e.kind === 'elite' || Math.random() < 0.026) {
      this.pickups.push({
        id: this.nextId++,
        kind: 'heal',
        x: e.x + randRange(-18, 18),
        y: e.y + randRange(-18, 18),
        vx: randRange(-60, 60),
        vy: randRange(-60, 60),
        value: 1,
        magnetized: false,
        life: 50,
      });
    } else if (Math.random() < 0.01) {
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
      solarisAudio.playExplosion(true);
      this.camera.addTrauma(0.8);
      this.camera.triggerHitStop(0.14);
      this.camera.triggerFlash('#fde047', 0.42);
      this.bossDefeated = true;

      // Check if another Boss is still alive (Double Boss Finale in Void!)
      const otherBossAlive = this.enemies.some((en) => en.kind === 'boss');
      if (otherBossAlive) {
        this.showBanner(`${e.name} ALT EDİLDİ!`, 'Diğer Boss hâlâ ayakta!', 2.8);
        return;
      }

      this.waveEnemiesToSpawn = 0;
      for (const minion of [...this.enemies]) {
        if (minion.kind !== 'boss') {
          this.vfx.burst(minion.x, minion.y, 10, { color: ['#fbbf24', minion.color] });
        }
      }
      this.enemies = [];

      if (this.biome.totalWaves > 0 && this.wave >= this.biome.totalWaves) {
        this.finishRun(true);
      } else {
        solarisAudio.setMusicMode(this.biome.id);
        this.player.hp = this.player.maxHp;
        this.showBanner(`${e.name} ALT EDİLDİ!`, 'Tam İyileşme & +18 Güneş Özü!', 3.0);
        this.enterWaveIntermission();
      }
    }
  }

  private damagePlayer(rawDmg: number, srcX: number, srcY: number): void {
    const p = this.player;
    if (p.invulnTimer > 0 || this.ended) return;

    const dmg = Math.max(3, Math.round(rawDmg - this.getArmor()));
    p.invulnTimer = 0.68; // Balanced middle ground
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
        for (const e of [...this.enemies]) {
          if (e.hp > 0 && e.kind !== 'boss' && dist(p.x, p.y, e.x, e.y) < 400) {
            const a = Math.atan2(e.y - p.y, e.x - p.x);
            this.damageEnemy(e, 240, Math.cos(a) * 520, Math.sin(a) * 520);
          }
        }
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
    this.emitHud();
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
    this.emitHud();
    return choices;
  }

  private rollCardRarity(): CardRarity {
    const luck = this.getLuckFactor();
    const wCommon = Math.max(22, RARITY_META.common.baseWeight / Math.sqrt(luck));
    const wRare = RARITY_META.rare.baseWeight * (1 + (luck - 1) * 0.35);
    const wEpic = RARITY_META.epic.baseWeight * (1 + (luck - 1) * 0.75);
    const wLeg = RARITY_META.legendary.baseWeight * (1 + (luck - 1) * 1.15);
    const wDiv = RARITY_META.divine.baseWeight * (1 + (luck - 1) * 1.55);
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

      // Upgraded rare/legendary double-level roll for already equipped spells
      if (cur && cur.level <= 3) {
        pools.legendary.push({
          ...card,
          id: `spell2:${def.id}`,
          rarity: 'legendary',
          bonusLevels: 2,
          nextLevel: cur.level + 2,
          tags: ['+2 SEVİYE!', ...(def.levelTags[cur.level + 1] ?? [])].slice(0, 3),
        });
      }
    }

    // 3. Passives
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

      // Rare enhanced (+2) roll for common passives
      if (def.baseRarity === 'common' && cur <= 3) {
        pools.rare.push({
          ...card,
          id: `passive2:${def.id}`,
          rarity: 'rare',
          bonusLevels: 2,
          nextLevel: cur + 2,
          tags: ['+2 SEVİYE', ...def.tagsPerLevel].slice(0, 3),
        });
      }
    }

    // 4. Epic, Legendary & Divine Boons!
    for (const b of Object.values(BOONS)) {
      const cur = this.boons.get(b.id) ?? 0;
      if (cur >= b.maxStacks) continue;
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
      epic: ['epic', 'rare', 'common', 'legendary'],
      rare: ['rare', 'common', 'epic'],
      common: ['common', 'rare', 'epic'],
    };

    while (picked.length < 3) {
      const targetRarity = this.rollCardRarity();
      let chosen: UpgradeChoice | null = null;
      for (const r of fallbackOrder[targetRarity]) {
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
      this.player.xpToNext = Math.round(34 + this.player.level * 24 + Math.pow(this.player.level, 1.35) * 5.5);
      this.triggerLevelUp();
      return;
    }

    this.paused = false;
    this.emitHud();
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

    this.emitHud();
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

  emitHud(): void {
    const p = this.player;
    const bosses = this.enemies.filter((e) => e.kind === 'boss');
    const bossEntity = bosses[0] ?? null;
    const totalBossHp = bosses.reduce((s, b) => s + Math.max(0, b.hp), 0);
    const totalBossMaxHp = bosses.reduce((s, b) => s + b.maxHp, 0);
    const remaining = this.waveEnemiesToSpawn + this.waveElitesPending + this.enemies.length;

    this.callbacks.onHudUpdate({
      hp: Math.ceil(p.hp),
      maxHp: Math.ceil(p.maxHp),
      shield: Math.ceil(p.shield),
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
      dashCooldownRatio: p.dashMaxCooldown > 0 ? clamp(1 - p.dashCooldown / p.dashMaxCooldown, 0, 1) : 1,
      activeCooldownRatio: p.activeMaxCooldown > 0 ? clamp(1 - p.activeCooldown / p.activeMaxCooldown, 0, 1) : 1,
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
      boss: bossEntity
        ? {
            name: bosses.length > 1 ? 'AZRATH & NOCTIS' : (bossEntity.name ?? this.biome.bossName),
            title: bosses.length > 1 ? 'Çift Boss Finali' : (bossEntity.title ?? this.biome.bossTitle),
            hp: Math.ceil(totalBossHp),
            maxHp: Math.ceil(totalBossMaxHp),
            phase: Math.max(...bosses.map((b) => b.bossPhase)),
            count: bosses.length,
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
