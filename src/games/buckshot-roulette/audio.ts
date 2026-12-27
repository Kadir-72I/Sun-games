import { coreAudio } from '../../engine/audio.ts';

export type BuckshotMusicTrackId = 'lobby' | 'table' | 'sudden_death';
export type BuckshotMusicMood =
  | 'off'
  | 'lobby'
  | 'table'
  | 'round1'
  | 'round2'
  | 'round3'
  | 'sudden_death';

export interface BuckshotMusicTrackConfig {
  id: BuckshotMusicTrackId;
  file: string;
  url: string;
  targetGain: number;
}

export interface BuckshotAudioBackend {
  ensureContext(): AudioContext | null;
  getMusicNode(): GainNode | null;
  getSfxNode(): GainNode | null;
  isMuted(): boolean;
  toggleMute(): boolean;
  fetchFn?: typeof fetch;
}

interface ActiveMp3Voice {
  trackId: BuckshotMusicTrackId;
  source: AudioBufferSourceNode;
  gain: GainNode;
  targetGain: number;
  fadeOutTimer: ReturnType<typeof setTimeout> | null;
}

interface TimedDuckEntry {
  factor: number;
  releaseMs: number;
  timer: ReturnType<typeof setTimeout> | null;
}

function resolvePublicAssetUrl(relativePath: string): string {
  const metaEnv = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const rawBase =
    typeof metaEnv?.BASE_URL === 'string' && metaEnv.BASE_URL.length > 0 ? metaEnv.BASE_URL : '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const clean = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `${base}${clean}`;
}

export const BUCKSHOT_MUSIC_TRACKS: Record<BuckshotMusicTrackId, BuckshotMusicTrackConfig> = {
  lobby: {
    id: 'lobby',
    file: 'bgm_lobby.mp3',
    url: resolvePublicAssetUrl('assets/buckshot/audio/bgm_lobby.mp3'),
    targetGain: 0.48,
  },
  table: {
    id: 'table',
    file: 'bgm_table.mp3',
    url: resolvePublicAssetUrl('assets/buckshot/audio/bgm_table.mp3'),
    targetGain: 0.36,
  },
  sudden_death: {
    id: 'sudden_death',
    file: 'bgm_sudden_death.mp3',
    url: resolvePublicAssetUrl('assets/buckshot/audio/bgm_sudden_death.mp3'),
    targetGain: 0.40,
  },
};

export const BUCKSHOT_CROSSFADE_SEC = 0.8;

export function moodToTrackId(mood: BuckshotMusicMood): BuckshotMusicTrackId | null {
  if (mood === 'off') return null;
  if (mood === 'lobby') return 'lobby';
  if (mood === 'sudden_death') return 'sudden_death';
  return 'table';
}

const DEFAULT_BACKEND: BuckshotAudioBackend = {
  ensureContext: () => coreAudio.ensureContext(),
  getMusicNode: () => coreAudio.getMusicNode(),
  getSfxNode: () => coreAudio.getSfxNode(),
  isMuted: () => coreAudio.getSettings().muted,
  toggleMute: () => {
    coreAudio.toggleMute();
    return coreAudio.getSettings().muted;
  },
};

/**
 * Heavy Industrial Concrete-Cellar Foley SFX + 3-State Seamless Hybrid MP3 Music Engine.
 * Routes strictly through portal coreAudio (getSfxNode() & getMusicNode()).
 */
export class BuckshotAudioEngine {
  private readonly backend: BuckshotAudioBackend;

  // SFX Mastering Bus: dry/wet -> DynamicsCompressorNode -> coreAudio.getSfxNode()
  private boundSfxCtx: AudioContext | null = null;
  private sfxMaster: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  // Music Bus: AudioBufferSourceNode -> trackGain -> musicDuckGain -> musicBusGain -> coreAudio.getMusicNode()
  private boundMusicCtx: AudioContext | null = null;
  private musicBusGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;

  // Decoded MP3 cache & single-flight fetch/decode promises
  private trackBuffers = new Map<BuckshotMusicTrackId, AudioBuffer>();
  private trackLoadPromises = new Map<string, Promise<AudioBuffer | null>>();
  private trackLoadFailed = new Set<BuckshotMusicTrackId>();
  private preloadTriggered = false;

  // Active & fading MP3 voices
  private activeVoice: ActiveMp3Voice | null = null;
  private fadingVoices = new Set<ActiveMp3Voice>();

  // Desired state & filtered dark procedural fallback
  private musicMood: BuckshotMusicMood = 'off';
  private desiredTrack: BuckshotMusicTrackId | null = null;
  private fallbackOsc: OscillatorNode | null = null;
  private fallbackGain: GainNode | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private fallbackStep = 0;

  // Dynamic ducking (timed one-shot ducks + named persistent channels e.g. match-end)
  private timedDucks = new Set<TimedDuckEntry>();
  private duckChannels = new Map<string, number>();
  private currentDuckFactor = 1;

  // Optional external CC0 foley sample hook (opt-in only; zero 404 fetches when unused)
  private externalSfxRegistry = new Map<string, string>();
  private externalSfxBuffers = new Map<string, AudioBuffer>();
  private externalSfxPromises = new Map<string, Promise<AudioBuffer | null>>();
  private softClipCurve: Float32Array<ArrayBuffer> | null = null;

  // Autoplay unlock listeners
  private unlockListenersBound = false;
  private readonly boundUnlockHandler = () => {
    void this.unlock();
  };

  constructor(backend: BuckshotAudioBackend = DEFAULT_BACKEND) {
    this.backend = backend;
  }

  get muted(): boolean {
    return this.backend.isMuted();
  }

  toggleMute(): boolean {
    const nextMuted = this.backend.toggleMute();
    if (nextMuted) {
      this.stopFallback();
    } else if (this.desiredTrack) {
      void this.unlock();
    }
    return nextMuted;
  }

  // =========================================================================
  // BUS & CONCRETE REVERB SETUP
  // =========================================================================

  private ensureSfxBus(ctx: AudioContext): { dry: AudioNode; wet: AudioNode | null } | null {
    const out = this.backend.getSfxNode();
    if (!out) return null;
    if (this.boundSfxCtx !== ctx || !this.sfxMaster) {
      this.boundSfxCtx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-12, ctx.currentTime);
      comp.knee.setValueAtTime(8, ctx.currentTime);
      comp.ratio.setValueAtTime(5, ctx.currentTime);
      comp.attack.setValueAtTime(0.003, ctx.currentTime);
      comp.release.setValueAtTime(0.16, ctx.currentTime);
      comp.connect(out);
      this.sfxMaster = comp;

      // Dark concrete underground cellar impulse response (~0.45s lowpass-shaped)
      try {
        const irLen = Math.max(1, Math.floor(ctx.sampleRate * 0.45));
        const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const data = ir.getChannelData(ch);
          let lp = 0;
          for (let i = 0; i < irLen; i++) {
            const u = i / irLen;
            const decay = Math.pow(1 - u, 2.35);
            const raw = (Math.random() * 2 - 1) * decay;
            // Simple 1-pole lowpass so concrete reflections stay dark & heavy (no tinny hiss)
            lp = lp * 0.72 + raw * 0.28;
            const early = i < ctx.sampleRate * 0.035 && i % 430 === 0 ? 0.32 * decay : 0;
            data[i] = (lp + early) * 0.85;
          }
        }
        const conv = ctx.createConvolver();
        conv.buffer = ir;
        const send = ctx.createGain();
        send.gain.setValueAtTime(0.30, ctx.currentTime);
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

  private ensureMusicBus(ctx: AudioContext): { duckGain: GainNode; busGain: GainNode } | null {
    const out = this.backend.getMusicNode();
    if (!out) return null;
    if (this.boundMusicCtx !== ctx || !this.musicBusGain || !this.musicDuckGain) {
      this.boundMusicCtx = ctx;
      const busGain = ctx.createGain();
      busGain.gain.setValueAtTime(1, ctx.currentTime);
      busGain.connect(out);

      const duckGain = ctx.createGain();
      duckGain.gain.setValueAtTime(this.currentDuckFactor, ctx.currentTime);
      duckGain.connect(busGain);

      this.musicBusGain = busGain;
      this.musicDuckGain = duckGain;
    }
    return { duckGain: this.musicDuckGain, busGain: this.musicBusGain };
  }

  private getSfxContext(): { ctx: AudioContext; dry: AudioNode; wet: AudioNode | null } | null {
    if (this.backend.isMuted()) return null;
    const ctx = this.backend.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const bus = this.ensureSfxBus(ctx);
    if (!bus) return null;
    return { ctx, dry: bus.dry, wet: bus.wet };
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuf && this.noiseBuf.sampleRate === ctx.sampleRate) return this.noiseBuf;
    const len = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuf = buf;
    return buf;
  }

  /** Warm analog soft-clipping curve for punchy 12-gauge shotgun saturation */
  private getSoftClipCurve(): Float32Array<ArrayBuffer> {
    if (this.softClipCurve) return this.softClipCurve;
    const samples = 256;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    const k = 3.2;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(k * x) / Math.tanh(k);
    }
    this.softClipCurve = curve;
    return curve;
  }

  /**
   * Optional hook to bind external CC0 .ogg/.mp3 foley files under public/assets/buckshot/sfx/
   * without firing unsolicited 404 requests when no custom files are registered.
   */
  registerExternalSfx(key: string, fileName: string): void {
    this.externalSfxRegistry.set(key, resolvePublicAssetUrl(`assets/buckshot/sfx/${fileName}`));
  }

  private tryPlayExternalSfx(key: string, vol = 0.85, wetAmount = 0.3): boolean {
    const url = this.externalSfxRegistry.get(key);
    if (!url) return false;
    const s = this.getSfxContext();
    if (!s) return false;
    const cached = this.externalSfxBuffers.get(key);
    if (cached) {
      const src = s.ctx.createBufferSource();
      src.buffer = cached;
      const g = s.ctx.createGain();
      g.gain.setValueAtTime(vol, s.ctx.currentTime);
      src.connect(g);
      this.connectToBus(g, { dry: s.dry, wet: s.wet }, wetAmount);
      src.start(s.ctx.currentTime);
      return true;
    }
    if (!this.externalSfxPromises.has(key)) {
      const fetchImpl =
        this.backend.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
      if (fetchImpl) {
        const p = fetchImpl(url)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .then((arr) => (arr ? s.ctx.decodeAudioData(arr.slice(0)) : null))
          .then((buf) => {
            if (buf) this.externalSfxBuffers.set(key, buf);
            return buf;
          })
          .catch(() => null)
          .finally(() => {
            this.externalSfxPromises.delete(key);
          });
        this.externalSfxPromises.set(key, p);
      }
    }
    return false;
  }

  private connectToBus(
    node: AudioNode,
    bus: { dry: AudioNode; wet: AudioNode | null },
    wetAmount = 0.25,
  ) {
    node.connect(bus.dry);
    if (bus.wet && wetAmount > 0.01) {
      const ctx = this.boundSfxCtx;
      if (ctx) {
        const w = ctx.createGain();
        w.gain.setValueAtTime(wetAmount, ctx.currentTime);
        node.connect(w);
        w.connect(bus.wet);
      }
    }
  }

  /** Filtered industrial noise layer (never raw harsh static) */
  private playNoiseBurst(opts: {
    dur: number;
    filterType: BiquadFilterType;
    freq: number;
    endFreq?: number;
    q?: number;
    vol: number;
    delay?: number;
    attack?: number;
    wet?: number;
  }) {
    const s = this.getSfxContext();
    if (!s) return;
    const { ctx, dry, wet } = s;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filt = ctx.createBiquadFilter();
    filt.type = opts.filterType;
    filt.frequency.setValueAtTime(Math.max(30, opts.freq), t);
    if (opts.endFreq !== undefined) {
      filt.frequency.exponentialRampToValueAtTime(Math.max(30, opts.endFreq), t + opts.dur);
    }
    filt.Q.setValueAtTime(opts.q ?? 1.2, t);

    const g = ctx.createGain();
    const atk = opts.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.001, opts.vol), t + atk);
    g.gain.exponentialRampToValueAtTime(0.0005, t + opts.dur);

    src.connect(filt).connect(g);
    this.connectToBus(g, { dry, wet }, opts.wet ?? 0.28);
    src.start(t, Math.random() * 0.35, opts.dur + 0.05);
    src.stop(t + opts.dur + 0.06);
  }

  /** Lowpass-filtered dark sub/body tone (never raw unfiltered square/sawtooth!) */
  private playBodyTone(opts: {
    freq: number;
    endFreq: number;
    dur: number;
    type?: 'sine' | 'triangle';
    lowpass?: number;
    vol: number;
    delay?: number;
    attack?: number;
    wet?: number;
  }) {
    const s = this.getSfxContext();
    if (!s) return;
    const { ctx, dry, wet } = s;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(20, opts.freq), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, opts.endFreq), t + opts.dur);

    const g = ctx.createGain();
    const atk = opts.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.001, opts.vol), t + atk);
    g.gain.exponentialRampToValueAtTime(0.0005, t + opts.dur);

    if (opts.lowpass) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(opts.lowpass, t);
      osc.connect(filt).connect(g);
    } else {
      osc.connect(g);
    }

    this.connectToBus(g, { dry, wet }, opts.wet ?? 0.2);
    osc.start(t);
    osc.stop(t + opts.dur + 0.04);
  }

  // =========================================================================
  // 3-STATE HYBRID MP3 MUSIC ENGINE (SEAMLESS LOOP + CROSSFADE + DUCKING)
  // =========================================================================

  private armAutoplayUnlock(): void {
    if (this.unlockListenersBound || typeof window === 'undefined') return;
    this.unlockListenersBound = true;
    window.addEventListener('pointerdown', this.boundUnlockHandler, { passive: true });
    window.addEventListener('keydown', this.boundUnlockHandler, { passive: true });
  }

  private disarmAutoplayUnlock(): void {
    if (!this.unlockListenersBound || typeof window === 'undefined') return;
    this.unlockListenersBound = false;
    window.removeEventListener('pointerdown', this.boundUnlockHandler);
    window.removeEventListener('keydown', this.boundUnlockHandler);
  }

  private loadTrackBuffer(trackId: BuckshotMusicTrackId): Promise<AudioBuffer | null> {
    const existing = this.trackBuffers.get(trackId);
    if (existing) return Promise.resolve(existing);
    if (this.trackLoadFailed.has(trackId)) return Promise.resolve(null);

    const cfg = BUCKSHOT_MUSIC_TRACKS[trackId];
    const inflight = this.trackLoadPromises.get(cfg.url);
    if (inflight) return inflight;

    const fetchImpl = this.backend.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!fetchImpl) return Promise.resolve(null);

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetchImpl(cfg.url);
        if (!res.ok) {
          this.trackLoadFailed.add(trackId);
          return null;
        }
        const arr = await res.arrayBuffer();
        const ctx = this.backend.ensureContext();
        if (!ctx) return null;
        const decoded = await ctx.decodeAudioData(arr.slice(0));
        this.trackBuffers.set(trackId, decoded);
        return decoded;
      } catch {
        this.trackLoadFailed.add(trackId);
        return null;
      } finally {
        this.trackLoadPromises.delete(cfg.url);
      }
    })();

    this.trackLoadPromises.set(cfg.url, promise);
    return promise;
  }

  /**
   * Eagerly preload only the active lobby track (`bgm_lobby.mp3`) on initial mount;
   * `table` and `sudden_death` load on-demand when entering the table so lobby RAM stays lean.
   */
  preloadMusic(): void {
    if (this.preloadTriggered) return;
    this.preloadTriggered = true;
    void this.loadTrackBuffer('lobby');
  }

  async unlock(): Promise<void> {
    const ctx = this.backend.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }
    this.disarmAutoplayUnlock();
    if (this.desiredTrack && !this.backend.isMuted()) {
      this.activateTrack(this.desiredTrack, BUCKSHOT_CROSSFADE_SEC);
    }
  }

  private stopVoiceNow(voice: ActiveMp3Voice): void {
    if (voice.fadeOutTimer !== null) {
      clearTimeout(voice.fadeOutTimer);
      voice.fadeOutTimer = null;
    }
    try {
      voice.source.stop();
    } catch {
      // ignore
    }
    try {
      voice.source.disconnect();
      voice.gain.disconnect();
    } catch {
      // ignore
    }
    this.fadingVoices.delete(voice);
  }

  private fadeOutVoice(voice: ActiveMp3Voice, fadeSec: number): void {
    const ctx = this.boundMusicCtx;
    if (!ctx) {
      this.stopVoiceNow(voice);
      return;
    }
    this.fadingVoices.add(voice);
    const now = ctx.currentTime;
    const dur = Math.max(0.05, fadeSec);
    try {
      const curVal = voice.gain.gain.value;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(curVal, now);
      voice.gain.gain.linearRampToValueAtTime(0.0001, now + dur);
    } catch {
      // ignore
    }
    if (voice.fadeOutTimer !== null) clearTimeout(voice.fadeOutTimer);
    voice.fadeOutTimer = setTimeout(() => {
      this.stopVoiceNow(voice);
    }, Math.ceil(dur * 1000) + 60);
  }

  private startMp3Voice(trackId: BuckshotMusicTrackId, buffer: AudioBuffer, fadeSec: number): boolean {
    const ctx = this.backend.ensureContext();
    if (!ctx || ctx.state === 'suspended') {
      this.armAutoplayUnlock();
      return false;
    }
    const bus = this.ensureMusicBus(ctx);
    if (!bus) return false;

    // Idempotent: if this exact track is already active, do NOT restart it!
    if (this.activeVoice && this.activeVoice.trackId === trackId) {
      this.stopFallback();
      return true;
    }

    // Silence procedural fallback completely so real MP3 sub-bass stays crystal clean!
    this.stopFallback();

    if (this.activeVoice) {
      this.fadeOutVoice(this.activeVoice, fadeSec);
      this.activeVoice = null;
    }

    const cfg = BUCKSHOT_MUSIC_TRACKS[trackId];
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const dur = Math.max(0.05, fadeSec);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(cfg.targetGain, now + dur);

    source.connect(gain);
    gain.connect(bus.duckGain);
    source.start(now);

    this.activeVoice = {
      trackId,
      source,
      gain,
      targetGain: cfg.targetGain,
      fadeOutTimer: null,
    };
    return true;
  }

  private activateTrack(trackId: BuckshotMusicTrackId, fadeSec: number): void {
    if (this.backend.isMuted()) return;
    const ctx = this.backend.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      this.armAutoplayUnlock();
      // Pre-fetch buffer in background while waiting for first pointer/key unlock
      void this.loadTrackBuffer(trackId);
      return;
    }

    if (this.activeVoice && this.activeVoice.trackId === trackId) {
      return;
    }

    const cached = this.trackBuffers.get(trackId);
    if (cached) {
      this.startMp3Voice(trackId, cached, fadeSec);
      return;
    }

    // Start dark filtered procedural fallback ONLY while MP3 downloads/decodes
    if (!this.activeVoice) {
      this.startFallback(trackId);
    }

    void this.loadTrackBuffer(trackId).then((buf) => {
      if (!buf) return;
      if (this.desiredTrack !== trackId || this.backend.isMuted()) return;
      this.startMp3Voice(trackId, buf, fadeSec);
    });
  }

  /** Quiet filtered dark industrial fallback used ONLY while MP3 loads or if missing */
  private startFallback(trackId: BuckshotMusicTrackId): void {
    if (this.activeVoice || this.backend.isMuted()) return;
    const ctx = this.backend.ensureContext();
    if (!ctx || ctx.state === 'suspended') return;
    const bus = this.ensureMusicBus(ctx);
    if (!bus) return;

    this.stopFallback();

    try {
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(trackId === 'sudden_death' ? 49 : 43.65, ctx.currentTime);
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(110, ctx.currentTime);
      g.gain.setValueAtTime(0.05, ctx.currentTime);
      osc.connect(filt).connect(g).connect(bus.duckGain);
      osc.start();
      this.fallbackOsc = osc;
      this.fallbackGain = g;
    } catch {
      // ignore
    }

    const stepMs = trackId === 'sudden_death' ? 240 : trackId === 'lobby' ? 320 : 280;
    this.fallbackTimer = setInterval(() => {
      if (this.activeVoice || this.backend.isMuted() || !this.desiredTrack) {
        this.stopFallback();
        return;
      }
      const c = this.backend.ensureContext();
      const b = c ? this.ensureMusicBus(c) : null;
      if (!c || !b) return;
      const step = this.fallbackStep++ % 8;
      if (step === 0 || step === 4) {
        const t = c.currentTime;
        const osc = c.createOscillator();
        const filt = c.createBiquadFilter();
        const g = c.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(86, t);
        osc.frequency.exponentialRampToValueAtTime(32, t + 0.16);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(140, t);
        g.gain.setValueAtTime(0.09, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(filt).connect(g).connect(b.duckGain);
        osc.start(t);
        osc.stop(t + 0.2);
      }
    }, stepMs);
  }

  private stopFallback(): void {
    if (this.fallbackTimer !== null) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.fallbackOsc) {
      try {
        this.fallbackOsc.stop();
        this.fallbackOsc.disconnect();
      } catch {
        // ignore
      }
      this.fallbackOsc = null;
    }
    if (this.fallbackGain) {
      try {
        this.fallbackGain.disconnect();
      } catch {
        // ignore
      }
      this.fallbackGain = null;
    }
  }

  /** Set reactive 3-state music mood ('off' | 'lobby' | 'table' | 'round1..3' | 'sudden_death') */
  setMusicMood(mood: BuckshotMusicMood): void {
    this.musicMood = mood;
    const trackId = moodToTrackId(mood);
    if (!trackId) {
      this.desiredTrack = null;
      this.stopMusic(0.35);
      return;
    }

    // Idempotent: do NOT restart if same track is already requested & playing!
    if (this.desiredTrack === trackId && this.activeVoice?.trackId === trackId) {
      return;
    }

    this.desiredTrack = trackId;
    this.preloadMusic();
    this.activateTrack(trackId, BUCKSHOT_CROSSFADE_SEC);
  }

  startClubDrone(mood: BuckshotMusicMood = this.musicMood === 'off' ? 'table' : this.musicMood): void {
    this.setMusicMood(mood);
  }

  stopClubDrone(): void {
    this.setMusicMood('off');
  }

  stopMusic(fadeSec = 0.25): void {
    this.desiredTrack = null;
    this.stopFallback();
    if (this.activeVoice) {
      const v = this.activeVoice;
      this.activeVoice = null;
      if (fadeSec <= 0.02) this.stopVoiceNow(v);
      else this.fadeOutVoice(v, fadeSec);
    }
  }

  /** Dynamic cinematic ducking (shotgun blast, defibrillator blackout, burner phone, victory/defeat) */
  duckMusic(factor: number, holdMs = 800, releaseMs = 500, attackSec = 0.025): void {
    const clamped = Math.max(0.05, Math.min(1, factor));
    const entry: TimedDuckEntry = { factor: clamped, releaseMs, timer: null };
    this.timedDucks.add(entry);
    this.applyDuckGain(attackSec);

    entry.timer = setTimeout(() => {
      entry.timer = null;
      this.timedDucks.delete(entry);
      this.applyDuckGain(Math.max(0.08, releaseMs / 1000));
    }, Math.max(40, holdMs));
  }

  /** Smoothly lowers music to 0.18 over 0.6s on Victory/Defeat modal and restores on lobby/rematch */
  setMatchEndDuck(active: boolean): void {
    if (active) {
      this.duckChannels.set('match_end', 0.18);
      this.applyDuckGain(0.6);
    } else if (this.duckChannels.has('match_end')) {
      this.duckChannels.delete('match_end');
      this.applyDuckGain(0.55);
    }
  }

  private applyDuckGain(rampSec: number): void {
    let target = 1;
    for (const d of this.timedDucks) {
      if (d.factor < target) target = d.factor;
    }
    for (const factor of this.duckChannels.values()) {
      if (factor < target) target = factor;
    }
    this.currentDuckFactor = target;
    const ctx = this.boundMusicCtx;
    const dg = this.musicDuckGain;
    if (!ctx || !dg) return;
    const now = ctx.currentTime;
    try {
      const cur = dg.gain.value;
      dg.gain.cancelScheduledValues(now);
      dg.gain.setValueAtTime(cur, now);
      dg.gain.linearRampToValueAtTime(target, now + Math.max(0.012, rampSec));
    } catch {
      // ignore
    }
  }

  /** Clean full teardown when leaving BUCKSHOT -> portal main menu (frees ~120 MB PCM + disconnects DSP!) */
  dispose(): void {
    this.disarmAutoplayUnlock();
    this.musicMood = 'off';
    this.desiredTrack = null;
    this.stopFallback();
    if (this.activeVoice) {
      this.stopVoiceNow(this.activeVoice);
      this.activeVoice = null;
    }
    for (const v of Array.from(this.fadingVoices)) {
      this.stopVoiceNow(v);
    }
    for (const d of Array.from(this.timedDucks)) {
      if (d.timer !== null) clearTimeout(d.timer);
    }
    this.timedDucks.clear();
    this.duckChannels.clear();
    this.currentDuckFactor = 1;

    // Release ~110-150 MB of decoded Float32 PCM AudioBuffers & allow clean reload on next entry
    this.trackBuffers.clear();
    this.externalSfxBuffers.clear();
    this.preloadTriggered = false;

    // Disconnect ConvolverNode, DynamicsCompressorNode & music bus from shared coreAudio
    for (const n of [
      this.reverbSend,
      this.reverbNode,
      this.sfxMaster,
      this.musicDuckGain,
      this.musicBusGain,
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
    this.sfxMaster = null;
    this.musicDuckGain = null;
    this.musicBusGain = null;
    this.boundSfxCtx = null;
    this.boundMusicCtx = null;
  }

  // =========================================================================
  // HEAVY INDUSTRIAL FOLEY SFX SYNTHESIS (ZERO 8-BIT BEEPS!)
  // =========================================================================

  /** Heavy 12-gauge LIVE blast with warm WaveShaper saturation & razor-sharp music ducking! */
  playLiveBlast(sawedOff = false): void {
    // Slice active MP3 down instantly on trigger pull so the 12-gauge thunder owns the room!
    this.duckMusic(0.08, 1100, 750, 0.012);
    if (this.tryPlayExternalSfx(sawedOff ? 'shot_sawed' : 'shot_live', 0.98, 0.72)) {
      this.playPumpRack(0.46);
      this.playShellDrop(0.64);
      return;
    }

    const s = this.getSfxContext();
    if (!s) return;
    const { ctx, dry, wet } = s;
    const t = ctx.currentTime;
    const boost = sawedOff ? 1.28 : 1.05;

    // Dedicated saturated blast bus (soft-clipping WaveShaperNode for visceral analog punch)
    const preDrive = ctx.createGain();
    preDrive.gain.setValueAtTime(sawedOff ? 2.15 : 1.75, t);
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.getSoftClipCurve();
    shaper.oversample = '2x';
    const postGain = ctx.createGain();
    postGain.gain.setValueAtTime(sawedOff ? 1.15 : 0.96, t);
    preDrive.connect(shaper).connect(postGain);
    this.connectToBus(postGain, { dry, wet }, sawedOff ? 0.95 : 0.84);

    // 1. Chest-shaking sub-bass punch (90 -> 28 Hz)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(sawedOff ? 96 : 90, t);
    subOsc.frequency.exponentialRampToValueAtTime(28, t + (sawedOff ? 0.56 : 0.44));
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.001, t);
    subG.gain.linearRampToValueAtTime(0.95 * boost, t + 0.002);
    subG.gain.exponentialRampToValueAtTime(0.001, t + (sawedOff ? 0.60 : 0.48));
    subOsc.connect(subG).connect(preDrive);
    subOsc.start(t);
    subOsc.stop(t + 0.65);

    // 2. Heavy low-mid body slam (165 -> 38 Hz)
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(sawedOff ? 180 : 165, t);
    bodyOsc.frequency.exponentialRampToValueAtTime(38, t + 0.25);
    const bodyFilt = ctx.createBiquadFilter();
    bodyFilt.type = 'lowpass';
    bodyFilt.frequency.setValueAtTime(520, t);
    const bodyG = ctx.createGain();
    bodyG.gain.setValueAtTime(0.001, t);
    bodyG.gain.linearRampToValueAtTime(0.68 * boost, t + 0.002);
    bodyG.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    bodyOsc.connect(bodyFilt).connect(bodyG).connect(preDrive);
    bodyOsc.start(t);
    bodyOsc.stop(t + 0.32);

    // 3. High-pressure wideband gunpowder shockwave
    const shockSrc = ctx.createBufferSource();
    shockSrc.buffer = this.getNoiseBuffer(ctx);
    const shockFilt = ctx.createBiquadFilter();
    shockFilt.type = 'lowpass';
    shockFilt.frequency.setValueAtTime(sawedOff ? 4400 : 3400, t);
    shockFilt.frequency.exponentialRampToValueAtTime(240, t + (sawedOff ? 0.68 : 0.54));
    shockFilt.Q.setValueAtTime(0.9, t);
    const shockG = ctx.createGain();
    shockG.gain.setValueAtTime(0.001, t);
    shockG.gain.linearRampToValueAtTime(0.90 * boost, t + 0.0015);
    shockG.gain.exponentialRampToValueAtTime(0.001, t + (sawedOff ? 0.72 : 0.56));
    shockSrc.connect(shockFilt).connect(shockG).connect(preDrive);
    shockSrc.start(t, 0, 0.78);
    shockSrc.stop(t + 0.80);

    // 4. Razor-sharp initial muzzle crack transient
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = this.getNoiseBuffer(ctx);
    const crackFilt = ctx.createBiquadFilter();
    crackFilt.type = 'bandpass';
    crackFilt.frequency.setValueAtTime(sawedOff ? 1850 : 1550, t);
    crackFilt.frequency.exponentialRampToValueAtTime(580, t + 0.09);
    crackFilt.Q.setValueAtTime(1.0, t);
    const crackG = ctx.createGain();
    crackG.gain.setValueAtTime(0.001, t);
    crackG.gain.linearRampToValueAtTime(0.75 * boost, t + 0.001);
    crackG.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    crackSrc.connect(crackFilt).connect(crackG).connect(preDrive);
    crackSrc.start(t, 0.12, 0.14);
    crackSrc.stop(t + 0.16);

    // Mechanical rack + spent brass shell drop on steel table
    this.playPumpRack(0.48);
    this.playShellDrop(0.66);
  }

  playShotLive(): void {
    this.playLiveBlast(false);
  }

  playShotSawed(): void {
    this.playLiveBlast(true);
  }

  /** Dry, crisp steel firing-pin CLICK on a Blank round (ZERO square beep!) */
  playBlankClick(): void {
    // Firing pin hammer snap
    this.playNoiseBurst({
      dur: 0.022,
      filterType: 'bandpass',
      freq: 3800,
      endFreq: 2100,
      q: 3.8,
      vol: 0.44,
      attack: 0.001,
      wet: 0.22,
    });
    // Steel breech double-click resonance
    this.playNoiseBurst({
      dur: 0.018,
      filterType: 'highpass',
      freq: 4600,
      q: 2.5,
      vol: 0.28,
      delay: 0.016,
      attack: 0.001,
      wet: 0.18,
    });
    // Internal spring thud
    this.playBodyTone({
      freq: 310,
      endFreq: 135,
      dur: 0.036,
      type: 'triangle',
      lowpass: 650,
      vol: 0.24,
      delay: 0.004,
      attack: 0.001,
      wet: 0.14,
    });
  }

  /** Heavy 2-stage mechanical steel pump-action rack ("ÇAK-ÇAK") */
  playPumpRack(delay = 0): void {
    // Stage 1: pull forend back (steel slide + breech open)
    this.playNoiseBurst({
      dur: 0.075,
      filterType: 'bandpass',
      freq: 1450,
      endFreq: 2650,
      q: 2.8,
      vol: 0.36,
      delay,
      attack: 0.004,
      wet: 0.30,
    });
    this.playBodyTone({
      freq: 220,
      endFreq: 115,
      dur: 0.055,
      type: 'triangle',
      lowpass: 480,
      vol: 0.22,
      delay: delay + 0.02,
      wet: 0.20,
    });

    // Stage 2: push forend forward (bolt lock clack)
    this.playNoiseBurst({
      dur: 0.085,
      filterType: 'bandpass',
      freq: 1900,
      endFreq: 3150,
      q: 3.1,
      vol: 0.40,
      delay: delay + 0.135,
      attack: 0.003,
      wet: 0.34,
    });
    this.playBodyTone({
      freq: 290,
      endFreq: 145,
      dur: 0.06,
      type: 'triangle',
      lowpass: 560,
      vol: 0.26,
      delay: delay + 0.145,
      wet: 0.22,
    });
  }

  /** Brass 12-gauge shell sliding into steel loading gate */
  playShellInsert(index = 0): void {
    const d = index * 0.21;
    this.playNoiseBurst({
      dur: 0.05,
      filterType: 'bandpass',
      freq: 2200,
      endFreq: 3200,
      q: 3.2,
      vol: 0.24,
      delay: d,
      wet: 0.22,
    });
    this.playBodyTone({
      freq: 460,
      endFreq: 210,
      dur: 0.05,
      type: 'triangle',
      lowpass: 900,
      vol: 0.18,
      delay: d + 0.018,
      wet: 0.18,
    });
    this.playNoiseBurst({
      dur: 0.022,
      filterType: 'highpass',
      freq: 4100,
      q: 3.0,
      vol: 0.16,
      delay: d + 0.042,
      wet: 0.18,
    });
  }

  playShellLoad(index = 0): void {
    this.playShellInsert(index);
  }

  /** Spent brass shell rim bouncing on cold steel table */
  playShellDrop(delay = 0): void {
    const bounces = [
      { t: 0, v: 0.16, f: 4250 },
      { t: 0.095, v: 0.11, f: 4650 },
      { t: 0.155, v: 0.07, f: 4900 },
    ];
    for (const b of bounces) {
      this.playNoiseBurst({
        dur: 0.028,
        filterType: 'bandpass',
        freq: b.f,
        q: 8.5,
        vol: b.v,
        delay: delay + b.t,
        attack: 0.001,
        wet: 0.35,
      });
      this.playBodyTone({
        freq: b.f * 0.45,
        endFreq: b.f * 0.42,
        dur: 0.032,
        type: 'sine',
        vol: b.v * 0.38,
        delay: delay + b.t,
        attack: 0.001,
        wet: 0.30,
      });
    }
  }

  /** Coarse, heavy metal-on-metal hacksaw grinding ("cırrt-cırrt") + severed steel barrel clang */
  playSawBarrel(): void {
    if (this.tryPlayExternalSfx('hand_saw', 0.9, 0.42)) return;
    // 4 heavy, slow, gritty reciprocating metal hacksaw strokes
    for (let i = 0; i < 4; i++) {
      const d = i * 0.185;
      const push = i % 2 === 0;
      // Primary coarse steel grinding body
      this.playNoiseBurst({
        dur: 0.155,
        filterType: 'bandpass',
        freq: push ? 1350 : 1950,
        endFreq: push ? 2350 : 1280,
        q: 3.8,
        vol: 0.44,
        delay: d,
        attack: 0.022,
        wet: 0.44,
      });
      // High-frequency saw tooth metal scrape overtone
      this.playNoiseBurst({
        dur: 0.14,
        filterType: 'bandpass',
        freq: push ? 3400 : 4100,
        endFreq: push ? 4450 : 3100,
        q: 5.5,
        vol: 0.24,
        delay: d + 0.01,
        attack: 0.02,
        wet: 0.36,
      });
      // Resonant hollow barrel vibration
      this.playBodyTone({
        freq: push ? 260 : 310,
        endFreq: push ? 215 : 195,
        dur: 0.13,
        type: 'triangle',
        lowpass: 620,
        vol: 0.14,
        delay: d + 0.01,
        attack: 0.02,
        wet: 0.30,
      });
    }
    // At ~0.74s (~78% cut point): metal snap + severed steel pipe ringing onto table!
    this.playNoiseBurst({
      dur: 0.085,
      filterType: 'bandpass',
      freq: 2800,
      endFreq: 1100,
      q: 5.2,
      vol: 0.42,
      delay: 0.73,
      attack: 0.002,
      wet: 0.56,
    });
    this.playBodyTone({
      freq: 495,
      endFreq: 270,
      dur: 0.20,
      type: 'triangle',
      lowpass: 1150,
      vol: 0.30,
      delay: 0.74,
      wet: 0.48,
    });
    // Secondary table bounce clink
    this.playNoiseBurst({
      dur: 0.045,
      filterType: 'bandpass',
      freq: 3350,
      q: 6.5,
      vol: 0.22,
      delay: 0.87,
      attack: 0.001,
      wet: 0.40,
    });
  }

  playHandSaw(): void {
    this.playSawBarrel();
  }

  /** Cold steel handcuff ratchet clicks ("çıt-çıt-çıt") + chain link clatter */
  playHandcuffs(): void {
    [0, 0.055, 0.11, 0.165].forEach((d, idx) => {
      this.playNoiseBurst({
        dur: 0.025,
        filterType: 'bandpass',
        freq: 3400 + idx * 240,
        q: 6.0,
        vol: 0.28,
        delay: d,
        attack: 0.001,
        wet: 0.34,
      });
      this.playBodyTone({
        freq: 1450 + idx * 140,
        endFreq: 920,
        dur: 0.026,
        type: 'triangle',
        lowpass: 2400,
        vol: 0.11,
        delay: d,
        attack: 0.001,
        wet: 0.28,
      });
    });
    // Chain rattle settling on steel table
    this.playNoiseBurst({
      dur: 0.12,
      filterType: 'highpass',
      freq: 4200,
      q: 2.2,
      vol: 0.14,
      delay: 0.22,
      wet: 0.38,
    });
  }

  /** Magnifying glass dread pulse + crisp shattered glass smash on table */
  playMagnifier(isLive: boolean): void {
    this.playBodyTone({
      freq: isLive ? 145 : 320,
      endFreq: isLive ? 92 : 380,
      dur: 0.38,
      type: 'sine',
      lowpass: 650,
      vol: 0.20,
      attack: 0.03,
      wet: 0.45,
    });
    // Glass shatter on steel table
    this.playNoiseBurst({
      dur: 0.18,
      filterType: 'highpass',
      freq: 4200,
      q: 1.6,
      vol: 0.32,
      delay: 0.46,
      attack: 0.002,
      wet: 0.55,
    });
    [0.47, 0.53, 0.60].forEach((d, idx) => {
      this.playNoiseBurst({
        dur: 0.035,
        filterType: 'bandpass',
        freq: 5200 + idx * 650,
        q: 9.0,
        vol: 0.16 - idx * 0.03,
        delay: d,
        attack: 0.001,
        wet: 0.45,
      });
    });
  }

  /** Zippo flint strike + warm smoke inhale crackle + deep calming exhale */
  playCigarette(): void {
    // Flint wheel spark click
    this.playNoiseBurst({
      dur: 0.024,
      filterType: 'highpass',
      freq: 4600,
      q: 2.8,
      vol: 0.24,
      attack: 0.001,
      wet: 0.20,
    });
    // Soft ember crackle & inhale
    this.playNoiseBurst({
      dur: 0.26,
      filterType: 'bandpass',
      freq: 980,
      endFreq: 680,
      q: 1.4,
      vol: 0.14,
      delay: 0.10,
      attack: 0.04,
      wet: 0.25,
    });
    // Exhale sigh
    this.playNoiseBurst({
      dur: 0.34,
      filterType: 'lowpass',
      freq: 760,
      endFreq: 320,
      q: 0.9,
      vol: 0.15,
      delay: 0.34,
      attack: 0.06,
      wet: 0.32,
    });
  }

  /** Aluminum beer can pull-tab "PISST-TIK" + gulp + pump rack eject + brass shell clink */
  playBeerOpen(): void {
    // Pull tab metallic crack
    this.playNoiseBurst({
      dur: 0.028,
      filterType: 'bandpass',
      freq: 3600,
      q: 3.6,
      vol: 0.28,
      attack: 0.001,
      wet: 0.22,
    });
    // Pressurized fizz hiss
    this.playNoiseBurst({
      dur: 0.17,
      filterType: 'highpass',
      freq: 3100,
      endFreq: 5200,
      q: 1.0,
      vol: 0.18,
      delay: 0.025,
      attack: 0.01,
      wet: 0.20,
    });
    // Gulp thud
    this.playBodyTone({
      freq: 185,
      endFreq: 110,
      dur: 0.11,
      type: 'sine',
      lowpass: 340,
      vol: 0.16,
      delay: 0.15,
      wet: 0.16,
    });
    this.playPumpRack(0.28);
    this.playShellDrop(0.46);
  }

  playBeer(): void {
    this.playBeerOpen();
  }

  playDrinkEject(): void {
    this.playBeerOpen();
  }

  /** Pill bottle rattle + cap pop + swallow + lucky relief or dark toxic groan */
  playExpiredPills(lucky: boolean): void {
    for (let i = 0; i < 3; i++) {
      this.playNoiseBurst({
        dur: 0.032,
        filterType: 'bandpass',
        freq: 2550 + i * 240,
        q: 3.4,
        vol: 0.17,
        delay: i * 0.072,
        wet: 0.20,
      });
    }
    this.playBodyTone({
      freq: 420,
      endFreq: 680,
      dur: 0.036,
      type: 'triangle',
      lowpass: 1200,
      vol: 0.16,
      delay: 0.23,
      wet: 0.18,
    });
    if (lucky) {
      this.playBodyTone({
        freq: 220,
        endFreq: 330,
        dur: 0.34,
        type: 'sine',
        lowpass: 800,
        vol: 0.18,
        delay: 0.34,
        attack: 0.04,
        wet: 0.42,
      });
    } else {
      this.playBodyTone({
        freq: 148,
        endFreq: 48,
        dur: 0.48,
        type: 'triangle',
        lowpass: 240,
        vol: 0.30,
        delay: 0.34,
        attack: 0.02,
        wet: 0.45,
      });
      this.playNoiseBurst({
        dur: 0.26,
        filterType: 'lowpass',
        freq: 420,
        endFreq: 160,
        vol: 0.20,
        delay: 0.35,
        wet: 0.35,
      });
    }
  }

  playMedicine(lucky: boolean): void {
    this.playExpiredPills(lucky);
  }

  /** High-voltage relay clunk + transformer coil hum + electric discharge arc */
  playInverter(): void {
    // Heavy relay switch clack
    this.playNoiseBurst({
      dur: 0.028,
      filterType: 'bandpass',
      freq: 2100,
      q: 3.0,
      vol: 0.30,
      attack: 0.002,
      wet: 0.26,
    });
    // Transformer 120Hz coil hum & polarity flip sweep
    this.playBodyTone({
      freq: 120,
      endFreq: 240,
      dur: 0.24,
      type: 'triangle',
      lowpass: 520,
      vol: 0.22,
      delay: 0.02,
      wet: 0.32,
    });
    // Filtered electrical spark crackle
    this.playNoiseBurst({
      dur: 0.14,
      filterType: 'bandpass',
      freq: 3400,
      endFreq: 1600,
      q: 2.2,
      vol: 0.24,
      delay: 0.08,
      wet: 0.42,
    });
  }

  /** Old speaker static crackle & cryptic muffled voice cadence (ducks music) */
  playBurnerPhone(): void {
    this.duckMusic(0.35, 1400, 450);
    // Old handset speaker click
    this.playNoiseBurst({
      dur: 0.025,
      filterType: 'bandpass',
      freq: 1850,
      q: 3.5,
      vol: 0.22,
      wet: 0.16,
    });
    // Narrow telephone-band static hiss (950-2200 Hz)
    this.playNoiseBurst({
      dur: 0.44,
      filterType: 'bandpass',
      freq: 1450,
      endFreq: 1200,
      q: 3.2,
      vol: 0.18,
      delay: 0.04,
      attack: 0.02,
      wet: 0.22,
    });
    // Eerie low cryptic formant syllables
    this.playBodyTone({
      freq: 320,
      endFreq: 240,
      dur: 0.14,
      type: 'triangle',
      lowpass: 720,
      vol: 0.13,
      delay: 0.10,
      wet: 0.20,
    });
    this.playBodyTone({
      freq: 260,
      endFreq: 195,
      dur: 0.20,
      type: 'triangle',
      lowpass: 620,
      vol: 0.13,
      delay: 0.26,
      wet: 0.24,
    });
  }

  playPhone(): void {
    this.playBurnerPhone();
  }

  /** Pneumatic syringe jab + rushing blood surge + double heartbeat */
  playAdrenaline(): void {
    this.playNoiseBurst({
      dur: 0.07,
      filterType: 'bandpass',
      freq: 2200,
      endFreq: 1100,
      q: 2.4,
      vol: 0.26,
      attack: 0.002,
      wet: 0.22,
    });
    this.playNoiseBurst({
      dur: 0.34,
      filterType: 'lowpass',
      freq: 320,
      endFreq: 920,
      vol: 0.22,
      delay: 0.04,
      attack: 0.06,
      wet: 0.30,
    });
    this.playBodyTone({
      freq: 78,
      endFreq: 36,
      dur: 0.12,
      type: 'sine',
      vol: 0.34,
      delay: 0.14,
    });
    this.playBodyTone({
      freq: 74,
      endFreq: 34,
      dur: 0.12,
      type: 'sine',
      vol: 0.30,
      delay: 0.28,
    });
  }

  playHeal(): void {
    this.playCigarette();
  }

  /** Severed Round 3 life-support defibrillator wire snap + short-circuit arc */
  playDefibCut(): void {
    this.playNoiseBurst({
      dur: 0.28,
      filterType: 'bandpass',
      freq: 2600,
      endFreq: 950,
      q: 2.0,
      vol: 0.34,
      attack: 0.002,
      wet: 0.45,
    });
    this.playBodyTone({
      freq: 360,
      endFreq: 55,
      dur: 0.44,
      type: 'triangle',
      lowpass: 650,
      vol: 0.28,
      delay: 0.02,
      wet: 0.42,
    });
  }

  playHeartbeat(): void {
    this.playBodyTone({ freq: 72, endFreq: 36, dur: 0.12, type: 'sine', vol: 0.30, wet: 0.12 });
    this.playBodyTone({
      freq: 66,
      endFreq: 32,
      dur: 0.14,
      type: 'sine',
      vol: 0.24,
      delay: 0.17,
      wet: 0.12,
    });
  }

  /** Heavy metallic shotgun grip / safety click on lifting */
  playAimCock(): void {
    this.playNoiseBurst({
      dur: 0.045,
      filterType: 'bandpass',
      freq: 1750,
      endFreq: 2600,
      q: 2.8,
      vol: 0.24,
      attack: 0.003,
      wet: 0.24,
    });
    this.playBodyTone({
      freq: 195,
      endFreq: 110,
      dur: 0.06,
      type: 'triangle',
      lowpass: 420,
      vol: 0.20,
      delay: 0.01,
      wet: 0.18,
    });
  }

  /** Cold industrial relay click + quiet low 60Hz/120Hz capacitor hum (ZERO cartoonish "vuuip!" sweep!) */
  playDefibCharge(delay = 0, dur = 0.55): void {
    // Mechanical paddle relay engage click
    this.playNoiseBurst({
      dur: 0.025,
      filterType: 'bandpass',
      freq: 2200,
      q: 3.2,
      vol: 0.22,
      delay,
      attack: 0.001,
      wet: 0.22,
    });
    // Cold low 60Hz / 120Hz mains transformer hum
    this.playBodyTone({
      freq: 60,
      endFreq: 60,
      dur,
      type: 'sine',
      lowpass: 160,
      vol: 0.14,
      delay: delay + 0.02,
      attack: 0.08,
      wet: 0.20,
    });
    this.playBodyTone({
      freq: 120,
      endFreq: 122,
      dur,
      type: 'triangle',
      lowpass: 240,
      vol: 0.075,
      delay: delay + 0.02,
      attack: 0.08,
      wet: 0.18,
    });
  }

  /** Realistic cold 200J electrical discharge: heavy sub-bass thump + 60/120Hz arc crackle + single dry EKG blip */
  playDefibShock(delay = 0): void {
    if (this.tryPlayExternalSfx('defib_shock', 0.95, 0.55)) return;
    // 1. Short heavy chest-thumping sub-bass jolt
    this.playBodyTone({
      freq: 98,
      endFreq: 26,
      dur: 0.28,
      type: 'sine',
      lowpass: 190,
      vol: 0.64,
      delay,
      attack: 0.002,
      wet: 0.45,
    });
    // 2. 60Hz / 120Hz crackling electrical arc discharge
    this.playBodyTone({
      freq: 120,
      endFreq: 60,
      dur: 0.20,
      type: 'triangle',
      lowpass: 340,
      vol: 0.34,
      delay,
      attack: 0.002,
      wet: 0.38,
    });
    this.playNoiseBurst({
      dur: 0.20,
      filterType: 'bandpass',
      freq: 1650,
      endFreq: 460,
      q: 1.6,
      vol: 0.48,
      delay,
      attack: 0.001,
      wet: 0.56,
    });
    this.playNoiseBurst({
      dur: 0.09,
      filterType: 'highpass',
      freq: 3600,
      q: 1.8,
      vol: 0.26,
      delay: delay + 0.015,
      attack: 0.001,
      wet: 0.35,
    });
    // 3. Single dry, damped medical EKG monitor pulse (no rising tone!)
    this.playBodyTone({
      freq: 920,
      endFreq: 920,
      dur: 0.055,
      type: 'sine',
      vol: 0.095,
      delay: delay + 0.26,
      attack: 0.002,
      wet: 0.14,
    });
  }

  /** Blackout cold silence -> relay/hum -> 200J defibrillator shock revive */
  playDefibRevive(): void {
    this.duckMusic(0.08, 1650, 750, 0.015);
    this.playDefibCharge(0.32, 0.54);
    this.playDefibShock(0.90);
  }

  /** Classic Round 1-2 Death -> Hospital flatline -> Doctor 200J paddle revival */
  playDoctorFlatlineRevive(): void {
    this.duckMusic(0.08, 2800, 900, 0.02);
    this.playBodyTone({
      freq: 920,
      endFreq: 918,
      dur: 1.10,
      type: 'sine',
      vol: 0.10,
      delay: 0.05,
      attack: 0.02,
      wet: 0.25,
    });
    this.playDefibCharge(1.25, 0.60);
    this.playDefibShock(1.90);
  }

  /** Heavy iron cash briefcase latches + dark hinge creak */
  playBriefcaseOpen(): void {
    this.playNoiseBurst({
      dur: 0.03,
      filterType: 'bandpass',
      freq: 2900,
      q: 4.5,
      vol: 0.24,
      wet: 0.30,
    });
    this.playNoiseBurst({
      dur: 0.03,
      filterType: 'bandpass',
      freq: 3100,
      q: 4.5,
      vol: 0.24,
      delay: 0.11,
      wet: 0.30,
    });
    this.playNoiseBurst({
      dur: 0.24,
      filterType: 'bandpass',
      freq: 620,
      endFreq: 920,
      q: 3.2,
      vol: 0.18,
      delay: 0.18,
      attack: 0.03,
      wet: 0.38,
    });
  }

  playPenScratch(): void {
    this.playNoiseBurst({
      dur: 0.032,
      filterType: 'bandpass',
      freq: 3400,
      q: 2.4,
      vol: 0.10,
      wet: 0.12,
    });
  }

  /** Heavy hydraulic steel pit lift + metal lid clank */
  playCrateOpen(): void {
    this.playBodyTone({
      freq: 96,
      endFreq: 142,
      dur: 0.28,
      type: 'triangle',
      lowpass: 260,
      vol: 0.24,
      attack: 0.02,
      wet: 0.34,
    });
    this.playNoiseBurst({
      dur: 0.24,
      filterType: 'bandpass',
      freq: 560,
      endFreq: 860,
      q: 2.2,
      vol: 0.22,
      wet: 0.38,
    });
    this.playNoiseBurst({
      dur: 0.055,
      filterType: 'bandpass',
      freq: 1950,
      q: 4.0,
      vol: 0.24,
      delay: 0.24,
      wet: 0.36,
    });
  }

  /** Solid object landing on steel table tray */
  playItemPlace(): void {
    this.playBodyTone({
      freq: 165,
      endFreq: 68,
      dur: 0.085,
      type: 'triangle',
      lowpass: 380,
      vol: 0.26,
      wet: 0.24,
    });
    this.playNoiseBurst({
      dur: 0.04,
      filterType: 'bandpass',
      freq: 1550,
      q: 2.4,
      vol: 0.18,
      delay: 0.015,
      wet: 0.26,
    });
  }

  /** Dark cinematic industrial victory chord + briefcase latch (ZERO 8-bit Mario arpeggio!) */
  playVictory(won: boolean): void {
    if (!won) {
      this.playDefeat();
      return;
    }
    this.duckMusic(0.16, 2200, 900);
    this.playBriefcaseOpen();
    // Deep, dark industrial D-minor/fifth sub-bass chord resonating in concrete cellar
    const freqs = [73.42, 110.0, 146.83];
    freqs.forEach((f, idx) => {
      this.playBodyTone({
        freq: f,
        endFreq: f * 0.992,
        dur: 1.55,
        type: idx === 0 ? 'sine' : 'triangle',
        lowpass: 380,
        vol: idx === 0 ? 0.28 : 0.16,
        delay: 0.16 + idx * 0.07,
        attack: 0.08,
        wet: 0.62,
      });
    });
  }

  /** Cold flatline EKG + ominous concrete cellar sub-rumble */
  playDefeat(): void {
    this.duckMusic(0.14, 2400, 950);
    this.playBodyTone({
      freq: 880,
      endFreq: 874,
      dur: 1.45,
      type: 'sine',
      vol: 0.10,
      delay: 0.05,
      attack: 0.03,
      wet: 0.35,
    });
    this.playBodyTone({
      freq: 62,
      endFreq: 36,
      dur: 1.75,
      type: 'sine',
      lowpass: 140,
      vol: 0.34,
      delay: 0.08,
      attack: 0.08,
      wet: 0.55,
    });
  }
}

export const buckshotAudio = new BuckshotAudioEngine();
