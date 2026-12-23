import { normalizeMpHost } from './mpUtils';

export interface MpServerBookmark {
  id: string;
  label: string;
  host: string;
  lastUsedAt: string;
}

const BOOKMARKS_KEY = 'sun-games:v1:mp-bookmarks';

export function loadServerBookmarks(): MpServerBookmark[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function saveServerBookmarks(list: MpServerBookmark[]): void {
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // ignore
  }
}

export function addOrUpdateBookmark(hostInput: string, labelInput?: string): MpServerBookmark[] {
  const host = normalizeMpHost(hostInput);
  if (!host) return loadServerBookmarks();
  const list = loadServerBookmarks();
  const existingIdx = list.findIndex((b) => b.host.toLowerCase() === host.toLowerCase());
  const now = new Date().toISOString();
  if (existingIdx >= 0) {
    list[existingIdx] = {
      ...list[existingIdx],
      label: labelInput?.trim() || list[existingIdx].label,
      lastUsedAt: now,
    };
  } else {
    list.unshift({
      id: `bm_${Date.now().toString(36)}`,
      label: labelInput?.trim() || host,
      host,
      lastUsedAt: now,
    });
  }
  saveServerBookmarks(list);
  return list;
}

export function removeServerBookmark(id: string): MpServerBookmark[] {
  const next = loadServerBookmarks().filter((b) => b.id !== id);
  saveServerBookmarks(next);
  return next;
}

export async function measureServerPing(hostInput: string, timeoutMs = 3500): Promise<{
  online: boolean;
  pingMs: number | null;
}> {
  const norm = normalizeMpHost(hostInput);
  if (!norm) return { online: false, pingMs: null };
  const isSecure = norm.startsWith('wss://');
  const cleanHost = norm.replace(/^wss?:\/\//i, '');
  const proto = isSecure || (!cleanHost.includes(':') && !/^localhost$/i.test(cleanHost) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(cleanHost))
    ? 'https:'
    : 'http:';
  const url = `${proto}//${cleanHost}/api/ping`;

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  const start = performance.now();
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    window.clearTimeout(timer);
    if (!res.ok) return { online: false, pingMs: null };
    return { online: true, pingMs: Math.max(1, Math.round(performance.now() - start)) };
  } catch {
    window.clearTimeout(timer);
    return { online: false, pingMs: null };
  }
}
