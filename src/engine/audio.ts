export interface AudioSettings {
  sfxVolume: number; // 0..1
  musicVolume: number; // 0..1
  muted: boolean;
}

const AUDIO_STORAGE_KEY = 'sun-games:v1:audio';

function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      return {
        sfxVolume: typeof parsed.sfxVolume === 'number' ? parsed.sfxVolume : 0.72,
        musicVolume: typeof parsed.musicVolume === 'number' ? parsed.musicVolume : 0.48,
        muted: Boolean(parsed.muted),
      };
    }
  } catch {
    // ignore
  }
  return { sfxVolume: 0.72, musicVolume: 0.48, muted: false };
}

class CoreAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private settings: AudioSettings = loadAudioSettings();
  private listeners = new Set<(s: AudioSettings) => void>();

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  subscribe(fn: (s: AudioSettings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private persist(): void {
    try {
      localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore
    }
    for (const fn of this.listeners) fn(this.getSettings());
  }

  ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();

        this.sfxGain.connect(this.masterGain);
        this.musicGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.applyVolumes();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  getSfxNode(): GainNode | null {
    this.ensureContext();
    return this.sfxGain;
  }

  getMusicNode(): GainNode | null {
    this.ensureContext();
    return this.musicGain;
  }

  getNoiseBuffer(): AudioBuffer | null {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (!this.noiseBuffer) {
      const len = ctx.sampleRate * 1.5;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.noiseBuffer;
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.muted ? 0 : 1, now, 0.02);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.02);
    this.musicGain.gain.setTargetAtTime(this.settings.musicVolume, now, 0.03);
  }

  setSfxVolume(v: number): void {
    this.settings.sfxVolume = Math.max(0, Math.min(1, v));
    this.applyVolumes();
    this.persist();
  }

  setMusicVolume(v: number): void {
    this.settings.musicVolume = Math.max(0, Math.min(1, v));
    this.applyVolumes();
    this.persist();
  }

  toggleMute(): void {
    this.settings.muted = !this.settings.muted;
    this.applyVolumes();
    this.persist();
  }

  /** Crisp UI click sound reusable across portal & all games */
  playUiClick(pitch = 620): void {
    const ctx = this.ensureContext();
    const out = this.sfxGain;
    if (!ctx || !out || this.settings.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.45, now + 0.055);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playUiHover(): void {
    const ctx = this.ensureContext();
    const out = this.sfxGain;
    if (!ctx || !out || this.settings.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.03);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /** Subtle Doctor Doom arcane green smoke burst sound on portal clicks */
  playArcaneClick(intense = false): void {
    const ctx = this.ensureContext();
    const out = this.sfxGain;
    if (!ctx || !out || this.settings.muted) return;

    const now = ctx.currentTime;
    const noiseBuf = this.getNoiseBuffer();

    if (noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(2.6, now);
      filter.frequency.setValueAtTime(intense ? 1150 : 880, now);
      filter.frequency.exponentialRampToValueAtTime(340, now + 0.14);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(intense ? 0.075 : 0.045, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      src.start(now, Math.random() * 0.6, 0.16);
    }

    if (intense) {
      const osc = ctx.createOscillator();
      const oGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(148, now);
      osc.frequency.exponentialRampToValueAtTime(222, now + 0.09);
      oGain.gain.setValueAtTime(0.055, now);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(oGain);
      oGain.connect(out);
      osc.start(now);
      osc.stop(now + 0.12);
    }
  }
}

export const coreAudio = new CoreAudioEngine();
