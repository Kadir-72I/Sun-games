import { loadGameSave, saveGameSave } from '../../engine/storage';
import {
  BRAWLER_LIST,
  createInitialQuests,
  createReplacementQuest,
  getSunPassTierReward,
  getUpgradeCostGold,
  STAR_POWER_COST_GOLD,
  STAR_POWER_FREE_LEVEL,
  STARR_DROP_META,
  SUN_PASS_TIER_XP,
} from './data';
import type { BrawlerId, BrawlSaveData, MatchResultSummary, StarrDropRarity } from './types';

export const SUN_BRAWL_GAME_ID = 'sun-brawl';
const LEGACY_SAVE_KEY = 'sun_games_sun_brawl_v1';
const CENTRAL_SAVE_KEY = `sun-games:v1:game:${SUN_BRAWL_GAME_ID}`;

export function createDefaultBrawlSave(): BrawlSaveData {
  const levels = {} as Record<BrawlerId, number>;
  const bTrophies = {} as Record<BrawlerId, number>;
  for (const b of BRAWLER_LIST) {
    levels[b.id] = 1;
    bTrophies[b.id] = 0;
  }
  return {
    trophies: 0,
    highestTrophies: 0,
    gold: 180,
    gems: 35,
    pendingStarrDrops: 1, // Welcome gift Starr Drop on first open!
    passXp: 80,
    passTier: 1,
    claimedPassTiers: [],
    quests: createInitialQuests(),
    brawlerLevels: levels,
    brawlerTrophies: bTrophies,
    unlockedBrawlers: ['roxy', 'revolt'],
    unlockedStarPowers: [],
    claimedMilestones: [],
    selectedBrawler: 'roxy',
    selectedMode: 'showdown',
    botDifficulty: 'normal',
    matchesPlayed: 0,
    matchesWon: 0,
    totalKills: 0,
    totalGoals: 0,
    unlockedAchievements: [],
    lastPlayedAt: 0,
  };
}

function normalizeBrawlSave(parsed: Partial<BrawlSaveData>, def: BrawlSaveData): BrawlSaveData {
  return {
    ...def,
    ...parsed,
    gems: typeof parsed.gems === 'number' ? parsed.gems : def.gems,
    passXp: typeof parsed.passXp === 'number' ? parsed.passXp : def.passXp,
    passTier: typeof parsed.passTier === 'number' && parsed.passTier >= 1 ? parsed.passTier : def.passTier,
    claimedPassTiers: Array.isArray(parsed.claimedPassTiers) ? parsed.claimedPassTiers : [],
    quests:
      Array.isArray(parsed.quests) && parsed.quests.length > 0
        ? parsed.quests
        : def.quests,
    brawlerLevels: { ...def.brawlerLevels, ...(parsed.brawlerLevels ?? {}) },
    brawlerTrophies: { ...def.brawlerTrophies, ...(parsed.brawlerTrophies ?? {}) },
    unlockedBrawlers:
      Array.isArray(parsed.unlockedBrawlers) && parsed.unlockedBrawlers.length > 0
        ? parsed.unlockedBrawlers
        : def.unlockedBrawlers,
    unlockedStarPowers: Array.isArray(parsed.unlockedStarPowers)
      ? parsed.unlockedStarPowers
      : [],
    claimedMilestones: Array.isArray(parsed.claimedMilestones) ? parsed.claimedMilestones : [],
    unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
      ? parsed.unlockedAchievements
      : [],
  };
}

export function loadBrawlSave(): BrawlSaveData {
  const def = createDefaultBrawlSave();
  try {
    const hasCentral = typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(CENTRAL_SAVE_KEY));
    if (hasCentral) {
      const parsed = loadGameSave<BrawlSaveData>(SUN_BRAWL_GAME_ID, def);
      return normalizeBrawlSave(parsed, def);
    }
    // Auto-migrate legacy 'sun_games_sun_brawl_v1' save into central storage + Supabase cloud sync!
    const legacyRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(LEGACY_SAVE_KEY) : null;
    if (legacyRaw) {
      const migrated = normalizeBrawlSave(JSON.parse(legacyRaw) as Partial<BrawlSaveData>, def);
      saveGameSave(SUN_BRAWL_GAME_ID, migrated);
      return migrated;
    }
    return def;
  } catch {
    return def;
  }
}

export function saveBrawlData(data: BrawlSaveData): void {
  try {
    data.highestTrophies = Math.max(data.highestTrophies, data.trophies);
    data.lastPlayedAt = Date.now();
    saveGameSave(SUN_BRAWL_GAME_ID, data);
  } catch {
    // ignore storage quota errors
  }
}

export function addSunPassXp(save: BrawlSaveData, xpGain: number): BrawlSaveData {
  let xp = (save.passXp ?? 0) + xpGain;
  let tier = save.passTier ?? 1;
  while (xp >= SUN_PASS_TIER_XP) {
    xp -= SUN_PASS_TIER_XP;
    tier += 1;
  }
  return {
    ...save,
    passXp: xp,
    passTier: tier,
  };
}

export function applyMatchProgression(save: BrawlSaveData, res: MatchResultSummary): BrawlSaveData {
  const xpGain = (res.won ? 95 : 45) + res.kills * 15;
  const updatedQuests = (save.quests ?? createInitialQuests()).map((q) => {
    if (q.claimed) return q;
    let delta = 0;
    if (q.kind === 'kills') delta = res.kills;
    else if (q.kind === 'wins') delta = res.won ? 1 : 0;
    else if (q.kind === 'damage') delta = Math.round(res.damageDealt);
    else if (q.kind === 'matches') delta = 1;
    return {
      ...q,
      progress: Math.min(q.target, q.progress + delta),
    };
  });

  const next = addSunPassXp(
    {
      ...save,
      trophies: Math.max(0, save.trophies + res.trophiesDelta),
      gold: save.gold + res.goldEarned,
      pendingStarrDrops: save.pendingStarrDrops + (res.starrDropEarned ? 1 : 0),
      brawlerTrophies: {
        ...save.brawlerTrophies,
        [res.brawlerId]: Math.max(0, (save.brawlerTrophies[res.brawlerId] ?? 0) + res.trophiesDelta),
      },
      quests: updatedQuests,
      matchesPlayed: save.matchesPlayed + 1,
      matchesWon: save.matchesWon + (res.won ? 1 : 0),
      totalKills: save.totalKills + res.kills,
      totalGoals: (save.totalGoals ?? 0) + (res.goalsScored ?? 0),
      unlockedAchievements: [...save.unlockedAchievements],
    },
    xpGain,
  );

  const unlock = (id: string) => {
    if (!next.unlockedAchievements.includes(id)) next.unlockedAchievements.push(id);
  };
  if (res.won) unlock('first_win');
  if (res.mode === 'showdown' && res.rank === 1) unlock('showdown_king');
  if (next.totalGoals >= 5) unlock('hat_trick');
  if (res.mode === 'knockout' && res.won) unlock('knockout_ace');
  if (res.mode === 'heist' && res.won) unlock('heist_crusher');
  if (res.hyperUsed) unlock('hyper_master');
  if (next.trophies >= 250) unlock('trophy_250');

  saveBrawlData(next);
  return next;
}

export function hasStarPowerUnlocked(save: BrawlSaveData, brawlerId: BrawlerId): boolean {
  return (
    (save.unlockedStarPowers ?? []).includes(brawlerId) ||
    (save.brawlerLevels[brawlerId] ?? 1) >= STAR_POWER_FREE_LEVEL
  );
}

export function unlockStarPower(
  save: BrawlSaveData,
  brawlerId: BrawlerId,
): { ok: boolean; save: BrawlSaveData; msg: string } {
  const spList = save.unlockedStarPowers ?? [];
  if (spList.includes(brawlerId)) {
    return { ok: false, save, msg: 'Yıldız Gücü zaten aktif!' };
  }
  const lvl = save.brawlerLevels[brawlerId] ?? 1;
  const free = lvl >= STAR_POWER_FREE_LEVEL;
  if (!free && save.gold < STAR_POWER_COST_GOLD) {
    return {
      ok: false,
      save,
      msg: `Sv.${STAR_POWER_FREE_LEVEL} ol (ücretsiz) veya ${STAR_POWER_COST_GOLD} Altın biriktir!`,
    };
  }
  const next: BrawlSaveData = {
    ...save,
    gold: free ? save.gold : save.gold - STAR_POWER_COST_GOLD,
    unlockedStarPowers: [...spList, brawlerId],
    unlockedAchievements: [...save.unlockedAchievements],
  };
  if (!next.unlockedAchievements.includes('star_power_owner')) {
    next.unlockedAchievements.push('star_power_owner');
  }
  saveBrawlData(next);
  return {
    ok: true,
    save: next,
    msg: free ? 'Yıldız Gücü ücretsiz açıldı!' : 'Yıldız Gücü satın alındı ve aktifleştirildi!',
  };
}

export function claimQuestReward(
  save: BrawlSaveData,
  questId: string,
): { ok: boolean; save: BrawlSaveData; msg: string } {
  const q = save.quests.find((item) => item.id === questId);
  if (!q || q.claimed || q.progress < q.target) {
    return { ok: false, save, msg: 'Görev henüz tamamlanmadı!' };
  }
  const idx = save.quests.indexOf(q);
  const replacement = createReplacementQuest(q.kind, save.matchesPlayed + idx + 1);
  const nextQuests = save.quests.map((item) => (item.id === questId ? replacement : item));
  const next = addSunPassXp(
    {
      ...save,
      gold: save.gold + q.rewardGold,
      quests: nextQuests,
    },
    q.rewardXp,
  );
  saveBrawlData(next);
  return {
    ok: true,
    save: next,
    msg: `+${q.rewardGold} Altın & +${q.rewardXp} Pass XP alındı!`,
  };
}

export function claimSunPassTier(
  save: BrawlSaveData,
  tier: number,
): { ok: boolean; save: BrawlSaveData; msg: string } {
  if (tier < 1 || tier > save.passTier || save.claimedPassTiers.includes(tier)) {
    return { ok: false, save, msg: 'Bu kademe henüz açılmadı.' };
  }
  const reward = getSunPassTierReward(tier);
  const next: BrawlSaveData = {
    ...save,
    claimedPassTiers: [...save.claimedPassTiers, tier],
  };
  if (reward.type === 'gold') next.gold += reward.amount;
  else if (reward.type === 'gems') next.gems += reward.amount;
  else if (reward.type === 'starr_drop') next.pendingStarrDrops += reward.amount;
  saveBrawlData(next);
  return { ok: true, save: next, msg: `Sun Pass Kademe ${tier}: ${reward.label} alındı!` };
}

export function buyStarrDropWithGems(
  save: BrawlSaveData,
  cost = 25,
): { ok: boolean; save: BrawlSaveData; msg: string } {
  if (save.gems < cost) {
    return { ok: false, save, msg: `Yetersiz Elmas (${cost} Elmas gerekir)!` };
  }
  const next: BrawlSaveData = {
    ...save,
    gems: save.gems - cost,
    pendingStarrDrops: save.pendingStarrDrops + 1,
  };
  saveBrawlData(next);
  return { ok: true, save: next, msg: '1x Yıldız Hediyesi satın alındı!' };
}

export function upgradeBrawlerLevel(
  save: BrawlSaveData,
  brawlerId: BrawlerId,
): { ok: boolean; save: BrawlSaveData; msg: string } {
  const cur = save.brawlerLevels[brawlerId] ?? 1;
  if (cur >= 11) return { ok: false, save, msg: 'Zaten maksimum Seviye 11!' };
  const cost = getUpgradeCostGold(cur);
  if (save.gold < cost) return { ok: false, save, msg: `Yetersiz Altın (${cost} gerekir)!` };
  const next: BrawlSaveData = {
    ...save,
    gold: save.gold - cost,
    brawlerLevels: { ...save.brawlerLevels, [brawlerId]: cur + 1 },
    unlockedAchievements: [...save.unlockedAchievements],
  };
  if (cur + 1 >= 11 && !next.unlockedAchievements.includes('max_power')) {
    next.unlockedAchievements.push('max_power');
  }
  saveBrawlData(next);
  return { ok: true, save: next, msg: `Seviye ${cur + 1} oldu! (+%10 Can & Hasar)` };
}

export function unlockBrawlerWithGold(
  save: BrawlSaveData,
  brawlerId: BrawlerId,
): { ok: boolean; save: BrawlSaveData; msg: string } {
  if (save.unlockedBrawlers.includes(brawlerId)) return { ok: false, save, msg: 'Zaten açık!' };
  const spec = BRAWLER_LIST.find((b) => b.id === brawlerId);
  if (!spec) return { ok: false, save, msg: 'Bulunamadı.' };
  if (save.gold < spec.unlockCostGold) {
    return { ok: false, save, msg: `${spec.unlockCostGold} Altın gerekli!` };
  }
  const next: BrawlSaveData = {
    ...save,
    gold: save.gold - spec.unlockCostGold,
    unlockedBrawlers: [...save.unlockedBrawlers, brawlerId],
    selectedBrawler: brawlerId,
    unlockedAchievements: [...save.unlockedAchievements],
  };
  if (next.unlockedBrawlers.length >= 5 && !next.unlockedAchievements.includes('collector_5')) {
    next.unlockedAchievements.push('collector_5');
  }
  saveBrawlData(next);
  return { ok: true, save: next, msg: `${spec.name} kadrona katıldı!` };
}

const RARITY_ORDER: StarrDropRarity[] = ['rare', 'super_rare', 'epic', 'mythic', 'legendary'];

export function rollNextStarrDropRarity(current: StarrDropRarity): StarrDropRarity {
  const idx = RARITY_ORDER.indexOf(current);
  if (idx < 0 || idx >= RARITY_ORDER.length - 1) return current;
  // Exciting Brawl Stars-like tap upgrade probabilities!
  const upgradeChances = [0.52, 0.4, 0.3, 0.22];
  if (Math.random() < upgradeChances[idx]) {
    return RARITY_ORDER[idx + 1];
  }
  return current;
}

export interface StarrDropRewardResult {
  save: BrawlSaveData;
  rewardKind: 'gold' | 'gems' | 'brawler' | 'level_up';
  goldAmount?: number;
  gemsAmount?: number;
  prevGold?: number;
  prevGems?: number;
  brawlerId?: BrawlerId;
  prevLevel?: number;
  newLevel?: number;
  title: string;
  subtitle: string;
}

export function resolveStarrDropReward(
  save: BrawlSaveData,
  rarity: StarrDropRarity,
): StarrDropRewardResult {
  const meta = STARR_DROP_META[rarity];
  const next: BrawlSaveData = {
    ...save,
    pendingStarrDrops: Math.max(0, save.pendingStarrDrops - 1),
    unlockedBrawlers: [...save.unlockedBrawlers],
    brawlerLevels: { ...save.brawlerLevels },
    unlockedAchievements: [...save.unlockedAchievements],
  };

  // 1. New Brawler Unlock roll!
  const locked = BRAWLER_LIST.filter((b) => !next.unlockedBrawlers.includes(b.id));
  if (locked.length > 0 && Math.random() < meta.brawlerChance) {
    const picked = locked[Math.floor(Math.random() * locked.length)];
    next.unlockedBrawlers.push(picked.id);
    if (next.unlockedBrawlers.length >= 5 && !next.unlockedAchievements.includes('collector_5')) {
      next.unlockedAchievements.push('collector_5');
    }
    saveBrawlData(next);
    return {
      save: next,
      rewardKind: 'brawler',
      brawlerId: picked.id,
      title: picked.name,
      subtitle: `${picked.title} • ${picked.role}`,
    };
  }

  // 2. Instant Free Power Level Up (Epic / Mythic / Legendary)
  const upgradable = next.unlockedBrawlers.filter((id) => (next.brawlerLevels[id] ?? 1) < 11);
  const levelUpChance = rarity === 'legendary' ? 0.55 : rarity === 'mythic' ? 0.42 : rarity === 'epic' ? 0.24 : 0;
  if (upgradable.length > 0 && Math.random() < levelUpChance) {
    const bid = upgradable[Math.floor(Math.random() * upgradable.length)];
    const prevLevel = next.brawlerLevels[bid] ?? 1;
    const newLevel = prevLevel + 1;
    next.brawlerLevels[bid] = newLevel;
    if (newLevel >= 11 && !next.unlockedAchievements.includes('max_power')) {
      next.unlockedAchievements.push('max_power');
    }
    saveBrawlData(next);
    const sp = BRAWLER_LIST.find((b) => b.id === bid)!;
    return {
      save: next,
      rewardKind: 'level_up',
      brawlerId: bid,
      prevLevel,
      newLevel,
      title: `${sp.name} GÜÇLENDİ!`,
      subtitle: `Ücretsiz Güç Seviyesi Yükseltmesi (+%10 Can & Hasar)`,
    };
  }

  // 3. Sparkling Gems roll (22% chance on Rare+, higher amounts on higher rarities!)
  if (Math.random() < 0.24) {
    const gemRanges: Record<StarrDropRarity, [number, number]> = {
      rare: [8, 14],
      super_rare: [14, 22],
      epic: [24, 38],
      mythic: [40, 60],
      legendary: [75, 110],
    };
    const [gMin, gMax] = gemRanges[rarity];
    const gemsAmount = Math.round(gMin + Math.random() * (gMax - gMin));
    const prevGems = save.gems ?? 0;
    next.gems = prevGems + gemsAmount;
    saveBrawlData(next);
    return {
      save: next,
      rewardKind: 'gems',
      gemsAmount,
      prevGems,
      title: `+${gemsAmount} ELMAS`,
      subtitle: 'Mağazada ekstra Yıldız Hediyesi açmak için harca!',
    };
  }

  // 4. Gold Pile reward!
  const goldAmount = Math.round(meta.goldMin + Math.random() * (meta.goldMax - meta.goldMin));
  const prevGold = save.gold;
  next.gold += goldAmount;
  saveBrawlData(next);
  return {
    save: next,
    rewardKind: 'gold',
    goldAmount,
    prevGold,
    title: `+${goldAmount} ALTIN`,
    subtitle: 'Savaşçılarını güçlendirmek veya yeni kahraman açmak için harca!',
  };
}
