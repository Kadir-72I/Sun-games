import { lazy } from 'react';
import type { GameManifest } from '../../engine/types';
import { AMONG_ACHIEVEMENTS } from './constants';
import { loadAmongSave } from './save';

const AmongSunGame = lazy(() =>
  import('./AmongSunGame').then((m) => ({ default: m.AmongSunGame })),
);

export const amongSunManifest: GameManifest = {
  id: 'among-sun',
  title: 'AMONG SUN',
  subtitle: 'Uzay Gemisinde Sosyal Çıkarım, Sabotaj & Akıllı Botlar',
  genre: 'Sosyal Çıkarım',
  tags: ['Çok Oyunculu', '4-10 Oyuncu', 'Akıllı Botlar', 'Dedektiflik', 'Gizlilik'],
  version: '2.0.0',
  description:
    '11 odalı uzay gemisinde görevlerini tamamla ya da aranızdaki Sahtekârı yakala! Gerçek raycast görüş gölgesi, 12 etkileşimli mini-görev, canlı güvenlik kameraları, yönetim radarı, Şerif/Soytarı/Koruyucu Melek/Mühendis/Bilim İnsanı/Şekil Değiştiren rolleri, İletişim + Reaktör + O₂ + Işık sabotajları, dedektif Türkçe botlar ve kesintisiz host göçlü 4–10P çok oyunculu mod.',
  highlights: [
    '11 odalı uzay gemisi & gerçek 2D raycast duvar görüş gölgesi',
    '12 etkileşimli mini-görev + Işık, Reaktör, O₂, İletişim ve Kapı sabotajları',
    '8 rol: Mürettebat, Sahtekâr, Şerif, Soytarı, Koruyucu Melek, Mühendis, Bilim İnsanı, Şekil Değiştiren',
    'Dedektif hafızalı doğal Türkçe botlar & host-failover destekli 4–10P LAN/Online',
  ],
  accentColor: '#10b981',
  secondaryColor: '#f43f5e',
  coverImage: '/covers/among-sun.webp?v=4',
  coverThumb: '/covers/thumbs/among-sun.webp?v=4',
  controlsHint:
    'WASD / Oklar: Hareket • E: Kullan / Görev / Kamera / Radar • R: Ceset Raporla • Q: Öldür • F: Sabotaj / Şerif Ateş • V: Havalandırma (1/2 Geçiş) • X: Şekil Değiştir • C: Vitals / Koruma Kalkanı • TAB: Harita',
  featured: false,
  readSummaryStats: () => {
    const s = loadAmongSave();
    return {
      playTimeSeconds: s.playTimeSeconds,
      bestScoreLabel: 'Toplam Zafer',
      bestScoreValue: `${s.crewWins + s.impostorWins + (s.jesterWins ?? 0)} Maç`,
      achievementsUnlocked: s.unlockedAchievements.length,
      achievementsTotal: AMONG_ACHIEVEMENTS.length,
      lastPlayedAt: s.lastPlayedAt,
    };
  },
  readAchievements: () => {
    const s = loadAmongSave();
    const set = new Set(s.unlockedAchievements);
    return AMONG_ACHIEVEMENTS.map((a) => ({
      id: a.id,
      name: a.name,
      description: a.description,
      unlocked: set.has(a.id),
      category: a.category,
      rewardText: a.rewardText,
    }));
  },
  Component: AmongSunGame,
};
