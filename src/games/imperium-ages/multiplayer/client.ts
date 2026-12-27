import { readUnifiedPlayerName } from '../../../engine/mpProfile';
import { buildWsUrl, normalizeMpHost } from '../../../engine/mpUtils';
import { P2PRoomMesh, type P2PSignalPayload } from '../../../engine/p2pMesh';
import type {
  AiAggression,
  BattleReport,
  DifficultyLevel,
  ImperiumGameState,
  ScenarioId,
  TurnVisualEvent,
} from '../types';
import type {
  ImperiumChatMessage,
  ImperiumClientAction,
  ImperiumRoomInfo,
  PublicRoomListing,
} from './protocol';

export interface ImperiumMpCallbacks {
  onOpen?: () => void;
  onClose?: () => void;
  onError?: (msg: string) => void;
  onWelcome?: (playerId: string) => void;
  onRoomsList?: (rooms: PublicRoomListing[], localHost: string) => void;
  onRoomState?: (room: ImperiumRoomInfo) => void;
  onMatchStart?: (room: ImperiumRoomInfo, state: ImperiumGameState) => void;
  onSyncState?: (payload: {
    room: ImperiumRoomInfo;
    state: ImperiumGameState;
    visualEvents: TurnVisualEvent[];
    battles: BattleReport[];
    turnResolved: boolean;
    toastForNation?: { nationId: string; text: string; tone: 'ok' | 'err' | 'war' } | null;
  }) => void;
  onPlayerAction?: (fromId: string, nationId: string, action: ImperiumClientAction) => void;
  onAllReady?: () => void;
  onPlayerReconnected?: (playerId: string, nationId: string, name: string) => void;
  onPlayerDisconnected?: (playerId: string, nationId: string, name: string) => void;
  onPromotedHost?: (newHostId: string) => void;
  onSpectatorJoined?: (room: ImperiumRoomInfo) => void;
  onKicked?: (msg: string) => void;
  onChat?: (msg: ImperiumChatMessage) => void;
  onPing?: (rttMs: number) => void;
}

export function normalizeServerHost(raw: string): string {
  return normalizeMpHost(raw);
}

export class ImperiumMpClient {
  private ws: WebSocket | null = null;
  private cb: ImperiumMpCallbacks = {};
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private intentionallyClosed = false;
  private retryAttempt = 0;
  private everConnected = false;
  private customHost = '';
  private pendingJoin: {
    code: string;
    name: string;
    nationId: string;
    password?: string;
    spectator?: boolean;
  } | null = null;
  public playerId = '';
  private hostId = '';
  private myNationId = '';
  private peerNationMap = new Map<string, string>();
  private serverClockOffsetMs = 0;
  private expectedPeers = 0;
  private p2p: P2PRoomMesh;

  constructor() {
    this.p2p = new P2PRoomMesh({
      sendSignal: (toId, signal) => this.send({ type: 'rtc_signal', toId, signal }),
      onData: (fromId, raw) => {
        try {
          const data = JSON.parse(raw) as Record<string, unknown>;
          const type = String(data.type ?? '');
          if (type === 'ping' && typeof data.t === 'number') {
            this.p2p.sendToPeer(fromId, JSON.stringify({ type: 'pong', t: data.t }));
          } else if (type === 'pong' && typeof data.t === 'number') {
            this.cb.onPing?.(Math.max(1, Math.round(performance.now() - data.t)));
          } else if (type === 'player_action' && data.action) {
            const payloadNation = typeof data.nationId === 'string' ? data.nationId.trim() : '';
            const mappedNation = this.peerNationMap.get(fromId) ?? '';
            // Always prefer authoritative peer->nation map on host, fallback to payload
            const resolvedNationId = mappedNation || payloadNation;
            if (!resolvedNationId) return;
            this.cb.onPlayerAction?.(
              fromId,
              resolvedNationId,
              data.action as ImperiumClientAction,
            );
          } else if (type === 'sync_state' && data.room && data.state) {
            const room = data.room as ImperiumRoomInfo;
            this.syncRoomMeta(room);
            this.cb.onSyncState?.({
              room,
              state: data.state as ImperiumGameState,
              visualEvents: (data.visualEvents as TurnVisualEvent[]) ?? [],
              battles: (data.battles as BattleReport[]) ?? [],
              turnResolved: Boolean(data.turnResolved),
              toastForNation:
                (data.toastForNation as { nationId: string; text: string; tone: 'ok' | 'err' | 'war' } | null) ??
                null,
            });
          }
        } catch {
          // ignore
        }
      },
    });
  }

  private syncRoomMeta(room: ImperiumRoomInfo): void {
    this.hostId = room.hostId;
    if (typeof room.serverNow === 'number') {
      this.serverClockOffsetMs = room.serverNow - Date.now();
    }
    this.peerNationMap.clear();
    for (const p of room.players) {
      if (p.nationId) this.peerNationMap.set(p.id, p.nationId);
      if (p.id === this.playerId && p.nationId) this.myNationId = p.nationId;
    }
    this.expectedPeers = Math.max(
      0,
      room.players.filter((p) => p.id !== this.playerId && p.connected).length,
    );
  }

  getRemainingTurnSeconds(room: ImperiumRoomInfo | null): number | null {
    if (!room || !room.inGame || room.turnTimerSec <= 0 || !room.turnEndsAt) return null;
    const approxServerNow = Date.now() + this.serverClockOffsetMs;
    return Math.max(0, Math.ceil((room.turnEndsAt - approxServerNow) / 1000));
  }

  private reestablishHostP2P(room: ImperiumRoomInfo): void {
    if (room.hostId !== this.playerId || !room.inGame) return;
    this.p2p.closeAll();
    const remotes = room.players.filter((p) => p.id !== this.playerId && p.connected);
    this.expectedPeers = remotes.length;
    for (const peer of remotes) {
      void this.p2p.connectToPeer(peer.id);
    }
  }

  getActiveHost(): string {
    if (this.customHost) return this.customHost;
    return typeof window !== 'undefined' ? window.location.host : 'localhost:5173';
  }

  isUsingCustomHost(): boolean {
    return Boolean(this.customHost);
  }

  setServerHost(hostInput: string): void {
    const normalized = normalizeServerHost(hostInput);
    if (normalized === this.customHost && this.isConnectedOrConnecting()) return;
    this.customHost = normalized;
    this.intentionallyClosed = false;
    this.retryAttempt = 0;
    this.cleanupSocket();
    this.openSocket();
  }

  connect(callbacks: ImperiumMpCallbacks): void {
    this.cb = callbacks;
    if (this.isConnectedOrConnecting()) {
      this.requestRoomsList();
      return;
    }
    this.intentionallyClosed = false;
    this.retryAttempt = 0;
    this.openSocket();
  }

  reconnectNow(): void {
    this.intentionallyClosed = false;
    this.retryAttempt = 0;
    this.cleanupSocket();
    this.openSocket();
  }

  /** Connects directly to another PC's Sun Games server on LAN/Wi-Fi/Tunnel and joins the room automatically! */
  joinRoomAtHost(
    host: string,
    code: string,
    name: string,
    nationId = '',
    password = '',
    spectator = false,
  ): void {
    const normalized = normalizeServerHost(host);
    const localHost = typeof window !== 'undefined' ? window.location.host : '';
    const isSameAsCurrent =
      (normalized && normalized === this.getActiveHost()) ||
      (!normalized && !this.customHost) ||
      (normalized === localHost && !this.customHost);

    if (isSameAsCurrent && this.isConnected()) {
      this.joinRoom(code, name, nationId, password, spectator);
      return;
    }

    this.pendingJoin = { code: code.trim().toUpperCase(), name, nationId, password, spectator };
    this.customHost = normalized === localHost ? '' : normalized;
    this.intentionallyClosed = false;
    this.retryAttempt = 0;
    this.cleanupSocket();
    this.openSocket();
  }

  private openSocket(): void {
    this.cleanupSocket();

    if (typeof window === 'undefined') return;
    const host = this.getActiveHost();
    if (!host || (window.location.protocol === 'file:' && !this.customHost)) {
      this.cb.onError?.(
        'Oyun doğrudan dosyadan açılmış — Çok Oyunculu için lütfen Sun-Games-Oyna.bat ile başlat!',
      );
      return;
    }

    const url = buildWsUrl(this.customHost, '/ws/imperium');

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
      this.everConnected = true;
      this.cb.onOpen?.();
      this.send({ type: 'ping', t: performance.now() });
      this.pingTimer = window.setInterval(() => {
        const now = performance.now();
        if (this.hostId && this.hostId !== this.playerId && this.p2p.isPeerOpen(this.hostId)) {
          this.p2p.sendToPeer(this.hostId, JSON.stringify({ type: 'ping', t: now }));
        } else {
          this.send({ type: 'ping', t: now });
        }
      }, 3000);
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      if (this.retryAttempt >= 1 || this.everConnected || this.customHost) {
        this.cb.onError?.(
          this.customHost
            ? `${this.customHost} sunucusuna bağlanılamadı — IP adresini ve Windows Güvenlik Duvarını kontrol et!`
            : 'Sunucu bağlantısı kesildi — otomatik yeniden bağlanılıyor...',
        );
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.stopPing();
      this.ws = null;
      this.cb.onClose?.();
      if (!this.intentionallyClosed) {
        this.scheduleReconnect(
          this.retryAttempt >= 2
            ? this.customHost
              ? `${this.customHost} adresine ulaşılamıyor — tekrar deneniyor...`
              : 'Sunucuya bağlanılamadı — Sun-Games sunucusunun açık olduğundan emin ol, tekrar deneniyor...'
            : undefined,
        );
      }
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = data.type;
      if (type === 'pong' && typeof data.t === 'number') {
        this.cb.onPing?.(Math.max(1, Math.round(performance.now() - data.t)));
        return;
      }
      if (type === 'welcome' && typeof data.playerId === 'string') {
        this.playerId = data.playerId;
        this.cb.onWelcome?.(data.playerId);
        if (Array.isArray(data.rooms)) {
          this.cb.onRoomsList?.(
            data.rooms as PublicRoomListing[],
            String(data.localHost ?? this.getActiveHost()),
          );
        }
        // Complete deferred join after switching to remote LAN/Tunnel host!
        if (this.pendingJoin) {
          const pj = this.pendingJoin;
          this.pendingJoin = null;
          this.send({
            type: pj.spectator ? 'join_spectator' : 'join_room',
            code: pj.code,
            name: pj.name,
            nationId: pj.nationId,
            password: pj.password ?? '',
          });
        }
      } else if (type === 'rooms_list' && Array.isArray(data.rooms)) {
        this.cb.onRoomsList?.(
          data.rooms as PublicRoomListing[],
          String(data.localHost ?? this.getActiveHost()),
        );
      } else if (type === 'redirect_host' && typeof data.host === 'string' && typeof data.code === 'string') {
        const pj = this.pendingJoin;
        this.joinRoomAtHost(
          data.host,
          data.code,
          pj?.name || readUnifiedPlayerName('imperium_mp_name', 'Hükümdar'),
          pj?.nationId || '',
          pj?.password || '',
          Boolean(data.spectator ?? pj?.spectator),
        );
      } else if (type === 'spectator_joined' && data.room) {
        this.pendingJoin = null;
        this.cb.onSpectatorJoined?.(data.room as ImperiumRoomInfo);
      } else if (type === 'kicked' || type === 'room_closed') {
        this.cb.onKicked?.(String(data.message ?? 'Odadan çıkarıldın.'));
      } else if (type === 'error') {
        const errText =
          typeof data.message === 'string'
            ? data.message
            : typeof (data.error as { message?: string } | undefined)?.message === 'string'
              ? (data.error as { message: string }).message
              : 'Bağlantı hatası.';
        this.cb.onError?.(errText);
      } else if (type === 'room_state' && data.room) {
        this.pendingJoin = null;
        const room = data.room as ImperiumRoomInfo;
        this.syncRoomMeta(room);
        this.cb.onRoomState?.(room);
      } else if (type === 'match_start' && data.room && data.state) {
        const room = data.room as ImperiumRoomInfo;
        this.syncRoomMeta(room);
        this.cb.onMatchStart?.(room, data.state as ImperiumGameState);
        if (room.hostId === this.playerId) {
          this.reestablishHostP2P(room);
        }
      } else if (type === 'rtc_signal' && typeof data.fromId === 'string' && data.signal) {
        void this.p2p.handleSignal(data.fromId, data.signal as P2PSignalPayload);
      } else if (type === 'sync_state' && data.room && data.state) {
        const room = data.room as ImperiumRoomInfo;
        this.syncRoomMeta(room);
        this.cb.onSyncState?.({
          room,
          state: data.state as ImperiumGameState,
          visualEvents: (data.visualEvents as TurnVisualEvent[]) ?? [],
          battles: (data.battles as BattleReport[]) ?? [],
          turnResolved: Boolean(data.turnResolved),
          toastForNation:
            (data.toastForNation as { nationId: string; text: string; tone: 'ok' | 'err' | 'war' } | null) ??
            null,
        });
      } else if (type === 'player_action' && data.action) {
        const fromId = String(data.fromId ?? '');
        const nationId =
          (typeof data.nationId === 'string' && data.nationId) ||
          this.peerNationMap.get(fromId) ||
          '';
        if (nationId) {
          this.cb.onPlayerAction?.(fromId, nationId, data.action as ImperiumClientAction);
        }
      } else if (type === 'all_ready') {
        this.cb.onAllReady?.();
      } else if (type === 'player_reconnected') {
        const pid = String(data.playerId ?? '');
        const nid = String(data.nationId ?? '');
        if (pid && nid && nid !== '__SPECTATOR__') {
          this.peerNationMap.set(pid, nid);
          if (this.hostId === this.playerId) {
            void this.p2p.connectToPeer(pid);
          }
        }
        this.cb.onPlayerReconnected?.(pid, nid, String(data.name ?? ''));
      } else if (type === 'player_disconnected') {
        this.cb.onPlayerDisconnected?.(
          String(data.playerId ?? ''),
          String(data.nationId ?? ''),
          String(data.name ?? ''),
        );
      } else if (type === 'promoted_host') {
        const newHostId = String(data.newHostId ?? '');
        this.hostId = newHostId;
        if (data.room) {
          const room = data.room as ImperiumRoomInfo;
          this.syncRoomMeta(room);
          this.reestablishHostP2P(room);
          this.cb.onRoomState?.(room);
        }
        this.cb.onPromotedHost?.(newHostId);
      } else if (type === 'chat') {
        this.cb.onChat?.(data as unknown as ImperiumChatMessage);
      }
    };
  }

  private scheduleReconnect(errMsg?: string): void {
    if (this.intentionallyClosed) return;
    if (errMsg) this.cb.onError?.(errMsg);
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

  private stopPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private cleanupSocket(): void {
    this.stopPing();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onopen = null;
      old.onclose = null;
      old.onerror = null;
      old.onmessage = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }
  }

  setCallbacks(callbacks: ImperiumMpCallbacks): void {
    this.cb = callbacks;
  }

  disconnect(): void {
    this.intentionallyClosed = true;
    this.pendingJoin = null;
    this.p2p.closeAll();
    this.cleanupSocket();
  }

  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  isConnectedOrConnecting(): boolean {
    return (
      this.ws !== null &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    );
  }

  private send(payload: unknown): void {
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

  createRoom(opts: {
    name: string;
    nationId: string;
    scenarioId: ScenarioId;
    difficulty: DifficultyLevel;
    aiAggression: AiAggression;
    turnTimerSec: number;
    password?: string;
    isLoadedSave?: boolean;
    savedLabel?: string;
  }): void {
    this.send({ type: 'create_room', ...opts });
  }

  joinRoom(
    code: string,
    name: string,
    nationId = '',
    password = '',
    spectator = false,
  ): void {
    const upper = code.trim().toUpperCase();
    this.pendingJoin = { code: upper, name, nationId, password, spectator };
    this.send({
      type: spectator ? 'join_spectator' : 'join_room',
      code: upper,
      name,
      nationId,
      password,
    });
  }

  kickPlayer(targetId: string): void {
    this.send({ type: 'kick_player', targetId });
  }

  leaveRoom(): void {
    this.pendingJoin = null;
    this.p2p.closeAll();
    this.hostId = '';
    this.myNationId = '';
    this.peerNationMap.clear();
    this.expectedPeers = 0;
    this.send({ type: 'leave_room' });
    if (this.customHost) {
      window.setTimeout(() => {
        if (this.customHost) this.setServerHost('');
      }, 120);
    }
  }

  updateMember(patch: { name?: string; nationId?: string; ready?: boolean }): void {
    this.send({ type: 'update_member', ...patch });
  }

  updateSettings(patch: {
    scenarioId?: ScenarioId;
    difficulty?: DifficultyLevel;
    aiAggression?: AiAggression;
    turnTimerSec?: number;
    isLoadedSave?: boolean;
    savedLabel?: string;
  }): void {
    this.send({ type: 'update_settings', ...patch });
  }

  startMatch(state: ImperiumGameState): void {
    this.send({ type: 'start_match', state });
  }

  setTurnReady(ready: boolean): void {
    this.send({ type: 'turn_ready', ready });
  }

  sendAction(action: ImperiumClientAction): void {
    if (
      this.hostId &&
      this.hostId !== this.playerId &&
      this.myNationId &&
      this.p2p.isPeerOpen(this.hostId, true)
    ) {
      if (
        this.p2p.send(
          this.hostId,
          JSON.stringify({ type: 'player_action', nationId: this.myNationId, action }),
          { reliable: true },
        )
      ) {
        return;
      }
    }
    this.send({ type: 'player_action', action });
  }

  syncState(opts: {
    state: ImperiumGameState;
    visualEvents?: TurnVisualEvent[];
    battles?: BattleReport[];
    turnResolved?: boolean;
    resetTurnReady?: boolean;
    targetPlayerId?: string;
    toastForNation?: { nationId: string; text: string; tone: 'ok' | 'err' | 'war' } | null;
  }): void {
    // Strip bulky historical playback blobs from live mid-match broadcasts (guests already hold
    // historyInitialOwners from match_start / reconnect, and append incremental deltas on turnResolved).
    // Full state with history is preserved when targeting a specific reconnecting/spectating player!
    let outboundState = opts.state;
    if (!opts.targetPlayerId) {
      const latestDelta =
        opts.turnResolved && opts.state.historyDeltas && opts.state.historyDeltas.length > 0
          ? [opts.state.historyDeltas[opts.state.historyDeltas.length - 1]]
          : undefined;
      outboundState = {
        ...opts.state,
        historySnapshots: undefined,
        historyInitialOwners: undefined,
        historyDeltas: latestDelta,
      };
    }
    this.send({ type: 'sync_state', ...opts, state: outboundState });
  }

  sendChat(text: string): void {
    this.send({ type: 'chat', text });
  }
}
