import {
  buildWsUrl,
  normalizeMpHost,
  type MpChatMessage,
  type MpEmoteEvent,
} from '../../../engine/mpUtils';
import { P2PRoomMesh, type P2PSignalPayload } from '../../../engine/p2pMesh';
import type { BiomeId, HeroId, SpellId } from '../types';

export type MpMode = 'coop' | 'pvp';

export interface MpRoomPlayer {
  id: string;
  name: string;
  heroId: HeroId;
  ready: boolean;
  connected?: boolean;
}

export interface MpRoomState {
  code: string;
  hostId: string;
  mode: MpMode;
  biomeId: BiomeId;
  hasPassword?: boolean;
  spectatorCount?: number;
  rematchVotes?: string[];
  inGame: boolean;
  players: MpRoomPlayer[];
}

export interface MpClientInput {
  moveX: number;
  moveY: number;
  aimAngle: number;
  attack: boolean;
  dash: boolean;
  active: boolean;
  pickCardIdx: number; // -1 = none, 0..2 = pick quick card
}

export interface MpQuickCard {
  id: string;
  title: string;
  tag: string;
  color: string;
  kind: 'damage' | 'haste' | 'hp' | 'speed' | 'crit' | 'spell';
  spellId?: SpellId;
}

export interface MpPlayerSnap {
  id: string;
  name: string;
  heroId: HeroId;
  color: string;
  x: number;
  y: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  shield: number;
  downed: boolean;
  reviveProgress: number; // 0..1
  dashRatio: number;
  activeRatio: number;
  activeCooldownSec: number;
  berserk: boolean;
  furyTimer: number;
  kills: number;
  damageDealt: number;
  roundWins: number;
  level: number;
  xpRatio: number;
  pendingCards: MpQuickCard[];
  orbitalsCount: number;
  orbitalAngle: number;
  auraRadius: number;
}

export interface MpEnemySnap {
  id: number;
  kind: string;
  name?: string;
  title?: string;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  color: string;
  coreColor: string;
  hitFlash: boolean;
  bossPhase: number;
}

export interface MpProjSnap {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  core: string;
  ownerId: string;
}

export interface MpSlashSnap {
  x: number;
  y: number;
  angle: number;
  arc: number;
  r: number;
  color: string;
  ratio: number;
}

export interface MpRuneSnap {
  id: number;
  x: number;
  y: number;
  kind: 'heal' | 'shield' | 'fury' | 'haste';
}

export interface MpFxBurstSnap {
  x: number;
  y: number;
  r: number;
  color: string;
  ratio: number;
}

export interface MpWorldSnapshot {
  mode: MpMode;
  biomeId: BiomeId;
  arenaRadius: number;
  elapsed: number;
  wave: number;
  totalWaves: number;
  waveRemaining: number;
  pvpRound: number;
  pvpMaxRounds: number;
  banner: string | null;
  bannerSub: string | null;
  players: MpPlayerSnap[];
  enemies: MpEnemySnap[];
  projectiles: MpProjSnap[];
  slashes: MpSlashSnap[];
  runes: MpRuneSnap[];
  shockwaves: MpFxBurstSnap[];
}

export interface MpMatchPlayerResult {
  id: string;
  name: string;
  heroId: HeroId;
  kills: number;
  damageDealt: number;
  roundWins: number;
  essenceReward: number;
}

export interface MpMatchSummary {
  mode: MpMode;
  victory: boolean;
  winnerName?: string;
  waveReached: number;
  elapsed: number;
  results: MpMatchPlayerResult[];
}

export interface SolarisRoomListing {
  game: 'solaris' | 'imperium' | 'brawl' | 'buckshot';
  code: string;
  hostName: string;
  hostIp: string;
  port: number;
  playerCount: number;
  maxPlayers: number;
  inGame: boolean;
  label: string;
  isLocal: boolean;
  hasPassword?: boolean;
  spectatorCount?: number;
}

export interface MpClientHandlers {
  onOpen?: () => void;
  onClose?: () => void;
  onWelcome?: (playerId: string) => void;
  onRoomsList?: (rooms: SolarisRoomListing[], localHost: string) => void;
  onRoomState?: (room: MpRoomState) => void;
  onMatchStart?: (room: MpRoomState, opts?: { spectator?: boolean; reconnected?: boolean }) => void;
  onSpectatorJoined?: (room: MpRoomState) => void;
  onKicked?: (message: string) => void;
  onChat?: (msg: MpChatMessage) => void;
  onEmote?: (ev: MpEmoteEvent) => void;
  onClientInput?: (fromId: string, input: MpClientInput) => void;
  onHostState?: (state: MpWorldSnapshot) => void;
  onMatchEnd?: (summary: MpMatchSummary) => void;
  onHostLeft?: (newHostId: string) => void;
  onPlayerLeft?: (playerId: string) => void;
  onPing?: (rttMs: number) => void;
  onError?: (message: string) => void;
}

export class SolarisMpClient {
  private ws: WebSocket | null = null;
  private handlers: MpClientHandlers;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private intentionallyClosed = false;
  private retryAttempt = 0;
  private customHost = '';
  private pendingJoin: {
    code: string;
    name: string;
    heroId: string;
    password?: string;
    spectator?: boolean;
  } | null = null;
  playerId: string | null = null;
  private hostId = '';
  private expectedPeers = 0;
  private p2p: P2PRoomMesh;

  constructor(handlers: MpClientHandlers) {
    this.handlers = handlers;
    this.p2p = new P2PRoomMesh({
      sendSignal: (toId, signal) => this.send({ type: 'rtc_signal', toId, signal }),
      onData: (fromId, raw) => {
        try {
          const msg = JSON.parse(raw) as Record<string, unknown>;
          const t = String(msg.type ?? '');
          if (t === 'ping' && typeof msg.t === 'number') {
            this.p2p.sendToPeer(fromId, JSON.stringify({ type: 'pong', t: msg.t }));
          } else if (t === 'pong' && typeof msg.t === 'number') {
            this.handlers.onPing?.(Math.max(1, Math.round(performance.now() - msg.t)));
          } else if (t === 'host_state' && msg.state) {
            this.handlers.onHostState?.(msg.state as MpWorldSnapshot);
          } else if (t === 'client_input') {
            this.handlers.onClientInput?.(fromId, msg.input as MpClientInput);
          }
        } catch {
          // ignore
        }
      },
    });
  }

  getActiveHost(): string {
    if (this.customHost) return this.customHost;
    return typeof window !== 'undefined' ? window.location.host : 'localhost:5173';
  }

  setServerHost(hostInput: string): void {
    const normalized = normalizeMpHost(hostInput);
    if (normalized === this.customHost && this.isConnectedOrConnecting()) return;
    this.customHost = normalized;
    this.intentionallyClosed = false;
    this.retryAttempt = 0;
    this.cleanupSocket();
    this.openSocket();
  }

  joinRoomAtHost(
    host: string,
    code: string,
    name: string,
    heroId: string,
    password = '',
    spectator = false,
  ): void {
    const normalized = normalizeMpHost(host);
    const localHost = typeof window !== 'undefined' ? window.location.host : '';
    const isSame =
      (normalized && normalized === this.getActiveHost()) ||
      (!normalized && !this.customHost) ||
      (normalized === localHost && !this.customHost);

    const upper = code.trim().toUpperCase();
    this.pendingJoin = { code: upper, name, heroId, password, spectator };
    if (isSame && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.pendingJoin = null;
      this.send({
        type: spectator ? 'join_spectator' : 'join_room',
        code: upper,
        name,
        heroId,
        password,
      });
      return;
    }

    this.customHost = normalized === localHost ? '' : normalized;
    this.intentionallyClosed = false;
    this.retryAttempt = 0;
    this.cleanupSocket();
    this.openSocket();
  }

  leaveRoom(): void {
    this.pendingJoin = null;
    this.p2p.closeAll();
    this.hostId = '';
    this.expectedPeers = 0;
    this.send({ type: 'leave_room' });
    if (this.customHost) {
      window.setTimeout(() => {
        if (this.customHost) this.setServerHost('');
      }, 120);
    }
  }

  requestRoomsList(): void {
    this.send({ type: 'list_rooms' });
  }

  isConnectedOrConnecting(): boolean {
    return (
      this.ws !== null &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    );
  }

  reconnectNow(): void {
    this.intentionallyClosed = false;
    this.retryAttempt = 0;
    this.cleanupSocket();
    this.openSocket();
  }

  connect(): void {
    if (this.isConnectedOrConnecting()) return;
    this.intentionallyClosed = false;
    this.retryAttempt = 0;
    this.openSocket();
  }

  private openSocket(): void {
    this.cleanupSocket();
    if (typeof window === 'undefined') return;
    const host = this.getActiveHost();
    if (!host || (window.location.protocol === 'file:' && !this.customHost)) {
      this.handlers.onError?.(
        'Oyun doğrudan dosyadan açılmış — Çok Oyunculu için lütfen Sun-Games-Oyna.bat ile başlat!',
      );
      return;
    }

    const url = buildWsUrl(this.customHost, '/ws/solaris');

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect('WebSocket bağlantısı başlatılamadı — yeniden deneniyor...');
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.retryAttempt = 0;
      this.handlers.onOpen?.();
      this.startPingLoop();
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.stopPingLoop();
      this.ws = null;
      this.handlers.onClose?.();
      if (!this.intentionallyClosed) {
        this.scheduleReconnect(
          this.retryAttempt >= 2
            ? this.customHost
              ? `${this.customHost} sunucusuna ulaşılamıyor — tekrar deneniyor...`
              : 'Oda sunucusuna bağlanılamadı — yeniden deneniyor...'
            : undefined,
        );
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      if (this.retryAttempt >= 1 || this.customHost) {
        this.handlers.onError?.(
          this.customHost
            ? `${this.customHost} sunucusuna bağlanılamadı — IP adresini ve güvenlik duvarını kontrol et!`
            : 'Oda sunucusuna bağlanılamadı — yeniden deneniyor...',
        );
      }
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      switch (msg.type) {
        case 'pong': {
          const sentAt = Number(msg.t);
          if (Number.isFinite(sentAt)) {
            const rtt = Math.max(1, Math.round(performance.now() - sentAt));
            this.handlers.onPing?.(rtt);
          }
          break;
        }
        case 'welcome':
          this.playerId = String(msg.playerId);
          this.handlers.onWelcome?.(this.playerId);
          if (Array.isArray(msg.rooms)) {
            this.handlers.onRoomsList?.(
              msg.rooms as SolarisRoomListing[],
              String(msg.localHost ?? this.getActiveHost()),
            );
          }
          if (this.pendingJoin) {
            const pj = this.pendingJoin;
            this.pendingJoin = null;
            this.send({
              type: pj.spectator ? 'join_spectator' : 'join_room',
              code: pj.code,
              name: pj.name,
              heroId: pj.heroId,
              password: pj.password ?? '',
            });
          }
          break;
        case 'rooms_list':
          if (Array.isArray(msg.rooms)) {
            this.handlers.onRoomsList?.(
              msg.rooms as SolarisRoomListing[],
              String(msg.localHost ?? this.getActiveHost()),
            );
          }
          break;
        case 'redirect_host':
          if (typeof msg.host === 'string' && typeof msg.code === 'string') {
            const pj = this.pendingJoin;
            this.joinRoomAtHost(
              msg.host,
              msg.code,
              pj?.name ?? 'Oyuncu',
              pj?.heroId ?? 'paladin',
              pj?.password ?? '',
              Boolean(msg.spectator ?? pj?.spectator),
            );
          }
          break;
        case 'spectator_joined':
          this.pendingJoin = null;
          this.handlers.onSpectatorJoined?.(msg.room as MpRoomState);
          break;
        case 'room_state': {
          this.pendingJoin = null;
          const room = msg.room as MpRoomState;
          this.hostId = room.hostId;
          this.expectedPeers = Math.max(
            0,
            room.players.filter((p) => p.id !== this.playerId && p.connected).length,
          );
          this.handlers.onRoomState?.(room);
          break;
        }
        case 'match_start': {
          const room = msg.room as MpRoomState;
          this.hostId = room.hostId;
          const remotes = room.players.filter((p) => p.id !== this.playerId && p.connected);
          this.expectedPeers = remotes.length;
          this.handlers.onMatchStart?.(room, {
            spectator: Boolean(msg.spectator),
            reconnected: Boolean(msg.reconnected),
          });
          if (room.hostId === this.playerId) {
            for (const peer of remotes) void this.p2p.connectToPeer(peer.id);
          }
          break;
        }
        case 'rtc_signal':
          if (typeof msg.fromId === 'string' && msg.signal) {
            void this.p2p.handleSignal(msg.fromId, msg.signal as P2PSignalPayload);
          }
          break;
        case 'kicked':
        case 'room_closed':
          this.handlers.onKicked?.(String(msg.message ?? 'Odadan çıkarıldın.'));
          break;
        case 'chat':
          this.handlers.onChat?.({
            id: String(msg.id ?? Date.now()),
            fromId: String(msg.fromId ?? ''),
            fromName: String(msg.fromName ?? 'Oyuncu'),
            text: String(msg.text ?? ''),
            ts: Number(msg.ts ?? Date.now()),
          });
          break;
        case 'emote':
          this.handlers.onEmote?.({
            fromId: String(msg.fromId ?? ''),
            fromName: String(msg.fromName ?? 'Oyuncu'),
            emote: String(msg.emote ?? ''),
            ts: Number(msg.ts ?? Date.now()),
          });
          break;
        case 'client_input':
          this.handlers.onClientInput?.(String(msg.fromId), msg.input as MpClientInput);
          break;
        case 'host_state':
          this.handlers.onHostState?.(msg.state as MpWorldSnapshot);
          break;
        case 'match_end':
          this.handlers.onMatchEnd?.(msg.summary as MpMatchSummary);
          break;
        case 'host_left':
          this.handlers.onHostLeft?.(String(msg.newHostId));
          break;
        case 'player_left':
          this.handlers.onPlayerLeft?.(String(msg.playerId));
          break;
        case 'error': {
          const errText =
            typeof msg.message === 'string'
              ? msg.message
              : typeof (msg.error as { message?: string } | undefined)?.message === 'string'
                ? (msg.error as { message: string }).message
                : 'Hata oluştu.';
          this.handlers.onError?.(errText);
          break;
        }
      }
    };
  }

  private scheduleReconnect(errMsg?: string): void {
    if (this.intentionallyClosed) return;
    if (errMsg) this.handlers.onError?.(errMsg);
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
    }
    const delays = [800, 1500, 2500, 4000];
    const delay = delays[Math.min(this.retryAttempt, delays.length - 1)];
    this.retryAttempt++;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.intentionallyClosed && !this.isConnectedOrConnecting()) {
        this.openSocket();
      }
    }, delay);
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.send({ type: 'ping', t: performance.now() });
    this.pingTimer = window.setInterval(() => {
      const now = performance.now();
      if (this.hostId && this.hostId !== this.playerId && this.p2p.isPeerOpen(this.hostId)) {
        this.p2p.sendToPeer(this.hostId, JSON.stringify({ type: 'ping', t: now }));
      } else {
        this.send({ type: 'ping', t: now });
      }
    }, 2000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  send(payload: Record<string, unknown>, droppable = false): void {
    const t = payload.type;
    if (t === 'host_state' || t === 'client_input') {
      const raw = JSON.stringify(payload);
      if (t === 'host_state') {
        const sent = this.p2p.broadcast(raw, 24 * 1024);
        if (sent >= this.expectedPeers && this.expectedPeers > 0) return;
      } else if (this.hostId && this.hostId !== this.playerId && this.p2p.isPeerOpen(this.hostId)) {
        if (this.p2p.sendToPeer(this.hostId, raw, 24 * 1024)) return;
      }
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (droppable && this.ws.bufferedAmount > 16384) return;
      try {
        this.ws.send(raw);
      } catch {
        // ignore send failure on closing socket
      }
      return;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (droppable && this.ws.bufferedAmount > 16384) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // ignore send failure on closing socket
    }
  }

  private cleanupSocket(): void {
    this.stopPingLoop();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.onmessage = null;
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  disconnect(): void {
    this.intentionallyClosed = true;
    this.p2p.closeAll();
    this.cleanupSocket();
  }
}
