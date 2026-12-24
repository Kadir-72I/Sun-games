import { computeBackoffMs } from '../../engine/mpNet';
import { P2PRoomMesh, type P2PSignalPayload } from '../../engine/p2pMesh';
import {
  buildWsUrl,
  normalizeMpHost,
  type MpChatMessage,
  type MpEmoteEvent,
} from '../../engine/mpUtils';
import type {
  BrawlDifficulty,
  BrawlerId,
  BrawlMode,
  BrawlPlayerInput,
  BrawlRoomListing,
  BrawlRoomState,
} from './types';
import type { SunBrawlSimulation } from './simulation';

export interface BrawlMpCallbacks {
  onOpen?: () => void;
  onClose?: () => void;
  onWelcome?: (playerId: string) => void;
  onRoomsList?: (rooms: BrawlRoomListing[], localHost: string) => void;
  onRoomState?: (room: BrawlRoomState) => void;
  onMatchStart?: (room: BrawlRoomState, opts?: { spectator?: boolean; reconnected?: boolean }) => void;
  onSpectatorJoined?: (room: BrawlRoomState) => void;
  onKicked?: (msg: string) => void;
  onHostLeft?: (newHostId: string) => void;
  onChat?: (msg: MpChatMessage) => void;
  onEmote?: (ev: MpEmoteEvent) => void;
  onClientInput?: (fromId: string, input: BrawlPlayerInput) => void;
  onHostState?: (snap: ReturnType<SunBrawlSimulation['serializeSnapshot']>) => void;
  onPing?: (ms: number) => void;
  onError?: (msg: string) => void;
  onReconnecting?: (attempt: number) => void;
  onHostMigrated?: (newHostId: string, newHostName: string, room: BrawlRoomState) => void;
  onBotTakeover?: (playerId: string, playerName: string, active: boolean) => void;
}

export class BrawlMpClient {
  private ws: WebSocket | null = null;
  private cb: BrawlMpCallbacks = {};
  private customHost = '';
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private closed = false;
  private reconnectAttempt = 0;
  private sessionToken: { roomCode: string; playerId: string; token: string } | null = null;
  private pendingJoin: {
    code: string;
    name: string;
    brawlerId: BrawlerId;
    password?: string;
    spectator?: boolean;
  } | null = null;
  public playerId = '';
  private hostId = '';
  private expectedPeers = 0;
  private p2p: P2PRoomMesh;

  constructor() {
    this.p2p = new P2PRoomMesh({
      sendSignal: (toId, signal) => this.send({ type: 'rtc_signal', toId, signal }),
      onData: (fromId, raw) => {
        try {
          const msg = JSON.parse(raw) as Record<string, unknown>;
          const t = String(msg.type ?? '');
          if (t === 'ping' && typeof msg.t === 'number') {
            this.p2p.sendToPeer(fromId, JSON.stringify({ type: 'pong', t: msg.t }));
          } else if (t === 'pong' && typeof msg.t === 'number') {
            this.cb.onPing?.(Math.max(1, Math.round(performance.now() - msg.t)));
          } else if (t === 'host_state' && msg.snap) {
            this.cb.onHostState?.(msg.snap as ReturnType<SunBrawlSimulation['serializeSnapshot']>);
          } else if (t === 'client_input') {
            this.cb.onClientInput?.(fromId, msg.input as BrawlPlayerInput);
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

  connect(cb: BrawlMpCallbacks): void {
    this.cb = cb;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      this.requestRoomsList();
      return;
    }
    this.closed = false;
    this.openSocket();
  }

  setServerHost(hostInput: string): void {
    const norm = normalizeMpHost(hostInput);
    if (norm === this.customHost && this.ws?.readyState === WebSocket.OPEN) return;
    this.customHost = norm;
    this.closed = false;
    this.cleanup();
    this.openSocket();
  }

  joinRoomAtHost(
    host: string,
    code: string,
    name: string,
    brawlerId: BrawlerId,
    password = '',
    spectator = false,
  ): void {
    const norm = normalizeMpHost(host);
    const localHost = typeof window !== 'undefined' ? window.location.host : '';
    const same =
      (norm && norm === this.getActiveHost()) ||
      (!norm && !this.customHost) ||
      (norm === localHost && !this.customHost);
    const upper = code.trim().toUpperCase();
    this.pendingJoin = { code: upper, name, brawlerId, password, spectator };
    if (same && this.ws?.readyState === WebSocket.OPEN) {
      this.pendingJoin = null;
      this.send({
        type: spectator ? 'join_spectator' : 'join_room',
        code: upper,
        name,
        brawlerId,
        password,
      });
      return;
    }
    this.customHost = norm === localHost ? '' : norm;
    this.closed = false;
    this.cleanup();
    this.openSocket();
  }

  private openSocket(): void {
    this.cleanup();
    if (typeof window === 'undefined') return;
    const url = buildWsUrl(this.customHost, '/ws/brawl');
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectAttempt = 0;
      this.cb.onOpen?.();
      this.pingTimer = window.setInterval(() => {
        const now = performance.now();
        if (this.hostId && this.hostId !== this.playerId && this.p2p.isPeerOpen(this.hostId)) {
          this.p2p.sendToPeer(this.hostId, JSON.stringify({ type: 'ping', t: now }));
        } else {
          this.send({ type: 'ping', t: now });
        }
      }, 2500);
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.cleanup();
      this.cb.onClose?.();
      if (!this.closed) {
        this.reconnectAttempt += 1;
        this.cb.onReconnecting?.(this.reconnectAttempt);
        const waitMs = computeBackoffMs(this.reconnectAttempt - 1);
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), waitMs);
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      if (this.customHost) {
        this.cb.onError?.(`${this.customHost} sunucusuna bağlanılamadı — IP veya URL adresini kontrol et.`);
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
      const t = String(msg.type ?? '');
      if (t === 'pong' && typeof msg.t === 'number') {
        this.cb.onPing?.(Math.max(1, Math.round(performance.now() - msg.t)));
      } else if (t === 'welcome') {
        this.playerId = String(msg.playerId ?? '');
        this.cb.onWelcome?.(this.playerId);
        if (Array.isArray(msg.rooms)) {
          this.cb.onRoomsList?.(
            msg.rooms as BrawlRoomListing[],
            String(msg.localHost ?? this.getActiveHost()),
          );
        }
        if (this.sessionToken && !this.pendingJoin) {
          this.send({
            type: 'resume_session',
            code: this.sessionToken.roomCode,
            playerId: this.sessionToken.playerId,
            token: this.sessionToken.token,
          });
        } else if (this.pendingJoin) {
          const pj = this.pendingJoin;
          this.pendingJoin = null;
          this.send({
            type: pj.spectator ? 'join_spectator' : 'join_room',
            code: pj.code,
            name: pj.name,
            brawlerId: pj.brawlerId,
            password: pj.password ?? '',
          });
        }
      } else if (t === 'session_token' && typeof msg.token === 'string') {
        this.sessionToken = {
          roomCode: String(msg.roomCode ?? ''),
          playerId: String(msg.playerId ?? this.playerId),
          token: msg.token,
        };
      } else if (t === 'host_migrated' && msg.room) {
        this.cb.onHostMigrated?.(
          String(msg.newHostId ?? ''),
          String(msg.newHostName ?? 'Savaşçı'),
          msg.room as BrawlRoomState,
        );
      } else if (t === 'player_bot_takeover' && typeof msg.playerId === 'string') {
        this.cb.onBotTakeover?.(
          msg.playerId,
          String(msg.playerName ?? 'Savaşçı'),
          Boolean(msg.active),
        );
      } else if (t === 'rooms_list' && Array.isArray(msg.rooms)) {
        this.cb.onRoomsList?.(
          msg.rooms as BrawlRoomListing[],
          String(msg.localHost ?? this.getActiveHost()),
        );
      } else if (t === 'redirect_host' && typeof msg.host === 'string' && typeof msg.code === 'string') {
        const pj = this.pendingJoin;
        this.joinRoomAtHost(
          msg.host,
          msg.code,
          pj?.name ?? 'Savaşçı',
          pj?.brawlerId ?? 'roxy',
          pj?.password ?? '',
          Boolean(msg.spectator ?? pj?.spectator),
        );
      } else if (t === 'spectator_joined' && msg.room) {
        this.pendingJoin = null;
        this.cb.onSpectatorJoined?.(msg.room as BrawlRoomState);
      } else if (t === 'room_state' && msg.room) {
        this.pendingJoin = null;
        const room = msg.room as BrawlRoomState;
        this.hostId = room.hostId;
        this.expectedPeers = Math.max(0, room.players.filter((p) => p.id !== this.playerId && p.connected).length);
        this.cb.onRoomState?.(room);
      } else if (t === 'match_start' && msg.room) {
        const room = msg.room as BrawlRoomState;
        this.hostId = room.hostId;
        const remotes = room.players.filter((p) => p.id !== this.playerId && p.connected);
        this.expectedPeers = remotes.length;
        this.cb.onMatchStart?.(room, {
          spectator: Boolean(msg.spectator),
          reconnected: Boolean(msg.reconnected),
        });
        if (room.hostId === this.playerId) {
          for (const peer of remotes) void this.p2p.connectToPeer(peer.id);
        }
      } else if (t === 'rtc_signal' && typeof msg.fromId === 'string' && msg.signal) {
        void this.p2p.handleSignal(msg.fromId, msg.signal as P2PSignalPayload);
      } else if (t === 'kicked' || t === 'room_closed') {
        this.cb.onKicked?.(String(msg.message ?? 'Odadan çıkarıldın.'));
      } else if (t === 'host_left') {
        this.cb.onHostLeft?.(String(msg.newHostId ?? ''));
      } else if (t === 'chat') {
        this.cb.onChat?.({
          id: String(msg.id ?? Date.now()),
          fromId: String(msg.fromId ?? ''),
          fromName: String(msg.fromName ?? 'Savaşçı'),
          text: String(msg.text ?? ''),
          ts: Number(msg.ts ?? Date.now()),
        });
      } else if (t === 'emote') {
        this.cb.onEmote?.({
          fromId: String(msg.fromId ?? ''),
          fromName: String(msg.fromName ?? 'Savaşçı'),
          emote: String(msg.emote ?? ''),
          ts: Number(msg.ts ?? Date.now()),
        });
      } else if (t === 'client_input' && typeof msg.fromId === 'string') {
        this.cb.onClientInput?.(msg.fromId, msg.input as BrawlPlayerInput);
      } else if (t === 'host_state' && msg.snap) {
        this.cb.onHostState?.(msg.snap as ReturnType<SunBrawlSimulation['serializeSnapshot']>);
      } else if (t === 'error') {
        const errText =
          typeof msg.message === 'string'
            ? msg.message
            : typeof (msg.error as { message?: string } | undefined)?.message === 'string'
              ? (msg.error as { message: string }).message
              : 'Bağlantı hatası oluştu.';
        this.cb.onError?.(errText);
      }
    };
  }

  send(payload: unknown, droppable = false): void {
    const rec = payload as { type?: string } | null;
    if (rec && (rec.type === 'host_state' || rec.type === 'client_input')) {
      const raw = JSON.stringify(payload);
      if (rec.type === 'host_state') {
        const sent = this.p2p.broadcast(raw, 24 * 1024);
        if (sent >= this.expectedPeers && this.expectedPeers > 0) return;
      } else if (this.hostId && this.hostId !== this.playerId && this.p2p.isPeerOpen(this.hostId)) {
        if (this.p2p.sendToPeer(this.hostId, raw, 24 * 1024)) return;
      }
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (droppable && this.ws.bufferedAmount > 32 * 1024) return;
      try {
        this.ws.send(raw);
      } catch {
        // ignore
      }
      return;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (droppable && this.ws.bufferedAmount > 32 * 1024) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // ignore
    }
  }

  requestRoomsList(): void {
    this.send({ type: 'list_rooms' });
  }

  createRoom(
    name: string,
    brawlerId: BrawlerId,
    mode: BrawlMode,
    opts?: { botDifficulty?: BrawlDifficulty; password?: string },
  ): void {
    this.send({
      type: 'create_room',
      name,
      brawlerId,
      mode,
      botDifficulty: opts?.botDifficulty ?? 'normal',
      password: opts?.password ?? '',
    });
  }

  updateMember(patch: { brawlerId?: BrawlerId; team?: 'blue' | 'red'; ready?: boolean }): void {
    this.send({ type: 'update_member', ...patch });
  }

  updateSettings(patch: {
    mode?: BrawlMode;
    botDifficulty?: BrawlDifficulty;
    password?: string;
  }): void {
    this.send({ type: 'update_settings', ...patch });
  }

  kickPlayer(targetId: string): void {
    this.send({ type: 'kick_player', targetId });
  }

  sendChat(text: string): void {
    this.send({ type: 'chat', text });
  }

  sendEmote(emote: string): void {
    this.send({ type: 'emote', emote });
  }

  voteRematch(): void {
    this.send({ type: 'rematch_vote' });
  }

  startMatch(): void {
    this.send({ type: 'start_match' });
  }

  leaveRoom(): void {
    this.pendingJoin = null;
    this.sessionToken = null;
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

  private cleanup(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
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

  retryNow(): void {
    if (this.closed) return;
    this.cleanup();
    this.openSocket();
  }

  disconnect(): void {
    this.closed = true;
    this.pendingJoin = null;
    this.sessionToken = null;
    this.p2p.closeAll();
    this.cleanup();
  }
}
