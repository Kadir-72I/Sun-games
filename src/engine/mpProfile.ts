import { buildApiUrl, type MpGameKey } from './mpUtils';
import { isSupabaseConfigured } from './supabaseClient';
import { recordCloudMatchResult, syncCloudProfile } from './supabaseDirectory';

export type MpAvatarId =
  | 'mask'
  | 'astronaut'
  | 'sword'
  | 'crown'
  | 'skull'
  | 'bolt'
  | 'shield'
  | 'star';

export const MP_AVATAR_OPTIONS: { id: MpAvatarId; label: string; emoji: string }[] = [
  { id: 'mask', label: 'Doom Maskesi', emoji: '🎭' },
  { id: 'astronaut', label: 'Astronot', emoji: '🧑‍🚀' },
  { id: 'sword', label: 'Kılıç', emoji: '⚔️' },
  { id: 'crown', label: 'Taç', emoji: '👑' },
  { id: 'skull', label: 'Kurukafa', emoji: '💀' },
  { id: 'bolt', label: 'Şimşek', emoji: '⚡' },
  { id: 'shield', label: 'Kalkan', emoji: '🛡️' },
  { id: 'star', label: 'Yıldız', emoji: '🌟' },
];

export interface MpLocalMatchEntry {
  matchId: string;
  game: MpGameKey;
  mode: string;
  won: boolean;
  draw: boolean;
  eloDelta: number;
  playedAt: string;
}

export interface MpPlayerProfile {
  id: string;
  name: string;
  avatarId: MpAvatarId;
  selectedTitle: string;
  unlockedTitles: string[];
  localStats: {
    wins: number;
    losses: number;
    draws: number;
    matches: number;
  };
  localHistory: MpLocalMatchEntry[];
}

const PROFILE_KEY = 'sun-games:v1:mp-profile';

function generateId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback
  }
  return `sg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createDefaultMpProfile(): MpPlayerProfile {
  return {
    id: generateId(),
    name: 'Oyuncu',
    avatarId: 'mask',
    selectedTitle: 'Çaylak',
    unlockedTitles: ['Çaylak'],
    localStats: { wins: 0, losses: 0, draws: 0, matches: 0 },
    localHistory: [],
  };
}

export function loadMpProfile(): MpPlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) {
      const fresh = createDefaultMpProfile();
      saveMpProfile(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<MpPlayerProfile>;
    return {
      ...createDefaultMpProfile(),
      ...parsed,
      localStats: {
        wins: Number(parsed.localStats?.wins) || 0,
        losses: Number(parsed.localStats?.losses) || 0,
        draws: Number(parsed.localStats?.draws) || 0,
        matches: Number(parsed.localStats?.matches) || 0,
      },
      unlockedTitles: Array.isArray(parsed.unlockedTitles) && parsed.unlockedTitles.length > 0
        ? parsed.unlockedTitles
        : ['Çaylak'],
      localHistory: Array.isArray(parsed.localHistory) ? parsed.localHistory.slice(0, 30) : [],
    };
  } catch {
    return createDefaultMpProfile();
  }
}

export function saveMpProfile(profile: MpPlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    window.dispatchEvent(new CustomEvent('sun-games-mp-profile-updated', { detail: profile }));
  } catch {
    // ignore
  }
}

export function updateMpProfile(patch: Partial<Pick<MpPlayerProfile, 'name' | 'avatarId' | 'selectedTitle'>>): MpPlayerProfile {
  const cur = loadMpProfile();
  const next: MpPlayerProfile = {
    ...cur,
    name: patch.name !== undefined ? patch.name.trim().slice(0, 22) || cur.name : cur.name,
    avatarId: patch.avatarId ?? cur.avatarId,
    selectedTitle: patch.selectedTitle && cur.unlockedTitles.includes(patch.selectedTitle)
      ? patch.selectedTitle
      : cur.selectedTitle,
  };
  saveMpProfile(next);
  if (isSupabaseConfigured()) {
    syncCloudProfile(next).catch(() => {});
  }
  return next;
}

/**
 * Reads the unified portal multiplayer name from `sun-games:v1:mp-profile`.
 * If a legacy per-game name key exists (e.g. `sun_brawl_name` or `imperium_mp_name`),
 * performs a one-time migration into the central profile when the profile still has the default name.
 */
export function readUnifiedPlayerName(legacyKey?: string, fallback = 'Oyuncu'): string {
  const profile = loadMpProfile();
  const current = profile.name?.trim() || '';
  if (legacyKey && typeof localStorage !== 'undefined') {
    try {
      const legacy = (localStorage.getItem(legacyKey) || '').trim().slice(0, 22);
      if (legacy) {
        if (!current || current === 'Oyuncu') {
          updateMpProfile({ name: legacy });
          localStorage.removeItem(legacyKey);
          return legacy;
        }
        localStorage.removeItem(legacyKey);
      }
    } catch {
      // ignore storage errors
    }
  }
  if (current && current !== 'Oyuncu') return current;
  return current || fallback;
}

/**
 * Writes the player's multiplayer display name to the central `mpProfile`
 * and cleans up any legacy per-game localStorage key.
 */
export function writeUnifiedPlayerName(name: string, legacyKey?: string): string {
  const cleaned = name.trim().slice(0, 22);
  if (cleaned) {
    updateMpProfile({ name: cleaned });
  }
  if (legacyKey && typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(legacyKey);
    } catch {
      // ignore
    }
  }
  return cleaned || loadMpProfile().name;
}

function maybeUnlockTitles(profile: MpPlayerProfile): void {
  const add = (t: string) => {
    if (!profile.unlockedTitles.includes(t)) profile.unlockedTitles.push(t);
  };
  if (profile.localStats.matches >= 1) add('İlk Çarpışma');
  if (profile.localStats.wins >= 1) add('Muzaffer');
  if (profile.localStats.wins >= 5) add('Arena Ustası');
  if (profile.localStats.wins >= 15) add('Latveria Şampiyonu');
  if (profile.localStats.matches >= 25) add('Emektar');
}

export async function reportMpMatchResult(params: {
  matchId: string;
  game: MpGameKey;
  mode?: string;
  durationSec?: number;
  won: boolean;
  draw?: boolean;
  participants: { id: string; name: string; avatarId?: string; title?: string; won: boolean; draw?: boolean }[];
}): Promise<{ ok: boolean; eloDelta: number }> {
  const profile = loadMpProfile();
  let eloDelta = 0;

  try {
    const res = await fetch(buildApiUrl('/api/match-result'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matchId: params.matchId,
        game: params.game,
        mode: params.mode ?? 'standart',
        durationSec: params.durationSec ?? 0,
        participants: params.participants,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; deltas?: Record<string, number> };
      if (data?.deltas && typeof data.deltas[profile.id] === 'number') {
        eloDelta = data.deltas[profile.id];
      }
    }
  } catch {
    // Offline fallback — still record locally
  }

  if (isSupabaseConfigured()) {
    recordCloudMatchResult({
      matchId: params.matchId,
      game: params.game,
      mode: params.mode,
      durationSec: params.durationSec,
      won: params.won,
      draw: params.draw,
      profile,
    })
      .then((res) => {
        if (res.ok && eloDelta === 0) eloDelta = res.eloDelta;
      })
      .catch(() => {});
  }

  if (!profile.localHistory.some((h) => h.matchId === params.matchId)) {
    profile.localStats.matches += 1;
    if (params.draw) profile.localStats.draws += 1;
    else if (params.won) profile.localStats.wins += 1;
    else profile.localStats.losses += 1;
    maybeUnlockTitles(profile);
    profile.localHistory.unshift({
      matchId: params.matchId,
      game: params.game,
      mode: params.mode ?? 'standart',
      won: params.won,
      draw: Boolean(params.draw),
      eloDelta,
      playedAt: new Date().toISOString(),
    });
    profile.localHistory = profile.localHistory.slice(0, 30);
    saveMpProfile(profile);
  }

  return { ok: true, eloDelta };
}
