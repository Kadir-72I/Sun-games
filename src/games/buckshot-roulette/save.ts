import type { BuckshotSaveData } from './types';

export const BUCKSHOT_GAME_ID = 'buckshot-roulette';
const SAVE_KEY = 'sun_games_buckshot_v1';

export function createDefaultBuckshotSave(): BuckshotSaveData {
  return {
    playerName: 'OYUNCU',
    classicWins: 0,
    matchesPlayed: 0,
    bestCashOut: 0,
    highestDoubleSet: 0,
    totalLiveHits: 0,
    totalSelfBlanks: 0,
    doubleOrNothingUnlocked: true, // Playable right away from lobby pill bottle, tracked on wins!
    unlockedAchievements: [],
    playTimeSeconds: 0,
    lastPlayedAt: 0,
  };
}

export function loadBuckshotSave(): BuckshotSaveData {
  const def = createDefaultBuckshotSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<BuckshotSaveData>;
    return {
      ...def,
      ...parsed,
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? parsed.unlockedAchievements
        : [],
    };
  } catch {
    return def;
  }
}

export function saveBuckshotData(data: BuckshotSaveData): void {
  try {
    data.lastPlayedAt = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}
