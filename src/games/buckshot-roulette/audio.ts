export type BuckshotMusicMood =
  | 'off'
  | 'lobby'
  | 'round1'
  | 'round2'
  | 'round3'
  | 'sudden_death';

class BuckshotAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private seqTimer: number | null = null;
  private seqStep = 0;
  private musicMood: BuckshotMusicMood = 'off';
  public muted = false;

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      try {
        this.ctx = new Ctx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuf && this.noiseBuf.sampleRate === ctx.sampleRate) return this.noiseBuf;
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuf = buf;
    return buf;
  }

  private playTone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType = 'triangle',
    vol = 0.2,
    delay = 0,
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private playFilteredTone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType,
    filterFreq: number,
    vol = 0.14,
    delay = 0,
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(filterFreq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(filt).connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private playNoise(
    dur: number,
    filterType: BiquadFilterType,
    freq: number,
    vol = 0.25,
    delay = 0,
    q = 1.2,
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.setValueAtTime(freq, t);
    filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filt).connect(g).connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  /** Mike Klubnika-inspired reactive underground industrial club groove */
  setMusicMood(mood: BuckshotMusicMood) {
    this.musicMood = mood;
    if (mood === 'off' || this.muted) {
      this.stopClubDrone();
      return;
    }
    this.startClubDrone(mood);
  }

  startClubDrone(mood: BuckshotMusicMood = this.musicMood === 'off' ? 'round2' : this.musicMood) {
    this.musicMood = mood;
    const ctx = this.getCtx();
    if (!ctx) return;

    if (!this.droneOsc) {
      try {
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = 46;
        filt.type = 'lowpass';
        filt.frequency.value = 110;
        g.gain.value = 0.036;
        osc.connect(filt).connect(g).connect(ctx.destination);
        osc.start();
        this.droneOsc = osc;
        this.droneGain = g;
      } catch {
        // ignore
      }
    }

    if (this.seqTimer !== null) {
      window.clearInterval(this.seqTimer);
      this.seqTimer = null;
    }

    const stepMs =
      mood === 'sudden_death'
        ? 112
        : mood === 'round3'
          ? 122
          : mood === 'round2'
            ? 128
            : mood === 'lobby'
              ? 136
              : 148;

    const bassPattern =
      mood === 'sudden_death'
        ? [46, 46, 55, 46, 61.7, 46, 55, 41.2]
        : mood === 'round3'
          ? [46, 0, 46, 55, 46, 0, 51.9, 46]
          : [46, 0, 0, 46, 55, 0, 46, 0];

    this.seqTimer = window.setInterval(() => {
      if (this.muted || this.musicMood === 'off') return;
      const step = this.seqStep++ % 16;

      // Muffled heavy nightclub kick through concrete walls (beats 0, 4, 8, 12)
      if (step % 4 === 0) {
        const kickVol = this.musicMood === 'round1' ? 0.11 : 0.17;
        this.playFilteredTone(98, 32, 0.18, 'sine', 160, kickVol);
      }

      // Dark industrial sub-bass riff
      const note = bassPattern[step % bassPattern.length];
      if (note > 0 && this.musicMood !== 'round1') {
        this.playFilteredTone(
          note,
          note * 0.96,
          0.16,
          'sawtooth',
          this.musicMood === 'lobby' ? 140 : 240,
          this.musicMood === 'lobby' ? 0.065 : 0.09,
        );
      }

      // Industrial offbeat metallic hi-hat / rattle in Round 2, Round 3, Sudden Death
      if (
        (this.musicMood === 'round2' ||
          this.musicMood === 'round3' ||
          this.musicMood === 'sudden_death') &&
        step % 2 === 1
      ) {
        const accent = step % 4 === 2 ? 0.036 : 0.022;
        this.playNoise(0.035, 'highpass', 4200, accent, 0, 2.2);
      }

      // Gritty industrial snare/clank on beats 4 & 12 in Round 2+
      if (
        (this.musicMood === 'round2' ||
          this.musicMood === 'round3' ||
          this.musicMood === 'sudden_death') &&
        (step === 4 || step === 12)
      ) {
        this.playNoise(0.08, 'bandpass', 1150, 0.055, 0, 1.8);
      }

      // Monochrome LCD sudden-death eerie sonar ping
      if (this.musicMood === 'sudden_death' && (step === 0 || step === 10)) {
        this.playTone(440, 415, 0.22, 'triangle', 0.045);
      }
    }, stepMs);
  }

  stopClubDrone() {
    if (this.seqTimer !== null) {
      window.clearInterval(this.seqTimer);
      this.seqTimer = null;
    }
    if (this.droneOsc) {
      try {
        this.droneOsc.stop();
        this.droneOsc.disconnect();
      } catch {
        // ignore
      }
      this.droneOsc = null;
      this.droneGain = null;
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) this.stopClubDrone();
    return this.muted;
  }

  /** Metallic brass shell sliding into 12-gauge magazine tube */
  playShellInsert(index = 0) {
    const d = index * 0.22;
    this.playNoise(0.055, 'bandpass', 2400, 0.19, d, 3.0);
    this.playTone(620, 295, 0.065, 'triangle', 0.16, d + 0.015);
    this.playNoise(0.03, 'highpass', 3800, 0.1, d + 0.04, 2.5);
  }

  /** Iconic heavy two-stage CHICK-CHACK pump-action rack */
  playPumpRack(delay = 0) {
    this.playNoise(0.068, 'bandpass', 1850, 0.28, delay, 2.4);
    this.playTone(280, 140, 0.065, 'square', 0.13, delay);
    this.playNoise(0.078, 'bandpass', 2350, 0.30, delay + 0.13, 2.6);
    this.playTone(345, 172, 0.072, 'square', 0.15, delay + 0.13);
  }

  /** Heavy 12-gauge LIVE blast (even more devastating when sawedOff!) */
  playLiveBlast(sawedOff = false) {
    const boost = sawedOff ? 1.25 : 1.0;
    this.playNoise(0.52, 'lowpass', sawedOff ? 2900 : 2300, Math.min(0.68, 0.50 * boost), 0, 0.75);
    this.playNoise(0.18, 'highpass', 1350, 0.36 * boost, 0, 1.0);
    this.playTone(140, 24, 0.44, 'sawtooth', 0.44 * boost, 0);
    this.playTone(76, 20, 0.55, 'sine', 0.48 * boost, 0.01);
    this.playPumpRack(0.48);
  }

  /** Tense dry firing-pin CLICK on a Blank round! */
  playBlankClick() {
    this.playNoise(0.028, 'highpass', 3600, 0.28, 0, 4.0);
    this.playTone(1480, 700, 0.038, 'square', 0.22, 0);
    this.playTone(420, 210, 0.045, 'triangle', 0.15, 0.015);
  }

  /** Harsh metal hacksaw slicing off the shotgun barrel + severed steel clatter */
  playSawBarrel() {
    for (let i = 0; i < 4; i++) {
      this.playNoise(0.095, 'bandpass', 1750 + (i % 2) * 580, 0.26, i * 0.11, 2.6);
      this.playTone(330 + (i % 2) * 95, 185, 0.085, 'sawtooth', 0.12, i * 0.11);
    }
    // Severed front barrel clanging onto the steel table
    this.playTone(720, 410, 0.14, 'triangle', 0.18, 0.48);
    this.playNoise(0.07, 'highpass', 2600, 0.14, 0.48, 3.0);
  }

  /** Metallic handcuff ratchet lock */
  playHandcuffs() {
    [0, 0.065, 0.13].forEach((d, idx) => {
      this.playTone(1650 + idx * 240, 980, 0.042, 'square', 0.18, d);
      this.playNoise(0.035, 'highpass', 3200, 0.18, d, 3.2);
    });
  }

  /** Magnifying glass inspection dread chime + table shatter! */
  playMagnifier(isLive: boolean) {
    this.playTone(isLive ? 215 : 520, isLive ? 140 : 660, 0.36, 'sine', 0.2);
    this.playTone(isLive ? 320 : 780, isLive ? 160 : 990, 0.32, 'triangle', 0.12, 0.04);
    // Iconic Buckshot glass smash on table
    this.playNoise(0.14, 'highpass', 3900, 0.24, 0.42, 1.8);
    this.playTone(2400, 1150, 0.06, 'square', 0.10, 0.43);
    this.playTone(3100, 1600, 0.05, 'triangle', 0.09, 0.47);
  }

  /** Authentic Cigarette lighter flick + smoke inhale + calming exhale */
  playCigarette() {
    // Zippo/flint spark flick
    this.playNoise(0.03, 'highpass', 4200, 0.20, 0, 3.0);
    this.playTone(1850, 950, 0.03, 'square', 0.12, 0.01);
    // Soft crackle & warm smoke exhale
    this.playNoise(0.28, 'bandpass', 950, 0.12, 0.14, 1.4);
    this.playTone(360, 720, 0.22, 'sine', 0.15, 0.28);
    this.playTone(540, 1080, 0.24, 'triangle', 0.12, 0.36);
  }

  /** Authentic Beer can pop-tab + fizz + pump rack eject */
  playBeerOpen() {
    this.playNoise(0.04, 'highpass', 3600, 0.22, 0, 2.5);
    this.playNoise(0.16, 'highpass', 2400, 0.14, 0.04, 1.4);
    this.playTone(260, 175, 0.10, 'sine', 0.12, 0.14);
    this.playPumpRack(0.26);
  }

  /** Backward-compatible alias */
  playDrinkEject() {
    this.playBeerOpen();
  }

  /** Expired Medicine bottle shake + pop + lucky surge or toxic groan */
  playExpiredPills(lucky: boolean) {
    // Plastic bottle rattle
    for (let i = 0; i < 3; i++) {
      this.playNoise(0.035, 'bandpass', 2600 + i * 220, 0.14, i * 0.075, 3.0);
    }
    this.playTone(520, 820, 0.04, 'triangle', 0.14, 0.24); // pop cap
    if (lucky) {
      this.playTone(340, 760, 0.24, 'sine', 0.18, 0.34);
      this.playTone(510, 1020, 0.28, 'triangle', 0.15, 0.42);
    } else {
      this.playTone(210, 82, 0.42, 'sawtooth', 0.20, 0.34);
      this.playNoise(0.22, 'lowpass', 520, 0.16, 0.36, 1.5);
    }
  }

  /** Electronic polarity inverter electric discharge zap */
  playInverter() {
    this.playTone(980, 180, 0.16, 'sawtooth', 0.20, 0);
    this.playNoise(0.14, 'highpass', 2800, 0.22, 0.05, 2.0);
    this.playTone(210, 1180, 0.18, 'square', 0.16, 0.12);
  }

  /** Burner phone dial click + static cryptic whisper */
  playBurnerPhone() {
    this.playTone(941, 941, 0.05, 'sine', 0.10, 0);
    this.playNoise(0.32, 'bandpass', 1450, 0.19, 0.06, 3.5);
    this.playTone(680, 510, 0.12, 'sine', 0.14, 0.10);
    this.playTone(510, 440, 0.18, 'sine', 0.14, 0.22);
  }

  /** Adrenaline syringe jab + rushing heartbeat drone */
  playAdrenaline() {
    this.playNoise(0.07, 'bandpass', 1600, 0.20, 0, 2.0);
    this.playTone(190, 920, 0.28, 'sawtooth', 0.22, 0.03);
    this.playNoise(0.22, 'bandpass', 2200, 0.16, 0.08);
  }

  playHeal() {
    this.playCigarette();
  }

  playDefibCut() {
    this.playTone(1250, 75, 0.58, 'sawtooth', 0.30, 0);
    this.playNoise(0.36, 'bandpass', 1350, 0.28, 0.04, 1.6);
    this.playNoise(0.14, 'highpass', 3600, 0.22, 0.08, 2.2);
  }

  playHeartbeat() {
    this.playTone(72, 38, 0.12, 'sine', 0.28, 0);
    this.playTone(66, 34, 0.14, 'sine', 0.22, 0.17);
  }

  playAimCock() {
    this.playNoise(0.045, 'bandpass', 1500, 0.20, 0, 2.5);
    this.playTone(220, 138, 0.065, 'triangle', 0.17, 0.01);
  }

  /** Ear-ringing tinnitus + defibrillator paddle charge & electric shock revive! */
  playDefibRevive() {
    this.playTone(3450, 3200, 0.95, 'sine', 0.09, 0.05);
    this.playTone(260, 1680, 0.58, 'sine', 0.16, 0.35);
    this.playNoise(0.18, 'bandpass', 1400, 0.35, 0.94, 1.4);
    this.playTone(125, 36, 0.28, 'sawtooth', 0.34, 0.94);
  }

  /** Classic Round 1-2 Death -> Hospital flatline -> Doctor 200J paddle revival! */
  playDoctorFlatlineRevive() {
    this.playTone(980, 976, 1.15, 'sine', 0.14, 0.05);
    this.playTone(240, 1850, 0.65, 'sine', 0.18, 1.25);
    this.playNoise(0.24, 'bandpass', 1200, 0.40, 1.92, 1.2);
    this.playTone(118, 30, 0.36, 'sawtooth', 0.38, 1.92);
  }

  /** Heavy metal briefcase latch snaps + hinge creak */
  playBriefcaseOpen() {
    this.playTone(1450, 820, 0.05, 'square', 0.14, 0);
    this.playTone(1520, 860, 0.05, 'square', 0.14, 0.10);
    this.playNoise(0.20, 'bandpass', 720, 0.16, 0.18, 2.2);
  }

  playPenScratch() {
    this.playNoise(0.035, 'highpass', 3200, 0.11, 0, 2.0);
  }

  playCrateOpen() {
    this.playNoise(0.18, 'bandpass', 620, 0.22, 0, 2.0);
    this.playTone(180, 340, 0.24, 'sawtooth', 0.12, 0.04);
    this.playTone(540, 420, 0.08, 'square', 0.10, 0.22);
  }

  playItemPlace() {
    this.playTone(210, 82, 0.09, 'triangle', 0.24, 0);
    this.playNoise(0.045, 'bandpass', 1450, 0.18, 0.02, 2.2);
  }

  playVictory(won: boolean) {
    const notes = won ? [261.63, 329.63, 392.0, 523.25] : [220, 185, 146.83, 110];
    notes.forEach((f, i) => {
      this.playTone(f, f * 0.99, 0.34, won ? 'triangle' : 'sawtooth', 0.2, i * 0.12);
    });
  }
}

export const buckshotAudio = new BuckshotAudioEngine();
