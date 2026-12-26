import type http from 'http';
import os from 'os';
import type { Duplex } from 'stream';
import { lanDiscovery } from './lanDiscovery.ts';
import { leaderboardStore } from './leaderboardStore.ts';
import { tunnelManager } from './tunnelManager.ts';

export type AnnouncementLevel = 'info' | 'event' | 'warning';

export interface LiveAnnouncement {
  text: string;
  level: AnnouncementLevel;
  createdAt: number;
  expiresAt: number;
}

export interface MaintenanceState {
  enabled: boolean;
  message: string;
  updatedAt: number;
}

export interface AdminLogEntry {
  id: number;
  ts: number;
  level: 'info' | 'warn' | 'action';
  category: 'WS' | 'WEB' | 'ADMIN' | 'SYSTEM';
  message: string;
}

export interface ActiveClientRecord {
  id: number;
  ip: string;
  device: string;
  game: string;
  path: string;
  connectedAt: number;
  socket: Duplex;
}

const MAX_LOGS = 120;
const MAX_HISTORY = 12;

export const WS_GAME_LABELS: Record<string, string> = {
  '/ws/strike': 'SUN STRIKE 2',
  '/ws/among': 'AMONG SUN',
  '/ws/monopoly': 'SUN MONOPOLY',
  '/ws/buckshot': 'BUCKSHOT',
  '/ws/imperium': 'IMPERIUM',
  '/ws/brawl': 'SUN BRAWL',
  '/ws/solaris': 'SOLARIS',
  '/ws/party': 'PARTI',
};

export function getClientIpFromReq(req: http.IncomingMessage): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  const raw = req.socket?.remoteAddress || 'bilinmiyor';
  return raw.replace(/^::ffff:/, '');
}

export function getDeviceTagFromReq(req: http.IncomingMessage): string {
  const ua = String(req.headers['user-agent'] || '');
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad/i.test(ua)) return 'iOS';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Macintosh|Mac OS/i.test(ua)) return 'Mac';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Tarayıcı';
}

function getLanIpv4List(): string[] {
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

class AdminControlStore {
  private activeConns = new Map<number, ActiveClientRecord>();
  private recentVisits = new Map<string, { ip: string; device: string; lastSeen: number; visits: number }>();
  private logs: AdminLogEntry[] = [];
  private announcementHistory: Array<{ text: string; level: AnnouncementLevel; createdAt: number }> = [];
  private liveAnnouncement: LiveAnnouncement | null = null;
  private maintenance: MaintenanceState = {
    enabled: false,
    message: 'Sunucuda planlı bakım çalışması yapılıyor. Kısa süre içinde geri döneceğiz.',
    updatedAt: Date.now(),
  };
  private nextConnId = 1;
  private nextLogId = 1;
  private serverMeta = {
    port: Number(process.env.PORT || 5173),
    packed: false,
    mode: 'standalone' as 'standalone' | 'vite-dev',
  };

  constructor() {
    this.pushLog('info', 'SYSTEM', 'Sun Studio Admin Kontrol Merkezi başlatıldı.');
  }

  setServerMeta(patch: Partial<{ port: number; packed: boolean; mode: 'standalone' | 'vite-dev' }>): void {
    this.serverMeta = { ...this.serverMeta, ...patch };
  }

  pushLog(level: AdminLogEntry['level'], category: AdminLogEntry['category'], message: string): void {
    this.logs.unshift({
      id: this.nextLogId++,
      ts: Date.now(),
      level,
      category,
      message: message.slice(0, 260),
    });
    if (this.logs.length > MAX_LOGS) {
      this.logs.length = MAX_LOGS;
    }
  }

  clearLogs(): void {
    this.logs = [];
    this.pushLog('action', 'ADMIN', 'Admin log geçmişi temizlendi.');
  }

  recordWebVisit(req: http.IncomingMessage): { isNewWindow: boolean; ip: string; device: string; totalVisitors: number } {
    const ip = getClientIpFromReq(req);
    const device = getDeviceTagFromReq(req);
    const now = Date.now();
    const prev = this.recentVisits.get(ip);
    const isNewWindow = !prev || now - prev.lastSeen > 60_000;
    this.recentVisits.set(ip, {
      ip,
      device,
      lastSeen: now,
      visits: (prev?.visits ?? 0) + (isNewWindow ? 1 : 0),
    });
    if (isNewWindow) {
      this.pushLog('info', 'WEB', `Portal ziyareti: ${ip} (${device})`);
    }
    return { isNewWindow, ip, device, totalVisitors: this.recentVisits.size };
  }

  registerWsConnection(
    req: http.IncomingMessage,
    socket: Duplex,
    pathname: string,
    gameLabel: string,
  ): {
    id: number;
    ip: string;
    device: string;
    totalConns: number;
    uniqueIps: number;
    onClose: () => { durationSec: number; remainingConns: number; uniqueIps: number } | null;
  } {
    const id = this.nextConnId++;
    const ip = getClientIpFromReq(req);
    const device = getDeviceTagFromReq(req);
    const record: ActiveClientRecord = {
      id,
      ip,
      device,
      game: gameLabel,
      path: pathname,
      connectedAt: Date.now(),
      socket,
    };
    this.activeConns.set(id, record);
    const uniqueIps = new Set(Array.from(this.activeConns.values()).map((c) => c.ip)).size;
    this.pushLog('info', 'WS', `[+] ${gameLabel} bağlantısı: ${ip} (${device})`);

    return {
      id,
      ip,
      device,
      totalConns: this.activeConns.size,
      uniqueIps,
      onClose: () => {
        if (!this.activeConns.has(id)) return null;
        this.activeConns.delete(id);
        const durationSec = Math.max(1, Math.round((Date.now() - record.connectedAt) / 1000));
        const remUnique = new Set(Array.from(this.activeConns.values()).map((c) => c.ip)).size;
        this.pushLog('info', 'WS', `[-] ${gameLabel} ayrıldı: ${ip} (${durationSec}sn)`);
        return { durationSec, remainingConns: this.activeConns.size, uniqueIps: remUnique };
      },
    };
  }

  disconnectClient(connId: number): boolean {
    const rec = this.activeConns.get(connId);
    if (!rec) return false;
    this.activeConns.delete(connId);
    try {
      rec.socket.destroy();
    } catch {
      // ignore
    }
    this.pushLog('warn', 'ADMIN', `Bağlantı sonlandırıldı: #${connId} • ${rec.ip} (${rec.game})`);
    return true;
  }

  getActiveConnections(): ActiveClientRecord[] {
    return Array.from(this.activeConns.values());
  }

  getAnnouncement(): LiveAnnouncement | null {
    if (this.liveAnnouncement && Date.now() > this.liveAnnouncement.expiresAt) {
      this.liveAnnouncement = null;
    }
    return this.liveAnnouncement;
  }

  setAnnouncement(text: string, durationMinutes = 30, level: AnnouncementLevel = 'info'): LiveAnnouncement | null {
    const cleaned = String(text ?? '').trim().slice(0, 220);
    if (!cleaned) {
      this.liveAnnouncement = null;
      this.pushLog('action', 'ADMIN', 'Aktif küresel duyuru kaldırıldı.');
      return null;
    }
    const mins = Math.max(1, Math.min(1440, Number(durationMinutes) || 30));
    const safeLevel: AnnouncementLevel =
      level === 'event' || level === 'warning' ? level : 'info';
    const now = Date.now();
    this.liveAnnouncement = {
      text: cleaned,
      level: safeLevel,
      createdAt: now,
      expiresAt: now + mins * 60_000,
    };
    this.announcementHistory.unshift({ text: cleaned, level: safeLevel, createdAt: now });
    if (this.announcementHistory.length > MAX_HISTORY) {
      this.announcementHistory.length = MAX_HISTORY;
    }
    this.pushLog('action', 'ADMIN', `Duyuru yayınlandı (${mins}dk, ${safeLevel}): "${cleaned}"`);
    return this.liveAnnouncement;
  }

  getMaintenance(): MaintenanceState {
    return this.maintenance;
  }

  setMaintenance(enabled: boolean, message?: string): MaintenanceState {
    const cleaned =
      typeof message === 'string' && message.trim()
        ? message.trim().slice(0, 220)
        : this.maintenance.message;
    this.maintenance = {
      enabled: Boolean(enabled),
      message: cleaned,
      updatedAt: Date.now(),
    };
    this.pushLog(
      enabled ? 'warn' : 'action',
      'ADMIN',
      enabled ? `Bakım modu AÇILDI: "${cleaned}"` : 'Bakım modu KAPATILDI.',
    );
    return this.maintenance;
  }

  getPublicAnnouncementPayload() {
    return {
      announcement: this.getAnnouncement(),
      maintenance: this.getMaintenance(),
    };
  }

  buildAdminStatusPayload(httpPort?: number) {
    const now = Date.now();
    const mem = process.memoryUsage();
    const clients = Array.from(this.activeConns.values()).map((c) => ({
      id: c.id,
      ip: c.ip,
      device: c.device,
      game: c.game,
      path: c.path,
      durationSec: Math.max(1, Math.round((now - c.connectedAt) / 1000)),
    }));
    const uniqueIps = new Set(clients.map((c) => c.ip)).size;
    const rooms = lanDiscovery.listAllRooms().map((r) => ({
      code: r.code,
      game: r.game,
      hostName: r.hostName,
      hostIp: r.hostIp,
      port: r.port,
      playerCount: r.playerCount,
      maxPlayers: r.maxPlayers,
      inGame: r.inGame,
      label: r.label,
      isLocal: r.isLocal,
      hasPassword: Boolean(r.hasPassword),
      spectatorCount: Number(r.spectatorCount || 0),
    }));
    const totalRoomPlayers = rooms.reduce((sum, r) => sum + (Number(r.playerCount) || 0), 0);
    const lb = leaderboardStore.getLeaderboard('all', 20);
    const tunnel = tunnelManager.getStatus();

    const perGameStats: Record<string, { connections: number; rooms: number; players: number }> = {};
    const touchGame = (key: string) => {
      if (!perGameStats[key]) perGameStats[key] = { connections: 0, rooms: 0, players: 0 };
      return perGameStats[key];
    };
    for (const c of clients) {
      touchGame(c.game).connections += 1;
    }
    const ROOM_GAME_LABELS: Record<string, string> = {
      strike: 'SUN STRIKE 2',
      among: 'AMONG SUN',
      monopoly: 'SUN MONOPOLY',
      buckshot: 'BUCKSHOT',
      imperium: 'IMPERIUM',
      brawl: 'SUN BRAWL',
      solaris: 'SOLARIS',
    };
    for (const r of rooms) {
      const label = ROOM_GAME_LABELS[r.game] ?? r.game.toUpperCase();
      const bucket = touchGame(label);
      bucket.rooms += 1;
      bucket.players += Number(r.playerCount) || 0;
    }

    return {
      ok: true,
      serverTime: now,
      uptimeSec: Math.round(process.uptime()),
      memoryMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      heapTotalMb: Math.round(mem.heapTotal / (1024 * 1024)),
      cpuCores: os.cpus().length,
      platform: `${os.platform()} (${os.arch()})`,
      hostname: os.hostname(),
      nodeVersion: process.version,
      port: httpPort ?? this.serverMeta.port,
      packed: this.serverMeta.packed,
      mode: this.serverMeta.mode,
      lanIps: getLanIpv4List(),
      localHost: lanDiscovery.getLocalHostAddress(),
      tunnel: {
        phase: tunnel.phase,
        publicUrl: tunnel.publicUrl,
        provider: tunnel.provider,
        error: tunnel.error,
      },
      activeConnections: clients.length,
      uniqueIps,
      visitorCount: this.recentVisits.size,
      totalRoomPlayers,
      clients,
      rooms,
      perGameStats,
      announcement: this.getAnnouncement(),
      announcementHistory: this.announcementHistory,
      maintenance: this.getMaintenance(),
      leaderboard: {
        players: lb.players,
        recentMatches: lb.recentMatches,
      },
      logs: this.logs,
    };
  }
}

export const adminStore = new AdminControlStore();
