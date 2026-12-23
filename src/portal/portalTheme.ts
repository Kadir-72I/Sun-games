import { useEffect, useState } from 'react';

export type PortalThemeId = 'doomsday-emerald' | 'doomsday-god-emperor';

export interface PortalThemeMeta {
  id: PortalThemeId;
  name: string;
  subtitle: string;
  badgeText: string;
  swatchBg: string;
  swatchAccent: string;
}

export const PORTAL_THEMES: PortalThemeMeta[] = [
  {
    id: 'doomsday-emerald',
    name: 'Doomsday',
    subtitle: 'Siyah & Zümrüt',
    badgeText: 'DOOMSDAY',
    swatchBg: '#050807',
    swatchAccent: '#10b981',
  },
  {
    id: 'doomsday-god-emperor',
    name: 'God Emperor',
    subtitle: 'Beyaz & Altın',
    badgeText: 'GOD EMPEROR',
    swatchBg: '#faf7ef',
    swatchAccent: '#d4a017',
  },
];

const STORAGE_KEY = 'sun-games:v1:portal-theme';
const THEME_EVENT = 'sun-games-theme-changed';

export function getPortalTheme(): PortalThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'doomsday-god-emperor' || saved === 'doomsday-emerald') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'doomsday-emerald';
}

export function applyPortalThemeToDom(theme: PortalThemeId): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.portalTheme = theme;
}

export function setPortalTheme(theme: PortalThemeId): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
  applyPortalThemeToDom(theme);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { theme } }));
  }
}

export function usePortalTheme(): [PortalThemeId, (theme: PortalThemeId) => void] {
  const [theme, setThemeState] = useState<PortalThemeId>(() => {
    const current = getPortalTheme();
    applyPortalThemeToDom(current);
    return current;
  });

  useEffect(() => {
    applyPortalThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    const onThemeChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ theme?: PortalThemeId }>).detail;
      if (detail?.theme === 'doomsday-emerald' || detail?.theme === 'doomsday-god-emperor') {
        setThemeState(detail.theme);
      } else {
        setThemeState(getPortalTheme());
      }
    };
    window.addEventListener(THEME_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_EVENT, onThemeChange);
  }, []);

  return [theme, setPortalTheme];
}
