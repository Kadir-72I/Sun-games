import { clamp, TAU } from '../../../engine/math';
import { getBiomeById, getHeroById } from '../data';
import { getBiomeFloorCache } from '../floorTextures';
import { getArenaRimSprite } from '../glowCache';
import { drawBossSprite, drawCrescentSlash, drawEnemySprite, drawHeroSprite } from '../sprites';
import type { HeroId } from '../types';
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
  const floorCache = getBiomeFloorCache(ctx, biome.id);

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.5 - camX, h * 0.5 - camY);

  // 1. Offscreen-Cached Living Biome Arena Floor + Center Mosaic
  const arenaR = snap.arenaRadius;
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, arenaR, 0, TAU);
  ctx.clip();

  if (floorCache.pattern) {
    ctx.fillStyle = floorCache.pattern;
    ctx.fillRect(camX - w * 0.7, camY - h * 0.7, w * 1.4, h * 1.4);
  } else {
    ctx.fillStyle = pal.floorA;
    ctx.fillRect(-arenaR, -arenaR, arenaR * 2, arenaR * 2);
  }

  const mosaicHalf = floorCache.mosaicCanvas.width * 0.5;
  if (Math.abs(camX) < mosaicHalf + w * 0.6 && Math.abs(camY) < mosaicHalf + h * 0.6) {
    ctx.drawImage(floorCache.mosaicCanvas, -mosaicHalf, -mosaicHalf);
  }

  ctx.strokeStyle = pal.rune;
  [0.3, 0.62, 0.88].forEach((f, idx) => {
    ctx.lineWidth = idx === 2 ? 2.2 : 1.4;
    ctx.setLineDash(idx === 1 ? [18, 14] : [8, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, arenaR * f, 0, TAU);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  // Outward-darkening Eclipse Mist Rim (cached offscreen sprite)
  const rimSprite = getArenaRimSprite();
  if (rimSprite) {
    ctx.drawImage(rimSprite, -arenaR, -arenaR, arenaR * 2, arenaR * 2);
  }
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

  // 3. Enemies & Bosses (Shared Phase 2 Sprite Silhouettes!)
  const firstPlayer = snap.players.find((pl) => !pl.downed) ?? snap.players[0];
  for (const e of snap.enemies) {
    const facing = firstPlayer ? Math.atan2(firstPlayer.y - e.y, firstPlayer.x - e.x) : 0;
    if (e.kind === 'boss') {
      const bossType = e.name === 'AZRATH' ? 'azrath' : e.name === 'NOCTIS' ? 'noctis' : 'malakor';
      drawBossSprite(ctx, {
        bossType,
        x: e.x,
        y: e.y,
        radius: Math.max(24, e.radius),
        facingAngle: facing,
        elapsed: snap.elapsed,
        color: e.color,
        coreColor: e.coreColor,
        phase: e.bossPhase || 1,
        hitFlash: e.hitFlash ? 0.06 : 0,
        introTimer: 0,
        phaseInvulnTimer: 0,
      });
    } else {
      drawEnemySprite(ctx, {
        kind: e.kind,
        x: e.x,
        y: e.y,
        radius: Math.max(8, e.radius),
        facingAngle: facing,
        animPhase: snap.elapsed * 5 + e.id,
        elapsed: snap.elapsed,
        color: e.color,
        coreColor: e.coreColor,
        hitFlash: e.hitFlash ? 0.06 : 0,
      });

      if (e.hp < e.maxHp) {
        const bw = e.radius * 2;
        ctx.fillStyle = 'rgba(0,0,0,0.68)';
        ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 12, bw, 4);
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 12, bw * clamp(e.hp / e.maxHp, 0, 1), 4);
      }
    }
  }

  // 4. Players (Shared Top-Down Hero Warrior Art + Orbitals + Nameplates)
  for (const p of snap.players) {
    if (p.auraRadius > 0 && !p.downed) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.auraRadius, snap.elapsed * 0.6, snap.elapsed * 0.6 + TAU);
      ctx.stroke();
      ctx.restore();
    }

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

    const heroDef = getHeroById(p.heroId);
    ctx.save();
    if (p.downed) ctx.globalAlpha = 0.42;
    drawHeroSprite(ctx, {
      heroId: (p.heroId as HeroId) || 'paladin',
      x: p.x,
      y: p.y,
      radius: 19,
      aimAngle: p.aimAngle,
      walkPhase: snap.elapsed * 9,
      moveAngle: p.aimAngle,
      isMoving: !p.downed,
      attackSwing: 0,
      swingDir: 1,
      elapsed: snap.elapsed,
      color: p.color,
      secondaryColor: heroDef.secondaryColor,
      shield: p.downed ? 0 : p.shield,
    });
    ctx.restore();

    // Orbitals (Rotating Solar Blades!)
    if (p.orbitalsCount > 0 && !p.downed) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < p.orbitalsCount; i++) {
        const a = p.orbitalAngle + (i / p.orbitalsCount) * TAU;
        const ox = p.x + Math.cos(a) * 95;
        const oy = p.y + Math.sin(a) * 95;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.lineTo(-6, -4.5);
        ctx.lineTo(-9, 0);
        ctx.lineTo(-6, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(2, 0, 7, 1.8, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Nameplate & HP bar above every player
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 12px "Inter", sans-serif';
    ctx.fillStyle = p.downed ? '#fb7185' : p.id === localPlayerId ? '#fef08a' : '#e2e8f0';
    ctx.fillText(p.downed ? `${p.name} (DÜŞTÜ)` : p.name, p.x, p.y - 38);

    const bw = 54;
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(p.x - bw * 0.5, p.y - 31, bw, 5);
    ctx.fillStyle = snap.mode === 'pvp' && p.id !== localPlayerId ? '#f43f5e' : '#34d399';
    ctx.fillRect(p.x - bw * 0.5, p.y - 31, bw * clamp(p.hp / Math.max(1, p.maxHp), 0, 1), 5);
    ctx.restore();
  }

  // 5. Tapered Crescent Slashes
  for (const s of snap.slashes) {
    drawCrescentSlash(ctx, s.x, s.y, s.angle, s.arc, s.r, s.color, s.ratio);
  }

  // 6. High-Contrast Projectiles (Pass 1: enemy bullets, Pass 2: batched additive player projectiles)
  let hasPlayerProjs = false;
  for (let i = 0; i < snap.projectiles.length; i++) {
    const pr = snap.projectiles[i];
    if (pr.ownerId !== 'enemy') {
      hasPlayerProjs = true;
      continue;
    }
    ctx.fillStyle = '#14040a';
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, pr.r + 3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = pr.color;
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, pr.r + 0.8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff1f2';
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, pr.r * 0.5, 0, TAU);
    ctx.fill();
  }
  if (hasPlayerProjs) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < snap.projectiles.length; i++) {
      const pr = snap.projectiles[i];
      if (pr.ownerId === 'enemy') continue;
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.r * 1.25, 0, TAU);
      ctx.fill();
      ctx.fillStyle = pr.core;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.r * 0.52, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // 7. Shockwaves
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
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

  // 8. Mini-Radar (bottom-right)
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
