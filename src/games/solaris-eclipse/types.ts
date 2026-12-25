export type HeroId = 'paladin' | 'oracle' | 'reaper' | 'berserker' | 'archer' | 'engineer';
export type BiomeId = 'temple' | 'desert' | 'citadel' | 'endless' | 'magma' | 'void';
export type DifficultyId = 'normal' | 'hard' | 'eclipse';
export type CardRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'divine';

export type SpellId =
  | 'orbitals'
  | 'chain'
  | 'nova'
  | 'homing'
  | 'aura'
  | 'meteor'
  | 'blackhole'
  | 'laser'
  | 'phoenix'
  | 'turret';

export type PassiveId =
  | 'might'
  | 'haste'
  | 'crit'
  | 'vitality'
  | 'swiftness'
  | 'magnet'
  | 'luck'
  | 'vampirism';

export type BoonId =
  | 'dash_blast'
  | 'crit_spark'
  | 'shield_pulse'
  | 'solar_decoy'
  | 'crit_vortex'
  | 'ember_streak'
  | 'double_level'
  | 'supernova_heart'
  | 'time_lord'
  | 'immortal_blood'
  | 'golden_rain'
  | 'all_spells_up'
  | 'divine_seal'
  | 'divine_smite'
  | 'divine_phoenix'
  | 'divine_chronos';

export type SkillNodeId =
  | 'vitality'
  | 'power'
  | 'agility'
  | 'critMastery'
  | 'cooldown'
  | 'greed'
  | 'armor'
  | 'revive'
  | 'luck'
  | 'reroll';

export interface DifficultyDefinition {
  id: DifficultyId;
  name: string;
  tagline: string;
  enemyHpMult: number;
  enemyDmgMult: number;
  enemySpeedMult: number;
  spawnCountMult: number;
  essenceMult: number;
  rarityBonus: number;
  color: string;
}

export interface HeroDefinition {
  id: HeroId;
  name: string;
  title: string;
  role: string;
  summary: string;
  primaryName: string;
  primaryShort: string;
  passiveName: string;
  passiveDesc: string;
  activeName: string;
  activeShort: string;
  activeCooldown: number;
  defaultSpell: SpellId;
  color: string;
  secondaryColor: string;
  unlockCost: number;
  stats: {
    maxHp: number;
    speed: number;
    damage: number;
    attackRate: number;
    critChance: number;
    dashCooldown: number;
  };
}

export interface BiomeDefinition {
  id: BiomeId;
  name: string;
  subtitle: string;
  description: string;
  difficultyLabel: string;
  arenaRadius: number;
  sizeLabel: string;
  totalWaves: number;
  bossEveryWaves: number;
  bossName: string;
  bossTitle: string;
  essenceMultiplier: number;
  difficultyScale: number;
  unlockCost: number;
  essenceExclusive?: boolean; // only purchasable with Güneş Özü
  requiredBiome?: BiomeId;
  specialFeature?: string;
  palette: {
    bg: string;
    floorA: string;
    floorB: string;
    grid: string;
    rune: string;
    ambient: string;
    fog: string;
    accent: string;
  };
}

export interface SpellDefinition {
  id: SpellId;
  name: string;
  evolvedName: string;
  evolvedSummary: string;
  evolvedTags: string[];
  requiredPassive: PassiveId;
  baseRarity: CardRarity;
  unlockCost: number; // >0 means Essence-exclusive Arcane Vault spell
  color: string;
  shortSummary: string;
  levelTags: string[][];
}

export interface PassiveDefinition {
  id: PassiveId;
  name: string;
  baseRarity: CardRarity;
  color: string;
  shortSummary: string;
  tagsPerLevel: string[];
  maxLevel: number;
}

export interface BoonDefinition {
  id: BoonId;
  name: string;
  rarity: CardRarity;
  shortSummary: string;
  tags: string[];
  color: string;
  maxStacks: number;
}

export interface SkillNodeDefinition {
  id: SkillNodeId;
  name: string;
  description: string;
  maxRank: number;
  baseCost: number;
  costStep: number;
  effectPerRank: string;
  category: 'combat' | 'meta';
}

export interface AchievementDefinition {
  id: string;
  name: string;
  description: string;
  rewardEssence: number;
}

export interface SolarisSaveData {
  essence: number;
  totalEssenceEarned: number;
  totalKills: number;
  totalRuns: number;
  totalPlayTimeSeconds: number;
  bestKillsInRun: number;
  bestEndlessWave: number;
  bestEndlessSeconds: number;
  highestLevelReached: number;
  unlockedHeroes: HeroId[];
  unlockedBiomes: BiomeId[];
  unlockedSpells: SpellId[];
  clearedBiomes: BiomeId[];
  skillRanks: Record<SkillNodeId, number>;
  unlockedAchievements: string[];
  lastHero: HeroId;
  lastBiome: BiomeId;
  lastDifficulty: DifficultyId;
  selectedStartingSpell: SpellId | 'hero_default';
  lastPlayedAt?: string;
}

export interface UpgradeChoice {
  id: string;
  kind: 'spell' | 'passive' | 'evolution' | 'boon' | 'heal';
  rarity: CardRarity;
  spellId?: SpellId;
  passiveId?: PassiveId;
  boonId?: BoonId;
  bonusLevels?: number; // e.g. Rare/Epic roll grants extra bonus stat or +2 level
  title: string;
  shortSummary: string;
  tags: string[];
  synergyHint?: string;
  color: string;
  currentLevel?: number;
  nextLevel?: number;
  isEvolution?: boolean;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  shield: number;
  xp: number;
  xpToNext: number;
  level: number;
  elapsed: number;
  wave: number;
  totalWaves: number;
  bossEveryWaves: number;
  waveEnemiesRemaining: number;
  waveEnemiesTotal: number;
  isWaveBoss: boolean;
  isIntermission: boolean;
  intermissionTimer: number;
  isEndless: boolean;
  difficultyName: string;
  kills: number;
  essenceEarned: number;
  dashCooldownRatio: number;
  activeCooldownRatio: number;
  activeCooldownSeconds: number;
  activeName: string;
  comboCount: number;
  comboTimer: number;
  spells: { id: SpellId; level: number; evolved: boolean }[];
  passives: { id: PassiveId; level: number }[];
  boonsCount: number;
  boss: {
    name: string;
    title: string;
    hp: number;
    maxHp: number;
    phase: number;
    count: number;
  } | null;
  shrineProgress: number;
  bannerText: string | null;
  bannerSubtext: string | null;
  revivesLeft: number;
  rerollsLeft: number;
}

export interface RunSummary {
  victory: boolean;
  heroId: HeroId;
  biomeId: BiomeId;
  difficultyId: DifficultyId;
  elapsed: number;
  waveReached: number;
  kills: number;
  level: number;
  essenceEarned: number;
  damageDealt: number;
  bossDefeated: boolean;
  divineCardsFound: number;
  newAchievements: AchievementDefinition[];
  newlyUnlockedBiome?: BiomeId;
}
