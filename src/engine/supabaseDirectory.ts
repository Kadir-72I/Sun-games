import type { MpPlayerProfile } from './mpProfile';
import type { MpGameKey } from './mpUtils';
import { ensureSupabaseUser, getSignedInUserId, getSupabaseClient } from './supabaseClient';

export interface CloudRoomRecord {
  code: string;
  game: MpGameKey;
  host_user_id: string;
  host_name: string;
  label: string;
  player_count: number;
  max_players: number;
  in_game: boolean;
  has_password: boolean;
  updated_at: string;
}

export interface CloudLeaderboardRow {
  id: string;
  name: string;
  avatarId: string;
  title: string;
  elo: number;
  tier: string;
  wins: number;
  losses: number;
  draws: number;
  matches: number;
  winRate: number;
}

export interface CloudRecentMatch {
  matchId: string;
  game: MpGameKey;
  mode: string;
  playedAt: string;
  participants: { id: string; name: string; won: boolean; draw: boolean; eloDelta: number }[];
}

function getTier(elo: number): string {
  if (elo >= 1700) return 'DoomLord';
  if (elo >= 1500) return 'Elmas';
  if (elo >= 1300) return 'Platin';
  if (elo >= 1100) return 'Altın';
  if (elo >= 950) return 'Gümüş';
  return 'Bronz';
}

function computeEloDelta(playerElo: number, oppAvg: number, outcome: 0 | 0.5 | 1, k = 24): number {
  const expected = 1 / (1 + Math.pow(10, (oppAvg - playerElo) / 400));
  return Math.round(k * (outcome - expected));
}

export async function listCloudRooms(game?: MpGameKey): Promise<CloudRoomRecord[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const cutoff = new Date(Date.now() - 3 * 60_000).toISOString();
  try {
    let q = client
      .from('sun_rooms')
      .select('*')
      .gte('updated_at', cutoff)
      .order('updated_at', { ascending: false })
      .limit(40);
    if (game) q = q.eq('game', game);
    const { data, error } = await q;
    if (error || !Array.isArray(data)) return [];
    return data as CloudRoomRecord[];
  } catch {
    return [];
  }
}

export async function upsertCloudRoom(params: {
  code: string;
  game: MpGameKey;
  hostName: string;
  label: string;
  playerCount: number;
  maxPlayers: number;
  inGame: boolean;
  hasPassword: boolean;
}): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const uid = await ensureSupabaseUser();
  if (!uid) return false;
  try {
    const { error } = await client.from('sun_rooms').upsert(
      {
        code: params.code.trim().toUpperCase(),
        game: params.game,
        host_user_id: uid,
        host_name: params.hostName.slice(0, 24),
        label: params.label.slice(0, 60),
        player_count: Math.max(1, Math.min(12, params.playerCount)),
        max_players: Math.max(2, Math.min(12, params.maxPlayers)),
        in_game: params.inGame,
        has_password: params.hasPassword,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'code' },
    );
    return !error;
  } catch {
    return false;
  }
}

export async function deleteCloudRoom(code: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.from('sun_rooms').delete().eq('code', code.trim().toUpperCase());
  } catch {
    // ignore
  }
}

export async function syncCloudProfile(profile: MpPlayerProfile): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const uid = await ensureSupabaseUser();
  if (!uid) return false;
  try {
    const { error } = await client.from('sun_profiles').upsert(
      {
        user_id: uid,
        name: profile.name.slice(0, 24),
        avatar_id: profile.avatarId,
        title: profile.selectedTitle,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );
    return !error;
  } catch {
    return false;
  }
}

export async function fetchCloudLeaderboard(
  game: 'all' | MpGameKey = 'all',
  limit = 25,
): Promise<{ players: CloudLeaderboardRow[]; recentMatches: CloudRecentMatch[] }> {
  const client = getSupabaseClient();
  if (!client) return { players: [], recentMatches: [] };
  try {
    const { data: profs } = await client
      .from('sun_profiles')
      .select('user_id,name,avatar_id,title,elo,wins,losses,draws,matches,per_game')
      .order('elo', { ascending: false })
      .limit(Math.max(10, limit));

    const players: CloudLeaderboardRow[] = (Array.isArray(profs) ? profs : [])
      .map((p: Record<string, unknown>) => {
        const perGame = (p.per_game ?? {}) as Record<
          string,
          { elo?: number; wins?: number; losses?: number; draws?: number; matches?: number }
        >;
        if (game !== 'all') {
          const g = perGame[game];
          if (!g || !g.matches) return null;
          const elo = Number(g.elo ?? 1000);
          const wins = Number(g.wins ?? 0);
          const losses = Number(g.losses ?? 0);
          const draws = Number(g.draws ?? 0);
          const matches = Number(g.matches ?? 0);
          return {
            id: String(p.user_id),
            name: String(p.name ?? 'Oyuncu'),
            avatarId: String(p.avatar_id ?? 'mask'),
            title: String(p.title ?? 'Çaylak'),
            elo,
            tier: getTier(elo),
            wins,
            losses,
            draws,
            matches,
            winRate: matches > 0 ? Math.round((wins / matches) * 100) : 0,
          };
        }
        const elo = Number(p.elo ?? 1000);
        const wins = Number(p.wins ?? 0);
        const losses = Number(p.losses ?? 0);
        const draws = Number(p.draws ?? 0);
        const matches = Number(p.matches ?? 0);
        return {
          id: String(p.user_id),
          name: String(p.name ?? 'Oyuncu'),
          avatarId: String(p.avatar_id ?? 'mask'),
          title: String(p.title ?? 'Çaylak'),
          elo,
          tier: getTier(elo),
          wins,
          losses,
          draws,
          matches,
          winRate: matches > 0 ? Math.round((wins / matches) * 100) : 0,
        };
      })
      .filter((x): x is CloudLeaderboardRow => Boolean(x))
      .sort((a, b) => b.elo - a.elo || b.wins - a.wins)
      .slice(0, limit);

    let mQuery = client
      .from('sun_matches')
      .select('match_id,game,mode,played_at,sun_match_participants(user_id,player_name,won,draw,elo_delta)')
      .order('played_at', { ascending: false })
      .limit(15);
    if (game !== 'all') mQuery = mQuery.eq('game', game);
    const { data: matchRows } = await mQuery;

    const recentMatches: CloudRecentMatch[] = (Array.isArray(matchRows) ? matchRows : []).map(
      (m: Record<string, unknown>) => ({
        matchId: String(m.match_id),
        game: m.game as MpGameKey,
        mode: String(m.mode ?? 'standart'),
        playedAt: String(m.played_at ?? new Date().toISOString()),
        participants: Array.isArray(m.sun_match_participants)
          ? (m.sun_match_participants as Record<string, unknown>[]).map((pp) => ({
              id: String(pp.user_id),
              name: String(pp.player_name),
              won: Boolean(pp.won),
              draw: Boolean(pp.draw),
              eloDelta: Number(pp.elo_delta ?? 0),
            }))
          : [],
      }),
    );

    return { players, recentMatches };
  } catch {
    return { players: [], recentMatches: [] };
  }
}

export async function recordCloudMatchResult(params: {
  matchId: string;
  game: MpGameKey;
  mode?: string;
  durationSec?: number;
  won: boolean;
  draw?: boolean;
  profile: MpPlayerProfile;
}): Promise<{ ok: boolean; eloDelta: number }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, eloDelta: 0 };
  const uid = await ensureSupabaseUser();
  if (!uid) return { ok: false, eloDelta: 0 };

  try {
    const { data: cur } = await client
      .from('sun_profiles')
      .select('*')
      .eq('user_id', uid)
      .maybeSingle();

    const currentElo = Number(cur?.elo ?? 1000);
    const outcome: 0 | 0.5 | 1 = params.draw ? 0.5 : params.won ? 1 : 0;
    const eloDelta = computeEloDelta(currentElo, 1000, outcome);
    const nextElo = Math.max(100, currentElo + eloDelta);

    const perGame = ((cur?.per_game ?? {}) as Record<
      string,
      { elo: number; wins: number; losses: number; draws: number; matches: number }
    >);
    const gPrev = perGame[params.game] ?? { elo: 1000, wins: 0, losses: 0, draws: 0, matches: 0 };
    perGame[params.game] = {
      elo: Math.max(100, gPrev.elo + computeEloDelta(gPrev.elo, 1000, outcome)),
      wins: gPrev.wins + (params.won && !params.draw ? 1 : 0),
      losses: gPrev.losses + (!params.won && !params.draw ? 1 : 0),
      draws: gPrev.draws + (params.draw ? 1 : 0),
      matches: gPrev.matches + 1,
    };

    const { error: matchErr } = await client.from('sun_matches').insert({
      match_id: params.matchId,
      game: params.game,
      mode: params.mode ?? 'standart',
      duration_sec: Math.max(0, Math.round(params.durationSec ?? 0)),
      created_by: uid,
    });
    if (matchErr) {
      return { ok: false, eloDelta: 0 };
    }

    await client.from('sun_match_participants').insert({
      match_id: params.matchId,
      user_id: uid,
      player_name: params.profile.name.slice(0, 24),
      won: params.won,
      draw: Boolean(params.draw),
      elo_delta: eloDelta,
    });

    await client.from('sun_profiles').upsert(
      {
        user_id: uid,
        name: params.profile.name.slice(0, 24),
        avatar_id: params.profile.avatarId,
        title: params.profile.selectedTitle,
        elo: nextElo,
        wins: Number(cur?.wins ?? 0) + (params.won && !params.draw ? 1 : 0),
        losses: Number(cur?.losses ?? 0) + (!params.won && !params.draw ? 1 : 0),
        draws: Number(cur?.draws ?? 0) + (params.draw ? 1 : 0),
        matches: Number(cur?.matches ?? 0) + 1,
        per_game: perGame,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );

    return { ok: true, eloDelta };
  } catch {
    return { ok: false, eloDelta: 0 };
  }
}

export interface CloudGameSaveRecord {
  data: unknown;
  updatedAtMs: number;
}

export async function pushCloudGameSave(
  gameId: string,
  data: unknown,
  updatedAtMs?: number,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const uid = await getSignedInUserId();
  if (!uid) return false;
  try {
    const iso = new Date(
      typeof updatedAtMs === 'number' && Number.isFinite(updatedAtMs) && updatedAtMs > 0
        ? updatedAtMs
        : Date.now(),
    ).toISOString();
    const { error } = await client.from('sun_game_saves').upsert(
      {
        user_id: uid,
        game_id: gameId,
        save_data: data,
        updated_at: iso,
      },
      { onConflict: 'user_id,game_id' },
    );
    return !error;
  } catch {
    return false;
  }
}

export async function pullAllCloudGameSavesWithMeta(): Promise<Record<string, CloudGameSaveRecord>> {
  const client = getSupabaseClient();
  if (!client) return {};
  const uid = await getSignedInUserId();
  if (!uid) return {};
  try {
    const { data, error } = await client
      .from('sun_game_saves')
      .select('game_id,save_data,updated_at')
      .eq('user_id', uid);
    if (error || !Array.isArray(data)) return {};
    const out: Record<string, CloudGameSaveRecord> = {};
    for (const row of data as Array<{ game_id?: string; save_data?: unknown; updated_at?: string }>) {
      if (row.game_id && row.save_data && typeof row.save_data === 'object' && !Array.isArray(row.save_data)) {
        const parsedTs = row.updated_at ? Date.parse(row.updated_at) : 0;
        out[row.game_id] = {
          data: row.save_data,
          updatedAtMs: Number.isFinite(parsedTs) && parsedTs > 0 ? parsedTs : 0,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function pullAllCloudGameSaves(): Promise<Record<string, unknown>> {
  const withMeta = await pullAllCloudGameSavesWithMeta();
  const out: Record<string, unknown> = {};
  for (const [gameId, rec] of Object.entries(withMeta)) {
    out[gameId] = rec.data;
  }
  return out;
}

export async function clearCloudGameSaves(gameId?: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const uid = await getSignedInUserId();
  if (!uid) return;
  try {
    let q = client.from('sun_game_saves').delete().eq('user_id', uid);
    if (gameId) q = q.eq('game_id', gameId);
    await q;
  } catch {
    // ignore
  }
}
