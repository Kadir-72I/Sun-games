import { lazy } from 'react';
import { loadGameSave } from '../../engine/storage';
import type { GameManifest } from '../../engine/types';
import { IMPERIUM_ACHIEVEMENTS } from './achievements';

const IMPERIUM_GAME_ID = 'imperium-ages';

interface ImperiumSaveSummary {
  totalPlayTimeSeconds: number;
  bestEmpireSize: number;
  unlockedAchievements: string[];
  lastPlayedAt?: string;
}

const DEFAULT_SUMMARY: ImperiumSaveSummary = {
  totalPlayTimeSeconds: 0,
  bestEmpireSize: 0,
  unlockedAchievements: [],
};

function loadImperiumSummary(): ImperiumSaveSummary {
  const s = loadGameSave<ImperiumSaveSummary>(IMPERIUM_GAME_ID, DEFAULT_SUMMARY);
  return {
    totalPlayTimeSeconds: Number(s.totalPlayTimeSeconds) || 0,
    bestEmpireSize: Number(s.bestEmpireSize) || 0,
    unlockedAchievements: Array.isArray(s.unlockedAchievements) ? s.unlockedAchievements : [],
    lastPlayedAt: typeof s.lastPlayedAt === 'string' ? s.lastPlayedAt : undefined,
  };
}

const ImperiumGame = lazy(() =>
  import('./ImperiumGame').then((m) => ({ default: m.ImperiumGame })),
);

export const imperiumManifest: GameManifest = {
  id: IMPERIUM_GAME_ID,
  title: 'IMPERIUM: Çağların Tarihi',
  subtitle: 'Gerçek Dünya Haritası Büyük Strateji',
  genre: 'Büyük Strateji',
  tags: ['AoH2/AoH3 Özellikleri', 'Ültimatom & Ticaret', 'Altın Çağ & Miras', 'Toplu Yönetim', 'LAN Çok Oyunculu'],
  version: '5.0',
  description:
    'Temizlenmiş sınırlar & tek satır üst bar, gerçekçi Grand Strategy ekonomisi, sıfır dost yıpranma, [M] AoH2 alt ordu hareket barı, Toplu Yatırım/Asimilasyon, Ültimatom, Ticaret Paktı, Ambargo ve AoH3 Uygarlık Mirası & Altın Çağ!',
  highlights: [
    'Büyük Strateji AI v4.0: Tam seferberlik, müttefik hesabı, koalisyonlar & tam devlet yönetimi',
    'Çok Turlu Otomatik Uzun Rota (Sağ Tık) & Tek Tık Toplu Cephe / Ordu Komutanlığı',
    'Piyade / Süvari / Topçu Doktrinleri + Kıyı Limanları & Deniz Üstünlüğü / Abluka',
    'Derin Diplomasi & Casusluk: Askeri Geçiş İzni, İsyan Destekleme & Vasal İlhakı',
    '2–8 Oyunculu Çok Oyunculu Mod, 4 Senaryo & 2.760+ Gerçek Dünya Şehri (81 İl)',
  ],
  accentColor: '#fbbf24',
  secondaryColor: '#38bdf8',
  coverImage: '/covers/imperium-ages.webp?v=4',
  coverThumb: '/covers/thumbs/imperium-ages.webp?v=4',
  controlsHint:
    'Sol Tık: Seç / Yürüt • Sağ Tık: Hızlı Yürüyüş • Sürükle / WASD: Harita • Tekerlek: Yakınlaş (Şehirler) • SPACE: Sonraki Tur',
  featured: true,
  readSummaryStats: () => {
    const save = loadImperiumSummary();
    return {
      playTimeSeconds: save.totalPlayTimeSeconds,
      bestScoreLabel: 'En Büyük İmparatorluk',
      bestScoreValue: `${save.bestEmpireSize} Şehir`,
      achievementsUnlocked: save.unlockedAchievements.length,
      achievementsTotal: IMPERIUM_ACHIEVEMENTS.length,
      lastPlayedAt: save.lastPlayedAt,
    };
  },
  readAchievements: () => {
    const unlocked = new Set(loadImperiumSummary().unlockedAchievements);
    return IMPERIUM_ACHIEVEMENTS.map((a) => ({
      id: a.id,
      name: a.name,
      description: a.description,
      category: a.category,
      unlocked: unlocked.has(a.id),
    }));
  },
  Component: ImperiumGame,
};
