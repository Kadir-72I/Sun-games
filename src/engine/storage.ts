import { KNOWN_GAME_ID_SET } from '../games/gameIds';

const KEY_PREFIX = 'sun-games:v1:game:';
const SAVE_SCHEMA_VERSION = 1;
const cloudSyncTimers = new Map<string, number>();
const pendingCloudSaves = new Map<string, { data: unknown; updatedAt: number }>();
let activeCloudSyncPromise: Promise<number> | null = null;
let lastCloudSyncAt = 0;

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  );
}

function scheduleCloudPush(gameId: string, data: unknown, updatedAt: number): void {
  if (typeof window === 'undefined') return;
  pendingCloudSaves.set(gameId, { data, updatedAt });
  const prev = cloudSyncTimers.get(gameId);
  if (prev !== undefined) window.clearTimeout(prev);
  const t = window.setTimeout(() => {
    cloudSyncTimers.delete(gameId);
    const pending = pendingCloudSaves.get(gameId);
    pendingCloudSaves.delete(gameId);
    const payload = pending ?? { data, updatedAt };
    void import('./supabaseDirectory')
      .then((m) => m.pushCloudGameSave(gameId, payload.data, payload.updatedAt))
      .catch(() => {});
  }, 1500);
  cloudSyncTimers.set(gameId, t);
}

/**
 * Immediately flushes all debounced cloud save writes (e.g. on pagehide / tab hide)
 * so the final 1.5s of progress is never lost when a user closes the tab.
 */
export async function flushPendingCloudSaves(): Promise<number> {
  if (pendingCloudSaves.size === 0) return 0;
  for (const timerId of cloudSyncTimers.values()) {
    if (typeof window !== 'undefined' && typeof window.clearTimeout === 'function') {
      window.clearTimeout(timerId);
    }
  }
  cloudSyncTimers.clear();
  const entries = [...pendingCloudSaves.entries()];
  pendingCloudSaves.clear();
  try {
    const m = await import('./supabaseDirectory');
    await Promise.allSettled(
      entries.map(([gameId, entry]) => m.pushCloudGameSave(gameId, entry.data, entry.updatedAt)),
    );
    return entries.length;
  } catch {
    return 0;
  }
}

let lifecycleFlushBound = false;
function ensureLifecycleFlushHooks(): void {
  if (lifecycleFlushBound || typeof window === 'undefined') return;
  lifecycleFlushBound = true;
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', () => {
      void flushPendingCloudSaves();
    });
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' || document.hidden) {
        void flushPendingCloudSaves();
      }
    });
  }
}
ensureLifecycleFlushHooks();

function readLocalSaveEnvelope(gameId: string): { exists: boolean; updatedAt: number; data: unknown } {
  try {
    const raw = localStorage.getItem(`${KEY_PREFIX}${gameId}`);
    if (!raw) return { exists: false, updatedAt: 0, data: null };
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { exists: false, updatedAt: 0, data: null };
    }
    const data = parsed.schemaVersion === undefined ? parsed : parsed.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { exists: false, updatedAt: 0, data: null };
    }
    const updatedAt =
      typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) && parsed.updatedAt > 0
        ? parsed.updatedAt
        : 1;
    return { exists: true, updatedAt, data };
  } catch {
    return { exists: false, updatedAt: 0, data: null };
  }
}

/**
 * Smart bidirectional timestamp-aware sync between localStorage and Supabase Cloud:
 * - Single-flight deduplicated so multiple startup callers never issue parallel pulls.
 * - If cloud save is newer (or local does not exist), pulls cloud into localStorage.
 * - If local save is newer (e.g. played offline), keeps local and pushes it up to cloud!
 */
export async function syncSavesFromCloud(force = false): Promise<number> {
  if (activeCloudSyncPromise) return activeCloudSyncPromise;
  if (!force && lastCloudSyncAt > 0 && Date.now() - lastCloudSyncAt < 3000) {
    return 0;
  }

  activeCloudSyncPromise = (async () => {
    try {
      const m = await import('./supabaseDirectory');
      const cloud = await m.pullAllCloudGameSavesWithMeta();
      const allGameIds = new Set<string>(Object.keys(cloud));
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(KEY_PREFIX)) {
          allGameIds.add(key.slice(KEY_PREFIX.length));
        }
      }

      let pulledCount = 0;
      const pushPromises: Promise<unknown>[] = [];

      for (const gameId of allGameIds) {
        const cloudEntry = cloud[gameId];
        const localEntry = readLocalSaveEnvelope(gameId);

        const hasCloud = Boolean(
          cloudEntry && cloudEntry.data && typeof cloudEntry.data === 'object' && !Array.isArray(cloudEntry.data),
        );
        const cloudUpdatedAt = hasCloud ? cloudEntry.updatedAtMs : 0;

        if (hasCloud && (!localEntry.exists || cloudUpdatedAt > localEntry.updatedAt)) {
          localStorage.setItem(
            `${KEY_PREFIX}${gameId}`,
            JSON.stringify({
              schemaVersion: SAVE_SCHEMA_VERSION,
              updatedAt: cloudUpdatedAt || Date.now(),
              data: cloudEntry.data,
            }),
          );
          pulledCount += 1;
        } else if (localEntry.exists && localEntry.updatedAt > cloudUpdatedAt) {
          pushPromises.push(m.pushCloudGameSave(gameId, localEntry.data, localEntry.updatedAt));
        }
      }

      if (pushPromises.length > 0) {
        await Promise.allSettled(pushPromises);
      }
      if (pulledCount > 0 && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sun-games-save-updated', { detail: { gameId: '*' } }));
      }
      lastCloudSyncAt = Date.now();
      return pulledCount;
    } catch {
      return 0;
    } finally {
      activeCloudSyncPromise = null;
    }
  })();

  return activeCloudSyncPromise;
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
  const updatedAt = Date.now();
  try {
    localStorage.setItem(
      `${KEY_PREFIX}${gameId}`,
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, updatedAt, data }),
    );
    scheduleCloudPush(gameId, data, updatedAt);
    queueMicrotask(() => {
      window.dispatchEvent(new CustomEvent('sun-games-save-updated', { detail: { gameId } }));
    });
    return true;
  } catch (err) {
    if (isQuotaExceededError(err) && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('sun-games-storage-quota', {
          detail: { gameId, message: 'Tarayıcı depolama alanı doldu. Kayıt yazılamadı.' },
        }),
      );
    }
    return false;
  }
}

export function clearGameSave(gameId: string): void {
  try {
    const prev = cloudSyncTimers.get(gameId);
    if (prev !== undefined && typeof window !== 'undefined') window.clearTimeout(prev);
    cloudSyncTimers.delete(gameId);
    pendingCloudSaves.delete(gameId);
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
    for (const t of cloudSyncTimers.values()) {
      if (typeof window !== 'undefined') window.clearTimeout(t);
    }
    cloudSyncTimers.clear();
    pendingCloudSaves.clear();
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
    const knownIds = KNOWN_GAME_ID_SET;
    let count = 0;
    const now = Date.now();
    for (const [gameId, data] of Object.entries(parsed.games)) {
      if (gameId === 'mp-profile' && data && typeof data === 'object' && !Array.isArray(data)) {
        localStorage.setItem('sun-games:v1:mp-profile', JSON.stringify(data));
        count++;
        continue;
      }
      if (!knownIds.has(gameId) || !data || typeof data !== 'object' || Array.isArray(data)) continue;
      const clean = sanitizeBackupGame(gameId, data);
      localStorage.setItem(
        `${KEY_PREFIX}${gameId}`,
        JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, updatedAt: now, data: clean }),
      );
      count++;
    }
    window.dispatchEvent(new CustomEvent('sun-games-save-updated', { detail: { gameId: '*' } }));
    return { ok: true, count };
  } catch {
    return { ok: false, count: 0, error: 'JSON dosyası okunamadı. Lütfen geçerli bir yedek seçin.' };
  }
}

function sanitizeBackupGame(gameId: string, value: unknown): unknown {
  const source = value as Record<string, unknown>;
  if (!KNOWN_GAME_ID_SET.has(gameId)) return {};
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
