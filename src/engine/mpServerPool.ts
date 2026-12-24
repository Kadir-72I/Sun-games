export interface MpServerNodeStatus {
  host: string;
  label: string;
  online: boolean;
  pingMs: number | null;
  players: number;
  rooms: number;
  score: number;
  checkedAt: number;
}

export interface MpServerPoolSnapshot {
  hosts: string[];
  statuses: MpServerNodeStatus[];
  activeHost: string;
  manualHost: string | null;
  probing: boolean;
}

const POOL_STORAGE_KEY = 'sun_games_mp_server_pool_v1';
const MANUAL_HOST_KEY = 'sun_games_mp_manual_host_v1';

/**
 * Built-in default servers so "Çoklu Sunucu Havuzu" always shows BOTH
 * Render (7/24 HTTPS) and Ev PC (direkt bağlantılı) out of the box!
 */
const DEFAULT_POOL_HOSTS: string[] = [
  'wss://sun-games.onrender.com',
  'http://ev.sunstudio.com.tr',
];

function cleanHostUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const isHttp = /^http:\/\//i.test(trimmed) || /^ws:\/\//i.test(trimmed);
  const cleaned = trimmed
    .replace(/^https?:\/\//i, '')
    .replace(/^wss?:\/\//i, '')
    .replace(/\/.*$/, '');
  if (!cleaned) return '';
  const isLocal =
    /^localhost(?::\d+)?$/i.test(cleaned) ||
    /^(127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(cleaned);
  return isHttp || isLocal ? cleaned : `wss://${cleaned}`;
}

export function hostToLabel(host: string): string {
  return host.replace(/^wss?:\/\//i, '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
}

function hostToHealthUrl(host: string): string {
  const clean = hostToLabel(host);
  const isLocal =
    /^localhost(?::\d+)?$/i.test(clean) ||
    /^(127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(clean);
  const proto = host.startsWith('wss://') || !isLocal ? 'https:' : 'http:';
  return `${proto}//${clean}/health`;
}

function readEnvHosts(): string[] {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const rawList = [env?.VITE_WS_HOSTS, env?.VITE_WS_HOST]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(',');
    if (!rawList) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const part of rawList.split(/[\s,;]+/)) {
      const h = cleanHostUrl(part);
      if (h && !seen.has(h)) {
        seen.add(h);
        out.push(h);
      }
    }
    return out;
  } catch {
    return [];
  }
}

function readStoredCustomHosts(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(POOL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((v) => cleanHostUrl(String(v || ''))).filter(Boolean);
  } catch {
    return [];
  }
}

function readStoredManualHost(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(MANUAL_HOST_KEY);
    const cleaned = raw ? cleanHostUrl(raw) : '';
    return cleaned || null;
  } catch {
    return null;
  }
}

let bestAutoHost = '';
let manualHost: string | null = readStoredManualHost();
let probing = false;
let latestStatuses: MpServerNodeStatus[] = [];
const listeners = new Set<(snap: MpServerPoolSnapshot) => void>();

export function getConfiguredServerPool(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const h of [...readEnvHosts(), ...DEFAULT_POOL_HOSTS, ...readStoredCustomHosts()]) {
    if (h && !seen.has(h)) {
      seen.add(h);
      out.push(h);
    }
  }
  return out;
}

/**
 * Returns the active remote backend host (e.g. 'wss://sun-games-1.onrender.com')
 * or '' when running single-server same-origin.
 */
export function getActiveBackendHost(): string {
  const pool = getConfiguredServerPool();
  if (manualHost && (pool.includes(manualHost) || pool.length === 0)) {
    return manualHost;
  }
  if (bestAutoHost && pool.includes(bestAutoHost)) {
    return bestAutoHost;
  }
  return pool[0] ?? '';
}

export function getServerPoolSnapshot(): MpServerPoolSnapshot {
  return {
    hosts: getConfiguredServerPool(),
    statuses: latestStatuses,
    activeHost: getActiveBackendHost(),
    manualHost,
    probing,
  };
}

function emitPoolUpdate(): void {
  const snap = getServerPoolSnapshot();
  for (const fn of listeners) {
    try {
      fn(snap);
    } catch {
      // ignore
    }
  }
}

export function subscribeServerPool(fn: (snap: MpServerPoolSnapshot) => void): () => void {
  listeners.add(fn);
  fn(getServerPoolSnapshot());
  return () => {
    listeners.delete(fn);
  };
}

export function setManualServerHost(host: string | null): void {
  manualHost = host ? cleanHostUrl(host) : null;
  try {
    if (manualHost) localStorage.setItem(MANUAL_HOST_KEY, manualHost);
    else localStorage.removeItem(MANUAL_HOST_KEY);
  } catch {
    // ignore
  }
  emitPoolUpdate();
}

export function addCustomPoolServer(rawHost: string): void {
  const h = cleanHostUrl(rawHost);
  if (!h) return;
  const existing = readStoredCustomHosts();
  if (!existing.includes(h)) {
    try {
      localStorage.setItem(POOL_STORAGE_KEY, JSON.stringify([...existing, h]));
    } catch {
      // ignore
    }
  }
  emitPoolUpdate();
  void probeServerPool();
}

export function removeCustomPoolServer(rawHost: string): void {
  const h = cleanHostUrl(rawHost);
  const next = readStoredCustomHosts().filter((x) => x !== h);
  try {
    localStorage.setItem(POOL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (manualHost === h) setManualServerHost(null);
  else emitPoolUpdate();
}

/**
 * Pure selector used by both runtime and unit tests:
 * Picks the online server with the lowest composite score (pingMs + players * 8).
 */
export function selectBestServerNode(nodes: MpServerNodeStatus[]): MpServerNodeStatus | null {
  const online = nodes.filter((n) => n.online && n.pingMs !== null);
  if (online.length === 0) return null;
  return [...online].sort((a, b) => a.score - b.score || (a.pingMs ?? 9999) - (b.pingMs ?? 9999))[0] ?? null;
}

/**
 * Probes all configured servers in parallel via /health, measures RTT ping + player load,
 * and automatically routes to the lowest-ping / least-crowded healthy server!
 */
export async function probeServerPool(timeoutMs = 3500): Promise<MpServerPoolSnapshot> {
  const hosts = getConfiguredServerPool();
  if (hosts.length === 0) {
    latestStatuses = [];
    bestAutoHost = '';
    emitPoolUpdate();
    return getServerPoolSnapshot();
  }

  probing = true;
  emitPoolUpdate();

  // Skip browser-blocked mixed content (https -> http) gracefully without false errors
  const pageIsHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const results = await Promise.all(
    hosts.map(async (host): Promise<MpServerNodeStatus> => {
      const label = hostToLabel(host);
      const url = hostToHealthUrl(host);
      if (pageIsHttps && url.startsWith('http://')) {
        return { host, label, online: false, pingMs: null, players: 0, rooms: 0, score: 999998, checkedAt: Date.now() };
      }
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
      try {
        const res = await fetch(url, {
          cache: 'no-store',
          signal: ctrl?.signal,
        });
        if (timer) clearTimeout(timer);
        if (!res.ok) {
          return { host, label, online: false, pingMs: null, players: 0, rooms: 0, score: 999999, checkedAt: Date.now() };
        }
        const pingMs = Math.max(
          1,
          Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0),
        );
        let players = 0;
        let rooms = 0;
        try {
          const data = (await res.json()) as { players?: number; rooms?: number };
          players = Number(data?.players) || 0;
          rooms = Number(data?.rooms) || 0;
        } catch {
          // health returned ok without counts
        }
        return {
          host,
          label,
          online: true,
          pingMs,
          players,
          rooms,
          score: pingMs + players * 8,
          checkedAt: Date.now(),
        };
      } catch {
        if (timer) clearTimeout(timer);
        return { host, label, online: false, pingMs: null, players: 0, rooms: 0, score: 999999, checkedAt: Date.now() };
      }
    }),
  );

  latestStatuses = results;
  const best = selectBestServerNode(results);
  if (best) {
    bestAutoHost = best.host;
  }
  probing = false;
  emitPoolUpdate();
  return getServerPoolSnapshot();
}
