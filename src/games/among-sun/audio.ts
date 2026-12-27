import { coreAudio } from '../../engine/audio.ts';
import type { KillAnimationKind, SabotageKind } from './types.ts';

export type AmongMusicTrackId = 'lobby' | 'explore' | 'crisis' | 'meeting';
export type AmongMusicMode = 'none' | AmongMusicTrackId;
export type FootstepSurface = 'metal' | 'soft';

export interface AmongMusicTrackConfig {
  id: AmongMusicTrackId;
  file: string;
  url: string;
  targetGain: number;
}

export interface AmongAudioBackend {
  ensureContext(): AudioContext | null;
  getMusicNode(): GainNode | null;
  getSfxNode(): GainNode | null;
  isMuted(): boolean;
  fetchFn?: typeof fetch;
}

interface ActiveMp3Voice {
  trackId: AmongMusicTrackId;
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

export const AMONG_MUSIC_TRACKS: Record<AmongMusicTrackId, AmongMusicTrackConfig> = {
  lobby: {
    id: 'lobby',
    file: 'bgm_lobby.mp3',
    url: resolvePublicAssetUrl('assets/among-sun/audio/bgm_lobby.mp3'),
    targetGain: 0.5,
  },
  explore: {
    id: 'explore',
    file: 'bgm_explore.mp3',
    url: resolvePublicAssetUrl('assets/among-sun/audio/bgm_explore.mp3'),
    targetGain: 0.34,
  },
  crisis: {
    id: 'crisis',
    file: 'bgm_crisis.mp3',
    url: resolvePublicAssetUrl('assets/among-sun/audio/bgm_crisis.mp3'),
    targetGain: 0.44,
  },
  meeting: {
    id: 'meeting',
    file: 'bgm_meeting.mp3',
    url: resolvePublicAssetUrl('assets/among-sun/audio/bgm_meeting.mp3'),
    targetGain: 0.36,
  },
};

export function getCrossfadeSeconds(from: AmongMusicMode, to: AmongMusicMode): number {
  if (to === 'none') return 0.4;
  if (from === 'none') return 0.55;
  if (from === 'lobby' && to === 'explore') return 1.1;
  if (from === 'explore' && to === 'crisis') return 0.35;
  if (from === 'crisis' && to === 'explore') return 0.85;
  if (to === 'meeting') return 0.45;
  return 0.75;
}

const DEFAULT_BACKEND: AmongAudioBackend = {
  ensureContext: () => coreAudio.ensureContext(),
  getMusicNode: () => coreAudio.getMusicNode(),
  getSfxNode: () => coreAudio.getSfxNode(),
  isMuted: () => coreAudio.getSettings().muted,
};

export class AmongSunAudio {
  private readonly backend: AmongAudioBackend;
  private noiseBuf: AudioBuffer | null = null;
  private sfxMaster: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private boundSfxCtx: AudioContext | null = null;

  // Dedicated Music Bus: AudioBufferSourceNode -> trackGain -> musicDuckGain -> musicBusGain -> coreAudio.getMusicNode()
  private boundMusicCtx: AudioContext | null = null;
  private musicBusGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;

  // Decoded MP3 cache & single-flight fetch/decode promises
  private trackBuffers = new Map<AmongMusicTrackId, AudioBuffer>();
  private trackLoadPromises = new Map<string, Promise<AudioBuffer | null>>();
  private trackLoadFailed = new Set<AmongMusicTrackId>();
  private preloadTriggered = false;

  // Active & fading MP3 voices
  private activeVoice: ActiveMp3Voice | null = null;
  private fadingVoices = new Set<ActiveMp3Voice>();

  // Desired state & procedural fallback state
  private desiredTrack: AmongMusicMode = 'none';
  private musicUrgent = false;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicNextNoteTime = 0;
  private musicStep = 0;

  private ambienceEnabled = true;
  private ambienceNodes: { stop: () => void } | null = null;

  // Dynamic ducking state (named persistent channels + timed one-shot ducks)
  private duckChannels = new Map<string, number>();
  private timedDucks = new Set<TimedDuckEntry>();
  private currentDuckFactor = 1;

  // Autoplay unlock listeners
  private unlockListenersBound = false;
  private readonly boundUnlockHandler = () => {
    void this.unlock();
  };

  // Optional hybrid external SFX registry (opt-in only; never fires unsolicited 404 fetches)
  private externalSfxRegistry = new Map<string, string>();
  private externalSfxBuffers = new Map<string, AudioBuffer>();
  private externalSfxPromises = new Map<string, Promise<AudioBuffer | null>>();

  private lastUiSoundAt: Record<string, number> = {};

  constructor(backend: AmongAudioBackend = DEFAULT_BACKEND) {
    this.backend = backend;
  }

  private canPlayThrottled(key: string, minIntervalMs: number): boolean {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.lastUiSoundAt[key] ?? -Infinity;
    if (nowMs - prev < minIntervalMs) return false;
    this.lastUiSoundAt[key] = nowMs;
    return true;
  }

  // =========================================================================
  // BUS INITIALIZATION (Strict Music vs SFX separation)
  // =========================================================================

  private ensureSfxBus(ctx: AudioContext): { dry: AudioNode; wet: AudioNode | null } | null {
    const out = this.backend.getSfxNode();
    if (!out) return null;
    if (this.boundSfxCtx !== ctx || !this.sfxMaster) {
      this.boundSfxCtx = ctx;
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

  private ensureMusicBus(
    ctx: AudioContext,
  ): { duckGain: GainNode; busGain: GainNode } | null {
    const out = this.backend.getMusicNode();
    if (!out) return null;
    if (this.boundMusicCtx !== ctx || !this.musicBusGain || !this.musicDuckGain) {
      this.boundMusicCtx = ctx;
      const busGain = ctx.createGain();
      busGain.gain.setValueAtTime(this.ambienceEnabled ? 1 : 0, ctx.currentTime);
      busGain.connect(out);

      const duckGain = ctx.createGain();
      duckGain.gain.setValueAtTime(this.currentDuckFactor, ctx.currentTime);
      duckGain.connect(busGain);

      this.musicBusGain = busGain;
      this.musicDuckGain = duckGain;
    }
    return { duckGain: this.musicDuckGain, busGain: this.musicBusGain };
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

  // =========================================================================
  // HYBRID MP3 PRELOADING, SEAMLESS LOOPING & AUTOPLAY SAFETY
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

  /** Resumes suspended AudioContext after first user gesture and smoothly fades in any pending track. */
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
    if (ctx.state === 'running') {
      this.disarmAutoplayUnlock();
      this.preloadAllTracks();
      if (this.desiredTrack !== 'none' && this.ambienceEnabled) {
        if (!this.activeVoice || this.activeVoice.trackId !== this.desiredTrack) {
          this.syncActivePlayback(this.desiredTrack, 0.55);
        }
      }
    }
  }

  /** Fetches and decodes a single MP3 track once (single-flight lock per URL). */
  preloadTrack(trackId: AmongMusicTrackId): Promise<AudioBuffer | null> {
    const cached = this.trackBuffers.get(trackId);
    if (cached) return Promise.resolve(cached);

    const cfg = AMONG_MUSIC_TRACKS[trackId];
    const inflight = this.trackLoadPromises.get(cfg.url);
    if (inflight) return inflight;

    const fetcher = this.backend.fetchFn ?? (typeof fetch === 'function' ? fetch : null);
    if (!fetcher) {
      this.trackLoadFailed.add(trackId);
      return Promise.resolve(null);
    }

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetcher(cfg.url);
        if (!res.ok) {
          this.trackLoadFailed.add(trackId);
          return null;
        }
        const raw = await res.arrayBuffer();
        const ctx = this.backend.ensureContext();
        if (!ctx) return null;
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        this.trackBuffers.set(trackId, decoded);
        this.trackLoadFailed.delete(trackId);

        // If this track is currently desired and we are still on procedural fallback (or silent), promote smoothly!
        if (
          this.desiredTrack === trackId &&
          this.ambienceEnabled &&
          ctx.state === 'running' &&
          this.activeVoice?.trackId !== trackId
        ) {
          this.syncActivePlayback(trackId, 0.65);
        }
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

  /** Prioritizes bgm_lobby.mp3 first, then preloads explore, crisis, and meeting in the background. */
  preloadAllTracks(): void {
    if (this.preloadTriggered) return;
    this.preloadTriggered = true;
    void this.preloadTrack('lobby').finally(() => {
      void this.preloadTrack('explore');
      void this.preloadTrack('crisis');
      void this.preloadTrack('meeting');
    });
  }

  private destroyVoiceImmediately(voice: ActiveMp3Voice): void {
    if (voice.fadeOutTimer !== null) {
      clearTimeout(voice.fadeOutTimer);
      voice.fadeOutTimer = null;
    }
    this.fadingVoices.delete(voice);
    try {
      voice.source.stop();
    } catch {
      // ignore already stopped
    }
    try {
      voice.source.disconnect();
    } catch {
      // ignore
    }
    try {
      voice.gain.disconnect();
    } catch {
      // ignore
    }
  }

  private fadeOutVoice(voice: ActiveMp3Voice, fadeSec: number, ctx: AudioContext): void {
    if (voice.fadeOutTimer !== null) {
      clearTimeout(voice.fadeOutTimer);
      voice.fadeOutTimer = null;
    }
    if (fadeSec <= 0.01) {
      this.destroyVoiceImmediately(voice);
      return;
    }
    this.fadingVoices.add(voice);
    const now = ctx.currentTime;
    try {
      const curVal = Number.isFinite(voice.gain.gain.value) ? voice.gain.gain.value : voice.targetGain;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(Math.max(0, curVal), now);
      voice.gain.gain.linearRampToValueAtTime(0, now + fadeSec);
    } catch {
      this.destroyVoiceImmediately(voice);
      return;
    }
    voice.fadeOutTimer = setTimeout(() => {
      this.destroyVoiceImmediately(voice);
    }, Math.ceil(fadeSec * 1000) + 60);
  }

  private startMp3Track(
    trackId: AmongMusicTrackId,
    buffer: AudioBuffer,
    fadeSec: number,
    ctx: AudioContext,
  ): boolean {
    const bus = this.ensureMusicBus(ctx);
    if (!bus) return false;

    // Clean sub-bass: silence and stop procedural synth loop + 52/104Hz engine hum immediately
    this.stopProceduralMusicLoop();
    this.stopAmbience();

    const cfg = AMONG_MUSIC_TRACKS[trackId];
    const now = ctx.currentTime;

    // Crossfade out the previous MP3 voice (if any)
    if (this.activeVoice) {
      const oldVoice = this.activeVoice;
      this.activeVoice = null;
      this.fadeOutVoice(oldVoice, fadeSec, ctx);
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const gain = ctx.createGain();
    gain.gain.cancelScheduledValues(now);
    if (fadeSec > 0.01) {
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(cfg.targetGain, now + fadeSec);
    } else {
      gain.gain.setValueAtTime(cfg.targetGain, now);
    }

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

  private syncActivePlayback(trackId: AmongMusicTrackId, fadeSec: number): void {
    if (!this.ambienceEnabled) return;
    const ctx = this.backend.ensureContext();
    if (!ctx) return;

    // Autoplay guard: if suspended, arm unlock and wait for user gesture
    if (ctx.state === 'suspended') {
      this.armAutoplayUnlock();
      void this.preloadTrack(trackId);
      return;
    }

    // Already playing this exact MP3 track -> strictly idempotent
    if (this.activeVoice && this.activeVoice.trackId === trackId) {
      return;
    }

    const buffer = this.trackBuffers.get(trackId);
    if (buffer) {
      this.startMp3Track(trackId, buffer, fadeSec, ctx);
      return;
    }

    // Trigger preload (single-flight) and use procedural fallback until ready or if missing
    if (!this.trackLoadFailed.has(trackId)) {
      void this.preloadTrack(trackId);
    }

    // If an older MP3 track was playing while the new one is still decoding, fade it out cleanly
    if (this.activeVoice) {
      const prev = this.activeVoice;
      this.activeVoice = null;
      this.fadeOutVoice(prev, Math.min(fadeSec, 0.5), ctx);
    }

    this.startProceduralMusicLoop(ctx);
  }

  // =========================================================================
  // DYNAMIC DUCKING (Overlapping named channels + timed one-shot ducking)
  // =========================================================================

  private computeTargetDuckFactor(): number {
    let factor = 1;
    for (const v of this.duckChannels.values()) {
      if (v < factor) factor = v;
    }
    for (const entry of this.timedDucks) {
      if (entry.factor < factor) factor = entry.factor;
    }
    return Math.max(0, Math.min(1, factor));
  }

  private applyDuckGain(rampSec: number): void {
    const target = this.computeTargetDuckFactor();
    this.currentDuckFactor = target;

    const ctx = this.boundMusicCtx ?? this.backend.ensureContext();
    if (!ctx) return;
    const bus = this.ensureMusicBus(ctx);
    if (!bus) return;

    const now = ctx.currentTime;
    const g = bus.duckGain.gain;
    const curVal = Number.isFinite(g.value) ? g.value : target;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0, curVal), now);
    g.linearRampToValueAtTime(target, now + Math.max(0.02, rampSec));
  }

  /**
   * Temporarily ducks music to `factor` (0..1) for `holdMs`, then releases smoothly over `releaseMs`.
   * Multiple overlapping ducks compose safely via `Math.min`.
   */
  duckMusic(factor: number, holdMs: number, releaseMs = 600): void {
    const clamped = Math.max(0, Math.min(1, factor));
    const entry: TimedDuckEntry = {
      factor: clamped,
      releaseMs: Math.max(40, releaseMs),
      timer: null,
    };
    this.timedDucks.add(entry);
    this.applyDuckGain(0.045);

    entry.timer = setTimeout(() => {
      entry.timer = null;
      this.timedDucks.delete(entry);
      this.applyDuckGain(entry.releaseMs / 1000);
    }, Math.max(0, holdMs));
  }

  /**
   * Sets or clears a persistent named duck channel (e.g. 'task_modal', 'kill_cutscene', 'ejection').
   * Pass `factor = null` to release that channel over `releaseMs`.
   */
  setDuckChannel(key: string, factor: number | null, releaseMs = 350): void {
    if (factor === null) {
      if (!this.duckChannels.has(key)) return;
      this.duckChannels.delete(key);
      this.applyDuckGain(Math.max(0.04, releaseMs / 1000));
    } else {
      const clamped = Math.max(0, Math.min(1, factor));
      const prev = this.duckChannels.get(key);
      if (prev === clamped) return;
      this.duckChannels.set(key, clamped);
      this.applyDuckGain(0.05);
    }
  }

  clearAllDucks(releaseMs = 200): void {
    for (const entry of this.timedDucks) {
      if (entry.timer !== null) clearTimeout(entry.timer);
    }
    this.timedDucks.clear();
    this.duckChannels.clear();
    this.applyDuckGain(Math.max(0.03, releaseMs / 1000));
  }

  // =========================================================================
  // PUBLIC MUSIC LIFECYCLE & STATE CONTROL
  // =========================================================================

  /** Switches active music track with smart crossfading. Strictly idempotent for the active track. */
  setMusicMode(mode: AmongMusicMode, urgent = false, overrideFadeSec?: number): void {
    const prevMode = this.desiredTrack;
    const modeChanged = prevMode !== mode;
    this.desiredTrack = mode;
    this.musicUrgent = urgent;

    if (mode === 'none') {
      this.stopMusic(false);
      return;
    }

    // Begin non-blocking background preload on first music request
    this.preloadAllTracks();

    if (!this.ambienceEnabled) return;

    // Idempotent check: if mode didn't change and the right voice (or procedural fallback) is already active, do nothing!
    if (!modeChanged) {
      if (this.activeVoice && this.activeVoice.trackId === mode) {
        return;
      }
      if (this.musicTimer !== null && !this.trackBuffers.has(mode)) {
        return;
      }
    }

    const fadeSec =
      overrideFadeSec !== undefined ? overrideFadeSec : getCrossfadeSeconds(prevMode, mode);

    if (modeChanged) {
      this.musicStep = 0;
      const ctx = this.backend.ensureContext();
      if (ctx) this.musicNextNoteTime = ctx.currentTime + 0.05;
    }

    this.syncActivePlayback(mode, fadeSec);
  }

  /** Alias for setMusicMode for ergonomic API clarity. */
  setMusicState(mode: AmongMusicMode, urgent = false, overrideFadeSec?: number): void {
    this.setMusicMode(mode, urgent, overrideFadeSec);
  }

  /** Stops all active MP3 and procedural music tracks cleanly. */
  stopMusic(immediate = false): void {
    this.desiredTrack = 'none';
    this.stopProceduralMusicLoop();

    const ctx = this.boundMusicCtx;
    if (this.activeVoice) {
      const v = this.activeVoice;
      this.activeVoice = null;
      if (immediate || !ctx) {
        this.destroyVoiceImmediately(v);
      } else {
        this.fadeOutVoice(v, 0.35, ctx);
      }
    }

    if (immediate) {
      for (const fv of Array.from(this.fadingVoices)) {
        this.destroyVoiceImmediately(fv);
      }
    }
  }

  /** Full cleanup on game unmount / exit to portal so AMONG SUN audio never leaks. */
  dispose(): void {
    this.disarmAutoplayUnlock();
    this.stopMusic(true);
    this.stopAmbience();
    for (const entry of this.timedDucks) {
      if (entry.timer !== null) clearTimeout(entry.timer);
    }
    this.timedDucks.clear();
    this.duckChannels.clear();
    this.currentDuckFactor = 1;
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

  stopAll(): void {
    this.dispose();
  }

  isRealMp3Playing(): boolean {
    return this.activeVoice !== null;
  }

  getMusicState(): {
    desiredTrack: AmongMusicMode;
    activeMp3Track: AmongMusicTrackId | null;
    usingFallback: boolean;
    duckFactor: number;
    activeVoiceCount: number;
    ambienceEnabled: boolean;
  } {
    return {
      desiredTrack: this.desiredTrack,
      activeMp3Track: this.activeVoice?.trackId ?? null,
      usingFallback: this.musicTimer !== null && this.activeVoice === null,
      duckFactor: this.currentDuckFactor,
      activeVoiceCount: (this.activeVoice ? 1 : 0) + this.fadingVoices.size,
      ambienceEnabled: this.ambienceEnabled,
    };
  }

  isAmbienceEnabled(): boolean {
    return this.ambienceEnabled;
  }

  setAmbienceEnabled(enabled: boolean): void {
    this.ambienceEnabled = enabled;
    const ctx = this.boundMusicCtx ?? this.backend.ensureContext();
    if (ctx && this.musicBusGain) {
      const now = ctx.currentTime;
      const g = this.musicBusGain.gain;
      const curVal = Number.isFinite(g.value) ? g.value : enabled ? 1 : 0;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0, curVal), now);
      g.linearRampToValueAtTime(enabled ? 1 : 0, now + 0.18);
    }
    if (!enabled) {
      this.stopProceduralMusicLoop();
      this.stopAmbience();
    } else if (this.desiredTrack !== 'none') {
      this.syncActivePlayback(this.desiredTrack, 0.45);
    }
  }

  // =========================================================================
  // PROCEDURAL FALLBACK MUSIC & SHIP HUM (Active ONLY when MP3 is unavailable)
  // =========================================================================

  private startProceduralMusicLoop(ctx: AudioContext): void {
    if (this.musicTimer !== null) return;
    this.musicNextNoteTime = ctx.currentTime + 0.05;
    this.musicTimer = setInterval(() => this.pumpMusicLookahead(), 85);
  }

  private stopProceduralMusicLoop(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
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
    // Never run procedural loop while real MP3 is playing!
    if (this.activeVoice || this.desiredTrack === 'none') {
      this.stopProceduralMusicLoop();
      return;
    }
    if (!this.ambienceEnabled || this.backend.isMuted()) return;
    const ctx = this.backend.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const bus = this.ensureMusicBus(ctx);
    if (!bus) return;
    const out = bus.duckGain;

    const now = ctx.currentTime;
    if (this.musicNextNoteTime < now - 0.15) {
      this.musicNextNoteTime = now + 0.04;
    }

    const lookahead = now + 0.24;
    while (this.musicNextNoteTime < lookahead) {
      const t = this.musicNextNoteTime;
      const step = this.musicStep++;

      if (this.desiredTrack === 'lobby') {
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
      } else if (this.desiredTrack === 'explore') {
        const stepDur = 0.38;
        if (step % 16 === 0) {
          const root = step % 32 === 0 ? 55 : 51.91;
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
      } else if (this.desiredTrack === 'crisis') {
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
      } else if (this.desiredTrack === 'meeting') {
        const stepDur = this.musicUrgent ? 0.25 : 0.285;
        const groove = [98, 0, 98, 116.54, 130.81, 0, 116.54, 92.5];
        const note = groove[step % groove.length];
        if (note > 0) {
          this.scheduleMusicNote(ctx, out, t, note, stepDur * 0.9, 'triangle', 0.072, 460);
        }
        if (step % 2 === 0) {
          this.scheduleMusicTick(
            ctx,
            out,
            t,
            this.musicUrgent ? 2600 : 1650,
            this.musicUrgent ? 0.032 : 0.02,
          );
        }
        if (step % 8 === 4) {
          const chord = step % 16 === 4 ? 293.66 : 277.18;
          this.scheduleMusicNote(ctx, out, t, chord, 0.45, 'sine', 0.03, 950);
        }
        this.musicNextNoteTime += stepDur;
      }
    }
  }

  /**
   * Procedural low-frequency ship engine hum fallback.
   * Automatically suppressed whenever a real MP3 track is actively playing so sub-bass stays clean.
   */
  startAmbience(): void {
    if (!this.ambienceEnabled || this.ambienceNodes || this.activeVoice) return;
    if (this.desiredTrack !== 'none' && this.trackBuffers.has(this.desiredTrack)) return;

    const ctx = this.backend.ensureContext();
    if (!ctx || this.backend.isMuted() || ctx.state !== 'running') return;
    const bus = this.ensureMusicBus(ctx);
    if (!bus) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.04, ctx.currentTime + 0.9);
    master.connect(bus.duckGain);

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
          master.gain.setValueAtTime(Math.max(0.0005, master.gain.value), now);
          master.gain.linearRampToValueAtTime(0, now + 0.22);
          setTimeout(() => {
            try {
              oscA.stop();
              oscB.stop();
              noise.stop();
              master.disconnect();
            } catch {
              // ignore already stopped
            }
          }, 260);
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

  // =========================================================================
  // OPTIONAL HYBRID EXTERNAL SFX HOOK (Zero unsolicited 404 fetches)
  // =========================================================================

  /** Registers an optional future SFX file under public/assets/among-sun/sfx/ without fetching immediately. */
  registerExternalSfx(id: string, relativeOrAbsoluteUrl: string): void {
    const url =
      relativeOrAbsoluteUrl.startsWith('http://') ||
      relativeOrAbsoluteUrl.startsWith('https://') ||
      relativeOrAbsoluteUrl.startsWith('/')
        ? relativeOrAbsoluteUrl
        : resolvePublicAssetUrl(`assets/among-sun/sfx/${relativeOrAbsoluteUrl}`);
    this.externalSfxRegistry.set(id, url);
  }

  /** Preloads a previously registered external SFX file (no-op if not registered). */
  preloadExternalSfx(id: string): Promise<AudioBuffer | null> {
    const cached = this.externalSfxBuffers.get(id);
    if (cached) return Promise.resolve(cached);
    const url = this.externalSfxRegistry.get(id);
    if (!url) return Promise.resolve(null);
    const inflight = this.externalSfxPromises.get(url);
    if (inflight) return inflight;

    const fetcher = this.backend.fetchFn ?? (typeof fetch === 'function' ? fetch : null);
    if (!fetcher) return Promise.resolve(null);

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetcher(url);
        if (!res.ok) return null;
        const raw = await res.arrayBuffer();
        const ctx = this.backend.ensureContext();
        if (!ctx) return null;
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        this.externalSfxBuffers.set(id, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.externalSfxPromises.delete(url);
      }
    })();

    this.externalSfxPromises.set(url, promise);
    return promise;
  }

  /**
   * Plays a preloaded external SFX on the SFX bus (coreAudio.getSfxNode()).
   * Returns false immediately (with zero network calls) if not loaded so procedural SFX fallback runs cleanly.
   */
  playExternalSfx(id: string, volume = 0.85, playbackRate = 1): boolean {
    const buf = this.externalSfxBuffers.get(id);
    if (!buf || this.backend.isMuted()) return false;
    const ctx = this.backend.ensureContext();
    if (!ctx) return false;
    const bus = this.ensureSfxBus(ctx);
    if (!bus) return false;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(Math.max(0.25, Math.min(4, playbackRate)), now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0, Math.min(1.5, volume)), now);
    src.connect(gain);
    gain.connect(bus.dry);
    src.start(now);
    return true;
  }

  // =========================================================================
  // PROCEDURAL SCI-FI & MECHANICAL SFX ENGINE (Strictly on coreAudio.getSfxNode())
  // =========================================================================

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    vol = 0.14,
    delay = 0,
    withReverb = false,
  ) {
    const ctx = this.backend.ensureContext();
    if (!ctx || this.backend.isMuted()) return;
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
    const ctx = this.backend.ensureContext();
    if (!ctx || this.backend.isMuted()) return;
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
    const ctx = this.backend.ensureContext();
    if (!ctx || this.backend.isMuted()) return;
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

  /** Metallic grate vs cushioned cabin deck footsteps with distance attenuation & natural pitch jitter */
  playStep(surface: FootstepSurface = 'metal', distanceGain = 1) {
    const scale = Math.max(0, Math.min(1, distanceGain));
    if (scale <= 0.03) return;
    if (this.playExternalSfx(`step_${surface}`, 0.45 * scale, 0.92 + Math.random() * 0.16)) return;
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
    if (this.playExternalSfx('task_complete', 0.85)) return;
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
    if (this.playExternalSfx('vent', 0.8 * scale)) return;
    // Metallic grate clank + hollow duct vacuum whoosh
    this.playNoise(0.07, 'highpass', 1900, 2.4, 0.11 * scale, 0, 900, true);
    this.playTone(360, 118, 0.11, 'square', 0.07 * scale, 0, true);
    this.playNoise(0.18, 'bandpass', 540, 1.8, 0.15 * scale, 0.03, 150, true);
    this.playTone(210, 74, 0.17, 'sawtooth', 0.095 * scale, 0.03, true);
  }

  playKill() {
    if (this.playExternalSfx('kill', 0.9)) return;
    this.playTone(190, 42, 0.28, 'sawtooth', 0.22, 0, true);
    this.playTone(480, 90, 0.18, 'square', 0.14, 0.04, true);
    this.playNoise(0.16, 'bandpass', 620, 1.4, 0.14, 0.02, 160, true);
  }

  /** Dramatic Among Us violin sting + layered weapon SFX per execution type */
  playKillAnimation(kind: KillAnimationKind) {
    if (this.playExternalSfx(`kill_${kind}`, 0.92)) return;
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
    if (this.playExternalSfx('report_horn', 0.95)) return;
    this.playTone(145, 58, 0.34, 'sawtooth', 0.22, 0, true);
    this.playNoise(0.22, 'lowpass', 900, 1.0, 0.14, 0, 180, true);
    this.playTone(520, 760, 0.22, 'sawtooth', 0.16, 0.04, true);
    this.playTone(760, 490, 0.4, 'sawtooth', 0.16, 0.26, true);
    this.playTone(95, 42, 0.46, 'triangle', 0.2, 0.3, true);
  }

  playEmergencyKlaxon() {
    if (this.playExternalSfx('emergency_klaxon', 0.95)) return;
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
    if (this.playExternalSfx('eject', 0.9)) return;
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
    if (this.playExternalSfx('door_slam', 0.85 * scale)) return;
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
