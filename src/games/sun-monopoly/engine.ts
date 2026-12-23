import { getBoardTiles } from './boards.ts';
import { CARD_BY_ID, CHANCE_CARDS, COMMUNITY_CARDS } from './cards.ts';
import {
  DEFAULT_MONOPOLY_RULES,
  GO_SALARY,
  GO_TO_JAIL_INDEX,
  JAIL_BAIL,
  JAIL_TILE_INDEX,
} from './constants.ts';
import type {
  BoardTile,
  BotPersonality,
  ColorGroupId,
  MonopolyAction,
  MonopolyPlayer,
  MonopolyRules,
  MonopolyState,
  TokenId,
} from './types';

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface PlayerSeed {
  id: string;
  name: string;
  color: string;
  token: TokenId;
  isBot?: boolean;
  personality?: BotPersonality;
}

export function getBoardForState(state: MonopolyState): BoardTile[] {
  return getBoardTiles(state.rules.boardId);
}

export function addLog(
  state: MonopolyState,
  text: string,
  tone: MonopolyState['logs'][number]['tone'] = 'info',
): void {
  state.logs.unshift({ id: state.nextLogId++, text, tone, ts: Date.now() });
  if (state.logs.length > 40) state.logs = state.logs.slice(0, 40);
}

export function pushBubble(state: MonopolyState, playerId: string, text: string, ttlMs = 4200): void {
  if (!text) return;
  const now = Date.now();
  state.bubbles = state.bubbles.filter((b) => b.expiresAt > now && b.playerId !== playerId);
  state.bubbles.push({ playerId, text, expiresAt: now + ttlMs });
}

export function getCurrentPlayer(state: MonopolyState): MonopolyPlayer {
  return state.players[state.turnIndex] ?? state.players[0];
}

export function getPlayerById(state: MonopolyState, id: string): MonopolyPlayer | undefined {
  return state.players.find((p) => p.id === id);
}

export function getGroupTiles(state: MonopolyState, group: ColorGroupId): BoardTile[] {
  return getBoardForState(state).filter((t) => t.kind === 'property' && t.group === group);
}

export function ownsFullColorGroup(
  state: MonopolyState,
  playerId: string,
  group: ColorGroupId,
): boolean {
  const tiles = getGroupTiles(state, group);
  if (tiles.length === 0) return false;
  return tiles.every((t) => state.properties[t.index]?.ownerId === playerId);
}

export function countOwnedStations(state: MonopolyState, playerId: string): number {
  return getBoardForState(state).filter(
    (t) =>
      t.kind === 'station' &&
      state.properties[t.index]?.ownerId === playerId &&
      !state.properties[t.index]?.mortgaged,
  ).length;
}

export function countOwnedUtilities(state: MonopolyState, playerId: string): number {
  return getBoardForState(state).filter(
    (t) =>
      t.kind === 'utility' &&
      state.properties[t.index]?.ownerId === playerId &&
      !state.properties[t.index]?.mortgaged,
  ).length;
}

export function calculateRent(
  state: MonopolyState,
  tileIndex: number,
  diceTotal: number,
  doubleStationRent = false,
): number {
  const board = getBoardForState(state);
  const tile = board[tileIndex];
  const own = state.properties[tileIndex];
  if (!tile || !own || own.mortgaged) return 0;

  if (tile.kind === 'station') {
    const count = Math.max(1, countOwnedStations(state, own.ownerId));
    const base = 25 * Math.pow(2, count - 1); // 25, 50, 100, 200
    return doubleStationRent ? base * 2 : base;
  }

  if (tile.kind === 'utility') {
    const count = countOwnedUtilities(state, own.ownerId);
    const mult = count >= 2 ? 10 : 4;
    return Math.max(1, diceTotal) * mult;
  }

  if (tile.kind === 'property' && tile.rent && tile.group) {
    if (own.houses > 0) {
      return tile.rent[Math.min(5, own.houses)];
    }
    const base = tile.rent[0];
    return ownsFullColorGroup(state, own.ownerId, tile.group) ? base * 2 : base;
  }

  return 0;
}

export function getPlayerNetWorth(state: MonopolyState, playerId: string): number {
  const p = getPlayerById(state, playerId);
  if (!p || p.bankrupt) return 0;
  const board = getBoardForState(state);
  let total = p.cash;
  for (const [idxStr, own] of Object.entries(state.properties)) {
    if (own.ownerId !== playerId) continue;
    const t = board[Number(idxStr)];
    if (!t) continue;
    total += own.mortgaged ? Math.round((t.price ?? 0) * 0.5) : (t.price ?? 0);
    if (own.houses > 0 && t.houseCost) {
      total += own.houses * t.houseCost;
    }
  }
  return total;
}

export function canBuildHouse(
  state: MonopolyState,
  playerId: string,
  tileIndex: number,
): { ok: boolean; reason?: string } {
  const player = getPlayerById(state, playerId);
  const tile = getBoardForState(state)[tileIndex];
  const own = state.properties[tileIndex];
  if (!player || player.bankrupt) return { ok: false, reason: 'Oyuncu aktif değil.' };
  if (!tile || tile.kind !== 'property' || !tile.group || !tile.houseCost) {
    return { ok: false, reason: 'Bu kareye bina dikilemez.' };
  }
  if (!own || own.ownerId !== playerId) return { ok: false, reason: 'Bu tapu senin değil.' };
  if (own.mortgaged) return { ok: false, reason: 'İpotekli arsaya bina dikilemez.' };
  if (!ownsFullColorGroup(state, playerId, tile.group)) {
    return { ok: false, reason: 'Önce bu renk grubunun tüm tapularını almalısın.' };
  }
  if (own.houses >= 5) return { ok: false, reason: 'Bu tapuda zaten otel var!' };

  const groupTiles = getGroupTiles(state, tile.group);
  if (groupTiles.some((gt) => state.properties[gt.index]?.mortgaged)) {
    return { ok: false, reason: 'Aynı grupta ipotekli tapu varken bina dikilemez.' };
  }
  const minHouses = Math.min(...groupTiles.map((gt) => state.properties[gt.index]?.houses ?? 0));
  if (own.houses > minHouses) {
    return { ok: false, reason: 'Eşit dağıtım kuralı: Önce grubun diğer tapularına ev dik.' };
  }
  if (player.cash < tile.houseCost) {
    return { ok: false, reason: `Yetersiz nakit (₺${tile.houseCost} gerekli).` };
  }
  return { ok: true };
}

export function canSellHouse(
  state: MonopolyState,
  playerId: string,
  tileIndex: number,
): { ok: boolean; reason?: string } {
  const tile = getBoardForState(state)[tileIndex];
  const own = state.properties[tileIndex];
  if (!tile || tile.kind !== 'property' || !tile.group || !tile.houseCost) {
    return { ok: false, reason: 'Bu karede satılacak bina yok.' };
  }
  if (!own || own.ownerId !== playerId || own.houses <= 0) {
    return { ok: false, reason: 'Bu tapuda bina yok.' };
  }
  const groupTiles = getGroupTiles(state, tile.group);
  const maxHouses = Math.max(...groupTiles.map((gt) => state.properties[gt.index]?.houses ?? 0));
  if (own.houses < maxHouses) {
    return { ok: false, reason: 'Eşit satış kuralı: Önce en çok binası olan tapudan sat.' };
  }
  return { ok: true };
}

export function canMortgageProperty(
  state: MonopolyState,
  playerId: string,
  tileIndex: number,
): { ok: boolean; reason?: string } {
  const tile = getBoardForState(state)[tileIndex];
  const own = state.properties[tileIndex];
  if (!tile || !own || own.ownerId !== playerId) return { ok: false, reason: 'Bu tapu senin değil.' };
  if (own.mortgaged) return { ok: false, reason: 'Zaten ipotekli.' };
  if (tile.kind === 'property' && tile.group) {
    const groupTiles = getGroupTiles(state, tile.group);
    if (groupTiles.some((gt) => (state.properties[gt.index]?.houses ?? 0) > 0)) {
      return { ok: false, reason: 'İpotek öncesi bu renk grubundaki tüm binaları satmalısın.' };
    }
  }
  return { ok: true };
}

export function createMonopolyMatch(opts: {
  players: PlayerSeed[];
  rules?: Partial<MonopolyRules>;
}): MonopolyState {
  const rules: MonopolyRules = { ...DEFAULT_MONOPOLY_RULES, ...(opts.rules ?? {}) };
  const players: MonopolyPlayer[] = opts.players.slice(0, 6).map((p) => ({
    id: p.id,
    name: p.name.trim().slice(0, 18) || 'Oyuncu',
    color: p.color,
    token: p.token,
    isBot: Boolean(p.isBot),
    personality: p.personality,
    cash: rules.startingCash,
    position: 0,
    inJail: false,
    jailTurns: 0,
    jailFreeCards: 0,
    bankrupt: false,
    doublesStreak: 0,
    stats: {
      rentPaid: 0,
      rentCollected: 0,
      housesBuilt: 0,
      auctionsWon: 0,
      tradesDone: 0,
    },
  }));

  const state: MonopolyState = {
    matchId: `mono_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    rules,
    phase: 'await_roll',
    players,
    turnIndex: 0,
    roundNumber: 1,
    properties: {},
    lastDice: null,
    rolledDouble: false,
    freeParkingPool: 0,
    pendingBuyTile: null,
    debtAmount: 0,
    debtCreditorId: null,
    auction: null,
    trade: null,
    drawnCard: null,
    chanceDeck: shuffle(CHANCE_CARDS.map((c) => c.id)),
    communityDeck: shuffle(COMMUNITY_CARDS.map((c) => c.id)),
    logs: [],
    bubbles: [],
    winnerId: null,
    nextLogId: 1,
    updatedAt: Date.now(),
  };

  if (rules.quickStart) {
    const buyable = getBoardTiles(rules.boardId)
      .filter((t) => t.kind === 'property' || t.kind === 'station' || t.kind === 'utility')
      .map((t) => t.index);
    const pool = shuffle(buyable);
    for (const pl of state.players) {
      for (let i = 0; i < 2; i++) {
        const tileIdx = pool.pop();
        if (tileIdx !== undefined) {
          state.properties[tileIdx] = { ownerId: pl.id, houses: 0, mortgaged: false };
        }
      }
    }
    addLog(state, '⚡ Hızlı Başlangıç: Her oyuncuya 2 rastgele tapu dağıtıldı!', 'good');
  }

  addLog(
    state,
    `SUN MONOPOLY başladı! Tahta: ${rules.boardId === 'world' ? 'Dünya Metropolleri' : 'Türkiye Turu'}`,
    'info',
  );
  return state;
}

function sendToJail(state: MonopolyState, player: MonopolyPlayer): void {
  player.position = JAIL_TILE_INDEX;
  player.inJail = true;
  player.jailTurns = 0;
  player.doublesStreak = 0;
  state.rolledDouble = false;
  state.phase = 'await_end';
  addLog(state, `🔒 ${player.name} hapse gönderildi!`, 'jail');
}

function chargePlayer(
  state: MonopolyState,
  player: MonopolyPlayer,
  amount: number,
  creditorId: string | null,
  reason: string,
  addToFreeParking = false,
): void {
  if (amount <= 0) return;
  if (player.cash >= amount) {
    player.cash -= amount;
    player.stats.rentPaid += creditorId ? amount : 0;
    if (creditorId) {
      const cred = getPlayerById(state, creditorId);
      if (cred) {
        cred.cash += amount;
        cred.stats.rentCollected += amount;
      }
    } else if (addToFreeParking && state.rules.freeParkingPot) {
      state.freeParkingPool += amount;
    }
    addLog(state, `${player.name}, ${reason} için ₺${amount} ödedi.`, 'cash');
    return;
  }

  // Player cannot afford right now -> enter debt phase (can sell houses / mortgage / bankrupt)
  state.debtAmount = amount;
  state.debtCreditorId = creditorId;
  state.phase = 'in_debt';
  addLog(
    state,
    `⚠️ ${player.name}, ₺${amount} (${reason}) ödemek için nakit bulmalı!`,
    'warn',
  );
}

function startAuction(state: MonopolyState, tileIndex: number): void {
  const active = state.players.filter((p) => !p.bankrupt);
  if (active.length === 0) {
    state.phase = 'await_end';
    return;
  }
  const tile = getBoardForState(state)[tileIndex];
  const firstIdx = state.turnIndex % state.players.length;
  const ordered = [
    ...state.players.slice(firstIdx),
    ...state.players.slice(0, firstIdx),
  ]
    .filter((p) => !p.bankrupt)
    .map((p) => p.id);

  state.pendingBuyTile = null;
  state.auction = {
    tileIndex,
    highestBid: 0,
    highestBidderId: null,
    activeBidderIds: ordered,
    currentBidderId: ordered[0],
    startedAt: Date.now(),
  };
  state.phase = 'auction';
  addLog(state, `🔨 ${tile.name} için AÇIK ARTIRMA başladı!`, 'warn');
}

function resolveLanding(
  state: MonopolyState,
  player: MonopolyPlayer,
  diceTotal: number,
  doubleStationRent = false,
): void {
  const board = getBoardForState(state);
  const tile = board[player.position];
  if (!tile) {
    state.phase = 'await_end';
    return;
  }

  if (tile.kind === 'go') {
    if (state.rules.doubleGoSalary) {
      player.cash += GO_SALARY; // Extra +200 on top of passing GO (or landing bonus)
      addLog(state, `🎉 ${player.name} tam Başlangıç'a indi! Ekstra ₺${GO_SALARY} bonus!`, 'good');
    }
    state.phase = 'await_end';
    return;
  }

  if (tile.kind === 'go_to_jail') {
    sendToJail(state, player);
    return;
  }

  if (tile.kind === 'jail') {
    addLog(state, `${player.name} hapis ziyareti yapıyor.`, 'info');
    state.phase = 'await_end';
    return;
  }

  if (tile.kind === 'free_parking') {
    if (state.rules.freeParkingPot && state.freeParkingPool > 0) {
      const bonus = state.freeParkingPool;
      player.cash += bonus;
      state.freeParkingPool = 0;
      addLog(state, `🍀 ${player.name} Ücretsiz Park havuzundan ₺${bonus} kazandı!`, 'good');
    } else {
      addLog(state, `${player.name} Ücretsiz Park'ta dinleniyor.`, 'info');
    }
    state.phase = 'await_end';
    return;
  }

  if (tile.kind === 'tax') {
    chargePlayer(state, player, tile.taxAmount ?? 100, null, tile.name, true);
    if (state.phase !== 'in_debt') state.phase = 'await_end';
    return;
  }

  if (tile.kind === 'chance' || tile.kind === 'community') {
    drawAndApplyCard(state, player, tile.kind, diceTotal);
    return;
  }

  // Buyable property / station / utility
  const ownership = state.properties[tile.index];
  if (!ownership) {
    state.pendingBuyTile = tile.index;
    state.phase = 'await_buy';
    return;
  }

  if (ownership.ownerId === player.id) {
    addLog(state, `${player.name} kendi tapusu ${tile.name} üzerinde.`, 'info');
    state.phase = 'await_end';
    return;
  }

  if (ownership.mortgaged) {
    addLog(state, `${tile.name} ipotekli — kira ödenmedi.`, 'info');
    state.phase = 'await_end';
    return;
  }

  const owner = getPlayerById(state, ownership.ownerId);
  if (!owner || owner.bankrupt) {
    state.phase = 'await_end';
    return;
  }

  const rent = calculateRent(state, tile.index, diceTotal, doubleStationRent);
  chargePlayer(state, player, rent, owner.id, `${tile.name} kirası (${owner.name})`);
  if (state.phase !== 'in_debt') state.phase = 'await_end';
}

function drawAndApplyCard(
  state: MonopolyState,
  player: MonopolyPlayer,
  deckKind: 'chance' | 'community',
  diceTotal: number,
): void {
  const deck = deckKind === 'chance' ? state.chanceDeck : state.communityDeck;
  if (deck.length === 0) {
    const fresh = shuffle((deckKind === 'chance' ? CHANCE_CARDS : COMMUNITY_CARDS).map((c) => c.id));
    deck.push(...fresh);
  }
  const cardId = deck.shift()!;
  deck.push(cardId);
  const card = CARD_BY_ID[cardId];
  if (!card) {
    state.phase = 'await_end';
    return;
  }

  state.drawnCard = { card, playerName: player.name, drawnAt: Date.now() };
  addLog(state, `🃏 ${player.name} (${deckKind === 'chance' ? 'Şans' : 'Kamu'}): ${card.title}`, 'info');

  const eff = card.effect;
  if (eff.kind === 'cash') {
    if (eff.amount >= 0) {
      player.cash += eff.amount;
      addLog(state, `${player.name} ₺${eff.amount} kazandı.`, 'good');
      state.phase = 'await_end';
    } else {
      chargePlayer(state, player, Math.abs(eff.amount), null, card.title, true);
      if (state.phase !== 'in_debt') state.phase = 'await_end';
    }
    return;
  }

  if (eff.kind === 'jail_free_card') {
    player.jailFreeCards += 1;
    state.phase = 'await_end';
    return;
  }

  if (eff.kind === 'go_to_jail') {
    sendToJail(state, player);
    return;
  }

  if (eff.kind === 'move_to') {
    const passedGo = eff.collectGo && eff.tileIndex < player.position;
    player.position = eff.tileIndex;
    if (passedGo || eff.tileIndex === 0) {
      player.cash += GO_SALARY;
      addLog(state, `${player.name} Başlangıç maaşı ₺${GO_SALARY} aldı.`, 'good');
    }
    resolveLanding(state, player, diceTotal);
    return;
  }

  if (eff.kind === 'move_steps') {
    player.position = (player.position + eff.steps + 40) % 40;
    resolveLanding(state, player, diceTotal);
    return;
  }

  if (eff.kind === 'nearest_station') {
    const stations = [5, 15, 25, 35];
    const next = stations.find((s) => s > player.position) ?? stations[0];
    if (next < player.position) {
      player.cash += GO_SALARY;
      addLog(state, `${player.name} Başlangıç'tan geçti: +₺${GO_SALARY}`, 'good');
    }
    player.position = next;
    resolveLanding(state, player, diceTotal, Boolean(eff.doubleRent));
    return;
  }

  if (eff.kind === 'repairs') {
    let total = 0;
    for (const own of Object.values(state.properties)) {
      if (own.ownerId !== player.id) continue;
      if (own.houses === 5) total += eff.perHotel;
      else total += own.houses * eff.perHouse;
    }
    if (total > 0) {
      chargePlayer(state, player, total, null, 'Bina tadilatı', true);
    }
    if (state.phase !== 'in_debt') state.phase = 'await_end';
    return;
  }

  if (eff.kind === 'collect_each') {
    let collected = 0;
    for (const other of state.players) {
      if (other.id === player.id || other.bankrupt) continue;
      const take = Math.min(other.cash, eff.amount);
      other.cash -= take;
      collected += take;
    }
    player.cash += collected;
    addLog(state, `${player.name} diğer oyunculardan toplam ₺${collected} topladı.`, 'good');
    state.phase = 'await_end';
    return;
  }

  if (eff.kind === 'pay_each') {
    const others = state.players.filter((o) => o.id !== player.id && !o.bankrupt);
    const total = others.length * eff.amount;
    if (player.cash >= total) {
      player.cash -= total;
      for (const o of others) o.cash += eff.amount;
      addLog(state, `${player.name} herkese ₺${eff.amount} ödedi.`, 'cash');
      state.phase = 'await_end';
    } else {
      chargePlayer(state, player, total, others[0]?.id ?? null, 'Oyunculara ödeme');
    }
  }
}

function advanceToNextPlayer(state: MonopolyState): void {
  const aliveCount = state.players.filter((p) => !p.bankrupt).length;
  if (aliveCount <= 1) {
    const winner = state.players.find((p) => !p.bankrupt);
    state.winnerId = winner?.id ?? null;
    state.phase = 'game_over';
    if (winner) addLog(state, `🏆 ${winner.name} SUN MONOPOLY ŞAMPİYONU OLDU!`, 'good');
    return;
  }

  const prevIdx = state.turnIndex;
  for (let step = 1; step <= state.players.length; step++) {
    const nextIdx = (prevIdx + step) % state.players.length;
    if (!state.players[nextIdx].bankrupt) {
      if (nextIdx <= prevIdx) state.roundNumber += 1;
      state.turnIndex = nextIdx;
      break;
    }
  }
  state.rolledDouble = false;
  state.pendingBuyTile = null;
  state.debtAmount = 0;
  state.debtCreditorId = null;
  state.phase = 'await_roll';
}

export function applyMonopolyAction(
  state: MonopolyState,
  actorId: string,
  action: MonopolyAction,
): { ok: boolean; error?: string } {
  const current = getCurrentPlayer(state);
  const actor = getPlayerById(state, actorId);
  if (!actor || actor.bankrupt) return { ok: false, error: 'Geçersiz oyuncu.' };

  if (action.type === 'dismiss_card') {
    state.drawnCard = null;
    state.updatedAt = Date.now();
    return { ok: true };
  }

  // Auction bids/passes are answered by `state.auction.currentBidderId`
  if (action.type === 'auction_bid' || action.type === 'auction_pass') {
    if (state.phase !== 'auction' || !state.auction) {
      return { ok: false, error: 'Aktif açık artırma yok.' };
    }
    const auc = state.auction;
    if (auc.currentBidderId !== actorId) {
      return { ok: false, error: 'Teklif sırası sende değil.' };
    }

    if (action.type === 'auction_bid') {
      const bid = Math.round(action.amount);
      if (bid <= auc.highestBid) {
        return { ok: false, error: `Teklif ₺${auc.highestBid} üstünde olmalı.` };
      }
      if (actor.cash < bid) {
        return { ok: false, error: 'Yetersiz nakit.' };
      }
      auc.highestBid = bid;
      auc.highestBidderId = actor.id;
      addLog(state, `🔨 ${actor.name} ₺${bid} teklif verdi!`, 'info');
      const curPos = auc.activeBidderIds.indexOf(actor.id);
      auc.currentBidderId = auc.activeBidderIds[(curPos + 1) % auc.activeBidderIds.length];
      state.updatedAt = Date.now();
      return { ok: true };
    }

    // auction_pass
    const nextActive = auc.activeBidderIds.filter((id) => id !== actor.id);
    if (nextActive.length === 0 || (nextActive.length === 1 && auc.highestBidderId === nextActive[0])) {
      const tile = getBoardForState(state)[auc.tileIndex];
      if (auc.highestBidderId && auc.highestBid > 0) {
        const winner = getPlayerById(state, auc.highestBidderId);
        if (winner) {
          winner.cash -= auc.highestBid;
          winner.stats.auctionsWon += 1;
          state.properties[auc.tileIndex] = { ownerId: winner.id, houses: 0, mortgaged: false };
          addLog(state, `✅ ${winner.name}, ${tile.name} tapusunu ₺${auc.highestBid} ile kazandı!`, 'good');
        }
      } else {
        addLog(state, `${tile.name} açık artırmada satılmadı.`, 'info');
      }
      state.auction = null;
      state.phase = 'await_end';
      state.updatedAt = Date.now();
      return { ok: true };
    }

    const oldIdx = auc.activeBidderIds.indexOf(actor.id);
    auc.activeBidderIds = nextActive;
    auc.currentBidderId = nextActive[oldIdx % nextActive.length];
    state.updatedAt = Date.now();
    return { ok: true };
  }

  // Trade accept/reject answered by trade.toId
  if (action.type === 'accept_trade' || action.type === 'reject_trade') {
    if (!state.trade) return { ok: false, error: 'Aktif takas teklifi yok.' };
    if (state.trade.toId !== actorId) return { ok: false, error: 'Bu teklif sana ait değil.' };
    const tr = state.trade;
    const fromP = getPlayerById(state, tr.fromId);
    const toP = getPlayerById(state, tr.toId);
    if (action.type === 'reject_trade' || !fromP || !toP) {
      addLog(state, `${actor.name} takas teklifini reddetti.`, 'trade');
      state.trade = null;
      state.updatedAt = Date.now();
      return { ok: true };
    }
    if (fromP.cash < tr.giveCash || toP.cash < tr.wantCash) {
      state.trade = null;
      return { ok: false, error: 'Taraflardan birinin nakdi yetersiz.' };
    }
    for (const idx of tr.giveTiles) {
      if (state.properties[idx]?.ownerId !== fromP.id) {
        state.trade = null;
        return { ok: false, error: 'Tapu sahipliği değişmiş.' };
      }
    }
    for (const idx of tr.wantTiles) {
      if (state.properties[idx]?.ownerId !== toP.id) {
        state.trade = null;
        return { ok: false, error: 'Tapu sahipliği değişmiş.' };
      }
    }
    fromP.cash = fromP.cash - tr.giveCash + tr.wantCash;
    toP.cash = toP.cash - tr.wantCash + tr.giveCash;
    fromP.jailFreeCards = Math.max(0, fromP.jailFreeCards - tr.giveJailCards + tr.wantJailCards);
    toP.jailFreeCards = Math.max(0, toP.jailFreeCards - tr.wantJailCards + tr.giveJailCards);
    for (const idx of tr.giveTiles) state.properties[idx].ownerId = toP.id;
    for (const idx of tr.wantTiles) state.properties[idx].ownerId = fromP.id;
    fromP.stats.tradesDone += 1;
    toP.stats.tradesDone += 1;
    addLog(state, `🤝 ${fromP.name} ile ${toP.name} arasında takas tamamlandı!`, 'trade');
    state.trade = null;
    state.updatedAt = Date.now();
    return { ok: true };
  }

  // Property management & trading allowed during player's turn
  if (action.type === 'propose_trade') {
    if (state.trade) return { ok: false, error: 'Önce açık takas teklifi sonuçlanmalı.' };
    const { toId, giveTiles, giveCash, giveJailCards, wantTiles, wantCash, wantJailCards } = action.offer;
    const toP = getPlayerById(state, toId);
    if (!toP || toP.bankrupt || toP.id === actor.id) return { ok: false, error: 'Geçersiz hedef oyuncu.' };
    if (actor.cash < giveCash || toP.cash < wantCash) return { ok: false, error: 'Yetersiz nakit.' };
    state.trade = {
      id: `tr_${Date.now()}`,
      fromId: actor.id,
      toId,
      giveTiles,
      giveCash: Math.max(0, Math.round(giveCash)),
      giveJailCards: Math.max(0, giveJailCards),
      wantTiles,
      wantCash: Math.max(0, Math.round(wantCash)),
      wantJailCards: Math.max(0, wantJailCards),
      createdAt: Date.now(),
    };
    addLog(state, `🤝 ${actor.name}, ${toP.name} oyuncusuna takas teklif etti.`, 'trade');
    state.updatedAt = Date.now();
    return { ok: true };
  }

  if (action.type === 'build_house') {
    const check = canBuildHouse(state, actor.id, action.tileIndex);
    if (!check.ok) return check;
    const tile = getBoardForState(state)[action.tileIndex];
    actor.cash -= tile.houseCost!;
    actor.stats.housesBuilt += 1;
    state.properties[action.tileIndex].houses += 1;
    const lv = state.properties[action.tileIndex].houses;
    addLog(state, `🏗️ ${actor.name}, ${tile.name} üzerine ${lv === 5 ? 'OTEL' : `${lv}. evi`} dikti!`, 'good');
    state.updatedAt = Date.now();
    return { ok: true };
  }

  if (action.type === 'sell_house') {
    const check = canSellHouse(state, actor.id, action.tileIndex);
    if (!check.ok) return check;
    const tile = getBoardForState(state)[action.tileIndex];
    const refund = Math.round((tile.houseCost ?? 0) * 0.5);
    state.properties[action.tileIndex].houses -= 1;
    actor.cash += refund;
    addLog(state, `${actor.name}, ${tile.name} binasını sattı (+₺${refund}).`, 'cash');
    state.updatedAt = Date.now();
    return { ok: true };
  }

  if (action.type === 'mortgage_property') {
    const check = canMortgageProperty(state, actor.id, action.tileIndex);
    if (!check.ok) return check;
    const tile = getBoardForState(state)[action.tileIndex];
    const amount = tile.mortgage ?? Math.round((tile.price ?? 0) * 0.5);
    state.properties[action.tileIndex].mortgaged = true;
    actor.cash += amount;
    addLog(state, `${actor.name}, ${tile.name} tapusunu ipotek etti (+₺${amount}).`, 'cash');
    state.updatedAt = Date.now();
    return { ok: true };
  }

  if (action.type === 'unmortgage_property') {
    const tile = getBoardForState(state)[action.tileIndex];
    const own = state.properties[action.tileIndex];
    if (!tile || !own || own.ownerId !== actor.id || !own.mortgaged) {
      return { ok: false, error: 'Bu tapu ipotekli değil.' };
    }
    const cost = Math.round((tile.mortgage ?? Math.round((tile.price ?? 0) * 0.5)) * 1.1);
    if (actor.cash < cost) return { ok: false, error: `İpotek kaldırmak için ₺${cost} gerekli.` };
    actor.cash -= cost;
    own.mortgaged = false;
    addLog(state, `${actor.name}, ${tile.name} ipoteğini kaldırdı (-₺${cost}).`, 'info');
    state.updatedAt = Date.now();
    return { ok: true };
  }

  // Turn-locked actions below
  if (current.id !== actorId) {
    return { ok: false, error: 'Sıra sende değil.' };
  }

  if (action.type === 'pay_jail_bail') {
    if (!actor.inJail || state.phase !== 'await_roll') return { ok: false, error: 'Hapiste değilsin.' };
    if (actor.cash < JAIL_BAIL) return { ok: false, error: `Kefalet için ₺${JAIL_BAIL} gerekli.` };
    actor.cash -= JAIL_BAIL;
    if (state.rules.freeParkingPot) state.freeParkingPool += JAIL_BAIL;
    actor.inJail = false;
    actor.jailTurns = 0;
    addLog(state, `🔓 ${actor.name} ₺${JAIL_BAIL} kefalet ödeyip hapisten çıktı.`, 'jail');
    state.updatedAt = Date.now();
    return { ok: true };
  }

  if (action.type === 'use_jail_card') {
    if (!actor.inJail || actor.jailFreeCards <= 0 || state.phase !== 'await_roll') {
      return { ok: false, error: 'Kullanılabilir kart yok.' };
    }
    actor.jailFreeCards -= 1;
    actor.inJail = false;
    actor.jailTurns = 0;
    addLog(state, `🃏 ${actor.name} Hapisten Ücretsiz Çık kartını kullandı!`, 'good');
    state.updatedAt = Date.now();
    return { ok: true };
  }

  if (action.type === 'roll_dice') {
    if (state.phase !== 'await_roll') return { ok: false, error: 'Şu an zar atılamaz.' };
    const d1 = action.forcedDice?.[0] ?? 1 + Math.floor(Math.random() * 6);
    const d2 = action.forcedDice?.[1] ?? 1 + Math.floor(Math.random() * 6);
    const total = d1 + d2;
    const isDouble = d1 === d2;
    state.lastDice = [d1, d2];
    state.rolledDouble = isDouble;

    if (actor.inJail) {
      if (isDouble) {
        actor.inJail = false;
        actor.jailTurns = 0;
        addLog(state, `🎲 ${actor.name} çift zar (${d1}-${d2}) atıp hapisten çıktı!`, 'good');
        state.rolledDouble = false; // No extra turn on jail breakout
      } else {
        actor.jailTurns += 1;
        if (actor.jailTurns >= 3) {
          actor.inJail = false;
          actor.jailTurns = 0;
          chargePlayer(state, actor, JAIL_BAIL, null, 'Zorunlu hapis kefaleti', true);
          if ((state.phase as string) === 'in_debt') {
            state.updatedAt = Date.now();
            return { ok: true };
          }
          addLog(state, `🔓 ${actor.name} 3. turda ₺${JAIL_BAIL} ödeyip çıktı.`, 'jail');
        } else {
          addLog(state, `🔒 ${actor.name} (${d1}-${d2}) çift atamadı, hapiste kaldı.`, 'jail');
          state.phase = 'await_end';
          state.updatedAt = Date.now();
          return { ok: true };
        }
      }
    } else if (isDouble) {
      actor.doublesStreak += 1;
      if (actor.doublesStreak >= 3) {
        addLog(state, `🎲 ${actor.name} 3 kez üst üste çift zar attı!`, 'warn');
        sendToJail(state, actor);
        state.updatedAt = Date.now();
        return { ok: true };
      }
    } else {
      actor.doublesStreak = 0;
    }

    const prevPos = actor.position;
    const nextPos = (prevPos + total) % 40;
    actor.position = nextPos;
    const tile = getBoardForState(state)[nextPos];
    addLog(state, `🎲 ${actor.name}: ${d1} + ${d2} = ${total} → ${tile.name}`, 'info');

    if (nextPos < prevPos && nextPos !== 0) {
      actor.cash += GO_SALARY;
      addLog(state, `💵 ${actor.name} Başlangıç'tan geçti: +₺${GO_SALARY}`, 'good');
    } else if (nextPos === 0 && prevPos !== 0) {
      actor.cash += GO_SALARY;
      addLog(state, `💵 ${actor.name} Başlangıç maaşı aldı: +₺${GO_SALARY}`, 'good');
    }

    resolveLanding(state, actor, total);
    state.updatedAt = Date.now();
    return { ok: true };
  }

  if (action.type === 'buy_property') {
    if (state.phase !== 'await_buy' || state.pendingBuyTile === null) {
      return { ok: false, error: 'Satın alınacak tapu yok.' };
    }
    const tile = getBoardForState(state)[state.pendingBuyTile];
    const price = tile.price ?? 0;
    if (actor.cash < price) return { ok: false, error: `Yetersiz nakit (₺${price} gerekli).` };
    actor.cash -= price;
    state.properties[tile.index] = { ownerId: actor.id, houses: 0, mortgaged: false };
    state.pendingBuyTile = null;
    state.phase = 'await_end';
    addLog(state, `🏠 ${actor.name}, ${tile.name} tapusunu ₺${price} ödeyip aldı!`, 'good');
    state.updatedAt = Date.now();
    return { ok: true };
  }

  if (action.type === 'decline_property') {
    if (state.phase !== 'await_buy' || state.pendingBuyTile === null) {
      return { ok: false, error: 'Reddedilecek tapu yok.' };
    }
    startAuction(state, state.pendingBuyTile);
    state.updatedAt = Date.now();
    return { ok: true };
  }

  if (action.type === 'settle_debt') {
    if (state.phase !== 'in_debt') return { ok: false, error: 'Aktif borç yok.' };
    if (actor.cash < state.debtAmount) {
      return { ok: false, error: `Borç için hâlâ ₺${state.debtAmount - actor.cash} eksik.` };
    }
    actor.cash -= state.debtAmount;
    if (state.debtCreditorId) {
      const cred = getPlayerById(state, state.debtCreditorId);
      if (cred) {
        cred.cash += state.debtAmount;
        cred.stats.rentCollected += state.debtAmount;
      }
    } else if (state.rules.freeParkingPot) {
      state.freeParkingPool += state.debtAmount;
    }
    addLog(state, `✅ ${actor.name} ₺${state.debtAmount} borcunu ödedi.`, 'good');
    state.debtAmount = 0;
    state.debtCreditorId = null;
    state.phase = 'await_end';
    state.updatedAt = Date.now();
    return { ok: true };
  }

  if (action.type === 'declare_bankruptcy') {
    if (state.phase !== 'in_debt') return { ok: false, error: 'İflas yalnızca ödenemeyen borçta olur.' };
    actor.bankrupt = true;
    const cred = state.debtCreditorId ? getPlayerById(state, state.debtCreditorId) : undefined;
    for (const [idxStr, own] of Object.entries(state.properties)) {
      if (own.ownerId !== actor.id) continue;
      if (cred && !cred.bankrupt) {
        own.ownerId = cred.id;
        own.houses = 0;
      } else {
        delete state.properties[Number(idxStr)];
      }
    }
    if (cred && !cred.bankrupt && actor.cash > 0) {
      cred.cash += actor.cash;
    }
    actor.cash = 0;
    addLog(state, `💥 ${actor.name} İFLAS ETTİ!`, 'warn');
    advanceToNextPlayer(state);
    state.updatedAt = Date.now();
    return { ok: true };
  }

  if (action.type === 'end_turn') {
    if (state.phase !== 'await_end') return { ok: false, error: 'Önce tur eylemlerini tamamla.' };
    if (state.rolledDouble && !actor.inJail && !actor.bankrupt) {
      state.rolledDouble = false;
      state.phase = 'await_roll';
      addLog(state, `🎲 ${actor.name} çift zar attığı için tekrar atıyor!`, 'info');
      state.updatedAt = Date.now();
      return { ok: true };
    }
    advanceToNextPlayer(state);
    state.updatedAt = Date.now();
    return { ok: true };
  }

  return { ok: false, error: 'Bilinmeyen eylem.' };
}
