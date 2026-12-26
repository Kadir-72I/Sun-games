import type { ViteDevServer, PreviewServer } from 'vite';
import type http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import type { Socket } from 'net';
import { lanDiscovery } from './lanDiscovery';
import {
  MAX_WS_CONNECTIONS,
  MAX_WS_ROOMS,
  attachWsHeartbeat,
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

interface BuckshotMember {
  id: string;
  name: string;
  seat: 0 | 1 | 2 | 3;
  ready: boolean;
  connected: boolean;
  disconnectedAt?: number;
  wins: number;
  ws: AliveWebSocket | null;
}

interface BuckshotSpectator {
  id: string;
  name: string;
  ws: AliveWebSocket;
}

interface BuckshotRoom {
  code: string;
  hostId: string;
  roundsMode: 'bo3' | 'single';
  maxPlayers: 2 | 3 | 4;
  turnTimerSec: number; // 0 = unlimited, 20 | 30
  password: string;
  inGame: boolean;
  players: BuckshotMember[];
  spectators: BuckshotSpectator[];
  rematchVotes: string[];
}

const RECONNECT_GRACE_MS = 60_000;

function makeRoomCode(existing: Map<string, BuckshotRoom>): string {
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

function sendJson(ws: AliveWebSocket | null, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore closing socket errors
  }
}

function serializeRoom(room: BuckshotRoom) {
  return {
    code: room.code,
    hostId: room.hostId,
    roundsMode: room.roundsMode,
    maxPlayers: room.maxPlayers,
    turnTimerSec: room.turnTimerSec,
    hasPassword: Boolean(room.password),
    inGame: room.inGame,
    spectatorCount: room.spectators.length,
    rematchVotes: [...room.rematchVotes],
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      seat: p.seat,
      ready: p.ready,
      connected: p.connected,
      wins: p.wins,
    })),
  };
}

export function attachBuckshotRoomServer(
  httpServer: ViteDevServer['httpServer'] | PreviewServer['httpServer'] | http.Server,
): void {
  if (!httpServer) return;

  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 256 * 1024,
  });

  const rooms = new Map<string, BuckshotRoom>();
  const socketToRoom = new Map<
    AliveWebSocket,
    { room: BuckshotRoom; playerId: string; isSpectator: boolean }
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

  const publishRoomToLan = (room: BuckshotRoom) => {
    const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
    const modeTag = room.maxPlayers === 2 ? '1v1' : `${room.maxPlayers} Kişilik Masa`;
    lanDiscovery.upsertLocalRoom({
      game: 'buckshot',
      code: room.code,
      hostName: host?.name ?? 'Kurucu',
      playerCount: room.players.filter((p) => p.connected).length,
      maxPlayers: room.maxPlayers,
      inGame: room.inGame,
      label: `${modeTag} • ${room.roundsMode === 'bo3' ? '3 Tur' : 'Tek Tur'}`,
      hasPassword: Boolean(room.password),
      spectatorCount: room.spectators.length,
    });
  };

  const broadcastRoomsListToIdle = () => {
    const payload = {
      type: 'rooms_list',
      rooms: lanDiscovery.listRooms('buckshot'),
      localHost: lanDiscovery.getLocalHostAddress(),
    };
    wss.clients.forEach((client) => {
      const cws = client as AliveWebSocket;
      if (!socketToRoom.has(cws)) sendJson(cws, payload);
    });
  };

  const unsubLan = lanDiscovery.subscribe(broadcastRoomsListToIdle);

  const sendToRoom = (room: BuckshotRoom, payload: unknown, exceptId?: string) => {
    for (const p of room.players) {
      if (p.id !== exceptId) sendJson(p.ws, payload);
    }
    for (const s of room.spectators) {
      if (s.id !== exceptId) sendJson(s.ws, payload);
    }
  };

  const broadcastRoom = (room: BuckshotRoom) => {
    publishRoomToLan(room);
    sendToRoom(room, {
      type: 'room_state',
      room: serializeRoom(room),
      localHost: lanDiscovery.getLocalHostAddress(),
    });
  };

  const reassignSeats = (room: BuckshotRoom) => {
    room.players.forEach((p, idx) => {
      p.seat = Math.min(3, idx) as 0 | 1 | 2 | 3;
    });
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

    const wasInGame = room.inGame;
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
        sendJson(s.ws, { type: 'room_closed', message: 'Masadaki tüm oyuncular ayrıldı.' });
        socketToRoom.delete(s.ws);
      }
      rooms.delete(room.code);
      lanDiscovery.removeLocalRoom('buckshot', room.code);
      return;
    }

    if (room.hostId === playerId || (wasInGame && connected.length < 2)) {
      room.players = connected;
      reassignSeats(room);
      room.players[0].ready = true;
      room.hostId = room.players[0].id;
      room.inGame = false;
      room.rematchVotes = [];
      if (wasInGame) {
        sendToRoom(room, {
          type: 'opponent_left',
          message: 'Masadan oyuncu ayrıldı. Oda lobisine dönüldü.',
        });
      }
    } else if (!wasInGame) {
      reassignSeats(room);
    }
    broadcastRoom(room);
  };

  // 30s ping / 90s timeout standard heartbeat
  attachWsHeartbeat(wss, httpServer, (deadWs) => leaveCurrentRoom(deadWs, false), 30_000, 90_000);
  const reconnectPruneInterval = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      const before = room.players.length;
      room.players = room.players.filter(
        (p) => p.connected || !p.disconnectedAt || now - p.disconnectedAt < RECONNECT_GRACE_MS,
      );
      if (room.players.length !== before) {
        if (!room.inGame) reassignSeats(room);
        broadcastRoom(room);
      }
    }
  }, 15_000);

  httpServer.on('close', () => {
    clearInterval(reconnectPruneInterval);
    unsubLan();
  });

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = req.url ?? '';
    if (!url.startsWith('/ws/buckshot')) return;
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

    const playerId = `bp${nextPlayerSeq++}`;
    sendJson(ws, {
      type: 'welcome',
      playerId,
      localHost: lanDiscovery.getLocalHostAddress(),
      rooms: lanDiscovery.listRooms('buckshot'),
    });

    ws.on('message', (raw) => {
      ws.lastSeenAt = Date.now();
      const msg = parseClientMessage(raw, 256 * 1024);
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
          rooms: lanDiscovery.listRooms('buckshot'),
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
        const name = String(msg.name ?? 'OYUNCU 1').trim().slice(0, 16) || 'OYUNCU 1';
        const roundsMode = msg.roundsMode === 'single' ? 'single' : 'bo3';
        const rawMax = Number(msg.maxPlayers);
        const maxPlayers: 2 | 3 | 4 = rawMax === 3 ? 3 : rawMax === 4 ? 4 : 2;
        const turnTimerSec = Number(msg.turnTimerSec ?? 25) || 0;
        const room: BuckshotRoom = {
          code,
          hostId: playerId,
          roundsMode,
          maxPlayers,
          turnTimerSec,
          password: cleanPassword(msg.password),
          inGame: false,
          players: [{ id: playerId, name, seat: 0, ready: true, connected: true, wins: 0, ws }],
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
          const remote = lanDiscovery.findRemoteRoomByCode('buckshot', code);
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
            'Masa bulunamadı. Açık Masalar listesini kullanın veya Kurucu IP/URL adresini girin.',
          );
          return;
        }
        if (room.password && cleanPassword(msg.password) !== room.password) {
          sendProtocolError((p) => sendJson(ws, p), 'WRONG_PASSWORD', 'Masa şifresi hatalı!');
          return;
        }

        const name = String(msg.name ?? `OYUNCU ${room.players.length + 1}`).trim().slice(0, 16) || 'OYUNCU';

        if (asSpectator) {
          leaveCurrentRoom(ws, true);
          room.spectators.push({ id: playerId, name, ws });
          socketToRoom.set(ws, { room, playerId, isSpectator: true });
          sendJson(ws, { type: 'spectator_joined', room: serializeRoom(room) });
          broadcastRoom(room);
          if (room.inGame) {
            sendJson(ws, { type: 'match_start', room: serializeRoom(room), spectator: true });
            const host = room.players.find((p) => p.id === room.hostId && p.connected);
            if (host) {
              sendJson(host.ws, { type: 'request_sync', targetPlayerId: '__SPECTATORS__' });
            }
          }
          return;
        }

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
            const host = room.players.find((p) => p.id === room.hostId && p.connected);
            if (host && host.id !== disc.id) {
              sendJson(host.ws, {
                type: 'request_sync',
                targetPlayerId: disc.id,
                seat: disc.seat,
              });
            }
            broadcastRoom(room);
            return;
          }
          sendProtocolError(
            (p) => sendJson(ws, p),
            'IN_GAME',
            'Bu masada düello devam ediyor — Seyirci olarak canlı izleyebilirsin!',
          );
          return;
        }

        if (room.players.length >= room.maxPlayers) {
          sendProtocolError(
            (p) => sendJson(ws, p),
            'ROOM_FULL',
            `Masa dolu (${room.players.length}/${room.maxPlayers} oyuncu).`,
          );
          return;
        }
        leaveCurrentRoom(ws, true);
        const seat = Math.min(3, room.players.length) as 0 | 1 | 2 | 3;
        room.players.push({ id: playerId, name, seat, ready: true, connected: true, wins: 0, ws });
        socketToRoom.set(ws, { room, playerId, isSpectator: false });
        broadcastRoom(room);
        return;
      }

      const ref = socketToRoom.get(ws);
      if (!ref) return;
      const { room, playerId: curId, isSpectator } = ref;

      if (type === 'leave_room') {
        leaveCurrentRoom(ws, true);
        sendJson(ws, {
          type: 'rooms_list',
          rooms: lanDiscovery.listRooms('buckshot'),
          localHost: lanDiscovery.getLocalHostAddress(),
        });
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
          'OYUNCU';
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
          'OYUNCU';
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
            sendJson(target.ws, { type: 'kicked', message: 'Masa kurucusu seni masadan çıkardı.' });
            socketToRoom.delete(target.ws);
          }
          room.players = room.players.filter((p) => p.id !== targetId);
          room.rematchVotes = room.rematchVotes.filter((id) => id !== targetId);
          if (!room.inGame) reassignSeats(room);
          broadcastRoom(room);
        }
        return;
      }

      if (type === 'update_member') {
        const member = room.players.find((p) => p.id === curId);
        if (!member) return;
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
        if (msg.roundsMode === 'bo3' || msg.roundsMode === 'single') room.roundsMode = msg.roundsMode;
        if (msg.maxPlayers === 2 || msg.maxPlayers === 3 || msg.maxPlayers === 4) {
          if (msg.maxPlayers >= room.players.length) room.maxPlayers = msg.maxPlayers;
        }
        if (typeof msg.turnTimerSec === 'number') room.turnTimerSec = Math.max(0, Math.min(90, msg.turnTimerSec));
        if (typeof msg.password === 'string') room.password = cleanPassword(msg.password);
        broadcastRoom(room);
        return;
      }

      if (type === 'start_match') {
        if (room.hostId !== curId || room.inGame) return;
        if (room.players.length < 2) {
          sendProtocolError((p) => sendJson(ws, p), 'MIN_PLAYERS', 'Düello başlatmak için masada en az 2 oyuncu olmalı!');
          return;
        }
        room.inGame = true;
        room.rematchVotes = [];
        publishRoomToLan(room);
        sendToRoom(room, { type: 'match_start', room: serializeRoom(room) });
        return;
      }

      if (type === 'match_end') {
        if (room.hostId !== curId) return;
        const winnerSeat = typeof msg.winnerSeat === 'number' ? msg.winnerSeat : -1;
        const winner = room.players.find((p) => p.seat === winnerSeat);
        if (winner) winner.wins += 1;
        room.rematchVotes = [];
        broadcastRoom(room);
        return;
      }

      if (type === 'rematch_vote') {
        if (!room.rematchVotes.includes(curId)) room.rematchVotes.push(curId);
        const connectedIds = room.players.filter((p) => p.connected).map((p) => p.id);
        if (connectedIds.length >= 2 && connectedIds.every((id) => room.rematchVotes.includes(id))) {
          room.inGame = true;
          room.rematchVotes = [];
          publishRoomToLan(room);
          sendToRoom(room, { type: 'match_start', room: serializeRoom(room), rematch: true });
        } else {
          broadcastRoom(room);
        }
        return;
      }

      if (type === 'return_lobby') {
        if (room.hostId !== curId) return;
        room.inGame = false;
        room.rematchVotes = [];
        broadcastRoom(room);
        return;
      }

      if (type === 'client_action') {
        if (!isSafeAction(msg.action, 16 * 1024)) {
          sendProtocolError((p) => sendJson(ws, p), 'INVALID_ACTION', 'Geçersiz oyuncu eylemi.');
          return;
        }
        const host = room.players.find((p) => p.id === room.hostId && p.connected);
        if (host && host.id !== curId) {
          sendJson(host.ws, { type: 'client_action', fromId: curId, action: msg.action });
        }
        return;
      }

      if (type === 'crate_ready') {
        const host = room.players.find((p) => p.id === room.hostId && p.connected);
        if (host && host.id !== curId) {
          sendJson(host.ws, { type: 'crate_ready', fromId: curId });
        }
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
        return;
      }

      if (type === 'host_view') {
        if (!isSafeAction(msg.view, 64 * 1024)) {
          sendProtocolError((p) => sendJson(ws, p), 'INVALID_ACTION', 'Geçersiz oyun görünümü.');
          return;
        }
        if (room.hostId !== curId) return;
        const targetId = typeof msg.targetPlayerId === 'string' ? msg.targetPlayerId : null;
        if (targetId === '__SPECTATORS__') {
          for (const s of room.spectators) sendJson(s.ws, { type: 'host_view', view: msg.view });
        } else if (targetId) {
          const targetP = room.players.find((p) => p.id === targetId);
          if (targetP) sendJson(targetP.ws, { type: 'host_view', view: msg.view });
        } else {
          for (const p of room.players) {
            if (p.id !== curId) sendJson(p.ws, { type: 'host_view', view: msg.view });
          }
          for (const s of room.spectators) sendJson(s.ws, { type: 'host_view', view: msg.view });
        }
      }
    });

    ws.on('close', () => leaveCurrentRoom(ws, false));
  });
}
