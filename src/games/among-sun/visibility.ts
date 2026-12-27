import { SHADOW_WALLS, type WallSegment } from './map.ts';
import type { LockedDoor } from './types';

export interface Point2D {
  x: number;
  y: number;
}

function raySegmentIntersect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  seg: WallSegment,
): number | null {
  const sx = seg.x2 - seg.x1;
  const sy = seg.y2 - seg.y1;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-8) return null;

  const qpx = seg.x1 - ox;
  const qpy = seg.y1 - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * dy - qpy * dx) / denom;

  if (t >= 0 && u >= 0 && u <= 1) {
    return t;
  }
  return null;
}

const RADIAL_STEPS = 96;
const BASE_RADIAL_ANGLES: number[] = Array.from(
  { length: RADIAL_STEPS },
  (_, i) => -Math.PI + (Math.PI * 2 * i) / RADIAL_STEPS,
);

interface CachedDoorKey {
  doorId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

let cachedDoorKeys: CachedDoorKey[] = [];
let cachedOccluders: WallSegment[] = SHADOW_WALLS;

const scratchNearby: WallSegment[] = [];
const scratchAngles: number[] = [];

function getAllOccluders(lockedDoors: LockedDoor[]): WallSegment[] {
  const len = lockedDoors.length;
  if (len === 0) return SHADOW_WALLS;

  if (cachedDoorKeys.length === len) {
    let same = true;
    for (let i = 0; i < len; i++) {
      const a = cachedDoorKeys[i];
      const b = lockedDoors[i];
      if (a.doorId !== b.doorId || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h) {
        same = false;
        break;
      }
    }
    if (same) return cachedOccluders;
  }

  const nextKeys: CachedDoorKey[] = new Array(len);
  const nextWalls = SHADOW_WALLS.slice();
  for (let i = 0; i < len; i++) {
    const d = lockedDoors[i];
    nextKeys[i] = { doorId: d.doorId, x: d.x, y: d.y, w: d.w, h: d.h };
    nextWalls.push(
      d.w >= d.h
        ? { x1: d.x, y1: d.y + d.h / 2, x2: d.x + d.w, y2: d.y + d.h / 2 }
        : { x1: d.x + d.w / 2, y1: d.y, x2: d.x + d.w / 2, y2: d.y + d.h },
    );
  }
  cachedDoorKeys = nextKeys;
  cachedOccluders = nextWalls;
  return cachedOccluders;
}

/**
 * Checks unobstructed line-of-sight between two world points within maxDist.
 * Used both for rendering hiding behind walls and for Bot eyewitness vision!
 */
export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  maxDist: number,
  lockedDoors: LockedDoor[] = [],
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist > maxDist) return false;
  if (dist < 4) return true;

  const ux = dx / dist;
  const uy = dy / dist;
  const walls = getAllOccluders(lockedDoors);
  for (let i = 0; i < walls.length; i++) {
    const hit = raySegmentIntersect(x1, y1, ux, uy, walls[i]);
    if (hit !== null && hit < dist - 3) {
      return false;
    }
  }
  return true;
}

/**
 * Computes a smooth 2D raycast visibility polygon around (ox, oy) clipped to maxRadius.
 * Combines 96 uniform radial rays + corner-targeted rays for crisp wall shadows at 60 FPS.
 */
export function computeVisibilityPolygon(
  ox: number,
  oy: number,
  maxRadius: number,
  lockedDoors: LockedDoor[] = [],
): Point2D[] {
  const walls = getAllOccluders(lockedDoors);
  // Pre-filter walls within bounding box of vision circle using reusable scratch buffer
  scratchNearby.length = 0;
  const pad = maxRadius + 24;
  const minBoundX = ox - pad;
  const maxBoundX = ox + pad;
  const minBoundY = oy - pad;
  const maxBoundY = oy + pad;
  for (let i = 0; i < walls.length; i++) {
    const s = walls[i];
    const minX = s.x1 < s.x2 ? s.x1 : s.x2;
    const maxX = s.x1 > s.x2 ? s.x1 : s.x2;
    const minY = s.y1 < s.y2 ? s.y1 : s.y2;
    const maxY = s.y1 > s.y2 ? s.y1 : s.y2;
    if (maxX < minBoundX || minX > maxBoundX || maxY < minBoundY || minY > maxBoundY) {
      continue;
    }
    scratchNearby.push(s);
  }

  const nearbyCount = scratchNearby.length;
  scratchAngles.length = 0;
  for (let i = 0; i < RADIAL_STEPS; i++) {
    scratchAngles.push(BASE_RADIAL_ANGLES[i]);
  }
  for (let i = 0; i < nearbyCount; i++) {
    const s = scratchNearby[i];
    const a1 = Math.atan2(s.y1 - oy, s.x1 - ox);
    const a2 = Math.atan2(s.y2 - oy, s.x2 - ox);
    scratchAngles.push(a1 - 0.002, a1 + 0.002, a2 - 0.002, a2 + 0.002);
  }

  scratchAngles.sort((a, b) => a - b);

  const angleCount = scratchAngles.length;
  const pts: Point2D[] = new Array(angleCount);
  for (let i = 0; i < angleCount; i++) {
    const ang = scratchAngles[i];
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    let bestT = maxRadius;
    for (let j = 0; j < nearbyCount; j++) {
      const hit = raySegmentIntersect(ox, oy, dx, dy, scratchNearby[j]);
      if (hit !== null && hit < bestT) {
        bestT = hit;
      }
    }
    pts[i] = { x: ox + dx * bestT, y: oy + dy * bestT };
  }
  scratchNearby.length = 0;
  return pts;
}
