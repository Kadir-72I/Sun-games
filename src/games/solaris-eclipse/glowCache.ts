import { TAU } from '../../engine/math';

const MAX_SPRITE_ENTRIES = 28;
const spriteCache = new Map<string, HTMLCanvasElement>();

interface VignetteCacheEntry {
  w: number;
  h: number;
  canvas: HTMLCanvasElement;
}

const vignetteCache = new Map<'base' | 'lowHp' | 'ult', VignetteCacheEntry>();

function makeOffscreen(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

/**
 * Returns (and caches) a small offscreen canvas sprite keyed by `key`.
 * Replaces hot per-frame `ctx.createRadialGradient` / `createLinearGradient` calls.
 */
export function getCachedSprite(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): HTMLCanvasElement | null {
  const existing = spriteCache.get(key);
  if (existing) return existing;

  const created = makeOffscreen(width, height);
  if (!created) return null;
  const [canvas, ctx] = created;
  if (ctx) draw(ctx, width, height);

  if (spriteCache.size >= MAX_SPRITE_ENTRIES) {
    const oldestKey = spriteCache.keys().next().value;
    if (oldestKey !== undefined) {
      const old = spriteCache.get(oldestKey);
      if (old) {
        old.width = 0;
        old.height = 0;
      }
      spriteCache.delete(oldestKey);
    }
  }

  spriteCache.set(key, canvas);
  return canvas;
}

/**
 * Helper for centered radial-gradient sprites (square `size × size`).
 */
export function getRadialGlowSprite(
  key: string,
  stops: readonly [number, string][],
  size = 128,
  innerFrac = 0.08,
): HTMLCanvasElement | null {
  return getCachedSprite(key, size, size, (ctx, w, h) => {
    const half = w * 0.5;
    const g = ctx.createRadialGradient(half, half, half * innerFrac, half, half, half);
    for (let i = 0; i < stops.length; i++) {
      g.addColorStop(stops[i][0], stops[i][1]);
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(half, half, half, 0, TAU);
    ctx.fill();
  });
}

/**
 * Cached screen-space vignette canvas rebuilt only on resize (capped to 512px max side).
 */
export function getScreenVignetteCanvas(
  kind: 'base' | 'lowHp' | 'ult',
  viewW: number,
  viewH: number,
): HTMLCanvasElement | null {
  const safeW = Math.max(64, Math.round(viewW));
  const safeH = Math.max(64, Math.round(viewH));
  const scale = Math.min(1, 512 / Math.max(safeW, safeH));
  const cw = Math.max(64, Math.round(safeW * scale));
  const ch = Math.max(64, Math.round(safeH * scale));

  const existing = vignetteCache.get(kind);
  if (existing && Math.abs(existing.w - cw) <= 2 && Math.abs(existing.h - ch) <= 2) {
    return existing.canvas;
  }

  if (existing) {
    existing.canvas.width = 0;
    existing.canvas.height = 0;
  }

  const created = makeOffscreen(cw, ch);
  if (!created) return null;
  const [canvas, ctx] = created;
  if (ctx) {
    const cx = cw * 0.5;
    const cy = ch * 0.5;
    const minSide = Math.min(cw, ch);
    const maxSide = Math.max(cw, ch);
    if (kind === 'base') {
      const g = ctx.createRadialGradient(cx, cy, minSide * 0.36, cx, cy, maxSide * 0.74);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(4,3,8,0.52)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cw, ch);
    } else if (kind === 'lowHp') {
      const g = ctx.createRadialGradient(cx, cy, minSide * 0.32, cx, cy, maxSide * 0.72);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(220,38,38,1)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cw, ch);
    } else {
      const g = ctx.createRadialGradient(cx, cy, minSide * 0.26, cx, cy, maxSide * 0.68);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(4,2,12,0.46)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cw, ch);
    }
  }

  vignetteCache.set(kind, { w: cw, h: ch, canvas });
  return canvas;
}

export function getArenaRimSprite(): HTMLCanvasElement | null {
  return getRadialGlowSprite(
    'arena_rim',
    [
      [0, 'rgba(0,0,0,0)'],
      [0.7, 'rgba(4,3,10,0.38)'],
      [1, 'rgba(2,2,6,0.88)'],
    ],
    256,
    0.82,
  );
}

export function getSolarColumnSprite(): HTMLCanvasElement | null {
  return getCachedSprite('solar_column_beam', 128, 16, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(253,224,71,0)');
    g.addColorStop(0.5, 'rgba(254,249,195,0.62)');
    g.addColorStop(1, 'rgba(253,224,71,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function getEclipseMaskSprite(): HTMLCanvasElement | null {
  return getCachedSprite('eclipse_darkness_mask', 256, 256, (ctx, w, h) => {
    const half = w * 0.5;
    const g = ctx.createRadialGradient(half, half, half * 0.2, half, half, half);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.55, 'rgba(10,4,22,0.52)');
    g.addColorStop(1, 'rgba(4,2,10,0.9)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function clearGlowCache(): void {
  for (const canvas of spriteCache.values()) {
    canvas.width = 0;
    canvas.height = 0;
  }
  spriteCache.clear();

  for (const entry of vignetteCache.values()) {
    entry.canvas.width = 0;
    entry.canvas.height = 0;
  }
  vignetteCache.clear();
}
