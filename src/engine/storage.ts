const KEY_PREFIX = 'sun-games:v1:game:';
const SAVE_SCHEMA_VERSION = 1;
const cloudSyncTimers = new Map<string, number>();

function scheduleCloudPush(gameId: string, data: unknown): void {
  if (typeof window === 'undefined') return;
  const prev = cloudSyncTimers.get(gameId);
  if (prev !== undefined) window.clearTimeout(prev);
  const t = window.setTimeout(() => {
    cloudSyncTimers.delete(gameId);
    void import('./supabaseDirectory')
      .then((m) => m.pushCloudGameSave(gameId, data))
      .catch(() => {});
  }, 1500);
  cloudSyncTimers.set(gameId, t);
}

/** Pulls all saved game progress from Supabase Cloud into the fast local cache. */
export async function syncSavesFromCloud(): Promise<number> {
  try {
    const m = await import('./supabaseDirectory');
    const cloud = await m.pullAllCloudGameSaves();
    let count = 0;
    for (const [gameId, data] of Object.entries(cloud)) {
      if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
      localStorage.setItem(
        `${KEY_PREFIX}${gameId}`,
        JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, data }),
      );
      count += 1;
    }
    if (count > 0 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sun-games-save-updated', { detail: { gameId: '*' } }));
    }
    return count;
  } catch {
    return 0;
  }
}

function normalizeSave<T>(value: unknown, fallback: T): T {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return structuredClone(fallback);
  const record = value as Record<string, unknown>;
  const payload = record.schemaVersion === undefined ? record : record.data;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return structuredClone(fallback);
  return { ...structuredClone(fallback), ...(payload as Partial<T>) };
}

export function loadGameSave<T>(gameId: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`${KEY_PREFIX}${gameId}`);
    if (!raw) return structuredClone(fallback);
    return normalizeSave<T>(JSON.parse(raw), fallback);
  } catch {
    return structuredClone(fallback);
  }
}

export function saveGameSave<T>(gameId: string, data: T): boolean {
  try {
    localStorage.setItem(`${KEY_PREFIX}${gameId}`, JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, data }));
    scheduleCloudPush(gameId, data);
    queueMicrotask(() => {
      window.dispatchEvent(new CustomEvent('sun-games-save-updated', { detail: { gameId } }));
    });
    return true;
  } catch {
    return false;
  }
}

export function clearGameSave(gameId: string): void {
  try {
    localStorage.removeItem(`${KEY_PREFIX}${gameId}`);
    void import('./supabaseDirectory')
      .then((m) => m.clearCloudGameSaves(gameId))
      .catch(() => {});
    queueMicrotask(() => {
      window.dispatchEvent(new CustomEvent('sun-games-save-updated', { detail: { gameId } }));
    });
  } catch {
    // ignore
  }
}

export function clearAllSaves(): number {
  let removed = 0;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(KEY_PREFIX)) {
        keysToDelete.push(key);
      }
    }
    for (const k of keysToDelete) {
      localStorage.removeItem(k);
      removed++;
    }
    void import('./supabaseDirectory')
      .then((m) => m.clearCloudGameSaves())
      .catch(() => {});
    window.dispatchEvent(new CustomEvent('sun-games-save-updated', { detail: { gameId: '*' } }));
  } catch {
    // ignore
  }
  return removed;
}

export interface SunGamesBackupPayload {
  app: 'Sun Games';
  version: 1;
  exportedAt: string;
  games: Record<string, unknown>;
}

export function exportAllSaves(): string {
  const games: Record<string, unknown> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(KEY_PREFIX)) {
        const gameId = key.slice(KEY_PREFIX.length);
        const val = localStorage.getItem(key);
        if (val) {
          games[gameId] = JSON.parse(val);
        }
      }
    }
    const mpProfileRaw = localStorage.getItem('sun-games:v1:mp-profile');
    if (mpProfileRaw) {
      games['mp-profile'] = JSON.parse(mpProfileRaw);
    }
  } catch {
    // ignore
  }
  const payload: SunGamesBackupPayload = {
    app: 'Sun Games',
    version: 1,
    exportedAt: new Date().toISOString(),
    games,
  };
  return JSON.stringify(payload, null, 2);
}

export function importAllSaves(jsonString: string): { ok: boolean; count: number; error?: string } {
  try {
    const parsed = JSON.parse(jsonString) as Partial<SunGamesBackupPayload>;
    if (parsed.app !== 'Sun Games' || typeof parsed.games !== 'object' || !parsed.games) {
      return { ok: false, count: 0, error: 'Geçersiz Sun Games yedek dosyası.' };
    }
    const knownIds = new Set(GAME_REGISTRY.map((game) => game.id));
    let count = 0;
    for (const [gameId, data] of Object.entries(parsed.games)) {
      if (gameId === 'mp-profile' && data && typeof data === 'object' && !Array.isArray(data)) {
        localStorage.setItem('sun-games:v1:mp-profile', JSON.stringify(data));
        count++;
        continue;
      }
      if (!knownIds.has(gameId) || !data || typeof data !== 'object' || Array.isArray(data)) continue;
      const manifest = GAME_REGISTRY.find((game) => game.id === gameId);
      if (!manifest) continue;
      const clean = sanitizeBackupGame(gameId, data);
      localStorage.setItem(`${KEY_PREFIX}${gameId}`, JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, data: clean }));
      count++;
    }
    window.dispatchEvent(new CustomEvent('sun-games-save-updated', { detail: { gameId: '*' } }));
    return { ok: true, count };
  } catch {
    return { ok: false, count: 0, error: 'JSON dosyası okunamadı. Lütfen geçerli bir yedek seçin.' };
  }
}

import { GAME_REGISTRY } from '../games/registry';

function sanitizeBackupGame(gameId: string, value: unknown): unknown {
  const source = value as Record<string, unknown>;
  const allowed = new Set(['buckshot-roulette', 'sun-brawl', 'imperium-ages', 'solaris-eclipse', 'among-sun', 'sun-monopoly']);
  if (!allowed.has(gameId)) return {};
  // Restrict imported fields to the known save object's own keys; loaders perform enum/range validation.
  const raw = source.schemaVersion === undefined ? source : source.data;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const defaults: Record<string, unknown> = {};
  // Keep only plain JSON scalar/array/object values and reject prototype keys.
  for (const [key, item] of Object.entries(raw as Record<string, unknown>)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (item === null || ['string', 'number', 'boolean'].includes(typeof item) || Array.isArray(item) || typeof item === 'object') defaults[key] = item;
  }
  return defaults;
}
