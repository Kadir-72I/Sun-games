import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTOR_RADIUS,
  findWaypointPath,
  getCafeteriaSpawnPositions,
  isPositionWalkable,
  ROOM_BY_ID,
  ROOMS,
  TASK_STATIONS,
  VENTS,
} from '../src/games/among-sun/map.ts';
import { computeVisibilityPolygon, hasLineOfSight } from '../src/games/among-sun/visibility.ts';
import { AmongSunSimulation } from '../src/games/among-sun/simulation.ts';

test('AMONG SUN map has 11 rooms, walkable spawns, valid vents, and waypoint navigation', () => {
  assert.equal(ROOMS.length, 11);
  const spawns = getCafeteriaSpawnPositions(10);
  for (const sp of spawns) {
    assert.equal(isPositionWalkable(sp.x, sp.y, ACTOR_RADIUS), true);
  }
  assert.ok(VENTS.length >= 9);
  for (const v of VENTS) {
    assert.ok(v.links.length >= 2);
  }
  const path = findWaypointPath(250, 700, 2170, 700); // Reactor -> Navigation
  assert.ok(path.length >= 4);
});

test('Raycast visibility polygon and wall line-of-sight occlusion work accurately', () => {
  // Security (590, 700) to MedBay (900, 310) is separated by walls -> blocked
  assert.equal(hasLineOfSight(590, 700, 900, 310, 600), false);
  // Same room Cafeteria open sight -> unobstructed
  assert.equal(hasLineOfSight(1180, 220, 1480, 220, 400), true);
  const poly = computeVisibilityPolygon(1330, 215, 340);
  assert.ok(poly.length >= 96);
});

test('Role masking hides Impostor identity from living Crewmates', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Kaptan', colorId: 'green', hatId: 'captain' }],
    settings: { maxPlayers: 6, impostorCount: 1, enableEngineer: true, enableScientist: true },
    forcedRoleForFirstHuman: 'crewmate',
  });
  const crewView = sim.buildViewForPlayer('p1', false);
  assert.equal(crewView.myRole, 'crewmate');
  const revealedImpostors = crewView.actors.filter(
    (a) => a.knownRole === 'impostor' || a.knownRole === 'shapeshifter',
  );
  assert.equal(revealedImpostors.length, 0);

  // Spectator view reveals all roles
  const specView = sim.buildViewForPlayer('', true);
  const specImps = specView.actors.filter(
    (a) => a.knownRole === 'impostor' || a.knownRole === 'shapeshifter',
  );
  assert.equal(specImps.length, 1);
});

function advance(sim, seconds) {
  const steps = Math.ceil(seconds / 0.05);
  for (let i = 0; i < steps; i++) sim.tick(0.05);
}

test('Kill, eyewitness bot memory, meeting vote, and Crew win flow work end-to-end', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'KatilOyuncu', colorId: 'red', hatId: 'none' }],
    settings: {
      maxPlayers: 5,
      impostorCount: 1,
      discussionSec: 2,
      votingSec: 15,
      enableShapeshifter: false,
    },
    forcedRoleForFirstHuman: 'impostor',
  });

  // Skip role reveal
  advance(sim, 4);
  assert.equal(sim.phase, 'playing');

  const killer = sim.getActor('p1');
  const crewBots = sim.actors.filter((a) => a.team === 'crew');
  const victim = crewBots[0];
  const witness = crewBots[1];

  // Place killer, victim, and witness in open Cafeteria top area
  killer.x = 1220;
  killer.y = 200;
  killer.killCooldown = 0;
  victim.x = 1250;
  victim.y = 200;
  witness.x = 1360;
  witness.y = 200;

  sim.applyAction(killer.id, { type: 'kill', targetId: victim.id });
  assert.equal(victim.alive, false);
  assert.equal(sim.bodies.length, 1);

  // Eyewitness bot must have recorded the kill!
  const witnessBrain = sim.getBrain(witness.id);
  assert.ok(witnessBrain?.sawKillTargetIds.has(killer.id));

  // Witness reports the body
  witness.x = victim.x;
  witness.y = victim.y;
  sim.applyAction(witness.id, { type: 'report_body' });
  assert.equal(sim.phase, 'meeting');
  assert.ok(sim.meeting);

  // Advance past discussion & let bots chat and vote, and human votes skip
  for (let i = 0; i < 200; i++) {
    sim.tick(0.05);
    if (sim.phase === 'meeting' && sim.simTime >= sim.meeting.discussionEndsAt && !sim.meeting.votes[killer.id]) {
      sim.applyAction(killer.id, { type: 'cast_vote', targetId: 'skip' });
    }
    if (sim.phase === 'ejecting') break;
  }

  assert.equal(sim.phase, 'ejecting');
  assert.equal(sim.ejection?.ejectedId, killer.id);
  assert.equal(sim.ejection?.wasImpostor, true);

  // Finish ejection -> Crew wins!
  advance(sim, 5);
  assert.equal(sim.phase, 'game_over');
  assert.equal(sim.gameOver?.winner, 'crew');
});

test('Completing all crew tasks triggers Crew victory', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Tamirci', colorId: 'cyan', hatId: 'none' }],
    settings: { maxPlayers: 4, impostorCount: 1 },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);
  assert.equal(sim.phase, 'playing');

  for (const a of sim.actors) {
    if (a.team !== 'crew') continue;
    for (const t of a.tasks) {
      a.x = t.x;
      a.y = t.y;
      sim.applyAction(a.id, { type: 'complete_task', taskId: t.id });
    }
  }
  assert.equal(sim.phase, 'game_over');
  assert.equal(sim.gameOver?.winner, 'crew');
});

test('AI bots immediately leave Cafeteria and actively navigate the ship', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Kaptan', colorId: 'green', hatId: 'none' }],
    settings: { maxPlayers: 6, impostorCount: 1 },
    forcedRoleForFirstHuman: 'crewmate',
  });
  const initialPositions = new Map(
    sim.actors.filter((a) => a.isBot).map((a) => [a.id, { x: a.x, y: a.y }]),
  );

  // Advance past role reveal + 4 seconds of active gameplay
  advance(sim, 7.5);
  assert.equal(sim.phase, 'playing');

  let movedBots = 0;
  for (const bot of sim.actors) {
    if (!bot.isBot) continue;
    const start = initialPositions.get(bot.id);
    const dist = Math.hypot(bot.x - start.x, bot.y - start.y);
    if (dist >= 120) movedBots++;
  }
  assert.equal(movedBots, initialPositions.size);
});

test('Shapeshifter killing in front of witness frames the disguised crewmate, never real identity', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'GercekKatil', colorId: 'cyan', hatId: 'none' }],
    settings: {
      maxPlayers: 6,
      impostorCount: 1,
      discussionSec: 2,
      votingSec: 15,
      enableShapeshifter: true,
    },
    forcedRoleForFirstHuman: 'shapeshifter',
  });
  advance(sim, 4);
  assert.equal(sim.phase, 'playing');

  const shifter = sim.getActor('p1');
  const crewBots = sim.actors.filter((a) => a.team === 'crew');
  const victim = crewBots[0];
  const witness = crewBots[1];
  const framed = crewBots[2];

  // Shift into framed crewmate while alone
  shifter.shapeshiftCooldown = 0;
  shifter.killCooldown = 0;
  sim.applyAction(shifter.id, { type: 'shapeshift', targetId: framed.id });
  assert.equal(shifter.disguise?.targetId, framed.id);

  // Kill victim right in front of witness in open Cafeteria!
  shifter.x = 1220;
  shifter.y = 200;
  victim.x = 1250;
  victim.y = 200;
  witness.x = 1350;
  witness.y = 200;
  sim.applyAction(shifter.id, { type: 'kill', targetId: victim.id });

  const witnessBrain = sim.getBrain(witness.id);
  assert.equal(witnessBrain?.sawKillTargetIds.has(framed.id), true);
  assert.equal(witnessBrain?.sawKillTargetIds.has(shifter.id), false);

  // Witness reports body -> witness must blame the FRAMED crewmate, NOT real shifter!
  witness.x = victim.x;
  witness.y = victim.y;
  sim.applyAction(witness.id, { type: 'report_body' });
  assert.equal(sim.phase, 'meeting');
  advance(sim, 12);

  const witnessChat = sim.meeting?.chat.find((m) => m.fromId === witness.id);
  assert.ok(witnessChat, 'Witness must speak in meeting');
  assert.equal(witnessChat.text.includes(framed.name), true);
  assert.equal(witnessChat.text.includes(shifter.name), false);
});

test('Accused bot defends itself in meeting chat with a reply', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Dedektif', colorId: 'blue', hatId: 'none' }],
    settings: { maxPlayers: 5, impostorCount: 1, discussionSec: 15, votingSec: 20 },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);
  assert.equal(sim.phase, 'playing');

  const human = sim.getActor('p1');
  const targetBot = sim.actors.find((a) => a.isBot && a.alive);
  assert.ok(targetBot);

  // Trigger emergency meeting
  sim.emergencyCooldownUntil = 0;
  human.x = 1330;
  human.y = 215;
  sim.applyAction(human.id, { type: 'call_emergency' });
  assert.equal(sim.phase, 'meeting');

  // Accuse the bot by name in free chat
  sim.applyAction(human.id, {
    type: 'meeting_chat',
    text: `${targetBot.name} kesin katil, atın!`,
  });

  // Advance 3.5 seconds so the bot delivers its queued defense reply
  advance(sim, 3.5);
  const botMsgs = (sim.meeting?.chat ?? []).filter((m) => m.fromId === targetBot.id);
  assert.ok(botMsgs.length >= 1, 'Accused bot should reply to defend itself');
});

test('Crew bots channel realistically at task stations instead of instant completion', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Gozlemci', colorId: 'cyan', hatId: 'none' }],
    settings: { maxPlayers: 5, impostorCount: 1, tasksPerPlayer: 7, botTaskSpeed: 'balanced' },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);
  assert.equal(sim.phase, 'playing');

  // Prevent impostors from interfering during task channeling check
  sim.sabotageCooldownUntil = 999;
  for (const a of sim.actors) {
    if (a.team === 'impostor') a.killCooldown = 999;
  }

  const crewBot = sim.actors.find((a) => a.isBot && a.team === 'crew' && a.tasks.length > 0);
  assert.ok(crewBot);
  const brain = sim.getBrain(crewBot.id);
  assert.ok(brain);

  // Place crew bot directly at the task station it is currently targeting
  const targetTask =
    crewBot.tasks.find((t) => t.id === brain.goalTaskId) ?? crewBot.tasks[0];
  brain.goalTaskId = targetTask.id;
  brain.goalX = targetTask.x;
  brain.goalY = targetTask.y;
  brain.path = [];
  brain.hasGoal = true;
  crewBot.x = targetTask.x;
  crewBot.y = targetTask.y;

  // After 1.5s the bot must still be working/channeling (not instantly completing!)
  advance(sim, 1.5);
  assert.equal(targetTask.completed, false, 'Bot must NOT complete task instantaneously');
  assert.equal(brain.activeTaskId, targetTask.id, 'Bot must actively channel at the task station');

  // After 13 more seconds the bot finishes channeling and completes the task
  advance(sim, 13);
  assert.equal(targetTask.completed, true, 'Bot should finish channeling and complete the task within ~6-12s');
});

test('Balanced 7-task pacing prevents premature 45-second task rush victory', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Kaptan', colorId: 'green', hatId: 'none' }],
    settings: { maxPlayers: 6, impostorCount: 1, tasksPerPlayer: 7, botTaskSpeed: 'balanced' },
    forcedRoleForFirstHuman: 'crewmate',
  });
  const crewMembers = sim.actors.filter((a) => a.team === 'crew');
  for (const c of crewMembers) {
    assert.equal(c.tasks.length, 7);
  }

  advance(sim, 4);
  assert.equal(sim.phase, 'playing');

  // Freeze impostor kills so we purely measure crew bot task speed over 45 seconds
  for (const a of sim.actors) {
    if (a.team === 'impostor') a.killCooldown = 999;
  }

  advance(sim, 45);
  assert.equal(sim.phase, 'playing', 'Match must still be playing after 45s with balanced 7-task pacing');
  const view = sim.buildViewForPlayer('p1', false);
  assert.ok(view.totalTasksCompleted < view.totalTasksCount);
});

test('Meeting shows typingActors and enters 2.6s voteRevealEndsAt breakdown before ejection', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Dedektif', colorId: 'blue', hatId: 'none' }],
    settings: { maxPlayers: 5, impostorCount: 1, discussionSec: 2, votingSec: 15 },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);
  const human = sim.getActor('p1');
  sim.emergencyCooldownUntil = 0;
  human.x = 1330;
  human.y = 215;
  sim.applyAction(human.id, { type: 'call_emergency' });
  assert.equal(sim.phase, 'meeting');

  advance(sim, 0.2);
  const discView = sim.buildViewForPlayer('p1', false);
  assert.ok(Array.isArray(discView.meeting?.typingActors));

  // Advance past discussion and cast votes for every alive actor
  advance(sim, 2.1);
  for (const a of sim.actors) {
    if (a.alive && !sim.meeting?.votes[a.id]) {
      sim.applyAction(a.id, { type: 'cast_vote', targetId: 'skip' });
    }
  }

  // Must enter 2.6-second vote reveal phase BEFORE ejecting!
  sim.tick(0.05);
  assert.equal(sim.phase, 'meeting');
  assert.ok(sim.meeting?.voteRevealEndsAt !== null, 'Vote reveal countdown must trigger before ejection');

  // After 2.8 seconds, transitions into ejecting
  advance(sim, 2.8);
  assert.equal(sim.phase, 'ejecting');
});

test('Turkish free-text eyewitness murder claim persuades bots to vote the accused', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Dedektif', colorId: 'cyan', hatId: 'none' }],
    settings: { maxPlayers: 6, impostorCount: 1, discussionSec: 2, votingSec: 15 },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);
  const human = sim.getActor('p1');
  const accused = sim.actors.find((a) => a.isBot && a.alive && a.team === 'crew');
  assert.ok(accused);

  sim.emergencyCooldownUntil = 0;
  human.x = 1330;
  human.y = 215;
  sim.applyAction(human.id, { type: 'call_emergency' });
  assert.equal(sim.phase, 'meeting');

  // Human writes natural Turkish eyewitness kill message!
  sim.applyAction(human.id, {
    type: 'meeting_chat',
    text: `${accused.name} tam önümde öldürdü, gözümle gördüm kesin katil!`,
  });

  // Verify crew bots heavily raised suspicion on accused
  const otherCrewBots = sim.actors.filter(
    (a) => a.isBot && a.alive && a.team === 'crew' && a.id !== accused.id,
  );
  for (const b of otherCrewBots) {
    const brain = sim.getBrain(b.id);
    assert.ok((brain?.suspicion[accused.id] ?? 0) >= 60, 'Eyewitness kill chat must spike bot suspicion');
  }

  // Advance to voting & confirm accused gets voted out!
  for (let i = 0; i < 200; i++) {
    sim.tick(0.05);
    if (sim.phase === 'meeting' && sim.simTime >= sim.meeting.discussionEndsAt && !sim.meeting.votes[human.id]) {
      sim.applyAction(human.id, { type: 'cast_vote', targetId: accused.id });
    }
    if (sim.phase === 'ejecting') break;
  }
  assert.equal(sim.phase, 'ejecting');
  assert.equal(sim.ejection?.ejectedId, accused.id);
});

test('Turkish negated accusation ("katil değil, temiz!") lowers suspicion instead of accusing', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Kaptan', colorId: 'green', hatId: 'none' }],
    settings: { maxPlayers: 5, impostorCount: 1, discussionSec: 15, votingSec: 20 },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);
  const human = sim.getActor('p1');
  const clearedBot = sim.actors.find((a) => a.isBot && a.alive && a.team === 'crew');
  assert.ok(clearedBot);

  sim.emergencyCooldownUntil = 0;
  human.x = 1330;
  human.y = 215;
  sim.applyAction(human.id, { type: 'call_emergency' });

  sim.applyAction(human.id, {
    type: 'meeting_chat',
    text: `${clearedBot.name} katil değil, atmayın temiz!`,
  });

  const listener = sim.actors.find(
    (a) => a.isBot && a.alive && a.team === 'crew' && a.id !== clearedBot.id,
  );
  assert.ok(listener);
  assert.ok((sim.getBrain(listener.id)?.suspicion[clearedBot.id] ?? 0) < 0);
});

test('Kill populates full KillCutscene metadata (killerId, victimId, animation)', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Suikastci', colorId: 'red', hatId: 'crown' }],
    settings: { maxPlayers: 5, impostorCount: 1, enableShapeshifter: false },
    forcedRoleForFirstHuman: 'impostor',
  });
  advance(sim, 4);
  const killer = sim.getActor('p1');
  const victim = sim.actors.find((a) => a.team === 'crew' && a.alive);
  assert.ok(victim);
  killer.x = 1220;
  killer.y = 200;
  killer.killCooldown = 0;
  victim.x = 1245;
  victim.y = 200;

  sim.applyAction(killer.id, { type: 'kill', targetId: victim.id });
  assert.ok(sim.killEvent);
  assert.equal(sim.killEvent.killerId, killer.id);
  assert.equal(sim.killEvent.victimId, victim.id);
  assert.ok(['knife', 'tongue', 'gun', 'neck_snap'].includes(sim.killEvent.animation));
});

test('New 4 Skeld task kinds exist in valid rooms and visual tasks are marked correctly', () => {
  const kinds = new Set(TASK_STATIONS.map((t) => t.kind));
  for (const required of [
    'unlock_manifolds',
    'calibrate_distributor',
    'stabilize_steering',
    'align_engine_output',
  ]) {
    assert.ok(kinds.has(required), `Missing task kind: ${required}`);
  }
  for (const st of TASK_STATIONS) {
    const room = ROOM_BY_ID[st.roomId];
    assert.ok(room, `Missing room for task ${st.id}`);
    assert.ok(
      st.x >= room.rect.x && st.x <= room.rect.x + room.rect.w &&
      st.y >= room.rect.y && st.y <= room.rect.y + room.rect.h,
      `Task ${st.id} is outside room ${st.roomId}`,
    );
  }
  const visualIds = TASK_STATIONS.filter((t) => t.visual).map((t) => t.id);
  assert.ok(visualIds.includes('task_medbay_scan'));
  assert.ok(visualIds.includes('task_asteroids'));
  assert.ok(visualIds.includes('task_shields'));
  assert.ok(visualIds.includes('task_chute_storage'));
  assert.ok(!visualIds.includes('task_chute_cafe'));
});

test('trigger_visual_task emits world VFX for crewmates and triggers medbay scan', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Gorevli', colorId: 'cyan', hatId: 'none' }],
    settings: { maxPlayers: 5, impostorCount: 1 },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);
  const crew = sim.getActor('p1');
  assert.ok(crew);

  sim.applyAction(crew.id, { type: 'trigger_visual_task', kind: 'clear_asteroids' });
  sim.applyAction(crew.id, { type: 'trigger_visual_task', kind: 'prime_shields' });
  sim.applyAction(crew.id, { type: 'trigger_visual_task', kind: 'empty_chute' });
  sim.applyAction(crew.id, { type: 'trigger_visual_task', kind: 'medbay_scan' });

  const fxKinds = new Set(sim.worldEffects.map((fx) => fx.kind));
  assert.ok(fxKinds.has('weapons_laser'));
  assert.ok(fxKinds.has('shields_glow'));
  assert.ok(fxKinds.has('trash_eject'));
  assert.ok(crew.medbayScanningUntil > sim.simTime);
});

test('Vent toggle records ventAnim metadata and lock_door records lockedAt + door_slam VFX', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Katil', colorId: 'red', hatId: 'none' }],
    settings: { maxPlayers: 5, impostorCount: 1, enableShapeshifter: false },
    forcedRoleForFirstHuman: 'impostor',
  });
  advance(sim, 4);
  const imp = sim.getActor('p1');
  assert.ok(imp);

  const vent = VENTS[0];
  imp.x = vent.x;
  imp.y = vent.y;
  sim.applyAction(imp.id, { type: 'vent_toggle' });
  assert.equal(imp.inVentId, vent.id);
  assert.equal(imp.ventAnimDir, 'in');
  assert.equal(imp.ventAnimVentId, vent.id);
  assert.ok(imp.ventAnimAt !== undefined);

  sim.applyAction(imp.id, { type: 'vent_toggle' });
  assert.equal(imp.inVentId, null);
  assert.equal(imp.ventAnimDir, 'out');

  sim.applyAction(imp.id, { type: 'lock_door', roomId: 'cafeteria' });
  assert.ok(sim.lockedDoors.length > 0);
  assert.ok(sim.lockedDoors[0].lockedAt !== undefined);
  assert.ok(sim.worldEffects.some((fx) => fx.kind === 'door_slam'));
});
