import { P2PRoomMesh, type P2PSignalPayload } from '../../engine/p2pMesh';
import {
  buildWsUrl,
  normalizeMpHost,
  type MpChatMessage,
  type MpEmoteEvent,
} from '../../engine/mpUtils';
import type {
  BuckshotPlayerAction,
  BuckshotRoomListing,
  BuckshotRoomState,
  PublicBuckshotView,
  SeatIndex,
} from './types';

export interface BuckshotMpCallbacks {
  onOpen?: () => void;
  onClose?: () => void;
  onWelcome?: (playerId: string) => void;
  onRoomsList?: (rooms: BuckshotRoomListing[], localHost: string) => void;
  onRoomState?: (room: BuckshotRoomState | null) => void;
  onMatchStart?: (room: BuckshotRoomState, opts?: { spectator?: boolean; rematch?: boolean }) => void;
  onSpectatorJoined?: (room: BuckshotRoomState) => void;
  onKicked?: (msg: string) => void;
  onChat?: (msg: MpChatMessage) => void;
  onEmote?: (ev: MpEmoteEvent) => void;
  onClientAction?: (fromId: string, action: BuckshotPlayerAction) => void;
  onCrateReady?: (fromId: string) => void;
  onRequestSync?: (targetPlayerId: string, seat?: SeatIndex) => void;
  onHostView?: (view: PublicBuckshotView) => void;
  onOpponentLeft?: (msg: string) => void;
  onPing?: (ms: number) => void;
  onError?: (msg: string) => void;
}

export class BuckshotMpClient {
  private ws: WebSocket | null = null;
  private cb: BuckshotMpCallbacks = {};
  private customHost = '';
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private closed = false;
  private pendingJoin: {
    code: string;
    name: string;
    password?: string;
    spectator?: boolean;
  } | null = null;
  private lastRoomJoin: {
    code: string;
    name: string;
    password?: string;
    spectator?: boolean;
  } | null = null;
  private lastJoinName = 'OYUNCU';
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
          } else if (t === 'host_view' && msg.view) {
            this.cb.onHostView?.(msg.view as PublicBuckshotView);
          } else if (t === 'client_action' && msg.action) {
            this.cb.onClientAction?.(fromId, msg.action as BuckshotPlayerAction);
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

  connect(cb: BuckshotMpCallbacks): void {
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
    password = '',
    spectator = false,
  ): void {
    const norm = normalizeMpHost(host);
    const localHost = typeof window !== 'undefined' ? window.location.host : '';
    const same =
      (norm && norm === this.getActiveHost()) ||
      (!norm && !this.customHost) ||
      (norm === localHost && !this.customHost);
    const upperCode = code.trim().toUpperCase();
    this.lastJoinName = name;
    this.lastRoomJoin = { code: upperCode, name, password, spectator };
    this.pendingJoin = { code: upperCode, name, password, spectator };
    if (same && this.ws?.readyState === WebSocket.OPEN) {
      this.pendingJoin = null;
      this.send({
        type: spectator ? 'join_spectator' : 'join_room',
        code: upperCode,
        name,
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
    const ws = new WebSocket(buildWsUrl(this.customHost, '/ws/buckshot'));
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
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
        if (this.lastRoomJoin) {
          this.pendingJoin = { ...this.lastRoomJoin };
        }
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), 1800);
      }
    };

    ws.onerror = () => {
      // Handled by onclose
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
            msg.rooms as BuckshotRoomListing[],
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
            password: pj.password ?? '',
          });
        }
      } else if (t === 'rooms_list' && Array.isArray(msg.rooms)) {
        this.cb.onRoomsList?.(
          msg.rooms as BuckshotRoomListing[],
          String(msg.localHost ?? this.getActiveHost()),
        );
      } else if (t === 'redirect_host' && typeof msg.host === 'string' && typeof msg.code === 'string') {
        const pj = this.pendingJoin;
        this.joinRoomAtHost(
          msg.host,
          msg.code,
          pj?.name ?? this.lastJoinName,
          pj?.password ?? '',
          Boolean(msg.spectator ?? pj?.spectator),
        );
      } else if (t === 'spectator_joined' && msg.room) {
        this.pendingJoin = null;
        const room = msg.room as BuckshotRoomState;
        this.lastRoomJoin = {
          code: room.code,
          name: this.lastRoomJoin?.name ?? this.lastJoinName,
          password: this.lastRoomJoin?.password ?? '',
          spectator: true,
        };
        this.cb.onSpectatorJoined?.(room);
      } else if (t === 'room_state' && msg.room) {
        this.pendingJoin = null;
        const room = msg.room as BuckshotRoomState;
        this.hostId = room.hostId;
        const me = room.players.find((p) => p.id === this.playerId);
        if (me) {
          this.lastRoomJoin = {
            code: room.code,
            name: me.name,
            password: this.lastRoomJoin?.password ?? '',
            spectator: false,
          };
        }
        this.expectedPeers = Math.max(0, room.players.filter((p) => p.id !== this.playerId && p.connected).length);
        this.cb.onRoomState?.(room);
      } else if (t === 'match_start' && msg.room) {
        const room = msg.room as BuckshotRoomState;
        this.hostId = room.hostId;
        const remotes = room.players.filter((p) => p.id !== this.playerId && p.connected);
        this.expectedPeers = remotes.length;
        this.cb.onMatchStart?.(room, {
          spectator: Boolean(msg.spectator),
          rematch: Boolean(msg.rematch),
        });
        if (room.hostId === this.playerId) {
          for (const peer of remotes) void this.p2p.connectToPeer(peer.id);
        }
      } else if (t === 'rtc_signal' && typeof msg.fromId === 'string' && msg.signal) {
        void this.p2p.handleSignal(msg.fromId, msg.signal as P2PSignalPayload);
      } else if (t === 'kicked' || t === 'room_closed') {
        this.lastRoomJoin = null;
        this.pendingJoin = null;
        this.cb.onKicked?.(String(msg.message ?? 'Masadan çıkarıldın.'));
      } else if (t === 'chat') {
        this.cb.onChat?.({
          id: String(msg.id ?? Date.now()),
          fromId: String(msg.fromId ?? ''),
          fromName: String(msg.fromName ?? 'OYUNCU'),
          text: String(msg.text ?? ''),
          ts: Number(msg.ts ?? Date.now()),
        });
      } else if (t === 'emote') {
        this.cb.onEmote?.({
          fromId: String(msg.fromId ?? ''),
          fromName: String(msg.fromName ?? 'OYUNCU'),
          emote: String(msg.emote ?? ''),
          ts: Number(msg.ts ?? Date.now()),
        });
      } else if (t === 'client_action' && typeof msg.fromId === 'string') {
        this.cb.onClientAction?.(msg.fromId, msg.action as BuckshotPlayerAction);
      } else if (t === 'crate_ready' && typeof msg.fromId === 'string') {
        this.cb.onCrateReady?.(msg.fromId);
      } else if (t === 'request_sync' && typeof msg.targetPlayerId === 'string') {
        const seat = typeof msg.seat === 'number' ? (msg.seat as SeatIndex) : undefined;
        this.cb.onRequestSync?.(msg.targetPlayerId, seat);
      } else if (t === 'host_view' && msg.view) {
        this.cb.onHostView?.(msg.view as PublicBuckshotView);
      } else if (t === 'opponent_left') {
        this.cb.onOpponentLeft?.(String(msg.message ?? 'Rakip masadan ayrıldı.'));
      } else if (t === 'error') {
        const errText =
          typeof msg.message === 'string'
            ? msg.message
            : typeof (msg.error as { message?: string } | undefined)?.message === 'string'
              ? (msg.error as { message: string }).message
              : 'Bağlantı hatası.';
        this.cb.onError?.(errText);
      }
    };
  }

  send(payload: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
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
    roundsMode: 'bo3' | 'single',
    opts?: { maxPlayers?: 2 | 3 | 4; turnTimerSec?: number; password?: string },
  ): void {
    this.send({
      type: 'create_room',
      name,
      roundsMode,
      maxPlayers: opts?.maxPlayers ?? 2,
      turnTimerSec: opts?.turnTimerSec ?? 25,
      password: opts?.password ?? '',
    });
  }

  joinRoom(code: string, name: string, password = '', spectator = false): void {
    const upper = code.trim().toUpperCase();
    this.lastJoinName = name;
    this.lastRoomJoin = { code: upper, name, password, spectator };
    this.pendingJoin = { code: upper, name, password, spectator };
    this.send({
      type: spectator ? 'join_spectator' : 'join_room',
      code: upper,
      name,
      password,
    });
  }

  updateMember(patch: { name?: string; ready?: boolean }): void {
    this.send({ type: 'update_member', ...patch });
  }

  updateSettings(patch: {
    roundsMode?: 'bo3' | 'single';
    maxPlayers?: 2 | 3 | 4;
    turnTimerSec?: number;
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

  notifyMatchEnd(winnerSeat: SeatIndex): void {
    this.send({ type: 'match_end', winnerSeat });
  }

  startMatch(): void {
    this.send({ type: 'start_match' });
  }

  returnLobby(): void {
    this.send({ type: 'return_lobby' });
  }

  sendClientAction(action: BuckshotPlayerAction): void {
    if (this.hostId && this.hostId !== this.playerId && this.p2p.isPeerOpen(this.hostId, true)) {
      if (this.p2p.send(this.hostId, JSON.stringify({ type: 'client_action', action }), { reliable: true })) return;
    }
    this.send({ type: 'client_action', action });
  }

  sendCrateReady(): void {
    this.send({ type: 'crate_ready' });
  }

  sendHostView(view: PublicBuckshotView, targetPlayerId?: string): void {
    const raw = JSON.stringify({ type: 'host_view', view });
    if (targetPlayerId && targetPlayerId !== '__SPECTATORS__') {
      if (this.p2p.send(targetPlayerId, raw, { reliable: true })) return;
      this.send({ type: 'host_view', view, targetPlayerId });
      return;
    }
    if (!targetPlayerId) {
      const sent = this.p2p.broadcast(raw, { reliable: true });
      if (sent >= this.expectedPeers && this.expectedPeers > 0) return;
    }
    this.send({ type: 'host_view', view, targetPlayerId });
  }

  leaveRoom(): void {
    this.pendingJoin = null;
    this.lastRoomJoin = null;
    this.p2p.closeAll();
    this.hostId = '';
    this.expectedPeers = 0;
    this.send({ type: 'leave_room' });
    this.cb.onRoomState?.(null);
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

  disconnect(): void {
    this.closed = true;
    this.pendingJoin = null;
    this.lastRoomJoin = null;
    this.p2p.closeAll();
    this.cleanup();
  }
}
