import { useEffect, useState } from 'react';

export type PortalThemeId = 'christmas-red' | 'winter-snow';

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
    id: 'christmas-red',
    name: 'Noel Kırmızı',
    subtitle: 'Kırmızı & Beyaz',
    badgeText: 'YILBAŞI 2027',
    swatchBg: '#3a0b10',
    swatchAccent: '#ffffff',
  },
  {
    id: 'winter-snow',
    name: 'Kar Beyazı',
    subtitle: 'Beyaz & Kırmızı',
    badgeText: 'KIŞ ÖZEL',
    swatchBg: '#ffffff',
    swatchAccent: '#dc2626',
  },
];

const STORAGE_KEY = 'sun-games:v1:portal-theme';
const THEME_EVENT = 'sun-games-theme-changed';

export function getPortalTheme(): PortalThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'winter-snow' || saved === 'christmas-red') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'christmas-red';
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
      if (detail?.theme === 'christmas-red' || detail?.theme === 'winter-snow') {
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
