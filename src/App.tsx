import { useEffect, useState } from 'react';
import { probeServerPool } from './engine/mpServerPool';
import { readUrlInvite, storePendingInvite } from './engine/mpUtils';
import { GAME_REGISTRY, getGameById } from './games/registry';
import { ErrorBoundary } from './portal/ErrorBoundary';
import { GameShell } from './portal/GameShell';
import { PartyProvider } from './portal/PartyContext';
import { applyPortalThemeToDom, getPortalTheme } from './portal/portalTheme';
import { SunGamesPortal } from './portal/SunGamesPortal';

export function App() {
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const activeGame = activeGameId ? getGameById(activeGameId) : undefined;

  useEffect(() => {
    applyPortalThemeToDom(getPortalTheme());
    void probeServerPool();
    const iv = window.setInterval(() => {
      if (!document.hidden) void probeServerPool();
    }, 45_000);
    return () => window.clearInterval(iv);
  }, []);

  useEffect(() => {
    const invite = readUrlInvite();
    if (invite && getGameById(invite.gameId)) {
      storePendingInvite(invite);
      setActiveGameId(invite.gameId);
    }
  }, []);

  return (
    <ErrorBoundary
      fallbackTitle="Sun Games Arayüz Hatası"
      onResetToPortal={() => setActiveGameId(null)}
    >
      <PartyProvider onNavigateToGame={(id) => { if (getGameById(id)) setActiveGameId(id); }}>
        {activeGame ? (
          <GameShell game={activeGame} onExit={() => setActiveGameId(null)} />
        ) : (
          <SunGamesPortal games={GAME_REGISTRY} onLaunchGame={(id) => setActiveGameId(id)} />
        )}
      </PartyProvider>
    </ErrorBoundary>
  );
}
