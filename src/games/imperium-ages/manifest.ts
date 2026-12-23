import type { GameManifest } from '../../engine/types';
import { ImperiumGame } from './ImperiumGame';
import { IMPERIUM_GAME_ID, loadImperiumSave } from './save';
import { IMPERIUM_ACHIEVEMENTS } from './scenarios';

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
  coverImage: '/covers/imperium-ages.jpg?v=3',
  controlsHint:
    'Sol Tık: Seç / Yürüt • Sağ Tık: Hızlı Yürüyüş • Sürükle / WASD: Harita • Tekerlek: Yakınlaş (Şehirler) • SPACE: Sonraki Tur',
  featured: true,
  readSummaryStats: () => {
    const save = loadImperiumSave();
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
    const unlocked = new Set(loadImperiumSave().unlockedAchievements);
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
