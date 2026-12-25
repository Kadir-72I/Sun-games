import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Crown,
  Eye,
  Gamepad2,
  Gauge,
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
  addOrUpdateBookmark,
  loadServerBookmarks,
  measureServerPing,
  removeServerBookmark,
  type MpServerBookmark,
} from '../engine/mpBookmarks';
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
  probeLocalNatType,
  subscribeP2PLiveStatus,
  type P2PLiveStatus,
} from '../engine/p2pMesh';
import {
  addCustomPoolServer,
  getServerPoolSnapshot,
  probeServerPool,
  removeCustomPoolServer,
  setManualServerHost,
  subscribeServerPool,
  type MpServerPoolSnapshot,
} from '../engine/mpServerPool';
import {
  getNetworkMode,
  isSupabaseConfigured,
  setNetworkMode,
  type MpNetworkMode,
} from '../engine/supabaseClient';
import {
  fetchCloudLeaderboard,
  listCloudRooms,
} from '../engine/supabaseDirectory';
import { MpQrCodeSvg } from '../components/MpRoomTools';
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

interface TunnelStatus {
  phase: 'stopped' | 'starting' | 'running' | 'error';
  provider: 'cloudflared' | 'ssh' | 'none';
  publicUrl: string | null;
  startedAt: number | null;
  error: string | null;
  hint: string | null;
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

function parseQuickJoinInput(raw: string, fallbackHost: string): { code: string; host: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { code: '', host: fallbackHost };

  // Support "host#CODE" or "https://...#CODE"
  if (trimmed.includes('#')) {
    const [h, c] = trimmed.split('#');
    return {
      host: normalizeMpHost(h || fallbackHost),
      code: (c ?? '').trim().toUpperCase().slice(0, 6),
    };
  }

  // Support "host CODE"
  const parts = trimmed.split(/\s+/);
  if (parts.length >= 2) {
    const last = parts[parts.length - 1];
    const first = parts.slice(0, -1).join(' ');
    if (/^[a-z0-9]{4,6}$/i.test(last)) {
      return { host: normalizeMpHost(first), code: last.toUpperCase() };
    }
  }

  // Plain host / IP / URL without room code
  if (trimmed.includes('.') || trimmed.includes(':') || /^https?:\/\//i.test(trimmed)) {
    return { host: normalizeMpHost(trimmed), code: '' };
  }

  // Plain room code
  return { code: trimmed.toUpperCase().slice(0, 6), host: normalizeMpHost(fallbackHost) };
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
  const [netMode, setNetModeState] = useState<MpNetworkMode>(() => getNetworkMode());
  const supabaseReady = isSupabaseConfigured();
  const [tab, setTab] = useState<HubTab>(initialTab);

  // Rooms & Quick Join
  const [rooms, setRooms] = useState<ApiRoomListing[]>([]);
  const [localHost, setLocalHost] = useState('');
  const [publicUrl, setPublicUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | MpGameKey>('all');
  const [manualGame, setManualGame] = useState<MpGameKey>(HUB_GAMES[0]?.key ?? 'strike');
  const [quickInput, setQuickInput] = useState('');
  const [manualHost, setManualHost] = useState('');
  const [showRoomPass, setShowRoomPass] = useState(false);
  const [manualPassword, setManualPassword] = useState('');

  // Server Pool, NAT & Bookmarks (Tab 4)
  const [bookmarks, setBookmarks] = useState<MpServerBookmark[]>(() => loadServerBookmarks());
  const [bmHost, setBmHost] = useState('');
  const [bmLabel, setBmLabel] = useState('');
  const [bmPings, setBmPings] = useState<Record<string, { online: boolean; pingMs: number | null; testing?: boolean }>>({});
  const [serverPool, setServerPool] = useState<MpServerPoolSnapshot>(() => getServerPoolSnapshot());
  const [poolInput, setPoolInput] = useState('');
  const [p2pStatus, setP2pStatus] = useState<P2PLiveStatus>(() => getP2PLiveStatus());

  // Tunnel
  const [tunnel, setTunnel] = useState<TunnelStatus>({
    phase: 'stopped',
    provider: 'none',
    publicUrl: null,
    startedAt: null,
    error: null,
    hint: null,
  });
  const [tunnelBusy, setTunnelBusy] = useState(false);
  const [tunnelPref, setTunnelPref] = useState<'auto' | 'ssh' | 'cloudflared'>('auto');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Leaderboard & Profile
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
    void probeLocalNatType();
    return () => {
      unsub();
      unsubP2p();
    };
  }, []);

  const fetchRooms = useCallback(async () => {
    setLoading(true);
    try {
      if (netMode === 'cloud' && supabaseReady) {
        const cloudRooms = await listCloudRooms();
        setRooms(
          cloudRooms.map((r) => ({
            game: r.game,
            code: r.code,
            hostName: r.host_name,
            hostIp: 'Bulut',
            port: 443,
            playerCount: r.player_count,
            maxPlayers: r.max_players,
            inGame: r.in_game,
            label: r.label || 'İnternet Odası',
            isLocal: false,
            hasPassword: r.has_password,
          })),
        );
        return;
      }
      const res = await fetch(buildApiUrl('/api/rooms'), { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as {
          localHost?: string;
          publicUrl?: string | null;
          rooms?: ApiRoomListing[];
        };
        setRooms(Array.isArray(data.rooms) ? data.rooms : []);
        if (data.localHost) setLocalHost(data.localHost);
        setPublicUrl(data.publicUrl ?? null);
      }
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, [netMode, supabaseReady]);

  const fetchTunnel = useCallback(async () => {
    try {
      const res = await fetch(buildApiUrl('/api/tunnel/status'), { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as TunnelStatus;
        setTunnel(data);
        setPublicUrl(data.phase === 'running' ? data.publicUrl : null);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchLeaderboard = useCallback(
    async (g: 'all' | MpGameKey) => {
      try {
        if (netMode === 'cloud' && supabaseReady) {
          const data = await fetchCloudLeaderboard(g, 25);
          setLbRows(data.players);
          setLbMatches(data.recentMatches);
          return;
        }
        const res = await fetch(buildApiUrl(`/api/leaderboard?game=${g}&limit=25`), { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { players?: LeaderboardRow[]; recentMatches?: RecentMatch[] };
          setLbRows(Array.isArray(data.players) ? data.players : []);
          setLbMatches(Array.isArray(data.recentMatches) ? data.recentMatches : []);
        }
      } catch {
        // ignore
      }
    },
    [netMode, supabaseReady],
  );

  useEffect(() => {
    void fetchRooms();
    void fetchTunnel();
    const id = window.setInterval(fetchRooms, 4000);
    return () => window.clearInterval(id);
  }, [fetchRooms, fetchTunnel]);

  useEffect(() => {
    if (tab === 'leaderboard') void fetchLeaderboard(lbGame);
    if (tab === 'tunnel') void fetchTunnel();
  }, [tab, lbGame, fetchLeaderboard, fetchTunnel]);

  const pingBookmark = async (bm: MpServerBookmark) => {
    setBmPings((prev) => ({ ...prev, [bm.id]: { online: false, pingMs: null, testing: true } }));
    const res = await measureServerPing(bm.host);
    setBmPings((prev) => ({ ...prev, [bm.id]: { ...res, testing: false } }));
  };

  const handleAddBookmark = () => {
    if (!bmHost.trim()) return;
    const next = addOrUpdateBookmark(bmHost, bmLabel);
    setBookmarks(next);
    setBmHost('');
    setBmLabel('');
    if (next[0]) void pingBookmark(next[0]);
  };

  const startTunnel = async () => {
    setTunnelBusy(true);
    setTunnel((t) => ({ ...t, phase: 'starting', error: null, hint: null }));
    try {
      const res = await fetch(buildApiUrl(`/api/tunnel/start?provider=${tunnelPref}`), { method: 'POST' });
      const data = (await res.json()) as TunnelStatus;
      setTunnel(data);
      setPublicUrl(data.phase === 'running' ? data.publicUrl : null);
    } catch {
      setTunnel((t) => ({ ...t, phase: 'error', error: 'Sunucu tünel yanıtı alınamadı.' }));
    } finally {
      setTunnelBusy(false);
    }
  };

  const stopTunnel = async () => {
    setTunnelBusy(true);
    try {
      const res = await fetch(buildApiUrl('/api/tunnel/stop'), { method: 'POST' });
      const data = (await res.json()) as TunnelStatus;
      setTunnel(data);
      setPublicUrl(null);
    } finally {
      setTunnelBusy(false);
    }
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

  const parsedQuick = useMemo(
    () => parseQuickJoinInput(quickInput, manualHost),
    [quickInput, manualHost],
  );
  const canQuickJoin = parsedQuick.code.length >= 4 || Boolean(parsedQuick.host);

  const joinManual = (spectator = false) => {
    const { code, host } = parsedQuick;
    if (code.length < 4 && !host) return;
    if (host) setBookmarks(addOrUpdateBookmark(host));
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

  const saveProfileChanges = (patch: { name?: string; avatarId?: MpAvatarId; selectedTitle?: string }) => {
    const next = updateMpProfile(patch);
    setProfile(next);
  };

  const visibleRooms = filter === 'all' ? rooms : rooms.filter((r) => r.game === filter);

  // Active server summary for bottom status bar
  const activePoolEntry = serverPool.statuses.find((s) => s.host === serverPool.activeHost);
  const footerStatus = useMemo(() => {
    if (activePoolEntry?.online) {
      const modeName = serverPool.manualHost ? activePoolEntry.label : 'Otomatik';
      return {
        dot: 'bg-emerald-500',
        text: `Sunucu: ${modeName} (Bağlı • ${activePoolEntry.pingMs} ms)`,
      };
    }
    if (serverPool.probing) {
      return { dot: 'bg-amber-400', text: 'Sunucu: En hızlı düğüm ölçülüyor...' };
    }
    if (netMode === 'cloud' && supabaseReady) {
      return { dot: 'bg-emerald-500', text: 'Sunucu: İnternet (Bağlı)' };
    }
    return { dot: 'bg-emerald-500', text: 'Sunucu: Otomatik (Bağlı)' };
  }, [activePoolEntry, serverPool.manualHost, serverPool.probing, netMode, supabaseReady]);

  const isRenderSelected = serverPool.activeHost?.includes('sunstudio.com.tr') && !serverPool.activeHost?.includes('ev.sunstudio.com.tr') && Boolean(serverPool.manualHost);
  const isEvSelected = serverPool.activeHost?.includes('ev.sunstudio.com.tr') && Boolean(serverPool.manualHost);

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
        {/* TOP HEADER */}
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
                Odalar, parti ve liderlik tablosu
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {supabaseReady && (
              <div
                className="flex items-center rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-0.5 text-xs font-semibold"
                role="group"
                aria-label="Ağ modu"
              >
                <button
                  type="button"
                  onClick={() => {
                    setNetworkMode('lan');
                    setNetModeState('lan');
                  }}
                  className={`rounded-md px-3 py-1 transition cursor-pointer ${
                    netMode === 'lan'
                      ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)] shadow-sm'
                      : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                  }`}
                >
                  LAN
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNetworkMode('cloud');
                    setNetModeState('cloud');
                  }}
                  className={`rounded-md px-3 py-1 transition cursor-pointer ${
                    netMode === 'cloud'
                      ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)] shadow-sm'
                      : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                  }`}
                >
                  İnternet
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="rounded-lg p-1.5 text-[var(--p-text-muted)] transition hover:bg-[var(--p-ghost-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 4 MINIMAL UNDERLINE TABS */}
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
              { id: 'tunnel', label: 'Sunucu & Tünel', activeDot: Boolean(publicUrl) },
            ] as Array<{ id: HubTab; label: string; activeDot?: boolean }>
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
                {t.activeDot && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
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
              {/* Single-Row Quick Join Bar (zero password-manager autofill hijack) */}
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
                  {/* Dynamic 7-Game Dropdown */}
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

                  {/* Single Smart Code / Host Input */}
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

                  {/* Primary + Secondary Glass CTA */}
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

                {/* Optional Room Password / Selected Target Host Row */}
                {(showRoomPass || manualHost) && (
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {showRoomPass && (
                      <div className="relative w-56">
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
                    )}
                    {manualHost && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--p-border)] bg-[var(--p-surface-3)]/70 px-2.5 py-1 font-mono-num text-[11px] text-[var(--p-text-muted)]">
                        <span>Hedef: {manualHost}</span>
                        <button
                          type="button"
                          onClick={() => setManualHost('')}
                          aria-label="Hedef sunucuyu temizle"
                          className="text-[var(--p-text-subtle)] hover:text-[var(--p-text-strong)] cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    )}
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
                      onClick={partyCtx.createParty}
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
                              ?.writeText(buildPartyInviteUrl(partyCtx.party!.code, publicUrl || localHost))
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
              {/* Player Profile Card */}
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

              {/* Server ELO Leaderboard & Recent Matches (all 7 games dynamically) */}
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

          {/* TAB 4: SUNUCU & TÜNEL (Reference Image 2 — 3 Calm Blocks) */}
          {tab === 'tunnel' && (
            <div className="portal-fade-up space-y-4">
              {/* BLOCK 1: Tek Tıkla İnternet Tüneli */}
              <section className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-bold text-[var(--p-text-strong)]">
                      Tek Tıkla İnternet Tüneli
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--p-text-muted)]">
                      Modem port açmadan arkadaşlarını doğrudan sunucuna bağla.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {/* Calm Status Dot Pill */}
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--p-border)] bg-[var(--p-surface-3)]/70 px-2.5 py-1 text-[11px] font-medium text-[var(--p-text-muted)]">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          tunnel.phase === 'running'
                            ? 'bg-emerald-500'
                            : tunnel.phase === 'starting'
                              ? 'bg-amber-400'
                              : tunnel.phase === 'error'
                                ? 'bg-rose-500'
                                : 'bg-slate-500'
                        }`}
                      />
                      {tunnel.phase === 'running'
                        ? `Açık (${tunnel.provider})`
                        : tunnel.phase === 'starting'
                          ? 'Başlatılıyor'
                          : tunnel.phase === 'error'
                            ? 'Hata'
                            : 'Kapalı'}
                    </span>

                    {/* Single Unified Provider Switcher */}
                    <div className="flex items-center rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] p-0.5">
                      {(
                        [
                          { id: 'auto', label: 'Otomatik' },
                          { id: 'ssh', label: 'SSH' },
                          { id: 'cloudflared', label: 'Cloudflare' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={tunnelBusy || tunnel.phase === 'running'}
                          onClick={() => setTunnelPref(opt.id)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 cursor-pointer ${
                            tunnelPref === opt.id
                              ? 'border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-text-strong)]'
                              : 'border border-transparent text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {tunnel.phase === 'running' ? (
                      <button
                        type="button"
                        disabled={tunnelBusy}
                        onClick={() => void stopTunnel()}
                        className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/25 disabled:opacity-50 cursor-pointer"
                      >
                        Durdur
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={tunnelBusy || tunnel.phase === 'starting'}
                        onClick={() => void startTunnel()}
                        className="btn-primary-cta rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {tunnelBusy || tunnel.phase === 'starting'
                          ? 'Başlatılıyor...'
                          : 'İnternete Aç (Başlat)'}
                      </button>
                    )}
                  </div>
                </div>

                {tunnel.error && (
                  <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-400 space-y-1">
                    <div className="font-semibold">{tunnel.error}</div>
                    {tunnel.hint && (
                      <div className="font-mono-num text-[11px] text-[var(--p-text-muted)]">
                        {tunnel.hint}
                      </div>
                    )}
                  </div>
                )}

                {tunnel.phase === 'running' && tunnel.publicUrl && (
                  <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--p-border-strong)] bg-[var(--p-surface)] p-4">
                    <MpQrCodeSvg value={tunnel.publicUrl} size={108} />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="text-xs font-semibold text-[var(--p-text-strong)]">
                        Herkese Açık Sunucu Bağlantın Hazır
                      </div>
                      <div className="truncate rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] px-3 py-2 font-mono-num text-xs text-[var(--p-text-strong)]">
                        {tunnel.publicUrl}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--p-text-subtle)]">
                          Link hemen açılmazsa 5–10 sn bekleyip yenile.
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(tunnel.publicUrl || '').catch(() => {});
                            setCopiedUrl(true);
                            setTimeout(() => setCopiedUrl(false), 1600);
                          }}
                          className="btn-primary-cta inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedUrl ? 'Kopyalandı' : 'Linki Kopyala'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </section>

              {/* BLOCK 2: Sunucu Havuzu & Bağlantı */}
              <section className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 p-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-[var(--p-text-strong)]">
                  Sunucu Havuzu &amp; Bağlantı
                </h3>

                {/* Quick Server Selectors + Ghost Ping/NAT + Calm Status Dots */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setManualServerHost(null);
                        void probeServerPool();
                      }}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                        !serverPool.manualHost
                          ? 'border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-text-strong)]'
                          : 'border-[var(--p-border)] bg-[var(--p-surface-3)]/50 text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                      }`}
                    >
                      Otomatik (En Hızlı)
                    </button>
                    <a
                      href="https://sunstudio.com.tr"
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        isRenderSelected
                          ? 'border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-text-strong)]'
                          : 'border-[var(--p-border)] bg-[var(--p-surface-3)]/50 text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                      }`}
                    >
                      Render 7/24
                    </a>
                    <a
                      href="https://ev.sunstudio.com.tr"
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        isEvSelected
                          ? 'border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-text-strong)]'
                          : 'border-[var(--p-border)] bg-[var(--p-surface-3)]/50 text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                      }`}
                    >
                      Ev PC
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                    <button
                      type="button"
                      disabled={serverPool.probing}
                      onClick={() => void probeServerPool()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--p-border)] bg-transparent px-2.5 py-1 font-medium text-[var(--p-text)] transition hover:bg-[var(--p-ghost-hover)] disabled:opacity-50 cursor-pointer"
                    >
                      <Gauge className={`h-3.5 w-3.5 ${serverPool.probing ? 'animate-spin text-[var(--p-accent-bright)]' : 'text-[var(--p-text-muted)]'}`} />
                      Ping Ölç
                    </button>
                    <button
                      type="button"
                      disabled={p2pStatus.probing}
                      onClick={() => void probeLocalNatType()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--p-border)] bg-transparent px-2.5 py-1 font-medium text-[var(--p-text)] transition hover:bg-[var(--p-ghost-hover)] disabled:opacity-50 cursor-pointer"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5 text-[var(--p-text-muted)]" />
                      NAT Test
                    </button>

                    <span className="inline-flex items-center gap-1.5 text-[var(--p-text-muted)]">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          p2pStatus.active ? 'bg-emerald-500' : 'bg-emerald-500/80'
                        }`}
                      />
                      {p2pStatus.active
                        ? `WebRTC P2P Aktif (${p2pStatus.peerCount} PC)`
                        : 'WebRTC P2P Hazır'}
                    </span>

                    <span className="inline-flex items-center gap-1.5 text-[var(--p-text-muted)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                      NAT: {p2pStatus.probing ? 'Ölçülüyor...' : p2pStatus.natLabel}
                      {p2pStatus.icePath !== 'none'
                        ? ` (${
                            p2pStatus.icePath === 'host'
                              ? 'LAN'
                              : p2pStatus.icePath === 'srflx' || p2pStatus.icePath === 'prflx'
                                ? 'STUN'
                                : 'TURN'
                          })`
                        : ''}
                    </span>
                  </div>
                </div>

                {/* 2-Column Calm Server Cards */}
                {serverPool.hosts.length > 0 && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {serverPool.hosts.map((h) => {
                      const st = serverPool.statuses.find((s) => s.host === h);
                      const isActive = serverPool.activeHost === h;
                      const isEvHttpOnHttps =
                        typeof window !== 'undefined' &&
                        window.location.protocol === 'https:' &&
                        h.startsWith('http://');
                      const cleanAddress = h.replace(/^https?:\/\//i, '').replace(/^wss?:\/\//i, '');

                      return (
                        <div
                          key={h}
                          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition ${
                            isActive
                              ? 'border-[var(--p-border-strong)] bg-[var(--p-surface-3)]/70'
                              : 'border-[var(--p-border)] bg-[var(--p-surface)]/75 hover:border-[var(--p-border-strong)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (isEvHttpOnHttps) {
                                window.location.href = h;
                              } else {
                                setManualServerHost(h);
                              }
                            }}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-xs font-semibold text-[var(--p-text-strong)]">
                                {st?.label ?? cleanAddress}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  st?.online
                                    ? 'bg-emerald-500/12 text-emerald-400'
                                    : isEvHttpOnHttps
                                      ? 'bg-sky-500/12 text-sky-400'
                                      : st
                                        ? 'bg-rose-500/12 text-rose-400'
                                        : 'bg-[var(--p-surface-3)] text-[var(--p-text-muted)]'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    st?.online
                                      ? 'bg-emerald-500'
                                      : isEvHttpOnHttps
                                        ? 'bg-sky-400'
                                        : st
                                          ? 'bg-rose-500'
                                          : 'bg-slate-400'
                                  }`}
                                />
                                {st?.online
                                  ? isActive
                                    ? `Aktif • Seçili (${st.pingMs} ms)`
                                    : `Aktif • ${st.pingMs} ms`
                                  : isEvHttpOnHttps
                                    ? 'HTTP Direkt'
                                    : st
                                      ? 'Çevrimdışı'
                                      : 'Ölçülüyor'}
                              </span>
                            </div>
                            <div className="mt-1 truncate font-mono-num text-[11px] text-[var(--p-text-subtle)]">
                              {cleanAddress}
                              {st?.online ? ` • ${st.players} oyuncu • ${st.rooms} oda` : ''}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => removeCustomPoolServer(h)}
                            title="Sunucuyu kaldır"
                            aria-label="Sunucuyu kaldır"
                            className="rounded-lg p-1.5 text-[var(--p-text-subtle)] transition hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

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
                    placeholder="Yeni sunucu adresi ekle..."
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

              {/* BLOCK 3: Favori Sunucu Defteri */}
              <section className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 p-5 space-y-3.5">
                <h3 className="font-display text-sm font-bold text-[var(--p-text-strong)]">
                  Favori Sunucu Defteri
                </h3>

                <form
                  autoComplete="off"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddBookmark();
                  }}
                  className="flex flex-col gap-2.5 sm:flex-row"
                >
                  <input
                    type="text"
                    name="sun_bm_label"
                    autoComplete="off"
                    value={bmLabel}
                    onChange={(e) => setBmLabel(e.target.value)}
                    placeholder="Sunucu adı (ör. Ev PC)"
                    className="h-9 sm:w-52 rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] px-3 text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] outline-none focus:border-[var(--p-border-strong)]"
                  />
                  <input
                    type="text"
                    name="sun_bm_host"
                    autoComplete="off"
                    value={bmHost}
                    onChange={(e) => setBmHost(e.target.value)}
                    placeholder="Sunucu veya tünel adresi (ör. 192.168.1.25:5173)"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] px-3 text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] outline-none focus:border-[var(--p-border-strong)]"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface-3)]/80 px-4 text-xs font-semibold text-[var(--p-text-strong)] transition hover:bg-[var(--p-surface-hover)] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Ekle
                  </button>
                </form>

                {bookmarks.length > 0 && (
                  <div className="space-y-2">
                    {bookmarks.map((bm) => {
                      const p = bmPings[bm.id];
                      return (
                        <div
                          key={bm.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--p-border)] bg-[var(--p-surface)]/75 px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--p-text-strong)]">{bm.label}</div>
                            <div className="truncate font-mono-num text-[11px] text-[var(--p-text-subtle)]">
                              {bm.host}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {p && !p.testing && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono-num text-[10px] font-semibold ${
                                  p.online
                                    ? 'bg-emerald-500/12 text-emerald-400'
                                    : 'bg-rose-500/12 text-rose-400'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    p.online ? 'bg-emerald-500' : 'bg-rose-500'
                                  }`}
                                />
                                {p.online ? `${p.pingMs} ms` : 'Çevrimdışı'}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => void pingBookmark(bm)}
                              className="rounded-md border border-[var(--p-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--p-text-muted)] transition hover:bg-[var(--p-ghost-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
                            >
                              {p?.testing ? '...' : 'Ping'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setManualHost(bm.host);
                                setTab('rooms');
                              }}
                              className="rounded-md bg-[var(--p-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--p-accent-bright)] hover:brightness-110 cursor-pointer"
                            >
                              Seç
                            </button>
                            <button
                              type="button"
                              onClick={() => setBookmarks(removeServerBookmark(bm.id))}
                              className="rounded-md p-1 text-[var(--p-text-subtle)] transition hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                              aria-label="Sil"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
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
