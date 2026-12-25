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

const OUTLINE = '#0f172a';

/**
 * Draws the 360-degree rotated weapon & hands for each of the 8 unique brawlers.
 * Called either BEFORE the torso (when aiming upward) or AFTER the torso (when aiming down/side)
 * for authentic 2.5D depth layering!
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
  const kick = recoil * 8;
  const flashCol = '#ffffff';

  ctx.save();
  ctx.translate(0, -10);
  ctx.rotate(facing);
  ctx.scale(1, flippedY);
  ctx.translate(-kick, 0);

  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (brawlerId === 'roxy') {
    // Twin-barrel heavy pump shotgun
    ctx.fillStyle = hitFlash ? flashCol : '#7c2d12';
    rRect(ctx, -4, 1, 14, 7, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hitFlash ? flashCol : '#334155';
    rRect(ctx, 6, -4, 24, 6.5, 2.5);
    ctx.fill();
    ctx.stroke();
    rRect(ctx, 6, 1.5, 24, 6.5, 2.5);
    ctx.fill();
    ctx.stroke();

    // Purple pump grip + gold muzzle band
    ctx.fillStyle = hitFlash ? flashCol : '#a855f7';
    rRect(ctx, 13, 0, 9, 8.5, 2.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hitFlash ? flashCol : hyper ? '#e879f9' : '#facc15';
    ctx.fillRect(26, -4, 4, 12);
    ctx.strokeRect(26, -4, 4, 12);

    // Hands
    ctx.fillStyle = hitFlash ? flashCol : '#fed7aa';
    ctx.beginPath();
    ctx.arc(4, 5, 4.5, 0, Math.PI * 2);
    ctx.arc(17, 5, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (brawlerId === 'revolt') {
    // Twin rapid plasma revolvers (alternating slight recoil!)
    const alt = Math.sin(timeSec * 24) > 0 ? 1 : 0;
    for (const side of [-1, 1]) {
      const k2 = side === 1 ? kick * (alt ? 0.5 : 0) : kick * (alt ? 0 : 0.5);
      ctx.save();
      ctx.translate(-k2, side * 11);
      ctx.fillStyle = hitFlash ? flashCol : '#1e3a8a';
      rRect(ctx, 2, -3.5, 19, 6.5, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hitFlash ? flashCol : hyper ? '#e879f9' : '#fbbf24';
      ctx.fillRect(16, -3, 5, 5.5);
      ctx.strokeRect(16, -3, 5, 5.5);
      // Hand
      ctx.fillStyle = hitFlash ? flashCol : '#fed7aa';
      ctx.beginPath();
      ctx.arc(4, 1, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (brawlerId === 'titan') {
    // Massive glowing power gauntlets that punch forward!
    const punchFwd = recoil * 14;
    for (const side of [-1, 1]) {
      const p = side === 1 ? punchFwd : -kick * 0.25;
      ctx.save();
      ctx.translate(12 + p, side * 14);
      ctx.fillStyle = hitFlash ? flashCol : hyper ? '#d946ef' : '#2563eb';
      rRect(ctx, -6, -7.5, 16, 15, 6);
      ctx.fill();
      ctx.stroke();
      // Golden knuckle plates
      ctx.fillStyle = hitFlash ? flashCol : '#facc15';
      rRect(ctx, 5, -6, 6, 12, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (brawlerId === 'melody') {
    // Vibrant sunburst electric guitar
    ctx.fillStyle = hitFlash ? flashCol : '#ec4899';
    ctx.beginPath();
    ctx.ellipse(4, 3, 12, 9, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hitFlash ? flashCol : '#facc15';
    ctx.beginPath();
    ctx.arc(4, 3, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Neck + headstock
    ctx.fillStyle = hitFlash ? flashCol : '#2dd4bf';
    rRect(ctx, 13, -1, 17, 6, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hitFlash ? flashCol : '#facc15';
    rRect(ctx, 28, -3, 6, 10, 2);
    ctx.fill();
    ctx.stroke();
    // Hands
    ctx.fillStyle = hitFlash ? flashCol : '#fde68a';
    ctx.beginPath();
    ctx.arc(6, 7, 4.2, 0, Math.PI * 2);
    ctx.arc(20, 4, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (brawlerId === 'spark') {
    // Crackling plasma coil engineer rifle
    ctx.fillStyle = hitFlash ? flashCol : '#ea580c';
    rRect(ctx, 2, -4, 18, 9, 3.5);
    ctx.fill();
    ctx.stroke();
    // Glowing plasma barrel + coils
    ctx.fillStyle = hitFlash ? flashCol : hyper ? '#e879f9' : '#38bdf8';
    rRect(ctx, 18, -3.5, 11, 8, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(28, 0.5, 4.2 + Math.sin(timeSec * 18) * 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Gloved hands
    ctx.fillStyle = hitFlash ? flashCol : '#334155';
    ctx.beginPath();
    ctx.arc(6, 5, 4.2, 0, Math.PI * 2);
    ctx.arc(16, 5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (brawlerId === 'boomer') {
    // Red dynamite bundle with sizzling spark fuse
    ctx.fillStyle = hitFlash ? flashCol : '#dc2626';
    rRect(ctx, 10, -7, 15, 6, 2.5);
    ctx.fill();
    ctx.stroke();
    rRect(ctx, 10, -1, 15, 6, 2.5);
    ctx.fill();
    ctx.stroke();
    // Gold tape
    ctx.fillStyle = hitFlash ? flashCol : '#facc15';
    ctx.fillRect(15, -7, 5, 12);
    ctx.strokeRect(15, -7, 5, 12);
    // Sizzling fuse tip
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(25, -1);
    ctx.quadraticCurveTo(29, -5, 31, -2);
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(31, -2, 3.5 + Math.sin(timeSec * 32) * 1.3, 0, Math.PI * 2);
    ctx.fill();
    // Hand
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.4;
    ctx.fillStyle = hitFlash ? flashCol : '#fed7aa';
    ctx.beginPath();
    ctx.arc(13, 3, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (brawlerId === 'snipa') {
    // Sleek long-barrel energy sniper rifle with glowing optic scope
    ctx.fillStyle = hitFlash ? flashCol : '#ec4899';
    rRect(ctx, -2, -2.5, 16, 6.5, 2.5);
    ctx.fill();
    ctx.stroke();
    // Long barrel
    ctx.fillStyle = hitFlash ? flashCol : '#f8fafc';
    rRect(ctx, 12, -2, 26, 4.5, 2);
    ctx.fill();
    ctx.stroke();
    // Optic scope on top
    ctx.fillStyle = hitFlash ? flashCol : '#38bdf8';
    rRect(ctx, 11, -7.5, 12, 4.8, 2);
    ctx.fill();
    ctx.stroke();
    // Muzzle jewel
    ctx.fillStyle = hitFlash ? flashCol : hyper ? '#e879f9' : '#f472b6';
    ctx.beginPath();
    ctx.arc(38, 0.2, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Gloved hands
    ctx.fillStyle = hitFlash ? flashCol : '#fbcfe8';
    ctx.beginPath();
    ctx.arc(5, 4, 4, 0, Math.PI * 2);
    ctx.arc(16, 3.5, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Phantom: Dual neon venom daggers
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(10, side * 12);
      ctx.rotate(side * 0.14);
      ctx.fillStyle = hitFlash ? flashCol : hyper ? '#e879f9' : '#22c55e';
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(4, -4.5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(4, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dcfce7';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(5, -1.8);
      ctx.lineTo(5, 1.8);
      ctx.closePath();
      ctx.fill();
      // Dark glove
      ctx.fillStyle = hitFlash ? flashCol : '#312e81';
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Sharp muzzle flash star right at firing instant!
  if (recoil > 0.72 && !hitFlash) {
    const mzX = brawlerId === 'snipa' ? 42 : brawlerId === 'titan' ? 28 : 33;
    ctx.save();
    ctx.translate(mzX, 0);
    ctx.fillStyle = hyper ? '#e879f9' : '#fef08a';
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(2, -6);
    ctx.lineTo(4, 0);
    ctx.lineTo(2, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws the stylized 3/4 oblique Brawl Stars character body, head, accessories, and 360-degree weapon.
 * Used identically in live 60 FPS matches AND in Lobby / PostMatch / StarrDrop portraits!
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
  const jumpZ = opts?.jumpZ ?? 0;
  const alpha = opts?.alpha ?? 1;
  const recoil = opts?.recoil ?? 0;
  const speedRatio = Math.max(0, Math.min(1.25, opts?.speedRatio ?? 0));
  const idlePhase = opts?.idlePhase ?? 0;
  const hitTilt = opts?.hitTilt ?? 0;
  const superCast = opts?.superCast ?? 0;
  const hyper = Boolean(opts?.hyper);
  const hitFlash = Boolean(opts?.hitFlash);
  const respawnBeam = opts?.respawnBeam ?? 0;
  const tNow = opts?.timeSec ?? idlePhase;
  const mood = opts?.mood ?? 'idle';

  ctx.save();
  ctx.globalAlpha = alpha;

  // 1. Respawn Sky-Pillar Teleport Beam
  if (respawnBeam > 0) {
    const beamRatio = Math.min(1, respawnBeam / 0.78);
    ctx.save();
    const beamW = 34 * scale * beamRatio;
    const beamGrad = ctx.createLinearGradient(x - beamW, y, x + beamW, y);
    beamGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    beamGrad.addColorStop(0.5, `rgba(224, 242, 254, ${0.78 * beamRatio})`);
    beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(x - beamW, y - 260 * scale, beamW * 2, 276 * scale);
    ctx.restore();
  }

  // 2. Kinematics: Walking Stride, Mood Animation, Breathing & Recoil
  const isMoving = speedRatio > 0.08;
  const strideSin = Math.sin(walkCycle);
  const hopHeight = isMoving
    ? Math.abs(strideSin) * 5.2 * speedRatio * scale
    : mood === 'victory'
      ? Math.abs(Math.sin(tNow * 6)) * 12 * scale
      : 0;
  const breath = Math.sin(idlePhase);
  const idleY = isMoving ? 0 : mood === 'defeat' ? -4 * scale : breath * 1.6 * scale;
  const superLift = superCast > 0 ? Math.sin(Math.min(1, superCast * 2.5) * Math.PI) * 9 * scale : 0;
  const dropInZ = respawnBeam > 0.35 ? ((respawnBeam - 0.35) / 0.43) * 85 * scale : 0;

  // 3. Elliptical Contact Shadow (scales smoothly with air height!)
  const totalAir = jumpZ + hopHeight + superLift + dropInZ;
  const shScale = Math.max(0.36, 1 - totalAir / 155);
  const wideFactor = brawlerId === 'titan' ? 1.18 : 1.0;
  ctx.fillStyle = 'rgba(10, 15, 30, 0.42)';
  ctx.beginPath();
  ctx.ellipse(x, y + 15 * scale, 21 * wideFactor * scale * shScale, 10 * scale * shScale, 0, 0, Math.PI * 2);
  ctx.fill();

  const rx = -Math.cos(facing) * recoil * 5.5 * scale;
  const ry = -Math.sin(facing) * recoil * 5.5 * scale;
  const flipX = Math.cos(facing) < 0 ? -1 : 1;
  const bodyLean =
    mood === 'defeat'
      ? -0.14
      : mood === 'victory'
        ? Math.sin(tNow * 6) * 0.09
        : isMoving
          ? flipX * 0.07 * speedRatio + strideSin * 0.05 * speedRatio
          : breath * 0.018;

  ctx.translate(x + rx, y - jumpZ - dropInZ - hopHeight - idleY - superLift + ry);
  ctx.scale(scale, scale);

  // 4. Hypercharge Electric Purple Flame Aura
  if (hyper) {
    ctx.save();
    const hPulse = 1 + Math.sin(tNow * 15) * 0.09;
    const hg = ctx.createRadialGradient(0, -14, 4, 0, -14, 44 * hPulse);
    hg.addColorStop(0, 'rgba(232, 121, 249, 0.72)');
    hg.addColorStop(0.55, 'rgba(168, 85, 247, 0.34)');
    hg.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(0, -14, 44 * hPulse, 0, Math.PI * 2);
    ctx.fill();
    // Crackling purple lightning arcs
    ctx.strokeStyle = '#f0abfc';
    ctx.lineWidth = 2.2;
    for (let z = 0; z < 3; z++) {
      const za = tNow * 7 + (z * Math.PI * 2) / 3;
      const sx = Math.cos(za) * 24;
      const sy = -12 + Math.sin(za) * 18;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx * 1.25 + Math.sin(tNow * 40 + z) * 4, sy - 8);
      ctx.lineTo(sx * 1.05, sy - 16);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5. Mid-Air Super & Super Cast Auras
  if (jumpZ > 12 && opts?.jumpKind === 'titan_slam') {
    const mg = ctx.createRadialGradient(0, -10, 6, 0, -10, 44);
    mg.addColorStop(0, 'rgba(254, 240, 138, 0.75)');
    mg.addColorStop(0.6, 'rgba(249, 115, 22, 0.45)');
    mg.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, -10, 44, 0, Math.PI * 2);
    ctx.fill();
  } else if (jumpZ > 12 && opts?.jumpKind === 'phantom_storm') {
    ctx.save();
    ctx.rotate(tNow * 10);
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([11, 7]);
    ctx.beginPath();
    ctx.arc(0, -10, 32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  } else if (superCast > 0) {
    const g = ctx.createRadialGradient(0, -12, 6, 0, -12, 42);
    g.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
    g.addColorStop(0.55, 'rgba(250, 204, 21, 0.38)');
    g.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -12, 42, 0, Math.PI * 2);
    ctx.fill();
  }

  // Weapon behind torso when aiming upward!
  const aimUp = Math.sin(facing) < -0.2;
  if (aimUp) {
    drawBrawlerWeapon(ctx, brawlerId, facing, recoil, tNow, hitFlash, hyper);
  }

  // 6. Animated Stride Legs & Boots
  ctx.save();
  ctx.rotate(bodyLean + hitTilt);

  const legSwing = isMoving ? strideSin * 6.5 * speedRatio : 0;
  const legLiftL = isMoving ? Math.max(0, -strideSin) * 4.5 * speedRatio : 0;
  const legLiftR = isMoving ? Math.max(0, strideSin) * 4.5 * speedRatio : 0;
  const legSpread = brawlerId === 'titan' ? 9.5 : 7.2;

  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.fillStyle = hitFlash ? '#ffffff' : brawlerId === 'phantom' ? '#0f172a' : '#1e293b';

  // Left boot
  rRect(ctx, -legSpread - 4.5, 4 - legLiftL + legSwing * 0.45, 9.5, 11, 4.5);
  ctx.fill();
  ctx.stroke();
  // Right boot
  rRect(ctx, legSpread - 5, 4 - legLiftR - legSwing * 0.45, 9.5, 11, 4.5);
  ctx.fill();
  ctx.stroke();

  // 7. Trailing Cape / Cloak / Backpack (behind body)
  const capeSway = Math.sin(tNow * 6 + walkCycle * 0.5) * (isMoving ? 4.5 : 1.8);
  if (brawlerId === 'phantom' || brawlerId === 'snipa') {
    ctx.fillStyle = hitFlash ? '#ffffff' : brawlerId === 'phantom' ? '#1e1b4b' : '#be185d';
    ctx.beginPath();
    ctx.moveTo(-12, -16);
    ctx.lineTo(12, -16);
    ctx.lineTo(15 + capeSway, 9);
    ctx.quadraticCurveTo(capeSway, 13, -15 + capeSway, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (brawlerId === 'spark' || brawlerId === 'boomer') {
    // Engineer/Demolitionist backpack peek
    ctx.fillStyle = hitFlash ? '#ffffff' : brawlerId === 'spark' ? '#0369a1' : '#92400e';
    rRect(ctx, -16 * flipX - 3, -17, 10, 16, 4);
    ctx.fill();
    ctx.stroke();
  }

  // 8. Stylized 3/4 Torso & Armor / Jacket Details
  const torsoW = brawlerId === 'titan' ? 32 : brawlerId === 'boomer' ? 27 : 24;
  const torsoH = brawlerId === 'titan' ? 24 : 21;
  const torsoY = -18 + (mood === 'defeat' ? 2 : 0);

  ctx.fillStyle = hitFlash ? '#ffffff' : spec.primaryColor;
  rRect(ctx, -torsoW * 0.5, torsoY, torsoW, torsoH, 9);
  ctx.fill();
  ctx.stroke();

  if (!hitFlash) {
    // Specular shoulder highlight + belt/trim
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    rRect(ctx, -torsoW * 0.38, torsoY + 2.5, torsoW * 0.76, 5.5, 3);
    ctx.fill();

    // Character-specific torso detail
    if (brawlerId === 'roxy') {
      // Shoulder pauldron + gold star clasp
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.arc(-11 * flipX, torsoY + 5, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-torsoW * 0.45, torsoY + torsoH - 6, torsoW * 0.9, 4);
    } else if (brawlerId === 'revolt') {
      // Cyber-sheriff gold lapels & sheriff badge
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(-5, torsoY + 2, 10, torsoH - 4);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(5 * flipX, torsoY + 8, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (brawlerId === 'titan') {
      // Championship gold belt + armored chest plate
      ctx.fillStyle = '#f59e0b';
      rRect(ctx, -15, torsoY + torsoH - 7, 30, 6.5, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, torsoY + torsoH - 3.8, 3.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (brawlerId === 'melody') {
      // Vibrant turquoise stage vest lapels
      ctx.fillStyle = '#2dd4bf';
      ctx.beginPath();
      ctx.moveTo(-10, torsoY + 1);
      ctx.lineTo(0, torsoY + 11);
      ctx.lineTo(10, torsoY + 1);
      ctx.lineTo(8, torsoY + torsoH - 2);
      ctx.lineTo(-8, torsoY + torsoH - 2);
      ctx.closePath();
      ctx.fill();
    } else if (brawlerId === 'spark') {
      // Overalls straps + glowing blue chest core
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(-8, torsoY + 1, 16, torsoH - 2);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, torsoY + 9, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (brawlerId === 'boomer') {
      // Bandolier strap across chest
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-10, torsoY + 2);
      ctx.lineTo(10, torsoY + torsoH - 2);
      ctx.stroke();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.6;
    } else if (brawlerId === 'snipa') {
      // Elegant sky-blue cravat & gold trim
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(0, torsoY + 2);
      ctx.lineTo(-5, torsoY + 13);
      ctx.lineTo(5, torsoY + 13);
      ctx.closePath();
      ctx.fill();
    } else if (brawlerId === 'phantom') {
      // Venom green glowing chest emblem
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(0, torsoY + 4);
      ctx.lineTo(5.5, torsoY + 11);
      ctx.lineTo(0, torsoY + 16);
      ctx.lineTo(-5.5, torsoY + 11);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 9. Expressive Head, Eyes & Signature Headgear
  const headR = brawlerId === 'titan' ? 14.5 : 13.5;
  const headY = torsoY - headR * 0.72;
  const lookShiftX = Math.cos(facing) * 3.2;
  const lookShiftY = Math.sin(facing) * 2.0;

  // Head base
  ctx.fillStyle = hitFlash
    ? '#ffffff'
    : brawlerId === 'phantom'
      ? '#090d1f'
      : brawlerId === 'titan'
        ? '#1d4ed8'
        : '#fed7aa';
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Eyes (track facing direction cleanly!)
  if (!hitFlash && Math.sin(facing) > -0.68) {
    const eyeY = headY + 1.2 + lookShiftY * 0.6;
    if (brawlerId === 'phantom') {
      // Glowing neon emerald eyes inside dark hood!
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.ellipse(lookShiftX - 4.5, eyeY, 3.2, 2.1, -0.18, 0, Math.PI * 2);
      ctx.ellipse(lookShiftX + 4.5, eyeY, 3.2, 2.1, 0.18, 0, Math.PI * 2);
      ctx.fill();
    } else if (brawlerId === 'titan') {
      // Glowing cyan mask eye slits
      ctx.fillStyle = '#e0f2fe';
      rRect(ctx, lookShiftX - 7.5, eyeY - 2, 5.5, 4, 1.5);
      ctx.fill();
      rRect(ctx, lookShiftX + 2, eyeY - 2, 5.5, 4, 1.5);
      ctx.fill();
    } else {
      // Expressive cartoon eyes with white catchlights
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(lookShiftX - 4.3, eyeY, 2.4, 0, Math.PI * 2);
      ctx.arc(lookShiftX + 4.3, eyeY, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(lookShiftX - 3.6, eyeY - 0.8, 0.95, 0, Math.PI * 2);
      ctx.arc(lookShiftX + 5.0, eyeY - 0.8, 0.95, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Signature Hat / Hair / Helmet per Brawler
  if (!hitFlash) {
    if (brawlerId === 'roxy') {
      // Spiky magenta-purple hair + bold yellow-trimmed bandana
      ctx.fillStyle = '#c026d3';
      ctx.beginPath();
      ctx.arc(0, headY - 3, headR + 1.5, Math.PI * 1.05, Math.PI * -0.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      rRect(ctx, -headR - 1, headY - 7.5, (headR + 1) * 2, 5.5, 2.5);
      ctx.fill();
      ctx.stroke();
    } else if (brawlerId === 'revolt') {
      // Cyber-sheriff visor cap + red pompadour tuft
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.ellipse(2 * flipX, headY - 11, 12, 6.5, -0.15 * flipX, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      rRect(ctx, -11, headY - 7.5, 22, 4.8, 2);
      ctx.fill();
      ctx.stroke();
    } else if (brawlerId === 'titan') {
      // Golden crest fin on armored luchador helmet
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(-4, headY - headR + 2);
      ctx.lineTo(0, headY - headR - 8);
      ctx.lineTo(4, headY - headR + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (brawlerId === 'melody') {
      // Glowing cyan headset + gold star crown
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, headY - 2, headR + 2, Math.PI, 0);
      ctx.stroke();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.4;
      ctx.fillStyle = '#ec4899';
      ctx.beginPath();
      ctx.arc(-headR - 1, headY, 4.5, 0, Math.PI * 2);
      ctx.arc(headR + 1, headY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(-6, headY - headR + 1);
      ctx.lineTo(-3, headY - headR - 7);
      ctx.lineTo(0, headY - headR - 2);
      ctx.lineTo(3, headY - headR - 7);
      ctx.lineTo(6, headY - headR + 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (brawlerId === 'spark') {
      // Reddish-orange hair + large brass/cyan engineer goggles
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(0, headY - 3, headR + 1, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(-5.5, headY - 6.5, 5.2, 0, Math.PI * 2);
      ctx.arc(5.5, headY - 6.5, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.arc(-6.8, headY - 7.8, 1.8, 0, Math.PI * 2);
      ctx.arc(4.2, headY - 7.8, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (brawlerId === 'boomer') {
      // Bushy white beard + yellow miner helmet with glowing headlamp
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.arc(0, headY + 7, 10, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, headY - 3, headR + 2, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing headlamp
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(lookShiftX * 0.5, headY - 11, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (brawlerId === 'snipa') {
      // Elegant wide-brimmed sharpshooter hat with pink ribbon
      ctx.fillStyle = '#f9a8d4';
      ctx.beginPath();
      ctx.ellipse(0, headY - 7.5, headR + 7, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ec4899';
      ctx.beginPath();
      ctx.arc(0, headY - 9, 10, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (brawlerId === 'phantom') {
      // Pointed dark shadow assassin hood
      ctx.fillStyle = '#1e1b4b';
      ctx.beginPath();
      ctx.moveTo(-headR - 2, headY + 2);
      ctx.quadraticCurveTo(-headR, headY - headR - 5, 0, headY - headR - 8);
      ctx.quadraticCurveTo(headR, headY - headR - 5, headR + 2, headY + 2);
      ctx.quadraticCurveTo(0, headY - headR + 4, -headR - 2, headY + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore(); // end body lean

  // 10. Foreground 360-degree weapon (when aiming down or horizontally!)
  if (!aimUp) {
    drawBrawlerWeapon(ctx, brawlerId, facing, recoil, tNow, hitFlash, hyper);
  }

  // 11. Snipa Umbrella Canopy during Escape Leap
  if (jumpZ > 10 && opts?.jumpKind === 'snipa_escape') {
    ctx.save();
    ctx.translate(0, -48);
    ctx.fillStyle = '#ec4899';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 6, 26, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fbcfe8';
    ctx.beginPath();
    ctx.arc(0, 6, 13, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 12. Status Effects (Shield Dome, Slow Frost Ring, Poison Bubbles, Burn Flames)
  if (opts?.shield) {
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, -10, 31, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  if (opts?.slow) {
    ctx.save();
    ctx.strokeStyle = '#a78bfa';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.ellipse(0, 12, 26, 14, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  if (opts?.poison) {
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(0, -10, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Rising green bubbles
    for (let b = 0; b < 3; b++) {
      const bx = Math.sin(tNow * 5 + b * 2.1) * 14;
      const by = -22 - ((tNow * 24 + b * 9) % 18);
      ctx.fillStyle = '#86efac';
      ctx.beginPath();
      ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (opts?.burn) {
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2.8;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, -10, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

/**
 * 2.5D Animated Spark Plasma Turret: fixed armored tripod base + rotating glowing cannon dome + barrel recoil!
 */
export function drawStylizedTurret(
  ctx: CanvasRenderingContext2D,
  t: TurretEntity,
  timeSec: number,
): void {
  const isRed = t.team === 'red';
  const mainCol = t.hitFlash > 0 ? '#ffffff' : isRed ? '#e11d48' : '#0284c7';
  const accentCol = isRed ? '#fda4af' : '#38bdf8';
  const recoil = Math.max(0, 1 - t.fireTimer / 0.12) * 5;

  ctx.save();
  ctx.translate(t.x, t.y);

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
  ctx.beginPath();
  ctx.ellipse(0, 13, 22, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Fixed armored 3-legged tripod base
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  ctx.fillStyle = '#334155';
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    ctx.save();
    ctx.rotate(a);
    rRect(ctx, 4, -4, 16, 8, 3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Pedestal ring
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(0, 2, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Raised rotating turret dome + recoiling plasma cannon
  ctx.save();
  ctx.translate(0, -5);
  ctx.fillStyle = mainCol;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.rotate(t.angle);
  ctx.translate(-recoil, 0);
  ctx.fillStyle = t.hitFlash > 0 ? '#ffffff' : '#475569';
  rRect(ctx, 4, -5.5, 21, 11, 3.5);
  ctx.fill();
  ctx.stroke();

  // Glowing plasma nozzle tip
  ctx.fillStyle = accentCol;
  ctx.beginPath();
  ctx.arc(24, 0, 4.2 + Math.sin(timeSec * 14) * 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Cute glowing radar eye on top of dome
  ctx.fillStyle = accentCol;
  ctx.beginPath();
  ctx.arc(Math.cos(t.angle) * 5, -7 + Math.sin(t.angle) * 3, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();

  // Crisp Overhead Turret HP Bar
  ctx.fillStyle = OUTLINE;
  rRect(ctx, t.x - 24, t.y - 38, 48, 9, 3.5);
  ctx.fill();
  ctx.fillStyle = isRed ? '#fb7185' : '#38bdf8';
  rRect(ctx, t.x - 22, t.y - 36, 44 * Math.max(0, t.hp / Math.max(1, t.maxHp)), 5, 2);
  ctx.fill();
}

/**
 * 0.45s Dramatic KO Elimination Effect: brief spinning knockback + star/smoke burst + fading KO ring!
 */
export function drawKoEffect(
  ctx: CanvasRenderingContext2D,
  ko: KoEffectFx,
  timeSec: number,
): void {
  const progress = 1 - Math.max(0, ko.ttl / Math.max(0.01, ko.maxTtl));
  const alpha = Math.max(0, 1 - progress * 1.08);
  const ringR = 18 + progress * 58;

  ctx.save();
  // Expanding fading KO shockwave ring
  ctx.globalAlpha = alpha * 0.85;
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = Math.max(1.5, 6 * (1 - progress));
  ctx.beginPath();
  ctx.arc(ko.x, ko.y, ringR, 0, Math.PI * 2);
  ctx.stroke();

  // Spinning knocked-back shrinking silhouette in first 55% of KO!
  if (progress < 0.65) {
    const bodyAlpha = Math.max(0, 1 - progress / 0.65);
    const shrink = 1 - progress * 0.55;
    ctx.save();
    ctx.globalAlpha = bodyAlpha * 0.85;
    ctx.translate(ko.x, ko.y - Math.sin(progress * Math.PI) * 28);
    ctx.rotate(progress * Math.PI * 2.4);
    ctx.scale(shrink, shrink);
    drawStylizedBrawler(ctx, ko.brawlerId, 0, 0, ko.facing, 0, 0.9, {
      hitFlash: progress < 0.2,
      timeSec,
      mood: 'defeat',
    });
    ctx.restore();
  }

  // Orbiting KO cartoon stars + smoke puffs
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + progress * 5.2;
    const dist = 16 + progress * 34;
    const sx = ko.x + Math.cos(a) * dist;
    const sy = ko.y - 12 + Math.sin(a) * dist * 0.65;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1.5, 5 * (1 - progress * 0.7)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
