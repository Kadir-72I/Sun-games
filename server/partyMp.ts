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
  createRateLimiter,
  parseClientMessage,
  sendProtocolError,
} from './mpCommon';

interface AliveWebSocket extends WebSocket {
  lastSeenAt?: number;
}

export interface PartyMember {
  id: string;
  profileId: string;
  name: string;
  avatarId: string;
  ready: boolean;
  currentGame: string | null;
  connected: boolean;
  ws: AliveWebSocket;
}

export interface PartyChatMessage {
  id: string;
  fromId: string;
  fromName: string;
  text: string;
  ts: number;
}

interface PartyRoom {
  code: string;
  leaderId: string;
  members: PartyMember[];
  chat: PartyChatMessage[];
  activeLaunchId: string | null;
  activeGameId: string | null;
}

const MAX_PARTY_SIZE = 10;

function makePartyCode(existing: Map<string, PartyRoom>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 40; i++) {
    let code = '';
    for (let j = 0; j < 4; j++) code += chars[Math.floor(Math.random() * chars.length)];
    if (!existing.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

function sendJson(ws: AliveWebSocket, payload: unknown): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore
  }
}

function serializeParty(party: PartyRoom) {
  return {
    code: party.code,
    leaderId: party.leaderId,
    activeGameId: party.activeGameId,
    members: party.members.map((m) => ({
      id: m.id,
      profileId: m.profileId,
      name: m.name,
      avatarId: m.avatarId,
      ready: m.ready,
      currentGame: m.currentGame,
      connected: m.connected,
    })),
    chat: party.chat.slice(-40),
  };
}

function broadcastParty(party: PartyRoom, payload: unknown): void {
  const data = JSON.stringify(payload);
  for (const m of party.members) {
    if (m.ws.readyState === WebSocket.OPEN) {
      try {
        m.ws.send(data);
      } catch {
        // ignore
      }
    }
  }
}

export function attachPartyRoomServer(httpServer: {
  on: (event: string, listener: (...args: any[]) => void) => void;
}): void {
  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 32 * 1024,
  });
  const parties = new Map<string, PartyRoom>();
  const socketInfo = new Map<AliveWebSocket, { memberId: string; party: PartyRoom | null }>();
  const chatLimiter = createRateLimiter(8, 5000);
  const partyActionLimiter = createRateLimiter(12, 10_000);
  let seq = 1;
  let msgSeq = 1;

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname !== '/ws/party') return;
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

  const leaveCurrentParty = (ws: AliveWebSocket) => {
    const info = socketInfo.get(ws);
    if (!info || !info.party) return;
    const party = info.party;
    info.party = null;

    const idx = party.members.findIndex((m) => m.id === info.memberId);
    if (idx >= 0) party.members.splice(idx, 1);

    if (party.members.length === 0) {
      parties.delete(party.code);
      return;
    }

    if (party.leaderId === info.memberId) {
      party.leaderId = party.members[0].id;
    }
    broadcastParty(party, { type: 'party_state', party: serializeParty(party) });
  };

  attachWsHeartbeat(wss, httpServer, (aws) => leaveCurrentParty(aws), 30_000, 90_000);

  wss.on('connection', (rawWs) => {
    const ws = rawWs as AliveWebSocket;
    ws.lastSeenAt = Date.now();
    ws.on('pong', () => {
      ws.lastSeenAt = Date.now();
    });
    const memberId = `pt_${seq++}_${Math.random().toString(36).slice(2, 6)}`;
    socketInfo.set(ws, { memberId, party: null });

    sendJson(ws, {
      type: 'party_welcome',
      memberId,
      localHost: lanDiscovery.getLocalHostAddress(),
    });

    ws.on('message', (raw) => {
      ws.lastSeenAt = Date.now();
      const msg = parseClientMessage(raw, 16 * 1024);
      if (!msg) return;
      const type = msg.type as string;

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', t: msg.t });
        return;
      }

      const info = socketInfo.get(ws);
      if (!info) return;

      if (type === 'party_create') {
        if (!partyActionLimiter.allow(memberId)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı parti işlemi yapıyorsun.');
          return;
        }
        if (parties.size >= MAX_WS_ROOMS) {
          sendProtocolError((p) => sendJson(ws, p), 'SERVER_FULL', 'Sunucu maksimum parti kapasitesine ulaştı.');
          return;
        }
        leaveCurrentParty(ws);
        const code = makePartyCode(parties);
        const name = String(msg.name || 'Oyuncu').trim().slice(0, 22) || 'Oyuncu';
        const profileId = String(msg.profileId || memberId).trim().slice(0, 64);
        const avatarId = String(msg.avatarId || 'mask').trim().slice(0, 24);
        const party: PartyRoom = {
          code,
          leaderId: memberId,
          members: [
            {
              id: memberId,
              profileId,
              name,
              avatarId,
              ready: true,
              currentGame: null,
              connected: true,
              ws,
            },
          ],
          chat: [],
          activeLaunchId: null,
          activeGameId: null,
        };
        parties.set(code, party);
        info.party = party;
        sendJson(ws, { type: 'party_state', party: serializeParty(party) });
        return;
      }

      if (type === 'party_join') {
        if (!partyActionLimiter.allow(memberId)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı katılım denemesi yapıyorsun.');
          return;
        }
        const code = String(msg.code || '').trim().toUpperCase();
        const party = parties.get(code);
        if (!party) {
          sendProtocolError((p) => sendJson(ws, p), 'PARTY_NOT_FOUND', `${code} kodlu parti bulunamadı.`);
          return;
        }
        if (party.members.length >= MAX_PARTY_SIZE) {
          sendProtocolError((p) => sendJson(ws, p), 'PARTY_FULL', 'Parti dolu (maksimum 10 kişi).');
          return;
        }
        leaveCurrentParty(ws);
        const name = String(msg.name || 'Oyuncu').trim().slice(0, 22) || 'Oyuncu';
        const profileId = String(msg.profileId || memberId).trim().slice(0, 64);
        const avatarId = String(msg.avatarId || 'mask').trim().slice(0, 24);
        party.members.push({
          id: memberId,
          profileId,
          name,
          avatarId,
          ready: false,
          currentGame: null,
          connected: true,
          ws,
        });
        info.party = party;
        broadcastParty(party, { type: 'party_state', party: serializeParty(party) });
        return;
      }

      if (type === 'party_leave') {
        leaveCurrentParty(ws);
        sendJson(ws, { type: 'party_state', party: null });
        return;
      }

      const party = info.party;
      if (!party) return;

      if (type === 'party_ready') {
        const me = party.members.find((m) => m.id === memberId);
        if (!me) return;
        me.ready = Boolean(msg.ready);
        if (typeof msg.currentGame === 'string' || msg.currentGame === null) {
          me.currentGame = msg.currentGame;
        }
        broadcastParty(party, { type: 'party_state', party: serializeParty(party) });
        return;
      }

      if (type === 'party_chat') {
        if (!chatLimiter.allow(memberId)) {
          sendProtocolError((p) => sendJson(ws, p), 'RATE_LIMIT', 'Çok hızlı mesaj gönderiyorsun.');
          return;
        }
        const text = cleanChatText(msg.text);
        if (!text) return;
        const me = party.members.find((m) => m.id === memberId);
        if (!me) return;
        const chatMsg: PartyChatMessage = {
          id: `pm_${msgSeq++}`,
          fromId: me.id,
          fromName: me.name,
          text,
          ts: Date.now(),
        };
        party.chat.push(chatMsg);
        if (party.chat.length > 40) party.chat.shift();
        broadcastParty(party, { type: 'party_chat', message: chatMsg });
        return;
      }

      if (type === 'party_kick') {
        if (party.leaderId !== memberId) return;
        const targetId = String(msg.targetId || '');
        if (!targetId || targetId === memberId) return;
        const idx = party.members.findIndex((m) => m.id === targetId);
        if (idx < 0) return;
        const [removed] = party.members.splice(idx, 1);
        const targetInfo = socketInfo.get(removed.ws);
        if (targetInfo) targetInfo.party = null;
        sendJson(removed.ws, { type: 'party_kicked', message: 'Parti lideri tarafından çıkarıldın.' });
        sendJson(removed.ws, { type: 'party_state', party: null });
        broadcastParty(party, { type: 'party_state', party: serializeParty(party) });
        return;
      }

      if (type === 'party_launch') {
        if (party.leaderId !== memberId) return;
        const gameId = String(msg.gameId || '').trim();
        if (!gameId) return;
        const launchId = `ln_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        party.activeLaunchId = launchId;
        party.activeGameId = gameId;
        broadcastParty(party, {
          type: 'party_launch',
          launchId,
          gameId,
          leaderId: memberId,
          hostAddress: lanDiscovery.getLocalHostAddress(),
        });
        broadcastParty(party, { type: 'party_state', party: serializeParty(party) });
        return;
      }

      if (type === 'party_room_ready') {
        if (party.leaderId !== memberId) return;
        const gameId = String(msg.gameId || party.activeGameId || '').trim();
        const roomCode = String(msg.code || '').trim().toUpperCase();
        if (!gameId || !roomCode) return;
        broadcastParty(party, {
          type: 'party_room_ready',
          launchId: msg.launchId ?? party.activeLaunchId,
          gameId,
          code: roomCode,
          password: typeof msg.password === 'string' ? msg.password : '',
          hostAddress: typeof msg.hostAddress === 'string' ? msg.hostAddress : '',
        });
      }
    });

    ws.on('close', () => {
      chatLimiter.clear(memberId);
      leaveCurrentParty(ws);
      socketInfo.delete(ws);
    });
  });
}
