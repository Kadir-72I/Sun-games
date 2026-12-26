import { coreAudio } from '../../engine/audio';
import type { KillAnimationKind, SabotageKind } from './types';

export type AmongMusicMode = 'none' | 'lobby' | 'explore' | 'crisis' | 'meeting';
export type FootstepSurface = 'metal' | 'soft';

class AmongSunAudio {
  private noiseBuf: AudioBuffer | null = null;
  private sfxMaster: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private boundCtx: AudioContext | null = null;

  private ambienceEnabled = true;
  private ambienceNodes: { stop: () => void } | null = null;

  private musicMode: AmongMusicMode = 'none';
  private musicUrgent = false;
  private musicTimer: number | null = null;
  private musicNextNoteTime = 0;
  private musicStep = 0;
  private lastUiSoundAt: Record<string, number> = {};

  private canPlayThrottled(key: string, minIntervalMs: number): boolean {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.lastUiSoundAt[key] ?? -Infinity;
    if (nowMs - prev < minIntervalMs) return false;
    this.lastUiSoundAt[key] = nowMs;
    return true;
  }

  private ensureSfxBus(ctx: AudioContext): { dry: AudioNode; wet: AudioNode | null } | null {
    const out = coreAudio.getSfxNode();
    if (!out) return null;
    if (this.boundCtx !== ctx || !this.sfxMaster) {
      this.boundCtx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(10, ctx.currentTime);
      comp.ratio.setValueAtTime(4, ctx.currentTime);
      comp.attack.setValueAtTime(0.004, ctx.currentTime);
      comp.release.setValueAtTime(0.14, ctx.currentTime);
      comp.connect(out);
      this.sfxMaster = comp;

      // Subtle short metallic spaceship hull reverb (0.24s)
      try {
        const irLen = Math.max(1, Math.floor(ctx.sampleRate * 0.24));
        const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const data = ir.getChannelData(ch);
          for (let i = 0; i < irLen; i++) {
            const t = i / irLen;
            const decay = Math.pow(1 - t, 2.8);
            const metallic = 1 + 0.18 * Math.sin(i * 0.08 + ch * 1.4);
            data[i] = (Math.random() * 2 - 1) * decay * metallic * 0.55;
          }
        }
        const conv = ctx.createConvolver();
        conv.buffer = ir;
        const send = ctx.createGain();
        send.gain.setValueAtTime(0.22, ctx.currentTime);
        send.connect(conv);
        conv.connect(comp);
        this.reverbNode = conv;
        this.reverbSend = send;
      } catch {
        this.reverbNode = null;
        this.reverbSend = null;
      }
    }
    return { dry: this.sfxMaster, wet: this.reverbSend };
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuf && this.noiseBuf.sampleRate === ctx.sampleRate) {
      return this.noiseBuf;
    }
    const len = Math.max(1, Math.floor(ctx.sampleRate * 1.4));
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
    duration: number,
    type: OscillatorType = 'triangle',
    vol = 0.14,
    delay = 0,
    withReverb = false,
  ) {
    const ctx = coreAudio.ensureContext();
    if (!ctx || coreAudio.getSettings().muted) return;
    const bus = this.ensureSfxBus(ctx);
    if (!bus) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(Math.max(0.0005, vol), now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(bus.dry);
    if (withReverb && bus.wet) {
      gain.connect(bus.wet);
    }
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  /** Warm low-pass-filtered cinematic sci-fi synth voice (no harsh unfiltered chiptune buzz) */
  private playWarmSynth(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sawtooth',
    vol = 0.12,
    delay = 0,
    cutoffStart = 1600,
    cutoffEnd = 420,
    withReverb = true,
  ) {
    const ctx = coreAudio.ensureContext();
    if (!ctx || coreAudio.getSettings().muted) return;
    const bus = this.ensureSfxBus(ctx);
    if (!bus) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(24, freq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + duration);
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.1, now);
    filter.frequency.setValueAtTime(Math.max(120, cutoffStart), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, cutoffEnd), now + duration);
    const atk = Math.min(0.018, duration * 0.2);
    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, vol), now + atk);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(bus.dry);
    if (withReverb && bus.wet) {
      gain.connect(bus.wet);
    }
    osc.start(now);
    osc.stop(now + duration + 0.035);
  }

  private playNoise(
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    q = 1.2,
    vol = 0.1,
    delay = 0,
    endFreq?: number,
    withReverb = false,
  ) {
    const ctx = coreAudio.ensureContext();
    if (!ctx || coreAudio.getSettings().muted) return;
    const bus = this.ensureSfxBus(ctx);
    if (!bus) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(30, freq), now);
    if (endFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    }
    filter.Q.setValueAtTime(q, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0005, vol), now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(bus.dry);
    if (withReverb && bus.wet) {
      gain.connect(bus.wet);
    }
    src.start(now);
    src.stop(now + duration + 0.03);
  }

  private scheduleMusicNote(
    ctx: AudioContext,
    out: AudioNode,
    time: number,
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    filterFreq = 1200,
    endFreq?: number,
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(24, freq), time);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), time + dur);
    }
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + Math.min(0.04, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0005, time + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  private scheduleMusicTick(
    ctx: AudioContext,
    out: AudioNode,
    time: number,
    freq: number,
    vol: number,
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(freq, time);
    bp.Q.setValueAtTime(3.2, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0005, time + 0.045);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(out);
    src.start(time);
    src.stop(time + 0.055);
  }

  private pumpMusicLookahead(): void {
    if (this.musicMode === 'none') return;
    if (!this.ambienceEnabled || coreAudio.getSettings().muted) return;
    const ctx = coreAudio.ensureContext();
    const out = coreAudio.getMusicNode();
    if (!ctx || !out || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    if (this.musicNextNoteTime < now - 0.15) {
      this.musicNextNoteTime = now + 0.04;
    }

    const lookahead = now + 0.24;
    while (this.musicNextNoteTime < lookahead) {
      const t = this.musicNextNoteTime;
      const step = this.musicStep++;

      if (this.musicMode === 'lobby') {
        // Warm futuristic Dropship pad + calm crystalline arpeggio (~92 BPM 8th notes)
        const stepDur = 0.32;
        const padNotes = [110, 110, 98, 98, 87.31, 87.31, 98, 103.83];
        if (step % 8 === 0) {
          const base = padNotes[Math.floor(step / 8) % padNotes.length];
          this.scheduleMusicNote(ctx, out, t, base, stepDur * 7.8, 'triangle', 0.065, 420);
          this.scheduleMusicNote(ctx, out, t, base * 1.5, stepDur * 7.4, 'sine', 0.032, 700);
        }
        const arp = [220, 261.63, 329.63, 392, 329.63, 261.63, 440, 329.63];
        if (step % 2 === 0) {
          const n = arp[Math.floor(step / 2) % arp.length];
          this.scheduleMusicNote(ctx, out, t, n, 0.42, 'sine', 0.028, 1500);
        }
        this.musicNextNoteTime += stepDur;
      } else if (this.musicMode === 'explore') {
        // Eerie dark space suspense: sparse bass pulse + lonely radar bells (~78 BPM)
        const stepDur = 0.38;
        if (step % 16 === 0) {
          const root = step % 32 === 0 ? 55 : 51.91; // A1 -> G#1 tension
          this.scheduleMusicNote(ctx, out, t, root, stepDur * 14, 'sine', 0.085, 220);
        }
        if (step % 8 === 0) {
          this.scheduleMusicNote(ctx, out, t, 110, 0.32, 'triangle', 0.038, 280, 96);
        }
        if (step % 12 === 5) {
          const eerie = [523.25, 493.88, 622.25, 466.16][Math.floor(step / 12) % 4];
          this.scheduleMusicNote(ctx, out, t, eerie, 0.72, 'sine', 0.024, 1800);
        }
        if (step % 16 === 10) {
          this.scheduleMusicTick(ctx, out, t, 2200, 0.014);
        }
        this.musicNextNoteTime += stepDur;
      } else if (this.musicMode === 'crisis') {
        // Sabotage crisis: driving 132-146 BPM heartbeat sub-bass + alarm radar ping!
        const stepDur = this.musicUrgent ? 0.205 : 0.227;
        const bassSeq = [65.41, 65.41, 77.78, 65.41, 61.74, 65.41, 73.42, 61.74];
        const b = bassSeq[step % bassSeq.length];
        this.scheduleMusicNote(
          ctx,
          out,
          t,
          b,
          stepDur * 0.85,
          'sawtooth',
          this.musicUrgent ? 0.095 : 0.075,
          this.musicUrgent ? 480 : 360,
          b * 0.92,
        );
        if (step % 2 === 1) {
          this.scheduleMusicTick(ctx, out, t, 1900, this.musicUrgent ? 0.042 : 0.028);
        }
        if (step % 4 === 0) {
          const ping = this.musicUrgent ? 880 : 698.46;
          this.scheduleMusicNote(ctx, out, t, ping, 0.14, 'triangle', 0.045, 1900, ping * 0.88);
        }
        this.musicNextNoteTime += stepDur;
      } else if (this.musicMode === 'meeting') {
        // Investigative noir meeting groove (~104 BPM)
        const stepDur = this.musicUrgent ? 0.25 : 0.285;
        const groove = [98, 0, 98, 116.54, 130.81, 0, 116.54, 92.5];
        const note = groove[step % groove.length];
        if (note > 0) {
          this.scheduleMusicNote(ctx, out, t, note, stepDur * 0.9, 'triangle', 0.072, 460);
        }
        if (step % 2 === 0) {
          this.scheduleMusicTick(ctx, out, t, this.musicUrgent ? 2600 : 1650, this.musicUrgent ? 0.032 : 0.02);
        }
        if (step % 8 === 4) {
          const chord = step % 16 === 4 ? 293.66 : 277.18;
          this.scheduleMusicNote(ctx, out, t, chord, 0.45, 'sine', 0.03, 950);
        }
        this.musicNextNoteTime += stepDur;
      }
    }
  }

  setMusicMode(mode: AmongMusicMode, urgent = false): void {
    const modeChanged = this.musicMode !== mode;
    this.musicMode = mode;
    this.musicUrgent = urgent;

    if (mode === 'none') {
      if (this.musicTimer !== null) {
        window.clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
      return;
    }

    if (modeChanged) {
      this.musicStep = 0;
      const ctx = coreAudio.ensureContext();
      if (ctx) this.musicNextNoteTime = ctx.currentTime + 0.05;
    }

    if (this.musicTimer === null && typeof window !== 'undefined') {
      this.musicTimer = window.setInterval(() => this.pumpMusicLookahead(), 85);
    }
  }

  isAmbienceEnabled(): boolean {
    return this.ambienceEnabled;
  }

  setAmbienceEnabled(enabled: boolean): void {
    this.ambienceEnabled = enabled;
    if (!enabled) {
      this.stopAmbience();
    } else {
      this.startAmbience();
    }
  }

  startAmbience(): void {
    if (!this.ambienceEnabled || this.ambienceNodes) return;
    const ctx = coreAudio.ensureContext();
    // Route ambient ship engine hum through coreAudio MUSIC bus so portal Music slider controls it!
    const out = coreAudio.getMusicNode();
    if (!ctx || !out || coreAudio.getSettings().muted) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.04, ctx.currentTime + 0.9);
    master.connect(out);

    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.setValueAtTime(52, ctx.currentTime);
    const gA = ctx.createGain();
    gA.gain.setValueAtTime(0.5, ctx.currentTime);
    oscA.connect(gA);
    gA.connect(master);

    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.setValueAtTime(104, ctx.currentTime);
    const gB = ctx.createGain();
    gB.gain.setValueAtTime(0.18, ctx.currentTime);
    oscB.connect(gB);
    gB.connect(master);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    noise.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(145, ctx.currentTime);
    lp.Q.setValueAtTime(0.75, ctx.currentTime);
    const gN = ctx.createGain();
    gN.gain.setValueAtTime(0.28, ctx.currentTime);
    noise.connect(lp);
    lp.connect(gN);
    gN.connect(master);

    oscA.start();
    oscB.start();
    noise.start();

    this.ambienceNodes = {
      stop: () => {
        try {
          const now = ctx.currentTime;
          master.gain.cancelScheduledValues(now);
          master.gain.setValueAtTime(Math.max(0.001, master.gain.value), now);
          master.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
          window.setTimeout(() => {
            try {
              oscA.stop();
              oscB.stop();
              noise.stop();
              master.disconnect();
            } catch {
              // ignore already stopped
            }
          }, 280);
        } catch {
          // ignore
        }
      },
    };
  }

  stopAmbience(): void {
    if (!this.ambienceNodes) return;
    const nodes = this.ambienceNodes;
    this.ambienceNodes = null;
    nodes.stop();
  }

  stopAll(): void {
    this.setMusicMode('none');
    this.stopAmbience();
  }

  /** Metallic grate vs cushioned cabin deck footsteps with distance attenuation & natural pitch jitter */
  playStep(surface: FootstepSurface = 'metal', distanceGain = 1) {
    const scale = Math.max(0, Math.min(1, distanceGain));
    if (scale <= 0.03) return;
    const jitter = 0.9 + Math.random() * 0.22;
    if (surface === 'metal') {
      this.playNoise(0.03, 'bandpass', 1480 * jitter, 2.8, 0.044 * scale, 0, 920 * jitter);
      this.playTone(125 * jitter, 58, 0.04, 'triangle', 0.042 * scale);
      this.playTone(430 * jitter, 290, 0.025, 'sine', 0.018 * scale);
    } else {
      this.playNoise(0.036, 'lowpass', 760 * jitter, 1.3, 0.042 * scale, 0, 340);
      this.playTone(92 * jitter, 48, 0.045, 'sine', 0.04 * scale);
    }
  }

  playTaskComplete() {
    // Warm filtered crystalline sci-fi completion triad + airy shimmer
    this.playWarmSynth(523.25, 523.25, 0.16, 'triangle', 0.11, 0, 2200, 900, true);
    this.playWarmSynth(659.25, 659.25, 0.18, 'triangle', 0.12, 0.08, 2400, 1000, true);
    this.playWarmSynth(783.99, 1046.5, 0.36, 'sine', 0.14, 0.16, 3000, 1200, true);
    this.playWarmSynth(523.25, 523.25, 0.36, 'sawtooth', 0.045, 0.16, 1100, 480, true);
    this.playNoise(0.09, 'bandpass', 3200, 1.8, 0.028, 0.16, 4600, true);
  }

  playVent(distanceGain = 1) {
    const scale = Math.max(0, Math.min(1, distanceGain));
    if (scale <= 0.04) return;
    // Metallic grate clank + hollow duct vacuum whoosh
    this.playNoise(0.07, 'highpass', 1900, 2.4, 0.11 * scale, 0, 900, true);
    this.playTone(360, 118, 0.11, 'square', 0.07 * scale, 0, true);
    this.playNoise(0.18, 'bandpass', 540, 1.8, 0.15 * scale, 0.03, 150, true);
    this.playTone(210, 74, 0.17, 'sawtooth', 0.095 * scale, 0.03, true);
  }

  playKill() {
    this.playTone(190, 42, 0.28, 'sawtooth', 0.22, 0, true);
    this.playTone(480, 90, 0.18, 'square', 0.14, 0.04, true);
    this.playNoise(0.16, 'bandpass', 620, 1.4, 0.14, 0.02, 160, true);
  }

  /** Dramatic Among Us violin sting + layered weapon SFX per execution type */
  playKillAnimation(kind: KillAnimationKind) {
    this.playTone(740, 698, 0.35, 'sawtooth', 0.15, 0, true);
    this.playTone(784, 735, 0.35, 'sawtooth', 0.12, 0.02, true);
    this.playTone(110, 45, 0.5, 'triangle', 0.22, 0.05, true);

    if (kind === 'gun') {
      this.playTone(260, 75, 0.12, 'square', 0.16, 0.42);
      this.playNoise(0.14, 'lowpass', 2400, 0.9, 0.28, 0.72, 220, true);
      this.playTone(920, 65, 0.22, 'sawtooth', 0.24, 0.72, true);
      this.playTone(160, 38, 0.28, 'square', 0.18, 0.74, true);
      this.playNoise(0.06, 'highpass', 4200, 3.0, 0.06, 0.95);
    } else if (kind === 'tongue') {
      this.playTone(220, 520, 0.14, 'sawtooth', 0.13, 0.35);
      this.playNoise(0.18, 'bandpass', 1400, 2.5, 0.2, 0.54, 420, true);
      this.playTone(640, 95, 0.24, 'sawtooth', 0.22, 0.56, true);
      this.playTone(180, 48, 0.26, 'square', 0.16, 0.62);
    } else if (kind === 'neck_snap') {
      this.playTone(190, 110, 0.14, 'triangle', 0.14, 0.42);
      this.playNoise(0.08, 'highpass', 1600, 2.0, 0.24, 0.72, undefined, true);
      this.playTone(880, 120, 0.09, 'square', 0.24, 0.72, true);
      this.playTone(420, 65, 0.16, 'sawtooth', 0.19, 0.76);
    } else {
      this.playNoise(0.07, 'highpass', 2600, 1.5, 0.14, 0.42);
      this.playTone(680, 180, 0.1, 'sawtooth', 0.18, 0.42);
      this.playNoise(0.08, 'highpass', 2900, 1.5, 0.16, 0.6);
      this.playTone(720, 160, 0.1, 'sawtooth', 0.2, 0.6);
      this.playNoise(0.12, 'bandpass', 1800, 1.2, 0.2, 0.78, 320, true);
      this.playTone(540, 70, 0.22, 'square', 0.22, 0.78, true);
    }
  }

  playSheriffShot(hit: boolean, distanceGain = 1) {
    const scale = Math.max(0.25, Math.min(1, distanceGain));
    this.playNoise(0.14, 'lowpass', 2800, 0.9, 0.26 * scale, 0, 260, true);
    this.playTone(960, 80, 0.19, 'sawtooth', 0.2 * scale, 0, true);
    this.playTone(180, 42, 0.24, 'square', 0.16 * scale, 0.02, true);
    if (hit) {
      this.playTone(523.25, 783.99, 0.2, 'triangle', 0.12 * scale, 0.12, true);
    } else {
      this.playTone(320, 95, 0.34, 'sawtooth', 0.14 * scale, 0.1, true);
    }
  }

  playShieldCast(distanceGain = 1) {
    const scale = Math.max(0.2, Math.min(1, distanceGain));
    this.playTone(523.25, 1046.5, 0.34, 'sine', 0.11 * scale, 0, true);
    this.playTone(659.25, 1318.5, 0.32, 'triangle', 0.08 * scale, 0.04, true);
    this.playNoise(0.22, 'highpass', 3800, 1.8, 0.045 * scale, 0.02, 5200, true);
  }

  playShieldBreak(distanceGain = 1) {
    const scale = Math.max(0.25, Math.min(1, distanceGain));
    // Crisp cyan energy barrier deflection + crystalline shatter!
    this.playTone(1240, 280, 0.24, 'triangle', 0.17 * scale, 0, true);
    this.playTone(880, 420, 0.18, 'sine', 0.14 * scale, 0.03, true);
    this.playNoise(0.18, 'highpass', 2600, 2.2, 0.18 * scale, 0, 900, true);
    this.playTone(190, 92, 0.22, 'square', 0.12 * scale, 0.02, true);
  }

  playGuardianAwaken() {
    this.playTone(440, 440, 0.26, 'sine', 0.12, 0, true);
    this.playTone(554.37, 554.37, 0.28, 'sine', 0.12, 0.1, true);
    this.playTone(659.25, 880, 0.45, 'triangle', 0.14, 0.2, true);
  }

  playJesterVictory() {
    // Mischievous warm filtered brass & bell carnival fanfare (no raw 8-bit square buzz!)
    const notes = [392, 466.16, 523.25, 587.33, 554.37, 659.25, 783.99];
    notes.forEach((f, idx) => {
      this.playWarmSynth(
        f,
        f * 1.012,
        idx === notes.length - 1 ? 0.42 : 0.17,
        idx % 2 === 0 ? 'sawtooth' : 'triangle',
        0.105,
        idx * 0.095,
        1800,
        620,
        true,
      );
    });
    this.playWarmSynth(196, 196, 0.55, 'triangle', 0.11, 0.55, 700, 320, true);
  }

  playMeetingAlarm() {
    for (let i = 0; i < 3; i++) {
      this.playTone(620, 440, 0.18, 'sawtooth', 0.16, i * 0.21, true);
    }
  }

  playReportHorn() {
    this.playTone(145, 58, 0.34, 'sawtooth', 0.22, 0, true);
    this.playNoise(0.22, 'lowpass', 900, 1.0, 0.14, 0, 180, true);
    this.playTone(520, 760, 0.22, 'sawtooth', 0.16, 0.04, true);
    this.playTone(760, 490, 0.4, 'sawtooth', 0.16, 0.26, true);
    this.playTone(95, 42, 0.46, 'triangle', 0.2, 0.3, true);
  }

  playEmergencyKlaxon() {
    this.playTone(440, 390, 0.19, 'sawtooth', 0.19, 0, true);
    this.playTone(554, 493, 0.19, 'square', 0.11, 0, true);
    this.playTone(440, 390, 0.24, 'sawtooth', 0.2, 0.25, true);
    this.playTone(554, 493, 0.24, 'square', 0.12, 0.25, true);
    this.playTone(310, 160, 0.32, 'triangle', 0.15, 0.55, true);
  }

  playSabotageAlert(kind?: SabotageKind) {
    if (kind === 'lights') {
      // Dramatic electrical power-down droop + breaker clunk
      this.playNoise(0.06, 'bandpass', 1200, 2.5, 0.16, 0, 400, true);
      this.playTone(320, 58, 0.52, 'sawtooth', 0.15, 0.03, true);
      this.playTone(180, 44, 0.55, 'triangle', 0.14, 0.05, true);
      return;
    }
    if (kind === 'comms') {
      // Radio static disruption + descending carrier loss
      this.playNoise(0.32, 'bandpass', 2400, 1.4, 0.16, 0, 900, true);
      this.playTone(1180, 340, 0.24, 'square', 0.11, 0.04, true);
      this.playTone(820, 190, 0.26, 'sawtooth', 0.09, 0.18, true);
      return;
    }
    // Resonant Red Alert klaxon for Reactor / O2
    this.playTone(410, 275, 0.26, 'sawtooth', 0.15, 0, true);
    this.playTone(205, 138, 0.26, 'triangle', 0.12, 0, true);
    this.playTone(410, 275, 0.26, 'sawtooth', 0.15, 0.31, true);
    this.playTone(205, 138, 0.26, 'triangle', 0.12, 0.31, true);
    this.playNoise(0.14, 'bandpass', 650, 2.0, 0.06, 0.02);
  }

  playVoteLock() {
    this.playTone(460, 620, 0.09, 'triangle', 0.12);
    this.playNoise(0.03, 'highpass', 2200, 1.2, 0.04);
  }

  playVotePop(idx: number) {
    const base = 360 + Math.min(idx, 10) * 28;
    this.playTone(base, base * 1.28, 0.075, 'triangle', 0.13);
  }

  playVoteVerdict(ejected: boolean) {
    if (ejected) {
      this.playTone(210, 62, 0.36, 'sawtooth', 0.2, 0, true);
      this.playTone(320, 180, 0.28, 'triangle', 0.16, 0.05, true);
      this.playNoise(0.24, 'lowpass', 650, 1.0, 0.12, 0, 120, true);
    } else {
      this.playTone(340, 300, 0.16, 'sine', 0.13, 0);
      this.playTone(280, 260, 0.22, 'sine', 0.12, 0.16);
    }
  }

  playDropshipBeam() {
    if (!this.canPlayThrottled('dropship_beam', 240)) return;
    this.playTone(280, 960, 0.26, 'sine', 0.11, 0, true);
    this.playTone(420, 1280, 0.22, 'triangle', 0.07, 0.06, true);
  }

  playTrashRumble() {
    this.playNoise(0.24, 'lowpass', 240, 1.3, 0.16, 0, 95, true);
    this.playTone(95, 58, 0.22, 'sawtooth', 0.08, 0, true);
  }

  playEject() {
    // Airlock depressurization hiss + hollow cosmic wind + low rumble
    this.playNoise(0.26, 'highpass', 2600, 1.3, 0.14, 0, 650, true);
    this.playTone(290, 68, 0.92, 'sine', 0.16, 0.05, true);
    this.playNoise(0.75, 'bandpass', 520, 1.4, 0.11, 0.12, 110, true);
  }

  playShapeshift(distanceGain = 1) {
    const scale = Math.max(0.15, Math.min(1, distanceGain));
    this.playTone(260, 620, 0.16, 'sine', 0.12 * scale, 0, true);
    this.playTone(520, 240, 0.18, 'triangle', 0.11 * scale, 0.12, true);
    this.playNoise(0.16, 'bandpass', 1100, 2.0, 0.08 * scale, 0.04, 380);
  }

  playCountdownTick(secLeft: number) {
    if (secLeft <= 0) {
      // Deep thruster ignition + warm sci-fi liftoff chord
      this.playNoise(0.38, 'lowpass', 580, 1.0, 0.15, 0, 180, true);
      this.playWarmSynth(146.83, 293.66, 0.45, 'sawtooth', 0.12, 0, 1500, 620, true);
      this.playWarmSynth(440, 587.33, 0.42, 'triangle', 0.11, 0.04, 2400, 950, true);
      this.playWarmSynth(880, 1174.66, 0.38, 'sine', 0.08, 0.08, 3200, 1400, true);
    } else if (secLeft <= 3) {
      // Deep cabin telemetry sub-pulse + crisp harmonic confirmation
      this.playWarmSynth(110, 64, 0.15, 'triangle', 0.12, 0, 460, 180, false);
      this.playWarmSynth(622.25, 587.33, 0.13, 'sine', 0.11, 0, 2200, 900, true);
      this.playNoise(0.025, 'bandpass', 2400, 2.2, 0.035);
    } else {
      this.playWarmSynth(96, 60, 0.1, 'sine', 0.075, 0, 340, 160, false);
      this.playWarmSynth(466.16, 440, 0.09, 'sine', 0.065, 0, 1700, 750, true);
    }
  }

  playShhh() {
    this.playTone(180, 90, 0.45, 'sine', 0.14, 0, true);
    this.playTone(540, 320, 0.35, 'triangle', 0.09, 0.06, true);
    this.playNoise(0.32, 'highpass', 3600, 1.4, 0.06, 0.08, 2200);
  }

  playChatPop() {
    if (!this.canPlayThrottled('chat_pop', 200)) return;
    this.playTone(580, 760, 0.055, 'sine', 0.07);
  }

  playVoteReveal() {
    this.playTone(320, 440, 0.12, 'triangle', 0.13, 0);
    this.playTone(440, 560, 0.16, 'triangle', 0.14, 0.11);
  }

  playLaser() {
    this.playTone(980, 220, 0.11, 'sawtooth', 0.09, 0, true);
    this.playNoise(0.08, 'bandpass', 1800, 1.8, 0.075, 0, 340);
  }

  playCardSwipe(ok: boolean) {
    this.playNoise(0.11, 'bandpass', 1350, 2.0, 0.08, 0, 900);
    if (ok) {
      this.playTone(620, 920, 0.12, 'sine', 0.12, 0.04);
    } else {
      this.playTone(220, 140, 0.18, 'sawtooth', 0.12, 0.04);
    }
  }

  playWireSnap() {
    this.playNoise(0.055, 'highpass', 3200, 2.0, 0.09);
    this.playTone(420, 880, 0.06, 'triangle', 0.11);
  }

  playManifoldBeep(num: number) {
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
    const freq = scale[Math.max(0, Math.min(scale.length - 1, num - 1))];
    this.playTone(freq, freq * 1.03, 0.11, 'sine', 0.13);
  }

  playErrorBuzz() {
    this.playTone(170, 110, 0.22, 'sawtooth', 0.14, 0);
    this.playTone(140, 95, 0.2, 'square', 0.09, 0.06);
  }

  playDistributorLock(ok: boolean) {
    if (ok) {
      this.playNoise(0.05, 'bandpass', 1900, 2.5, 0.1);
      this.playTone(520, 740, 0.1, 'triangle', 0.13);
    } else {
      this.playErrorBuzz();
    }
  }

  playSteeringLock() {
    this.playTone(580, 580, 0.07, 'sine', 0.12, 0);
    this.playTone(880, 1040, 0.14, 'triangle', 0.14, 0.08);
  }

  playEngineAlign() {
    this.playTone(329.63, 440, 0.14, 'sine', 0.12, 0);
    this.playTone(493.88, 659.25, 0.22, 'triangle', 0.13, 0.1);
  }

  playDoorSlam(distanceGain = 1) {
    const scale = Math.max(0, Math.min(1, distanceGain));
    if (scale <= 0.04) return;
    // Hydraulic hiss + heavy steel blast-door slam
    this.playNoise(0.09, 'highpass', 2400, 1.6, 0.08 * scale, 0, 1100);
    this.playNoise(0.2, 'lowpass', 460, 1.5, 0.24 * scale, 0.03, 85, true);
    this.playTone(135, 38, 0.22, 'triangle', 0.2 * scale, 0.03, true);
  }

  playTypewriterTick() {
    this.playNoise(0.018, 'highpass', 2400, 1.8, 0.04);
  }

  playMedbayHum() {
    this.playTone(280, 460, 0.35, 'sine', 0.08, 0, true);
    this.playTone(560, 320, 0.35, 'triangle', 0.05, 0.18, true);
  }

  playClick() {
    if (!this.canPlayThrottled('ui_click', 180)) return;
    // Crisp damped glass/console micro-click
    this.playNoise(0.018, 'bandpass', 2600, 2.6, 0.045, 0, 1400);
    this.playWarmSynth(640, 510, 0.035, 'sine', 0.04, 0, 1800, 800, false);
  }

  /** Heavy tactile breaker toggle switch snap */
  playSwitchClack(on: boolean) {
    this.playNoise(0.036, 'bandpass', on ? 1850 : 1250, 2.4, 0.13, 0, on ? 950 : 620);
    this.playTone(on ? 210 : 155, on ? 118 : 82, 0.055, 'triangle', 0.14);
    this.playTone(on ? 680 : 420, on ? 540 : 300, 0.032, 'sine', 0.06, 0.01);
  }

  /** Spring-loaded heavy mechanical lever pull / latch */
  playLeverPull() {
    if (!this.canPlayThrottled('lever_pull', 140)) return;
    this.playNoise(0.075, 'bandpass', 980, 2.0, 0.12, 0, 420);
    this.playTone(175, 92, 0.09, 'triangle', 0.13);
  }

  /** Recessed industrial keypad press tone + physical key clack */
  playKeypadBeep(digit?: number) {
    const pitch = digit !== undefined ? 480 + (digit % 10) * 34 : 620;
    this.playNoise(0.016, 'highpass', 2800, 2.2, 0.055);
    this.playTone(pitch, pitch * 1.04, 0.065, 'sine', 0.1);
  }

  /** Knurled rotary radio potentiometer micro-detent tick */
  playKnobTick() {
    if (!this.canPlayThrottled('knob_tick', 55)) return;
    this.playNoise(0.014, 'bandpass', 3100, 3.2, 0.05, 0, 1800);
    this.playTone(440, 290, 0.022, 'triangle', 0.045);
  }

  /** Hexagonal shield cell energy charge chime */
  playShieldCell(level = 1) {
    const base = 360 + Math.min(7, level) * 58;
    this.playWarmSynth(base, base * 1.25, 0.16, 'triangle', 0.11, 0, 2400, 900, true);
    this.playNoise(0.045, 'highpass', 3400, 1.8, 0.045);
  }

  /** Star-chart navigation waypoint lock chime */
  playCourseWaypoint(step: number) {
    const scale = [392, 493.88, 587.33, 783.99];
    const freq = scale[Math.max(0, Math.min(scale.length - 1, step))];
    this.playTone(freq, freq * 1.08, 0.14, 'sine', 0.13, 0, true);
    this.playTone(freq * 1.5, freq * 1.5, 0.11, 'triangle', 0.06, 0.03, true);
  }

  playVictory(won: boolean) {
    if (won) {
      // Rich warm low-pass-filtered sci-fi synth brass triumph chord (A major)
      this.playWarmSynth(220, 220, 0.52, 'sawtooth', 0.09, 0, 980, 420, true);
      this.playWarmSynth(440, 440, 0.22, 'triangle', 0.12, 0, 1900, 850, true);
      this.playWarmSynth(554.37, 554.37, 0.22, 'triangle', 0.12, 0.12, 2100, 900, true);
      this.playWarmSynth(659.25, 880, 0.56, 'sawtooth', 0.11, 0.24, 2400, 780, true);
      this.playWarmSynth(440, 440, 0.56, 'sine', 0.1, 0.24, 1600, 700, true);
    } else {
      // Deep atmospheric minor defeat brass swell
      this.playWarmSynth(146.83, 110, 0.65, 'sawtooth', 0.11, 0, 760, 260, true);
      this.playWarmSynth(329.63, 293.66, 0.26, 'triangle', 0.1, 0, 1100, 450, true);
      this.playWarmSynth(261.63, 196, 0.58, 'sawtooth', 0.1, 0.22, 920, 310, true);
    }
  }
}

export const amongAudio = new AmongSunAudio();
