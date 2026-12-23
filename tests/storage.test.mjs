import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const values = new Map();
globalThis.localStorage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: key => values.delete(key),
  key: index => [...values.keys()][index] ?? null,
  get length() { return values.size; },
};
globalThis.window = { dispatchEvent() {} };
globalThis.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };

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
      name: 'mock-registry',
      setup(build) {
        build.onResolve({ filter: /games\/registry$/ }, () => ({ path: 'mock-registry', namespace: 'mock' }));
        build.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
          contents: `export const GAME_REGISTRY = [
            { id: 'buckshot-roulette' },
            { id: 'sun-brawl' },
            { id: 'imperium-ages' },
            { id: 'solaris-eclipse' }
          ];`,
          loader: 'js',
        }));
      },
    },
  ],
});

const { loadGameSave, importAllSaves } = await import(pathToFileURL(outFile).href);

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

test('backup import only accepts registered manifest ids', () => {
  values.clear();
  const result = importAllSaves(JSON.stringify({ app: 'Sun Games', version: 1, games: { 'solaris-eclipse': { score: 5 }, unknown: { score: 9 } } }));
  assert.equal(result.ok, true);
  assert.equal(result.count, 1);
  assert.ok(values.has('sun-games:v1:game:solaris-eclipse'));
  assert.ok(!values.has('sun-games:v1:game:unknown'));
});
