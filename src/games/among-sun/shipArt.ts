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
import type { PublicAmongView } from './types';

export interface ViewportBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

// Deterministic multi-depth deep-space starfield
const SPACE_STARS = Array.from({ length: 220 }, (_, i) => ({
  x: ((i * 7919) % 2600) / 2600,
  y: ((i * 4253) % 1600) / 1600,
  depth: 0.14 + (i % 4) * 0.14,
  r: 0.7 + ((i * 37) % 10) * 0.16,
  twinkle: (i * 1.37) % (Math.PI * 2),
  tint: i % 8 === 0 ? '#93c5fd' : i % 13 === 0 ? '#fde68a' : i % 17 === 0 ? '#c4b5fd' : '#e2e8f0',
}));

/** Exterior glass windows carved into the hull so live deep space shines through! */
const SPACE_WINDOWS: { x: number; y: number; w: number; h: number; vertical?: boolean }[] = [
  // Cafeteria panoramic top observation windows
  { x: 1135, y: 108, w: 120, h: 14 },
  { x: 1405, y: 108, w: 120, h: 14 },
  // Upper Engine & MedBay northern space windows
  { x: 430, y: 108, w: 110, h: 14 },
  { x: 845, y: 138, w: 110, h: 14 },
  // Weapons starboard glass bay
  { x: 1845, y: 128, w: 150, h: 14 },
  { x: 2058, y: 195, w: 14, h: 135, vertical: true },
  // Navigation / Bridge grand bow panoramic windshield!
  { x: 2318, y: 545, w: 16, h: 310, vertical: true },
  // Lower Engine & Storage bottom hull windows
  { x: 430, y: 1278, w: 110, h: 14 },
  { x: 1190, y: 1278, w: 135, h: 14 },
  // Reactor portside outer glass
  { x: 68, y: 585, w: 14, h: 230, vertical: true },
];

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
 * LAYER 0: Live animated deep-space nebula, distant glowing sun/planet, parallax stars & asteroids.
 * Drawn directly in screen space behind the cached transparent-windowed starship hull!
 */
export function drawDynamicSpaceBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  simTime: number,
): void {
  // Deep cosmic gradient
  const bg = ctx.createRadialGradient(
    width * 0.55,
    height * 0.35,
    40,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.85,
  );
  bg.addColorStop(0, '#091526');
  bg.addColorStop(0.55, '#040914');
  bg.addColorStop(1, '#010308');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle dual cosmic nebula clouds with gentle camera parallax
  const neb1X = width * 0.24 - camX * 0.04;
  const neb1Y = height * 0.28 - camY * 0.04;
  const neb1 = ctx.createRadialGradient(neb1X, neb1Y, 15, neb1X, neb1Y, width * 0.42);
  neb1.addColorStop(0, 'rgba(56, 189, 248, 0.13)');
  neb1.addColorStop(0.6, 'rgba(99, 102, 241, 0.05)');
  neb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = neb1;
  ctx.fillRect(0, 0, width, height);

  const neb2X = width * 0.82 - camX * 0.03;
  const neb2Y = height * 0.72 - camY * 0.03;
  const neb2 = ctx.createRadialGradient(neb2X, neb2Y, 10, neb2X, neb2Y, width * 0.36);
  neb2.addColorStop(0, 'rgba(249, 115, 22, 0.11)');
  neb2.addColorStop(0.6, 'rgba(217, 70, 239, 0.04)');
  neb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = neb2;
  ctx.fillRect(0, 0, width, height);

  // Distant warm glowing solar planet silhouette on horizon
  const sunX = width * 0.84 - (camX - MAP_WIDTH * 0.5) * 0.055;
  const sunY = height * 0.24 - (camY - MAP_HEIGHT * 0.5) * 0.055;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, 155);
  sunGlow.addColorStop(0, 'rgba(254, 215, 170, 0.34)');
  sunGlow.addColorStop(0.35, 'rgba(249, 115, 22, 0.18)');
  sunGlow.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 155, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 44, 0, Math.PI * 2);
  ctx.fill();
  // Illuminated golden crescent rim
  ctx.strokeStyle = 'rgba(253, 186, 116, 0.65)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 44, -Math.PI * 0.65, Math.PI * 0.15);
  ctx.stroke();
  ctx.restore();

  // Multi-depth parallax twinkling stars
  for (const s of SPACE_STARS) {
    const sx = (((s.x * width - camX * s.depth * 0.18 + simTime * s.depth * 4) % width) + width) % width;
    const sy = (((s.y * height - camY * s.depth * 0.18) % height) + height) % height;
    const a = 0.28 + 0.62 * (0.5 + 0.5 * Math.sin(simTime * 2.2 + s.twinkle));
    ctx.fillStyle = s.tint;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * LAYER 1 (OFFSCREEN CACHE): Bakes the entire 2.5D sci-fi starship floor, bevel walls,
 * ambient occlusion shadows, transparent space windows, and static room props ONCE!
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

function draw25DCrate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  topCol: string,
  frontCol: string,
  trimCol: string,
): void {
  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 6, w, h, 5);
  ctx.fill();
  // Front vertical 2.5D lip
  ctx.fillStyle = frontCol;
  ctx.strokeStyle = '#090d14';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y + 8, w, h - 4, 4);
  ctx.fill();
  ctx.stroke();
  // Top face
  ctx.fillStyle = topCol;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h - 10, 4);
  ctx.fill();
  ctx.stroke();
  // Inner reinforcing frame
  ctx.strokeStyle = trimCol;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x + 6, y + 5, Math.max(4, w - 12), Math.max(4, h - 20));
}

function bakeStaticShip(ctx: CanvasRenderingContext2D): void {
  ctx.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

  // 1. Thick 2.5D Outer Metallic Hull Silhouette with dark drop border
  ctx.save();
  ctx.fillStyle = '#0c131d';
  for (const c of CORRIDORS) {
    ctx.beginPath();
    ctx.roundRect(c.x - 16, c.y - 16, c.w + 32, c.h + 32, 12);
    ctx.fill();
  }
  for (const r of ROOMS) {
    ctx.beginPath();
    ctx.roundRect(r.rect.x - 18, r.rect.y - 18, r.rect.w + 36, r.rect.h + 36, 20);
    ctx.fill();
  }

  // Beveled outer steel armor plating
  ctx.fillStyle = '#29374a';
  for (const c of CORRIDORS) {
    ctx.beginPath();
    ctx.roundRect(c.x - 11, c.y - 11, c.w + 22, c.h + 22, 8);
    ctx.fill();
  }
  for (const r of ROOMS) {
    ctx.beginPath();
    ctx.roundRect(r.rect.x - 13, r.rect.y - 13, r.rect.w + 26, r.rect.h + 26, 16);
    ctx.fill();
  }
  // Subtle hull highlight bevel along upper edge
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 2;
  for (const r of ROOMS) {
    ctx.beginPath();
    ctx.roundRect(r.rect.x - 12, r.rect.y - 12, r.rect.w + 24, r.rect.h + 24, 15);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Corridors: Industrial Grating Deck + Recessed Cable Guides + Wall AO
  for (const c of CORRIDORS) {
    ctx.save();
    ctx.fillStyle = '#151e2b';
    ctx.fillRect(c.x, c.y, c.w, c.h);

    // Metallic deck plate tiles
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = c.x + 28; x < c.x + c.w; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, c.y);
      ctx.lineTo(x, c.y + c.h);
      ctx.stroke();
    }
    for (let y = c.y + 28; y < c.y + c.h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(c.x, y);
      ctx.lineTo(c.x + c.w, y);
      ctx.stroke();
    }

    // Center subtle metallic deck runner stripe
    ctx.fillStyle = 'rgba(148, 163, 184, 0.05)';
    if (c.w > c.h) {
      ctx.fillRect(c.x, c.y + c.h * 0.34, c.w, c.h * 0.32);
    } else {
      ctx.fillRect(c.x + c.w * 0.34, c.y, c.w * 0.32, c.h);
    }

    // Soft top-wall 2.5D bevel & AO shadow along corridor edge
    const topAo = ctx.createLinearGradient(c.x, c.y, c.x, c.y + 18);
    topAo.addColorStop(0, 'rgba(0,0,0,0.45)');
    topAo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topAo;
    ctx.fillRect(c.x, c.y, c.w, 18);
    ctx.restore();
  }

  // 3. Rooms: Unique Themed Flooring + Ambient Occlusion + Room Labels + Static 2.5D Props!
  for (const r of ROOMS) {
    const { x, y, w, h } = r.rect;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.clip();

    // Base room deck color
    ctx.fillStyle = r.floorColor;
    ctx.fillRect(x, y, w, h);

    // Room-specific floor texture patterns
    if (r.id === 'cafeteria') {
      // Bright slate-blue octagonal/plated cafe tiles
      ctx.fillStyle = '#222d3c';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
      ctx.lineWidth = 1.2;
      for (let gx = x; gx < x + w; gx += 44) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy < y + h; gy += 44) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      // Subtle floor center medallion around emergency table
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 108, 0, Math.PI * 2);
      ctx.stroke();
    } else if (r.id === 'medbay') {
      // Sterile clinical white-teal ceramic tile floor
      ctx.fillStyle = '#183236';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.12)';
      ctx.lineWidth = 1;
      for (let gx = x; gx < x + w; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy < y + h; gy += 32) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
      // Clean hospital cross floor emblem
      ctx.fillStyle = 'rgba(45, 212, 191, 0.08)';
      ctx.fillRect(x + 125, y + 125, 30, 86);
      ctx.fillRect(x + 97, y + 153, 86, 30);
    } else if (r.id === 'reactor') {
      // Heavy industrial diamond grating + yellow/black hazard border
      ctx.fillStyle = '#131d29';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
      ctx.lineWidth = 1;
      for (let d = -h; d < w + h; d += 26) {
        ctx.beginPath();
        ctx.moveTo(x + d, y);
        ctx.lineTo(x + d + h, y + h);
        ctx.stroke();
      }
      // Hazard stripe collar around reactor bay
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.lineWidth = 5;
      ctx.setLineDash([12, 10]);
      ctx.strokeRect(x + 18, y + 122, 118, 176);
      ctx.setLineDash([]);
    } else if (r.id === 'electrical') {
      // Dark copper/steel floor + colorful insulated floor cables
      ctx.fillStyle = '#1b1a16';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.07)';
      for (let gx = x; gx < x + w; gx += 36) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      // Bundled power cables running across floor
      const cableCols = ['#ef4444', '#3b82f6', '#facc15', '#22c55e'];
      cableCols.forEach((cc, ci) => {
        ctx.strokeStyle = cc;
        ctx.globalAlpha = 0.38;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(x + 20, y + 66 + ci * 5);
        ctx.lineTo(x + 155, y + 66 + ci * 5);
        ctx.lineTo(x + 185, y + 115 + ci * 5);
        ctx.lineTo(x + w - 24, y + 115 + ci * 5);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    } else if (r.id === 'storage') {
      // Warm brushed concrete industrial storage bay + yellow loading zone box
      ctx.fillStyle = '#241e1b';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.1)';
      for (let gx = x; gx < x + w; gx += 52) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.25)';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 10]);
      ctx.strokeRect(x + 28, y + 36, 150, 145);
      ctx.setLineDash([]);
    } else if (r.id === 'navigation') {
      // Sleek deep-blue bridge deck with holographic range arcs
      ctx.fillStyle = '#121f32';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.12)';
      ctx.lineWidth = 1.5;
      for (const rad of [75, 140, 205]) {
        ctx.beginPath();
        ctx.arc(x + w, y + h / 2, rad, Math.PI * 0.55, Math.PI * 1.45);
        ctx.stroke();
      }
    } else {
      // Standard brushed spaceship deck tiles
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.075)';
      ctx.lineWidth = 1;
      for (let gx = x; gx < x + w; gx += 42) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy < y + h; gy += 42) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
    }

    // Top 2.5D interior wall face (gives strong room depth!)
    ctx.fillStyle = '#2d3c50';
    ctx.fillRect(x, y, w, 16);
    ctx.fillStyle = '#1f2b3a';
    ctx.fillRect(x, y + 13, w, 5);
    // Wall panel rivets / seams along top interior wall
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.6)';
    ctx.lineWidth = 1.5;
    for (let rx = x + 36; rx < x + w - 20; rx += 56) {
      ctx.beginPath();
      ctx.moveTo(rx, y);
      ctx.lineTo(rx, y + 18);
      ctx.stroke();
    }

    // Soft interior ambient occlusion shadow under top wall & around edges
    const aoTop = ctx.createLinearGradient(x, y + 18, x, y + 42);
    aoTop.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
    aoTop.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aoTop;
    ctx.fillRect(x, y + 18, w, 24);

    const aoBot = ctx.createLinearGradient(x, y + h - 22, x, y + h);
    aoBot.addColorStop(0, 'rgba(0, 0, 0, 0)');
    aoBot.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
    ctx.fillStyle = aoBot;
    ctx.fillRect(x, y + h - 22, w, 22);

    // Subtle crisp room watermark label
    ctx.fillStyle = 'rgba(226, 232, 240, 0.16)';
    ctx.font = '800 18px "Space Grotesk", Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(r.name.toUpperCase(), x + w / 2, y + 40);

    ctx.restore();
  }

  // 4. Static 2.5D Room Furniture & Architecture (zero runtime FPS cost!)
  // --- CAFETERIA: 2.5D Central Emergency Meeting Table + 4 Dining Tables ---
  ctx.save();
  // Dining tables in 4 corners (safely outside spawn ring)
  for (const [tx, ty] of [
    [1155, 210],
    [1505, 210],
    [1155, 485],
    [1495, 485],
  ]) {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(tx + 3, ty + 8, 30, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    // Side stools
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 1.6;
    for (const [sx, sy] of [
      [-34, 0],
      [34, 0],
    ]) {
      ctx.beginPath();
      ctx.arc(tx + sx, ty + sy, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(tx, ty + 4, 28, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.ellipse(tx, ty, 28, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Central Cafeteria 2.5D Meeting Table
  ctx.fillStyle = 'rgba(0,0,0,0.52)';
  ctx.beginPath();
  ctx.ellipse(CAFETERIA_TABLE.x + 2, CAFETERIA_TABLE.y + 12, 58, 52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#090d14';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y + 6, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 38, 0, Math.PI * 2);
  ctx.fill();
  // Emergency glass housing frame
  ctx.fillStyle = '#eab308';
  ctx.strokeStyle = '#090d14';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(CAFETERIA_TABLE.x - 18, CAFETERIA_TABLE.y - 18, 36, 36, 6);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // --- REACTOR: Coolant Pipes & Chamber Base ---
  ctx.save();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(152, 540);
  ctx.lineTo(152, 860);
  ctx.moveTo(118, 610);
  ctx.lineTo(205, 610);
  ctx.moveTo(118, 790);
  ctx.lineTo(205, 790);
  ctx.stroke();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Reactor pillar housing base
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#090d14';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(118, 655, 68, 90, 12);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // --- UPPER & LOWER ENGINES: Heavy Twin Turbine Housings ---
  for (const ey of [180, 1060]) {
    draw25DCrate(ctx, 360, ey, 95, 62, '#334155', '#1e293b', '#f59e0b');
    draw25DCrate(ctx, 485, ey + 115, 72, 46, '#475569', '#1e293b', '#94a3b8');
  }

  // --- MEDBAY: Sterile Glass Tubes, MedBed & Scanner Pad ---
  ctx.save();
  // Glass specimen tubes along top wall
  for (let i = 0; i < 4; i++) {
    const tx = 795 + i * 32;
    ctx.fillStyle = '#0f2933';
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(tx, 175, 20, 44, 8);
    ctx.fill();
    ctx.stroke();
  }
  // MedBay clinical bed
  draw25DCrate(ctx, 780, 315, 66, 36, '#cbd5e1', '#64748b', '#94a3b8');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(786, 321, 14, 16);
  // MedBay circular scanner platform base
  ctx.fillStyle = '#0f2b2e';
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(955, 385, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(955, 385, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // --- ELECTRICAL: Transformer Bank & Conduit Boxes ---
  draw25DCrate(ctx, 785, 965, 52, 44, '#334155', '#1e293b', '#facc15');
  draw25DCrate(ctx, 785, 1140, 56, 48, '#3f3f46', '#18181b', '#fb923c');

  // --- SECURITY: 4-Monitor Wall Console Desk ---
  draw25DCrate(ctx, SECURITY_CONSOLE.x - 52, SECURITY_CONSOLE.y - 24, 104, 42, '#1e293b', '#0f172a', '#38bdf8');

  // --- ADMIN: Central 2.5D Holo-Table + Card Terminal ---
  draw25DCrate(ctx, ADMIN_CONSOLE.x - 58, ADMIN_CONSOLE.y - 26, 116, 54, '#133329', '#091f18', '#34d399');

  // --- WEAPONS & O2: Gunner Turret Chair + Oxygen Greenhouse ---
  draw25DCrate(ctx, 1920, 180, 62, 48, '#1e293b', '#0f172a', '#4ade80');
  draw25DCrate(ctx, 1730, 355, 84, 58, '#143326', '#0a1f16', '#34d399');

  // --- STORAGE: Stacked 2.5D Cargo Crates & Fuel Cans ---
  draw25DCrate(ctx, 1152, 895, 58, 48, '#78350f', '#451a03', '#fb923c');
  draw25DCrate(ctx, 1164, 965, 48, 44, '#475569', '#1e293b', '#94a3b8');
  draw25DCrate(ctx, 1418, 905, 62, 52, '#854d0e', '#422006', '#facc15');
  draw25DCrate(ctx, 1158, 1165, 64, 48, '#334155', '#0f172a', '#64748b');

  // --- NAVIGATION / BRIDGE: Command Desk & Star-Chart Console ---
  draw25DCrate(ctx, 2225, 635, 64, 128, '#1e3a5f', '#0f1f36', '#60a5fa');

  // 5. Static Task Station Terminals (crisp hardware housings!)
  for (const st of TASK_STATIONS) {
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = st.visual ? '#34d399' : '#64748b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-14, -10, 28, 20, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = st.visual ? '#10b981' : '#38bdf8';
    ctx.fillRect(-9, -6, 18, 7);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-9, 3, 12, 3);
    ctx.restore();
  }

  // 6. 2.5D Interior Partition Walls (Beveled top cap + subtle drop shadow!)
  ctx.save();
  ctx.lineCap = 'square';
  // Wall shadow
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.lineWidth = 11;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1 + 3);
    ctx.lineTo(w.x2, w.y2 + 3);
    ctx.stroke();
  }
  // Dark outer metallic border
  ctx.strokeStyle = '#090d14';
  ctx.lineWidth = 9.5;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
  }
  // Brushed steel upper wall cap
  ctx.strokeStyle = '#475d78';
  ctx.lineWidth = 5.5;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
  }
  // Inner crisp highlight line
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.25)';
  ctx.lineWidth = 1.5;
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1 - 1);
    ctx.lineTo(w.x2, w.y2 - 1);
    ctx.stroke();
  }
  ctx.restore();

  // 7. Cut Out Exterior Glass Space Windows (punch transparent glass so live nebula & stars shine through!)
  for (const win of SPACE_WINDOWS) {
    ctx.save();
    // Punch clear opening in hull
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.roundRect(win.x, win.y, win.w, win.h, 4);
    ctx.fill();
    ctx.restore();

    // Tinted starship glass sheen + metallic window frame
    ctx.save();
    ctx.fillStyle = 'rgba(125, 211, 252, 0.16)';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(win.x, win.y, win.w, win.h, 4);
    ctx.fill();
    ctx.stroke();

    // Specular glass reflection streak
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (win.vertical) {
      ctx.moveTo(win.x + 4, win.y + 12);
      ctx.lineTo(win.x + win.w - 4, win.y + 38);
      ctx.moveTo(win.x + 4, win.y + win.h * 0.55);
      ctx.lineTo(win.x + win.w - 4, win.y + win.h * 0.55 + 26);
    } else {
      ctx.moveTo(win.x + 14, win.y + 3);
      ctx.lineTo(win.x + 44, win.y + win.h - 3);
    }
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * LAYER 2 (DYNAMIC FRUSTUM-CULLED SHIP ANIMATIONS):
 * Draws ONLY the animated ship machinery, sabotage consoles, vents, cameras, and hydraulic doors
 * that fall inside the active camera viewport rectangle!
 */
export function drawDynamicShipDetails(
  ctx: CanvasRenderingContext2D,
  view: PublicAmongView,
  bounds: ViewportBounds,
): void {
  const t = view.simTime;
  const commsOut = view.commsSabotaged;

  // 1. Cafeteria Emergency Button Red Glow
  if (inBounds(bounds, CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 70)) {
    const pulse = 0.72 + 0.28 * Math.sin(t * 3.5);
    ctx.save();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(248, 113, 113, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(CAFETERIA_TABLE.x - 2, CAFETERIA_TABLE.y - 2, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Pulsing Reactor Core (bright cyan normal -> urgent pulsing crimson in Reactor sabotage!)
  if (inBounds(bounds, 152, 700, 120)) {
    const isReactorCrisis = view.sabotage?.kind === 'reactor';
    const pulse = 0.65 + 0.35 * Math.sin(t * (isReactorCrisis ? 11 : 4.2));
    ctx.save();
    const glow = ctx.createRadialGradient(152, 700, 8, 152, 700, 82);
    glow.addColorStop(
      0,
      isReactorCrisis
        ? `rgba(244, 63, 94, ${(0.55 * pulse).toFixed(2)})`
        : `rgba(56, 189, 248, ${(0.42 * pulse).toFixed(2)})`,
    );
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(152, 700, 82, 0, Math.PI * 2);
    ctx.fill();

    // Glowing plasma core rods
    ctx.fillStyle = isReactorCrisis ? '#fb7185' : '#38bdf8';
    ctx.beginPath();
    ctx.roundRect(130, 667, 44, 66, 9);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.55 * pulse;
    ctx.beginPath();
    ctx.roundRect(142, 675, 20, 50, 6);
    ctx.fill();
    ctx.restore();
  }

  // 3. Upper & Lower Engine Plasma Thruster Flames!
  for (const ey of [211, 1091]) {
    if (!inBounds(bounds, 355, ey, 110)) continue;
    const flick = 24 + Math.sin(t * 24 + ey) * 7;
    ctx.save();
    const flame = ctx.createLinearGradient(360, ey, 360 - flick, ey);
    flame.addColorStop(0, 'rgba(56, 189, 248, 0.92)');
    flame.addColorStop(0.5, 'rgba(245, 158, 11, 0.6)');
    flame.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(360, ey - 16);
    ctx.lineTo(360 - flick, ey);
    ctx.lineTo(360, ey + 16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 4. MedBay Animated EKG & Specimen Bubbles
  if (inBounds(bounds, 880, 260, 160)) {
    ctx.save();
    // Rising bubbles in specimen tubes
    ctx.fillStyle = 'rgba(94, 234, 212, 0.65)';
    for (let i = 0; i < 4; i++) {
      const tx = 805 + i * 32;
      const by = 212 - ((t * 16 + i * 11) % 32);
      ctx.beginPath();
      ctx.arc(tx, by, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Live scanner pad subtle ring
    const sp = 0.5 + 0.5 * Math.sin(t * 4);
    ctx.strokeStyle = `rgba(45, 212, 191, ${(0.35 + sp * 0.35).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(955, 385, 14 + sp * 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Security 4-Screen Live Console Wall (static noise if Comms out!)
  if (inBounds(bounds, SECURITY_CONSOLE.x, SECURITY_CONSOLE.y, 90)) {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const mx = SECURITY_CONSOLE.x - 44 + i * 23;
      const my = SECURITY_CONSOLE.y - 16;
      ctx.fillStyle = commsOut
        ? Math.floor(t * 18 + i) % 2 === 0
          ? '#475569'
          : '#0f172a'
        : view.camerasActiveCount > 0
          ? '#0284c7'
          : '#0c4a6e';
      ctx.fillRect(mx, my, 19, 13);
    }
    ctx.restore();
  }

  // 6. Admin Holographic Ship Table Screen (static noise if Comms out!)
  if (inBounds(bounds, ADMIN_CONSOLE.x, ADMIN_CONSOLE.y, 100)) {
    ctx.save();
    ctx.fillStyle = commsOut ? '#3f1d28' : '#064e3b';
    ctx.fillRect(ADMIN_CONSOLE.x - 46, ADMIN_CONSOLE.y - 17, 92, 30);
    if (commsOut) {
      ctx.fillStyle = '#fb7185';
      ctx.font = '900 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('NO SIGNAL', ADMIN_CONSOLE.x, ADMIN_CONSOLE.y + 2);
    } else {
      const scanX = ADMIN_CONSOLE.x - 44 + ((t * 36) % 88);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(ADMIN_CONSOLE.x - 36, ADMIN_CONSOLE.y - 10, 72, 16);
      ctx.fillStyle = 'rgba(52, 211, 153, 0.5)';
      ctx.fillRect(scanX, ADMIN_CONSOLE.y - 16, 3, 28);
    }
    ctx.restore();
  }

  // 7. Weapons Rotating Radar Sweep
  if (inBounds(bounds, 1950, 205, 100)) {
    ctx.save();
    ctx.translate(1951, 202);
    ctx.fillStyle = '#052e16';
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1.8;
    const ang = t * 2.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(ang) * 14, Math.sin(ang) * 14);
    ctx.stroke();
    ctx.restore();
  }

  // 8. Electrical Sparks when Lights are Sabotaged!
  if (view.sabotage?.kind === 'lights' && inBounds(bounds, 890, 985, 120)) {
    if (Math.sin(t * 23) > 0.35) {
      ctx.save();
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(884, 982);
      ctx.lineTo(892 + Math.sin(t * 60) * 6, 972);
      ctx.lineTo(901, 986);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 9. Sabotage Wall Panels (Fuse Box, Reactor Scanners, O2 Keypads, Comms Radio Console)
  for (const sp of SABOTAGE_PANELS) {
    if (!inBounds(bounds, sp.x, sp.y, 50)) continue;
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.fillStyle = '#1f1218';
    ctx.strokeStyle = view.sabotage?.kind === sp.kind ? '#f43f5e' : '#64748b';
    ctx.lineWidth = 2.2;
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
        ctx.fillStyle = on ? '#34d399' : '#ef4444';
        ctx.fillRect(-12 + si * 5.2, -5, 3.5, 10);
      });
    } else if (sp.kind === 'reactor') {
      ctx.fillStyle = view.sabotage?.kind === 'reactor' ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (sp.kind === 'comms') {
      ctx.fillStyle = '#07131e';
      ctx.fillRect(-13, -8, 18, 12);
      ctx.strokeStyle = view.sabotage?.kind === 'comms' ? '#f43f5e' : '#34d399';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-11, -2);
      ctx.lineTo(-7, -5 + Math.sin(t * 14) * 2);
      ctx.lineTo(-3, 1);
      ctx.lineTo(1, -5 - Math.sin(t * 14) * 2);
      ctx.lineTo(4, -2);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(10, 1, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#334155';
      ctx.fillRect(-11, -8, 12, 16);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(3, -7, 9, 10);
    }
    ctx.restore();
  }

  // 10. Animated Hinged Vents (Frustum-Culled)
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
    ctx.fillStyle = '#02060c';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-21, -14, 42, 28, 5);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.translate(-lidOpen * 10, -lidOpen * 16);
    ctx.scale(1, Math.max(0.42, 1 - lidOpen * 0.45));
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-21, -14, 42, 28, 5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    for (let sx = -13; sx <= 13; sx += 6.5) {
      ctx.beginPath();
      ctx.moveTo(sx, -8.5);
      ctx.lineTo(sx, 8.5);
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }

  // 11. Corridor Security Cameras (blink red when watched and Comms online!)
  for (const cam of SECURITY_CAMERAS) {
    if (!inBounds(bounds, cam.x, cam.y - 38, 60)) continue;
    ctx.save();
    ctx.translate(cam.x, cam.y - 38);
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-11, -7.5, 22, 15, 3.5);
    ctx.fill();
    ctx.stroke();
    const blinking =
      !commsOut && view.camerasActiveCount > 0 && Math.floor(t * 3) % 2 === 0;
    ctx.fillStyle = blinking ? '#ef4444' : '#475569';
    ctx.beginPath();
    ctx.arc(6, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (blinking) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
      ctx.beginPath();
      ctx.arc(6, 0, 9.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 12. 2.5D Hydraulic Sliding Blast Doors (Yellow-Black Hazard Stripes + Glowing Red Lock LED!)
  for (const door of view.lockedDoors) {
    if (!inBounds(bounds, door.x + door.w / 2, door.y + door.h / 2, 130)) continue;
    const closeT =
      door.lockedAt !== undefined
        ? Math.min(1, Math.max(0, (t - door.lockedAt) / 0.22))
        : 1;
    const ease = 1 - Math.pow(1 - closeT, 3);
    ctx.save();
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2.6;

    if (door.w >= door.h) {
      const half = (door.w / 2) * ease;
      ctx.fillRect(door.x, door.y, half, door.h);
      ctx.fillRect(door.x + door.w - half, door.y, half, door.h);
      ctx.strokeRect(door.x, door.y, half, door.h);
      ctx.strokeRect(door.x + door.w - half, door.y, half, door.h);
      // Hazard yellow-black warning strip
      ctx.fillStyle = '#facc15';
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
      ctx.fillStyle = '#facc15';
      for (let sy = door.y + 6; sy < door.y + door.h - 8; sy += 16) {
        if (sy < door.y + half || sy > door.y + door.h - half) {
          ctx.fillRect(door.x + 4, sy, door.w - 8, 8);
        }
      }
    }

    // Center red lock indicator LED
    if (ease > 0.85) {
      const cx = door.x + door.w / 2;
      const cy = door.y + door.h / 2;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Soft per-room ceiling light pools (drawn in world space) & crisis red emergency light wave!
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
    const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, rad);
    if (isCritical) {
      // 1.1s cinematic crimson emergency alarm pulse!
      const alarm = 0.5 + 0.5 * Math.sin((view.simTime * Math.PI * 2) / 1.1);
      grad.addColorStop(0, `rgba(239, 68, 68, ${(0.08 + alarm * 0.14).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    } else if (lightsOut) {
      // Faint emergency blue backup glow
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.04)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      const tint =
        r.id === 'cafeteria'
          ? 'rgba(254, 249, 195, 0.08)'
          : r.id === 'medbay'
            ? 'rgba(94, 234, 212, 0.09)'
            : r.id === 'reactor' || r.id === 'navigation'
              ? 'rgba(56, 189, 248, 0.085)'
              : r.id === 'upper_engine' || r.id === 'lower_engine' || r.id === 'storage'
                ? 'rgba(251, 146, 60, 0.07)'
                : 'rgba(226, 232, 240, 0.06)';
      grad.addColorStop(0, tint);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(r.rect.x, r.rect.y, r.rect.w, r.rect.h);
    ctx.restore();
  }
}
