import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import type { RawData, WebSocket, WebSocketServer } from 'ws';

export const MAX_CLIENT_MESSAGE_BYTES = 64 * 1024;
export const MAX_WS_ROOMS = 64;
export const MAX_WS_CONNECTIONS = 256;

const BUILTIN_ALLOWED_ORIGINS = new Set([
  'https://play.sunstudio.com.tr',
  'https://sunstudio.com.tr',
  'https://www.sunstudio.com.tr',
  'https://ev.sunstudio.com.tr',
  'https://sunify.sunstudio.com.tr',
]);

export function resolveAllowedCorsOrigin(rawOrigin: string | undefined): string | null {
  if (!rawOrigin || typeof rawOrigin !== 'string') return null;
  const origin = rawOrigin.trim();
  if (!origin) return null;
  if (BUILTIN_ALLOWED_ORIGINS.has(origin)) return origin;

  const extra = String(process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (extra.includes(origin)) return origin;

  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return origin;
    }
  } catch {
    return null;
  }
  return null;
}

export function buildCorsHeaders(
  req: IncomingMessage,
  methods = 'GET, POST, OPTIONS',
  allowHeaders = 'Content-Type',
): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': allowHeaders,
    Vary: 'Origin',
  };
  const allowed = resolveAllowedCorsOrigin(
    typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
  );
  if (allowed) {
    headers['Access-Control-Allow-Origin'] = allowed;
  }
  return headers;
}

export function hasProxyForwardHeaders(req: IncomingMessage): boolean {
  const h = req.headers;
  return Boolean(
    (typeof h['x-forwarded-for'] === 'string' && h['x-forwarded-for'].trim()) ||
      (typeof h['cf-connecting-ip'] === 'string' && h['cf-connecting-ip'].trim()) ||
      (typeof h.forwarded === 'string' && h.forwarded.trim()),
  );
}

export function isStrictLoopbackRequest(req: IncomingMessage): boolean {
  if (hasProxyForwardHeaders(req)) return false;
  const addr = (req.socket?.remoteAddress || '').trim();
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

export function validateAdminRequest(
  req: IncomingMessage,
  configuredPassword: string | undefined = process.env.ADMIN_PASSWORD,
): 'ok' | 'disabled' | 'unauthorized' {
  const secret = String(configuredPassword ?? '').trim();
  if (secret.length < 8) return 'disabled';
  const hdr = req.headers['x-admin-password'];
  const provided = typeof hdr === 'string' ? hdr.trim() : '';
  if (!provided) return 'unauthorized';
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(secret, 'utf8');
  if (a.length !== b.length) return 'unauthorized';
  return crypto.timingSafeEqual(a, b) ? 'ok' : 'unauthorized';
}

export interface HeartbeatWebSocket extends WebSocket {
  lastSeenAt?: number;
}

export function attachWsHeartbeat(
  wss: WebSocketServer,
  httpServer: { on: (event: string, listener: (...args: any[]) => void) => void },
  onDead: (ws: HeartbeatWebSocket) => void,
  pingIntervalMs = 30_000,
  timeoutMs = 90_000,
): ReturnType<typeof setInterval> {
  const timer = setInterval(() => {
    const now = Date.now();
    wss.clients.forEach((client) => {
      const ws = client as HeartbeatWebSocket;
      const last = ws.lastSeenAt ?? now;
      if (now - last > timeoutMs) {
        onDead(ws);
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        return;
      }
      try {
        if (ws.readyState === 1) ws.ping();
      } catch {
        // ignore
      }
    });
  }, pingIntervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  httpServer.on('close', () => clearInterval(timer));
  return timer;
}

export function sendCorsResponseHeaders(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  extra: Record<string, string> = {},
  allowHeaders = 'Content-Type',
): void {
  res.writeHead(status, {
    ...buildCorsHeaders(req, 'GET, POST, OPTIONS', allowHeaders),
    ...extra,
  });
}
export const CLIENT_MESSAGE_TYPES = new Set([
  'ping',
  'list_rooms',
  'create_room',
  'join_room',
  'join_spectator',
  'leave_room',
  'resume_session',
  'update_member',
  'update_settings',
  'start_match',
  'return_lobby',
  'client_input',
  'host_state',
  'host_snapshot',
  'client_action',
  'crate_ready',
  'host_view',
  'host_checkpoint',
  'dropship_pose',
  'rtc_signal',
  'imperium_action',
  'player_action',
  'turn_ready',
  'sync_state',
  'match_end',
  'kick_player',
  'rematch_vote',
  'chat',
  'emote',
  'party_create',
  'party_join',
  'party_leave',
  'party_ready',
  'party_chat',
  'party_launch',
  'party_room_ready',
  'party_kick',
]);

export function parseClientMessage(
  raw: RawData,
  maxBytes: number = MAX_CLIENT_MESSAGE_BYTES,
): Record<string, unknown> | null {
  const bytes =
    typeof raw === 'string'
      ? Buffer.byteLength(raw)
      : Buffer.isBuffer(raw)
        ? raw.byteLength
        : Buffer.concat(raw).byteLength;
  if (bytes > maxBytes) return null;
  try {
    const text =
      typeof raw === 'string'
        ? raw
        : Buffer.isBuffer(raw)
          ? raw.toString('utf8')
          : Buffer.concat(raw).toString('utf8');
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const message = value as Record<string, unknown>;
    return typeof message.type === 'string' && CLIENT_MESSAGE_TYPES.has(message.type)
      ? message
      : null;
  } catch {
    return null;
  }
}

export function sendProtocolError(
  send: (payload: unknown) => void,
  code: string,
  message: string,
): void {
  send({ type: 'error', message, error: { code, message } });
}

export function isSafeAction(value: unknown, maxBytes: number = 16 * 1024): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    return Buffer.byteLength(JSON.stringify(value)) <= maxBytes;
  } catch {
    return false;
  }
}

export function cleanPassword(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, 16) : '';
}

export function cleanChatText(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 220) : '';
}

export function cleanEmote(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, 48) : '';
}

export function createReconnectToken(): string {
  return crypto.randomBytes(12).toString('hex');
}

export interface RateLimiter {
  allow: (key: string, nowMs?: number) => boolean;
  clear: (key: string) => void;
}

export function createRateLimiter(maxPerWindow: number, windowMs: number): RateLimiter {
  const buckets = new Map<string, number[]>();
  return {
    allow(key: string, nowMs = Date.now()): boolean {
      const cutoff = nowMs - windowMs;
      const list = (buckets.get(key) ?? []).filter((t) => t > cutoff);
      if (list.length >= maxPerWindow) {
        buckets.set(key, list);
        return false;
      }
      list.push(nowMs);
      buckets.set(key, list);
      return true;
    },
    clear(key: string): void {
      buckets.delete(key);
    },
  };
}
