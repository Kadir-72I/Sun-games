import dgram from 'dgram';
import os from 'os';

export type SunGameMpKind = 'solaris' | 'imperium' | 'brawl' | 'buckshot' | 'among' | 'monopoly' | 'strike';

export function isSupportedLanGame(game: unknown): game is SunGameMpKind {
  return (
    game === 'solaris' ||
    game === 'imperium' ||
    game === 'brawl' ||
    game === 'buckshot' ||
    game === 'among' ||
    game === 'monopoly' ||
    game === 'strike'
  );
}

export interface PublicRoomListing {
  game: SunGameMpKind;
  code: string;
  hostName: string;
  hostIp: string;
  port: number;
  playerCount: number;
  maxPlayers: number;
  inGame: boolean;
  label: string;
  isLocal: boolean;
  hasPassword?: boolean;
  spectatorCount?: number;
}

interface RemoteRoomEntry extends PublicRoomListing {
  instanceId: string;
  expiresAt: number;
}

const DISCOVERY_PORT = Number(process.env.SUN_LAN_DISCOVERY_PORT || 41234);
const MULTICAST_ADDR = '239.255.41.23';
const INSTANCE_ID = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;

let cachedLanIp = '';
let cachedLanIpAt = 0;

export function getPrimaryLanIp(): string {
  const now = Date.now();
  if (cachedLanIp && now - cachedLanIpAt < 30_000) {
    return cachedLanIp;
  }
  try {
    const nets = os.networkInterfaces();
    const candidates: string[] = [];
    for (const [ifaceName, list] of Object.entries(nets)) {
      if (!list) continue;
      // Skip obvious virtual/docker adapters when real Wi-Fi/Ethernet exists
      const lower = ifaceName.toLowerCase();
      const isVirtual =
        lower.includes('docker') ||
        lower.includes('veth') ||
        lower.includes('br-') ||
        lower.includes('vbox') ||
        lower.includes('vmnet');
      for (const info of list) {
        if (info.family === 'IPv4' && !info.internal && info.address) {
          if (!isVirtual) {
            cachedLanIp = info.address;
            cachedLanIpAt = now;
            return info.address;
          }
          candidates.push(info.address);
        }
      }
    }
    if (candidates.length > 0) {
      cachedLanIp = candidates[0];
      cachedLanIpAt = now;
      return candidates[0];
    }
  } catch {
    // ignore
  }
  return cachedLanIp || '127.0.0.1';
}

function getBroadcastAddresses(): string[] {
  const targets = new Set<string>(['255.255.255.255']);
  try {
    const nets = os.networkInterfaces();
    for (const list of Object.values(nets)) {
      if (!list) continue;
      for (const info of list) {
        if (info.family !== 'IPv4' || info.internal || !info.address || !info.netmask) continue;
        const ipParts = info.address.split('.').map(Number);
        const maskParts = info.netmask.split('.').map(Number);
        if (ipParts.length === 4 && maskParts.length === 4) {
          const bcast = ipParts.map((p, i) => (p | (~maskParts[i] & 255)) & 255).join('.');
          targets.add(bcast);
        }
      }
    }
  } catch {
    // ignore
  }
  return Array.from(targets);
}

class LanDiscoveryHub {
  private httpPort = Number(process.env.PORT || 5173);
  private localRooms = new Map<string, PublicRoomListing>();
  private remoteRooms = new Map<string, RemoteRoomEntry>();
  private listeners = new Set<() => void>();
  private udpSocket: dgram.Socket | null = null;
  private beaconTimer: ReturnType<typeof setInterval> | null = null;
  private started = false;

  setHttpPort(port: number): void {
    if (Number.isFinite(port) && port > 0) {
      this.httpPort = port;
    }
  }

  getLocalHostAddress(): string {
    const cloudHost =
      process.env.RENDER_EXTERNAL_HOSTNAME ||
      process.env.RENDER_EXTERNAL_URL ||
      process.env.RAILWAY_PUBLIC_DOMAIN ||
      (process.env.FLY_APP_NAME ? `${process.env.FLY_APP_NAME}.fly.dev` : '') ||
      process.env.PUBLIC_HOST ||
      '';
    if (cloudHost.trim()) {
      return cloudHost
        .trim()
        .replace(/^https?:\/\//i, '')
        .replace(/^wss?:\/\//i, '')
        .replace(/\/.*$/, '');
    }
    return `${getPrimaryLanIp()}:${this.httpPort}`;
  }

  start(): void {
    if (this.started) return;
    this.started = true;

    try {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      this.udpSocket = sock;

      sock.on('error', () => {
        // School firewalls or restricted environments may block UDP; fail silently & keep HTTP/WS 100% alive!
      });

      sock.on('message', (msg, rinfo) => {
        try {
          const data = JSON.parse(msg.toString('utf8')) as {
            v?: number;
            instanceId?: string;
            port?: number;
            rooms?: PublicRoomListing[];
          };
          if (data.v !== 1 || !data.instanceId || data.instanceId === INSTANCE_ID) return;
          const remoteIp = rinfo.address;
          const remotePort = Number(data.port) || 5173;
          const now = Date.now();
          let changed = false;

          // Replace rooms previously advertised by this remote instance
          const incomingKeys = new Set<string>();
          for (const r of data.rooms ?? []) {
            if (!r || !r.code || !isSupportedLanGame(r.game)) {
              continue;
            }
            const key = `${r.game}:${r.code}:${data.instanceId}`;
            incomingKeys.add(key);
            const prev = this.remoteRooms.get(key);
            const next: RemoteRoomEntry = {
              game: r.game,
              code: r.code,
              hostName: String(r.hostName || 'Oyuncu').slice(0, 20),
              hostIp: remoteIp,
              port: remotePort,
              playerCount: Number(r.playerCount) || 1,
              maxPlayers:
                Number(r.maxPlayers) ||
                (r.game === 'imperium'
                  ? 8
                  : r.game === 'buckshot'
                    ? 2
                    : 4),
              inGame: Boolean(r.inGame),
              label: String(r.label || '').slice(0, 40),
              isLocal: false,
              hasPassword: Boolean(r.hasPassword),
              spectatorCount: Number(r.spectatorCount) || 0,
              instanceId: data.instanceId,
              expiresAt: now + 6000,
            };
            if (
              !prev ||
              prev.playerCount !== next.playerCount ||
              prev.inGame !== next.inGame ||
              prev.label !== next.label ||
              prev.hasPassword !== next.hasPassword ||
              prev.spectatorCount !== next.spectatorCount
            ) {
              changed = true;
            }
            this.remoteRooms.set(key, next);
          }

          for (const [k, v] of this.remoteRooms.entries()) {
            if (v.instanceId === data.instanceId && !incomingKeys.has(k)) {
              this.remoteRooms.delete(k);
              changed = true;
            }
          }

          if (changed) this.notify();
        } catch {
          // ignore malformed UDP packets
        }
      });

      sock.bind(DISCOVERY_PORT, () => {
        try {
          sock.setBroadcast(true);
        } catch {
          // ignore
        }
        try {
          sock.addMembership(MULTICAST_ADDR);
          sock.setMulticastTTL(2);
          sock.setMulticastLoopback(true);
        } catch {
          // ignore multicast errors on restricted adapters
        }
      });
    } catch {
      this.udpSocket = null;
    }

    // Periodic LAN broadcast & stale-entry reaper
    this.beaconTimer = setInterval(() => {
      const now = Date.now();
      let pruned = false;
      for (const [k, v] of this.remoteRooms.entries()) {
        if (v.expiresAt < now) {
          this.remoteRooms.delete(k);
          pruned = true;
        }
      }
      if (pruned) this.notify();
      this.broadcastNow();
    }, 1500);

    // Don't hold process open on shutdown
    if (typeof this.beaconTimer.unref === 'function') {
      this.beaconTimer.unref();
    }
  }

  private broadcastNow(): void {
    const sock = this.udpSocket;
    if (!sock) return;
    try {
      const payload = JSON.stringify({
        v: 1,
        instanceId: INSTANCE_ID,
        port: this.httpPort,
        rooms: Array.from(this.localRooms.values()),
      });
      const buf = Buffer.from(payload, 'utf8');
      const targets = getBroadcastAddresses();
      targets.push(MULTICAST_ADDR);
      for (const addr of targets) {
        try {
          sock.send(buf, 0, buf.length, DISCOVERY_PORT, addr);
        } catch {
          // ignore single interface failure
        }
      }
      // Optional explicit UDP peer endpoints (e.g. "127.0.0.1:41235,192.168.1.50:41234")
      const extraPeers = (process.env.SUN_LAN_PEERS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const peer of extraPeers) {
        const [host, portStr] = peer.split(':');
        const port = Number(portStr) || DISCOVERY_PORT;
        if (host && Number.isFinite(port) && port > 0) {
          try {
            sock.send(buf, 0, buf.length, port, host);
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore
    }
  }

  upsertLocalRoom(room: Omit<PublicRoomListing, 'hostIp' | 'port' | 'isLocal'>): void {
    const key = `${room.game}:${room.code}`;
    this.localRooms.set(key, {
      ...room,
      hostIp: getPrimaryLanIp(),
      port: this.httpPort,
      isLocal: true,
    });
    this.broadcastNow();
    this.notify();
  }

  removeLocalRoom(game: SunGameMpKind, code: string): void {
    const key = `${game}:${code}`;
    if (this.localRooms.delete(key)) {
      this.broadcastNow();
      this.notify();
    }
  }

  listRooms(game: SunGameMpKind): PublicRoomListing[] {
    const out: PublicRoomListing[] = [];
    const seenCodes = new Set<string>();
    for (const r of this.localRooms.values()) {
      if (r.game === game) {
        out.push({ ...r, hostIp: getPrimaryLanIp(), port: this.httpPort, isLocal: true });
        seenCodes.add(r.code);
      }
    }
    const now = Date.now();
    for (const r of this.remoteRooms.values()) {
      if (r.game === game && r.expiresAt >= now && !seenCodes.has(r.code)) {
        out.push({
          game: r.game,
          code: r.code,
          hostName: r.hostName,
          hostIp: r.hostIp,
          port: r.port,
          playerCount: r.playerCount,
          maxPlayers: r.maxPlayers,
          inGame: r.inGame,
          label: r.label,
          isLocal: false,
          hasPassword: Boolean(r.hasPassword),
          spectatorCount: Number(r.spectatorCount) || 0,
        });
        seenCodes.add(r.code);
      }
    }
    return out;
  }

  listAllRooms(): PublicRoomListing[] {
    const games: SunGameMpKind[] = ['strike', 'monopoly', 'among', 'brawl', 'imperium', 'solaris', 'buckshot'];
    return games.flatMap((g) => this.listRooms(g));
  }

  findRemoteRoomByCode(game: SunGameMpKind, code: string): PublicRoomListing | null {
    const upper = code.trim().toUpperCase();
    const now = Date.now();
    for (const r of this.remoteRooms.values()) {
      if (r.game === game && r.code === upper && r.expiresAt >= now) {
        return {
          game: r.game,
          code: r.code,
          hostName: r.hostName,
          hostIp: r.hostIp,
          port: r.port,
          playerCount: r.playerCount,
          maxPlayers: r.maxPlayers,
          inGame: r.inGame,
          label: r.label,
          isLocal: false,
        };
      }
    }
    return null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  }
}

export const lanDiscovery = new LanDiscoveryHub();
