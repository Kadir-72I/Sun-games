import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Globe,
  HardDrive,
  Keyboard,
  LayoutGrid,
  List,
  Play,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type { GameManifest } from '../engine/types';
import { formatPlayTime } from '../engine/math';
import { coreAudio } from '../engine/audio';
import { buildApiUrl } from '../engine/mpUtils';
import { AudioPopover } from './AudioPopover';
import { BackupModal } from './BackupModal';
import { DoomsdaySmokeCanvas } from './DoomsdaySmokeCanvas';
import { GameAchievementsModal } from './GameAchievementsModal';
import { MultiplayerHubModal } from './MultiplayerHubModal';
import { PartyBar } from './PartyBar';
import { PORTAL_THEMES, usePortalTheme, type PortalThemeId } from './portalTheme';

interface SunGamesPortalProps {
  games: GameManifest[];
  onLaunchGame: (gameId: string) => void;
}

/** Stylized Avengers: Doomsday Sun Games mark — Latveria steel mask (Emerald or God Emperor White-Gold) */
export function SunMark({
  className = 'w-6 h-6',
  theme = 'doomsday-emerald',
}: {
  className?: string;
  theme?: PortalThemeId;
}) {
  const isGold = theme === 'doomsday-god-emperor';
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        width="28"
        height="28"
        rx="6"
        fill={isGold ? '#fcf8ee' : '#07110c'}
        stroke={isGold ? '#d4a017' : '#1f4232'}
        strokeWidth="1.25"
      />
      {/* Subtle arcane halo */}
      <circle
        cx="14"
        cy="14"
        r="10.2"
        stroke={isGold ? '#c99414' : '#10b981'}
        strokeOpacity={isGold ? '0.55' : '0.45'}
        strokeWidth="1"
        strokeDasharray="3 2.5"
      />
      {/* Metallic Doom mask silhouette */}
      <path
        d="M8.5 7.5L14 5.2L19.5 7.5L20.4 15.2L17.4 21.5L14 23L10.6 21.5L7.6 15.2L8.5 7.5Z"
        fill={isGold ? '#f5ecd4' : '#13211b'}
        stroke={isGold ? '#b8860b' : '#6ee7b7'}
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      {/* Glowing eye slits */}
      <path d="M10.2 12.6L13 13.5L10.5 14.3Z" fill={isGold ? '#eab308' : '#4ade80'} />
      <path d="M17.8 12.6L15 13.5L17.5 14.3Z" fill={isGold ? '#eab308' : '#4ade80'} />
      {/* Jaw grille */}
      <path
        d="M11.6 17.4H16.4M12.3 19.4H15.7"
        stroke={isGold ? '#a16207' : '#86efac'}
        strokeOpacity={isGold ? '0.8' : '0.7'}
        strokeWidth="1.15"
        strokeLinecap="square"
      />
    </svg>
  );
}

export function SunGamesPortal({ games, onLaunchGame }: SunGamesPortalProps) {
  const [theme, setTheme] = usePortalTheme();
  const isGold = theme === 'doomsday-god-emperor';
  const [backupOpen, setBackupOpen] = useState(false);
  const [mpHubOpen, setMpHubOpen] = useState(false);
  const [mpHubInitialTab, setMpHubInitialTab] = useState<'rooms' | 'tunnel' | 'party' | 'leaderboard'>('rooms');
  const [openRoomCount, setOpenRoomCount] = useState(0);
  const [achievementsGame, setAchievementsGame] = useState<GameManifest | null>(null);
  const [viewMode, setViewMode] = useState<'detail' | 'grid'>('detail');
  const [query, setQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('Tümü');
  const [smallScreen, setSmallScreen] = useState(false);
  const [fxEnabled, setFxEnabled] = useState(true);
  const [, setRefreshTick] = useState(0);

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
    pollRooms();
    const t = window.setInterval(pollRooms, 6000);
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

  const genres = useMemo(() => ['Tümü', ...new Set(games.map((g) => g.genre))], [games]);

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
  const activeThemeMeta = PORTAL_THEMES.find((t) => t.id === theme) ?? PORTAL_THEMES[0];

  const totalPlayTime = games.reduce((sum, g) => sum + g.readSummaryStats().playTimeSeconds, 0);
  const totalAchievements = games.reduce(
    (sum, g) => sum + g.readSummaryStats().achievementsUnlocked,
    0,
  );
  const maxAchievements = games.reduce(
    (sum, g) => sum + g.readSummaryStats().achievementsTotal,
    0,
  );

  const launch = (id: string) => {
    coreAudio.ensureContext();
    coreAudio.playUiClick(720);
    onLaunchGame(id);
  };

  return (
    <div className="relative flex min-h-screen lg:h-screen flex-col lg:flex-row bg-[var(--p-bg)] text-[var(--p-text)] lg:overflow-hidden transition-colors duration-200">
      <DoomsdaySmokeCanvas enabled={fxEnabled} theme={theme} />

      {/* LEFT LIBRARY SIDEBAR */}
      <aside className="relative z-10 flex w-full lg:w-[278px] shrink-0 flex-col border-b lg:border-b-0 lg:border-r border-[var(--p-border)] bg-[var(--p-surface)] transition-colors duration-200">
        {/* Brand Header */}
        <div className="flex h-14 items-center justify-between border-b border-[var(--p-border)] px-4">
          <div className="flex items-center gap-2.5">
            <SunMark className="w-7 h-7 shrink-0" theme={theme} />
            <div className="leading-none">
              <h1 className="font-display text-sm font-bold tracking-[0.14em] text-[var(--p-text-strong)]">
                SUN GAMES
              </h1>
              <span className="mt-0.5 block font-mono-num text-[10px] font-semibold text-[var(--p-accent-bright)]">
                {activeThemeMeta.badgeText} • {games.length} OYUN
              </span>
            </div>
          </div>

          {/* Detail / Poster Grid Switcher */}
          <div
            className="flex items-center rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] p-0.5"
            role="group"
            aria-label="Görünüm modu"
          >
            <button
              type="button"
              onClick={() => setViewMode('detail')}
              title="Oyun Detay Görünümü"
              className={`rounded p-1.5 transition cursor-pointer ${
                viewMode === 'detail'
                  ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]'
                  : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              title="Poster Izgarası"
              className={`rounded p-1.5 transition cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]'
                  : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Search + Genre Filter */}
        <div className="space-y-2.5 border-b border-[var(--p-border)] p-3">
          <label className="flex items-center gap-2 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 focus-within:border-[var(--p-accent)]">
            <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--p-text-subtle)]" />
            <span className="sr-only">Oyun ara</span>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Kütüphanede ara..."
              className="min-w-0 flex-1 bg-transparent text-xs text-[var(--p-text)] placeholder:text-[var(--p-text-subtle)] outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Aramayı temizle"
                className="text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </label>

          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Oyun türleri">
            {genres.map((genre) => {
              const active = genreFilter === genre;
              return (
                <button
                  key={genre}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setGenreFilter(genre)}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                    active
                      ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)] font-semibold'
                      : 'bg-[var(--p-surface-3)] text-[var(--p-text-muted)] hover:bg-[var(--p-surface-hover)] hover:text-[var(--p-text-strong)]'
                  }`}
                >
                  {genre}
                </button>
              );
            })}
          </div>
        </div>

        {/* Game List */}
        <nav
          aria-label="Oyun listesi"
          className="flex-1 overflow-y-auto p-2 space-y-1 max-h-[260px] lg:max-h-none"
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--p-text-subtle)]">
            Yüklü Oyunlar ({filteredGames.length})
          </div>

          {filteredGames.length === 0 ? (
            <div className="rounded-md border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4 text-center text-xs text-[var(--p-text-muted)]">
              Eşleşen oyun bulunamadı.
            </div>
          ) : (
            filteredGames.map((game) => {
              const stats = game.readSummaryStats();
              const isSelected = viewMode === 'detail' && selectedGame?.id === game.id;
              return (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => {
                    coreAudio.ensureContext();
                    coreAudio.playUiHover();
                    setSelectedId(game.id);
                    if (viewMode === 'grid') setViewMode('detail');
                  }}
                  onDoubleClick={() => launch(game.id)}
                  className={`group relative flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--p-accent-soft)] text-[var(--p-text-strong)] ring-1 ring-inset ring-[var(--p-accent-border)]'
                      : 'text-[var(--p-text-muted)] hover:bg-[var(--p-surface-hover)] hover:text-[var(--p-text-strong)]'
                  }`}
                >
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[var(--p-accent)] transition-opacity"
                    style={{ opacity: isSelected ? 1 : 0 }}
                  />

                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded border border-[var(--p-border-strong)] bg-[var(--p-surface-2)]">
                    {game.coverImage ? (
                      <img
                        src={game.coverImage}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full bg-[var(--p-accent-soft)]" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold leading-tight text-[var(--p-text-strong)]">
                      {game.title}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[var(--p-text-muted)]">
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

        {/* Bottom Utility Footer */}
        <div className="border-t border-[var(--p-border)] bg-[var(--p-footer)] p-3 space-y-2">
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-md border border-[var(--p-border)] bg-[var(--p-surface-2)] px-2.5 py-1.5">
              <div className="flex items-center gap-1 text-[10px] text-[var(--p-text-muted)]">
                <Clock className="h-3 w-3 text-[var(--p-accent-bright)]" />
                Toplam Süre
              </div>
              <div className="mt-0.5 font-mono-num text-xs font-semibold text-[var(--p-text-strong)]">
                {formatPlayTime(totalPlayTime)}
              </div>
            </div>
            <div className="rounded-md border border-[var(--p-border)] bg-[var(--p-surface-2)] px-2.5 py-1.5">
              <div className="flex items-center gap-1 text-[10px] text-[var(--p-text-muted)]">
                <Trophy className="h-3 w-3 text-[var(--p-accent-bright)]" />
                Başarımlar
              </div>
              <div className="mt-0.5 font-mono-num text-xs font-semibold text-[var(--p-text-strong)]">
                {totalAchievements} / {maxAchievements}
              </div>
            </div>
          </div>

          {/* Selectable Doomsday Theme Switcher */}
          <div
            className="grid grid-cols-2 gap-1 rounded-md border border-[var(--p-border)] bg-[var(--p-input)] p-1"
            role="group"
            aria-label="Doomsday tema seçici"
          >
            {PORTAL_THEMES.map((t) => {
              const active = theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    coreAudio.ensureContext();
                    coreAudio.playUiClick(t.id === 'doomsday-god-emperor' ? 760 : 540);
                    setTheme(t.id);
                  }}
                  title={`${t.name} (${t.subtitle}) temasını uygula`}
                  className={`flex items-center justify-center gap-1.5 rounded px-2 py-1 text-[10px] font-bold transition cursor-pointer ${
                    active
                      ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)] shadow-sm'
                      : 'text-[var(--p-text-muted)] hover:bg-[var(--p-surface-hover)] hover:text-[var(--p-text-strong)]'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border"
                    style={{
                      background: `linear-gradient(135deg, ${t.swatchBg} 50%, ${t.swatchAccent} 50%)`,
                      borderColor: active ? 'currentColor' : 'rgba(128,128,128,0.45)',
                    }}
                  />
                  <span className="truncate">{t.name}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                coreAudio.ensureContext();
                coreAudio.playUiClick(640);
                setMpHubInitialTab('rooms');
                setMpHubOpen(true);
              }}
              className="flex flex-1 items-center justify-between rounded-md border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--p-text-strong)] transition hover:brightness-105 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--p-accent-bright)]" />
                Çok Oyunculu
              </span>
              {openRoomCount > 0 && (
                <span className="rounded-full bg-[var(--p-accent)] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[var(--p-accent-text)]">
                  {openRoomCount}
                </span>
              )}
            </button>
            <PartyBar compact align="top-right" onOpenHubParty={() => { setMpHubInitialTab('party'); setMpHubOpen(true); }} />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                coreAudio.ensureContext();
                coreAudio.playUiClick(600);
                setBackupOpen(true);
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] px-2.5 py-1.5 text-xs font-medium text-[var(--p-text)] transition hover:border-[var(--p-accent-border)] hover:bg-[var(--p-surface-hover)] cursor-pointer"
            >
              <HardDrive className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />
              Yedek
            </button>
            <button
              type="button"
              onClick={() => setFxEnabled((v) => !v)}
              title={fxEnabled ? 'Büyü dumanı efektlerini duraklat' : 'Büyü dumanı efektlerini aç'}
              aria-label={fxEnabled ? 'Büyü dumanı efektlerini duraklat' : 'Büyü dumanı efektlerini aç'}
              className={`rounded-md border px-2 py-1.5 text-xs transition cursor-pointer ${
                fxEnabled
                  ? 'border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]'
                  : 'border-[var(--p-border-strong)] bg-[var(--p-surface-3)] text-[var(--p-text-muted)]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
            </button>
            <AudioPopover align="top-right" compact />
          </div>
        </div>
      </aside>

      {/* RIGHT MAIN STAGE */}
      <main className="relative z-10 flex min-w-0 flex-1 flex-col overflow-y-auto bg-[var(--p-bg)] transition-colors duration-200">
        {smallScreen && (
          <div
            role="status"
            className="border-b border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] px-4 py-2 text-xs text-[var(--p-text-strong)]"
          >
            Sun Games masaüstü PC için tasarlandı; küçük ekranlarda bazı oyun içi kontroller kısıtlı olabilir.
          </div>
        )}

        {viewMode === 'grid' ? (
          /* POSTER GRID VIEW */
          <div className="mx-auto w-full max-w-6xl p-6 lg:p-8 space-y-6">
            <div className="flex items-end justify-between border-b border-[var(--p-border)] pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--p-text-strong)]">
                  Tüm Oyunlar
                </h2>
                <p className="mt-0.5 text-xs text-[var(--p-text-muted)]">
                  Başlatmak için bir oyuna tıkla veya detay ekranına geç.
                </p>
              </div>
              <span className="font-mono-num text-xs text-[var(--p-text-muted)]">
                {filteredGames.length} / {games.length} gösteriliyor
              </span>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {filteredGames.map((game) => {
                const stats = game.readSummaryStats();
                return (
                  <article
                    key={game.id}
                    className="group flex flex-col overflow-hidden rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] transition hover:border-[var(--p-accent-border)] hover:shadow-lg"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setSelectedId(game.id);
                        setViewMode('detail');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedId(game.id);
                          setViewMode('detail');
                        }
                      }}
                      className="relative aspect-[16/10] w-full overflow-hidden bg-[#141008] cursor-pointer"
                    >
                      {game.coverImage && (
                        <img
                          src={game.coverImage}
                          alt={game.title}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      )}
                      <div
                        className="absolute inset-0"
                        style={{
                          background: isGold
                            ? 'linear-gradient(to top, rgba(24,18,8,0.85), rgba(184,134,11,0.12), rgba(0,0,0,0.22))'
                            : 'linear-gradient(to top, #0a110e, rgba(6,78,59,0.16), rgba(0,0,0,0.3))',
                        }}
                      />
                      <div className="absolute left-3 top-3 flex items-center gap-1.5">
                        <span
                          className="rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border"
                          style={{
                            backgroundColor: isGold ? 'rgba(250,247,239,0.92)' : 'rgba(5,9,7,0.85)',
                            color: isGold ? '#7c5806' : '#a7f3d0',
                            borderColor: isGold ? 'rgba(184,134,11,0.5)' : 'rgba(16,185,129,0.35)',
                          }}
                        >
                          {game.genre}
                        </span>
                      </div>
                      <span className="absolute right-3 top-3 rounded bg-black/65 px-1.5 py-0.5 font-mono-num text-[10px] text-white/90">
                        v{game.version}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div>
                        <h3 className="font-display text-lg font-bold text-[var(--p-text-strong)] leading-snug">
                          {game.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-[var(--p-text-muted)]">{game.subtitle}</p>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--p-border)] pt-3">
                        <div className="flex items-center gap-3 font-mono-num text-[11px] text-[var(--p-text-muted)]">
                          <span>{formatPlayTime(stats.playTimeSeconds)}</span>
                          <button
                            type="button"
                            onClick={() => {
                              coreAudio.ensureContext();
                              coreAudio.playUiClick(620);
                              setAchievementsGame(game);
                            }}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] hover:text-[var(--p-accent-bright)] transition cursor-pointer"
                            title={`${game.title} başarımlarını gör`}
                          >
                            <Trophy className="h-3 w-3 text-[var(--p-accent-bright)]" />
                            {stats.achievementsUnlocked}/{stats.achievementsTotal}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => launch(game.id)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--p-accent)] text-[var(--p-accent-text)] px-3.5 py-1.5 text-xs font-extrabold tracking-wide transition hover:brightness-110 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          OYNA
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
          /* DETAIL STAGE */
          selectedGame &&
          selectedStats && (
            <div className="flex flex-1 flex-col">
              {/* Full-bleed Cover Artwork Stage */}
              <section className="relative flex min-h-[330px] lg:min-h-[400px] max-h-[470px] flex-col justify-end overflow-hidden border-b border-[var(--p-border)] bg-[#0a110e]">
                {selectedGame.coverImage && (
                  <>
                    <img
                      key={selectedGame.id}
                      src={selectedGame.coverImage}
                      alt={selectedGame.title}
                      className="absolute inset-0 h-full w-full object-cover object-center"
                    />
                    <div
                      className="absolute inset-0"
                      style={{
                        background: isGold
                          ? 'linear-gradient(to right, rgba(24,18,8,0.92), rgba(28,21,10,0.72), rgba(24,18,8,0.2))'
                          : 'linear-gradient(to right, #050807, rgba(5,10,8,0.76), rgba(5,8,7,0.2))',
                      }}
                    />
                    <div
                      className="absolute inset-0"
                      style={{
                        background: isGold
                          ? 'linear-gradient(to top, rgba(24,18,8,0.9), rgba(146,100,14,0.22), transparent)'
                          : 'linear-gradient(to top, #050807, rgba(6,18,12,0.35), transparent)',
                      }}
                    />
                  </>
                )}

                {/* Subtle Drifting Arcane Mist along bottom hero rim */}
                <div
                  aria-hidden="true"
                  data-paused={!fxEnabled ? 'true' : undefined}
                  className="doom-ambient-mist pointer-events-none absolute -inset-x-10 -bottom-10 h-56"
                  style={{
                    background: isGold
                      ? 'radial-gradient(ellipse 60% 75% at 22% 100%, rgba(217,164,38,0.36), transparent 70%), radial-gradient(ellipse 50% 65% at 75% 100%, rgba(245,208,96,0.28), transparent 72%)'
                      : 'radial-gradient(ellipse 60% 75% at 22% 100%, rgba(16,185,129,0.28), transparent 70%), radial-gradient(ellipse 50% 65% at 75% 100%, rgba(5,150,105,0.22), transparent 72%)',
                  }}
                />

                <div className="relative z-10 max-w-4xl px-6 py-7 lg:px-10 lg:py-9">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/85">
                    <span
                      className="inline-block h-2 w-2 rounded-xs"
                      style={{
                        backgroundColor: isGold ? '#facc15' : '#34d399',
                        boxShadow: isGold ? '0 0 8px rgba(250,204,21,0.9)' : '0 0 8px rgba(52,211,153,0.85)',
                      }}
                    />
                    <span>{selectedGame.genre}</span>
                    <span className="text-white/40">/</span>
                    <span className="font-mono-num text-white/75">v{selectedGame.version}</span>
                    {selectedStats.lastPlayedAt && (
                      <>
                        <span className="text-white/40">/</span>
                        <span className="normal-case tracking-normal text-white/75">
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

                  <h2 className="mt-2 font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.75)]">
                    {selectedGame.title}
                  </h2>
                  <p className="mt-1.5 text-sm sm:text-base font-medium text-white/85">
                    {selectedGame.subtitle}
                  </p>

                  {/* Primary Action Row */}
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => launch(selectedGame.id)}
                      className="inline-flex items-center gap-2.5 rounded-md bg-[var(--p-accent)] text-[var(--p-accent-text)] px-8 py-3 text-sm font-extrabold tracking-wider shadow-lg transition hover:brightness-110 active:scale-[0.99] cursor-pointer"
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
                      className="inline-flex items-center gap-2 rounded-md border border-white/25 bg-black/55 hover:bg-black/75 px-4 py-3 text-xs font-bold text-white transition cursor-pointer"
                    >
                      <Trophy className="h-4 w-4" style={{ color: isGold ? '#facc15' : '#34d399' }} />
                      Başarımlar ({selectedStats.achievementsUnlocked}/{selectedStats.achievementsTotal})
                    </button>

                    <div className="flex items-center gap-5 rounded-md border border-white/20 bg-black/55 px-4 py-2.5 backdrop-blur-sm">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-white/65">
                          {selectedStats.bestScoreLabel}
                        </div>
                        <div className="font-mono-num text-sm font-bold text-white">
                          {selectedStats.bestScoreValue}
                        </div>
                      </div>
                      <div className="h-6 w-px bg-white/20" />
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-white/65">
                          Oynama Süresi
                        </div>
                        <div className="font-mono-num text-sm font-bold text-white">
                          {formatPlayTime(selectedStats.playTimeSeconds)}
                        </div>
                      </div>
                      <div className="h-6 w-px bg-white/20" />
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-white/65">
                          Başarımlar
                        </div>
                        <div className="font-mono-num text-sm font-bold text-white">
                          {selectedStats.achievementsUnlocked} / {selectedStats.achievementsTotal}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Lower Details Grid */}
              <section className="grid flex-1 grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-12 lg:px-10 lg:py-8">
                {/* About + Highlights */}
                <div className="space-y-6 lg:col-span-7">
                  <div>
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--p-text-subtle)]">
                      Hakkında
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--p-text)]">
                      {selectedGame.description}
                    </p>
                  </div>

                  <div>
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--p-text-subtle)]">
                      Öne Çıkan Özellikler
                    </h3>
                    <ul className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {selectedGame.highlights.map((item) => (
                        <li
                          key={item}
                          className="flex items-start gap-2.5 rounded-md border border-[var(--p-border)] bg-[var(--p-surface-2)] px-3 py-2.5 text-xs text-[var(--p-text)] transition hover:border-[var(--p-accent-border)]"
                        >
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-xs bg-[var(--p-accent)]" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {selectedGame.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded border border-[var(--p-border)] bg-[var(--p-surface-2)] px-2.5 py-1 text-[11px] text-[var(--p-text-muted)]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Progress & Controls Panel */}
                <div className="space-y-4 lg:col-span-5">
                  <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--p-text-subtle)]">
                        Başarım İlerlemesi
                      </h3>
                      <span className="font-mono-num text-xs font-semibold text-[var(--p-accent-bright)]">
                        {selectedStats.achievementsTotal > 0
                          ? Math.round(
                              (selectedStats.achievementsUnlocked / selectedStats.achievementsTotal) *
                                100,
                            )
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-sm bg-[var(--p-surface-3)]">
                      <div
                        className="h-full bg-[var(--p-accent)] transition-all duration-300"
                        style={{
                          width: `${
                            selectedStats.achievementsTotal > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (selectedStats.achievementsUnlocked /
                                      selectedStats.achievementsTotal) *
                                      100,
                                  ),
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-[var(--p-text-muted)]">
                        {selectedStats.achievementsUnlocked} / {selectedStats.achievementsTotal}{' '}
                        başarım açıldı.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          coreAudio.ensureContext();
                          coreAudio.playUiClick(620);
                          setAchievementsGame(selectedGame);
                        }}
                        className="text-xs font-semibold text-[var(--p-accent-bright)] hover:underline transition cursor-pointer"
                      >
                        Tümünü Gör →
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4 space-y-2">
                    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--p-text-subtle)]">
                      <Keyboard className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />
                      Kontroller
                    </div>
                    <p className="font-mono-num text-xs leading-relaxed text-[var(--p-text)]">
                      {selectedGame.controlsHint}
                    </p>
                  </div>
                </div>
              </section>
            </div>
          )
        )}
      </main>

      {backupOpen && <BackupModal onClose={() => setBackupOpen(false)} />}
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
