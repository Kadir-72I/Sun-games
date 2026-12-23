import {
  applyClaimToBotBrains,
  clearRoundWitnessReports,
  createBotBrain,
  getTypingBotsForMeeting,
  parseFreeChatForBots,
  recordWitnessEvent,
  resetBotForMeeting,
  stepMeetingBot,
  stepPlayingBot,
  type BotBrain,
} from './botAi.ts';
import { AMONG_COLORS, AMONG_HATS, BOT_NAMES, COLOR_BY_ID, DEFAULT_AMONG_SETTINGS } from './constants.ts';
import {
  ACTOR_RADIUS,
  CAFETERIA_TABLE,
  DOOR_SLOTS,
  getCafeteriaSpawnPositions,
  getRoomAt,
  getRoomNameAt,
  isPositionWalkable,
  LOCKABLE_ROOMS,
  ROOM_BY_ID,
  SABOTAGE_PANELS,
  TASK_STATIONS,
  VENT_BY_ID,
  VENTS,
} from './map.ts';
import type {
  ActiveSabotage,
  AmongActor,
  AmongClientAction,
  AmongMatchSettings,
  AmongPhase,
  AmongRole,
  DeadBody,
  EjectionState,
  GameOverState,
  KillAnimationKind,
  KillBannerEvent,
  LockedDoor,
  MeetingState,
  PublicActorView,
  PublicAmongView,
  RoomId,
  ShapeshiftEvidence,
  TaskInstance,
  WorldVisualEffect,
} from './types';

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface AmongMatchPlayerSeed {
  id: string;
  name: string;
  colorId: string;
  hatId: string;
  isBot?: boolean;
}

export interface AmongSimHooks {
  onKill?: (killerId: string, victimId: string, animation: KillAnimationKind) => void;
  onTaskCompleted?: (actorId: string, task: TaskInstance, wasGhost: boolean) => void;
  onSabotageFixed?: (actorId: string) => void;
  onMeetingStarted?: (reason: 'emergency' | 'body') => void;
  onMeetingChat?: (fromId: string, isBot: boolean) => void;
  onVoteReveal?: () => void;
  onEjected?: (ejectedId: string | null, wasImpostor: boolean, votersForTarget: string[]) => void;
  onVent?: (actorId: string) => void;
  onSabotageStarted?: () => void;
  onShapeshift?: (actorId: string) => void;
}

const BASE_SPEED = 225;
const KILL_RANGE = 102;
const VENT_RANGE = 78;
const REPORT_RANGE = 135;
const CRITICAL_SABOTAGE_SEC = 35;

export class AmongSunSimulation {
  public simTime = 0;
  public phase: AmongPhase = 'role_reveal';
  public phaseEndsAt = 3.2;
  public settings: AmongMatchSettings;
  public actors: AmongActor[] = [];
  public bodies: DeadBody[] = [];
  public evidences: ShapeshiftEvidence[] = [];
  public worldEffects: WorldVisualEffect[] = [];
  public sabotage: ActiveSabotage | null = null;
  public lockedDoors: LockedDoor[] = [];
  public meeting: MeetingState | null = null;
  public ejection: EjectionState | null = null;
  public killEvent: KillBannerEvent | null = null;
  public gameOver: GameOverState | null = null;

  public emergencyCooldownUntil = 15;
  public sabotageCooldownUntil = 14;
  public doorCooldownUntil: Partial<Record<RoomId, number>> = {};

  private brains = new Map<string, BotBrain>();
  private botTakeoverIds = new Set<string>();
  private nextEventId = 1;
  private lastBotChatSimTime = -99;
  private hooks: AmongSimHooks;
  public receivedVotesByActor = new Map<string, number>();

  setBotTakeover(actorId: string, active: boolean): void {
    const actor = this.getActor(actorId);
    if (!actor || actor.isBot) return;
    if (active) {
      if (!this.brains.has(actorId)) {
        this.brains.set(actorId, createBotBrain(this.simTime));
      }
      this.botTakeoverIds.add(actorId);
    } else {
      this.botTakeoverIds.delete(actorId);
      actor.vx = 0;
      actor.vy = 0;
    }
  }

  constructor(opts: {
    humans: AmongMatchPlayerSeed[];
    settings?: Partial<AmongMatchSettings>;
    hooks?: AmongSimHooks;
    forcedRoleForFirstHuman?: AmongRole;
  }) {
    this.settings = { ...DEFAULT_AMONG_SETTINGS, ...(opts.settings ?? {}) };
    this.hooks = opts.hooks ?? {};

    const total = Math.max(4, Math.min(10, this.settings.maxPlayers));
    const usedColors = new Set<string>();
    const usedNames = new Set<string>();
    const seeds: AmongMatchPlayerSeed[] = [];

    for (const h of opts.humans.slice(0, total)) {
      const color = usedColors.has(h.colorId)
        ? (AMONG_COLORS.find((c) => !usedColors.has(c.id))?.id ?? 'red')
        : h.colorId;
      usedColors.add(color);
      usedNames.add(h.name);
      seeds.push({ ...h, colorId: color, isBot: Boolean(h.isBot) });
    }

    const botNamePool = shuffle(BOT_NAMES.filter((n) => !usedNames.has(n)));
    const hatPool = AMONG_HATS.map((h) => h.id);
    let botIdx = 1;
    while (seeds.length < total) {
      const color = AMONG_COLORS.find((c) => !usedColors.has(c.id))?.id ?? AMONG_COLORS[seeds.length % AMONG_COLORS.length].id;
      usedColors.add(color);
      const name = botNamePool.pop() ?? `Bot-${botIdx++}`;
      seeds.push({
        id: `bot_${botIdx++}_${Math.random().toString(36).slice(2, 5)}`,
        name,
        colorId: color,
        hatId: hatPool[Math.floor(Math.random() * hatPool.length)],
        isBot: true,
      });
    }

    // Assign Roles
    const impCount = total >= 6 && this.settings.impostorCount === 2 ? 2 : 1;
    const roleSlots: AmongRole[] = [];
    for (let i = 0; i < impCount; i++) {
      if (i === 0 && this.settings.enableShapeshifter) {
        roleSlots.push('shapeshifter');
      } else {
        roleSlots.push('impostor');
      }
    }
    if (this.settings.enableEngineer && roleSlots.length < total) roleSlots.push('engineer');
    if (this.settings.enableScientist && roleSlots.length < total) roleSlots.push('scientist');
    while (roleSlots.length < total) roleSlots.push('crewmate');

    let assignedRoles = shuffle(roleSlots);
    if (opts.forcedRoleForFirstHuman) {
      const idx = assignedRoles.indexOf(opts.forcedRoleForFirstHuman);
      if (idx >= 0) {
        [assignedRoles[0], assignedRoles[idx]] = [assignedRoles[idx], assignedRoles[0]];
      } else {
        assignedRoles[0] = opts.forcedRoleForFirstHuman;
      }
    }

    const spawns = getCafeteriaSpawnPositions(total);
    const taskCount = Math.max(4, Math.min(TASK_STATIONS.length, Math.round(this.settings.tasksPerPlayer || 7)));
    this.actors = seeds.map((seed, idx) => {
      const role = assignedRoles[idx];
      const team = role === 'impostor' || role === 'shapeshifter' ? 'impostor' : 'crew';
      const taskSample = shuffle(TASK_STATIONS).slice(0, taskCount).map((st) => ({
        id: `${seed.id}_${st.id}`,
        kind: st.kind,
        title: st.title,
        roomId: st.roomId,
        x: st.x,
        y: st.y,
        completed: false,
        visual: st.visual,
      }));
      const actor: AmongActor = {
        id: seed.id,
        name: seed.name,
        colorId: seed.colorId,
        hatId: seed.hatId,
        isBot: Boolean(seed.isBot),
        role,
        team,
        alive: true,
        x: spawns[idx].x,
        y: spawns[idx].y,
        vx: 0,
        vy: 0,
        facing: spawns[idx].x >= CAFETERIA_TABLE.x ? -1 : 1,
        walkPhase: 0,
        inVentId: null,
        ventCooldown: 0,
        ventStayTimer: 0,
        killCooldown: Math.min(12, this.settings.killCooldownSec),
        shapeshiftCooldown: 5,
        disguise: null,
        medbayScanningUntil: 0,
        workingTaskUntil: 0,
        watchingCameras: false,
        emergencyCallsLeft: 1,
        tasks: taskSample,
      };
      if (actor.isBot) {
        this.brains.set(actor.id, createBotBrain(0, idx));
      }
      return actor;
    });
  }

  getActor(id: string): AmongActor | undefined {
    return this.actors.find((a) => a.id === id);
  }

  getBrain(botId: string): BotBrain | undefined {
    return this.brains.get(botId);
  }

  private getTaskTotals(): { done: number; total: number } {
    let done = 0;
    let total = 0;
    for (const a of this.actors) {
      if (a.team !== 'crew') continue;
      for (const t of a.tasks) {
        total++;
        if (t.completed) done++;
      }
    }
    return { done, total };
  }

  private checkWinConditions(): void {
    if (this.phase === 'game_over') return;

    const aliveImps = this.actors.filter((a) => a.alive && a.team === 'impostor');
    const aliveCrew = this.actors.filter((a) => a.alive && a.team === 'crew');
    const impostorIds = this.actors.filter((a) => a.team === 'impostor').map((a) => a.id);

    if (aliveImps.length === 0) {
      this.phase = 'game_over';
      this.gameOver = {
        winner: 'crew',
        reason: 'Tüm Sahtekârlar uzaya fırlatıldı!',
        impostorIds,
      };
      return;
    }

    if (aliveImps.length >= aliveCrew.length) {
      this.phase = 'game_over';
      this.gameOver = {
        winner: 'impostor',
        reason: 'Sahtekârlar gemide çoğunluğu ele geçirdi!',
        impostorIds,
      };
      return;
    }

    const { done, total } = this.getTaskTotals();
    if (total > 0 && done >= total) {
      this.phase = 'game_over';
      this.gameOver = {
        winner: 'crew',
        reason: 'Mürettebat tüm görevleri başarıyla tamamladı!',
        impostorIds,
      };
    }
  }

  skipRoleReveal(): void {
    if (this.phase === 'role_reveal') {
      this.phase = 'playing';
    }
  }

  tick(dt: number): void {
    const rawDt = Math.max(0.001, dt);
    const nonPhysicsStep = Math.min(0.5, rawDt);
    const step = Math.min(0.05, rawDt);

    if (this.phase === 'role_reveal') {
      this.simTime += nonPhysicsStep;
      if (this.simTime >= this.phaseEndsAt) {
        this.phase = 'playing';
      }
      return;
    }

    if (this.phase === 'game_over') {
      return;
    }

    if (this.phase === 'ejecting') {
      this.simTime += nonPhysicsStep;
      if (this.ejection && this.simTime >= this.ejection.endsAt) {
        this.ejection = null;
        this.meeting = null;
        this.checkWinConditions();
        if (!this.gameOver) {
          this.phase = 'playing';
          this.respawnAtCafeteria();
        }
      }
      return;
    }

    if (this.phase === 'meeting' && this.meeting) {
      this.simTime += nonPhysicsStep;

      // If in the 2.6s Vote Reveal breakdown phase, wait until reveal finishes then eject!
      if (this.meeting.voteRevealEndsAt !== null) {
        this.meeting.typingActors = [];
        if (this.simTime >= this.meeting.voteRevealEndsAt && !this.meeting.resolved) {
          this.resolveMeetingVotes();
        }
        return;
      }

      const minChatGap = this.settings.discussionSec <= 5 ? 0.15 : 2.65;
      for (const a of this.actors) {
        if (!a.isBot && !this.botTakeoverIds.has(a.id)) continue;
        const brain = this.brains.get(a.id);
        if (brain) {
          const canSpeakNow = this.simTime - this.lastBotChatSimTime >= minChatGap;
          stepMeetingBot(
            a,
            brain,
            this.actors,
            this.meeting,
            this.simTime,
            (id, act) => this.applyAction(id, act),
            canSpeakNow,
          );
        }
      }

      this.meeting.typingActors = getTypingBotsForMeeting(
        this.brains,
        this.actors,
        this.simTime,
        this.meeting,
      );

      const aliveVoters = this.actors.filter((a) => a.alive);
      const allVoted =
        aliveVoters.length > 0 && aliveVoters.every((a) => Boolean(this.meeting!.votes[a.id]));
      if (!this.meeting.resolved && (allVoted || this.simTime >= this.meeting.votingEndsAt)) {
        const revealDur = this.settings.discussionSec <= 5 ? 2.6 : 5.2;
        this.meeting.voteRevealStartedAt = this.simTime;
        this.meeting.voteRevealEndsAt = this.simTime + revealDur;
        this.meeting.typingActors = [];
        this.hooks.onVoteReveal?.();
      }
      return;
    }

    // === PLAYING PHASE ===
    this.simTime += step;
    // Expire locked doors, shapeshift evidences & world VFX
    this.lockedDoors = this.lockedDoors.filter((d) => d.unlockAt > this.simTime);
    this.evidences = this.evidences.filter((e) => e.expiresAt > this.simTime);
    this.worldEffects = this.worldEffects.filter((fx) => this.simTime - fx.at <= 2.4);

    // Clear short kill banner after 2.6s
    if (this.killEvent && this.simTime - this.killEvent.at > 2.6) {
      this.killEvent = null;
    }

    // Critical sabotage deadline
    if (this.sabotage && this.sabotage.deadlineAt !== null && this.simTime >= this.sabotage.deadlineAt) {
      this.phase = 'game_over';
      this.gameOver = {
        winner: 'impostor',
        reason:
          this.sabotage.kind === 'reactor'
            ? 'Reaktör eridi! Gemi imha oldu!'
            : 'Oksijen tamamen tükendi!',
        impostorIds: this.actors.filter((a) => a.team === 'impostor').map((a) => a.id),
      };
      return;
    }

    // Step AI bots
    const sabCdLeft = Math.max(0, this.sabotageCooldownUntil - this.simTime);
    for (const a of this.actors) {
      if (!a.isBot && !this.botTakeoverIds.has(a.id)) continue;
      const brain = this.brains.get(a.id);
      if (brain) {
        stepPlayingBot(
          a,
          brain,
          this.actors,
          this.bodies,
          this.sabotage,
          this.lockedDoors,
          this.simTime,
          sabCdLeft,
          this.settings,
          (id, act) => this.applyAction(id, act),
        );
      }
    }

    // Update actor timers & movement physics
    const speed = BASE_SPEED * this.settings.playerSpeed;
    for (const a of this.actors) {
      if (a.killCooldown > 0) a.killCooldown = Math.max(0, a.killCooldown - step);
      if (a.ventCooldown > 0) a.ventCooldown = Math.max(0, a.ventCooldown - step);
      if (a.shapeshiftCooldown > 0) a.shapeshiftCooldown = Math.max(0, a.shapeshiftCooldown - step);

      if (a.disguise && this.simTime >= a.disguise.expiresAt) {
        a.disguise = null;
        a.shapeshiftCooldown = 18;
      }

      // Engineer vent stay limit (15s max inside vent)
      if (a.inVentId && a.role === 'engineer') {
        a.ventStayTimer = Math.max(0, a.ventStayTimer - step);
        if (a.ventStayTimer <= 0) {
          a.ventAnimAt = this.simTime;
          a.ventAnimDir = 'out';
          a.ventAnimVentId = a.inVentId;
          a.inVentId = null;
          a.ventCooldown = 18;
        }
      }

      if (a.inVentId || a.watchingCameras) {
        a.vx = 0;
        a.vy = 0;
        continue;
      }

      const mag = Math.hypot(a.vx, a.vy);
      if (mag > 0.01) {
        const nx = a.vx / Math.max(1, mag);
        const ny = a.vy / Math.max(1, mag);
        const moveDist = speed * (a.alive ? 1 : 1.25) * step;
        const targetX = a.x + nx * moveDist;
        const targetY = a.y + ny * moveDist;

        if (!a.alive) {
          // Ghosts float freely inside map bounds
          a.x = Math.max(60, Math.min(2340, targetX));
          a.y = Math.max(80, Math.min(1320, targetY));
        } else {
          if (isPositionWalkable(targetX, a.y, ACTOR_RADIUS, this.lockedDoors)) {
            a.x = targetX;
          }
          if (isPositionWalkable(a.x, targetY, ACTOR_RADIUS, this.lockedDoors)) {
            a.y = targetY;
          }
        }

        if (Math.abs(nx) > 0.08) a.facing = nx > 0 ? 1 : -1;
        a.walkPhase += step * 13;
      }
    }

    this.checkWinConditions();
  }

  private respawnAtCafeteria(): void {
    const spawns = getCafeteriaSpawnPositions(this.actors.length);
    this.bodies = [];
    this.evidences = [];
    this.worldEffects = [];
    this.lockedDoors = [];
    this.emergencyCooldownUntil = this.simTime + 15;

    this.actors.forEach((a, idx) => {
      a.x = spawns[idx].x;
      a.y = spawns[idx].y;
      a.vx = 0;
      a.vy = 0;
      a.inVentId = null;
      a.watchingCameras = false;
      a.workingTaskUntil = 0;
      a.disguise = null;
      if (a.team === 'impostor') {
        a.killCooldown = this.settings.killCooldownSec;
      }
      if (a.isBot) {
        const brain = this.brains.get(a.id);
        if (brain) clearRoundWitnessReports(brain);
      }
    });
  }

  private startMeeting(
    caller: AmongActor,
    reason: 'emergency' | 'body',
    body?: DeadBody,
  ): void {
    this.phase = 'meeting';
    this.sabotage = null;
    this.lockedDoors = [];
    this.killEvent = null;

    this.lastBotChatSimTime = -99;
    let botSlot = 0;
    for (const a of this.actors) {
      a.vx = 0;
      a.vy = 0;
      a.inVentId = null;
      a.watchingCameras = false;
      a.disguise = null;
      if (a.isBot) {
        const brain = this.brains.get(a.id);
        if (brain) resetBotForMeeting(brain, this.simTime, this.settings.discussionSec, botSlot++);
      }
    }

    const discussionEndsAt = this.simTime + this.settings.discussionSec;
    const votingEndsAt = discussionEndsAt + this.settings.votingSec;

    this.meeting = {
      reason,
      callerId: caller.id,
      callerName: caller.name,
      callerColorId: caller.colorId,
      victimName: body?.victimName,
      victimColorId: body?.colorId,
      bodyRoomName: body ? ROOM_BY_ID[body.roomId]?.name : undefined,
      startedAt: this.simTime,
      discussionEndsAt,
      votingEndsAt,
      votes: {},
      typingActors: [],
      voteRevealStartedAt: null,
      voteRevealEndsAt: null,
      chat: [
        {
          id: `sys_${this.nextEventId++}`,
          fromId: 'system',
          fromName: 'GEMİ SİSTEMİ',
          colorId: 'cyan',
          text:
            reason === 'body' && body
              ? `${caller.name}, ${ROOM_BY_ID[body.roomId]?.name ?? 'koridor'} bölgesinde ${body.victimName} cesedini raporladı!`
              : `${caller.name} Kafeterya'dan Acil Toplantı çağırdı!`,
          isGhost: false,
          ts: this.simTime,
        },
      ],
      resolved: false,
    };

    this.hooks.onMeetingStarted?.(reason);
  }

  private resolveMeetingVotes(): void {
    if (!this.meeting || this.meeting.resolved) return;
    this.meeting.resolved = true;

    const tally = new Map<string, number>();
    for (const target of Object.values(this.meeting.votes)) {
      tally.set(target, (tally.get(target) ?? 0) + 1);
      if (target !== 'skip') {
        this.receivedVotesByActor.set(target, (this.receivedVotesByActor.get(target) ?? 0) + 1);
      }
    }

    let topTarget: string | null = null;
    let topCount = 0;
    let tied = false;

    for (const [target, count] of tally.entries()) {
      if (count > topCount) {
        topCount = count;
        topTarget = target;
        tied = false;
      } else if (count === topCount) {
        tied = true;
      }
    }

    let ejectedActor: AmongActor | null = null;
    if (topTarget && topTarget !== 'skip' && !tied && topCount > 0) {
      ejectedActor = this.getActor(topTarget) ?? null;
    }

    if (ejectedActor && ejectedActor.alive) {
      ejectedActor.alive = false;
      ejectedActor.diedAt = this.simTime;
      const votersForTarget = Object.entries(this.meeting.votes)
        .filter(([, t]) => t === ejectedActor!.id)
        .map(([voterId]) => voterId);
      this.hooks.onEjected?.(ejectedActor.id, ejectedActor.team === 'impostor', votersForTarget);
    } else {
      this.hooks.onEjected?.(null, false, []);
    }

    const remainingImps = this.actors.filter((a) => a.alive && a.team === 'impostor').length;
    const reasonText = ejectedActor
      ? this.settings.confirmEjects
        ? ejectedActor.team === 'impostor'
          ? `${ejectedActor.name} bir Sahtekârdı! (${remainingImps} Sahtekâr kaldı)`
          : `${ejectedActor.name} Sahtekâr değildi. (${remainingImps} Sahtekâr kaldı)`
        : `${ejectedActor.name} uzaya fırlatıldı.`
      : tied
        ? 'Oylar eşit çıktı — kimse fırlatılmadı.'
        : 'Çoğunluk atladı — kimse fırlatılmadı.';

    this.phase = 'ejecting';
    this.ejection = {
      ejectedId: ejectedActor?.id ?? null,
      ejectedName: ejectedActor?.name ?? null,
      ejectedColorId: ejectedActor?.colorId ?? null,
      ejectedHatId: ejectedActor?.hatId ?? null,
      wasImpostor: ejectedActor?.team === 'impostor',
      confirmEjects: this.settings.confirmEjects,
      remainingImpostors: remainingImps,
      reasonText,
      endsAt: this.simTime + 4.8,
    };
  }

  applyAction(actorId: string, action: AmongClientAction): void {
    const actor = this.getActor(actorId);
    if (!actor) return;

    if (action.type === 'move') {
      if (this.phase !== 'playing') return;
      actor.vx = Math.max(-1, Math.min(1, Number(action.vx) || 0));
      actor.vy = Math.max(-1, Math.min(1, Number(action.vy) || 0));
      return;
    }

    if (action.type === 'set_cameras') {
      if (this.phase !== 'playing' || !actor.alive) return;
      actor.watchingCameras = Boolean(action.active);
      return;
    }

    if (action.type === 'start_medbay_scan') {
      if (this.phase !== 'playing' || !actor.alive) return;
      actor.medbayScanningUntil = this.simTime + 4.5;
      recordWitnessEvent(
        this.brains,
        this.actors,
        'medbay',
        actor,
        this.lockedDoors,
        this.sabotage?.kind === 'lights',
      );
      return;
    }

    if (action.type === 'trigger_visual_task') {
      if (this.phase !== 'playing' || !actor.alive || actor.team !== 'crew') return;
      if (action.kind === 'medbay_scan') {
        actor.medbayScanningUntil = this.simTime + 4.5;
        recordWitnessEvent(
          this.brains,
          this.actors,
          'medbay',
          actor,
          this.lockedDoors,
          this.sabotage?.kind === 'lights',
        );
      } else if (action.kind === 'clear_asteroids') {
        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'weapons_laser',
          x: 2055,
          y: 215,
          colorId: actor.colorId,
          at: this.simTime,
        });
      } else if (action.kind === 'prime_shields') {
        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'shields_glow',
          x: actor.x,
          y: actor.y,
          colorId: actor.colorId,
          at: this.simTime,
        });
      } else if (action.kind === 'empty_chute') {
        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'trash_eject',
          x: 1475,
          y: 1275,
          colorId: actor.colorId,
          at: this.simTime,
        });
      }
      return;
    }

    if (action.type === 'complete_task') {
      if (this.phase !== 'playing' || actor.team !== 'crew') return;
      const task = actor.tasks.find((t) => t.id === action.taskId && !t.completed);
      if (!task) return;
      if (Math.hypot(actor.x - task.x, actor.y - task.y) > 130) return;
      task.completed = true;
      actor.workingTaskUntil = 0;
      this.worldEffects.push({
        id: this.nextEventId++,
        kind: 'task_spark',
        x: task.x,
        y: task.y,
        colorId: actor.colorId,
        at: this.simTime,
      });
      if (task.kind === 'medbay_scan' && actor.alive) {
        recordWitnessEvent(
          this.brains,
          this.actors,
          'medbay',
          actor,
          this.lockedDoors,
          this.sabotage?.kind === 'lights',
        );
      }
      this.hooks.onTaskCompleted?.(actor.id, task, !actor.alive);
      this.checkWinConditions();
      return;
    }

    if (action.type === 'kill') {
      if (this.phase !== 'playing' || !actor.alive || actor.team !== 'impostor') return;
      if (actor.killCooldown > 0 || actor.inVentId) return;
      const target = this.getActor(action.targetId);
      if (!target || !target.alive || target.team === 'impostor' || target.inVentId) return;
      if (Math.hypot(actor.x - target.x, actor.y - target.y) > KILL_RANGE) return;

      target.alive = false;
      target.diedAt = this.simTime;
      target.watchingCameras = false;
      target.workingTaskUntil = 0;
      actor.x = target.x;
      actor.y = target.y;
      actor.killCooldown = this.settings.killCooldownSec;

      this.worldEffects.push({
        id: this.nextEventId++,
        kind: 'kill_slash',
        x: target.x,
        y: target.y,
        colorId: target.colorId,
        at: this.simTime,
      });

      const roomId = getRoomAt(target.x, target.y)?.id ?? 'cafeteria';
      this.bodies.push({
        id: `body_${this.nextEventId++}`,
        victimId: target.id,
        victimName: target.name,
        colorId: target.colorId,
        hatId: target.hatId,
        roomId,
        x: target.x,
        y: target.y,
        createdAt: this.simTime,
      });

      const killAnims: KillAnimationKind[] = ['knife', 'tongue', 'gun', 'neck_snap'];
      const chosenAnim = killAnims[Math.floor(Math.random() * killAnims.length)];
      this.killEvent = {
        id: this.nextEventId++,
        killerId: actor.id,
        killerName: actor.disguise ? actor.disguise.name : actor.name,
        killerColorId: actor.disguise ? actor.disguise.colorId : actor.colorId,
        killerHatId: actor.disguise ? actor.disguise.hatId : actor.hatId,
        victimId: target.id,
        victimName: target.name,
        victimColorId: target.colorId,
        victimHatId: target.hatId,
        animation: chosenAnim,
        at: this.simTime,
      };

      recordWitnessEvent(
        this.brains,
        this.actors,
        'kill',
        actor,
        this.lockedDoors,
        this.sabotage?.kind === 'lights',
        target.id,
      );
      this.hooks.onKill?.(actor.id, target.id, chosenAnim);
      this.checkWinConditions();
      return;
    }

    if (action.type === 'vent_toggle') {
      if (this.phase !== 'playing' || !actor.alive) return;
      const canVent = actor.team === 'impostor' || actor.role === 'engineer';
      if (!canVent) return;

      if (actor.inVentId) {
        const exitVentId = actor.inVentId;
        actor.ventAnimAt = this.simTime;
        actor.ventAnimDir = 'out';
        actor.ventAnimVentId = exitVentId;
        actor.inVentId = null;
        if (actor.role === 'engineer') actor.ventCooldown = 18;
        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'vent_poof',
          x: actor.x,
          y: actor.y,
          colorId: actor.disguise ? actor.disguise.colorId : actor.colorId,
          at: this.simTime,
        });
        recordWitnessEvent(
          this.brains,
          this.actors,
          'vent',
          actor,
          this.lockedDoors,
          this.sabotage?.kind === 'lights',
        );
        this.hooks.onVent?.(actor.id);
        return;
      }

      if (actor.role === 'engineer' && actor.ventCooldown > 0) return;
      const nearVent = VENTS.find((v) => Math.hypot(v.x - actor.x, v.y - actor.y) <= VENT_RANGE);
      if (!nearVent) return;
      actor.ventAnimAt = this.simTime;
      actor.ventAnimDir = 'in';
      actor.ventAnimVentId = nearVent.id;
      actor.inVentId = nearVent.id;
      actor.x = nearVent.x;
      actor.y = nearVent.y;
      actor.vx = 0;
      actor.vy = 0;
      actor.workingTaskUntil = 0;
      if (actor.role === 'engineer') actor.ventStayTimer = 15;
      this.worldEffects.push({
        id: this.nextEventId++,
        kind: 'vent_poof',
        x: nearVent.x,
        y: nearVent.y,
        colorId: actor.disguise ? actor.disguise.colorId : actor.colorId,
        at: this.simTime,
      });
      recordWitnessEvent(
        this.brains,
        this.actors,
        'vent',
        actor,
        this.lockedDoors,
        this.sabotage?.kind === 'lights',
      );
      this.hooks.onVent?.(actor.id);
      return;
    }

    if (action.type === 'vent_move') {
      if (this.phase !== 'playing' || !actor.alive || !actor.inVentId) return;
      const cur = VENT_BY_ID[actor.inVentId];
      const next = VENT_BY_ID[action.ventId];
      if (!cur || !next || !cur.links.includes(next.id)) return;
      actor.inVentId = next.id;
      actor.x = next.x;
      actor.y = next.y;
      this.hooks.onVent?.(actor.id);
      return;
    }

    if (action.type === 'shapeshift') {
      if (this.phase !== 'playing' || !actor.alive || actor.role !== 'shapeshifter') return;
      if (action.targetId === null) {
        actor.disguise = null;
        actor.shapeshiftCooldown = 16;
        this.hooks.onShapeshift?.(actor.id);
        return;
      }
      if (actor.shapeshiftCooldown > 0) return;
      const target = this.getActor(action.targetId);
      if (!target || !target.alive || target.id === actor.id) return;

      actor.disguise = {
        targetId: target.id,
        name: target.name,
        colorId: target.colorId,
        hatId: target.hatId,
        expiresAt: this.simTime + 30,
      };
      this.evidences.push({
        id: `ev_${this.nextEventId++}`,
        colorId: actor.colorId,
        x: actor.x,
        y: actor.y,
        expiresAt: this.simTime + 25,
      });
      this.worldEffects.push({
        id: this.nextEventId++,
        kind: 'shapeshift_egg',
        x: actor.x,
        y: actor.y,
        colorId: target.colorId,
        at: this.simTime,
      });
      this.hooks.onShapeshift?.(actor.id);
      return;
    }

    if (action.type === 'sabotage') {
      if (this.phase !== 'playing' || actor.team !== 'impostor') return;
      if (this.sabotage || this.simTime < this.sabotageCooldownUntil) return;

      this.sabotageCooldownUntil = this.simTime + 30;
      const isCrit = action.kind === 'reactor' || action.kind === 'o2';
      this.sabotage = {
        kind: action.kind,
        startedAt: this.simTime,
        deadlineAt: isCrit ? this.simTime + CRITICAL_SABOTAGE_SEC : null,
        fixedPanels: [],
        lightSwitches:
          action.kind === 'lights'
            ? [false, Math.random() < 0.5, false, Math.random() < 0.5, false]
            : [true, true, true, true, true],
      };
      this.hooks.onSabotageStarted?.();
      return;
    }

    if (action.type === 'lock_door') {
      if (this.phase !== 'playing' || actor.team !== 'impostor') return;
      if (!LOCKABLE_ROOMS.includes(action.roomId)) return;
      const cd = this.doorCooldownUntil[action.roomId] ?? 0;
      if (this.simTime < cd) return;
      this.doorCooldownUntil[action.roomId] = this.simTime + 24;
      const matching = DOOR_SLOTS.filter((d) => d.roomId === action.roomId);
      for (const slot of matching) {
        this.lockedDoors = this.lockedDoors.filter((d) => d.doorId !== slot.doorId);
        this.lockedDoors.push({ ...slot, unlockAt: this.simTime + 10, lockedAt: this.simTime });
        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'door_slam',
          x: slot.x + slot.w / 2,
          y: slot.y + slot.h / 2,
          colorId: 'gray',
          at: this.simTime,
        });
      }
      return;
    }

    if (action.type === 'toggle_light_switch') {
      if (this.phase !== 'playing' || !actor.alive || this.sabotage?.kind !== 'lights') return;
      const panel = SABOTAGE_PANELS.find((p) => p.id === 'panel_lights');
      if (!panel || Math.hypot(actor.x - panel.x, actor.y - panel.y) > 130) return;
      if (action.index < 0 || action.index >= 5) return;
      this.sabotage.lightSwitches[action.index] = !this.sabotage.lightSwitches[action.index];
      if (this.sabotage.lightSwitches.every(Boolean)) {
        this.sabotage = null;
        this.hooks.onSabotageFixed?.(actor.id);
      }
      return;
    }

    if (action.type === 'fix_sabotage_panel') {
      if (this.phase !== 'playing' || !actor.alive || !this.sabotage) return;
      const panel = SABOTAGE_PANELS.find(
        (p) => p.id === action.panelId && p.kind === this.sabotage!.kind,
      );
      if (!panel || Math.hypot(actor.x - panel.x, actor.y - panel.y) > 135) return;
      if (!this.sabotage.fixedPanels.includes(panel.id)) {
        this.sabotage.fixedPanels.push(panel.id);
      }
      const needed = SABOTAGE_PANELS.filter((p) => p.kind === this.sabotage!.kind).length;
      if (this.sabotage.fixedPanels.length >= needed) {
        this.sabotage = null;
        this.hooks.onSabotageFixed?.(actor.id);
      }
      return;
    }

    if (action.type === 'report_body') {
      if (this.phase !== 'playing' || !actor.alive || actor.inVentId) return;
      const body = this.bodies.find((b) => Math.hypot(b.x - actor.x, b.y - actor.y) <= REPORT_RANGE);
      if (!body) return;
      this.startMeeting(actor, 'body', body);
      return;
    }

    if (action.type === 'call_emergency') {
      if (this.phase !== 'playing' || !actor.alive || actor.inVentId) return;
      if (actor.emergencyCallsLeft <= 0 || this.simTime < this.emergencyCooldownUntil) return;
      if (this.sabotage && (this.sabotage.kind === 'reactor' || this.sabotage.kind === 'o2')) return;
      if (Math.hypot(actor.x - CAFETERIA_TABLE.x, actor.y - CAFETERIA_TABLE.y) > CAFETERIA_TABLE.interactRadius + 24) {
        return;
      }
      actor.emergencyCallsLeft -= 1;
      this.startMeeting(actor, 'emergency');
      return;
    }

    if (action.type === 'meeting_chat') {
      if (this.phase !== 'meeting' || !this.meeting) return;
      const clean = String(action.text || '').replace(/\s+/g, ' ').trim().slice(0, 180);
      if (!clean) return;
      this.meeting.chat.push({
        id: `mc_${this.nextEventId++}`,
        fromId: actor.id,
        fromName: actor.name,
        colorId: actor.colorId,
        text: clean,
        isGhost: !actor.alive,
        ts: this.simTime,
      });
      if (actor.isBot) {
        this.lastBotChatSimTime = this.simTime;
      }
      this.hooks.onMeetingChat?.(actor.id, actor.isBot);
      if (actor.alive && this.meeting.voteRevealEndsAt === null) {
        const botMsgCount = this.meeting.chat.filter(
          (m) => m.fromId !== 'system' && this.getActor(m.fromId)?.isBot,
        ).length;
        const allowDebateReplies = !actor.isBot || botMsgCount < 14;
        parseFreeChatForBots(
          this.brains,
          this.actors,
          actor.id,
          clean,
          this.simTime,
          allowDebateReplies,
          actor.isBot,
        );
      }
      return;
    }

    if (action.type === 'meeting_quick_claim') {
      if (this.phase !== 'meeting' || !this.meeting || !actor.alive) return;
      const target = action.targetId ? this.getActor(action.targetId) : undefined;
      const tLabel = target
        ? `${target.name} (${COLOR_BY_ID[target.colorId]?.name ?? target.colorId})`
        : 'Biri';
      const roomLabel = action.roomId
        ? (ROOM_BY_ID[action.roomId]?.name ?? 'Kafeterya')
        : getRoomNameAt(actor.x, actor.y);

      let text = '';
      if (action.claimKind === 'kill_saw' && target) {
        text = `ACİL! ${tLabel} tam gözümün önünde cinayet işledi! Hemen atalım!`;
      } else if (action.claimKind === 'accuse' && target) {
        text = `Bence ${tLabel} çok şüpheli, ona oy verelim!`;
      } else if (action.claimKind === 'vent_saw' && target) {
        text = `${tLabel} havalandırmadan çıkarken yakaladım!`;
      } else if (action.claimKind === 'vouch' && target) {
        text = `${tLabel} benimleydi, kesin temiz!`;
      } else if (action.claimKind === 'alibi') {
        text = `Ben ${roomLabel} odasında görev yapıyordum.`;
      }
      if (!text) return;

      this.meeting.chat.push({
        id: `mq_${this.nextEventId++}`,
        fromId: actor.id,
        fromName: actor.name,
        colorId: actor.colorId,
        text,
        isGhost: false,
        ts: this.simTime,
      });
      this.hooks.onMeetingChat?.(actor.id, actor.isBot);
      applyClaimToBotBrains(
        this.brains,
        this.actors,
        actor.id,
        action.claimKind,
        target?.id,
        this.simTime,
        true,
        action.claimKind === 'alibi' ? roomLabel : undefined,
      );
      return;
    }

    if (action.type === 'cast_vote') {
      if (this.phase !== 'meeting' || !this.meeting || !actor.alive) return;
      if (this.meeting.voteRevealEndsAt !== null) return;
      if (this.simTime < this.meeting.discussionEndsAt) return;
      if (this.meeting.votes[actor.id]) return;
      if (action.targetId !== 'skip') {
        const target = this.getActor(action.targetId);
        if (!target || !target.alive) return;
      }
      this.meeting.votes[actor.id] = action.targetId;
    }
  }

  /** Builds a cheat-proof, role-masked view tailored strictly to viewerId (or spectator) */
  buildViewForPlayer(viewerId: string, isSpectator = false): PublicAmongView {
    const me = this.getActor(viewerId) ?? this.actors[0];
    const revealAllRoles = this.phase === 'game_over' || isSpectator || (!me.alive && !isSpectator);
    const viewerIsImpostor = !isSpectator && me.team === 'impostor';

    const actorsView: PublicActorView[] = this.actors.map((a) => {
      const showRole =
        revealAllRoles ||
        a.id === me.id ||
        (viewerIsImpostor && a.team === 'impostor');
      const disguised = Boolean(a.disguise);
      return {
        id: a.id,
        name: a.name,
        colorId: a.colorId,
        hatId: a.hatId,
        isBot: a.isBot,
        alive: a.alive,
        x: a.x,
        y: a.y,
        vx: a.vx,
        vy: a.vy,
        facing: a.facing,
        walkPhase: a.walkPhase,
        inVentId: a.inVentId,
        ventAnimAt: a.ventAnimAt,
        ventAnimDir: a.ventAnimDir,
        ventAnimVentId: a.ventAnimVentId,
        medbayScanning: a.medbayScanningUntil > this.simTime,
        workingTask: a.workingTaskUntil > this.simTime,
        watchingCameras: a.watchingCameras,
        knownRole: showRole ? a.role : undefined,
        displayName: a.disguise ? a.disguise.name : a.name,
        displayColorId: a.disguise ? a.disguise.colorId : a.colorId,
        displayHatId: a.disguise ? a.disguise.hatId : a.hatId,
        isDisguised: viewerIsImpostor || revealAllRoles ? disguised : undefined,
        diedAt: a.diedAt,
      };
    });

    const { done, total } = this.getTaskTotals();
    const doorCooldowns: Partial<Record<RoomId, number>> = {};
    for (const rId of LOCKABLE_ROOMS) {
      const left = Math.max(0, (this.doorCooldownUntil[rId] ?? 0) - this.simTime);
      if (left > 0) doorCooldowns[rId] = Number(left.toFixed(1));
    }

    // Hide ghost-only chat from living players!
    const meetingView: MeetingState | null = this.meeting
      ? {
          ...this.meeting,
          chat: this.meeting.chat.filter((m) => !m.isGhost || !me.alive || isSpectator),
        }
      : null;

    return {
      simTime: this.simTime,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      myId: isSpectator ? '__SPECTATOR__' : me.id,
      isSpectator,
      myRole: isSpectator ? 'crewmate' : me.role,
      myTeam: isSpectator ? 'crew' : me.team,
      myTasks: isSpectator ? [] : me.tasks,
      myKillCooldown: viewerIsImpostor ? me.killCooldown : 0,
      myVentCooldown: !isSpectator ? me.ventCooldown : 0,
      myVentStayTimer: !isSpectator ? me.ventStayTimer : 0,
      myShapeshiftCooldown: !isSpectator && me.role === 'shapeshifter' ? me.shapeshiftCooldown : 0,
      myDisguiseEndsAt: !isSpectator && me.disguise ? me.disguise.expiresAt : null,
      myDisguiseName: !isSpectator && me.disguise ? me.disguise.name : null,
      myDisguiseColorId: !isSpectator && me.disguise ? me.disguise.colorId : null,
      myEmergencyCallsLeft: !isSpectator ? me.emergencyCallsLeft : 0,
      emergencyCooldownLeft: Math.max(0, this.emergencyCooldownUntil - this.simTime),
      sabotageCooldownLeft: viewerIsImpostor ? Math.max(0, this.sabotageCooldownUntil - this.simTime) : 0,
      doorCooldowns: viewerIsImpostor ? doorCooldowns : {},
      totalTasksCompleted: done,
      totalTasksCount: total,
      actors: actorsView,
      bodies: this.bodies,
      evidences: this.evidences,
      worldEffects: this.worldEffects,
      sabotage: this.sabotage,
      lockedDoors: this.lockedDoors,
      meeting: meetingView,
      ejection: this.ejection,
      killEvent: this.killEvent,
      gameOver: this.gameOver,
      settings: this.settings,
      camerasActiveCount: this.actors.filter((a) => a.alive && a.watchingCameras).length,
    };
  }
}
