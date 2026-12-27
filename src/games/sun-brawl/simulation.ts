import { brawlAudio } from './audio';
import type { KoEffectFx } from './brawlerSprites';
import { BOT_NAMES, BRAWLER_LIST, BRAWLERS, scaleStatByLevel } from './data';
import { createArenaMap, TILE_SIZE } from './maps';
import type {
  BallEntity,
  BrawlArenaMap,
  BrawlDifficulty,
  BrawlerId,
  BrawlMode,
  BrawlNetEvent,
  BrawlPinKind,
  BrawlPlayerInput,
  CrateEntity,
  FighterEntity,
  FighterMatchStat,
  FloatingTextFx,
  GroundDecalFx,
  GroundZoneEntity,
  KillFeedItem,
  LightningArcFx,
  MatchResultSummary,
  ParticleFx,
  PickupEntity,
  ProjectileEntity,
  SafeEntity,
  TileKind,
  TurretEntity,
} from './types';

export interface MatchStartConfig {
  mode: BrawlMode;
  playerId: string;
  playerName: string;
  playerBrawler: BrawlerId;
  playerLevel: number;
  playerHasStarPower?: boolean;
  botDifficulty?: BrawlDifficulty;
  isMultiplayer: boolean;
  humanPlayers?: {
    id: string;
    name: string;
    brawlerId: BrawlerId;
    team: 'blue' | 'red';
  }[];
}

const BOT_DIFF_PARAMS: Record<
  BrawlDifficulty,
  {
    reactionSec: number;
    aimJitter: number;
    fireCooldownMin: number;
    fireCooldownVar: number;
    superChance: number;
    leadFactor: number;
    burstShots: number;
    burstGap: number;
    dodgeWeight: number;
    gadgetChance: number;
  }
> = {
  easy: {
    reactionSec: 0.58,
    aimJitter: 0.28,
    fireCooldownMin: 0.92,
    fireCooldownVar: 0.5,
    superChance: 0.4,
    leadFactor: 0.25,
    burstShots: 1,
    burstGap: 0.36,
    dodgeWeight: 0,
    gadgetChance: 0.3,
  },
  normal: {
    reactionSec: 0.3,
    aimJitter: 0.14,
    fireCooldownMin: 0.62,
    fireCooldownVar: 0.32,
    superChance: 0.72,
    leadFactor: 0.68,
    burstShots: 2,
    burstGap: 0.26,
    dodgeWeight: 0.62,
    gadgetChance: 0.58,
  },
  hard: {
    reactionSec: 0.14,
    aimJitter: 0.055,
    fireCooldownMin: 0.4,
    fireCooldownVar: 0.18,
    superChance: 0.92,
    leadFactor: 0.96,
    burstShots: 3,
    burstGap: 0.2,
    dodgeWeight: 0.95,
    gadgetChance: 0.85,
  },
};

const ATTACK_PROJ_SPEED: Record<string, number> = {
  shotgun: 690,
  stream: 820,
  melee: 540,
  wave: 520,
  bounce: 640,
  lob: 480,
  sniper: 1080,
  poison_fan: 740,
};

export class SunBrawlSimulation {
  public map: BrawlArenaMap;
  public mode: BrawlMode;
  public botDifficulty: BrawlDifficulty;
  public isMultiplayer: boolean;
  public localPlayerId: string;

  public fighters: FighterEntity[] = [];
  public projectiles: ProjectileEntity[] = [];
  public turrets: TurretEntity[] = [];
  public crates: CrateEntity[] = [];
  public pickups: PickupEntity[] = [];
  public zones: GroundZoneEntity[] = [];
  public safes: SafeEntity[] = [];
  public decals: GroundDecalFx[] = [];
  public ball: BallEntity | null = null;
  public particles: ParticleFx[] = [];
  public koEffects: KoEffectFx[] = [];
  public lightningArcs: LightningArcFx[] = [];
  public floatingTexts: FloatingTextFx[] = [];
  public killFeed: KillFeedItem[] = [];

  public elapsedSec = 0;
  public introTimer = 1.45;
  public matchTimerSec = 150;
  public finished = false;
  public result: MatchResultSummary | null = null;
  public screenShake = 0;
  public hitStopTimer = 0;
  public banner: { text: string; sub: string; color: string; ttl: number } | null = null;
  public multiKillBanner: { text: string; color: string; ttl: number } | null = null;
  public superReadyBannerTtl = 0;
  public hyperUsedByPlayer = false;

  // Showdown state
  public gasMargin = 0;
  public aliveCount = 10;
  public eliminationRankById = new Map<string, number>();

  // Gem Grab state
  public gemSpawnTimer = 3.0;
  public blueGems = 0;
  public redGems = 0;
  public countdownTeam: 'blue' | 'red' | null = null;
  public countdownSec = 15.0;

  // Brawl Ball state
  public blueGoals = 0;
  public redGoals = 0;
  public goalResetTimer = 0;
  public overtimeActive = false;

  // Compact MP delta state & audio/VFX events
  private brokenTileSet = new Set<number>();
  private pendingNetEvents: BrawlNetEvent[] = [];

  // Knockout state (3v3 Bo3)
  public knockoutRoundsBlue = 0;
  public knockoutRoundsRed = 0;
  public knockoutRoundNum = 1;
  public knockoutRoundResetTimer = 0;
  public knockoutRoundElapsed = 0;

  // Heist warnings
  private safeWarnedBlue = false;
  private safeWarnedRed = false;

  private nextProjId = 1;
  private nextEntityId = 1;
  private inputs = new Map<string, BrawlPlayerInput>();
  private gasTickAccum = 0;
  private onFinish?: (res: MatchResultSummary) => void;
  private localPlayerGoals = 0;

  constructor(config: MatchStartConfig, onFinish?: (res: MatchResultSummary) => void) {
    this.mode = config.mode;
    this.botDifficulty = config.botDifficulty ?? 'normal';
    this.isMultiplayer = config.isMultiplayer;
    this.localPlayerId = config.playerId;
    this.onFinish = onFinish;
    this.map = createArenaMap(config.mode);

    this.initEntities(config);
  }

  public get worldWidth(): number {
    return this.map.cols * this.map.tileSize;
  }

  public get worldHeight(): number {
    return this.map.rows * this.map.tileSize;
  }

  public getLocalFighter(): FighterEntity | undefined {
    return this.fighters.find((f) => f.id === this.localPlayerId);
  }

  public setInput(playerId: string, input: BrawlPlayerInput): void {
    this.inputs.set(playerId, input);
  }

  /** Real MP Bot Takeover: flips fighter between AI and human cleanly on disconnect/reconnect! */
  public setPlayerBotTakeover(playerId: string, botActive: boolean): void {
    const f = this.fighters.find((x) => x.id === playerId);
    if (!f) return;
    f.isHuman = !botActive;
    f.aiPath = [];
    f.aiThinkTimer = 0;
    if (botActive) {
      this.inputs.delete(playerId);
    }
  }

  private pushNetEvent(ev: BrawlNetEvent): void {
    if (!this.isMultiplayer) return;
    if (this.pendingNetEvents.length < 28) {
      this.pendingNetEvents.push(ev);
    }
  }

  public getBrokenTileIndices(): Iterable<number> {
    return this.brokenTileSet;
  }

  public getBrokenTileCount(): number {
    return this.brokenTileSet.size;
  }

  public getTile(col: number, row: number): TileKind {
    if (col < 0 || row < 0 || col >= this.map.cols || row >= this.map.rows) return 'steel';
    return this.map.tiles[row * this.map.cols + col];
  }

  public setTile(col: number, row: number, kind: TileKind): void {
    if (col < 0 || row < 0 || col >= this.map.cols || row >= this.map.rows) return;
    const idx = row * this.map.cols + col;
    const prev = this.map.tiles[idx];
    this.map.tiles[idx] = kind;
    if (kind === 'floor' && (prev === 'wall' || prev === 'bush')) {
      this.brokenTileSet.add(idx);
    }
  }

  /** Snap any world coordinate to the nearest walkable tile center so bots never target inside walls/water. */
  private snapToWalkable(x: number, y: number): { x: number; y: number } {
    const cols = this.map.cols;
    const rows = this.map.rows;
    const c0 = Math.max(1, Math.min(cols - 2, Math.floor(x / TILE_SIZE)));
    const r0 = Math.max(1, Math.min(rows - 2, Math.floor(y / TILE_SIZE)));
    if (this.isWalkableTile(c0, r0)) return { x, y };
    for (let rad = 1; rad <= 4; rad++) {
      let best: { x: number; y: number } | null = null;
      let bestD = Infinity;
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          const nc = c0 + dc;
          const nr = r0 + dr;
          if (nc <= 0 || nr <= 0 || nc >= cols - 1 || nr >= rows - 1) continue;
          if (!this.isWalkableTile(nc, nr)) continue;
          const wx = (nc + 0.5) * TILE_SIZE;
          const wy = (nr + 0.5) * TILE_SIZE;
          const d = Math.hypot(wx - x, wy - y);
          if (d < bestD) {
            bestD = d;
            best = { x: wx, y: wy };
          }
        }
      }
      if (best) return best;
    }
    return { x: this.worldWidth * 0.5, y: this.worldHeight * 0.5 };
  }

  /** Compute directional Jump Pad landing point based on pad position & mode! */
  private getJumpPadLanding(padCol: number, padRow: number): { x: number; y: number } {
    const px = (padCol + 0.5) * TILE_SIZE;
    const py = (padRow + 0.5) * TILE_SIZE;
    const cxW = this.worldWidth * 0.5;
    const cyW = this.worldHeight * 0.5;
    let tx: number;
    let ty: number;

    if (this.mode === 'heist' || this.mode === 'knockout' || this.mode === 'gem_grab') {
      // Launch forward horizontally across mid-lane with slight vertical dive toward action!
      const dirX = px < cxW ? 1 : -1;
      const dirY = py < cyW ? 1 : -1;
      const horizDist = this.mode === 'heist' ? TILE_SIZE * 6.2 : TILE_SIZE * 4.8;
      const vertDist = TILE_SIZE * 2.2;
      tx = px + dirX * horizDist;
      ty = py + dirY * vertDist;
    } else {
      // Showdown: launch diagonally inward toward the outer edge of the central arena
      const ang = Math.atan2(cyW - py, cxW - px);
      const dist = Math.min(340, Math.max(220, Math.hypot(cxW - px, cyW - py) * 0.58));
      tx = px + Math.cos(ang) * dist;
      ty = py + Math.sin(ang) * dist;
    }

    tx = Math.max(TILE_SIZE * 1.5, Math.min(this.worldWidth - TILE_SIZE * 1.5, tx));
    ty = Math.max(TILE_SIZE * 1.5, Math.min(this.worldHeight - TILE_SIZE * 1.5, ty));
    return this.snapToWalkable(tx, ty);
  }

  public isWalkableTile(col: number, row: number): boolean {
    const k = this.getTile(col, row);
    return k !== 'wall' && k !== 'steel' && k !== 'water';
  }

  /** Fast Grid BFS Pathfinding so bots NEVER walk into walls or jitter in the center! */
  public findGridPath(
    sx: number,
    sy: number,
    tx: number,
    ty: number,
  ): { x: number; y: number }[] {
    const cols = this.map.cols;
    const rows = this.map.rows;
    const sc = Math.max(1, Math.min(cols - 2, Math.floor(sx / TILE_SIZE)));
    const sr = Math.max(1, Math.min(rows - 2, Math.floor(sy / TILE_SIZE)));
    let tc = Math.max(1, Math.min(cols - 2, Math.floor(tx / TILE_SIZE)));
    let tr = Math.max(1, Math.min(rows - 2, Math.floor(ty / TILE_SIZE)));

    // If target tile is blocked, snap to nearest walkable neighbor
    if (!this.isWalkableTile(tc, tr)) {
      let found = false;
      for (let rad = 1; rad <= 3 && !found; rad++) {
        for (let dr = -rad; dr <= rad && !found; dr++) {
          for (let dc = -rad; dc <= rad && !found; dc++) {
            if (this.isWalkableTile(tc + dc, tr + dr)) {
              tc += dc;
              tr += dr;
              found = true;
            }
          }
        }
      }
    }

    if (sc === tc && sr === tr) return [{ x: tx, y: ty }];

    const total = cols * rows;
    const parent = new Int32Array(total).fill(-1);
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const startIdx = sr * cols + sc;
    const goalIdx = tr * cols + tc;
    visited[startIdx] = 1;
    queue[tail++] = startIdx;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    let reached = false;
    while (head < tail) {
      const cur = queue[head++];
      if (cur === goalIdx) {
        reached = true;
        break;
      }
      const cr = Math.floor(cur / cols);
      const cc = cur % cols;
      for (const [dc, dr] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc <= 0 || nr <= 0 || nc >= cols - 1 || nr >= rows - 1) continue;
        const ni = nr * cols + nc;
        if (visited[ni] || !this.isWalkableTile(nc, nr)) continue;
        visited[ni] = 1;
        parent[ni] = cur;
        queue[tail++] = ni;
      }
    }

    if (!reached) return [{ x: tx, y: ty }];

    const out: { x: number; y: number }[] = [];
    let cur = goalIdx;
    while (cur !== -1 && cur !== startIdx) {
      const r = Math.floor(cur / cols);
      const c = cur % cols;
      out.push({ x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE });
      cur = parent[cur];
    }
    out.reverse();
    return out;
  }

  /** Line-of-sight raycast against walls (used by both Bot AI & Wall-Clipped Aim Reticles!) */
  public raycastWallDistance(x: number, y: number, angle: number, maxRange: number): number {
    const step = 12;
    const dx = Math.cos(angle) * step;
    const dy = Math.sin(angle) * step;
    let cx = x;
    let cy = y;
    for (let d = step; d <= maxRange; d += step) {
      cx += dx;
      cy += dy;
      const k = this.getTile(Math.floor(cx / TILE_SIZE), Math.floor(cy / TILE_SIZE));
      if (k === 'wall' || k === 'steel') return Math.max(20, d - step * 0.4);
    }
    return maxRange;
  }

  private createFighter(
    id: string,
    name: string,
    brawlerId: BrawlerId,
    team: 'blue' | 'red' | 'ffa',
    isPlayer: boolean,
    isHuman: boolean,
    powerLevel: number,
    spawn: { x: number; y: number },
    hasStarPower = false,
    aiSlotIndex = 0,
  ): FighterEntity {
    const spec = BRAWLERS[brawlerId];
    const maxHp = scaleStatByLevel(spec.baseHp, powerLevel);
    return {
      id,
      name,
      brawlerId,
      team,
      isPlayer,
      isHuman,
      powerLevel,
      hasStarPower,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      facing: team === 'red' ? Math.PI : 0,
      radius: 21,
      hp: maxHp,
      displayHp: maxHp,
      maxHp,
      ammo: 3,
      superCharge: 0,
      hyperCharge: 0,
      hyperTimer: 0,
      gadgetsLeft: 3,
      gadgetCooldown: 0,
      alive: true,
      respawnTimer: 0,
      respawnBeamTimer: 0.72,
      outOfCombatSec: 0,
      healTickAccum: 0,
      hitFlashTimer: 0,
      hitTilt: 0,
      shieldTimer: 0,
      slowTimer: 0,
      poisonTimer: 0,
      poisonDps: 0,
      poisonAttackerId: null,
      burnTimer: 0,
      burnDps: 0,
      burnAttackerId: null,
      speedBoostTimer: 0,
      jumpZ: 0,
      jumpTimer: 0,
      jumpDuration: 0,
      jumpStartX: 0,
      jumpStartY: 0,
      jumpEndX: 0,
      jumpEndY: 0,
      jumpKind: 'none',
      jumpPadTimer: 0,
      onSpeedTile: false,
      wasInBush: false,
      dustAccum: 0,
      afterimages: [],
      powerCubes: 0,
      gems: 0,
      hasBall: false,
      kills: 0,
      deaths: 0,
      damageDealt: 0,
      inBush: false,
      revealedTimer: 0,
      walkCycle: 0,
      idlePhase: Math.random() * Math.PI * 2,
      superCastTimer: 0,
      superReadyFlash: 0,
      activePin: null,
      pinTimer: 0,
      multiKillCount: 0,
      multiKillWindow: 0,
      burstQueue: [],
      aiSlotIndex,
      aiTargetX: spawn.x,
      aiTargetY: spawn.y,
      aiPath: [],
      aiThinkTimer: 0,
      aiFireCooldown: 0.45,
      aiBurstLeft: 0,
      aiStuckSec: 0,
      aiLastX: spawn.x,
      aiLastY: spawn.y,
      aiStrafeDir: Math.random() < 0.5 ? -1 : 1,
      aiSightSec: 0,
      recoilKick: 0,
    };
  }

  private initEntities(config: MatchStartConfig): void {
    const humans =
      config.humanPlayers && config.humanPlayers.length > 0
        ? config.humanPlayers
        : [
            {
              id: config.playerId,
              name: config.playerName,
              brawlerId: config.playerBrawler,
              team: 'blue' as const,
            },
          ];

    const fairLevel = config.isMultiplayer ? 11 : config.playerLevel;
    const humanStarPower = config.isMultiplayer ? true : Boolean(config.playerHasStarPower);
    const botStarPower = config.isMultiplayer || this.botDifficulty === 'hard' || config.playerLevel >= 7;
    // Slightly gentler bot level on easy so new players feel heroic!
    const botLevel = config.isMultiplayer
      ? 11
      : this.botDifficulty === 'easy'
        ? Math.max(1, config.playerLevel - 1)
        : Math.max(1, Math.min(11, config.playerLevel));

    if (this.mode === 'showdown') {
      const spawns = [...this.map.spawnsShowdown];
      let spIdx = 0;
      for (const h of humans) {
        const slot = spIdx;
        const sp = spawns[spIdx++ % spawns.length];
        this.fighters.push(
          this.createFighter(h.id, h.name, h.brawlerId, 'ffa', h.id === config.playerId, true, fairLevel, sp, humanStarPower, slot),
        );
      }
      let botIdx = 0;
      while (this.fighters.length < 10) {
        const slot = spIdx;
        const sp = spawns[spIdx++ % spawns.length];
        const bid = BRAWLER_LIST[(botIdx + 2) % BRAWLER_LIST.length].id;
        this.fighters.push(
          this.createFighter(`bot_sd_${botIdx}`, BOT_NAMES[botIdx % BOT_NAMES.length], bid, 'ffa', false, false, botLevel, sp, botStarPower, slot),
        );
        botIdx++;
      }
      this.aliveCount = this.fighters.length;
      for (const cs of this.map.crateSpawns) {
        this.crates.push({ id: this.nextEntityId++, x: cs.x, y: cs.y, hp: 4200, maxHp: 4200, hitFlash: 0 });
      }
      this.showBanner('HESAPLAŞMA!', 'Kısa Tık = Oto-Nişan • [C]/[SHIFT] = Hiperşarj!', '#22c55e', 2.6);
      return;
    }

    let blueIdx = 0;
    let redIdx = 0;
    for (const h of humans) {
      const slot = h.team === 'blue' ? blueIdx : redIdx;
      const sp =
        h.team === 'blue'
          ? this.map.spawnsBlue[blueIdx++ % this.map.spawnsBlue.length]
          : this.map.spawnsRed[redIdx++ % this.map.spawnsRed.length];
      this.fighters.push(
        this.createFighter(h.id, h.name, h.brawlerId, h.team, h.id === config.playerId, true, fairLevel, sp, humanStarPower, slot % 3),
      );
    }

    let bCounter = 0;
    while (this.fighters.filter((f) => f.team === 'blue').length < 3) {
      const slot = blueIdx % 3;
      const sp = this.map.spawnsBlue[blueIdx++ % this.map.spawnsBlue.length];
      const bid = BRAWLER_LIST[(bCounter + 1) % BRAWLER_LIST.length].id;
      this.fighters.push(
        this.createFighter(`bot_b_${bCounter}`, BOT_NAMES[bCounter % BOT_NAMES.length], bid, 'blue', false, false, botLevel, sp, botStarPower, slot),
      );
      bCounter++;
    }
    while (this.fighters.filter((f) => f.team === 'red').length < 3) {
      const slot = redIdx % 3;
      const sp = this.map.spawnsRed[redIdx++ % this.map.spawnsRed.length];
      const bid = BRAWLER_LIST[(bCounter + 3) % BRAWLER_LIST.length].id;
      this.fighters.push(
        this.createFighter(`bot_r_${bCounter}`, BOT_NAMES[(bCounter + 4) % BOT_NAMES.length], bid, 'red', false, false, botLevel, sp, botStarPower, slot),
      );
      bCounter++;
    }

    if (this.mode === 'brawl_ball') {
      this.resetBallAndPositions();
      this.showBanner('SAVAŞ TOPU!', 'İlk 2 golü atan takım kazanır!', '#38bdf8', 2.4);
    } else if (this.mode === 'knockout') {
      this.knockoutRoundNum = 1;
      this.knockoutRoundElapsed = 0;
      this.gasMargin = 0;
      this.showBanner('NAKAVT — RAUNT 1!', 'Elenenler doğmaz! İlk 2 raundu kazanan alır!', '#f97316', 2.6);
    } else if (this.mode === 'heist') {
      this.matchTimerSec = 150;
      const sb = this.map.safeBlue ?? { x: TILE_SIZE * 4.5, y: this.worldHeight * 0.5 };
      const sr = this.map.safeRed ?? { x: this.worldWidth - TILE_SIZE * 4.5, y: this.worldHeight * 0.5 };
      this.safes = [
        { id: 'safe_blue', team: 'blue', x: sb.x, y: sb.y, hp: 45000, maxHp: 45000, radius: 34, hitFlash: 0 },
        { id: 'safe_red', team: 'red', x: sr.x, y: sr.y, hp: 45000, maxHp: 45000, radius: 34, hitFlash: 0 },
      ];
      this.showBanner('SOYGUN!', 'Rakibin 45.000 canlı Altın Kasasını patlat!', '#eab308', 2.6);
    } else {
      this.showBanner('ELMAS KAPMACA!', '10 Elmas topla ve 15 sn hayatta kal!', '#a855f7', 2.4);
    }
  }

  private showBanner(text: string, sub: string, color: string, ttl = 2.4): void {
    this.banner = { text, sub, color, ttl };
  }

  private resetBallAndPositions(): void {
    this.ball = {
      x: this.worldWidth * 0.5,
      y: this.worldHeight * 0.5,
      vx: 0,
      vy: 0,
      radius: 15,
      carrierId: null,
      lastKickerTeam: null,
      superKickTimer: 0,
      pickupLockTimer: 0,
      spin: 0,
    };
    this.projectiles = [];
    this.turrets = [];
    let bIdx = 0;
    let rIdx = 0;
    for (const f of this.fighters) {
      const sp =
        f.team === 'blue'
          ? this.map.spawnsBlue[bIdx++ % this.map.spawnsBlue.length]
          : this.map.spawnsRed[rIdx++ % this.map.spawnsRed.length];
      f.x = sp.x;
      f.y = sp.y;
      f.vx = 0;
      f.vy = 0;
      f.alive = true;
      f.hp = f.maxHp;
      f.displayHp = f.maxHp;
      f.ammo = 3;
      f.hasBall = false;
      f.jumpZ = 0;
      f.jumpTimer = 0;
      f.respawnTimer = 0;
      f.aiPath = [];
    }
  }

  public isEnemy(a: FighterEntity, b: FighterEntity): boolean {
    if (a.id === b.id) return false;
    if (this.mode === 'showdown') return true;
    return a.team !== b.team;
  }

  public getEffectiveDamage(f: FighterEntity, baseDmg: number): number {
    const lvScaled = scaleStatByLevel(baseDmg, f.powerLevel);
    const hyperMul = f.hyperTimer > 0 ? 1.2 : 1.0;
    return Math.round(lvScaled * (1 + f.powerCubes * 0.1) * hyperMul);
  }

  private resetKnockoutRound(): void {
    this.projectiles = [];
    this.turrets = [];
    this.zones = [];
    this.gasMargin = 0;
    this.knockoutRoundElapsed = 0;
    let bIdx = 0;
    let rIdx = 0;
    for (const f of this.fighters) {
      const sp =
        f.team === 'blue'
          ? this.map.spawnsBlue[bIdx++ % this.map.spawnsBlue.length]
          : this.map.spawnsRed[rIdx++ % this.map.spawnsRed.length];
      f.x = sp.x;
      f.y = sp.y;
      f.vx = 0;
      f.vy = 0;
      f.alive = true;
      f.hp = f.maxHp;
      f.displayHp = f.maxHp;
      f.ammo = 3;
      f.jumpZ = 0;
      f.jumpTimer = 0;
      f.jumpKind = 'none';
      f.respawnTimer = 0;
      f.respawnBeamTimer = 0.72;
      f.poisonTimer = 0;
      f.burnTimer = 0;
      f.slowTimer = 0;
      f.burstQueue = [];
      f.afterimages = [];
      f.aiPath = [];
    }
    brawlAudio.playRoundGong();
    this.pushNetEvent({ kind: 'gong' });
    this.showBanner(
      `RAUNT ${this.knockoutRoundNum}!`,
      `Skor: Mavi ${this.knockoutRoundsBlue} - ${this.knockoutRoundsRed} Kırmızı`,
      '#f97316',
      2.2,
    );
  }

  public update(dt: number): void {
    if (this.finished) {
      this.stepFx(dt);
      return;
    }

    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 28);
    if (this.superReadyBannerTtl > 0) this.superReadyBannerTtl = Math.max(0, this.superReadyBannerTtl - dt);
    if (this.multiKillBanner) {
      this.multiKillBanner.ttl -= dt;
      if (this.multiKillBanner.ttl <= 0) this.multiKillBanner = null;
    }
    if (this.banner) {
      this.banner.ttl -= dt;
      if (this.banner.ttl <= 0) this.banner = null;
    }

    // Punchy 35ms Arcade Hit-Stop freeze on big hits (Super / KO / Safe / Hypercharge)
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      this.stepFx(dt * 0.25);
      return;
    }

    this.elapsedSec += dt;
    if (this.introTimer > 0) {
      const prevIntro = this.introTimer;
      this.introTimer = Math.max(0, this.introTimer - dt);
      if (prevIntro > 0.45 && this.introTimer <= 0.45) {
        brawlAudio.playMatchStart();
      }
    }

    for (let i = this.killFeed.length - 1; i >= 0; i--) {
      this.killFeed[i].ttl -= dt;
      if (this.killFeed[i].ttl <= 0) this.killFeed.splice(i, 1);
    }

    if (this.mode === 'brawl_ball' && this.goalResetTimer > 0) {
      this.goalResetTimer -= dt;
      this.stepFx(dt);
      if (this.goalResetTimer <= 0) this.resetBallAndPositions();
      return;
    }

    if (this.mode === 'knockout' && this.knockoutRoundResetTimer > 0) {
      this.knockoutRoundResetTimer -= dt;
      this.stepFx(dt);
      if (this.knockoutRoundResetTimer <= 0) this.resetKnockoutRound();
      return;
    }

    this.stepFighters(dt);
    this.stepProjectiles(dt);
    this.stepTurrets(dt);
    this.stepZones(dt);
    this.stepPickups(dt);
    this.stepModeRules(dt);
    this.stepFx(dt);
  }

  private stepFighters(dt: number): void {
    for (const f of this.fighters) {
      if (f.hitFlashTimer > 0) f.hitFlashTimer -= dt;
      if (f.hitTilt !== 0) f.hitTilt *= Math.pow(0.015, dt);
      if (Math.abs(f.hitTilt) < 0.004) f.hitTilt = 0;
      if (f.superCastTimer > 0) f.superCastTimer = Math.max(0, f.superCastTimer - dt);
      if (f.superReadyFlash > 0) f.superReadyFlash = Math.max(0, f.superReadyFlash - dt);
      if (f.pinTimer > 0) {
        f.pinTimer -= dt;
        if (f.pinTimer <= 0) f.activePin = null;
      }
      if (f.multiKillWindow > 0) {
        f.multiKillWindow -= dt;
        if (f.multiKillWindow <= 0) f.multiKillCount = 0;
      }
      f.idlePhase += dt * 3.6;

      // Smooth white HP damage trail catch-up!
      if (f.displayHp > f.hp) {
        f.displayHp = Math.max(f.hp, f.displayHp - f.maxHp * 0.65 * dt);
      } else {
        f.displayHp = f.hp;
      }

      if (f.shieldTimer > 0) f.shieldTimer -= dt;
      if (f.slowTimer > 0) f.slowTimer -= dt;
      if (f.speedBoostTimer > 0) f.speedBoostTimer -= dt;
      if (f.hyperTimer > 0) f.hyperTimer = Math.max(0, f.hyperTimer - dt);
      if (f.respawnBeamTimer > 0) f.respawnBeamTimer = Math.max(0, f.respawnBeamTimer - dt);
      if (f.gadgetCooldown > 0) f.gadgetCooldown -= dt;
      if (f.revealedTimer > 0) f.revealedTimer -= dt;
      if (f.recoilKick > 0) f.recoilKick = Math.max(0, f.recoilKick - dt * 5.5);

      // Fade afterimage ghost trails smoothly
      for (let ai = f.afterimages.length - 1; ai >= 0; ai--) {
        f.afterimages[ai].alpha -= dt * 2.4;
        if (f.afterimages[ai].alpha <= 0) f.afterimages.splice(ai, 1);
      }

      if (!f.alive) {
        if (this.mode !== 'showdown' && this.mode !== 'knockout') {
          f.respawnTimer -= dt;
          if (f.respawnTimer <= 0) {
            const spawns = f.team === 'blue' ? this.map.spawnsBlue : this.map.spawnsRed;
            const sp = spawns[Math.floor(Math.random() * spawns.length)];
            f.x = sp.x;
            f.y = sp.y;
            f.hp = f.maxHp;
            f.displayHp = f.maxHp;
            f.ammo = 3;
            f.alive = true;
            f.shieldTimer = 2.0;
            f.respawnBeamTimer = 0.78;
            f.poisonTimer = 0;
            f.burnTimer = 0;
            f.slowTimer = 0;
            f.afterimages = [];
            f.aiPath = [];
            this.spawnBurst(f.x, f.y, f.team === 'blue' ? '#38bdf8' : '#fb7185', 16, true);
          }
        }
        continue;
      }

      const spec = BRAWLERS[f.brawlerId];

      // Star Power reload & turret repair bonuses
      let reloadMul = 1.0;
      if (f.hasStarPower && f.brawlerId === 'titan' && f.hp < f.maxHp * 0.45) {
        reloadMul *= 1.25;
      }
      if (f.hasStarPower && f.brawlerId === 'spark') {
        const ownTurret = this.turrets.find((t) => t.ownerId === f.id);
        if (ownTurret && Math.hypot(ownTurret.x - f.x, ownTurret.y - f.y) <= 260) {
          reloadMul *= 1.15;
          if (ownTurret.hp < ownTurret.maxHp) {
            ownTurret.hp = Math.min(ownTurret.maxHp, ownTurret.hp + 180 * dt);
            if (Math.random() < 0.14) {
              this.particles.push({
                x: ownTurret.x + (Math.random() - 0.5) * 18,
                y: ownTurret.y - 10,
                vx: 0,
                vy: -35,
                size: 4,
                color: '#4ade80',
                alpha: 0.9,
                ttl: 0.3,
                maxTtl: 0.3,
                shape: 'spark',
              });
            }
          }
        }
      }
      if (f.ammo < 3) {
        f.ammo = Math.min(3, f.ammo + (dt * reloadMul) / spec.reloadSec);
      }

      // Hypercharge rising purple flame aura particles
      if (f.hyperTimer > 0 && Math.random() < 0.45) {
        this.particles.push({
          x: f.x + (Math.random() - 0.5) * 26,
          y: f.y + 8 + (Math.random() - 0.5) * 14,
          vx: (Math.random() - 0.5) * 28,
          vy: -55 - Math.random() * 55,
          size: 5 + Math.random() * 5,
          color: Math.random() < 0.5 ? '#d946ef' : '#a855f7',
          alpha: 0.9,
          ttl: 0.34,
          maxTtl: 0.34,
          shape: 'flame',
        });
      }

      // Brawl Stars auto-heal after 3.2s out of combat
      f.outOfCombatSec += dt;
      if (f.outOfCombatSec >= 3.2 && f.hp < f.maxHp && f.poisonTimer <= 0) {
        f.healTickAccum += dt;
        if (f.healTickAccum >= 0.85) {
          f.healTickAccum = 0;
          const heal = Math.round(f.maxHp * 0.13);
          f.hp = Math.min(f.maxHp, f.hp + heal);
          this.spawnText(f.x, f.y - 34, `+${heal}`, '#4ade80', 0.9);
          // Rising green heal sparkles + soft emerald pulse ring!
          this.particles.push({
            x: f.x,
            y: f.y + 4,
            vx: 0,
            vy: 0,
            size: 14,
            color: '#4ade80',
            alpha: 0.72,
            ttl: 0.34,
            maxTtl: 0.34,
            ring: true,
          });
          for (let h = 0; h < 4; h++) {
            this.particles.push({
              x: f.x + (Math.random() - 0.5) * 32,
              y: f.y + (Math.random() - 0.5) * 18,
              vx: (Math.random() - 0.5) * 18,
              vy: -55 - Math.random() * 35,
              size: 4 + Math.random() * 2.5,
              color: '#86efac',
              alpha: 0.95,
              ttl: 0.45,
              maxTtl: 0.45,
            });
          }
        }
      }

      // Poison DoT
      if (f.poisonTimer > 0) {
        f.poisonTimer -= dt;
        f.outOfCombatSec = 0;
        f.hp -= f.poisonDps * dt;
        if (Math.random() < 0.2) {
          this.particles.push({
            x: f.x + (Math.random() - 0.5) * 20,
            y: f.y + (Math.random() - 0.5) * 20,
            vx: 0,
            vy: -30,
            size: 5,
            color: '#4ade80',
            alpha: 0.9,
            ttl: 0.35,
            maxTtl: 0.35,
          });
        }
        if (f.hp <= 0) {
          const killer = this.fighters.find((x) => x.id === f.poisonAttackerId) ?? null;
          this.killFighter(f, killer);
          continue;
        }
      }

      // Burn DoT (Titan Star Power / Hypercharged Fire Ring)
      if (f.burnTimer > 0) {
        f.burnTimer -= dt;
        f.outOfCombatSec = 0;
        f.hp -= f.burnDps * dt;
        if (Math.random() < 0.28) {
          this.particles.push({
            x: f.x + (Math.random() - 0.5) * 20,
            y: f.y + (Math.random() - 0.5) * 16,
            vx: (Math.random() - 0.5) * 20,
            vy: -45 - Math.random() * 25,
            size: 5 + Math.random() * 3,
            color: Math.random() < 0.5 ? '#fb923c' : '#fde047',
            alpha: 0.92,
            ttl: 0.3,
            maxTtl: 0.3,
            shape: 'flame',
          });
        }
        if (f.hp <= 0) {
          const killer = this.fighters.find((x) => x.id === f.burnAttackerId) ?? null;
          this.killFighter(f, killer);
          continue;
        }
      }

      // Burst stream queue (Revolt)
      for (let i = f.burstQueue.length - 1; i >= 0; i--) {
        const b = f.burstQueue[i];
        b.delay -= dt;
        if (b.delay <= 0) {
          const isHyperShot = b.isSuper && f.hyperTimer > 0;
          const p = this.spawnBullet(
            f,
            b.angle,
            b.damage,
            b.speed,
            b.range,
            isHyperShot ? '#e879f9' : b.color,
            b.isSuper,
            b.isSuper,
            isHyperShot,
            'bullet',
          );
          p.isHyper = isHyperShot;
          this.spawnMuzzleFlash(f, b.angle, isHyperShot ? '#e879f9' : b.isSuper ? '#fde047' : '#fb923c', b.isSuper ? 1.35 : 0.9);
          f.recoilKick = 0.65;
          f.burstQueue.splice(i, 1);
        }
      }

      // Leap / Jump flight
      if (f.jumpTimer > 0) {
        f.jumpTimer -= dt;
        const p = 1 - Math.max(0, f.jumpTimer / Math.max(0.01, f.jumpDuration));
        f.x = f.jumpStartX + (f.jumpEndX - f.jumpStartX) * p;
        f.y = f.jumpStartY + (f.jumpEndY - f.jumpStartY) * p;
        const maxArc = f.jumpKind === 'jump_pad' ? 145 : 115;
        f.jumpZ = Math.sin(p * Math.PI) * maxArc;
        // Record dramatic airborne afterimage trail!
        if (f.afterimages.length < 7 && Math.random() < 0.6) {
          f.afterimages.push({
            x: f.x,
            y: f.y,
            facing: f.facing,
            jumpZ: f.jumpZ,
            alpha: 0.58,
            color: f.hyperTimer > 0 ? '#d946ef' : f.jumpKind === 'jump_pad' ? '#38bdf8' : spec.accentColor,
          });
        }
        if (f.jumpTimer <= 0) {
          f.jumpZ = 0;
          this.resolveTileCollision(f);
          this.onJumpLanding(f);
        }
        continue;
      }

      let input: BrawlPlayerInput;
      if (f.isHuman) {
        input = this.inputs.get(f.id) ?? {
          moveX: 0,
          moveY: 0,
          aimAngle: f.facing,
          aimDist: 200,
          fire: false,
          autoFire: false,
          superFire: false,
          autoSuper: false,
          gadget: false,
          autoGadget: false,
        };
      } else {
        input = this.computeBotInput(f, dt);
      }

      const moveLen = Math.hypot(input.moveX, input.moveY);
      const starSpeedMul = f.hasStarPower && f.brawlerId === 'revolt' ? 1.12 : 1.0;
      const hyperSpeedMul = f.hyperTimer > 0 ? 1.22 : 1.0;
      const speedTileMul = f.onSpeedTile ? 1.38 : 1.0;
      const spd =
        spec.speed *
        starSpeedMul *
        hyperSpeedMul *
        speedTileMul *
        (f.slowTimer > 0 ? 0.56 : 1.0) *
        (f.speedBoostTimer > 0 ? 1.32 : 1.0) *
        (f.hasBall ? 0.92 : 1.0);
      if (moveLen > 0.05) {
        f.vx = (input.moveX / Math.max(1, moveLen)) * spd;
        f.vy = (input.moveY / Math.max(1, moveLen)) * spd;
        f.walkCycle += dt * (f.hyperTimer > 0 || f.onSpeedTile ? 14 : 11);
        // Afterimage trail when Hypercharged, on Speed Tile, or Speed Boosted!
        if ((f.hyperTimer > 0 || f.speedBoostTimer > 0 || f.onSpeedTile) && f.afterimages.length < 6 && Math.random() < 0.35) {
          f.afterimages.push({
            x: f.x,
            y: f.y,
            facing: f.facing,
            jumpZ: 0,
            alpha: f.hyperTimer > 0 ? 0.56 : 0.4,
            color: f.hyperTimer > 0 ? '#d946ef' : '#38bdf8',
          });
        }
        // Subtle cartoon running dust puffs behind feet!
        f.dustAccum += dt;
        if (f.jumpZ < 4 && !f.inBush && f.dustAccum >= 0.12) {
          f.dustAccum = 0;
          this.particles.push({
            x: f.x - Math.cos(f.facing) * 8 + (Math.random() - 0.5) * 10,
            y: f.y + 13 + (Math.random() - 0.5) * 5,
            vx: -f.vx * 0.14 + (Math.random() - 0.5) * 18,
            vy: -f.vy * 0.14 - 12,
            size: f.onSpeedTile ? 5.5 : 4 + Math.random() * 4,
            color: f.onSpeedTile
              ? '#38bdf8'
              : f.hyperTimer > 0
                ? '#d946ef'
                : this.map.theme === 'stadium'
                  ? '#dcfce7'
                  : this.map.theme === 'mine'
                    ? '#d8b4fe'
                    : '#fde68a',
            alpha: 0.62,
            ttl: 0.34,
            maxTtl: 0.34,
            shape: f.onSpeedTile ? 'spark' : 'smoke',
          });
        }
      } else {
        f.vx *= 0.72;
        f.vy *= 0.72;
      }

      f.x += f.vx * dt;
      f.y += f.vy * dt;
      this.resolveTileCollision(f);

      if (f.isHuman) {
        if (moveLen > 0.1 && !input.fire && !input.superFire) {
          f.facing = input.aimAngle;
        } else {
          f.facing = input.aimAngle;
        }
      } else if (moveLen > 0.1 && !input.fire) {
        f.facing = Math.atan2(f.vy, f.vx);
      } else {
        f.facing = input.aimAngle;
      }

      const tc = Math.floor(f.x / TILE_SIZE);
      const tr = Math.floor(f.y / TILE_SIZE);
      const curTile = this.getTile(tc, tr);
      f.inBush = curTile === 'bush';
      f.onSpeedTile = curTile === 'speed_tile';

      // Bush entry / exit leaf rustle burst!
      if (f.inBush !== f.wasInBush) {
        f.wasInBush = f.inBush;
        for (let lf = 0; lf < 6; lf++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 55 + Math.random() * 90;
          this.particles.push({
            x: f.x + (Math.random() - 0.5) * 14,
            y: f.y + (Math.random() - 0.5) * 10,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 28,
            size: 5 + Math.random() * 4,
            color: lf % 2 === 0 ? '#22c55e' : '#4ade80',
            alpha: 0.95,
            ttl: 0.42 + Math.random() * 0.2,
            maxTtl: 0.62,
            shape: 'leaf',
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 12,
          });
        }
      }

      // Interactive Jump Pad spring launch!
      if (curTile === 'jump_pad') {
        f.jumpPadTimer += dt;
        if (Math.random() < 0.4) {
          this.particles.push({
            x: (tc + 0.5) * TILE_SIZE + (Math.random() - 0.5) * 26,
            y: (tr + 0.5) * TILE_SIZE + (Math.random() - 0.5) * 26,
            vx: 0,
            vy: -60,
            size: 4,
            color: '#facc15',
            alpha: 0.95,
            ttl: 0.24,
            maxTtl: 0.24,
            shape: 'spark',
          });
        }
        if (f.jumpPadTimer >= 0.52) {
          f.jumpPadTimer = 0;
          const landing = this.getJumpPadLanding(tc, tr);
          this.spawnBurst(f.x, f.y, '#38bdf8', 14, true);
          if (f.isPlayer) brawlAudio.playJumpPad();
          this.pushNetEvent({ kind: 'gadget', x: f.x, y: f.y, color: '#38bdf8' });
          this.startJump(f, landing.x, landing.y, 0.72, 'jump_pad');
          continue;
        }
      } else {
        f.jumpPadTimer = 0;
      }

      // Trigger Emote Pin if pressed!
      if (input.pin) {
        this.triggerPin(f, input.pin);
      }

      // Trigger HYPERCHARGE! ([C] / [SHIFT] or HUD button)
      if (input.hyperFire && f.hyperCharge >= 100 && f.hyperTimer <= 0) {
        this.activateHypercharge(f);
      }

      // === FULL AUTO-AIM FOR GADGET, SUPER, AND PRIMARY! ===
      if ((input.gadget || input.autoGadget) && f.gadgetsLeft > 0 && f.gadgetCooldown <= 0) {
        let gAng = input.aimAngle;
        if (input.autoGadget) {
          const tgt = this.findSmartAutoAimTarget(f, spec.range + 110, 'gadget');
          if (tgt) gAng = Math.atan2(tgt.y - f.y, tgt.x - f.x);
        }
        f.facing = gAng;
        this.castGadget(f, gAng);
      }

      if ((input.superFire || input.autoSuper) && f.superCharge >= 100) {
        let sAng = input.aimAngle;
        let sDist = input.aimDist;
        if (input.autoSuper) {
          if (f.hasBall) {
            const goalX = f.team === 'blue' ? this.worldWidth - TILE_SIZE : TILE_SIZE;
            sAng = Math.atan2(this.worldHeight * 0.5 - f.y, goalX - f.x);
          } else {
            const tgt = this.findSmartAutoAimTarget(f, spec.range + 140, 'super');
            if (tgt) {
              sAng = Math.atan2(tgt.y - f.y, tgt.x - f.x);
              sDist = Math.hypot(tgt.x - f.x, tgt.y - f.y);
            }
          }
        }
        f.facing = sAng;
        if (f.hasBall) this.kickBall(f, sAng, true);
        else this.castSuper(f, sAng, sDist);
      } else if (input.fire || input.autoFire) {
        let ang = input.aimAngle;
        let dist = input.aimDist;
        if (input.autoFire) {
          if (f.hasBall) {
            const goalX = f.team === 'blue' ? this.worldWidth - TILE_SIZE : TILE_SIZE;
            ang = Math.atan2(this.worldHeight * 0.5 - f.y, goalX - f.x);
          } else {
            const autoTarget = this.findSmartAutoAimTarget(f, spec.range + 120, 'primary');
            if (autoTarget) {
              ang = Math.atan2(autoTarget.y - f.y, autoTarget.x - f.x);
              dist = Math.hypot(autoTarget.x - f.x, autoTarget.y - f.y);
            }
          }
        }
        f.facing = ang;
        if (f.hasBall) this.kickBall(f, ang, false);
        else this.castPrimaryAttack(f, ang, dist);
      }
    }
  }

  /**
   * Smart Brawl Stars Auto-Aim Target Selector (Enemies > Turrets > Showdown Crates)!
   * Even accounts for Snipa's escape leap & Roxy's dash!
   */
  public findSmartAutoAimTarget(
    f: FighterEntity,
    maxDist: number,
    kind: 'primary' | 'super' | 'gadget',
  ): { x: number; y: number } | null {
    // 1. Closest visible enemy fighter
    let best: { x: number; y: number } | null = null;
    let bestD = maxDist;
    for (const o of this.fighters) {
      if (!o.alive || !this.isEnemy(f, o) || o.jumpZ > 15) continue;
      const d = Math.hypot(o.x - f.x, o.y - f.y);
      if (o.inBush && o.revealedTimer <= 0 && d > TILE_SIZE * 3.3) continue;
      if (d < bestD) {
        bestD = d;
        best = { x: o.x, y: o.y };
      }
    }
    if (best) return best;

    // 2. Closest enemy turret
    for (const t of this.turrets) {
      const isEnemyT = this.mode === 'showdown' ? t.ownerId !== f.id : t.team !== f.team;
      if (!isEnemyT) continue;
      const d = Math.hypot(t.x - f.x, t.y - f.y);
      if (d < bestD) {
        bestD = d;
        best = { x: t.x, y: t.y };
      }
    }
    if (best) return best;

    // 3. Closest Showdown Power Cube crate or Heist Enemy Safe (for primary / super)
    if (this.mode === 'heist' && kind !== 'gadget') {
      for (const sf of this.safes) {
        if (sf.team === f.team || sf.hp <= 0) continue;
        const d = Math.hypot(sf.x - f.x, sf.y - f.y);
        if (d < bestD) {
          bestD = d;
          best = { x: sf.x, y: sf.y };
        }
      }
    }
    if (this.mode === 'showdown' && kind !== 'gadget') {
      for (const c of this.crates) {
        const d = Math.hypot(c.x - f.x, c.y - f.y);
        if (d < bestD) {
          bestD = d;
          best = { x: c.x, y: c.y };
        }
      }
    }
    return best;
  }

  private activateHypercharge(f: FighterEntity): void {
    f.hyperCharge = 0;
    f.hyperTimer = 5.5;
    f.superCastTimer = 0.52;
    this.spawnBurst(f.x, f.y, '#d946ef', 30, true);
    this.particles.push({
      x: f.x,
      y: f.y,
      vx: 0,
      vy: 0,
      size: 24,
      color: '#e879f9',
      alpha: 1,
      ttl: 0.4,
      maxTtl: 0.4,
      ring: true,
    });
    this.spawnText(f.x, f.y - 52, '⚡ HİPERŞARJ!', '#e879f9', 1.35);
    this.pushNetEvent({ kind: 'hyper', x: f.x, y: f.y });
    if (f.isPlayer) {
      this.hyperUsedByPlayer = true;
      brawlAudio.playHypercharge();
      this.screenShake = Math.max(this.screenShake, 10);
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.035);
      this.multiKillBanner = {
        text: `⚡ ${BRAWLERS[f.brawlerId].hyperName.toUpperCase()}!`,
        color: '#e879f9',
        ttl: 2.1,
      };
    }
  }

  private castPrimaryAttack(f: FighterEntity, angle: number, aimDist: number): void {
    if (f.ammo < 1) return;
    f.ammo -= 1;
    f.outOfCombatSec = 0;
    f.revealedTimer = 1.4;
    f.recoilKick = 1.0;

    const spec = BRAWLERS[f.brawlerId];
    const dmg = this.getEffectiveDamage(f, spec.baseDamage);
    const isHyper = f.hyperTimer > 0;
    if (f.isPlayer) brawlAudio.playAttack(spec.attackType);
    this.pushNetEvent({
      kind: 'attack',
      x: f.x,
      y: f.y,
      angle,
      attackType: spec.attackType,
      color: isHyper ? '#e879f9' : spec.accentColor,
    });

    if (spec.attackType === 'shotgun') {
      const spread = (spec.attackSpreadDeg * Math.PI) / 180;
      this.spawnMuzzleFlash(f, angle, isHyper ? '#e879f9' : '#fde047', 1.25);
      for (let i = 0; i < 5; i++) {
        const a = angle - spread * 0.5 + (spread * i) / 4;
        this.spawnBullet(f, a, dmg, 690, spec.range, isHyper ? '#e879f9' : '#fde047', false, false, false, 'bullet');
      }
    } else if (spec.attackType === 'stream') {
      for (let i = 0; i < 6; i++) {
        const jitter = (Math.random() - 0.5) * 0.04;
        f.burstQueue.push({
          delay: i * 0.055,
          angle: angle + jitter,
          damage: dmg,
          isSuper: false,
          speed: 820,
          range: spec.range,
          color: isHyper ? '#e879f9' : '#fbbf24',
        });
      }
    } else if (spec.attackType === 'melee') {
      // Sweeping punch/slash arc VFX!
      this.particles.push({
        x: f.x + Math.cos(angle) * 28,
        y: f.y + Math.sin(angle) * 28,
        vx: Math.cos(angle) * 45,
        vy: Math.sin(angle) * 45,
        size: 46,
        color: f.hasStarPower && f.hp < f.maxHp * 0.45 ? '#fb923c' : isHyper ? '#e879f9' : '#38bdf8',
        alpha: 0.95,
        ttl: 0.18,
        maxTtl: 0.18,
        shape: 'slash',
        rot: angle,
      });
      for (let i = 0; i < 3; i++) {
        const a = angle + (i - 1) * 0.22;
        const p = this.spawnBullet(
          f,
          a,
          dmg,
          540,
          spec.range,
          f.hasStarPower && f.hp < f.maxHp * 0.45 ? '#fb923c' : isHyper ? '#e879f9' : '#38bdf8',
          false,
          false,
          true,
          'wave',
        );
        p.isHyper = isHyper;
      }
    } else if (spec.attackType === 'wave') {
      this.spawnMusicNotes(f.x + Math.cos(angle) * 26, f.y + Math.sin(angle) * 26, angle, '#fde047', 5);
      for (let i = -2; i <= 2; i++) {
        const a = angle + i * 0.16;
        this.spawnBullet(f, a, dmg, 520, spec.range, isHyper ? '#e879f9' : '#facc15', false, false, true, 'wave');
      }
      // Melody Star Power (Ritim Şifası): heal nearby allies within 220px!
      if (f.hasStarPower) {
        const spHeal = scaleStatByLevel(320, f.powerLevel);
        for (const ally of this.fighters) {
          if (!ally.alive || ally.id === f.id || this.isEnemy(f, ally)) continue;
          if (Math.hypot(ally.x - f.x, ally.y - f.y) <= 220 && ally.hp < ally.maxHp) {
            ally.hp = Math.min(ally.maxHp, ally.hp + spHeal);
            this.spawnText(ally.x, ally.y - 34, `+${spHeal} ♪`, '#4ade80', 0.95);
            this.spawnMusicNotes(ally.x, ally.y - 8, -Math.PI * 0.5, '#4ade80', 2);
          }
        }
      }
    } else if (spec.attackType === 'bounce') {
      this.spawnMuzzleFlash(f, angle, '#38bdf8', 0.95);
      const p = this.spawnBullet(f, angle, dmg, 640, spec.range, isHyper ? '#e879f9' : '#38bdf8', false, false, false, 'bounce');
      p.bouncesLeft = 2;
      p.radius = 12;
    } else if (spec.attackType === 'lob') {
      const clampedDist = Math.max(90, Math.min(spec.range, aimDist || spec.range * 0.72));
      this.spawnLobBomb(f, f.x + Math.cos(angle) * clampedDist, f.y + Math.sin(angle) * clampedDist, dmg, 0.72, 74, false, isHyper ? '#e879f9' : '#f97316');
    } else if (spec.attackType === 'sniper') {
      // Snipa Star Power (Pusu Nişancısı): +30% crit damage when firing from inside a bush!
      const isBushCrit = f.hasStarPower && f.inBush;
      const finalSnipaDmg = isBushCrit ? Math.round(dmg * 1.3) : dmg;
      this.spawnMuzzleFlash(f, angle, isBushCrit ? '#facc15' : '#f472b6', isBushCrit ? 1.5 : 1.0);
      const p = this.spawnBullet(
        f,
        angle,
        finalSnipaDmg,
        1080,
        spec.range,
        isBushCrit ? '#fde047' : isHyper ? '#e879f9' : '#f472b6',
        false,
        false,
        false,
        'sniper',
      );
      p.radius = isBushCrit ? 9 : 7;
      p.crit = isBushCrit;
    } else if (spec.attackType === 'poison_fan') {
      const poisonMul = f.hasStarPower ? 1.25 : 1.0;
      for (const off of [-0.21, 0, 0.21]) {
        const p = this.spawnBullet(f, angle + off, dmg, 740, spec.range, isHyper ? '#e879f9' : '#4ade80', false, false, false, 'poison');
        p.poisonDps = Math.round(dmg * 0.45 * poisonMul);
      }
    }
  }

  public triggerPin(f: FighterEntity, kind: BrawlPinKind): void {
    f.activePin = kind;
    f.pinTimer = 2.6;
    if (f.isPlayer) brawlAudio.playPin(kind);
  }

  private castSuper(f: FighterEntity, angle: number, aimDist: number): void {
    f.superCharge = 0;
    f.outOfCombatSec = 0;
    f.revealedTimer = 2.0;
    f.recoilKick = 1.0;
    f.superCastTimer = 0.48;
    this.pushNetEvent({ kind: 'super', x: f.x, y: f.y, color: f.hyperTimer > 0 ? '#e879f9' : '#facc15' });
    if (f.isPlayer) {
      this.screenShake = Math.max(this.screenShake, 6);
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.025);
    }
    this.particles.push({
      x: f.x,
      y: f.y,
      vx: 0,
      vy: 0,
      size: 20,
      color: '#fde047',
      alpha: 0.95,
      ttl: 0.32,
      maxTtl: 0.32,
      ring: true,
    });
    const spec = BRAWLERS[f.brawlerId];
    const sDmg = this.getEffectiveDamage(f, spec.baseSuperDamage);
    const isHyper = f.hyperTimer > 0;
    if (f.isPlayer) {
      brawlAudio.playSuper();
      this.screenShake = Math.max(this.screenShake, isHyper ? 12 : 8);
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.032);
    }

    if (f.brawlerId === 'roxy') {
      this.spawnMuzzleFlash(f, angle, isHyper ? '#e879f9' : '#facc15', isHyper ? 2.4 : 1.9);
      const count = isHyper ? 13 : 9;
      const spread = isHyper ? 1.05 : 0.78;
      for (let i = 0; i < count; i++) {
        const a = angle - spread * 0.5 + (spread * i) / (count - 1);
        const p = this.spawnBullet(
          f,
          a,
          sDmg,
          760,
          spec.range * (isHyper ? 1.25 : 1.15),
          isHyper ? '#e879f9' : '#facc15',
          true,
          true,
          true,
          'super_shotgun',
        );
        p.knockback = isHyper ? 160 : 135;
        p.isHyper = isHyper;
        if (f.hasStarPower) p.slowDuration = 2.2;
      }
    } else if (f.brawlerId === 'revolt') {
      const count = isHyper ? 16 : 12;
      for (let i = 0; i < count; i++) {
        f.burstQueue.push({
          delay: i * (isHyper ? 0.032 : 0.04),
          angle: angle + (Math.random() - 0.5) * 0.05,
          damage: sDmg,
          isSuper: true,
          speed: isHyper ? 960 : 900,
          range: spec.range * (isHyper ? 1.32 : 1.25),
          color: isHyper ? '#e879f9' : '#fde047',
        });
      }
    } else if (f.brawlerId === 'titan') {
      const d = Math.max(110, Math.min(isHyper ? 380 : 340, aimDist || 250));
      this.startJump(f, f.x + Math.cos(angle) * d, f.y + Math.sin(angle) * d, 0.62, 'titan_slam');
    } else if (f.brawlerId === 'melody') {
      const healAmt = Math.round(sDmg * (isHyper ? 1.2 : 1.0));
      this.spawnBurst(f.x, f.y, isHyper ? '#e879f9' : '#4ade80', 32, true);
      this.spawnMusicNotes(f.x, f.y, angle, isHyper ? '#e879f9' : '#4ade80', 12);
      for (const ally of this.fighters) {
        if (!ally.alive || this.isEnemy(f, ally)) continue;
        if (Math.hypot(ally.x - f.x, ally.y - f.y) <= (isHyper ? 440 : 390)) {
          ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
          this.spawnText(ally.x, ally.y - 36, `+${healAmt}`, '#4ade80', 1.25);
          if (isHyper) {
            ally.speedBoostTimer = Math.max(ally.speedBoostTimer, 3.0);
            this.spawnText(ally.x, ally.y - 58, 'HIZ ARTIŞI!', '#e879f9', 0.95);
          }
        }
      }
    } else if (f.brawlerId === 'spark') {
      const d = Math.min(200, Math.max(70, aimDist || 150));
      const tx = Math.max(TILE_SIZE * 1.5, Math.min(this.worldWidth - TILE_SIZE * 1.5, f.x + Math.cos(angle) * d));
      const ty = Math.max(TILE_SIZE * 1.5, Math.min(this.worldHeight - TILE_SIZE * 1.5, f.y + Math.sin(angle) * d));
      this.turrets = this.turrets.filter((t) => t.ownerId !== f.id);
      const tHp = Math.round(scaleStatByLevel(3600, f.powerLevel) * (isHyper ? 1.4 : 1.0));
      this.turrets.push({
        id: this.nextEntityId++,
        ownerId: f.id,
        team: f.team,
        x: tx,
        y: ty,
        hp: tHp,
        maxHp: tHp,
        damage: Math.round(sDmg * (isHyper ? 1.2 : 1.0)),
        fireTimer: 0.3,
        angle,
        hitFlash: 0,
      });
      this.spawnBurst(tx, ty, isHyper ? '#e879f9' : '#38bdf8', 22, true);
    } else if (f.brawlerId === 'boomer') {
      const d = Math.max(100, Math.min(spec.range * 1.1, aimDist || 260));
      const spDmg = f.hasStarPower ? Math.round(sDmg * 1.25) : sDmg;
      const spRad = (f.hasStarPower ? 162 : 130) + (isHyper ? 18 : 0);
      const bomb = this.spawnLobBomb(
        f,
        f.x + Math.cos(angle) * d,
        f.y + Math.sin(angle) * d,
        spDmg,
        0.85,
        spRad,
        true,
        isHyper ? '#e879f9' : '#fde047',
      );
      bomb.isHyper = isHyper;
    } else if (f.brawlerId === 'snipa') {
      const bombCount = isHyper ? 5 : 3;
      for (let i = 0; i < bombCount; i++) {
        const a = (i / bombCount) * Math.PI * 2;
        this.zones.push({
          id: this.nextEntityId++,
          ownerId: f.id,
          team: f.team,
          kind: 'mine_bomb',
          x: f.x + Math.cos(a) * (isHyper ? 42 : 32),
          y: f.y + Math.sin(a) * (isHyper ? 42 : 32),
          radius: isHyper ? 86 : 72,
          ttl: 0.85,
          tickAccum: 0,
          value: sDmg,
        });
      }
      if (isHyper) f.speedBoostTimer = Math.max(f.speedBoostTimer, 2.5);
      const leapAngle = angle + Math.PI;
      this.startJump(f, f.x + Math.cos(leapAngle) * 260, f.y + Math.sin(leapAngle) * 260, 0.6, 'snipa_escape');
    } else if (f.brawlerId === 'phantom') {
      this.firePhantomRing(f, sDmg, isHyper ? 12 : 8);
      const d = Math.max(110, Math.min(340, aimDist || 270));
      this.startJump(f, f.x + Math.cos(angle) * d, f.y + Math.sin(angle) * d, 0.58, 'phantom_storm');
    }
  }

  private castGadget(f: FighterEntity, angle: number): void {
    f.gadgetsLeft -= 1;
    f.gadgetCooldown = 6.0;
    if (f.isPlayer) brawlAudio.playGadget();

    if (f.brawlerId === 'roxy') {
      const dashDist = Math.min(140, this.raycastWallDistance(f.x, f.y, angle, 140) - 18);
      f.x += Math.cos(angle) * Math.max(10, dashDist);
      f.y += Math.sin(angle) * Math.max(10, dashDist);
      this.resolveTileCollision(f);
      this.spawnBurst(f.x, f.y, '#c084fc', 16, true);
    } else if (f.brawlerId === 'revolt') {
      f.ammo = Math.min(3, f.ammo + 2);
      this.spawnText(f.x, f.y - 34, '+2 MERMİ!', '#fbbf24', 1.05);
    } else if (f.brawlerId === 'titan') {
      f.shieldTimer = 3.5;
      this.spawnText(f.x, f.y - 34, 'KALKAN!', '#38bdf8', 1.1);
    } else if (f.brawlerId === 'melody') {
      this.zones.push({
        id: this.nextEntityId++,
        ownerId: f.id,
        team: f.team,
        kind: 'heal_ring',
        x: f.x,
        y: f.y,
        radius: 145,
        ttl: 5.0,
        tickAccum: 0,
        value: scaleStatByLevel(450, f.powerLevel),
      });
    } else if (f.brawlerId === 'spark') {
      const t = this.turrets.find((tr) => tr.ownerId === f.id);
      const cx = t ? t.x : f.x;
      const cy = t ? t.y : f.y;
      this.spawnBurst(cx, cy, '#38bdf8', 22, true);
      for (const e of this.fighters) {
        if (!e.alive || !this.isEnemy(f, e)) continue;
        if (Math.hypot(e.x - cx, e.y - cy) < 220) {
          e.slowTimer = 3.2;
          this.spawnText(e.x, e.y - 32, 'YAVAŞLADI!', '#38bdf8', 0.9);
        }
      }
    } else if (f.brawlerId === 'boomer') {
      f.speedBoostTimer = 3.0;
      const dDmg = this.getEffectiveDamage(f, 750);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        this.spawnLobBomb(f, f.x + Math.cos(a) * 145, f.y + Math.sin(a) * 145, dDmg, 0.55, 58, false, '#fb923c');
      }
    } else if (f.brawlerId === 'snipa') {
      const p = this.spawnBullet(f, angle, this.getEffectiveDamage(f, 620), 840, 340, '#f472b6', false, false, false, 'bullet');
      p.knockback = 185;
    } else if (f.brawlerId === 'phantom') {
      for (const e of this.fighters) {
        if (!e.alive || !this.isEnemy(f, e)) continue;
        if (e.poisonTimer > 0) {
          e.slowTimer = 3.5;
          this.damageFighter(e, this.getEffectiveDamage(f, 550), f);
          this.spawnText(e.x, e.y - 34, 'ZEHİR KİLİDİ!', '#4ade80', 1.0);
        }
      }
    }
  }

  private startJump(
    f: FighterEntity,
    endX: number,
    endY: number,
    duration: number,
    kind: FighterEntity['jumpKind'],
  ): void {
    f.jumpStartX = f.x;
    f.jumpStartY = f.y;
    f.jumpEndX = Math.max(TILE_SIZE * 1.5, Math.min(this.worldWidth - TILE_SIZE * 1.5, endX));
    f.jumpEndY = Math.max(TILE_SIZE * 1.5, Math.min(this.worldHeight - TILE_SIZE * 1.5, endY));
    f.jumpDuration = duration;
    f.jumpTimer = duration;
    f.jumpKind = kind;
  }

  private onJumpLanding(f: FighterEntity): void {
    const spec = BRAWLERS[f.brawlerId];
    const sDmg = this.getEffectiveDamage(f, spec.baseSuperDamage);
    const isHyper = f.hyperTimer > 0;
    if (f.jumpKind === 'jump_pad') {
      this.spawnBurst(f.x, f.y, '#38bdf8', 18, true);
      this.addDecal('crack', f.x, f.y, 44, 6.0);
    } else if (f.jumpKind === 'titan_slam') {
      brawlAudio.playExplosion();
      this.screenShake = Math.max(this.screenShake, isHyper ? 15 : 11);
      if (f.isPlayer) this.hitStopTimer = Math.max(this.hitStopTimer, 0.035);
      this.destroyWallsInRadius(f.x, f.y, isHyper ? 135 : 115);
      this.spawnBurst(f.x, f.y, isHyper ? '#e879f9' : '#facc15', 32, true);
      this.addDecal('crack', f.x, f.y, isHyper ? 92 : 76, 10.0);
      if (isHyper) {
        this.zones.push({
          id: this.nextEntityId++,
          ownerId: f.id,
          team: f.team,
          kind: 'fire_ring',
          x: f.x,
          y: f.y,
          radius: 145,
          ttl: 4.0,
          tickAccum: 0,
          value: scaleStatByLevel(360, f.powerLevel),
        });
      }
      for (const sf of this.safes) {
        if (sf.team !== f.team && sf.hp > 0 && Math.hypot(sf.x - f.x, sf.y - f.y) < 130 + sf.radius) {
          this.damageSafe(sf, sDmg, f);
        }
      }
      for (const e of this.fighters) {
        if (!e.alive || !this.isEnemy(f, e)) continue;
        if (Math.hypot(e.x - f.x, e.y - f.y) < (isHyper ? 150 : 130)) {
          this.damageFighter(e, sDmg, f, true);
          const a = Math.atan2(e.y - f.y, e.x - f.x);
          e.x += Math.cos(a) * 75;
          e.y += Math.sin(a) * 75;
          this.resolveTileCollision(e);
        }
      }
    } else if (f.jumpKind === 'phantom_storm') {
      this.firePhantomRing(f, sDmg, isHyper ? 12 : 8);
      this.addDecal('poison', f.x, f.y, 58, 7.0);
    }
    f.jumpKind = 'none';
  }

  private firePhantomRing(f: FighterEntity, dmg: number, count = 8): void {
    const poisonMul = f.hasStarPower ? 1.25 : 1.0;
    const isHyper = f.hyperTimer > 0;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const p = this.spawnBullet(f, a, dmg, 740, 295, isHyper ? '#e879f9' : '#4ade80', true, false, false, 'poison');
      p.poisonDps = Math.round(dmg * 0.45 * poisonMul);
      p.isHyper = isHyper;
    }
  }

  private spawnBullet(
    owner: FighterEntity,
    angle: number,
    damage: number,
    speed: number,
    maxRange: number,
    color: string,
    isSuper: boolean,
    breaksWalls: boolean,
    piercing: boolean,
    kind: ProjectileEntity['kind'],
  ): ProjectileEntity {
    const p: ProjectileEntity = {
      id: this.nextProjId++,
      ownerId: owner.id,
      team: owner.team,
      kind,
      x: owner.x + Math.cos(angle) * 20,
      y: owner.y + Math.sin(angle) * 20,
      startX: owner.x,
      startY: owner.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: kind === 'wave' ? 16 : isSuper ? 11 : 8,
      damage,
      maxRange,
      traveled: 0,
      color,
      breaksWalls,
      piercing,
      isSuper,
      hitIds: [],
      bouncesLeft: 0,
    };
    this.projectiles.push(p);
    return p;
  }

  private spawnLobBomb(
    owner: FighterEntity,
    tx: number,
    ty: number,
    damage: number,
    duration: number,
    radius: number,
    breaksWalls: boolean,
    color: string,
  ): ProjectileEntity {
    const proj: ProjectileEntity = {
      id: this.nextProjId++,
      ownerId: owner.id,
      team: owner.team,
      kind: 'lob',
      x: owner.x,
      y: owner.y,
      startX: owner.x,
      startY: owner.y,
      targetX: tx,
      targetY: ty,
      vx: 0,
      vy: 0,
      radius: 11,
      damage,
      maxRange: 999,
      traveled: 0,
      color,
      breaksWalls,
      piercing: false,
      isSuper: breaksWalls,
      hitIds: [],
      bouncesLeft: 0,
      flightTime: 0,
      flightDuration: duration,
      explosionRadius: radius,
    };
    this.projectiles.push(proj);
    return proj;
  }

  private stepProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const owner = this.fighters.find((f) => f.id === p.ownerId) ?? null;

      if (p.kind === 'lob' && p.flightDuration && p.targetX !== undefined && p.targetY !== undefined) {
        p.flightTime = (p.flightTime ?? 0) + dt;
        const t = Math.min(1, p.flightTime / p.flightDuration);
        p.x = p.startX + (p.targetX - p.startX) * t;
        p.y = p.startY + (p.targetY - p.startY) * t;
        // Sizzling dynamite fuse sparks mid-air!
        if (Math.random() < 0.45) {
          const arcZ = Math.sin(t * Math.PI) * 115;
          this.particles.push({
            x: p.x + (Math.random() - 0.5) * 8,
            y: p.y - arcZ - 8,
            vx: (Math.random() - 0.5) * 55,
            vy: -35 - Math.random() * 40,
            size: 3 + Math.random() * 3,
            color: Math.random() < 0.5 ? '#fde047' : '#fb923c',
            alpha: 1,
            ttl: 0.22,
            maxTtl: 0.22,
            shape: 'spark',
          });
        }
        if (t >= 1) {
          this.explodeArea(p.x, p.y, p.explosionRadius ?? 74, p.damage, p.breaksWalls, owner, p.team, p.color);
          // Boomer Hypercharge (Misket Fıçısı): scatter 4 extra mini-dynamites!
          if (p.isHyper && owner && p.breaksWalls) {
            for (let m = 0; m < 4; m++) {
              const ma = (m / 4) * Math.PI * 2 + Math.PI * 0.25;
              const mx = Math.max(TILE_SIZE * 1.5, Math.min(this.worldWidth - TILE_SIZE * 1.5, p.x + Math.cos(ma) * 108));
              const my = Math.max(TILE_SIZE * 1.5, Math.min(this.worldHeight - TILE_SIZE * 1.5, p.y + Math.sin(ma) * 108));
              this.spawnLobBomb(owner, mx, my, Math.round(p.damage * 0.42), 0.46, 58, false, '#e879f9');
            }
          }
          this.projectiles.splice(i, 1);
        }
        continue;
      }

      const stepX = p.vx * dt;
      const stepY = p.vy * dt;
      p.x += stepX;
      p.y += stepY;
      p.traveled += Math.hypot(stepX, stepY);

      // Projectile-specific trail particles!
      if (p.kind === 'sniper' && Math.random() < 0.65) {
        this.particles.push({
          x: p.x,
          y: p.y,
          vx: 0,
          vy: 0,
          size: 4.5,
          color: '#f9a8d4',
          alpha: 0.75,
          ttl: 0.16,
          maxTtl: 0.16,
          shape: 'spark',
        });
      } else if (p.kind === 'poison' && Math.random() < 0.35) {
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 6,
          y: p.y + (Math.random() - 0.5) * 6,
          vx: 0,
          vy: -16,
          size: 3.5,
          color: '#4ade80',
          alpha: 0.8,
          ttl: 0.24,
          maxTtl: 0.24,
        });
      } else if (p.kind === 'bounce' && Math.random() < 0.45) {
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 8,
          y: p.y + (Math.random() - 0.5) * 8,
          vx: (Math.random() - 0.5) * 50,
          vy: (Math.random() - 0.5) * 50,
          size: 3.2,
          color: '#7dd3fc',
          alpha: 0.9,
          ttl: 0.18,
          maxTtl: 0.18,
          shape: 'spark',
        });
      }

      if (p.traveled >= p.maxRange) {
        this.projectiles.splice(i, 1);
        continue;
      }

      const col = Math.floor(p.x / TILE_SIZE);
      const row = Math.floor(p.y / TILE_SIZE);
      const tile = this.getTile(col, row);
      if (tile === 'steel') {
        this.spawnBurst(p.x, p.y, p.color, 5);
        this.projectiles.splice(i, 1);
        continue;
      }
      if (tile === 'wall') {
        if (p.breaksWalls) {
          this.setTile(col, row, 'floor');
          this.spawnWallRubble((col + 0.5) * TILE_SIZE, (row + 0.5) * TILE_SIZE, false);
        } else {
          this.spawnBurst(p.x, p.y, p.color, 6);
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      let hitSolid = false;
      for (let ci = this.crates.length - 1; ci >= 0; ci--) {
        const cr = this.crates[ci];
        if (Math.hypot(cr.x - p.x, cr.y - p.y) < 26 + p.radius) {
          if (!p.hitIds.includes(`crate_${cr.id}`)) {
            p.hitIds.push(`crate_${cr.id}`);
            cr.hp -= p.damage;
            cr.hitFlash = 0.12;
            this.spawnText(cr.x, cr.y - 22, `${p.damage}`, '#fde047', 0.9);
            if (cr.hp <= 0) this.breakCrate(ci);
            if (!p.piercing) {
              hitSolid = true;
              break;
            }
          }
        }
      }
      if (hitSolid) {
        this.projectiles.splice(i, 1);
        continue;
      }

      for (let ti = this.turrets.length - 1; ti >= 0; ti--) {
        const tr = this.turrets[ti];
        const enemyTurret = this.mode === 'showdown' ? tr.ownerId !== p.ownerId : tr.team !== p.team;
        if (!enemyTurret) continue;
        if (Math.hypot(tr.x - p.x, tr.y - p.y) < 22 + p.radius) {
          tr.hp -= p.damage;
          tr.hitFlash = 0.12;
          this.spawnText(tr.x, tr.y - 24, `${p.damage}`, '#f8fafc', 0.9);
          if (tr.hp <= 0) {
            this.spawnBurst(tr.x, tr.y, '#38bdf8', 18, true);
            this.turrets.splice(ti, 1);
          }
          if (!p.piercing) {
            hitSolid = true;
            break;
          }
        }
      }
      if (hitSolid) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Heist Golden Safe collision!
      if (this.mode === 'heist' && this.safes.length > 0) {
        for (const sf of this.safes) {
          if (sf.hp <= 0 || sf.team === p.team) continue;
          if (p.hitIds.includes(sf.id)) continue;
          if (Math.hypot(sf.x - p.x, sf.y - p.y) < sf.radius + p.radius) {
            p.hitIds.push(sf.id);
            let sDmg = p.damage;
            if (p.kind === 'sniper') {
              const ratio = Math.min(1, p.traveled / Math.max(1, p.maxRange));
              sDmg = Math.round(p.damage * (0.45 + 0.55 * ratio));
            }
            this.damageSafe(sf, sDmg, owner);
            if (!p.piercing) {
              hitSolid = true;
              break;
            }
          }
        }
      }
      if (hitSolid) {
        this.projectiles.splice(i, 1);
        continue;
      }

      for (const f of this.fighters) {
        if (!f.alive || f.id === p.ownerId || f.jumpZ > 15) continue;
        if (this.mode !== 'showdown' && f.team === p.team) continue;
        if (p.hitIds.includes(f.id)) continue;

        if (Math.hypot(f.x - p.x, f.y - p.y) < f.radius + p.radius) {
          p.hitIds.push(f.id);
          let finalDmg = p.damage;
          if (p.kind === 'sniper') {
            const ratio = Math.min(1, p.traveled / Math.max(1, p.maxRange));
            finalDmg = Math.round(p.damage * (0.45 + 0.55 * ratio));
          }

          this.damageFighter(f, finalDmg, owner, p.isSuper, Boolean(p.crit));

          if (p.slowDuration) {
            f.slowTimer = Math.max(f.slowTimer, p.slowDuration);
            this.spawnText(f.x, f.y - 52, 'YAVAŞLADI!', '#38bdf8', 0.88);
          }
          // Titan Star Power (Alevli Yumruk): melee attacks ignite burn when below 45% HP!
          if (owner && owner.hasStarPower && owner.brawlerId === 'titan' && owner.hp < owner.maxHp * 0.45) {
            f.burnTimer = Math.max(f.burnTimer, 2.2);
            f.burnDps = Math.max(f.burnDps, Math.round(finalDmg * 0.25));
            f.burnAttackerId = owner.id;
          }
          if (p.poisonDps) {
            f.poisonTimer = 3.2;
            f.poisonDps = p.poisonDps;
            f.poisonAttackerId = p.ownerId;
          }
          if (p.knockback) {
            const a = Math.atan2(p.vy, p.vx);
            f.x += Math.cos(a) * p.knockback * 0.45;
            f.y += Math.sin(a) * p.knockback * 0.45;
            this.resolveTileCollision(f);
            if (p.knockback >= 170) f.slowTimer = Math.max(f.slowTimer, 2.0);
          }

          if (p.kind === 'bounce' && p.bouncesLeft > 0) {
            const next = this.fighters.find(
              (o) =>
                o.alive &&
                o.id !== p.ownerId &&
                !p.hitIds.includes(o.id) &&
                (this.mode === 'showdown' || o.team !== p.team) &&
                Math.hypot(o.x - f.x, o.y - f.y) < 260,
            );
            if (next) {
              // Dramatic jagged electric lightning chain arc!
              this.lightningArcs.push({
                x1: f.x,
                y1: f.y - 8,
                x2: next.x,
                y2: next.y - 8,
                color: '#38bdf8',
                ttl: 0.28,
                maxTtl: 0.28,
              });
              p.bouncesLeft -= 1;
              const spd = Math.hypot(p.vx, p.vy);
              const a = Math.atan2(next.y - p.y, next.x - p.x);
              p.vx = Math.cos(a) * spd;
              p.vy = Math.sin(a) * spd;
              p.traveled = 0;
              p.maxRange = 280;
              continue;
            }
          }

          if (!p.piercing) {
            hitSolid = true;
            break;
          }
        }
      }

      if (hitSolid) this.projectiles.splice(i, 1);
    }
  }

  private explodeArea(
    x: number,
    y: number,
    radius: number,
    damage: number,
    breaksWalls: boolean,
    owner: FighterEntity | null,
    team: 'blue' | 'red' | 'ffa',
    color: string,
  ): void {
    brawlAudio.playExplosion(breaksWalls);
    this.pushNetEvent({ kind: 'explosion', x, y, radius, color, big: breaksWalls });
    this.spawnBurst(x, y, color, 24, true);
    // Persistent scorched crater decal on ground!
    this.addDecal(breaksWalls ? 'crater' : 'scorch', x, y, Math.min(82, radius * 0.78), 11.0);
    if (owner?.isPlayer) {
      this.screenShake = Math.max(this.screenShake, breaksWalls ? 11 : 5);
      if (breaksWalls) this.hitStopTimer = Math.max(this.hitStopTimer, 0.028);
    }
    if (breaksWalls) this.destroyWallsInRadius(x, y, radius);

    for (const sf of this.safes) {
      if (sf.hp > 0 && sf.team !== team && Math.hypot(sf.x - x, sf.y - y) <= radius + sf.radius) {
        this.damageSafe(sf, damage, owner);
      }
    }

    for (let ci = this.crates.length - 1; ci >= 0; ci--) {
      const cr = this.crates[ci];
      if (Math.hypot(cr.x - x, cr.y - y) <= radius + 24) {
        cr.hp -= damage;
        cr.hitFlash = 0.14;
        if (cr.hp <= 0) this.breakCrate(ci);
      }
    }

    for (const f of this.fighters) {
      if (!f.alive || f.jumpZ > 15) continue;
      if (owner && f.id === owner.id) continue;
      if (this.mode !== 'showdown' && f.team === team) continue;
      if (Math.hypot(f.x - x, f.y - y) <= radius + f.radius) {
        this.damageFighter(f, damage, owner, breaksWalls);
      }
    }
  }

  private destroyWallsInRadius(cx: number, cy: number, radius: number): void {
    const rTiles = Math.ceil(radius / TILE_SIZE);
    const tc = Math.floor(cx / TILE_SIZE);
    const tr = Math.floor(cy / TILE_SIZE);
    for (let r = tr - rTiles; r <= tr + rTiles; r++) {
      for (let c = tc - rTiles; c <= tc + rTiles; c++) {
        const kind = this.getTile(c, r);
        if (kind === 'wall' || kind === 'bush') {
          const wx = (c + 0.5) * TILE_SIZE;
          const wy = (r + 0.5) * TILE_SIZE;
          if (Math.hypot(wx - cx, wy - cy) <= radius) {
            this.setTile(c, r, 'floor');
            this.spawnWallRubble(wx, wy, kind === 'bush');
          }
        }
      }
    }
  }

  private breakCrate(index: number): void {
    const cr = this.crates[index];
    this.crates.splice(index, 1);
    this.spawnBurst(cr.x, cr.y, '#4ade80', 18, true);
    this.pickups.push({
      id: this.nextEntityId++,
      kind: 'power_cube',
      x: cr.x,
      y: cr.y,
      vx: (Math.random() - 0.5) * 70,
      vy: (Math.random() - 0.5) * 70,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private addDecal(kind: GroundDecalFx['kind'], x: number, y: number, radius: number, maxTtl = 10.0): void {
    this.decals.push({
      kind,
      x,
      y,
      radius,
      ttl: maxTtl,
      maxTtl,
      rot: Math.random() * Math.PI * 2,
    });
    if (this.decals.length > 36) this.decals.shift();
  }

  private damageSafe(safe: SafeEntity, rawDmg: number, attacker: FighterEntity | null): void {
    if (safe.hp <= 0 || this.finished) return;
    const dmg = Math.round(rawDmg);
    safe.hp = Math.max(0, safe.hp - dmg);
    safe.hitFlash = 0.14;
    this.spawnText(safe.x + (Math.random() - 0.5) * 20, safe.y - 38, `-${dmg}`, '#fde047', 1.15);

    // Gold coin & spark burst on Safe hit!
    for (let c = 0; c < 6; c++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 75 + Math.random() * 145;
      this.particles.push({
        x: safe.x + (Math.random() - 0.5) * 24,
        y: safe.y + (Math.random() - 0.5) * 18,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 55,
        size: 5 + Math.random() * 4,
        color: c % 2 === 0 ? '#facc15' : '#fef08a',
        alpha: 1,
        ttl: 0.52,
        maxTtl: 0.52,
        shape: 'coin',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
      });
    }

    if (attacker) {
      attacker.damageDealt += dmg;
      attacker.superCharge = Math.min(100, attacker.superCharge + Math.min(20, (dmg / 4200) * 100));
      if (attacker.hyperTimer <= 0) {
        attacker.hyperCharge = Math.min(100, attacker.hyperCharge + Math.min(10, (dmg / 9000) * 100));
      }
      if (attacker.isPlayer) brawlAudio.playHit();
    }

    // Danger warning at 35% HP
    const pct = safe.hp / safe.maxHp;
    if (safe.team === 'blue' && pct <= 0.35 && !this.safeWarnedBlue) {
      this.safeWarnedBlue = true;
      this.showBanner('⚠️ MAVİ KASA TEHLİKEDE!', 'Kasanı savun — %35 canın altına düştü!', '#fb7185', 2.4);
    } else if (safe.team === 'red' && pct <= 0.35 && !this.safeWarnedRed) {
      this.safeWarnedRed = true;
      this.showBanner('🔥 KIRMIZI KASA ÇATLADI!', 'Son darbeyi vurup kasayı patlat!', '#facc15', 2.4);
    }

    if (safe.hp <= 0) {
      brawlAudio.playExplosion();
      this.screenShake = 18;
      this.hitStopTimer = 0.045;
      this.spawnBurst(safe.x, safe.y, '#facc15', 42, true);
      this.addDecal('crater', safe.x, safe.y, 96, 15.0);
      for (let i = 0; i < 36; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 120 + Math.random() * 280;
        this.particles.push({
          x: safe.x,
          y: safe.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 80,
          size: 7 + Math.random() * 5,
          color: i % 3 === 0 ? '#fde047' : i % 3 === 1 ? '#f59e0b' : '#ffffff',
          alpha: 1,
          ttl: 1.4,
          maxTtl: 1.4,
          shape: 'coin',
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 18,
        });
      }
      const winnerTeam: 'blue' | 'red' = safe.team === 'red' ? 'blue' : 'red';
      this.finishTeamMatch(
        winnerTeam,
        `${winnerTeam === 'blue' ? 'Mavi' : 'Kırmızı'} takım rakibin Altın Kasasını patlattı!`,
      );
    }
  }

  private damageFighter(
    victim: FighterEntity,
    rawDmg: number,
    attacker: FighterEntity | null,
    isSuper = false,
    isCrit = false,
  ): void {
    if (!victim.alive) return;
    let mul = victim.shieldTimer > 0 ? 0.5 : 1.0;
    if (victim.hyperTimer > 0) mul *= 0.82; // +18% damage shield during Hypercharge!
    // Phantom Star Power (Ölümcül Zehir): poisoned attackers deal 20% less damage!
    if (attacker && attacker.poisonTimer > 0 && attacker.poisonAttackerId) {
      const poisoner = this.fighters.find((x) => x.id === attacker.poisonAttackerId);
      if (poisoner?.hasStarPower && poisoner.brawlerId === 'phantom') {
        mul *= 0.8;
      }
    }
    const dmg = Math.round(rawDmg * mul);
    victim.hp = Math.max(0, victim.hp - dmg);
    victim.hitFlashTimer = 0.085;
    victim.hitTilt = (Math.random() < 0.5 ? -1 : 1) * (isSuper || isCrit ? 0.34 : 0.19);
    victim.outOfCombatSec = 0;
    victim.revealedTimer = 1.6;

    this.spawnText(
      victim.x,
      victim.y - 34,
      isCrit ? `KRİTİK -${dmg}!` : `-${dmg}`,
      isCrit ? '#fde047' : isSuper ? '#fde047' : '#ffffff',
      isCrit ? 1.32 : isSuper ? 1.2 : 1.0,
    );
    this.spawnBurst(victim.x, victim.y, isCrit ? '#facc15' : '#fb7185', isCrit ? 12 : 6, isCrit);
    this.pushNetEvent({ kind: 'hit', x: victim.x, y: victim.y, dmg, heavy: isSuper || dmg >= 1000, crit: isCrit });

    if (attacker) {
      attacker.damageDealt += dmg;
      // Hypercharge charge rate (~2.2x slower than Super)
      if (attacker.hyperTimer <= 0) {
        const prevHyper = attacker.hyperCharge;
        attacker.hyperCharge = Math.min(100, attacker.hyperCharge + Math.min(20, (dmg / 5200) * 100));
        if (prevHyper < 100 && attacker.hyperCharge >= 100) {
          this.particles.push({
            x: attacker.x,
            y: attacker.y,
            vx: 0,
            vy: 0,
            size: 18,
            color: '#d946ef',
            alpha: 1,
            ttl: 0.45,
            maxTtl: 0.45,
            ring: true,
          });
          if (attacker.isPlayer) {
            brawlAudio.playSuperReady();
            this.spawnText(attacker.x, attacker.y - 62, '⚡ HİPERŞARJ HAZIR! [C]', '#e879f9', 1.3);
          }
        }
      }
      if (!isSuper) {
        const prevSuper = attacker.superCharge;
        attacker.superCharge = Math.min(100, attacker.superCharge + Math.min(38, (dmg / 2500) * 100));
        if (prevSuper < 100 && attacker.superCharge >= 100) {
          attacker.superReadyFlash = 0.7;
          this.particles.push({
            x: attacker.x,
            y: attacker.y,
            vx: 0,
            vy: 0,
            size: 16,
            color: '#facc15',
            alpha: 1,
            ttl: 0.42,
            maxTtl: 0.42,
            ring: true,
          });
          if (attacker.isPlayer) {
            brawlAudio.playSuperReady();
            this.superReadyBannerTtl = 1.35;
            this.spawnText(attacker.x, attacker.y - 54, '★ SÜPER HAZIR!', '#fde047', 1.25);
          }
        }
      }
      if (attacker.isPlayer) {
        const isHeavy = isCrit || isSuper || dmg >= 1100;
        brawlAudio.playHit(isHeavy);
        if (isHeavy) {
          this.screenShake = Math.max(this.screenShake, isCrit ? 6.5 : 4.5);
          this.hitStopTimer = Math.max(this.hitStopTimer, 0.025);
        }
      }
    }

    if (victim.hp <= 0) {
      this.killFighter(victim, attacker);
    }
  }

  private killFighter(victim: FighterEntity, killer: FighterEntity | null): void {
    if (!victim.alive) return;
    victim.alive = false;
    victim.deaths += 1;
    victim.respawnTimer = 4.5;
    victim.burstQueue = [];
    // Dramatic 0.45s KO Elimination Effect + Shockwave Ring!
    const kAng = killer ? Math.atan2(victim.y - killer.y, victim.x - killer.x) : victim.facing + Math.PI;
    this.koEffects.push({
      x: victim.x,
      y: victim.y,
      vx: Math.cos(kAng) * 140,
      vy: Math.sin(kAng) * 140,
      brawlerId: victim.brawlerId,
      facing: victim.facing,
      color: BRAWLERS[victim.brawlerId].primaryColor,
      ttl: 0.45,
      maxTtl: 0.45,
    });
    this.pushNetEvent({ kind: 'kill', x: victim.x, y: victim.y, color: BRAWLERS[victim.brawlerId].primaryColor });
    this.spawnBurst(victim.x, victim.y, BRAWLERS[victim.brawlerId].primaryColor, 30, true);
    this.particles.push({
      x: victim.x,
      y: victim.y,
      vx: 0,
      vy: 0,
      size: 26,
      color: '#fde047',
      alpha: 0.95,
      ttl: 0.42,
      maxTtl: 0.42,
      ring: true,
    });

    if (killer && killer.id !== victim.id) {
      killer.kills += 1;
      killer.multiKillCount = killer.multiKillWindow > 0 ? killer.multiKillCount + 1 : 1;
      killer.multiKillWindow = 5.5;

      // Contextual celebratory Pin from bots on kills!
      if (!killer.isHuman && Math.random() < 0.45) {
        this.triggerPin(killer, killer.multiKillCount >= 2 ? 'fire' : 'happy');
      }

      this.killFeed.unshift({
        id: this.nextEntityId++,
        killerName: killer.name,
        killerBrawler: killer.brawlerId,
        victimName: victim.name,
        victimBrawler: victim.brawlerId,
        killerTeam: killer.team,
        victimTeam: victim.team,
        ttl: 4.5,
      });
      if (this.killFeed.length > 4) this.killFeed.length = 4;
      if (killer.isPlayer) {
        brawlAudio.playElimination();
        this.screenShake = Math.max(this.screenShake, 8);
        this.hitStopTimer = Math.max(this.hitStopTimer, 0.035);
        if (killer.multiKillCount >= 2) {
          brawlAudio.playMultiKill(killer.multiKillCount);
          const mkLabel =
            killer.multiKillCount === 2
              ? '⚡ ÇİFTE ALAŞAĞI!'
              : killer.multiKillCount === 3
                ? '🔥 ÜÇLÜ ALAŞAĞI!'
                : '👑 EFSANEVİ!!';
          this.multiKillBanner = {
            text: mkLabel,
            color: killer.multiKillCount >= 3 ? '#facc15' : '#38bdf8',
            ttl: 2.1,
          };
        }
      }
    }

    this.addDecal('scorch', victim.x, victim.y, 40, 8.0);

    if (victim.hasBall && this.ball) {
      victim.hasBall = false;
      this.ball.carrierId = null;
      this.ball.pickupLockTimer = 0.25;
    }

    if (this.mode === 'gem_grab' && victim.gems > 0) {
      const count = victim.gems;
      victim.gems = 0;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        this.pickups.push({
          id: this.nextEntityId++,
          kind: 'gem',
          x: victim.x,
          y: victim.y,
          vx: Math.cos(a) * 130,
          vy: Math.sin(a) * 130,
          bobPhase: Math.random() * Math.PI * 2,
        });
      }
    }

    if (this.mode === 'showdown') {
      const dropCount = Math.min(5, Math.max(1, Math.ceil((victim.powerCubes + 1) * 0.6)));
      for (let i = 0; i < dropCount; i++) {
        const a = (i / dropCount) * Math.PI * 2;
        this.pickups.push({
          id: this.nextEntityId++,
          kind: 'power_cube',
          x: victim.x,
          y: victim.y,
          vx: Math.cos(a) * 95,
          vy: Math.sin(a) * 95,
          bobPhase: Math.random() * Math.PI * 2,
        });
      }
      const remaining = this.fighters.filter((f) => f.alive).length;
      this.aliveCount = remaining;
      this.eliminationRankById.set(victim.id, remaining + 1);

      if (victim.isPlayer) {
        this.finishShowdown(remaining + 1);
      } else if (remaining <= 1) {
        const winner = this.fighters.find((f) => f.alive);
        if (winner?.isPlayer) this.finishShowdown(1);
        else this.finishShowdown(this.eliminationRankById.get(this.localPlayerId) ?? 2);
      }
    }

    // Knockout 3v3 Bo3 round-win check!
    if (this.mode === 'knockout' && this.knockoutRoundResetTimer <= 0 && !this.finished) {
      const blueAlive = this.fighters.filter((f) => f.alive && f.team === 'blue').length;
      const redAlive = this.fighters.filter((f) => f.alive && f.team === 'red').length;
      if (blueAlive === 0 || redAlive === 0) {
        const roundWinner: 'blue' | 'red' = redAlive === 0 ? 'blue' : 'red';
        if (roundWinner === 'blue') this.knockoutRoundsBlue += 1;
        else this.knockoutRoundsRed += 1;
        this.screenShake = 11;
        brawlAudio.playGoal();
        this.showBanner(
          roundWinner === 'blue' ? 'MAVİ TAKIM RAUNDU ALDI!' : 'KIRMIZI TAKIM RAUNDU ALDI!',
          `Raunt Skoru: ${this.knockoutRoundsBlue} - ${this.knockoutRoundsRed}`,
          roundWinner === 'blue' ? '#38bdf8' : '#fb7185',
          2.4,
        );
        if (this.knockoutRoundsBlue >= 2 || this.knockoutRoundsRed >= 2) {
          this.finishTeamMatch(
            roundWinner,
            `Nakavt Skoru: ${this.knockoutRoundsBlue} - ${this.knockoutRoundsRed}`,
          );
        } else {
          this.knockoutRoundNum += 1;
          this.knockoutRoundResetTimer = 2.3;
        }
      }
    }
  }

  private stepTurrets(dt: number): void {
    for (const t of this.turrets) {
      if (t.hitFlash > 0) t.hitFlash -= dt;
      t.fireTimer -= dt;
      if (t.fireTimer <= 0) {
        const owner = this.fighters.find((f) => f.id === t.ownerId) ?? null;
        let best: FighterEntity | null = null;
        let bestD = 340;
        for (const f of this.fighters) {
          if (!f.alive || f.id === t.ownerId || f.jumpZ > 15) continue;
          if (this.mode !== 'showdown' && f.team === t.team) continue;
          const d = Math.hypot(f.x - t.x, f.y - t.y);
          if (f.inBush && f.revealedTimer <= 0 && d > TILE_SIZE * 3) continue;
          if (d < bestD) {
            bestD = d;
            best = f;
          }
        }
        if (best && owner) {
          t.angle = Math.atan2(best.y - t.y, best.x - t.x);
          const isHyperTurret = t.maxHp > scaleStatByLevel(4000, owner.powerLevel);
          t.fireTimer = isHyperTurret ? 0.28 : 0.42;
          this.projectiles.push({
            id: this.nextProjId++,
            ownerId: owner.id,
            team: t.team,
            kind: 'turret_bolt',
            x: t.x + Math.cos(t.angle) * 18,
            y: t.y + Math.sin(t.angle) * 18,
            startX: t.x,
            startY: t.y,
            vx: Math.cos(t.angle) * 680,
            vy: Math.sin(t.angle) * 680,
            radius: 6,
            damage: t.damage,
            maxRange: 360,
            traveled: 0,
            color: isHyperTurret ? '#e879f9' : '#38bdf8',
            breaksWalls: false,
            piercing: false,
            isSuper: true,
            hitIds: [],
            bouncesLeft: 0,
          });
        } else if (this.mode === 'heist' && owner) {
          const enemySafe = this.safes.find(
            (sf) => sf.hp > 0 && sf.team !== t.team && Math.hypot(sf.x - t.x, sf.y - t.y) < 350,
          );
          if (enemySafe) {
            t.angle = Math.atan2(enemySafe.y - t.y, enemySafe.x - t.x);
            t.fireTimer = 0.4;
            this.projectiles.push({
              id: this.nextProjId++,
              ownerId: owner.id,
              team: t.team,
              kind: 'turret_bolt',
              x: t.x + Math.cos(t.angle) * 18,
              y: t.y + Math.sin(t.angle) * 18,
              startX: t.x,
              startY: t.y,
              vx: Math.cos(t.angle) * 680,
              vy: Math.sin(t.angle) * 680,
              radius: 6,
              damage: t.damage,
              maxRange: 360,
              traveled: 0,
              color: '#38bdf8',
              breaksWalls: false,
              piercing: false,
              isSuper: true,
              hitIds: [],
              bouncesLeft: 0,
            });
          }
        }
      }
    }
  }

  private stepZones(dt: number): void {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.ttl -= dt;
      const owner = this.fighters.find((f) => f.id === z.ownerId) ?? null;

      if (z.kind === 'heal_ring') {
        z.tickAccum += dt;
        if (z.tickAccum >= 1.0) {
          z.tickAccum = 0;
          for (const f of this.fighters) {
            if (!f.alive) continue;
            const isAlly = this.mode === 'showdown' ? f.id === z.ownerId : f.team === z.team;
            if (isAlly && Math.hypot(f.x - z.x, f.y - z.y) <= z.radius) {
              f.hp = Math.min(f.maxHp, f.hp + z.value);
              this.spawnText(f.x, f.y - 30, `+${z.value}`, '#4ade80', 0.95);
            }
          }
        }
      } else if (z.kind === 'fire_ring') {
        z.tickAccum += dt;
        if (Math.random() < 0.45) {
          const a = Math.random() * Math.PI * 2;
          const rad = Math.random() * z.radius;
          this.particles.push({
            x: z.x + Math.cos(a) * rad,
            y: z.y + Math.sin(a) * rad,
            vx: 0,
            vy: -42,
            size: 5 + Math.random() * 4,
            color: Math.random() < 0.5 ? '#fb923c' : '#e879f9',
            alpha: 0.85,
            ttl: 0.34,
            maxTtl: 0.34,
            shape: 'flame',
          });
        }
        if (z.tickAccum >= 0.75) {
          z.tickAccum = 0;
          for (const f of this.fighters) {
            if (!f.alive || f.jumpZ > 15) continue;
            if (owner && f.id === owner.id) continue;
            if (this.mode !== 'showdown' && f.team === z.team) continue;
            if (Math.hypot(f.x - z.x, f.y - z.y) <= z.radius) {
              this.damageFighter(f, z.value, owner, true);
              f.burnTimer = Math.max(f.burnTimer, 1.5);
              f.burnDps = Math.round(z.value * 0.4);
              f.burnAttackerId = z.ownerId;
            }
          }
          for (const sf of this.safes) {
            if (sf.hp > 0 && sf.team !== z.team && Math.hypot(sf.x - z.x, sf.y - z.y) <= z.radius + sf.radius) {
              this.damageSafe(sf, z.value, owner);
            }
          }
        }
      }

      if (z.ttl <= 0) {
        if (z.kind === 'mine_bomb') {
          this.explodeArea(z.x, z.y, z.radius, z.value, true, owner, z.team, '#f472b6');
        }
        this.zones.splice(i, 1);
      }
    }
  }

  private stepPickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.bobPhase += dt * 5;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.88;
      p.vy *= 0.88;
      p.x = Math.max(TILE_SIZE * 1.2, Math.min(this.worldWidth - TILE_SIZE * 1.2, p.x));
      p.y = Math.max(TILE_SIZE * 1.2, Math.min(this.worldHeight - TILE_SIZE * 1.2, p.y));

      for (const f of this.fighters) {
        if (!f.alive || f.jumpZ > 15) continue;
        if (Math.hypot(f.x - p.x, f.y - p.y) < f.radius + 18) {
          if (p.kind === 'power_cube') {
            f.powerCubes += 1;
            f.maxHp += 400;
            f.hp = Math.min(f.maxHp, f.hp + 400);
            if (f.isPlayer) brawlAudio.playPickup(false);
            this.pushNetEvent({ kind: 'pickup', x: f.x, y: f.y, isGem: false });
            this.spawnText(f.x, f.y - 34, '+1 GÜÇ KÜPÜ!', '#4ade80', 1.05);
          } else {
            f.gems += 1;
            if (f.isPlayer) brawlAudio.playPickup(true);
            this.pushNetEvent({ kind: 'pickup', x: f.x, y: f.y, isGem: true });
            this.spawnText(f.x, f.y - 34, '+1 ELMAS', '#c084fc', 1.05);
          }
          this.pickups.splice(i, 1);
          break;
        }
      }
    }
  }

  private stepModeRules(dt: number): void {
    if (this.mode === 'showdown') {
      if (this.elapsedSec > 8) {
        const maxMargin = Math.min(this.worldWidth, this.worldHeight) * 0.45;
        this.gasMargin = Math.min(maxMargin, (this.elapsedSec - 8) * 9.5);
      }
      this.gasTickAccum += dt;
      if (this.gasTickAccum >= 1.0) {
        this.gasTickAccum = 0;
        for (const f of this.fighters) {
          if (!f.alive) continue;
          const inGas =
            f.x < this.gasMargin ||
            f.x > this.worldWidth - this.gasMargin ||
            f.y < this.gasMargin ||
            f.y > this.worldHeight - this.gasMargin;
          if (inGas) this.damageFighter(f, 850, null);
        }
      }
      return;
    }

    if (this.mode === 'gem_grab') {
      this.gemSpawnTimer -= dt;
      if (this.gemSpawnTimer <= 0) {
        this.gemSpawnTimer = 6.2;
        const cx = this.worldWidth * 0.5;
        const cy = this.worldHeight * 0.5;
        const a = Math.random() * Math.PI * 2;
        this.pickups.push({
          id: this.nextEntityId++,
          kind: 'gem',
          x: cx,
          y: cy,
          vx: Math.cos(a) * 140,
          vy: Math.sin(a) * 140,
          bobPhase: 0,
        });
        this.spawnBurst(cx, cy, '#c084fc', 10);
      }

      this.blueGems = this.fighters.filter((f) => f.alive && f.team === 'blue').reduce((s, f) => s + f.gems, 0);
      this.redGems = this.fighters.filter((f) => f.alive && f.team === 'red').reduce((s, f) => s + f.gems, 0);

      let leader: 'blue' | 'red' | null = null;
      if (this.blueGems >= 10 && this.blueGems > this.redGems) leader = 'blue';
      else if (this.redGems >= 10 && this.redGems > this.blueGems) leader = 'red';

      if (leader) {
        if (this.countdownTeam !== leader) {
          this.countdownTeam = leader;
          this.countdownSec = 15.0;
          this.showBanner(
            leader === 'blue' ? 'MAVİ TAKIM GERİ SAYIM!' : 'KIRMIZI TAKIM GERİ SAYIM!',
            '15 saniye içinde elmasları koru!',
            leader === 'blue' ? '#38bdf8' : '#fb7185',
            2.4,
          );
        }
        this.countdownSec -= dt;
        if (this.countdownSec <= 0) {
          this.finishTeamMatch(leader, `${leader === 'blue' ? 'Mavi' : 'Kırmızı'} takım 10 elması korudu!`);
        }
      } else {
        this.countdownTeam = null;
        this.countdownSec = 15.0;
      }
      return;
    }

    if (this.mode === 'brawl_ball' && this.ball) {
      const b = this.ball;
      if (b.pickupLockTimer > 0) b.pickupLockTimer -= dt;
      if (b.superKickTimer > 0) b.superKickTimer -= dt;

      if (b.carrierId) {
        const carrier = this.fighters.find((f) => f.id === b.carrierId && f.alive);
        if (!carrier) {
          b.carrierId = null;
        } else {
          b.x = carrier.x + Math.cos(carrier.facing) * 24;
          b.y = carrier.y + Math.sin(carrier.facing) * 24;
          b.vx = carrier.vx;
          b.vy = carrier.vy;
        }
      } else {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vx *= Math.pow(0.24, dt);
        b.vy *= Math.pow(0.24, dt);
        b.spin += Math.hypot(b.vx, b.vy) * dt * 0.04;

        const col = Math.floor(b.x / TILE_SIZE);
        const row = Math.floor(b.y / TILE_SIZE);
        const tile = this.getTile(col, row);
        if (tile === 'goal_blue') {
          this.scoreGoal('red');
          return;
        }
        if (tile === 'goal_red') {
          this.scoreGoal('blue');
          return;
        }
        if (tile === 'wall' && b.superKickTimer > 0) {
          this.setTile(col, row, 'floor');
          this.spawnBurst((col + 0.5) * TILE_SIZE, (row + 0.5) * TILE_SIZE, '#fde047', 16, true);
        } else if (tile === 'wall' || tile === 'steel') {
          const cx = (col + 0.5) * TILE_SIZE;
          const cy = (row + 0.5) * TILE_SIZE;
          if (Math.abs(b.x - cx) > Math.abs(b.y - cy)) b.vx = -b.vx * 0.72;
          else b.vy = -b.vy * 0.72;
          b.x += b.vx * dt * 2;
          b.y += b.vy * dt * 2;
        }

        if (b.pickupLockTimer <= 0) {
          for (const f of this.fighters) {
            if (!f.alive || f.jumpZ > 15) continue;
            if (Math.hypot(f.x - b.x, f.y - b.y) < f.radius + b.radius + 6) {
              b.carrierId = f.id;
              f.hasBall = true;
              b.lastKickerTeam = f.team === 'red' ? 'red' : 'blue';
              break;
            }
          }
        }
      }

      const gCol = Math.floor(b.x / TILE_SIZE);
      const gRow = Math.floor(b.y / TILE_SIZE);
      const gTile = this.getTile(gCol, gRow);
      if (gTile === 'goal_blue') this.scoreGoal('red');
      else if (gTile === 'goal_red') this.scoreGoal('blue');

      this.matchTimerSec = Math.max(0, this.matchTimerSec - dt);
      if (this.matchTimerSec <= 0) {
        if (this.blueGoals === this.redGoals && !this.overtimeActive) {
          // Authentic Brawl Ball 60s Overtime: shatter ALL breakable walls & Golden Goal!
          this.overtimeActive = true;
          this.matchTimerSec = 60;
          for (let r = 1; r < this.map.rows - 1; r++) {
            for (let c = 1; c < this.map.cols - 1; c++) {
              const tk = this.getTile(c, r);
              if (tk === 'wall' || tk === 'bush') {
                this.setTile(c, r, 'floor');
                this.spawnWallRubble((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, tk === 'bush');
              }
            }
          }
          brawlAudio.playOvertime();
          this.pushNetEvent({ kind: 'overtime' });
          this.screenShake = 16;
          this.hitStopTimer = 0.035;
          this.showBanner(
            '⚡ UZATMA! (ALTIN GOL)',
            'Tüm duvarlar yıkıldı! İlk golü atan kazanır (60 sn)!',
            '#facc15',
            3.0,
          );
          return;
        }
        let win: 'blue' | 'red';
        if (this.blueGoals !== this.redGoals) {
          win = this.blueGoals > this.redGoals ? 'blue' : 'red';
        } else {
          const blueDmg = this.fighters.filter((f) => f.team === 'blue').reduce((s, f) => s + f.damageDealt, 0);
          const redDmg = this.fighters.filter((f) => f.team === 'red').reduce((s, f) => s + f.damageDealt, 0);
          win = blueDmg >= redDmg ? 'blue' : 'red';
        }
        this.finishTeamMatch(
          win,
          this.overtimeActive
            ? `Uzatma sona erdi (${this.blueGoals} - ${this.redGoals})`
            : `Maç süresi doldu (${this.blueGoals} - ${this.redGoals})`,
        );
      }
      return;
    }

    if (this.mode === 'knockout') {
      this.knockoutRoundElapsed += dt;
      // Poison gas closes in after 35s to prevent camping!
      if (this.knockoutRoundElapsed > 35) {
        const maxMargin = Math.min(this.worldWidth, this.worldHeight) * 0.44;
        this.gasMargin = Math.min(maxMargin, (this.knockoutRoundElapsed - 35) * 14);
        this.gasTickAccum += dt;
        if (this.gasTickAccum >= 1.0) {
          this.gasTickAccum = 0;
          for (const f of this.fighters) {
            if (!f.alive) continue;
            const inGas =
              f.x < this.gasMargin ||
              f.x > this.worldWidth - this.gasMargin ||
              f.y < this.gasMargin ||
              f.y > this.worldHeight - this.gasMargin;
            if (inGas) this.damageFighter(f, 950, null);
          }
        }
      }
      return;
    }

    if (this.mode === 'heist') {
      this.matchTimerSec = Math.max(0, this.matchTimerSec - dt);
      if (this.matchTimerSec <= 0) {
        const bSafe = this.safes.find((s) => s.team === 'blue');
        const rSafe = this.safes.find((s) => s.team === 'red');
        const bHp = bSafe ? bSafe.hp : 0;
        const rHp = rSafe ? rSafe.hp : 0;
        const bPct = bSafe ? Math.round((bSafe.hp / bSafe.maxHp) * 100) : 0;
        const rPct = rSafe ? Math.round((rSafe.hp / rSafe.maxHp) * 100) : 0;
        let win: 'blue' | 'red';
        if (bHp !== rHp) {
          win = bHp > rHp ? 'blue' : 'red';
        } else {
          const blueDmg = this.fighters.filter((f) => f.team === 'blue').reduce((s, f) => s + f.damageDealt, 0);
          const redDmg = this.fighters.filter((f) => f.team === 'red').reduce((s, f) => s + f.damageDealt, 0);
          win = blueDmg >= redDmg ? 'blue' : 'red';
        }
        this.finishTeamMatch(
          win,
          bHp === rHp
            ? `Kasa eşitliği (%${bPct}) — Toplam hasar üstünlüğüyle ${win === 'blue' ? 'Mavi' : 'Kırmızı'} kazandı!`
            : `Süre doldu! Kasa Canı: Mavi %${bPct} - Kırmızı %${rPct}`,
        );
      }
    }
  }

  private kickBall(f: FighterEntity, angle: number, isSuper: boolean): void {
    if (!this.ball) return;
    if (!isSuper && f.ammo < 0.7) return;
    if (!isSuper) f.ammo = Math.max(0, f.ammo - 1);
    else f.superCharge = 0;

    f.hasBall = false;
    this.ball.carrierId = null;
    this.ball.pickupLockTimer = 0.35;
    this.ball.lastKickerTeam = f.team === 'red' ? 'red' : 'blue';
    const spd = isSuper ? 960 : 620;
    this.ball.vx = Math.cos(angle) * spd;
    this.ball.vy = Math.sin(angle) * spd;
    this.ball.superKickTimer = isSuper ? 0.65 : 0;
    if (f.isPlayer) {
      if (isSuper) brawlAudio.playSuper();
      else brawlAudio.playAttack('melee');
    }
    this.spawnBurst(this.ball.x, this.ball.y, isSuper ? '#fde047' : '#ffffff', isSuper ? 20 : 8, isSuper);
  }

  private scoreGoal(scoringTeam: 'blue' | 'red'): void {
    if (this.goalResetTimer > 0 || this.finished) return;
    if (scoringTeam === 'blue') this.blueGoals += 1;
    else this.redGoals += 1;

    const local = this.getLocalFighter();
    if (local && local.team === scoringTeam && this.ball?.lastKickerTeam === scoringTeam) {
      this.localPlayerGoals += 1;
    }

    brawlAudio.playGoal();
    this.screenShake = 14;
    this.hitStopTimer = 0.035;
    const gx = this.ball?.x ?? this.worldWidth * 0.5;
    const gy = this.ball?.y ?? this.worldHeight * 0.5;
    this.pushNetEvent({ kind: 'goal', x: gx, y: gy });
    this.spawnBurst(gx, gy, '#fde047', 34, true);
    // Stadium Goal Confetti Shower!
    const confColors = ['#facc15', '#38bdf8', '#fb7185', '#4ade80', '#c084fc', '#ffffff'];
    for (let i = 0; i < 42; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 120 + Math.random() * 290;
      this.particles.push({
        x: gx,
        y: gy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 60,
        size: 6 + Math.random() * 5,
        color: confColors[i % confColors.length],
        alpha: 1,
        ttl: 1.3 + Math.random() * 0.7,
        maxTtl: 2.0,
        shape: 'confetti',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
      });
    }
    this.showBanner(
      'GOOOOL!!',
      `${scoringTeam === 'blue' ? 'MAVİ TAKIM' : 'KIRMIZI TAKIM'} SKORU: ${this.blueGoals} - ${this.redGoals}`,
      scoringTeam === 'blue' ? '#38bdf8' : '#fb7185',
      2.6,
    );

    for (const f of this.fighters) {
      if (!f.isHuman && f.alive) {
        this.triggerPin(f, f.team === scoringTeam ? 'thumbs' : 'angry');
      }
    }

    if (this.overtimeActive || this.blueGoals >= 2 || this.redGoals >= 2) {
      this.finishTeamMatch(
        scoringTeam,
        this.overtimeActive
          ? `ALTIN GOL! (${this.blueGoals} - ${this.redGoals})`
          : `Skor ${this.blueGoals} - ${this.redGoals}`,
      );
    } else {
      this.goalResetTimer = 2.4;
    }
  }

  private buildMatchPlayerStats(winnerTeam?: 'blue' | 'red'): { stats: FighterMatchStat[]; mvpId: string } {
    const raw: FighterMatchStat[] = this.fighters.map((f) => {
      const rank =
        this.mode === 'showdown'
          ? f.alive
            ? 1
            : this.eliminationRankById.get(f.id) ?? this.fighters.length
          : undefined;
      return {
        id: f.id,
        name: f.name,
        brawlerId: f.brawlerId,
        team: f.team,
        isPlayer: f.isPlayer,
        kills: f.kills,
        deaths: f.deaths,
        damageDealt: Math.round(f.damageDealt),
        rank,
        isMvp: false,
      };
    });

    // Compute MVP ("YILDIZ OYUNCU") by impact score!
    let bestId = raw[0]?.id ?? '';
    let bestScore = -Infinity;
    for (const st of raw) {
      const winBonus =
        this.mode === 'showdown'
          ? Math.max(0, 11 - (st.rank ?? 10)) * 900
          : winnerTeam && st.team === winnerTeam
            ? 2400
            : 0;
      const score = st.kills * 3200 + st.damageDealt - st.deaths * 900 + winBonus;
      if (score > bestScore) {
        bestScore = score;
        bestId = st.id;
      }
    }

    // Highlight tags: "En çok alaşağı" & "En çok hasar"
    let topKillStat: FighterMatchStat | null = null;
    let topDmgStat: FighterMatchStat | null = null;
    for (const st of raw) {
      if (st.id === bestId) st.isMvp = true;
      if (st.kills > 0 && (!topKillStat || st.kills > topKillStat.kills)) topKillStat = st;
      if (st.damageDealt > 0 && (!topDmgStat || st.damageDealt > topDmgStat.damageDealt)) topDmgStat = st;
    }
    if (topKillStat) topKillStat.highlightTag = 'En çok alaşağı';
    if (topDmgStat && topDmgStat !== topKillStat) topDmgStat.highlightTag = 'En çok hasar';

    if (this.mode === 'showdown') {
      raw.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
    }
    return { stats: raw, mvpId: bestId };
  }

  private finishShowdown(rank: number): void {
    if (this.finished) return;
    this.finished = true;
    const local = this.getLocalFighter();
    const won = rank <= 4;
    const trophyTable = [10, 8, 6, 4, 2, 0, -1, -2, -3, -4];
    const rawDelta = trophyTable[Math.max(0, Math.min(9, rank - 1))];
    const trophiesDelta = this.isMultiplayer ? Math.max(0, Math.round(rawDelta * 0.5)) : rawDelta;
    const goldEarned = Math.max(25, (11 - rank) * 14 + (local?.kills ?? 0) * 12);
    const xpEarned = (won ? 95 : 45) + (local?.kills ?? 0) * 15;
    const starrDropEarned = rank <= 2;
    const { stats, mvpId } = this.buildMatchPlayerStats();

    brawlAudio.playVictory(won);
    this.result = {
      mode: 'showdown',
      won,
      rank,
      kills: local?.kills ?? 0,
      deaths: local?.deaths ?? 0,
      damageDealt: Math.round(local?.damageDealt ?? 0),
      goalsScored: this.localPlayerGoals,
      trophiesDelta,
      goldEarned,
      xpEarned,
      starrDropEarned,
      hyperUsed: this.hyperUsedByPlayer,
      isMultiplayer: this.isMultiplayer,
      brawlerId: local?.brawlerId ?? 'roxy',
      headline: rank === 1 ? 'Kazandın!' : won ? `${rank}. Sırada Bitirdin!` : 'Kaybettin!',
      subline: rank <= 4 ? 'Harika hayatta kalma!' : 'Bir dahaki sefere daha çok Güç Küpü topla!',
      mvpId,
      playerStats: stats,
    };
    this.onFinish?.(this.result);
  }

  private finishTeamMatch(winnerTeam: 'blue' | 'red', subline: string): void {
    if (this.finished) return;
    this.finished = true;
    const local = this.getLocalFighter();
    const won = (local?.team ?? 'blue') === winnerTeam;
    const trophiesDelta = this.isMultiplayer ? (won ? 4 : 0) : won ? 8 : -2;
    const goldEarned = (won ? 95 : 40) + (local?.kills ?? 0) * 10 + this.localPlayerGoals * 25;
    const xpEarned = (won ? 95 : 45) + (local?.kills ?? 0) * 15;
    const starrDropEarned = won;
    const { stats, mvpId } = this.buildMatchPlayerStats(winnerTeam);

    brawlAudio.playVictory(won);
    this.result = {
      mode: this.mode,
      won,
      rank: won ? 1 : 2,
      kills: local?.kills ?? 0,
      deaths: local?.deaths ?? 0,
      damageDealt: Math.round(local?.damageDealt ?? 0),
      goalsScored: this.localPlayerGoals,
      trophiesDelta,
      goldEarned,
      xpEarned,
      starrDropEarned,
      hyperUsed: this.hyperUsedByPlayer,
      isMultiplayer: this.isMultiplayer,
      brawlerId: local?.brawlerId ?? 'roxy',
      headline: won ? 'Kazandın!' : 'Kaybettin!',
      subline,
      mvpId,
      playerStats: stats,
    };
    this.onFinish?.(this.result);
  }

  private findNearestBush(x: number, y: number, maxTiles = 6): { x: number; y: number } | null {
    const tc = Math.floor(x / TILE_SIZE);
    const tr = Math.floor(y / TILE_SIZE);
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (let r = Math.max(1, tr - maxTiles); r <= Math.min(this.map.rows - 2, tr + maxTiles); r++) {
      for (let c = Math.max(1, tc - maxTiles); c <= Math.min(this.map.cols - 2, tc + maxTiles); c++) {
        if (this.getTile(c, r) !== 'bush') continue;
        const bx = (c + 0.5) * TILE_SIZE;
        const by = (r + 0.5) * TILE_SIZE;
        const d = Math.hypot(bx - x, by - y);
        if (d < bestD) {
          bestD = d;
          best = { x: bx, y: by };
        }
      }
    }
    return best;
  }

  // === SMART TEAM-PLAYING, LEAD-AIM, BURST-FIRE & MODE-AWARE BOT AI v4.0 ===
  private computeBotInput(bot: FighterEntity, dt: number): BrawlPlayerInput {
    const spec = BRAWLERS[bot.brawlerId];
    const diff = BOT_DIFF_PARAMS[this.botDifficulty];
    bot.aiThinkTimer -= dt;
    bot.aiFireCooldown -= dt;

    // 0. Stuck detector (if bot fails to move >8px for 0.6s while trying to navigate, re-route!)
    const movedSince = Math.hypot(bot.x - bot.aiLastX, bot.y - bot.aiLastY);
    if (movedSince > 10) {
      bot.aiLastX = bot.x;
      bot.aiLastY = bot.y;
      bot.aiStuckSec = 0;
    } else if (bot.aiPath.length > 0) {
      bot.aiStuckSec += dt;
    } else {
      bot.aiStuckSec = 0;
    }

    // 1. Acquire BOTH nearest detectable enemy (even behind walls for flanking!) AND clear-LOS enemy (for firing!)
    let nearestEnemy: FighterEntity | null = null;
    let nearestDist = Infinity;
    let losEnemy: FighterEntity | null = null;
    let losScore = Infinity;

    for (const o of this.fighters) {
      if (!o.alive || !this.isEnemy(bot, o) || o.jumpZ > 15) continue;
      const d = Math.hypot(o.x - bot.x, o.y - bot.y);
      // Respect bush stealth!
      if (o.inBush && o.revealedTimer <= 0 && d > TILE_SIZE * 3.2) continue;

      // Prioritize low-HP enemies or high-value gem/ball carriers
      const hpBonus = o.hp < o.maxHp * 0.4 ? -120 : 0;
      const carrierBonus = o.hasBall ? -180 : o.gems >= 4 ? -160 : 0;

      if (d + carrierBonus < nearestDist) {
        nearestDist = d + carrierBonus;
        nearestEnemy = o;
      }

      if (d <= spec.range * 1.15) {
        const ang = Math.atan2(o.y - bot.y, o.x - bot.x);
        const clearLos = spec.attackType === 'lob' || this.raycastWallDistance(bot.x, bot.y, ang, d) >= d - 22;
        if (clearLos && d + hpBonus + carrierBonus < losScore) {
          losScore = d + hpBonus + carrierBonus;
          losEnemy = o;
        }
      }
    }

    const realNearestDist = nearestEnemy ? Math.hypot(nearestEnemy.x - bot.x, nearestEnemy.y - bot.y) : Infinity;
    const losDist = losEnemy ? Math.hypot(losEnemy.x - bot.x, losEnemy.y - bot.y) : Infinity;

    if (losEnemy) bot.aiSightSec += dt;
    else bot.aiSightSec = Math.max(0, bot.aiSightSec - dt * 1.5);

    const cx = this.worldWidth * 0.5;
    const cy = this.worldHeight * 0.5;
    const slotNum = bot.aiSlotIndex % 3;
    const enemySafe = this.mode === 'heist' ? this.safes.find((s) => s.team !== bot.team && s.hp > 0) ?? null : null;
    const ownSafe = this.mode === 'heist' ? this.safes.find((s) => s.team === bot.team && s.hp > 0) ?? null : null;

    // Helper: clamp target inside poison-safe ring for Showdown & Knockout
    const clampToSafeZone = (x: number, y: number) => {
      const margin = Math.max(TILE_SIZE * 1.6, this.gasMargin + TILE_SIZE * 2.5);
      return this.snapToWalkable(
        Math.max(margin, Math.min(this.worldWidth - margin, x)),
        Math.max(margin, Math.min(this.worldHeight - margin, y)),
      );
    };

    // 2. Strategic Goal + BFS Grid Path every ~0.45s (or immediately on stuck!)
    const isStuck = bot.aiStuckSec >= 0.6;
    if (bot.aiThinkTimer <= 0 || bot.aiPath.length === 0 || isStuck) {
      bot.aiThinkTimer = 0.42 + Math.random() * 0.18;
      let gx = cx;
      let gy = cy;
      const homeX = bot.team === 'blue' ? TILE_SIZE * 3.4 : this.worldWidth - TILE_SIZE * 3.4;
      const enemyGoalX = bot.team === 'blue' ? this.worldWidth - TILE_SIZE * 1.5 : TILE_SIZE * 1.5;
      const ownGoalX = bot.team === 'blue' ? TILE_SIZE * 1.5 : this.worldWidth - TILE_SIZE * 1.5;

      // Smart bush heal retreat: retreat if HP < 34%, stay healing ONLY until HP >= 72% (never camp forever!)
      const needHealRetreat =
        !bot.hasBall &&
        ((bot.hp < bot.maxHp * 0.34) || (bot.inBush && bot.hp < bot.maxHp * 0.72 && !losEnemy));
      const enemyCountingDown =
        this.mode === 'gem_grab' && this.countdownTeam !== null && this.countdownTeam !== bot.team;

      if (isStuck) {
        // Emergency un-stick: pick an open tile laterally offset from current position
        bot.aiStuckSec = 0;
        const ang = Math.atan2(cy - bot.y, cx - bot.x) + (Math.random() < 0.5 ? 1.15 : -1.15);
        const esc = this.snapToWalkable(bot.x + Math.cos(ang) * TILE_SIZE * 2.5, bot.y + Math.sin(ang) * TILE_SIZE * 2.5);
        gx = esc.x;
        gy = esc.y;
      } else if (needHealRetreat && !enemyCountingDown && this.gasMargin < TILE_SIZE * 2.2) {
        const bushSpot = this.findNearestBush(bot.x, bot.y, 6);
        if (bushSpot) {
          gx = bushSpot.x;
          gy = bushSpot.y;
        } else {
          const safeSpot = clampToSafeZone(homeX, cy);
          gx = safeSpot.x;
          gy = safeSpot.y;
        }
      } else if (this.mode === 'gem_grab') {
        const myTeamGems = bot.team === 'blue' ? this.blueGems : this.redGems;
        const holdingMany = bot.gems >= 4 || (myTeamGems >= 10 && bot.gems >= 2);
        const enemyGemCarrier = this.fighters
          .filter((o) => o.alive && this.isEnemy(bot, o) && o.gems > 0)
          .sort((a, b) => b.gems - a.gems)[0] ?? null;
        const friendlyGemCarrier = this.fighters
          .filter((a) => a.alive && a.id !== bot.id && a.team === bot.team && a.gems >= 4)
          .sort((a, b) => b.gems - a.gems)[0] ?? null;

        if (enemyCountingDown && enemyGemCarrier) {
          // URGENT: Enemy countdown active -> ALL bots rush & pressure enemy gem carrier!
          gx = enemyGemCarrier.x;
          gy = enemyGemCarrier.y;
        } else if (holdingMany) {
          // Friendly Gem Carrier retreats safely behind friendly cover!
          gx = homeX + (bot.team === 'blue' ? TILE_SIZE * 1.8 : -TILE_SIZE * 1.8);
          gy = cy + (slotNum === 0 ? -TILE_SIZE * 2.2 : TILE_SIZE * 2.2);
        } else if (myTeamGems >= 10 && friendlyGemCarrier && nearestEnemy) {
          // Screen between our gem carrier and the nearest enemy threat!
          gx = friendlyGemCarrier.x + (nearestEnemy.x - friendlyGemCarrier.x) * 0.45;
          gy = friendlyGemCarrier.y + (nearestEnemy.y - friendlyGemCarrier.y) * 0.45;
        } else {
          // Grab closest dropped gem first
          let closestGem: PickupEntity | null = null;
          let gDist = Infinity;
          for (const pk of this.pickups) {
            if (pk.kind !== 'gem') continue;
            const d = Math.hypot(pk.x - bot.x, pk.y - bot.y);
            if (d < gDist) {
              gDist = d;
              closestGem = pk;
            }
          }
          if (closestGem) {
            gx = closestGem.x;
            gy = closestGem.y;
          } else if (nearestEnemy && realNearestDist < 560) {
            // Actively push around walls to get an angle on enemy instead of sitting behind cover!
            const ideal = spec.attackType === 'melee' ? 75 : Math.min(280, spec.range * 0.78);
            const flankAngle = Math.atan2(bot.y - nearestEnemy.y, bot.x - nearestEnemy.x) + (slotNum - 1) * 0.45;
            gx = nearestEnemy.x + Math.cos(flankAngle) * ideal;
            gy = nearestEnemy.y + Math.sin(flankAngle) * ideal;
          } else {
            // Spread across 3 real walkable lanes near mid (Top / Center / Bottom)!
            const laneX = cx + (bot.team === 'blue' ? -TILE_SIZE * 2.1 : TILE_SIZE * 2.1);
            const laneY =
              slotNum === 0
                ? TILE_SIZE * 4.2
                : slotNum === 1
                  ? cy + (bot.team === 'blue' ? -TILE_SIZE * 1.2 : TILE_SIZE * 1.2)
                  : this.worldHeight - TILE_SIZE * 4.2;
            gx = laneX;
            gy = laneY;
          }
        }
      } else if (this.mode === 'brawl_ball' && this.ball) {
        const carrier = this.ball.carrierId
          ? this.fighters.find((x) => x.id === this.ball!.carrierId && x.alive) ?? null
          : null;
        const enemyHasBall = Boolean(carrier && carrier.team !== bot.team);
        const allyHasBall = Boolean(carrier && carrier.team === bot.team && carrier.id !== bot.id);

        if (bot.hasBall) {
          // Dribble toward open corner of enemy goal (avoiding direct wall center)
          const topClear = this.raycastWallDistance(bot.x, bot.y, Math.atan2(cy - 55 - bot.y, enemyGoalX - bot.x), 240);
          const botClear = this.raycastWallDistance(bot.x, bot.y, Math.atan2(cy + 55 - bot.y, enemyGoalX - bot.x), 240);
          gx = enemyGoalX;
          gy = topClear >= botClear ? cy - TILE_SIZE * 0.9 : cy + TILE_SIZE * 0.9;
        } else if (enemyHasBall && carrier) {
          // Real Goal Defense: slot 0 cuts off the exact shooting line between carrier and our goal!
          if (slotNum === 0) {
            gx = ownGoalX + (carrier.x - ownGoalX) * 0.36;
            gy = cy + (carrier.y - cy) * 0.42;
          } else {
            // Press the carrier directly from front-side!
            gx = carrier.x + (ownGoalX - carrier.x) * 0.18;
            gy = carrier.y;
          }
        } else if (allyHasBall && carrier) {
          // Get open ahead in the opposite lane to receive a pass!
          const forwardX = carrier.x + (bot.team === 'blue' ? 210 : -210);
          const openY = carrier.y < cy ? cy + TILE_SIZE * 2.8 : cy - TILE_SIZE * 2.8;
          gx = Math.max(TILE_SIZE * 2.5, Math.min(this.worldWidth - TILE_SIZE * 2.5, forwardX));
          gy = slotNum === 0 ? cy : openY;
        } else if (slotNum === 0) {
          // Sweeper / Goalkeeper holds defensive position between ball and own goal
          gx = ownGoalX + (this.ball.x - ownGoalX) * 0.32;
          gy = cy + (this.ball.y - cy) * 0.42;
        } else {
          // Chase loose ball or support flank
          gx = this.ball.x + (slotNum === 2 ? (bot.team === 'blue' ? 75 : -75) : 0);
          gy = this.ball.y + (slotNum === 2 ? (bot.y < cy ? -70 : 70) : 0);
        }
      } else if (this.mode === 'heist' && enemySafe && ownSafe) {
        const intruders = this.fighters
          .filter((o) => o.alive && this.isEnemy(bot, o) && Math.hypot(o.x - ownSafe.x, o.y - ownSafe.y) < 380)
          .sort((a, b) => Math.hypot(a.x - ownSafe.x, a.y - ownSafe.y) - Math.hypot(b.x - ownSafe.x, b.y - ownSafe.y));
        const closestIntruder = intruders[0] ?? null;
        const nearOwnSafe = Math.hypot(bot.x - ownSafe.x, bot.y - ownSafe.y) < 420;

        if ((slotNum === 0 || nearOwnSafe) && closestIntruder) {
          // Defend own safe actively against intruders!
          gx = closestIntruder.x;
          gy = closestIntruder.y;
        } else if (slotNum === 0 && intruders.length === 0) {
          // Defender holds mid-safe lane and pushes forward slightly when safe
          gx = ownSafe.x + (bot.team === 'blue' ? 230 : -230);
          gy = ownSafe.y + Math.sin(this.elapsedSec * 0.7) * 115;
        } else {
          // Raiders push Top / Bottom lanes toward Enemy Safe!
          const flankY =
            slotNum === 1
              ? Math.max(TILE_SIZE * 2.6, cy - 210)
              : Math.min(this.worldHeight - TILE_SIZE * 2.6, cy + 210);
          const distToSafe = Math.hypot(enemySafe.x - bot.x, enemySafe.y - bot.y);
          if (distToSafe > spec.range * 0.85) {
            gx = enemySafe.x + (bot.team === 'blue' ? -spec.range * 0.65 : spec.range * 0.65);
            gy = distToSafe > 400 ? flankY : enemySafe.y + (slotNum === 1 ? -70 : 70);
          } else {
            gx = enemySafe.x + (bot.team === 'blue' ? -135 : 135);
            gy = enemySafe.y + (slotNum === 1 ? -75 : 75);
          }
        }
      } else if (this.mode === 'knockout') {
        const safeMin = this.gasMargin + TILE_SIZE * 2.6;
        const inDangerGas =
          (this.gasMargin > 4 || this.knockoutRoundElapsed > 26) &&
          (bot.x < safeMin || bot.x > this.worldWidth - safeMin || bot.y < safeMin || bot.y > this.worldHeight - safeMin);
        if (inDangerGas) {
          gx = cx + (slotNum - 1) * 68;
          gy = cy + (bot.team === 'blue' ? -36 : 36);
        } else if (nearestEnemy) {
          const a = Math.atan2(bot.y - nearestEnemy.y, bot.x - nearestEnemy.x) + (slotNum - 1) * 0.38;
          const ideal = spec.attackType === 'melee' ? 80 : spec.range * 0.78;
          gx = nearestEnemy.x + Math.cos(a) * ideal;
          gy = nearestEnemy.y + Math.sin(a) * ideal;
        } else {
          gx = cx + (bot.team === 'blue' ? -TILE_SIZE * 2.0 : TILE_SIZE * 2.0);
          gy = slotNum === 0 ? TILE_SIZE * 3.6 : slotNum === 1 ? cy : this.worldHeight - TILE_SIZE * 3.6;
        }
      } else {
        // Showdown AI: Strict gas safety + opportunistic pressure + smart crate farming!
        const safeMin = this.gasMargin + TILE_SIZE * 2.8;
        const inDangerGas =
          bot.x < safeMin ||
          bot.x > this.worldWidth - safeMin ||
          bot.y < safeMin ||
          bot.y > this.worldHeight - safeMin;

        const safeCube = this.pickups.find(
          (p) =>
            p.kind === 'power_cube' &&
            Math.hypot(p.x - bot.x, p.y - bot.y) < 360 &&
            p.x > safeMin &&
            p.x < this.worldWidth - safeMin &&
            p.y > safeMin &&
            p.y < this.worldHeight - safeMin,
        );

        if (inDangerGas) {
          gx = cx + ((slotNum - 1) * 80);
          gy = cy + ((bot.aiSlotIndex % 3) - 1) * 80;
        } else if (safeCube && (!nearestEnemy || realNearestDist > 210)) {
          gx = safeCube.x;
          gy = safeCube.y;
        } else if (bot.hp < bot.maxHp * 0.36 && nearestEnemy) {
          // Retreat away from enemy BUT clamped safely inside poison ring!
          const away = Math.atan2(bot.y - nearestEnemy.y, bot.x - nearestEnemy.x);
          const safeRetreat = clampToSafeZone(bot.x + Math.cos(away) * 240, bot.y + Math.sin(away) * 240);
          gx = safeRetreat.x;
          gy = safeRetreat.y;
        } else if (nearestEnemy && (realNearestDist < 320 || nearestEnemy.hp < nearestEnemy.maxHp * 0.45)) {
          // Opportunistic duel / chase low-HP fighter — never ignore a close enemy for a crate!
          const a = Math.atan2(bot.y - nearestEnemy.y, bot.x - nearestEnemy.x);
          const ideal = spec.attackType === 'melee' ? 72 : spec.range * 0.72;
          gx = nearestEnemy.x + Math.cos(a) * ideal;
          gy = nearestEnemy.y + Math.sin(a) * ideal;
        } else if (this.crates.length > 0) {
          let nearCr: CrateEntity | null = null;
          let bestCD = Infinity;
          for (const c of this.crates) {
            if (c.x < safeMin || c.x > this.worldWidth - safeMin || c.y < safeMin || c.y > this.worldHeight - safeMin) continue;
            const d = Math.hypot(c.x - bot.x, c.y - bot.y);
            if (d < bestCD) {
              bestCD = d;
              nearCr = c;
            }
          }
          if (nearCr) {
            gx = nearCr.x;
            gy = nearCr.y;
          } else {
            gx = cx + Math.cos(this.elapsedSec * 0.45 + bot.aiSlotIndex * 1.3) * 210;
            gy = cy + Math.sin(this.elapsedSec * 0.45 + bot.aiSlotIndex * 1.3) * 210;
          }
        } else if (nearestEnemy) {
          const a = Math.atan2(bot.y - nearestEnemy.y, bot.x - nearestEnemy.x);
          const ideal = spec.attackType === 'melee' ? 75 : spec.range * 0.74;
          gx = nearestEnemy.x + Math.cos(a) * ideal;
          gy = nearestEnemy.y + Math.sin(a) * ideal;
        } else {
          gx = cx + Math.cos(this.elapsedSec * 0.45 + bot.aiSlotIndex * 1.3) * 220;
          gy = cy + Math.sin(this.elapsedSec * 0.45 + bot.aiSlotIndex * 1.3) * 220;
        }
      }

      const finalGoal =
        this.mode === 'showdown' || (this.mode === 'knockout' && this.gasMargin > 4)
          ? clampToSafeZone(gx, gy)
          : this.snapToWalkable(gx, gy);
      bot.aiTargetX = finalGoal.x;
      bot.aiTargetY = finalGoal.y;
      bot.aiPath = this.findGridPath(bot.x, bot.y, finalGoal.x, finalGoal.y);
    }

    // 3. Follow BFS Waypoints cleanly!
    while (bot.aiPath.length > 0 && Math.hypot(bot.aiPath[0].x - bot.x, bot.aiPath[0].y - bot.y) < 26) {
      bot.aiPath.shift();
    }

    let mx = 0;
    let my = 0;
    if (bot.aiPath.length > 0) {
      const wp = bot.aiPath[0];
      const dx = wp.x - bot.x;
      const dy = wp.y - bot.y;
      const d = Math.hypot(dx, dy);
      if (d > 6) {
        mx = dx / d;
        my = dy / d;
      }
    } else if (losEnemy && losDist < spec.range * 0.78 && !bot.hasBall && spec.attackType !== 'melee') {
      const a = Math.atan2(losEnemy.y - bot.y, losEnemy.x - bot.x) + bot.aiStrafeDir * (Math.PI / 2);
      mx = Math.cos(a) * 0.78;
      my = Math.sin(a) * 0.78;
      if (Math.random() < 0.018) bot.aiStrafeDir *= -1;
    }

    // 3b. Projectile Strafe-Dodge! (Scaled by difficulty, never dodges into poison gas!)
    if (diff.dodgeWeight > 0 && !bot.hasBall) {
      for (const proj of this.projectiles) {
        if (proj.kind === 'lob' || proj.ownerId === bot.id) continue;
        if (this.mode !== 'showdown' && proj.team === bot.team) continue;
        const dx = bot.x - proj.x;
        const dy = bot.y - proj.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 160 || dist < 12) continue;
        const pSpd = Math.hypot(proj.vx, proj.vy);
        if (pSpd < 10) continue;
        const dot = (dx * proj.vx + dy * proj.vy) / (dist * pSpd);
        if (dot > 0.76) {
          const side = dx * proj.vy - dy * proj.vx >= 0 ? 1 : -1;
          const perpX = (-proj.vy / pSpd) * side;
          const perpY = (proj.vx / pSpd) * side;
          const nextX = bot.x + perpX * 45;
          const nextY = bot.y + perpY * 45;
          const safeGas =
            this.gasMargin <= 4 ||
            (nextX > this.gasMargin + 20 &&
              nextX < this.worldWidth - this.gasMargin - 20 &&
              nextY > this.gasMargin + 20 &&
              nextY < this.worldHeight - this.gasMargin - 20);
          if (safeGas) {
            const w = diff.dodgeWeight;
            mx = mx * (1 - w) + perpX * w;
            my = my * (1 - w) + perpY * w;
          }
          break;
        }
      }
    }

    // 4. Lead Shot Aiming, Burst Fire, Smart Brawl Ball Pass/Shot, Gadget & Hypercharge!
    let aimAngle = Math.atan2(my || 0.001, mx || 1);
    let aimDist = 200;
    let fire = false;
    let superFire = false;
    let gadget = false;
    let hyperFire = false;

    const nearbyEnemyCount = this.fighters.filter(
      (o) => o.alive && this.isEnemy(bot, o) && Math.hypot(o.x - bot.x, o.y - bot.y) < spec.range * 1.15,
    ).length;

    // Smart Hypercharge activation!
    if (
      bot.hyperCharge >= 100 &&
      bot.hyperTimer <= 0 &&
      (nearbyEnemyCount >= 1 || (enemySafe && Math.hypot(enemySafe.x - bot.x, enemySafe.y - bot.y) < spec.range * 1.1))
    ) {
      hyperFire = true;
    }

    // Smart Contextual Gadget usage!
    if (bot.gadgetsLeft > 0 && bot.gadgetCooldown <= 0 && !bot.hasBall && Math.random() < diff.gadgetChance * dt * 2.5) {
      const wantGadget =
        (bot.brawlerId === 'titan' && bot.hp < bot.maxHp * 0.58 && nearbyEnemyCount > 0) ||
        (bot.brawlerId === 'melody' && bot.hp < bot.maxHp * 0.62) ||
        (bot.brawlerId === 'roxy' && losEnemy && losDist > 120 && losDist < 260) ||
        (bot.brawlerId === 'revolt' && losEnemy && bot.ammo < 1.15) ||
        (bot.brawlerId === 'snipa' && nearestEnemy && realNearestDist < 190) ||
        (bot.brawlerId === 'spark' && nearestEnemy && realNearestDist < 220) ||
        (bot.brawlerId === 'boomer' && nearestEnemy && realNearestDist < 220) ||
        (bot.brawlerId === 'phantom' && this.fighters.some((o) => o.alive && this.isEnemy(bot, o) && o.poisonTimer > 0.3));
      if (wantGadget) {
        gadget = true;
        if (losEnemy) aimAngle = Math.atan2(losEnemy.y - bot.y, losEnemy.x - bot.x);
      }
    }

    if (bot.hasBall) {
      const goalX = bot.team === 'blue' ? this.worldWidth - TILE_SIZE : TILE_SIZE;
      // Pick the clearest of 3 goal target heights (top post / center / bottom post)
      const candidates = [cy - 52, cy, cy + 52];
      let bestGoalY = cy;
      let bestClear = -1;
      for (const gyTarget of candidates) {
        const ga = Math.atan2(gyTarget - bot.y, goalX - bot.x);
        const gDist = Math.hypot(goalX - bot.x, gyTarget - bot.y);
        const clear = this.raycastWallDistance(bot.x, bot.y, ga, gDist);
        if (clear > bestClear) {
          bestClear = clear;
          bestGoalY = gyTarget;
        }
      }
      const distGoal = Math.hypot(goalX - bot.x, bestGoalY - bot.y);
      const goalAngle = Math.atan2(bestGoalY - bot.y, goalX - bot.x);
      const wallBlocksShot = bestClear < distGoal - 28;
      const enemyAhead = this.fighters.some(
        (o) =>
          o.alive &&
          this.isEnemy(bot, o) &&
          Math.hypot(o.x - bot.x, o.y - bot.y) < 165 &&
          Math.cos(Math.atan2(o.y - bot.y, o.x - bot.x) - goalAngle) > 0.45,
      );

      if (distGoal < 360 && !wallBlocksShot && !enemyAhead) {
        // Clear shooting lane to goal -> shoot!
        aimAngle = goalAngle;
        if (bot.superCharge >= 100) superFire = true;
        else fire = true;
      } else if (distGoal < 380 && wallBlocksShot && bot.superCharge >= 100) {
        // Wall blocks goal but Super Kick can shatter it!
        aimAngle = goalAngle;
        superFire = true;
      } else if (enemyAhead || bot.hp < bot.maxHp * 0.45) {
        // Real Pass Logic: look for an open forward teammate with a clear passing lane!
        const openAlly = this.fighters.find((a) => {
          if (!a.alive || a.id === bot.id || a.team !== bot.team || a.jumpZ > 15) return false;
          const pDist = Math.hypot(a.x - bot.x, a.y - bot.y);
          if (pDist < 110 || pDist > 380) return false;
          const allyCloserToGoal =
            bot.team === 'blue' ? a.x > bot.x - 40 : a.x < bot.x + 40;
          if (!allyCloserToGoal) return false;
          const pAng = Math.atan2(a.y - bot.y, a.x - bot.x);
          return this.raycastWallDistance(bot.x, bot.y, pAng, pDist) >= pDist - 22;
        });
        if (openAlly && bot.ammo >= 0.8) {
          aimAngle = Math.atan2(openAlly.y + openAlly.vy * 0.25 - bot.y, openAlly.x + openAlly.vx * 0.25 - bot.x);
          fire = true;
        }
      }
    } else if (losEnemy && losDist <= spec.range * 1.02 && bot.aiSightSec >= diff.reactionSec && bot.aiFireCooldown <= 0) {
      // Predictive Lead Shot!
      const projSpd = ATTACK_PROJ_SPEED[spec.attackType] ?? 700;
      const leadTime = Math.min(0.55, losDist / projSpd) * diff.leadFactor;
      const predX = losEnemy.x + losEnemy.vx * leadTime;
      const predY = losEnemy.y + losEnemy.vy * leadTime;
      const jitter = (Math.random() - 0.5) * 2 * diff.aimJitter;
      aimAngle = Math.atan2(predY - bot.y, predX - bot.x) + jitter;
      aimDist = Math.hypot(predX - bot.x, predY - bot.y);

      if (bot.superCharge >= 100 && Math.random() < diff.superChance) {
        superFire = true;
        bot.aiBurstLeft = 0;
        bot.aiFireCooldown = diff.fireCooldownMin;
      } else if (bot.ammo >= 1.0) {
        fire = true;
        if (bot.aiBurstLeft <= 0) {
          const wantBurst = bot.ammo >= 1.9 || losEnemy.hp < losEnemy.maxHp * 0.5;
          bot.aiBurstLeft = wantBurst ? Math.max(0, diff.burstShots - 1) : 0;
        } else {
          bot.aiBurstLeft -= 1;
        }
        bot.aiFireCooldown =
          bot.aiBurstLeft > 0 && bot.ammo >= 1.0
            ? diff.burstGap
            : diff.fireCooldownMin + Math.random() * diff.fireCooldownVar;
      }
    } else if (this.mode === 'heist' && enemySafe && bot.aiFireCooldown <= 0) {
      const sDist = Math.hypot(enemySafe.x - bot.x, enemySafe.y - bot.y);
      const sAng = Math.atan2(enemySafe.y - bot.y, enemySafe.x - bot.x);
      const clearSafe = spec.attackType === 'lob' || this.raycastWallDistance(bot.x, bot.y, sAng, sDist) >= sDist - 36;
      if (sDist <= spec.range * 1.0 && clearSafe) {
        aimAngle = sAng;
        aimDist = sDist;
        if (bot.superCharge >= 100 && Math.random() < diff.superChance) superFire = true;
        else if (bot.ammo >= 1.0) fire = true;
        bot.aiFireCooldown = diff.burstGap;
      }
    } else if (this.mode === 'showdown' && bot.aiFireCooldown <= 0 && (!nearestEnemy || realNearestDist > 260)) {
      const cr = this.crates.find((c) => Math.hypot(c.x - bot.x, c.y - bot.y) < spec.range * 0.85);
      if (cr && bot.ammo >= 1.15) {
        aimAngle = Math.atan2(cr.y - bot.y, cr.x - bot.x);
        aimDist = Math.hypot(cr.x - bot.x, cr.y - bot.y);
        fire = true;
        bot.aiFireCooldown = 0.48;
      }
    }

    return {
      moveX: mx,
      moveY: my,
      aimAngle,
      aimDist,
      fire,
      autoFire: false,
      superFire,
      autoSuper: false,
      gadget,
      autoGadget: false,
      hyperFire,
    };
  }

  private resolveTileCollision(f: FighterEntity): void {
    f.x = Math.max(TILE_SIZE + f.radius, Math.min(this.worldWidth - TILE_SIZE - f.radius, f.x));
    f.y = Math.max(TILE_SIZE + f.radius, Math.min(this.worldHeight - TILE_SIZE - f.radius, f.y));

    const tc = Math.floor(f.x / TILE_SIZE);
    const tr = Math.floor(f.y / TILE_SIZE);
    for (let r = tr - 1; r <= tr + 1; r++) {
      for (let c = tc - 1; c <= tc + 1; c++) {
        const k = this.getTile(c, r);
        if (k !== 'wall' && k !== 'steel' && k !== 'water') continue;
        const minX = c * TILE_SIZE;
        const maxX = minX + TILE_SIZE;
        const minY = r * TILE_SIZE;
        const maxY = minY + TILE_SIZE;
        const cx = Math.max(minX, Math.min(maxX, f.x));
        const cy = Math.max(minY, Math.min(maxY, f.y));
        const dx = f.x - cx;
        const dy = f.y - cy;
        const dSq = dx * dx + dy * dy;
        if (dSq < f.radius * f.radius) {
          const d = Math.sqrt(dSq);
          if (d > 0.001) {
            const push = f.radius - d;
            f.x += (dx / d) * push;
            f.y += (dy / d) * push;
          } else {
            f.x += f.radius;
          }
        }
      }
    }
  }

  private spawnMuzzleFlash(f: FighterEntity, angle: number, color: string, scale = 1): void {
    this.particles.push({
      x: f.x + Math.cos(angle) * 26,
      y: f.y + Math.sin(angle) * 26 - 6,
      vx: Math.cos(angle) * 35,
      vy: Math.sin(angle) * 35,
      size: 16 * scale,
      color,
      alpha: 1,
      ttl: 0.11,
      maxTtl: 0.11,
      shape: 'muzzle',
      rot: angle,
    });
  }

  private spawnMusicNotes(x: number, y: number, angle: number, color: string, count: number): void {
    const glyphs = ['♪', '♫'];
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.1;
      const spd = 95 + Math.random() * 145;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 18,
        y: y + (Math.random() - 0.5) * 18,
        vx: Math.cos(angle + spread) * spd,
        vy: Math.sin(angle + spread) * spd - 30,
        size: 15 + Math.random() * 7,
        color,
        alpha: 1,
        ttl: 0.62 + Math.random() * 0.28,
        maxTtl: 0.9,
        shape: 'note',
        text: glyphs[i % glyphs.length],
        rot: (Math.random() - 0.5) * 0.4,
        vrot: (Math.random() - 0.5) * 2.5,
      });
    }
  }

  private spawnWallRubble(wx: number, wy: number, isBush: boolean): void {
    if (!isBush) {
      brawlAudio.playWallBreak();
      this.pushNetEvent({ kind: 'wall_break', x: wx, y: wy });
    }
    const colors = isBush
      ? ['#22c55e', '#4ade80', '#15803d']
      : this.map.theme === 'mine'
        ? ['#a855f7', '#6d28d9', '#d8b4fe']
        : ['#f59e0b', '#b45309', '#fde68a'];
    for (let i = 0; i < 11; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 85 + Math.random() * 195;
      this.particles.push({
        x: wx + (Math.random() - 0.5) * 18,
        y: wy + (Math.random() - 0.5) * 18,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 45,
        size: 6 + Math.random() * 6,
        color: colors[i % colors.length],
        alpha: 1,
        ttl: 0.48 + Math.random() * 0.26,
        maxTtl: 0.74,
        shape: 'brick',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 16,
      });
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number, withRing = false): void {
    if (withRing) {
      this.particles.push({ x, y, vx: 0, vy: 0, size: 18, color, alpha: 0.9, ttl: 0.28, maxTtl: 0.28, ring: true });
    }
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 4 + Math.random() * 5,
        color,
        alpha: 1,
        ttl: 0.28 + Math.random() * 0.24,
        maxTtl: 0.52,
      });
    }
    if (this.particles.length > 340) this.particles.splice(0, this.particles.length - 340);
  }

  private spawnText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.floatingTexts.push({ x, y, text, color, scale, ttl: 0.75, maxTtl: 0.75 });
    if (this.floatingTexts.length > 40) this.floatingTexts.shift();
  }

  private stepFx(dt: number): void {
    for (let i = this.koEffects.length - 1; i >= 0; i--) {
      const ko = this.koEffects[i];
      ko.ttl -= dt;
      ko.x += ko.vx * dt;
      ko.y += ko.vy * dt;
      ko.vx *= Math.pow(0.08, dt);
      ko.vy *= Math.pow(0.08, dt);
      if (ko.ttl <= 0) this.koEffects.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.ttl -= dt;
      if (p.ring) {
        p.size += dt * 310;
      } else if (p.shape === 'crater' || p.shape === 'muzzle') {
        // Stationary ground decal or quick flash
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.shape === 'brick' || p.shape === 'confetti' || p.shape === 'coin') {
          p.vy += 210 * dt;
          p.vx *= 0.95;
          p.rot = (p.rot ?? 0) + (p.vrot ?? 0) * dt;
        } else if (p.shape === 'leaf') {
          p.vy += 65 * dt;
          p.vx *= 0.93;
          p.rot = (p.rot ?? 0) + (p.vrot ?? 0) * dt;
        } else if (p.shape === 'flame') {
          p.vy -= 30 * dt;
          p.size = Math.max(1, p.size - dt * 8);
          p.vx *= 0.94;
        } else if (p.shape === 'smoke') {
          p.size += dt * 10;
          p.vx *= 0.92;
          p.vy *= 0.92;
        } else {
          p.vx *= 0.9;
          p.vy *= 0.9;
          if (p.vrot) p.rot = (p.rot ?? 0) + p.vrot * dt;
        }
      }
      p.alpha = p.shape === 'crater' ? Math.min(0.48, (p.ttl / p.maxTtl) * 0.65) : Math.max(0, p.ttl / p.maxTtl);
      if (p.ttl <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.decals.length - 1; i >= 0; i--) {
      this.decals[i].ttl -= dt;
      if (this.decals[i].ttl <= 0) this.decals.splice(i, 1);
    }
    for (const sf of this.safes) {
      if (sf.hitFlash > 0) sf.hitFlash = Math.max(0, sf.hitFlash - dt);
    }
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i].ttl -= dt;
      if (this.lightningArcs[i].ttl <= 0) this.lightningArcs.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.ttl -= dt;
      t.y -= dt * 42;
      if (t.ttl <= 0) this.floatingTexts.splice(i, 1);
    }
    for (const c of this.crates) {
      if (c.hitFlash > 0) c.hitFlash -= dt;
    }
  }

  public serializeSnapshot() {
    const netEvents = this.pendingNetEvents.length > 0 ? this.pendingNetEvents.splice(0) : [];
    return {
      elapsedSec: this.elapsedSec,
      matchTimerSec: this.matchTimerSec,
      gasMargin: this.gasMargin,
      aliveCount: this.aliveCount,
      blueGems: this.blueGems,
      redGems: this.redGems,
      countdownTeam: this.countdownTeam,
      countdownSec: this.countdownSec,
      blueGoals: this.blueGoals,
      redGoals: this.redGoals,
      overtimeActive: this.overtimeActive,
      knockoutRoundsBlue: this.knockoutRoundsBlue,
      knockoutRoundsRed: this.knockoutRoundsRed,
      knockoutRoundNum: this.knockoutRoundNum,
      knockoutRoundElapsed: this.knockoutRoundElapsed,
      safes: this.safes,
      finished: this.finished,
      result: this.result,
      banner: this.banner,
      killFeed: this.killFeed,
      brokenTiles: Array.from(this.brokenTileSet),
      netEvents,
      fighters: this.fighters.map((f) => ({
        id: f.id,
        name: f.name,
        brawlerId: f.brawlerId,
        team: f.team,
        powerLevel: f.powerLevel,
        x: Math.round(f.x),
        y: Math.round(f.y),
        vx: Math.round(f.vx),
        vy: Math.round(f.vy),
        facing: Number(f.facing.toFixed(2)),
        hp: Math.round(f.hp),
        displayHp: Math.round(f.displayHp),
        maxHp: f.maxHp,
        ammo: Number(f.ammo.toFixed(2)),
        superCharge: Math.round(f.superCharge),
        hyperCharge: Math.round(f.hyperCharge),
        hyperTimer: Number(f.hyperTimer.toFixed(2)),
        hasStarPower: f.hasStarPower,
        respawnBeamTimer: Number(f.respawnBeamTimer.toFixed(2)),
        gadgetsLeft: f.gadgetsLeft,
        alive: f.alive,
        jumpZ: Math.round(f.jumpZ),
        jumpKind: f.jumpKind,
        powerCubes: f.powerCubes,
        gems: f.gems,
        hasBall: f.hasBall,
        inBush: f.inBush,
        revealedTimer: f.revealedTimer,
        hitFlashTimer: f.hitFlashTimer,
        hitTilt: Number(f.hitTilt.toFixed(2)),
        shieldTimer: f.shieldTimer,
        slowTimer: Number(f.slowTimer.toFixed(2)),
        poisonTimer: f.poisonTimer,
        burnTimer: Number(f.burnTimer.toFixed(2)),
        walkCycle: Number(f.walkCycle.toFixed(2)),
        recoilKick: Number(f.recoilKick.toFixed(2)),
        superCastTimer: Number(f.superCastTimer.toFixed(2)),
        activePin: f.activePin,
        pinTimer: Number(f.pinTimer.toFixed(2)),
      })),
      projectiles: this.projectiles.map((p) => ({
        id: p.id,
        kind: p.kind,
        x: Math.round(p.x),
        y: Math.round(p.y),
        targetX: p.targetX ? Math.round(p.targetX) : undefined,
        targetY: p.targetY ? Math.round(p.targetY) : undefined,
        radius: p.radius,
        color: p.color,
        isSuper: p.isSuper,
        flightTime: p.flightTime,
        flightDuration: p.flightDuration,
        explosionRadius: p.explosionRadius,
      })),
      turrets: this.turrets,
      crates: this.crates,
      pickups: this.pickups,
      zones: this.zones,
      ball: this.ball,
    };
  }

  // Client-side interpolation targets (smooth 60 FPS motion on 30 Hz network snapshots!)
  private netTargets = new Map<string, { x: number; y: number; facing: number; jumpZ: number }>();

  public interpolateClientState(dt: number): void {
    const k = Math.min(1, 1 - Math.exp(-18 * dt));
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 28);
    for (const f of this.fighters) {
      f.idlePhase += dt * 3.6;
      const tgt = this.netTargets.get(f.id);
      if (!tgt) continue;
      const dist = Math.hypot(tgt.x - f.x, tgt.y - f.y);
      if (dist > 220) {
        f.x = tgt.x;
        f.y = tgt.y;
      } else {
        f.x += (tgt.x - f.x) * k;
        f.y += (tgt.y - f.y) * k;
      }
      f.jumpZ += (tgt.jumpZ - f.jumpZ) * k;
      f.facing = tgt.facing;
    }
    this.stepFx(dt);
  }

  public applyNetworkSnapshot(snap: ReturnType<SunBrawlSimulation['serializeSnapshot']>): void {
    this.elapsedSec = snap.elapsedSec;
    this.matchTimerSec = snap.matchTimerSec;
    this.gasMargin = snap.gasMargin;
    this.aliveCount = snap.aliveCount;
    this.blueGems = snap.blueGems;
    this.redGems = snap.redGems;
    this.countdownTeam = snap.countdownTeam;
    this.countdownSec = snap.countdownSec;
    this.blueGoals = snap.blueGoals;
    this.redGoals = snap.redGoals;
    this.overtimeActive = Boolean(snap.overtimeActive);
    this.knockoutRoundsBlue = snap.knockoutRoundsBlue ?? 0;
    this.knockoutRoundsRed = snap.knockoutRoundsRed ?? 0;
    this.knockoutRoundNum = snap.knockoutRoundNum ?? 1;
    this.knockoutRoundElapsed = snap.knockoutRoundElapsed ?? 0;
    if (Array.isArray(snap.safes)) this.safes = snap.safes;
    this.finished = snap.finished;
    if (snap.result) this.result = snap.result;
    this.banner = snap.banner;
    if (Array.isArray(snap.killFeed)) this.killFeed = snap.killFeed;

    // Compact broken tile sync instead of 784-element full map!
    if (Array.isArray(snap.brokenTiles)) {
      for (const idx of snap.brokenTiles) {
        if (idx >= 0 && idx < this.map.tiles.length && this.map.tiles[idx] !== 'floor') {
          this.map.tiles[idx] = 'floor';
        }
        this.brokenTileSet.add(idx);
      }
    }

    for (const sf of snap.fighters) {
      const f = this.fighters.find((x) => x.id === sf.id);
      if (!f) continue;
      const hadTarget = this.netTargets.has(f.id);
      this.netTargets.set(f.id, { x: sf.x, y: sf.y, facing: sf.facing, jumpZ: sf.jumpZ });
      if (!hadTarget || Math.hypot(sf.x - f.x, sf.y - f.y) > 220) {
        f.x = sf.x;
        f.y = sf.y;
        f.jumpZ = sf.jumpZ;
      }
      f.vx = sf.vx ?? 0;
      f.vy = sf.vy ?? 0;
      f.facing = sf.facing;
      f.hp = sf.hp;
      f.displayHp = sf.displayHp ?? sf.hp;
      f.maxHp = sf.maxHp;
      f.ammo = sf.ammo;
      f.superCharge = sf.superCharge;
      f.hyperCharge = sf.hyperCharge ?? 0;
      f.hyperTimer = sf.hyperTimer ?? 0;
      f.hasStarPower = sf.hasStarPower ?? false;
      f.respawnBeamTimer = sf.respawnBeamTimer ?? 0;
      f.gadgetsLeft = sf.gadgetsLeft;
      f.alive = sf.alive;
      f.jumpZ = sf.jumpZ;
      f.jumpKind = sf.jumpKind ?? 'none';
      f.powerCubes = sf.powerCubes;
      f.gems = sf.gems;
      f.hasBall = sf.hasBall;
      f.inBush = sf.inBush;
      f.revealedTimer = sf.revealedTimer;
      f.hitFlashTimer = sf.hitFlashTimer;
      f.hitTilt = sf.hitTilt ?? 0;
      f.shieldTimer = sf.shieldTimer;
      f.slowTimer = sf.slowTimer ?? 0;
      f.poisonTimer = sf.poisonTimer;
      f.burnTimer = sf.burnTimer ?? 0;
      f.walkCycle = sf.walkCycle;
      f.recoilKick = sf.recoilKick ?? 0;
      f.superCastTimer = sf.superCastTimer ?? 0;
      f.activePin = sf.activePin ?? null;
      f.pinTimer = sf.pinTimer ?? 0;
    }

    // Replay host audio/VFX netEvents on guest clients!
    if (Array.isArray(snap.netEvents) && snap.netEvents.length > 0) {
      const local = this.getLocalFighter();
      for (const ev of snap.netEvents) {
        const nearLocal =
          !local ||
          !('x' in ev) ||
          Math.hypot(ev.x - local.x, ev.y - local.y) < 560;
        if (ev.kind === 'attack') {
          if (nearLocal) brawlAudio.playAttack(ev.attackType);
        } else if (ev.kind === 'hit') {
          this.spawnText(ev.x, ev.y - 34, ev.crit ? `KRİTİK -${ev.dmg}!` : `-${ev.dmg}`, ev.crit ? '#fde047' : '#ffffff', ev.crit ? 1.25 : 1.0);
          this.spawnBurst(ev.x, ev.y, ev.crit ? '#facc15' : '#fb7185', ev.heavy ? 10 : 5, Boolean(ev.crit));
          if (nearLocal) brawlAudio.playHit(Boolean(ev.heavy));
        } else if (ev.kind === 'explosion') {
          this.spawnBurst(ev.x, ev.y, ev.color, 20, true);
          this.addDecal(ev.big ? 'crater' : 'scorch', ev.x, ev.y, Math.min(80, ev.radius * 0.78), 10);
          if (nearLocal) {
            brawlAudio.playExplosion(Boolean(ev.big));
            this.screenShake = Math.max(this.screenShake, ev.big ? 9 : 4);
          }
        } else if (ev.kind === 'wall_break') {
          this.spawnWallRubble(ev.x, ev.y, false);
        } else if (ev.kind === 'kill') {
          this.koEffects.push({
            x: ev.x,
            y: ev.y,
            vx: 0,
            vy: -40,
            brawlerId: 'roxy',
            facing: 0,
            color: ev.color,
            ttl: 0.45,
            maxTtl: 0.45,
          });
          this.spawnBurst(ev.x, ev.y, ev.color, 26, true);
          this.addDecal('scorch', ev.x, ev.y, 40, 8);
          if (nearLocal) brawlAudio.playElimination();
        } else if (ev.kind === 'super') {
          this.spawnBurst(ev.x, ev.y, ev.color, 18, true);
          if (nearLocal) brawlAudio.playSuper();
        } else if (ev.kind === 'hyper') {
          this.spawnBurst(ev.x, ev.y, '#d946ef', 24, true);
          if (nearLocal) brawlAudio.playHypercharge();
        } else if (ev.kind === 'gadget') {
          this.spawnBurst(ev.x, ev.y, ev.color, 12, true);
          if (nearLocal) brawlAudio.playGadget();
        } else if (ev.kind === 'goal') {
          this.spawnBurst(ev.x, ev.y, '#fde047', 30, true);
          brawlAudio.playGoal();
          this.screenShake = 12;
        } else if (ev.kind === 'pickup') {
          if (nearLocal) brawlAudio.playPickup(ev.isGem);
        } else if (ev.kind === 'overtime') {
          brawlAudio.playOvertime();
          this.screenShake = 14;
        } else if (ev.kind === 'gong') {
          brawlAudio.playRoundGong();
        }
      }
    }

    this.projectiles = snap.projectiles as ProjectileEntity[];
    this.turrets = snap.turrets;
    this.crates = snap.crates;
    this.pickups = snap.pickups;
    this.zones = snap.zones;
    this.ball = snap.ball;
  }
}
