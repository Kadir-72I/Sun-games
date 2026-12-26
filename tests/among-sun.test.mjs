import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AMONG_MUSIC_TRACKS,
  AmongSunAudio,
  getCrossfadeSeconds,
} from '../src/games/among-sun/audio.ts';
import {
  ACTOR_RADIUS,
  CAFETERIA_TABLE,
  findWaypointPath,
  getCafeteriaSpawnPositions,
  isPositionWalkable,
  LOCKABLE_ROOMS,
  MAP_HEIGHT,
  MAP_WIDTH,
  ROOM_BY_ID,
  ROOMS,
  SABOTAGE_PANELS,
  SECURITY_CAMERAS,
  TASK_STATIONS,
  VENT_BY_ID,
  VENTS,
  WAYPOINT_BY_ID,
  WAYPOINTS,
} from '../src/games/among-sun/map.ts';
import { computeVisibilityPolygon, hasLineOfSight } from '../src/games/among-sun/visibility.ts';
import { AMONG_PETS, AMONG_SKINS } from '../src/games/among-sun/constants.ts';
import {
  applyClaimToBotBrains,
  MAX_BOT_MESSAGES_PER_MEETING,
  parseFreeChatForBots,
  queueBotReply,
  recordBotSentMeetingMessage,
  resetBotForMeeting,
} from '../src/games/among-sun/botAi.ts';
import { PetFollowerTracker } from '../src/games/among-sun/cosmeticsRenderer.ts';
import { reconcileDropshipActors } from '../src/games/among-sun/dropshipState.ts';
import { computeAmongCameraZoom, screenToWorldAmong } from '../src/games/among-sun/renderer.ts';
import {
  drawDynamicShipDetails,
  drawRoomCeilingLights,
  getStaticShipCanvas,
  resetStaticShipCache,
} from '../src/games/among-sun/shipArt.ts';
import { AmongSunSimulation } from '../src/games/among-sun/simulation.ts';
import { parseClientMessage } from '../server/mpCommon.ts';

test('AMONG SUN 14-room chamfered Skeld map integrity: walkability, BFS connectivity, 14 symmetric vents, and 4 corridor cameras', () => {
  // 1) All 14 authentic Skeld rooms defined
  assert.equal(ROOMS.length, 14);
  for (const id of [
    'cafeteria',
    'weapons',
    'o2',
    'navigation',
    'shields',
    'communications',
    'storage',
    'admin',
    'electrical',
    'lower_engine',
    'reactor',
    'security',
    'upper_engine',
    'medbay',
  ]) {
    assert.ok(ROOM_BY_ID[id], `Missing Skeld room: ${id}`);
  }
  assert.equal(LOCKABLE_ROOMS.length, 7);

  // Every room center is walkable
  for (const r of ROOMS) {
    assert.equal(
      isPositionWalkable(r.center.x, r.center.y, ACTOR_RADIUS),
      true,
      `Room center not walkable for ${r.id} (${r.center.x}, ${r.center.y})`,
    );
  }

  // Cafeteria spawns (10 players) are all walkable
  const spawns = getCafeteriaSpawnPositions(10);
  for (const sp of spawns) {
    assert.equal(
      isPositionWalkable(sp.x, sp.y, ACTOR_RADIUS),
      true,
      `Spawn not walkable (${sp.x}, ${sp.y})`,
    );
  }

  // Chamfered 45-degree corner outside Cafeteria octagon must NOT be walkable
  assert.equal(isPositionWalkable(1135, 85, ACTOR_RADIUS), false);

  // All 12 task kinds present and every task station walkable
  const taskKinds = new Set(TASK_STATIONS.map((t) => t.kind));
  assert.equal(taskKinds.size, 12, 'All 12 Skeld task kinds must be present');
  for (const st of TASK_STATIONS) {
    assert.equal(
      isPositionWalkable(st.x, st.y, ACTOR_RADIUS),
      true,
      `Task station ${st.id} (${st.x}, ${st.y}) not walkable`,
    );
  }

  // All 4 sabotage kinds present and every sabotage panel walkable
  const sabKinds = new Set(SABOTAGE_PANELS.map((p) => p.kind));
  assert.equal(sabKinds.size, 4, 'All 4 sabotage kinds must be present');
  for (const sp of SABOTAGE_PANELS) {
    assert.equal(
      isPositionWalkable(sp.x, sp.y, ACTOR_RADIUS),
      true,
      `Sabotage panel ${sp.id} (${sp.x}, ${sp.y}) not walkable`,
    );
  }

  // 14 symmetric Skeld vents (4 networks: two 3-way triangles + four 2-way pairs), all walkable
  assert.equal(VENTS.length, 14);
  for (const v of VENTS) {
    assert.equal(
      isPositionWalkable(v.x, v.y, ACTOR_RADIUS),
      true,
      `Vent ${v.id} (${v.x}, ${v.y}) not walkable`,
    );
    assert.ok(v.links.length >= 1, `Vent ${v.id} must have >=1 link`);
    for (const targetId of v.links) {
      const target = VENT_BY_ID[targetId];
      assert.ok(target, `Vent ${v.id} links to unknown vent ${targetId}`);
      assert.equal(
        target.links.includes(v.id),
        true,
        `Vent link ${v.id} <-> ${targetId} must be symmetric`,
      );
    }
  }

  // 4 authentic corridor CCTV cameras at valid walkable corridor coordinates
  assert.equal(SECURITY_CAMERAS.length, 4);
  for (const cam of SECURITY_CAMERAS) {
    assert.equal(
      isPositionWalkable(cam.x, cam.y, ACTOR_RADIUS),
      true,
      `Camera ${cam.id} (${cam.x}, ${cam.y}) not in walkable corridor`,
    );
  }

  // All WAYPOINTS walkable & 100% connected graph via BFS from Cafeteria!
  for (const wp of WAYPOINTS) {
    assert.equal(
      isPositionWalkable(wp.x, wp.y, ACTOR_RADIUS),
      true,
      `Waypoint ${wp.id} (${wp.x}, ${wp.y}) not walkable`,
    );
    for (const nId of wp.neighbors) {
      assert.ok(WAYPOINT_BY_ID[nId], `Waypoint ${wp.id} references missing neighbor ${nId}`);
    }
  }
  const visited = new Set(['wp_cafe_n']);
  const queue = ['wp_cafe_n'];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const next of WAYPOINT_BY_ID[cur].neighbors) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  assert.equal(visited.size, WAYPOINTS.length, 'WAYPOINTS graph must be 100% connected');

  // BFS from Cafeteria reaches all 14 rooms, all task stations, and all sabotage panels
  const cafe = ROOM_BY_ID.cafeteria.center;
  for (const r of ROOMS) {
    const path = findWaypointPath(cafe.x, cafe.y, r.center.x, r.center.y);
    assert.ok(path.length >= 1, `No waypoint path from Cafeteria to ${r.id}`);
  }
  for (const st of TASK_STATIONS) {
    const path = findWaypointPath(cafe.x, cafe.y, st.x, st.y);
    assert.ok(path.length >= 1, `No waypoint path to task ${st.id}`);
  }
  for (const sp of SABOTAGE_PANELS) {
    const path = findWaypointPath(cafe.x, cafe.y, sp.x, sp.y);
    assert.ok(path.length >= 1, `No waypoint path to sabotage panel ${sp.id}`);
  }
  const crossPath = findWaypointPath(265, 765, 2560, 692); // Reactor -> Navigation
  assert.ok(crossPath.length >= 6);
});

test('Raycast visibility polygon, Electrical blind divider occlusion, and wall line-of-sight work accurately', () => {
  // Security (695, 772) to MedBay (968, 680) is separated by walls -> blocked
  assert.equal(hasLineOfSight(695, 772, 968, 680, 600), false);
  // Electrical entry (952, 1210) to Electrical back alcove (1088, 955) is blocked by interior blind divider!
  assert.equal(hasLineOfSight(952, 1210, 1088, 955, 450), false);
  // Same room Cafeteria open sight across north walkway -> unobstructed
  assert.equal(hasLineOfSight(1290, 235, 1520, 235, 400), true);
  const poly = computeVisibilityPolygon(CAFETERIA_TABLE.x, CAFETERIA_TABLE.y - 110, 340);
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
  killer.x = 1310;
  killer.y = 235;
  killer.killCooldown = 0;
  victim.x = 1340;
  victim.y = 235;
  witness.x = 1440;
  witness.y = 235;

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
  shifter.x = 1310;
  shifter.y = 235;
  victim.x = 1340;
  victim.y = 235;
  witness.x = 1440;
  witness.y = 235;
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
  human.x = CAFETERIA_TABLE.x;
  human.y = CAFETERIA_TABLE.y - 110;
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
  human.x = CAFETERIA_TABLE.x;
  human.y = CAFETERIA_TABLE.y - 110;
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
    settings: { maxPlayers: 6, impostorCount: 1, discussionSec: 2, votingSec: 15, enableShapeshifter: false },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);
  const human = sim.getActor('p1');
  const accused = sim.actors.find((a) => a.isBot && a.alive && a.team === 'crew');
  assert.ok(accused);

  sim.emergencyCooldownUntil = 0;
  human.x = CAFETERIA_TABLE.x;
  human.y = CAFETERIA_TABLE.y - 110;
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
  human.x = CAFETERIA_TABLE.x;
  human.y = CAFETERIA_TABLE.y - 110;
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
  killer.x = 1310;
  killer.y = 235;
  killer.killCooldown = 0;
  victim.x = 1340;
  victim.y = 235;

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

test('Sheriff kills Impostor cleanly and dies on innocent misfire', () => {
  // Case 1: Sheriff shoots Impostor -> Impostor dies, Sheriff survives, Crew wins!
  const simHit = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Serif', colorId: 'yellow', hatId: 'none' }],
    settings: { maxPlayers: 5, impostorCount: 1, enableSheriff: true, enableJester: false },
    forcedRoleForFirstHuman: 'sheriff',
  });
  advance(simHit, 4);
  const sheriff = simHit.getActor('p1');
  const imp = simHit.actors.find((a) => a.team === 'impostor');
  assert.ok(sheriff && imp);
  sheriff.sheriffCooldown = 0;
  sheriff.x = 1260;
  sheriff.y = 200;
  imp.x = 1290;
  imp.y = 200;

  simHit.applyAction(sheriff.id, { type: 'sheriff_shoot', targetId: imp.id });
  assert.equal(imp.alive, false);
  assert.equal(sheriff.alive, true);
  assert.equal(simHit.phase, 'game_over');
  assert.equal(simHit.gameOver?.winner, 'crew');

  // Case 2: Sheriff misfires on innocent Crewmate -> Sheriff dies, innocent survives!
  const simMiss = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Serif', colorId: 'yellow', hatId: 'none' }],
    settings: { maxPlayers: 5, impostorCount: 1, enableSheriff: true, enableJester: false },
    forcedRoleForFirstHuman: 'sheriff',
  });
  advance(simMiss, 4);
  const s2 = simMiss.getActor('p1');
  const innocent = simMiss.actors.find((a) => a.id !== s2.id && a.team === 'crew');
  assert.ok(s2 && innocent);
  s2.sheriffCooldown = 0;
  s2.x = 1260;
  s2.y = 200;
  innocent.x = 1290;
  innocent.y = 200;

  simMiss.applyAction(s2.id, { type: 'sheriff_shoot', targetId: innocent.id });
  assert.equal(s2.alive, false);
  assert.equal(innocent.alive, true);
});

test('Jester fake tasks do not count and ejecting Jester triggers solo neutral victory', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Soytari', colorId: 'purple', hatId: 'none' }],
    settings: { maxPlayers: 6, impostorCount: 1, enableJester: true, discussionSec: 2, votingSec: 15 },
    forcedRoleForFirstHuman: 'jester',
  });
  advance(sim, 4);
  const jester = sim.getActor('p1');
  assert.equal(jester.role, 'jester');
  assert.equal(jester.team, 'neutral');

  // Trying to complete a task as Jester does not change crew task totals
  const beforeView = sim.buildViewForPlayer('p1', false);
  if (jester.tasks[0]) {
    jester.x = jester.tasks[0].x;
    jester.y = jester.tasks[0].y;
    sim.applyAction(jester.id, { type: 'complete_task', taskId: jester.tasks[0].id });
  }
  const afterView = sim.buildViewForPlayer('p1', false);
  assert.equal(afterView.totalTasksCompleted, beforeView.totalTasksCompleted);

  // Trigger meeting and vote Jester out by majority
  sim.emergencyCooldownUntil = 0;
  jester.x = CAFETERIA_TABLE.x;
  jester.y = CAFETERIA_TABLE.y - 110;
  sim.applyAction(jester.id, { type: 'call_emergency' });
  advance(sim, 2.2);

  for (const a of sim.actors) {
    if (a.alive) {
      sim.applyAction(a.id, { type: 'cast_vote', targetId: a.id === jester.id ? 'skip' : jester.id });
    }
  }
  advance(sim, 3.0);
  assert.equal(sim.phase, 'ejecting');
  assert.equal(sim.ejection?.wasJester, true);

  advance(sim, 5.2);
  assert.equal(sim.phase, 'game_over');
  assert.equal(sim.gameOver?.winner, 'neutral');
  assert.equal(sim.gameOver?.jesterWinnerId, jester.id);
});

test('Guardian Angel awakens on first Crew murder, casts invisible shield, and blocks Impostor kill', () => {
  const sim = new AmongSunSimulation({
    humans: [
      { id: 'h_imp', name: 'Katil', colorId: 'red', hatId: 'none' },
      { id: 'h_crew1', name: 'MelekAdayi', colorId: 'cyan', hatId: 'none' },
      { id: 'h_crew2', name: 'Korunan', colorId: 'green', hatId: 'none' },
    ],
    settings: { maxPlayers: 6, impostorCount: 1, enableGuardianAngel: true, enableJester: false },
    forcedRoleForFirstHuman: 'impostor',
  });
  advance(sim, 4);
  const imp = sim.getActor('h_imp');
  const firstVictim = sim.getActor('h_crew1');
  const secondCrew = sim.getActor('h_crew2');
  assert.ok(imp && firstVictim && secondCrew);

  // First murder awakens victim as Guardian Angel!
  imp.x = 1310;
  imp.y = 235;
  imp.killCooldown = 0;
  firstVictim.x = 1340;
  firstVictim.y = 235;
  sim.applyAction(imp.id, { type: 'kill', targetId: firstVictim.id });
  assert.equal(firstVictim.alive, false);
  assert.equal(firstVictim.role, 'guardian_angel');

  // Guardian Angel protects secondCrew
  firstVictim.protectCooldown = 0;
  firstVictim.x = 1420;
  firstVictim.y = 235;
  secondCrew.x = 1450;
  secondCrew.y = 235;
  sim.applyAction(firstVictim.id, { type: 'guardian_protect', targetId: secondCrew.id });
  assert.ok(secondCrew.protectedUntil > sim.simTime);

  // Shield must be VISIBLE to Guardian Angel & Spectators, but HIDDEN from living Impostor!
  const angelView = sim.buildViewForPlayer(firstVictim.id, false);
  const impView = sim.buildViewForPlayer(imp.id, false);
  assert.equal(angelView.actors.find((a) => a.id === secondCrew.id)?.isProtected, true);
  assert.equal(Boolean(impView.actors.find((a) => a.id === secondCrew.id)?.isProtected), false);

  // Impostor attempts kill -> BLOCKED by shield, victim survives, kill CD halved!
  imp.killCooldown = 0;
  imp.x = 1430;
  imp.y = 235;
  sim.applyAction(imp.id, { type: 'kill', targetId: secondCrew.id });
  assert.equal(secondCrew.alive, true);
  assert.equal(secondCrew.protectedUntil, 0);
  assert.ok(imp.killCooldown >= 8);
  assert.ok(sim.worldEffects.some((fx) => fx.kind === 'shield_break'));
});

test('Comms sabotage masks task totals and kicks cameras, and panel_comms repairs it', () => {
  const sim = new AmongSunSimulation({
    humans: [
      { id: 'h_imp', name: 'Sabotajci', colorId: 'red', hatId: 'none' },
      { id: 'h_crew', name: 'Teknisyen', colorId: 'blue', hatId: 'none' },
    ],
    settings: { maxPlayers: 5, impostorCount: 1 },
    forcedRoleForFirstHuman: 'impostor',
  });
  advance(sim, 4);
  const imp = sim.getActor('h_imp');
  const crew = sim.getActor('h_crew');
  sim.applyAction(crew.id, { type: 'set_cameras', active: true });
  assert.equal(crew.watchingCameras, true);

  sim.sabotageCooldownUntil = 0;
  sim.applyAction(imp.id, { type: 'sabotage', kind: 'comms' });
  assert.equal(sim.sabotage?.kind, 'comms');
  assert.equal(crew.watchingCameras, false);

  const maskedView = sim.buildViewForPlayer(crew.id, false);
  assert.equal(maskedView.commsSabotaged, true);
  assert.equal(maskedView.totalTasksCount, 0);

  const commsPanel = SABOTAGE_PANELS.find((p) => p.id === 'panel_comms');
  assert.ok(commsPanel);
  crew.x = commsPanel.x;
  crew.y = commsPanel.y;
  sim.applyAction(crew.id, { type: 'fix_sabotage_panel', panelId: 'panel_comms' });
  assert.equal(sim.sabotage, null);
  const restoredView = sim.buildViewForPlayer(crew.id, false);
  assert.equal(restoredView.commsSabotaged, false);
  assert.ok(restoredView.totalTasksCount > 0);
});

test('Reactor sabotage requires simultaneous top + bottom panel hold when >2 players alive', () => {
  const sim = new AmongSunSimulation({
    humans: [
      { id: 'h_imp', name: 'Sabotajci', colorId: 'red', hatId: 'none' },
      { id: 'h_c1', name: 'Ekip1', colorId: 'blue', hatId: 'none' },
      { id: 'h_c2', name: 'Ekip2', colorId: 'green', hatId: 'none' },
    ],
    settings: { maxPlayers: 5, impostorCount: 1 },
    forcedRoleForFirstHuman: 'impostor',
  });
  advance(sim, 4);
  const imp = sim.getActor('h_imp');
  const c1 = sim.getActor('h_c1');
  const c2 = sim.getActor('h_c2');
  sim.sabotageCooldownUntil = 0;
  sim.applyAction(imp.id, { type: 'sabotage', kind: 'reactor' });
  assert.equal(sim.sabotage?.kind, 'reactor');

  const topP = SABOTAGE_PANELS.find((p) => p.id === 'panel_reactor_top');
  const botP = SABOTAGE_PANELS.find((p) => p.id === 'panel_reactor_bot');
  assert.ok(topP && botP);

  // Only holding top panel is NOT enough!
  c1.x = topP.x;
  c1.y = topP.y;
  sim.applyAction(c1.id, { type: 'hold_reactor_panel', panelId: 'panel_reactor_top', holding: true });
  advance(sim, 1.0);
  assert.equal(sim.sabotage?.kind, 'reactor');

  // Holding bottom panel simultaneously for 0.65s clears Reactor!
  c2.x = botP.x;
  c2.y = botP.y;
  sim.applyAction(c2.id, { type: 'hold_reactor_panel', panelId: 'panel_reactor_bot', holding: true });
  advance(sim, 0.7);
  assert.equal(sim.sabotage, null);
});

test('All 4 visual tasks clear player for nearby witness bots when visualTasksEnabled is true', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'TemizOyuncu', colorId: 'cyan', hatId: 'none' }],
    settings: { maxPlayers: 5, impostorCount: 1, visualTasksEnabled: true },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);
  const human = sim.getActor('p1');
  const witness = sim.actors.find((a) => a.isBot && a.team === 'crew');
  assert.ok(human && witness);
  human.x = 1350;
  human.y = 235;
  witness.x = 1420;
  witness.y = 235;

  sim.applyAction(human.id, { type: 'trigger_visual_task', kind: 'clear_asteroids' });
  const brain = sim.getBrain(witness.id);
  assert.equal(brain?.clearedIds.has(human.id), true);
  assert.equal(brain?.clearedVisualTasks.get(human.id), 'clear_asteroids');
});

test('Host Failover Checkpoint exports & restores live match cleanly without role leaks', () => {
  const sim = new AmongSunSimulation({
    humans: [
      { id: 'h1', name: 'Host', colorId: 'red', hatId: 'none' },
      { id: 'h2', name: 'Konuk', colorId: 'blue', hatId: 'none' },
    ],
    settings: { maxPlayers: 6, impostorCount: 1, enableSheriff: true, enableJester: true },
    forcedRoleForFirstHuman: 'impostor',
  });
  advance(sim, 5);
  const cp = sim.exportCheckpoint();
  assert.equal(cp.v, 1);

  // Restore on promoted host (h2)
  const restored = AmongSunSimulation.fromCheckpoint(cp);
  assert.equal(restored.phase, sim.phase);
  assert.equal(restored.actors.length, sim.actors.length);
  assert.equal(restored.getActor('h1')?.role, sim.getActor('h1')?.role);

  // Advance restored sim & verify role masking holds for crewmate h2!
  advance(restored, 1.5);
  const h2View = restored.buildViewForPlayer('h2', false);
  const leakedImps = h2View.actors.filter(
    (a) => a.knownRole === 'impostor' || a.knownRole === 'shapeshifter',
  );
  assert.equal(leakedImps.length, 0);
});

test('Guest netEvents mask secret killer identity and detective bots resist Jester bait', () => {
  const sim = new AmongSunSimulation({
    humans: [
      { id: 'h_imp', name: 'GizliKatil', colorId: 'red', hatId: 'none' },
      { id: 'h_crew', name: 'MasumKonuk', colorId: 'blue', hatId: 'none' },
    ],
    settings: {
      maxPlayers: 6,
      impostorCount: 1,
      botDifficulty: 'detective',
      enableJester: true,
      discussionSec: 15,
      votingSec: 20,
    },
    forcedRoleForFirstHuman: 'impostor',
  });
  advance(sim, 4);
  const imp = sim.getActor('h_imp');
  const crew = sim.getActor('h_crew');
  const botVictim = sim.actors.find((a) => a.isBot && a.team === 'crew');
  assert.ok(imp && crew && botVictim);

  // Kill far from h_crew -> h_crew's view.events must NOT leak killer actorId!
  imp.x = 1310;
  imp.y = 235;
  imp.killCooldown = 0;
  botVictim.x = 1340;
  botVictim.y = 235;
  crew.x = 2560;
  crew.y = 692;
  sim.applyAction(imp.id, { type: 'kill', targetId: botVictim.id });

  const crewView = sim.buildViewForPlayer(crew.id, false);
  const killEv = crewView.events.find((e) => e.kind === 'kill_confirmed');
  assert.ok(killEv);
  assert.equal(killEv.actorId, undefined, 'Killer actorId MUST be masked from innocent guests');

  // Detective bots resist obvious Jester bait in meeting chat!
  sim.emergencyCooldownUntil = 0;
  crew.x = CAFETERIA_TABLE.x;
  crew.y = CAFETERIA_TABLE.y - 110;
  sim.applyAction(crew.id, { type: 'call_emergency' });
  sim.applyAction(crew.id, { type: 'meeting_chat', text: 'Beni atın! Oylar bana!' });

  const detectiveBot = sim.actors.find((a) => a.isBot && a.alive && a.team === 'crew');
  assert.ok(detectiveBot);
  const dBrain = sim.getBrain(detectiveBot.id);
  assert.equal(dBrain?.jesterBaitIds.has(crew.id), true);
  assert.ok((dBrain?.suspicion[crew.id] ?? 0) < 0);
});

test('Responsive camera zoom scales fairly across screen sizes and converts screen->world accurately', () => {
  const zSmall = computeAmongCameraZoom(800, 600);
  const zLaptop = computeAmongCameraZoom(1366, 768);
  const zFhd = computeAmongCameraZoom(1920, 1080);
  const z4k = computeAmongCameraZoom(3840, 2160);

  assert.equal(zSmall, 0.78);
  assert.ok(zLaptop > 1.1 && zLaptop < 1.2, `Expected laptop zoom ~1.16, got ${zLaptop}`);
  assert.equal(zFhd, 1.55);
  assert.equal(z4k, 1.55);

  // Center of viewport maps exactly to camera center under any zoom
  const centerWorld = screenToWorldAmong(960, 540, 1920, 1080, 1330, 340, zFhd);
  assert.equal(centerWorld.x, 1330);
  assert.equal(centerWorld.y, 340);

  // Offset pixel converts inversely by zoom factor
  const offsetWorld = screenToWorldAmong(960 + 155, 540 - 310, 1920, 1080, 1330, 340, 1.55);
  assert.ok(Math.abs(offsetWorld.x - 1430) < 0.01);
  assert.ok(Math.abs(offsetWorld.y - 140) < 0.01);
});

test('8 Skins & 6 Pets serialize through Shapeshifter disguise, DeadBody, PetFollowerTracker, and Checkpoint', () => {
  assert.equal(AMONG_SKINS.length, 8);
  assert.equal(AMONG_PETS.length, 7); // none + 6 pets

  const sim = new AmongSunSimulation({
    humans: [
      { id: 'h_shift', name: 'Kopyaci', colorId: 'red', hatId: 'ninja', skinId: 'suit', petId: 'robo_bot' },
      { id: 'h_target', name: 'SiberDost', colorId: 'cyan', hatId: 'crown', skinId: 'cyber', petId: 'hover_drone' },
    ],
    settings: { maxPlayers: 6, impostorCount: 1, enableShapeshifter: true, enableJester: false },
    forcedRoleForFirstHuman: 'shapeshifter',
  });
  advance(sim, 4);

  const shifter = sim.getActor('h_shift');
  const target = sim.getActor('h_target');
  assert.ok(shifter && target);
  assert.equal(shifter.skinId, 'suit');
  assert.equal(shifter.petId, 'robo_bot');
  assert.equal(target.skinId, 'cyber');
  assert.equal(target.petId, 'hover_drone');

  // Shapeshifter copies target's skinId and petId too!
  shifter.shapeshiftCooldown = 0;
  sim.applyAction(shifter.id, { type: 'shapeshift', targetId: target.id });
  const viewWhileShifted = sim.buildViewForPlayer(target.id, false);
  const shiftedViewActor = viewWhileShifted.actors.find((a) => a.id === shifter.id);
  assert.equal(shiftedViewActor?.displaySkinId, 'cyber');
  assert.equal(shiftedViewActor?.displayPetId, 'hover_drone');

  // Checkpoint export + restore preserves skins, pets, and disguise cosmetics cleanly!
  const cp = sim.exportCheckpoint();
  const restored = AmongSunSimulation.fromCheckpoint(cp);
  assert.equal(restored.getActor('h_shift')?.skinId, 'suit');
  assert.equal(restored.getActor('h_shift')?.petId, 'robo_bot');
  assert.equal(restored.getActor('h_shift')?.disguise?.skinId, 'cyber');
  assert.equal(restored.getActor('h_shift')?.disguise?.petId, 'hover_drone');

  // Murder target -> DeadBody keeps skinId & petId, and PetFollowerTracker seats pet sadly beside body!
  const rShifter = restored.getActor('h_shift');
  const rTarget = restored.getActor('h_target');
  rShifter.killCooldown = 0;
  rShifter.x = 1310;
  rShifter.y = 235;
  rTarget.x = 1340;
  rTarget.y = 235;
  restored.applyAction(rShifter.id, { type: 'kill', targetId: rTarget.id });

  const body = restored.bodies.find((b) => b.victimId === rTarget.id);
  assert.ok(body);
  assert.equal(body.skinId, 'cyber');
  assert.equal(body.petId, 'hover_drone');

  const tracker = new PetFollowerTracker();
  const postKillView = restored.buildViewForPlayer(rShifter.id, false);
  const petVisuals = tracker.updateAndCollect(postKillView.actors, postKillView.bodies, 0.016);
  const sadPet = petVisuals.find((p) => p.ownerId === rTarget.id);
  assert.ok(sadPet, 'Dead player pet must sit beside corpse');
  assert.equal(sadPet.sad, true);
  assert.equal(sadPet.petId, 'hover_drone');

  // Entering vent hides living player's pet so it never betrays vent users!
  rShifter.x = VENTS[0].x;
  rShifter.y = VENTS[0].y;
  restored.applyAction(rShifter.id, { type: 'vent_toggle' });
  const ventView = restored.buildViewForPlayer(rShifter.id, false);
  const ventPets = tracker.updateAndCollect(ventView.actors, ventView.bodies, 0.016);
  assert.equal(ventPets.some((p) => p.ownerId === rShifter.id), false);
});

test('Dropship actor reconciliation preserves live positions during countdowns & cosmetics and places MP peers at remote poses', () => {
  const initialSpecs = [
    {
      id: 'p_local',
      name: 'Astronot',
      colorId: 'green',
      hatId: 'captain',
      skinId: 'pilot',
      petId: 'mini_crew',
      isMe: true,
      isHuman: true,
    },
    {
      id: 'p_bot1',
      name: 'Nova',
      colorId: 'cyan',
      hatId: 'none',
      skinId: 'none',
      petId: 'none',
      isMe: false,
      isHuman: false,
    },
  ];

  const first = reconcileDropshipActors([], initialSpecs, 0, true, {});
  assert.equal(first.actors.length, 2);

  // Simulate players walking around cabin & pets trailing them before countdown starts
  first.actors[0].x = 512;
  first.actors[0].y = 338;
  first.actors[0].petX = 486;
  first.actors[0].petY = 342;
  first.actors[0].spawnedAt = 0;
  first.actors[1].x = 340;
  first.actors[1].y = 290;
  first.actors[1].spawnedAt = 0.16;

  // Reconcile across cosmetic update + new MP human friend arriving with a live dropship_pose!
  const updatedSpecs = [
    { ...initialSpecs[0], colorId: 'red', hatId: 'crown', skinId: 'cyber', petId: 'robo_bot' },
    initialSpecs[1],
    {
      id: 'p_friend',
      name: 'Kuzey',
      colorId: 'orange',
      hatId: 'ninja',
      skinId: 'suit',
      petId: 'space_cat',
      isMe: false,
      isHuman: true,
    },
  ];
  const remotePoses = {
    p_friend: {
      playerId: 'p_friend',
      x: 590,
      y: 265,
      vx: 1,
      vy: 0,
      facing: 1,
      moving: true,
      inLaptop: true,
    },
  };

  const next = reconcileDropshipActors(first.actors, updatedSpecs, 14.2, false, remotePoses);
  assert.equal(next.newlyArrivedName, 'Kuzey');
  assert.equal(next.actors.length, 3);

  // Existing local player & bot MUST keep exact live coordinates, pet position, and original spawnedAt!
  const localAfter = next.actors.find((a) => a.id === 'p_local');
  const botAfter = next.actors.find((a) => a.id === 'p_bot1');
  const friendAfter = next.actors.find((a) => a.id === 'p_friend');
  assert.ok(localAfter && botAfter && friendAfter);

  assert.equal(localAfter.x, 512);
  assert.equal(localAfter.y, 338);
  assert.equal(localAfter.petX, 486);
  assert.equal(localAfter.petY, 342);
  assert.equal(localAfter.spawnedAt, 0);
  assert.equal(localAfter.colorId, 'red');
  assert.equal(localAfter.skinId, 'cyber');
  assert.equal(localAfter.petId, 'robo_bot');

  assert.equal(botAfter.x, 340);
  assert.equal(botAfter.y, 290);
  assert.equal(botAfter.spawnedAt, 0.16);

  // Newly joined MP human spawns directly at their live remote dropship_pose without bench beam-in!
  assert.equal(friendAfter.x, 590);
  assert.equal(friendAfter.y, 265);
  assert.equal(friendAfter.inLaptop, true);
  assert.equal(friendAfter.beamSoundPlayed, true);
});

test('Server mpCommon parseClientMessage accepts dropship_pose, host_checkpoint, and rtc_signal', () => {
  const poseMsg = parseClientMessage(
    JSON.stringify({
      type: 'dropship_pose',
      pose: { x: 460, y: 290, vx: 1, vy: 0, facing: 1, moving: true, inLaptop: false },
    }),
  );
  assert.equal(poseMsg?.type, 'dropship_pose');

  const cpMsg = parseClientMessage(JSON.stringify({ type: 'host_checkpoint', checkpoint: { v: 1 } }));
  assert.equal(cpMsg?.type, 'host_checkpoint');

  const rtcMsg = parseClientMessage(JSON.stringify({ type: 'rtc_signal', toId: 'p2', payload: {} }));
  assert.equal(rtcMsg?.type, 'rtc_signal');
});

test('Meeting bot deduplication blocks duplicate text, duplicate (intent, target), and respects per-meeting quota', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Kaptan', colorId: 'blue', hatId: 'none' }],
    settings: { maxPlayers: 6, impostorCount: 1, discussionSec: 15, votingSec: 20 },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);
  const bot = sim.actors.find((a) => a.isBot && a.alive);
  assert.ok(bot);
  const brain = sim.getBrain(bot.id);
  assert.ok(brain);
  resetBotForMeeting(brain, 10, 15, 0);

  // First queue of support:targetA succeeds; duplicate intent OR duplicate text is rejected!
  assert.equal(queueBotReply(brain, 10, 'Katılıyorum, Nova şüpheli!', 2, 'support:targetA'), true);
  assert.equal(queueBotReply(brain, 10.5, 'Nova bence de şüpheli!', 2, 'support:targetA'), false);
  assert.equal(queueBotReply(brain, 10.5, 'Katılıyorum, Nova şüpheli!', 2, 'support:targetB'), false);

  // Mark sent, then verify neither exact text nor same (intent, target) can ever be re-queued!
  const [sent] = brain.pendingReplies.splice(0, 1);
  recordBotSentMeetingMessage(brain, sent.intentKey, sent.text, 12);
  assert.equal(queueBotReply(brain, 15, 'Nova yine şüpheli!', 2, 'support:targetA'), false);
  assert.equal(queueBotReply(brain, 15, 'Katılıyorum, Nova şüpheli!', 2, 'other_intent'), false);

  // Enforce MAX_BOT_MESSAGES_PER_MEETING hard cap
  for (let i = 0; i < MAX_BOT_MESSAGES_PER_MEETING + 2; i++) {
    if (queueBotReply(brain, 20 + i * 6, `Farklı mesaj ${i}`, 1, `unique_intent_${i}`)) {
      const [m] = brain.pendingReplies.splice(0, 1);
      recordBotSentMeetingMessage(brain, m.intentKey, m.text, 21 + i * 6);
    }
  }
  assert.equal(brain.meetingMessagesSent, MAX_BOT_MESSAGES_PER_MEETING);
});

test('Meeting bots NEVER generate self-referencing support or accusation messages mentioning their own name', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'Tara', colorId: 'cyan', hatId: 'none' }],
    settings: { maxPlayers: 7, impostorCount: 1, discussionSec: 15, votingSec: 20 },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);

  // Force a bot to share the exact name 'Tara' to test both ID and name self-reference guards!
  const crewBots = sim.actors.filter((a) => a.isBot && a.alive && a.team === 'crew');
  assert.ok(crewBots.length >= 2);
  const taraBot = crewBots[0];
  const suspectBot = crewBots[1];
  taraBot.name = 'Tara';

  const taraBrain = sim.getBrain(taraBot.id);
  assert.ok(taraBrain);
  resetBotForMeeting(taraBrain, 10, 15, 0);
  taraBrain.suspicion[suspectBot.id] = 65;
  taraBrain.suspicion[taraBot.id] = 80;

  // Attempt claims from both same-ID speaker AND same-name human speaker, AND targeting taraBot itself!
  for (let i = 0; i < 20; i++) {
    resetBotForMeeting(taraBrain, 10, 15, 0);
    taraBrain.suspicion[suspectBot.id] = 65;
    applyClaimToBotBrains(sim.brains, sim.actors, taraBot.id, 'accuse', suspectBot.id, 10, true);
    applyClaimToBotBrains(sim.brains, sim.actors, 'p1', 'accuse', suspectBot.id, 10, true);
    applyClaimToBotBrains(sim.brains, sim.actors, suspectBot.id, 'accuse', taraBot.id, 10, true);
    for (const r of taraBrain.pendingReplies) {
      assert.equal(
        r.text.toLocaleLowerCase('tr').includes('tara'),
        false,
        `Bot 'Tara' must NEVER refer to itself in message: "${r.text}"`,
      );
    }
  }
});

test('Shapeshifter double-copy warning slashes cloned innocent suspicion by 60% and biases bots to Skip', () => {
  const sim = new AmongSunSimulation({
    humans: [{ id: 'p1', name: 'MasumKlon', colorId: 'green', hatId: 'none' }],
    settings: { maxPlayers: 6, impostorCount: 1, discussionSec: 2, votingSec: 15, enableShapeshifter: true },
    forcedRoleForFirstHuman: 'crewmate',
  });
  advance(sim, 4);

  const human = sim.getActor('p1');
  const crewBots = sim.actors.filter((a) => a.isBot && a.alive && a.team === 'crew');
  assert.ok(human && crewBots.length >= 2);

  // Start emergency meeting
  sim.emergencyCooldownUntil = 0;
  human.x = CAFETERIA_TABLE.x;
  human.y = CAFETERIA_TABLE.y - 110;
  sim.applyAction(human.id, { type: 'call_emergency' });
  assert.equal(sim.phase, 'meeting');

  // Give crewBot[1] strong visual-eyewitness suspicion (80) on human (as if disguised Shifter framed human)
  const warnerBot = crewBots[0];
  const witnessBot = crewBots[1];
  const witnessBrain = sim.getBrain(witnessBot.id);
  assert.ok(witnessBrain);
  witnessBrain.suspicion[human.id] = 80;
  witnessBrain.sawKillTargetIds.add(human.id);

  // warnerBot announces double-copy Shapeshifter sighting in meeting chat!
  parseFreeChatForBots(
    sim.brains,
    sim.actors,
    warnerBot.id,
    `DİKKAT! Aynı anda iki tane ${human.name} gördüm! Kesin Şekil Değiştiren var, hemen körlemesine oy vermeyelim!`,
    sim.simTime,
    true,
    true,
    sim.settings,
  );

  // Suspicion on cloned innocent MUST drop ~60% (from 80 -> 32), NEVER rise from 'kesin'!
  assert.equal(witnessBrain.shapeshifterWarnedInMeeting, true);
  assert.equal(witnessBrain.shapeshiftedTargetIdsInMeeting.has(human.id), true);
  assert.ok(
    witnessBrain.suspicion[human.id] <= 36,
    `Expected suspicion on cloned innocent to drop ~60% (<=36), got ${witnessBrain.suspicion[human.id]}`,
  );

  // Advance to voting & confirm witnessBot votes 'skip' rather than blindly ejecting the cloned innocent!
  witnessBrain.meetingVoteAt = sim.simTime + 2.1;
  advance(sim, 2.5);
  assert.equal(sim.meeting?.votes[witnessBot.id], 'skip');
});

test('Dropship initial mount and filler bots do NOT burst join beam sounds; only late human joins chime', () => {
  const specs = [
    { id: 'me', name: 'Astronot', colorId: 'green', hatId: 'none', skinId: 'none', petId: 'none', isMe: true, isHuman: true },
    { id: 'ds_bot_0', name: 'Nova', colorId: 'cyan', hatId: 'none', skinId: 'none', petId: 'none', isMe: false, isHuman: false },
    { id: 'ds_bot_1', name: 'Komet', colorId: 'red', hatId: 'none', skinId: 'none', petId: 'none', isMe: false, isHuman: false },
  ];
  const initial = reconcileDropshipActors([], specs, 0, true, {});
  for (const a of initial.actors) {
    assert.equal(a.beamSoundPlayed, true, `Initial actor ${a.id} must NOT fire join sound burst`);
  }

  // Adding another filler bot while open stays silent
  const withBot = reconcileDropshipActors(
    initial.actors,
    [...specs, { id: 'ds_bot_2', name: 'Valkir', colorId: 'yellow', hatId: 'none', skinId: 'none', petId: 'none', isMe: false, isHuman: false }],
    5,
    false,
    {},
  );
  assert.equal(withBot.newlyArrivedName, null);
  assert.equal(withBot.actors.find((a) => a.id === 'ds_bot_2')?.beamSoundPlayed, true);

  // A new real human joining an already-open room gets ONE clean beam chime + toast!
  const withHuman = reconcileDropshipActors(
    withBot.actors,
    [...specs, { id: 'p_new', name: 'Kuzey', colorId: 'orange', hatId: 'none', skinId: 'none', petId: 'none', isMe: false, isHuman: true }],
    12,
    false,
    {},
  );
  assert.equal(withHuman.newlyArrivedName, 'Kuzey');
  assert.equal(withHuman.actors.find((a) => a.id === 'p_new')?.beamSoundPlayed, false);
});

test('2.5D static ship canvas bakes ONCE (2800x1600) and dynamic frustum-culled layers render cleanly across all 14 rooms', () => {
  const prevDoc = globalThis.document;
  let createCount = 0;
  const noopGrad = () => ({ addColorStop() {} });
  const mockCtx = {
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse() {},
    roundRect() {},
    rect() {},
    fill() {},
    stroke() {},
    clip() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    setLineDash() {},
    fillText() {},
    createLinearGradient: noopGrad,
    createRadialGradient: noopGrad,
  };
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      createCount++;
      return {
        width: 0,
        height: 0,
        getContext(kind) {
          assert.equal(kind, '2d');
          return mockCtx;
        },
      };
    },
  };

  try {
    resetStaticShipCache();
    const first = getStaticShipCanvas();
    const second = getStaticShipCanvas();
    assert.ok(first);
    assert.equal(first, second, 'getStaticShipCanvas must return the same cached canvas instance');
    assert.equal(createCount, 1, 'Static 2.5D ship must be baked exactly ONCE');
    assert.equal(first.width, MAP_WIDTH);
    assert.equal(first.height, MAP_HEIGHT);

    // Run dynamic layer + room lights over full ship bounds with lights sabotage active
    const sim = new AmongSunSimulation({
      humans: [{ id: 'p1', name: 'Kaptan', colorId: 'red', hatId: 'none' }],
      settings: { maxPlayers: 5, impostorCount: 1 },
      forcedRoleForFirstHuman: 'impostor',
    });
    advance(sim, 4);
    sim.sabotageCooldownUntil = 0;
    sim.applyAction('p1', { type: 'sabotage', kind: 'lights' });
    const view = sim.buildViewForPlayer('p1', false);
    const fullBounds = { minX: 0, minY: 0, maxX: MAP_WIDTH, maxY: MAP_HEIGHT };
    drawRoomCeilingLights(mockCtx, view, fullBounds);
    drawDynamicShipDetails(mockCtx, view, fullBounds);
  } finally {
    resetStaticShipCache();
    globalThis.document = prevDoc;
  }
});

function createMockWebAudioEnv(initialState = 'running') {
  const createdSources = [];
  const createdGains = [];
  const musicBusConnections = [];
  const sfxBusConnections = [];

  function makeParam(initial = 1) {
    const param = {
      value: initial,
      ramps: [],
      cancelled: 0,
      setValueAtTime(v) {
        this.value = v;
      },
      linearRampToValueAtTime(v, t) {
        this.ramps.push({ v, t });
        this.value = v;
      },
      exponentialRampToValueAtTime(v, t) {
        this.ramps.push({ v, t });
        this.value = v;
      },
      cancelScheduledValues() {
        this.cancelled++;
      },
    };
    return param;
  }

  function makeGain(tag = 'gain') {
    const node = {
      tag,
      gain: makeParam(1),
      connectedTo: [],
      disconnected: false,
      connect(dest) {
        this.connectedTo.push(dest);
        if (dest === musicNode) musicBusConnections.push(this);
        if (dest === sfxNode) sfxBusConnections.push(this);
        return dest;
      },
      disconnect() {
        this.disconnected = true;
      },
    };
    createdGains.push(node);
    return node;
  }

  const musicNode = { tag: 'core_music_bus' };
  const sfxNode = { tag: 'core_sfx_bus' };

  const ctx = {
    state: initialState,
    currentTime: 10,
    sampleRate: 44100,
    resumeCalls: 0,
    async resume() {
      this.resumeCalls++;
      this.state = 'running';
    },
    createGain() {
      return makeGain();
    },
    createBuffer(channels, length, sampleRate) {
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData() {
          return new Float32Array(length);
        },
      };
    },
    createBufferSource() {
      const src = {
        buffer: null,
        loop: false,
        playbackRate: makeParam(1),
        started: false,
        stopped: false,
        disconnected: false,
        connectedTo: [],
        connect(dest) {
          this.connectedTo.push(dest);
          return dest;
        },
        disconnect() {
          this.disconnected = true;
        },
        start() {
          this.started = true;
        },
        stop() {
          this.stopped = true;
        },
      };
      createdSources.push(src);
      return src;
    },
    createOscillator() {
      return {
        type: 'sine',
        frequency: makeParam(440),
        connect(dest) {
          return dest;
        },
        start() {},
        stop() {},
      };
    },
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: makeParam(1000),
        Q: makeParam(1),
        connect(dest) {
          return dest;
        },
      };
    },
    createDynamicsCompressor() {
      return {
        threshold: makeParam(-14),
        knee: makeParam(10),
        ratio: makeParam(4),
        attack: makeParam(0.004),
        release: makeParam(0.14),
        connect(dest) {
          if (dest === sfxNode) sfxBusConnections.push(this);
          return dest;
        },
      };
    },
    createConvolver() {
      return {
        buffer: null,
        connect(dest) {
          return dest;
        },
      };
    },
    async decodeAudioData(buf) {
      return {
        byteLength: buf.byteLength,
        sampleRate: 44100,
        duration: 180,
      };
    },
  };

  return { ctx, musicNode, sfxNode, createdSources, createdGains, musicBusConnections, sfxBusConnections };
}

test('AMONG SUN 4 studio MP3 assets exist, are non-empty, and match track normalization & crossfade spec', () => {
  const audioDir = path.resolve(process.cwd(), 'public', 'assets', 'among-sun', 'audio');
  const expected = [
    ['lobby', 'bgm_lobby.mp3', 0.5],
    ['explore', 'bgm_explore.mp3', 0.34],
    ['crisis', 'bgm_crisis.mp3', 0.44],
    ['meeting', 'bgm_meeting.mp3', 0.36],
  ];

  for (const [id, file, gain] of expected) {
    const cfg = AMONG_MUSIC_TRACKS[id];
    assert.ok(cfg, `Missing track config for ${id}`);
    assert.equal(cfg.file, file);
    assert.equal(cfg.url, `/assets/among-sun/audio/${file}`);
    assert.equal(cfg.targetGain, gain);

    const fullPath = path.join(audioDir, file);
    assert.equal(fs.existsSync(fullPath), true, `Missing MP3 asset: ${fullPath}`);
    const stat = fs.statSync(fullPath);
    assert.ok(stat.size > 100_000, `MP3 asset ${file} is unexpectedly small (${stat.size} bytes)`);
  }

  assert.equal(getCrossfadeSeconds('lobby', 'explore'), 1.1);
  assert.equal(getCrossfadeSeconds('explore', 'crisis'), 0.35);
  assert.equal(getCrossfadeSeconds('crisis', 'explore'), 0.85);
  assert.equal(getCrossfadeSeconds('explore', 'meeting'), 0.45);
  assert.equal(getCrossfadeSeconds('crisis', 'meeting'), 0.45);
});

test('AMONG SUN hybrid MP3 music engine: single-flight preload, idempotency, crossfade, ducking, autoplay unlock, fallback, and clean dispose', async () => {
  const env = createMockWebAudioEnv('running');
  const fetchCounts = new Map();

  const mockFetch = async (url) => {
    fetchCounts.set(url, (fetchCounts.get(url) ?? 0) + 1);
    return {
      ok: true,
      async arrayBuffer() {
        return new ArrayBuffer(64);
      },
    };
  };

  const audio = new AmongSunAudio({
    ensureContext: () => env.ctx,
    getMusicNode: () => env.musicNode,
    getSfxNode: () => env.sfxNode,
    isMuted: () => false,
    fetchFn: mockFetch,
  });

  try {
    // 1) Single-flight preload lock: concurrent calls fetch each URL at most once
    const [b1, b2] = await Promise.all([
      audio.preloadTrack('lobby'),
      audio.preloadTrack('lobby'),
    ]);
    assert.ok(b1 && b1 === b2, 'Concurrent preloadTrack must share one AudioBuffer');
    assert.equal(fetchCounts.get('/assets/among-sun/audio/bgm_lobby.mp3'), 1);

    await Promise.all([
      audio.preloadTrack('explore'),
      audio.preloadTrack('crisis'),
      audio.preloadTrack('meeting'),
    ]);

    // 2) Lobby playback connects strictly to music bus, loops seamlessly, and is strictly idempotent
    audio.setMusicMode('lobby');
    assert.equal(audio.getMusicState().activeMp3Track, 'lobby');
    assert.equal(audio.getMusicState().usingFallback, false);
    assert.equal(env.createdSources.length, 1);
    assert.equal(env.createdSources[0].loop, true);
    assert.equal(env.createdSources[0].started, true);
    assert.ok(env.musicBusConnections.length > 0, 'Music bus must route to coreAudio.getMusicNode()');
    assert.equal(env.sfxBusConnections.length, 0, 'Music playback must never touch coreAudio.getSfxNode()');

    // Repeated lobby calls (e.g. Main Menu -> Dropship) must NOT restart the source
    audio.setMusicMode('lobby');
    audio.setMusicState('lobby');
    assert.equal(env.createdSources.length, 1, 'Idempotent lobby call must not restart AudioBufferSourceNode');

    // 3) Smart crossfade: lobby -> explore (1.1s), explore -> crisis (0.35s), crisis -> explore (0.85s), explore -> meeting (0.45s)
    audio.setMusicMode('explore');
    assert.equal(audio.getMusicState().activeMp3Track, 'explore');
    assert.equal(env.createdSources.length, 2);
    // Procedural ambience hum must stay suppressed while real MP3 is active
    audio.startAmbience();
    assert.equal(env.createdSources.length, 2, 'Procedural 52/104Hz hum must stay suppressed during real MP3 playback');

    // Repeated explore calls in 60 FPS loop must NOT create extra sources
    audio.setMusicMode('explore');
    assert.equal(env.createdSources.length, 2);

    audio.setMusicMode('crisis', true);
    assert.equal(audio.getMusicState().activeMp3Track, 'crisis');
    audio.setMusicMode('meeting', false);
    assert.equal(audio.getMusicState().activeMp3Track, 'meeting');

    // 4) Dynamic ducking composition (TaskModal 0.72 + Kill cutscene 0.15 timed duck)
    audio.setDuckChannel('task_modal', 0.72, 350);
    assert.equal(audio.getMusicState().duckFactor, 0.72);

    audio.duckMusic(0.15, 25, 40);
    assert.equal(audio.getMusicState().duckFactor, 0.15);

    await new Promise((r) => setTimeout(r, 60));
    assert.equal(audio.getMusicState().duckFactor, 0.72, 'After timed duck expires, persistent task_modal duck must remain');

    audio.setDuckChannel('task_modal', null, 350);
    assert.equal(audio.getMusicState().duckFactor, 1, 'Clearing all duck channels must restore gain factor to 1');

    // 5) Optional external SFX hook issues zero unsolicited fetch calls when unregistered
    const beforeFetchCount = Array.from(fetchCounts.values()).reduce((a, b) => a + b, 0);
    assert.equal(audio.playExternalSfx('nonexistent_sfx'), false);
    const afterFetchCount = Array.from(fetchCounts.values()).reduce((a, b) => a + b, 0);
    assert.equal(afterFetchCount, beforeFetchCount);

    // 6) Clean dispose stops and disconnects every active/fading AudioBufferSourceNode
    audio.dispose();
    const stateAfterDispose = audio.getMusicState();
    assert.equal(stateAfterDispose.desiredTrack, 'none');
    assert.equal(stateAfterDispose.activeMp3Track, null);
    assert.equal(stateAfterDispose.activeVoiceCount, 0);
    for (const src of env.createdSources) {
      assert.equal(src.stopped, true, 'All AudioBufferSourceNodes must be stopped on dispose()');
      assert.equal(src.disconnected, true, 'All AudioBufferSourceNodes must be disconnected on dispose()');
    }
  } finally {
    audio.dispose();
  }

  // 7) Autoplay safety: suspended AudioContext retains desiredTrack and starts on unlock()
  const suspEnv = createMockWebAudioEnv('suspended');
  const suspAudio = new AmongSunAudio({
    ensureContext: () => suspEnv.ctx,
    getMusicNode: () => suspEnv.musicNode,
    getSfxNode: () => suspEnv.sfxNode,
    isMuted: () => false,
    fetchFn: mockFetch,
  });
  try {
    await suspAudio.preloadTrack('lobby');
    suspAudio.setMusicMode('lobby');
    assert.equal(suspAudio.getMusicState().desiredTrack, 'lobby');
    assert.equal(suspAudio.getMusicState().activeMp3Track, null, 'Must wait for unlock while suspended');
    await suspAudio.unlock();
    assert.equal(suspEnv.ctx.resumeCalls, 1);
    assert.equal(suspAudio.getMusicState().activeMp3Track, 'lobby', 'unlock() must start pending lobby MP3');
  } finally {
    suspAudio.dispose();
  }

  // 8) Procedural fallback when MP3 fetch fails (e.g. offline/missing)
  const failEnv = createMockWebAudioEnv('running');
  const failAudio = new AmongSunAudio({
    ensureContext: () => failEnv.ctx,
    getMusicNode: () => failEnv.musicNode,
    getSfxNode: () => failEnv.sfxNode,
    isMuted: () => false,
    fetchFn: async () => ({ ok: false, async arrayBuffer() { return new ArrayBuffer(0); } }),
  });
  try {
    failAudio.setMusicMode('explore');
    assert.equal(failAudio.getMusicState().activeMp3Track, null);
    assert.equal(failAudio.getMusicState().usingFallback, true, 'Missing MP3 must fall back silently to procedural music loop');
    failAudio.stopMusic(true);
    assert.equal(failAudio.getMusicState().usingFallback, false);
    assert.equal(failAudio.getMusicState().desiredTrack, 'none');
  } finally {
    failAudio.dispose();
  }
});
