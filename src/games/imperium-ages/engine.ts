import { clamp } from '../../engine/math';
import {
  buildAllNationResourceSummaries,
  buildProvincesByOwner,
  bulkBuildStructure,
  bulkRebuildAllProvinces,
  changeNationIdeology,
  getFocusModifiers,
  getNationIdeology,
  getNationIdeologyId,
  getNationResourceSummary,
  type NationResourceSummary,
  proposeResourceTrade,
  setCitySpecialization,
  tickExpansionSystems,
  toggleNavalBlockade,
  unlockNationalFocus,
  upgradeCounterIntel,
} from './expansionEngine';

export { buildAllNationResourceSummaries, buildProvincesByOwner };
import { getLeaderInfo } from './leaders';
import {
  ALT_2026_NATIONS,
  ARMY_DOCTRINES,
  BUILDINGS,
  deterministicNationColor,
  ECONOMIC_CYCLE_META,
  ERA_POP_MULTIPLIER,
  FORMABLE_NATIONS,
  getAuthenticScenarioIdeology,
  inferIdeologyId,
  LAWS,
  LEGACY_PERKS,
  MEGA_PROJECTS,
  NATIONAL_FOCUSES,
  RESOURCE_META,
  SCENARIO_EMPIRES,
  SCENARIOS,
  TERRAIN_META,
} from './scenarios';
import type {
  AdvisorRole,
  AiAggression,
  ArmyDoctrine,
  BattleReport,
  BuildingId,
  DifficultyLevel,
  DiplomacyRelation,
  DiplomaticEvaluation,
  DiplomaticFactor,
  HistoricalEventChoice,
  ImperiumGameState,
  IncomingOffer,
  LawId,
  LegacyPerkId,
  NationState,
  PeaceDealProposal,
  ProvinceGeometry,
  ProvinceState,
  ScenarioId,
  TechAllocation,
  TurnVisualEvent,
  WarState,
} from './types';
import { getWorldMap, TURKISH_COUNTRY_NAMES } from './worldMap';

export function isHumanNation(state: ImperiumGameState, nationId: string): boolean {
  if (Array.isArray(state.humanNationIds) && state.humanNationIds.length > 0) {
    return state.humanNationIds.includes(nationId);
  }
  return nationId === state.playerNationId;
}

export function relKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function getRelation(state: ImperiumGameState, a: string, b: string): DiplomacyRelation {
  const key = relKey(a, b);
  if (!state.relations[key]) {
    state.relations[key] = {
      score: 0,
      allied: false,
      nonAggressionUntilTurn: 0,
      truceUntilTurn: 0,
    };
  }
  return state.relations[key];
}

/**
 * Removes completely neutral default relations so state JSON & multiplayer syncs
 * stay compact (~840 KB instead of bloating to 2.1+ MB over 30+ turns!).
 */
export function pruneNeutralRelations(state: ImperiumGameState): void {
  const rels = state.relations;
  for (const key of Object.keys(rels)) {
    const r = rels[key];
    if (
      r &&
      r.score === 0 &&
      !r.allied &&
      r.nonAggressionUntilTurn <= state.turn &&
      r.truceUntilTurn <= state.turn &&
      (r.militaryAccessUntilTurn ?? 0) <= state.turn &&
      (r.reparationsUntilTurn ?? 0) <= state.turn
    ) {
      delete rels[key];
    }
  }
}

export function isCoastalProvince(provId: string): boolean {
  const { byId, citiesByCountry } = getWorldMap();
  const geo = byId[provId];
  if (!geo) return false;
  if (geo.seaNeighbors.length > 0) return true;
  if (geo.isCountryCapital) {
    const siblings = citiesByCountry[geo.countryId] ?? [];
    return siblings.some((cid) => (byId[cid]?.seaNeighbors.length ?? 0) > 0);
  }
  return false;
}

export function getNationNavalPower(
  state: ImperiumGameState,
  nationId: string,
  index?: NationProvinceIndex,
): number {
  const nation = state.nations[nationId];
  if (!nation || nation.eliminated) return 0;
  const provs = index ? (index.owned[nationId] ?? []) : getNationProvinces(state, nationId);
  let ports = 0;
  let coastalCities = 0;
  for (let i = 0; i < provs.length; i++) {
    const p = provs[i];
    if (p.controllerId !== nationId) continue;
    ports += p.buildings.port ?? 0;
    if (isCoastalProvince(p.id)) coastalCities++;
  }
  if (coastalCities === 0 && ports === 0) return 0;
  return Math.round(ports * 100 + coastalCities * 14 + nation.techLevel * 12);
}

export function getHumanNationIds(state: ImperiumGameState): string[] {
  if (Array.isArray(state.humanNationIds) && state.humanNationIds.length > 0) {
    return state.humanNationIds.filter((id) => Boolean(state.nations[id] && !state.nations[id].eliminated));
  }
  return state.nations[state.playerNationId] ? [state.playerNationId] : [];
}

export function findWarBetween(state: ImperiumGameState, a: string, b: string): WarState | undefined {
  return state.wars.find(
    (w) =>
      (w.attackerId === a && w.defenderId === b) ||
      (w.attackerId === b && w.defenderId === a),
  );
}

export function areAtWar(state: ImperiumGameState, a: string, b: string): boolean {
  return Boolean(findWarBetween(state, a, b));
}

export function getNationProvinces(state: ImperiumGameState, nationId: string): ProvinceState[] {
  return Object.values(state.provinces).filter((p) => p.ownerId === nationId);
}

export function getControlledProvinces(state: ImperiumGameState, nationId: string): ProvinceState[] {
  return Object.values(state.provinces).filter((p) => p.controllerId === nationId);
}

export function getNationTotalArmy(state: ImperiumGameState, nationId: string): number {
  let sum = 0;
  for (const p of Object.values(state.provinces)) {
    if (p.controllerId === nationId) sum += p.armies;
  }
  for (const o of state.pendingOrders) {
    if (o.nationId === nationId) sum += o.troops;
  }
  return sum;
}

export function getInflationMultiplier(nation: NationState): number {
  return 1 + Math.max(0, nation.inflation) / 100;
}

/**
 * Maps realistic million-scale nation populations to clean, readable army manpower pools
 * (e.g. Armenia 3M -> ~5.1k, Türkiye 85M -> ~33.6k, USA 336M -> ~72.5k, China 1.4B -> 95k).
 */
export function computeNationMaxManpower(totalPopulation: number, capMult = 1.0): number {
  const scaled = Math.pow(Math.max(40_000, totalPopulation) / 1000, 0.56) * 58 * capMult;
  return clamp(Math.round(scaled), 2200, 110_000);
}

export function getProvinceSupplyLimit(prov: ProvinceState, geo?: ProvinceGeometry): number {
  const base =
    3200 +
    prov.buildings.farm * 1300 +
    (prov.buildings.port ?? 0) * 650 +
    prov.development * 380 +
    (prov.isCapital ? 1500 : 0);
  if (!geo) return base;
  const harsh =
    geo.terrain === 'mountains' || geo.terrain === 'desert' || geo.terrain === 'tundra'
      ? 0.72
      : geo.terrain === 'jungle'
        ? 0.8
        : 1.0;
  return Math.round(base * harsh);
}

function getAiBonus(difficulty: DifficultyLevel, isPlayer: boolean) {
  if (isPlayer) return { eco: 1, manpower: 1, combat: 1, inflationRelief: 0 };
  if (difficulty === 'legendary') return { eco: 1.45, manpower: 1.45, combat: 1.18, inflationRelief: 0.6 };
  if (difficulty === 'hard') return { eco: 1.22, manpower: 1.25, combat: 1.1, inflationRelief: 0.35 };
  return { eco: 1.0, manpower: 1.05, combat: 1.0, inflationRelief: 0.15 };
}

export interface NationProvinceIndex {
  owned: Record<string, ProvinceState[]>;
  controlled: Record<string, ProvinceState[]>;
  armies: Record<string, number>;
  hasIron: Record<string, boolean>;
  tradePacts: Record<string, number>;
  embargoes: Record<string, number>;
  reparations: Record<string, number>;
  vassalsByOverlord?: Record<string, NationState[]>;
}

export function buildNationProvinceIndex(state: ImperiumGameState): NationProvinceIndex {
  const { byId } = getWorldMap();
  const owned: Record<string, ProvinceState[]> = {};
  const controlled: Record<string, ProvinceState[]> = {};
  const armies: Record<string, number> = {};
  const hasIron: Record<string, boolean> = {};
  const tradePacts: Record<string, number> = {};
  const embargoes: Record<string, number> = {};
  const reparations: Record<string, number> = {};
  const vassalsByOverlord: Record<string, NationState[]> = {};

  for (const p of Object.values(state.provinces)) {
    if (p.isSea) {
      if (p.controllerId !== 'SEA' && p.armies > 0) {
        if (!controlled[p.controllerId]) controlled[p.controllerId] = [];
        controlled[p.controllerId].push(p);
        armies[p.controllerId] = (armies[p.controllerId] ?? 0) + p.armies;
      }
      continue;
    }
    if (!owned[p.ownerId]) owned[p.ownerId] = [];
    owned[p.ownerId].push(p);

    if (!controlled[p.controllerId]) controlled[p.controllerId] = [];
    controlled[p.controllerId].push(p);

    armies[p.controllerId] = (armies[p.controllerId] ?? 0) + p.armies;
    if (byId[p.id]?.resource === 'iron') hasIron[p.ownerId] = true;
  }
  for (const o of state.pendingOrders) {
    armies[o.nationId] = (armies[o.nationId] ?? 0) + o.troops;
  }
  for (const n of Object.values(state.nations)) {
    if (n.eliminated) continue;
    const overlord = n.puppetOf || n.vassalOf;
    if (overlord) {
      if (!vassalsByOverlord[overlord]) vassalsByOverlord[overlord] = [];
      vassalsByOverlord[overlord].push(n);
      if (n.vassalOf && n.puppetOf && n.vassalOf !== n.puppetOf) {
        if (!vassalsByOverlord[n.vassalOf]) vassalsByOverlord[n.vassalOf] = [];
        vassalsByOverlord[n.vassalOf].push(n);
      }
    }
  }
  // Pre-index relations ONCE per turn instead of O(N * R) inside calculateNationFinances!
  for (const [rk, rel] of Object.entries(state.relations)) {
    const [aId, bId] = rk.split('|');
    const aAlive = !state.nations[aId]?.eliminated;
    const bAlive = !state.nations[bId]?.eliminated;
    if (!aAlive || !bAlive) continue;
    if ((rel.tradePactUntilTurn ?? 0) >= state.turn && !areAtWar(state, aId, bId)) {
      tradePacts[aId] = (tradePacts[aId] ?? 0) + 1;
      tradePacts[bId] = (tradePacts[bId] ?? 0) + 1;
    }
    if (rel.embargoBy?.length) {
      if (rel.embargoBy.includes(bId)) embargoes[aId] = (embargoes[aId] ?? 0) + 1;
      if (rel.embargoBy.includes(aId)) embargoes[bId] = (embargoes[bId] ?? 0) + 1;
    }
    if (rel.reparationsFrom && rel.reparationsUntilTurn && rel.reparationsUntilTurn > state.turn) {
      const payerId = rel.reparationsFrom;
      const receiverId = payerId === aId ? bId : aId;
      const payerProvs = owned[payerId] ?? [];
      const repAmt = Math.min(200, Math.round(payerProvs.reduce((s, p) => s + p.economy * 0.022, 0) + 14));
      reparations[receiverId] = (reparations[receiverId] ?? 0) + repAmt;
      reparations[payerId] = (reparations[payerId] ?? 0) - repAmt;
    }
  }
  return { owned, controlled, armies, hasIron, tradePacts, embargoes, reparations, vassalsByOverlord };
}

/**
 * AoH2-style Fog of War: returns the Set of province IDs whose army counts
 * `viewerId` is allowed to see (own/friendly + direct neighbors + watchtower range).
 */
export function getVisibleArmyProvinceIds(state: ImperiumGameState, viewerId: string): Set<string> {
  const { byId } = getWorldMap();
  const visible = new Set<string>();
  const queue: { id: string; depth: number }[] = [];
  const spyTargets = new Set(state.nations[viewerId]?.spyTargetIds ?? []);

  for (const p of Object.values(state.provinces)) {
    if (spyTargets.has(p.controllerId) || spyTargets.has(p.ownerId)) {
      visible.add(p.id);
    }
    if (p.controllerId === viewerId || hasFriendlyAccess(state, viewerId, p.controllerId)) {
      visible.add(p.id);
      const maxRange = 1 + (p.buildings?.watchtower ?? 0); // 1 hop base, up to 4 hops with Watchtower lv3!
      queue.push({ id: p.id, depth: maxRange });
    }
  }
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur.depth <= 0) continue;
    const nbrs = byId[cur.id]?.neighbors ?? [];
    for (let i = 0; i < nbrs.length; i++) {
      const nid = nbrs[i];
      if (!visible.has(nid)) {
        visible.add(nid);
        if (cur.depth - 1 > 0) queue.push({ id: nid, depth: cur.depth - 1 });
      }
    }
  }
  return visible;
}

export function canSeeProvinceArmy(state: ImperiumGameState, viewerId: string, provId: string): boolean {
  const p = state.provinces[provId];
  if (!p) return false;
  if (p.controllerId === viewerId || hasFriendlyAccess(state, viewerId, p.controllerId)) return true;
  return getVisibleArmyProvinceIds(state, viewerId).has(provId);
}

/** AoH2 Fog of War: approximate military tier when exact foreign troop count is hidden */
export function getArmyStrengthTier(troops: number): string {
  if (troops <= 1200) return 'Zayıf';
  if (troops <= 4500) return 'Orta';
  if (troops <= 14000) return 'Güçlü';
  return 'Süper Güç';
}

export function calculateNationFinances(
  state: ImperiumGameState,
  nationId: string,
  index?: NationProvinceIndex,
) {
  const nation = state.nations[nationId];
  if (!nation) {
    return {
      taxIncome: 0,
      resourceIncome: 0,
      tradeIncome: 0,
      vassalIncome: 0,
      armyUpkeep: 0,
      buildingUpkeep: 0,
      bureaucracyCost: 0,
      loanInterest: 0,
      researchCost: 0,
      investCost: 0,
      antiInflationCost: 0,
      netIncome: 0,
      totalPopulation: 0,
      totalEconomy: 0,
      manpowerGain: 0,
      inflationDelta: 0,
      treasuryCap: 12000,
      hoardingInflationDrain: 0,
    };
  }
  const { byId } = getWorldMap();
  const isPlayer = isHumanNation(state, nationId);
  const aiBonus = getAiBonus(state.difficulty, isPlayer);
  const infMult = getInflationMultiplier(nation);
  const legacies = nation.unlockedLegacies ?? [];
  const hasLegacy = (id: LegacyPerkId) => legacies.includes(id);
  const inGoldenAge = (nation.goldenAgeUntilTurn ?? 0) >= state.turn;
  const inFestival = (nation.festivalUntilTurn ?? 0) >= state.turn;

  let taxIncome = 0;
  let resourceIncome = 0;
  let buildingUpkeep = 0;
  let totalPopulation = 0;
  let totalEconomy = 0;
  let totalArmies = 0;
  let farmLevels = 0;

  const taxLawMult =
    nation.activeLaws.economy === 'tax_feudal'
      ? 1.15
      : nation.activeLaws.economy === 'tax_mercantile'
        ? 1.08
        : 1.0;
  const advisorEcoMult = 1 + nation.advisors.economy * 0.06;
  const techTaxMult = 1 + Math.min(1.0, nation.tech.taxation * 0.04);
  const legacyTaxMult = (hasLegacy('trade_network') ? 1.08 : 1.0) * (inGoldenAge ? 1.22 : 1.0);
  const exhaustionPenalty = Math.max(0.55, 1 - nation.warExhaustion * 0.0045);

  // Count active Trade Pacts & Incoming Embargoes (O(1) when pre-indexed!)
  let tradePactPartners = 0;
  let incomingEmbargoes = 0;
  if (index) {
    tradePactPartners = index.tradePacts[nationId] ?? 0;
    incomingEmbargoes = index.embargoes[nationId] ?? 0;
  } else {
    for (const [rk, rel] of Object.entries(state.relations)) {
      const [aId, bId] = rk.split('|');
      if (aId !== nationId && bId !== nationId) continue;
      const otherId = aId === nationId ? bId : aId;
      if (state.nations[otherId]?.eliminated) continue;
      if ((rel.tradePactUntilTurn ?? 0) >= state.turn && !areAtWar(state, nationId, otherId)) {
        tradePactPartners++;
      }
      if (rel.embargoBy?.includes(otherId)) {
        incomingEmbargoes++;
      }
    }
  }
  const embargoPenalty = Math.max(0.65, 1 - incomingEmbargoes * 0.12);

  let ownedCount = 0;
  const ownedList = index ? (index.owned[nationId] ?? []) : null;

  const accumulateProvince = (p: ProvinceState) => {
    ownedCount++;
    const geo = byId[p.id];
    totalPopulation += p.population;
    totalEconomy += p.economy;
    farmLevels += p.buildings.farm;
    const assimFactor = 0.35 + (p.assimilation / 100) * 0.65;
    const spec = p.specialization ?? 'none';
    const specTaxMult = spec === 'trade' ? 1.25 : 1.0;
    const specFactoryBonus = spec === 'industry' ? 1.12 : 1.0;
    const devPenalty = Math.max(0.45, 1 - ((p.devastation ?? 0) / 100) * 0.55);
    const factoryMult = (1 + p.buildings.factory * 0.16 + (p.buildings.port ?? 0) * 0.12) * specFactoryBonus;
    // Balanced tax formula: combines city economy with diminishing-return realistic population scale
    const popTaxTerm = Math.pow(Math.max(1, p.population / 1000), 0.52) * 1.15;
    const baseTax = (p.economy * 0.25 + popTaxTerm) * nation.taxRate * 1.38;
    taxIncome +=
      baseTax *
      assimFactor *
      factoryMult *
      specTaxMult *
      devPenalty *
      taxLawMult *
      advisorEcoMult *
      techTaxMult *
      legacyTaxMult *
      exhaustionPenalty *
      embargoPenalty *
      aiBonus.eco;

    // Light, meaningful building maintenance (farms are free; forts/reactors carry real upkeep)
    const rawBldUpkeep =
      p.buildings.factory * 1.8 +
      p.buildings.fort * 3.5 +
      p.buildings.university * 2.5 +
      (p.buildings.port ?? 0) * 1.8 +
      p.buildings.watchtower * 1.0 +
      (p.buildings.reactor ?? 0) * 16;
    buildingUpkeep += rawBldUpkeep * (hasLegacy('war_economy') ? 0.8 : 1.0);

    if (geo) {
      if (geo.resource === 'gold') resourceIncome += 13;
      else if (geo.resource === 'oil') resourceIncome += 11;
      else if (geo.resource === 'silk') resourceIncome += 9;
      else if (geo.resource === 'iron') resourceIncome += 6;
    }
  };

  if (ownedList && index) {
    totalArmies = index.armies[nationId] ?? 0;
    for (let i = 0; i < ownedList.length; i++) {
      const p = ownedList[i];
      if (p.controllerId !== nationId) continue;
      accumulateProvince(p);
    }
  } else {
    for (const p of Object.values(state.provinces)) {
      if (p.controllerId === nationId) {
        totalArmies += p.armies;
      }
      if (p.ownerId === nationId && p.controllerId === nationId) {
        accumulateProvince(p);
      }
    }
    for (const o of state.pendingOrders) {
      if (o.nationId === nationId) totalArmies += o.troops;
    }
  }

  if (ownedCount > 4) {
    resourceIncome = resourceIncome / Math.pow(ownedCount / 4, 0.52);
  }

  const ideoDef = getNationIdeology(nation);
  const focusMod = getFocusModifiers(nation);

  // Trade Pact income (scales with active trade partners & trade_network Legacy & Focus!)
  const tradeBonusPerPartner = hasLegacy('trade_network') ? 0.12 : 0.08;
  const freeTradeCouncil = (state.activeCouncilEffects ?? []).some((e) => e.kind === 'free_trade') ? 1.15 : 1.0;
  const tradeIncome =
    tradePactPartners > 0
      ? Math.min(taxIncome * 0.45, taxIncome * tradePactPartners * tradeBonusPerPartner * embargoPenalty * focusMod.tradeMult * freeTradeCouncil)
      : 0;

  let vassalIncome = 0;
  const vassalList = index?.vassalsByOverlord
    ? (index.vassalsByOverlord[nationId] ?? [])
    : Object.values(state.nations);
  for (let i = 0; i < vassalList.length; i++) {
    const other = vassalList[i];
    if (!other.eliminated && (other.vassalOf === nationId || other.puppetOf === nationId)) {
      const vProvs = index ? (index.owned[other.id] ?? []) : getNationProvinces(state, other.id);
      const puppetBonus = other.puppetOf === nationId ? 1.65 : 1.0;
      vassalIncome += vProvs.reduce((s, p) => s + p.economy * 0.018 * puppetBonus * focusMod.vassalTributeMult, 0);
    }
  }

  // Active War Reparations (O(1) when pre-indexed!)
  let reparationsDelta = 0;
  if (index) {
    reparationsDelta = index.reparations[nationId] ?? 0;
  } else {
    for (const [rk, rel] of Object.entries(state.relations)) {
      if (!rel.reparationsFrom || !rel.reparationsUntilTurn || rel.reparationsUntilTurn <= state.turn) {
        continue;
      }
      const [aId, bId] = rk.split('|');
      if (aId !== nationId && bId !== nationId) continue;
      const payerId = rel.reparationsFrom;
      const receiverId = payerId === aId ? bId : aId;
      const payerProvs = getNationProvinces(state, payerId);
      const repAmt = Math.min(200, Math.round(payerProvs.reduce((s, p) => s + p.economy * 0.022, 0) + 14));
      if (receiverId === nationId) reparationsDelta += repAmt;
      else if (payerId === nationId) reparationsDelta -= repAmt;
    }
  }
  vassalIncome += reparationsDelta;

  const atWar = state.wars.some((w) => w.attackerId === nationId || w.defenderId === nationId);
  const upkeepLawMult =
    nation.activeLaws.military === 'mil_volunteer'
      ? 0.85
      : nation.activeLaws.military === 'mil_professional'
        ? 1.15
        : 1.0;
  const docUpkeepMult = ARMY_DOCTRINES[nation.doctrine ?? 'balanced']?.upkeepMult ?? 1.0;
  const adminUpkeepDiscount = Math.max(0.68, 1 - nation.tech.administration * 0.035);
  const warLogisticsMult = atWar ? (hasLegacy('war_economy') ? 1.14 : 1.35) : 1.0;
  const armyUpkeep =
    totalArmies * 0.18 * upkeepLawMult * docUpkeepMult * adminUpkeepDiscount * warLogisticsMult * focusMod.upkeepMult * infMult;

  buildingUpkeep *= infMult;

  // Imperial Bureaucracy / Overextension Overhead for large empires (>6 cities)
  const isBlockaded = (state.activeBlockades ?? []).some((b) => b.targetId === nationId);
  const isCouncilEmbargoed = (state.activeCouncilEffects ?? []).some(
    (e) => e.kind === 'global_embargo' && e.targetNationId === nationId,
  );
  const cycleMult = ECONOMIC_CYCLE_META[state.economicCycle ?? 'stable']?.taxMult ?? 1.0;
  const sanctionMult = (isBlockaded ? 0.78 : 1.0) * (isCouncilEmbargoed ? 0.78 : 1.0);
  const rawGross = Math.max(
    0,
    (taxIncome * ideoDef.taxMult * focusMod.taxMult * cycleMult + resourceIncome + tradeIncome + vassalIncome) *
      sanctionMult,
  );
  const adminEfficiency =
    Math.max(0.45, 1 - nation.tech.administration * 0.05) * (hasLegacy('admin_reform') ? 0.65 : 1.0);
  const overextRatio = ownedCount > 6 ? Math.min(0.42, Math.sqrt(ownedCount - 6) * 0.048) : 0;
  const bureaucracyCost = rawGross * overextRatio * adminEfficiency;

  const hasRail = (nation.megaProjects ?? []).includes('high_speed_rail');
  const hasBank = (nation.megaProjects ?? []).includes('central_bank');
  const gross = rawGross * (hasRail ? 1.15 : 1.0);
  const warBondService = (nation.warBondUntilTurn ?? 0) > state.turn ? Math.round(gross * 0.08) : 0;
  const loanInterest = nation.loans * 120 + warBondService;
  const researchCost = gross * nation.researchRate;
  const investCost = gross * nation.investRate;
  const antiInflationCost = gross * nation.antiInflationRate;

  // AoH2 Cash-Hoarding Inflation: hoarding treasury above cap turns net income negative until spent!
  const treasuryCap = Math.max(12000, gross * (hasBank ? 22 : 14) * focusMod.treasuryCapBonus);
  const excessTreasury = Math.max(0, nation.treasury - treasuryCap);
  const hoardingInflationDrain =
    excessTreasury > 0
      ? Math.round(excessTreasury * 0.045 + gross * Math.min(1.35, (excessTreasury / treasuryCap) * 0.65))
      : 0;

  const netIncome = Math.round(
    gross -
      armyUpkeep -
      buildingUpkeep -
      bureaucracyCost -
      loanInterest -
      researchCost -
      investCost -
      antiInflationCost -
      hoardingInflationDrain,
  );

  // Manpower recovery per turn (readable thousands/tens-of-thousands scale!)
  const maxMp = computeNationMaxManpower(totalPopulation, focusMod.manpowerCapMult);
  const conscriptMult = nation.activeLaws.military === 'mil_conscription' ? 1.4 : 1.0;
  const farmMpMult = 1 + Math.min(1.2, farmLevels * 0.05);
  const bonusMpMult =
    (inGoldenAge ? 1.2 : 1.0) * (inFestival ? 1.15 : 1.0) * (hasLegacy('national_pride') ? 1.15 : 1.0);
  const manpowerGain = Math.round(
    maxMp *
      (0.042 + nation.tech.population * 0.0045) *
      conscriptMult *
      farmMpMult *
      bonusMpMult *
      exhaustionPenalty *
      aiBonus.manpower,
  );

  // AoH2 Cash-Hoarding Inflation delta preview
  const goldGlut =
    excessTreasury > 0 ? Math.min(4.5, 0.8 + (excessTreasury / treasuryCap) * 1.8) : 0;
  const highTaxInf = nation.taxRate > 0.31 ? (nation.taxRate - 0.31) * 5.2 : 0;
  const warInf = atWar ? 0.32 : 0;
  const loanInf = nation.loans * 0.25;
  const deficitInf = netIncome < -100 ? 0.45 : 0;
  const antiInfPower =
    nation.antiInflationRate * 16 +
    nation.tech.administration * 0.12 +
    nation.advisors.economy * 0.2 +
    aiBonus.inflationRelief;
  const inflationDelta = Number(
    (goldGlut + highTaxInf + warInf + loanInf + deficitInf - antiInfPower).toFixed(2),
  );

  return {
    taxIncome: Math.round(taxIncome),
    resourceIncome: Math.round(resourceIncome),
    tradeIncome: Math.round(tradeIncome),
    vassalIncome: Math.round(vassalIncome),
    armyUpkeep: Math.round(armyUpkeep),
    buildingUpkeep: Math.round(buildingUpkeep),
    bureaucracyCost: Math.round(bureaucracyCost),
    loanInterest: Math.round(loanInterest),
    researchCost: Math.round(researchCost),
    investCost: Math.round(investCost),
    antiInflationCost: Math.round(antiInflationCost),
    netIncome,
    totalPopulation,
    totalEconomy,
    manpowerGain,
    inflationDelta,
    treasuryCap: Math.round(treasuryCap),
    hoardingInflationDrain: Math.round(hoardingInflationDrain),
  };
}

export function createNewCampaign(
  scenarioId: ScenarioId,
  chosenNationId?: string,
  difficulty: DifficultyLevel = 'normal',
  aiAggression: AiAggression = 'normal',
): ImperiumGameState {
  const { provinces: geoList, byId, citiesByCountry, capitalCityByCountry } = getWorldMap();
  const scen = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
  const eraPopMult = ERA_POP_MULTIPLIER[scenarioId] ?? 1.0;

  const nations: Record<string, NationState> = {};
  const provinces: Record<string, ProvinceState> = {};
  const assignedCities = new Set<string>();

  const usedColors = new Set<string>();
  let uniqueColorIdx = 0;
  const hslToHex = (h: number, s: number, l: number): string => {
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => {
      const k = (n + h / 30) % 12;
      const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
      return Math.round(255 * color).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  };
  const reserveUniqueColor = (preferred: string): string => {
    const norm = preferred.toLowerCase();
    if (!usedColors.has(norm)) {
      usedColors.add(norm);
      return preferred;
    }
    // Golden-angle hue distribution guarantees visually distinct, zero-duplicate colors
    for (let guard = 0; guard < 500; guard++) {
      const idx = uniqueColorIdx++;
      const h = (idx * 137.508 + 23) % 360;
      const s = 0.56 + (idx % 3) * 0.14;
      const l = 0.36 + ((Math.floor(idx / 3)) % 3) * 0.13;
      const hex = hslToHex(h, Math.min(0.88, s), Math.min(0.68, l)).toLowerCase();
      if (!usedColors.has(hex)) {
        usedColors.add(hex);
        return hex;
      }
    }
    return preferred;
  };

  const makeNation = (
    id: string,
    name: string,
    color: string,
    ideology: string,
    personality: NationState['personality'],
    capitalCityId: string,
    bonusTreasury = 0,
    bonusTech = 0,
  ): NationState => {
    const leader = getLeaderInfo(scenarioId, id, name);
    return {
    id,
    name,
    baseName: name,
    color: reserveUniqueColor(color),
    ideology,
    ideologyId: inferIdeologyId(ideology),
    personality,
    capitalId: capitalCityId,
    treasury: Math.round(1600 + bonusTreasury * 0.9),
    inflation: 1.5,
    antiInflationRate: 0.05,
    loans: 0,
    manpower: 3500,
    maxManpower: 6000,
    warExhaustion: 0,
    aggressiveExpansion: 0,
    techLevel:
      (scenarioId === '2026' || scenarioId === '2026_alt' || scenarioId === 'shattered' ? 5 : scenarioId === '1936' ? 3 : scenarioId === '1914' ? 2 : 1) +
      bonusTech,
    techProgress: 0,
    techPoints: 2 + bonusTech,
    tech: { economy: 1, military: 1, taxation: 1, population: 1, administration: 1 },
    diplomacyPoints: 7,
    movementPoints: 6,
    stability: 80,
    taxRate: 0.24,
    researchRate: 0.12,
    investRate: 0.1,
    vassalOf: null,
    puppetOf: null,
    activeLaws: {
      economy: 'tax_balanced',
      military: 'mil_volunteer',
      governance: 'gov_central',
    },
    advisors: { economy: 0, military: 0, diplomacy: 0 },
    generalRank: 0,
    doctrine:
      personality === 'expansionist'
        ? 'cavalry'
        : personality === 'defensive'
          ? 'infantry'
          : 'balanced',
    leaderName: leader.name,
    leaderTitle: leader.title,
    leaderPhotoUrl: leader.photoUrl,
    nukes: 0,
    allianceBlocId: null,
    spyTargetIds: [],
    unlockedFocuses: [],
    counterIntelLevel: 0,
    eliminated: false,
    };
  };

  // 0. Alternative 2026 Scenario: Kurdistan + 12 additional alt-history states!
  if (scenarioId === '2026_alt') {
    for (const alt of ALT_2026_NATIONS) {
      const altCities = alt.provinces.filter((cid) => Boolean(byId[cid]) && !assignedCities.has(cid));
      if (altCities.length === 0) continue;
      const capCity = altCities.includes(alt.capitalId) ? alt.capitalId : altCities[0];
      nations[alt.id] = makeNation(
        alt.id,
        alt.name,
        alt.color,
        alt.ideology,
        alt.personality,
        capCity,
        alt.bonusTreasury ?? 800,
        alt.bonusTech ?? 0,
      );
      let totalPop = 0;
      for (const cid of altCities) {
        assignedCities.add(cid);
        const geo = byId[cid];
        const isCap = cid === capCity;
        const pop = Math.max(20_000, Math.round(geo.basePopulation * eraPopMult));
        totalPop += pop;
        provinces[cid] = {
          id: cid,
          ownerId: alt.id,
          controllerId: alt.id,
          coreOwnerId: alt.id,
          population: pop,
          economy: Math.round(geo.baseEconomy * (isCap ? 1.45 : 1.05)),
          development: isCap ? 3 : 2,
          assimilation: isCap ? 100 : 90,
          unrest: 0,
          armies: 0,
          buildings: {
            farm: isCap ? 1 : 0,
            factory: isCap ? 1 : 0,
            fort: isCap ? 1 : 0,
            watchtower: 0,
            university: isCap ? 1 : 0,
            port: isCap && isCoastalProvince(cid) ? 1 : 0,
            reactor: 0,
          },
          isCapital: isCap,
        };
      }
      nations[alt.id].maxManpower = computeNationMaxManpower(totalPop);
      nations[alt.id].manpower = Math.round(nations[alt.id].maxManpower * 0.62);
    }
  }

  // 0.5. Shattered World Scenario: split every large country (>6 cities) into ~6-9 city regional states (~300 total!)
  if (scenarioId === 'shattered') {
    const personalitiesPool: NationState['personality'][] = ['expansionist', 'defensive', 'mercantile', 'diplomat'];
    const ideoPool = ['Cumhuriyet', 'Monarşi', 'Demokrasi', 'Komünizm', 'Faşizm', 'Teokrasi'];
    let shIdx = 0;
    for (const [countryId, cids] of Object.entries(citiesByCountry)) {
      if (cids.length <= 7) continue;
      const clusterSize = cids.length > 45 ? 10 : cids.length > 20 ? 8 : 6;
      const numClusters = Math.max(2, Math.min(10, Math.round(cids.length / clusterSize)));
      // Sort spatially by X+Y for contiguous regional clusters
      const sorted = [...cids].sort((a, b) => {
        const ga = byId[a];
        const gb = byId[b];
        return (ga.center[0] + ga.center[1] * 0.65) - (gb.center[0] + gb.center[1] * 0.65);
      });
      const step = Math.ceil(sorted.length / numClusters);
      for (let c = 0; c < numClusters; c++) {
        const slice = sorted.slice(c * step, (c + 1) * step).filter((id) => !assignedCities.has(id));
        if (slice.length === 0) continue;
        const capId = slice[Math.floor(slice.length / 2)];
        const capGeo = byId[capId];
        const sid = `SH_${countryId}_${c}`;
        const sName = `${capGeo.nameTr}`;
        const pers = personalitiesPool[shIdx % personalitiesPool.length];
        const ideo = ideoPool[shIdx % ideoPool.length];
        shIdx++;

        nations[sid] = makeNation(sid, sName, deterministicNationColor(sid), ideo, pers, capId, 200, 0);
        let totalPop = 0;
        for (const cid of slice) {
          assignedCities.add(cid);
          const geo = byId[cid];
          const isCap = cid === capId;
          const pop = Math.max(20_000, Math.round(geo.basePopulation * eraPopMult));
          totalPop += pop;
          provinces[cid] = {
            id: cid,
            ownerId: sid,
            controllerId: sid,
            coreOwnerId: sid,
            population: pop,
            economy: Math.round(geo.baseEconomy * (isCap ? 1.35 : 1)),
            development: isCap ? 2 : 1,
            assimilation: 100,
            unrest: 0,
            armies: 0,
            buildings: {
              farm: isCap ? 1 : 0,
              factory: isCap ? 1 : 0,
              fort: 0,
              watchtower: 0,
              university: 0,
              port: isCap && isCoastalProvince(cid) ? 1 : 0,
              reactor: 0,
            },
            isCapital: isCap,
          };
        }
        nations[sid].maxManpower = computeNationMaxManpower(totalPop);
        nations[sid].manpower = Math.round(nations[sid].maxManpower * 0.6);
      }
    }
  }

  // 1. Place historical empires for 1444 / 1914 / 1936 across ALL cities of their countries
  if (scenarioId !== '2026' && scenarioId !== '2026_alt' && scenarioId !== 'shattered' && scenarioId !== 'custom') {
    const templates = SCENARIO_EMPIRES[scenarioId];
    for (const emp of templates) {
      const empCities: string[] = [];
      for (const countryId of emp.provinces) {
        const cids = citiesByCountry[countryId] ?? [];
        for (const cid of cids) {
          if (!assignedCities.has(cid)) empCities.push(cid);
        }
      }
      if (empCities.length === 0) continue;

      const capCity =
        (capitalCityByCountry[emp.capitalId] && empCities.includes(capitalCityByCountry[emp.capitalId])
          ? capitalCityByCountry[emp.capitalId]
          : empCities[0]);

      nations[emp.id] = makeNation(
        emp.id,
        emp.name,
        emp.color,
        emp.ideology,
        emp.personality,
        capCity,
        emp.bonusTreasury ?? 0,
        emp.bonusTech ?? 0,
      );

      let totalPop = 0;
      for (const cid of empCities) {
        assignedCities.add(cid);
        const geo = byId[cid];
        const isCap = cid === capCity;
        const pop = Math.max(15_000, Math.round(geo.basePopulation * eraPopMult));
        totalPop += pop;
        provinces[cid] = {
          id: cid,
          ownerId: emp.id,
          controllerId: emp.id,
          coreOwnerId: emp.id,
          population: pop,
          economy: Math.round(geo.baseEconomy * (isCap ? 1.45 : 1)),
          development: isCap ? 3 : 1,
          assimilation: isCap ? 100 : 86,
          unrest: isCap ? 0 : 4,
          armies: 0,
          buildings: {
            farm: isCap ? 1 : 0,
            factory: isCap ? 1 : 0,
            fort: isCap ? 1 : 0,
            watchtower: 0,
            university: 0,
            port: isCap && isCoastalProvince(cid) ? 1 : 0,
            reactor: 0,
          },
          isCapital: isCap,
        };
      }
      nations[emp.id].maxManpower = computeNationMaxManpower(totalPop);
      nations[emp.id].manpower = Math.round(nations[emp.id].maxManpower * 0.58);
    }
  }

  // 2. Remaining unassigned countries become independent states (for 2026: ALL 175 countries with ALL their cities!)
  const personalities: NationState['personality'][] = ['expansionist', 'defensive', 'mercantile', 'diplomat'];
  const major2026Set = new Set(['792', '840', '156', '643', '276', '250', '826', '356', '076', '392']);

  for (const [countryId, cids] of Object.entries(citiesByCountry)) {
    const remaining = cids.filter((cid) => !assignedCities.has(cid));
    if (remaining.length === 0) continue;

    const isMajor2026 = (scenarioId === '2026' || scenarioId === '2026_alt') && major2026Set.has(countryId);
    const color =
      countryId === '792'
        ? '#dc2626'
        : countryId === '840'
          ? '#2563eb'
          : countryId === '156'
            ? '#ea580c'
            : countryId === '643'
              ? '#15803d'
              : countryId === '276'
                ? '#475569'
                : countryId === '250'
                  ? '#3b82f6'
                  : deterministicNationColor(countryId);

    const capCity =
      capitalCityByCountry[countryId] && remaining.includes(capitalCityByCountry[countryId])
        ? capitalCityByCountry[countryId]
        : remaining[0];
    const nationName = TURKISH_COUNTRY_NAMES[countryId] ?? byId[capCity]?.countryNameTr ?? countryId;

    const authIdeo = getAuthenticScenarioIdeology(scenarioId, countryId);
    nations[countryId] = makeNation(
      countryId,
      nationName,
      color,
      authIdeo.label,
      personalities[countryId.charCodeAt(0) % personalities.length],
      capCity,
      isMajor2026 ? 900 : 0,
      isMajor2026 ? 2 : 0,
    );
    nations[countryId].ideologyId = authIdeo.id;

    let totalPop = 0;
    for (const cid of remaining) {
      assignedCities.add(cid);
      const geo = byId[cid];
      const isCap = cid === capCity;
      const pop = Math.max(18_000, Math.round(geo.basePopulation * eraPopMult));
      totalPop += pop;
      provinces[cid] = {
        id: cid,
        ownerId: countryId,
        controllerId: countryId,
        coreOwnerId: countryId,
        population: pop,
        economy: Math.round(geo.baseEconomy * (isMajor2026 ? 1.45 : 1.05)),
        development: isCap ? (isMajor2026 ? 3 : 2) : 1,
        assimilation: 100,
        unrest: 0,
        armies: 0,
        buildings: {
          farm: isCap ? 1 : 0,
          factory: isCap && isMajor2026 ? 1 : 0,
          fort: isCap ? 1 : 0,
          watchtower: 0,
          university: 0,
          port: isCap && isMajor2026 && isCoastalProvince(cid) ? 1 : 0,
          reactor: 0,
        },
        isCapital: isCap,
      };
    }
    nations[countryId].maxManpower = computeNationMaxManpower(totalPop);
    nations[countryId].manpower = Math.round(nations[countryId].maxManpower * 0.58);
  }

  // Ensure every single province geometry has a state (including clickable AoH2 Sea Zones!)
  for (const geo of geoList) {
    if (!provinces[geo.id]) {
      if (geo.isSea) {
        provinces[geo.id] = {
          id: geo.id,
          ownerId: 'SEA',
          controllerId: 'SEA',
          coreOwnerId: 'SEA',
          population: 0,
          economy: 0,
          development: 1,
          assimilation: 100,
          unrest: 0,
          armies: 0,
          buildings: { farm: 0, factory: 0, fort: 0, watchtower: 0, university: 0, port: 0, reactor: 0 },
          isCapital: false,
          isSea: true,
        };
        continue;
      }
      const owner = nations[geo.countryId] ? geo.countryId : Object.keys(nations)[0];
      provinces[geo.id] = {
        id: geo.id,
        ownerId: owner,
        controllerId: owner,
        coreOwnerId: owner,
        population: geo.basePopulation,
        economy: geo.baseEconomy,
        development: 1,
        assimilation: 100,
        unrest: 0,
        armies: 0,
        buildings: { farm: 0, factory: 0, fort: 0, watchtower: 0, university: 0, port: 0, reactor: 0 },
        isCapital: false,
      };
    }
  }

  const defaultPlayer =
    (chosenNationId && nations[chosenNationId] ? chosenNationId : null) ??
    scen.featuredNationIds.find((id) => Boolean(nations[id])) ??
    Object.keys(nations)[0];

  const initialHistoryOwners: Record<string, string> = {};
  for (const p of Object.values(provinces)) {
    if (!p.isSea) initialHistoryOwners[p.id] = p.controllerId || p.ownerId;
  }

  const state: ImperiumGameState = {
    scenarioId,
    difficulty,
    aiAggression,
    turn: 1,
    year: scen.year,
    month: 1,
    monthsPerTurn: scen.monthsPerTurn,
    playerNationId: defaultPlayer,
    provinces,
    nations,
    relations: {},
    wars: [],
    pendingOrders: [],
    armyRoutes: [],
    incomingOffers: [],
    newsFeed: [
      {
        turn: 1,
        text: `${scen.name} başladı! ${nations[defaultPlayer].name} tarih sahnesinde.`,
        tone: 'info',
      },
    ],
    activeEvent: null,
    formedNations: [],
    lastBattles: [],
    historyInitialTurn: 1,
    historyInitialYear: scen.year,
    historyInitialOwners: initialHistoryOwners,
    historyDeltas: [],
    victoryAchieved: false,
  };
  lastHistoryOwnersCache.set(state, { ...initialHistoryOwners });

  // Seed authentic scenario diplomatic rivalries & alliances
  if (scenarioId === '1444') {
    if (nations.OTT && nations.AUS) getRelation(state, 'OTT', 'AUS').score = -55;
    if (nations.OTT && nations.MAM) getRelation(state, 'OTT', 'MAM').score = -35;
    if (nations.FRA && nations.ENG) getRelation(state, 'FRA', 'ENG').score = -65;
    if (nations.POL && nations.MOS) getRelation(state, 'POL', 'MOS').score = -45;
  }
  if (scenarioId === '1914' && nations.GER && nations.AUH && nations.OTT) {
    getRelation(state, 'GER', 'AUH').allied = true;
    getRelation(state, 'GER', 'AUH').score = 80;
    getRelation(state, 'GER', 'OTT').score = 55;
    if (nations.FRA && nations.GBR && nations.RUS) {
      getRelation(state, 'FRA', 'GBR').allied = true;
      getRelation(state, 'FRA', 'GBR').score = 80;
      getRelation(state, 'FRA', 'RUS').allied = true;
      getRelation(state, 'FRA', 'RUS').score = 70;
      getRelation(state, 'GER', 'FRA').score = -70;
      getRelation(state, 'AUH', 'RUS').score = -65;
    }
  }
  if (scenarioId === '1936' && nations.GER && nations.ITA && nations.GBR && nations.FRA) {
    getRelation(state, 'GER', 'ITA').score = 60;
    getRelation(state, 'GBR', 'FRA').allied = true;
    getRelation(state, 'GBR', 'FRA').score = 80;
    if (nations.SOV) getRelation(state, 'GER', 'SOV').score = -60;
  }

  // Seed realistic starting peacetime garrisons (capital + border cities) so NO country starts empty
  // while keeping EVERY nation's Turn 1 budget comfortably positive!
  const initIndex = buildNationProvinceIndex(state);
  for (const nation of Object.values(state.nations)) {
    if (nation.eliminated) continue;
    const owned = initIndex.owned[nation.id] ?? [];
    if (owned.length === 0) continue;
    const fin = calculateNationFinances(state, nation.id, initIndex);
    // Spend at most ~52% of pre-army net income on peacetime standing army upkeep (~0.17g/soldier)
    const affordableArmies = Math.floor((Math.max(15, fin.netIncome) * 0.52) / 0.17);
    const powerTarget = clamp(
      Math.min(
        affordableArmies,
        Math.round(nation.maxManpower * 0.12 + owned.length * 32),
      ),
      180,
      9000,
    );
    const borderCities = owned.filter((p) => {
      if (p.id === nation.capitalId) return false;
      return (byId[p.id]?.neighbors ?? []).some((nid) => {
        const np = state.provinces[nid];
        return np && !np.isSea && np.ownerId !== nation.id;
      });
    });
    const capProv = state.provinces[nation.capitalId] ?? owned[0];
    if (borderCities.length === 0 || powerTarget < 360) {
      capProv.armies = powerTarget;
    } else {
      const capShare = Math.round(powerTarget * 0.42);
      capProv.armies = capShare;
      const chosenBorders = borderCities
        .sort((a, b) => b.economy - a.economy)
        .slice(0, Math.min(6, Math.max(1, Math.floor((powerTarget - capShare) / 140))));
      const perBorder = Math.max(80, Math.floor((powerTarget - capShare) / chosenBorders.length));
      for (const bc of chosenBorders) {
        bc.armies = perBorder;
      }
    }
  }

  return state;
}

export function hasFriendlyAccess(state: ImperiumGameState, nationId: string, otherId: string): boolean {
  if (nationId === otherId) return true;
  const n = state.nations[nationId];
  const o = state.nations[otherId];
  if (n?.vassalOf === otherId || o?.vassalOf === nationId) return true;
  const rel = getRelation(state, nationId, otherId);
  if (rel.allied) return true;
  if ((rel.militaryAccessUntilTurn ?? 0) > state.turn) return true;
  return false;
}

export function canMoveInto(state: ImperiumGameState, nationId: string, toProvId: string): boolean {
  const target = state.provinces[toProvId];
  if (!target) return false;
  if (target.isSea) return true; // Any nation can embark onto clickable AoH2 Sea Zones!
  if (target.controllerId === nationId || target.ownerId === nationId) return true;
  if (areAtWar(state, nationId, target.controllerId)) return true;
  if (areAtWar(state, nationId, target.ownerId)) return true;
  if (hasFriendlyAccess(state, nationId, target.controllerId)) return true;
  return false;
}

/**
 * BFS shortest legal path between ANY two provinces (up to maxHops).
 * Supports long-distance auto-march across own, allied, vassal, military-access, and enemy cities!
 */
export function findProvincePath(
  state: ImperiumGameState,
  nationId: string,
  fromId: string,
  toId: string,
  maxHops = 45,
): string[] | null {
  if (fromId === toId) return [];
  const { byId } = getWorldMap();
  if (!byId[fromId] || !byId[toId]) return null;
  if (!canMoveInto(state, nationId, toId)) return null;

  const parent = new Map<string, string>();
  const depth = new Map<string, number>();
  const queue: string[] = [fromId];
  parent.set(fromId, '');
  depth.set(fromId, 0);

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const d = depth.get(cur) ?? 0;
    if (d >= maxHops) continue;
    const nbrs = byId[cur]?.neighbors ?? [];
    for (let i = 0; i < nbrs.length; i++) {
      const nid = nbrs[i];
      if (parent.has(nid)) continue;
      if (!canMoveInto(state, nationId, nid)) continue;
      parent.set(nid, cur);
      depth.set(nid, d + 1);
      if (nid === toId) {
        const path: string[] = [];
        let node = toId;
        while (node && node !== fromId) {
          path.push(node);
          node = parent.get(node) ?? '';
        }
        path.reverse();
        return path;
      }
      queue.push(nid);
    }
  }
  return null;
}

export function queueMarchOrder(
  state: ImperiumGameState,
  nationId: string,
  fromId: string,
  toId: string,
  troops: number,
  remainingPath?: string[],
): { ok: boolean; error?: string; hops?: number } {
  const from = state.provinces[fromId];
  const to = state.provinces[toId];
  const { byId } = getWorldMap();
  if (!from || !to) return { ok: false, error: 'Geçersiz şehir.' };
  if (from.controllerId !== nationId) return { ok: false, error: 'Bu şehir senin kontrolünde değil.' };

  // Support both adjacent marches AND automatic long-distance multi-turn routes!
  let nextHop = toId;
  let tailPath = remainingPath && remainingPath.length > 0 ? [...remainingPath] : undefined;

  if (!byId[fromId]?.neighbors.includes(toId)) {
    const fullPath = findProvincePath(state, nationId, fromId, toId);
    if (!fullPath || fullPath.length === 0) {
      return {
        ok: false,
        error: 'Bu şehre ulaşılabilir rota yok! (Savaş ilanı veya Askeri Geçiş İzni gerekebilir.)',
      };
    }
    nextHop = fullPath[0];
    tailPath = fullPath.length > 1 ? fullPath.slice(1) : undefined;
  } else if (!canMoveInto(state, nationId, toId)) {
    return { ok: false, error: 'Düşman şehrine girmek için önce Savaş İlan etmeli veya Geçiş İzni almalısın!' };
  }

  const send = Math.min(from.armies, Math.max(1, Math.floor(troops)));
  if (send <= 0) return { ok: false, error: 'Bu şehirde hareket edecek asker yok.' };

  from.armies -= send;
  const existing =
    !tailPath
      ? state.pendingOrders.find(
          (o) => o.nationId === nationId && o.fromId === fromId && o.toId === nextHop && !o.remainingPath?.length,
        )
      : undefined;
  if (existing) {
    existing.troops += send;
  } else {
    state.pendingOrders.push({
      id: `${nationId}:${fromId}:${nextHop}:${Date.now()}:${Math.random()}`,
      nationId,
      fromId,
      toId: nextHop,
      troops: send,
      remainingPath: tailPath,
    });
  }
  return { ok: true, hops: 1 + (tailPath?.length ?? 0) };
}

export function cancelMarchOrder(state: ImperiumGameState, orderId: string): void {
  const idx = state.pendingOrders.findIndex((o) => o.id === orderId);
  if (idx === -1) return;
  const ord = state.pendingOrders[idx];
  const from = state.provinces[ord.fromId];
  if (from && from.controllerId === ord.nationId) {
    from.armies += ord.troops;
  } else {
    repatriateTroopsToHome(state, ord.nationId, ord.troops);
  }
  state.pendingOrders.splice(idx, 1);
}

export function cancelArmyRoute(state: ImperiumGameState, nationId: string, routeId: string): boolean {
  if (!Array.isArray(state.armyRoutes)) return false;
  const idx = state.armyRoutes.findIndex((r) => r.id === routeId && r.nationId === nationId);
  if (idx === -1) return false;
  state.armyRoutes.splice(idx, 1);
  return true;
}

export function cancelAllRoutes(state: ImperiumGameState, nationId: string): number {
  if (!Array.isArray(state.armyRoutes)) return 0;
  const before = state.armyRoutes.length;
  state.armyRoutes = state.armyRoutes.filter((r) => r.nationId !== nationId);
  // Also strip remainingPath from pending orders of this nation
  for (const ord of state.pendingOrders) {
    if (ord.nationId === nationId && ord.remainingPath) {
      ord.remainingPath = undefined;
    }
  }
  return before - state.armyRoutes.length;
}

/** Mass Command: Rally all interior garrisons (>= 250) toward the nearest frontline / border city! */
export function rallyAllArmiesToFront(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; count: number; message: string } {
  const { byId } = getWorldMap();
  const controlled = getControlledProvinces(state, nationId);
  if (controlled.length <= 1) {
    return { ok: false, count: 0, message: 'Toplanacak birden fazla şehrin yok.' };
  }

  const enemyIds = new Set<string>();
  for (const w of state.wars) {
    if (w.attackerId === nationId) enemyIds.add(w.defenderId);
    else if (w.defenderId === nationId) enemyIds.add(w.attackerId);
  }

  // Frontline = cities bordering an active war enemy (or bordering ANY foreign country if at peace)
  const targets: string[] = [];
  for (const p of controlled) {
    const nbrs = byId[p.id]?.neighbors ?? [];
    const touchesTarget = nbrs.some((nid) => {
      const np = state.provinces[nid];
      if (!np) return false;
      if (enemyIds.size > 0) return enemyIds.has(np.controllerId) || enemyIds.has(np.ownerId);
      return np.ownerId !== nationId;
    });
    if (touchesTarget) targets.push(p.id);
  }
  if (targets.length === 0) {
    return { ok: false, count: 0, message: 'Uygun sınır/cephe şehri bulunamadı.' };
  }

  // Multi-source BFS backward from all frontline cities so every interior city gets its exact shortest path!
  const targetSet = new Set(targets);
  const controlledSet = new Set(controlled.map((c) => c.id));
  const nextTowardFront = new Map<string, string>();
  const queue: string[] = [...targets];
  for (const t of targets) nextTowardFront.set(t, t);

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (const nid of byId[cur]?.neighbors ?? []) {
      if (controlledSet.has(nid) && !nextTowardFront.has(nid)) {
        nextTowardFront.set(nid, cur);
        queue.push(nid);
      }
    }
  }

  let moved = 0;
  for (const p of controlled) {
    if (targetSet.has(p.id) || p.armies <= 0) continue;
    if (!nextTowardFront.has(p.id)) continue;
    const path: string[] = [];
    let cur = p.id;
    let guard = 0;
    while (!targetSet.has(cur) && guard++ < 45) {
      const nxt = nextTowardFront.get(cur);
      if (!nxt || nxt === cur) break;
      path.push(nxt);
      cur = nxt;
    }
    if (path.length === 0) continue;
    const send = p.armies;
    if (send <= 0) continue;
    const r = queueMarchOrder(state, nationId, p.id, path[0], send, path.slice(1));
    if (r.ok) moved++;
  }

  return moved > 0
    ? { ok: true, count: moved, message: `${moved} garnizon otomatik rotayla cepheye sevk edildi!` }
    : { ok: false, count: 0, message: 'Cephe gerisinde hareket ettirilecek uygun ordu yok.' };
}

/** Mass Command: Rally ALL controlled garrisons (no minimum limit!) back to the capital! */
export function rallyAllArmiesToCapital(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; count: number; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, count: 0, message: 'Devlet bulunamadı.' };
  return rallyAllArmiesToProvince(state, nationId, nation.capitalId);
}

/** Mass Command: Rally ALL controlled garrisons to ANY chosen target province! */
export function rallyAllArmiesToProvince(
  state: ImperiumGameState,
  nationId: string,
  targetProvId: string,
): { ok: boolean; count: number; message: string } {
  const { byId } = getWorldMap();
  const target = state.provinces[targetProvId];
  if (!target) return { ok: false, count: 0, message: 'Hedef şehir bulunamadı.' };
  const targetName = byId[targetProvId]?.nameTr ?? targetProvId;
  const controlled = getControlledProvinces(state, nationId);
  let moved = 0;
  for (const p of controlled) {
    if (p.id === targetProvId || p.armies <= 0) continue;
    const r = queueMarchOrder(state, nationId, p.id, targetProvId, p.armies);
    if (r.ok) moved++;
  }
  return moved > 0
    ? { ok: true, count: moved, message: `${moved} garnizonun tümü ${targetName} şehrine sevk edildi!` }
    : { ok: false, count: 0, message: `${targetName} dışındaki şehirlerde sevk edilecek ordu yok.` };
}

/** Mass Command: Recruit exact troop count in EVERY city bordering a chosen foreign country! */
export function recruitOnBorder(
  state: ImperiumGameState,
  nationId: string,
  targetNationId: string,
  amountPerCity: number,
): { ok: boolean; recruited: number; cities: number; message: string } {
  const { byId } = getWorldMap();
  const nation = state.nations[nationId];
  const target = state.nations[targetNationId];
  if (!nation || !target) return { ok: false, recruited: 0, cities: 0, message: 'Ülke bulunamadı.' };
  const amount = Math.max(50, Math.round(amountPerCity));
  const borderCities = getControlledProvinces(state, nationId).filter((p) => {
    const nbrs = byId[p.id]?.neighbors ?? [];
    return nbrs.some((nid) => {
      const np = state.provinces[nid];
      return np && (np.controllerId === targetNationId || np.ownerId === targetNationId);
    });
  });
  if (borderCities.length === 0) {
    return { ok: false, recruited: 0, cities: 0, message: `${target.name} sınırına değen şehrin yok.` };
  }
  let recruited = 0;
  let cities = 0;
  for (const c of borderCities) {
    const r = recruitTroops(state, nationId, c.id, amount);
    if (r.ok && r.recruited > 0) {
      recruited += r.recruited;
      cities++;
    }
  }
  return cities > 0
    ? { ok: true, recruited, cities, message: `${target.name} sınırındaki ${cities} şehre toplam ${recruited.toLocaleString('tr-TR')} asker basıldı!` }
    : { ok: false, recruited: 0, cities: 0, message: 'Sınır şehirlerinde asker basmak için yeterli altın veya insan gücü yok.' };
}

/** Mass Command: Recruit troops across up to 8 frontline/capital cities in one click! */
export function massRecruitFrontline(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; recruited: number; cities: number; message: string } {
  const { byId } = getWorldMap();
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, recruited: 0, cities: 0, message: 'Devlet bulunamadı.' };

  const owned = getNationProvinces(state, nationId).filter((p) => p.controllerId === nationId);
  if (owned.length === 0) return { ok: false, recruited: 0, cities: 0, message: 'Asker basılacak şehir yok.' };

  const enemyIds = new Set<string>();
  for (const w of state.wars) {
    if (w.attackerId === nationId) enemyIds.add(w.defenderId);
    else if (w.defenderId === nationId) enemyIds.add(w.attackerId);
  }

  const scored = owned
    .map((p) => {
      const nbrs = byId[p.id]?.neighbors ?? [];
      const touchesEnemy = enemyIds.size > 0 && nbrs.some((nid) => enemyIds.has(state.provinces[nid]?.controllerId ?? ''));
      const touchesBorder = nbrs.some((nid) => state.provinces[nid]?.ownerId !== nationId);
      const prio = (touchesEnemy ? 1000 : 0) + (p.isCapital ? 400 : 0) + (touchesBorder ? 200 : 0) + p.population * 0.01;
      return { p, prio };
    })
    .sort((a, b) => b.prio - a.prio)
    .slice(0, 8);

  let totalRecruited = 0;
  let cityCount = 0;
  for (const { p } of scored) {
    const sup = getProvinceSupplyLimit(p, byId[p.id]);
    if (p.armies >= sup * 0.92) continue;
    const r = recruitTroops(state, nationId, p.id, Math.min(1200, Math.max(200, sup - p.armies)));
    if (r.ok && r.recruited > 0) {
      totalRecruited += r.recruited;
      cityCount++;
    }
  }

  return totalRecruited > 0
    ? {
        ok: true,
        recruited: totalRecruited,
        cities: cityCount,
        message: `${cityCount} cephe şehrinde toplam ${totalRecruited.toLocaleString('tr-TR')} asker silah altına alındı!`,
      }
    : { ok: false, recruited: 0, cities: 0, message: 'Toplu asker basımı için yeterli Hazine veya İnsan Gücü yok.' };
}

export function recruitTroops(
  state: ImperiumGameState,
  nationId: string,
  provId: string,
  requested: number,
): { ok: boolean; recruited: number; error?: string } {
  const nation = state.nations[nationId];
  const prov = state.provinces[provId];
  if (!nation || !prov || prov.ownerId !== nationId || prov.controllerId !== nationId) {
    return { ok: false, recruited: 0, error: 'Yalnızca kendi kontrolündeki şehirlerden asker alabilirsin.' };
  }
  if (nation.manpower < 50) {
    return { ok: false, recruited: 0, error: 'Yetersiz İnsan Gücü (Manpower)!' };
  }
  const conscriptMult = nation.activeLaws.military === 'mil_conscription' ? 1.4 : 1.0;
  const farmMult = 1 + prov.buildings.farm * 0.18;
  const maxByCity = Math.max(
    450,
    Math.floor(Math.pow(Math.max(10_000, prov.population) / 1000, 0.56) * 28 * conscriptMult * farmMult),
  );
  const infMult = getInflationMultiplier(nation);
  const ideoMult = getNationIdeology(nation).recruitCostMult;
  const focusMult = getFocusModifiers(nation).recruitCostMult;
  const resSummary = getNationResourceSummary(state, nationId);
  const fortressDiscount = prov.specialization === 'fortress' ? 0.8 : 1.0;
  const costPerSoldier = 4.5 * infMult * ideoMult * focusMult * resSummary.recruitCostMult * fortressDiscount;
  const maxByGold = Math.floor(Math.max(0, nation.treasury) / costPerSoldier);
  const amount = Math.min(Math.floor(requested), maxByCity, maxByGold, Math.floor(nation.manpower));
  if (amount < 50) {
    return { ok: false, recruited: 0, error: 'Yetersiz Hazine, İnsan Gücü veya Şehir Nüfusu.' };
  }
  const cost = Math.round(amount * costPerSoldier);
  nation.treasury -= cost;
  nation.manpower = Math.max(0, nation.manpower - amount);
  prov.population = Math.max(10_000, prov.population - amount);
  prov.armies += amount;
  return { ok: true, recruited: amount };
}

export function disbandTroops(
  state: ImperiumGameState,
  nationId: string,
  provId: string,
  requested: number,
): { ok: boolean; disbanded: number; manpowerRefunded: number; error?: string } {
  const nation = state.nations[nationId];
  const prov = state.provinces[provId];
  if (!nation || !prov || prov.controllerId !== nationId) {
    return {
      ok: false,
      disbanded: 0,
      manpowerRefunded: 0,
      error: 'Yalnızca kendi kontrolündeki şehirlerdeki askerleri terhis edebilirsin.',
    };
  }
  if (prov.armies <= 0) {
    return { ok: false, disbanded: 0, manpowerRefunded: 0, error: 'Bu şehirde terhis edilecek asker yok.' };
  }
  const amount = Math.min(prov.armies, Math.max(1, Math.floor(requested)));
  prov.armies -= amount;
  // Refund 65% of discharged soldiers back into manpower pool!
  const refund = Math.round(amount * 0.65);
  nation.manpower = Math.min(nation.maxManpower, nation.manpower + refund);
  return { ok: true, disbanded: amount, manpowerRefunded: refund };
}

export function getBuildingCost(nation: NationState, provId: string, buildingId: BuildingId, curLv: number): number {
  const { byId } = getWorldMap();
  const timberDiscount = byId[provId]?.resource === 'timber' ? 0.85 : 1.0;
  return Math.round(BUILDINGS[buildingId].baseCost * (curLv + 1) * timberDiscount * getInflationMultiplier(nation));
}

export function buildStructure(
  state: ImperiumGameState,
  nationId: string,
  provId: string,
  buildingId: BuildingId,
): { ok: boolean; error?: string } {
  const nation = state.nations[nationId];
  const prov = state.provinces[provId];
  if (!nation || !prov || prov.ownerId !== nationId || prov.controllerId !== nationId) {
    return { ok: false, error: 'Şehir senin kontrolünde değil.' };
  }
  if (buildingId === 'port' && !isCoastalProvince(provId)) {
    return { ok: false, error: 'Liman yalnızca deniz bağlantısı olan kıyı/liman şehirlerine yapılabilir.' };
  }
  if (buildingId === 'reactor' && nation.techLevel < 8) {
    return { ok: false, error: 'Nükleer Reaktör için Teknoloji Sv. 8 gerekli!' };
  }
  const curLv = prov.buildings[buildingId] ?? 0;
  if (curLv >= 5) return { ok: false, error: 'Bu bina maksimum seviyede (Sv.5).' };
  const cost = getBuildingCost(nation, provId, buildingId, curLv);
  if (nation.treasury < cost) return { ok: false, error: `Yetersiz Altın (${cost} gerekli).` };
  nation.treasury -= cost;
  prov.buildings[buildingId] = curLv + 1;
  return { ok: true };
}

export function setArmyDoctrine(
  state: ImperiumGameState,
  nationId: string,
  doctrine: ArmyDoctrine,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  const def = ARMY_DOCTRINES[doctrine];
  if (!nation || !def) return { ok: false, message: 'Geçersiz doktrin.' };
  if (nation.doctrine === doctrine) return { ok: false, message: 'Bu doktrin zaten aktif.' };
  const cost = Math.round(def.cost * getInflationMultiplier(nation));
  if (nation.treasury < cost) return { ok: false, message: `Doktrin değişimi için ${cost} Altın gerekli.` };
  nation.treasury -= cost;
  nation.doctrine = doctrine;
  return { ok: true, message: `Ordu Doktrini değişti: ${def.name}!` };
}

export function assimilateProvince(
  state: ImperiumGameState,
  nationId: string,
  provId: string,
): { ok: boolean; error?: string } {
  const nation = state.nations[nationId];
  const prov = state.provinces[provId];
  if (!nation || !prov || prov.ownerId !== nationId || prov.controllerId !== nationId) {
    return { ok: false, error: 'Şehir senin kontrolünde değil.' };
  }
  if (prov.assimilation >= 100) return { ok: false, error: 'Şehir tamamen asimile edildi.' };
  const cost = Math.round(400 * getInflationMultiplier(nation));
  if (nation.treasury < cost) return { ok: false, error: `Yetersiz Altın (${cost} gerekli).` };
  nation.treasury -= cost;
  const boost = Math.round(
    (24 + nation.tech.administration * 4) *
      (nation.activeLaws.governance === 'gov_central' ? 1.3 : 1.0) *
      (nation.unlockedLegacies?.includes('admin_reform') ? 1.25 : 1.0),
  );
  prov.assimilation = Math.min(100, prov.assimilation + boost);
  prov.unrest = Math.max(0, prov.unrest - 22);
  if (prov.assimilation >= 95) prov.coreOwnerId = nationId;
  return { ok: true };
}

export function investInProvince(
  state: ImperiumGameState,
  nationId: string,
  provId: string,
  customCost?: number,
): { ok: boolean; error?: string } {
  const nation = state.nations[nationId];
  const prov = state.provinces[provId];
  if (!nation || !prov || prov.ownerId !== nationId || prov.controllerId !== nationId) {
    return { ok: false, error: 'Şehir senin kontrolünde değil.' };
  }
  const { byId } = getWorldMap();
  const geo = byId[provId];
  const maxEco = Math.max(600, (geo?.baseEconomy ?? 180) * (3.2 + prov.development * 0.4 + prov.buildings.factory * 0.65));
  if (prov.economy >= maxEco * 0.99 && prov.development >= 10) {
    return { ok: false, error: 'Bu şehir ekonomik doygunluğa ulaştı!' };
  }
  const baseCost = Math.round(500 * getInflationMultiplier(nation));
  const cost = customCost && customCost > 0 ? Math.round(customCost) : baseCost;
  if (nation.treasury < cost) return { ok: false, error: `Yetersiz Altın (${cost} gerekli).` };
  nation.treasury -= cost;
  const scale = cost / Math.max(1, baseCost);
  const headroom = Math.max(0.25, 1 - prov.economy / (maxEco * 1.15));
  prov.economy = Math.min(Math.round(maxEco), prov.economy + Math.round(105 * scale * headroom * (1 + nation.tech.economy * 0.08)));
  if (scale >= 0.75) prov.development = Math.min(10, prov.development + 1);
  return { ok: true };
}

/** AoH2 Bulk Invest: Invest across highest-ROI owned cities up to budgetFraction of treasury! */
export function bulkInvestAllProvinces(
  state: ImperiumGameState,
  nationId: string,
  budgetFraction = 0.5,
): { ok: boolean; count: number; spent: number; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, count: 0, spent: 0, message: 'Devlet bulunamadı.' };
  const costPerCity = Math.round(210 * getInflationMultiplier(nation));
  const maxBudget = Math.floor(Math.max(0, nation.treasury) * clamp(budgetFraction, 0.1, 0.95));
  if (maxBudget < costPerCity) {
    return { ok: false, count: 0, spent: 0, message: `Toplu yatırım için en az ${costPerCity} Altın bütçe gerekli.` };
  }

  const owned = getNationProvinces(state, nationId)
    .filter((p) => p.controllerId === nationId)
    .sort((a, b) => (a.development - b.development) || (b.population - a.population));

  let count = 0;
  let spent = 0;
  for (const p of owned) {
    if (spent + costPerCity > maxBudget) break;
    const before = nation.treasury;
    const res = investInProvince(state, nationId, p.id);
    if (res.ok) {
      count++;
      spent += before - nation.treasury;
    }
  }
  if (count === 0) {
    return { ok: false, count: 0, spent: 0, message: 'Yatırım yapılabilecek uygun şehir kalmadı.' };
  }
  return {
    ok: true,
    count,
    spent: Math.round(spent),
    message: `${count} şehre toplu yatırım yapıldı (-${Math.round(spent).toLocaleString('tr-TR')} Altın)!`,
  };
}

/** AoH2 Bulk Assimilation: Assimilate all unconverted cities in ONE click! */
export function bulkAssimilateAllProvinces(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; count: number; spent: number; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, count: 0, spent: 0, message: 'Devlet bulunamadı.' };
  const targets = getNationProvinces(state, nationId)
    .filter((p) => p.controllerId === nationId && p.assimilation < 100)
    .sort((a, b) => a.assimilation - b.assimilation);

  if (targets.length === 0) {
    return { ok: false, count: 0, spent: 0, message: 'Tüm şehirlerin zaten %100 asimile edildi!' };
  }
  let count = 0;
  let spent = 0;
  for (const p of targets) {
    const before = nation.treasury;
    const res = assimilateProvince(state, nationId, p.id);
    if (!res.ok) break;
    count++;
    spent += before - nation.treasury;
  }
  if (count === 0) {
    const unitCost = Math.round(135 * getInflationMultiplier(nation));
    return { ok: false, count: 0, spent: 0, message: `Yetersiz Altın (şehir başı ${unitCost} Altın gerekli).` };
  }
  return {
    ok: true,
    count,
    spent: Math.round(spent),
    message: `${count} şehirde toplu asimilasyon uygulandı (-${Math.round(spent).toLocaleString('tr-TR')} Altın)!`,
  };
}

/** AoH2 National Festival: Boost stability, reduce unrest across all cities, +15% manpower for 6 turns! */
export function hostNationalFestival(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, message: 'Devlet bulunamadı.' };
  if ((nation.festivalUntilTurn ?? 0) >= state.turn) {
    return { ok: false, message: `Ulusal Festival zaten devam ediyor (${(nation.festivalUntilTurn ?? 0) - state.turn + 1} tur kaldı).` };
  }
  const owned = getNationProvinces(state, nationId);
  const cost = Math.round((240 + owned.length * 18) * getInflationMultiplier(nation));
  if (nation.treasury < cost) {
    return { ok: false, message: `Ulusal Festival için ${cost} Altın gerekli.` };
  }
  nation.treasury -= cost;
  nation.stability = clamp(nation.stability + 12, 0, 100);
  nation.festivalUntilTurn = state.turn + 6;
  for (const p of owned) {
    p.unrest = Math.max(0, p.unrest - 18);
  }
  state.newsFeed.unshift({
    turn: state.turn,
    text: `${nation.name} genelinde 6 turluk ULUSAL FESTİVAL başladı! (+12 İstikrar, +%15 İnsan Gücü)`,
    tone: 'event',
  });
  return { ok: true, message: `Ulusal Festival başladı! (+12 İstikrar, tüm şehirlerde -18 İsyan, 6 tur +%15 İnsan Gücü)` };
}

/** AoH3 Civilization Legacy Perk Unlock */
export function unlockLegacyPerk(
  state: ImperiumGameState,
  nationId: string,
  perkId: LegacyPerkId,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, message: 'Devlet bulunamadı.' };
  const perk = LEGACY_PERKS[perkId];
  if (!perk) return { ok: false, message: 'Miras bulunamadı.' };
  if (!nation.unlockedLegacies) nation.unlockedLegacies = [];
  if (nation.unlockedLegacies.includes(perkId)) {
    return { ok: false, message: 'Bu Uygarlık Mirası zaten açıldı.' };
  }
  const pts = nation.legacyPoints ?? 0;
  if (pts < perk.cost) {
    return { ok: false, message: `${perk.cost} Miras Puanı gerekli (Mevcut: ${pts}).` };
  }
  nation.legacyPoints = pts - perk.cost;
  nation.unlockedLegacies.push(perkId);
  return { ok: true, message: `Uygarlık Mirası açıldı: ${perk.name}!` };
}

/** AoH3 Golden Age (12 turns of +22% Tax, +20% Manpower, +25% Research!) */
export function startGoldenAge(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, message: 'Devlet bulunamadı.' };
  if ((nation.goldenAgeUntilTurn ?? 0) >= state.turn) {
    return { ok: false, message: `Altın Çağ zaten aktif (${(nation.goldenAgeUntilTurn ?? 0) - state.turn + 1} tur kaldı)!` };
  }
  const lpCost = 85;
  const goldCost = Math.round(380 * getInflationMultiplier(nation));
  if ((nation.legacyPoints ?? 0) < lpCost) {
    return { ok: false, message: `Altın Çağ için ${lpCost} Miras Puanı gerekli (Mevcut: ${nation.legacyPoints ?? 0}).` };
  }
  if (nation.treasury < goldCost) {
    return { ok: false, message: `Altın Çağ için ${goldCost} Altın gerekli.` };
  }
  nation.legacyPoints = (nation.legacyPoints ?? 0) - lpCost;
  nation.treasury -= goldCost;
  nation.goldenAgeUntilTurn = state.turn + 12;
  nation.stability = clamp(nation.stability + 10, 0, 100);
  state.newsFeed.unshift({
    turn: state.turn,
    text: `★ TARİHİ DÖNEM: ${nation.name} 12 turluk ALTIN ÇAĞ ilan etti!`,
    tone: 'event',
  });
  return { ok: true, message: '★ 12 turluk ALTIN ÇAĞ başladı! (+%22 Vergi, +%20 İnsan Gücü, +%25 Araştırma)' };
}

/** AoH2/AoH3 Mutual Trade Pact */
export function proposeTradePact(
  state: ImperiumGameState,
  actorId: string,
  targetId: string,
): { ok: boolean; message: string } {
  const actor = state.nations[actorId];
  const target = state.nations[targetId];
  if (!actor || !target || target.eliminated) return { ok: false, message: 'Devlet bulunamadı.' };
  if (areAtWar(state, actorId, targetId)) return { ok: false, message: 'Savaştaki ülkeyle ticaret anlaşması yapılamaz.' };
  if (actor.diplomacyPoints < 2) return { ok: false, message: '2 Diplomasi Puanı gerekli.' };
  const rel = getRelation(state, actorId, targetId);
  if ((rel.tradePactUntilTurn ?? 0) >= state.turn) {
    return { ok: false, message: 'Ticaret Anlaşması zaten yürürlükte.' };
  }

  // Human-to-Human Trade Pact Offer in Multiplayer!
  if (isHumanNation(state, targetId) && targetId !== actorId) {
    actor.diplomacyPoints -= 2;
    state.incomingOffers = state.incomingOffers.filter(
      (o) => !(o.kind === 'trade_pact' && o.fromNationId === actorId && o.toNationId === targetId),
    );
    state.incomingOffers.push({
      id: `offer:tradepact:${actorId}:${targetId}:${state.turn}`,
      fromNationId: actorId,
      toNationId: targetId,
      kind: 'trade_pact',
      createdTurn: state.turn,
      expiresTurn: state.turn + 5,
      summary: `${actor.name} (Oyuncu) seninle 18 turluk Ticaret Anlaşması imzalamak istiyor (+%8 Ticaret Geliri).`,
    });
    return { ok: true, message: `${target.name} (Oyuncu) devletine Ticaret Anlaşması teklifi gönderildi!` };
  }

  if (rel.score < -15 && !rel.allied) {
    return { ok: false, message: `${target.name} düşük ilişkiler (${rel.score}) nedeniyle Ticaret Anlaşmasını reddetti.` };
  }
  actor.diplomacyPoints -= 2;
  rel.tradePactUntilTurn = state.turn + 18;
  rel.score = clamp(rel.score + 12, -100, 100);
  if (rel.embargoBy) rel.embargoBy = rel.embargoBy.filter((x) => x !== actorId && x !== targetId);
  return { ok: true, message: `${target.name} ile 18 turluk Ticaret Anlaşması imzalandı! (+%8 Ticaret Geliri)` };
}

/** AoH2/AoH3 Economic Embargo */
export function toggleEmbargo(
  state: ImperiumGameState,
  actorId: string,
  targetId: string,
): { ok: boolean; message: string } {
  const actor = state.nations[actorId];
  const target = state.nations[targetId];
  if (!actor || !target || target.eliminated) return { ok: false, message: 'Devlet bulunamadı.' };
  const rel = getRelation(state, actorId, targetId);
  const list = rel.embargoBy ?? [];
  if (list.includes(actorId)) {
    rel.embargoBy = list.filter((x) => x !== actorId);
    rel.score = clamp(rel.score + 10, -100, 100);
    return { ok: true, message: `${target.name} üzerindeki ekonomik ambargo kaldırıldı.` };
  }
  if (actor.diplomacyPoints < 1) return { ok: false, message: '1 Diplomasi Puanı gerekli.' };
  actor.diplomacyPoints -= 1;
  rel.embargoBy = [...list, actorId];
  rel.tradePactUntilTurn = 0;
  rel.score = clamp(rel.score - 25, -100, 100);
  return { ok: true, message: `${target.name} devletine EKONOMİK AMBARGO uygulandı! (Gelirleri -%12 düşer)` };
}

/** AoH2 Ultimatum Evaluation (Demand Border Cities or Vassalization via Military Overmatch!) */
export function evaluateUltimatum(
  state: ImperiumGameState,
  actorId: string,
  targetId: string,
  kind: 'annex_border' | 'vassalize',
): { canSend: boolean; willSubmit: boolean; powerRatio: number; borderCityIds: string[]; summary: string } {
  const actor = state.nations[actorId];
  const target = state.nations[targetId];
  if (!actor || !target || target.eliminated || areAtWar(state, actorId, targetId)) {
    return { canSend: false, willSubmit: false, powerRatio: 0, borderCityIds: [], summary: 'Ültimatom gönderilemez (savaşta veya elenmiş).' };
  }
  const rel = getRelation(state, actorId, targetId);
  if (rel.allied) {
    return { canSend: false, willSubmit: false, powerRatio: 0, borderCityIds: [], summary: 'Müttefik devlete ültimatom gönderilemez.' };
  }
  const { byId } = getWorldMap();
  const actorProvs = new Set(getNationProvinces(state, actorId).map((p) => p.id));
  const targetProvs = getNationProvinces(state, targetId);
  const borderCityIds = targetProvs
    .filter((p) => !p.isCapital && (byId[p.id]?.neighbors ?? []).some((n) => actorProvs.has(n)))
    .slice(0, 3)
    .map((p) => p.id);

  if (kind === 'annex_border' && borderCityIds.length === 0) {
    return {
      canSend: false,
      willSubmit: false,
      powerRatio: 0,
      borderCityIds: [],
      summary: 'İstenecek başkent dışı sınır şehri yok (Vasal ültimatomu deneyebilirsin).',
    };
  }

  const actorArmies = getNationTotalArmy(state, actorId);
  const targetArmies = Math.max(400, getNationTotalArmy(state, targetId));
  const diploBonus = actor.unlockedLegacies?.includes('grand_diplomacy') ? 0.35 : 0;
  const powerRatio = Number(((actorArmies / targetArmies) + diploBonus).toFixed(2));
  const threshold = kind === 'vassalize' ? 3.2 : 2.3;
  const willSubmit = powerRatio >= threshold && targetProvs.length <= (kind === 'vassalize' ? 12 : 25);

  return {
    canSend: actor.diplomacyPoints >= 3,
    willSubmit,
    powerRatio,
    borderCityIds,
    summary: willSubmit
      ? `${target.name} askeri gücünden (${powerRatio}x) korkuyor — KABUL ETMESİ YÜKSEK!`
      : `${target.name} direnebilir (${powerRatio}x < ${threshold}x) — reddederse OTOMATİK SAVAŞ başlar!`,
  };
}

/** AoH2 Send Ultimatum: Submit peacefully or trigger instant War! */
export function sendUltimatum(
  state: ImperiumGameState,
  actorId: string,
  targetId: string,
  kind: 'annex_border' | 'vassalize',
): { ok: boolean; accepted: boolean; message: string } {
  const actor = state.nations[actorId];
  const target = state.nations[targetId];
  if (!actor || !target) return { ok: false, accepted: false, message: 'Devlet bulunamadı.' };
  if (actor.diplomacyPoints < 3) {
    return { ok: false, accepted: false, message: 'Ültimatom için 3 Diplomasi Puanı gerekli.' };
  }
  const ev = evaluateUltimatum(state, actorId, targetId, kind);
  if (!ev.canSend) return { ok: false, accepted: false, message: ev.summary };

  actor.diplomacyPoints -= 3;
  actor.aggressiveExpansion = clamp(actor.aggressiveExpansion + 14, 0, 100);
  const rel = getRelation(state, actorId, targetId);

  if (ev.willSubmit) {
    if (kind === 'annex_border') {
      for (const pid of ev.borderCityIds) {
        const p = state.provinces[pid];
        if (!p) continue;
        repatriateArmies(state, p, targetId);
        p.ownerId = actorId;
        p.controllerId = actorId;
        p.assimilation = Math.min(p.assimilation, 45);
      }
      rel.truceUntilTurn = state.turn + 10;
      rel.score = clamp(rel.score - 40, -100, 100);
      state.newsFeed.unshift({
        turn: state.turn,
        text: `ÜLTİMATOM KABUL EDİLDİ: ${target.name}, ${ev.borderCityIds.length} sınır şehrini savaşmadan ${actor.name} devletine devretti!`,
        tone: 'event',
      });
      return {
        ok: true,
        accepted: true,
        message: `${target.name} ültimatomu KABUL ETTİ! ${ev.borderCityIds.length} sınır şehri savaşsız imparatorluğuna katıldı!`,
      };
    }
    target.vassalOf = actorId;
    rel.allied = true;
    rel.truceUntilTurn = state.turn + 15;
    state.newsFeed.unshift({
      turn: state.turn,
      text: `ÜLTİMATOM KABUL EDİLDİ: ${target.name} savaşmadan ${actor.name} devletinin VASALI oldu!`,
      tone: 'event',
    });
    return {
      ok: true,
      accepted: true,
      message: `${target.name} ültimatomu KABUL ETTİ ve vasalın oldu!`,
    };
  }

  // Refused -> Instant War!
  declareWar(state, actorId, targetId);
  state.newsFeed.unshift({
    turn: state.turn,
    text: `ÜLTİMATOM REDDEDİLDİ: ${target.name} boyun eğmedi — ${actor.name} ile SAVAŞ BAŞLADI!`,
    tone: 'war',
  });
  return {
    ok: true,
    accepted: false,
    message: `${target.name} ültimatomu REDDETTİ! Savaş otomatik olarak başladı!`,
  };
}

export function takeLoan(state: ImperiumGameState, nationId: string): { ok: boolean; message: string } {
  const n = state.nations[nationId];
  if (!n) return { ok: false, message: 'Devlet bulunamadı.' };
  if (n.loans >= 5) return { ok: false, message: 'Maksimum kredi limitine (5 kredi) ulaştın!' };
  n.loans += 1;
  n.treasury += 600;
  n.inflation = clamp(Number((n.inflation + 3.5).toFixed(1)), 0, 50);
  return { ok: true, message: '+600 Altın Devlet Kredisi çekildi (+%3.5 Enflasyon, -32 Altın/tur faiz).' };
}

export function repayLoan(state: ImperiumGameState, nationId: string): { ok: boolean; message: string } {
  const n = state.nations[nationId];
  if (!n) return { ok: false, message: 'Devlet bulunamadı.' };
  if (n.loans <= 0) return { ok: false, message: 'Ödenecek aktif kredi yok.' };
  if (n.treasury < 640) return { ok: false, message: 'Kredi kapatmak için 640 Altın gerekli.' };
  n.treasury -= 640;
  n.loans -= 1;
  n.inflation = clamp(Number((n.inflation - 1.0).toFixed(1)), 0, 50);
  return { ok: true, message: '1 Devlet Kredisi kapatıldı (-%1 Enflasyon)!' };
}

/** Safely deposit troops back into a nation's home capital or controlled city (ZERO vanished soldiers!) */
function repatriateTroopsToHome(
  state: ImperiumGameState,
  nationId: string,
  troops: number,
  excludeProvId?: string,
): void {
  if (troops <= 0) return;
  const nation = state.nations[nationId];
  if (!nation || nation.eliminated) return;

  const cap = state.provinces[nation.capitalId];
  if (cap && cap.id !== excludeProvId && cap.ownerId === nationId && cap.controllerId === nationId) {
    cap.armies += troops;
    return;
  }
  const ownCtrl = Object.values(state.provinces).find(
    (p) => p.id !== excludeProvId && p.ownerId === nationId && p.controllerId === nationId,
  );
  if (ownCtrl) {
    ownCtrl.armies += troops;
    return;
  }
  const anyCtrl = Object.values(state.provinces).find(
    (p) => p.id !== excludeProvId && p.controllerId === nationId,
  );
  if (anyCtrl) {
    anyCtrl.armies += troops;
  }
}

/** Safely evacuate armies from a province back to their former controller's home territory */
function repatriateArmies(
  state: ImperiumGameState,
  prov: ProvinceState,
  formerControllerId: string,
): void {
  const troops = prov.armies;
  prov.armies = 0;
  repatriateTroopsToHome(state, formerControllerId, troops, prov.id);
}

/** Cancel any pending march orders & routes targeting territory between two nations that just made peace */
function cancelOrdersBetween(state: ImperiumGameState, aId: string, bId: string): void {
  for (let i = state.pendingOrders.length - 1; i >= 0; i--) {
    const ord = state.pendingOrders[i];
    const target = state.provinces[ord.toId];
    if (!target) continue;
    const involvesPair =
      (ord.nationId === aId && (target.ownerId === bId || target.controllerId === bId)) ||
      (ord.nationId === bId && (target.ownerId === aId || target.controllerId === aId));
    if (involvesPair) {
      const origin = state.provinces[ord.fromId];
      if (origin && origin.controllerId === ord.nationId) {
        origin.armies += ord.troops;
      } else {
        repatriateTroopsToHome(state, ord.nationId, ord.troops);
      }
      state.pendingOrders.splice(i, 1);
    }
  }
  if (Array.isArray(state.armyRoutes)) {
    state.armyRoutes = state.armyRoutes.filter((r) => {
      if (r.nationId !== aId && r.nationId !== bId) return true;
      const enemyId = r.nationId === aId ? bId : aId;
      return !r.path.some((pid) => {
        const p = state.provinces[pid];
        return p && (p.ownerId === enemyId || p.controllerId === enemyId);
      });
    });
  }
}

/**
 * Global Invariant Sweeper:
 * Guarantees NO city can EVER remain stuck occupied by an eliminated nation
 * or a nation that is no longer at war with the legal owner (fixes the Cyprus stuck-occupation bug!).
 */
export function cleanupInvalidOccupations(state: ImperiumGameState): void {
  // 1. Prune wars involving eliminated nations
  state.wars = state.wars.filter((w) => {
    const a = state.nations[w.attackerId];
    const d = state.nations[w.defenderId];
    return Boolean(a && d && !a.eliminated && !d.eliminated);
  });

  // 2. Restore any province controlled by a foreign nation that is eliminated or not at war with owner
  for (const p of Object.values(state.provinces)) {
    if (p.isSea) {
      if (p.controllerId !== 'SEA') {
        const fleetOwner = state.nations[p.controllerId];
        if (!fleetOwner || fleetOwner.eliminated || p.armies <= 0) {
          p.controllerId = 'SEA';
          p.armies = 0;
        }
      }
      continue;
    }
    if (p.controllerId === p.ownerId) continue;
    const occupier = state.nations[p.controllerId];
    const owner = state.nations[p.ownerId];
    const invalidOccupier =
      !occupier || occupier.eliminated || !owner || !areAtWar(state, p.controllerId, p.ownerId);
    if (invalidOccupier) {
      const oldController = p.controllerId;
      repatriateArmies(state, p, oldController);
      p.controllerId = p.ownerId;
    }
  }
}

export function evaluateAllyCall(
  state: ImperiumGameState,
  callerId: string,
  allyId: string,
  enemyId: string,
  isDefensive: boolean,
): { canCall: boolean; willAccept: boolean; score: number; reason: string } {
  const caller = state.nations[callerId];
  const ally = state.nations[allyId];
  const enemy = state.nations[enemyId];
  if (!caller || !ally || !enemy || ally.eliminated || enemy.eliminated) {
    return { canCall: false, willAccept: false, score: -100, reason: 'Devlet aktif değil.' };
  }
  if (allyId === callerId || allyId === enemyId) {
    return { canCall: false, willAccept: false, score: -100, reason: 'Geçersiz hedef.' };
  }
  const relCaller = getRelation(state, callerId, allyId);
  if (!relCaller.allied) {
    return { canCall: false, willAccept: false, score: -100, reason: 'Müttefik değilsiniz.' };
  }
  if (areAtWar(state, allyId, enemyId)) {
    return { canCall: false, willAccept: false, score: 0, reason: 'Zaten bu düşmanla savaşta.' };
  }
  const relEnemy = getRelation(state, allyId, enemyId);
  if (!isDefensive && relEnemy.truceUntilTurn > state.turn) {
    return {
      canCall: false,
      willAccept: false,
      score: -50,
      reason: `Düşmanla ateşkesi var (${relEnemy.truceUntilTurn - state.turn} tur).`,
    };
  }
  if (!isDefensive && relEnemy.nonAggressionUntilTurn > state.turn) {
    return { canCall: false, willAccept: false, score: -50, reason: 'Düşmanla saldırmazlık paktı var.' };
  }

  const allyWarsCount = state.wars.filter(
    (w) => w.attackerId === allyId || w.defenderId === allyId,
  ).length;

  let score = isDefensive ? 40 : 12;
  score += Math.round(relCaller.score * 0.45);
  score -= Math.round(relEnemy.score * 0.45);
  score -= Math.round(ally.warExhaustion * 0.55);
  if (allyWarsCount >= 2) score -= 28;
  else if (allyWarsCount === 1) score -= 10;
  if (relEnemy.allied) score -= 45;

  const willAccept = score >= 15;
  const reason = willAccept
    ? `Katılmaya Hazır (Skor: +${score})`
    : `Tereddütlü / Reddedebilir (Skor: ${score})`;
  return { canCall: true, willAccept, score, reason };
}

export function callAllyToWar(
  state: ImperiumGameState,
  callerId: string,
  allyId: string,
  enemyId: string,
  isDefensive = false,
): { ok: boolean; accepted: boolean; message: string } {
  const caller = state.nations[callerId];
  const ally = state.nations[allyId];
  const enemy = state.nations[enemyId];
  if (!caller || !ally || !enemy || ally.eliminated || enemy.eliminated) {
    return { ok: false, accepted: false, message: 'Devlet aktif değil.' };
  }
  const relCaller = getRelation(state, callerId, allyId);
  if (!relCaller.allied) {
    return { ok: false, accepted: false, message: 'Müttefik değilsiniz.' };
  }
  if (areAtWar(state, allyId, enemyId)) {
    return { ok: false, accepted: false, message: 'Müttefik zaten bu düşmanla savaşta.' };
  }

  // If the ally is another HUMAN player in Multiplayer, send them a live Call-to-Arms offer!
  if (isHumanNation(state, allyId) && allyId !== callerId) {
    const dup = state.incomingOffers.some(
      (o) =>
        o.kind === 'call_ally' &&
        o.fromNationId === callerId &&
        o.toNationId === allyId &&
        o.callAllyEnemyId === enemyId,
    );
    if (!dup) {
      state.incomingOffers.push({
        id: `offer:call:${callerId}:${allyId}:${enemyId}:${state.turn}`,
        fromNationId: callerId,
        toNationId: allyId,
        kind: 'call_ally',
        createdTurn: state.turn,
        expiresTurn: state.turn + 3,
        summary: `${caller.name} seni ${enemy.name} devletine karşı SAVAŞA ÇAĞIRIYOR!`,
        callAllyEnemyId: enemyId,
      });
    }
    return {
      ok: true,
      accepted: true,
      message: `${ally.name} (Oyuncu) için Savaş Çağrısı gönderildi!`,
    };
  }

  const evalRes = evaluateAllyCall(state, callerId, allyId, enemyId, isDefensive);
  if (!evalRes.canCall) {
    return { ok: false, accepted: false, message: evalRes.reason };
  }

  if (evalRes.willAccept) {
    const res = declareWar(state, allyId, enemyId, { skipAllies: true, isCoalition: isDefensive });
    if (!res.ok) {
      return { ok: false, accepted: false, message: res.error ?? 'Savaşa katılamadı.' };
    }
    // Lock called-in ally to war leader so they NEVER sign separate peace before caller makes peace!
    const createdWar = findWarBetween(state, allyId, enemyId);
    if (createdWar) createdWar.lockedToLeaderId = callerId;
    relCaller.score = clamp(relCaller.score + 10, -100, 100);
    state.newsFeed.unshift({
      turn: state.turn,
      text: `MÜTTEFİK ÇAĞRISI: ${ally.name}, ${caller.name} yanında ${enemy.name}’ye karşı savaşa katıldı!`,
      tone: 'war',
    });
    return {
      ok: true,
      accepted: true,
      message: `${ally.name} çağrını kabul etti ve ${enemy.name} devletine savaş açtı!`,
    };
  }

  // Ally declined call to arms -> alliance breaks!
  relCaller.allied = false;
  relCaller.score = clamp(relCaller.score - 35, -100, 100);
  state.newsFeed.unshift({
    turn: state.turn,
    text: `${ally.name}, ${caller.name}’nin savaş çağrısını reddetti — İTTİFAK BOZULDU!`,
    tone: 'event',
  });
  return {
    ok: true,
    accepted: false,
    message: `${ally.name} savaş çağrısını reddetti! İttifak bozuldu.`,
  };
}

export function declareWar(
  state: ImperiumGameState,
  attackerId: string,
  defenderId: string,
  opts?: { isCoalition?: boolean; skipAllies?: boolean },
): { ok: boolean; error?: string } {
  if (attackerId === defenderId) return { ok: false, error: 'Kendine savaş açamazsın.' };
  const att = state.nations[attackerId];
  const def = state.nations[defenderId];
  if (!att || !def || att.eliminated || def.eliminated) return { ok: false, error: 'Devlet aktif değil.' };
  if (areAtWar(state, attackerId, defenderId)) return { ok: false, error: 'Zaten savaştasınız.' };
  const rel = getRelation(state, attackerId, defenderId);
  if (!opts?.isCoalition) {
    if (rel.truceUntilTurn > state.turn) {
      return { ok: false, error: `Ateşkes ${rel.truceUntilTurn - state.turn} tur daha devam ediyor.` };
    }
    if (rel.nonAggressionUntilTurn > state.turn) {
      return { ok: false, error: 'Saldırmazlık paktı yürürlükte.' };
    }
  }

  rel.allied = false;
  rel.score = clamp(rel.score - 65, -100, 100);
  state.wars.push({
    id: `war:${attackerId}:${defenderId}:${state.turn}:${Math.random()}`,
    attackerId,
    defenderId,
    startedTurn: state.turn,
    attackerScore: 0,
    attackerCasualties: 0,
    defenderCasualties: 0,
    isCoalition: opts?.isCoalition,
  });

  state.newsFeed.unshift({
    turn: state.turn,
    text: opts?.isCoalition
      ? `KOALİSYON SAVAŞI: ${att.name}, ${def.name} yayılmasına karşı SAVAŞ AÇTI!`
      : `${att.name}, ${def.name} devletine SAVAŞ İLAN ETTİ!`,
    tone: 'war',
  });

  // Defensive Allies & Vassals automatically enter the war!
  if (!opts?.skipAllies) {
    for (const other of Object.values(state.nations)) {
      if (other.eliminated || other.id === attackerId || other.id === defenderId) continue;
      // Vassals & Puppets of either side automatically join their Overlord's war
      if ((other.vassalOf === defenderId || other.puppetOf === defenderId) && !areAtWar(state, other.id, attackerId)) {
        declareWar(state, other.id, attackerId, { skipAllies: true, isCoalition: true });
        continue;
      }
      if ((other.vassalOf === attackerId || other.puppetOf === attackerId) && !areAtWar(state, other.id, defenderId)) {
        declareWar(state, other.id, defenderId, { skipAllies: true });
        continue;
      }
      const allyRel = getRelation(state, defenderId, other.id);
      if (allyRel.allied && !areAtWar(state, other.id, attackerId)) {
        callAllyToWar(state, defenderId, other.id, attackerId, true);
      }
    }
  }

  if (state.newsFeed.length > 40) state.newsFeed.length = 40;
  return { ok: true };
}

/** Count active allies of a nation */
function countAllies(state: ImperiumGameState, nationId: string): number {
  let count = 0;
  for (const other of Object.values(state.nations)) {
    if (other.eliminated || other.id === nationId) continue;
    if (getRelation(state, nationId, other.id).allied) count++;
  }
  return count;
}

/** Check if two nations share a direct land/sea border */
function areNeighbors(
  state: ImperiumGameState,
  aId: string,
  bId: string,
  provincesByOwner?: Map<string, ProvinceState[]>,
): boolean {
  const { byId } = getWorldMap();
  const aProvs = provincesByOwner ? (provincesByOwner.get(aId) ?? []) : Object.values(state.provinces);
  for (let i = 0; i < aProvs.length; i++) {
    const p = aProvs[i];
    if (!provincesByOwner && p.ownerId !== aId) continue;
    for (const nid of byId[p.id]?.neighbors ?? []) {
      if (state.provinces[nid]?.ownerId === bId) return true;
    }
  }
  return false;
}

/**
 * Strategic Alliance AI Evaluator (EU4 / AoH3 style transparent factor breakdown).
 * AI evaluates whether allying with proposer genuinely serves its strategic interest!
 */
export function evaluateAllianceOffer(
  state: ImperiumGameState,
  proposerId: string,
  targetId: string,
): DiplomaticEvaluation {
  const proposer = state.nations[proposerId];
  const target = state.nations[targetId];
  if (!proposer || !target || target.eliminated || proposerId === targetId) {
    return { canPropose: false, willAccept: false, score: -100, summary: 'Geçersiz devlet', factors: [] };
  }
  const rel = getRelation(state, proposerId, targetId);
  if (rel.allied) {
    return { canPropose: false, willAccept: false, score: 0, summary: 'Zaten müttefiksiniz', factors: [] };
  }
  if (areAtWar(state, proposerId, targetId)) {
    return { canPropose: false, willAccept: false, score: -100, summary: 'Savaş halindeyken ittifak kurulamaz', factors: [] };
  }

  const factors: DiplomaticFactor[] = [];
  factors.push({ label: 'Temel İsteksizlik', delta: -32 });

  const relDelta = Math.round(rel.score * 0.65);
  if (relDelta !== 0) factors.push({ label: `Diplomatik İlişki (${rel.score >= 0 ? '+' : ''}${rel.score})`, delta: relDelta });

  // Shared active enemy at war -> massive strategic incentive!
  const myEnemies = new Set(
    state.wars
      .filter((w) => w.attackerId === proposerId || w.defenderId === proposerId)
      .map((w) => (w.attackerId === proposerId ? w.defenderId : w.attackerId)),
  );
  const theirEnemies = new Set(
    state.wars
      .filter((w) => w.attackerId === targetId || w.defenderId === targetId)
      .map((w) => (w.attackerId === targetId ? w.defenderId : w.attackerId)),
  );
  let sharedWarEnemy = false;
  for (const e of myEnemies) {
    if (theirEnemies.has(e)) {
      sharedWarEnemy = true;
      break;
    }
  }
  if (sharedWarEnemy) {
    factors.push({ label: 'Ortak Savaş Düşmanı', delta: 34 });
  } else {
    // Shared diplomatic rival (both have <= -30 relation with same active nation)
    let sharedRival = false;
    for (const other of Object.values(state.nations)) {
      if (other.eliminated || other.id === proposerId || other.id === targetId) continue;
      if (
        getRelation(state, proposerId, other.id).score <= -30 &&
        getRelation(state, targetId, other.id).score <= -30
      ) {
        sharedRival = true;
        break;
      }
    }
    if (sharedRival) factors.push({ label: 'Ortak Rakip / Tehdit', delta: 18 });
  }

  // Military power balance: AI wants capable allies, dislikes tiny weaklings or terrifying conquerors
  const myArmy = Math.max(1, getNationTotalArmy(state, proposerId));
  const theirArmy = Math.max(1, getNationTotalArmy(state, targetId));
  const ratio = myArmy / theirArmy;
  if (ratio >= 1.2 && ratio <= 3.5) {
    factors.push({ label: 'Güçlü Askeri Ortak', delta: 16 });
  } else if (ratio >= 0.7 && ratio < 1.2) {
    factors.push({ label: 'Dengeli Askeri Güç', delta: 8 });
  } else if (ratio < 0.35) {
    factors.push({ label: 'Zayıf Askeri Güç', delta: -18 });
  } else if (ratio > 4.0) {
    factors.push({ label: 'Aşırı Güç Farkı (Korku)', delta: -12 });
  }

  // Ideology alignment
  if (proposer.ideology === target.ideology) {
    factors.push({ label: `Aynı Yönetim (${target.ideology})`, delta: 10 });
  } else {
    factors.push({ label: 'Farklı İdeoloji', delta: -9 });
  }

  // Aggressive Expansion distrust!
  if (proposer.aggressiveExpansion >= 15) {
    const aePen = -Math.round(proposer.aggressiveExpansion * 0.65);
    factors.push({ label: `Saldırgan Genişleme (AE ${Math.round(proposer.aggressiveExpansion)})`, delta: aePen });
  }

  // Existing ally saturation
  const targetAllies = countAllies(state, targetId);
  if (targetAllies >= 2) {
    factors.push({ label: `Mevcut İttifaklar (${targetAllies})`, delta: -24 });
  } else if (targetAllies === 1) {
    factors.push({ label: 'Mevcut İttifak (1)', delta: -8 });
  } else {
    factors.push({ label: 'Müttefik Arayışı', delta: 6 });
  }

  // Personality
  if (target.personality === 'diplomat') factors.push({ label: 'Diplomatik Devlet', delta: 8 });
  else if (target.personality === 'defensive') factors.push({ label: 'Savunmacı Politika', delta: 6 });
  else if (target.personality === 'expansionist' && areNeighbors(state, proposerId, targetId)) {
    factors.push({ label: 'Yayılmacı Komşu Çıkar Çatışması', delta: -14 });
  }

  // Proposer already in active wars target doesn't want to get dragged into
  if (myEnemies.size > 0 && !sharedWarEnemy) {
    factors.push({ label: 'Teklif Eden Savaş Halinde', delta: -18 });
  }

  const score = factors.reduce((s, f) => s + f.delta, 0);
  const willAccept = score >= 0;
  return {
    canPropose: true,
    willAccept,
    score,
    summary: willAccept ? `Kabul Eder (+${score})` : `Reddeder (${score})`,
    factors,
  };
}

/**
 * Strategic Non-Aggression Pact AI Evaluator.
 */
export function evaluatePactOffer(
  state: ImperiumGameState,
  proposerId: string,
  targetId: string,
): DiplomaticEvaluation {
  const proposer = state.nations[proposerId];
  const target = state.nations[targetId];
  if (!proposer || !target || target.eliminated || proposerId === targetId) {
    return { canPropose: false, willAccept: false, score: -100, summary: 'Geçersiz devlet', factors: [] };
  }
  const rel = getRelation(state, proposerId, targetId);
  if (areAtWar(state, proposerId, targetId)) {
    return { canPropose: false, willAccept: false, score: -100, summary: 'Savaş halindeyken pakt imzalanamaz', factors: [] };
  }
  if (rel.nonAggressionUntilTurn > state.turn) {
    return { canPropose: false, willAccept: false, score: 0, summary: 'Pakt zaten yürürlükte', factors: [] };
  }

  const factors: DiplomaticFactor[] = [];
  factors.push({ label: 'Temel Temkin', delta: -16 });

  const relDelta = Math.round(rel.score * 0.6);
  if (relDelta !== 0) factors.push({ label: `İlişki (${rel.score >= 0 ? '+' : ''}${rel.score})`, delta: relDelta });

  const myArmy = Math.max(1, getNationTotalArmy(state, proposerId));
  const theirArmy = Math.max(1, getNationTotalArmy(state, targetId));
  if (myArmy > theirArmy * 1.25) {
    factors.push({ label: 'Askeri Caydırıcılığın', delta: 14 });
  } else if (theirArmy > myArmy * 1.8 && target.personality === 'expansionist') {
    factors.push({ label: 'Sana Karşı Yayılma Hedefi', delta: -18 });
  }

  if (proposer.aggressiveExpansion >= 20) {
    factors.push({ label: 'Saldırgan Genişleme Şüphesi', delta: -Math.round(proposer.aggressiveExpansion * 0.4) });
  }

  if (proposer.ideology === target.ideology) factors.push({ label: 'İdeoloji Uyumu', delta: 6 });
  if (target.personality === 'defensive' || target.personality === 'mercantile') {
    factors.push({ label: 'Barışçıl / Ticari Politika', delta: 9 });
  }
  if (target.warExhaustion >= 20) {
    factors.push({ label: 'Savaş Yorgunluğu', delta: 10 });
  }

  const score = factors.reduce((s, f) => s + f.delta, 0);
  const willAccept = score >= 0;
  return {
    canPropose: true,
    willAccept,
    score,
    summary: willAccept ? `Kabul Eder (+${score})` : `Reddeder (${score})`,
    factors,
  };
}

/**
 * Strategic Peace Treaty AI Evaluator (considers War Score, Demand Cost,
 * War Exhaustion, Occupied Capital, Remaining Army Balance, Debt/Inflation, War Duration!).
 */
export function evaluatePeaceTreaty(
  state: ImperiumGameState,
  proposerId: string,
  deal: PeaceDealProposal,
): DiplomaticEvaluation {
  const war = state.wars.find((w) => w.id === deal.warId);
  const proposer = state.nations[proposerId];
  const target = state.nations[deal.targetNationId];
  if (!war || !proposer || !target) {
    return { canPropose: false, willAccept: false, score: -100, summary: 'Aktif savaş yok', factors: [] };
  }

  const targetProvs = getNationProvinces(state, deal.targetNationId);
  const alliedWarPartners = getCoalitionAlliesAgainst(state, proposerId, deal.targetNationId);
  const coalitionIds = new Set([proposerId, ...alliedWarPartners]);
  const fullyOccupied =
    targetProvs.length > 0 && targetProvs.every((p) => coalitionIds.has(p.controllerId));

  if (fullyOccupied) {
    return {
      canPropose: true,
      willAccept: true,
      score: 100,
      summary: 'Kabul Eder (Tam Koalisyon İşgali +100)',
      factors: [{ label: 'Tam İşgal — Tüm Şehirler Düştü', delta: 100 }],
    };
  }

  const myScore = Math.round(getCoalitionWarScore(state, war.id, proposerId));
  const cost = getPeaceDealScoreCost(state, deal);
  const factors: DiplomaticFactor[] = [];

  factors.push({ label: 'Savaş Skoru', delta: myScore });
  if (cost > 0) factors.push({ label: 'Antlaşma Talep Bedeli', delta: -cost });

  // Target War Exhaustion pushes AI toward peace!
  if (target.warExhaustion >= 5) {
    factors.push({
      label: `Düşman Savaş Yorgunluğu (%${Math.round(target.warExhaustion)})`,
      delta: Math.round(target.warExhaustion * 0.42),
    });
  }

  // Capital occupied!
  const targetCap = state.provinces[target.capitalId];
  if (targetCap && targetCap.controllerId === proposerId) {
    factors.push({ label: 'Düşman Başkenti İşgalde', delta: 20 });
  }

  // Remaining Military Balance
  const myArmy = Math.max(1, getNationTotalArmy(state, proposerId));
  const theirArmy = Math.max(1, getNationTotalArmy(state, deal.targetNationId));
  const milDelta = clamp(Math.round((myArmy / theirArmy - 1) * 14), -24, 24);
  if (Math.abs(milDelta) >= 3) {
    factors.push({
      label: milDelta > 0 ? 'Askeri Üstünlüğün' : 'Düşmanın Ordu Üstünlüğü',
      delta: milDelta,
    });
  }

  // Economic distress (loans & high inflation)
  const ecoDistress = target.loans * 5 + (target.inflation >= 15 ? 8 : 0);
  if (ecoDistress > 0) {
    factors.push({ label: 'Düşman Ekonomik Krizi (Borç/Enflasyon)', delta: ecoDistress });
  }

  // War duration & strict White Peace rebalance
  const warTurns = Math.max(0, state.turn - war.startedTurn);
  const isWhitePeace = cost === 0 && !deal.demandVassal && !deal.demandReparations;
  if (isWhitePeace) {
    if (warTurns < 8) {
      factors.push({ label: `Erken Beyaz Barış Direnci (${warTurns}/8 tur)`, delta: -(34 - warTurns * 3) });
    } else if (warTurns >= 12) {
      factors.push({ label: `Uzayan Savaş Yorgunluğu (${warTurns} tur)`, delta: Math.min(18, Math.round((warTurns - 10) * 1.4)) });
    }
    if (myScore < -15) {
      factors.push({ label: 'Kazanan Taraf Beyaz Barış İstemiyor', delta: -18 });
    }
  } else if (warTurns >= 8) {
    factors.push({ label: `Savaş Süresi (${warTurns} tur)`, delta: Math.min(14, Math.round((warTurns - 4) * 1.0)) });
  } else if (warTurns <= 2) {
    factors.push({ label: 'Savaş Henüz Yeni Başladı', delta: -16 });
  }

  // Personality stubbornness when losing cities
  if (cost > 0 && (target.personality === 'defensive' || target.personality === 'expansionist')) {
    factors.push({ label: 'Devlet Direnci', delta: -7 });
  }

  const score = factors.reduce((s, f) => s + f.delta, 0);
  const willAccept = score >= 0;
  return {
    canPropose: true,
    willAccept,
    score,
    summary: willAccept ? `Kabul Eder (+${score})` : `Reddeder (${score})`,
    factors,
  };
}

export function evaluateAccessOffer(
  state: ImperiumGameState,
  proposerId: string,
  targetId: string,
): DiplomaticEvaluation {
  const proposer = state.nations[proposerId];
  const target = state.nations[targetId];
  if (!proposer || !target || target.eliminated || proposerId === targetId) {
    return { canPropose: false, willAccept: false, score: -100, summary: 'Geçersiz devlet', factors: [] };
  }
  if (areAtWar(state, proposerId, targetId)) {
    return { canPropose: false, willAccept: false, score: -100, summary: 'Savaş halindeyken geçiş izni alınamaz', factors: [] };
  }
  const rel = getRelation(state, proposerId, targetId);
  if ((rel.militaryAccessUntilTurn ?? 0) > state.turn || rel.allied) {
    return { canPropose: false, willAccept: false, score: 0, summary: 'Geçiş hakkın zaten var', factors: [] };
  }
  const factors: DiplomaticFactor[] = [{ label: 'Temel Temkin', delta: -12 }];
  if (rel.score !== 0) factors.push({ label: `İlişki (${rel.score >= 0 ? '+' : ''}${rel.score})`, delta: Math.round(rel.score * 0.6) });
  if (rel.nonAggressionUntilTurn > state.turn) factors.push({ label: 'Saldırmazlık Paktı', delta: 16 });
  if (target.personality === 'diplomat' || target.personality === 'mercantile') {
    factors.push({ label: 'Açık Diplomasi', delta: 10 });
  }
  if (proposer.aggressiveExpansion >= 35) {
    factors.push({ label: 'Yüksek Saldırgan Genişleme', delta: -Math.round(proposer.aggressiveExpansion * 0.35) });
  }
  const score = factors.reduce((s, f) => s + f.delta, 0);
  const willAccept = score >= 0;
  return {
    canPropose: true,
    willAccept,
    score,
    summary: willAccept ? `İzin Verir (+${score})` : `Reddeder (${score})`,
    factors,
  };
}

export function performDiplomacyAction(
  state: ImperiumGameState,
  actorId: string,
  targetId: string,
  action:
    | 'improve'
    | 'insult'
    | 'gift'
    | 'pact'
    | 'alliance'
    | 'ultimatum'
    | 'military_access'
    | 'fund_rebels'
    | 'annex_vassal',
): { ok: boolean; message: string } {
  const actor = state.nations[actorId];
  const target = state.nations[targetId];
  if (!actor || !target || target.eliminated) return { ok: false, message: 'Hedef devlet bulunamadı.' };
  const rel = getRelation(state, actorId, targetId);

  if (action === 'improve') {
    if (actor.diplomacyPoints < 1) return { ok: false, message: 'Yetersiz Diplomasi Puanı (1 gerekli).' };
    actor.diplomacyPoints -= 1;
    rel.score = clamp(rel.score + 18 + actor.advisors.diplomacy * 5, -100, 100);
    return { ok: true, message: `${target.name} ile ilişkiler geliştirildi (+${18 + actor.advisors.diplomacy * 5}).` };
  }

  if (action === 'insult') {
    if (actor.diplomacyPoints < 1) return { ok: false, message: 'Yetersiz Diplomasi Puanı.' };
    actor.diplomacyPoints -= 1;
    rel.score = clamp(rel.score - 35, -100, 100);
    return { ok: true, message: `${target.name} devletine diplomatik nota gönderildi.` };
  }

  if (action === 'gift') {
    const cost = Math.round(250 * getInflationMultiplier(actor));
    if (actor.treasury < cost) return { ok: false, message: `Hediye için ${cost} Altın gerekli.` };
    actor.treasury -= cost;
    target.treasury += 250;
    rel.score = clamp(rel.score + 28, -100, 100);
    return { ok: true, message: `${target.name} devletine hediye gönderildi (+28 İlişki).` };
  }

  if (action === 'pact') {
    if (actor.diplomacyPoints < 2) return { ok: false, message: '2 Diplomasi Puanı gerekli.' };
    if (areAtWar(state, actorId, targetId)) return { ok: false, message: 'Savaş halindeyken pakt imzalanamaz.' };
    if (rel.nonAggressionUntilTurn > state.turn) return { ok: false, message: 'Pakt zaten yürürlükte.' };

    // Human-to-Human Pact Offer!
    if (isHumanNation(state, targetId) && targetId !== actorId) {
      actor.diplomacyPoints -= 2;
      state.incomingOffers = state.incomingOffers.filter(
        (o) => !(o.kind === 'pact' && o.fromNationId === actorId && o.toNationId === targetId),
      );
      state.incomingOffers.push({
        id: `offer:pact:${actorId}:${targetId}:${state.turn}`,
        fromNationId: actorId,
        toNationId: targetId,
        kind: 'pact',
        createdTurn: state.turn,
        expiresTurn: state.turn + 5,
        summary: `${actor.name} (Oyuncu) seninle 20 turluk Saldırmazlık Paktı imzalamak istiyor.`,
      });
      return { ok: true, message: `${target.name} (Oyuncu) devletine Saldırmazlık Paktı teklifi gönderildi!` };
    }

    const ev = evaluatePactOffer(state, actorId, targetId);
    if (!ev.canPropose) return { ok: false, message: ev.summary };
    if (!ev.willAccept) {
      return {
        ok: false,
        message: `${target.name} Saldırmazlık Paktını reddetti! (AI Skoru: ${ev.score})`,
      };
    }
    actor.diplomacyPoints -= 2;
    rel.nonAggressionUntilTurn = state.turn + 20;
    rel.score = clamp(rel.score + 12, -100, 100);
    return { ok: true, message: `${target.name} ile 20 turluk Saldırmazlık Paktı imzalandı!` };
  }

  if (action === 'alliance') {
    if (actor.diplomacyPoints < 3) return { ok: false, message: '3 Diplomasi Puanı gerekli.' };
    if (areAtWar(state, actorId, targetId)) return { ok: false, message: 'Savaş halindeyken ittifak kurulamaz.' };
    if (rel.allied) return { ok: false, message: 'Zaten müttefiksiniz.' };

    // Human-to-Human Alliance Offer!
    if (isHumanNation(state, targetId) && targetId !== actorId) {
      actor.diplomacyPoints -= 3;
      state.incomingOffers = state.incomingOffers.filter(
        (o) => !(o.kind === 'alliance' && o.fromNationId === actorId && o.toNationId === targetId),
      );
      state.incomingOffers.push({
        id: `offer:ally:${actorId}:${targetId}:${state.turn}`,
        fromNationId: actorId,
        toNationId: targetId,
        kind: 'alliance',
        createdTurn: state.turn,
        expiresTurn: state.turn + 5,
        summary: `${actor.name} (Oyuncu) seninle İTTİFAK kurmak istiyor!`,
      });
      return { ok: true, message: `${target.name} (Oyuncu) devletine İttifak teklifi gönderildi!` };
    }

    const ev = evaluateAllianceOffer(state, actorId, targetId);
    if (!ev.canPropose) return { ok: false, message: ev.summary };
    if (!ev.willAccept) {
      return {
        ok: false,
        message: `${target.name} İttifak teklifini stratejik bulmayıp reddetti! (AI Skoru: ${ev.score})`,
      };
    }
    actor.diplomacyPoints -= 3;
    rel.allied = true;
    rel.score = clamp(rel.score + 20, -100, 100);
    state.newsFeed.unshift({
      turn: state.turn,
      text: `${actor.name} ve ${target.name} İTTİFAK kurdu!`,
      tone: 'peace',
    });
    return { ok: true, message: `${target.name} stratejik çıkarları gereği İttifakı kabul etti!` };
  }

  if (action === 'military_access') {
    if (actor.diplomacyPoints < 1) return { ok: false, message: 'Askeri Geçiş İzni için 1 Diplomasi Puanı gerekli.' };
    if (areAtWar(state, actorId, targetId)) return { ok: false, message: 'Savaş halindeyken geçiş izni istenemez.' };
    if ((rel.militaryAccessUntilTurn ?? 0) > state.turn || rel.allied) {
      return { ok: false, message: 'Bu devletin topraklarından geçiş hakkın zaten var.' };
    }
    if (isHumanNation(state, targetId) && targetId !== actorId) {
      actor.diplomacyPoints -= 1;
      state.incomingOffers = state.incomingOffers.filter(
        (o) => !(o.kind === 'access' && o.fromNationId === actorId && o.toNationId === targetId),
      );
      state.incomingOffers.push({
        id: `offer:access:${actorId}:${targetId}:${state.turn}`,
        fromNationId: actorId,
        toNationId: targetId,
        kind: 'access',
        createdTurn: state.turn,
        expiresTurn: state.turn + 5,
        summary: `${actor.name} (Oyuncu) 20 turluk Askeri Geçiş İzni talep ediyor.`,
      });
      return { ok: true, message: `${target.name} (Oyuncu) devletine Askeri Geçiş İzni teklifi gönderildi!` };
    }
    const ev = evaluateAccessOffer(state, actorId, targetId);
    if (!ev.canPropose) return { ok: false, message: ev.summary };
    if (!ev.willAccept) {
      return { ok: false, message: `${target.name} Askeri Geçiş İznini reddetti! (Skor: ${ev.score})` };
    }
    actor.diplomacyPoints -= 1;
    rel.militaryAccessUntilTurn = state.turn + 20;
    rel.score = clamp(rel.score + 6, -100, 100);
    return { ok: true, message: `${target.name} ile 20 turluk Askeri Geçiş İzni imzalandı!` };
  }

  if (action === 'fund_rebels') {
    if (actor.diplomacyPoints < 2) return { ok: false, message: 'Casusluk / İsyan Desteği için 2 Diplomasi Puanı gerekli.' };
    const cost = Math.round(280 * getInflationMultiplier(actor));
    if (actor.treasury < cost) return { ok: false, message: `İsyan desteği için ${cost} Altın gerekli.` };
    const targetCities = getNationProvinces(state, targetId).filter((p) => p.controllerId === targetId);
    if (targetCities.length === 0) return { ok: false, message: 'Hedefin kontrol ettiği şehir yok.' };

    actor.diplomacyPoints -= 2;
    actor.treasury -= cost;
    // Pick up to 3 cities with highest unrest / lowest assimilation
    const picked = [...targetCities]
      .sort((a, b) => (b.unrest - b.assimilation) - (a.unrest - a.assimilation))
      .slice(0, 3);
    for (const c of picked) {
      c.unrest = clamp(c.unrest + 34, 0, 100);
      c.assimilation = Math.max(10, c.assimilation - 14);
    }
    target.stability = clamp(target.stability - 6, 10, 100);
    const caught = Math.random() < 0.35;
    if (caught) {
      rel.score = clamp(rel.score - 28, -100, 100);
      state.newsFeed.unshift({
        turn: state.turn,
        text: `CASUSLUK SKANDALI: ${actor.name} ajanları ${target.name} içinde isyan körüklerken yakalandı!`,
        tone: 'event',
      });
    }
    return {
      ok: true,
      message: caught
        ? `${target.name} şehirlerinde isyan körüklendi (+34 İsyan), ancak ajanlarımız fark edildi (-28 İlişki)!`
        : `Gizli ajanlar ${target.name}’nin ${picked.length} şehrinde isyan fitilini ateşledi (+34 İsyan, -6 İstikrar)!`,
    };
  }

  if (action === 'annex_vassal') {
    if (target.vassalOf !== actorId) return { ok: false, message: 'Bu devlet senin vasalın değil.' };
    if (actor.diplomacyPoints < 4) return { ok: false, message: 'Vasal İlhakı için 4 Diplomasi Puanı gerekli.' };
    if (rel.score < 45) return { ok: false, message: `Vasalını ilhak etmek için ilişkin en az +45 olmalı (Şu an: ${rel.score}).` };
    if (areAtWar(state, actorId, targetId)) return { ok: false, message: 'Savaş halindeyken ilhak edilemez.' };

    actor.diplomacyPoints -= 4;
    const vProvs = getNationProvinces(state, targetId);
    for (const vp of vProvs) {
      vp.ownerId = actorId;
      vp.controllerId = actorId;
      vp.isCapital = false;
      vp.assimilation = Math.max(vp.assimilation, 75);
    }
    target.eliminated = true;
    target.vassalOf = null;
    state.wars = state.wars.filter((w) => w.attackerId !== targetId && w.defenderId !== targetId);
    cleanupInvalidOccupations(state);
    state.newsFeed.unshift({
      turn: state.turn,
      text: `DİPLOMATİK BİRLEŞME: ${target.name} barışçıl yolla ${actor.name} imparatorluğuna katıldı (${vProvs.length} şehir)!`,
      tone: 'peace',
    });
    return { ok: true, message: `${target.name} barışçıl olarak ilhak edildi (+${vProvs.length} şehir & garnizonları)!` };
  }

  if (action === 'ultimatum') {
    if (actor.diplomacyPoints < 4) return { ok: false, message: 'Ültimatom için 4 Diplomasi Puanı gerekli.' };
    if (areAtWar(state, actorId, targetId)) return { ok: false, message: 'Zaten savaştasınız.' };
    if (rel.allied) return { ok: false, message: 'Müttefikine ültimatom gönderemezsin.' };
    if (target.vassalOf === actorId) return { ok: false, message: 'Zaten senin vasalın.' };
    if (isHumanNation(state, targetId)) {
      return { ok: false, message: 'İnsan oyunculara doğrudan ültimatom yerine savaş veya diplomasi teklifi gönder!' };
    }
    actor.diplomacyPoints -= 4;
    const myArmy = getNationTotalArmy(state, actorId);
    const theirArmy = Math.max(1, getNationTotalArmy(state, targetId));
    if (myArmy >= theirArmy * 2.6 && getNationProvinces(state, targetId).length <= 4) {
      target.vassalOf = actorId;
      rel.score = clamp(rel.score - 20, -100, 100);
      state.newsFeed.unshift({
        turn: state.turn,
        text: `${target.name}, ${actor.name} ültimatomuna boyun eğip VASAL oldu!`,
        tone: 'event',
      });
      return { ok: true, message: `${target.name} ordunun gücünden çekinip Vasalın olmayı kabul etti!` };
    }
    declareWar(state, actorId, targetId);
    return { ok: true, message: `${target.name} ültimatomu reddetti — SAVAŞ BAŞLADI!` };
  }

  return { ok: false, message: 'Bilinmeyen eylem.' };
}

export function respondToIncomingOffer(
  state: ImperiumGameState,
  offerId: string,
  accept: boolean,
  responderNationId?: string,
): { ok: boolean; message: string; provincesAnnexed: number } {
  const idx = state.incomingOffers.findIndex((o) => o.id === offerId);
  if (idx === -1) return { ok: false, message: 'Teklif süresi dolmuş.', provincesAnnexed: 0 };
  const offer = state.incomingOffers[idx];
  const me = responderNationId ?? offer.toNationId ?? state.playerNationId;
  if (offer.toNationId && offer.toNationId !== me) {
    return { ok: false, message: 'Bu teklif başka bir devlete ait.', provincesAnnexed: 0 };
  }
  state.incomingOffers.splice(idx, 1);

  const sender = state.nations[offer.fromNationId];
  const meNation = state.nations[me];
  if (!sender || sender.eliminated || !meNation) {
    return { ok: false, message: 'Teklifi gönderen devlet artık aktif değil.', provincesAnnexed: 0 };
  }

  if (!accept) {
    const rel = getRelation(state, me, offer.fromNationId);
    if (offer.kind === 'call_ally') {
      rel.allied = false;
      rel.score = clamp(rel.score - 35, -100, 100);
      state.newsFeed.unshift({
        turn: state.turn,
        text: `${meNation.name}, ${sender.name} savaş çağrısını reddetti — İTTİFAK BOZULDU!`,
        tone: 'event',
      });
      return { ok: true, message: `Savaş çağrısı reddedildi, ${sender.name} ile ittifak bozuldu.`, provincesAnnexed: 0 };
    }
    if (offer.kind === 'peace' && offer.isDemand) {
      meNation.stability = clamp(meNation.stability - 12, 10, 100);
      meNation.warExhaustion = clamp(Number((meNation.warExhaustion + 10).toFixed(1)), 0, 100);
      state.newsFeed.unshift({
        turn: state.turn,
        text: `${meNation.name}, ${sender.name} barış talebini reddetti! Halk tepkili (-12 İstikrar, +10 Savaş Yorgunluğu).`,
        tone: 'war',
      });
      return {
        ok: true,
        message: `${sender.name} toprak talebini reddettin (-12 İstikrar, +10 Savaş Yorgunluğu)!`,
        provincesAnnexed: 0,
      };
    }
    rel.score = clamp(rel.score - 8, -100, 100);
    return { ok: true, message: `${sender.name} teklifi reddedildi.`, provincesAnnexed: 0 };
  }

  if (offer.kind === 'call_ally' && offer.callAllyEnemyId) {
    const enemy = state.nations[offer.callAllyEnemyId];
    if (!enemy || enemy.eliminated) {
      return { ok: false, message: 'Hedef düşman artık aktif değil.', provincesAnnexed: 0 };
    }
    declareWar(state, me, offer.callAllyEnemyId, { skipAllies: true, isCoalition: true });
    state.newsFeed.unshift({
      turn: state.turn,
      text: `MÜTTEFİK ÇAĞRISI: ${meNation.name}, ${sender.name} yanında ${enemy.name}’ye savaş açtı!`,
      tone: 'war',
    });
    return { ok: true, message: `${sender.name} yanında ${enemy.name}’ye savaş açtın!`, provincesAnnexed: 0 };
  }

  if (offer.kind === 'alliance') {
    if (areAtWar(state, me, offer.fromNationId)) {
      return { ok: false, message: 'Savaş halindeyken ittifak kurulamaz.', provincesAnnexed: 0 };
    }
    const rel = getRelation(state, me, offer.fromNationId);
    rel.allied = true;
    rel.score = clamp(rel.score + 20, -100, 100);
    state.newsFeed.unshift({
      turn: state.turn,
      text: `${meNation.name} ve ${sender.name} İTTİFAK imzaladı!`,
      tone: 'peace',
    });
    return { ok: true, message: `${sender.name} ile İttifak kuruldu!`, provincesAnnexed: 0 };
  }

  if (offer.kind === 'pact') {
    const rel = getRelation(state, me, offer.fromNationId);
    rel.nonAggressionUntilTurn = state.turn + 20;
    rel.score = clamp(rel.score + 12, -100, 100);
    return { ok: true, message: `${sender.name} ile Saldırmazlık Paktı imzalandı!`, provincesAnnexed: 0 };
  }

  if (offer.kind === 'access') {
    const rel = getRelation(state, me, offer.fromNationId);
    rel.militaryAccessUntilTurn = state.turn + 20;
    rel.score = clamp(rel.score + 6, -100, 100);
    return { ok: true, message: `${sender.name} ile 20 turluk Askeri Geçiş İzni imzalandı!`, provincesAnnexed: 0 };
  }

  if (offer.kind === 'trade_pact') {
    if (areAtWar(state, me, offer.fromNationId)) {
      return { ok: false, message: 'Savaş halindeyken ticaret anlaşması imzalanamaz.', provincesAnnexed: 0 };
    }
    const rel = getRelation(state, me, offer.fromNationId);
    rel.tradePactUntilTurn = state.turn + 18;
    rel.score = clamp(rel.score + 12, -100, 100);
    if (rel.embargoBy) rel.embargoBy = rel.embargoBy.filter((x) => x !== me && x !== offer.fromNationId);
    state.newsFeed.unshift({
      turn: state.turn,
      text: `${meNation.name} ve ${sender.name} 18 turluk Ticaret Anlaşması imzaladı!`,
      tone: 'peace',
    });
    return { ok: true, message: `${sender.name} ile Ticaret Anlaşması imzalandı!`, provincesAnnexed: 0 };
  }

  if (offer.kind === 'resource_trade' && offer.resourceTrade) {
    if (areAtWar(state, me, offer.fromNationId)) {
      return { ok: false, message: 'Savaş halindeyken kaynak ticareti yapılamaz.', provincesAnnexed: 0 };
    }
    const { resource, goldPerTurn } = offer.resourceTrade;
    if (sender.treasury < goldPerTurn) {
      return { ok: false, message: `${sender.name} peşinatı ödeyecek altına sahip değil.`, provincesAnnexed: 0 };
    }
    sender.treasury -= goldPerTurn;
    meNation.treasury += goldPerTurn;
    state.resourceTrades = state.resourceTrades ?? [];
    state.resourceTrades.push({
      id: `rtrade:${me}:${offer.fromNationId}:${resource}:${state.turn}`,
      sellerId: me,
      buyerId: offer.fromNationId,
      resource,
      goldPerTurn,
      untilTurn: state.turn + 20,
    });
    const rel = getRelation(state, me, offer.fromNationId);
    rel.score = clamp(rel.score + 8, -100, 100);
    state.newsFeed.unshift({
      turn: state.turn,
      text: `📦 KAYNAK TİCARETİ: ${sender.name}, ${meNation.name}’den 20 turluk ${RESOURCE_META[resource].name} ithalatına başladı (${goldPerTurn}g/tur).`,
      tone: 'peace',
    });
    return {
      ok: true,
      message: `${sender.name} ile 20 turluk ${RESOURCE_META[resource].name} satış anlaşması imzalandı!`,
      provincesAnnexed: 0,
    };
  }

  if (offer.kind === 'purchase_province' && offer.purchaseProvince) {
    const { byId } = getWorldMap();
    const { provId, price } = offer.purchaseProvince;
    const prov = state.provinces[provId];
    if (!prov || prov.ownerId !== me || prov.controllerId !== me || prov.isCapital) {
      return { ok: false, message: 'Şehir artık satılabilir durumda değil.', provincesAnnexed: 0 };
    }
    if (sender.treasury < price) {
      return { ok: false, message: `${sender.name} teklif ettiği altını artık karşılayamıyor.`, provincesAnnexed: 0 };
    }
    sender.treasury -= price;
    meNation.treasury += price;
    if (prov.armies > 0) {
      repatriateTroopsToHome(state, me, prov.armies);
      prov.armies = 0;
    }
    prov.ownerId = offer.fromNationId;
    prov.controllerId = offer.fromNationId;
    prov.assimilation = Math.max(55, prov.assimilation);
    prov.unrest = Math.max(0, prov.unrest - 15);
    const cityName = byId[provId]?.nameTr ?? provId;
    state.newsFeed.unshift({
      turn: state.turn,
      text: `🤝 TOPRAK SATIŞI: ${meNation.name}, ${cityName} şehrini ${sender.name} devletine ${price.toLocaleString('tr-TR')} Altına sattı!`,
      tone: 'peace',
    });
    return {
      ok: true,
      message: `${cityName} satıldı (+${price.toLocaleString('tr-TR')} Altın)!`,
      provincesAnnexed: 0,
    };
  }

  if (offer.kind === 'peace' && offer.peaceDeal) {
    // If another human player sent us a peace deal (where deal.targetNationId === me), execute with proposer = offer.fromNationId!
    const proposer = offer.peaceDeal.targetNationId === me ? offer.fromNationId : me;
    const res = executePeaceTreaty(state, proposer, offer.peaceDeal, true);
    return res;
  }

  return { ok: false, message: 'Geçersiz teklif.', provincesAnnexed: 0 };
}

export function getCityWarScoreCost(state: ImperiumGameState, targetId: string, provId: string): number {
  const totalTargetCities = Math.max(1, getNationProvinces(state, targetId).length);
  const base = clamp(Math.round(90 / totalTargetCities), 2, 24);
  const p = state.provinces[provId];
  return p?.isCapital ? base + 5 : base;
}

export function getPeaceDealScoreCost(state: ImperiumGameState, deal: PeaceDealProposal): number {
  let cost = 0;
  const seen = new Set<string>();
  for (const pid of deal.annexProvinceIds) {
    if (!state.provinces[pid] || seen.has(pid)) continue;
    seen.add(pid);
    cost += getCityWarScoreCost(state, deal.targetNationId, pid);
  }
  for (const pid of Object.keys(deal.allyTransfers ?? {})) {
    if (!state.provinces[pid] || seen.has(pid)) continue;
    seen.add(pid);
    cost += getCityWarScoreCost(state, deal.targetNationId, pid);
  }
  if (deal.demandVassal) cost += 35;
  if (deal.demandReparations) cost += 12;
  return cost;
}

export function getWarScoreFor(war: WarState, nationId: string): number {
  return war.attackerId === nationId ? war.attackerScore : -war.attackerScore;
}

/** Returns all allied nations currently fighting the same enemy alongside proposerId */
export function getCoalitionAlliesAgainst(
  state: ImperiumGameState,
  proposerId: string,
  enemyId: string,
): string[] {
  const allies: string[] = [];
  for (const w of state.wars) {
    if (w.attackerId !== enemyId && w.defenderId !== enemyId) continue;
    const otherId = w.attackerId === enemyId ? w.defenderId : w.attackerId;
    if (otherId === proposerId || otherId === enemyId) continue;
    const nat = state.nations[otherId];
    if (!nat || nat.eliminated) continue;
    const rel = getRelation(state, proposerId, otherId);
    if (w.lockedToLeaderId === proposerId || rel.allied || nat.vassalOf === proposerId) {
      if (!allies.includes(otherId)) allies.push(otherId);
    }
  }
  return allies;
}

/** Combined Coalition War Stars (player + all allies fighting this enemy) */
export function getCoalitionWarScore(
  state: ImperiumGameState,
  warId: string,
  proposerId: string,
): number {
  const war = state.wars.find((w) => w.id === warId);
  if (!war) return 0;
  const enemyId = war.attackerId === proposerId ? war.defenderId : war.attackerId;
  let total = getWarScoreFor(war, proposerId);
  const allies = getCoalitionAlliesAgainst(state, proposerId, enemyId);
  for (const aid of allies) {
    const aw = findWarBetween(state, aid, enemyId);
    if (aw) total += Math.max(0, getWarScoreFor(aw, aid));
  }
  return clamp(total, -100, 100);
}

export function executePeaceTreaty(
  state: ImperiumGameState,
  proposerId: string,
  deal: PeaceDealProposal,
  forceAccept = false,
): { ok: boolean; message: string; provincesAnnexed: number } {
  const warIdx = state.wars.findIndex((w) => w.id === deal.warId);
  if (warIdx === -1) return { ok: false, message: 'Aktif savaş bulunamadı.', provincesAnnexed: 0 };
  const war = state.wars[warIdx];
  const targetId = deal.targetNationId;
  const proposer = state.nations[proposerId];
  const target = state.nations[targetId];
  if (!proposer || !target) return { ok: false, message: 'Devlet bulunamadı.', provincesAnnexed: 0 };

  const targetProvs = getNationProvinces(state, targetId);
  // If proposing peace to ANOTHER HUMAN player (not forced via offer acceptance), send it as a live Peace Offer!
  if (!forceAccept && isHumanNation(state, targetId) && targetId !== proposerId) {
    state.incomingOffers = state.incomingOffers.filter(
      (o) => !(o.kind === 'peace' && o.fromNationId === proposerId && o.toNationId === targetId),
    );
    const summaryParts: string[] = [];
    if (deal.annexProvinceIds.length > 0) summaryParts.push(`${deal.annexProvinceIds.length} şehir ilhak`);
    if (deal.demandVassal) summaryParts.push('Vasallaştırma');
    if (deal.demandReparations) summaryParts.push('Savaş Tazminatı');
    const terms = summaryParts.length > 0 ? summaryParts.join(', ') : 'Beyaz Barış';
    state.incomingOffers.push({
      id: `offer:peace:${proposerId}:${targetId}:${state.turn}`,
      fromNationId: proposerId,
      toNationId: targetId,
      kind: 'peace',
      createdTurn: state.turn,
      expiresTurn: state.turn + 4,
      summary: `${proposer.name} (Oyuncu) Barış Antlaşması öneriyor: ${terms}.`,
      peaceDeal: deal,
    });
    return {
      ok: true,
      message: `${target.name} (Oyuncu) için Barış Antlaşması teklifi gönderildi!`,
      provincesAnnexed: 0,
    };
  }

  if (!forceAccept) {
    const ev = evaluatePeaceTreaty(state, proposerId, deal);
    if (!ev.willAccept) {
      return {
        ok: false,
        message: `${target.name} bu barış şartlarını reddetti! (AI Kabul Skoru: ${ev.score})`,
        provincesAnnexed: 0,
      };
    }
  }

  let annexed = 0;
  // Transfer player-chosen provinces (star-based: ANY enemy province paid with war stars!)
  for (const pid of deal.annexProvinceIds) {
    const p = state.provinces[pid];
    if (p && p.ownerId === targetId && !p.isSea) {
      p.ownerId = proposerId;
      p.controllerId = proposerId;
      p.isCapital = false;
      p.assimilation = Math.min(p.assimilation, 30);
      p.unrest = Math.min(65, p.unrest + 24);
      annexed++;
    }
  }
  // Transfer player-allocated provinces to allied war partners (e.g., giving Eastern Russia to China!)
  const explicitAllyProvs = new Set<string>();
  for (const [pid, recipientId] of Object.entries(deal.allyTransfers ?? {})) {
    const p = state.provinces[pid];
    const rec = state.nations[recipientId];
    if (p && rec && !rec.eliminated && p.ownerId === targetId && !p.isSea) {
      p.ownerId = recipientId;
      p.controllerId = recipientId;
      p.isCapital = false;
      p.assimilation = Math.min(p.assimilation, 40);
      p.unrest = Math.min(55, p.unrest + 18);
      explicitAllyProvs.add(pid);
    }
  }

  // Aggressive Expansion scales proportionally to target size so large 50-city countries don't explode AE
  if (annexed > 0) {
    const aePerCity = clamp(24 / Math.max(1, targetProvs.length), 1.5, 6);
    proposer.aggressiveExpansion = clamp(
      Number((proposer.aggressiveExpansion + annexed * aePerCity).toFixed(1)),
      0,
      100,
    );
  }

  // Record peace breathing window for both participants
  proposer.lastPeaceTurn = state.turn;
  target.lastPeaceTurn = state.turn;

  // Close all allied/locked wars against this same enemy cleanly
  const alliedPartners = getCoalitionAlliesAgainst(state, proposerId, targetId);
  const closedAllyWarIds = new Set<string>();
  for (const allyId of alliedPartners) {
    const aw = findWarBetween(state, allyId, targetId);
    if (!aw) continue;
    closedAllyWarIds.add(aw.id);
    // Only auto-award occupied cities to ally if the player didn't explicitly allocate allyTransfers
    if (explicitAllyProvs.size === 0) {
      let allyStarBudget = Math.max(0, Math.round(getWarScoreFor(aw, allyId))) + 15;
      for (const p of Object.values(state.provinces)) {
        if (p.ownerId === targetId && p.controllerId === allyId) {
          const c = getCityWarScoreCost(state, targetId, p.id);
          if (c <= allyStarBudget) {
            p.ownerId = allyId;
            p.controllerId = allyId;
            p.isCapital = false;
            p.assimilation = Math.min(p.assimilation, 40);
            allyStarBudget -= c;
          }
        }
      }
    }
    const allyRel = getRelation(state, allyId, targetId);
    allyRel.truceUntilTurn = state.turn + 12;
    cancelOrdersBetween(state, allyId, targetId);
  }
  if (closedAllyWarIds.size > 0) {
    state.wars = state.wars.filter((w) => !closedAllyWarIds.has(w.id));
  }

  // Two-phase safe repatriation: collect evacuating armies -> restore all controllers & capitals -> deposit armies!
  // Guarantees ZERO soldiers EVER vanish even when an entire country was 100% occupied!
  cancelOrdersBetween(state, proposerId, targetId);
  const evacuees: { nationId: string; troops: number }[] = [];
  for (const p of Object.values(state.provinces)) {
    if (p.ownerId === targetId && p.controllerId === proposerId) {
      if (p.armies > 0) evacuees.push({ nationId: proposerId, troops: p.armies });
      p.armies = 0;
      p.controllerId = p.ownerId;
    } else if (p.ownerId === proposerId && p.controllerId === targetId) {
      if (p.armies > 0) evacuees.push({ nationId: targetId, troops: p.armies });
      p.armies = 0;
      p.controllerId = p.ownerId;
    }
  }

  const remainingTargetProvs = getNationProvinces(state, targetId);
  if (remainingTargetProvs.length === 0) {
    target.eliminated = true;
    state.wars = state.wars.filter(
      (w) => w.id !== war.id && w.attackerId !== targetId && w.defenderId !== targetId,
    );
    cleanupInvalidOccupations(state);
    for (const ev of evacuees) repatriateTroopsToHome(state, ev.nationId, ev.troops);
    state.newsFeed.unshift({
      turn: state.turn,
      text: `${target.name} tamamen fethedildi — tüm şehirleri ${proposer.name} topraklarına katıldı!`,
      tone: 'peace',
    });
  } else {
    if (!remainingTargetProvs.some((p) => p.isCapital)) {
      remainingTargetProvs[0].isCapital = true;
      target.capitalId = remainingTargetProvs[0].id;
    }
    if (deal.demandVassal) {
      target.vassalOf = proposerId;
    }
    const rel = getRelation(state, proposerId, targetId);
    rel.truceUntilTurn = state.turn + 12;
    if (deal.demandReparations) {
      rel.reparationsFrom = targetId;
      rel.reparationsUntilTurn = state.turn + 15;
    }
    state.newsFeed.unshift({
      turn: state.turn,
      text: `${proposer.name} ve ${target.name} Barış Antlaşması imzaladı (${annexed} şehir ilhak).`,
      tone: 'peace',
    });
    state.wars.splice(warIdx, 1);
    cleanupInvalidOccupations(state);
    for (const ev of evacuees) repatriateTroopsToHome(state, ev.nationId, ev.troops);
  }

  return {
    ok: true,
    message:
      remainingTargetProvs.length === 0
        ? `${target.name} tamamen fethedildi! (${annexed} şehir imparatorluğuna katıldı)`
        : `Barış Antlaşması imzalandı! ${annexed} şehir imparatorluğuna katıldı.`,
    provincesAnnexed: annexed,
  };
}

export function allocateTechPoint(
  state: ImperiumGameState,
  nationId: string,
  branch: keyof TechAllocation,
  amount = 1,
): boolean {
  const n = state.nations[nationId];
  if (!n || n.techPoints <= 0) return false;
  const spend = Math.min(n.techPoints, Math.max(1, Math.floor(amount)));
  n.techPoints -= spend;
  n.tech[branch] += spend;
  return true;
}

export function enactLaw(
  state: ImperiumGameState,
  nationId: string,
  lawId: LawId,
): { ok: boolean; error?: string } {
  const n = state.nations[nationId];
  const law = LAWS[lawId];
  if (!n || !law) return { ok: false, error: 'Geçersiz yasa.' };
  if (n.activeLaws[law.group] === lawId) return { ok: false, error: 'Bu yasa zaten yürürlükte.' };
  const cost = Math.round(law.cost * getInflationMultiplier(n));
  if (n.treasury < cost) return { ok: false, error: `${cost} Altın gerekli.` };
  n.treasury -= cost;
  n.activeLaws[law.group] = lawId;
  return { ok: true };
}

export function upgradeAdvisor(
  state: ImperiumGameState,
  nationId: string,
  role: AdvisorRole,
): { ok: boolean; error?: string } {
  const n = state.nations[nationId];
  if (!n) return { ok: false, error: 'Devlet yok.' };
  const cur = n.advisors[role];
  if (cur >= 3) return { ok: false, error: 'Danışman maksimum seviyede.' };
  const cost = Math.round(260 * (cur + 1) * getInflationMultiplier(n));
  if (n.treasury < cost) return { ok: false, error: `${cost} Altın gerekli.` };
  n.treasury -= cost;
  n.advisors[role] = cur + 1;
  return { ok: true };
}

export function promoteGeneral(state: ImperiumGameState, nationId: string): { ok: boolean; error?: string } {
  const n = state.nations[nationId];
  if (!n) return { ok: false, error: 'Devlet yok.' };
  if (n.generalRank >= 5) return { ok: false, error: 'Komutan maksimum rütbede.' };
  const cost = Math.round(280 * (n.generalRank + 1) * getInflationMultiplier(n));
  if (n.treasury < cost) return { ok: false, error: `${cost} Altın gerekli.` };
  n.treasury -= cost;
  n.generalRank++;
  return { ok: true };
}

export function ownsRequiredCountry(state: ImperiumGameState, nationId: string, countryId: string): boolean {
  const { citiesByCountry } = getWorldMap();
  const cids = citiesByCountry[countryId] ?? [];
  if (cids.length === 0) return false;
  return cids.every((cid) => state.provinces[cid]?.ownerId === nationId);
}

export function formNation(
  state: ImperiumGameState,
  nationId: string,
  formableId: string,
): { ok: boolean; message: string } {
  const n = state.nations[nationId];
  const def = FORMABLE_NATIONS.find((f) => f.id === formableId);
  if (!n || !def) return { ok: false, message: 'Geçersiz devlet.' };
  if (state.formedNations.includes(formableId)) return { ok: false, message: 'Bu devlet zaten kuruldu.' };
  const ownsAll = def.requiredProvinces.every((countryId) =>
    ownsRequiredCountry(state, nationId, countryId),
  );
  if (!ownsAll) return { ok: false, message: 'Gerekli ülkelerin tüm şehirlerine sahip değilsin.' };

  n.name = def.name;
  n.color = def.color;
  n.treasury += def.bonusTreasury;
  n.techPoints += def.bonusTechPoints;
  n.stability = 100;
  n.inflation = Math.max(0, Number((n.inflation - 4).toFixed(1)));
  state.formedNations.push(formableId);
  state.newsFeed.unshift({
    turn: state.turn,
    text: `TARİHİ İLAN: ${def.name} resmen kuruldu!`,
    tone: 'event',
  });
  return {
    ok: true,
    message: `${def.name} kuruldu! (+${def.bonusTreasury} Altın, +${def.bonusTechPoints} Teknoloji Puanı)`,
  };
}

export function resolveHistoricalEvent(
  state: ImperiumGameState,
  choice: HistoricalEventChoice,
): void {
  const n = state.nations[state.playerNationId];
  if (n) {
    if (choice.treasuryDelta) n.treasury = Math.max(0, n.treasury + choice.treasuryDelta);
    if (choice.stabilityDelta) n.stability = clamp(n.stability + choice.stabilityDelta, 0, 100);
    if (choice.techProgressDelta) n.techProgress += choice.techProgressDelta;
    if (choice.diplomacyDelta) n.diplomacyPoints = Math.min(20, n.diplomacyPoints + choice.diplomacyDelta);
    if (choice.inflationDelta) n.inflation = clamp(Number((n.inflation + choice.inflationDelta).toFixed(1)), 0, 50);
    if (choice.manpowerDelta) n.manpower = Math.min(n.maxManpower, n.manpower + choice.manpowerDelta);
    if (choice.legacyDelta) n.legacyPoints = Math.min(999, (n.legacyPoints ?? 0) + choice.legacyDelta);
    if (choice.ideologyShift) changeNationIdeology(state, n.id, choice.ideologyShift, true);
    if (choice.nextEventId) {
      state.pendingChainEvent = { eventId: choice.nextEventId, triggerTurn: state.turn + 4 };
    }
    if (choice.armyInCapital) {
      const cap = state.provinces[n.capitalId];
      if (cap && cap.controllerId === n.id) cap.armies += choice.armyInCapital;
    }
  }
  state.activeEvent = null;
}

/**
 * GRAND STRATEGY AI v4.0
 * - Full Statecraft: Tech, Laws, Advisors, Generals, Doctrines, Assimilation, Forts, Ports, Sliders
 * - Unlimited-Range Full-Empire Mobilization (zero 6-tile freeze!)
 * - Multi-City Wartime Recruitment
 * - Ally-Aware War Evaluation, Size-Based Personalities & Real Multi-Nation Coalitions
 */
function runAiDecisions(
  state: ImperiumGameState,
  index: NationProvinceIndex,
  provincesByOwnerArg?: Map<string, ProvinceState[]>,
  allResourceSummariesArg?: Map<string, NationResourceSummary>,
): void {
  const { byId } = getWorldMap();
  const provincesByOwner = provincesByOwnerArg ?? buildProvincesByOwner(state);
  const allResourceSummaries = allResourceSummariesArg ?? buildAllNationResourceSummaries(state);
  const activeNations = Object.values(state.nations).filter(
    (n) => !n.eliminated && !isHumanNation(state, n.id),
  );

  for (let i = activeNations.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [activeNations[i], activeNations[j]] = [activeNations[j], activeNations[i]];
  }

  // Precompute active alliance graph ONCE per turn (O(N) lookup for ally-aware war & calls!)
  const alliesMap: Record<string, string[]> = {};
  for (const [rk, rel] of Object.entries(state.relations)) {
    if (!rel.allied) continue;
    const [aId, bId] = rk.split('|');
    if (state.nations[aId]?.eliminated || state.nations[bId]?.eliminated) continue;
    (alliesMap[aId] ??= []).push(bId);
    (alliesMap[bId] ??= []).push(aId);
  }
  const getBlocArmy = (nid: string, allyWeight: number): number => {
    let sum = index.armies[nid] ?? 0;
    const allies = alliesMap[nid];
    if (allies) {
      for (let i = 0; i < allies.length; i++) {
        sum += (index.armies[allies[i]] ?? 0) * allyWeight;
      }
    }
    return sum;
  };

  // Realistic Global War Pacing:
  // - Opening 8 turns of peace & economic development on Normal (7 on High, 3 on Chaos)
  // - Strict global active-war cap & per-turn declaration cap so the entire world never explodes at once!
  // Lively world: Normal has active AI-vs-AI wars; High/Chaos scale AI-vs-AI wars without singling out the player!
  const minWarTurn = state.aiAggression === 'chaos' ? 2 : state.aiAggression === 'high' ? 4 : 6;
  const maxWorldWars =
    state.aiAggression === 'chaos' ? 28 : state.aiAggression === 'high' ? 20 : 12;
  const baseWarChance =
    state.aiAggression === 'chaos' ? 0.085 : state.aiAggression === 'high' ? 0.048 : 0.026;
  const maxNewWarsThisTurn =
    state.aiAggression === 'chaos' ? 5 : state.aiAggression === 'high' ? 3 : 2;
  let newWarsThisTurn = 0;

  for (const ai of activeNations) {
    const owned = index.owned[ai.id] ?? [];
    if (owned.length === 0) {
      ai.eliminated = true;
      continue;
    }

    const controlled = index.controlled[ai.id] ?? [];
    const myWars = state.wars.filter((w) => w.attackerId === ai.id || w.defenderId === ai.id);
    const enemyIds = new Set(
      myWars.map((w) => (w.attackerId === ai.id ? w.defenderId : w.attackerId)),
    );
    const isGreatPower = owned.length >= 15;
    const isSmallState = owned.length <= 4;

    // 1. FULL STATECRAFT: Spend ALL tech points smartly!
    while (ai.techPoints > 0) {
      let branch: keyof TechAllocation = 'military';
      if (ai.inflation > 9 && ai.tech.administration < ai.tech.military) branch = 'administration';
      else if (ai.manpower < ai.maxManpower * 0.3 && ai.tech.population < ai.tech.military) branch = 'population';
      else if (ai.tech.military <= ai.tech.economy + 1) branch = 'military';
      else if (ai.tech.economy <= ai.tech.taxation) branch = 'economy';
      else branch = 'taxation';
      ai.tech[branch] += 1;
      ai.techPoints -= 1;
    }

    // 2. Dynamic Fiscal & Inflation Policy
    if (ai.loans > 0 && ai.treasury > 780) {
      repayLoan(state, ai.id);
    }
    if (ai.inflation > 11) {
      ai.antiInflationRate = 0.18;
      ai.taxRate = Math.min(ai.taxRate, 0.27);
    } else if (ai.inflation > 6) {
      ai.antiInflationRate = 0.11;
    } else if (ai.inflation < 2.5) {
      ai.antiInflationRate = 0.04;
    }
    if (ai.stability < 55) ai.taxRate = 0.2;
    else if (myWars.length > 0 && ai.treasury < 300) ai.taxRate = 0.29;
    else ai.taxRate = 0.24;

    // Emergency wartime loan if desperate (allows small/medium countries to mobilize defense!)
    if (myWars.length > 0 && ai.treasury < 280 && ai.loans < 3) {
      takeLoan(state, ai.id);
    }

    // 3. Laws, Advisors, General, Doctrine, Focus Tree, Mega Projects, Formables & MAD Nuclear Program (AI v5.0!)
    const aiFin = calculateNationFinances(state, ai.id, index);
    if (ai.treasury > 1100 && (state.turn + ai.id.charCodeAt(0)) % 3 === 0) {
      if (myWars.length > 0 && ai.activeLaws.military === 'mil_volunteer' && ai.treasury > 1200) {
        enactLaw(state, ai.id, ai.manpower < ai.maxManpower * 0.4 ? 'mil_conscription' : 'mil_professional');
      } else if (myWars.length === 0 && ai.activeLaws.economy === 'tax_balanced' && ai.treasury > 1200) {
        enactLaw(state, ai.id, 'tax_mercantile');
      }
      if (ai.generalRank < 4 && ai.treasury > 1500) {
        promoteGeneral(state, ai.id);
      } else if (ai.advisors.military < 3 && ai.treasury > 1800) {
        upgradeAdvisor(state, ai.id, myWars.length > 0 ? 'military' : 'economy');
      }
      if (isSmallState && ai.doctrine !== 'infantry' && ai.treasury > 900) {
        setArmyDoctrine(state, ai.id, 'infantry');
      } else if (isGreatPower && ai.personality === 'expansionist' && ai.doctrine === 'balanced' && ai.treasury > 1200) {
        setArmyDoctrine(state, ai.id, Math.random() < 0.5 ? 'artillery' : 'cavalry');
      }

      // Unlock National Focuses when affordable!
      const unlockedF = ai.unlockedFocuses ?? [];
      if (unlockedF.length < 12 && (ai.legacyPoints ?? 0) >= 10 && ai.treasury > 2200) {
        const nextFocus = NATIONAL_FOCUSES.find(
          (f) =>
            !unlockedF.includes(f.id) &&
            (!f.requires || unlockedF.includes(f.requires)) &&
            (ai.legacyPoints ?? 0) >= f.costLegacy &&
            ai.treasury >= f.costGold * 1.15,
        );
        if (nextFocus) unlockNationalFocus(state, ai.id, nextFocus.id);
      }

      // Golden Age, Counter-Intel, Army Modernization & Mega Projects!
      if ((ai.legacyPoints ?? 0) >= 40 && (ai.goldenAgeUntilTurn ?? 0) < state.turn) {
        startGoldenAge(state, ai.id);
      }
      if ((ai.counterIntelLevel ?? 0) < 2 && ai.treasury > 3600) {
        upgradeCounterIntel(state, ai.id);
      }
      if ((ai.armyModernization ?? 0) < 5 && ai.treasury > 5500) {
        upgradeArmyModernization(state, ai.id);
      }
      if (ai.treasury > 8000) {
        const nextMega = MEGA_PROJECTS.find(
          (mp) => !(ai.megaProjects ?? []).includes(mp.id) && ai.treasury >= mp.cost * 1.15,
        );
        if (nextMega) buildMegaProject(state, ai.id, nextMega.id);
      }

      // Formable Nations!
      for (const fm of FORMABLE_NATIONS) {
        if (!state.formedNations.includes(fm.id) && fm.requiredProvinces.every((cid) => ownsRequiredCountry(state, ai.id, cid))) {
          formNation(state, ai.id, fm.id);
          break;
        }
      }

      // AI Nuclear Program (Tech Lv.8+ Great Powers build Reactor + up to 3 Nukes for MAD deterrence!)
      if (ai.techLevel >= 8 && isGreatPower && ai.treasury > 5200) {
        const hasReactor = owned.some((p) => (p.buildings.reactor ?? 0) >= 1);
        const aiCapProv = state.provinces[ai.capitalId];
        if (!hasReactor && aiCapProv && aiCapProv.controllerId === ai.id) {
          buildStructure(state, ai.id, aiCapProv.id, 'reactor');
        } else if (hasReactor && (ai.nukes ?? 0) < 3 && ai.treasury > 6500) {
          buildNuclearBomb(state, ai.id);
        }
      }
    }

    // 4. AI v5.0 AoH2-Scaled Economy: Rebuild Devastation, Assimilate, Invest, Specialize & Avoid Cash-Hoarding Inflation!
    if (ai.treasury > 500) {
      const damaged = owned.some((p) => p.controllerId === ai.id && (p.devastation ?? 0) >= 15);
      if (damaged && myWars.length === 0) bulkRebuildAllProvinces(state, ai.id);
      const unassimilated = owned.find(
        (p) => p.controllerId === ai.id && (p.assimilation < 85 || p.unrest > 25),
      );
      if (unassimilated) assimilateProvince(state, ai.id, unassimilated.id);
    }

    // Anti-Hoarding Smart Investment & Mass Building when rich!
    const nearCap = ai.treasury > aiFin.treasuryCap * 0.72;
    if ((nearCap || (ai.treasury > 1600 && (state.turn + ai.id.charCodeAt(0)) % 3 === 0)) && myWars.length === 0) {
      const investTarget = owned
        .filter((p) => p.controllerId === ai.id)
        .sort((a, b) => a.development - b.development || b.economy - a.economy)[0];
      if (investTarget) {
        investInProvince(state, ai.id, investTarget.id);
        if (!investTarget.specialization || investTarget.specialization === 'none') {
          if (ai.treasury > 2600) {
            setCitySpecialization(
              state,
              ai.id,
              investTarget.id,
              investTarget.isCapital ? 'trade' : Math.random() < 0.5 ? 'industry' : 'science',
            );
          }
        }
      }
      if (ai.treasury > 2800) {
        bulkBuildStructure(state, ai.id, Math.random() < 0.55 ? 'factory' : 'farm', 'all', nearCap ? 0.45 : 0.25);
      }
      if (ai.treasury > 3600 && owned.some((p) => isCoastalProvince(p.id) && (p.buildings.port ?? 0) < 2)) {
        bulkBuildStructure(state, ai.id, 'port', 'coastal', 0.22);
      }
    }

    // Strategic Resource Trade Import for AI lacking Iron or Oil!
    if (myWars.length === 0 && ai.treasury > 1400 && (state.turn + ai.id.charCodeAt(0)) % 7 === 0) {
      const aiRes = allResourceSummaries.get(ai.id) ?? getNationResourceSummary(state, ai.id);
      const needed: ('oil' | 'iron' | 'uranium') | null =
        aiRes.effective.oil === 0 ? 'oil' : aiRes.effective.iron === 0 ? 'iron' : null;
      if (needed) {
        const partner = activeNations.find((o) => {
          if (o.id === ai.id || o.eliminated) return false;
          if (getRelation(state, ai.id, o.id).score < 0) return false;
          const oRes = allResourceSummaries.get(o.id);
          return (oRes ? oRes.effective[needed] : 0) >= 2;
        });
        if (partner) {
          const tradeRes = proposeResourceTrade(state, ai.id, partner.id, needed);
          if (tradeRes.ok) {
            const pRes = allResourceSummaries.get(partner.id);
            if (pRes) {
              pRes.exported[needed]++;
              pRes.effective[needed] = Math.max(0, pRes.effective[needed] - 1);
            }
            if (!aiRes.isBlockaded) {
              aiRes.imported[needed]++;
              aiRes.effective[needed]++;
            }
          }
        }
      }
    }

    // Smart Fiscal Recovery: cut spending & downsize excess troops whenever bleeding cash!
    if (aiFin.netIncome < 0 && ai.treasury < 600) {
      ai.investRate = 0.02;
      ai.researchRate = Math.min(ai.researchRate, 0.06);
      if (myWars.length === 0 && aiFin.netIncome < -20) {
        const biggest = controlled
          .filter((p) => p.armies > 400)
          .sort((a, b) => b.armies - a.armies)[0];
        if (biggest) {
          disbandTroops(state, ai.id, biggest.id, Math.round(biggest.armies * 0.35));
        }
      }
    } else if (aiFin.netIncome > 40 && ai.treasury > 1200) {
      ai.investRate = Math.min(0.16, ai.investRate + 0.02);
      ai.researchRate = Math.min(0.18, ai.researchRate + 0.02);
    }

    // Geopolitical Ideological Drift: same-ideology neighbors warm up, opposing ideologies cool down
    if ((state.turn + ai.id.charCodeAt(0)) % 8 === 0 && !ai.isRebel) {
      const myIdeo = getNationIdeologyId(ai);
      for (const p of owned.slice(0, 6)) {
        for (const nid of byId[p.id]?.neighbors ?? []) {
          const otherId = state.provinces[nid]?.ownerId;
          if (!otherId || otherId === ai.id || otherId === 'SEA') continue;
          const otherNat = state.nations[otherId];
          if (!otherNat || otherNat.eliminated || otherNat.isRebel) continue;
          const otherIdeo = getNationIdeologyId(otherNat);
          const rel = getRelation(state, ai.id, otherId);
          if (myIdeo === otherIdeo) rel.score = clamp(rel.score + 1.5, -100, 100);
          else if (
            (myIdeo === 'democracy' && (otherIdeo === 'fascism' || otherIdeo === 'communism')) ||
            (myIdeo === 'fascism' && otherIdeo === 'communism')
          ) {
            rel.score = clamp(rel.score - 1.5, -100, 100);
          }
          break;
        }
      }
    }

    // Identify frontline cities (touching enemy OR occupied home cities) & border cities
    const frontlineIds = new Set<string>();
    const borderIds = new Set<string>();
    const capProv = state.provinces[ai.capitalId];
    let capitalThreatened = false;

    for (const p of controlled) {
      const nbrs = byId[p.id]?.neighbors ?? [];
      for (let i = 0; i < nbrs.length; i++) {
        const np = state.provinces[nbrs[i]];
        if (!np) continue;
        if (np.ownerId !== ai.id) borderIds.add(p.id);
        if (
          myWars.length > 0 &&
          (enemyIds.has(np.controllerId) || (enemyIds.has(np.ownerId) && np.controllerId !== ai.id))
        ) {
          frontlineIds.add(p.id);
          if (p.id === ai.capitalId) capitalThreatened = true;
        }
      }
    }

    // 5. MULTI-CITY RECRUITMENT & WARTIME MOBILIZATION (small & medium states actively mobilize 2-3+ cities!)
    const currentAiArmy = index.armies[ai.id] ?? 0;
    const peacetimeTargetArmy = clamp(
      Math.round(ai.maxManpower * 0.22 + owned.length * 45),
      750,
      14_000,
    );
    const recruitThreshold = myWars.length > 0 ? 75 : isGreatPower ? 280 : 310;
    const shouldRecruit =
      myWars.length > 0 || (currentAiArmy < peacetimeTargetArmy && aiFin.netIncome > 10);
    if (shouldRecruit && ai.treasury > recruitThreshold && ai.manpower >= 150) {
      const recruitCandidates = owned
        .filter((p) => p.controllerId === ai.id)
        .sort((a, b) => {
          if (capitalThreatened) {
            if (a.id === ai.capitalId) return -1;
            if (b.id === ai.capitalId) return 1;
          }
          const aFront = frontlineIds.has(a.id) ? 2 : borderIds.has(a.id) ? 1 : 0;
          const bFront = frontlineIds.has(b.id) ? 2 : borderIds.has(b.id) ? 1 : 0;
          if (aFront !== bFront) return bFront - aFront;
          // Prefer reinforcing weaker border cities so the front has no empty holes
          if (a.armies !== b.armies) return a.armies - b.armies;
          return (b.isCapital ? 1 : 0) - (a.isCapital ? 1 : 0);
        });

      const maxRecruitCities =
        myWars.length > 0
          ? Math.min(recruitCandidates.length, clamp(Math.max(2, Math.ceil(owned.length / 5)), 2, 6))
          : Math.min(recruitCandidates.length, borderIds.size > 0 ? 2 : 1);
      for (let rIdx = 0; rIdx < maxRecruitCities; rIdx++) {
        if (ai.treasury < recruitThreshold || ai.manpower < 150) break;
        const targetCity = recruitCandidates[rIdx];
        const sup = getProvinceSupplyLimit(targetCity, byId[targetCity.id]);
        if (targetCity.armies < sup * 0.92) {
          recruitTroops(state, ai.id, targetCity.id, myWars.length > 0 ? 1650 : 650);
        }
      }
    }

    // 6. Smart Peacetime Infrastructure: Border Forts, Coastal Ports, Factories, Farms & Watchtowers
    if (myWars.length === 0 && ai.treasury > 420 && Math.random() < 0.38) {
      const highUnrestCity = owned.find((p) => p.controllerId === ai.id && p.unrest > 25 && p.buildings.watchtower < 2);
      const coastalCity = owned.find(
        (p) => p.controllerId === ai.id && isCoastalProvince(p.id) && (p.buildings.port ?? 0) < 2,
      );
      if (highUnrestCity) {
        buildStructure(state, ai.id, highUnrestCity.id, 'watchtower');
      } else if (coastalCity && Math.random() < 0.35) {
        buildStructure(state, ai.id, coastalCity.id, 'port');
      } else {
        const target = owned[Math.floor(Math.random() * owned.length)];
        if (target && target.controllerId === ai.id) {
          const isBorder = borderIds.has(target.id);
          const pick: BuildingId =
            isBorder && target.buildings.fort < 2 && Math.random() < 0.45
              ? 'fort'
              : target.isCapital && target.buildings.university < 2 && Math.random() < 0.3
                ? 'university'
                : Math.random() < 0.55
                  ? 'factory'
                  : 'farm';
          buildStructure(state, ai.id, target.id, pick);
        }
      }
    }

    // === 7. WARTIME GRAND STRATEGY: FULL-EMPIRE MOBILIZATION, LIBERATION, COUNTER-ATTACKS & CALLS ===
    if (myWars.length > 0) {
      // Call willing allies into active wars + seek emergency defensive allies when losing!
      const myAllies = alliesMap[ai.id] ?? [];
      for (const enemyId of enemyIds) {
        for (const allyId of myAllies) {
          if (allyId === enemyId || isHumanNation(state, allyId)) continue;
          if (!areAtWar(state, allyId, enemyId)) {
            const ev = evaluateAllyCall(state, ai.id, allyId, enemyId, false);
            if (ev.canCall && ev.willAccept) {
              callAllyToWar(state, ai.id, allyId, enemyId, false);
            }
          }
        }
      }

      // If losing badly and isolated, seek a defensive alliance with a friendly neighbor!
      const losingBadly = myWars.some((w) => getWarScoreFor(w, ai.id) <= -18);
      if (losingBadly && myAllies.length < 2 && Math.random() < 0.25) {
        for (const p of owned) {
          let linked = false;
          for (const nid of byId[p.id]?.neighbors ?? []) {
            const otherId = state.provinces[nid]?.ownerId;
            if (!otherId || otherId === ai.id || otherId === 'SEA' || enemyIds.has(otherId)) continue;
            if (isHumanNation(state, otherId)) continue;
            const other = state.nations[otherId];
            if (!other || other.eliminated) continue;
            const rel = getRelation(state, ai.id, otherId);
            if (!rel.allied && rel.score >= 5 && !areAtWar(state, ai.id, otherId)) {
              rel.allied = true;
              rel.score = clamp(rel.score + 18, -100, 100);
              (alliesMap[ai.id] ??= []).push(otherId);
              (alliesMap[otherId] ??= []).push(ai.id);
              state.newsFeed.unshift({
                turn: state.turn,
                text: `ACİL İTTİFAK: ${ai.name} savaşta destek için ${other.name} ile savunma ittifakı kurdu!`,
                tone: 'peace',
              });
              linked = true;
              break;
            }
          }
          if (linked) break;
        }
      }

      // UNLIMITED-RANGE Multi-Source BFS from ALL frontline cities (max 45 hops — ZERO interior army freeze!)
      const distToFront: Record<string, number> = {};
      const bfs: string[] = [];
      for (const fid of frontlineIds) {
        distToFront[fid] = 0;
        bfs.push(fid);
      }
      const controlledSet = new Set(controlled.map((c) => c.id));
      let head = 0;
      while (head < bfs.length) {
        const cur = bfs[head++];
        const d = distToFront[cur];
        if (d >= 45) continue;
        const nbrs = byId[cur]?.neighbors ?? [];
        for (let i = 0; i < nbrs.length; i++) {
          const nid = nbrs[i];
          if (controlledSet.has(nid) && distToFront[nid] === undefined) {
            distToFront[nid] = d + 1;
            bfs.push(nid);
          }
        }
      }

      // Emergency Capital Defense: pull adjacent garrisons into threatened capital
      if (capitalThreatened && capProv && capProv.controllerId === ai.id && capProv.armies < 1400) {
        for (const nid of byId[capProv.id]?.neighbors ?? []) {
          const adj = state.provinces[nid];
          if (adj && adj.controllerId === ai.id && adj.armies >= 380) {
            queueMarchOrder(state, ai.id, adj.id, capProv.id, Math.floor(adj.armies * 0.7));
          }
        }
      }

      const aiCombatEst =
        (1 + ai.tech.military * 0.08 + ai.techLevel * 0.04) *
        (1 + ai.generalRank * 0.07 + ai.advisors.military * 0.06);
      const myNaval = getNationNavalPower(state, ai.id, index);

      for (const p of controlled) {
        if (p.armies < 180) continue;
        const pGeo = byId[p.id];
        const nbrs = pGeo?.neighbors ?? [];

        if (frontlineIds.has(p.id)) {
          const enemyNbrs = nbrs
            .map((nid) => state.provinces[nid])
            .filter(
              (np) =>
                np &&
                (enemyIds.has(np.controllerId) ||
                  (enemyIds.has(np.ownerId) && np.controllerId !== ai.id && areAtWar(state, ai.id, np.controllerId))),
            );

          const scoredTargets = enemyNbrs.map((t) => {
            const tGeo = byId[t.id];
            const defNation = state.nations[t.controllerId];
            const fortScale = ai.doctrine === 'artillery' ? 0.45 : 1.0;
            const tDefMult =
              (1 + (tGeo ? TERRAIN_META[tGeo.terrain].defenseBonus : 0) + t.buildings.fort * 0.24 * fortScale) *
              (1 + (defNation?.tech.military ?? 1) * 0.08 + (defNation?.techLevel ?? 1) * 0.04);
            const effDef = t.armies * tDefMult;
            const effAtt = p.armies * aiCombatEst;
            const isSea = pGeo?.seaNeighbors.includes(t.id) ?? false;
            const enemyNaval = isSea ? getNationNavalPower(state, t.controllerId, index) : 0;
            const navalPenalty = isSea && enemyNaval > myNaval * 1.25 ? 0.78 : 1.0;
            const winMargin = effDef <= 0 ? 10 : (effAtt * navalPenalty) / effDef;
            const isLiberatingHome = t.ownerId === ai.id;
            const priority =
              (isLiberatingHome ? 450 : 0) +
              (t.armies === 0 ? 520 : 0) +
              (t.isCapital ? 420 : 0) +
              winMargin * 150 -
              (isSea ? 35 : 0) -
              t.buildings.fort * 35;
            return { target: t, winMargin, isSea, priority };
          });

          scoredTargets.sort((a, b) => b.priority - a.priority);
          const best = scoredTargets[0];

          if (best) {
            const minMargin = best.isSea
              ? 1.12
              : best.target.buildings.fort === 0
                ? 0.96
                : 1.02;
            if (best.target.armies === 0 || best.winMargin >= minMargin) {
              const sendRatio = best.target.armies === 0 ? 0.62 : best.target.isCapital ? 0.88 : 0.82;
              queueMarchOrder(state, ai.id, p.id, best.target.id, Math.floor(p.armies * sendRatio));
            } else {
              // Concentrate forces with an adjacent frontline staging city to punch through!
              const strongerStage = nbrs
                .map((nid) => state.provinces[nid])
                .find(
                  (adj) =>
                    adj &&
                    adj.controllerId === ai.id &&
                    frontlineIds.has(adj.id) &&
                    adj.armies > p.armies * 1.05 &&
                    adj.armies < getProvinceSupplyLimit(adj, byId[adj.id]) * 0.9,
                );
              if (strongerStage && p.armies >= 220) {
                queueMarchOrder(state, ai.id, p.id, strongerStage.id, Math.floor(p.armies * 0.72));
              }
            }
          }
        } else {
          // Interior city: march reinforcements smoothly toward the frontline across ANY distance!
          const curDist = distToFront[p.id];
          if (curDist !== undefined && curDist > 0 && p.armies >= 220) {
            const closerNbr = nbrs.find(
              (nid) => controlledSet.has(nid) && (distToFront[nid] ?? 999) < curDist,
            );
            if (closerNbr) {
              const ratio = p.isCapital ? 0.65 : 0.82;
              queueMarchOrder(state, ai.id, p.id, closerNbr, Math.floor(p.armies * ratio));
            }
          }
        }
      }

      // AI v5.0 Naval Blockade against coastal war enemies
      if (myNaval > 0 && ai.treasury > 800 && (state.turn + ai.id.charCodeAt(0)) % 3 === 0) {
        for (const eid of enemyIds) {
          const alreadyBlock = (state.activeBlockades ?? []).some(
            (b) => b.attackerId === ai.id && b.targetId === eid,
          );
          if (!alreadyBlock) {
            toggleNavalBlockade(state, ai.id, eid);
            break;
          }
        }
      }

      // AI v5.0 MAD Nuclear Deterrence: ONLY launch if retaliating against a nuker OR desperate last-resort defense (10-turn cooldown!)
      if ((ai.nukes ?? 0) >= 1 && state.turn - (ai.lastNukeTurn ?? -99) >= 10) {
        for (const w of myWars) {
          const enemyId = w.attackerId === ai.id ? w.defenderId : w.attackerId;
          const myScore = getWarScoreFor(w, ai.id);
          const wasNukedByEnemy = (ai.nukedByIds ?? []).includes(enemyId);
          const desperate = myScore <= -42 || capitalThreatened;
          if (!wasNukedByEnemy && !desperate) continue;
          const enemyTargets = (index.controlled[enemyId] ?? [])
            .filter((p) => !p.isSea)
            .sort((a, b) => (b.armies + (b.isCapital ? 2500 : 0)) - (a.armies + (a.isCapital ? 2500 : 0)));
          if (enemyTargets[0]) {
            const res = launchNuke(state, ai.id, enemyTargets[0].id);
            if (res.ok) ai.lastNukeTurn = state.turn;
            break;
          }
        }
      }

      // AI v5.0 Real Overseas Amphibious Naval Invasions (when separated by ocean/SEA_* zones!)
      if (frontlineIds.size === 0 && enemyIds.size > 0) {
        const enemyProvs: ProvinceState[] = [];
        for (const eid of enemyIds) {
          for (const ep of index.controlled[eid] ?? []) {
            if (!ep.isSea) enemyProvs.push(ep);
          }
        }
        if (enemyProvs.length > 0) {
          const distSea = new Map<string, number>();
          const nextSea = new Map<string, string>();
          const qSea: string[] = [];
          for (const ep of enemyProvs.slice(0, 60)) {
            distSea.set(ep.id, 0);
            qSea.push(ep.id);
          }
          let hSea = 0;
          while (hSea < qSea.length && hSea < 900) {
            const cur = qSea[hSea++];
            const cd = distSea.get(cur) ?? 0;
            if (cd >= 22) continue;
            for (const nid of byId[cur]?.neighbors ?? []) {
              if (distSea.has(nid)) continue;
              if (!canMoveInto(state, ai.id, nid)) continue;
              distSea.set(nid, cd + 1);
              nextSea.set(nid, cur);
              qSea.push(nid);
            }
          }
          let launches = 0;
          for (const p of controlled) {
            if (p.armies < 350 || launches >= 3) continue;
            const hop = nextSea.get(p.id);
            if (!hop) continue;
            const path: string[] = [];
            let walk = hop;
            let guard = 0;
            while (guard++ < 22 && (distSea.get(walk) ?? 0) > 0) {
              const s = nextSea.get(walk);
              if (!s || s === walk) break;
              path.push(s);
              walk = s;
            }
            if (queueMarchOrder(state, ai.id, p.id, hop, Math.floor(p.armies * 0.78), path).ok) {
              launches++;
            }
          }
        }
      }

      // Smart AI-vs-AI Peace Treaties so empires finish conquests & reshape borders cleanly
      for (const war of myWars) {
        const otherId = war.attackerId === ai.id ? war.defenderId : war.attackerId;
        if (isHumanNation(state, otherId)) continue;
        const myScore = getWarScoreFor(war, ai.id);
        const enemyProvs = index.owned[otherId] ?? [];
        const occupiedByMe = enemyProvs.filter((p) => p.controllerId === ai.id);
        const fullyOccupied = enemyProvs.length > 0 && occupiedByMe.length === enemyProvs.length;
        const warAge = state.turn - war.startedTurn;
        // Called-in allies CANNOT sign separate peace while their war leader is still fighting this enemy!
        if (war.lockedToLeaderId && areAtWar(state, war.lockedToLeaderId, otherId)) {
          continue;
        }

        if (fullyOccupied || (warAge >= 5 && myScore >= 28 && occupiedByMe.length > 0)) {
          let budget = fullyOccupied ? 9999 : Math.max(0, myScore) + 10;
          const toAnnex: string[] = [];
          for (const op of occupiedByMe) {
            const c = getCityWarScoreCost(state, otherId, op.id);
            if (c <= budget) {
              toAnnex.push(op.id);
              budget -= c;
            }
          }
          if (toAnnex.length > 0) {
            executePeaceTreaty(
              state,
              ai.id,
              {
                warId: war.id,
                targetNationId: otherId,
                annexProvinceIds: toAnnex,
                demandVassal: false,
                demandReparations: !fullyOccupied,
              },
              fullyOccupied,
            );
            break;
          }
        } else if (warAge >= 16 && Math.abs(myScore) < 18) {
          executePeaceTreaty(
            state,
            ai.id,
            {
              warId: war.id,
              targetNationId: otherId,
              annexProvinceIds: [],
              demandVassal: false,
              demandReparations: false,
            },
            true,
          );
          break;
        }
      }
    } else if (state.turn >= 2) {
      // === 8. PEACETIME BORDER STAGING (ALL NATIONS!), ALLY-AWARE WAR DECLARATIONS & REAL COALITIONS ===
      // Small, medium, AND great powers stage excess interior armies onto undefended border cities!
      if (borderIds.size > 0 && (state.turn + ai.id.charCodeAt(0)) % 3 === 0) {
        if (capProv && capProv.controllerId === ai.id && !borderIds.has(capProv.id) && capProv.armies > 900) {
          const weakBorder = [...borderIds]
            .map((bid) => state.provinces[bid])
            .filter((bp): bp is ProvinceState => Boolean(bp && bp.controllerId === ai.id && bp.armies < 450))
            .sort((a, b) => a.armies - b.armies)[0];
          if (weakBorder) {
            queueMarchOrder(state, ai.id, capProv.id, weakBorder.id, Math.floor(capProv.armies * 0.32));
          }
        }
      }

      if (state.turn < minWarTurn || state.wars.length >= maxWorldWars || newWarsThisTurn >= maxNewWarsThisTurn) {
        continue;
      }

      const persMult =
        (ai.personality === 'expansionist'
          ? 1.55
          : ai.personality === 'defensive'
            ? 0.55
            : 1.0) * (isGreatPower ? 1.25 : isSmallState ? 0.55 : 1.0);

      // Gather bordering nations
      const borderTargets = new Set<string>();
      for (const p of owned) {
        for (const nid of byId[p.id]?.neighbors ?? []) {
          const owner = state.provinces[nid]?.ownerId;
          if (owner && owner !== ai.id && !state.nations[owner]?.eliminated) {
            borderTargets.add(owner);
          }
        }
      }

      // 8A. MULTI-NATION COALITION against aggressive expanders (AE >= 65, 20-turn cooldown, max 2 active wars for humans!)
      let declared = false;
      for (const tid of borderTargets) {
        const targetNation = state.nations[tid];
        if (!targetNation || targetNation.aggressiveExpansion < 65) continue;
        if (ai.vassalOf === tid) continue;
        if (state.turn - (targetNation.lastCoalitionTurn ?? -99) < 20) continue;
        if (isHumanNation(state, tid)) {
          const humanWars = state.wars.filter((w) => w.attackerId === tid || w.defenderId === tid).length;
          if (humanWars >= 2) continue;
          if (state.turn - (targetNation.lastPeaceTurn ?? -99) < 8) continue;
        }
        const rel = getRelation(state, ai.id, tid);
        if (rel.allied || rel.truceUntilTurn > state.turn) continue;
        if (Math.random() < 0.2) {
          // Invite up to 2 other bordering rivals into the coalition!
          const coalPartners: string[] = [ai.id];
          for (const other of activeNations) {
            if (other.id === ai.id || other.id === tid || other.vassalOf === tid) continue;
            if (areAtWar(state, other.id, tid)) continue;
            const oRel = getRelation(state, other.id, tid);
            if (
              !oRel.allied &&
              oRel.truceUntilTurn <= state.turn &&
              oRel.score < 10 &&
              areNeighbors(state, other.id, tid, provincesByOwner)
            ) {
              coalPartners.push(other.id);
              if (coalPartners.length >= 2) break;
            }
          }
          targetNation.lastCoalitionTurn = state.turn;
          for (const cid of coalPartners) {
            declareWar(state, cid, tid, { isCoalition: true });
          }
          newWarsThisTurn++;
          declared = true;
          break;
        }
      }

      // 8B. ALLY-AWARE STRATEGIC WAR DECLARATION (Respects human 2-war cap & 8-turn peace breathing window!)
      if (!declared && !ai.vassalOf && Math.random() < baseWarChance * persMult) {
        const myBlocPower = getBlocArmy(ai.id, 0.55);
        let bestTarget: string | null = null;
        let bestWeight = -Infinity;

        for (const tid of borderTargets) {
          const tNat = state.nations[tid];
          if (!tNat || tNat.eliminated || tNat.vassalOf === ai.id) continue;
          const rel = getRelation(state, ai.id, tid);
          if (rel.allied || rel.nonAggressionUntilTurn > state.turn || rel.truceUntilTurn > state.turn) {
            continue;
          }
          const isPlayerTarget = isHumanNation(state, tid);
          if (isPlayerTarget) {
            if (state.turn < 8 && state.aiAggression !== 'chaos') continue;
            const humanWars = state.wars.filter((w) => w.attackerId === tid || w.defenderId === tid).length;
            if (humanWars >= 2) continue; // Never dogpile a player already fighting 2+ wars!
            if (state.turn - (tNat.lastPeaceTurn ?? -99) < 8) continue; // 8-turn peace breathing window!
          }
          // Account for target's defensive allies!
          const theirBlocPower = Math.max(1, getBlocArmy(tid, 0.72));
          const ratio = myBlocPower / theirBlocPower;
          const targetBusyBonus = state.wars.some((w) => w.attackerId === tid || w.defenderId === tid) ? 0.25 : 0;
          const minRatio = state.aiAggression === 'chaos' ? 0.85 : isSmallState ? 1.25 : 1.05;

          if (ratio + targetBusyBonus >= minRatio || (rel.score <= -55 && ratio >= 0.9)) {
            // Bias slightly toward AI-vs-AI wars so Europe/Asia stay dynamic instead of dogpiling the human
            const aiVsAiBonus = isPlayerTarget ? (state.aiAggression === 'high' ? -18 : -10) : 14;
            const weight = (ratio + targetBusyBonus) * 35 - rel.score * 0.5 + aiVsAiBonus + Math.random() * 14;
            if (weight > bestWeight) {
              bestWeight = weight;
              bestTarget = tid;
            }
          }
        }

        if (bestTarget) {
          declareWar(state, ai.id, bestTarget);
          newWarsThisTurn++;
        }
      }

      // 8C. Smart AI-to-AI Defensive Alliances (small & defensive states actively seek strong protectors!)
      const allyChance = isSmallState || ai.personality === 'diplomat' ? 0.065 : 0.025;
      if (!declared && state.turn >= 3 && Math.random() < allyChance) {
        const myAllyCount = (alliesMap[ai.id] ?? []).length;
        if (myAllyCount < 2) {
          for (const tid of borderTargets) {
            if (isHumanNation(state, tid)) continue;
            const other = state.nations[tid];
            if (!other || other.eliminated) continue;
            const rel = getRelation(state, ai.id, tid);
            if (!rel.allied && rel.score >= 10 && !areAtWar(state, ai.id, tid) && (alliesMap[tid]?.length ?? 0) < 3) {
              rel.allied = true;
              rel.score = clamp(rel.score + 20, -100, 100);
              (alliesMap[ai.id] ??= []).push(tid);
              (alliesMap[tid] ??= []).push(ai.id);
              state.newsFeed.unshift({
                turn: state.turn,
                text: `${ai.name} ve ${other.name} savunma İTTİFAKI kurdu!`,
                tone: 'peace',
              });
              break;
            }
          }
        }
      }
    }
  }
}

const lastHistoryOwnersCache = new WeakMap<ImperiumGameState, Record<string, string>>();

function ensureHistoryBaseline(state: ImperiumGameState): Record<string, string> {
  if (!state.historyInitialOwners) {
    const initial: Record<string, string> = {};
    for (const p of Object.values(state.provinces)) {
      if (!p.isSea) initial[p.id] = p.controllerId || p.ownerId;
    }
    state.historyInitialTurn = state.turn;
    state.historyInitialYear = state.year;
    state.historyInitialOwners = initial;
    state.historyDeltas = [];
    const copy = { ...initial };
    lastHistoryOwnersCache.set(state, copy);
    return copy;
  }
  let cached = lastHistoryOwnersCache.get(state);
  if (!cached) {
    cached = { ...state.historyInitialOwners };
    if (Array.isArray(state.historyDeltas)) {
      for (let i = 0; i < state.historyDeltas.length; i++) {
        const ch = state.historyDeltas[i].changes;
        for (const pid of Object.keys(ch)) {
          cached[pid] = ch[pid];
        }
      }
    }
    lastHistoryOwnersCache.set(state, cached);
  }
  return cached;
}

export function advanceTurn(state: ImperiumGameState): {
  visualEvents: TurnVisualEvent[];
  battles: BattleReport[];
} {
  const { byId } = getWorldMap();
  const visualEvents: TurnVisualEvent[] = [];
  const battles: BattleReport[] = [];
  if (!Array.isArray(state.armyRoutes)) state.armyRoutes = [];

  // Ensure delta-compressed timelapse baseline exists before turn actions mutate provinces
  const prevHistoryOwners = ensureHistoryBaseline(state);

  // 0. Guarantee clean occupation invariant before turn resolves
  cleanupInvalidOccupations(state);

  // 0.5. Expand continuing Multi-Turn Auto-Routes into this turn's MarchOrders (including Military Access transit!)
  const remainingRoutes = [];
  for (const route of state.armyRoutes) {
    const curProv = state.provinces[route.currentProvId];
    const nextHop = route.path[0];
    if (!curProv || !nextHop || route.troops <= 0) continue;

    // Case 1: Army is transiting through a Friendly Access / Allied province!
    if (curProv.controllerId !== route.nationId) {
      if (hasFriendlyAccess(state, route.nationId, curProv.controllerId) && canMoveInto(state, route.nationId, nextHop)) {
        state.pendingOrders.push({
          id: `transit:${route.nationId}:${route.currentProvId}:${nextHop}:${Date.now()}:${Math.random()}`,
          nationId: route.nationId,
          fromId: route.currentProvId,
          toId: nextHop,
          troops: route.troops,
          remainingPath: route.path.slice(1),
        });
      } else {
        // Access expired or blocked: safely repatriate transiting troops home (ZERO vanished armies!)
        repatriateTroopsToHome(state, route.nationId, route.troops);
      }
      continue;
    }

    if (curProv.armies <= 0) continue;
    if (!canMoveInto(state, route.nationId, nextHop)) {
      continue; // Blocked by diplomacy/truce
    }
    const send = Math.min(curProv.armies, route.troops);
    const res = queueMarchOrder(state, route.nationId, route.currentProvId, nextHop, send, route.path.slice(1));
    if (!res.ok) {
      remainingRoutes.push(route);
    }
  }
  state.armyRoutes = remainingRoutes;

  // 1. Pre-index provinces & resource summaries once & run Grand Strategy AI v4.0 Decisions
  const preWarIds = new Set(state.wars.map((w) => w.id));
  const preWarMap = new Map(state.wars.map((w) => [w.id, w]));
  const preIndex = buildNationProvinceIndex(state);
  const preByOwner = buildProvincesByOwner(state);
  const allResourceSummaries = buildAllNationResourceSummaries(state);
  runAiDecisions(state, preIndex, preByOwner, allResourceSummaries);

  // Emit diplomatic visual pulses for AI wars declared or peace treaties signed this turn!
  const postAiWarIds = new Set(state.wars.map((w) => w.id));
  for (const w of state.wars) {
    if (!preWarIds.has(w.id)) {
      const aNat = state.nations[w.attackerId];
      const dNat = state.nations[w.defenderId];
      const aCap = aNat ? byId[aNat.capitalId] : null;
      const dCap = dNat ? byId[dNat.capitalId] : null;
      if (aCap && dCap && Math.abs(aCap.center[0] - dCap.center[0]) < 2400) {
        visualEvents.push({
          kind: 'war_declare',
          fromX: aCap.center[0],
          fromY: aCap.center[1],
          toX: dCap.center[0],
          toY: dCap.center[1],
          color: '#ef4444',
          defenderColor: dNat?.color ?? '#f43f5e',
          troops: 0,
          provinceName: `${aNat?.name ?? w.attackerId} ⚔ ${dNat?.name ?? w.defenderId}`,
        });
      }
    }
  }
  for (const [wid, oldW] of preWarMap.entries()) {
    if (!postAiWarIds.has(wid)) {
      const aNat = state.nations[oldW.attackerId];
      const dNat = state.nations[oldW.defenderId];
      const aCap = aNat ? byId[aNat.capitalId] : null;
      const dCap = dNat ? byId[dNat.capitalId] : null;
      if (aCap && dCap) {
        visualEvents.push({
          kind: 'peace_sign',
          fromX: aCap.center[0],
          fromY: aCap.center[1],
          toX: dCap.center[0],
          toY: dCap.center[1],
          color: '#fbbf24',
          troops: 0,
          provinceName: `${aNat?.name ?? oldW.attackerId} — ${dNat?.name ?? oldW.defenderId}`,
        });
      }
    }
  }

  // 2. Simultaneous March & Battle Resolution (with Doctrines, Naval Superiority, Transit & Liberation!)
  const orders = [...state.pendingOrders];
  state.pendingOrders = [];

  // 1.5 Mid-Route Army Interception (armies marching on opposite directions of the same edge clash halfway!)
  const consumedOrders = new Set<number>();
  for (let i = 0; i < orders.length; i++) {
    if (consumedOrders.has(i)) continue;
    const a = orders[i];
    if (a.troops <= 0) continue;
    for (let j = i + 1; j < orders.length; j++) {
      if (consumedOrders.has(j)) continue;
      const b = orders[j];
      if (b.troops <= 0) continue;
      if (a.fromId !== b.toId || a.toId !== b.fromId) continue;
      if (!areAtWar(state, a.nationId, b.nationId)) continue;

      const natA = state.nations[a.nationId];
      const natB = state.nations[b.nationId];
      const geoFrom = byId[a.fromId];
      const geoTo = byId[a.toId];
      if (!natA || !natB || !geoFrom || !geoTo) continue;

      const powA =
        (1 + natA.tech.military * 0.08 + natA.techLevel * 0.04) *
        (1 + natA.generalRank * 0.07 + natA.advisors.military * 0.06) *
        (0.93 + Math.random() * 0.14);
      const powB =
        (1 + natB.tech.military * 0.08 + natB.techLevel * 0.04) *
        (1 + natB.generalRank * 0.07 + natB.advisors.military * 0.06) *
        (0.93 + Math.random() * 0.14);

      const effA = a.troops * powA;
      const effB = b.troops * powB;
      const aWon = effA >= effB;
      const ratio = aWon ? effB / Math.max(1, effA) : effA / Math.max(1, effB);
      const aStart = a.troops;
      const bStart = b.troops;
      if (aWon) {
        a.troops = Math.max(1, Math.round(aStart * (1 - ratio * 0.72)));
        b.troops = 0;
        consumedOrders.add(j);
      } else {
        b.troops = Math.max(1, Math.round(bStart * (1 - ratio * 0.72)));
        a.troops = 0;
        consumedOrders.add(i);
      }
      const midX = (geoFrom.center[0] + geoTo.center[0]) / 2;
      const midY = (geoFrom.center[1] + geoTo.center[1]) / 2;
      visualEvents.push({
        kind: 'mid_battle',
        fromX: geoFrom.center[0],
        fromY: geoFrom.center[1],
        toX: midX,
        toY: midY,
        color: natA.color,
        defenderColor: natB.color,
        troops: aStart + bStart,
        attackerWon: aWon,
        attackerLosses: aStart - a.troops,
        defenderLosses: bStart - b.troops,
        provinceName: `${geoFrom.nameTr} ↔ ${geoTo.nameTr}`,
      });
      if (isHumanNation(state, a.nationId) || isHumanNation(state, b.nationId)) {
        state.newsFeed.unshift({
          turn: state.turn + 1,
          text: `YOLDA ÇARPIŞMA: ${natA.name} ve ${natB.name} orduları ${geoFrom.nameTr}–${geoTo.nameTr} yolunda karşılaştı! Kazanan: ${aWon ? natA.name : natB.name}.`,
          tone: 'war',
        });
      }
      if (!aWon) break;
    }
  }

  for (let ordIdx = 0; ordIdx < orders.length; ordIdx++) {
    if (consumedOrders.has(ordIdx)) continue;
    const ord = orders[ordIdx];
    const fromGeo = byId[ord.fromId];
    const toGeo = byId[ord.toId];
    const target = state.provinces[ord.toId];
    const attacker = state.nations[ord.nationId];
    if (!fromGeo || !toGeo || !target || !attacker || attacker.eliminated || ord.troops <= 0) {
      continue;
    }

    const isSea = fromGeo.seaNeighbors.includes(ord.toId);
    visualEvents.push({
      kind: 'march',
      fromX: fromGeo.center[0],
      fromY: fromGeo.center[1],
      toX: toGeo.center[0],
      toY: toGeo.center[1],
      color: attacker.color,
      troops: ord.troops,
      isSea,
    });

    // Helper: save continuing multi-turn auto-route if hops remain
    const continueRouteAt = (provId: string, survivingTroops: number) => {
      if (survivingTroops > 0 && ord.remainingPath && ord.remainingPath.length > 0) {
        state.armyRoutes.push({
          id: `route:${ord.nationId}:${provId}:${Date.now()}:${Math.random()}`,
          nationId: ord.nationId,
          currentProvId: provId,
          path: [...ord.remainingPath],
          troops: survivingTroops,
        });
      }
    };

    // Case A0: Entering an AoH2 Sea Zone (embark / sail / naval battle!)
    if (target.isSea) {
      const originProv = state.provinces[ord.fromId];
      if (originProv && originProv.isSea && originProv.armies <= 0) {
        originProv.controllerId = 'SEA';
      }
      if (target.controllerId === 'SEA' || target.controllerId === ord.nationId || target.armies <= 0) {
        target.controllerId = ord.nationId;
        target.armies += ord.troops;
        continueRouteAt(target.id, ord.troops);
        continue;
      }
      // If another nation is on this sea zone and we're NOT at war, transit seamlessly!
      if (!areAtWar(state, ord.nationId, target.controllerId)) {
        continueRouteAt(target.id, ord.troops);
        if (!ord.remainingPath || ord.remainingPath.length === 0) {
          repatriateTroopsToHome(state, ord.nationId, ord.troops);
        }
        continue;
      }
      // Otherwise fall through to Case C for a real Naval Battle at sea!
    }

    // Case A: Friendly controlled province
    if (target.controllerId === ord.nationId) {
      const originProv = state.provinces[ord.fromId];
      if (originProv && originProv.isSea && originProv.armies <= 0) {
        originProv.controllerId = 'SEA';
      }
      target.armies += ord.troops;
      continueRouteAt(target.id, ord.troops);
      continue;
    }

    const defenderId = target.controllerId;
    const defender = state.nations[defenderId];
    const war = findWarBetween(state, ord.nationId, defenderId);

    // Case B: Not at war with controller -> Friendly Access Transit OR Safe Bounce (ZERO vanished armies!)
    if (!war) {
      // If we have friendly access (Ally / Vassal / Overlord / Military Access), allow seamless transit!
      if (hasFriendlyAccess(state, ord.nationId, defenderId)) {
        if (ord.remainingPath && ord.remainingPath.length > 0) {
          // Record a continuing route starting at the access province so next turn it marches right through!
          state.armyRoutes.push({
            id: `route:${ord.nationId}:${target.id}:${Date.now()}:${Math.random()}`,
            nationId: ord.nationId,
            currentProvId: target.id,
            path: [...ord.remainingPath],
            troops: ord.troops,
          });
          continue;
        }
        // 1-hop move into an ally/access province: return smoothly only if no onward destination
        const origin = state.provinces[ord.fromId];
        if (origin && origin.controllerId === ord.nationId) {
          origin.armies += ord.troops;
        } else {
          repatriateTroopsToHome(state, ord.nationId, ord.troops);
        }
        continue;
      }

      // Safe bounce: ONLY return to origin if origin is STILL ours; otherwise repatriate safely home!
      const origin = state.provinces[ord.fromId];
      if (origin && origin.controllerId === ord.nationId) {
        origin.armies += ord.troops;
      } else {
        repatriateTroopsToHome(state, ord.nationId, ord.troops);
      }
      continue;
    }

    // Case C: Combat Power Calculation (Tech + General + Advisor + Law + Iron + Doctrine + Naval + Terrain + Fort!)
    const attAiBonus = getAiBonus(state.difficulty, isHumanNation(state, attacker.id));
    const defAiBonus = getAiBonus(state.difficulty, isHumanNation(state, defenderId));

    const attDoc = attacker.doctrine ?? 'balanced';
    const defDoc = defender?.doctrine ?? 'balanced';

    // Doctrine tactical bonuses + Rock-Paper-Scissors matchup (Cavalry > Artillery > Infantry > Cavalry) + AoH3 Legacy & Golden Age!
    let attDocMult = attDoc === 'balanced' ? 1.05 : attDoc === 'artillery' ? 1.12 : 1.0;
    if (attDoc === 'cavalry' && (toGeo.terrain === 'plains' || toGeo.terrain === 'desert')) {
      attDocMult += 0.22;
    }
    if (ARMY_DOCTRINES[attDoc]?.counters === defDoc) attDocMult += 0.1;
    if (attacker.unlockedLegacies?.includes('siege_corps')) attDocMult += 0.1;
    if ((attacker.goldenAgeUntilTurn ?? 0) >= state.turn) attDocMult += 0.08;

    let defDocMult = defDoc === 'balanced' ? 1.05 : defDoc === 'infantry' ? 1.18 : 1.0;
    if (defDoc === 'infantry' && (toGeo.terrain === 'mountains' || toGeo.terrain === 'hills' || toGeo.terrain === 'forest')) {
      defDocMult += 0.08;
    }
    if (ARMY_DOCTRINES[defDoc]?.counters === attDoc) defDocMult += 0.1;
    if (defender && (defender.goldenAgeUntilTurn ?? 0) >= state.turn) defDocMult += 0.08;

    // Naval Superiority & Sea-Crossing Amphibious Modifier (Liman & Donanma!)
    let navalMult = 1.0;
    if (isSea) {
      const attNaval = getNationNavalPower(state, attacker.id, preIndex);
      const defNaval = getNationNavalPower(state, defenderId, preIndex);
      if (attNaval > defNaval * 1.15 && attNaval > 0) navalMult = 1.12; // Amphibious Superiority!
      else if (defNaval > attNaval * 1.25 && defNaval > 0) navalMult = 0.74; // Enemy Naval Blockade!
      else navalMult = 0.86; // Standard amphibious landing penalty
    }

    // Tactical Supply & Encirclement Modifiers (clean, readable, rewards flanking & smart logistics!)
    const targetSupply = getProvinceSupplyLimit(target, toGeo);
    const attOverRatio = ord.troops > targetSupply * 1.15 ? (ord.troops - targetSupply * 1.15) / targetSupply : 0;
    const attSupplyPenalty = clamp(attOverRatio * 0.14, 0, 0.15);
    const defOverRatio = target.armies > targetSupply * 1.3 ? (target.armies - targetSupply * 1.3) / targetSupply : 0;
    const defSupplyPenalty = clamp(defOverRatio * 0.12, 0, 0.12);

    // Encirclement check: defending land city surrounded on all land neighbors by hostile forces!
    let encircled = false;
    if (!target.isSea && target.armies > 0) {
      const landNbrs = (toGeo.neighbors ?? []).filter(
        (nid) => !toGeo.seaNeighbors.includes(nid) && !byId[nid]?.isSea,
      );
      if (landNbrs.length >= 2) {
        encircled = landNbrs.every((nid) => {
          const np = state.provinces[nid];
          return np && (np.controllerId === ord.nationId || areAtWar(state, defenderId, np.controllerId));
        });
      }
    }

    const attTech = 1 + attacker.tech.military * 0.08 + attacker.techLevel * 0.04;
    const attGen = 1 + attacker.generalRank * 0.07 + attacker.advisors.military * 0.06;
    const attLaw = attacker.activeLaws.military === 'mil_professional' ? 1.18 : 1.0;
    const attIron = preIndex.hasIron[attacker.id] ? 1.1 : 1.0;
    const attExh = Math.max(0.75, 1 - attacker.warExhaustion * 0.0025);
    const attIdeoCombat = getNationIdeology(attacker).combatMult;
    const attFocusCombat = 1 + getFocusModifiers(attacker).combatBonus;
    const attCmdDebuff = (attacker.commandWeakenedUntilTurn ?? 0) >= state.turn ? 0.86 : 1.0;
    let attResSummary = allResourceSummaries.get(attacker.id);
    if (!attResSummary) {
      attResSummary = getNationResourceSummary(state, attacker.id);
      allResourceSummaries.set(attacker.id, attResSummary);
    }
    const attResCombat = attResSummary.combatMult;
    const attPowerMult =
      attTech * attGen * attLaw * attIron * attExh * attDocMult * navalMult * attAiBonus.combat * attIdeoCombat * attFocusCombat * attCmdDebuff * attResCombat * (1 - attSupplyPenalty);

    const defTech = defender ? 1 + defender.tech.military * 0.08 + defender.techLevel * 0.04 : 1;
    const defGen = defender ? 1 + defender.generalRank * 0.07 + defender.advisors.military * 0.06 : 1;
    const defLaw = defender?.activeLaws.military === 'mil_professional' ? 1.18 : 1.0;
    const defExh = defender ? Math.max(0.75, 1 - defender.warExhaustion * 0.0025) : 1;
    const defIdeoCombat = defender ? getNationIdeology(defender).combatMult : 1.0;
    const defFocusCombat = defender ? 1 + getFocusModifiers(defender).combatBonus : 1.0;
    const defCmdDebuff = defender && (defender.commandWeakenedUntilTurn ?? 0) >= state.turn ? 0.86 : 1.0;
    const terrainBonus = TERRAIN_META[toGeo.terrain].defenseBonus + (target.specialization === 'fortress' ? 0.18 : 0);
    // Siege Artillery (and siege_corps Legacy) negates enemy Fort defense!
    const rawFortBonus = target.buildings.fort * 0.24;
    const fortReduction = (attDoc === 'artillery' ? 0.45 : 1.0) * (attacker.unlockedLegacies?.includes('siege_corps') ? 0.72 : 1.0);
    const fortBonus = rawFortBonus * fortReduction;
    const encirclementMult = encircled ? 0.82 : 1.0;
    const defPowerMult =
      defTech * defGen * defLaw * defExh * defDocMult * defAiBonus.combat * defIdeoCombat * defFocusCombat * defCmdDebuff * encirclementMult * (1 - defSupplyPenalty) * (1 + terrainBonus + fortBonus);

    const attStart = ord.troops;
    const defStart = target.armies;
    const attEffective = attStart * attPowerMult * (0.93 + Math.random() * 0.14);
    const defEffective = defStart * defPowerMult * (0.93 + Math.random() * 0.14);

    let attRemaining = 0;
    let defRemaining = 0;
    let attackerWon = false;

    if (defStart === 0 || attEffective >= defEffective) {
      attackerWon = true;
      const lossRatio =
        defStart === 0
          ? 0.03
          : clamp((defEffective / Math.max(1, attEffective)) * 0.82, 0.1, 0.93);
      attRemaining = Math.max(1, Math.round(attStart * (1 - lossRatio)));
      defRemaining = 0;

      // Allied Liberation: if this city legally belongs to our Ally/Vassal (occupied by mutual enemy), liberate it!
      if (
        target.ownerId !== ord.nationId &&
        target.ownerId !== defenderId &&
        hasFriendlyAccess(state, ord.nationId, target.ownerId)
      ) {
        target.controllerId = target.ownerId;
        target.armies = 0;
        // Return victorious liberating army safely to origin or home so it isn't donated away!
        const origin = state.provinces[ord.fromId];
        if (origin && origin.controllerId === ord.nationId) origin.armies += attRemaining;
        else repatriateTroopsToHome(state, ord.nationId, attRemaining);
        if (!target.isSea) allResourceSummaries.delete(target.ownerId);
      } else {
        target.controllerId = ord.nationId;
        target.armies = attRemaining;
        continueRouteAt(target.id, attRemaining);
        if (!target.isSea) {
          if (target.ownerId === defenderId) allResourceSummaries.delete(defenderId);
          else if (target.ownerId === ord.nationId) allResourceSummaries.delete(ord.nationId);
        }
      }
    } else {
      attackerWon = false;
      const lossRatio = clamp((attEffective / Math.max(1, defEffective)) * 0.82, 0.1, 0.93);
      defRemaining = Math.max(1, Math.round(defStart * (1 - lossRatio)));
      attRemaining = 0;
      target.armies = defRemaining;
    }

    const attLosses = attStart - attRemaining;
    const defLosses = defStart - defRemaining;
    // War Devastation: heavy battles damage infrastructure & economy until rebuilt!
    const totalCasualties = attLosses + defLosses;
    if (!target.isSea && totalCasualties > 80) {
      const devGain = clamp(Math.round(totalCasualties / 180) + 4, 4, 22);
      target.devastation = clamp(Number(((target.devastation ?? 0) + devGain).toFixed(1)), 0, 100);
    }

    // War Exhaustion from casualties
    attacker.warExhaustion = clamp(attacker.warExhaustion + attLosses / 950, 0, 100);
    if (defender) defender.warExhaustion = clamp(defender.warExhaustion + defLosses / 950, 0, 100);

    // Update battle casualties & immediate war score delta
    const defTotalCities = Math.max(1, (preIndex.owned[defenderId] ?? []).length);
    const cityScoreWeight = clamp(Math.round(95 / defTotalCities), 2, 26) + (target.isCapital ? 8 : 0);
    const isWarAttacker = war.attackerId === ord.nationId;
    if (isWarAttacker) {
      war.attackerCasualties += attLosses;
      war.defenderCasualties += defLosses;
      if (attackerWon) war.attackerScore = clamp(war.attackerScore + cityScoreWeight, -100, 100);
      else war.attackerScore = clamp(war.attackerScore - 5, -100, 100);
    } else {
      war.defenderCasualties += attLosses;
      war.attackerCasualties += defLosses;
      if (attackerWon) war.attackerScore = clamp(war.attackerScore - cityScoreWeight, -100, 100);
      else war.attackerScore = clamp(war.attackerScore + 5, -100, 100);
    }

    visualEvents.push({
      kind: attackerWon ? 'capture' : 'battle',
      fromX: fromGeo.center[0],
      fromY: fromGeo.center[1],
      toX: toGeo.center[0],
      toY: toGeo.center[1],
      color: attacker.color,
      defenderColor: defender?.color ?? '#f43f5e',
      troops: attStart,
      attackerWon,
      attackerLosses: attLosses,
      defenderLosses: defLosses,
      provinceId: target.id,
      provinceName: toGeo.nameTr,
      isSea,
      isCapital: target.isCapital,
    });

    if (isHumanNation(state, ord.nationId) || isHumanNation(state, defenderId)) {
      battles.push({
        id: `bat:${state.turn}:${ord.toId}:${battles.length}`,
        provinceId: ord.toId,
        provinceName: toGeo.nameTr,
        attackerId: ord.nationId,
        defenderId,
        attackerStart: attStart,
        defenderStart: defStart,
        attackerLosses: attLosses,
        defenderLosses: defLosses,
        attackerWon,
        terrainBonus: Math.round(terrainBonus * 100),
        fortBonus: Math.round(fortBonus * 100),
        supplyPenalty: Math.round(attSupplyPenalty * 100),
        encircled,
        x: toGeo.center[0],
        y: toGeo.center[1],
      });
    }
  }

  // 2.5. TRUE OCCUPATION-SYNCED WAR SCORE INVARIANT (Fixes stuck/drifted war scores!)
  const postIndex = buildNationProvinceIndex(state);
  for (const war of state.wars) {
    const attOwned = postIndex.owned[war.attackerId] ?? [];
    const defOwned = postIndex.owned[war.defenderId] ?? [];
    if (attOwned.length === 0 || defOwned.length === 0) continue;

    let defOccByAtt = 0;
    let defCapOcc = false;
    for (let i = 0; i < defOwned.length; i++) {
      if (defOwned[i].controllerId === war.attackerId) {
        defOccByAtt++;
        if (defOwned[i].isCapital) defCapOcc = true;
      }
    }
    let attOccByDef = 0;
    let attCapOcc = false;
    for (let i = 0; i < attOwned.length; i++) {
      if (attOwned[i].controllerId === war.defenderId) {
        attOccByDef++;
        if (attOwned[i].isCapital) attCapOcc = true;
      }
    }

    if (defOccByAtt === defOwned.length) {
      war.attackerScore = 100;
    } else if (attOccByDef === attOwned.length) {
      war.attackerScore = -100;
    } else {
      const occScore =
        Math.round((defOccByAtt / defOwned.length) * 80) +
        (defCapOcc ? 15 : 0) -
        Math.round((attOccByDef / attOwned.length) * 80) -
        (attCapOcc ? 15 : 0);
      const casualtyEdge = clamp(
        Math.round((war.defenderCasualties - war.attackerCasualties) / 600),
        -20,
        20,
      );
      war.attackerScore = clamp(Math.round(occScore + casualtyEdge), -99, 99);
    }
  }

    // 2.6. TOTAL CAPITULATION CHECK (NO MORE PLAYER IMMORTALITY!):
    // If an AI occupies 100% of a human player's cities, force total annexation & defeat!
    const warsSnapshot = [...state.wars];
    for (const war of warsSnapshot) {
      const pairs: [string, string][] = [
        [war.attackerId, war.defenderId],
        [war.defenderId, war.attackerId],
      ];
      for (const [winnerId, loserId] of pairs) {
        if (isHumanNation(state, winnerId) || !isHumanNation(state, loserId)) continue;
        const loserOwned = postIndex.owned[loserId] ?? [];
        if (loserOwned.length === 0) continue;
        const allOccupiedByWinner = loserOwned.every((p) => p.controllerId === winnerId);
        if (allOccupiedByWinner) {
          const winnerNation = state.nations[winnerId];
          executePeaceTreaty(
            state,
            winnerId,
            {
              warId: war.id,
              targetNationId: loserId,
              annexProvinceIds: loserOwned.map((p) => p.id),
              demandVassal: false,
              demandReparations: false,
            },
            true,
          );
          if (loserId === state.playerNationId) {
            state.defeatedBy = winnerNation?.name ?? winnerId;
          }
          break;
        }
      }
    }

  // 3. Economy, Inflation, Manpower, Supply Attrition, Research & Unrest tick
  let activeRebelCount = 0;
  for (const n of Object.values(state.nations)) {
    if (n.isRebel && !n.eliminated) activeRebelCount++;
  }
  for (const nation of Object.values(state.nations)) {
    if (nation.eliminated) continue;
    const owned = postIndex.owned[nation.id] ?? [];
    if (owned.length === 0) {
      nation.eliminated = true;
      if (nation.isRebel) activeRebelCount = Math.max(0, activeRebelCount - 1);
      continue;
    }

    const fin = calculateNationFinances(state, nation.id, postIndex);
    nation.treasury = clamp(Math.round(nation.treasury + fin.netIncome), -800, 99_999_999);
    nation.inflation = clamp(Number((nation.inflation + fin.inflationDelta).toFixed(1)), 0, 50);

    // Auto-Invest Surplus Fund: funnels excess treasury near inflation cap into highest-ROI cities & research!
    if (nation.autoInvestSurplus && nation.treasury > fin.treasuryCap * 0.85) {
      const excess = Math.floor(nation.treasury - fin.treasuryCap * 0.78);
      if (excess >= 600) {
        const invList = owned
          .filter((p) => p.controllerId === nation.id)
          .sort((a, b) => a.development - b.development || b.economy - a.economy);
        let spentAuto = 0;
        for (const p of invList) {
          if (spentAuto >= excess * 0.75) break;
          const r = investInProvince(state, nation.id, p.id);
          if (!r.ok) break;
          spentAuto += 500;
        }
        const rem = Math.max(0, excess - spentAuto);
        if (rem >= 200) {
          const researchSpend = Math.min(rem, Math.floor(nation.treasury * 0.15));
          nation.treasury -= researchSpend;
          nation.techProgress += researchSpend * 0.08;
        }
      }
    }

    // AoH3 Civilization Legacy Points accumulation (strictly balanced: ~1 pt every 4 turns; ~30-60 pts by turn 100!)
    const inGoldenAge = (nation.goldenAgeUntilTurn ?? 0) >= state.turn;
    const legacyTick = state.turn % 4 === 0 ? 1 : 0;
    const empireBonus = state.turn % 10 === 0 ? Math.min(2, Math.floor(owned.length / 18)) : 0;
    const legacyGain = legacyTick + empireBonus + (inGoldenAge && state.turn % 5 === 0 ? 1 : 0);
    nation.legacyPoints = Math.min(999, (nation.legacyPoints ?? 0) + legacyGain);

    // Extra Diplomacy Point from grand_diplomacy Legacy
    if (nation.unlockedLegacies?.includes('grand_diplomacy')) {
      nation.diplomacyPoints = Math.min(18, nation.diplomacyPoints + 1);
    }

    // Manpower recovery (readable thousands scale synced with Focus modifiers)
    const fModMp = getFocusModifiers(nation);
    nation.maxManpower = computeNationMaxManpower(fin.totalPopulation, fModMp.manpowerCapMult);
    nation.manpower = Math.min(nation.maxManpower, nation.manpower + fin.manpowerGain);

    // War exhaustion & Aggressive Expansion decay
    const atWar = state.wars.some((w) => w.attackerId === nation.id || w.defenderId === nation.id);
    if (atWar) {
      nation.warExhaustion = clamp(Number((nation.warExhaustion + 0.95).toFixed(1)), 0, 100);
    } else {
      nation.warExhaustion = clamp(Number((nation.warExhaustion - 3.5).toFixed(1)), 0, 100);
    }
    nation.aggressiveExpansion = clamp(Number((nation.aggressiveExpansion - 1.5).toFixed(1)), 0, 100);

    const ideo = getNationIdeology(nation);
    const fMod = getFocusModifiers(nation);
    nation.diplomacyPoints = Math.min(
      20,
      Number(
        (
          nation.diplomacyPoints +
          1 +
          (nation.activeLaws.governance === 'gov_tolerant' ? 1 : 0) +
          Math.max(0, ideo.diplomacyBonus) +
          fMod.diploGain
        ).toFixed(1),
      ),
    );
    nation.movementPoints = 6;

    // Stability drift
    // AoH2-style Stability drift: taxes above 22% rapidly erode happiness & stability!
    const taxPenalty = nation.taxRate > 0.28 ? -3.4 : nation.taxRate > 0.22 ? -1.4 : nation.taxRate <= 0.16 ? 1.8 : 0.6;
    const lawStab = nation.activeLaws.economy === 'tax_feudal' ? -1.5 : 0.4;
    const exhPenalty = nation.warExhaustion > 38 ? -1.4 : 0;
    const infPenalty = nation.inflation > 20 ? -1.1 : 0;
    nation.stability = clamp(Math.round(nation.stability + taxPenalty + lawStab + exhPenalty + infPenalty), 10, 100);

    // Research progress (scaled by Ideology, Focus Tree & Science City Specialization!)
    const uniBonus = 1 + owned.reduce((s, p) => s + p.buildings.university * 0.12 + (p.specialization === 'science' ? 0.18 : 0), 0);
    nation.techProgress += (fin.researchCost * 0.18 + 5) * uniBonus * ideo.researchMult * fMod.researchMult;
    const techNeed = 110 + nation.techLevel * 32;
    if (nation.techProgress >= techNeed) {
      nation.techProgress -= techNeed;
      nation.techLevel++;
      nation.techPoints += 2;
      if (isHumanNation(state, nation.id)) {
        state.newsFeed.unshift({
          turn: state.turn + 1,
          text: `${nation.name}: Teknoloji Seviyesi ${nation.techLevel}’e yükseldi! (+2 Puan)`,
          tone: 'info',
        });
      }
    }

    // Province population, economy (with realistic logistic carrying capacity — NO quadrillion explosion!), unrest & rebellion
    const investBoost = fin.investCost > 0 ? 1 + nation.investRate * 0.14 : 1;
    const mercantileMult = nation.activeLaws.economy === 'tax_mercantile' ? 1.16 : 1;
    const festPopMult = (nation.festivalUntilTurn ?? 0) >= state.turn ? 1.35 : 1.0;
    const prideUnrestMult = nation.unlockedLegacies?.includes('national_pride') ? 0.7 : 1.0;
    for (const p of owned) {
      const geo = byId[p.id];
      const grainMult = geo?.resource === 'grain' ? 1.15 : 1;
      const farmMult = 1 + p.buildings.farm * 0.12;
      const maxPop = Math.max(
        14000,
        (geo?.basePopulation ?? 24000) * (3.2 + p.development * 0.4 + p.buildings.farm * 0.55),
      );
      const maxEco = Math.max(
        600,
        (geo?.baseEconomy ?? 180) * (3.2 + p.development * 0.4 + p.buildings.factory * 0.65),
      );
      const popHeadroom = Math.max(0, 1 - p.population / maxPop);
      const ecoHeadroom = Math.max(0, 1 - p.economy / maxEco);
      const devGrowthMult = Math.max(0.25, 1 - ((p.devastation ?? 0) / 100) * 0.75);
      const specEcoGrowth = p.specialization === 'industry' ? 1.35 : 1.0;

      p.population = Math.min(
        Math.round(maxPop),
        Math.round(
          p.population *
            (1 + 0.0028 * popHeadroom * grainMult * farmMult * festPopMult * devGrowthMult * (1 + nation.tech.population * 0.05)),
        ),
      );
      p.economy = Math.min(
        Math.round(maxEco),
        Math.round(
          p.economy *
            (1 + 0.0022 * ecoHeadroom * investBoost * mercantileMult * specEcoGrowth * devGrowthMult * (1 + nation.tech.economy * 0.05)),
        ),
      );

      // Balanced Unrest & Rebel Uprising (capped globally so Middle East never turns into all rebels!)
      if (p.assimilation < 100 || nation.warExhaustion > 45 || p.unrest > 0) {
        const garrisonSuppress = p.armies >= 400 ? -3.0 : p.armies >= 150 ? -1.4 : 0;
        const unrestDelta =
          (nation.activeLaws.governance === 'gov_tolerant' ? 0.35 : 0.72) *
            (1 - p.buildings.watchtower * 0.28) *
            (nation.stability < 45 ? 1.35 : 1) *
            prideUnrestMult +
          (nation.warExhaustion > 48 ? 0.55 : 0) +
          garrisonSuppress;
        p.unrest = clamp(p.unrest + (p.assimilation < 60 ? unrestDelta : -2.6 + garrisonSuppress), 0, 100);
        if (
          p.unrest >= 100 &&
          p.assimilation < 55 &&
          p.controllerId === nation.id &&
          !p.isCapital &&
          !nation.isRebel &&
          activeRebelCount < 4 &&
          state.turn % 4 === 0
        ) {
          // Real Rebel Uprising (realistic size so owner can suppress them!)
          const rebelArmy = clamp(Math.round(p.population * 0.02), 250, 1800);
          p.population = Math.max(5000, p.population - Math.round(rebelArmy * 0.4));
          const cityName = geo?.nameTr ?? p.id;
          const rebelId = `REB_${p.id.replace(/[^a-zA-Z0-9]/g, '_')}`;
          const wasActiveRebel = Boolean(state.nations[rebelId] && !state.nations[rebelId].eliminated);
          if (!state.nations[rebelId]) {
            state.nations[rebelId] = {
              id: rebelId,
              name: `${cityName} İsyancıları`,
              color: '#be185d',
              ideology: 'İsyan',
              personality: 'defensive',
              capitalId: p.id,
              treasury: 180,
              inflation: 0,
              antiInflationRate: 0,
              loans: 0,
              manpower: Math.max(800, rebelArmy),
              maxManpower: Math.max(1600, rebelArmy * 2),
              warExhaustion: 0,
              aggressiveExpansion: 0,
              techLevel: Math.max(1, nation.techLevel - 1),
              techProgress: 0,
              techPoints: 0,
              tech: { ...nation.tech },
              diplomacyPoints: 3,
              movementPoints: 6,
              stability: 70,
              taxRate: 0.22,
              researchRate: 0.05,
              investRate: 0.05,
              vassalOf: null,
              activeLaws: {
                economy: 'tax_balanced',
                military: 'mil_volunteer',
                governance: 'gov_central',
              },
              advisors: { economy: 0, military: 0, diplomacy: 0 },
              generalRank: 0,
              doctrine: 'infantry',
              leaderName: `${cityName} Komutanı`,
              leaderTitle: 'İsyan Lideri',
              isRebel: true,
              rebelParentId: nation.id,
              eliminated: false,
            };
          } else {
            state.nations[rebelId].eliminated = false;
          }
          if (!wasActiveRebel) activeRebelCount++;
          p.ownerId = rebelId;
          p.controllerId = rebelId;
          p.coreOwnerId = rebelId;
          p.isCapital = true;
          p.assimilation = 100;
          p.unrest = 0;
          p.armies = rebelArmy;
          if (!areAtWar(state, rebelId, nation.id)) {
            declareWar(state, rebelId, nation.id);
          }
          state.newsFeed.unshift({
            turn: state.turn + 1,
            text: `İSYAN & BAĞIMSIZLIK: ${cityName} şehrinde halk ayaklandı (${rebelArmy.toLocaleString('tr-TR')} asker) ve ${nation.name}’ye savaş açtı!`,
            tone: 'war',
          });
        } else if (p.unrest >= 100 && p.controllerId === nation.id) {
          p.economy = Math.max(20, Math.round(p.economy * 0.94));
          p.unrest = 35;
          if (isHumanNation(state, nation.id)) {
            state.newsFeed.unshift({
              turn: state.turn + 1,
              text: `${geo?.nameTr ?? p.id} şehrinde isyan bastırıldı; ekonomi hafif zarar gördü.`,
              tone: 'war',
            });
          }
        }
      } else {
        p.unrest = Math.max(0, p.unrest - 5);
      }
    }
  }

  // 4. ZERO Silent Friendly/Occupied Troop Attrition!
  // Armies NEVER vanish on their own inside friendly territory or while holding ground without being attacked!

  // 5. Advance Date
  state.turn++;
  state.month += state.monthsPerTurn;
  while (state.month > 12) {
    state.month -= 12;
    state.year++;
  }

  // 6. Final Occupation Integrity Sweep & Proactive AI Diplomatic Offers (ALL Human Players!)
  cleanupInvalidOccupations(state);
  const finalIndex = buildNationProvinceIndex(state);
  state.activeEvent = null;

  // Prune expired or invalid incoming offers
  state.incomingOffers = state.incomingOffers.filter((o) => {
    if (o.expiresTurn < state.turn) return false;
    const recipient = o.toNationId ?? state.playerNationId;
    const sender = state.nations[o.fromNationId];
    if (!sender || sender.eliminated) return false;
    if (o.kind === 'peace') {
      return Boolean(o.peaceDeal && state.wars.some((w) => w.id === o.peaceDeal!.warId));
    }
    if (o.kind === 'call_ally') {
      return Boolean(
        o.callAllyEnemyId &&
          !state.nations[o.callAllyEnemyId]?.eliminated &&
          !areAtWar(state, recipient, o.callAllyEnemyId) &&
          getRelation(state, recipient, o.fromNationId).allied,
      );
    }
    if (o.kind === 'alliance') {
      return !areAtWar(state, recipient, o.fromNationId) && !getRelation(state, recipient, o.fromNationId).allied;
    }
    if (o.kind === 'pact') {
      return !areAtWar(state, recipient, o.fromNationId) && getRelation(state, recipient, o.fromNationId).nonAggressionUntilTurn <= state.turn;
    }
    if (o.kind === 'access') {
      return !areAtWar(state, recipient, o.fromNationId) && (getRelation(state, recipient, o.fromNationId).militaryAccessUntilTurn ?? 0) <= state.turn;
    }
    if (o.kind === 'trade_pact') {
      return !areAtWar(state, recipient, o.fromNationId) && (getRelation(state, recipient, o.fromNationId).tradePactUntilTurn ?? 0) < state.turn;
    }
    if (o.kind === 'resource_trade') {
      return !areAtWar(state, recipient, o.fromNationId) && Boolean(o.resourceTrade);
    }
    if (o.kind === 'purchase_province') {
      return (
        !areAtWar(state, recipient, o.fromNationId) &&
        Boolean(o.purchaseProvince && state.provinces[o.purchaseProvince.provId]?.ownerId === recipient)
      );
    }
    return false;
  });

  // Generate smart proactive AI offers for EVERY connected human player (works in Single-Player AND Multiplayer!)
  if (state.turn >= 3) {
    const humanIds = getHumanNationIds(state);
    for (const hId of humanIds) {
      const myQueue = state.incomingOffers.filter((o) => (o.toNationId ?? state.playerNationId) === hId);
      if (myQueue.length >= 3) continue;
      const alreadyOfferedFrom = new Set(myQueue.map((o) => o.fromNationId));

      // A. Wartime Peace Deals: BOTH when AI is WINNING (demands player's occupied cities!) AND when AI is LOSING!
      const hWars = state.wars.filter((w) => w.attackerId === hId || w.defenderId === hId);
      for (const w of hWars) {
        const enemyId = w.attackerId === hId ? w.defenderId : w.attackerId;
        if (isHumanNation(state, enemyId) || alreadyOfferedFrom.has(enemyId)) continue;
        const enemy = state.nations[enemyId];
        if (!enemy || enemy.eliminated) continue;
        const pScore = getWarScoreFor(w, hId);
        const aiScore = -pScore;
        const warTurns = state.turn - w.startedTurn;

        // A1. AI IS WINNING -> Demands occupied cities from the player (NO MORE WHITE PEACE ONLY!)
        const playerCitiesOccupiedByAi = (finalIndex.owned[hId] ?? []).filter(
          (p) => p.controllerId === enemyId,
        );
        if (
          playerCitiesOccupiedByAi.length > 0 &&
          (aiScore >= 14 || (warTurns >= 4 && aiScore >= 8)) &&
          Math.random() < 0.55
        ) {
          const demandedCities: string[] = [];
          let budget = Math.max(10, Math.round(aiScore + 12));
          // Prioritize non-capital border cities first, then capital if crushing victory!
          const sortedOcc = [...playerCitiesOccupiedByAi].sort((a, b) => (a.isCapital ? 1 : 0) - (b.isCapital ? 1 : 0));
          for (const op of sortedOcc) {
            const c = getCityWarScoreCost(state, hId, op.id);
            if (c <= budget || demandedCities.length === 0) {
              demandedCities.push(op.id);
              budget -= c;
            }
          }
          const wantReparations = aiScore >= 25 && budget >= 10;
          const deal: PeaceDealProposal = {
            warId: w.id,
            targetNationId: hId,
            annexProvinceIds: demandedCities,
            demandVassal: false,
            demandReparations: wantReparations,
          };
          const summary = `${enemy.name} zafer şartlarını dayatıyor: ${demandedCities.length} işgal şehrini${wantReparations ? ' + Savaş Tazminatı' : ''} talep ediyor! (Reddetmek: -12 İstikrar, +10 Yorgunluk)`;
          state.incomingOffers.push({
            id: `offer:demand:${enemyId}:${hId}:${state.turn}`,
            fromNationId: enemyId,
            toNationId: hId,
            kind: 'peace',
            isDemand: true,
            createdTurn: state.turn,
            expiresTurn: state.turn + 4,
            summary,
            peaceDeal: deal,
          });
          alreadyOfferedFrom.add(enemyId);
          break;
        }

        // A2. HUMAN IS WINNING (or exhausted stalemate) -> War-weary AI offers peace/concessions!
        if ((pScore >= 20 || (enemy.warExhaustion >= 36 && pScore >= 0) || (warTurns >= 8 && pScore >= 8)) && Math.random() < 0.35) {
          const occupied = (finalIndex.owned[enemyId] ?? []).filter(
            (p) => p.controllerId === hId,
          );
          const offeredCities: string[] = [];
          let budget = Math.max(0, Math.round(pScore + enemy.warExhaustion * 0.35));
          for (const op of occupied) {
            const c = getCityWarScoreCost(state, enemyId, op.id);
            if (c <= budget) {
              offeredCities.push(op.id);
              budget -= c;
            }
          }
          const deal: PeaceDealProposal = {
            warId: w.id,
            targetNationId: enemyId,
            annexProvinceIds: offeredCities,
            demandVassal: false,
            demandReparations: pScore >= 25 && offeredCities.length === 0,
          };
          const summary =
            offeredCities.length > 0
              ? `${enemy.name} barış teklif ediyor: ${offeredCities.length} işgal şehri sana bırakılacak.`
              : deal.demandReparations
                ? `${enemy.name} Savaş Tazminatı ödeyerek barış teklif ediyor.`
                : `${enemy.name} Beyaz Barış teklif ediyor.`;
          state.incomingOffers.push({
            id: `offer:peace:${enemyId}:${hId}:${state.turn}`,
            fromNationId: enemyId,
            toNationId: hId,
            kind: 'peace',
            createdTurn: state.turn,
            expiresTurn: state.turn + 4,
            summary,
            peaceDeal: deal,
          });
          alreadyOfferedFrom.add(enemyId);
          break;
        }
      }

      // B. Friendly / strategically aligned AI proactively proposes Alliance or NAP!
      const updatedCount = state.incomingOffers.filter((o) => (o.toNationId ?? state.playerNationId) === hId).length;
      if (updatedCount < 3 && state.turn % 3 === 0 && Math.random() < 0.45) {
        const candidates = Object.values(state.nations).filter(
          (n) =>
            !n.eliminated &&
            !isHumanNation(state, n.id) &&
            !alreadyOfferedFrom.has(n.id) &&
            !areAtWar(state, hId, n.id),
        );
        for (const cand of candidates) {
          const rel = getRelation(state, hId, cand.id);
          if (rel.score < 15) continue;
          if (!rel.allied) {
            const allyEval = evaluateAllianceOffer(state, hId, cand.id);
            if (allyEval.canPropose && allyEval.willAccept && allyEval.score >= 8) {
              state.incomingOffers.push({
                id: `offer:ally:${cand.id}:${hId}:${state.turn}`,
                fromNationId: cand.id,
                toNationId: hId,
                kind: 'alliance',
                createdTurn: state.turn,
                expiresTurn: state.turn + 5,
                summary: `${cand.name} ortak çıkarlar doğrultusunda seninle İTTİFAK kurmak istiyor.`,
              });
              break;
            }
          }
          if (rel.nonAggressionUntilTurn <= state.turn) {
            const pactEval = evaluatePactOffer(state, hId, cand.id);
            if (pactEval.canPropose && pactEval.willAccept && pactEval.score >= 8) {
              state.incomingOffers.push({
                id: `offer:pact:${cand.id}:${hId}:${state.turn}`,
                fromNationId: cand.id,
                toNationId: hId,
                kind: 'pact',
                createdTurn: state.turn,
                expiresTurn: state.turn + 5,
                summary: `${cand.name} 20 turluk Saldırmazlık Paktı imzalamayı teklif ediyor.`,
              });
              break;
            }
          }
        }
      }
    }
  }

  if (state.newsFeed.length > 40) state.newsFeed.length = 40;
  state.lastBattles = battles;
  tickExpansionSystems(state);
  pruneNeutralRelations(state);

  // Record live Player Ledger data point for LedgerModal interactive charts!
  const pl = state.nations[state.playerNationId];
  if (pl && !pl.eliminated) {
    const pFin = calculateNationFinances(state, pl.id, finalIndex);
    const pProvs = (finalIndex.owned[pl.id] ?? []).length;
    const pArmies = finalIndex.armies[pl.id] ?? 0;
    state.playerLedger = state.playerLedger ?? [];
    state.playerLedger.push({
      turn: state.turn,
      year: state.year,
      treasury: Math.round(pl.treasury),
      netIncome: Math.round(pFin.netIncome),
      population: Math.round(pFin.totalPopulation),
      armies: Math.round(pArmies),
      provinces: pProvs,
      inflation: Number(pl.inflation.toFixed(1)),
    });
    if (state.playerLedger.length > 360) state.playerLedger.shift();
  }

  // World Conquest Victory Check: 100% of all land provinces owned by player (or their vassals)!
  if (!state.victoryAchieved) {
    const pid = state.playerNationId;
    const allConquered = Object.values(state.provinces).every(
      (p) => p.isSea || p.ownerId === pid || state.nations[p.ownerId]?.vassalOf === pid,
    );
    if (allConquered) {
      state.victoryAchieved = true;
      state.newsFeed.unshift({
        turn: state.turn,
        text: `👑 DÜNYA İMPARATORLUĞU: ${state.nations[pid]?.name ?? pid} tüm dünyayı fethetti!`,
        tone: 'event',
      });
    }
  }

  // Record Delta-Compressed Timelapse Frame EVERY SINGLE TURN (border shifts + army movements!)
  const changes: Record<string, string> = {};
  for (const p of Object.values(state.provinces)) {
    if (p.isSea) continue;
    const cur = p.controllerId || p.ownerId;
    if (prevHistoryOwners[p.id] !== cur) {
      changes[p.id] = cur;
      prevHistoryOwners[p.id] = cur;
    }
  }
  const moves: [number, number, number, number, string, number?][] = [];
  if (visualEvents.length > 0) {
    const prio = (k: TurnVisualEvent['kind']) =>
      k === 'nuke' ? 0 : k === 'capture' ? 1 : k === 'battle' || k === 'mid_battle' ? 2 : 3;
    const sorted = [...visualEvents].sort(
      (a, b) => prio(a.kind) - prio(b.kind) || b.troops - a.troops,
    );
    const maxMoves = Math.min(28, sorted.length);
    for (let i = 0; i < maxMoves; i++) {
      const ev = sorted[i];
      const kindCode =
        ev.kind === 'nuke'
          ? 3
          : ev.kind === 'capture'
            ? 2
            : ev.kind === 'battle' || ev.kind === 'mid_battle'
              ? 1
              : 0;
      moves.push([
        Math.round(ev.fromX),
        Math.round(ev.fromY),
        Math.round(ev.toX),
        Math.round(ev.toY),
        ev.color,
        kindCode,
      ]);
    }
  }
  state.historyDeltas = state.historyDeltas ?? [];
  state.historyDeltas.push({
    turn: state.turn,
    year: state.year,
    changes,
    ...(moves.length > 0 ? { moves } : {}),
  });
  // Keep up to 6,000 turns (~300 KB total in IndexedDB) without ever losing campaign history!
  if (state.historyDeltas.length > 6000) {
    const dropped = state.historyDeltas.shift();
    if (dropped && state.historyInitialOwners) {
      for (const pid of Object.keys(dropped.changes)) {
        state.historyInitialOwners[pid] = dropped.changes[pid];
      }
      state.historyInitialTurn = dropped.turn;
      state.historyInitialYear = dropped.year;
    }
  }

  return { visualEvents, battles };
}

/** Find nearest invisible ocean waypoint when clicking open water during Move mode */
export function findNearestSeaZone(wx: number, wy: number): ProvinceGeometry | null {
  const { provinces } = getWorldMap();
  let best: ProvinceGeometry | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < provinces.length; i++) {
    const g = provinces[i];
    if (!g.isSea) continue;
    const d = Math.hypot(g.center[0] - wx, g.center[1] - wy);
    if (d < bestDist) {
      bestDist = d;
      best = g;
    }
  }
  return best;
}

/** AoH3 Nuclear Bomb Production: requires Tech Lv. 8+ & at least 1 Nuclear Reactor */
export function buildNuclearBomb(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, message: 'Devlet bulunamadı.' };
  if (nation.techLevel < 8) return { ok: false, message: 'Nükleer Bomba için Teknoloji Sv. 8 gerekli!' };
  const hasReactor = getNationProvinces(state, nationId).some((p) => (p.buildings.reactor ?? 0) >= 1);
  if (!hasReactor) return { ok: false, message: 'Önce bir şehrine Nükleer Reaktör inşa etmelisin!' };
  const resSum = getNationResourceSummary(state, nationId);
  const treatyMult = (state.activeCouncilEffects ?? []).some((e) => e.kind === 'nuclear_treaty') ? 1.65 : 1.0;
  const cost = Math.round(3500 * getInflationMultiplier(nation) * resSum.nukeCostMult * treatyMult);
  if (nation.treasury < cost) return { ok: false, message: `Nükleer Bomba üretimi için ${cost.toLocaleString('tr-TR')} Altın gerekli.` };
  nation.treasury -= cost;
  nation.nukes = (nation.nukes ?? 0) + 1;
  return { ok: true, message: `Nükleer Bomba üretildi! (Stok: ${nation.nukes})` };
}

/** AoH3 Nuclear Strike: devastates enemy province, triggers mushroom-cloud animation & +35 AE */
export function launchNuke(
  state: ImperiumGameState,
  attackerId: string,
  targetProvId: string,
): { ok: boolean; message: string; visualEvent?: TurnVisualEvent } {
  const attacker = state.nations[attackerId];
  const target = state.provinces[targetProvId];
  const { byId } = getWorldMap();
  const geo = byId[targetProvId];
  if (!attacker || !target || !geo || target.isSea) {
    return { ok: false, message: 'Geçersiz nükleer hedef.' };
  }
  if ((attacker.nukes ?? 0) < 1) {
    return { ok: false, message: 'Stokunda Nükleer Bomba yok! (Devlet > Nükleer)' };
  }
  const enemyId = target.controllerId;
  if (enemyId === attackerId || !areAtWar(state, attackerId, enemyId)) {
    return { ok: false, message: 'Nükleer bomba yalnızca savaş halinde olduğun düşman şehirlerine atılabilir!' };
  }

  attacker.nukes = (attacker.nukes ?? 1) - 1;
  const armyLost = Math.round(target.armies * 0.85);
  target.armies = Math.max(0, target.armies - armyLost);
  target.population = Math.max(1000, Math.round(target.population * 0.35));
  target.economy = Math.max(20, Math.round(target.economy * 0.35));
  target.buildings.fort = 0;
  target.buildings.factory = Math.max(0, target.buildings.factory - 1);
  target.devastation = clamp((target.devastation ?? 0) + 80, 0, 100);
  const victimNation = state.nations[enemyId];
  if (victimNation) {
    victimNation.nukedByIds = Array.from(new Set([...(victimNation.nukedByIds ?? []), attackerId]));
  }
  attacker.aggressiveExpansion = clamp(attacker.aggressiveExpansion + 35, 0, 100);

  const war = findWarBetween(state, attackerId, enemyId);
  if (war) {
    if (war.attackerId === attackerId) war.attackerScore = clamp(war.attackerScore + 12, -100, 100);
    else war.attackerScore = clamp(war.attackerScore - 12, -100, 100);
  }

  state.newsFeed.unshift({
    turn: state.turn,
    text: `☢ NÜKLEER SALDIRI: ${attacker.name}, ${geo.nameTr} şehrini atom bombasıyla vurdu! (${armyLost.toLocaleString('tr-TR')} asker yok oldu!)`,
    tone: 'war',
  });

  const capGeo = byId[attacker.capitalId] ?? geo;
  const visualEvent: TurnVisualEvent = {
    kind: 'nuke',
    fromX: capGeo.center[0],
    fromY: capGeo.center[1],
    toX: geo.center[0],
    toY: geo.center[1],
    color: '#facc15',
    troops: armyLost,
    provinceName: geo.nameTr,
  };

  return {
    ok: true,
    message: `☢ ${geo.nameTr} nükleer bomba ile vuruldu! (-${armyLost.toLocaleString('tr-TR')} düşman askeri, +35 AE)`,
    visualEvent,
  };
}

/** Plunder an occupied enemy city for instant war loot */
export function plunderProvince(
  state: ImperiumGameState,
  nationId: string,
  provId: string,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  const prov = state.provinces[provId];
  if (!nation || !prov || prov.controllerId !== nationId || prov.ownerId === nationId) {
    return { ok: false, message: 'Yalnızca işgal ettiğin düşman şehirlerini yağmalayabilirsin.' };
  }
  if (prov.economy < 60) return { ok: false, message: 'Bu şehirde yağmalanacak ekonomik değer kalmadı.' };
  const loot = Math.round(clamp(prov.economy * 1.4, 250, 2200));
  nation.treasury += loot;
  prov.economy = Math.max(30, Math.round(prov.economy * 0.65));
  prov.unrest = clamp(prov.unrest + 25, 0, 100);
  prov.devastation = clamp((prov.devastation ?? 0) + 24, 0, 100);
  return { ok: true, message: `Şehir yağmalandı: +${loot.toLocaleString('tr-TR')} Altın savaş ganimeti!` };
}

/** Scorched Earth: burn own city infrastructure before retreating */
export function scorchedEarthProvince(
  state: ImperiumGameState,
  nationId: string,
  provId: string,
): { ok: boolean; message: string } {
  const prov = state.provinces[provId];
  if (!prov || prov.ownerId !== nationId || prov.controllerId !== nationId) {
    return { ok: false, message: 'Yalnızca kendi şehrinde Yakıp Yıkma uygulayabilirsin.' };
  }
  if (prov.economy < 50) return { ok: false, message: 'Şehir zaten harap durumda.' };
  prov.economy = Math.max(25, Math.round(prov.economy * 0.6));
  prov.population = Math.max(2000, Math.round(prov.population * 0.85));
  prov.buildings.farm = 0;
  prov.buildings.factory = 0;
  prov.devastation = clamp((prov.devastation ?? 0) + 36, 0, 100);
  return { ok: true, message: 'Yakıp Yıkma uygulandı: düşman buradan ganimet ve ikmal alamayacak!' };
}

/** Release a non-capital owned province as a loyal puppet vassal nation */
export function releaseVassalFromProvince(
  state: ImperiumGameState,
  nationId: string,
  provId: string,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  const prov = state.provinces[provId];
  const { byId } = getWorldMap();
  const geo = byId[provId];
  if (!nation || !prov || !geo || prov.ownerId !== nationId || prov.controllerId !== nationId) {
    return { ok: false, message: 'Yalnızca kendi şehrinden vasal bırakabilirsin.' };
  }
  if (prov.isCapital) return { ok: false, message: 'Başkentinden vasal bırakamazsın!' };
  const vassalId = `VAS_${provId.replace(/[^a-zA-Z0-9]/g, '_')}`;
  const vassalName = `${geo.nameTr} Beyliği`;
  state.nations[vassalId] = {
    id: vassalId,
    name: vassalName,
    color: '#06b6d4',
    ideology: nation.ideology,
    personality: 'defensive',
    capitalId: provId,
    treasury: 1800,
    inflation: 0,
    antiInflationRate: 0.04,
    loans: 0,
    manpower: 1800,
    maxManpower: 3200,
    warExhaustion: 0,
    aggressiveExpansion: 0,
    techLevel: nation.techLevel,
    techProgress: 0,
    techPoints: 0,
    tech: { ...nation.tech },
    diplomacyPoints: 5,
    movementPoints: 6,
    stability: 80,
    taxRate: 0.2,
    researchRate: 0.1,
    investRate: 0.1,
    vassalOf: nationId,
    activeLaws: { ...nation.activeLaws },
    advisors: { economy: 0, military: 0, diplomacy: 0 },
    generalRank: 0,
    doctrine: 'infantry',
    leaderName: `${geo.nameTr} Valisi`,
    leaderTitle: 'Vasal Lideri',
    nukes: 0,
    allianceBlocId: nation.allianceBlocId ?? null,
    spyTargetIds: [],
    eliminated: false,
  };
  prov.ownerId = vassalId;
  prov.controllerId = vassalId;
  prov.coreOwnerId = vassalId;
  prov.isCapital = true;
  prov.assimilation = 100;
  prov.unrest = 0;
  const rel = getRelation(state, nationId, vassalId);
  rel.score = 65;
  rel.allied = true;
  return { ok: true, message: `${vassalName} sadık bir vasal devlet olarak kuruldu!` };
}

/** AoH3 Spy Network: lift Fog of War across an entire target nation */
export function toggleSpyNetwork(
  state: ImperiumGameState,
  actorId: string,
  targetId: string,
): { ok: boolean; message: string } {
  const actor = state.nations[actorId];
  const target = state.nations[targetId];
  if (!actor || !target || actorId === targetId) return { ok: false, message: 'Geçersiz hedef.' };
  const list = (actor.spyTargetIds = actor.spyTargetIds ?? []);
  if (list.includes(targetId)) {
    actor.spyTargetIds = list.filter((id) => id !== targetId);
    return { ok: true, message: `${target.name} içindeki casusluk ağı geri çekildi.` };
  }
  const cost = Math.round(800 * getInflationMultiplier(actor));
  if (actor.diplomacyPoints < 2) return { ok: false, message: 'Casusluk Ağı için 2 Diplomasi Puanı gerekli.' };
  if (actor.treasury < cost) return { ok: false, message: `Casusluk Ağı için ${cost.toLocaleString('tr-TR')} Altın gerekli.` };
  actor.diplomacyPoints -= 2;
  actor.treasury -= cost;
  list.push(targetId);
  return { ok: true, message: `${target.name} içinde Casusluk Ağı kuruldu! Tüm orduları artık haritada görünüyor.` };
}

/** Create or invite an ally into a multi-nation Alliance Bloc (NATO / BRICS style) */
export function createOrJoinAllianceBloc(
  state: ImperiumGameState,
  actorId: string,
  partnerId: string,
): { ok: boolean; message: string } {
  const actor = state.nations[actorId];
  const partner = state.nations[partnerId];
  if (!actor || !partner || actorId === partnerId) return { ok: false, message: 'Geçersiz devlet.' };
  const rel = getRelation(state, actorId, partnerId);
  if (!rel.allied && rel.score < 20) {
    return { ok: false, message: 'İttifak Bloğuna katmak için müttefik olmalı veya ilişkin +20 üstü olmalı.' };
  }
  state.allianceBlocs = state.allianceBlocs ?? [];
  let bloc = state.allianceBlocs.find((b) => b.id === actor.allianceBlocId);
  if (!bloc) {
    bloc = {
      id: `BLOC_${actorId}_${state.turn}`,
      name: `${actor.name} Paktı`,
      color: actor.color,
      leaderId: actorId,
      memberIds: [actorId],
    };
    state.allianceBlocs.push(bloc);
    actor.allianceBlocId = bloc.id;
  }
  if (!bloc.memberIds.includes(partnerId)) {
    bloc.memberIds.push(partnerId);
    partner.allianceBlocId = bloc.id;
    rel.allied = true;
    state.newsFeed.unshift({
      turn: state.turn,
      text: `İTTİFAK BLOĞU: ${partner.name}, "${bloc.name}" savunma bloğuna katıldı! (${bloc.memberIds.length} üye)`,
      tone: 'peace',
    });
    return { ok: true, message: `${partner.name}, "${bloc.name}" bloğuna katıldı!` };
  }
  return { ok: false, message: `${partner.name} zaten bu ittifak bloğunda.` };
}

/** Great Powers Leaderboard: Top 10 world superpowers ranked by composite score */
export function getGreatPowersRanking(state: ImperiumGameState): {
  nationId: string;
  name: string;
  color: string;
  score: number;
  provinces: number;
  economy: number;
  techLevel: number;
  nukes: number;
}[] {
  const index = buildNationProvinceIndex(state);
  const rows: {
    nationId: string;
    name: string;
    color: string;
    score: number;
    provinces: number;
    economy: number;
    techLevel: number;
    nukes: number;
  }[] = [];

  for (const n of Object.values(state.nations)) {
    if (n.eliminated) continue;
    const owned = index.owned[n.id] ?? [];
    if (owned.length === 0) continue;
    const eco = owned.reduce((s, p) => s + p.economy, 0);
    const pop = owned.reduce((s, p) => s + p.population, 0);
    const army = index.armies[n.id] ?? 0;
    const score = Math.round(
      owned.length * 18 +
        eco * 0.12 +
        pop * 0.0004 +
        n.techLevel * 45 +
        army * 0.06 +
        (n.nukes ?? 0) * 180,
    );
    rows.push({
      nationId: n.id,
      name: n.name,
      color: n.color,
      score,
      provinces: owned.length,
      economy: Math.round(eco),
      techLevel: n.techLevel,
      nukes: n.nukes ?? 0,
    });
  }
  return rows.sort((a, b) => b.score - a.score).slice(0, 12);
}

/** Equal Border Army Distribution: divide ALL controlled troops equally across cities bordering targetNationId! */
export function distributeArmiesToBorder(
  state: ImperiumGameState,
  nationId: string,
  targetNationId: string,
): { ok: boolean; cities: number; message: string } {
  const { byId } = getWorldMap();
  const target = state.nations[targetNationId];
  if (!target) return { ok: false, cities: 0, message: 'Hedef ülke bulunamadı.' };
  const controlled = getControlledProvinces(state, nationId);
  const borderCities = controlled.filter((p) =>
    (byId[p.id]?.neighbors ?? []).some((nid) => {
      const np = state.provinces[nid];
      return np && (np.controllerId === targetNationId || np.ownerId === targetNationId);
    }),
  );
  if (borderCities.length === 0) {
    return { ok: false, cities: 0, message: `${target.name} sınırına değen şehrin yok.` };
  }
  const totalTroops = controlled.reduce((s, p) => s + p.armies, 0);
  if (totalTroops <= 0) {
    return { ok: false, cities: 0, message: 'Dağıtılacak hiç askerin yok.' };
  }
  const targetPerCity = Math.floor(totalTroops / borderCities.length);
  const borderSet = new Set(borderCities.map((c) => c.id));
  const donors = controlled
    .map((p) => ({ id: p.id, surplus: borderSet.has(p.id) ? Math.max(0, p.armies - targetPerCity) : p.armies }))
    .filter((d) => d.surplus > 0);
  const receivers = borderCities
    .map((p) => ({ id: p.id, need: Math.max(0, targetPerCity - p.armies) }))
    .filter((r) => r.need > 0);

  let ordersSent = 0;
  let di = 0;
  for (const rec of receivers) {
    let need = rec.need;
    while (need > 0 && di < donors.length) {
      const donor = donors[di];
      const send = Math.min(need, donor.surplus);
      if (send > 0) {
        const r = queueMarchOrder(state, nationId, donor.id, rec.id, send);
        if (r.ok) ordersSent++;
        donor.surplus -= send;
        need -= send;
      }
      if (donor.surplus <= 0) di++;
    }
  }
  return ordersSent > 0
    ? { ok: true, cities: borderCities.length, message: `Ordular ${target.name} sınırındaki ${borderCities.length} şehre (~${targetPerCity.toLocaleString('tr-TR')}/şehir) eşit olarak sevk edildi!` }
    : { ok: false, cities: borderCities.length, message: 'Ordular zaten sınıra eşit dağılmış durumda.' };
}

/** Gold Sink 1: Build a Mega Project / Wonder */
export function buildMegaProject(
  state: ImperiumGameState,
  nationId: string,
  projectId: string,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  const def = MEGA_PROJECTS.find((p) => p.id === projectId);
  if (!nation || !def) return { ok: false, message: 'Geçersiz proje.' };
  const built = (nation.megaProjects = nation.megaProjects ?? []);
  if (built.includes(projectId)) return { ok: false, message: 'Bu Dev Proje zaten tamamlandı!' };
  const cost = Math.round(def.cost * getInflationMultiplier(nation));
  if (nation.treasury < cost) return { ok: false, message: `${def.name} için ${cost.toLocaleString('tr-TR')} Altın gerekli.` };
  nation.treasury -= cost;
  built.push(projectId);
  if (projectId === 'central_bank') nation.inflation = Math.max(0, nation.inflation - 10);
  if (projectId === 'military_academy') nation.generalRank = Math.min(5, nation.generalRank + 1);
  if (projectId === 'grand_monument') nation.stability = clamp(nation.stability + 15, 10, 100);
  if (projectId === 'space_center') {
    nation.techLevel += 2;
    nation.techPoints += 4;
  }
  return { ok: true, message: `Dev Proje tamamlandı: ${def.name}!` };
}

/** Gold Sink 2: Army Modernization (Tiers 1–5) */
export function upgradeArmyModernization(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, message: 'Devlet bulunamadı.' };
  const cur = nation.armyModernization ?? 0;
  if (cur >= 5) return { ok: false, message: 'Ordu Modernizasyonu maksimum seviyede (Sv.5)!' };
  const cost = Math.round((4500 + cur * 3500) * getInflationMultiplier(nation));
  if (nation.treasury < cost) return { ok: false, message: `Modernizasyon Sv.${cur + 1} için ${cost.toLocaleString('tr-TR')} Altın gerekli.` };
  nation.treasury -= cost;
  nation.armyModernization = cur + 1;
  nation.tech.military += 1;
  return { ok: true, message: `Ordu Modernizasyonu Sv.${cur + 1} tamamlandı! (+1 Askerî Teknoloji)` };
}

/** Gold Sink 3: National Development Campaign (boosts economy & population in ALL cities!) */
export function nationalDevelopmentCampaign(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, message: 'Devlet bulunamadı.' };
  const owned = getNationProvinces(state, nationId);
  const cost = Math.round(Math.max(3000, owned.length * 420) * getInflationMultiplier(nation));
  if (nation.treasury < cost) return { ok: false, message: `Ulusal Kalkınma için ${cost.toLocaleString('tr-TR')} Altın gerekli.` };
  nation.treasury -= cost;
  for (const p of owned) {
    p.economy = Math.round(p.economy * 1.12) + 45;
    p.population = Math.round(p.population * 1.04) + 800;
    p.unrest = Math.max(0, p.unrest - 10);
  }
  nation.stability = clamp(nation.stability + 6, 10, 100);
  return { ok: true, message: `Ulusal Kalkınma Kampanyası tamamlandı (${owned.length} şehir gelişti)!` };
}

/** Gold Sink 4: Send Large Economic Aid to an Ally / Vassal */
export function sendEconomicAid(
  state: ImperiumGameState,
  actorId: string,
  targetId: string,
  amount = 2500,
): { ok: boolean; message: string } {
  const actor = state.nations[actorId];
  const target = state.nations[targetId];
  if (!actor || !target || actorId === targetId) return { ok: false, message: 'Geçersiz devlet.' };
  if (actor.treasury < amount) return { ok: false, message: `Ekonomik yardım için ${amount.toLocaleString('tr-TR')} Altın gerekli.` };
  actor.treasury -= amount;
  target.treasury += amount;
  const rel = getRelation(state, actorId, targetId);
  rel.score = clamp(rel.score + 22, -100, 100);
  return { ok: true, message: `${target.name} devletine ${amount.toLocaleString('tr-TR')} Altın ekonomik yardım gönderildi (+22 İlişki)!` };
}

/** Bulk Tech Point Allocation (+10 or distribute ALL evenly across all 5 branches!) */
export function allocateTechBulk(
  state: ImperiumGameState,
  nationId: string,
  mode: keyof TechAllocation | 'balanced',
  count = 10,
): { ok: boolean; spent: number; message: string } {
  const nation = state.nations[nationId];
  if (!nation || nation.techPoints <= 0) {
    return { ok: false, spent: 0, message: 'Harcanacak teknoloji puanın yok.' };
  }
  if (mode === 'balanced') {
    const branches: (keyof TechAllocation)[] = ['military', 'economy', 'taxation', 'population', 'administration'];
    const total = nation.techPoints;
    let idx = 0;
    while (nation.techPoints > 0) {
      nation.tech[branches[idx % branches.length]] += 1;
      nation.techPoints -= 1;
      idx++;
    }
    return { ok: true, spent: total, message: `${total} teknoloji puanı tüm dallara dengeli dağıtıldı!` };
  }
  const spend = Math.min(nation.techPoints, Math.max(1, count));
  nation.tech[mode] += spend;
  nation.techPoints -= spend;
  return { ok: true, spent: spend, message: `${spend} teknoloji puanı eklendi!` };
}

