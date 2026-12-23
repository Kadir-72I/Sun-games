import { DUST2, getBombsiteAt } from './dust2Data.ts';
import { getEyeHeight, hasLineOfSight } from './physics.ts';
import type { BotDifficulty, StrikeGameState, StrikePlayer, StrikePlayerInput, WeaponId } from './types';
import { WEAPONS } from './weapons.ts';

const DIFF_CONFIG: Record<
  BotDifficulty,
  { reactionSec: number; aimJitter: number; burstSec: number; sightRange: number; buySkill: number }
> = {
  easy: { reactionSec: 0.48, aimJitter: 0.105, burstSec: 0.35, sightRange: 34, buySkill: 0.5 },
  medium: { reactionSec: 0.28, aimJitter: 0.055, burstSec: 0.45, sightRange: 48, buySkill: 0.8 },
  hard: { reactionSec: 0.14, aimJitter: 0.024, burstSec: 0.55, sightRange: 64, buySkill: 1.0 },
};

interface BotBrain {
  path: number[];
  pathStep: number;
  goalNode: number;
  replanAt: number;
  spottedId: string | null;
  spottedAt: number;
  strafeSign: number;
  strafeFlipAt: number;
  boughtThisRound: boolean;
  lastRoundNum: number;
  tactic: 'a_long' | 'catwalk' | 'b_rush' | 'mid_hold' | 'a_hold' | 'b_hold';
  thrownSmokeAt: number;
}

const NODE_BY_ID = new Map(DUST2.navNodes.map((n) => [n.id, n]));

function nearestNavNode(x: number, y: number, z: number, wingman: boolean): number {
  let best = DUST2.navNodes[0].id;
  let bestD = Infinity;
  for (const n of DUST2.navNodes) {
    if (wingman && n.x < -4) continue;
    const d = Math.hypot(n.x - x, n.z - z) + Math.abs(n.y - y) * 2.5;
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
  while (open.size > 0 && guard++ < 120) {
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
        strafeSign: Math.random() < 0.5 ? -1 : 1,
        strafeFlipAt: 0,
        boughtThisRound: false,
        lastRoundNum: -1,
        tactic: bot.team === 't' ? 'a_long' : 'a_hold',
        thrownSmokeAt: 0,
      };
      this.brains.set(bot.id, b);
    }
    if (b.lastRoundNum !== state.roundNumber) {
      b.lastRoundNum = state.roundNumber;
      b.boughtThisRound = false;
      b.path = [];
      b.replanAt = 0;
      const hash = bot.id.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) + state.roundNumber;
      if (state.mode === 'wingman') {
        b.tactic = bot.team === 't' ? (hash % 2 === 0 ? 'a_long' : 'catwalk') : 'a_hold';
      } else if (bot.team === 't') {
        const strat = state.roundNumber % 3;
        b.tactic = strat === 0 ? (hash % 3 === 0 ? 'catwalk' : 'a_long') : strat === 1 ? 'b_rush' : hash % 2 === 0 ? 'catwalk' : 'b_rush';
      } else {
        const mod = hash % 5;
        b.tactic = mod <= 1 ? 'a_hold' : mod === 2 ? 'mid_hold' : 'b_hold';
      }
    }
    return b;
  }

  computeInput(bot: StrikePlayer, state: StrikeGameState): StrikePlayerInput {
    const cfg = DIFF_CONFIG[this.difficulty];
    const brain = this.getBrain(bot, state);
    const wingman = state.mode === 'wingman';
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

    // 1. Smart CS2 Buy-Phase Purchasing
    if ((state.phase === 'freeze' || state.mode === 'deathmatch') && !brain.boughtThisRound) {
      brain.boughtThisRound = true;
      if (state.mode === 'deathmatch') {
        const pool: WeaponId[] = bot.team === 'ct' ? ['m4a1s', 'awp', 'mp9', 'deagle'] : ['ak47', 'awp', 'mac10', 'deagle'];
        const pick = pool[Math.floor(Math.random() * pool.length)];
        input.buyItem = { kind: 'weapon', id: pick };
        return input;
      }
      if (!bot.primary) {
        if (bot.money >= 5200 && Math.random() < 0.22) {
          input.buyItem = { kind: 'weapon', id: 'awp' };
        } else if (bot.team === 't' && bot.money >= 2700) {
          input.buyItem = { kind: 'weapon', id: 'ak47' };
        } else if (bot.team === 'ct' && bot.money >= 2900) {
          input.buyItem = { kind: 'weapon', id: 'm4a1s' };
        } else if (bot.money >= 1350) {
          input.buyItem = { kind: 'weapon', id: bot.team === 'ct' ? 'mp9' : 'mac10' };
        } else if (bot.money >= 700 && bot.armor < 50) {
          input.buyItem = { kind: 'armor', id: 'kevlar' };
        }
      } else if (bot.armor < 70 && bot.money >= 1000) {
        input.buyItem = { kind: 'helmet', id: 'kevlarHelmet' };
      } else if (bot.team === 'ct' && !bot.hasDefuseKit && bot.money >= 1400) {
        input.buyItem = { kind: 'kit', id: 'defuseKit' };
      } else if (bot.grenades.smoke === 0 && bot.money >= 1500) {
        input.buyItem = { kind: 'grenade', id: 'smoke' };
      }
      if (input.buyItem) return input;
    }

    if (state.phase === 'freeze') return input;

    // Ensure best weapon is selected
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

    if (activeWep.magSize > 0 && curAmmo === 0 && curReserve > 0 && state.simTime >= bot.reloadingUntil) {
      input.reload = true;
    }

    // Flashed bots spray randomly & backpedal!
    if (state.simTime < bot.flashBlindUntil) {
      input.forward = -0.6;
      input.right = brain.strafeSign * 0.8;
      input.yaw = bot.yaw + Math.sin(state.simTime * 8) * 0.12;
      return input;
    }

    // 2. Enemy Vision Detection (smoke-blocked!)
    const myEye = { x: bot.x, y: bot.y + getEyeHeight(bot.crouching), z: bot.z };
    let nearestEnemy: StrikePlayer | null = null;
    let nearestDist = cfg.sightRange;

    for (const other of state.players) {
      if (!other.alive || other.id === bot.id) continue;
      if (state.mode !== 'deathmatch' && other.team === bot.team) continue;
      const dist = Math.hypot(other.x - bot.x, other.z - bot.z, other.y - bot.y);
      if (dist > nearestDist) continue;
      const targetEye = { x: other.x, y: other.y + getEyeHeight(other.crouching) - 0.12, z: other.z };
      if (hasLineOfSight(myEye, targetEye, state.smokes, wingman)) {
        nearestDist = dist;
        nearestEnemy = other;
      }
    }

    if (nearestEnemy) {
      if (brain.spottedId !== nearestEnemy.id) {
        brain.spottedId = nearestEnemy.id;
        brain.spottedAt = state.simTime;
      }
      const targetY =
        nearestEnemy.y +
        (nearestEnemy.crouching ? 0.96 : 1.38) +
        (this.difficulty === 'hard' ? 0.16 : 0.0);
      const dx = nearestEnemy.x - myEye.x;
      const dy = targetY - myEye.y;
      const dz = nearestEnemy.z - myEye.z;
      const horiz = Math.max(0.01, Math.hypot(dx, dz));
      const targetYaw = Math.atan2(-dx, -dz);
      const targetPitch = Math.atan2(dy, horiz);

      // Smooth human-like aim tracking with difficulty jitter
      const jitterX = Math.sin(state.simTime * 11 + bot.x) * cfg.aimJitter;
      const jitterY = Math.cos(state.simTime * 9 + bot.z) * cfg.aimJitter * 0.65;
      const dyaw = Math.atan2(Math.sin(targetYaw + jitterX - bot.yaw), Math.cos(targetYaw + jitterX - bot.yaw));
      const turnRate = this.difficulty === 'hard' ? 0.34 : this.difficulty === 'medium' ? 0.22 : 0.14;
      input.yaw = bot.yaw + dyaw * turnRate;
      input.pitch = Math.max(-1.35, Math.min(1.35, bot.pitch + (targetPitch + jitterY - bot.pitch) * turnRate));

      // Counter-strafe & tactical burst firing
      if (state.simTime >= brain.strafeFlipAt) {
        brain.strafeSign *= -1;
        brain.strafeFlipAt = state.simTime + 0.6 + Math.random() * 0.7;
      }
      const reacted = state.simTime - brain.spottedAt >= cfg.reactionSec;
      const aimedClose = Math.abs(dyaw) < (nearestDist < 8 ? 0.28 : 0.14);
      const inBurst = ((state.simTime - brain.spottedAt) % (cfg.burstSec + 0.28)) < cfg.burstSec;

      if (reacted && aimedClose && inBurst && curAmmo > 0) {
        input.fire = true;
        // Stop & crouch briefly when bursting at medium/long range for CS2 accuracy!
        if (nearestDist > 12) {
          input.crouch = this.difficulty !== 'easy';
          input.forward = 0;
          input.right = 0;
        } else {
          input.right = brain.strafeSign * 0.55;
        }
      } else {
        input.right = brain.strafeSign * 0.75;
        input.forward = nearestDist > 22 ? 0.5 : nearestDist < 5 ? -0.4 : 0;
      }

      if (activeWeaponId === 'awp' && nearestDist > 14 && bot.scopeLevel === 0) {
        input.altFire = true;
      }
      return input;
    }

    brain.spottedId = null;

    // 3. Objective Play: Plant C4 (Terrorist) or Defuse C4 (Counter-Terrorist)!
    if (state.mode !== 'deathmatch') {
      if (bot.team === 't' && bot.hasC4 && !state.c4) {
        const site = getBombsiteAt(bot.x, bot.y, bot.z);
        if (site && (!wingman || site === 'A')) {
          input.selectSlot = 'c4';
          input.use = true;
          return input;
        }
      }
      if (bot.team === 'ct' && state.c4) {
        const dBomb = Math.hypot(state.c4.x - bot.x, state.c4.z - bot.z);
        if (dBomb < 2.3 && Math.abs(state.c4.y - bot.y) < 1.6) {
          input.use = true;
          input.crouch = true;
          input.yaw = Math.atan2(-(state.c4.x - bot.x), -(state.c4.z - bot.z));
          input.pitch = -0.5;
          return input;
        }
      }
    }

    // 4. Waypoint Navigation across Dust II
    if (state.simTime >= brain.replanAt || brain.path.length === 0) {
      brain.replanAt = state.simTime + 2.2 + Math.random() * 1.4;
      const startId = nearestNavNode(bot.x, bot.y, bot.z, wingman);
      let goalId = 30; // default A-site

      if (state.mode === 'deathmatch') {
        const dmPool = [8, 12, 18, 21, 23, 25, 30, 32, 34];
        goalId = dmPool[Math.floor(Math.random() * dmPool.length)];
      } else if (state.c4) {
        goalId = state.c4.site === 'A' ? 30 : 25;
      } else if (bot.team === 't') {
        if (brain.tactic === 'a_long') goalId = 30;
        else if (brain.tactic === 'catwalk') goalId = 24;
        else goalId = 25;
      } else {
        if (brain.tactic === 'a_hold') goalId = 32;
        else if (brain.tactic === 'mid_hold') goalId = 21;
        else goalId = 34;
      }

      brain.goalNode = goalId;
      brain.path = findPath(startId, goalId, wingman);
      brain.pathStep = 0;
    }

    const wpId = brain.path[Math.min(brain.pathStep, brain.path.length - 1)];
    const wp = NODE_BY_ID.get(wpId);
    if (wp) {
      const dx = wp.x - bot.x;
      const dz = wp.z - bot.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.8 && brain.pathStep < brain.path.length - 1) {
        brain.pathStep += 1;
      }
      const targetYaw = Math.atan2(-dx, -dz);
      const dyaw = Math.atan2(Math.sin(targetYaw - bot.yaw), Math.cos(targetYaw - bot.yaw));
      input.yaw = bot.yaw + dyaw * 0.16;
      input.pitch = bot.pitch * 0.85;
      if (dist > 1.4) {
        input.forward = 1.0;
      }
    }

    return input;
  }
}
