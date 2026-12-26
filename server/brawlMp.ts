import type { IncomingMessage, Server as HttpServer } from 'http';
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

interface BrawlMember {
  id: string;
  name: string;
  brawlerId: string;
  team: 'blue' | 'red';
  ready: boolean;
  connected: boolean;
  disconnectedAt?: number;
  reconnectToken: string;
  botTakeoverTimer?: ReturnType<typeof setTimeout>;
  ws: AliveWs | null;
}

interface BrawlSpectator {
  id: string;
  name: string;
  ws: AliveWs;
}

interface BrawlRoom {
  code: string;
  hostId: string;
  mode: 'showdown' | 'gem_grab' | 'brawl_ball' | 'knockout' | 'heist';
  botDifficulty: 'easy' | 'normal' | 'hard';
  password: string;
  inGame: boolean;
  players: BrawlMember[];
  spectators: BrawlSpectator[];
  rematchVotes: string[];
}

const MAX_BUFFER_BYTES = 48 * 1024;
const RECONNECT_GRACE_MS = 60_000;

function sendJson(ws: AliveWs | null, payload: unknown, dropIfBusy = false): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (dropIfBusy && ws.bufferedAmount > MAX_BUFFER_BYTES) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore
  }
}

function makeCode(rooms: Map<string, BrawlRoom>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 40; i++) {
    let c = '';
    for (let k = 0; k < 4; k++) c += chars[Math.floor(Math.random() * chars.length)];
    if (!rooms.has(c)) return c;
  }
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

function serializeRoom(r: BrawlRoom) {
  return {
    code: r.code,
    hostId: r.hostId,
    mode: r.mode,
    botDifficulty: r.botDifficulty,
    hasPassword: Boolean(r.password),
    inGame: r.inGame,
    spectatorCount: r.spectators.length,
    rematchVotes: [...r.rematchVotes],
    players: r.players.map((p) => ({
      id: p.id,
      name: p.name,
      brawlerId: p.brawlerId,
      team: p.team,
      ready: p.ready,
      connected: p.connected,
    })),
  };
}

export function attachBrawlRoomServer(httpServer: HttpServer | null | undefined): void {
  if (!httpServer) return;

  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 512 * 1024,
  });

  lanDiscovery.start();
  const syncPort = () => {
    const addr = httpServer.address();
    if (addr && typeof addr === 'object' && addr.port) {
      lanDiscovery.setHttpPort(addr.port);
    }
  };
  syncPort();
  httpServer.on('listening', syncPort);

  const rooms = new Map<string, BrawlRoom>();
  const wsMeta = new Map<
    AliveWs,
    { playerId: string; roomCode: string | null; isSpectator: boolean }
  >();
  const chatLimiter = createRateLimiter(8, 5000);
  const roomActionLimiter = createRateLimiter(12, 10_000);
  const emoteLimiter = createRateLimiter(10, 5000);
  const rtcLimiter = createRateLimiter(80, 10_000);
  let nextId = 1;

  const modeLabel = (m: BrawlRoom['mode']) =>
    m === 'gem_grab'
      ? 'Elmas Kapmaca'
      : m === 'brawl_ball'
        ? 'Savaş Topu'
        : m === 'knockout'
          ? 'Nakavt'
          : m === 'heist'
            ? 'Soygun'
            : 'Hesaplaşma';

  const publishRoom = (room: BrawlRoom) => {
    const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
    lanDiscovery.upsertLocalRoom({
      game: 'brawl',
      code: room.code,
      hostName: host?.name ?? 'Savaşçı',
      playerCount: room.players.filter((p) => p.connected).length,
      maxPlayers: room.mode === 'showdown' ? 10 : 6,
      inGame: room.inGame,
      label: modeLabel(room.mode),
      hasPassword: Boolean(room.password),
      spectatorCount: room.spectators.length,
    });
  };

  const broadcastRoomsList = () => {
    const payload = {
      type: 'rooms_list',
      rooms: lanDiscovery.listRooms('brawl'),
      localHost: lanDiscovery.getLocalHostAddress(),
    };
    for (const [sock, m] of wsMeta.entries()) {
      if (!m.roomCode) sendJson(sock, payload, true);
    }
  };
  lanDiscovery.subscribe(broadcastRoomsList);

  const sendToRoom = (room: BrawlRoom, payload: unknown, exceptId?: string) => {
    for (const p of room.players) {
      if (p.id !== exceptId) sendJson(p.ws, payload);
    }
    for (const s of room.spectators) {
      if (s.id !== exceptId) sendJson(s.ws, payload);
    }
  };

  const broadcastRoom = (room: BrawlRoom) => {
    publishRoom(room);
    sendToRoom(room, { type: 'room_state', room: serializeRoom(room) });
  };

  const leaveRoom = (ws: AliveWs, explicitLeave = false) => {
    const meta = wsMeta.get(ws);
    if (!meta || !meta.roomCode) return;
    const room = rooms.get(meta.roomCode);
    meta.roomCode = null;
    const wasSpectator = meta.isSpectator;
    meta.isSpectator = false;
    if (!room) return;

    if (wasSpectator) {
      room.spectators = room.spectators.filter((s) => s.id !== meta.playerId);
      broadcastRoom(room);
      return;
    }

    const member = room.players.find((p) => p.id === meta.playerId);
    if (!member) return;

    if (!room.inGame || explicitLeave) {
      if (member.botTakeoverTimer) {
        clearTimeout(member.botTakeoverTimer);
        member.botTakeoverTimer = undefined;
      }
      room.players = room.players.filter((p) => p.id !== meta.playerId);
      room.rematchVotes = room.rematchVotes.filter((id) => id !== meta.playerId);
    } else {
      member.connected = false;
      member.disconnectedAt = Date.now();
      member.ws = null;
      if (member.botTakeoverTimer) clearTimeout(member.botTakeoverTimer);
      member.botTakeoverTimer = setTimeout(() => {
        member.botTakeoverTimer = undefined;
        if (!member.connected && room.inGame) {
          const host = room.players.find((p) => p.id === room.hostId && p.connected);
          if (host) {
            sendJson(host.ws, {
              type: 'player_bot_takeover',
              playerId: member.id,
              playerName: member.name,
              active: true,
            });
          }
        }
      }, 5000);
    }

    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) {
      for (const s of room.spectators) {
        sendJson(s.ws, { type: 'room_closed', message: 'Tüm oyuncular ayrıldığı için oda kapandı.' });
        const sm = wsMeta.get(s.ws);
        if (sm) {
          sm.roomCode = null;
          sm.isSpectator = false;
        }
      }
      rooms.delete(room.code);
      lanDiscovery.removeLocalRoom('brawl', room.code);
      return;
    }

    if (room.hostId === meta.playerId) {
      room.hostId = connected[0].id;
      room.inGame = false;
      room.rematchVotes = [];
      sendToRoom(room, { type: 'host_left', newHostId: room.hostId });
      sendToRoom(room, {
        type: 'host_migrated',
        newHostId: room.hostId,
        newHostName: connected[0].name,
        room: serializeRoom(room),
      });
    }
    broadcastRoom(room);
  };

  const reaper = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      const before = room.players.length;
      room.players = room.players.filter(
        (p) => p.connected || !p.disconnectedAt || now - p.disconnectedAt < RECONNECT_GRACE_MS,
      );
      if (room.players.length !== before) broadcastRoom(room);
    }
    for (const ws of wss.clients) {
      const s = ws as AliveWs;
      if (s.lastSeenAt && now - s.lastSeenAt > 90_000) {
        leaveRoom(s, false);
        try {
          s.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      if (s.readyState === WebSocket.OPEN) {
        try {
          s.ping();
        } catch {
          // ignore
        }
      }
    }
  }, 15_000);
  if (typeof reaper.unref === 'function') reaper.unref();

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const urlPath = (req.url ?? '').split('?')[0];
    if (urlPath !== '/ws/brawl') return;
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
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  attachWsHeartbeat(wss, httpServer, (deadWs) => leaveRoom(deadWs, false), 30_000, 90_000);

  wss.on('connection', (rawWs: WebSocket) => {
    const ws = rawWs as AliveWs;
    ws.lastSeenAt = Date.now();
    ws.on('pong', () => {
      ws.lastSeenAt = Date.now();
    });
    const playerId = `br${nextId++}`;
    wsMeta.set(ws, { playerId, roomCode: null, isSpectator: false });

    sendJson(ws, {
      type: 'welcome',
      playerId,
      rooms: lanDiscovery.listRooms('brawl'),
      localHost: lanDiscovery.getLocalHostAddress(),
    });

    ws.on('message', (raw) => {
      ws.lastSeenAt = Date.now();
      const msg = parseClientMessage(raw, 512 * 1024);
      if (!msg) {
        sendProtocolError((p) => sendJson(ws, p), 'INVALID_MESSAGE', 'Geçersiz veya çok büyük mesaj.');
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
          rooms: lanDiscovery.listRooms('brawl'),
          localHost: lanDiscovery.getLocalHostAddress(),
        });
        return;
      }

      const meta = wsMeta.get(ws);
      if (!meta) return;

      if (type === 'create_room') {
        if (!roomActionLimiter.allow(meta.playerId)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı oda işlemi yapıyorsun.');
          return;
        }
        if (rooms.size >= MAX_WS_ROOMS) {
          sendProtocolError((p) => sendJson(ws, p), 'SERVER_FULL', 'Sunucu maksimum oda kapasitesine ulaştı.');
          return;
        }
        leaveRoom(ws, true);
        const code = makeCode(rooms);
        const mode =
          msg.mode === 'gem_grab' ||
          msg.mode === 'brawl_ball' ||
          msg.mode === 'knockout' ||
          msg.mode === 'heist'
            ? msg.mode
            : 'showdown';
        const botDifficulty =
          msg.botDifficulty === 'easy' || msg.botDifficulty === 'hard' ? msg.botDifficulty : 'normal';
        const token = createReconnectToken();
        const room: BrawlRoom = {
          code,
          hostId: meta.playerId,
          mode,
          botDifficulty,
          password: cleanPassword(msg.password),
          inGame: false,
          players: [
            {
              id: meta.playerId,
              name: String(msg.name || 'Savaşçı').slice(0, 16),
              brawlerId: String(msg.brawlerId || 'roxy'),
              team: 'blue',
              ready: true,
              connected: true,
              reconnectToken: token,
              ws,
            },
          ],
          spectators: [],
          rematchVotes: [],
        };
        rooms.set(code, room);
        meta.roomCode = code;
        meta.isSpectator = false;
        sendJson(ws, { type: 'session_token', roomCode: code, playerId: meta.playerId, token });
        broadcastRoom(room);
        return;
      }

      if (type === 'resume_session') {
        const code = String(msg.code || '').trim().toUpperCase();
        const pid = String(msg.playerId || '').trim();
        const token = String(msg.token || '').trim();
        const room = rooms.get(code);
        const target = room?.players.find((p) => p.id === pid && p.reconnectToken === token);
        if (!room || !target) {
          sendProtocolError((p) => sendJson(ws, p), 'SESSION_EXPIRED', 'Oturum süresi doldu.');
          return;
        }
        if (target.botTakeoverTimer) {
          clearTimeout(target.botTakeoverTimer);
          target.botTakeoverTimer = undefined;
        }
        target.connected = true;
        target.ws = ws;
        target.disconnectedAt = undefined;
        meta.playerId = target.id;
        meta.roomCode = code;
        meta.isSpectator = false;
        sendJson(ws, { type: 'welcome', playerId: target.id, localHost: lanDiscovery.getLocalHostAddress() });
        sendJson(ws, { type: 'session_token', roomCode: code, playerId: target.id, token: target.reconnectToken });
        const host = room.players.find((p) => p.id === room.hostId && p.connected);
        if (host && host.id !== target.id) {
          sendJson(host.ws, {
            type: 'player_bot_takeover',
            playerId: target.id,
            playerName: target.name,
            active: false,
          });
        }
        if (room.inGame) {
          sendJson(ws, { type: 'match_start', room: serializeRoom(room), reconnected: true });
        }
        broadcastRoom(room);
        return;
      }

      if (type === 'join_room' || type === 'join_spectator') {
        if (!roomActionLimiter.allow(meta.playerId)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı katılım denemesi yapıyorsun.');
          return;
        }
        const asSpectator = type === 'join_spectator';
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          const remote = lanDiscovery.findRemoteRoomByCode('brawl', code);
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
            'Oda bulunamadı! Kodu kontrol et veya Kurucu IP/URL adresini gir.',
          );
          return;
        }
        if (room.password && cleanPassword(msg.password) !== room.password) {
          sendProtocolError((p) => sendJson(ws, p), 'WRONG_PASSWORD', 'Oda şifresi hatalı!');
          return;
        }

        const name = String(msg.name || 'Savaşçı').trim().slice(0, 16) || 'Savaşçı';

        if (asSpectator) {
          leaveRoom(ws, true);
          room.spectators.push({ id: meta.playerId, name, ws });
          meta.roomCode = code;
          meta.isSpectator = true;
          sendJson(ws, { type: 'spectator_joined', room: serializeRoom(room) });
          broadcastRoom(room);
          if (room.inGame) {
            sendJson(ws, { type: 'match_start', room: serializeRoom(room), spectator: true });
          }
          return;
        }

        if (room.inGame) {
          const disc =
            room.players.find((p) => !p.connected && p.name.toLowerCase() === name.toLowerCase()) ??
            room.players.find((p) => !p.connected);
          if (disc) {
            leaveRoom(ws, true);
            if (disc.botTakeoverTimer) {
              clearTimeout(disc.botTakeoverTimer);
              disc.botTakeoverTimer = undefined;
            }
            disc.ws = ws;
            disc.connected = true;
            disc.disconnectedAt = undefined;
            disc.name = name;
            meta.playerId = disc.id;
            meta.roomCode = code;
            meta.isSpectator = false;
            sendJson(ws, { type: 'welcome', playerId: disc.id, localHost: lanDiscovery.getLocalHostAddress() });
            const host = room.players.find((p) => p.id === room.hostId && p.connected);
            if (host && host.id !== disc.id) {
              sendJson(host.ws, {
                type: 'player_bot_takeover',
                playerId: disc.id,
                playerName: disc.name,
                active: false,
              });
            }
            sendJson(ws, { type: 'match_start', room: serializeRoom(room), reconnected: true });
            broadcastRoom(room);
            return;
          }
          sendProtocolError(
            (p) => sendJson(ws, p),
            'IN_GAME',
            'Maç şu an devam ediyor — Seyirci olarak canlı izleyebilirsin!',
          );
          return;
        }

        const maxP = room.mode === 'showdown' ? 10 : 6;
        if (room.players.length >= maxP) {
          sendProtocolError((p) => sendJson(ws, p), 'ROOM_FULL', `Oda dolu (${maxP}/${maxP}).`);
          return;
        }
        leaveRoom(ws, true);
        const blueCount = room.players.filter((p) => p.team === 'blue').length;
        const redCount = room.players.filter((p) => p.team === 'red').length;
        const joinToken = createReconnectToken();
        room.players.push({
          id: meta.playerId,
          name,
          brawlerId: String(msg.brawlerId || 'roxy'),
          team: blueCount <= redCount ? 'blue' : 'red',
          ready: false,
          connected: true,
          reconnectToken: joinToken,
          ws,
        });
        meta.roomCode = code;
        meta.isSpectator = false;
        sendJson(ws, { type: 'session_token', roomCode: code, playerId: meta.playerId, token: joinToken });
        broadcastRoom(room);
        return;
      }

      if (type === 'leave_room') {
        leaveRoom(ws, true);
        return;
      }

      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;

      if (type === 'chat') {
        if (!chatLimiter.allow(meta.playerId)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı mesaj gönderiyorsun.');
          return;
        }
        const text = cleanChatText(msg.text);
        if (!text) return;
        const sender =
          room.players.find((p) => p.id === meta.playerId)?.name ??
          room.spectators.find((s) => s.id === meta.playerId)?.name ??
          'Savaşçı';
        sendToRoom(room, {
          type: 'chat',
          id: `${Date.now()}:${meta.playerId}`,
          fromId: meta.playerId,
          fromName: meta.isSpectator ? `${sender} (Seyirci)` : sender,
          text,
          ts: Date.now(),
        });
        return;
      }

      if (type === 'emote') {
        if (!emoteLimiter.allow(meta.playerId)) return;
        const emote = cleanEmote(msg.emote);
        if (!emote) return;
        const sender =
          room.players.find((p) => p.id === meta.playerId)?.name ??
          room.spectators.find((s) => s.id === meta.playerId)?.name ??
          'Savaşçı';
        sendToRoom(room, {
          type: 'emote',
          fromId: meta.playerId,
          fromName: sender,
          emote,
          ts: Date.now(),
        });
        return;
      }

      if (meta.isSpectator) return;
      const me = room.players.find((p) => p.id === meta.playerId);
      if (!me) return;

      if (type === 'kick_player') {
        if (room.hostId !== meta.playerId) return;
        const targetId = String(msg.targetId ?? '');
        if (!targetId || targetId === meta.playerId) return;
        const target = room.players.find((p) => p.id === targetId);
        if (target) {
          if (target.ws) {
            sendJson(target.ws, { type: 'kicked', message: 'Oda kurucusu seni odadan çıkardı.' });
            const tm = wsMeta.get(target.ws);
            if (tm) tm.roomCode = null;
          }
          room.players = room.players.filter((p) => p.id !== targetId);
          room.rematchVotes = room.rematchVotes.filter((id) => id !== targetId);
          broadcastRoom(room);
        }
        return;
      }

      if (type === 'update_member') {
        if (typeof msg.brawlerId === 'string') me.brawlerId = msg.brawlerId;
        if (msg.team === 'blue' || msg.team === 'red') me.team = msg.team;
        if (typeof msg.ready === 'boolean') me.ready = msg.ready;
        broadcastRoom(room);
        return;
      }

      if (type === 'update_settings') {
        if (room.hostId !== meta.playerId) return;
        if (
          msg.mode === 'showdown' ||
          msg.mode === 'gem_grab' ||
          msg.mode === 'brawl_ball' ||
          msg.mode === 'knockout' ||
          msg.mode === 'heist'
        ) {
          room.mode = msg.mode;
        }
        if (msg.botDifficulty === 'easy' || msg.botDifficulty === 'normal' || msg.botDifficulty === 'hard') {
          room.botDifficulty = msg.botDifficulty;
        }
        if (typeof msg.password === 'string') {
          room.password = cleanPassword(msg.password);
        }
        broadcastRoom(room);
        return;
      }

      if (type === 'start_match') {
        if (room.hostId !== meta.playerId) return;
        room.inGame = true;
        room.rematchVotes = [];
        publishRoom(room);
        sendToRoom(room, { type: 'match_start', room: serializeRoom(room) });
        return;
      }

      if (type === 'rematch_vote') {
        if (!room.rematchVotes.includes(meta.playerId)) room.rematchVotes.push(meta.playerId);
        const connectedIds = room.players.filter((p) => p.connected).map((p) => p.id);
        if (connectedIds.length > 0 && connectedIds.every((id) => room.rematchVotes.includes(id))) {
          room.inGame = true;
          room.rematchVotes = [];
          publishRoom(room);
          sendToRoom(room, { type: 'match_start', room: serializeRoom(room), rematch: true });
        } else {
          broadcastRoom(room);
        }
        return;
      }

      if (type === 'return_lobby') {
        if (room.hostId !== meta.playerId) return;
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
        if (host && host.id !== meta.playerId) {
          sendJson(host.ws, { type: 'client_input', fromId: meta.playerId, input: msg.input }, true);
        }
        return;
      }

      if (type === 'rtc_signal' && typeof msg.toId === 'string' && msg.signal) {
        if (!rtcLimiter.allow(meta.playerId)) return;
        const target =
          room.players.find((p) => p.id === msg.toId) ??
          room.spectators.find((s) => s.id === msg.toId);
        if (target && target.ws && target.id !== meta.playerId) {
          sendJson(target.ws, { type: 'rtc_signal', fromId: meta.playerId, signal: msg.signal });
        }
        return;
      }

      if (type === 'host_state') {
        if (!isSafeAction(msg.snap, 384 * 1024)) {
          sendProtocolError((p) => sendJson(ws, p), 'INVALID_ACTION', 'Geçersiz oyun durumu.');
          return;
        }
        if (room.hostId !== meta.playerId) return;
        let serialized: string;
        try {
          serialized = JSON.stringify({ type: 'host_state', snap: msg.snap });
        } catch {
          return;
        }
        for (const p of room.players) {
          if (
            p.id !== meta.playerId &&
            p.ws &&
            p.ws.readyState === WebSocket.OPEN &&
            p.ws.bufferedAmount <= MAX_BUFFER_BYTES
          ) {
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

    ws.on('close', () => {
      leaveRoom(ws, false);
      wsMeta.delete(ws);
    });
  });
}
