import { clamp, TAU } from '../../../engine/math';
import { getBiomeById } from '../data';
import type { MpWorldSnapshot } from './protocol';

export function renderMultiplayerWorld(
  ctx: CanvasRenderingContext2D,
  snap: MpWorldSnapshot,
  localPlayerId: string,
  camX: number,
  camY: number,
  w: number,
  h: number,
): void {
  const biome = getBiomeById(snap.biomeId);
  const pal = biome.palette;

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.5 - camX, h * 0.5 - camY);

  // 1. Arena Floor
  const arenaR = snap.arenaRadius;
  const grad = ctx.createRadialGradient(0, 0, 80, 0, 0, arenaR);
  grad.addColorStop(0, pal.floorB);
  grad.addColorStop(0.75, pal.floorA);
  grad.addColorStop(1, pal.bg);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, arenaR, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, arenaR, 0, TAU);
  ctx.clip();

  const tile = 110;
  const startX = Math.floor((camX - w * 0.65) / tile) * tile;
  const endX = camX + w * 0.65;
  const startY = Math.floor((camY - h * 0.65) / tile) * tile;
  const endY = camY + h * 0.65;
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = startX; x <= endX; x += tile) {
    ctx.moveTo(x, startY);
    ctx.lineTo(x, endY);
  }
  for (let y = startY; y <= endY; y += tile) {
    ctx.moveTo(startX, y);
    ctx.lineTo(endX, y);
  }
  ctx.stroke();

  ctx.strokeStyle = pal.rune;
  [0.25, 0.55, 0.85, 0.99].forEach((f, idx) => {
    ctx.lineWidth = idx === 3 ? 4 : 1.5;
    ctx.setLineDash(idx === 1 ? [16, 12] : []);
    ctx.beginPath();
    ctx.arc(0, 0, arenaR * f, 0, TAU);
    ctx.stroke();
  });
  ctx.setLineDash([]);
  ctx.restore();

  // Outer glowing rim
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = snap.mode === 'pvp' ? '#f43f5e' : pal.accent;
  ctx.lineWidth = 5;
  ctx.globalAlpha = 0.65;
  ctx.beginPath();
  ctx.arc(0, 0, arenaR, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // 2. PvP Power Runes
  for (const rn of snap.runes) {
    const color =
      rn.kind === 'heal'
        ? '#34d399'
        : rn.kind === 'shield'
          ? '#fbbf24'
          : rn.kind === 'fury'
            ? '#f43f5e'
            : '#38bdf8';
    const label =
      rn.kind === 'heal'
        ? '+ŞİFA'
        : rn.kind === 'shield'
          ? '+KALKAN'
          : rn.kind === 'fury'
            ? '+HASAR'
            : '+HIZ';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `${color}30`;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(rn.x, rn.y, 24 + Math.sin(snap.elapsed * 5 + rn.id) * 3, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, rn.x, rn.y + 4);
  }

  // 3. Enemies
  for (const e of snap.enemies) {
    const rad = Math.max(2, e.radius);
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = e.hitFlash ? '#ffffff' : e.color;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, TAU);
    ctx.fill();
    ctx.fillStyle = e.coreColor;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1, rad * 0.45), 0, TAU);
    ctx.fill();
    ctx.restore();

    if (e.hp < e.maxHp && e.kind !== 'boss') {
      const bw = e.radius * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 10, bw, 4);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 10, bw * clamp(e.hp / e.maxHp, 0, 1), 4);
    }
  }

  // 4. Players + Revive Rings + Orbitals + Auras + Nameplates
  for (const p of snap.players) {
    // Aura ring
    if (p.auraRadius > 0 && !p.downed) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.4)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.auraRadius, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // Downed Revive Circle (Co-op)
    if (p.downed && snap.mode === 'coop') {
      ctx.save();
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.7)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 85, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);

      if (p.reviveProgress > 0) {
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 78, -Math.PI / 2, -Math.PI / 2 + p.reviveProgress * TAU);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Player body
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = p.downed ? 0.45 : 1;

    if (p.shield > 0 && !p.downed) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 27, 0, TAU);
      ctx.stroke();
    }

    // Aim chevron
    if (!p.downed) {
      ctx.save();
      ctx.rotate(p.aimAngle);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(31, 0);
      ctx.lineTo(23, 5);
      ctx.lineTo(23, -5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = '#181228';
    ctx.strokeStyle = p.id === localPlayerId ? '#ffffff' : p.color;
    ctx.lineWidth = p.id === localPlayerId ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Orbitals
    if (p.orbitalsCount > 0 && !p.downed) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < p.orbitalsCount; i++) {
        const a = p.orbitalAngle + (i / p.orbitalsCount) * TAU;
        const ox = p.x + Math.cos(a) * 95;
        const oy = p.y + Math.sin(a) * 95;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(ox, oy, 10, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    // Nameplate & HP bar above every player
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 12px "Inter", sans-serif';
    ctx.fillStyle = p.downed ? '#fb7185' : p.id === localPlayerId ? '#fef08a' : '#e2e8f0';
    ctx.fillText(p.downed ? `${p.name} (DÜŞTÜ)` : p.name, p.x, p.y - 34);

    const bw = 54;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(p.x - bw * 0.5, p.y - 28, bw, 5);
    ctx.fillStyle = snap.mode === 'pvp' && p.id !== localPlayerId ? '#f43f5e' : '#34d399';
    ctx.fillRect(p.x - bw * 0.5, p.y - 28, bw * clamp(p.hp / Math.max(1, p.maxHp), 0, 1), 5);
    ctx.restore();
  }

  // 5. Slashes
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of snap.slashes) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.globalAlpha = s.ratio;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 18 * s.ratio;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, s.r, -s.arc * 0.5, s.arc * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Projectiles
  for (const pr of snap.projectiles) {
    ctx.fillStyle = pr.color;
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, pr.r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = pr.core;
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, pr.r * 0.45, 0, TAU);
    ctx.fill();
  }

  // 7. Shockwaves
  for (const sw of snap.shockwaves) {
    ctx.globalAlpha = Math.max(0, sw.ratio) * 0.85;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = Math.max(1.5, 5 * sw.ratio);
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, Math.max(1, sw.r), 0, TAU);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();

  // 8. Mini-Radar (bottom-right) showing teammates/opponents & enemies
  const mr = 54;
  const cx = w - mr - 20;
  const cy = h - mr - 122;
  const scale = (mr - 6) / arenaR;
  ctx.save();
  ctx.fillStyle = 'rgba(10, 8, 18, 0.75)';
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, mr, 0, TAU);
  ctx.fill();
  ctx.stroke();

  for (const e of snap.enemies) {
    ctx.fillStyle = e.kind === 'boss' ? '#e879f9' : 'rgba(244, 63, 94, 0.8)';
    ctx.beginPath();
    ctx.arc(cx + e.x * scale, cy + e.y * scale, e.kind === 'boss' ? 4.8 : 2, 0, TAU);
    ctx.fill();
  }
  for (const p of snap.players) {
    ctx.fillStyle = p.downed ? '#fb7185' : p.id === localPlayerId ? '#ffffff' : p.color;
    ctx.beginPath();
    ctx.arc(cx + p.x * scale, cy + p.y * scale, p.id === localPlayerId ? 3.8 : 3.2, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}
