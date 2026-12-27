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
import {
  AMONG_COLORS,
  AMONG_HATS,
  AMONG_PETS,
  AMONG_SKINS,
  BOT_NAMES,
  COLOR_BY_ID,
  DEFAULT_AMONG_SETTINGS,
} from './constants.ts';
import {
  ACTOR_RADIUS,
  CAFETERIA_TABLE,
  DOOR_SLOTS,
  getCafeteriaSpawnPositions,
  getRoomAt,
  getRoomNameAt,
  isPositionWalkable,
  LOCKABLE_ROOMS,
  MAP_HEIGHT,
  MAP_WIDTH,
  ROOM_BY_ID,
  SABOTAGE_PANELS,
  SHIELDS_GLOW_POS,
  STORAGE_CHUTE_POS,
  TASK_STATIONS,
  VENT_BY_ID,
  VENTS,
  WEAPONS_LASER_POS,
} from './map.ts';
import type {
  ActiveSabotage,
  AmongActor,
  AmongClientAction,
  AmongMatchSettings,
  AmongNetEvent,
  AmongNetEventKind,
  AmongPhase,
  AmongRole,
  AmongSimulationCheckpoint,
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
  SabotageKind,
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
  skinId?: string;
  petId?: string;
  isBot?: boolean;
}

export interface AmongSimHooks {
  onKill?: (killerId: string, victimId: string, animation: KillAnimationKind) => void;
  onSheriffShot?: (sheriffId: string, targetId: string, hitImpostor: boolean) => void;
  onShieldCast?: (guardianId: string, targetId: string) => void;
  onShieldBlock?: (guardianId: string, targetId: string) => void;
  onGuardianAwakened?: (actorId: string) => void;
  onTaskCompleted?: (actorId: string, task: TaskInstance, wasGhost: boolean) => void;
  onSabotageFixed?: (actorId: string, kind: SabotageKind) => void;
  onMeetingStarted?: (reason: 'emergency' | 'body') => void;
  onMeetingChat?: (fromId: string, isBot: boolean) => void;
  onVoteCast?: (voterId: string) => void;
  onVoteReveal?: () => void;
  onEjected?: (
    ejectedId: string | null,
    wasImpostor: boolean,
    votersForTarget: string[],
    wasJester?: boolean,
  ) => void;
  onVent?: (actorId: string, dir: 'in' | 'out' | 'move') => void;
  onSabotageStarted?: (kind: SabotageKind) => void;
  onShapeshift?: (actorId: string) => void;
}

const BASE_SPEED = 225;
const KILL_RANGE = 102;
const PROTECT_RANGE = 155;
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
  public netEvents: AmongNetEvent[] = [];
  public sabotage: ActiveSabotage | null = null;
  public lockedDoors: LockedDoor[] = [];
  public meeting: MeetingState | null = null;
  public ejection: EjectionState | null = null;
  public killEvent: KillBannerEvent | null = null;
  public gameOver: GameOverState | null = null;

  public emergencyCooldownUntil = 15;
  public sabotageCooldownUntil = 14;
  public doorCooldownUntil: Partial<Record<RoomId, number>> = {};
  public guardianAssigned = false;

  private brains = new Map<string, BotBrain>();
  private botTakeoverIds = new Set<string>();
  private nextEventId = 1;
  private lastBotChatSimTime = -99;
  private hooks: AmongSimHooks;
  public receivedVotesByActor = new Map<string, number>();
  private viewEpoch = 0;
  private viewCache: {
    epoch: number;
    taskTotals: { done: number; total: number };
    camerasActiveCount: number;
    impostorDoorCooldowns: Partial<Record<RoomId, number>> | null;
    meetingAlive: MeetingState | null;
    meetingFull: MeetingState | null;
    actorsFullReveal: PublicActorView[] | null;
    actorsImpostor: PublicActorView[] | null;
    actorsBaseCrew: PublicActorView[] | null;
    eventsImpostor: AmongNetEvent[] | null;
  } | null = null;

  public isBotControlled(actor: AmongActor): boolean {
    return actor.isBot || this.botTakeoverIds.has(actor.id);
  }

  public getBotTakeoverIds(): Set<string> {
    return this.botTakeoverIds;
  }

  setBotTakeover(actorId: string, active: boolean): void {
    const actor = this.getActor(actorId);
    if (!actor || actor.isBot) return;
    this.viewEpoch += 1;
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

  private emitNetEvent(
    kind: AmongNetEventKind,
    data?: { x?: number; y?: number; actorId?: string; targetId?: string; meta?: string },
  ): void {
    this.netEvents.push({
      id: this.nextEventId++,
      at: this.simTime,
      kind,
      x: data?.x !== undefined ? Math.round(data.x) : undefined,
      y: data?.y !== undefined ? Math.round(data.y) : undefined,
      actorId: data?.actorId,
      targetId: data?.targetId,
      meta: data?.meta,
    });
    if (this.netEvents.length > 64) {
      this.netEvents.splice(0, this.netEvents.length - 64);
    }
  }

  constructor(opts: {
    humans: AmongMatchPlayerSeed[];
    settings?: Partial<AmongMatchSettings>;
    hooks?: AmongSimHooks;
    forcedRoleForFirstHuman?: AmongRole;
    skipInit?: boolean;
  }) {
    this.settings = { ...DEFAULT_AMONG_SETTINGS, ...(opts.settings ?? {}) };
    this.hooks = opts.hooks ?? {};
    if (opts.skipInit) return;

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
    const skinPool = AMONG_SKINS.map((s) => s.id);
    const petPool = AMONG_PETS.map((p) => p.id);
    let botIdx = 1;
    while (seeds.length < total) {
      const color =
        AMONG_COLORS.find((c) => !usedColors.has(c.id))?.id ??
        AMONG_COLORS[seeds.length % AMONG_COLORS.length].id;
      usedColors.add(color);
      const name = botNamePool.pop() ?? `Bot-${botIdx++}`;
      seeds.push({
        id: `bot_${botIdx++}_${Math.random().toString(36).slice(2, 5)}`,
        name,
        colorId: color,
        hatId: hatPool[Math.floor(Math.random() * hatPool.length)],
        skinId: Math.random() < 0.62 ? skinPool[1 + Math.floor(Math.random() * (skinPool.length - 1))] : 'none',
        petId: Math.random() < 0.48 ? petPool[1 + Math.floor(Math.random() * (petPool.length - 1))] : 'none',
        isBot: true,
      });
    }

    // Assign Roles cleanly with balanced counts
    const impCount = total >= 6 && this.settings.impostorCount === 2 ? 2 : 1;
    const roleSlots: AmongRole[] = [];
    for (let i = 0; i < impCount; i++) {
      if (i === 0 && this.settings.enableShapeshifter) {
        roleSlots.push('shapeshifter');
      } else {
        roleSlots.push('impostor');
      }
    }
    if (this.settings.enableJester && total >= 6 && roleSlots.length < total) {
      roleSlots.push('jester');
    }
    if (this.settings.enableSheriff && total >= 5 && roleSlots.length < total) {
      roleSlots.push('sheriff');
    }
    if (this.settings.enableEngineer && roleSlots.length < total) roleSlots.push('engineer');
    if (this.settings.enableScientist && roleSlots.length < total) roleSlots.push('scientist');
    while (roleSlots.length < total) roleSlots.push('crewmate');

    const assignedRoles = shuffle(roleSlots);
    if (opts.forcedRoleForFirstHuman) {
      let idx = assignedRoles.indexOf(opts.forcedRoleForFirstHuman);
      if (
        idx < 0 &&
        (opts.forcedRoleForFirstHuman === 'impostor' ||
          opts.forcedRoleForFirstHuman === 'shapeshifter')
      ) {
        idx = assignedRoles.findIndex((r) => r === 'impostor' || r === 'shapeshifter');
      }
      if (idx >= 0) {
        [assignedRoles[0], assignedRoles[idx]] = [assignedRoles[idx], assignedRoles[0]];
      }
      assignedRoles[0] = opts.forcedRoleForFirstHuman;
    }

    const spawns = getCafeteriaSpawnPositions(total);
    const taskCount = Math.max(
      4,
      Math.min(TASK_STATIONS.length, Math.round(this.settings.tasksPerPlayer || 7)),
    );
    const sheriffInitCd = Math.min(14, this.settings.sheriffCooldownSec ?? 24);

    this.actors = seeds.map((seed, idx) => {
      const role = assignedRoles[idx];
      const team =
        role === 'impostor' || role === 'shapeshifter'
          ? 'impostor'
          : role === 'jester'
            ? 'neutral'
            : 'crew';
      const taskSample = shuffle(TASK_STATIONS)
        .slice(0, taskCount)
        .map((st) => ({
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
        skinId: seed.skinId || 'none',
        petId: seed.petId || 'none',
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
        sheriffCooldown: sheriffInitCd,
        protectCooldown: 8,
        protectedUntil: 0,
        protectedById: null,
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

  /** Exports a compact serializable Host Failover Checkpoint (stored ONLY in server memory!) */
  exportCheckpoint(): AmongSimulationCheckpoint {
    return {
      v: 1,
      simTime: this.simTime,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      settings: { ...this.settings },
      actors: this.actors.map((a) => ({
        ...a,
        disguise: a.disguise ? { ...a.disguise } : null,
        tasks: a.tasks.map((t) => ({ ...t })),
      })),
      bodies: this.bodies.map((b) => ({ ...b })),
      evidences: this.evidences.map((e) => ({ ...e })),
      sabotage: this.sabotage
        ? {
            ...this.sabotage,
            fixedPanels: [...this.sabotage.fixedPanels],
            lightSwitches: [...this.sabotage.lightSwitches],
            holdingReactorPanels: this.sabotage.holdingReactorPanels
              ? Object.fromEntries(
                  Object.entries(this.sabotage.holdingReactorPanels).map(([k, v]) => [k, [...v]]),
                )
              : undefined,
          }
        : null,
      lockedDoors: this.lockedDoors.map((d) => ({ ...d })),
      meeting: this.meeting
        ? {
            ...this.meeting,
            votes: { ...this.meeting.votes },
            chat: this.meeting.chat.map((c) => ({ ...c })),
            typingActors: this.meeting.typingActors.map((t) => ({ ...t })),
          }
        : null,
      ejection: this.ejection ? { ...this.ejection } : null,
      gameOver: this.gameOver
        ? { ...this.gameOver, impostorIds: [...this.gameOver.impostorIds] }
        : null,
      emergencyCooldownUntil: this.emergencyCooldownUntil,
      sabotageCooldownUntil: this.sabotageCooldownUntil,
      doorCooldownUntil: { ...this.doorCooldownUntil },
      guardianAssigned: this.guardianAssigned,
      botTakeoverIds: Array.from(this.botTakeoverIds),
      nextEventId: this.nextEventId,
      receivedVotesByActor: Array.from(this.receivedVotesByActor.entries()),
    };
  }

  /** Restores an active match seamlessly on a newly promoted multiplayer host! */
  static fromCheckpoint(
    cp: AmongSimulationCheckpoint,
    hooks?: AmongSimHooks,
  ): AmongSunSimulation {
    const sim = new AmongSunSimulation({
      humans: [],
      settings: cp.settings,
      hooks,
      skipInit: true,
    });
    sim.simTime = cp.simTime;
    sim.phase = cp.phase;
    sim.phaseEndsAt = cp.phaseEndsAt;
    sim.settings = { ...DEFAULT_AMONG_SETTINGS, ...cp.settings };
    sim.actors = cp.actors.map((a) => ({
      ...a,
      skinId: a.skinId || 'none',
      petId: a.petId || 'none',
      disguise: a.disguise
        ? {
            ...a.disguise,
            skinId: a.disguise.skinId || 'none',
            petId: a.disguise.petId || 'none',
          }
        : null,
      tasks: a.tasks.map((t) => ({ ...t })),
    }));
    sim.bodies = cp.bodies.map((b) => ({ ...b }));
    sim.evidences = cp.evidences.map((e) => ({ ...e }));
    sim.sabotage = cp.sabotage
      ? {
          ...cp.sabotage,
          fixedPanels: [...cp.sabotage.fixedPanels],
          lightSwitches: [...cp.sabotage.lightSwitches],
          holdingReactorPanels: cp.sabotage.holdingReactorPanels
            ? Object.fromEntries(
                Object.entries(cp.sabotage.holdingReactorPanels).map(([k, v]) => [k, [...v]]),
              )
            : undefined,
        }
      : null;
    sim.lockedDoors = cp.lockedDoors.map((d) => ({ ...d }));
    sim.meeting = cp.meeting
      ? {
          ...cp.meeting,
          votes: { ...cp.meeting.votes },
          chat: cp.meeting.chat.map((c) => ({ ...c })),
          typingActors: cp.meeting.typingActors.map((t) => ({ ...t })),
        }
      : null;
    sim.ejection = cp.ejection ? { ...cp.ejection } : null;
    sim.gameOver = cp.gameOver
      ? { ...cp.gameOver, impostorIds: [...cp.gameOver.impostorIds] }
      : null;
    sim.emergencyCooldownUntil = cp.emergencyCooldownUntil;
    sim.sabotageCooldownUntil = cp.sabotageCooldownUntil;
    sim.doorCooldownUntil = { ...cp.doorCooldownUntil };
    sim.guardianAssigned = Boolean(cp.guardianAssigned);
    sim.botTakeoverIds = new Set(cp.botTakeoverIds ?? []);
    sim.nextEventId = Math.max(1, cp.nextEventId ?? 1);
    sim.receivedVotesByActor = new Map(cp.receivedVotesByActor ?? []);

    sim.actors.forEach((a, idx) => {
      if (a.isBot || sim.botTakeoverIds.has(a.id)) {
        const b = createBotBrain(sim.simTime, idx);
        if (sim.phase === 'meeting' && sim.meeting) {
          resetBotForMeeting(b, sim.simTime, Math.max(2, sim.meeting.discussionEndsAt - sim.simTime), idx);
          if (sim.meeting.votes[a.id]) b.meetingVoted = true;
        }
        sim.brains.set(a.id, b);
      }
    });
    return sim;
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
    const aliveNonImps = this.actors.filter((a) => a.alive && a.team !== 'impostor');
    const impostorIds = this.actors.filter((a) => a.team === 'impostor').map((a) => a.id);

    if (aliveImps.length === 0) {
      this.phase = 'game_over';
      this.gameOver = {
        winner: 'crew',
        reason: 'Tüm Sahtekârlar etkisiz hale getirildi!',
        impostorIds,
      };
      this.emitNetEvent('game_over', { meta: 'crew' });
      return;
    }

    if (aliveImps.length >= aliveNonImps.length) {
      this.phase = 'game_over';
      this.gameOver = {
        winner: 'impostor',
        reason: 'Sahtekârlar gemide çoğunluğu ele geçirdi!',
        impostorIds,
      };
      this.emitNetEvent('game_over', { meta: 'impostor' });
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
      this.emitNetEvent('game_over', { meta: 'crew' });
    }
  }

  skipRoleReveal(): void {
    if (this.phase === 'role_reveal') {
      this.phase = 'playing';
      this.viewEpoch += 1;
    }
  }

  tick(dt: number): void {
    this.viewEpoch += 1;
    const rawDt = Math.max(0.001, dt);
    const nonPhysicsStep = Math.min(0.5, rawDt);
    const step = Math.min(0.05, rawDt);

    // Expire old net events (> 2.5s)
    this.netEvents = this.netEvents.filter((ev) => this.simTime - ev.at <= 2.5);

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
        const finishedEj = this.ejection;
        this.ejection = null;
        this.meeting = null;

        // JESTER SOLO VICTORY when voted out!
        if (finishedEj.wasJester && finishedEj.ejectedId) {
          this.phase = 'game_over';
          this.gameOver = {
            winner: 'neutral',
            reason: `${finishedEj.ejectedName} Soytarı olarak kendini uzaya fırlattırdı ve tek başına kazandı!`,
            impostorIds: this.actors.filter((a) => a.team === 'impostor').map((a) => a.id),
            jesterWinnerId: finishedEj.ejectedId,
          };
          this.emitNetEvent('game_over', {
            actorId: finishedEj.ejectedId,
            meta: 'neutral',
          });
          return;
        }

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

      if (this.meeting.voteRevealEndsAt !== null) {
        this.meeting.typingActors = [];
        if (this.simTime >= this.meeting.voteRevealEndsAt && !this.meeting.resolved) {
          this.resolveMeetingVotes();
        }
        return;
      }

      const minChatGap = this.settings.discussionSec <= 5 ? 0.15 : 4.5;
      for (const a of this.actors) {
        if (!this.isBotControlled(a)) continue;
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
            this.settings,
          );
        }
      }

      this.meeting.typingActors = getTypingBotsForMeeting(
        this.brains,
        this.actors,
        this.simTime,
        this.meeting,
        this.botTakeoverIds,
      );

      const aliveVoters = this.actors.filter((a) => a.alive);
      const allVoted =
        aliveVoters.length > 0 && aliveVoters.every((a) => Boolean(this.meeting!.votes[a.id]));
      if (!this.meeting.resolved && (allVoted || this.simTime >= this.meeting.votingEndsAt)) {
        const revealDur = this.settings.discussionSec <= 5 ? 2.6 : 5.2;
        this.meeting.voteRevealStartedAt = this.simTime;
        this.meeting.voteRevealEndsAt = this.simTime + revealDur;
        this.meeting.typingActors = [];
        this.emitNetEvent('vote_reveal_tick');
        this.hooks.onVoteReveal?.();
      }
      return;
    }

    // === PLAYING PHASE ===
    this.simTime += step;
    this.lockedDoors = this.lockedDoors.filter((d) => d.unlockAt > this.simTime);
    this.evidences = this.evidences.filter((e) => e.expiresAt > this.simTime);
    this.worldEffects = this.worldEffects.filter((fx) => this.simTime - fx.at <= 2.4);

    if (this.killEvent && this.simTime - this.killEvent.at > 2.6) {
      this.killEvent = null;
    }

    // Simultaneous Reactor Sabotage hold validation & completion!
    if (this.sabotage?.kind === 'reactor') {
      const holds = this.sabotage.holdingReactorPanels ?? {
        panel_reactor_top: [],
        panel_reactor_bot: [],
      };
      for (const panelId of ['panel_reactor_top', 'panel_reactor_bot']) {
        const pDef = SABOTAGE_PANELS.find((p) => p.id === panelId);
        const list = holds[panelId] ?? [];
        holds[panelId] = list.filter((aid) => {
          const act = this.getActor(aid);
          if (!act || !act.alive || act.inVentId || !pDef) return false;
          return Math.hypot(act.x - pDef.x, act.y - pDef.y) <= 145;
        });
      }
      this.sabotage.holdingReactorPanels = holds;
      const topHeld = holds.panel_reactor_top.length > 0;
      const botHeld = holds.panel_reactor_bot.length > 0;
      const aliveTotal = this.actors.filter((a) => a.alive).length;
      const singleAllowed = aliveTotal <= 2;

      if ((topHeld && botHeld) || (singleAllowed && (topHeld || botHeld))) {
        this.sabotage.reactorBothHeldSec =
          (this.sabotage.reactorBothHeldSec ?? 0) + step * (topHeld && botHeld ? 1 : 0.75);
        if (this.sabotage.reactorBothHeldSec >= 0.6) {
          const fixerId =
            holds.panel_reactor_top[0] ?? holds.panel_reactor_bot[0] ?? this.actors[0]?.id ?? '';
          this.sabotage = null;
          this.emitNetEvent('sabotage_fixed', { actorId: fixerId, meta: 'reactor' });
          this.hooks.onSabotageFixed?.(fixerId, 'reactor');
        }
      } else {
        this.sabotage.reactorBothHeldSec = Math.max(
          0,
          (this.sabotage.reactorBothHeldSec ?? 0) - step * 1.4,
        );
      }
    }

    // Critical sabotage deadline
    if (
      this.sabotage &&
      this.sabotage.deadlineAt !== null &&
      this.simTime >= this.sabotage.deadlineAt
    ) {
      this.phase = 'game_over';
      this.gameOver = {
        winner: 'impostor',
        reason:
          this.sabotage.kind === 'reactor'
            ? 'Reaktör eridi! Gemi imha oldu!'
            : 'Oksijen tamamen tükendi!',
        impostorIds: this.actors.filter((a) => a.team === 'impostor').map((a) => a.id),
      };
      this.emitNetEvent('game_over', { meta: 'impostor' });
      return;
    }

    // Step AI bots & bot-taken-over disconnected humans
    const sabCdLeft = Math.max(0, this.sabotageCooldownUntil - this.simTime);
    for (const a of this.actors) {
      if (!this.isBotControlled(a)) continue;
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
      if (a.sheriffCooldown > 0) a.sheriffCooldown = Math.max(0, a.sheriffCooldown - step);
      if (a.protectCooldown > 0) a.protectCooldown = Math.max(0, a.protectCooldown - step);
      if (a.ventCooldown > 0) a.ventCooldown = Math.max(0, a.ventCooldown - step);
      if (a.shapeshiftCooldown > 0) a.shapeshiftCooldown = Math.max(0, a.shapeshiftCooldown - step);

      if (a.protectedUntil > 0 && this.simTime >= a.protectedUntil) {
        a.protectedUntil = 0;
        a.protectedById = null;
      }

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
          a.x = Math.max(60, Math.min(MAP_WIDTH - 60, targetX));
          a.y = Math.max(60, Math.min(MAP_HEIGHT - 60, targetY));
        } else {
          if (isPositionWalkable(targetX, targetY, ACTOR_RADIUS, this.lockedDoors)) {
            a.x = targetX;
            a.y = targetY;
          } else {
            let moved = false;
            if (isPositionWalkable(targetX, a.y, ACTOR_RADIUS, this.lockedDoors)) {
              a.x = targetX;
              moved = true;
            }
            if (isPositionWalkable(a.x, targetY, ACTOR_RADIUS, this.lockedDoors)) {
              a.y = targetY;
              moved = true;
            }
            // Smooth 45-degree diagonal chamfer wall slide so players glide cleanly along angled Skeld walls!
            if (!moved) {
              const s = Math.SQRT1_2;
              const candidates: [number, number][] = [
                [s, s],
                [s, -s],
              ];
              for (const [ux, uy] of candidates) {
                const proj = nx * ux + ny * uy;
                if (Math.abs(proj) < 0.12) continue;
                const sx = a.x + ux * proj * moveDist;
                const sy = a.y + uy * proj * moveDist;
                if (isPositionWalkable(sx, sy, ACTOR_RADIUS, this.lockedDoors)) {
                  a.x = sx;
                  a.y = sy;
                  break;
                }
              }
            }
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
      a.protectedUntil = 0;
      a.protectedById = null;
      if (a.team === 'impostor') {
        a.killCooldown = this.settings.killCooldownSec;
      }
      if (a.role === 'sheriff') {
        a.sheriffCooldown = Math.max(12, Math.round((this.settings.sheriffCooldownSec ?? 24) * 0.7));
      }
      if (this.isBotControlled(a)) {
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
      if (this.isBotControlled(a)) {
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
      callerHatId: caller.hatId,
      callerSkinId: caller.skinId,
      victimName: body?.victimName,
      victimColorId: body?.colorId,
      victimSkinId: body?.skinId,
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

    this.emitNetEvent('meeting_called', { actorId: caller.id, meta: reason });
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

    const wasJester = Boolean(ejectedActor && ejectedActor.role === 'jester');
    let votersForTarget: string[] = [];

    if (ejectedActor && ejectedActor.alive) {
      ejectedActor.alive = false;
      ejectedActor.diedAt = this.simTime;
      votersForTarget = Object.entries(this.meeting.votes)
        .filter(([, t]) => t === ejectedActor!.id)
        .map(([voterId]) => voterId);
      this.hooks.onEjected?.(
        ejectedActor.id,
        ejectedActor.team === 'impostor',
        votersForTarget,
        wasJester,
      );
    } else {
      this.hooks.onEjected?.(null, false, [], false);
    }

    const remainingImps = this.actors.filter((a) => a.alive && a.team === 'impostor').length;
    const reasonText = ejectedActor
      ? wasJester
        ? `${ejectedActor.name} SOYTARIYDI! Tek başına kazandı!`
        : this.settings.confirmEjects
          ? ejectedActor.team === 'impostor'
            ? `${ejectedActor.name} bir Sahtekârdı! (${remainingImps} Sahtekâr kaldı)`
            : `${ejectedActor.name} Sahtekâr değildi. (${remainingImps} Sahtekâr kaldı)`
          : `${ejectedActor.name} uzaya fırlatıldı.`
      : tied
        ? 'Oylar eşit çıktı — kimse fırlatılmadı.'
        : 'Çoğunluk pas geçti — kimse fırlatılmadı.';

    this.emitNetEvent('ejection_start', {
      targetId: ejectedActor?.id,
      meta: JSON.stringify({
        wasImpostor: ejectedActor?.team === 'impostor',
        wasJester,
        voters: votersForTarget,
      }),
    });

    this.phase = 'ejecting';
    this.ejection = {
      ejectedId: ejectedActor?.id ?? null,
      ejectedName: ejectedActor?.name ?? null,
      ejectedColorId: ejectedActor?.colorId ?? null,
      ejectedHatId: ejectedActor?.hatId ?? null,
      ejectedSkinId: ejectedActor?.skinId ?? null,
      ejectedPetId: ejectedActor?.petId ?? null,
      wasImpostor: ejectedActor?.team === 'impostor',
      wasJester,
      confirmEjects: this.settings.confirmEjects,
      remainingImpostors: remainingImps,
      reasonText,
      endsAt: this.simTime + 4.8,
    };
  }

  applyAction(actorId: string, action: AmongClientAction): void {
    const actor = this.getActor(actorId);
    if (!actor) return;
    this.viewEpoch += 1;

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
      if (this.settings.visualTasksEnabled) {
        recordWitnessEvent(
          this.brains,
          this.actors,
          'medbay',
          actor,
          this.lockedDoors,
          this.sabotage?.kind === 'lights',
          undefined,
          'medbay_scan',
          this.botTakeoverIds,
        );
      }
      return;
    }

    if (action.type === 'trigger_visual_task') {
      if (this.phase !== 'playing' || !actor.alive || actor.team !== 'crew') return;
      if (action.kind === 'medbay_scan') {
        actor.medbayScanningUntil = this.simTime + 4.5;
      } else if (action.kind === 'clear_asteroids') {
        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'weapons_laser',
          x: WEAPONS_LASER_POS.x,
          y: WEAPONS_LASER_POS.y,
          colorId: actor.colorId,
          at: this.simTime,
        });
      } else if (action.kind === 'prime_shields') {
        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'shields_glow',
          x: SHIELDS_GLOW_POS.x,
          y: SHIELDS_GLOW_POS.y,
          colorId: actor.colorId,
          at: this.simTime,
        });
      } else if (action.kind === 'empty_chute') {
        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'trash_eject',
          x: STORAGE_CHUTE_POS.x,
          y: STORAGE_CHUTE_POS.y,
          colorId: actor.colorId,
          at: this.simTime,
        });
      }
      if (this.settings.visualTasksEnabled) {
        recordWitnessEvent(
          this.brains,
          this.actors,
          action.kind === 'medbay_scan' ? 'medbay' : 'visual_task',
          actor,
          this.lockedDoors,
          this.sabotage?.kind === 'lights',
          undefined,
          action.kind,
          this.botTakeoverIds,
        );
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
      if (this.settings.visualTasksEnabled && task.visual && actor.alive) {
        recordWitnessEvent(
          this.brains,
          this.actors,
          task.kind === 'medbay_scan' ? 'medbay' : 'visual_task',
          actor,
          this.lockedDoors,
          this.sabotage?.kind === 'lights',
          undefined,
          task.kind,
          this.botTakeoverIds,
        );
      }
      this.emitNetEvent('task_done', {
        actorId: actor.id,
        x: task.x,
        y: task.y,
        meta: `${task.kind}|${!actor.alive ? 'ghost' : 'alive'}`,
      });
      this.hooks.onTaskCompleted?.(actor.id, task, !actor.alive);
      this.checkWinConditions();
      return;
    }

    if (action.type === 'guardian_protect') {
      if (this.phase !== 'playing' || actor.alive || actor.role !== 'guardian_angel') return;
      if (actor.protectCooldown > 0) return;
      const target = this.getActor(action.targetId);
      if (!target || !target.alive || target.id === actor.id) return;
      if (Math.hypot(actor.x - target.x, actor.y - target.y) > PROTECT_RANGE) return;

      target.protectedUntil = this.simTime + 10;
      target.protectedById = actor.id;
      actor.protectCooldown = 32;
      this.worldEffects.push({
        id: this.nextEventId++,
        kind: 'shield_cast',
        x: target.x,
        y: target.y,
        colorId: 'cyan',
        at: this.simTime,
      });
      this.emitNetEvent('shield_cast', {
        actorId: actor.id,
        targetId: target.id,
        x: target.x,
        y: target.y,
      });
      this.hooks.onShieldCast?.(actor.id, target.id);
      return;
    }

    if (action.type === 'sheriff_shoot') {
      if (this.phase !== 'playing' || !actor.alive || actor.role !== 'sheriff') return;
      if (actor.sheriffCooldown > 0 || actor.inVentId) return;
      const target = this.getActor(action.targetId);
      if (!target || !target.alive || target.id === actor.id || target.inVentId) return;
      if (Math.hypot(actor.x - target.x, actor.y - target.y) > KILL_RANGE) return;

      const hitImpostor = target.team === 'impostor';
      actor.sheriffCooldown = this.settings.sheriffCooldownSec ?? 24;

      if (hitImpostor) {
        // Heroic Sheriff kills the Impostor!
        target.alive = false;
        target.diedAt = this.simTime;
        target.watchingCameras = false;
        target.workingTaskUntil = 0;
        actor.x = target.x;
        actor.y = target.y;

        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'sheriff_shot',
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
          skinId: target.skinId,
          petId: target.petId,
          roomId,
          x: target.x,
          y: target.y,
          createdAt: this.simTime,
        });
        this.killEvent = {
          id: this.nextEventId++,
          killerId: actor.id,
          killerName: actor.name,
          killerColorId: actor.colorId,
          killerHatId: actor.hatId,
          killerSkinId: actor.skinId,
          victimId: target.id,
          victimName: target.name,
          victimColorId: target.colorId,
          victimHatId: target.hatId,
          victimSkinId: target.skinId,
          animation: 'gun',
          at: this.simTime,
        };
        this.emitNetEvent('sheriff_shot', {
          actorId: actor.id,
          targetId: target.id,
          x: target.x,
          y: target.y,
          meta: 'hit',
        });
        this.hooks.onSheriffShot?.(actor.id, target.id, true);
      } else {
        // Sheriff misfired on an innocent Crewmate or Jester -> Sheriff dies!
        actor.alive = false;
        actor.diedAt = this.simTime;
        actor.watchingCameras = false;
        actor.workingTaskUntil = 0;

        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'sheriff_shot',
          x: actor.x,
          y: actor.y,
          colorId: actor.colorId,
          at: this.simTime,
        });
        const roomId = getRoomAt(actor.x, actor.y)?.id ?? 'cafeteria';
        this.bodies.push({
          id: `body_${this.nextEventId++}`,
          victimId: actor.id,
          victimName: actor.name,
          colorId: actor.colorId,
          hatId: actor.hatId,
          skinId: actor.skinId,
          petId: actor.petId,
          roomId,
          x: actor.x,
          y: actor.y,
          createdAt: this.simTime,
        });
        this.emitNetEvent('sheriff_misfire', {
          actorId: actor.id,
          targetId: target.id,
          x: actor.x,
          y: actor.y,
          meta: 'misfire',
        });
        this.hooks.onSheriffShot?.(actor.id, target.id, false);
      }
      this.checkWinConditions();
      return;
    }

    if (action.type === 'kill') {
      if (this.phase !== 'playing' || !actor.alive || actor.team !== 'impostor') return;
      if (actor.killCooldown > 0 || actor.inVentId) return;
      const target = this.getActor(action.targetId);
      if (!target || !target.alive || target.team === 'impostor' || target.inVentId) return;
      if (Math.hypot(actor.x - target.x, actor.y - target.y) > KILL_RANGE) return;

      // GUARDIAN ANGEL SHIELD BLOCK!
      if (target.protectedUntil > this.simTime) {
        const guardianId = target.protectedById ?? '';
        target.protectedUntil = 0;
        target.protectedById = null;
        actor.killCooldown = Math.max(8, Math.round(this.settings.killCooldownSec * 0.5));
        // Gentle recoil push back away from protected victim
        const dx = actor.x - target.x;
        const dy = actor.y - target.y;
        const dist = Math.hypot(dx, dy) || 1;
        const pushX = actor.x + (dx / dist) * 28;
        const pushY = actor.y + (dy / dist) * 28;
        if (isPositionWalkable(pushX, pushY, ACTOR_RADIUS, this.lockedDoors)) {
          actor.x = pushX;
          actor.y = pushY;
        }
        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'shield_break',
          x: target.x,
          y: target.y,
          colorId: 'cyan',
          at: this.simTime,
        });
        this.emitNetEvent('shield_block', {
          actorId: guardianId,
          targetId: target.id,
          x: target.x,
          y: target.y,
        });
        this.hooks.onShieldBlock?.(guardianId, target.id);
        return;
      }

      target.alive = false;
      target.diedAt = this.simTime;
      target.watchingCameras = false;
      target.workingTaskUntil = 0;
      actor.x = target.x;
      actor.y = target.y;
      actor.killCooldown = this.settings.killCooldownSec;

      // First murdered Crewmate becomes Guardian Angel if enabled!
      if (this.settings.enableGuardianAngel && !this.guardianAssigned && target.team === 'crew') {
        this.guardianAssigned = true;
        target.role = 'guardian_angel';
        target.protectCooldown = 6;
        this.emitNetEvent('guardian_awakened', { actorId: target.id });
        this.hooks.onGuardianAwakened?.(target.id);
      }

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
        skinId: target.skinId,
        petId: target.petId,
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
        killerSkinId: actor.disguise ? actor.disguise.skinId : actor.skinId,
        victimId: target.id,
        victimName: target.name,
        victimColorId: target.colorId,
        victimHatId: target.hatId,
        victimSkinId: target.skinId,
        animation: chosenAnim,
        at: this.simTime,
      };

      this.emitNetEvent('kill_confirmed', {
        actorId: actor.id,
        targetId: target.id,
        x: target.x,
        y: target.y,
        meta: chosenAnim,
      });

      recordWitnessEvent(
        this.brains,
        this.actors,
        'kill',
        actor,
        this.lockedDoors,
        this.sabotage?.kind === 'lights',
        target.id,
        undefined,
        this.botTakeoverIds,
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
        this.emitNetEvent('vent_exit', { actorId: actor.id, x: actor.x, y: actor.y });
        recordWitnessEvent(
          this.brains,
          this.actors,
          'vent',
          actor,
          this.lockedDoors,
          this.sabotage?.kind === 'lights',
          undefined,
          undefined,
          this.botTakeoverIds,
        );
        this.hooks.onVent?.(actor.id, 'out');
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
      this.emitNetEvent('vent_enter', { actorId: actor.id, x: nearVent.x, y: nearVent.y });
      recordWitnessEvent(
        this.brains,
        this.actors,
        'vent',
        actor,
        this.lockedDoors,
        this.sabotage?.kind === 'lights',
        undefined,
        undefined,
        this.botTakeoverIds,
      );
      this.hooks.onVent?.(actor.id, 'in');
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
      this.hooks.onVent?.(actor.id, 'move');
      return;
    }

    if (action.type === 'shapeshift') {
      if (this.phase !== 'playing' || !actor.alive || actor.role !== 'shapeshifter') return;
      if (action.targetId === null) {
        actor.disguise = null;
        actor.shapeshiftCooldown = 16;
        this.emitNetEvent('shapeshift', { actorId: actor.id, x: actor.x, y: actor.y });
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
        skinId: target.skinId,
        petId: target.petId,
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
      this.emitNetEvent('shapeshift', { actorId: actor.id, x: actor.x, y: actor.y });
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
        holdingReactorPanels:
          action.kind === 'reactor'
            ? { panel_reactor_top: [], panel_reactor_bot: [] }
            : undefined,
        reactorBothHeldSec: action.kind === 'reactor' ? 0 : undefined,
        commsTargetFreq:
          action.kind === 'comms' ? 18 + Math.floor(Math.random() * 64) : undefined,
      };
      // Comms sabotage kicks everyone off security cameras
      if (action.kind === 'comms') {
        for (const a of this.actors) a.watchingCameras = false;
      }
      this.emitNetEvent('sabotage_start', { meta: action.kind });
      this.hooks.onSabotageStarted?.(action.kind);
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
        const cx = slot.x + slot.w / 2;
        const cy = slot.y + slot.h / 2;
        this.worldEffects.push({
          id: this.nextEventId++,
          kind: 'door_slam',
          x: cx,
          y: cy,
          colorId: 'gray',
          at: this.simTime,
        });
        this.emitNetEvent('door_close', { x: cx, y: cy, meta: action.roomId });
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
        this.emitNetEvent('sabotage_fixed', { actorId: actor.id, meta: 'lights' });
        this.hooks.onSabotageFixed?.(actor.id, 'lights');
      }
      return;
    }

    if (action.type === 'hold_reactor_panel') {
      if (this.phase !== 'playing' || !actor.alive || this.sabotage?.kind !== 'reactor') return;
      if (action.panelId !== 'panel_reactor_top' && action.panelId !== 'panel_reactor_bot') return;
      const panel = SABOTAGE_PANELS.find((p) => p.id === action.panelId);
      if (!panel) return;
      const holds = this.sabotage.holdingReactorPanels ?? {
        panel_reactor_top: [],
        panel_reactor_bot: [],
      };
      const curList = holds[action.panelId] ?? [];
      if (action.holding) {
        if (Math.hypot(actor.x - panel.x, actor.y - panel.y) > 145) return;
        if (!curList.includes(actor.id)) curList.push(actor.id);
      } else {
        holds[action.panelId] = curList.filter((id) => id !== actor.id);
      }
      this.sabotage.holdingReactorPanels = holds;
      return;
    }

    if (action.type === 'fix_sabotage_panel') {
      if (this.phase !== 'playing' || !actor.alive || !this.sabotage) return;
      const panel = SABOTAGE_PANELS.find(
        (p) => p.id === action.panelId && p.kind === this.sabotage!.kind,
      );
      if (!panel || Math.hypot(actor.x - panel.x, actor.y - panel.y) > 135) return;

      // Reactor requires simultaneous hold unless <=2 alive players remain!
      if (this.sabotage.kind === 'reactor') {
        const aliveTotal = this.actors.filter((a) => a.alive).length;
        if (aliveTotal > 2) {
          this.applyAction(actorId, {
            type: 'hold_reactor_panel',
            panelId: action.panelId,
            holding: true,
          });
          return;
        }
        this.sabotage = null;
        this.emitNetEvent('sabotage_fixed', { actorId: actor.id, meta: 'reactor' });
        this.hooks.onSabotageFixed?.(actor.id, 'reactor');
        return;
      }

      if (!this.sabotage.fixedPanels.includes(panel.id)) {
        this.sabotage.fixedPanels.push(panel.id);
      }
      const kind = this.sabotage.kind;
      const needed = SABOTAGE_PANELS.filter((p) => p.kind === kind).length;
      if (this.sabotage.fixedPanels.length >= needed) {
        this.sabotage = null;
        this.emitNetEvent('sabotage_fixed', { actorId: actor.id, meta: kind });
        this.hooks.onSabotageFixed?.(actor.id, kind);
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
      if (
        Math.hypot(actor.x - CAFETERIA_TABLE.x, actor.y - CAFETERIA_TABLE.y) >
        CAFETERIA_TABLE.interactRadius + 24
      ) {
        return;
      }
      actor.emergencyCallsLeft -= 1;
      this.startMeeting(actor, 'emergency');
      return;
    }

    if (action.type === 'meeting_chat') {
      if (this.phase !== 'meeting' || !this.meeting) return;
      const clean = String(action.text || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 180);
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
      if (this.isBotControlled(actor)) {
        this.lastBotChatSimTime = this.simTime;
      }
      this.emitNetEvent('chat_pop', {
        actorId: actor.id,
        meta: !actor.alive ? 'ghost' : 'alive',
      });
      this.hooks.onMeetingChat?.(actor.id, this.isBotControlled(actor));
      if (actor.alive && this.meeting.voteRevealEndsAt === null) {
        const botMsgCount = this.meeting.chat.filter(
          (m) => m.fromId !== 'system' && this.getActor(m.fromId) && this.isBotControlled(this.getActor(m.fromId)!),
        ).length;
        const allowDebateReplies = !this.isBotControlled(actor) || botMsgCount < 10;
        parseFreeChatForBots(
          this.brains,
          this.actors,
          actor.id,
          clean,
          this.simTime,
          allowDebateReplies,
          this.isBotControlled(actor),
          this.settings,
          this.botTakeoverIds,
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
        text = `${tLabel} benimleydi, kesin masum!`;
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
      this.emitNetEvent('chat_pop', { actorId: actor.id, meta: 'alive' });
      this.hooks.onMeetingChat?.(actor.id, this.isBotControlled(actor));
      applyClaimToBotBrains(
        this.brains,
        this.actors,
        actor.id,
        action.claimKind,
        target?.id,
        this.simTime,
        true,
        action.claimKind === 'alibi' ? roomLabel : undefined,
        this.botTakeoverIds,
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
      this.emitNetEvent('vote_cast', { actorId: actor.id });
      this.hooks.onVoteCast?.(actor.id);
    }
  }

  private getTickViewCache() {
    if (this.viewCache && this.viewCache.epoch === this.viewEpoch) {
      return this.viewCache;
    }
    const commsSabotaged = this.sabotage?.kind === 'comms';
    let camerasActiveCount = 0;
    if (!commsSabotaged) {
      for (let i = 0; i < this.actors.length; i++) {
        const a = this.actors[i];
        if (a.alive && a.watchingCameras) camerasActiveCount += 1;
      }
    }
    this.viewCache = {
      epoch: this.viewEpoch,
      taskTotals: this.getTaskTotals(),
      camerasActiveCount,
      impostorDoorCooldowns: null,
      meetingAlive: null,
      meetingFull: null,
      actorsFullReveal: null,
      actorsImpostor: null,
      actorsBaseCrew: null,
      eventsImpostor: null,
    };
    return this.viewCache;
  }

  private buildBaseActorsView(
    revealAllRoles: boolean,
    viewerIsImpostor: boolean,
    canSeeShields: boolean,
  ): PublicActorView[] {
    const simTime = this.simTime;
    const out: PublicActorView[] = new Array(this.actors.length);
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      const showRole = revealAllRoles || (viewerIsImpostor && a.team === 'impostor');
      const disguised = Boolean(a.disguise);
      out[i] = {
        id: a.id,
        name: a.name,
        colorId: a.colorId,
        hatId: a.hatId,
        skinId: a.skinId,
        petId: a.petId,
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
        medbayScanning: a.medbayScanningUntil > simTime,
        workingTask: a.workingTaskUntil > simTime,
        watchingCameras: a.watchingCameras,
        isProtected: canSeeShields && a.protectedUntil > simTime ? true : undefined,
        knownRole: showRole ? a.role : undefined,
        displayName: a.disguise ? a.disguise.name : a.name,
        displayColorId: a.disguise ? a.disguise.colorId : a.colorId,
        displayHatId: a.disguise ? a.disguise.hatId : a.hatId,
        displaySkinId: a.disguise ? a.disguise.skinId : a.skinId,
        displayPetId: a.disguise ? a.disguise.petId : a.petId,
        isDisguised: viewerIsImpostor || revealAllRoles ? disguised : undefined,
        diedAt: a.diedAt,
      };
    }
    return out;
  }

  /** Builds a cheat-proof, role-masked view tailored strictly to viewerId (or spectator) */
  buildViewForPlayer(viewerId: string, isSpectator = false): PublicAmongView {
    const me = this.getActor(viewerId) ?? this.actors[0];
    const revealAllRoles =
      this.phase === 'game_over' || isSpectator || (!me.alive && !isSpectator);
    const viewerIsImpostor = !isSpectator && me.team === 'impostor';
    const canSeeShields = revealAllRoles || (!isSpectator && me.role === 'guardian_angel');
    const cache = this.getTickViewCache();

    let actorsView: PublicActorView[];
    if (revealAllRoles) {
      if (!cache.actorsFullReveal) {
        cache.actorsFullReveal = this.buildBaseActorsView(true, false, true);
      }
      actorsView = cache.actorsFullReveal;
    } else if (viewerIsImpostor) {
      if (!cache.actorsImpostor) {
        cache.actorsImpostor = this.buildBaseActorsView(false, true, false);
      }
      actorsView = cache.actorsImpostor;
    } else if (!canSeeShields) {
      if (!cache.actorsBaseCrew) {
        cache.actorsBaseCrew = this.buildBaseActorsView(false, false, false);
      }
      const myIdx = this.actors.indexOf(me);
      if (myIdx >= 0) {
        actorsView = cache.actorsBaseCrew.slice();
        actorsView[myIdx] = { ...cache.actorsBaseCrew[myIdx], knownRole: me.role };
      } else {
        actorsView = cache.actorsBaseCrew;
      }
    } else {
      // Living guardian_angel edge case
      actorsView = this.buildBaseActorsView(false, false, true);
      const myIdx = this.actors.indexOf(me);
      if (myIdx >= 0) {
        actorsView[myIdx] = { ...actorsView[myIdx], knownRole: me.role };
      }
    }

    const { done, total } = cache.taskTotals;
    let doorCooldowns: Partial<Record<RoomId, number>> = {};
    if (viewerIsImpostor) {
      if (!cache.impostorDoorCooldowns) {
        const dc: Partial<Record<RoomId, number>> = {};
        for (const rId of LOCKABLE_ROOMS) {
          const left = Math.max(0, (this.doorCooldownUntil[rId] ?? 0) - this.simTime);
          if (left > 0) dc[rId] = Number(left.toFixed(1));
        }
        cache.impostorDoorCooldowns = dc;
      }
      doorCooldowns = cache.impostorDoorCooldowns;
    }

    // Hide ghost-only chat from living players!
    let meetingView: MeetingState | null = null;
    if (this.meeting) {
      if (!me.alive || isSpectator) {
        if (!cache.meetingFull) {
          cache.meetingFull = this.meeting;
        }
        meetingView = cache.meetingFull;
      } else {
        if (!cache.meetingAlive) {
          cache.meetingAlive = {
            ...this.meeting,
            chat: this.meeting.chat.filter((m) => !m.isGhost),
          };
        }
        meetingView = cache.meetingAlive;
      }
    }

    // Role-safe masking on netEvents so living crew NEVER learn hidden killer/vent/shapeshifter IDs!
    let safeEvents: AmongNetEvent[];
    if (this.netEvents.length === 0) {
      safeEvents = this.netEvents;
    } else if (!revealAllRoles && viewerIsImpostor) {
      if (!cache.eventsImpostor) {
        cache.eventsImpostor = this.netEvents.filter((ev) => {
          if (ev.kind === 'chat_pop' && ev.meta === 'ghost') return false;
          if (ev.kind === 'guardian_awakened') return false;
          if (ev.kind === 'shield_cast') return false;
          return true;
        });
      }
      safeEvents = cache.eventsImpostor;
    } else {
      safeEvents = this.netEvents
        .filter((ev) => {
          if (ev.kind === 'chat_pop' && ev.meta === 'ghost' && me.alive && !isSpectator) return false;
          if (ev.kind === 'guardian_awakened' && ev.actorId !== me.id && !revealAllRoles) return false;
          if (ev.kind === 'shield_cast' && !canSeeShields) return false;
          return true;
        })
        .map((ev) => {
          if (
            (ev.kind === 'kill_confirmed' || ev.kind === 'vent_enter' || ev.kind === 'vent_exit' || ev.kind === 'shapeshift') &&
            !revealAllRoles &&
            ev.actorId !== me.id &&
            !viewerIsImpostor
          ) {
            return { ...ev, actorId: undefined };
          }
          return ev;
        });
    }

    // Only expose killEvent to killer, victim, fellow impostors, ghosts, or spectators (prevent leaking killerId!)
    const safeKillEvent: KillBannerEvent | null =
      this.killEvent &&
      (revealAllRoles ||
        this.killEvent.killerId === me.id ||
        this.killEvent.victimId === me.id ||
        viewerIsImpostor)
        ? this.killEvent
        : null;

    const commsSabotaged = this.sabotage?.kind === 'comms';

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
      mySheriffCooldown: !isSpectator && me.role === 'sheriff' ? me.sheriffCooldown : 0,
      myProtectCooldown: !isSpectator && me.role === 'guardian_angel' ? me.protectCooldown : 0,
      myVentCooldown: !isSpectator ? me.ventCooldown : 0,
      myVentStayTimer: !isSpectator ? me.ventStayTimer : 0,
      myShapeshiftCooldown: !isSpectator && me.role === 'shapeshifter' ? me.shapeshiftCooldown : 0,
      myDisguiseEndsAt: !isSpectator && me.disguise ? me.disguise.expiresAt : null,
      myDisguiseName: !isSpectator && me.disguise ? me.disguise.name : null,
      myDisguiseColorId: !isSpectator && me.disguise ? me.disguise.colorId : null,
      myEmergencyCallsLeft: !isSpectator ? me.emergencyCallsLeft : 0,
      emergencyCooldownLeft: Math.max(0, this.emergencyCooldownUntil - this.simTime),
      sabotageCooldownLeft: viewerIsImpostor
        ? Math.max(0, this.sabotageCooldownUntil - this.simTime)
        : 0,
      doorCooldowns,
      commsSabotaged,
      totalTasksCompleted: commsSabotaged && !revealAllRoles ? 0 : done,
      totalTasksCount: commsSabotaged && !revealAllRoles ? 0 : total,
      actors: actorsView,
      bodies: this.bodies,
      evidences: this.evidences,
      worldEffects: this.worldEffects,
      events: safeEvents,
      sabotage: this.sabotage,
      lockedDoors: this.lockedDoors,
      meeting: meetingView,
      ejection: this.ejection,
      killEvent: safeKillEvent,
      gameOver: this.gameOver,
      settings: this.settings,
      camerasActiveCount: cache.camerasActiveCount,
    };
  }
}
