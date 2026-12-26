import type { IncomingMessage } from 'http';
import type { Socket } from 'net';
import type { Duplex } from 'stream';
import { WebSocketServer, WebSocket } from 'ws';
import { lanDiscovery } from './lanDiscovery.ts';
import {
  attachWsHeartbeat,
  cleanChatText,
  cleanPassword,
  createRateLimiter,
  isSafeAction,
  MAX_WS_CONNECTIONS,
  MAX_WS_ROOMS,
  parseClientMessage,
  sendProtocolError,
} from './mpCommon.ts';

interface AliveWs extends WebSocket {
  lastSeenAt?: number;
}

interface StrikeMember {
  id: string;
  name: string;
  team: 'ct' | 't';
  ready: boolean;
  connected: boolean;
  disconnectedAt?: number;
  ws: AliveWs | null;
}

interface StrikeRoom {
  code: string;
  hostId: string;
  password: string;
  inGame: boolean;
  settings: {
    mode: 'competitive' | 'wingman' | 'deathmatch';
    maxRounds: number;
    fillBots: boolean;
    botDifficulty: 'easy' | 'medium' | 'hard';
    maxPlayers: number;
  };
  players: StrikeMember[];
  spectators: Array<{ id: string; name: string; ws: AliveWs }>;
  rematchVotes: string[];
}

const MAX_BUFFER_BYTES = 16 * 1024;
const RECONNECT_GRACE_MS = 35_000;

function makeCode(rooms: Map<string, StrikeRoom>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    if (!rooms.has(code)) return code;
  }
  return `CS${Math.floor(10 + Math.random() * 89)}`;
}

function sendJson(ws: AliveWs | null, payload: unknown, droppable = false): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (droppable && ws.bufferedAmount > MAX_BUFFER_BYTES) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore
  }
}

function serializeRoom(room: StrikeRoom) {
  return {
    code: room.code,
    hostId: room.hostId,
    hasPassword: room.password.length > 0,
    inGame: room.inGame,
    settings: room.settings,
    spectatorCount: room.spectators.length,
    rematchVotes: room.rematchVotes,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      team: p.team,
      ready: p.ready,
      connected: p.connected,
    })),
  };
}

export function attachSunStrikeRoomServer(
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

  const rooms = new Map<string, StrikeRoom>();
  const wsMeta = new Map<AliveWs, { id: string; roomCode: string | null; isSpectator: boolean }>();
  const chatLimiter = createRateLimiter(8, 5000);
  const roomActionLimiter = createRateLimiter(6, 10_000);
  const rtcLimiter = createRateLimiter(40, 10_000);
  let nextSeq = 1;

  const syncPort = () => {
    const addr = httpServer.address?.();
    if (addr && typeof addr === 'object' && typeof addr.port === 'number' && addr.port > 0) {
      lanDiscovery.setHttpPort(addr.port);
    }
  };

  const publishRoom = (room: StrikeRoom) => {
    const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
    const modeTag =
      room.settings.mode === 'wingman'
        ? '2v2 Wingman'
        : room.settings.mode === 'deathmatch'
          ? 'Ölüm Maçı'
          : '5v5 Rekabetçi';
    lanDiscovery.upsertLocalRoom({
      game: 'strike',
      code: room.code,
      hostName: host?.name ?? 'Host',
      playerCount: room.players.filter((p) => p.connected).length,
      maxPlayers: room.settings.maxPlayers,
      inGame: room.inGame,
      label: `Dust II • ${modeTag}`,
      hasPassword: room.password.length > 0,
      spectatorCount: room.spectators.length,
    });
  };

  const broadcastRoom = (room: StrikeRoom, payload: unknown) => {
    const raw = JSON.stringify(payload);
    for (const p of room.players) {
      if (p.ws && p.ws.readyState === WebSocket.OPEN) {
        try {
          p.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
    for (const s of room.spectators) {
      if (s.ws.readyState === WebSocket.OPEN) {
        try {
          s.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
  };

  const broadcastRoomsList = () => {
    const list = lanDiscovery.listRooms('strike');
    const hostAddr = lanDiscovery.getLocalHostAddress();
    const raw = JSON.stringify({ type: 'rooms_list', rooms: list, localHost: hostAddr });
    for (const ws of wss.clients) {
      const meta = wsMeta.get(ws as AliveWs);
      if (meta && !meta.roomCode && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
  };

  // Reconnect grace pruner (heartbeat ping/pong handled by attachWsHeartbeat below)
  const timer = setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [code, room] of rooms.entries()) {
      const before = room.players.length;
      room.players = room.players.filter(
        (p) => p.connected || !p.disconnectedAt || now - p.disconnectedAt < RECONNECT_GRACE_MS,
      );
      if (room.players.length !== before) {
        changed = true;
        if (room.players.length === 0) {
          rooms.delete(code);
          lanDiscovery.removeLocalRoom('strike', code);
        } else {
          if (!room.players.some((p) => p.id === room.hostId && p.connected)) {
            room.hostId = (room.players.find((p) => p.connected) ?? room.players[0]).id;
          }
          publishRoom(room);
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        }
      }
    }
    if (changed) broadcastRoomsList();
  }, 15_000);
  if (typeof timer.unref === 'function') timer.unref();

  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname !== '/ws/strike') return;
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
    wss.handleUpgrade(req, socket as Socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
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
      publishRoom(room);
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
      broadcastRoomsList();
      return;
    }

    const member = room.players.find((p) => p.id === meta.id);
    if (!member) return;

    if (!explicit && room.inGame) {
      member.connected = false;
      member.ws = null;
      member.disconnectedAt = Date.now();
      if (room.hostId === member.id) {
        const nextHost = room.players.find((p) => p.connected && p.id !== member.id);
        if (nextHost) room.hostId = nextHost.id;
      }
      publishRoom(room);
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
      return;
    }

    room.players = room.players.filter((p) => p.id !== meta.id);
    if (room.players.length === 0) {
      rooms.delete(room.code);
      lanDiscovery.removeLocalRoom('strike', room.code);
    } else {
      if (room.hostId === meta.id) {
        room.hostId = (room.players.find((p) => p.connected) ?? room.players[0]).id;
      }
      publishRoom(room);
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
    }
    broadcastRoomsList();
  };

  attachWsHeartbeat(
    wss,
    httpServer as { on: (event: string, listener: (...args: unknown[]) => void) => void },
    (deadWs) => leaveRoom(deadWs as AliveWs, false),
    30_000,
    90_000,
  );
  (httpServer as { on: (event: string, listener: (...args: unknown[]) => void) => void }).on('close', () => {
    clearInterval(timer);
  });

  wss.on('connection', (rawWs) => {
    const ws = rawWs as AliveWs;
    ws.lastSeenAt = Date.now();
    ws.on('pong', () => {
      ws.lastSeenAt = Date.now();
    });

    const id = `cs_${nextSeq++}_${Math.random().toString(36).slice(2, 6)}`;
    wsMeta.set(ws, { id, roomCode: null, isSpectator: false });
    syncPort();

    sendJson(ws, {
      type: 'welcome',
      playerId: id,
      localHost: lanDiscovery.getLocalHostAddress(),
      rooms: lanDiscovery.listRooms('strike'),
    });

    ws.on('message', (raw) => {
      ws.lastSeenAt = Date.now();
      const meta = wsMeta.get(ws);
      if (!meta) return;

      // Zero-copy fast relay for host_state (skips JSON.parse + JSON.stringify on 0.1-vCPU hosts!)
      const rawStr = typeof raw === 'string' ? raw : raw.toString('utf8');
      if (rawStr.length <= 160 * 1024 && rawStr.startsWith('{"type":"host_state"')) {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (room && room.hostId === meta.id) {
          for (const p of room.players) {
            if (p.id !== meta.id && p.ws && p.ws.readyState === WebSocket.OPEN && p.ws.bufferedAmount <= MAX_BUFFER_BYTES) {
              try {
                p.ws.send(rawStr);
              } catch {
                // ignore
              }
            }
          }
          for (const s of room.spectators) {
            if (s.ws.readyState === WebSocket.OPEN && s.ws.bufferedAmount <= MAX_BUFFER_BYTES) {
              try {
                s.ws.send(rawStr);
              } catch {
                // ignore
              }
            }
          }
        }
        return;
      }

      const msg = parseClientMessage(raw, 512 * 1024);
      if (!msg) {
        sendProtocolError((p) => sendJson(ws, p), 'INVALID_MESSAGE', 'Geçersiz mesaj.');
        return;
      }
      const type = String(msg.type ?? '');

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', t: msg.t });
        return;
      }
      if (type === 'list_rooms') {
        sendJson(ws, {
          type: 'rooms_list',
          rooms: lanDiscovery.listRooms('strike'),
          localHost: lanDiscovery.getLocalHostAddress(),
        });
        return;
      }
      if (type === 'create_room') {
        if (!roomActionLimiter.allow(meta.id)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMITED', 'Çok fazla oda isteği. Lütfen biraz bekle.');
          return;
        }
        if (rooms.size >= MAX_WS_ROOMS) {
          sendProtocolError((p) => sendJson(ws, p), 'SERVER_FULL', 'Sunucuda maksimum oda sınırına ulaşıldı.');
          return;
        }
        leaveRoom(ws, true);
        const code = makeCode(rooms);
        const name = String(msg.name || 'Operatör').trim().slice(0, 18) || 'Operatör';
        const team: 'ct' | 't' = msg.team === 't' ? 't' : 'ct';
        const rawSet = (msg.settings ?? {}) as Partial<StrikeRoom['settings']>;
        const mode =
          rawSet.mode === 'wingman' || rawSet.mode === 'deathmatch' ? rawSet.mode : 'competitive';
        const room: StrikeRoom = {
          code,
          hostId: meta.id,
          password: cleanPassword(msg.password),
          inGame: false,
          settings: {
            mode,
            maxRounds: Math.max(6, Math.min(24, Number(rawSet.maxRounds) || 12)),
            fillBots: rawSet.fillBots !== false,
            botDifficulty:
              rawSet.botDifficulty === 'easy' || rawSet.botDifficulty === 'hard'
                ? rawSet.botDifficulty
                : 'medium',
            maxPlayers: mode === 'wingman' ? 4 : 10,
          },
          players: [{ id: meta.id, name, team, ready: true, connected: true, ws }],
          spectators: [],
          rematchVotes: [],
        };
        rooms.set(code, room);
        meta.roomCode = code;
        meta.isSpectator = false;
        publishRoom(room);
        sendJson(ws, { type: 'room_state', room: serializeRoom(room) });
        broadcastRoomsList();
        return;
      }

      if (type === 'join_room' || type === 'join_spectator') {
        if (!roomActionLimiter.allow(meta.id)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMITED', 'Çok fazla katılım isteği. Lütfen biraz bekle.');
          return;
        }
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendProtocolError((p) => sendJson(ws, p), 'ROOM_NOT_FOUND', `Oda bulunamadı (${code}).`);
          return;
        }
        if (room.password && cleanPassword(msg.password) !== room.password) {
          sendProtocolError((p) => sendJson(ws, p), 'WRONG_PASSWORD', 'Oda şifresi hatalı.');
          return;
        }
        leaveRoom(ws, true);
        const name = String(msg.name || 'Operatör').trim().slice(0, 18) || 'Operatör';
        if (type === 'join_spectator') {
          room.spectators.push({ id: meta.id, name, ws });
          meta.roomCode = code;
          meta.isSpectator = true;
          publishRoom(room);
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
          if (room.inGame) {
            sendJson(ws, { type: 'match_start', room: serializeRoom(room), spectator: true });
          }
          return;
        }
        if (room.players.length >= room.settings.maxPlayers) {
          sendProtocolError((p) => sendJson(ws, p), 'ROOM_FULL', 'Oda dolu.');
          return;
        }
        const ctCount = room.players.filter((p) => p.team === 'ct').length;
        const tCount = room.players.filter((p) => p.team === 't').length;
        const autoTeam: 'ct' | 't' = ctCount <= tCount ? 'ct' : 't';
        room.players.push({ id: meta.id, name, team: autoTeam, ready: false, connected: true, ws });
        meta.roomCode = code;
        meta.isSpectator = false;
        publishRoom(room);
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        broadcastRoomsList();
        if (room.inGame) {
          sendJson(ws, { type: 'match_start', room: serializeRoom(room), spectator: false });
        }
        return;
      }

      if (type === 'leave_room') {
        leaveRoom(ws, true);
        return;
      }

      const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
      if (!room) return;

      if (type === 'update_member') {
        const m = room.players.find((p) => p.id === meta.id);
        if (!m) return;
        if (typeof msg.name === 'string' && msg.name.trim()) m.name = msg.name.trim().slice(0, 18);
        if (msg.team === 'ct' || msg.team === 't') m.team = msg.team;
        if (typeof msg.ready === 'boolean') m.ready = msg.ready;
        publishRoom(room);
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        return;
      }

      if (type === 'update_settings') {
        if (room.hostId !== meta.id) return;
        const rawSet = (msg.settings ?? {}) as Partial<StrikeRoom['settings']>;
        if (rawSet.mode === 'competitive' || rawSet.mode === 'wingman' || rawSet.mode === 'deathmatch') {
          room.settings.mode = rawSet.mode;
          room.settings.maxPlayers = rawSet.mode === 'wingman' ? 4 : 10;
        }
        if (typeof rawSet.maxRounds === 'number') {
          room.settings.maxRounds = Math.max(6, Math.min(24, rawSet.maxRounds));
        }
        if (typeof rawSet.fillBots === 'boolean') room.settings.fillBots = rawSet.fillBots;
        if (rawSet.botDifficulty === 'easy' || rawSet.botDifficulty === 'medium' || rawSet.botDifficulty === 'hard') {
          room.settings.botDifficulty = rawSet.botDifficulty;
        }
        publishRoom(room);
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        broadcastRoomsList();
        return;
      }

      if (type === 'chat') {
        if (!chatLimiter.allow(meta.id)) return;
        const text = cleanChatText(msg.text);
        if (!text) return;
        const sender = room.players.find((p) => p.id === meta.id);
        broadcastRoom(room, {
          type: 'chat',
          id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          fromId: meta.id,
          fromName: sender?.name ?? 'İzleyici',
          text,
          ts: Date.now(),
        });
        return;
      }

      if (type === 'start_match') {
        if (room.hostId !== meta.id) return;
        room.inGame = true;
        room.rematchVotes = [];
        publishRoom(room);
        const snap = serializeRoom(room);
        for (const p of room.players) {
          sendJson(p.ws, { type: 'match_start', room: snap, spectator: false });
        }
        for (const s of room.spectators) {
          sendJson(s.ws, { type: 'match_start', room: snap, spectator: true });
        }
        broadcastRoomsList();
        return;
      }

      if (type === 'return_lobby') {
        if (room.hostId !== meta.id) return;
        room.inGame = false;
        publishRoom(room);
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        broadcastRoomsList();
        return;
      }

      if (type === 'client_input') {
        if (!isSafeAction(msg.input, 8 * 1024)) return;
        const host = room.players.find((p) => p.id === room.hostId);
        if (host && host.id !== meta.id) {
          sendJson(host.ws, { type: 'client_input', fromId: meta.id, input: msg.input }, true);
        }
        return;
      }

      // Lightweight WebRTC P2P signaling relay (Essential Mod style direct PC-to-PC!)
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

      if (type === 'host_state') {
        if (room.hostId !== meta.id) return;
        let serialized: string;
        try {
          serialized = JSON.stringify({ type: 'host_state', state: msg.state });
        } catch {
          return;
        }
        for (const p of room.players) {
          if (p.id !== meta.id && p.ws && p.ws.readyState === WebSocket.OPEN && p.ws.bufferedAmount <= MAX_BUFFER_BYTES) {
            try {
              p.ws.send(serialized);
            } catch {
              // ignore
            }
          }
        }
        for (const s of room.spectators) {
          if (s.ws.readyState === WebSocket.OPEN && s.ws.bufferedAmount <= MAX_BUFFER_BYTES) {
            try {
              s.ws.send(serialized);
            } catch {
              // ignore
            }
          }
        }
      }
    });

    ws.on('close', () => leaveRoom(ws, false));
    ws.on('error', () => leaveRoom(ws, false));
  });
}
