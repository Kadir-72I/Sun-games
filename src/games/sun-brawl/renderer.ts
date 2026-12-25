import { getBrawlAssets } from './assets';
import { BRAWLERS } from './data';
import { TILE_SIZE } from './maps';
import type { SunBrawlSimulation } from './simulation';
import type { BrawlerId, BrawlPinKind, FighterEntity } from './types';

export interface ActiveAimPreview {
  kind: 'none' | 'primary' | 'super' | 'gadget';
  angle: number;
  dist: number;
  cancelled: boolean;
}

const floorPatternCache = new Map<string, CanvasPattern | null>();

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
 * Draws the existing AI-illustrated transparent PNG sprite for a Brawler (UNTAMPERED art!)
 * layered with lively 2.5D procedural animation:
 * - Breathing Idle sway when standing still
 * - Speed-proportional Stride Hop + Directional Lean + Squash & Stretch + Shadow Scaling when walking/running
 * - Sharp Attack Recoil snap, Super Cast golden surge pose, and Hit Knock-Tilt wobble!
 */
export function drawBrawlerCharacter(
  ctx: CanvasRenderingContext2D,
  brawlerId: BrawlerId,
  x: number,
  y: number,
  facing: number,
  walkCycle: number,
  scale = 1,
  opts?: {
    hitFlash?: boolean;
    hitTilt?: number;
    shield?: boolean;
    poison?: boolean;
    burn?: boolean;
    hyper?: boolean;
    respawnBeam?: number;
    jumpKind?: FighterEntity['jumpKind'];
    timeSec?: number;
    alpha?: number;
    jumpZ?: number;
    recoil?: number;
    speedRatio?: number;
    idlePhase?: number;
    superCast?: number;
  },
): void {
  const spec = BRAWLERS[brawlerId];
  const jumpZ = opts?.jumpZ ?? 0;
  const alpha = opts?.alpha ?? 1;
  const recoil = opts?.recoil ?? 0;
  const speedRatio = Math.max(0, Math.min(1.2, opts?.speedRatio ?? 0));
  const idlePhase = opts?.idlePhase ?? 0;
  const hitTilt = opts?.hitTilt ?? 0;
  const superCast = opts?.superCast ?? 0;
  const hyper = Boolean(opts?.hyper);
  const respawnBeam = opts?.respawnBeam ?? 0;
  const tNow = opts?.timeSec ?? idlePhase;
  const assets = getBrawlAssets();
  const sprite = assets.brawlers[brawlerId];

  ctx.save();
  ctx.globalAlpha = alpha;

  // Respawn Sky-Pillar Teleport Beam!
  if (respawnBeam > 0) {
    const beamRatio = Math.min(1, respawnBeam / 0.78);
    ctx.save();
    const beamW = 36 * scale * beamRatio;
    const beamGrad = ctx.createLinearGradient(x - beamW, y, x + beamW, y);
    beamGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    beamGrad.addColorStop(0.5, `rgba(224, 242, 254, ${0.78 * beamRatio})`);
    beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(x - beamW, y - 280 * scale, beamW * 2, 296 * scale);
    ctx.restore();
  }

  // Compute Idle Breathing vs Running Stride Kinematics
  const isMoving = speedRatio > 0.08;
  const strideWave = Math.sin(walkCycle);
  const hopHeight = isMoving ? Math.abs(strideWave) * 7.8 * speedRatio * scale : 0;
  const breath = Math.sin(idlePhase);
  const idleY = isMoving ? 0 : breath * 1.8 * scale;
  const superLift = superCast > 0 ? Math.sin(Math.min(1, superCast * 2.5) * Math.PI) * 10 * scale : 0;
  const dropInZ = respawnBeam > 0.35 ? ((respawnBeam - 0.35) / 0.43) * 90 * scale : 0;

  // Dynamic Ground Contact Oval Shadow (shrinks cleanly with jump & stride hop!)
  const totalAir = jumpZ + hopHeight + superLift + dropInZ;
  const shScale = Math.max(0.38, 1 - totalAir / 160) * (isMoving ? 1 - Math.abs(strideWave) * 0.14 : 1 + breath * 0.04);
  ctx.fillStyle = 'rgba(10, 15, 30, 0.42)';
  ctx.beginPath();
  ctx.ellipse(x, y + 16 * scale, 23 * scale * shScale, 11.5 * scale * shScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Squash & Stretch + Forward Lean + Attack Recoil + Hit Knock-Tilt!
  const runStretchY = isMoving ? 1 + Math.cos(walkCycle * 2) * 0.085 * speedRatio : 1 + breath * 0.036;
  const runSquashX = isMoving ? 1 - Math.cos(walkCycle * 2) * 0.068 * speedRatio : 1 - breath * 0.028;
  const recoilSquashX = 1 + recoil * 0.11;
  const recoilStretchY = 1 - recoil * 0.08;
  const superScale = 1 + (superCast > 0 ? 0.12 * Math.min(1, superCast * 2.5) : 0) + (hyper ? 0.06 : 0);

  const flipX = Math.cos(facing) < 0 ? -1 : 1;
  const forwardLean = isMoving ? flipX * (0.075 * speedRatio + strideWave * 0.085 * speedRatio) : breath * 0.022;
  const totalTilt = forwardLean + hitTilt - flipX * recoil * 0.11;

  // Apply fire recoil opposite to facing
  const rx = -Math.cos(facing) * recoil * 7.5 * scale;
  const ry = -Math.sin(facing) * recoil * 7.5 * scale;

  ctx.translate(x + rx, y - jumpZ - dropInZ - hopHeight - idleY - superLift + ry);

  // PURPLE HYPERCHARGE FLAME AURA behind Hero!
  if (hyper) {
    ctx.save();
    const hPulse = 1 + Math.sin(tNow * 14) * 0.08;
    const hg = ctx.createRadialGradient(0, -12 * scale, 6, 0, -12 * scale, 52 * scale * hPulse);
    hg.addColorStop(0, 'rgba(232, 121, 249, 0.78)');
    hg.addColorStop(0.5, 'rgba(168, 85, 247, 0.42)');
    hg.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(0, -12 * scale, 52 * scale * hPulse, 0, Math.PI * 2);
    ctx.fill();
    // Rising jagged purple flame tongues
    for (let fl = 0; fl < 5; fl++) {
      const fx = (fl - 2) * 11 * scale + Math.sin(tNow * 12 + fl * 1.8) * 3;
      const fh = (22 + Math.sin(tNow * 16 + fl * 2.3) * 8) * scale;
      ctx.fillStyle = fl % 2 === 0 ? 'rgba(217, 70, 239, 0.62)' : 'rgba(192, 132, 252, 0.52)';
      ctx.beginPath();
      ctx.moveTo(fx - 7 * scale, 8 * scale);
      ctx.quadraticCurveTo(fx, -fh, fx + 7 * scale, 8 * scale);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Signature Mid-Air Super Visuals!
  if (jumpZ > 12 && opts?.jumpKind === 'titan_slam') {
    ctx.save();
    const mg = ctx.createRadialGradient(0, -10 * scale, 8, 0, -10 * scale, 48 * scale);
    mg.addColorStop(0, 'rgba(254, 240, 138, 0.7)');
    mg.addColorStop(0.6, 'rgba(249, 115, 22, 0.45)');
    mg.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, -10 * scale, 48 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (jumpZ > 12 && opts?.jumpKind === 'phantom_storm') {
    ctx.save();
    ctx.rotate(tNow * 10);
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.8)';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, -10 * scale, 34 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Golden Energized Aura behind Hero during Super Cast!
  if (superCast > 0) {
    ctx.save();
    const g = ctx.createRadialGradient(0, -12 * scale, 6, 0, -12 * scale, 48 * scale);
    g.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
    g.addColorStop(0.55, 'rgba(250, 204, 21, 0.42)');
    g.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -12 * scale, 48 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (sprite && sprite.complete && sprite.naturalWidth > 0) {
    ctx.save();
    // Anchor rotation/squash at feet for natural cartoon weight!
    ctx.translate(0, 14 * scale);
    ctx.rotate(totalTilt);
    ctx.scale(flipX * runSquashX * recoilSquashX * superScale, runStretchY * recoilStretchY * superScale);
    ctx.translate(0, -14 * scale);

    const drawH = 74 * scale;
    const drawW = (sprite.naturalWidth / sprite.naturalHeight) * drawH;

    if (opts?.hitFlash) {
      ctx.filter = 'brightness(2.8) contrast(1.1)';
    } else if (hyper) {
      ctx.filter = 'brightness(1.22) saturate(1.45) drop-shadow(0 0 8px #d946ef)';
    } else if (superCast > 0) {
      ctx.filter = 'brightness(1.28) saturate(1.25)';
    } else if (opts?.poison) {
      ctx.filter = 'hue-rotate(45deg) saturate(1.4)';
    }

    ctx.drawImage(sprite, -drawW * 0.5, -drawH * 0.72, drawW, drawH);
    ctx.filter = 'none';
    ctx.restore();
  } else {
    // Clean stylized vector fallback while image streams
    ctx.save();
    ctx.scale(scale, scale);
    ctx.fillStyle = opts?.hitFlash ? '#ffffff' : spec.primaryColor;
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 3.5;
    roundRect(ctx, -16, -12, 32, 26, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fed7aa';
    ctx.beginPath();
    ctx.arc(0, -18, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Snipa Umbrella Canopy while mid-air escaping!
  if (jumpZ > 10 && opts?.jumpKind === 'snipa_escape') {
    ctx.save();
    ctx.translate(0, -48 * scale);
    ctx.fillStyle = '#ec4899';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 6 * scale, 26 * scale, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fbcfe8';
    ctx.beginPath();
    ctx.arc(0, 6 * scale, 13 * scale, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Active Shield Bubble (Titan Gadget / Respawn protection)
  if (opts?.shield) {
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, -10 * scale, 32 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Active Poison Ring
  if (opts?.poison) {
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 2.8;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(0, -10 * scale, 29 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Active Burn Ring
  if (opts?.burn) {
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, -10 * scale, 31 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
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
  const assets = getBrawlAssets();

  // Outer Backdrop
  ctx.fillStyle =
    sim.map.theme === 'mine' ? '#24133a' : sim.map.theme === 'stadium' ? '#173b1a' : '#733e1c';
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

  // === 1. HAND-PAINTED AI TEXTURED ARENA FLOOR ===
  const floorImg = assets.floors[sim.map.theme];
  if (floorImg && floorImg.complete && floorImg.naturalWidth > 0) {
    let pat = floorPatternCache.get(sim.map.theme);
    if (pat === undefined) {
      pat = ctx.createPattern(floorImg, 'repeat');
      floorPatternCache.set(sim.map.theme, pat);
    }
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, sim.worldWidth, sim.worldHeight);
    }
  } else {
    ctx.fillStyle =
      sim.map.theme === 'stadium' ? '#5ec258' : sim.map.theme === 'mine' ? '#866da4' : '#e4bc73';
    ctx.fillRect(0, 0, sim.worldWidth, sim.worldHeight);
  }

  // Subtle tile grid readability + Special Floor Tiles (Water, Goals, Gem Mine)
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const tx = c * TILE_SIZE;
      const ty = r * TILE_SIZE;
      const tile = sim.getTile(c, r);

      if (tile === 'water') {
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(tx, ty, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
        ctx.fillStyle = '#0ea5e9';
        roundRect(ctx, tx + 3, ty + 3, TILE_SIZE - 6, TILE_SIZE - 6, 8);
        ctx.fill();
        ctx.fillStyle = 'rgba(224, 242, 254, 0.55)';
        const wave = Math.sin(timeSec * 3.5 + c + r) * 5;
        roundRect(ctx, tx + 9 + wave, ty + 14, 24, 5, 3);
        ctx.fill();
        roundRect(ctx, tx + 17 - wave, ty + 35, 22, 5, 3);
        ctx.fill();
      } else if (tile === 'goal_blue' || tile === 'goal_red') {
        ctx.fillStyle = tile === 'goal_blue' ? 'rgba(14,165,233,0.48)' : 'rgba(244,63,94,0.48)';
        ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 2;
        for (let g = 0; g < TILE_SIZE; g += 14) {
          ctx.beginPath();
          ctx.moveTo(tx + g, ty);
          ctx.lineTo(tx + g, ty + TILE_SIZE);
          ctx.moveTo(tx, ty + g);
          ctx.lineTo(tx + TILE_SIZE, ty + g);
          ctx.stroke();
        }
      } else if (tile === 'gem_mine') {
        // Ornate glowing crystal shaft
        ctx.fillStyle = '#1e0b36';
        roundRect(ctx, tx + 2, ty + 2, TILE_SIZE - 4, TILE_SIZE - 4, 10);
        ctx.fill();
        ctx.strokeStyle = '#d8b4fe';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        const pulse = 0.55 + Math.sin(timeSec * 4.5) * 0.28;
        ctx.fillStyle = `rgba(192, 132, 252, ${pulse})`;
        ctx.beginPath();
        ctx.arc(tx + TILE_SIZE * 0.5, ty + TILE_SIZE * 0.5, 16, 0, Math.PI * 2);
        ctx.fill();
      } else if (tile === 'jump_pad') {
        // Interactive Spring Jump Pad with pulsing gold/cyan chevrons!
        const cxJ = tx + TILE_SIZE * 0.5;
        const cyJ = ty + TILE_SIZE * 0.5;
        const jPulse = 0.5 + 0.5 * Math.sin(timeSec * 6.5);
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        roundRect(ctx, tx + 4, ty + 4, TILE_SIZE - 8, TILE_SIZE - 8, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        roundRect(ctx, tx + 9, ty + 9, TILE_SIZE - 18, TILE_SIZE - 18, 9);
        ctx.fill();
        // Aim chevron toward map center
        const angToCenter = Math.atan2(sim.worldHeight * 0.5 - cyJ, sim.worldWidth * 0.5 - cxJ);
        ctx.save();
        ctx.translate(cxJ, cyJ);
        ctx.rotate(angToCenter);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const shift = jPulse * 4 - 2;
        ctx.beginPath();
        ctx.moveTo(-6 + shift, -9);
        ctx.lineTo(5 + shift, 0);
        ctx.lineTo(-6 + shift, 9);
        ctx.stroke();
        ctx.restore();
        // Outer spring glow ring
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.45 + jPulse * 0.45})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cxJ, cyJ, 21 + jPulse * 4, 0, Math.PI * 2);
        ctx.stroke();
      } else if (tile === 'speed_tile') {
        // Electric Cyan Speed Booster Pad with scrolling chevrons!
        ctx.fillStyle = 'rgba(14, 165, 233, 0.34)';
        roundRect(ctx, tx + 3, ty + 3, TILE_SIZE - 6, TILE_SIZE - 6, 9);
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        const scroll = ((timeSec * 42) % 16) - 8;
        ctx.save();
        ctx.beginPath();
        ctx.rect(tx + 5, ty + 5, TILE_SIZE - 10, TILE_SIZE - 10);
        ctx.clip();
        ctx.strokeStyle = '#bae6fd';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        for (let k = -1; k <= 1; k++) {
          const ox = tx + TILE_SIZE * 0.5 + k * 14 + scroll;
          const oy = ty + TILE_SIZE * 0.5;
          ctx.beginPath();
          ctx.moveTo(ox - 5, oy - 9);
          ctx.lineTo(ox + 3, oy);
          ctx.lineTo(ox - 5, oy + 9);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  // Crisp Stadium Pitch Lines (Brawl Ball) + Theme Environmental Decor (Cacti, Mine Rails/Crystals, Stadium Bleachers/Flags)
  drawMapEnvironmentDecor(ctx, sim, minC, maxC, minR, maxR, timeSec);

  // Persistent Ground Decals (Craters, Scorch, Cracked Earth, Toxic Puddles!)
  for (const dc of sim.decals) {
    const fade = Math.min(1, dc.ttl / Math.min(2.5, dc.maxTtl));
    ctx.save();
    ctx.translate(dc.x, dc.y);
    ctx.rotate(dc.rot);
    if (dc.kind === 'crater' || dc.kind === 'scorch') {
      ctx.globalAlpha = fade * (dc.kind === 'crater' ? 0.55 : 0.4);
      const cg = ctx.createRadialGradient(0, 0, dc.radius * 0.14, 0, 0, dc.radius);
      cg.addColorStop(0, 'rgba(15, 10, 8, 0.88)');
      cg.addColorStop(0.65, 'rgba(38, 28, 22, 0.55)');
      cg.addColorStop(1, 'rgba(38, 28, 22, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(0, 0, dc.radius, dc.radius * 0.74, 0, 0, Math.PI * 2);
      ctx.fill();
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
      const pg = ctx.createRadialGradient(0, 0, 6, 0, 0, dc.radius);
      pg.addColorStop(0, 'rgba(74, 222, 128, 0.78)');
      pg.addColorStop(0.7, 'rgba(22, 163, 74, 0.35)');
      pg.addColorStop(1, 'rgba(22, 163, 74, 0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(0, 0, dc.radius, dc.radius * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Ground Scorched Crater Decals from legacy particles (drawn beneath fighters!)
  for (const fx of sim.particles) {
    if (fx.shape !== 'crater') continue;
    ctx.save();
    ctx.globalAlpha = fx.alpha;
    const cg = ctx.createRadialGradient(fx.x, fx.y, fx.size * 0.15, fx.x, fx.y, fx.size);
    cg.addColorStop(0, 'rgba(15, 10, 8, 0.85)');
    cg.addColorStop(0.65, 'rgba(38, 28, 22, 0.55)');
    cg.addColorStop(1, 'rgba(38, 28, 22, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y, fx.size, fx.size * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // === 2. GROUND ZONES (Heal Rings, Mines & Titan Hyper Fire Ring!) ===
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
      const fg = ctx.createRadialGradient(z.x, z.y, 12, z.x, z.y, z.radius);
      fg.addColorStop(0, 'rgba(232, 121, 249, 0.34)');
      fg.addColorStop(0.6, 'rgba(249, 115, 22, 0.38)');
      fg.addColorStop(1, 'rgba(239, 68, 68, 0.08)');
      ctx.fillStyle = fg;
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 4.5 * fPulse;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
      ctx.fill();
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

  // === 4. HIGH-CRAFT 2.5D EXTRUDED WALLS & STEEL BLOCKS ===
  const extrudeH = 18;
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const tile = sim.getTile(c, r);
      if (tile !== 'wall' && tile !== 'steel') continue;
      const tx = c * TILE_SIZE;
      const ty = r * TILE_SIZE;

      // Ground drop shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
      roundRect(ctx, tx + 5, ty + 9, TILE_SIZE, TILE_SIZE - 2, 8);
      ctx.fill();

      // Front 3D shaded wall face
      ctx.fillStyle =
        tile === 'steel'
          ? '#1e293b'
          : sim.map.theme === 'mine'
            ? '#4c1d95'
            : sim.map.theme === 'stadium'
              ? '#9a3412'
              : '#92400e';
      roundRect(ctx, tx, ty - 2, TILE_SIZE, TILE_SIZE + 2, 7);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Raised sunlit beveled top cap
      const topGrad = ctx.createLinearGradient(tx, ty - extrudeH, tx, ty + TILE_SIZE - extrudeH);
      if (tile === 'steel') {
        topGrad.addColorStop(0, '#94a3b8');
        topGrad.addColorStop(1, '#475569');
      } else if (sim.map.theme === 'mine') {
        topGrad.addColorStop(0, '#a855f7');
        topGrad.addColorStop(1, '#6d28d9');
      } else if (sim.map.theme === 'stadium') {
        topGrad.addColorStop(0, '#fbbf24');
        topGrad.addColorStop(1, '#d97706');
      } else {
        topGrad.addColorStop(0, '#f59e0b');
        topGrad.addColorStop(1, '#b45309');
      }
      ctx.fillStyle = topGrad;
      roundRect(ctx, tx + 2, ty - extrudeH, TILE_SIZE - 4, TILE_SIZE - 4, 9);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Crisp specular top highlight + rivet/brick seam
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      roundRect(ctx, tx + 8, ty - extrudeH + 5, TILE_SIZE - 16, 7, 3);
      ctx.fill();
      if (tile === 'steel') {
        ctx.fillStyle = '#cbd5e1';
        for (const [rx, ry] of [
          [11, 11],
          [TILE_SIZE - 11, 11],
          [11, TILE_SIZE - 15],
          [TILE_SIZE - 11, TILE_SIZE - 15],
        ]) {
          ctx.beginPath();
          ctx.arc(tx + rx, ty - extrudeH + ry, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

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

  // === 5B. HEIST GOLDEN SAFES (45,000 HP Armored Vaults with Crack Stages!) ===
  for (const sf of sim.safes) {
    if (sf.hp <= 0) continue;
    const pct = sf.hp / sf.maxHp;
    const isBlue = sf.team === 'blue';
    ctx.save();
    ctx.translate(sf.x, sf.y);

    // Team pedestal glow
    ctx.fillStyle = isBlue ? 'rgba(56, 189, 248, 0.24)' : 'rgba(244, 63, 94, 0.24)';
    ctx.beginPath();
    ctx.ellipse(0, 14, 42, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Drop shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
    roundRect(ctx, -31, -18, 66, 52, 10);
    ctx.fill();

    // Front vault steel body
    ctx.fillStyle = sf.hitFlash > 0 ? '#ffffff' : isBlue ? '#1d4ed8' : '#be123c';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.8;
    roundRect(ctx, -32, -24, 64, 52, 10);
    ctx.fill();
    ctx.stroke();

    // Raised Golden Armored Lid
    const lidGrad = ctx.createLinearGradient(0, -44, 0, 4);
    lidGrad.addColorStop(0, sf.hitFlash > 0 ? '#ffffff' : '#fef08a');
    lidGrad.addColorStop(0.55, sf.hitFlash > 0 ? '#ffffff' : '#eab308');
    lidGrad.addColorStop(1, sf.hitFlash > 0 ? '#ffffff' : '#b45309');
    ctx.fillStyle = lidGrad;
    roundRect(ctx, -32, -42, 64, 46, 10);
    ctx.fill();
    ctx.stroke();

    // Vault Lock Dial Wheel in center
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

    // Progressive Damage Cracks as Safe HP drops!
    if (pct < 0.7) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-24, -34);
      ctx.lineTo(-10, -24);
      ctx.lineTo(-18, -12);
      ctx.stroke();
    }
    if (pct < 0.4) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(22, -36);
      ctx.lineTo(11, -22);
      ctx.lineTo(20, -6);
      ctx.stroke();
    }
    if (pct < 0.18) {
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-22, -6);
      ctx.lineTo(0, -16);
      ctx.lineTo(18, -28);
      ctx.stroke();
    }

    // Bold Overhead Safe HP Bar + Percentage
    const bw = 74;
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, -bw * 0.5 - 2, -64, bw + 4, 15, 5);
    ctx.fill();
    ctx.fillStyle = isBlue ? '#38bdf8' : '#f43f5e';
    roundRect(ctx, -bw * 0.5, -62, bw * Math.max(0, pct), 11, 3);
    ctx.fill();
    ctx.font = '900 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${Math.ceil(sf.hp).toLocaleString('tr-TR')} (${Math.ceil(pct * 100)}%)`, 0, -53);
    ctx.restore();
  }

  // === 6. PICKUPS (Glowing Power Cubes & Sparkling Gems!) ===
  for (const pk of sim.pickups) {
    const bob = Math.sin(pk.bobPhase) * 4.5;
    ctx.save();
    ctx.translate(pk.x, pk.y + bob);
    if (pk.kind === 'power_cube') {
      ctx.shadowColor = '#22c55e';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#22c55e';
      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 3;
      roundRect(ctx, -14, -14, 28, 28, 7);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.stroke();
      ctx.fillStyle = '#dcfce7';
      ctx.font = '900 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚡', 0, 1);
    } else {
      ctx.shadowColor = '#c084fc';
      ctx.shadowBlur = 14;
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
      ctx.shadowBlur = 0;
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

  // === 7. TURRETS ===
  for (const t of sim.turrets) {
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.fillStyle = 'rgba(15,23,42,0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 13, 19, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = t.hitFlash > 0 ? '#ffffff' : t.team === 'red' ? '#f43f5e' : '#0284c7';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.rotate(t.angle);
    ctx.fillStyle = '#38bdf8';
    roundRect(ctx, 4, -6, 24, 12, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#0f172a';
    roundRect(ctx, t.x - 22, t.y - 34, 44, 8, 3);
    ctx.fill();
    ctx.fillStyle = t.team === 'red' ? '#fb7185' : '#38bdf8';
    roundRect(ctx, t.x - 20, t.y - 32, 40 * Math.max(0, t.hp / t.maxHp), 4, 2);
    ctx.fill();
  }

  // === 8. FIGHTERS (AI Transparent Sprites, Y-Sorted!) ===
  const sortedFighters = [...sim.fighters].sort((a, b) => a.y - b.y);
  for (const f of sortedFighters) {
    if (!f.alive) continue;
    const isAlly = f.isPlayer || (sim.mode !== 'showdown' && local && f.team === local.team);
    if (!isAlly && f.inBush && f.revealedTimer <= 0 && local) {
      if (Math.hypot(f.x - local.x, f.y - local.y) > TILE_SIZE * 3.2) continue;
    }

    // Afterimage Ghost Trails behind fighter (Hypercharge / Dash / Jump / Speed)!
    if (f.afterimages.length > 0) {
      for (const ai of f.afterimages) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, ai.alpha * 0.52);
        const aiSprite = assets.brawlers[f.brawlerId];
        if (aiSprite && aiSprite.complete && aiSprite.naturalWidth > 0) {
          const drawH = 72;
          const drawW = (aiSprite.naturalWidth / aiSprite.naturalHeight) * drawH;
          ctx.translate(ai.x, ai.y - ai.jumpZ);
          ctx.scale(Math.cos(ai.facing) < 0 ? -1 : 1, 1);
          ctx.filter = `drop-shadow(0 0 8px ${ai.color}) saturate(1.8)`;
          ctx.drawImage(aiSprite, -drawW * 0.5, -drawH * 0.72, drawW, drawH);
          ctx.filter = 'none';
        } else {
          ctx.fillStyle = ai.color;
          ctx.beginPath();
          ctx.arc(ai.x, ai.y - ai.jumpZ - 10, 18, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Glowing Ground Ring, Rotating Golden SUPER Halo, Purple HYPERCHARGE Halo & Star Power Star!
    if (f.jumpZ < 10) {
      ctx.save();
      ctx.translate(f.x, f.y + 12);
      if (f.hyperTimer > 0) {
        ctx.save();
        ctx.scale(1, 0.56);
        ctx.rotate(-timeSec * 5.2);
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 5.5;
        ctx.setLineDash([14, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, 38, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (f.superCharge >= 100) {
        ctx.save();
        ctx.scale(1, 0.56);
        ctx.rotate(timeSec * 3.2);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 4.5;
        ctx.setLineDash([12, 7]);
        ctx.beginPath();
        ctx.arc(0, 0, 32, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = f.hyperTimer > 0 ? '#d946ef' : f.isPlayer ? '#4ade80' : isAlly ? '#38bdf8' : '#fb7185';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 13, 0, 0, Math.PI * 2);
      ctx.stroke();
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
      hyper: f.hyperTimer > 0,
      respawnBeam: f.respawnBeamTimer,
      jumpKind: f.jumpKind,
      timeSec,
      alpha: f.inBush && isAlly ? 0.6 : 1.0,
      jumpZ: f.jumpZ,
      recoil: f.recoilKick,
      speedRatio: Math.min(1.2, moveSpd / Math.max(1, maxSpd)),
      idlePhase: f.idlePhase,
      superCast: f.superCastTimer,
    });

    drawFighterOverhead(ctx, f, Boolean(isAlly), timeSec);
  }

  // === 9. SOCCER BALL ===
  if (sim.ball) {
    const b = sim.ball;
    ctx.save();
    ctx.translate(b.x, b.y);
    if (b.superKickTimer > 0) {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.5)';
      ctx.beginPath();
      ctx.arc(0, 0, b.radius + 11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.5;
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

  // === 10. LUSH SWAYING BUSHES ===
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (sim.getTile(c, r) !== 'bush') continue;
      const tx = c * TILE_SIZE + TILE_SIZE * 0.5;
      const ty = r * TILE_SIZE + TILE_SIZE * 0.5;
      const nearLocal = local && Math.hypot(local.x - tx, local.y - ty) < TILE_SIZE * 2.1;
      const sway = Math.sin(timeSec * 2.5 + c * 0.9 + r * 0.7) * 2.4;

      ctx.save();
      ctx.globalAlpha = nearLocal ? 0.38 : 0.96;
      // Dark bush shadow base
      ctx.fillStyle = '#14532d';
      ctx.beginPath();
      ctx.arc(tx + sway, ty + 2, 23, 0, Math.PI * 2);
      ctx.fill();

      // Main vibrant foliage clusters
      ctx.fillStyle = sim.map.theme === 'mine' ? '#16a34a' : '#22c55e';
      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tx - 12 + sway, ty - 4, 17, 0, Math.PI * 2);
      ctx.arc(tx + 12 + sway, ty - 4, 17, 0, Math.PI * 2);
      ctx.arc(tx + sway, ty - 14, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Sunlit leaf highlights + cute flower dots
      ctx.fillStyle = '#86efac';
      ctx.beginPath();
      ctx.arc(tx - 4 + sway, ty - 17, 7, 0, Math.PI * 2);
      ctx.arc(tx + 11 + sway, ty - 8, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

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
      // Glowing Pink Sniper Laser Bolt + Elongated Tail!
      ctx.rotate(ang);
      const tailGrad = ctx.createLinearGradient(-44, 0, 10, 0);
      tailGrad.addColorStop(0, 'rgba(244, 114, 182, 0)');
      tailGrad.addColorStop(0.6, 'rgba(244, 114, 182, 0.85)');
      tailGrad.addColorStop(1, '#ffffff');
      ctx.strokeStyle = tailGrad;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-44, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.fillStyle = '#f472b6';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(6, 0, 12, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.kind === 'poison') {
      // Sharp Emerald-Black Venom Kunai Dagger!
      ctx.rotate(ang);
      ctx.shadowColor = '#4ade80';
      ctx.shadowBlur = 10;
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
      ctx.shadowBlur = 0;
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
      // Crackling Cyan Plasma Energy Orb (Spark)!
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#0ea5e9';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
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
      // Roxy / Revolt / Turret Bullets with Bright Tracer Streak!
      ctx.rotate(ang);
      ctx.strokeStyle = p.isSuper ? 'rgba(250, 204, 21, 0.65)' : 'rgba(253, 224, 71, 0.45)';
      ctx.lineWidth = p.radius * 1.15;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-p.radius * 2.8, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();

      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 1.25, p.radius * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.arc(p.radius * 0.2, -p.radius * 0.2, p.radius * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // === 11B. SPARK JAGGED ELECTRIC LIGHTNING CHAIN ARCS ===
  for (const arc of sim.lightningArcs) {
    const ratio = arc.ttl / arc.maxTtl;
    ctx.save();
    ctx.globalAlpha = Math.min(1, ratio * 1.4);
    const segs = 6;
    const pts: { x: number; y: number }[] = [{ x: arc.x1, y: arc.y1 }];
    for (let s = 1; s < segs; s++) {
      const f = s / segs;
      const jitter = 14 * (Math.sin(timeSec * 60 + s * 3.7) > 0 ? 1 : -1) * (0.5 + (s % 2) * 0.5);
      const dx = arc.x2 - arc.x1;
      const dy = arc.y2 - arc.y1;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      pts.push({
        x: arc.x1 + dx * f + nx * jitter,
        y: arc.y1 + dy * f + ny * jitter,
      });
    }
    pts.push({ x: arc.x2, y: arc.y2 });

    // Outer cyan glow bolt
    ctx.shadowColor = arc.color;
    ctx.shadowBlur = 14;
    ctx.strokeStyle = arc.color;
    ctx.lineWidth = 6 * ratio;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.stroke();

    // Crisp white inner core
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4 * ratio;
    ctx.stroke();
    ctx.restore();
  }

  // === 12. SHOWDOWN & KNOCKOUT POISON GAS ===
  if ((sim.mode === 'showdown' || sim.mode === 'knockout') && sim.gasMargin > 4) {
    const ww = sim.worldWidth;
    const wh = sim.worldHeight;
    const m = sim.gasMargin;
    ctx.fillStyle = 'rgba(22, 163, 74, 0.48)';
    ctx.fillRect(0, 0, ww, m);
    ctx.fillRect(0, wh - m, ww, m);
    ctx.fillRect(0, m, m, wh - m * 2);
    ctx.fillRect(ww - m, m, m, wh - m * 2);

    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 6;
    ctx.strokeRect(m, m, ww - m * 2, wh - m * 2);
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
    ctx.save();
    ctx.globalAlpha = Math.min(1, (ft.ttl / ft.maxTtl) * 1.4);
    ctx.font = `900 ${Math.round(17 * ft.scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#0f172a';
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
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
    ? 'rgba(244, 63, 94, 0.95)'
    : isSuper
      ? 'rgba(250, 204, 21, 0.95)'
      : isGadget
        ? 'rgba(52, 211, 153, 0.95)'
        : 'rgba(255, 255, 255, 0.90)';
  const fillCol = isCancel
    ? 'rgba(244, 63, 94, 0.28)'
    : isSuper
      ? 'rgba(250, 204, 21, 0.26)'
      : isGadget
        ? 'rgba(52, 211, 153, 0.25)'
        : 'rgba(56, 189, 248, 0.22)';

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
  const mw = 136;
  const mh = Math.round((sim.worldHeight / sim.worldWidth) * mw);
  const mx = 14;
  const my = viewH - mh - 56;
  const sx = mw / sim.worldWidth;
  const sy = mh / sim.worldHeight;

  ctx.save();
  ctx.fillStyle = 'rgba(10, 20, 56, 0.82)';
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  roundRect(ctx, mx - 3, my - 3, mw + 6, mh + 6, 10);
  ctx.fill();
  ctx.stroke();

  // Walls & bushes
  const tw = TILE_SIZE * sx;
  const th = TILE_SIZE * sy;
  for (let r = 0; r < sim.map.rows; r++) {
    for (let c = 0; c < sim.map.cols; c++) {
      const k = sim.getTile(c, r);
      if (k === 'wall' || k === 'steel') {
        ctx.fillStyle = k === 'steel' ? '#475569' : '#d97706';
        ctx.fillRect(mx + c * tw, my + r * th, tw + 0.4, th + 0.4);
      } else if (k === 'bush') {
        ctx.fillStyle = 'rgba(34,197,94,0.45)';
        ctx.fillRect(mx + c * tw, my + r * th, tw + 0.4, th + 0.4);
      }
    }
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
    ctx.fillStyle = pk.kind === 'gem' ? '#c084fc' : '#4ade80';
    ctx.fillRect(mx + pk.x * sx - 1.5, my + pk.y * sy - 1.5, 3, 3);
  }

  // Fighters
  for (const f of sim.fighters) {
    if (!f.alive) continue;
    const ally = f.isPlayer || (sim.mode !== 'showdown' && local && f.team === local.team);
    if (!ally && f.inBush && f.revealedTimer <= 0 && local && Math.hypot(f.x - local.x, f.y - local.y) > TILE_SIZE * 3.3) {
      continue;
    }
    ctx.fillStyle = f.isPlayer ? '#fde047' : ally ? '#38bdf8' : '#fb7185';
    ctx.beginPath();
    ctx.arc(mx + f.x * sx, my + f.y * sy, f.isPlayer ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawFighterOverhead(
  ctx: CanvasRenderingContext2D,
  f: FighterEntity,
  isAlly: boolean,
  timeSec: number,
): void {
  const bx = f.x;
  const by = f.y - f.jumpZ - 58;

  ctx.font = '900 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#0f172a';
  ctx.strokeText(f.name, bx, by - 12);
  ctx.fillStyle = f.isPlayer ? '#fde047' : isAlly ? '#7dd3fc' : '#fda4af';
  ctx.fillText(f.name, bx, by - 12);

  // HP Bar with Classic Brawl Stars White Damage Trail!
  const bw = 56;
  ctx.fillStyle = '#0f172a';
  roundRect(ctx, bx - bw * 0.5 - 2, by - 7, bw + 4, 13, 4);
  ctx.fill();

  const trailFrac = Math.max(0, Math.min(1, f.displayHp / Math.max(1, f.maxHp)));
  const hpFrac = Math.max(0, Math.min(1, f.hp / Math.max(1, f.maxHp)));
  if (trailFrac > hpFrac) {
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, bx - bw * 0.5, by - 5, bw * trailFrac, 9, 3);
    ctx.fill();
  }
  ctx.fillStyle = f.isPlayer ? '#4ade80' : isAlly ? '#38bdf8' : '#f43f5e';
  roundRect(ctx, bx - bw * 0.5, by - 5, bw * hpFrac, 9, 3);
  ctx.fill();

  ctx.font = '900 9.5px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${Math.ceil(f.hp)}`, bx, by + 2.5);

  // 3-Bar Orange Ammo Gauge
  if (f.isPlayer) {
    const segW = 16;
    for (let i = 0; i < 3; i++) {
      const sx = bx - 26 + i * 18;
      const fill = Math.max(0, Math.min(1, f.ammo - i));
      ctx.fillStyle = '#0f172a';
      roundRect(ctx, sx, by + 7, segW, 5.5, 2);
      ctx.fill();
      ctx.fillStyle = fill >= 1 ? '#f97316' : '#fdba74';
      roundRect(ctx, sx + 1, by + 8, (segW - 2) * fill, 3.5, 1);
      ctx.fill();
    }
  }

  // Power Cubes / Gems Badge
  if (f.powerCubes > 0 || f.gems > 0) {
    const isGem = f.gems > 0;
    const val = isGem ? f.gems : f.powerCubes;
    ctx.fillStyle = isGem ? '#a855f7' : '#22c55e';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(bx + 37, by - 2, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px sans-serif';
    ctx.fillText(`${val}`, bx + 37, by + 2);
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
 * Deterministic theme-specific arena props & floor detail:
 * - Canyon: Saguaro cacti, desert rocks, subtle floor sandstone cracks & pebbles
 * - Mine: Wooden minecart railway tracks, glowing amethyst crystal spires & warm lantern posts
 * - Stadium: Crisp pitch lines, colorful bleachers/stands, fluttering corner flags & floodlight cones
 */
function drawMapEnvironmentDecor(
  ctx: CanvasRenderingContext2D,
  sim: SunBrawlSimulation,
  minC: number,
  maxC: number,
  minR: number,
  maxR: number,
  timeSec: number,
): void {
  const ww = sim.worldWidth;
  const wh = sim.worldHeight;

  if (sim.map.theme === 'stadium') {
    // 1. Crisp Stadium Pitch Markings
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.82)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(ww * 0.5, TILE_SIZE);
    ctx.lineTo(ww * 0.5, wh - TILE_SIZE);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ww * 0.5, wh * 0.5, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(ww * 0.5, wh * 0.5, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeRect(TILE_SIZE, wh * 0.5 - 168, 165, 336);
    ctx.strokeRect(ww - TILE_SIZE - 165, wh * 0.5 - 168, 165, 336);

    // 2. Colorful Tiered Stadium Bleachers along Top & Bottom Outer Edges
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

    // 3. Fluttering Corner Flags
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

    // 4. Warm Corner Floodlight Cones
    const lights: [number, number, number, number][] = [
      [TILE_SIZE, TILE_SIZE, ww * 0.25, wh * 0.3],
      [ww - TILE_SIZE, TILE_SIZE, ww * 0.75, wh * 0.3],
      [TILE_SIZE, wh - TILE_SIZE, ww * 0.25, wh * 0.7],
      [ww - TILE_SIZE, wh - TILE_SIZE, ww * 0.75, wh * 0.7],
    ];
    for (const [lx, ly, tx, ty] of lights) {
      const g = ctx.createRadialGradient(lx, ly, 10, tx, ty, 260);
      g.addColorStop(0, 'rgba(254, 249, 195, 0.22)');
      g.addColorStop(1, 'rgba(254, 249, 195, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(tx, ty, 260, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (sim.map.theme === 'mine') {
    ctx.save();
    // 1. Authentic Minecart Railroad Tracks leading vertically through the Crystal Shaft!
    const railX = ww * 0.5;
    ctx.fillStyle = '#5c3a21';
    for (let y = TILE_SIZE + 8; y < wh - TILE_SIZE - 8; y += 22) {
      if (Math.abs(y - wh * 0.5) < 42) continue;
      ctx.fillRect(railX - 24, y, 48, 7);
    }
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(railX - 15, TILE_SIZE);
    ctx.lineTo(railX - 15, wh * 0.5 - 38);
    ctx.moveTo(railX + 15, TILE_SIZE);
    ctx.lineTo(railX + 15, wh * 0.5 - 38);
    ctx.moveTo(railX - 15, wh * 0.5 + 38);
    ctx.lineTo(railX - 15, wh - TILE_SIZE);
    ctx.moveTo(railX + 15, wh * 0.5 + 38);
    ctx.lineTo(railX + 15, wh - TILE_SIZE);
    ctx.stroke();

    // 2. Glowing Amethyst Crystal Clusters & Warm Lantern Posts along outer rim!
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
    // Warm Mine Lantern Glow Pools near corners
    for (const [lx, ly] of [
      [TILE_SIZE * 1.5, TILE_SIZE * 1.5],
      [ww - TILE_SIZE * 1.5, TILE_SIZE * 1.5],
      [TILE_SIZE * 1.5, wh - TILE_SIZE * 1.5],
      [ww - TILE_SIZE * 1.5, wh - TILE_SIZE * 1.5],
    ]) {
      const lg = ctx.createRadialGradient(lx, ly, 4, lx, ly, 85);
      lg.addColorStop(0, `rgba(253, 224, 71, ${0.32 * pulse})`);
      lg.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, 85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Canyon Theme (*Vahşi Kanyon*): Deterministic Floor Pebbles/Cracks + Perimeter Saguaro Cacti!
  ctx.save();
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (sim.getTile(c, r) !== 'floor') continue;
      const hash = ((c * 73856093) ^ (r * 19349663)) >>> 0;
      if (hash % 7 === 0) {
        const px = c * TILE_SIZE + 14 + (hash % 28);
        const py = r * TILE_SIZE + 14 + ((hash >> 4) % 28);
        ctx.fillStyle = 'rgba(120, 53, 15, 0.22)';
        ctx.beginPath();
        ctx.ellipse(px, py, 5, 3, 0.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (hash % 13 === 0) {
        const px = c * TILE_SIZE + 18;
        const py = r * TILE_SIZE + 26;
        ctx.strokeStyle = 'rgba(120, 53, 15, 0.24)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px - 8, py - 4);
        ctx.lineTo(px, py);
        ctx.lineTo(px + 9, py - 2);
        ctx.moveTo(px, py);
        ctx.lineTo(px + 4, py + 7);
        ctx.stroke();
      }
    }
  }

  // Stylized Cartoon Saguaro Cacti & Desert Rocks framing the Canyon!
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
