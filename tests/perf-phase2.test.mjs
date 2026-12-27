import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SpatialGrid2D } from '../src/games/solaris-eclipse/spatialGrid.ts';
import { computeVisibilityPolygon, hasLineOfSight } from '../src/games/among-sun/visibility.ts';
import { LOCKABLE_ROOMS, ROOMS } from '../src/games/among-sun/map.ts';

test('Solaris SpatialGrid2D queryRadius matches brute-force Euclidean search including negative coords & rebuild reuse', () => {
  const grid = new SpatialGrid2D(112);
  const entities = [];
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 240; i++) {
    entities.push({
      id: i,
      x: (rand() - 0.5) * 1600,
      y: (rand() - 0.5) * 1600,
      radius: 10 + rand() * 24,
    });
  }

  grid.rebuild(entities);

  const queries = [
    { x: 0, y: 0, r: 180 },
    { x: -336, y: 224, r: 145 },
    { x: 512, y: -410, r: 260 },
    { x: 112, y: 112, r: 64 },
  ];

  for (const q of queries) {
    const pad = 34; // max entity radius
    const found = grid.queryRadius(q.x, q.y, q.r + pad);
    const hitIds = new Set(
      found
        .filter((e) => Math.hypot(e.x - q.x, e.y - q.y) <= q.r + e.radius)
        .map((e) => e.id),
    );
    const expectedIds = new Set(
      entities
        .filter((e) => Math.hypot(e.x - q.x, e.y - q.y) <= q.r + e.radius)
        .map((e) => e.id),
    );
    assert.deepEqual(hitIds, expectedIds, `SpatialGrid2D mismatch for query (${q.x}, ${q.y}, r=${q.r})`);
  }

  // Verify rebuild clears stale items cleanly across frames
  grid.rebuild([entities[0]]);
  const afterRebuild = grid.queryRadius(entities[0].x, entities[0].y, 50);
  assert.equal(afterRebuild.length, 1);
  assert.equal(afterRebuild[0].id, entities[0].id);
});

test('Imperium buildProvincesByOwner and single-pass buildAllNationResourceSummaries match per-nation scans 100%', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'imperium-perf-test-'));
  const outFile = join(tempDir, 'imperium-bundle.mjs');
  try {
    await build({
      stdin: {
        contents: `
          export { createNewCampaign, buildProvincesByOwner, buildAllNationResourceSummaries } from './src/games/imperium-ages/engine.ts';
          export { getNationResourceSummary } from './src/games/imperium-ages/expansionEngine.ts';
        `,
        resolveDir: resolve('.'),
        loader: 'ts',
      },
      outfile: outFile,
      bundle: true,
      format: 'esm',
      platform: 'node',
    });

    const {
      createNewCampaign,
      buildProvincesByOwner,
      buildAllNationResourceSummaries,
      getNationResourceSummary,
    } = await import(pathToFileURL(outFile).href);

    const state = createNewCampaign('1444', undefined, 'normal', 'normal');
    const byOwner = buildProvincesByOwner(state);
    const allSummaries = buildAllNationResourceSummaries(state);

    let totalIndexed = 0;
    for (const list of byOwner.values()) totalIndexed += list.length;
    const ownedProvinces = Object.values(state.provinces).filter((p) => !p.isSea && Boolean(p.ownerId));
    assert.equal(totalIndexed, ownedProvinces.length);

    const activeNations = Object.values(state.nations)
      .filter((n) => !n.eliminated)
      .slice(0, 25);
    assert.ok(activeNations.length >= 10);

    for (const nation of activeNations) {
      const fast = allSummaries.get(nation.id);
      const direct = getNationResourceSummary(state, nation.id);
      assert.deepEqual(fast, direct, `Resource summary mismatch for nation ${nation.id}`);
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Among Sun cached door occluders accurately block & reopen line-of-sight and visibility polygon', () => {
  const targetRoom = LOCKABLE_ROOMS[0];
  assert.ok(targetRoom, 'Expected at least one lockable room');
  const caf = ROOMS.find((r) => r.id === 'cafeteria');
  assert.ok(caf, 'Expected cafeteria room');
  // Open floor segment right inside Cafeteria at center
  const cx = caf.center.x;
  const cy = caf.center.y;
  const locked = [
    {
      doorId: 'test_door_1',
      roomId: targetRoom,
      x: cx - 10,
      y: cy - 40,
      w: 20,
      h: 80,
      until: 9999,
      lockedAt: 0,
    },
  ];
  const ax = cx - 45;
  const ay = cy;
  const bx = cx + 45;
  const by = cy;

  // Unlocked: line of sight across open Cafeteria space is clear
  assert.equal(hasLineOfSight(ax, ay, bx, by, 400, []), true);

  // Locked: cached door occluder blocks line of sight across door rect
  assert.equal(hasLineOfSight(ax, ay, bx, by, 400, locked), false);
  // Repeated call hits occluder cache and stays false
  assert.equal(hasLineOfSight(ax, ay, bx, by, 400, locked), false);

  // Visibility polygon computes cleanly with locked doors
  const poly = computeVisibilityPolygon(ax, ay, 360, locked);
  assert.ok(Array.isArray(poly) && poly.length >= 32);

  // Unlocked again: cache invalidates and line of sight reopens
  assert.equal(hasLineOfSight(ax, ay, bx, by, 400, []), true);
});
