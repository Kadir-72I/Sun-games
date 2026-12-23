import type { WeaponId } from './types';

class StrikeAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private volume = 0.78;

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
  }

  private ensure(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuf && this.ctx) {
      const len = this.ctx.sampleRate * 1.2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    return this.ctx;
  }

  private gainAt(distM: number, base: number): number {
    const atten = 1 / (1 + distM * 0.065);
    return Math.max(0.01, base * atten * this.volume);
  }

  playShot(weaponId: WeaponId, distM = 0): void {
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuf || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const g = this.gainAt(distM, 0.75);

    if (weaponId === 'knife') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(2200, t);
      filt.frequency.exponentialRampToValueAtTime(650, t + 0.12);
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(g * 0.35, t);
      gn.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      src.connect(filt).connect(gn).connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.14);
      return;
    }

    const suppressed = weaponId === 'm4a1s' || weaponId === 'usps';
    const isAwp = weaponId === 'awp';
    const isAk = weaponId === 'ak47';
    const isDeagle = weaponId === 'deagle';
    const isNova = weaponId === 'nova';

    // 1. Percussive low-mid punch oscillator
    const osc = ctx.createOscillator();
    osc.type = isAwp || isAk || isDeagle ? 'sawtooth' : 'triangle';
    const fStart = isAwp ? 170 : isAk ? 210 : isDeagle ? 240 : suppressed ? 320 : 280;
    const dur = isAwp ? 0.34 : isNova ? 0.24 : suppressed ? 0.09 : 0.16;
    osc.frequency.setValueAtTime(fStart, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + dur);

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(g * (suppressed ? 0.28 : isAwp ? 0.95 : 0.65), t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(oGain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);

    // 2. Crack / gunpowder noise transient
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = suppressed ? 'highpass' : 'bandpass';
    filt.frequency.setValueAtTime(suppressed ? 2400 : isAwp ? 900 : isAk ? 1150 : 1600, t);
    filt.Q.value = suppressed ? 0.7 : 0.9;

    const nGain = ctx.createGain();
    const nDur = isAwp ? 0.42 : isNova ? 0.28 : suppressed ? 0.08 : 0.18;
    nGain.gain.setValueAtTime(g * (suppressed ? 0.24 : isAwp ? 1.0 : 0.75), t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + nDur);
    src.connect(filt).connect(nGain).connect(ctx.destination);
    src.start(t);
    src.stop(t + nDur + 0.02);

    // 3. AWP iconic bolt cycle click-clack!
    if (isAwp && distM < 4) {
      this.playClick(0.32, 0.22, 920);
      this.playClick(0.54, 0.24, 1280);
    }
  }

  private playClick(delaySec: number, gain: number, freq: number): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, t + 0.045);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(gain * this.volume, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(gn).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  playHeadshotDink(): void {
    const ctx = this.ensure();
    if (!ctx || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    // Iconic metallic CS2 helmet "GUSH / DINK"!
    for (const freq of [1950, 2940, 4120]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.78, t + 0.11);
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(0.24 * this.volume, t);
      gn.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gn).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    }
  }

  playFootstep(distM = 0): void {
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuf || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 520;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(this.gainAt(distM, 0.22), t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    src.connect(filt).connect(gn).connect(ctx.destination);
    src.start(t);
    src.stop(t + 0.08);
  }

  playExplosion(distM = 0): void {
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuf || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const g = this.gainAt(distM, 1.0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(520, t);
    filt.frequency.exponentialRampToValueAtTime(75, t + 0.85);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(g, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    src.connect(filt).connect(gn).connect(ctx.destination);
    src.start(t);
    src.stop(t + 0.95);
  }

  playFlashRing(): void {
    const ctx = this.ensure();
    if (!ctx || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 3950;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.20 * this.volume, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
    osc.connect(gn).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 1.85);
  }

  playSmokeHiss(distM = 0): void {
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuf || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1800;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(this.gainAt(distM, 0.32), t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
    src.connect(filt).connect(gn).connect(ctx.destination);
    src.start(t);
    src.stop(t + 0.8);
  }

  playC4Beep(distM = 0): void {
    const ctx = this.ensure();
    if (!ctx || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 3100;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(this.gainAt(distM, 0.26), t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(gn).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  playUiClick(): void {
    this.playClick(0, 0.18, 1100);
  }
}

export const strikeAudio = new StrikeAudioEngine();
