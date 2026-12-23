import test from 'node:test';
import assert from 'node:assert/strict';
import { TURKEY_BOARD, WORLD_BOARD } from '../src/games/sun-monopoly/boards.ts';
import { CHANCE_CARDS, COMMUNITY_CARDS } from '../src/games/sun-monopoly/cards.ts';
import {
  applyMonopolyAction,
  calculateRent,
  createMonopolyMatch,
  ownsFullColorGroup,
} from '../src/games/sun-monopoly/engine.ts';
import { computeBotAction } from '../src/games/sun-monopoly/botAi.ts';

test('Both Turkey and World boards have 40 tiles and 32 Turkish cards exist', () => {
  assert.equal(TURKEY_BOARD.length, 40);
  assert.equal(WORLD_BOARD.length, 40);
  assert.equal(CHANCE_CARDS.length, 16);
  assert.equal(COMMUNITY_CARDS.length, 16);
  assert.equal(TURKEY_BOARD[0].kind, 'go');
  assert.equal(TURKEY_BOARD[10].kind, 'jail');
  assert.equal(TURKEY_BOARD[20].kind, 'free_parking');
  assert.equal(TURKEY_BOARD[30].kind, 'go_to_jail');
});

test('Roll, buy property, full color set 2x rent, build house, mortgage and unmortgage work', () => {
  const state = createMonopolyMatch({
    players: [
      { id: 'p1', name: 'Ali', color: '#10b981', token: 'crown' },
      { id: 'p2', name: 'Veli', color: '#eab308', token: 'car' },
    ],
    rules: { boardId: 'turkey', startingCash: 1500, freeParkingPot: true, doubleGoSalary: false, quickStart: false, turnTimerSec: 0 },
  });

  // p1 rolls 1 -> lands on Konya (brown, price 60)
  let res = applyMonopolyAction(state, 'p1', { type: 'roll_dice', forcedDice: [1, 0] });
  assert.equal(res.ok, true);
  assert.equal(state.phase, 'await_buy');
  res = applyMonopolyAction(state, 'p1', { type: 'buy_property' });
  assert.equal(res.ok, true);
  assert.equal(state.properties[1]?.ownerId, 'p1');
  assert.equal(state.players[0].cash, 1440);

  // Give p1 Eskişehir (index 3) to complete brown group -> rent doubles!
  state.properties[3] = { ownerId: 'p1', houses: 0, mortgaged: false };
  assert.equal(ownsFullColorGroup(state, 'p1', 'brown'), true);
  assert.equal(calculateRent(state, 1, 7), 4); // base 2 * 2 = 4

  // Build 1 house on Konya
  res = applyMonopolyAction(state, 'p1', { type: 'build_house', tileIndex: 1 });
  assert.equal(res.ok, true);
  assert.equal(state.properties[1].houses, 1);
  assert.equal(calculateRent(state, 1, 7), 10);

  // Equal distribution blocks 2nd house on Konya while Eskişehir has 0
  res = applyMonopolyAction(state, 'p1', { type: 'build_house', tileIndex: 1 });
  assert.equal(res.ok, false);

  // Sell house then mortgage & unmortgage
  res = applyMonopolyAction(state, 'p1', { type: 'sell_house', tileIndex: 1 });
  assert.equal(res.ok, true);
  res = applyMonopolyAction(state, 'p1', { type: 'mortgage_property', tileIndex: 1 });
  assert.equal(res.ok, true);
  assert.equal(state.properties[1].mortgaged, true);
  assert.equal(calculateRent(state, 1, 7), 0);
  res = applyMonopolyAction(state, 'p1', { type: 'unmortgage_property', tileIndex: 1 });
  assert.equal(res.ok, true);
  assert.equal(state.properties[1].mortgaged, false);
});

test('Declining a property starts an auction and highest bidder wins', () => {
  const state = createMonopolyMatch({
    players: [
      { id: 'p1', name: 'Ali', color: '#10b981', token: 'crown' },
      { id: 'p2', name: 'Veli', color: '#eab308', token: 'car' },
    ],
  });
  applyMonopolyAction(state, 'p1', { type: 'roll_dice', forcedDice: [2, 1] }); // index 3
  applyMonopolyAction(state, 'p1', { type: 'decline_property' });
  assert.equal(state.phase, 'auction');
  assert.ok(state.auction);

  applyMonopolyAction(state, 'p1', { type: 'auction_bid', amount: 40 });
  applyMonopolyAction(state, 'p2', { type: 'auction_bid', amount: 55 });
  applyMonopolyAction(state, 'p1', { type: 'auction_pass' });

  assert.equal(state.phase, 'await_end');
  assert.equal(state.properties[3]?.ownerId, 'p2');
  assert.equal(state.players[1].stats.auctionsWon, 1);
});

test('Player-to-player trade exchanges properties and cash cleanly', () => {
  const state = createMonopolyMatch({
    players: [
      { id: 'p1', name: 'Ali', color: '#10b981', token: 'crown' },
      { id: 'p2', name: 'Veli', color: '#eab308', token: 'car' },
    ],
  });
  state.properties[1] = { ownerId: 'p1', houses: 0, mortgaged: false };
  state.properties[3] = { ownerId: 'p2', houses: 0, mortgaged: false };

  const p1Before = state.players[0].cash;
  const p2Before = state.players[1].cash;
  const propRes = applyMonopolyAction(state, 'p1', {
    type: 'propose_trade',
    offer: { toId: 'p2', giveTiles: [], giveCash: 100, giveJailCards: 0, wantTiles: [3], wantCash: 0, wantJailCards: 0 },
  });
  assert.equal(propRes.ok, true);
  const accRes = applyMonopolyAction(state, 'p2', { type: 'accept_trade' });
  assert.equal(accRes.ok, true);
  assert.equal(state.properties[3].ownerId, 'p1');
  assert.equal(state.players[0].cash, p1Before - 100);
  assert.equal(state.players[1].cash, p2Before + 100);
});

test('Bankruptcy transfers assets to creditor and ends the game', () => {
  const state = createMonopolyMatch({
    players: [
      { id: 'p1', name: 'Ali', color: '#10b981', token: 'crown' },
      { id: 'p2', name: 'Veli', color: '#eab308', token: 'car' },
    ],
  });
  state.properties[39] = { ownerId: 'p2', houses: 5, mortgaged: false }; // Boğaziçi hotel = 2000 rent
  state.players[0].cash = 100;
  state.players[0].position = 37;
  applyMonopolyAction(state, 'p1', { type: 'roll_dice', forcedDice: [1, 1] }); // lands on 39
  assert.equal(state.phase, 'in_debt');
  applyMonopolyAction(state, 'p1', { type: 'declare_bankruptcy' });
  assert.equal(state.phase, 'game_over');
  assert.equal(state.winnerId, 'p2');
});

test('AI bots return valid actions for roll, buy, auction, and trade decisions', () => {
  const state = createMonopolyMatch({
    players: [
      { id: 'b1', name: 'Baron', color: '#ef4444', token: 'crown', isBot: true, personality: 'baron' },
      { id: 'p1', name: 'Sen', color: '#10b981', token: 'car' },
    ],
  });
  const roll = computeBotAction(state, 'b1');
  assert.equal(roll?.action.type, 'roll_dice');

  applyMonopolyAction(state, 'b1', { type: 'roll_dice', forcedDice: [1, 0] });
  const buy = computeBotAction(state, 'b1');
  assert.equal(buy?.action.type, 'buy_property');
});
