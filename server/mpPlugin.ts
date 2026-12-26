import type { Plugin, ViteDevServer, PreviewServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage, ServerResponse } from 'http';
import type { Duplex } from 'stream';
import type { Socket } from 'net';
import { attachImperiumRoomServer } from './imperiumMp';
import { attachBrawlRoomServer } from './brawlMp';
import { attachBuckshotRoomServer } from './buckshotMp';
import { attachAmongSunRoomServer } from './amongSunMp';
import { attachMonopolyRoomServer } from './monopolyMp';
import { attachSunStrikeRoomServer } from './sunStrikeMp';
import { attachPartyRoomServer } from './partyMp';
import { adminStore, WS_GAME_LABELS } from './adminStore';
import { handleMpApiRequest } from './mpApiRouter';
import { lanDiscovery } from './lanDiscovery';
import {
  MAX_WS_CONNECTIONS,
  MAX_WS_ROOMS,
  cleanChatText,
  cleanEmote,
  cleanPassword,
  createRateLimiter,
  isSafeAction,
  parseClientMessage,
  sendProtocolError,
} from './mpCommon';

interface AliveWebSocket extends WebSocket {
  lastSeenAt?: number;
}

interface RoomPlayer {
  id: string;
  name: string;
  heroId: string;
  ready: boolean;
  connected: boolean;
  disconnectedAt?: number;
  ws: AliveWebSocket | null;
}

interface RoomSpectator {
  id: string;
  name: string;
  ws: AliveWebSocket;
}

interface RoomState {
  code: string;
  hostId: string;
  mode: 'coop' | 'pvp';
  biomeId: string;
  password: string;
  inGame: boolean;
  players: RoomPlayer[];
  spectators: RoomSpectator[];
  rematchVotes: string[];
}

const MAX_CLIENT_BUFFER_BYTES = 48 * 1024;
const RECONNECT_GRACE_MS = 60_000;

function makeRoomCode(existing: Map<string, RoomState>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!existing.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

function sendJson(ws: AliveWebSocket | null, payload: unknown, dropIfCongested = false): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (dropIfCongested && ws.bufferedAmount > MAX_CLIENT_BUFFER_BYTES) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore write error on closing socket
  }
}

function serializeRoom(room: RoomState) {
  return {
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    biomeId: room.biomeId,
    hasPassword: Boolean(room.password),
    inGame: room.inGame,
    spectatorCount: room.spectators.length,
    rematchVotes: [...room.rematchVotes],
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      heroId: p.heroId,
      ready: p.ready,
      connected: p.connected,
    })),
  };
}

export function attachSolarisRoomServer(
  httpServer: ViteDevServer['httpServer'] | PreviewServer['httpServer'],
): void {
  if (!httpServer) return;

  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 2 * 1024 * 1024,
  });

  const rooms = new Map<string, RoomState>();
  const socketToRoom = new Map<
    AliveWebSocket,
    { room: RoomState; playerId: string; isSpectator: boolean }
  >();
  let nextPlayerSeq = 1;
  const chatLimiter = createRateLimiter(8, 5000);
  const roomActionLimiter = createRateLimiter(12, 10_000);
  const emoteLimiter = createRateLimiter(10, 5000);
  const rtcLimiter = createRateLimiter(80, 10_000);

  lanDiscovery.start();
  const syncPort = () => {
    try {
      const addr = (
        httpServer as unknown as { address?: () => { port?: number } | string | null }
      ).address?.();
      if (addr && typeof addr === 'object' && typeof addr.port === 'number') {
        lanDiscovery.setHttpPort(addr.port);
      }
    } catch {
      // ignore
    }
  };
  syncPort();
  httpServer.on('listening', syncPort);

  const publishRoomToLan = (room: RoomState) => {
    const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
    lanDiscovery.upsertLocalRoom({
      game: 'solaris',
      code: room.code,
      hostName: host?.name ?? 'Kurucu',
      playerCount: room.players.filter((p) => p.connected).length,
      maxPlayers: 4,
      inGame: room.inGame,
      label: room.mode === 'pvp' ? 'PvP Düello' : 'Co-op Dalga',
      hasPassword: Boolean(room.password),
      spectatorCount: room.spectators.length,
    });
  };

  const broadcastRoomsListToIdle = () => {
    const payload = {
      type: 'rooms_list',
      rooms: lanDiscovery.listRooms('solaris'),
      localHost: lanDiscovery.getLocalHostAddress(),
    };
    wss.clients.forEach((client) => {
      const cws = client as AliveWebSocket;
      if (!socketToRoom.has(cws)) sendJson(cws, payload);
    });
  };

  const unsubLan = lanDiscovery.subscribe(broadcastRoomsListToIdle);

  const sendToRoom = (room: RoomState, payload: unknown, exceptId?: string) => {
    for (const p of room.players) {
      if (p.id !== exceptId) sendJson(p.ws, payload);
    }
    for (const s of room.spectators) {
      if (s.id !== exceptId) sendJson(s.ws, payload);
    }
  };

  const broadcastRoom = (room: RoomState) => {
    publishRoomToLan(room);
    const msg = {
      type: 'room_state',
      room: serializeRoom(room),
      localHost: lanDiscovery.getLocalHostAddress(),
    };
    sendToRoom(room, msg);
  };

  const leaveCurrentRoom = (ws: AliveWebSocket, explicitLeave = false) => {
    const ref = socketToRoom.get(ws);
    if (!ref) return;
    socketToRoom.delete(ws);
    const { room, playerId, isSpectator } = ref;

    if (isSpectator) {
      room.spectators = room.spectators.filter((s) => s.id !== playerId);
      broadcastRoom(room);
      return;
    }

    const member = room.players.find((p) => p.id === playerId);
    if (!member) return;

    if (!room.inGame || explicitLeave) {
      room.players = room.players.filter((p) => p.id !== playerId);
      room.rematchVotes = room.rematchVotes.filter((id) => id !== playerId);
    } else {
      member.connected = false;
      member.disconnectedAt = Date.now();
      member.ws = null;
    }

    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) {
      for (const s of room.spectators) {
        sendJson(s.ws, { type: 'room_closed', message: 'Tüm oyuncular ayrıldığı için oda kapandı.' });
        socketToRoom.delete(s.ws);
      }
      rooms.delete(room.code);
      lanDiscovery.removeLocalRoom('solaris', room.code);
      return;
    }

    if (room.hostId === playerId) {
      room.hostId = connected[0].id;
      room.inGame = false;
      room.rematchVotes = [];
      sendToRoom(room, { type: 'host_left', newHostId: room.hostId });
    } else if (room.inGame) {
      const host = room.players.find((p) => p.id === room.hostId && p.connected);
      if (host) sendJson(host.ws, { type: 'player_left', playerId, temporary: !explicitLeave });
    }
    broadcastRoom(room);
  };

  const HEARTBEAT_TIMEOUT_MS = 90_000;
  const heartbeatInterval = setInterval(() => {
    const now = Date.now();
    // Prune expired disconnected player slots after 60s grace window
    for (const room of rooms.values()) {
      const before = room.players.length;
      room.players = room.players.filter(
        (p) => p.connected || !p.disconnectedAt || now - p.disconnectedAt < RECONNECT_GRACE_MS,
      );
      if (room.players.length !== before) broadcastRoom(room);
    }
    wss.clients.forEach((client) => {
      const ws = client as AliveWebSocket;
      const last = ws.lastSeenAt ?? now;
      if (now - last > HEARTBEAT_TIMEOUT_MS) {
        leaveCurrentRoom(ws, false);
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        return;
      }
      try {
        if (ws.readyState === WebSocket.OPEN) ws.ping();
      } catch {
        // ignore
      }
    });
  }, 15_000);

  httpServer.on('close', () => {
    clearInterval(heartbeatInterval);
    unsubLan();
  });

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = req.url ?? '';
    if (!url.startsWith('/ws/solaris')) return;
    socket.on('error', () => {});
    if (wss.clients.size >= MAX_WS_CONNECTIONS) {
      try {
        socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
        socket.destroy();
      } catch {
        // ignore
      }
      return;
    }
    const netSock = socket as Socket;
    if (typeof netSock.setNoDelay === 'function') netSock.setNoDelay(true);
    try {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      try {
        socket.destroy();
      } catch {
        // ignore
      }
    }
  });

  wss.on('connection', (rawWs: WebSocket) => {
    const ws = rawWs as AliveWebSocket;
    ws.lastSeenAt = Date.now();
    ws.on('pong', () => {
      ws.lastSeenAt = Date.now();
    });
    ws.on('error', () => leaveCurrentRoom(ws, false));

    const playerId = `p${nextPlayerSeq++}`;
    sendJson(ws, {
      type: 'welcome',
      playerId,
      localHost: lanDiscovery.getLocalHostAddress(),
      rooms: lanDiscovery.listRooms('solaris'),
    });

    ws.on('message', (raw) => {
      ws.lastSeenAt = Date.now();
      const msg = parseClientMessage(raw, 2 * 1024 * 1024);
      if (!msg) {
        sendProtocolError((p) => sendJson(ws, p), 'INVALID_MESSAGE', 'Geçersiz veya çok büyük mesaj.');
        return;
      }

      const type = msg.type;
      if (type === 'ping') {
        sendJson(ws, { type: 'pong', t: msg.t });
        return;
      }
      if (type === 'list_rooms') {
        sendJson(ws, {
          type: 'rooms_list',
          rooms: lanDiscovery.listRooms('solaris'),
          localHost: lanDiscovery.getLocalHostAddress(),
        });
        return;
      }

      if (type === 'create_room') {
        if (!roomActionLimiter.allow(playerId)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı oda işlemi yapıyorsun.');
          return;
        }
        if (rooms.size >= MAX_WS_ROOMS) {
          sendProtocolError((p) => sendJson(ws, p), 'SERVER_FULL', 'Sunucu maksimum oda kapasitesine ulaştı.');
          return;
        }
        leaveCurrentRoom(ws, true);
        const code = makeRoomCode(rooms);
        const name = String(msg.name ?? 'Oyuncu').trim().slice(0, 16) || 'Oyuncu';
        const heroId = String(msg.heroId ?? 'paladin');
        const room: RoomState = {
          code,
          hostId: playerId,
          mode: msg.mode === 'pvp' ? 'pvp' : 'coop',
          biomeId: String(msg.biomeId ?? 'temple'),
          password: cleanPassword(msg.password),
          inGame: false,
          players: [{ id: playerId, name, heroId, ready: true, connected: true, ws }],
          spectators: [],
          rematchVotes: [],
        };
        rooms.set(code, room);
        socketToRoom.set(ws, { room, playerId, isSpectator: false });
        broadcastRoom(room);
        return;
      }

      if (type === 'join_room' || type === 'join_spectator') {
        if (!roomActionLimiter.allow(playerId)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı katılım denemesi yapıyorsun.');
          return;
        }
        const asSpectator = type === 'join_spectator';
        const code = String(msg.code ?? '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          const remote = lanDiscovery.findRemoteRoomByCode('solaris', code);
          if (remote) {
            sendJson(ws, {
              type: 'redirect_host',
              host: `${remote.hostIp}:${remote.port}`,
              code: remote.code,
              spectator: asSpectator,
            });
            return;
          }
          sendProtocolError(
            (p) => sendJson(ws, p),
            'ROOM_NOT_FOUND',
            'Oda bulunamadı. Açık Odalar listesini kullanın veya Kurucu IP/URL adresini girin!',
          );
          return;
        }
        if (room.password && cleanPassword(msg.password) !== room.password) {
          sendProtocolError((p) => sendJson(ws, p), 'WRONG_PASSWORD', 'Oda şifresi hatalı!');
          return;
        }

        const name = String(msg.name ?? 'Oyuncu').trim().slice(0, 16) || 'Oyuncu';

        if (asSpectator) {
          leaveCurrentRoom(ws, true);
          room.spectators.push({ id: playerId, name, ws });
          socketToRoom.set(ws, { room, playerId, isSpectator: true });
          sendJson(ws, { type: 'spectator_joined', room: serializeRoom(room) });
          broadcastRoom(room);
          if (room.inGame) {
            sendJson(ws, { type: 'match_start', room: serializeRoom(room), spectator: true });
          }
          return;
        }

        // Mid-game reconnect into disconnected slot!
        if (room.inGame) {
          const disc =
            room.players.find((p) => !p.connected && p.name.toLowerCase() === name.toLowerCase()) ??
            room.players.find((p) => !p.connected);
          if (disc) {
            leaveCurrentRoom(ws, true);
            disc.ws = ws;
            disc.connected = true;
            disc.disconnectedAt = undefined;
            disc.name = name;
            socketToRoom.set(ws, { room, playerId: disc.id, isSpectator: false });
            sendJson(ws, { type: 'welcome', playerId: disc.id, localHost: lanDiscovery.getLocalHostAddress() });
            sendJson(ws, { type: 'match_start', room: serializeRoom(room), reconnected: true });
            broadcastRoom(room);
            return;
          }
          sendProtocolError(
            (p) => sendJson(ws, p),
            'IN_GAME',
            'Bu odada maç devam ediyor — Seyirci olarak katılıp canlı izleyebilirsin!',
          );
          return;
        }

        if (room.players.length >= 4) {
          sendProtocolError((p) => sendJson(ws, p), 'ROOM_FULL', 'Oda dolu (en fazla 4 oyuncu).');
          return;
        }
        leaveCurrentRoom(ws, true);
        const heroId = String(msg.heroId ?? 'paladin');
        room.players.push({ id: playerId, name, heroId, ready: false, connected: true, ws });
        socketToRoom.set(ws, { room, playerId, isSpectator: false });
        broadcastRoom(room);
        return;
      }

      const ref = socketToRoom.get(ws);
      if (!ref) return;
      const { room, playerId: curId, isSpectator } = ref;

      if (type === 'leave_room') {
        leaveCurrentRoom(ws, true);
        return;
      }

      if (type === 'chat') {
        if (!chatLimiter.allow(curId)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı mesaj gönderiyorsun.');
          return;
        }
        const text = cleanChatText(msg.text);
        if (!text) return;
        const sender =
          room.players.find((p) => p.id === curId)?.name ??
          room.spectators.find((s) => s.id === curId)?.name ??
          'Oyuncu';
        sendToRoom(room, {
          type: 'chat',
          id: `${Date.now()}:${curId}`,
          fromId: curId,
          fromName: isSpectator ? `${sender} (Seyirci)` : sender,
          text,
          ts: Date.now(),
        });
        return;
      }

      if (type === 'emote') {
        if (!emoteLimiter.allow(curId)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı ifade gönderiyorsun.');
          return;
        }
        const emote = cleanEmote(msg.emote);
        if (!emote) return;
        const sender =
          room.players.find((p) => p.id === curId)?.name ??
          room.spectators.find((s) => s.id === curId)?.name ??
          'Oyuncu';
        sendToRoom(room, {
          type: 'emote',
          fromId: curId,
          fromName: sender,
          emote,
          ts: Date.now(),
        });
        return;
      }

      if (isSpectator) return;

      if (type === 'kick_player') {
        if (room.hostId !== curId) return;
        const targetId = String(msg.targetId ?? '');
        if (!targetId || targetId === curId) return;
        const target = room.players.find((p) => p.id === targetId);
        if (target) {
          if (target.ws) {
            sendJson(target.ws, { type: 'kicked', message: 'Oda kurucusu seni odadan çıkardı.' });
            socketToRoom.delete(target.ws);
          }
          room.players = room.players.filter((p) => p.id !== targetId);
          room.rematchVotes = room.rematchVotes.filter((id) => id !== targetId);
          broadcastRoom(room);
        }
        return;
      }

      if (type === 'update_member') {
        const member = room.players.find((p) => p.id === curId);
        if (!member) return;
        if (typeof msg.heroId === 'string') member.heroId = msg.heroId;
        if (typeof msg.ready === 'boolean') member.ready = msg.ready;
        if (typeof msg.name === 'string') {
          const clean = msg.name.trim().slice(0, 16);
          if (clean) member.name = clean;
        }
        broadcastRoom(room);
        return;
      }

      if (type === 'update_settings') {
        if (room.hostId !== curId || room.inGame) return;
        if (msg.mode === 'coop' || msg.mode === 'pvp') room.mode = msg.mode;
        if (typeof msg.biomeId === 'string') room.biomeId = msg.biomeId;
        if (typeof msg.password === 'string') room.password = cleanPassword(msg.password);
        broadcastRoom(room);
        return;
      }

      if (type === 'start_match') {
        if (room.hostId !== curId || room.inGame) return;
        if (room.mode === 'pvp' && room.players.length < 2) {
          sendProtocolError((p) => sendJson(ws, p), 'MIN_PLAYERS', 'PvP Düello için odada en az 2 oyuncu olmalı!');
          return;
        }
        room.inGame = true;
        room.rematchVotes = [];
        publishRoomToLan(room);
        sendToRoom(room, { type: 'match_start', room: serializeRoom(room) });
        return;
      }

      if (type === 'rematch_vote') {
        if (room.inGame) return;
        if (!room.rematchVotes.includes(curId)) room.rematchVotes.push(curId);
        const connectedIds = room.players.filter((p) => p.connected).map((p) => p.id);
        if (connectedIds.length > 0 && connectedIds.every((id) => room.rematchVotes.includes(id))) {
          room.inGame = true;
          room.rematchVotes = [];
          publishRoomToLan(room);
          sendToRoom(room, { type: 'match_start', room: serializeRoom(room) });
        } else {
          broadcastRoom(room);
        }
        return;
      }

      if (type === 'return_lobby') {
        if (room.hostId !== curId) return;
        room.inGame = false;
        room.rematchVotes = [];
        for (const p of room.players) p.ready = p.id === room.hostId;
        broadcastRoom(room);
        return;
      }

      if (type === 'client_input') {
        if (!isSafeAction(msg.input, 16 * 1024)) {
          sendProtocolError((p) => sendJson(ws, p), 'INVALID_ACTION', 'Geçersiz oyuncu eylemi.');
          return;
        }
        const host = room.players.find((p) => p.id === room.hostId && p.connected);
        if (host && host.id !== curId) {
          sendJson(host.ws, { type: 'client_input', fromId: curId, input: msg.input }, true);
        }
        return;
      }

      if (type === 'host_state') {
        // FIX: Solaris sends msg.state (not msg.snap!) and needs up to 512 KB headroom for 4-player Co-op
        const statePayload = msg.state ?? msg.snap;
        if (!isSafeAction(statePayload, 512 * 1024)) {
          sendProtocolError((p) => sendJson(ws, p), 'INVALID_ACTION', 'Geçersiz oyun durumu.');
          return;
        }
        if (room.hostId !== curId) return;
        let serialized: string;
        try {
          serialized = JSON.stringify({ type: 'host_state', state: statePayload });
        } catch {
          return;
        }
        for (const p of room.players) {
          if (
            p.id !== curId &&
            p.ws &&
            p.ws.readyState === WebSocket.OPEN &&
            p.ws.bufferedAmount <= MAX_CLIENT_BUFFER_BYTES
          ) {
            try {
              p.ws.send(serialized);
            } catch {
              // ignore
            }
          }
        }
        for (const s of room.spectators) {
          if (s.ws.readyState === WebSocket.OPEN && s.ws.bufferedAmount <= MAX_CLIENT_BUFFER_BYTES) {
            try {
              s.ws.send(serialized);
            } catch {
              // ignore
            }
          }
        }
        return;
      }

      if (type === 'match_end') {
        if (room.hostId !== curId) return;
        room.inGame = false;
        room.rematchVotes = [];
        publishRoomToLan(room);
        sendToRoom(room, { type: 'match_end', summary: msg.summary });
        return;
      }

      if (type === 'rtc_signal' && typeof msg.toId === 'string' && msg.signal) {
        if (!rtcLimiter.allow(curId)) return;
        const target =
          room.players.find((p) => p.id === msg.toId) ??
          room.spectators.find((s) => s.id === msg.toId);
        if (target && target.ws && target.id !== curId) {
          sendJson(target.ws, { type: 'rtc_signal', fromId: curId, signal: msg.signal });
        }
      }
    });

    ws.on('close', () => leaveCurrentRoom(ws, false));
  });
}

function attachApiRoomsMiddleware(
  middlewares: {
    use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
  },
  getPort: () => number,
): void {
  middlewares.use((req, res, next) => {
    if (handleMpApiRequest(req, res, getPort())) return;
    next();
  });
}

export function solarisMultiplayerPlugin(): Plugin {
  const resolvePort = (httpServer: unknown): number => {
    try {
      const addr = (httpServer as { address?: () => { port?: number } | string | null })?.address?.();
      if (addr && typeof addr === 'object' && typeof addr.port === 'number') return addr.port;
    } catch {
      // ignore
    }
    return Number(process.env.PORT || 5173);
  };
  const trackAdminUpgrades = (httpServer: unknown) => {
    adminStore.setServerMeta({ mode: 'vite-dev', packed: false });
    const srv = httpServer as {
      on?: (ev: string, fn: (req: IncomingMessage, socket: Duplex) => void) => void;
    } | null;
    if (!srv?.on) return;
    srv.on('upgrade', (req, socket) => {
      const pathname = (req.url || '/').split('?')[0];
      const gameLabel = WS_GAME_LABELS[pathname];
      if (!gameLabel) return;
      const reg = adminStore.registerWsConnection(req, socket, pathname, gameLabel);
      socket.once('close', () => {
        reg.onClose();
      });
    });
  };
  return {
    name: 'solaris-multiplayer-ws',
    configureServer(server) {
      attachApiRoomsMiddleware(server.middlewares, () => resolvePort(server.httpServer));
      trackAdminUpgrades(server.httpServer);
      attachSolarisRoomServer(server.httpServer);
      attachImperiumRoomServer(server.httpServer);
      attachBrawlRoomServer(server.httpServer as Parameters<typeof attachBrawlRoomServer>[0]);
      attachBuckshotRoomServer(server.httpServer);
      attachAmongSunRoomServer(server.httpServer);
      attachMonopolyRoomServer(server.httpServer);
      attachSunStrikeRoomServer(server.httpServer);
      if (server.httpServer) attachPartyRoomServer(server.httpServer);
    },
    configurePreviewServer(server) {
      attachApiRoomsMiddleware(server.middlewares, () => resolvePort(server.httpServer));
      trackAdminUpgrades(server.httpServer);
      attachSolarisRoomServer(server.httpServer);
      attachImperiumRoomServer(server.httpServer);
      attachBrawlRoomServer(server.httpServer as Parameters<typeof attachBrawlRoomServer>[0]);
      attachBuckshotRoomServer(server.httpServer);
      attachAmongSunRoomServer(server.httpServer);
      attachMonopolyRoomServer(server.httpServer);
      attachSunStrikeRoomServer(server.httpServer);
      if (server.httpServer) attachPartyRoomServer(server.httpServer);
    },
  };
}
