import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseClientMessage,
  isSafeAction,
  sendProtocolError,
  cleanPassword,
  cleanChatText,
  cleanEmote,
  validateAdminRequest,
  resolveAllowedCorsOrigin,
  MAX_CLIENT_MESSAGE_BYTES,
} from '../server/mpCommon.ts';
import { handleMpApiRequest } from '../server/mpApiRouter.ts';
import { isSupportedLanGame } from '../server/lanDiscovery.ts';
import { normalizeMpHost, buildWsUrl, getPingQuality } from '../src/engine/mpUtils.ts';
import { CANONICAL_PLAY_HOST, isSameOriginHost } from '../src/engine/mpServerPool.ts';
import { isSunStudioHttpsDomain } from '../src/engine/supabaseClient.ts';
import { generateQrMatrix } from '../src/engine/qrSvg.ts';
import { BuckshotEngine } from '../src/games/buckshot-roulette/engine.ts';

test('accepts recognized multiplayer messages including v2.0 protocol types', () => {
  const allowed = [
    'ping',
    'join_spectator',
    'player_action',
    'turn_ready',
    'sync_state',
    'match_end',
    'kick_player',
    'rematch_vote',
    'emote',
    'chat',
  ];
  for (const type of allowed) {
    assert.deepEqual(parseClientMessage(Buffer.from(JSON.stringify({ type }))), { type });
  }
});

test('rejects invalid message types and oversized payloads by default, allows custom maxBytes', () => {
  assert.equal(parseClientMessage(Buffer.from('{"type":"unknown"}')), null);
  assert.equal(parseClientMessage(Buffer.alloc(MAX_CLIENT_MESSAGE_BYTES + 1, 32)), null);

  const largePayload = JSON.stringify({
    type: 'sync_state',
    state: { blob: 'x'.repeat(MAX_CLIENT_MESSAGE_BYTES + 2048) },
  });
  assert.equal(parseClientMessage(Buffer.from(largePayload)), null);
  const parsedLarge = parseClientMessage(Buffer.from(largePayload), 1024 * 1024);
  assert.equal(parsedLarge?.type, 'sync_state');
});

test('validates safe actions and unified protocol error payloads', () => {
  assert.equal(isSafeAction({ type: 'move', dx: 1 }), true);
  assert.equal(isSafeAction(null), false);
  assert.equal(isSafeAction({ big: 'a'.repeat(40000) }), false);
  assert.equal(isSafeAction({ big: 'a'.repeat(40000) }, 128 * 1024), true);

  let payload = null;
  sendProtocolError(
    (p) => {
      payload = p;
    },
    'BAD_PASS',
    'Oda şifresi yanlış.',
  );
  assert.equal(payload.type, 'error');
  assert.equal(payload.message, 'Oda şifresi yanlış.');
  assert.equal(payload.error.code, 'BAD_PASS');
  assert.equal(payload.error.message, 'Oda şifresi yanlış.');
});

test('sanitizes passwords, chat messages, and emotes', () => {
  assert.equal(cleanPassword('  secret123  '), 'secret123');
  assert.equal(cleanChatText('  Selam\n\tDünya!  '), 'Selam Dünya!');
  assert.equal(cleanEmote('  GG! 🔥  '), 'GG! 🔥');
});

test('normalizes LAN hosts and remote tunnel URLs cleanly', () => {
  assert.equal(normalizeMpHost('http://192.168.1.25:5173/'), '192.168.1.25:5173');
  assert.equal(normalizeMpHost('https://my-room.trycloudflare.com/path'), 'wss://my-room.trycloudflare.com');
  assert.equal(buildWsUrl('192.168.1.25:5173', '/ws/brawl'), 'ws://192.168.1.25:5173/ws/brawl');
  assert.equal(
    buildWsUrl('https://my-room.trycloudflare.com', '/ws/imperium'),
    'wss://my-room.trycloudflare.com/ws/imperium',
  );
  assert.equal(getPingQuality(24).bars, 3);
  assert.equal(getPingQuality(160).bars, 1);
});

test('generates a valid offline QR matrix for invite links', () => {
  const url = 'http://192.168.1.15:5173/?game=sun-brawl&room=AB12&host=192.168.1.15:5173';
  const matrix = generateQrMatrix(url);
  assert.ok(Array.isArray(matrix) && matrix.length >= 21);
  assert.equal(matrix.length, matrix[0].length);
});

test('BuckshotEngine supports 3-4 player tables and spectator views', () => {
  const eng = new BuckshotEngine({
    mode: 'pvp_lan',
    player0Name: 'Ali',
    playerNames: ['Ali', 'Veli', 'Ayse', 'Can'],
    pvpBestOf3: false,
  });
  assert.equal(eng.state.seats.length, 4);
  const specView = eng.toPublicView(0, true);
  assert.equal(specView.isSpectator, true);
  assert.equal(specView.myIntel, null);

  // Dismiss rack reveal so turn actions can run
  eng.dismissRackReveal();
  // Force a live shell and eliminate seat 1 -> 3 players remain, stage must continue!
  eng.state.chamber = ['live', 'blank'];
  eng.state.seats[1].hp = 1;
  const res = eng.applyAction(0, { type: 'shoot', targetSeat: 1 });
  assert.equal(res.ok, true);
  assert.equal(eng.state.seats[1].hp, 0);
  assert.equal(eng.state.finished, false);
  // Turn advances clockwise skipping dead seat 1 -> seat 2
  assert.equal(eng.state.turnSeat, 2);
});

test('security: POST /api/tunnel/start rejects proxy-forwarded requests with 403', () => {
  const makeMockRes = () => {
    const out = { status: 0, headers: {}, body: '' };
    return {
      out,
      res: {
        writeHead(status, headers) {
          out.status = status;
          out.headers = headers || {};
        },
        end(chunk) {
          out.body = String(chunk || '');
        },
      },
    };
  };

  for (const headerName of ['x-forwarded-for', 'cf-connecting-ip', 'forwarded']) {
    const { out, res } = makeMockRes();
    const req = {
      method: 'POST',
      url: '/api/tunnel/start',
      headers: { [headerName]: '203.0.113.42' },
      socket: { remoteAddress: '127.0.0.1' },
    };
    const handled = handleMpApiRequest(req, res, 5173);
    assert.equal(handled, true);
    assert.equal(out.status, 403, `expected 403 when ${headerName} header is present`);
  }
});

test('security: validateAdminRequest fails closed (disabled) when ADMIN_PASSWORD is missing or short', () => {
  const prev = process.env.ADMIN_PASSWORD;
  try {
    delete process.env.ADMIN_PASSWORD;
    assert.equal(validateAdminRequest({ headers: { 'x-admin-password': 'sunstudio2026' } }), 'disabled');

    process.env.ADMIN_PASSWORD = 'short7';
    assert.equal(validateAdminRequest({ headers: { 'x-admin-password': 'short7' } }), 'disabled');

    process.env.ADMIN_PASSWORD = 'very-strong-admin-password';
    assert.equal(validateAdminRequest({ headers: { 'x-admin-password': 'wrong' } }), 'unauthorized');
    assert.equal(validateAdminRequest({ headers: { 'x-admin-password': 'very-strong-admin-password' } }), 'ok');
  } finally {
    if (prev === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prev;
  }
});

test('security & domain readiness: CORS allowlist, LAN strike discovery, canonical play host and SSO domain', () => {
  assert.equal(resolveAllowedCorsOrigin('https://play.sunstudio.com.tr'), 'https://play.sunstudio.com.tr');
  assert.equal(resolveAllowedCorsOrigin('https://sunify.sunstudio.com.tr'), 'https://sunify.sunstudio.com.tr');
  assert.equal(resolveAllowedCorsOrigin('http://localhost:5173'), 'http://localhost:5173');
  assert.equal(resolveAllowedCorsOrigin('https://evil.example.com'), null);

  assert.equal(isSupportedLanGame('strike'), true);
  assert.equal(isSupportedLanGame('unknown_game'), false);

  assert.equal(CANONICAL_PLAY_HOST, 'wss://play.sunstudio.com.tr');
  assert.equal(isSameOriginHost('wss://play.sunstudio.com.tr', 'play.sunstudio.com.tr'), true);
  assert.equal(isSameOriginHost('wss://ev.sunstudio.com.tr', 'play.sunstudio.com.tr'), false);

  assert.equal(isSunStudioHttpsDomain('https:', 'play.sunstudio.com.tr'), true);
  assert.equal(isSunStudioHttpsDomain('https:', 'sunify.sunstudio.com.tr'), true);
  assert.equal(isSunStudioHttpsDomain('http:', 'play.sunstudio.com.tr'), false);
  assert.equal(isSunStudioHttpsDomain('http:', 'localhost'), false);
});

test('admin API: /api/admin/status enforces fail-closed auth and returns full telemetry when authorized', () => {
  const makeMockRes = () => {
    const out = { status: 0, body: '' };
    return {
      out,
      res: {
        writeHead(status) {
          out.status = status;
        },
        end(chunk) {
          out.body = String(chunk || '');
        },
      },
    };
  };

  const prev = process.env.ADMIN_PASSWORD;
  try {
    delete process.env.ADMIN_PASSWORD;
    const r503 = makeMockRes();
    handleMpApiRequest(
      { method: 'GET', url: '/api/admin/status', headers: { 'x-admin-password': 'anything' }, socket: {} },
      r503.res,
      5173,
    );
    assert.equal(r503.out.status, 503);

    process.env.ADMIN_PASSWORD = 'sun-admin-test-2026';
    const r401 = makeMockRes();
    handleMpApiRequest(
      { method: 'GET', url: '/api/admin/status', headers: { 'x-admin-password': 'wrong-pw' }, socket: {} },
      r401.res,
      5173,
    );
    assert.equal(r401.out.status, 401);

    const r200 = makeMockRes();
    handleMpApiRequest(
      { method: 'GET', url: '/api/admin/status', headers: { 'x-admin-password': 'sun-admin-test-2026' }, socket: {} },
      r200.res,
      5173,
    );
    assert.equal(r200.out.status, 200);
    const json = JSON.parse(r200.out.body);
    assert.equal(json.ok, true);
    assert.ok(Array.isArray(json.logs) && json.logs.length >= 1);
    assert.ok(typeof json.maintenance?.enabled === 'boolean');
    assert.ok(typeof json.perGameStats === 'object');
    assert.ok(Array.isArray(json.leaderboard?.players));
  } finally {
    if (prev === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prev;
  }
});
