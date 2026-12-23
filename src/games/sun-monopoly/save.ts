import { loadGameSave, saveGameSave } from '../../engine/storage';
import type { MonopolySaveData, MonopolyState } from './types';

export const MONOPOLY_GAME_ID = 'sun-monopoly';

export function createDefaultMonopolySave(): MonopolySaveData {
  return {
    playerName: 'Başkan',
    token: 'crown',
    color: '#10b981',
    matchesPlayed: 0,
    wins: 0,
    totalCashWon: 0,
    totalHousesBuilt: 0,
    totalAuctionsWon: 0,
    totalTradesDone: 0,
    bankruptciesCaused: 0,
    turkeyWins: 0,
    worldWins: 0,
    playTimeSeconds: 0,
    unlockedAchievements: [],
    savedMatch: null,
  };
}

export function loadMonopolySave(): MonopolySaveData {
  return loadGameSave<MonopolySaveData>(MONOPOLY_GAME_ID, createDefaultMonopolySave());
}

export function saveMonopolyData(data: MonopolySaveData): void {
  saveGameSave<MonopolySaveData>(MONOPOLY_GAME_ID, {
    ...data,
    lastPlayedAt: new Date().toISOString(),
  });
}

export function saveMonopolyMatchSnapshot(match: MonopolyState): void {
  const cur = loadMonopolySave();
  saveMonopolyData({ ...cur, savedMatch: match });
}

export function clearMonopolySavedMatch(): void {
  const cur = loadMonopolySave();
  saveMonopolyData({ ...cur, savedMatch: null });
}

export function unlockMonopolyAchievements(
  data: MonopolySaveData,
  candidates: string[],
): { next: MonopolySaveData; newlyUnlocked: string[] } {
  const existing = new Set(data.unlockedAchievements);
  const newlyUnlocked: string[] = [];
  for (const id of candidates) {
    if (!existing.has(id)) {
      existing.add(id);
      newlyUnlocked.push(id);
    }
  }
  return {
    next: { ...data, unlockedAchievements: Array.from(existing) },
    newlyUnlocked,
  };
}
