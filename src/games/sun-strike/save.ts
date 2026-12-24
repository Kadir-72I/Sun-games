import { loadGameSave, saveGameSave } from '../../engine/storage.ts';
import type { SkinId, StrikeSaveData, WeaponId } from './types';

const GAME_ID = 'sun-strike-2';

export interface StrikeAchievementDef {
  id: string;
  name: string;
  description: string;
  category: string;
  rewardText: string;
}

export const STRIKE_ACHIEVEMENTS: StrikeAchievementDef[] = [
  { id: 'first_blood', name: 'İlk Kan', description: 'SUN STRIKE 2 maçında ilk rakibini vur.', category: 'Çatışma', rewardText: '+100 Kredi' },
  { id: 'one_tap', name: 'Tek Mermi Kafa', description: 'Kafa vuruşuyla (Headshot) 10 düşman indir.', category: 'Keskinlik', rewardText: '+200 Kredi' },
  { id: 'wallbanger', name: 'Kapı Arkası Avcısı', description: 'Ahşap kapı veya kasa arkasından (Wallbang) skor al.', category: 'Taktik', rewardText: '+250 Kredi' },
  { id: 'bomb_tech', name: 'Bomba Uzmanı', description: 'C4 patlayıcısını 5 kez başarıyla kur veya imha et.', category: 'Görev', rewardText: '+250 Kredi' },
  { id: 'ace_round', name: 'ACE! (5/5)', description: 'Tek bir raundda 5 düşmanın tamamını indir.', category: 'Efsane', rewardText: '+500 Kredi' },
  { id: 'awp_king', name: 'Orta Kapı AWP Ustası', description: 'AWP ile 15 öldürme sayısına ulaş.', category: 'Cephanelik', rewardText: '+300 Kredi' },
  { id: 'first_win', name: 'İlk Zafer', description: 'Rekabetçi veya Wingman maçını kazan.', category: 'Rekabet', rewardText: '+250 Kredi' },
  { id: 'skin_collector', name: 'Koleksiyoncu', description: 'En az 3 farklı PBR silah skini aç.', category: 'Cephanelik', rewardText: 'Altın Unvan' },
  { id: 'veteran_100', name: 'Dust II Gazisi', description: 'Toplam 100 düşman ortadan kaldır.', category: 'Kariyer', rewardText: '+500 Kredi' },
  { id: 'gold_nova', name: 'Altın Nova', description: 'Premier ELO puanını 6.000 üzerine çıkar.', category: 'Rütbe', rewardText: 'Nova Rozeti' },
  { id: 'eagle_eye', name: 'Efsanevi Kartal', description: 'Premier ELO puanını 17.000 üzerine çıkar.', category: 'Rütbe', rewardText: 'Kartal Rozeti' },
  { id: 'global_elite', name: 'Küresel Elit', description: 'Premier ELO 25.000 ile zirveye çık.', category: 'Rütbe', rewardText: 'Küresel Taç' },
];

export function createDefaultStrikeSave(): StrikeSaveData {
  return {
    version: 1,
    playTimeSeconds: 0,
    premierElo: 4200,
    matchesPlayed: 0,
    matchesWon: 0,
    kills: 0,
    deaths: 0,
    headshots: 0,
    bombsPlanted: 0,
    bombsDefused: 0,
    wallbangKills: 0,
    credits: 500,
    unlockedSkins: {
      ak47: ['default', 'redline'],
      m4a1s: ['default', 'printstream'],
      awp: ['default'],
      knife: ['default', 'fade'],
    },
    equippedSkins: {
      ak47: 'redline',
      m4a1s: 'printstream',
      knife: 'fade',
    },
    settings: {
      sensitivity: 1.15,
      zoomSensitivity: 0.85,
      fov: 82,
      quality: 'medium',
      volume: 0.78,
      crosshair: {
        color: '#22ff66',
        size: 6,
        thickness: 2,
        gap: 3,
        dot: false,
        outline: true,
        dynamic: true,
        followRecoil: true,
      },
    },
    unlockedAchievements: [],
  };
}

export function loadStrikeSave(): StrikeSaveData {
  const def = createDefaultStrikeSave();
  const loaded = loadGameSave<StrikeSaveData>(GAME_ID, def);
  return {
    ...def,
    ...loaded,
    unlockedSkins: { ...def.unlockedSkins, ...(loaded.unlockedSkins ?? {}) },
    equippedSkins: { ...def.equippedSkins, ...(loaded.equippedSkins ?? {}) },
    settings: {
      ...def.settings,
      ...(loaded.settings ?? {}),
      crosshair: { ...def.settings.crosshair, ...(loaded.settings?.crosshair ?? {}) },
    },
    unlockedAchievements: Array.isArray(loaded.unlockedAchievements) ? loaded.unlockedAchievements : [],
  };
}

export function saveStrikeSave(data: StrikeSaveData): void {
  saveGameSave(GAME_ID, { ...data, lastPlayedAt: new Date().toISOString() });
}

export function unlockWeaponSkin(
  save: StrikeSaveData,
  weaponId: WeaponId,
  skinId: SkinId,
  cost: number,
): StrikeSaveData {
  const cur = save.unlockedSkins[weaponId] ?? ['default'];
  if (cur.includes(skinId)) {
    return {
      ...save,
      equippedSkins: { ...save.equippedSkins, [weaponId]: skinId },
    };
  }
  if (save.credits < cost) return save;
  const nextUnlocked = { ...save.unlockedSkins, [weaponId]: [...cur, skinId] };
  const totalCustom = Object.values(nextUnlocked)
    .flat()
    .filter((id) => id !== 'default').length;
  const ach = new Set(save.unlockedAchievements);
  if (totalCustom >= 3) ach.add('skin_collector');
  return {
    ...save,
    credits: save.credits - cost,
    unlockedSkins: nextUnlocked,
    equippedSkins: { ...save.equippedSkins, [weaponId]: skinId },
    unlockedAchievements: Array.from(ach),
  };
}
