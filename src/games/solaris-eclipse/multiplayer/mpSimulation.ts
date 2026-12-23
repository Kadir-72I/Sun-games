import { angleDiff, clamp, dist, randRange, TAU } from '../../../engine/math';
import { getBiomeById, getHeroById } from '../data';
import type { BiomeId, HeroDefinition, HeroId } from '../types';
import type {
  MpClientInput,
  MpMatchSummary,
  MpMode,
  MpQuickCard,
  MpRoomState,
  MpWorldSnapshot,
} from './protocol';

interface MpPlayerRuntime {
  id: string;
  name: string;
  hero: HeroDefinition;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  shield: number;
  downed: boolean;
  reviveProgress: number;
  dashTimer: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  dashDirX: number;
  dashDirY: number;
  invulnTimer: number;
  primaryTimer: number;
  activeCooldown: number;
  activeMaxCooldown: number;
  speedBoostTimer: number;
  berserkTimer: number;
  furyTimer: number;
  hasteBuffTimer: number;
  kills: number;
  damageDealt: number;
  roundWins: number;
  level: number;
  xp: number;
  xpToNext: number;
  dmgMult: number;
  hasteMult: number;
  speedMult: number;
  critBonus: number;
  orbitalsCount: number;
  orbitalAngle: number;
  auraLevel: number;
  auraTick: number;
  pendingCards: MpQuickCard[];
  input: MpClientInput;
}

interface MpEnemyRuntime {
  id: number;
  kind: 'wisp' | 'stalker' | 'brute' | 'caster' | 'elite' | 'boss';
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
  hitFlash: number;
  attackTimer: number;
  bossPhase: number;
  orbitCd: number;
}

interface MpProjectileRuntime {
  id: number;
  ownerId: string; // player id or 'enemy'
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  damage: number;
  color: string;
  core: string;
  life: number;
  pierce: number;
  hitIds: Set<string>;
  splashRadius?: number;
}

interface MpSlashRuntime {
  x: number;
  y: number;
  angle: number;
  arc: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
}

interface MpRuneRuntime {
  id: number;
  x: number;
  y: number;
  kind: 'heal' | 'shield' | 'fury' | 'haste';
}

interface MpShockwaveRuntime {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
}

const DEFAULT_INPUT: MpClientInput = {
  moveX: 0,
  moveY: 0,
  aimAngle: 0,
  attack: false,
  dash: false,
  active: false,
  pickCardIdx: -1,
};

/**
 * Host-authoritative Multiplayer Simulation for SOLARIS: Tutulma.
 * STRICT EQUALITY: Ignores all Güneş Ocağı upgrades & Arcane Vault unlocks!
 * Only each player's chosen Hero base stats & default kit apply.
 */
export class MultiplayerSimulation {
  readonly mode: MpMode;
  readonly biomeId: BiomeId;
  readonly arenaRadius: number;
  readonly totalWaves: number;

  players: MpPlayerRuntime[] = [];
  enemies: MpEnemyRuntime[] = [];
  projectiles: MpProjectileRuntime[] = [];
  slashes: MpSlashRuntime[] = [];
  runes: MpRuneRuntime[] = [];
  shockwaves: MpShockwaveRuntime[] = [];

  elapsed = 0;
  wave = 1;
  waveToSpawn = 0;
  waveTotal = 0;
  private spawnTimer = 0.6;
  private intermissionTimer = 0;

  // PvP Round state
  pvpRound = 1;
  readonly pvpMaxRounds = 3;
  private pvpRoundResetTimer = 0;
  private runeSpawnTimer = 6.5;

  banner: string | null = null;
  bannerSub: string | null = null;
  private bannerTimer = 0;

  ended = false;
  private nextId = 1;
  private onMatchEnd: (summary: MpMatchSummary) => void;

  constructor(room: MpRoomState, onMatchEnd: (summary: MpMatchSummary) => void) {
    this.mode = room.mode;
    this.biomeId = room.biomeId;
    const biome = getBiomeById(room.biomeId);
    this.arenaRadius = this.mode === 'pvp' ? 880 : Math.min(2200, biome.arenaRadius);
    this.totalWaves = this.mode === 'pvp' ? 0 : biome.totalWaves > 0 ? biome.totalWaves : 10;
    this.onMatchEnd = onMatchEnd;

    const count = room.players.length;
    room.players.forEach((rp, idx) => {
      const hero = getHeroById(rp.heroId as HeroId);
      const ang = (idx / Math.max(1, count)) * TAU;
      const spawnDist = this.mode === 'pvp' ? 420 : 120;
      const baseHp = this.mode === 'pvp' ? Math.round(hero.stats.maxHp * 2.1) : hero.stats.maxHp;

      this.players.push({
        id: rp.id,
        name: rp.name,
        hero,
        x: Math.cos(ang) * spawnDist,
        y: Math.sin(ang) * spawnDist,
        vx: 0,
        vy: 0,
        radius: 19,
        aimAngle: ang + Math.PI,
        hp: baseHp,
        maxHp: baseHp,
        shield: 0,
        downed: false,
        reviveProgress: 0,
        dashTimer: 0,
        dashCooldown: 0,
        dashMaxCooldown: hero.stats.dashCooldown,
        dashDirX: 1,
        dashDirY: 0,
        invulnTimer: 1.0,
        primaryTimer: 0,
        activeCooldown: 0,
        activeMaxCooldown: hero.activeCooldown,
        speedBoostTimer: 0,
        berserkTimer: 0,
        furyTimer: 0,
        hasteBuffTimer: 0,
        kills: 0,
        damageDealt: 0,
        roundWins: 0,
        level: 1,
        xp: 0,
        xpToNext: 45,
        dmgMult: 1,
        hasteMult: 1,
        speedMult: 1,
        critBonus: 0,
        orbitalsCount: this.mode === 'coop' && hero.defaultSpell === 'orbitals' ? 2 : 0,
        orbitalAngle: 0,
        auraLevel: this.mode === 'coop' && hero.defaultSpell === 'aura' ? 1 : 0,
        auraTick: 0.3,
        pendingCards: [],
        input: { ...DEFAULT_INPUT },
      });
    });

    if (this.mode === 'coop') {
      this.startCoopWave(1);
    } else {
      this.showBanner('RAUND 1 • ARENA DÜELLOSU', 'Eşit kahramanlar! İlk 2 raundu alan kazanır!', 3.0);
    }
  }

  private showBanner(title: string, sub: string, dur = 2.6): void {
    this.banner = title;
    this.bannerSub = sub;
    this.bannerTimer = dur;
  }

  setPlayerInput(playerId: string, input: MpClientInput): void {
    const p = this.players.find((pl) => pl.id === playerId);
    if (!p) return;
    // Latch edge-triggered actions so rapid taps between ticks aren't lost
    p.input = {
      moveX: clamp(input.moveX, -1, 1),
      moveY: clamp(input.moveY, -1, 1),
      aimAngle: Number.isFinite(input.aimAngle) ? input.aimAngle : p.aimAngle,
      attack: Boolean(input.attack),
      dash: p.input.dash || Boolean(input.dash),
      active: p.input.active || Boolean(input.active),
      pickCardIdx: input.pickCardIdx >= 0 ? input.pickCardIdx : p.input.pickCardIdx,
    };
  }

  removePlayer(playerId: string): void {
    const removed = this.players.find((pl) => pl.id === playerId);
    if (!removed) return;
    this.players = this.players.filter((pl) => pl.id !== playerId);
    this.showBanner(`${removed.name} ODADAN AYRILDI`, 'Maç kalan oyuncularla devam ediyor.', 2.2);
    if (this.players.length === 0) {
      this.ended = true;
    }
  }

  private startCoopWave(w: number): void {
    this.wave = w;
    const pMult = 1 + (this.players.length - 1) * 0.55;
    const isBossWave = w % 5 === 0;
    if (isBossWave) {
      const escorts = Math.round(4 * pMult);
      this.waveTotal = 1 + escorts;
      this.waveToSpawn = escorts;
      this.spawnBoss(w, pMult);
      this.showBanner(`DALGA ${w} • ORTAK BOSS!`, 'Tüm takım birlikte saldır!', 3.2);
    } else {
      const count = Math.round((8 + w * 3.4) * pMult);
      this.waveTotal = count;
      this.waveToSpawn = count;
      this.spawnTimer = 0.5;
      this.showBanner(
        `DALGA ${w} / ${this.totalWaves}`,
        `${count} gölge yaratığı geliyor • Herkes eşit güçte!`,
        2.4,
      );
    }
  }

  update(rawDt: number): void {
    if (this.ended) return;
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) {
        this.banner = null;
        this.bannerSub = null;
      }
    }

    if (this.pvpRoundResetTimer > 0) {
      this.pvpRoundResetTimer -= dt;
      if (this.pvpRoundResetTimer <= 0) {
        this.beginNextPvpRound();
      }
      this.updateShockwaves(dt);
      return;
    }

    this.updatePlayers(dt);
    this.updateProjectiles(dt);
    this.updateSlashes(dt);
    this.updateShockwaves(dt);

    if (this.mode === 'coop') {
      this.updateCoopMode(dt);
    } else {
      this.updatePvpMode(dt);
    }
  }

  private updatePlayers(dt: number): void {
    for (const p of this.players) {
      // Handle non-blocking quick card choice in Co-op!
      if (p.input.pickCardIdx >= 0 && p.pendingCards.length > 0) {
        const chosen = p.pendingCards[p.input.pickCardIdx];
        if (chosen) {
          this.applyQuickCard(p, chosen);
          p.pendingCards = [];
        }
        p.input.pickCardIdx = -1;
      }

      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
      if (p.activeCooldown > 0) p.activeCooldown = Math.max(0, p.activeCooldown - dt);
      if (p.primaryTimer > 0) p.primaryTimer = Math.max(0, p.primaryTimer - dt);
      if (p.speedBoostTimer > 0) p.speedBoostTimer = Math.max(0, p.speedBoostTimer - dt);
      if (p.berserkTimer > 0) p.berserkTimer = Math.max(0, p.berserkTimer - dt);
      if (p.furyTimer > 0) p.furyTimer = Math.max(0, p.furyTimer - dt);
      if (p.hasteBuffTimer > 0) p.hasteBuffTimer = Math.max(0, p.hasteBuffTimer - dt);

      if (p.downed) {
        p.vx *= 0.8;
        p.vy *= 0.8;
        p.input.dash = false;
        p.input.active = false;
        // Co-op teammate revive: alive teammate standing within 90px revives in 3s!
        if (this.mode === 'coop') {
          const rescuer = this.players.find(
            (other) => !other.downed && other.id !== p.id && dist(other.x, other.y, p.x, p.y) <= 95,
          );
          if (rescuer) {
            p.reviveProgress = Math.min(1, p.reviveProgress + dt / 3.0);
            if (p.reviveProgress >= 1) {
              p.downed = false;
              p.reviveProgress = 0;
              p.hp = Math.round(p.maxHp * 0.65);
              p.invulnTimer = 2.0;
              this.addShockwave(p.x, p.y, 130, '#34d399', 0.4);
              this.showBanner(`${p.name} KURTARILDI!`, `${rescuer.name} arkadaşını ayağa kaldırdı!`, 2.0);
            }
          } else {
            p.reviveProgress = Math.max(0, p.reviveProgress - dt * 0.35);
          }
        }
        continue;
      }

      p.aimAngle = p.input.aimAngle;

      // Dash
      if (p.input.dash && p.dashCooldown <= 0 && p.dashTimer <= 0) {
        p.dashCooldown = p.dashMaxCooldown;
        p.dashTimer = 0.21;
        p.invulnTimer = Math.max(p.invulnTimer, 0.28);
        const mLen = Math.hypot(p.input.moveX, p.input.moveY);
        if (mLen > 0.1) {
          p.dashDirX = p.input.moveX / mLen;
          p.dashDirY = p.input.moveY / mLen;
        } else {
          p.dashDirX = Math.cos(p.aimAngle);
          p.dashDirY = Math.sin(p.aimAngle);
        }
        this.addShockwave(p.x, p.y, 64, p.hero.color, 0.24);
      }
      p.input.dash = false;

      const speed =
        p.hero.stats.speed *
        p.speedMult *
        (p.speedBoostTimer > 0 ? 1.32 : 1) *
        (p.hasteBuffTimer > 0 ? 1.35 : 1);

      if (p.dashTimer > 0) {
        p.dashTimer -= dt;
        p.vx = p.dashDirX * speed * 3.0;
        p.vy = p.dashDirY * speed * 3.0;
      } else {
        p.vx += (p.input.moveX * speed - p.vx) * Math.min(1, 15 * dt);
        p.vy += (p.input.moveY * speed - p.vy) * Math.min(1, 15 * dt);
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const dCenter = Math.hypot(p.x, p.y);
      const limit = this.arenaRadius - p.radius - 10;
      if (dCenter > limit) {
        p.x = (p.x / dCenter) * limit;
        p.y = (p.y / dCenter) * limit;
      }

      // Primary attack
      if (p.input.attack && p.primaryTimer <= 0) {
        this.fireHeroPrimary(p);
      }

      // Active skill
      if (p.input.active && p.activeCooldown <= 0) {
        this.triggerHeroActive(p);
      }
      p.input.active = false;

      // Co-op passive hero spells (orbitals & aura)
      if (this.mode === 'coop') {
        if (p.orbitalsCount > 0) {
          p.orbitalAngle += 2.8 * p.hasteMult * dt;
          for (let i = 0; i < p.orbitalsCount; i++) {
            const a = p.orbitalAngle + (i / p.orbitalsCount) * TAU;
            const ox = p.x + Math.cos(a) * 95;
            const oy = p.y + Math.sin(a) * 95;
            for (const e of [...this.enemies]) {
              if (e.hp > 0 && e.orbitCd <= 0 && dist(ox, oy, e.x, e.y) <= 16 + e.radius) {
                e.orbitCd = 0.34;
                this.damageEnemy(p, e, 24 * p.dmgMult);
              }
            }
          }
        }
        if (p.auraLevel > 0) {
          p.hp = Math.min(p.maxHp, p.hp + (1.2 + p.auraLevel * 0.8) * dt);
          p.auraTick -= dt;
          if (p.auraTick <= 0) {
            p.auraTick = 0.36;
            const ar = 115 + p.auraLevel * 18;
            for (const e of [...this.enemies]) {
              if (e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= ar + e.radius) {
                this.damageEnemy(p, e, (12 + p.auraLevel * 5) * p.dmgMult);
              }
            }
          }
        }
      }
    }
  }

  private getPlayerDamage(p: MpPlayerRuntime): number {
    const fury = p.furyTimer > 0 ? 1.4 : 1;
    const berserk = p.berserkTimer > 0 ? 1.4 : 1;
    const pvpScale = this.mode === 'pvp' ? 0.62 : 1;
    return p.hero.stats.damage * p.dmgMult * fury * berserk * pvpScale;
  }

  private fireHeroPrimary(p: MpPlayerRuntime): void {
    const rate =
      p.hero.stats.attackRate *
      p.hasteMult *
      (p.hasteBuffTimer > 0 ? 1.3 : 1) *
      (p.berserkTimer > 0 ? 1.35 : 1);
    p.primaryTimer = 1 / rate;
    const dmg = this.getPlayerDamage(p);

    if (p.hero.id === 'paladin' || p.hero.id === 'berserker') {
      const isBersek = p.hero.id === 'berserker';
      const r = isBersek ? 144 : 128;
      const arc = isBersek ? Math.PI * 0.95 : Math.PI * 0.8;
      this.slashes.push({
        x: p.x,
        y: p.y,
        angle: p.aimAngle,
        arc,
        r,
        color: p.hero.color,
        life: 0.2,
        maxLife: 0.2,
      });

      if (this.mode === 'coop') {
        for (const e of [...this.enemies]) {
          if (e.hp <= 0) continue;
          const d = dist(p.x, p.y, e.x, e.y);
          const ang = Math.atan2(e.y - p.y, e.x - p.x);
          if (d <= r + e.radius && (Math.abs(angleDiff(p.aimAngle, ang)) <= arc * 0.56 || d < 50)) {
            this.damageEnemy(p, e, dmg);
            if (p.berserkTimer > 0) p.hp = Math.min(p.maxHp, p.hp + 4);
          }
        }
      } else {
        for (const target of this.players) {
          if (target.id === p.id || target.downed) continue;
          const d = dist(p.x, p.y, target.x, target.y);
          const ang = Math.atan2(target.y - p.y, target.x - p.x);
          if (d <= r + target.radius && (Math.abs(angleDiff(p.aimAngle, ang)) <= arc * 0.56 || d < 46)) {
            this.damagePlayer(target, dmg, p.x, p.y, p);
            if (p.berserkTimer > 0) p.hp = Math.min(p.maxHp, p.hp + 5);
          }
        }
      }

      if (!isBersek) {
        this.projectiles.push({
          id: this.nextId++,
          ownerId: p.id,
          x: p.x + Math.cos(p.aimAngle) * 24,
          y: p.y + Math.sin(p.aimAngle) * 24,
          vx: Math.cos(p.aimAngle) * 650,
          vy: Math.sin(p.aimAngle) * 650,
          r: 13,
          damage: dmg * 0.65,
          color: '#fbbf24',
          core: '#ffffff',
          life: 0.42,
          pierce: 2,
          hitIds: new Set(),
        });
      }
    } else if (p.hero.id === 'reaper') {
      [-0.08, 0.08].forEach((off) => {
        const a = p.aimAngle + off;
        this.projectiles.push({
          id: this.nextId++,
          ownerId: p.id,
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20,
          vx: Math.cos(a) * 860,
          vy: Math.sin(a) * 860,
          r: 8,
          damage: dmg * 0.72,
          color: '#c084fc',
          core: '#fde047',
          life: 0.65,
          pierce: 1,
          hitIds: new Set(),
        });
      });
    } else {
      const speed = p.hero.id === 'archer' ? 1000 : p.hero.id === 'engineer' ? 680 : 820;
      this.projectiles.push({
        id: this.nextId++,
        ownerId: p.id,
        x: p.x + Math.cos(p.aimAngle) * 24,
        y: p.y + Math.sin(p.aimAngle) * 24,
        vx: Math.cos(p.aimAngle) * speed,
        vy: Math.sin(p.aimAngle) * speed,
        r: p.hero.id === 'engineer' ? 11 : 9,
        damage: dmg,
        color: p.hero.color,
        core: '#ffffff',
        life: 0.95,
        pierce: p.hero.id === 'engineer' ? 0 : 3,
        splashRadius: p.hero.id === 'engineer' ? 68 : undefined,
        hitIds: new Set(),
      });
    }
  }

  private triggerHeroActive(p: MpPlayerRuntime): void {
    p.activeCooldown = p.activeMaxCooldown / p.hasteMult;
    const dmg = this.getPlayerDamage(p);

    if (p.hero.id === 'paladin') {
      p.shield = Math.min(90, p.shield + 48);
      const rad = 225;
      this.addShockwave(p.x, p.y, rad, '#fbbf24', 0.42);
      if (this.mode === 'coop') {
        for (const e of [...this.enemies]) {
          if (e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= rad + e.radius) {
            this.damageEnemy(p, e, dmg * 2.6);
          }
        }
      } else {
        for (const t of this.players) {
          if (t.id !== p.id && !t.downed && dist(p.x, p.y, t.x, t.y) <= rad + t.radius) {
            this.damagePlayer(t, dmg * 1.9, p.x, p.y, p);
          }
        }
      }
    } else if (p.hero.id === 'berserker') {
      p.berserkTimer = 5.0;
      this.addShockwave(p.x, p.y, 170, '#f43f5e', 0.36);
    } else if (p.hero.id === 'archer') {
      for (let i = 0; i < 7; i++) {
        const a = p.aimAngle + (i - 3) * 0.14;
        this.projectiles.push({
          id: this.nextId++,
          ownerId: p.id,
          x: p.x + Math.cos(a) * 22,
          y: p.y + Math.sin(a) * 22,
          vx: Math.cos(a) * 1020,
          vy: Math.sin(a) * 1020,
          r: 9,
          damage: dmg * 1.5,
          color: '#38bdf8',
          core: '#fde047',
          life: 0.9,
          pierce: 3,
          hitIds: new Set(),
        });
      }
      this.addShockwave(p.x, p.y, 90, '#38bdf8', 0.25);
    } else {
      // Oracle, Reaper, Engineer radial burst!
      const count = 12;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + p.aimAngle;
        this.projectiles.push({
          id: this.nextId++,
          ownerId: p.id,
          x: p.x + Math.cos(a) * 20,
          y: p.y + Math.sin(a) * 20,
          vx: Math.cos(a) * 760,
          vy: Math.sin(a) * 760,
          r: 10,
          damage: dmg * 1.75,
          color: p.hero.color,
          core: '#ffffff',
          life: 0.72,
          pierce: 2,
          hitIds: new Set(),
        });
      }
      p.speedBoostTimer = 2.6;
      this.addShockwave(p.x, p.y, 145, p.hero.color, 0.35);
    }
  }

  private updateProjectiles(dt: number): void {
    if (this.projectiles.length > 150) {
      this.projectiles.splice(0, this.projectiles.length - 150);
    }
    const snap = [...this.projectiles];
    for (const pr of snap) {
      const idx = this.projectiles.indexOf(pr);
      if (idx === -1) continue;
      pr.life -= dt;
      if (pr.life <= 0) {
        this.projectiles.splice(idx, 1);
        continue;
      }
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (pr.ownerId === 'enemy') {
        for (const p of this.players) {
          if (p.downed) continue;
          if (dist(pr.x, pr.y, p.x, p.y) <= pr.r + p.radius - 3) {
            this.damagePlayer(p, pr.damage, pr.x, pr.y, null);
            const cur = this.projectiles.indexOf(pr);
            if (cur !== -1) this.projectiles.splice(cur, 1);
            break;
          }
        }
        continue;
      }

      const owner = this.players.find((pl) => pl.id === pr.ownerId);
      if (!owner) continue;

      if (this.mode === 'coop') {
        for (const e of [...this.enemies]) {
          if (e.hp <= 0 || pr.hitIds.has(`e:${e.id}`)) continue;
          if (dist(pr.x, pr.y, e.x, e.y) <= pr.r + e.radius) {
            pr.hitIds.add(`e:${e.id}`);
            this.damageEnemy(owner, e, pr.damage);
            if (pr.splashRadius) {
              this.addShockwave(pr.x, pr.y, pr.splashRadius, pr.color, 0.22);
              for (const other of [...this.enemies]) {
                if (other.hp > 0 && other.id !== e.id && dist(pr.x, pr.y, other.x, other.y) <= pr.splashRadius + other.radius) {
                  this.damageEnemy(owner, other, pr.damage * 0.6);
                }
              }
            }
            if (pr.pierce > 0) pr.pierce--;
            else {
              const cur = this.projectiles.indexOf(pr);
              if (cur !== -1) this.projectiles.splice(cur, 1);
              break;
            }
          }
        }
      } else {
        // PvP: damage opposing players!
        for (const target of this.players) {
          if (target.id === pr.ownerId || target.downed || pr.hitIds.has(target.id)) continue;
          if (dist(pr.x, pr.y, target.x, target.y) <= pr.r + target.radius) {
            pr.hitIds.add(target.id);
            this.damagePlayer(target, pr.damage, pr.x, pr.y, owner);
            if (pr.splashRadius) this.addShockwave(pr.x, pr.y, pr.splashRadius, pr.color, 0.22);
            const cur = this.projectiles.indexOf(pr);
            if (cur !== -1) this.projectiles.splice(cur, 1);
            break;
          }
        }
      }
    }
  }

  private updateCoopMode(dt: number): void {
    // Check wipe (all players downed)
    if (this.players.every((p) => p.downed)) {
      this.finishCoop(false);
      return;
    }

    if (this.intermissionTimer > 0) {
      this.intermissionTimer -= dt;
      if (this.intermissionTimer <= 0) {
        this.startCoopWave(this.wave + 1);
      }
      return;
    }

    // Spawn enemies
    const maxConc = Math.min(32, 10 + this.wave * 2 + this.players.length * 3);
    if (this.waveToSpawn > 0 && this.enemies.length < maxConc) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = Math.max(0.42, 1.05 - this.wave * 0.04);
        this.spawnCoopEnemy();
        this.waveToSpawn--;
      }
    }

    // Update enemies
    const alivePlayers = this.players.filter((p) => !p.downed);
    for (const e of [...this.enemies]) {
      if (e.hp <= 0) continue;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 6);
      if (e.orbitCd > 0) e.orbitCd = Math.max(0, e.orbitCd - dt);

      // Chase nearest alive player
      let target = alivePlayers[0];
      let bestD = Infinity;
      for (const ap of alivePlayers) {
        const d = dist(e.x, e.y, ap.x, ap.y);
        if (d < bestD) {
          bestD = d;
          target = ap;
        }
      }
      if (!target) continue;

      const ang = Math.atan2(target.y - e.y, target.x - e.x);
      e.vx += (Math.cos(ang) * e.speed - e.vx) * Math.min(1, 5 * dt);
      e.vy += (Math.sin(ang) * e.speed - e.vy) * Math.min(1, 5 * dt);
      e.x += e.vx * dt;
      e.y += e.vy * dt;

      if (e.kind === 'caster' || e.kind === 'boss') {
        e.attackTimer -= dt;
        if (e.attackTimer <= 0) {
          e.attackTimer = e.kind === 'boss' ? 2.2 : 2.9;
          const bolts = e.kind === 'boss' ? 12 : 1;
          for (let b = 0; b < bolts; b++) {
            const a = bolts === 1 ? ang : ang + (b / bolts) * TAU;
            this.projectiles.push({
              id: this.nextId++,
              ownerId: 'enemy',
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * 290,
              vy: Math.sin(a) * 290,
              r: e.kind === 'boss' ? 9 : 7,
              damage: e.damage,
              color: e.kind === 'boss' ? e.color : '#f43f5e',
              core: '#ffffff',
              life: 3.0,
              pierce: 0,
              hitIds: new Set(),
            });
          }
        }
      }

      if (dist(e.x, e.y, target.x, target.y) <= e.radius + target.radius - 3) {
        this.damagePlayer(target, e.damage, e.x, e.y, null);
      }
    }

    // Check wave clear
    if (this.waveToSpawn === 0 && this.enemies.length === 0) {
      if (this.wave >= this.totalWaves) {
        this.finishCoop(true);
        return;
      }
      this.intermissionTimer = 2.6;
      for (const p of this.players) {
        if (p.downed) {
          p.downed = false;
          p.reviveProgress = 0;
          p.hp = Math.round(p.maxHp * 0.6);
        } else {
          p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.18));
        }
      }
      this.showBanner(`DALGA ${this.wave} TEMİZLENDİ!`, `Dalga ${this.wave + 1} başlıyor...`, 2.4);
    }
  }

  private spawnCoopEnemy(): void {
    const alive = this.players.filter((p) => !p.downed);
    const anchor = alive[Math.floor(Math.random() * alive.length)] ?? this.players[0];
    const a = Math.random() * TAU;
    const r = randRange(540, 740);
    const x = clamp(anchor.x + Math.cos(a) * r, -this.arenaRadius + 80, this.arenaRadius - 80);
    const y = clamp(anchor.y + Math.sin(a) * r, -this.arenaRadius + 80, this.arenaRadius - 80);

    const pScale = 1 + (this.players.length - 1) * 0.35;
    const wScale = (0.9 + (this.wave - 1) * 0.16) * pScale;
    const roll = Math.random();
    const kind: MpEnemyRuntime['kind'] =
      this.wave >= 3 && roll < 0.24 ? 'caster' : this.wave >= 2 && roll < 0.45 ? 'brute' : roll < 0.72 ? 'stalker' : 'wisp';

    const specs = {
      wisp: { hp: 38, spd: 142, r: 13, dmg: 10, c: '#a855f7', core: '#f3e8ff', xp: 18 },
      stalker: { hp: 62, spd: 158, r: 16, dmg: 13, c: '#f43f5e', core: '#ffe4e6', xp: 24 },
      brute: { hp: 145, spd: 94, r: 24, dmg: 19, c: '#ea580c', core: '#fef08a', xp: 36 },
      caster: { hp: 72, spd: 112, r: 16, dmg: 14, c: '#8b5cf6', core: '#f472b6', xp: 30 },
    }[kind];

    const hp = Math.round(specs.hp * wScale);
    this.enemies.push({
      id: this.nextId++,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: specs.r,
      hp,
      maxHp: hp,
      speed: specs.spd,
      damage: specs.dmg,
      color: specs.c,
      coreColor: specs.core,
      xpValue: specs.xp,
      hitFlash: 0,
      attackTimer: randRange(1.8, 3.0),
      bossPhase: 1,
      orbitCd: 0,
    });
  }

  private spawnBoss(w: number, pMult: number): void {
    const bossHp = Math.round((1900 + w * 220) * pMult);
    this.enemies.push({
      id: this.nextId++,
      kind: 'boss',
      name: w >= 10 ? 'AZRATH' : 'MALAKOR',
      title: w >= 10 ? 'Güneş Yutan' : 'Karanlık Rahip',
      x: 0,
      y: -360,
      vx: 0,
      vy: 0,
      radius: 48,
      hp: bossHp,
      maxHp: bossHp,
      speed: 118,
      damage: 22,
      color: w >= 10 ? '#f97316' : '#a855f7',
      coreColor: '#fde047',
      xpValue: 180,
      hitFlash: 0,
      attackTimer: 2.0,
      bossPhase: 1,
      orbitCd: 0,
    });
  }

  private damageEnemy(attacker: MpPlayerRuntime, e: MpEnemyRuntime, rawDmg: number): void {
    if (e.hp <= 0) return;
    const isCrit = Math.random() < clamp(attacker.hero.stats.critChance + attacker.critBonus, 0, 0.9);
    const dmg = Math.max(1, Math.round(rawDmg * (isCrit ? 1.85 : 1)));
    e.hp -= dmg;
    e.hitFlash = 1;
    attacker.damageDealt += dmg;

    if (e.hp <= 0) {
      const idx = this.enemies.indexOf(e);
      if (idx !== -1) this.enemies.splice(idx, 1);
      attacker.kills++;
      this.addShockwave(e.x, e.y, e.kind === 'boss' ? 280 : 65, e.color, 0.35);

      // Share XP across all players so nobody falls behind!
      for (const pl of this.players) {
        if (pl.downed) continue;
        pl.xp += e.xpValue;
        if (pl.xp >= pl.xpToNext && pl.pendingCards.length === 0) {
          pl.xp -= pl.xpToNext;
          pl.level++;
          pl.xpToNext = Math.round(45 + pl.level * 28);
          pl.pendingCards = this.rollQuickCards();
        }
      }

      if (e.kind === 'boss') {
        this.waveToSpawn = 0;
        this.enemies = [];
      }
    }
  }

  private rollQuickCards(): MpQuickCard[] {
    const pool: MpQuickCard[] = [
      { id: 'dmg', title: 'Güneş Kudreti', tag: '+%20 Hasar', color: '#f97316', kind: 'damage' },
      { id: 'haste', title: 'Zaman Akışı', tag: '+%16 Hız', color: '#fbbf24', kind: 'haste' },
      { id: 'hp', title: 'Altın Kalp', tag: '+40 Can & Şifa', color: '#34d399', kind: 'hp' },
      { id: 'spd', title: 'Rüzgâr Adımı', tag: '+%12 Hareket', color: '#38bdf8', kind: 'speed' },
      { id: 'crit', title: 'Keskin Işık', tag: '+%12 Kritik', color: '#fde047', kind: 'crit' },
      { id: 'orb', title: 'Güneş Uydusu', tag: '+1 Dönen Küre', color: '#fbbf24', kind: 'spell', spellId: 'orbitals' },
      { id: 'aura', title: 'Kutsal Hâle', tag: 'Alan + Şifa/sn', color: '#34d399', kind: 'spell', spellId: 'aura' },
    ];
    return pool.sort(() => Math.random() - 0.5).slice(0, 3);
  }

  private applyQuickCard(p: MpPlayerRuntime, c: MpQuickCard): void {
    if (c.kind === 'damage') p.dmgMult += 0.2;
    else if (c.kind === 'haste') p.hasteMult += 0.16;
    else if (c.kind === 'hp') {
      p.maxHp += 40;
      p.hp = Math.min(p.maxHp, p.hp + 55);
    } else if (c.kind === 'speed') p.speedMult += 0.12;
    else if (c.kind === 'crit') p.critBonus += 0.12;
    else if (c.kind === 'spell' && c.spellId === 'orbitals') {
      p.orbitalsCount = Math.min(6, p.orbitalsCount + 1);
    } else if (c.kind === 'spell' && c.spellId === 'aura') {
      p.auraLevel = Math.min(5, p.auraLevel + 1);
    }
    this.addShockwave(p.x, p.y, 110, c.color, 0.35);
  }

  private updatePvpMode(dt: number): void {
    // Spawn tactical arena power runes
    this.runeSpawnTimer -= dt;
    if (this.runeSpawnTimer <= 0 && this.runes.length < 3) {
      this.runeSpawnTimer = 7.0;
      const kinds: MpRuneRuntime['kind'][] = ['heal', 'shield', 'fury', 'haste'];
      const a = Math.random() * TAU;
      const r = randRange(120, this.arenaRadius * 0.65);
      this.runes.push({
        id: this.nextId++,
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        kind: kinds[Math.floor(Math.random() * kinds.length)],
      });
    }

    // Rune pickups
    for (let i = this.runes.length - 1; i >= 0; i--) {
      const rn = this.runes[i];
      for (const p of this.players) {
        if (p.downed) continue;
        if (dist(p.x, p.y, rn.x, rn.y) <= p.radius + 22) {
          if (rn.kind === 'heal') p.hp = Math.min(p.maxHp, p.hp + 55);
          else if (rn.kind === 'shield') p.shield = Math.min(100, p.shield + 50);
          else if (rn.kind === 'fury') p.furyTimer = 6.5;
          else if (rn.kind === 'haste') p.hasteBuffTimer = 6.5;
          this.addShockwave(rn.x, rn.y, 90, '#fde047', 0.3);
          this.runes.splice(i, 1);
          break;
        }
      }
    }

    // Check PvP round end (1 or 0 players standing)
    const alive = this.players.filter((p) => !p.downed);
    if (this.players.length >= 2 && alive.length <= 1) {
      const winner = alive[0];
      if (winner) {
        winner.roundWins++;
        this.showBanner(`RAUND ${this.pvpRound} KAZANANI: ${winner.name}`, `Skor: ${winner.roundWins} / 2`, 2.4);
      } else {
        this.showBanner(`RAUND ${this.pvpRound} BERABERE!`, 'Yeni raund başlıyor...', 2.4);
      }

      if ((winner && winner.roundWins >= 2) || this.pvpRound >= this.pvpMaxRounds) {
        this.finishPvp();
      } else {
        this.pvpRound++;
        this.pvpRoundResetTimer = 2.6;
      }
    }
  }

  private beginNextPvpRound(): void {
    this.projectiles = [];
    this.slashes = [];
    this.runes = [];
    const count = this.players.length;
    this.players.forEach((p, idx) => {
      const a = (idx / Math.max(1, count)) * TAU + Math.random() * 0.5;
      p.x = Math.cos(a) * 420;
      p.y = Math.sin(a) * 420;
      p.vx = 0;
      p.vy = 0;
      p.hp = p.maxHp;
      p.shield = 0;
      p.downed = false;
      p.invulnTimer = 1.0;
      p.furyTimer = 0;
      p.hasteBuffTimer = 0;
      p.berserkTimer = 0;
    });
    this.showBanner(`RAUND ${this.pvpRound} BAŞLADI!`, 'Dövüş!', 1.8);
  }

  private damagePlayer(
    target: MpPlayerRuntime,
    rawDmg: number,
    srcX: number,
    srcY: number,
    attacker: MpPlayerRuntime | null,
  ): void {
    if (target.invulnTimer > 0 || target.downed || this.ended) return;
    const dmg = Math.max(3, Math.round(rawDmg));
    target.invulnTimer = this.mode === 'pvp' ? 0.24 : 0.65;

    const ang = Math.atan2(target.y - srcY, target.x - srcX);
    target.vx += Math.cos(ang) * 200;
    target.vy += Math.sin(ang) * 200;

    let rem = dmg;
    if (target.shield > 0) {
      const abs = Math.min(target.shield, rem);
      target.shield -= abs;
      rem -= abs;
    }
    target.hp -= rem;
    if (attacker) attacker.damageDealt += dmg;

    if (target.hp <= 0) {
      target.hp = 0;
      target.downed = true;
      target.reviveProgress = 0;
      if (attacker) attacker.kills++;
      this.addShockwave(target.x, target.y, 120, '#f43f5e', 0.4);
      if (this.mode === 'coop') {
        this.showBanner(`${target.name} DÜŞTÜ!`, 'Yanına gidip 3 sn durarak kaldırabilirsin!', 2.5);
      }
    }
  }

  private updateSlashes(dt: number): void {
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }
  }

  private updateShockwaves(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      s.r = s.maxR * (1 - s.life / s.maxLife);
    }
  }

  private addShockwave(x: number, y: number, maxR: number, color: string, maxLife: number): void {
    if (this.shockwaves.length >= 36) this.shockwaves.shift();
    this.shockwaves.push({ x, y, r: maxR * 0.15, maxR, color, life: maxLife, maxLife });
  }

  private finishCoop(victory: boolean): void {
    if (this.ended) return;
    this.ended = true;
    const summary: MpMatchSummary = {
      mode: 'coop',
      victory,
      waveReached: this.wave,
      elapsed: this.elapsed,
      results: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        heroId: p.hero.id,
        kills: p.kills,
        damageDealt: p.damageDealt,
        roundWins: 0,
        // Fair, modest Essence reward (no boosting!)
        essenceReward: Math.min(
          38,
          Math.max(4, Math.round(this.wave * 3 + Math.min(10, p.kills / 12) + (victory ? 12 : 0))),
        ),
      })),
    };
    this.onMatchEnd(summary);
  }

  private finishPvp(): void {
    if (this.ended) return;
    this.ended = true;
    const sorted = [...this.players].sort((a, b) => b.roundWins - a.roundWins || b.damageDealt - a.damageDealt);
    const champ = sorted[0];
    const summary: MpMatchSummary = {
      mode: 'pvp',
      victory: true,
      winnerName: champ?.name,
      waveReached: this.pvpRound,
      elapsed: this.elapsed,
      results: sorted.map((p, idx) => ({
        id: p.id,
        name: p.name,
        heroId: p.hero.id,
        kills: p.kills,
        damageDealt: p.damageDealt,
        roundWins: p.roundWins,
        essenceReward: idx === 0 ? 18 : 8,
      })),
    };
    this.onMatchEnd(summary);
  }

  createSnapshot(): MpWorldSnapshot {
    return {
      mode: this.mode,
      biomeId: this.biomeId,
      arenaRadius: this.arenaRadius,
      elapsed: this.elapsed,
      wave: this.wave,
      totalWaves: this.totalWaves,
      waveRemaining: this.waveToSpawn + this.enemies.length,
      pvpRound: this.pvpRound,
      pvpMaxRounds: this.pvpMaxRounds,
      banner: this.banner,
      bannerSub: this.bannerSub,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        heroId: p.hero.id,
        color: p.hero.color,
        x: Math.round(p.x),
        y: Math.round(p.y),
        aimAngle: Number(p.aimAngle.toFixed(2)),
        hp: Math.ceil(p.hp),
        maxHp: Math.ceil(p.maxHp),
        shield: Math.ceil(p.shield),
        downed: p.downed,
        reviveProgress: Number(p.reviveProgress.toFixed(2)),
        dashRatio: clamp(1 - p.dashCooldown / p.dashMaxCooldown, 0, 1),
        activeRatio: clamp(1 - p.activeCooldown / p.activeMaxCooldown, 0, 1),
        activeCooldownSec: Number(p.activeCooldown.toFixed(1)),
        berserk: p.berserkTimer > 0,
        furyTimer: Number(p.furyTimer.toFixed(1)),
        kills: p.kills,
        damageDealt: p.damageDealt,
        roundWins: p.roundWins,
        level: p.level,
        xpRatio: clamp(p.xp / Math.max(1, p.xpToNext), 0, 1),
        pendingCards: p.pendingCards,
        orbitalsCount: p.orbitalsCount,
        orbitalAngle: Number(p.orbitalAngle.toFixed(2)),
        auraRadius: p.auraLevel > 0 ? 115 + p.auraLevel * 18 : 0,
      })),
      enemies: this.enemies.map((e) => ({
        id: e.id,
        kind: e.kind,
        name: e.name,
        title: e.title,
        x: Math.round(e.x),
        y: Math.round(e.y),
        radius: e.radius,
        hp: Math.ceil(e.hp),
        maxHp: Math.ceil(e.maxHp),
        color: e.color,
        coreColor: e.coreColor,
        hitFlash: e.hitFlash > 0.25,
        bossPhase: e.bossPhase,
      })),
      projectiles: this.projectiles.map((pr) => ({
        x: Math.round(pr.x),
        y: Math.round(pr.y),
        vx: Math.round(pr.vx),
        vy: Math.round(pr.vy),
        r: pr.r,
        color: pr.color,
        core: pr.core,
        ownerId: pr.ownerId,
      })),
      slashes: this.slashes.map((s) => ({
        x: Math.round(s.x),
        y: Math.round(s.y),
        angle: Number(s.angle.toFixed(2)),
        arc: s.arc,
        r: s.r,
        color: s.color,
        ratio: clamp(s.life / s.maxLife, 0, 1),
      })),
      runes: this.runes.map((r) => ({ id: r.id, x: Math.round(r.x), y: Math.round(r.y), kind: r.kind })),
      shockwaves: this.shockwaves.map((s) => ({
        x: Math.round(s.x),
        y: Math.round(s.y),
        r: Math.round(s.r),
        color: s.color,
        ratio: clamp(s.life / s.maxLife, 0, 1),
      })),
    };
  }
}
