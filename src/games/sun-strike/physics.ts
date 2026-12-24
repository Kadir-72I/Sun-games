import {
  DUST2,
  getActiveColliders,
  getSurfaceKind,
  getWalkableFloorY,
  type Dust2Box,
} from './dust2Data.ts';
import type { ActiveSmoke, HitZone, StrikePlayer, Vec3 } from './types';

export const PLAYER_RADIUS = 0.38;
export const PLAYER_STAND_HEIGHT = 1.76;
export const PLAYER_CROUCH_HEIGHT = 1.24;
export const PLAYER_STAND_EYE = 1.60;
export const PLAYER_CROUCH_EYE = 1.12;
export const GRAVITY = 21.5;
export const JUMP_VELOCITY = 7.4;

export function getEyeHeight(crouching: boolean): number {
  return crouching ? PLAYER_CROUCH_EYE : PLAYER_STAND_EYE;
}

export function getPlayerHeight(crouching: boolean): number {
  return crouching ? PLAYER_CROUCH_HEIGHT : PLAYER_STAND_HEIGHT;
}

function resolveCircleVsBox2D(
  x: number,
  z: number,
  radius: number,
  box: Dust2Box,
): { x: number; z: number; hit: boolean } {
  const cx = Math.max(box.x0, Math.min(x, box.x1));
  const cz = Math.max(box.z0, Math.min(z, box.z1));
  const dx = x - cx;
  const dz = z - cz;
  const distSq = dx * dx + dz * dz;
  if (distSq >= radius * radius) return { x, z, hit: false };

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    return { x: x + (dx / dist) * push, z: z + (dz / dist) * push, hit: true };
  }
  // Center inside box — push out along shallowest axis
  const left = Math.abs(x - box.x0);
  const right = Math.abs(box.x1 - x);
  const front = Math.abs(z - box.z0);
  const back = Math.abs(box.z1 - z);
  const m = Math.min(left, right, front, back);
  if (m === left) return { x: box.x0 - radius, z, hit: true };
  if (m === right) return { x: box.x1 + radius, z, hit: true };
  if (m === front) return { x, z: box.z0 - radius, hit: true };
  return { x, z: box.z1 + radius, hit: true };
}

/**
 * Step a CS2 player's 3D physics with counter-strafe friction, smooth stair/ramp climbing,
 * ceiling checks, and horizontal wall sliding.
 */
export function stepPlayerPhysics(
  p: StrikePlayer,
  wishDirX: number,
  wishDirZ: number,
  maxSpeed: number,
  jumpPressed: boolean,
  dt: number,
  wingman: boolean,
): void {
  const step = Math.min(0.05, Math.max(0.001, dt));
  const speedCap = maxSpeed * (p.crouching ? 0.45 : p.walking ? 0.54 : 1.0);

  // Horizontal CS2 acceleration & razor-sharp counter-strafe braking!
  const wishLen = Math.hypot(wishDirX, wishDirZ);
  const baseAccel = p.grounded ? 34.0 : 8.5;
  const friction = p.grounded ? 16.5 : 0.6;

  if (wishLen > 0.01) {
    const nx = wishDirX / wishLen;
    const nz = wishDirZ / wishLen;
    // Detect counter-strafing (pressing opposite to current momentum -> extra CS2 snap stop!)
    const curSpd = Math.hypot(p.vx, p.vz);
    const dot = curSpd > 0.25 ? (p.vx * nx + p.vz * nz) / curSpd : 1;
    const accel = p.grounded && dot < -0.25 ? 62.0 : baseAccel;
    const targetVx = nx * speedCap;
    const targetVz = nz * speedCap;
    const blend = Math.min(1, accel * step);
    p.vx += (targetVx - p.vx) * blend;
    p.vz += (targetVz - p.vz) * blend;
  } else {
    const drop = Math.max(0, 1 - friction * step);
    p.vx *= drop;
    p.vz *= drop;
    if (Math.hypot(p.vx, p.vz) < 0.08) {
      p.vx = 0;
      p.vz = 0;
    }
  }

  // Jump
  if (jumpPressed && p.grounded) {
    p.vy = JUMP_VELOCITY;
    p.grounded = false;
  }

  // Gravity
  p.vy -= GRAVITY * step;

  let nx = p.x + p.vx * step;
  let nz = p.z + p.vz * step;
  let ny = p.y + p.vy * step;

  const height = getPlayerHeight(p.crouching);
  const stepUpAllowance = 0.52;
  const colliders = getActiveColliders(wingman);

  // Also collide against elevated platform edges when below them (so you can't walk through A-Site's vertical cliff!)
  const solidBlocks: Dust2Box[] = [...colliders, ...DUST2.platforms];

  // Two passes of horizontal wall sliding
  for (let pass = 0; pass < 2; pass++) {
    for (const box of solidBlocks) {
      // Ignore if player's feet are cleanly above or step-climbable onto the top surface
      if (ny + stepUpAllowance >= box.y1) continue;
      // Ignore if player's head is cleanly underneath (e.g. walking under Catwalk bridge!)
      if (ny + height <= box.y0 + 0.04) continue;
      const res = resolveCircleVsBox2D(nx, nz, PLAYER_RADIUS, box);
      if (res.hit) {
        nx = res.x;
        nz = res.z;
      }
    }
  }

  // World bounds clamp
  nx = Math.max(DUST2.bounds.minX + 1.2, Math.min(DUST2.bounds.maxX - 1.2, nx));
  nz = Math.max(DUST2.bounds.minZ + 1.2, Math.min(DUST2.bounds.maxZ - 1.2, nz));

  // Floor & ramp snap
  const floorY = getWalkableFloorY(nx, nz, p.y, wingman);
  if (ny <= floorY + 0.02 && p.vy <= 0.1) {
    ny = floorY;
    p.vy = 0;
    p.grounded = true;
  } else if (p.grounded && ny > floorY && ny - floorY <= 0.35 && p.vy <= 0) {
    // Stay glued smoothly while walking downhill on Dust II ramps!
    ny = floorY;
    p.vy = 0;
    p.grounded = true;
  } else {
    p.grounded = false;
  }

  // Ceiling collision (under Catwalk bridge / B-Tunnel roofs)
  for (const box of solidBlocks) {
    if (nx + PLAYER_RADIUS <= box.x0 || nx - PLAYER_RADIUS >= box.x1) continue;
    if (nz + PLAYER_RADIUS <= box.z0 || nz - PLAYER_RADIUS >= box.z1) continue;
    if (p.y + height <= box.y0 + 0.15 && ny + height > box.y0) {
      ny = box.y0 - height;
      if (p.vy > 0) p.vy = 0;
    }
  }

  p.x = nx;
  p.y = ny;
  p.z = nz;
}

/** Ray-AABB slab intersection returning entry distance t >= 0 or null */
export function rayIntersectsBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: Dust2Box,
  maxDist: number,
): number | null {
  let tmin = 0;
  let tmax = maxDist;

  const invX = Math.abs(dx) > 1e-8 ? 1 / dx : 1e8;
  let t1 = (box.x0 - ox) * invX;
  let t2 = (box.x1 - ox) * invX;
  if (t1 > t2) [t1, t2] = [t2, t1];
  tmin = Math.max(tmin, t1);
  tmax = Math.min(tmax, t2);
  if (tmin > tmax) return null;

  const invY = Math.abs(dy) > 1e-8 ? 1 / dy : 1e8;
  t1 = (box.y0 - oy) * invY;
  t2 = (box.y1 - oy) * invY;
  if (t1 > t2) [t1, t2] = [t2, t1];
  tmin = Math.max(tmin, t1);
  tmax = Math.min(tmax, t2);
  if (tmin > tmax) return null;

  const invZ = Math.abs(dz) > 1e-8 ? 1 / dz : 1e8;
  t1 = (box.z0 - oz) * invZ;
  t2 = (box.z1 - oz) * invZ;
  if (t1 > t2) [t1, t2] = [t2, t1];
  tmin = Math.max(tmin, t1);
  tmax = Math.min(tmax, t2);
  if (tmin > tmax || tmax < 0) return null;

  return tmin > 0.02 ? tmin : tmax > 0.02 ? tmax : null;
}

/** Ray-sphere intersection for headshot / torso / smoke volume checks */
export function rayIntersectsSphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  r: number,
  maxDist: number,
): number | null {
  const fx = ox - cx;
  const fy = oy - cy;
  const fz = oz - cz;
  const b = fx * dx + fy * dy + fz * dz;
  const c = fx * fx + fy * fy + fz * fz - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  if (t >= 0.02 && t <= maxDist) return t;
  const t2 = -b + Math.sqrt(disc);
  if (t2 >= 0.02 && t2 <= maxDist) return t2;
  return null;
}

export interface BulletTraceResult {
  endPos: Vec3;
  hitPlayerId: string | null;
  hitZone: HitZone | null;
  distance: number;
  wallbang: boolean;
  wallbangFactor: number;
  throughSmoke: boolean;
  hitSurface: 'stone' | 'wood' | 'metal' | 'flesh' | null;
  wallImpactPos: Vec3 | null;
}

/**
 * Full CS2 Multi-Penetration Ballistics Raycast:
 * - Evaluates solid stone walls (stops bullet) vs wooden doors/crates (wallbangs once with penetration multiplier!)
 * - Checks anatomical Head / Chest / Stomach / Limb hitboxes aligned to standing/crouching character rig!
 * - Detects if bullet passed through an active CS2 Smoke cloud!
 */
export function traceBullet(params: {
  origin: Vec3;
  dir: Vec3;
  shooterId: string;
  shooterTeam: 'ct' | 't';
  players: StrikePlayer[];
  smokes: ActiveSmoke[];
  maxDist?: number;
  wingman?: boolean;
  friendlyFire?: boolean;
}): BulletTraceResult {
  const {
    origin,
    dir,
    shooterId,
    shooterTeam,
    players,
    smokes,
    maxDist = 110,
    wingman = false,
    friendlyFire = false,
  } = params;

  const solidBlocks = [...getActiveColliders(wingman), ...DUST2.platforms];

  // Collect all box hits along ray sorted by distance
  const wallHits: Array<{ t: number; box: Dust2Box }> = [];
  for (const box of solidBlocks) {
    const t = rayIntersectsBox(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, box, maxDist);
    if (t !== null) wallHits.push({ t, box });
  }
  wallHits.sort((a, b) => a.t - b.t);

  // Determine stopping distance & penetrable wallbang surfaces (up to 1 wood/metal barrier)
  let stopDist = maxDist;
  let stopSurface: 'stone' | 'wood' | 'metal' | null = null;
  let wallbangDist = Infinity;
  let wallbangPen = 1.0;
  let firstWallPos: Vec3 | null = null;
  let penUsed = false;

  for (const wh of wallHits) {
    const pen = wh.box.pen ?? 0;
    if (pen > 0 && !penUsed) {
      penUsed = true;
      wallbangDist = wh.t;
      wallbangPen = pen;
      firstWallPos = {
        x: origin.x + dir.x * wh.t,
        y: origin.y + dir.y * wh.t,
        z: origin.z + dir.z * wh.t,
      };
      continue;
    }
    stopDist = wh.t;
    stopSurface = getSurfaceKind(wh.box.mat);
    break;
  }

  // Test living target players against anatomical bone-region hitboxes!
  let bestT = stopDist;
  let hitPlayerId: string | null = null;
  let hitZone: HitZone | null = null;

  for (const target of players) {
    if (!target.alive || target.id === shooterId) continue;
    if (!friendlyFire && target.team === shooterTeam) continue;

    const crouchDrop = target.crouching ? 0.42 : 0.0;
    const headY = target.y + 1.63 - crouchDrop;
    const chestY = target.y + 1.28 - crouchDrop * 0.72;
    const stomachY = target.y + 0.94 - crouchDrop * 0.5;
    const legsY = target.y + 0.48 - crouchDrop * 0.25;

    const zones: Array<{ zone: HitZone; cy: number; r: number }> = [
      { zone: 'head', cy: headY, r: 0.21 },
      { zone: 'chest', cy: chestY, r: 0.30 },
      { zone: 'stomach', cy: stomachY, r: 0.27 },
      { zone: 'limb', cy: legsY, r: 0.26 },
    ];

    for (const z of zones) {
      const t = rayIntersectsSphere(
        origin.x,
        origin.y,
        origin.z,
        dir.x,
        dir.y,
        dir.z,
        target.x,
        z.cy,
        target.z,
        z.r,
        bestT,
      );
      if (t !== null && t < bestT) {
        bestT = t;
        hitPlayerId = target.id;
        hitZone = z.zone;
      }
    }
  }

  // Check if bullet traveled through an active Smoke cloud
  let throughSmoke = false;
  for (const s of smokes) {
    const st = rayIntersectsSphere(
      origin.x,
      origin.y,
      origin.z,
      dir.x,
      dir.y,
      dir.z,
      s.x,
      s.y + 1.2,
      s.z,
      s.radius * 0.92,
      bestT,
    );
    if (st !== null) {
      throughSmoke = true;
      break;
    }
  }

  const wallbang = hitPlayerId !== null && bestT > wallbangDist;
  const endPos = {
    x: origin.x + dir.x * bestT,
    y: origin.y + dir.y * bestT,
    z: origin.z + dir.z * bestT,
  };

  return {
    endPos,
    hitPlayerId,
    hitZone,
    distance: bestT,
    wallbang,
    wallbangFactor: wallbang ? wallbangPen : 1.0,
    throughSmoke,
    hitSurface: hitPlayerId ? 'flesh' : stopDist < maxDist ? stopSurface : null,
    wallImpactPos: hitPlayerId ? (wallbang ? firstWallPos : null) : stopDist < maxDist ? endPos : null,
  };
}

/** Check line-of-sight between two points (respecting walls & active CS2 smokes for Bot AI!) */
export function hasLineOfSight(
  from: Vec3,
  to: Vec3,
  smokes: ActiveSmoke[],
  wingman = false,
): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.05) return true;
  const nx = dx / dist;
  const ny = dy / dist;
  const nz = dz / dist;

  // Smoke clouds completely block bot vision just like real CS2!
  for (const s of smokes) {
    if (rayIntersectsSphere(from.x, from.y, from.z, nx, ny, nz, s.x, s.y + 1.2, s.z, s.radius * 0.88, dist) !== null) {
      return false;
    }
  }

  const blocks = [...getActiveColliders(wingman), ...DUST2.platforms];
  for (const b of blocks) {
    const t = rayIntersectsBox(from.x, from.y, from.z, nx, ny, nz, b, dist - 0.15);
    if (t !== null) return false;
  }
  return true;
}

export function getLookDirection(yaw: number, pitch: number): Vec3 {
  const cp = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cp,
  };
}

/** Step thrown grenade physics with realistic wall & floor bounces */
export function stepGrenadePhysics(
  g: { x: number; y: number; z: number; vx: number; vy: number; vz: number; bounces: number },
  dt: number,
  wingman: boolean,
): void {
  const step = Math.min(0.05, dt);
  g.vy -= 17.5 * step;
  let nx = g.x + g.vx * step;
  let ny = g.y + g.vy * step;
  let nz = g.z + g.vz * step;

  const floorY = getWalkableFloorY(nx, nz, g.y + 0.2, wingman) + 0.09;
  if (ny < floorY) {
    ny = floorY;
    if (Math.abs(g.vy) > 1.2) {
      g.vy = -g.vy * 0.46;
      g.vx *= 0.72;
      g.vz *= 0.72;
      g.bounces += 1;
    } else {
      g.vy = 0;
      g.vx *= 0.84;
      g.vz *= 0.84;
    }
  }

  const colliders = getActiveColliders(wingman);
  for (const box of colliders) {
    if (ny < box.y0 || ny > box.y1) continue;
    const res = resolveCircleVsBox2D(nx, nz, 0.12, box);
    if (res.hit) {
      const dx = res.x - nx;
      const dz = res.z - nz;
      nx = res.x;
      nz = res.z;
      if (Math.abs(dx) > Math.abs(dz)) g.vx = -g.vx * 0.55;
      else g.vz = -g.vz * 0.55;
      g.bounces += 1;
    }
  }

  g.x = nx;
  g.y = ny;
  g.z = nz;
}
