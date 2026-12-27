import { COLOR_BY_ID } from './constants.ts';
import {
  drawDeadBodySkin,
  drawPet,
  drawSkin,
  type TrackedPetVisual,
} from './cosmeticsRenderer.ts';
import {
  CAFETERIA_TABLE,
  MAP_HEIGHT,
  MAP_WIDTH,
  SABOTAGE_PANELS,
  VENT_BY_ID,
} from './map.ts';
import {
  drawDynamicShipDetails,
  drawDynamicSpaceBackdrop,
  drawRoomCeilingLights,
  getRadialGlowSprite,
  getStaticShipCanvas,
  getVignetteSprite,
  type ViewportBounds,
} from './shipArt.ts';
import type { DeadBody, PublicAmongView, WorldVisualEffect } from './types';
import { computeVisibilityPolygon, hasLineOfSight } from './visibility.ts';

const NAME_WIDTH_CACHE_MAX = 128;
const nameWidthCache = new Map<string, number>();

function getMeasuredNameWidth(ctx: CanvasRenderingContext2D, label: string): number {
  const cached = nameWidthCache.get(label);
  if (cached !== undefined) return cached;
  const w = ctx.measureText(label).width;
  if (nameWidthCache.size >= NAME_WIDTH_CACHE_MAX) {
    const firstKey = nameWidthCache.keys().next().value;
    if (firstKey !== undefined) nameWidthCache.delete(firstKey);
  }
  nameWidthCache.set(label, w);
  return w;
}

type RenderableEntity =
  | { kind: 'actor'; y: number; actor: PublicAmongView['actors'][number] }
  | { kind: 'pet'; y: number; pet: TrackedPetVisual };

const scratchPets: TrackedPetVisual[] = [];
const scratchEntities: RenderableEntity[] = [];

/**
 * Fair responsive camera zoom based on a 1180x660 reference viewport so 1080p/2K
 * monitors and 1366x768 laptops see the exact same fair corridor radius!
 */
export function computeAmongCameraZoom(viewportW: number, viewportH: number): number {
  const safeW = Math.max(320, viewportW || 1280);
  const safeH = Math.max(240, viewportH || 720);
  const raw = Math.min(safeW / 1180, safeH / 660);
  return Math.max(0.78, Math.min(1.55, Number(raw.toFixed(3))));
}

/** Converts screen pixel coordinates to world coordinates under responsive camera zoom */
export function screenToWorldAmong(
  screenX: number,
  screenY: number,
  viewportW: number,
  viewportH: number,
  camX: number,
  camY: number,
  zoom?: number,
): { x: number; y: number } {
  const z = zoom ?? computeAmongCameraZoom(viewportW, viewportH);
  return {
    x: camX + (screenX - viewportW / 2) / z,
    y: camY + (screenY - viewportH / 2) / z,
  };
}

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
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-5, yTop - 1.5, 10, 4.5);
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
    skinId?: string;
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
    ventAnimProgress?: number;
    ventAnimDir?: 'in' | 'out';
  },
): void {
  const col = COLOR_BY_ID[opts.colorId] ?? COLOR_BY_ID.red;
  ctx.save();
  ctx.translate(x, y);

  // Vent hop/shrink-in or pop-out animation
  if (
    opts.ventAnimProgress !== undefined &&
    opts.ventAnimProgress >= 0 &&
    opts.ventAnimProgress < 1
  ) {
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
  const bounceY =
    opts.moving && opts.alive
      ? -Math.abs(Math.sin(walkCycle)) * 3.6
      : Math.sin(opts.simTime * 2.4) * 0.6;
  const squashX = opts.moving && opts.alive ? 1 + Math.cos(walkCycle * 2) * 0.04 : 1;
  const stretchY = opts.moving && opts.alive ? 1 - Math.cos(walkCycle * 2) * 0.04 : 1;
  const runLean = opts.moving && opts.alive ? 0.055 : 0;

  // Running dust puffs behind heels
  if (opts.moving && opts.alive) {
    for (let p = 0; p < 2; p++) {
      const puffT = (opts.simTime * 4.8 + p * 0.5) % 1;
      ctx.save();
      ctx.fillStyle = `rgba(203, 213, 225, ${(0.34 * (1 - puffT)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(-opts.facing * (12 + puffT * 16), 16 - puffT * 5, 2.8 + puffT * 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Soft layered ground shadow (crisp readability even on bright MedBay / Cafeteria decks)
  if (opts.alive) {
    const shScale = 1 - Math.abs(bounceY) * 0.025;
    ctx.fillStyle = 'rgba(10, 15, 24, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 19, 19.5 * shScale, 7.6 * shScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(8, 12, 20, 0.46)';
    ctx.beginPath();
    ctx.ellipse(0, 18.2, 15.5 * shScale, 5.6 * shScale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(0, bounceY);
  ctx.scale(opts.facing * squashX, stretchY);
  if (runLean) ctx.rotate(runLean);

  const legSwing = opts.moving && opts.alive ? Math.sin(walkCycle) * 5.4 : 0;
  const legLiftA = opts.moving && opts.alive ? Math.max(0, Math.cos(walkCycle)) * 2.8 : 0;
  const legLiftB = opts.moving && opts.alive ? Math.max(0, -Math.cos(walkCycle)) * 2.8 : 0;

  // Deep cel-shaded Oxygen Backpack
  ctx.fillStyle = col.shade;
  ctx.strokeStyle = '#070a10';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(-21.5, -10, 10.5, 21.5, [4.5, 2, 2, 5]);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = col.body;
  ctx.beginPath();
  ctx.roundRect(-19.8, -8.5, 6.8, 9, 2.5);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(-19, -7.2, 3, 4);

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

  // Cel-Shaded Bean Spacesuit Torso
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

  ctx.save();
  ctx.clip();
  ctx.fillStyle = col.body;
  ctx.beginPath();
  ctx.ellipse(2.5, -7.5, 15, 17, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.beginPath();
  ctx.ellipse(-3.5, -13.5, 8.2, 4.2, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Outer crisp contour pass over torso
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

  // Full-Body Skin Outfit layered cleanly over torso!
  drawSkin(ctx, opts.skinId, opts.alive, opts.simTime);

  // Multi-Layered Curved Glass Visor with Crisp Diagonal Specular Reflection!
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#070a10';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-1.5, -14, 17.5, 11.2, 5.5);
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = col.visor;
  ctx.beginPath();
  ctx.ellipse(8.5, -10.5, 11.8, 6.4, -0.06, 0, Math.PI * 2);
  ctx.fill();
  // Diagonal glass reflection sheen
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.beginPath();
  ctx.moveTo(0, -15);
  ctx.lineTo(6, -15);
  ctx.lineTo(1, -2);
  ctx.lineTo(-4, -2);
  ctx.closePath();
  ctx.fill();
  // Bright white crescent specular highlight
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.ellipse(9.5, -11.4, 5.1, 2.0, -0.1, 0, Math.PI * 2);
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

  // Holographic Task Work Sparks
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

  // Visual MedBay holographic scanner beam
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

  // Crisp pill Nameplate (cached text measurement!)
  if (!opts.hideName && opts.name) {
    ctx.globalAlpha = opts.alive ? 1 : 0.72;
    ctx.font = '800 12px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    const label = opts.name;
    const tw = getMeasuredNameWidth(ctx, label);
    ctx.fillStyle = 'rgba(8, 13, 24, 0.88)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-tw / 2 - 7, -45, tw + 14, 18, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = opts.nameColor || '#f8fafc';
    ctx.fillText(label, 0, -32);
  }

  ctx.restore();
}

/** Crisp miniature astronaut portrait renderer for Meeting Cards, Squad Reveal, Podium & HUD */
export function drawAstronautPortrait(
  ctx: CanvasRenderingContext2D,
  size: number,
  colorId: string,
  hatId: string,
  alive: boolean,
  simTime = 0,
  skinId?: string,
  petId?: string,
): void {
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  const hasPet = Boolean(petId && petId !== 'none' && alive);
  ctx.translate(hasPet ? size * 0.42 : size / 2, size * 0.64);
  const scale = size / 56;
  ctx.scale(scale, scale);
  drawAstronaut(ctx, 0, 0, {
    colorId,
    hatId,
    skinId,
    name: '',
    facing: 1,
    walkPhase: 0,
    moving: false,
    alive,
    simTime,
    hideName: true,
  });
  if (hasPet) {
    drawPet(ctx, 19, 8, {
      petId,
      ownerColorId: colorId,
      facing: 1,
      moving: false,
      simTime,
      scale: 0.85,
    });
  }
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

  // Lower half of spacesuit lying down (cel shaded + skin outfit trim!)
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
  drawDeadBodySkin(ctx, body.skinId);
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
  bounds: ViewportBounds,
  canSeePoint: (x: number, y: number) => boolean,
): void {
  for (const fx of effects) {
    const isLong =
      fx.kind === 'weapons_laser' || fx.kind === 'shields_glow' || fx.kind === 'trash_eject';
    const maxAge = isLong ? 2.2 : 1.35;
    const age = simTime - fx.at;
    if (age < 0 || age > maxAge) continue;
    if (
      fx.x + 260 < bounds.minX ||
      fx.x - 260 > bounds.maxX ||
      fx.y + 260 < bounds.minY ||
      fx.y - 260 > bounds.maxY
    ) {
      continue;
    }
    if (fx.kind !== 'weapons_laser' && fx.kind !== 'trash_eject' && !canSeePoint(fx.x, fx.y)) {
      continue;
    }
    const t = Math.min(1, age / (isLong ? 1.85 : 0.85));
    const col = COLOR_BY_ID[fx.colorId] ?? COLOR_BY_ID.red;

    ctx.save();
    ctx.translate(fx.x, fx.y);

    if (fx.kind === 'kill_slash') {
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
        ctx.arc(
          Math.cos(a) * (10 + t * 24),
          Math.sin(a) * (7 + t * 16),
          4.5 * (1 - t * 0.6),
          0,
          Math.PI * 2,
        );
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
        ctx.arc(
          Math.cos(a) * (14 + t * 28),
          Math.sin(a) * (14 + t * 28),
          4 * (1 - t * 0.6),
          0,
          Math.PI * 2,
        );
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
        ctx.arc(
          Math.cos(a) * (12 + t * 32),
          Math.sin(a) * (12 + t * 32),
          3 * (1 - t * 0.7),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    } else if (fx.kind === 'weapons_laser') {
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
      ctx.fillStyle = 'rgba(134, 239, 172, 0.85)';
      ctx.beginPath();
      ctx.arc(0, -14, 14 * (1 - t * 0.6), 0, Math.PI * 2);
      ctx.arc(0, 14, 14 * (1 - t * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'shields_glow') {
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
      ctx.globalAlpha = Math.max(0, 0.92 * (1 - t));
      ctx.strokeStyle = '#67e8f9';
      ctx.fillStyle = 'rgba(34, 211, 238, 0.2)';
      ctx.lineWidth = 3.5 * (1 - t * 0.4);
      ctx.beginPath();
      ctx.arc(0, -4, 18 + t * 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + t * 2.4;
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(
          Math.cos(a) * (16 + t * 26),
          -4 + Math.sin(a) * (16 + t * 26),
          2.8 * (1 - t * 0.5),
          0,
          Math.PI * 2,
        );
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
      ctx.fillStyle = 'rgba(250, 204, 21, 0.78)';
      ctx.beginPath();
      ctx.arc(0, -4, 20 * (1 - t * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 4.5 * (1 - t * 0.6);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 10, -4 + Math.sin(a) * 10);
        ctx.lineTo(Math.cos(a) * (26 + t * 36), -4 + Math.sin(a) * (26 + t * 36));
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

export function renderAmongWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: PublicAmongView,
  cameraOverride?: { x: number; y: number; zoom?: number },
  extra?: {
    smoothCam?: { x: number; y: number };
    shake?: { x: number; y: number };
    pets?: TrackedPetVisual[];
  },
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
  const zoom = cameraOverride?.zoom ?? computeAmongCameraZoom(width, height);

  const halfWorldW = width / (2 * zoom) + 48;
  const halfWorldH = height / (2 * zoom) + 48;
  const bounds: ViewportBounds = {
    minX: camX - halfWorldW,
    maxX: camX + halfWorldW,
    minY: camY - halfWorldH,
    maxY: camY + halfWorldH,
  };

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // === LAYER 0: Live Deep-Space Nebula, Distant Solar Planet & Parallax Stars ===
  drawDynamicSpaceBackdrop(ctx, width, height, camX, camY, view.simTime);

  ctx.translate(width / 2, height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  // === LAYER 1: Single Viewport-Cropped Blit of Offscreen-Cached 2.5D Starship ===
  const shipCanvas = getStaticShipCanvas();
  if (shipCanvas) {
    const sx = Math.max(0, Math.floor(bounds.minX));
    const sy = Math.max(0, Math.floor(bounds.minY));
    const ex = Math.min(MAP_WIDTH, Math.ceil(bounds.maxX));
    const ey = Math.min(MAP_HEIGHT, Math.ceil(bounds.maxY));
    const sw = ex - sx;
    const sh = ey - sy;
    if (sw > 0 && sh > 0) {
      ctx.drawImage(shipCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
    }
  }

  // === LAYER 2: Frustum-Culled Room Lighting & Live Ship Machinery ===
  drawRoomCeilingLights(ctx, view, bounds);
  drawDynamicShipDetails(ctx, view, bounds);

  // Highlight player's uncompleted task stations (crisp glowing frame + ring aligned on 2.5D consoles; hidden while Comms out!)
  if (!cameraOverride && !view.isSpectator && !view.commsSabotaged) {
    const pulse = 0.65 + 0.35 * Math.sin(view.simTime * 5);
    for (const t of view.myTasks) {
      if (t.completed) continue;
      if (t.x < bounds.minX - 48 || t.x > bounds.maxX + 48 || t.y < bounds.minY - 48 || t.y > bounds.maxY + 48) {
        continue;
      }
      ctx.save();
      if (view.myTeam === 'crew') {
        const isCircularPad = t.kind === 'medbay_scan' || t.kind === 'clear_asteroids';
        const rad = isCircularPad ? 34 + pulse * 3 : 24 + pulse * 3;
        // Soft warm amber halo (pre-baked radial glow sprite!)
        const haloSprite =
          typeof ctx.drawImage === 'function'
            ? getRadialGlowSprite('task_amber_halo', [
                [0, 'rgba(250, 204, 21, 1)'],
                [0.35, 'rgba(250, 204, 21, 0.85)'],
                [1, 'rgba(250, 204, 21, 0)'],
              ])
            : null;
        if (haloSprite) {
          const haloR = rad + 10;
          ctx.globalAlpha = 0.24 * pulse;
          ctx.drawImage(haloSprite, t.x - haloR, t.y - haloR, haloR * 2, haloR * 2);
          ctx.globalAlpha = 1;
        }

        if (isCircularPad) {
          // Dark contrast outline + bright golden ring aligned on circular scanner/radar
          ctx.strokeStyle = 'rgba(18, 24, 34, 0.72)';
          ctx.lineWidth = 5.4;
          ctx.beginPath();
          ctx.arc(t.x, t.y, rad, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = `rgba(253, 224, 71, ${(0.82 + 0.18 * pulse).toFixed(2)})`;
          ctx.lineWidth = 2.8;
          ctx.stroke();
        } else {
          // Sleek rounded console highlight frame aligned cleanly over 2.5D terminals
          const fw = 38 + pulse * 4;
          const fh = 30 + pulse * 4;
          ctx.strokeStyle = 'rgba(18, 24, 34, 0.72)';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.roundRect(t.x - fw / 2, t.y - fh / 2, fw, fh, 8);
          ctx.stroke();
          ctx.strokeStyle = `rgba(253, 224, 71, ${(0.85 + 0.15 * pulse).toFixed(2)})`;
          ctx.lineWidth = 2.6;
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 24 + pulse * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Highlight active sabotage panels
  if (view.sabotage) {
    const pulse = 0.55 + 0.45 * Math.sin(view.simTime * 7);
    for (const panel of SABOTAGE_PANELS) {
      if (panel.kind !== view.sabotage.kind) continue;
      if (view.sabotage.fixedPanels.includes(panel.id)) continue;
      if (
        panel.x < bounds.minX - 48 ||
        panel.x > bounds.maxX + 48 ||
        panel.y < bounds.minY - 48 ||
        panel.y > bounds.maxY + 48
      ) {
        continue;
      }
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

  // Shapeshifter evidence shells (frustum-culled)
  for (const ev of view.evidences) {
    if (
      ev.x < bounds.minX - 30 ||
      ev.x > bounds.maxX + 30 ||
      ev.y < bounds.minY - 30 ||
      ev.y > bounds.maxY + 30
    ) {
      continue;
    }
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

  // Dead Bodies (frustum-culled)
  for (const body of view.bodies) {
    if (
      body.x < bounds.minX - 50 ||
      body.x > bounds.maxX + 50 ||
      body.y < bounds.minY - 50 ||
      body.y > bounds.maxY + 50
    ) {
      continue;
    }
    if (!canSeePoint(body.x, body.y)) continue;
    drawDeadBody(ctx, body);
  }

  // Build fallback pet visuals without .filter().map() allocations when caller (e.g. CCTV) omits live tracker
  let petsToDraw: TrackedPetVisual[];
  if (extra?.pets) {
    petsToDraw = extra.pets;
  } else {
    scratchPets.length = 0;
    for (let i = 0; i < view.actors.length; i++) {
      const a = view.actors[i];
      if (!a.alive || a.inVentId) continue;
      const petId = a.displayPetId || a.petId;
      if (!petId || petId === 'none') continue;
      scratchPets.push({
        ownerId: a.id,
        petId,
        ownerColorId: a.displayColorId,
        x: a.x - a.facing * 30,
        y: a.y + 8,
        facing: a.facing,
        moving: Math.hypot(a.vx, a.vy) > 0.05,
        sad: false,
        walkPhase: a.walkPhase,
      });
    }
    for (let i = 0; i < view.bodies.length; i++) {
      const b = view.bodies[i];
      if (!b.petId || b.petId === 'none') continue;
      scratchPets.push({
        ownerId: b.victimId,
        petId: b.petId,
        ownerColorId: b.colorId,
        x: b.x - 24,
        y: b.y + 7,
        facing: 1,
        moving: false,
        sad: true,
        walkPhase: 0,
      });
    }
    petsToDraw = scratchPets;
  }

  // Unified Y-sorted draw queue of visible actors + living/sad pets (reusable scratch buffer!)
  scratchEntities.length = 0;

  for (let i = 0; i < view.actors.length; i++) {
    const a = view.actors[i];
    if (a.inVentId && a.id !== view.myId) continue;
    if (!a.alive && !view.isSpectator && me && me.alive) continue;
    if (
      a.x < bounds.minX - 60 ||
      a.x > bounds.maxX + 60 ||
      a.y < bounds.minY - 60 ||
      a.y > bounds.maxY + 60
    ) {
      continue;
    }
    if (a.id !== view.myId && !canSeePoint(a.x, a.y)) continue;
    scratchEntities.push({ kind: 'actor', y: a.y, actor: a });
  }

  for (let i = 0; i < petsToDraw.length; i++) {
    const pet = petsToDraw[i];
    if (
      pet.x < bounds.minX - 40 ||
      pet.x > bounds.maxX + 40 ||
      pet.y < bounds.minY - 40 ||
      pet.y > bounds.maxY + 40
    ) {
      continue;
    }
    if (!canSeePoint(pet.x, pet.y)) continue;
    scratchEntities.push({ kind: 'pet', y: pet.y, pet });
  }

  scratchEntities.sort((a, b) => a.y - b.y);

  for (let i = 0; i < scratchEntities.length; i++) {
    const item = scratchEntities[i];
    if (item.kind === 'pet') {
      const p = item.pet;
      drawPet(ctx, p.x, p.y, {
        petId: p.petId,
        ownerColorId: p.ownerColorId,
        facing: p.facing,
        moving: p.moving,
        sad: p.sad,
        simTime: view.simTime,
        walkPhase: p.walkPhase,
      });
      continue;
    }

    const a = item.actor;
    const isImpostorName = a.knownRole === 'impostor' || a.knownRole === 'shapeshifter';
    const isSpecialCrew = a.knownRole === 'engineer' || a.knownRole === 'scientist';
    const isSheriff = a.knownRole === 'sheriff';
    const isJester = a.knownRole === 'jester';
    const isAngel = a.knownRole === 'guardian_angel';

    let ventAnimProgress: number | undefined;
    if (
      a.ventAnimAt !== undefined &&
      view.simTime - a.ventAnimAt >= 0 &&
      view.simTime - a.ventAnimAt < 0.38
    ) {
      ventAnimProgress = (view.simTime - a.ventAnimAt) / 0.38;
    }

    drawAstronaut(ctx, a.x, a.y, {
      colorId: a.displayColorId,
      hatId: a.displayHatId,
      skinId: a.displaySkinId || a.skinId,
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

    // Guardian Angel Rotating Energy Shield Ring (only populated for ghosts / Angel / spectators!)
    if (a.isProtected && a.alive) {
      const sp = 0.65 + 0.35 * Math.sin(view.simTime * 6);
      ctx.save();
      ctx.translate(a.x, a.y - 4);
      ctx.fillStyle = `rgba(34, 211, 238, ${(0.09 + sp * 0.07).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 29, 0, Math.PI * 2);
      ctx.fill();
      // Rotating segmented cyan arcane shield arc
      ctx.rotate(view.simTime * 2.2);
      ctx.strokeStyle = `rgba(103, 232, 249, ${(0.65 + sp * 0.3).toFixed(2)})`;
      ctx.lineWidth = 2.8;
      ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, 30 + sp * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }
  scratchEntities.length = 0;
  scratchPets.length = 0;

  // World visual effects (kill slash, vent poof, shapeshift cocoon, lasers, shield break, sheriff shot)
  if (view.worldEffects && view.worldEffects.length > 0) {
    drawWorldEffects(ctx, view.worldEffects, view.simTime, bounds, canSeePoint);
  }

  // Vent travel arrows when local player is inside a vent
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

  // === LAYER 3: REAL 2D RAYCAST LINE-OF-SIGHT SHADOW MASK + LIGHTS FLICKER ===
  if (useFog && me) {
    const flicker =
      lightsOut && Math.sin(view.simTime * 29) > 0.82 ? 0.04 : 0;
    const poly = computeVisibilityPolygon(me.x, me.y, visionRadius, view.lockedDoors);
    if (poly.length >= 3) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(bounds.minX - 60, bounds.minY - 60, (bounds.maxX - bounds.minX) + 120, (bounds.maxY - bounds.minY) + 120);
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i].x, poly[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = lightsOut
        ? `rgba(4, 7, 14, ${(0.93 + flicker).toFixed(2)})`
        : 'rgba(8, 13, 24, 0.72)';
      ctx.fill('evenodd');

      // Keep the visible area crisp and brightly lit; feather only the outermost rim via pre-baked sprite!
      const featherSprite =
        typeof ctx.drawImage !== 'function'
          ? null
          : lightsOut
            ? getRadialGlowSprite(
                'vision_feather_lights',
                [
                  [0, 'rgba(4, 7, 14, 0)'],
                  [0.62, 'rgba(4, 7, 14, 0)'],
                  [1, 'rgba(4, 7, 14, 0.88)'],
                ],
                256,
              )
            : getRadialGlowSprite(
                'vision_feather_normal',
                [
                  [0, 'rgba(8, 13, 24, 0)'],
                  [0.82, 'rgba(8, 13, 24, 0)'],
                  [1, 'rgba(8, 13, 24, 0.44)'],
                ],
                256,
              );
      if (featherSprite) {
        ctx.drawImage(
          featherSprite,
          me.x - visionRadius,
          me.y - visionRadius,
          visionRadius * 2,
          visionRadius * 2,
        );
      }
      ctx.restore();
    }
  }

  // === TACTICAL ORBITING COMPASS ARROW (zero-alloc nearest search!) ===
  if (!cameraOverride && !view.isSpectator && me && !me.inVentId) {
    let targetPoint: { x: number; y: number; color: string } | null = null;
    if (view.sabotage) {
      const sab = view.sabotage;
      let bestPanel: (typeof SABOTAGE_PANELS)[number] | null = null;
      let bestDistSq = Infinity;
      for (let i = 0; i < SABOTAGE_PANELS.length; i++) {
        const p = SABOTAGE_PANELS[i];
        if (p.kind !== sab.kind || sab.fixedPanels.includes(p.id)) continue;
        const dx = p.x - me.x;
        const dy = p.y - me.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestPanel = p;
        }
      }
      if (bestPanel && bestDistSq > 130 * 130) {
        targetPoint = { x: bestPanel.x, y: bestPanel.y, color: '#f43f5e' };
      }
    } else if (view.myTeam === 'crew' && !view.commsSabotaged) {
      let bestTask: PublicAmongView['myTasks'][number] | null = null;
      let bestDistSq = Infinity;
      for (let i = 0; i < view.myTasks.length; i++) {
        const t = view.myTasks[i];
        if (t.completed) continue;
        const dx = t.x - me.x;
        const dy = t.y - me.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestTask = t;
        }
      }
      if (bestTask && bestDistSq > 140 * 140) {
        targetPoint = { x: bestTask.x, y: bestTask.y, color: '#facc15' };
      }
    }

    if (targetPoint) {
      const ang = Math.atan2(targetPoint.y - me.y, targetPoint.x - me.x);
      const pulse = 0.72 + 0.28 * Math.sin(view.simTime * 6);
      const orbitDist = 66 + pulse * 5;
      ctx.save();
      ctx.translate(me.x + Math.cos(ang) * orbitDist, me.y + Math.sin(ang) * orbitDist);
      ctx.rotate(ang);
      ctx.globalAlpha = 0.88 * pulse;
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

  // === SCREEN-SPACE CINEMATIC CRISIS PULSE (Pre-baked Vignette Sprites!) & LIGHTS DARK VIGNETTE ===
  if (!cameraOverride && view.sabotage) {
    if (view.sabotage.deadlineAt !== null) {
      const pulse = 0.5 + 0.5 * Math.sin((view.simTime * Math.PI * 2) / 1.1);
      ctx.save();
      const vigSprite =
        typeof ctx.drawImage === 'function'
          ? getVignetteSprite('crisis_red_vignette', 0.48, 'rgba(220, 38, 38, 1)')
          : null;
      if (vigSprite) {
        ctx.globalAlpha = 0.08 + pulse * 0.22;
        ctx.drawImage(vigSprite, 0, 0, width, height);
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = `rgba(239, 68, 68, ${(0.18 + pulse * 0.38).toFixed(3)})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(0, 0, width, height);
      ctx.restore();
    } else if (lightsOut && useFog) {
      const vigSprite =
        typeof ctx.drawImage === 'function'
          ? getVignetteSprite('lights_dark_vignette', 0.32, 'rgba(2, 4, 10, 0.58)')
          : null;
      if (vigSprite) {
        ctx.drawImage(vigSprite, 0, 0, width, height);
      }
    }
  }
}
