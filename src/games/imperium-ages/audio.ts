import { coreAudio } from '../../engine/audio';

class ImperiumAudio {
  private musicTimer: number | null = null;
  private step = 0;

  startAmbientMusic(): void {
    if (this.musicTimer !== null) return;
    this.step = 0;
    // Noble orchestral-style slow harmonic progression (D minor / Dorian)
    const chords = [
      [146.83, 220.0, 293.66, 349.23],
      [130.81, 196.0, 261.63, 329.63],
      [116.54, 174.61, 233.08, 293.66],
      [110.0, 164.81, 220.0, 277.18],
    ];

    this.musicTimer = window.setInterval(() => {
      try {
        const ctx = coreAudio.ensureContext();
        const out = coreAudio.getMusicNode();
        if (!ctx || !out || ctx.state !== 'running') return;
        const now = ctx.currentTime;
        const chord = chords[this.step % chords.length];
        this.step++;

        chord.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const lp = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          osc.type = i === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, now);
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(680, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(i === 0 ? 0.065 : 0.032, now + 0.65);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 2.9);
          osc.connect(lp);
          lp.connect(gain);
          gain.connect(out);
          osc.start(now);
          osc.stop(now + 2.95);
        });
      } catch {
        // ignore audio errors
      }
    }, 3000);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  playTurnDrum(): void {
    try {
      const ctx = coreAudio.ensureContext();
      const out = coreAudio.getSfxNode();
      if (!ctx || !out) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.17);
    } catch {
      // ignore
    }
  }

  playCoin(): void {
    try {
      const ctx = coreAudio.ensureContext();
      const out = coreAudio.getSfxNode();
      if (!ctx || !out) return;
      const now = ctx.currentTime;
      [880, 1174.66].forEach((f, idx) => {
        const t = now + idx * 0.045;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.1, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.13);
      });
    } catch {
      // ignore
    }
  }

  playWarHorn(): void {
    try {
      const ctx = coreAudio.ensureContext();
      const out = coreAudio.getSfxNode();
      if (!ctx || !out) return;
      const now = ctx.currentTime;
      [146.83, 220.0].forEach((f) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.linearRampToValueAtTime(f * 0.96, now + 0.65);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(520, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.14, now + 0.07);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
        osc.connect(lp);
        lp.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.75);
      });
    } catch {
      // ignore
    }
  }

  playBattleClash(): void {
    try {
      const ctx = coreAudio.ensureContext();
      const out = coreAudio.getSfxNode();
      const noise = coreAudio.getNoiseBuffer();
      if (!ctx || !out || !noise) return;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600, now);
      bp.Q.value = 2.5;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      src.start(now);
      src.stop(now + 0.15);
    } catch {
      // ignore
    }
  }

  playFanfare(): void {
    try {
      const ctx = coreAudio.ensureContext();
      const out = coreAudio.getSfxNode();
      if (!ctx || !out) return;
      const now = ctx.currentTime;
      [392, 493.88, 587.33, 783.99].forEach((f, i) => {
        const t = now + i * 0.075;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.13, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.38);
      });
    } catch {
      // ignore
    }
  }
}

export const imperiumAudio = new ImperiumAudio();
