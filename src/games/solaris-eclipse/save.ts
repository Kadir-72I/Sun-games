import { loadGameSave, saveGameSave } from '../../engine/storage';
import {
  BASE_UNLOCKED_SPELLS,
  BIOMES,
  DEFAULT_SOLARIS_SAVE,
  DIFFICULTIES,
  HEROES,
  SKILL_TREE,
  SPELLS,
} from './data';
import type { BiomeId, DifficultyId, HeroId, SkillNodeId, SolarisSaveData, SpellId } from './types';

export const SOLARIS_GAME_ID = 'solaris-eclipse';

function safeNonNeg(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return n < 0 ? 0 : Math.floor(n);
}

export function loadSolarisSave(): SolarisSaveData {
  const loaded = loadGameSave<SolarisSaveData>(SOLARIS_GAME_ID, DEFAULT_SOLARIS_SAVE);

  const validHeroIds = new Set<string>(HEROES.map((h) => h.id));
  const validBiomeIds = new Set<string>(BIOMES.map((b) => b.id));
  const validSpellIds = new Set<string>(Object.keys(SPELLS));
  const validDiffIds = new Set<string>(DIFFICULTIES.map((d) => d.id));

  const rawRanks = (loaded.skillRanks && typeof loaded.skillRanks === 'object' ? loaded.skillRanks : {}) as Partial<
    Record<SkillNodeId, unknown>
  >;
  const skillRanks = { ...DEFAULT_SOLARIS_SAVE.skillRanks };
  for (const node of SKILL_TREE) {
    const r = safeNonNeg(rawRanks[node.id], 0);
    skillRanks[node.id] = Math.min(node.maxRank, r);
  }

  const unlockedHeroes = Array.from(
    new Set([
      ...DEFAULT_SOLARIS_SAVE.unlockedHeroes,
      ...(Array.isArray(loaded.unlockedHeroes) ? loaded.unlockedHeroes : []),
    ]),
  ).filter((id): id is HeroId => validHeroIds.has(id));

  const unlockedBiomes = Array.from(
    new Set([
      ...DEFAULT_SOLARIS_SAVE.unlockedBiomes,
      ...(Array.isArray(loaded.unlockedBiomes) ? loaded.unlockedBiomes : []),
    ]),
  ).filter((id): id is BiomeId => validBiomeIds.has(id));

  const unlockedSpells = Array.from(
    new Set([
      ...BASE_UNLOCKED_SPELLS,
      ...(Array.isArray(loaded.unlockedSpells) ? loaded.unlockedSpells : []),
    ]),
  ).filter((id): id is SpellId => validSpellIds.has(id));

  const clearedBiomes = Array.from(
    new Set(Array.isArray(loaded.clearedBiomes) ? loaded.clearedBiomes : []),
  ).filter((id): id is BiomeId => validBiomeIds.has(id));

  const unlockedAchievements = Array.from(
    new Set(
      (Array.isArray(loaded.unlockedAchievements) ? loaded.unlockedAchievements : []).filter(
        (x): x is string => typeof x === 'string',
      ),
    ),
  );

  const lastHero: HeroId =
    typeof loaded.lastHero === 'string' && validHeroIds.has(loaded.lastHero)
      ? (loaded.lastHero as HeroId)
      : 'paladin';

  const lastBiome: BiomeId =
    typeof loaded.lastBiome === 'string' && validBiomeIds.has(loaded.lastBiome)
      ? (loaded.lastBiome as BiomeId)
      : 'temple';

  const lastDifficulty: DifficultyId =
    typeof loaded.lastDifficulty === 'string' && validDiffIds.has(loaded.lastDifficulty)
      ? (loaded.lastDifficulty as DifficultyId)
      : 'normal';

  const selectedStartingSpell: SpellId | 'hero_default' =
    loaded.selectedStartingSpell === 'hero_default' ||
    (typeof loaded.selectedStartingSpell === 'string' &&
      unlockedSpells.includes(loaded.selectedStartingSpell as SpellId))
      ? (loaded.selectedStartingSpell as SpellId | 'hero_default')
      : 'hero_default';

  return {
    essence: safeNonNeg(loaded.essence, DEFAULT_SOLARIS_SAVE.essence),
    totalEssenceEarned: safeNonNeg(loaded.totalEssenceEarned, DEFAULT_SOLARIS_SAVE.totalEssenceEarned),
    totalKills: safeNonNeg(loaded.totalKills, 0),
    totalRuns: safeNonNeg(loaded.totalRuns, 0),
    totalPlayTimeSeconds: safeNonNeg(loaded.totalPlayTimeSeconds, 0),
    bestKillsInRun: safeNonNeg(loaded.bestKillsInRun, 0),
    bestEndlessWave: safeNonNeg(loaded.bestEndlessWave, 0),
    bestEndlessSeconds: safeNonNeg(loaded.bestEndlessSeconds, 0),
    highestLevelReached: Math.max(1, safeNonNeg(loaded.highestLevelReached, 1)),
    unlockedHeroes,
    unlockedBiomes,
    unlockedSpells,
    clearedBiomes,
    skillRanks,
    unlockedAchievements,
    lastHero,
    lastBiome,
    lastDifficulty,
    selectedStartingSpell,
    lastPlayedAt: typeof loaded.lastPlayedAt === 'string' ? loaded.lastPlayedAt : undefined,
  };
}

export function saveSolarisSave(data: SolarisSaveData): void {
  saveGameSave(SOLARIS_GAME_ID, {
    ...data,
    lastPlayedAt: new Date().toISOString(),
  });
}
