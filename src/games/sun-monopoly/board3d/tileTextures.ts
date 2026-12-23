import * as THREE from 'three';
import { COLOR_GROUP_HEX } from '../constants';
import type { BoardId, BoardTile } from '../types';

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2,
): number {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  const clamped = lines.slice(0, maxLines);
  const totalH = clamped.length * lineHeight;
  let drawY = y - totalH / 2 + lineHeight / 2;
  for (const line of clamped) {
    ctx.fillText(line, cx, drawY, maxWidth);
    drawY += lineHeight;
  }
  return drawY;
}

function drawTileIcon(ctx: CanvasRenderingContext2D, kind: BoardTile['kind'], cx: number, cy: number, r: number) {
  ctx.save();
  ctx.translate(cx, cy);
  if (kind === 'station') {
    // Classic golden/slate locomotive emblem
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-r * 0.65, -r * 0.45, r * 1.3, r * 0.78, 12);
    ctx.fill();
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-r * 0.45, -r * 0.25, r * 0.9, r * 0.28);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-r * 0.35, r * 0.42, r * 0.16, 0, Math.PI * 2);
    ctx.arc(r * 0.35, r * 0.42, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'utility') {
    // Lightning / Energy emblem
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.moveTo(r * 0.1, -r * 0.72);
    ctx.lineTo(-r * 0.45, r * 0.08);
    ctx.lineTo(0, r * 0.08);
    ctx.lineTo(-r * 0.12, r * 0.72);
    ctx.lineTo(r * 0.48, -r * 0.1);
    ctx.lineTo(r * 0.02, -r * 0.1);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'chance') {
    // Ornate golden question mark badge
    ctx.fillStyle = '#b45309';
    ctx.font = `900 ${Math.round(r * 1.65)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 4);
  } else if (kind === 'community') {
    // Royal emerald/sapphire treasury crest
    ctx.fillStyle = '#0369a1';
    ctx.beginPath();
    ctx.roundRect(-r * 0.6, -r * 0.42, r * 1.2, r * 0.84, 14);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 8;
    ctx.strokeRect(-r * 0.6, -r * 0.42, r * 1.2, r * 0.84);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'tax') {
    // Diamond/coin tax crest
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.68);
    ctx.lineTo(r * 0.62, 0);
    ctx.lineTo(0, r * 0.68);
    ctx.lineTo(-r * 0.62, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  ctx.restore();
}

export function createTileTexture(
  tile: BoardTile,
  ownerColor: string | null,
  mortgaged: boolean,
): THREE.CanvasTexture {
  const isCorner =
    tile.kind === 'go' ||
    tile.kind === 'jail' ||
    tile.kind === 'free_parking' ||
    tile.kind === 'go_to_jail';

  const w = 512;
  const h = isCorner ? 512 : 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich ivory-parchment luxury card background
  const grad = ctx.createLinearGradient(0, 0, w, h);
  if (mortgaged) {
    grad.addColorStop(0, '#c8c3b8');
    grad.addColorStop(1, '#a9a295');
  } else {
    grad.addColorStop(0, '#fbf8ee');
    grad.addColorStop(1, '#efe7d2');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle parchment border & inner gold filigree frame
  ctx.strokeStyle = '#292118';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  ctx.strokeStyle = 'rgba(180, 134, 42, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  if (isCorner) {
    // Corner tile styling (text positioned cleanly around 3D corner landmarks!)
    const cornerBg =
      tile.kind === 'go'
        ? '#14532d'
        : tile.kind === 'jail'
          ? '#1e293b'
          : tile.kind === 'free_parking'
            ? '#065f46'
            : '#7f1d1d';
    ctx.fillStyle = cornerBg;
    ctx.fillRect(16, 16, w - 32, 96);

    ctx.fillStyle = '#fde68a';
    ctx.font = '900 44px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label =
      tile.kind === 'go'
        ? 'BAŞLANGIÇ'
        : tile.kind === 'jail'
          ? 'HAPİS'
          : tile.kind === 'free_parking'
            ? 'ÜCRETSİZ PARK'
            : 'HAPSE GİR!';
    ctx.fillText(label, w / 2, 64, w - 60);

    // Sub-note at bottom of corner card
    ctx.fillStyle = '#292118';
    ctx.font = '800 32px "Segoe UI", system-ui, sans-serif';
    const sub =
      tile.kind === 'go'
        ? '+₺200 MAAŞ AL  ←'
        : tile.kind === 'jail'
          ? 'SADECE ZİYARET'
          : tile.kind === 'free_parking'
            ? 'KASA ÖDÜLÜ'
            : 'DOĞRUDAN HAPSE!';
    ctx.fillText(sub, w / 2, h - 54, w - 64);
  } else {
    // Property color header band (top = local -Z = inner board edge!)
    const headerH = 172;
    if (tile.group) {
      const hex = COLOR_GROUP_HEX[tile.group];
      ctx.fillStyle = hex;
      ctx.fillRect(12, 12, w - 24, headerH);

      // Glossy top sheen on color bar
      const barSheen = ctx.createLinearGradient(0, 12, 0, 12 + headerH);
      barSheen.addColorStop(0, 'rgba(255,255,255,0.28)');
      barSheen.addColorStop(0.55, 'rgba(255,255,255,0.0)');
      barSheen.addColorStop(1, 'rgba(0,0,0,0.22)');
      ctx.fillStyle = barSheen;
      ctx.fillRect(12, 12, w - 24, headerH);

      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(10, 12 + headerH);
      ctx.lineTo(w - 10, 12 + headerH);
      ctx.stroke();
    }

    // Tile Title
    ctx.fillStyle = '#181410';
    ctx.font = '900 54px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const titleY = tile.group ? 292 : 178;
    drawWrappedText(ctx, tile.name.toUpperCase(), w / 2, titleY, w - 64, 62, 2);

    // Center Emblem for non-property tiles
    if (!tile.group) {
      drawTileIcon(ctx, tile.kind, w / 2, 415, 92);
    } else {
      // Subtle luxury architectural divider rule
      ctx.strokeStyle = 'rgba(146, 108, 36, 0.45)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(96, 448);
      ctx.lineTo(w - 96, 448);
      ctx.stroke();
    }

    // Price or Tax Tag
    if (tile.price) {
      ctx.fillStyle = '#065f46';
      ctx.font = '900 56px ui-monospace, Consolas, monospace';
      ctx.fillText(`₺${tile.price}`, w / 2, h - 118);
    } else if (tile.taxAmount) {
      ctx.fillStyle = '#991b1b';
      ctx.font = '900 54px ui-monospace, Consolas, monospace';
      ctx.fillText(`-₺${tile.taxAmount}`, w / 2, h - 118);
    } else if (tile.kind === 'chance') {
      ctx.fillStyle = '#92400e';
      ctx.font = '800 36px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('KART ÇEK', w / 2, h - 118);
    } else if (tile.kind === 'community') {
      ctx.fillStyle = '#075985';
      ctx.font = '800 36px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('KAMU FONU', w / 2, h - 118);
    }
  }

  // Owner color banner strip along outer edge
  if (ownerColor) {
    ctx.fillStyle = ownerColor;
    ctx.fillRect(14, h - 46, w - 28, 32);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, h - 46, w - 28, 32);
  }

  // Diagonal Mortgaged Stamp
  if (mortgaged) {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 6);
    ctx.fillStyle = 'rgba(153, 27, 27, 0.88)';
    ctx.fillRect(-190, -42, 380, 84);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 5;
    ctx.strokeRect(-190, -42, 380, 84);
    ctx.fillStyle = '#fef9c3';
    ctx.font = '900 44px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('İPOTEKLİ', 0, 2);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Rich emerald velvet center baize texture with gilded filigree, board subtitle & card slots */
export function createCenterBaizeTexture(boardId: BoardId): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Deep royal emerald radial velvet gradient
  const rad = ctx.createRadialGradient(size / 2, size / 2, 60, size / 2, size / 2, size * 0.72);
  rad.addColorStop(0, '#104934');
  rad.addColorStop(0.55, '#092e20');
  rad.addColorStop(1, '#041810');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Subtle woven velvet micro-texture
  ctx.fillStyle = 'rgba(255,255,255,0.018)';
  for (let y = 0; y < size; y += 6) {
    ctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 6) {
    ctx.fillRect(x, 0, 1, size);
  }

  // Ornate double gold inner frame
  ctx.strokeStyle = 'rgba(234, 179, 8, 0.72)';
  ctx.lineWidth = 6;
  ctx.strokeRect(36, 36, size - 72, size - 72);
  ctx.strokeStyle = 'rgba(234, 179, 8, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(52, 52, size - 104, size - 104);

  // Corner flourishes
  const corners = [
    [64, 64],
    [size - 64, 64],
    [64, size - 64],
    [size - 64, size - 64],
  ];
  ctx.fillStyle = 'rgba(234, 179, 8, 0.6)';
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // Central golden circular medallion ring framing the 3D Sun Astrolabe Monument
  ctx.strokeStyle = 'rgba(234, 179, 8, 0.45)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 175, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(234, 179, 8, 0.22)';
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 205, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Gilded SUN MONOPOLY title banner along top & bottom of center field
  ctx.fillStyle = '#fde68a';
  ctx.font = '900 54px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SUN MONOPOLY', size / 2, 140);

  ctx.fillStyle = 'rgba(167, 243, 208, 0.85)';
  ctx.font = '700 26px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    boardId === 'world' ? 'DÜNYA METROPÖLLERİ • ROYAL EDITION' : 'TÜRKİYE TURU • ROYAL EDITION',
    size / 2,
    192,
  );

  // Diagonal Card Zone Outlines (matching the two 3D prop_card_deck anchors)
  const drawCardOutline = (cx: number, cy: number, angle: number, title: string, accent: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(-112, -74, 224, 148);
    ctx.fillStyle = accent;
    ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 0, 102);
    ctx.restore();
  };

  drawCardOutline(255, 290, -Math.PI / 4, 'KAMU FONU', 'rgba(56, 189, 248, 0.72)');
  drawCardOutline(size - 255, size - 290, -Math.PI / 4, 'ŞANS', 'rgba(251, 191, 36, 0.82)');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Rich glossy mahogany woodgrain texture for the board outer frame */
export function createMahoganyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#38130a';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 2) {
    const wave = Math.sin(y * 0.09) * 14 + Math.cos(y * 0.03) * 8;
    const lum = Math.max(12, Math.min(62, Math.round(32 + wave)));
    ctx.fillStyle = `rgb(${lum + 26}, ${Math.round(lum * 0.45)}, ${Math.round(lum * 0.24)})`;
    ctx.fillRect(0, y, 512, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
