import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cloud,
  Crosshair,
  Flame,
  Gamepad2,
  Globe,
  Keyboard,
  Layers,
  LayoutGrid,
  List,
  Lock,
  Megaphone,
  Moon,
  Play,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trophy,
  User,
  X,
  Zap,
} from 'lucide-react';
import type { GameManifest } from '../engine/types';
import { formatPlayTime } from '../engine/math';
import { coreAudio } from '../engine/audio';
import { buildApiUrl } from '../engine/mpUtils';
import { syncSavesFromCloud } from '../engine/storage';
import { AdminPanelModal } from './AdminPanelModal';
import { AudioPopover } from './AudioPopover';
import { GameAchievementsModal } from './GameAchievementsModal';
import { GlobalAccountModal } from './GlobalAccountModal';
import { MultiplayerHubModal } from './MultiplayerHubModal';
import { PartyBar } from './PartyBar';
import { PORTAL_THEMES, usePortalTheme, type PortalThemeId } from './portalTheme';
import { SnowfallCanvas } from './SnowfallCanvas';

interface SunGamesPortalProps {
  games: GameManifest[];
  onLaunchGame: (gameId: string) => void;
}

interface ParsedControlBinding {
  keys: string[];
  action: string;
}

type DetailTab = 'overview' | 'achievements' | 'controls';

const HIGHLIGHT_ICONS = [Crosshair, Zap, Layers, Flame, Shield, Sparkles];

function parseControlsHint(raw: string): ParsedControlBinding[] {
  return raw
    .split('•')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => {
      const bracketMatch = segment.match(/^\[([^\]]+)\]\s*(.+)$/);
      if (bracketMatch) {
        return {
          keys: bracketMatch[1]
            .split('/')
            .map((k) => k.trim())
            .filter(Boolean),
          action: bracketMatch[2].trim(),
        };
      }
      const colonIdx = segment.indexOf(':');
      if (colonIdx > 0) {
        const keyPart = segment.slice(0, colonIdx).trim();
        const actionPart = segment.slice(colonIdx + 1).trim();
        return {
          keys: keyPart
            .split('/')
            .map((k) => k.trim())
            .filter(Boolean),
          action: actionPart,
        };
      }
      return { keys: [], action: segment };
    });
}

/** Crisp Festive Sun Studio mark */
export function SunMark({
  className = 'w-6 h-6',
  theme = 'christmas-red',
}: {
  className?: string;
  theme?: PortalThemeId;
}) {
  const isSnow = theme === 'winter-snow';
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className}>
      <rect
        width="28"
        height="28"
        rx="7"
        fill={isSnow ? '#ffffff' : '#161b26'}
        stroke={isSnow ? '#dc2626' : '#e11d48'}
        strokeOpacity={isSnow ? '0.75' : '0.65'}
        strokeWidth="1.25"
      />
      <g stroke={isSnow ? '#dc2626' : '#f8fafc'} strokeWidth="1.8" strokeLinecap="round">
        <line x1="14" y1="5.5" x2="14" y2="22.5" />
        <line x1="6.6" y1="9.75" x2="21.4" y2="18.25" />
        <line x1="21.4" y1="9.75" x2="6.6" y2="18.25" />
      </g>
      <circle
        cx="14"
        cy="14"
        r="2.6"
        fill={isSnow ? '#dc2626' : '#e11d48'}
        stroke="#ffffff"
        strokeWidth="1.1"
      />
    </svg>
  );
}

export function SunGamesPortal({ games, onLaunchGame }: SunGamesPortalProps) {
  const [theme, setTheme] = usePortalTheme();
  const isSnow = theme === 'winter-snow';

  const [adminOpen, setAdminOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [mpHubOpen, setMpHubOpen] = useState(false);
  const [mpHubInitialTab, setMpHubInitialTab] = useState<'rooms' | 'tunnel' | 'party' | 'leaderboard'>('rooms');
  const [openRoomCount, setOpenRoomCount] = useState(0);
  const [achievementsGame, setAchievementsGame] = useState<GameManifest | null>(null);

  const [viewMode, setViewMode] = useState<'detail' | 'grid'>('detail');
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [query, setQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('Tümü');
  const [genreMenuOpen, setGenreMenuOpen] = useState(false);
  const [smallScreen, setSmallScreen] = useState(false);
  const [fxEnabled, setFxEnabled] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  const genreMenuRef = useRef<HTMLDivElement>(null);

  const defaultSelectedId = useMemo(() => {
    const recent = games
      .map((g) => ({ id: g.id, at: g.readSummaryStats().lastPlayedAt }))
      .filter((x): x is { id: string; at: string } => Boolean(x.at))
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    return recent?.id ?? games.find((g) => g.featured)?.id ?? games[0]?.id ?? '';
  }, [games]);

  const [selectedId, setSelectedId] = useState<string>(defaultSelectedId);

  useEffect(() => {
    const onSaveChange = () => setRefreshTick((t) => t + 1);
    window.addEventListener('sun-games-save-updated', onSaveChange);
    return () => window.removeEventListener('sun-games-save-updated', onSaveChange);
  }, []);

  useEffect(() => {
    if (!genreMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (genreMenuRef.current && !genreMenuRef.current.contains(e.target as Node)) {
        setGenreMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGenreMenuOpen(false);
    };
    window.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [genreMenuOpen]);

  useEffect(() => {
    let alive = true;
    const pollRooms = async () => {
      try {
        const res = await fetch(buildApiUrl('/api/rooms'), { cache: 'no-store' });
        if (res.ok && alive) {
          const data = (await res.json()) as { rooms?: unknown[] };
          setOpenRoomCount(Array.isArray(data.rooms) ? data.rooms.length : 0);
        }
      } catch {
        // ignore
      }
    };
    void pollRooms();
    const t = window.setInterval(pollRooms, 6000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);

  useEffect(() => {
    void syncSavesFromCloud();
  }, []);

  useEffect(() => {
    let alive = true;
    const pollAnn = async () => {
      try {
        const res = await fetch(buildApiUrl('/api/announcement'), { cache: 'no-store' });
        if (res.ok && alive) {
          const d = (await res.json()) as { announcement?: { text?: string } | null };
          setAnnouncement(d.announcement?.text ?? null);
        }
      } catch {
        // ignore
      }
    };
    void pollAnn();
    const t = window.setInterval(() => {
      if (!document.hidden) void pollAnn();
    }, 20_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 640px), (pointer: coarse)');
    const update = () => setSmallScreen(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const genres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of games) {
      counts.set(g.genre, (counts.get(g.genre) ?? 0) + 1);
    }
    return [
      { name: 'Tümü', count: games.length },
      ...Array.from(counts.entries()).map(([name, count]) => ({ name, count })),
    ];
  }, [games]);

  const filteredGames = useMemo(
    () =>
      games.filter(
        (g) =>
          (genreFilter === 'Tümü' || g.genre === genreFilter) &&
          `${g.title} ${g.subtitle} ${g.genre} ${g.tags.join(' ')}`
            .toLocaleLowerCase('tr')
            .includes(query.toLocaleLowerCase('tr')),
      ),
    [games, genreFilter, query],
  );

  const selectedGame = useMemo(
    () =>
      filteredGames.find((g) => g.id === selectedId) ??
      games.find((g) => g.id === selectedId) ??
      filteredGames[0] ??
      games[0],
    [filteredGames, games, selectedId],
  );

  const selectedStats = selectedGame ? selectedGame.readSummaryStats() : null;
  const selectedAchievements = useMemo(
    () => (selectedGame ? selectedGame.readAchievements() : []),
    [selectedGame, refreshTick],
  );
  const parsedControls = useMemo(
    () => (selectedGame ? parseControlsHint(selectedGame.controlsHint) : []),
    [selectedGame],
  );

  const activeThemeMeta = PORTAL_THEMES.find((t) => t.id === theme) ?? PORTAL_THEMES[0];
  const nextTheme: PortalThemeId = isSnow ? 'christmas-red' : 'winter-snow';

  const totalPlayTime = games.reduce((sum, g) => sum + g.readSummaryStats().playTimeSeconds, 0);
  const totalAchievements = games.reduce(
    (sum, g) => sum + g.readSummaryStats().achievementsUnlocked,
    0,
  );
  const maxAchievements = games.reduce(
    (sum, g) => sum + g.readSummaryStats().achievementsTotal,
    0,
  );

  const achievementPct =
    selectedStats && selectedStats.achievementsTotal > 0
      ? Math.min(
          100,
          Math.round((selectedStats.achievementsUnlocked / selectedStats.achievementsTotal) * 100),
        )
      : 0;

  const launch = (id: string) => {
    coreAudio.ensureContext();
    coreAudio.playUiClick(720);
    onLaunchGame(id);
  };

  const selectGame = (id: string) => {
    coreAudio.ensureContext();
    coreAudio.playUiClick(580);
    setSelectedId(id);
    setViewMode('detail');
  };

  return (
    <div className="relative flex min-h-screen lg:h-screen flex-col bg-[var(--p-bg)] text-[var(--p-text)] lg:overflow-hidden transition-colors duration-200">
      {/* Subtle atmospheric snowfall layer */}
      <div className="pointer-events-none fixed inset-0 z-0 opacity-45">
        <SnowfallCanvas enabled={fxEnabled} theme={theme} />
      </div>

      {/* TOP UTILITY BAR (52px native client chrome) */}
      <header className="relative z-30 flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-[var(--p-border)] bg-[var(--p-surface)]/92 px-3.5 lg:px-5 backdrop-blur-md">
        {/* Left: Brand & View Switcher */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <SunMark className="h-7 w-7 shrink-0" theme={theme} />
            <div className="leading-none">
              <h1 className="font-display text-sm font-bold tracking-[0.14em] text-[var(--p-text-strong)]">
                SUN GAMES
              </h1>
              <span className="mt-0.5 block font-mono-num text-[10px] font-medium text-[var(--p-text-subtle)]">
                {activeThemeMeta.badgeText}
              </span>
            </div>
          </div>

          <div className="hidden sm:block h-4 w-px bg-[var(--p-border-strong)]" />

          {/* Detail / Grid Switcher */}
          <div
            className="flex items-center rounded-md bg-[var(--p-surface-2)] p-0.5"
            role="group"
            aria-label="Görünüm modu"
          >
            <button
              type="button"
              onClick={() => setViewMode('detail')}
              title="Oyun Detay Görünümü"
              className={`flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                viewMode === 'detail'
                  ? 'bg-[var(--p-surface-3)] text-[var(--p-text-strong)] shadow-xs'
                  : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Detay</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              title="Kütüphane Izgarası"
              className={`flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[var(--p-surface-3)] text-[var(--p-text-strong)] shadow-xs'
                  : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Izgara</span>
            </button>
          </div>
        </div>

        {/* Center: Subtle Integrated Announcement Strip */}
        {announcement && (
          <div
            role="status"
            className="hidden xl:flex max-w-md items-center gap-2 rounded-full bg-[var(--p-accent-soft)] px-3 py-1 text-xs font-medium text-[var(--p-text-strong)]"
          >
            <Megaphone className="h-3.5 w-3.5 shrink-0 text-[var(--p-accent-bright)]" />
            <span className="truncate">{announcement}</span>
            <button
              type="button"
              onClick={() => setAnnouncement(null)}
              aria-label="Duyuruyu kapat"
              className="rounded-full p-0.5 text-[var(--p-text-muted)] hover:bg-[var(--p-surface-3)] hover:text-[var(--p-text-strong)] transition cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {/* Right: Clean Social, Cloud, Audio, Theme & Account Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Multiplayer Hub */}
          <button
            type="button"
            onClick={() => {
              coreAudio.ensureContext();
              coreAudio.playUiClick(640);
              setMpHubInitialTab('rooms');
              setMpHubOpen(true);
            }}
            title="Çok Oyunculu Merkezi (Odalar, Sunucu Havuzu, Liderlik)"
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--p-surface-2)] hover:bg-[var(--p-surface-3)] px-2.5 text-xs font-medium text-[var(--p-text-strong)] transition cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />
            <span className="hidden sm:inline">Çok Oyunculu</span>
            {openRoomCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--p-accent)] px-1.5 py-0.25 font-mono-num text-[10px] font-bold text-[var(--p-accent-text)]">
                {openRoomCount}
              </span>
            )}
          </button>

          {/* Cross-Game Party Popover */}
          <PartyBar
            compact
            align="bottom-right"
            onOpenHubParty={() => {
              setMpHubInitialTab('party');
              setMpHubOpen(true);
            }}
          />

          {/* Cloud Save Status Indicator */}
          <div
            title="Supabase Bulut Kayıt Aktif — ilerlemelerin otomatik eşitleniyor."
            className="hidden md:inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-400"
          >
            <Cloud className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Bulut</span>
          </div>

          <div className="hidden sm:block h-4 w-px bg-[var(--p-border-strong)] mx-0.5" />

          {/* Snowfall FX Toggle */}
          <button
            type="button"
            onClick={() => setFxEnabled((v) => !v)}
            title={fxEnabled ? 'Kar efektini kapat' : 'Kar efektini aç'}
            aria-label={fxEnabled ? 'Kar efektini kapat' : 'Kar efektini aç'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition cursor-pointer ${
              fxEnabled
                ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]'
                : 'text-[var(--p-text-muted)] hover:bg-[var(--p-surface-2)] hover:text-[var(--p-text-strong)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
          </button>

          {/* Theme Switcher */}
          <button
            type="button"
            onClick={() => {
              coreAudio.ensureContext();
              coreAudio.playUiClick(nextTheme === 'winter-snow' ? 760 : 540);
              setTheme(nextTheme);
            }}
            title={isSnow ? 'Noel Kırmızı (Koyu) temaya geç' : 'Kar Beyazı (Açık) temaya geç'}
            aria-label={isSnow ? 'Noel Kırmızı temaya geç' : 'Kar Beyazı temaya geç'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--p-text-muted)] hover:bg-[var(--p-surface-2)] hover:text-[var(--p-text-strong)] transition cursor-pointer"
          >
            {isSnow ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>

          {/* Audio Mixer Popover */}
          <AudioPopover align="bottom-right" compact />

          {/* Account Button */}
          <button
            type="button"
            onClick={() => {
              coreAudio.ensureContext();
              coreAudio.playUiClick(620);
              setAccountOpen(true);
            }}
            title="Global Hesap & Profil"
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--p-surface-2)] hover:bg-[var(--p-surface-3)] px-2.5 text-xs font-medium text-[var(--p-text-strong)] transition cursor-pointer"
          >
            <User className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />
            <span className="hidden lg:inline">Hesap</span>
          </button>

          {/* Admin Panel Button */}
          <button
            type="button"
            onClick={() => {
              coreAudio.ensureContext();
              coreAudio.playUiClick(620);
              setAdminOpen(true);
            }}
            title="Yönetici Paneli"
            aria-label="Yönetici Paneli"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--p-text-muted)] hover:bg-[var(--p-surface-2)] hover:text-[var(--p-text-strong)] transition cursor-pointer"
          >
            <Shield className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Mobile / Medium Announcement Banner */}
      {announcement && (
        <div
          role="status"
          className="relative z-20 flex xl:hidden items-center justify-between gap-2 border-b border-[var(--p-border)] bg-[var(--p-accent-soft)] px-4 py-1.5 text-xs font-medium text-[var(--p-text-strong)]"
        >
          <span className="flex items-center gap-2 truncate">
            <Megaphone className="h-3.5 w-3.5 shrink-0 text-[var(--p-accent-bright)]" />
            <span className="truncate">{announcement}</span>
          </span>
          <button
            type="button"
            onClick={() => setAnnouncement(null)}
            aria-label="Duyuruyu kapat"
            className="rounded p-0.5 text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* MAIN WORKSPACE: SIDEBAR + STAGE */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* LEFT LIBRARY SIDEBAR (~260px) */}
        <aside className="flex w-full lg:w-[260px] shrink-0 flex-col border-b lg:border-b-0 lg:border-r border-[var(--p-border)] bg-[var(--p-surface)]/85 backdrop-blur-sm">
          {/* Compact Search + Single Genre Filter Dropdown */}
          <div className="flex items-center gap-1.5 px-3 pt-3 pb-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--p-text-subtle)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Kütüphanede ara..."
                aria-label="Kütüphanede ara"
                className="w-full rounded-md bg-[var(--p-input)] py-1.5 pl-8 pr-7 text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] border border-[var(--p-border)] outline-none transition focus:border-[var(--p-border-strong)]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--p-text-subtle)] hover:text-[var(--p-text-strong)] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Single Genre Dropdown Trigger */}
            <div className="relative" ref={genreMenuRef}>
              <button
                type="button"
                onClick={() => setGenreMenuOpen((v) => !v)}
                aria-expanded={genreMenuOpen}
                aria-haspopup="listbox"
                title={genreFilter === 'Tümü' ? 'Türe göre filtrele' : `Filtre: ${genreFilter}`}
                className={`inline-flex h-[30px] items-center gap-1 rounded-md px-2 text-[11px] font-medium transition cursor-pointer ${
                  genreFilter !== 'Tümü'
                    ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]'
                    : 'bg-[var(--p-surface-2)] text-[var(--p-text-muted)] hover:bg-[var(--p-surface-3)] hover:text-[var(--p-text-strong)]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <ChevronDown className={`h-3 w-3 transition-transform ${genreMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {genreMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Tür filtresi"
                  className="absolute right-0 top-full z-40 mt-1.5 w-52 rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface)] p-1.5 shadow-2xl shadow-black/50"
                >
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--p-text-subtle)]">
                    Tür Filtresi
                  </div>
                  {genres.map((g) => {
                    const active = genreFilter === g.name;
                    return (
                      <button
                        key={g.name}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setGenreFilter(g.name);
                          setGenreMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition cursor-pointer ${
                          active
                            ? 'bg-[var(--p-accent-soft)] font-semibold text-[var(--p-accent-bright)]'
                            : 'text-[var(--p-text)] hover:bg-[var(--p-surface-2)]'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          {active ? (
                            <Check className="h-3 w-3 shrink-0" />
                          ) : (
                            <span className="h-3 w-3 shrink-0" />
                          )}
                          <span className="truncate">{g.name}</span>
                        </span>
                        <span className="font-mono-num text-[10px] text-[var(--p-text-subtle)]">
                          {g.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Active Genre Chip (only shown when filtered) */}
          {genreFilter !== 'Tümü' && (
            <div className="flex items-center justify-between px-3 pb-1.5 text-[11px]">
              <span className="text-[var(--p-text-muted)]">
                Tür: <strong className="text-[var(--p-text-strong)]">{genreFilter}</strong>
              </span>
              <button
                type="button"
                onClick={() => setGenreFilter('Tümü')}
                className="text-[10px] font-medium text-[var(--p-accent-bright)] hover:underline cursor-pointer"
              >
                Temizle
              </button>
            </div>
          )}

          {/* Section Caption */}
          <div className="flex items-center justify-between px-4 pt-2 pb-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--p-text-subtle)]">
              Yüklü Oyunlar
            </span>
            <span className="font-mono-num text-[10px] text-[var(--p-text-subtle)]">
              {filteredGames.length}
            </span>
          </div>

          {/* Spacious, Borderless Game List */}
          <nav
            aria-label="Oyun kütüphanesi"
            className="launcher-scroll flex-1 overflow-y-auto px-2 pb-3 space-y-0.5 max-h-[260px] lg:max-h-none"
          >
            {filteredGames.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-[var(--p-text-muted)]">
                Eşleşen oyun bulunamadı.
              </div>
            ) : (
              filteredGames.map((game) => {
                const active = selectedGame?.id === game.id && viewMode === 'detail';
                const stats = game.readSummaryStats();
                return (
                  <button
                    key={game.id}
                    type="button"
                    onClick={() => selectGame(game.id)}
                    className={`group relative flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition cursor-pointer ${
                      active
                        ? 'bg-[var(--p-surface-2)] text-[var(--p-text-strong)]'
                        : 'text-[var(--p-text)] hover:bg-[var(--p-surface-2)]/65'
                    }`}
                  >
                    {/* Crisp left crimson accent bar for active selection */}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--p-accent)]"
                      />
                    )}

                    <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-md bg-[var(--p-surface-3)]">
                      {game.coverImage ? (
                        <img
                          src={game.coverImage}
                          alt=""
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Gamepad2 className="h-4 w-4 text-[var(--p-text-subtle)]" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div
                        className={`truncate text-[13px] leading-tight ${
                          active
                            ? 'font-semibold text-[var(--p-text-strong)]'
                            : 'font-medium text-[var(--p-text)] group-hover:text-[var(--p-text-strong)]'
                        }`}
                      >
                        {game.title}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[var(--p-text-subtle)]">
                        <span className="truncate">{game.genre}</span>
                        {stats.playTimeSeconds > 0 && (
                          <span className="shrink-0 font-mono-num text-[10px]">
                            {formatPlayTime(stats.playTimeSeconds)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </nav>

          {/* Minimal Single-Line Summary Footer */}
          <div className="flex items-center justify-between border-t border-[var(--p-border)] px-4 py-2.5 text-[11px] text-[var(--p-text-muted)]">
            <span className="inline-flex items-center gap-1.5" title="Toplam Oynama Süresi">
              <Clock className="h-3.5 w-3.5 text-[var(--p-text-subtle)]" />
              <span className="font-mono-num font-medium text-[var(--p-text-strong)]">
                {formatPlayTime(totalPlayTime)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5" title="Toplam Açılan Başarımlar">
              <Trophy className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />
              <span className="font-mono-num font-medium text-[var(--p-text-strong)]">
                {totalAchievements}
                <span className="text-[var(--p-text-subtle)]">/{maxAchievements}</span>
              </span>
            </span>
          </div>
        </aside>

        {/* RIGHT MAIN STAGE */}
        <main className="launcher-scroll relative flex min-w-0 flex-1 flex-col overflow-y-auto bg-[var(--p-bg)]">
          {smallScreen && (
            <div
              role="status"
              className="border-b border-[var(--p-border)] bg-[var(--p-surface-2)] px-4 py-2 text-xs text-[var(--p-text-muted)]"
            >
              Sun Games masaüstü PC için tasarlandı; küçük ekranlarda bazı oyun içi kontroller kısıtlı olabilir.
            </div>
          )}

          {viewMode === 'grid' ? (
            /* MODERN POSTER GRID VIEW */
            <div className="mx-auto w-full max-w-6xl px-6 py-7 lg:px-10 lg:py-9 space-y-6">
              <div className="flex items-end justify-between pb-2">
                <div>
                  <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--p-text-strong)]">
                    Kütüphane
                  </h2>
                  <p className="mt-1 text-xs text-[var(--p-text-muted)]">
                    Detayları görmek için kapağa, hemen başlamak için Oyna butonuna tıkla.
                  </p>
                </div>
                <span className="font-mono-num text-xs text-[var(--p-text-subtle)]">
                  {filteredGames.length} / {games.length} oyun
                </span>
              </div>

              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {filteredGames.map((game) => {
                  const stats = game.readSummaryStats();
                  return (
                    <article
                      key={game.id}
                      className="group relative flex flex-col overflow-hidden rounded-xl bg-[var(--p-surface)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-[var(--p-surface-2)] shadow-sm hover:shadow-xl hover:shadow-black/30"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => selectGame(game.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            selectGame(game.id);
                          }
                        }}
                        className="relative aspect-[16/10] w-full overflow-hidden bg-[#0a0c10] cursor-pointer"
                      >
                        {game.coverImage && (
                          <img
                            src={game.coverImage}
                            alt={game.title}
                            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                          />
                        )}
                        <div
                          className="absolute inset-0"
                          style={{
                            background:
                              'linear-gradient(180deg, rgba(10,12,16,0.12) 0%, rgba(10,12,16,0.28) 45%, rgba(10,12,16,0.92) 100%)',
                          }}
                        />

                        <div className="absolute left-3.5 top-3 flex items-center gap-2">
                          <span className="rounded-full bg-black/55 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-md">
                            {game.genre}
                          </span>
                        </div>
                        <span className="absolute right-3.5 top-3 font-mono-num text-[10px] font-medium text-white/75">
                          v{game.version}
                        </span>

                        {/* Bottom artwork title + quick play */}
                        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4">
                          <div className="min-w-0">
                            <h3 className="truncate font-display text-lg font-bold text-white leading-tight">
                              {game.title}
                            </h3>
                            <p className="mt-0.5 truncate text-xs text-white/70">{game.subtitle}</p>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              launch(game.id);
                            }}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--p-accent)] hover:bg-[var(--p-accent-hover)] px-3.5 py-2 text-xs font-bold tracking-wide text-[var(--p-accent-text)] shadow-lg transition cursor-pointer"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            OYNA
                          </button>
                        </div>
                      </div>

                      {/* Clean low-noise metadata bar */}
                      <div className="flex items-center justify-between px-4 py-2.5 text-[11px] text-[var(--p-text-muted)]">
                        <span className="inline-flex items-center gap-1.5 font-mono-num">
                          <Clock className="h-3 w-3 text-[var(--p-text-subtle)]" />
                          {formatPlayTime(stats.playTimeSeconds)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            coreAudio.ensureContext();
                            coreAudio.playUiClick(620);
                            setAchievementsGame(game);
                          }}
                          className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 font-mono-num text-[var(--p-text-muted)] hover:bg-[var(--p-surface-3)] hover:text-[var(--p-text-strong)] transition cursor-pointer"
                          title={`${game.title} başarımlarını gör`}
                        >
                          <Trophy className="h-3 w-3 text-[var(--p-accent-bright)]" />
                          {stats.achievementsUnlocked}/{stats.achievementsTotal}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : (
            /* CINEMATIC DETAIL VIEW */
            selectedGame &&
            selectedStats && (
              <div className="flex flex-1 flex-col">
                {/* FULL-BLEED CINEMATIC HERO (~52-55% viewport height, seamless fade to --p-bg) */}
                <section className="relative flex min-h-[380px] lg:min-h-[455px] flex-col justify-end overflow-hidden">
                  {selectedGame.coverImage && (
                    <>
                      <img
                        key={selectedGame.id}
                        src={selectedGame.coverImage}
                        alt={selectedGame.title}
                        className="absolute inset-0 h-full w-full object-cover object-center scale-[1.01]"
                      />
                      {/* Directional vignette for razor-sharp typography */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0"
                        style={{
                          background: isSnow
                            ? 'linear-gradient(90deg, rgba(11,17,32,0.88) 0%, rgba(11,17,32,0.58) 48%, rgba(11,17,32,0.14) 100%)'
                            : 'linear-gradient(90deg, rgba(10,12,16,0.92) 0%, rgba(10,12,16,0.58) 46%, rgba(10,12,16,0.16) 100%)',
                        }}
                      />
                      {/* Multi-stop seamless vertical melt into --p-bg (ZERO hard bottom seam) */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0"
                        style={{
                          background: isSnow
                            ? 'linear-gradient(180deg, rgba(11,17,32,0.10) 0%, rgba(11,17,32,0.22) 44%, rgba(15,23,42,0.68) 74%, rgba(243,246,250,0.88) 91%, var(--p-bg) 100%)'
                            : 'linear-gradient(180deg, rgba(10,12,16,0.15) 0%, rgba(10,12,16,0.28) 42%, rgba(10,12,16,0.78) 76%, var(--p-bg) 100%)',
                        }}
                      />
                    </>
                  )}

                  {/* Whisper-soft crimson ambient glow behind focal CTA */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-16 left-0 h-56 w-[460px] opacity-65"
                    style={{
                      background:
                        'radial-gradient(ellipse 65% 65% at 24% 80%, var(--p-accent-glow), transparent 72%)',
                    }}
                  />

                  <div className="relative z-10 max-w-5xl px-6 pb-8 pt-24 lg:px-10 lg:pb-10">
                    {/* Eyebrow metadata */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/80">
                      <span
                        className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--p-accent)]"
                        style={{ boxShadow: '0 0 10px var(--p-accent)' }}
                      />
                      <span>{selectedGame.genre}</span>
                      <span className="text-white/35">/</span>
                      <span className="font-mono-num text-white/70">v{selectedGame.version}</span>
                      {selectedStats.lastPlayedAt && (
                        <>
                          <span className="text-white/35">/</span>
                          <span className="normal-case tracking-normal text-white/65">
                            Son oynama:{' '}
                            {new Date(selectedStats.lastPlayedAt).toLocaleDateString('tr-TR', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Hero Title */}
                    <h2
                      className="mt-2.5 font-display text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.03] text-white"
                      style={{ textShadow: '0 6px 28px rgba(0, 0, 0, 0.55)' }}
                    >
                      {selectedGame.title}
                    </h2>
                    <p
                      className="mt-2 max-w-2xl text-sm sm:text-[15px] font-medium text-white/80"
                      style={{ textShadow: '0 2px 12px rgba(0, 0, 0, 0.55)' }}
                    >
                      {selectedGame.subtitle}
                    </p>

                    {/* Primary Action & Borderless Typographic Metrics Bar */}
                    <div className="mt-7 flex flex-wrap items-center gap-x-8 gap-y-4">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => launch(selectedGame.id)}
                          className="inline-flex items-center gap-2.5 rounded-lg bg-[var(--p-accent)] hover:bg-[var(--p-accent-hover)] px-9 py-3.5 text-sm font-bold tracking-[0.08em] text-[var(--p-accent-text)] transition active:scale-[0.985] cursor-pointer"
                          style={{ boxShadow: '0 10px 30px -6px var(--p-accent-glow)' }}
                        >
                          <Play className="h-4 w-4 fill-current" />
                          OYNA
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            coreAudio.ensureContext();
                            coreAudio.playUiClick(620);
                            setAchievementsGame(selectedGame);
                          }}
                          className={`inline-flex items-center gap-2 rounded-lg px-4 py-3.5 text-xs font-semibold backdrop-blur-md transition cursor-pointer ${
                            isSnow
                              ? 'bg-slate-900/75 text-white hover:bg-slate-900/90'
                              : 'bg-white/10 text-white hover:bg-white/16'
                          }`}
                        >
                          <Trophy className="h-4 w-4 text-[var(--p-accent-bright)]" />
                          <span>Başarımlar</span>
                        </button>
                      </div>

                      {/* Borderless Typographic Metrics with Hairline Dividers */}
                      <div
                        className={`flex flex-wrap items-center gap-x-6 gap-y-2 ${
                          isSnow ? 'text-[var(--p-text-strong)]' : 'text-white'
                        }`}
                      >
                        <div>
                          <div
                            className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${
                              isSnow ? 'text-slate-700' : 'text-white/55'
                            }`}
                          >
                            {selectedStats.bestScoreLabel}
                          </div>
                          <div className="mt-0.5 font-mono-num text-[15px] font-semibold">
                            {selectedStats.bestScoreValue}
                          </div>
                        </div>

                        <div
                          aria-hidden="true"
                          className={`h-7 w-px ${isSnow ? 'bg-slate-900/15' : 'bg-white/15'}`}
                        />

                        <div>
                          <div
                            className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${
                              isSnow ? 'text-slate-700' : 'text-white/55'
                            }`}
                          >
                            Oynama Süresi
                          </div>
                          <div className="mt-0.5 font-mono-num text-[15px] font-semibold">
                            {formatPlayTime(selectedStats.playTimeSeconds)}
                          </div>
                        </div>

                        <div
                          aria-hidden="true"
                          className={`h-7 w-px ${isSnow ? 'bg-slate-900/15' : 'bg-white/15'}`}
                        />

                        <div>
                          <div
                            className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${
                              isSnow ? 'text-slate-700' : 'text-white/55'
                            }`}
                          >
                            Başarımlar
                          </div>
                          <div className="mt-0.5 font-mono-num text-[15px] font-semibold">
                            {selectedStats.achievementsUnlocked}
                            <span className={isSnow ? 'text-slate-500' : 'text-white/45'}>
                              {' '}
                              / {selectedStats.achievementsTotal}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* CLEAN UNDERLINE SUB-NAVIGATION TABS */}
                <div className="border-b border-[var(--p-border)] px-6 lg:px-10">
                  <div className="flex items-center gap-6" role="tablist" aria-label="Oyun detay sekmeleri">
                    {(
                      [
                        { id: 'overview', label: 'Genel Bakış' },
                        {
                          id: 'achievements',
                          label: `Başarımlar (${selectedStats.achievementsUnlocked}/${selectedStats.achievementsTotal})`,
                        },
                        { id: 'controls', label: 'Kontroller' },
                      ] as const
                    ).map((tab) => {
                      const active = detailTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            coreAudio.ensureContext();
                            coreAudio.playUiClick(540);
                            setDetailTab(tab.id);
                          }}
                          className={`relative py-3 text-xs font-semibold tracking-wide transition cursor-pointer ${
                            active
                              ? 'text-[var(--p-text-strong)]'
                              : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                          }`}
                        >
                          {tab.label}
                          {active && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--p-accent)]"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* BREATHABLE, BORDERLESS TAB CONTENT */}
                <section className="flex-1 px-6 py-7 lg:px-10 lg:py-8">
                  {detailTab === 'overview' && (
                    <div className="grid max-w-6xl grid-cols-1 gap-10 lg:grid-cols-12">
                      {/* Left Editorial Column */}
                      <div className="space-y-8 lg:col-span-7">
                        <div>
                          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--p-text-subtle)]">
                            Hakkında
                          </h3>
                          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--p-text)]">
                            {selectedGame.description}
                          </p>
                        </div>

                        <div>
                          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--p-text-subtle)]">
                            Öne Çıkanlar
                          </h3>
                          <ul className="mt-3.5 space-y-3">
                            {selectedGame.highlights.map((item, idx) => {
                              const Icon = HIGHLIGHT_ICONS[idx % HIGHLIGHT_ICONS.length];
                              return (
                                <li
                                  key={item}
                                  className="flex items-start gap-3 text-sm leading-relaxed text-[var(--p-text)]"
                                >
                                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--p-accent-bright)]" />
                                  <span>{item}</span>
                                </li>
                              );
                            })}
                          </ul>
                        </div>

                        {/* Subtle Minimal Tags */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {selectedGame.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-[var(--p-surface-2)] px-3 py-1 text-[11px] font-medium text-[var(--p-text-muted)]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Right Progress & Quick Controls Column (separated by single subtle hairline on desktop) */}
                      <div className="space-y-8 lg:col-span-5 lg:border-l lg:border-[var(--p-border)] lg:pl-8">
                        {/* Compact Sleek Achievement Progress */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--p-text-subtle)]">
                              Başarım İlerlemesi
                            </h3>
                            <span className="font-mono-num text-xs font-semibold text-[var(--p-text-strong)]">
                              {achievementPct}%
                            </span>
                          </div>

                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--p-surface-3)]">
                            <div
                              className="h-full rounded-full bg-[var(--p-accent)] transition-all duration-500"
                              style={{ width: `${achievementPct}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between text-xs text-[var(--p-text-muted)]">
                            <span className="font-mono-num">
                              {selectedStats.achievementsUnlocked} / {selectedStats.achievementsTotal} başarım açıldı
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                coreAudio.ensureContext();
                                coreAudio.playUiClick(620);
                                setAchievementsGame(selectedGame);
                              }}
                              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[var(--p-accent-bright)] hover:underline cursor-pointer"
                            >
                              Tümünü Gör
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Quick Controls Keycap Preview */}
                        <div className="space-y-3.5">
                          <div className="flex items-center justify-between">
                            <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--p-text-subtle)]">
                              <Keyboard className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />
                              Hızlı Kontroller
                            </h3>
                            {parsedControls.length > 6 && (
                              <button
                                type="button"
                                onClick={() => setDetailTab('controls')}
                                className="text-xs font-medium text-[var(--p-accent-bright)] hover:underline cursor-pointer"
                              >
                                Tümü ({parsedControls.length})
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
                            {parsedControls.slice(0, 6).map((binding, idx) => (
                              <div
                                key={`${binding.action}-${idx}`}
                                className="flex items-center justify-between gap-3 py-1"
                              >
                                <span className="text-xs text-[var(--p-text-muted)] truncate">
                                  {binding.action}
                                </span>
                                {binding.keys.length > 0 && (
                                  <span className="flex shrink-0 items-center gap-1">
                                    {binding.keys.map((k, ki) => (
                                      <span key={`${k}-${ki}`} className="inline-flex items-center gap-1">
                                        {ki > 0 && (
                                          <span className="text-[10px] text-[var(--p-text-subtle)]">/</span>
                                        )}
                                        <kbd className="kbd-key">{k}</kbd>
                                      </span>
                                    ))}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {detailTab === 'achievements' && (
                    <div className="max-w-4xl space-y-6">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1">
                          <h3 className="font-display text-lg font-bold text-[var(--p-text-strong)]">
                            {selectedGame.title} Başarımları
                          </h3>
                          <p className="text-xs text-[var(--p-text-muted)]">
                            <span className="font-mono-num font-semibold text-[var(--p-text-strong)]">
                              {selectedStats.achievementsUnlocked}/{selectedStats.achievementsTotal}
                            </span>{' '}
                            başarım açıldı ({achievementPct}%)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAchievementsGame(selectedGame)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--p-surface-2)] hover:bg-[var(--p-surface-3)] px-3.5 py-2 text-xs font-semibold text-[var(--p-text-strong)] transition cursor-pointer"
                        >
                          <Trophy className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />
                          Tam Pencere Görünümü
                        </button>
                      </div>

                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--p-surface-3)]">
                        <div
                          className="h-full rounded-full bg-[var(--p-accent)] transition-all duration-500"
                          style={{ width: `${achievementPct}%` }}
                        />
                      </div>

                      <div className="divide-y divide-[var(--p-border)]">
                        {selectedAchievements.map((ach) => (
                          <div
                            key={ach.id}
                            className="flex items-start justify-between gap-4 py-3.5"
                          >
                            <div className="flex items-start gap-3">
                              {ach.unlocked ? (
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                              ) : (
                                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--p-text-subtle)]" />
                              )}
                              <div>
                                <div
                                  className={`text-sm font-semibold ${
                                    ach.unlocked
                                      ? 'text-[var(--p-text-strong)]'
                                      : 'text-[var(--p-text-muted)]'
                                  }`}
                                >
                                  {ach.name}
                                </div>
                                <p className="mt-0.5 text-xs text-[var(--p-text-subtle)]">
                                  {ach.description}
                                </p>
                              </div>
                            </div>
                            {ach.rewardText && (
                              <span className="shrink-0 rounded-full bg-[var(--p-surface-2)] px-2.5 py-0.5 font-mono-num text-[10px] font-medium text-[var(--p-text-muted)]">
                                {ach.rewardText}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {detailTab === 'controls' && (
                    <div className="max-w-4xl space-y-5">
                      <div>
                        <h3 className="font-display text-lg font-bold text-[var(--p-text-strong)]">
                          Klavye &amp; Fare Kontrolleri
                        </h3>
                        <p className="mt-1 text-xs text-[var(--p-text-muted)]">
                          {selectedGame.title} için tüm temel tuş atamaları.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-x-10 gap-y-1 sm:grid-cols-2">
                        {parsedControls.map((binding, idx) => (
                          <div
                            key={`${binding.action}-${idx}`}
                            className="flex items-center justify-between gap-4 border-b border-[var(--p-border)] py-3"
                          >
                            <span className="text-sm text-[var(--p-text)]">{binding.action}</span>
                            {binding.keys.length > 0 ? (
                              <span className="flex shrink-0 items-center gap-1.5">
                                {binding.keys.map((k, ki) => (
                                  <span key={`${k}-${ki}`} className="inline-flex items-center gap-1.5">
                                    {ki > 0 && (
                                      <span className="text-[11px] text-[var(--p-text-subtle)]">/</span>
                                    )}
                                    <kbd className="kbd-key">{k}</kbd>
                                  </span>
                                ))}
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-[var(--p-text-subtle)]">
                                Eylem
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              </div>
            )
          )}
        </main>
      </div>

      {/* MODALS */}
      {adminOpen && (
        <AdminPanelModal
          onClose={() => setAdminOpen(false)}
          onAnnouncementChange={setAnnouncement}
        />
      )}
      {accountOpen && <GlobalAccountModal onClose={() => setAccountOpen(false)} />}
      {mpHubOpen && (
        <MultiplayerHubModal
          initialTab={mpHubInitialTab}
          onJoinGame={(id) => launch(id)}
          onClose={() => setMpHubOpen(false)}
        />
      )}
      {achievementsGame && (
        <GameAchievementsModal
          game={achievementsGame}
          onClose={() => setAchievementsGame(null)}
        />
      )}
    </div>
  );
}
