import {
  canBuildHouse,
  canMortgageProperty,
  canSellHouse,
  getBoardForState,
  getCurrentPlayer,
  getPlayerById,
  ownsFullColorGroup,
} from './engine.ts';
import type { BotPersonality, MonopolyAction, MonopolyState } from './types';

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function pickBotQuote(
  personality: BotPersonality = 'trader',
  kind: 'buy' | 'rent' | 'auction' | 'build' | 'jail' | 'trade_yes' | 'trade_no' | 'bankrupt',
): string {
  const bank: Record<typeof kind, string[]> = {
    buy:
      personality === 'baron'
        ? ['Bu şehir artık benim!', 'Her köşeyi satın alıyorum!', 'İmparatorluk büyüyor.']
        : personality === 'cautious'
          ? ['Mantıklı bir yatırım oldu.', 'Nakit dengesi yerinde, alıyorum.']
          : ['Harika bir fırsat!', 'Bu tapu çok kazandıracak.'],
    rent: [
      'Otelime hoş geldin, pamuk eller cebe!',
      'Kira zamanı, teşekkürler!',
      'Burası biraz pahalıdır, kusura bakma.',
    ],
    auction: [
      'Açık artırmada pes etmiyorum!',
      'Biraz daha çıkıyorum, bu benim olmalı!',
      'Kim daha fazla veriyor?',
    ],
    build: [
      'İnşaat başlasın, kiralar uçsun!',
      'Burayı metropole çeviriyorum!',
      'Yeni binam hayırlı olsun!',
    ],
    jail: [
      'Haksızlık bu, hemen çıkacağım!',
      'Avukatımı çağırın!',
      'Çift zar atarsam buradan uçarım.',
    ],
    trade_yes: ['Harika teklif, el sıkışalım!', 'İkimiz için de kazançlı bir anlaşma.'],
    trade_no: ['Bu teklif bana uymadı, belki sonra.', 'Daha iyi bir teklif getirmelisin.'],
    bankrupt: ['Olamaz, tüm servetim eridi...', 'Bir dahaki maçta rövanş alırım!'],
  };
  return pick(bank[kind]);
}

function estimateTileValue(state: MonopolyState, tileIndex: number): number {
  const tile = getBoardForState(state)[tileIndex];
  if (!tile) return 0;
  let val = tile.price ?? 0;
  const own = state.properties[tileIndex];
  if (own && own.mortgaged) val *= 0.55;
  if (own && own.houses > 0 && tile.houseCost) val += own.houses * tile.houseCost * 0.85;
  return val;
}

export function computeBotAction(
  state: MonopolyState,
  botId: string,
): { action: MonopolyAction; quote?: string } | null {
  const bot = getPlayerById(state, botId);
  if (!bot || !bot.isBot || bot.bankrupt) return null;
  const pers: BotPersonality = bot.personality ?? 'trader';

  // 1. Answer incoming trade offer
  if (state.trade && state.trade.toId === botId) {
    const tr = state.trade;
    const receiveVal =
      tr.giveCash +
      tr.giveJailCards * 40 +
      tr.giveTiles.reduce((s, idx) => s + estimateTileValue(state, idx), 0);
    const giveVal =
      tr.wantCash +
      tr.wantJailCards * 40 +
      tr.wantTiles.reduce((s, idx) => s + estimateTileValue(state, idx), 0);
    const threshold = pers === 'trader' ? 1.05 : pers === 'cautious' ? 1.2 : pers === 'lucky' ? 0.92 : 1.1;
    if (receiveVal >= giveVal * threshold && bot.cash >= tr.wantCash) {
      return { action: { type: 'accept_trade' }, quote: pickBotQuote(pers, 'trade_yes') };
    }
    return { action: { type: 'reject_trade' }, quote: pickBotQuote(pers, 'trade_no') };
  }

  // 2. Auction turn
  if (state.phase === 'auction' && state.auction?.currentBidderId === botId) {
    const tile = getBoardForState(state)[state.auction.tileIndex];
    const basePrice = tile.price ?? 100;
    const mult = pers === 'baron' ? 1.15 : pers === 'lucky' ? 1.1 : pers === 'trader' ? 0.95 : 0.78;
    const maxBid = Math.min(bot.cash - (pers === 'cautious' ? 180 : 40), Math.round(basePrice * mult));
    const step = state.auction.highestBid < 100 ? 15 : 25;
    const nextBid = state.auction.highestBid + step;
    if (nextBid <= maxBid) {
      return {
        action: { type: 'auction_bid', amount: nextBid },
        quote: Math.random() < 0.35 ? pickBotQuote(pers, 'auction') : undefined,
      };
    }
    return { action: { type: 'auction_pass' } };
  }

  // Turn-locked actions
  if (getCurrentPlayer(state).id !== botId) return null;

  // 3. In debt: try paying, mortgaging, selling houses, or bankruptcy
  if (state.phase === 'in_debt') {
    if (bot.cash >= state.debtAmount) {
      return { action: { type: 'settle_debt' } };
    }
    // First mortgage unbuilt properties
    for (const [idxStr, own] of Object.entries(state.properties)) {
      if (own.ownerId !== botId || own.mortgaged) continue;
      const idx = Number(idxStr);
      if (canMortgageProperty(state, botId, idx).ok) {
        return { action: { type: 'mortgage_property', tileIndex: idx } };
      }
    }
    // Then sell houses
    for (const [idxStr, own] of Object.entries(state.properties)) {
      if (own.ownerId !== botId || own.houses <= 0) continue;
      const idx = Number(idxStr);
      if (canSellHouse(state, botId, idx).ok) {
        return { action: { type: 'sell_house', tileIndex: idx } };
      }
    }
    return { action: { type: 'declare_bankruptcy' }, quote: pickBotQuote(pers, 'bankrupt') };
  }

  // 4. Jail / Roll dice
  if (state.phase === 'await_roll') {
    if (bot.inJail) {
      if (bot.jailFreeCards > 0) {
        return { action: { type: 'use_jail_card' } };
      }
      if (bot.cash >= 220 && pers !== 'cautious') {
        return { action: { type: 'pay_jail_bail' }, quote: pickBotQuote(pers, 'jail') };
      }
    }
    return { action: { type: 'roll_dice' } };
  }

  // 5. Buy / Auction landed property
  if (state.phase === 'await_buy' && state.pendingBuyTile !== null) {
    const tile = getBoardForState(state)[state.pendingBuyTile];
    const price = tile.price ?? 0;
    const reserve = pers === 'cautious' ? 280 : pers === 'trader' ? 140 : 60;
    const groupBonus = tile.group && ownsFullColorGroup(state, botId, tile.group) ? 1 : 0;
    if (bot.cash >= price + reserve || (groupBonus > 0 && bot.cash >= price)) {
      return { action: { type: 'buy_property' }, quote: pickBotQuote(pers, 'buy') };
    }
    return { action: { type: 'decline_property' } };
  }

  // 6. Build houses before ending turn
  if (state.phase === 'await_end') {
    if (state.drawnCard) {
      return { action: { type: 'dismiss_card' } };
    }
    const buildReserve = pers === 'baron' ? 120 : pers === 'cautious' ? 350 : 200;
    for (const [idxStr, own] of Object.entries(state.properties)) {
      if (own.ownerId !== botId || own.mortgaged || own.houses >= 5) continue;
      const idx = Number(idxStr);
      const tile = getBoardForState(state)[idx];
      if (!tile?.houseCost) continue;
      if (bot.cash >= tile.houseCost + buildReserve && canBuildHouse(state, botId, idx).ok) {
        return {
          action: { type: 'build_house', tileIndex: idx },
          quote: Math.random() < 0.45 ? pickBotQuote(pers, 'build') : undefined,
        };
      }
    }
    return { action: { type: 'end_turn' } };
  }

  return null;
}
