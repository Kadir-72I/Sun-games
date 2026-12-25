import { COLOR_BY_ID } from './constants.ts';
import type { DeadBody, PublicActorView } from './types';

/**
 * Draws full-body skin outfits over the astronaut's cel-shaded torso (-13.5..13.5, -19..12).
 * Assumes caller has already translated to astronaut origin, applied facing/bounce, and drawn torso.
 */
export function drawSkin(
  ctx: CanvasRenderingContext2D,
  skinId: string | undefined,
  alive: boolean,
  simTime = 0,
): void {
  if (!skinId || skinId === 'none') return;
  ctx.save();

  const torsoBottom = alive ? 12 : 9;

  if (skinId === 'captain') {
    // Navy naval officer jacket with gold epaulettes, double-breasted buttons & belt
    ctx.fillStyle = '#0f2547';
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-13.2, -2, 26.4, torsoBottom + 2, [2, 2, 6, 6]);
    ctx.fill();
    ctx.stroke();

    // Gold collar trim
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-8, -1.5);
    ctx.lineTo(0, 3);
    ctx.lineTo(8, -1.5);
    ctx.stroke();

    // Gold shoulder epaulettes
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(-14.5, -3.5, 6.5, 3.6, 1.5);
    ctx.roundRect(8, -3.5, 6.5, 3.6, 1.5);
    ctx.fill();
    ctx.stroke();

    // Brass buttons + belt
    ctx.fillStyle = '#fde047';
    for (const by of [3.5, 7.2]) {
      ctx.beginPath();
      ctx.arc(-3.5, by, 1.2, 0, Math.PI * 2);
      ctx.arc(3.5, by, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-13, 9.2, 26, 2.6);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-2.6, 8.8, 5.2, 3.4);
  } else if (skinId === 'doctor') {
    // Crisp white lab coat over teal scrubs + hanging stethoscope
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-13.2, -2, 26.4, torsoBottom + 2, [2, 2, 6, 6]);
    ctx.fill();
    ctx.stroke();

    // Inner teal medical scrub V-neck
    ctx.fillStyle = '#0d9488';
    ctx.beginPath();
    ctx.moveTo(-4.5, -2);
    ctx.lineTo(4.5, -2);
    ctx.lineTo(1.5, 8);
    ctx.lineTo(-1.5, 8);
    ctx.closePath();
    ctx.fill();

    // Coat lapels & vertical seam
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(0, torsoBottom);
    ctx.stroke();

    // Stethoscope around neck
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 1, 6.5, 0.15, Math.PI - 0.15);
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(5.5, 6.5, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Red medical cross pocket badge
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-9.5, 3, 4.5, 1.5);
    ctx.fillRect(-8, 1.5, 1.5, 4.5);
  } else if (skinId === 'mechanic') {
    // Denim/orange utility overalls with shoulder straps & tool belt
    ctx.fillStyle = '#1d4ed8';
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-13.2, 1, 26.4, torsoBottom - 1, [2, 2, 6, 6]);
    ctx.fill();
    ctx.stroke();

    // Bib + straps
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(-7.5, -2.5, 15, 7);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(-9, -3.5, 3, 6);
    ctx.fillRect(6, -3.5, 3, 6);

    // Yellow hazard tool belt + wrench
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-13.2, 7.2, 26.4, 3.2);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-10, 7.2, 4.5, 4.5);
    ctx.fillRect(5.5, 7.2, 4.5, 4.5);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-2, 6.6, 4, 4.4);
  } else if (skinId === 'suit') {
    // Sleek black secret-agent tuxedo with crisp white shirt & crimson tie
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = '#030712';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-13.2, -2, 26.4, torsoBottom + 2, [2, 2, 6, 6]);
    ctx.fill();
    ctx.stroke();

    // White shirt triangle
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-5, -2);
    ctx.lineTo(5, -2);
    ctx.lineTo(0, 8.5);
    ctx.closePath();
    ctx.fill();

    // Crimson tie
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(-1.4, -1.5);
    ctx.lineTo(1.4, -1.5);
    ctx.lineTo(2, 6.2);
    ctx.lineTo(0, 9.2);
    ctx.lineTo(-2, 6.2);
    ctx.closePath();
    ctx.fill();

    // Lapel highlights
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-6, -1.5);
    ctx.lineTo(-2.5, 5.5);
    ctx.moveTo(6, -1.5);
    ctx.lineTo(2.5, 5.5);
    ctx.stroke();
  } else if (skinId === 'astro') {
    // NASA-style heavy white-and-orange EVA space armor + chest telemetry box
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-13.4, -2.5, 26.8, torsoBottom + 2.5, [3, 3, 6, 6]);
    ctx.fill();
    ctx.stroke();

    // High-vis orange shoulder & waist bands
    ctx.fillStyle = '#f97316';
    ctx.fillRect(-13, -2, 26, 3.2);
    ctx.fillRect(-13, 8.2, 26, 2.8);

    // Chest life-support telemetry module
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-6.5, 1.8, 13, 6.2, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-4.5, 3.2, 4, 2.8);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(3.5, 4.6, 1.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (skinId === 'cyber') {
    // Dark obsidian cybernetic exosuit with pulsing cyan/magenta neon conduits
    const pulse = 0.65 + 0.35 * Math.sin(simTime * 6);
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-13.4, -2.5, 26.8, torsoBottom + 2.5, [3, 3, 6, 6]);
    ctx.fill();
    ctx.stroke();

    // Armor plates
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-10.5, 0, 21, 7.5, 2.5);
    ctx.fill();

    // Glowing cyan energy circuit lines
    ctx.strokeStyle = `rgba(34, 211, 238, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-11, -0.5);
    ctx.lineTo(-4, 3.8);
    ctx.lineTo(4, 3.8);
    ctx.lineTo(11, -0.5);
    ctx.moveTo(-8, 9);
    ctx.lineTo(8, 9);
    ctx.stroke();

    // Glowing core reactor diamond
    ctx.fillStyle = '#e879f9';
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.lineTo(3, 4);
    ctx.lineTo(0, 7);
    ctx.lineTo(-3, 4);
    ctx.closePath();
    ctx.fill();
  } else if (skinId === 'royal') {
    // Royal crimson velvet robe with ermine gold collar & flowing back cape
    const sway = Math.sin(simTime * 5) * 1.6;
    // Flowing cape tucked behind
    ctx.fillStyle = '#7f1d1d';
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-12, -2);
    ctx.lineTo(-18 + sway * 0.4, torsoBottom + 2);
    ctx.lineTo(-9, torsoBottom + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Royal crimson tunic
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.roundRect(-13.2, -2, 26.4, torsoBottom + 2, [2, 2, 6, 6]);
    ctx.fill();
    ctx.stroke();

    // White fur trim + gold royal sash & jewel clasp
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-12.5, -2.5, 25, 3.2);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-2.5, 0.5, 5, torsoBottom - 0.5);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 2.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/** Applies matching lower-half outfit coloring to a fallen dead body */
export function drawDeadBodySkin(
  ctx: CanvasRenderingContext2D,
  skinId: string | undefined,
): void {
  if (!skinId || skinId === 'none') return;
  const palette: Record<string, { main: string; trim: string }> = {
    captain: { main: '#0f2547', trim: '#fbbf24' },
    doctor: { main: '#f8fafc', trim: '#0d9488' },
    mechanic: { main: '#1d4ed8', trim: '#facc15' },
    suit: { main: '#111827', trim: '#dc2626' },
    astro: { main: '#e2e8f0', trim: '#f97316' },
    cyber: { main: '#0f172a', trim: '#22d3ee' },
    royal: { main: '#991b1b', trim: '#fbbf24' },
  };
  const pal = palette[skinId];
  if (!pal) return;
  ctx.save();
  ctx.fillStyle = pal.main;
  ctx.beginPath();
  ctx.roundRect(-13.5, 2, 22, 11, 4);
  ctx.fill();
  ctx.fillStyle = pal.trim;
  ctx.fillRect(-13.5, 3.5, 22, 2.4);
  ctx.restore();
}

/**
 * Draws one of the 6 charming following pets.
 * Supports lively walk/hover animations AND the iconic sad seated pose beside a murdered owner!
 */
export function drawPet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: {
    petId: string | undefined;
    ownerColorId: string;
    facing: 1 | -1;
    moving: boolean;
    sad?: boolean;
    simTime: number;
    walkPhase?: number;
    scale?: number;
  },
): void {
  const { petId, ownerColorId, facing, moving, sad = false, simTime, walkPhase = 0, scale = 1 } = opts;
  if (!petId || petId === 'none') return;

  const ownerCol = COLOR_BY_ID[ownerColorId] ?? COLOR_BY_ID.cyan;
  ctx.save();
  ctx.translate(x, y);
  if (scale !== 1) ctx.scale(scale, scale);

  // Soft ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(0, 10, 10.5, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  const bounce = sad
    ? Math.sin(simTime * 1.8) * 0.4 + 2
    : moving
      ? -Math.abs(Math.sin(walkPhase * 1.3)) * 3.2
      : Math.sin(simTime * 3.4) * 0.9;

  ctx.save();
  ctx.translate(0, bounce);
  ctx.scale(facing, 1);

  if (petId === 'mini_crew') {
    // Mini astronaut matching owner's suit color!
    const tilt = sad ? 0.18 : 0;
    ctx.rotate(tilt);
    ctx.fillStyle = ownerCol.shade;
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-10.5, -5, 4.8, 10, 2.5);
    ctx.fill();
    ctx.stroke();

    if (!sad) {
      const leg = moving ? Math.sin(walkPhase * 1.5) * 3 : 0;
      ctx.fillStyle = ownerCol.shade;
      ctx.fillRect(-5 - leg * 0.3, 4.5, 4, 5.2);
      ctx.fillStyle = ownerCol.body;
      ctx.fillRect(1 + leg * 0.3, 4.5, 4, 5.2);
    }

    ctx.fillStyle = ownerCol.body;
    ctx.beginPath();
    ctx.roundRect(-7, -10, 14, 16, [7, 7, 3.5, 3.5]);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = ownerCol.visor;
    ctx.beginPath();
    ctx.roundRect(-0.5, -7.2, 9, 5.5, 2.8);
    ctx.fill();
    ctx.stroke();

    if (sad) {
      // Tiny teardrop shine on visor
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(5, -2.5, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (petId === 'astro_dog') {
    // Happy space pup with glass bubble helmet & wagging tail (drooping when sad)
    const tailWag = sad ? -0.4 : Math.sin(simTime * 14) * 0.55;
    // Tail
    ctx.save();
    ctx.translate(-9.5, 1);
    ctx.rotate(-0.5 + tailWag);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-5.5, -5);
    ctx.stroke();
    ctx.restore();

    // Paws
    const paw = moving && !sad ? Math.sin(walkPhase * 1.7) * 2.5 : 0;
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.roundRect(-7 - paw * 0.4, 4, 4, 5, 2);
    ctx.roundRect(3 + paw * 0.4, 4, 4, 5, 2);
    ctx.fill();
    ctx.stroke();

    // Dog body (tiny white space vest)
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.roundRect(-9.5, -3, 18, 9.5, 4.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-4, -2.5, 7, 8);

    // Head + ears
    ctx.save();
    ctx.translate(6.5, sad ? -1.5 : -4.5);
    ctx.rotate(sad ? 0.3 : 0);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Ear
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.ellipse(-4, sad ? 2 : -2, 2.4, 4, sad ? 0.3 : -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Eye & nose
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(2.5, -1, 1.2, 0, Math.PI * 2);
    ctx.arc(5.5, 1, 1.3, 0, Math.PI * 2);
    ctx.fill();
    // Glass bubble helmet
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.fillStyle = 'rgba(125, 211, 252, 0.16)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0.5, 0, 8.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (petId === 'hover_drone') {
    // Sleek floating security drone with single glowing cyan lens (amber blink when sad)
    const hoverY = sad ? 1 : -5 + Math.sin(simTime * 5.2) * 2.8;
    ctx.translate(0, hoverY);

    // Thrust ring below
    if (!sad) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 9.5, 5.5, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Antenna
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-2, -7);
    ctx.lineTo(-4, -12.5);
    ctx.stroke();
    ctx.fillStyle = sad ? '#f59e0b' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(-4, -13, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Metallic sphere chassis
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(-2, -2.5, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Glowing eye lens
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.arc(3.5, sad ? 1.5 : 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = sad ? '#f59e0b' : '#22d3ee';
    ctx.beginPath();
    ctx.arc(4.2, sad ? 1.5 : 0, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(5, sad ? 0.8 : -0.8, 0.9, 0, Math.PI * 2);
    ctx.fill();
  } else if (petId === 'space_cat') {
    // Helmeted cosmic cat with swaying tail & pointed ears
    const tailSway = sad ? 0 : Math.sin(simTime * 6) * 2.5;
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-8, 3);
    ctx.quadraticCurveTo(-14, -4 + tailSway, -10, -9 + tailSway);
    ctx.stroke();

    // Body
    ctx.fillStyle = '#a855f7';
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-8.5, -2, 16, 9, 4.5);
    ctx.fill();
    ctx.stroke();

    // Head + triangular ears
    ctx.save();
    ctx.translate(5.5, sad ? -1.5 : -4.5);
    ctx.rotate(sad ? 0.28 : 0);
    ctx.fillStyle = '#c084fc';
    ctx.beginPath();
    ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (const ex of [-3.5, 2.5]) {
      ctx.beginPath();
      ctx.moveTo(ex - 2, -4);
      ctx.lineTo(ex, -9.5);
      ctx.lineTo(ex + 2.5, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Bright green cat eyes
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.arc(1.2, -0.5, 1.3, 0, Math.PI * 2);
    ctx.arc(4.2, -0.5, 1.3, 0, Math.PI * 2);
    ctx.fill();
    // Glass bubble dome
    ctx.strokeStyle = 'rgba(233, 213, 255, 0.85)';
    ctx.fillStyle = 'rgba(192, 132, 252, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0.5, -1, 8.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (petId === 'slime') {
    // Bouncy translucent alien green-violet slime blob
    const sx = sad ? 1.18 : 1 + Math.sin(simTime * 7) * 0.08;
    const sy = sad ? 0.78 : 1 - Math.sin(simTime * 7) * 0.08;
    ctx.scale(sx, sy);

    ctx.fillStyle = 'rgba(74, 222, 128, 0.84)';
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, 7);
    ctx.quadraticCurveTo(-11, -9, 0, -10);
    ctx.quadraticCurveTo(11, -9, 10, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner purple core nucleus
    ctx.fillStyle = 'rgba(168, 85, 247, 0.55)';
    ctx.beginPath();
    ctx.arc(-1, 1, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Cute shiny eyes
    ctx.fillStyle = '#052e16';
    ctx.beginPath();
    ctx.arc(1.5, -2.5, 1.6, 0, Math.PI * 2);
    ctx.arc(6, -2.5, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.ellipse(-4, -5.5, 2.5, 1.3, -0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (petId === 'robo_bot') {
    // Cute wheeled repair robot (Wall-E / astro-mech vibe)
    // Treads/wheels
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-8.5, 3, 17, 5.5, 2.8);
    ctx.fill();
    ctx.stroke();

    // Yellow-teal boxy chassis
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.roundRect(-7.5, -6, 15, 10, 3);
    ctx.fill();
    ctx.stroke();

    // Digital face screen
    ctx.save();
    ctx.translate(1.5, sad ? -1 : -3);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-5.5, -3.5, 11.5, 6.2, 2);
    ctx.fill();
    ctx.fillStyle = sad ? '#f87171' : '#34d399';
    if (sad) {
      // Sad downward eyes
      ctx.fillRect(-3.5, -0.5, 3, 1.6);
      ctx.fillRect(1.5, -0.5, 3, 1.6);
    } else {
      ctx.beginPath();
      ctx.arc(-2, -0.5, 1.6, 0, Math.PI * 2);
      ctx.arc(3, -0.5, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Tiny antenna spark
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(0, -10.5);
    ctx.stroke();
    ctx.fillStyle = sad ? '#ef4444' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, -11, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  ctx.restore();
}

export interface TrackedPetVisual {
  ownerId: string;
  petId: string;
  ownerColorId: string;
  x: number;
  y: number;
  facing: 1 | -1;
  moving: boolean;
  sad: boolean;
  walkPhase: number;
}

/**
 * Pure client-side smooth trailing tracker for player pets.
 * Zero extra network bandwidth: smoothly trails living owners ~34px behind,
 * hides pets when owners are ghosts or inside vents, and seats pets sadly beside their owner's DeadBody!
 */
export class PetFollowerTracker {
  private states = new Map<
    string,
    { x: number; y: number; facing: 1 | -1; walkPhase: number; moving: boolean }
  >();

  reset(): void {
    this.states.clear();
  }

  updateAndCollect(
    actors: PublicActorView[],
    bodies: DeadBody[],
    dt: number,
  ): TrackedPetVisual[] {
    const visuals: TrackedPetVisual[] = [];
    const aliveIds = new Set<string>();

    // 1. Living visible actors with pets (hidden inside vents so pets never betray vent users!)
    for (const a of actors) {
      const petId = a.displayPetId || a.petId;
      if (!petId || petId === 'none') continue;
      if (!a.alive || a.inVentId) continue;

      aliveIds.add(a.id);
      const targetX = a.x - a.facing * 32;
      const targetY = a.y + 8;

      let st = this.states.get(a.id);
      if (!st || Math.hypot(targetX - st.x, targetY - st.y) > 220) {
        st = { x: targetX, y: targetY, facing: a.facing, walkPhase: 0, moving: false };
        this.states.set(a.id, st);
      } else {
        const dx = targetX - st.x;
        const dy = targetY - st.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 6) {
          const step = Math.min(dist, Math.max(120, dist * 5.2) * dt);
          st.x += (dx / dist) * step;
          st.y += (dy / dist) * step;
          if (Math.abs(dx) > 1.5) st.facing = dx > 0 ? 1 : -1;
          st.walkPhase += dt * 11;
          st.moving = true;
        } else {
          st.facing = a.facing;
          st.moving = false;
        }
      }

      visuals.push({
        ownerId: a.id,
        petId,
        ownerColorId: a.displayColorId,
        x: st.x,
        y: st.y,
        facing: st.facing,
        moving: st.moving,
        sad: false,
        walkPhase: st.walkPhase,
      });
    }

    // 2. Iconic Among Us detail: murdered players' pets sit sadly beside their DeadBody until next meeting!
    for (const body of bodies) {
      const petId = body.petId;
      if (!petId || petId === 'none') continue;
      visuals.push({
        ownerId: body.victimId,
        petId,
        ownerColorId: body.colorId,
        x: body.x - 24,
        y: body.y + 7,
        facing: 1,
        moving: false,
        sad: true,
        walkPhase: 0,
      });
    }

    // Prune stale states for dead/removed owners
    for (const key of this.states.keys()) {
      if (!aliveIds.has(key)) this.states.delete(key);
    }

    return visuals;
  }
}
