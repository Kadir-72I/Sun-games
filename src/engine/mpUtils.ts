export type MpGameKey = 'brawl' | 'imperium' | 'solaris' | 'buckshot' | 'among' | 'monopoly';

export const MP_KEY_TO_GAME_ID: Record<MpGameKey, string> = {
  brawl: 'sun-brawl',
  imperium: 'imperium-ages',
  solaris: 'solaris-eclipse',
  buckshot: 'buckshot-roulette',
  among: 'among-sun',
  monopoly: 'sun-monopoly',
};

export const GAME_ID_TO_MP_KEY: Record<string, MpGameKey> = {
  'sun-brawl': 'brawl',
  'imperium-ages': 'imperium',
  'solaris-eclipse': 'solaris',
  'buckshot-roulette': 'buckshot',
  'among-sun': 'among',
  'sun-monopoly': 'monopoly',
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

export function buildWsUrl(customHost: string, wsPath: string): string {
  const norm = normalizeMpHost(customHost);
  if (norm.startsWith('wss://')) {
    return `${norm}${wsPath}`;
  }
  if (norm) {
    const isDomainWithoutPort =
      !norm.includes(':') && !/^localhost$/i.test(norm) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(norm);
    const proto = isDomainWithoutPort ? 'wss:' : 'ws:';
    return `${proto}//${norm}${wsPath}`;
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
  let origin = baseOrigin;
  if (params.host) {
    const clean = params.host.replace(/^wss?:\/\//i, '').replace(/^https?:\/\//i, '');
    if (params.host.startsWith('wss://') || params.host.startsWith('https://')) {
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
  if (params.host) url.searchParams.set('host', params.host.replace(/^https?:\/\//i, ''));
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
    const host = sp.get('host')?.trim() || undefined;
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
  if (host) url.searchParams.set('host', host.replace(/^https?:\/\//i, ''));
  return url.toString();
}

export function readUrlPartyInvite(): PendingPartyInvite | null {
  if (typeof window === 'undefined') return null;
  try {
    const sp = new URLSearchParams(window.location.search);
    const code = sp.get('party')?.trim().toUpperCase();
    if (!code) return null;
    const host = sp.get('host')?.trim() || undefined;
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
