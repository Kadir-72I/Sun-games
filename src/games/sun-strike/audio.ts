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
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuf && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 1.4);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    return this.ctx;
  }

  private gainAt(distM: number, base: number): number {
    const atten = 1 / (1 + distM * 0.058);
    return Math.max(0.012, base * atten * this.volume);
  }

  /**
   * Multi-layered CS2 Weapon Audio:
   * 1) Sub-bass chest thump (45..160 Hz)
   * 2) Supersonic muzzle crack transient (filtered white noise + crisp attack)
   * 3) Mechanical bolt/chamber clack (close-range tactile realism)
   * 4) Dust II sandstone canyon slapback echo tail (95ms delayed filtered reflection)
   */
  playShot(weaponId: WeaponId, distM = 0, forceSuppressed?: boolean): void {
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuf || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const g = this.gainAt(distM, 0.84);

    if (weaponId === 'knife') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(2800, t);
      filt.frequency.exponentialRampToValueAtTime(520, t + 0.13);
      filt.Q.value = 1.6;
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(g * 0.42, t);
      gn.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      src.connect(filt).connect(gn).connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.15);
      return;
    }

    const suppressed = forceSuppressed !== undefined ? forceSuppressed : (weaponId === 'm4a1s' || weaponId === 'usps');
    const isAwp = weaponId === 'awp';
    const isAk = weaponId === 'ak47';
    const isDeagle = weaponId === 'deagle';
    const isNova = weaponId === 'nova';
    const isSmg = weaponId === 'mp9' || weaponId === 'mac10';

    // Layer 1: Sub-bass punch / barrel boom
    const osc = ctx.createOscillator();
    osc.type = isAwp || isAk || isDeagle ? 'sawtooth' : isNova ? 'square' : 'triangle';
    const fStart = isAwp ? 155 : isAk ? 195 : isDeagle ? 235 : isNova ? 175 : suppressed ? 310 : isSmg ? 290 : 250;
    const dur = isAwp ? 0.38 : isNova ? 0.28 : isDeagle ? 0.24 : suppressed ? 0.085 : 0.17;
    osc.frequency.setValueAtTime(fStart, t);
    osc.frequency.exponentialRampToValueAtTime(isAwp ? 28 : 38, t + dur);

    const lowFilt = ctx.createBiquadFilter();
    lowFilt.type = 'lowpass';
    lowFilt.frequency.setValueAtTime(isAwp ? 620 : suppressed ? 900 : 1200, t);

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(g * (suppressed ? 0.24 : isAwp ? 1.0 : isAk || isDeagle ? 0.78 : 0.62), t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(lowFilt).connect(oGain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);

    // Layer 2: Crisp muzzle blast & supersonic crack
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = suppressed ? 'highpass' : 'bandpass';
    filt.frequency.setValueAtTime(
      suppressed ? 2650 : isAwp ? 780 : isAk ? 1180 : isDeagle ? 1380 : isNova ? 860 : 1750,
      t,
    );
    filt.frequency.exponentialRampToValueAtTime(suppressed ? 1800 : 380, t + (isAwp ? 0.44 : 0.19));
    filt.Q.value = suppressed ? 0.65 : isAk ? 0.82 : 0.95;

    const nGain = ctx.createGain();
    const nDur = isAwp ? 0.46 : isNova ? 0.30 : isDeagle ? 0.26 : suppressed ? 0.075 : 0.19;
    nGain.gain.setValueAtTime(g * (suppressed ? 0.26 : isAwp ? 1.05 : isAk ? 0.88 : 0.72), t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + nDur);
    src.connect(filt).connect(nGain).connect(ctx.destination);
    src.start(t);
    src.stop(t + nDur + 0.02);

    // Layer 3: Sharp mechanical metallic snap (for local shooter / close shots)
    if (distM < 6) {
      this.playClick(0.012, suppressed ? 0.22 : 0.16, suppressed ? 2450 : isAk ? 1680 : 1950);
    }

    // Layer 4: Dust II Desert Courtyard Echo Tail (for unsuppressed heavy shots!)
    if (!suppressed) {
      const echoDelay = 0.085 + Math.min(0.08, distM * 0.002);
      const echoSrc = ctx.createBufferSource();
      echoSrc.buffer = this.noiseBuf;
      const echoFilt = ctx.createBiquadFilter();
      echoFilt.type = 'bandpass';
      echoFilt.frequency.setValueAtTime(isAwp ? 540 : 720, t + echoDelay);
      echoFilt.Q.value = 1.4;
      const echoDur = isAwp ? 0.55 : isDeagle || isNova ? 0.34 : 0.25;
      const echoGain = ctx.createGain();
      echoGain.gain.setValueAtTime(0.001, t);
      echoGain.gain.setValueAtTime(g * (isAwp ? 0.42 : isAk || isDeagle ? 0.22 : 0.14), t + echoDelay);
      echoGain.gain.exponentialRampToValueAtTime(0.001, t + echoDelay + echoDur);
      echoSrc.connect(echoFilt).connect(echoGain).connect(ctx.destination);
      echoSrc.start(t + echoDelay);
      echoSrc.stop(t + echoDelay + echoDur + 0.02);
    }

    // Layer 5: Iconic mechanical bolt / pump cycle sounds!
    if (isAwp && distM < 5) {
      this.playClick(0.30, 0.24, 960);
      this.playClick(0.50, 0.26, 1340);
      this.playClick(0.64, 0.20, 820);
    } else if (isNova && distM < 5) {
      this.playClick(0.24, 0.24, 720);
      this.playClick(0.40, 0.26, 1080);
    }
  }

  playReload(weaponId: WeaponId): void {
    const ctx = this.ensure();
    if (!ctx || this.volume <= 0.01 || weaponId === 'knife') return;
    // Mag release click -> mag insert thud -> bolt rack metallic snap!
    this.playClick(0.18, 0.20, 1150);
    this.playClick(0.95, 0.25, 620);
    this.playClick(1.48, 0.24, 1480);
    this.playClick(1.64, 0.22, 1820);
  }

  playEquip(): void {
    this.playClick(0.02, 0.14, 1380);
    this.playClick(0.08, 0.11, 980);
  }

  private playClick(delaySec: number, gain: number, freq: number): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.42, t + 0.042);
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = freq * 1.1;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(gain * this.volume, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
    osc.connect(filt).connect(gn).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.052);
  }

  playBodyHit(): void {
    const ctx = this.ensure();
    if (!ctx || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(75, t + 0.055);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.24 * this.volume, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(gn).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  playHeadshotDink(): void {
    const ctx = this.ensure();
    if (!ctx || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    // Iconic metallic CS2 helmet "GUSH + DINK"!
    for (const freq of [1980, 2980, 4260]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.76, t + 0.13);
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(0.28 * this.volume, t);
      gn.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gn).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    }
    this.playBodyHit();
  }

  playKillConfirm(headshot: boolean, streak = 1): void {
    const ctx = this.ensure();
    if (!ctx || this.volume <= 0.01) return;
    const t = ctx.currentTime + 0.02;
    const basePitch = 1 + Math.min(4, Math.max(0, streak - 1)) * 0.12;
    const notes = headshot ? [880 * basePitch, 1320 * basePitch] : [660 * basePitch, 990 * basePitch];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + idx * 0.045);
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(0.18 * this.volume, t + idx * 0.045);
      gn.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.045 + 0.16);
      osc.connect(gn).connect(ctx.destination);
      osc.start(t + idx * 0.045);
      osc.stop(t + idx * 0.045 + 0.17);
    });
  }

  playSilencerToggle(): void {
    this.playClick(0.04, 0.16, 1500);
    this.playClick(0.24, 0.18, 1220);
    this.playClick(0.46, 0.22, 1680);
  }

  playKnifeStab(): void {
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuf || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1400, t);
    filt.frequency.exponentialRampToValueAtTime(240, t + 0.18);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.55 * this.volume, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    src.connect(filt).connect(gn).connect(ctx.destination);
    src.start(t);
    src.stop(t + 0.2);
    this.playBodyHit();
  }

  playBombPlanted(): void {
    [1400, 1680, 1960, 2240].forEach((f, i) => this.playClick(i * 0.07, 0.20, f));
  }

  playBombDefused(): void {
    [880, 1175, 1568].forEach((f, i) => this.playClick(i * 0.09, 0.22, f));
  }

  playFootstep(distM = 0): void {
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuf || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 480 + Math.random() * 140;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(this.gainAt(distM, 0.26), t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    src.connect(filt).connect(gn).connect(ctx.destination);
    src.start(t);
    src.stop(t + 0.085);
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
    filt.frequency.setValueAtTime(560, t);
    filt.frequency.exponentialRampToValueAtTime(68, t + 0.9);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(g, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    src.connect(filt).connect(gn).connect(ctx.destination);
    src.start(t);
    src.stop(t + 1.0);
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
