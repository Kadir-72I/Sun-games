import { clamp, TAU } from '../../engine/math';
import { getCachedSprite, getRadialGlowSprite } from './glowCache';
import type { HeroId } from './types';

export interface HeroSpriteOptions {
  heroId: HeroId;
  x: number;
  y: number;
  radius: number;
  aimAngle: number;
  walkPhase: number;
  moveAngle: number;
  isMoving: boolean;
  attackSwing: number; // 0..1 (1 = start of swing/shot, decays to 0)
  swingDir: number; // 1 or -1
  elapsed: number;
  color: string;
  secondaryColor: string;
  hurtFlash?: number;
  invulnBlink?: boolean;
  shield?: number;
  berserkActive?: boolean;
  korKaniBonus?: number;
  focusStacks?: number;
  guaranteedCrit?: boolean;
  buffSpeed?: boolean;
  buffFury?: boolean;
  isGhost?: boolean;
  ghostAlpha?: number;
}

export interface EnemySpriteOptions {
  kind: string;
  x: number;
  y: number;
  radius: number;
  facingAngle: number;
  animPhase: number;
  elapsed: number;
  color: string;
  coreColor: string;
  hitFlash: number; // >0 = bright crisp white hit flash!
  slowed?: boolean;
  buffed?: boolean;
  isDashing?: boolean;
  sealStacks?: number;
}

export interface BossSpriteOptions {
  bossType: 'malakor' | 'azrath' | 'noctis';
  x: number;
  y: number;
  radius: number;
  facingAngle: number;
  elapsed: number;
  color: string;
  coreColor: string;
  phase: number;
  hitFlash: number;
  introTimer: number;
  phaseInvulnTimer: number;
}

/**
 * Shared Top-Down Hades-style Warrior Renderer for all 6 Solaris Heroes.
 * Also renders silhouette Dash Afterimages when `isGhost` is true.
 */
export function drawHeroSprite(ctx: CanvasRenderingContext2D, o: HeroSpriteOptions): void {
  const {
    heroId,
    x,
    y,
    radius,
    aimAngle,
    walkPhase,
    moveAngle,
    isMoving,
    attackSwing,
    swingDir,
    elapsed,
    color,
    secondaryColor,
    hurtFlash = 0,
    invulnBlink = false,
    shield = 0,
    berserkActive = false,
    korKaniBonus = 0,
    focusStacks = 0,
    guaranteedCrit = false,
    buffSpeed = false,
    buffFury = false,
    isGhost = false,
    ghostAlpha = 0.4,
  } = o;

  ctx.save();
  ctx.translate(x, y);

  if (isGhost) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = ghostAlpha;
  }

  // 1. Ambient Hero Ground Light & Soft Ground Shadow
  if (!isGhost) {
    const lightSprite = getRadialGlowSprite(
      `hero_light_${color}_${secondaryColor}`,
      [
        [0, `${color}30`],
        [0.55, `${secondaryColor}10`],
        [1, 'rgba(0,0,0,0)'],
      ],
      128,
      0.05,
    );
    if (lightSprite) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(lightSprite, -148, -148, 296, 296);
      ctx.restore();
    }

    // Soft directional drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.54)';
    ctx.beginPath();
    ctx.ellipse(-2, radius * 0.68, radius * 1.05, radius * 0.56, 0, 0, TAU);
    ctx.fill();
  }

  // 2. Status / Passive Rings (Shield Hex Barrier, Berserk, Kor Kanı, Crit, Buffs)
  if (!isGhost) {
    if (shield > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#fde047';
      ctx.fillStyle = 'rgba(253, 224, 71, 0.11)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + elapsed * 0.9;
        const r = radius + 11;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (berserkActive) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, radius + 14 + Math.sin(elapsed * 16) * 2.5, elapsed * 4, elapsed * 4 + TAU);
      ctx.stroke();
      ctx.restore();
    }

    if (heroId === 'berserker' && korKaniBonus > 0.06) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(249, 115, 22, ${0.35 + korKaniBonus})`;
      ctx.lineWidth = 2 + korKaniBonus * 4;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 9 + Math.sin(elapsed * 14) * 2, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    if (heroId === 'reaper' && guaranteedCrit) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 11, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    if (heroId === 'archer' && focusStacks > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let s = 0; s < focusStacks; s++) {
        const a = elapsed * 3.2 + (s / 5) * TAU;
        const fx = Math.cos(a) * (radius + 17);
        const fy = Math.sin(a) * (radius + 17);
        ctx.fillStyle = focusStacks >= 5 ? '#fde047' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(fx, fy, focusStacks >= 5 ? 4.2 : 3, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    if (buffSpeed || buffFury) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = buffFury ? '#f97316' : '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, radius + 19, -elapsed * 5, -elapsed * 5 + TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3. Trailing Cape / Scarf (flows opposite movement or facing angle!)
  const trailDir = isMoving ? moveAngle + Math.PI : aimAngle + Math.PI;
  const flutter = Math.sin(elapsed * (isMoving ? 14 : 5)) * (isMoving ? 6 : 2.5);
  ctx.save();
  ctx.rotate(trailDir);
  if (heroId === 'reaper') {
    // Twin tattered shadow scarf ribbons
    const scarfColor = isGhost ? color : '#3b0764';
    ctx.fillStyle = scarfColor;
    ctx.strokeStyle = isGhost ? '#ffffff' : '#c084fc';
    ctx.lineWidth = 1.2;
    [-1, 1].forEach((side) => {
      ctx.beginPath();
      ctx.moveTo(4, side * 5);
      ctx.quadraticCurveTo(18, side * 10 + flutter * 0.7, 30, side * 6 + flutter);
      ctx.lineTo(25, side * 1 + flutter * 0.5);
      ctx.quadraticCurveTo(14, side * 4, 2, side * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    });
  } else {
    const capeFill = isGhost
      ? color
      : heroId === 'paladin'
        ? '#b91c1c'
        : heroId === 'oracle'
          ? '#1e1b4b'
          : heroId === 'berserker'
            ? '#7f1d1d'
            : heroId === 'archer'
              ? '#0c4a6e'
              : '#064e3b';
    const capeTrim = isGhost ? '#ffffff' : secondaryColor;
    const capeLen = isMoving ? 28 : 21;
    ctx.fillStyle = capeFill;
    ctx.strokeStyle = capeTrim;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(4, -10);
    ctx.quadraticCurveTo(capeLen * 0.55, -13 + flutter * 0.5, capeLen, -8 + flutter);
    ctx.lineTo(capeLen - 3, flutter * 0.7);
    ctx.lineTo(capeLen, 8 + flutter);
    ctx.quadraticCurveTo(capeLen * 0.55, 13 + flutter * 0.5, 4, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 4. Orient Upper Body & Weapons toward Aim Angle
  const stride = isMoving ? Math.sin(walkPhase) * 6.5 : 0;
  const bob = isMoving ? Math.abs(Math.cos(walkPhase)) * -2 : 0;
  ctx.translate(0, bob);
  ctx.rotate(aimAngle);

  // Rhythmic walking boots
  const bootFill = isGhost ? color : '#1e1b2e';
  ctx.fillStyle = bootFill;
  ctx.beginPath();
  ctx.ellipse(stride, -8, 6, 4, 0, 0, TAU);
  ctx.ellipse(-stride, 8, 6, 4, 0, 0, TAU);
  ctx.fill();

  const flashWhite = !isGhost && (hurtFlash > 0.3 || invulnBlink);
  const swingEase = attackSwing * attackSwing;

  // 5. Hero-Specific Weapons, Armor & Headgear
  if (heroId === 'paladin') {
    // Left Hand: Curved Golden Light Buckler Shield
    ctx.save();
    ctx.translate(10, -13);
    ctx.fillStyle = flashWhite ? '#ffffff' : '#92400e';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 10, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.lineTo(-4, 5);
    ctx.lineTo(-4, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Right Hand: Broad Gleaming Solar Sword (swings dynamically!)
    ctx.save();
    const swordAngle = swingEase > 0.01 ? swingDir * (-1.35 + (1 - swingEase) * 2.7) : 0.32;
    ctx.translate(6, 13);
    ctx.rotate(swordAngle);
    // Blade glow
    ctx.fillStyle = isGhost ? color : '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(4, -3.5);
    ctx.lineTo(28, -2);
    ctx.lineTo(35, 0);
    ctx.lineTo(28, 2);
    ctx.lineTo(4, 3.5);
    ctx.closePath();
    ctx.fill();
    // White hot blade core
    ctx.fillStyle = '#fffbeb';
    ctx.fillRect(6, -1, 24, 2);
    // Crossguard
    ctx.fillStyle = '#f97316';
    ctx.fillRect(2, -7, 4, 14);
    ctx.restore();

    // Ivory-Gold Pauldrons & Torso
    ctx.fillStyle = flashWhite ? '#ffffff' : isGhost ? color : '#fef3c7';
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 15, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Armored Shoulder Plates
    [-1, 1].forEach((side) => {
      ctx.fillStyle = flashWhite ? '#ffffff' : '#fbbf24';
      ctx.beginPath();
      ctx.ellipse(-1, side * 12, 7.5, 6, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    });

    // Sun-Crowned Helm
    ctx.fillStyle = flashWhite ? '#ffffff' : '#fffbeb';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(2, 0, 9.5, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // Golden solar crest spikes
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(3, -5);
    ctx.lineTo(-6, 0);
    ctx.lineTo(3, 5);
    ctx.closePath();
    ctx.fill();
  } else if (heroId === 'oracle') {
    // Floating Crescent Moon Halo behind shoulders
    if (!isGhost) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-9, 0, 15, Math.PI * 0.62, Math.PI * 1.38);
      ctx.stroke();
      ctx.restore();
    }

    // Crescent-Tipped Sun/Moon Staff (recoils on cast)
    const recoil = swingEase * 7;
    ctx.save();
    ctx.translate(8 - recoil, 11);
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(22, 0);
    ctx.stroke();
    // Glowing crescent head
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(25, 0, 6.5, -Math.PI * 0.7, Math.PI * 0.7);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(25, 0, 3 + swingEase * 2.5, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Midnight-blue & moon-silver robes
    ctx.fillStyle = flashWhite ? '#ffffff' : isGhost ? color : '#1e1b4b';
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 14, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Silver-trimmed hood & circlet
    ctx.fillStyle = flashWhite ? '#ffffff' : '#312e81';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(2, 0, 9, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(7, 0, 2.5, 0, TAU);
    ctx.fill();
  } else if (heroId === 'reaper') {
    // Dual Reverse-Grip Glowing Twin Eclipse Daggers!
    [-1, 1].forEach((side) => {
      ctx.save();
      const stab = swingEase > 0.01 && side === swingDir ? swingEase * 10 : 0;
      ctx.translate(8 + stab, side * 12);
      ctx.rotate(side * (0.28 - swingEase * 0.5));
      ctx.fillStyle = isGhost ? color : '#c084fc';
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(14, side * -3);
      ctx.lineTo(19, 0);
      ctx.lineTo(14, side * 3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-2, -0.8, 16, 1.6);
      ctx.restore();
    });

    // Sleek dark assassin torso
    ctx.fillStyle = flashWhite ? '#ffffff' : isGhost ? color : '#1e1035';
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 13, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Pointed Assassin Hood + Glowing Eyes
    ctx.fillStyle = flashWhite ? '#ffffff' : '#0f071f';
    ctx.strokeStyle = '#e879f9';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-2, -9);
    ctx.lineTo(-10, 0);
    ctx.lineTo(-2, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = guaranteedCrit ? '#fde047' : '#e879f9';
    ctx.fillRect(5, -3.5, 3, 2);
    ctx.fillRect(5, 1.5, 3, 2);
  } else if (heroId === 'berserker') {
    // Giant Two-Handed Molten Lava Greataxe!
    ctx.save();
    const axeAng = swingEase > 0.01 ? swingDir * (-1.6 + (1 - swingEase) * 3.2) : 0.45;
    ctx.translate(4, 10);
    ctx.rotate(axeAng);
    // Shaft
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(30, 0);
    ctx.stroke();
    // Double-sided blazing molten axe head
    ctx.fillStyle = isGhost ? color : '#f43f5e';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(16, -2);
    ctx.quadraticCurveTo(26, -15, 34, -10);
    ctx.quadraticCurveTo(30, 0, 34, 10);
    ctx.quadraticCurveTo(26, 15, 16, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Broad Heavy Obsidian Armored Shoulders with Molten Cracks
    ctx.fillStyle = flashWhite ? '#ffffff' : isGhost ? color : '#27121b';
    ctx.strokeStyle = korKaniBonus > 0.15 ? '#fde047' : '#f43f5e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 12.5, 17, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Spiked shoulder guards
    [-1, 1].forEach((side) => {
      ctx.fillStyle = flashWhite ? '#ffffff' : '#3f1522';
      ctx.beginPath();
      ctx.ellipse(-1, side * 13.5, 8.5, 6.5, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    });

    // Horned Berserker Helm
    ctx.fillStyle = flashWhite ? '#ffffff' : '#1f0b12';
    ctx.beginPath();
    ctx.arc(2, 0, 9.5, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // Glowing ember crown cracks
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(2, -7);
    ctx.lineTo(10, -12);
    ctx.moveTo(2, 7);
    ctx.lineTo(10, 12);
    ctx.stroke();
  } else if (heroId === 'archer') {
    // Drawn Starlight Bow + Nocked Energy Arrow!
    const drawPull = swingEase > 0.01 ? 0 : 5;
    ctx.save();
    ctx.translate(12, 0);
    // Curved starlight bow limbs
    ctx.strokeStyle = focusStacks >= 5 ? '#fde047' : '#38bdf8';
    ctx.lineWidth = focusStacks >= 5 ? 3.5 : 2.6;
    ctx.beginPath();
    ctx.arc(-6, 0, 16, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    // Bowstring
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.7)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-2, -15);
    ctx.lineTo(-8 - drawPull, 0);
    ctx.lineTo(-2, 15);
    ctx.stroke();
    // Nocked glowing arrow
    if (swingEase < 0.35) {
      ctx.strokeStyle = focusStacks >= 5 ? '#fde047' : '#ffffff';
      ctx.lineWidth = focusStacks >= 5 ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(-8 - drawPull, 0);
      ctx.lineTo(17, 0);
      ctx.stroke();
      if (focusStacks >= 5) {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(17, 0, 4.5, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();

    // Lithe ranger torso & cloak shoulders
    ctx.fillStyle = flashWhite ? '#ffffff' : isGhost ? color : '#0f2942';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 9.5, 13, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Ranger hood / silver circlet
    ctx.fillStyle = flashWhite ? '#ffffff' : '#1e3a5f';
    ctx.strokeStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.arc(1, 0, 8.5, 0, TAU);
    ctx.fill();
    ctx.stroke();
  } else {
    // Solon (Engineer): Artificer Armor + Floating Shoulder Rune Prism + Energy Gauntlet!
    const recoil = swingEase * 5;
    // Right Energy Gauntlet
    ctx.save();
    ctx.translate(12 - recoil, 10);
    ctx.fillStyle = flashWhite ? '#ffffff' : '#065f46';
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2;
    ctx.fillRect(-4, -5, 14, 10);
    ctx.strokeRect(-4, -5, 14, 10);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(10, 0, 3.8 + swingEase * 2, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Floating Rotating Rune Prism over left shoulder
    ctx.save();
    ctx.translate(-6, -15 + Math.sin(elapsed * 5) * 2.5);
    ctx.rotate(elapsed * 2.6);
    ctx.fillStyle = '#34d399';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(5.5, 0);
    ctx.lineTo(0, 6.5);
    ctx.lineTo(-5.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Bronze-emerald armored artificer torso
    ctx.fillStyle = flashWhite ? '#ffffff' : isGhost ? color : '#132a27';
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 14.5, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Goggled Artificer Helm
    ctx.fillStyle = flashWhite ? '#ffffff' : '#1f2937';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(2, 0, 9, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // Glowing emerald visor lens
    ctx.fillStyle = '#34d399';
    ctx.fillRect(6, -5, 3.5, 10);
  }

  ctx.restore();
}

/**
 * Shared Recognizable Top-Down Enemy Silhouettes (10 distinct archetypes).
 */
export function drawEnemySprite(ctx: CanvasRenderingContext2D, o: EnemySpriteOptions): void {
  const {
    kind,
    x,
    y,
    radius,
    facingAngle,
    animPhase,
    elapsed,
    color,
    coreColor,
    hitFlash,
    slowed = false,
    buffed = false,
    sealStacks = 0,
  } = o;

  const isFlash = hitFlash > 0.01;
  const mainCol = isFlash ? '#ffffff' : slowed ? '#67e8f9' : color;
  const darkCol = isFlash ? '#f8fafc' : '#120d1d';

  ctx.save();
  ctx.translate(x, y);

  // Soft ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.beginPath();
  ctx.ellipse(-2, radius * 0.65, radius * 0.95, radius * 0.48, 0, 0, TAU);
  ctx.fill();

  // Elite ground aura & rotating crown halo
  if (kind === 'elite') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const eliteAura = getRadialGlowSprite(
      'elite_aura',
      [
        [0, 'rgba(251, 191, 36, 0.32)'],
        [1, 'rgba(0,0,0,0)'],
      ],
      96,
      0.14,
    );
    if (eliteAura) {
      const ar = radius * 2.1;
      ctx.drawImage(eliteAura, -ar, -ar, ar * 2, ar * 2);
    }

    ctx.rotate(-elapsed * 1.6);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, radius + 11, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Acolyte ally buff halo
  if (buffed) {
    ctx.save();
    ctx.strokeStyle = 'rgba(216, 180, 254, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 7, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  const pulse = 1 + Math.sin(animPhase) * (kind === 'volatile' ? 0.14 : 0.05);
  ctx.scale(pulse, 2 - pulse);

  if (kind === 'wisp') {
    // Floating Dark Spirit with Flowing Shadow/Flame Tail
    ctx.rotate(facingAngle);
    const wag = Math.sin(elapsed * 14 + animPhase) * 4;
    ctx.fillStyle = isFlash ? '#ffffff' : 'rgba(168, 85, 247, 0.55)';
    ctx.beginPath();
    ctx.moveTo(radius * 0.3, -radius * 0.75);
    ctx.quadraticCurveTo(-radius * 1.1, -radius * 0.4 + wag, -radius * 2.1, wag);
    ctx.quadraticCurveTo(-radius * 1.1, radius * 0.4 + wag, radius * 0.3, radius * 0.75);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = darkCol;
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.9, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isFlash ? '#ffffff' : coreColor;
    ctx.beginPath();
    ctx.arc(radius * 0.2, 0, radius * 0.42, 0, TAU);
    ctx.fill();
  } else if (kind === 'stalker') {
    // Forward-Lunging Shadow Hound / Hunter with Claws & Swept Ears
    ctx.rotate(facingAngle);
    const stride = Math.sin(animPhase * 1.8) * 5;
    // Front lunging claws
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(4, -8);
    ctx.lineTo(radius + 4 + stride, -11);
    ctx.moveTo(4, 8);
    ctx.lineTo(radius + 4 - stride, 11);
    ctx.stroke();

    // Sleek beast body
    ctx.fillStyle = darkCol;
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(radius * 1.25, 0);
    ctx.lineTo(2, -radius * 0.85);
    ctx.lineTo(-radius * 1.25, -radius * 0.45);
    ctx.lineTo(-radius * 0.75, 0);
    ctx.lineTo(-radius * 1.25, radius * 0.45);
    ctx.lineTo(2, radius * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing predatory eyes
    ctx.fillStyle = isFlash ? '#ffffff' : '#fde047';
    ctx.fillRect(radius * 0.45, -4, 4, 2.2);
    ctx.fillRect(radius * 0.45, 1.8, 4, 2.2);
  } else if (kind === 'brute') {
    // Heavy Broad-Shouldered Stone / Obsidian Golem with Massive Fists
    ctx.rotate(facingAngle);
    const fistSwing = Math.sin(animPhase * 0.9) * 5;
    // Heavy stone fists
    ctx.fillStyle = isFlash ? '#ffffff' : '#291d2b';
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 2.6;
    [-1, 1].forEach((side) => {
      ctx.beginPath();
      ctx.arc(radius * 0.6 + side * fistSwing, side * (radius * 0.85), radius * 0.42, 0, TAU);
      ctx.fill();
      ctx.stroke();
    });

    // Massive blocky obsidian torso
    ctx.fillStyle = isFlash ? '#ffffff' : '#1b1224';
    ctx.beginPath();
    ctx.moveTo(radius * 0.8, -radius * 0.72);
    ctx.lineTo(radius * 0.95, 0);
    ctx.lineTo(radius * 0.8, radius * 0.72);
    ctx.lineTo(-radius * 0.75, radius * 0.85);
    ctx.lineTo(-radius * 0.95, 0);
    ctx.lineTo(-radius * 0.75, -radius * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing magma chest rune
    ctx.fillStyle = isFlash ? '#ffffff' : coreColor;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(0, -6);
    ctx.lineTo(-6, 0);
    ctx.lineTo(0, 6);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'caster') {
    // Hovering Hooded Shadow Mage + Orbiting Arcane Orb in Front
    ctx.rotate(facingAngle);
    // Flowing dark cloak body
    ctx.fillStyle = isFlash ? '#ffffff' : '#190f2b';
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(-2, 0, radius * 0.95, radius * 0.88, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Pointed hood
    ctx.fillStyle = darkCol;
    ctx.beginPath();
    ctx.moveTo(radius * 0.85, 0);
    ctx.lineTo(-3, -radius * 0.65);
    ctx.lineTo(-radius * 0.8, 0);
    ctx.lineTo(-3, radius * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hovering Arcane Orb in front of outstretched hands
    const orbBob = Math.sin(elapsed * 8) * 2.5;
    ctx.fillStyle = isFlash ? '#ffffff' : coreColor;
    ctx.beginPath();
    ctx.arc(radius + 6 + orbBob, 0, 5.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(radius + 6 + orbBob, 0, 8.5, elapsed * 3, elapsed * 3 + Math.PI * 1.4);
    ctx.stroke();
  } else if (kind === 'charger') {
    // Heavy Horned Ram-Helmeted Armored Juggernaut!
    ctx.rotate(facingAngle);
    ctx.fillStyle = isFlash ? '#ffffff' : '#260b16';
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.05, radius * 0.92, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Huge forward-curving glowing crimson/gold ram horns!
    ctx.strokeStyle = isFlash ? '#ffffff' : '#fde047';
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    [-1, 1].forEach((side) => {
      ctx.beginPath();
      ctx.moveTo(4, side * 9);
      ctx.quadraticCurveTo(radius * 0.9, side * (radius + 6), radius * 1.45, side * 6);
      ctx.stroke();
    });

    ctx.fillStyle = isFlash ? '#ffffff' : coreColor;
    ctx.beginPath();
    ctx.arc(4, 0, 5, 0, TAU);
    ctx.fill();
  } else if (kind === 'sniper') {
    // Lean Angular Marksman Holding a Long Glowing Light Rifle / Staff!
    ctx.rotate(facingAngle);
    // Long light rifle barrel
    ctx.strokeStyle = isFlash ? '#ffffff' : '#ef4444';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, 5);
    ctx.lineTo(radius * 2.15, 3);
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(radius * 2.15, 3, 3.2, 0, TAU);
    ctx.fill();

    // Sleek angular cloak shoulders
    ctx.fillStyle = isFlash ? '#ffffff' : '#1f0b12';
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(radius * 1.05, 0);
    ctx.lineTo(-2, -radius * 0.9);
    ctx.lineTo(-radius * 1.15, 0);
    ctx.lineTo(-2, radius * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crimson targeting monocle eye
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(5, 0, 3.5, 0, TAU);
    ctx.fill();
  } else if (kind === 'sentinel') {
    // Armored Guardian with Curved Bronze-Cyan Wall Shield in Front (Open & Vulnerable Back!)
    ctx.rotate(facingAngle);
    // Exposed vulnerable dark-slate back so flanking is immediately clear
    ctx.fillStyle = isFlash ? '#ffffff' : '#1e293b';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.88, Math.PI * 0.45, Math.PI * 1.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Heavy front chest armor
    ctx.fillStyle = isFlash ? '#ffffff' : '#0f172a';
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(2, 0, radius * 0.92, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Curved Bronze & Cyan Wall Energy Shield Arc (±68°)
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 7.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, radius + 7, -1.16, 1.16);
    ctx.stroke();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 7, -1.12, 1.12);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 7, -0.95, 0.95);
    ctx.stroke();
    ctx.restore();
  } else if (kind === 'volatile') {
    // Cracked Unstable Obsidian Core Overflowing with Orange-Violet Energy!
    const flicker = Math.sin(elapsed * 22) > 0;
    ctx.fillStyle = isFlash ? '#ffffff' : '#1f0d14';
    ctx.strokeStyle = flicker ? '#fde047' : mainCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? radius * 1.12 : radius * 0.84;
      const a = (i / 10) * TAU + elapsed * 2.2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing magma-violet fissures & unstable heart
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.8;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + elapsed * 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * radius * 0.8, Math.sin(a) * radius * 0.8);
      ctx.stroke();
    }
    ctx.fillStyle = isFlash || flicker ? '#ffffff' : '#f97316';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.45, 0, TAU);
    ctx.fill();
  } else if (kind === 'acolyte') {
    // Mystic Shadow Priest Raising a Glowing Violet Staff!
    ctx.rotate(facingAngle);
    // Flowing triangular vestments
    ctx.fillStyle = isFlash ? '#ffffff' : '#1e0b36';
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(radius * 0.9, 0);
    ctx.lineTo(-radius * 0.85, -radius * 0.92);
    ctx.lineTo(-radius * 0.45, 0);
    ctx.lineTo(-radius * 0.85, radius * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Raised glowing ritual staff
    ctx.strokeStyle = '#e879f9';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(radius + 9, 10);
    ctx.stroke();
    ctx.fillStyle = '#fae8ff';
    ctx.beginPath();
    ctx.arc(radius + 11, 10, 4.5 + Math.sin(elapsed * 10) * 1.2, 0, TAU);
    ctx.fill();
  } else {
    // Elite Champion: Armored Radiant Crowned Silhouette
    ctx.rotate(facingAngle);
    ctx.fillStyle = isFlash ? '#ffffff' : '#26142e';
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? radius * 1.06 : radius * 0.82;
      const a = (i / 8) * TAU;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isFlash ? '#ffffff' : coreColor;
    ctx.beginPath();
    ctx.arc(4, 0, radius * 0.36, 0, TAU);
    ctx.fill();
  }

  ctx.restore();

  // Selene Passive — Ay Mührü pips above marked enemies (1..3 stacks)
  if (sealStacks > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let s = 0; s < sealStacks; s++) {
      const sx = x + (s - (sealStacks - 1) * 0.5) * 11;
      const sy = y - radius - 19;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(sx, sy, 3.8, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * 3 Grand Multi-Layered Boss Art Renderers (Malakor, Azrath, Noctis).
 */
export function drawBossSprite(ctx: CanvasRenderingContext2D, o: BossSpriteOptions): void {
  const {
    bossType,
    x,
    y,
    radius,
    facingAngle,
    elapsed,
    color,
    coreColor,
    phase,
    hitFlash,
    introTimer,
    phaseInvulnTimer,
  } = o;

  const isFlash = hitFlash > 0.01;

  ctx.save();
  ctx.translate(x, y);

  // Boss Emerging Eclipse Summoning Circle during 2.2s Intro!
  if (introTimer > 0) {
    const p = clamp(1 - introTimer / 2.2, 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const introSprite = getRadialGlowSprite(
      `boss_intro_${color}_${coreColor}`,
      [
        [0, `${color}88`],
        [0.55, `${coreColor}33`],
        [1, 'rgba(0,0,0,0)'],
      ],
      128,
      0.08,
    );
    if (introSprite) {
      const ir = radius * 2.8;
      ctx.drawImage(introSprite, -ir, -ir, ir * 2, ir * 2);
    }

    ctx.strokeStyle = color;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius * (2.8 - p * 1.0), 0, TAU);
    ctx.stroke();

    ctx.rotate(elapsed * 2.4);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 2.1, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.globalAlpha = 0.22 + p * 0.78;
    ctx.scale(0.55 + p * 0.45, 0.55 + p * 0.45);
  }

  // Deep shadow + Boss Radiant Aura
  ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
  ctx.beginPath();
  ctx.ellipse(-4, radius * 0.72, radius * 1.15, radius * 0.55, 0, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const auraR = radius * (2.2 + (phase - 1) * 0.35);
  const auraColor = phase >= 2 ? '#f43f5e' : color;
  const auraSprite = getRadialGlowSprite(
    `boss_aura_${auraColor}`,
    [
      [0, `${auraColor}55`],
      [1, 'rgba(0,0,0,0)'],
    ],
    128,
    0.14,
  );
  if (auraSprite) {
    ctx.drawImage(auraSprite, -auraR, -auraR, auraR * 2, auraR * 2);
  }
  ctx.restore();

  if (bossType === 'malakor') {
    // MALAKOR: Floating Eclipse High Priest + Giant Rotating Solar-Eclipse Ring + Rune Arms
    ctx.save();
    ctx.rotate(elapsed * (phase >= 2 ? 1.8 : 0.9));
    const ringCol = phase >= 2 ? '#f43f5e' : '#a855f7';
    ctx.strokeStyle = isFlash ? '#ffffff' : ringCol;
    ctx.lineWidth = phase >= 2 ? 5.5 : 4;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 16, 0, TAU);
    ctx.stroke();
    // 8 Sun-Eclipse Crown Spikes around the ring
    ctx.fillStyle = phase >= 2 ? '#fde047' : '#c084fc';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(radius + 26, 0);
      ctx.lineTo(radius + 14, -6);
      ctx.lineTo(radius + 14, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    ctx.save();
    ctx.rotate(facingAngle);
    // Outstretched rune-etched ritual arms + floating censers
    [-1, 1].forEach((side) => {
      ctx.strokeStyle = isFlash ? '#ffffff' : '#c084fc';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(4, side * 18);
      ctx.quadraticCurveTo(22, side * 34, 34, side * 26);
      ctx.stroke();
      ctx.fillStyle = phase >= 2 ? '#f43f5e' : '#fde047';
      ctx.beginPath();
      ctx.arc(38, side * 26, 7.5, 0, TAU);
      ctx.fill();
    });

    // Tattered dark high-priest mantle
    ctx.fillStyle = isFlash ? '#ffffff' : '#120824';
    ctx.strokeStyle = phase >= 2 ? '#fde047' : color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(radius * 0.82, 0);
    ctx.lineTo(0, -radius * 0.85);
    ctx.lineTo(-radius * 1.15, -radius * 0.5);
    ctx.lineTo(-radius * 0.78, 0);
    ctx.lineTo(-radius * 1.15, radius * 0.5);
    ctx.lineTo(0, radius * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Solar Eclipse Mask & Core Eye
    ctx.fillStyle = isFlash ? '#ffffff' : phase >= 2 ? '#f43f5e' : coreColor;
    ctx.beginPath();
    ctx.arc(10, 0, 14, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#090711';
    ctx.beginPath();
    ctx.arc(13, 0, 8, 0, TAU);
    ctx.fill();
    ctx.restore();
  } else if (bossType === 'azrath') {
    // AZRATH: Horned Desert/Magma Warlord + Flaming Pauldrons + Dual Molten Greatsword/Claws
    ctx.save();
    ctx.rotate(facingAngle);

    // Colossal dual-edged molten blade in right hand
    ctx.save();
    ctx.translate(16, 28);
    ctx.rotate(0.25 + Math.sin(elapsed * 4) * 0.14);
    ctx.fillStyle = isFlash ? '#ffffff' : '#f97316';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-12, -5);
    ctx.lineTo(44, -8);
    ctx.lineTo(58, 0);
    ctx.lineTo(44, 8);
    ctx.lineTo(-12, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Heavy armored obsidian warlord torso
    ctx.fillStyle = isFlash ? '#ffffff' : '#240c0a';
    ctx.strokeStyle = phase >= 2 ? '#fde047' : '#f97316';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 0.9, radius * 1.05, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Blazing spiked shoulder pauldrons
    [-1, 1].forEach((side) => {
      ctx.fillStyle = isFlash ? '#ffffff' : '#451209';
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(-2, side * (radius * 0.8), 18, 13, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    });

    // Phase 2 Molten Lava Fissures glowing across his body!
    if (phase >= 2 && !isFlash) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-18, -16);
      ctx.lineTo(4, 0);
      ctx.lineTo(-18, 16);
      ctx.moveTo(4, 0);
      ctx.lineTo(24, 0);
      ctx.stroke();
    }

    // Colossal Curved Warlord Horns
    ctx.strokeStyle = isFlash ? '#ffffff' : '#fde047';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    [-1, 1].forEach((side) => {
      ctx.beginPath();
      ctx.moveTo(10, side * 14);
      ctx.quadraticCurveTo(32, side * 38, 48, side * 18);
      ctx.stroke();
    });

    // Burning Crown Eyes
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(16, -7, 4.5, 0, TAU);
    ctx.arc(16, 7, 4.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  } else {
    // NOCTIS: Winged Cosmic Eclipse Sovereign + Orbiting Star Shards + Black Hole Core!
    const wingSpan = 1 + (phase - 1) * 0.24;
    const flap = Math.sin(elapsed * 4.2) * 0.16;

    ctx.save();
    ctx.rotate(facingAngle);
    // Sweeping multi-feathered cosmic wings (expand in Phase 2 & 3!)
    [-1, 1].forEach((side) => {
      ctx.save();
      ctx.scale(wingSpan, wingSpan);
      ctx.rotate(side * flap);
      ctx.fillStyle = isFlash ? '#ffffff' : 'rgba(88, 28, 135, 0.78)';
      ctx.strokeStyle = phase >= 3 ? '#fde047' : '#e879f9';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(4, side * 12);
      ctx.quadraticCurveTo(-8, side * 56, -42, side * 64);
      ctx.lineTo(-26, side * 42);
      ctx.lineTo(-46, side * 40);
      ctx.lineTo(-24, side * 24);
      ctx.lineTo(-36, side * 18);
      ctx.lineTo(-8, side * 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });
    ctx.restore();

    // Orbiting Star Shards
    const shardCount = 4 + phase * 2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < shardCount; i++) {
      const a = elapsed * (1.2 + phase * 0.35) + (i / shardCount) * TAU;
      const sx = Math.cos(a) * (radius + 22);
      const sy = Math.sin(a) * (radius + 22);
      ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Dark Black-Hole Singularity Core with Accretion Halo
    ctx.fillStyle = isFlash ? '#ffffff' : '#05020c';
    ctx.strokeStyle = phase >= 3 ? '#fde047' : '#e879f9';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.72, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.92, -elapsed * 2.5, -elapsed * 2.5 + TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Invulnerable Phase Shift Barrier
  if (phaseInvulnTimer > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = 'rgba(253, 224, 71, 0.16)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 18, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * 2.5D Shadowed Ancient Stone Pillar / Obelisk with Vertical Elevation Feel.
 */
export function drawPillar25D(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  style: 'pillar' | 'obelisk',
  accent: string,
  runeColor: string,
  hitFlash: number,
): void {
  const heightOffset = style === 'obelisk' ? 22 : 16;
  const sides = style === 'obelisk' ? 6 : 8;

  ctx.save();
  ctx.translate(x, y);

  // 1. Directional Cast Ground Shadow (towards bottom-right)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
  ctx.beginPath();
  ctx.ellipse(14, 15, radius * 1.15, radius * 0.92, 0.25, 0, TAU);
  ctx.fill();

  // 2. Column Base Pedestal (ground plane)
  ctx.fillStyle = hitFlash > 0.2 ? '#475569' : '#14111f';
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * TAU + Math.PI / sides;
    const px = Math.cos(a) * radius;
    const py = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3. 2.5D Vertical Column Side Shaft (connecting base to elevated top)
  const topScale = style === 'obelisk' ? 0.66 : 0.84;
  ctx.fillStyle = hitFlash > 0.2 ? '#64748b' : '#211c33';
  ctx.beginPath();
  ctx.moveTo(-radius * 0.95, 2);
  ctx.lineTo(-radius * topScale, -heightOffset);
  ctx.lineTo(radius * topScale, -heightOffset);
  ctx.lineTo(radius * 0.95, 2);
  ctx.quadraticCurveTo(0, radius * 1.04, -radius * 0.95, 2);
  ctx.closePath();
  ctx.fill();

  // Vertical carved fluting highlight lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.4;
  [-0.45, 0, 0.45].forEach((frac) => {
    ctx.beginPath();
    ctx.moveTo(radius * frac * topScale, -heightOffset + 4);
    ctx.lineTo(radius * frac * 0.88, radius * 0.68);
    ctx.stroke();
  });

  // 4. Elevated Top Cap Face
  ctx.save();
  ctx.translate(0, -heightOffset);
  ctx.fillStyle = hitFlash > 0.2 ? '#94a3b8' : '#2c2642';
  ctx.strokeStyle = hitFlash > 0.2 ? '#fde047' : accent;
  ctx.lineWidth = hitFlash > 0.2 ? 3 : 1.9;
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * TAU + Math.PI / sides;
    const px = Math.cos(a) * radius * topScale;
    const py = Math.sin(a) * radius * topScale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Engraved Glowing Biome Rune / Fracture on Pillar Top
  ctx.strokeStyle = hitFlash > 0.2 ? '#ffffff' : runeColor;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, radius * topScale * 0.48, 0, TAU);
  ctx.stroke();

  ctx.fillStyle = hitFlash > 0.2 ? '#ffffff' : accent;
  ctx.globalAlpha = hitFlash > 0.2 ? 1 : 0.6;
  ctx.beginPath();
  ctx.arc(0, 0, radius * topScale * 0.2, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

/**
 * Glowing Bronze/Gold Banded Ancient Solar Vase / Urn.
 */
export function drawSolarVase(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  kind: 'vase' | 'urn',
  elapsed: number,
  seed: number,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.beginPath();
  ctx.ellipse(4, 8, radius * 0.88, radius * 0.52, 0, 0, TAU);
  ctx.fill();

  // Ceramic body (cached offscreen sprite so zero per-vase gradient allocations!)
  const vaseSprite = getCachedSprite(`vase_body_${kind}`, 64, 64, (gCtx, w) => {
    const c = w * 0.5;
    const rad = c - 4;
    const bodyGrad = gCtx.createRadialGradient(c - rad * 0.24, c - rad * 0.28, rad * 0.12, c, c, rad);
    bodyGrad.addColorStop(0, kind === 'urn' ? '#d97706' : '#ea580c');
    bodyGrad.addColorStop(0.65, kind === 'urn' ? '#78350f' : '#9a3412');
    bodyGrad.addColorStop(1, '#3b1506');
    gCtx.fillStyle = bodyGrad;
    gCtx.strokeStyle = '#fbbf24';
    gCtx.lineWidth = 3;
    gCtx.beginPath();
    gCtx.arc(c, c, rad * 0.88, 0, TAU);
    gCtx.fill();
    gCtx.stroke();
  });
  if (vaseSprite) {
    const drawR = radius * 0.94;
    ctx.drawImage(vaseSprite, -drawR, -2 - drawR, drawR * 2, drawR * 2);
  }

  // Bronze-gold decorative shoulder band
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -3, radius * 0.56, 0, TAU);
  ctx.stroke();

  // Dark mouth opening + subtle animated gold shimmer glint
  ctx.fillStyle = '#290f05';
  ctx.beginPath();
  ctx.arc(0, -4, radius * 0.28, 0, TAU);
  ctx.fill();

  const glint = 0.45 + Math.sin(elapsed * 4.5 + seed) * 0.35;
  ctx.fillStyle = `rgba(254, 249, 195, ${glint})`;
  ctx.beginPath();
  ctx.arc(-4, -8, 2.8, 0, TAU);
  ctx.fill();

  ctx.restore();
}

/**
 * Mechanical Obelisk Solar Turret with Rotating Glowing Crystal Core.
 */
export function drawTurretObelisk(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  lifeRatio: number,
  color: string,
  evolved: boolean,
  elapsed: number,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.beginPath();
  ctx.ellipse(3, 8, 20, 11, 0, 0, TAU);
  ctx.fill();

  // Remaining lifetime progress ring
  ctx.strokeStyle = `${color}88`;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + lifeRatio * TAU);
  ctx.stroke();

  // Stepped bronze-obsidian hexagonal pedestal
  ctx.fillStyle = '#111827';
  ctx.strokeStyle = evolved ? '#fde047' : color;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const r = 16;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Aiming Twin Prism Emitters
  ctx.save();
  ctx.rotate(angle);
  ctx.fillStyle = '#1f2937';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.fillRect(4, -7, 16, 4.5);
  ctx.strokeRect(4, -7, 16, 4.5);
  ctx.fillRect(4, 2.5, 16, 4.5);
  ctx.strokeRect(4, 2.5, 16, 4.5);
  ctx.restore();

  // Floating Rotating Crystal Core
  ctx.save();
  ctx.rotate(elapsed * 3.2);
  ctx.fillStyle = evolved ? '#fde047' : color;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(6.5, 0);
  ctx.lineTo(0, 8);
  ctx.lineTo(-6.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

/**
 * Hades-Style Tapered Crescent Sword/Axe Slash Arc!
 * Sharp razor-white leading tip with wide glowing energy crescent trail.
 */
export function drawCrescentSlash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  arc: number,
  radius: number,
  color: string,
  ratio: number,
): void {
  const expand = 0.88 + (1 - ratio) * 0.16;
  const outerR = radius * expand;
  const innerR = outerR - (24 + radius * 0.12) * ratio;
  const half = arc * 0.5;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = clamp(ratio * 1.15, 0, 1);

  // Outer tapered crescent energy body
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, -half, half, false);
  ctx.arc(0, 0, Math.max(4, innerR), half, -half, true);
  ctx.closePath();
  ctx.fill();

  // Sharp blazing white leading crescent edge
  const edgeInner = outerR - 8 * ratio;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, outerR + 1.5, -half * 0.88, half * 0.88, false);
  ctx.arc(0, 0, Math.max(4, edgeInner), half * 0.88, -half * 0.88, true);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}
