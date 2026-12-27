import { lazy } from 'react';
import type { GameManifest } from '../../engine/types';
import { ACHIEVEMENTS } from './data';
import { loadSolarisSave, SOLARIS_GAME_ID } from './save';

const SolarisGame = lazy(() =>
  import('./SolarisGame').then((m) => ({ default: m.SolarisGame })),
);

export const solarisManifest: GameManifest = {
  id: SOLARIS_GAME_ID,
  title: 'SOLARIS: Tutulma',
  subtitle: 'Güneş Mitolojisi Aksiyon Roguelite',
  genre: 'Aksiyon Roguelite',
  tags: ['Çok Oyunculu Co-op & PvP', '6 Kahraman', '6 Harita', '5 Nadirlik + İLAH', '3 Zorluk'],
  version: '1.3',
  description:
    'Tutulma gölgelerinin kuşattığı 6 devasa güneş diyarında tek başına veya 2–4 oyunculu tam eşitlik kurallı Co-op & Arena PvP modlarında savaş! 6 kahraman, 10 büyü + 10 evrim, Yaygın’dan İLAH’a kart sistemi ve dengelenmiş Güneş Özü ekonomisi.',
  highlights: [
    '2–4 Oyunculu Online Co-op & Arena PvP (Oda Kodu)',
    '6 Oynanabilir Kahraman & 6 Harita',
    'Yaygın → Efsanevi → ✦ İLAH ✦ Kart Sistemi',
    '10 Büyü + 10 Evrim & Başlangıç Büyüsü Seçimi',
    'Dengelenmiş Uzun Soluklu Güneş Özü Ekonomisi',
  ],
  accentColor: '#fbbf24',
  secondaryColor: '#a855f7',
  coverImage: '/covers/solaris-eclipse.webp?v=4',
  coverThumb: '/covers/thumbs/solaris-eclipse.webp?v=4',
  controlsHint: 'WASD: Hareket • Sol Tık: Saldırı • Sağ Tık / E: Özel Yetenek • Space: Dash • ESC: Duraklat',
  featured: true,
  readSummaryStats: () => {
    const save = loadSolarisSave();
    return {
      playTimeSeconds: save.totalPlayTimeSeconds,
      bestScoreLabel: 'En Yüksek Öldürme',
      bestScoreValue: `${save.bestKillsInRun}`,
      achievementsUnlocked: save.unlockedAchievements.length,
      achievementsTotal: ACHIEVEMENTS.length,
      lastPlayedAt: save.lastPlayedAt,
    };
  },
  readAchievements: () => {
    const unlocked = new Set(loadSolarisSave().unlockedAchievements);
    return ACHIEVEMENTS.map((a) => ({
      id: a.id,
      name: a.name,
      description: a.description,
      rewardText: `+${a.rewardEssence} Güneş Özü`,
      unlocked: unlocked.has(a.id),
    }));
  },
  Component: SolarisGame,
};
