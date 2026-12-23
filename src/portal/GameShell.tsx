import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Maximize2, Minimize2, Trophy } from 'lucide-react';
import type { GameManifest } from '../engine/types';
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

export function GameShell({ game, onExit }: GameShellProps) {
  const [theme] = usePortalTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [achievementsOpen, setAchievementsOpen] = useState(false);
  const [, setRefreshTick] = useState(0);

  useEffect(() => {
    const onSaveChange = () => setRefreshTick((t) => t + 1);
    window.addEventListener('sun-games-save-updated', onSaveChange);
    return () => window.removeEventListener('sun-games-save-updated', onSaveChange);
  }, []);

  const stats = game.readSummaryStats();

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

  const GameComponent = game.Component;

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
          <button
            type="button"
            onClick={() => {
              coreAudio.ensureContext();
              coreAudio.playUiClick(620);
              setAchievementsOpen(true);
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--p-surface-3)] hover:bg-[var(--p-surface-hover)] border border-[var(--p-border-strong)] hover:border-[var(--p-accent-border)] text-[11px] font-medium text-[var(--p-text)] transition cursor-pointer"
            title={`${game.title} Başarımlarını Gör`}
          >
            <Trophy className="w-3 h-3 text-[var(--p-accent-bright)]" />
            <span className="font-mono-num">
              {stats.achievementsUnlocked}/{stats.achievementsTotal}
            </span>
          </button>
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
        <ErrorBoundary fallbackTitle={`${game.title} Çalışma Hatası`} onResetToPortal={onExit}>
          <GameComponent onExitToPortal={onExit} />
        </ErrorBoundary>
      </main>

      {achievementsOpen && (
        <GameAchievementsModal game={game} onClose={() => setAchievementsOpen(false)} />
      )}
    </div>
  );
}
