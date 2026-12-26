import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import type { Socket } from 'net';
import { lanDiscovery } from './lanDiscovery';
import {
  MAX_WS_CONNECTIONS,
  MAX_WS_ROOMS,
  cleanChatText,
  cleanEmote,
  cleanPassword,
  createRateLimiter,
  parseClientMessage,
  sendProtocolError,
} from './mpCommon';

interface AliveWs extends WebSocket {
  lastSeenAt?: number;
}

interface ImpPlayer {
  id: string;
  name: string;
  nationId: string;
  ready: boolean;
  turnReady: boolean;
  connected: boolean;
  ws: AliveWs | null;
}

interface ImpSpectator {
  id: string;
  name: string;
  ws: AliveWs;
}

const VALID_SCENARIOS = ['1444', '1914', '1936', '2026', '2026_alt', 'shattered'] as const;
type ImpScenario = (typeof VALID_SCENARIOS)[number];

interface ImpRoom {
  code: string;
  hostId: string;
  scenarioId: ImpScenario;
  difficulty: 'normal' | 'hard' | 'legendary';
  aiAggression: 'normal' | 'high' | 'chaos';
  turnTimerSec: number; // 0 = unlimited, 45 | 60 | 90
  turnEndsAt: number | null;
  timerTriggeredAt: number;
  password: string;
  isLoadedSave: boolean;
  savedLabel: string;
  inGame: boolean;
  players: ImpPlayer[];
  spectators: ImpSpectator[];
}

function makeCode(existing: Map<string, ImpRoom>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    if (!existing.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

function sendJson(ws: AliveWs | null, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore closed socket write
  }
}

function serializeRoom(room: ImpRoom) {
  return {
    code: room.code,
    hostId: room.hostId,
    scenarioId: room.scenarioId,
    difficulty: room.difficulty,
    aiAggression: room.aiAggression,
    turnTimerSec: room.turnTimerSec,
    turnEndsAt: room.inGame ? room.turnEndsAt : null,
    serverNow: Date.now(),
    hasPassword: Boolean(room.password),
    spectatorCount: room.spectators.length,
    isLoadedSave: room.isLoadedSave,
    savedLabel: room.savedLabel,
    inGame: room.inGame,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      nationId: p.nationId,
      ready: p.ready,
      turnReady: p.turnReady,
      connected: p.connected,
    })),
  };
}

export function attachImperiumRoomServer(
  httpServer: {
    on: (event: string, listener: (...args: any[]) => void) => void;
  } | null | undefined,
): void {
  if (!httpServer) return;

  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 4 * 1024 * 1024,
  });

  const rooms = new Map<string, ImpRoom>();
  const socketToRoom = new Map<
    AliveWs,
    { room: ImpRoom; playerId: string; isSpectator: boolean }
  >();
  let nextSeq = 1;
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

  const scenarioLabel = (s: ImpScenario) =>
    s === '2026_alt'
      ? '2026 Alternatif'
      : s === 'shattered'
        ? 'Parçalanmış Dünya'
        : `${s} Senaryosu`;

  const publishRoomToLan = (room: ImpRoom) => {
    const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
    lanDiscovery.upsertLocalRoom({
      game: 'imperium',
      code: room.code,
      hostName: host?.name ?? 'Hükümdar',
      playerCount: room.players.filter((p) => p.connected).length,
      maxPlayers: 8,
      inGame: room.inGame,
      label: room.isLoadedSave ? `Kayıt (${room.scenarioId})` : scenarioLabel(room.scenarioId),
      hasPassword: Boolean(room.password),
      spectatorCount: room.spectators.length,
    });
  };

  const broadcastRoomsListToIdle = () => {
    const payload = {
      type: 'rooms_list',
      rooms: lanDiscovery.listRooms('imperium'),
      localHost: lanDiscovery.getLocalHostAddress(),
    };
    wss.clients.forEach((client) => {
      const cws = client as AliveWs;
      if (!socketToRoom.has(cws)) sendJson(cws, payload);
    });
  };

  const unsubLan = lanDiscovery.subscribe(broadcastRoomsListToIdle);

  const broadcastAll = (room: ImpRoom, payload: unknown, exceptId?: string) => {
    let raw: string;
    try {
      raw = JSON.stringify(payload);
    } catch {
      return;
    }
    for (const p of room.players) {
      if (p.id === exceptId) continue;
      if (p.ws && p.ws.readyState === WebSocket.OPEN) {
        try {
          p.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
    for (const s of room.spectators) {
      if (s.id === exceptId) continue;
      if (s.ws.readyState === WebSocket.OPEN) {
        try {
          s.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
  };

  const broadcastRoom = (room: ImpRoom) => {
    publishRoomToLan(room);
    broadcastAll(room, {
      type: 'room_state',
      room: serializeRoom(room),
      localHost: lanDiscovery.getLocalHostAddress(),
    });
  };

  const checkAllReady = (room: ImpRoom) => {
    if (!room.inGame) return;
    const connected = room.players.filter((p) => p.connected);
    if (connected.length > 0 && connected.every((p) => p.turnReady)) {
      const host = room.players.find((p) => p.id === room.hostId && p.connected);
      if (host) sendJson(host.ws, { type: 'all_ready' });
    }
  };

  const handleDisconnect = (ws: AliveWs, explicitLeave = false) => {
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
    } else {
      member.connected = false;
      member.turnReady = false;
      member.ws = null;
    }

    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) {
      for (const s of room.spectators) {
        sendJson(s.ws, { type: 'room_closed', message: 'Tüm oyuncular ayrıldığı için oda kapandı.' });
        socketToRoom.delete(s.ws);
      }
      rooms.delete(room.code);
      lanDiscovery.removeLocalRoom('imperium', room.code);
      return;
    }

    if (room.hostId === playerId) {
      const newHost = connected[0];
      room.hostId = newHost.id;
      room.timerTriggeredAt = 0;
      sendJson(newHost.ws, {
        type: 'promoted_host',
        newHostId: newHost.id,
        room: serializeRoom(room),
      });
    }

    broadcastRoom(room);
    if (room.inGame) {
      const host = room.players.find((p) => p.id === room.hostId && p.connected);
      if (host) {
        sendJson(host.ws, {
          type: 'player_disconnected',
          playerId,
          nationId: member.nationId,
          name: member.name,
        });
      }
      checkAllReady(room);
    }
  };

  const HEARTBEAT_TIMEOUT_MS = 90_000;
  const heartbeat = setInterval(() => {
    const now = Date.now();
    wss.clients.forEach((client) => {
      const ws = client as AliveWs;
      const last = ws.lastSeenAt ?? now;
      if (now - last > HEARTBEAT_TIMEOUT_MS) {
        handleDisconnect(ws, false);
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
  }, 25_000);

  const turnTimerLoop = setInterval(() => {
    const now = Date.now();
    rooms.forEach((room) => {
      if (!room.inGame || room.turnTimerSec <= 0 || !room.turnEndsAt) return;
      if (now < room.turnEndsAt) return;
      // Avoid double-triggering while host is resolving & broadcasting sync_state
      if (room.timerTriggeredAt > 0 && now - room.timerTriggeredAt < 4000) return;
      const host = room.players.find((p) => p.id === room.hostId && p.connected);
      if (host) {
        room.timerTriggeredAt = now;
        sendJson(host.ws, { type: 'all_ready', reason: 'timer' });
      }
    });
  }, 1000);

  httpServer.on('close', () => {
    clearInterval(heartbeat);
    clearInterval(turnTimerLoop);
    unsubLan();
  });

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = req.url ?? '';
    if (!url.startsWith('/ws/imperium')) return;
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
    const ws = rawWs as AliveWs;
    ws.lastSeenAt = Date.now();
    ws.on('pong', () => {
      ws.lastSeenAt = Date.now();
    });
    ws.on('error', () => handleDisconnect(ws, false));

    const playerId = `imp${nextSeq++}`;
    sendJson(ws, {
      type: 'welcome',
      playerId,
      localHost: lanDiscovery.getLocalHostAddress(),
      rooms: lanDiscovery.listRooms('imperium'),
    });

    ws.on('message', (raw) => {
      ws.lastSeenAt = Date.now();
      // Safe 4 MB cap prevents RAM exhaustion DoS on Imperium sync_state payloads
      const msg = parseClientMessage(raw, 4 * 1024 * 1024);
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
          rooms: lanDiscovery.listRooms('imperium'),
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
        handleDisconnect(ws, true);
        const code = makeCode(rooms);
        const name = String(msg.name ?? 'Hükümdar').trim().slice(0, 18) || 'Hükümdar';
        const nationId = String(msg.nationId ?? 'OTT');
        const scenarioId = (VALID_SCENARIOS.includes(String(msg.scenarioId) as ImpScenario)
          ? String(msg.scenarioId)
          : '1444') as ImpScenario;
        const room: ImpRoom = {
          code,
          hostId: playerId,
          scenarioId,
          difficulty: (['normal', 'hard', 'legendary'].includes(String(msg.difficulty))
            ? String(msg.difficulty)
            : 'normal') as ImpRoom['difficulty'],
          aiAggression: (['normal', 'high', 'chaos'].includes(String(msg.aiAggression))
            ? String(msg.aiAggression)
            : 'high') as ImpRoom['aiAggression'],
          turnTimerSec: Number(msg.turnTimerSec ?? 60) || 0,
          turnEndsAt: null,
          timerTriggeredAt: 0,
          password: cleanPassword(msg.password),
          isLoadedSave: Boolean(msg.isLoadedSave),
          savedLabel: String(msg.savedLabel ?? ''),
          inGame: false,
          players: [
            {
              id: playerId,
              name,
              nationId,
              ready: true,
              turnReady: false,
              connected: true,
              ws,
            },
          ],
          spectators: [],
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
          const remote = lanDiscovery.findRemoteRoomByCode('imperium', code);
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
            'Oda bulunamadı. Açık Odalar listesine bakın veya Kurucu IP/URL adresini girin!',
          );
          return;
        }
        if (room.password && cleanPassword(msg.password) !== room.password) {
          sendProtocolError((p) => sendJson(ws, p), 'WRONG_PASSWORD', 'Oda şifresi hatalı!');
          return;
        }
        const name = String(msg.name ?? 'Hükümdar').trim().slice(0, 18) || 'Hükümdar';

        if (asSpectator) {
          handleDisconnect(ws, true);
          room.spectators.push({ id: playerId, name, ws });
          socketToRoom.set(ws, { room, playerId, isSpectator: true });
          sendJson(ws, { type: 'spectator_joined', room: serializeRoom(room) });
          broadcastRoom(room);
          if (room.inGame) {
            const host = room.players.find((p) => p.id === room.hostId && p.connected);
            if (host) {
              sendJson(host.ws, {
                type: 'player_reconnected',
                playerId,
                nationId: '__SPECTATOR__',
                name,
                spectator: true,
              });
            }
          }
          return;
        }

        if (room.inGame) {
          const disc =
            room.players.find((p) => !p.connected && p.name.toLowerCase() === name.toLowerCase()) ??
            room.players.find((p) => !p.connected);
          if (!disc) {
            sendProtocolError(
              (p) => sendJson(ws, p),
              'IN_GAME',
              'Maç devam ediyor ve boş yuva yok — Seyirci olarak canlı izleyebilirsin!',
            );
            return;
          }
          handleDisconnect(ws, true);
          disc.ws = ws;
          disc.connected = true;
          disc.turnReady = false;
          disc.name = name;
          socketToRoom.set(ws, { room, playerId: disc.id, isSpectator: false });
          sendJson(ws, { type: 'welcome', playerId: disc.id });
          broadcastRoom(room);
          const host = room.players.find((p) => p.id === room.hostId && p.connected);
          if (host) {
            sendJson(host.ws, {
              type: 'player_reconnected',
              playerId: disc.id,
              nationId: disc.nationId,
              name: disc.name,
            });
          }
          return;
        }

        if (room.players.length >= 8) {
          sendProtocolError((p) => sendJson(ws, p), 'ROOM_FULL', 'Oda dolu (en fazla 8 oyuncu).');
          return;
        }

        handleDisconnect(ws, true);
        const requestedNation = String(msg.nationId ?? '');
        const taken = new Set(room.players.map((p) => p.nationId));
        const nationId = requestedNation && !taken.has(requestedNation) ? requestedNation : '';

        room.players.push({
          id: playerId,
          name,
          nationId,
          ready: false,
          turnReady: false,
          connected: true,
          ws,
        });
        socketToRoom.set(ws, { room, playerId, isSpectator: false });
        broadcastRoom(room);
        return;
      }

      const ref = socketToRoom.get(ws);
      if (!ref) return;
      const { room, playerId: curId, isSpectator } = ref;

      if (type === 'leave_room') {
        handleDisconnect(ws, true);
        return;
      }

      if (type === 'chat') {
        if (!chatLimiter.allow(curId)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı mesaj gönderiyorsun.');
          return;
        }
        const text = cleanChatText(msg.text);
        if (!text) return;
        const member = room.players.find((p) => p.id === curId);
        const spec = room.spectators.find((s) => s.id === curId);
        const fromName = member?.name ?? (spec ? `${spec.name} (Seyirci)` : 'Hükümdar');
        broadcastAll(room, {
          type: 'chat',
          id: `${Date.now()}:${curId}`,
          fromId: curId,
          fromName,
          nationId: member?.nationId ?? '',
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
        const member = room.players.find((p) => p.id === curId);
        const fromName = member?.name ?? room.spectators.find((s) => s.id === curId)?.name ?? 'Hükümdar';
        broadcastAll(room, {
          type: 'emote',
          fromId: curId,
          fromName,
          nationId: member?.nationId ?? '',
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
          broadcastRoom(room);
          checkAllReady(room);
        }
        return;
      }

      if (type === 'update_member') {
        const member = room.players.find((p) => p.id === curId);
        if (!member || room.inGame) return;
        if (typeof msg.name === 'string') {
          const clean = msg.name.trim().slice(0, 18);
          if (clean) member.name = clean;
        }
        if (typeof msg.nationId === 'string') {
          const desired = msg.nationId;
          const alreadyTaken = room.players.some((p) => p.id !== curId && p.nationId === desired);
          if (alreadyTaken) {
            sendProtocolError((p) => sendJson(ws, p), 'NATION_TAKEN', 'Bu ülke başka bir oyuncu tarafından seçildi!');
            return;
          }
          member.nationId = desired;
        }
        if (typeof msg.ready === 'boolean') member.ready = msg.ready;
        broadcastRoom(room);
        return;
      }

      if (type === 'update_settings') {
        if (room.hostId !== curId || room.inGame) return;
        if (
          typeof msg.scenarioId === 'string' &&
          VALID_SCENARIOS.includes(msg.scenarioId as ImpScenario)
        ) {
          if (room.scenarioId !== msg.scenarioId) {
            room.scenarioId = msg.scenarioId as ImpScenario;
            for (const p of room.players) {
              if (p.id !== room.hostId) {
                p.nationId = '';
                p.ready = false;
              }
            }
          }
        }
        if (typeof msg.difficulty === 'string' && ['normal', 'hard', 'legendary'].includes(msg.difficulty)) {
          room.difficulty = msg.difficulty as ImpRoom['difficulty'];
        }
        if (typeof msg.aiAggression === 'string' && ['normal', 'high', 'chaos'].includes(msg.aiAggression)) {
          room.aiAggression = msg.aiAggression as ImpRoom['aiAggression'];
        }
        if (typeof msg.turnTimerSec === 'number') room.turnTimerSec = msg.turnTimerSec;
        if (typeof msg.password === 'string') room.password = cleanPassword(msg.password);
        if (typeof msg.isLoadedSave === 'boolean') room.isLoadedSave = msg.isLoadedSave;
        if (typeof msg.savedLabel === 'string') room.savedLabel = msg.savedLabel;
        broadcastRoom(room);
        return;
      }

      if (type === 'start_match') {
        if (room.hostId !== curId || room.inGame) return;
        const missing = room.players.find((p) => !p.nationId);
        if (missing) {
          sendProtocolError((p) => sendJson(ws, p), 'MISSING_NATION', `${missing.name} henüz haritadan ülke seçmedi!`);
          return;
        }
        room.inGame = true;
        room.turnEndsAt = room.turnTimerSec > 0 ? Date.now() + room.turnTimerSec * 1000 : null;
        room.timerTriggeredAt = 0;
        for (const p of room.players) p.turnReady = false;
        publishRoomToLan(room);
        broadcastAll(room, {
          type: 'match_start',
          room: serializeRoom(room),
          state: msg.state,
        });
        return;
      }

      if (type === 'turn_ready') {
        if (!room.inGame) return;
        const member = room.players.find((p) => p.id === curId);
        if (!member) return;
        member.turnReady = Boolean(msg.ready);
        broadcastRoom(room);
        checkAllReady(room);
        return;
      }

      if (type === 'player_action' || type === 'imperium_action') {
        if (!room.inGame) return;
        const member = room.players.find((p) => p.id === curId);
        const host = room.players.find((p) => p.id === room.hostId && p.connected);
        if (!member || !host) return;
        sendJson(host.ws, {
          type: 'player_action',
          fromId: curId,
          nationId: member.nationId,
          action: msg.action,
        });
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

      if (type === 'sync_state') {
        if (room.hostId !== curId || !room.inGame) return;
        if (msg.resetTurnReady) {
          for (const p of room.players) p.turnReady = false;
          room.turnEndsAt = room.turnTimerSec > 0 ? Date.now() + room.turnTimerSec * 1000 : null;
          room.timerTriggeredAt = 0;
        }
        const targetPlayerId = typeof msg.targetPlayerId === 'string' ? msg.targetPlayerId : null;
        const payload = {
          type: 'sync_state',
          room: serializeRoom(room),
          state: msg.state,
          visualEvents: msg.visualEvents ?? [],
          battles: msg.battles ?? [],
          turnResolved: Boolean(msg.turnResolved),
          toastForNation: msg.toastForNation ?? null,
        };
        if (targetPlayerId) {
          const targetP = room.players.find((p) => p.id === targetPlayerId);
          const targetS = room.spectators.find((s) => s.id === targetPlayerId);
          if (targetP) sendJson(targetP.ws, payload);
          else if (targetS) sendJson(targetS.ws, payload);
        } else {
          broadcastAll(room, payload, curId);
          broadcastRoom(room);
        }
      }
    });

    ws.on('close', () => handleDisconnect(ws, false));
  });
}
