import type { IncomingMessage, ServerResponse } from 'http';
import { lanDiscovery } from './lanDiscovery';
import {
  leaderboardStore,
  type MatchResultInput,
  type MpLeaderboardGame,
} from './leaderboardStore';
import { tunnelManager } from './tunnelManager';

const MAX_BODY_BYTES = 16 * 1024;

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(payload));
}

function isLocalOrLanRequest(req: IncomingMessage): boolean {
  const addr = req.socket?.remoteAddress || '';
  if (!addr) return true;
  if (addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1') return true;
  if (addr.startsWith('192.168.') || addr.startsWith('::ffff:192.168.')) return true;
  if (addr.startsWith('10.') || addr.startsWith('::ffff:10.')) return true;
  if (/^(::ffff:)?172\.(1[6-9]|2\d|3[0-1])\./.test(addr)) return true;
  return false;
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
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (rawPath === '/api/ping' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, ts: Date.now() });
    return true;
  }

  if (rawPath === '/api/rooms' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      localHost: lanDiscovery.getLocalHostAddress(),
      publicUrl: tunnelManager.getPublicUrl(),
      rooms: lanDiscovery.listAllRooms(),
    });
    return true;
  }

  if (rawPath === '/api/tunnel/status' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, ...tunnelManager.getStatus() });
    return true;
  }

  if (rawPath === '/api/tunnel/start' && req.method === 'POST') {
    if (!isLocalOrLanRequest(req)) {
      sendJson(res, 403, { ok: false, error: 'Tünel yalnızca yerel ağdan başlatılabilir.' });
      return true;
    }
    const sp = new URLSearchParams(rawQuery);
    const rawProv = sp.get('provider');
    const provider: 'auto' | 'ssh' | 'cloudflared' =
      rawProv === 'ssh' || rawProv === 'cloudflared' ? rawProv : 'auto';
    tunnelManager
      .start(httpPort, provider)
      .then((status) => sendJson(res, 200, { ok: status.phase === 'running', ...status }))
      .catch(() => sendJson(res, 500, { ok: false, error: 'Tünel başlatılırken hata oluştu.' }));
    return true;
  }

  if (rawPath === '/api/tunnel/stop' && req.method === 'POST') {
    if (!isLocalOrLanRequest(req)) {
      sendJson(res, 403, { ok: false, error: 'Tünel yalnızca yerel ağdan durdurulabilir.' });
      return true;
    }
    const status = tunnelManager.stop();
    sendJson(res, 200, { ok: true, ...status });
    return true;
  }

  if (rawPath === '/api/leaderboard' && req.method === 'GET') {
    const sp = new URLSearchParams(rawQuery);
    const gameParam = (sp.get('game') || 'all') as 'all' | MpLeaderboardGame;
    const limit = Number(sp.get('limit') || 25);
    const allowedGames = new Set(['all', 'among', 'brawl', 'imperium', 'solaris', 'buckshot', 'monopoly', 'strike']);
    const game = allowedGames.has(gameParam) ? gameParam : 'all';
    const data = leaderboardStore.getLeaderboard(game, limit);
    sendJson(res, 200, { ok: true, game, ...data });
    return true;
  }

  if (rawPath === '/api/match-result' && req.method === 'POST') {
    readJsonBody(req)
      .then((body) => {
        if (!body || typeof body !== 'object') {
          sendJson(res, 400, { ok: false, error: 'Geçersiz JSON gövdesi.' });
          return;
        }
        const result = leaderboardStore.recordMatch(body as MatchResultInput);
        sendJson(res, result.ok ? 200 : 400, result);
      })
      .catch(() => sendJson(res, 500, { ok: false, error: 'Maç sonucu kaydedilemedi.' }));
    return true;
  }

  sendJson(res, 404, { ok: false, error: 'API uç noktası bulunamadı.' });
  return true;
}
