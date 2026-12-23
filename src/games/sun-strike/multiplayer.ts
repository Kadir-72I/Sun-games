import {
  buildWsUrl,
  normalizeMpHost,
  type MpChatMessage,
} from '../../engine/mpUtils';
import { computeBackoffMs } from '../../engine/mpNet';
import type {
  StrikeGameState,
  StrikePlayerInput,
  StrikeRoomListing,
  StrikeRoomSettings,
  StrikeRoomState,
  TeamId,
} from './types';

export interface StrikeMpCallbacks {
  onConnectChange?: (connected: boolean) => void;
  onWelcome?: (playerId: string, localHost: string) => void;
  onRoomsList?: (rooms: StrikeRoomListing[], localHost: string) => void;
  onRoomState?: (room: StrikeRoomState | null) => void;
  onMatchStart?: (room: StrikeRoomState, spectator: boolean) => void;
  onHostState?: (state: StrikeGameState) => void;
  onClientInput?: (fromId: string, input: StrikePlayerInput) => void;
  onChat?: (msg: MpChatMessage) => void;
  onPing?: (ms: number) => void;
  onError?: (msg: string) => void;
}

export class StrikeMpClient {
  private ws: WebSocket | null = null;
  private cb: StrikeMpCallbacks;
  private customHost = '';
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private attempt = 0;
  private closed = false;

  constructor(cb: StrikeMpCallbacks) {
    this.cb = cb;
  }

  connect(host = ''): void {
    this.closed = false;
    this.customHost = normalizeMpHost(host);
    this.openSocket();
  }

  setServerHost(host: string): void {
    const norm = normalizeMpHost(host);
    if (norm === this.customHost && this.ws?.readyState === WebSocket.OPEN) return;
    this.customHost = norm;
    this.cleanup();
    if (!this.closed) this.openSocket();
  }

  private openSocket(): void {
    if (this.closed) return;
    this.cleanup();
    try {
      const ws = new WebSocket(buildWsUrl(this.customHost, '/ws/strike'));
      this.ws = ws;

      ws.onopen = () => {
        this.attempt = 0;
        this.cb.onConnectChange?.(true);
        this.send({ type: 'ping', t: performance.now() });
        this.pingTimer = window.setInterval(() => {
          this.send({ type: 'ping', t: performance.now() });
        }, 2500);
      };

      ws.onclose = () => {
        this.cb.onConnectChange?.(false);
        this.cleanup();
        if (!this.closed) {
          const wait = computeBackoffMs(this.attempt++);
          this.reconnectTimer = window.setTimeout(() => this.openSocket(), wait);
        }
      };

      ws.onerror = () => {
        // handled via onclose
      };

      ws.onmessage = (ev) => {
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
          this.cb.onWelcome?.(String(msg.playerId ?? ''), String(msg.localHost ?? ''));
          if (Array.isArray(msg.rooms)) {
            this.cb.onRoomsList?.(msg.rooms as StrikeRoomListing[], String(msg.localHost ?? ''));
          }
        } else if (t === 'rooms_list') {
          this.cb.onRoomsList?.(
            Array.isArray(msg.rooms) ? (msg.rooms as StrikeRoomListing[]) : [],
            String(msg.localHost ?? ''),
          );
        } else if (t === 'room_state') {
          this.cb.onRoomState?.((msg.room as StrikeRoomState | null) ?? null);
        } else if (t === 'match_start' && msg.room) {
          this.cb.onMatchStart?.(msg.room as StrikeRoomState, Boolean(msg.spectator));
        } else if (t === 'host_state' && msg.state) {
          this.cb.onHostState?.(msg.state as StrikeGameState);
        } else if (t === 'client_input' && typeof msg.fromId === 'string' && msg.input) {
          this.cb.onClientInput?.(msg.fromId, msg.input as StrikePlayerInput);
        } else if (t === 'chat') {
          this.cb.onChat?.({
            id: String(msg.id ?? Date.now()),
            fromId: String(msg.fromId ?? ''),
            fromName: String(msg.fromName ?? 'Oyuncu'),
            text: String(msg.text ?? ''),
            ts: Number(msg.ts ?? Date.now()),
          });
        } else if (t === 'error') {
          this.cb.onError?.(String(msg.message ?? 'Bağlantı hatası.'));
        }
      };
    } catch {
      this.cb.onConnectChange?.(false);
    }
  }

  send(payload: unknown, droppable = false): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (droppable && this.ws.bufferedAmount > 48 * 1024) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // ignore
    }
  }

  requestRooms(): void {
    this.send({ type: 'list_rooms' });
  }

  createRoom(name: string, team: TeamId, settings: Partial<StrikeRoomSettings>, password = ''): void {
    this.send({ type: 'create_room', name, team, settings, password });
  }

  joinRoom(code: string, name: string, password = '', spectator = false): void {
    this.send({
      type: spectator ? 'join_spectator' : 'join_room',
      code: code.trim().toUpperCase(),
      name,
      password,
    });
  }

  updateMember(patch: { name?: string; team?: TeamId; ready?: boolean }): void {
    this.send({ type: 'update_member', ...patch });
  }

  updateSettings(settings: Partial<StrikeRoomSettings>): void {
    this.send({ type: 'update_settings', settings });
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

  sendHostState(state: StrikeGameState): void {
    this.send({ type: 'host_state', state }, true);
  }

  sendClientInput(input: StrikePlayerInput, droppable = true): void {
    this.send({ type: 'client_input', input }, droppable);
  }

  leaveRoom(): void {
    this.send({ type: 'leave_room' });
    this.cb.onRoomState?.(null);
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
    this.cleanup();
  }
}
