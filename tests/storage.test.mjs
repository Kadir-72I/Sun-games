import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const values = new Map();
let simulateQuotaError = false;
const dispatchedEvents = [];

globalThis.localStorage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => {
    if (simulateQuotaError) {
      const err = new Error('Quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    }
    values.set(key, value);
  },
  removeItem: (key) => values.delete(key),
  key: (index) => [...values.keys()][index] ?? null,
  get length() {
    return values.size;
  },
};
globalThis.window = {
  dispatchEvent(ev) {
    dispatchedEvents.push(ev);
  },
  setTimeout,
  clearTimeout,
  addEventListener() {},
};
globalThis.CustomEvent = class {
  constructor(type, init) {
    this.type = type;
    this.detail = init?.detail;
  }
};

globalThis.__mockCloudState = {
  saves: {},
  pushed: [],
};

const tempDir = mkdtempSync(join(tmpdir(), 'sun-games-test-'));
const outFile = join(tempDir, 'storage.mjs');
await build({
  entryPoints: [resolve('src/engine/storage.ts')],
  outfile: outFile,
  bundle: true,
  format: 'esm',
  platform: 'node',
  plugins: [
    {
      name: 'mock-registry-and-cloud',
      setup(build) {
        build.onResolve({ filter: /games\/registry$/ }, () => ({ path: 'mock-registry', namespace: 'mock-reg' }));
        build.onLoad({ filter: /.*/, namespace: 'mock-reg' }, () => ({
          contents: `export const GAME_REGISTRY = [
            { id: 'sun-strike-2' },
            { id: 'sun-monopoly' },
            { id: 'among-sun' },
            { id: 'buckshot-roulette' },
            { id: 'sun-brawl' },
            { id: 'imperium-ages' },
            { id: 'solaris-eclipse' }
          ];`,
          loader: 'js',
        }));

        build.onResolve({ filter: /supabaseDirectory$/ }, () => ({ path: 'mock-cloud', namespace: 'mock-cloud' }));
        build.onLoad({ filter: /.*/, namespace: 'mock-cloud' }, () => ({
          contents: `
            export async function pullAllCloudGameSavesWithMeta() {
              return globalThis.__mockCloudState.saves;
            }
            export async function pullAllCloudGameSaves() {
              const out = {};
              for (const [k, v] of Object.entries(globalThis.__mockCloudState.saves)) out[k] = v.data;
              return out;
            }
            export async function pushCloudGameSave(gameId, data, updatedAtMs) {
              globalThis.__mockCloudState.pushed.push({ gameId, data, updatedAtMs });
              return true;
            }
            export async function clearCloudGameSaves() {}
          `,
          loader: 'js',
        }));
      },
    },
  ],
});

const {
  loadGameSave,
  saveGameSave,
  importAllSaves,
  syncSavesFromCloud,
  flushPendingCloudSaves,
} = await import(pathToFileURL(outFile).href);

test.after(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

test('legacy save loads as schema v1 compatible data', () => {
  values.clear();
  values.set('sun-games:v1:game:solaris-eclipse', JSON.stringify({ score: 12 }));
  assert.equal(loadGameSave('solaris-eclipse', { score: 0, level: 1 }).score, 12);
});

test('invalid JSON and invalid fields fall back safely', () => {
  values.clear();
  values.set('sun-games:v1:game:solaris-eclipse', '{');
  assert.deepEqual(loadGameSave('solaris-eclipse', { score: 0 }), { score: 0 });
  values.set('sun-games:v1:game:solaris-eclipse', JSON.stringify({ schemaVersion: 1, data: null }));
  assert.deepEqual(loadGameSave('solaris-eclipse', { score: 0 }), { score: 0 });
});

test('backup import restores all 7 registered games including sun-strike-2 and rejects unknown ids', () => {
  values.clear();
  const payload = {
    app: 'Sun Games',
    version: 1,
    games: {
      'sun-strike-2': { wins: 9, kills: 42 },
      'sun-monopoly': { gamesWon: 3 },
      'among-sun': { wins: 5 },
      'buckshot-roulette': { highScore: 140000 },
      'sun-brawl': { trophies: 250 },
      'imperium-ages': { victories: 2 },
      'solaris-eclipse': { score: 5 },
      unknown: { score: 9 },
    },
  };
  const result = importAllSaves(JSON.stringify(payload));
  assert.equal(result.ok, true);
  assert.equal(result.count, 7);
  assert.deepEqual(loadGameSave('sun-strike-2', { wins: 0, kills: 0 }), { wins: 9, kills: 42 });
  assert.equal(loadGameSave('buckshot-roulette', { highScore: 0 }).highScore, 140000);
  assert.ok(!values.has('sun-games:v1:game:unknown'));
});

test('smart cloud sync preserves newer offline local save and pushes it while pulling newer cloud saves', async () => {
  values.clear();
  dispatchedEvents.length = 0;
  globalThis.__mockCloudState.pushed = [];

  // Local offline save for buckshot-roulette is NEWER (t = 2000) than cloud (t = 1000)
  values.set(
    'sun-games:v1:game:buckshot-roulette',
    JSON.stringify({ schemaVersion: 1, updatedAt: 2000, data: { highScore: 999999 } }),
  );
  // Local save for among-sun is OLDER (t = 1000) than cloud (t = 5000)
  values.set(
    'sun-games:v1:game:among-sun',
    JSON.stringify({ schemaVersion: 1, updatedAt: 1000, data: { wins: 2 } }),
  );

  globalThis.__mockCloudState.saves = {
    'buckshot-roulette': { data: { highScore: 50000 }, updatedAtMs: 1000 },
    'among-sun': { data: { wins: 14 }, updatedAtMs: 5000 },
  };

  const pulled = await syncSavesFromCloud();
  assert.equal(pulled, 1);
  // Newer offline local save must NOT be overwritten
  assert.equal(loadGameSave('buckshot-roulette', { highScore: 0 }).highScore, 999999);
  // Newer cloud save MUST overwrite older local save
  assert.equal(loadGameSave('among-sun', { wins: 0 }).wins, 14);
  // Newer offline local save MUST be pushed to cloud
  assert.equal(globalThis.__mockCloudState.pushed.length, 1);
  assert.equal(globalThis.__mockCloudState.pushed[0].gameId, 'buckshot-roulette');
  assert.equal(globalThis.__mockCloudState.pushed[0].data.highScore, 999999);
});

test('saveGameSave emits sun-games-storage-quota on QuotaExceededError and flushPendingCloudSaves flushes immediately', async () => {
  values.clear();
  dispatchedEvents.length = 0;
  globalThis.__mockCloudState.pushed = [];

  simulateQuotaError = true;
  const failed = saveGameSave('sun-strike-2', { wins: 1 });
  simulateQuotaError = false;
  assert.equal(failed, false);
  assert.ok(dispatchedEvents.some((e) => e.type === 'sun-games-storage-quota' && e.detail?.gameId === 'sun-strike-2'));

  assert.equal(saveGameSave('sun-strike-2', { wins: 7 }), true);
  const flushed = await flushPendingCloudSaves();
  assert.equal(flushed, 1);
  assert.equal(globalThis.__mockCloudState.pushed[0].gameId, 'sun-strike-2');
  assert.equal(globalThis.__mockCloudState.pushed[0].data.wins, 7);
});
