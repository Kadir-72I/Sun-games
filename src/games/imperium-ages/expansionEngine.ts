import { clamp } from '../../engine/math';
import { getLeaderInfo } from './leaders';
import {
  BUILDINGS,
  CHAIN_FOLLOWUP_EVENTS,
  CITY_SPECIALIZATIONS,
  deterministicNationColor,
  ECONOMIC_CYCLE_META,
  formatNationNameForIdeology,
  HISTORICAL_EVENTS,
  IDEOLOGIES,
  inferIdeologyId,
  NATIONAL_FOCUSES,
  RESOURCE_META,
} from './scenarios';
import type {
  AiAggression,
  BuildingId,
  CitySpecialization,
  CouncilResolutionKind,
  CustomScenarioDef,
  DifficultyLevel,
  EconomicCycle,
  FocusId,
  IdeologyId,
  ImperiumGameState,
  MassBuildScope,
  NationState,
  ProvinceState,
  ResourceType,
  SpyOperationKind,
} from './types';
import { getWorldMap } from './worldMap';

export function getNationIdeologyId(nation: NationState): IdeologyId {
  return nation.ideologyId ?? inferIdeologyId(nation.ideology);
}

export function getNationIdeology(nation: NationState) {
  return IDEOLOGIES[getNationIdeologyId(nation)];
}

export interface FocusModifiers {
  taxMult: number;
  combatBonus: number;
  recruitCostMult: number;
  upkeepMult: number;
  tradeMult: number;
  diploGain: number;
  spySuccessBonus: number;
  researchMult: number;
  treasuryCapBonus: number;
  vassalTributeMult: number;
  resourcePenaltyScale: number;
  purchaseDiscount: number;
  councilDoubleVote: boolean;
  manpowerCapMult: number;
}

export function getFocusModifiers(nation: NationState): FocusModifiers {
  const f = nation.unlockedFocuses ?? [];
  const has = (id: FocusId) => f.includes(id);
  return {
    taxMult: (has('eco_industrialization') ? 1.12 : 1.0) * (has('eco_golden_prosperity') ? 1.2 : 1.0),
    combatBonus: (has('conq_blitzkrieg') ? 0.1 : 0) + (has('conq_imperial_hegemony') ? 0.15 : 0),
    recruitCostMult: has('conq_mobilization') ? 0.88 : 1.0,
    upkeepMult: has('conq_iron_fortress') ? 0.85 : 1.0,
    tradeMult: has('eco_resource_boom') ? 1.25 : 1.0,
    diploGain: has('dip_foreign_corps') ? 1.5 : 0,
    spySuccessBonus: has('dip_shadow_agency') ? 0.25 : 0,
    researchMult: has('dip_world_order') ? 1.25 : 1.0,
    treasuryCapBonus: has('eco_central_treasury') ? 1.35 : 1.0,
    vassalTributeMult: has('dip_puppet_doctrine') ? 1.4 : 1.0,
    resourcePenaltyScale: has('eco_resource_boom') ? 0.5 : 1.0,
    purchaseDiscount: has('dip_puppet_doctrine') ? 0.8 : 1.0,
    councilDoubleVote: has('dip_world_order'),
    manpowerCapMult: has('conq_mobilization') ? 1.25 : 1.0,
  };
}

/** Change nation ideology/regime with dynamic country name & leader title transformation! */
export function changeNationIdeology(
  state: ImperiumGameState,
  nationId: string,
  newIdeologyId: IdeologyId,
  free = false,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  const def = IDEOLOGIES[newIdeologyId];
  if (!nation || !def) return { ok: false, message: 'Geçersiz rejim.' };
  const currentId = getNationIdeologyId(nation);
  if (currentId === newIdeologyId) {
    return { ok: false, message: `Ülke zaten ${def.name} rejimiyle yönetiliyor.` };
  }
  if (!free && nation.lastIdeologyChangeTurn && state.turn - nation.lastIdeologyChangeTurn < 8) {
    const wait = 8 - (state.turn - nation.lastIdeologyChangeTurn);
    return { ok: false, message: `Yeni bir rejim devrimi için ${wait} tur beklemelisin.` };
  }
  const infMult = 1 + (nation.inflation ?? 0) * 0.015;
  const cost = free ? 0 : Math.round(def.changeCost * infMult);
  if (nation.treasury < cost) {
    return { ok: false, message: `Rejim değişimi için ${cost.toLocaleString('tr-TR')} Altın gerekli.` };
  }
  nation.treasury -= cost;
  if (!nation.baseName) nation.baseName = nation.name;
  nation.ideologyId = newIdeologyId;
  nation.ideology = def.name;
  nation.name = formatNationNameForIdeology(nation.baseName, newIdeologyId);
  nation.leaderTitle = def.leaderTitle;
  nation.lastIdeologyChangeTurn = state.turn;
  if (!free) {
    nation.stability = clamp(nation.stability - 6, 15, 100);
  }
  state.newsFeed.unshift({
    turn: state.turn,
    text: `🏛️ REJİM DEĞİŞİMİ: ${nation.name} resmen ${def.name} yönetimine geçti!`,
    tone: 'event',
  });
  return { ok: true, message: `${nation.name} kuruldu! Yeni rejim: ${def.name}` };
}

/** Unlock a National Focus Tree node */
export function unlockNationalFocus(
  state: ImperiumGameState,
  nationId: string,
  focusId: FocusId,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  const def = NATIONAL_FOCUSES.find((x) => x.id === focusId);
  if (!nation || !def) return { ok: false, message: 'Geçersiz ulusal odak.' };
  nation.unlockedFocuses = nation.unlockedFocuses ?? [];
  if (nation.unlockedFocuses.includes(focusId)) {
    return { ok: false, message: 'Bu ulusal odak zaten tamamlandı.' };
  }
  if (def.requires && !nation.unlockedFocuses.includes(def.requires)) {
    const reqDef = NATIONAL_FOCUSES.find((x) => x.id === def.requires);
    return { ok: false, message: `Önce "${reqDef?.name ?? def.requires}" odağını açmalısın.` };
  }
  const infMult = 1 + (nation.inflation ?? 0) * 0.015;
  const goldCost = Math.round(def.costGold * infMult);
  const legacyPts = nation.legacyPoints ?? 0;
  if (nation.treasury < goldCost) {
    return { ok: false, message: `Yetersiz Hazine (${goldCost.toLocaleString('tr-TR')} Altın gerekli).` };
  }
  if (legacyPts < def.costLegacy) {
    return { ok: false, message: `Yetersiz Miras Puanı (${def.costLegacy} gerekli, sende ${legacyPts}).` };
  }

  nation.treasury -= goldCost;
  nation.legacyPoints = legacyPts - def.costLegacy;
  nation.unlockedFocuses.push(focusId);

  // Instant milestone rewards
  if (focusId === 'conq_imperial_hegemony') {
    nation.nukes = (nation.nukes ?? 0) + 1;
    nation.generalRank = Math.min(5, nation.generalRank + 1);
  } else if (focusId === 'eco_central_treasury') {
    nation.inflation = Math.max(0, Number((nation.inflation - 5).toFixed(1)));
  } else if (focusId === 'eco_golden_prosperity') {
    for (const p of Object.values(state.provinces)) {
      if (!p.isSea && p.ownerId === nationId) p.economy += 150;
    }
  } else if (focusId === 'dip_shadow_agency') {
    nation.counterIntelLevel = Math.min(3, (nation.counterIntelLevel ?? 0) + 1);
  } else if (focusId === 'dip_world_order') {
    nation.techLevel += 2;
    nation.techPoints += 4;
  }

  state.newsFeed.unshift({
    turn: state.turn,
    text: `⭐ ULUSAL ODAK: ${nation.name}, "${def.name}" vizyonunu tamamladı!`,
    tone: 'event',
  });
  return { ok: true, message: `Ulusal Odak açıldı: ${def.name}!` };
}

export interface NationResourceSummary {
  owned: Record<ResourceType, number>;
  imported: Record<ResourceType, number>;
  exported: Record<ResourceType, number>;
  effective: Record<ResourceType, number>;
  isBlockaded: boolean;
  recruitCostMult: number;
  combatMult: number;
  nukeCostMult: number;
  popGrowthMult: number;
}

function createEmptyResourceMap(): Record<ResourceType, number> {
  return {
    grain: 0,
    iron: 0,
    gold: 0,
    oil: 0,
    silk: 0,
    timber: 0,
    uranium: 0,
  };
}

function finalizeResourceSummary(
  nation: NationState | undefined,
  owned: Record<ResourceType, number>,
  imported: Record<ResourceType, number>,
  exported: Record<ResourceType, number>,
  isBlockaded: boolean,
): NationResourceSummary {
  const effective = createEmptyResourceMap();
  for (const k of Object.keys(owned) as ResourceType[]) {
    effective[k] = Math.max(0, owned[k] + imported[k] - exported[k]);
  }

  const fMod = nation ? getFocusModifiers(nation) : null;
  const pScale = fMod?.resourcePenaltyScale ?? 1.0;

  // Fluid Strategic Balance: missing Iron/Oil raises recruit cost slightly & lowers combat slightly
  let recruitPenalty = 0;
  let combatPenalty = 0;
  if (effective.iron === 0) {
    recruitPenalty += 0.12 * pScale;
    combatPenalty += 0.04 * pScale;
  }
  if (effective.oil === 0) {
    recruitPenalty += 0.1 * pScale;
    combatPenalty += 0.04 * pScale;
  }
  // Surplus bonuses!
  const ironBonus = effective.iron >= 3 ? 0.04 : 0;
  const oilBonus = effective.oil >= 2 ? 0.04 : 0;
  const nukeCostMult = effective.uranium > 0 ? 0.65 : 1 + 0.85 * pScale;
  const popGrowthMult = effective.grain >= 2 ? 1.12 : effective.grain === 0 ? 0.94 : 1.0;

  return {
    owned,
    imported,
    exported,
    effective,
    isBlockaded,
    recruitCostMult: Number((1 + recruitPenalty).toFixed(2)),
    combatMult: Number((1 - combatPenalty + ironBonus + oilBonus).toFixed(2)),
    nukeCostMult: Number(nukeCostMult.toFixed(2)),
    popGrowthMult,
  };
}

/** Single-pass O(2,770) grouping of all non-sea provinces by ownerId. */
export function buildProvincesByOwner(state: ImperiumGameState): Map<string, ProvinceState[]> {
  const byOwner = new Map<string, ProvinceState[]>();
  for (const p of Object.values(state.provinces)) {
    if (p.isSea) continue;
    let list = byOwner.get(p.ownerId);
    if (!list) {
      list = [];
      byOwner.set(p.ownerId, list);
    }
    list.push(p);
  }
  return byOwner;
}

/** Single-pass O(2,770 + T + N) computation of NationResourceSummary for every nation. */
export function buildAllNationResourceSummaries(
  state: ImperiumGameState,
): Map<string, NationResourceSummary> {
  const { byId } = getWorldMap();
  const ownedByNation = new Map<string, Record<ResourceType, number>>();
  const importedByNation = new Map<string, Record<ResourceType, number>>();
  const exportedByNation = new Map<string, Record<ResourceType, number>>();

  const nationIds = Object.keys(state.nations);
  for (let i = 0; i < nationIds.length; i++) {
    const nid = nationIds[i];
    ownedByNation.set(nid, createEmptyResourceMap());
    importedByNation.set(nid, createEmptyResourceMap());
    exportedByNation.set(nid, createEmptyResourceMap());
  }

  for (const p of Object.values(state.provinces)) {
    if (p.isSea || p.ownerId !== p.controllerId) continue;
    const res = byId[p.id]?.resource;
    if (!res) continue;
    let owned = ownedByNation.get(p.ownerId);
    if (!owned) {
      owned = createEmptyResourceMap();
      ownedByNation.set(p.ownerId, owned);
    }
    if (res in owned) owned[res]++;
  }

  const blockadedSet = new Set<string>();
  const blockades = state.activeBlockades ?? [];
  for (let i = 0; i < blockades.length; i++) {
    blockadedSet.add(blockades[i].targetId);
  }

  const trades = state.resourceTrades ?? [];
  for (let i = 0; i < trades.length; i++) {
    const deal = trades[i];
    if (deal.untilTurn <= state.turn) continue;
    if (!blockadedSet.has(deal.buyerId)) {
      const imp = importedByNation.get(deal.buyerId);
      if (imp && deal.resource in imp) imp[deal.resource]++;
    }
    if (deal.sellerId !== deal.buyerId) {
      const exp = exportedByNation.get(deal.sellerId);
      if (exp && deal.resource in exp) exp[deal.resource]++;
    }
  }

  const result = new Map<string, NationResourceSummary>();
  for (let i = 0; i < nationIds.length; i++) {
    const nid = nationIds[i];
    const owned = ownedByNation.get(nid) ?? createEmptyResourceMap();
    const imported = importedByNation.get(nid) ?? createEmptyResourceMap();
    const exported = exportedByNation.get(nid) ?? createEmptyResourceMap();
    result.set(
      nid,
      finalizeResourceSummary(
        state.nations[nid],
        owned,
        imported,
        exported,
        blockadedSet.has(nid),
      ),
    );
  }
  return result;
}

/** Strategic Resources inventory & balanced gameplay impact (never hard-locks, rewards trade & conquest!) */
export function getNationResourceSummary(
  state: ImperiumGameState,
  nationId: string,
): NationResourceSummary {
  const { byId } = getWorldMap();
  const owned = createEmptyResourceMap();
  const imported = createEmptyResourceMap();
  const exported = createEmptyResourceMap();

  for (const p of Object.values(state.provinces)) {
    if (p.isSea || p.ownerId !== nationId || p.controllerId !== nationId) continue;
    const res = byId[p.id]?.resource;
    if (res && res in owned) owned[res]++;
  }

  const isBlockaded = (state.activeBlockades ?? []).some((b) => b.targetId === nationId);

  for (const deal of state.resourceTrades ?? []) {
    if (deal.untilTurn <= state.turn) continue;
    if (deal.buyerId === nationId && !isBlockaded) {
      imported[deal.resource]++;
    } else if (deal.sellerId === nationId) {
      exported[deal.resource]++;
    }
  }

  return finalizeResourceSummary(state.nations[nationId], owned, imported, exported, isBlockaded);
}

/** Propose a 20-turn Strategic Resource Import deal with another nation */
export function proposeResourceTrade(
  state: ImperiumGameState,
  buyerId: string,
  sellerId: string,
  resource: ResourceType,
): { ok: boolean; message: string } {
  const buyer = state.nations[buyerId];
  const seller = state.nations[sellerId];
  if (!buyer || !seller || seller.eliminated || buyerId === sellerId) {
    return { ok: false, message: 'Geçersiz ticaret ortağı.' };
  }
  const atWar = state.wars.some(
    (w) =>
      (w.attackerId === buyerId && w.defenderId === sellerId) ||
      (w.attackerId === sellerId && w.defenderId === buyerId),
  );
  if (atWar) return { ok: false, message: 'Savaşta olduğun ülkeden kaynak ithal edemezsin.' };

  const relKey = buyerId < sellerId ? `${buyerId}|${sellerId}` : `${sellerId}|${buyerId}`;
  const rel = state.relations[relKey];
  if (rel?.embargoBy?.includes(sellerId) || rel?.embargoBy?.includes(buyerId)) {
    return { ok: false, message: 'Ambargo varken kaynak ticareti yapılamaz.' };
  }
  if ((rel?.score ?? 0) < -30) {
    return { ok: false, message: `${seller.name} ilişkiler kötü olduğu için satış yapmıyor (İlişki -30’dan yüksek olmalı).` };
  }

  const sellerRes = getNationResourceSummary(state, sellerId);
  if (sellerRes.effective[resource] < 1) {
    return { ok: false, message: `${seller.name} elinde ihraç edilecek ${RESOURCE_META[resource].name} fazlası yok.` };
  }

  state.resourceTrades = state.resourceTrades ?? [];
  const existing = state.resourceTrades.find(
    (t) => t.buyerId === buyerId && t.sellerId === sellerId && t.resource === resource && t.untilTurn > state.turn,
  );
  if (existing) {
    return { ok: false, message: `Bu ülkeden zaten ${RESOURCE_META[resource].name} ithal ediyorsun.` };
  }

  const price = RESOURCE_META[resource].tradePrice;
  if (buyer.treasury < price * 2) {
    return { ok: false, message: `İlk peşinat için en az ${price * 2} Altın gerekli.` };
  }

  // Human-to-Human Resource Trade Offer in Multiplayer!
  const isTargetHuman =
    sellerId !== buyerId &&
    ((state.humanNationIds?.includes(sellerId) ?? false) || sellerId === state.playerNationId);
  if (isTargetHuman) {
    state.incomingOffers = state.incomingOffers.filter(
      (o) => !(o.kind === 'resource_trade' && o.fromNationId === buyerId && o.toNationId === sellerId),
    );
    state.incomingOffers.push({
      id: `offer:rtrade:${buyerId}:${sellerId}:${resource}:${state.turn}`,
      fromNationId: buyerId,
      toNationId: sellerId,
      kind: 'resource_trade',
      createdTurn: state.turn,
      expiresTurn: state.turn + 5,
      summary: `${buyer.name} (Oyuncu) senden 20 turluk ${RESOURCE_META[resource].name} ithalatı talep ediyor (+${price} Altın/tur).`,
      resourceTrade: { resource, goldPerTurn: price },
    });
    return {
      ok: true,
      message: `${seller.name} (Oyuncu) devletine ${RESOURCE_META[resource].name} ticaret teklifi gönderildi!`,
    };
  }

  buyer.treasury -= price;
  seller.treasury += price;

  state.resourceTrades.push({
    id: `rtrade:${sellerId}:${buyerId}:${resource}:${state.turn}`,
    sellerId,
    buyerId,
    resource,
    goldPerTurn: price,
    untilTurn: state.turn + 20,
  });

  state.relations[relKey] = rel ?? {
    score: 0,
    allied: false,
    nonAggressionUntilTurn: 0,
    truceUntilTurn: 0,
  };
  state.relations[relKey].score = clamp(state.relations[relKey].score + 8, -100, 100);

  state.newsFeed.unshift({
    turn: state.turn,
    text: `📦 KAYNAK TİCARETİ: ${buyer.name}, ${seller.name}’den 20 turluk ${RESOURCE_META[resource].name} ithalatı başlattı (${price} Altın/tur).`,
    tone: 'peace',
  });
  return {
    ok: true,
    message: `${seller.name} ile 20 turluk ${RESOURCE_META[resource].name} ithalat anlaşması imzalandı!`,
  };
}

/** Toggle Naval Blockade against an active war enemy with coastal provinces */
export function toggleNavalBlockade(
  state: ImperiumGameState,
  attackerId: string,
  targetId: string,
): { ok: boolean; active: boolean; message: string } {
  const attacker = state.nations[attackerId];
  const target = state.nations[targetId];
  if (!attacker || !target || target.eliminated) {
    return { ok: false, active: false, message: 'Geçersiz hedef.' };
  }
  state.activeBlockades = state.activeBlockades ?? [];
  const existingIdx = state.activeBlockades.findIndex(
    (b) => b.attackerId === attackerId && b.targetId === targetId,
  );
  if (existingIdx !== -1) {
    state.activeBlockades.splice(existingIdx, 1);
    return { ok: true, active: false, message: `${target.name} üzerindeki deniz ablukası kaldırıldı.` };
  }

  const atWar = state.wars.some(
    (w) =>
      (w.attackerId === attackerId && w.defenderId === targetId) ||
      (w.attackerId === targetId && w.defenderId === attackerId),
  );
  if (!atWar) {
    return { ok: false, active: false, message: 'Deniz ablukası sadece savaş halindeki düşmanlara uygulanabilir!' };
  }

  const { byId } = getWorldMap();
  const myPorts = Object.values(state.provinces).filter(
    (p) => !p.isSea && p.controllerId === attackerId && (byId[p.id]?.seaNeighbors.length ?? 0) > 0,
  );
  const myPortLv = myPorts.reduce((s, p) => s + (p.buildings.port ?? 0), 0);
  if (myPorts.length === 0 || myPortLv < 1) {
    return { ok: false, active: false, message: 'Deniz ablukası için en az 1 kıyı şehrinde Liman (Sv.1+) inşa etmelisin!' };
  }

  const targetCoast = Object.values(state.provinces).some(
    (p) => !p.isSea && p.ownerId === targetId && (byId[p.id]?.seaNeighbors.length ?? 0) > 0,
  );
  if (!targetCoast) {
    return { ok: false, active: false, message: `${target.name} denize kıyısı olmayan bir kara devleti.` };
  }

  const cost = 450;
  if (attacker.treasury < cost) {
    return { ok: false, active: false, message: `Abluka filosu konuşlandırmak için ${cost} Altın gerekli.` };
  }
  attacker.treasury -= cost;

  state.activeBlockades.push({ attackerId, targetId, startedTurn: state.turn });
  state.newsFeed.unshift({
    turn: state.turn,
    text: `⚓ DENİZ ABLUKASI: ${attacker.name} donanması ${target.name} limanlarını ablukaya aldı (-%22 gelir & kaynak kesintisi)!`,
    tone: 'war',
  });
  return { ok: true, active: true, message: `${target.name} limanları Deniz Ablukası altına alındı!` };
}

/** Alaska-style Province Purchase Evaluation */
export function evaluateProvincePurchase(
  state: ImperiumGameState,
  buyerId: string,
  sellerId: string,
  provId: string,
): { canBuy: boolean; willAccept: boolean; price: number; reason: string } {
  const buyer = state.nations[buyerId];
  const seller = state.nations[sellerId];
  const prov = state.provinces[provId];
  const { byId } = getWorldMap();
  if (!buyer || !seller || !prov || prov.isSea || prov.ownerId !== sellerId || prov.controllerId !== sellerId) {
    return { canBuy: false, willAccept: false, price: 0, reason: 'Geçersiz şehir.' };
  }
  if (prov.isCapital) {
    return { canBuy: false, willAccept: false, price: 0, reason: 'Başkent şehirleri parayla satın alınamaz.' };
  }
  const sellerCities = Object.values(state.provinces).filter((p) => !p.isSea && p.ownerId === sellerId);
  if (sellerCities.length <= 1) {
    return { canBuy: false, willAccept: false, price: 0, reason: 'Tek şehirli devlet son toprağını satmaz.' };
  }
  const atWar = state.wars.some(
    (w) =>
      (w.attackerId === buyerId && w.defenderId === sellerId) ||
      (w.attackerId === sellerId && w.defenderId === buyerId),
  );
  if (atWar) {
    return { canBuy: false, willAccept: false, price: 0, reason: 'Savaş halindeyken toprak satın alınamaz.' };
  }

  const fMod = getFocusModifiers(buyer);
  const popPricePart = Math.round(Math.pow(Math.max(1, prov.population / 1000), 0.55) * 28);
  const rawPrice = Math.round(
    (1600 + prov.economy * 4.5 + prov.development * 400 + popPricePart) * fMod.purchaseDiscount,
  );
  const price = Math.max(1800, rawPrice);

  const relKey = buyerId < sellerId ? `${buyerId}|${sellerId}` : `${sellerId}|${buyerId}`;
  const rel = state.relations[relKey];
  const relScore = rel?.score ?? 0;

  // Higher willingness if good relations, seller needs cash, has loans, or is vassal/puppet
  let score = relScore * 0.65;
  if (seller.vassalOf === buyerId || seller.puppetOf === buyerId) score += 60;
  if (rel?.allied) score += 28;
  if (seller.treasury < 1500) score += 26;
  if (seller.loans > 0) score += seller.loans * 15;
  if (sellerCities.length >= 12) score += 14;
  if (byId[provId]?.resource === 'gold' || byId[provId]?.resource === 'oil' || byId[provId]?.resource === 'uranium') {
    score -= 18;
  }

  const willAccept = score >= 18;
  const reason = willAccept
    ? `${seller.name} bu teklifi kabul etmeye sıcak bakıyor (${price.toLocaleString('tr-TR')} Altın).`
    : `${seller.name} satmaya isteksiz — ilişkiyi güçlendir veya müttefik ol (Skor: ${Math.round(score)}/18).`;

  return { canBuy: true, willAccept, price, reason };
}

/** Purchase a province peacefully from another country (Alaska model!) */
export function purchaseProvince(
  state: ImperiumGameState,
  buyerId: string,
  sellerId: string,
  provId: string,
): { ok: boolean; message: string } {
  const buyer = state.nations[buyerId];
  const seller = state.nations[sellerId];
  const prov = state.provinces[provId];
  const { byId } = getWorldMap();
  const ev = evaluateProvincePurchase(state, buyerId, sellerId, provId);
  if (!ev.canBuy || !buyer || !seller || !prov) {
    return { ok: false, message: ev.reason };
  }
  if (buyer.diplomacyPoints < 2) {
    return { ok: false, message: 'Toprak satın alma teklifi için 2 Diplomasi Puanı gerekli.' };
  }
  if (buyer.treasury < ev.price) {
    return { ok: false, message: `Yetersiz Hazine (${ev.price.toLocaleString('tr-TR')} Altın gerekli).` };
  }
  buyer.diplomacyPoints -= 2;

  // Human-to-Human Province Purchase Offer in Multiplayer!
  const isTargetHuman =
    sellerId !== buyerId &&
    ((state.humanNationIds?.includes(sellerId) ?? false) || sellerId === state.playerNationId);
  if (isTargetHuman) {
    const cityName = byId[provId]?.nameTr ?? provId;
    state.incomingOffers = state.incomingOffers.filter(
      (o) => !(o.kind === 'purchase_province' && o.fromNationId === buyerId && o.toNationId === sellerId),
    );
    state.incomingOffers.push({
      id: `offer:buyprov:${buyerId}:${sellerId}:${provId}:${state.turn}`,
      fromNationId: buyerId,
      toNationId: sellerId,
      kind: 'purchase_province',
      createdTurn: state.turn,
      expiresTurn: state.turn + 5,
      summary: `${buyer.name} (Oyuncu), ${cityName} şehrini ${ev.price.toLocaleString('tr-TR')} Altın karşılığında satın almak istiyor.`,
      purchaseProvince: { provId, price: ev.price },
    });
    return {
      ok: true,
      message: `${seller.name} (Oyuncu) devletine ${cityName} için satın alma teklifi gönderildi!`,
    };
  }

  if (!ev.willAccept) {
    return { ok: false, message: `${seller.name} teklifi reddetti! (${ev.reason})` };
  }

  buyer.treasury -= ev.price;
  seller.treasury += ev.price;
  // Evacuate seller garrison to seller capital
  if (prov.armies > 0) {
    const cap = state.provinces[seller.capitalId];
    if (cap && cap.controllerId === sellerId) cap.armies += prov.armies;
    prov.armies = 0;
  }
  prov.ownerId = buyerId;
  prov.controllerId = buyerId;
  prov.assimilation = Math.max(55, prov.assimilation);
  prov.unrest = Math.max(0, prov.unrest - 15);

  const cityName = byId[provId]?.nameTr ?? provId;
  state.newsFeed.unshift({
    turn: state.turn,
    text: `🤝 TOPRAK SATIN ALIMI: ${buyer.name}, ${cityName} şehrini ${seller.name}’den ${ev.price.toLocaleString('tr-TR')} Altına satın aldı!`,
    tone: 'peace',
  });
  return { ok: true, message: `${cityName} resmen satın alındı (-${ev.price.toLocaleString('tr-TR')} Altın)!` };
}

/** Convert an existing Vassal into an Ideological Puppet State (higher tribute, matches ideology, joins all wars!) */
export function convertVassalToPuppet(
  state: ImperiumGameState,
  overlordId: string,
  targetId: string,
): { ok: boolean; message: string } {
  const overlord = state.nations[overlordId];
  const target = state.nations[targetId];
  if (!overlord || !target || target.eliminated) {
    return { ok: false, message: 'Geçersiz devlet.' };
  }
  if (target.vassalOf !== overlordId) {
    return { ok: false, message: 'Kukla devlet kurmak için önce bu ülkenin senin vasalın olması gerekir.' };
  }
  if (target.puppetOf === overlordId) {
    return { ok: false, message: `${target.name} zaten senin Kukla Devletin.` };
  }
  const cost = 850;
  if (overlord.treasury < cost || overlord.diplomacyPoints < 2) {
    return { ok: false, message: `Kukla Devlet ilanı için ${cost} Altın ve 2 Diplomasi Puanı gerekli.` };
  }
  overlord.treasury -= cost;
  overlord.diplomacyPoints -= 2;
  target.puppetOf = overlordId;

  const targetIdeology = getNationIdeologyId(overlord);
  if (!target.baseName) target.baseName = target.name;
  target.ideologyId = targetIdeology;
  target.ideology = IDEOLOGIES[targetIdeology].name;
  target.name = formatNationNameForIdeology(target.baseName, targetIdeology);

  const relKey = overlordId < targetId ? `${overlordId}|${targetId}` : `${targetId}|${overlordId}`;
  state.relations[relKey] = state.relations[relKey] ?? {
    score: 50,
    allied: true,
    nonAggressionUntilTurn: state.turn + 50,
    truceUntilTurn: state.turn + 20,
  };
  state.relations[relKey].allied = true;
  state.relations[relKey].score = Math.max(state.relations[relKey].score, 65);

  state.newsFeed.unshift({
    turn: state.turn,
    text: `🎭 KUKLA DEVLET: ${target.name}, ${overlord.name} güdümünde uydu rejime dönüştürüldü!`,
    tone: 'event',
  });
  return { ok: true, message: `${target.name} artık ideolojik Kukla Devletin (+%65 haraç & tam savaş desteği)!` };
}

/** Upgrade Counter-Intelligence Defense Level (0..3) */
export function upgradeCounterIntel(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, message: 'Devlet bulunamadı.' };
  const cur = nation.counterIntelLevel ?? 0;
  if (cur >= 3) return { ok: false, message: 'Karşı-İstihbarat maksimum seviyede (Sv.3).' };
  const cost = Math.round(950 * (cur + 1) * (1 + nation.inflation * 0.015));
  if (nation.treasury < cost) {
    return { ok: false, message: `Karşı-İstihbarat Sv.${cur + 1} için ${cost.toLocaleString('tr-TR')} Altın gerekli.` };
  }
  nation.treasury -= cost;
  nation.counterIntelLevel = cur + 1;
  return {
    ok: true,
    message: `Karşı-İstihbarat Sv.${cur + 1} yükseltildi (Düşman casus başarısı -%${(cur + 1) * 18})!`,
  };
}

/** Execute an Active Espionage Operation against a target where we maintain a Spy Network */
export function executeSpyOperation(
  state: ImperiumGameState,
  actorId: string,
  targetId: string,
  opKind: SpyOperationKind,
): { ok: boolean; succeeded: boolean; message: string } {
  const actor = state.nations[actorId];
  const target = state.nations[targetId];
  if (!actor || !target || target.eliminated || actorId === targetId) {
    return { ok: false, succeeded: false, message: 'Geçersiz istihbarat hedefi.' };
  }
  if (!(actor.spyTargetIds ?? []).includes(targetId)) {
    return { ok: false, succeeded: false, message: 'Önce bu ülkede Casus Ağı kurmalısın!' };
  }

  actor.lastSpyOpTurn = actor.lastSpyOpTurn ?? {};
  const lastTurn = actor.lastSpyOpTurn[targetId] ?? -99;
  if (state.turn - lastTurn < 6) {
    const left = 6 - (state.turn - lastTurn);
    return { ok: false, succeeded: false, message: `Bu ülkede yeni operasyon için ${left} tur soğuma süresi var.` };
  }

  const costMap: Record<SpyOperationKind, number> = {
    steal_tech: 850,
    sabotage: 900,
    spread_ideology: 1050,
    weaken_command: 800,
  };
  const cost = Math.round(costMap[opKind] * (1 + actor.inflation * 0.015));
  if (actor.treasury < cost || actor.diplomacyPoints < 2) {
    return {
      ok: false,
      succeeded: false,
      message: `Operasyon için ${cost.toLocaleString('tr-TR')} Altın ve 2 Diplomasi Puanı gerekli.`,
    };
  }

  actor.treasury -= cost;
  actor.diplomacyPoints -= 2;
  actor.lastSpyOpTurn[targetId] = state.turn;

  const fMod = getFocusModifiers(actor);
  const defLv = target.counterIntelLevel ?? 0;
  const chance = clamp(0.64 + fMod.spySuccessBonus - defLv * 0.18, 0.18, 0.92);
  const succeeded = Math.random() < chance;

  const relKey = actorId < targetId ? `${actorId}|${targetId}` : `${targetId}|${actorId}`;
  state.relations[relKey] = state.relations[relKey] ?? {
    score: 0,
    allied: false,
    nonAggressionUntilTurn: 0,
    truceUntilTurn: 0,
  };

  if (!succeeded) {
    state.relations[relKey].score = clamp(state.relations[relKey].score - 22, -100, 100);
    actor.spyTargetIds = (actor.spyTargetIds ?? []).filter((id) => id !== targetId);
    state.newsFeed.unshift({
      turn: state.turn,
      text: `🕵️ İSTİHBARAT İFŞA: ${target.name} karşı-istihbaratı ${actor.name} ajanlarını yakaladı!`,
      tone: 'event',
    });
    return {
      ok: true,
      succeeded: false,
      message: `Operasyon başarısız oldu! Ajanların ${target.name} karşı-istihbaratına yakalandı ve Casus Ağı çöktü.`,
    };
  }

  if (opKind === 'steal_tech') {
    const ahead = target.techLevel > actor.techLevel;
    if (ahead) {
      actor.techPoints += 1;
      actor.techProgress += 65;
    } else {
      actor.techProgress += 85;
    }
    state.newsFeed.unshift({
      turn: state.turn,
      text: `🕵️ TEKNOLOJİ ÇALINDI: ${actor.name} ajanları ${target.name} araştırma belgelerini sızdırdı!`,
      tone: 'info',
    });
    return {
      ok: true,
      succeeded: true,
      message: ahead
        ? `Başarılı! ${target.name} laboratuvarlarından +1 Teknoloji Puanı ve +65 Araştırma çalındı!`
        : `Başarılı! ${target.name} arşivlerinden +85 Araştırma verisi çalındı!`,
    };
  }

  if (opKind === 'sabotage') {
    const dmgGold = Math.min(1800, Math.round(target.treasury * 0.1));
    target.treasury = Math.max(0, target.treasury - dmgGold);
    const targetCities = Object.values(state.provinces).filter(
      (p) => !p.isSea && p.ownerId === targetId && (p.buildings.factory > 0 || p.buildings.fort > 0),
    );
    let bldgMsg = '';
    if (targetCities.length > 0) {
      const pick = targetCities[Math.floor(Math.random() * targetCities.length)];
      if (pick.buildings.fort > 0) {
        pick.buildings.fort--;
        bldgMsg = ' ve 1 Kale seviyesi imha edildi';
      } else if (pick.buildings.factory > 0) {
        pick.buildings.factory--;
        bldgMsg = ' ve 1 Fabrika sabote edildi';
      }
    }
    state.newsFeed.unshift({
      turn: state.turn,
      text: `💥 SABOTAJ: ${target.name} sanayi tesislerinde gizemli patlamalar yaşandı (-${dmgGold} Altın${bldgMsg})!`,
      tone: 'war',
    });
    return {
      ok: true,
      succeeded: true,
      message: `Sabotaj başarılı! ${target.name} hazinesinden ${dmgGold} Altın hasar${bldgMsg}!`,
    };
  }

  if (opKind === 'spread_ideology') {
    target.stability = clamp(target.stability - 12, 10, 100);
    const cities = Object.values(state.provinces)
      .filter((p) => !p.isSea && p.ownerId === targetId)
      .slice(0, 4);
    for (const c of cities) c.unrest = clamp(c.unrest + 18, 0, 100);

    const myIdeo = getNationIdeologyId(actor);
    if (target.stability <= 36 && getNationIdeologyId(target) !== myIdeo) {
      changeNationIdeology(state, targetId, myIdeo, true);
      return {
        ok: true,
        succeeded: true,
        message: `DARBE BAŞARILI! ${target.name} hükümeti düştü ve ${IDEOLOGIES[myIdeo].name} rejimine geçti!`,
      };
    }
    return {
      ok: true,
      succeeded: true,
      message: `İdeoloji propagandası başarılı! ${target.name} istikrarı -12 düştü (İstikrar ≤36 olursa darbe tetiklenir!).`,
    };
  }

  // weaken_command
  target.commandWeakenedUntilTurn = state.turn + 6;
  state.newsFeed.unshift({
    turn: state.turn,
    text: `🎯 KARARGÂH SIZMASI: ${target.name} genelkurmayında kriz — 6 tur boyunca ordu gücü -%14 düştü!`,
    tone: 'war',
  });
  return {
    ok: true,
    succeeded: true,
    message: `Karargâh sabotajı başarılı! ${target.name} orduları 6 tur boyunca -%14 zayıfladı!`,
  };
}

/** Cast player vote on the active Global Council (UN) Resolution and tally Great Power votes! */
export function voteGlobalCouncil(
  state: ImperiumGameState,
  nationId: string,
  vote: 'for' | 'against' | 'abstain',
): { ok: boolean; passed: boolean; message: string } {
  const session = state.councilSession;
  if (!session || session.resolved) {
    return { ok: false, passed: false, message: 'Aktif Küresel Konsey oylaması yok.' };
  }
  const voter = state.nations[nationId];
  if (!voter) return { ok: false, passed: false, message: 'Devlet bulunamadı.' };

  session.playerVote = vote;
  const weight = getFocusModifiers(voter).councilDoubleVote ? 2 : 1;
  if (vote === 'for') {
    for (let i = 0; i < weight; i++) session.votesFor.push(nationId);
  } else if (vote === 'against') {
    for (let i = 0; i < weight; i++) session.votesAgainst.push(nationId);
  }

  // Gather Top-10 Great Powers AI votes
  const cityCounts = new Map<string, number>();
  for (const p of Object.values(state.provinces)) {
    if (!p.isSea) cityCounts.set(p.ownerId, (cityCounts.get(p.ownerId) ?? 0) + 1);
  }
  const greatPowers = Object.values(state.nations)
    .filter((n) => !n.eliminated && n.id !== nationId && !n.isRebel)
    .sort((a, b) => (cityCounts.get(b.id) ?? 0) - (cityCounts.get(a.id) ?? 0))
    .slice(0, 10);

  for (const gp of greatPowers) {
    let support = 0;
    if (session.kind === 'global_embargo' && session.targetNationId) {
      if (gp.id === session.targetNationId) support = -100;
      else {
        const rk = gp.id < session.targetNationId ? `${gp.id}|${session.targetNationId}` : `${session.targetNationId}|${gp.id}`;
        const rel = state.relations[rk];
        support = rel?.allied ? -50 : 25 - (rel?.score ?? 0) * 0.5;
      }
    } else if (session.kind === 'nuclear_treaty') {
      support = (gp.nukes ?? 0) > 0 ? -20 : 30;
    } else if (session.kind === 'world_peace_year') {
      support = gp.warExhaustion > 15 || gp.personality === 'diplomat' ? 40 : 10;
    } else {
      support = gp.personality === 'mercantile' || getNationIdeologyId(gp) === 'democracy' ? 45 : 12;
    }
    if (support >= 0) session.votesFor.push(gp.id);
    else session.votesAgainst.push(gp.id);
  }

  const passed = session.votesFor.length > session.votesAgainst.length;
  session.resolved = true;
  session.passed = passed;

  if (passed) {
    state.activeCouncilEffects = state.activeCouncilEffects ?? [];
    state.activeCouncilEffects = state.activeCouncilEffects.filter((e) => e.kind !== session.kind);
    const labelMap: Record<CouncilResolutionKind, string> = {
      global_embargo: `Küresel Ambargo (${session.targetNationId ? state.nations[session.targetNationId]?.name ?? '' : ''})`,
      nuclear_treaty: 'Nükleer Sınırlandırma Antlaşması',
      world_peace_year: 'Dünya Barış Yılı',
      free_trade: 'Küresel Serbest Ticaret Paktı',
    };
    state.activeCouncilEffects.push({
      kind: session.kind,
      targetNationId: session.targetNationId,
      untilTurn: state.turn + 15,
      label: labelMap[session.kind],
    });
    state.newsFeed.unshift({
      turn: state.turn,
      text: `🌐 KÜRESEL KONSEY KABUL: "${session.title}" (${session.votesFor.length}-${session.votesAgainst.length}) 15 tur yürürlüğe girdi!`,
      tone: 'event',
    });
  } else {
    state.newsFeed.unshift({
      turn: state.turn,
      text: `🌐 KÜRESEL KONSEY RED: "${session.title}" (${session.votesFor.length}-${session.votesAgainst.length}) reddedildi.`,
      tone: 'info',
    });
  }

  return {
    ok: true,
    passed,
    message: passed
      ? `Karar kabul edildi (${session.votesFor.length} Evet / ${session.votesAgainst.length} Hayır)!`
      : `Karar reddedildi (${session.votesFor.length} Evet / ${session.votesAgainst.length} Hayır).`,
  };
}

/** Per-turn tick for resource trades, blockades, puppet wars, event chains, and Global Council sessions */
export function tickExpansionSystems(state: ImperiumGameState): void {
  // 1. Prune expired resource trades & process gold payments (supports GLOBAL_MARKET deals!)
  if (Array.isArray(state.resourceTrades) && state.resourceTrades.length > 0) {
    state.resourceTrades = state.resourceTrades.filter((deal) => {
      if (deal.untilTurn <= state.turn) return false;
      const buyerIsMarket = deal.buyerId === 'GLOBAL_MARKET';
      const sellerIsMarket = deal.sellerId === 'GLOBAL_MARKET';
      const buyer = buyerIsMarket ? null : state.nations[deal.buyerId];
      const seller = sellerIsMarket ? null : state.nations[deal.sellerId];
      if ((!buyerIsMarket && (!buyer || buyer.eliminated)) || (!sellerIsMarket && (!seller || seller.eliminated))) {
        return false;
      }
      if (!buyerIsMarket && !sellerIsMarket) {
        const atWar = state.wars.some(
          (w) =>
            (w.attackerId === deal.buyerId && w.defenderId === deal.sellerId) ||
            (w.attackerId === deal.sellerId && w.defenderId === deal.buyerId),
        );
        if (atWar) return false;
      }
      if (buyer) {
        const pay = Math.min(Math.max(0, buyer.treasury), deal.goldPerTurn);
        buyer.treasury -= pay;
        if (seller) seller.treasury += pay;
      } else if (seller) {
        seller.treasury += deal.goldPerTurn;
      }
      return true;
    });
  }

  // 1.5. Dynamic Global Commodity Market & Economic Cycle tick
  const warCount = state.wars.length;
  const warDemand = clamp(warCount / 14, 0, 1);
  if (!state.marketMultipliers) {
    state.marketMultipliers = {
      grain: 1.0,
      iron: 1.0,
      gold: 1.0,
      oil: 1.0,
      silk: 1.0,
      timber: 1.0,
      uranium: 1.0,
    };
  }
  const mm = state.marketMultipliers;
  const nudge = (cur: number, target: number) =>
    Number(clamp(cur + (target - cur) * 0.16 + (Math.random() - 0.5) * 0.05, 0.65, 2.0).toFixed(2));
  mm.oil = nudge(mm.oil, 0.95 + warDemand * 0.68);
  mm.iron = nudge(mm.iron, 0.95 + warDemand * 0.58);
  mm.uranium = nudge(mm.uranium, 1.0 + warDemand * 0.75);
  mm.gold = nudge(mm.gold, 1.0 + (state.economicCycle === 'recession' ? 0.3 : 0.05));
  mm.grain = nudge(mm.grain, 0.98 + warDemand * 0.25);
  mm.silk = nudge(mm.silk, state.economicCycle === 'boom' ? 1.25 : 0.92);
  mm.timber = nudge(mm.timber, 0.96 + warDemand * 0.18);

  // Economic Cycle transitions (every ~20 turns)
  if (!state.economicCycle) {
    state.economicCycle = 'stable';
    state.economicCycleUntilTurn = state.turn + 18;
  } else if ((state.economicCycleUntilTurn ?? 0) <= state.turn) {
    const roll = Math.random();
    const nextCycle: EconomicCycle =
      roll < 0.38 ? 'boom' : roll < 0.72 ? 'stable' : 'recession';
    state.economicCycle = nextCycle;
    state.economicCycleUntilTurn = state.turn + 16 + Math.floor(Math.random() * 10);
    const meta = ECONOMIC_CYCLE_META[nextCycle];
    state.newsFeed.unshift({
      turn: state.turn,
      text: `📈 KÜRESEL EKONOMİ: ${meta.name} dönemi başladı!`,
      tone: nextCycle === 'recession' ? 'war' : 'info',
    });
  }

  // Natural peacetime devastation recovery
  for (const p of Object.values(state.provinces)) {
    if (!p.isSea && (p.devastation ?? 0) > 0 && p.controllerId === p.ownerId) {
      p.devastation = Math.max(0, Number(((p.devastation ?? 0) - 2.2).toFixed(1)));
    }
  }

  // 2. Prune naval blockades when war ends
  if (Array.isArray(state.activeBlockades) && state.activeBlockades.length > 0) {
    state.activeBlockades = state.activeBlockades.filter((b) =>
      state.wars.some(
        (w) =>
          (w.attackerId === b.attackerId && w.defenderId === b.targetId) ||
          (w.attackerId === b.targetId && w.defenderId === b.attackerId),
      ),
    );
  }

  // 3. Prune expired Global Council effects & apply World Peace Year
  if (Array.isArray(state.activeCouncilEffects) && state.activeCouncilEffects.length > 0) {
    state.activeCouncilEffects = state.activeCouncilEffects.filter((e) => e.untilTurn > state.turn);
    const hasPeaceYear = state.activeCouncilEffects.some((e) => e.kind === 'world_peace_year');
    if (hasPeaceYear) {
      for (const n of Object.values(state.nations)) {
        if (!n.eliminated) {
          n.warExhaustion = Math.max(0, Number((n.warExhaustion - 2.5).toFixed(1)));
          n.stability = clamp(n.stability + 1, 0, 100);
        }
      }
    }
  }

  // 4. Fire pending follow-up Chain Event OR rare periodic Historical Event (Single-Player only — never locks MP turns!)
  const isMultiplayer = (state.humanNationIds?.length ?? 0) > 1;
  if (isMultiplayer) {
    // In Multiplayer, keep turns fluid & non-blocking: never freeze guests behind a host-only event modal!
    state.activeEvent = null;
    state.pendingChainEvent = null;
  } else if (state.pendingChainEvent && !state.activeEvent && state.turn >= state.pendingChainEvent.triggerTurn) {
    const ev = CHAIN_FOLLOWUP_EVENTS[state.pendingChainEvent.eventId];
    if (ev) state.activeEvent = ev;
    state.pendingChainEvent = null;
  } else if (
    state.turn >= 40 &&
    state.turn % 50 === 0 &&
    Math.random() < 0.65 &&
    !state.activeEvent &&
    !state.pendingChainEvent &&
    !state.nations[state.playerNationId]?.eliminated
  ) {
    const pick = HISTORICAL_EVENTS[Math.floor(Math.random() * HISTORICAL_EVENTS.length)];
    if (pick) state.activeEvent = pick;
  }

  // 5. Auto-expire unresolved council session after deadline
  if (state.councilSession && !state.councilSession.resolved && state.turn >= state.councilSession.expiresTurn) {
    voteGlobalCouncil(state, state.playerNationId, 'abstain');
  }

  // 6. Convene a new Global Council (UN) session every 18 turns starting turn 14
  const lastCouncil = state.lastCouncilTurn ?? 0;
  if (
    state.turn >= 14 &&
    state.turn - lastCouncil >= 18 &&
    (!state.councilSession || state.councilSession.resolved)
  ) {
    state.lastCouncilTurn = state.turn;
    const active = Object.values(state.nations).filter((n) => !n.eliminated && !n.isRebel);
    const topAggressor = [...active].sort((a, b) => b.aggressiveExpansion - a.aggressiveExpansion)[0];
    const anyNukes = active.some((n) => (n.nukes ?? 0) > 0);

    let kind: CouncilResolutionKind = 'free_trade';
    let targetNationId: string | undefined;
    let title = 'Küresel Serbest Ticaret Paktı';
    let description =
      'Kabul edilirse 15 tur boyunca dünyadaki tüm devletlerin ticaret ve vergi verimi +%15 artar.';

    if (topAggressor && topAggressor.aggressiveExpansion >= 36) {
      kind = 'global_embargo';
      targetNationId = topAggressor.id;
      title = `${topAggressor.name}’ye Küresel Ambargo`;
      description = `Yüksek saldırganlık nedeniyle ${topAggressor.name} devletine 15 tur boyunca -%22 gelir yaptırımı oylanıyor.`;
    } else if (anyNukes && Math.random() < 0.55) {
      kind = 'nuclear_treaty';
      title = 'Nükleer Sınırlandırma Antlaşması';
      description = 'Kabul edilirse 15 tur boyunca yeni nükleer bomba üretimi +%65 pahalılaşır ve dünya barışı güçlenir.';
    } else if (state.wars.length >= 3) {
      kind = 'world_peace_year';
      title = 'Dünya Barış ve İstikrar Yılı';
      description = 'Kabul edilirse 15 tur boyunca tüm ülkelerde savaş yorgunluğu hızla azalır ve istikrar yükselir.';
    }

    state.councilSession = {
      id: `council:${state.turn}:${kind}`,
      turn: state.turn,
      expiresTurn: state.turn + 5,
      kind,
      targetNationId,
      title,
      description,
      votesFor: [],
      votesAgainst: [],
      resolved: false,
    };
    state.newsFeed.unshift({
      turn: state.turn,
      text: `🌐 KÜRESEL KONSEY TOPLANDI: "${title}" oylamaya açıldı!`,
      tone: 'event',
    });
  }

  // 7. Gentle AI Espionage (max 1 every 14 turns against player, counter-intel defends!)
  if (state.turn >= 16 && state.turn % 14 === 0) {
    const player = state.nations[state.playerNationId];
    if (player && !player.eliminated) {
      const rival = Object.values(state.nations).find(
        (n) =>
          !n.eliminated &&
          !n.isRebel &&
          n.id !== player.id &&
          state.wars.some(
            (w) =>
              (w.attackerId === n.id && w.defenderId === player.id) ||
              (w.attackerId === player.id && w.defenderId === n.id),
          ),
      );
      if (rival && rival.treasury > 1800) {
        const defChance = 0.35 + (player.counterIntelLevel ?? 0) * 0.2;
        if (Math.random() < defChance) {
          state.newsFeed.unshift({
            turn: state.turn,
            text: `🛡️ KARŞI-İSTİHBARAT: ${rival.name} casuslarının sabotaj girişimi önlendi!`,
            tone: 'info',
          });
        } else {
          const loss = Math.min(900, Math.round(player.treasury * 0.05));
          player.treasury = Math.max(0, player.treasury - loss);
          state.newsFeed.unshift({
            turn: state.turn,
            text: `🕵️ DÜŞMAN SABOTAJI: ${rival.name} ajanları hazineye ${loss} Altın zarar verdi (Karşı-İstihbaratı güçlendir!).`,
            tone: 'war',
          });
        }
      }
    }
  }
}

/** Build a playable ImperiumGameState from a Custom Scenario created in the Scenario Editor! */
export function createCustomCampaign(
  def: CustomScenarioDef,
  chosenNationId?: string,
  difficulty: DifficultyLevel = 'normal',
  aiAggression: AiAggression = 'high',
): ImperiumGameState {
  const { provinces: geoList, byId } = getWorldMap();
  const nations: Record<string, NationState> = {};
  const provinces: Record<string, ProvinceState> = {};

  // Build provinces per custom owner
  const citiesByNation: Record<string, string[]> = {};
  for (const g of geoList) {
    if (g.isSea) {
      provinces[g.id] = {
        id: g.id,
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
    const ownerId = def.provinceOwners[g.id] && def.nations[def.provinceOwners[g.id]]
      ? def.provinceOwners[g.id]
      : g.countryId;
    citiesByNation[ownerId] = citiesByNation[ownerId] ?? [];
    citiesByNation[ownerId].push(g.id);
  }

  for (const [nid, cids] of Object.entries(citiesByNation)) {
    const customNat = def.nations[nid];
    const capId =
      customNat?.capitalId && cids.includes(customNat.capitalId) ? customNat.capitalId : cids[0];
    const name = customNat?.name ?? byId[capId]?.countryNameTr ?? nid;
    const ideoId: IdeologyId = customNat?.ideologyId ?? 'republic';
    const ideoDef = IDEOLOGIES[ideoId];
    const leader = getLeaderInfo('2026', nid, name);

    let totalPop = 0;
    for (const cid of cids) {
      const geo = byId[cid];
      const isCap = cid === capId;
      const pop = Math.round(geo.basePopulation * (isCap ? 1.4 : 1));
      totalPop += pop;
      provinces[cid] = {
        id: cid,
        ownerId: nid,
        controllerId: nid,
        coreOwnerId: nid,
        population: pop,
        economy: Math.round(geo.baseEconomy * (isCap ? 1.4 : 1)),
        development: isCap ? 3 : 1,
        assimilation: 100,
        unrest: 0,
        armies: 0,
        buildings: {
          farm: isCap ? 1 : 0,
          factory: isCap ? 1 : 0,
          fort: 0,
          watchtower: 0,
          university: 0,
          port: isCap && geo.seaNeighbors.length > 0 ? 1 : 0,
          reactor: 0,
        },
        isCapital: isCap,
      };
    }

    const maxMp = clamp(Math.round(Math.pow(Math.max(40_000, totalPop) / 1000, 0.56) * 58), 2200, 110_000);
    if (provinces[capId]) {
      provinces[capId].armies = clamp(Math.round(maxMp * 0.08), 250, 2400);
    }
    nations[nid] = {
      id: nid,
      name,
      baseName: name,
      color: customNat?.color ?? deterministicNationColor(nid),
      ideology: ideoDef.name,
      ideologyId: ideoId,
      personality: 'expansionist',
      capitalId: capId,
      treasury: 2200,
      inflation: 1.5,
      antiInflationRate: 0.05,
      loans: 0,
      manpower: Math.round(maxMp * 0.6),
      maxManpower: maxMp,
      warExhaustion: 0,
      aggressiveExpansion: 0,
      techLevel: def.year >= 2000 ? 5 : def.year >= 1900 ? 3 : 1,
      techProgress: 0,
      techPoints: 2,
      tech: { economy: 1, military: 1, taxation: 1, population: 1, administration: 1 },
      diplomacyPoints: 7,
      movementPoints: 6,
      stability: 82,
      taxRate: 0.24,
      researchRate: 0.12,
      investRate: 0.1,
      vassalOf: null,
      activeLaws: { economy: 'tax_balanced', military: 'mil_volunteer', governance: 'gov_central' },
      advisors: { economy: 0, military: 0, diplomacy: 0 },
      generalRank: 0,
      doctrine: 'balanced',
      leaderName: customNat?.leaderName || leader.name,
      leaderTitle: ideoDef.leaderTitle,
      leaderPhotoUrl: leader.photoUrl,
      nukes: 0,
      allianceBlocId: null,
      spyTargetIds: [],
      unlockedFocuses: [],
      counterIntelLevel: 0,
      eliminated: false,
    };
  }

  const playerNationId =
    chosenNationId && nations[chosenNationId] ? chosenNationId : Object.keys(nations)[0];

  const initialHistoryOwners: Record<string, string> = {};
  for (const p of Object.values(provinces)) {
    if (!p.isSea) initialHistoryOwners[p.id] = p.controllerId || p.ownerId;
  }

  return {
    scenarioId: 'custom',
    customScenarioId: def.id,
    customScenarioName: def.name,
    difficulty,
    aiAggression,
    turn: 1,
    year: def.year,
    month: 1,
    monthsPerTurn: def.monthsPerTurn,
    playerNationId,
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
        text: `🗺️ ÖZEL SENARYO: "${def.name}" başladı! ${nations[playerNationId]?.name ?? ''} sahnede.`,
        tone: 'info',
      },
    ],
    activeEvent: null,
    formedNations: [],
    lastBattles: [],
    historyInitialTurn: 1,
    historyInitialYear: def.year,
    historyInitialOwners: initialHistoryOwners,
    historyDeltas: [],
    victoryAchieved: false,
  };
}

/** Dynamic Global Commodity Market price (fluctuates with global wars & economic cycle!) */
export function getDynamicResourcePrice(state: ImperiumGameState, resource: ResourceType): number {
  const base = RESOURCE_META[resource]?.tradePrice ?? 160;
  const mult = state.marketMultipliers?.[resource] ?? 1.0;
  return Math.round(base * mult);
}

/** Buy or Sell Strategic Resources directly on the Dynamic Global Market (12-turn contract) */
export function tradeGlobalMarket(
  state: ImperiumGameState,
  nationId: string,
  resource: ResourceType,
  side: 'buy' | 'sell',
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  if (!nation || nation.eliminated) return { ok: false, message: 'Devlet bulunamadı.' };
  const price = getDynamicResourcePrice(state, resource);
  const resName = RESOURCE_META[resource].name;
  state.resourceTrades = state.resourceTrades ?? [];

  if (side === 'buy') {
    const buyPrice = Math.round(price * 1.12);
    if (nation.treasury < buyPrice * 2) {
      return { ok: false, message: `Küresel borsadan ${resName} almak için en az ${buyPrice * 2} Altın gerekli.` };
    }
    const existing = state.resourceTrades.filter(
      (t) => t.buyerId === nationId && t.sellerId === 'GLOBAL_MARKET' && t.resource === resource && t.untilTurn > state.turn,
    );
    if (existing.length >= 2) {
      return { ok: false, message: `Küresel borsadan aynı anda en fazla 2 ${resName} sözleşmesi alabilirsin.` };
    }
    nation.treasury -= buyPrice;
    state.resourceTrades.push({
      id: `mkt:buy:${nationId}:${resource}:${state.turn}:${Math.random()}`,
      sellerId: 'GLOBAL_MARKET',
      buyerId: nationId,
      resource,
      goldPerTurn: buyPrice,
      untilTurn: state.turn + 12,
    });
    return {
      ok: true,
      message: `Küresel Borsadan 12 turluk ${resName} tedariki başlatıldı (${buyPrice} Altın/tur)!`,
    };
  }

  // Sell surplus resource on Global Market
  const summary = getNationResourceSummary(state, nationId);
  if (summary.effective[resource] < 1) {
    return { ok: false, message: `Satılacak ${resName} fazlan yok.` };
  }
  const sellPrice = Math.round(price * 0.88);
  nation.treasury += sellPrice;
  state.resourceTrades.push({
    id: `mkt:sell:${nationId}:${resource}:${state.turn}:${Math.random()}`,
    sellerId: nationId,
    buyerId: 'GLOBAL_MARKET',
    resource,
    goldPerTurn: sellPrice,
    untilTurn: state.turn + 12,
  });
  return {
    ok: true,
    message: `Küresel Borsaya 12 turluk ${resName} ihracatı başlatıldı (+${sellPrice} Altın/tur)!`,
  };
}

/** Assign a Strategic City Specialization (Trade / Industry / Fortress / Science) */
export function setCitySpecialization(
  state: ImperiumGameState,
  nationId: string,
  provId: string,
  spec: CitySpecialization,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  const prov = state.provinces[provId];
  const def = CITY_SPECIALIZATIONS[spec];
  if (!nation || !prov || !def || prov.isSea) return { ok: false, message: 'Geçersiz şehir.' };
  if (prov.ownerId !== nationId || prov.controllerId !== nationId) {
    return { ok: false, message: 'Yalnızca kendi kontrolündeki şehirleri uzmanlaştırabilirsin.' };
  }
  if ((prov.specialization ?? 'none') === spec) {
    return { ok: false, message: `Bu şehir zaten ${def.name} rolünde.` };
  }
  const cost = Math.round(def.cost * (1 + nation.inflation * 0.015));
  if (nation.treasury < cost) {
    return { ok: false, message: `${def.name} dönüşümü için ${cost.toLocaleString('tr-TR')} Altın gerekli.` };
  }
  nation.treasury -= cost;
  prov.specialization = spec;
  const cityName = getWorldMap().byId[provId]?.nameTr ?? provId;
  return { ok: true, message: `${cityName} artık "${def.name}" olarak uzmanlaştı!` };
}

/** Rebuild a War-Devastated City immediately */
export function rebuildProvince(
  state: ImperiumGameState,
  nationId: string,
  provId: string,
): { ok: boolean; spent: number; message: string } {
  const nation = state.nations[nationId];
  const prov = state.provinces[provId];
  if (!nation || !prov || prov.isSea || prov.ownerId !== nationId || prov.controllerId !== nationId) {
    return { ok: false, spent: 0, message: 'Şehir senin kontrolünde değil.' };
  }
  const dev = prov.devastation ?? 0;
  if (dev < 1) return { ok: false, spent: 0, message: 'Bu şehirde onarılacak savaş tahribatı yok.' };
  const cost = Math.round((180 + dev * 7.5) * (1 + nation.inflation * 0.015));
  if (nation.treasury < cost) {
    return { ok: false, spent: 0, message: `Yeniden İmar için ${cost.toLocaleString('tr-TR')} Altın gerekli.` };
  }
  nation.treasury -= cost;
  prov.devastation = 0;
  prov.unrest = Math.max(0, prov.unrest - 8);
  const cityName = getWorldMap().byId[provId]?.nameTr ?? provId;
  return { ok: true, spent: cost, message: `${cityName} yeniden imar edildi (-${cost.toLocaleString('tr-TR')} Altın)!` };
}

/** Bulk Rebuild ALL war-devastated cities in one click */
export function bulkRebuildAllProvinces(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; count: number; spent: number; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, count: 0, spent: 0, message: 'Devlet bulunamadı.' };
  const damaged = Object.values(state.provinces)
    .filter((p) => !p.isSea && p.ownerId === nationId && p.controllerId === nationId && (p.devastation ?? 0) >= 2)
    .sort((a, b) => (b.devastation ?? 0) - (a.devastation ?? 0));
  if (damaged.length === 0) {
    return { ok: false, count: 0, spent: 0, message: 'Onarılacak tahrip olmuş şehrin yok.' };
  }
  let count = 0;
  let spent = 0;
  for (const p of damaged) {
    const r = rebuildProvince(state, nationId, p.id);
    if (!r.ok) break;
    count++;
    spent += r.spent;
  }
  return count > 0
    ? {
        ok: true,
        count,
        spent,
        message: `${count} tahrip olmuş şehir toplam ${spent.toLocaleString('tr-TR')} Altınla yeniden imar edildi!`,
      }
    : { ok: false, count: 0, spent: 0, message: 'Yeniden imar için yeterli hazine yok.' };
}

/**
 * Mass Building Construction for ALL 7 building types!
 * Scope: 'all' | 'border' | 'coastal' | 'vs_nation' (all our cities bordering targetNationId!)
 */
export function bulkBuildStructure(
  state: ImperiumGameState,
  nationId: string,
  buildingId: BuildingId,
  scope: MassBuildScope,
  budgetFraction = 0.6,
  targetNationId?: string,
): { ok: boolean; count: number; spent: number; message: string } {
  const nation = state.nations[nationId];
  const def = BUILDINGS[buildingId];
  if (!nation || !def) return { ok: false, count: 0, spent: 0, message: 'Geçersiz bina türü.' };
  if (buildingId === 'reactor' && nation.techLevel < 8) {
    return { ok: false, count: 0, spent: 0, message: 'Nükleer Reaktör için Teknoloji Sv. 8 gerekli!' };
  }

  const { byId } = getWorldMap();
  const infMult = 1 + (nation.inflation ?? 0) * 0.015;
  let candidates = Object.values(state.provinces).filter(
    (p) => !p.isSea && p.ownerId === nationId && p.controllerId === nationId && (p.buildings[buildingId] ?? 0) < 5,
  );

  if (buildingId === 'port' || scope === 'coastal') {
    candidates = candidates.filter((p) => (byId[p.id]?.seaNeighbors.length ?? 0) > 0);
  }
  if (scope === 'border') {
    candidates = candidates.filter((p) =>
      (byId[p.id]?.neighbors ?? []).some((nid) => {
        const np = state.provinces[nid];
        return np && !np.isSea && np.ownerId !== nationId;
      }),
    );
  } else if (scope === 'vs_nation' && targetNationId) {
    candidates = candidates.filter((p) =>
      (byId[p.id]?.neighbors ?? []).some((nid) => {
        const np = state.provinces[nid];
        return np && !np.isSea && (np.ownerId === targetNationId || np.controllerId === targetNationId);
      }),
    );
  }

  if (candidates.length === 0) {
    return { ok: false, count: 0, spent: 0, message: 'Seçilen kapsamda yükseltilebilir uygun şehir yok.' };
  }

  // Lowest building level first, then highest economy/population ROI
  candidates.sort(
    (a, b) =>
      (a.buildings[buildingId] ?? 0) - (b.buildings[buildingId] ?? 0) ||
      b.economy - a.economy ||
      b.population - a.population,
  );

  let budget = Math.floor(Math.max(0, nation.treasury) * clamp(budgetFraction, 0.1, 1.0));
  let count = 0;
  let spent = 0;

  for (const p of candidates) {
    const curLv = p.buildings[buildingId] ?? 0;
    if (curLv >= 5) continue;
    const timberDiscount = byId[p.id]?.resource === 'timber' ? 0.85 : 1.0;
    const cost = Math.round(def.baseCost * (curLv + 1) * timberDiscount * infMult);
    if (cost > budget || cost > nation.treasury) continue;
    nation.treasury -= cost;
    budget -= cost;
    spent += cost;
    p.buildings[buildingId] = curLv + 1;
    count++;
    if (count >= 80) break; // safety cap per single click
  }

  return count > 0
    ? {
        ok: true,
        count,
        spent,
        message: `${count} şehirde topluca ${def.name} inşa edildi/yükseltildi (-${spent.toLocaleString('tr-TR')} Altın)!`,
      }
    : {
        ok: false,
        count: 0,
        spent: 0,
        message: `Seçilen bütçe oranıyla ${def.name} inşası için yeterli altın yok.`,
      };
}

/** Issue Emergency War Bonds for immediate liquidity during wars or fiscal crunch */
export function issueWarBond(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, message: 'Devlet bulunamadı.' };
  if ((nation.warBondUntilTurn ?? 0) > state.turn) {
    return {
      ok: false,
      message: `Aktif Savaş Tahvili zaten yürürlükte (${(nation.warBondUntilTurn ?? 0) - state.turn} tur kaldı).`,
    };
  }
  const ownedCount = Object.values(state.provinces).filter((p) => !p.isSea && p.ownerId === nationId).length;
  const payout = Math.round(clamp(2800 + ownedCount * 220, 2800, 18000));
  nation.treasury += payout;
  nation.inflation = clamp(Number((nation.inflation + 1.8).toFixed(1)), 0, 50);
  nation.warBondUntilTurn = state.turn + 12;
  state.newsFeed.unshift({
    turn: state.turn,
    text: `📜 SAVAŞ TAHVİLİ: ${nation.name} +${payout.toLocaleString('tr-TR')} Altın tahvil fonu topladı!`,
    tone: 'info',
  });
  return {
    ok: true,
    message: `Savaş Tahvili ihraç edildi! +${payout.toLocaleString('tr-TR')} Altın (+%1.8 enflasyon, 12 tur vade).`,
  };
}

/** Toggle Automatic Surplus Investment Fund (prevents accidental gold hoarding inflation!) */
export function toggleAutoInvestSurplus(
  state: ImperiumGameState,
  nationId: string,
): { ok: boolean; active: boolean; message: string } {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, active: false, message: 'Devlet bulunamadı.' };
  nation.autoInvestSurplus = !nation.autoInvestSurplus;
  return {
    ok: true,
    active: nation.autoInvestSurplus,
    message: nation.autoInvestSurplus
      ? 'Otomatik Yatırım Fonu AÇILDI: Hazine enflasyon tavanına yaklaşınca fazla altın otomatik şehirlere ve bilime yatırılacak!'
      : 'Otomatik Yatırım Fonu kapatıldı.',
  };
}
