import { computeBackoffMs } from '../../engine/mpNet';
import { P2PRoomMesh, type P2PSignalPayload } from '../../engine/p2pMesh';
import { buildWsUrl, type MpChatMessage } from '../../engine/mpUtils';
import type {
  MonopolyAction,
  MonopolyRoomListing,
  MonopolyRoomState,
  MonopolyRules,
  MonopolyState,
  TokenId,
} from './types';

export interface MonopolyMpCallbacks {
  onOpen?: () => void;
  onClose?: () => void;
  onWelcome?: (playerId: string) => void;
  onRoomsList?: (rooms: MonopolyRoomListing[], localHost: string) => void;
  onRoomState?: (room: MonopolyRoomState | null) => void;
  onMatchStart?: (room: MonopolyRoomState, opts?: { spectator?: boolean; reconnect?: boolean }) => void;
  onChat?: (msg: MpChatMessage) => void;
  onClientAction?: (fromId: string, action: MonopolyAction) => void;
  onHostState?: (state: MonopolyState) => void;
  onHostMigrated?: (newHostId: string, newHostName: string, room: MonopolyRoomState) => void;
  onReconnecting?: (attempt: number) => void;
  onPing?: (ms: number) => void;
  onError?: (msg: string) => void;
}

export class MonopolyMpClient {
  private ws: WebSocket | null = null;
  private cb: MonopolyMpCallbacks = {};
  private closed = false;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private sessionToken: { roomCode: string; playerId: string; token: string } | null = null;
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
          } else if (t === 'host_state' && msg.state) {
            this.cb.onHostState?.(msg.state as MonopolyState);
          } else if (t === 'client_action') {
            this.cb.onClientAction?.(fromId, msg.action as MonopolyAction);
          }
        } catch {
          // ignore
        }
      },
    });
  }

  connect(cb: MonopolyMpCallbacks): void {
    this.cb = cb;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      this.send({ type: 'list_rooms' });
      return;
    }
    this.closed = false;
    this.openSocket();
  }

  private openSocket(): void {
    this.cleanupTimers();
    if (typeof window === 'undefined') return;
    const ws = new WebSocket(buildWsUrl('', '/ws/monopoly'));
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectAttempt = 0;
      this.cb.onOpen?.();
      this.pingTimer = window.setInterval(() => this.send({ type: 'ping', t: performance.now() }), 3000);
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.cleanupTimers();
      this.cb.onClose?.();
      if (!this.closed) {
        this.reconnectAttempt += 1;
        this.cb.onReconnecting?.(this.reconnectAttempt);
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), computeBackoffMs(this.reconnectAttempt - 1));
      }
    };

    ws.onerror = () => {};

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        const t = String(msg.type ?? '');
        if (t === 'pong' && typeof msg.t === 'number') {
          this.cb.onPing?.(Math.max(1, Math.round(performance.now() - msg.t)));
        } else if (t === 'welcome') {
          this.playerId = String(msg.playerId ?? '');
          this.cb.onWelcome?.(this.playerId);
          if (Array.isArray(msg.rooms)) {
            this.cb.onRoomsList?.(msg.rooms as MonopolyRoomListing[], String(msg.localHost ?? ''));
          }
          if (this.sessionToken) {
            this.send({
              type: 'resume_session',
              code: this.sessionToken.roomCode,
              playerId: this.sessionToken.playerId,
              token: this.sessionToken.token,
            });
          }
        } else if (t === 'session_token' && typeof msg.token === 'string') {
          this.sessionToken = {
            roomCode: String(msg.roomCode ?? ''),
            playerId: String(msg.playerId ?? this.playerId),
            token: msg.token,
          };
        } else if (t === 'rooms_list' && Array.isArray(msg.rooms)) {
          this.cb.onRoomsList?.(msg.rooms as MonopolyRoomListing[], String(msg.localHost ?? ''));
        } else if (t === 'room_state') {
          const room = (msg.room as MonopolyRoomState | null) ?? null;
          if (room) {
            this.hostId = room.hostId;
            this.expectedPeers = Math.max(0, room.players.filter((p) => p.id !== this.playerId && p.connected).length);
          } else {
            this.hostId = '';
            this.expectedPeers = 0;
            this.p2p.closeAll();
          }
          this.cb.onRoomState?.(room);
        } else if (t === 'match_start' && msg.room) {
          const room = msg.room as MonopolyRoomState;
          this.hostId = room.hostId;
          const remotes = room.players.filter((p) => p.id !== this.playerId && p.connected);
          this.expectedPeers = remotes.length;
          this.cb.onMatchStart?.(room, {
            spectator: Boolean(msg.spectator),
            reconnect: Boolean(msg.reconnect),
          });
          if (room.hostId === this.playerId) {
            for (const peer of remotes) void this.p2p.connectToPeer(peer.id);
          }
        } else if (t === 'rtc_signal' && typeof msg.fromId === 'string' && msg.signal) {
          void this.p2p.handleSignal(msg.fromId, msg.signal as P2PSignalPayload);
        } else if (t === 'host_migrated' && msg.room) {
          this.cb.onHostMigrated?.(String(msg.newHostId ?? ''), String(msg.newHostName ?? ''), msg.room as MonopolyRoomState);
        } else if (t === 'chat') {
          this.cb.onChat?.({
            id: String(msg.id ?? Date.now()),
            fromId: String(msg.fromId ?? ''),
            fromName: String(msg.fromName ?? 'Oyuncu'),
            text: String(msg.text ?? ''),
            ts: Number(msg.ts ?? Date.now()),
          });
        } else if (t === 'client_action' && typeof msg.fromId === 'string') {
          this.cb.onClientAction?.(msg.fromId, msg.action as MonopolyAction);
        } else if (t === 'host_state' && msg.state) {
          this.cb.onHostState?.(msg.state as MonopolyState);
        } else if (t === 'error') {
          this.cb.onError?.(String(msg.message ?? 'Hata oluştu.'));
        }
      } catch {
        // ignore
      }
    };
  }

  send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  refreshRooms(): void {
    this.send({ type: 'list_rooms' });
  }

  createRoom(profile: { name: string; token: TokenId; color: string }, rules: MonopolyRules, maxPlayers = 4, password = ''): void {
    this.send({ type: 'create_room', ...profile, rules, maxPlayers, password });
  }

  joinRoom(code: string, profile: { name: string; token: TokenId; color: string }, password = '', spectator = false): void {
    this.send({ type: spectator ? 'join_spectator' : 'join_room', code: code.trim().toUpperCase(), ...profile, password });
  }

  leaveRoom(): void {
    this.sessionToken = null;
    this.p2p.closeAll();
    this.hostId = '';
    this.expectedPeers = 0;
    this.send({ type: 'leave_room' });
    this.cb.onRoomState?.(null);
  }

  startMatch(): void {
    this.send({ type: 'start_match' });
  }

  returnLobby(): void {
    this.send({ type: 'return_lobby' });
  }

  sendChat(text: string): void {
    this.send({ type: 'chat', text });
  }

  sendAction(action: MonopolyAction): void {
    if (this.hostId && this.hostId !== this.playerId && this.p2p.isPeerOpen(this.hostId, true)) {
      if (this.p2p.send(this.hostId, JSON.stringify({ type: 'client_action', action }), { reliable: true })) return;
    }
    this.send({ type: 'client_action', action });
  }

  sendHostState(state: MonopolyState): void {
    const raw = JSON.stringify({ type: 'host_state', state });
    const sent = this.p2p.broadcast(raw, { reliable: true });
    if (sent >= this.expectedPeers && this.expectedPeers > 0) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(raw);
    }
  }

  retryNow(): void {
    if (this.closed) return;
    this.cleanupTimers();
    this.openSocket();
  }

  private cleanupTimers(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  disconnect(): void {
    this.closed = true;
    this.sessionToken = null;
    this.p2p.closeAll();
    this.cleanupTimers();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
