import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { computeEloDelta, getRankTier, LeaderboardStore } from '../server/leaderboardStore.ts';
import { createRateLimiter, createReconnectToken } from '../server/mpCommon.ts';
import { extractTunnelUrl } from '../server/tunnelManager.ts';
import { computeBackoffMs, SnapshotInterpolator } from '../src/engine/mpNet.ts';

test('ELO calculation and rank tier thresholds work accurately', () => {
  assert.equal(getRankTier(900), 'Bronz');
  assert.equal(getRankTier(1000), 'Gümüş');
  assert.equal(getRankTier(1150), 'Altın');
  assert.equal(getRankTier(1350), 'Platin');
  assert.equal(getRankTier(1550), 'Elmas');
  assert.equal(getRankTier(1750), 'DoomLord');

  const winDelta = computeEloDelta(1000, 1000, 1, 24);
  const loseDelta = computeEloDelta(1000, 1000, 0, 24);
  assert.equal(winDelta, 12);
  assert.equal(loseDelta, -12);
});

test('LeaderboardStore records matches, deduplicates matchId, and persists to disk', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sun-lb-'));
  const filePath = path.join(tmpDir, 'lb.json');
  const store = new LeaderboardStore(filePath);

  const res1 = store.recordMatch({
    matchId: 'm_001',
    game: 'among',
    participants: [
      { id: 'u1', name: 'Ali', won: true },
      { id: 'u2', name: 'Veli', won: false },
    ],
  });
  assert.equal(res1.ok, true);
  assert.equal(res1.deltas.u1, 12);
  assert.equal(res1.deltas.u2, -12);

  // Duplicate matchId must be ignored
  const dup = store.recordMatch({
    matchId: 'm_001',
    game: 'among',
    participants: [
      { id: 'u1', name: 'Ali', won: true },
      { id: 'u2', name: 'Veli', won: false },
    ],
  });
  assert.equal(dup.duplicate, true);
  store.flush();

  const reloaded = new LeaderboardStore(filePath);
  const lb = reloaded.getLeaderboard('among', 10);
  assert.equal(lb.players.length, 2);
  assert.equal(lb.players[0].id, 'u1');
  assert.equal(lb.players[0].elo, 1012);
  assert.equal(lb.recentMatches.length, 1);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('createReconnectToken and createRateLimiter enforce uniqueness and window caps', () => {
  const t1 = createReconnectToken();
  const t2 = createReconnectToken();
  assert.notEqual(t1, t2);
  assert.equal(t1.length, 24);

  const limiter = createRateLimiter(2, 1000);
  assert.equal(limiter.allow('sock1', 100), true);
  assert.equal(limiter.allow('sock1', 200), true);
  assert.equal(limiter.allow('sock1', 300), false);
  assert.equal(limiter.allow('sock1', 1201), true);
});

test('extractTunnelUrl parses Cloudflare and localhost.run HTTPS URLs', () => {
  assert.equal(
    extractTunnelUrl('INF Your quick Tunnel is at https://my-doom-test.trycloudflare.com ok'),
    'https://my-doom-test.trycloudflare.com',
  );
  assert.equal(
    extractTunnelUrl('tunneled with tls https://abc123.lhr.life'),
    'https://abc123.lhr.life',
  );
  assert.equal(extractTunnelUrl('no url here'), null);
});

test('computeBackoffMs stays bounded and SnapshotInterpolator lerps smoothly with teleport snap', () => {
  const b0 = computeBackoffMs(0, 1000, 5000);
  assert.ok(b0 >= 850 && b0 <= 1150);
  const b10 = computeBackoffMs(10, 1000, 5000);
  assert.ok(b10 >= 4250 && b10 <= 5750);

  const interp = new SnapshotInterpolator(50, 200);
  interp.push([{ id: 'p1', x: 0, y: 0 }], 1000);
  interp.push([{ id: 'p1', x: 100, y: 0 }], 1100);
  const mid = interp.sample(1100); // renderTs = 1050 -> alpha = 0.5
  assert.equal(Math.round(mid[0].x), 50);

  // Teleport jump > snapDistance snaps immediately
  interp.push([{ id: 'p1', x: 900, y: 0 }], 1200);
  const jumped = interp.sample(1200);
  assert.equal(jumped[0].x, 900);
});
