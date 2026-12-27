import { lazy } from 'react';
import type { GameManifest } from '../../engine/types';
import { BRAWL_ACHIEVEMENTS } from './data';
import { loadBrawlSave, SUN_BRAWL_GAME_ID } from './save';

const SunBrawlGame = lazy(() =>
  import('./SunBrawlGame').then((m) => ({ default: m.SunBrawlGame })),
);

export const sunBrawlManifest: GameManifest = {
  id: SUN_BRAWL_GAME_ID,
  title: 'SUN BRAWL: Yıldız Arenası',
  subtitle: '2.5D Aksiyon Brawler • Hiperşarj, 5 Mod & Yıldız Güçleri',
  genre: '2.5D Arena Brawler',
  tags: ['Hiperşarj & Yıldız Güçleri', '5 Mod (Nakavt & Soygun)', '2.5D VFX', 'Zıplama Rampası', 'LAN Çok Oyunculu'],
  version: '5.0',
  description:
    'Hiperşarj [C/SHIFT], 8 özel Yıldız Gücü, 5 oynanabilir mod (Hesaplaşma, Elmas Kapmaca, Savaş Topu, Nakavt 3v3 & Soygun 3v3), zıplama rampaları, hız karoları, 2.5D hayalet izi/VFX ve LAN Çok Oyunculu!',
  highlights: [
    'Hiperşarj [C / SHIFT] + 8 Özel Yıldız Gücü: Her savaşçı için mor alev aurası ve güçlendirilmiş Süper!',
    '5 İkonik Mod: Hesaplaşma, Elmas Kapmaca, Savaş Topu, 3v3 Nakavt (Bo3) ve 3v3 Soygun (45.000 Canlı Altın Kasa)',
    'İnteraktif Arena: Zıplama Rampaları, Hız Karoları, yıkılabilir duvarlar, kalıcı krater izleri ve çalı yaprak efektleri',
    'Arcade Savaş Hissi: 35ms hit-stop, hayalet izleri, gökyüzü doğuş ışını, canlı Kill Feed ve akıllı mermi savuşan botlar',
    'Okul Atölyesi LAN Çok Oyunculu (5 modda eşit Sv.11 + Yıldız Gücü açık adil maçlar)',
  ],
  accentColor: '#facc15',
  secondaryColor: '#38bdf8',
  coverImage: '/covers/sun-brawl.webp?v=4',
  coverThumb: '/covers/thumbs/sun-brawl.webp?v=4',
  controlsHint:
    'WASD: Hareket • Kısa Tık: Oto-Nişan • Basılı Tut: Manuel • Sağ/E: SÜPER • Q/F: Aksesuar • C/SHIFT: HİPERŞARJ',
  featured: true,
  readSummaryStats: () => {
    const save = loadBrawlSave();
    return {
      playTimeSeconds: save.matchesPlayed * 180,
      bestScoreLabel: 'Toplam Kupa',
      bestScoreValue: `${save.trophies} 🏆 (${save.unlockedBrawlers.length}/8)`,
      achievementsUnlocked: save.unlockedAchievements.length,
      achievementsTotal: BRAWL_ACHIEVEMENTS.length,
      lastPlayedAt: save.lastPlayedAt ? new Date(save.lastPlayedAt).toISOString() : undefined,
    };
  },
  readAchievements: () => {
    const unlocked = new Set(loadBrawlSave().unlockedAchievements);
    return BRAWL_ACHIEVEMENTS.map((a) => ({
      id: a.id,
      name: a.name,
      description: a.desc,
      unlocked: unlocked.has(a.id),
    }));
  },
  Component: SunBrawlGame,
};
