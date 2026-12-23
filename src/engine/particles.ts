import { easeOutBack, easeOutCubic, randRange, TAU } from './math';

export type ParticleShape = 'circle' | 'spark' | 'diamond' | 'ring';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  life: number;
  maxLife: number;
  color: string;
  alpha: number;
  drag: number;
  shape: ParticleShape;
  additive: boolean;
  rotation: number;
  vRot: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  isCrit: boolean;
}

export interface Afterimage {
  x: number;
  y: number;
  radius: number;
  angle: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface LightningArc {
  points: { x: number; y: number }[];
  color: string;
  life: number;
  maxLife: number;
  width: number;
}

export class VFXSystem {
  particles: Particle[] = [];
  shockwaves: Shockwave[] = [];
  texts: FloatingText[] = [];
  afterimages: Afterimage[] = [];
  arcs: LightningArc[] = [];
  private readonly maxParticles = 650;

  clear(): void {
    this.particles.length = 0;
    this.shockwaves.length = 0;
    this.texts.length = 0;
    this.afterimages.length = 0;
    this.arcs.length = 0;
  }

  emit(p: Partial<Particle> & { x: number; y: number }): void {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }
    const maxLife = p.maxLife ?? randRange(0.25, 0.55);
    this.particles.push({
      x: p.x,
      y: p.y,
      vx: p.vx ?? 0,
      vy: p.vy ?? 0,
      size: p.size ?? 4,
      endSize: p.endSize ?? 0,
      life: maxLife,
      maxLife,
      color: p.color ?? '#fbbf24',
      alpha: p.alpha ?? 1,
      drag: p.drag ?? 3.5,
      shape: p.shape ?? 'circle',
      additive: p.additive ?? true,
      rotation: p.rotation ?? Math.random() * TAU,
      vRot: p.vRot ?? randRange(-5, 5),
    });
  }

  burst(
    x: number,
    y: number,
    count: number,
    options: {
      color?: string | string[];
      speedMin?: number;
      speedMax?: number;
      sizeMin?: number;
      sizeMax?: number;
      lifeMin?: number;
      lifeMax?: number;
      shape?: ParticleShape;
      drag?: number;
      additive?: boolean;
      angleCenter?: number;
      angleSpread?: number;
    } = {},
  ): void {
    const colors = Array.isArray(options.color)
      ? options.color
      : [options.color ?? '#fbbf24'];
    const speedMin = options.speedMin ?? 55;
    const speedMax = options.speedMax ?? 220;
    const sizeMin = options.sizeMin ?? 2.5;
    const sizeMax = options.sizeMax ?? 6;
    const lifeMin = options.lifeMin ?? 0.22;
    const lifeMax = options.lifeMax ?? 0.55;
    const spread = options.angleSpread ?? TAU;
    const center = options.angleCenter ?? 0;

    for (let i = 0; i < count; i++) {
      const angle =
        spread >= TAU
          ? Math.random() * TAU
          : center + randRange(-spread * 0.5, spread * 0.5);
      const speed = randRange(speedMin, speedMax);
      const color = colors[Math.floor(Math.random() * colors.length)];
      this.emit({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: randRange(sizeMin, sizeMax),
        endSize: 0,
        maxLife: randRange(lifeMin, lifeMax),
        color,
        shape: options.shape ?? 'spark',
        drag: options.drag ?? 3.8,
        additive: options.additive ?? true,
        rotation: angle,
      });
    }
  }

  shockwave(
    x: number,
    y: number,
    maxRadius: number,
    color = '#fbbf24',
    maxLife = 0.38,
    lineWidth = 4,
  ): void {
    if (this.shockwaves.length >= 65) this.shockwaves.shift();
    const safeMax = Math.max(4, maxRadius);
    this.shockwaves.push({
      x,
      y,
      radius: safeMax * 0.12,
      maxRadius: safeMax,
      life: maxLife,
      maxLife,
      color,
      lineWidth,
    });
  }

  floatingText(
    x: number,
    y: number,
    text: string,
    color = '#fef3c7',
    isCrit = false,
    size?: number,
  ): void {
    if (this.texts.length > 90) this.texts.shift();
    this.texts.push({
      x: x + randRange(-12, 12),
      y: y + randRange(-10, 4),
      vy: isCrit ? -85 : -58,
      text,
      color,
      size: size ?? (isCrit ? 20 : 14),
      life: isCrit ? 0.85 : 0.65,
      maxLife: isCrit ? 0.85 : 0.65,
      isCrit,
    });
  }

  afterimage(x: number, y: number, radius: number, angle: number, color: string, maxLife = 0.24): void {
    if (this.afterimages.length >= 70) this.afterimages.shift();
    this.afterimages.push({ x, y, radius: Math.max(2, radius), angle, color, life: maxLife, maxLife });
  }

  lightning(x1: number, y1: number, x2: number, y2: number, color = '#fde047', width = 2.5): void {
    if (this.arcs.length >= 40) this.arcs.shift();
    const segments = 6;
    const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const jitter = randRange(-18, 18);
      pts.push({
        x: x1 + dx * t + nx * jitter,
        y: y1 + dy * t + ny * jitter,
      });
    }
    pts.push({ x: x2, y: y2 });
    this.arcs.push({ points: pts, color, life: 0.16, maxLife: 0.16, width });
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      const dragFactor = Math.exp(-p.drag * dt);
      p.vx *= dragFactor;
      p.vy *= dragFactor;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = 1 - s.life / s.maxLife;
      s.radius = s.maxRadius * easeOutCubic(t);
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const f = this.texts[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.texts.splice(i, 1);
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= Math.exp(-3.2 * dt);
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.afterimages.splice(i, 1);
      }
    }

    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const arc = this.arcs[i];
      arc.life -= dt;
      if (arc.life <= 0) {
        this.arcs.splice(i, 1);
      }
    }
  }

  renderAfterimages(ctx: CanvasRenderingContext2D): void {
    if (this.afterimages.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const a of this.afterimages) {
      const ratio = a.life / a.maxLife;
      ctx.globalAlpha = ratio * 0.45;
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.radius * (0.75 + 0.25 * ratio), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  renderEffects(ctx: CanvasRenderingContext2D): void {
    // Shockwaves
    if (this.shockwaves.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of this.shockwaves) {
        const ratio = Math.max(0, s.life / Math.max(0.01, s.maxLife));
        const rad = Math.max(0.5, s.radius);
        ctx.globalAlpha = ratio * 0.85;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = Math.max(1, s.lineWidth * ratio);
        ctx.beginPath();
        ctx.arc(s.x, s.y, rad, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Lightning arcs
    if (this.arcs.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const arc of this.arcs) {
        const ratio = arc.life / arc.maxLife;
        ctx.globalAlpha = ratio;
        ctx.strokeStyle = arc.color;
        ctx.lineWidth = arc.width * (0.6 + ratio * 0.8);
        ctx.beginPath();
        for (let i = 0; i < arc.points.length; i++) {
          const pt = arc.points[i];
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();

        // White core
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, arc.width * 0.45 * ratio);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Particles
    if (this.particles.length > 0) {
      ctx.save();
      let currentAdditive = false;
      for (const p of this.particles) {
        if (p.additive !== currentAdditive) {
          currentAdditive = p.additive;
          ctx.globalCompositeOperation = currentAdditive ? 'lighter' : 'source-over';
        }
        const ratio = p.life / p.maxLife;
        const size = p.endSize + (p.size - p.endSize) * ratio;
        if (size <= 0.2) continue;

        ctx.globalAlpha = p.alpha * ratio;
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, size, 0, TAU);
          ctx.fill();
        } else if (p.shape === 'spark') {
          const speedAngle = Math.atan2(p.vy, p.vx);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(speedAngle);
          ctx.beginPath();
          ctx.ellipse(0, 0, size * 2.2, size * 0.55, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        } else if (p.shape === 'diamond') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.beginPath();
          ctx.moveTo(0, -size * 1.4);
          ctx.lineTo(size * 0.8, 0);
          ctx.lineTo(0, size * 1.4);
          ctx.lineTo(-size * 0.8, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else if (p.shape === 'ring') {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(p.x, p.y, size * 1.6, 0, TAU);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Floating Damage Numbers
    if (this.texts.length > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const f of this.texts) {
        const elapsed = 1 - f.life / f.maxLife;
        const popScale = elapsed < 0.2 ? easeOutBack(elapsed / 0.2) : 1;
        const alpha = f.life < 0.25 ? f.life / 0.25 : 1;
        ctx.globalAlpha = alpha;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.scale(popScale, popScale);
        ctx.font = `${f.isCrit ? '800' : '700'} ${f.size}px "JetBrains Mono", monospace`;
        ctx.lineWidth = f.isCrit ? 4 : 3;
        ctx.strokeStyle = 'rgba(8, 7, 13, 0.88)';
        ctx.strokeText(f.text, 0, 0);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }
  }
}
