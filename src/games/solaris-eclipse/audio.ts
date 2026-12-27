import { coreAudio } from '../../engine/audio';
import type { BiomeId, HeroId } from './types';

type MusicMode = 'menu' | BiomeId | 'boss' | 'none';
export type ShootWeaponType = 'bow' | 'bowCharged' | 'spear' | 'dagger' | 'plasma' | 'auto';

interface SolarisBus {
  ctx: AudioContext;
  sfxDry: GainNode;
  sfxWet: GainNode;
  musicDry: GainNode;
  musicWet: GainNode;
  sfxLimiter: DynamicsCompressorNode;
  musicLimiter: DynamicsCompressorNode;
  reverb: ConvolverNode;
  musicReverb: ConvolverNode;
  sfxReverbFilter: BiquadFilterNode;
  musicReverbFilter: BiquadFilterNode;
}

interface MusicProfile {
  bpm: number;
  rootHz: number;
  scale: number[]; // semitone offsets (Phrygian / Harmonic Minor / Dorian)
  melodyPattern: number[]; // index into scale, -1 = rest
  bassPattern: number[]; // index into scale, -1 = rest
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  intensity: number;
}

// D Pentatonic crystalline steps for rapid XP chains
const XP_PENTATONIC_HZ = [
  587.33, // D5
  698.46, // F5
  783.99, // G5
  880.0, // A5
  1046.5, // C6
  1174.66, // D6
  1396.91, // F6
  1567.98, // G6
  1760.0, // A6
  2093.0, // C7
];

function semiToHz(rootHz: number, semi: number): number {
  return rootHz * Math.pow(2, semi / 12);
}

function jitter(val: number, pct = 0.045): number {
  return val * (1 + (Math.random() * 2 - 1) * pct);
}

const MUSIC_PROFILES: Record<Exclude<MusicMode, 'none'>, MusicProfile> = {
  menu: {
    bpm: 78,
    rootHz: 146.83, // D3
    scale: [0, 1, 3, 5, 7, 8, 10, 12], // D Phrygian
    melodyPattern: [0, -1, 4, -1, 5, -1, 4, 2, 1, -1, 3, -1, 4, -1, -1, -1],
    bassPattern: [0, -1, -1, -1, -1, -1, -1, -1, 5, -1, -1, -1, 1, -1, -1, -1],
    leadWave: 'sine',
    bassWave: 'triangle',
    intensity: 0.45,
  },
  temple: {
    bpm: 112,
    rootHz: 146.83, // D3 Harmonic Minor
    scale: [0, 2, 3, 5, 7, 8, 11, 12],
    melodyPattern: [0, -1, 3, 4, 5, -1, 4, 3, 2, -1, 6, 7, 5, -1, 4, 2],
    bassPattern: [0, -1, 0, -1, 0, -1, 5, -1, 3, -1, 3, -1, 6, -1, 4, -1],
    leadWave: 'triangle',
    bassWave: 'sawtooth',
    intensity: 0.78,
  },
  desert: {
    bpm: 120,
    rootHz: 164.81, // E3 Phrygian Dominant
    scale: [0, 1, 4, 5, 7, 8, 10, 12],
    melodyPattern: [0, 1, 4, -1, 5, 4, 1, 0, 7, -1, 5, 4, 2, 4, 1, -1],
    bassPattern: [0, -1, 0, 1, 0, -1, 4, -1, 5, -1, 4, -1, 1, -1, 0, -1],
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    intensity: 0.85,
  },
  citadel: {
    bpm: 126,
    rootHz: 130.81, // C3 Harmonic Minor
    scale: [0, 2, 3, 5, 7, 8, 11, 12],
    melodyPattern: [0, 3, 7, -1, 6, 5, 3, 2, 0, 5, 8, -1, 7, 6, 4, 3],
    bassPattern: [0, 0, -1, 0, 5, -1, 3, -1, 6, -1, 4, -1, 7, -1, 6, 4],
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    intensity: 0.92,
  },
  magma: {
    bpm: 132,
    rootHz: 123.47, // B2 Phrygian
    scale: [0, 1, 3, 5, 7, 8, 10, 12],
    melodyPattern: [0, 1, 3, 5, 4, 3, 1, 0, 7, 5, 4, 3, 5, 3, 1, 0],
    bassPattern: [0, 0, 1, 0, 0, 3, 0, 1, 5, 5, 4, 3, 1, 0, 1, 0],
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    intensity: 0.96,
  },
  void: {
    bpm: 124,
    rootHz: 138.59, // C#3 Locrian/Phrygian cosmic blend
    scale: [0, 1, 3, 6, 7, 8, 10, 12],
    melodyPattern: [0, -1, 6, 7, -1, 4, 3, 1, 7, -1, 6, 3, 4, -1, 1, 0],
    bassPattern: [0, -1, -1, 3, 0, -1, 6, -1, 4, -1, -1, 1, 3, -1, 0, -1],
    leadWave: 'triangle',
    bassWave: 'sawtooth',
    intensity: 0.9,
  },
  endless: {
    bpm: 118,
    rootHz: 146.83, // D3 Dorian/Minor
    scale: [0, 2, 3, 5, 7, 9, 10, 12],
    melodyPattern: [0, 2, 4, -1, 5, 4, 2, 3, 7, -1, 5, 4, 3, 2, 0, -1],
    bassPattern: [0, -1, 0, -1, 3, -1, 4, -1, 5, -1, 4, -1, 2, -1, 0, -1],
    leadWave: 'triangle',
    bassWave: 'sawtooth',
    intensity: 0.85,
  },
  boss: {
    bpm: 148,
    rootHz: 110.0, // A2 Phrygian Dominant (intense epic boss theme)
    scale: [0, 1, 4, 5, 7, 8, 10, 12],
    melodyPattern: [0, 1, 4, 5, 7, 5, 4, 1, 7, 8, 7, 5, 4, 5, 1, 0],
    bassPattern: [0, 0, 1, 0, 4, 0, 5, 1, 0, 0, 7, 5, 4, 1, 0, 1],
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    intensity: 1.0,
  },
};

class SolarisAudio {
  private bus: SolarisBus | null = null;
  private schedulerTimer: number | null = null;
  private mode: MusicMode = 'none';
  private step = 0;
  private nextStepTime = 0;
  private lastHitSfxAt = 0;
  private lastShootSfxAt = 0;
  private lastXpSfxAt = 0;
  private lastPillarSfxAt = 0;
  private xpChainCount = 0;
  private lastXpResetAt = 0;

  private isAudioDisabled(channel: 'sfx' | 'music'): boolean {
    const s = coreAudio.getSettings();
    if (s.muted) return true;
    return channel === 'sfx' ? s.sfxVolume <= 0.001 : s.musicVolume <= 0.001;
  }

  private createTempleImpulse(ctx: AudioContext): AudioBuffer {
    const duration = 1.15;
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    const earlyTapMs = [18, 37, 61, 89];

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        // Warm lowpass-smoothed diffuse stone tail
        const white = Math.random() * 2 - 1;
        lp = lp * 0.68 + white * 0.32;
        const decay = Math.pow(1 - t, 2.75);
        data[i] = lp * decay * 0.42;
      }
      // Subtle early stone reflections
      for (let k = 0; k < earlyTapMs.length; k++) {
        const idx = Math.floor(((earlyTapMs[k] + ch * 5) / 1000) * ctx.sampleRate);
        if (idx < length) {
          data[idx] += (0.28 - k * 0.05) * (ch === 0 ? 1 : -0.9);
        }
      }
    }
    return impulse;
  }

  private ensureBus(): SolarisBus | null {
    const ctx = coreAudio.ensureContext();
    const sfxOut = coreAudio.getSfxNode();
    const musicOut = coreAudio.getMusicNode();
    if (!ctx || !sfxOut || !musicOut) return null;

    if (this.bus && this.bus.ctx === ctx) {
      return this.bus;
    }

    const sfxLimiter = ctx.createDynamicsCompressor();
    sfxLimiter.threshold.value = -10;
    sfxLimiter.knee.value = 12;
    sfxLimiter.ratio.value = 8;
    sfxLimiter.attack.value = 0.003;
    sfxLimiter.release.value = 0.14;
    sfxLimiter.connect(sfxOut);

    const musicLimiter = ctx.createDynamicsCompressor();
    musicLimiter.threshold.value = -10;
    musicLimiter.knee.value = 14;
    musicLimiter.ratio.value = 5;
    musicLimiter.attack.value = 0.008;
    musicLimiter.release.value = 0.22;
    musicLimiter.connect(musicOut);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.createTempleImpulse(ctx);

    // Balanced SFX vs Music mix so combat music & boss horn shine clearly underneath SFX!
    const sfxDry = ctx.createGain();
    sfxDry.gain.value = 0.72;
    sfxDry.connect(sfxLimiter);

    const sfxWet = ctx.createGain();
    sfxWet.gain.value = 0.22;
    const sfxReverbFilter = ctx.createBiquadFilter();
    sfxReverbFilter.type = 'lowpass';
    sfxReverbFilter.frequency.value = 2600;
    sfxWet.connect(reverb);
    reverb.connect(sfxReverbFilter);
    sfxReverbFilter.connect(sfxLimiter);

    const musicDry = ctx.createGain();
    musicDry.gain.value = 1.02;
    musicDry.connect(musicLimiter);

    // Dedicated light music reverb convolver so music never leaks into sfxGain
    const musicReverb = ctx.createConvolver();
    musicReverb.buffer = reverb.buffer;
    const musicWet = ctx.createGain();
    musicWet.gain.value = 0.34;
    const musicReverbFilter = ctx.createBiquadFilter();
    musicReverbFilter.type = 'lowpass';
    musicReverbFilter.frequency.value = 1900;
    musicWet.connect(musicReverb);
    musicReverb.connect(musicReverbFilter);
    musicReverbFilter.connect(musicLimiter);

    this.bus = {
      ctx,
      sfxDry,
      sfxWet,
      musicDry,
      musicWet,
      sfxLimiter,
      musicLimiter,
      reverb,
      musicReverb,
      sfxReverbFilter,
      musicReverbFilter,
    };
    return this.bus;
  }

  private connectSfx(node: AudioNode, bus: SolarisBus, wetAmount = 0.35): void {
    if (!coreAudio.tryAcquireVoice(0.22, 24)) return;
    node.connect(bus.sfxDry);
    if (wetAmount > 0.01) {
      const send = bus.ctx.createGain();
      send.gain.value = wetAmount;
      node.connect(send);
      send.connect(bus.sfxWet);
    }
  }

  private connectMusic(node: AudioNode, bus: SolarisBus, wetAmount = 0.45): void {
    node.connect(bus.musicDry);
    if (wetAmount > 0.01) {
      const send = bus.ctx.createGain();
      send.gain.value = wetAmount;
      node.connect(send);
      send.connect(bus.musicWet);
    }
  }

  setMusicMode(mode: MusicMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.stopMusicLoop();
    if (mode !== 'none') {
      this.startMusicLoop();
    }
  }

  stopAll(): void {
    this.mode = 'none';
    this.stopMusicLoop();
    if (this.bus) {
      const b = this.bus;
      this.bus = null;
      for (const n of [
        b.sfxDry,
        b.sfxWet,
        b.musicDry,
        b.musicWet,
        b.reverb,
        b.musicReverb,
        b.sfxReverbFilter,
        b.musicReverbFilter,
        b.sfxLimiter,
        b.musicLimiter,
      ]) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
    }
  }

  private stopMusicLoop(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  /** True Web Audio API currentTime lookahead scheduler */
  private startMusicLoop(): void {
    this.step = 0;
    this.nextStepTime = 0;

    const lookaheadSec = 0.16;
    this.schedulerTimer = window.setInterval(() => {
      if (this.mode === 'none' || this.isAudioDisabled('music')) return;
      const bus = this.ensureBus();
      if (!bus || bus.ctx.state !== 'running') return;

      const ctx = bus.ctx;
      const profile = MUSIC_PROFILES[this.mode];
      const stepDur = 60 / profile.bpm / 4; // 16th-note grid

      // Recover cleanly after tab suspension or first frame
      if (this.nextStepTime < ctx.currentTime - 0.25 || this.nextStepTime === 0) {
        this.nextStepTime = ctx.currentTime + 0.04;
      }

      while (this.nextStepTime < ctx.currentTime + lookaheadSec) {
        try {
          this.scheduleMusicStep(bus, profile, this.step, this.nextStepTime, stepDur);
        } catch {
          // ignore transient audio glitches
        }
        this.nextStepTime += stepDur;
        this.step = (this.step + 1) % 64;
      }
    }, 25);
  }

  private scheduleMusicStep(
    bus: SolarisBus,
    profile: MusicProfile,
    step: number,
    t: number,
    stepDur: number,
  ): void {
    const ctx = bus.ctx;
    const isMenu = this.mode === 'menu';
    const isBoss = this.mode === 'boss';
    const barStep = step % 16;

    // 1. Deep Atmospheric Temple Drone (menu & sparse combat glue)
    if (step % 16 === 0) {
      const droneFreq = profile.rootHz * 0.5;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc2.type = isBoss ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(droneFreq, t);
      osc2.frequency.setValueAtTime(droneFreq * 1.498, t); // fifth harmonic drone
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isMenu ? 220 : isBoss ? 380 : 280, t);

      const dur = stepDur * 15.5;
      const peak = isMenu ? 0.14 : isBoss ? 0.1 : 0.075;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(lp);
      osc2.connect(lp);
      lp.connect(gain);
      this.connectMusic(gain, bus, 0.7);
      osc.start(t);
      osc2.start(t);
      osc.stop(t + dur + 0.04);
      osc2.stop(t + dur + 0.04);
    }

    // 2. Rhythmic Sub-Bass Pulse
    const bassNoteIdx = profile.bassPattern[barStep];
    if (bassNoteIdx >= 0 && (!isMenu || barStep % 8 === 0)) {
      const semi = profile.scale[bassNoteIdx % profile.scale.length];
      const freq = semiToHz(profile.rootHz * 0.5, semi);
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = profile.bassWave;
      osc.frequency.setValueAtTime(freq, t);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isBoss ? 520 : 340, t);
      lp.frequency.exponentialRampToValueAtTime(110, t + stepDur * 1.8);

      const dur = isMenu ? stepDur * 6 : stepDur * (isBoss ? 1.5 : 1.9);
      const peak = isMenu ? 0.11 : isBoss ? 0.175 : 0.135;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(lp);
      lp.connect(gain);
      this.connectMusic(gain, bus, isMenu ? 0.5 : 0.2);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }

    // 3. Mythological Melodic Arpeggio / Pluck Layer
    const melIdx = profile.melodyPattern[barStep];
    if (melIdx >= 0) {
      const semi = profile.scale[melIdx % profile.scale.length];
      const octaveMult = step >= 32 && barStep % 4 === 0 ? 2 : 1;
      const freq = semiToHz(profile.rootHz, semi) * octaveMult;

      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = profile.leadWave;
      osc.frequency.setValueAtTime(freq, t);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isBoss ? 2200 : isMenu ? 1200 : 1650, t);
      lp.frequency.exponentialRampToValueAtTime(340, t + stepDur * 2.2);

      const dur = isMenu ? stepDur * 4.5 : stepDur * 1.9;
      const peak = isMenu ? 0.07 : isBoss ? 0.105 : 0.088;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(lp);
      lp.connect(gain);
      this.connectMusic(gain, bus, isMenu ? 0.85 : 0.5);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    }

    // 4. Percussion (Frame Drum / Punchy Kick + Metallic Shaker in Combat & Boss)
    if (!isMenu) {
      const kickAccent =
        barStep === 0 ||
        barStep === 6 ||
        barStep === 8 ||
        (isBoss && (barStep === 3 || barStep === 10 || barStep === 14)) ||
        (!isBoss && barStep === 12);

      if (kickAccent) {
        const strong = barStep === 0 || barStep === 8;
        const kick = ctx.createOscillator();
        const kg = ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(strong ? 128 : 96, t);
        kick.frequency.exponentialRampToValueAtTime(36, t + 0.12);
        kg.gain.setValueAtTime(strong ? 0.21 : 0.125, t);
        kg.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        kick.connect(kg);
        this.connectMusic(kg, bus, 0.15);
        kick.start(t);
        kick.stop(t + 0.15);
      }

      // Crisp metallic shaker on off-beats
      const noise = coreAudio.getNoiseBuffer();
      if (noise && (barStep % 2 === 1 || (isBoss && barStep % 2 === 0))) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(barStep % 4 === 2 ? 6800 : 5200, t);
        hp.Q.value = 3.2;
        const sg = ctx.createGain();
        const peak = barStep % 4 === 2 ? 0.045 : 0.025;
        sg.gain.setValueAtTime(peak * profile.intensity, t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        src.connect(hp);
        hp.connect(sg);
        this.connectMusic(sg, bus, 0.25);
        src.start(t, Math.random() * 0.7, 0.06);
      }

      // Boss low brass tension stabs on bar accents
      if (isBoss && (barStep === 0 || barStep === 12)) {
        const root = barStep === 0 ? profile.rootHz : semiToHz(profile.rootHz, 1);
        [root, root * 1.006].forEach((f) => {
          const br = ctx.createOscillator();
          const bp = ctx.createBiquadFilter();
          const bg = ctx.createGain();
          br.type = 'sawtooth';
          br.frequency.setValueAtTime(f, t);
          bp.type = 'lowpass';
          bp.frequency.setValueAtTime(920, t);
          bp.frequency.exponentialRampToValueAtTime(260, t + stepDur * 3.2);
          bg.gain.setValueAtTime(0.001, t);
          bg.gain.linearRampToValueAtTime(0.055, t + 0.03);
          bg.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 3.4);
          br.connect(bp);
          bp.connect(bg);
          this.connectMusic(bg, bus, 0.55);
          br.start(t);
          br.stop(t + stepDur * 3.5);
        });
      }
    }
  }

  private safeSfx(fn: (bus: SolarisBus, now: number) => void): void {
    if (this.isAudioDisabled('sfx')) return;
    try {
      const bus = this.ensureBus();
      if (!bus || bus.ctx.state !== 'running') return;
      fn(bus, bus.ctx.currentTime);
    } catch {
      // Ignore WebAudio errors on suspended/unplugged audio devices
    }
  }

  /** Layered Hero-Specific Primary Attack SFX — zero bubbly pitch-drop blips! */
  playHeroPrimary(heroId: HeroId): void {
    if (heroId === 'paladin') {
      this.playSlash(false);
    } else if (heroId === 'berserker') {
      this.playSlash(true);
    } else if (heroId === 'reaper') {
      this.playShoot('dagger');
    } else if (heroId === 'archer') {
      this.playShoot('bow');
    } else if (heroId === 'engineer') {
      this.playShoot('plasma');
    } else {
      this.playShoot('spear');
    }
  }

  /** Signature Cinematic Ultimate SFX per Hero */
  playHeroUlt(heroId: HeroId): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const noise = coreAudio.getNoiseBuffer();

      // 1. Brief dramatic bass inhale / suction sweep (0.14s)
      const inhale = ctx.createOscillator();
      const ig = ctx.createGain();
      inhale.type = 'sine';
      inhale.frequency.setValueAtTime(75, now);
      inhale.frequency.exponentialRampToValueAtTime(220, now + 0.14);
      ig.gain.setValueAtTime(0.001, now);
      ig.gain.linearRampToValueAtTime(0.18, now + 0.13);
      ig.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      inhale.connect(ig);
      this.connectSfx(ig, bus, 0.4);
      inhale.start(now);
      inhale.stop(now + 0.19);

      const t = now + 0.12;
      if (heroId === 'paladin') {
        // Heavenly Solar Pillar Boom + Radiant Choir Chime
        this.playExplosion(true);
        [293.66, 440, 587.33, 880].forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f, t + idx * 0.025);
          g.gain.setValueAtTime(0.1, t + idx * 0.025);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
          osc.connect(g);
          this.connectSfx(g, bus, 0.75);
          osc.start(t + idx * 0.025);
          osc.stop(t + 0.68);
        });
      } else if (heroId === 'oracle') {
        // Falling Meteor Barrage Whoosh + Fire Rumble
        if (noise) {
          const src = ctx.createBufferSource();
          src.buffer = noise;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1600, t);
          bp.frequency.exponentialRampToValueAtTime(240, t + 0.42);
          bp.Q.value = 1.6;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.24, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
          src.connect(bp);
          bp.connect(g);
          this.connectSfx(g, bus, 0.55);
          src.start(t, 0, 0.46);
        }
        const sub = ctx.createOscillator();
        const sg = ctx.createGain();
        sub.type = 'sawtooth';
        sub.frequency.setValueAtTime(140, t);
        sub.frequency.exponentialRampToValueAtTime(42, t + 0.45);
        sg.gain.setValueAtTime(0.16, t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
        sub.connect(sg);
        this.connectSfx(sg, bus, 0.5);
        sub.start(t);
        sub.stop(t + 0.48);
      } else if (heroId === 'reaper') {
        // Time-Slow Shadow Warp Whoosh + High Blade Resonance
        const warp = ctx.createOscillator();
        const wg = ctx.createGain();
        warp.type = 'sine';
        warp.frequency.setValueAtTime(340, now);
        warp.frequency.exponentialRampToValueAtTime(58, now + 0.42);
        wg.gain.setValueAtTime(0.22, now);
        wg.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
        warp.connect(wg);
        this.connectSfx(wg, bus, 0.7);
        warp.start(now);
        warp.stop(now + 0.46);

        [1480, 1860, 2240].forEach((f, i) => {
          const st = t + i * 0.06;
          const bl = ctx.createOscillator();
          const bg = ctx.createGain();
          bl.type = 'sawtooth';
          bl.frequency.setValueAtTime(f, st);
          bl.frequency.exponentialRampToValueAtTime(f * 0.4, st + 0.08);
          bg.gain.setValueAtTime(0.07, st);
          bg.gain.exponentialRampToValueAtTime(0.001, st + 0.09);
          bl.connect(bg);
          this.connectSfx(bg, bus, 0.55);
          bl.start(st);
          bl.stop(st + 0.1);
        });
      } else if (heroId === 'berserker') {
        // Volcanic Ground Slam + Molten Roar
        this.playExplosion(true);
        [92, 138, 184].forEach((f) => {
          const osc = ctx.createOscillator();
          const lp = ctx.createBiquadFilter();
          const g = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f * 1.25, t);
          osc.frequency.exponentialRampToValueAtTime(f * 0.65, t + 0.52);
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(780, t);
          g.gain.setValueAtTime(0.11, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.54);
          osc.connect(lp);
          lp.connect(g);
          this.connectSfx(g, bus, 0.55);
          osc.start(t);
          osc.stop(t + 0.56);
        });
      } else if (heroId === 'archer') {
        // Starlight Volley + Crystalline Shimmer
        [880, 1174.66, 1396.91, 1760, 2349.32].forEach((f, idx) => {
          const st = t + idx * 0.032;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, st);
          osc.frequency.exponentialRampToValueAtTime(f * 1.08, st + 0.24);
          g.gain.setValueAtTime(0.095, st);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.28);
          osc.connect(g);
          this.connectSfx(g, bus, 0.7);
          osc.start(st);
          osc.stop(st + 0.3);
        });
      } else {
        // Engineer Prism Network Activation Hum + Electric Arc
        [220, 329.63, 440, 659.25].forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const bp = ctx.createBiquadFilter();
          const g = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f, t + idx * 0.02);
          osc.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.4);
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1400, t);
          bp.Q.value = 2.5;
          g.gain.setValueAtTime(0.08, t + idx * 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
          osc.connect(bp);
          bp.connect(g);
          this.connectSfx(g, bus, 0.6);
          osc.start(t + idx * 0.02);
          osc.stop(t + 0.47);
        });
      }
    });
  }

  playSlash(heavy = false): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const noise = coreAudio.getNoiseBuffer();
      const dur = heavy ? 0.19 : 0.13;

      if (noise) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(jitter(heavy ? 950 : 1650), now);
        bp.frequency.exponentialRampToValueAtTime(heavy ? 210 : 380, now + dur);
        bp.Q.value = heavy ? 1.4 : 2.1;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(heavy ? 0.24 : 0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        src.connect(bp);
        bp.connect(gain);
        this.connectSfx(gain, bus, 0.3);
        src.start(now, Math.random() * 0.4, dur + 0.02);
      }

      // Metallic blade ring harmonic
      const ring = ctx.createOscillator();
      const rg = ctx.createGain();
      ring.type = heavy ? 'sawtooth' : 'triangle';
      ring.frequency.setValueAtTime(jitter(heavy ? 240 : 620), now);
      ring.frequency.exponentialRampToValueAtTime(heavy ? 75 : 210, now + dur * 0.85);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = heavy ? 800 : 1900;
      rg.gain.setValueAtTime(heavy ? 0.13 : 0.085, now);
      rg.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);
      ring.connect(lp);
      lp.connect(rg);
      this.connectSfx(rg, bus, 0.35);
      ring.start(now);
      ring.stop(now + dur);
    });
  }

  /**
   * Weapon-tailored dry & crisp ranged SFX using filtered noise + short transients.
   * Throttled (60ms) with subtle pitch jitter so rapid fire never becomes bubbly or fatiguing.
   */
  playShoot(pitchOrType: number | ShootWeaponType = 'auto', explicitType?: ShootWeaponType): void {
    const weaponType: ShootWeaponType =
      explicitType ?? (typeof pitchOrType === 'string' ? pitchOrType : 'auto');
    const nowMs = performance.now();
    const minGap = weaponType === 'bowCharged' ? 0 : 60;
    if (nowMs - this.lastShootSfxAt < minGap) return;
    this.lastShootSfxAt = nowMs;

    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const noise = coreAudio.getNoiseBuffer();

      if (weaponType === 'bow' || weaponType === 'bowCharged') {
        const charged = weaponType === 'bowCharged';
        // 1. Taut bowstring pluck (short dry bandpass snap, no downward pitch bloop)
        if (noise) {
          const strSrc = ctx.createBufferSource();
          strSrc.buffer = noise;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(jitter(charged ? 760 : 940, 0.08), now);
          bp.Q.value = 3.4;
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(charged ? 0.16 : 0.11, now);
          sg.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
          strSrc.connect(bp);
          bp.connect(sg);
          this.connectSfx(sg, bus, 0.15);
          strSrc.start(now, Math.random() * 0.6, 0.036);

          // 2. Crisp air-slicing arrow whoosh (highpass noise)
          const airSrc = ctx.createBufferSource();
          airSrc.buffer = noise;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(jitter(charged ? 2600 : 3400, 0.09), now);
          const ag = ctx.createGain();
          ag.gain.setValueAtTime(0.001, now);
          ag.gain.linearRampToValueAtTime(charged ? 0.14 : 0.085, now + 0.008);
          ag.gain.exponentialRampToValueAtTime(0.001, now + (charged ? 0.085 : 0.052));
          airSrc.connect(hp);
          hp.connect(ag);
          this.connectSfx(ag, bus, 0.22);
          airSrc.start(now, Math.random() * 0.5, 0.09);
        }

        // 3. Brief woody string transient + rich resonant chord on 5-Focus Charged Starbeam
        const tick = ctx.createOscillator();
        const tg = ctx.createGain();
        tick.type = 'triangle';
        tick.frequency.setValueAtTime(jitter(420, 0.06), now);
        tg.gain.setValueAtTime(charged ? 0.085 : 0.048, now);
        tg.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
        tick.connect(tg);
        this.connectSfx(tg, bus, 0.1);
        tick.start(now);
        tick.stop(now + 0.026);

        if (charged) {
          [220, 659.25].forEach((f, idx) => {
            const res = ctx.createOscillator();
            const lp = ctx.createBiquadFilter();
            const rg = ctx.createGain();
            res.type = idx === 0 ? 'triangle' : 'sine';
            res.frequency.setValueAtTime(jitter(f, 0.02), now);
            lp.type = 'lowpass';
            lp.frequency.value = 1600;
            rg.gain.setValueAtTime(idx === 0 ? 0.12 : 0.065, now);
            rg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
            res.connect(lp);
            lp.connect(rg);
            this.connectSfx(rg, bus, 0.45);
            res.start(now);
            res.stop(now + 0.16);
          });
        }
      } else if (weaponType === 'spear') {
        // Selene: Crisp glass/radiant energy slice (NO downward bloop!)
        if (noise) {
          const src = ctx.createBufferSource();
          src.buffer = noise;
          const hp = ctx.createBiquadFilter();
          hp.type = 'bandpass';
          hp.frequency.setValueAtTime(jitter(2850, 0.09), now);
          hp.Q.value = 2.2;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.11, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
          src.connect(hp);
          hp.connect(ng);
          this.connectSfx(ng, bus, 0.25);
          src.start(now, Math.random() * 0.5, 0.052);
        }
        [1680, 2520].forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(jitter(f, 0.04), now);
          g.gain.setValueAtTime(idx === 0 ? 0.042 : 0.024, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.044);
          osc.connect(g);
          this.connectSfx(g, bus, 0.3);
          osc.start(now);
          osc.stop(now + 0.048);
        });
      } else if (weaponType === 'dagger') {
        // Kael: Ultra-short sharp metallic dagger flick
        if (noise) {
          const src = ctx.createBufferSource();
          src.buffer = noise;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(jitter(3900, 0.1), now);
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.105, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
          src.connect(hp);
          hp.connect(ng);
          this.connectSfx(ng, bus, 0.18);
          src.start(now, Math.random() * 0.6, 0.04);
        }
        const tick = ctx.createOscillator();
        const tg = ctx.createGain();
        tick.type = 'triangle';
        tick.frequency.setValueAtTime(jitter(2900, 0.06), now);
        tg.gain.setValueAtTime(0.042, now);
        tg.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
        tick.connect(tg);
        this.connectSfx(tg, bus, 0.22);
        tick.start(now);
        tick.stop(now + 0.025);
      } else {
        // Solon Plasma, Turrets & Homing Auto-Bolts: quiet, dry, punchy short pulse
        const isAuto = weaponType === 'auto';
        if (noise) {
          const src = ctx.createBufferSource();
          src.buffer = noise;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(jitter(isAuto ? 1150 : 780, 0.12), now);
          bp.Q.value = 1.8;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(isAuto ? 0.062 : 0.09, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 0.034);
          src.connect(bp);
          bp.connect(ng);
          this.connectSfx(ng, bus, 0.12);
          src.start(now, Math.random() * 0.6, 0.038);
        }
        const sub = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const sg = ctx.createGain();
        sub.type = 'triangle';
        sub.frequency.setValueAtTime(jitter(isAuto ? 190 : 148, 0.08), now);
        sub.frequency.exponentialRampToValueAtTime(72, now + 0.035);
        lp.type = 'lowpass';
        lp.frequency.value = 360;
        sg.gain.setValueAtTime(isAuto ? 0.05 : 0.085, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
        sub.connect(lp);
        lp.connect(sg);
        this.connectSfx(sg, bus, 0.1);
        sub.start(now);
        sub.stop(now + 0.042);
      }
    });
  }

  /** Crisp, dry, percussive hit impact — ZERO bubbly sine/triangle blips! */
  playHit(isCrit = false): void {
    const nowMs = performance.now();
    if (nowMs - this.lastHitSfxAt < 48) return;
    this.lastHitSfxAt = nowMs;

    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const noise = coreAudio.getNoiseBuffer();

      // 1. Crisp filtered noise crack transient (26ms)
      if (noise) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(jitter(isCrit ? 2250 : 1550, 0.12), now);
        bp.Q.value = 1.5;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(isCrit ? 0.19 : 0.125, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
        src.connect(bp);
        bp.connect(ng);
        this.connectSfx(ng, bus, 0.12);
        src.start(now, Math.random() * 0.7, 0.036);
      }

      // 2. Tight low punchy thud (lowpass-filtered so it never sounds bubbly)
      const thud = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const bg = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(jitter(isCrit ? 122 : 104, 0.08), now);
      thud.frequency.exponentialRampToValueAtTime(40, now + 0.045);
      lp.type = 'lowpass';
      lp.frequency.value = 340;
      bg.gain.setValueAtTime(isCrit ? 0.18 : 0.12, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      thud.connect(lp);
      lp.connect(bg);
      this.connectSfx(bg, bus, 0.1);
      thud.start(now);
      thud.stop(now + 0.055);

      // 3. Subtle dry metallic edge ring ONLY on critical hits (no pitch-bend bloop!)
      if (isCrit) {
        [2080, 3140].forEach((freq, idx) => {
          const ring = ctx.createOscillator();
          const rg = ctx.createGain();
          ring.type = 'triangle';
          ring.frequency.setValueAtTime(jitter(freq, 0.03), now);
          rg.gain.setValueAtTime(idx === 0 ? 0.055 : 0.03, now);
          rg.gain.exponentialRampToValueAtTime(0.001, now + 0.072);
          ring.connect(rg);
          this.connectSfx(rg, bus, 0.35);
          ring.start(now);
          ring.stop(now + 0.078);
        });
      }
    });
  }

  playDash(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const noise = coreAudio.getNoiseBuffer();
      if (noise) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(800, now);
        filter.frequency.exponentialRampToValueAtTime(2800, now + 0.14);
        filter.Q.value = 1.4;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        src.connect(filter);
        filter.connect(gain);
        this.connectSfx(gain, bus, 0.35);
        src.start(now, Math.random() * 0.4, 0.17);
      }

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(jitter(280), now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.13);
      og.gain.setValueAtTime(0.095, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(og);
      this.connectSfx(og, bus, 0.3);
      osc.start(now);
      osc.stop(now + 0.15);
    });
  }

  playExplosion(heavy = false): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const noise = coreAudio.getNoiseBuffer();
      const dur = heavy ? 0.5 : 0.28;

      if (noise) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(heavy ? 760 : 1050, now);
        lp.frequency.exponentialRampToValueAtTime(75, now + dur);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(heavy ? 0.28 : 0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(lp);
        lp.connect(gain);
        this.connectSfx(gain, bus, heavy ? 0.55 : 0.3);
        src.start(now, 0, dur + 0.02);
      }

      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(jitter(heavy ? 115 : 148), now);
      sub.frequency.exponentialRampToValueAtTime(30, now + dur);
      sg.gain.setValueAtTime(heavy ? 0.26 : 0.15, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + dur);
      sub.connect(sg);
      this.connectSfx(sg, bus, 0.35);
      sub.start(now);
      sub.stop(now + dur + 0.02);
    });
  }

  playLightning(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const noise = coreAudio.getNoiseBuffer();
      if (noise) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(2200, now);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.14, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        src.connect(hp);
        hp.connect(ng);
        this.connectSfx(ng, bus, 0.45);
        src.start(now, Math.random() * 0.5, 0.1);
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(jitter(1420), now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.12);
      gain.gain.setValueAtTime(0.085, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      this.connectSfx(gain, bus, 0.4);
      osc.start(now);
      osc.stop(now + 0.14);
    });
  }

  /** Whisper-soft, delicate high crystal shimmer (throttled so it never spams or sounds bubbly) */
  playXpPickup(comboPitch = 0): void {
    const nowMs = performance.now();
    if (nowMs - this.lastXpSfxAt < 95) return;
    if (nowMs - this.lastXpResetAt > 1100) {
      this.xpChainCount = 0;
    } else {
      this.xpChainCount = Math.min(XP_PENTATONIC_HZ.length - 1, this.xpChainCount + 1);
    }
    this.lastXpSfxAt = nowMs;
    this.lastXpResetAt = nowMs;

    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const idx = Math.min(
        XP_PENTATONIC_HZ.length - 1,
        Math.max(this.xpChainCount, Math.floor(comboPitch / 8)),
      );
      // High delicate glass octave (no pitch sweep so zero water-drop feel)
      const base = XP_PENTATONIC_HZ[idx] * 2;

      const osc = ctx.createOscillator();
      const hp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, now);
      hp.type = 'highpass';
      hp.frequency.value = 1100;

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.032, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      osc.connect(hp);
      hp.connect(gain);
      this.connectSfx(gain, bus, 0.42);
      osc.start(now);
      osc.stop(now + 0.08);
    });
  }

  /** Deep Temple Gong + Ascending Sunlit Chord */
  playLevelUp(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      // Resonant temple gong partials
      [110, 164.81, 241.5, 382.0].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 0.985, now + 0.85);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1400, now);
        lp.frequency.exponentialRampToValueAtTime(280, now + 0.85);
        g.gain.setValueAtTime(idx === 0 ? 0.2 : 0.075, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
        osc.connect(lp);
        lp.connect(g);
        this.connectSfx(g, bus, 0.8);
        osc.start(now);
        osc.stop(now + 0.92);
      });

      // Ascending sunlit chord
      [440, 554.37, 659.25, 880].forEach((freq, i) => {
        const t = now + 0.05 + i * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.12, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        osc.connect(gain);
        this.connectSfx(gain, bus, 0.65);
        osc.start(t);
        osc.stop(t + 0.44);
      });
    });
  }

  playDivineFanfare(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const notes = [293.66, 440, 587.33, 739.99, 880, 1174.66];
      notes.forEach((freq, i) => {
        const t = now + i * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i < 2 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.68);
        osc.connect(gain);
        this.connectSfx(gain, bus, 0.85);
        osc.start(t);
        osc.stop(t + 0.72);
      });
    });
  }

  playPlayerHurt(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(jitter(185), now);
      osc.frequency.exponentialRampToValueAtTime(54, now + 0.2);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(720, now);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(lp);
      lp.connect(gain);
      this.connectSfx(gain, bus, 0.3);
      osc.start(now);
      osc.stop(now + 0.23);
    });
  }

  /** Ancient reverberant war horn for Boss entrance & phase transitions */
  playBossHorn(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      // Sub-bass floor rumble
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(55, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 1.35);
      sg.gain.setValueAtTime(0.001, now);
      sg.gain.linearRampToValueAtTime(0.24, now + 0.14);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
      sub.connect(sg);
      this.connectSfx(sg, bus, 0.7);
      sub.start(now);
      sub.stop(now + 1.42);

      // Detuned ancient brass horn partials
      [110, 110.9, 164.81, 220].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * 0.96, now);
        osc.frequency.linearRampToValueAtTime(freq, now + 0.18);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.88, now + 1.3);

        bp.type = 'lowpass';
        bp.frequency.setValueAtTime(280, now);
        bp.frequency.linearRampToValueAtTime(idx >= 2 ? 1250 : 760, now + 0.25);
        bp.frequency.exponentialRampToValueAtTime(240, now + 1.32);
        bp.Q.value = 1.8;

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(idx < 2 ? 0.12 : 0.075, now + 0.15);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.36);

        osc.connect(bp);
        bp.connect(gain);
        this.connectSfx(gain, bus, 0.95);
        osc.start(now);
        osc.stop(now + 1.38);
      });
    });
  }

  playBossRoar(): void {
    this.playBossHorn();
  }

  playBossDeath(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      // 3 staggered collapse booms
      [0, 0.35, 0.78].forEach((delay, idx) => {
        const t = now + delay;
        const sub = ctx.createOscillator();
        const sg = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(120 - idx * 14, t);
        sub.frequency.exponentialRampToValueAtTime(28, t + 0.45);
        sg.gain.setValueAtTime(0.24, t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
        sub.connect(sg);
        this.connectSfx(sg, bus, 0.75);
        sub.start(t);
        sub.stop(t + 0.5);
      });

      // Triumphant rising brass/gong fanfare at 0.9s
      const fanfareStart = now + 0.88;
      [293.66, 369.99, 440, 587.33, 880].forEach((f, idx) => {
        const t = fanfareStart + idx * 0.11;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx < 2 ? 'sawtooth' : 'triangle';
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1800;
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.11, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
        osc.connect(lp);
        lp.connect(g);
        this.connectSfx(g, bus, 0.85);
        osc.start(t);
        osc.stop(t + 0.88);
      });
    });
  }

  playShieldBreak(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      // Crystalline shatter + bass burst
      [1480, 1980, 2640].forEach((f, idx) => {
        const t = now + idx * 0.025;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(jitter(f), t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.18);
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(g);
        this.connectSfx(g, bus, 0.65);
        osc.start(t);
        osc.stop(t + 0.21);
      });
      this.playExplosion(false);
    });
  }

  playPillarBlock(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastPillarSfxAt < 55) return;
    this.lastPillarSfxAt = nowMs;

    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(jitter(165, 0.1), now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.08);
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(lp);
      lp.connect(gain);
      this.connectSfx(gain, bus, 0.35);
      osc.start(now);
      osc.stop(now + 0.09);
    });
  }

  playVaseBreak(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const noise = coreAudio.getNoiseBuffer();
      [0, 0.025, 0.055].forEach((offset, idx) => {
        const t = now + offset;
        if (noise) {
          const src = ctx.createBufferSource();
          src.buffer = noise;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(jitter(2400 + idx * 650, 0.12), t);
          bp.Q.value = 4.2;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.15 - idx * 0.03, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
          src.connect(bp);
          bp.connect(g);
          this.connectSfx(g, bus, 0.45);
          src.start(t, Math.random() * 0.6, 0.075);
        }
        const clink = ctx.createOscillator();
        const cg = ctx.createGain();
        clink.type = 'sine';
        clink.frequency.setValueAtTime(jitter(920 + idx * 310), t);
        cg.gain.setValueAtTime(0.06, t);
        cg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
        clink.connect(cg);
        this.connectSfx(cg, bus, 0.4);
        clink.start(t);
        clink.stop(t + 0.065);
      });
    });
  }

  playSniperLock(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1760, now + 0.14);
      gain.gain.setValueAtTime(0.085, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      this.connectSfx(gain, bus, 0.35);
      osc.start(now);
      osc.stop(now + 0.17);
    });
  }

  playSniperShot(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(jitter(1950), now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.13);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(g);
      this.connectSfx(g, bus, 0.45);
      osc.start(now);
      osc.stop(now + 0.15);
    });
  }

  playVictory(): void {
    this.safeSfx((bus, now) => {
      const ctx = bus.ctx;
      const chord = [293.66, 369.99, 440, 587.33, 739.99, 880];
      chord.forEach((f, idx) => {
        const t = now + idx * 0.095;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
        osc.connect(gain);
        this.connectSfx(gain, bus, 0.8);
        osc.start(t);
        osc.stop(t + 0.84);
      });
    });
  }
}

export const solarisAudio = new SolarisAudio();
