import type * as THREE from 'three';

export type GpuTier = 'low' | 'medium' | 'high';

let cachedGpuTier: GpuTier | null = null;

/**
 * Detects whether the current machine has a software/integrated/school-lab GPU ('low'),
 * mid-range GPU ('medium'), or dedicated gaming GPU ('high').
 * Only permanently caches when a real WebGL context is provided so early null calls
 * never lock in an inaccurate tier.
 */
export function detectGpuTier(gl: WebGLRenderingContext | WebGL2RenderingContext | null): GpuTier {
  if (cachedGpuTier) return cachedGpuTier;

  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  let rendererStr = '';

  if (gl) {
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
      } else {
        rendererStr = String(gl.getParameter(gl.RENDERER) || '').toLowerCase();
      }
    } catch {
      rendererStr = '';
    }
  }

  const isDedicatedHigh =
    /\b(rtx|gtx\s*(1060|1070|1080|16\d\d|20\d\d)|radeon\s*rx\s*(5\d\d\d|6\d\d\d|7\d\d\d)|arc\s*a[57]\d\d|apple\s*m[234])\b/i.test(
      rendererStr,
    );
  const isLowGpu =
    /\b(swiftshader|llvmpipe|software|microsoft basic|intel(\(r\))?\s*(hd|uhd|gma)|celeron|pentium|mali|adreno\s*[3456]|powervr|vega\s*[368]|radeon\(tm\)\s*graphics|angle.*direct3d9)\b/i.test(
      rendererStr,
    );

  let tier: GpuTier;
  if (isDedicatedHigh && cores >= 6) {
    tier = 'high';
  } else if (isLowGpu || cores <= 4) {
    tier = 'low';
  } else {
    tier = 'medium';
  }

  if (gl) {
    cachedGpuTier = tier;
  }
  return tier;
}

/**
 * Returns a GPU-tier-aware pixel ratio cap for Canvas 2D games so high-DPI
 * integrated/laptop GPUs avoid 4x fill-rate stalls while keeping crisp visuals.
 */
export function getRecommended2dDpr(tier?: GpuTier): number {
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const resolvedTier = tier ?? cachedGpuTier ?? detectGpuTier(null);
  const cap = resolvedTier === 'low' ? 1 : resolvedTier === 'medium' ? 1.35 : 1.75;
  return Math.min(rawDpr, cap);
}

export interface AdaptivePerfOptions {
  renderer: THREE.WebGLRenderer;
  initialDpr: number;
  minDpr?: number;
  maxDpr?: number;
  shadowLights?: THREE.Light[];
  shadowIntervalFrames?: number;
}

/**
 * Live rolling FPS monitor that automatically lowers render resolution (DPR)
 * and disables expensive real-time shadow maps on struggling PCs (e.g. school lab PCs),
 * with hysteresis recovery when FPS stabilizes above 54.
 */
export class AdaptivePerfController {
  private renderer: THREE.WebGLRenderer;
  private currentDpr: number;
  private minDpr: number;
  private maxDpr: number;
  private shadowLights: THREE.Light[];
  private shadowIntervalFrames: number;
  private frameCounter = 0;
  private sampleFrames = 0;
  private sampleTime = 0;
  private highFpsStreak = 0;
  private shadowRecoveryStreak = 0;
  private shadowsAutoDisabled = false;

  constructor(opts: AdaptivePerfOptions) {
    this.renderer = opts.renderer;
    this.currentDpr = opts.initialDpr;
    this.minDpr = opts.minDpr ?? 0.58;
    this.maxDpr = opts.maxDpr ?? opts.initialDpr;
    this.shadowLights = opts.shadowLights ?? [];
    this.shadowIntervalFrames = Math.max(1, opts.shadowIntervalFrames ?? 3);
  }

  setTargetBounds(initialDpr: number, minDpr: number, maxDpr: number): void {
    this.minDpr = minDpr;
    this.maxDpr = maxDpr;
    this.currentDpr = Math.max(minDpr, Math.min(maxDpr, initialDpr));
    this.renderer.setPixelRatio(this.currentDpr);
    this.highFpsStreak = 0;
    this.shadowRecoveryStreak = 0;
  }

  /**
   * Call once per animation frame with frame delta seconds.
   * Also throttles shadowMap updates when shadowMap.autoUpdate === false.
   */
  tick(dt: number): void {
    this.frameCounter += 1;

    // Throttled shadow map refresh (cuts shadow-pass GPU cost by 67-75%!)
    if (
      this.renderer.shadowMap.enabled &&
      !this.renderer.shadowMap.autoUpdate &&
      this.frameCounter % this.shadowIntervalFrames === 0
    ) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    if (dt <= 0 || dt > 0.25) return;
    this.sampleFrames += 1;
    this.sampleTime += dt;

    if (this.sampleTime < 1.35) return;
    const fps = this.sampleFrames / this.sampleTime;
    this.sampleFrames = 0;
    this.sampleTime = 0;

    if (fps < 36) {
      this.highFpsStreak = 0;
      this.shadowRecoveryStreak = 0;
      if (this.currentDpr > this.minDpr + 0.02) {
        this.currentDpr = Math.max(this.minDpr, Math.round((this.currentDpr - 0.14) * 100) / 100);
        this.renderer.setPixelRatio(this.currentDpr);
      } else if (this.renderer.shadowMap.enabled && !this.shadowsAutoDisabled) {
        this.shadowsAutoDisabled = true;
        this.renderer.shadowMap.enabled = false;
        for (const l of this.shadowLights) l.castShadow = false;
      }
    } else if (fps >= 54) {
      if (this.currentDpr < this.maxDpr - 0.02) {
        this.highFpsStreak += 1;
        this.shadowRecoveryStreak = 0;
        if (this.highFpsStreak >= 2) {
          this.highFpsStreak = 0;
          this.currentDpr = Math.min(this.maxDpr, Math.round((this.currentDpr + 0.08) * 100) / 100);
          this.renderer.setPixelRatio(this.currentDpr);
        }
      } else if (this.shadowsAutoDisabled) {
        // Hysteresis shadow recovery: only restore after sustained >54 FPS (~5.4s) at max DPR
        this.shadowRecoveryStreak += 1;
        if (this.shadowRecoveryStreak >= 4) {
          this.shadowRecoveryStreak = 0;
          this.shadowsAutoDisabled = false;
          this.renderer.shadowMap.enabled = true;
          this.renderer.shadowMap.needsUpdate = true;
          for (const l of this.shadowLights) l.castShadow = true;
        }
      }
    } else {
      this.highFpsStreak = 0;
      this.shadowRecoveryStreak = 0;
    }
  }
}
