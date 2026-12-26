import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type MpNetworkMode = 'lan' | 'cloud';

const NETWORK_MODE_KEY = 'sun-games:v1:mp-network-mode';

function readEnv(key: string): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return String(env?.[key] ?? '').trim();
  } catch {
    return '';
  }
}

const DEFAULT_SUPABASE_URL = 'https://byvpskjqtzqbhukxxpdx.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_7al0fhd9d9NNrg9yykOkVQ_v496GW-A';

const SUPABASE_URL = readEnv('VITE_SUPABASE_URL') || DEFAULT_SUPABASE_URL;
const SUPABASE_KEY =
  readEnv('VITE_SUPABASE_PUBLISHABLE_KEY') ||
  readEnv('VITE_SUPABASE_ANON_KEY') ||
  DEFAULT_SUPABASE_PUBLISHABLE_KEY;

let singletonClient: SupabaseClient | null = null;
let sessionPromise: Promise<string | null> | null = null;

const SSO_COOKIE_DOMAIN = '.sunstudio.com.tr';
const COOKIE_CHUNK_SIZE = 3200;
const COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 365; // 1 year
const COOKIE_MAX_CHUNKS = 16;

export function isSunStudioHttpsDomain(
  protocol = typeof window !== 'undefined' ? window.location?.protocol : '',
  hostname = typeof window !== 'undefined' ? window.location?.hostname : '',
): boolean {
  if (protocol !== 'https:') return false;
  const host = hostname.toLowerCase();
  return host === 'sunstudio.com.tr' || host.endsWith('.sunstudio.com.tr');
}

function readCookieMap(): Map<string, string> {
  const map = new Map<string, string>();
  if (typeof document === 'undefined' || typeof document.cookie !== 'string') return map;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map.set(k, v);
  }
  return map;
}

function writeSsoCookie(name: string, value: string, maxAgeSec = COOKIE_MAX_AGE_SEC): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=${value}; Domain=${SSO_COOKIE_DOMAIN}; Path=/; Max-Age=${maxAgeSec}; Secure; SameSite=Lax`;
}

function expireSsoCookie(name: string): void {
  writeSsoCookie(name, '', 0);
}

/**
 * Chunked cross-subdomain cookie storage adapter for `*.sunstudio.com.tr` over HTTPS.
 * Enables seamless SSO between `play.sunstudio.com.tr` and `sunify.sunstudio.com.tr`,
 * with automatic one-time migration from any existing `localStorage` session.
 */
function createSubdomainCookieStorage() {
  const keyPrefix = (key: string) => encodeURIComponent(key);

  const setChunks = (key: string, value: string): void => {
    const base = keyPrefix(key);
    const encoded = encodeURIComponent(value);
    const chunkCount = Math.max(1, Math.ceil(encoded.length / COOKIE_CHUNK_SIZE));
    for (let i = 0; i < chunkCount; i++) {
      const slice = encoded.slice(i * COOKIE_CHUNK_SIZE, (i + 1) * COOKIE_CHUNK_SIZE);
      writeSsoCookie(`${base}.${i}`, slice);
    }
    writeSsoCookie(`${base}.chunks`, String(chunkCount));
    for (let i = chunkCount; i < COOKIE_MAX_CHUNKS; i++) {
      expireSsoCookie(`${base}.${i}`);
    }
  };

  return {
    getItem(key: string): string | null {
      const base = keyPrefix(key);
      const cookies = readCookieMap();
      const countRaw = cookies.get(`${base}.chunks`);
      if (countRaw) {
        const count = Number.parseInt(countRaw, 10);
        if (Number.isFinite(count) && count > 0 && count <= COOKIE_MAX_CHUNKS) {
          let combined = '';
          let ok = true;
          for (let i = 0; i < count; i++) {
            const chunk = cookies.get(`${base}.${i}`);
            if (chunk === undefined) {
              ok = false;
              break;
            }
            combined += chunk;
          }
          if (ok) {
            try {
              return decodeURIComponent(combined);
            } catch {
              // corrupted cookie -> fall through
            }
          }
        }
      }
      // One-time migration from legacy localStorage session on first HTTPS subdomain load
      try {
        if (typeof localStorage !== 'undefined') {
          const legacy = localStorage.getItem(key);
          if (legacy) {
            setChunks(key, legacy);
            return legacy;
          }
        }
      } catch {
        // ignore
      }
      return null;
    },
    setItem(key: string, value: string): void {
      setChunks(key, value);
    },
    removeItem(key: string): void {
      const base = keyPrefix(key);
      expireSsoCookie(`${base}.chunks`);
      for (let i = 0; i < COOKIE_MAX_CHUNKS; i++) {
        expireSsoCookie(`${base}.${i}`);
      }
      try {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
      } catch {
        // ignore
      }
    },
  };
}

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!singletonClient) {
    const useSubdomainSso = isSunStudioHttpsDomain();
    singletonClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        ...(useSubdomainSso ? { storage: createSubdomainCookieStorage() } : {}),
      },
      realtime: {
        params: {
          eventsPerSecond: 30,
        },
      },
    });
  }
  return singletonClient;
}

/**
 * Returns the authenticated (non-anonymous) user ID if the player is signed in
 * with a real email/password account, or null otherwise.
 */
export async function getSignedInUserId(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data } = await client.auth.getSession();
    const user = data?.session?.user;
    if (user && !user.is_anonymous && user.email) {
      return user.id;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Ensures the browser has a lightweight anonymous Supabase Auth session so RLS
 * ownership checks (`auth.uid()`) work seamlessly without asking players for passwords.
 */
export async function ensureSupabaseUser(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    try {
      const { data: sessData } = await client.auth.getSession();
      if (sessData?.session?.user?.id) {
        return sessData.session.user.id;
      }
      const { data, error } = await client.auth.signInAnonymously();
      if (error || !data?.user?.id) {
        return null;
      }
      return data.user.id;
    } catch {
      return null;
    } finally {
      sessionPromise = null;
    }
  })();

  return sessionPromise;
}

export function getNetworkMode(): MpNetworkMode {
  try {
    const raw = localStorage.getItem(NETWORK_MODE_KEY);
    if (raw === 'cloud' && isSupabaseConfigured()) return 'cloud';
    if (raw === 'lan') return 'lan';
  } catch {
    // ignore
  }
  return isSupabaseConfigured() ? 'cloud' : 'lan';
}

export function setNetworkMode(mode: MpNetworkMode): void {
  const resolved: MpNetworkMode = mode === 'cloud' && !isSupabaseConfigured() ? 'lan' : mode;
  try {
    localStorage.setItem(NETWORK_MODE_KEY, resolved);
    window.dispatchEvent(new CustomEvent('sun-games-netmode-changed', { detail: { mode: resolved } }));
  } catch {
    // ignore
  }
}
