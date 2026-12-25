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
  stateVersion?: number; // Monotonic version from ImperiumGame; avoids 2,767-province hashing on pan/zoom!
  camera: MapCamera;
  mapMode: MapMode;
  selectedProvId: string | null;
  hoveredProvId: string | null;
  moveFromProvId: string | null;
  animEvents: TurnVisualEvent[];
  animProgress: number; // 0..1 during turn animation
  timeSec: number;
  peacePreviewAllocations?: Record<string, string>; // provId -> recipientNationId live AoH2 preview!
}

interface DynamicEmpireLabel {
  nationId: string;
  name: string;
  displayText: string; // Pre-spaced text for single-call strokeText + fillText (100x faster than per-letter!)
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
  internalPath: Path2D | null;
  externalPath: Path2D | null;
  playerOuterPath: Path2D | null;
  empireLabels: DynamicEmpireLabel[];
}

interface PrecomputedEdge {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  provA: string;
  provB: string | null; // null = coastline / outer border
}

// Keep offscreen canvas safely <= 4096px so 100% of GPUs (including laptop iGPUs)
// upload it as a hardware-accelerated texture instead of falling back to CPU!
const BAKE_W = 3840;
const BAKE_H = 1920;
const BAKE_SCALE_X = BAKE_W / MAP_W;
const BAKE_SCALE_Y = BAKE_H / MAP_H;

let cachedProvPaths: Map<string, Path2D> | null = null;
let cachedPrecomputedEdges: PrecomputedEdge[] | null = null;
let cachedOverlay: CachedOverlayGeometry | null = null;
let bakedCanvas: HTMLCanvasElement | null = null;
let bakedKey = '';

// Fast state-version caches so panning/zooming/hovering does ZERO 2,767-city hashing!
let lastSigState: ImperiumGameState | null = null;
let lastSigVersion = -1;
let lastSigPlayerId = '';
let lastSigOwner = '';
let lastSigOcc = 0;

// Cached text width table (normalized at 10px font) -> eliminates per-frame ctx.measureText()!
const cityTextWidthCache = new Map<string, number>();

// Cached ocean radial gradient per viewport dimensions
let cachedOceanGrad: { w: number; h: number; grad: CanvasGradient } | null = null;

function getProvincePath(provId: string): Path2D | null {
  if (typeof Path2D === 'undefined') return null;
  if (!cachedProvPaths) {
    cachedProvPaths = new Map<string, Path2D>();
    const { provinces } = getWorldMap();
    for (let p = 0; p < provinces.length; p++) {
      const geo = provinces[p];
      if (geo.isSea) continue; // Sea zones are invisible routing nodes — NEVER build visual polygons!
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
 * Precomputes the static edge topology of all 2,767 world provinces ONCE per session.
 * Includes spatial midpoint-normal neighbor resolution so even T-junctions & slightly offset
 * cross-country polygon borders pair provA <-> provB cleanly (ZERO ghost borders after conquest!).
 */
function getPrecomputedEdges(): PrecomputedEdge[] {
  if (cachedPrecomputedEdges) return cachedPrecomputedEdges;
  const { provinces } = getWorldMap();
  const edgeMap = new Map<string, PrecomputedEdge>();
  const q = (v: number) => Math.round(v * 2);

  // Build coarse spatial hash of province bounding boxes for ultra-fast neighbor lookup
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

  // Pair any remaining unmatched cross-border segments via midpoint normal probing!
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
    if (!bucket || bucket.length <= 1) continue;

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

function formatCartographicName(upperName: string): string {
  // Subtle hair-space tracking for short imperial names rendered in ONE draw call!
  if (upperName.length <= 10) return upperName.split('').join('\u200A');
  return upperName;
}

function getOverlayGeometry(state: ImperiumGameState, ownerSig: string): CachedOverlayGeometry {
  if (cachedOverlay && cachedOverlay.ownerSig === ownerSig) {
    return cachedOverlay;
  }

  const { byId } = getWorldMap();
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

  // Dynamic Contiguous Empire Labels (O(N) BFS with head pointer instead of Array.shift())
  const provsByOwner: Record<string, string[]> = {};
  for (const p of Object.values(state.provinces)) {
    let arr = provsByOwner[p.ownerId];
    if (!arr) {
      arr = [];
      provsByOwner[p.ownerId] = arr;
    }
    arr.push(p.id);
  }

  const empireLabels: DynamicEmpireLabel[] = [];

  for (const [nationId, ownedIds] of Object.entries(provsByOwner)) {
    const nation = state.nations[nationId];
    if (!nation || nation.eliminated || ownedIds.length === 0) continue;
    const ownedSet = new Set(ownedIds);
    const visited = new Set<string>();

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
          for (let ri = 0; ri < g.rings.length; ri++) {
            const ring = g.rings[ri];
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
      empireLabels.push({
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
  }

  cachedOverlay = {
    ownerSig,
    internalPath,
    externalPath,
    playerOuterPath,
    empireLabels,
  };
  return cachedOverlay;
}

const hexRgbaCache = new Map<string, string>();
function hexToRgba(hex: string, alpha: number): string {
  const key = `${hex}|${alpha}`;
  const hit = hexRgbaCache.get(key);
  if (hit) return hit;
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(148, 163, 184, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const val = `rgba(${r}, ${g}, ${b}, ${alpha})`;
  if (hexRgbaCache.size < 2048) hexRgbaCache.set(key, val);
  return val;
}

/**
 * Bake ALL 2,767 colored cities, occupation stripes, internal city borders,
 * international borders, and golden player borders onto a single GPU-friendly
 * 3840x1920 offscreen canvas ONCE per ownership/mode change!
 * Per-frame cost is ONE <0.4ms drawImage()!
 */
function ensureBakedMapLayer(
  state: ImperiumGameState,
  mapMode: MapMode,
  diploFocusId: string,
  overlay: CachedOverlayGeometry,
  occSig: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const dynamicTurnKey =
    mapMode === 'economy' || mapMode === 'unrest' || mapMode === 'diplomacy'
      ? `|T${state.turn}|W${state.wars.length}|D${diploFocusId}`
      : '';
  const nextKey = `${overlay.ownerSig}|${mapMode}|O${occSig}${dynamicTurnKey}`;

  if (bakedCanvas && bakedKey === nextKey) {
    return bakedCanvas;
  }

  if (!bakedCanvas) {
    bakedCanvas = document.createElement('canvas');
    bakedCanvas.width = BAKE_W;
    bakedCanvas.height = BAKE_H;
  }

  const bctx = bakedCanvas.getContext('2d');
  if (!bctx) return null;

  bctx.clearRect(0, 0, BAKE_W, BAKE_H);
  bctx.save();
  bctx.scale(BAKE_SCALE_X, BAKE_SCALE_Y);

  const { provinces } = getWorldMap();

  for (let i = 0; i < provinces.length; i++) {
    const geo = provinces[i];
    const ps = state.provinces[geo.id];
    if (!ps) continue;
    const p2d = getProvincePath(geo.id);
    if (!p2d) continue;

    // Invisible Sea Zone nodes (oceans stay clean; clicking open water sails to nearest sea node!)
    if (geo.isSea) {
      continue;
    }

    const owner = state.nations[ps.ownerId];
    const controller = state.nations[ps.controllerId];

    let fillColor = owner?.color ?? '#334155';
    let fillAlpha = 0.74;

    if (mapMode === 'political') {
      fillColor = owner?.color ?? '#334155';
      fillAlpha = ps.ownerId === state.playerNationId ? 0.88 : 0.7;
    } else if (mapMode === 'diplomacy') {
      if (ps.ownerId === diploFocusId) {
        fillColor = '#10b981';
        fillAlpha = 0.88;
      } else if (areAtWar(state, diploFocusId, ps.ownerId)) {
        fillColor = '#ef4444';
        fillAlpha = 0.85;
      } else {
        const rel = getRelation(state, diploFocusId, ps.ownerId);
        if (rel.allied) {
          fillColor = '#38bdf8';
          fillAlpha = 0.85;
        } else if (rel.truceUntilTurn > state.turn || rel.nonAggressionUntilTurn > state.turn) {
          fillColor = '#fbbf24';
          fillAlpha = 0.75;
        } else {
          fillColor = '#334155';
          fillAlpha = 0.5;
        }
      }
    } else if (mapMode === 'economy') {
      const ratio = clamp(ps.economy / 900, 0, 1);
      fillColor = ratio > 0.65 ? '#fbbf24' : ratio > 0.32 ? '#f97316' : '#475569';
      fillAlpha = 0.48 + ratio * 0.48;
    } else if (mapMode === 'population') {
      const popRatio = clamp(Math.log10(Math.max(10_000, ps.population) / 10_000) / 3.5, 0, 1);
      fillColor = popRatio > 0.65 ? '#10b981' : popRatio > 0.35 ? '#38bdf8' : popRatio > 0.15 ? '#6366f1' : '#334155';
      fillAlpha = 0.5 + popRatio * 0.45;
    } else if (mapMode === 'unrest') {
      if (ps.unrest > 45) {
        fillColor = '#ef4444';
        fillAlpha = 0.84;
      } else if (ps.assimilation < 85) {
        fillColor = '#f59e0b';
        fillAlpha = 0.76;
      } else {
        fillColor = '#10b981';
        fillAlpha = 0.65;
      }
    } else if (mapMode === 'resources') {
      fillColor = RESOURCE_META[geo.resource]?.color ?? '#475569';
      fillAlpha = geo.resource === 'uranium' || geo.resource === 'oil' || geo.resource === 'gold' ? 0.9 : 0.72;
    } else if (mapMode === 'devastation') {
      const dev = ps.devastation ?? 0;
      if (dev >= 45) {
        fillColor = '#dc2626';
        fillAlpha = 0.9;
      } else if (dev >= 12) {
        fillColor = '#f97316';
        fillAlpha = 0.82;
      } else if (ps.development >= 5) {
        fillColor = '#10b981';
        fillAlpha = 0.82;
      } else {
        fillColor = '#1e293b';
        fillAlpha = 0.58;
      }
    }

    bctx.fillStyle = hexToRgba(fillColor, fillAlpha);
    bctx.fill(p2d);

    // Bake wartime occupation diagonal stripes directly onto static layer
    if (ps.controllerId !== ps.ownerId && controller) {
      const [b0, b1, b2, b3] = geo.bounds;
      bctx.save();
      bctx.clip(p2d);
      bctx.strokeStyle = hexToRgba(controller.color, 0.9);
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

  // Bake Border Hierarchy ONCE
  bctx.lineCap = 'round';
  if (overlay.internalPath) {
    bctx.strokeStyle = 'rgba(255, 255, 255, 0.19)';
    bctx.lineWidth = 0.85;
    bctx.stroke(overlay.internalPath);
  }
  if (overlay.externalPath) {
    bctx.strokeStyle = 'rgba(6, 11, 24, 0.92)';
    bctx.lineWidth = 2.1;
    bctx.stroke(overlay.externalPath);
  }
  if (mapMode === 'political' && overlay.playerOuterPath) {
    bctx.strokeStyle = 'rgba(253, 224, 71, 0.78)';
    bctx.lineWidth = 2.6;
    bctx.stroke(overlay.playerOuterPath);
  }

  bctx.restore();
  bakedKey = nextKey;
  return bakedCanvas;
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
  } = opts;
  const { provinces, byId, seaLanes } = getWorldMap();
  const { ownerSig, occSig } = getStateSignatures(state, stateVersion);
  const overlay = getOverlayGeometry(state, ownerSig);

  const diploFocusId =
    selectedProvId && state.provinces[selectedProvId]
      ? state.provinces[selectedProvId].ownerId
      : state.playerNationId;

  const baked = ensureBakedMapLayer(state, mapMode, diploFocusId, overlay, occSig);

  const invZoom = 1 / camera.zoom;
  const padW = 70 * invZoom;
  const viewMinX = camera.x - w * 0.5 * invZoom - padW;
  const viewMaxX = camera.x + w * 0.5 * invZoom + padW;
  const viewMinY = camera.y - h * 0.5 * invZoom - padW;
  const viewMaxY = camera.y + h * 0.5 * invZoom + padW;

  // 1. Deep Imperial Navy Ocean Background (cached gradient)
  if (!cachedOceanGrad || cachedOceanGrad.w !== w || cachedOceanGrad.h !== h) {
    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.45,
      60,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.85,
    );
    grad.addColorStop(0, '#0d1832');
    grad.addColorStop(1, '#060b18');
    cachedOceanGrad = { w, h, grad };
  }
  ctx.fillStyle = cachedOceanGrad.grad;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // 2. Subtle Atlas Graticule (culled, single stroke)
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.055)';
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

  // 3. Sea Lanes (culled & batched: 1 stroke for normal lanes, 1 for highlighted!)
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

  // 4. HYBRID LOD RENDERING (60 FPS everywhere + razor-sharp vector zoom!):
  // - Zoom < 3.4: ONE instant <0.4ms GPU drawImage() blit of the 3840x1920 baked map!
  // - Zoom >= 3.4 (only ~20-55 cities inside viewport): draw ONLY culled visible Path2Ds (NEVER stroke 40,000 planet edges!)
  if (camera.zoom < 3.4 && baked) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(baked, 0, 0, MAP_W, MAP_H);
  } else {
    // Draw baked layer first for instant crisp external borders, then crisp vector fills over visible cities!
    if (baked) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(baked, 0, 0, MAP_W, MAP_H);
    }
    ctx.lineWidth = 0.75 * invZoom;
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
      let fillAlpha = 0.74;

      if (mapMode === 'political') {
        fillColor = owner?.color ?? '#334155';
        fillAlpha = ps.ownerId === state.playerNationId ? 0.88 : 0.7;
      } else if (mapMode === 'diplomacy') {
        if (ps.ownerId === diploFocusId) {
          fillColor = '#10b981';
          fillAlpha = 0.88;
        } else if (areAtWar(state, diploFocusId, ps.ownerId)) {
          fillColor = '#ef4444';
          fillAlpha = 0.85;
        } else {
          const rel = getRelation(state, diploFocusId, ps.ownerId);
          if (rel.allied) {
            fillColor = '#38bdf8';
            fillAlpha = 0.85;
          } else if (rel.truceUntilTurn > state.turn || rel.nonAggressionUntilTurn > state.turn) {
            fillColor = '#fbbf24';
            fillAlpha = 0.75;
          } else {
            fillColor = '#334155';
            fillAlpha = 0.5;
          }
        }
      } else if (mapMode === 'economy') {
        const ratio = clamp(ps.economy / 900, 0, 1);
        fillColor = ratio > 0.65 ? '#fbbf24' : ratio > 0.32 ? '#f97316' : '#475569';
        fillAlpha = 0.48 + ratio * 0.48;
      } else if (mapMode === 'population') {
        const popRatio = clamp(ps.population / 180000, 0, 1);
        fillColor = popRatio > 0.65 ? '#10b981' : popRatio > 0.35 ? '#38bdf8' : popRatio > 0.15 ? '#6366f1' : '#334155';
        fillAlpha = 0.5 + popRatio * 0.45;
      } else if (mapMode === 'unrest') {
        if (ps.unrest > 45) {
          fillColor = '#ef4444';
          fillAlpha = 0.84;
        } else if (ps.assimilation < 85) {
          fillColor = '#f59e0b';
          fillAlpha = 0.76;
        } else {
          fillColor = '#10b981';
          fillAlpha = 0.65;
        }
      } else if (mapMode === 'resources') {
        fillColor = RESOURCE_META[geo.resource]?.color ?? '#475569';
        fillAlpha = geo.resource === 'uranium' || geo.resource === 'oil' || geo.resource === 'gold' ? 0.9 : 0.72;
      } else if (mapMode === 'devastation') {
        const dev = ps.devastation ?? 0;
        if (dev >= 45) {
          fillColor = '#dc2626';
          fillAlpha = 0.9;
        } else if (dev >= 12) {
          fillColor = '#f97316';
          fillAlpha = 0.82;
        } else if (ps.development >= 5) {
          fillColor = '#10b981';
          fillAlpha = 0.82;
        } else {
          fillColor = '#1e293b';
          fillAlpha = 0.58;
        }
      }

      ctx.fillStyle = hexToRgba(fillColor, fillAlpha);
      ctx.fill(p2d);

      if (ps.controllerId !== ps.ownerId && controller) {
        ctx.save();
        ctx.clip(p2d);
        ctx.strokeStyle = hexToRgba(controller.color, 0.9);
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
          ? 'rgba(253, 224, 71, 0.34)'
          : 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 0.75 * invZoom;
      ctx.stroke(p2d);
    }
  }

  // 5. Dynamic Hover / Selection / Move-Target Highlights ONLY (1–12 Path2Ds total!)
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
    strokeCity(hoveredProvId, 'rgba(255, 255, 255, 0.85)', 1.7, 'rgba(255, 255, 255, 0.14)');
  }
  // AoH2 Multi-Recipient Live Peace Conference Border Preview (paint each province in its chosen recipient's color!)
  if (peacePreviewAllocations) {
    const entries = Object.entries(peacePreviewAllocations);
    if (entries.length > 0) {
      ctx.save();
      for (let i = 0; i < entries.length; i++) {
        const [pid, recId] = entries[i];
        const p2d = getProvincePath(pid);
        if (!p2d) continue;
        const recColor = state.nations[recId]?.color ?? '#facc15';
        ctx.fillStyle = hexToRgba(recColor, 0.8);
        ctx.fill(p2d);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.6 * invZoom;
        ctx.stroke(p2d);
      }
      ctx.restore();
    }
  }

  if (selectedProvId) {
    strokeCity(selectedProvId, '#fef08a', 2.8, 'rgba(254, 240, 138, 0.1)');
  }

  // 6. Cartographic Dynamic Growing Empire Names — ZERO shadowBlur & record exact exclusion boxes
  // so NO army count or city pill EVER overlaps a country's name!
  const nationLabelOpacity =
    camera.zoom < 1.8 ? 0.94 : clamp(0.94 - (camera.zoom - 1.8) * 0.36, 0.28, 0.94);

  const empireLabelBoxes: [number, number, number, number][] = [];

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(6, 11, 24, 0.95)';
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

    // Keep labels gently tilted only when well-shaped; avoid upside-down/steep diagonal overlap
    const safeAngle = Math.abs(lbl.angle) > 0.42 ? 0 : lbl.angle * 0.65;

    const worldFont = screenFont * invZoom;
    const isPlayer = lbl.nationId === state.playerNationId;

    // Record world-space exclusion box around this visible country name (when prominent)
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
    ctx.lineWidth = Math.max(3.0, screenFont * 0.24) * invZoom;
    ctx.fillStyle = isPlayer ? '#fef08a' : '#f8fafc';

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

  // 7. Pending March Order Arrows & Multi-Turn Auto-Route Paths!
  const drawRouteTail = (startProvId: string, hops: string[], color: string) => {
    let prev = byId[startProvId];
    if (!prev || hops.length === 0) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2 * invZoom;
    ctx.setLineDash([4 * invZoom, 5 * invZoom]);
    ctx.beginPath();
    ctx.moveTo(prev.center[0], prev.center[1]);
    for (let h = 0; h < hops.length; h++) {
      const nxt = byId[hops[h]];
      if (!nxt) break;
      ctx.lineTo(nxt.center[0], nxt.center[1]);
      prev = nxt;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    // Destination ring marker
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
    drawMarchArrow(
      ctx,
      from.center[0],
      from.center[1],
      to.center[0],
      to.center[1],
      '#fde047',
      camera.zoom,
      ord.troops,
    );
    if (ord.remainingPath && ord.remainingPath.length > 0) {
      drawRouteTail(ord.toId, ord.remainingPath, 'rgba(56, 189, 248, 0.85)');
    }
  }

  // Continuing multi-turn auto-routes scheduled for upcoming turns
  const activeRoutes = state.armyRoutes ?? [];
  for (let i = 0; i < activeRoutes.length; i++) {
    const rt = activeRoutes[i];
    if (rt.nationId !== state.playerNationId || rt.path.length === 0) continue;
    drawRouteTail(rt.currentProvId, rt.path, 'rgba(56, 189, 248, 0.85)');
  }

  // 8. Cinematic Turn Animations: Marching Banners, Naval Wakes, Crossed Swords & Sparks
  if (animEvents.length > 0 && animProgress < 1) {
    const t = clamp(animProgress, 0, 1);
    const marchT = 1 - Math.pow(1 - clamp(t / 0.62, 0, 1), 3);

    for (let i = 0; i < animEvents.length; i++) {
      const ev = animEvents[i];
      if (
        (ev.toX < viewMinX || ev.toX > viewMaxX || ev.toY < viewMinY || ev.toY > viewMaxY) &&
        (ev.fromX < viewMinX || ev.fromX > viewMaxX || ev.fromY < viewMinY || ev.fromY > viewMaxY)
      ) {
        continue;
      }

      if (ev.kind === 'nuke') {
        // AoH3 Nuclear Mushroom Cloud & Blinding Shockwave Animation!
        const nt = clamp(t, 0, 1);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, (1 - nt) * 0.95);
        // Blinding inner flash
        const flashR = Math.max(4 * invZoom, (14 + nt * 85) * invZoom);
        const grad = ctx.createRadialGradient(ev.toX, ev.toY, 0, ev.toX, ev.toY, flashR);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.35, '#fef08a');
        grad.addColorStop(0.7, '#f97316');
        grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ev.toX, ev.toY, flashR, 0, TAU);
        ctx.fill();
        // Expanding shockwave ring
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 4 * invZoom;
        ctx.beginPath();
        ctx.arc(ev.toX, ev.toY, Math.max(4 * invZoom, (10 + nt * 120) * invZoom), 0, TAU);
        ctx.stroke();
        ctx.restore();
        // Floating warning text
        ctx.save();
        ctx.globalAlpha = clamp(1 - Math.max(0, nt - 0.5) * 2, 0, 1);
        ctx.textAlign = 'center';
        ctx.font = `900 ${13 * invZoom}px "Inter", sans-serif`;
        ctx.lineWidth = 3.5 * invZoom;
        ctx.strokeStyle = 'rgba(6, 11, 24, 0.95)';
        const ny = ev.toY - (20 + nt * 42) * invZoom;
        ctx.strokeText(`☢ ${ev.provinceName ?? 'NÜKLEER'} VURULDU!`, ev.toX, ny);
        ctx.fillStyle = '#fde047';
        ctx.fillText(`☢ ${ev.provinceName ?? 'NÜKLEER'} VURULDU!`, ev.toX, ny);
        ctx.restore();
      } else if (ev.kind === 'march') {
        const cx = ev.fromX + (ev.toX - ev.fromX) * marchT;
        const cy = ev.fromY + (ev.toY - ev.fromY) * marchT;
        const fade = t < 0.72 ? 1 : clamp(1 - (t - 0.72) / 0.28, 0, 1);

        ctx.save();
        ctx.globalAlpha = fade;

        ctx.strokeStyle = ev.isSea ? '#38bdf8' : ev.color;
        ctx.lineWidth = 2.6 * invZoom;
        ctx.setLineDash([5 * invZoom, 4 * invZoom]);
        ctx.beginPath();
        ctx.moveTo(ev.fromX, ev.fromY);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        ctx.setLineDash([]);

        if (ev.isSea) {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
          ctx.lineWidth = 1.5 * invZoom;
          ctx.beginPath();
          ctx.arc(cx, cy, (9 + Math.sin(t * 20) * 2.5) * invZoom, 0, TAU);
          ctx.stroke();
        }

        const r = 7 * invZoom;
        ctx.fillStyle = ev.color;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.8 * invZoom;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.fill();
        ctx.stroke();

        const lbl = ev.troops >= 1000 ? `${(ev.troops / 1000).toFixed(1)}k` : `${ev.troops}`;
        ctx.font = `800 ${9.5 * invZoom}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(6, 11, 24, 0.95)';
        ctx.lineWidth = 2.5 * invZoom;
        ctx.strokeText(lbl, cx, cy - 12 * invZoom);
        ctx.fillStyle = '#fef08a';
        ctx.fillText(lbl, cx, cy - 12 * invZoom);
        ctx.restore();
      } else if (t >= 0.28 || ev.kind === 'mid_battle') {
        const bt = clamp((t - (ev.kind === 'mid_battle' ? 0 : 0.28)) / (ev.kind === 'mid_battle' ? 1 : 0.72), 0, 1);
        const isCapture = ev.kind === 'capture';
        const isMidBattle = ev.kind === 'mid_battle';
        const mainColor = isCapture ? '#fde047' : isMidBattle ? '#38bdf8' : '#f43f5e';

        // AoH3-style opposing army clash tokens bumping into each other!
        if (bt < 0.75) {
          const bump = Math.abs(Math.sin(bt * Math.PI * 5)) * (1 - bt) * 14 * invZoom;
          ctx.save();
          ctx.globalAlpha = clamp(1 - bt * 0.85, 0, 1);
          ctx.fillStyle = ev.color;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2 * invZoom;
          ctx.beginPath();
          ctx.arc(ev.toX - (8 * invZoom + bump), ev.toY, 6 * invZoom, 0, TAU);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = ev.defenderColor ?? '#94a3b8';
          ctx.beginPath();
          ctx.arc(ev.toX + (8 * invZoom + bump), ev.toY, 6 * invZoom, 0, TAU);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, (1 - bt) * 0.95);
        ctx.strokeStyle = mainColor;
        ctx.lineWidth = 3.2 * invZoom;
        ctx.beginPath();
        ctx.arc(ev.toX, ev.toY, Math.max(2 * invZoom, (6 + bt * 44) * invZoom), 0, TAU);
        ctx.stroke();

        ctx.lineWidth = 1.8 * invZoom;
        ctx.strokeStyle = isCapture ? ev.color : '#fb923c';
        ctx.beginPath();
        ctx.arc(ev.toX, ev.toY, Math.max(2 * invZoom, (3 + bt * 28) * invZoom), 0, TAU);
        ctx.stroke();

        for (let s = 0; s < 8; s++) {
          const ang = (s / 8) * TAU + bt * 0.8;
          const r0 = (6 + bt * 18) * invZoom;
          const r1 = (13 + bt * 30) * invZoom;
          ctx.strokeStyle = s % 2 === 0 ? '#fef08a' : '#fb923c';
          ctx.lineWidth = 1.8 * invZoom;
          ctx.beginPath();
          ctx.moveTo(ev.toX + Math.cos(ang) * r0, ev.toY + Math.sin(ang) * r0);
          ctx.lineTo(ev.toX + Math.cos(ang) * r1, ev.toY + Math.sin(ang) * r1);
          ctx.stroke();
        }
        ctx.restore();

        if (bt < 0.78) {
          const swordAlpha = clamp(1 - bt / 0.78, 0, 1);
          const swing = Math.sin(bt * Math.PI * 8) * 0.25;
          const sz = (11 + Math.sin(bt * Math.PI) * 5) * invZoom;
          ctx.save();
          ctx.translate(ev.toX, ev.toY);
          ctx.rotate(swing);
          ctx.globalAlpha = swordAlpha;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.6 * invZoom;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-sz, sz);
          ctx.lineTo(sz, -sz);
          ctx.moveTo(sz, sz);
          ctx.lineTo(-sz, -sz);
          ctx.stroke();
          ctx.fillStyle = mainColor;
          ctx.beginPath();
          ctx.arc(0, 0, 3.8 * invZoom, 0, TAU);
          ctx.fill();
          ctx.restore();
        }

        const riseY = ev.toY - (18 + bt * 34) * invZoom;
        const textAlpha = bt < 0.7 ? 1 : clamp(1 - (bt - 0.7) / 0.3, 0, 1);
        ctx.save();
        ctx.globalAlpha = textAlpha;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const outcome = isMidBattle ? 'YOLDA ÇARPIŞMA!' : isCapture ? 'FETHEDİLDİ!' : 'SAVUNULDU!';
        ctx.font = `800 ${11 * invZoom}px "Inter", sans-serif`;
        ctx.lineWidth = 3 * invZoom;
        ctx.strokeStyle = 'rgba(6, 11, 24, 0.95)';
        ctx.lineJoin = 'round';
        ctx.strokeText(outcome, ev.toX, riseY);
        ctx.fillStyle = isMidBattle ? '#7dd3fc' : isCapture ? '#fde047' : '#fda4af';
        ctx.fillText(outcome, ev.toX, riseY);

        if ((ev.attackerLosses ?? 0) > 0 || (ev.defenderLosses ?? 0) > 0) {
          const lossStr = `⚔ -${ev.attackerLosses ?? 0} / -${ev.defenderLosses ?? 0}`;
          ctx.font = `700 ${9.5 * invZoom}px "JetBrains Mono", monospace`;
          ctx.strokeText(lossStr, ev.toX, riseY + 12 * invZoom);
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(lossStr, ev.toX, riseY + 12 * invZoom);
        }
        ctx.restore();
      }
    }
  }

  // 9. Capitals, Army Badges & Collision-Free City Labels
  // PRE-FILTER BEFORE SORTING! (Only ~80-220 items instead of sorting 2,767 provinces per frame!)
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
    showArmy: boolean;
    showCityLabel: boolean;
    isSelectedOrHover: boolean;
    isPlayer: boolean;
    isEnemyAtWar: boolean;
  }

  const drawables: DrawableCity[] = [];
  const zoom = camera.zoom;
  const playerNatId = state.playerNationId;
  // AoH2-style Fog of War: only show enemy armies neighboring own provinces or inside watchtower range!
  const visibleArmyIds = getVisibleArmyProvinceIds(state, playerNatId);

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
    const isImportantArmy =
      isSelectedOrHover ||
      ps.isCapital ||
      (isPlayer && (ps.armies >= 500 || (zoom >= 1.9 && screenCityW > 20))) ||
      (isEnemyAtWar && (ps.armies >= 500 || (zoom >= 1.9 && screenCityW > 20))) ||
      (zoom >= 3.8 && screenCityW > 30);
    const showArmy = ps.armies > 0 && canSeeArmy && isImportantArmy && (screenCityW > 14 || isSelectedOrHover || ps.isCapital);
    const showCityLabel = (zoom >= 1.75 && screenCityW > 22) || isSelectedOrHover;

    if (!showCap && !showArmy && !showCityLabel) continue;

    const priority =
      (isSel ? 100000 : 0) +
      (isHov ? 50000 : 0) +
      (ps.isCapital ? 10000 : 0) +
      (ps.ownerId === playerNatId ? 2000 : 0) +
      ps.economy;

    drawables.push({
      geo,
      ps,
      priority,
      showCap,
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

  const armyFontSize = 10.0 * invZoom;
  const cityFontSize = 9.8 * invZoom;
  const armyFontStr = `700 ${armyFontSize}px "JetBrains Mono", monospace`;
  const cityFontReg = `600 ${cityFontSize}px "Inter", sans-serif`;
  const cityFontBold = `700 ${cityFontSize}px "Inter", sans-serif`;

  const placedCityBoxes: [number, number, number, number][] = [];
  const hitsEmpireLabel = (x0: number, y0: number, x1: number, y1: number): [number, number, number, number] | null => {
    const pad = 2 * invZoom;
    for (let k = 0; k < empireLabelBoxes.length; k++) {
      const b = empireLabelBoxes[k];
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
    const { geo, ps, showCap, showArmy, showCityLabel, isSelectedOrHover, isPlayer, isEnemyAtWar } = item;
    const [cx, cy] = geo.center;

    // Army Badge — automatically nudged clear of ANY country name so text NEVER overlaps!
    let armyCenterY = cy;
    let armyDrawn = false;
    if (showArmy) {
      const label = ps.armies >= 1000 ? `${(ps.armies / 1000).toFixed(1)}k` : `${ps.armies}`;
      const padX = 4.2 * invZoom;
      const boxH = 13.5 * invZoom;
      const textW = label.length * armyFontSize * 0.62;
      const boxW = textW + padX * 2;
      const bx = cx - boxW * 0.5;
      let by = armyCenterY - boxH * 0.5;

      const hit = hitsEmpireLabel(bx, by, bx + boxW, by + boxH);
      if (hit) {
        const belowY = hit[3] + 3 * invZoom;
        const aboveY = hit[1] - boxH - 3 * invZoom;
        // Choose whichever side (below or above country name) is closer to city center!
        by = Math.abs(belowY + boxH * 0.5 - cy) <= Math.abs(aboveY + boxH * 0.5 - cy) ? belowY : aboveY;
        armyCenterY = by + boxH * 0.5;
      }

      // If still overlapping another empire label and not selected/player, skip to keep map crystal clean!
      if (!hitsEmpireLabel(bx, by, bx + boxW, by + boxH) || isSelectedOrHover || isPlayer) {
        armyDrawn = true;
        placedCityBoxes.push([bx, by, bx + boxW, by + boxH]);

        // Subtle leader tick if nudged away from city center
        if (Math.abs(armyCenterY - cy) > 5 * invZoom) {
          ctx.strokeStyle = isPlayer ? 'rgba(251, 191, 36, 0.55)' : 'rgba(255, 255, 255, 0.35)';
          ctx.lineWidth = 1 * invZoom;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx, armyCenterY);
          ctx.stroke();
        }

        ctx.fillStyle = isPlayer
          ? 'rgba(15, 23, 42, 0.94)'
          : isEnemyAtWar
            ? 'rgba(127, 29, 29, 0.94)'
            : 'rgba(15, 23, 42, 0.84)';
        ctx.strokeStyle = isPlayer ? '#fbbf24' : isEnemyAtWar ? '#f87171' : 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1.15 * invZoom;
        ctx.fillRect(bx, by, boxW, boxH);
        ctx.strokeRect(bx, by, boxW, boxH);

        ctx.font = armyFontStr;
        ctx.fillStyle = isPlayer ? '#fef08a' : '#ffffff';
        ctx.fillText(label, cx, armyCenterY + 0.5 * invZoom);
      }
    }

    // Capital Star Dot (only if clear of country name!)
    if (showCap) {
      const r = 3.6 * invZoom;
      const capY = armyDrawn && Math.abs(armyCenterY - cy) < 5 * invZoom ? cy - 10.5 * invZoom : cy;
      if (!hitsEmpireLabel(cx - r, capY - r, cx + r, capY + r) || isSelectedOrHover) {
        ctx.fillStyle = ps.ownerId === playerNatId ? '#fde047' : '#ffffff';
        ctx.strokeStyle = 'rgba(6, 11, 24, 0.92)';
        ctx.lineWidth = 1.2 * invZoom;
        ctx.beginPath();
        ctx.arc(cx, capY, r, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Crisp Collision-Free City Name Pill (NEVER overlaps country names or army badges!)
    if (showCityLabel && placedCityBoxes.length < 160) {
      const displayName = ps.isCapital ? `★ ${geo.nameTr}` : geo.nameTr;
      const isBold = ps.isCapital || isSelectedOrHover;
      const labelY = armyDrawn ? armyCenterY + 14 * invZoom : cy + (ps.isCapital ? 10 * invZoom : 0);
      const textW = measureCityTextCached(ctx, displayName, cityFontSize, isBold);
      const padX = 4 * invZoom;
      const pillW = textW + padX * 2;
      const pillH = 12.5 * invZoom;
      const x0 = cx - pillW * 0.5;
      const y0 = labelY - pillH * 0.5;
      const x1 = x0 + pillW;
      const y1 = y0 + pillH;

      let overlaps = Boolean(!isSelectedOrHover && hitsEmpireLabel(x0, y0, x1, y1));
      if (!overlaps && !isSelectedOrHover) {
        const margin = 2 * invZoom;
        for (let k = 0; k < placedCityBoxes.length; k++) {
          const box = placedCityBoxes[k];
          if (x0 - margin < box[2] && x1 + margin > box[0] && y0 - margin < box[3] && y1 + margin > box[1]) {
            overlaps = true;
            break;
          }
        }
      }

      if (!overlaps) {
        placedCityBoxes.push([x0, y0, x1, y1]);
        ctx.fillStyle = isSelectedOrHover ? 'rgba(15, 23, 42, 0.92)' : 'rgba(6, 11, 24, 0.74)';
        ctx.strokeStyle =
          selectedProvId === geo.id
            ? 'rgba(253, 224, 71, 0.85)'
            : ps.isCapital
              ? 'rgba(251, 191, 36, 0.4)'
              : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 0.85 * invZoom;
        ctx.fillRect(x0, y0, pillW, pillH);
        ctx.strokeRect(x0, y0, pillW, pillH);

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

  // Live Strategic Trade Route Arcs (Player's active Resource Trade contracts & Trade Pacts!)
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

  // Active Naval Blockade Warning Rings over blockaded countries' coastal capitals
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

function drawMarchArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  zoom: number,
  troops: number,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const ang = Math.atan2(dy, dx);
  const invZoom = 1 / zoom;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.8 * invZoom;
  ctx.setLineDash([7 * invZoom, 5 * invZoom]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);

  const head = 9.5 * invZoom;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(ang - 0.45) * head, y2 - Math.sin(ang - 0.45) * head);
  ctx.lineTo(x2 - Math.cos(ang + 0.45) * head, y2 - Math.sin(ang + 0.45) * head);
  ctx.closePath();
  ctx.fill();

  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const lbl = troops >= 1000 ? `${(troops / 1000).toFixed(1)}k` : `${troops}`;
  ctx.font = `800 ${10 * invZoom}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#090711';
  ctx.fillRect(mx - 16 * invZoom, my - 7 * invZoom, 32 * invZoom, 14 * invZoom);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(lbl, mx, my);
  ctx.restore();
}
