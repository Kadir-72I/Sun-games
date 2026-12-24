import { getActiveBackendHost, hostToLabel } from './mpServerPool.ts';

export type MpGameKey = 'brawl' | 'imperium' | 'solaris' | 'buckshot' | 'among' | 'monopoly' | 'strike';

export const MP_KEY_TO_GAME_ID: Record<MpGameKey, string> = {
  brawl: 'sun-brawl',
  imperium: 'imperium-ages',
  solaris: 'solaris-eclipse',
  buckshot: 'buckshot-roulette',
  among: 'among-sun',
  monopoly: 'sun-monopoly',
  strike: 'sun-strike-2',
};

export const GAME_ID_TO_MP_KEY: Record<string, MpGameKey> = {
  'sun-brawl': 'brawl',
  'imperium-ages': 'imperium',
  'solaris-eclipse': 'solaris',
  'buckshot-roulette': 'buckshot',
  'among-sun': 'among',
  'sun-monopoly': 'monopoly',
  'sun-strike-2': 'strike',
};

export interface MpChatMessage {
  id: string;
  fromId: string;
  fromName: string;
  text: string;
  nationId?: string;
  ts: number;
}

export interface MpEmoteEvent {
  fromId: string;
  fromName: string;
  emote: string;
  nationId?: string;
  ts: number;
}

export interface PendingMpInvite {
  gameId: string;
  code: string;
  host?: string;
  spectator?: boolean;
  password?: string;
}

const INVITE_STORAGE_KEY = 'sun_games_pending_mp_invite_v1';

/**
 * Normalizes a LAN IP, host:port, or remote tunnel URL (https://..., wss://...)
 * while preserving secure protocol hints for remote HTTPS/WSS servers.
 */
export function normalizeMpHost(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const isSecure = /^https:\/\//i.test(trimmed) || /^wss:\/\//i.test(trimmed);
  const cleaned = trimmed
    .replace(/^https?:\/\//i, '')
    .replace(/^wss?:\/\//i, '')
    .replace(/\/.*$/, '');
  if (!cleaned) return '';
  if (isSecure) return `wss://${cleaned}`;
  // Domain names without port (e.g. my-tunnel.trycloudflare.com) stay without :5173
  const looksLikeIpOrLocal =
    /^localhost$/i.test(cleaned) || /^\d{1,3}(\.\d{1,3}){3}$/.test(cleaned);
  if (cleaned.includes(':') || !looksLikeIpOrLocal) return cleaned;
  return `${cleaned}:5173`;
}

function stripHostToHostname(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^wss?:\/\//i, '')
    .replace(/\/.*$/, '');
  if (!cleaned) return '';
  // Handle IPv6 like [::1]:5173
  if (cleaned.startsWith('[')) {
    const end = cleaned.indexOf(']');
    return (end > 0 ? cleaned.slice(1, end) : cleaned).toLowerCase();
  }
  return cleaned.split(':')[0].toLowerCase();
}

export function isPrivateOrLocalHost(raw: string): boolean {
  const host = stripHostToHostname(raw);
  if (!host) return true;
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') {
    return true;
  }
  if (host.endsWith('.local')) return true;
  if (host.startsWith('192.168.') || host.startsWith('10.') || host.startsWith('169.254.')) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
  return false;
}

export function isPublicWebOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.protocol === 'https:' || !isPrivateOrLocalHost(window.location.hostname);
}

function isSameAsCurrentHost(raw: string): boolean {
  if (typeof window === 'undefined') return false;
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^wss?:\/\//i, '')
    .replace(/\/.*$/, '')
    .toLowerCase();
  return Boolean(cleaned) && cleaned === window.location.host.toLowerCase();
}

function getConfiguredBackendHost(): string {
  return getActiveBackendHost();
}

export function buildApiUrl(apiPath: string): string {
  const configured = getConfiguredBackendHost();
  if (!configured) return apiPath;
  const clean = configured.replace(/^wss?:\/\//i, '').replace(/^https?:\/\//i, '');
  const isLocal = isPrivateOrLocalHost(clean);
  const proto = configured.startsWith('wss://') || !isLocal ? 'https:' : 'http:';
  return `${proto}//${clean}${apiPath}`;
}

export function buildWsUrl(customHost: string, wsPath: string): string {
  const norm = normalizeMpHost(customHost);
  const configured = getConfiguredBackendHost();
  // On a public HTTPS deployment (Render/Cloudflare Pages/Fly), never let a container private IP
  // (like 10.x.x.x:10000) break WebSocket connections with Mixed Content or unreachable LAN IPs.
  if (
    typeof window !== 'undefined' &&
    isPublicWebOrigin() &&
    norm &&
    (isPrivateOrLocalHost(norm) || isSameAsCurrentHost(norm))
  ) {
    if (configured) {
      const clean = configured.replace(/^wss?:\/\//i, '').replace(/^https?:\/\//i, '');
      return `wss://${clean}${wsPath}`;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}${wsPath}`;
  }
  if (norm.startsWith('wss://')) {
    return `${norm}${wsPath}`;
  }
  if (norm) {
    const isDomainWithoutPort =
      !norm.includes(':') && !/^localhost$/i.test(norm) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(norm);
    const proto = isDomainWithoutPort ? 'wss:' : 'ws:';
    return `${proto}//${norm}${wsPath}`;
  }
  if (configured) {
    const clean = configured.replace(/^wss?:\/\//i, '').replace(/^https?:\/\//i, '');
    const isLocal = isPrivateOrLocalHost(clean);
    const proto = configured.startsWith('wss://') || !isLocal ? 'wss:' : 'ws:';
    return `${proto}//${clean}${wsPath}`;
  }
  if (typeof window === 'undefined') return `ws://localhost:5173${wsPath}`;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${wsPath}`;
}

export function buildInviteUrl(params: {
  gameId: string;
  code: string;
  host?: string;
  spectator?: boolean;
}): string {
  const baseOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  const publicOrigin = isPublicWebOrigin();
  const activePoolHost = getActiveBackendHost();
  // On a public cloud deployment, ignore internal container IPs or redundant same-host params
  const effectiveHost =
    params.host && publicOrigin && (isPrivateOrLocalHost(params.host) || isSameAsCurrentHost(params.host))
      ? undefined
      : params.host;
  let origin = baseOrigin;
  if (effectiveHost) {
    const clean = effectiveHost.replace(/^wss?:\/\//i, '').replace(/^https?:\/\//i, '');
    if (effectiveHost.startsWith('wss://') || effectiveHost.startsWith('https://')) {
      origin = `https://${clean}`;
    } else if (
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
      clean
    ) {
      origin = `http://${clean}`;
    }
  }
  const url = new URL(origin);
  url.searchParams.set('game', params.gameId);
  url.searchParams.set('room', params.code.trim().toUpperCase());
  const inviteTargetHost = effectiveHost
    ? effectiveHost.replace(/^https?:\/\//i, '')
    : activePoolHost && !isSameAsCurrentHost(activePoolHost)
      ? hostToLabel(activePoolHost)
      : '';
  if (inviteTargetHost) url.searchParams.set('host', inviteTargetHost);
  if (params.spectator) url.searchParams.set('spectator', '1');
  return url.toString();
}

export function readUrlInvite(): PendingMpInvite | null {
  if (typeof window === 'undefined') return null;
  try {
    const sp = new URLSearchParams(window.location.search);
    const rawGame = sp.get('game');
    const room = sp.get('room')?.trim().toUpperCase();
    if (!rawGame || !room) return null;
    const gameId = MP_KEY_TO_GAME_ID[rawGame as MpGameKey] ?? rawGame;
    const rawHost = sp.get('host')?.trim() || undefined;
    const host =
      rawHost && isPublicWebOrigin() && (isPrivateOrLocalHost(rawHost) || isSameAsCurrentHost(rawHost))
        ? undefined
        : rawHost;
    const spectator = sp.get('spectator') === '1' || sp.get('spectator') === 'true';
    // Clean URL params so refreshing doesn't loop
    const cleanUrl = `${window.location.pathname}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);
    return { gameId, code: room, host, spectator };
  } catch {
    return null;
  }
}

export function storePendingInvite(invite: PendingMpInvite): void {
  try {
    sessionStorage.setItem(INVITE_STORAGE_KEY, JSON.stringify(invite));
  } catch {
    // ignore
  }
}

export function consumePendingInvite(gameId: string): PendingMpInvite | null {
  try {
    const raw = sessionStorage.getItem(INVITE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingMpInvite;
    if (parsed.gameId !== gameId) return null;
    sessionStorage.removeItem(INVITE_STORAGE_KEY);
    return parsed;
  } catch {
    return null;
  }
}

export interface PendingPartyInvite {
  code: string;
  host?: string;
}

export function buildPartyInviteUrl(code: string, host?: string): string {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  const url = new URL(origin);
  url.searchParams.set('party', code.trim().toUpperCase());
  const effectiveHost =
    host && isPublicWebOrigin() && (isPrivateOrLocalHost(host) || isSameAsCurrentHost(host))
      ? undefined
      : host;
  if (effectiveHost) url.searchParams.set('host', effectiveHost.replace(/^https?:\/\//i, ''));
  return url.toString();
}

export function readUrlPartyInvite(): PendingPartyInvite | null {
  if (typeof window === 'undefined') return null;
  try {
    const sp = new URLSearchParams(window.location.search);
    const code = sp.get('party')?.trim().toUpperCase();
    if (!code) return null;
    const rawHost = sp.get('host')?.trim() || undefined;
    const host =
      rawHost && isPublicWebOrigin() && (isPrivateOrLocalHost(rawHost) || isSameAsCurrentHost(rawHost))
        ? undefined
        : rawHost;
    sp.delete('party');
    const rest = sp.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
    return { code, host };
  } catch {
    return null;
  }
}

export function getPingQuality(pingMs: number | null): {
  label: string;
  color: string;
  bars: 0 | 1 | 2 | 3;
} {
  if (pingMs === null) return { label: 'Bağlanıyor', color: '#94a3b8', bars: 0 };
  if (pingMs <= 45) return { label: `${pingMs} ms`, color: '#4ade80', bars: 3 };
  if (pingMs <= 110) return { label: `${pingMs} ms`, color: '#facc15', bars: 2 };
  return { label: `${pingMs} ms`, color: '#fb7185', bars: 1 };
}
