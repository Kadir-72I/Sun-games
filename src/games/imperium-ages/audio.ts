import { coreAudio } from '../../engine/audio';

export type ImperiumSoundKind =
  | 'coin'
  | 'drum'
  | 'horn'
  | 'fanfare'
  | 'march'
  | 'recruit'
  | 'build'
  | 'peace'
  | 'capture'
  | 'nuke';

class ImperiumAudio {
  private sfxComp: DynamicsCompressorNode | null = null;
  private musicComp: DynamicsCompressorNode | null = null;
  private reverbOut: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private wiredCtx: AudioContext | null = null;

  private schedulerTimer: number | null = null;
  private nextBeatTime = 0;
  private beatStep = 0;
  private warMode = false;
  private lastSfxAt = new Map<string, number>();

  private isMuted(): boolean {
    return coreAudio.getSettings().muted;
  }

  private ensureBuses(): {
    ctx: AudioContext;
    sfx: GainNode;
    music: GainNode;
    reverb: GainNode | null;
  } | null {
    if (this.isMuted()) return null;
    const ctx = coreAudio.ensureContext();
    const coreSfx = coreAudio.getSfxNode();
    const coreMusic = coreAudio.getMusicNode();
    if (!ctx || !coreSfx || !coreMusic) return null;

    if (this.wiredCtx !== ctx || !this.sfxBus || !this.musicBus) {
      this.wiredCtx = ctx;

      const sfxComp = ctx.createDynamicsCompressor();
      sfxComp.threshold.value = -14;
      sfxComp.knee.value = 12;
      sfxComp.ratio.value = 5;
      sfxComp.attack.value = 0.004;
      sfxComp.release.value = 0.14;
      sfxComp.connect(coreSfx);
      this.sfxComp = sfxComp;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.95;
      sfxBus.connect(sfxComp);
      this.sfxBus = sfxBus;

      const musicComp = ctx.createDynamicsCompressor();
      musicComp.threshold.value = -18;
      musicComp.knee.value = 16;
      musicComp.ratio.value = 3;
      musicComp.attack.value = 0.02;
      musicComp.release.value = 0.25;
      musicComp.connect(coreMusic);
      this.musicComp = musicComp;

      const musicBus = ctx.createGain();
      musicBus.gain.value = 0.88;
      musicBus.connect(musicComp);
      this.musicBus = musicBus;

      // Procedural Warm War-Room / Hall Reverb (~1.15s smooth stereo tail)
      try {
        const rate = ctx.sampleRate;
        const len = Math.floor(rate * 1.15);
        const impulse = ctx.createBuffer(2, len, rate);
        for (let ch = 0; ch < 2; ch++) {
          const data = impulse.getChannelData(ch);
          let lp = 0;
          for (let i = 0; i < len; i++) {
            const env = Math.pow(1 - i / len, 2.45);
            const white = Math.random() * 2 - 1;
            lp = lp * 0.72 + white * 0.28;
            data[i] = lp * env * 0.45;
          }
        }
        const conv = ctx.createConvolver();
        conv.buffer = impulse;
        const revOut = ctx.createGain();
        revOut.gain.value = 0.28;
        conv.connect(revOut);
        revOut.connect(sfxComp);

        const revSend = ctx.createGain();
        revSend.gain.value = 0.34;
        revSend.connect(conv);

        this.reverbNode = conv;
        this.reverbSend = revSend;
        this.reverbOut = revOut;
      } catch {
        this.reverbNode = null;
        this.reverbSend = null;
      }
    }

    return {
      ctx,
      sfx: this.sfxBus,
      music: this.musicBus,
      reverb: this.reverbSend,
    };
  }

  private throttle(key: string, minMs: number): boolean {
    const now = performance.now();
    const prev = this.lastSfxAt.get(key) ?? 0;
    if (now - prev < minMs) return false;
    this.lastSfxAt.set(key, now);
    return true;
  }

  setWarMode(inWar: boolean): void {
    if (this.warMode === inWar) return;
    this.warMode = inWar;
    // Align cleanly on next musical phrase boundary without jarring audio pops
    this.beatStep = this.beatStep - (this.beatStep % 4);
  }

  startAmbientMusic(): void {
    if (this.schedulerTimer !== null) return;
    this.beatStep = 0;
    this.nextBeatTime = 0;

    this.schedulerTimer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) {
        this.nextBeatTime = 0;
        return;
      }
      const settings = coreAudio.getSettings();
      if (settings.muted || settings.musicVolume <= 0.005) {
        this.nextBeatTime = 0;
        return;
      }
      const buses = this.ensureBuses();
      if (!buses || buses.ctx.state !== 'running') return;

      const { ctx, music } = buses;
      const now = ctx.currentTime;
      if (this.nextBeatTime < now - 0.1 || this.nextBeatTime === 0) {
        this.nextBeatTime = now + 0.06;
      }

      const lookahead = 0.28;
      while (this.nextBeatTime < now + lookahead) {
        if (this.warMode) {
          this.scheduleWarBeat(ctx, music, this.nextBeatTime, this.beatStep);
          this.nextBeatTime += 60 / 108 / 2; // 8th-note martial pulse (~108 BPM)
        } else {
          this.schedulePeaceBeat(ctx, music, this.nextBeatTime, this.beatStep);
          this.nextBeatTime += 60 / 72; // Quarter-note noble pulse (~72 BPM)
        }
        this.beatStep = (this.beatStep + 1) % 32;
      }
    }, 110);
  }

  stopMusic(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.nextBeatTime = 0;
    for (const n of [
      this.reverbSend,
      this.reverbNode,
      this.reverbOut,
      this.sfxBus,
      this.sfxComp,
      this.musicBus,
      this.musicComp,
    ]) {
      if (!n) continue;
      try {
        n.disconnect();
      } catch {
        // ignore
      }
    }
    this.reverbSend = null;
    this.reverbNode = null;
    this.reverbOut = null;
    this.sfxBus = null;
    this.sfxComp = null;
    this.musicBus = null;
    this.musicComp = null;
    this.wiredCtx = null;
  }

  private schedulePeaceBeat(ctx: AudioContext, out: GainNode, t: number, step: number): void {
    // 4-bar D Dorian grand-strategy chord cycle (8 beats per chord, 32 beats total)
    const chords: number[][] = [
      [73.42, 146.83, 220.0, 261.63, 329.63], // Dm9
      [65.41, 130.81, 196.0, 246.94, 293.66], // Cmaj9
      [58.27, 116.54, 174.61, 220.0, 293.66], // Bbmaj7
      [55.0, 110.0, 164.81, 220.0, 261.63],   // Am7
    ];
    const barIdx = Math.floor(step / 8) % chords.length;
    const beatInBar = step % 8;
    const chord = chords[barIdx];

    // Warm sustained orchestral pad on bar start
    if (beatInBar === 0) {
      const dur = (60 / 72) * 8.1;
      chord.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = i === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        osc.detune.setValueAtTime((i % 2 === 0 ? 1 : -1) * 4, t);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(i === 0 ? 280 : 620, t);
        const peak = i === 0 ? 0.042 : 0.022;
        g.gain.setValueAtTime(0.0008, t);
        g.gain.linearRampToValueAtTime(peak, t + 1.15);
        g.gain.setValueAtTime(peak * 0.85, t + dur - 1.4);
        g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
        osc.connect(lp);
        lp.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + dur + 0.05);
      });
    }

    // Subtle diplomatic harp / plucked note on gentle beats
    if (beatInBar === 0 || beatInBar === 3 || beatInBar === 6) {
      const pick = chord[1 + ((beatInBar + barIdx) % (chord.length - 1))] * 2;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(pick, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(380, t + 0.9);
      g.gain.setValueAtTime(0.0008, t);
      g.gain.linearRampToValueAtTime(0.024, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.15);
      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 1.2);
    }

    // Very soft deep map-room heartbeat pulse on beat 0 & 4
    if (beatInBar === 0 || beatInBar === 4) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(72, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.22);
      g.gain.setValueAtTime(0.036, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.26);
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.28);
    }
  }

  private scheduleWarBeat(ctx: AudioContext, out: GainNode, t: number, step: number): void {
    // 108 BPM 8th-note grid (8 steps per bar, 32 steps = 4 bars in D Phrygian/Minor)
    const bassRoots = [73.42, 73.42, 77.78, 65.41]; // D2, D2, Eb2, C2
    const barIdx = Math.floor(step / 8) % 4;
    const s = step % 8;
    const root = bassRoots[barIdx];

    // 1. Martial Timpani cadence on strong hits (0, 3, 4, 6)
    if (s === 0 || s === 3 || s === 6) {
      const accent = s === 0 ? 1.0 : 0.68;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(s === 0 ? 105 : 88, t);
      osc.frequency.exponentialRampToValueAtTime(44, t + 0.16);
      g.gain.setValueAtTime(0.095 * accent, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.22);
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.24);
    }

    // 2. Frame-drum / field-snare brush on offbeats (2, 4, 7)
    if (s === 2 || s === 4 || s === 7) {
      const noise = coreAudio.getNoiseBuffer();
      if (noise) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(s === 4 ? 1150 : 1650, t);
        bp.Q.value = 1.6;
        const g = ctx.createGain();
        const peak = s === 4 ? 0.045 : 0.024;
        g.gain.setValueAtTime(peak, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.085);
        src.connect(bp);
        bp.connect(g);
        g.connect(out);
        src.start(t, Math.random() * 0.4, 0.095);
      }
    }

    // 3. Driving staccato low cello/brass ostinato
    if (s === 0 || s === 2 || s === 3 || s === 5 || s === 6) {
      const interval = s === 5 ? 1.5 : s === 3 ? 1.0 : 1.0;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(root * interval, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(460, t);
      lp.frequency.exponentialRampToValueAtTime(190, t + 0.18);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(s === 0 ? 0.048 : 0.032, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.21);
      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.23);
    }

    // 4. Tense dark brass/string swell at start of every 2nd bar
    if (s === 0 && (barIdx === 0 || barIdx === 2)) {
      const notes = barIdx === 0 ? [146.83, 220.0, 233.08] : [155.56, 220.0, 293.66];
      const dur = (60 / 108) * 4.2;
      notes.forEach((f) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(520, t);
        g.gain.setValueAtTime(0.0008, t);
        g.gain.linearRampToValueAtTime(0.018, t + 0.45);
        g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
        osc.connect(lp);
        lp.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + dur + 0.04);
      });
    }
  }

  /** Deep layered timpani turn drum */
  playTurnDrum(): void {
    if (!this.throttle('drum', 75)) return;
    const buses = this.ensureBuses();
    if (!buses) return;
    const { ctx, sfx, reverb } = buses;
    const now = ctx.currentTime;

    // Resonant membrane body
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(132, now);
    osc.frequency.exponentialRampToValueAtTime(54, now + 0.22);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(g);
    g.connect(sfx);
    if (reverb) g.connect(reverb);
    osc.start(now);
    osc.stop(now + 0.36);

    // Mallet skin transient
    const noise = coreAudio.getNoiseBuffer();
    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(920, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.14, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(sfx);
      src.start(now, 0, 0.05);
    }
  }

  /** Rhythmic boots + parchment rustle when issuing march orders */
  playMarch(): void {
    if (!this.throttle('march', 70)) return;
    const buses = this.ensureBuses();
    if (!buses) return;
    const { ctx, sfx } = buses;
    const now = ctx.currentTime;
    const noise = coreAudio.getNoiseBuffer();

    // Quick double-step cadence
    [0, 0.085].forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 115 : 96, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.065);
      g.gain.setValueAtTime(idx === 0 ? 0.16 : 0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(g);
      g.connect(sfx);
      osc.start(t);
      osc.stop(t + 0.09);

      if (noise) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(idx === 0 ? 2200 : 1800, t);
        hp.Q.value = 1.4;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.065, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        src.connect(hp);
        hp.connect(ng);
        ng.connect(sfx);
        src.start(t, idx * 0.15, 0.06);
      }
    });
  }

  /** Crisp steel & armor readiness clank when recruiting soldiers */
  playRecruit(): void {
    if (!this.throttle('recruit', 65)) return;
    const buses = this.ensureBuses();
    if (!buses) return;
    const { ctx, sfx, reverb } = buses;
    const now = ctx.currentTime;

    // Metallic blade/armor ring (short static-pitch partials, zero bloop!)
    [1380, 2140, 3260].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * (0.98 + Math.random() * 0.04), now);
      g.gain.setValueAtTime(0.055 / (i + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.09 + i * 0.015);
      osc.connect(g);
      g.connect(sfx);
      if (reverb) g.connect(reverb);
      osc.start(now);
      osc.stop(now + 0.13);
    });

    // Firm boot/gear thud
    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(145, now + 0.02);
    body.frequency.exponentialRampToValueAtTime(62, now + 0.095);
    bg.gain.setValueAtTime(0.14, now + 0.02);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    body.connect(bg);
    bg.connect(sfx);
    body.start(now + 0.02);
    body.stop(now + 0.12);
  }

  /** Grounded stone/timber build thud */
  playBuild(): void {
    if (!this.throttle('build', 65)) return;
    const buses = this.ensureBuses();
    if (!buses) return;
    const { ctx, sfx } = buses;
    const now = ctx.currentTime;
    const noise = coreAudio.getNoiseBuffer();

    [0, 0.075].forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 180 : 240, t);
      osc.frequency.exponentialRampToValueAtTime(75, t + 0.07);
      g.gain.setValueAtTime(idx === 0 ? 0.18 : 0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g);
      g.connect(sfx);
      osc.start(t);
      osc.stop(t + 0.1);

      if (noise) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(idx === 0 ? 880 : 1450, t);
        bp.Q.value = 1.8;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.11, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        src.connect(bp);
        bp.connect(ng);
        ng.connect(sfx);
        src.start(t, idx * 0.2, 0.055);
      }
    });
  }

  /** Warm metallic coin clink */
  playCoin(): void {
    if (!this.throttle('coin', 55)) return;
    const buses = this.ensureBuses();
    if (!buses) return;
    const { ctx, sfx, reverb } = buses;
    const now = ctx.currentTime;
    [1318.5, 1760.0].forEach((f, idx) => {
      const t = now + idx * 0.048;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.085, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
      osc.connect(g);
      g.connect(sfx);
      if (reverb) g.connect(reverb);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  /** Parchment + wax seal stamp + noble chord for diplomacy/peace/laws */
  playPeaceSeal(): void {
    if (!this.throttle('peace', 90)) return;
    const buses = this.ensureBuses();
    if (!buses) return;
    const { ctx, sfx, reverb } = buses;
    const now = ctx.currentTime;
    const noise = coreAudio.getNoiseBuffer();

    // Parchment brush
    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(2600, now);
      hp.Q.value = 1.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.075, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      src.connect(hp);
      hp.connect(ng);
      ng.connect(sfx);
      src.start(now, 0, 0.1);
    }

    // Seal stamp thud
    const stamp = ctx.createOscillator();
    const sg = ctx.createGain();
    stamp.type = 'sine';
    stamp.frequency.setValueAtTime(160, now + 0.06);
    stamp.frequency.exponentialRampToValueAtTime(58, now + 0.15);
    sg.gain.setValueAtTime(0.18, now + 0.06);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    stamp.connect(sg);
    sg.connect(sfx);
    stamp.start(now + 0.06);
    stamp.stop(now + 0.18);

    // Warm confirmation harmonic
    [440, 554.37, 659.25].forEach((f, i) => {
      const t = now + 0.09 + i * 0.035;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
      osc.connect(g);
      g.connect(sfx);
      if (reverb) g.connect(reverb);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  /** Deep resonant war horn + sub impact on war declarations */
  playWarHorn(): void {
    if (!this.throttle('horn', 140)) return;
    const buses = this.ensureBuses();
    if (!buses) return;
    const { ctx, sfx, reverb } = buses;
    const now = ctx.currentTime;

    // Low brass fifth (D2 + A2 + D3) with formant filter sweep
    const voices = [
      { f: 73.42, gain: 0.15, detune: -4 },
      { f: 110.0, gain: 0.12, detune: 5 },
      { f: 146.83, gain: 0.14, detune: 2 },
    ];
    voices.forEach((v) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(v.f * 0.96, now);
      osc.frequency.linearRampToValueAtTime(v.f, now + 0.09);
      osc.frequency.linearRampToValueAtTime(v.f * 0.985, now + 0.95);
      osc.detune.setValueAtTime(v.detune, now);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(320, now);
      lp.frequency.linearRampToValueAtTime(920, now + 0.16);
      lp.frequency.exponentialRampToValueAtTime(420, now + 0.95);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(v.gain, now + 0.09);
      g.gain.setValueAtTime(v.gain * 0.85, now + 0.58);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
      osc.connect(lp);
      lp.connect(g);
      g.connect(sfx);
      if (reverb) g.connect(reverb);
      osc.start(now);
      osc.stop(now + 1.1);
    });

    // Accompanying war drum hit
    const drum = ctx.createOscillator();
    const dg = ctx.createGain();
    drum.type = 'sine';
    drum.frequency.setValueAtTime(110, now);
    drum.frequency.exponentialRampToValueAtTime(38, now + 0.28);
    dg.gain.setValueAtTime(0.24, now);
    dg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    drum.connect(dg);
    dg.connect(sfx);
    drum.start(now);
    drum.stop(now + 0.36);
  }

  /** Layered combat clash (cannon/impact thump + metallic steel + crackle) */
  playBattleClash(): void {
    if (!this.throttle('clash', 85)) return;
    const buses = this.ensureBuses();
    if (!buses) return;
    const { ctx, sfx, reverb } = buses;
    const now = ctx.currentTime;
    const noise = coreAudio.getNoiseBuffer();

    // Artillery / heavy impact body
    const boom = ctx.createOscillator();
    const bg = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(118, now);
    boom.frequency.exponentialRampToValueAtTime(36, now + 0.22);
    bg.gain.setValueAtTime(0.24, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    boom.connect(bg);
    bg.connect(sfx);
    if (reverb) bg.connect(reverb);
    boom.start(now);
    boom.stop(now + 0.28);

    // Gunpowder burst + steel clash
    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1250, now);
      bp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(sfx);
      if (reverb) ng.connect(reverb);
      src.start(now, 0, 0.24);
    }

    // Brief steel ring
    [1640, 2490].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + 0.03);
      g.gain.setValueAtTime(0.045 / (i + 1), now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.14);
      osc.connect(g);
      g.connect(sfx);
      osc.start(now + 0.03);
      osc.stop(now + 0.16);
    });
  }

  /** Bold conquest strike when capturing an enemy city */
  playCapture(): void {
    if (!this.throttle('capture', 100)) return;
    const buses = this.ensureBuses();
    if (!buses) return;
    const { ctx, sfx, reverb } = buses;
    const now = ctx.currentTime;

    this.playTurnDrum();
    [293.66, 369.99, 440.0].forEach((f, i) => {
      const t = now + 0.05 + i * 0.065;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.085, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(lp);
      lp.connect(g);
      g.connect(sfx);
      if (reverb) g.connect(reverb);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  /** Heavy sub-bass shockwave + roaring fallout decay for nuclear strikes */
  playNuke(): void {
    if (!this.throttle('nuke', 250)) return;
    const buses = this.ensureBuses();
    if (!buses) return;
    const { ctx, sfx, reverb } = buses;
    const now = ctx.currentTime;
    const noise = coreAudio.getNoiseBuffer();

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(86, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.95);
    sg.gain.setValueAtTime(0.38, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 1.35);
    sub.connect(sg);
    sg.connect(sfx);
    sub.start(now);
    sub.stop(now + 1.4);

    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 1.35);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.32, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(sfx);
      if (reverb) ng.connect(reverb);
      src.start(now, 0, 1.5);
    }
  }

  /** Noble imperial fanfare */
  playFanfare(): void {
    if (!this.throttle('fanfare', 140)) return;
    const buses = this.ensureBuses();
    if (!buses) return;
    const { ctx, sfx, reverb } = buses;
    const now = ctx.currentTime;
    [293.66, 369.99, 440.0, 587.33].forEach((f, i) => {
      const t = now + i * 0.08;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = i === 3 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1350, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(i === 3 ? 0.11 : 0.095, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + (i === 3 ? 0.58 : 0.32));
      osc.connect(lp);
      lp.connect(g);
      g.connect(sfx);
      if (reverb) g.connect(reverb);
      osc.start(t);
      osc.stop(t + 0.62);
    });
  }
}

export const imperiumAudio = new ImperiumAudio();
