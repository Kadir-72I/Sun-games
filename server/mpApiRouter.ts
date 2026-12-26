import type { IncomingMessage, ServerResponse } from 'http';
import { lanDiscovery } from './lanDiscovery.ts';
import {
  leaderboardStore,
  type MatchResultInput,
  type MpLeaderboardGame,
} from './leaderboardStore.ts';
import {
  buildCorsHeaders,
  createRateLimiter,
  hasProxyForwardHeaders,
  isStrictLoopbackRequest,
  validateAdminRequest,
} from './mpCommon.ts';
import { tunnelManager } from './tunnelManager.ts';

const MAX_BODY_BYTES = 16 * 1024;
const matchResultLimiter = createRateLimiter(10, 60_000);

function sendJson(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  payload: unknown,
): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...buildCorsHeaders(req, 'GET, POST, OPTIONS', 'Content-Type, x-admin-password'),
  });
  res.end(JSON.stringify(payload));
}

function getRequesterKey(req: IncomingMessage): string {
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function canUseTunnelApi(req: IncomingMessage): boolean {
  if (hasProxyForwardHeaders(req)) return false;
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_REMOTE_TUNNEL_API !== 'true') {
    return false;
  }
  return isStrictLoopbackRequest(req);
}

function readJsonBody(req: IncomingMessage): Promise<unknown | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

/**
 * Shared HTTP API handler mounted by both Vite dev/preview (mpPlugin.ts) and standalone.ts.
 * Returns true if the request was handled by this router.
 */
export function handleMpApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  httpPort: number,
): boolean {
  const rawFullUrl = req.url || '/';
  const [rawPath, rawQuery = ''] = rawFullUrl.split('?');

  if (!rawPath.startsWith('/api/')) return false;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, buildCorsHeaders(req, 'GET, POST, OPTIONS', 'Content-Type, x-admin-password'));
    res.end();
    return true;
  }

  if (rawPath === '/api/ping' && req.method === 'GET') {
    sendJson(req, res, 200, { ok: true, ts: Date.now() });
    return true;
  }

  if (rawPath === '/api/rooms' && req.method === 'GET') {
    sendJson(req, res, 200, {
      ok: true,
      localHost: lanDiscovery.getLocalHostAddress(),
      publicUrl: tunnelManager.getPublicUrl(),
      rooms: lanDiscovery.listAllRooms(),
    });
    return true;
  }

  if (rawPath === '/api/tunnel/status' && req.method === 'GET') {
    sendJson(req, res, 200, { ok: true, ...tunnelManager.getStatus() });
    return true;
  }

  if (rawPath === '/api/tunnel/start' && req.method === 'POST') {
    if (!canUseTunnelApi(req)) {
      sendJson(req, res, 403, {
        ok: false,
        error: 'Tünel yalnızca yerel loopback üzerinden ve geliştirme modunda başlatılabilir.',
      });
      return true;
    }
    const sp = new URLSearchParams(rawQuery);
    const rawProv = sp.get('provider');
    const provider: 'auto' | 'ssh' | 'cloudflared' =
      rawProv === 'ssh' || rawProv === 'cloudflared' ? rawProv : 'auto';
    tunnelManager
      .start(httpPort, provider)
      .then((status) => sendJson(req, res, 200, { ok: status.phase === 'running', ...status }))
      .catch(() => sendJson(req, res, 500, { ok: false, error: 'Tünel başlatılırken hata oluştu.' }));
    return true;
  }

  if (rawPath === '/api/tunnel/stop' && req.method === 'POST') {
    if (!canUseTunnelApi(req)) {
      sendJson(req, res, 403, {
        ok: false,
        error: 'Tünel yalnızca yerel loopback üzerinden ve geliştirme modunda durdurulabilir.',
      });
      return true;
    }
    const status = tunnelManager.stop();
    sendJson(req, res, 200, { ok: true, ...status });
    return true;
  }

  if (rawPath === '/api/leaderboard' && req.method === 'GET') {
    const sp = new URLSearchParams(rawQuery);
    const gameParam = (sp.get('game') || 'all') as 'all' | MpLeaderboardGame;
    const limit = Number(sp.get('limit') || 25);
    const allowedGames = new Set([
      'all',
      'among',
      'brawl',
      'imperium',
      'solaris',
      'buckshot',
      'monopoly',
      'strike',
    ]);
    const game = allowedGames.has(gameParam) ? gameParam : 'all';
    const data = leaderboardStore.getLeaderboard(game, limit);
    sendJson(req, res, 200, { ok: true, game, ...data });
    return true;
  }

  if (rawPath === '/api/match-result' && req.method === 'POST') {
    const ipKey = getRequesterKey(req);
    if (!matchResultLimiter.allow(ipKey)) {
      sendJson(req, res, 429, { ok: false, error: 'Çok fazla maç sonucu isteği gönderildi.' });
      return true;
    }
    const isTrustedInternal =
      isStrictLoopbackRequest(req) || validateAdminRequest(req) === 'ok';
    if (!isTrustedInternal && process.env.NODE_ENV === 'production') {
      sendJson(req, res, 403, {
        ok: false,
        error: 'Doğrulanmamış dış maç sonucu yazımı üretimde kapalıdır.',
      });
      return true;
    }
    readJsonBody(req)
      .then((body) => {
        if (!body || typeof body !== 'object') {
          sendJson(req, res, 400, { ok: false, error: 'Geçersiz JSON gövdesi.' });
          return;
        }
        const rec = body as MatchResultInput & { roomCode?: string };
        if (!isTrustedInternal) {
          const code = typeof rec.roomCode === 'string' ? rec.roomCode.trim().toUpperCase() : '';
          const hasMatchingRoom =
            code.length >= 4 &&
            lanDiscovery.listAllRooms().some((r) => r.code === code && r.game === rec.game);
          if (!hasMatchingRoom) {
            sendJson(req, res, 403, {
              ok: false,
              error: 'Maç sonucu yalnızca doğrulanmış aktif oda oturumundan kaydedilebilir.',
            });
            return;
          }
        }
        const result = leaderboardStore.recordMatch(rec);
        sendJson(req, res, result.ok ? 200 : 400, result);
      })
      .catch(() => sendJson(req, res, 500, { ok: false, error: 'Maç sonucu kaydedilemedi.' }));
    return true;
  }

  sendJson(req, res, 404, { ok: false, error: 'API uç noktası bulunamadı.' });
  return true;
}
