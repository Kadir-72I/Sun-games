import rawSpec from '../../../scripts/blender/dust2_spec.json' with { type: 'json' };

export interface Dust2Box {
  id: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  mat: string;
  pen?: number; // 0 = impenetrable, 0.3..0.65 = wallbang multiplier
}

export interface Dust2Ramp {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  axis: 'x' | 'z';
  yStart: number;
  yEnd: number;
  mat: string;
}

export interface Dust2Callout {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Dust2Bombsite {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  center: [number, number, number];
}

export interface Dust2Spawn {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface Dust2NavNode {
  id: number;
  x: number;
  y: number;
  z: number;
  zone: string;
  links: number[];
}

export interface Dust2Spec {
  name: string;
  version: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  floorY: number;
  callouts: Dust2Callout[];
  bombsites: { A: Dust2Bombsite; B: Dust2Bombsite };
  spawns: {
    ct: Dust2Spawn[];
    t: Dust2Spawn[];
    wingman_ct: Dust2Spawn[];
    wingman_t: Dust2Spawn[];
    dm: Dust2Spawn[];
  };
  platforms: Dust2Box[];
  ramps: Dust2Ramp[];
  walls: Dust2Box[];
  wingmanBlockers: Dust2Box[];
  navNodes: Dust2NavNode[];
}

export const DUST2 = rawSpec as unknown as Dust2Spec;

export function getActiveColliders(wingman: boolean): Dust2Box[] {
  return wingman ? [...DUST2.walls, ...DUST2.wingmanBlockers] : DUST2.walls;
}

export function sampleRampHeight(ramp: Dust2Ramp, x: number, z: number): number | null {
  if (x < ramp.x0 || x > ramp.x1 || z < ramp.z0 || z > ramp.z1) return null;
  const t =
    ramp.axis === 'z'
      ? (z - ramp.z0) / Math.max(1e-4, ramp.z1 - ramp.z0)
      : (x - ramp.x0) / Math.max(1e-4, ramp.x1 - ramp.x0);
  return ramp.yStart + (ramp.yEnd - ramp.yStart) * Math.max(0, Math.min(1, t));
}

/**
 * Compute walkable floor elevation beneath (x, z) given the player's current foot height `curY`.
 * Properly respects multi-story bridges (e.g., walking UNDER Catwalk in CT-Spawn vs ON TOP of Catwalk!).
 */
export function getWalkableFloorY(x: number, z: number, curY: number, wingman = false): number {
  const maxStepUp = curY + 0.65;
  let bestY = -10;

  for (const p of DUST2.platforms) {
    if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) {
      if (p.y1 <= maxStepUp && p.y1 > bestY) {
        bestY = p.y1;
      }
    }
  }

  for (const r of DUST2.ramps) {
    const ry = sampleRampHeight(r, x, z);
    if (ry !== null && ry <= maxStepUp + 0.25 && ry > bestY) {
      bestY = ry;
    }
  }

  // Allow standing on top of jumpable crates (like Xbox or B-window step crate!)
  for (const w of getActiveColliders(wingman)) {
    if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) {
      if (w.y1 <= maxStepUp && w.y1 > bestY) {
        bestY = w.y1;
      }
    }
  }

  return bestY > -9 ? bestY : 0;
}

export function getCalloutLabel(x: number, z: number): string {
  for (const c of DUST2.callouts) {
    if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) {
      return c.label;
    }
  }
  return 'DUST II';
}

export function getBombsiteAt(x: number, y: number, z: number): 'A' | 'B' | null {
  for (const key of ['A', 'B'] as const) {
    const b = DUST2.bombsites[key];
    if (
      x >= b.minX &&
      x <= b.maxX &&
      y >= b.minY - 0.6 &&
      y <= b.maxY &&
      z >= b.minZ &&
      z <= b.maxZ
    ) {
      return key;
    }
  }
  return null;
}

export function getSurfaceKind(mat: string): 'stone' | 'wood' | 'metal' {
  if (mat === 'wood_door' || mat === 'wood_crate') return 'wood';
  if (mat === 'metal_prop') return 'metal';
  return 'stone';
}
