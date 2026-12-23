import { coreAudio } from '../../engine/audio';
import type { KillAnimationKind } from './types';

class AmongSunAudio {
  private noiseBuf: AudioBuffer | null = null;
  private ambienceEnabled = true;
  private ambienceNodes: { stop: () => void } | null = null;

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuf && this.noiseBuf.sampleRate === ctx.sampleRate) {
      return this.noiseBuf;
    }
    const len = Math.max(1, Math.floor(ctx.sampleRate * 1.2));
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
  ) {
    const ctx = coreAudio.ensureContext();
    const out = coreAudio.getSfxNode();
    if (!ctx || !out || coreAudio.getSettings().muted) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    q = 1.2,
    vol = 0.1,
    delay = 0,
    endFreq?: number,
  ) {
    const ctx = coreAudio.ensureContext();
    const out = coreAudio.getSfxNode();
    if (!ctx || !out || coreAudio.getSettings().muted) return;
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
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(now);
    src.stop(now + duration + 0.03);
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
    const out = coreAudio.getSfxNode();
    if (!ctx || !out || coreAudio.getSettings().muted) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.025, ctx.currentTime + 0.8);
    master.connect(out);

    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.setValueAtTime(55, ctx.currentTime);
    const gA = ctx.createGain();
    gA.gain.setValueAtTime(0.55, ctx.currentTime);
    oscA.connect(gA);
    gA.connect(master);

    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.setValueAtTime(110, ctx.currentTime);
    const gB = ctx.createGain();
    gB.gain.setValueAtTime(0.22, ctx.currentTime);
    oscB.connect(gB);
    gB.connect(master);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    noise.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(140, ctx.currentTime);
    lp.Q.setValueAtTime(0.7, ctx.currentTime);
    const gN = ctx.createGain();
    gN.gain.setValueAtTime(0.32, ctx.currentTime);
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

  playStep() {
    const f = 900 + Math.random() * 400;
    this.playNoise(0.032, 'bandpass', f, 2.2, 0.038);
    this.playTone(115 + Math.random() * 20, 60, 0.042, 'triangle', 0.032);
  }

  playTaskComplete() {
    this.playTone(523.25, 523.25, 0.11, 'sine', 0.14, 0);
    this.playTone(659.25, 659.25, 0.11, 'sine', 0.14, 0.09);
    this.playTone(783.99, 1046.5, 0.24, 'triangle', 0.17, 0.18);
    this.playNoise(0.08, 'highpass', 3200, 1.0, 0.035, 0.18);
  }

  playVent() {
    this.playNoise(0.14, 'bandpass', 520, 1.8, 0.14, 0, 180);
    this.playNoise(0.06, 'highpass', 1800, 2.0, 0.08, 0.02);
    this.playTone(220, 92, 0.15, 'sawtooth', 0.095);
    this.playTone(340, 130, 0.09, 'square', 0.055, 0.045);
  }

  playKill() {
    this.playTone(190, 42, 0.28, 'sawtooth', 0.22);
    this.playTone(480, 90, 0.18, 'square', 0.14, 0.04);
    this.playNoise(0.16, 'bandpass', 620, 1.4, 0.14, 0.02, 160);
  }

  /** Dramatic Among Us violin sting + layered noise/weapon SFX per execution type */
  playKillAnimation(kind: KillAnimationKind) {
    // Iconic dissonant horror violin stinger
    this.playTone(740, 698, 0.35, 'sawtooth', 0.15, 0);
    this.playTone(784, 735, 0.35, 'sawtooth', 0.12, 0.02);
    this.playTone(110, 45, 0.5, 'triangle', 0.22, 0.05);

    if (kind === 'gun') {
      this.playTone(260, 75, 0.12, 'square', 0.16, 0.42);
      this.playNoise(0.14, 'lowpass', 2400, 0.9, 0.28, 0.72, 220);
      this.playTone(920, 65, 0.22, 'sawtooth', 0.24, 0.72);
      this.playTone(160, 38, 0.28, 'square', 0.18, 0.74);
      this.playNoise(0.06, 'highpass', 4200, 3.0, 0.06, 0.95); // shell clink
    } else if (kind === 'tongue') {
      this.playTone(220, 520, 0.14, 'sawtooth', 0.13, 0.35);
      this.playNoise(0.18, 'bandpass', 1400, 2.5, 0.2, 0.54, 420); // visor crack + pierce
      this.playTone(640, 95, 0.24, 'sawtooth', 0.22, 0.56);
      this.playTone(180, 48, 0.26, 'square', 0.16, 0.62);
    } else if (kind === 'neck_snap') {
      this.playTone(190, 110, 0.14, 'triangle', 0.14, 0.42);
      this.playNoise(0.08, 'highpass', 1600, 2.0, 0.24, 0.72); // crisp crunch
      this.playTone(880, 120, 0.09, 'square', 0.24, 0.72);
      this.playTone(420, 65, 0.16, 'sawtooth', 0.19, 0.76);
    } else {
      // Knife triple slash stabs
      this.playNoise(0.07, 'highpass', 2600, 1.5, 0.14, 0.42);
      this.playTone(680, 180, 0.1, 'sawtooth', 0.18, 0.42);
      this.playNoise(0.08, 'highpass', 2900, 1.5, 0.16, 0.6);
      this.playTone(720, 160, 0.1, 'sawtooth', 0.2, 0.6);
      this.playNoise(0.12, 'bandpass', 1800, 1.2, 0.2, 0.78, 320);
      this.playTone(540, 70, 0.22, 'square', 0.22, 0.78);
    }
  }

  playMeetingAlarm() {
    for (let i = 0; i < 3; i++) {
      this.playTone(620, 440, 0.18, 'sawtooth', 0.16, i * 0.21);
    }
  }

  playReportHorn() {
    this.playTone(145, 58, 0.32, 'sawtooth', 0.22, 0);
    this.playNoise(0.2, 'lowpass', 900, 1.0, 0.14, 0, 180);
    this.playTone(520, 760, 0.22, 'sawtooth', 0.16, 0.04);
    this.playTone(760, 490, 0.38, 'sawtooth', 0.16, 0.26);
    this.playTone(95, 42, 0.45, 'triangle', 0.2, 0.3);
  }

  playEmergencyKlaxon() {
    this.playTone(440, 390, 0.19, 'sawtooth', 0.19, 0);
    this.playTone(554, 493, 0.19, 'square', 0.11, 0);
    this.playTone(440, 390, 0.24, 'sawtooth', 0.2, 0.25);
    this.playTone(554, 493, 0.24, 'square', 0.12, 0.25);
    this.playTone(310, 160, 0.32, 'triangle', 0.15, 0.55);
  }

  playSabotageAlert() {
    this.playTone(390, 280, 0.25, 'sawtooth', 0.13, 0);
    this.playTone(390, 280, 0.25, 'sawtooth', 0.13, 0.3);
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
      this.playTone(210, 62, 0.36, 'sawtooth', 0.2, 0);
      this.playTone(320, 180, 0.28, 'triangle', 0.16, 0.05);
      this.playNoise(0.24, 'lowpass', 650, 1.0, 0.12, 0, 120);
    } else {
      this.playTone(340, 300, 0.16, 'sine', 0.13, 0);
      this.playTone(280, 260, 0.22, 'sine', 0.12, 0.16);
    }
  }

  playDropshipBeam() {
    this.playTone(280, 960, 0.26, 'sine', 0.11, 0);
    this.playTone(420, 1280, 0.22, 'triangle', 0.07, 0.06);
  }

  playTrashRumble() {
    this.playNoise(0.24, 'lowpass', 240, 1.3, 0.16, 0, 95);
    this.playTone(95, 58, 0.22, 'sawtooth', 0.08);
  }

  playEject() {
    this.playTone(280, 75, 0.85, 'sine', 0.16);
    this.playNoise(0.42, 'bandpass', 480, 1.2, 0.09, 0.05, 110);
  }

  playShapeshift() {
    this.playTone(260, 620, 0.16, 'sine', 0.12);
    this.playTone(520, 240, 0.18, 'triangle', 0.11, 0.12);
    this.playNoise(0.16, 'bandpass', 1100, 2.0, 0.08, 0.04, 380);
  }

  playCountdownTick(secLeft: number) {
    if (secLeft <= 0) {
      this.playTone(587.33, 880, 0.28, 'triangle', 0.17, 0);
      this.playTone(880, 1174.66, 0.32, 'sine', 0.14, 0.08);
    } else if (secLeft <= 3) {
      this.playTone(660, 520, 0.11, 'triangle', 0.15);
    } else {
      this.playTone(480, 420, 0.075, 'sine', 0.09);
    }
  }

  playShhh() {
    this.playTone(180, 90, 0.45, 'sine', 0.14, 0);
    this.playTone(540, 320, 0.35, 'triangle', 0.09, 0.06);
    this.playNoise(0.32, 'highpass', 3600, 1.4, 0.06, 0.08, 2200);
  }

  playChatPop() {
    this.playTone(580, 760, 0.055, 'sine', 0.07);
  }

  playVoteReveal() {
    this.playTone(320, 440, 0.12, 'triangle', 0.13, 0);
    this.playTone(440, 560, 0.16, 'triangle', 0.14, 0.11);
  }

  playLaser() {
    this.playTone(980, 220, 0.11, 'sawtooth', 0.09);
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

  playDoorSlam() {
    this.playNoise(0.18, 'lowpass', 420, 1.4, 0.22, 0, 90);
    this.playTone(130, 42, 0.2, 'triangle', 0.18);
  }

  playTypewriterTick() {
    this.playNoise(0.018, 'highpass', 2400, 1.8, 0.04);
  }

  playMedbayHum() {
    this.playTone(280, 460, 0.35, 'sine', 0.08, 0);
    this.playTone(560, 320, 0.35, 'triangle', 0.05, 0.18);
  }

  playClick() {
    this.playTone(520, 660, 0.04, 'triangle', 0.06);
  }

  playVictory(won: boolean) {
    if (won) {
      this.playTone(440, 440, 0.14, 'triangle', 0.16, 0);
      this.playTone(554.37, 554.37, 0.14, 'triangle', 0.16, 0.13);
      this.playTone(659.25, 880, 0.35, 'triangle', 0.18, 0.26);
    } else {
      this.playTone(330, 290, 0.2, 'sawtooth', 0.13, 0);
      this.playTone(260, 140, 0.42, 'sawtooth', 0.15, 0.2);
    }
  }
}

export const amongAudio = new AmongSunAudio();
