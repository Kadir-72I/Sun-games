import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Crown,
  ExternalLink,
  Eye,
  Gamepad2,
  Globe,
  KeyRound,
  Link2,
  Lock,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  loadMpProfile,
  MP_AVATAR_OPTIONS,
  updateMpProfile,
  type MpAvatarId,
  type MpPlayerProfile,
} from '../engine/mpProfile';
import {
  buildApiUrl,
  buildPartyInviteUrl,
  GAME_ID_TO_MP_KEY,
  MP_KEY_TO_GAME_ID,
  normalizeMpHost,
  storePendingInvite,
  type MpGameKey,
} from '../engine/mpUtils';
import {
  getP2PLiveStatus,
  runWebRTCDiagnostics,
  subscribeP2PLiveStatus,
  type P2PLiveStatus,
  type WebRTCDiagnosticReport,
} from '../engine/p2pMesh';
import {
  addCustomPoolServer,
  getServerDisplayInfo,
  getServerPoolSnapshot,
  isHomeServerHost,
  isRenderServerHost,
  probeServerPool,
  removeCustomPoolServer,
  setManualServerHost,
  subscribeServerPool,
  type MpServerPoolSnapshot,
} from '../engine/mpServerPool';
import { isSupabaseConfigured } from '../engine/supabaseClient';
import { fetchCloudLeaderboard } from '../engine/supabaseDirectory';
import { GAME_REGISTRY } from '../games/registry';
import { useParty } from './PartyContext';

export type HubTab = 'rooms' | 'tunnel' | 'party' | 'leaderboard';

interface ApiRoomListing {
  game: MpGameKey;
  code: string;
  hostName: string;
  hostIp: string;
  port: number;
  playerCount: number;
  maxPlayers: number;
  inGame: boolean;
  label: string;
  isLocal: boolean;
  hasPassword?: boolean;
  spectatorCount?: number;
}

interface LeaderboardRow {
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

interface RecentMatch {
  matchId: string;
  game: MpGameKey;
  mode: string;
  playedAt: string;
  participants: { id: string; name: string; won: boolean; draw: boolean; eloDelta: number }[];
}

interface HubGameEntry {
  key: MpGameKey;
  id: string;
  name: string;
  shortName: string;
}

function toShortLabel(title: string): string {
  const head = title.split(':')[0]?.trim() || title;
  return head.toLocaleUpperCase('tr');
}

const HUB_GAMES: HubGameEntry[] = GAME_REGISTRY.map((g) => {
  const key = GAME_ID_TO_MP_KEY[g.id];
  if (!key) return null;
  return {
    key,
    id: g.id,
    name: g.title,
    shortName: toShortLabel(g.title),
  };
}).filter((x): x is HubGameEntry => Boolean(x));

const GAME_NAME_BY_KEY: Record<MpGameKey, string> = HUB_GAMES.reduce(
  (acc, item) => {
    acc[item.key] = item.shortName;
    return acc;
  },
  {
    strike: 'SUN STRIKE 2',
    monopoly: 'SUN MONOPOLY',
    among: 'AMONG SUN',
    brawl: 'SUN BRAWL',
    imperium: 'IMPERIUM',
    solaris: 'SOLARIS',
    buckshot: 'BUCKSHOT',
  } as Record<MpGameKey, string>,
);

const TIER_STYLES: Record<string, string> = {
  Bronz: 'border-amber-700/40 bg-amber-900/20 text-amber-400',
  Gümüş: 'border-slate-400/35 bg-slate-400/15 text-slate-300',
  Altın: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
  Platin: 'border-sky-400/35 bg-sky-500/15 text-sky-300',
  Elmas: 'border-violet-400/35 bg-violet-500/15 text-violet-300',
  DoomLord: 'border-red-500/40 bg-red-500/15 text-red-300',
};

function parseQuickJoinInput(raw: string): { code: string; host: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { code: '', host: '' };

  if (trimmed.includes('#')) {
    const [h, c] = trimmed.split('#');
    return {
      host: normalizeMpHost(h || ''),
      code: (c ?? '').trim().toUpperCase().slice(0, 6),
    };
  }

  const parts = trimmed.split(/\s+/);
  if (parts.length >= 2) {
    const last = parts[parts.length - 1];
    const first = parts.slice(0, -1).join(' ');
    if (/^[a-z0-9]{4,6}$/i.test(last)) {
      return { host: normalizeMpHost(first), code: last.toUpperCase() };
    }
  }

  if (trimmed.includes('.') || trimmed.includes(':') || /^https?:\/\//i.test(trimmed)) {
    return { host: normalizeMpHost(trimmed), code: '' };
  }

  return { code: trimmed.toUpperCase().slice(0, 6), host: '' };
}

function formatClockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function latencyDotClass(pingMs: number): string {
  if (pingMs <= 65) return 'bg-emerald-500';
  if (pingMs <= 140) return 'bg-amber-400';
  return 'bg-rose-500';
}

interface MultiplayerHubModalProps {
  initialTab?: HubTab;
  onJoinGame: (gameId: string) => void;
  onClose: () => void;
}

export function MultiplayerHubModal({
  initialTab = 'rooms',
  onJoinGame,
  onClose,
}: MultiplayerHubModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const supabaseReady = isSupabaseConfigured();
  const [tab, setTab] = useState<HubTab>(initialTab);

  // Rooms & Quick Join (always active Node /api/rooms)
  const [rooms, setRooms] = useState<ApiRoomListing[]>([]);
  const [localHost, setLocalHost] = useState('');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | MpGameKey>('all');
  const [manualGame, setManualGame] = useState<MpGameKey>(HUB_GAMES[0]?.key ?? 'strike');
  const [quickInput, setQuickInput] = useState('');
  const [showRoomPass, setShowRoomPass] = useState(false);
  const [manualPassword, setManualPassword] = useState('');

  // Server Pool & Real WebRTC P2P Diagnostics
  const [serverPool, setServerPool] = useState<MpServerPoolSnapshot>(() => getServerPoolSnapshot());
  const [poolInput, setPoolInput] = useState('');
  const [p2pStatus, setP2pStatus] = useState<P2PLiveStatus>(() => getP2PLiveStatus());
  const [diagBusy, setDiagBusy] = useState(false);
  const [diagReport, setDiagReport] = useState<WebRTCDiagnosticReport | null>(null);

  // Leaderboard & Profile (always Supabase when configured, Node fallback)
  const [lbGame, setLbGame] = useState<'all' | MpGameKey>('all');
  const [lbRows, setLbRows] = useState<LeaderboardRow[]>([]);
  const [lbMatches, setLbMatches] = useState<RecentMatch[]>([]);
  const [profile, setProfile] = useState<MpPlayerProfile>(() => loadMpProfile());
  const [editName, setEditName] = useState(() => loadMpProfile().name);

  // Party
  const partyCtx = useParty();
  const [partyJoinCode, setPartyJoinCode] = useState('');
  const [partyChatText, setPartyChatText] = useState('');
  const [copiedParty, setCopiedParty] = useState(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (dlg && !dlg.open) dlg.showModal();
    const unsub = subscribeServerPool(setServerPool);
    const unsubP2p = subscribeP2PLiveStatus(setP2pStatus);
    void probeServerPool();
    return () => {
      unsub();
      unsubP2p();
    };
  }, []);

  // Unified room fetch: all 7 games register rooms on the active Node WebSocket server (/api/rooms)
  const fetchRooms = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(buildApiUrl('/api/rooms'), { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as {
          localHost?: string;
          rooms?: ApiRoomListing[];
        };
        setRooms(Array.isArray(data.rooms) ? data.rooms : []);
        if (data.localHost) setLocalHost(data.localHost);
      }
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, []);

  // Unified leaderboard fetch: Supabase first whenever configured, Node fallback only if unreachable
  const fetchLeaderboard = useCallback(
    async (g: 'all' | MpGameKey) => {
      if (supabaseReady) {
        try {
          const data = await fetchCloudLeaderboard(g, 25);
          setLbRows(data.players);
          setLbMatches(data.recentMatches);
          return;
        } catch {
          // fall back to Node API below
        }
      }
      try {
        const res = await fetch(buildApiUrl(`/api/leaderboard?game=${g}&limit=25`), {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = (await res.json()) as {
            players?: LeaderboardRow[];
            recentMatches?: RecentMatch[];
          };
          setLbRows(Array.isArray(data.players) ? data.players : []);
          setLbMatches(Array.isArray(data.recentMatches) ? data.recentMatches : []);
        }
      } catch {
        // ignore
      }
    },
    [supabaseReady],
  );

  useEffect(() => {
    if (tab !== 'rooms') return;
    void fetchRooms();
    const id = window.setInterval(() => {
      if (!document.hidden) void fetchRooms();
    }, 4000);
    return () => window.clearInterval(id);
  }, [fetchRooms, serverPool.activeHost, tab]);

  useEffect(() => {
    if (tab === 'leaderboard') void fetchLeaderboard(lbGame);
  }, [tab, lbGame, fetchLeaderboard]);

  const handleRunDiagnostics = async () => {
    setDiagBusy(true);
    try {
      const report = await runWebRTCDiagnostics();
      setDiagReport(report);
    } finally {
      setDiagBusy(false);
    }
  };

  const navigateExternalSite = (url: string) => {
    window.location.assign(url);
  };

  const joinRoom = (room: ApiRoomListing, spectator = false) => {
    const gameId = MP_KEY_TO_GAME_ID[room.game];
    storePendingInvite({
      gameId,
      code: room.code,
      host: room.isLocal ? '' : `${room.hostIp}:${room.port}`,
      spectator,
      password: manualPassword.trim() || undefined,
    });
    onClose();
    onJoinGame(gameId);
  };

  const parsedQuick = useMemo(() => parseQuickJoinInput(quickInput), [quickInput]);
  const canQuickJoin = parsedQuick.code.length >= 4 || Boolean(parsedQuick.host);

  const joinManual = (spectator = false) => {
    const { code, host } = parsedQuick;
    if (code.length < 4 && !host) return;
    const gameId = MP_KEY_TO_GAME_ID[manualGame];
    storePendingInvite({
      gameId,
      code,
      host: host || undefined,
      spectator,
      password: manualPassword.trim() || undefined,
    });
    onClose();
    onJoinGame(gameId);
  };

  const saveProfileChanges = (patch: {
    name?: string;
    avatarId?: MpAvatarId;
    selectedTitle?: string;
  }) => {
    const next = updateMpProfile(patch);
    setProfile(next);
  };

  const visibleRooms = filter === 'all' ? rooms : rooms.filter((r) => r.game === filter);

  // Active server summary for bottom status bar
  const activePoolEntry = serverPool.statuses.find((s) => s.host === serverPool.activeHost);
  const activeInfo = serverPool.activeHost ? getServerDisplayInfo(serverPool.activeHost) : null;
  const footerStatus = useMemo(() => {
    if (activePoolEntry?.probeState === 'probing') {
      return { dot: 'bg-amber-400', text: `Sunucu: ${activeInfo?.title ?? 'Otomatik'} (Ölçülüyor...)` };
    }
    if (activePoolEntry?.probeState === 'waking') {
      return {
        dot: 'bg-amber-400',
        text: `Sunucu: ${activeInfo?.title ?? 'Otomatik'} (Uyanıyor olabilir...)`,
      };
    }
    if (activePoolEntry?.online && activePoolEntry.pingMs !== null) {
      const modeName = serverPool.manualHost ? activeInfo?.title ?? activePoolEntry.label : 'Otomatik';
      return {
        dot: latencyDotClass(activePoolEntry.pingMs),
        text: `Sunucu: ${modeName} (Bağlı • ${activePoolEntry.pingMs} ms)`,
      };
    }
    if (activePoolEntry && !activePoolEntry.online) {
      return {
        dot: 'bg-rose-500',
        text: `Sunucu: ${activeInfo?.title ?? 'Bilinmiyor'} (${activePoolEntry.errorReason ?? 'Erişilemiyor'})`,
      };
    }
    return { dot: 'bg-emerald-500', text: 'Sunucu: Otomatik' };
  }, [activeInfo?.title, activePoolEntry, serverPool.manualHost]);

  const isAutoSelected = !serverPool.manualHost;
  const isRenderActive = isRenderServerHost(serverPool.activeHost);
  const isHomeActive = isHomeServerHost(serverPool.activeHost);

  return (
    <dialog
      ref={dialogRef}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="fixed inset-0 m-auto w-[min(920px,calc(100vw-2rem))] max-h-[88vh] overflow-hidden rounded-2xl border border-[var(--p-border-strong)] bg-[var(--p-surface)] p-0 text-[var(--p-text)] shadow-2xl shadow-black/65"
    >
      <div className="flex max-h-[88vh] flex-col">
        {/* TOP HEADER (No confusing LAN/Internet toggle) */}
        <div className="flex items-center justify-between gap-4 border-b border-[var(--p-border)] bg-[var(--p-footer)] px-6 py-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]">
              <Globe className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-display text-lg font-bold tracking-tight text-[var(--p-text-strong)]">
                  Çok Oyunculu Merkezi
                </h2>
                <span className="shrink-0 rounded-md border border-[var(--p-border)] bg-[var(--p-surface-2)] px-1.5 py-0.5 font-mono-num text-[11px] font-medium text-[var(--p-text-muted)]">
                  v3.0
                </span>
              </div>
              <p className="text-xs text-[var(--p-text-muted)]">
                Odalar, parti, liderlik ve sunucu bağlantısı
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-lg p-1.5 text-[var(--p-text-muted)] transition hover:bg-[var(--p-ghost-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 4 CLEAN UNDERLINE TABS */}
        <div
          className="flex items-center gap-6 overflow-x-auto border-b border-[var(--p-border)] bg-[var(--p-surface)] px-6"
          role="tablist"
          aria-label="Çok oyunculu sekmeleri"
        >
          {(
            [
              { id: 'rooms', label: `Odalar & Katıl (${rooms.length})` },
              {
                id: 'party',
                label: partyCtx.party ? `Parti (${partyCtx.party.members.length})` : 'Parti',
              },
              { id: 'leaderboard', label: 'Liderlik & Profil' },
              { id: 'tunnel', label: 'Sunucu & Bağlantı' },
            ] as Array<{ id: HubTab; label: string }>
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`relative inline-flex shrink-0 items-center gap-1.5 py-3 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'text-[var(--p-text-strong)]'
                    : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                }`}
              >
                <span>{t.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[var(--p-accent)]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* BODY CONTENT */}
        <div className="launcher-scroll flex-1 overflow-y-auto p-6">
          {/* TAB 1: ODALAR & KATIL */}
          {tab === 'rooms' && (
            <div className="portal-fade-up space-y-5">
              {/* Single-Row Quick Join Bar */}
              <form
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault();
                  joinManual(false);
                }}
                className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/70 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--p-text-strong)]">
                    Hızlı Katıl
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowRoomPass((v) => !v)}
                    className={`inline-flex items-center gap-1 text-[11px] font-medium transition cursor-pointer ${
                      showRoomPass || manualPassword
                        ? 'text-[var(--p-accent-bright)]'
                        : 'text-[var(--p-text-subtle)] hover:text-[var(--p-text-muted)]'
                    }`}
                  >
                    <Lock className="h-3 w-3" />
                    {manualPassword ? 'Oda şifresi ayarlı' : 'Oda şifresi ekle'}
                  </button>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  <div className="relative shrink-0 sm:w-44">
                    <Gamepad2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                    <select
                      name="sun_quick_game"
                      aria-label="Oyun seç"
                      value={manualGame}
                      onChange={(e) => setManualGame(e.target.value as MpGameKey)}
                      className="h-10 w-full rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] pl-9 pr-7 text-xs font-semibold text-[var(--p-text-strong)] outline-none transition hover:bg-[var(--p-input-hover)] focus:border-[var(--p-border-strong)]"
                    >
                      {HUB_GAMES.map((g) => (
                        <option key={g.key} value={g.key}>
                          {g.shortName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="relative min-w-0 flex-1">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                    <input
                      type="text"
                      name="sun_quick_room_or_host"
                      autoComplete="off"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      spellCheck={false}
                      value={quickInput}
                      onChange={(e) => setQuickInput(e.target.value)}
                      placeholder="Oda kodu veya sunucu adresi..."
                      className="h-10 w-full rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] pl-9 pr-3 text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] outline-none transition hover:bg-[var(--p-input-hover)] focus:border-[var(--p-border-strong)]"
                    />
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="submit"
                      disabled={!canQuickJoin}
                      className="btn-primary-cta h-10 rounded-lg px-5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Odaya Katıl
                    </button>
                    <button
                      type="button"
                      disabled={!canQuickJoin}
                      onClick={() => joinManual(true)}
                      className="h-10 rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface-3)]/70 px-4 text-xs font-semibold text-[var(--p-text-strong)] transition hover:bg-[var(--p-surface-hover)] disabled:opacity-40 cursor-pointer"
                    >
                      Seyirci
                    </button>
                  </div>
                </div>

                {showRoomPass && (
                  <div className="pt-1">
                    <div className="relative w-60">
                      <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                      <input
                        type="text"
                        name="sun_room_passcode"
                        autoComplete="new-password"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        spellCheck={false}
                        value={manualPassword}
                        onChange={(e) => setManualPassword(e.target.value)}
                        placeholder="Oda şifresi (isteğe bağlı)"
                        className="h-8 w-full rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] pl-8 pr-2.5 text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] outline-none focus:border-[var(--p-border-strong)]"
                      />
                    </div>
                  </div>
                )}
              </form>

              {/* Dynamic Game Filter Pills + Ghost Refresh */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      filter === 'all'
                        ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)] shadow-sm'
                        : 'border border-[var(--p-border)] bg-[var(--p-surface-2)]/60 text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                    }`}
                  >
                    Tümü ({rooms.length})
                  </button>
                  {HUB_GAMES.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => setFilter(g.key)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        filter === g.key
                          ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)] shadow-sm'
                          : 'border border-[var(--p-border)] bg-[var(--p-surface-2)]/60 text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                      }`}
                    >
                      {g.shortName}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => void fetchRooms()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--p-border)] bg-transparent px-3 py-1 text-xs font-medium text-[var(--p-text-muted)] transition hover:bg-[var(--p-ghost-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-[var(--p-accent-bright)]' : ''}`} />
                  Yenile
                </button>
              </div>

              {/* Open Rooms Grid or Calm Empty State */}
              {visibleRooms.length === 0 ? (
                <div className="flex min-h-[245px] flex-col items-center justify-center rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/40 px-6 py-12 text-center">
                  <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]">
                    <Radio className="h-6 w-6" />
                  </div>
                  <h3 className="font-display text-base font-bold text-[var(--p-text-strong)]">
                    Şu an açık oda bulunamadı
                  </h3>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--p-text-muted)]">
                    Yukarıdan oda koduyla katılabilir veya bir oyun başlatıp yeni oda kurabilirsin.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {visibleRooms.map((r) => (
                    <div
                      key={`${r.game}:${r.hostIp}:${r.port}:${r.code}`}
                      className="flex flex-col justify-between gap-3.5 rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 p-4 transition hover:border-[var(--p-border-strong)]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-[var(--p-accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--p-accent-bright)]">
                              {GAME_NAME_BY_KEY[r.game] ?? r.game}
                            </span>
                            <span className="font-mono-num text-sm font-bold tracking-wider text-[var(--p-text-strong)]">
                              {r.code}
                            </span>
                            {r.hasPassword && <Lock className="h-3.5 w-3.5 text-[var(--p-text-muted)]" />}
                          </div>
                          {r.inGame && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                              Maçta
                            </span>
                          )}
                        </div>

                        <div className="mt-2 text-xs font-semibold text-[var(--p-text-strong)]">
                          {r.hostName}{' '}
                          <span className="font-normal text-[var(--p-text-muted)]">• {r.label}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--p-text-subtle)]">
                          <span className="inline-flex items-center gap-1 font-mono-num">
                            <Users className="h-3 w-3" /> {r.playerCount}/{r.maxPlayers}
                          </span>
                          <span>• {r.isLocal ? 'Bu PC' : r.hostIp}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => joinRoom(r, false)}
                          className="btn-primary-cta flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          {r.inGame ? 'Geri Dön / Katıl' : 'Katıl'}
                        </button>
                        <button
                          type="button"
                          onClick={() => joinRoom(r, true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface-3)]/70 px-3 py-2 text-xs font-semibold text-[var(--p-text)] transition hover:bg-[var(--p-surface-hover)] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" /> İzle
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PARTİ */}
          {tab === 'party' && (
            <div className="portal-fade-up space-y-4">
              {!partyCtx.party ? (
                <div className="flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/50 px-6 py-10 text-center">
                  <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-full border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]">
                    <Users className="h-5 w-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-[var(--p-text-strong)]">
                    Cross-Game Parti Kur veya Katıl
                  </h3>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--p-text-muted)]">
                    Parti kurduğunda arkadaşların tüm {GAME_REGISTRY.length} oyun boyunca seninle kalır.
                    Lider herhangi bir oyunu seçtiğinde herkes otomatik olarak aynı odaya taşınır.
                  </p>

                  <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        partyCtx.createParty();
                      }}
                      disabled={!partyCtx.connected}
                      className="btn-primary-cta h-10 rounded-lg px-6 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      Yeni Parti Kur
                    </button>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        name="sun_party_code"
                        autoComplete="off"
                        data-lpignore="true"
                        value={partyJoinCode}
                        onChange={(e) => setPartyJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                        placeholder="Parti Kodu"
                        className="h-10 w-32 rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] px-3 font-mono-num text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] outline-none focus:border-[var(--p-border-strong)]"
                      />
                      <button
                        type="button"
                        onClick={() => partyCtx.joinParty(partyJoinCode)}
                        disabled={partyJoinCode.trim().length < 4 || !partyCtx.connected}
                        className="h-10 rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface-3)]/80 px-4 text-xs font-semibold text-[var(--p-text-strong)] transition hover:bg-[var(--p-surface-hover)] disabled:opacity-40 cursor-pointer"
                      >
                        Katıl
                      </button>
                    </div>
                  </div>

                  {!partyCtx.connected && (
                    <p className="mt-3 text-[11px] text-[var(--p-text-subtle)]">
                      Parti sunucusuna bağlanılıyor...
                    </p>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 p-4 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-num text-sm font-bold tracking-wider text-[var(--p-text-strong)]">
                        PARTİ: <span className="text-[var(--p-accent-bright)]">{partyCtx.party.code}</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard
                              ?.writeText(buildPartyInviteUrl(partyCtx.party!.code, localHost))
                              .catch(() => {});
                            setCopiedParty(true);
                            setTimeout(() => setCopiedParty(false), 1500);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--p-border)] bg-[var(--p-surface-3)] px-2.5 py-1 text-[11px] font-semibold text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] cursor-pointer"
                        >
                          {copiedParty ? <Check className="h-3 w-3 text-emerald-500" /> : <Link2 className="h-3 w-3" />}
                          {copiedParty ? 'Kopyalandı' : 'Davet'}
                        </button>
                        <button
                          type="button"
                          onClick={partyCtx.leaveParty}
                          className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                        >
                          Ayrıl
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {partyCtx.party.members.map((m) => {
                        const av = MP_AVATAR_OPTIONS.find((a) => a.id === m.avatarId)?.emoji ?? '🎭';
                        return (
                          <div
                            key={m.id}
                            className="flex items-center justify-between rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-3)]/50 px-3 py-2 text-xs"
                          >
                            <span className="flex items-center gap-2 font-semibold text-[var(--p-text-strong)]">
                              <span>{av}</span>
                              {m.name}
                              {m.id === partyCtx.party!.leaderId && (
                                <Crown className="h-3.5 w-3.5 text-amber-400" />
                              )}
                            </span>
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                  m.ready ? 'text-emerald-400' : 'text-[var(--p-text-subtle)]'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    m.ready ? 'bg-emerald-500' : 'bg-slate-500'
                                  }`}
                                />
                                {m.ready ? 'Hazır' : 'Bekliyor'}
                              </span>
                              {partyCtx.isLeader && m.id !== partyCtx.memberId && (
                                <button
                                  type="button"
                                  onClick={() => partyCtx.kickMember(m.id)}
                                  className="text-rose-400 hover:text-rose-300 cursor-pointer"
                                  title="Partiden çıkar"
                                >
                                  <UserX className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {partyCtx.isLeader && (
                      <div className="space-y-2 border-t border-[var(--p-border)] pt-3">
                        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--p-text-subtle)]">
                          Tüm Partiyle Oyun Başlat
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {HUB_GAMES.map((g) => (
                            <button
                              key={g.key}
                              type="button"
                              onClick={() => {
                                onClose();
                                partyCtx.launchGameForParty(g.id);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--p-text-strong)] transition hover:border-[var(--p-accent-border)] hover:bg-[var(--p-accent-soft)] cursor-pointer"
                            >
                              <Play className="h-3 w-3 fill-current text-[var(--p-accent-bright)]" />
                              {g.shortName}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 p-4">
                    <div className="mb-2.5 text-xs font-semibold text-[var(--p-text-strong)]">
                      Parti Sohbeti
                    </div>
                    <div className="launcher-scroll mb-3 max-h-56 flex-1 space-y-1.5 overflow-y-auto text-xs">
                      {partyCtx.chat.length === 0 ? (
                        <div className="text-[var(--p-text-subtle)]">Henüz mesaj yok...</div>
                      ) : (
                        partyCtx.chat.map((c) => (
                          <div key={c.id} className="break-words">
                            <strong className="text-[var(--p-accent-bright)]">{c.fromName}:</strong>{' '}
                            <span className="text-[var(--p-text)]">{c.text}</span>
                          </div>
                        ))
                      )}
                    </div>
                    <form
                      autoComplete="off"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!partyChatText.trim()) return;
                        partyCtx.sendChat(partyChatText);
                        setPartyChatText('');
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        name="sun_party_chat"
                        autoComplete="off"
                        value={partyChatText}
                        onChange={(e) => setPartyChatText(e.target.value)}
                        placeholder="Mesaj yaz..."
                        className="min-w-0 flex-1 rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] px-3 py-2 text-xs text-[var(--p-text-strong)] outline-none focus:border-[var(--p-border-strong)]"
                      />
                      <button
                        type="submit"
                        className="btn-primary-cta rounded-lg px-3.5 py-2 cursor-pointer"
                        aria-label="Gönder"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: LİDERLİK & PROFİL */}
          {tab === 'leaderboard' && (
            <div className="portal-fade-up grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-4 rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 p-4 space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--p-text-strong)]">
                  <Shield className="h-4 w-4 text-[var(--p-accent-bright)]" />
                  Oyuncu Profilin
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    name="sun_profile_name"
                    autoComplete="off"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value.slice(0, 22))}
                    className="min-w-0 flex-1 rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] px-3 py-2 text-xs text-[var(--p-text-strong)] outline-none focus:border-[var(--p-border-strong)]"
                  />
                  <button
                    type="button"
                    onClick={() => saveProfileChanges({ name: editName })}
                    className="btn-primary-cta rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    Kaydet
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {MP_AVATAR_OPTIONS.map((av) => (
                    <button
                      key={av.id}
                      type="button"
                      title={av.label}
                      onClick={() => saveProfileChanges({ avatarId: av.id })}
                      className={`rounded-lg border p-2 text-base transition cursor-pointer ${
                        profile.avatarId === av.id
                          ? 'border-[var(--p-accent)] bg-[var(--p-accent-soft)]'
                          : 'border-[var(--p-border)] bg-[var(--p-surface-3)]/50 hover:border-[var(--p-border-strong)]'
                      }`}
                    >
                      {av.emoji}
                    </button>
                  ))}
                </div>

                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--p-text-subtle)]">
                    Unvan
                  </div>
                  <select
                    value={profile.selectedTitle}
                    onChange={(e) => saveProfileChanges({ selectedTitle: e.target.value })}
                    className="w-full rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] px-3 py-2 text-xs text-[var(--p-text-strong)] outline-none focus:border-[var(--p-border-strong)]"
                  >
                    {profile.unlockedTitles.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-3)]/50 p-2.5">
                    <div className="font-mono-num text-sm font-bold text-emerald-400">
                      {profile.localStats.wins}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--p-text-muted)]">Zafer</div>
                  </div>
                  <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-3)]/50 p-2.5">
                    <div className="font-mono-num text-sm font-bold text-rose-400">
                      {profile.localStats.losses}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--p-text-muted)]">Yenilgi</div>
                  </div>
                  <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-3)]/50 p-2.5">
                    <div className="font-mono-num text-sm font-bold text-[var(--p-text-strong)]">
                      {profile.localStats.matches}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--p-text-muted)]">Maç</div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-8 space-y-3.5">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLbGame('all')}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      lbGame === 'all'
                        ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)]'
                        : 'border border-[var(--p-border)] bg-[var(--p-surface-2)]/60 text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                    }`}
                  >
                    Genel
                  </button>
                  {HUB_GAMES.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => setLbGame(g.key)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        lbGame === g.key
                          ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)]'
                          : 'border border-[var(--p-border)] bg-[var(--p-surface-2)]/60 text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                      }`}
                    >
                      {g.shortName}
                    </button>
                  ))}
                </div>

                <div className="overflow-hidden rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/55">
                  {lbRows.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[var(--p-text-muted)]">
                      Henüz kaydedilmiş çok oyunculu maç yok. Arkadaşlarınla ilk maçı oynayınca
                      ELO sıralaması burada görünecek.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--p-divider)]">
                      {lbRows.map((row, idx) => {
                        const av = MP_AVATAR_OPTIONS.find((a) => a.id === row.avatarId)?.emoji ?? '🎭';
                        return (
                          <div
                            key={row.id}
                            className="flex items-center justify-between px-4 py-2.5 text-xs transition hover:bg-[var(--p-ghost-hover)]"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="w-6 font-mono-num font-bold text-[var(--p-text-subtle)]">
                                #{idx + 1}
                              </span>
                              <span>{av}</span>
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-[var(--p-text-strong)]">
                                  {row.name}
                                </div>
                                <div className="text-[10px] text-[var(--p-text-muted)]">
                                  {row.title} • {row.wins}G / {row.losses}M (%{row.winRate})
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2.5">
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                                  TIER_STYLES[row.tier] ??
                                  'border-[var(--p-border)] bg-[var(--p-surface-3)] text-[var(--p-text-muted)]'
                                }`}
                              >
                                {row.tier}
                              </span>
                              <span className="font-mono-num text-sm font-bold text-[var(--p-text-strong)]">
                                {row.elo}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {lbMatches.length > 0 && (
                  <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/55 p-3.5 space-y-2">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--p-text-subtle)]">
                      Son Maçlar
                    </div>
                    {lbMatches.slice(0, 6).map((m) => (
                      <div
                        key={m.matchId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-3)]/45 px-3 py-2 text-xs"
                      >
                        <span className="truncate font-medium text-[var(--p-text-strong)]">
                          <span className="text-[var(--p-accent-bright)]">
                            {GAME_NAME_BY_KEY[m.game] ?? m.game}
                          </span>{' '}
                          • {m.participants.map((p) => p.name).join(', ')}
                        </span>
                        <span className="shrink-0 font-mono-num text-[10px] text-[var(--p-text-subtle)]">
                          {new Date(m.playedAt).toLocaleDateString('tr-TR', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: SUNUCU & BAĞLANTI */}
          {tab === 'tunnel' && (
            <div className="portal-fade-up space-y-4">
              {/* BLOCK 1: Sunucu Havuzu & Bağlantı */}
              <section className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[var(--p-text-strong)]">
                      Sunucu Havuzu &amp; Bağlantı
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--p-text-muted)]">
                      Oyun/WebSocket hedefini seç veya doğrudan istediğin siteye geç.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {serverPool.lastCheckedAt && (
                      <span className="font-mono-num text-[11px] text-[var(--p-text-subtle)]">
                        Son ölçüm: {formatClockTime(serverPool.lastCheckedAt)}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={serverPool.probing}
                      onClick={() => void probeServerPool()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--p-text-strong)] transition hover:bg-[var(--p-ghost-hover)] disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          serverPool.probing ? 'animate-spin text-[var(--p-accent-bright)]' : ''
                        }`}
                      />
                      {serverPool.probing ? 'Ölçülüyor...' : 'Ping Ölç'}
                    </button>
                  </div>
                </div>

                {/* Mode & Direct Site Navigation Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setManualServerHost(null);
                      void probeServerPool();
                    }}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                      isAutoSelected
                        ? 'border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-text-strong)]'
                        : 'border-[var(--p-border)] bg-[var(--p-surface)]/70 text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                    }`}
                  >
                    Otomatik (En Hızlı)
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateExternalSite('https://play.sunstudio.com.tr')}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                      isRenderActive && !isAutoSelected
                        ? 'border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-text-strong)]'
                        : 'border-[var(--p-border)] bg-[var(--p-surface)]/70 text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                    }`}
                  >
                    <span>Ana Siteye Git (play.sunstudio.com.tr)</span>
                    <ExternalLink className="h-3 w-3 opacity-75" />
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateExternalSite('https://ev.sunstudio.com.tr')}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                      isHomeActive && !isAutoSelected
                        ? 'border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-text-strong)]'
                        : 'border-[var(--p-border)] bg-[var(--p-surface)]/70 text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                    }`}
                  >
                    <span>Ev Sunucusuna Git (ev.sunstudio.com.tr)</span>
                    <ExternalLink className="h-3 w-3 opacity-75" />
                  </button>
                </div>

                {/* 2-Column Unified Server Pool Cards */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {serverPool.hosts.map((h) => {
                    const info = getServerDisplayInfo(h);
                    const st = serverPool.statuses.find((s) => s.host === h);
                    const isActive = serverPool.activeHost === h;
                    const pState = st?.probeState ?? (st?.online ? 'online' : 'idle');

                    return (
                      <div
                        key={h}
                        className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3.5 transition ${
                          isActive
                            ? 'border-[var(--p-accent-border)] bg-[var(--p-surface-3)]/65'
                            : 'border-[var(--p-border)] bg-[var(--p-surface)]/75 hover:border-[var(--p-border-strong)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setManualServerHost(h)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-xs font-bold text-[var(--p-text-strong)]">
                              {info.title}
                            </span>

                            {pState === 'probing' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
                                Ölçülüyor...
                              </span>
                            ) : pState === 'waking' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
                                Uyanıyor olabilir...
                              </span>
                            ) : st?.online && st.pingMs !== null ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-mono-num text-[10px] font-semibold text-emerald-400">
                                <span className={`h-1.5 w-1.5 rounded-full ${latencyDotClass(st.pingMs)}`} />
                                {st.pingMs} ms
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/12 px-2 py-0.5 text-[10px] font-semibold text-rose-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                                Çevrimdışı
                              </span>
                            )}

                            {isActive && (
                              <span className="rounded-md bg-[var(--p-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--p-accent-bright)]">
                                {serverPool.manualHost ? 'Seçili' : 'Otomatik'}
                              </span>
                            )}
                          </div>

                          {/* Single clean domain line (no duplicate title/domain) */}
                          <div className="mt-1 truncate font-mono-num text-[11px] text-[var(--p-text-subtle)]">
                            {info.domain}
                            {st?.online ? ` • ${st.players} oyuncu • ${st.rooms} oda` : ''}
                          </div>

                          {/* Explicit real error reason when offline */}
                          {pState === 'offline' && st?.errorReason && (
                            <div className="mt-1 text-[11px] text-rose-400/90">
                              {st.errorReason}
                            </div>
                          )}
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          {isActive && (
                            <button
                              type="button"
                              onClick={() => navigateExternalSite(info.siteUrl)}
                              title={`${info.siteUrl} adresini aç`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--p-border)] bg-[var(--p-surface)] px-2 py-1 text-[10px] font-semibold text-[var(--p-text-muted)] transition hover:border-[var(--p-border-strong)] hover:text-[var(--p-text-strong)] cursor-pointer"
                            >
                              Siteyi Aç
                              <ExternalLink className="h-3 w-3" />
                            </button>
                          )}

                          {/* Delete icon ONLY on user-added custom servers, NEVER on built-ins */}
                          {!info.isBuiltIn && (
                            <button
                              type="button"
                              onClick={() => removeCustomPoolServer(h)}
                              title="Özel sunucuyu kaldır"
                              aria-label="Özel sunucuyu kaldır"
                              className="rounded-lg p-1.5 text-[var(--p-text-subtle)] transition hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Single-Row Add Custom Server Bar */}
                <form
                  autoComplete="off"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!poolInput.trim()) return;
                    addCustomPoolServer(poolInput.trim());
                    setPoolInput('');
                  }}
                  className="flex gap-2.5"
                >
                  <input
                    type="text"
                    name="sun_pool_add_host"
                    autoComplete="off"
                    value={poolInput}
                    onChange={(e) => setPoolInput(e.target.value)}
                    placeholder="Özel sunucu adresi ekle (ör. sunucum.example.com veya 192.168.1.25:5173)"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] px-3 text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] outline-none focus:border-[var(--p-border-strong)]"
                  />
                  <button
                    type="submit"
                    className="btn-primary-cta inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-4 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Ekle
                  </button>
                </form>
              </section>

              {/* BLOCK 2: Real WebRTC P2P & NAT Teşhisi */}
              <section className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-[var(--p-accent-bright)]" />
                      <h3 className="font-display text-sm font-bold text-[var(--p-text-strong)]">
                        WebRTC P2P &amp; NAT Teşhisi
                      </h3>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--p-text-muted)]">
                      Tarayıcının gerçek RTCDataChannel, Google STUN ve NAT uyumluluğunu doğrula.
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    {diagReport && (
                      <span className="font-mono-num text-[11px] text-[var(--p-text-subtle)]">
                        Test: {formatClockTime(diagReport.testedAt)}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={diagBusy}
                      onClick={() => void handleRunDiagnostics()}
                      className="btn-primary-cta inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${diagBusy ? 'animate-spin' : ''}`} />
                      {diagBusy ? 'Test Ediliyor...' : 'Bağlantıyı Test Et'}
                    </button>
                  </div>
                </div>

                {/* 3 Diagnostic Result Cards */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {/* 1) Loopback DataChannel */}
                  <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)]/80 p-3.5 space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--p-text-subtle)]">
                      1. WebRTC DataChannel
                    </div>
                    {diagReport ? (
                      <>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--p-text-strong)]">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              diagReport.loopback.ok ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                          <span>{diagReport.loopback.summary}</span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-[var(--p-text-muted)]">
                          {diagReport.loopback.detail}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-[var(--p-text-muted)]">
                        Yerel ping/pong testi için &ldquo;Bağlantıyı Test Et&rdquo;e tıkla.
                      </p>
                    )}
                  </div>

                  {/* 2) STUN Reachability */}
                  <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)]/80 p-3.5 space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--p-text-subtle)]">
                      2. STUN Sunucu Erişimi
                    </div>
                    {diagReport ? (
                      <>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--p-text-strong)]">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              diagReport.stun.ok ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                          <span>{diagReport.stun.summary}</span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-[var(--p-text-muted)]">
                          {diagReport.stun.detail}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-[var(--p-text-muted)]">
                        stun.l.google.com:19302 dış aday (srflx) erişimini kontrol eder.
                      </p>
                    )}
                  </div>

                  {/* 3) NAT Type Analysis */}
                  <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)]/80 p-3.5 space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--p-text-subtle)]">
                      3. NAT Tipi Analizi
                    </div>
                    {diagReport ? (
                      <>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--p-text-strong)]">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              diagReport.nat.tone === 'good'
                                ? 'bg-emerald-500'
                                : diagReport.nat.tone === 'warn'
                                  ? 'bg-amber-400'
                                  : 'bg-rose-500'
                            }`}
                          />
                          <span>{diagReport.nat.summary}</span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-[var(--p-text-muted)]">
                          {diagReport.nat.detail}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-[var(--p-text-muted)]">
                        Mevcut durum: {p2pStatus.natLabel}
                      </p>
                    )}
                  </div>
                </div>

                {/* Transparent 1-line technical summary */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--p-border)] pt-3 text-[11px] text-[var(--p-text-muted)]">
                  <span>
                    ICE adayları:{' '}
                    <span className="font-mono-num text-[var(--p-text-strong)]">
                      {diagReport && diagReport.stun.candidateTypes.length > 0
                        ? diagReport.stun.candidateTypes.join(', ')
                        : p2pStatus.icePath !== 'none'
                          ? p2pStatus.icePath
                          : 'henüz ölçülmedi'}
                    </span>
                    {p2pStatus.active ? ` • Canlı maç P2P: ${p2pStatus.peerCount} eş` : ''}
                  </span>
                  <span className="text-[var(--p-text-subtle)]">
                    WebRTC P2P tüm {GAME_REGISTRY.length} oyunda aktiftir (otomatik WebSocket yedekli).
                  </span>
                </div>
              </section>
            </div>
          )}
        </div>

        {/* BOTTOM 1-LINE STATUS BAR */}
        <footer className="flex items-center justify-between gap-3 border-t border-[var(--p-border)] bg-[var(--p-footer)] px-6 py-2.5 text-[11px] text-[var(--p-text-muted)]">
          <span className="inline-flex items-center gap-2 truncate">
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${footerStatus.dot}`} />
            <span className="truncate">{footerStatus.text}</span>
          </span>
          {localHost && (
            <span className="hidden sm:inline shrink-0 font-mono-num text-[10px] text-[var(--p-text-subtle)]">
              Bu PC: {localHost}
            </span>
          )}
        </footer>
      </div>
    </dialog>
  );
}
