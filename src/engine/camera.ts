import { clamp, damp, randRange } from './math';

export class Camera2D {
  x = 0;
  y = 0;
  zoom = 1;
  targetZoom = 1;
  trauma = 0;
  shakeX = 0;
  shakeY = 0;
  shakeAngle = 0;
  hitStopTimer = 0;
  flashAlpha = 0;
  flashColor = '#fbbf24';

  reset(x = 0, y = 0, zoom = 1): void {
    this.x = x;
    this.y = y;
    this.zoom = zoom;
    this.targetZoom = zoom;
    this.trauma = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.shakeAngle = 0;
    this.hitStopTimer = 0;
    this.flashAlpha = 0;
  }

  addTrauma(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  triggerHitStop(duration: number): void {
    this.hitStopTimer = Math.max(this.hitStopTimer, duration);
  }

  triggerFlash(color: string, alpha = 0.25): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  /** Returns true if simulation should advance this frame (false during hit-stop) */
  consumeHitStop(rawDt: number): boolean {
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      this.updateShake(rawDt);
      return false;
    }
    return true;
  }

  update(targetX: number, targetY: number, dt: number, followLambda = 9): void {
    this.x = damp(this.x, targetX, followLambda, dt);
    this.y = damp(this.y, targetY, followLambda, dt);
    this.zoom = damp(this.zoom, this.targetZoom, 6, dt);
    this.updateShake(dt);
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.8);
    }
  }

  private updateShake(dt: number): void {
    if (this.trauma > 0) {
      const shake = this.trauma * this.trauma;
      const maxOffset = 22;
      this.shakeX = randRange(-1, 1) * maxOffset * shake;
      this.shakeY = randRange(-1, 1) * maxOffset * shake;
      this.shakeAngle = randRange(-1, 1) * 0.018 * shake;
      this.trauma = Math.max(0, this.trauma - dt * 2.1);
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
      this.shakeAngle = 0;
    }
  }

  applyTransform(ctx: CanvasRenderingContext2D, viewW: number, viewH: number): void {
    ctx.translate(viewW * 0.5 + this.shakeX, viewH * 0.5 + this.shakeY);
    if (this.shakeAngle !== 0) {
      ctx.rotate(this.shakeAngle);
    }
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.x, -this.y);
  }

  screenToWorld(sx: number, sy: number, viewW: number, viewH: number): { x: number; y: number } {
    return {
      x: (sx - viewW * 0.5) / this.zoom + this.x,
      y: (sy - viewH * 0.5) / this.zoom + this.y,
    };
  }
}
