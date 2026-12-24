import { DUST2, getBombsiteAt } from './dust2Data.ts';
import { getEyeHeight, hasLineOfSight } from './physics.ts';
import type {
  BotDifficulty,
  GrenadeId,
  StrikeGameState,
  StrikePlayer,
  StrikePlayerInput,
  Vec3,
  WeaponId,
} from './types';
import { WEAPONS } from './weapons.ts';

const DIFF_CONFIG: Record<
  BotDifficulty,
  {
    reactionSec: number;
    aimJitter: number;
    turnSpeed: number;
    headBias: number;
    burstSec: number;
    pauseSec: number;
    sightRange: number;
    utilChance: number;
  }
> = {
  easy: {
    reactionSec: 0.44,
    aimJitter: 0.085,
    turnSpeed: 0.16,
    headBias: 0.25,
    burstSec: 0.34,
    pauseSec: 0.42,
    sightRange: 36,
    utilChance: 0.35,
  },
  medium: {
    reactionSec: 0.24,
    aimJitter: 0.038,
    turnSpeed: 0.26,
    headBias: 0.58,
    burstSec: 0.40,
    pauseSec: 0.30,
    sightRange: 52,
    utilChance: 0.65,
  },
  hard: {
    reactionSec: 0.12,
    aimJitter: 0.016,
    turnSpeed: 0.40,
    headBias: 0.85,
    burstSec: 0.42,
    pauseSec: 0.22,
    sightRange: 68,
    utilChance: 0.92,
  },
};

/** Authentic CS2 Dust II hold positions with head-height primary & secondary watch lanes */
const HOLD_WATCH_TARGETS: Record<number, ReadonlyArray<[number, number, number]>> = {
  // A-Site / Goose -> watch A-Long Ramp & Catwalk exit
  30: [[30, 3.4, -18], [13, 4.3, -22]],
  32: [[29, 3.6, -21], [15, 4.3, -24]],
  36: [[28, 3.8, -22], [17, 4.3, -27]],
  // A-Long Car / Corner -> watch Long Doors exit
  22: [[31, 3.8, 5], [30, 3.1, -3]],
  23: [[31, 3.6, 2], [20, 2.5, -20]],
  // Catwalk -> watch Cat stairs & Mid
  12: [[11.5, 3.5, 9], [-1, 2.2, 6]],
  19: [[11.5, 4.2, -6], [26, 4.3, -30]],
  // CT Mid -> watch Mid Double Doors crack!
  21: [[-0.3, 1.4, -14], [-11, 1.7, -18]],
  // B-Site Back Plat / Bigbox -> watch Upper B Tunnel exit & B Doors
  25: [[-29, 2.9, -14], [-13, 2.3, -19]],
  33: [[-29, 2.8, -14], [-19, 2.3, -20]],
  34: [[-29, 2.9, -14], [-13, 2.3, -19]],
  26: [[-29, 2.8, -14], [-12, 2.2, -18.5]],
  // Mid Doors / Lower Mid -> watch Suicide & Catwalk
  14: [[-1, 2.6, 8], [11, 4.1, -2]],
  8: [[-1, 3.2, 16], [-14, 2.4, -3]],
};

/** Key Dust II utility choke targets: throw smoke/flash/HE here during executes or holds */
const UTILITY_TARGETS = {
  midDoors: { x: -0.3, y: 1.0, z: -15.0 },
  aLongCross: { x: 26.0, y: 2.2, z: -21.0 },
  aSite: { x: 26.0, y: 3.5, z: -31.0 },
  bTunnelExit: { x: -29.0, y: 2.0, z: -15.0 },
  bSite: { x: -27.5, y: 1.8, z: -28.0 },
};

interface BotBrain {
  path: number[];
  pathStep: number;
  goalNode: number;
  replanAt: number;
  spottedId: string | null;
  spottedAt: number;
  lastSeenPos: Vec3 | null;
  lastSeenAt: number;
  heardPos: Vec3 | null;
  heardAt: number;
  // Counter-strafe combat cycle
  combatPhase: 'shoot' | 'reposition';
  phaseEndAt: number;
  strafeSign: number;
  // Stuck recovery
  lastCheckX: number;
  lastCheckZ: number;
  lastCheckAt: number;
  stuckCount: number;
  unstickUntil: number;
  unstickSign: number;
  // Round state
  boughtStage: number;
  lastRoundNum: number;
  tactic: 'a_long' | 'catwalk' | 'b_rush' | 'mid_hold' | 'a_hold' | 'b_hold';
  holdWatchIdx: number;
  holdSwitchAt: number;
  // Utility throwing state
  throwingGrenade: GrenadeId | null;
  throwTarget: Vec3 | null;
  throwReadyAt: number;
  lastUtilityAt: number;
  lastEventSeenId: number;
}

const NODE_BY_ID = new Map(DUST2.navNodes.map((n) => [n.id, n]));

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function nearestNavNode(x: number, y: number, z: number, wingman: boolean, excludeId = -1): number {
  let best = DUST2.navNodes[0].id;
  let bestD = Infinity;
  for (const n of DUST2.navNodes) {
    if (wingman && n.x < -4) continue;
    if (n.id === excludeId) continue;
    const d = Math.hypot(n.x - x, n.z - z) + Math.abs(n.y - y) * 2.8;
    if (d < bestD) {
      bestD = d;
      best = n.id;
    }
  }
  return best;
}

function findPath(startId: number, goalId: number, wingman: boolean): number[] {
  if (startId === goalId) return [goalId];
  const open = new Set<number>([startId]);
  const cameFrom = new Map<number, number>();
  const gScore = new Map<number, number>([[startId, 0]]);
  const fScore = new Map<number, number>();
  const goal = NODE_BY_ID.get(goalId);
  if (!goal) return [startId];

  const h = (id: number) => {
    const n = NODE_BY_ID.get(id);
    return n ? Math.hypot(n.x - goal.x, n.z - goal.z) : 999;
  };
  fScore.set(startId, h(startId));

  let guard = 0;
  while (open.size > 0 && guard++ < 140) {
    let cur = -1;
    let bestF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        cur = id;
      }
    }
    if (cur === goalId) {
      const path = [cur];
      while (cameFrom.has(cur)) {
        cur = cameFrom.get(cur)!;
        path.push(cur);
      }
      return path.reverse();
    }
    open.delete(cur);
    const curNode = NODE_BY_ID.get(cur);
    if (!curNode) continue;
    for (const nbId of curNode.links) {
      const nb = NODE_BY_ID.get(nbId);
      if (!nb) continue;
      if (wingman && nb.x < -4) continue;
      const tent = (gScore.get(cur) ?? Infinity) + Math.hypot(nb.x - curNode.x, nb.z - curNode.z);
      if (tent < (gScore.get(nbId) ?? Infinity)) {
        cameFrom.set(nbId, cur);
        gScore.set(nbId, tent);
        fScore.set(nbId, tent + h(nbId));
        open.add(nbId);
      }
    }
  }
  return [goalId];
}

export class StrikeBotController {
  private brains = new Map<string, BotBrain>();
  private difficulty: BotDifficulty;

  constructor(difficulty: BotDifficulty = 'medium') {
    this.difficulty = difficulty;
  }

  setDifficulty(diff: BotDifficulty): void {
    this.difficulty = diff;
  }

  reset(): void {
    this.brains.clear();
  }

  private getBrain(bot: StrikePlayer, state: StrikeGameState): BotBrain {
    let b = this.brains.get(bot.id);
    if (!b) {
      b = {
        path: [],
        pathStep: 0,
        goalNode: 0,
        replanAt: 0,
        spottedId: null,
        spottedAt: 0,
        lastSeenPos: null,
        lastSeenAt: -10,
        heardPos: null,
        heardAt: -10,
        combatPhase: 'shoot',
        phaseEndAt: 0,
        strafeSign: Math.random() < 0.5 ? -1 : 1,
        lastCheckX: bot.x,
        lastCheckZ: bot.z,
        lastCheckAt: state.simTime,
        stuckCount: 0,
        unstickUntil: 0,
        unstickSign: 1,
        boughtStage: 0,
        lastRoundNum: -1,
        tactic: bot.team === 't' ? 'a_long' : 'a_hold',
        holdWatchIdx: 0,
        holdSwitchAt: 0,
        throwingGrenade: null,
        throwTarget: null,
        throwReadyAt: 0,
        lastUtilityAt: -10,
        lastEventSeenId: 0,
      };
      this.brains.set(bot.id, b);
    }

    if (b.lastRoundNum !== state.roundNumber) {
      b.lastRoundNum = state.roundNumber;
      b.boughtStage = 0;
      b.path = [];
      b.replanAt = 0;
      b.spottedId = null;
      b.lastSeenPos = null;
      b.heardPos = null;
      b.stuckCount = 0;
      b.unstickUntil = 0;
      b.throwingGrenade = null;
      b.lastUtilityAt = state.simTime + 2.0;

      const hash = bot.id.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) + state.roundNumber * 7;
      if (state.mode === 'wingman') {
        b.tactic = bot.team === 't' ? (hash % 2 === 0 ? 'a_long' : 'catwalk') : 'a_hold';
      } else if (bot.team === 't') {
        // Coordinated CS2 Team Execute per round! (A Split, B Rush, or Mid-to-B / A-Long)
        const roundStrat = state.roundNumber % 3;
        if (roundStrat === 0) {
          b.tactic = hash % 3 === 0 ? 'catwalk' : 'a_long'; // A-Site Split!
        } else if (roundStrat === 1) {
          b.tactic = 'b_rush'; // Full B-Tunnel Execute!
        } else {
          b.tactic = hash % 2 === 0 ? 'catwalk' : 'b_rush';
        }
      } else {
        // Classic CS2 Dust II 2-1-2 CT Defense Setup (2 A-Site, 1 Mid, 2 B-Site)
        const ctIdx = state.players.filter((p) => p.team === 'ct').findIndex((p) => p.id === bot.id);
        if (ctIdx === 0 || ctIdx === 1) b.tactic = 'a_hold';
        else if (ctIdx === 2) b.tactic = 'mid_hold';
        else b.tactic = 'b_hold';
      }
    }
    return b;
  }

  /** Scan recent audio events (gunshots, footsteps, smokes, explosions) so bots aren't deaf! */
  private updateSoundAwareness(bot: StrikePlayer, state: StrikeGameState, brain: BotBrain): void {
    const now = state.simTime;
    for (const ev of state.events) {
      if (ev.id <= brain.lastEventSeenId) continue;
      brain.lastEventSeenId = ev.id;
      if (!ev.actorId || ev.actorId === bot.id) continue;
      const actor = state.players.find((p) => p.id === ev.actorId);
      if (actor && state.mode !== 'deathmatch' && actor.team === bot.team) continue;

      const dist = Math.hypot(ev.x - bot.x, ev.z - bot.z);
      if (ev.kind === 'shot') {
        const suppressed = ev.weaponId === 'm4a1s' || ev.weaponId === 'usps';
        const maxHear = suppressed ? 15 : 42;
        if (dist <= maxHear) {
          brain.heardPos = { x: ev.x, y: ev.y, z: ev.z };
          brain.heardAt = now;
        }
      } else if (ev.kind === 'footstep' && dist <= 15) {
        brain.heardPos = { x: ev.x, y: ev.y, z: ev.z };
        brain.heardAt = now;
      } else if ((ev.kind === 'explosion' || ev.kind === 'smoke_bloom') && dist <= 32) {
        brain.heardPos = { x: ev.x, y: ev.y, z: ev.z };
        brain.heardAt = now;
      }
    }
    if (now - brain.heardAt > 5.0) {
      brain.heardPos = null;
    }
    if (now - brain.lastSeenAt > 4.5) {
      brain.lastSeenPos = null;
    }
  }

  /** Smart multi-step freeze-time CS2 economy purchasing (weapon -> armor -> kit -> utility!) */
  private tryBuyPhase(bot: StrikePlayer, state: StrikeGameState, brain: BotBrain): StrikePlayerInput['buyItem'] {
    if (state.mode === 'deathmatch') {
      if (brain.boughtStage > 0) return undefined;
      brain.boughtStage = 9;
      const pool: WeaponId[] =
        bot.team === 'ct' ? ['m4a1s', 'awp', 'mp9', 'deagle', 'nova'] : ['ak47', 'awp', 'mac10', 'deagle', 'nova'];
      return { kind: 'weapon', id: pool[Math.floor(Math.random() * pool.length)] };
    }

    if (brain.boughtStage >= 5) return undefined;
    brain.boughtStage += 1;

    // Stage 1: Primary weapon
    if (!bot.primary) {
      if (bot.money >= 5400 && Math.random() < 0.22) return { kind: 'weapon', id: 'awp' };
      if (bot.team === 't' && bot.money >= 2700) return { kind: 'weapon', id: 'ak47' };
      if (bot.team === 'ct' && bot.money >= 2900) return { kind: 'weapon', id: 'm4a1s' };
      if (bot.money >= 1700) return { kind: 'weapon', id: bot.team === 'ct' ? 'mp9' : 'mac10' };
      if (bot.money >= 1050 && Math.random() < 0.28) return { kind: 'weapon', id: 'nova' };
      if (bot.money >= 900 && bot.secondary !== 'deagle' && Math.random() < 0.35) {
        return { kind: 'weapon', id: 'deagle' };
      }
    }
    // Stage 2: Kevlar + Helmet
    if (bot.armor < 80 && bot.money >= 1000) return { kind: 'helmet', id: 'kevlarHelmet' };
    if (bot.armor < 60 && bot.money >= 650) return { kind: 'armor', id: 'kevlar' };
    // Stage 3: CT Defuse Kit
    if (bot.team === 'ct' && !bot.hasDefuseKit && bot.money >= 1100) return { kind: 'kit', id: 'defuseKit' };
    // Stage 4: Tactical Smoke / Flash / HE / Molotov
    if (bot.grenades.smoke === 0 && bot.money >= 700) return { kind: 'grenade', id: 'smoke' };
    if (bot.grenades.flash === 0 && bot.money >= 500) return { kind: 'grenade', id: 'flash' };
    if (bot.grenades.he === 0 && bot.money >= 600) return { kind: 'grenade', id: 'he' };
    if (bot.grenades.molotov === 0 && bot.money >= 800) return { kind: 'grenade', id: 'molotov' };

    return undefined;
  }

  /** Decide if the bot should throw a tactical Smoke, Flash, HE or Molotov right now */
  private considerUtilityThrow(
    bot: StrikePlayer,
    state: StrikeGameState,
    brain: BotBrain,
    utilChance: number,
  ): { kind: GrenadeId; target: Vec3 } | null {
    if (state.mode === 'deathmatch') return null;
    if (state.simTime - brain.lastUtilityAt < 7.5) return null;
    if (Math.random() > utilChance * 0.14) return null;

    const myEye = { x: bot.x, y: bot.y + getEyeHeight(bot.crouching), z: bot.z };
    const wingman = state.mode === 'wingman';

    // 1. Offensive HE / Flash / Molotov toward recently seen or heard enemy position!
    const threatPos = brain.lastSeenPos ?? brain.heardPos;
    if (threatPos) {
      const dist = Math.hypot(threatPos.x - bot.x, threatPos.z - bot.z);
      if (dist >= 7.5 && dist <= 23.0) {
        const order: GrenadeId[] = dist < 16 ? ['flash', 'he', 'molotov'] : ['he', 'molotov', 'flash'];
        for (const g of order) {
          if (bot.grenades[g] > 0 && hasLineOfSight(myEye, { x: threatPos.x, y: threatPos.y + 1.0, z: threatPos.z }, [], wingman)) {
            return { kind: g, target: threatPos };
          }
        }
      }
    }

    // 2. Tactical Smoke at classic Dust II chokes (Mid Doors, A-Long Cross, B-Tunnel Exit, or planted C4!)
    if (bot.grenades.smoke > 0) {
      const candidates: Vec3[] = [];
      if (state.c4 && bot.team === 'ct') {
        candidates.push({ x: state.c4.x, y: state.c4.y + 0.5, z: state.c4.z });
      }
      if (brain.tactic === 'a_long') candidates.push(UTILITY_TARGETS.aLongCross, UTILITY_TARGETS.aSite);
      if (brain.tactic === 'b_rush' || brain.tactic === 'b_hold') candidates.push(UTILITY_TARGETS.bTunnelExit);
      if (brain.tactic === 'mid_hold' || brain.tactic === 'catwalk') candidates.push(UTILITY_TARGETS.midDoors);

      for (const tgt of candidates) {
        const d = Math.hypot(tgt.x - bot.x, tgt.z - bot.z);
        const alreadySmoked = state.smokes.some((s) => Math.hypot(s.x - tgt.x, s.z - tgt.z) < 4.5);
        if (!alreadySmoked && d >= 7.0 && d <= 22.0 && hasLineOfSight(myEye, { x: tgt.x, y: tgt.y + 1.2, z: tgt.z }, [], wingman)) {
          return { kind: 'smoke', target: tgt };
        }
      }
    }

    return null;
  }

  /** Compute crisp counter-strafe input to brake velocity rapidly to 0 m/s before shooting! */
  private computeCounterStrafeBrake(bot: StrikePlayer): { forward: number; right: number } {
    const spd = Math.hypot(bot.vx, bot.vz);
    if (spd < 0.45) return { forward: 0, right: 0 };
    const fwdX = -Math.sin(bot.yaw);
    const fwdZ = -Math.cos(bot.yaw);
    const rightX = Math.cos(bot.yaw);
    const rightZ = -Math.sin(bot.yaw);
    const vFwd = bot.vx * fwdX + bot.vz * fwdZ;
    const vRight = bot.vx * rightX + bot.vz * rightZ;
    return {
      forward: Math.abs(vFwd) > 0.35 ? -Math.sign(vFwd) : 0,
      right: Math.abs(vRight) > 0.35 ? -Math.sign(vRight) : 0,
    };
  }

  computeInput(bot: StrikePlayer, state: StrikeGameState): StrikePlayerInput {
    const cfg = DIFF_CONFIG[this.difficulty];
    const brain = this.getBrain(bot, state);
    const wingman = state.mode === 'wingman';
    const now = state.simTime;

    const input: StrikePlayerInput = {
      forward: 0,
      right: 0,
      yaw: bot.yaw,
      pitch: bot.pitch,
      jump: false,
      crouch: false,
      walk: false,
      fire: false,
      altFire: false,
      reload: false,
      use: false,
      drop: false,
      inspect: false,
    };

    if (!bot.alive) return input;

    // 1. Multi-step Buy Phase Purchasing
    if (state.phase === 'freeze' || state.mode === 'deathmatch') {
      const buy = this.tryBuyPhase(bot, state, brain);
      if (buy) {
        input.buyItem = buy;
        if (state.phase === 'freeze') return input;
      }
    }
    if (state.phase === 'freeze') return input;

    this.updateSoundAwareness(bot, state, brain);

    // 2. Finish active tactical grenade throw sequence
    if (brain.throwingGrenade && brain.throwTarget) {
      const g = brain.throwingGrenade;
      if (bot.grenades[g] <= 0) {
        brain.throwingGrenade = null;
        brain.throwTarget = null;
      } else {
        const dx = brain.throwTarget.x - bot.x;
        const dz = brain.throwTarget.z - bot.z;
        const dist = Math.max(1, Math.hypot(dx, dz));
        const dy = brain.throwTarget.y - (bot.y + getEyeHeight(bot.crouching));
        input.yaw = Math.atan2(-dx, -dz);
        // Lob arc compensation so grenade lands smoothly at choke point!
        input.pitch = Math.max(-0.4, Math.min(0.62, Math.atan2(dy, dist) + Math.min(0.28, dist * 0.011)));
        if (bot.activeSlot !== 'grenade' || bot.activeGrenade !== g) {
          input.selectSlot = 'grenade';
          input.selectGrenade = g;
          brain.throwReadyAt = Math.max(brain.throwReadyAt, now + 0.26);
          return input;
        }
        if (now >= brain.throwReadyAt) {
          input.fire = true;
          brain.throwingGrenade = null;
          brain.throwTarget = null;
          brain.lastUtilityAt = now;
        }
        return input;
      }
    }

    // Ensure best firearm is equipped
    const desiredSlot = bot.primary ? 'primary' : 'secondary';
    if (bot.activeSlot !== desiredSlot && bot.activeSlot !== 'c4') {
      input.selectSlot = desiredSlot;
    }

    const activeWeaponId: WeaponId =
      bot.activeSlot === 'primary' && bot.primary
        ? bot.primary
        : bot.activeSlot === 'secondary' && bot.secondary
          ? bot.secondary
          : 'knife';
    const activeWep = WEAPONS[activeWeaponId];
    const curAmmo = bot.ammoInMag[activeWeaponId] ?? 0;
    const curReserve = bot.ammoReserve[activeWeaponId] ?? 0;

    if (activeWep.magSize > 0 && curAmmo === 0 && curReserve > 0 && now >= bot.reloadingUntil) {
      input.reload = true;
    }

    // Flashed bots retreat & spray briefly defensively
    if (now < bot.flashBlindUntil) {
      input.forward = -0.7;
      input.right = brain.strafeSign * 0.4;
      input.yaw = bot.yaw + Math.sin(now * 5) * 0.06;
      return input;
    }

    // 3. Enemy Vision Detection (smoke-occluded, prioritizing closest unobstructed threat)
    const myEye = { x: bot.x, y: bot.y + getEyeHeight(bot.crouching), z: bot.z };
    let nearestEnemy: StrikePlayer | null = null;
    let nearestDist = cfg.sightRange;

    for (const other of state.players) {
      if (!other.alive || other.id === bot.id) continue;
      if (state.mode !== 'deathmatch' && other.team === bot.team) continue;
      const dist = Math.hypot(other.x - bot.x, other.z - bot.z, other.y - bot.y);
      if (dist > nearestDist) continue;
      const targetEye = { x: other.x, y: other.y + getEyeHeight(other.crouching) - 0.14, z: other.z };
      if (hasLineOfSight(myEye, targetEye, state.smokes, wingman)) {
        nearestDist = dist;
        nearestEnemy = other;
      }
    }

    // =========================================================================
    // 4. REAL CS2 COUNTER-STRAFE GUNFIGHTS (NO AIMLESS SIDE-TO-SIDE STRAFING!)
    // =========================================================================
    if (nearestEnemy) {
      if (brain.spottedId !== nearestEnemy.id) {
        brain.spottedId = nearestEnemy.id;
        brain.spottedAt = now;
        brain.combatPhase = 'shoot';
        brain.phaseEndAt = now + cfg.reactionSec + cfg.burstSec;
        brain.strafeSign = Math.random() < 0.5 ? -1 : 1;
      }
      brain.lastSeenPos = { x: nearestEnemy.x, y: nearestEnemy.y + 1.0, z: nearestEnemy.z };
      brain.lastSeenAt = now;

      // Aim smoothly at head/upper-chest height (scales cleanly with bot difficulty)
      const headH = nearestEnemy.crouching ? 1.18 : 1.56;
      const chestH = nearestEnemy.crouching ? 0.92 : 1.28;
      const aimY = nearestEnemy.y + chestH + (headH - chestH) * cfg.headBias;
      // Subtle recoil pull-down compensation during bursts on medium/hard bots!
      const recoilComp =
        this.difficulty === 'easy' ? 0 : -(bot.aimPunchPitch ?? 0) * (this.difficulty === 'hard' ? 0.72 : 0.45);

      const dx = nearestEnemy.x - myEye.x;
      const dy = aimY - myEye.y;
      const dz = nearestEnemy.z - myEye.z;
      const horiz = Math.max(0.01, Math.hypot(dx, dz));
      const targetYaw = Math.atan2(-dx, -dz);
      const targetPitch = Math.atan2(dy, horiz) + recoilComp;

      const jitterX = Math.sin(now * 6.5 + bot.x * 1.7) * cfg.aimJitter;
      const jitterY = Math.cos(now * 5.2 + bot.z * 1.7) * cfg.aimJitter * 0.6;
      const dyaw = wrapAngle(targetYaw + jitterX - bot.yaw);
      const dpitch = targetPitch + jitterY - bot.pitch;
      input.yaw = bot.yaw + dyaw * cfg.turnSpeed;
      input.pitch = Math.max(-1.35, Math.min(1.35, bot.pitch + dpitch * cfg.turnSpeed));

      const isSniper = activeWeaponId === 'awp';
      const isDeagle = activeWeaponId === 'deagle';
      const isSmgOrShotgun = activeWep.category === 'smg' || activeWep.category === 'shotgun';
      const reloading = bot.reloadingUntil > now || curAmmo === 0;

      // If reloading or very low HP, evade smartly toward cover instead of freezing
      if (reloading) {
        input.forward = -0.65;
        input.right = brain.strafeSign * 0.75;
        return input;
      }

      // Cycle cleanly between STOP-AND-BURST vs BRIEF REPOSITION STEP (never continuous crab-walk!)
      if (now >= brain.phaseEndAt) {
        if (brain.combatPhase === 'shoot') {
          brain.combatPhase = 'reposition';
          brain.strafeSign *= -1;
          brain.phaseEndAt = now + cfg.pauseSec * (isSniper ? 1.4 : 0.85);
        } else {
          brain.combatPhase = 'shoot';
          brain.phaseEndAt = now + cfg.burstSec * (isSniper || isDeagle ? 0.55 : 1.0);
        }
      }

      if (isSniper && nearestDist > 12 && bot.scopeLevel === 0) {
        input.altFire = true;
      }

      const reacted = now - brain.spottedAt >= cfg.reactionSec;
      const aimTolerance = nearestDist < 7 ? 0.24 : isSniper ? 0.065 : 0.11;
      const aimedOnTarget = Math.abs(dyaw) < aimTolerance && Math.abs(dpitch) < aimTolerance * 1.3;

      if (brain.combatPhase === 'shoot') {
        // Real CS2 Counter-Strafe Stop before shooting!
        if (!isSmgOrShotgun || nearestDist > 10) {
          const brake = this.computeCounterStrafeBrake(bot);
          input.forward = brake.forward;
          input.right = brake.right;
          if (nearestDist > 16 && this.difficulty !== 'easy' && !isSniper) {
            input.crouch = true;
          }
        } else {
          // Close-quarters SMG/Shotgun push
          input.forward = nearestDist > 6 ? 0.55 : 0;
          input.right = brain.strafeSign * 0.35;
        }

        const stoppedEnough = isSmgOrShotgun || Math.hypot(bot.vx, bot.vz) < 1.1;
        if (reacted && aimedOnTarget && stoppedEnough && curAmmo > 0) {
          input.fire = true;
        }
      } else {
        // Brief micro-reposition step between bursts (reset recoil cleanly!)
        input.right = brain.strafeSign * 0.65;
        input.forward = nearestDist > 26 ? 0.4 : nearestDist < 6 ? -0.45 : 0;
      }

      return input;
    }

    brain.spottedId = null;

    // 5. Tactical Reload when safe (no enemy visible & mag < 40%)
    if (
      activeWep.magSize > 0 &&
      curAmmo > 0 &&
      curAmmo <= Math.floor(activeWep.magSize * 0.38) &&
      curReserve > 0 &&
      now >= bot.reloadingUntil &&
      now - brain.lastSeenAt > 1.8
    ) {
      input.reload = true;
    }

    // 6. C4 Plant / Defuse Objective Execution
    if (state.mode !== 'deathmatch') {
      if (bot.team === 't' && bot.hasC4 && !state.c4) {
        const site = getBombsiteAt(bot.x, bot.y, bot.z);
        if (site && (!wingman || site === 'A')) {
          input.selectSlot = 'c4';
          input.use = true;
          input.crouch = true;
          return input;
        }
      }
      if (bot.team === 'ct' && state.c4) {
        const dBomb = Math.hypot(state.c4.x - bot.x, state.c4.z - bot.z);
        if (dBomb < 2.25 && Math.abs(state.c4.y - bot.y) < 1.6) {
          input.use = true;
          input.crouch = true;
          input.yaw = Math.atan2(-(state.c4.x - bot.x), -(state.c4.z - bot.z));
          input.pitch = -0.45;
          return input;
        }
      }
    }

    // 7. Consider throwing Tactical Utility (Smoke / Flash / HE / Molotov)!
    const util = this.considerUtilityThrow(bot, state, brain, cfg.utilChance);
    if (util) {
      brain.throwingGrenade = util.kind;
      brain.throwTarget = util.target;
      brain.throwReadyAt = now + 0.25;
      input.selectSlot = 'grenade';
      input.selectGrenade = util.kind;
      return input;
    }

    // 8. Tactical Goal Selection (Site Holds, Executes, Retakes, Sound Pursuit & DM Hunting)
    const curNodeId = nearestNavNode(bot.x, bot.y, bot.z, wingman);
    const atHoldSpot =
      state.mode !== 'deathmatch' &&
      !state.c4 &&
      bot.team === 'ct' &&
      brain.path.length > 0 &&
      brain.goalNode === curNodeId &&
      Math.hypot((NODE_BY_ID.get(brain.goalNode)?.x ?? 0) - bot.x, (NODE_BY_ID.get(brain.goalNode)?.z ?? 0) - bot.z) < 2.4;

    // CT Bots actively hold real Dust II angles with head-height crosshair placement (no mindless walking!)
    if (atHoldSpot) {
      // Rotate if heard loud gunfire at other side of map or teammate died nearby
      if (brain.heardPos && now - brain.heardAt < 3.0) {
        const dHeard = Math.hypot(brain.heardPos.x - bot.x, brain.heardPos.z - bot.z);
        if (dHeard < 24) {
          const dx = brain.heardPos.x - myEye.x;
          const dz = brain.heardPos.z - myEye.z;
          const dy = brain.heardPos.y - myEye.y;
          const targetYaw = Math.atan2(-dx, -dz);
          const targetPitch = Math.atan2(dy, Math.max(1, Math.hypot(dx, dz)));
          input.yaw = bot.yaw + wrapAngle(targetYaw - bot.yaw) * 0.22;
          input.pitch = Math.max(-0.5, Math.min(0.5, bot.pitch + (targetPitch - bot.pitch) * 0.2));
          return input;
        }
      }

      // Sweep calmly between authentic Dust II pre-aim watch lanes at head height!
      const watchList = HOLD_WATCH_TARGETS[brain.goalNode];
      if (watchList && watchList.length > 0) {
        if (now >= brain.holdSwitchAt) {
          brain.holdWatchIdx = (brain.holdWatchIdx + 1) % watchList.length;
          brain.holdSwitchAt = now + 2.6 + Math.random() * 2.2;
        }
        const [wx, wy, wz] = watchList[brain.holdWatchIdx];
        const dx = wx - myEye.x;
        const dy = wy - myEye.y;
        const dz = wz - myEye.z;
        const targetYaw = Math.atan2(-dx, -dz);
        const targetPitch = Math.atan2(dy, Math.max(1, Math.hypot(dx, dz)));
        input.yaw = bot.yaw + wrapAngle(targetYaw - bot.yaw) * 0.14;
        input.pitch = Math.max(-0.45, Math.min(0.45, bot.pitch + (targetPitch - bot.pitch) * 0.14));
      }
      // Subtle crouch behind cover on some A/B holds
      if ((brain.goalNode === 32 || brain.goalNode === 33) && this.difficulty !== 'easy') {
        input.crouch = true;
      }
      return input;
    }

    // Replan navigation route intelligently
    const needReplan = now >= brain.replanAt || brain.path.length === 0 || brain.pathStep >= brain.path.length;
    if (needReplan) {
      brain.replanAt = now + (state.mode === 'deathmatch' ? 3.2 : 3.8) + Math.random() * 1.5;
      let goalId = 30;

      if (state.mode === 'deathmatch') {
        // Actively hunt toward gunfire sounds or contested Dust II arenas!
        if (brain.heardPos && now - brain.heardAt < 4.0) {
          goalId = nearestNavNode(brain.heardPos.x, brain.heardPos.y, brain.heardPos.z, wingman);
        } else {
          const dmHotspots = [8, 12, 14, 18, 21, 23, 25, 30, 32, 34];
          const choices = dmHotspots.filter((id) => id !== curNodeId);
          goalId = choices[Math.floor(Math.random() * choices.length)];
        }
      } else if (state.c4) {
        // Coordinated C4 Retake (CT) or Post-Plant Guard (T)!
        if (bot.team === 'ct') {
          goalId = nearestNavNode(state.c4.x, state.c4.y, state.c4.z, wingman);
        } else {
          const postPlantA = [32, 36, 24];
          const postPlantB = [33, 34, 25];
          const pool = state.c4.site === 'A' ? postPlantA : postPlantB;
          const idx = Math.abs(bot.id.charCodeAt(bot.id.length - 1)) % pool.length;
          goalId = pool[idx];
        }
      } else if (bot.team === 't') {
        if (brain.tactic === 'a_long') goalId = 30;
        else if (brain.tactic === 'catwalk') goalId = 24;
        else goalId = 25;
      } else {
        // CT defense hold positions (distinct spots so 2 A-site CTs don't stack on top of each other!)
        const ctIdx = state.players.filter((p) => p.team === 'ct').findIndex((p) => p.id === bot.id);
        if (brain.tactic === 'a_hold') goalId = ctIdx % 2 === 0 ? 32 : 23;
        else if (brain.tactic === 'mid_hold') goalId = 21;
        else goalId = ctIdx % 2 === 0 ? 33 : 34;
      }

      brain.goalNode = goalId;
      brain.path = findPath(curNodeId, goalId, wingman);
      brain.pathStep = brain.path.length > 1 ? 1 : 0;
    }

    // 9. Stuck Detection & Smart Corner-Clearance Recovery!
    if (now - brain.lastCheckAt >= 0.45) {
      const moved = Math.hypot(bot.x - brain.lastCheckX, bot.z - brain.lastCheckZ);
      brain.lastCheckX = bot.x;
      brain.lastCheckZ = bot.z;
      brain.lastCheckAt = now;
      if (moved < 0.42 && !atHoldSpot) {
        brain.stuckCount += 1;
        brain.unstickSign = brain.stuckCount % 2 === 0 ? 1 : -1;
        brain.unstickUntil = now + 0.48;
        if (brain.stuckCount >= 2) {
          // Re-path cleanly from nearest alternate node
          const altStart = nearestNavNode(bot.x, bot.y, bot.z, wingman, brain.path[brain.pathStep] ?? -1);
          brain.path = findPath(altStart, brain.goalNode, wingman);
          brain.pathStep = 0;
          brain.stuckCount = 0;
        }
      } else {
        brain.stuckCount = 0;
      }
    }

    // 10. Waypoint Movement + Look-Ahead Crosshair Placement + Crate Avoidance Whiskers!
    const wpId = brain.path[Math.min(brain.pathStep, brain.path.length - 1)];
    const wp = NODE_BY_ID.get(wpId);
    if (wp) {
      const dx = wp.x - bot.x;
      const dz = wp.z - bot.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.9 && brain.pathStep < brain.path.length - 1) {
        brain.pathStep += 1;
      }

      // Pre-aim toward recent sound/last-seen enemy OR look cleanly toward the next waypoint at head height!
      let aimTarget: Vec3 = { x: wp.x, y: wp.y + 1.45, z: wp.z };
      const nextWp = NODE_BY_ID.get(brain.path[Math.min(brain.pathStep + 1, brain.path.length - 1)]);
      if (brain.lastSeenPos && now - brain.lastSeenAt < 2.2) {
        aimTarget = brain.lastSeenPos;
      } else if (brain.heardPos && now - brain.heardAt < 2.5 && Math.hypot(brain.heardPos.x - bot.x, brain.heardPos.z - bot.z) < 22) {
        aimTarget = brain.heardPos;
      } else if (nextWp && dist < 4.5) {
        aimTarget = { x: nextWp.x, y: nextWp.y + 1.45, z: nextWp.z };
      }

      const moveYaw = Math.atan2(-dx, -dz);
      const lookYaw = Math.atan2(-(aimTarget.x - myEye.x), -(aimTarget.z - myEye.z));
      const lookPitch = Math.atan2(
        aimTarget.y - myEye.y,
        Math.max(1.2, Math.hypot(aimTarget.x - myEye.x, aimTarget.z - myEye.z)),
      );
      input.yaw = bot.yaw + wrapAngle(lookYaw - bot.yaw) * 0.20;
      input.pitch = Math.max(-0.45, Math.min(0.45, bot.pitch + (lookPitch - bot.pitch) * 0.16));

      if (dist > 1.2) {
        // Decompose desired world movement direction into local forward/right relative to bot's look yaw!
        // That lets bots smoothly strafe-peek corners while pre-aiming a threat or sound!
        const relAngle = wrapAngle(moveYaw - input.yaw);
        input.forward = Math.cos(relAngle);
        input.right = -Math.sin(relAngle);

        // Tactical Shift-Walk when approaching a sound closely on Medium/Hard!
        if (
          this.difficulty !== 'easy' &&
          brain.heardPos &&
          Math.hypot(brain.heardPos.x - bot.x, brain.heardPos.z - bot.z) < 12 &&
          !state.c4
        ) {
          input.walk = true;
        }

        // Whisker obstacle avoidance (glide cleanly past crates & double door edges!)
        const waistEye = { x: bot.x, y: bot.y + 0.9, z: bot.z };
        const dirL = { x: -Math.sin(moveYaw + 0.45), z: -Math.cos(moveYaw + 0.45) };
        const dirR = { x: -Math.sin(moveYaw - 0.45), z: -Math.cos(moveYaw - 0.45) };
        const leftClear = hasLineOfSight(
          waistEye,
          { x: waistEye.x + dirL.x * 1.35, y: waistEye.y, z: waistEye.z + dirL.z * 1.35 },
          [],
          wingman,
        );
        const rightClear = hasLineOfSight(
          waistEye,
          { x: waistEye.x + dirR.x * 1.35, y: waistEye.y, z: waistEye.z + dirR.z * 1.35 },
          [],
          wingman,
        );
        if (!leftClear && rightClear) {
          input.right = Math.max(-1, Math.min(1, input.right + 0.65));
        } else if (!rightClear && leftClear) {
          input.right = Math.max(-1, Math.min(1, input.right - 0.65));
        }

        // Active unstick dodge + jump if wedged on a step/crate edge!
        if (now < brain.unstickUntil) {
          input.right = brain.unstickSign * 0.95;
          input.forward = 0.55;
          input.jump = true;
        }
      }
    }

    return input;
  }
}
