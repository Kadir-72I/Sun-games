import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { probeServerPool } from './engine/mpServerPool';
import { readUrlInvite, storePendingInvite } from './engine/mpUtils';
import { syncSavesFromCloud } from './engine/storage';
import { getSupabaseClient, isSupabaseConfigured } from './engine/supabaseClient';
import { GAME_REGISTRY, getGameById } from './games/registry';
import { AuthScreen } from './portal/AuthScreen';
import { ErrorBoundary } from './portal/ErrorBoundary';
import { startGlobalOnlinePresence, updateMyPresenceGame } from './portal/friendsService';
import { GameShell } from './portal/GameShell';
import { PartyProvider } from './portal/PartyContext';
import { applyPortalThemeToDom, getPortalTheme } from './portal/portalTheme';
import { SunGamesPortal, SunMark } from './portal/SunGamesPortal';

const AdminPage = lazy(() =>
  import('./portal/AdminPage').then((m) => ({ default: m.AdminPage })),
);

export function isAdminPathname(pathname: string): boolean {
  const clean = pathname.trim().toLowerCase();
  return clean === '/admin' || clean === '/admin/' || clean.startsWith('/admin/');
}

export function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isAdminPathname(window.location.pathname) : false,
  );
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<'loading' | 'signed-in' | 'signed-out'>(() =>
    isSupabaseConfigured() ? 'loading' : 'signed-in',
  );
  const activeGame = activeGameId ? getGameById(activeGameId) : undefined;

  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(isAdminPathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title = isAdminRoute ? 'Sun Studio — Admin Paneli' : 'Sun Games';
  }, [isAdminRoute]);

  const exitAdminToPortal = useCallback(() => {
    try {
      window.history.pushState({}, '', '/');
    } catch {
      window.location.href = '/';
      return;
    }
    setIsAdminRoute(false);
  }, []);

  useEffect(() => {
    applyPortalThemeToDom(getPortalTheme());
  }, []);

  // Only probe server pool while in the portal lobby (not on AuthScreen, /admin, or mid single-player game)
  useEffect(() => {
    if (isAdminRoute || authStatus !== 'signed-in' || activeGameId) return;
    void probeServerPool();
    const iv = window.setInterval(() => {
      if (!document.hidden) void probeServerPool();
    }, 45_000);
    return () => window.clearInterval(iv);
  }, [isAdminRoute, authStatus, activeGameId]);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setAuthStatus('signed-in');
      return;
    }

    let alive = true;
    const evaluateSession = (session: { user?: { is_anonymous?: boolean; email?: string | null } } | null) => {
      if (!alive) return;
      const user = session?.user;
      if (user && !user.is_anonymous && user.email) {
        setAuthStatus('signed-in');
        void syncSavesFromCloud();
      } else {
        setAuthStatus('signed-out');
        setActiveGameId(null);
      }
    };

    void client.auth.getSession().then(({ data }) => evaluateSession(data.session));

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      evaluateSession(session);
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (isAdminRoute || authStatus !== 'signed-in') return;
    const stop = startGlobalOnlinePresence();
    return () => stop();
  }, [isAdminRoute, authStatus]);

  useEffect(() => {
    if (isAdminRoute || authStatus !== 'signed-in') return;
    updateMyPresenceGame(activeGame?.id ?? null, activeGame?.title ?? null);
  }, [isAdminRoute, authStatus, activeGame?.id, activeGame?.title]);

  useEffect(() => {
    if (isAdminRoute || authStatus !== 'signed-in') return;
    const invite = readUrlInvite();
    if (invite && getGameById(invite.gameId)) {
      storePendingInvite(invite);
      setActiveGameId(invite.gameId);
    }
  }, [isAdminRoute, authStatus]);

  const handleExitGame = useCallback(() => setActiveGameId(null), []);
  const handleLaunchGame = useCallback((id: string) => {
    if (getGameById(id)) setActiveGameId(id);
  }, []);

  if (isAdminRoute) {
    return (
      <ErrorBoundary fallbackTitle="Sun Studio Admin Paneli Hatası" onResetToPortal={exitAdminToPortal}>
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-[#09090b] text-xs font-bold tracking-wider text-stone-400">
              ADMIN PANELİ YÜKLENİYOR...
            </div>
          }
        >
          <AdminPage onExitToPortal={exitAdminToPortal} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (authStatus === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--p-bg)] text-[var(--p-text)]">
        <SunMark className="h-10 w-10 animate-pulse" theme={getPortalTheme()} />
        <div className="text-xs font-semibold tracking-wider text-[var(--p-text-muted)]">
          SUN GAMES YÜKLENİYOR...
        </div>
      </div>
    );
  }

  if (authStatus === 'signed-out') {
    return (
      <ErrorBoundary fallbackTitle="Sun Games Giriş Hatası" onResetToPortal={() => window.location.reload()}>
        <AuthScreen onAuthenticated={() => setAuthStatus('signed-in')} />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary
      fallbackTitle="Sun Games Arayüz Hatası"
      onResetToPortal={() => setActiveGameId(null)}
    >
      <PartyProvider onNavigateToGame={handleLaunchGame}>
        {activeGame ? (
          <GameShell game={activeGame} onExit={handleExitGame} />
        ) : (
          <SunGamesPortal games={GAME_REGISTRY} onLaunchGame={handleLaunchGame} />
        )}
      </PartyProvider>
    </ErrorBoundary>
  );
}
