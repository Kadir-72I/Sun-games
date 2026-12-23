import { clamp, TAU } from '../../engine/math';
import type { SolarisSimulation } from './simulation';

export function renderSolaris(
  ctx: CanvasRenderingContext2D,
  sim: SolarisSimulation,
  w: number,
  h: number,
): void {
  const pal = sim.biome.palette;

  // 1. Background fill
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  sim.camera.applyTransform(ctx, w, h);

  // 2. Large Sacred Runic Arena Floor & Biome Landmarks
  renderArenaFloor(ctx, sim);

  // 3. Solar Shrine (if active)
  if (sim.shrine && sim.shrine.active) {
    renderShrine(ctx, sim);
  }

  // 4. Ground Hazards & Boss Telegraphs & Black Holes
  renderHazards(ctx, sim);
  renderBlackHoles(ctx, sim);
  renderTurrets(ctx, sim);

  // 5. Sacred Aura Spell Ring
  const aura = sim.spells.get('aura');
  if (aura) {
    const r = aura.evolved ? 200 : 112 + aura.level * 18;
    const pulse = 0.88 + Math.sin(sim.elapsed * 5) * 0.1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const grad = ctx.createRadialGradient(
      sim.player.x,
      sim.player.y,
      r * 0.15,
      sim.player.x,
      sim.player.y,
      r,
    );
    grad.addColorStop(0, aura.evolved ? 'rgba(251, 191, 36, 0.03)' : 'rgba(52, 211, 153, 0.03)');
    grad.addColorStop(0.78, aura.evolved ? 'rgba(251, 191, 36, 0.17)' : 'rgba(52, 211, 153, 0.13)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sim.player.x, sim.player.y, r * pulse, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = aura.evolved ? 'rgba(253, 224, 71, 0.55)' : 'rgba(52, 211, 153, 0.48)';
    ctx.lineWidth = aura.evolved ? 2.5 : 1.8;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(sim.player.x, sim.player.y, r, sim.elapsed * 0.6, sim.elapsed * 0.6 + TAU);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Pickups
  renderPickups(ctx, sim);

  // 7. Dash Afterimages
  sim.vfx.renderAfterimages(ctx);

  // 8. Enemies & Bosses
  renderEnemies(ctx, sim);

  // 9. Player Hero
  renderPlayer(ctx, sim);

  // 10. Orbitals, Solar Laser & Phoenix Companions
  renderOrbitals(ctx, sim);
  renderSolarLaser(ctx, sim);
  renderPhoenixes(ctx, sim);

  // 11. Slashes
  renderSlashes(ctx, sim);

  // 12. Projectiles
  renderProjectiles(ctx, sim);

  // 13. Additive VFX
  sim.vfx.renderEffects(ctx);

  // 14. Ambient Biome Motes
  renderAmbientMotes(ctx, sim);

  ctx.restore();

  // 15. Screen-space Overlay, Off-screen Beacons, Mini-Radar & Impact Flash
  renderScreenOverlay(ctx, sim, w, h);
}

function renderArenaFloor(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const pal = sim.biome.palette;
  const arenaR = sim.arenaRadius;

  // Main arena stone disc
  const floorGrad = ctx.createRadialGradient(0, 0, 120, 0, 0, arenaR);
  floorGrad.addColorStop(0, pal.floorB);
  floorGrad.addColorStop(0.76, pal.floorA);
  floorGrad.addColorStop(1, pal.bg);
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.arc(0, 0, arenaR, 0, TAU);
  ctx.fill();

  // Clipped tiles, concentric sacred rings & landmarks
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, arenaR, 0, TAU);
  ctx.clip();

  const tile = 120;
  const startX = Math.floor((sim.camera.x - 1050) / tile) * tile;
  const endX = sim.camera.x + 1050;
  const startY = Math.floor((sim.camera.y - 760) / tile) * tile;
  const endY = sim.camera.y + 760;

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

  // Concentric sacred rune rings scaled to biome arenaRadius
  ctx.strokeStyle = pal.rune;
  const ringFractions = [0.16, 0.36, 0.58, 0.8, 0.99];
  ringFractions.forEach((frac, idx) => {
    const r = arenaR * frac;
    ctx.lineWidth = idx === ringFractions.length - 1 ? 4.5 : 1.6;
    ctx.setLineDash(idx % 2 === 1 ? [20, 14] : idx === 2 ? [8, 12] : []);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  // Center solar compass emblem
  ctx.save();
  ctx.rotate(sim.elapsed * 0.04);
  ctx.strokeStyle = pal.rune;
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 120, Math.sin(a) * 120);
    ctx.lineTo(Math.cos(a) * (arenaR * 0.16), Math.sin(a) * (arenaR * 0.16));
    ctx.stroke();
  }
  ctx.restore();

  // Biome Landmarks (ancient carved rune pads & decorative obelisk halos)
  for (const lm of sim.landmarks) {
    if (
      Math.abs(lm.x - sim.camera.x) > 1100 ||
      Math.abs(lm.y - sim.camera.y) > 850
    ) {
      continue;
    }
    ctx.save();
    ctx.translate(lm.x, lm.y);
    ctx.rotate(lm.rotation);
    if (lm.kind === 'runePad') {
      ctx.strokeStyle = pal.rune;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, lm.radius, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, lm.radius * 0.65, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // Inner 4-point star
      ctx.fillStyle = pal.fog;
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const rr = k % 2 === 0 ? lm.radius * 0.5 : lm.radius * 0.18;
        const aa = (k / 8) * TAU;
        if (k === 0) ctx.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
        else ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      // Ancient carved octagonal altar tile
      ctx.strokeStyle = pal.rune;
      ctx.fillStyle = pal.fog;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const aa = (k / 8) * TAU;
        if (k === 0) ctx.moveTo(Math.cos(aa) * lm.radius, Math.sin(aa) * lm.radius);
        else ctx.lineTo(Math.cos(aa) * lm.radius, Math.sin(aa) * lm.radius);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();

  // Glowing outer arena boundary
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 6;
  ctx.globalAlpha = 0.55 + Math.sin(sim.elapsed * 2.5) * 0.15;
  ctx.beginPath();
  ctx.arc(0, 0, arenaR, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function renderShrine(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const s = sim.shrine!;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const grad = ctx.createRadialGradient(s.x, s.y, 6, s.x, s.y, s.radius);
  grad.addColorStop(0, 'rgba(253, 224, 71, 0.35)');
  grad.addColorStop(0.7, 'rgba(251, 191, 36, 0.14)');
  grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(s.x, s.y, s.radius, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(s.x, s.y, s.radius, s.pulse * 0.4, s.pulse * 0.4 + TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  if (s.progress > 0) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius - 6, -Math.PI / 2, -Math.PI / 2 + s.progress * TAU);
    ctx.stroke();
  }

  const bob = Math.sin(s.pulse * 1.5) * 5;
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(s.x, s.y - 18 + bob);
  ctx.lineTo(s.x + 11, s.y + bob);
  ctx.lineTo(s.x, s.y + 18 + bob);
  ctx.lineTo(s.x - 11, s.y + bob);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function renderHazards(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  for (const h of sim.hazards) {
    if (h.kind === 'playerMeteor' || h.kind === 'bossMeteor' || h.kind === 'magmaGeyser') {
      const progress = clamp(1 - h.timer / h.maxTimer, 0, 1);
      const isDanger = h.kind === 'bossMeteor' || h.kind === 'magmaGeyser';
      ctx.save();
      ctx.fillStyle = isDanger ? 'rgba(244, 63, 94, 0.16)' : 'rgba(251, 146, 60, 0.15)';
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius, 0, TAU);
      ctx.fill();

      ctx.fillStyle = isDanger ? 'rgba(249, 115, 22, 0.28)' : 'rgba(253, 224, 71, 0.22)';
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius * progress, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = h.color;
      ctx.lineWidth = h.kind === 'magmaGeyser' ? 3 : 2.5;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius, 0, TAU);
      ctx.stroke();

      if (h.kind !== 'magmaGeyser' && progress > 0.55) {
        const drop = (1 - progress) / 0.45;
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(h.x + drop * 110, h.y - drop * 380, 16 + progress * 14, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (h.kind === 'playerBurn') {
      const alpha = clamp(h.timer / h.maxTimer, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, h.radius);
      g.addColorStop(0, `rgba(253, 224, 71, ${0.32 * alpha})`);
      g.addColorStop(0.65, `rgba(249, 115, 22, ${0.22 * alpha})`);
      g.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius, 0, TAU);
      ctx.fill();
      ctx.restore();
    } else if (h.kind === 'chargeLine') {
      const a = h.angle ?? 0;
      const len = h.length ?? 400;
      const w = h.width ?? 24;
      const progress = clamp(1 - h.timer / h.maxTimer, 0, 1);
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(a);
      ctx.fillStyle = `rgba(244, 63, 94, ${0.14 + progress * 0.22})`;
      ctx.fillRect(0, -w * 0.5, len, w);
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(0, -w * 0.5, len, w);
      ctx.restore();
    } else if (h.kind === 'bossLaser') {
      const a = h.angle ?? 0;
      const len = h.length ?? 900;
      const w = h.width ?? 30;
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(a);
      if (!h.active) {
        const p = clamp(1 - h.timer / h.maxTimer, 0, 1);
        ctx.strokeStyle = `rgba(244, 63, 94, ${0.35 + p * 0.55})`;
        ctx.lineWidth = 2 + p * 4;
        ctx.setLineDash([14, 10]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len, 0);
        ctx.stroke();
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = h.color;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(0, -w * 0.65, len, w * 1.3);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.92;
        ctx.fillRect(0, -w * 0.25, len, w * 0.5);
      }
      ctx.restore();
    }
  }
}

function renderPickups(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const t = sim.elapsed * 5;
  for (const pk of sim.pickups) {
    const bob = Math.sin(t + pk.id) * 2.5;
    if (pk.kind === 'xpSmall' || pk.kind === 'xpMed' || pk.kind === 'xpLarge') {
      const size = pk.kind === 'xpLarge' ? 8.5 : pk.kind === 'xpMed' ? 6.5 : 4.8;
      const col = pk.kind === 'xpLarge' ? '#c084fc' : pk.kind === 'xpMed' ? '#38bdf8' : '#7dd3fc';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(pk.x, pk.y - size + bob);
      ctx.lineTo(pk.x + size * 0.7, pk.y + bob);
      ctx.lineTo(pk.x, pk.y + size + bob);
      ctx.lineTo(pk.x - size * 0.7, pk.y + bob);
      ctx.closePath();
      ctx.fill();
    } else if (pk.kind === 'essence') {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(pk.x, pk.y + bob, 7.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(pk.x, pk.y + bob, 3.5, 0, TAU);
      ctx.fill();
    } else if (pk.kind === 'heal') {
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(pk.x, pk.y + bob, 9, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(pk.x - 5, pk.y - 1.5 + bob, 10, 3);
      ctx.fillRect(pk.x - 1.5, pk.y - 5 + bob, 3, 10);
    } else if (pk.kind === 'magnet') {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pk.x, pk.y + bob, 10, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(pk.x, pk.y + bob, 4.5, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

function renderEnemies(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  for (const e of sim.enemies) {
    ctx.save();
    ctx.translate(e.x, e.y);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, e.radius * 0.72, e.radius * 0.9, e.radius * 0.42, 0, 0, TAU);
    ctx.fill();

    const pulse = 1 + Math.sin(e.animPhase) * 0.06;
    ctx.scale(pulse, 2 - pulse);

    if (e.kind === 'boss' || e.kind === 'elite') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(0, 0, e.radius * 0.4, 0, 0, e.radius * 2.1);
      g.addColorStop(0, `${e.color}66`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 2.1, 0, TAU);
      ctx.fill();

      ctx.rotate(sim.elapsed * (e.kind === 'boss' ? 1.1 : -1.5));
      ctx.strokeStyle = e.coreColor;
      ctx.lineWidth = e.kind === 'boss' ? 2.5 : 1.5;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 12, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    const bodyColor = e.hitFlash > 0.25 ? '#ffffff' : e.slowTimer > 0 ? '#67e8f9' : e.color;

    if (e.kind === 'boss') {
      ctx.fillStyle = '#0d0817';
      ctx.strokeStyle = bodyColor;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      const spikes = 10;
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? e.radius : e.radius * 0.72;
        const a = (i / (spikes * 2)) * TAU + sim.elapsed * 0.6;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = e.hitFlash > 0.25 ? '#ffffff' : e.coreColor;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.36, 0, TAU);
      ctx.fill();
    } else if (e.kind === 'brute') {
      ctx.fillStyle = '#1b1224';
      ctx.strokeStyle = bodyColor;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + Math.PI / 6;
        if (i === 0) ctx.moveTo(Math.cos(a) * e.radius, Math.sin(a) * e.radius);
        else ctx.lineTo(Math.cos(a) * e.radius, Math.sin(a) * e.radius);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = e.coreColor;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.35, 0, TAU);
      ctx.fill();
    } else if (e.kind === 'charger' || e.kind === 'stalker') {
      const ang = Math.atan2(sim.player.y - e.y, sim.player.x - e.x);
      ctx.rotate(ang);
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.moveTo(e.radius * 1.25, 0);
      ctx.lineTo(-e.radius * 0.7, e.radius * 0.85);
      ctx.lineTo(-e.radius * 0.35, 0);
      ctx.lineTo(-e.radius * 0.7, -e.radius * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = e.coreColor;
      ctx.beginPath();
      ctx.arc(e.radius * 0.25, 0, e.radius * 0.28, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius, 0, TAU);
      ctx.fill();

      ctx.fillStyle = e.coreColor;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.45, 0, TAU);
      ctx.fill();
    }

    ctx.restore();

    if (e.kind !== 'boss' && e.hp < e.maxHp) {
      const bw = e.radius * 2.1;
      const bh = 4;
      const bx = e.x - bw * 0.5;
      const by = e.y - e.radius - 11;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = e.kind === 'elite' ? '#fbbf24' : '#f43f5e';
      ctx.fillRect(bx, by, bw * clamp(e.hp / e.maxHp, 0, 1), bh);
    }
  }
}

function renderPlayer(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const p = sim.player;
  const hero = sim.hero;

  ctx.save();
  ctx.translate(p.x, p.y);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const light = ctx.createRadialGradient(0, 0, 10, 0, 0, 155);
  light.addColorStop(0, `${hero.color}38`);
  light.addColorStop(0.55, `${hero.secondaryColor}12`);
  light.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(0, 0, 155, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.beginPath();
  ctx.ellipse(0, p.radius * 0.78, p.radius * 0.95, p.radius * 0.45, 0, 0, TAU);
  ctx.fill();

  if (p.shield > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.5;
    ctx.fillStyle = 'rgba(253, 224, 71, 0.14)';
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 9, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (p.berserkTimer > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 14 + Math.sin(sim.elapsed * 16) * 2.5, sim.elapsed * 4, sim.elapsed * 4 + TAU);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.rotate(p.aimAngle);
  ctx.fillStyle = hero.color;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(p.radius + 14, 0);
  ctx.lineTo(p.radius + 6, 5);
  ctx.lineTo(p.radius + 6, -5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const bob = Math.sin(p.walkPhase) * 2.5;
  ctx.translate(0, bob);

  ctx.fillStyle = p.hurtFlash > 0.3 ? '#ffffff' : '#181228';
  ctx.strokeStyle =
    p.invulnTimer > 0 && Math.floor(sim.elapsed * 20) % 2 === 0 ? '#ffffff' : hero.color;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, 0, p.radius, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = hero.color;
  ctx.beginPath();
  ctx.arc(0, 0, p.radius * 0.52, 0, TAU);
  ctx.fill();

  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(0, 0, p.radius * 0.24, 0, TAU);
  ctx.fill();

  ctx.restore();
}

function renderBlackHoles(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  if (sim.blackHoles.length === 0) return;
  for (const bh of sim.blackHoles) {
    ctx.save();
    ctx.translate(bh.x, bh.y);

    // Accretion glow
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 10, 0, 0, bh.radius);
    g.addColorStop(0, 'rgba(168, 85, 247, 0.55)');
    g.addColorStop(0.5, bh.evolved ? 'rgba(251, 191, 36, 0.25)' : 'rgba(139, 92, 246, 0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, bh.radius, 0, TAU);
    ctx.fill();

    // Spinning vortex rings
    ctx.rotate(-sim.elapsed * (bh.evolved ? 4.5 : 3.2));
    ctx.strokeStyle = bh.evolved ? '#fde047' : '#c084fc';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([16, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, bh.radius * 0.72, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, bh.radius * 0.42, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    // Dark event horizon singularity core
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#05020a';
    ctx.strokeStyle = bh.evolved ? '#fde047' : '#a855f7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, bh.evolved ? 24 : 17, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function renderTurrets(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  if (sim.turrets.length === 0) return;
  for (const t of sim.turrets) {
    ctx.save();
    ctx.translate(t.x, t.y);

    // Remaining lifetime ring
    const ratio = clamp(t.life / t.maxLife, 0, 1);
    ctx.strokeStyle = `${t.color}88`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 22, -Math.PI / 2, -Math.PI / 2 + ratio * TAU);
    ctx.stroke();

    // Base crystal hexagon
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = t.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      if (i === 0) ctx.moveTo(Math.cos(a) * 15, Math.sin(a) * 15);
      else ctx.lineTo(Math.cos(a) * 15, Math.sin(a) * 15);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rotating cannon barrel
    ctx.rotate(t.angle);
    ctx.fillStyle = t.color;
    ctx.fillRect(2, -4, 17, 8);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, TAU);
    ctx.fill();

    ctx.restore();
  }
}

function renderSolarLaser(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const laser = sim.spells.get('laser');
  if (!laser || sim.laserActiveTimer <= 0) return;

  const p = sim.player;
  const beamLen = laser.evolved ? 420 : 240 + laser.level * 30;
  const beamW = laser.evolved ? 26 : 16;
  const beams = laser.evolved ? [sim.laserAngle, sim.laserAngle + Math.PI] : [sim.laserAngle];

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const a of beams) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(a);

    ctx.fillStyle = laser.evolved ? 'rgba(249, 115, 22, 0.55)' : 'rgba(251, 191, 36, 0.45)';
    ctx.fillRect(16, -beamW * 0.65, beamLen, beamW * 1.3);

    ctx.fillStyle = '#fde047';
    ctx.fillRect(16, -beamW * 0.35, beamLen, beamW * 0.7);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(16, -beamW * 0.14, beamLen, beamW * 0.28);

    // Tip flare
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(16 + beamLen, 0, beamW * 0.75, 0, TAU);
    ctx.fill();

    ctx.restore();
  }
  ctx.restore();
}

function renderPhoenixes(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  if (sim.phoenixes.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const bird of sim.phoenixes) {
    // Fiery ribbon trail
    if (bird.trail.length > 1) {
      ctx.strokeStyle = bird.evolved ? '#fde047' : '#fb923c';
      ctx.lineWidth = bird.evolved ? 14 : 9;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      bird.trail.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(bird.x, bird.y);
    ctx.rotate(bird.angle);

    const wingFlap = Math.sin(sim.elapsed * 18) * 7;
    const s = bird.evolved ? 1.35 : 1.0;
    ctx.scale(s, s);

    // Wings & sleek bird silhouette
    ctx.fillStyle = bird.evolved ? '#fde047' : '#f97316';
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-4, -18 + wingFlap);
    ctx.lineTo(-10, -4);
    ctx.lineTo(-18, 0);
    ctx.lineTo(-10, 4);
    ctx.lineTo(-4, 18 - wingFlap);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(4, 0, 8, 3.5, 0, 0, TAU);
    ctx.fill();

    ctx.restore();
  }
  ctx.restore();
}

function renderOrbitals(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const orb = sim.spells.get('orbitals');
  if (!orb) return;
  const count = orb.evolved ? 6 : 1 + orb.level;
  const orbitRadius = orb.evolved ? 136 : 88 + orb.level * 9;
  const size = orb.evolved ? 17 : 11 + orb.level * 0.9;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  ctx.strokeStyle = orb.evolved ? 'rgba(253, 224, 71, 0.28)' : 'rgba(251, 191, 36, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(sim.player.x, sim.player.y, orbitRadius, 0, TAU);
  ctx.stroke();

  for (let i = 0; i < count; i++) {
    const a = sim.orbitalAngle + (i / count) * TAU;
    const ox = sim.player.x + Math.cos(a) * orbitRadius;
    const oy = sim.player.y + Math.sin(a) * orbitRadius;

    ctx.strokeStyle = orb.evolved ? '#f97316' : '#fbbf24';
    ctx.lineWidth = size * 0.8;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(sim.player.x, sim.player.y, orbitRadius, a - 0.38, a);
    ctx.stroke();

    ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, size * 1.9);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.4, orb.evolved ? '#fde047' : '#fbbf24');
    g.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ox, oy, size * 1.9, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function renderSlashes(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  if (sim.slashes.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of sim.slashes) {
    const ratio = s.life / s.maxLife;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.globalAlpha = ratio;

    ctx.strokeStyle = s.color;
    ctx.lineWidth = 22 * ratio;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, s.radius * (0.9 + (1 - ratio) * 0.12), -s.arc * 0.5, s.arc * 0.5);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7 * ratio;
    ctx.beginPath();
    ctx.arc(0, 0, s.radius * (0.94 + (1 - ratio) * 0.12), -s.arc * 0.45, s.arc * 0.45);
    ctx.stroke();

    ctx.restore();
  }
  ctx.restore();
}

function renderProjectiles(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  if (sim.projectiles.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const pr of sim.projectiles) {
    if (pr.trail.length > 1) {
      ctx.strokeStyle = pr.color;
      ctx.lineCap = 'round';
      ctx.lineWidth = pr.radius * 1.1;
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      for (let i = 0; i < pr.trail.length; i++) {
        const pt = pr.trail[i];
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.lineTo(pr.x, pr.y);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    const ang = Math.atan2(pr.vy, pr.vx);
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(ang);

    if (pr.kind === 'spear' || pr.kind === 'dagger' || pr.kind === 'homing') {
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, pr.radius * 2.1, pr.radius * 0.72, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = pr.coreColor;
      ctx.beginPath();
      ctx.ellipse(2, 0, pr.radius * 1.2, pr.radius * 0.36, 0, 0, TAU);
      ctx.fill();
    } else if (pr.kind === 'blade') {
      ctx.strokeStyle = pr.color;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(-6, 0, pr.radius * 1.2, -0.9, 0.9);
      ctx.stroke();
      ctx.strokeStyle = pr.coreColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 1.35, 0, TAU);
      ctx.fill();
      ctx.fillStyle = pr.coreColor;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * 0.6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

function renderAmbientMotes(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = sim.biome.palette.ambient;
  for (const m of sim.ambientMotes) {
    if (
      Math.abs(m.x - sim.camera.x) > 1000 ||
      Math.abs(m.y - sim.camera.y) > 750
    ) {
      continue;
    }
    ctx.globalAlpha = m.alpha * (0.65 + Math.sin(m.phase) * 0.35);
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.size, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawOffscreenPointer(
  ctx: CanvasRenderingContext2D,
  sim: SolarisSimulation,
  wx: number,
  wy: number,
  w: number,
  h: number,
  color: string,
  size = 13,
): void {
  const sx = (wx - sim.camera.x) * sim.camera.zoom + w * 0.5;
  const sy = (wy - sim.camera.y) * sim.camera.zoom + h * 0.5;
  if (sx >= 30 && sx <= w - 30 && sy >= 30 && sy <= h - 30) return;

  const ang = Math.atan2(sy - h * 0.5, sx - w * 0.5);
  const px = clamp(w * 0.5 + Math.cos(ang) * (w * 0.42), 56, w - 56);
  const py = clamp(h * 0.5 + Math.sin(ang) * (h * 0.36), 84, h - 125);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(ang);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.6, size * 0.65);
  ctx.lineTo(-size * 0.3, 0);
  ctx.lineTo(-size * 0.6, -size * 0.65);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function renderMiniRadar(
  ctx: CanvasRenderingContext2D,
  sim: SolarisSimulation,
  w: number,
  h: number,
): void {
  const r = 54;
  const cx = w - r - 20;
  const cy = h - r - 126; // cleanly positioned above bottom-right HUD
  const scale = (r - 6) / sim.arenaRadius;

  ctx.save();
  ctx.fillStyle = 'rgba(10, 8, 18, 0.72)';
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Subtle radar crosshair
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - r + 6, cy);
  ctx.lineTo(cx + r - 6, cy);
  ctx.moveTo(cx, cy - r + 6);
  ctx.lineTo(cx, cy + r - 6);
  ctx.stroke();

  // Shrine dot
  if (sim.shrine && sim.shrine.active) {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx + sim.shrine.x * scale, cy + sim.shrine.y * scale, 4, 0, TAU);
    ctx.fill();
  }

  // Enemy & Boss dots
  for (const e of sim.enemies) {
    const ex = cx + e.x * scale;
    const ey = cy + e.y * scale;
    if (e.kind === 'boss') {
      ctx.fillStyle = '#e879f9';
      ctx.beginPath();
      ctx.arc(ex, ey, 5.2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (e.kind === 'elite') {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(ex, ey, 3.2, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(244, 63, 94, 0.85)';
      ctx.beginPath();
      ctx.arc(ex, ey, 2, 0, TAU);
      ctx.fill();
    }
  }

  // Player dot
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx + sim.player.x * scale, cy + sim.player.y * scale, 3.4, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = sim.hero.color;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.restore();
}

function renderScreenOverlay(
  ctx: CanvasRenderingContext2D,
  sim: SolarisSimulation,
  w: number,
  h: number,
): void {
  // Subtle dark cinematic vignette
  const vig = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    Math.min(w, h) * 0.35,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.72,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(4,3,8,0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // Off-screen Solar Shrine beacon
  if (sim.shrine && sim.shrine.active) {
    drawOffscreenPointer(ctx, sim, sim.shrine.x, sim.shrine.y, w, h, '#fde047', 14);
  }

  // Off-screen Boss beacon OR last <= 3 wave enemies beacon (super helpful on big maps!)
  const boss = sim.enemies.find((e) => e.kind === 'boss');
  if (boss) {
    drawOffscreenPointer(ctx, sim, boss.x, boss.y, w, h, '#e879f9', 15);
  } else if (sim.waveEnemiesToSpawn === 0 && sim.enemies.length > 0 && sim.enemies.length <= 3) {
    for (const e of sim.enemies) {
      drawOffscreenPointer(ctx, sim, e.x, e.y, w, h, '#fb7185', 11);
    }
  }

  // Mini-Radar
  renderMiniRadar(ctx, sim, w, h);

  // Impact Flash
  if (sim.camera.flashAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = sim.camera.flashAlpha;
    ctx.fillStyle = sim.camera.flashColor;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}
