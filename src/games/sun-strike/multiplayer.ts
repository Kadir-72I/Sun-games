import {
  buildWsUrl,
  normalizeMpHost,
  type MpChatMessage,
} from '../../engine/mpUtils';
import { computeBackoffMs } from '../../engine/mpNet';
import { P2PRoomMesh, type P2PSignalPayload } from '../../engine/p2pMesh';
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
  onP2PChange?: (active: boolean, peers: number) => void;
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
  private pingPendingAt = 0;
  private lastSentEventId = 0;
  private myId = '';
  private hostId = '';
  private expectedRemotePeers = 0;
  private p2p: P2PRoomMesh;

  constructor(cb: StrikeMpCallbacks) {
    this.cb = cb;
    this.p2p = new P2PRoomMesh({
      sendSignal: (toId, signal) => {
        this.send({ type: 'rtc_signal', toId, signal });
      },
      onData: (fromId, raw) => {
        this.handleIncomingP2P(fromId, raw);
      },
      onStatusChange: (count) => {
        this.cb.onP2PChange?.(count > 0, count);
      },
    });
  }

  private handleIncomingP2P(fromId: string, raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    const t = String(msg.type ?? '');
    if (t === 'ping' && typeof msg.t === 'number') {
      this.p2p.sendToPeer(fromId, JSON.stringify({ type: 'pong', t: msg.t }));
    } else if (t === 'pong' && typeof msg.t === 'number') {
      this.pingPendingAt = 0;
      this.cb.onPing?.(Math.max(1, Math.round(performance.now() - msg.t)));
    } else if (t === 'host_state' && msg.state) {
      this.cb.onHostState?.(msg.state as StrikeGameState);
    } else if (t === 'client_input' && msg.input) {
      this.cb.onClientInput?.(fromId, msg.input as StrikePlayerInput);
    }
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
        this.pingPendingAt = 0;
        this.cb.onConnectChange?.(true);
        this.sendPing();
        this.pingTimer = window.setInterval(() => {
          this.sendPing();
        }, 3000);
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
          this.pingPendingAt = 0;
          this.cb.onPing?.(Math.max(1, Math.round(performance.now() - msg.t)));
        } else if (t === 'welcome') {
          this.myId = String(msg.playerId ?? '');
          this.cb.onWelcome?.(this.myId, String(msg.localHost ?? ''));
          if (Array.isArray(msg.rooms)) {
            this.cb.onRoomsList?.(msg.rooms as StrikeRoomListing[], String(msg.localHost ?? ''));
          }
        } else if (t === 'rooms_list') {
          this.cb.onRoomsList?.(
            Array.isArray(msg.rooms) ? (msg.rooms as StrikeRoomListing[]) : [],
            String(msg.localHost ?? ''),
          );
        } else if (t === 'room_state') {
          const room = (msg.room as StrikeRoomState | null) ?? null;
          if (room) {
            this.hostId = room.hostId;
            this.expectedRemotePeers = Math.max(0, room.players.filter((p) => p.id !== this.myId && p.connected).length);
          } else {
            this.hostId = '';
            this.expectedRemotePeers = 0;
            this.p2p.closeAll();
          }
          this.cb.onRoomState?.(room);
        } else if (t === 'match_start' && msg.room) {
          const room = msg.room as StrikeRoomState;
          this.hostId = room.hostId;
          const remotes = room.players.filter((p) => p.id !== this.myId && p.connected);
          this.expectedRemotePeers = remotes.length;
          this.cb.onMatchStart?.(room, Boolean(msg.spectator));
          // Essential Mod style: host automatically initiates direct WebRTC P2P connections!
          if (room.hostId === this.myId) {
            for (const peer of remotes) {
              void this.p2p.connectToPeer(peer.id);
            }
          }
        } else if (t === 'rtc_signal' && typeof msg.fromId === 'string' && msg.signal) {
          void this.p2p.handleSignal(msg.fromId, msg.signal as P2PSignalPayload);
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

  private sendPing(): void {
    const now = performance.now();
    // Never stack pings when a previous ping is still in flight
    if (this.pingPendingAt > 0 && now - this.pingPendingAt < 8000) return;
    this.pingPendingAt = now;
    // Measure TRUE direct P2P latency to host when DataChannel is open!
    if (this.hostId && this.hostId !== this.myId && this.p2p.isPeerOpen(this.hostId)) {
      this.p2p.sendToPeer(this.hostId, JSON.stringify({ type: 'ping', t: now }));
      return;
    }
    this.send({ type: 'ping', t: now });
  }

  getBufferedAmount(): number {
    return this.ws?.bufferedAmount ?? 0;
  }

  resetMatchSync(): void {
    this.lastSentEventId = 0;
  }

  send(payload: unknown, droppable = false): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (droppable && this.ws.bufferedAmount > 16 * 1024) return;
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
    const hasP2P = this.p2p.getOpenPeerCount() > 0;
    const wsOpen = this.ws && this.ws.readyState === WebSocket.OPEN;
    if (!hasP2P && (!wsOpen || this.ws!.bufferedAmount > 16 * 1024)) return;
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const newEvents = state.events.filter((ev) => ev.id > this.lastSentEventId);
    if (newEvents.length > 0) {
      this.lastSentEventId = newEvents[newEvents.length - 1].id;
    }
    const compact: StrikeGameState = {
      ...state,
      simTime: r2(state.simTime),
      phaseEndsAt: r2(state.phaseEndsAt),
      events: newEvents.map((ev) => ({
        ...ev,
        x: r2(ev.x),
        y: r2(ev.y),
        z: r2(ev.z),
        ...(ev.tx !== undefined ? { tx: r2(ev.tx), ty: r2(ev.ty ?? 0), tz: r2(ev.tz ?? 0) } : {}),
      })),
      players: state.players.map((p) => ({
        ...p,
        x: r2(p.x),
        y: r2(p.y),
        z: r2(p.z),
        vx: r2(p.vx),
        vy: r2(p.vy),
        vz: r2(p.vz),
        yaw: r2(p.yaw),
        pitch: r2(p.pitch),
        aimPunchPitch: r2(p.aimPunchPitch),
        aimPunchYaw: r2(p.aimPunchYaw),
        flashStrength: r2(p.flashStrength),
        plantingProgress: r2(p.plantingProgress),
        defusingProgress: r2(p.defusingProgress),
        roundPurchases: [],
      })),
      droppedWeapons: state.droppedWeapons.map((dw) => ({
        ...dw,
        x: r2(dw.x),
        y: r2(dw.y),
        z: r2(dw.z),
        vx: r2(dw.vx),
        vy: r2(dw.vy),
        vz: r2(dw.vz),
        yaw: r2(dw.yaw),
      })),
      grenades: state.grenades.map((g) => ({
        ...g,
        x: r2(g.x),
        y: r2(g.y),
        z: r2(g.z),
        vx: r2(g.vx),
        vy: r2(g.vy),
        vz: r2(g.vz),
      })),
    };
    const raw = JSON.stringify({ type: 'host_state', state: compact });
    // Send directly PC-to-PC via WebRTC DataChannel first (Essential Mod mode!)
    const p2pSent = this.p2p.broadcast(raw, 16 * 1024);
    // Only fall back to WebSocket relay for peers without an open P2P DataChannel yet
    if (p2pSent < this.expectedRemotePeers && wsOpen && this.ws!.bufferedAmount <= 16 * 1024) {
      try {
        this.ws!.send(raw);
      } catch {
        // ignore
      }
    }
  }

  sendClientInput(input: StrikePlayerInput, droppable = true): void {
    if (this.hostId && this.hostId !== this.myId && this.p2p.isPeerOpen(this.hostId)) {
      if (this.p2p.sendToPeer(this.hostId, JSON.stringify({ type: 'client_input', input }), 16 * 1024)) {
        return;
      }
    }
    this.send({ type: 'client_input', input }, droppable);
  }

  leaveRoom(): void {
    this.p2p.closeAll();
    this.hostId = '';
    this.expectedRemotePeers = 0;
    this.send({ type: 'leave_room' });
    this.cb.onRoomState?.(null);
  }

  private cleanup(): void {
    this.pingPendingAt = 0;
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
    this.p2p.closeAll();
    this.cleanup();
  }
}
