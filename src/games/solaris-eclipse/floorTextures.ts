import { TAU } from '../../engine/math';
import { clearGlowCache } from './glowCache';
import type { BiomeId } from './types';

export interface BiomeFloorCache {
  tileCanvas: HTMLCanvasElement;
  pattern: CanvasPattern | null;
  mosaicCanvas: HTMLCanvasElement;
}

const cacheMap = new Map<BiomeId, BiomeFloorCache>();

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function drawTempleTile(ctx: CanvasRenderingContext2D, size: number): void {
  const rng = makeRng(1103515);
  // Deep basalt mortar base
  ctx.fillStyle = '#0c0a14';
  ctx.fillRect(0, 0, size, size);

  // Staggered carved basalt ashlar blocks
  const rows = 4;
  const cols = 4;
  const bh = size / rows;
  const bw = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + offset;
      const y = r * bh;
      const shade = rng();
      const l = 13 + Math.floor(shade * 8);
      ctx.fillStyle = `rgb(${l + 4}, ${l + 2}, ${l + 15})`;
      ctx.fillRect(x + 3, y + 3, bw - 6, bh - 6);

      // Top-left stone bevel highlight & bottom-right bevel shadow
      ctx.strokeStyle = 'rgba(255, 240, 200, 0.055)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 3.5, y + bh - 3.5);
      ctx.lineTo(x + 3.5, y + 3.5);
      ctx.lineTo(x + bw - 3.5, y + 3.5);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.moveTo(x + bw - 3.5, y + 3.5);
      ctx.lineTo(x + bw - 3.5, y + bh - 3.5);
      ctx.lineTo(x + 3.5, y + bh - 3.5);
      ctx.stroke();

      // Occasional carved pale antique gold sun rune inlaid on block
      if (rng() < 0.22) {
        const cx = x + bw * 0.5;
        const cy = y + bh * 0.5;
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.14)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, 16, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 10, cy);
        ctx.lineTo(cx + 10, cy);
        ctx.moveTo(cx, cy - 10);
        ctx.lineTo(cx, cy + 10);
        ctx.stroke();
        ctx.restore();
      }

      // Subtle weathered hairline fracture
      if (rng() < 0.32) {
        ctx.strokeStyle = 'rgba(4, 3, 8, 0.55)';
        ctx.lineWidth = 1.1;
        const sx = x + 14 + rng() * (bw - 28);
        const sy = y + 14 + rng() * (bh - 28);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (rng() - 0.5) * 32, sy + (rng() - 0.5) * 24);
        ctx.lineTo(sx + (rng() - 0.5) * 48, sy + (rng() - 0.5) * 34);
        ctx.stroke();
      }
    }
  }

  // Fine mineral grain speckles
  for (let i = 0; i < 420; i++) {
    const gx = rng() * size;
    const gy = rng() * size;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.18)';
    ctx.fillRect(gx, gy, 2, 2);
  }
}

function drawDesertTile(ctx: CanvasRenderingContext2D, size: number): void {
  const rng = makeRng(229183);
  // Warm dark sunset dune sand base
  ctx.fillStyle = '#1b0f0a';
  ctx.fillRect(0, 0, size, size);

  // Seamless wind-rippled sand dune bands
  for (let y = 0; y < size; y += 16) {
    ctx.strokeStyle = y % 32 === 0 ? 'rgba(251, 146, 60, 0.085)' : 'rgba(0, 0, 0, 0.22)';
    ctx.lineWidth = y % 32 === 0 ? 5 : 4;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const wave = Math.sin((x / size) * TAU * 2 + y * 0.04) * 5;
      if (x === 0) ctx.moveTo(x, y + wave);
      else ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }

  // Half-buried cracked sandstone slabs & ancient inscriptions
  for (let i = 0; i < 7; i++) {
    const sx = 40 + rng() * (size - 80);
    const sy = 40 + rng() * (size - 80);
    const sw = 48 + rng() * 52;
    const sh = 38 + rng() * 44;
    const rot = (rng() - 0.5) * 0.45;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(62, 34, 20, 0.55)';
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.16)';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-sw * 0.5, -sh * 0.5, sw, sh);
    ctx.strokeRect(-sw * 0.5, -sh * 0.5, sw, sh);

    // Carved glyph line
    ctx.strokeStyle = 'rgba(253, 186, 116, 0.14)';
    ctx.beginPath();
    ctx.moveTo(-sw * 0.25, 0);
    ctx.lineTo(sw * 0.25, 0);
    ctx.moveTo(0, -sh * 0.2);
    ctx.lineTo(0, sh * 0.2);
    ctx.stroke();
    ctx.restore();
  }

  // Warm sand grit speckles
  for (let i = 0; i < 520; i++) {
    ctx.fillStyle = rng() < 0.45 ? 'rgba(253, 186, 116, 0.055)' : 'rgba(10, 4, 2, 0.2)';
    ctx.fillRect(rng() * size, rng() * size, 2, 1.5);
  }
}

function drawCitadelTile(ctx: CanvasRenderingContext2D, size: number): void {
  const rng = makeRng(349123);
  ctx.fillStyle = '#090614';
  ctx.fillRect(0, 0, size, size);

  // Sharp gothic dark obsidian diamond/square flagstones
  const cell = size / 4;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const x = c * cell;
      const y = r * cell;
      const v = 14 + Math.floor(rng() * 10);
      ctx.fillStyle = `rgb(${v + 4}, ${v}, ${v + 18})`;
      ctx.fillRect(x + 2.5, y + 2.5, cell - 5, cell - 5);

      // Bevel frame
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.09)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x + 6, y + 6, cell - 12, cell - 12);

      // Subtle violet light vein seeping along select mortar lines
      if (rng() < 0.35) {
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.22)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 2);
        ctx.lineTo(x + cell - 2, y + 2);
        ctx.stroke();
      }
      if (rng() < 0.2) {
        // Gothic diamond inlay
        const cx = x + cell * 0.5;
        const cy = y + cell * 0.5;
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.14)';
        ctx.beginPath();
        ctx.moveTo(cx, cy - 18);
        ctx.lineTo(cx + 18, cy);
        ctx.lineTo(cx, cy + 18);
        ctx.lineTo(cx - 18, cy);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }

  // Diagonal hairline eclipse energy veins
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.14)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 5; i++) {
    let vx = rng() * size;
    let vy = rng() * size;
    ctx.beginPath();
    ctx.moveTo(vx, vy);
    for (let s = 0; s < 4; s++) {
      vx += (rng() - 0.5) * 60;
      vy += (rng() - 0.5) * 60;
      ctx.lineTo(vx, vy);
    }
    ctx.stroke();
  }
}

function drawMagmaTile(ctx: CanvasRenderingContext2D, size: number): void {
  const rng = makeRng(498211);
  // Glowing molten magma bed underneath charred basalt plates!
  ctx.fillStyle = '#4a1208';
  ctx.fillRect(0, 0, size, size);

  // Bright molten lava veins under the plates
  const cracks: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const step = size / 4;
  for (let r = 0; r <= 4; r++) {
    for (let c = 0; c <= 4; c++) {
      const px = c * step;
      const py = r * step;
      if (c < 4) cracks.push({ x1: px, y1: py, x2: px + step, y2: py });
      if (r < 4) cracks.push({ x1: px, y1: py, x2: px, y2: py + step });
    }
  }
  ctx.strokeStyle = 'rgba(249, 115, 22, 0.55)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (const cr of cracks) {
    ctx.moveTo(cr.x1, cr.y1);
    ctx.lineTo(cr.x2, cr.y2);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Charred dark volcanic crust plates covering most of the tile, leaving glowing magma seams!
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const x = c * step;
      const y = r * step;
      const pad = 4 + rng() * 3.5;
      ctx.fillStyle = `rgb(${24 + Math.floor(rng() * 10)}, ${11 + Math.floor(rng() * 5)}, ${12 + Math.floor(rng() * 6)})`;
      ctx.beginPath();
      ctx.moveTo(x + pad, y + pad + rng() * 5);
      ctx.lineTo(x + step - pad - rng() * 5, y + pad);
      ctx.lineTo(x + step - pad, y + step - pad - rng() * 5);
      ctx.lineTo(x + pad + rng() * 5, y + step - pad);
      ctx.closePath();
      ctx.fill();

      // Warm rim reflection from lava seams
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  // Ash & ember grain
  for (let i = 0; i < 360; i++) {
    ctx.fillStyle = rng() < 0.12 ? 'rgba(251, 146, 60, 0.26)' : 'rgba(0, 0, 0, 0.24)';
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }
}

function drawVoidTile(ctx: CanvasRenderingContext2D, size: number, endless: boolean): void {
  const rng = makeRng(endless ? 771239 : 612991);
  ctx.fillStyle = endless ? '#070917' : '#050716';
  ctx.fillRect(0, 0, size, size);

  // Soft cosmic nebula clouds
  for (let i = 0; i < 9; i++) {
    const nx = rng() * size;
    const ny = rng() * size;
    const nr = 75 + rng() * 110;
    const g = ctx.createRadialGradient(nx, ny, 8, nx, ny, nr);
    const col =
      i % 3 === 0
        ? 'rgba(56, 189, 248, 0.08)'
        : i % 3 === 1
          ? 'rgba(168, 85, 247, 0.085)'
          : 'rgba(251, 191, 36, 0.05)';
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(nx, ny, nr, 0, TAU);
    ctx.fill();
  }

  // Fractured celestial stone plates floating in the void
  for (let i = 0; i < 6; i++) {
    const px = 44 + rng() * (size - 88);
    const py = 44 + rng() * (size - 88);
    const pr = 28 + rng() * 34;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rng() * TAU);
    ctx.fillStyle = 'rgba(18, 25, 56, 0.55)';
    ctx.strokeStyle = endless ? 'rgba(251, 191, 36, 0.14)' : 'rgba(56, 189, 248, 0.18)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU;
      const rr = pr * (0.82 + rng() * 0.25);
      if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Astral star-chart constellation lines & pinpoint stars
  const stars: { x: number; y: number }[] = [];
  for (let i = 0; i < 24; i++) {
    stars.push({ x: rng() * size, y: rng() * size });
  }
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.11)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < stars.length; i++) {
    for (let j = i + 1; j < stars.length; j++) {
      const d = Math.hypot(stars[i].x - stars[j].x, stars[i].y - stars[j].y);
      if (d < 135) {
        ctx.moveTo(stars[i].x, stars[i].y);
        ctx.lineTo(stars[j].x, stars[j].y);
      }
    }
  }
  ctx.stroke();

  for (const st of stars) {
    ctx.fillStyle = rng() < 0.35 ? 'rgba(253, 224, 71, 0.45)' : 'rgba(186, 230, 253, 0.5)';
    ctx.beginPath();
    ctx.arc(st.x, st.y, 1.2 + rng() * 1.6, 0, TAU);
    ctx.fill();
  }
}

function drawCenterMosaic(ctx: CanvasRenderingContext2D, biomeId: BiomeId, size: number): void {
  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * 0.44;

  const accent =
    biomeId === 'temple'
      ? '#fbbf24'
      : biomeId === 'desert'
        ? '#f97316'
        : biomeId === 'citadel'
          ? '#c084fc'
          : biomeId === 'magma'
            ? '#f43f5e'
            : '#38bdf8';

  ctx.save();
  ctx.translate(cx, cy);

  // Subtle dark carved recessed medallion disc
  const bg = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
  bg.addColorStop(0, 'rgba(6, 5, 12, 0.62)');
  bg.addColorStop(0.75, 'rgba(10, 8, 18, 0.34)');
  bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();

  // Outer engraved rings
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.92, 0, TAU);
  ctx.stroke();

  ctx.lineWidth = 1.5;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  // 12 Carved Solar Eclipse Rays
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34);
    ctx.lineTo(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76);
    ctx.stroke();
  }

  // Carved Eclipse Corona + Dark Moon Core in the dead center
  ctx.globalAlpha = 0.34;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.28, 0, TAU);
  ctx.fill();

  ctx.globalAlpha = 0.78;
  ctx.fillStyle = '#090711';
  ctx.beginPath();
  ctx.arc(r * 0.05, -r * 0.03, r * 0.24, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.38;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.32, 0, TAU);
  ctx.stroke();

  ctx.restore();
}

/**
 * Returns (and caches) the offscreen-rendered seamless biome floor pattern
 * and grand center mosaic canvas. Built once per biome for locked 60 FPS!
 */
export function getBiomeFloorCache(
  targetCtx: CanvasRenderingContext2D,
  biomeId: BiomeId,
): BiomeFloorCache {
  const existing = cacheMap.get(biomeId);
  if (existing) return existing;

  const tileSize = 512;
  const [tileCanvas, tCtx] = createCanvas(tileSize, tileSize);
  if (tCtx) {
    if (biomeId === 'temple') drawTempleTile(tCtx, tileSize);
    else if (biomeId === 'desert') drawDesertTile(tCtx, tileSize);
    else if (biomeId === 'citadel') drawCitadelTile(tCtx, tileSize);
    else if (biomeId === 'magma') drawMagmaTile(tCtx, tileSize);
    else drawVoidTile(tCtx, tileSize, biomeId === 'endless');
  }

  const mosaicSize = 640;
  const [mosaicCanvas, mCtx] = createCanvas(mosaicSize, mosaicSize);
  if (mCtx) {
    drawCenterMosaic(mCtx, biomeId, mosaicSize);
  }

  const pattern = targetCtx.createPattern(tileCanvas, 'repeat');
  const entry: BiomeFloorCache = { tileCanvas, pattern, mosaicCanvas };
  cacheMap.set(biomeId, entry);
  return entry;
}

/**
 * Releases all offscreen biome floor canvases & cached radial/vignette sprites
 * when Solaris Eclipse unmounts so GPU/canvas backing stores do not leak.
 */
export function clearFloorTextureCache(): void {
  for (const entry of cacheMap.values()) {
    entry.tileCanvas.width = 0;
    entry.tileCanvas.height = 0;
    entry.mosaicCanvas.width = 0;
    entry.mosaicCanvas.height = 0;
  }
  cacheMap.clear();
  clearGlowCache();
}
