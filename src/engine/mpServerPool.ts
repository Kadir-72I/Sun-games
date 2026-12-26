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

const LEGACY_RENDER_HOST = 'sun-games.onrender.com';
export const CANONICAL_PLAY_HOST = 'wss://play.sunstudio.com.tr';
const CANONICAL_HOME_HOST = 'wss://ev.sunstudio.com.tr';

/**
 * Built-in default servers aligned to the live custom HTTPS domains:
 * Primary Sun Games portal at play.sunstudio.com.tr and Home Server at ev.sunstudio.com.tr.
 */
export const DEFAULT_POOL_HOSTS: string[] = [
  CANONICAL_PLAY_HOST,
  CANONICAL_HOME_HOST,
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

  // Auto-upgrade legacy sun-games.onrender.com / root sunstudio.com.tr references to play.sunstudio.com.tr
  const lower = cleaned.toLowerCase();
  if (
    lower === LEGACY_RENDER_HOST ||
    lower === 'sunstudio.com.tr' ||
    lower === 'www.sunstudio.com.tr' ||
    lower === 'play.sunstudio.com.tr'
  ) {
    return CANONICAL_PLAY_HOST;
  }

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
    domain === 'play.sunstudio.com.tr' ||
    domain === 'sunstudio.com.tr' ||
    domain === 'www.sunstudio.com.tr' ||
    domain === LEGACY_RENDER_HOST
  );
}

export function isHomeServerHost(host: string | null | undefined): boolean {
  if (!host) return false;
  return hostToLabel(host).toLowerCase() === 'ev.sunstudio.com.tr';
}

export function getServerDisplayInfo(host: string): MpServerDisplayInfo {
  const norm = cleanHostUrl(host);
  const domain = hostToLabel(norm || host);
  const lower = domain.toLowerCase();
  if (
    lower === 'play.sunstudio.com.tr' ||
    lower === 'sunstudio.com.tr' ||
    lower === 'www.sunstudio.com.tr' ||
    lower === LEGACY_RENDER_HOST
  ) {
    return {
      title: 'Sun Games Bulut (7/24)',
      domain: 'play.sunstudio.com.tr',
      siteUrl: 'https://play.sunstudio.com.tr',
      isBuiltIn: true,
      kind: 'render',
    };
  }
  if (lower === 'ev.sunstudio.com.tr') {
    return {
      title: 'Ev Sunucusu',
      domain: 'ev.sunstudio.com.tr',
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

export function isSameOriginHost(host: string, currentWindowHost?: string): boolean {
  const currentHost = (
    currentWindowHost ?? (typeof window !== 'undefined' ? window.location.host : '')
  ).toLowerCase();
  const targetDomain = hostToLabel(host).toLowerCase();
  if (!currentHost || !targetDomain) return false;
  if (currentHost === targetDomain) return true;
  if (
    (currentHost === 'www.sunstudio.com.tr' || currentHost === 'sunstudio.com.tr') &&
    (targetDomain === 'sunstudio.com.tr' || targetDomain === 'play.sunstudio.com.tr')
  ) {
    return true;
  }
  return false;
}

function hostToEndpointUrls(host: string): { healthUrl: string; pingUrl: string; isHttpOnHttps: boolean } {
  if (isSameOriginHost(host)) {
    return { healthUrl: '/health', pingUrl: '/api/ping', isHttpOnHttps: false };
  }
  const clean = hostToLabel(host);
  const isLocal =
    /^localhost(?::\d+)?$/i.test(clean) ||
    /^(127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(clean);
  const proto = host.startsWith('wss://') || !isLocal ? 'https:' : 'http:';
  const pageIsHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  return {
    healthUrl: `${proto}//${clean}/health`,
    pingUrl: `${proto}//${clean}/api/ping`,
    isHttpOnHttps: pageIsHttps && proto === 'http:',
  };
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

/**
 * Cleans up any legacy sun-games.onrender.com records saved in localStorage
 * so users automatically migrate to live sunstudio.com.tr.
 */
function readStoredCustomHosts(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(POOL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    let dirty = false;
    const seen = new Set<string>();
    const cleaned: string[] = [];
    for (const item of parsed) {
      const rawStr = String(item || '');
      const h = cleanHostUrl(rawStr);
      if (!h || DEFAULT_POOL_HOSTS.includes(h)) {
        dirty = true;
        continue;
      }
      if (h !== rawStr) dirty = true;
      if (!seen.has(h)) {
        seen.add(h);
        cleaned.push(h);
      } else {
        dirty = true;
      }
    }
    if (dirty) {
      localStorage.setItem(POOL_STORAGE_KEY, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return [];
  }
}

function readStoredManualHost(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(MANUAL_HOST_KEY);
    if (!raw) return null;
    const cleaned = cleanHostUrl(raw);
    if (!cleaned) {
      localStorage.removeItem(MANUAL_HOST_KEY);
      return null;
    }
    // Migrate legacy broken sun-games.onrender.com selection to sunstudio.com.tr
    if (cleaned !== raw) {
      localStorage.setItem(MANUAL_HOST_KEY, cleaned);
    }
    return cleaned;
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
 * Returns the active remote backend host (e.g. 'wss://sunstudio.com.tr')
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

async function fetchEndpointWithFallback(
  healthUrl: string,
  pingUrl: string,
  signal?: AbortSignal,
): Promise<{ ok: true; pingMs: number; players: number; rooms: number } | { ok: false; status?: number; err?: unknown }> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const res = await fetch(healthUrl, { cache: 'no-store', signal });
    if (res.ok) {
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
      return { ok: true, pingMs, players, rooms };
    }
    // Fallback to /api/ping if /health returned non-200
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const pingRes = await fetch(pingUrl, { cache: 'no-store', signal });
    if (pingRes.ok) {
      const pingMs = Math.max(
        1,
        Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t1),
      );
      return { ok: true, pingMs, players: 0, rooms: 0 };
    }
    return { ok: false, status: res.status };
  } catch (err) {
    if (signal?.aborted) return { ok: false, err };
    // Try /api/ping fallback once before failing
    try {
      const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const pingRes = await fetch(pingUrl, { cache: 'no-store', signal });
      if (pingRes.ok) {
        const pingMs = Math.max(
          1,
          Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t1),
        );
        return { ok: true, pingMs, players: 0, rooms: 0 };
      }
    } catch {
      // ignore fallback error, preserve original
    }
    return { ok: false, err };
  }
}

/**
 * Probes all configured servers in parallel via /health (with /api/ping fallback and
 * direct same-origin probing when on the active site), updates UI progressively,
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

  await Promise.all(
    hosts.map(async (host) => {
      const info = getServerDisplayInfo(host);
      const { healthUrl, pingUrl, isHttpOnHttps } = hostToEndpointUrls(host);

      if (isHttpOnHttps) {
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

      const res = await fetchEndpointWithFallback(healthUrl, pingUrl, ctrl?.signal);
      clearTimeout(wakingTimer);
      if (abortTimer) clearTimeout(abortTimer);

      if (res.ok) {
        updateHostStatus({
          host,
          label: info.title,
          online: true,
          pingMs: res.pingMs,
          players: res.players,
          rooms: res.rooms,
          score: res.pingMs + res.players * 8,
          checkedAt: Date.now(),
          probeState: 'online',
          errorReason: null,
          isBuiltIn: info.isBuiltIn,
        });
        return;
      }

      const isAbort =
        timedOut ||
        (res.err instanceof DOMException && res.err.name === 'AbortError') ||
        (res.err instanceof Error && res.err.name === 'AbortError');
      const errorReason = res.status
        ? `Sunucu hatası (HTTP ${res.status})`
        : isAbort
          ? 'Zaman aşımı'
          : 'Sunucu kapalı / erişilemiyor';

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
        errorReason,
        isBuiltIn: info.isBuiltIn,
      });
    }),
  );

  if (runId === probeSeq) {
    probing = false;
    lastCheckedAt = Date.now();
    emitPoolUpdate();
  }
  return getServerPoolSnapshot();
}
