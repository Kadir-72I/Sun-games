import { lazy } from 'react';
import type { GameManifest } from '../../engine/types';
import { BUCKSHOT_ACHIEVEMENTS } from './data';
import { BUCKSHOT_GAME_ID, loadBuckshotSave } from './save';

const BuckshotGame = lazy(() =>
  import('./BuckshotGame').then((m) => ({ default: m.BuckshotGame })),
);

export const buckshotManifest: GameManifest = {
  id: BUCKSHOT_GAME_ID,
  title: 'BUCKSHOT: Ölüm Masası',
  subtitle: '12 Kalibre Yeraltı Ruleti • Kruvpiye, Ya Hep Ya Hiç & 2–4 Kişi LAN',
  genre: 'Taktiksel Masa Gerilimi',
  tags: [
    '9 Taktik Eşya',
    'Ya Hep Ya Hiç ($)',
    'Kruvpiye Yapay Zekası',
    'CRT Defibrilatör',
    '2–4 Kişi LAN',
  ],
  version: '3.5 (3D)',
  description:
    'Karanlık yeraltı kulübünde 12 kalibre pompalı tüfekle ölümcül olasılık düellosu! Kırmızı (Dolu) ve Mavi (Boş) fişekleri ezberle, 9 ikonik taktik eşyayla namluyu manipüle et, Kruvpiye’yi alt et veya 2–4 kişilik LAN masasında arkadaşlarınla kapış!',
  highlights: [
    'Klasik 3 Tur: 3. Turda şarj 2’ye düştüğünde Defibrilatör kabloları kopar ve iyileşme kapanır!',
    '9 İkonik Eşya: Büyüteç, El Testeresi (2x Hasar), Bira, Kelepçe, Polarite Çevirici, Eski Telefon, Adrenalin, Sigara Paketi ve Süresi Geçmiş İlaç',
    'Ya Hep Ya Hiç (Double or Nothing): $70.000 çantayı alıp çekil ya da ölümü göze alıp ödülü ikiye katla!',
    'Olasılık sayan, Büyüteç/Telefon istihbaratını hatırlayan ve kombo kuran akıllı Kruvpiye yapay zekası',
    'Hile korumalı 2–4 Kişi LAN Çok Oyunculu, Supabase Bulut Kayıt ve 12 Başarım',
  ],
  accentColor: '#ef4444',
  secondaryColor: '#f59e0b',
  coverImage: '/covers/buckshot-roulette.webp?v=4',
  coverThumb: '/covers/thumbs/buckshot-roulette.webp?v=4',
  controlsHint:
    '[Q] Rakibe Sık • [E] Kendine Sık (Boşsa sıra sende!) • [1-8] Eşya Kullan / Çal • [BOŞLUK] Fişekleri Namluya Sür',
  featured: true,
  readSummaryStats: () => {
    const save = loadBuckshotSave();
    return {
      playTimeSeconds: save.playTimeSeconds,
      bestScoreLabel: save.bestCashOut > 0 ? 'Rekor Nakit Çıkışı' : 'Klasik Zafer',
      bestScoreValue:
        save.bestCashOut > 0
          ? `$${save.bestCashOut.toLocaleString('tr-TR')}`
          : `${save.classicWins} Zafer`,
      achievementsUnlocked: save.unlockedAchievements.length,
      achievementsTotal: BUCKSHOT_ACHIEVEMENTS.length,
      lastPlayedAt: save.lastPlayedAt ? new Date(save.lastPlayedAt).toISOString() : undefined,
    };
  },
  readAchievements: () => {
    const unlocked = new Set(loadBuckshotSave().unlockedAchievements);
    return BUCKSHOT_ACHIEVEMENTS.map((a) => ({
      id: a.id,
      name: a.name,
      description: a.desc,
      unlocked: unlocked.has(a.id),
    }));
  },
  Component: BuckshotGame,
};
