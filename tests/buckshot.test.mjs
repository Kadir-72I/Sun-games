import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { BuckshotEngine } from '../src/games/buckshot-roulette/engine.ts';
import {
  BUCKSHOT_ACHIEVEMENTS,
  CLASSIC_ITEM_IDS,
  CLASSIC_STAGE_CONFIG,
  ITEMS,
} from '../src/games/buckshot-roulette/data.ts';
import {
  BUCKSHOT_MUSIC_TRACKS,
  BuckshotAudioEngine,
  moodToTrackId,
} from '../src/games/buckshot-roulette/audio.ts';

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

test('3-4P LAN expired_medicine poison death advances turn cleanly to next living uncuffed seat', () => {
  const eng = new BuckshotEngine({
    mode: 'pvp_lan',
    player0Name: 'P1',
    playerNames: ['P1', 'P2', 'P3', 'P4'],
    pvpBestOf3: false,
  });
  eng.dismissRackReveal();
  eng.state.chamber = ['live', 'blank', 'live'];
  eng.state.turnSeat = 0;
  eng.state.seats[0].hp = 1;
  eng.state.seats[0].items = ['expired_medicine'];
  // Seat 1 is handcuffed -> poison death of Seat 0 must skip Seat 1 (unlocking cuff) and land on Seat 2!
  eng.state.seats[1].handcuffed = true;

  const origRandom = Math.random;
  Math.random = () => 0.9; // deterministic poison (>= 0.40)
  try {
    const res = eng.applyAction(0, { type: 'use_item', itemIndex: 0 });
    assert.equal(res.ok, true);
  } finally {
    Math.random = origRandom;
  }

  assert.equal(eng.state.finished, false);
  assert.equal(eng.state.seats[0].hp, 0);
  assert.equal(eng.state.seats[1].handcuffed, false);
  assert.equal(eng.state.seats[1].cuffedImmunity, true);
  assert.equal(eng.state.turnSeat, 2);
});

test('Spectator view masks secret Magnifying Glass and Burner Phone outcomes', () => {
  const eng = new BuckshotEngine({ mode: 'pvp_lan', player0Name: 'P1', playerNames: ['P1', 'P2'] });
  eng.dismissRackReveal();
  eng.state.chamber = ['live', 'blank', 'live'];
  eng.state.turnSeat = 0;
  eng.state.seats[0].items = ['magnifying_glass', 'burner_phone'];

  eng.applyAction(0, { type: 'use_item', itemIndex: 0 });
  const specViewMag = eng.toPublicView(0, true);
  assert.equal(specViewMag.isSpectator, true);
  assert.equal(specViewMag.myIntel, null);
  assert.equal(specViewMag.lastItemFx?.itemId, 'magnifying_glass');
  assert.equal(specViewMag.lastItemFx?.outcome, undefined);

  eng.applyAction(0, { type: 'use_item', itemIndex: 0 });
  const specViewPhone = eng.toPublicView(0, true);
  assert.equal(specViewPhone.myIntel, null);
  assert.equal(specViewPhone.lastItemFx?.itemId, 'burner_phone');
  assert.equal(specViewPhone.lastItemFx?.outcome, undefined);
});

test('Dealer AI holding two Burner Phones uses at most one per turn', () => {
  const eng = new BuckshotEngine({ mode: 'double_or_nothing', player0Name: 'P1' });
  eng.dismissRackReveal();
  eng.state.turnSeat = 1;
  eng.state.chamber = ['live', 'blank', 'live', 'blank'];
  eng.state.seats[1].hp = eng.state.seats[1].maxHp;
  eng.state.seats[1].items = ['burner_phone', 'burner_phone'];

  const first = eng.chooseNextDealerAction();
  assert.deepEqual(first, { type: 'use_item', itemIndex: 0 });
  eng.applyAction(1, first);
  assert.equal(eng.state.seats[1].items.length, 1);

  const second = eng.chooseNextDealerAction();
  assert.ok(second, 'Dealer must still choose a valid follow-up action');
  assert.notEqual(
    second.type,
    'use_item',
    'Dealer must NOT waste the second Burner Phone in the same turn',
  );
  assert.equal(eng.state.seats[1].items.length, 1);
});

test('save.ts migrates legacy key to central storage.ts and 12 achievements are unique', async () => {
  const store = new Map();
  const prevLS = globalThis.localStorage;
  const prevWin = globalThis.window;
  const prevCE = globalThis.CustomEvent;
  globalThis.localStorage = {
    get length() {
      return store.size;
    },
    key(i) {
      return Array.from(store.keys())[i] ?? null;
    },
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(String(k), String(v));
    },
    removeItem(k) {
      store.delete(String(k));
    },
    clear() {
      store.clear();
    },
  };
  const dispatchedEvents = [];
  globalThis.window = {
    dispatchEvent(ev) {
      dispatchedEvents.push(ev);
    },
    setTimeout() {
      return 0;
    },
    clearTimeout() {},
  };
  globalThis.CustomEvent = class {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  };

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'buckshot-save-test-'));
  const outFile = path.join(tempDir, 'save.mjs');
  try {
    await build({
      entryPoints: [path.resolve('src/games/buckshot-roulette/save.ts')],
      outfile: outFile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      plugins: [
        {
          name: 'mock-portal-deps',
          setup(b) {
            b.onResolve({ filter: /games\/registry$/ }, () => ({ path: 'mock-reg', namespace: 'mock' }));
            b.onResolve({ filter: /supabaseDirectory$/ }, () => ({ path: 'mock-supa', namespace: 'mock' }));
            b.onLoad({ filter: /.*/, namespace: 'mock' }, (args) => ({
              contents:
                args.path === 'mock-reg'
                  ? `export const GAME_REGISTRY = [{ id: 'buckshot-roulette' }];`
                  : `export async function pushCloudGameSave() {} export async function pullAllCloudGameSaves() { return {}; } export async function clearCloudGameSaves() {}`,
              loader: 'js',
            }));
          },
        },
      ],
    });
    const {
      BUCKSHOT_GAME_ID,
      LEGACY_BUCKSHOT_SAVE_KEY,
      loadBuckshotSave,
      saveBuckshotData,
    } = await import(pathToFileURL(outFile).href);

    // Seed legacy key only -> loadBuckshotSave must migrate it into central storage key
    globalThis.localStorage.setItem(
      LEGACY_BUCKSHOT_SAVE_KEY,
      JSON.stringify({ playerName: 'LEGACY_ACE', classicWins: 3, bestCashOut: 140000 }),
    );
    const migrated = loadBuckshotSave();
    assert.equal(migrated.playerName, 'LEGACY_ACE');
    assert.equal(migrated.classicWins, 3);
    assert.equal(migrated.bestCashOut, 140000);
    assert.ok(
      globalThis.localStorage.getItem(`sun-games:v1:game:${BUCKSHOT_GAME_ID}`),
      'Legacy save should be migrated to central sun-games:v1:game:buckshot-roulette key',
    );

    migrated.unlockedAchievements = ['first_blood', 'beat_dealer'];
    saveBuckshotData(migrated);
    const reloaded = loadBuckshotSave();
    assert.deepEqual(reloaded.unlockedAchievements, ['first_blood', 'beat_dealer']);

    // Flush queueMicrotask save-updated event before restoring globals
    await Promise.resolve();
    assert.ok(dispatchedEvents.length >= 1, 'Expected sun-games-save-updated event to dispatch');

    // Verify 12 unique achievements
    assert.equal(BUCKSHOT_ACHIEVEMENTS.length, 12);
    assert.equal(new Set(BUCKSHOT_ACHIEVEMENTS.map((a) => a.id)).size, 12);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
    globalThis.localStorage = prevLS;
    globalThis.window = prevWin;
    globalThis.CustomEvent = prevCE;
  }
});

test('Buckshot 3 studio MP3 assets exist and hybrid audio engine maps moods cleanly', () => {
  const audioDir = path.resolve(process.cwd(), 'public/assets/buckshot/audio');
  for (const cfg of Object.values(BUCKSHOT_MUSIC_TRACKS)) {
    const filePath = path.join(audioDir, cfg.file);
    assert.ok(fs.existsSync(filePath), `Missing MP3 asset: ${cfg.file}`);
    const stat = fs.statSync(filePath);
    assert.ok(stat.size > 100_000, `MP3 asset too small or empty: ${cfg.file}`);
    assert.ok(cfg.url.endsWith(`/assets/buckshot/audio/${cfg.file}`));
  }

  assert.equal(moodToTrackId('off'), null);
  assert.equal(moodToTrackId('lobby'), 'lobby');
  assert.equal(moodToTrackId('table'), 'table');
  assert.equal(moodToTrackId('round2'), 'table');
  assert.equal(moodToTrackId('sudden_death'), 'sudden_death');

  // Verify clean dispose with mock backend
  let muted = false;
  const eng = new BuckshotAudioEngine({
    ensureContext: () => null,
    getMusicNode: () => null,
    getSfxNode: () => null,
    isMuted: () => muted,
    toggleMute: () => {
      muted = !muted;
      return muted;
    },
  });
  eng.setMusicMood('lobby');
  eng.duckMusic(0.12, 200, 100);
  eng.dispose();
  assert.equal(eng.muted, false);
});
