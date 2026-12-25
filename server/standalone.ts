import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { spawn } from 'child_process';
import { attachSolarisRoomServer } from './mpPlugin';
import { attachImperiumRoomServer } from './imperiumMp';
import { attachBrawlRoomServer } from './brawlMp';
import { attachBuckshotRoomServer } from './buckshotMp';
import { attachAmongSunRoomServer } from './amongSunMp';
import { attachMonopolyRoomServer } from './monopolyMp';
import { attachSunStrikeRoomServer } from './sunStrikeMp';
import { attachPartyRoomServer } from './partyMp';
import { handleMpApiRequest } from './mpApiRouter';
import { lanDiscovery } from './lanDiscovery';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wasm': 'application/wasm',
};

// Closed-source SUNPAK01 binary archive reader (serves entire game from a single packed .pak file!)
const PAK_MAGIC = 'SUNPAK01';
const PAK_KEY = [0x53, 0x75, 0x6e, 0x47, 0x61, 0x6d, 0x65, 0x73, 0x2d, 0x50, 0x41, 0x4b, 0x32, 0x30, 0x32, 0x36];

interface PakEntry {
  o: number;
  s: number;
  m: string;
}

class SunPakArchive {
  private fd: number;
  private entries = new Map<string, PakEntry>();

  constructor(pakPath: string) {
    this.fd = fs.openSync(pakPath, 'r');
    const header = Buffer.alloc(12);
    fs.readSync(this.fd, header, 0, 12, 0);
    if (header.subarray(0, 8).toString('ascii') !== PAK_MAGIC) {
      throw new Error('Gecersiz SUNPAK01 paketi');
    }
    const indexLen = header.readUInt32LE(8);
    const indexBuf = Buffer.alloc(indexLen);
    fs.readSync(this.fd, indexBuf, 0, indexLen, 12);
    for (let i = 0; i < indexBuf.length; i++) {
      indexBuf[i] ^= PAK_KEY[i & 15] ^ ((i * 7) & 0xff);
    }
    const parsed = JSON.parse(indexBuf.toString('utf8')) as Record<string, PakEntry>;
    for (const [key, val] of Object.entries(parsed)) {
      this.entries.set(key, val);
    }
  }

  readAsset(rawUrl: string): { data: Buffer; mime: string; isHtml: boolean } | null {
    const clean = '/' + rawUrl.replace(/^\/+/, '').replace(/\\/g, '/');
    const key = clean === '/' ? '/index.html' : clean;
    const entry = this.entries.get(key) ?? this.entries.get('/index.html');
    if (!entry) return null;
    const buf = Buffer.allocUnsafe(entry.s);
    fs.readSync(this.fd, buf, 0, entry.s, entry.o);
    for (let i = 0; i < buf.length; i++) {
      buf[i] ^= PAK_KEY[i & 15] ^ ((i * 13) & 0xff);
    }
    const isHtml = entry.m.startsWith('text/html');
    return { data: buf, mime: entry.m, isHtml };
  }
}

// Global safety nets so a random client disconnect or malformed socket NEVER kills the server
process.on('uncaughtException', (err) => {
  console.error('[Sun Games Server] Yakalanan hata:', err?.message ?? err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Sun Games Server] Yakalanan promise hatası:', reason);
});

const execDir = process.execPath ? path.dirname(path.resolve(process.execPath)) : process.cwd();
const argScript = process.argv[1];
const scriptDir =
  argScript && !argScript.includes('~BUN') && !argScript.startsWith('/$bunfs')
    ? path.dirname(path.resolve(argScript))
    : execDir;

// Prefer closed-source binary game.pak if present; otherwise fall back to loose dist/ directory
const pakCandidates = [
  process.env.SUN_PAK_FILE ? path.resolve(process.env.SUN_PAK_FILE) : '',
  path.join(scriptDir, 'game.pak'),
  path.join(scriptDir, 'data', 'game.pak'),
].filter(Boolean);

let pakArchive: SunPakArchive | null = null;
for (const candidate of pakCandidates) {
  if (fs.existsSync(candidate)) {
    try {
      pakArchive = new SunPakArchive(candidate);
      break;
    } catch (err) {
      console.error('[Sun Games] Paket yukleme hatasi:', (err as Error)?.message);
    }
  }
}

const distCandidates = [
  process.env.SUN_DIST_DIR ? path.resolve(process.env.SUN_DIST_DIR) : '',
  path.resolve(process.cwd(), 'dist'),
  path.resolve(scriptDir, '..', 'dist'),
  path.resolve(scriptDir, 'dist'),
].filter(Boolean);
const distDir =
  distCandidates.find((d) => fs.existsSync(path.join(d, 'index.html'))) ??
  distCandidates[0];
const BASE_PORT = Number(process.env.PORT || 5173);
const MAX_PORT = BASE_PORT + 17; // Fallback range: 5173..5190
const AUTO_OPEN = process.env.SUN_AUTO_OPEN === '1';

let activePort = BASE_PORT;

function getLanIpv4Addresses(): string[] {
  const ips: string[] = [];
  try {
    const nets = os.networkInterfaces();
    for (const iface of Object.values(nets)) {
      if (!iface) continue;
      for (const info of iface) {
        if (info.family === 'IPv4' && !info.internal && info.address) {
          ips.push(info.address);
        }
      }
    }
  } catch {
    // ignore
  }
  return ips;
}

function openDefaultBrowser(url: string): void {
  try {
    if (process.platform === 'win32') {
      const child = spawn('cmd.exe', ['/c', 'start', '', url], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
    } else if (process.platform === 'darwin') {
      const child = spawn('open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    } else {
      const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    }
  } catch {
    // Browser launch is best-effort
  }
}

function probeExistingSunGames(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: '/health', timeout: 750 },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            const data = JSON.parse(body) as { ok?: boolean; among?: boolean };
            resolve(Boolean(data?.ok && data?.among));
          } catch {
            resolve(false);
          }
        });
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

const WS_GAME_LABELS: Record<string, string> = {
  '/ws/strike': 'SUN STRIKE 2',
  '/ws/among': 'AMONG SUN',
  '/ws/monopoly': 'SUN MONOPOLY',
  '/ws/buckshot': 'BUCKSHOT',
  '/ws/imperium': 'IMPERIUM',
  '/ws/brawl': 'SUN BRAWL',
  '/ws/solaris': 'SOLARIS',
  '/ws/party': 'PARTI',
};

function getClientIp(req: http.IncomingMessage): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  const raw = req.socket?.remoteAddress || 'bilinmiyor';
  return raw.replace(/^::ffff:/, '');
}

function getDeviceTag(req: http.IncomingMessage): string {
  const ua = String(req.headers['user-agent'] || '');
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad/i.test(ua)) return 'iOS';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Macintosh|Mac OS/i.test(ua)) return 'Mac';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Tarayici';
}

function nowTimeStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

interface ActiveConnInfo {
  id: number;
  ip: string;
  device: string;
  game: string;
  connectedAt: number;
}

const activeConns = new Map<number, ActiveConnInfo>();
const recentWebVisits = new Map<string, number>();
let nextConnLogId = 1;

const ADMIN_PASSWORD = String(process.env.ADMIN_PASSWORD || 'sunstudio2026');
let liveAnnouncement: { text: string; createdAt: number; expiresAt: number } | null = null;

function isAuthorizedAdmin(req: http.IncomingMessage): boolean {
  const hdr = req.headers['x-admin-password'];
  const provided = typeof hdr === 'string' ? hdr.trim() : '';
  if (!provided) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(ADMIN_PASSWORD, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sendCorsJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-admin-password',
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer((req, res) => {
  try {
    const rawUrl = (req.url || '/').split('?')[0];

    if (req.method === 'OPTIONS' && rawUrl.startsWith('/api/admin/')) {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, x-admin-password',
      });
      res.end();
      return;
    }

    // Public active announcement endpoint
    if (rawUrl === '/api/announcement') {
      if (liveAnnouncement && Date.now() > liveAnnouncement.expiresAt) {
        liveAnnouncement = null;
      }
      sendCorsJson(res, 200, { announcement: liveAnnouncement });
      return;
    }

    // Protected Web Admin status endpoint
    if (rawUrl === '/api/admin/status') {
      if (!isAuthorizedAdmin(req)) {
        sendCorsJson(res, 401, { ok: false, error: 'Yetkisiz.' });
        return;
      }
      if (liveAnnouncement && Date.now() > liveAnnouncement.expiresAt) {
        liveAnnouncement = null;
      }
      const now = Date.now();
      const clients = Array.from(activeConns.values()).map((c) => ({
        id: c.id,
        ip: c.ip,
        device: c.device,
        game: c.game,
        durationSec: Math.max(1, Math.round((now - c.connectedAt) / 1000)),
      }));
      const uniqueIps = new Set(clients.map((c) => c.ip)).size;
      sendCorsJson(res, 200, {
        ok: true,
        uptimeSec: Math.round(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        nodeVersion: process.version,
        activeConnections: clients.length,
        uniqueIps,
        visitorCount: recentWebVisits.size,
        clients,
        rooms: lanDiscovery.listAllRooms().map((r) => ({
          code: r.code,
          game: r.game,
          hostName: r.hostName,
          playerCount: r.playerCount,
          maxPlayers: r.maxPlayers,
          inGame: r.inGame,
        })),
        announcement: liveAnnouncement,
      });
      return;
    }

    // Protected Web Admin announcement broadcast endpoint
    if (rawUrl === '/api/admin/announce' && req.method === 'POST') {
      if (!isAuthorizedAdmin(req)) {
        sendCorsJson(res, 401, { ok: false, error: 'Yetkisiz.' });
        return;
      }
      const chunks: Buffer[] = [];
      let total = 0;
      req.on('data', (c: Buffer) => {
        total += c.length;
        if (total <= 4096) chunks.push(c);
      });
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
            text?: string;
            durationMinutes?: number;
          };
          const text = String(body.text ?? '').trim().slice(0, 220);
          if (!text) {
            liveAnnouncement = null;
          } else {
            const mins = Math.max(1, Math.min(1440, Number(body.durationMinutes) || 30));
            liveAnnouncement = {
              text,
              createdAt: Date.now(),
              expiresAt: Date.now() + mins * 60_000,
            };
          }
          sendCorsJson(res, 200, { ok: true, announcement: liveAnnouncement });
        } catch {
          sendCorsJson(res, 400, { ok: false, error: 'Gecersiz JSON.' });
        }
      });
      return;
    }

    // Log unique web portal visits (throttled to once per 60s per IP)
    if (rawUrl === '/' || rawUrl === '/index.html') {
      const ip = getClientIp(req);
      const last = recentWebVisits.get(ip) ?? 0;
      if (Date.now() - last > 60_000) {
        recentWebVisits.set(ip, Date.now());
        console.log(
          `[${nowTimeStr()}] [WEB] SITE ACILDI  | IP: ${ip} (${getDeviceTag(req)}) | Ziyaretci: ${recentWebVisits.size}`,
        );
      }
    }

    // Health check endpoint for diagnostics, load-balanced multi-server probing & readiness check
    if (rawUrl === '/health') {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        });
        res.end();
        return;
      }
      const allRooms = lanDiscovery.listAllRooms();
      const activePlayers = allRooms.reduce((sum, r) => sum + (Number(r.playerCount) || 0), 0);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end(
        JSON.stringify({
          ok: true,
          port: activePort,
          packed: Boolean(pakArchive),
          rooms: allRooms.length,
          players: activePlayers,
          solaris: true,
          imperium: true,
          brawl: true,
          buckshot: true,
          among: true,
          monopoly: true,
          strike: true,
          party: true,
          tunnel: true,
          leaderboard: true,
        }),
      );
      return;
    }

    // Unified HTTP API router (/api/rooms, /api/ping, /api/tunnel/*, /api/leaderboard, /api/match-result)
    if (handleMpApiRequest(req, res, activePort)) {
      return;
    }

    // Closed-source binary .pak streaming mode (ZERO loose game files on disk!)
    if (pakArchive) {
      let decodedUrl = rawUrl;
      try {
        decodedUrl = decodeURIComponent(rawUrl);
      } catch {
        // keep rawUrl
      }
      const asset = pakArchive.readAsset(decodedUrl);
      if (!asset) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': asset.mime,
        'Content-Length': asset.data.length,
        'Cache-Control': asset.isHtml ? 'no-cache' : 'public, max-age=3600',
      });
      res.end(asset.data);
      return;
    }

    // Fallback loose dist/ mode for development
    const safePath = path.normalize(rawUrl).replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(distDir, safePath === '/' || safePath === '\\' ? 'index.html' : safePath);

    if (!filePath.startsWith(distDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const isHashedAsset = rawUrl.startsWith('/assets/') || ext === '.glb' || ext === '.woff2';
    const cacheControl =
      ext === '.html'
        ? 'no-cache'
        : isHashedAsset
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600';
    const compressible =
      ext === '.js' || ext === '.mjs' || ext === '.css' || ext === '.html' || ext === '.json' || ext === '.svg';
    const acceptsGzip = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));

    if (compressible && acceptsGzip) {
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Encoding': 'gzip',
        Vary: 'Accept-Encoding',
        'Cache-Control': cacheControl,
      });
      const stream = fs.createReadStream(filePath);
      const gz = zlib.createGzip({ level: 6 });
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end('Dosya okunamadi');
      });
      stream.pipe(gz).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': cacheControl,
      });
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end('Dosya okunamadi');
      });
      stream.pipe(res);
    }
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end('Sun Games Sunucu Hatasi');
  }
});

// Live WebSocket connection & disconnect monitor in CMD
server.on('upgrade', (req, socket) => {
  const pathname = (req.url || '/').split('?')[0];
  const gameLabel = WS_GAME_LABELS[pathname];
  if (!gameLabel) return;
  const connId = nextConnLogId++;
  const ip = getClientIp(req);
  const device = getDeviceTag(req);
  const info: ActiveConnInfo = { id: connId, ip, device, game: gameLabel, connectedAt: Date.now() };
  activeConns.set(connId, info);
  const uniqueIps = new Set(Array.from(activeConns.values()).map((c) => c.ip)).size;
  console.log(
    `[${nowTimeStr()}] [+] BAGLANDI     | ${gameLabel.padEnd(12)} | IP: ${ip} (${device}) | Aktif Baglanti: ${activeConns.size} (${uniqueIps} PC)`,
  );
  socket.once('close', () => {
    if (!activeConns.has(connId)) return;
    activeConns.delete(connId);
    const durSec = Math.max(1, Math.round((Date.now() - info.connectedAt) / 1000));
    const remIps = new Set(Array.from(activeConns.values()).map((c) => c.ip)).size;
    console.log(
      `[${nowTimeStr()}] [-] AYRILDI      | ${gameLabel.padEnd(12)} | IP: ${ip} (${device}) | Sure: ${durSec}sn | Kalan: ${activeConns.size} (${remIps} PC)`,
    );
  });
});

// Periodic 30s live dashboard summary in CMD when players/rooms are active
const statusLogTimer = setInterval(() => {
  const rooms = lanDiscovery.listAllRooms();
  if (activeConns.size === 0 && rooms.length === 0) return;
  const byIp = new Map<string, { device: string; games: Set<string> }>();
  for (const c of activeConns.values()) {
    let rec = byIp.get(c.ip);
    if (!rec) {
      rec = { device: c.device, games: new Set() };
      byIp.set(c.ip, rec);
    }
    rec.games.add(c.game);
  }
  console.log('');
  console.log(`--- [${nowTimeStr()}] CANLI DURUM: ${byIp.size} Bagli PC/Cihaz | ${rooms.length} Acik Oda ---`);
  for (const [ip, rec] of byIp.entries()) {
    console.log(`    * ${ip.padEnd(16)} (${rec.device.padEnd(8)}) -> ${Array.from(rec.games).join(', ')}`);
  }
  for (const r of rooms) {
    console.log(`    # ODA [${r.code}] ${r.game.toUpperCase()} | ${r.playerCount}/${r.maxPlayers} oyuncu | ${r.inGame ? 'MACTA' : 'LOBIDE'} | Kurucu: ${r.hostName}`);
  }
  console.log('------------------------------------------------------------------');
}, 30_000);
if (typeof statusLogTimer.unref === 'function') statusLogTimer.unref();

// Attach all 7 multiplayer WebSocket room servers
attachSolarisRoomServer(server as unknown as Parameters<typeof attachSolarisRoomServer>[0]);
attachImperiumRoomServer(server);
attachBrawlRoomServer(server);
attachBuckshotRoomServer(server);
attachAmongSunRoomServer(server);
attachMonopolyRoomServer(server);
attachSunStrikeRoomServer(server);
attachPartyRoomServer(server);

const onListening = () => {
  lanDiscovery.setHttpPort(activePort);
  const localUrl = `http://localhost:${activePort}`;
  const lanIps = getLanIpv4Addresses();

  console.log('');
  console.log('  ======================================================');
  console.log('    SUN GAMES HAZIR! Tarayicida aciliyor...');
  console.log(`    Yerel Adres : ${localUrl}`);
  for (const ip of lanIps) {
    console.log(`    LAN / Ag    : http://${ip}:${activePort}`);
  }
  console.log('    Oyunu kapatmak icin bu pencereyi kapatabilirsin.');
  console.log('  ======================================================');
  console.log('');

  if (AUTO_OPEN) {
    setTimeout(() => openDefaultBrowser(localUrl), 350);
  }
};

let triedIpv4Fallback = false;

function startListening(port: number): void {
  activePort = port;
  triedIpv4Fallback = false;
  try {
    server.listen({ port: activePort, host: '::', ipv6Only: false }, onListening);
  } catch {
    triedIpv4Fallback = true;
    server.listen(activePort, '0.0.0.0', onListening);
  }
}

server.on('error', (err: NodeJS.ErrnoException) => {
  if (!triedIpv4Fallback && (err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL')) {
    triedIpv4Fallback = true;
    server.listen(activePort, '0.0.0.0', onListening);
    return;
  }
  if (err.code === 'EADDRINUSE') {
    const busyPort = activePort;
    probeExistingSunGames(busyPort).then((alreadyRunning) => {
      if (alreadyRunning) {
        const url = `http://localhost:${busyPort}`;
        console.log(`\n  [BILGI] Sun Games zaten ${url} adresinde calisiyor!`);
        if (AUTO_OPEN) {
          console.log('  Varsayilan tarayici aciliyor...\n');
          openDefaultBrowser(url);
        }
        process.exit(0);
      }
      if (busyPort < MAX_PORT) {
        console.log(`  [BILGI] Port ${busyPort} mesgul, port ${busyPort + 1} deneniyor...`);
        startListening(busyPort + 1);
      } else {
        console.error(`\n  [HATA] ${BASE_PORT}-${MAX_PORT} arasi tum portlar mesgul!`);
        process.exit(1);
      }
    });
    return;
  }
  console.error('[Sun Games Server] Dinleme hatasi:', err.message);
});

startListening(BASE_PORT);
