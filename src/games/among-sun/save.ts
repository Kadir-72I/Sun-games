import { loadGameSave, saveGameSave } from '../../engine/storage';
import type { AmongSaveData } from './types';

const GAME_ID = 'among-sun';

const DEFAULT_SAVE: AmongSaveData = {
  playerName: 'Astronot',
  colorId: 'green',
  hatId: 'captain',
  skinId: 'none',
  petId: 'none',
  playTimeSeconds: 0,
  matchesPlayed: 0,
  crewWins: 0,
  impostorWins: 0,
  jesterWins: 0,
  tasksCompleted: 0,
  impostorKills: 0,
  sheriffKills: 0,
  guardianSaves: 0,
  correctEjects: 0,
  sabotagesFixed: 0,
  unlockedAchievements: [],
};

export function loadAmongSave(): AmongSaveData {
  const data = loadGameSave<AmongSaveData>(GAME_ID, DEFAULT_SAVE);
  return {
    ...DEFAULT_SAVE,
    ...data,
    unlockedAchievements: Array.isArray(data.unlockedAchievements)
      ? Array.from(new Set(data.unlockedAchievements.filter((x) => typeof x === 'string')))
      : [],
  };
}

export function saveAmongData(data: AmongSaveData): void {
  saveGameSave(GAME_ID, {
    ...data,
    lastPlayedAt: new Date().toISOString(),
  });
}

export function unlockAmongAchievements(
  save: AmongSaveData,
  ids: string[],
): { next: AmongSaveData; newlyUnlocked: string[] } {
  const set = new Set(save.unlockedAchievements);
  const newlyUnlocked: string[] = [];
  for (const id of ids) {
    if (!set.has(id)) {
      set.add(id);
      newlyUnlocked.push(id);
    }
  }
  const next: AmongSaveData = {
    ...save,
    unlockedAchievements: Array.from(set),
  };
  return { next, newlyUnlocked };
}
