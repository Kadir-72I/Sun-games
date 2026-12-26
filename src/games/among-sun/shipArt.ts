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
} from './map.ts';
import type { PublicAmongView, RoomId } from './types';

export interface ViewportBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const INK = '#18202B';
const HULL_OUTLINE = '#141A22';
const HULL_CAP = '#2B3440';
const WALL_FACE_TOP = '#4B5868';
const WALL_FACE_BOT = '#3C4756';
const HAZARD_YELLOW = '#D8A62E';
const HAZARD_DARK = '#1E242B';

// Deterministic multi-depth deep-space starfield
const SPACE_STARS = Array.from({ length: 220 }, (_, i) => ({
  x: ((i * 7919) % 2600) / 2600,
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

/** Panoramic angled-frame exterior glass windows carved into the hull */
const SPACE_WINDOWS: {
  x: number;
  y: number;
  w: number;
  h: number;
  vertical?: boolean;
  mullions?: number;
}[] = [
  // Cafeteria grand panoramic observation windows (center + angled wings)
  { x: 1110, y: 100, w: 92, h: 18 },
  { x: 1216, y: 98, w: 228, h: 20, mullions: 1 },
  { x: 1458, y: 100, w: 92, h: 18 },
  // Upper Engine & MedBay northern observation bays
  { x: 425, y: 100, w: 135, h: 18 },
  { x: 830, y: 130, w: 140, h: 18 },
  // Upper corridor glass viewport
  { x: 676, y: 227, w: 68, h: 16 },
  { x: 1606, y: 227, w: 68, h: 16 },
  // Weapons starboard glass bay
  { x: 1840, y: 120, w: 175, h: 18, mullions: 1 },
  { x: 2062, y: 182, w: 18, h: 160, vertical: true, mullions: 1 },
  // Navigation / Bridge grand bow panoramic windshield
  { x: 2322, y: 536, w: 20, h: 328, vertical: true, mullions: 2 },
  // Lower Engine & Storage bottom hull windows
  { x: 425, y: 1282, w: 135, h: 18 },
  { x: 1245, y: 1282, w: 170, h: 18, mullions: 1 },
  // Reactor portside outer glass
  { x: 60, y: 575, w: 18, h: 250, vertical: true, mullions: 1 },
];

/** Exact non-overlapping horizontal corridor spans that need a 2.5D north wall face */
const CORRIDOR_NORTH_WALLS: { x: number; y: number; w: number; hasLamp?: boolean }[] = [
  { x: 660, y: 245, w: 100, hasLamp: true },
  { x: 1040, y: 245, w: 40 },
  { x: 1580, y: 245, w: 120, hasLamp: true },
  { x: 660, y: 1045, w: 100, hasLamp: true },
  { x: 1040, y: 1045, w: 80 },
  { x: 1385, y: 665, w: 195, hasLamp: true },
  { x: 1540, y: 1045, w: 375, hasLamp: true },
  { x: 2020, y: 640, w: 20 },
];

/** Yellow-black diagonal hazard thresholds at every room doorway */
const DOOR_THRESHOLDS: { x: number; y: number; w: number; h: number }[] = [
  // Horizontal thresholds (north/south room entries)
  { x: 355, y: 393, w: 105, h: 14 },
  { x: 355, y: 993, w: 105, h: 14 },
  { x: 1275, y: 553, w: 110, h: 14 },
  { x: 1275, y: 853, w: 110, h: 14 },
  { x: 1915, y: 453, w: 105, h: 14 },
  // Vertical thresholds (west/east room entries)
  { x: 353, y: 635, w: 14, h: 130 },
  { x: 463, y: 640, w: 14, h: 120 },
  { x: 653, y: 245, w: 14, h: 100 },
  { x: 753, y: 245, w: 14, h: 100 },
  { x: 1033, y: 245, w: 14, h: 100 },
  { x: 1073, y: 245, w: 14, h: 100 },
  { x: 1573, y: 245, w: 14, h: 100 },
  { x: 1693, y: 245, w: 14, h: 100 },
  { x: 653, y: 1045, w: 14, h: 100 },
  { x: 753, y: 1045, w: 14, h: 100 },
  { x: 1033, y: 1045, w: 14, h: 100 },
  { x: 1113, y: 1045, w: 14, h: 100 },
  { x: 1533, y: 1045, w: 14, h: 100 },
  { x: 1573, y: 665, w: 14, h: 105 },
  { x: 2033, y: 640, w: 14, h: 120 },
];

const ROOM_WALL_STRIPE: Record<RoomId, string> = {
  cafeteria: '#B85D6D',
  medbay: '#45A39B',
  reactor: '#38BDF8',
  electrical: '#D8A62E',
  upper_engine: '#D97B38',
  lower_engine: '#D97B38',
  storage: '#B5835A',
  security: '#4E8AB8',
  admin: '#4E8AB8',
  weapons_o2: '#47A678',
  navigation: '#4E8CE0',
};

let cachedShipCanvas: HTMLCanvasElement | null = null;

function inBounds(bounds: ViewportBounds, x: number, y: number, pad = 90): boolean {
  return (
    x + pad >= bounds.minX &&
    x - pad <= bounds.maxX &&
    y + pad >= bounds.minY &&
    y - pad <= bounds.maxY
  );
}

/**
 * LAYER 0: Live animated deep-space nebula, curved sunlit planet horizon & parallax stars.
 * Drawn in screen space behind the cached transparent-windowed starship hull.
 */
export function drawDynamicSpaceBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  simTime: number,
): void {
  const bg = ctx.createRadialGradient(
    width * 0.55,
    height * 0.32,
    40,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.9,
  );
  bg.addColorStop(0, '#0c1a30');
  bg.addColorStop(0.55, '#050b17');
  bg.addColorStop(1, '#02040a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Cosmic nebula clouds with gentle parallax
  const neb1X = width * 0.25 - camX * 0.035;
  const neb1Y = height * 0.24 - camY * 0.035;
  const neb1 = ctx.createRadialGradient(neb1X, neb1Y, 15, neb1X, neb1Y, width * 0.44);
  neb1.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
  neb1.addColorStop(0.55, 'rgba(99, 102, 241, 0.06)');
  neb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = neb1;
  ctx.fillRect(0, 0, width, height);

  const neb2X = width * 0.8 - camX * 0.028;
  const neb2Y = height * 0.72 - camY * 0.028;
  const neb2 = ctx.createRadialGradient(neb2X, neb2Y, 10, neb2X, neb2Y, width * 0.36);
  neb2.addColorStop(0, 'rgba(249, 115, 22, 0.11)');
  neb2.addColorStop(0.6, 'rgba(192, 132, 252, 0.05)');
  neb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = neb2;
  ctx.fillRect(0, 0, width, height);

  // Curved glowing planet horizon (echoing Reference Image 1 behind observation glass!)
  const planetX = width * 0.78 - (camX - MAP_WIDTH * 0.5) * 0.045;
  const planetY = height * 0.28 - (camY - MAP_HEIGHT * 0.5) * 0.045;
  const planetR = Math.max(105, Math.min(width, height) * 0.22);

  const atmo = ctx.createRadialGradient(
    planetX,
    planetY,
    planetR * 0.86,
    planetX,
    planetY,
    planetR * 1.38,
  );
  atmo.addColorStop(0, 'rgba(125, 211, 252, 0.42)');
  atmo.addColorStop(0.45, 'rgba(56, 189, 248, 0.16)');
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
  // Subtle atmospheric cloud bands
  ctx.fillStyle = 'rgba(254, 243, 199, 0.22)';
  ctx.beginPath();
  ctx.ellipse(planetX - planetR * 0.18, planetY - planetR * 0.26, planetR * 0.75, planetR * 0.12, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(186, 230, 253, 0.18)';
  ctx.beginPath();
  ctx.ellipse(planetX + planetR * 0.12, planetY + planetR * 0.06, planetR * 0.8, planetR * 0.1, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp luminous atmosphere arc
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(planetX, planetY, planetR, -Math.PI * 0.92, -Math.PI * 0.08);
  ctx.stroke();

  // Multi-depth parallax twinkling stars
  for (const s of SPACE_STARS) {
    const sx =
      (((s.x * width - camX * s.depth * 0.18 + simTime * s.depth * 4) % width) + width) % width;
    const sy = (((s.y * height - camY * s.depth * 0.18) % height) + height) % height;
    const a = 0.34 + 0.62 * (0.5 + 0.5 * Math.sin(simTime * 2.2 + s.twinkle));
    ctx.fillStyle = s.tint;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * LAYER 1 (OFFSCREEN CACHE): Bakes the entire 2.5D Skeld-grade starship floor, thick
 * front-facing walls, hazard thresholds, ambient occlusion shadows, panoramic windows,
 * and rich room-specific 2.5D furniture ONCE at startup!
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

/** Allows tests or hot-reload to clear cached ship texture */
export function resetStaticShipCache(): void {
  cachedShipCanvas = null;
}

/* =========================================================================
 * SHARED 2.5D ARCHITECTURAL & FURNITURE PRIMITIVES (BAKED ONCE)
 * ========================================================================= */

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
    topCap?: boolean;
    warmLamps?: number[];
    vents?: number[];
    pipes?: number[];
    monitors?: number[];
    lightWall?: boolean;
  },
): void {
  if (w < 8) return;
  const capH = opts?.topCap === false ? 0 : 7;
  const faceY = y + capH;
  const faceH = wallH - capH;

  ctx.save();
  // Top dark steel cap
  if (capH > 0) {
    ctx.fillStyle = HULL_CAP;
    ctx.fillRect(x, y, w, capH);
    ctx.strokeStyle = HULL_OUTLINE;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y + 0.8);
    ctx.lineTo(x + w, y + 0.8);
    ctx.moveTo(x, faceY);
    ctx.lineTo(x + w, faceY);
    ctx.stroke();
  }

  // Brushed slate vertical metal wall face gradient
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

  // Subtle horizontal theme stripe near bottom third of wall
  ctx.fillStyle = stripeColor;
  ctx.globalAlpha = 0.72;
  ctx.fillRect(x, y + wallH - 9, w, 3.2);
  ctx.globalAlpha = 1;

  // Baseboard steel kickplate
  ctx.fillStyle = '#28313D';
  ctx.fillRect(x, y + wallH - 4, w, 4);

  // Vertical metal panel seams + corner rivets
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

  // Crisp bottom wall border line
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x, y + wallH);
  ctx.lineTo(x + w, y + wallH);
  ctx.stroke();

  // Wall-foot Ambient Occlusion gradient onto floor below!
  const ao = ctx.createLinearGradient(x, y + wallH, x, y + wallH + 17);
  ao.addColorStop(0, 'rgba(10, 15, 24, 0.42)');
  ao.addColorStop(1, 'rgba(10, 15, 24, 0)');
  ctx.fillStyle = ao;
  ctx.fillRect(x, y + wallH, w, 17);

  // Wall vent louvers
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
      ctx.lineWidth = 1.3;
      for (let sy = faceY + 9; sy < faceY + Math.min(20, faceH - 6); sy += 3.5) {
        ctx.beginPath();
        ctx.moveTo(vx + 3, sy);
        ctx.lineTo(vx + 19, sy);
        ctx.stroke();
      }
    }
  }

  // Wall metal/copper pipes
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
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(px - 1, faceY + 2);
      ctx.lineTo(px - 1, y + wallH - 5);
      ctx.stroke();
    }
  }

  // Small glowing wall monitors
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

  // Warm wall sconce lamps casting soft warm light cones onto floor below!
  if (opts?.warmLamps) {
    for (const lx of opts.warmLamps) {
      if (lx < x + 16 || lx > x + w - 16) continue;
      // Warm light cone onto wall and floor below
      const cone = ctx.createRadialGradient(lx, y + wallH + 6, 4, lx, y + wallH + 22, 54);
      cone.addColorStop(0, 'rgba(254, 240, 180, 0.30)');
      cone.addColorStop(0.55, 'rgba(253, 224, 140, 0.11)');
      cone.addColorStop(1, 'rgba(253, 224, 140, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(lx - 14, faceY + 9);
      ctx.lineTo(lx + 14, faceY + 9);
      ctx.lineTo(lx + 46, y + wallH + 56);
      ctx.lineTo(lx - 46, y + wallH + 56);
      ctx.closePath();
      ctx.fill();

      // Lamp housing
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
  // Ground shadow
  ctx.fillStyle = 'rgba(12, 18, 28, 0.34)';
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 6, w, h, 4);
  ctx.fill();

  // Front vertical face
  ctx.fillStyle = '#5B6978';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, y + h - lip - 2, w, lip + 2, 3);
  ctx.fill();
  ctx.stroke();
  // Vertical ribs on front face
  ctx.strokeStyle = 'rgba(24, 32, 43, 0.45)';
  ctx.lineWidth = 1.4;
  for (let rx = x + 8; rx < x + w - 6; rx += 8) {
    ctx.beginPath();
    ctx.moveTo(rx, y + h - lip);
    ctx.lineTo(rx, y + h - 2);
    ctx.stroke();
  }

  // Top face
  const topH = h - lip;
  ctx.fillStyle = '#7E8E9E';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, y, w, topH, 3);
  ctx.fill();
  ctx.stroke();

  // Recessed top lid panel + ribs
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

  // Front face
  ctx.fillStyle = '#8C5F34';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.fillRect(x, y + h - lip, w, lip);
  ctx.strokeRect(x, y + h - lip, w, lip);

  // Top face
  const topH = h - lip;
  ctx.fillStyle = '#B8834B';
  ctx.fillRect(x, y, w, topH);
  ctx.strokeRect(x, y, w, topH);

  // Inner wood slats + diagonal brace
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
  // Front face
  ctx.fillStyle = '#A88258';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.fillRect(x, y + h - 9, w, 9);
  ctx.strokeRect(x, y + h - 9, w, 9);
  // Top face
  const topH = h - 9;
  ctx.fillStyle = '#C9A478';
  ctx.fillRect(x, y, w, topH);
  ctx.strokeRect(x, y, w, topH);
  // Packing tape seam across center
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
  // Red jerrycan body
  ctx.fillStyle = '#C93838';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y + 3, 18, 18, 3);
  ctx.fill();
  ctx.stroke();
  // Top highlight & handle
  ctx.fillStyle = '#E04D4D';
  ctx.fillRect(x + 2, y + 4.5, 14, 5);
  ctx.fillStyle = '#EAB308';
  ctx.fillRect(x + 3, y, 5, 3.5);
  ctx.strokeRect(x + 3, y, 5, 3.5);
  // Embossed X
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
  // Shadow
  ctx.fillStyle = 'rgba(10, 15, 24, 0.36)';
  ctx.beginPath();
  ctx.arc(2, 4, 12, 0, Math.PI * 2);
  ctx.fill();
  // Caster base star
  ctx.strokeStyle = '#2B3542';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
    ctx.stroke();
  }
  // Cushion seat
  ctx.fillStyle = '#475569';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.roundRect(-9, -8, 18, 16, 5);
  ctx.fill();
  ctx.stroke();
  // Backrest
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
  // Floor shadow
  ctx.fillStyle = 'rgba(20, 42, 44, 0.24)';
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 5, w, h, 4);
  ctx.fill();

  // Metal frame lip
  ctx.fillStyle = '#6B7D88';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, y + 4, w, h - 2, 4);
  ctx.fill();
  ctx.stroke();

  // White crisp mattress
  ctx.fillStyle = '#F2FAF7';
  ctx.beginPath();
  ctx.roundRect(x + 2, y, w - 4, h - 6, 3.5);
  ctx.fill();
  ctx.stroke();

  // Headboard rail (left)
  ctx.fillStyle = '#90A4AE';
  ctx.fillRect(x, y, 5, h - 5);
  ctx.strokeRect(x, y, 5, h - 5);

  // Soft white pillow (left side)
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#8FA6AE';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(x + 7, y + 4, 15, h - 14, 3);
  ctx.fill();
  ctx.stroke();

  // Folded turquoise blanket (#45A39B) covering right ~60% of bed
  const bx = x + Math.round(w * 0.4);
  const bw = w - Math.round(w * 0.4) - 2;
  ctx.fillStyle = '#45A39B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(bx, y + 1, bw, h - 7, [2, 3, 3, 2]);
  ctx.fill();
  ctx.stroke();

  // Blanket folded top cuff + subtle shadow crease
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
  // 6 bolted round metal stools around the table
  for (let i = 0; i < 6; i++) {
    const ang = (i * Math.PI) / 3 + Math.PI / 6;
    const sx = cx + Math.cos(ang) * 33;
    const sy = cy + Math.sin(ang) * 29;
    // Stool shadow
    ctx.fillStyle = 'rgba(15, 23, 36, 0.30)';
    ctx.beginPath();
    ctx.ellipse(sx + 1.5, sy + 5, 7.2, 5.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Stool base
    ctx.fillStyle = '#44586E';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy + 2.5, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Stool seat top
    ctx.fillStyle = '#7A96B2';
    ctx.beginPath();
    ctx.arc(sx, sy, 6.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Center bolt highlight
    ctx.fillStyle = '#A6BFD6';
    ctx.beginPath();
    ctx.arc(sx - 1.5, sy - 1.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Table ground contact shadow
  ctx.fillStyle = 'rgba(15, 23, 36, 0.35)';
  ctx.beginPath();
  ctx.ellipse(cx + 2, cy + 9, 27, 23, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2.5D cylindrical blue-steel table lip
  ctx.fillStyle = '#3E5875';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 5, 25, 21.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Table top surface
  ctx.fillStyle = '#6083A6';
  ctx.beginPath();
  ctx.ellipse(cx, cy, 25, 21.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Subtle rim highlight
  ctx.strokeStyle = 'rgba(226, 240, 255, 0.32)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 0.5, 22, 18.5, 0, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();

  // Cafeteria food tray + mug on tabletop
  const trayX = seed % 2 === 0 ? cx + 4 : cx - 12;
  const trayY = seed % 2 === 0 ? cy + 2 : cy - 6;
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

  // Tiny white coffee mug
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
  // Heavy cast shadow onto machinery pit
  ctx.fillStyle = 'rgba(8, 12, 18, 0.52)';
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 8, w, h, 14);
  ctx.fill();

  // Rear mounting manifold pipes into wall
  drawPipeRun(
    ctx,
    [
      [x + w - 16, y + 10],
      [x + w + 14, y + 10],
      [x + w + 14, y - 14],
    ],
    9,
    '#74818F',
  );
  drawPipeRun(
    ctx,
    [
      [x + w - 16, y + h - 10],
      [x + w + 14, y + h - 10],
    ],
    9,
    '#74818F',
  );

  // Left exhaust nozzle cone (where plasma shoots out!)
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

  // Main cylindrical armored turbine housing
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

  // Glowing amber-orange heat rings at intake & exhaust collars (like Image 2!)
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

  // Center cyan glowing plasma turbine core chamber + dark armored ribs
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

  // Dark metallic containment slats over the cyan core
  ctx.fillStyle = '#384350';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  for (let sy = y + 16; sy <= y + h - 18; sy += 9) {
    ctx.fillRect(coreX + 2, sy, coreW - 4, 3.5);
    ctx.strokeRect(coreX + 2, sy, coreW - 4, 3.5);
  }
  for (let sx = coreX + 18; sx < coreX + coreW - 10; sx += 18) {
    ctx.fillStyle = '#536273';
    ctx.fillRect(sx, y + 5, 5, h - 10);
    ctx.strokeRect(sx, y + 5, 5, h - 10);
  }

  // Subtle highlight bar along top edge
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 18, y + 3);
  ctx.lineTo(x + w - 18, y + 3);
  ctx.stroke();

  // Center axle cap on right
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
  // Raised catwalk shadow
  ctx.fillStyle = 'rgba(6, 10, 16, 0.42)';
  ctx.fillRect(x + 3, y + 4, w, h);

  // Grating deck base
  ctx.fillStyle = '#6C7886';
  ctx.fillRect(x, y, w, h);

  // Perforated diamond/grid industrial mesh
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

  // Steel frame edge
  ctx.strokeStyle = '#333D48';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);

  // Thin industrial safety handrails
  ctx.strokeStyle = '#8E9CAB';
  ctx.lineWidth = 2.4;
  if (railTop) {
    ctx.beginPath();
    ctx.moveTo(x, y + 2);
    ctx.lineTo(x + w, y + 2);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    for (let px = x + 12; px < x + w; px += 22) {
      ctx.fillStyle = '#2B3440';
      ctx.fillRect(px - 1.5, y, 3, 5);
    }
  }
  if (railBottom) {
    ctx.strokeStyle = '#8E9CAB';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, y + h - 2);
    ctx.lineTo(x + w, y + h - 2);
    ctx.stroke();
    for (let px = x + 12; px < x + w; px += 22) {
      ctx.fillStyle = '#2B3440';
      ctx.fillRect(px - 1.5, y + h - 5, 3, 5);
    }
  }
  if (railLeft) {
    ctx.strokeStyle = '#8E9CAB';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x + 2, y);
    ctx.lineTo(x + 2, y + h);
    ctx.stroke();
  }
  if (railRight) {
    ctx.strokeStyle = '#8E9CAB';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x + w - 2, y);
    ctx.lineTo(x + w - 2, y + h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCorridorDeck(ctx: CanvasRenderingContext2D, c: { x: number; y: number; w: number; h: number }): void {
  ctx.save();
  // Mid-light steel corridor base plate (#6D7987)
  ctx.fillStyle = '#6D7987';
  ctx.fillRect(c.x, c.y, c.w, c.h);

  // Panel seams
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

  // Center riveted metallic grating walkway (#545F6C)
  const isHorizontal = c.w >= c.h;
  if (isHorizontal) {
    const ry = c.y + Math.round(c.h * 0.28);
    const rh = Math.round(c.h * 0.44);
    ctx.fillStyle = '#545F6C';
    ctx.fillRect(c.x, ry, c.w, rh);
    // Grate slats
    ctx.strokeStyle = '#3E4854';
    ctx.lineWidth = 1.6;
    for (let sx = c.x + 8; sx < c.x + c.w; sx += 9) {
      ctx.beginPath();
      ctx.moveTo(sx, ry + 3);
      ctx.lineTo(sx, ry + rh - 3);
      ctx.stroke();
    }
    // Side metallic rails + rivets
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
    // Louver slots + handle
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
 * MAIN STATIC SHIP BAKE (RUNS EXACTLY ONCE)
 * ========================================================================= */

function bakeStaticShip(ctx: CanvasRenderingContext2D): void {
  ctx.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

  // 1. Thick 2.5D Outer Metallic Hull Silhouette with crisp #141A22 ink border
  ctx.save();
  ctx.fillStyle = HULL_OUTLINE;
  for (const c of CORRIDORS) {
    ctx.beginPath();
    ctx.roundRect(c.x - 19, c.y - 19, c.w + 38, c.h + 38, 12);
    ctx.fill();
  }
  for (const r of ROOMS) {
    ctx.beginPath();
    ctx.roundRect(r.rect.x - 24, r.rect.y - 24, r.rect.w + 48, r.rect.h + 48, 22);
    ctx.fill();
  }

  // Main beveled outer steel armor plating (#2B3440)
  ctx.fillStyle = HULL_CAP;
  for (const c of CORRIDORS) {
    ctx.beginPath();
    ctx.roundRect(c.x - 14, c.y - 14, c.w + 28, c.h + 28, 9);
    ctx.fill();
  }
  for (const r of ROOMS) {
    ctx.beginPath();
    ctx.roundRect(r.rect.x - 18, r.rect.y - 18, r.rect.w + 36, r.rect.h + 36, 17);
    ctx.fill();
  }

  // Subtle brushed steel upper highlight rim on hull armor
  ctx.strokeStyle = 'rgba(148, 168, 192, 0.28)';
  ctx.lineWidth = 2;
  for (const r of ROOMS) {
    ctx.beginPath();
    ctx.roundRect(r.rect.x - 16, r.rect.y - 16, r.rect.w + 32, r.rect.h + 32, 16);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Corridors: Bright Steel Plates + Riveted Center Metal Grating Walkways
  for (const c of CORRIDORS) {
    drawCorridorDeck(ctx, c);
  }

  // Corridor side copper/steel pipe runs along main vertical & horizontal spines
  drawPipeRun(
    ctx,
    [
      [362, 408],
      [362, 628],
    ],
    6,
    '#9A7656',
    '#CFA987',
  );
  drawPipeRun(
    ctx,
    [
      [362, 772],
      [362, 988],
    ],
    6,
    '#9A7656',
    '#CFA987',
  );
  drawPipeRun(
    ctx,
    [
      [1282, 566],
      [1282, 846],
    ],
    6,
    '#8B6C52',
    '#C4A383',
  );
  drawPipeRun(
    ctx,
    [
      [2011, 466],
      [2011, 632],
    ],
    6,
    '#7A8B9C',
    '#B8C7D6',
  );
  drawPipeRun(
    ctx,
    [
      [2011, 768],
      [2011, 1136],
    ],
    6,
    '#7A8B9C',
    '#B8C7D6',
  );

  // Corridor 2.5D North Walls (non-overlapping horizontal spans only)
  for (const cw of CORRIDOR_NORTH_WALLS) {
    drawNorthWallFacade(ctx, cw.x, cw.y, cw.w, 24, '#6A7B8F', {
      warmLamps: cw.hasLamp ? [cw.x + cw.w * 0.5] : undefined,
      pipes: cw.w >= 90 ? [cw.x + 18, cw.x + cw.w - 28] : undefined,
      vents: cw.w >= 160 ? [cw.x + cw.w * 0.5 + 34] : undefined,
    });
  }

  // 3. Rooms: Unique Reference-Matched Bright Floor Materials + 36px 2.5D North Walls + AO
  for (const r of ROOMS) {
    const { x, y, w, h } = r.rect;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.clip();

    if (r.id === 'cafeteria') {
      // 1) KAFETERYA: Bright airy cool slate-grey large hexagonal/octagonal plates
      ctx.fillStyle = '#8EA0B2';
      ctx.fillRect(x, y, w, h);

      // Subtle alternating tiled checkerboard panels
      const tile = 56;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#8093A6' : '#8EA0B2';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      // Crisp octagonal plate seams + corner rivets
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
      // Octagonal corner bevel accents & corner rivets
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
      // Subtle octagonal floor border trim framing Cafeteria
      ctx.strokeStyle = '#6A7C8F';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x + 48, y + 48);
      ctx.lineTo(x + w - 48, y + 48);
      ctx.lineTo(x + w - 16, y + 92);
      ctx.lineTo(x + w - 16, y + h - 52);
      ctx.lineTo(x + w - 58, y + h - 16);
      ctx.lineTo(x + 58, y + h - 16);
      ctx.lineTo(x + 16, y + h - 52);
      ctx.lineTo(x + 16, y + 92);
      ctx.closePath();
      ctx.stroke();

      // Subtle center medallion ring beneath Emergency Table
      ctx.strokeStyle = 'rgba(72, 92, 114, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 82, 0, Math.PI * 2);
      ctx.stroke();
    } else if (r.id === 'medbay') {
      // 2) REVİR / MEDBAY: Bright clean sterile pale mint-white ceramic tiles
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
      // Subtle clinical cross inlay in center floor
      ctx.fillStyle = 'rgba(69, 163, 155, 0.14)';
      ctx.fillRect(x + 126, y + 124, 28, 76);
      ctx.fillRect(x + 102, y + 148, 76, 28);
    } else if (r.id === 'reactor') {
      // 3) REAKTÖR: Perforated dark industrial steel grid plates (#4A535E / #3E4650)
      const tile = 44;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#3E4650' : '#4A535E';
          ctx.fillRect(gx, gy, tile, tile);
          // Perforated grid dots inside each plate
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
      // 4) ELEKTRİK: Warm dark copper-slate square plates (#645654 / #554847)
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
      for (let gx = x + tile; gx < x + w; gx += tile) {
        for (let gy = y + tile; gy < y + h; gy += tile) {
          drawRivet(ctx, gx - 5, gy - 5, 1.1);
        }
      }
    } else if (r.id === 'upper_engine' || r.id === 'lower_engine') {
      // 5) ÜST & ALT MOTOR: Dark recessed machinery pit + cooling pipes + red valves + catwalk walkways
      ctx.fillStyle = '#2B323B';
      ctx.fillRect(x, y, w, h);
      // Recessed pit structural beams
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
      // Heavy industrial cooling pipes inside the sub-floor machinery pit
      const pitY = r.id === 'upper_engine' ? y + 235 : y + 54;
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
      drawRedValve(ctx, x + 165, pitY, 10);
      drawRedValve(ctx, x + 265, pitY, 10);

      // Raised metal grating catwalks matching player navigation routes!
      if (r.id === 'upper_engine') {
        drawCatwalkGrating(ctx, x + 15, y + 125, 105, 155, false, false, true, true);
        drawCatwalkGrating(ctx, x + 115, y + 125, w - 115, 100, true, true, false, false);
        drawCatwalkGrating(ctx, x + 18, y + 38, 102, 92, true, false, true, false);
      } else {
        drawCatwalkGrating(ctx, x + 15, y, 105, 155, false, false, true, true);
        drawCatwalkGrating(ctx, x + 115, y + 45, w - 115, 100, true, true, false, false);
        drawCatwalkGrating(ctx, x + 18, y + 152, 102, 110, false, true, true, false);
      }
    } else if (r.id === 'storage') {
      // 6) DEPO / STORAGE: Warm industrial concrete-steel plates (#877868 / #786A5C)
      const tile = 68;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#786A5C' : '#877868';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      // Subtle warm industrial wear/scuff patches
      ctx.fillStyle = 'rgba(54, 44, 34, 0.14)';
      ctx.beginPath();
      ctx.ellipse(x + 195, y + 165, 42, 26, 0.3, 0, Math.PI * 2);
      ctx.ellipse(x + 280, y + 275, 48, 30, -0.4, 0, Math.PI * 2);
      ctx.fill();

      // Expansion joints + plate corner rivets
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
    } else if (r.id === 'security' || r.id === 'admin') {
      // 7) GÜVENLİK & YÖNETİM: Tech slate plates (#54606E / #495462) + cable channels
      const tile = 48;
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
      // Subtle light walkway strip from doorway
      ctx.fillStyle = 'rgba(148, 168, 190, 0.14)';
      if (r.id === 'security') {
        ctx.fillRect(x, y + 128, w - 34, 84);
      } else {
        ctx.fillRect(x, y + 98, w - 30, 82);
      }
      // Floor cable conduit tracks
      ctx.fillStyle = '#353F4B';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      if (r.id === 'security') {
        ctx.fillRect(x + 28, y + 54, 12, 165);
        ctx.strokeRect(x + 28, y + 54, 12, 165);
        ctx.fillRect(x + 28, y + 210, 145, 12);
        ctx.strokeRect(x + 28, y + 210, 145, 12);
      } else {
        ctx.fillRect(x + 120, y + 48, 12, 190);
        ctx.strokeRect(x + 120, y + 48, 12, 190);
        ctx.fillRect(x + 120, y + 165, 130, 12);
        ctx.strokeRect(x + 120, y + 165, 130, 12);
      }
    } else if (r.id === 'weapons_o2') {
      // 8) SİLAH & O₂: Split cleanly between bright grey-green O₂ bay (left) and slate Weapons bay (right)
      const splitX = x + 166;
      const tile = 36;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          if (gx < splitX) {
            ctx.fillStyle = alt ? '#A8BFB4' : '#B9CEC4';
          } else {
            ctx.fillStyle = alt ? '#536272' : '#5F6F80';
          }
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = 'rgba(36, 48, 56, 0.24)';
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
      // Crisp floor division trim between O2 and Weapons
      ctx.fillStyle = '#3F4D5B';
      ctx.fillRect(splitX - 3, y + 36, 6, h - 36);
    } else if (r.id === 'navigation') {
      // 9) KÖPRÜ / NAVIGATION: Bright command deck steel-blue plates + holographic compass arcs
      const tile = 44;
      for (let gx = x; gx < x + w; gx += tile) {
        for (let gy = y; gy < y + h; gy += tile) {
          const alt = ((Math.floor((gx - x) / tile) + Math.floor((gy - y) / tile)) & 1) === 1;
          ctx.fillStyle = alt ? '#506072' : '#5C6D80';
          ctx.fillRect(gx, gy, tile, tile);
        }
      }
      ctx.strokeStyle = '#404E5E';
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
      // Command aisle & holographic range rings
      ctx.fillStyle = 'rgba(147, 197, 253, 0.10)';
      ctx.fillRect(x, y + 146, w - 40, 108);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.24)';
      ctx.lineWidth = 1.8;
      for (const rad of [76, 134, 194]) {
        ctx.beginPath();
        ctx.arc(x + w - 12, y + h / 2, rad, Math.PI * 0.56, Math.PI * 1.44);
        ctx.stroke();
      }
    }

    // 36px Thick 2.5D North Interior Wall (split cleanly around top doorways!)
    const stripe = ROOM_WALL_STRIPE[r.id];
    const lightWall = r.id === 'medbay';
    if (r.id === 'lower_engine') {
      // Top doorway at x: 355..460
      drawNorthWallFacade(ctx, x, y, 15, 36, stripe);
      drawNorthWallFacade(ctx, 460, y, x + w - 460, 36, stripe, {
        warmLamps: [560],
        pipes: [488, 620],
        vents: [515],
      });
    } else if (r.id === 'storage') {
      // Top doorway at x: 1275..1385
      drawNorthWallFacade(ctx, x, y, 1275 - x, 36, stripe, {
        warmLamps: [x + 86],
        vents: [x + 24],
      });
      drawNorthWallFacade(ctx, 1385, y, x + w - 1385, 36, stripe, {
        warmLamps: [1468],
        pipes: [1412],
      });
    } else {
      drawNorthWallFacade(ctx, x, y, w, 36, stripe, {
        lightWall,
        warmLamps:
          r.id === 'cafeteria'
            ? [x + 125, x + w * 0.5, x + w - 125]
            : r.id === 'medbay'
              ? [x + w * 0.5]
              : r.id === 'weapons_o2'
                ? [x + 84, x + 275]
                : [x + w * 0.5],
        vents:
          r.id === 'cafeteria'
            ? [x + 298]
            : r.id === 'reactor'
              ? [x + 24, x + w - 44]
              : [x + 22],
        pipes:
          r.id === 'medbay'
            ? [x + 74, x + 195]
            : r.id === 'cafeteria'
              ? [x + 62, x + w - 48]
              : [x + w - 46],
        monitors:
          r.id === 'cafeteria'
            ? [x + 345]
            : r.id === 'security' || r.id === 'admin' || r.id === 'navigation'
              ? [x + w - 82]
              : undefined,
      });
    }

    // Subtle interior Ambient Occlusion around south, west, and east wall feet
    const aoBot = ctx.createLinearGradient(x, y + h - 16, x, y + h);
    aoBot.addColorStop(0, 'rgba(10, 15, 24, 0)');
    aoBot.addColorStop(1, 'rgba(10, 15, 24, 0.28)');
    ctx.fillStyle = aoBot;
    ctx.fillRect(x, y + h - 16, w, 16);

    const aoLeft = ctx.createLinearGradient(x, y, x + 14, y);
    aoLeft.addColorStop(0, 'rgba(10, 15, 24, 0.26)');
    aoLeft.addColorStop(1, 'rgba(10, 15, 24, 0)');
    ctx.fillStyle = aoLeft;
    ctx.fillRect(x, y + 36, 14, h - 36);

    const aoRight = ctx.createLinearGradient(x + w - 14, y, x + w, y);
    aoRight.addColorStop(0, 'rgba(10, 15, 24, 0)');
    aoRight.addColorStop(1, 'rgba(10, 15, 24, 0.26)');
    ctx.fillStyle = aoRight;
    ctx.fillRect(x + w - 14, y + 36, 14, h - 36);

    // Subtle readable room label watermark (dark slate on light floors, crisp pale on darker floors)
    ctx.fillStyle =
      r.id === 'medbay'
        ? 'rgba(30, 74, 72, 0.22)'
        : r.id === 'cafeteria' || r.id === 'storage'
          ? 'rgba(24, 34, 46, 0.22)'
          : 'rgba(226, 236, 248, 0.22)';
    ctx.font = '800 16px "Space Grotesk", Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(r.name.toUpperCase(), x + w / 2, y + 58);

    ctx.restore();
  }

  // 4. RICH ROOM-SPECIFIC 2.5D FURNITURE & PROPS (ZERO RUNTIME FPS COST)

  // --- 1) KAFETERYA: Lockers, Trash Bins, 4 Dining Tables w/ 6 Stools, Central Emergency Table ---
  ctx.save();
  // North wall lockers & trash bins (Reference Image 1)
  drawLockerUnit(ctx, 1178, 134, 48, 34, 2, '#8A9AA9', '#647382');
  // Small round metal trash bin beside lockers
  ctx.fillStyle = 'rgba(12,18,28,0.32)';
  ctx.beginPath();
  ctx.ellipse(1240, 166, 9, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#738275';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(1232, 146, 16, 20, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#92A295';
  ctx.beginPath();
  ctx.ellipse(1240, 147, 8, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Right trash bin near top-right wall
  ctx.fillStyle = '#6D7A88';
  ctx.beginPath();
  ctx.roundRect(1448, 148, 15, 19, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#384350';
  ctx.beginPath();
  ctx.ellipse(1455.5, 149, 6.5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Floor vent grate decoration near top-center (visual Skeld detail)
  ctx.fillStyle = '#5D6C7D';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(1317, 174, 26, 16, 3);
  ctx.fill();
  ctx.stroke();
  for (let ly = 178; ly <= 186; ly += 4) {
    ctx.beginPath();
    ctx.moveTo(1321, ly);
    ctx.lineTo(1339, ly);
    ctx.stroke();
  }

  // 4 Detailed Dining Tables with 6 bolted stools, trays & mugs (safely outside spawn ring r=112)
  drawCafeteriaDiningTable(ctx, 1168, 208, 0);
  drawCafeteriaDiningTable(ctx, 1490, 208, 1);
  drawCafeteriaDiningTable(ctx, 1168, 470, 2);
  drawCafeteriaDiningTable(ctx, 1455, 470, 3);

  // Central Cafeteria 2.5D Emergency Meeting Table (1330, 340) + 4 Curved Benches!
  const cx = CAFETERIA_TABLE.x;
  const cy = CAFETERIA_TABLE.y;
  // Ground shadow
  ctx.fillStyle = 'rgba(12, 18, 28, 0.42)';
  ctx.beginPath();
  ctx.ellipse(cx + 3, cy + 12, 66, 60, 0, 0, Math.PI * 2);
  ctx.fill();

  // 4 Curved Seating Bench Arcs around the central table (inside spawn radius 112)
  for (let i = 0; i < 4; i++) {
    const a0 = i * (Math.PI / 2) + 0.18;
    const a1 = (i + 1) * (Math.PI / 2) - 0.18;
    // Bench 2.5D vertical lip
    ctx.fillStyle = '#3E5773';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy + 5, 62, a0, a1);
    ctx.arc(cx, cy + 5, 50, a1, a0, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Bench seat top
    ctx.fillStyle = '#6B8CAE';
    ctx.beginPath();
    ctx.arc(cx, cy, 62, a0, a1);
    ctx.arc(cx, cy, 50, a1, a0, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Central Table 2.5D Thick Base Lip
  ctx.fillStyle = '#3A526B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, cy + 7, 47, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Central Table Top Disc
  ctx.fillStyle = '#6284A6';
  ctx.beginPath();
  ctx.arc(cx, cy, 47, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner metallic ring recess
  ctx.fillStyle = '#4B6987';
  ctx.strokeStyle = '#2B3E52';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, 35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Yellow-Black Hazard Frame around Emergency Button Box
  drawHazardFrame(ctx, cx - 22, cy - 22, 44, 44, 6);
  ctx.fillStyle = '#9BAAB8';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.fillRect(cx - 16, cy - 16, 32, 32);
  ctx.strokeRect(cx - 16, cy - 16, 32, 32);
  ctx.restore();

  // --- 2) REVİR / MEDBAY: 3 Turquoise Beds, EKG Wall Monitor, Medical Cabinet, Lab Counter, 4-Prong Emerald Scanner ---
  ctx.save();
  // Sterile White Medical Supply Cabinet on north wall center
  drawLockerUnit(ctx, 868, 152, 46, 36, 2, '#E5F2EE', '#C8DFD8');

  // EKG Wall Monitor housing on north-left wall (live green waveform drawn dynamically!)
  ctx.fillStyle = '#25313D';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(776, 159, 44, 24, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0D2622';
  ctx.fillRect(779, 162, 38, 18);

  // Lab Workbench + Glass Specimen Tubes on north-right
  ctx.fillStyle = 'rgba(20, 42, 44, 0.22)';
  ctx.fillRect(948, 195, 84, 32);
  ctx.fillStyle = '#8FA6AE';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.roundRect(946, 194, 84, 30, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#DCECE7';
  ctx.beginPath();
  ctx.roundRect(946, 188, 84, 24, 3);
  ctx.fill();
  ctx.stroke();
  // 4 Glass Specimen Tubes on bench
  for (let i = 0; i < 4; i++) {
    const tx = 954 + i * 19;
    ctx.fillStyle = '#0E3A3E';
    ctx.strokeStyle = '#2DD4BF';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(tx, 191, 12, 18, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(tx + 2.5, 193, 2, 12);
  }

  // 3 Detailed 2.5D Revir Beds (clear of doorway y=245..345, vent 810,405, and scanner 955,385!)
  drawMedBayBed(ctx, 768, 194, 68, 38);
  drawMedBayBed(ctx, 768, 348, 68, 34);
  drawMedBayBed(ctx, 846, 416, 68, 36);

  // 4-Prong Glowing Emerald Circular MedBay Scanner Platform at (955, 385)
  const scX = 955;
  const scY = 385;
  ctx.fillStyle = 'rgba(16, 185, 129, 0.20)';
  ctx.beginPath();
  ctx.arc(scX, scY, 40, 0, Math.PI * 2);
  ctx.fill();
  // Base metal ring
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
  // Glowing emerald scan glass disc
  const scanGrad = ctx.createRadialGradient(scX, scY, 4, scX, scY, 25);
  scanGrad.addColorStop(0, '#A7F3D0');
  scanGrad.addColorStop(0.6, '#34D399');
  scanGrad.addColorStop(1, '#059669');
  ctx.fillStyle = scanGrad;
  ctx.beginPath();
  ctx.arc(scX, scY, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 4 chunky 2.5D perimeter prongs (just like Reference Image 1!)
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

  // --- 3) REAKTÖR: Yellow-Black Hazard Square, 8 Radial Cooling Pipes, 2.5D Cylindrical Core, Hand Scanners ---
  ctx.save();
  const rcx = 152;
  const rcy = 700;
  // Yellow-black hazard square bay around reactor core
  drawHazardFrame(ctx, rcx - 64, rcy - 76, 128, 152, 8);
  // Dark circular floor pit beneath core
  ctx.fillStyle = '#242C36';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(rcx, rcy, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Cyan floor ring reflection
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(rcx, rcy, 41, 0, Math.PI * 2);
  ctx.stroke();

  // 8 thick radial metal cooling pipes wrapping into the central Reactor Core!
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
    // Floor flange collar
    ctx.fillStyle = '#4B5766';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x2, y2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 2.5D Cylindrical Reactor Core Metal Base & Top Cap (fits cleanly inside SOLID_OBSTACLE 118..186, 655..745!)
  ctx.fillStyle = '#3D4856';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(120, 658, 64, 84, 16);
  ctx.fill();
  ctx.stroke();

  // Top & Bottom Heavy Steel Core Rings
  ctx.fillStyle = '#6A7B8E';
  ctx.beginPath();
  ctx.ellipse(rcx, 668, 28, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.ellipse(rcx, 666, 15, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // --- 4) ELEKTRİK: High-Voltage Breaker Boxes, Floor Cable Conduits, Red/Blue/Yellow Cables, Blue 3-Coil Main Transformer ---
  ctx.save();
  // North wall thick grey breaker & fuse cabinets with yellow high-voltage triangle signs
  for (const bx of [778, 868, 945]) {
    ctx.fillStyle = 'rgba(10, 14, 20, 0.36)';
    ctx.fillRect(bx + 3, 956, 42, 34);
    ctx.fillStyle = '#5D6A78';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(bx, 952, 42, 34, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7A8998';
    ctx.fillRect(bx + 3, 955, 36, 10);
    // Yellow high-voltage warning triangle
    ctx.fillStyle = '#EAB308';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bx + 21, 968);
    ctx.lineTo(bx + 28, 980);
    ctx.lineTo(bx + 14, 980);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fillRect(bx + 20.2, 972, 1.6, 4.5);
    ctx.fillRect(bx + 20.2, 977.5, 1.6, 1.4);
  }

  // Metal Floor Cable Duct Conduits leading from breaker boxes to central-lower Main Transformer (900, 1178)
  const drawConduit = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 14;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = '#6C7886';
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = '#48525E';
    ctx.lineWidth = 1.4;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.floor(len / 8);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const cxp = x1 + (x2 - x1) * t;
      const cyp = y1 + (y2 - y1) * t;
      const nx = -(y2 - y1) / len;
      const ny = (x2 - x1) / len;
      ctx.beginPath();
      ctx.moveTo(cxp - nx * 4, cyp - ny * 4);
      ctx.lineTo(cxp + nx * 4, cyp + ny * 4);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawConduit(800, 986, 800, 1178);
  drawConduit(800, 1178, 868, 1178);
  drawConduit(932, 1178, 1005, 1178);
  drawConduit(966, 986, 966, 1178);

  // Thick Red, Blue & Yellow Insulated Cable Bundles curving into Main Transformer (Reference Image 2!)
  const elecCables: { col: string; pts: [number, number][] }[] = [
    { col: '#D64545', pts: [[878, 986], [878, 1095], [886, 1152]] },
    { col: '#3B82D6', pts: [[890, 986], [890, 1105], [900, 1152]] },
    { col: '#E5B82E', pts: [[902, 986], [902, 1095], [914, 1152]] },
    { col: '#D64545', pts: [[956, 986], [948, 1075], [924, 1155]] },
    { col: '#3B82D6', pts: [[794, 986], [818, 1068], [876, 1155]] },
  ];
  for (const cab of elecCables) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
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

  // 2.5D Blue Main Transformer with 3 Insulator Coils at (900, 1178)
  const trX = 866;
  const trY = 1154;
  ctx.fillStyle = 'rgba(10, 14, 20, 0.42)';
  ctx.beginPath();
  ctx.roundRect(trX + 4, trY + 6, 68, 52, 5);
  ctx.fill();
  // Front vertical body + cooling fins
  ctx.fillStyle = '#36506C';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(trX, trY + 14, 68, 38, 4);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#23364A';
  ctx.lineWidth = 2;
  for (let fx = trX + 8; fx <= trX + 60; fx += 8) {
    ctx.beginPath();
    ctx.moveTo(fx, trY + 24);
    ctx.lineTo(fx, trY + 48);
    ctx.stroke();
  }
  // Top metallic blue housing
  ctx.fillStyle = '#53779C';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(trX, trY + 4, 68, 22, 4);
  ctx.fill();
  ctx.stroke();
  // 3 Porcelain Insulator Coils on top of transformer
  for (const cxCoil of [trX + 16, trX + 34, trX + 52]) {
    ctx.fillStyle = '#CBD5E1';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cxCoil - 5, trY - 8, 10, 16, 3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cxCoil - 4, trY - 3);
    ctx.lineTo(cxCoil + 4, trY - 3);
    ctx.moveTo(cxCoil - 4, trY + 1);
    ctx.lineTo(cxCoil + 4, trY + 1);
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(cxCoil, trY - 8, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // --- 5) ÜST & ALT MOTOR: Giant Horizontal 2.5D Turbine Engines ---
  drawEngineTurbine(ctx, 456, 166, 128, 66);
  drawEngineTurbine(ctx, 456, 1168, 128, 66);

  // --- 6) DEPO / STORAGE: Stacked Riveted Steel Crates, Wooden Slatted Crates, Pallets + Cardboard, Red Fuel Cans & Garbage Chute ---
  ctx.save();
  // Top-left cluster (clear of task_wiring_storage at 1195,925 and west door y=1045..1145)
  drawWoodCrate(ctx, 1134, 954, 46, 40);
  drawSteelCrate(ctx, 1134, 976, 54, 44);
  drawSteelCrate(ctx, 1138, 958, 48, 36); // stacked upper steel crate!
  drawFuelCan(ctx, 1196, 984);

  // Top-right cluster (clear of north door x=1275..1385 and east door y=1045..1145)
  drawSteelCrate(ctx, 1456, 916, 66, 50);
  drawSteelCrate(ctx, 1462, 896, 58, 42); // double-stacked steel crate!
  drawCardboardBox(ctx, 1412, 938, 38, 34);
  drawFuelCan(ctx, 1396, 918);

  // Bottom-left cluster (clear of west door y=1045..1145)
  // Wooden pallet under crates
  ctx.fillStyle = '#8F6438';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.fillRect(1134, 1204, 116, 58);
  ctx.strokeRect(1134, 1204, 116, 58);
  drawSteelCrate(ctx, 1138, 1188, 56, 48);
  drawWoodCrate(ctx, 1198, 1208, 46, 42);
  drawFuelCan(ctx, 1254, 1230);

  // Bottom-center-right pallet + cardboard + wooden crate (clear of chute at 1475,1215)
  ctx.fillStyle = '#8F6438';
  ctx.fillRect(1344, 1202, 74, 58);
  ctx.strokeRect(1344, 1202, 74, 58);
  drawCardboardBox(ctx, 1348, 1204, 34, 32);
  drawWoodCrate(ctx, 1372, 1212, 42, 40);
  drawFuelCan(ctx, 1322, 1232);

  // Yellow-Black Hazard-Framed Circular Garbage Chute Hatch at task_chute_storage (1475, 1215)!
  const gcx = 1475;
  const gcy = 1215;
  drawHazardFrame(ctx, gcx - 32, gcy - 32, 64, 64, 7);
  ctx.fillStyle = '#4B5766';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.fillRect(gcx - 25, gcy - 25, 50, 50);
  ctx.strokeRect(gcx - 25, gcy - 25, 50, 50);
  // Deep circular chute well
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

  // --- 7) GÜVENLİK / SECURITY: Server Racks, Curved Security Console Desk, Swivel Chair, Coiled Cables ---
  ctx.save();
  // Coiled red/dark floor cables on left wall
  ctx.strokeStyle = '#B84444';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(482, 616, 12, 0.3, Math.PI * 1.6);
  ctx.arc(485, 622, 9, 0.1, Math.PI * 1.8);
  ctx.stroke();

  // Server rack cabinet (top-left)
  ctx.fillStyle = 'rgba(10,14,22,0.38)';
  ctx.fillRect(486, 572, 34, 48);
  ctx.fillStyle = '#2B3440';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(484, 568, 34, 48, 3);
  ctx.fill();
  ctx.stroke();
  for (let sy = 574; sy <= 606; sy += 8) {
    ctx.fillStyle = '#1E2530';
    ctx.fillRect(488, sy, 26, 5.5);
  }

  // Secondary tall server rack on right wall
  ctx.fillStyle = 'rgba(10,14,22,0.38)';
  ctx.fillRect(666, 650, 34, 92);
  ctx.fillStyle = '#2B3440';
  ctx.beginPath();
  ctx.roundRect(664, 646, 34, 92, 3);
  ctx.fill();
  ctx.stroke();
  for (let sy = 654; sy <= 726; sy += 9) {
    ctx.fillStyle = '#1E2530';
    ctx.fillRect(668, sy, 26, 6);
  }

  // 2.5D Curved Security Camera Desk at SECURITY_CONSOLE (590, 575)
  ctx.fillStyle = 'rgba(10,14,22,0.42)';
  ctx.beginPath();
  ctx.roundRect(SECURITY_CONSOLE.x - 58, SECURITY_CONSOLE.y - 12, 118, 42, 8);
  ctx.fill();
  // Front lip
  ctx.fillStyle = '#384556';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(SECURITY_CONSOLE.x - 58, SECURITY_CONSOLE.y - 4, 116, 32, 7);
  ctx.fill();
  ctx.stroke();
  // Desk top
  ctx.fillStyle = '#607082';
  ctx.beginPath();
  ctx.roundRect(SECURITY_CONSOLE.x - 58, SECURITY_CONSOLE.y - 16, 116, 32, 7);
  ctx.fill();
  ctx.stroke();
  // Keyboard + control trackball
  ctx.fillStyle = '#26303D';
  ctx.fillRect(SECURITY_CONSOLE.x - 24, SECURITY_CONSOLE.y + 3, 34, 8);
  ctx.fillStyle = '#94A3B8';
  ctx.beginPath();
  ctx.arc(SECURITY_CONSOLE.x + 22, SECURITY_CONSOLE.y + 7, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Swivel office chair facing security screens
  drawSwivelChair(ctx, SECURITY_CONSOLE.x - 4, SECURITY_CONSOLE.y + 40, 0);
  ctx.restore();

  // --- 8) YÖNETİM / ADMIN: Curved 2.5D Holo-Table, Card-Swipe Desk, Office Chairs, Comms Radio Console ---
  ctx.save();
  // Central 2.5D Curved Admin Table at ADMIN_CONSOLE (1730, 645)
  ctx.fillStyle = 'rgba(10, 14, 22, 0.42)';
  ctx.beginPath();
  ctx.roundRect(ADMIN_CONSOLE.x - 58, ADMIN_CONSOLE.y - 20, 118, 56, 12);
  ctx.fill();
  // Warm wood-steel front base
  ctx.fillStyle = '#6B513E';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(ADMIN_CONSOLE.x - 58, ADMIN_CONSOLE.y - 10, 116, 44, 11);
  ctx.fill();
  ctx.stroke();
  // Top surface
  ctx.fillStyle = '#9B7B5E';
  ctx.beginPath();
  ctx.roundRect(ADMIN_CONSOLE.x - 58, ADMIN_CONSOLE.y - 24, 116, 44, 11);
  ctx.fill();
  ctx.stroke();
  // Recessed dark screen bezel (live ship hologram drawn dynamically!)
  ctx.fillStyle = '#142628';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(ADMIN_CONSOLE.x - 46, ADMIN_CONSOLE.y - 17, 92, 30, 6);
  ctx.fill();
  ctx.stroke();
  drawSwivelChair(ctx, ADMIN_CONSOLE.x - 6, ADMIN_CONSOLE.y + 44, 0);

  // Side Card-Swipe Terminal Desk at task_card_admin (1810, 635)
  ctx.fillStyle = 'rgba(10, 14, 22, 0.34)';
  ctx.fillRect(1796, 616, 64, 38);
  ctx.fillStyle = '#735844';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(1794, 622, 64, 30, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#A68668';
  ctx.beginPath();
  ctx.roundRect(1794, 614, 64, 24, 5);
  ctx.fill();
  ctx.stroke();
  // Card reader slot & wallet pad
  ctx.fillStyle = '#334155';
  ctx.fillRect(1802, 620, 18, 12);
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(1826, 620, 22, 12);
  drawSwivelChair(ctx, 1826, 666, 0);

  // Comms Radio Console Desk at panel_comms (1825, 745)
  ctx.fillStyle = 'rgba(10, 14, 22, 0.36)';
  ctx.fillRect(1802, 728, 66, 38);
  ctx.fillStyle = '#4B5868';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(1800, 734, 66, 30, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#6E7E8F';
  ctx.beginPath();
  ctx.roundRect(1800, 725, 66, 25, 5);
  ctx.fill();
  ctx.stroke();
  // Speaker grille on right of Comms console
  ctx.fillStyle = '#2B3440';
  ctx.fillRect(1846, 730, 14, 15);
  ctx.strokeStyle = '#18202B';
  for (let sy = 733; sy <= 742; sy += 3) {
    ctx.beginPath();
    ctx.moveTo(1848, sy);
    ctx.lineTo(1858, sy);
    ctx.stroke();
  }
  ctx.restore();

  // --- 9) SİLAH & O₂: Gunner Chair + Radar Console + Turret Pipes | O₂ Glass Greenhouse + Plants + Air Fans + Yellow Pipes ---
  ctx.save();
  // O2 Yellow Supply Pipelines along left/top-left of O2 bay
  drawPipeRun(
    ctx,
    [
      [1714, 182],
      [1714, 345],
      [1732, 345],
    ],
    8,
    '#D8A62E',
    '#FDE68A',
  );
  // Twin floor air-filter circular intake housings (blades spin dynamically!)
  for (const [fx, fy] of [
    [1756, 212],
    [1818, 212],
  ]) {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(fx, fy, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1A242F';
    ctx.beginPath();
    ctx.arc(fx, fy, 13, 0, Math.PI * 2);
    ctx.fill();
  }

  // O2 Glass Greenhouse Planter Box (x=1716..1846, y=354..446) with lush green foliage!
  ctx.fillStyle = 'rgba(12, 24, 20, 0.34)';
  ctx.beginPath();
  ctx.roundRect(1720, 360, 128, 86, 8);
  ctx.fill();
  // Metal planter base
  ctx.fillStyle = '#4B635B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(1716, 364, 128, 80, 7);
  ctx.fill();
  ctx.stroke();
  // Rich dark soil bed inside glass greenhouse
  ctx.fillStyle = '#3D2B1F';
  ctx.beginPath();
  ctx.roundRect(1723, 370, 114, 62, 5);
  ctx.fill();
  ctx.stroke();
  // Lush layered emerald & lime oxygen plants!
  const plantClusters: [number, number, number][] = [
    [1744, 396, 17],
    [1776, 392, 19],
    [1812, 398, 17],
    [1756, 412, 15],
    [1796, 412, 16],
  ];
  for (const [px, py, pr] of plantClusters) {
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
        px + Math.cos(la) * (pr * 0.48),
        py + Math.sin(la) * (pr * 0.42),
        pr * 0.48,
        pr * 0.28,
        la,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
  }
  // Glass greenhouse cover reflection sheen
  ctx.strokeStyle = 'rgba(186, 245, 224, 0.55)';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(1721, 368, 118, 66);
  ctx.fillStyle = 'rgba(167, 243, 208, 0.14)';
  ctx.fillRect(1721, 368, 118, 66);

  // Weapons Bay: Twin heavy laser turret feed pipes into hull + Radar Console + Swivel Gunner Chair
  drawPipeRun(
    ctx,
    [
      [1985, 194],
      [2052, 194],
    ],
    10,
    '#5F6F80',
    '#9FB0C2',
  );
  drawPipeRun(
    ctx,
    [
      [1985, 222],
      [2052, 222],
    ],
    10,
    '#5F6F80',
    '#9FB0C2',
  );
  // Radar targeting console housing at task_asteroids (1955, 205)
  ctx.fillStyle = 'rgba(10, 14, 22, 0.4)';
  ctx.beginPath();
  ctx.roundRect(1918, 184, 72, 50, 8);
  ctx.fill();
  ctx.fillStyle = '#3B4858';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(1916, 186, 70, 44, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5B6C7E';
  ctx.beginPath();
  ctx.roundRect(1916, 178, 70, 38, 7);
  ctx.fill();
  ctx.stroke();
  drawSwivelChair(ctx, 1946, 250, 0);
  ctx.restore();

  // --- 10) KÖPRÜ / NAVIGATION: Star-Chart Helm Console, Wing Instrument Panels, Co-Pilot Chairs ---
  ctx.save();
  // Upper & Lower Angled Wing Instrument Panels
  for (const [wy, rot] of [
    [568, 0.25],
    [832, -0.25],
  ]) {
    ctx.save();
    ctx.translate(2248, wy);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(10, 14, 22, 0.36)';
    ctx.beginPath();
    ctx.roundRect(-24, -18, 52, 38, 6);
    ctx.fill();
    ctx.fillStyle = '#3B4D63';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-24, -14, 50, 32, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5A708A';
    ctx.beginPath();
    ctx.roundRect(-24, -20, 50, 28, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0F2942';
    ctx.fillRect(-16, -14, 34, 16);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(-12, -10, 14, 4);
    ctx.fillStyle = '#4ADE80';
    ctx.fillRect(6, -10, 8, 4);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(-12, -3, 24, 3);
    ctx.restore();
  }
  drawSwivelChair(ctx, 2196, 598, Math.PI * 0.4);
  drawSwivelChair(ctx, 2196, 802, -Math.PI * 0.4);

  // Center Grand Blue Star-Chart Helm Console (2225..2295, 646..754)
  ctx.fillStyle = 'rgba(10, 14, 22, 0.42)';
  ctx.beginPath();
  ctx.roundRect(2228, 650, 68, 108, 12);
  ctx.fill();
  ctx.fillStyle = '#334C6B';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(2225, 652, 66, 102, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#51739C';
  ctx.beginPath();
  ctx.roundRect(2225, 644, 66, 98, 10);
  ctx.fill();
  ctx.stroke();
  // Star-chart glowing glass bezel
  ctx.fillStyle = '#0C2440';
  ctx.strokeStyle = '#60A5FA';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(2234, 656, 48, 74, 6);
  ctx.fill();
  ctx.stroke();
  // Main Pilot Chair
  drawSwivelChair(ctx, 2190, 700, Math.PI / 2);
  ctx.restore();

  // 5. Crisp Task Station Terminals (neatly aligned with TASK_STATIONS)
  for (const st of TASK_STATIONS) {
    // MedBay scan, Storage chute, and Weapons radar already have bespoke rich 2.5D hero props!
    if (
      st.id === 'task_medbay_scan' ||
      st.id === 'task_chute_storage' ||
      st.id === 'task_asteroids'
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

  // 6. Yellow-Black Diagonal Hazard Thresholds & Steel Doorjamb Posts at Every Room Entry
  for (const th of DOOR_THRESHOLDS) {
    drawHazardRect(ctx, th.x, th.y, th.w, th.h, 7);
    ctx.fillStyle = '#3E4B5B';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    if (th.w >= th.h) {
      // Horizontal threshold -> left/right doorjamb posts
      ctx.fillRect(th.x - 7, th.y - 4, 9, th.h + 8);
      ctx.strokeRect(th.x - 7, th.y - 4, 9, th.h + 8);
      ctx.fillRect(th.x + th.w - 2, th.y - 4, 9, th.h + 8);
      ctx.strokeRect(th.x + th.w - 2, th.y - 4, 9, th.h + 8);
    } else {
      // Vertical threshold -> top/bottom doorjamb posts
      ctx.fillRect(th.x - 4, th.y - 7, th.w + 8, 9);
      ctx.strokeRect(th.x - 4, th.y - 7, th.w + 8, 9);
      ctx.fillRect(th.x - 4, th.y + th.h - 2, th.w + 8, 9);
      ctx.strokeRect(th.x - 4, th.y + th.h - 2, th.w + 8, 9);
    }
  }

  // 7. Thick Beveled 2.5D Interior Partition Walls (SHADOW_WALLS)
  ctx.save();
  ctx.lineCap = 'square';
  // Wall cast shadow
  ctx.strokeStyle = 'rgba(10, 15, 24, 0.38)';
  ctx.lineWidth = 16;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1 + 4);
    ctx.lineTo(w.x2, w.y2 + 4);
    ctx.stroke();
  }
  // Crisp outer #141A22 ink border
  ctx.strokeStyle = HULL_OUTLINE;
  ctx.lineWidth = 13;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
  }
  // Thick steel top cap (#2B3440 -> #4B5868 bevel)
  ctx.strokeStyle = HULL_CAP;
  ctx.lineWidth = 9;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
  }
  // Brushed metallic upper center ridge
  ctx.strokeStyle = '#5A6B7E';
  ctx.lineWidth = 3.2;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1 - 1);
    ctx.lineTo(w.x2, w.y2 - 1);
    ctx.stroke();
  }
  ctx.restore();

  // 8. Panoramic Angled-Frame Exterior Glass Space Windows (punch transparent glass for live deep space!)
  for (const win of SPACE_WINDOWS) {
    // Outer thick beveled metallic window bezel
    ctx.save();
    ctx.fillStyle = HULL_CAP;
    ctx.strokeStyle = HULL_OUTLINE;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(win.x - 5, win.y - 5, win.w + 10, win.h + 10, 6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Punch transparent window opening so live stars & curved planet shine right through!
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.roundRect(win.x, win.y, win.w, win.h, 3);
    ctx.fill();
    ctx.restore();

    // Tinted glass pane + angled mullions + crisp diagonal specular reflections
    ctx.save();
    ctx.fillStyle = 'rgba(125, 211, 252, 0.14)';
    ctx.strokeStyle = '#6C7D90';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(win.x, win.y, win.w, win.h, 3);
    ctx.fill();
    ctx.stroke();

    // Window mullions
    if (win.mullions && win.mullions > 0) {
      ctx.fillStyle = HULL_CAP;
      ctx.strokeStyle = HULL_OUTLINE;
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

    // Crisp diagonal glass reflection streaks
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

  // 1. Cafeteria Glass-Domed Red Emergency Button Glow
  if (inBounds(bounds, CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 70)) {
    const pulse = 0.72 + 0.28 * Math.sin(t * 3.8);
    ctx.save();
    // Soft red dome aura
    const glow = ctx.createRadialGradient(
      CAFETERIA_TABLE.x,
      CAFETERIA_TABLE.y,
      3,
      CAFETERIA_TABLE.x,
      CAFETERIA_TABLE.y,
      24,
    );
    glow.addColorStop(0, `rgba(239, 68, 68, ${(0.34 * pulse).toFixed(2)})`);
    glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 24, 0, Math.PI * 2);
    ctx.fill();

    // Red button cylinder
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
    // Glass dome specular highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 13.5, -Math.PI * 0.85, -Math.PI * 0.2);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Pulsing Cylindrical Reactor Core (vivid cyan normal -> urgent fast crimson pulse on Reactor sabotage!)
  if (inBounds(bounds, 152, 700, 125)) {
    const isReactorCrisis = view.sabotage?.kind === 'reactor';
    const pulse = 0.65 + 0.35 * Math.sin(t * (isReactorCrisis ? 12 : 4.2));
    ctx.save();
    const glow = ctx.createRadialGradient(152, 700, 10, 152, 700, 88);
    glow.addColorStop(
      0,
      isReactorCrisis
        ? `rgba(244, 63, 94, ${(0.62 * pulse).toFixed(2)})`
        : `rgba(56, 189, 248, ${(0.46 * pulse).toFixed(2)})`,
    );
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(152, 700, 88, 0, Math.PI * 2);
    ctx.fill();

    // Vertical glowing cyan/crimson containment chamber
    ctx.fillStyle = isReactorCrisis ? '#FB7185' : '#38BDF8';
    ctx.beginPath();
    ctx.roundRect(130, 674, 44, 56, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = 0.65 * pulse;
    ctx.beginPath();
    ctx.roundRect(142, 680, 20, 44, 5);
    ctx.fill();
    ctx.globalAlpha = 1;
    // Vertical containment glass ribs
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(140, 674);
    ctx.lineTo(140, 730);
    ctx.moveTo(164, 674);
    ctx.lineTo(164, 730);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Upper & Lower Engine Plasma Exhaust Flames (Orange-Blue Plume + Core Shimmer!)
  for (const ey of [199, 1201]) {
    if (!inBounds(bounds, 446, ey, 140)) continue;
    const flick = 34 + Math.sin(t * 28 + ey) * 9;
    ctx.save();
    // Outer warm orange plasma jet
    const outer = ctx.createLinearGradient(448, ey, 448 - flick, ey);
    outer.addColorStop(0, 'rgba(251, 146, 60, 0.95)');
    outer.addColorStop(0.55, 'rgba(245, 158, 11, 0.65)');
    outer.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.moveTo(448, ey - 17);
    ctx.lineTo(448 - flick, ey);
    ctx.lineTo(448, ey + 17);
    ctx.closePath();
    ctx.fill();

    // Inner blue-white hot core jet
    const inner = ctx.createLinearGradient(448, ey, 448 - flick * 0.62, ey);
    inner.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    inner.addColorStop(0.5, 'rgba(56, 189, 248, 0.85)');
    inner.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.moveTo(448, ey - 9);
    ctx.lineTo(448 - flick * 0.62, ey);
    ctx.lineTo(448, ey + 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 4. MedBay Animated Live Green EKG Wave, Specimen Tube Bubbles & Emerald Scanner Pulse
  if (inBounds(bounds, 900, 290, 200)) {
    ctx.save();
    // Live green scrolling EKG heartbeat monitor on north-left wall (779..817, 162..180)
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const phase = (t * 22) % 36;
    for (let dx = 0; dx <= 34; dx += 2) {
      const p = (dx + phase) % 18;
      let dy = 0;
      if (p > 6 && p < 8) dy = -5.5;
      else if (p >= 8 && p < 10) dy = 4.5;
      else if (p >= 10 && p < 12) dy = -2.2;
      if (dx === 0) ctx.moveTo(781 + dx, 171 + dy);
      else ctx.lineTo(781 + dx, 171 + dy);
    }
    ctx.stroke();

    // Rising bubbles in lab glass specimen tubes
    ctx.fillStyle = 'rgba(167, 243, 208, 0.85)';
    for (let i = 0; i < 4; i++) {
      const tx = 960 + i * 19;
      const by = 207 - ((t * 14 + i * 7) % 14);
      ctx.beginPath();
      ctx.arc(tx, by, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // MedBay Emerald Scanner pad subtle animated ring
    const sp = 0.5 + 0.5 * Math.sin(t * 3.8);
    ctx.strokeStyle = `rgba(236, 253, 245, ${(0.4 + sp * 0.45).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(955, 385, 11 + sp * 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Security 4-Monitor Live Camera Wall + Blinking Server Rack LEDs
  if (inBounds(bounds, 590, 640, 160)) {
    ctx.save();
    // 4-Monitor Camera Wall on north wall behind SECURITY_CONSOLE
    for (let i = 0; i < 4; i++) {
      const mx = SECURITY_CONSOLE.x - 49 + i * 25;
      const my = SECURITY_CONSOLE.y - 31;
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
    // Blinking LEDs on server racks (top-left & right wall)
    for (let i = 0; i < 5; i++) {
      const on = Math.floor(t * 4 + i * 1.7) % 3 !== 0;
      ctx.fillStyle = on ? (i % 2 === 0 ? '#4ADE80' : '#38BDF8') : '#334155';
      ctx.fillRect(491, 576 + i * 8, 3, 2.5);
      ctx.fillStyle = Math.floor(t * 5 + i) % 2 === 0 ? '#FACC15' : '#4ADE80';
      ctx.fillRect(671, 656 + i * 15, 3.5, 2.5);
    }
    ctx.restore();
  }

  // 6. Admin Holographic Ship Table Screen (static noise if Comms out!)
  if (inBounds(bounds, ADMIN_CONSOLE.x, ADMIN_CONSOLE.y, 110)) {
    ctx.save();
    ctx.fillStyle = commsOut ? '#4C1D28' : '#0B4638';
    ctx.fillRect(ADMIN_CONSOLE.x - 44, ADMIN_CONSOLE.y - 15, 88, 26);
    if (commsOut) {
      ctx.fillStyle = '#FB7185';
      ctx.font = '900 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('NO SIGNAL', ADMIN_CONSOLE.x, ADMIN_CONSOLE.y + 1);
    } else {
      const scanX = ADMIN_CONSOLE.x - 42 + ((t * 36) % 84);
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 1.5;
      // Mini stylized ship outline hologram
      ctx.strokeRect(ADMIN_CONSOLE.x - 32, ADMIN_CONSOLE.y - 9, 64, 14);
      ctx.fillStyle = 'rgba(110, 231, 183, 0.55)';
      ctx.fillRect(scanX, ADMIN_CONSOLE.y - 14, 3, 24);
    }
    ctx.restore();
  }

  // 7. Weapons Rotating Radar Sweep & Spinning O₂ Air Filter Fans
  if (inBounds(bounds, 1875, 210, 175)) {
    ctx.save();
    // Weapons radar sweep
    ctx.translate(1951, 197);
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

    // Spinning O₂ air filter fan blades
    for (const [fx, fy] of [
      [1756, 212],
      [1818, 212],
    ]) {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(t * (view.sabotage?.kind === 'o2' ? 0.6 : 4.5));
      ctx.fillStyle = '#8FA3B3';
      for (let b = 0; b < 4; b++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.ellipse(6, 0, 6, 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 8. Navigation Star-Chart Helm Animated Sweep
  if (inBounds(bounds, 2258, 693, 90)) {
    ctx.save();
    const scanY = 660 + ((t * 28) % 66);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(2238, scanY);
    ctx.lineTo(2278, scanY);
    ctx.stroke();
    // Blinking navigation waypoints on star chart
    ctx.fillStyle = '#BAE6FD';
    ctx.beginPath();
    ctx.arc(2258, 692, 2.6 + Math.sin(t * 5) * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 9. Electrical Live Blue Electric Arcs on BOTH Fuse Box & Main Transformer during Lights Sabotage!
  if (view.sabotage?.kind === 'lights' && inBounds(bounds, 900, 1085, 170)) {
    ctx.save();
    ctx.lineCap = 'round';
    if (Math.sin(t * 27) > 0.2) {
      // Spark at north fuse box (890, 985)
      ctx.strokeStyle = '#7DD3FC';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(882, 982);
      ctx.lineTo(890 + Math.sin(t * 64) * 6, 972);
      ctx.lineTo(899, 986);
      ctx.stroke();
    }
    if (Math.cos(t * 31) > 0.1) {
      // Crackling electric arc hopping across the 3 transformer insulator coils (900, 1146)!
      ctx.strokeStyle = '#BAE6FD';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(882, 1146);
      ctx.lineTo(891, 1138 + Math.sin(t * 70) * 5);
      ctx.lineTo(900, 1146);
      ctx.lineTo(909, 1137 + Math.cos(t * 65) * 5);
      ctx.lineTo(918, 1146);
      ctx.stroke();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 10. Sabotage Wall Panels (Fuse Box, Reactor Hand Scanners, O2 Keypads, Comms Radio Screen)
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
      // Glowing cyan/red handprint scanner screen (like Image 2!)
      ctx.fillStyle = isSab ? '#7F1D1D' : '#0E3A53';
      ctx.fillRect(-13, -9, 26, 18);
      ctx.fillStyle = isSab ? '#FB7185' : '#67E8F9';
      // Stylized palm + fingers icon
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

  // 11. Animated Hinged Vents (Frustum-Culled)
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

  // 12. Corridor Security Cameras (blink red when watched and Comms online!)
  for (const cam of SECURITY_CAMERAS) {
    if (!inBounds(bounds, cam.x, cam.y - 38, 60)) continue;
    ctx.save();
    ctx.translate(cam.x, cam.y - 38);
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

  // 13. 2.5D Hydraulic Sliding Blast Doors (Yellow-Black Hazard Stripes + Glowing Red Lock LED!)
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
 * Soft per-room ceiling light pools (clean & bright in normal play, red emergency wave in crisis!)
 */
export function drawRoomCeilingLights(
  ctx: CanvasRenderingContext2D,
  view: PublicAmongView,
  bounds: ViewportBounds,
): void {
  const lightsOut = view.sabotage?.kind === 'lights';
  const isCritical = Boolean(view.sabotage && view.sabotage.deadlineAt !== null);

  for (const r of ROOMS) {
    const cx = r.rect.x + r.rect.w / 2;
    const cy = r.rect.y + r.rect.h / 2;
    const rad = Math.max(r.rect.w, r.rect.h) * 0.56;
    if (!inBounds(bounds, cx, cy, rad)) continue;

    ctx.save();
    const grad = ctx.createRadialGradient(cx, cy, 16, cx, cy, rad);
    if (isCritical) {
      const alarm = 0.5 + 0.5 * Math.sin((view.simTime * Math.PI * 2) / 1.1);
      grad.addColorStop(0, `rgba(239, 68, 68, ${(0.08 + alarm * 0.14).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    } else if (lightsOut) {
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.05)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      // Gentle bright overhead highlight that keeps room floor materials crisp and clean!
      const tint =
        r.id === 'cafeteria'
          ? 'rgba(255, 250, 224, 0.08)'
          : r.id === 'medbay'
            ? 'rgba(236, 253, 245, 0.09)'
            : r.id === 'reactor' || r.id === 'navigation'
              ? 'rgba(186, 230, 253, 0.08)'
              : r.id === 'storage' || r.id === 'upper_engine' || r.id === 'lower_engine'
                ? 'rgba(254, 243, 199, 0.07)'
                : 'rgba(241, 245, 249, 0.06)';
      grad.addColorStop(0, tint);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(r.rect.x, r.rect.y, r.rect.w, r.rect.h);
    ctx.restore();
  }
}
