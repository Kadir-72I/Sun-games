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

interface AliveWebSocket extends WebSocket {
  lastSeenAt?: number;
}

export interface AmongSunRoomSettings {
  maxPlayers: number;
  impostorCount: 1 | 2;
  tasksPerPlayer: number;
  botTaskSpeed: 'slow' | 'balanced' | 'fast';
  botDifficulty: 'standard' | 'detective';
  killCooldownSec: number;
  sheriffCooldownSec: number;
  playerSpeed: number;
  discussionSec: number;
  votingSec: number;
  enableEngineer: boolean;
  enableScientist: boolean;
  enableShapeshifter: boolean;
  enableSheriff: boolean;
  enableJester: boolean;
  enableGuardianAngel: boolean;
  visualTasksEnabled: boolean;
  confirmEjects: boolean;
}

interface AmongPlayer {
  id: string;
  name: string;
  colorId: string;
  hatId: string;
  skinId: string;
  petId: string;
  ready: boolean;
  connected: boolean;
  disconnectedAt?: number;
  reconnectToken: string;
  botTakeoverTimer?: ReturnType<typeof setTimeout>;
  ws: AliveWebSocket | null;
}

interface AmongSpectator {
  id: string;
  name: string;
  ws: AliveWebSocket;
}

interface AmongDropshipPose {
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  moving: boolean;
  inLaptop: boolean;
}

interface AmongRoom {
  code: string;
  hostId: string;
  password: string;
  settings: AmongSunRoomSettings;
  inGame: boolean;
  players: AmongPlayer[];
  spectators: AmongSpectator[];
  rematchVotes: string[];
  /** Live lobby coordinates for each human player inside the Dropship waiting cabin */
  dropshipPoses: Record<string, AmongDropshipPose>;
  /** Server-RAM-only failover snapshot; NEVER broadcast to regular clients! */
  lastCheckpoint: unknown | null;
}

const DEFAULT_COLORS = [
  'red', 'blue', 'green', 'pink', 'orange', 'yellow',
  'black', 'white', 'purple', 'brown', 'cyan', 'lime',
];

const MAX_CLIENT_BUFFER_BYTES = 96 * 1024;
const RECONNECT_GRACE_MS = 60_000;

function defaultSettings(): AmongSunRoomSettings {
  return {
    maxPlayers: 8,
    impostorCount: 1,
    tasksPerPlayer: 7,
    botTaskSpeed: 'balanced',
    botDifficulty: 'standard',
    killCooldownSec: 22,
    sheriffCooldownSec: 24,
    playerSpeed: 1,
    discussionSec: 25,
    votingSec: 35,
    enableEngineer: true,
    enableScientist: true,
    enableShapeshifter: true,
    enableSheriff: true,
    enableJester: true,
    enableGuardianAngel: true,
    visualTasksEnabled: true,
    confirmEjects: true,
  };
}

function makeCode(existing: Map<string, AmongRoom>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 40; i++) {
    let code = '';
    for (let j = 0; j < 4; j++) code += chars[Math.floor(Math.random() * chars.length)];
    if (!existing.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

function pickUnusedColor(room: AmongRoom, preferred?: string): string {
  const used = new Set(room.players.map((p) => p.colorId));
  if (preferred && DEFAULT_COLORS.includes(preferred) && !used.has(preferred)) {
    return preferred;
  }
  for (const c of DEFAULT_COLORS) {
    if (!used.has(c)) return c;
  }
  return DEFAULT_COLORS[room.players.length % DEFAULT_COLORS.length];
}

function sendJson(ws: AliveWebSocket | null, payload: unknown, dropIfCongested = false): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (dropIfCongested && ws.bufferedAmount > MAX_CLIENT_BUFFER_BYTES) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore
  }
}

function serializeRoom(room: AmongRoom) {
  return {
    code: room.code,
    hostId: room.hostId,
    hasPassword: room.password.length > 0,
    settings: room.settings,
    inGame: room.inGame,
    spectatorCount: room.spectators.length,
    rematchVotes: room.rematchVotes,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      colorId: p.colorId,
      hatId: p.hatId,
      skinId: p.skinId || 'none',
      petId: p.petId || 'none',
      ready: p.ready,
      connected: p.connected,
    })),
  };
}

function broadcastRoom(room: AmongRoom, payload: unknown): void {
  const serialized = JSON.stringify(payload);
  for (const p of room.players) {
    if (p.ws && p.ws.readyState === WebSocket.OPEN) {
      try {
        p.ws.send(serialized);
      } catch {
        // ignore
      }
    }
  }
  for (const s of room.spectators) {
    if (s.ws.readyState === WebSocket.OPEN) {
      try {
        s.ws.send(serialized);
      } catch {
        // ignore
      }
    }
  }
}

function sanitizeSettings(
  current: AmongSunRoomSettings,
  patch: Record<string, unknown>,
): AmongSunRoomSettings {
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;

  const maxPlayers = Math.round(clamp(patch.maxPlayers, 4, 10, current.maxPlayers));
  const rawImp = Math.round(clamp(patch.impostorCount, 1, 2, current.impostorCount));
  const impostorCount: 1 | 2 = maxPlayers >= 6 && rawImp === 2 ? 2 : 1;

  const rawTaskSpeed = patch.botTaskSpeed;
  const botTaskSpeed: 'slow' | 'balanced' | 'fast' =
    rawTaskSpeed === 'slow' || rawTaskSpeed === 'balanced' || rawTaskSpeed === 'fast'
      ? rawTaskSpeed
      : current.botTaskSpeed;
  const rawDiff = patch.botDifficulty;
  const botDifficulty: 'standard' | 'detective' =
    rawDiff === 'standard' || rawDiff === 'detective' ? rawDiff : current.botDifficulty;

  return {
    maxPlayers,
    impostorCount,
    tasksPerPlayer: Math.round(clamp(patch.tasksPerPlayer, 4, 10, current.tasksPerPlayer)),
    botTaskSpeed,
    botDifficulty,
    killCooldownSec: Math.round(clamp(patch.killCooldownSec, 12, 40, current.killCooldownSec)),
    sheriffCooldownSec: Math.round(clamp(patch.sheriffCooldownSec, 12, 45, current.sheriffCooldownSec)),
    playerSpeed: Number(clamp(patch.playerSpeed, 0.85, 1.5, current.playerSpeed).toFixed(2)),
    discussionSec: Math.round(clamp(patch.discussionSec, 15, 60, current.discussionSec)),
    votingSec: Math.round(clamp(patch.votingSec, 20, 90, current.votingSec)),
    enableEngineer:
      typeof patch.enableEngineer === 'boolean' ? patch.enableEngineer : current.enableEngineer,
    enableScientist:
      typeof patch.enableScientist === 'boolean' ? patch.enableScientist : current.enableScientist,
    enableShapeshifter:
      typeof patch.enableShapeshifter === 'boolean'
        ? patch.enableShapeshifter
        : current.enableShapeshifter,
    enableSheriff:
      typeof patch.enableSheriff === 'boolean' ? patch.enableSheriff : current.enableSheriff,
    enableJester:
      typeof patch.enableJester === 'boolean' ? patch.enableJester : current.enableJester,
    enableGuardianAngel:
      typeof patch.enableGuardianAngel === 'boolean'
        ? patch.enableGuardianAngel
        : current.enableGuardianAngel,
    visualTasksEnabled:
      typeof patch.visualTasksEnabled === 'boolean'
        ? patch.visualTasksEnabled
        : current.visualTasksEnabled,
    confirmEjects:
      typeof patch.confirmEjects === 'boolean' ? patch.confirmEjects : current.confirmEjects,
  };
}

export function attachAmongSunRoomServer(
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
  const rooms = new Map<string, AmongRoom>();
  const wsMeta = new Map<
    AliveWebSocket,
    { id: string; roomCode: string | null; isSpectator: boolean }
  >();
  const chatLimiter = createRateLimiter(8, 5000);
  const roomActionLimiter = createRateLimiter(12, 10_000);
  const emoteLimiter = createRateLimiter(10, 5000);
  const rtcLimiter = createRateLimiter(80, 10_000);
  let nextPid = 1;

  const syncPort = () => {
    const addr = httpServer.address?.();
    if (addr && typeof addr === 'object' && typeof addr.port === 'number' && addr.port > 0) {
      lanDiscovery.setHttpPort(addr.port);
    }
  };
  lanDiscovery.start();

  const publishRoomToLan = (room: AmongRoom) => {
    syncPort();
    const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
    lanDiscovery.upsertLocalRoom({
      game: 'among',
      code: room.code,
      hostName: host?.name || 'Kaptan',
      playerCount: room.players.length,
      maxPlayers: room.settings.maxPlayers,
      inGame: room.inGame,
      label: `${room.settings.impostorCount} Sahtekâr • ${room.settings.maxPlayers} Kişi`,
      hasPassword: room.password.length > 0,
      spectatorCount: room.spectators.length,
    });
  };

  const broadcastRoomsList = () => {
    syncPort();
    const payload = JSON.stringify({
      type: 'rooms_list',
      localHost: lanDiscovery.getLocalHostAddress(),
      rooms: lanDiscovery.listRooms('among'),
    });
    for (const [sock, meta] of wsMeta.entries()) {
      if (!meta.roomCode && sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(payload);
        } catch {
          // ignore
        }
      }
    }
  };

  const notifyHostMigration = (room: AmongRoom, nextHost: AmongPlayer) => {
    const snap = serializeRoom(room);
    // Send private failover checkpoint ONLY to the newly promoted host!
    sendJson(nextHost.ws, {
      type: 'host_migrated',
      newHostId: nextHost.id,
      newHostName: nextHost.name,
      room: snap,
      checkpoint: room.inGame ? room.lastCheckpoint : null,
    });
    const publicPayload = {
      type: 'host_migrated',
      newHostId: nextHost.id,
      newHostName: nextHost.name,
      room: snap,
    };
    for (const p of room.players) {
      if (p.id !== nextHost.id && p.connected && p.ws) {
        sendJson(p.ws, publicPayload);
      }
    }
    for (const s of room.spectators) {
      sendJson(s.ws, publicPayload);
    }
  };

  // Sweep stale sockets, keep proxy WebSockets alive via ping, & expire reconnect slots every 15s
  setInterval(() => {
    const now = Date.now();
    for (const ws of wss.clients) {
      const sock = ws as AliveWebSocket;
      if (sock.lastSeenAt && now - sock.lastSeenAt > 75_000) {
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
          lanDiscovery.removeLocalRoom('among', code);
        } else {
          if (!room.players.some((p) => p.id === room.hostId && p.connected)) {
            const nextHost = room.players.find((p) => p.connected) ?? room.players[0];
            room.hostId = nextHost.id;
            if (room.inGame && nextHost.connected) {
              notifyHostMigration(room, nextHost);
            }
          }
          publishRoomToLan(room);
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        }
      }
    }
    if (changed) broadcastRoomsList();
  }, 15_000);

  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname !== '/ws/among') return;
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
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  const leaveCurrentRoom = (ws: AliveWebSocket, explicitLeave = false) => {
    const meta = wsMeta.get(ws);
    if (!meta || !meta.roomCode) return;
    const room = rooms.get(meta.roomCode);
    meta.roomCode = null;
    if (!room) return;

    if (meta.isSpectator) {
      room.spectators = room.spectators.filter((s) => s.id !== meta.id);
      meta.isSpectator = false;
      publishRoomToLan(room);
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
      broadcastRoomsList();
      return;
    }

    const member = room.players.find((p) => p.id === meta.id);
    if (!member) return;

    if (!explicitLeave && room.inGame) {
      member.connected = false;
      member.ws = null;
      member.disconnectedAt = Date.now();
      if (room.hostId === member.id) {
        const nextHost = room.players.find((p) => p.connected && p.id !== member.id);
        if (nextHost) {
          room.hostId = nextHost.id;
          notifyHostMigration(room, nextHost);
        }
      } else {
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
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
      return;
    }

    if (member.botTakeoverTimer) {
      clearTimeout(member.botTakeoverTimer);
      member.botTakeoverTimer = undefined;
    }

    room.players = room.players.filter((p) => p.id !== meta.id);
    room.rematchVotes = room.rematchVotes.filter((id) => id !== meta.id);
    delete room.dropshipPoses[meta.id];
    if (room.players.length === 0) {
      for (const s of room.spectators) {
        sendJson(s.ws, { type: 'room_closed', message: 'Oda kurucusu ayrıldı.' });
        const sm = wsMeta.get(s.ws);
        if (sm) {
          sm.roomCode = null;
          sm.isSpectator = false;
        }
      }
      rooms.delete(room.code);
      lanDiscovery.removeLocalRoom('among', room.code);
    } else {
      if (room.hostId === meta.id) {
        const nextHost = room.players.find((p) => p.connected) ?? room.players[0];
        room.hostId = nextHost.id;
        if (room.inGame && nextHost.connected) {
          notifyHostMigration(room, nextHost);
        }
      } else if (room.inGame) {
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
      publishRoomToLan(room);
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
    }
    broadcastRoomsList();
  };

  attachWsHeartbeat(
    wss,
    httpServer as unknown as { on: (e: string, l: (...a: any[]) => void) => void },
    (deadWs) => leaveCurrentRoom(deadWs, false),
    30_000,
    90_000,
  );

  wss.on('connection', (rawWs) => {
    const ws = rawWs as AliveWebSocket;
    ws.lastSeenAt = Date.now();
    ws.on('pong', () => {
      ws.lastSeenAt = Date.now();
    });
    const id = `am_${nextPid++}_${Math.random().toString(36).slice(2, 6)}`;
    wsMeta.set(ws, { id, roomCode: null, isSpectator: false });
    syncPort();

    sendJson(ws, {
      type: 'welcome',
      playerId: id,
      localHost: lanDiscovery.getLocalHostAddress(),
      rooms: lanDiscovery.listRooms('among'),
    });

    ws.on('message', (raw) => {
      ws.lastSeenAt = Date.now();
      const msg = parseClientMessage(raw, 512 * 1024);
      if (!msg) {
        sendProtocolError((p) => sendJson(ws, p), 'INVALID_MESSAGE', 'Geçersiz mesaj formatı.');
        return;
      }

      const meta = wsMeta.get(ws);
      if (!meta) return;
      const type = msg.type;

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', t: msg.t });
        return;
      }

      if (type === 'list_rooms') {
        syncPort();
        sendJson(ws, {
          type: 'rooms_list',
          localHost: lanDiscovery.getLocalHostAddress(),
          rooms: lanDiscovery.listRooms('among'),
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
        leaveCurrentRoom(ws, true);
        const code = makeCode(rooms);
        const name = String(msg.name || 'Kaptan').trim().slice(0, 16) || 'Kaptan';
        const colorId =
          typeof msg.colorId === 'string' && DEFAULT_COLORS.includes(msg.colorId)
            ? msg.colorId
            : 'red';
        const hatId = typeof msg.hatId === 'string' ? msg.hatId.slice(0, 24) : 'none';
        const skinId = typeof msg.skinId === 'string' ? msg.skinId.slice(0, 24) : 'none';
        const petId = typeof msg.petId === 'string' ? msg.petId.slice(0, 24) : 'none';
        const settings = sanitizeSettings(
          defaultSettings(),
          (msg.settings as Record<string, unknown>) || {},
        );
        const token = createReconnectToken();
        const room: AmongRoom = {
          code,
          hostId: meta.id,
          password: cleanPassword(msg.password),
          settings,
          inGame: false,
          players: [
            {
              id: meta.id,
              name,
              colorId,
              hatId,
              skinId,
              petId,
              ready: true,
              connected: true,
              reconnectToken: token,
              ws,
            },
          ],
          spectators: [],
          rematchVotes: [],
          dropshipPoses: {},
          lastCheckpoint: null,
        };
        rooms.set(code, room);
        meta.roomCode = code;
        meta.isSpectator = false;
        publishRoomToLan(room);
        sendJson(ws, { type: 'session_token', roomCode: code, playerId: meta.id, token });
        sendJson(ws, { type: 'room_state', room: serializeRoom(room) });
        broadcastRoomsList();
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
        meta.id = target.id;
        meta.roomCode = code;
        meta.isSpectator = false;
        sendJson(ws, { type: 'welcome', playerId: target.id });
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
        const name = String(msg.name || 'Mürettebat').trim().slice(0, 16) || 'Mürettebat';
        const password = cleanPassword(msg.password);
        const room = rooms.get(code);

        if (!room) {
          const remote = lanDiscovery
            .listRooms('among')
            .find((r) => r.code === code && !r.isLocal);
          if (remote) {
            sendJson(ws, {
              type: 'redirect_host',
              code,
              host: `${remote.hostIp}:${remote.port}`,
              spectator: type === 'join_spectator',
            });
            return;
          }
          sendProtocolError((p) => sendJson(ws, p), 'ROOM_NOT_FOUND', 'Oda bulunamadı.');
          return;
        }

        if (room.password && room.password !== password) {
          sendProtocolError((p) => sendJson(ws, p), 'WRONG_PASSWORD', 'Oda şifresi yanlış.');
          return;
        }

        leaveCurrentRoom(ws, true);

        if (type === 'join_spectator') {
          room.spectators.push({ id: meta.id, name, ws });
          meta.roomCode = code;
          meta.isSpectator = true;
          publishRoomToLan(room);
          sendJson(ws, { type: 'spectator_joined', room: serializeRoom(room) });
          if (!room.inGame) {
            sendJson(ws, { type: 'dropship_poses', poses: Object.values(room.dropshipPoses) });
          }
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
          broadcastRoomsList();
          return;
        }

        // Reconnect grace check (name-based fallback)
        const disconnected = room.players.find(
          (p) => !p.connected && p.name.toLowerCase() === name.toLowerCase(),
        );
        if (disconnected) {
          if (disconnected.botTakeoverTimer) {
            clearTimeout(disconnected.botTakeoverTimer);
            disconnected.botTakeoverTimer = undefined;
          }
          disconnected.connected = true;
          disconnected.ws = ws;
          disconnected.disconnectedAt = undefined;
          meta.id = disconnected.id;
          meta.roomCode = code;
          meta.isSpectator = false;
          sendJson(ws, { type: 'welcome', playerId: disconnected.id });
          sendJson(ws, {
            type: 'session_token',
            roomCode: code,
            playerId: disconnected.id,
            token: disconnected.reconnectToken,
          });
          const host = room.players.find((p) => p.id === room.hostId && p.connected);
          if (host && host.id !== disconnected.id) {
            sendJson(host.ws, {
              type: 'player_bot_takeover',
              playerId: disconnected.id,
              playerName: disconnected.name,
              active: false,
            });
          }
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
          if (room.inGame) {
            sendJson(ws, { type: 'match_start', room: serializeRoom(room), reconnect: true });
          }
          return;
        }

        if (room.inGame) {
          sendProtocolError(
            (p) => sendJson(ws, p),
            'IN_GAME',
            'Maç devam ediyor. Seyirci olarak izleyebilirsin.',
          );
          return;
        }
        if (room.players.length >= room.settings.maxPlayers) {
          sendProtocolError((p) => sendJson(ws, p), 'ROOM_FULL', 'Oda dolu.');
          return;
        }

        const colorId = pickUnusedColor(
          room,
          typeof msg.colorId === 'string' ? msg.colorId : undefined,
        );
        const hatId = typeof msg.hatId === 'string' ? msg.hatId.slice(0, 24) : 'none';
        const skinId = typeof msg.skinId === 'string' ? msg.skinId.slice(0, 24) : 'none';
        const petId = typeof msg.petId === 'string' ? msg.petId.slice(0, 24) : 'none';
        const joinToken = createReconnectToken();
        room.players.push({
          id: meta.id,
          name,
          colorId,
          hatId,
          skinId,
          petId,
          ready: false,
          connected: true,
          reconnectToken: joinToken,
          ws,
        });
        meta.roomCode = code;
        meta.isSpectator = false;
        publishRoomToLan(room);
        sendJson(ws, { type: 'session_token', roomCode: code, playerId: meta.id, token: joinToken });
        sendJson(ws, { type: 'dropship_poses', poses: Object.values(room.dropshipPoses) });
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        broadcastRoomsList();
        return;
      }

      if (type === 'leave_room') {
        leaveCurrentRoom(ws, true);
        return;
      }

      const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
      if (!room) return;

      if (type === 'chat') {
        if (!chatLimiter.allow(meta.id)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı mesaj gönderiyorsun.');
          return;
        }
        const text = cleanChatText(msg.text);
        if (!text) return;
        const sender =
          room.players.find((p) => p.id === meta.id) ??
          room.spectators.find((s) => s.id === meta.id);
        broadcastRoom(room, {
          type: 'chat',
          id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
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
        const sender =
          room.players.find((p) => p.id === meta.id) ??
          room.spectators.find((s) => s.id === meta.id);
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
        if (typeof msg.name === 'string' && msg.name.trim()) {
          me.name = msg.name.trim().slice(0, 16);
        }
        if (typeof msg.colorId === 'string' && DEFAULT_COLORS.includes(msg.colorId)) {
          const taken = room.players.some((p) => p.id !== me.id && p.colorId === msg.colorId);
          if (!taken) me.colorId = msg.colorId;
        }
        if (typeof msg.hatId === 'string') {
          me.hatId = msg.hatId.slice(0, 24);
        }
        if (typeof msg.skinId === 'string') {
          me.skinId = msg.skinId.slice(0, 24);
        }
        if (typeof msg.petId === 'string') {
          me.petId = msg.petId.slice(0, 24);
        }
        if (typeof msg.ready === 'boolean') {
          me.ready = msg.ready;
        }
        publishRoomToLan(room);
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        return;
      }

      if (type === 'update_settings') {
        if (room.hostId !== meta.id || room.inGame) return;
        if (typeof msg.password === 'string') {
          room.password = cleanPassword(msg.password);
        }
        room.settings = sanitizeSettings(
          room.settings,
          ((msg.settings as Record<string, unknown>) || msg) as Record<string, unknown>,
        );
        publishRoomToLan(room);
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        broadcastRoomsList();
        return;
      }

      if (type === 'kick_player') {
        if (room.hostId !== meta.id) return;
        const targetId = String(msg.targetId || '');
        if (!targetId || targetId === meta.id) return;
        const target = room.players.find((p) => p.id === targetId);
        if (!target) return;
        room.players = room.players.filter((p) => p.id !== targetId);
        delete room.dropshipPoses[targetId];
        if (target.ws) {
          sendJson(target.ws, { type: 'kicked', message: 'Oda kurucusu seni odadan çıkardı.' });
          const tm = wsMeta.get(target.ws);
          if (tm) tm.roomCode = null;
        }
        publishRoomToLan(room);
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        broadcastRoomsList();
        return;
      }

      if (type === 'start_match') {
        if (room.hostId !== meta.id) return;
        room.inGame = true;
        room.rematchVotes = [];
        room.dropshipPoses = {};
        room.lastCheckpoint = null;
        publishRoomToLan(room);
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
        room.rematchVotes = [];
        room.dropshipPoses = {};
        room.lastCheckpoint = null;
        publishRoomToLan(room);
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        broadcastRoomsList();
        return;
      }

      if (type === 'dropship_pose') {
        if (room.inGame) return;
        const rawPose = (msg.pose && typeof msg.pose === 'object' ? msg.pose : msg) as Record<
          string,
          unknown
        >;
        const clamp = (v: unknown, min: number, max: number, fb: number) =>
          typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
        const pose: AmongDropshipPose = {
          playerId: meta.id,
          x: Number(clamp(rawPose.x, 190, 730, 460).toFixed(1)),
          y: Number(clamp(rawPose.y, 130, 440, 290).toFixed(1)),
          vx: Number(clamp(rawPose.vx, -1, 1, 0).toFixed(2)),
          vy: Number(clamp(rawPose.vy, -1, 1, 0).toFixed(2)),
          facing: rawPose.facing === -1 ? -1 : 1,
          moving: Boolean(rawPose.moving),
          inLaptop: Boolean(rawPose.inLaptop),
        };
        room.dropshipPoses[meta.id] = pose;
        const dropIfSlow = pose.moving;
        const payload = { type: 'dropship_pose', pose };
        for (const p of room.players) {
          if (p.id !== meta.id && p.connected && p.ws) {
            sendJson(p.ws, payload, dropIfSlow);
          }
        }
        for (const s of room.spectators) {
          sendJson(s.ws, payload, dropIfSlow);
        }
        return;
      }

      if (type === 'host_checkpoint') {
        if (room.hostId !== meta.id || !room.inGame) return;
        if (!isSafeAction(msg.checkpoint, 384 * 1024)) return;
        // Stored ONLY in server RAM; never broadcast to clients!
        room.lastCheckpoint = msg.checkpoint;
        return;
      }

      if (type === 'client_action') {
        if (!isSafeAction(msg.action, 64 * 1024)) return;
        const host = room.players.find((p) => p.id === room.hostId);
        if (host && host.id !== meta.id) {
          sendJson(host.ws, {
            type: 'client_action',
            fromId: meta.id,
            action: msg.action,
          });
        }
        return;
      }

      if (type === 'host_view') {
        if (room.hostId !== meta.id) return;
        const targetId = typeof msg.targetPlayerId === 'string' ? msg.targetPlayerId : '';
        let serialized: string;
        try {
          serialized = JSON.stringify({ type: 'host_view', view: msg.view });
        } catch {
          return;
        }
        const pushRaw = (sock: AliveWebSocket | null) => {
          if (!sock || sock.readyState !== WebSocket.OPEN) return;
          if (sock.bufferedAmount > MAX_CLIENT_BUFFER_BYTES) return;
          try {
            sock.send(serialized);
          } catch {
            // ignore
          }
        };
        if (targetId === '__SPECTATORS__') {
          for (const s of room.spectators) {
            pushRaw(s.ws);
          }
          return;
        }
        if (targetId) {
          const target = room.players.find((p) => p.id === targetId);
          if (target) pushRaw(target.ws);
          return;
        }
        for (const p of room.players) {
          if (p.id !== meta.id) pushRaw(p.ws);
        }
        return;
      }

      if (type === 'match_end') {
        if (room.hostId !== meta.id) return;
        room.rematchVotes = [];
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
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

      if (type === 'rematch_vote') {
        if (!room.rematchVotes.includes(meta.id)) {
          room.rematchVotes.push(meta.id);
        }
        const connectedCount = Math.max(1, room.players.filter((p) => p.connected).length);
        if (room.rematchVotes.length >= connectedCount) {
          room.inGame = true;
          room.rematchVotes = [];
          room.lastCheckpoint = null;
          const snap = serializeRoom(room);
          for (const p of room.players) {
            sendJson(p.ws, { type: 'match_start', room: snap, spectator: false, rematch: true });
          }
          for (const s of room.spectators) {
            sendJson(s.ws, { type: 'match_start', room: snap, spectator: true, rematch: true });
          }
        } else {
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        }
      }
    });

    ws.on('close', () => {
      const m = wsMeta.get(ws);
      if (m) chatLimiter.clear(m.id);
      leaveCurrentRoom(ws, false);
      wsMeta.delete(ws);
    });
  });
}
