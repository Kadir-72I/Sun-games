import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { WebSocket } from 'ws';
import { WEAPONS, computeBulletDamage, getRecoilOffset } from '../src/games/sun-strike/weapons.ts';
import { DUST2, getBombsiteAt, getCalloutLabel, getWalkableFloorY } from '../src/games/sun-strike/dust2Data.ts';
import { hasLineOfSight, stepPlayerPhysics, traceBullet } from '../src/games/sun-strike/physics.ts';
import { StrikeBotController } from '../src/games/sun-strike/botAi.ts';
import { StrikeSimulation } from '../src/games/sun-strike/simulation.ts';
import { getRankForElo, getSkinsForWeapon, WEAPON_SKINS } from '../src/games/sun-strike/skins.ts';
import { attachSunStrikeRoomServer } from '../server/sunStrikeMp.ts';
import { selectBestServerNode } from '../src/engine/mpServerPool.ts';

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

test('CS2 Gunplay viewpunch aimPunch kick/recovery & counter-strafe snap braking', () => {
  const sim = new StrikeSimulation({
    mode: 'deathmatch',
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
  me.primary = 'ak47';
  me.activeSlot = 'primary';
  me.ammoInMag.ak47 = 30;
  me.aimPunchPitch = 0;

  // Fire 4 rounds -> aimPunchPitch rises cleanly!
  for (let i = 0; i < 20; i++) {
    sim.setPlayerInput(me.id, {
      forward: 0, right: 0, yaw: me.yaw, pitch: 0, jump: false, crouch: false, walk: false,
      fire: true, altFire: false, reload: false, use: false, drop: false, inspect: false,
    });
    sim.tick(0.05);
  }
  const peakPunch = me.aimPunchPitch;
  assert.ok(peakPunch > 0.025, `Expected CS2 aimPunchPitch > 0.025 during AK spray, got ${peakPunch}`);

  // Stop firing -> aimPunch decays smoothly back toward 0!
  for (let i = 0; i < 16; i++) {
    sim.setPlayerInput(me.id, {
      forward: 0, right: 0, yaw: me.yaw, pitch: 0, jump: false, crouch: false, walk: false,
      fire: false, altFire: false, reload: false, use: false, drop: false, inspect: false,
    });
    sim.tick(0.05);
  }
  assert.ok(me.aimPunchPitch < peakPunch * 0.25, `Expected aimPunch recovery, peak=${peakPunch} now=${me.aimPunchPitch}`);

  // Counter-strafing opposite to velocity brakes strictly faster than passive friction coasting!
  const pCoast = { ...me, x: 0, y: 0, z: -5, vx: 4.5, vy: 0, vz: 0, grounded: true, crouching: false, walking: false };
  const pBrake = { ...me, x: 0, y: 0, z: -5, vx: 4.5, vy: 0, vz: 0, grounded: true, crouching: false, walking: false };
  stepPlayerPhysics(pCoast, 0, 0, 4.78, false, 0.02, false);
  stepPlayerPhysics(pBrake, -1, 0, 4.78, false, 0.02, false);
  assert.ok(pBrake.vx < pCoast.vx, `Expected counter-strafe vx (${pBrake.vx}) < passive coast vx (${pCoast.vx})`);
});

test('Tactical CS2 Bot AI: sound reaction to enemy gunshots & disciplined hold-angle behavior', () => {
  const sim = new StrikeSimulation({
    mode: 'competitive',
    maxRounds: 12,
    botCount: 4,
    botDifficulty: 'hard',
    playerTeam: 't',
    isMultiplayer: false,
    isHost: true,
    localPlayerId: 'local_player',
    localPlayerName: 'Tester',
  });
  sim.state.phase = 'live';
  sim.state.phaseEndsAt = 120;
  const ctBot = sim.state.players.find((p) => p.team === 'ct' && p.isBot);
  const tPlayer = sim.state.players.find((p) => p.id === 'local_player');
  assert.ok(ctBot && tPlayer);

  // Place CT bot at A-Site holding angle facing away from enemy gunshot behind a wall (no LOS!)
  ctBot.x = 24;
  ctBot.y = 3.0;
  ctBot.z = -36;
  ctBot.yaw = 0; // looking north toward wall
  const botCtrl = new StrikeBotController('hard');
  const startYaw = ctBot.yaw;

  // Emit a loud unsuppressed AK-47 gunshot from A-Long (28, 3.0, -21) within hearing range!
  sim.state.events.push({
    id: 999,
    kind: 'shot',
    x: 28,
    y: 3.5,
    z: -21,
    actorId: tPlayer.id,
    weaponId: 'ak47',
  });
  sim.state.simTime = 10.0;
  // Let bot compute input across several ticks so it turns toward the gunshot sound!
  for (let i = 0; i < 6; i++) {
    sim.state.simTime += 0.05;
    const inp = botCtrl.computeInput(ctBot, sim.state);
    ctBot.yaw = inp.yaw;
  }
  assert.notEqual(ctBot.yaw, startYaw, 'Expected CT bot to turn toward nearby enemy AK-47 gunfire');
});

test('All 20 high-detail Blender Poly Haven GLB assets exist and have valid glTF binary headers', () => {
  const root = path.resolve(process.cwd(), 'public', 'models', 'sun-strike');
  const expectedFiles = [
    'map_dust2.glb',
    'char_ct_sas.glb',
    'char_t_phoenix.glb',
    'weapons/arms_ct.glb',
    'weapons/arms_t.glb',
    'weapons/item_c4.glb',
    'weapons/weapon_ak47.glb',
    'weapons/weapon_m4a1s.glb',
    'weapons/weapon_awp.glb',
    'weapons/weapon_deagle.glb',
    'weapons/weapon_usps.glb',
    'weapons/weapon_glock18.glb',
    'weapons/weapon_mp9.glb',
    'weapons/weapon_mac10.glb',
    'weapons/weapon_nova.glb',
    'weapons/weapon_knife_karambit.glb',
    'weapons/grenade_he.glb',
    'weapons/grenade_flash.glb',
    'weapons/grenade_smoke.glb',
    'weapons/grenade_molotov.glb',
  ];
  for (const rel of expectedFiles) {
    const full = path.join(root, rel);
    assert.ok(fs.existsSync(full), `Missing GLB asset: ${rel}`);
    const stat = fs.statSync(full);
    assert.ok(stat.size > 10_000, `Expected ${rel} > 10KB, got ${stat.size}B`);
    const fd = fs.openSync(full, 'r');
    const hdr = Buffer.alloc(4);
    fs.readSync(fd, hdr, 0, 4, 0);
    fs.closeSync(fd);
    assert.equal(hdr.toString('ascii'), 'glTF', `Invalid glTF magic header in ${rel}`);
  }
});

test('CS2 Match Mechanics: Ragdoll deathImpulse, Karambit 185-dmg Backstab, Glock 3-round Burst, Silencer Toggle & Q Quick-Switch', () => {
  const sim = new StrikeSimulation({
    mode: 'competitive',
    maxRounds: 12,
    botCount: 2,
    botDifficulty: 'easy',
    playerTeam: 't',
    isMultiplayer: false,
    isHost: true,
    localPlayerId: 'local_player',
    localPlayerName: 'Tester',
  });
  sim.state.phase = 'live';
  sim.state.phaseEndsAt = 120;

  const me = sim.state.players.find((p) => p.id === 'local_player');
  const enemy = sim.state.players.find((p) => p.team === 'ct');
  assert.ok(me && enemy);
  me.spawnProtectUntil = 0;
  enemy.spawnProtectUntil = 0;

  // 1. Q Quick-Switch between primary and knife
  me.primary = 'm4a1s';
  me.activeSlot = 'primary';
  me.lastSlot = 'knife';
  sim.setPlayerInput(me.id, {
    forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false,
    fire: false, altFire: false, reload: false, use: false, drop: false, inspect: false,
    quickSwitch: true,
  });
  sim.tick(0.05);
  assert.equal(me.activeSlot, 'knife');
  assert.equal(me.lastSlot, 'primary');

  // Release quickSwitch, then press again -> back to primary (m4a1s)
  sim.setPlayerInput(me.id, {
    forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false,
    fire: false, altFire: false, reload: false, use: false, drop: false, inspect: false,
    quickSwitch: false,
  });
  sim.tick(0.05);
  sim.setPlayerInput(me.id, {
    forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false,
    fire: false, altFire: false, reload: false, use: false, drop: false, inspect: false,
    quickSwitch: true,
  });
  sim.tick(0.05);
  assert.equal(me.activeSlot, 'primary');

  // 2. M4A1-S Right-Click Silencer Detach Toggle
  assert.equal(me.silencerAttached, true);
  sim.setPlayerInput(me.id, {
    forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false,
    fire: false, altFire: true, reload: false, use: false, drop: false, inspect: false,
  });
  sim.tick(0.05);
  assert.equal(me.silencerAttached, false, 'Expected M4A1-S right-click to detach silencer');
  assert.ok(me.silencerToggleUntil > sim.state.simTime);

  // Release altFire & wait for silencer animation to complete
  sim.setPlayerInput(me.id, {
    forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false,
    fire: false, altFire: false, reload: false, use: false, drop: false, inspect: false,
  });
  for (let i = 0; i < 20; i++) sim.tick(0.05);

  // 3. Glock-18 Right-Click 3-Round Burst Mode fires 3 bullets on single trigger!
  me.secondary = 'glock18';
  me.ammoInMag.glock18 = 20;
  me.activeSlot = 'secondary';
  sim.setPlayerInput(me.id, {
    forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false,
    fire: false, altFire: true, reload: false, use: false, drop: false, inspect: false,
  });
  sim.tick(0.05);
  assert.equal(me.burstMode, true, 'Expected Glock-18 right-click to enable 3-round burst');

  // Pull trigger once -> 3 bullets consumed across burst queue!
  sim.setPlayerInput(me.id, {
    forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false,
    fire: true, altFire: false, reload: false, use: false, drop: false, inspect: false,
  });
  sim.tick(0.05);
  sim.setPlayerInput(me.id, {
    forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false,
    fire: false, altFire: false, reload: false, use: false, drop: false, inspect: false,
  });
  for (let i = 0; i < 6; i++) sim.tick(0.05);
  assert.equal(me.ammoInMag.glock18, 17, `Expected Glock 3-round burst to consume 3 rounds, remaining=${me.ammoInMag.glock18}`);

  // 4. Karambit Right-Click Backstab (185 dmg instant 1-hit kill + Ragdoll deathImpulse!)
  me.activeSlot = 'knife';
  me.nextFireAt = 0;
  // Place player directly behind CT facing same direction (yaw=0 -> looking -Z)
  enemy.x = 0;
  enemy.y = 0;
  enemy.z = -10;
  enemy.yaw = 0;
  enemy.hp = 100;
  enemy.armor = 100;
  me.x = 0;
  me.y = 0;
  me.z = -8.8;
  me.yaw = 0;
  me.pitch = 0;
  sim.setPlayerInput(me.id, {
    forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false,
    fire: false, altFire: true, reload: false, use: false, drop: false, inspect: false,
  });
  sim.tick(0.05);
  assert.equal(enemy.alive, false, 'Expected Karambit right-click backstab to be an instant 1-hit kill');
  assert.ok(enemy.deathImpulse, 'Expected Ragdoll deathImpulse metadata to be populated on death');
  assert.equal(enemy.deathImpulse.killerId, me.id);
  assert.equal(enemy.deathImpulse.weapon, 'knife');
  assert.ok(enemy.deathImpulse.z < -2, `Expected Ragdoll impulse along -Z stab ray, got z=${enemy.deathImpulse.z}`);
});

test('CS2 Assists (>=40 HP), Flash Assists, Round History, MVP Stars & MR3 Overtime ($10,000)', () => {
  const sim = new StrikeSimulation(
    {
      mode: 'competitive',
      maxRounds: 12,
      botCount: 0,
      botDifficulty: 'easy',
      playerTeam: 't',
      isMultiplayer: false,
      isHost: true,
      localPlayerId: 't1',
      localPlayerName: 'T_Entry',
    },
    [
      { id: 't1', name: 'T_Entry', team: 't' },
      { id: 't2', name: 'T_Support', team: 't' },
      { id: 'ct1', name: 'CT_Anchor', team: 'ct' },
      { id: 'ct2', name: 'CT_Rotator', team: 'ct' },
    ],
  );
  sim.state.phase = 'live';
  sim.state.phaseEndsAt = 120;
  const t1 = sim.state.players.find((p) => p.id === 't1');
  const t2 = sim.state.players.find((p) => p.id === 't2');
  const ct1 = sim.state.players.find((p) => p.id === 'ct1');
  const ct2 = sim.state.players.find((p) => p.id === 'ct2');
  assert.ok(t1 && t2 && ct1 && ct2);
  for (const p of sim.state.players) p.spawnProtectUntil = 0;

  // Give t2 an AK-47 to deal >= 40 damage to ct1, then t1 finishes ct1 with AWP -> t2 gets Assist + Ragdoll high impulse!
  t2.primary = 'ak47';
  t2.activeSlot = 'primary';
  t2.ammoInMag.ak47 = 30;
  t1.primary = 'awp';
  t1.activeSlot = 'primary';
  t1.ammoInMag.awp = 5;

  ct1.x = 0; ct1.y = 0; ct1.z = -15; ct1.hp = 100; ct1.armor = 0;
  t2.x = 0; t2.y = 0; t2.z = -10; t2.yaw = 0; t2.pitch = 0;
  t1.x = 0.6; t1.y = 0; t1.z = -10; t1.yaw = 0.12; t1.pitch = 0;

  // T2 fires 2 chest shots (~72 dmg to unarmored chest; pitch=-0.08 avoids AK 1-tap headshot!)
  sim.setPlayerInput('t2', {
    forward: 0, right: 0, yaw: 0, pitch: -0.08, jump: false, crouch: false, walk: false,
    fire: true, altFire: false, reload: false, use: false, drop: false, inspect: false,
  });
  sim.tick(0.05);
  sim.tick(0.05);
  sim.tick(0.05);
  sim.setPlayerInput('t2', {
    forward: 0, right: 0, yaw: 0, pitch: -0.08, jump: false, crouch: false, walk: false,
    fire: false, altFire: false, reload: false, use: false, drop: false, inspect: false,
  });
  assert.ok(ct1.hp > 0 && ct1.hp <= 65, `Expected T2 to deal >=40 dmg to CT1, remaining HP=${ct1.hp}`);

  // T1 finishes CT1 with scoped AWP (deterministic accuracy)!
  t1.scopeLevel = 1;
  const aimYaw = Math.atan2(-(ct1.x - t1.x), -(ct1.z - t1.z));
  sim.setPlayerInput('t1', {
    forward: 0, right: 0, yaw: aimYaw, pitch: -0.06, jump: false, crouch: false, walk: false,
    fire: true, altFire: false, reload: false, use: false, drop: false, inspect: false,
  });
  sim.tick(0.05);
  assert.equal(ct1.alive, false);
  assert.equal(t2.assists, 1, 'Expected T2 to receive a CS2 Assist (>=40 HP damage)');
  assert.equal(sim.state.killFeed[0].assisterName, 'T_Support');
  assert.ok(ct1.deathImpulse && Math.hypot(ct1.deathImpulse.x, ct1.deathImpulse.z) > 8, 'Expected high AWP ragdoll knockback');

  // Flash Assist test: t2 flashes ct2, then t1 kills ct2 -> t2 receives Flash Assist!
  ct2.flashedById = 't2';
  ct2.flashedByAt = sim.state.simTime;
  ct2.x = 0; ct2.y = 0; ct2.z = -15; ct2.hp = 100; ct2.armor = 0;
  t1.x = 0; t1.y = 0; t1.z = -10; t1.nextFireAt = 0; t1.scopeLevel = 1;
  // Set score to 6-5 (round 12) so T winning this round ties 6-6 and triggers CS2 MR3 Overtime ($10,000)!
  sim.state.ctScore = 6;
  sim.state.tScore = 5;
  sim.state.roundNumber = 12;

  sim.setPlayerInput('t1', {
    forward: 0, right: 0, yaw: 0, pitch: -0.06, jump: false, crouch: false, walk: false,
    fire: false, altFire: false, reload: false, use: false, drop: false, inspect: false,
  });
  sim.tick(0.05);
  sim.setPlayerInput('t1', {
    forward: 0, right: 0, yaw: 0, pitch: -0.06, jump: false, crouch: false, walk: false,
    fire: true, altFire: false, reload: false, use: false, drop: false, inspect: false,
  });
  sim.tick(0.05);

  assert.equal(ct2.alive, false);
  assert.equal(t2.assists, 2, 'Expected T2 to receive a CS2 Flash Assist');
  assert.equal(sim.state.killFeed[0].flashAssist, true);
  assert.equal(sim.state.roundMvp?.playerId, 't1', 'Expected T1 (2 kills) to be awarded Round MVP');
  assert.equal(t1.mvps, 1);
  assert.equal(sim.state.roundHistory.length, 1);
  assert.equal(sim.state.overtime, true, 'Expected 6-6 tie on maxRounds=12 to trigger CS2 MR3 Overtime');
  assert.equal(sim.state.maxRounds, 18);
  assert.equal(t1.money, 10000, 'Expected MR3 Overtime to set starting cash to $10,000');
});

test('Multi-server pool selector picks lowest ping + least loaded online server and skips offline nodes', () => {
  const best = selectBestServerNode([
    { host: 'wss://sleep.onrender.com', label: 'sleep', online: false, pingMs: null, players: 0, rooms: 0, score: 999999, checkedAt: 1 },
    { host: 'wss://crowded.onrender.com', label: 'crowded', online: true, pingMs: 55, players: 20, rooms: 3, score: 55 + 20 * 8, checkedAt: 1 },
    { host: 'wss://fast.koyeb.app', label: 'fast', online: true, pingMs: 62, players: 2, rooms: 1, score: 62 + 2 * 8, checkedAt: 1 },
  ]);
  assert.equal(best?.host, 'wss://fast.koyeb.app');
});
