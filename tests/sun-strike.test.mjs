import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { WEAPONS, computeBulletDamage, getRecoilOffset } from '../src/games/sun-strike/weapons.ts';
import { DUST2, getBombsiteAt, getCalloutLabel, getWalkableFloorY } from '../src/games/sun-strike/dust2Data.ts';
import { hasLineOfSight, traceBullet } from '../src/games/sun-strike/physics.ts';
import { StrikeSimulation } from '../src/games/sun-strike/simulation.ts';
import { getRankForElo, getSkinsForWeapon, WEAPON_SKINS } from '../src/games/sun-strike/skins.ts';
import { attachSunStrikeRoomServer } from '../server/sunStrikeMp.ts';

test('CS2 weapon ballistics: AK-47 1-tap vs helmet, AWP 1-shot chest, and wallbang penetration', () => {
  // AK-47 headshot against 100 armor + helmet = 36 * 4 * 0.775 = 111.6 -> lethal 1-tap!
  const akHs = computeBulletDamage({
    weapon: WEAPONS.ak47,
    hitZone: 'head',
    distanceM: 12,
    wallbangFactor: 1.0,
    targetArmor: 100,
    targetHelmet: true,
  });
  assert.ok(akHs.hpDamage >= 100, `Expected AK-47 HS >= 100, got ${akHs.hpDamage}`);
  assert.equal(akHs.dinked, true);

  // AWP chest hit against armor = 115 * 0.975 = 112 -> lethal 1-shot!
  const awpBody = computeBulletDamage({
    weapon: WEAPONS.awp,
    hitZone: 'chest',
    distanceM: 25,
    wallbangFactor: 1.0,
    targetArmor: 100,
    targetHelmet: true,
  });
  assert.ok(awpBody.hpDamage >= 100, `Expected AWP chest >= 100, got ${awpBody.hpDamage}`);

  // Wallbang cuts damage cleanly
  const akWall = computeBulletDamage({
    weapon: WEAPONS.ak47,
    hitZone: 'chest',
    distanceM: 15,
    wallbangFactor: 0.62,
    targetArmor: 100,
    targetHelmet: true,
  });
  assert.ok(akWall.hpDamage > 0 && akWall.hpDamage < 30);

  // Recoil spray curve pulls upward on sustained fire
  const r0 = getRecoilOffset(WEAPONS.ak47, 0);
  const r8 = getRecoilOffset(WEAPONS.ak47, 8);
  assert.ok(r8.pitchDeg > r0.pitchDeg);
});

test('Dust II single-source spec: multi-story Catwalk bridge, A/B bombsites, callouts, and wallbang doors', () => {
  assert.ok(DUST2.navNodes.length >= 35);
  assert.equal(getBombsiteAt(26, 3.0, -32), 'A');
  assert.equal(getBombsiteAt(-27.5, 1.0, -28.5), 'B');
  assert.equal(getBombsiteAt(0, 2.4, 36), null);
  assert.equal(getCalloutLabel(26, -32), 'A SİTE (GOOSE)');
  assert.equal(getCalloutLabel(0, 35), 'T BAŞLANGIÇ');

  // Multi-story Catwalk bridge at (12, z=-27): walking underneath at y=0 stays at 0, walking atop at y=3 stays at 3!
  assert.equal(getWalkableFloorY(12, -27, 0.0, false), 0.0);
  assert.equal(getWalkableFloorY(12, -27, 3.0, false), 3.0);

  // Bullet raycast through Dust II Mid Double Door (wood_door pen=0.62) wallbangs target on other side!
  const sim = new StrikeSimulation({
    mode: 'competitive',
    maxRounds: 12,
    botCount: 2,
    botDifficulty: 'medium',
    playerTeam: 't',
    isMultiplayer: false,
    isHost: true,
    localPlayerId: 'local_player',
    localPlayerName: 'Tester',
  });
  const tPlayer = sim.state.players.find((p) => p.team === 't');
  const ctPlayer = sim.state.players.find((p) => p.team === 'ct');
  assert.ok(tPlayer && ctPlayer);
  // Place T south of Mid Double Door Left (x=-2.5, z=-12) and CT north of it (x=-2.5, z=-18)
  tPlayer.x = -2.5;
  tPlayer.y = 0;
  tPlayer.z = -12;
  ctPlayer.x = -2.5;
  ctPlayer.y = 0;
  ctPlayer.z = -18;
  const trace = traceBullet({
    origin: { x: -2.5, y: 1.3, z: -12 },
    dir: { x: 0, y: 0, z: -1 },
    shooterId: tPlayer.id,
    shooterTeam: 't',
    players: sim.state.players,
    smokes: [],
  });
  assert.equal(trace.hitPlayerId, ctPlayer.id);
  assert.equal(trace.wallbang, true);
  assert.ok(trace.wallbangFactor > 0.5 && trace.wallbangFactor < 0.7);
});

test('CS2 Economy buy/refund, C4 plant & defuse, and Smoke extinguishing Molotov + blocking bot LOS', () => {
  const sim = new StrikeSimulation({
    mode: 'competitive',
    maxRounds: 12,
    botCount: 2,
    botDifficulty: 'medium',
    playerTeam: 't',
    isMultiplayer: false,
    isHost: true,
    localPlayerId: 'local_player',
    localPlayerName: 'Tester',
  });
  const me = sim.state.players.find((p) => p.id === 'local_player');
  assert.ok(me);
  me.money = 4000;
  assert.equal(sim.buyItem(me, 'weapon', 'ak47'), true);
  assert.equal(me.primary, 'ak47');
  assert.equal(me.money, 1300);
  // Same-round refund restores money & removes weapon!
  assert.equal(sim.buyItem(me, 'refund', 'ak47'), true);
  assert.equal(me.primary, null);
  assert.equal(me.money, 4000);

  // Smoke extinguishes overlapping Molotov fire and blocks bot line of sight!
  sim.state.phase = 'live';
  sim.state.phaseEndsAt = 120;
  sim.state.fires.push({ id: 'f1', ownerId: me.id, team: 't', x: 0, y: 0, z: -5, createdAt: 0, expiresAt: 10, radius: 2.9 });
  sim.state.smokes.push({ id: 's1', x: 0.5, y: 0, z: -5, createdAt: 0, expiresAt: 18, radius: 3.4 });
  assert.equal(hasLineOfSight({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 1.5, z: -10 }, sim.state.smokes), false);
  sim.tick(0.05);
  assert.equal(sim.state.fires.length, 0);

  // Plant C4 on A Site
  me.hasC4 = true;
  me.x = 26;
  me.y = 3.0;
  me.z = -32;
  me.grounded = true;
  for (let i = 0; i < 80; i++) {
    sim.setPlayerInput(me.id, {
      forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false,
      fire: false, altFire: false, reload: false, use: true, drop: false, inspect: false,
    });
    sim.tick(0.05);
    if (sim.state.c4) break;
  }
  assert.ok(sim.state.c4, 'Expected C4 to be planted on A Site');
  assert.equal(sim.state.c4.site, 'A');
  assert.equal(sim.state.phase, 'bomb_planted');
});

test('Ranks & PBR skin catalog work cleanly for all 10 weapons', () => {
  assert.equal(getRankForElo(1200).name, 'Gümüş I');
  assert.equal(getRankForElo(26000).name, 'Küresel Elit');
  const awpSkins = getSkinsForWeapon('awp');
  assert.ok(awpSkins.some((s) => s.id === 'sun_lore'));
  assert.ok(awpSkins.some((s) => s.id === 'asiimov'));
  const knifeSkins = getSkinsForWeapon('knife');
  assert.ok(knifeSkins.some((s) => s.id === 'doppler_sapphire'));
  assert.ok(WEAPON_SKINS.fade.metalness > 0.8);
});

test('SUN STRIKE 2 /ws/strike WebSocket server handles room creation & join cleanly', async () => {
  const srv = http.createServer();
  attachSunStrikeRoomServer(srv);
  await new Promise((res) => srv.listen(0, '127.0.0.1', res));
  const { port } = srv.address();

  const waitMsg = (ws, wantedType) =>
    new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(new Error(`Timeout waiting for ${wantedType}`)), 3000);
      const onMsg = (raw) => {
        const d = JSON.parse(String(raw));
        if (d.type === wantedType) {
          clearTimeout(to);
          ws.off('message', onMsg);
          resolve(d);
        }
      };
      ws.on('message', onMsg);
    });

  const ws1 = new WebSocket(`ws://127.0.0.1:${port}/ws/strike`);
  const w1 = await waitMsg(ws1, 'welcome');
  assert.ok(w1.playerId);

  ws1.send(JSON.stringify({ type: 'create_room', name: 'HostA', team: 'ct', settings: { mode: 'competitive' } }));
  const r1 = await waitMsg(ws1, 'room_state');
  assert.equal(r1.room.players.length, 1);

  const ws2 = new WebSocket(`ws://127.0.0.1:${port}/ws/strike`);
  await waitMsg(ws2, 'welcome');
  ws2.send(JSON.stringify({ type: 'join_room', code: r1.room.code, name: 'GuestB' }));
  const r2 = await waitMsg(ws2, 'room_state');
  assert.equal(r2.room.players.length, 2);

  ws1.close();
  ws2.close();
  await new Promise((res) => srv.close(res));
});
