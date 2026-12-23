import fs from 'fs';
import path from 'path';

export type MpLeaderboardGame = 'among' | 'brawl' | 'imperium' | 'solaris' | 'buckshot' | 'monopoly' | 'strike';

export interface PerGameStats {
  wins: number;
  losses: number;
  draws: number;
  matches: number;
  elo: number;
}

export interface LeaderboardPlayer {
  id: string;
  name: string;
  avatarId: string;
  title: string;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  matches: number;
  perGame: Partial<Record<MpLeaderboardGame, PerGameStats>>;
  updatedAt: string;
}

export interface MatchParticipantInput {
  id: string;
  name: string;
  avatarId?: string;
  title?: string;
  team?: string;
  won?: boolean;
  draw?: boolean;
  score?: number;
}

export interface MatchResultInput {
  matchId: string;
  game: MpLeaderboardGame;
  mode?: string;
  durationSec?: number;
  participants: MatchParticipantInput[];
}

export interface RecentMatchRecord {
  matchId: string;
  game: MpLeaderboardGame;
  mode: string;
  durationSec: number;
  winnerIds: string[];
  participants: { id: string; name: string; won: boolean; draw: boolean; eloDelta: number }[];
  playedAt: string;
}

interface StoreFileData {
  version: 1;
  players: Record<string, LeaderboardPlayer>;
  recentMatches: RecentMatchRecord[];
}

export type RankTier = 'Bronz' | 'Gümüş' | 'Altın' | 'Platin' | 'Elmas' | 'DoomLord';

export function getRankTier(elo: number): RankTier {
  if (elo >= 1700) return 'DoomLord';
  if (elo >= 1500) return 'Elmas';
  if (elo >= 1300) return 'Platin';
  if (elo >= 1100) return 'Altın';
  if (elo >= 950) return 'Gümüş';
  return 'Bronz';
}

export function computeEloDelta(
  playerElo: number,
  opponentAvgElo: number,
  outcome: 0 | 0.5 | 1,
  kFactor = 24,
): number {
  const expected = 1 / (1 + Math.pow(10, (opponentAvgElo - playerElo) / 400));
  return Math.round(kFactor * (outcome - expected));
}

const VALID_GAMES = new Set<MpLeaderboardGame>(['among', 'brawl', 'imperium', 'solaris', 'buckshot', 'monopoly', 'strike']);

export class LeaderboardStore {
  private filePath: string;
  private data: StoreFileData = { version: 1, players: {}, recentMatches: [] };
  private seenMatchIds = new Set<string>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(filePath: string = path.resolve(process.cwd(), 'data', 'sun-mp-leaderboard.json')) {
    this.filePath = filePath;
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<StoreFileData>;
      if (raw && typeof raw === 'object' && raw.players && typeof raw.players === 'object') {
        this.data = {
          version: 1,
          players: raw.players as Record<string, LeaderboardPlayer>,
          recentMatches: Array.isArray(raw.recentMatches) ? raw.recentMatches.slice(0, 50) : [],
        };
        for (const m of this.data.recentMatches) {
          if (m?.matchId) this.seenMatchIds.add(m.matchId);
        }
      }
    } catch {
      // Keep clean default state if file is unreadable
    }
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 250);
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // ignore disk errors
    }
  }

  recordMatch(input: MatchResultInput): {
    ok: boolean;
    duplicate?: boolean;
    deltas: Record<string, number>;
    error?: string;
  } {
    if (!input || !VALID_GAMES.has(input.game)) {
      return { ok: false, deltas: {}, error: 'Geçersiz oyun kimliği.' };
    }
    const matchId = String(input.matchId || '').trim().slice(0, 80);
    if (!matchId) return { ok: false, deltas: {}, error: 'Eksik maç kimliği.' };
    if (this.seenMatchIds.has(matchId)) {
      return { ok: true, duplicate: true, deltas: {} };
    }
    if (!Array.isArray(input.participants) || input.participants.length === 0) {
      return { ok: false, deltas: {}, error: 'Katılımcı listesi boş.' };
    }

    const participants = input.participants
      .slice(0, 12)
      .map((p) => ({
        id: String(p.id || '').trim().slice(0, 64),
        name: String(p.name || 'Oyuncu').trim().slice(0, 24) || 'Oyuncu',
        avatarId: String(p.avatarId || 'mask').slice(0, 24),
        title: String(p.title || 'Çaylak').slice(0, 32),
        won: Boolean(p.won),
        draw: Boolean(p.draw),
      }))
      .filter((p) => p.id.length > 0);

    if (participants.length === 0) {
      return { ok: false, deltas: {}, error: 'Geçerli katılımcı bulunamadı.' };
    }

    const avgElo =
      participants.reduce((sum, p) => sum + (this.data.players[p.id]?.elo ?? 1000), 0) /
      participants.length;

    const deltas: Record<string, number> = {};
    const nowIso = new Date().toISOString();
    const recordParts: RecentMatchRecord['participants'] = [];
    const winnerIds: string[] = [];

    for (const p of participants) {
      const existing: LeaderboardPlayer = this.data.players[p.id] ?? {
        id: p.id,
        name: p.name,
        avatarId: p.avatarId,
        title: p.title,
        elo: 1000,
        wins: 0,
        losses: 0,
        draws: 0,
        matches: 0,
        perGame: {},
        updatedAt: nowIso,
      };
      existing.name = p.name;
      if (p.avatarId) existing.avatarId = p.avatarId;
      if (p.title) existing.title = p.title;

      const gameStats: PerGameStats = existing.perGame[input.game] ?? {
        wins: 0,
        losses: 0,
        draws: 0,
        matches: 0,
        elo: 1000,
      };

      const outcome: 0 | 0.5 | 1 = p.draw ? 0.5 : p.won ? 1 : 0;
      const delta = computeEloDelta(existing.elo, avgElo, outcome);
      const gameDelta = computeEloDelta(gameStats.elo, avgElo, outcome);

      existing.elo = Math.max(100, existing.elo + delta);
      existing.matches += 1;
      gameStats.elo = Math.max(100, gameStats.elo + gameDelta);
      gameStats.matches += 1;

      if (p.draw) {
        existing.draws += 1;
        gameStats.draws += 1;
      } else if (p.won) {
        existing.wins += 1;
        gameStats.wins += 1;
        winnerIds.push(p.id);
      } else {
        existing.losses += 1;
        gameStats.losses += 1;
      }

      existing.perGame[input.game] = gameStats;
      existing.updatedAt = nowIso;
      this.data.players[p.id] = existing;
      deltas[p.id] = delta;

      recordParts.push({
        id: p.id,
        name: p.name,
        won: p.won,
        draw: p.draw,
        eloDelta: delta,
      });
    }

    this.seenMatchIds.add(matchId);
    this.data.recentMatches.unshift({
      matchId,
      game: input.game,
      mode: String(input.mode || 'standart').slice(0, 32),
      durationSec: Math.max(0, Math.round(Number(input.durationSec) || 0)),
      winnerIds,
      participants: recordParts,
      playedAt: nowIso,
    });
    if (this.data.recentMatches.length > 50) {
      this.data.recentMatches = this.data.recentMatches.slice(0, 50);
    }

    this.scheduleSave();
    return { ok: true, deltas };
  }

  getLeaderboard(game: 'all' | MpLeaderboardGame = 'all', limit = 25) {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 25));
    const list = Object.values(this.data.players)
      .map((p) => {
        if (game !== 'all') {
          const g = p.perGame[game];
          if (!g || g.matches === 0) return null;
          return {
            id: p.id,
            name: p.name,
            avatarId: p.avatarId,
            title: p.title,
            elo: g.elo,
            tier: getRankTier(g.elo),
            wins: g.wins,
            losses: g.losses,
            draws: g.draws,
            matches: g.matches,
            winRate: g.matches > 0 ? Math.round((g.wins / g.matches) * 100) : 0,
            updatedAt: p.updatedAt,
          };
        }
        return {
          id: p.id,
          name: p.name,
          avatarId: p.avatarId,
          title: p.title,
          elo: p.elo,
          tier: getRankTier(p.elo),
          wins: p.wins,
          losses: p.losses,
          draws: p.draws,
          matches: p.matches,
          winRate: p.matches > 0 ? Math.round((p.wins / p.matches) * 100) : 0,
          updatedAt: p.updatedAt,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.elo - a.elo || b.wins - a.wins)
      .slice(0, safeLimit);

    const recentMatches =
      game === 'all'
        ? this.data.recentMatches.slice(0, 20)
        : this.data.recentMatches.filter((m) => m.game === game).slice(0, 20);

    return { players: list, recentMatches };
  }
}

export const leaderboardStore = new LeaderboardStore();
