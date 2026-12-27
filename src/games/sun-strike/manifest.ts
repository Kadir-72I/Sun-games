import { lazy } from 'react';
import type { GameManifest } from '../../engine/types';
import { getRankForElo } from './skins';
import { loadStrikeSave, STRIKE_ACHIEVEMENTS } from './save';

const SunStrikeGame = lazy(() =>
  import('./SunStrikeGame').then((m) => ({ default: m.SunStrikeGame })),
);

export const sunStrikeManifest: GameManifest = {
  id: 'sun-strike-2',
  title: 'SUN STRIKE 2',
  subtitle: '3D CS2 Taktik FPS • Dust II • İskeletli CT/T • Online 5v5',
  genre: 'Taktik FPS',
  tags: ['3D FPS', 'Çok Oyunculu', '5v5 / 2v2', 'Dust II', 'CS2 PBR'],
  version: '1.0.0',
  description:
    'Blender 5.3 ile modellenmiş iskelet animasyonlu CT SAS ve T Phoenix operatörleri, eldivenli FPS kolları, 10 mekanik CS2 silahı (AK-47, M4A1-S, AWP, Deagle, Karambit), 4 bomba + C4 ve ultra-detaylı Dust II haritasında gerçekçi 3D taktik çatışma! Gerçek spray desenleri, ahşap kapı wallbang, volümetrik duman, PBR silah skinleri, Premier ELO ve 60ms online çok oyunculu.',
  highlights: [
    'Blender 5.3 ultra-detaylı Dust II (A Uzun, Catwalk, Orta Kapı, B Tüneli, A/B Site)',
    'İskelet animasyonlu CT SAS & T Phoenix karakterleri + eldivenli 10 hareketli 3D silah',
    '5v5 Rekabetçi, 2v2 Wingman, Ölüm Maçı + akıllı duman/flaş duyarlı botlar',
    'PBR silah skinleri (Fade, Redline, Asiimov, Sun Lore, Doppler), Nişangâh Editörü & 60ms Online',
  ],
  accentColor: '#f97316',
  secondaryColor: '#38bdf8',
  coverImage: '/covers/sun-strike-2.webp?v=2',
  coverThumb: '/covers/thumbs/sun-strike-2.webp?v=2',
  controlsHint:
    'WASD: Hareket • Shift: Sessiz Yürü • Ctrl: Eğil • Sol Tık: Ateş • Sağ Tık: Dürbün • R: Şarjör • B: Satın Al • E: C4 Kur/İmha • F: İncele • G: Silah At • 1-5: Slot • TAB: Skor',
  featured: true,
  readSummaryStats: () => {
    const s = loadStrikeSave();
    const rank = getRankForElo(s.premierElo);
    return {
      playTimeSeconds: s.playTimeSeconds,
      bestScoreLabel: 'Rütbe / ELO',
      bestScoreValue: `${rank.name} (${s.premierElo})`,
      achievementsUnlocked: s.unlockedAchievements.length,
      achievementsTotal: STRIKE_ACHIEVEMENTS.length,
      lastPlayedAt: s.lastPlayedAt,
    };
  },
  readAchievements: () => {
    const s = loadStrikeSave();
    const set = new Set(s.unlockedAchievements);
    return STRIKE_ACHIEVEMENTS.map((a) => ({
      id: a.id,
      name: a.name,
      description: a.description,
      unlocked: set.has(a.id),
      category: a.category,
      rewardText: a.rewardText,
    }));
  },
  Component: SunStrikeGame,
};
