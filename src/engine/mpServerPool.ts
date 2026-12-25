export type ServerProbeState = 'idle' | 'probing' | 'waking' | 'online' | 'offline';

export interface MpServerNodeStatus {
  host: string;
  label: string;
  online: boolean;
  pingMs: number | null;
  players: number;
  rooms: number;
  score: number;
  checkedAt: number;
  probeState?: ServerProbeState;
  errorReason?: string | null;
  isBuiltIn?: boolean;
}

export interface MpServerDisplayInfo {
  title: string;
  domain: string;
  siteUrl: string;
  isBuiltIn: boolean;
  kind: 'render' | 'home' | 'custom';
}

export interface MpServerPoolSnapshot {
  hosts: string[];
  statuses: MpServerNodeStatus[];
  activeHost: string;
  manualHost: string | null;
  probing: boolean;
  lastCheckedAt: number | null;
}

const POOL_STORAGE_KEY = 'sun_games_mp_server_pool_v1';
const MANUAL_HOST_KEY = 'sun_games_mp_manual_host_v1';

/**
 * Built-in default servers so "Sunucu Havuzu" always offers BOTH
 * Render Cloud (7/24 HTTPS) and Home Server (ev.sunstudio.com.tr) out of the box.
 */
export const DEFAULT_POOL_HOSTS: string[] = [
  'wss://sun-games.onrender.com',
  'wss://ev.sunstudio.com.tr',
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

export function isBuiltInPoolHost(host: string): boolean {
  const norm = cleanHostUrl(host);
  return DEFAULT_POOL_HOSTS.includes(norm);
}

export function isRenderServerHost(host: string | null | undefined): boolean {
  if (!host) return false;
  const domain = hostToLabel(host).toLowerCase();
  return (
    domain === 'sun-games.onrender.com' ||
    domain === 'sunstudio.com.tr' ||
    domain === 'www.sunstudio.com.tr'
  );
}

export function isHomeServerHost(host: string | null | undefined): boolean {
  if (!host) return false;
  return hostToLabel(host).toLowerCase() === 'ev.sunstudio.com.tr';
}

export function getServerDisplayInfo(host: string): MpServerDisplayInfo {
  const domain = hostToLabel(host);
  const lower = domain.toLowerCase();
  if (lower === 'sun-games.onrender.com' || lower === 'sunstudio.com.tr' || lower === 'www.sunstudio.com.tr') {
    return {
      title: 'Render Bulut (7/24)',
      domain,
      siteUrl: 'https://sunstudio.com.tr',
      isBuiltIn: true,
      kind: 'render',
    };
  }
  if (lower === 'ev.sunstudio.com.tr') {
    return {
      title: 'Ev Sunucusu',
      domain,
      siteUrl: 'https://ev.sunstudio.com.tr',
      isBuiltIn: true,
      kind: 'home',
    };
  }
  const isLocal =
    /^localhost(?::\d+)?$/i.test(domain) ||
    /^(127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(domain);
  const proto = host.startsWith('wss://') || !isLocal ? 'https:' : 'http:';
  return {
    title: domain,
    domain,
    siteUrl: `${proto}//${domain}`,
    isBuiltIn: false,
    kind: 'custom',
  };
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
let lastCheckedAt: number | null = null;
let probeSeq = 0;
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
 * Returns the active remote backend host (e.g. 'wss://sun-games.onrender.com')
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
    statuses: [...latestStatuses],
    activeHost: getActiveBackendHost(),
    manualHost,
    probing,
    lastCheckedAt,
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
  if (!existing.includes(h) && !DEFAULT_POOL_HOSTS.includes(h)) {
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
  if (DEFAULT_POOL_HOSTS.includes(h)) return;
  const next = readStoredCustomHosts().filter((x) => x !== h);
  try {
    localStorage.setItem(POOL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  latestStatuses = latestStatuses.filter((s) => s.host !== h);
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
 * Probes all configured servers in parallel via /health with a 12s timeout (handles Render cold starts),
 * transitions slow servers to "waking" after 3s, updates UI progressively as each server responds,
 * and surfaces real failure reasons instead of swallowing errors silently.
 */
export async function probeServerPool(timeoutMs = 12_000): Promise<MpServerPoolSnapshot> {
  const hosts = getConfiguredServerPool();
  const runId = ++probeSeq;

  if (hosts.length === 0) {
    latestStatuses = [];
    bestAutoHost = '';
    probing = false;
    lastCheckedAt = Date.now();
    emitPoolUpdate();
    return getServerPoolSnapshot();
  }

  probing = true;
  const prevByHost = new Map(latestStatuses.map((s) => [s.host, s]));
  latestStatuses = hosts.map((host) => {
    const prev = prevByHost.get(host);
    return {
      host,
      label: getServerDisplayInfo(host).title,
      online: prev?.online ?? false,
      pingMs: prev?.pingMs ?? null,
      players: prev?.players ?? 0,
      rooms: prev?.rooms ?? 0,
      score: prev?.score ?? 999999,
      checkedAt: prev?.checkedAt ?? 0,
      probeState: 'probing',
      errorReason: null,
      isBuiltIn: isBuiltInPoolHost(host),
    };
  });
  emitPoolUpdate();

  const updateHostStatus = (nextNode: MpServerNodeStatus) => {
    if (runId !== probeSeq) return;
    latestStatuses = latestStatuses.map((s) => (s.host === nextNode.host ? nextNode : s));
    const best = selectBestServerNode(latestStatuses);
    if (best) bestAutoHost = best.host;
    lastCheckedAt = Date.now();
    emitPoolUpdate();
  };

  const pageIsHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';

  await Promise.all(
    hosts.map(async (host) => {
      const info = getServerDisplayInfo(host);
      const url = hostToHealthUrl(host);

      if (pageIsHttps && url.startsWith('http://')) {
        updateHostStatus({
          host,
          label: info.title,
          online: false,
          pingMs: null,
          players: 0,
          rooms: 0,
          score: 999998,
          checkedAt: Date.now(),
          probeState: 'offline',
          errorReason: 'HTTPS/HTTP engeli',
          isBuiltIn: info.isBuiltIn,
        });
        return;
      }

      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      let timedOut = false;

      const wakingTimer = setTimeout(() => {
        if (runId !== probeSeq) return;
        const cur = latestStatuses.find((s) => s.host === host);
        if (cur && cur.probeState === 'probing') {
          latestStatuses = latestStatuses.map((s) =>
            s.host === host ? { ...s, probeState: 'waking' } : s,
          );
          emitPoolUpdate();
        }
      }, 3000);

      const abortTimer = ctrl
        ? setTimeout(() => {
            timedOut = true;
            ctrl.abort();
          }, timeoutMs)
        : null;

      try {
        const res = await fetch(url, {
          cache: 'no-store',
          signal: ctrl?.signal,
        });
        clearTimeout(wakingTimer);
        if (abortTimer) clearTimeout(abortTimer);

        if (!res.ok) {
          updateHostStatus({
            host,
            label: info.title,
            online: false,
            pingMs: null,
            players: 0,
            rooms: 0,
            score: 999999,
            checkedAt: Date.now(),
            probeState: 'offline',
            errorReason: `Sunucu hatası (HTTP ${res.status})`,
            isBuiltIn: info.isBuiltIn,
          });
          return;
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

        updateHostStatus({
          host,
          label: info.title,
          online: true,
          pingMs,
          players,
          rooms,
          score: pingMs + players * 8,
          checkedAt: Date.now(),
          probeState: 'online',
          errorReason: null,
          isBuiltIn: info.isBuiltIn,
        });
      } catch (err) {
        clearTimeout(wakingTimer);
        if (abortTimer) clearTimeout(abortTimer);
        const isAbort =
          timedOut ||
          (err instanceof DOMException && err.name === 'AbortError') ||
          (err instanceof Error && err.name === 'AbortError');
        updateHostStatus({
          host,
          label: info.title,
          online: false,
          pingMs: null,
          players: 0,
          rooms: 0,
          score: 999999,
          checkedAt: Date.now(),
          probeState: 'offline',
          errorReason: isAbort ? 'Zaman aşımı' : 'Sunucu kapalı / erişilemiyor',
          isBuiltIn: info.isBuiltIn,
        });
      }
    }),
  );

  if (runId === probeSeq) {
    probing = false;
    lastCheckedAt = Date.now();
    emitPoolUpdate();
  }
  return getServerPoolSnapshot();
}
