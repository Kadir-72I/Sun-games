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

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!singletonClient) {
    singletonClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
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
