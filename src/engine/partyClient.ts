import { computeBackoffMs } from './mpNet';
import { buildWsUrl } from './mpUtils';

export interface PartyMemberView {
  id: string;
  profileId: string;
  name: string;
  avatarId: string;
  ready: boolean;
  currentGame: string | null;
  connected: boolean;
}

export interface PartyChatMessage {
  id: string;
  fromId: string;
  fromName: string;
  text: string;
  ts: number;
}

export interface PartyStateView {
  code: string;
  leaderId: string;
  activeGameId: string | null;
  members: PartyMemberView[];
  chat: PartyChatMessage[];
}

export interface PartyClientCallbacks {
  onWelcome?: (memberId: string, localHost: string) => void;
  onPartyState?: (party: PartyStateView | null) => void;
  onChat?: (msg: PartyChatMessage) => void;
  onLaunch?: (ev: { launchId: string; gameId: string; leaderId: string; hostAddress: string }) => void;
  onRoomReady?: (ev: { launchId: string; gameId: string; code: string; password: string; hostAddress: string }) => void;
  onKicked?: (message: string) => void;
  onError?: (message: string) => void;
  onConnectionChange?: (connected: boolean) => void;
}

export class PartyClient {
  private ws: WebSocket | null = null;
  private cb: PartyClientCallbacks = {};
  private closed = false;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  public memberId = '';

  connect(cb: PartyClientCallbacks): void {
    this.cb = cb;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.closed = false;
    this.openSocket();
  }

  private openSocket(): void {
    this.cleanupTimers();
    if (typeof window === 'undefined') return;
    const ws = new WebSocket(buildWsUrl('', '/ws/party'));
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectAttempt = 0;
      this.cb.onConnectionChange?.(true);
      this.pingTimer = window.setInterval(() => this.send({ type: 'ping', t: performance.now() }), 12_000);
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.cleanupTimers();
      this.cb.onConnectionChange?.(false);
      if (!this.closed) {
        const waitMs = computeBackoffMs(this.reconnectAttempt++);
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), waitMs);
      }
    };

    ws.onerror = () => {
      // handled by onclose
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        switch (msg.type) {
          case 'party_welcome':
            this.memberId = String(msg.memberId || '');
            this.cb.onWelcome?.(this.memberId, String(msg.localHost || ''));
            break;
          case 'party_state':
            this.cb.onPartyState?.((msg.party as PartyStateView | null) ?? null);
            break;
          case 'party_chat':
            if (msg.message) this.cb.onChat?.(msg.message as PartyChatMessage);
            break;
          case 'party_launch':
            this.cb.onLaunch?.({
              launchId: String(msg.launchId || ''),
              gameId: String(msg.gameId || ''),
              leaderId: String(msg.leaderId || ''),
              hostAddress: String(msg.hostAddress || ''),
            });
            break;
          case 'party_room_ready':
            this.cb.onRoomReady?.({
              launchId: String(msg.launchId || ''),
              gameId: String(msg.gameId || ''),
              code: String(msg.code || ''),
              password: String(msg.password || ''),
              hostAddress: String(msg.hostAddress || ''),
            });
            break;
          case 'party_kicked':
            this.cb.onKicked?.(String(msg.message || 'Partiden çıkarıldın.'));
            break;
          case 'error':
            this.cb.onError?.(String(msg.message || 'Parti hatası.'));
            break;
          default:
            break;
        }
      } catch {
        // ignore malformed packet
      }
    };
  }

  private send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  createParty(profile: { profileId: string; name: string; avatarId: string }): void {
    this.send({ type: 'party_create', ...profile });
  }

  joinParty(code: string, profile: { profileId: string; name: string; avatarId: string }): void {
    this.send({ type: 'party_join', code: code.trim().toUpperCase(), ...profile });
  }

  leaveParty(): void {
    this.send({ type: 'party_leave' });
  }

  setReady(ready: boolean, currentGame?: string | null): void {
    this.send({ type: 'party_ready', ready, currentGame });
  }

  sendChat(text: string): void {
    this.send({ type: 'party_chat', text });
  }

  kickMember(targetId: string): void {
    this.send({ type: 'party_kick', targetId });
  }

  launchGame(gameId: string): void {
    this.send({ type: 'party_launch', gameId });
  }

  notifyRoomReady(params: { launchId?: string; gameId: string; code: string; password?: string; hostAddress?: string }): void {
    this.send({ type: 'party_room_ready', ...params });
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
