import { TILE_SIZE } from './maps';
import type { BrawlArenaMap, SafeEntity, TileKind } from './types';

function rRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

const floorCache = new Map<string, HTMLCanvasElement>();

function hash2d(c: number, r: number): number {
  return (((c * 73856093) ^ (r * 19349663)) >>> 0);
}

/**
 * Pre-renders the entire static biome floor & subtle surface artistry ONCE per map onto an offscreen canvas,
 * so live rendering simply blits it in 1 drawImage call at 60 FPS!
 */
export function getBiomeFloorCanvas(map: BrawlArenaMap): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${map.id}_${map.cols}_${map.rows}`;
  const existing = floorCache.get(key);
  if (existing) return existing;

  const ww = map.cols * TILE_SIZE;
  const wh = map.rows * TILE_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = ww;
  canvas.height = wh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (map.id === 'super_stadium') {
    // 1. Savaş Topu: Alternating Emerald Mowed Turf Stripes + Crisp Pitch Markings
    for (let c = 0; c < map.cols; c++) {
      ctx.fillStyle = c % 2 === 0 ? '#4cb944' : '#57c84e';
      ctx.fillRect(c * TILE_SIZE, 0, TILE_SIZE + 1, wh);
    }
    // Subtle grass texture flecks
    for (let r = 1; r < map.rows - 1; r++) {
      for (let c = 1; c < map.cols - 1; c++) {
        const h = hash2d(c, r);
        if (h % 3 === 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          ctx.fillRect(c * TILE_SIZE + (h % 36) + 8, r * TILE_SIZE + ((h >> 4) % 36) + 8, 8, 3);
        }
      }
    }
    // Crisp White Stadium Pitch Lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.lineWidth = 4.5;
    ctx.strokeRect(TILE_SIZE, TILE_SIZE, ww - TILE_SIZE * 2, wh - TILE_SIZE * 2);
    ctx.beginPath();
    ctx.moveTo(ww * 0.5, TILE_SIZE);
    ctx.lineTo(ww * 0.5, wh - TILE_SIZE);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ww * 0.5, wh * 0.5, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.arc(ww * 0.5, wh * 0.5, 7, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes
    ctx.strokeRect(TILE_SIZE, wh * 0.5 - 168, 165, 336);
    ctx.strokeRect(ww - TILE_SIZE - 165, wh * 0.5 - 168, 165, 336);
  } else if (map.id === 'crystal_mine') {
    // 2. Elmas Kapmaca: Dark Slate Mine Stone + Wooden Railroad Tracks + Crystal Flecks
    ctx.fillStyle = '#3b2d52';
    ctx.fillRect(0, 0, ww, wh);
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        const h = hash2d(c, r);
        const shade = (c + r) % 2 === 0 ? '#44345e' : '#3d2f56';
        ctx.fillStyle = shade;
        rRect(ctx, c * TILE_SIZE + 2, r * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4, 6);
        ctx.fill();
        if (h % 6 === 0) {
          ctx.fillStyle = 'rgba(192, 132, 252, 0.14)';
          ctx.beginPath();
          ctx.arc(c * TILE_SIZE + 16 + (h % 24), r * TILE_SIZE + 16 + ((h >> 4) % 24), 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Minecart railroad tracks leading cleanly into the central Gem Shaft
    const railX = ww * 0.5;
    ctx.fillStyle = '#5c3a21';
    for (let y = TILE_SIZE + 8; y < wh - TILE_SIZE - 8; y += 22) {
      if (Math.abs(y - wh * 0.5) < 46) continue;
      rRect(ctx, railX - 24, y, 48, 7, 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(railX - 15, TILE_SIZE);
    ctx.lineTo(railX - 15, wh * 0.5 - 42);
    ctx.moveTo(railX + 15, TILE_SIZE);
    ctx.lineTo(railX + 15, wh * 0.5 - 42);
    ctx.moveTo(railX - 15, wh * 0.5 + 42);
    ctx.lineTo(railX - 15, wh - TILE_SIZE);
    ctx.moveTo(railX + 15, wh * 0.5 + 42);
    ctx.lineTo(railX + 15, wh - TILE_SIZE);
    ctx.stroke();
  } else if (map.id === 'heist_vault') {
    // 3. Soygun: Industrial Bolted Metal Floor Plates + Yellow-Black Vault Hazard Stripes
    ctx.fillStyle = '#2b3446';
    ctx.fillRect(0, 0, ww, wh);
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        ctx.fillStyle = (c + r) % 2 === 0 ? '#364156' : '#303a4e';
        rRect(ctx, c * TILE_SIZE + 2, r * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4, 5);
        ctx.fill();
        // Corner metal rivets
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.beginPath();
        ctx.arc(c * TILE_SIZE + 9, r * TILE_SIZE + 9, 2, 0, Math.PI * 2);
        ctx.arc(c * TILE_SIZE + TILE_SIZE - 9, r * TILE_SIZE + TILE_SIZE - 9, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Hazard stripes framing Blue & Red Safe Vault Bays
    const drawHazardBay = (cx: number, cy: number, accent: string) => {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      rRect(ctx, cx - 64, cy - 64, 128, 128, 14);
      ctx.stroke();
      ctx.beginPath();
      ctx.rect(cx - 60, cy - 60, 120, 120);
      ctx.clip();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.24)';
      ctx.lineWidth = 10;
      for (let d = -120; d <= 240; d += 26) {
        ctx.beginPath();
        ctx.moveTo(cx - 64 + d, cy - 64);
        ctx.lineTo(cx - 128 + d, cy + 64);
        ctx.stroke();
      }
      ctx.restore();
    };
    if (map.safeBlue) drawHazardBay(map.safeBlue.x, map.safeBlue.y, 'rgba(56, 189, 248, 0.65)');
    if (map.safeRed) drawHazardBay(map.safeRed.x, map.safeRed.y, 'rgba(244, 63, 94, 0.65)');
  } else if (map.id === 'knockout_ruins') {
    // 4. Nakavt: Ancient Sun Temple Sandstone Plaques + Golden Mosaic Strips + Carved Runes
    ctx.fillStyle = '#c99f65';
    ctx.fillRect(0, 0, ww, wh);
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        const h = hash2d(c, r);
        ctx.fillStyle = (c + r) % 2 === 0 ? '#dfb87d' : '#d4aa6e';
        rRect(ctx, c * TILE_SIZE + 2, r * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4, 5);
        ctx.fill();
        if (h % 9 === 0) {
          ctx.strokeStyle = 'rgba(120, 53, 15, 0.22)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(c * TILE_SIZE + TILE_SIZE * 0.5, r * TILE_SIZE + TILE_SIZE * 0.5, 11, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
    // Central Temple Sun Mosaic Medallion
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(ww * 0.5, wh * 0.5, 86, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.42)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(ww * 0.5, wh * 0.5, 62, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // 5. Hesaplaşma (wild_canyon): Warm Sun-Baked Canyon Sand, Cracked Plaques & Pebbles
    ctx.fillStyle = '#d9a45b';
    ctx.fillRect(0, 0, ww, wh);
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        const h = hash2d(c, r);
        ctx.fillStyle = (c + r) % 2 === 0 ? '#e3b26b' : '#dca860';
        ctx.fillRect(c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
        if (h % 5 === 0) {
          ctx.fillStyle = 'rgba(146, 64, 14, 0.14)';
          ctx.beginPath();
          ctx.ellipse(
            c * TILE_SIZE + 14 + (h % 28),
            r * TILE_SIZE + 14 + ((h >> 4) % 28),
            6 + (h % 4),
            3.5,
            0.3,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        } else if (h % 11 === 0) {
          const px = c * TILE_SIZE + 22;
          const py = r * TILE_SIZE + 28;
          ctx.strokeStyle = 'rgba(120, 53, 15, 0.22)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px - 10, py - 4);
          ctx.lineTo(px, py);
          ctx.lineTo(px + 10, py - 2);
          ctx.moveTo(px, py);
          ctx.lineTo(px + 5, py + 8);
          ctx.stroke();
        }
      }
    }
    // Subtle center desert arena ring
    ctx.strokeStyle = 'rgba(146, 64, 14, 0.2)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ww * 0.5, wh * 0.5, 165, 0, Math.PI * 2);
    ctx.stroke();
  }

  floorCache.set(key, canvas);
  return canvas;
}

/**
 * Draws persistent broken wall rubble marks on the floor wherever a wall was shattered.
 */
export function drawBrokenTileRubble(
  ctx: CanvasRenderingContext2D,
  brokenIndices: Iterable<number>,
  cols: number,
  minC: number,
  maxC: number,
  minR: number,
  maxR: number,
): void {
  ctx.save();
  for (const idx of brokenIndices) {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    if (c < minC || c > maxC || r < minR || r > maxR) continue;
    const cx = (c + 0.5) * TILE_SIZE;
    const cy = (r + 0.5) * TILE_SIZE;
    const h = hash2d(c, r);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 22, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Small scattered stone shards
    ctx.fillStyle = 'rgba(100, 116, 139, 0.5)';
    for (let i = 0; i < 4; i++) {
      const a = ((h + i * 97) % 360) * (Math.PI / 180);
      const d = 8 + ((h >> (i * 2)) % 12);
      ctx.fillRect(cx + Math.cos(a) * d - 3, cy + Math.sin(a) * d - 2, 6, 4);
    }
  }
  ctx.restore();
}

/**
 * 4-Way Bitmask Auto-Tiled 2.5D Walls & Steel Blocks:
 * Removes internal grid seams between adjacent walls, renders crisp connected outer edges,
 * textured top caps, 20px extruded vertical front faces (only on exposed southern edges),
 * and soft directional drop shadows!
 */
export function drawAutoTiledWalls(
  ctx: CanvasRenderingContext2D,
  map: BrawlArenaMap,
  getTile: (c: number, r: number) => TileKind,
  minC: number,
  maxC: number,
  minR: number,
  maxR: number,
): void {
  const extrudeH = 20;

  const isSameWall = (c: number, r: number, kind: TileKind) => getTile(c, r) === kind;

  const wallPalette = (kind: TileKind) => {
    if (kind === 'steel') {
      return {
        topA: '#7d8fa8',
        topB: '#596b84',
        front: '#2c394f',
        detail: '#cbd5e1',
        edge: '#1e293b',
      };
    }
    if (map.id === 'crystal_mine') {
      return {
        topA: '#948fb0',
        topB: '#736d91',
        front: '#494464',
        detail: '#d8b4fe',
        edge: '#2d2942',
      };
    }
    if (map.id === 'super_stadium') {
      return {
        topA: '#f59e0b',
        topB: '#d97706',
        front: '#85350c',
        detail: '#fde68a',
        edge: '#451a03',
      };
    }
    if (map.id === 'heist_vault') {
      return {
        topA: '#64748b',
        topB: '#475569',
        front: '#1e293b',
        detail: '#facc15',
        edge: '#182030',
      };
    }
    if (map.id === 'knockout_ruins') {
      return {
        topA: '#d99b52',
        topB: '#b47431',
        front: '#6c3f17',
        detail: '#fef08a',
        edge: '#45230b',
      };
    }
    return {
      topA: '#e08e36',
      topB: '#b8621c',
      front: '#743610',
      detail: '#fde68a',
      edge: '#451e09',
    };
  };

  // Pass 1: Soft directional ground shadows (bottom-right)
  ctx.fillStyle = 'rgba(12, 18, 34, 0.26)';
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const k = getTile(c, r);
      if (k !== 'wall' && k !== 'steel') continue;
      const tx = c * TILE_SIZE;
      const ty = r * TILE_SIZE;
      const hasE = isSameWall(c + 1, r, k);
      const hasS = isSameWall(c, r + 1, k);
      if (!hasS) ctx.fillRect(tx + 4, ty + TILE_SIZE, TILE_SIZE + (hasE ? 0 : 4), 9);
      if (!hasE) ctx.fillRect(tx + TILE_SIZE, ty + 4, 7, TILE_SIZE - 4);
    }
  }

  // Pass 2: 20px Vertical Front Wall Faces (ONLY on southern exposed edges!)
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const k = getTile(c, r);
      if (k !== 'wall' && k !== 'steel') continue;
      const hasS = isSameWall(c, r + 1, k);
      if (hasS) continue;
      const tx = c * TILE_SIZE;
      const ty = r * TILE_SIZE;
      const pal = wallPalette(k);
      const hasW = isSameWall(c - 1, r, k);
      const hasE = isSameWall(c + 1, r, k);

      ctx.fillStyle = pal.front;
      ctx.fillRect(tx, ty + TILE_SIZE - extrudeH, TILE_SIZE + 0.6, extrudeH + 1);

      // Stone brick seams or steel rivets on vertical face
      if (k === 'steel') {
        ctx.fillStyle = 'rgba(203, 213, 225, 0.35)';
        ctx.fillRect(tx + 8, ty + TILE_SIZE - extrudeH + 6, TILE_SIZE - 16, 3);
        ctx.fillRect(tx + 12, ty + TILE_SIZE - 7, 5, 4);
        ctx.fillRect(tx + TILE_SIZE - 17, ty + TILE_SIZE - 7, 5, 4);
      } else {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
        ctx.fillRect(tx, ty + TILE_SIZE - extrudeH * 0.5, TILE_SIZE, 1.8);
        ctx.fillRect(tx + TILE_SIZE * 0.5, ty + TILE_SIZE - extrudeH, 1.8, extrudeH * 0.5);
      }

      // Soft shaded outer bottom / side contour (never thick black!)
      ctx.strokeStyle = pal.edge;
      ctx.lineWidth = 1.85;
      ctx.beginPath();
      ctx.moveTo(tx, ty + TILE_SIZE);
      ctx.lineTo(tx + TILE_SIZE, ty + TILE_SIZE);
      if (!hasW) {
        ctx.moveTo(tx, ty + TILE_SIZE - extrudeH);
        ctx.lineTo(tx, ty + TILE_SIZE);
      }
      if (!hasE) {
        ctx.moveTo(tx + TILE_SIZE, ty + TILE_SIZE - extrudeH);
        ctx.lineTo(tx + TILE_SIZE, ty + TILE_SIZE);
      }
      ctx.stroke();
    }
  }

  // Pass 3: Seamless Connected Beveled Top Caps (zero internal black borders!)
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const k = getTile(c, r);
      if (k !== 'wall' && k !== 'steel') continue;
      const tx = c * TILE_SIZE;
      const ty = r * TILE_SIZE - extrudeH;
      const pal = wallPalette(k);
      const hasN = isSameWall(c, r - 1, k);
      const hasS = isSameWall(c, r + 1, k);
      const hasW = isSameWall(c - 1, r, k);
      const hasE = isSameWall(c + 1, r, k);

      const topGrad = ctx.createLinearGradient(tx, ty, tx, ty + TILE_SIZE);
      topGrad.addColorStop(0, pal.topA);
      topGrad.addColorStop(1, pal.topB);
      ctx.fillStyle = topGrad;
      ctx.fillRect(tx - 0.4, ty - 0.4, TILE_SIZE + 0.8, TILE_SIZE + 0.8);

      // Sunlit top bevel highlight on northern exposed edge
      if (!hasN) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
        ctx.fillRect(tx + (hasW ? 0 : 2), ty + 2, TILE_SIZE - (hasW ? 0 : 2) - (hasE ? 0 : 2), 5);
      }

      // Subtle material texture inside top cap
      if (k === 'steel') {
        ctx.fillStyle = pal.detail;
        for (const [rx, ry] of [
          [10, 10],
          [TILE_SIZE - 10, 10],
          [10, TILE_SIZE - 10],
          [TILE_SIZE - 10, TILE_SIZE - 10],
        ]) {
          ctx.beginPath();
          ctx.arc(tx + rx, ty + ry, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (map.id === 'crystal_mine' && hash2d(c, r) % 4 === 0) {
        ctx.fillStyle = 'rgba(216, 180, 254, 0.35)';
        ctx.beginPath();
        ctx.moveTo(tx + 24, ty + 14);
        ctx.lineTo(tx + 34, ty + 24);
        ctx.lineTo(tx + 26, ty + 34);
        ctx.lineTo(tx + 18, ty + 24);
        ctx.closePath();
        ctx.fill();
      } else if (map.id === 'heist_vault' && !hasS) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
        ctx.fillRect(tx + 6, ty + TILE_SIZE - 8, TILE_SIZE - 12, 4);
      }

      // Soft shaded outer perimeter contour ONLY on exposed edges
      ctx.strokeStyle = pal.edge;
      ctx.lineWidth = 1.85;
      ctx.beginPath();
      if (!hasN) {
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + TILE_SIZE, ty);
      }
      if (!hasS) {
        ctx.moveTo(tx, ty + TILE_SIZE);
        ctx.lineTo(tx + TILE_SIZE, ty + TILE_SIZE);
      }
      if (!hasW) {
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx, ty + TILE_SIZE);
      }
      if (!hasE) {
        ctx.moveTo(tx + TILE_SIZE, ty);
        ctx.lineTo(tx + TILE_SIZE, ty + TILE_SIZE);
      }
      ctx.stroke();
    }
  }
}

/**
 * Natural Shoreline Shimmering Water — zero black outlines, warm sandy/rocky edge bank,
 * smooth depth gradient, and gently drifting white-turquoise caustic surface ripples!
 */
export function drawAnimatedWater(
  ctx: CanvasRenderingContext2D,
  getTile: (c: number, r: number) => TileKind,
  minC: number,
  maxC: number,
  minR: number,
  maxR: number,
  timeSec: number,
): void {
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (getTile(c, r) !== 'water') continue;
      const tx = c * TILE_SIZE;
      const ty = r * TILE_SIZE;
      const hasN = getTile(c, r - 1) === 'water';
      const hasS = getTile(c, r + 1) === 'water';
      const hasW = getTile(c - 1, r) === 'water';
      const hasE = getTile(c + 1, r) === 'water';

      // Soft sandy/rocky shoreline recess bevel (replaces harsh dark edges)
      const insetN = hasN ? 0 : 4;
      const insetS = hasS ? 0 : 4;
      const insetW = hasW ? 0 : 4;
      const insetE = hasE ? 0 : 4;
      if (!hasN || !hasS || !hasW || !hasE) {
        ctx.fillStyle = 'rgba(180, 152, 112, 0.55)';
        rRect(ctx, tx - 0.5, ty - 0.5, TILE_SIZE + 1, TILE_SIZE + 1, 8);
        ctx.fill();
      }

      // Rich turquoise-to-deep-cerulean depth gradient
      const wg = ctx.createLinearGradient(tx, ty, tx, ty + TILE_SIZE);
      wg.addColorStop(0, '#0ea5e9');
      wg.addColorStop(0.5, '#0284c7');
      wg.addColorStop(1, '#0369a1');
      ctx.fillStyle = wg;
      rRect(
        ctx,
        tx + insetW - 0.5,
        ty + insetN - 0.5,
        TILE_SIZE - insetW - insetE + 1,
        TILE_SIZE - insetN - insetS + 1,
        hasN || hasS || hasW || hasE ? 4 : 9,
      );
      ctx.fill();

      // Gentle translucent turquoise shoreline lap foam
      const lap = Math.sin(timeSec * 2.4 + c * 0.9 + r * 0.7) * 1.4;
      ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
      if (!hasN) {
        rRect(ctx, tx + insetW + 2, ty + insetN + 1.5 + lap * 0.4, TILE_SIZE - insetW - insetE - 4, 3.2, 2);
        ctx.fill();
      }
      if (!hasS) {
        rRect(ctx, tx + insetW + 2, ty + TILE_SIZE - insetS - 4.5 - lap * 0.4, TILE_SIZE - insetW - insetE - 4, 2.8, 2);
        ctx.fill();
      }
      if (!hasW) {
        rRect(ctx, tx + insetW + 1.5, ty + insetN + 2, 3, TILE_SIZE - insetN - insetS - 4, 2);
        ctx.fill();
      }
      if (!hasE) {
        rRect(ctx, tx + TILE_SIZE - insetE - 4.5, ty + insetN + 2, 3, TILE_SIZE - insetN - insetS - 4, 2);
        ctx.fill();
      }

      // Slow drifting white-turquoise surface reflection highlights
      const drift = Math.sin(timeSec * 1.8 + c * 1.2 + r * 0.85) * 6;
      ctx.fillStyle = 'rgba(224, 242, 254, 0.36)';
      rRect(ctx, tx + 11 + drift, ty + 15, 19, 3, 1.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(165, 243, 252, 0.3)';
      rRect(ctx, tx + 19 - drift, ty + 35, 15, 2.5, 1.25);
      ctx.fill();
    }
  }
}

/**
 * Lush 3-Tone Soft-Merged Swaying Bushes — ZERO black strokes!
 * Soft ground contact shadow + seamlessly merged leaf tufts + sunlit top highlights + gentle sway!
 */
export function drawMergedBushes(
  ctx: CanvasRenderingContext2D,
  map: BrawlArenaMap,
  getTile: (c: number, r: number) => TileKind,
  localX: number | null,
  localY: number | null,
  minC: number,
  maxC: number,
  minR: number,
  maxR: number,
  timeSec: number,
): void {
  const shadowBed = map.id === 'crystal_mine' ? '#14532d' : '#166534';
  const midCol = map.id === 'crystal_mine' ? '#228b46' : '#2ea84f';
  const topCol = map.id === 'crystal_mine' ? '#45c267' : '#55d46e';
  const hiCol = map.id === 'crystal_mine' ? '#86efac' : '#a7f3b5';

  // Pass 1: Soft ground contact shadows under the whole bush cluster
  ctx.save();
  ctx.fillStyle = 'rgba(8, 22, 16, 0.30)';
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (getTile(c, r) !== 'bush') continue;
      const tx = (c + 0.5) * TILE_SIZE;
      const ty = (r + 0.5) * TILE_SIZE;
      const nearLocal =
        localX !== null && localY !== null && Math.hypot(localX - tx, localY - ty) < TILE_SIZE * 2.15;
      ctx.globalAlpha = nearLocal ? 0.16 : 0.34;
      ctx.beginPath();
      ctx.ellipse(tx + 2, ty + 11, 27, 17, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Pass 2: Seamless 3-tone swaying rounded foliage mounds (no harsh black outlines!)
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (getTile(c, r) !== 'bush') continue;
      const tx = (c + 0.5) * TILE_SIZE;
      const ty = (r + 0.5) * TILE_SIZE;
      const nearLocal =
        localX !== null && localY !== null && Math.hypot(localX - tx, localY - ty) < TILE_SIZE * 2.15;
      const sway = Math.sin(timeSec * 2.3 + c * 0.9 + r * 0.7) * 2.4;
      const hasN = getTile(c, r - 1) === 'bush';
      const hasS = getTile(c, r + 1) === 'bush';
      const hasW = getTile(c - 1, r) === 'bush';
      const hasE = getTile(c + 1, r) === 'bush';

      ctx.save();
      ctx.globalAlpha = nearLocal ? 0.4 : 0.96;

      // Deep shaded lower foliage bed (merges seamlessly into adjacent bush tiles)
      ctx.fillStyle = shadowBed;
      ctx.beginPath();
      ctx.arc(tx, ty + 5, 25, 0, Math.PI * 2);
      ctx.arc(tx - 13, ty + 3, 16, 0, Math.PI * 2);
      ctx.arc(tx + 13, ty + 3, 16, 0, Math.PI * 2);
      if (hasE) ctx.arc(tx + 24, ty + 4, 19, 0, Math.PI * 2);
      if (hasS) ctx.arc(tx, ty + 24, 19, 0, Math.PI * 2);
      ctx.fill();

      // Rich emerald mid-canopy rounded tufts
      ctx.fillStyle = midCol;
      ctx.beginPath();
      ctx.arc(tx - 11 + sway * 0.65, ty - 2, 16.5, 0, Math.PI * 2);
      ctx.arc(tx + 11 + sway * 0.65, ty - 2, 16.5, 0, Math.PI * 2);
      ctx.arc(tx + sway * 0.85, ty - 10, 18.5, 0, Math.PI * 2);
      if (hasW) ctx.arc(tx - 24 + sway * 0.5, ty - 4, 15, 0, Math.PI * 2);
      if (hasN) ctx.arc(tx + sway * 0.5, ty - 23, 15, 0, Math.PI * 2);
      ctx.fill();

      // Upper vibrant leaf crown tufts
      ctx.fillStyle = topCol;
      ctx.beginPath();
      ctx.arc(tx - 7 + sway * 0.95, ty - 11, 10.5, 0, Math.PI * 2);
      ctx.arc(tx + 8 + sway * 0.95, ty - 8, 9.5, 0, Math.PI * 2);
      ctx.arc(tx + sway, ty - 16, 8.5, 0, Math.PI * 2);
      ctx.fill();

      // Subtle sunlit leaf blade highlights along top rim
      ctx.fillStyle = hiCol;
      ctx.beginPath();
      ctx.ellipse(tx - 6 + sway * 1.15, ty - 15, 5.2, 2.6, -0.35, 0, Math.PI * 2);
      ctx.ellipse(tx + 7 + sway * 1.15, ty - 12, 4.4, 2.2, 0.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }
}

/**
 * Interactive Special Tiles: Pulsing Gem Mine Shaft, 2.5D Stadium Goal Nets, Directional Jump Pads & Neon Speed Strips!
 */
export function drawSpecialFloorTile(
  ctx: CanvasRenderingContext2D,
  map: BrawlArenaMap,
  tile: TileKind,
  c: number,
  r: number,
  timeSec: number,
  gemSpawnTimer: number,
): void {
  const tx = c * TILE_SIZE;
  const ty = r * TILE_SIZE;
  const cx = tx + TILE_SIZE * 0.5;
  const cy = ty + TILE_SIZE * 0.5;

  if (tile === 'goal_blue' || tile === 'goal_red') {
    const isBlue = tile === 'goal_blue';
    ctx.fillStyle = isBlue ? 'rgba(14, 165, 233, 0.36)' : 'rgba(244, 63, 94, 0.36)';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
    // Waving stadium net mesh
    const netWave = Math.sin(timeSec * 3.5 + r * 0.9) * 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.8;
    for (let g = 0; g <= TILE_SIZE; g += 14) {
      ctx.beginPath();
      ctx.moveTo(tx + g + netWave * 0.4, ty);
      ctx.lineTo(tx + g - netWave * 0.4, ty + TILE_SIZE);
      ctx.moveTo(tx, ty + g);
      ctx.lineTo(tx + TILE_SIZE, ty + g + netWave * 0.3);
      ctx.stroke();
    }
    // 2.5D Goal Post Bar on inner edge
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    const postX = isBlue ? tx + TILE_SIZE - 5 : tx;
    ctx.fillRect(postX, ty, 5, TILE_SIZE);
    ctx.strokeRect(postX, ty, 5, TILE_SIZE);
  } else if (tile === 'gem_mine') {
    const soon = gemSpawnTimer <= 1.6;
    const pulse = soon ? 0.65 + Math.sin(timeSec * 16) * 0.35 : 0.45 + Math.sin(timeSec * 4.2) * 0.22;
    // Deep recessed 2.5D glowing mine shaft
    ctx.fillStyle = '#140729';
    ctx.strokeStyle = '#d8b4fe';
    ctx.lineWidth = 3.5;
    rRect(ctx, tx + 2, ty + 2, TILE_SIZE - 4, TILE_SIZE - 4, 10);
    ctx.fill();
    ctx.stroke();

    const mg = ctx.createRadialGradient(cx, cy, 3, cx, cy, 22);
    mg.addColorStop(0, `rgba(240, 171, 252, ${pulse})`);
    mg.addColorStop(0.6, `rgba(168, 85, 247, ${pulse * 0.65})`);
    mg.addColorStop(1, 'rgba(30, 11, 54, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.fill();
  } else if (tile === 'jump_pad') {
    const jPulse = 0.5 + 0.5 * Math.sin(timeSec * 7);
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    rRect(ctx, tx + 3, ty + 3, TILE_SIZE - 6, TILE_SIZE - 6, 12);
    ctx.fill();
    ctx.stroke();

    // Spring coil inner plate
    ctx.fillStyle = '#facc15';
    rRect(ctx, tx + 9, ty + 9, TILE_SIZE - 18, TILE_SIZE - 18, 9);
    ctx.fill();

    // Directional launch arrow matching simulation directional Jump Pad!
    const ww = map.cols * TILE_SIZE;
    const wh = map.rows * TILE_SIZE;
    const dirX = cx < ww * 0.5 ? 1 : -1;
    const dirY = cy < wh * 0.5 ? 1 : -1;
    const arrowAng =
      map.mode === 'showdown'
        ? Math.atan2(wh * 0.5 - cy, ww * 0.5 - cx)
        : Math.atan2(dirY * 2.2, dirX * 5.2);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(arrowAng);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const shift = jPulse * 5 - 2.5;
    for (const off of [-5, 4]) {
      ctx.beginPath();
      ctx.moveTo(off - 4 + shift, -8);
      ctx.lineTo(off + 4 + shift, 0);
      ctx.lineTo(off - 4 + shift, 8);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = `rgba(56, 189, 248, ${0.4 + jPulse * 0.5})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 21 + jPulse * 4, 0, Math.PI * 2);
    ctx.stroke();
  } else if (tile === 'speed_tile') {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.3)';
    rRect(ctx, tx + 3, ty + 3, TILE_SIZE - 6, TILE_SIZE - 6, 9);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    const scroll = ((timeSec * 48) % 16) - 8;
    ctx.save();
    ctx.beginPath();
    ctx.rect(tx + 5, ty + 5, TILE_SIZE - 10, TILE_SIZE - 10);
    ctx.clip();
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let k = -1; k <= 1; k++) {
      const ox = cx + k * 14 + scroll;
      ctx.beginPath();
      ctx.moveTo(ox - 5, cy - 9);
      ctx.lineTo(ox + 3, cy);
      ctx.lineTo(ox - 5, cy + 9);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Bubbling Rolling Toxic Poison Gas Mist (Showdown & Knockout) instead of a flat green box!
 */
export function drawToxicGasClouds(
  ctx: CanvasRenderingContext2D,
  ww: number,
  wh: number,
  m: number,
  timeSec: number,
): void {
  if (m <= 4) return;
  ctx.save();

  // Outer toxic haze fill
  ctx.fillStyle = 'rgba(21, 128, 61, 0.54)';
  ctx.fillRect(0, 0, ww, m);
  ctx.fillRect(0, wh - m, ww, m);
  ctx.fillRect(0, m, m, wh - m * 2);
  ctx.fillRect(ww - m, m, m, wh - m * 2);

  // Rolling toxic cloud puffs along the 4 inner edges!
  const step = 44;
  const drawEdgePuffs = (x1: number, y1: number, x2: number, y2: number, nx: number, ny: number) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const count = Math.ceil(len / step);
    for (let i = 0; i <= count; i++) {
      const f = i / Math.max(1, count);
      const px = x1 + (x2 - x1) * f;
      const py = y1 + (y2 - y1) * f;
      const wave = Math.sin(timeSec * 3.2 + i * 0.9) * 6;
      const rad = 24 + Math.sin(timeSec * 2.4 + i * 1.4) * 5;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(74, 222, 128, 0.52)' : 'rgba(34, 197, 94, 0.45)';
      ctx.beginPath();
      ctx.arc(px + nx * (10 + wave), py + ny * (10 + wave), rad, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  drawEdgePuffs(m, m, ww - m, m, 0, -1);
  drawEdgePuffs(m, wh - m, ww - m, wh - m, 0, 1);
  drawEdgePuffs(m, m, m, wh - m, -1, 0);
  drawEdgePuffs(ww - m, m, ww - m, wh - m, 1, 0);

  // Crisp glowing inner warning border
  ctx.strokeStyle = '#86efac';
  ctx.lineWidth = 4;
  ctx.strokeRect(m, m, ww - m * 2, wh - m * 2);
  ctx.restore();
}

/**
 * Armored 2.5D Heist Safe with progressive 60% / 25% damage cracks, smoke wisps & sparks!
 */
export function drawArmoredHeistSafe(
  ctx: CanvasRenderingContext2D,
  sf: SafeEntity,
  timeSec: number,
): void {
  if (sf.hp <= 0) return;
  const pct = sf.hp / Math.max(1, sf.maxHp);
  const isBlue = sf.team === 'blue';

  ctx.save();
  ctx.translate(sf.x, sf.y);

  // Team pedestal ring
  ctx.fillStyle = isBlue ? 'rgba(56, 189, 248, 0.24)' : 'rgba(244, 63, 94, 0.24)';
  ctx.beginPath();
  ctx.ellipse(0, 14, 44, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.44)';
  rRect(ctx, -31, -18, 66, 52, 10);
  ctx.fill();

  // Front heavy steel vault body
  ctx.fillStyle = sf.hitFlash > 0 ? '#ffffff' : isBlue ? '#1d4ed8' : '#be123c';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3.8;
  rRect(ctx, -32, -24, 64, 52, 10);
  ctx.fill();
  ctx.stroke();

  // Raised armored golden lid
  const lidGrad = ctx.createLinearGradient(0, -44, 0, 4);
  lidGrad.addColorStop(0, sf.hitFlash > 0 ? '#ffffff' : '#fef08a');
  lidGrad.addColorStop(0.55, sf.hitFlash > 0 ? '#ffffff' : '#eab308');
  lidGrad.addColorStop(1, sf.hitFlash > 0 ? '#ffffff' : '#b45309');
  ctx.fillStyle = lidGrad;
  rRect(ctx, -32, -42, 64, 46, 10);
  ctx.fill();
  ctx.stroke();

  // Vault lock wheel
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(0, -18, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.6;
  for (let sp = 0; sp < 4; sp++) {
    const a = (sp / 4) * Math.PI * 2 + timeSec * 0.4;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(Math.cos(a) * 9, -18 + Math.sin(a) * 9);
    ctx.stroke();
  }

  // Stage 1 Cracks (< 60% HP)
  if (pct < 0.6) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-24, -34);
    ctx.lineTo(-10, -24);
    ctx.lineTo(-18, -12);
    ctx.stroke();
  }
  // Stage 2 Critical Cracks + Smoke + Sparks (< 25% HP)
  if (pct < 0.25) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(22, -36);
    ctx.lineTo(11, -22);
    ctx.lineTo(20, -6);
    ctx.stroke();

    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-22, -6);
    ctx.lineTo(0, -16);
    ctx.lineTo(18, -28);
    ctx.stroke();

    // Animated rising smoke puffs + flickering spark
    for (let sm = 0; sm < 3; sm++) {
      const phase = (timeSec * 1.4 + sm * 0.33) % 1;
      ctx.fillStyle = `rgba(100, 116, 139, ${(1 - phase) * 0.55})`;
      ctx.beginPath();
      ctx.arc(-12 + sm * 12 + Math.sin(timeSec * 4 + sm) * 4, -40 - phase * 26, 6 + phase * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    if (Math.sin(timeSec * 28) > 0.2) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(14, -26, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bold Overhead Safe HP Bar
  const bw = 74;
  ctx.fillStyle = '#0f172a';
  rRect(ctx, -bw * 0.5 - 2, -64, bw + 4, 15, 5);
  ctx.fill();
  ctx.fillStyle = isBlue ? '#38bdf8' : '#f43f5e';
  rRect(ctx, -bw * 0.5, -62, bw * Math.max(0, pct), 11, 3);
  ctx.fill();
  ctx.font = '900 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${Math.ceil(sf.hp).toLocaleString('tr-TR')} (${Math.ceil(pct * 100)}%)`, 0, -53);
  ctx.restore();
}
