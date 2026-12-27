import React, { Suspense, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Maximize2, Minimize2, Trophy } from 'lucide-react';
import type { GameComponentProps, GameManifest } from '../engine/types';
import { AudioPopover } from './AudioPopover';
import { ErrorBoundary } from './ErrorBoundary';
import { GameAchievementsModal } from './GameAchievementsModal';
import { coreAudio } from '../engine/audio';
import { SunMark } from './SunGamesPortal';
import { PartyBar } from './PartyBar';
import { usePortalTheme } from './portalTheme';

interface GameShellProps {
  game: GameManifest;
  onExit: () => void;
}

/**
 * Isolated achievement counter so `sun-games-save-updated` events only re-render
 * this tiny pill instead of re-rendering the entire active game canvas/tree.
 */
const GameShellAchievementsPill = React.memo(function GameShellAchievementsPill({
  game,
  onOpen,
}: {
  game: GameManifest;
  onOpen: () => void;
}) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const onSaveChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ gameId?: string }>).detail;
      if (!detail?.gameId || detail.gameId === '*' || detail.gameId === game.id) {
        setTick((t) => t + 1);
      }
    };
    window.addEventListener('sun-games-save-updated', onSaveChange);
    return () => window.removeEventListener('sun-games-save-updated', onSaveChange);
  }, [game.id]);

  const stats = game.readSummaryStats();
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--p-surface-3)] hover:bg-[var(--p-surface-hover)] border border-[var(--p-border-strong)] hover:border-[var(--p-accent-border)] text-[11px] font-medium text-[var(--p-text)] transition cursor-pointer"
      title={`${game.title} Başarımlarını Gör`}
    >
      <Trophy className="w-3 h-3 text-[var(--p-accent-bright)]" />
      <span className="font-mono-num">
        {stats.achievementsUnlocked}/{stats.achievementsTotal}
      </span>
    </button>
  );
});

/**
 * Memoized game host so fullscreen toggles, achievements modal, or header updates
 * never trigger unnecessary re-renders of the running game component.
 */
const ActiveGameViewport = React.memo(function ActiveGameViewport({
  Component,
  title,
  onExit,
}: {
  Component: React.ComponentType<GameComponentProps>;
  title: string;
  onExit: () => void;
}) {
  return (
    <ErrorBoundary fallbackTitle={`${title} Çalışma Hatası`} onResetToPortal={onExit}>
      <Suspense
        fallback={
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#09090b] text-stone-200">
            <div className="h-9 w-9 rounded-full border-2 border-amber-500/30 border-t-amber-400 animate-spin" />
            <div className="text-xs font-bold tracking-wider uppercase text-stone-400">
              {title} yükleniyor...
            </div>
          </div>
        }
      >
        <Component onExitToPortal={onExit} />
      </Suspense>
    </ErrorBoundary>
  );
});

export function GameShell({ game, onExit }: GameShellProps) {
  const [theme] = usePortalTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [achievementsOpen, setAchievementsOpen] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    coreAudio.playUiClick(640);
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen might be blocked in some contexts
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 flex flex-col bg-[var(--p-bg)] text-[var(--p-text)] select-none overflow-hidden"
    >
      {/* Ultra-slim 34px themed Launcher Strip */}
      <header className="h-[34px] shrink-0 px-3 flex items-center justify-between bg-[var(--p-surface)] border-b border-[var(--p-border)] z-30 transition-colors duration-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              coreAudio.playUiClick(520);
              if (document.fullscreenElement) {
                document.exitFullscreen().catch(() => {});
              }
              onExit();
            }}
            className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--p-surface-3)] hover:bg-[var(--p-surface-hover)] border border-[var(--p-border-strong)] text-[11px] font-semibold text-[var(--p-text)] transition cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3 text-[var(--p-accent-bright)]" />
            Kütüphane
          </button>

          <span className="h-3.5 w-px bg-[var(--p-border)]" />

          <div className="flex items-center gap-2 min-w-0">
            <SunMark className="w-4 h-4 shrink-0" theme={theme} />
            <span className="font-display text-xs font-bold tracking-wide text-[var(--p-text-strong)] truncate">
              {game.title}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <PartyBar compact align="bottom-right" />
          <GameShellAchievementsPill
            game={game}
            onOpen={() => {
              coreAudio.ensureContext();
              coreAudio.playUiClick(620);
              setAchievementsOpen(true);
            }}
          />
          <AudioPopover compact />
          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--p-surface-3)] hover:bg-[var(--p-surface-hover)] border border-[var(--p-border-strong)] text-[11px] font-medium text-[var(--p-text)] transition cursor-pointer"
            title={isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran'}
          >
            {isFullscreen ? (
              <Minimize2 className="w-3 h-3 text-[var(--p-accent-bright)]" />
            ) : (
              <Maximize2 className="w-3 h-3 text-[var(--p-accent-bright)]" />
            )}
            <span className="hidden sm:inline">{isFullscreen ? 'Küçült' : 'Tam Ekran'}</span>
          </button>
        </div>
      </header>

      {/* Main Game Viewport */}
      <main className="relative flex-1 min-h-0 overflow-hidden">
        <ActiveGameViewport Component={game.Component} title={game.title} onExit={onExit} />
      </main>

      {achievementsOpen && (
        <GameAchievementsModal game={game} onClose={() => setAchievementsOpen(false)} />
      )}
    </div>
  );
}
