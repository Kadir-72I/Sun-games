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

function getAllOccluders(lockedDoors: LockedDoor[]): WallSegment[] {
  if (lockedDoors.length === 0) return SHADOW_WALLS;
  const doorSegs: WallSegment[] = lockedDoors.map((d) =>
    d.w >= d.h
      ? { x1: d.x, y1: d.y + d.h / 2, x2: d.x + d.w, y2: d.y + d.h / 2 }
      : { x1: d.x + d.w / 2, y1: d.y, x2: d.x + d.w / 2, y2: d.y + d.h },
  );
  return [...SHADOW_WALLS, ...doorSegs];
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
  // Pre-filter walls within bounding box of vision circle for blazing speed
  const nearby: WallSegment[] = [];
  const pad = maxRadius + 24;
  for (let i = 0; i < walls.length; i++) {
    const s = walls[i];
    const minX = Math.min(s.x1, s.x2);
    const maxX = Math.max(s.x1, s.x2);
    const minY = Math.min(s.y1, s.y2);
    const maxY = Math.max(s.y1, s.y2);
    if (maxX < ox - pad || minX > ox + pad || maxY < oy - pad || minY > oy + pad) {
      continue;
    }
    nearby.push(s);
  }

  const angles: number[] = [];
  const radialSteps = 96;
  for (let i = 0; i < radialSteps; i++) {
    angles.push(-Math.PI + (Math.PI * 2 * i) / radialSteps);
  }
  for (let i = 0; i < nearby.length; i++) {
    const s = nearby[i];
    const a1 = Math.atan2(s.y1 - oy, s.x1 - ox);
    const a2 = Math.atan2(s.y2 - oy, s.x2 - ox);
    angles.push(a1 - 0.002, a1 + 0.002, a2 - 0.002, a2 + 0.002);
  }

  angles.sort((a, b) => a - b);

  const pts: Point2D[] = [];
  for (let i = 0; i < angles.length; i++) {
    const ang = angles[i];
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    let bestT = maxRadius;
    for (let j = 0; j < nearby.length; j++) {
      const hit = raySegmentIntersect(ox, oy, dx, dy, nearby[j]);
      if (hit !== null && hit < bestT) {
        bestT = hit;
      }
    }
    pts.push({ x: ox + dx * bestT, y: oy + dy * bestT });
  }
  return pts;
}
