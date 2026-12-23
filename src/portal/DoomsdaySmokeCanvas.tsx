import { useEffect, useRef } from 'react';
import { coreAudio } from '../engine/audio';
import type { PortalThemeId } from './portalTheme';

interface DoomsdaySmokeCanvasProps {
  enabled: boolean;
  theme?: PortalThemeId;
}

interface SmokeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  grow: number;
  alpha: number;
  life: number;
  maxLife: number;
  rotation: number;
  rotSpeed: number;
  wobblePhase: number;
  wobbleSpeed: number;
  variant: 0 | 1 | 2 | 3; // 0 = dark mist body, 1 = deep emerald, 2 = bright arcane, 3 = luminous core
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
}

interface ArcaneRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  rotation: number;
  intense: boolean;
}

const MAX_SMOKE = 220;
const MAX_SPARKS = 120;
const MAX_RINGS = 12;

function createSmokeSprite(
  innerColor: string,
  midColor: string,
  outerColor: string,
): HTMLCanvasElement {
  const size = 96;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const half = size / 2;

  // Slightly organic multi-lobe puff so smoke feels billowy rather than circular
  const lobes = [
    { ox: 0, oy: 0, r: half * 0.92, a: 1 },
    { ox: -half * 0.18, oy: -half * 0.12, r: half * 0.62, a: 0.65 },
    { ox: half * 0.16, oy: half * 0.1, r: half * 0.58, a: 0.55 },
  ];

  for (const lobe of lobes) {
    const cx = half + lobe.ox;
    const cy = half + lobe.oy;
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, lobe.r);
    g.addColorStop(0, innerColor);
    g.addColorStop(0.42, midColor);
    g.addColorStop(1, outerColor);
    ctx.globalAlpha = lobe.a;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, lobe.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return c;
}

export function DoomsdaySmokeCanvas({
  enabled,
  theme = 'doomsday-emerald',
}: DoomsdaySmokeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isGold = theme === 'doomsday-god-emperor';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };
    motionQuery.addEventListener('change', onMotionChange);

    if (!enabled || reducedMotion) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return () => {
        motionQuery.removeEventListener('change', onMotionChange);
      };
    }

    // Pre-rendered volumetric smoke sprites (0: mist body, 1-3: glowing arcane layers)
    const sprites: HTMLCanvasElement[] = isGold
      ? [
          createSmokeSprite(
            'rgba(180, 125, 18, 0.28)',
            'rgba(146, 100, 14, 0.14)',
            'rgba(120, 82, 10, 0)',
          ),
          createSmokeSprite(
            'rgba(217, 164, 38, 0.36)',
            'rgba(184, 134, 11, 0.18)',
            'rgba(184, 134, 11, 0)',
          ),
          createSmokeSprite(
            'rgba(245, 208, 96, 0.42)',
            'rgba(217, 164, 38, 0.18)',
            'rgba(217, 164, 38, 0)',
          ),
          createSmokeSprite(
            'rgba(255, 250, 230, 0.58)',
            'rgba(245, 208, 96, 0.24)',
            'rgba(217, 164, 38, 0)',
          ),
        ]
      : [
          createSmokeSprite(
            'rgba(6, 56, 39, 0.55)',
            'rgba(4, 38, 26, 0.28)',
            'rgba(4, 24, 16, 0)',
          ),
          createSmokeSprite(
            'rgba(16, 185, 129, 0.52)',
            'rgba(5, 120, 87, 0.24)',
            'rgba(5, 80, 58, 0)',
          ),
          createSmokeSprite(
            'rgba(52, 211, 153, 0.58)',
            'rgba(16, 185, 129, 0.22)',
            'rgba(16, 185, 129, 0)',
          ),
          createSmokeSprite(
            'rgba(167, 243, 208, 0.65)',
            'rgba(52, 211, 153, 0.24)',
            'rgba(16, 185, 129, 0)',
          ),
        ];

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const smoke: SmokeParticle[] = [];
    const sparks: SparkParticle[] = [];
    const rings: ArcaneRing[] = [];

    const pointer = {
      x: -999,
      y: -999,
      lastX: -999,
      lastY: -999,
      inside: false,
      lastMoveAt: 0,
    };

    const spawnSmoke = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      radius: number,
      maxLife: number,
      alpha: number,
      variant: 0 | 1 | 2 | 3,
      grow = 24,
    ) => {
      if (smoke.length >= MAX_SMOKE) {
        smoke.shift();
      }
      smoke.push({
        x,
        y,
        vx,
        vy,
        radius,
        grow,
        alpha,
        life: 0,
        maxLife,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 1.4,
        wobblePhase: Math.random() * Math.PI * 2,
        wobbleSpeed: 2.2 + Math.random() * 2.4,
        variant,
      });
    };

    const spawnSpark = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      size: number,
      maxLife: number,
    ) => {
      if (sparks.length >= MAX_SPARKS) {
        sparks.shift();
      }
      sparks.push({ x, y, vx, vy, size, life: 0, maxLife });
    };

    const spawnBurst = (x: number, y: number, intense: boolean) => {
      const puffCount = intense ? 18 : 13;
      for (let i = 0; i < puffCount; i++) {
        const angle = (Math.PI * 2 * i) / puffCount + (Math.random() - 0.5) * 0.45;
        const speed = (intense ? 52 : 36) + Math.random() * (intense ? 95 : 68);
        const variant: 0 | 1 | 2 | 3 =
          i % 4 === 0 ? 0 : i % 3 === 0 ? 3 : i % 2 === 0 ? 2 : 1;
        spawnSmoke(
          x + (Math.random() - 0.5) * 8,
          y + (Math.random() - 0.5) * 8,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed - 18,
          (intense ? 18 : 14) + Math.random() * 14,
          0.58 + Math.random() * 0.42,
          variant === 0 ? 0.65 : 0.46 + Math.random() * 0.2,
          variant,
          intense ? 46 : 36,
        );
      }

      const sparkCount = intense ? 14 : 9;
      for (let i = 0; i < sparkCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 75 + Math.random() * (intense ? 175 : 120);
        spawnSpark(
          x,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed - 24,
          1.4 + Math.random() * 2.1,
          0.32 + Math.random() * 0.34,
        );
      }

      if (rings.length >= MAX_RINGS) rings.shift();
      rings.push({
        x,
        y,
        radius: 6,
        maxRadius: intense ? 64 : 46,
        life: 0,
        maxLife: intense ? 0.44 : 0.36,
        rotation: Math.random() * Math.PI,
        intense,
      });
    };

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion) return;
      const x = e.clientX;
      const y = e.clientY;
      const now = performance.now();
      pointer.inside = true;
      pointer.lastMoveAt = now;

      if (pointer.lastX < -500) {
        pointer.x = x;
        pointer.y = y;
        pointer.lastX = x;
        pointer.lastY = y;
        return;
      }

      const dx = x - pointer.lastX;
      const dy = y - pointer.lastY;
      const dist = Math.hypot(dx, dy);
      if (dist < 2.5) return;

      const steps = Math.min(8, Math.max(1, Math.floor(dist / 10)));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const px = pointer.lastX + dx * t + (Math.random() - 0.5) * 6;
        const py = pointer.lastY + dy * t + (Math.random() - 0.5) * 6;

        // Volumetric smoke body + luminous green arcane core
        const vChoice = Math.random();
        const variant: 0 | 1 | 2 | 3 =
          vChoice < 0.25 ? 0 : vChoice < 0.62 ? 1 : vChoice < 0.88 ? 2 : 3;

        spawnSmoke(
          px,
          py,
          dx * 0.28 + (Math.random() - 0.5) * 22,
          dy * 0.22 - (16 + Math.random() * 22),
          12 + Math.random() * 11,
          0.52 + Math.random() * 0.38,
          variant === 0 ? 0.48 : 0.36 + Math.random() * 0.16,
          variant,
          28,
        );

        if (Math.random() < 0.24) {
          spawnSpark(
            px,
            py,
            dx * 0.45 + (Math.random() - 0.5) * 44,
            dy * 0.35 - (28 + Math.random() * 48),
            1.1 + Math.random() * 1.5,
            0.28 + Math.random() * 0.26,
          );
        }
      }

      pointer.x = x;
      pointer.y = y;
      pointer.lastX = x;
      pointer.lastY = y;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (reducedMotion || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      const interactive = Boolean(
        target?.closest('button, a, [role="button"], input, select, article'),
      );
      spawnBurst(e.clientX, e.clientY, interactive);
      coreAudio.playArcaneClick(interactive);
    };

    const onPointerLeave = () => {
      pointer.inside = false;
      pointer.lastX = -999;
      pointer.lastY = -999;
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);

    let rafId = 0;
    let lastTime = performance.now();
    let idleAccumulator = 0;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.visibilityState === 'hidden' || reducedMotion) {
        lastTime = now;
        return;
      }

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Subtle breathing wisp around cursor for up to 3.2s after moving
      if (pointer.inside && now - pointer.lastMoveAt < 3200) {
        idleAccumulator += dt;
        if (idleAccumulator >= 0.085) {
          idleAccumulator = 0;
          spawnSmoke(
            pointer.x + (Math.random() - 0.5) * 8,
            pointer.y + (Math.random() - 0.5) * 6,
            (Math.random() - 0.5) * 14,
            -(14 + Math.random() * 14),
            10 + Math.random() * 7,
            0.55 + Math.random() * 0.25,
            0.24,
            Math.random() < 0.5 ? 1 : 2,
            20,
          );
        }
      }

      ctx.clearRect(0, 0, width, height);

      // Pass 1: Dark mist body (normal blending for smoky depth)
      ctx.globalCompositeOperation = 'source-over';
      for (let i = smoke.length - 1; i >= 0; i--) {
        const p = smoke[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          smoke.splice(i, 1);
          continue;
        }
        const progress = p.life / p.maxLife;
        p.vx *= 1 - 2.2 * dt;
        p.vy = p.vy * (1 - 1.6 * dt) - 10 * dt;
        p.wobblePhase += p.wobbleSpeed * dt;
        p.x += (p.vx + Math.sin(p.wobblePhase) * 16) * dt;
        p.y += p.vy * dt;
        p.rotation += p.rotSpeed * dt;

        if (p.variant !== 0) continue;
        const fade = progress < 0.18 ? progress / 0.18 : 1 - (progress - 0.18) / 0.82;
        const r = p.radius + p.grow * progress;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = Math.max(0, fade * p.alpha);
        ctx.drawImage(sprites[0], -r, -r, r * 2, r * 2);
        ctx.restore();
      }

      // Pass 2: Glowing arcane smoke + cursor aura + rings + sparks
      ctx.globalCompositeOperation = isGold ? 'source-over' : 'lighter';

      // Soft emerald aura under active cursor
      if (pointer.inside && now - pointer.lastMoveAt < 3500) {
        const auraFade = Math.max(0, 1 - (now - pointer.lastMoveAt) / 3500);
        const auraR = 26 + Math.sin(now * 0.006) * 3;
        ctx.globalAlpha = 0.22 * auraFade;
        ctx.drawImage(sprites[2], pointer.x - auraR, pointer.y - auraR, auraR * 2, auraR * 2);
      }

      for (let i = 0; i < smoke.length; i++) {
        const p = smoke[i];
        if (p.variant === 0) continue;
        const progress = p.life / p.maxLife;
        const fade = progress < 0.16 ? progress / 0.16 : 1 - (progress - 0.16) / 0.84;
        const r = p.radius + p.grow * progress;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = Math.max(0, fade * p.alpha);
        ctx.drawImage(sprites[p.variant], -r, -r, r * 2, r * 2);
        ctx.restore();
      }

      // Click Arcane Shockwave Rings (thin Latveria double-ring + 4 rune notches)
      for (let i = rings.length - 1; i >= 0; i--) {
        const ring = rings[i];
        ring.life += dt;
        if (ring.life >= ring.maxLife) {
          rings.splice(i, 1);
          continue;
        }
        const t = ring.life / ring.maxLife;
        const ease = 1 - (1 - t) * (1 - t);
        const rad = ring.radius + (ring.maxRadius - ring.radius) * ease;
        const alpha = (1 - t) * (ring.intense ? 0.65 : 0.45);
        ring.rotation += dt * 1.6;

        ctx.save();
        ctx.translate(ring.x, ring.y);
        ctx.rotate(ring.rotation);
        ctx.strokeStyle = isGold
          ? `rgba(184, 134, 11, ${alpha})`
          : `rgba(52, 211, 153, ${alpha})`;
        ctx.lineWidth = ring.intense ? 1.6 : 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.stroke();

        // Inner dashed rune circle + 4 cardinal ticks
        ctx.strokeStyle = isGold
          ? `rgba(234, 179, 8, ${alpha * 0.85})`
          : `rgba(167, 243, 208, ${alpha * 0.7})`;
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        for (let k = 0; k < 4; k++) {
          const a = (Math.PI / 2) * k;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * (rad * 0.84), Math.sin(a) * (rad * 0.84));
          ctx.lineTo(Math.cos(a) * (rad * 1.08), Math.sin(a) * (rad * 1.08));
          ctx.stroke();
        }
        ctx.restore();
      }

      // Bright Emerald Arcane Sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        const t = sp.life / sp.maxLife;
        sp.vx *= 1 - 3.2 * dt;
        sp.vy = sp.vy * (1 - 2.6 * dt) - 18 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;

        ctx.globalAlpha = (1 - t) * 0.92;
        ctx.fillStyle = isGold
          ? t < 0.35
            ? '#fef08a'
            : '#ca8a04'
          : t < 0.35
            ? '#d1fae5'
            : '#34d399';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * (1 - t * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerleave', onPointerLeave);
      motionQuery.removeEventListener('change', onMotionChange);
    };
  }, [enabled, isGold]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50"
    />
  );
}
