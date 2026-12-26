import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import type { Socket } from 'net';
import { WebSocketServer, WebSocket } from 'ws';
import { lanDiscovery } from './lanDiscovery';
import {
  MAX_WS_CONNECTIONS,
  MAX_WS_ROOMS,
  attachWsHeartbeat,
  cleanChatText,
  cleanEmote,
  cleanPassword,
  createRateLimiter,
  createReconnectToken,
  isSafeAction,
  parseClientMessage,
  sendProtocolError,
} from './mpCommon';

interface AliveWs extends WebSocket {
  lastSeenAt?: number;
}

interface MonopolyMember {
  id: string;
  name: string;
  token: string;
  color: string;
  ready: boolean;
  connected: boolean;
  disconnectedAt?: number;
  reconnectToken: string;
  ws: AliveWs | null;
}

interface MonopolySpectator {
  id: string;
  name: string;
  ws: AliveWs;
}

interface MonopolyRoom {
  code: string;
  hostId: string;
  password: string;
  maxPlayers: number;
  rules: Record<string, unknown>;
  inGame: boolean;
  players: MonopolyMember[];
  spectators: MonopolySpectator[];
  rematchVotes: string[];
}

const RECONNECT_GRACE_MS = 60_000;

function makeCode(existing: Map<string, MonopolyRoom>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 40; i++) {
    let code = '';
    for (let j = 0; j < 4; j++) code += chars[Math.floor(Math.random() * chars.length)];
    if (!existing.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

function sendJson(ws: AliveWs | null, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore
  }
}

function serializeRoom(room: MonopolyRoom) {
  return {
    code: room.code,
    hostId: room.hostId,
    hasPassword: room.password.length > 0,
    maxPlayers: room.maxPlayers,
    rules: room.rules,
    inGame: room.inGame,
    spectatorCount: room.spectators.length,
    rematchVotes: room.rematchVotes,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      token: p.token,
      color: p.color,
      ready: p.ready,
      connected: p.connected,
    })),
  };
}

function broadcastRoom(room: MonopolyRoom, payload: unknown): void {
  const str = JSON.stringify(payload);
  for (const p of room.players) {
    if (p.ws && p.ws.readyState === WebSocket.OPEN) {
      try {
        p.ws.send(str);
      } catch {
        // ignore
      }
    }
  }
  for (const s of room.spectators) {
    if (s.ws.readyState === WebSocket.OPEN) {
      try {
        s.ws.send(str);
      } catch {
        // ignore
      }
    }
  }
}

export function attachMonopolyRoomServer(
  httpServer: {
    on: (
      event: string,
      listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void,
    ) => void;
    address?: () => string | { port: number } | null;
  } | null,
): void {
  if (!httpServer) return;
  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 512 * 1024,
  });
  const rooms = new Map<string, MonopolyRoom>();
  const wsMeta = new Map<AliveWs, { id: string; roomCode: string | null; isSpectator: boolean }>();
  const chatLimiter = createRateLimiter(8, 5000);
  const roomActionLimiter = createRateLimiter(12, 10_000);
  const emoteLimiter = createRateLimiter(10, 5000);
  const rtcLimiter = createRateLimiter(80, 10_000);
  let seq = 1;

  const syncPort = () => {
    const addr = httpServer.address?.();
    if (addr && typeof addr === 'object' && typeof addr.port === 'number' && addr.port > 0) {
      lanDiscovery.setHttpPort(addr.port);
    }
  };
  lanDiscovery.start();

  const publish = (room: MonopolyRoom) => {
    syncPort();
    const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
    lanDiscovery.upsertLocalRoom({
      game: 'monopoly',
      code: room.code,
      hostName: host?.name || 'Başkan',
      playerCount: room.players.filter((p) => p.connected).length,
      maxPlayers: room.maxPlayers,
      inGame: room.inGame,
      label: room.rules.boardId === 'world' ? 'Dünya Metropolleri' : 'Türkiye Turu',
      hasPassword: Boolean(room.password),
      spectatorCount: room.spectators.length,
    });
  };

  const broadcastList = () => {
    syncPort();
    const payload = JSON.stringify({
      type: 'rooms_list',
      localHost: lanDiscovery.getLocalHostAddress(),
      rooms: lanDiscovery.listRooms('monopoly'),
    });
    for (const [sock, m] of wsMeta.entries()) {
      if (!m.roomCode && sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(payload);
        } catch {
          // ignore
        }
      }
    }
  };

  setInterval(() => {
    const now = Date.now();
    for (const ws of wss.clients) {
      const sock = ws as AliveWs;
      if (sock.lastSeenAt && now - sock.lastSeenAt > 90_000) {
        try {
          sock.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      if (sock.readyState === WebSocket.OPEN) {
        try {
          sock.ping();
        } catch {
          // ignore
        }
      }
    }
    for (const [code, room] of rooms.entries()) {
      const before = room.players.length;
      room.players = room.players.filter(
        (p) => p.connected || !p.disconnectedAt || now - p.disconnectedAt < RECONNECT_GRACE_MS,
      );
      if (room.players.length !== before) {
        if (room.players.length === 0) {
          rooms.delete(code);
          lanDiscovery.removeLocalRoom('monopoly', code);
        } else {
          if (!room.players.some((p) => p.id === room.hostId && p.connected)) {
            const next = room.players.find((p) => p.connected) ?? room.players[0];
            room.hostId = next.id;
          }
          publish(room);
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        }
      }
    }
  }, 15_000);

  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname !== '/ws/monopoly') return;
    if (wss.clients.size >= MAX_WS_CONNECTIONS) {
      try {
        socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
        socket.destroy();
      } catch {
        // ignore
      }
      return;
    }
    try {
      (socket as Socket).setNoDelay?.(true);
    } catch {
      // ignore
    }
    wss.handleUpgrade(req, socket as Socket, head, (ws) => wss.emit('connection', ws, req));
  });

  const leaveRoom = (ws: AliveWs, explicit = false) => {
    const meta = wsMeta.get(ws);
    if (!meta || !meta.roomCode) return;
    const room = rooms.get(meta.roomCode);
    meta.roomCode = null;
    if (!room) return;

    if (meta.isSpectator) {
      room.spectators = room.spectators.filter((s) => s.id !== meta.id);
      meta.isSpectator = false;
      publish(room);
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
      broadcastList();
      return;
    }

    const member = room.players.find((p) => p.id === meta.id);
    if (!member) return;

    if (!explicit && room.inGame) {
      member.connected = false;
      member.ws = null;
      member.disconnectedAt = Date.now();
      if (room.hostId === member.id) {
        const next = room.players.find((p) => p.connected && p.id !== member.id);
        if (next) {
          room.hostId = next.id;
          broadcastRoom(room, {
            type: 'host_migrated',
            newHostId: next.id,
            newHostName: next.name,
            room: serializeRoom(room),
          });
        }
      }
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
      return;
    }

    room.players = room.players.filter((p) => p.id !== meta.id);
    if (room.players.length === 0) {
      rooms.delete(room.code);
      lanDiscovery.removeLocalRoom('monopoly', room.code);
    } else {
      if (room.hostId === meta.id) {
        room.hostId = (room.players.find((p) => p.connected) ?? room.players[0]).id;
      }
      publish(room);
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
    }
    broadcastList();
  };

  attachWsHeartbeat(
    wss,
    httpServer as unknown as { on: (e: string, l: (...a: any[]) => void) => void },
    (deadWs) => leaveRoom(deadWs, false),
    30_000,
    90_000,
  );

  wss.on('connection', (rawWs) => {
    const ws = rawWs as AliveWs;
    ws.lastSeenAt = Date.now();
    ws.on('pong', () => {
      ws.lastSeenAt = Date.now();
    });
    const id = `mn_${seq++}_${Math.random().toString(36).slice(2, 6)}`;
    wsMeta.set(ws, { id, roomCode: null, isSpectator: false });
    syncPort();

    sendJson(ws, {
      type: 'welcome',
      playerId: id,
      localHost: lanDiscovery.getLocalHostAddress(),
      rooms: lanDiscovery.listRooms('monopoly'),
    });

    ws.on('message', (raw) => {
      ws.lastSeenAt = Date.now();
      const msg = parseClientMessage(raw, 512 * 1024);
      if (!msg) return;
      const meta = wsMeta.get(ws);
      if (!meta) return;
      const type = String(msg.type);

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', t: msg.t });
        return;
      }
      if (type === 'list_rooms') {
        syncPort();
        sendJson(ws, {
          type: 'rooms_list',
          localHost: lanDiscovery.getLocalHostAddress(),
          rooms: lanDiscovery.listRooms('monopoly'),
        });
        return;
      }

      if (type === 'create_room') {
        if (!roomActionLimiter.allow(meta.id)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı oda işlemi yapıyorsun.');
          return;
        }
        if (rooms.size >= MAX_WS_ROOMS) {
          sendProtocolError((p) => sendJson(ws, p), 'SERVER_FULL', 'Sunucu maksimum oda kapasitesine ulaştı.');
          return;
        }
        leaveRoom(ws, true);
        const code = makeCode(rooms);
        const tok = createReconnectToken();
        const room: MonopolyRoom = {
          code,
          hostId: meta.id,
          password: cleanPassword(msg.password),
          maxPlayers: Math.max(2, Math.min(6, Number(msg.maxPlayers) || 4)),
          rules: (msg.rules && typeof msg.rules === 'object' ? msg.rules : { boardId: 'turkey', startingCash: 1500, freeParkingPot: true, doubleGoSalary: false, quickStart: false, turnTimerSec: 0 }) as Record<string, unknown>,
          inGame: false,
          players: [
            {
              id: meta.id,
              name: String(msg.name || 'Başkan').trim().slice(0, 18) || 'Başkan',
              token: String(msg.token || 'crown'),
              color: String(msg.color || '#10b981'),
              ready: true,
              connected: true,
              reconnectToken: tok,
              ws,
            },
          ],
          spectators: [],
          rematchVotes: [],
        };
        rooms.set(code, room);
        meta.roomCode = code;
        meta.isSpectator = false;
        publish(room);
        sendJson(ws, { type: 'session_token', roomCode: code, playerId: meta.id, token: tok });
        sendJson(ws, { type: 'room_state', room: serializeRoom(room) });
        broadcastList();
        return;
      }

      if (type === 'resume_session') {
        const code = String(msg.code || '').trim().toUpperCase();
        const pid = String(msg.playerId || '').trim();
        const tok = String(msg.token || '').trim();
        const room = rooms.get(code);
        const target = room?.players.find((p) => p.id === pid && p.reconnectToken === tok);
        if (!room || !target) {
          sendProtocolError((p) => sendJson(ws, p), 'SESSION_EXPIRED', 'Oturum süresi doldu.');
          return;
        }
        target.connected = true;
        target.ws = ws;
        target.disconnectedAt = undefined;
        meta.id = target.id;
        meta.roomCode = code;
        meta.isSpectator = false;
        sendJson(ws, { type: 'welcome', playerId: target.id });
        sendJson(ws, { type: 'session_token', roomCode: code, playerId: target.id, token: tok });
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        if (room.inGame) {
          sendJson(ws, { type: 'match_start', room: serializeRoom(room), reconnect: true });
        }
        return;
      }

      if (type === 'join_room' || type === 'join_spectator') {
        if (!roomActionLimiter.allow(meta.id)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı katılım denemesi yapıyorsun.');
          return;
        }
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendProtocolError((p) => sendJson(ws, p), 'ROOM_NOT_FOUND', 'Oda bulunamadı.');
          return;
        }
        if (room.password && room.password !== cleanPassword(msg.password)) {
          sendProtocolError((p) => sendJson(ws, p), 'WRONG_PASSWORD', 'Oda şifresi yanlış.');
          return;
        }
        leaveRoom(ws, true);
        const name = String(msg.name || 'Oyuncu').trim().slice(0, 18) || 'Oyuncu';
        if (type === 'join_spectator') {
          room.spectators.push({ id: meta.id, name, ws });
          meta.roomCode = code;
          meta.isSpectator = true;
          publish(room);
          sendJson(ws, { type: 'spectator_joined', room: serializeRoom(room) });
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
          return;
        }
        if (room.inGame || room.players.length >= room.maxPlayers) {
          sendProtocolError((p) => sendJson(ws, p), 'ROOM_FULL', 'Oda dolu veya maç başlamış.');
          return;
        }
        const tok = createReconnectToken();
        room.players.push({
          id: meta.id,
          name,
          token: String(msg.token || 'car'),
          color: String(msg.color || '#eab308'),
          ready: false,
          connected: true,
          reconnectToken: tok,
          ws,
        });
        meta.roomCode = code;
        meta.isSpectator = false;
        publish(room);
        sendJson(ws, { type: 'session_token', roomCode: code, playerId: meta.id, token: tok });
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        broadcastList();
        return;
      }

      if (type === 'leave_room') {
        leaveRoom(ws, true);
        return;
      }

      const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
      if (!room) return;

      if (type === 'chat') {
        if (!chatLimiter.allow(meta.id)) return;
        const text = cleanChatText(msg.text);
        if (!text) return;
        const sender =
          room.players.find((p) => p.id === meta.id) ??
          room.spectators.find((s) => s.id === meta.id);
        broadcastRoom(room, {
          type: 'chat',
          id: `mc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          fromId: meta.id,
          fromName: sender?.name || 'Oyuncu',
          text,
          ts: Date.now(),
        });
        return;
      }

      if (type === 'emote') {
        if (!emoteLimiter.allow(meta.id)) return;
        const emote = cleanEmote(msg.emote);
        if (!emote) return;
        const sender = room.players.find((p) => p.id === meta.id);
        broadcastRoom(room, {
          type: 'emote',
          fromId: meta.id,
          fromName: sender?.name || 'Oyuncu',
          emote,
          ts: Date.now(),
        });
        return;
      }

      if (meta.isSpectator) return;

      if (type === 'update_member') {
        const me = room.players.find((p) => p.id === meta.id);
        if (!me) return;
        if (typeof msg.name === 'string' && msg.name.trim()) me.name = msg.name.trim().slice(0, 18);
        if (typeof msg.token === 'string') me.token = msg.token;
        if (typeof msg.color === 'string') me.color = msg.color;
        if (typeof msg.ready === 'boolean') me.ready = msg.ready;
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        return;
      }

      if (type === 'update_settings' && room.hostId === meta.id && !room.inGame) {
        if (msg.rules && typeof msg.rules === 'object') {
          room.rules = { ...room.rules, ...(msg.rules as Record<string, unknown>) };
        }
        if (typeof msg.password === 'string') room.password = cleanPassword(msg.password);
        publish(room);
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        return;
      }

      if (type === 'start_match' && room.hostId === meta.id) {
        room.inGame = true;
        room.rematchVotes = [];
        publish(room);
        const snap = serializeRoom(room);
        for (const p of room.players) sendJson(p.ws, { type: 'match_start', room: snap, spectator: false });
        for (const s of room.spectators) sendJson(s.ws, { type: 'match_start', room: snap, spectator: true });
        broadcastList();
        return;
      }

      if (type === 'return_lobby' && room.hostId === meta.id) {
        room.inGame = false;
        room.rematchVotes = [];
        publish(room);
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        broadcastList();
        return;
      }

      if (type === 'client_action' && isSafeAction(msg.action, 64 * 1024)) {
        const host = room.players.find((p) => p.id === room.hostId);
        if (host && host.id !== meta.id) {
          sendJson(host.ws, { type: 'client_action', fromId: meta.id, action: msg.action });
        }
        return;
      }

      if (type === 'rtc_signal' && typeof msg.toId === 'string' && msg.signal) {
        if (!rtcLimiter.allow(meta.id)) return;
        const target =
          room.players.find((p) => p.id === msg.toId) ??
          room.spectators.find((s) => s.id === msg.toId);
        if (target && target.ws && target.id !== meta.id) {
          sendJson(target.ws, { type: 'rtc_signal', fromId: meta.id, signal: msg.signal });
        }
        return;
      }

      if (type === 'host_state' && room.hostId === meta.id) {
        const payload = { type: 'host_state', state: msg.state };
        for (const p of room.players) {
          if (p.id !== meta.id) sendJson(p.ws, payload);
        }
        for (const s of room.spectators) sendJson(s.ws, payload);
      }
    });

    ws.on('close', () => {
      const m = wsMeta.get(ws);
      if (m) chatLimiter.clear(m.id);
      leaveRoom(ws, false);
      wsMeta.delete(ws);
    });
  });
}
