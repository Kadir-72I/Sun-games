import {
  ADMIN_CONSOLE,
  CAFETERIA_TABLE,
  CORRIDORS,
  MAP_HEIGHT,
  MAP_WIDTH,
  ROOMS,
  SABOTAGE_PANELS,
  SECURITY_CAMERAS,
  SECURITY_CONSOLE,
  SHADOW_WALLS,
  TASK_STATIONS,
  VENTS,
  type Point2D,
} from './map.ts';
import type { PublicAmongView, RoomId } from './types';

export interface ViewportBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const INK = '#18202B';
const HULL_VOID_EDGE = '#0A0E14';
const HULL_SHELL = '#1F2733';
const HULL_CAP = '#2B3440';
const WALL_FACE_TOP = '#4D5B6C';
const WALL_FACE_BOT = '#3C4756';
const HAZARD_YELLOW = '#D8A62E';
const HAZARD_DARK = '#1E242B';

// Deterministic multi-depth deep-space starfield
const SPACE_STARS = Array.from({ length: 240 }, (_, i) => ({
  x: ((i * 7919) % 2800) / 2800,
  y: ((i * 4253) % 1600) / 1600,
  depth: 0.14 + (i % 4) * 0.14,
  r: 0.7 + ((i * 37) % 10) * 0.16,
  twinkle: (i * 1.37) % (Math.PI * 2),
  tint:
    i % 8 === 0
      ? '#93c5fd'
      : i % 13 === 0
        ? '#fde68a'
        : i % 17 === 0
          ? '#c4b5fd'
          : '#f1f5f9',
}));

/** Panoramic exterior glass observation windows carved into the Skeld hull */
const SPACE_WINDOWS: {
  x: number;
  y: number;
  w: number;
  h: number;
  vertical?: boolean;
  mullions?: number;
}[] = [
  // Cafeteria grand northern panoramic observation bay
  { x: 1245, y: 46, w: 330, h: 20, mullions: 2 },
  // Upper Engine & Upper Corridor northern viewports
  { x: 420, y: 106, w: 175, h: 18, mullions: 1 },
  { x: 720, y: 233, w: 125, h: 16 },
  { x: 1765, y: 233, w: 115, h: 16 },
  // Weapons starboard & north glass bays
  { x: 1965, y: 116, w: 165, h: 18, mullions: 1 },
  { x: 2234, y: 232, w: 18, h: 165, vertical: true, mullions: 1 },
  // Navigation / Bridge grand curved bow panoramic windshield
  { x: 2714, y: 610, w: 20, h: 200, vertical: true, mullions: 2 },
  // Shields starboard exterior glass + shield lamp bay
  { x: 2299, y: 1165, w: 18, h: 165, vertical: true, mullions: 1 },
  // Storage & Communications & Lower Engine bottom observation glass
  { x: 1295, y: 1504, w: 195, h: 18, mullions: 1 },
  { x: 1745, y: 1559, w: 145, h: 16 },
  { x: 420, y: 1424, w: 175, h: 18, mullions: 1 },
  // Reactor portside outer glass
  { x: 66, y: 645, w: 18, h: 240, vertical: true, mullions: 1 },
];

/** Exact non-overlapping horizontal corridor spans that get a 2.5D north wall face */
const CORRIDOR_NORTH_WALLS: { x: number; y: number; w: number; hasLamp?: boolean }[] = [
  { x: 640, y: 255, w: 480, hasLamp: true },
  { x: 1700, y: 255, w: 230, hasLamp: true },
  { x: 370, y: 715, w: 40 },
  { x: 525, y: 715, w: 65 },
  { x: 1468, y: 755, w: 172, hasLamp: true },
  { x: 2010, y: 535, w: 45 },
  { x: 2170, y: 635, w: 260, hasLamp: true },
  { x: 640, y: 1270, w: 255, hasLamp: true },
  { x: 1010, y: 1270, w: 170, hasLamp: true },
  { x: 1600, y: 1210, w: 395, hasLamp: true },
];

/** Yellow-black diagonal hazard thresholds at every single room doorway across all 14 rooms */
const DOOR_THRESHOLDS: { x: number; y: number; w: number; h: number }[] = [
  // Cafeteria (west, east, south)
  { x: 1113, y: 255, w: 14, h: 115 },
  { x: 1693, y: 255, w: 14, h: 115 },
  { x: 1352, y: 613, w: 116, h: 14 },
  // Weapons (west, south)
  { x: 1923, y: 255, w: 14, h: 115 },
  { x: 2055, y: 433, w: 115, h: 14 },
  // O2 (east)
  { x: 2003, y: 535, w: 14, h: 115 },
  // Navigation (west)
  { x: 2423, y: 635, w: 14, h: 115 },
  // Shields (north, west)
  { x: 2055, y: 1113, w: 115, h: 14 },
  { x: 1988, y: 1210, w: 14, h: 115 },
  // Communications (north)
  { x: 1755, y: 1358, w: 115, h: 14 },
  // Storage (north, west, east)
  { x: 1352, y: 953, w: 116, h: 14 },
  { x: 1173, y: 1270, w: 14, h: 115 },
  { x: 1593, y: 1210, w: 14, h: 115 },
  // Admin (west)
  { x: 1633, y: 755, w: 14, h: 115 },
  // Electrical (south)
  { x: 895, y: 1243, w: 115, h: 14 },
  // Lower Engine (north, east)
  { x: 410, y: 1113, w: 115, h: 14 },
  { x: 633, y: 1270, w: 14, h: 115 },
  // Reactor (east)
  { x: 363, y: 715, w: 14, h: 115 },
  // Security (west)
  { x: 583, y: 715, w: 14, h: 115 },
  // Upper Engine (south, east)
  { x: 410, y: 423, w: 115, h: 14 },
  { x: 633, y: 255, w: 14, h: 115 },
  // MedBay (north)
  { x: 905, y: 433, w: 115, h: 14 },
];

const ROOM_WALL_STRIPE: Record<RoomId, string> = {
  cafeteria: '#B85D6D',
  weapons: '#4ADE80',
  o2: '#45A37B',
  navigation: '#4E8CE0',
  shields: '#D8A62E',
  communications: '#38BDF8',
  storage: '#B5835A',
  admin: '#B5667B',
  electrical: '#D8A62E',
  lower_engine: '#D97B38',
  reactor: '#38BDF8',
  security: '#4E8AB8',
  upper_engine: '#D97B38',
  medbay: '#45A39B',
};

const TWINKLE_STARS = SPACE_STARS.slice(204);
const STATIC_STARS = SPACE_STARS.slice(0, 204);

let cachedShipCanvas: HTMLCanvasElement | null = null;
const cachedSpaceBackdrops = new Map<string, HTMLCanvasElement>();
const cachedGlowSprites = new Map<string, HTMLCanvasElement>();
const cachedVignetteSprites = new Map<string, HTMLCanvasElement>();
const cachedFlameSprites = new Map<string, HTMLCanvasElement>();

function inBounds(bounds: ViewportBounds, x: number, y: number, pad = 90): boolean {
  return (
    x + pad >= bounds.minX &&
    x - pad <= bounds.maxX &&
    y + pad >= bounds.minY &&
    y - pad <= bounds.maxY
  );
}

/**
 * Returns a pre-baked offscreen radial glow sprite (cached by key) so 60 FPS paths
 * blit via drawImage instead of calling ctx.createRadialGradient dozens of times per frame.
 */
export function getRadialGlowSprite(
  key: string,
  stops: [number, string][],
  size = 128,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const existing = cachedGlowSprites.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (let i = 0; i < stops.length; i++) {
    grad.addColorStop(stops[i][0], stops[i][1]);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  if (cachedGlowSprites.size >= 32) {
    const firstKey = cachedGlowSprites.keys().next().value;
    if (firstKey !== undefined) cachedGlowSprites.delete(firstKey);
  }
  cachedGlowSprites.set(key, canvas);
  return canvas;
}

/**
 * Returns a pre-baked screen-space vignette canvas (transparent center, colored corners)
 * so crisis & lights-out vignettes never allocate radial gradients at 60 FPS.
 */
export function getVignetteSprite(
  key: string,
  innerRatio: number,
  edgeColor: string,
  size = 256,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const existing = cachedVignetteSprites.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size / 2;
  const outerR = Math.SQRT2 * half;
  const grad = ctx.createRadialGradient(half, half, outerR * innerRatio, half, half, outerR);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, edgeColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  if (cachedVignetteSprites.size >= 8) {
    const firstKey = cachedVignetteSprites.keys().next().value;
    if (firstKey !== undefined) cachedVignetteSprites.delete(firstKey);
  }
  cachedVignetteSprites.set(key, canvas);
  return canvas;
}

function getEngineFlameSprite(kind: 'outer' | 'inner'): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const existing = cachedFlameSprites.get(kind);
  if (existing) return existing;

  const w = 64;
  const h = 40;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(w, h / 2, 0, h / 2);
  if (kind === 'outer') {
    grad.addColorStop(0, 'rgba(251, 146, 60, 0.95)');
    grad.addColorStop(0.55, 'rgba(245, 158, 11, 0.65)');
    grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  } else {
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.85)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(0, h / 2);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  cachedFlameSprites.set(kind, canvas);
  return canvas;
}

function getBakedSpaceBackdrop(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const bw = Math.max(1, Math.ceil(width));
  const bh = Math.max(1, Math.ceil(height));
  const key = `${bw}x${bh}`;
  const existing = cachedSpaceBackdrops.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = bw;
  canvas.height = bh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const bg = ctx.createRadialGradient(
    bw * 0.55,
    bh * 0.32,
    40,
    bw * 0.5,
    bh * 0.5,
    Math.max(bw, bh) * 0.9,
  );
  bg.addColorStop(0, '#0D1728');
  bg.addColorStop(0.55, '#070B13');
  bg.addColorStop(1, '#04060A');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, bw, bh);

  const neb1X = bw * 0.25;
  const neb1Y = bh * 0.24;
  const neb1 = ctx.createRadialGradient(neb1X, neb1Y, 15, neb1X, neb1Y, bw * 0.44);
  neb1.addColorStop(0, 'rgba(56, 189, 248, 0.13)');
  neb1.addColorStop(0.55, 'rgba(99, 102, 241, 0.05)');
  neb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = neb1;
  ctx.fillRect(0, 0, bw, bh);

  const neb2X = bw * 0.8;
  const neb2Y = bh * 0.74;
  const neb2 = ctx.createRadialGradient(neb2X, neb2Y, 10, neb2X, neb2Y, bw * 0.36);
  neb2.addColorStop(0, 'rgba(249, 115, 22, 0.10)');
  neb2.addColorStop(0.6, 'rgba(192, 132, 252, 0.04)');
  neb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = neb2;
  ctx.fillRect(0, 0, bw, bh);

  // Curved glowing sunlit planet horizon (seen through Cafeteria, Weapons, Bridge & Shields windows!)
  const planetX = bw * 0.78;
  const planetY = bh * 0.28;
  const planetR = Math.max(105, Math.min(bw, bh) * 0.22);

  const atmo = ctx.createRadialGradient(
    planetX,
    planetY,
    planetR * 0.86,
    planetX,
    planetY,
    planetR * 1.38,
  );
  atmo.addColorStop(0, 'rgba(125, 211, 252, 0.42)');
  atmo.addColorStop(0.45, 'rgba(56, 189, 248, 0.15)');
  atmo.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = atmo;
  ctx.beginPath();
  ctx.arc(planetX, planetY, planetR * 1.38, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(planetX, planetY, planetR, 0, Math.PI * 2);
  ctx.clip();
  const pGrad = ctx.createLinearGradient(
    planetX - planetR,
    planetY - planetR,
    planetX + planetR,
    planetY + planetR,
  );
  pGrad.addColorStop(0, '#7dd3fc');
  pGrad.addColorStop(0.28, '#d4a373');
  pGrad.addColorStop(0.58, '#415a77');
  pGrad.addColorStop(1, '#0b1324');
  ctx.fillStyle = pGrad;
  ctx.fillRect(planetX - planetR, planetY - planetR, planetR * 2, planetR * 2);
  ctx.fillStyle = 'rgba(254, 243, 199, 0.22)';
  ctx.beginPath();
  ctx.ellipse(
    planetX - planetR * 0.18,
    planetY - planetR * 0.26,
    planetR * 0.75,
    planetR * 0.12,
    -0.35,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(planetX, planetY, planetR, -Math.PI * 0.92, -Math.PI * 0.08);
  ctx.stroke();

  // Pre-baked deep background starfield
  for (let i = 0; i < STATIC_STARS.length; i++) {
    const s = STATIC_STARS[i];
    ctx.fillStyle = s.tint;
    ctx.globalAlpha = 0.35 + (i % 5) * 0.12;
    ctx.beginPath();
    ctx.arc(s.x * bw, s.y * bh, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (cachedSpaceBackdrops.size >= 4) {
    const firstKey = cachedSpaceBackdrops.keys().next().value;
    if (firstKey !== undefined) cachedSpaceBackdrops.delete(firstKey);
  }
  cachedSpaceBackdrops.set(key, canvas);
  return canvas;
}

/**
 * LAYER 0: Pre-baked deep-space nebula & sunlit planet horizon + cheap foreground twinkling stars.
 * Rebuilds the offscreen backdrop ONLY when viewport dimensions change!
 */
export function drawDynamicSpaceBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  simTime: number,
): void {
  const backdrop = typeof ctx.drawImage === 'function' ? getBakedSpaceBackdrop(width, height) : null;
  if (backdrop) {
    ctx.drawImage(backdrop, 0, 0, width, height);
  } else {
    ctx.fillStyle = '#070B13';
    ctx.fillRect(0, 0, width, height);
  }

  // Lightweight parallax twinkle overlay for 36 foreground stars (fillRect, zero arc/clip overhead)
  for (let i = 0; i < TWINKLE_STARS.length; i++) {
    const s = TWINKLE_STARS[i];
    const sx =
      (((s.x * width - camX * s.depth * 0.18 + simTime * s.depth * 4) % width) + width) % width;
    const sy = (((s.y * height - camY * s.depth * 0.18) % height) + height) % height;
    const a = 0.34 + 0.62 * (0.5 + 0.5 * Math.sin(simTime * 2.2 + s.twinkle));
    const sz = s.r * 2;
    ctx.fillStyle = s.tint;
    ctx.globalAlpha = a;
    ctx.fillRect(sx - s.r, sy - s.r, sz, sz);
  }
  ctx.globalAlpha = 1;
}

/**
 * LAYER 1 (OFFSCREEN CACHE): Bakes the entire 14-room chamfered 2.5D Skeld starship ONCE!
 */
export function getStaticShipCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedShipCanvas) return cachedShipCanvas;

  const canvas = document.createElement('canvas');
  canvas.width = MAP_WIDTH;
  canvas.height = MAP_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  bakeStaticShip(ctx);
  cachedShipCanvas = canvas;
  return canvas;
}

export function resetStaticShipCache(): void {
  cachedShipCanvas = null;
  cachedSpaceBackdrops.clear();
  cachedGlowSprites.clear();
  cachedVignetteSprites.clear();
  cachedFlameSprites.clear();
}

/* =========================================================================
 * SHARED 2.5D POLYGON & FURNITURE HELPERS (BAKED ONCE)
 * ========================================================================= */

function tracePolygon(ctx: CanvasRenderingContext2D, poly: Point2D[]): void {
  if (poly.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) {
    ctx.lineTo(poly[i].x, poly[i].y);
  }
  ctx.closePath();
}

/** Outwards-inflated chamfered polygon for thick Skeld black outer hull casing */
function inflatePolygon(poly: Point2D[], pad: number): Point2D[] {
  let cx = 0;
  let cy = 0;
  for (const p of poly) {
    cx += p.x;
    cy += p.y;
  }
  cx /= poly.length;
  cy /= poly.length;

  return poly.map((p, i) => {
    const prev = poly[(i - 1 + poly.length) % poly.length];
    const next = poly[(i + 1) % poly.length];
    // Compute outward edge normals for both adjacent edges
    const e1x = p.x - prev.x;
    const e1y = p.y - prev.y;
    const l1 = Math.hypot(e1x, e1y) || 1;
    let n1x = e1y / l1;
    let n1y = -e1x / l1;
    if (n1x * (p.x - cx) + n1y * (p.y - cy) < 0) {
      n1x = -n1x;
      n1y = -n1y;
    }

    const e2x = next.x - p.x;
    const e2y = next.y - p.y;
    const l2 = Math.hypot(e2x, e2y) || 1;
    let n2x = e2y / l2;
    let n2y = -e2x / l2;
    if (n2x * (p.x - cx) + n2y * (p.y - cy) < 0) {
      n2x = -n2x;
      n2y = -n2y;
    }

    const bx = n1x + n2x;
    const by = n1y + n2y;
    const bl = Math.hypot(bx, by) || 1;
    const ux = bx / bl;
    const uy = by / bl;
    const dot = Math.max(0.55, ux * n1x + uy * n1y);
    const dist = pad / dot;
    return { x: p.x + ux * dist, y: p.y + uy * dist };
  });
}

function drawHazardRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  stripe = 8,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = HAZARD_DARK;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = HAZARD_YELLOW;
  const span = w + h + stripe * 2;
  for (let d = -h; d < span; d += stripe * 2) {
    ctx.beginPath();
    ctx.moveTo(x + d, y + h);
    ctx.lineTo(x + d + stripe, y + h);
    ctx.lineTo(x + d + stripe + h, y);
    ctx.lineTo(x + d + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x, y, w, h);
}

function drawHazardFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  border = 9,
): void {
  drawHazardRect(ctx, x, y, w, border, 7);
  drawHazardRect(ctx, x, y + h - border, w, border, 7);
  drawHazardRect(ctx, x, y + border, border, h - border * 2, 7);
  drawHazardRect(ctx, x + w - border, y + border, border, h - border * 2, 7);
}

function drawRivet(ctx: CanvasRenderingContext2D, x: number, y: number, r = 1.5): void {
  ctx.fillStyle = '#242D38';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.arc(x - 0.5, y - 0.5, r * 0.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawNorthWallFacade(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  wallH: number,
  stripeColor: string,
  opts?: {
    warmLamps?: number[];
    vents?: number[];
    pipes?: number[];
    monitors?: number[];
    lightWall?: boolean;
  },
): void {
  if (w < 8) return;
  const capH = 7;
  const faceY = y + capH;
  const faceH = wallH - capH;

  ctx.save();
  ctx.fillStyle = HULL_CAP;
  ctx.fillRect(x, y, w, capH);
  ctx.strokeStyle = HULL_VOID_EDGE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x, y + 0.8);
  ctx.lineTo(x + w, y + 0.8);
  ctx.moveTo(x, faceY);
  ctx.lineTo(x + w, faceY);
  ctx.stroke();

  const grad = ctx.createLinearGradient(x, faceY, x, y + wallH);
  if (opts?.lightWall) {
    grad.addColorStop(0, '#8FA5AA');
    grad.addColorStop(1, '#70878D');
  } else {
    grad.addColorStop(0, WALL_FACE_TOP);
    grad.addColorStop(1, WALL_FACE_BOT);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(x, faceY, w, faceH);

  // Room theme stripe
  ctx.fillStyle = stripeColor;
  ctx.globalAlpha = 0.74;
  ctx.fillRect(x, y + wallH - 9, w, 3.2);
  ctx.globalAlpha = 1;

  // Baseboard steel trim
  ctx.fillStyle = '#28313D';
  ctx.fillRect(x, y + wallH - 4, w, 4);

  // Panel seams & rivets
  const panelStep = w >= 180 ? 64 : 46;
  ctx.strokeStyle = 'rgba(20, 26, 34, 0.55)';
  ctx.lineWidth = 1.4;
  for (let px = x + panelStep; px < x + w - 14; px += panelStep) {
    ctx.beginPath();
    ctx.moveTo(px, faceY);
    ctx.lineTo(px, y + wallH);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.beginPath();
    ctx.moveTo(px + 1.4, faceY + 1);
    ctx.lineTo(px + 1.4, y + wallH - 4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(20, 26, 34, 0.55)';
    drawRivet(ctx, px - 5, faceY + 5, 1.3);
    drawRivet(ctx, px + 5, faceY + 5, 1.3);
    drawRivet(ctx, px - 5, y + wallH - 12, 1.3);
    drawRivet(ctx, px + 5, y + wallH - 12, 1.3);
  }

  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x, y + wallH);
  ctx.lineTo(x + w, y + wallH);
  ctx.stroke();

  // 16px Wall-Foot Ambient Occlusion onto floor
  const ao = ctx.createLinearGradient(x, y + wallH, x, y + wallH + 17);
  ao.addColorStop(0, 'rgba(10, 15, 24, 0.42)');
  ao.addColorStop(1, 'rgba(10, 15, 24, 0)');
  ctx.fillStyle = ao;
  ctx.fillRect(x, y + wallH, w, 17);

  if (opts?.vents) {
    for (const vx of opts.vents) {
      if (vx < x + 12 || vx > x + w - 28) continue;
      ctx.fillStyle = '#2B3542';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(vx, faceY + 5, 22, Math.min(18, faceH - 10), 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#18202B';
      for (let sy = faceY + 9; sy < faceY + Math.min(20, faceH - 6); sy += 3.5) {
        ctx.beginPath();
        ctx.moveTo(vx + 3, sy);
        ctx.lineTo(vx + 19, sy);
        ctx.stroke();
      }
    }
  }

  if (opts?.pipes) {
    for (const px of opts.pipes) {
      if (px < x + 8 || px > x + w - 16) continue;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px, faceY + 1);
      ctx.lineTo(px, y + wallH - 4);
      ctx.moveTo(px + 9, faceY + 1);
      ctx.lineTo(px + 9, y + wallH - 4);
      ctx.stroke();
      ctx.strokeStyle = '#8F7B68';
      ctx.lineWidth = 3.6;
      ctx.stroke();
    }
  }

  if (opts?.monitors) {
    for (const mx of opts.monitors) {
      if (mx < x + 10 || mx > x + w - 26) continue;
      ctx.fillStyle = '#242E3B';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(mx, faceY + 6, 20, 13, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#67E8F9';
      ctx.fillRect(mx + 2.5, faceY + 8.5, 15, 8);
      ctx.fillStyle = '#0E7490';
      ctx.fillRect(mx + 4, faceY + 10.5, 8, 2);
      ctx.fillRect(mx + 4, faceY + 13.5, 11, 1.8);
    }
  }

  if (opts?.warmLamps) {
    for (const lx of opts.warmLamps) {
      if (lx < x + 16 || lx > x + w - 16) continue;
      const cone = ctx.createRadialGradient(lx, y + wallH + 6, 4, lx, y + wallH + 24, 56);
      cone.addColorStop(0, 'rgba(254, 240, 180, 0.30)');
      cone.addColorStop(0.55, 'rgba(253, 224, 140, 0.11)');
      cone.addColorStop(1, 'rgba(253, 224, 140, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(lx - 14, faceY + 9);
      ctx.lineTo(lx + 14, faceY + 9);
      ctx.lineTo(lx + 48, y + wallH + 58);
      ctx.lineTo(lx - 48, y + wallH + 58);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#252F3C';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(lx - 10, faceY + 5, 20, 7, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF3C7';
      ctx.fillRect(lx - 7.5, faceY + 7, 15, 3.5);
    }
  }
  ctx.restore();
}

/** Draws a 38px-tall 2.5D downward-facing wall facade along any 45-degree upper chamfer wall! */
function drawAngledNorthWallFace(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  wallH: number,
  stripeColor: string,
  lightWall = false,
): void {
  ctx.save();
  // Main brushed metal angled wall face
  ctx.fillStyle = lightWall ? '#7D959B' : '#435060';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x2, y2 + wallH);
  ctx.lineTo(x1, y1 + wallH);
  ctx.closePath();
  ctx.fill();

  // Room theme stripe along bottom third
  ctx.strokeStyle = stripeColor;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x1, y1 + wallH - 8);
  ctx.lineTo(x2, y2 + wallH - 8);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Baseboard shadow & bottom ink edge
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x1, y1 + wallH);
  ctx.lineTo(x2, y2 + wallH);
  ctx.stroke();

  // Vertical seam at midpoint
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  ctx.strokeStyle = 'rgba(20, 26, 34, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(mx, my);
  ctx.lineTo(mx, my + wallH);
  ctx.stroke();

  // Soft AO shadow below angled wall
  ctx.fillStyle = 'rgba(10, 15, 24, 0.24)';
  ctx.beginPath();
  ctx.moveTo(x1, y1 + wallH);
  ctx.lineTo(x2, y2 + wallH);
  ctx.lineTo(x2, y2 + wallH + 14);
  ctx.lineTo(x1, y1 + wallH + 14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPipeRun(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  width = 8,
  color = '#7C8B9B',
  highlight = '#B4C2D0',
): void {
  if (pts.length < 2) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);

  ctx.strokeStyle = INK;
  ctx.lineWidth = width + 3;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.strokeStyle = highlight;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = Math.max(1.5, width * 0.28);
  ctx.stroke();
  ctx.restore();
}

function drawRedValve(ctx: CanvasRenderingContext2D, x: number, y: number, r = 9): void {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.arc(x + 1.5, y + 2.5, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#C93A3A';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    ctx.stroke();
  }
  ctx.fillStyle = '#991B1B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSteelCrate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  lip = 12,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(12, 18, 28, 0.34)';
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 6, w, h, 4);
  ctx.fill();

  ctx.fillStyle = '#5B6978';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, y + h - lip - 2, w, lip + 2, 3);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(24, 32, 43, 0.45)';
  ctx.lineWidth = 1.4;
  for (let rx = x + 8; rx < x + w - 6; rx += 8) {
    ctx.beginPath();
    ctx.moveTo(rx, y + h - lip);
    ctx.lineTo(rx, y + h - 2);
    ctx.stroke();
  }

  const topH = h - lip;
  ctx.fillStyle = '#7E8E9E';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, y, w, topH, 3);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#6E7E8E';
  ctx.strokeStyle = '#4B5968';
  ctx.lineWidth = 1.3;
  ctx.strokeRect(x + 5, y + 4, w - 10, Math.max(6, topH - 8));
  ctx.fillRect(x + 6, y + 5, w - 12, Math.max(4, topH - 10));
  for (let rx = x + 11; rx < x + w - 8; rx += 9) {
    ctx.beginPath();
    ctx.moveTo(rx, y + 5);
    ctx.lineTo(rx, y + topH - 5);
    ctx.stroke();
  }
  drawRivet(ctx, x + 3.5, y + 3.5, 1.2);
  drawRivet(ctx, x + w - 3.5, y + 3.5, 1.2);
  drawRivet(ctx, x + 3.5, y + topH - 3.5, 1.2);
  drawRivet(ctx, x + w - 3.5, y + topH - 3.5, 1.2);
  ctx.restore();
}

function drawWoodCrate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  lip = 11,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(12, 18, 28, 0.34)';
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 6, w, h, 3);
  ctx.fill();
  ctx.fillStyle = '#8C5F34';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.fillRect(x, y + h - lip, w, lip);
  ctx.strokeRect(x, y + h - lip, w, lip);

  const topH = h - lip;
  ctx.fillStyle = '#B8834B';
  ctx.fillRect(x, y, w, topH);
  ctx.strokeRect(x, y, w, topH);
  ctx.fillStyle = '#A67440';
  ctx.fillRect(x + 4, y + 4, w - 8, Math.max(6, topH - 8));
  ctx.strokeStyle = '#6E4824';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(x + 4, y + 4, w - 8, Math.max(6, topH - 8));
  ctx.beginPath();
  ctx.moveTo(x + 4, y + topH - 4);
  ctx.lineTo(x + w - 4, y + 4);
  ctx.stroke();
  for (let sy = y + 8; sy < y + topH - 5; sy += 6) {
    ctx.beginPath();
    ctx.moveTo(x + 5, sy);
    ctx.lineTo(x + w - 5, sy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCardboardBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(12, 18, 28, 0.28)';
  ctx.fillRect(x + 3, y + 4, w, h);
  ctx.fillStyle = '#A88258';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.fillRect(x, y + h - 9, w, 9);
  ctx.strokeRect(x, y + h - 9, w, 9);
  const topH = h - 9;
  ctx.fillStyle = '#C9A478';
  ctx.fillRect(x, y, w, topH);
  ctx.strokeRect(x, y, w, topH);
  ctx.fillStyle = '#DFC49C';
  ctx.fillRect(x + 2, y + topH / 2 - 2.5, w - 4, 5);
  ctx.strokeStyle = '#8F6C45';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 1, y + topH / 2);
  ctx.lineTo(x + w - 1, y + topH / 2);
  ctx.stroke();
  ctx.restore();
}

function drawFuelCan(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(12, 18, 28, 0.34)';
  ctx.beginPath();
  ctx.ellipse(x + 10, y + 21, 10, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#C93838';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y + 3, 18, 18, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#E04D4D';
  ctx.fillRect(x + 2, y + 4.5, 14, 5);
  ctx.fillStyle = '#EAB308';
  ctx.fillRect(x + 3, y, 5, 3.5);
  ctx.strokeRect(x + 3, y, 5, 3.5);
  ctx.strokeStyle = '#992222';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x + 4, y + 10);
  ctx.lineTo(x + 14, y + 18);
  ctx.moveTo(x + 14, y + 10);
  ctx.lineTo(x + 4, y + 18);
  ctx.stroke();
  ctx.restore();
}

function drawSwivelChair(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle = 0,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(10, 15, 24, 0.36)';
  ctx.beginPath();
  ctx.arc(2, 4, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2B3542';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
    ctx.stroke();
  }
  ctx.fillStyle = '#475569';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.roundRect(-9, -8, 18, 16, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.roundRect(-11, 5, 22, 6, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawMedBayBed(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(20, 42, 44, 0.24)';
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 5, w, h, 4);
  ctx.fill();
  ctx.fillStyle = '#6B7D88';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, y + 4, w, h - 2, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#F2FAF7';
  ctx.beginPath();
  ctx.roundRect(x + 2, y, w - 4, h - 6, 3.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#90A4AE';
  ctx.fillRect(x, y, 5, h - 5);
  ctx.strokeRect(x, y, 5, h - 5);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#8FA6AE';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(x + 7, y + 4, 15, h - 14, 3);
  ctx.fill();
  ctx.stroke();

  const bx = x + Math.round(w * 0.4);
  const bw = w - Math.round(w * 0.4) - 2;
  ctx.fillStyle = '#45A39B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(bx, y + 1, bw, h - 7, [2, 3, 3, 2]);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#63BFB6';
  ctx.fillRect(bx + 1, y + 2, 7, h - 9);
  ctx.strokeStyle = '#2F7D77';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(bx + 8, y + 2);
  ctx.lineTo(bx + 8, y + h - 7);
  ctx.moveTo(bx + 14, y + Math.round((h - 6) * 0.48));
  ctx.lineTo(bx + bw - 4, y + Math.round((h - 6) * 0.52));
  ctx.stroke();
  ctx.restore();
}

function drawCafeteriaDiningTable(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  seed: number,
): void {
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const ang = (i * Math.PI) / 3 + Math.PI / 6;
    const sx = cx + Math.cos(ang) * 32;
    const sy = cy + Math.sin(ang) * 28;
    ctx.fillStyle = 'rgba(15, 23, 36, 0.30)';
    ctx.beginPath();
    ctx.ellipse(sx + 1.5, sy + 5, 7, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#44586E';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy + 2.5, 6.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7A96B2';
    ctx.beginPath();
    ctx.arc(sx, sy, 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#A6BFD6';
    ctx.beginPath();
    ctx.arc(sx - 1.4, sy - 1.4, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(15, 23, 36, 0.35)';
  ctx.beginPath();
  ctx.ellipse(cx + 2, cy + 9, 26, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3E5875';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 5, 24, 20.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#6083A6';
  ctx.beginPath();
  ctx.ellipse(cx, cy, 24, 20.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(226, 240, 255, 0.32)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 0.5, 21, 17.5, 0, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();

  const trayX = seed % 2 === 0 ? cx + 4 : cx - 11;
  const trayY = seed % 2 === 0 ? cy + 2 : cy - 5;
  ctx.save();
  ctx.translate(trayX, trayY);
  ctx.rotate(seed % 2 === 0 ? -0.18 : 0.22);
  ctx.fillStyle = '#CBD5E1';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(-7, -4.5, 14, 9, 1.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(-5, -3, 5, 4);
  ctx.fillStyle = '#D97757';
  ctx.fillRect(1.5, -2.5, 3.8, 3.5);
  ctx.restore();

  const mugX = seed % 2 === 0 ? cx - 9 : cx + 9;
  const mugY = seed % 2 === 0 ? cy - 5 : cy + 5;
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(mugX, mugY, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#78350F';
  ctx.beginPath();
  ctx.arc(mugX, mugY, 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEngineTurbine(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const cy = y + h / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 18, 0.52)';
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 8, w, h, 14);
  ctx.fill();

  drawPipeRun(
    ctx,
    [
      [x + w - 12, y + 12],
      [x + w + 18, y + 12],
    ],
    9,
    '#74818F',
  );
  drawPipeRun(
    ctx,
    [
      [x + w - 12, y + h - 12],
      [x + w + 18, y + h - 12],
    ],
    9,
    '#74818F',
  );

  ctx.fillStyle = '#3B4450';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 14, y + 9);
  ctx.lineTo(x - 10, y + 15);
  ctx.lineTo(x - 10, y + h - 15);
  ctx.lineTo(x + 14, y + h - 9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const bodyGrad = ctx.createLinearGradient(x, y, x, y + h);
  bodyGrad.addColorStop(0, '#788696');
  bodyGrad.addColorStop(0.45, '#556272');
  bodyGrad.addColorStop(1, '#36404D');
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(x + 10, y, w - 10, h, 12);
  ctx.fill();
  ctx.stroke();

  for (const rx of [x + 22, x + w - 22]) {
    ctx.fillStyle = '#EA8636';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(rx - 5, y + 3, 10, h - 6, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDE68A';
    ctx.fillRect(rx - 2, y + 8, 4, h - 16);
  }

  const coreX = x + 32;
  const coreW = w - 64;
  ctx.fillStyle = '#0F2E42';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(coreX, y + 8, coreW, h - 16, 5);
  ctx.fill();
  ctx.stroke();

  const coreGrad = ctx.createLinearGradient(coreX, y + 10, coreX, y + h - 10);
  coreGrad.addColorStop(0, '#38BDF8');
  coreGrad.addColorStop(0.5, '#BAE6FD');
  coreGrad.addColorStop(1, '#0284C7');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(coreX + 3, y + 11, coreW - 6, h - 22);

  ctx.fillStyle = '#384350';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  for (let sy = y + 16; sy <= y + h - 18; sy += 9) {
    ctx.fillRect(coreX + 2, sy, coreW - 4, 3.5);
    ctx.strokeRect(coreX + 2, sy, coreW - 4, 3.5);
  }
  for (let sx = coreX + 16; sx < coreX + coreW - 8; sx += 16) {
    ctx.fillStyle = '#536273';
    ctx.fillRect(sx, y + 5, 5, h - 10);
    ctx.strokeRect(sx, y + 5, 5, h - 10);
  }

  ctx.fillStyle = '#4B5868';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x + w - 8, cy, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCatwalkGrating(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  railTop = false,
  railBottom = false,
  railLeft = false,
  railRight = false,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(6, 10, 16, 0.42)';
  ctx.fillRect(x + 3, y + 4, w, h);
  ctx.fillStyle = '#6C7886';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#444E5A';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = x + 6; gx < x + w; gx += 8) {
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
  }
  for (let gy = y + 6; gy < y + h; gy += 8) {
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
  }
  ctx.stroke();
  ctx.strokeStyle = '#333D48';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);

  ctx.strokeStyle = '#8E9CAB';
  ctx.lineWidth = 2.4;
  if (railTop) {
    ctx.beginPath();
    ctx.moveTo(x, y + 2);
    ctx.lineTo(x + w, y + 2);
    ctx.stroke();
  }
  if (railBottom) {
    ctx.beginPath();
    ctx.moveTo(x, y + h - 2);
    ctx.lineTo(x + w, y + h - 2);
    ctx.stroke();
  }
  if (railLeft) {
    ctx.beginPath();
    ctx.moveTo(x + 2, y);
    ctx.lineTo(x + 2, y + h);
    ctx.stroke();
  }
  if (railRight) {
    ctx.beginPath();
    ctx.moveTo(x + w - 2, y);
    ctx.lineTo(x + w - 2, y + h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCorridorDeck(
  ctx: CanvasRenderingContext2D,
  c: { x: number; y: number; w: number; h: number },
): void {
  ctx.save();
  ctx.fillStyle = '#6D7987';
  ctx.fillRect(c.x, c.y, c.w, c.h);

  ctx.strokeStyle = '#566270';
  ctx.lineWidth = 1.2;
  for (let gx = c.x + 36; gx < c.x + c.w; gx += 36) {
    ctx.beginPath();
    ctx.moveTo(gx, c.y);
    ctx.lineTo(gx, c.y + c.h);
    ctx.stroke();
  }
  for (let gy = c.y + 36; gy < c.y + c.h; gy += 36) {
    ctx.beginPath();
    ctx.moveTo(c.x, gy);
    ctx.lineTo(c.x + c.w, gy);
    ctx.stroke();
  }

  const isHorizontal = c.w >= c.h;
  if (isHorizontal) {
    const ry = c.y + Math.round(c.h * 0.28);
    const rh = Math.round(c.h * 0.44);
    ctx.fillStyle = '#545F6C';
    ctx.fillRect(c.x, ry, c.w, rh);
    ctx.strokeStyle = '#3E4854';
    ctx.lineWidth = 1.6;
    for (let sx = c.x + 8; sx < c.x + c.w; sx += 9) {
      ctx.beginPath();
      ctx.moveTo(sx, ry + 3);
      ctx.lineTo(sx, ry + rh - 3);
      ctx.stroke();
    }
    ctx.fillStyle = '#8290A0';
    ctx.fillRect(c.x, ry - 2, c.w, 3);
    ctx.fillRect(c.x, ry + rh - 1, c.w, 3);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.1;
    ctx.strokeRect(c.x, ry - 2, c.w, rh + 4);
    for (let rx = c.x + 18; rx < c.x + c.w - 10; rx += 36) {
      drawRivet(ctx, rx, ry - 6, 1.3);
      drawRivet(ctx, rx, ry + rh + 6, 1.3);
    }
  } else {
    const rx = c.x + Math.round(c.w * 0.22);
    const rw = Math.round(c.w * 0.56);
    ctx.fillStyle = '#545F6C';
    ctx.fillRect(rx, c.y, rw, c.h);
    ctx.strokeStyle = '#3E4854';
    ctx.lineWidth = 1.6;
    for (let sy = c.y + 8; sy < c.y + c.h; sy += 9) {
      ctx.beginPath();
      ctx.moveTo(rx + 3, sy);
      ctx.lineTo(rx + rw - 3, sy);
      ctx.stroke();
    }
    ctx.fillStyle = '#8290A0';
    ctx.fillRect(rx - 2, c.y, 3, c.h);
    ctx.fillRect(rx + rw - 1, c.y, 3, c.h);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.1;
    ctx.strokeRect(rx - 2, c.y, rw + 4, c.h);
    for (let ry = c.y + 18; ry < c.y + c.h - 10; ry += 36) {
      drawRivet(ctx, rx - 6, ry, 1.3);
      drawRivet(ctx, rx + rw + 6, ry, 1.3);
    }
  }
  ctx.restore();
}

function drawLockerUnit(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  doors = 2,
  colTop = '#7B8A99',
  colFront = '#5E6C7B',
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(12, 18, 28, 0.32)';
  ctx.fillRect(x + 3, y + 4, w, h);
  ctx.fillStyle = colFront;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.roundRect(x, y + 6, w, h - 6, 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = colTop;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 9, 2);
  ctx.fill();
  ctx.stroke();
  const dw = w / doors;
  for (let i = 0; i < doors; i++) {
    const dx = x + i * dw;
    if (i > 0) {
      ctx.beginPath();
      ctx.moveTo(dx, y + 9);
      ctx.lineTo(dx, y + h);
      ctx.stroke();
    }
    ctx.strokeStyle = '#2B3542';
    ctx.lineWidth = 1.2;
    for (let ly = y + 13; ly <= y + 19; ly += 3) {
      ctx.beginPath();
      ctx.moveTo(dx + 4, ly);
      ctx.lineTo(dx + dw - 4, ly);
      ctx.stroke();
    }
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(dx + dw - 5, y + h - 12, 2.2, 6);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
  }
  ctx.restore();
}

/* =========================================================================
 * MAIN STATIC 14-ROOM SKELD BAKE (RUNS EXACTLY ONCE)
 * ========================================================================= */

function bakeStaticShip(ctx: CanvasRenderingContext2D): void {
  ctx.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

  // 1. Thick Iconic Black-Charcoal Outer Skeld Hull Silhouette wrapping all 14 chamfered polygons + corridors!
  ctx.save();
  // Crisp outer #0A0E14 silhouette
  ctx.fillStyle = HULL_VOID_EDGE;
  for (const c of CORRIDORS) {
    ctx.beginPath();
    ctx.roundRect(c.x - 24, c.y - 24, c.w + 48, c.h + 48, 12);
    ctx.fill();
  }
  for (const r of ROOMS) {
    tracePolygon(ctx, inflatePolygon(r.polygon, 30));
    ctx.fill();
  }

  // Thick dark charcoal-steel hull shell (#1F2733)
  ctx.fillStyle = HULL_SHELL;
  for (const c of CORRIDORS) {
    ctx.beginPath();
    ctx.roundRect(c.x - 18, c.y - 18, c.w + 36, c.h + 36, 9);
    ctx.fill();
  }
  for (const r of ROOMS) {
    tracePolygon(ctx, inflatePolygon(r.polygon, 23));
    ctx.fill();
  }

  // Inner beveled hull rim (#2B3440) + subtle crisp highlight edge
  ctx.fillStyle = HULL_CAP;
  ctx.strokeStyle = 'rgba(148, 168, 192, 0.26)';
  ctx.lineWidth = 2;
  for (const c of CORRIDORS) {
    ctx.beginPath();
    ctx.roundRect(c.x - 11, c.y - 11, c.w + 22, c.h + 22, 6);
    ctx.fill();
  }
  for (const r of ROOMS) {
    tracePolygon(ctx, inflatePolygon(r.polygon, 14));
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 2. Corridors: Bright Steel Plates + Riveted Center Metal Grating Walkways
  for (const c of CORRIDORS) {
    drawCorridorDeck(ctx, c);
  }

  // Corridor side copper/steel pipe runs along main vertical spines
  drawPipeRun(
    ctx,
    [
      [417, 438],
      [417, 708],
    ],
    6,
    '#9A7656',
    '#CFA987',
  );
  drawPipeRun(
    ctx,
    [
      [417, 838],
      [417, 1108],
    ],
    6,
    '#9A7656',
    '#CFA987',
  );
  drawPipeRun(
    ctx,
    [
      [1359, 628],
      [1359, 948],
    ],
    6,
    '#8B6C52',
    '#C4A383',
  );
  drawPipeRun(
    ctx,
    [
      [2162, 448],
      [2162, 628],
    ],
    6,
    '#7A8B9C',
    '#B8C7D6',
  );
  drawPipeRun(
    ctx,
    [
      [2162, 758],
      [2162, 1108],
    ],
    6,
    '#7A8B9C',
    '#B8C7D6',
  );

  // Corridor 2.5D North Walls (non-overlapping horizontal runs only!)
  for (const cw of CORRIDOR_NORTH_WALLS) {
    drawNorthWallFacade(ctx, cw.x, cw.y, cw.w, 26, '#6A7B8F', {
      warmLamps: cw.hasLamp
        ? cw.w >= 320
          ? [cw.x + cw.w * 0.28, cw.x + cw.w * 0.72]
          : [cw.x + cw.w * 0.5]
        : undefined,
      pipes: cw.w >= 110 ? [cw.x + 18, cw.x + cw.w - 28] : undefined,
      vents: cw.w >= 170 ? [cw.x + cw.w * 0.5 + 34] : undefined,
    });
  }

  // 3. All 14 Chamfered Rooms: Unique Reference-Matched Bright Floors + 38px 2.5D North & Angled Chamfer Walls + AO!
  for (const r of ROOMS) {
    const { x, y, w, h } = r.rect;
    const ch = r.chamfers;
    const tl = ch.tl ?? 0;
    const tr = ch.tr ?? 0;

    ctx.save();
    tracePolygon(ctx, r.polygon);
    ctx.clip();

    if (r.id === 'cafeteria') {
      // 1) KAFETERYA: Octagonal airy slate-grey large plates (#8EA0B2 / #8093A6)
      const tile = 56;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#8093A6' : '#8EA0B2';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = '#6A7C8F';
      ctx.lineWidth = 1.4;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      for (let gx = x + tile; gx < x + w; gx += tile) {
        for (let gy = y + tile; gy < y + h; gy += tile) {
          ctx.fillStyle = '#738598';
          ctx.beginPath();
          ctx.moveTo(gx, gy - 5);
          ctx.lineTo(gx + 5, gy);
          ctx.lineTo(gx, gy + 5);
          ctx.lineTo(gx - 5, gy);
          ctx.closePath();
          ctx.fill();
          drawRivet(ctx, gx - 8, gy - 8, 1.2);
          drawRivet(ctx, gx + 8, gy + 8, 1.2);
        }
      }
      // Center medallion ring around Emergency Table
      ctx.strokeStyle = 'rgba(66, 86, 108, 0.45)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 84, 0, Math.PI * 2);
      ctx.stroke();
    } else if (r.id === 'medbay') {
      // 2) REVİR: Sterile bright pale mint-white ceramic tiles (#D8EEE7 / #C7E3DA)
      const tile = 32;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#C7E3DA' : '#D8EEE7';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = '#A9CFC3';
      ctx.lineWidth = 1.2;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(69, 163, 155, 0.14)';
      ctx.fillRect(x + 115, y + 122, 26, 72);
      ctx.fillRect(x + 92, y + 145, 72, 26);
    } else if (r.id === 'admin') {
      // 3) YÖNETİM: Warm burgundy-slate Skeld floor (#6E545E / #5E464F)
      const tile = 44;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#5E464F' : '#6E545E';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = '#4B363E';
      ctx.lineWidth = 1.3;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      // Recessed cable channel feeding central Admin Holo-Table
      ctx.fillStyle = '#3B2C32';
      ctx.fillRect(x + 146, y + 38, 12, 250);
    } else if (r.id === 'reactor') {
      // 4) REAKTÖR: Perforated dark industrial steel grid (#4A535E / #3E4650)
      const tile = 44;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#3E4650' : '#4A535E';
          ctx.fillRect(gx, gy, tile, tile);
          ctx.fillStyle = '#2B323A';
          for (let dx = 9; dx < tile - 5; dx += 9) {
            for (let dy = 9; dy < tile - 5; dy += 9) {
              ctx.fillRect(gx + dx, gy + dy, 3, 3);
            }
          }
        }
      }
      ctx.strokeStyle = '#2D343D';
      ctx.lineWidth = 1.8;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
    } else if (r.id === 'electrical') {
      // 5) ELEKTRİK: Warm copper-slate square plates (#645654 / #554847)
      const tile = 38;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#554847' : '#645654';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = '#3F3534';
      ctx.lineWidth = 1.4;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
    } else if (r.id === 'upper_engine' || r.id === 'lower_engine') {
      // 6) ÜST & ALT MOTOR: Dark machinery pit + cooling pipes + red valves + catwalk walkways
      ctx.fillStyle = '#2B323B';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#20262E';
      ctx.lineWidth = 2;
      for (let gx = x + 32; gx < x + w; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y + 32; gy < y + h; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      const pitY = r.id === 'upper_engine' ? y + 258 : y + 54;
      drawPipeRun(
        ctx,
        [
          [x + 14, pitY],
          [x + w - 14, pitY],
        ],
        13,
        '#7A848E',
        '#B6C1CC',
      );
      drawPipeRun(
        ctx,
        [
          [x + 14, pitY + 24],
          [x + w - 14, pitY + 24],
        ],
        9,
        '#8D745E',
        '#C7AD95',
      );
      drawRedValve(ctx, x + 185, pitY, 10);
      drawRedValve(ctx, x + 268, pitY, 10);

      if (r.id === 'upper_engine') {
        drawCatwalkGrating(ctx, x + 90, y + 125, 115, 175, false, false, true, true);
        drawCatwalkGrating(ctx, x + 195, y + 125, w - 195, 115, true, true, false, false);
        drawCatwalkGrating(ctx, x + 22, y + 125, 78, 120, true, true, true, false);
      } else {
        drawCatwalkGrating(ctx, x + 90, y, 115, 175, false, false, true, true);
        drawCatwalkGrating(ctx, x + 195, y + 150, w - 195, 115, true, true, false, false);
        drawCatwalkGrating(ctx, x + 22, y + 55, 78, 120, true, true, true, false);
      }
    } else if (r.id === 'storage') {
      // 7) DEPO: Warm industrial concrete-steel plates (#877868 / #786A5C)
      const tile = 64;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#786A5C' : '#877868';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.fillStyle = 'rgba(54, 44, 34, 0.14)';
      ctx.beginPath();
      ctx.ellipse(x + 135, y + 175, 42, 26, 0.3, 0, Math.PI * 2);
      ctx.ellipse(x + 285, y + 365, 48, 30, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5D5146';
      ctx.lineWidth = 1.6;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      for (let gx = x + tile; gx < x + w; gx += tile) {
        for (let gy = y + tile; gy < y + h; gy += tile) {
          drawRivet(ctx, gx - 6, gy - 6, 1.4);
          drawRivet(ctx, gx + 6, gy + 6, 1.4);
        }
      }
    } else if (r.id === 'security') {
      // 8) GÜVENLİK: Cool dark tech slate (#54606E / #495462)
      const tile = 44;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#495462' : '#54606E';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = '#3B4552';
      ctx.lineWidth = 1.4;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      ctx.fillStyle = '#353F4B';
      ctx.fillRect(x + 26, y + 60, 12, 220);
      ctx.fillRect(x + 26, y + 230, 140, 12);
    } else if (r.id === 'weapons') {
      // 9) SİLAHLAR: Metallic plate tactical deck (#606D7B / #54606E)
      const tile = 44;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#54606E' : '#606D7B';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = '#404C59';
      ctx.lineWidth = 1.4;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      // Subtle green tactical targeting reticle on deck
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.20)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(2110, 235, 62, 0, Math.PI * 2);
      ctx.stroke();
    } else if (r.id === 'o2') {
      // 10) O₂: Clean light grey-green sterile oxygen deck (#8EA59A / #7F968B)
      const tile = 36;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#7F968B' : '#8EA59A';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = '#688075';
      ctx.lineWidth = 1.2;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
    } else if (r.id === 'navigation') {
      // 11) KÖPRÜ: Deep steel-blue command deck (#56657A / #4B596D) + holographic compass arcs
      const tile = 44;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#4B596D' : '#56657A';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = '#3C495B';
      ctx.lineWidth = 1.3;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(147, 197, 253, 0.10)';
      ctx.fillRect(x, y + 118, w - 45, 115);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.25)';
      ctx.lineWidth = 1.8;
      for (const rad of [74, 132, 190]) {
        ctx.beginPath();
        ctx.arc(x + w - 12, y + h / 2, rad, Math.PI * 0.56, Math.PI * 1.44);
        ctx.stroke();
      }
    } else if (r.id === 'shields') {
      // 12) KALKANLAR (NEW): Warm gold-slate metal plates (#7A7466 / #6D675A)
      const tile = 46;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#6D675A' : '#7A7466';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = '#575246';
      ctx.lineWidth = 1.4;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      // Golden hexagonal floor energy emblem
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.24)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(2185, 1340, 56, 0, Math.PI * 2);
      ctx.stroke();
    } else if (r.id === 'communications') {
      // 13) İLETİŞİM (NEW): Dark navy-steel deck (#4E5B6B / #434F5E)
      const tile = 42;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#434F5E' : '#4E5B6B';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = '#36404D';
      ctx.lineWidth = 1.3;
      for (let gx = x; gx <= x + w; gx += tile) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy <= y + h; gy += tile) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      ctx.fillStyle = '#333E4B';
      ctx.fillRect(x + 95, y + 60, 135, 12);
    }

    // 38px Thick 2.5D North Front-Facing Walls (plus angled 45° upper chamfer wall faces!)
    const wallH = 38;
    const stripe = ROOM_WALL_STRIPE[r.id];
    const lightWall = r.id === 'medbay';

    if (tl > 0) {
      drawAngledNorthWallFace(ctx, x, y + tl, x + tl, y, wallH, stripe, lightWall);
    }
    if (tr > 0) {
      drawAngledNorthWallFace(ctx, x + w - tr, y, x + w, y + tr, wallH, stripe, lightWall);
    }

    const northStart = x + tl;
    const northEnd = x + w - tr;

    if (r.id === 'lower_engine') {
      drawNorthWallFacade(ctx, northStart, y, 410 - northStart, wallH, stripe, { vents: [345] });
      drawNorthWallFacade(ctx, 525, y, northEnd - 525, wallH, stripe, { warmLamps: [580], pipes: [555] });
    } else if (r.id === 'medbay') {
      drawNorthWallFacade(ctx, northStart, y, 905 - northStart, wallH, stripe, { lightWall });
      drawNorthWallFacade(ctx, 1020, y, northEnd - 1020, wallH, stripe, { lightWall, pipes: [1042] });
    } else if (r.id === 'storage') {
      drawNorthWallFacade(ctx, northStart, y, 1352 - northStart, wallH, stripe, { warmLamps: [1298] });
      drawNorthWallFacade(ctx, 1468, y, northEnd - 1468, wallH, stripe, { warmLamps: [1534], pipes: [1494] });
    } else if (r.id === 'shields') {
      drawNorthWallFacade(ctx, northStart, y, 2055 - northStart, wallH, stripe);
      drawNorthWallFacade(ctx, 2170, y, northEnd - 2170, wallH, stripe, { warmLamps: [2230], vents: [2192] });
    } else if (r.id === 'communications') {
      drawNorthWallFacade(ctx, northStart, y, 1755 - northStart, wallH, stripe, { warmLamps: [1708] });
      drawNorthWallFacade(ctx, 1870, y, northEnd - 1870, wallH, stripe, { monitors: [1902] });
    } else {
      const nw = northEnd - northStart;
      drawNorthWallFacade(ctx, northStart, y, nw, wallH, stripe, {
        lightWall,
        warmLamps:
          r.id === 'cafeteria'
            ? [northStart + 90, northStart + nw * 0.5, northEnd - 90]
            : [northStart + nw * 0.5],
        vents:
          r.id === 'cafeteria'
            ? [northStart + nw * 0.5 + 48]
            : r.id === 'reactor'
              ? [northStart + 18, northEnd - 44]
              : [northStart + 18],
        pipes:
          r.id === 'cafeteria'
            ? [northStart + 36, northEnd - 42]
            : [northEnd - 40],
        monitors:
          r.id === 'cafeteria'
            ? [northStart + nw * 0.5 + 88]
            : r.id === 'security' || r.id === 'admin' || r.id === 'navigation' || r.id === 'weapons'
              ? [northEnd - 72]
              : undefined,
      });
    }

    // Subtle interior Ambient Occlusion along south, west, east edges
    const aoBot = ctx.createLinearGradient(x, y + h - 16, x, y + h);
    aoBot.addColorStop(0, 'rgba(10, 15, 24, 0)');
    aoBot.addColorStop(1, 'rgba(10, 15, 24, 0.28)');
    ctx.fillStyle = aoBot;
    ctx.fillRect(x, y + h - 16, w, 16);

    const aoLeft = ctx.createLinearGradient(x, y, x + 14, y);
    aoLeft.addColorStop(0, 'rgba(10, 15, 24, 0.26)');
    aoLeft.addColorStop(1, 'rgba(10, 15, 24, 0)');
    ctx.fillStyle = aoLeft;
    ctx.fillRect(x, y + wallH, 14, h - wallH);

    const aoRight = ctx.createLinearGradient(x + w - 14, y, x + w, y);
    aoRight.addColorStop(0, 'rgba(10, 15, 24, 0)');
    aoRight.addColorStop(1, 'rgba(10, 15, 24, 0.26)');
    ctx.fillStyle = aoRight;
    ctx.fillRect(x + w - 14, y + wallH, 14, h - wallH);

    // Subtle crisp room label watermark
    ctx.fillStyle =
      r.id === 'medbay'
        ? 'rgba(30, 74, 72, 0.22)'
        : r.id === 'cafeteria' || r.id === 'storage' || r.id === 'o2'
          ? 'rgba(24, 34, 46, 0.24)'
          : 'rgba(226, 236, 248, 0.24)';
    ctx.font = '800 16px "Space Grotesk", Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(r.name.toUpperCase(), x + w / 2, y + 62);

    ctx.restore();
  }

  // 4. RICH ROOM-SPECIFIC 2.5D FURNITURE & PROPS (ALL 14 ROOMS — ZERO RUNTIME FPS COST!)

  // --- 1) KAFETERYA: Lockers, Trash Bins, 4 Dining Tables (matching SOLID_OBSTACLES), Central Emergency Table ---
  ctx.save();
  drawLockerUnit(ctx, 1300, 82, 48, 34, 2, '#8A9AA9', '#647382');
  // Trash bins along north wall
  for (const bx of [1360, 1502]) {
    ctx.fillStyle = 'rgba(12,18,28,0.32)';
    ctx.beginPath();
    ctx.ellipse(bx, 114, 9, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6D7A88';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx - 8, 94, 16, 20, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#384350';
    ctx.beginPath();
    ctx.ellipse(bx, 95, 6.5, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 4 Detailed Dining Tables with 6 bolted stools, trays & mugs (aligned 1:1 with SOLID_OBSTACLES!)
  drawCafeteriaDiningTable(ctx, 1235, 195, 0);
  drawCafeteriaDiningTable(ctx, 1585, 195, 1);
  drawCafeteriaDiningTable(ctx, 1235, 495, 2);
  drawCafeteriaDiningTable(ctx, 1585, 495, 3);

  // Central Cafeteria 2.5D Emergency Meeting Table (1410, 345) + 4 Curved Benches
  const cx = CAFETERIA_TABLE.x;
  const cy = CAFETERIA_TABLE.y;
  ctx.fillStyle = 'rgba(12, 18, 28, 0.42)';
  ctx.beginPath();
  ctx.ellipse(cx + 3, cy + 12, 66, 60, 0, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 4; i++) {
    const a0 = i * (Math.PI / 2) + 0.18;
    const a1 = (i + 1) * (Math.PI / 2) - 0.18;
    ctx.fillStyle = '#3E5773';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy + 5, 62, a0, a1);
    ctx.arc(cx, cy + 5, 50, a1, a0, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6B8CAE';
    ctx.beginPath();
    ctx.arc(cx, cy, 62, a0, a1);
    ctx.arc(cx, cy, 50, a1, a0, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = '#3A526B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, cy + 7, 47, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#6284A6';
  ctx.beginPath();
  ctx.arc(cx, cy, 47, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#4B6987';
  ctx.strokeStyle = '#2B3E52';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, 35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  drawHazardFrame(ctx, cx - 22, cy - 22, 44, 44, 6);
  ctx.fillStyle = '#9BAAB8';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.fillRect(cx - 16, cy - 16, 32, 32);
  ctx.strokeRect(cx - 16, cy - 16, 32, 32);
  ctx.restore();

  // --- 2) REVİR / MEDBAY (850..1085, 440..790): 3 Turquoise Beds on left, EKG wall monitor, Medical Cabinet, 4-Prong Scanner ---
  ctx.save();
  // Sterile White Medical Cabinet + EKG monitor on top-left & top-right of MedBay
  drawLockerUnit(ctx, 1030, 452, 44, 34, 2, '#E5F2EE', '#C8DFD8');
  ctx.fillStyle = '#25313D';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(858, 452, 42, 24, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0D2622';
  ctx.fillRect(861, 455, 36, 18);

  // Lab Workbench + 4 Glass Specimen Tubes on right wall
  ctx.fillStyle = 'rgba(20, 42, 44, 0.22)';
  ctx.fillRect(1026, 514, 52, 86);
  ctx.fillStyle = '#8FA6AE';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.roundRect(1024, 512, 52, 84, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#DCECE7';
  ctx.beginPath();
  ctx.roundRect(1024, 506, 52, 78, 3);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const ty = 514 + i * 17;
    ctx.fillStyle = '#0E3A3E';
    ctx.strokeStyle = '#2DD4BF';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(1042, ty, 24, 12, 5);
    ctx.fill();
    ctx.stroke();
  }

  // 3 Detailed 2.5D Revir Beds stacked neatly along left wall (just like Reference Image 2!)
  drawMedBayBed(ctx, 858, 505, 68, 38);
  drawMedBayBed(ctx, 858, 566, 68, 38);
  drawMedBayBed(ctx, 858, 627, 68, 38);

  // 4-Prong Emerald Circular MedBay Scanner Platform at (1015, 710)
  const scX = 1015;
  const scY = 710;
  ctx.fillStyle = 'rgba(16, 185, 129, 0.20)';
  ctx.beginPath();
  ctx.arc(scX, scY, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#738A8F';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(scX, scY + 3, 33, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#B8CECC';
  ctx.beginPath();
  ctx.arc(scX, scY, 33, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const scanGrad = ctx.createRadialGradient(scX, scY, 4, scX, scY, 24);
  scanGrad.addColorStop(0, '#A7F3D0');
  scanGrad.addColorStop(0.6, '#34D399');
  scanGrad.addColorStop(1, '#059669');
  ctx.fillStyle = scanGrad;
  ctx.beginPath();
  ctx.arc(scX, scY, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    ctx.save();
    ctx.translate(scX + Math.cos(ang) * 28, scY + Math.sin(ang) * 28);
    ctx.rotate(ang);
    ctx.fillStyle = '#8AA0A6';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-7, -8, 14, 16, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#D6E8E4';
    ctx.beginPath();
    ctx.roundRect(-5, -6, 9, 10, 3);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // --- 3) REAKTÖR (90..370, 540..990): Hazard Bay, 8 Cooling Pipes, Cylindrical Core (122..190, 715..815) ---
  ctx.save();
  const rcx = 156;
  const rcy = 765;
  drawHazardFrame(ctx, rcx - 62, rcy - 78, 124, 156, 8);
  ctx.fillStyle = '#242C36';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(rcx, rcy, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(rcx, rcy, 41, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8 + Math.PI / 8;
    const x1 = rcx + Math.cos(a) * 28;
    const y1 = rcy + Math.sin(a) * 28;
    const x2 = rcx + Math.cos(a) * 52;
    const y2 = rcy + Math.sin(a) * 52;
    drawPipeRun(
      ctx,
      [
        [x1, y1],
        [x2, y2],
      ],
      7.5,
      '#6E7D8C',
      '#B5C4D4',
    );
    ctx.fillStyle = '#4B5766';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x2, y2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#3D4856';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(122, 715, 68, 100, 16);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#6A7B8E';
  ctx.beginPath();
  ctx.ellipse(rcx, 726, 29, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.ellipse(rcx, 724, 15, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // --- 4) ELEKTRİK (845..1135, 890..1250): Blind Divider Wall (985..1135, 1055..1083), Fuse Boxes, Cable Bundles, 3-Coil Blue Transformer ---
  ctx.save();
  // North wall high-voltage fuse & breaker boxes with yellow warning triangles
  for (const bx of [864, 944, 1012, 1072]) {
    ctx.fillStyle = 'rgba(10, 14, 20, 0.36)';
    ctx.fillRect(bx + 3, 902, 40, 32);
    ctx.fillStyle = '#5D6A78';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(bx, 898, 40, 32, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7A8998';
    ctx.fillRect(bx + 3, 901, 34, 9);
    ctx.fillStyle = '#EAB308';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bx + 20, 913);
    ctx.lineTo(bx + 27, 925);
    ctx.lineTo(bx + 13, 925);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Metal floor cable conduits + red/blue/yellow wire bundles routed into Main Transformer (1048, 1152)
  const drawConduit = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = '#6C7886';
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.restore();
  };
  drawConduit(918, 930, 918, 1165);
  drawConduit(918, 1165, 1030, 1165);
  drawConduit(1030, 930, 1030, 1055);

  const elecCables: { col: string; pts: [number, number][] }[] = [
    { col: '#D64545', pts: [[954, 930], [938, 1018], [942, 1135]] },
    { col: '#3B82D6', pts: [[966, 930], [952, 1022], [958, 1135]] },
    { col: '#E5B82E', pts: [[978, 930], [964, 1024], [974, 1135]] },
  ];
  for (const cab of elecCables) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cab.pts[0][0], cab.pts[0][1]);
    ctx.quadraticCurveTo(cab.pts[1][0], cab.pts[1][1], cab.pts[2][0], cab.pts[2][1]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5.4;
    ctx.stroke();
    ctx.strokeStyle = cab.col;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // 2.5D Blue Main Transformer with 3 Porcelain Insulator Coils (1016, 1135) — safely inside lower-right corner!
  const trX = 1016;
  const trY = 1134;
  ctx.fillStyle = 'rgba(10, 14, 20, 0.42)';
  ctx.beginPath();
  ctx.roundRect(trX + 4, trY + 6, 66, 50, 5);
  ctx.fill();
  ctx.fillStyle = '#36506C';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(trX, trY + 14, 66, 36, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#53779C';
  ctx.beginPath();
  ctx.roundRect(trX, trY + 4, 66, 20, 4);
  ctx.fill();
  ctx.stroke();
  for (const cxCoil of [trX + 15, trX + 33, trX + 51]) {
    ctx.fillStyle = '#CBD5E1';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cxCoil - 5, trY - 8, 10, 15, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(cxCoil, trY - 8, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // ICONIC ELECTRICAL INTERIOR BLIND PARTITION WALL (exact SOLID_OBSTACLE 985..1135, 1055..1083!)
  ctx.fillStyle = 'rgba(10, 15, 24, 0.42)';
  ctx.fillRect(985, 1083, 150, 14);
  ctx.fillStyle = WALL_FACE_BOT;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.fillRect(985, 1066, 150, 17);
  ctx.strokeRect(985, 1066, 150, 17);
  ctx.fillStyle = HULL_CAP;
  ctx.fillRect(985, 1055, 150, 12);
  ctx.strokeRect(985, 1055, 150, 12);
  ctx.fillStyle = '#D8A62E';
  ctx.fillRect(988, 1076, 144, 3);
  ctx.restore();

  // --- 5) ÜST & ALT MOTOR: Giant Horizontal 2.5D Turbine Engines (exact SOLID_OBSTACLES!) ---
  drawEngineTurbine(ctx, 430, 182, 120, 72);
  drawEngineTurbine(ctx, 430, 1296, 120, 72);

  // --- 6) DEPO / STORAGE (1180..1600, 960..1500): Center Cargo Stack Obstacle + Corner Crates + Fuel Cans + Garbage Chute ---
  ctx.save();
  // Central stacked cargo cluster aligned 1:1 with SOLID_OBSTACLE { x: 1345, y: 1165, w: 92, h: 112 }
  drawSteelCrate(ctx, 1345, 1218, 92, 59);
  drawWoodCrate(ctx, 1348, 1168, 52, 48);
  drawSteelCrate(ctx, 1384, 1180, 52, 44);
  drawCardboardBox(ctx, 1354, 1210, 34, 30);

  // Top-left perimeter cluster (clear of wiring at 1245, 1065 and west door y=1270..1385)
  drawSteelCrate(ctx, 1192, 1110, 56, 48);
  drawWoodCrate(ctx, 1196, 1164, 48, 42);
  drawFuelCan(ctx, 1254, 1122);

  // Top-right perimeter cluster
  drawSteelCrate(ctx, 1520, 1014, 64, 52);
  drawSteelCrate(ctx, 1524, 994, 56, 40);
  drawCardboardBox(ctx, 1474, 1034, 40, 34);
  drawFuelCan(ctx, 1456, 1016);

  // Bottom-left pallet + crates (respecting BL chamfer 80)
  drawWoodCrate(ctx, 1264, 1434, 48, 42);
  drawCardboardBox(ctx, 1318, 1444, 36, 32);
  drawFuelCan(ctx, 1362, 1452);

  // Yellow-Black Hazard-Framed Circular Garbage Chute Hatch at task_chute_storage (1515, 1410)
  const gcx = 1515;
  const gcy = 1410;
  drawHazardFrame(ctx, gcx - 32, gcy - 32, 64, 64, 7);
  ctx.fillStyle = '#4B5766';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.fillRect(gcx - 25, gcy - 25, 50, 50);
  ctx.strokeRect(gcx - 25, gcy - 25, 50, 50);
  const chuteGrad = ctx.createRadialGradient(gcx, gcy + 4, 4, gcx, gcy, 20);
  chuteGrad.addColorStop(0, '#090D14');
  chuteGrad.addColorStop(0.7, '#1E2733');
  chuteGrad.addColorStop(1, '#586675');
  ctx.fillStyle = chuteGrad;
  ctx.beginPath();
  ctx.arc(gcx, gcy, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // --- 7) GÜVENLİK / SECURITY (590..805, 610..940): Server Racks, Curved Camera Desk, Chair ---
  ctx.save();
  // Server rack cabinet along right wall
  ctx.fillStyle = 'rgba(10,14,22,0.38)';
  ctx.fillRect(762, 736, 34, 96);
  ctx.fillStyle = '#2B3440';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(760, 732, 34, 96, 3);
  ctx.fill();
  ctx.stroke();
  for (let sy = 740; sy <= 812; sy += 9) {
    ctx.fillStyle = '#1E2530';
    ctx.fillRect(764, sy, 26, 6);
  }
  // Curved Security Console Desk right above SECURITY_CONSOLE (698, 670)
  ctx.fillStyle = 'rgba(10,14,22,0.42)';
  ctx.beginPath();
  ctx.roundRect(SECURITY_CONSOLE.x - 54, SECURITY_CONSOLE.y - 26, 108, 36, 8);
  ctx.fill();
  ctx.fillStyle = '#384556';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(SECURITY_CONSOLE.x - 54, SECURITY_CONSOLE.y - 20, 108, 28, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#607082';
  ctx.beginPath();
  ctx.roundRect(SECURITY_CONSOLE.x - 54, SECURITY_CONSOLE.y - 28, 108, 24, 7);
  ctx.fill();
  ctx.stroke();
  drawSwivelChair(ctx, SECURITY_CONSOLE.x, SECURITY_CONSOLE.y + 18, 0);
  ctx.restore();

  // --- 8) YÖNETİM / ADMIN (1640..1940, 735..1045): Center Holo-Table (SOLID_OBSTACLE 1738..1846, 855..919), Card Desk, Chairs ---
  ctx.save();
  // Central 2.5D Admin Holo-Table
  const atX = 1738;
  const atY = 855;
  ctx.fillStyle = 'rgba(10, 14, 22, 0.42)';
  ctx.beginPath();
  ctx.roundRect(atX + 2, atY + 6, 108, 64, 10);
  ctx.fill();
  ctx.fillStyle = '#6B513E';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(atX, atY + 10, 108, 54, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#9B7B5E';
  ctx.beginPath();
  ctx.roundRect(atX, atY, 108, 52, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#142628';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(atX + 10, atY + 8, 88, 34, 5);
  ctx.fill();
  ctx.stroke();

  // 3 Red Skeld Admin Chairs along north wall (matching Reference Image 1!)
  for (const chx of [1755, 1795, 1835]) {
    ctx.fillStyle = '#9B3A4A';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(chx - 10, 780, 20, 16, 4);
    ctx.fill();
    ctx.stroke();
  }
  // Card Swipe Side Desk on right wall near task_card_admin (1885, 885)
  ctx.fillStyle = '#735844';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(1908, 854, 26, 66, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#A68668';
  ctx.beginPath();
  ctx.roundRect(1904, 850, 26, 62, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(1910, 872, 14, 18);
  ctx.restore();

  // --- 9) SİLAHLAR / WEAPONS (1930..2230, 140..440): Gunner Chair, Radar Console, Twin Turret Pipes ---
  ctx.save();
  drawPipeRun(
    ctx,
    [
      [2145, 224],
      [2224, 224],
    ],
    10,
    '#5F6F80',
    '#9FB0C2',
  );
  drawPipeRun(
    ctx,
    [
      [2145, 250],
      [2224, 250],
    ],
    10,
    '#5F6F80',
    '#9FB0C2',
  );
  ctx.fillStyle = 'rgba(10, 14, 22, 0.40)';
  ctx.beginPath();
  ctx.roundRect(2074, 212, 72, 50, 8);
  ctx.fill();
  ctx.fillStyle = '#3B4858';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(2072, 214, 70, 44, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5B6C7E';
  ctx.beginPath();
  ctx.roundRect(2072, 206, 70, 38, 7);
  ctx.fill();
  ctx.stroke();
  drawSwivelChair(ctx, 2104, 278, 0);
  ctx.restore();

  // --- 10) O₂ (1760..2010, 480..700): Glass Greenhouse Planter, Lush Oxygen Foliage, Yellow O2 Tanks, Air Filter Fans ---
  ctx.save();
  drawPipeRun(
    ctx,
    [
      [1776, 558],
      [1776, 686],
      [1825, 686],
    ],
    8,
    '#D8A62E',
    '#FDE68A',
  );
  // Yellow Oxygen Cylinders on north wall
  for (const tx of [1835, 1854, 1873]) {
    ctx.fillStyle = '#D8A62E';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(tx, 504, 14, 28, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(tx + 3, 508, 4, 18);
  }
  // Twin floor air-filter fans (blades spin dynamically!)
  for (const [fx, fy] of [
    [1918, 650],
    [1968, 650],
  ]) {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(fx, fy, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1A242F';
    ctx.beginPath();
    ctx.arc(fx, fy, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  // Glass Hydroponic Greenhouse with lush layered green oxygen foliage!
  ctx.fillStyle = 'rgba(12, 24, 20, 0.34)';
  ctx.beginPath();
  ctx.roundRect(1776, 560, 92, 68, 7);
  ctx.fill();
  ctx.fillStyle = '#4B635B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(1774, 562, 92, 64, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#3D2B1F';
  ctx.beginPath();
  ctx.roundRect(1780, 568, 80, 50, 4);
  ctx.fill();
  for (const [px, py, pr] of [
    [1798, 592, 16],
    [1822, 588, 17],
    [1844, 596, 15],
  ]) {
    ctx.fillStyle = '#166534';
    ctx.strokeStyle = '#0F3D22';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, py + 2, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (let li = 0; li < 5; li++) {
      const la = (li * Math.PI * 2) / 5 + px * 0.1;
      ctx.fillStyle = li % 2 === 0 ? '#22C55E' : '#4ADE80';
      ctx.beginPath();
      ctx.ellipse(
        px + Math.cos(la) * (pr * 0.45),
        py + Math.sin(la) * (pr * 0.4),
        pr * 0.45,
        pr * 0.26,
        la,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(186, 245, 224, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1779, 566, 82, 54);
  ctx.restore();

  // --- 11) KÖPRÜ / NAVIGATION (2430..2710, 520..900): Star-Chart Helm Console, 2 Co-Pilot Consoles & Chairs ---
  ctx.save();
  for (const [wy, rot] of [
    [605, 0.28],
    [815, -0.28],
  ]) {
    ctx.save();
    ctx.translate(2635, wy);
    ctx.rotate(rot);
    ctx.fillStyle = '#3B4D63';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-22, -14, 46, 30, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5A708A';
    ctx.beginPath();
    ctx.roundRect(-22, -20, 46, 26, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0F2942';
    ctx.fillRect(-15, -14, 32, 14);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(-11, -10, 14, 4);
    ctx.fillStyle = '#4ADE80';
    ctx.fillRect(6, -10, 8, 4);
    ctx.restore();
  }
  drawSwivelChair(ctx, 2582, 622, Math.PI * 0.4);
  drawSwivelChair(ctx, 2582, 798, -Math.PI * 0.4);

  // Center Star-Chart Helm Console near task_steering_nav (2635, 695)
  ctx.fillStyle = 'rgba(10, 14, 22, 0.42)';
  ctx.beginPath();
  ctx.roundRect(2626, 662, 64, 96, 10);
  ctx.fill();
  ctx.fillStyle = '#334C6B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(2624, 664, 62, 92, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#51739C';
  ctx.beginPath();
  ctx.roundRect(2624, 656, 62, 88, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0C2440';
  ctx.strokeStyle = '#60A5FA';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(2633, 666, 44, 68, 6);
  ctx.fill();
  ctx.stroke();
  drawSwivelChair(ctx, 2592, 708, Math.PI / 2);
  ctx.restore();

  // --- 12) KALKANLAR / SHIELDS (NEW ROOM: 1995..2295, 1120..1430): 6-Hexagon Shield Generator, Energy Conduits, Exterior Lamps ---
  ctx.save();
  // Thick gold-copper power conduits leading to hull shield emitters
  drawPipeRun(
    ctx,
    [
      [2185, 1340],
      [2265, 1340],
      [2285, 1265],
    ],
    9,
    '#B88A3B',
    '#FDE68A',
  );
  drawPipeRun(
    ctx,
    [
      [2185, 1340],
      [2185, 1418],
    ],
    8,
    '#B88A3B',
    '#FDE68A',
  );

  // 2.5D Hexagonal Shields Generator Console at task_shields (2185, 1340)
  const shx = 2185;
  const shy = 1340;
  ctx.fillStyle = 'rgba(10, 14, 22, 0.40)';
  ctx.beginPath();
  ctx.arc(shx + 2, shy + 6, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4B463C';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(shx, shy + 4, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#736C5E';
  ctx.beginPath();
  ctx.arc(shx, shy, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 6-Hexagon glowing golden/white shield cells!
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const hx = shx + Math.cos(a) * 16;
    const hy = shy + Math.sin(a) * 16;
    ctx.fillStyle = i % 2 === 0 ? '#FEF08A' : '#F59E0B';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const ka = (k * Math.PI) / 3;
      const px = hx + Math.cos(ka) * 7.5;
      const py = hy + Math.sin(ka) * 7.5;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Center white core cell
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(shx, shy, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Exterior Hull Shield Lamp Housings along right/bottom-right glass
  for (const ly of [1195, 1245, 1295]) {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(2274, ly - 10, 16, 20, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(2282, ly, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // --- 13) İLETİŞİM / COMMUNICATIONS (NEW ROOM: 1660..1950, 1365..1555): Radio Oscilloscope Desk, Satellite Dish Console, Mixer, Server Rack ---
  ctx.save();
  // Blinking Communications Server Cabinet on top-left
  ctx.fillStyle = 'rgba(10, 14, 22, 0.36)';
  ctx.fillRect(1676, 1412, 34, 68);
  ctx.fillStyle = '#2B3440';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(1674, 1408, 34, 68, 3);
  ctx.fill();
  ctx.stroke();
  for (let sy = 1416; sy <= 1464; sy += 10) {
    ctx.fillStyle = '#1E2530';
    ctx.fillRect(1678, sy, 26, 6);
  }

  // Satellite Telemetry & Audio Mixer Desk along south wall
  ctx.fillStyle = 'rgba(10, 14, 22, 0.38)';
  ctx.beginPath();
  ctx.roundRect(1720, 1500, 212, 42, 6);
  ctx.fill();
  ctx.fillStyle = '#3B4858';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(1718, 1506, 210, 34, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5D6E82';
  ctx.beginPath();
  ctx.roundRect(1718, 1496, 210, 28, 5);
  ctx.fill();
  ctx.stroke();
  // Audio Mixer faders on left half
  ctx.fillStyle = '#242E3B';
  ctx.fillRect(1730, 1502, 72, 16);
  for (let fx = 1738; fx <= 1794; fx += 11) {
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(fx, 1504);
    ctx.lineTo(fx, 1516);
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(fx - 3, 1507 + ((fx * 3) % 5), 6, 3);
  }
  // Speaker grille on far right
  ctx.fillStyle = '#1E2733';
  ctx.fillRect(1896, 1501, 22, 18);
  drawSwivelChair(ctx, 1820, 1468, Math.PI);
  ctx.restore();

  // 5. Crisp Task Station Terminals (neatly aligned with TASK_STATIONS)
  for (const st of TASK_STATIONS) {
    if (
      st.id === 'task_medbay_scan' ||
      st.id === 'task_chute_storage' ||
      st.id === 'task_asteroids' ||
      st.id === 'task_shields'
    ) {
      continue;
    }
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.fillStyle = 'rgba(10, 15, 24, 0.34)';
    ctx.beginPath();
    ctx.roundRect(-14, -8, 30, 22, 4);
    ctx.fill();
    ctx.fillStyle = '#3B4756';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-15, -11, 30, 22, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#576678';
    ctx.beginPath();
    ctx.roundRect(-13, -10, 26, 16, 3);
    ctx.fill();
    ctx.fillStyle = st.visual ? '#34D399' : '#38BDF8';
    ctx.fillRect(-10, -7, 20, 8);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(-10, 3, 13, 3.5);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(6, 3, 4, 3.5);
    ctx.restore();
  }

  // 6. Yellow-Black Diagonal Hazard Thresholds & Steel Doorjamb Posts at Every Single Room Entry
  for (const th of DOOR_THRESHOLDS) {
    drawHazardRect(ctx, th.x, th.y, th.w, th.h, 7);
    ctx.fillStyle = '#3E4B5B';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    if (th.w >= th.h) {
      ctx.fillRect(th.x - 7, th.y - 4, 9, th.h + 8);
      ctx.strokeRect(th.x - 7, th.y - 4, 9, th.h + 8);
      ctx.fillRect(th.x + th.w - 2, th.y - 4, 9, th.h + 8);
      ctx.strokeRect(th.x + th.w - 2, th.y - 4, 9, th.h + 8);
    } else {
      ctx.fillRect(th.x - 4, th.y - 7, th.w + 8, 9);
      ctx.strokeRect(th.x - 4, th.y - 7, th.w + 8, 9);
      ctx.fillRect(th.x - 4, th.y + th.h - 2, th.w + 8, 9);
      ctx.strokeRect(th.x - 4, th.y + th.h - 2, th.w + 8, 9);
    }
  }

  // 7. Thick Crisp Beveled 2.5D Walls (aligned with SHADOW_WALLS including all 45-degree chamfers!)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(10, 15, 24, 0.36)';
  ctx.lineWidth = 15;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1 + 3);
    ctx.lineTo(w.x2, w.y2 + 3);
    ctx.stroke();
  }
  ctx.strokeStyle = HULL_VOID_EDGE;
  ctx.lineWidth = 12;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
  }
  ctx.strokeStyle = HULL_CAP;
  ctx.lineWidth = 8;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
  }
  ctx.strokeStyle = '#5D6E82';
  ctx.lineWidth = 2.6;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1 - 1);
    ctx.lineTo(w.x2, w.y2 - 1);
    ctx.stroke();
  }
  ctx.restore();

  // 8. Panoramic Exterior Glass Space Windows (punch transparent glass for live space + planet!)
  for (const win of SPACE_WINDOWS) {
    ctx.save();
    ctx.fillStyle = HULL_CAP;
    ctx.strokeStyle = HULL_VOID_EDGE;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(win.x - 5, win.y - 5, win.w + 10, win.h + 10, 6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.roundRect(win.x, win.y, win.w, win.h, 3);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = 'rgba(125, 211, 252, 0.14)';
    ctx.strokeStyle = '#6C7D90';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(win.x, win.y, win.w, win.h, 3);
    ctx.fill();
    ctx.stroke();

    if (win.mullions && win.mullions > 0) {
      ctx.fillStyle = HULL_CAP;
      ctx.strokeStyle = HULL_VOID_EDGE;
      ctx.lineWidth = 1.4;
      for (let m = 1; m <= win.mullions; m++) {
        if (win.vertical) {
          const my = win.y + (win.h * m) / (win.mullions + 1) - 3;
          ctx.fillRect(win.x - 2, my, win.w + 4, 6);
          ctx.strokeRect(win.x - 2, my, win.w + 4, 6);
        } else {
          const mx = win.x + (win.w * m) / (win.mullions + 1) - 3;
          ctx.fillRect(mx, win.y - 2, 6, win.h + 4);
          ctx.strokeRect(mx, win.y - 2, 6, win.h + 4);
        }
      }
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (win.vertical) {
      ctx.moveTo(win.x + 3, win.y + 16);
      ctx.lineTo(win.x + win.w - 3, win.y + 42);
      ctx.moveTo(win.x + 3, win.y + win.h * 0.56);
      ctx.lineTo(win.x + win.w - 3, win.y + win.h * 0.56 + 28);
    } else {
      ctx.moveTo(win.x + 14, win.y + 2);
      ctx.lineTo(win.x + 42, win.y + win.h - 2);
      ctx.moveTo(win.x + 30, win.y + 2);
      ctx.lineTo(win.x + 50, win.y + win.h - 2);
    }
    ctx.stroke();
    ctx.restore();
  }
}

/* =========================================================================
 * LAYER 2: DYNAMIC FRUSTUM-CULLED SHIP ANIMATIONS (60 FPS / 22 FPS CCTV)
 * ========================================================================= */

export function drawDynamicShipDetails(
  ctx: CanvasRenderingContext2D,
  view: PublicAmongView,
  bounds: ViewportBounds,
): void {
  const t = view.simTime;
  const commsOut = view.commsSabotaged;

  const canDrawImage = typeof ctx.drawImage === 'function';

  // 1. Cafeteria Glass-Domed Red Emergency Button Glow
  if (inBounds(bounds, CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 70)) {
    const pulse = 0.72 + 0.28 * Math.sin(t * 3.8);
    ctx.save();
    const glowSprite = canDrawImage
      ? getRadialGlowSprite('cafeteria_red_btn', [
          [0, 'rgba(239, 68, 68, 1)'],
          [0.2, 'rgba(239, 68, 68, 0.85)'],
          [1, 'rgba(239, 68, 68, 0)'],
        ])
      : null;
    if (glowSprite) {
      ctx.globalAlpha = 0.34 * pulse;
      ctx.drawImage(glowSprite, CAFETERIA_TABLE.x - 24, CAFETERIA_TABLE.y - 24, 48, 48);
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = '#DC2626';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = `rgba(252, 165, 165, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(CAFETERIA_TABLE.x - 2.5, CAFETERIA_TABLE.y - 2.5, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 13.5, -Math.PI * 0.85, -Math.PI * 0.2);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Pulsing Cylindrical Reactor Core (cyan normal -> urgent crimson pulse in Reactor sabotage!)
  if (inBounds(bounds, 156, 765, 125)) {
    const isReactorCrisis = view.sabotage?.kind === 'reactor';
    const pulse = 0.65 + 0.35 * Math.sin(t * (isReactorCrisis ? 12 : 4.2));
    ctx.save();
    const glowSprite = !canDrawImage
      ? null
      : isReactorCrisis
        ? getRadialGlowSprite('reactor_crisis_red', [
            [0, 'rgba(244, 63, 94, 1)'],
            [0.15, 'rgba(244, 63, 94, 0.9)'],
            [1, 'rgba(244, 63, 94, 0)'],
          ])
        : getRadialGlowSprite('reactor_cyan', [
            [0, 'rgba(56, 189, 248, 1)'],
            [0.15, 'rgba(56, 189, 248, 0.9)'],
            [1, 'rgba(56, 189, 248, 0)'],
          ]);
    if (glowSprite) {
      ctx.globalAlpha = (isReactorCrisis ? 0.62 : 0.46) * pulse;
      ctx.drawImage(glowSprite, 156 - 88, 765 - 88, 176, 176);
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = isReactorCrisis ? '#FB7185' : '#38BDF8';
    ctx.beginPath();
    ctx.roundRect(134, 735, 44, 62, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = 0.65 * pulse;
    ctx.beginPath();
    ctx.roundRect(146, 742, 20, 48, 5);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(144, 735);
    ctx.lineTo(144, 797);
    ctx.moveTo(168, 735);
    ctx.lineTo(168, 797);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Upper & Lower Engine Plasma Exhaust Flames!
  const outerFlameSprite = canDrawImage ? getEngineFlameSprite('outer') : null;
  const innerFlameSprite = canDrawImage ? getEngineFlameSprite('inner') : null;
  for (const ey of [218, 1332]) {
    if (!inBounds(bounds, 420, ey, 140)) continue;
    const flick = 34 + Math.sin(t * 28 + ey) * 9;
    if (outerFlameSprite) {
      ctx.drawImage(outerFlameSprite, 422 - flick, ey - 17, flick, 34);
    }
    if (innerFlameSprite) {
      const innerLen = flick * 0.62;
      ctx.drawImage(innerFlameSprite, 422 - innerLen, ey - 9, innerLen, 18);
    }
  }

  // 4. MedBay Animated Live Green EKG Wave & Emerald Scanner Pulse
  if (inBounds(bounds, 965, 610, 210)) {
    ctx.save();
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const phase = (t * 22) % 34;
    for (let dx = 0; dx <= 32; dx += 2) {
      const p = (dx + phase) % 18;
      let dy = 0;
      if (p > 6 && p < 8) dy = -5.5;
      else if (p >= 8 && p < 10) dy = 4.5;
      else if (p >= 10 && p < 12) dy = -2.2;
      if (dx === 0) ctx.moveTo(863 + dx, 464 + dy);
      else ctx.lineTo(863 + dx, 464 + dy);
    }
    ctx.stroke();

    const sp = 0.5 + 0.5 * Math.sin(t * 3.8);
    ctx.strokeStyle = `rgba(236, 253, 245, ${(0.4 + sp * 0.45).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(1015, 710, 11 + sp * 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Security 4-Monitor Live Camera Wall + Blinking Server Rack LEDs
  if (inBounds(bounds, 698, 725, 160)) {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const mx = SECURITY_CONSOLE.x - 49 + i * 25;
      const my = SECURITY_CONSOLE.y - 45;
      ctx.fillStyle = '#1E2733';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.fillRect(mx - 1.5, my - 1.5, 22, 16);
      ctx.strokeRect(mx - 1.5, my - 1.5, 22, 16);
      ctx.fillStyle = commsOut
        ? Math.floor(t * 18 + i) % 2 === 0
          ? '#64748B'
          : '#1E293B'
        : view.camerasActiveCount > 0
          ? i % 2 === 0
            ? '#10B981'
            : '#38BDF8'
          : '#0E7490';
      ctx.fillRect(mx, my, 19, 13);
      if (!commsOut) {
        const scanY = my + ((t * 14 + i * 4) % 11);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(mx, scanY, 19, 1.5);
      }
    }
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = Math.floor(t * 5 + i) % 2 === 0 ? '#FACC15' : '#4ADE80';
      ctx.fillRect(767, 742 + i * 13, 3.5, 2.5);
    }
    ctx.restore();
  }

  // 6. Admin Holographic Ship Table Screen (1738..1846, 855..919)
  if (inBounds(bounds, 1792, 882, 110)) {
    ctx.save();
    ctx.fillStyle = commsOut ? '#4C1D28' : '#0B4638';
    ctx.fillRect(1750, 865, 84, 30);
    if (commsOut) {
      ctx.fillStyle = '#FB7185';
      ctx.font = '900 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('NO SIGNAL', 1792, 883);
    } else {
      const scanX = 1752 + ((t * 36) % 80);
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(1760, 871, 64, 18);
      ctx.fillStyle = 'rgba(110, 231, 183, 0.55)';
      ctx.fillRect(scanX, 866, 3, 28);
    }
    ctx.restore();
  }

  // 7. Weapons Rotating Green Radar Sweep
  if (inBounds(bounds, 2107, 225, 110)) {
    ctx.save();
    ctx.translate(2107, 225);
    ctx.fillStyle = '#052E16';
    ctx.strokeStyle = '#22C55E';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#4ADE80';
    ctx.lineWidth = 1.8;
    const ang = t * 2.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(ang) * 13, Math.sin(ang) * 13);
    ctx.stroke();
    ctx.restore();
  }

  // 8. O₂ Spinning Air Filter Fans
  if (inBounds(bounds, 1943, 650, 100)) {
    for (const [fx, fy] of [
      [1918, 650],
      [1968, 650],
    ]) {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(t * (view.sabotage?.kind === 'o2' ? 0.5 : 4.5));
      ctx.fillStyle = '#8FA3B3';
      for (let b = 0; b < 4; b++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.ellipse(6, 0, 6, 2.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 9. Navigation Star-Chart Helm Animated Sweep
  if (inBounds(bounds, 2655, 700, 95)) {
    ctx.save();
    const scanY = 670 + ((t * 28) % 60);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(2636, scanY);
    ctx.lineTo(2674, scanY);
    ctx.stroke();
    ctx.fillStyle = '#BAE6FD';
    ctx.beginPath();
    ctx.arc(2655, 700, 2.6 + Math.sin(t * 5) * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 10. Shields Golden Pulse & Exterior Hull Lamps Glow
  if (inBounds(bounds, 2225, 1295, 150)) {
    const pulse = 0.55 + 0.45 * Math.sin(t * 3.4);
    ctx.save();
    const glowSprite = canDrawImage
      ? getRadialGlowSprite('shields_gold', [
          [0, 'rgba(253, 224, 71, 1)'],
          [0.2, 'rgba(253, 224, 71, 0.88)'],
          [1, 'rgba(253, 224, 71, 0)'],
        ])
      : null;
    if (glowSprite) {
      ctx.globalAlpha = 0.28 * pulse;
      ctx.drawImage(glowSprite, 2185 - 48, 1340 - 48, 96, 96);
      ctx.globalAlpha = 1;
    }

    for (const ly of [1195, 1245, 1295]) {
      ctx.fillStyle = `rgba(254, 240, 138, ${(0.28 * pulse).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(2282, ly, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 11. Communications Blinking Server LEDs & Live Oscilloscope Screen
  if (inBounds(bounds, 1805, 1465, 155)) {
    ctx.save();
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = commsOut
        ? '#EF4444'
        : Math.floor(t * 5 + i * 1.5) % 2 === 0
          ? '#38BDF8'
          : '#34D399';
      ctx.fillRect(1681, 1418 + i * 10, 3.5, 2.5);
    }
    // Live radio oscilloscope on south console
    ctx.fillStyle = commsOut ? '#3B0F1A' : '#082032';
    ctx.fillRect(1816, 1501, 70, 18);
    ctx.strokeStyle = commsOut ? '#FB7185' : '#34D399';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let dx = 0; dx <= 64; dx += 4) {
      const yOff = commsOut
        ? Math.sin(t * 32 + dx * 1.1) * 5.5
        : Math.sin(t * 7 + dx * 0.25) * 4.5;
      if (dx === 0) ctx.moveTo(1819 + dx, 1510 + yOff);
      else ctx.lineTo(1819 + dx, 1510 + yOff);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 12. Electrical Live Blue Electric Arcs on BOTH Fuse Box & Main Transformer during Lights Sabotage!
  if (view.sabotage?.kind === 'lights' && inBounds(bounds, 1005, 1055, 190)) {
    ctx.save();
    ctx.lineCap = 'round';
    if (Math.sin(t * 27) > 0.2) {
      ctx.strokeStyle = '#7DD3FC';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(956, 952);
      ctx.lineTo(965 + Math.sin(t * 64) * 6, 942);
      ctx.lineTo(974, 956);
      ctx.stroke();
    }
    if (Math.cos(t * 31) > 0.1) {
      ctx.strokeStyle = '#BAE6FD';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(1031, 1126);
      ctx.lineTo(1040, 1118 + Math.sin(t * 70) * 5);
      ctx.lineTo(1049, 1126);
      ctx.lineTo(1058, 1117 + Math.cos(t * 65) * 5);
      ctx.lineTo(1067, 1126);
      ctx.stroke();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 13. Sabotage Wall Panels (Lights Fuse Box, Reactor Hand Scanners, O2 Keypads, Comms Radio Console)
  for (const sp of SABOTAGE_PANELS) {
    if (!inBounds(bounds, sp.x, sp.y, 55)) continue;
    const isSab = view.sabotage?.kind === sp.kind;
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.fillStyle = '#2B3542';
    ctx.strokeStyle = isSab ? '#F43F5E' : INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-17, -13, 34, 26, 4);
    ctx.fill();
    ctx.stroke();

    if (sp.kind === 'lights') {
      const switches =
        view.sabotage?.kind === 'lights'
          ? view.sabotage.lightSwitches
          : [true, true, true, true, true];
      switches.forEach((on, si) => {
        ctx.fillStyle = on ? '#34D399' : '#EF4444';
        ctx.fillRect(-12 + si * 5.2, -6, 3.5, 12);
      });
    } else if (sp.kind === 'reactor') {
      ctx.fillStyle = isSab ? '#7F1D1D' : '#0E3A53';
      ctx.fillRect(-13, -9, 26, 18);
      ctx.fillStyle = isSab ? '#FB7185' : '#67E8F9';
      ctx.beginPath();
      ctx.roundRect(-4.5, -1.5, 9, 8, 2);
      ctx.fill();
      for (const fx of [-4, -1.5, 1, 3.5]) {
        ctx.fillRect(fx, -6.5, 1.6, 5.5);
      }
    } else if (sp.kind === 'comms') {
      ctx.fillStyle = '#071824';
      ctx.fillRect(-13, -8, 19, 14);
      ctx.strokeStyle = isSab ? '#F43F5E' : '#34D399';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-11, -1);
      ctx.lineTo(-7, -5 + Math.sin(t * 14) * 2.5);
      ctx.lineTo(-3, 2);
      ctx.lineTo(1, -5 - Math.sin(t * 14) * 2.5);
      ctx.lineTo(4, -1);
      ctx.stroke();
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.arc(10.5, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#3B4856';
      ctx.fillRect(-11, -8, 12, 16);
      ctx.fillStyle = '#FDE047';
      ctx.fillRect(3, -7, 9, 10);
    }
    ctx.restore();
  }

  // 14. All 14 Animated Hinged Vents (Frustum-Culled)
  for (const v of VENTS) {
    if (!inBounds(bounds, v.x, v.y, 60)) continue;
    let lidOpen = 0;
    for (const a of view.actors) {
      if (a.ventAnimVentId === v.id && a.ventAnimAt !== undefined) {
        const dt = t - a.ventAnimAt;
        if (dt >= 0 && dt < 0.45) {
          lidOpen = Math.max(lidOpen, Math.sin((dt / 0.45) * Math.PI));
        }
      }
    }
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.fillStyle = '#0B1018';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-21, -14, 42, 28, 5);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.translate(-lidOpen * 10, -lidOpen * 16);
    ctx.scale(1, Math.max(0.42, 1 - lidOpen * 0.45));
    ctx.fillStyle = '#6B7886';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-21, -14, 42, 28, 5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#252E38';
    ctx.lineWidth = 2.4;
    for (let sx = -13; sx <= 13; sx += 6.5) {
      ctx.beginPath();
      ctx.moveTo(sx, -8.5);
      ctx.lineTo(sx, 8.5);
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }

  // 15. 4 Corridor Security Cameras (blink red when watched and Comms online!)
  for (const cam of SECURITY_CAMERAS) {
    if (!inBounds(bounds, cam.x, cam.y - 42, 60)) continue;
    ctx.save();
    ctx.translate(cam.x, cam.y - 42);
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-11, -7.5, 22, 15, 3.5);
    ctx.fill();
    ctx.stroke();
    const blinking =
      !commsOut && view.camerasActiveCount > 0 && Math.floor(t * 3) % 2 === 0;
    ctx.fillStyle = blinking ? '#EF4444' : '#64748B';
    ctx.beginPath();
    ctx.arc(6, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (blinking) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.36)';
      ctx.beginPath();
      ctx.arc(6, 0, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 16. 2.5D Hydraulic Sliding Blast Doors (Yellow-Black Hazard Stripes + Glowing Red Lock LED!)
  for (const door of view.lockedDoors) {
    if (!inBounds(bounds, door.x + door.w / 2, door.y + door.h / 2, 130)) continue;
    const closeT =
      door.lockedAt !== undefined
        ? Math.min(1, Math.max(0, (t - door.lockedAt) / 0.22))
        : 1;
    const ease = 1 - Math.pow(1 - closeT, 3);
    ctx.save();
    ctx.fillStyle = '#4B5868';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;

    if (door.w >= door.h) {
      const half = (door.w / 2) * ease;
      ctx.fillRect(door.x, door.y, half, door.h);
      ctx.fillRect(door.x + door.w - half, door.y, half, door.h);
      ctx.strokeRect(door.x, door.y, half, door.h);
      ctx.strokeRect(door.x + door.w - half, door.y, half, door.h);
      ctx.fillStyle = HAZARD_YELLOW;
      for (let sx = door.x + 6; sx < door.x + door.w - 8; sx += 16) {
        if (sx < door.x + half || sx > door.x + door.w - half) {
          ctx.fillRect(sx, door.y + 4, 8, door.h - 8);
        }
      }
    } else {
      const half = (door.h / 2) * ease;
      ctx.fillRect(door.x, door.y, door.w, half);
      ctx.fillRect(door.x, door.y + door.h - half, door.w, half);
      ctx.strokeRect(door.x, door.y, door.w, half);
      ctx.strokeRect(door.x, door.y + door.h - half, door.w, half);
      ctx.fillStyle = HAZARD_YELLOW;
      for (let sy = door.y + 6; sy < door.y + door.h - 8; sy += 16) {
        if (sy < door.y + half || sy > door.y + door.h - half) {
          ctx.fillRect(door.x + 4, sy, door.w - 8, 8);
        }
      }
    }

    if (ease > 0.85) {
      const cx = door.x + door.w / 2;
      const cy = door.y + door.h / 2;
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.38)';
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Soft per-room ceiling light pools (pre-baked radial glow sprites, zero per-frame createRadialGradient!)
 */
export function drawRoomCeilingLights(
  ctx: CanvasRenderingContext2D,
  view: PublicAmongView,
  bounds: ViewportBounds,
): void {
  if (typeof ctx.drawImage !== 'function') return;
  const lightsOut = view.sabotage?.kind === 'lights';
  const isCritical = Boolean(view.sabotage && view.sabotage.deadlineAt !== null);
  const alarmAlpha = isCritical
    ? 0.08 + (0.5 + 0.5 * Math.sin((view.simTime * Math.PI * 2) / 1.1)) * 0.14
    : 0;

  for (let i = 0; i < ROOMS.length; i++) {
    const r = ROOMS[i];
    const cx = r.rect.x + r.rect.w / 2;
    const cy = r.rect.y + r.rect.h / 2;
    const rad = Math.max(r.rect.w, r.rect.h) * 0.56;
    if (!inBounds(bounds, cx, cy, rad)) continue;

    let sprite: HTMLCanvasElement | null = null;
    let alpha = 0.08;
    if (isCritical) {
      sprite = getRadialGlowSprite('room_crisis', [
        [0, 'rgba(239, 68, 68, 1)'],
        [0.12, 'rgba(239, 68, 68, 0.92)'],
        [1, 'rgba(239, 68, 68, 0)'],
      ]);
      alpha = alarmAlpha;
    } else if (lightsOut) {
      sprite = getRadialGlowSprite('room_lights_out', [
        [0, 'rgba(56, 189, 248, 1)'],
        [1, 'rgba(56, 189, 248, 0)'],
      ]);
      alpha = 0.05;
    } else if (r.id === 'cafeteria') {
      sprite = getRadialGlowSprite('room_cafeteria', [
        [0, 'rgba(255, 250, 224, 1)'],
        [1, 'rgba(255, 250, 224, 0)'],
      ]);
      alpha = 0.08;
    } else if (r.id === 'medbay') {
      sprite = getRadialGlowSprite('room_medbay', [
        [0, 'rgba(236, 253, 245, 1)'],
        [1, 'rgba(236, 253, 245, 0)'],
      ]);
      alpha = 0.09;
    } else if (r.id === 'reactor' || r.id === 'navigation' || r.id === 'communications') {
      sprite = getRadialGlowSprite('room_tech', [
        [0, 'rgba(186, 230, 253, 1)'],
        [1, 'rgba(186, 230, 253, 0)'],
      ]);
      alpha = 0.08;
    } else if (
      r.id === 'shields' ||
      r.id === 'storage' ||
      r.id === 'upper_engine' ||
      r.id === 'lower_engine'
    ) {
      sprite = getRadialGlowSprite('room_warm', [
        [0, 'rgba(254, 243, 199, 1)'],
        [1, 'rgba(254, 243, 199, 0)'],
      ]);
      alpha = 0.08;
    } else {
      sprite = getRadialGlowSprite('room_neutral', [
        [0, 'rgba(241, 245, 249, 1)'],
        [1, 'rgba(241, 245, 249, 0)'],
      ]);
      alpha = 0.06;
    }

    if (!sprite) continue;
    ctx.save();
    tracePolygon(ctx, r.polygon);
    ctx.clip();
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, cx - rad, cy - rad, rad * 2, rad * 2);
    ctx.restore();
  }
}
