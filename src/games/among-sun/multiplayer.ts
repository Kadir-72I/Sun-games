import { computeBackoffMs } from '../../engine/mpNet';
import { P2PRoomMesh, type P2PSignalPayload } from '../../engine/p2pMesh';
import {
  buildWsUrl,
  normalizeMpHost,
  type MpChatMessage,
  type MpEmoteEvent,
} from '../../engine/mpUtils';
import type {
  AmongClientAction,
  AmongMatchSettings,
  AmongRoomListing,
  AmongRoomState,
  AmongSimulationCheckpoint,
  DropshipPose,
  PublicAmongView,
} from './types';

export interface AmongMpCallbacks {
  onOpen?: () => void;
  onClose?: () => void;
  onWelcome?: (playerId: string) => void;
  onRoomsList?: (rooms: AmongRoomListing[], localHost: string) => void;
  onRoomState?: (room: AmongRoomState | null) => void;
  onMatchStart?: (
    room: AmongRoomState,
    opts?: { spectator?: boolean; rematch?: boolean; reconnect?: boolean },
  ) => void;
  onSpectatorJoined?: (room: AmongRoomState) => void;
  onKicked?: (msg: string) => void;
  onChat?: (msg: MpChatMessage) => void;
  onEmote?: (ev: MpEmoteEvent) => void;
  onClientAction?: (fromId: string, action: AmongClientAction) => void;
  onHostView?: (view: PublicAmongView) => void;
  onPing?: (ms: number) => void;
  onError?: (msg: string) => void;
  onReconnecting?: (attempt: number) => void;
  onHostMigrated?: (
    newHostId: string,
    newHostName: string,
    room: AmongRoomState,
    checkpoint?: AmongSimulationCheckpoint | null,
  ) => void;
  onBotTakeover?: (playerId: string, playerName: string, active: boolean) => void;
  onDropshipPose?: (pose: DropshipPose) => void;
  onDropshipPosesSnapshot?: (poses: DropshipPose[]) => void;
}

export class AmongMpClient {
  private ws: WebSocket | null = null;
  private cb: AmongMpCallbacks = {};
  private customHost = '';
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private leaveResetTimer: number | null = null;
  private closed = false;
  private reconnectAttempt = 0;
  private sessionToken: { roomCode: string; playerId: string; token: string } | null = null;
  private pendingJoin: {
    code: string;
    name: string;
    colorId: string;
    hatId: string;
    skinId?: string;
    petId?: string;
    password?: string;
    spectator?: boolean;
  } | null = null;
  private lastProfile = {
    name: 'Astronot',
    colorId: 'green',
    hatId: 'none',
    skinId: 'none',
    petId: 'none',
  };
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
            this.cb.onHostView?.(msg.view as PublicAmongView);
          } else if (t === 'client_action' && msg.action) {
            this.cb.onClientAction?.(fromId, msg.action as AmongClientAction);
          } else if (t === 'dropship_pose' && msg.pose) {
            this.cb.onDropshipPose?.({
              ...(msg.pose as DropshipPose),
              playerId: fromId,
            });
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

  connect(cb: AmongMpCallbacks): void {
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
    profile: { name: string; colorId: string; hatId: string; skinId?: string; petId?: string },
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
    this.lastProfile = {
      name: profile.name,
      colorId: profile.colorId,
      hatId: profile.hatId,
      skinId: profile.skinId ?? 'none',
      petId: profile.petId ?? 'none',
    };
    this.pendingJoin = { code: upperCode, ...profile, password, spectator };
    if (same && this.ws?.readyState === WebSocket.OPEN) {
      this.pendingJoin = null;
      this.send({
        type: spectator ? 'join_spectator' : 'join_room',
        code: upperCode,
        ...profile,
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
    const ws = new WebSocket(buildWsUrl(this.customHost, '/ws/among'));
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
        const delay = computeBackoffMs(this.reconnectAttempt - 1);
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), delay);
      }
    };

    ws.onerror = () => {
      // handled by onclose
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
            msg.rooms as AmongRoomListing[],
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
            colorId: pj.colorId,
            hatId: pj.hatId,
            skinId: pj.skinId ?? 'none',
            petId: pj.petId ?? 'none',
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
        const room = msg.room as AmongRoomState;
        const newHostId = String(msg.newHostId ?? room.hostId ?? '');
        const newHostName = String(msg.newHostName ?? 'Oyuncu');
        const checkpoint = (msg.checkpoint as AmongSimulationCheckpoint | null | undefined) ?? null;
        this.hostId = newHostId;
        const remotes = room.players.filter((p) => p.id !== this.playerId && p.connected);
        this.expectedPeers = remotes.length;
        this.p2p.closeAll();
        this.cb.onHostMigrated?.(newHostId, newHostName, room, checkpoint);
        if (newHostId === this.playerId) {
          for (const peer of remotes) void this.p2p.connectToPeer(peer.id);
        }
      } else if (t === 'player_bot_takeover' && typeof msg.playerId === 'string') {
        this.cb.onBotTakeover?.(
          msg.playerId,
          String(msg.playerName ?? 'Oyuncu'),
          Boolean(msg.active),
        );
      } else if (t === 'rooms_list' && Array.isArray(msg.rooms)) {
        this.cb.onRoomsList?.(
          msg.rooms as AmongRoomListing[],
          String(msg.localHost ?? this.getActiveHost()),
        );
      } else if (t === 'redirect_host' && typeof msg.host === 'string' && typeof msg.code === 'string') {
        const pj = this.pendingJoin;
        this.joinRoomAtHost(
          msg.host,
          msg.code,
          pj
            ? {
                name: pj.name,
                colorId: pj.colorId,
                hatId: pj.hatId,
                skinId: pj.skinId,
                petId: pj.petId,
              }
            : this.lastProfile,
          pj?.password ?? '',
          Boolean(msg.spectator ?? pj?.spectator),
        );
      } else if (t === 'spectator_joined' && msg.room) {
        this.pendingJoin = null;
        this.cb.onSpectatorJoined?.(msg.room as AmongRoomState);
      } else if (t === 'room_state' && msg.room) {
        this.pendingJoin = null;
        const room = msg.room as AmongRoomState;
        this.hostId = room.hostId;
        const remotes = room.players.filter((p) => p.id !== this.playerId && p.connected);
        this.expectedPeers = remotes.length;
        if (room.inGame && room.hostId === this.playerId) {
          for (const peer of remotes) {
            if (!this.p2p.isPeerOpen(peer.id)) {
              void this.p2p.connectToPeer(peer.id);
            }
          }
        }
        this.cb.onRoomState?.(room);
      } else if (t === 'match_start' && msg.room) {
        const room = msg.room as AmongRoomState;
        this.hostId = room.hostId;
        const remotes = room.players.filter((p) => p.id !== this.playerId && p.connected);
        this.expectedPeers = remotes.length;
        this.cb.onMatchStart?.(room, {
          spectator: Boolean(msg.spectator),
          rematch: Boolean(msg.rematch),
          reconnect: Boolean(msg.reconnect),
        });
        if (room.hostId === this.playerId) {
          for (const peer of remotes) void this.p2p.connectToPeer(peer.id);
        }
      } else if (t === 'rtc_signal' && typeof msg.fromId === 'string' && msg.signal) {
        void this.p2p.handleSignal(msg.fromId, msg.signal as P2PSignalPayload);
      } else if (t === 'kicked' || t === 'room_closed') {
        this.cb.onKicked?.(String(msg.message ?? 'Odadan çıkarıldın.'));
      } else if (t === 'chat') {
        this.cb.onChat?.({
          id: String(msg.id ?? Date.now()),
          fromId: String(msg.fromId ?? ''),
          fromName: String(msg.fromName ?? 'Oyuncu'),
          text: String(msg.text ?? ''),
          ts: Number(msg.ts ?? Date.now()),
        });
      } else if (t === 'emote') {
        this.cb.onEmote?.({
          fromId: String(msg.fromId ?? ''),
          fromName: String(msg.fromName ?? 'Oyuncu'),
          emote: String(msg.emote ?? ''),
          ts: Number(msg.ts ?? Date.now()),
        });
      } else if (t === 'client_action' && typeof msg.fromId === 'string') {
        this.cb.onClientAction?.(msg.fromId, msg.action as AmongClientAction);
      } else if (t === 'host_view' && msg.view) {
        this.cb.onHostView?.(msg.view as PublicAmongView);
      } else if (t === 'dropship_pose' && msg.pose) {
        this.cb.onDropshipPose?.(msg.pose as DropshipPose);
      } else if (t === 'dropship_poses' && Array.isArray(msg.poses)) {
        this.cb.onDropshipPosesSnapshot?.(msg.poses as DropshipPose[]);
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

  private sendRaw(raw: string, droppable = false): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (droppable && this.ws.bufferedAmount > 48 * 1024) return;
    try {
      this.ws.send(raw);
    } catch {
      // ignore
    }
  }

  send(payload: unknown, droppable = false): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (droppable && this.ws.bufferedAmount > 48 * 1024) return;
    this.sendRaw(JSON.stringify(payload), droppable);
  }

  requestRoomsList(): void {
    this.send({ type: 'list_rooms' });
  }

  createRoom(
    profile: { name: string; colorId: string; hatId: string; skinId?: string; petId?: string },
    settings: Partial<AmongMatchSettings>,
    password = '',
  ): void {
    this.lastProfile = {
      name: profile.name,
      colorId: profile.colorId,
      hatId: profile.hatId,
      skinId: profile.skinId ?? 'none',
      petId: profile.petId ?? 'none',
    };
    this.send({ type: 'create_room', ...this.lastProfile, settings, password });
  }

  joinRoom(
    code: string,
    profile: { name: string; colorId: string; hatId: string; skinId?: string; petId?: string },
    password = '',
    spectator = false,
  ): void {
    const upper = code.trim().toUpperCase();
    this.lastProfile = {
      name: profile.name,
      colorId: profile.colorId,
      hatId: profile.hatId,
      skinId: profile.skinId ?? 'none',
      petId: profile.petId ?? 'none',
    };
    this.pendingJoin = { code: upper, ...this.lastProfile, password, spectator };
    this.send({
      type: spectator ? 'join_spectator' : 'join_room',
      code: upper,
      ...this.lastProfile,
      password,
    });
  }

  updateMember(patch: {
    name?: string;
    colorId?: string;
    hatId?: string;
    skinId?: string;
    petId?: string;
    ready?: boolean;
  }): void {
    this.send({ type: 'update_member', ...patch });
  }

  updateSettings(patch: Partial<AmongMatchSettings> & { password?: string }): void {
    this.send({ type: 'update_settings', settings: patch, password: patch.password });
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

  startMatch(): void {
    this.send({ type: 'start_match' });
  }

  returnLobby(): void {
    this.send({ type: 'return_lobby' });
  }

  voteRematch(): void {
    this.send({ type: 'rematch_vote' });
  }

  notifyMatchEnd(): void {
    this.send({ type: 'match_end' });
  }

  sendClientAction(action: AmongClientAction, droppable = false): void {
    const reliable = !droppable;
    const raw = JSON.stringify({ type: 'client_action', action });
    if (this.hostId && this.hostId !== this.playerId && this.p2p.isPeerOpen(this.hostId, reliable)) {
      if (
        this.p2p.send(this.hostId, raw, {
          reliable,
          maxBuffered: 24 * 1024,
        })
      ) {
        return;
      }
    }
    this.sendRaw(raw, droppable);
  }

  sendHostCheckpoint(checkpoint: AmongSimulationCheckpoint): void {
    this.send({ type: 'host_checkpoint', checkpoint }, true);
  }

  sendDropshipPose(pose: Omit<DropshipPose, 'playerId'>, droppable = true): void {
    this.send({ type: 'dropship_pose', pose }, droppable);
  }

  sendHostView(view: PublicAmongView, targetPlayerId?: string): void {
    const raw = JSON.stringify(
      targetPlayerId ? { type: 'host_view', view, targetPlayerId } : { type: 'host_view', view },
    );
    if (targetPlayerId && targetPlayerId !== '__SPECTATORS__') {
      if (this.p2p.sendToPeer(targetPlayerId, raw, 32 * 1024)) return;
      this.sendRaw(raw, true);
      return;
    }
    if (!targetPlayerId) {
      const sent = this.p2p.broadcast(raw, 32 * 1024);
      if (sent >= this.expectedPeers && this.expectedPeers > 0) return;
    }
    this.sendRaw(raw, true);
  }

  leaveRoom(): void {
    this.pendingJoin = null;
    this.sessionToken = null;
    this.p2p.closeAll();
    this.hostId = '';
    this.expectedPeers = 0;
    this.send({ type: 'leave_room' });
    this.cb.onRoomState?.(null);
    if (this.customHost) {
      if (this.leaveResetTimer !== null) {
        window.clearTimeout(this.leaveResetTimer);
      }
      this.leaveResetTimer = window.setTimeout(() => {
        this.leaveResetTimer = null;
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
    if (this.leaveResetTimer !== null) {
      window.clearTimeout(this.leaveResetTimer);
      this.leaveResetTimer = null;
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
