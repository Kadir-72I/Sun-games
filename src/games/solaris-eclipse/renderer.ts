import { clamp, TAU } from '../../engine/math';
import { getBiomeFloorCache } from './floorTextures';
import {
  getArenaRimSprite,
  getEclipseMaskSprite,
  getRadialGlowSprite,
  getScreenVignetteCanvas,
  getSolarColumnSprite,
} from './glowCache';
import type { SolarisSimulation } from './simulation';
import {
  drawBossSprite,
  drawCrescentSlash,
  drawEnemySprite,
  drawHeroSprite,
  drawPillar25D,
  drawSolarVase,
  drawTurretObelisk,
} from './sprites';

export function renderSolaris(
  ctx: CanvasRenderingContext2D,
  sim: SolarisSimulation,
  w: number,
  h: number,
): void {
  const pal = sim.biome.palette;

  // 1. Background fill (outside arena void)
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  sim.camera.applyTransform(ctx, w, h);

  // 2. Offscreen-Cached Living Biome Floor, Center Mosaic & Boundary Monoliths
  renderArenaFloor(ctx, sim);

  // 2a. Persistent Fading Ground Decals (craters, scorch marks, slash gouges, death stains)
  renderGroundDecals(ctx, sim);

  // 2b. 2.5D Shadowed Stone Pillars & Breakable Solar Vases
  renderObstacles(ctx, sim);
  renderBreakables(ctx, sim);

  // 3. Solar Shrine (if active)
  if (sim.shrine && sim.shrine.active) {
    renderShrine(ctx, sim);
  }

  // 4. Layered Ground Hazards, Shadow Domain, Decoys, Black Holes, Mechanical Turrets & Links
  renderHazards(ctx, sim);
  renderShadowDomain(ctx, sim);
  renderBlackHoles(ctx, sim);
  renderDecoys(ctx, sim);
  renderTurrets(ctx, sim);
  renderBeamLinks(ctx, sim);

  // 5. Sacred Aura Spell Ring
  const aura = sim.spells.get('aura');
  if (aura) {
    const r = aura.evolved ? 200 : 112 + aura.level * 18;
    const pulse = 0.92 + Math.sin(sim.elapsed * 5) * 0.08;
    const drawR = r * pulse;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const auraSprite = getRadialGlowSprite(
      aura.evolved ? 'aura_evo' : 'aura_base',
      aura.evolved
        ? [
            [0, 'rgba(251, 191, 36, 0.02)'],
            [0.78, 'rgba(251, 191, 36, 0.19)'],
            [1, 'rgba(0,0,0,0)'],
          ]
        : [
            [0, 'rgba(52, 211, 153, 0.02)'],
            [0.78, 'rgba(52, 211, 153, 0.14)'],
            [1, 'rgba(0,0,0,0)'],
          ],
      128,
      0.15,
    );
    if (auraSprite) {
      ctx.drawImage(auraSprite, sim.player.x - drawR, sim.player.y - drawR, drawR * 2, drawR * 2);
    }

    ctx.strokeStyle = aura.evolved ? 'rgba(253, 224, 71, 0.6)' : 'rgba(52, 211, 153, 0.5)';
    ctx.lineWidth = aura.evolved ? 2.5 : 1.8;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(sim.player.x, sim.player.y, r, sim.elapsed * 0.6, sim.elapsed * 0.6 + TAU);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Pickups
  renderPickups(ctx, sim);

  // 7. True Hero Silhouette Dash Afterimages + Enemy Dash Afterimages
  renderHeroAfterimages(ctx, sim);
  sim.vfx.renderAfterimages(ctx);

  // 8. Recognizable Enemies & Multi-Layered Bosses
  renderEnemies(ctx, sim);

  // 8b. Boss Death Light-Rift Collapse Effect
  if (sim.bossDeathSeq) {
    renderBossDeathRifts(ctx, sim);
  }

  // 9. Top-Down Warrior Hero
  renderPlayer(ctx, sim);

  // 10. Orbiting Solar Blades, Solar Laser & Phoenix Companions
  renderOrbitals(ctx, sim);
  renderSolarLaser(ctx, sim);
  renderPhoenixes(ctx, sim);

  // 11. Hades-Style Tapered Crescent Slashes
  renderSlashes(ctx, sim);

  // 12. High-Contrast Color-Coded Projectiles
  renderProjectiles(ctx, sim);

  // 13. Additive VFX (Lightning, Sparks, Shockwaves, Floating Damage Numbers)
  sim.vfx.renderEffects(ctx);

  // 14. Ambient Biome Motes (Embers / Sand / Starlight)
  renderAmbientMotes(ctx, sim);

  ctx.restore();

  // 15. Screen-Space Overlays (Sandstorm, Noctis Eclipse, Low-HP Pulse, Ult Vignette, Radar)
  renderScreenOverlay(ctx, sim, w, h);
}

function renderArenaFloor(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const pal = sim.biome.palette;
  const arenaR = sim.arenaRadius;
  const floorCache = getBiomeFloorCache(ctx, sim.biome.id);

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, arenaR, 0, TAU);
  ctx.clip();

  // 1. Single-pass cached procedural biome tile pattern!
  if (floorCache.pattern) {
    ctx.fillStyle = floorCache.pattern;
    ctx.fillRect(
      sim.camera.x - sim.viewW * 0.7,
      sim.camera.y - sim.viewH * 0.7,
      sim.viewW * 1.4,
      sim.viewH * 1.4,
    );
  } else {
    ctx.fillStyle = pal.floorA;
    ctx.fillRect(-arenaR, -arenaR, arenaR * 2, arenaR * 2);
  }

  // Magma biome subtle pulsing volcanic heat bloom underneath floor
  if (sim.biome.id === 'magma') {
    const heat = 0.06 + Math.sin(sim.elapsed * 2.4) * 0.03;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(249, 115, 22, ${heat})`;
    ctx.fillRect(
      sim.camera.x - sim.viewW * 0.65,
      sim.camera.y - sim.viewH * 0.65,
      sim.viewW * 1.3,
      sim.viewH * 1.3,
    );
    ctx.restore();
  }

  // 2. Grand Pre-Rendered Center Arena Mosaic (drawn once if near camera)
  const mosaicHalf = floorCache.mosaicCanvas.width * 0.5;
  if (
    Math.abs(sim.camera.x) < mosaicHalf + sim.viewW * 0.6 &&
    Math.abs(sim.camera.y) < mosaicHalf + sim.viewH * 0.6
  ) {
    ctx.drawImage(floorCache.mosaicCanvas, -mosaicHalf, -mosaicHalf);
  }

  // 3. Concentric Sacred Rune Rings (subtle architectural orientation)
  ctx.strokeStyle = pal.rune;
  const ringFractions = [0.24, 0.52, 0.8];
  ringFractions.forEach((frac, idx) => {
    const r = arenaR * frac;
    ctx.lineWidth = idx === 1 ? 1.8 : 1.2;
    ctx.setLineDash(idx === 1 ? [22, 16] : [8, 14]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  // 4. Biome Landmarks (carved recessed rune pads & ancient altar tiles)
  for (const lm of sim.landmarks) {
    if (
      Math.abs(lm.x - sim.camera.x) > 1050 ||
      Math.abs(lm.y - sim.camera.y) > 800
    ) {
      continue;
    }
    ctx.save();
    ctx.translate(lm.x, lm.y);
    ctx.rotate(lm.rotation);
    if (lm.kind === 'runePad') {
      ctx.strokeStyle = pal.rune;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, lm.radius, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, lm.radius * 0.64, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = pal.rune;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.lineWidth = 1.4;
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

  // 5. Outward-Darkening Eclipse Mist Rim Vignette (Arena Depth!)
  const rimSprite = getArenaRimSprite();
  if (rimSprite) {
    ctx.drawImage(rimSprite, -arenaR, -arenaR, arenaR * 2, arenaR * 2);
  }

  ctx.restore();

  // 6. Glowing Outer Barrier Rune Rim + Evenly Spaced Ancient Boundary Stones (camera-culled)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const rimPulse = 0.48 + Math.sin(sim.elapsed * 2.5) * 0.14;
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 5;
  ctx.globalAlpha = rimPulse;
  ctx.beginPath();
  ctx.arc(0, 0, arenaR, 0, TAU);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.setLineDash([24, 18]);
  ctx.beginPath();
  ctx.arc(0, 0, arenaR - 12, sim.elapsed * 0.05, sim.elapsed * 0.05 + TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Perimeter Boundary Monoliths
  const borderCount = Math.round(arenaR / 62);
  const cullX = sim.viewW * 0.72;
  const cullY = sim.viewH * 0.72;
  for (let i = 0; i < borderCount; i++) {
    const a = (i / borderCount) * TAU;
    const bx = Math.cos(a) * (arenaR + 12);
    const by = Math.sin(a) * (arenaR + 12);
    if (Math.abs(bx - sim.camera.x) > cullX || Math.abs(by - sim.camera.y) > cullY) {
      continue;
    }
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(a);
    ctx.fillStyle = '#14111f';
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.6;
    ctx.fillRect(-10, -14, 22, 28);
    ctx.strokeRect(-10, -14, 22, 28);
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(-3, -6, 5, 12);
    ctx.restore();
  }
}

function renderGroundDecals(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  if (sim.decals.length === 0) return;
  for (const d of sim.decals) {
    if (Math.abs(d.x - sim.camera.x) > 950 || Math.abs(d.y - sim.camera.y) > 700) continue;
    const alpha = clamp(d.life / Math.min(2.5, d.maxLife), 0, 1);
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);

    if (d.kind === 'crater') {
      ctx.globalAlpha = 0.58 * alpha;
      const craterSprite = getRadialGlowSprite(
        'decal_crater',
        [
          [0, 'rgba(5, 3, 8, 0.92)'],
          [0.65, 'rgba(20, 10, 8, 0.55)'],
          [1, 'rgba(0, 0, 0, 0)'],
        ],
        96,
        0.1,
      );
      if (craterSprite) {
        ctx.drawImage(craterSprite, -d.radius, -d.radius, d.radius * 2, d.radius * 2);
      }

      // Radiating fracture cracks with faint glowing ember rim
      ctx.strokeStyle = d.color;
      ctx.globalAlpha = 0.25 * alpha;
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU + 0.3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * d.radius * 0.2, Math.sin(a) * d.radius * 0.2);
        ctx.lineTo(Math.cos(a) * d.radius * 0.85, Math.sin(a) * d.radius * 0.85);
        ctx.stroke();
      }
    } else if (d.kind === 'scorch') {
      ctx.globalAlpha = 0.45 * alpha;
      const scorchSprite = getRadialGlowSprite(
        'decal_scorch',
        [
          [0, 'rgba(6, 4, 10, 0.85)'],
          [0.7, 'rgba(30, 12, 18, 0.4)'],
          [1, 'rgba(0, 0, 0, 0)'],
        ],
        96,
        0.04,
      );
      if (scorchSprite) {
        ctx.drawImage(scorchSprite, -d.radius, -d.radius, d.radius * 2, d.radius * 2);
      }
    } else if (d.kind === 'slash') {
      // Subtle dark-ember sword/axe gouge scratch on stone
      ctx.globalAlpha = 0.34 * alpha;
      ctx.strokeStyle = '#05040a';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-d.radius * 0.45, 0, d.radius, -0.55, 0.55);
      ctx.stroke();
      ctx.strokeStyle = d.color;
      ctx.globalAlpha = 0.16 * alpha;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else {
      // Enemy death shadow/essence residue stain
      ctx.globalAlpha = 0.3 * alpha;
      ctx.fillStyle = '#06040b';
      ctx.beginPath();
      ctx.ellipse(0, 0, d.radius, d.radius * 0.72, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = d.color;
      ctx.globalAlpha = 0.14 * alpha;
      ctx.beginPath();
      ctx.arc(0, 0, d.radius * 0.5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

function renderObstacles(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const pal = sim.biome.palette;
  for (const ob of sim.arenaObstacles) {
    if (Math.abs(ob.x - sim.camera.x) > 1050 || Math.abs(ob.y - sim.camera.y) > 800) {
      continue;
    }
    drawPillar25D(ctx, ob.x, ob.y, ob.radius, ob.style, pal.accent, pal.rune, ob.hitFlash);
  }
}

function renderBreakables(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  for (const br of sim.breakables) {
    if (Math.abs(br.x - sim.camera.x) > 1000 || Math.abs(br.y - sim.camera.y) > 760) {
      continue;
    }
    drawSolarVase(ctx, br.x, br.y, br.radius, br.kind, sim.elapsed, br.id);
  }
}

function renderShadowDomain(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const dom = sim.shadowDomain;
  if (!dom) return;
  const alpha = clamp(dom.timer / dom.maxTimer, 0, 1);
  ctx.save();
  const domSprite = getRadialGlowSprite(
    'shadow_domain',
    [
      [0, 'rgba(192, 132, 252, 0.24)'],
      [0.75, 'rgba(88, 28, 135, 0.3)'],
      [1, 'rgba(0,0,0,0)'],
    ],
    128,
    0.06,
  );
  if (domSprite) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(domSprite, dom.x - dom.radius, dom.y - dom.radius, dom.radius * 2, dom.radius * 2);
    ctx.globalAlpha = 1;
  }

  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(232, 121, 249, ${0.8 * alpha})`;
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.arc(dom.x, dom.y, dom.radius, -sim.elapsed * 2.4, -sim.elapsed * 2.4 + TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function renderDecoys(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  if (sim.decoys.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const dec of sim.decoys) {
    const p = clamp(1 - dec.timer / dec.maxTimer, 0, 1);
    ctx.save();
    ctx.translate(dec.x, dec.y);
    ctx.strokeStyle = `rgba(251, 191, 36, ${0.42 + p * 0.55})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, dec.radius * p, 0, TAU);
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.globalAlpha = 0.78 + Math.sin(sim.elapsed * 26) * 0.2;
    ctx.beginPath();
    ctx.arc(0, 0, 15 + p * 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function renderBeamLinks(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Acolyte rippling violet ally energy tethers
  if (sim.acolyteLinks.length > 0) {
    for (const ln of sim.acolyteLinks) {
      const mx = (ln.x1 + ln.x2) * 0.5;
      const my = (ln.y1 + ln.y2) * 0.5;
      const wave = Math.sin(sim.elapsed * 12 + mx * 0.02) * 14;
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(ln.x1, ln.y1);
      ctx.quadraticCurveTo(mx, my + wave, ln.x2, ln.y2);
      ctx.stroke();

      ctx.strokeStyle = '#f5d0fe';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Solon Passive: Overcharge crackling emerald beam to nearby turrets
  if (sim.overchargeLinks.length > 0) {
    for (const ln of sim.overchargeLinks) {
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.4)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(ln.x1, ln.y1);
      ctx.lineTo(ln.x2, ln.y2);
      ctx.stroke();

      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Solon Ulti: Prism Network lethal laser grid between turrets!
  if (sim.prismLinks.length > 0) {
    for (const ln of sim.prismLinks) {
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
      ctx.lineWidth = 15;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ln.x1, ln.y1);
      ctx.lineTo(ln.x2, ln.y2);
      ctx.stroke();

      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 4.5;
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
  }

  ctx.restore();
}

function renderShrine(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const s = sim.shrine!;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const shrineSprite = getRadialGlowSprite(
    'shrine_glow',
    [
      [0, 'rgba(253, 224, 71, 0.35)'],
      [0.7, 'rgba(251, 191, 36, 0.14)'],
      [1, 'rgba(251, 191, 36, 0)'],
    ],
    128,
    0.07,
  );
  if (shrineSprite) {
    ctx.drawImage(shrineSprite, s.x - s.radius, s.y - s.radius, s.radius * 2, s.radius * 2);
  }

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
    if (
      h.kind === 'playerMeteor' ||
      h.kind === 'bossMeteor' ||
      h.kind === 'magmaGeyser' ||
      h.kind === 'templeBeam' ||
      h.kind === 'shadowRift' ||
      h.kind === 'solarPillar' ||
      h.kind === 'volatileBlast'
    ) {
      const progress = clamp(1 - h.timer / h.maxTimer, 0, 1);
      const isFriendly = h.kind === 'playerMeteor' || h.kind === 'solarPillar';
      ctx.save();
      ctx.fillStyle =
        h.kind === 'solarPillar' || h.kind === 'templeBeam'
          ? 'rgba(253, 224, 71, 0.14)'
          : h.kind === 'shadowRift'
            ? 'rgba(168, 85, 247, 0.18)'
            : isFriendly
              ? 'rgba(251, 146, 60, 0.15)'
              : 'rgba(244, 63, 94, 0.16)';
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius, 0, TAU);
      ctx.fill();

      // Inner expanding danger fill
      ctx.fillStyle =
        h.kind === 'solarPillar' || h.kind === 'templeBeam'
          ? 'rgba(253, 224, 71, 0.34)'
          : h.kind === 'shadowRift'
            ? 'rgba(192, 132, 252, 0.34)'
            : 'rgba(249, 115, 22, 0.34)';
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius * progress, 0, TAU);
      ctx.fill();

      // Outer border + rotating inner rune telegraph circle
      ctx.strokeStyle = h.color;
      ctx.lineWidth = h.kind === 'volatileBlast' || h.kind === 'solarPillar' ? 3 : 2.2;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius * 0.72, sim.elapsed * 2.4, sim.elapsed * 2.4 + TAU);
      ctx.stroke();
      ctx.setLineDash([]);

      // Sharp additive white-gold core flare right before detonation!
      if (progress > 0.82) {
        const flashP = (progress - 0.82) / 0.18;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255, 251, 235, ${0.65 * flashP})`;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius * (0.45 + flashP * 0.45), 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      if ((h.kind === 'solarPillar' || h.kind === 'templeBeam') && progress > 0.3) {
        ctx.globalCompositeOperation = 'lighter';
        const colW = h.radius * (0.42 + progress * 0.58);
        const colSprite = getSolarColumnSprite();
        if (colSprite) {
          ctx.globalAlpha = progress;
          ctx.drawImage(colSprite, h.x - colW, h.y - 720, colW * 2, 720);
          ctx.globalAlpha = 1;
        }
      }

      if (h.kind === 'shadowRift') {
        ctx.strokeStyle = '#f5d0fe';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(h.x - h.radius * 0.65, h.y - h.radius * 0.2);
        ctx.lineTo(h.x - h.radius * 0.15, h.y + h.radius * 0.14);
        ctx.lineTo(h.x + h.radius * 0.25, h.y - h.radius * 0.16);
        ctx.lineTo(h.x + h.radius * 0.65, h.y + h.radius * 0.22);
        ctx.stroke();
      }

      if ((h.kind === 'playerMeteor' || h.kind === 'bossMeteor') && progress > 0.5) {
        const drop = (1 - progress) / 0.5;
        ctx.globalCompositeOperation = 'lighter';
        const mx = h.x + drop * 120;
        const my = h.y - drop * 400;
        ctx.fillStyle = h.color;
        ctx.beginPath();
        ctx.arc(mx, my, 18 + progress * 16, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(mx, my, 9 + progress * 7, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (h.kind === 'playerBurn' || h.kind === 'sacredSigil' || h.kind === 'enemyBurn') {
      const alpha = clamp(h.timer / h.maxTimer, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const burnSprite =
        h.kind === 'sacredSigil'
          ? getRadialGlowSprite(
              'burn_sigil',
              [
                [0, 'rgba(254, 240, 138, 0.4)'],
                [0.7, 'rgba(251, 191, 36, 0.22)'],
                [1, 'rgba(251, 191, 36, 0)'],
              ],
              128,
              0.05,
            )
          : h.kind === 'enemyBurn'
            ? getRadialGlowSprite(
                'burn_enemy',
                [
                  [0, 'rgba(244, 63, 94, 0.44)'],
                  [0.65, 'rgba(234, 88, 12, 0.26)'],
                  [1, 'rgba(244, 63, 94, 0)'],
                ],
                128,
                0.05,
              )
            : getRadialGlowSprite(
                'burn_player',
                [
                  [0, 'rgba(253, 224, 71, 0.32)'],
                  [0.65, 'rgba(249, 115, 22, 0.22)'],
                  [1, 'rgba(249, 115, 22, 0)'],
                ],
                128,
                0.05,
              );
      if (burnSprite) {
        ctx.globalAlpha = alpha;
        ctx.drawImage(burnSprite, h.x - h.radius, h.y - h.radius, h.radius * 2, h.radius * 2);
        ctx.globalAlpha = 1;
      }

      if (h.kind === 'sacredSigil') {
        ctx.strokeStyle = `rgba(253, 224, 71, ${0.78 * alpha})`;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius * 0.92, sim.elapsed * 1.5, sim.elapsed * 1.5 + TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    } else if (h.kind === 'voidAnomaly') {
      const alpha = clamp(h.timer / h.maxTimer, 0, 1);
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.globalCompositeOperation = 'lighter';
      const voidSprite = getRadialGlowSprite(
        'void_anomaly',
        [
          [0, 'rgba(56, 189, 248, 0.44)'],
          [0.55, 'rgba(168, 85, 247, 0.24)'],
          [1, 'rgba(0,0,0,0)'],
        ],
        128,
        0.04,
      );
      if (voidSprite) {
        ctx.globalAlpha = alpha;
        ctx.drawImage(voidSprite, -h.radius, -h.radius, h.radius * 2, h.radius * 2);
        ctx.globalAlpha = 1;
      }

      ctx.rotate(-sim.elapsed * 3.8);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([16, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * (0.4 + 0.45 * alpha), 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    } else if (h.kind === 'sniperLine') {
      const a = h.angle ?? 0;
      const len = h.length ?? 760;
      const p = clamp(1 - h.timer / h.maxTimer, 0, 1);
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(a);
      ctx.globalCompositeOperation = 'lighter';
      // Outer red laser glow narrowing tightly right before firing!
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.35 + p * 0.6})`;
      ctx.lineWidth = 7 - p * 4.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();

      ctx.strokeStyle = p > 0.7 ? '#ffffff' : '#fef08a';
      ctx.lineWidth = 1.5;
      ctx.setLineDash(p > 0.65 ? [] : [10, 8]);
      ctx.stroke();
      ctx.restore();
    } else if (h.kind === 'chargeLine') {
      const a = h.angle ?? 0;
      const len = h.length ?? 400;
      const w = h.width ?? 24;
      const progress = clamp(1 - h.timer / h.maxTimer, 0, 1);
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(a);
      ctx.fillStyle = `rgba(244, 63, 94, ${0.14 + progress * 0.25})`;
      ctx.fillRect(0, -w * 0.5, len, w);
      ctx.strokeStyle = progress > 0.7 ? '#fde047' : h.color;
      ctx.lineWidth = 2.2;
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
        ctx.strokeStyle = `rgba(244, 63, 94, ${0.35 + p * 0.6})`;
        ctx.lineWidth = 2.5 + p * 4.5;
        ctx.setLineDash([14, 10]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len, 0);
        ctx.stroke();
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = h.color;
        ctx.globalAlpha = 0.58;
        ctx.fillRect(0, -w * 0.7, len, w * 1.4);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.95;
        ctx.fillRect(0, -w * 0.26, len, w * 0.52);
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
    } else if (pk.kind === 'buffSpeed') {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(pk.x, pk.y + bob, 9.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(pk.x - 2, pk.y - 6 + bob);
      ctx.lineTo(pk.x + 4, pk.y + bob);
      ctx.lineTo(pk.x - 2, pk.y + 6 + bob);
      ctx.closePath();
      ctx.fill();
    } else if (pk.kind === 'buffFury') {
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(pk.x, pk.y + bob, 9.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(pk.x, pk.y + bob, 4.5, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

function renderHeroAfterimages(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  if (sim.heroAfterimages.length === 0) return;
  for (const ghost of sim.heroAfterimages) {
    const ratio = clamp(ghost.life / ghost.maxLife, 0, 1);
    drawHeroSprite(ctx, {
      heroId: sim.hero.id,
      x: ghost.x,
      y: ghost.y,
      radius: sim.player.radius,
      aimAngle: ghost.aimAngle,
      walkPhase: ghost.walkPhase,
      moveAngle: ghost.moveAngle,
      isMoving: true,
      attackSwing: 0,
      swingDir: 1,
      elapsed: sim.elapsed,
      color: sim.hero.color,
      secondaryColor: sim.hero.secondaryColor,
      isGhost: true,
      ghostAlpha: ratio * 0.48,
    });
  }
}

function renderEnemies(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  for (const e of sim.enemies) {
    if (e.kind === 'boss') {
      drawBossSprite(ctx, {
        bossType: e.bossType ?? 'malakor',
        x: e.x,
        y: e.y,
        radius: e.radius,
        facingAngle: e.facingAngle,
        elapsed: sim.elapsed,
        color: e.color,
        coreColor: e.coreColor,
        phase: e.bossPhase,
        hitFlash: e.hitFlash,
        introTimer: e.introTimer,
        phaseInvulnTimer: e.phaseInvulnTimer,
      });
    } else {
      drawEnemySprite(ctx, {
        kind: e.kind,
        x: e.x,
        y: e.y,
        radius: e.radius,
        facingAngle: e.facingAngle,
        animPhase: e.animPhase,
        elapsed: sim.elapsed,
        color: e.color,
        coreColor: e.coreColor,
        hitFlash: e.hitFlash,
        slowed: e.slowTimer > 0,
        buffed: e.buffTimer > 0,
        isDashing: e.state === 'dash',
        sealStacks: e.sealStacks,
      });

      if (e.hp < e.maxHp) {
        const bw = e.radius * 2.1;
        const bh = 4;
        const bx = e.x - bw * 0.5;
        const by = e.y - e.radius - 13;
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = e.kind === 'elite' ? '#fbbf24' : '#f43f5e';
        ctx.fillRect(bx, by, bw * clamp(e.hp / e.maxHp, 0, 1), bh);
      }
    }
  }
}

function renderBossDeathRifts(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const seq = sim.bossDeathSeq;
  if (!seq) return;
  const p = clamp(1 - seq.timer / seq.maxTimer, 0, 1);
  ctx.save();
  ctx.translate(seq.x, seq.y);
  ctx.globalCompositeOperation = 'lighter';

  // Expanding radiant collapse core
  const r = 50 + p * 220;
  const deathSprite = getRadialGlowSprite(
    `boss_death_${seq.coreColor}`,
    [
      [0, 'rgba(255, 255, 255, 0.85)'],
      [0.45, `${seq.coreColor}aa`],
      [1, 'rgba(0,0,0,0)'],
    ],
    128,
    0.04,
  );
  if (deathSprite) {
    ctx.globalAlpha = 1 - p * 0.4;
    ctx.drawImage(deathSprite, -r, -r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  // Cracking light rifts radiating outward!
  const riftCount = 8;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3.5 * (1 - p * 0.5);
  for (let i = 0; i < riftCount; i++) {
    const a = (i / riftCount) * TAU + p * 0.8;
    const len = 85 + p * 240;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a + 0.08) * len * 0.5, Math.sin(a + 0.08) * len * 0.5);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.restore();
}

function renderPlayer(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const p = sim.player;
  const hero = sim.hero;

  drawHeroSprite(ctx, {
    heroId: hero.id,
    x: p.x,
    y: p.y,
    radius: p.radius,
    aimAngle: p.aimAngle,
    walkPhase: p.walkPhase,
    moveAngle: p.moveAngle,
    isMoving: p.isMoving,
    attackSwing: clamp(p.attackAnimTimer / 0.2, 0, 1),
    swingDir: p.attackSwingDir,
    elapsed: sim.elapsed,
    color: hero.color,
    secondaryColor: hero.secondaryColor,
    hurtFlash: p.hurtFlash,
    invulnBlink: p.invulnTimer > 0 && Math.floor(sim.elapsed * 20) % 2 === 0,
    shield: p.shield,
    berserkActive: p.berserkTimer > 0,
    korKaniBonus: sim.getBerserkerBloodBonus(),
    focusStacks: p.focusStacks,
    guaranteedCrit: p.guaranteedCrit,
    buffSpeed: p.buffSpeedTimer > 0,
    buffFury: p.buffFuryTimer > 0,
  });
}

function renderBlackHoles(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  if (sim.blackHoles.length === 0) return;
  for (const bh of sim.blackHoles) {
    ctx.save();
    ctx.translate(bh.x, bh.y);

    ctx.globalCompositeOperation = 'lighter';
    const bhSprite = getRadialGlowSprite(
      bh.evolved ? 'bh_evo' : 'bh_base',
      [
        [0, 'rgba(168, 85, 247, 0.62)'],
        [0.5, bh.evolved ? 'rgba(251, 191, 36, 0.28)' : 'rgba(139, 92, 246, 0.24)'],
        [1, 'rgba(0,0,0,0)'],
      ],
      128,
      0.08,
    );
    if (bhSprite) {
      ctx.drawImage(bhSprite, -bh.radius, -bh.radius, bh.radius * 2, bh.radius * 2);
    }

    ctx.rotate(-sim.elapsed * (bh.evolved ? 4.5 : 3.2));
    ctx.strokeStyle = bh.evolved ? '#fde047' : '#c084fc';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([16, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, bh.radius * 0.72, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, bh.radius * 0.42, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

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
    drawTurretObelisk(
      ctx,
      t.x,
      t.y,
      t.angle,
      clamp(t.life / t.maxLife, 0, 1),
      t.color,
      t.evolved,
      sim.elapsed,
    );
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

    ctx.fillStyle = laser.evolved ? 'rgba(249, 115, 22, 0.58)' : 'rgba(251, 191, 36, 0.48)';
    ctx.fillRect(16, -beamW * 0.65, beamLen, beamW * 1.3);

    ctx.fillStyle = '#fde047';
    ctx.fillRect(16, -beamW * 0.35, beamLen, beamW * 0.7);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(16, -beamW * 0.14, beamLen, beamW * 0.28);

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
    const tr = bird.trail;
    if (tr.count > 1) {
      ctx.strokeStyle = bird.evolved ? '#fde047' : '#fb923c';
      ctx.lineWidth = bird.evolved ? 14 : 9;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      const start = (tr.head - tr.count + tr.capacity) % tr.capacity;
      for (let i = 0; i < tr.count; i++) {
        const idx = (start + i) % tr.capacity;
        if (i === 0) ctx.moveTo(tr.xs[idx], tr.ys[idx]);
        else ctx.lineTo(tr.xs[idx], tr.ys[idx]);
      }
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(bird.x, bird.y);
    ctx.rotate(bird.angle);

    const wingFlap = Math.sin(sim.elapsed * 18) * 7;
    const s = bird.evolved ? 1.35 : 1.0;
    ctx.scale(s, s);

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
  const size = orb.evolved ? 18 : 13 + orb.level * 0.9;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  ctx.strokeStyle = orb.evolved ? 'rgba(253, 224, 71, 0.3)' : 'rgba(251, 191, 36, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(sim.player.x, sim.player.y, orbitRadius, 0, TAU);
  ctx.stroke();

  for (let i = 0; i < count; i++) {
    const a = sim.orbitalAngle + (i / count) * TAU;
    const ox = sim.player.x + Math.cos(a) * orbitRadius;
    const oy = sim.player.y + Math.sin(a) * orbitRadius;

    // Glowing arc trail
    ctx.strokeStyle = orb.evolved ? '#f97316' : '#fbbf24';
    ctx.lineWidth = size * 0.65;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(sim.player.x, sim.player.y, orbitRadius, a - 0.42, a);
    ctx.stroke();

    // Gleaming Orbiting Solar Blade / Sword!
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(a + Math.PI * 0.5);
    ctx.fillStyle = orb.evolved ? '#f97316' : '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(size * 1.45, 0);
    ctx.lineTo(-size * 0.6, -size * 0.42);
    ctx.lineTo(-size * 0.9, 0);
    ctx.lineTo(-size * 0.6, size * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(size * 0.2, 0, size * 0.72, size * 0.16, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function renderSlashes(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  if (sim.slashes.length === 0) return;
  for (const s of sim.slashes) {
    drawCrescentSlash(ctx, s.x, s.y, s.angle, s.arc, s.radius, s.color, s.life / s.maxLife);
  }
}

function renderProjectiles(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  const projs = sim.projectiles;
  const len = projs.length;
  if (len === 0) return;

  let hasAdditive = false;

  // PASS 1: Non-additive high-contrast enemy bullets (no composite-op switches or per-bullet save/restore!)
  for (let i = 0; i < len; i++) {
    const pr = projs[i];
    if (pr.dead) continue;
    if (pr.fromPlayer) {
      hasAdditive = true;
      continue;
    }

    if (pr.kind === 'sniperBeam') {
      hasAdditive = true;
      const ang = Math.atan2(pr.vy, pr.vx);
      const beamLen = pr.radius * 5.8;
      ctx.translate(pr.x, pr.y);
      ctx.rotate(ang);
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(-beamLen * 0.5, -pr.radius * 0.95, beamLen, pr.radius * 1.9);
      ctx.rotate(-ang);
      ctx.translate(-pr.x, -pr.y);
    } else {
      // Dark outer contrast ring so enemy orbs stand out immediately in bullet hell!
      ctx.fillStyle = '#14040a';
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius + 3.2, 0, TAU);
      ctx.fill();

      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius + 1, 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#fff1f2';
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius * 0.52, 0, TAU);
      ctx.fill();
    }
  }

  if (!hasAdditive) return;

  // PASS 2: Single batched additive pass for ALL player projectiles + sniper beam cores!
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // 2a. Player projectile luminous trails (single globalAlpha = 0.42 batch)
  ctx.globalAlpha = 0.42;
  ctx.lineCap = 'round';
  for (let i = 0; i < len; i++) {
    const pr = projs[i];
    if (pr.dead || !pr.fromPlayer) continue;
    const tr = pr.trail;
    if (!tr || tr.count < 2) continue;
    ctx.strokeStyle = pr.color;
    ctx.lineWidth = pr.radius * 1.05;
    ctx.beginPath();
    const start = (tr.head - tr.count + tr.capacity) % tr.capacity;
    for (let k = 0; k < tr.count; k++) {
      const idx = (start + k) % tr.capacity;
      if (k === 0) ctx.moveTo(tr.xs[idx], tr.ys[idx]);
      else ctx.lineTo(tr.xs[idx], tr.ys[idx]);
    }
    ctx.lineTo(pr.x, pr.y);
    ctx.stroke();
  }

  // 2b. Additive cores & bodies (single globalAlpha = 1 batch)
  ctx.globalAlpha = 1;
  for (let i = 0; i < len; i++) {
    const pr = projs[i];
    if (pr.dead) continue;

    if (!pr.fromPlayer) {
      if (pr.kind !== 'sniperBeam') continue;
      const ang = Math.atan2(pr.vy, pr.vx);
      const beamLen = pr.radius * 5.8;
      ctx.translate(pr.x, pr.y);
      ctx.rotate(ang);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-beamLen * 0.48, -pr.radius * 0.65, beamLen * 0.96, pr.radius * 1.3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-beamLen * 0.42, -pr.radius * 0.25, beamLen * 0.84, pr.radius * 0.5);
      ctx.rotate(-ang);
      ctx.translate(-pr.x, -pr.y);
      continue;
    }

    if (pr.kind === 'plasma') {
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius * 1.35, 0, TAU);
      ctx.fill();
      ctx.fillStyle = pr.coreColor;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius * 0.6, 0, TAU);
      ctx.fill();
      continue;
    }

    const ang = Math.atan2(pr.vy, pr.vx);
    ctx.translate(pr.x, pr.y);
    ctx.rotate(ang);

    if (pr.kind === 'starBeam') {
      const beamLen = pr.radius * 4.4;
      const beamW = pr.radius * 1.2;
      ctx.fillStyle = pr.color;
      ctx.fillRect(-beamLen * 0.5, -beamW * 0.65, beamLen, beamW * 1.3);
      ctx.fillStyle = pr.coreColor;
      ctx.fillRect(-beamLen * 0.45, -beamW * 0.28, beamLen * 0.9, beamW * 0.56);
    } else if (pr.kind === 'magmaWave') {
      ctx.strokeStyle = pr.color;
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.arc(-8, 0, pr.radius * 1.35, -1.05, 1.05);
      ctx.stroke();
      ctx.strokeStyle = pr.coreColor;
      ctx.lineWidth = 4.5;
      ctx.stroke();
    } else if (pr.kind === 'spear' || pr.kind === 'dagger' || pr.kind === 'homing') {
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
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(-6, 0, pr.radius * 1.2, -0.9, 0.9);
      ctx.stroke();
      ctx.strokeStyle = pr.coreColor;
      ctx.lineWidth = 2.2;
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

    ctx.rotate(-ang);
    ctx.translate(-pr.x, -pr.y);
  }

  ctx.restore();
}

function renderAmbientMotes(ctx: CanvasRenderingContext2D, sim: SolarisSimulation): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = sim.biome.palette.ambient;
  for (const m of sim.ambientMotes) {
    if (Math.abs(m.x - sim.camera.x) > 1000 || Math.abs(m.y - sim.camera.y) > 750) {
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
  const cy = h - r - 126;
  const scale = (r - 6) / sim.arenaRadius;

  ctx.save();
  ctx.fillStyle = 'rgba(10, 8, 18, 0.72)';
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - r + 6, cy);
  ctx.lineTo(cx + r - 6, cy);
  ctx.moveTo(cx, cy - r + 6);
  ctx.lineTo(cx, cy + r - 6);
  ctx.stroke();

  ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
  for (const ob of sim.arenaObstacles) {
    ctx.beginPath();
    ctx.arc(cx + ob.x * scale, cy + ob.y * scale, 2.2, 0, TAU);
    ctx.fill();
  }

  if (sim.shrine && sim.shrine.active) {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx + sim.shrine.x * scale, cy + sim.shrine.y * scale, 4, 0, TAU);
    ctx.fill();
  }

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
  // 1. Desert Sandstorm sweeping wind streaks
  if (sim.sandstorm.active) {
    const fade = clamp(
      Math.min(sim.sandstorm.timer, sim.sandstorm.maxTimer - sim.sandstorm.timer) * 2.5,
      0,
      1,
    );
    ctx.save();
    ctx.fillStyle = `rgba(251, 146, 60, ${0.09 * fade})`;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = `rgba(253, 186, 116, ${0.38 * fade})`;
    ctx.lineWidth = 2;
    const ang = Math.atan2(sim.sandstorm.dirY, sim.sandstorm.dirX);
    for (let i = 0; i < 28; i++) {
      const seed = i * 97.3;
      const sx =
        (((sim.elapsed * 950 * sim.sandstorm.dirX + seed * 31) % (w + 200)) + (w + 200)) %
          (w + 200) -
        100;
      const sy =
        (((sim.elapsed * 950 * sim.sandstorm.dirY + seed * 57) % (h + 200)) + (h + 200)) %
          (h + 200) -
        100;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(ang) * 95, sy + Math.sin(ang) * 95);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Noctis Phase 3 Eclipse Darkness Narrowing (cached offscreen mask)
  if (sim.eclipseDarknessTimer > 0) {
    const intensity = clamp(Math.min(sim.eclipseDarknessTimer, 1.0), 0, 1);
    const px = (sim.player.x - sim.camera.x) * sim.camera.zoom + w * 0.5;
    const py = (sim.player.y - sim.camera.y) * sim.camera.zoom + h * 0.5;
    const r = Math.max(w, h) * 0.44;
    const mask = getEclipseMaskSprite();
    if (mask) {
      ctx.save();
      ctx.globalAlpha = intensity;
      ctx.drawImage(mask, px - r, py - r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(4, 2, 10, 0.9)';
      const topH = Math.max(0, py - r);
      const botY = py + r;
      const botH = Math.max(0, h - botY);
      const leftW = Math.max(0, px - r);
      const rightX = px + r;
      const rightW = Math.max(0, w - rightX);
      if (topH > 0) ctx.fillRect(0, 0, w, topH);
      if (botH > 0) ctx.fillRect(0, botY, w, botH);
      if (leftW > 0) ctx.fillRect(0, topH, leftW, h - topH - botH);
      if (rightW > 0) ctx.fillRect(rightX, topH, rightW, h - topH - botH);
      ctx.restore();
    }
  }

  // 3. Base subtle cinematic vignette (cached offscreen canvas, rebuilt only on resize)
  const baseVig = getScreenVignetteCanvas('base', w, h);
  if (baseVig) {
    ctx.drawImage(baseVig, 0, 0, w, h);
  }

  // 4. Low HP (<30%) Pulsing Crimson Edge Warning Vignette!
  const hpRatio = sim.player.hp / Math.max(1, sim.player.maxHp);
  if (hpRatio < 0.3 && sim.player.hp > 0) {
    const danger = (0.3 - hpRatio) / 0.3;
    const pulse = 0.55 + Math.sin(sim.elapsed * 7.5) * 0.45;
    const lowVig = getScreenVignetteCanvas('lowHp', w, h);
    if (lowVig) {
      ctx.save();
      ctx.globalAlpha = (0.22 + danger * 0.28) * pulse;
      ctx.drawImage(lowVig, 0, 0, w, h);
      ctx.restore();
    }
  }

  // 5. Ultimate 0.22s Cinematic Edge Focus Vignette!
  if (sim.ultCinematicTimer > 0) {
    const uAlpha = clamp(sim.ultCinematicTimer / 0.22, 0, 1);
    const ultVig = getScreenVignetteCanvas('ult', w, h);
    if (ultVig) {
      ctx.save();
      ctx.globalAlpha = uAlpha;
      ctx.drawImage(ultVig, 0, 0, w, h);
      ctx.restore();
    }
  }

  // 6. Off-screen Beacons (Shrine, Boss, or last <= 3 enemies)
  if (sim.shrine && sim.shrine.active) {
    drawOffscreenPointer(ctx, sim, sim.shrine.x, sim.shrine.y, w, h, '#fde047', 14);
  }
  const boss = sim.enemies.find((e) => e.kind === 'boss');
  if (boss) {
    drawOffscreenPointer(ctx, sim, boss.x, boss.y, w, h, '#e879f9', 15);
  } else if (sim.waveEnemiesToSpawn === 0 && sim.enemies.length > 0 && sim.enemies.length <= 3) {
    for (const e of sim.enemies) {
      drawOffscreenPointer(ctx, sim, e.x, e.y, w, h, '#fb7185', 11);
    }
  }

  // 7. Mini-Radar
  renderMiniRadar(ctx, sim, w, h);

  // 8. Impact Flash
  if (sim.camera.flashAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = sim.camera.flashAlpha;
    ctx.fillStyle = sim.camera.flashColor;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}
