import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  Gamepad2,
  Globe,
  HardDrive,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Monitor,
  Power,
  Radio,
  RefreshCw,
  Search,
  Server,
  Shield,
  Sparkles,
  Terminal,
  Trash2,
  Trophy,
  Unplug,
  Users,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import { buildApiUrl } from '../engine/mpUtils';

type AdminTab = 'overview' | 'rooms' | 'clients' | 'broadcast' | 'leaderboard' | 'system';
type AnnouncementLevel = 'info' | 'event' | 'warning';

interface AdminStatusPayload {
  ok: boolean;
  serverTime: number;
  uptimeSec: number;
  memoryMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  cpuCores: number;
  platform: string;
  hostname: string;
  nodeVersion: string;
  port: number;
  packed: boolean;
  mode: 'standalone' | 'vite-dev';
  lanIps: string[];
  localHost: string;
  tunnel: {
    phase: string;
    publicUrl: string | null;
    provider: string;
    error: string | null;
  };
  activeConnections: number;
  uniqueIps: number;
  visitorCount: number;
  totalRoomPlayers: number;
  clients: Array<{
    id: number;
    ip: string;
    device: string;
    game: string;
    path: string;
    durationSec: number;
  }>;
  rooms: Array<{
    code: string;
    game: string;
    hostName: string;
    hostIp: string;
    port: number;
    playerCount: number;
    maxPlayers: number;
    inGame: boolean;
    label: string;
    isLocal: boolean;
    hasPassword: boolean;
    spectatorCount: number;
  }>;
  perGameStats: Record<string, { connections: number; rooms: number; players: number }>;
  announcement: {
    text: string;
    level?: AnnouncementLevel;
    createdAt: number;
    expiresAt: number;
  } | null;
  announcementHistory: Array<{
    text: string;
    level: AnnouncementLevel;
    createdAt: number;
  }>;
  maintenance: {
    enabled: boolean;
    message: string;
    updatedAt: number;
  };
  leaderboard: {
    players: Array<{
      id: string;
      name: string;
      title: string;
      elo: number;
      tier: string;
      wins: number;
      losses: number;
      draws: number;
      matches: number;
      winRate: number;
    }>;
    recentMatches: Array<{
      matchId: string;
      game: string;
      mode: string;
      playedAt: string;
      participants: Array<{ id: string; name: string; won: boolean; draw: boolean; eloDelta: number }>;
    }>;
  };
  logs: Array<{
    id: number;
    ts: number;
    level: 'info' | 'warn' | 'action';
    category: 'WS' | 'WEB' | 'ADMIN' | 'SYSTEM';
    message: string;
  }>;
}

interface AdminPageProps {
  onExitToPortal: () => void;
}

const ADMIN_PW_KEY = 'sun-games:v1:admin-pw';

const GAME_NAMES: Record<string, string> = {
  strike: 'SUN STRIKE 2',
  among: 'AMONG SUN',
  monopoly: 'SUN MONOPOLY',
  buckshot: 'BUCKSHOT',
  imperium: 'IMPERIUM',
  brawl: 'SUN BRAWL',
  solaris: 'SOLARIS',
};

const ANNOUNCE_PRESETS: Array<{ label: string; level: AnnouncementLevel; text: string; mins: number }> = [
  {
    label: 'Turnuva Başlıyor',
    level: 'event',
    text: 'SUN STRIKE 2 5v5 akşam turnuvası 15 dakika içinde başlıyor! Lobide yerini al.',
    mins: 30,
  },
  {
    label: 'Planlı Bakım',
    level: 'warning',
    text: 'Sunucu 10 dakika içinde kısa bir güncelleme için yeniden başlatılacak.',
    mins: 15,
  },
  {
    label: 'Yeni Güncelleme',
    level: 'info',
    text: 'Yeni yama yayında! Sayfayı yenileyerek güncel harita ve iyileştirmeleri deneyebilirsin.',
    mins: 120,
  },
];

function formatDuration(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (d > 0) return `${d}g ${h}sa ${m}dk`;
  if (h > 0) return `${h}sa ${m}dk`;
  if (m > 0) return `${m}dk ${s}sn`;
  return `${s}sn`;
}

function formatClock(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatRemaining(expiresAt: number): string {
  const sec = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  if (sec <= 0) return 'Süresi doldu';
  return `${formatDuration(sec)} kaldı`;
}

export const AdminPage: React.FC<AdminPageProps> = ({ onExitToPortal }) => {
  const [password, setPassword] = useState(() => {
    try {
      return sessionStorage.getItem(ADMIN_PW_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [pwInput, setPwInput] = useState('');
  const [showPw, setShowPw] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pollIntervalMs, setPollIntervalMs] = useState<number>(3000);

  const [data, setData] = useState<AdminStatusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const pushToast = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Broadcast & Maintenance form states
  const [announceText, setAnnounceText] = useState('');
  const [announceLevel, setAnnounceLevel] = useState<AnnouncementLevel>('info');
  const [announceMins, setAnnounceMins] = useState(30);
  const [maintDraft, setMaintDraft] = useState('');
  const [maintDraftSynced, setMaintDraftSynced] = useState(false);

  // Filters
  const [roomQuery, setRoomQuery] = useState('');
  const [roomGameFilter, setRoomGameFilter] = useState<string>('all');
  const [roomStateFilter, setRoomStateFilter] = useState<'all' | 'live' | 'lobby' | 'locked'>('all');
  const [clientQuery, setClientQuery] = useState('');
  const [confirmDisconnectId, setConfirmDisconnectId] = useState<number | null>(null);
  const [logCategory, setLogCategory] = useState<'ALL' | 'WS' | 'WEB' | 'ADMIN' | 'SYSTEM'>('ALL');
  const [logQuery, setLogQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fetchStatus = useCallback(async (pw: string) => {
    if (!pw) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl('/api/admin/status'), {
        headers: { 'x-admin-password': pw },
        cache: 'no-store',
      });
      if (res.status === 503) {
        setError('Admin paneli devre dışı: sunucu ortamında ADMIN_PASSWORD (en az 8 karakter) tanımlanmalı.');
        setData(null);
        setPassword('');
        try {
          sessionStorage.removeItem(ADMIN_PW_KEY);
        } catch {
          // ignore
        }
        return;
      }
      if (res.status === 401) {
        setError('Admin şifresi hatalı.');
        setData(null);
        setPassword('');
        try {
          sessionStorage.removeItem(ADMIN_PW_KEY);
        } catch {
          // ignore
        }
        return;
      }
      if (!res.ok) {
        setError(`Sunucu yanıt vermedi (HTTP ${res.status}).`);
        return;
      }
      const json = (await res.json()) as AdminStatusPayload;
      setData(json);
      setLastSyncAt(Date.now());
      if (!maintDraftSynced && json.maintenance?.message) {
        setMaintDraft(json.maintenance.message);
        setMaintDraftSynced(true);
      }
    } catch {
      setError('Sunucuya bağlanılamadı. Sunucu çalışıyor mu?');
    } finally {
      setLoading(false);
    }
  }, [maintDraftSynced]);

  useEffect(() => {
    if (!password) return;
    void fetchStatus(password);
    if (pollIntervalMs <= 0) return;
    const id = window.setInterval(() => {
      if (!document.hidden) void fetchStatus(password);
    }, pollIntervalMs);
    return () => window.clearInterval(id);
  }, [password, pollIntervalMs, fetchStatus]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pwInput.trim();
    if (!cleaned) return;
    setPassword(cleaned);
    try {
      sessionStorage.setItem(ADMIN_PW_KEY, cleaned);
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    setPassword('');
    setPwInput('');
    setData(null);
    setError(null);
    try {
      sessionStorage.removeItem(ADMIN_PW_KEY);
    } catch {
      // ignore
    }
  };

  const handleCopy = (key: string, value: string) => {
    try {
      void navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // ignore
    }
  };

  const handleSendAnnouncement = async (clear = false) => {
    if (!password) return;
    if (!clear && !announceText.trim()) {
      pushToast('Lütfen bir duyuru metni yaz.', 'err');
      return;
    }
    try {
      const res = await fetch(buildApiUrl('/api/admin/announce'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-password': password,
        },
        body: JSON.stringify({
          text: clear ? '' : announceText.trim(),
          durationMinutes: announceMins,
          level: announceLevel,
        }),
      });
      if (res.ok) {
        pushToast(clear ? 'Aktif duyuru kaldırıldı.' : 'Canlı duyuru tüm oyunculara yayınlandı!');
        if (!clear) setAnnounceText('');
        void fetchStatus(password);
      } else {
        pushToast('Duyuru işlemi başarısız oldu.', 'err');
      }
    } catch {
      pushToast('Sunucuya erişilemedi.', 'err');
    }
  };

  const handleToggleMaintenance = async (enabled: boolean) => {
    if (!password) return;
    try {
      const res = await fetch(buildApiUrl('/api/admin/maintenance'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-password': password,
        },
        body: JSON.stringify({
          enabled,
          message: maintDraft.trim() || undefined,
        }),
      });
      if (res.ok) {
        pushToast(enabled ? 'Bakım modu etkinleştirildi.' : 'Bakım modu kapatıldı.');
        void fetchStatus(password);
      } else {
        pushToast('Bakım modu güncellenemedi.', 'err');
      }
    } catch {
      pushToast('Sunucuya erişilemedi.', 'err');
    }
  };

  const handleDisconnectClient = async (connId: number) => {
    if (!password) return;
    try {
      const res = await fetch(buildApiUrl('/api/admin/disconnect'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-password': password,
        },
        body: JSON.stringify({ connId }),
      });
      if (res.ok) {
        pushToast(`#${connId} bağlantısı sonlandırıldı.`);
        setConfirmDisconnectId(null);
        void fetchStatus(password);
      } else {
        pushToast('Bağlantı sonlandırılamadı.', 'err');
      }
    } catch {
      pushToast('Sunucu hatası.', 'err');
    }
  };

  const handleClearLogs = async () => {
    if (!password) return;
    try {
      const res = await fetch(buildApiUrl('/api/admin/logs/clear'), {
        method: 'POST',
        headers: { 'x-admin-password': password },
      });
      if (res.ok) {
        pushToast('Log geçmişi temizlendi.');
        void fetchStatus(password);
      }
    } catch {
      pushToast('Loglar temizlenemedi.', 'err');
    }
  };

  const filteredRooms = useMemo(() => {
    if (!data) return [];
    const q = roomQuery.trim().toLowerCase();
    return data.rooms.filter((r) => {
      if (roomGameFilter !== 'all' && r.game !== roomGameFilter) return false;
      if (roomStateFilter === 'live' && !r.inGame) return false;
      if (roomStateFilter === 'lobby' && r.inGame) return false;
      if (roomStateFilter === 'locked' && !r.hasPassword) return false;
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.hostName.toLowerCase().includes(q) ||
        r.game.toLowerCase().includes(q) ||
        (r.label || '').toLowerCase().includes(q)
      );
    });
  }, [data, roomQuery, roomGameFilter, roomStateFilter]);

  const filteredClients = useMemo(() => {
    if (!data) return [];
    const q = clientQuery.trim().toLowerCase();
    if (!q) return data.clients;
    return data.clients.filter(
      (c) =>
        c.ip.toLowerCase().includes(q) ||
        c.device.toLowerCase().includes(q) ||
        c.game.toLowerCase().includes(q),
    );
  }, [data, clientQuery]);

  const filteredLogs = useMemo(() => {
    if (!data) return [];
    const q = logQuery.trim().toLowerCase();
    return data.logs.filter((l) => {
      if (logCategory !== 'ALL' && l.category !== logCategory) return false;
      if (!q) return true;
      return l.message.toLowerCase().includes(q) || l.category.toLowerCase().includes(q);
    });
  }, [data, logCategory, logQuery]);

  const gameBreakdown = useMemo(() => {
    if (!data) return [];
    const entries = Object.entries(data.perGameStats || {});
    entries.sort((a, b) => (b[1].connections + b[1].players) - (a[1].connections + a[1].players));
    return entries;
  }, [data]);

  // =========================================================================
  // 1. DEDICATED FULL-PAGE ADMIN LOGIN SCREEN (/admin)
  // =========================================================================
  if (!password || !data) {
    return (
      <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-[#09090b] px-4 py-10 text-stone-100">
        {/* Subtle ambient radial glow */}
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(65% 55% at 50% 15%, rgba(245, 158, 11, 0.14) 0%, rgba(9, 9, 11, 0) 70%)',
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />

        <div className="relative z-10 w-full max-w-md">
          <div className="mb-5 flex items-center justify-between">
            <button
              type="button"
              onClick={onExitToPortal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-800 bg-stone-900/80 px-3 py-1.5 text-xs font-semibold text-stone-300 transition hover:border-amber-500/40 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Portala Dön
            </button>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
              <Lock className="h-3 w-3" /> /admin
            </span>
          </div>

          <div className="overflow-hidden rounded-2xl border border-stone-800/90 bg-stone-950/90 shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
            <div className="border-b border-stone-800/80 bg-gradient-to-r from-amber-500/10 via-stone-900/60 to-stone-950 px-6 py-5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-400 shadow-inner">
                  <Shield className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400/90">
                    SUN STUDIO OPERATIONS
                  </div>
                  <h1 className="text-lg font-extrabold tracking-tight text-white">
                    Yönetici Kontrol Merkezi
                  </h1>
                </div>
              </div>
            </div>

            <form onSubmit={handleLogin} className="space-y-4 p-6">
              <p className="text-xs leading-relaxed text-stone-400">
                Bu alan yalnızca yetkili sunucu yöneticilerine açıktır. Devam etmek için sunucuda tanımlı{' '}
                <code className="rounded border border-stone-800 bg-stone-900 px-1.5 py-0.5 font-mono text-[11px] text-amber-300">
                  ADMIN_PASSWORD
                </code>{' '}
                anahtarını gir.
              </p>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Yönetici Şifresi
                </label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    value={pwInput}
                    onChange={(e) => setPwInput(e.target.value)}
                    autoFocus
                    placeholder="••••••••••••••••"
                    className="w-full rounded-xl border border-stone-800 bg-stone-900/90 py-2.5 pl-3.5 pr-10 font-mono text-sm text-white placeholder:text-stone-600 outline-none transition focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-stone-500 hover:text-stone-200 cursor-pointer"
                    aria-label={showPw ? 'Şifreyi gizle' : 'Şifreyi göster'}
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !pwInput.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-extrabold text-stone-950 transition hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" /> Doğrulanıyor...
                  </>
                ) : (
                  <>
                    <Shield className="h-4 w-4" /> Yönetim Paneline Gir
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. AUTHENTICATED FULL-PAGE ADMIN DASHBOARD
  // =========================================================================
  const navItems: Array<{
    id: AdminTab;
    label: string;
    desc: string;
    icon: React.FC<{ className?: string }>;
    badge?: string | number;
    badgeTone?: 'amber' | 'emerald' | 'rose' | 'neutral';
  }> = [
    {
      id: 'overview',
      label: 'Genel Bakış',
      desc: 'Canlı sunucu metrikleri ve oyun dağılımı',
      icon: LayoutDashboard,
    },
    {
      id: 'rooms',
      label: 'Canlı Odalar',
      desc: 'Açık çok oyunculu odalar ve kapasite durumu',
      icon: Gamepad2,
      badge: data.rooms.length,
      badgeTone: data.rooms.length > 0 ? 'emerald' : 'neutral',
    },
    {
      id: 'clients',
      label: 'Bağlı Cihazlar',
      desc: 'Aktif WebSocket bağlantıları ve oturum kontrolü',
      icon: Monitor,
      badge: data.clients.length,
      badgeTone: data.clients.length > 0 ? 'amber' : 'neutral',
    },
    {
      id: 'broadcast',
      label: 'Duyuru & Bakım',
      desc: 'Küresel portal duyurusu ve bakım modu yönetimi',
      icon: Megaphone,
      badge: data.maintenance.enabled ? 'BAKIM' : data.announcement ? 'AKTİF' : undefined,
      badgeTone: data.maintenance.enabled ? 'rose' : 'amber',
    },
    {
      id: 'leaderboard',
      label: 'Liderlik & Maçlar',
      desc: 'Sunucu ELO sıralaması ve son maç kayıtları',
      icon: Trophy,
      badge: data.leaderboard.players.length || undefined,
      badgeTone: 'neutral',
    },
    {
      id: 'system',
      label: 'Sistem & Loglar',
      desc: 'Donanım telemetrisi, ağ adresleri ve canlı log akışı',
      icon: Terminal,
      badge: data.logs.length,
      badgeTone: 'neutral',
    },
  ];

  const activeNav = navItems.find((n) => n.id === tab) ?? navItems[0];
  const heapPct =
    data.heapTotalMb > 0 ? Math.min(100, Math.round((data.heapUsedMb / data.heapTotalMb) * 100)) : 0;

  const badgeClass = (tone?: 'amber' | 'emerald' | 'rose' | 'neutral') => {
    if (tone === 'emerald') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    if (tone === 'rose') return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    if (tone === 'amber') return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    return 'bg-stone-800/80 text-stone-400 border-stone-700/70';
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-stone-950">
      {/* Brand */}
      <div className="flex items-center justify-between border-b border-stone-800/80 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-400">
            <Shield className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-extrabold tracking-tight text-white">SUN STUDIO</span>
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                ADMIN
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-stone-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Çevrimiçi • :{data.port}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1 text-stone-400 hover:bg-stone-800 hover:text-white lg:hidden cursor-pointer"
          aria-label="Menüyü kapat"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <div className="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-stone-500">
          Kontrol Menüsü
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                active
                  ? 'border border-amber-500/35 bg-amber-500/12 text-amber-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'border border-transparent text-stone-400 hover:bg-stone-900 hover:text-stone-100'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`h-4 w-4 transition ${
                    active ? 'text-amber-400' : 'text-stone-500 group-hover:text-stone-300'
                  }`}
                />
                <span>{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${badgeClass(
                    item.badgeTone,
                  )}`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Refresh Control + Footer Actions */}
      <div className="space-y-3 border-t border-stone-800/80 p-3.5">
        <div className="rounded-xl border border-stone-800/80 bg-stone-900/60 p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-stone-400">
            <span className="flex items-center gap-1">
              <Radio className="h-3 w-3 text-emerald-400" /> Otomatik Yenile
            </span>
            {lastSyncAt && <span className="font-mono text-stone-500">{formatClock(lastSyncAt)}</span>}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {[
              { label: '3sn', ms: 3000 },
              { label: '10sn', ms: 10000 },
              { label: 'Kapalı', ms: 0 },
            ].map((opt) => (
              <button
                key={opt.ms}
                type="button"
                onClick={() => setPollIntervalMs(opt.ms)}
                className={`rounded-lg py-1 text-[11px] font-bold transition cursor-pointer ${
                  pollIntervalMs === opt.ms
                    ? 'bg-amber-500 text-stone-950'
                    : 'bg-stone-950 text-stone-400 hover:text-stone-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onExitToPortal}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs font-semibold text-stone-200 transition hover:border-stone-700 hover:bg-stone-800 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Portal
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" /> Çıkış
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-[#09090b] text-stone-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-stone-800/80 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 max-w-[85vw] border-r border-stone-800 shadow-2xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Menüyü kapat"
            className="flex-1 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Command Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-stone-800/80 bg-[#09090b]/92 px-4 py-3.5 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-stone-800 bg-stone-900 p-2 text-stone-300 hover:text-white lg:hidden cursor-pointer"
              aria-label="Menüyü aç"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold tracking-tight text-white">
                {activeNav.label}
              </h1>
              <p className="truncate text-[11px] text-stone-400">{activeNav.desc}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {data.maintenance.enabled && (
              <span className="hidden items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-300 sm:inline-flex">
                <Wrench className="h-3.5 w-3.5" /> BAKIM MODU AÇIK
              </span>
            )}
            <span className="hidden items-center gap-1.5 rounded-lg border border-stone-800 bg-stone-900/80 px-2.5 py-1 font-mono text-[11px] text-stone-300 md:inline-flex">
              <Server className="h-3.5 w-3.5 text-amber-400" />
              {data.hostname} • {data.memoryMb} MB
            </span>
            <button
              type="button"
              onClick={() => void fetchStatus(password)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-700/80 bg-stone-900 px-3 py-1.5 text-xs font-bold text-stone-100 transition hover:border-amber-500/50 hover:bg-stone-800 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
              <span className="hidden sm:inline">Yenile</span>
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 p-4 sm:p-6">
          {/* ===================== TAB 1: OVERVIEW ===================== */}
          {tab === 'overview' && (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-4">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    <span>Bağlı Cihaz (IP)</span>
                    <Monitor className="h-4 w-4 text-amber-400" />
                  </div>
                  <div className="mt-2 font-mono text-3xl font-black text-white">{data.uniqueIps}</div>
                  <div className="mt-1 text-[11px] text-stone-500">
                    {data.visitorCount} portal ziyareti
                  </div>
                </div>

                <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-4">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    <span>Aktif WebSocket</span>
                    <Wifi className="h-4 w-4 text-emerald-400" />
                  </div>
                  <div className="mt-2 font-mono text-3xl font-black text-white">
                    {data.activeConnections}
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500">Anlık oyun soketi</div>
                </div>

                <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-4">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    <span>Açık Oda / Oyuncu</span>
                    <Gamepad2 className="h-4 w-4 text-sky-400" />
                  </div>
                  <div className="mt-2 font-mono text-3xl font-black text-white">
                    {data.rooms.length}
                    <span className="ml-1.5 text-lg font-bold text-stone-500">
                      / {data.totalRoomPlayers}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500">
                    {data.rooms.filter((r) => r.inGame).length} maç aktif
                  </div>
                </div>

                <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-4">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    <span>Çalışma Süresi</span>
                    <Clock className="h-4 w-4 text-violet-400" />
                  </div>
                  <div className="mt-2 font-mono text-2xl font-black text-white">
                    {formatDuration(data.uptimeSec)}
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500">{data.nodeVersion}</div>
                </div>

                <div className="col-span-2 rounded-2xl border border-stone-800/90 bg-stone-950/90 p-4 sm:col-span-1">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    <span>Bellek (RSS)</span>
                    <HardDrive className="h-4 w-4 text-rose-400" />
                  </div>
                  <div className="mt-2 font-mono text-2xl font-black text-white">
                    {data.memoryMb} <span className="text-sm font-bold text-stone-400">MB</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-500"
                      style={{ width: `${heapPct}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[10px] text-stone-500">
                    Heap: {data.heapUsedMb}/{data.heapTotalMb} MB ({heapPct}%)
                  </div>
                </div>
              </div>

              {/* Two-column body */}
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
                {/* Per-game activity */}
                <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-5 xl:col-span-2">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-extrabold text-white">Oyun Bazlı Canlı Aktivite</h2>
                      <p className="text-[11px] text-stone-400">
                        Aktif soket, açık oda ve oyuncu dağılımı
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('rooms')}
                      className="text-xs font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
                    >
                      Tüm Odalar →
                    </button>
                  </div>

                  {gameBreakdown.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-800 py-10 text-center">
                      <Activity className="mb-2 h-7 w-7 text-stone-600" />
                      <div className="text-xs font-semibold text-stone-400">
                        Şu an aktif çok oyunculu oyun trafiği yok.
                      </div>
                      <div className="mt-1 text-[11px] text-stone-600">
                        Oyuncular lobiye veya maça girdiğinde burada anlık görünecek.
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {gameBreakdown.map(([gameLabel, stat]) => {
                        const weight = Math.max(stat.connections, stat.players, 1);
                        const maxWeight = Math.max(
                          ...gameBreakdown.map(([, s]) => Math.max(s.connections, s.players, 1)),
                          1,
                        );
                        const pct = Math.max(8, Math.round((weight / maxWeight) * 100));
                        return (
                          <div key={gameLabel} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-stone-200">{gameLabel}</span>
                              <span className="font-mono text-[11px] text-stone-400">
                                {stat.connections} bağlantı • {stat.rooms} oda • {stat.players} oyuncu
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-stone-900">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Quick Controls Card */}
                <div className="space-y-4">
                  <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-5 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-extrabold text-white">Hızlı Durum & Kontrol</h2>
                      <Sparkles className="h-4 w-4 text-amber-400" />
                    </div>

                    {/* Active Announcement status */}
                    <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-3">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-stone-400">
                        <span>Aktif Duyuru</span>
                        {data.announcement && (
                          <span className="text-amber-300">
                            {formatRemaining(data.announcement.expiresAt)}
                          </span>
                        )}
                      </div>
                      {data.announcement ? (
                        <div className="mt-1.5 space-y-2">
                          <p className="text-xs font-medium text-amber-100">{data.announcement.text}</p>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setTab('broadcast')}
                              className="rounded-lg border border-stone-700 bg-stone-800 px-2.5 py-1 text-[11px] font-bold text-stone-200 hover:bg-stone-700 cursor-pointer"
                            >
                              Düzenle
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSendAnnouncement(true)}
                              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                            >
                              Kaldır
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1.5 flex items-center justify-between">
                          <span className="text-xs text-stone-500">Yayınlanan duyuru yok.</span>
                          <button
                            type="button"
                            onClick={() => setTab('broadcast')}
                            className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                          >
                            + Duyuru Yaz
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Quick Maintenance toggle */}
                    <div className="flex items-center justify-between rounded-xl border border-stone-800 bg-stone-900/70 p-3">
                      <div>
                        <div className="text-xs font-bold text-white">Bakım Modu</div>
                        <div className="text-[11px] text-stone-400">
                          {data.maintenance.enabled ? 'Portal üst bandında gösteriliyor' : 'Normal çalışma'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleMaintenance(!data.maintenance.enabled)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                          data.maintenance.enabled
                            ? 'bg-rose-500 text-white hover:bg-rose-400'
                            : 'border border-stone-700 bg-stone-800 text-stone-200 hover:border-amber-500/40'
                        }`}
                      >
                        <Power className="h-3.5 w-3.5" />
                        {data.maintenance.enabled ? 'Açık' : 'Kapalı'}
                      </button>
                    </div>
                  </div>

                  {/* Mini Live Log Preview */}
                  <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-sm font-extrabold text-white">Son Olaylar</h2>
                      <button
                        type="button"
                        onClick={() => setTab('system')}
                        className="text-xs font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
                      >
                        Terminal →
                      </button>
                    </div>
                    <div className="space-y-1.5 font-mono text-[11px]">
                      {data.logs.slice(0, 6).map((l) => (
                        <div key={l.id} className="flex items-start gap-2 text-stone-400">
                          <span className="shrink-0 text-stone-600">{formatClock(l.ts)}</span>
                          <span
                            className={`shrink-0 font-bold ${
                              l.level === 'warn'
                                ? 'text-rose-400'
                                : l.level === 'action'
                                  ? 'text-amber-400'
                                  : 'text-emerald-400'
                            }`}
                          >
                            [{l.category}]
                          </span>
                          <span className="truncate text-stone-300">{l.message}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ===================== TAB 2: ROOMS ===================== */}
          {tab === 'rooms' && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="flex flex-col gap-3 rounded-2xl border border-stone-800/90 bg-stone-950/90 p-4 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
                  <input
                    value={roomQuery}
                    onChange={(e) => setRoomQuery(e.target.value)}
                    placeholder="Oda kodu, kurucu veya oyun ara..."
                    className="w-full rounded-xl border border-stone-800 bg-stone-900 py-2 pl-9 pr-3 text-xs text-white placeholder:text-stone-500 outline-none focus:border-amber-500/50"
                  />
                </div>
                <select
                  value={roomGameFilter}
                  onChange={(e) => setRoomGameFilter(e.target.value)}
                  className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs font-semibold text-stone-200 outline-none"
                >
                  <option value="all">Tüm Oyunlar</option>
                  {Object.entries(GAME_NAMES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <div className="flex rounded-xl border border-stone-800 bg-stone-900 p-1">
                  {(
                    [
                      ['all', 'Tümü'],
                      ['live', 'Maçta'],
                      ['lobby', 'Lobide'],
                      ['locked', 'Şifreli'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setRoomStateFilter(id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                        roomStateFilter === id
                          ? 'bg-amber-500 text-stone-950'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredRooms.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-800 bg-stone-950/60 py-14 text-center">
                  <Gamepad2 className="mx-auto mb-2.5 h-8 w-8 text-stone-600" />
                  <div className="text-sm font-bold text-stone-300">Eşleşen açık oda yok</div>
                  <p className="mt-1 text-xs text-stone-500">
                    Oyuncular yeni oda oluşturduğunda canlı olarak burada listelenir.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                  {filteredRooms.map((r) => {
                    const fillPct = Math.min(100, Math.round((r.playerCount / Math.max(1, r.maxPlayers)) * 100));
                    const copyId = `room-${r.game}-${r.code}`;
                    return (
                      <div
                        key={`${r.game}_${r.code}_${r.hostIp}`}
                        className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-4 space-y-3 transition hover:border-stone-700"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-extrabold text-amber-300">
                                {r.code}
                              </span>
                              <span className="text-xs font-extrabold text-white">
                                {GAME_NAMES[r.game] ?? r.game.toUpperCase()}
                              </span>
                              {r.hasPassword && <Lock className="h-3.5 w-3.5 text-amber-400" />}
                            </div>
                            <div className="mt-1 text-[11px] text-stone-400">
                              Kurucu: <strong className="text-stone-200">{r.hostName}</strong>
                              {r.label ? ` • ${r.label}` : ''}
                            </div>
                          </div>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${
                              r.inGame
                                ? 'border-rose-500/35 bg-rose-500/15 text-rose-300'
                                : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {r.inGame ? 'MAÇTA' : 'LOBİDE'}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-stone-400">Oyuncu Doluluğu</span>
                            <span className="font-mono font-bold text-stone-200">
                              {r.playerCount}/{r.maxPlayers}
                              {r.spectatorCount > 0 ? ` (+${r.spectatorCount} izleyici)` : ''}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-900">
                            <div
                              className={`h-full rounded-full ${r.inGame ? 'bg-rose-400' : 'bg-emerald-400'}`}
                              style={{ width: `${fillPct}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-stone-800/80 pt-2.5 text-[11px] text-stone-500">
                          <span className="font-mono">
                            {r.isLocal ? 'Yerel Sunucu' : `${r.hostIp}:${r.port}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(copyId, r.code)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-stone-300 hover:bg-stone-800 hover:text-white cursor-pointer"
                          >
                            {copiedKey === copyId ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-400" /> Kopyalandı
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Kodu Kopyala
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ===================== TAB 3: CLIENTS ===================== */}
          {tab === 'clients' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-stone-800/90 bg-stone-950/90 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
                  <input
                    value={clientQuery}
                    onChange={(e) => setClientQuery(e.target.value)}
                    placeholder="IP adresi, cihaz veya oyun kanalı ara..."
                    className="w-full rounded-xl border border-stone-800 bg-stone-900 py-2 pl-9 pr-3 text-xs text-white placeholder:text-stone-500 outline-none focus:border-amber-500/50"
                  />
                </div>
                <div className="flex items-center gap-3 text-xs text-stone-400">
                  <span>
                    Toplam Soket: <strong className="font-mono text-white">{data.clients.length}</strong>
                  </span>
                  <span>
                    Benzersiz IP: <strong className="font-mono text-amber-300">{data.uniqueIps}</strong>
                  </span>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-stone-800/90 bg-stone-950/90">
                {filteredClients.length === 0 ? (
                  <div className="py-14 text-center">
                    <Users className="mx-auto mb-2.5 h-8 w-8 text-stone-600" />
                    <div className="text-sm font-bold text-stone-300">Aktif bağlı oyun istemcisi yok</div>
                    <p className="mt-1 text-xs text-stone-500">
                      Herhangi bir oyuncu çok oyunculu sunucuya bağlandığında burada görünür.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-stone-800 bg-stone-900/70 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                        <tr>
                          <th className="px-4 py-3">ID</th>
                          <th className="px-4 py-3">IP Adresi</th>
                          <th className="px-4 py-3">Cihaz</th>
                          <th className="px-4 py-3">Oyun / Kanal</th>
                          <th className="px-4 py-3">Bağlı Süre</th>
                          <th className="px-4 py-3 text-right">İşlem</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-800/60">
                        {filteredClients.map((c) => (
                          <tr key={c.id} className="hover:bg-stone-900/50">
                            <td className="px-4 py-3 font-mono text-stone-500">#{c.id}</td>
                            <td className="px-4 py-3 font-mono font-bold text-white">{c.ip}</td>
                            <td className="px-4 py-3">
                              <span className="rounded-md border border-stone-700/70 bg-stone-900 px-2 py-0.5 text-[11px] font-semibold text-stone-300">
                                {c.device}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-bold text-amber-300">
                                {c.game}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono text-stone-300">
                              {formatDuration(c.durationSec)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {confirmDisconnectId === c.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleDisconnectClient(c.id)}
                                    className="rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-rose-400 cursor-pointer"
                                  >
                                    Onayla
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDisconnectId(null)}
                                    className="rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-[11px] font-semibold text-stone-300 hover:text-white cursor-pointer"
                                  >
                                    Vazgeç
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDisconnectId(c.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                                >
                                  <Unplug className="h-3 w-3" /> Kes
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== TAB 4: BROADCAST & MAINTENANCE ===================== */}
          {tab === 'broadcast' && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
              {/* Announcement Composer */}
              <div className="space-y-4 rounded-2xl border border-stone-800/90 bg-stone-950/90 p-5 xl:col-span-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Megaphone className="h-4 w-4 text-amber-400" />
                    <h2 className="text-sm font-extrabold text-white">Küresel Duyuru Yayınla</h2>
                  </div>
                  {data.announcement && (
                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                      YAYINDA • {formatRemaining(data.announcement.expiresAt)}
                    </span>
                  )}
                </div>

                {/* Preset templates */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    Hazır Şablon:
                  </span>
                  {ANNOUNCE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setAnnounceText(p.text);
                        setAnnounceLevel(p.level);
                        setAnnounceMins(p.mins);
                      }}
                      className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1 text-[11px] font-semibold text-stone-300 transition hover:border-amber-500/40 hover:text-white cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={3}
                  maxLength={220}
                  value={announceText}
                  onChange={(e) => setAnnounceText(e.target.value)}
                  placeholder="Tüm oyuncuların portal üst bandında göreceği canlı duyuruyu yaz..."
                  className="w-full resize-none rounded-xl border border-stone-800 bg-stone-900 p-3 text-sm text-white placeholder:text-stone-500 outline-none focus:border-amber-500/50"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-xl border border-stone-800 bg-stone-900 p-1">
                      {(
                        [
                          ['info', 'Bilgi'],
                          ['event', 'Etkinlik'],
                          ['warning', 'Uyarı'],
                        ] as const
                      ).map(([lvl, label]) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setAnnounceLevel(lvl)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                            announceLevel === lvl
                              ? lvl === 'warning'
                                ? 'bg-rose-500 text-white'
                                : lvl === 'event'
                                  ? 'bg-emerald-500 text-stone-950'
                                  : 'bg-amber-500 text-stone-950'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <select
                      value={announceMins}
                      onChange={(e) => setAnnounceMins(Number(e.target.value))}
                      className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-1.5 text-xs font-semibold text-stone-200 outline-none"
                    >
                      <option value={10}>10 dakika</option>
                      <option value={30}>30 dakika</option>
                      <option value={120}>2 saat</option>
                      <option value={360}>6 saat</option>
                      <option value={1440}>24 saat</option>
                    </select>
                    <span className="font-mono text-[11px] text-stone-500">
                      {announceText.length}/220
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {data.announcement && (
                      <button
                        type="button"
                        onClick={() => void handleSendAnnouncement(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Yayından Kaldır
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSendAnnouncement(false)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-stone-950 hover:bg-amber-400 cursor-pointer"
                    >
                      <Megaphone className="h-3.5 w-3.5" /> Canlı Yayınla
                    </button>
                  </div>
                </div>

                {/* Live Banner Preview */}
                <div className="space-y-1.5 border-t border-stone-800/80 pt-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    Portal Önizlemesi
                  </div>
                  <div
                    className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                      announceLevel === 'warning'
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-100'
                        : announceLevel === 'event'
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-100'
                          : 'border-amber-500/40 bg-amber-500/15 text-amber-100'
                    }`}
                  >
                    <Megaphone className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {announceText.trim() || data.announcement?.text || 'Duyuru metni burada görünecek...'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Column: Maintenance + History */}
              <div className="space-y-4">
                <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Wrench className="h-4 w-4 text-rose-400" />
                      <h2 className="text-sm font-extrabold text-white">Bakım Modu</h2>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                        data.maintenance.enabled
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-stone-800 text-stone-400'
                      }`}
                    >
                      {data.maintenance.enabled ? 'AKTİF' : 'PASİF'}
                    </span>
                  </div>

                  <textarea
                    rows={3}
                    maxLength={220}
                    value={maintDraft}
                    onChange={(e) => setMaintDraft(e.target.value)}
                    placeholder="Bakım bildirimi metni..."
                    className="w-full resize-none rounded-xl border border-stone-800 bg-stone-900 p-2.5 text-xs text-white placeholder:text-stone-500 outline-none focus:border-rose-500/50"
                  />

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleMaintenance(!data.maintenance.enabled)}
                      className={`flex-1 rounded-xl py-2 text-xs font-extrabold transition cursor-pointer ${
                        data.maintenance.enabled
                          ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                          : 'bg-rose-500 text-white hover:bg-rose-400'
                      }`}
                    >
                      {data.maintenance.enabled ? 'Bakım Modunu Kapat' : 'Bakım Modunu Aç'}
                    </button>
                    {data.maintenance.enabled && (
                      <button
                        type="button"
                        onClick={() => void handleToggleMaintenance(true)}
                        className="rounded-xl border border-stone-700 bg-stone-900 px-3 py-2 text-xs font-bold text-stone-200 hover:bg-stone-800 cursor-pointer"
                      >
                        Kaydet
                      </button>
                    )}
                  </div>
                </div>

                {/* History */}
                <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-5 space-y-2.5">
                  <div className="text-xs font-extrabold text-white">Geçmiş Duyurular</div>
                  {data.announcementHistory.length === 0 ? (
                    <div className="text-xs text-stone-500">Henüz geçmiş duyuru kaydı yok.</div>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {data.announcementHistory.map((h, idx) => (
                        <button
                          key={`${h.createdAt}-${idx}`}
                          type="button"
                          onClick={() => {
                            setAnnounceText(h.text);
                            setAnnounceLevel(h.level);
                          }}
                          className="w-full rounded-xl border border-stone-800/80 bg-stone-900/60 p-2.5 text-left transition hover:border-amber-500/40 cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-[10px] text-stone-500">
                            <span className="uppercase font-bold text-amber-400">{h.level}</span>
                            <span className="font-mono">{formatClock(h.createdAt)}</span>
                          </div>
                          <div className="mt-1 line-clamp-2 text-xs text-stone-300">{h.text}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ===================== TAB 5: LEADERBOARD & MATCHES ===================== */}
          {tab === 'leaderboard' && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
              <div className="overflow-hidden rounded-2xl border border-stone-800/90 bg-stone-950/90 xl:col-span-2">
                <div className="border-b border-stone-800/80 px-5 py-4">
                  <h2 className="text-sm font-extrabold text-white">Yerel Sunucu ELO Sıralaması</h2>
                  <p className="text-[11px] text-stone-400">
                    En yüksek puanlı ilk 20 oyuncu
                  </p>
                </div>
                {data.leaderboard.players.length === 0 ? (
                  <div className="py-12 text-center text-xs text-stone-500">
                    Henüz kaydedilmiş yerel maç sonucu yok.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-stone-800 bg-stone-900/70 text-[10px] uppercase text-stone-400">
                        <tr>
                          <th className="px-4 py-2.5">#</th>
                          <th className="px-4 py-2.5">Oyuncu</th>
                          <th className="px-4 py-2.5">Lig</th>
                          <th className="px-4 py-2.5 text-right">ELO</th>
                          <th className="px-4 py-2.5 text-right">G / M</th>
                          <th className="px-4 py-2.5 text-right">Oran</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-800/60">
                        {data.leaderboard.players.map((p, idx) => (
                          <tr key={p.id} className="hover:bg-stone-900/50">
                            <td className="px-4 py-2.5 font-mono font-bold text-stone-500">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="font-bold text-white">{p.name}</div>
                              <div className="text-[10px] text-stone-500">{p.title}</div>
                            </td>
                            <td className="px-4 py-2.5">
                              <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                {p.tier}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-extrabold text-amber-300">
                              {p.elo}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-stone-300">
                              <span className="text-emerald-400">{p.wins}</span> /{' '}
                              <span className="text-rose-400">{p.losses}</span>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-stone-400">
                              %{p.winRate}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-white">Son Tamamlanan Maçlar</h2>
                {data.leaderboard.recentMatches.length === 0 ? (
                  <div className="py-8 text-center text-xs text-stone-500">Kayıtlı maç bulunmuyor.</div>
                ) : (
                  <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                    {data.leaderboard.recentMatches.map((m) => (
                      <div
                        key={m.matchId}
                        className="rounded-xl border border-stone-800/80 bg-stone-900/60 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-extrabold text-amber-300">
                            {GAME_NAMES[m.game] ?? m.game.toUpperCase()} • {m.mode}
                          </span>
                          <span className="font-mono text-stone-500">
                            {new Date(m.playedAt).toLocaleTimeString('tr-TR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {m.participants.map((pp) => (
                            <span
                              key={`${m.matchId}-${pp.id}`}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                pp.won
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-stone-800 text-stone-400'
                              }`}
                            >
                              {pp.name} ({pp.eloDelta >= 0 ? `+${pp.eloDelta}` : pp.eloDelta})
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== TAB 6: SYSTEM & LIVE LOGS ===================== */}
          {tab === 'system' && (
            <div className="space-y-5">
              {/* System Grid */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                    <Cpu className="h-4 w-4 text-amber-400" /> Çalışma Ortamı
                  </div>
                  <dl className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-stone-500">Node.js</dt>
                      <dd className="font-mono text-stone-200">{data.nodeVersion}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-stone-500">Platform</dt>
                      <dd className="font-mono text-stone-200">{data.platform}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-stone-500">CPU Çekirdeği</dt>
                      <dd className="font-mono text-stone-200">{data.cpuCores}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-stone-500">Sunucu Modu</dt>
                      <dd className="font-mono text-amber-300">
                        {data.packed ? 'SUNPAK (.pak)' : data.mode}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                    <Globe className="h-4 w-4 text-sky-400" /> Ağ & LAN Adresleri
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-stone-500">Yerel Host</span>
                      <span className="font-mono text-stone-200">{data.localHost}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-stone-500">Port</span>
                      <span className="font-mono text-stone-200">{data.port}</span>
                    </div>
                    {data.lanIps.length > 0 && (
                      <div className="pt-1 flex flex-wrap gap-1.5">
                        {data.lanIps.map((ip) => {
                          const url = `http://${ip}:${data.port}`;
                          return (
                            <button
                              key={ip}
                              type="button"
                              onClick={() => handleCopy(`lan-${ip}`, url)}
                              className="inline-flex items-center gap-1 rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 font-mono text-[11px] text-stone-300 hover:border-amber-500/40 hover:text-white cursor-pointer"
                            >
                              {copiedKey === `lan-${ip}` ? (
                                <Check className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3 text-stone-500" />
                              )}
                              {ip}:{data.port}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-stone-800/90 bg-stone-950/90 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                    <Activity className="h-4 w-4 text-emerald-400" /> Tünel & Bellek
                  </div>
                  <dl className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-stone-500">Tünel Durumu</dt>
                      <dd className="font-mono uppercase text-stone-200">{data.tunnel.phase}</dd>
                    </div>
                    {data.tunnel.publicUrl && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-stone-500 shrink-0">Public URL</dt>
                        <dd className="truncate font-mono text-emerald-300">{data.tunnel.publicUrl}</dd>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <dt className="text-stone-500">RSS / Heap</dt>
                      <dd className="font-mono text-stone-200">
                        {data.memoryMb} MB / {data.heapUsedMb} MB
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-stone-500">Uptime</dt>
                      <dd className="font-mono text-stone-200">{formatDuration(data.uptimeSec)}</dd>
                    </div>
                  </dl>
                </div>
              </div>

              {/* Live Log Terminal */}
              <div className="overflow-hidden rounded-2xl border border-stone-800/90 bg-stone-950">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 bg-stone-900/70 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Terminal className="h-4 w-4 text-amber-400" />
                    <span className="text-xs font-extrabold text-white">
                      Canlı Sunucu Olay Günlüğü ({filteredLogs.length})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-lg border border-stone-800 bg-stone-950 p-0.5">
                      {(['ALL', 'WS', 'WEB', 'ADMIN', 'SYSTEM'] as const).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setLogCategory(cat)}
                          className={`rounded-md px-2 py-1 text-[10px] font-bold transition cursor-pointer ${
                            logCategory === cat
                              ? 'bg-amber-500 text-stone-950'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          {cat === 'ALL' ? 'TÜMÜ' : cat}
                        </button>
                      ))}
                    </div>
                    <input
                      value={logQuery}
                      onChange={(e) => setLogQuery(e.target.value)}
                      placeholder="Log ara..."
                      className="w-36 rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1 text-[11px] text-white placeholder:text-stone-500 outline-none focus:border-amber-500/50"
                    />
                    <button
                      type="button"
                      onClick={() => void handleClearLogs()}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1 text-[11px] font-bold text-stone-300 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" /> Temizle
                    </button>
                  </div>
                </div>

                <div className="max-h-[420px] overflow-y-auto p-4 font-mono text-[11px] leading-relaxed">
                  {filteredLogs.length === 0 ? (
                    <div className="py-8 text-center text-stone-500">Gösterilecek log kaydı yok.</div>
                  ) : (
                    <div className="space-y-1">
                      {filteredLogs.map((l) => (
                        <div key={l.id} className="flex items-start gap-2.5">
                          <span className="shrink-0 text-stone-600">{formatClock(l.ts)}</span>
                          <span
                            className={`w-14 shrink-0 font-bold ${
                              l.category === 'ADMIN'
                                ? 'text-amber-400'
                                : l.category === 'WS'
                                  ? 'text-emerald-400'
                                  : l.category === 'WEB'
                                    ? 'text-sky-400'
                                    : 'text-violet-400'
                            }`}
                          >
                            [{l.category}]
                          </span>
                          <span
                            className={
                              l.level === 'warn'
                                ? 'text-rose-300'
                                : l.level === 'action'
                                  ? 'text-amber-200'
                                  : 'text-stone-300'
                            }
                          >
                            {l.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Floating Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold shadow-2xl ${
            toast.tone === 'err'
              ? 'border-rose-500/40 bg-rose-950/95 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-950/95 text-emerald-200'
          }`}
        >
          {toast.tone === 'err' ? (
            <AlertTriangle className="h-4 w-4 text-rose-400" />
          ) : (
            <Check className="h-4 w-4 text-emerald-400" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
};
