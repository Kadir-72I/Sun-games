import { loadGameSave, saveGameSave } from '../../engine/storage.ts';
import type { BuckshotSaveData } from './types';

export const BUCKSHOT_GAME_ID = 'buckshot-roulette';
export const LEGACY_BUCKSHOT_SAVE_KEY = 'sun_games_buckshot_v1';
const CENTRAL_STORAGE_KEY = `sun-games:v1:game:${BUCKSHOT_GAME_ID}`;

export function createDefaultBuckshotSave(): BuckshotSaveData {
  return {
    playerName: 'OYUNCU',
    classicWins: 0,
    matchesPlayed: 0,
    bestCashOut: 0,
    highestDoubleSet: 0,
    totalLiveHits: 0,
    totalSelfBlanks: 0,
    doubleOrNothingUnlocked: true,
    unlockedAchievements: [],
    playTimeSeconds: 0,
    lastPlayedAt: 0,
  };
}

function normalizeBuckshotSave(parsed: Partial<BuckshotSaveData>): BuckshotSaveData {
  const def = createDefaultBuckshotSave();
  return {
    ...def,
    ...parsed,
    unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
      ? Array.from(new Set(parsed.unlockedAchievements.filter((x): x is string => typeof x === 'string')))
      : [],
  };
}

export function loadBuckshotSave(): BuckshotSaveData {
  const def = createDefaultBuckshotSave();
  try {
    if (typeof localStorage !== 'undefined') {
      const centralRaw = localStorage.getItem(CENTRAL_STORAGE_KEY);
      if (!centralRaw) {
        const legacyRaw = localStorage.getItem(LEGACY_BUCKSHOT_SAVE_KEY);
        if (legacyRaw) {
          const parsedLegacy = JSON.parse(legacyRaw) as Partial<BuckshotSaveData>;
          const migrated = normalizeBuckshotSave(parsedLegacy);
          saveGameSave(BUCKSHOT_GAME_ID, migrated);
          return migrated;
        }
      }
    }
    const loaded = loadGameSave<BuckshotSaveData>(BUCKSHOT_GAME_ID, def);
    return normalizeBuckshotSave(loaded);
  } catch {
    return def;
  }
}

export function saveBuckshotData(data: BuckshotSaveData): void {
  try {
    const normalized = normalizeBuckshotSave({ ...data, lastPlayedAt: Date.now() });
    saveGameSave(BUCKSHOT_GAME_ID, normalized);
  } catch {
    // ignore storage quota errors
  }
}
