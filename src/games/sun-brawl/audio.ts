import { coreAudio } from '../../engine/audio';

export type BrawlMusicMode = 'none' | 'lobby' | 'match' | 'match_intense';

class SunBrawlAudio {
  private sfxIn: GainNode | null = null;
  private sfxNodes: AudioNode[] = [];
  private readonly boundUnlockHandler = () => {
    if (this.musicMode === 'none') return;
    const b = this.ensureBuses();
    if (b && this.musicTimer === null) {
      this.nextStepTime = b.ctx.currentTime + 0.06;
      this.stepIndex = 0;
      this.musicTimer = window.setInterval(() => this.schedulerTick(), 40);
    }
  };
  private musicIn: GainNode | null = null;
  private boundCtx: AudioContext | null = null;
  private throttleMap = new Map<string, number>();

  // Dynamic Web Audio Lookahead Music Sequencer
  private musicMode: BrawlMusicMode = 'none';
  private musicTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private unlockBound = false;

  get muted(): boolean {
    return coreAudio.getSettings().muted;
  }

  set muted(val: boolean) {
    if (coreAudio.getSettings().muted !== val) {
      coreAudio.toggleMute();
    }
  }

  toggleMute(): boolean {
    coreAudio.toggleMute();
    return coreAudio.getSettings().muted;
  }

  subscribeMute(cb: (muted: boolean) => void): () => void {
    return coreAudio.subscribe((s) => cb(s.muted));
  }

  private ensureBuses(): { ctx: AudioContext; sfx: GainNode; music: GainNode } | null {
    const ctx = coreAudio.ensureContext();
    const coreSfx = coreAudio.getSfxNode();
    const coreMusic = coreAudio.getMusicNode();
    if (!ctx || !coreSfx || !coreMusic) return null;

    if (this.boundCtx !== ctx || !this.sfxIn || !this.musicIn) {
      this.boundCtx = ctx;

      // Master SFX Limiter + Subtle Short Arcade Arena Depth (36ms slapback)
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-12, ctx.currentTime);
      comp.knee.setValueAtTime(14, ctx.currentTime);
      comp.ratio.setValueAtTime(8, ctx.currentTime);
      comp.attack.setValueAtTime(0.003, ctx.currentTime);
      comp.release.setValueAtTime(0.12, ctx.currentTime);

      const sfxGain = ctx.createGain();
      sfxGain.gain.setValueAtTime(0.92, ctx.currentTime);

      // Subtle arcade room slapback (very dry, zero mud)
      const delay = ctx.createDelay(0.1);
      delay.delayTime.setValueAtTime(0.036, ctx.currentTime);
      const roomFilter = ctx.createBiquadFilter();
      roomFilter.type = 'lowpass';
      roomFilter.frequency.setValueAtTime(1600, ctx.currentTime);
      const wetGain = ctx.createGain();
      wetGain.gain.setValueAtTime(0.11, ctx.currentTime);

      sfxGain.connect(comp);
      sfxGain.connect(delay);
      delay.connect(roomFilter);
      roomFilter.connect(wetGain);
      wetGain.connect(comp);
      comp.connect(coreSfx);

      // Dedicated Music Bus with gentle compression so SFX always punches through
      const mGain = ctx.createGain();
      mGain.gain.setValueAtTime(0.42, ctx.currentTime);
      mGain.connect(coreMusic);

      this.sfxIn = sfxGain;
      this.musicIn = mGain;
      this.sfxNodes = [sfxGain, delay, roomFilter, wetGain, comp, mGain];
    }

    return { ctx, sfx: this.sfxIn, music: this.musicIn };
  }

  private canPlay(key: string, minGapMs: number): boolean {
    if (this.muted) return false;
    const now = performance.now();
    const prev = this.throttleMap.get(key) ?? 0;
    if (now - prev < minGapMs) return false;
    this.throttleMap.set(key, now);
    return true;
  }

  private jitter(amount = 0.05): number {
    return 1 + (Math.random() * 2 - 1) * amount;
  }

  private playNoise(
    ctx: AudioContext,
    dest: AudioNode,
    t: number,
    dur: number,
    vol: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q = 1.2,
  ): void {
    const buf = coreAudio.getNoiseBuffer();
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, t);
    filter.frequency.setValueAtTime(Math.max(40, freqStart), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(t, Math.random() * 0.5, dur + 0.02);
  }

  private playOsc(
    ctx: AudioContext,
    dest: AudioNode,
    t: number,
    dur: number,
    fStart: number,
    fEnd: number,
    type: OscillatorType,
    vol: number,
    attack = 0.003,
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(24, fStart), t);
    if (fEnd !== fStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, fEnd), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(attack, dur * 0.35));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // ==================== PUNCHY ARCADE WEAPON & ACTION SFX ====================

  playAttack(kind: string): void {
    const gap = kind === 'stream' || kind === 'turret_bolt' ? 42 : 48;
    if (!this.canPlay(`atk_${kind}`, gap)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    const j = this.jitter(0.055);

    if (kind === 'shotgun') {
      // Roxy: Wide punchy sub-thump + crunchy low-mid shotgun blast + pellet crackle
      this.playOsc(ctx, sfx, t, 0.14, 145 * j, 42, 'triangle', 0.36, 0.002);
      this.playNoise(ctx, sfx, t, 0.17, 0.34, 'bandpass', 1450 * j, 340, 0.85);
      this.playNoise(ctx, sfx, t + 0.015, 0.09, 0.16, 'highpass', 2600 * j, 1400, 1.0);
    } else if (kind === 'sniper') {
      // Snipa: High-pressure rifle crack + crisp whip transient
      this.playNoise(ctx, sfx, t, 0.11, 0.36, 'bandpass', 3200 * j, 950, 1.4);
      this.playOsc(ctx, sfx, t, 0.13, 360 * j, 78, 'sawtooth', 0.2, 0.002);
      this.playOsc(ctx, sfx, t + 0.01, 0.14, 1520 * j, 620, 'triangle', 0.11, 0.002);
    } else if (kind === 'wave') {
      // Melody: Warm acoustic/electric harmonic chord strum
      const notes = [329.63, 415.3, 493.88];
      notes.forEach((f, idx) => {
        this.playOsc(ctx, sfx, t + idx * 0.016, 0.21, f * j, f * j * 1.005, 'triangle', 0.14, 0.005);
      });
      this.playNoise(ctx, sfx, t, 0.05, 0.1, 'highpass', 2800, 1600, 1.0);
    } else if (kind === 'lob') {
      // Boomer: Tight toss whoosh + quick fuse sizzle
      this.playNoise(ctx, sfx, t, 0.1, 0.18, 'bandpass', 950 * j, 2200, 1.8);
      this.playNoise(ctx, sfx, t + 0.03, 0.14, 0.12, 'highpass', 4200, 3200, 1.5);
      this.playOsc(ctx, sfx, t, 0.08, 190 * j, 290 * j, 'triangle', 0.14, 0.004);
    } else if (kind === 'melee') {
      // Titan: Heavy boxing/slam impact + air swipe
      this.playOsc(ctx, sfx, t, 0.11, 130 * j, 46, 'triangle', 0.34, 0.002);
      this.playNoise(ctx, sfx, t, 0.09, 0.24, 'bandpass', 720 * j, 260, 1.1);
    } else if (kind === 'poison_fan') {
      // Phantom: Razor-sharp steel dagger throw swish
      this.playNoise(ctx, sfx, t, 0.075, 0.24, 'highpass', 3600 * j, 1800, 1.2);
      this.playOsc(ctx, sfx, t, 0.065, 1680 * j, 920 * j, 'triangle', 0.11, 0.002);
    } else if (kind === 'bounce') {
      // Spark: Dry electric plasma pulse
      this.playNoise(ctx, sfx, t, 0.065, 0.2, 'bandpass', 2600 * j, 1100, 2.2);
      this.playOsc(ctx, sfx, t, 0.09, 640 * j, 240 * j, 'sawtooth', 0.14, 0.002);
    } else {
      // Revolt / Turret: Tight dry rapid-fire bullet snap
      this.playNoise(ctx, sfx, t, 0.055, 0.24, 'bandpass', 2100 * j, 650, 1.3);
      this.playOsc(ctx, sfx, t, 0.06, 210 * j, 74, 'triangle', 0.2, 0.002);
    }
  }

  playHit(heavy = false): void {
    if (!this.canPlay(heavy ? 'hit_heavy' : 'hit', heavy ? 40 : 45)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    const j = this.jitter(0.08);

    // Meaty low-mid impact + crisp tick
    this.playOsc(ctx, sfx, t, heavy ? 0.11 : 0.065, (heavy ? 185 : 220) * j, heavy ? 52 : 85, 'triangle', heavy ? 0.28 : 0.18, 0.002);
    this.playNoise(ctx, sfx, t, heavy ? 0.08 : 0.045, heavy ? 0.22 : 0.14, 'bandpass', 1900 * j, 750, 1.6);
  }

  playWallBreak(): void {
    if (!this.canPlay('wall_break', 50)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    const j = this.jitter(0.08);
    this.playOsc(ctx, sfx, t, 0.18, 120 * j, 36, 'triangle', 0.3, 0.003);
    this.playNoise(ctx, sfx, t, 0.22, 0.32, 'bandpass', 900 * j, 220, 0.9);
    this.playNoise(ctx, sfx, t + 0.04, 0.14, 0.18, 'highpass', 1800, 600, 1.0);
  }

  playExplosion(big = false): void {
    if (!this.canPlay('explosion', 50)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    const j = this.jitter(0.06);
    const dur = big ? 0.48 : 0.32;
    // Sub punch + lowpass blast roar + sharp initial crack
    this.playOsc(ctx, sfx, t, dur * 0.85, (big ? 135 : 115) * j, 28, 'sine', big ? 0.44 : 0.34, 0.002);
    this.playNoise(ctx, sfx, t, dur, big ? 0.44 : 0.34, 'lowpass', big ? 1800 : 1400, 140, 0.7);
    this.playNoise(ctx, sfx, t, 0.07, 0.28, 'bandpass', 2400 * j, 800, 1.2);
  }

  playSuper(): void {
    if (!this.canPlay('super', 80)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    this.playOsc(ctx, sfx, t, 0.2, 160, 48, 'triangle', 0.32, 0.002);
    this.playNoise(ctx, sfx, t, 0.16, 0.22, 'bandpass', 1200, 3200, 1.4);
    [392, 523.25, 783.99].forEach((f, idx) => {
      this.playOsc(ctx, sfx, t + idx * 0.032, 0.22, f, f * 1.04, 'sawtooth', 0.14, 0.004);
    });
  }

  playHypercharge(): void {
    if (!this.canPlay('hyper', 120)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    this.playOsc(ctx, sfx, t, 0.38, 120, 38, 'sine', 0.38, 0.003);
    this.playNoise(ctx, sfx, t, 0.35, 0.28, 'bandpass', 600, 4200, 1.6);
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, idx) => {
      this.playOsc(ctx, sfx, t + idx * 0.04, 0.28, f, f * 1.08, 'sawtooth', 0.13, 0.005);
    });
  }

  playGadget(): void {
    if (!this.canPlay('gadget', 60)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    this.playNoise(ctx, sfx, t, 0.09, 0.16, 'highpass', 2200, 4200, 1.4);
    this.playOsc(ctx, sfx, t, 0.11, 587.33, 880, 'triangle', 0.2, 0.003);
    this.playOsc(ctx, sfx, t + 0.045, 0.14, 880, 1174.66, 'sine', 0.16, 0.003);
  }

  playJumpPad(): void {
    if (!this.canPlay('jumppad', 80)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    this.playOsc(ctx, sfx, t, 0.22, 180, 620, 'triangle', 0.24, 0.004);
    this.playNoise(ctx, sfx, t + 0.02, 0.18, 0.2, 'bandpass', 800, 2600, 1.3);
  }

  playPickup(isGem = false): void {
    if (!this.canPlay(isGem ? 'pick_gem' : 'pick_cube', 45)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    const notes = isGem ? [783.99, 1046.5, 1318.51] : [523.25, 659.25, 783.99];
    notes.forEach((f, idx) => {
      this.playOsc(ctx, sfx, t + idx * 0.04, 0.15, f, f * 1.01, 'triangle', 0.16, 0.003);
    });
  }

  playElimination(): void {
    if (!this.canPlay('elim', 55)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    this.playOsc(ctx, sfx, t, 0.16, 150, 44, 'sine', 0.32, 0.002);
    this.playNoise(ctx, sfx, t, 0.12, 0.22, 'bandpass', 1600, 420, 1.1);
    this.playOsc(ctx, sfx, t + 0.03, 0.14, 523.25, 659.25, 'triangle', 0.18, 0.003);
    this.playOsc(ctx, sfx, t + 0.1, 0.22, 659.25, 1046.5, 'sawtooth', 0.14, 0.004);
  }

  playGoal(): void {
    if (!this.canPlay('goal', 250)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    // 1. Stadium Referee Whistle (trilled high dual sine)
    this.playOsc(ctx, sfx, t, 0.34, 2780, 2720, 'sine', 0.16, 0.01);
    this.playOsc(ctx, sfx, t, 0.34, 2940, 2860, 'sine', 0.12, 0.01);
    // 2. Stadium Horn & Brass Fanfare
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.playOsc(ctx, sfx, t + 0.14 + i * 0.075, 0.32, f, f * 1.01, 'sawtooth', 0.14, 0.01);
      this.playOsc(ctx, sfx, t + 0.14 + i * 0.075, 0.34, f * 0.5, f * 0.5, 'triangle', 0.14, 0.01);
    });
    // 3. Synthesized Crowd Cheer Swell (filtered noise)
    this.playNoise(ctx, sfx, t + 0.1, 0.95, 0.22, 'bandpass', 950, 1650, 0.75);
  }

  playRoundGong(): void {
    if (!this.canPlay('gong', 200)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    this.playOsc(ctx, sfx, t, 0.75, 196, 188, 'triangle', 0.28, 0.005);
    this.playOsc(ctx, sfx, t, 0.65, 294, 286, 'sine', 0.18, 0.005);
    this.playOsc(ctx, sfx, t, 0.55, 540, 520, 'sine', 0.11, 0.004);
    this.playNoise(ctx, sfx, t, 0.16, 0.2, 'bandpass', 1400, 480, 1.0);
  }

  playOvertime(): void {
    if (!this.canPlay('overtime', 300)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    // Dramatic stadium horn + arena wall shatter!
    this.playOsc(ctx, sfx, t, 0.45, 220, 233.08, 'sawtooth', 0.22, 0.02);
    this.playOsc(ctx, sfx, t, 0.45, 329.63, 349.23, 'sawtooth', 0.16, 0.02);
    this.playExplosion(true);
    this.playWallBreak();
  }

  playStarrTap(step: number, upgraded: boolean): void {
    if (this.muted) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    const scale = [392, 440, 523.25, 659.25, 783.99];
    const base = scale[Math.min(scale.length - 1, Math.max(0, step))];
    this.playOsc(ctx, sfx, t, 0.16, base, base * 1.06, 'triangle', 0.24, 0.004);
    this.playNoise(ctx, sfx, t, 0.06, 0.12, 'highpass', 3000, 1800, 1.2);
    if (upgraded) {
      [base * 1.25, base * 1.5, base * 2.0].forEach((f, idx) => {
        this.playOsc(ctx, sfx, t + 0.04 + idx * 0.045, 0.24, f, f * 1.03, 'triangle', 0.18, 0.004);
      });
    }
  }

  playStarrReveal(rarity: string): void {
    if (this.muted) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    const fanfare =
      rarity === 'legendary' || rarity === 'mythic'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
        : [440, 554.37, 659.25, 880];
    this.playNoise(ctx, sfx, t, 0.25, 0.2, 'highpass', 2400, 4800, 1.0);
    fanfare.forEach((f, i) => {
      this.playOsc(ctx, sfx, t + i * 0.068, 0.36, f, f * 1.01, 'triangle', 0.2, 0.005);
      this.playOsc(ctx, sfx, t + i * 0.068, 0.32, f * 0.5, f * 0.5, 'sine', 0.14, 0.005);
    });
  }

  playVictory(won: boolean): void {
    if (this.muted) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    const notes = won ? [392, 523.25, 659.25, 783.99, 1046.5] : [329.63, 293.66, 246.94, 220];
    notes.forEach((f, i) => {
      this.playOsc(ctx, sfx, t + i * 0.095, 0.32, f, f, won ? 'triangle' : 'sawtooth', won ? 0.2 : 0.13, 0.006);
      if (won) {
        this.playOsc(ctx, sfx, t + i * 0.095, 0.3, f * 0.5, f * 0.5, 'sine', 0.14, 0.006);
      }
    });
  }

  playSuperReady(): void {
    if (!this.canPlay('super_ready', 250)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((f, i) => {
      this.playOsc(ctx, sfx, t + i * 0.045, 0.18, f, f * 1.02, 'triangle', 0.17, 0.004);
    });
  }

  playPin(kind: string): void {
    if (!this.canPlay('pin', 150)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    if (kind === 'angry') {
      this.playOsc(ctx, sfx, t, 0.14, 220, 145, 'sawtooth', 0.14, 0.004);
    } else if (kind === 'fire') {
      this.playOsc(ctx, sfx, t, 0.14, 480, 880, 'triangle', 0.15, 0.004);
      this.playNoise(ctx, sfx, t, 0.1, 0.12, 'bandpass', 1800, 3200, 1.4);
    } else {
      this.playOsc(ctx, sfx, t, 0.1, 587.33, 783.99, 'triangle', 0.15, 0.004);
      this.playOsc(ctx, sfx, t + 0.055, 0.12, 783.99, 1046.5, 'sine', 0.13, 0.004);
    }
  }

  playMultiKill(count: number): void {
    if (!this.canPlay('multikill', 120)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    const base = count >= 3 ? 659.25 : 523.25;
    [base, base * 1.25, base * 1.5, ...(count >= 3 ? [base * 2] : [])].forEach((f, i) => {
      this.playOsc(ctx, sfx, t + i * 0.06, 0.22, f, f * 1.02, 'sawtooth', 0.14, 0.004);
      this.playOsc(ctx, sfx, t + i * 0.06, 0.24, f * 0.5, f * 0.5, 'triangle', 0.12, 0.004);
    });
  }

  playKudos(): void {
    if (!this.canPlay('kudos', 80)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    this.playOsc(ctx, sfx, t, 0.11, 659.25, 987.77, 'triangle', 0.16, 0.003);
    this.playOsc(ctx, sfx, t + 0.05, 0.16, 987.77, 1318.51, 'sine', 0.15, 0.003);
  }

  playMatchStart(): void {
    if (!this.canPlay('match_start', 300)) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, sfx } = b;
    const t = ctx.currentTime;
    // Energetic "KAVGA!" horn & percussive punch
    this.playOsc(ctx, sfx, t, 0.16, 150, 44, 'sine', 0.34, 0.002);
    this.playNoise(ctx, sfx, t, 0.12, 0.22, 'bandpass', 1800, 750, 1.1);
    [329.63, 440, 659.25].forEach((f, idx) => {
      this.playOsc(ctx, sfx, t + idx * 0.055, 0.26, f, f * 1.02, 'sawtooth', 0.14, 0.005);
      this.playOsc(ctx, sfx, t + idx * 0.055, 0.28, f * 0.5, f * 0.5, 'triangle', 0.14, 0.005);
    });
  }

  // ==================== DYNAMIC BRAWL STARS STYLE LOOKAHEAD MUSIC ====================

  setMusicMode(mode: BrawlMusicMode): void {
    if (this.musicMode === mode) return;
    this.musicMode = mode;

    if (mode === 'none') {
      this.stopMusic();
      return;
    }

    this.bindAutoUnlock();
    const b = this.ensureBuses();
    if (b && this.musicTimer === null) {
      this.nextStepTime = b.ctx.currentTime + 0.06;
      this.stepIndex = 0;
      this.musicTimer = window.setInterval(() => this.schedulerTick(), 40);
    }
  }

  stopMusic(): void {
    this.musicMode = 'none';
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.unlockBound && typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.boundUnlockHandler);
      window.removeEventListener('keydown', this.boundUnlockHandler);
      this.unlockBound = false;
    }
    for (const n of this.sfxNodes) {
      try {
        n.disconnect();
      } catch {
        // ignore
      }
    }
    this.sfxNodes = [];
    this.sfxIn = null;
    this.musicIn = null;
    this.boundCtx = null;
  }

  private bindAutoUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    window.addEventListener('pointerdown', this.boundUnlockHandler, { passive: true });
    window.addEventListener('keydown', this.boundUnlockHandler, { passive: true });
  }

  private schedulerTick(): void {
    if (this.musicMode === 'none') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const b = this.ensureBuses();
    if (!b) return;
    const { ctx, music } = b;
    if (ctx.state !== 'running') {
      this.nextStepTime = ctx.currentTime + 0.08;
      return;
    }

    // Prevent catch-up flood after tab backgrounding
    if (this.nextStepTime < ctx.currentTime - 0.2) {
      this.nextStepTime = ctx.currentTime + 0.04;
    }

    const bpm =
      this.musicMode === 'lobby'
        ? 124
        : this.musicMode === 'match_intense'
          ? 162
          : 142;
    const stepDur = 60 / bpm / 4; // 16th-note resolution
    const lookahead = 0.14;

    while (this.nextStepTime < ctx.currentTime + lookahead) {
      if (!this.muted) {
        if (this.musicMode === 'lobby') {
          this.scheduleLobbyStep(ctx, music, this.nextStepTime, this.stepIndex, stepDur);
        } else {
          this.scheduleMatchStep(
            ctx,
            music,
            this.nextStepTime,
            this.stepIndex,
            stepDur,
            this.musicMode === 'match_intense',
          );
        }
      }
      this.nextStepTime += stepDur;
      this.stepIndex = (this.stepIndex + 1) % 64;
    }
  }

  private scheduleLobbyStep(
    ctx: AudioContext,
    dest: AudioNode,
    t: number,
    step: number,
    stepDur: number,
  ): void {
    const s = step % 32;
    // Bouncy D Mixolydian Western-Arcade Bass (D2, A2, C3, G2)
    const bassSeq: (number | null)[] = [
      73.42, null, 110.0, null, 73.42, null, 130.81, 110.0,
      98.0, null, 146.83, null, 110.0, null, 98.0, null,
      73.42, null, 110.0, null, 73.42, null, 130.81, 146.83,
      130.81, null, 110.0, null, 98.0, null, 82.41, null,
    ];
    const bf = bassSeq[s];
    if (bf) {
      this.playOsc(ctx, dest, t, stepDur * 1.75, bf, bf * 0.99, 'triangle', 0.24, 0.006);
    }

    // Bright Western-Arcade Guitar / Banjo Pluck Melody (D4, F#4, G4, A4, C5, D5)
    const leadSeq: (number | null)[] = [
      293.66, null, 369.99, 440.0, null, 523.25, 440.0, null,
      392.0, null, 369.99, 293.66, null, 220.0, null, null,
      293.66, null, 369.99, 440.0, null, 587.33, 523.25, 440.0,
      392.0, 440.0, 369.99, null, 293.66, null, null, null,
    ];
    const lf = leadSeq[s];
    if (lf) {
      this.playOsc(ctx, dest, t, stepDur * 1.4, lf, lf, 'triangle', 0.14, 0.004);
      this.playOsc(ctx, dest, t, stepDur * 0.7, lf * 2, lf * 2, 'sine', 0.045, 0.003);
    }

    // Light groove percussion (kick on 0/8/16/24, rim/clap on 4/12/20/28, shaker on offbeats)
    if (s % 8 === 0) {
      this.playOsc(ctx, dest, t, 0.09, 115, 44, 'sine', 0.24, 0.002);
    }
    if (s % 8 === 4) {
      this.playNoise(ctx, dest, t, 0.055, 0.12, 'bandpass', 1800, 1100, 1.5);
    }
    if (s % 2 === 1) {
      this.playNoise(ctx, dest, t, 0.025, 0.045, 'highpass', 5500, 4200, 1.0);
    }
  }

  private scheduleMatchStep(
    ctx: AudioContext,
    dest: AudioNode,
    t: number,
    step: number,
    stepDur: number,
    intense: boolean,
  ): void {
    const s = step % 32;
    const bar = Math.floor(step / 16) % 4;

    // 1. Punchy Arcade Kick Drum
    if (s % 4 === 0 || (intense && s % 8 === 6)) {
      this.playOsc(ctx, dest, t, 0.11, 140, 42, 'sine', intense ? 0.34 : 0.28, 0.002);
    }

    // 2. Crisp Snare on beats 2 & 4
    if (s % 8 === 4) {
      this.playNoise(ctx, dest, t, 0.09, 0.2, 'bandpass', 2100, 900, 1.1);
      this.playOsc(ctx, dest, t, 0.06, 210, 120, 'triangle', 0.14, 0.002);
    }

    // 3. Driving Hi-Hats (16th-note pulse when intense)
    if (intense || s % 2 === 0) {
      const accent = s % 4 === 2 ? 0.095 : 0.05;
      this.playNoise(ctx, dest, t, 0.03, accent, 'highpass', 6200, 4600, 1.0);
    }

    // 4. Driving E-Minor Octave Bassline (E2 -> G2 -> A2 -> B2/D3)
    const rootByBar = [82.41, 98.0, 110.0, 123.47];
    const root = rootByBar[bar];
    if (s % 2 === 0) {
      const oct = s % 4 === 2 ? 2 : 1;
      this.playOsc(ctx, dest, t, stepDur * 1.45, root * oct, root * oct * 0.99, 'sawtooth', 0.13, 0.004);
      this.playOsc(ctx, dest, t, stepDur * 1.5, root, root, 'triangle', 0.18, 0.004);
    }

    // 5. Energetic Brawl Brass / Synth Riff (E4, G4, A4, B4, D5, E5)
    const riffSeq: (number | null)[] = [
      329.63, null, 392.0, 440.0, null, 493.88, 440.0, 392.0,
      329.63, null, 293.66, 329.63, null, 392.0, null, null,
      440.0, null, 493.88, 587.33, null, 659.25, 587.33, 493.88,
      440.0, 392.0, 329.63, null, 493.88, null, 392.0, null,
    ];
    const rf = riffSeq[s];
    if (rf) {
      this.playOsc(ctx, dest, t, stepDur * 1.55, rf, rf, 'sawtooth', 0.095, 0.005);
      this.playOsc(ctx, dest, t, stepDur * 1.6, rf, rf, 'triangle', 0.11, 0.005);
    }

    // 6. Final-Stretch Urgent Counter-Arpeggio Layer (Countdown / Overtime / Top 3)
    if (intense) {
      const arp = [659.25, 783.99, 987.77, 1318.51];
      const af = arp[step % arp.length];
      this.playOsc(ctx, dest, t, stepDur * 0.8, af, af, 'triangle', 0.075, 0.003);
    }
  }
}

export const brawlAudio = new SunBrawlAudio();
