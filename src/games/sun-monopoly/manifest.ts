import { lazy } from 'react';
import type { GameManifest } from '../../engine/types';
import { MONOPOLY_ACHIEVEMENTS } from './constants';
import { loadMonopolySave, MONOPOLY_GAME_ID } from './save';

const SunMonopolyGame = lazy(() =>
  import('./SunMonopolyGame').then((m) => ({ default: m.SunMonopolyGame })),
);

export const sunMonopolyManifest: GameManifest = {
  id: MONOPOLY_GAME_ID,
  title: 'SUN MONOPOLY',
  subtitle: 'Türkiye & Dünya Emlak İmparatorluğu',
  genre: 'Masa Oyunu',
  description:
    'Lüks 2.5D masa üzerinde Türkiye Turu ve Dünya Metropolleri tahtalarında 2–6 kişilik tam kurallı Monopoly! Açık artırma, oyuncular arası takas, ipotek, ev/otel inşaatı, 32 Şans/Kamu kartı, Türkçe konuşan 4 kişilikli botlar ve LAN/İnternet çok oyunculu.',
  highlights: [
    '2 Seçilebilir Tahta: Türkiye Turu & Dünya Metropolleri (40 Kare)',
    'Açık Artırma, Oyuncular Arası Takas, İpotek & Ev/Otel İnşaatı',
    '4 Kişilikli Akıllı & Türkçe Konuşan Botlar (Baron, Tüccar, Temkinli, Şanslı)',
    '2–6 Kişilik Çok Oyunculu, Kaydet/Devam Et & 10 Başarım',
  ],
  tags: ['Masa Oyunu', 'Ticaret', 'Çok Oyunculu', 'Strateji', 'Botlu'],
  controlsHint: 'Sol Tık: Tapu İncele / Bina Dik / Takas • Zar At • Açık Artırma',
  coverImage: '/covers/sun-monopoly.webp?v=4',
  coverThumb: '/covers/thumbs/sun-monopoly.webp?v=4',
  version: '1.0.0',
  featured: true,
  accentColor: '#eab308',
  secondaryColor: '#10b981',
  Component: SunMonopolyGame,
  readSummaryStats: () => {
    const s = loadMonopolySave();
    return {
      playTimeSeconds: s.playTimeSeconds,
      bestScoreLabel: 'Kazanılan Maç',
      bestScoreValue: `${s.wins}`,
      achievementsUnlocked: s.unlockedAchievements.length,
      achievementsTotal: MONOPOLY_ACHIEVEMENTS.length,
      lastPlayedAt: s.lastPlayedAt,
    };
  },
  readAchievements: () => {
    const s = loadMonopolySave();
    const unlocked = new Set(s.unlockedAchievements);
    return MONOPOLY_ACHIEVEMENTS.map((a) => ({
      id: a.id,
      name: a.title,
      description: a.description,
      category: a.category,
      unlocked: unlocked.has(a.id),
    }));
  },
};
