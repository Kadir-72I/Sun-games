import { detectGpuTier } from '../../engine/gpuPerf';
import { clamp, TAU } from '../../engine/math';
import { areAtWar, canMoveInto, getRelation, getVisibleArmyProvinceIds } from './engine';
import { RESOURCE_META } from './scenarios';
import type { ImperiumGameState, MapMode, TurnVisualEvent } from './types';
import { getWorldMap, MAP_H, MAP_W } from './worldMap';

export interface MapCamera {
  x: number; // world coord at screen center
  y: number;
  zoom: number;
}

export interface MapRenderOptions {
  state: ImperiumGameState;
  stateVersion?: number; // Monotonic version from ImperiumGame; avoids 2,770-province hashing on pan/zoom!
  camera: MapCamera;
  mapMode: MapMode;
  selectedProvId: string | null;
  hoveredProvId: string | null;
  moveFromProvId: string | null;
  animEvents: TurnVisualEvent[];
  animProgress: number; // 0..1 during turn animation
  timeSec: number;
  peacePreviewAllocations?: Record<string, string>; // provId -> recipientNationId live AoH2 preview!
  cameraShakeX?: number;
  cameraShakeY?: number;
}

interface DynamicEmpireLabel {
  nationId: string;
  name: string;
  displayText: string;
  cx: number;
  cy: number;
  angle: number;
  spanW: number;
  spanH: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface CachedOverlayGeometry {
  ownerSig: string;
  scenarioId: string;
  internalPath: Path2D | null;
  externalPath: Path2D | null;
  playerOuterPath: Path2D | null;
  empireLabels: DynamicEmpireLabel[];
  labelsByNation: Map<string, DynamicEmpireLabel[]>;
  ownerSnapshot: Map<string, string>;
  nameSnapshot: Map<string, string>;
}

interface PrecomputedEdge {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  provA: string;
  provB: string | null; // null = coastline / outer border
}

// Scale offscreen baked map resolution by GPU tier so integrated/low GPUs save ~55% VRAM
// and re-bake >2x faster while dedicated GPUs enjoy crisp 3840x1920 atlas resolution!
function getBakeDimensions(): { w: number; h: number; scaleX: number; scaleY: number } {
  const tier = detectGpuTier(null);
  const w = tier === 'high' ? 3840 : 2560;
  const h = tier === 'high' ? 1920 : 1280;
  return { w, h, scaleX: w / MAP_W, scaleY: h / MAP_H };
}

let cachedProvPaths: Map<string, Path2D> | null = null;
let cachedPrecomputedEdges: PrecomputedEdge[] | null = null;
let cachedCoastPath: Path2D | null = null;
let cachedOverlay: CachedOverlayGeometry | null = null;
let bakedCanvas: HTMLCanvasElement | null = null;
let bakedKey = '';
let diploOverlayCanvas: HTMLCanvasElement | null = null;
let diploOverlayKey = '';
let cachedAtlasGrainCanvas: HTMLCanvasElement | null = null;
let cachedNukeSprite: HTMLCanvasElement | null = null;
let cachedMarchGlowSprite: HTMLCanvasElement | null = null;
let cachedSeaMarchGlowSprite: HTMLCanvasElement | null = null;

// Fast state-version caches so panning/zooming/hovering does ZERO 2,770-city hashing!
let lastSigState: ImperiumGameState | null = null;
let lastSigVersion = -1;
let lastSigPlayerId = '';
let lastSigOwner = '';
let lastSigOcc = 0;

// Cached Fog of War set (eliminates per-frame getVisibleArmyProvinceIds rebuilding!)
let cachedVisKey = '';
let cachedVisSet: Set<string> = new Set();

// Cached toned atlas colors (softens raw neon hexes into rich grand-strategy political colors!)
interface TonedColor {
  r: number;
  g: number;
  b: number;
  hex: string;
}
const tonedColorCache = new Map<string, TonedColor>();
const hexRgbaCache = new Map<string, string>();
const cityTextWidthCache = new Map<string, number>();

// Cached ocean radial gradient per viewport dimensions
let cachedOceanGrad: { w: number; h: number; grad: CanvasGradient } | null = null;

function releaseCanvas(c: HTMLCanvasElement | null): null {
  if (c) {
    c.width = 0;
    c.height = 0;
  }
  return null;
}

/** Releases all offscreen map canvases, Path2D geometries, and lookup caches on game unmount. */
export function disposeWorldMapCache(): void {
  bakedCanvas = releaseCanvas(bakedCanvas);
  bakedKey = '';
  diploOverlayCanvas = releaseCanvas(diploOverlayCanvas);
  diploOverlayKey = '';
  cachedAtlasGrainCanvas = releaseCanvas(cachedAtlasGrainCanvas);
  cachedNukeSprite = releaseCanvas(cachedNukeSprite);
  cachedMarchGlowSprite = releaseCanvas(cachedMarchGlowSprite);
  cachedSeaMarchGlowSprite = releaseCanvas(cachedSeaMarchGlowSprite);
  cachedProvPaths = null;
  cachedPrecomputedEdges = null;
  cachedCoastPath = null;
  cachedOverlay = null;
  lastSigState = null;
  lastSigVersion = -1;
  lastSigPlayerId = '';
  lastSigOwner = '';
  lastSigOcc = 0;
  cachedVisKey = '';
  cachedVisSet = new Set();
  cachedOceanGrad = null;
  tonedColorCache.clear();
  hexRgbaCache.clear();
  cityTextWidthCache.clear();
}

function getNukeGlowSprite(): HTMLCanvasElement | null {
  if (cachedNukeSprite) return cachedNukeSprite;
  if (typeof document === 'undefined') return null;
  const sz = 128;
  const c = document.createElement('canvas');
  c.width = sz;
  c.height = sz;
  const g = c.getContext('2d');
  if (!g) return null;
  const half = sz * 0.5;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.28, '#fef9c3');
  grad.addColorStop(0.62, '#f97316');
  grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, sz, sz);
  cachedNukeSprite = c;
  return c;
}

function getMarchGlowSprite(isSea: boolean): HTMLCanvasElement | null {
  if (isSea && cachedSeaMarchGlowSprite) return cachedSeaMarchGlowSprite;
  if (!isSea && cachedMarchGlowSprite) return cachedMarchGlowSprite;
  if (typeof document === 'undefined') return null;
  const sz = 64;
  const c = document.createElement('canvas');
  c.width = sz;
  c.height = sz;
  const g = c.getContext('2d');
  if (!g) return null;
  const half = sz * 0.5;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  if (isSea) {
    grad.addColorStop(0, 'rgba(125, 211, 252, 0.72)');
    grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.28)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  } else {
    grad.addColorStop(0, 'rgba(253, 224, 71, 0.65)');
    grad.addColorStop(0.5, 'rgba(212, 163, 81, 0.24)');
    grad.addColorStop(1, 'rgba(212, 163, 81, 0)');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, sz, sz);
  if (isSea) cachedSeaMarchGlowSprite = c;
  else cachedMarchGlowSprite = c;
  return c;
}

function formatCompactTroops(n: number): string {
  if (n >= 100_000) return `${Math.round(n / 1000)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return `${Math.round(n)}`;
}

/**
 * Harmonizes nation hex colors into a balanced AoH3/EU4 grand-strategy atlas palette:
 * tones down harsh neon saturation slightly while preserving crisp country legibility.
 */
function toneAtlasColor(hex: string): TonedColor {
  const hit = tonedColorCache.get(hex);
  if (hit) return hit;
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    const fb = { r: 100, g: 116, b: 139, hex: '#64748b' };
    tonedColorCache.set(hex, fb);
    return fb;
  }
  const r0 = parseInt(clean.slice(0, 2), 16);
  const g0 = parseInt(clean.slice(2, 4), 16);
  const b0 = parseInt(clean.slice(4, 6), 16);

  // Pull ~18% toward warm slate-parchment neutral to avoid harsh neon glare
  const lum = r0 * 0.299 + g0 * 0.587 + b0 * 0.114;
  const satMix = 0.82;
  const r1 = r0 * satMix + lum * (1 - satMix);
  const g1 = g0 * satMix + lum * (1 - satMix);
  const b1 = b0 * satMix + lum * (1 - satMix);

  // Slightly deepen overly bright colors so borders and white/gold labels pop cleanly
  const shade = lum > 175 ? 0.88 : 0.94;
  const r = clamp(Math.round(r1 * shade), 24, 232);
  const g = clamp(Math.round(g1 * shade), 28, 228);
  const b = clamp(Math.round(b1 * shade), 34, 232);
  const tonedHex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  const res = { r, g, b, hex: tonedHex };
  if (tonedColorCache.size < 1024) tonedColorCache.set(hex, res);
  return res;
}

function hexToRgba(hex: string, alpha: number, tone = false): string {
  const key = `${tone ? 't' : 'r'}|${hex}|${alpha}`;
  const hit = hexRgbaCache.get(key);
  if (hit) return hit;
  if (tone) {
    const c = toneAtlasColor(hex);
    const val = `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha})`;
    if (hexRgbaCache.size < 4096) hexRgbaCache.set(key, val);
    return val;
  }
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(148, 163, 184, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const val = `rgba(${r}, ${g}, ${b}, ${alpha})`;
  if (hexRgbaCache.size < 4096) hexRgbaCache.set(key, val);
  return val;
}

/** Procedural subtle atlas paper/relief texture built ONCE on a 256x256 offscreen canvas */
function getAtlasGrainCanvas(): HTMLCanvasElement | null {
  if (cachedAtlasGrainCanvas) return cachedAtlasGrainCanvas;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  if (!g) return null;

  const img = g.createImageData(256, 256);
  const data = img.data;
  // Deterministic PRNG for clean, repeatable parchment/relief grain
  let seed = 133791;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
      const wave =
        Math.sin(x * 0.098 + Math.cos(y * 0.073) * 1.4) * 14 +
        Math.cos(y * 0.098 - Math.sin(x * 0.073) * 1.2) * 12;
      const grain = (rand() - 0.5) * 34;
      const v = clamp(Math.round(128 + wave + grain), 72, 188);
      data[idx] = v;
      data[idx + 1] = clamp(v - 2, 68, 184);
      data[idx + 2] = clamp(v - 8, 62, 178);
      data[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  cachedAtlasGrainCanvas = c;
  return c;
}

function getProvincePath(provId: string): Path2D | null {
  if (typeof Path2D === 'undefined') return null;
  if (!cachedProvPaths) {
    cachedProvPaths = new Map<string, Path2D>();
    const { provinces } = getWorldMap();
    for (let p = 0; p < provinces.length; p++) {
      const geo = provinces[p];
      if (geo.isSea) continue;
      const path = new Path2D();
      for (let r = 0; r < geo.rings.length; r++) {
        const ring = geo.rings[r];
        for (let i = 0; i < ring.length; i++) {
          const [rx, ry] = ring[i];
          if (i === 0) path.moveTo(rx, ry);
          else path.lineTo(rx, ry);
        }
        path.closePath();
      }
      cachedProvPaths.set(geo.id, path);
    }
  }
  return cachedProvPaths.get(provId) ?? null;
}

function isPointInGeoRings(px: number, py: number, rings: [number, number][][]): boolean {
  for (let ri = 0; ri < rings.length; ri++) {
    const ring = rings[ri];
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0];
      const yi = ring[i][1];
      const xj = ring[j][0];
      const yj = ring[j][1];
      const intersect =
        yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
      if (intersect) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

/**
 * Precomputes the static edge topology of all 2,770 world provinces ONCE per session,
 * plus a single cached coastline Path2D for instant coastal shallow-water glow!
 */
function getPrecomputedEdges(): PrecomputedEdge[] {
  if (cachedPrecomputedEdges) return cachedPrecomputedEdges;
  const { provinces } = getWorldMap();
  const edgeMap = new Map<string, PrecomputedEdge>();
  const q = (v: number) => Math.round(v * 2);

  const CELL = 40;
  const grid = new Map<number, number[]>();
  const addGrid = (cx: number, cy: number, idx: number) => {
    const k = (cx << 12) ^ cy;
    let arr = grid.get(k);
    if (!arr) {
      arr = [];
      grid.set(k, arr);
    }
    arr.push(idx);
  };

  for (let p = 0; p < provinces.length; p++) {
    const geo = provinces[p];
    if (geo.isSea) continue;
    const [b0, b1, b2, b3] = geo.bounds;
    const c0 = Math.floor((b0 - 4) / CELL);
    const c1 = Math.floor((b2 + 4) / CELL);
    const r0 = Math.floor((b1 - 4) / CELL);
    const r1 = Math.floor((b3 + 4) / CELL);
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        addGrid(cx, cy, p);
      }
    }

    const provId = geo.id;
    for (let r = 0; r < geo.rings.length; r++) {
      const ring = geo.rings[r];
      const len = ring.length;
      for (let i = 0; i < len; i++) {
        const [x0, y0] = ring[i];
        const [x1, y1] = ring[(i + 1) % len];
        if (Math.abs(x1 - x0) + Math.abs(y1 - y0) < 0.4) continue;
        const ax = q(x0);
        const ay = q(y0);
        const bx = q(x1);
        const by = q(y1);
        const key =
          ax < bx || (ax === bx && ay <= by)
            ? `${ax},${ay}|${bx},${by}`
            : `${bx},${by}|${ax},${ay}`;
        const prev = edgeMap.get(key);
        if (!prev) {
          edgeMap.set(key, { x0, y0, x1, y1, provA: provId, provB: null });
        } else if (prev.provB === null && prev.provA !== provId) {
          prev.provB = provId;
        }
      }
    }
  }

  const allEdges = Array.from(edgeMap.values());
  const offsets = [0.75, -0.75, 2.2, -2.2];
  const coastPath = typeof Path2D !== 'undefined' ? new Path2D() : null;

  for (let i = 0; i < allEdges.length; i++) {
    const e = allEdges[i];
    if (e.provB !== null) continue;
    const dx = e.x1 - e.x0;
    const dy = e.y1 - e.y0;
    const len = Math.hypot(dx, dy);
    if (len < 0.1) continue;
    const nx = -dy / len;
    const ny = dx / len;
    const mx = (e.x0 + e.x1) * 0.5;
    const my = (e.y0 + e.y1) * 0.5;

    const bucket = grid.get((Math.floor(mx / CELL) << 12) ^ Math.floor(my / CELL));
    if (bucket && bucket.length > 1) {
      let foundNeighbor: string | null = null;
      for (let oi = 0; oi < offsets.length && !foundNeighbor; oi++) {
        const px = mx + nx * offsets[oi];
        const py = my + ny * offsets[oi];
        for (let bi = 0; bi < bucket.length; bi++) {
          const cand = provinces[bucket[bi]];
          if (cand.id === e.provA) continue;
          const [b0, b1, b2, b3] = cand.bounds;
          if (px < b0 || px > b2 || py < b1 || py > b3) continue;
          if (isPointInGeoRings(px, py, cand.rings)) {
            foundNeighbor = cand.id;
            break;
          }
        }
      }
      if (foundNeighbor) {
        e.provB = foundNeighbor;
      }
    }

    if (e.provB === null && coastPath) {
      coastPath.moveTo(e.x0, e.y0);
      coastPath.lineTo(e.x1, e.y1);
    }
  }

  cachedCoastPath = coastPath;
  cachedPrecomputedEdges = allEdges;
  return cachedPrecomputedEdges;
}

function getStateSignatures(
  state: ImperiumGameState,
  stateVersion?: number,
): { ownerSig: string; occSig: number } {
  if (
    stateVersion !== undefined &&
    state === lastSigState &&
    stateVersion === lastSigVersion &&
    state.playerNationId === lastSigPlayerId
  ) {
    return { ownerSig: lastSigOwner, occSig: lastSigOcc };
  }

  const { provinces } = getWorldMap();
  let hOwn = 2166136261;
  let hOcc = 2166136261;
  for (let i = 0; i < provinces.length; i++) {
    const ps = state.provinces[provinces[i].id];
    if (!ps) continue;
    const owner = ps.ownerId;
    for (let j = 0; j < owner.length; j++) {
      hOwn ^= owner.charCodeAt(j);
      hOwn = Math.imul(hOwn, 16777619);
    }
    hOwn ^= 59;

    if (ps.controllerId !== owner) {
      hOcc ^= i + 1;
      hOcc = Math.imul(hOcc, 16777619);
      const ctrl = ps.controllerId;
      for (let j = 0; j < ctrl.length; j++) {
        hOcc ^= ctrl.charCodeAt(j);
        hOcc = Math.imul(hOcc, 16777619);
      }
    }
  }

  const pName = state.nations[state.playerNationId]?.name ?? '';
  const ownerSig = `${state.scenarioId}|${state.playerNationId}|${pName}|${hOwn >>> 0}`;
  const occSig = hOcc >>> 0;

  if (stateVersion !== undefined) {
    lastSigState = state;
    lastSigVersion = stateVersion;
    lastSigPlayerId = state.playerNationId;
    lastSigOwner = ownerSig;
    lastSigOcc = occSig;
  }

  return { ownerSig, occSig };
}

function getCachedVisibleArmies(
  state: ImperiumGameState,
  ownerSig: string,
  occSig: number,
): Set<string> {
  const player = state.nations[state.playerNationId];
  const spyLen = player?.spyTargetIds?.length ?? 0;
  const key = `${ownerSig}|${occSig}|T${state.turn}|O${state.pendingOrders.length}|S${spyLen}`;
  if (key === cachedVisKey) return cachedVisSet;
  cachedVisKey = key;
  cachedVisSet = getVisibleArmyProvinceIds(state, state.playerNationId);
  return cachedVisSet;
}

function formatCartographicName(upperName: string): string {
  if (upperName.length <= 10) return upperName.split('').join('\u200A');
  return upperName;
}

/** Computes dynamic cartographic labels for a single nation's contiguous components */
function computeNationLabels(
  state: ImperiumGameState,
  nationId: string,
  ownedIds: string[],
): DynamicEmpireLabel[] {
  const nation = state.nations[nationId];
  if (!nation || nation.eliminated || ownedIds.length === 0) return [];
  const { byId } = getWorldMap();
  const ownedSet = new Set(ownedIds);
  const visited = new Set<string>();
  const out: DynamicEmpireLabel[] = [];

  for (let sIdx = 0; sIdx < ownedIds.length; sIdx++) {
    const startId = ownedIds[sIdx];
    if (visited.has(startId)) continue;
    const comp: string[] = [];
    const queue: string[] = [startId];
    let head = 0;
    visited.add(startId);

    while (head < queue.length) {
      const cur = queue[head++];
      comp.push(cur);
      const curGeo = byId[cur];
      if (!curGeo) continue;
      for (let ni = 0; ni < curGeo.neighbors.length; ni++) {
        const nid = curGeo.neighbors[ni];
        if (!ownedSet.has(nid) || visited.has(nid)) continue;
        const nGeo = byId[nid];
        if (!nGeo) continue;
        const isLongSea =
          curGeo.seaNeighbors.includes(nid) &&
          Math.hypot(curGeo.center[0] - nGeo.center[0], curGeo.center[1] - nGeo.center[1]) > 240;
        if (!isLongSea) {
          visited.add(nid);
          queue.push(nid);
        }
      }
    }

    let sumArea = 0;
    let sumX = 0;
    let sumY = 0;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;

    for (let ci = 0; ci < comp.length; ci++) {
      const g = byId[comp[ci]];
      if (!g) continue;
      const w = Math.max(10, g.area);
      sumArea += w;
      sumX += g.center[0] * w;
      sumY += g.center[1] * w;
      if (g.bounds[0] < minX) minX = g.bounds[0];
      if (g.bounds[1] < minY) minY = g.bounds[1];
      if (g.bounds[2] > maxX) maxX = g.bounds[2];
      if (g.bounds[3] > maxY) maxY = g.bounds[3];
    }

    if (sumArea < 40) continue;
    let cx = sumX / sumArea;
    let cy = sumY / sumArea;

    const isPointInComponent = (px: number, py: number) => {
      for (let ci = 0; ci < comp.length; ci++) {
        const g = byId[comp[ci]];
        if (!g) continue;
        const [b0, b1, b2, b3] = g.bounds;
        if (px < b0 || px > b2 || py < b1 || py > b3) continue;
        if (isPointInGeoRings(px, py, g.rings)) return true;
      }
      return false;
    };

    if (!isPointInComponent(cx, cy)) {
      let bestCity = byId[comp[0]];
      let bestScore = Infinity;
      for (let ci = 0; ci < comp.length; ci++) {
        const g = byId[comp[ci]];
        if (!g) continue;
        const d =
          Math.hypot(g.center[0] - cx, g.center[1] - cy) /
          Math.max(1, Math.sqrt(g.area) * 0.1);
        if (d < bestScore) {
          bestScore = d;
          bestCity = g;
        }
      }
      if (bestCity) {
        cx = bestCity.center[0];
        cy = bestCity.center[1];
      }
    }

    let angle = 0;
    if (comp.length >= 2) {
      let covXX = 0,
        covYY = 0,
        covXY = 0;
      for (let ci = 0; ci < comp.length; ci++) {
        const g = byId[comp[ci]];
        if (!g) continue;
        const w = Math.max(10, g.area);
        const dx = g.center[0] - cx;
        const dy = g.center[1] - cy;
        covXX += w * dx * dx;
        covYY += w * dy * dy;
        covXY += w * dx * dy;
      }
      const rawAngle = 0.5 * Math.atan2(2 * covXY, covXX - covYY);
      let deg = (rawAngle * 180) / Math.PI;
      if (deg > 90) deg -= 180;
      if (deg < -90) deg += 180;
      if (Math.abs(deg) <= 36) {
        angle = (clamp(deg, -24, 24) * Math.PI) / 180;
      }
    }

    const upper = nation.name.toLocaleUpperCase('tr-TR');
    out.push({
      nationId,
      name: upper,
      displayText: formatCartographicName(upper),
      cx,
      cy,
      angle,
      spanW: Math.max(20, maxX - minX),
      spanH: Math.max(16, maxY - minY),
      minX,
      minY,
      maxX,
      maxY,
    });
  }

  return out;
}

/**
 * Incremental Overlay Geometry:
 * When provinces change hands, ONLY recomputes BFS + covariance labels for the
 * dirty nations (old owner + new owner + renamed nations) instead of all 180+ nations!
 */
function getOverlayGeometry(state: ImperiumGameState, ownerSig: string): CachedOverlayGeometry {
  if (cachedOverlay && cachedOverlay.ownerSig === ownerSig) {
    return cachedOverlay;
  }

  const edges = getPrecomputedEdges();
  const hasPath2D = typeof Path2D !== 'undefined';
  const internalPath = hasPath2D ? new Path2D() : null;
  const externalPath = hasPath2D ? new Path2D() : null;
  const playerOuterPath = hasPath2D ? new Path2D() : null;

  if (internalPath && externalPath && playerOuterPath) {
    const playerId = state.playerNationId;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const ownA = state.provinces[e.provA]?.ownerId;
      if (!ownA) continue;
      const ownB = e.provB ? state.provinces[e.provB]?.ownerId : null;

      if (ownB && ownA === ownB) {
        internalPath.moveTo(e.x0, e.y0);
        internalPath.lineTo(e.x1, e.y1);
      } else {
        externalPath.moveTo(e.x0, e.y0);
        externalPath.lineTo(e.x1, e.y1);
        if (ownA === playerId || ownB === playerId) {
          playerOuterPath.moveTo(e.x0, e.y0);
          playerOuterPath.lineTo(e.x1, e.y1);
        }
      }
    }
  }

  const canIncremental =
    cachedOverlay !== null && cachedOverlay.scenarioId === state.scenarioId;

  const ownerSnapshot = new Map<string, string>();
  const nameSnapshot = new Map<string, string>();
  const dirtyNationIds = new Set<string>();
  const provsByOwner: Record<string, string[]> = {};

  for (const p of Object.values(state.provinces)) {
    if (p.isSea) continue;
    ownerSnapshot.set(p.id, p.ownerId);
    let arr = provsByOwner[p.ownerId];
    if (!arr) {
      arr = [];
      provsByOwner[p.ownerId] = arr;
    }
    arr.push(p.id);
    if (canIncremental) {
      const prevOwner = cachedOverlay!.ownerSnapshot.get(p.id);
      if (prevOwner !== p.ownerId) {
        if (prevOwner) dirtyNationIds.add(prevOwner);
        dirtyNationIds.add(p.ownerId);
      }
    }
  }

  for (const n of Object.values(state.nations)) {
    nameSnapshot.set(n.id, n.name);
    if (canIncremental) {
      const prevName = cachedOverlay!.nameSnapshot.get(n.id);
      if (prevName !== n.name || (n.eliminated && cachedOverlay!.labelsByNation.has(n.id))) {
        dirtyNationIds.add(n.id);
      }
    }
  }

  let labelsByNation: Map<string, DynamicEmpireLabel[]>;
  if (canIncremental && dirtyNationIds.size < 40) {
    labelsByNation = new Map(cachedOverlay!.labelsByNation);
    for (const nid of dirtyNationIds) {
      const ownedIds = provsByOwner[nid] ?? [];
      const nextLabels = computeNationLabels(state, nid, ownedIds);
      if (nextLabels.length > 0) labelsByNation.set(nid, nextLabels);
      else labelsByNation.delete(nid);
    }
  } else {
    labelsByNation = new Map();
    for (const [nid, ownedIds] of Object.entries(provsByOwner)) {
      const nextLabels = computeNationLabels(state, nid, ownedIds);
      if (nextLabels.length > 0) labelsByNation.set(nid, nextLabels);
    }
  }

  const empireLabels: DynamicEmpireLabel[] = [];
  for (const list of labelsByNation.values()) {
    for (let i = 0; i < list.length; i++) empireLabels.push(list[i]);
  }

  cachedOverlay = {
    ownerSig,
    scenarioId: state.scenarioId,
    internalPath,
    externalPath,
    playerOuterPath,
    empireLabels,
    labelsByNation,
    ownerSnapshot,
    nameSnapshot,
  };
  return cachedOverlay;
}

/**
 * Bake ALL 2,770 colored provinces, coastal glow, inner border glow, occupation stripes,
 * border hierarchy, and subtle atlas relief grain onto a GPU-friendly 3840x1920 offscreen
 * canvas ONCE per ownership/mode change!
 *
 * CRITICAL PERF FIX:
 * - In `diplomacy` mode, we bake a static muted base ONCE (NOT keyed on diploFocusId!)
 *   and draw ONLY the relevant diplomatic nations live on top in <0.5ms!
 * - In `economy` / `unrest` / `devastation`, we only re-bake when `state.turn` changes!
 */
function ensureBakedMapLayer(
  state: ImperiumGameState,
  mapMode: MapMode,
  overlay: CachedOverlayGeometry,
  occSig: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const { w: bakeW, h: bakeH, scaleX, scaleY } = getBakeDimensions();
  const bakeMode = mapMode === 'diplomacy' ? 'diplomacy_base' : mapMode;
  const dynamicTurnKey =
    mapMode === 'economy' || mapMode === 'unrest' || mapMode === 'devastation'
      ? `|T${state.turn}`
      : '';
  const nextKey = `${overlay.ownerSig}|${bakeMode}|O${occSig}${dynamicTurnKey}|${bakeW}x${bakeH}`;

  if (bakedCanvas && bakedKey === nextKey) {
    return bakedCanvas;
  }

  if (!bakedCanvas) {
    bakedCanvas = document.createElement('canvas');
  }
  if (bakedCanvas.width !== bakeW || bakedCanvas.height !== bakeH) {
    bakedCanvas.width = bakeW;
    bakedCanvas.height = bakeH;
  }

  const bctx = bakedCanvas.getContext('2d');
  if (!bctx) return null;

  bctx.clearRect(0, 0, bakeW, bakeH);
  bctx.save();
  bctx.scale(scaleX, scaleY);

  // A. Soft Shallow-Water Coastal Glow (drawn ONCE behind continents!)
  getPrecomputedEdges();
  if (cachedCoastPath) {
    bctx.lineJoin = 'round';
    bctx.lineCap = 'round';
    bctx.strokeStyle = 'rgba(56, 189, 248, 0.13)';
    bctx.lineWidth = 11.5;
    bctx.stroke(cachedCoastPath);
    bctx.strokeStyle = 'rgba(125, 211, 252, 0.16)';
    bctx.lineWidth = 4.2;
    bctx.stroke(cachedCoastPath);
  }

  const { provinces } = getWorldMap();

  for (let i = 0; i < provinces.length; i++) {
    const geo = provinces[i];
    if (geo.isSea) continue;
    const ps = state.provinces[geo.id];
    if (!ps) continue;
    const p2d = getProvincePath(geo.id);
    if (!p2d) continue;

    const owner = state.nations[ps.ownerId];
    const controller = state.nations[ps.controllerId];

    let fillColor = owner?.color ?? '#334155';
    let fillAlpha = 0.82;
    let useAtlasTone = false;

    if (mapMode === 'political') {
      fillColor = owner?.color ?? '#334155';
      fillAlpha = ps.ownerId === state.playerNationId ? 0.9 : 0.78;
      useAtlasTone = true;
    } else if (mapMode === 'diplomacy') {
      // Neutral muted base; diplomatic highlights are drawn dynamically on top without re-baking!
      fillColor = '#2b3648';
      fillAlpha = 0.64;
    } else if (mapMode === 'economy') {
      const ratio = clamp(ps.economy / 900, 0, 1);
      fillColor = ratio > 0.65 ? '#f59e0b' : ratio > 0.32 ? '#ea580c' : '#334155';
      fillAlpha = 0.52 + ratio * 0.42;
    } else if (mapMode === 'population') {
      const popRatio = clamp(Math.log10(Math.max(10_000, ps.population) / 10_000) / 3.5, 0, 1);
      fillColor =
        popRatio > 0.65 ? '#10b981' : popRatio > 0.35 ? '#0ea5e9' : popRatio > 0.15 ? '#6366f1' : '#334155';
      fillAlpha = 0.52 + popRatio * 0.42;
    } else if (mapMode === 'unrest') {
      if (ps.unrest > 45) {
        fillColor = '#dc2626';
        fillAlpha = 0.84;
      } else if (ps.assimilation < 85) {
        fillColor = '#d97706';
        fillAlpha = 0.76;
      } else {
        fillColor = '#059669';
        fillAlpha = 0.65;
      }
    } else if (mapMode === 'resources') {
      fillColor = RESOURCE_META[geo.resource]?.color ?? '#475569';
      fillAlpha = geo.resource === 'uranium' || geo.resource === 'oil' || geo.resource === 'gold' ? 0.88 : 0.72;
    } else if (mapMode === 'devastation') {
      const dev = ps.devastation ?? 0;
      if (dev >= 45) {
        fillColor = '#dc2626';
        fillAlpha = 0.9;
      } else if (dev >= 12) {
        fillColor = '#ea580c';
        fillAlpha = 0.82;
      } else if (ps.development >= 5) {
        fillColor = '#059669';
        fillAlpha = 0.82;
      } else {
        fillColor = '#1e293b';
        fillAlpha = 0.62;
      }
    }

    bctx.fillStyle = hexToRgba(fillColor, fillAlpha, useAtlasTone);
    bctx.fill(p2d);

    // Bake wartime occupation diagonal stripes directly onto static layer
    if (mapMode !== 'diplomacy' && ps.controllerId !== ps.ownerId && controller) {
      const [b0, b1, b2, b3] = geo.bounds;
      bctx.save();
      bctx.clip(p2d);
      bctx.strokeStyle = hexToRgba(controller.color, 0.92, true);
      bctx.lineWidth = 2.6;
      bctx.beginPath();
      for (let x = b0 - (b3 - b1); x < b2 + (b3 - b1); x += 8) {
        bctx.moveTo(x, b1);
        bctx.lineTo(x + (b3 - b1), b3);
      }
      bctx.stroke();
      bctx.restore();
    }
  }

  // B. Subtle Atlas Relief / Parchment Grain Texture (single pass over land only via source-atop!)
  const grain = getAtlasGrainCanvas();
  if (grain) {
    const pat = bctx.createPattern(grain, 'repeat');
    if (pat) {
      bctx.save();
      bctx.globalCompositeOperation = 'source-atop';
      bctx.globalAlpha = 0.075;
      bctx.fillStyle = pat;
      bctx.fillRect(0, 0, MAP_W, MAP_H);
      bctx.restore();
    }
  }

  // C. AoH3 Border Hierarchy: Ultra-fine internal city lines + Inner Border Shadow + Crisp National Borders!
  bctx.lineCap = 'round';
  bctx.lineJoin = 'round';
  if (overlay.internalPath) {
    bctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    bctx.lineWidth = 0.65;
    bctx.stroke(overlay.internalPath);
  }
  if (overlay.externalPath) {
    // Soft dark inner-border depth halo (gives countries sculpted AoH3/EU4 edges!)
    bctx.strokeStyle = 'rgba(4, 9, 20, 0.34)';
    bctx.lineWidth = 4.6;
    bctx.stroke(overlay.externalPath);
    // Crisp national border core
    bctx.strokeStyle = 'rgba(6, 11, 24, 0.95)';
    bctx.lineWidth = 1.9;
    bctx.stroke(overlay.externalPath);
  }
  if (mapMode === 'political' && overlay.playerOuterPath) {
    // Crisp, refined 1.35px brass-gold hairline accent (zero yellow blobbing on Aegean islands!)
    bctx.strokeStyle = 'rgba(212, 163, 81, 0.88)';
    bctx.lineWidth = 1.35;
    bctx.stroke(overlay.playerOuterPath);
  }

  bctx.restore();
  bakedKey = nextKey;
  return bakedCanvas;
}

/**
 * Caches Diplomacy map-mode colored provinces onto a dedicated offscreen overlay canvas
 * keyed by (diploFocusId, stateVersion) so panning/zooming/hovering draws ONE blit instead
 * of live-filling 2,770 Path2Ds every frame!
 */
function ensureDiploOverlayLayer(
  state: ImperiumGameState,
  diploFocusId: string,
  ownerSig: string,
  stateVersion?: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const { w: bakeW, h: bakeH, scaleX, scaleY } = getBakeDimensions();
  const verKey =
    stateVersion !== undefined
      ? `V${stateVersion}`
      : `${ownerSig}|T${state.turn}|W${state.wars.length}`;
  const nextKey = `${diploFocusId}|${verKey}|${bakeW}x${bakeH}`;
  if (diploOverlayCanvas && diploOverlayKey === nextKey) {
    return diploOverlayCanvas;
  }

  if (!diploOverlayCanvas) {
    diploOverlayCanvas = document.createElement('canvas');
  }
  if (diploOverlayCanvas.width !== bakeW || diploOverlayCanvas.height !== bakeH) {
    diploOverlayCanvas.width = bakeW;
    diploOverlayCanvas.height = bakeH;
  }
  const dctx = diploOverlayCanvas.getContext('2d');
  if (!dctx) return null;

  dctx.clearRect(0, 0, bakeW, bakeH);
  dctx.save();
  dctx.scale(scaleX, scaleY);

  const diploColors = new Map<string, string>();
  diploColors.set(diploFocusId, 'rgba(16, 185, 129, 0.84)'); // Self = Emerald
  for (let i = 0; i < state.wars.length; i++) {
    const wr = state.wars[i];
    if (wr.attackerId === diploFocusId) diploColors.set(wr.defenderId, 'rgba(239, 68, 68, 0.85)');
    else if (wr.defenderId === diploFocusId) diploColors.set(wr.attackerId, 'rgba(239, 68, 68, 0.85)');
  }
  for (const [rk, rel] of Object.entries(state.relations)) {
    const [aId, bId] = rk.split('|');
    if (aId !== diploFocusId && bId !== diploFocusId) continue;
    const other = aId === diploFocusId ? bId : aId;
    if (diploColors.has(other)) continue;
    if (rel.allied) {
      diploColors.set(other, 'rgba(56, 189, 248, 0.82)');
    } else if (
      rel.truceUntilTurn > state.turn ||
      rel.nonAggressionUntilTurn > state.turn ||
      (rel.tradePactUntilTurn ?? 0) >= state.turn
    ) {
      diploColors.set(other, 'rgba(251, 191, 36, 0.72)');
    }
  }
  for (const other of Object.values(state.nations)) {
    if (other.eliminated || diploColors.has(other.id)) continue;
    if (other.vassalOf === diploFocusId || other.puppetOf === diploFocusId) {
      diploColors.set(other.id, 'rgba(167, 139, 250, 0.8)');
    }
  }

  const { provinces } = getWorldMap();
  dctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  dctx.lineWidth = 0.75;
  for (let i = 0; i < provinces.length; i++) {
    const geo = provinces[i];
    if (geo.isSea) continue;
    const ps = state.provinces[geo.id];
    if (!ps) continue;
    const col = diploColors.get(ps.ownerId);
    if (!col) continue;
    const p2d = getProvincePath(geo.id);
    if (!p2d) continue;
    dctx.fillStyle = col;
    dctx.fill(p2d);
    dctx.stroke(p2d);
  }

  dctx.restore();
  diploOverlayKey = nextKey;
  return diploOverlayCanvas;
}

export function worldToScreen(
  wx: number,
  wy: number,
  cam: MapCamera,
  viewW: number,
  viewH: number,
): [number, number] {
  return [(wx - cam.x) * cam.zoom + viewW * 0.5, (wy - cam.y) * cam.zoom + viewH * 0.5];
}

export function screenToWorld(
  sx: number,
  sy: number,
  cam: MapCamera,
  viewW: number,
  viewH: number,
): [number, number] {
  return [(sx - viewW * 0.5) / cam.zoom + cam.x, (sy - viewH * 0.5) / cam.zoom + cam.y];
}

function measureCityTextCached(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSizeWorld: number,
  bold: boolean,
): number {
  const key = `${bold ? 'b' : 'r'}|${text}`;
  let baseW = cityTextWidthCache.get(key);
  if (baseW === undefined) {
    ctx.font = `${bold ? '700' : '600'} 10px "Inter", sans-serif`;
    baseW = ctx.measureText(text).width;
    if (cityTextWidthCache.size < 4096) cityTextWidthCache.set(key, baseW);
  }
  return baseW * (fontSizeWorld * 0.1);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export function renderWorldMap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: MapRenderOptions,
): void {
  const {
    state,
    stateVersion,
    camera,
    mapMode,
    selectedProvId,
    hoveredProvId,
    moveFromProvId,
    animEvents,
    animProgress,
    timeSec,
    peacePreviewAllocations,
    cameraShakeX = 0,
    cameraShakeY = 0,
  } = opts;
  const { provinces, byId, seaLanes } = getWorldMap();
  const { ownerSig, occSig } = getStateSignatures(state, stateVersion);
  const overlay = getOverlayGeometry(state, ownerSig);

  const diploFocusId =
    selectedProvId && state.provinces[selectedProvId] && !state.provinces[selectedProvId].isSea
      ? state.provinces[selectedProvId].ownerId
      : state.playerNationId;

  const baked = ensureBakedMapLayer(state, mapMode, overlay, occSig);

  const invZoom = 1 / camera.zoom;
  const padW = 70 * invZoom;
  const viewMinX = camera.x - w * 0.5 * invZoom - padW;
  const viewMaxX = camera.x + w * 0.5 * invZoom + padW;
  const viewMinY = camera.y - h * 0.5 * invZoom - padW;
  const viewMaxY = camera.y + h * 0.5 * invZoom + padW;

  // 1. Deep Imperial Ocean Depth Gradient (cached per viewport)
  if (!cachedOceanGrad || cachedOceanGrad.w !== w || cachedOceanGrad.h !== h) {
    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.44,
      40,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.88,
    );
    grad.addColorStop(0, '#0f203d');
    grad.addColorStop(0.55, '#091429');
    grad.addColorStop(1, '#040915');
    cachedOceanGrad = { w, h, grad };
  }
  ctx.fillStyle = cachedOceanGrad.grad;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.5 + cameraShakeX, h * 0.5 + cameraShakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // 2. Subtle Atlas Graticule (culled, single stroke)
  ctx.strokeStyle = 'rgba(148, 184, 232, 0.065)';
  ctx.lineWidth = invZoom;
  ctx.beginPath();
  const startX = Math.max(0, Math.floor(viewMinX / 240) * 240);
  const endX = Math.min(MAP_W, Math.ceil(viewMaxX / 240) * 240);
  const startY = Math.max(0, Math.floor(viewMinY / 240) * 240);
  const endY = Math.min(MAP_H, Math.ceil(viewMaxY / 240) * 240);
  for (let x = startX; x <= endX; x += 240) {
    ctx.moveTo(x, startY);
    ctx.lineTo(x, endY);
  }
  for (let y = startY; y <= endY; y += 240) {
    ctx.moveTo(startX, y);
    ctx.lineTo(endX, y);
  }
  ctx.stroke();

  // 3. Sea Lanes (culled & batched)
  const normalSea: [number, number, number, number, number, number][] = [];
  const highSea: [number, number, number, number, number, number][] = [];
  for (let i = 0; i < seaLanes.length; i++) {
    const [aId, bId] = seaLanes[i];
    const a = byId[aId];
    const b = byId[bId];
    if (!a || !b) continue;
    const ax = a.center[0];
    const ay = a.center[1];
    const bx = b.center[0];
    const by = b.center[1];
    if (Math.abs(ax - bx) > MAP_W * 0.55) continue;
    if (
      (ax < viewMinX && bx < viewMinX) ||
      (ax > viewMaxX && bx > viewMaxX) ||
      (ay < viewMinY && by < viewMinY) ||
      (ay > viewMaxY && by > viewMaxY)
    ) {
      continue;
    }
    const mx = (ax + bx) * 0.5;
    const my = (ay + by) * 0.5 - 24;
    if (
      selectedProvId === aId ||
      selectedProvId === bId ||
      moveFromProvId === aId ||
      moveFromProvId === bId
    ) {
      highSea.push([ax, ay, mx, my, bx, by]);
    } else {
      normalSea.push([ax, ay, mx, my, bx, by]);
    }
  }
  if (normalSea.length > 0 || highSea.length > 0) {
    ctx.setLineDash([6 * invZoom, 6 * invZoom]);
    if (normalSea.length > 0) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = invZoom;
      ctx.beginPath();
      for (let i = 0; i < normalSea.length; i++) {
        const s = normalSea[i];
        ctx.moveTo(s[0], s[1]);
        ctx.quadraticCurveTo(s[2], s[3], s[4], s[5]);
      }
      ctx.stroke();
    }
    if (highSea.length > 0) {
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
      ctx.lineWidth = 2.2 * invZoom;
      ctx.beginPath();
      for (let i = 0; i < highSea.length; i++) {
        const s = highSea[i];
        ctx.moveTo(s[0], s[1]);
        ctx.quadraticCurveTo(s[2], s[3], s[4], s[5]);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // 4. HYBRID LOD RENDERING + FAST DIPLOMACY OVERLAY (Zero full re-bake on diplomacy click!)
  if (baked) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(baked, 0, 0, MAP_W, MAP_H);
  }

  // Cached Diplomacy Overlay: single offscreen blit keyed by (diploFocusId, stateVersion)!
  if (mapMode === 'diplomacy') {
    const diploLayer = ensureDiploOverlayLayer(state, diploFocusId, ownerSig, stateVersion);
    if (diploLayer) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(diploLayer, 0, 0, MAP_W, MAP_H);
    }
  } else if (camera.zoom >= 3.4) {
    // High-zoom crisp vector fills ONLY for ~20–55 visible cities inside viewport
    ctx.lineWidth = 0.65 * invZoom;
    for (let i = 0; i < provinces.length; i++) {
      const geo = provinces[i];
      if (geo.isSea) continue;
      const [b0, b1, b2, b3] = geo.bounds;
      if (b2 < viewMinX || b0 > viewMaxX || b3 < viewMinY || b1 > viewMaxY) continue;
      const ps = state.provinces[geo.id];
      if (!ps) continue;
      const p2d = getProvincePath(geo.id);
      if (!p2d) continue;

      const owner = state.nations[ps.ownerId];
      const controller = state.nations[ps.controllerId];
      let fillColor = owner?.color ?? '#334155';
      let fillAlpha = 0.82;
      let useAtlasTone = false;

      if (mapMode === 'political') {
        fillColor = owner?.color ?? '#334155';
        fillAlpha = ps.ownerId === state.playerNationId ? 0.9 : 0.78;
        useAtlasTone = true;
      } else if (mapMode === 'economy') {
        const ratio = clamp(ps.economy / 900, 0, 1);
        fillColor = ratio > 0.65 ? '#f59e0b' : ratio > 0.32 ? '#ea580c' : '#334155';
        fillAlpha = 0.52 + ratio * 0.42;
      } else if (mapMode === 'population') {
        const popRatio = clamp(Math.log10(Math.max(10_000, ps.population) / 10_000) / 3.5, 0, 1);
        fillColor =
          popRatio > 0.65 ? '#10b981' : popRatio > 0.35 ? '#0ea5e9' : popRatio > 0.15 ? '#6366f1' : '#334155';
        fillAlpha = 0.52 + popRatio * 0.42;
      } else if (mapMode === 'unrest') {
        if (ps.unrest > 45) {
          fillColor = '#dc2626';
          fillAlpha = 0.84;
        } else if (ps.assimilation < 85) {
          fillColor = '#d97706';
          fillAlpha = 0.76;
        } else {
          fillColor = '#059669';
          fillAlpha = 0.65;
        }
      } else if (mapMode === 'resources') {
        fillColor = RESOURCE_META[geo.resource]?.color ?? '#475569';
        fillAlpha = geo.resource === 'uranium' || geo.resource === 'oil' || geo.resource === 'gold' ? 0.88 : 0.72;
      } else if (mapMode === 'devastation') {
        const dev = ps.devastation ?? 0;
        if (dev >= 45) {
          fillColor = '#dc2626';
          fillAlpha = 0.9;
        } else if (dev >= 12) {
          fillColor = '#ea580c';
          fillAlpha = 0.82;
        } else if (ps.development >= 5) {
          fillColor = '#059669';
          fillAlpha = 0.82;
        } else {
          fillColor = '#1e293b';
          fillAlpha = 0.62;
        }
      }

      ctx.fillStyle = hexToRgba(fillColor, fillAlpha, useAtlasTone);
      ctx.fill(p2d);

      if (ps.controllerId !== ps.ownerId && controller) {
        ctx.save();
        ctx.clip(p2d);
        ctx.strokeStyle = hexToRgba(controller.color, 0.92, true);
        ctx.lineWidth = 2.6 * invZoom;
        const step = 10 / Math.min(4, camera.zoom);
        ctx.beginPath();
        for (let x = b0 - (b3 - b1); x < b2 + (b3 - b1); x += step) {
          ctx.moveTo(x, b1);
          ctx.lineTo(x + (b3 - b1), b3);
        }
        ctx.stroke();
        ctx.restore();
      }

      ctx.strokeStyle =
        ps.ownerId === state.playerNationId && mapMode === 'political'
          ? 'rgba(212, 163, 81, 0.24)'
          : 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 0.6 * invZoom;
      ctx.stroke(p2d);
    }
  }

  // 5. Dynamic Hover / Selection / Move-Target Highlights
  const strokeCity = (geoId: string, color: string, widthPx: number, fillHighlight?: string) => {
    const p2d = getProvincePath(geoId);
    if (!p2d) return;
    if (fillHighlight) {
      ctx.fillStyle = fillHighlight;
      ctx.fill(p2d);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = widthPx * invZoom;
    ctx.stroke(p2d);
  };

  if (moveFromProvId && byId[moveFromProvId]) {
    const pulse = 0.65 + Math.sin(timeSec * 6) * 0.35;
    const neighbors = byId[moveFromProvId].neighbors;
    for (let i = 0; i < neighbors.length; i++) {
      const nid = neighbors[i];
      if (!canMoveInto(state, state.playerNationId, nid)) continue;
      const ps = state.provinces[nid];
      strokeCity(
        nid,
        ps && ps.controllerId !== state.playerNationId
          ? `rgba(244, 63, 94, ${pulse})`
          : `rgba(52, 211, 153, ${pulse})`,
        2.5,
      );
    }
  }

  if (hoveredProvId && hoveredProvId !== selectedProvId) {
    strokeCity(hoveredProvId, 'rgba(255, 255, 255, 0.82)', 1.6, 'rgba(255, 255, 255, 0.12)');
  }

  if (peacePreviewAllocations) {
    const entries = Object.entries(peacePreviewAllocations);
    if (entries.length > 0) {
      ctx.save();
      for (let i = 0; i < entries.length; i++) {
        const [pid, recId] = entries[i];
        const p2d = getProvincePath(pid);
        if (!p2d) continue;
        const recColor = state.nations[recId]?.color ?? '#facc15';
        ctx.fillStyle = hexToRgba(recColor, 0.82, true);
        ctx.fill(p2d);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.6 * invZoom;
        ctx.stroke(p2d);
      }
      ctx.restore();
    }
  }

  if (selectedProvId) {
    strokeCity(selectedProvId, '#fef08a', 2.6, 'rgba(254, 240, 138, 0.1)');
  }

  // 6. Cartographic Dynamic Empire Names (smooth zoom fade + crisp dark outline)
  const nationLabelOpacity =
    camera.zoom < 1.7 ? 0.94 : clamp(0.94 - (camera.zoom - 1.7) * 0.38, 0.22, 0.94);

  const empireLabelBoxes: [number, number, number, number][] = [];

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(5, 10, 22, 0.92)';
  ctx.globalAlpha = nationLabelOpacity;

  const labels = overlay.empireLabels;
  for (let i = 0; i < labels.length; i++) {
    const lbl = labels[i];
    if (lbl.maxX < viewMinX || lbl.minX > viewMaxX || lbl.maxY < viewMinY || lbl.minY > viewMaxY) {
      continue;
    }
    const screenSpanW = lbl.spanW * camera.zoom;
    const screenSpanH = lbl.spanH * camera.zoom;
    if (screenSpanW < 42 && screenSpanH < 26) continue;

    const effectiveChars = lbl.displayText.length * 0.78;
    const fitW = (screenSpanW * 0.8) / Math.max(3, effectiveChars);
    const fitH = screenSpanH * 0.42;
    const screenFont = clamp(Math.min(fitW, fitH), 8.6, 36);
    if (screenFont < 8.6) continue;

    const safeAngle = Math.abs(lbl.angle) > 0.42 ? 0 : lbl.angle * 0.65;
    const worldFont = screenFont * invZoom;
    const isPlayer = lbl.nationId === state.playerNationId;

    if (nationLabelOpacity >= 0.35) {
      const estW = lbl.displayText.length * worldFont * 0.72 + 10 * invZoom;
      const estH = worldFont * 1.2 + 8 * invZoom;
      const cosA = Math.abs(Math.cos(safeAngle));
      const sinA = Math.abs(Math.sin(safeAngle));
      const rotW = estW * cosA + estH * sinA;
      const rotH = estW * sinA + estH * cosA;
      empireLabelBoxes.push([
        lbl.cx - rotW * 0.5,
        lbl.cy - rotH * 0.5,
        lbl.cx + rotW * 0.5,
        lbl.cy + rotH * 0.5,
      ]);
    }

    ctx.font = `700 ${worldFont}px "Cinzel", Georgia, "Times New Roman", serif`;
    ctx.lineWidth = Math.max(2.8, screenFont * 0.23) * invZoom;
    ctx.fillStyle = isPlayer ? '#fef08a' : '#f1f5f9';

    if (Math.abs(safeAngle) > 0.01) {
      ctx.save();
      ctx.translate(lbl.cx, lbl.cy);
      ctx.rotate(safeAngle);
      ctx.strokeText(lbl.displayText, 0, 0);
      ctx.fillText(lbl.displayText, 0, 0);
      ctx.restore();
    } else {
      ctx.strokeText(lbl.displayText, lbl.cx, lbl.cy);
      ctx.fillText(lbl.displayText, lbl.cx, lbl.cy);
    }
  }
  ctx.restore();

  // 7. Curved, Color-Coded Pending Order Arrows (Green=Friendly, Red=Attack, Cyan Dashed=Sea!)
  const drawRouteTail = (startProvId: string, hops: string[], color: string, isSeaRoute: boolean) => {
    let prev = byId[startProvId];
    if (!prev || hops.length === 0) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = (isSeaRoute ? 2.4 : 2.1) * invZoom;
    ctx.setLineDash(isSeaRoute ? [6 * invZoom, 5 * invZoom] : [4 * invZoom, 5 * invZoom]);
    ctx.beginPath();
    ctx.moveTo(prev.center[0], prev.center[1]);
    for (let h = 0; h < hops.length; h++) {
      const nxt = byId[hops[h]];
      if (!nxt) break;
      const mx = (prev.center[0] + nxt.center[0]) * 0.5;
      const my = (prev.center[1] + nxt.center[1]) * 0.5 - 8 * invZoom;
      ctx.quadraticCurveTo(mx, my, nxt.center[0], nxt.center[1]);
      prev = nxt;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(prev.center[0], prev.center[1], 4.2 * invZoom, 0, TAU);
    ctx.fill();
    ctx.restore();
  };

  for (let i = 0; i < state.pendingOrders.length; i++) {
    const ord = state.pendingOrders[i];
    if (ord.nationId !== state.playerNationId) continue;
    const from = byId[ord.fromId];
    const to = byId[ord.toId];
    if (!from || !to) continue;

    const toProv = state.provinces[ord.toId];
    const finalDestId =
      ord.remainingPath && ord.remainingPath.length > 0
        ? ord.remainingPath[ord.remainingPath.length - 1]
        : ord.toId;
    const finalProv = state.provinces[finalDestId];
    const isSeaMove =
      from.seaNeighbors.includes(ord.toId) ||
      Boolean(from.isSea || to.isSea) ||
      Boolean(ord.remainingPath?.some((hid) => byId[hid]?.isSea));
    const isAttack =
      Boolean(toProv && !toProv.isSea && toProv.controllerId !== state.playerNationId) ||
      Boolean(finalProv && !finalProv.isSea && finalProv.controllerId !== state.playerNationId);

    const arrowColor = isSeaMove ? '#38bdf8' : isAttack ? '#f43f5e' : '#34d399';
    const totalTurns = 1 + (ord.remainingPath?.length ?? 0);

    drawCurvedOrderArrow(
      ctx,
      from.center[0],
      from.center[1],
      to.center[0],
      to.center[1],
      arrowColor,
      camera.zoom,
      ord.troops,
      totalTurns,
      isSeaMove,
    );
    if (ord.remainingPath && ord.remainingPath.length > 0) {
      drawRouteTail(
        ord.toId,
        ord.remainingPath,
        isSeaMove ? 'rgba(56, 189, 248, 0.85)' : isAttack ? 'rgba(244, 63, 94, 0.82)' : 'rgba(52, 211, 153, 0.82)',
        isSeaMove,
      );
    }
  }

  const activeRoutes = state.armyRoutes ?? [];
  for (let i = 0; i < activeRoutes.length; i++) {
    const rt = activeRoutes[i];
    if (rt.nationId !== state.playerNationId || rt.path.length === 0) continue;
    const hasSea = Boolean(byId[rt.currentProvId]?.isSea || rt.path.some((hid) => byId[hid]?.isSea));
    const finalProv = state.provinces[rt.path[rt.path.length - 1]];
    const isHostile = Boolean(finalProv && !finalProv.isSea && finalProv.controllerId !== state.playerNationId);
    drawRouteTail(
      rt.currentProvId,
      rt.path,
      hasSea ? 'rgba(56, 189, 248, 0.85)' : isHostile ? 'rgba(244, 63, 94, 0.82)' : 'rgba(52, 211, 153, 0.82)',
      hasSea,
    );
  }

  // 8. Staged 1350ms Cinematic Turn Animations:
  //    Stage 1 (0%–55%): Smooth Marching Banner Badges + Fading Trail
  //    Stage 2 (40%–100%): Combat Sparks, Smoke Ring, Crossed Swords, Floating Casualties,
  //                        Conquest Flash, Capital Shockwave, War/Peace Pulses & Nukes!
  if (animEvents.length > 0 && animProgress < 1) {
    const t = clamp(animProgress, 0, 1);
    const rawMarch = clamp(t / 0.55, 0, 1);
    const marchT = 1 - Math.pow(1 - rawMarch, 3); // smooth ease-out cubic

    for (let i = 0; i < animEvents.length; i++) {
      const ev = animEvents[i];
      if (
        (ev.toX < viewMinX || ev.toX > viewMaxX || ev.toY < viewMinY || ev.toY > viewMaxY) &&
        (ev.fromX < viewMinX || ev.fromX > viewMaxX || ev.fromY < viewMinY || ev.fromY > viewMaxY)
      ) {
        continue;
      }

      if (ev.kind === 'war_declare') {
        const wt = clamp(t, 0, 1);
        const pulseAlpha = wt < 0.2 ? wt / 0.2 : clamp(1 - (wt - 0.2) / 0.8, 0, 1);
        const mx = (ev.fromX + ev.toX) * 0.5;
        const my = (ev.fromY + ev.toY) * 0.5 - Math.min(110, Math.hypot(ev.toX - ev.fromX, ev.toY - ev.fromY) * 0.18);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = pulseAlpha * 0.92;
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = (3.4 + Math.sin(wt * Math.PI * 6) * 1.1) * invZoom;
        ctx.beginPath();
        ctx.moveTo(ev.fromX, ev.fromY);
        ctx.quadraticCurveTo(mx, my, ev.toX, ev.toY);
        ctx.stroke();

        // Expanding crimson rings on both capitals
        const ringR = (8 + wt * 48) * invZoom;
        ctx.lineWidth = 2.4 * invZoom;
        ctx.beginPath();
        ctx.arc(ev.fromX, ev.fromY, ringR, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ev.toX, ev.toY, ringR, 0, TAU);
        ctx.stroke();
        ctx.restore();

        if (ev.provinceName) {
          ctx.save();
          ctx.globalAlpha = pulseAlpha;
          ctx.textAlign = 'center';
          ctx.font = `900 ${11 * invZoom}px "Inter", sans-serif`;
          ctx.lineWidth = 3 * invZoom;
          ctx.strokeStyle = 'rgba(6, 11, 24, 0.95)';
          ctx.strokeText(`⚔ SAVAŞ: ${ev.provinceName}`, mx, my - 10 * invZoom);
          ctx.fillStyle = '#fca5a5';
          ctx.fillText(`⚔ SAVAŞ: ${ev.provinceName}`, mx, my - 10 * invZoom);
          ctx.restore();
        }
      } else if (ev.kind === 'peace_sign') {
        const pt = clamp(t, 0, 1);
        const fade = pt < 0.2 ? pt / 0.2 : clamp(1 - (pt - 0.2) / 0.8, 0, 1);
        const ringR = (10 + pt * 52) * invZoom;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = fade * 0.85;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.6 * invZoom;
        ctx.beginPath();
        ctx.arc(ev.fromX, ev.fromY, ringR, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ev.toX, ev.toY, ringR, 0, TAU);
        ctx.stroke();
        ctx.restore();
      } else if (ev.kind === 'nuke') {
        const nt = clamp(t, 0, 1);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, (1 - nt) * 0.96);
        // Blinding white thermal core via cached offscreen glow sprite (zero per-frame gradient!)
        const flashR = Math.max(5 * invZoom, (16 + nt * 96) * invZoom);
        const nukeSprite = getNukeGlowSprite();
        if (nukeSprite) {
          ctx.drawImage(nukeSprite, ev.toX - flashR, ev.toY - flashR, flashR * 2, flashR * 2);
        } else {
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(ev.toX, ev.toY, flashR * 0.6, 0, TAU);
          ctx.fill();
        }
        // Expanding supersonic shockwave ring
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 4.2 * invZoom;
        ctx.beginPath();
        ctx.arc(ev.toX, ev.toY, Math.max(4 * invZoom, (12 + nt * 135) * invZoom), 0, TAU);
        ctx.stroke();
        // Fading radioactive fallout ring
        ctx.strokeStyle = 'rgba(163, 230, 53, 0.72)';
        ctx.lineWidth = 2.4 * invZoom;
        ctx.setLineDash([6 * invZoom, 5 * invZoom]);
        ctx.beginPath();
        ctx.arc(ev.toX, ev.toY, Math.max(4 * invZoom, (8 + nt * 78) * invZoom), 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = clamp(1 - Math.max(0, nt - 0.55) * 2.2, 0, 1);
        ctx.textAlign = 'center';
        ctx.font = `900 ${13 * invZoom}px "Inter", sans-serif`;
        ctx.lineWidth = 3.5 * invZoom;
        ctx.strokeStyle = 'rgba(6, 11, 24, 0.95)';
        const ny = ev.toY - (22 + nt * 46) * invZoom;
        ctx.strokeText(`☢ ${ev.provinceName ?? 'NÜKLEER'} VURULDU!`, ev.toX, ny);
        ctx.fillStyle = '#fde047';
        ctx.fillText(`☢ ${ev.provinceName ?? 'NÜKLEER'} VURULDU!`, ev.toX, ny);
        ctx.restore();
      } else if (ev.kind === 'march') {
        // Stage 1 (0%–55%): Smooth curved march with nation-banner badge + fading trail
        const dx = ev.toX - ev.fromX;
        const dy = ev.toY - ev.fromY;
        const dist = Math.hypot(dx, dy);
        const arcLift = Math.min(28 * invZoom, dist * 0.14);
        const cpx = (ev.fromX + ev.toX) * 0.5;
        const cpy = (ev.fromY + ev.toY) * 0.5 - arcLift;
        const u = 1 - marchT;
        const cx = u * u * ev.fromX + 2 * u * marchT * cpx + marchT * marchT * ev.toX;
        const cy = u * u * ev.fromY + 2 * u * marchT * cpy + marchT * marchT * ev.toY;
        const fade = t < 0.55 ? 1 : clamp(1 - (t - 0.55) / 0.22, 0, 1);
        if (fade <= 0.01) continue;

        ctx.save();
        ctx.globalAlpha = fade;

        // Fading two-stage march wake/trail without per-frame createLinearGradient allocations
        const trailCtrlX = ev.fromX + (cpx - ev.fromX) * marchT;
        const trailCtrlY = ev.fromY + (cpy - ev.fromY) * marchT;
        const midX = 0.25 * ev.fromX + 0.5 * trailCtrlX + 0.25 * cx;
        const midY = 0.25 * ev.fromY + 0.5 * trailCtrlY + 0.25 * cy;
        const baseTrailColor = ev.isSea ? 'rgba(56, 189, 248, 0.34)' : hexToRgba(ev.color, 0.34, true);
        const headTrailColor = ev.isSea ? 'rgba(56, 189, 248, 0.84)' : hexToRgba(ev.color, 0.84, true);
        ctx.lineWidth = 2.6 * invZoom;
        ctx.setLineDash(ev.isSea ? [5 * invZoom, 4 * invZoom] : []);
        ctx.strokeStyle = baseTrailColor;
        ctx.beginPath();
        ctx.moveTo(ev.fromX, ev.fromY);
        ctx.lineTo(midX, midY);
        ctx.stroke();
        ctx.strokeStyle = headTrailColor;
        ctx.beginPath();
        ctx.moveTo(midX, midY);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        ctx.setLineDash([]);

        // Soft cached glow halo behind the marching army badge
        const glowSprite = getMarchGlowSprite(Boolean(ev.isSea));
        if (glowSprite) {
          const gr = 16 * invZoom;
          ctx.drawImage(glowSprite, cx - gr, cy - gr, gr * 2, gr * 2);
        }

        if (ev.isSea) {
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
          ctx.lineWidth = 1.4 * invZoom;
          ctx.beginPath();
          ctx.arc(cx, cy, (11 + Math.sin(t * 22) * 2.5) * invZoom, 0, TAU);
          ctx.stroke();
        }

        // Marching Army Banner Pill (nation color bar + troop count)
        const lbl = formatCompactTroops(ev.troops);
        const fontSz = 9.5 * invZoom;
        const pillW = (lbl.length * 6.2 + 16) * invZoom;
        const pillH = 14.5 * invZoom;
        const px = cx - pillW * 0.5;
        const py = cy - pillH * 0.5;
        const stripeW = 4.2 * invZoom;

        drawRoundedRectPath(ctx, px, py, pillW, pillH, 4 * invZoom);
        ctx.fillStyle = 'rgba(10, 16, 30, 0.94)';
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.35 * invZoom;
        ctx.stroke();

        // Nation pennant color stripe on left side of pill
        ctx.fillStyle = toneAtlasColor(ev.color).hex;
        ctx.fillRect(px + 1.5 * invZoom, py + 1.8 * invZoom, stripeW, pillH - 3.6 * invZoom);

        ctx.font = `800 ${fontSz}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fef9c3';
        ctx.fillText(lbl, px + stripeW + (pillW - stripeW) * 0.5, cy + 0.5 * invZoom);
        ctx.restore();
      } else if (t >= 0.38 || ev.kind === 'mid_battle') {
        // Stage 2 (40%–100%): Combat Sparks, Smoke Ring, Crossed Swords, Casualties & Capture Flash!
        const startGate = ev.kind === 'mid_battle' ? 0.2 : 0.38;
        if (t < startGate) continue;
        const bt = clamp((t - startGate) / (1 - startGate), 0, 1);
        const isCapture = ev.kind === 'capture';
        const isMidBattle = ev.kind === 'mid_battle';
        const mainColor = isCapture ? '#fde047' : isMidBattle ? '#38bdf8' : '#f43f5e';

        // Conquest province flash + diagonal settling shimmer when a city is captured!
        if (isCapture && ev.provinceId) {
          const p2d = getProvincePath(ev.provinceId);
          if (p2d) {
            const flashAlpha = Math.sin(bt * Math.PI) * 0.42;
            ctx.save();
            ctx.fillStyle = hexToRgba(ev.color, flashAlpha, true);
            ctx.fill(p2d);
            ctx.strokeStyle = ev.isCapital
              ? `rgba(253, 224, 71, ${clamp(1 - bt * 0.6, 0, 1)})`
              : `rgba(255, 255, 255, ${flashAlpha * 1.4})`;
            ctx.lineWidth = (ev.isCapital ? 3.5 : 2.2) * invZoom;
            ctx.stroke(p2d);
            ctx.restore();
          }
        }

        // Expanding translucent artillery smoke / dust ring
        ctx.save();
        ctx.globalAlpha = Math.max(0, (1 - bt) * 0.42);
        ctx.fillStyle = isCapture ? 'rgba(251, 191, 36, 0.35)' : 'rgba(148, 163, 184, 0.38)';
        ctx.beginPath();
        ctx.arc(ev.toX, ev.toY, (8 + bt * 34) * invZoom, 0, TAU);
        ctx.fill();
        ctx.restore();

        // Opposing army tokens clashing together
        if (bt < 0.72) {
          const bump = Math.abs(Math.sin(bt * Math.PI * 5)) * (1 - bt) * 14 * invZoom;
          ctx.save();
          ctx.globalAlpha = clamp(1 - bt * 0.9, 0, 1);
          ctx.fillStyle = toneAtlasColor(ev.color).hex;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.8 * invZoom;
          ctx.beginPath();
          ctx.arc(ev.toX - (8 * invZoom + bump), ev.toY, 5.8 * invZoom, 0, TAU);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = toneAtlasColor(ev.defenderColor ?? '#94a3b8').hex;
          ctx.beginPath();
          ctx.arc(ev.toX + (8 * invZoom + bump), ev.toY, 5.8 * invZoom, 0, TAU);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Bright combat shockwave + directional sparks
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, (1 - bt) * 0.94);
        ctx.strokeStyle = mainColor;
        ctx.lineWidth = (ev.isCapital ? 4.0 : 3.0) * invZoom;
        ctx.beginPath();
        ctx.arc(ev.toX, ev.toY, Math.max(2 * invZoom, (6 + bt * (ev.isCapital ? 72 : 44)) * invZoom), 0, TAU);
        ctx.stroke();

        // Extra golden-crimson capital shockwave ring!
        if (ev.isCapital && isCapture) {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 2.8 * invZoom;
          ctx.beginPath();
          ctx.arc(ev.toX, ev.toY, Math.max(3 * invZoom, (12 + bt * 96) * invZoom), 0, TAU);
          ctx.stroke();
        }

        ctx.lineWidth = 1.8 * invZoom;
        ctx.strokeStyle = isCapture ? ev.color : '#fb923c';
        ctx.beginPath();
        ctx.arc(ev.toX, ev.toY, Math.max(2 * invZoom, (3 + bt * 28) * invZoom), 0, TAU);
        ctx.stroke();

        for (let s = 0; s < 8; s++) {
          const ang = (s / 8) * TAU + bt * 0.9;
          const r0 = (6 + bt * 18) * invZoom;
          const r1 = (13 + bt * 32) * invZoom;
          ctx.strokeStyle = s % 2 === 0 ? '#fef08a' : '#fb923c';
          ctx.lineWidth = 1.8 * invZoom;
          ctx.beginPath();
          ctx.moveTo(ev.toX + Math.cos(ang) * r0, ev.toY + Math.sin(ang) * r0);
          ctx.lineTo(ev.toX + Math.cos(ang) * r1, ev.toY + Math.sin(ang) * r1);
          ctx.stroke();
        }
        ctx.restore();

        // Crossed swords icon
        if (bt < 0.76) {
          const swordAlpha = clamp(1 - bt / 0.76, 0, 1);
          const swing = Math.sin(bt * Math.PI * 8) * 0.25;
          const sz = (10.5 + Math.sin(bt * Math.PI) * 4.5) * invZoom;
          ctx.save();
          ctx.translate(ev.toX, ev.toY);
          ctx.rotate(swing);
          ctx.globalAlpha = swordAlpha;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.5 * invZoom;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-sz, sz);
          ctx.lineTo(sz, -sz);
          ctx.moveTo(sz, sz);
          ctx.lineTo(-sz, -sz);
          ctx.stroke();
          ctx.fillStyle = mainColor;
          ctx.beginPath();
          ctx.arc(0, 0, 3.6 * invZoom, 0, TAU);
          ctx.fill();
          ctx.restore();
        }

        // Floating outcome + red/orange casualty numbers
        const riseY = ev.toY - (18 + bt * 36) * invZoom;
        const textAlpha = bt < 0.72 ? 1 : clamp(1 - (bt - 0.72) / 0.28, 0, 1);
        ctx.save();
        ctx.globalAlpha = textAlpha;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const outcome = isMidBattle
          ? 'YOLDA ÇARPIŞMA!'
          : isCapture
            ? ev.isCapital
              ? '★ BAŞKENT DÜŞTÜ!'
              : 'FETHEDİLDİ!'
            : 'SAVUNULDU!';
        ctx.font = `800 ${11 * invZoom}px "Inter", sans-serif`;
        ctx.lineWidth = 3 * invZoom;
        ctx.strokeStyle = 'rgba(6, 11, 24, 0.95)';
        ctx.lineJoin = 'round';
        ctx.strokeText(outcome, ev.toX, riseY);
        ctx.fillStyle = isMidBattle ? '#7dd3fc' : isCapture ? '#fde047' : '#fda4af';
        ctx.fillText(outcome, ev.toX, riseY);

        if ((ev.attackerLosses ?? 0) > 0 || (ev.defenderLosses ?? 0) > 0) {
          const lossStr = `-${formatCompactTroops(ev.attackerLosses ?? 0)} / -${formatCompactTroops(ev.defenderLosses ?? 0)}`;
          ctx.font = `800 ${10 * invZoom}px "JetBrains Mono", monospace`;
          ctx.strokeText(lossStr, ev.toX, riseY + 12.5 * invZoom);
          ctx.fillStyle = '#fb923c';
          ctx.fillText(lossStr, ev.toX, riseY + 12.5 * invZoom);
        }
        ctx.restore();
      }
    }
  }

  // 9. Capitals, Fort Icons, Compact Pill Army Badges & Collision-Free City Labels
  const warEnemies = new Set<string>();
  for (let i = 0; i < state.wars.length; i++) {
    const wItem = state.wars[i];
    if (wItem.attackerId === state.playerNationId) warEnemies.add(wItem.defenderId);
    else if (wItem.defenderId === state.playerNationId) warEnemies.add(wItem.attackerId);
  }

  interface DrawableCity {
    geo: (typeof provinces)[number];
    ps: ImperiumGameState['provinces'][string];
    priority: number;
    showCap: boolean;
    showFort: boolean;
    showArmy: boolean;
    showCityLabel: boolean;
    isSelectedOrHover: boolean;
    isPlayer: boolean;
    isEnemyAtWar: boolean;
  }

  const drawables: DrawableCity[] = [];
  const zoom = camera.zoom;
  const playerNatId = state.playerNationId;
  // CACHED Fog of War set (zero per-frame recomputation!)
  const visibleArmyIds = getCachedVisibleArmies(state, ownerSig, occSig);

  for (let i = 0; i < provinces.length; i++) {
    const geo = provinces[i];
    const [b0, b1, b2, b3] = geo.bounds;
    if (b2 < viewMinX || b0 > viewMaxX || b3 < viewMinY || b1 > viewMaxY) continue;
    const ps = state.provinces[geo.id];
    if (!ps) continue;

    const isSel = selectedProvId === geo.id;
    const isHov = hoveredProvId === geo.id;
    const isSelectedOrHover = isSel || isHov;
    const isPlayer = ps.controllerId === playerNatId;
    const isEnemyAtWar = warEnemies.has(ps.controllerId);
    const screenCityW = (b2 - b0) * zoom;
    const canSeeArmy = isPlayer || visibleArmyIds.has(geo.id);

    const showCap = ps.isCapital && (zoom >= 0.45 || ps.ownerId === playerNatId);
    const showFort = !geo.isSea && ps.buildings.fort >= 1 && (zoom >= 2.0 || isSelectedOrHover) && screenCityW > 20;
    const isImportantArmy =
      isSelectedOrHover ||
      ps.isCapital ||
      (isPlayer && (ps.armies >= 300 || (zoom >= 1.6 && screenCityW > 18))) ||
      (isEnemyAtWar && (ps.armies >= 300 || (zoom >= 1.6 && screenCityW > 18))) ||
      (zoom >= 3.4 && screenCityW > 28);
    const showArmy =
      ps.armies > 0 &&
      canSeeArmy &&
      isImportantArmy &&
      (screenCityW > 16 || isSelectedOrHover || ps.isCapital);
    const showCityLabel = (zoom >= 1.75 && screenCityW > 22) || isSelectedOrHover;

    if (!showCap && !showFort && !showArmy && !showCityLabel) continue;

    const priority =
      (isSel ? 100000 : 0) +
      (isHov ? 50000 : 0) +
      (ps.isCapital ? 10000 : 0) +
      (ps.ownerId === playerNatId ? 2000 : 0) +
      ps.armies * 0.25 +
      ps.economy;

    drawables.push({
      geo,
      ps,
      priority,
      showCap,
      showFort,
      showArmy,
      showCityLabel,
      isSelectedOrHover,
      isPlayer,
      isEnemyAtWar,
    });
  }

  if (drawables.length > 1) {
    drawables.sort((a, b) => b.priority - a.priority);
  }

  const armyFontSize = 9.8 * invZoom;
  const cityFontSize = 9.8 * invZoom;
  const armyFontStr = `700 ${armyFontSize}px "JetBrains Mono", monospace`;
  const cityFontReg = `600 ${cityFontSize}px "Inter", sans-serif`;
  const cityFontBold = `700 ${cityFontSize}px "Inter", sans-serif`;

  const placedBoxes: [number, number, number, number][] = [];
  const hitsBoxList = (
    boxes: [number, number, number, number][],
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    pad: number,
  ): [number, number, number, number] | null => {
    for (let k = 0; k < boxes.length; k++) {
      const b = boxes[k];
      if (x0 - pad < b[2] && x1 + pad > b[0] && y0 - pad < b[3] && y1 + pad > b[1]) {
        return b;
      }
    }
    return null;
  };

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < drawables.length; i++) {
    const item = drawables[i];
    const { geo, ps, showCap, showFort, showArmy, showCityLabel, isSelectedOrHover, isPlayer, isEnemyAtWar } = item;
    const [cx, cy] = geo.center;

    // Compact Pill Army Badge with Nation Color Stripe (prevents clutter/overlap when zoomed out!)
    let armyCenterY = cy;
    let armyDrawn = false;
    if (showArmy) {
      const label = formatCompactTroops(ps.armies);
      const stripeW = 3.5 * invZoom;
      const padX = 4.2 * invZoom;
      const boxH = 14.0 * invZoom;
      const textW = label.length * armyFontSize * 0.62;
      const boxW = stripeW + textW + padX * 2;
      const bx = cx - boxW * 0.5;
      let by = armyCenterY - boxH * 0.5;

      const hitEmp = hitsBoxList(empireLabelBoxes, bx, by, bx + boxW, by + boxH, 2 * invZoom);
      if (hitEmp) {
        const belowY = hitEmp[3] + 3 * invZoom;
        const aboveY = hitEmp[1] - boxH - 3 * invZoom;
        by = Math.abs(belowY + boxH * 0.5 - cy) <= Math.abs(aboveY + boxH * 0.5 - cy) ? belowY : aboveY;
        armyCenterY = by + boxH * 0.5;
      }

      const collidesExisting =
        !isSelectedOrHover &&
        Boolean(hitsBoxList(placedBoxes, bx, by, bx + boxW, by + boxH, 2.5 * invZoom));
      const collidesEmpire =
        !isSelectedOrHover &&
        !isPlayer &&
        Boolean(hitsBoxList(empireLabelBoxes, bx, by, bx + boxW, by + boxH, 2 * invZoom));

      if (!collidesExisting && !collidesEmpire) {
        armyDrawn = true;
        placedBoxes.push([bx, by, bx + boxW, by + boxH]);

        if (Math.abs(armyCenterY - cy) > 5 * invZoom) {
          ctx.strokeStyle = isPlayer ? 'rgba(251, 191, 36, 0.55)' : 'rgba(255, 255, 255, 0.35)';
          ctx.lineWidth = 1 * invZoom;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx, armyCenterY);
          ctx.stroke();
        }

        const ctrlColor = state.nations[ps.controllerId]?.color ?? '#94a3b8';
        drawRoundedRectPath(ctx, bx, by, boxW, boxH, 4 * invZoom);
        ctx.fillStyle = isPlayer
          ? 'rgba(11, 18, 34, 0.94)'
          : isEnemyAtWar
            ? 'rgba(69, 10, 10, 0.94)'
            : 'rgba(11, 18, 34, 0.86)';
        ctx.fill();
        ctx.strokeStyle = isPlayer
          ? 'rgba(251, 191, 36, 0.85)'
          : isEnemyAtWar
            ? 'rgba(248, 113, 113, 0.9)'
            : 'rgba(255, 255, 255, 0.24)';
        ctx.lineWidth = 1.1 * invZoom;
        ctx.stroke();

        // Crisp left nation color bar inside pill
        ctx.fillStyle = toneAtlasColor(ctrlColor).hex;
        ctx.fillRect(bx + 1.5 * invZoom, by + 2 * invZoom, stripeW, boxH - 4 * invZoom);

        ctx.font = armyFontStr;
        ctx.fillStyle = isPlayer ? '#fef08a' : '#f8fafc';
        ctx.fillText(label, bx + stripeW + (boxW - stripeW) * 0.5, armyCenterY + 0.5 * invZoom);
      }
    }

    // Capital Star Marker
    if (showCap) {
      const r = 3.8 * invZoom;
      const capY = armyDrawn && Math.abs(armyCenterY - cy) < 5 * invZoom ? cy - 11 * invZoom : cy;
      if (!hitsBoxList(empireLabelBoxes, cx - r, capY - r, cx + r, capY + r, 2 * invZoom) || isSelectedOrHover) {
        ctx.fillStyle = ps.ownerId === playerNatId ? '#fde047' : '#f8fafc';
        ctx.strokeStyle = 'rgba(6, 11, 24, 0.94)';
        ctx.lineWidth = 1.25 * invZoom;
        ctx.beginPath();
        ctx.arc(cx, capY, r, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Compact Fort Bastion Diamond Icon (when zoomed in on fortified cities)
    if (showFort) {
      const fx = cx + (armyDrawn ? 18 * invZoom : 8 * invZoom);
      const fy = cy - (armyDrawn ? 8 * invZoom : 6 * invZoom);
      const sz = 3.6 * invZoom;
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = 'rgba(6, 11, 24, 0.92)';
      ctx.lineWidth = 1.1 * invZoom;
      ctx.beginPath();
      ctx.moveTo(fx, fy - sz);
      ctx.lineTo(fx + sz, fy);
      ctx.lineTo(fx, fy + sz);
      ctx.lineTo(fx - sz, fy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Crisp Collision-Free City Name Pill
    if (showCityLabel && placedBoxes.length < 160) {
      const displayName = ps.isCapital ? `★ ${geo.nameTr}` : geo.nameTr;
      const isBold = ps.isCapital || isSelectedOrHover;
      const labelY = armyDrawn ? armyCenterY + 14.5 * invZoom : cy + (ps.isCapital ? 10 * invZoom : 0);
      const textW = measureCityTextCached(ctx, displayName, cityFontSize, isBold);
      const padX = 4.2 * invZoom;
      const pillW = textW + padX * 2;
      const pillH = 12.8 * invZoom;
      const x0 = cx - pillW * 0.5;
      const y0 = labelY - pillH * 0.5;
      const x1 = x0 + pillW;
      const y1 = y0 + pillH;

      let overlaps = Boolean(
        !isSelectedOrHover && hitsBoxList(empireLabelBoxes, x0, y0, x1, y1, 2 * invZoom),
      );
      if (!overlaps && !isSelectedOrHover) {
        overlaps = Boolean(hitsBoxList(placedBoxes, x0, y0, x1, y1, 2 * invZoom));
      }

      if (!overlaps) {
        placedBoxes.push([x0, y0, x1, y1]);
        drawRoundedRectPath(ctx, x0, y0, pillW, pillH, 3.5 * invZoom);
        ctx.fillStyle = isSelectedOrHover ? 'rgba(11, 18, 34, 0.94)' : 'rgba(6, 11, 24, 0.76)';
        ctx.fill();
        ctx.strokeStyle =
          selectedProvId === geo.id
            ? 'rgba(253, 224, 71, 0.85)'
            : ps.isCapital
              ? 'rgba(251, 191, 36, 0.42)'
              : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 0.85 * invZoom;
        ctx.stroke();

        ctx.font = isBold ? cityFontBold : cityFontReg;
        ctx.fillStyle =
          selectedProvId === geo.id
            ? '#fef08a'
            : hoveredProvId === geo.id
              ? '#ffffff'
              : ps.isCapital
                ? '#fde68a'
                : 'rgba(241, 245, 249, 0.92)';
        ctx.fillText(displayName, cx, labelY + 0.4 * invZoom);
      }
    }
  }

  // Live Strategic Trade Route Arcs
  const activeResTrades = (state.resourceTrades ?? []).filter(
    (t) => t.untilTurn > state.turn && (t.buyerId === state.playerNationId || t.sellerId === state.playerNationId),
  );
  if (activeResTrades.length > 0) {
    ctx.save();
    for (let i = 0; i < activeResTrades.length; i++) {
      const deal = activeResTrades[i];
      const nA = state.nations[deal.sellerId];
      const nB = state.nations[deal.buyerId];
      const gA = nA ? byId[nA.capitalId] : null;
      const gB = nB ? byId[nB.capitalId] : null;
      if (!gA || !gB) continue;
      const [x1, y1] = gA.center;
      const [x2, y2] = gB.center;
      if (Math.abs(x2 - x1) > MAP_W * 0.48) continue;
      const resColor = RESOURCE_META[deal.resource]?.color ?? '#fbbf24';
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5 - Math.min(90, Math.hypot(x2 - x1, y2 - y1) * 0.16);
      ctx.strokeStyle = resColor;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 2.0 * invZoom;
      ctx.setLineDash([7 * invZoom, 6 * invZoom]);
      ctx.lineDashOffset = -(timeSec * 18) * invZoom;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(mx, my, x2, y2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Active Naval Blockade Warning Rings
  const blockades = state.activeBlockades ?? [];
  if (blockades.length > 0) {
    ctx.save();
    for (let i = 0; i < blockades.length; i++) {
      const target = state.nations[blockades[i].targetId];
      const capGeo = target ? byId[target.capitalId] : null;
      if (!capGeo) continue;
      const [bx, by] = capGeo.center;
      const pulse = 1 + Math.sin(timeSec * 4) * 0.14;
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.9)';
      ctx.lineWidth = 2.2 * invZoom;
      ctx.setLineDash([4 * invZoom, 3 * invZoom]);
      ctx.beginPath();
      ctx.arc(bx, by, 14 * invZoom * pulse, 0, TAU);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Curved quadratic order arrow with distinct arrowhead, color-coded by order type
 * (green = friendly, red = attack, cyan dashed = sea crossing) + troop & turn pill!
 */
function drawCurvedOrderArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  zoom: number,
  troops: number,
  totalTurns: number,
  isSea: boolean,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return;
  const invZoom = 1 / zoom;

  // Perpendicular curve lift for clear, non-overlapping grand-strategy arrows
  const lift = Math.min(36 * invZoom, Math.max(8 * invZoom, dist * 0.18));
  const nx = -dy / dist;
  const ny = dx / dist;
  const cpx = (x1 + x2) * 0.5 + nx * lift * 0.55;
  const cpy = (y1 + y2) * 0.5 + ny * lift * 0.55 - lift * 0.45;

  // Tangent angle at the curve end (from control point to destination)
  const endAng = Math.atan2(y2 - cpy, x2 - cpx);
  const head = 10.5 * invZoom;

  ctx.save();
  // Subtle dark casing under arrow for crisp readability on any country color
  ctx.strokeStyle = 'rgba(6, 11, 24, 0.78)';
  ctx.lineWidth = 4.6 * invZoom;
  ctx.lineCap = 'round';
  ctx.setLineDash(isSea ? [7 * invZoom, 5 * invZoom] : []);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cpx, cpy, x2 - Math.cos(endAng) * head * 0.45, y2 - Math.sin(endAng) * head * 0.45);
  ctx.stroke();

  // Main colored arrow shaft
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.6 * invZoom;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cpx, cpy, x2 - Math.cos(endAng) * head * 0.45, y2 - Math.sin(endAng) * head * 0.45);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crisp filled arrowhead
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(6, 11, 24, 0.9)';
  ctx.lineWidth = 1.2 * invZoom;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(endAng - 0.44) * head, y2 - Math.sin(endAng - 0.44) * head);
  ctx.lineTo(x2 - Math.cos(endAng + 0.44) * head, y2 - Math.sin(endAng + 0.44) * head);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Midpoint pill showing troop count + remaining turns (e.g. "3.5K • 2t")
  const mx = 0.25 * x1 + 0.5 * cpx + 0.25 * x2;
  const my = 0.25 * y1 + 0.5 * cpy + 0.25 * y2;
  const lbl = totalTurns > 1 ? `${formatCompactTroops(troops)} • ${totalTurns}t` : formatCompactTroops(troops);
  const fontSz = 9.5 * invZoom;
  const pillW = (lbl.length * 6.0 + 10) * invZoom;
  const pillH = 14 * invZoom;

  drawRoundedRectPath(ctx, mx - pillW * 0.5, my - pillH * 0.5, pillW, pillH, 4 * invZoom);
  ctx.fillStyle = 'rgba(8, 14, 28, 0.94)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.15 * invZoom;
  ctx.stroke();

  ctx.font = `800 ${fontSz}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(lbl, mx, my + 0.4 * invZoom);
  ctx.restore();
}
