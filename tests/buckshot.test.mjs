import test from 'node:test';
import assert from 'node:assert/strict';
import { BuckshotEngine } from '../src/games/buckshot-roulette/engine.ts';
import { CLASSIC_ITEM_IDS, CLASSIC_STAGE_CONFIG, ITEMS } from '../src/games/buckshot-roulette/data.ts';

test('Classic mode follows authentic Buckshot Roulette Round 1-2-3 HP, items, and shell loadouts', () => {
  assert.equal(CLASSIC_STAGE_CONFIG[1].maxHp, 2);
  assert.equal(CLASSIC_STAGE_CONFIG[1].itemsPerReload, 0);
  assert.equal(CLASSIC_STAGE_CONFIG[2].maxHp, 4);
  assert.equal(CLASSIC_STAGE_CONFIG[2].itemsPerReload, 2);
  assert.equal(CLASSIC_STAGE_CONFIG[3].maxHp, 6);
  assert.equal(CLASSIC_STAGE_CONFIG[3].itemsPerReload, 4);
  assert.equal(CLASSIC_STAGE_CONFIG[3].suddenDeathAtHp, 2);

  // Authentic item names: Cigarette Pack & Beer
  assert.equal(ITEMS.medkit.name, 'Sigara Paketi');
  assert.equal(ITEMS.drink.name, 'Bira');

  const eng = new BuckshotEngine({ mode: 'classic', player0Name: 'TEST' });
  // Stage 1 sub-round 0: 2 HP, 0 items, 1 Live + 2 Blank
  assert.equal(eng.state.stage, 1);
  assert.equal(eng.state.seats[0].hp, 2);
  assert.equal(eng.state.seats[1].hp, 2);
  assert.equal(eng.state.seats[0].items.length, 0);
  assert.deepEqual(eng.state.revealedLoadout, { live: 1, blank: 2 });

  // Stage 1 sub-round 1: 3 Live + 2 Blank
  eng.loadNewRack();
  assert.deepEqual(eng.state.revealedLoadout, { live: 3, blank: 2 });

  // Stage 2 sub-round 0: 4 HP, 2 items strictly from CLASSIC_ITEM_IDS, 1 Live + 1 Blank
  eng.setupStage(2, true);
  assert.equal(eng.state.seats[0].hp, 4);
  assert.equal(eng.state.seats[0].items.length, 2);
  assert.deepEqual(eng.state.revealedLoadout, { live: 1, blank: 1 });
  for (const id of [...eng.state.seats[0].items, ...eng.state.seats[1].items]) {
    assert.ok(CLASSIC_ITEM_IDS.includes(id), `Unexpected Classic item: ${id}`);
  }
});

test('Classic Round 1-2 death triggers Doctor revival instead of Game Over; Round 3 is permadeath', () => {
  const eng = new BuckshotEngine({ mode: 'classic', player0Name: 'OYUNCU' });
  eng.dismissRackReveal();
  eng.state.seats[0].hp = 1;
  eng.state.chamber = ['live', 'blank'];
  eng.applyAction(0, { type: 'shoot', targetSeat: 0 });

  // Round 1 death -> Doctor revival! Not finished, revivalCount incremented, stage reset to 1
  assert.equal(eng.state.finished, false);
  assert.equal(eng.state.anim, 'doctor_revive');
  assert.equal(eng.state.revivalCount, 1);
  assert.equal(eng.state.stage, 1);
  assert.equal(eng.state.seats[0].hp, 2);

  // Round 3 sudden-death cable cut at <= 2 HP & permadeath at 0 HP
  eng.setupStage(3, true);
  eng.dismissRackReveal();
  eng.state.seats[0].hp = 3;
  eng.state.chamber = ['live', 'live', 'blank'];
  eng.applyAction(0, { type: 'shoot', targetSeat: 0 });
  assert.equal(eng.state.seats[0].hp, 2);
  assert.equal(eng.state.seats[0].lifeSupportCut, true);

  // Cigarette Pack cannot heal once life support cables are cut!
  eng.state.turnSeat = 0;
  eng.state.seats[0].items = ['medkit'];
  eng.applyAction(0, { type: 'use_item', itemIndex: 0 });
  assert.equal(eng.state.seats[0].hp, 2);

  // Dropping to 0 HP in Round 3 = permanent death
  eng.state.seats[0].hp = 1;
  eng.state.chamber = ['live'];
  eng.applyAction(0, { type: 'shoot', targetSeat: 0 });
  assert.equal(eng.state.finished, true);
  assert.equal(eng.state.winnerSeat, 1);
});

test('All item effects emit lastItemFx and PublicBuckshotView masks secret opponent intel', () => {
  const eng = new BuckshotEngine({ mode: 'double_or_nothing', player0Name: 'P1' });
  eng.dismissRackReveal();
  eng.state.chamber = ['live', 'blank', 'live'];
  eng.state.seats[0].hp = 3;
  eng.state.seats[0].items = ['magnifying_glass', 'inverter', 'hand_saw', 'drink', 'medkit', 'handcuffs'];

  // 1. Magnifying glass reveals live + sets lastItemFx
  eng.applyAction(0, { type: 'use_item', itemIndex: 0 });
  assert.equal(eng.state.lastItemFx?.itemId, 'magnifying_glass');
  assert.equal(eng.state.lastItemFx?.outcome, 'live');

  // Opponent view MUST mask magnifying_glass outcome & privateIntel!
  const oppView = eng.toPublicView(1);
  assert.equal(oppView.myIntel, null);
  assert.equal(oppView.lastItemFx?.outcome, undefined);

  // 2. Inverter flips live -> blank
  eng.applyAction(0, { type: 'use_item', itemIndex: 0 });
  assert.equal(eng.state.chamber[0], 'blank');
  assert.equal(eng.state.lastItemFx?.itemId, 'inverter');

  // 3. Hand saw sets sawedOff
  eng.applyAction(0, { type: 'use_item', itemIndex: 0 });
  assert.equal(eng.state.sawedOff, true);
  assert.equal(eng.state.lastItemFx?.itemId, 'hand_saw');

  // 4. Beer ejects current blank shell
  eng.applyAction(0, { type: 'use_item', itemIndex: 0 });
  assert.equal(eng.state.chamber.length, 2);
  assert.equal(eng.state.lastItemFx?.itemId, 'drink');
  assert.equal(eng.state.lastItemFx?.outcome, 'blank');

  // 5. Cigarette Pack restores +1 HP
  eng.applyAction(0, { type: 'use_item', itemIndex: 0 });
  assert.equal(eng.state.seats[0].hp, 4);
  assert.equal(eng.state.lastItemFx?.itemId, 'medkit');
  assert.equal(eng.state.lastItemFx?.outcome, 'heal');

  // 6. Handcuffs locks Dealer
  eng.applyAction(0, { type: 'use_item', itemIndex: 0 });
  assert.equal(eng.state.seats[1].handcuffed, true);
  assert.equal(eng.state.lastItemFx?.itemId, 'handcuffs');
});

test('Double or Nothing death is permanent and Stage 3 victory opens Cash Out / Double Down', () => {
  const eng = new BuckshotEngine({ mode: 'double_or_nothing', player0Name: 'P1' });
  eng.setupStage(3, true);
  eng.dismissRackReveal();
  eng.state.seats[1].hp = 1;
  eng.state.chamber = ['live', 'blank'];
  eng.applyAction(0, { type: 'shoot', targetSeat: 1 });

  assert.equal(eng.state.awaitingCashOutChoice, true);
  assert.ok(eng.state.cashPot >= 70_000);

  eng.applyAction(0, { type: 'cash_out' });
  assert.equal(eng.state.finished, true);
  assert.equal(eng.state.cashedOut, true);
  assert.equal(eng.state.winnerSeat, 0);
});
