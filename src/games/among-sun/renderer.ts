import { COLOR_BY_ID } from './constants.ts';
import {
  ADMIN_CONSOLE,
  CAFETERIA_TABLE,
  CORRIDORS,
  MAP_HEIGHT,
  MAP_WIDTH,
  ROOMS,
  SABOTAGE_PANELS,
  SECURITY_CAMERAS,
  SECURITY_CONSOLE,
  SHADOW_WALLS,
  TASK_STATIONS,
  VENT_BY_ID,
  VENTS,
} from './map.ts';
import type { DeadBody, PublicAmongView, WorldVisualEffect } from './types';
import { computeVisibilityPolygon, hasLineOfSight } from './visibility.ts';

// Deterministic deep-space multi-depth starfield
const STARS = Array.from({ length: 190 }, (_, i) => ({
  x: (i * 7919) % MAP_WIDTH,
  y: (i * 4253) % MAP_HEIGHT,
  r: 0.8 + ((i * 37) % 10) * 0.17,
  twinkle: (i * 1.3) % (Math.PI * 2),
  tint: i % 9 === 0 ? '#93c5fd' : i % 13 === 0 ? '#fde68a' : '#e2e8f0',
}));

export function drawHat(
  ctx: CanvasRenderingContext2D,
  hatId: string,
  yTop: number,
  bodyColor = '#dc2626',
  simTime = 0,
): void {
  if (!hatId || hatId === 'none') return;
  ctx.save();
  if (hatId === 'captain') {
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, yTop - 3, 15.5, 6.5, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(14.5, yTop + 2);
    ctx.lineTo(-14.5, yTop + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-14, yTop - 1, 28, 4.5);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(0, yTop - 5.5, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-9, yTop, 18, 1.4);
  } else if (hatId === 'crown') {
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12.5, yTop + 2);
    ctx.lineTo(-13.5, yTop - 11);
    ctx.lineTo(-5.5, yTop - 4.5);
    ctx.lineTo(0, yTop - 14.5);
    ctx.lineTo(5.5, yTop - 4.5);
    ctx.lineTo(13.5, yTop - 11);
    ctx.lineTo(12.5, yTop + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Ruby & emerald jewels
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, yTop - 2.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(-6.5, yTop - 2, 1.6, 0, Math.PI * 2);
    ctx.arc(6.5, yTop - 2, 1.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatId === 'sprout') {
    const sway = Math.sin(simTime * 4) * 1.4;
    ctx.strokeStyle = '#15803d';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, yTop + 2);
    ctx.quadraticCurveTo(1.5 + sway * 0.5, yTop - 9, sway, yTop - 12.5);
    ctx.stroke();
    ctx.fillStyle = '#4ade80';
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(-6 + sway, yTop - 11.5, 6.2, 3.3, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(6 + sway, yTop - 11.5, 6.2, 3.3, 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (hatId === 'headphones') {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(0, yTop + 8, 16.5, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.fillStyle = '#0284c7';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-19, yTop + 5, 6, 12, 3);
    ctx.roundRect(13, yTop + 5, 6, 12, 3);
    ctx.fill();
    ctx.stroke();
  } else if (hatId === 'visor_gold') {
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-13.5, yTop - 6.5, 27, 7.5, 3.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(-10, yTop - 4.5, 16, 2);
  } else if (hatId === 'wizard') {
    ctx.fillStyle = '#4338ca';
    ctx.strokeStyle = '#1e1b4b';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.ellipse(0, yTop + 1.5, 17.5, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-11.5, yTop);
    ctx.quadraticCurveTo(0, yTop - 12, 3.5, yTop - 22);
    ctx.lineTo(11.5, yTop);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(1.5, yTop - 8, 2.4, 0, Math.PI * 2);
    ctx.arc(-4, yTop - 4, 1.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatId === 'cat') {
    ctx.fillStyle = '#f472b6';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * 12.5, yTop + 2);
      ctx.lineTo(sx * 10.5, yTop - 11.5);
      ctx.lineTo(sx * 2.5, yTop - 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fbcfe8';
      ctx.beginPath();
      ctx.moveTo(sx * 10.2, yTop + 0.5);
      ctx.lineTo(sx * 9.5, yTop - 7);
      ctx.lineTo(sx * 4.5, yTop - 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f472b6';
    }
  } else if (hatId === 'police') {
    ctx.fillStyle = '#1e3a8a';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(-14, yTop + 1);
    ctx.lineTo(-16, yTop - 8);
    ctx.quadraticCurveTo(0, yTop - 12, 16, yTop - 8);
    ctx.lineTo(14, yTop + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-15, yTop - 1, 30, 4);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(0, yTop - 9.5);
    ctx.lineTo(3.2, yTop - 5.5);
    ctx.lineTo(0, yTop - 2.5);
    ctx.lineTo(-3.2, yTop - 5.5);
    ctx.closePath();
    ctx.fill();
  } else if (hatId === 'astronaut_helmet') {
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.fillStyle = 'rgba(125, 211, 252, 0.16)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, yTop + 10, 18.5, Math.PI * 0.96, Math.PI * 2.04);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(-5, yTop + 6, 12, Math.PI * 1.15, Math.PI * 1.48);
    ctx.stroke();
  } else if (hatId === 'ninja') {
    const flutter = Math.sin(simTime * 8) * 2.5;
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-14, yTop - 2, 28, 5.5, 2.5);
    ctx.fill();
    ctx.stroke();
    // Metallic forehead plate
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-5, yTop - 1.5, 10, 4.5);
    // Trailing headband ribbons
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(-13, yTop);
    ctx.lineTo(-24, yTop - 4 + flutter);
    ctx.lineTo(-22, yTop + 1 + flutter);
    ctx.lineTo(-13, yTop + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (hatId === 'mini_crew') {
    // Adorable mini crewmate perched right on top of the head!
    const bob = Math.abs(Math.sin(simTime * 5)) * -1.8;
    ctx.save();
    ctx.translate(0, yTop - 5 + bob);
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.roundRect(-6.5, -8, 13, 14, [6, 6, 3, 3]);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.roundRect(-0.5, -5.5, 8, 4.8, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

export function drawAstronaut(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: {
    colorId: string;
    hatId: string;
    name: string;
    facing: 1 | -1;
    walkPhase: number;
    moving: boolean;
    alive: boolean;
    medbayScanning?: boolean;
    workingTask?: boolean;
    nameColor?: string;
    simTime: number;
    hideName?: boolean;
    ventAnimProgress?: number; // 0..1
    ventAnimDir?: 'in' | 'out';
  },
): void {
  const col = COLOR_BY_ID[opts.colorId] ?? COLOR_BY_ID.red;
  ctx.save();
  ctx.translate(x, y);

  // Vent hop/shrink-in or pop-out animation
  if (opts.ventAnimProgress !== undefined && opts.ventAnimProgress >= 0 && opts.ventAnimProgress < 1) {
    const p = opts.ventAnimProgress;
    const ease = opts.ventAnimDir === 'in' ? 1 - p * p : 1 - (1 - p) * (1 - p);
    const sc = opts.ventAnimDir === 'in' ? Math.max(0.05, ease) : Math.max(0.15, ease);
    const hopY = -Math.sin(p * Math.PI) * 18;
    ctx.translate(0, hopY);
    ctx.scale(sc, sc);
    ctx.globalAlpha = opts.ventAnimDir === 'in' ? Math.max(0, 1 - p * 1.1) : Math.min(1, p * 1.4);
  }

  if (!opts.alive) {
    ctx.globalAlpha = 0.58;
    ctx.translate(0, Math.sin(opts.simTime * 3.8) * 4.2);
    // Subtle floating ghost aura particles
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const a = opts.simTime * 2.2 + i * ((Math.PI * 2) / 3);
      ctx.fillStyle = col.visor;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 18, -2 + Math.sin(a * 1.5) * 10, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const walkCycle = opts.moving && opts.alive ? opts.walkPhase : 0;
  const bounceY = opts.moving && opts.alive ? -Math.abs(Math.sin(walkCycle)) * 3.4 : Math.sin(opts.simTime * 2.4) * 0.6;
  const squashX = opts.moving && opts.alive ? 1 + Math.cos(walkCycle * 2) * 0.035 : 1;
  const stretchY = opts.moving && opts.alive ? 1 - Math.cos(walkCycle * 2) * 0.035 : 1;

  // Running dust puffs behind heels
  if (opts.moving && opts.alive) {
    const puffT = (opts.simTime * 5) % 1;
    ctx.save();
    ctx.fillStyle = `rgba(203, 213, 225, ${(0.34 * (1 - puffT)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(-opts.facing * (12 + puffT * 14), 16 - puffT * 4, 3 + puffT * 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Soft layered ground shadow
  if (opts.alive) {
    const shScale = 1 - Math.abs(bounceY) * 0.025;
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath();
    ctx.ellipse(0, 18, 17 * shScale, 6.2 * shScale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(0, bounceY);
  ctx.scale(opts.facing * squashX, stretchY);

  const legSwing = opts.moving && opts.alive ? Math.sin(walkCycle) * 5.2 : 0;
  const legLiftA = opts.moving && opts.alive ? Math.max(0, Math.cos(walkCycle)) * 2.6 : 0;
  const legLiftB = opts.moving && opts.alive ? Math.max(0, -Math.cos(walkCycle)) * 2.6 : 0;

  // Detailed Oxygen Backpack (two-tone shaded + metallic vent bar)
  ctx.fillStyle = col.shade;
  ctx.strokeStyle = '#070a10';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(-21, -10, 10, 21, [4, 2, 2, 5]);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = col.body;
  ctx.beginPath();
  ctx.roundRect(-19.5, -8.5, 6.5, 8.5, 2.5);
  ctx.fill();

  if (opts.alive) {
    // Back leg
    ctx.fillStyle = col.shade;
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-10.5 - legSwing * 0.35, 8 - legLiftA, 8.5, 11, [2, 2, 4, 4]);
    ctx.fill();
    ctx.stroke();

    // Front leg
    ctx.fillStyle = col.body;
    ctx.beginPath();
    ctx.roundRect(2 + legSwing * 0.35, 8 - legLiftB, 8.5, 11, [2, 2, 4, 4]);
    ctx.fill();
    ctx.stroke();
  }

  // Cel-Shaded Bean Spacesuit Torso (base shade + bright upper suit body!)
  ctx.fillStyle = col.shade;
  ctx.strokeStyle = '#070a10';
  ctx.lineWidth = 2.7;
  ctx.beginPath();
  if (opts.alive) {
    ctx.roundRect(-13.5, -19, 27, 31, [14, 14, 7, 7]);
  } else {
    const wave = Math.sin(opts.simTime * 6) * 2;
    ctx.moveTo(-13.5, -5);
    ctx.arc(0, -5, 13.5, Math.PI, 0);
    ctx.lineTo(13.5, 12);
    ctx.quadraticCurveTo(7, 7 + wave, 0, 13);
    ctx.quadraticCurveTo(-7, 7 - wave, -13.5, 12);
    ctx.closePath();
  }
  ctx.fill();

  // Clip inner upper lit cel-shading highlight to torso
  ctx.save();
  ctx.clip();
  ctx.fillStyle = col.body;
  ctx.beginPath();
  ctx.ellipse(2, -7.5, 15, 17, -0.15, 0, Math.PI * 2);
  ctx.fill();
  // Soft top-left rim sheen
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.ellipse(-3.5, -13.5, 8, 4.2, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp outer contour pass over torso
  ctx.strokeStyle = '#070a10';
  ctx.lineWidth = 2.7;
  ctx.beginPath();
  if (opts.alive) {
    ctx.roundRect(-13.5, -19, 27, 31, [14, 14, 7, 7]);
  } else {
    const wave = Math.sin(opts.simTime * 6) * 2;
    ctx.moveTo(-13.5, -5);
    ctx.arc(0, -5, 13.5, Math.PI, 0);
    ctx.lineTo(13.5, 12);
    ctx.quadraticCurveTo(7, 7 + wave, 0, 13);
    ctx.quadraticCurveTo(-7, 7 - wave, -13.5, 12);
    ctx.closePath();
  }
  ctx.stroke();

  // Multi-Layered Curved Glass Visor (deep glass + bright cyan inner lens + specular crescent!)
  ctx.fillStyle = '#475569';
  ctx.strokeStyle = '#070a10';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-1.5, -14, 17.5, 11.2, 5.5);
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = col.visor;
  ctx.beginPath();
  ctx.ellipse(8.5, -10.5, 11.5, 6.2, -0.06, 0, Math.PI * 2);
  ctx.fill();
  // Bright white glass specular highlight
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.beginPath();
  ctx.ellipse(9.5, -11.4, 4.8, 1.9, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#070a10';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-1.5, -14, 17.5, 11.2, 5.5);
  ctx.stroke();

  // Hat cosmetic
  drawHat(ctx, opts.hatId, -18, col.body, opts.simTime);
  ctx.restore();

  // Subtle Holographic Task Work Sparks when actively working on a task station!
  if (opts.workingTask && opts.alive && !opts.medbayScanning) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const a = opts.simTime * 5 + i * ((Math.PI * 2) / 3);
      const sx = Math.cos(a) * 19;
      const sy = -4 + Math.sin(a * 1.4) * 9;
      ctx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#fde047';
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Visual MedBay holographic multi-ring scanner beam!
  if (opts.medbayScanning && opts.alive) {
    const scanY = -22 + ((opts.simTime * 42) % 42);
    ctx.save();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, scanY, 23, 7.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
    ctx.fillRect(-20, -22, 40, 42);
    ctx.restore();
  }

  // Crisp pill Nameplate
  if (!opts.hideName && opts.name) {
    ctx.globalAlpha = opts.alive ? 1 : 0.72;
    ctx.font = '800 12px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    const label = opts.name;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(3, 7, 14, 0.78)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-tw / 2 - 7, -45, tw + 14, 18, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = opts.nameColor || '#f8fafc';
    ctx.fillText(label, 0, -32);
  }

  ctx.restore();
}

/** Crisp miniature astronaut portrait renderer for Meeting Cards, Squad Reveal, and HUD pips */
export function drawAstronautPortrait(
  ctx: CanvasRenderingContext2D,
  size: number,
  colorId: string,
  hatId: string,
  alive: boolean,
  simTime = 0,
): void {
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size * 0.64);
  const scale = size / 56;
  ctx.scale(scale, scale);
  drawAstronaut(ctx, 0, 0, {
    colorId,
    hatId,
    name: '',
    facing: 1,
    walkPhase: 0,
    moving: false,
    alive,
    simTime,
    hideName: true,
  });
  ctx.restore();
}

function drawDeadBody(ctx: CanvasRenderingContext2D, body: DeadBody): void {
  const col = COLOR_BY_ID[body.colorId] ?? COLOR_BY_ID.red;
  ctx.save();
  ctx.translate(body.x, body.y);

  // Layered crimson pool
  ctx.fillStyle = 'rgba(153, 27, 27, 0.78)';
  ctx.beginPath();
  ctx.ellipse(2, 10, 24, 9.5, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(220, 38, 38, 0.55)';
  ctx.beginPath();
  ctx.ellipse(-6, 8, 12, 5, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Lower half of spacesuit lying down (cel shaded)
  ctx.fillStyle = col.shade;
  ctx.strokeStyle = '#070a10';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-15, -2, 25, 16, 6);
  ctx.fill();
  ctx.fillStyle = col.body;
  ctx.beginPath();
  ctx.roundRect(-13, -1, 20, 9, 4);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(-15, -2, 25, 16, 6);
  ctx.stroke();

  // Classic protruding white cartoon bone
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#070a10';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(4, -11, 7.5, 14, 3);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(5, -12, 4.2, 0, Math.PI * 2);
  ctx.arc(10.5, -12, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawWorldEffects(
  ctx: CanvasRenderingContext2D,
  effects: WorldVisualEffect[],
  simTime: number,
  canSeePoint: (x: number, y: number) => boolean,
): void {
  for (const fx of effects) {
    const isLong =
      fx.kind === 'weapons_laser' || fx.kind === 'shields_glow' || fx.kind === 'trash_eject';
    const maxAge = isLong ? 2.2 : 1.35;
    const age = simTime - fx.at;
    if (age < 0 || age > maxAge) continue;
    if (fx.kind !== 'weapons_laser' && fx.kind !== 'trash_eject' && !canSeePoint(fx.x, fx.y)) {
      continue;
    }
    const t = Math.min(1, age / (isLong ? 1.85 : 0.85));
    const col = COLOR_BY_ID[fx.colorId] ?? COLOR_BY_ID.red;

    ctx.save();
    ctx.translate(fx.x, fx.y);

    if (fx.kind === 'kill_slash') {
      // Dramatic diagonal crimson slash + radial impact sparks
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 6 * (1 - t * 0.6);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-28 - t * 14, -22 - t * 10);
      ctx.lineTo(28 + t * 14, 22 + t * 10);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5 * (1 - t);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.3;
        const r = 12 + t * 44;
        ctx.fillStyle = i % 2 === 0 ? '#ef4444' : '#fca5a5';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 3.5 * (1 - t * 0.7), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'vent_poof') {
      ctx.globalAlpha = Math.max(0, 0.85 * (1 - t));
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.ellipse(0, 0, 18 + t * 34, 11 + t * 20, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.fillStyle = 'rgba(203, 213, 225, 0.65)';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (10 + t * 24), Math.sin(a) * (7 + t * 16), 4.5 * (1 - t * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'shapeshift_egg') {
      ctx.globalAlpha = Math.max(0, 0.9 * (1 - t));
      ctx.fillStyle = 'rgba(217, 70, 239, 0.32)';
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, -2, 22 + t * 26, 26 + t * 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + t * 2;
        ctx.fillStyle = col.body;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (14 + t * 28), Math.sin(a) * (14 + t * 28), 4 * (1 - t * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'task_spark') {
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 14 + t * 28, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.5;
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (12 + t * 32), Math.sin(a) * (12 + t * 32), 3 * (1 - t * 0.7), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'weapons_laser') {
      // Visual Task: Weapons exterior hull twin green laser cannon blasts into space!
      const beamAlpha = Math.max(0, 1 - Math.pow(t, 1.4));
      ctx.globalAlpha = beamAlpha;
      const len = 180 + t * 140;
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 7 * (1 - t * 0.5);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(len, -55 - t * 20);
      ctx.moveTo(0, 14);
      ctx.lineTo(len, 18 + t * 12);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2 * (1 - t * 0.5);
      ctx.stroke();
      // Muzzle flash
      ctx.fillStyle = 'rgba(134, 239, 172, 0.85)';
      ctx.beginPath();
      ctx.arc(0, -14, 14 * (1 - t * 0.6), 0, Math.PI * 2);
      ctx.arc(0, 14, 14 * (1 - t * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'shields_glow') {
      // Visual Task: Golden-cyan shield diamond panels lighting up around the ship exterior
      const pulse = Math.sin(t * Math.PI);
      ctx.globalAlpha = Math.max(0, pulse * 0.95);
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const dx = Math.cos(ang) * 44;
        const dy = Math.sin(ang) * 44;
        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate(ang);
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, -12);
        ctx.lineTo(14, 0);
        ctx.lineTo(0, 12);
        ctx.lineTo(-14, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 26 + t * 38, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'trash_eject') {
      // Visual Task: Storage bottom airlock opening & ejecting spinning trash into space!
      const alpha = Math.max(0, 1 - t * 0.9);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      ctx.fillRect(-32, -8, 64, 16);
      ctx.strokeRect(-32, -8, 64, 16);
      const colors = ['#a3e635', '#f59e0b', '#38bdf8', '#e2e8f0', '#fb7185', '#fde047'];
      for (let i = 0; i < 10; i++) {
        const spread = (i - 4.5) * 14;
        const py = 10 + t * (95 + (i % 3) * 28);
        const px = spread * (0.4 + t * 0.9);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(t * (i % 2 === 0 ? 5 : -4) + i);
        ctx.fillStyle = colors[i % colors.length];
        if (i % 3 === 0) {
          ctx.fillRect(-5, -4, 10, 8);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, 4.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    } else if (fx.kind === 'door_slam') {
      ctx.globalAlpha = Math.max(0, 1 - t);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const r = 6 + t * 26;
        ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#cbd5e1';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 2.5 * (1 - t * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'shield_cast') {
      ctx.globalAlpha = Math.max(0, 0.9 * (1 - t));
      ctx.strokeStyle = '#67e8f9';
      ctx.fillStyle = 'rgba(34, 211, 238, 0.18)';
      ctx.lineWidth = 3.5 * (1 - t * 0.4);
      ctx.beginPath();
      ctx.arc(0, -4, 18 + t * 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + t * 2.4;
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (16 + t * 26), -4 + Math.sin(a) * (16 + t * 26), 2.8 * (1 - t * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'shield_break') {
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 4 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(0, -4, 24 + t * 38, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.15;
        const r = 14 + t * 52;
        ctx.save();
        ctx.translate(Math.cos(a) * r, -4 + Math.sin(a) * r);
        ctx.rotate(a + t * 4);
        ctx.fillStyle = i % 2 === 0 ? '#67e8f9' : '#ffffff';
        ctx.fillRect(-4, -2, 8 * (1 - t * 0.5), 4 * (1 - t * 0.5));
        ctx.restore();
      }
    } else if (fx.kind === 'sheriff_shot') {
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.beginPath();
      ctx.arc(0, -4, 18 * (1 - t * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 4.5 * (1 - t * 0.6);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 10, -4 + Math.sin(a) * 10);
        ctx.lineTo(Math.cos(a) * (24 + t * 34), -4 + Math.sin(a) * (24 + t * 34));
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

function drawShipFloorAndProps(ctx: CanvasRenderingContext2D, view: PublicAmongView): void {
  // Deep space backdrop
  ctx.fillStyle = '#02050b';
  ctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

  for (const s of STARS) {
    const a = 0.3 + 0.6 * (0.5 + 0.5 * Math.sin(view.simTime * 2.1 + s.twinkle));
    ctx.fillStyle = s.tint;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Drifting distant exterior asteroids in deep space
  for (let i = 0; i < 7; i++) {
    const ax = ((i * 397 + view.simTime * (8 + (i % 3) * 4)) % (MAP_WIDTH + 160)) - 80;
    const ay = ((i * 211 + 95) % MAP_HEIGHT);
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(view.simTime * (0.12 + (i % 2) * 0.08) + i);
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const r = 10 + (i % 4) * 5;
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2;
      const rad = r * (k % 2 === 0 ? 1 : 0.72);
      if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Thick metallic hull plating behind corridors & rooms
  ctx.fillStyle = '#243244';
  for (const c of CORRIDORS) {
    ctx.fillRect(c.x - 11, c.y - 11, c.w + 22, c.h + 22);
  }
  for (const r of ROOMS) {
    ctx.beginPath();
    ctx.roundRect(r.rect.x - 13, r.rect.y - 13, r.rect.w + 26, r.rect.h + 26, 16);
    ctx.fill();
  }

  // Corridors metallic grating floor
  for (const c of CORRIDORS) {
    ctx.fillStyle = '#121923';
    ctx.fillRect(c.x, c.y, c.w, c.h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    ctx.lineWidth = 1;
    for (let gx = c.x; gx < c.x + c.w; gx += 32) {
      ctx.beginPath();
      ctx.moveTo(gx, c.y);
      ctx.lineTo(gx, c.y + c.h);
      ctx.stroke();
    }
    for (let gy = c.y; gy < c.y + c.h; gy += 32) {
      ctx.beginPath();
      ctx.moveTo(c.x, gy);
      ctx.lineTo(c.x + c.w, gy);
      ctx.stroke();
    }
  }

  // Rooms floor + subtle accent trim + sci-fi corner rivets + labels
  for (const r of ROOMS) {
    ctx.fillStyle = r.floorColor;
    ctx.beginPath();
    ctx.roundRect(r.rect.x, r.rect.y, r.rect.w, r.rect.h, 10);
    ctx.fill();

    // Subtle accent perimeter inner line
    ctx.strokeStyle = r.accentColor;
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(r.rect.x + 8, r.rect.y + 8, r.rect.w - 16, r.rect.h - 16, 6);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    for (let gx = r.rect.x + 44; gx < r.rect.x + r.rect.w; gx += 44) {
      ctx.beginPath();
      ctx.moveTo(gx, r.rect.y);
      ctx.lineTo(gx, r.rect.y + r.rect.h);
      ctx.stroke();
    }
    for (let gy = r.rect.y + 44; gy < r.rect.y + r.rect.h; gy += 44) {
      ctx.beginPath();
      ctx.moveTo(r.rect.x, gy);
      ctx.lineTo(r.rect.x + r.rect.w, gy);
      ctx.stroke();
    }

    // Room name watermark on floor
    ctx.fillStyle = 'rgba(226, 232, 240, 0.24)';
    ctx.font = '800 17px Space Grotesk, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(r.name.toUpperCase(), r.rect.x + r.rect.w / 2, r.rect.y + 32);
  }

  // === SKELD-GRADE DETAILED ROOM PROPS & ARCHITECTURAL ENVIRONMENT ===
  const t = view.simTime;

  // Helper: industrial yellow-black hazard stripe strip
  const drawHazardStrip = (x: number, y: number, w: number, h: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = '#eab308';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#0f172a';
    const step = 14;
    for (let sx = x - h; sx < x + w + h; sx += step * 2) {
      ctx.beginPath();
      ctx.moveTo(sx, y + h);
      ctx.lineTo(sx + step, y + h);
      ctx.lineTo(sx + step + h, y);
      ctx.lineTo(sx + h, y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

  // --- 1. CAFETERIA (Dining Tables + Stools + Emergency Octagonal Table + Serving Bar) ---
  for (const [tx, ty] of [
    [1160, 235],
    [1500, 235],
    [1160, 465],
    [1500, 465],
  ]) {
    ctx.save();
    ctx.translate(tx, ty);
    // 4 Crew Stools around each dining table
    for (const [sx, sy] of [
      [-32, 0],
      [32, 0],
      [0, -32],
      [0, 32],
    ]) {
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // Round blue-steel dining table + meal tray & coffee mug
    ctx.fillStyle = '#3b4d63';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-10, -7, 14, 10);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(10, 4, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Cafeteria Top Wall Food Dispenser Counter
  ctx.save();
  ctx.fillStyle = '#263344';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(1265, 130, 130, 34, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(1280, 137, 36, 12);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(1326, 137, 24, 12);
  ctx.fillStyle = '#34d399';
  ctx.fillRect(1360, 137, 22, 12);
  ctx.restore();

  // Cafeteria Central Emergency Meeting Table
  ctx.save();
  ctx.translate(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.arc(0, 5, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2c3d52';
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();
  // Glass-Encased Red Emergency Button
  ctx.fillStyle = '#eab308';
  ctx.strokeStyle = '#090f1a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-24, -22, 48, 44, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#090f1a';
  ctx.beginPath();
  ctx.roundRect(-19, -17, 38, 34, 6);
  ctx.fill();
  const btnGlow = 0.7 + 0.3 * Math.sin(t * 4);
  ctx.fillStyle = `rgba(239, 68, 68, ${btnGlow})`;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fecaca';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.ellipse(-4, -5, 5, 2.5, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // --- 2. REACTOR (Plasma Core + Coolant Manifolds + Glowing Energy Conduits + Hazard Bay) ---
  const reactorCrit = view.sabotage?.kind === 'reactor';
  const reactorPulse = 0.65 + 0.35 * Math.sin(t * (reactorCrit ? 12 : 4.5));
  ctx.save();
  // Hazard bay framing around core
  drawHazardStrip(92, 636, 118, 10);
  drawHazardStrip(92, 754, 118, 10);
  // Glowing Coolant Pipes running vertically to top/bottom manifolds
  ctx.strokeStyle = reactorCrit ? '#ef4444' : '#0ea5e9';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(152, 505);
  ctx.lineTo(152, 895);
  ctx.stroke();
  ctx.strokeStyle = reactorCrit ? '#fecaca' : '#bae6fd';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([12, 10]);
  ctx.lineDashOffset = -t * 36;
  ctx.beginPath();
  ctx.moveTo(152, 505);
  ctx.lineTo(152, 895);
  ctx.stroke();
  ctx.setLineDash([]);

  // Left Wall Twin Reactor Coolant Cylinders
  for (const ry of [540, 815]) {
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(90, ry - 32, 34, 64, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = reactorCrit ? '#f43f5e' : '#38bdf8';
    ctx.fillRect(98, ry - 22, 18, 44);
  }

  // Radiant Plasma Core Glow Halo
  ctx.fillStyle = reactorCrit ? '#ef4444' : '#38bdf8';
  ctx.globalAlpha = 0.28 * reactorPulse;
  ctx.beginPath();
  ctx.arc(152, 700, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Armored Core Housing
  ctx.fillStyle = '#0b1322';
  ctx.strokeStyle = reactorCrit ? '#f87171' : '#38bdf8';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(118, 655, 68, 90, 10);
  ctx.fill();
  ctx.stroke();

  // Animated Rotating Core Containment Ring + Horizontal Plasma Coils
  ctx.strokeStyle = reactorCrit ? '#fca5a5' : '#7dd3fc';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(152, 700, 22, t * 2.5, t * 2.5 + Math.PI * 1.4);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = reactorCrit ? '#f87171' : '#38bdf8';
    ctx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 7 + i);
    ctx.fillRect(126, 667 + i * 20, 52, 6);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // --- 3. ELECTRICAL (High-Voltage Transformer Racks + Floor Power Cables + Live Breaker Box!) ---
  ctx.save();
  drawHazardStrip(768, 948, 264, 9);
  // Multi-colored heavy power cables running across Electrical floor
  const cableCols = ['#ef4444', '#3b82f6', '#facc15', '#10b981'];
  cableCols.forEach((hex, idx) => {
    ctx.strokeStyle = hex;
    ctx.lineWidth = 3.5;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(890 + idx * 14, 985);
    ctx.bezierCurveTo(890 + idx * 14, 1060, 815 + idx * 12, 1070, 800 + idx * 10, 1140);
    ctx.stroke();
  });
  ctx.globalAlpha = 1;

  // Left & Right High-Voltage Transformer Banks
  for (const [bx, by] of [
    [775, 1140],
    [955, 1120],
  ]) {
    ctx.fillStyle = '#272c38';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, 68, 86, 6);
    ctx.fill();
    ctx.stroke();
    // Copper transformer coils
    ctx.fillStyle = '#d97706';
    for (let c = 0; c < 3; c++) {
      ctx.fillRect(bx + 10 + c * 18, by + 12, 12, 42);
    }
    // Live status voltage meter
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(bx + 10, by + 62, 48, 14);
    ctx.fillStyle = view.sabotage?.kind === 'lights' ? '#ef4444' : '#34d399';
    ctx.fillRect(bx + 13, by + 65, 22 + Math.sin(t * 9 + bx) * 8, 8);
  }
  // Occasional tiny blue electrical spark near right transformer
  if (Math.sin(t * 17) > 0.85) {
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(985, 1122);
    ctx.lineTo(993, 1110);
    ctx.lineTo(1002, 1118);
    ctx.stroke();
  }
  ctx.restore();

  // --- 4. UPPER & LOWER ENGINES (Roaring Plasma Turbine Blocks + Fuel Pipes) ---
  for (const ey of [220, 1100]) {
    ctx.save();
    drawHazardStrip(350, ey - 55, 12, 110);
    // Heavy Engine Turbine Housing
    ctx.fillStyle = '#283140';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(490, ey - 46, 130, 92, 12);
    ctx.fill();
    ctx.stroke();
    // Glowing Amber-Cyan Turbine Core Ring
    const engGlow = 0.65 + 0.35 * Math.sin(t * 8 + ey);
    ctx.fillStyle = '#0b1322';
    ctx.beginPath();
    ctx.arc(555, ey, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = `rgba(56, 189, 248, ${engGlow})`;
    ctx.beginPath();
    ctx.arc(555, ey, 16, 0, Math.PI * 2);
    ctx.fill();
    // Fuel Pipes connecting left wall to turbine
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(355, ey - 18);
    ctx.lineTo(490, ey - 18);
    ctx.moveTo(355, ey + 18);
    ctx.lineTo(490, ey + 18);
    ctx.stroke();
    ctx.restore();
  }

  // --- 5. MEDBAY (3 Hospital Beds + Sample Lab Desk + Glowing Biometric Scan Pad) ---
  ctx.save();
  // 3 Clean Clinic Beds along top wall
  for (let b = 0; b < 3; b++) {
    const bx = 785 + b * 82;
    const by = 166;
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bx, by, 58, 78, 6);
    ctx.fill();
    ctx.stroke();
    // Crisp White Pillow + Teal Blanket
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.roundRect(bx + 9, by + 7, 40, 18, 4);
    ctx.fill();
    ctx.fillStyle = '#0d9488';
    ctx.beginPath();
    ctx.roundRect(bx + 5, by + 30, 48, 42, 4);
    ctx.fill();
  }
  // Left Wall Sample Analyzer Lab Table with Glowing Vials
  ctx.fillStyle = '#1f333a';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(772, 315, 36, 95, 5);
  ctx.fill();
  ctx.stroke();
  ['#38bdf8', '#f43f5e', '#34d399', '#facc15', '#a855f7'].forEach((vc, vi) => {
    ctx.fillStyle = vc;
    ctx.beginPath();
    ctx.arc(790, 330 + vi * 16, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });
  // Octagonal Glowing MedBay Scan Pad
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = 2.8;
  ctx.fillStyle = 'rgba(45, 212, 191, 0.16)';
  ctx.beginPath();
  ctx.arc(955, 385, 33, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(153, 246, 228, 0.55)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(955, 385, 18 + Math.sin(t * 3.5) * 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#99f6e4';
  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TARAMA', 955, 388);
  ctx.restore();

  // --- 6. SECURITY (4-Monitor CCTV Desk + Swivel Chair + Blinking Server Racks) ---
  ctx.save();
  ctx.fillStyle = '#0a1422';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(SECURITY_CONSOLE.x - 52, SECURITY_CONSOLE.y - 26, 104, 42, 8);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const lit = (Math.floor(t * 3) + i) % 2 === 0;
    ctx.fillStyle = lit ? '#38bdf8' : '#0f2942';
    ctx.fillRect(SECURITY_CONSOLE.x - 42 + i * 22, SECURITY_CONSOLE.y - 20, 16, 11);
  }
  ctx.fillStyle = '#bae6fd';
  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('KAMERALAR', SECURITY_CONSOLE.x, SECURITY_CONSOLE.y + 8);
  // Operator chair
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#090d14';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(SECURITY_CONSOLE.x, SECURITY_CONSOLE.y + 34, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Blinking Server Racks on Right Wall
  for (let s = 0; s < 3; s++) {
    const sy = 605 + s * 58;
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.fillRect(664, sy, 34, 46);
    ctx.strokeRect(664, sy, 34, 46);
    for (let l = 0; l < 4; l++) {
      ctx.fillStyle = (Math.floor(t * 5 + s + l) % 3) === 0 ? '#34d399' : '#f59e0b';
      ctx.fillRect(671 + l * 6, sy + 10, 3.5, 3.5);
      ctx.fillRect(671 + l * 6, sy + 24, 3.5, 3.5);
    }
  }
  ctx.restore();

  // --- 7. ADMIN (Holographic Ship-Map Table + Card Swipe Desk) ---
  ctx.save();
  ctx.fillStyle = '#05221a';
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(ADMIN_CONSOLE.x - 56, ADMIN_CONSOLE.y - 28, 112, 50, 8);
  ctx.fill();
  ctx.stroke();
  // Mini glowing ship blueprint lines inside Admin Table
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(ADMIN_CONSOLE.x - 40, ADMIN_CONSOLE.y - 18, 80, 22);
  ctx.beginPath();
  ctx.arc(ADMIN_CONSOLE.x, ADMIN_CONSOLE.y - 7, 13, t * 2.5, t * 2.5 + 1.5);
  ctx.stroke();
  ctx.fillStyle = '#6ee7b7';
  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('YÖNETİM RADARI', ADMIN_CONSOLE.x, ADMIN_CONSOLE.y + 16);
  ctx.restore();

  // --- 8. STORAGE (Shipping Crates + Red Fuel Jerrycans + Hazard Cargo Floor) ---
  ctx.save();
  drawHazardStrip(1430, 1236, 95, 10);
  for (const [cx, cy, cw, ch] of [
    [1185, 1120, 62, 54],
    [1255, 1142, 48, 46],
    [1385, 935, 66, 52],
    [1445, 995, 48, 48],
  ]) {
    ctx.fillStyle = '#473c32';
    ctx.strokeStyle = '#1c1510';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cw, ch, 5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#6b5a4b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + 6, cy + 6);
    ctx.lineTo(cx + cw - 6, cy + ch - 6);
    ctx.moveTo(cx + cw - 6, cy + 6);
    ctx.lineTo(cx + 6, cy + ch - 6);
    ctx.stroke();
  }
  // Red Fuel Canisters near center crates
  for (const [fx, fy] of [
    [1160, 1165],
    [1182, 1185],
    [1362, 955],
  ]) {
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(fx, fy, 18, 22, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(fx + 5, fy - 3, 8, 4);
  }
  ctx.restore();

  // --- 9. WEAPONS & O2 (Gunner Turret Chair + Space Viewport + O2 Leaf Bio-Filter!) ---
  ctx.save();
  // Panoramic top-right space window
  ctx.fillStyle = '#030816';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(1890, 146, 148, 22, 6);
  ctx.fill();
  ctx.stroke();
  // Turret Gunner Chair at Weapons Console
  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(1955, 226, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // O2 Bio-Filter Glass Chamber & Green Plants (Left-bottom of Weapons/O2)
  ctx.fillStyle = '#0b2922';
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(1718, 290, 62, 74, 8);
  ctx.fill();
  ctx.stroke();
  // Lush green oxygen purifier leaves
  ctx.fillStyle = '#22c55e';
  for (const [lx, ly] of [
    [1738, 315],
    [1756, 322],
    [1746, 342],
    [1762, 348],
  ]) {
    ctx.beginPath();
    ctx.arc(lx, ly, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // --- 10. NAVIGATION (Curved Panoramic Star Windshield + Helm Control Desk + Pilot Chairs) ---
  ctx.save();
  // Curved Cockpit Star Windshield along eastern nose wall
  ctx.fillStyle = '#030917';
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(2284, 540, 28, 320, 10);
  ctx.fill();
  ctx.stroke();
  // Helm Steering Console
  ctx.fillStyle = '#13243b';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(2220, 610, 48, 92, 8);
  ctx.fill();
  ctx.stroke();
  // Animated blue star-chart radar in Navigation
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(2244, 656, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(2244, 656);
  ctx.lineTo(2244 + Math.cos(t * 2) * 14, 656 + Math.sin(t * 2) * 14);
  ctx.stroke();
  // Twin Pilot Chairs
  for (const py of [620, 692]) {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(2182, py, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // --- 11. BESPOKE PHYSICAL CONSOLE PROPS AT EVERY SINGLE TASK & SABOTAGE STATION ---
  for (const st of TASK_STATIONS) {
    if (st.kind === 'medbay_scan') continue; // Medbay scan pad already rendered above!
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-18, -14, 36, 28, 5);
    ctx.fill();
    ctx.stroke();

    if (st.kind === 'fix_wiring') {
      // Exposed colored wire box
      ['#ef4444', '#3b82f6', '#facc15', '#10b981'].forEach((wc, wi) => {
        ctx.fillStyle = wc;
        ctx.fillRect(-13, -9 + wi * 5, 26, 3);
      });
    } else if (st.kind === 'swipe_card') {
      // Card reader terminal
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-13, -9, 26, 12);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-10, -6, 14, 6);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(7, -6, 4, 4);
    } else if (st.kind === 'start_reactor') {
      // 3x3 Simon Says glowing blue pad
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          ctx.fillStyle = (r + c + Math.floor(t * 2)) % 4 === 0 ? '#38bdf8' : '#0f2942';
          ctx.fillRect(-11 + c * 8, -9 + r * 6, 5.5, 4.5);
        }
      }
    } else if (st.kind === 'clear_asteroids') {
      // Green Weapons Radar Screen
      ctx.fillStyle = '#022c22';
      ctx.fillRect(-13, -9, 26, 18);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.stroke();
    } else if (st.kind === 'download_data') {
      // Data upload/download console
      ctx.fillStyle = '#0c4a6e';
      ctx.fillRect(-12, -9, 24, 14);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-8, -5, 7, 6);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(2, -5, 7, 6);
    } else if (st.kind === 'empty_chute') {
      // Trash chute hatch & red handle
      ctx.fillStyle = '#475569';
      ctx.fillRect(-13, -9, 26, 18);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(6, -6, 5, 12);
    } else if (st.kind === 'prime_shields') {
      // Glowing shield hexagon panel
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-13, -9, 26, 18);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(-5, 0, 4, 0, Math.PI * 2);
      ctx.arc(5, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Sabotage Wall Panels (Live Fuse Box, Reactor Hand Scanners, O2 Keypads)
  for (const sp of SABOTAGE_PANELS) {
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.fillStyle = '#1f1218';
    ctx.strokeStyle = view.sabotage?.kind === sp.kind ? '#f43f5e' : '#64748b';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-17, -13, 34, 26, 4);
    ctx.fill();
    ctx.stroke();
    if (sp.kind === 'lights') {
      const switches = view.sabotage?.kind === 'lights' ? view.sabotage.lightSwitches : [true, true, true, true, true];
      switches.forEach((on, si) => {
        ctx.fillStyle = on ? '#34d399' : '#ef4444';
        ctx.fillRect(-12 + si * 5.2, -5, 3.5, 10);
      });
    } else if (sp.kind === 'reactor') {
      ctx.fillStyle = view.sabotage?.kind === 'reactor' ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (sp.kind === 'comms') {
      // Radio frequency console + glowing wave screen + tuning knob
      ctx.fillStyle = '#07131e';
      ctx.fillRect(-13, -8, 18, 12);
      ctx.strokeStyle = view.sabotage?.kind === 'comms' ? '#f43f5e' : '#34d399';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-11, -2);
      ctx.lineTo(-7, -5);
      ctx.lineTo(-3, 1);
      ctx.lineTo(1, -5);
      ctx.lineTo(4, -2);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(10, 1, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // O2 keypad + tiny yellow sticky note
      ctx.fillStyle = '#334155';
      ctx.fillRect(-11, -8, 12, 16);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(3, -7, 9, 10);
    }
    ctx.restore();
  }

  // 6. Vents (metallic hatch with bolts + hinge open animation during vent enter/exit!)
  for (const v of VENTS) {
    let lidOpen = 0;
    for (const a of view.actors) {
      if (a.ventAnimVentId === v.id && a.ventAnimAt !== undefined) {
        const dt = view.simTime - a.ventAnimAt;
        if (dt >= 0 && dt < 0.45) {
          lidOpen = Math.max(lidOpen, Math.sin((dt / 0.45) * Math.PI));
        }
      }
    }
    ctx.save();
    ctx.translate(v.x, v.y);
    // Dark recessed shaft when lid opens
    ctx.fillStyle = '#02060c';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-21, -14, 42, 28, 5);
    ctx.fill();
    ctx.stroke();
    // Lid slides/pivots open
    ctx.save();
    ctx.translate(-lidOpen * 10, -lidOpen * 16);
    ctx.scale(1, Math.max(0.42, 1 - lidOpen * 0.45));
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-21, -14, 42, 28, 5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    for (let sx = -13; sx <= 13; sx += 6.5) {
      ctx.beginPath();
      ctx.moveTo(sx, -8.5);
      ctx.lineTo(sx, 8.5);
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }

  // 7. Corridor Security Cameras (blink red when someone is watching!)
  for (const cam of SECURITY_CAMERAS) {
    ctx.save();
    ctx.translate(cam.x, cam.y - 38);
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-11, -7.5, 22, 15, 3.5);
    ctx.fill();
    ctx.stroke();
    const blinking = view.camerasActiveCount > 0 && Math.floor(view.simTime * 3) % 2 === 0;
    ctx.fillStyle = blinking ? '#ef4444' : '#475569';
    ctx.beginPath();
    ctx.arc(6, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (blinking) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.32)';
      ctx.beginPath();
      ctx.arc(6, 0, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 8. Interior crisp metallic walls
  ctx.strokeStyle = '#3f526b';
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'square';
  for (const w of SHADOW_WALLS) {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
  }

  // 9. Locked Doors (animated sliding steel blast doors + hazard stripes!)
  for (const door of view.lockedDoors) {
    const closeT =
      door.lockedAt !== undefined
        ? Math.min(1, Math.max(0, (view.simTime - door.lockedAt) / 0.22))
        : 1;
    const ease = 1 - Math.pow(1 - closeT, 3);
    ctx.save();
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2.5;
    if (door.w >= door.h) {
      const half = (door.w / 2) * ease;
      ctx.fillRect(door.x, door.y, half, door.h);
      ctx.fillRect(door.x + door.w - half, door.y, half, door.h);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.strokeRect(door.x, door.y, door.w, door.h);
    } else {
      const half = (door.h / 2) * ease;
      ctx.fillRect(door.x, door.y, door.w, half);
      ctx.fillRect(door.x, door.y + door.h - half, door.w, half);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.strokeRect(door.x, door.y, door.w, door.h);
    }
    ctx.fillStyle = 'rgba(239, 68, 68, 0.45)';
    ctx.fillRect(door.x + 2, door.y + 2, Math.max(0, door.w - 4), Math.max(0, door.h - 4));
    ctx.restore();
  }
}

export function renderAmongWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: PublicAmongView,
  cameraOverride?: { x: number; y: number; zoom?: number },
  extra?: { smoothCam?: { x: number; y: number }; shake?: { x: number; y: number } },
): void {
  const me = view.actors.find((a) => a.id === view.myId) ?? view.actors[0];
  const baseCamX = cameraOverride
    ? cameraOverride.x
    : extra?.smoothCam
      ? extra.smoothCam.x
      : me
        ? me.x
        : CAFETERIA_TABLE.x;
  const baseCamY = cameraOverride
    ? cameraOverride.y
    : extra?.smoothCam
      ? extra.smoothCam.y
      : me
        ? me.y
        : CAFETERIA_TABLE.y;
  const camX = baseCamX + (extra?.shake?.x ?? 0);
  const camY = baseCamY + (extra?.shake?.y ?? 0);
  const zoom = cameraOverride?.zoom ?? 1;

  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#02050b';
  ctx.fillRect(0, 0, width, height);

  ctx.translate(width / 2, height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  drawShipFloorAndProps(ctx, view);

  // Highlight player's uncompleted task stations (hidden while Comms are sabotaged!)
  if (!cameraOverride && !view.isSpectator && !view.commsSabotaged) {
    for (const t of view.myTasks) {
      if (t.completed) continue;
      const pulse = 0.65 + 0.35 * Math.sin(view.simTime * 5);
      ctx.save();
      ctx.strokeStyle =
        view.myTeam === 'crew'
          ? `rgba(250, 204, 21, ${pulse})`
          : `rgba(148, 163, 184, 0.35)`;
      ctx.fillStyle =
        view.myTeam === 'crew' ? `rgba(250, 204, 21, ${0.12 * pulse})` : 'transparent';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 24 + pulse * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Highlight active sabotage panels
  if (view.sabotage) {
    const pulse = 0.55 + 0.45 * Math.sin(view.simTime * 7);
    for (const panel of SABOTAGE_PANELS) {
      if (panel.kind !== view.sabotage.kind) continue;
      if (view.sabotage.fixedPanels.includes(panel.id)) continue;
      ctx.save();
      ctx.strokeStyle = `rgba(244, 63, 94, ${pulse})`;
      ctx.fillStyle = `rgba(244, 63, 94, ${0.18 * pulse})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(panel.x, panel.y, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Visibility check for alive non-spectator players
  const useFog = !cameraOverride && !view.isSpectator && me && me.alive;
  const lightsOut = view.sabotage?.kind === 'lights';
  const visionRadius = view.myTeam === 'impostor' ? 425 : lightsOut ? 175 : 360;

  const canSeePoint = (px: number, py: number): boolean => {
    if (!useFog || !me) return true;
    return hasLineOfSight(me.x, me.y, px, py, visionRadius + 18, view.lockedDoors);
  };

  // Shapeshifter evidence shells
  for (const ev of view.evidences) {
    if (!canSeePoint(ev.x, ev.y)) continue;
    const col = COLOR_BY_ID[ev.colorId] ?? COLOR_BY_ID.red;
    ctx.save();
    ctx.fillStyle = col.body;
    ctx.strokeStyle = '#e879f9';
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(ev.x, ev.y + 8, 15, 7.5, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Dead Bodies
  for (const body of view.bodies) {
    if (!canSeePoint(body.x, body.y)) continue;
    drawDeadBody(ctx, body);
  }

  // Actors sorted by Y for crisp overlap
  const sortedActors = [...view.actors].sort((a, b) => a.y - b.y);
  for (const a of sortedActors) {
    if (a.inVentId && a.id !== view.myId) continue;
    if (!a.alive && !view.isSpectator && me && me.alive) continue;
    if (a.id !== view.myId && !canSeePoint(a.x, a.y)) continue;

    const isImpostorName = a.knownRole === 'impostor' || a.knownRole === 'shapeshifter';
    const isSpecialCrew = a.knownRole === 'engineer' || a.knownRole === 'scientist';
    const isSheriff = a.knownRole === 'sheriff';
    const isJester = a.knownRole === 'jester';
    const isAngel = a.knownRole === 'guardian_angel';

    let ventAnimProgress: number | undefined;
    if (a.ventAnimAt !== undefined && view.simTime - a.ventAnimAt >= 0 && view.simTime - a.ventAnimAt < 0.38) {
      ventAnimProgress = (view.simTime - a.ventAnimAt) / 0.38;
    }

    drawAstronaut(ctx, a.x, a.y, {
      colorId: a.displayColorId,
      hatId: a.displayHatId,
      name: a.displayName,
      facing: a.facing,
      walkPhase: a.walkPhase,
      moving: Math.hypot(a.vx, a.vy) > 0.05,
      alive: a.alive,
      medbayScanning: a.medbayScanning,
      workingTask: a.workingTask,
      nameColor: isImpostorName
        ? '#fb7185'
        : isSheriff
          ? '#facc15'
          : isJester
            ? '#e879f9'
            : isAngel
              ? '#67e8f9'
              : isSpecialCrew
                ? '#38bdf8'
                : '#f8fafc',
      simTime: view.simTime,
      ventAnimProgress,
      ventAnimDir: a.ventAnimDir,
    });

    // Guardian Angel Invisible Shield Halo (only populated for ghosts / Guardian Angel / spectators!)
    if (a.isProtected && a.alive) {
      const sp = 0.65 + 0.35 * Math.sin(view.simTime * 6);
      ctx.save();
      ctx.translate(a.x, a.y - 4);
      ctx.strokeStyle = `rgba(103, 232, 249, ${(0.55 + sp * 0.35).toFixed(2)})`;
      ctx.fillStyle = `rgba(34, 211, 238, ${(0.1 + sp * 0.08).toFixed(2)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 28 + sp * 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // World visual effects (kill slash, vent poof, shapeshift cocoon, task sparks)
  if (view.worldEffects && view.worldEffects.length > 0) {
    drawWorldEffects(ctx, view.worldEffects, view.simTime, canSeePoint);
  }

  // Vent travel arrows when local player is inside a vent!
  if (!cameraOverride && me && me.inVentId) {
    const curVent = VENT_BY_ID[me.inVentId];
    if (curVent) {
      curVent.links.forEach((linkId, idx) => {
        const dest = VENT_BY_ID[linkId];
        if (!dest) return;
        const ang = Math.atan2(dest.y - curVent.y, dest.x - curVent.x);
        const ax = curVent.x + Math.cos(ang) * 62;
        const ay = curVent.y + Math.sin(ang) * 62;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#03121a';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#03121a';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(idx + 1), 0, 4);
        ctx.restore();
      });
    }
  }

  // === REAL 2D RAYCAST LINE-OF-SIGHT SHADOW MASK ===
  if (useFog && me) {
    const poly = computeVisibilityPolygon(me.x, me.y, visionRadius, view.lockedDoors);
    if (poly.length >= 3) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(camX - width, camY - height, width * 2, height * 2);
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i].x, poly[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = lightsOut ? 'rgba(2, 4, 8, 0.94)' : 'rgba(3, 6, 12, 0.78)';
      ctx.fill('evenodd');

      const grad = ctx.createRadialGradient(
        me.x,
        me.y,
        visionRadius * 0.62,
        me.x,
        me.y,
        visionRadius,
      );
      grad.addColorStop(0, 'rgba(3, 6, 12, 0)');
      grad.addColorStop(1, lightsOut ? 'rgba(2, 4, 8, 0.88)' : 'rgba(3, 6, 12, 0.68)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(me.x, me.y, visionRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // === TACTICAL ORBITING COMPASS ARROW (Nearest Sabotage or Uncompleted Task!) ===
  if (!cameraOverride && !view.isSpectator && me && !me.inVentId) {
    let targetPoint: { x: number; y: number; color: string } | null = null;
    if (view.sabotage) {
      const panels = SABOTAGE_PANELS.filter(
        (p) => p.kind === view.sabotage!.kind && !view.sabotage!.fixedPanels.includes(p.id),
      ).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
      if (panels[0] && Math.hypot(panels[0].x - me.x, panels[0].y - me.y) > 130) {
        targetPoint = { x: panels[0].x, y: panels[0].y, color: '#f43f5e' };
      }
    } else if (view.myTeam === 'crew' && !view.commsSabotaged) {
      const nearestTask = view.myTasks
        .filter((t) => !t.completed)
        .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
      if (nearestTask && Math.hypot(nearestTask.x - me.x, nearestTask.y - me.y) > 140) {
        targetPoint = { x: nearestTask.x, y: nearestTask.y, color: '#facc15' };
      }
    }

    if (targetPoint) {
      const ang = Math.atan2(targetPoint.y - me.y, targetPoint.x - me.x);
      const pulse = 0.72 + 0.28 * Math.sin(view.simTime * 6);
      const orbitDist = 66 + pulse * 5;
      ctx.save();
      ctx.translate(me.x + Math.cos(ang) * orbitDist, me.y + Math.sin(ang) * orbitDist);
      ctx.rotate(ang);
      ctx.globalAlpha = 0.85 * pulse;
      ctx.fillStyle = targetPoint.color;
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-7, -7.5);
      ctx.lineTo(-3.5, 0);
      ctx.lineTo(-7, 7.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();

  // Critical Sabotage red pulsing screen vignette
  if (!cameraOverride && view.sabotage && view.sabotage.deadlineAt !== null) {
    const flash = 0.14 + 0.12 * Math.sin(view.simTime * 6);
    ctx.save();
    ctx.strokeStyle = `rgba(239, 68, 68, ${flash * 2.3})`;
    ctx.lineWidth = 18;
    ctx.strokeRect(0, 0, width, height);
    ctx.restore();
  }
}
