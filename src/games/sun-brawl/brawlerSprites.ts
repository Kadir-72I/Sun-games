import { BRAWLERS } from './data';
import type { BrawlerId, FighterEntity, TurretEntity } from './types';

export interface BrawlerDrawOpts {
  hitFlash?: boolean;
  hitTilt?: number;
  shield?: boolean;
  poison?: boolean;
  burn?: boolean;
  slow?: boolean;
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
  mood?: 'idle' | 'victory' | 'defeat';
  teamColor?: string;
}

export interface KoEffectFx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  brawlerId: BrawlerId;
  facing: number;
  color: string;
  ttl: number;
  maxTtl: number;
}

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

// Soft shaded deep ink (NEVER harsh pure #000000!)
const INK = '#181b2c';
const SKIN = '#f6be92';
const SKIN_SHADE = '#d99368';

function strokeClean(ctx: CanvasRenderingContext2D, color = INK, width = 1.75): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function drawMuzzleFlash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  recoil: number,
  outerCol: string,
  coreCol = '#ffffff',
): void {
  if (recoil <= 0.16) return;
  const r = 6 + recoil * 11;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 1, x, y, r);
  g.addColorStop(0, coreCol);
  g.addColorStop(0.5, outerCol);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Sharp arcade flash spikes
  ctx.fillStyle = coreCol;
  ctx.beginPath();
  ctx.moveTo(x + r * 1.1, y);
  ctx.lineTo(x + 2, y - r * 0.35);
  ctx.lineTo(x + r * 0.4, y - r * 0.65);
  ctx.lineTo(x, y - 2);
  ctx.lineTo(x, y + 2);
  ctx.lineTo(x + r * 0.4, y + r * 0.65);
  ctx.lineTo(x + 2, y + r * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGlovedHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  gloveCol: string,
  hitFlash: boolean,
): void {
  ctx.fillStyle = hitFlash ? '#ffffff' : gloveCol;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  strokeClean(ctx, INK, 1.5);
}

/**
 * Layer 5: Detailed multi-part 360-degree rotating weapons & gloved hands for all 8 brawlers,
 * matching the 8 high-res PNG portraits 1:1.
 */
function drawBrawlerWeapon(
  ctx: CanvasRenderingContext2D,
  brawlerId: BrawlerId,
  facing: number,
  recoil: number,
  timeSec: number,
  hitFlash: boolean,
  hyper: boolean,
): void {
  const flippedY = Math.cos(facing) < 0 ? -1 : 1;
  const kick = recoil * 7.5;
  const fl = '#ffffff';

  ctx.save();
  ctx.translate(0, -11);
  ctx.rotate(facing);
  ctx.scale(1, flippedY);
  ctx.translate(-kick, 0);

  if (brawlerId === 'roxy') {
    // Roxy: Wood-stocked metallic twin-barrel pump shotgun
    ctx.fillStyle = hitFlash ? fl : '#8b4a24';
    rRect(ctx, -4, 1, 13, 6.5, 2.5);
    ctx.fill();
    strokeClean(ctx, '#2b160a', 1.6);

    // Receiver
    ctx.fillStyle = hitFlash ? fl : '#64748b';
    rRect(ctx, 5, -3.5, 11, 8.5, 2);
    ctx.fill();
    strokeClean(ctx, INK, 1.6);

    // Twin metallic barrels with top highlight
    ctx.fillStyle = hitFlash ? fl : '#475569';
    rRect(ctx, 13, -4, 17, 4.2, 1.5);
    ctx.fill();
    strokeClean(ctx, INK, 1.5);
    ctx.fillStyle = hitFlash ? fl : '#334155';
    rRect(ctx, 13, 0, 17, 4.2, 1.5);
    ctx.fill();
    strokeClean(ctx, INK, 1.5);
    if (!hitFlash) {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(15, -3.2, 13, 1.4);
    }

    // Wooden pump grip
    ctx.fillStyle = hitFlash ? fl : '#9a5428';
    rRect(ctx, 15, 2.5, 10, 4.5, 2);
    ctx.fill();
    strokeClean(ctx, '#2b160a', 1.4);

    // Front sight & gloved hands
    ctx.fillStyle = hitFlash ? fl : '#94a3b8';
    ctx.fillRect(26, -5.8, 3, 2.2);
    drawGlovedHand(ctx, 6, 5.2, 3.6, '#27272a', hitFlash);
    drawGlovedHand(ctx, 19.5, 5.5, 3.6, '#27272a', hitFlash);

    drawMuzzleFlash(ctx, 32, -0.5, recoil, hyper ? '#e879f9' : '#fb923c', '#fef08a');
  } else if (brawlerId === 'revolt') {
    // Revolt: Dual alternating-recoil futuristic metallic-cyan plasma pistols
    const altKick = Math.sin(timeSec * 36) > 0 ? 1 : -1;
    for (const side of [-1, 1]) {
      const kOff = side === altKick ? recoil * 4.5 : recoil * 1.4;
      ctx.save();
      ctx.translate(-kOff, side * 10.5);
      // Grip
      ctx.fillStyle = hitFlash ? fl : '#334155';
      rRect(ctx, 2, -2, 8, 5, 2);
      ctx.fill();
      strokeClean(ctx, INK, 1.5);
      // Heavy cyan-metallic slide
      ctx.fillStyle = hitFlash ? fl : '#475569';
      rRect(ctx, 7, -4, 17, 8, 2.4);
      ctx.fill();
      strokeClean(ctx, INK, 1.5);
      if (!hitFlash) {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(9, -3.2, 12, 2);
        // Glowing cyan plasma energy core
        ctx.fillStyle = hyper ? '#e879f9' : '#38bdf8';
        rRect(ctx, 11, -1.3, 8, 2.8, 1.2);
        ctx.fill();
      }
      drawGlovedHand(ctx, 5.5, 1.2, 3.4, '#3f3f46', hitFlash);
      drawMuzzleFlash(ctx, 26, 0, recoil * (side === altKick ? 1 : 0.45), hyper ? '#e879f9' : '#38bdf8', '#e0f2fe');
      ctx.restore();
    }
  } else if (brawlerId === 'titan') {
    // Titan: Massive mechanical gold-armored orange-glowing power gauntlets!
    const punchReach = recoil * 14;
    for (const side of [-1, 1]) {
      const ext = side === 1 ? punchReach : punchReach * 0.25;
      ctx.save();
      ctx.translate(10 + ext, side * 13);
      // Forearm armor brace
      ctx.fillStyle = hitFlash ? fl : '#d99b26';
      rRect(ctx, -6, -6.5, 14, 13, 4);
      ctx.fill();
      strokeClean(ctx, '#422006', 1.7);
      // Glowing molten energy core vent
      if (!hitFlash) {
        ctx.fillStyle = hyper ? '#e879f9' : '#fb923c';
        rRect(ctx, -2.5, -3.5, 7, 7, 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-0.5, -2, 3, 4);
      }
      // Armored knuckle plates
      ctx.fillStyle = hitFlash ? fl : '#f5c04a';
      rRect(ctx, 5, -6, 9, 12, 3.5);
      ctx.fill();
      strokeClean(ctx, '#422006', 1.6);
      if (!hitFlash) {
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(8, -4.5, 2.5, 9);
      }
      ctx.restore();
    }
    if (recoil > 0.2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = hyper ? '#e879f9' : '#fb923c';
      ctx.lineWidth = 4.5 * recoil;
      ctx.beginPath();
      ctx.arc(20 + punchReach * 0.7, 0, 14 + recoil * 8, -0.85, 0.85);
      ctx.stroke();
      ctx.restore();
    }
  } else if (brawlerId === 'melody') {
    // Melody: Glowing neon teal-pink electric guitar!
    ctx.save();
    ctx.rotate(0.14);
    // Guitar body (stylized double-cutaway contour)
    ctx.fillStyle = hitFlash ? fl : '#22d3ee';
    ctx.beginPath();
    ctx.ellipse(7, 4, 11.5, 8.2, 0.12, 0, Math.PI * 2);
    ctx.fill();
    strokeClean(ctx, '#164e63', 1.6);
    if (!hitFlash) {
      // Pink neon pickguard rim
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(7, 4, 7.2, 4.8, 0.12, 0, Math.PI * 2);
      ctx.stroke();
      // Pickup
      ctx.fillStyle = '#312e81';
      ctx.fillRect(10, 1, 4, 6);
    }
    // Fretboard neck
    ctx.fillStyle = hitFlash ? fl : '#4c1d95';
    rRect(ctx, 14, 1.5, 16, 4.2, 1.5);
    ctx.fill();
    strokeClean(ctx, INK, 1.4);
    // Teal headstock
    ctx.fillStyle = hitFlash ? fl : '#2dd4bf';
    rRect(ctx, 28, 0, 6.5, 7, 2);
    ctx.fill();
    strokeClean(ctx, '#164e63', 1.4);

    drawGlovedHand(ctx, 8, 7.2, 3.3, '#27272a', hitFlash);
    drawGlovedHand(ctx, 22, 5.2, 3.2, '#27272a', hitFlash);

    if (recoil > 0.18) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = hyper ? '#e879f9' : '#2dd4bf';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(32, 3.5, 8 + recoil * 10, -0.75, 0.75);
      ctx.stroke();
      ctx.strokeStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(32, 3.5, 13 + recoil * 12, -0.6, 0.6);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  } else if (brawlerId === 'spark') {
    // Spark: Brass & glowing cyan plasma energy rifle!
    // Stock & bronze body
    ctx.fillStyle = hitFlash ? fl : '#b45309';
    rRect(ctx, 0, -2, 13, 8, 2.5);
    ctx.fill();
    strokeClean(ctx, '#451a03', 1.6);

    // Glowing cyan glass plasma chamber
    ctx.fillStyle = hitFlash ? fl : hyper ? '#e879f9' : '#38bdf8';
    rRect(ctx, 11, -3.5, 14, 7.5, 2.5);
    ctx.fill();
    strokeClean(ctx, '#0c4a6e', 1.5);
    if (!hitFlash) {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(13, -1.6, 10, 2.2);
      // Brass coil rings
      ctx.fillStyle = '#eab308';
      ctx.fillRect(14, -4, 2.5, 8.5);
      ctx.fillRect(20, -4, 2.5, 8.5);
    }

    // Muzzle ring
    ctx.fillStyle = hitFlash ? fl : '#d97706';
    rRect(ctx, 24, -4.2, 5.5, 9, 2);
    ctx.fill();
    strokeClean(ctx, '#451a03', 1.5);

    drawGlovedHand(ctx, 6, 5.2, 3.6, '#78350f', hitFlash);
    drawGlovedHand(ctx, 18, 5.4, 3.6, '#78350f', hitFlash);

    // Subtle live idle electric crackle at barrel tip
    const crackle = 0.5 + 0.5 * Math.sin(timeSec * 22);
    if (!hitFlash) {
      ctx.fillStyle = `rgba(125, 211, 252, ${0.45 + crackle * 0.4})`;
      ctx.beginPath();
      ctx.arc(31, 0, 3 + crackle * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    drawMuzzleFlash(ctx, 31, 0, recoil, hyper ? '#e879f9' : '#38bdf8', '#ffffff');
  } else if (brawlerId === 'boomer') {
    // Boomer: Bundled red dynamite sticks with live sparking fuse!
    const swing = recoil * 0.55;
    ctx.save();
    ctx.translate(14, 4);
    ctx.rotate(-0.35 + swing);
    // Bundle of 3 red sticks
    ctx.fillStyle = hitFlash ? fl : '#dc2626';
    rRect(ctx, -4, -9, 5.5, 17, 2.2);
    ctx.fill();
    strokeClean(ctx, '#450a0a', 1.5);
    ctx.fillStyle = hitFlash ? fl : '#ef4444';
    rRect(ctx, 0.5, -10, 5.5, 18, 2.2);
    ctx.fill();
    strokeClean(ctx, '#450a0a', 1.5);
    // Rope strap
    if (!hitFlash) {
      ctx.fillStyle = '#d97706';
      ctx.fillRect(-4.5, -2, 11, 3.2);
    }
    // Live sparkling fuse
    const sp = 3.5 + Math.sin(timeSec * 28) * 1.6;
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(2, -10);
    ctx.quadraticCurveTo(5, -15, 8, -14);
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(9, -14, sp, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(9, -14, sp * 0.45, 0, Math.PI * 2);
    ctx.fill();
    drawGlovedHand(ctx, 0, 3, 3.8, '#573b24', hitFlash);
    ctx.restore();
  } else if (brawlerId === 'snipa') {
    // Snipa: Long sleek gold-cyan optical scoped sniper rifle!
    // Wood stock
    ctx.fillStyle = hitFlash ? fl : '#78350f';
    rRect(ctx, -3, -1, 11, 6, 2);
    ctx.fill();
    strokeClean(ctx, '#291205', 1.5);
    // Gold receiver with cyan inlay
    ctx.fillStyle = hitFlash ? fl : '#eab308';
    rRect(ctx, 6, -3.5, 15, 7, 2);
    ctx.fill();
    strokeClean(ctx, '#422006', 1.5);
    if (!hitFlash) {
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(9, -1, 9, 2.2);
    }
    // Long slim barrel with glowing cyan energy line
    ctx.fillStyle = hitFlash ? fl : '#334155';
    rRect(ctx, 20, -2.2, 18, 4, 1.5);
    ctx.fill();
    strokeClean(ctx, INK, 1.4);
    if (!hitFlash) {
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(21, -0.8, 15, 1.5);
    }
    // High-power optical scope on top
    ctx.fillStyle = hitFlash ? fl : '#475569';
    rRect(ctx, 10, -8, 12, 4.2, 1.8);
    ctx.fill();
    strokeClean(ctx, INK, 1.3);
    if (!hitFlash) {
      ctx.fillStyle = '#67e8f9';
      ctx.beginPath();
      ctx.arc(22, -5.9, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    drawGlovedHand(ctx, 8, 4.5, 3.2, '#3f3f46', hitFlash);
    drawGlovedHand(ctx, 20, 3.6, 3.2, '#3f3f46', hitFlash);
    drawMuzzleFlash(ctx, 40, -0.2, recoil, hyper ? '#e879f9' : '#38bdf8', '#ffffff');
  } else {
    // Phantom: Dual curved glowing toxic-green assassin energy daggers!
    for (const side of [-1, 1]) {
      const slash = side === 1 ? recoil * 8 : recoil * 3;
      ctx.save();
      ctx.translate(10 + slash, side * 11.5);
      ctx.rotate(side * (0.34 - recoil * 0.45));
      // Dagger hilt
      ctx.fillStyle = hitFlash ? fl : '#334155';
      rRect(ctx, -4, -2, 7, 4, 1.5);
      ctx.fill();
      strokeClean(ctx, INK, 1.3);
      // Glowing curved neon-green toxic blade
      ctx.fillStyle = hitFlash ? fl : hyper ? '#e879f9' : '#4ade80';
      ctx.beginPath();
      ctx.moveTo(2, -3.5);
      ctx.quadraticCurveTo(13, -4, 18, 0);
      ctx.quadraticCurveTo(12, 4.5, 2, 3.2);
      ctx.closePath();
      ctx.fill();
      strokeClean(ctx, '#14532d', 1.4);
      if (!hitFlash) {
        ctx.fillStyle = '#dcfce7';
        ctx.beginPath();
        ctx.moveTo(5, -1.2);
        ctx.lineTo(14, 0);
        ctx.lineTo(5, 1.2);
        ctx.closePath();
        ctx.fill();
      }
      drawGlovedHand(ctx, -1, 0, 3.3, '#1e1b4b', hitFlash);
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Draws a crisp, proportional 5-layer 2.5D stylized arcade brawler for live arena play:
 * 1) Elliptical ground shadow (scales cleanly with jumpZ)
 * 2) Striding dark pants & highlighted boots
 * 3) Cel-shaded upper torso, shoulders, belt/emblem & cape/backpack
 * 4) Proportional head, face shading, aim-tracking expressive eyes/visor & signature hair/hat/helmet/hood
 * 5) 360-degree rotating detailed multi-part weapon layered behind/in-front based on aim direction
 */
export function drawStylizedBrawler(
  ctx: CanvasRenderingContext2D,
  brawlerId: BrawlerId,
  x: number,
  y: number,
  facing: number,
  walkCycle: number,
  scale = 1,
  opts?: BrawlerDrawOpts,
): void {
  const spec = BRAWLERS[brawlerId];
  const hitFlash = Boolean(opts?.hitFlash);
  const hyper = Boolean(opts?.hyper);
  const timeSec = opts?.timeSec ?? 0;
  const jumpZ = opts?.jumpZ ?? 0;
  const recoil = opts?.recoil ?? 0;
  const speedRatio = opts?.speedRatio ?? 0;
  const idlePhase = opts?.idlePhase ?? timeSec * 3.1;
  const hitTilt = opts?.hitTilt ?? 0;
  const fl = '#ffffff';

  const lookX = Math.cos(facing);
  const lookY = Math.sin(facing);
  const facingLeft = lookX < 0;
  const aimingUp = lookY < -0.22;

  const isMoving = speedRatio > 0.08;
  const stride = isMoving ? Math.sin(walkCycle) * Math.min(1, speedRatio) : 0;
  const bounce = isMoving ? Math.abs(Math.sin(walkCycle)) * 2.8 : Math.sin(idlePhase) * 0.9;

  ctx.save();
  if (opts?.alpha !== undefined) ctx.globalAlpha = opts.alpha;

  // === LAYER 1: SOFT ELLIPTICAL GROUND SHADOW ===
  const shadowScale = Math.max(0.42, 1 - jumpZ / 210);
  ctx.save();
  ctx.translate(x, y + 12 * scale);
  ctx.scale(scale * shadowScale, scale * shadowScale);
  ctx.fillStyle = 'rgba(11, 16, 32, 0.34)';
  ctx.beginPath();
  ctx.ellipse(0, 0, brawlerId === 'titan' ? 22 : 17.5, 9.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Respawn golden light beam
  if ((opts?.respawnBeam ?? 0) > 0) {
    const beamA = Math.min(1, (opts!.respawnBeam ?? 0) * 1.4);
    ctx.save();
    ctx.globalAlpha = beamA * 0.55;
    const bg = ctx.createLinearGradient(x, y - 130, x, y + 18);
    bg.addColorStop(0, 'rgba(254, 240, 138, 0)');
    bg.addColorStop(0.65, 'rgba(250, 204, 21, 0.72)');
    bg.addColorStop(1, 'rgba(255, 255, 255, 0.92)');
    ctx.fillStyle = bg;
    ctx.fillRect(x - 20 * scale, y - 130 * scale, 40 * scale, 148 * scale);
    ctx.restore();
  }

  // Move to body anchor with jumpZ elevation & gentle tilt
  ctx.translate(x, y - jumpZ - bounce * scale);
  ctx.scale(scale, scale);

  if (jumpZ > 12) {
    ctx.rotate(
      opts?.jumpKind === 'titan_slam'
        ? Math.sin(timeSec * 14) * 0.25
        : opts?.jumpKind === 'phantom_storm'
          ? timeSec * 9
          : Math.sin(timeSec * 8) * 0.16,
    );
  } else if (hitTilt !== 0) {
    ctx.rotate(hitTilt * 0.26);
  } else if (isMoving) {
    ctx.rotate(lookX * 0.055);
  }

  // Active Hypercharge electric purple aura behind character
  if (hyper) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const hg = ctx.createRadialGradient(0, -14, 4, 0, -14, 34);
    hg.addColorStop(0, 'rgba(240, 171, 252, 0.72)');
    hg.addColorStop(0.55, 'rgba(192, 38, 211, 0.35)');
    hg.addColorStop(1, 'rgba(192, 38, 211, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(0, -14, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // If aiming UP, draw weapon BEHIND torso for authentic 2.5D depth
  if (aimingUp) {
    drawBrawlerWeapon(ctx, brawlerId, facing, recoil, timeSec, hitFlash, hyper);
  }

  // Back capes / backpack tanks (drawn behind legs & torso)
  if (brawlerId === 'snipa') {
    const capeWave = Math.sin(timeSec * 6.5) * 3.5;
    ctx.fillStyle = hitFlash ? fl : '#134e4a';
    ctx.beginPath();
    ctx.moveTo(-8, -16);
    ctx.lineTo(8, -16);
    ctx.quadraticCurveTo(14 + capeWave, -2, 11 + capeWave, 9);
    ctx.quadraticCurveTo(0, 12, -12 + capeWave * 0.6, 8);
    ctx.closePath();
    ctx.fill();
    strokeClean(ctx, '#eab308', 1.5);
  } else if (brawlerId === 'phantom') {
    const cloakWave = Math.sin(timeSec * 7.5) * 4;
    ctx.fillStyle = hitFlash ? fl : '#1e1b4b';
    ctx.beginPath();
    ctx.moveTo(-10, -18);
    ctx.lineTo(10, -18);
    ctx.lineTo(15 + cloakWave, 8);
    ctx.lineTo(5 + cloakWave * 0.5, 4);
    ctx.lineTo(0 + cloakWave, 10);
    ctx.lineTo(-7 + cloakWave * 0.6, 4);
    ctx.lineTo(-14 + cloakWave, 8);
    ctx.closePath();
    ctx.fill();
    strokeClean(ctx, '#0f0d2b', 1.6);
  } else if (brawlerId === 'spark') {
    // Glowing blue cylindrical energy backpack tank
    const tankSide = facingLeft ? 8.5 : -13.5;
    ctx.fillStyle = hitFlash ? fl : '#b45309';
    rRect(ctx, tankSide, -20, 7.5, 16, 3);
    ctx.fill();
    strokeClean(ctx, '#451a03', 1.5);
    if (!hitFlash) {
      ctx.fillStyle = '#38bdf8';
      rRect(ctx, tankSide + 1.4, -17, 4.7, 10, 1.5);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(tankSide + 2.2, -16, 1.5, 8);
    }
  }

  // === LAYER 2: STRIDING LEGS & BOOTS ===
  const isTitan = brawlerId === 'titan';
  const isSlim = brawlerId === 'melody' || brawlerId === 'snipa';
  const legSpread = isTitan ? 7.8 : isSlim ? 5.2 : 6.2;
  const legW = isTitan ? 7.4 : isSlim ? 5.2 : 6;
  const leftSwing = stride * 5.2;
  const rightSwing = -stride * 5.2;

  const pantsCol =
    brawlerId === 'roxy'
      ? '#6b6346'
      : brawlerId === 'revolt'
        ? '#1e293b'
        : brawlerId === 'titan'
          ? '#1e3a5f'
          : brawlerId === 'melody'
            ? '#27272a'
            : brawlerId === 'spark'
              ? '#2e6f73'
              : brawlerId === 'boomer'
                ? '#3b6790'
                : brawlerId === 'snipa'
                  ? '#1f4e52'
                  : '#1e1b33';

  const bootCol =
    brawlerId === 'melody'
      ? '#22d3ee'
      : brawlerId === 'titan'
        ? '#1d3557'
        : brawlerId === 'spark'
          ? '#6d4123'
          : '#2b262d';

  const bootTrim =
    brawlerId === 'revolt' || brawlerId === 'titan' || brawlerId === 'spark'
      ? '#eab308'
      : brawlerId === 'melody'
        ? '#f472b6'
        : '#475569';

  for (const [lx, ly] of [
    [-legSpread, leftSwing],
    [legSpread, rightSwing],
  ]) {
    // Upper trouser
    ctx.fillStyle = hitFlash ? fl : pantsCol;
    rRect(ctx, lx - legW * 0.5, -2 + ly * 0.45, legW, 8.5, 2.5);
    ctx.fill();
    strokeClean(ctx, INK, 1.5);
    // Boot & cuff
    ctx.fillStyle = hitFlash ? fl : bootCol;
    rRect(ctx, lx - legW * 0.55, 4 + ly * 0.55, legW * 1.15, 6.2, 2.4);
    ctx.fill();
    strokeClean(ctx, INK, 1.5);
    if (!hitFlash) {
      ctx.fillStyle = bootTrim;
      ctx.fillRect(lx - legW * 0.4, 4.5 + ly * 0.55, legW * 0.85, 1.8);
    }
  }

  // === LAYER 3: PROPORTIONAL CEL-SHADED TORSO / JACKET / ARMOR ===
  const torsoW = isTitan ? 29 : brawlerId === 'boomer' ? 24 : isSlim ? 18.5 : 21.5;
  const torsoH = isTitan ? 20 : 17.5;
  const torsoTop = -19.5;

  const torsoMain =
    brawlerId === 'roxy'
      ? '#27272a'
      : brawlerId === 'revolt'
        ? '#2563eb'
        : brawlerId === 'titan'
          ? '#1e3a5f'
          : brawlerId === 'melody'
            ? '#06b6d4'
            : brawlerId === 'spark'
              ? '#a17c56'
              : brawlerId === 'boomer'
                ? '#784828'
                : brawlerId === 'snipa'
                  ? '#115e59'
                  : '#2e264a';

  const torsoShade =
    brawlerId === 'roxy'
      ? '#18181b'
      : brawlerId === 'revolt'
        ? '#1d4ed8'
        : brawlerId === 'titan'
          ? '#152947'
          : brawlerId === 'melody'
            ? '#0891b2'
            : brawlerId === 'spark'
              ? '#7c5938'
              : brawlerId === 'boomer'
                ? '#57331a'
                : brawlerId === 'snipa'
                  ? '#0f3d3e'
                  : '#1c1633';

  // Main torso shape (wider shoulders, tapered waist)
  ctx.fillStyle = hitFlash ? fl : torsoMain;
  ctx.beginPath();
  ctx.moveTo(-torsoW * 0.52, torsoTop + 3);
  ctx.quadraticCurveTo(0, torsoTop - 1.5, torsoW * 0.52, torsoTop + 3);
  ctx.lineTo(torsoW * 0.42, torsoTop + torsoH);
  ctx.quadraticCurveTo(0, torsoTop + torsoH + 2, -torsoW * 0.42, torsoTop + torsoH);
  ctx.closePath();
  ctx.fill();
  strokeClean(ctx, INK, 1.75);

  if (!hitFlash) {
    // Cel-shaded lower torso shadow
    ctx.fillStyle = torsoShade;
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.44, torsoTop + torsoH * 0.56);
    ctx.lineTo(torsoW * 0.44, torsoTop + torsoH * 0.56);
    ctx.lineTo(torsoW * 0.4, torsoTop + torsoH - 0.5);
    ctx.lineTo(-torsoW * 0.4, torsoTop + torsoH - 0.5);
    ctx.closePath();
    ctx.fill();

    // Brawler-specific outfit details
    if (brawlerId === 'roxy') {
      // Inner grey tank + ammo belt
      ctx.fillStyle = '#786b5e';
      ctx.fillRect(-4.5, torsoTop + 2, 9, 10);
      ctx.fillStyle = '#713f12';
      ctx.fillRect(-torsoW * 0.43, torsoTop + torsoH - 4.5, torsoW * 0.86, 3.6);
      ctx.fillStyle = '#eab308';
      for (let sx = -7; sx <= 7; sx += 3.5) {
        ctx.fillRect(sx - 1, torsoTop + torsoH - 4.8, 2, 4);
      }
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-2.5, torsoTop + torsoH - 5, 5, 4.4);
    } else if (brawlerId === 'revolt') {
      // Gold pauldrons + sheriff star badge + belt
      ctx.fillStyle = '#facc15';
      rRect(ctx, -torsoW * 0.55, torsoTop + 1, 6.5, 5, 2);
      ctx.fill();
      strokeClean(ctx, '#713f12', 1.2);
      rRect(ctx, torsoW * 0.55 - 6.5, torsoTop + 1, 6.5, 5, 2);
      ctx.fill();
      strokeClean(ctx, '#713f12', 1.2);
      // Gold star badge
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(3.5, torsoTop + 7.5, 2.8, 0, Math.PI * 2);
      ctx.fill();
      // Utility belt
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-torsoW * 0.42, torsoTop + torsoH - 4, torsoW * 0.84, 3.5);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-2.5, torsoTop + torsoH - 4.4, 5, 4.2);
    } else if (brawlerId === 'titan') {
      // Massive riveted navy-gold shoulder pauldrons + golden championship belt
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#1e3a5f';
        ctx.beginPath();
        ctx.ellipse(side * 14.5, torsoTop + 5.5, 7.2, 6.2, side * 0.25, 0, Math.PI * 2);
        ctx.fill();
        strokeClean(ctx, '#eab308', 1.9);
      }
      // Muscular tan chest cutout
      ctx.fillStyle = SKIN;
      rRect(ctx, -7, torsoTop + 1.5, 14, 5.5, 2);
      ctx.fill();
      // Gold star championship belt
      ctx.fillStyle = '#eab308';
      rRect(ctx, -11.5, torsoTop + torsoH - 5.5, 23, 5.8, 2);
      ctx.fill();
      strokeClean(ctx, '#422006', 1.4);
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, torsoTop + torsoH - 2.6, 2.7, 0, Math.PI * 2);
      ctx.fill();
    } else if (brawlerId === 'melody') {
      // Black crop tee + hot pink lapels
      ctx.fillStyle = '#18181b';
      ctx.fillRect(-4.2, torsoTop + 2, 8.4, 10.5);
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.moveTo(-4.5, torsoTop + 2);
      ctx.lineTo(-8, torsoTop + 7);
      ctx.lineTo(-4.2, torsoTop + 9);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(4.5, torsoTop + 2);
      ctx.lineTo(8, torsoTop + 7);
      ctx.lineTo(4.2, torsoTop + 9);
      ctx.closePath();
      ctx.fill();
    } else if (brawlerId === 'spark') {
      // Teal shirt shoulders + leather work apron + belt
      ctx.fillStyle = '#2e6f73';
      rRect(ctx, -torsoW * 0.5, torsoTop + 1, torsoW, 6.5, 3);
      ctx.fill();
      ctx.fillStyle = '#b08962';
      rRect(ctx, -7, torsoTop + 4, 14, 13, 2);
      ctx.fill();
      strokeClean(ctx, '#451a03', 1.2);
      ctx.fillStyle = '#6d4123';
      ctx.fillRect(-torsoW * 0.42, torsoTop + torsoH - 4.2, torsoW * 0.84, 3);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-2.2, torsoTop + torsoH - 4.6, 4.4, 3.8);
    } else if (brawlerId === 'boomer') {
      // Dusty blue work shirt + leather vest + bright red scarf
      ctx.fillStyle = '#3b6790';
      ctx.fillRect(-4.5, torsoTop + 2, 9, 14);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(-7.5, torsoTop + 1.5);
      ctx.lineTo(7.5, torsoTop + 1.5);
      ctx.lineTo(0, torsoTop + 9.5);
      ctx.closePath();
      ctx.fill();
      strokeClean(ctx, '#7f1d1d', 1.2);
      // Belt
      ctx.fillStyle = '#451a03';
      ctx.fillRect(-torsoW * 0.44, torsoTop + torsoH - 4, torsoW * 0.88, 3.6);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-2.5, torsoTop + torsoH - 4.4, 5, 4.2);
    } else if (brawlerId === 'snipa') {
      // Gold vest trim + diagonal bandolier
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-7, torsoTop + 3);
      ctx.lineTo(7, torsoTop + 13);
      ctx.stroke();
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-torsoW * 0.42, torsoTop + torsoH - 4, torsoW * 0.84, 3.4);
    } else {
      // Phantom: Strapped dark assassin tunic + purple scarf
      ctx.fillStyle = '#3b2d63';
      ctx.beginPath();
      ctx.moveTo(-10, torsoTop + 1);
      ctx.lineTo(10, torsoTop + 1);
      ctx.lineTo(6, torsoTop + 7.5);
      ctx.lineTo(-6, torsoTop + 7.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-torsoW * 0.42, torsoTop + torsoH - 4.4, torsoW * 0.84, 3.4);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-2.2, torsoTop + torsoH - 4.6, 4.4, 3.8);
    }
  }

  // === LAYER 4: PROPORTIONAL HEAD, CEL-SHADED FACE, AIM-TRACKING EYES/VISOR & HEADGEAR ===
  const headY = isTitan ? -28.5 : -27.5;
  const headR = isTitan ? 10.2 : 10.6;
  const faceShiftX = lookX * 3.1;
  const faceShiftY = Math.max(-1.2, lookY * 2.1);

  // Base head sphere (skin or dark hood cavity for Phantom)
  ctx.fillStyle = hitFlash ? fl : brawlerId === 'phantom' ? '#0d0c1a' : SKIN;
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  strokeClean(ctx, INK, 1.75);

  // Subtle lower cheek cel-shading
  if (!hitFlash && brawlerId !== 'phantom' && brawlerId !== 'titan') {
    ctx.fillStyle = SKIN_SHADE;
    ctx.beginPath();
    ctx.arc(0, headY + 1, headR - 1.2, 0.25 * Math.PI, 0.75 * Math.PI);
    ctx.fill();
  }

  // Expressive Eyes / Visor (only visible when not facing strictly backward)
  if (!hitFlash && lookY > -0.78) {
    const ex = faceShiftX;
    const ey = headY + 0.6 + faceShiftY;
    if (brawlerId === 'phantom') {
      // Glowing neon-green assassin eyes inside shadow hood!
      ctx.fillStyle = '#4ade80';
      ctx.shadowColor = '#22c55e';
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.moveTo(ex - 6.2, ey - 1.8);
      ctx.lineTo(ex - 1.6, ey - 0.2);
      ctx.lineTo(ex - 5.2, ey + 1.4);
      ctx.closePath();
      ctx.moveTo(ex + 6.2, ey - 1.8);
      ctx.lineTo(ex + 1.6, ey - 0.2);
      ctx.lineTo(ex + 5.2, ey + 1.4);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      // Black cloth face mask below eyes
      ctx.fillStyle = '#1f2937';
      ctx.beginPath();
      ctx.arc(0, headY + 3.2, headR * 0.78, 0.08 * Math.PI, 0.92 * Math.PI);
      ctx.fill();
    } else if (brawlerId === 'revolt') {
      // Glowing futuristic cyan tactical visor
      ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
      rRect(ctx, ex - 7.8, ey - 3, 15.6, 5.4, 2.2);
      ctx.fill();
      strokeClean(ctx, '#0284c7', 1.2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(ex - 5.5, ey - 2.1, 6, 1.5);
    } else if (brawlerId === 'titan') {
      // Navy-gold wrestling mask covering full head with fierce eyes & chin cutout
      ctx.fillStyle = '#1e3a5f';
      ctx.beginPath();
      ctx.arc(0, headY, headR + 0.4, 0, Math.PI * 2);
      ctx.fill();
      strokeClean(ctx, INK, 1.7);
      // Exposed jaw/mouth
      ctx.fillStyle = SKIN;
      rRect(ctx, ex - 4.5, ey + 2.2, 9, 5.2, 2.2);
      ctx.fill();
      // Gold mask trim & fierce white eyes
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ex - 6.5, ey - 2.4);
      ctx.lineTo(ex, ey - 0.2);
      ctx.lineTo(ex + 6.5, ey - 2.4);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ex - 5.4, ey - 1.2, 3.6, 2.2);
      ctx.fillRect(ex + 1.8, ey - 1.2, 3.6, 2.2);
    } else {
      // Stylized expressive arcade eyes (white sclera + dark iris + brow)
      for (const side of [-1, 1]) {
        const cx = ex + side * 3.8;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(cx, ey, 2.4, 2.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = brawlerId === 'melody' ? '#7c3aed' : '#291a16';
        ctx.beginPath();
        ctx.arc(cx + lookX * 0.7, ey + lookY * 0.4, 1.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx + lookX * 0.3 - 0.5, ey - 0.8, 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      // Snipa's signature glowing cyan targeting eye visor on one eye!
      if (brawlerId === 'snipa') {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.65)';
        rRect(ctx, ex - 6.8, ey - 2.6, 6.2, 4.8, 1.5);
        ctx.fill();
        strokeClean(ctx, '#67e8f9', 1.1);
      }
      // Boomer's thick bushy brown beard & mustache!
      if (brawlerId === 'boomer') {
        ctx.fillStyle = '#6b3e1f';
        ctx.beginPath();
        ctx.moveTo(ex - 8.5, ey + 2.5);
        ctx.quadraticCurveTo(ex, ey + 13.5, ex + 8.5, ey + 2.5);
        ctx.quadraticCurveTo(ex, ey + 4.8, ex - 8.5, ey + 2.5);
        ctx.fill();
        strokeClean(ctx, '#3b1f0d', 1.4);
      }
    }
  }

  // Signature Hair / Hat / Helmet / Hood (100% matching each PNG!)
  if (brawlerId === 'roxy') {
    // Spiky violet-magenta hair + knotted purple bandana
    ctx.fillStyle = hitFlash ? fl : '#9333ea';
    ctx.beginPath();
    ctx.moveTo(-11, headY - 2);
    ctx.lineTo(-13, headY - 10);
    ctx.lineTo(-7, headY - 8);
    ctx.lineTo(-4, headY - 16);
    ctx.lineTo(1, headY - 10);
    ctx.lineTo(7, headY - 15);
    ctx.lineTo(9, headY - 8);
    ctx.lineTo(13, headY - 7);
    ctx.lineTo(10, headY - 1);
    ctx.closePath();
    ctx.fill();
    strokeClean(ctx, '#3b0764', 1.6);
    // Purple bandana + side knot tails
    ctx.fillStyle = hitFlash ? fl : '#a855f7';
    rRect(ctx, -10.8, headY - 7.5, 21.6, 4.4, 2);
    ctx.fill();
    strokeClean(ctx, '#3b0764', 1.4);
    const knotX = facingLeft ? 10 : -10;
    ctx.beginPath();
    ctx.moveTo(knotX, headY - 5);
    ctx.lineTo(knotX + (facingLeft ? 6 : -6), headY - 8);
    ctx.lineTo(knotX + (facingLeft ? 5 : -5), headY - 2);
    ctx.closePath();
    ctx.fill();
    strokeClean(ctx, '#3b0764', 1.2);
  } else if (brawlerId === 'revolt') {
    // Crimson sheriff cap + gold band + yellow star emblem
    ctx.fillStyle = hitFlash ? fl : '#dc2626';
    ctx.beginPath();
    ctx.ellipse(0, headY - 7.5, 11.8, 6.2, -0.06, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    strokeClean(ctx, '#450a0a', 1.6);
    // Cap visor brim
    ctx.fillStyle = hitFlash ? fl : '#b91c1c';
    rRect(ctx, -11, headY - 7.5, 22, 3.6, 1.8);
    ctx.fill();
    strokeClean(ctx, '#450a0a', 1.4);
    if (!hitFlash) {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(faceShiftX * 0.4, headY - 8.8, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (brawlerId === 'titan') {
    // Golden wrestling crest mohawk on top of mask
    ctx.fillStyle = hitFlash ? fl : '#eab308';
    ctx.beginPath();
    ctx.moveTo(-3.2, headY - 8.5);
    ctx.lineTo(0, headY - 16.5);
    ctx.lineTo(4.2, headY - 12);
    ctx.lineTo(3.2, headY - 8.5);
    ctx.closePath();
    ctx.fill();
    strokeClean(ctx, '#422006', 1.4);
  } else if (brawlerId === 'melody') {
    // Purple-pink layered hair + glowing cyan headphones + star clip
    ctx.fillStyle = hitFlash ? fl : '#c084fc';
    ctx.beginPath();
    ctx.arc(0, headY - 2.5, headR + 1.8, Math.PI * 0.85, Math.PI * 2.15);
    ctx.lineTo(11, headY + 2);
    ctx.lineTo(7, headY - 3);
    ctx.lineTo(-7, headY - 3);
    ctx.lineTo(-11, headY + 2);
    ctx.closePath();
    ctx.fill();
    strokeClean(ctx, '#4c1d95', 1.5);
    // Cyan headphone band & earcups
    ctx.strokeStyle = hitFlash ? fl : '#22d3ee';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, headY - 1, headR + 2.2, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.fillStyle = hitFlash ? fl : '#22d3ee';
    rRect(ctx, -headR - 4, headY - 4, 4.5, 8, 2);
    ctx.fill();
    strokeClean(ctx, '#164e63', 1.2);
    rRect(ctx, headR - 0.5, headY - 4, 4.5, 8, 2);
    ctx.fill();
    strokeClean(ctx, '#164e63', 1.2);
    if (!hitFlash) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-4.5, headY - 8.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (brawlerId === 'spark') {
    // Spiky ginger-orange hair + large bronze-cyan inventor goggles
    ctx.fillStyle = hitFlash ? fl : '#ea580c';
    ctx.beginPath();
    ctx.moveTo(-11, headY - 2);
    ctx.lineTo(-12.5, headY - 10);
    ctx.lineTo(-6, headY - 15.5);
    ctx.lineTo(0, headY - 11.5);
    ctx.lineTo(6.5, headY - 15);
    ctx.lineTo(12, headY - 9);
    ctx.lineTo(10.5, headY - 1);
    ctx.closePath();
    ctx.fill();
    strokeClean(ctx, '#7c2d12', 1.5);
    // Bronze goggles with glowing cyan lenses
    ctx.fillStyle = hitFlash ? fl : '#d97706';
    ctx.beginPath();
    ctx.arc(-4.4 + faceShiftX * 0.3, headY - 6.6, 4.2, 0, Math.PI * 2);
    ctx.arc(4.4 + faceShiftX * 0.3, headY - 6.6, 4.2, 0, Math.PI * 2);
    ctx.fill();
    strokeClean(ctx, '#451a03', 1.4);
    if (!hitFlash) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(-4.4 + faceShiftX * 0.3, headY - 6.6, 2.5, 0, Math.PI * 2);
      ctx.arc(4.4 + faceShiftX * 0.3, headY - 6.6, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (brawlerId === 'boomer') {
    // Yellow miner helmet with bright glowing headlamp!
    ctx.fillStyle = hitFlash ? fl : '#eab308';
    ctx.beginPath();
    ctx.arc(0, headY - 4.5, 11.8, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    strokeClean(ctx, '#422006', 1.6);
    // Helmet brim
    rRect(ctx, -13, headY - 6.2, 26, 3.6, 1.8);
    ctx.fill();
    strokeClean(ctx, '#422006', 1.5);
    // Glowing headlamp
    ctx.fillStyle = hitFlash ? fl : '#334155';
    ctx.beginPath();
    ctx.arc(faceShiftX * 0.5, headY - 9.2, 4.4, 0, Math.PI * 2);
    ctx.fill();
    strokeClean(ctx, INK, 1.3);
    if (!hitFlash) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(faceShiftX * 0.5, headY - 9.2, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (brawlerId === 'snipa') {
    // Wide-brimmed dark teal-gold sharpshooter hat + feather
    ctx.fillStyle = hitFlash ? fl : '#134e4a';
    ctx.beginPath();
    ctx.ellipse(0, headY - 6.8, 16.5, 4.6, -0.05, 0, Math.PI * 2);
    ctx.fill();
    strokeClean(ctx, '#eab308', 1.5);
    // Hat crown
    ctx.fillStyle = hitFlash ? fl : '#0f3d3e';
    rRect(ctx, -7.8, headY - 14.8, 15.6, 8.8, 3.5);
    ctx.fill();
    strokeClean(ctx, INK, 1.5);
    // Feather plume
    if (!hitFlash) {
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.moveTo(-6, headY - 10);
      ctx.quadraticCurveTo(-15, headY - 18, -11, headY - 21);
      ctx.quadraticCurveTo(-5, headY - 16, -4, headY - 10);
      ctx.closePath();
      ctx.fill();
      strokeClean(ctx, '#78350f', 1.1);
    }
  } else {
    // Phantom: Pointed dark indigo assassin hood framing glowing green eyes
    ctx.fillStyle = hitFlash ? fl : '#2e264a';
    ctx.beginPath();
    ctx.moveTo(-12.5, headY + 2);
    ctx.quadraticCurveTo(-13, headY - 11, 0, headY - 15.5);
    ctx.quadraticCurveTo(13, headY - 11, 12.5, headY + 2);
    ctx.quadraticCurveTo(8, headY - 7, 0, headY - 7.5);
    ctx.quadraticCurveTo(-8, headY - 7, -12.5, headY + 2);
    ctx.closePath();
    ctx.fill();
    strokeClean(ctx, '#120f24', 1.7);
  }

  // If aiming DOWN or SIDE, draw weapon IN FRONT of body!
  if (!aimingUp) {
    drawBrawlerWeapon(ctx, brawlerId, facing, recoil, timeSec, hitFlash, hyper);
  }

  // === STATUS AURAS (Shield, Slow, Poison, Burn) ===
  if (opts?.shield) {
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, -14, 28 + Math.sin(timeSec * 8) * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (opts?.slow) {
    ctx.save();
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.ellipse(0, 8, 22, 11, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (opts?.poison) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const p = (timeSec * 1.8 + i * 0.33) % 1;
      const bx = Math.sin(timeSec * 4 + i * 2.1) * 13;
      const by = 4 - p * 34;
      ctx.globalAlpha = 1 - p;
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(bx, by, 3.2 - p * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (opts?.burn) {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const p = (timeSec * 2.5 + i * 0.25) % 1;
      const fx = Math.cos(timeSec * 7 + i * 1.7) * 12;
      const fy = -2 - p * 30;
      ctx.globalAlpha = 1 - p;
      ctx.fillStyle = i % 2 === 0 ? '#fb923c' : '#fde047';
      ctx.beginPath();
      ctx.arc(fx, fy, 4 * (1 - p * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Spark's 2.5D Animated Plasma Turret:
 * Sturdy 3-legged tripod base + rotating bronze/cobalt dome + recoiling plasma cannon + glowing radar eye!
 */
export function drawStylizedTurret(
  ctx: CanvasRenderingContext2D,
  t: TurretEntity,
  timeSec: number,
): void {
  const isBlue = t.team !== 'red';
  const hit = t.hitFlash > 0;
  const kick = t.fireTimer > 0.42 ? (t.fireTimer - 0.42) * 18 : 0;

  ctx.save();
  ctx.translate(t.x, t.y);

  // Soft ground contact shadow
  ctx.fillStyle = 'rgba(11, 16, 32, 0.32)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 23, 11.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Team ground ring
  ctx.strokeStyle = isBlue ? '#38bdf8' : '#fb7185';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(0, 11, 21, 10.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 3 sturdy metallic tripod legs
  ctx.fillStyle = hit ? '#ffffff' : '#475569';
  for (const ang of [-2.4, -0.75, 1.57]) {
    ctx.save();
    ctx.rotate(ang);
    rRect(ctx, 4, -3.5, 15, 7, 2.5);
    ctx.fill();
    strokeClean(ctx, INK, 1.6);
    ctx.restore();
  }

  // Bronze mechanical collar pedestal
  ctx.fillStyle = hit ? '#ffffff' : '#b45309';
  ctx.beginPath();
  ctx.ellipse(0, 2, 13.5, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  strokeClean(ctx, '#451a03', 1.6);

  // Rotating turret head & plasma barrel
  ctx.save();
  ctx.translate(0, -6);
  ctx.rotate(t.angle);
  ctx.translate(-kick, 0);

  // Recoiling bronze-cyan plasma cannon
  ctx.fillStyle = hit ? '#ffffff' : '#d97706';
  rRect(ctx, 8, -4.5, 18, 9, 2.5);
  ctx.fill();
  strokeClean(ctx, '#451a03', 1.6);
  if (!hit) {
    ctx.fillStyle = isBlue ? '#38bdf8' : '#fb7185';
    rRect(ctx, 13, -2, 10, 4, 1.4);
    ctx.fill();
  }

  // Armored dome housing
  ctx.fillStyle = hit ? '#ffffff' : isBlue ? '#0284c7' : '#e11d48';
  ctx.beginPath();
  ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
  ctx.fill();
  strokeClean(ctx, INK, 1.7);

  // Glowing radar eye
  const eyePulse = 0.78 + Math.sin(timeSec * 8) * 0.22;
  ctx.fillStyle = hit ? '#ffffff' : '#e0f2fe';
  ctx.globalAlpha = eyePulse;
  ctx.beginPath();
  ctx.arc(5.5, 0, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Compact clean HP bar above turret
  const bw = 42;
  ctx.fillStyle = 'rgba(11, 18, 38, 0.85)';
  rRect(ctx, -bw * 0.5 - 1.5, -34, bw + 3, 8, 3);
  ctx.fill();
  ctx.fillStyle = isBlue ? '#38bdf8' : '#fb7185';
  rRect(ctx, -bw * 0.5, -32.5, bw * Math.max(0, t.hp / Math.max(1, t.maxHp)), 5, 2);
  ctx.fill();

  ctx.restore();
}

/**
 * 0.45s KO Elimination Effect: Spinning knockback burst + expanding KO ring + comic stars & smoke!
 */
export function drawKoEffect(
  ctx: CanvasRenderingContext2D,
  ko: KoEffectFx,
  _timeSec: number,
): void {
  const progress = 1 - ko.ttl / Math.max(0.01, ko.maxTtl);
  const alpha = Math.max(0, 1 - progress);
  const spec = BRAWLERS[ko.brawlerId];

  ctx.save();
  ctx.translate(ko.x, ko.y);

  // Expanding bright KO shock ring
  ctx.strokeStyle = ko.color || spec.accentColor;
  ctx.globalAlpha = alpha * 0.85;
  ctx.lineWidth = Math.max(1.5, 5.5 * alpha);
  ctx.beginPath();
  ctx.arc(0, -10, 14 + progress * 44, 0, Math.PI * 2);
  ctx.stroke();

  // Rising smoke puff
  ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
  ctx.globalAlpha = alpha * 0.65;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + progress * 2.2;
    const d = progress * 22;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, -10 + Math.sin(a) * d, 9 * (1 - progress * 0.4), 0, Math.PI * 2);
    ctx.fill();
  }

  // Orbiting yellow KO stars flying outward
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#fde047';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + progress * 4.5;
    const d = 12 + progress * 36;
    const sx = Math.cos(a) * d;
    const sy = -12 + Math.sin(a) * d * 0.72;
    ctx.beginPath();
    ctx.arc(sx, sy, 3.6 * alpha + 1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Brief fading knockback flash silhouette
  if (progress < 0.55) {
    ctx.save();
    ctx.globalAlpha = (1 - progress / 0.55) * 0.65;
    ctx.rotate(progress * 5.2);
    ctx.scale(1 - progress * 0.45, 1 - progress * 0.45);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, -12, 13, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}
