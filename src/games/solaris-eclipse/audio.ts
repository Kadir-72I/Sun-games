import { coreAudio } from '../../engine/audio';
import type { BiomeId } from './types';

type MusicMode = 'menu' | BiomeId | 'boss' | 'none';

class SolarisAudio {
  private musicTimer: number | null = null;
  private step = 0;
  private mode: MusicMode = 'none';
  private lastHitSfxAt = 0;
  private lastXpSfxAt = 0;

  setMusicMode(mode: MusicMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.stopMusicLoop();
    if (mode !== 'none') {
      this.startMusicLoop(mode);
    }
  }

  stopAll(): void {
    this.mode = 'none';
    this.stopMusicLoop();
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private startMusicLoop(mode: MusicMode): void {
    this.step = 0;
    const tempoMs =
      mode === 'boss'
        ? 145
        : mode === 'magma'
          ? 158
          : mode === 'void'
            ? 162
            : mode === 'citadel'
              ? 165
              : mode === 'desert'
                ? 175
                : mode === 'menu'
                  ? 280
                  : 195;

    const scales: Record<Exclude<MusicMode, 'none'>, number[]> = {
      menu: [146.83, 174.61, 220.0, 261.63, 293.66, 329.63, 440.0],
      temple: [146.83, 164.81, 174.61, 220.0, 233.08, 277.18, 293.66, 349.23],
      desert: [146.83, 155.56, 185.0, 220.0, 233.08, 277.18, 293.66, 311.13],
      citadel: [130.81, 138.59, 164.81, 196.0, 207.65, 246.94, 261.63, 311.13],
      magma: [123.47, 138.59, 146.83, 185.0, 196.0, 220.0, 246.94, 293.66],
      void: [164.81, 196.0, 220.0, 246.94, 293.66, 329.63, 392.0, 440.0],
      endless: [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23, 392.0],
      boss: [110.0, 116.54, 138.59, 164.81, 174.61, 220.0, 233.08, 277.18],
    };

    const arpPattern =
      mode === 'boss' || mode === 'magma'
        ? [0, 3, 2, 5, 1, 4, 6, 3, 0, 5, 4, 7, 2, 5, 3, 1]
        : [0, 2, 4, 3, 5, 3, 2, 1, 0, 3, 5, 6, 4, 2, 3, 1];

    const scale = scales[mode === 'none' ? 'temple' : mode];

    this.musicTimer = window.setInterval(() => {
      try {
        const ctx = coreAudio.ensureContext();
        const out = coreAudio.getMusicNode();
        if (!ctx || !out || ctx.state !== 'running') return;
        const now = ctx.currentTime;
        const s = this.step++;

        if (s % 8 === 0) {
          const bassIdx = s % 16 === 0 ? 0 : mode === 'boss' ? 1 : 3;
          const freq = scale[bassIdx] * 0.5;
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          osc.type = mode === 'boss' || mode === 'magma' ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(freq, now);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(mode === 'boss' ? 320 : 230, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(mode === 'menu' ? 0.14 : 0.18, now + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.001, now + (tempoMs * 7.5) / 1000);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(out);
          osc.start(now);
          osc.stop(now + (tempoMs * 7.8) / 1000);
        }

        if (mode !== 'menu' || s % 2 === 0) {
          const idx = arpPattern[s % arpPattern.length] % scale.length;
          const freq = scale[idx] * (s % 16 >= 12 ? 2 : 1);
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          osc.type = mode === 'boss' ? 'sawtooth' : 'sine';
          osc.frequency.setValueAtTime(freq, now);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(mode === 'boss' ? 1400 : 1150, now);
          filter.frequency.exponentialRampToValueAtTime(320, now + 0.28);

          const peak = mode === 'menu' ? 0.065 : mode === 'boss' ? 0.085 : 0.07;
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(peak, now + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(out);
          osc.start(now);
          osc.stop(now + 0.36);
        }

        if (mode !== 'menu' && (s % 4 === 0 || (mode === 'boss' && s % 2 === 0))) {
          const kick = ctx.createOscillator();
          const kg = ctx.createGain();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(s % 4 === 0 ? 115 : 85, now);
          kick.frequency.exponentialRampToValueAtTime(34, now + 0.11);
          kg.gain.setValueAtTime(s % 4 === 0 ? 0.16 : 0.08, now);
          kg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
          kick.connect(kg);
          kg.connect(out);
          kick.start(now);
          kick.stop(now + 0.13);
        }
      } catch {
        // Ignore audio synthesis errors on interrupted devices
      }
    }, tempoMs);
  }

  private safeSfx(fn: (ctx: AudioContext, out: GainNode, now: number) => void): void {
    try {
      const ctx = coreAudio.ensureContext();
      const out = coreAudio.getSfxNode();
      if (!ctx || !out || ctx.state !== 'running') return;
      fn(ctx, out, ctx.currentTime);
    } catch {
      // Ignore WebAudio errors on suspended/unplugged audio devices
    }
  }

  playSlash(): void {
    this.safeSfx((ctx, out, now) => {
      const noise = coreAudio.getNoiseBuffer();
      if (!noise) return;

      const src = ctx.createBufferSource();
      src.buffer = noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(360, now + 0.12);
      bp.Q.value = 1.8;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      src.start(now);
      src.stop(now + 0.14);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.1);
      og.gain.setValueAtTime(0.09, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(og);
      og.connect(out);
      osc.start(now);
      osc.stop(now + 0.12);
    });
  }

  playShoot(pitch = 720): void {
    this.safeSfx((ctx, out, now) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(pitch + (Math.random() - 0.5) * 80, now);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.35, now + 0.085);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.095);
    });
  }

  playHit(isCrit = false): void {
    const nowMs = performance.now();
    if (nowMs - this.lastHitSfxAt < 38) return;
    this.lastHitSfxAt = nowMs;

    this.safeSfx((ctx, out, now) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isCrit ? 'square' : 'triangle';
      const base = isCrit ? 660 : 280 + Math.random() * 70;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(isCrit ? 1200 : 110, now + 0.065);
      gain.gain.setValueAtTime(isCrit ? 0.12 : 0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.08);
    });
  }

  playDash(): void {
    this.safeSfx((ctx, out, now) => {
      const noise = coreAudio.getNoiseBuffer();
      if (!noise) return;

      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(2600, now + 0.14);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.start(now);
      src.stop(now + 0.17);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.13);
      og.gain.setValueAtTime(0.1, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(og);
      og.connect(out);
      osc.start(now);
      osc.stop(now + 0.15);
    });
  }

  playExplosion(heavy = false): void {
    this.safeSfx((ctx, out, now) => {
      const noise = coreAudio.getNoiseBuffer();
      if (!noise) return;
      const dur = heavy ? 0.45 : 0.26;

      const src = ctx.createBufferSource();
      src.buffer = noise;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(heavy ? 620 : 900, now);
      lp.frequency.exponentialRampToValueAtTime(90, now + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(heavy ? 0.28 : 0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      src.start(now);
      src.stop(now + dur + 0.02);

      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(heavy ? 120 : 150, now);
      sub.frequency.exponentialRampToValueAtTime(32, now + dur);
      sg.gain.setValueAtTime(heavy ? 0.25 : 0.15, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + dur);
      sub.connect(sg);
      sg.connect(out);
      sub.start(now);
      sub.stop(now + dur + 0.02);
    });
  }

  playLightning(): void {
    this.safeSfx((ctx, out, now) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1350, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.11);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.13);
    });
  }

  playXpPickup(comboPitch = 0): void {
    const nowMs = performance.now();
    if (nowMs - this.lastXpSfxAt < 45) return;
    this.lastXpSfxAt = nowMs;

    this.safeSfx((ctx, out, now) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const base = 740 + Math.min(480, comboPitch * 18);
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.25, now + 0.06);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.08);
    });
  }

  playLevelUp(): void {
    this.safeSfx((ctx, out, now) => {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((freq, i) => {
        const t = now + i * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.34);
      });
    });
  }

  playDivineFanfare(): void {
    this.safeSfx((ctx, out, now) => {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((freq, i) => {
        const t = now + i * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.58);
      });
    });
  }

  playPlayerHurt(): void {
    this.safeSfx((ctx, out, now) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.18);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.21);
    });
  }

  playBossRoar(): void {
    this.safeSfx((ctx, out, now) => {
      [95, 142.5, 190].forEach((freq) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * 1.15, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + 0.85);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(650, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.14, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
        osc.connect(lp);
        lp.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.92);
      });
    });
  }

  playVictory(): void {
    this.safeSfx((ctx, out, now) => {
      const chord = [293.66, 369.99, 440, 587.33, 739.99];
      chord.forEach((f, idx) => {
        const t = now + idx * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.68);
      });
    });
  }
}

export const solarisAudio = new SolarisAudio();
