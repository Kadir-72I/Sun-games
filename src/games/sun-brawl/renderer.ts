import {
  drawKoEffect,
  drawStylizedBrawler,
  drawStylizedTurret,
  type BrawlerDrawOpts,
} from './brawlerSprites';
import { BRAWLERS } from './data';
import {
  drawAnimatedWater,
  drawArmoredHeistSafe,
  drawAutoTiledWalls,
  drawBrokenTileRubble,
  drawMergedBushes,
  drawSpecialFloorTile,
  drawToxicGasClouds,
  getBiomeFloorCanvas,
  getCraterSprite,
  getFireRingSprite,
  getGlowSprite,
  getMinimapBaseCanvas,
  getPoisonPuddleSprite,
  getTracerSprite,
} from './mapArt';
import { TILE_SIZE } from './maps';
import type { SunBrawlSimulation } from './simulation';
import type { BrawlerId, BrawlPinKind, FighterEntity } from './types';

export interface ActiveAimPreview {
  kind: 'none' | 'primary' | 'super' | 'gadget';
  angle: number;
  dist: number;
  cancelled: boolean;
}

const sortedFightersScratch: FighterEntity[] = [];
function compareFighterY(a: FighterEntity, b: FighterEntity): number {
  return a.y - b.y;
}
const lightningPtsX = new Float32Array(7);
const lightningPtsY = new Float32Array(7);

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Draws our 360-degree animated 2.5D stylized Brawl Stars character (replaces old static PNGs).
 */
export function drawBrawlerCharacter(
  ctx: CanvasRenderingContext2D,
  brawlerId: BrawlerId,
  x: number,
  y: number,
  facing: number,
  walkCycle: number,
  scale = 1,
  opts?: BrawlerDrawOpts,
): void {
  drawStylizedBrawler(ctx, brawlerId, x, y, facing, walkCycle, scale, opts);
}

export function computeBrawlCameraZoom(viewW: number, viewH: number): number {
  const scale = Math.min(viewW / 1280, viewH / 720);
  return Math.max(0.62, Math.min(1.38, scale));
}

export function renderBrawlArena(
  ctx: CanvasRenderingContext2D,
  sim: SunBrawlSimulation,
  viewW: number,
  viewH: number,
  camX: number,
  camY: number,
  aim: ActiveAimPreview,
  timeSec: number,
): void {
  const local = sim.getLocalFighter();
  const shakeX = sim.screenShake > 0.2 ? (Math.random() - 0.5) * sim.screenShake : 0;
  const shakeY = sim.screenShake > 0.2 ? (Math.random() - 0.5) * sim.screenShake : 0;

  // Outer Backdrop matched to all 5 Biomes!
  ctx.fillStyle =
    sim.map.id === 'crystal_mine'
      ? '#211535'
      : sim.map.id === 'super_stadium'
        ? '#173b1a'
        : sim.map.id === 'heist_vault'
          ? '#161e2e'
          : sim.map.id === 'knockout_ruins'
            ? '#664825'
            : '#733e1c';
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  // Fair responsive viewport scaling (referenced to 1280x720) + smooth Match-Intro zoom-in!
  const baseZoom = computeBrawlCameraZoom(viewW, viewH);
  const introZoom = sim.introTimer > 0 ? 1 + (sim.introTimer / 1.45) * 0.16 : 1;
  const totalZoom = baseZoom * introZoom;
  ctx.translate(viewW * 0.5, viewH * 0.5);
  if (totalZoom !== 1) ctx.scale(totalZoom, totalZoom);
  ctx.translate(Math.round(-camX + shakeX), Math.round(-camY + shakeY));

  const halfVisW = (viewW * 0.56) / totalZoom;
  const halfVisH = (viewH * 0.56) / totalZoom;
  const minC = Math.max(0, Math.floor((camX - halfVisW) / TILE_SIZE) - 1);
  const maxC = Math.min(sim.map.cols - 1, Math.ceil((camX + halfVisW) / TILE_SIZE) + 1);
  const minR = Math.max(0, Math.floor((camY - halfVisH) / TILE_SIZE) - 1);
  const maxR = Math.min(sim.map.rows - 1, Math.ceil((camY + halfVisH) / TILE_SIZE) + 1);

  // === 1. OFFSCREEN-CACHED 5-BIOME ARENA FLOOR (VIEWPORT-CROPPED BLIT!) ===
  const cachedFloor = getBiomeFloorCanvas(sim.map);
  if (cachedFloor) {
    const padX = halfVisW + Math.abs(shakeX) + 8;
    const padY = halfVisH + Math.abs(shakeY) + 8;
    const sx = Math.max(0, Math.floor(camX - padX));
    const sy = Math.max(0, Math.floor(camY - padY));
    const ex = Math.min(cachedFloor.width, Math.ceil(camX + padX));
    const ey = Math.min(cachedFloor.height, Math.ceil(camY + padY));
    const sw = ex - sx;
    const sh = ey - sy;
    if (sw > 0 && sh > 0) {
      ctx.drawImage(cachedFloor, sx, sy, sw, sh, sx, sy, sw, sh);
    }
  } else {
    ctx.fillStyle = '#e4bc73';
    ctx.fillRect(0, 0, sim.worldWidth, sim.worldHeight);
  }

  // Persistent Broken Wall Rubble Marks on floor
  drawBrokenTileRubble(ctx, sim.getBrokenTileIndices(), sim.map.cols, minC, maxC, minR, maxR);

  // Shimmering Water + Interactive Special Floor Tiles (Goals, Gem Mine, Jump Pads, Speed Tiles)
  const getTileBound = (c: number, r: number) => sim.getTile(c, r);
  drawAnimatedWater(ctx, sim.map, getTileBound, minC, maxC, minR, maxR, timeSec);
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const tile = sim.getTile(c, r);
      if (tile === 'goal_blue' || tile === 'goal_red' || tile === 'gem_mine' || tile === 'jump_pad' || tile === 'speed_tile') {
        drawSpecialFloorTile(ctx, sim.map, tile, c, r, timeSec, sim.gemSpawnTimer);
      }
    }
  }

  // Perimeter Animated Props (Stadium Bleachers/Flags, Mine Crystals/Lanterns, Canyon Cacti)
  drawMapEnvironmentDecor(ctx, sim, timeSec);

  // Persistent Ground Decals (Craters, Scorch, Cracked Earth, Toxic Puddles!)
  const craterSprite = sim.decals.length > 0 ? getCraterSprite() : null;
  const poisonSprite = sim.decals.length > 0 ? getPoisonPuddleSprite() : null;
  for (const dc of sim.decals) {
    const fade = Math.min(1, dc.ttl / Math.min(2.5, dc.maxTtl));
    ctx.save();
    ctx.translate(dc.x, dc.y);
    ctx.rotate(dc.rot);
    if (dc.kind === 'crater' || dc.kind === 'scorch') {
      ctx.globalAlpha = fade * (dc.kind === 'crater' ? 0.55 : 0.4);
      if (craterSprite) {
        ctx.drawImage(craterSprite, -dc.radius, -dc.radius * 0.74, dc.radius * 2, dc.radius * 1.48);
      }
    } else if (dc.kind === 'crack') {
      ctx.globalAlpha = fade * 0.65;
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * dc.radius * 0.5, Math.sin(a) * dc.radius * 0.42);
        ctx.lineTo(Math.cos(a + 0.22) * dc.radius * 0.92, Math.sin(a + 0.22) * dc.radius * 0.75);
        ctx.stroke();
      }
    } else if (dc.kind === 'poison') {
      ctx.globalAlpha = fade * 0.45;
      if (poisonSprite) {
        ctx.drawImage(poisonSprite, -dc.radius, -dc.radius * 0.78, dc.radius * 2, dc.radius * 1.56);
      }
    }
    ctx.restore();
  }

  // Ground Scorched Crater Decals from legacy particles (drawn beneath fighters!)
  let legacyCraterSprite: HTMLCanvasElement | null = null;
  for (const fx of sim.particles) {
    if (fx.shape !== 'crater') continue;
    if (!legacyCraterSprite) legacyCraterSprite = craterSprite ?? getCraterSprite();
    if (!legacyCraterSprite) continue;
    ctx.save();
    ctx.globalAlpha = fx.alpha;
    ctx.drawImage(legacyCraterSprite, fx.x - fx.size, fx.y - fx.size * 0.72, fx.size * 2, fx.size * 1.44);
    ctx.restore();
  }

  // === 2. GROUND ZONES (Heal Rings, Mines & Titan Hyper Fire Ring!) ===
  let fireRingSprite: HTMLCanvasElement | null = null;
  for (const z of sim.zones) {
    if (z.kind === 'heal_ring') {
      ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (z.kind === 'fire_ring') {
      const fPulse = 0.85 + Math.sin(timeSec * 12) * 0.12;
      if (!fireRingSprite) fireRingSprite = getFireRingSprite();
      if (fireRingSprite) {
        ctx.drawImage(fireRingSprite, z.x - z.radius, z.y - z.radius, z.radius * 2, z.radius * 2);
      }
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 4.5 * fPulse;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ec4899';
      ctx.beginPath();
      ctx.arc(z.x, z.y, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // === 3. PRO BRAWL STARS WALL-CLIPPED AIM TELEGRAPHS (NORMAL / SUPER / GADGET / CANCEL) ===
  if (local && local.alive && local.jumpZ < 5 && aim.kind !== 'none') {
    drawProAimTelegraph(ctx, sim, local, aim, timeSec);
  }

  // === 4. AUTO-TILED SEAMLESS 2.5D WALLS & RIVETED STEEL BLOCKS (OFFSCREEN-BAKED!) ===
  drawAutoTiledWalls(ctx, sim.map, getTileBound, minC, maxC, minR, maxR, sim.getBrokenTileCount());

  // === 5. POWER CUBE CRATES (Showdown!) ===
  for (const cr of sim.crates) {
    ctx.save();
    ctx.fillStyle = 'rgba(15,23,42,0.34)';
    roundRect(ctx, cr.x - 22, cr.y - 14, 48, 42, 7);
    ctx.fill();

    ctx.fillStyle = cr.hitFlash > 0 ? '#ffffff' : '#78350f';
    roundRect(ctx, cr.x - 24, cr.y - 20, 48, 42, 8);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.fillStyle = cr.hitFlash > 0 ? '#ffffff' : '#d97706';
    roundRect(ctx, cr.x - 24, cr.y - 34, 48, 38, 8);
    ctx.fill();
    ctx.stroke();

    // Diagonal wooden plank detail
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cr.x - 18, cr.y - 28);
    ctx.lineTo(cr.x + 18, cr.y - 2);
    ctx.stroke();

    // Glowing Green Power Cube emblem
    ctx.fillStyle = '#22c55e';
    roundRect(ctx, cr.x - 11, cr.y - 24, 22, 20, 5);
    ctx.fill();
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#ecfdf5';
    ctx.font = '900 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡', cr.x, cr.y - 13);

    if (cr.hp < cr.maxHp) {
      ctx.fillStyle = '#0f172a';
      roundRect(ctx, cr.x - 26, cr.y - 48, 52, 10, 4);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      roundRect(ctx, cr.x - 24, cr.y - 46, 48 * Math.max(0, cr.hp / cr.maxHp), 6, 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // === 5B. ARMORED 2.5D HEIST SAFES (60% / 25% Cracks, Smoke & Sparks!) ===
  for (const sf of sim.safes) {
    drawArmoredHeistSafe(ctx, sf, timeSec);
  }

  // === 6. PICKUPS (Glowing Power Cubes & Sparkling Gems — cached glow sprites, zero shadowBlur!) ===
  for (const pk of sim.pickups) {
    const bob = Math.sin(pk.bobPhase) * 4.5;
    ctx.save();
    ctx.translate(pk.x, pk.y + bob);
    if (pk.kind === 'power_cube') {
      const cubeGlow = getGlowSprite('#22c55e', 64);
      if (cubeGlow) ctx.drawImage(cubeGlow, -26, -26, 52, 52);
      ctx.fillStyle = '#22c55e';
      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 3;
      roundRect(ctx, -14, -14, 28, 28, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dcfce7';
      ctx.font = '900 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚡', 0, 1);
    } else {
      const gemGlow = getGlowSprite('#c084fc', 64);
      if (gemGlow) ctx.drawImage(gemGlow, -28, -28, 56, 56);
      ctx.fillStyle = '#c084fc';
      ctx.strokeStyle = '#3b0764';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(13, -3);
      ctx.lineTo(8, 14);
      ctx.lineTo(-8, 14);
      ctx.lineTo(-13, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#faf5ff';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(5, -2);
      ctx.lineTo(0, 4);
      ctx.lineTo(-5, -2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // === 7. 2.5D ANIMATED SPARK PLASMA TURRETS ===
  for (const t of sim.turrets) {
    drawStylizedTurret(ctx, t, timeSec);
  }

  // === 7B. 0.45s KO ELIMINATION EFFECTS ===
  for (const ko of sim.koEffects) {
    drawKoEffect(ctx, ko, timeSec);
  }

  // === 8. 360-DEGREE ANIMATED 2.5D FIGHTERS (Y-Sorted via reusable scratch array!) ===
  sortedFightersScratch.length = 0;
  for (let i = 0; i < sim.fighters.length; i++) {
    sortedFightersScratch.push(sim.fighters[i]);
  }
  sortedFightersScratch.sort(compareFighterY);
  for (let fi = 0; fi < sortedFightersScratch.length; fi++) {
    const f = sortedFightersScratch[fi];
    if (!f.alive) continue;
    const isAlly = f.isPlayer || (sim.mode !== 'showdown' && local && f.team === local.team);
    if (!isAlly && f.inBush && f.revealedTimer <= 0 && local) {
      if (Math.hypot(f.x - local.x, f.y - local.y) > TILE_SIZE * 3.2) continue;
    }

    // Stylized Afterimage Ghost Trails (Hypercharge / Dash / Jump / Speed)!
    if (f.afterimages.length > 0) {
      for (const ai of f.afterimages) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, ai.alpha * 0.42);
        ctx.fillStyle = ai.color;
        ctx.beginPath();
        ctx.ellipse(ai.x, ai.y - ai.jumpZ - 12, 16, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Crisp Ground Team Ring + Local Directional Pointer + Super & Hypercharge Halos!
    if (f.jumpZ < 10) {
      ctx.save();
      ctx.translate(f.x, f.y + 13);
      if (f.hyperTimer > 0 || f.hyperCharge >= 100) {
        ctx.save();
        ctx.scale(1, 0.54);
        ctx.rotate(-timeSec * (f.hyperTimer > 0 ? 5.6 : 2.8));
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = f.hyperTimer > 0 ? 5 : 3.5;
        ctx.setLineDash([12, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, 35, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (f.superCharge >= 100) {
        ctx.save();
        ctx.scale(1, 0.54);
        ctx.rotate(timeSec * 3.4);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 4.2;
        ctx.setLineDash([12, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = f.hyperTimer > 0 ? '#d946ef' : f.isPlayer ? '#38bdf8' : isAlly ? '#60a5fa' : '#fb7185';
      ctx.lineWidth = f.isPlayer ? 4 : 3.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 23, 12.5, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Local player crisp white-blue facing pointer chevron on ground ring
      if (f.isPlayer) {
        const px = Math.cos(f.facing) * 27;
        const py = Math.sin(f.facing) * 14.5;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(f.facing);
        ctx.fillStyle = '#e0f2fe';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-3, -5);
        ctx.lineTo(-1, 0);
        ctx.lineTo(-3, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      if (f.hasStarPower) {
        ctx.font = '900 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.5;
        ctx.strokeText('★', 0, 13);
        ctx.fillText('★', 0, 13);
      }
      ctx.restore();
    }

    const moveSpd = Math.hypot(f.vx, f.vy);
    const maxSpd = BRAWLERS[f.brawlerId].speed;
    drawBrawlerCharacter(ctx, f.brawlerId, f.x, f.y, f.facing, f.walkCycle, 1.0, {
      hitFlash: f.hitFlashTimer > 0,
      hitTilt: f.hitTilt,
      shield: f.shieldTimer > 0,
      poison: f.poisonTimer > 0,
      burn: f.burnTimer > 0,
      slow: f.slowTimer > 0,
      hyper: f.hyperTimer > 0,
      respawnBeam: f.respawnBeamTimer,
      jumpKind: f.jumpKind,
      timeSec,
      alpha: f.inBush && isAlly ? 0.58 : 1.0,
      jumpZ: f.jumpZ,
      recoil: f.recoilKick,
      speedRatio: Math.min(1.25, moveSpd / Math.max(1, maxSpd)),
      idlePhase: f.idlePhase,
      superCast: f.superCastTimer,
    });

    // Stealth eye indicator when friendly fighter is concealed inside a bush!
    if (f.inBush && isAlly && f.revealedTimer <= 0) {
      ctx.save();
      ctx.translate(f.x, f.y - f.jumpZ - 42);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#86efac';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawFighterOverhead(ctx, f, Boolean(isAlly), timeSec);
  }
  sortedFightersScratch.length = 0;

  // === 9. SPINNING SOCCER BALL WITH SUPER FLAME/PURPLE LIGHT TRAIL ===
  if (sim.ball) {
    const b = sim.ball;
    const bSpd = Math.hypot(b.vx, b.vy);
    ctx.save();
    // Super Kick fiery/purple additive motion trail (translucent layered wedges, zero gradient alloc!)
    if (b.superKickTimer > 0 && bSpd > 60) {
      const ba = Math.atan2(b.vy, b.vx);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(b.x, b.y);
      ctx.rotate(ba);
      ctx.fillStyle = 'rgba(217, 70, 239, 0.34)';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(-68, 0);
      ctx.lineTo(0, 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(249, 115, 22, 0.62)';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(-46, 0);
      ctx.lineTo(0, 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.88)';
      ctx.beginPath();
      ctx.moveTo(0, -5.5);
      ctx.lineTo(-24, 0);
      ctx.lineTo(0, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.translate(b.x, b.y);
    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 11, b.radius * 0.9, b.radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    if (b.superKickTimer > 0) {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.45)';
      ctx.beginPath();
      ctx.arc(0, 0, b.radius + 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.rotate(b.spin);
    ctx.fillStyle = '#1e293b';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 8, Math.sin(a) * 8, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // === 10. NEIGHBOR-MERGED SWAYING MULTI-TONE BUSHES ===
  drawMergedBushes(
    ctx,
    sim.map,
    getTileBound,
    local ? local.x : null,
    local ? local.y : null,
    minC,
    maxC,
    minR,
    maxR,
    timeSec,
  );

  // === 11. BRAWLER-SPECIFIC PROJECTILES & LOBBED DYNAMITE ===
  for (const p of sim.projectiles) {
    if (p.kind === 'lob' && p.flightDuration && p.targetX !== undefined && p.targetY !== undefined) {
      const t = Math.min(1, (p.flightTime ?? 0) / p.flightDuration);
      ctx.strokeStyle = p.isSuper ? '#fde047' : '#ef4444';
      ctx.fillStyle = p.isSuper ? 'rgba(250,204,21,0.20)' : 'rgba(239,68,68,0.18)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(p.targetX, p.targetY, p.explosionRadius ?? 74, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Expanding fuse countdown inner ring
      ctx.strokeStyle = p.isSuper ? 'rgba(254, 240, 138, 0.85)' : 'rgba(251, 146, 60, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.targetX, p.targetY, (p.explosionRadius ?? 74) * t, 0, Math.PI * 2);
      ctx.stroke();

      const arcZ = Math.sin(t * Math.PI) * 115;
      // Ground shadow under flying dynamite
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 8, p.isSuper ? 16 : 10, p.isSuper ? 8 : 5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(p.x, p.y - arcZ);
      ctx.rotate(t * Math.PI * 4.5);
      if (p.isSuper) {
        // Giant Golden Super Bomb Barrel!
        ctx.fillStyle = '#dc2626';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3.5;
        roundRect(ctx, -15, -18, 30, 36, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-15, -6, 30, 12);
        ctx.strokeRect(-15, -6, 30, 12);
        // Sizzling golden spark on top
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(0, -22, 6 + Math.sin(timeSec * 30) * 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Spinning Red Dynamite Stick with yellow band & sizzling fuse!
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.8;
        roundRect(ctx, -13, -6, 26, 12, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-4, -6, 8, 12);
        // Sizzling spark at tip
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(16, -2, 4.5 + Math.sin(timeSec * 35) * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    const ang = Math.atan2(p.vy, p.vx);
    ctx.save();
    ctx.translate(p.x, p.y);

    if (p.kind === 'sniper') {
      // Glowing Pink Sniper Laser Bolt + Elongated Cached Tracer Tail!
      ctx.rotate(ang);
      const sniperTracer = getTracerSprite('#f472b6');
      if (sniperTracer) {
        ctx.drawImage(sniperTracer, -44, -5.5, 54, 11);
      }
      ctx.fillStyle = '#f472b6';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(6, 0, 12, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.kind === 'poison') {
      // Sharp Emerald-Black Venom Kunai Dagger (cached glow sprite, zero shadowBlur!)
      ctx.rotate(ang);
      const venomGlow = getGlowSprite('#4ade80', 48);
      if (venomGlow) ctx.drawImage(venomGlow, -18, -20, 40, 40);
      ctx.fillStyle = '#22c55e';
      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(-4, -6.5);
      ctx.lineTo(-11, 0);
      ctx.lineTo(-4, 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dcfce7';
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-2, -2.5);
      ctx.lineTo(-2, 2.5);
      ctx.closePath();
      ctx.fill();
    } else if (p.kind === 'wave') {
      // Curved Sonic Musical Wave (Melody) or Impact Punch Arc (Titan)!
      ctx.rotate(ang);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-6, 0, p.radius + 3, -0.78, 0.78);
      ctx.stroke();
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(-6, 0, p.radius + 3, -0.78, 0.78);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-4, 0, p.radius + 3, -0.55, 0.55);
      ctx.stroke();
    } else if (p.kind === 'bounce') {
      // Crackling Cyan Plasma Energy Orb (Spark — cached glow sprite, zero shadowBlur!)
      const orbGlow = getGlowSprite('#38bdf8', 64);
      if (orbGlow) {
        const gr = p.radius + 16;
        ctx.drawImage(orbGlow, -gr, -gr, gr * 2, gr * 2);
      }
      ctx.fillStyle = '#0ea5e9';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Orbiting electric arc ring
      ctx.rotate(timeSec * 14);
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // Roxy / Revolt / Turret Bullets with Additive Bright Core & Cached Plasma Tracer!
      ctx.rotate(ang);
      const tracer = getTracerSprite(p.isSuper ? '#facc15' : p.color);
      if (tracer) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const tw = p.radius * 4.4;
        const th = p.radius * 1.9;
        ctx.drawImage(tracer, -p.radius * 3.8, -th * 0.5, tw, th);
        ctx.restore();
      }

      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 1.3, p.radius * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.radius * 0.25, -p.radius * 0.15, p.radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // === 11B. SPARK JAGGED ELECTRIC LIGHTNING CHAIN ARCS (layered glow strokes, zero shadowBlur!) ===
  for (const arc of sim.lightningArcs) {
    const ratio = arc.ttl / arc.maxTtl;
    const baseAlpha = Math.min(1, ratio * 1.4);
    ctx.save();
    const segs = 6;
    lightningPtsX[0] = arc.x1;
    lightningPtsY[0] = arc.y1;
    const dx = arc.x2 - arc.x1;
    const dy = arc.y2 - arc.y1;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    for (let s = 1; s < segs; s++) {
      const f = s / segs;
      const jitter = 14 * (Math.sin(timeSec * 60 + s * 3.7) > 0 ? 1 : -1) * (0.5 + (s % 2) * 0.5);
      lightningPtsX[s] = arc.x1 + dx * f + nx * jitter;
      lightningPtsY[s] = arc.y1 + dy * f + ny * jitter;
    }
    lightningPtsX[segs] = arc.x2;
    lightningPtsY[segs] = arc.y2;

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lightningPtsX[0], lightningPtsY[0]);
    for (let s = 1; s <= segs; s++) {
      ctx.lineTo(lightningPtsX[s], lightningPtsY[s]);
    }

    // Wide translucent outer neon aura stroke (replaces shadowBlur!)
    ctx.globalAlpha = baseAlpha * 0.28;
    ctx.strokeStyle = arc.color;
    ctx.lineWidth = 14 * ratio;
    ctx.stroke();

    // Mid bright electric bolt
    ctx.globalAlpha = baseAlpha;
    ctx.lineWidth = 6 * ratio;
    ctx.stroke();

    // Crisp white inner core
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4 * ratio;
    ctx.stroke();
    ctx.restore();
  }

  // === 12. BUBBLING ROLLING TOXIC POISON GAS CLOUDS (SHOWDOWN & KNOCKOUT) ===
  if ((sim.mode === 'showdown' || sim.mode === 'knockout') && sim.gasMargin > 4) {
    drawToxicGasClouds(ctx, sim.worldWidth, sim.worldHeight, sim.gasMargin, timeSec);
  }

  // === 13. UPGRADED PARTICLES (MUZZLE FLASH, NOTES, RUBBLE BRICKS, CONFETTI, SMOKE) & FLOATING TEXT ===
  for (const fx of sim.particles) {
    if (fx.shape === 'crater') continue;
    ctx.save();
    ctx.globalAlpha = fx.alpha;
    if (fx.ring) {
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, fx.size, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.shape === 'muzzle') {
      ctx.translate(fx.x, fx.y);
      ctx.rotate(fx.rot ?? 0);
      ctx.fillStyle = fx.color;
      ctx.beginPath();
      ctx.moveTo(fx.size * 1.4, 0);
      ctx.lineTo(0, -fx.size * 0.55);
      ctx.lineTo(-fx.size * 0.3, 0);
      ctx.lineTo(0, fx.size * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(fx.size * 0.25, 0, fx.size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.shape === 'note') {
      ctx.translate(fx.x, fx.y);
      ctx.rotate(fx.rot ?? 0);
      ctx.font = `900 ${Math.round(fx.size)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(fx.text ?? '♪', 0, 0);
      ctx.fillStyle = fx.color;
      ctx.fillText(fx.text ?? '♪', 0, 0);
    } else if (fx.shape === 'brick') {
      ctx.translate(fx.x, fx.y);
      ctx.rotate(fx.rot ?? 0);
      ctx.fillStyle = fx.color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.fillRect(-fx.size * 0.6, -fx.size * 0.4, fx.size * 1.2, fx.size * 0.8);
      ctx.strokeRect(-fx.size * 0.6, -fx.size * 0.4, fx.size * 1.2, fx.size * 0.8);
    } else if (fx.shape === 'confetti') {
      ctx.translate(fx.x, fx.y);
      ctx.rotate(fx.rot ?? 0);
      ctx.fillStyle = fx.color;
      ctx.fillRect(-fx.size * 0.7, -fx.size * 0.35, fx.size * 1.4, fx.size * 0.7);
    } else if (fx.shape === 'leaf') {
      ctx.translate(fx.x, fx.y);
      ctx.rotate(fx.rot ?? 0);
      ctx.fillStyle = fx.color;
      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, fx.size * 0.9, fx.size * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (fx.shape === 'coin') {
      ctx.translate(fx.x, fx.y);
      ctx.rotate(fx.rot ?? 0);
      ctx.fillStyle = fx.color;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, fx.size * 0.72, fx.size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-fx.size * 0.2, -fx.size * 0.15, fx.size * 0.18, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.shape === 'slash') {
      ctx.translate(fx.x, fx.y);
      ctx.rotate(fx.rot ?? 0);
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-10, 0, fx.size, -0.85, 0.85);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-6, 0, fx.size * 0.94, -0.65, 0.65);
      ctx.stroke();
    } else if (fx.shape === 'flame') {
      ctx.fillStyle = fx.color;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, fx.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.arc(fx.x, fx.y + fx.size * 0.2, fx.size * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.shape === 'spark') {
      ctx.translate(fx.x, fx.y);
      ctx.fillStyle = fx.color;
      ctx.beginPath();
      ctx.moveTo(0, -fx.size * 1.3);
      ctx.lineTo(fx.size * 0.35, -fx.size * 0.35);
      ctx.lineTo(fx.size * 1.3, 0);
      ctx.lineTo(fx.size * 0.35, fx.size * 0.35);
      ctx.lineTo(0, fx.size * 1.3);
      ctx.lineTo(-fx.size * 0.35, fx.size * 0.35);
      ctx.lineTo(-fx.size * 1.3, 0);
      ctx.lineTo(-fx.size * 0.35, -fx.size * 0.35);
      ctx.closePath();
      ctx.fill();
    } else if (fx.shape === 'smoke') {
      ctx.fillStyle = fx.color;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, fx.size, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = fx.color;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, fx.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  for (const ft of sim.floatingTexts) {
    const life = 1 - Math.max(0, ft.ttl / Math.max(0.01, ft.maxTtl));
    const pop = life < 0.16 ? 0.65 + (life / 0.16) * 0.55 : life < 0.3 ? 1.2 - ((life - 0.16) / 0.14) * 0.2 : 1;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (ft.ttl / ft.maxTtl) * 1.45);
    ctx.translate(ft.x, ft.y);
    ctx.scale(pop, pop);
    ctx.font = `900 ${Math.round(17 * ft.scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#0f172a';
    ctx.strokeText(ft.text, 0, 0);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, 0, 0);
    ctx.restore();
  }

  ctx.restore();

  // === 14. TACTICAL MINIMAP (Bottom-Left Screen Space!) ===
  drawBrawlMinimap(ctx, sim, viewW, viewH);
}

function drawProAimTelegraph(
  ctx: CanvasRenderingContext2D,
  sim: SunBrawlSimulation,
  local: FighterEntity,
  aim: ActiveAimPreview,
  timeSec: number,
): void {
  const spec = BRAWLERS[local.brawlerId];
  const isCancel = aim.cancelled;
  const isSuper = aim.kind === 'super';
  const isGadget = aim.kind === 'gadget';

  const strokeCol = isCancel
    ? 'rgba(244, 63, 94, 0.92)'
    : isSuper
      ? 'rgba(250, 204, 21, 0.92)'
      : isGadget
        ? 'rgba(52, 211, 153, 0.92)'
        : 'rgba(125, 211, 252, 0.88)';
  const fillCol = isCancel
    ? 'rgba(244, 63, 94, 0.24)'
    : isSuper
      ? 'rgba(250, 204, 21, 0.22)'
      : isGadget
        ? 'rgba(52, 211, 153, 0.22)'
        : 'rgba(56, 189, 248, 0.20)';

  ctx.save();

  // Red Cancel Ring directly on player when pulling mouse back!
  if (isCancel) {
    ctx.strokeStyle = strokeCol;
    ctx.fillStyle = fillCol;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(local.x, local.y, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = '900 18px sans-serif';
    ctx.fillStyle = '#fecdd3';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✕ İPTAL', local.x, local.y - 54);
    ctx.restore();
    return;
  }

  ctx.fillStyle = fillCol;
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 3.5;

  // Gadget specific previews!
  if (isGadget) {
    if (local.brawlerId === 'roxy') {
      // Forward dash arrow clipped to wall!
      const len = sim.raycastWallDistance(local.x, local.y, aim.angle, 145);
      drawAimBeam(ctx, local.x, local.y, aim.angle, len, 26, fillCol, strokeCol);
    } else if (local.brawlerId === 'snipa') {
      const len = sim.raycastWallDistance(local.x, local.y, aim.angle, 340);
      drawAimBeam(ctx, local.x, local.y, aim.angle, len, 20, fillCol, strokeCol);
    } else if (local.brawlerId === 'melody' || local.brawlerId === 'spark' || local.brawlerId === 'boomer') {
      const r = local.brawlerId === 'spark' ? 220 : 155;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.arc(local.x, local.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.beginPath();
      ctx.arc(local.x, local.y, 58 + Math.sin(timeSec * 8) * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Brawl Ball Kick Preview
  if (local.hasBall) {
    const rawRange = isSuper ? 460 : 300;
    const len = isSuper ? rawRange : sim.raycastWallDistance(local.x, local.y, aim.angle, rawRange);
    drawAimBeam(ctx, local.x, local.y, aim.angle, len, isSuper ? 30 : 22, fillCol, strokeCol);
    ctx.restore();
    return;
  }

  const baseRange = isSuper ? spec.range * 1.15 : spec.range;

  // Melody Heal Super Aura
  if (isSuper && local.brawlerId === 'melody') {
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(local.x, local.y, 380, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    return;
  }

  // Lob / Leap / Turret Placement Arc + Target Circle!
  if (
    spec.attackType === 'lob' ||
    (isSuper && (local.brawlerId === 'titan' || local.brawlerId === 'phantom' || local.brawlerId === 'spark' || local.brawlerId === 'snipa'))
  ) {
    const useAngle = isSuper && local.brawlerId === 'snipa' ? aim.angle + Math.PI : aim.angle;
    const maxR = local.brawlerId === 'spark' ? 200 : baseRange;
    const d = Math.max(90, Math.min(maxR, aim.dist));
    const tx = local.x + Math.cos(useAngle) * d;
    const ty = local.y + Math.sin(useAngle) * d;
    const rad = isSuper ? (local.brawlerId === 'spark' ? 52 : 125) : 74;

    ctx.setLineDash([9, 7]);
    ctx.beginPath();
    ctx.moveTo(local.x, local.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(tx, ty, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Cone Attacks (Shotgun, Wave, Melee, Poison Fan)
  if (
    spec.attackType === 'shotgun' ||
    spec.attackType === 'wave' ||
    spec.attackType === 'melee' ||
    spec.attackType === 'poison_fan'
  ) {
    const halfSpread = ((isSuper ? 44 : spec.attackSpreadDeg) * Math.PI) / 360;
    const clippedR = isSuper ? baseRange : sim.raycastWallDistance(local.x, local.y, aim.angle, baseRange);
    ctx.beginPath();
    ctx.moveTo(local.x, local.y);
    ctx.arc(local.x, local.y, clippedR, aim.angle - halfSpread, aim.angle + halfSpread);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Straight Lane Beam (Revolt, Snipa, Spark) — clipped cleanly to solid walls!
  const clippedLen = isSuper && local.brawlerId === 'revolt' ? baseRange : sim.raycastWallDistance(local.x, local.y, aim.angle, baseRange);
  drawAimBeam(ctx, local.x, local.y, aim.angle, clippedLen, isSuper ? 30 : 20, fillCol, strokeCol);
  ctx.restore();
}

function drawAimBeam(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  len: number,
  width: number,
  fill: string,
  stroke: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const start = 20;
  const end = Math.max(start + 16, len);
  const hw = width * 0.5;
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(start, -hw);
  ctx.lineTo(end - 18, -hw);
  ctx.lineTo(end - 18, -hw - 7);
  ctx.lineTo(end, 0);
  ctx.lineTo(end - 18, hw + 7);
  ctx.lineTo(end - 18, hw);
  ctx.lineTo(start, hw);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawBrawlMinimap(
  ctx: CanvasRenderingContext2D,
  sim: SunBrawlSimulation,
  _viewW: number,
  viewH: number,
): void {
  const local = sim.getLocalFighter();
  const mw = 132;
  const mh = Math.max(84, Math.min(132, Math.round((sim.worldHeight / sim.worldWidth) * mw)));
  const mx = 16;
  const my = viewH - mh - 16;
  const sx = mw / sim.worldWidth;
  const sy = mh / sim.worldHeight;

  ctx.save();
  // Clean frosted dark cobalt frame (matching reference #2 bottom-left radar)
  ctx.fillStyle = 'rgba(11, 18, 40, 0.82)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.26)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, mx - 5, my - 5, mw + 10, mh + 10, 14);
  ctx.fill();
  ctx.stroke();

  // Inner clipped map canvas (static 784-tile grid offscreen-baked once per match!)
  ctx.save();
  roundRect(ctx, mx, my, mw, mh, 10);
  ctx.clip();

  const minimapBase = getMinimapBaseCanvas(
    sim.map,
    (c, r) => sim.getTile(c, r),
    mw,
    mh,
    sim.getBrokenTileCount(),
  );
  if (minimapBase) {
    ctx.drawImage(minimapBase, mx, my);
  } else {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.fillRect(mx, my, mw, mh);
  }

  // Poison gas boundary (Showdown & Knockout)
  if ((sim.mode === 'showdown' || sim.mode === 'knockout') && sim.gasMargin > 4) {
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      mx + sim.gasMargin * sx,
      my + sim.gasMargin * sy,
      (sim.worldWidth - sim.gasMargin * 2) * sx,
      (sim.worldHeight - sim.gasMargin * 2) * sy,
    );
  }

  // Heist Safes on minimap
  for (const sf of sim.safes) {
    if (sf.hp <= 0) continue;
    ctx.fillStyle = sf.team === 'blue' ? '#38bdf8' : '#fb7185';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.4;
    ctx.fillRect(mx + sf.x * sx - 4, my + sf.y * sy - 4, 8, 8);
    ctx.strokeRect(mx + sf.x * sx - 4, my + sf.y * sy - 4, 8, 8);
  }

  // Ball or Gems
  if (sim.ball) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mx + sim.ball.x * sx, my + sim.ball.y * sy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const pk of sim.pickups) {
    ctx.fillStyle = pk.kind === 'gem' ? '#e879f9' : '#4ade80';
    ctx.beginPath();
    ctx.arc(mx + pk.x * sx, my + pk.y * sy, pk.kind === 'gem' ? 2.2 : 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fighters
  for (const f of sim.fighters) {
    if (!f.alive) continue;
    const ally = f.isPlayer || (sim.mode !== 'showdown' && local && f.team === local.team);
    if (!ally && f.inBush && f.revealedTimer <= 0 && local && Math.hypot(f.x - local.x, f.y - local.y) > TILE_SIZE * 3.3) {
      continue;
    }
    if (f.isPlayer) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(mx + f.x * sx, my + f.y * sy, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(mx + f.x * sx, my + f.y * sy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = ally ? '#38bdf8' : '#f43f5e';
      ctx.beginPath();
      ctx.arc(mx + f.x * sx, my + f.y * sy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.restore();
}

function drawFighterOverhead(
  ctx: CanvasRenderingContext2D,
  f: FighterEntity,
  isAlly: boolean,
  timeSec: number,
): void {
  const bx = f.x;
  const by = f.y - f.jumpZ - 56;

  // Clean crisp name label
  ctx.font = '800 10.5px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = 'rgba(11, 18, 40, 0.88)';
  ctx.strokeText(f.name, bx, by - 11);
  ctx.fillStyle = f.isPlayer ? '#e0f2fe' : isAlly ? '#93c5fd' : '#fda4af';
  ctx.fillText(f.name, bx, by - 11);

  // Clean HP Bar with Smooth White Damage Trail (Green for local/ally, Red for enemy)
  const bw = f.isPlayer ? 60 : 54;
  ctx.fillStyle = 'rgba(11, 18, 40, 0.88)';
  roundRect(ctx, bx - bw * 0.5 - 1.5, by - 6.5, bw + 3, 11.5, 4);
  ctx.fill();

  const trailFrac = Math.max(0, Math.min(1, f.displayHp / Math.max(1, f.maxHp)));
  const hpFrac = Math.max(0, Math.min(1, f.hp / Math.max(1, f.maxHp)));
  if (trailFrac > hpFrac) {
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, bx - bw * 0.5, by - 5, bw * trailFrac, 8.5, 3);
    ctx.fill();
  }
  ctx.fillStyle = f.isPlayer ? '#22c55e' : isAlly ? '#38bdf8' : '#ef4444';
  roundRect(ctx, bx - bw * 0.5, by - 5, bw * hpFrac, 8.5, 3);
  ctx.fill();

  ctx.font = '800 8.5px "JetBrains Mono", monospace';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(
    f.isPlayer ? `${Math.ceil(f.hp)}/${Math.ceil(f.maxHp)}` : `${Math.ceil(f.hp)}`,
    bx,
    by + 2,
  );

  // Crisp 3-Bar Orange Ammo Gauge directly beneath local player's HP bar
  if (f.isPlayer) {
    const segW = 18;
    for (let i = 0; i < 3; i++) {
      const sx = bx - 29 + i * 20;
      const fill = Math.max(0, Math.min(1, f.ammo - i));
      ctx.fillStyle = 'rgba(11, 18, 40, 0.88)';
      roundRect(ctx, sx, by + 6.5, segW, 5, 2);
      ctx.fill();
      ctx.fillStyle = fill >= 1 ? '#f59e0b' : '#fdba74';
      roundRect(ctx, sx + 1, by + 7.5, (segW - 2) * fill, 3, 1);
      ctx.fill();
    }
  }

  // Power Cubes / Gems Badge
  if (f.powerCubes > 0 || f.gems > 0) {
    const isGem = f.gems > 0;
    const val = isGem ? f.gems : f.powerCubes;
    ctx.fillStyle = isGem ? '#a855f7' : '#22c55e';
    ctx.strokeStyle = 'rgba(11, 18, 40, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bx + bw * 0.5 + 11, by - 1, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 10px "JetBrains Mono", monospace';
    ctx.fillText(`${val}`, bx + bw * 0.5 + 11, by + 2.5);
  }

  // Bouncy Brawl Stars Emote Pin Speech Bubble!
  if (f.activePin && f.pinTimer > 0) {
    drawBrawlPinBubble(ctx, bx + 26, by - 36, f.activePin, f.pinTimer, timeSec);
  }
}

const PIN_META: Record<BrawlPinKind, { emoji: string; bg: string }> = {
  happy: { emoji: '😄', bg: '#fef08a' },
  thumbs: { emoji: '👍', bg: '#7dd3fc' },
  angry: { emoji: '😡', bg: '#fda4af' },
  fire: { emoji: '🔥', bg: '#fdba74' },
};

function drawBrawlPinBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: BrawlPinKind,
  pinTimer: number,
  timeSec: number,
): void {
  const age = 2.6 - pinTimer;
  const popScale = age < 0.16 ? 0.3 + (age / 0.16) * 0.85 : age < 0.28 ? 1.15 - ((age - 0.16) / 0.12) * 0.15 : 1;
  const fadeAlpha = pinTimer < 0.35 ? pinTimer / 0.35 : 1;
  const bob = Math.sin(timeSec * 8) * 2.5;
  const meta = PIN_META[kind];

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fadeAlpha));
  ctx.translate(x, y + bob);
  ctx.scale(popScale, popScale);

  // Speech Bubble Tail
  ctx.fillStyle = meta.bg;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-12, 10);
  ctx.lineTo(-18, 22);
  ctx.lineTo(-4, 15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bubble Circle
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.font = '20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.emoji, 0, 1);
  ctx.restore();
}

/**
 * Animated perimeter arena props per biome (static floor textures, pitch markings,
 * rails, ruins tiles & vault plates are pre-rendered in mapArt.ts OffscreenCanvas cache):
 * - Stadium: Cheering bleachers, fluttering corner flags & floodlight cones
 * - Crystal Mine: Pulsing amethyst crystal clusters & warm lantern pools
 * - Heist Vault: Pulsing security laser beacons along corners
 * - Knockout Ruins: Floating desert embers & perimeter temple lanterns
 * - Wild Canyon: Stylized cartoon saguaro cacti framing the desert canyon
 */
function drawMapEnvironmentDecor(
  ctx: CanvasRenderingContext2D,
  sim: SunBrawlSimulation,
  timeSec: number,
): void {
  const ww = sim.worldWidth;
  const wh = sim.worldHeight;

  if (sim.map.id === 'super_stadium') {
    ctx.save();
    // 1. Colorful Tiered Stadium Bleachers along Top & Bottom Outer Edges
    const drawBleacherRow = (yBase: number, flip: number) => {
      for (let x = TILE_SIZE; x < ww - TILE_SIZE; x += 64) {
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.5;
        roundRect(ctx, x + 2, yBase, 58, 34, 6);
        ctx.fill();
        ctx.stroke();
        // Colorful cheering fan dots
        const fanPalette = ['#facc15', '#38bdf8', '#fb7185', '#4ade80', '#f97316'];
        for (let i = 0; i < 4; i++) {
          const hop = Math.abs(Math.sin(timeSec * 4.5 + x * 0.03 + i)) * 3.5;
          ctx.fillStyle = fanPalette[(Math.floor(x / 64) + i) % fanPalette.length];
          ctx.beginPath();
          ctx.arc(x + 11 + i * 13, yBase + 17 - hop * flip, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    drawBleacherRow(-44, 1);
    drawBleacherRow(wh + 10, -1);

    // 2. Fluttering Corner Flags
    const corners: [number, number, string][] = [
      [TILE_SIZE + 8, TILE_SIZE + 8, '#38bdf8'],
      [TILE_SIZE + 8, wh - TILE_SIZE - 8, '#38bdf8'],
      [ww - TILE_SIZE - 8, TILE_SIZE + 8, '#fb7185'],
      [ww - TILE_SIZE - 8, wh - TILE_SIZE - 8, '#fb7185'],
    ];
    for (const [fx, fy, col] of corners) {
      const wave = Math.sin(timeSec * 6 + fx) * 3;
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx, fy - 24);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(fx, fy - 24);
      ctx.lineTo(fx + 16, fy - 19 + wave);
      ctx.lineTo(fx, fy - 12);
      ctx.closePath();
      ctx.fill();
    }

    // 3. Warm Corner Floodlight Cones (cached glow sprite, zero per-frame gradients!)
    const floodGlow = getGlowSprite('#fef9c3', 128);
    if (floodGlow) {
      ctx.globalAlpha = 0.24;
      const lights: [number, number][] = [
        [ww * 0.22, wh * 0.28],
        [ww * 0.78, wh * 0.28],
        [ww * 0.22, wh * 0.72],
        [ww * 0.78, wh * 0.72],
      ];
      for (const [tx, ty] of lights) {
        ctx.drawImage(floodGlow, tx - 240, ty - 240, 480, 480);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    return;
  }

  if (sim.map.id === 'crystal_mine') {
    ctx.save();
    // Glowing Amethyst Crystal Clusters & Warm Lantern Posts along outer rim!
    const pulse = 0.72 + Math.sin(timeSec * 3.5) * 0.25;
    const drawCrystalCluster = (cx: number, cy: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = `rgba(192, 132, 252, ${0.24 * pulse})`;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      const shards: [number, number, number, number][] = [
        [-10, 4, 8, -22],
        [0, 6, 10, -30],
        [10, 5, 8, -20],
      ];
      for (const [sx, sy, sw, sh] of shards) {
        ctx.fillStyle = '#c084fc';
        ctx.strokeStyle = '#1e0b36';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(sx - sw * 0.5, sy);
        ctx.lineTo(sx, sy + sh);
        ctx.lineTo(sx + sw * 0.5, sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };
    for (let x = TILE_SIZE * 2.5; x < ww - TILE_SIZE * 2; x += TILE_SIZE * 4.5) {
      drawCrystalCluster(x, -14);
      drawCrystalCluster(x + TILE_SIZE * 2, wh + 18);
    }
    const lanternGlow = getGlowSprite('#fde047', 128);
    if (lanternGlow) {
      ctx.globalAlpha = 0.34 * pulse;
      for (const [lx, ly] of [
        [TILE_SIZE * 1.5, TILE_SIZE * 1.5],
        [ww - TILE_SIZE * 1.5, TILE_SIZE * 1.5],
        [TILE_SIZE * 1.5, wh - TILE_SIZE * 1.5],
        [ww - TILE_SIZE * 1.5, wh - TILE_SIZE * 1.5],
      ]) {
        ctx.drawImage(lanternGlow, lx - 85, ly - 85, 170, 170);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    return;
  }

  if (sim.map.id === 'heist_vault') {
    ctx.save();
    const blink = 0.55 + Math.sin(timeSec * 5) * 0.45;
    const blueBeacon = getGlowSprite('#38bdf8', 96);
    const redBeacon = getGlowSprite('#fb7185', 96);
    ctx.globalAlpha = 0.36 * blink;
    if (blueBeacon) {
      ctx.drawImage(blueBeacon, TILE_SIZE * 1.3 - 76, TILE_SIZE * 1.3 - 76, 152, 152);
      ctx.drawImage(blueBeacon, TILE_SIZE * 1.3 - 76, wh - TILE_SIZE * 1.3 - 76, 152, 152);
    }
    if (redBeacon) {
      ctx.drawImage(redBeacon, ww - TILE_SIZE * 1.3 - 76, TILE_SIZE * 1.3 - 76, 152, 152);
      ctx.drawImage(redBeacon, ww - TILE_SIZE * 1.3 - 76, wh - TILE_SIZE * 1.3 - 76, 152, 152);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    return;
  }

  if (sim.map.id === 'knockout_ruins') {
    ctx.save();
    const torchPulse = 0.72 + Math.sin(timeSec * 6.5) * 0.25;
    const torchGlow = getGlowSprite('#fb923c', 96);
    if (torchGlow) {
      ctx.globalAlpha = 0.4 * torchPulse;
      for (const [tx, ty] of [
        [TILE_SIZE * 1.4, TILE_SIZE * 1.4],
        [ww - TILE_SIZE * 1.4, TILE_SIZE * 1.4],
        [TILE_SIZE * 1.4, wh - TILE_SIZE * 1.4],
        [ww - TILE_SIZE * 1.4, wh - TILE_SIZE * 1.4],
      ]) {
        ctx.drawImage(torchGlow, tx - 72, ty - 72, 144, 144);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    return;
  }

  // Wild Canyon: Stylized Cartoon Saguaro Cacti framing the Desert Canyon!
  ctx.save();
  const drawCactus = (cx: number, cy: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 6, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#16a34a';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 3;
    // Left arm
    roundRect(ctx, -20, -24, 14, 8, 4);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, -20, -34, 8, 16, 4);
    ctx.fill();
    ctx.stroke();
    // Right arm
    roundRect(ctx, 6, -18, 14, 8, 4);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, 12, -30, 8, 18, 4);
    ctx.fill();
    ctx.stroke();
    // Main trunk
    roundRect(ctx, -8, -40, 16, 44, 8);
    ctx.fill();
    ctx.stroke();
    // Pink cactus flower on top!
    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.arc(0, -41, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  for (let x = TILE_SIZE * 2; x < ww - TILE_SIZE; x += TILE_SIZE * 5) {
    drawCactus(x, -12);
    drawCactus(x + TILE_SIZE * 2.5, wh + 26);
  }
  for (let y = TILE_SIZE * 3; y < wh - TILE_SIZE; y += TILE_SIZE * 5) {
    drawCactus(-22, y);
    drawCactus(ww + 24, y + TILE_SIZE * 2);
  }
  ctx.restore();
}
