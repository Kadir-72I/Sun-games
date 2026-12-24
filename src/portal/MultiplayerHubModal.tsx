import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Eye,
  Globe,
  Link2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  Trophy,
  UserX,
  Users,
  Wifi,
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

const GAME_LABELS: Record<MpGameKey, { name: string; color: string }> = {
  strike: { name: 'SUN STRIKE 2', color: '#f97316' },
  monopoly: { name: 'SUN MONOPOLY', color: '#eab308' },
  among: { name: 'AMONG SUN', color: '#22c55e' },
  brawl: { name: 'Sun Brawl', color: '#34d399' },
  imperium: { name: 'Imperium', color: '#10b981' },
  solaris: { name: 'Solaris Eclipse', color: '#2dd4bf' },
  buckshot: { name: 'Buckshot Roulette', color: '#4ade80' },
};

const TIER_COLORS: Record<string, string> = {
  Bronz: '#cd7f32',
  Gümüş: '#cbd5e1',
  Altın: '#facc15',
  Platin: '#38bdf8',
  Elmas: '#a78bfa',
  DoomLord: '#10b981',
};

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
  const [rooms, setRooms] = useState<ApiRoomListing[]>([]);
  const [localHost, setLocalHost] = useState('');
  const [publicUrl, setPublicUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | MpGameKey>('all');
  const [manualGame, setManualGame] = useState<MpGameKey>('among');
  const [manualCode, setManualCode] = useState('');
  const [manualHost, setManualHost] = useState('');
  const [manualPassword, setManualPassword] = useState('');

  // Bookmarks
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
            hostIp: 'Supabase Cloud',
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

  const fetchLeaderboard = useCallback(async (g: 'all' | MpGameKey) => {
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
  }, [netMode, supabaseReady]);

  useEffect(() => {
    fetchRooms();
    fetchTunnel();
    const id = window.setInterval(fetchRooms, 4000);
    return () => window.clearInterval(id);
  }, [fetchRooms, fetchTunnel]);

  useEffect(() => {
    if (tab === 'leaderboard') fetchLeaderboard(lbGame);
    if (tab === 'tunnel') fetchTunnel();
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
    if (next[0]) pingBookmark(next[0]);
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

  const joinManual = (spectator = false) => {
    const code = manualCode.trim().toUpperCase();
    if (code.length < 4) return;
    const normHost = normalizeMpHost(manualHost);
    if (normHost) setBookmarks(addOrUpdateBookmark(normHost));
    const gameId = MP_KEY_TO_GAME_ID[manualGame];
    storePendingInvite({
      gameId,
      code,
      host: normHost || undefined,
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

  return (
    <dialog
      ref={dialogRef}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="fixed inset-0 m-auto w-full max-w-4xl rounded-xl border border-[var(--p-border-strong)] bg-[var(--p-surface)] p-0 text-[var(--p-text)] shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--p-border)] bg-[var(--p-footer)] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <Globe className="h-5 w-5 text-[var(--p-accent-bright)]" />
          <div>
            <h2 className="font-display text-base font-bold text-[var(--p-text-strong)]">
              Çok Oyunculu Merkezi v3.0
            </h2>
            <p className="text-[11px] text-[var(--p-text-muted)]">
              LAN keşfi, tek tıkla internet tüneli, cross-game parti ve ELO liderlik tablosu
              {localHost ? ` • Bu PC: ${localHost}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {supabaseReady && (
            <div className="flex rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] p-0.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => {
                  setNetworkMode('lan');
                  setNetModeState('lan');
                }}
                className={`rounded px-2 py-1 transition cursor-pointer ${
                  netMode === 'lan'
                    ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)]'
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
                className={`rounded px-2 py-1 transition cursor-pointer ${
                  netMode === 'cloud'
                    ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)]'
                    : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                }`}
              >
                İnternet (Supabase)
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-md p-1.5 text-[var(--p-text-muted)] transition hover:bg-[var(--p-surface-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 4 Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-[var(--p-border)] bg-[var(--p-surface)] px-5 pt-2.5">
        {(
          [
            { id: 'rooms', label: `Odalar & Sunucular (${rooms.length})`, icon: Wifi },
            { id: 'tunnel', label: publicUrl ? 'İnternete Aç (Aktif)' : 'İnternete Aç (Tünel)', icon: Globe },
            { id: 'party', label: partyCtx.party ? `Parti (${partyCtx.party.members.length})` : 'Parti', icon: Users },
            { id: 'leaderboard', label: 'Liderlik & Profil', icon: Trophy },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-t-md border-b-2 px-3 py-2 text-xs font-bold transition cursor-pointer ${
                active
                  ? 'border-[var(--p-accent)] bg-[var(--p-accent-soft)] text-[var(--p-text-strong)]'
                  : 'border-transparent text-[var(--p-text-muted)] hover:bg-[var(--p-surface-hover)] hover:text-[var(--p-text-strong)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="max-h-[72vh] space-y-4 overflow-y-auto p-5">
        {tab === 'rooms' && (
          <>
            {/* Game Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'monopoly', 'among', 'brawl', 'imperium', 'solaris', 'buckshot'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setFilter(g)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                      filter === g
                        ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)]'
                        : 'bg-[var(--p-surface-3)] text-[var(--p-text-muted)] hover:bg-[var(--p-surface-hover)] hover:text-[var(--p-text-strong)]'
                    }`}
                  >
                    {g === 'all' ? `Tümü (${rooms.length})` : GAME_LABELS[g].name}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={fetchRooms}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] px-2.5 py-1 text-xs font-medium text-[var(--p-text)] hover:border-[var(--p-accent-border)] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-[var(--p-accent-bright)]' : ''}`} />
                Yenile
              </button>
            </div>

            {/* Open Rooms */}
            {visibleRooms.length === 0 ? (
              <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-5 text-center text-xs text-[var(--p-text-muted)]">
                Yerel ağda açık oda bulunamadı. Aşağıdan oda kodu / uzak sunucu ile katılabilir veya
                herhangi bir oyunu açıp yeni oda kurabilirsin!
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {visibleRooms.map((r) => {
                  const gMeta = GAME_LABELS[r.game];
                  return (
                    <div
                      key={`${r.game}:${r.hostIp}:${r.port}:${r.code}`}
                      className="flex flex-col justify-between gap-2.5 rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-3.5"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[#03120a]"
                            style={{ backgroundColor: gMeta.color }}
                          >
                            {gMeta.name}
                          </span>
                          <span className="font-mono text-sm font-black tracking-wider text-[var(--p-accent-bright)]">
                            {r.code}
                          </span>
                          {r.hasPassword && <Lock className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-[var(--p-text-strong)]">
                          {r.hostName} • <span className="text-[var(--p-text-muted)]">{r.label}</span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--p-text-muted)]">
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" /> {r.playerCount}/{r.maxPlayers}
                          </span>
                          <span>• {r.isLocal ? 'Bu PC' : r.hostIp}</span>
                          {r.inGame && (
                            <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-400">
                              Maçta
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                {([
                  { id: 'auto', label: 'Otomatik (Önerilen)' },
                  { id: 'ssh', label: 'SSH (lhr.life)' },
                  { id: 'cloudflared', label: 'Cloudflare' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={tunnelBusy || tunnel.phase === 'running'}
                    onClick={() => setTunnelPref(opt.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                      tunnelPref === opt.id
                        ? 'bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] text-[var(--p-text-strong)]'
                        : 'bg-[var(--p-surface-3)] border border-[var(--p-border)] text-[var(--p-text-muted)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => joinRoom(r, false)}
                          className="flex flex-1 items-center justify-center gap-1 rounded-md bg-[var(--p-accent)] px-3 py-1.5 text-xs font-extrabold text-[var(--p-accent-text)] hover:brightness-110 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          {r.inGame ? 'Geri Dön / Katıl' : 'Katıl'}
                        </button>
                        <button
                          type="button"
                          onClick={() => joinRoom(r, true)}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] px-2.5 py-1.5 text-xs font-semibold text-[var(--p-text)] hover:border-[var(--p-accent-border)] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" /> İzle
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Multi-Server Auto-Ping Pool */}
            <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[var(--p-accent-bright)]">
                    Çoklu Sunucu Havuzu (Otomatik En Düşük Ping)
                  </div>
                  <div className="text-[11px] text-[var(--p-text-muted)]">
                    İstediğin sunucuya tek tıkla geç — Render 7/24 açıktır, Ev PC direkt bağlantıdır.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href="https://sunstudio.com.tr"
                    className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    ☁ Render (7/24)
                  </a>
                  <a
                    href="https://ev.sunstudio.com.tr"
                    className="rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25"
                  >
                    🖥 Ev PC (HTTPS Direkt)
                  </a>
                  {serverPool.manualHost && (
                    <button
                      type="button"
                      onClick={() => {
                        setManualServerHost(null);
                        void probeServerPool();
                      }}
                      className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                    >
                      Otomatik (En Hızlı)
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={serverPool.probing}
                    onClick={() => void probeServerPool()}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] px-2.5 py-1 text-[11px] font-semibold text-[var(--p-text)] hover:border-[var(--p-accent-border)] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 ${serverPool.probing ? 'animate-spin' : ''}`} />
                    Ping Ölç
                  </button>
                </div>
              </div>

              {/* Live WebRTC P2P & NAT Status Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--p-border)] bg-[var(--p-surface-3)] px-3 py-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 font-extrabold tracking-wide ${
                      p2pStatus.active
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-sky-500/15 text-sky-300 border border-sky-500/35'
                    }`}
                  >
                    {p2pStatus.active
                      ? `⚡ WebRTC P2P AKTİF (${p2pStatus.peerCount} PC)`
                      : 'WebRTC P2P: Hazır (Maçta Oto Bağlanır)'}
                  </span>
                  <span className="rounded border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 font-bold text-amber-300">
                    NAT: {p2pStatus.probing ? 'Ölçülüyor...' : p2pStatus.natLabel}
                  </span>
                  {p2pStatus.icePath !== 'none' && (
                    <span className="rounded border border-purple-500/35 bg-purple-500/15 px-2 py-0.5 font-mono font-bold text-purple-200">
                      ICE:{' '}
                      {p2pStatus.icePath === 'host'
                        ? 'LAN (Direkt)'
                        : p2pStatus.icePath === 'srflx' || p2pStatus.icePath === 'prflx'
                          ? 'NAT (STUN P2P)'
                          : 'TURN Relay'}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={p2pStatus.probing}
                  onClick={() => void probeLocalNatType()}
                  className="rounded border border-[var(--p-border-strong)] bg-[var(--p-surface-2)] px-2 py-0.5 text-[10px] font-semibold text-[var(--p-text)] hover:border-[var(--p-accent-border)] disabled:opacity-50 cursor-pointer"
                >
                  NAT Test
                </button>
              </div>

              {serverPool.hosts.length > 0 && (
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {serverPool.hosts.map((h) => {
                    const st = serverPool.statuses.find((s) => s.host === h);
                    const isActive = serverPool.activeHost === h;
                    const isEvHttpOnHttps =
                      typeof window !== 'undefined' &&
                      window.location.protocol === 'https:' &&
                      h.startsWith('http://');
                    return (
                      <div
                        key={h}
                        className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
                          isActive
                            ? 'border-emerald-400/60 bg-emerald-500/12 text-[var(--p-text-strong)]'
                            : 'border-[var(--p-border)] bg-[var(--p-surface-3)] text-[var(--p-text)]'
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
                          <div className="flex items-center gap-1.5 truncate font-mono text-[11px] font-bold">
                            <span
                              className={`inline-block h-2 w-2 rounded-full ${
                                st?.online
                                  ? 'bg-emerald-400'
                                  : isEvHttpOnHttps
                                    ? 'bg-sky-400'
                                    : st
                                      ? 'bg-rose-400'
                                      : 'bg-slate-400'
                              }`}
                            />
                            <span className="truncate">{st?.label ?? h.replace(/^wss?:\/\//, '')}</span>
                          </div>
                          <div className="mt-0.5 text-[10px] text-[var(--p-text-muted)]">
                            {st?.online
                              ? `${st.pingMs} ms • ${st.players} oyuncu • ${st.rooms} oda`
                              : isEvHttpOnHttps
                                ? 'HTTP Direkt — ping için tıkla / geç'
                                : st
                                  ? 'Çevrimdışı / Uykuda'
                                  : 'Ölçülüyor...'}
                            {isActive ? (serverPool.manualHost ? ' • SEÇİLİ' : ' • OTO EN HIZLI') : ''}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeCustomPoolServer(h)}
                          title="Özel sunucuyu kaldır"
                          className="rounded p-1 text-[var(--p-text-muted)] hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  value={poolInput}
                  onChange={(e) => setPoolInput(e.target.value)}
                  placeholder="Yeni sunucu ekle: https://sun-games-2.koyeb.app"
                  className="flex-1 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 text-xs text-[var(--p-text)] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!poolInput.trim()) return;
                    addCustomPoolServer(poolInput.trim());
                    setPoolInput('');
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--p-accent)] px-3 py-1.5 text-xs font-extrabold text-[var(--p-accent-text)] hover:brightness-110 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Ekle
                </button>
              </div>
            </div>

            {/* Quick Manual Join */}
            <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4 space-y-2.5">
              <div className="text-xs font-bold text-[var(--p-accent-bright)]">
                Kod veya Uzak Sunucu / Tünel URL ile Hızlı Katıl
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <select
                  value={manualGame}
                  onChange={(e) => setManualGame(e.target.value as MpGameKey)}
                  className="rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 text-xs text-[var(--p-text)] outline-none"
                >
                  <option value="strike">SUN STRIKE 2</option>
                  <option value="monopoly">SUN MONOPOLY</option>
                  <option value="among">AMONG SUN</option>
                  <option value="brawl">Sun Brawl</option>
                  <option value="imperium">Imperium</option>
                  <option value="solaris">Solaris Eclipse</option>
                  <option value="buckshot">Buckshot Roulette</option>
                </select>
                <input
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder="Oda Kodu"
                  className="rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 font-mono text-xs text-[var(--p-text)] outline-none"
                />
                <input
                  value={manualHost}
                  onChange={(e) => setManualHost(e.target.value)}
                  placeholder="IP veya https://... (ops.)"
                  className="rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 text-xs text-[var(--p-text)] outline-none"
                />
                <input
                  type="password"
                  value={manualPassword}
                  onChange={(e) => setManualPassword(e.target.value)}
                  placeholder="Şifre (ops.)"
                  className="rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 text-xs text-[var(--p-text)] outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  { id: 'auto', label: 'Otomatik (Önerilen)' },
                  { id: 'ssh', label: 'SSH (lhr.life)' },
                  { id: 'cloudflared', label: 'Cloudflare' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={tunnelBusy || tunnel.phase === 'running'}
                    onClick={() => setTunnelPref(opt.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                      tunnelPref === opt.id
                        ? 'bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] text-[var(--p-text-strong)]'
                        : 'bg-[var(--p-surface-3)] border border-[var(--p-border)] text-[var(--p-text-muted)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => joinManual(false)}
                  disabled={manualCode.trim().length < 4}
                  className="rounded-md bg-[var(--p-accent)] px-4 py-1.5 text-xs font-extrabold text-[var(--p-accent-text)] disabled:opacity-40 cursor-pointer"
                >
                  Odaya Katıl
                </button>
                <button
                  type="button"
                  onClick={() => joinManual(true)}
                  disabled={manualCode.trim().length < 4}
                  className="rounded-md border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] px-3 py-1.5 text-xs font-semibold text-[var(--p-text)] disabled:opacity-40 cursor-pointer"
                >
                  Seyirci Olarak İzle
                </button>
              </div>
            </div>

            {/* Favorite Server Bookmarks */}
            <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4 space-y-2.5">
              <div className="text-xs font-bold text-[var(--p-text-strong)]">
                Favori Sunucu Defteri & Canlı Ping
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  value={bmLabel}
                  onChange={(e) => setBmLabel(e.target.value)}
                  placeholder="Sunucu adı (ör. Ev PC)"
                  className="w-40 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 text-xs text-[var(--p-text)] outline-none"
                />
                <input
                  value={bmHost}
                  onChange={(e) => setBmHost(e.target.value)}
                  placeholder="192.168.1.25:5173 veya tünel URL"
                  className="min-w-0 flex-1 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 text-xs text-[var(--p-text)] outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddBookmark}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--p-accent)] px-3 py-1.5 text-xs font-bold text-[var(--p-accent-text)] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Ekle
                </button>
              </div>
              {bookmarks.length > 0 && (
                <div className="space-y-1.5">
                  {bookmarks.map((bm) => {
                    const p = bmPings[bm.id];
                    return (
                      <div
                        key={bm.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--p-border)] bg-[var(--p-surface-3)] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[var(--p-text-strong)]">{bm.label}</div>
                          <div className="truncate font-mono text-[10px] text-[var(--p-text-muted)]">{bm.host}</div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {p && !p.testing && (
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                p.online ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                              }`}
                            >
                              {p.online ? `${p.pingMs} ms` : 'Çevrimdışı'}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => pingBookmark(bm)}
                            className="rounded border border-[var(--p-border-strong)] px-2 py-1 text-[10px] font-bold hover:border-[var(--p-accent-border)] cursor-pointer"
                          >
                            {p?.testing ? '...' : 'Ping'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setManualHost(bm.host)}
                            className="rounded bg-[var(--p-accent-soft)] px-2 py-1 text-[10px] font-bold text-[var(--p-accent-bright)] cursor-pointer"
                          >
                            Seç
                          </button>
                          <button
                            type="button"
                            onClick={() => setBookmarks(removeServerBookmark(bm.id))}
                            className="rounded p-1 text-rose-400 hover:bg-rose-500/15 cursor-pointer"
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
            </div>
          </>
        )}

        {tab === 'tunnel' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-[var(--p-text-strong)]">
                    Tek Tıkla İnternet Tüneli
                  </h3>
                  <p className="text-xs text-[var(--p-text-muted)]">
                    Modem port açmadan farklı şehirdeki arkadaşlarını doğrudan Sun Games sunucuna bağla.
                    Önce <strong>Cloudflare Quick Tunnel</strong>, yoksa <strong>SSH localhost.run</strong> dener.
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                    tunnel.phase === 'running'
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : tunnel.phase === 'starting'
                        ? 'bg-amber-500/20 text-amber-400'
                        : tunnel.phase === 'error'
                          ? 'bg-rose-500/20 text-rose-400'
                          : 'bg-[var(--p-surface-3)] text-[var(--p-text-muted)]'
                  }`}
                >
                  {tunnel.phase === 'running'
                    ? `Aktif (${tunnel.provider})`
                    : tunnel.phase === 'starting'
                      ? 'Başlatılıyor...'
                      : tunnel.phase === 'error'
                        ? 'Hata'
                        : 'Kapalı'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  { id: 'auto', label: 'Otomatik (Önerilen)' },
                  { id: 'ssh', label: 'SSH (lhr.life)' },
                  { id: 'cloudflared', label: 'Cloudflare' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={tunnelBusy || tunnel.phase === 'running'}
                    onClick={() => setTunnelPref(opt.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                      tunnelPref === opt.id
                        ? 'bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] text-[var(--p-text-strong)]'
                        : 'bg-[var(--p-surface-3)] border border-[var(--p-border)] text-[var(--p-text-muted)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                {tunnel.phase === 'running' ? (
                  <button
                    type="button"
                    disabled={tunnelBusy}
                    onClick={stopTunnel}
                    className="rounded-md bg-rose-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-400 disabled:opacity-50 cursor-pointer"
                  >
                    Tüneli Durdur
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={tunnelBusy || tunnel.phase === 'starting'}
                    onClick={startTunnel}
                    className="rounded-md bg-[var(--p-accent)] px-5 py-2 text-xs font-extrabold text-[var(--p-accent-text)] hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    {tunnelBusy || tunnel.phase === 'starting' ? 'Tünel Açılıyor...' : 'İnternete Aç (Başlat)'}
                  </button>
                )}
              </div>

              {tunnel.error && (
                <div className="rounded-md border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-300 space-y-1">
                  <div className="font-bold">{tunnel.error}</div>
                  {tunnel.hint && (
                    <div className="font-mono text-[11px] text-amber-300">{tunnel.hint}</div>
                  )}
                </div>
              )}

              {tunnel.phase === 'running' && tunnel.publicUrl && (
                <div className="flex flex-wrap items-center gap-4 rounded-lg border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] p-4">
                  <MpQrCodeSvg value={tunnel.publicUrl} size={116} />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="text-xs font-bold text-[var(--p-text-strong)]">
                      Herkese Açık Sunucu Bağlantın Hazır!
                    </div>
                    <div className="truncate rounded bg-black/30 px-3 py-2 font-mono text-xs text-[var(--p-accent-bright)]">
                      {tunnel.publicUrl}
                    </div>
                    <p className="text-[10px] text-[var(--p-text-muted)]">
                      Link hemen açılmazsa 5–10 sn bekleyip yenile (Cloudflare DNS yayılımı).
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(tunnel.publicUrl || '').catch(() => {});
                        setCopiedUrl(true);
                        setTimeout(() => setCopiedUrl(false), 1600);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--p-accent)] px-3 py-1.5 text-xs font-bold text-[var(--p-accent-text)] cursor-pointer"
                    >
                      {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedUrl ? 'Kopyalandı!' : 'Linki Kopyala'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'party' && (
          <div className="space-y-4">
            {!partyCtx.party ? (
              <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-6 text-center space-y-3">
                <Users className="mx-auto h-8 w-8 text-[var(--p-accent-bright)]" />
                <div className="font-display text-base font-bold text-[var(--p-text-strong)]">
                  Cross-Game Parti Kur veya Katıl
                </div>
                <p className="mx-auto max-w-md text-xs text-[var(--p-text-muted)]">
                  Parti kurduğunda arkadaşların tüm 5 oyun boyunca seninle kalır. Lider herhangi bir oyunu
                  seçtiğinde herkes otomatik olarak aynı odaya taşınır.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={partyCtx.createParty}
                    disabled={!partyCtx.connected}
                    className="rounded-md bg-[var(--p-accent)] px-5 py-2 text-xs font-extrabold text-[var(--p-accent-text)] hover:brightness-110 disabled:opacity-40 cursor-pointer"
                  >
                    Yeni Parti Kur
                  </button>
                  <input
                    value={partyJoinCode}
                    onChange={(e) => setPartyJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                    placeholder="Parti Kodu"
                    className="w-28 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-3 py-2 font-mono text-xs text-[var(--p-text)] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => partyCtx.joinParty(partyJoinCode)}
                    disabled={partyJoinCode.trim().length < 4 || !partyCtx.connected}
                    className="rounded-md border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] px-4 py-2 text-xs font-bold text-[var(--p-text-strong)] disabled:opacity-40 cursor-pointer"
                  >
                    Katıl
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-black text-[var(--p-accent-bright)]">
                      PARTİ: {partyCtx.party.code}
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard
                            ?.writeText(buildPartyInviteUrl(partyCtx.party!.code, publicUrl || localHost))
                            .catch(() => {});
                          setCopiedParty(true);
                          setTimeout(() => setCopiedParty(false), 1500);
                        }}
                        className="inline-flex items-center gap-1 rounded bg-[var(--p-surface-3)] px-2 py-1 text-[10px] font-bold hover:border-[var(--p-accent-border)] cursor-pointer"
                      >
                        {copiedParty ? <Check className="h-3 w-3 text-emerald-400" /> : <Link2 className="h-3 w-3" />}
                        {copiedParty ? 'Kopyalandı' : 'Davet'}
                      </button>
                      <button
                        type="button"
                        onClick={partyCtx.leaveParty}
                        className="rounded bg-rose-500/20 px-2 py-1 text-[10px] font-bold text-rose-400 cursor-pointer"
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
                          className="flex items-center justify-between rounded bg-[var(--p-surface-3)] px-3 py-1.5 text-xs"
                        >
                          <span className="flex items-center gap-2 font-semibold text-[var(--p-text-strong)]">
                            <span>{av}</span>
                            {m.name}
                            {m.id === partyCtx.party!.leaderId && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className={`text-[10px] font-bold ${m.ready ? 'text-emerald-400' : 'text-[var(--p-text-muted)]'}`}>
                              {m.ready ? 'Hazır' : 'Bekliyor'}
                            </span>
                            {partyCtx.isLeader && m.id !== partyCtx.memberId && (
                              <button
                                type="button"
                                onClick={() => partyCtx.kickMember(m.id)}
                                className="text-rose-400 cursor-pointer"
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
                    <div className="space-y-1.5 border-t border-[var(--p-border)] pt-2">
                      <div className="text-[10px] font-bold uppercase text-[var(--p-text-muted)]">
                        Tüm Partiyle Oyun Başlat
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(Object.keys(MP_KEY_TO_GAME_ID) as MpGameKey[]).map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => {
                              onClose();
                              partyCtx.launchGameForParty(MP_KEY_TO_GAME_ID[k]);
                            }}
                            className="inline-flex items-center gap-1 rounded bg-[var(--p-accent)] px-2.5 py-1 text-[11px] font-bold text-[var(--p-accent-text)] cursor-pointer"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            {GAME_LABELS[k].name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-col rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4">
                  <div className="mb-2 text-xs font-bold text-[var(--p-text-strong)]">Parti Sohbeti</div>
                  <div className="flex-1 max-h-56 space-y-1 overflow-y-auto text-xs mb-2">
                    {partyCtx.chat.length === 0 ? (
                      <div className="text-[var(--p-text-subtle)]">Henüz mesaj yok...</div>
                    ) : (
                      partyCtx.chat.map((c) => (
                        <div key={c.id} className="break-words">
                          <strong className="text-[var(--p-accent-bright)]">{c.fromName}:</strong> {c.text}
                        </div>
                      ))
                    )}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!partyChatText.trim()) return;
                      partyCtx.sendChat(partyChatText);
                      setPartyChatText('');
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      value={partyChatText}
                      onChange={(e) => setPartyChatText(e.target.value)}
                      placeholder="Mesaj yaz..."
                      className="min-w-0 flex-1 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 text-xs text-[var(--p-text)] outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-md bg-[var(--p-accent)] px-3 py-1.5 text-[var(--p-accent-text)] cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'leaderboard' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Player Profile Card */}
            <div className="lg:col-span-4 rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--p-accent-bright)]">
                <Shield className="h-4 w-4" /> Oyuncu Profilin
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value.slice(0, 22))}
                  className="min-w-0 flex-1 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 text-xs text-[var(--p-text)] outline-none"
                />
                <button
                  type="button"
                  onClick={() => saveProfileChanges({ name: editName })}
                  className="rounded-md bg-[var(--p-accent)] px-3 py-1.5 text-xs font-bold text-[var(--p-accent-text)] cursor-pointer"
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
                    className={`rounded-md border p-2 text-base transition cursor-pointer ${
                      profile.avatarId === av.id
                        ? 'border-[var(--p-accent)] bg-[var(--p-accent-soft)]'
                        : 'border-[var(--p-border)] bg-[var(--p-surface-3)] hover:border-[var(--p-accent-border)]'
                    }`}
                  >
                    {av.emoji}
                  </button>
                ))}
              </div>
              <div>
                <div className="mb-1 text-[10px] font-bold uppercase text-[var(--p-text-muted)]">Unvan</div>
                <select
                  value={profile.selectedTitle}
                  onChange={(e) => saveProfileChanges({ selectedTitle: e.target.value })}
                  className="w-full rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 text-xs text-[var(--p-text)]"
                >
                  {profile.unlockedTitles.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                <div className="rounded bg-[var(--p-surface-3)] p-2">
                  <div className="font-mono font-bold text-emerald-400">{profile.localStats.wins}</div>
                  <div className="text-[10px] text-[var(--p-text-muted)]">Zafer</div>
                </div>
                <div className="rounded bg-[var(--p-surface-3)] p-2">
                  <div className="font-mono font-bold text-rose-400">{profile.localStats.losses}</div>
                  <div className="text-[10px] text-[var(--p-text-muted)]">Yenilgi</div>
                </div>
                <div className="rounded bg-[var(--p-surface-3)] p-2">
                  <div className="font-mono font-bold text-[var(--p-text-strong)]">{profile.localStats.matches}</div>
                  <div className="text-[10px] text-[var(--p-text-muted)]">Maç</div>
                </div>
              </div>
            </div>

            {/* Server ELO Leaderboard & Recent Matches */}
            <div className="lg:col-span-8 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'monopoly', 'among', 'brawl', 'imperium', 'solaris', 'buckshot'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setLbGame(g)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                      lbGame === g
                        ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)]'
                        : 'bg-[var(--p-surface-3)] text-[var(--p-text-muted)]'
                    }`}
                  >
                    {g === 'all' ? 'Genel' : GAME_LABELS[g].name}
                  </button>
                ))}
              </div>

              <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] overflow-hidden">
                {lbRows.length === 0 ? (
                  <div className="p-5 text-center text-xs text-[var(--p-text-muted)]">
                    Henüz kaydedilmiş çok oyunculu maç yok. Arkadaşlarınla ilk maçı oynayınca ELO sıralaması burada görünecek!
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--p-border)]">
                    {lbRows.map((row, idx) => {
                      const av = MP_AVATAR_OPTIONS.find((a) => a.id === row.avatarId)?.emoji ?? '🎭';
                      return (
                        <div key={row.id} className="flex items-center justify-between px-3.5 py-2 text-xs">
                          <div className="flex items-center gap-2.5">
                            <span className="w-5 font-mono font-bold text-[var(--p-text-muted)]">#{idx + 1}</span>
                            <span>{av}</span>
                            <div>
                              <div className="font-bold text-[var(--p-text-strong)]">{row.name}</div>
                              <div className="text-[10px] text-[var(--p-text-muted)]">
                                {row.title} • {row.wins}G / {row.losses}M (%{row.winRate})
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[#050807]"
                              style={{ backgroundColor: TIER_COLORS[row.tier] ?? '#cbd5e1' }}
                            >
                              {row.tier}
                            </span>
                            <span className="font-mono text-sm font-black text-[var(--p-accent-bright)]">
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
                <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-3 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase text-[var(--p-text-muted)]">Son Maçlar</div>
                  {lbMatches.slice(0, 6).map((m) => (
                    <div key={m.matchId} className="flex items-center justify-between text-[11px] rounded bg-[var(--p-surface-3)] px-2.5 py-1.5">
                      <span className="font-semibold text-[var(--p-text-strong)]">
                        {GAME_LABELS[m.game]?.name ?? m.game} • {m.participants.map((p) => p.name).join(', ')}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--p-text-muted)]">
                        {new Date(m.playedAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
