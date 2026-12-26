import { BOT_PERSONALITIES, COLOR_BY_ID } from './constants.ts';
import {
  ADMIN_CONSOLE,
  CAFETERIA_TABLE,
  findWaypointPath,
  getRoomAt,
  getRoomNameAt,
  LOCKABLE_ROOMS,
  ROOMS,
  SABOTAGE_PANELS,
  SECURITY_CAMERAS,
  SECURITY_CONSOLE,
  TASK_STATIONS,
  VENTS,
  type WaypointNode,
} from './map.ts';
import type {
  ActiveSabotage,
  AmongActor,
  AmongClientAction,
  AmongMatchSettings,
  BotPersonality,
  DeadBody,
  LockedDoor,
  MeetingState,
  TaskKind,
} from './types';
import { hasLineOfSight } from './visibility.ts';

export interface SightingRecord {
  targetId: string;
  displayName: string;
  displayColorId: string;
  roomName: string;
  x: number;
  y: number;
  viaCamera?: boolean;
  at: number;
}

export interface TimelineEntry {
  targetId: string;
  displayName: string;
  displayColorId: string;
  roomName: string;
  x: number;
  y: number;
  viaCamera?: boolean;
  at: number;
}

export interface WitnessReport {
  seenId: string;
  seenName: string;
  seenColorId: string;
  sawSelfDisguise: boolean;
  sawVictimDisguise: boolean;
}

export type BotHabitMode =
  | 'task'
  | 'fake_task'
  | 'sabotage'
  | 'cameras'
  | 'admin'
  | 'buddy'
  | 'patrol'
  | 'stalk'
  | 'guardian_shadow'
  | 'jester_loiter';

export interface BotBrain {
  personality: BotPersonality;
  habitMode: BotHabitMode;
  hasGoal: boolean;
  path: WaypointNode[];
  goalX: number;
  goalY: number;
  goalTaskId: string | null;
  goalSabotagePanelId: string | null;
  holdingReactorPanelId: string | null;
  activeTaskId: string | null;
  taskWorkEndsAt: number;
  habitEndsAt: number;
  buddyTargetId: string | null;
  stalkTargetId: string | null;
  laneOffsetX: number;
  laneOffsetY: number;
  smoothVx: number;
  smoothVy: number;
  lastCheckX: number;
  lastCheckY: number;
  stuckTime: number;
  waitUntil: number;
  nextObserveAt: number;
  nextSabotageTryAt: number;
  lastRoomName: string;
  recentRooms: { roomName: string; at: number }[];
  sightings: Map<string, SightingRecord>;
  timeline: TimelineEntry[];
  sawKillTargetIds: Set<string>;
  sawVentTargetIds: Set<string>;
  killReports: WitnessReport[];
  ventReports: WitnessReport[];
  clearedIds: Set<string>;
  clearedVisualTasks: Map<string, TaskKind>;
  jesterBaitIds: Set<string>;
  duplicateSightingName: string | null;
  duplicateSightingActorId: string | null;
  shapeshifterWarnedInMeeting: boolean;
  shapeshiftedTargetIdsInMeeting: Set<string>;
  hardNonVisualEvidenceIds: Set<string>;
  lastObservedTaskWatch: Map<string, { startedAt: number; totalTasksAtStart: number; stationX: number; stationY: number }>;
  flaggedFakeTaskIds: Set<string>;
  suspicion: Record<string, number>;
  claimedRoomsInMeeting: Map<string, string>;
  sentInMeeting: Set<string>;
  meetingMessagesSent: number;
  meetingLastSentAt: number;
  meetingSpoke: boolean;
  meetingSpeakAt: number;
  meetingVoteAt: number;
  meetingVoted: boolean;
  pendingReportAt: number | null;
  pendingReplies: { text: string; speakAt: number; intentKey: string }[];
  defendedCount: number;
  lastReplyAt: number;
  deductionEvaluatedAt: number;
  detectiveLeadLine: string | null;
}

export const MAX_BOT_MESSAGES_PER_MEETING = 3;

function isBotControlled(actor: AmongActor, botTakeoverIds?: Set<string>): boolean {
  return actor.isBot || Boolean(botTakeoverIds?.has(actor.id));
}

function isSameIdentity(a: AmongActor, b?: AmongActor | null): boolean {
  if (!b) return false;
  if (a.id === b.id) return true;
  const na = normalizeTurkish(a.name);
  const nb = normalizeTurkish(b.name);
  return na.length > 0 && na === nb;
}

function formatVocative(bot: AmongActor, speaker?: AmongActor): string {
  if (!speaker || isSameIdentity(bot, speaker)) return '';
  return ` ${speaker.name}`;
}

function pickOne<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function getTaskSpeedFactor(settings: AmongMatchSettings): number {
  if (settings.botTaskSpeed === 'slow') return 1.48;
  if (settings.botTaskSpeed === 'fast') return 0.62;
  return 1.0;
}

/** Natural Turkish locative suffix for ship room names (e.g. "Kafeterya'da", "Kalkanlar'da", "İletişim'de") */
function roomIn(roomName: string): string {
  const map: Record<string, string> = {
    Kafeterya: "Kafeterya'da",
    'Üst Motor': "Üst Motor'da",
    'Alt Motor': "Alt Motor'da",
    Reaktör: "Reaktör'de",
    Güvenlik: "Güvenlik'te",
    Revir: "Revir'de",
    Elektrik: "Elektrik'te",
    Depo: "Depo'da",
    Yönetim: "Yönetim'de",
    Silahlar: "Silahlar'da",
    'O₂': "O₂'de",
    Köprü: "Köprü'de",
    Kalkanlar: "Kalkanlar'da",
    İletişim: "İletişim'de",
    Koridor: 'koridorda',
  };
  return map[roomName] ?? `${roomName} bölgesinde`;
}

function roomWasIn(roomName: string): string {
  const map: Record<string, string> = {
    Kafeterya: "Kafeterya'daydım",
    'Üst Motor': "Üst Motor'daydım",
    'Alt Motor': "Alt Motor'daydım",
    Reaktör: "Reaktör'deydim",
    Güvenlik: "Güvenlik'teydim",
    Revir: "Revir'deydim",
    Elektrik: "Elektrik'teydim",
    Depo: "Depo'daydım",
    Yönetim: "Yönetim'deydim",
    Silahlar: "Silahlar'daydım",
    'O₂': "O₂'deydim",
    Köprü: "Köprü'deydim",
    Kalkanlar: "Kalkanlar'daydım",
    İletişim: "İletişim'deydim",
    Koridor: 'koridordaydım',
  };
  return map[roomName] ?? `${roomName} tarafındaydım`;
}

function roomFrom(roomName: string): string {
  const map: Record<string, string> = {
    Kafeterya: "Kafeterya'dan",
    'Üst Motor': "Üst Motor'dan",
    'Alt Motor': "Alt Motor'dan",
    Reaktör: "Reaktör'den",
    Güvenlik: "Güvenlik'ten",
    Revir: "Revir'den",
    Elektrik: "Elektrik'ten",
    Depo: "Depo'dan",
    Yönetim: "Yönetim'den",
    Silahlar: "Silahlar'dan",
    'O₂': "O₂'den",
    Köprü: "Köprü'den",
    Kalkanlar: "Kalkanlar'dan",
    İletişim: "İletişim'den",
    Koridor: 'koridordan',
  };
  return map[roomName] ?? `${roomName} bölgesinden`;
}

function visualTaskProofText(kind?: TaskKind): string {
  if (kind === 'clear_asteroids') return 'Silah odasında lazerle meteor vurdu';
  if (kind === 'prime_shields') return 'Kalkanları ateşleyip gemi ışıklarını yaktı';
  if (kind === 'empty_chute') return "Depo'da çöp kapağını açıp uzaya boşalttı";
  return "Revir'de sağlık taraması yaptı";
}

export function hasBotSentMeetingMessage(
  brain: BotBrain,
  intentKey: string,
  text: string,
): boolean {
  const normKey = `txt:${normalizeTurkish(text)}`;
  if (brain.sentInMeeting.has(intentKey) || brain.sentInMeeting.has(normKey)) {
    return true;
  }
  return brain.pendingReplies.some(
    (r) => r.intentKey === intentKey || `txt:${normalizeTurkish(r.text)}` === normKey,
  );
}

export function recordBotSentMeetingMessage(
  brain: BotBrain,
  intentKey: string,
  text: string,
  simTime: number,
): void {
  brain.sentInMeeting.add(intentKey);
  brain.sentInMeeting.add(`txt:${normalizeTurkish(text)}`);
  brain.meetingMessagesSent += 1;
  brain.meetingLastSentAt = simTime;
  brain.lastReplyAt = simTime;
}

export function queueBotReply(
  brain: BotBrain,
  simTime: number,
  text: string,
  delaySec: number,
  intentKey = 'reply',
): boolean {
  const clean = text.trim();
  if (!clean) return false;
  if (
    brain.meetingMessagesSent + brain.pendingReplies.length >= MAX_BOT_MESSAGES_PER_MEETING ||
    brain.defendedCount >= MAX_BOT_MESSAGES_PER_MEETING ||
    brain.pendingReplies.length >= 2
  ) {
    return false;
  }
  if (hasBotSentMeetingMessage(brain, intentKey, clean)) return false;
  brain.defendedCount += 1;
  brain.pendingReplies.push({ text: clean, speakAt: simTime + delaySec, intentKey });
  return true;
}

export function createBotBrain(simTime: number, seedIndex = 0): BotBrain {
  const personality =
    BOT_PERSONALITIES[(seedIndex + Math.floor(Math.random() * BOT_PERSONALITIES.length)) % BOT_PERSONALITIES.length];
  return {
    personality,
    habitMode: 'task',
    hasGoal: false,
    path: [],
    goalX: CAFETERIA_TABLE.x,
    goalY: CAFETERIA_TABLE.y - 130,
    goalTaskId: null,
    goalSabotagePanelId: null,
    holdingReactorPanelId: null,
    activeTaskId: null,
    taskWorkEndsAt: 0,
    habitEndsAt: 0,
    buddyTargetId: null,
    stalkTargetId: null,
    laneOffsetX: (Math.random() - 0.5) * 28,
    laneOffsetY: (Math.random() - 0.5) * 28,
    smoothVx: 0,
    smoothVy: 0,
    lastCheckX: 0,
    lastCheckY: 0,
    stuckTime: 0,
    waitUntil: simTime + 0.12 + Math.random() * 0.42,
    nextObserveAt: simTime + Math.random() * 0.35,
    nextSabotageTryAt: simTime + 18 + Math.random() * 18,
    lastRoomName: 'Kafeterya',
    recentRooms: [{ roomName: 'Kafeterya', at: simTime }],
    sightings: new Map(),
    timeline: [],
    sawKillTargetIds: new Set(),
    sawVentTargetIds: new Set(),
    killReports: [],
    ventReports: [],
    clearedIds: new Set(),
    clearedVisualTasks: new Map(),
    jesterBaitIds: new Set(),
    duplicateSightingName: null,
    duplicateSightingActorId: null,
    shapeshifterWarnedInMeeting: false,
    shapeshiftedTargetIdsInMeeting: new Set(),
    hardNonVisualEvidenceIds: new Set(),
    lastObservedTaskWatch: new Map(),
    flaggedFakeTaskIds: new Set(),
    suspicion: {},
    claimedRoomsInMeeting: new Map(),
    sentInMeeting: new Set(),
    meetingMessagesSent: 0,
    meetingLastSentAt: -999,
    meetingSpoke: false,
    meetingSpeakAt: 0,
    meetingVoteAt: 0,
    meetingVoted: false,
    pendingReportAt: null,
    pendingReplies: [],
    defendedCount: 0,
    lastReplyAt: -999,
    deductionEvaluatedAt: -1,
    detectiveLeadLine: null,
  };
}

export function clearRoundWitnessReports(brain: BotBrain): void {
  brain.killReports = [];
  brain.ventReports = [];
  brain.sawKillTargetIds.clear();
  brain.sawVentTargetIds.clear();
  brain.sightings.clear();
  brain.timeline = [];
  brain.duplicateSightingName = null;
  brain.duplicateSightingActorId = null;
  brain.shapeshifterWarnedInMeeting = false;
  brain.shapeshiftedTargetIdsInMeeting.clear();
  brain.hardNonVisualEvidenceIds.clear();
  brain.lastObservedTaskWatch.clear();
  brain.flaggedFakeTaskIds.clear();
  brain.activeTaskId = null;
  brain.holdingReactorPanelId = null;
  brain.taskWorkEndsAt = 0;
  brain.habitMode = 'task';
  brain.buddyTargetId = null;
  brain.stalkTargetId = null;
  brain.detectiveLeadLine = null;
  brain.deductionEvaluatedAt = -1;
  brain.recentRooms = [{ roomName: 'Kafeterya', at: 0 }];
  // Gently decay residual soft suspicions across rounds while keeping hard clears
  for (const id of Object.keys(brain.suspicion)) {
    if (brain.suspicion[id] > 0) {
      brain.suspicion[id] *= 0.55;
    }
  }
}

export function resetBotForMeeting(
  brain: BotBrain,
  simTime: number,
  discussionSec: number,
  botIndex = 0,
): void {
  brain.hasGoal = false;
  brain.path = [];
  brain.goalTaskId = null;
  brain.goalSabotagePanelId = null;
  brain.holdingReactorPanelId = null;
  brain.activeTaskId = null;
  brain.taskWorkEndsAt = 0;
  brain.habitEndsAt = 0;
  brain.buddyTargetId = null;
  brain.stalkTargetId = null;
  brain.stuckTime = 0;
  brain.pendingReportAt = null;
  brain.meetingSpoke = false;
  brain.meetingVoted = false;
  brain.pendingReplies = [];
  brain.claimedRoomsInMeeting.clear();
  brain.sentInMeeting.clear();
  brain.meetingMessagesSent = 0;
  brain.meetingLastSentAt = -999;
  brain.shapeshifterWarnedInMeeting = Boolean(brain.duplicateSightingActorId);
  brain.shapeshiftedTargetIdsInMeeting.clear();
  if (brain.duplicateSightingActorId) {
    brain.shapeshiftedTargetIdsInMeeting.add(brain.duplicateSightingActorId);
  }
  brain.defendedCount = 0;
  brain.lastReplyAt = -999;
  brain.deductionEvaluatedAt = -1;
  brain.detectiveLeadLine = null;

  const isFastTest = discussionSec <= 5;
  const hasUrgentReport =
    brain.killReports.length > 0 || brain.ventReports.length > 0 || Boolean(brain.duplicateSightingName);
  if (isFastTest) {
    brain.meetingSpeakAt = hasUrgentReport
      ? simTime + 0.7 + Math.random() * 0.6
      : simTime + 1.0 + botIndex * 0.35 + Math.random() * 0.5;
  } else if (hasUrgentReport) {
    brain.meetingSpeakAt = simTime + 3.0 + Math.random() * 1.1;
  } else {
    const baseDelay = 4.5 + botIndex * 4.6;
    const jitter = Math.random() * 1.6;
    const personalityShift =
      brain.personality === 'aggressive' || brain.personality === 'anxious'
        ? -0.6
        : brain.personality === 'calm'
          ? 1.2
          : 0;
    const maxWindow = Math.max(10, discussionSec + 12);
    brain.meetingSpeakAt =
      simTime + Math.min(maxWindow, Math.max(4.0, baseDelay + jitter + personalityShift));
  }

  const voteSpread = isFastTest ? 3.2 : 11.5;
  brain.meetingVoteAt = simTime + discussionSec + (isFastTest ? 1.1 : 2.2) + Math.random() * voteSpread;
}

export function getTypingBotsForMeeting(
  brains: Map<string, BotBrain>,
  actors: AmongActor[],
  simTime: number,
  meeting: MeetingState,
  botTakeoverIds?: Set<string>,
): { id: string; name: string; colorId: string }[] {
  if (meeting.resolved || meeting.voteRevealEndsAt !== null) return [];
  const typing: { id: string; name: string; colorId: string }[] = [];
  for (const a of actors) {
    if (!isBotControlled(a, botTakeoverIds) || !a.alive) continue;
    const b = brains.get(a.id);
    if (!b) continue;
    const aboutToOpen = !b.meetingSpoke && b.meetingSpeakAt - simTime <= 2.1 && b.meetingSpeakAt > simTime;
    const aboutToReply = b.pendingReplies.some(
      (r) => r.speakAt - simTime <= 2.1 && r.speakAt > simTime,
    );
    if (aboutToOpen || aboutToReply) {
      typing.push({ id: a.id, name: a.name, colorId: a.colorId });
    }
  }
  return typing.slice(0, 2);
}

export function recordWitnessEvent(
  brains: Map<string, BotBrain>,
  actors: AmongActor[],
  eventType: 'kill' | 'vent' | 'medbay' | 'visual_task',
  culprit: AmongActor,
  lockedDoors: LockedDoor[],
  lightsOut: boolean,
  victimId?: string,
  visualTaskKind?: TaskKind,
  botTakeoverIds?: Set<string>,
): void {
  const maxDist = lightsOut ? 175 : 355;
  // Witness ONLY sees the DISGUISED appearance if culprit is shapeshifted — NEVER leaks real identity!
  const seenId = culprit.disguise ? culprit.disguise.targetId : culprit.id;
  const seenName = culprit.disguise ? culprit.disguise.name : culprit.name;
  const seenColorId = culprit.disguise ? culprit.disguise.colorId : culprit.colorId;
  const isVisualClear = eventType === 'medbay' || eventType === 'visual_task';

  for (const witness of actors) {
    if (!isBotControlled(witness, botTakeoverIds) || !witness.alive || witness.id === culprit.id) continue;
    if (witness.team === 'impostor' && !isVisualClear) continue;
    const brain = brains.get(witness.id);
    if (!brain) continue;

    // Witness either sees directly OR sees via active Security Cameras!
    let sawEvent = hasLineOfSight(witness.x, witness.y, culprit.x, culprit.y, maxDist, lockedDoors);
    if (!sawEvent && witness.watchingCameras && !lightsOut) {
      sawEvent = SECURITY_CAMERAS.some(
        (cam) => Math.hypot(cam.x - culprit.x, cam.y - culprit.y) <= 235,
      );
    }
    if (!sawEvent) continue;

    const sawSelfDisguise = seenId === witness.id;
    const sawVictimDisguise = Boolean(victimId && seenId === victimId);

    if (eventType === 'kill') {
      brain.killReports.push({
        seenId,
        seenName,
        seenColorId,
        sawSelfDisguise,
        sawVictimDisguise,
      });
      if (!sawSelfDisguise && !sawVictimDisguise) {
        brain.sawKillTargetIds.add(seenId);
        brain.suspicion[seenId] = (brain.suspicion[seenId] ?? 0) + 98;
      }
    } else if (eventType === 'vent') {
      brain.ventReports.push({
        seenId,
        seenName,
        seenColorId,
        sawSelfDisguise,
        sawVictimDisguise: false,
      });
      if (!sawSelfDisguise) {
        brain.sawVentTargetIds.add(seenId);
        brain.suspicion[seenId] = (brain.suspicion[seenId] ?? 0) + 54;
      }
    } else if (isVisualClear) {
      brain.clearedIds.add(culprit.id);
      brain.clearedVisualTasks.set(culprit.id, visualTaskKind ?? 'medbay_scan');
      brain.suspicion[culprit.id] = Math.min(0, (brain.suspicion[culprit.id] ?? 0) - 65);
    }
  }
}

function formatColorName(actor: AmongActor): string {
  const c = COLOR_BY_ID[actor.colorId]?.name;
  return c ? `${actor.name} (${c})` : actor.name;
}

function buildDefenseLine(
  bot: AmongActor,
  brain: BotBrain,
  speaker: AmongActor | undefined,
  actors: AmongActor[],
  kind: 'accuse' | 'vent' | 'question' | 'vouch',
): string {
  const room = brain.lastRoomName || 'Kafeterya';
  const safeSpeaker = speaker && !isSameIdentity(bot, speaker) ? speaker : undefined;
  const spName = safeSpeaker?.name ?? '';
  const spVoc = spName ? ` ${spName}` : '';
  const recentSight = Array.from(brain.sightings.values())
    .filter(
      (s) =>
        s.targetId !== bot.id &&
        s.targetId !== safeSpeaker?.id &&
        actors.some((a) => a.alive && a.id === s.targetId && !isSameIdentity(bot, a)),
    )
    .sort((a, b) => b.at - a.at)[0];
  const witnessHint = recentSight
    ? `${recentSight.displayName} beni ${roomIn(recentSight.roomName)} görmüş olmalı`
    : 'görev başındaydım';
  const completedTaskCount = bot.tasks.filter((t) => t.completed).length;

  // Jester bot intentionally acts slightly cagey/suspicious when pressed!
  if (bot.role === 'jester') {
    if (kind === 'vouch') {
      return pickOne([
        'Yani evet, temizim sayılır... galiba.',
        `Sağ ol${spVoc} ama bana o kadar da kefil olma istersen.`,
      ]);
    }
    if (kind === 'question') {
      return pickOne([
        `Şey... ${roomWasIn(room)} ama tam ne yaptığımı sorma, biraz kafam karıştı.`,
        `Koridorda dolanıyordum işte${spVoc}, görev paneli açılmadı sanki.`,
        'Benim bulunduğum yerde kimse yoktu, isterseniz şüphelenebilirsiniz.',
      ]);
    }
    return pickOne([
      'Ne yani hemen beni mi suçluyorsunuz?! İsterseniz atın da görün o zaman!',
      `Ben hiçbir şey yapmadım... ya da gördüğün şey düşündüğün gibi değil${spVoc}.`,
      'Kanıtın yok ama bana oy verecekseniz verin, uğraşamayacağım.',
    ]);
  }

  if (kind === 'vouch') {
    return pickOne([
      `Sağ ol${spVoc}, gerçekten temizim — sonraki tur beraber gezelim.`,
      `Teşekkürler${spVoc}, ikimiz birbirimizi kollayalım.`,
      `Aynen öyle${spVoc}, sadece görevlerimi yapıyorum.`,
      `Eyvallah${spVoc}, ben de sana güveniyorum.`,
      `Harika, en azından birbirimizden eminiz${spVoc}!`,
    ]);
  }

  if (kind === 'question') {
    if (bot.team === 'crew') {
      if (brain.personality === 'detective' || brain.personality === 'observer') {
        return pickOne([
          `En son ${roomWasIn(room)} (${completedTaskCount} görev bitti). ${recentSight ? `${recentSight.displayName} de ${roomIn(recentSight.roomName)} görünüyordu.` : 'Etrafta garip biri yoktu.'}`,
          `${roomWasIn(room)}, koridorları kontrol ediyordum.${spName ? ` ${spName}, sen neredeydin?` : ' Siz neredeydiniz?'}`,
          `Ben ${roomWasIn(room)}, ${witnessHint}. Cesede en yakın kim vardı bakalım.`,
        ]);
      }
      if (brain.personality === 'anxious') {
        return pickOne([
          `Yemin ederim ${roomWasIn(room)}, ışıklar kesildiğinden beri tedirginim zaten!`,
          `${roomWasIn(room)}${spVoc}, kimseyi takip etmedim!${recentSight ? ` ${recentSight.displayName} geçti yanımdan.` : ''}`,
          `Kendi görevimi bitirmeye çalışıyordum, ${roomWasIn(room)}; lütfen bana yüklenmeyin!`,
        ]);
      }
      return pickOne([
        `Ben ${roomWasIn(room)}, şimdiye kadar ${completedTaskCount} görev bitirdim.`,
        recentSight
          ? `${roomWasIn(room)}, en son ${recentSight.displayName} ${roomIn(recentSight.roomName)} göründü.`
          : `${roomWasIn(room)}, etrafta pek kimse yoktu.`,
        `Kendi görevlerimle uğraşıyordum, az önce ${roomFrom(room)} çıktım.`,
        `Ben masumum, ${roomWasIn(room)} ve ${witnessHint}.`,
        `${roomWasIn(room)}. Senin konumun neresiydi${spVoc}?`,
      ]);
    }
    // Impostor calm alibi bluff
    return pickOne([
      `Ben ${roomIn(room)} kablolarla uğraşıyordum, ortalık sakindi.`,
      recentSight
        ? `${roomWasIn(room)}, ${recentSight.displayName} de ${roomIn(recentSight.roomName)} dolaşıyordu.`
        : `${roomWasIn(room)}, cesede oldukça uzaktaydım.`,
      `Görev panelindeydim, az önce ${roomFrom(room)} çıktım${spVoc}.`,
      `Normal görevlerimi yapıyorum${spVoc}, neden özellikle bana sordun?`,
      `${roomWasIn(room)}, başka biri de yakından geçti sanki.`,
      `Ben temizim${spVoc}, asıl senin kimi gördüğünü merak ettim.`,
    ]);
  }

  // kind === 'accuse' | 'vent'
  if (bot.team === 'crew') {
    if (kind === 'vent' && bot.role === 'engineer') {
      return pickOne([
        'Durun! Ben MÜHENDİSİM, havalandırmayı görev için kullanabiliyorum!',
        'Sakin olun, ben Mühendisim! Menfezden çıkınca hemen Sahtekâr sanmayın.',
        `Doğru gördün${spVoc} ama ben Mühendisim, rolüm gereği havalandırma kullanabiliyorum!`,
        'Beni atmayın! Mühendis olduğum için havalandırmaya girdim, kesinlikle Mürettebatım!',
      ]);
    }
    if (kind === 'vent') {
      return pickOne([
        `Ne havalandırması${spVoc}?! Biri benim kılığıma girmiştir, Şekil Değiştiren olabilir!`,
        `İmkânsız! Ben ${roomWasIn(room)}, havalandırmadan çıkan ben değildim!`,
        `Kesinlikle ben değildim${spVoc}, biri benim kılığıma girmiş olmalı!`,
        `Yanlış gördün${spVoc}, ben görev yapıyordum! Havalandırma kullanmadım.`,
        `Bir dakika, o sırada ${roomWasIn(room)} — ${witnessHint}!`,
      ]);
    }
    if (brain.personality === 'aggressive') {
      return pickOne([
        `Beni boşuna suçluyorsunuz, ${roomIn(room)} görevdeydim!`,
        recentSight
          ? `${recentSight.displayName} ile beraberdik, ona sorabilirsiniz!`
          : `Boşuna suçlama${spVoc}! Kanıtın yok, ${completedTaskCount} görev bitirdim bile!`,
        spName
          ? `Asıl şüpheli ${spName}, dikkat dağıtıyor!`
          : `Ne alaka?! Ben ${roomWasIn(room)}, boşuna dikkat dağıtmayın!`,
      ]);
    }
    if (brain.personality === 'anxious') {
      return pickOne([
        `Hayır, ben değilim! Yemin ederim ${roomWasIn(room)}, lütfen boşuna atmayın!`,
        `Neden hep ben şüpheli oluyorum?! ${roomIn(room)} ${witnessHint}!`,
        `Beni boşuna suçluyorsunuz, ${roomIn(room)} görevdeydim! Gerçekten masumum!`,
      ]);
    }
    return pickOne([
      `Beni boşuna suçluyorsunuz, ${roomIn(room)} görevdeydim!`,
      `Beni boşuna atmayın, ben Mürettebatım! ${completedTaskCount} görev bitirdim bile.`,
      recentSight
        ? `${recentSight.displayName} ile beraberdik, ona sorabilirsiniz.`
        : `Ben olsam neden buraya geleyim? ${roomIn(room)} ${witnessHint}.`,
      `Kanıtın olmadan suçlama${spVoc}! Beni atarsanız Sahtekâr kazanır.`,
      spName
        ? `Durun hemen oy vermeyin! ${spName}, beni tam nerede ve kiminle gördün?`
        : 'Durun hemen oy vermeyin! Beni tam nerede gördünüz?',
      spName
        ? `Beni atarsanız hata edersiniz, sonraki tur ${spName} kontrol edilsin!`
        : `Ben temizim, ${roomIn(room)} görev yapıyordum!`,
    ]);
  }

  // Impostor smooth bluff & counter-accusation!
  if (kind === 'vent') {
    return pickOne([
      `Abartma${spVoc}, ben Mühendisim! Havalandırmadan kestirme geçtim.`,
      'Ne?! Ben menfez falan kullanmadım, biri benim kılığıma girmiştir!',
      spName
        ? `${spName} iftira atıyor! O sırada ${roomWasIn(room)}, bence asıl ${spName} Sahtekâr!`
        : `İftira atmayın! O sırada ${roomWasIn(room)}, görev başındaydım!`,
      `Yanlış renk gördün${spVoc}, beni atarsanız maçı kaybedersiniz.`,
      spName
        ? `Ben ${roomWasIn(room)}, ${spName} neden sürekli beni hedef alıyor?`
        : `Ben ${roomWasIn(room)}, neden hemen beni hedef alıyorsunuz?`,
    ]);
  }
  return pickOne([
    `Bana iftira atıyorsun${spVoc}! Ben ${roomIn(room)} görev başındaydım.`,
    spName
      ? `Asıl şüpheli ${spName}, dikkat dağıtıyor!`
      : `Beni boşuna suçluyorsunuz, ${roomIn(room)} görevdeydim!`,
    'Kesinlikle ben değilim! Biri benim kılığıma girmiş olabilir.',
    `Kanıtın yok${spVoc}! Boşuna beni atıp Sahtekâra maçı vermeyin.`,
    spName
      ? `Çok garip ${spName}, ben ${roomIn(room)} ${witnessHint}. Bence asıl sen Sahtekârsın!`
      : `Ben ${roomIn(room)} ${witnessHint}, kesinlikle masumum!`,
    spName
      ? `Ben temizim arkadaşlar, ${spName} kendi yaptığı suçu bana atmaya çalışıyor!`
      : 'Ben temizim arkadaşlar, görevlerimle uğraşıyordum!',
    spName
      ? `Bu tur beni atmak büyük hata olur, ${spName} çok aceleci suçluyor!`
      : 'Bu tur beni atmak büyük hata olur, aceleci karar vermeyin!',
    spName
      ? `Ben ${roomWasIn(room)}, ${spName} yalan söylüyor. Bence oylar ona gitmeli.`
      : `Ben ${roomWasIn(room)}, boşuna bana oy vermeyin.`,
  ]);
}

function normalizeTurkish(text: string): string {
  return text
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .replace(/[.,!;:"'()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectMentionedRoom(normText: string): string | null {
  for (const r of ROOMS) {
    const rn = normalizeTurkish(r.name);
    const stem = rn.slice(0, Math.min(5, rn.length));
    if (normText.includes(rn) || (stem.length >= 4 && normText.includes(stem))) {
      return r.name;
    }
  }
  if (normText.includes('elektrik') || normText.includes('elec')) return 'Elektrik';
  if (normText.includes('revir') || normText.includes('medbay') || normText.includes('hastane')) return 'Revir';
  if (normText.includes('reaktor') || normText.includes('reactor')) return 'Reaktör';
  if (normText.includes('kafeterya') || normText.includes('kafe') || normText.includes('orta')) return 'Kafeterya';
  if (normText.includes('guvenlik') || normText.includes('kamera') || normText.includes('security')) return 'Güvenlik';
  if (normText.includes('yonetim') || normText.includes('admin') || normText.includes('kart')) return 'Yönetim';
  if (normText.includes('depo') || normText.includes('storage')) return 'Depo';
  if (normText.includes('kopru') || normText.includes('navigasyon') || normText.includes('nav')) return 'Köprü';
  if (normText.includes('silah') || normText.includes('weapon') || normText.includes('lazer')) return 'Silahlar';
  if (normText.includes('o2') || normText.includes('oksijen')) return 'O₂';
  if (normText.includes('kalkan') || normText.includes('shield')) return 'Kalkanlar';
  if (normText.includes('iletisim') || normText.includes('comms') || normText.includes('radyo')) return 'İletişim';
  if (normText.includes('ust motor') || normText.includes('upper')) return 'Üst Motor';
  if (normText.includes('alt motor') || normText.includes('lower')) return 'Alt Motor';
  return null;
}

/**
 * Applies a reliable Shapeshifter / duplicate-copy warning across all crew bots:
 * slashes visual-only suspicion on cloned actors by 60% and biases bots toward Skip unless hard evidence exists.
 */
export function applyShapeshifterWarningToBots(
  brains: Map<string, BotBrain>,
  actors: AmongActor[],
  speakerId: string,
  clonedActorIds: string[],
  simTime = 0,
  allowReplies = true,
  botTakeoverIds?: Set<string>,
): void {
  const speaker = actors.find((a) => a.id === speakerId);
  let reacted = 0;

  for (const bot of actors) {
    if (!isBotControlled(bot, botTakeoverIds) || !bot.alive || bot.team !== 'crew') continue;
    const brain = brains.get(bot.id);
    if (!brain) continue;

    brain.shapeshifterWarnedInMeeting = true;

    if (clonedActorIds.length > 0) {
      for (const clonedId of clonedActorIds) {
        brain.shapeshiftedTargetIdsInMeeting.add(clonedId);
        if (!brain.hardNonVisualEvidenceIds.has(clonedId)) {
          if ((brain.suspicion[clonedId] ?? 0) > 0) {
            // 60% reduction in visual-eyewitness suspicion on the cloned victim
            brain.suspicion[clonedId] = Math.round(brain.suspicion[clonedId] * 0.4 * 10) / 10;
          }
          brain.sawKillTargetIds.delete(clonedId);
          brain.sawVentTargetIds.delete(clonedId);
        }
      }
    } else {
      for (const key of Object.keys(brain.suspicion)) {
        if (!brain.hardNonVisualEvidenceIds.has(key) && (brain.suspicion[key] ?? 0) > 0) {
          brain.suspicion[key] = Math.round(brain.suspicion[key] * 0.45 * 10) / 10;
        }
      }
    }

    if (allowReplies && reacted < 1 && !isSameIdentity(bot, speaker)) {
      const spVoc = formatVocative(bot, speaker);
      const intentKey = `shapeshifter_warn:${clonedActorIds[0] ?? 'general'}`;
      const line = pickOne([
        'Şekil Değiştiren varsa acele etmeyelim, herkes hangi odadaydı tek tek yazsın.',
        `İyi uyardın${spVoc}, kılık değiştirip tuzak kurmuş olabilirler — kanıt yoksa pas geçelim.`,
      ]);
      if (queueBotReply(brain, simTime, line, 2.2 + Math.random() * 1.4, intentKey)) {
        reacted += 1;
      }
    }
  }
}

export function applyClaimToBotBrains(
  brains: Map<string, BotBrain>,
  actors: AmongActor[],
  speakerId: string,
  claimKind: 'kill_saw' | 'accuse' | 'vent_saw' | 'vouch' | 'alibi',
  targetId?: string,
  simTime = 0,
  allowReplies = true,
  claimedRoomName?: string,
  botTakeoverIds?: Set<string>,
): void {
  const speaker = actors.find((a) => a.id === speakerId);
  let debateJumpIns = 0;

  for (const bot of actors) {
    if (!isBotControlled(bot, botTakeoverIds) || !bot.alive || isSameIdentity(bot, speaker)) continue;
    const brain = brains.get(bot.id);
    if (!brain) continue;

    // Record speaker's room alibi and check for contradictions!
    if (claimKind === 'alibi' && claimedRoomName) {
      brain.claimedRoomsInMeeting.set(speakerId, claimedRoomName);
      if (allowReplies && bot.team === 'crew' && debateJumpIns < 1) {
        const speakerSight = brain.sightings.get(speakerId);
        if (
          speakerSight &&
          simTime - speakerSight.at <= 18 &&
          speakerSight.roomName !== claimedRoomName &&
          speaker &&
          !isSameIdentity(bot, speaker)
        ) {
          brain.suspicion[speakerId] = (brain.suspicion[speakerId] ?? 0) + 42;
          brain.hardNonVisualEvidenceIds.add(speakerId);
          if (
            queueBotReply(
              brain,
              simTime,
              `Bir dakika! ${speaker.name} yalan söylüyor, onu az önce ${roomIn(speakerSight.roomName)} gördüm!`,
              2.1 + Math.random() * 1.4,
              `alibi_contradict:${speakerId}`,
            )
          ) {
            debateJumpIns += 1;
          }
          continue;
        }
        if (
          speakerSight &&
          simTime - speakerSight.at <= 18 &&
          speakerSight.roomName === claimedRoomName &&
          speaker &&
          !isSameIdentity(bot, speaker) &&
          (brain.suspicion[speakerId] ?? 0) < 35 &&
          Math.random() < 0.55
        ) {
          brain.suspicion[speakerId] = (brain.suspicion[speakerId] ?? 0) - 22;
          if (
            queueBotReply(
              brain,
              simTime,
              `Doğruluyorum, ${speaker.name} gerçekten ${roomIn(claimedRoomName)} bulunuyordu.`,
              2.2 + Math.random() * 1.4,
              `alibi_confirm:${speakerId}`,
            )
          ) {
            debateJumpIns += 1;
          }
          continue;
        }
      }
      // Only softly lower suspicion on unaccused speakers stating a room alibi
      if (bot.team === 'crew' && !brain.sawKillTargetIds.has(speakerId) && (brain.suspicion[speakerId] ?? 0) < 40) {
        brain.suspicion[speakerId] = Math.max(-10, (brain.suspicion[speakerId] ?? 0) - 8);
      }
    }

    // Target bot reacts/defends itself when accused of murder, accused, spotted venting, or vouched for!
    if (
      allowReplies &&
      targetId &&
      bot.id === targetId &&
      (claimKind === 'kill_saw' || claimKind === 'accuse' || claimKind === 'vent_saw' || claimKind === 'vouch')
    ) {
      const defKind =
        claimKind === 'vent_saw' ? 'vent' : claimKind === 'vouch' ? 'vouch' : 'accuse';
      const spVoc = formatVocative(bot, speaker);
      const spLabel = speaker && !isSameIdentity(bot, speaker) ? speaker.name : 'biri';
      const line =
        claimKind === 'kill_saw' && bot.team === 'crew'
          ? pickOne([
              `NE?! Ben kimseyi öldürmedim${spVoc}! Biri benim kılığıma girmiş olmalı!`,
              `Yeminle ben değildim! Ben ${roomWasIn(brain.lastRoomName)}, ${spLabel === 'biri' ? 'yanlış gördünüz' : `${spLabel} yanlış gördü`}!`,
              `Durun hemen atmayın! Ben masumum, ${spLabel} bana iftira atıyor ya da kılığıma girildi!`,
            ])
          : buildDefenseLine(bot, brain, speaker, actors, defKind);
      queueBotReply(
        brain,
        simTime,
        line,
        1.4 + Math.random() * 1.1,
        defKind === 'vouch' ? `vouch_thanks:${speakerId}` : `defend:${defKind}`,
      );
      continue;
    }

    // Another innocent bot who cleared the accused target via visual task jumps in to vouch!
    if (
      allowReplies &&
      targetId &&
      bot.team === 'crew' &&
      (claimKind === 'kill_saw' || claimKind === 'accuse' || claimKind === 'vent_saw') &&
      brain.clearedIds.has(targetId) &&
      debateJumpIns < 1
    ) {
      const tActor = actors.find((a) => a.id === targetId);
      if (tActor && !isSameIdentity(bot, tActor)) {
        const proof = visualTaskProofText(brain.clearedVisualTasks.get(targetId));
        if (
          queueBotReply(
            brain,
            simTime,
            claimKind === 'kill_saw'
              ? `Bekleyin! ${formatColorName(tActor)} ${proof}, kesin temiz! Biri onun kılığına girmiş olabilir!`
              : `Hayır durun, ${formatColorName(tActor)} ${proof}, kesinlikle masum!`,
            2.2 + Math.random() * 1.4,
            `vouch_clear:${targetId}`,
          )
        ) {
          debateJumpIns += 1;
        }
      }
      continue;
    }

    // Third-party bot reacts strongly to eyewitness kill callouts OR backs up matching suspicions!
    if (
      allowReplies &&
      targetId &&
      bot.id !== targetId &&
      (claimKind === 'kill_saw' || claimKind === 'accuse' || claimKind === 'vent_saw') &&
      debateJumpIns < 1
    ) {
      const tActor = actors.find((a) => a.id === targetId);
      const safeAccuser = speaker && !isSameIdentity(bot, speaker) && !isSameIdentity(tActor ?? bot, speaker) ? speaker : undefined;
      if (tActor && !isSameIdentity(bot, tActor) && claimKind === 'kill_saw' && bot.team === 'crew') {
        const sight = brain.sightings.get(targetId);
        const spVoc = formatVocative(bot, safeAccuser);
        const line = sight
          ? `${safeAccuser ? `${safeAccuser.name}, ben` : 'Ben'} de ${tActor.name} oyuncusunu ${roomIn(sight.roomName)} gördüm — oyum ona!`
          : pickOne([
              `Eğer gözünle gördüysen${spVoc}, oyum ${tActor.name} yönünde! Yanlış çıkarsa sonraki tur sana bakarız.`,
              `Tamam${spVoc || ' kaptan'}, net tanıklık varsa ${formatColorName(tActor)} atılsın!`,
              `Şekil Değiştiren ihtimalini unutmayalım ama şu an en güçlü kanıt ${tActor.name} aleyhine.`,
            ]);
        if (queueBotReply(brain, simTime, line, 2.6 + Math.random() * 1.6, `support:${targetId}`)) {
          debateJumpIns += 1;
        }
      } else if (
        tActor &&
        !isSameIdentity(bot, tActor) &&
        (brain.suspicion[targetId] ?? 0) >= 28 &&
        !brain.shapeshiftedTargetIdsInMeeting.has(targetId) &&
        Math.random() < 0.42
      ) {
        const supportTemplates = [
          `Katılıyorum, ${tActor.name} bana da çok garip gelmişti!`,
          `Evet, ${formatColorName(tActor)} az önce yanımdan şüpheli bir şekilde geçti.`,
        ];
        if (safeAccuser) {
          supportTemplates.push(`${safeAccuser.name} haklı olabilir, oyum ${tActor.name} yönünde.`);
        }
        if (
          queueBotReply(
            brain,
            simTime,
            pickOne(supportTemplates),
            2.8 + Math.random() * 1.8,
            `support:${targetId}`,
          )
        ) {
          debateJumpIns += 1;
        }
      }
    }

    if (bot.team === 'impostor') {
      if (targetId && (claimKind === 'kill_saw' || claimKind === 'accuse' || claimKind === 'vent_saw')) {
        const target = actors.find((a) => a.id === targetId);
        if (target && target.team !== 'impostor') {
          brain.suspicion[targetId] =
            (brain.suspicion[targetId] ?? 0) + (claimKind === 'kill_saw' ? 48 : 30);
        }
      }
      continue;
    }

    if (bot.team === 'neutral') continue;

    const isHumanSpeaker = Boolean(speaker && !isBotControlled(speaker, botTakeoverIds));
    const trustMultiplier = brain.clearedIds.has(speakerId)
      ? 1.45
      : isHumanSpeaker
        ? brain.personality === 'calm'
          ? 1.05
          : 1.25
        : brain.personality === 'anxious' || brain.personality === 'aggressive'
          ? 1.15
          : brain.personality === 'calm'
            ? 0.8
            : 0.95;

    if (targetId && targetId !== bot.id) {
      const cloneDampen =
        brain.shapeshiftedTargetIdsInMeeting.has(targetId) && !brain.hardNonVisualEvidenceIds.has(targetId)
          ? 0.4
          : 1;
      if (claimKind === 'kill_saw') {
        brain.suspicion[targetId] = (brain.suspicion[targetId] ?? 0) + 68 * trustMultiplier * cloneDampen;
      } else if (claimKind === 'vent_saw') {
        brain.suspicion[targetId] = (brain.suspicion[targetId] ?? 0) + 42 * trustMultiplier * cloneDampen;
      } else if (claimKind === 'accuse') {
        brain.suspicion[targetId] = (brain.suspicion[targetId] ?? 0) + 30 * trustMultiplier * cloneDampen;
      } else if (claimKind === 'vouch') {
        brain.suspicion[targetId] = (brain.suspicion[targetId] ?? 0) - 34 * trustMultiplier;
      }
    }
  }
}

const COLOR_SYNONYMS: Record<string, string[]> = {
  cyan: ['camgobeg', 'turkuaz', 'cyan', 'acik mavi', 'buz mavi'],
  lime: ['limon', 'fistik', 'acik yesil', 'lime'],
  red: ['kirmiz', 'kizil', 'red'],
  blue: ['mavi', 'lacivert', 'blue'],
  green: ['yesil', 'green'],
  pink: ['pemb', 'pink'],
  orange: ['turunc', 'orange'],
  yellow: ['sari', 'yellow'],
  black: ['siyah', 'kara', 'black'],
  white: ['beyaz', 'ak ', 'white'],
  purple: ['mor', 'eflatun', 'lila', 'purple'],
  brown: ['kahve', 'brown'],
};

/** Deep Turkish NLP free-text chat analyzer */
export function parseFreeChatForBots(
  brains: Map<string, BotBrain>,
  actors: AmongActor[],
  speakerId: string,
  rawText: string,
  simTime = 0,
  allowReplies = true,
  isBotSpeaker = false,
  settings?: AmongMatchSettings,
  botTakeoverIds?: Set<string>,
): void {
  const norm = normalizeTurkish(rawText);
  if (!norm) return;
  const speaker = actors.find((a) => a.id === speakerId);
  const isDetectiveMode = settings?.botDifficulty === 'detective';

  const killSawPhrases = [
    'onumde oldur', 'gozumun onunde', 'gozumle gordum', 'oldurdugunu gordum', 'oldururken',
    'keserken', 'kesti', 'bicakladi', 'vurdu', 'cesedin ustunde', 'cesedin yaninda',
    'cesetten kacti', 'ceset basinda', 'canli canli', 'tam onumde', 'oldurdu',
  ];
  const ventPhrases = [
    'vent', 'havalandirma', 'menfez', 'delige gir', 'delikten cik', 'kanaldan', 'ventledi',
  ];
  const shapeshiftPhrases = [
    'sekil degistir', 'donustu', 'kopya', 'iki tane', '2 tane', 'kilik', 'kiligina',
    'koza', 'yumurta', 'aynisi', 'taklit',
  ];
  const vouchPhrases = [
    'temiz', 'guvenilir', 'masum', 'benimleydi', 'beraberdik', 'tarama', 'tarandi',
    'scan', 'kefilim', 'dogruluyorum', 'sucsuz', 'katil degil', 'sahtekar degil',
    'atmayin', 'oy vermeyin', 'o degil', 'gorev yapti', 'iyi biri',
  ];
  const accusePhrases = [
    'katil', 'sahtekar', 'supheli', 'sus', 'atin', 'oylayin', 'oy verin', 'kovun',
    'yalan', 'yapti', 'kesin', 'impostor', 'imp', 'firlat', 'suclu', 'kacti',
    'kovaladi', 'takip', 'oyum', 'gorev yapmiyor', 'sahte gorev', 'fake', 'bence o',
  ];
  const skipPhrases = [
    'skip', 'atla', 'atlayalim', 'kimseyi atmayalim', 'oylamayin', 'kanit yok',
    'emin degilim', 'bekleyelim', 'bos gec', 'oy vermeyelim',
  ];
  const selfDefensePhrases = [
    'ben degilim', 'ben yapmadim', 'yemin ederim', 'kanitin ne', 'neden ben',
    'bana inan', 'ben masumum', 'ben temizim',
  ];
  const visualOfferPhrases = [
    'tarama yapabilirim', 'taramam var', 'meteor gorevim', 'kalkan gorevim',
    'cop gorevim', 'gelin izleyin', 'beni izleyin', 'gorsel gorev',
  ];
  const jesterBaitPhrases = [
    'beni atin', 'bana oy verin', 'beni firlatin', 'ben katilim atin', 'ben sahtekarim atin',
    'oylar bana', 'beni oylayin',
  ];
  const questionPhrases = [
    'nerede', 'nerde', 'neredeydin', 'ne yaptin', 'ne yapiyordun', 'sen misin',
    'soyle', 'anlat', 'kimleydin', 'nereye', 'kim buldu', 'kim vardi', 'ne oldu',
  ];

  const isKillSaw = killSawPhrases.some((w) => norm.includes(w));
  const isVent = ventPhrases.some((w) => norm.includes(w));
  const isShapeshift = shapeshiftPhrases.some((w) => norm.includes(w));
  const isVouch = vouchPhrases.some((w) => norm.includes(w));
  const isAccuse = accusePhrases.some((w) => norm.includes(w));
  const isSkip = skipPhrases.some((w) => norm.includes(w));
  const isSelfDefense = selfDefensePhrases.some((w) => norm.includes(w));
  const isVisualOffer = visualOfferPhrases.some((w) => norm.includes(w));
  const isJesterBait = jesterBaitPhrases.some((w) => norm.includes(w));
  const isQuestion = questionPhrases.some((w) => norm.includes(w)) || rawText.includes('?');
  const mentionedRoom = detectMentionedRoom(norm);

  // Negation guard: "mavi katil değil" / "kırmızıya oy vermeyin" -> treat as VOUCH, never accuse!
  const isNegatedGuilt =
    norm.includes('katil degil') ||
    norm.includes('sahtekar degil') ||
    norm.includes('o degil') ||
    norm.includes('atmayin') ||
    norm.includes('oy vermeyin') ||
    norm.includes('oy vermeyelim');

  // Hard Shapeshifter warning: real double-copy / self-disguise sighting OR explicit human shapeshifter alert
  const isHardShapeshifterWarning =
    (!isBotSpeaker && isShapeshift) ||
    (isBotSpeaker &&
      (norm.includes('iki tane') ||
        norm.includes('2 tane') ||
        norm.includes('ayni anda iki') ||
        norm.includes('benim kiligim') ||
        norm.includes('benim gorunum') ||
        norm.includes('kesin sekil degistiren') ||
        norm.includes('koza') ||
        norm.includes('yumurta')));

  // 0. Obvious Jester Bait Detection ("beni atın!")
  if (isJesterBait && settings?.enableJester !== false) {
    let warned = 0;
    for (const bot of actors) {
      if (!isBotControlled(bot, botTakeoverIds) || !bot.alive || isSameIdentity(bot, speaker) || bot.team !== 'crew') {
        continue;
      }
      const brain = brains.get(bot.id);
      if (!brain) continue;
      if (isDetectiveMode || brain.personality === 'detective' || brain.personality === 'calm') {
        brain.jesterBaitIds.add(speakerId);
        brain.suspicion[speakerId] = Math.min(-15, (brain.suspicion[speakerId] ?? 0) - 42);
        if (allowReplies && warned < 1 && speaker) {
          if (
            queueBotReply(
              brain,
              simTime,
              `Durun! ${speaker.name} bilerek kendini attırmaya çalışıyor, Soytarı olabilir — sakın ona oy vermeyin!`,
              1.7 + Math.random() * 1.0,
              `jester_warn:${speakerId}`,
            )
          ) {
            warned += 1;
          }
        }
      }
    }
    if (warned > 0) return;
  }

  // 1. Speaker states their own alibi room ("Ben Elektrik'teydim" / "Güvenlikteydim")
  if (
    mentionedRoom &&
    (norm.includes('ben ') ||
      norm.includes('daydim') ||
      norm.includes('deydim') ||
      norm.includes('taydim') ||
      norm.includes('teydim') ||
      norm.includes('yapiyordum') ||
      norm.includes('izliyordum') ||
      norm.includes('gorevdeydim'))
  ) {
    applyClaimToBotBrains(
      brains,
      actors,
      speakerId,
      'alibi',
      undefined,
      simTime,
      allowReplies,
      mentionedRoom,
      botTakeoverIds,
    );
  }

  // 1.5. Speaker offers a visual task proof ("Revir'de tarama yapabilirim, gelin izleyin")
  if (!isBotSpeaker && isVisualOffer) {
    let replied = 0;
    for (const bot of actors) {
      if (!isBotControlled(bot, botTakeoverIds) || !bot.alive || isSameIdentity(bot, speaker) || bot.team !== 'crew') {
        continue;
      }
      const brain = brains.get(bot.id);
      if (!brain || brain.sawKillTargetIds.has(speakerId)) continue;
      brain.suspicion[speakerId] = Math.max(-10, (brain.suspicion[speakerId] ?? 0) - 24);
      if (allowReplies && replied < 1 && speaker) {
        if (
          queueBotReply(
            brain,
            simTime,
            `Tamam ${speaker.name}, bu tur seni atmayalım — sonraki tur gelip görsel görevini izleyeceğim.`,
            1.8 + Math.random() * 1.1,
            `visual_offer:${speakerId}`,
          )
        ) {
          replied += 1;
        }
      }
    }
  }

  // 2. Hard Shapeshifter warning ("Aynı anda iki tane X gördüm" / "Kesin Şekil Değiştiren var")
  // Applies to BOTH human AND bot eyewitnesses, slashes cloned target's visual suspicion by 60%, and NEVER falls through to isAccuse!
  if (isHardShapeshifterWarning) {
    const clonedActorIds: string[] = [];
    if (norm.includes('benim kiligim') || norm.includes('benim gorunum')) {
      clonedActorIds.push(speakerId);
    }
    for (const a of actors) {
      if (!a.alive || a.id === speakerId) continue;
      const colorNorm = normalizeTurkish(COLOR_BY_ID[a.colorId]?.name ?? '');
      const aliases = COLOR_SYNONYMS[a.colorId] ?? [];
      const actorNorm = normalizeTurkish(a.name);
      const mentioned =
        (colorNorm.length >= 3 && norm.includes(colorNorm.slice(0, Math.min(5, colorNorm.length)))) ||
        aliases.some((al) => norm.includes(al)) ||
        (actorNorm.length >= 3 && norm.includes(actorNorm));
      if (mentioned && !clonedActorIds.includes(a.id)) {
        clonedActorIds.push(a.id);
      }
    }
    applyShapeshifterWarningToBots(
      brains,
      actors,
      speakerId,
      clonedActorIds,
      simTime,
      allowReplies,
      botTakeoverIds,
    );
    return;
  }

  // Prevent bot agreement/support replies ("Tara haklı olabilir, oyum X yönünde") from triggering bot-to-bot spam loops!
  const isBotAgreementMsg =
    isBotSpeaker &&
    (norm.includes('hakli olabilir') ||
      norm.includes('katiliyorum') ||
      norm.includes('gozunle gorduysen') ||
      norm.includes('net taniklik varsa'));

  // 3. Detect every mentioned player by name OR color/synonym/inflection
  let matchedAnyActor = false;
  for (const a of actors) {
    if (a.id === speakerId || !a.alive) continue;
    const colorNorm = normalizeTurkish(COLOR_BY_ID[a.colorId]?.name ?? '');
    const aliases = COLOR_SYNONYMS[a.colorId] ?? [];
    const actorNorm = normalizeTurkish(a.name);
    const mentioned =
      (colorNorm.length >= 3 && norm.includes(colorNorm.slice(0, Math.min(5, colorNorm.length)))) ||
      aliases.some((al) => norm.includes(al)) ||
      (actorNorm.length >= 3 && norm.includes(actorNorm));
    if (!mentioned) continue;

    // Never treat the acknowledged accuser in "<Name> haklı olabilir" as an accused suspect!
    if (isBotAgreementMsg && actorNorm.length >= 3 && norm.includes(`${actorNorm} hakli`)) {
      continue;
    }

    matchedAnyActor = true;
    const canReplyHere =
      allowReplies && !isBotAgreementMsg && (!isBotSpeaker || isKillSaw || isAccuse || isVent);

    if (isVouch || isNegatedGuilt) {
      applyClaimToBotBrains(
        brains,
        actors,
        speakerId,
        'vouch',
        a.id,
        simTime,
        !isBotSpeaker && allowReplies,
        undefined,
        botTakeoverIds,
      );
    } else if (isKillSaw) {
      applyClaimToBotBrains(
        brains,
        actors,
        speakerId,
        'kill_saw',
        a.id,
        simTime,
        canReplyHere,
        undefined,
        botTakeoverIds,
      );
    } else if (isVent) {
      applyClaimToBotBrains(
        brains,
        actors,
        speakerId,
        'vent_saw',
        a.id,
        simTime,
        canReplyHere,
        undefined,
        botTakeoverIds,
      );
    } else if (isAccuse) {
      applyClaimToBotBrains(
        brains,
        actors,
        speakerId,
        'accuse',
        a.id,
        simTime,
        canReplyHere,
        undefined,
        botTakeoverIds,
      );
    } else if (!isBotSpeaker && allowReplies && isBotControlled(a, botTakeoverIds)) {
      const brain = brains.get(a.id);
      if (brain) {
        const spVoc = formatVocative(a, speaker);
        const line = mentionedRoom
          ? `Doğru, ${roomIn(mentionedRoom)} bulundum ama sadece görevimi yapıyordum${spVoc}.`
          : buildDefenseLine(a, brain, speaker, actors, isQuestion ? 'question' : 'question');
        queueBotReply(brain, simTime, line, 1.5 + Math.random() * 1.2, `mention_reply:${speakerId}`);
      }
    }
  }

  // 4. Human self-defense ("Ben yapmadım, görevdeydim!") -> softens mild suspicions on unsure bots
  if (!isBotSpeaker && isSelfDefense && !matchedAnyActor) {
    let answered = 0;
    for (const bot of actors) {
      if (!isBotControlled(bot, botTakeoverIds) || !bot.alive || isSameIdentity(bot, speaker)) continue;
      const brain = brains.get(bot.id);
      if (!brain) continue;
      const spVoc = formatVocative(bot, speaker);
      if (!brain.sawKillTargetIds.has(speakerId)) {
        brain.suspicion[speakerId] = Math.max(0, (brain.suspicion[speakerId] ?? 0) - 20);
        if (allowReplies && answered < 1 && (brain.suspicion[speakerId] ?? 0) >= 8) {
          if (
            queueBotReply(
              brain,
              simTime,
              pickOne([
                `Tamam${spVoc}, şimdilik sana şans veriyorum ama sonraki tur seni izleyeceğim.`,
                `Peki hangi odada hangi görevi yaptın${spVoc}?`,
              ]),
              2.0 + Math.random() * 1.2,
              `defense_ack:${speakerId}`,
            )
          ) {
            answered += 1;
          }
        }
      } else if (allowReplies && answered < 1) {
        if (
          queueBotReply(
            brain,
            simTime,
            `Yalan söyleme${spVoc}, seni kendi gözlerimle gördüm!`,
            1.6 + Math.random() * 0.9,
            `eyewitness_rebut:${speakerId}`,
          )
        ) {
          answered += 1;
        }
      }
    }
    return;
  }

  // 5. Human suggests skipping ("skip atlayalım, kanıt yok") -> biases undecided bots toward skip!
  if (!isBotSpeaker && isSkip && !matchedAnyActor) {
    let replied = 0;
    for (const bot of actors) {
      if (!isBotControlled(bot, botTakeoverIds) || !bot.alive || isSameIdentity(bot, speaker)) continue;
      const brain = brains.get(bot.id);
      if (!brain) continue;
      if (brain.sawKillTargetIds.size === 0 && brain.sawVentTargetIds.size === 0) {
        for (const k of Object.keys(brain.suspicion)) {
          brain.suspicion[k] = Math.max(0, (brain.suspicion[k] ?? 0) - 16);
        }
        if (allowReplies && replied < 1) {
          if (
            queueBotReply(
              brain,
              simTime,
              pickOne([
                'Katılıyorum, net kanıt yok — bu tur pas geçip ikili dolaşalım.',
                'Bence de pas geçmek en mantıklısı, boşuna masum kaybetmeyelim.',
                'Tamam pas geçelim ama herkes gözünü açık tutsun.',
              ]),
              1.8 + Math.random() * 1.2,
              'skip_agree',
            )
          ) {
            replied += 1;
          }
        }
      }
    }
    return;
  }

  // 6. General question or free chat from human without naming a specific player -> 1–2 bots respond!
  if (!isBotSpeaker && allowReplies && !matchedAnyActor) {
    const aliveBots = actors.filter(
      (a) => isBotControlled(a, botTakeoverIds) && a.alive && !isSameIdentity(a, speaker),
    );
    const responderCount = isQuestion ? 2 : 1;
    const picked = aliveBots.sort(() => Math.random() - 0.5).slice(0, responderCount);
    picked.forEach((bot, idx) => {
      const brain = brains.get(bot.id);
      if (!brain) return;
      const reply = buildDefenseLine(bot, brain, speaker, actors, 'question');
      queueBotReply(brain, simTime, reply, 1.8 + idx * 2.2 + Math.random() * 1.0, `general_reply:${speakerId}`);
    });
  }
}

function pickBotDestination(
  bot: AmongActor,
  brain: BotBrain,
  actors: AmongActor[],
  sabotage: ActiveSabotage | null,
  simTime: number,
  settings: AmongMatchSettings,
): void {
  brain.hasGoal = true;
  brain.stuckTime = 0;
  brain.goalTaskId = null;
  brain.goalSabotagePanelId = null;
  brain.activeTaskId = null;
  brain.taskWorkEndsAt = 0;
  brain.buddyTargetId = null;
  brain.stalkTargetId = null;

  // 0. Guardian Angel ghost shadows a vulnerable living Crewmate when Protect is ready!
  if (!bot.alive && bot.role === 'guardian_angel' && bot.protectCooldown <= 3.5) {
    const protectTarget = actors
      .filter(
        (a) =>
          a.alive &&
          a.id !== bot.id &&
          !a.inVentId &&
          a.protectedUntil <= simTime &&
          (brain.suspicion[a.id] ?? 0) < 25,
      )
      .sort((a, b) => {
        const aCleared = brain.clearedIds.has(a.id) ? -220 : 0;
        const bCleared = brain.clearedIds.has(b.id) ? -220 : 0;
        return (
          Math.hypot(a.x - bot.x, a.y - bot.y) +
          aCleared -
          (Math.hypot(b.x - bot.x, b.y - bot.y) + bCleared)
        );
      })[0];
    if (protectTarget) {
      brain.habitMode = 'guardian_shadow';
      brain.buddyTargetId = protectTarget.id;
      brain.habitEndsAt = simTime + 12;
      brain.goalX = protectTarget.x;
      brain.goalY = protectTarget.y;
      brain.path = [];
      return;
    }
  }

  // 1. Living Crewmates prioritize active sabotages (including Comms & simultaneous Reactor co-hold!)
  if (bot.team === 'crew' && sabotage && bot.alive) {
    if (sabotage.kind === 'reactor') {
      const topPanel = SABOTAGE_PANELS.find((p) => p.id === 'panel_reactor_top');
      const botPanel = SABOTAGE_PANELS.find((p) => p.id === 'panel_reactor_bot');
      const topHolders = sabotage.holdingReactorPanels?.panel_reactor_top?.length ?? 0;
      const botHolders = sabotage.holdingReactorPanels?.panel_reactor_bot?.length ?? 0;
      let chosen = topPanel ?? botPanel;
      if (topPanel && botPanel) {
        if (topHolders > 0 && botHolders === 0) chosen = botPanel;
        else if (botHolders > 0 && topHolders === 0) chosen = topPanel;
        else chosen = Math.random() < 0.5 ? topPanel : botPanel;
      }
      if (chosen) {
        brain.habitMode = 'sabotage';
        brain.goalSabotagePanelId = chosen.id;
        brain.goalX = chosen.x;
        brain.goalY = chosen.y;
        brain.path = findWaypointPath(bot.x, bot.y, chosen.x, chosen.y);
        return;
      }
    } else {
      const unfixed = SABOTAGE_PANELS.filter(
        (p) => p.kind === sabotage.kind && !sabotage.fixedPanels.includes(p.id),
      );
      if (unfixed.length > 0) {
        const chosen = unfixed[Math.floor(Math.random() * unfixed.length)];
        brain.habitMode = 'sabotage';
        brain.goalSabotagePanelId = chosen.id;
        brain.goalX = chosen.x;
        brain.goalY = chosen.y;
        brain.path = findWaypointPath(bot.x, bot.y, chosen.x, chosen.y);
        return;
      }
    }
  }

  // 1.5. Living Jester Bot: fans out briskly at match start, then loiters near vents or trails players!
  if (bot.role === 'jester' && bot.alive) {
    const roll = Math.random();
    if (simTime > 6.5 && roll < 0.35) {
      const target = actors.find((a) => a.alive && a.id !== bot.id && !a.inVentId);
      if (target) {
        brain.habitMode = 'buddy';
        brain.buddyTargetId = target.id;
        brain.habitEndsAt = simTime + 9 + Math.random() * 5;
        brain.goalX = target.x;
        brain.goalY = target.y;
        brain.path = findWaypointPath(bot.x, bot.y, target.x, target.y);
        return;
      }
    }
    const curRoom = getRoomAt(bot.x, bot.y)?.id;
    if (roll < 0.65) {
      const farVents = VENTS.filter((v) => v.roomId !== curRoom);
      const pool = farVents.length > 0 ? farVents : VENTS;
      const v = pool[Math.floor(Math.random() * pool.length)];
      brain.habitMode = 'jester_loiter';
      brain.goalX = v.x + (Math.random() - 0.5) * 32;
      brain.goalY = v.y + (Math.random() - 0.5) * 32;
      brain.path = findWaypointPath(bot.x, bot.y, brain.goalX, brain.goalY);
      return;
    }
    const farStations = TASK_STATIONS.filter((s) => s.roomId !== curRoom);
    const stPool = farStations.length > 0 ? farStations : TASK_STATIONS;
    const st = stPool[Math.floor(Math.random() * stPool.length)];
    brain.habitMode = 'fake_task';
    brain.goalTaskId = st.id;
    brain.goalX = st.x;
    brain.goalY = st.y;
    brain.path = findWaypointPath(bot.x, bot.y, st.x, st.y);
    return;
  }

  // 2. Living Impostor Tactical Hunting / Stalking when kill cooldown is almost ready!
  if (bot.team === 'impostor' && bot.alive && bot.killCooldown <= 4.5 && simTime > 8) {
    const isolatedPrey = actors
      .filter((t) => {
        if (!t.alive || t.team === 'impostor' || t.inVentId) return false;
        const nearOthers = actors.filter(
          (o) => o.id !== bot.id && o.id !== t.id && o.alive && Math.hypot(o.x - t.x, o.y - t.y) < 340,
        );
        return nearOthers.length === 0;
      })
      .sort((a, b) => Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y))[0];

    const stalkChance = settings.botDifficulty === 'detective' ? 0.68 : 0.48;
    if (isolatedPrey && Math.hypot(isolatedPrey.x - bot.x, isolatedPrey.y - bot.y) < 880 && Math.random() < stalkChance) {
      brain.habitMode = 'stalk';
      brain.stalkTargetId = isolatedPrey.id;
      brain.habitEndsAt = simTime + 8 + Math.random() * 6;
      brain.goalX = isolatedPrey.x;
      brain.goalY = isolatedPrey.y;
      brain.path = findWaypointPath(bot.x, bot.y, isolatedPrey.x, isolatedPrey.y);
      return;
    }
  }

  // 3. Natural Between-Task Ship Habits for Living Crewmates
  const habitChance =
    settings.botTaskSpeed === 'slow' ? 0.48 : settings.botTaskSpeed === 'fast' ? 0.22 : 0.36;
  if (bot.team === 'crew' && bot.alive && simTime > 6.5 && Math.random() < habitChance) {
    const roll = Math.random();
    if (
      (brain.personality === 'observer' || brain.personality === 'detective' || roll < 0.28) &&
      !sabotage
    ) {
      if (Math.random() < 0.58) {
        brain.habitMode = 'cameras';
        brain.goalX = SECURITY_CONSOLE.x;
        brain.goalY = SECURITY_CONSOLE.y;
        brain.path = findWaypointPath(bot.x, bot.y, SECURITY_CONSOLE.x, SECURITY_CONSOLE.y);
        return;
      } else {
        brain.habitMode = 'admin';
        brain.goalX = ADMIN_CONSOLE.x;
        brain.goalY = ADMIN_CONSOLE.y;
        brain.path = findWaypointPath(bot.x, bot.y, ADMIN_CONSOLE.x, ADMIN_CONSOLE.y);
        return;
      }
    }

    if (brain.personality === 'anxious' || roll < 0.62) {
      const candidates = actors.filter(
        (a) =>
          a.id !== bot.id &&
          a.alive &&
          !a.inVentId &&
          (brain.suspicion[a.id] ?? 0) < 20,
      );
      if (candidates.length > 0) {
        const buddy = candidates[Math.floor(Math.random() * candidates.length)];
        brain.habitMode = 'buddy';
        brain.buddyTargetId = buddy.id;
        brain.habitEndsAt = simTime + 11 + Math.random() * 8;
        brain.goalX = buddy.x;
        brain.goalY = buddy.y;
        brain.path = findWaypointPath(bot.x, bot.y, buddy.x, buddy.y);
        return;
      }
    }

    const randRoom = ROOMS[Math.floor(Math.random() * ROOMS.length)];
    brain.habitMode = 'patrol';
    brain.goalX = randRoom.center.x;
    brain.goalY = randRoom.center.y;
    brain.path = findWaypointPath(bot.x, bot.y, brain.goalX, brain.goalY);
    return;
  }

  // 4. Crewmates & Ghosts head to their next uncompleted task; Impostors fake tasks convincingly
  const remaining = bot.tasks.filter((t) => !t.completed);
  if (remaining.length > 0) {
    const curRoom = getRoomAt(bot.x, bot.y)?.id;
    const otherRoomTasks = remaining.filter((t) => t.roomId !== curRoom);
    const pool = otherRoomTasks.length > 0 ? otherRoomTasks : remaining;
    const nextTask = pool[Math.floor(Math.random() * pool.length)];
    brain.habitMode = bot.team === 'impostor' ? 'fake_task' : 'task';
    brain.goalTaskId = nextTask.id;
    brain.goalX = nextTask.x;
    brain.goalY = nextTask.y;
    brain.path = findWaypointPath(bot.x, bot.y, nextTask.x, nextTask.y);
    return;
  }

  const st = TASK_STATIONS[Math.floor(Math.random() * TASK_STATIONS.length)];
  brain.habitMode = 'patrol';
  brain.goalX = st.x;
  brain.goalY = st.y;
  brain.path = findWaypointPath(bot.x, bot.y, st.x, st.y);
}

export function stepPlayingBot(
  bot: AmongActor,
  brain: BotBrain,
  actors: AmongActor[],
  bodies: DeadBody[],
  sabotage: ActiveSabotage | null,
  lockedDoors: LockedDoor[],
  simTime: number,
  sabotageCooldownLeft: number,
  settings: AmongMatchSettings,
  dispatch: (actorId: string, action: AmongClientAction) => void,
): void {
  const room = getRoomAt(bot.x, bot.y);
  if (room && room.name !== brain.lastRoomName) {
    brain.lastRoomName = room.name;
    brain.recentRooms.unshift({ roomName: room.name, at: simTime });
    if (brain.recentRooms.length > 6) brain.recentRooms.pop();
  }

  // Release reactor hold if reactor sabotage ended
  if (brain.holdingReactorPanelId && sabotage?.kind !== 'reactor') {
    brain.holdingReactorPanelId = null;
  }

  // While actively holding a Reactor panel, stay put and keep sending hold!
  if (bot.alive && brain.holdingReactorPanelId && sabotage?.kind === 'reactor') {
    dispatch(bot.id, {
      type: 'hold_reactor_panel',
      panelId: brain.holdingReactorPanelId,
      holding: true,
    });
    dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
    return;
  }

  const lightsOut = sabotage?.kind === 'lights';
  const commsOut = sabotage?.kind === 'comms';
  const isDetective = settings.botDifficulty === 'detective';
  const visionDist = bot.team === 'impostor' ? 375 : lightsOut ? 170 : 325;

  // 0. Guardian Angel active protection trigger!
  if (!bot.alive && bot.role === 'guardian_angel' && bot.protectCooldown <= 0) {
    const candidate = actors.find(
      (a) =>
        a.alive &&
        a.id !== bot.id &&
        !a.inVentId &&
        a.protectedUntil <= simTime &&
        (brain.suspicion[a.id] ?? 0) < 25 &&
        Math.hypot(a.x - bot.x, a.y - bot.y) <= 145,
    );
    if (candidate) {
      dispatch(bot.id, { type: 'guardian_protect', targetId: candidate.id });
      brain.habitMode = 'task';
      brain.buddyTargetId = null;
      pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
      return;
    }
  }

  // 1. Periodic eyewitness observation (direct vision + Security Cameras + Detective 35s timeline!)
  if (bot.alive && simTime >= brain.nextObserveAt) {
    brain.nextObserveAt = simTime + 0.35;

    // Prune 35s detective timeline
    const cutoff = simTime - 35;
    if (brain.timeline.length > 0) {
      brain.timeline = brain.timeline.filter((e) => e.at >= cutoff);
    }

    const totalCrewTasksDone = actors.reduce(
      (acc, a) => (a.team === 'crew' ? acc + a.tasks.filter((t) => t.completed).length : acc),
      0,
    );

    const visibleNowBySeenId = new Map<string, { x: number; y: number; roomName: string; name: string }[]>();

    for (const other of actors) {
      if (other.id === bot.id || !other.alive || other.inVentId) continue;
      const directSee = hasLineOfSight(bot.x, bot.y, other.x, other.y, visionDist, lockedDoors);
      const camSee =
        !directSee &&
        bot.watchingCameras &&
        !lightsOut &&
        !commsOut &&
        SECURITY_CAMERAS.some((cam) => Math.hypot(cam.x - other.x, cam.y - other.y) <= 225);

      if (directSee || camSee) {
        const seenId = other.disguise ? other.disguise.targetId : other.id;
        const seenName = other.disguise ? other.disguise.name : other.name;
        const seenColor = other.disguise ? other.disguise.colorId : other.colorId;
        const otherRoomName = getRoomNameAt(other.x, other.y);

        // Detective check: Shapeshifter duplicate sighting in two places at once!
        const arr = visibleNowBySeenId.get(seenId) ?? [];
        arr.push({ x: other.x, y: other.y, roomName: otherRoomName, name: seenName });
        visibleNowBySeenId.set(seenId, arr);

        const prevSight = brain.sightings.get(seenId);

        // Detective check: Impossible teleport / vent jump across distant rooms via Cameras!
        if (
          isDetective &&
          bot.team === 'crew' &&
          prevSight &&
          simTime - prevSight.at <= 4.2 &&
          Math.hypot(other.x - prevSight.x, other.y - prevSight.y) > 680 &&
          !brain.clearedIds.has(seenId)
        ) {
          brain.suspicion[seenId] = (brain.suspicion[seenId] ?? 0) + 28;
        }

        // Detective check: Fake-task observation (standing on task station then leaving with 0 global bar progress)
        if (isDetective && bot.team === 'crew' && !commsOut && !brain.clearedIds.has(seenId)) {
          const nearStation = TASK_STATIONS.find((s) => Math.hypot(s.x - other.x, s.y - other.y) < 52);
          const watch = brain.lastObservedTaskWatch.get(seenId);
          if (nearStation && Math.hypot(other.vx, other.vy) < 0.15) {
            if (!watch) {
              brain.lastObservedTaskWatch.set(seenId, {
                startedAt: simTime,
                totalTasksAtStart: totalCrewTasksDone,
                stationX: nearStation.x,
                stationY: nearStation.y,
              });
            }
          } else if (watch) {
            const stayedSec = simTime - watch.startedAt;
            const movedAway = Math.hypot(other.x - watch.stationX, other.y - watch.stationY) > 90;
            if (movedAway) {
              if (
                stayedSec >= 3.2 &&
                totalCrewTasksDone <= watch.totalTasksAtStart &&
                !brain.flaggedFakeTaskIds.has(seenId)
              ) {
                brain.flaggedFakeTaskIds.add(seenId);
                brain.suspicion[seenId] = (brain.suspicion[seenId] ?? 0) + 18;
              }
              brain.lastObservedTaskWatch.delete(seenId);
            }
          }
        }

        brain.sightings.set(seenId, {
          targetId: seenId,
          displayName: seenName,
          displayColorId: seenColor,
          roomName: otherRoomName,
          x: other.x,
          y: other.y,
          viaCamera: camSee,
          at: simTime,
        });

        // Push to 35s timeline (throttle to at most once every 2.0s per target or on room change)
        const lastTl = [...brain.timeline].reverse().find((e) => e.targetId === seenId);
        if (!lastTl || lastTl.roomName !== otherRoomName || simTime - lastTl.at >= 2.2) {
          brain.timeline.push({
            targetId: seenId,
            displayName: seenName,
            displayColorId: seenColor,
            roomName: otherRoomName,
            x: other.x,
            y: other.y,
            viaCamera: camSee,
            at: simTime,
          });
          if (brain.timeline.length > 48) brain.timeline.shift();
        }
      }
    }

    // Record simultaneous duplicate sighting (Shapeshifter exposed!)
    if (bot.team === 'crew') {
      for (const [seenId, spots] of visibleNowBySeenId.entries()) {
        if (spots.length >= 2) {
          brain.duplicateSightingName = spots[0].name;
          brain.duplicateSightingActorId = seenId;
          brain.suspicion[seenId] = Math.min(0, (brain.suspicion[seenId] ?? 0) - 30);
        }
      }
    }

    // Check for dead bodies in sight (Jester NEVER reports!)
    if (brain.pendingReportAt === null && bot.team === 'crew') {
      for (const body of bodies) {
        if (hasLineOfSight(bot.x, bot.y, body.x, body.y, Math.min(240, visionDist), lockedDoors)) {
          if (bot.watchingCameras) dispatch(bot.id, { type: 'set_cameras', active: false });
          const nearBodySuspects: string[] = [];
          for (const other of actors) {
            if (other.id === bot.id || !other.alive || other.inVentId) continue;
            if (
              Math.hypot(other.x - body.x, other.y - body.y) < 265 &&
              hasLineOfSight(bot.x, bot.y, other.x, other.y, visionDist, lockedDoors)
            ) {
              const seenId = other.disguise ? other.disguise.targetId : other.id;
              if (seenId !== bot.id && seenId !== body.victimId) {
                brain.suspicion[seenId] = (brain.suspicion[seenId] ?? 0) + 36;
                nearBodySuspects.push(seenId);
              }
            }
          }
          // Caught alone right next to a fresh corpse -> corroborating non-visual evidence unless Shapeshifter cloned them!
          if (nearBodySuspects.length === 1 && simTime - body.createdAt <= 7) {
            brain.hardNonVisualEvidenceIds.add(nearBodySuspects[0]);
          }
          brain.pendingReportAt = simTime + 0.55;
          break;
        }
      }
    }
  }

  if (bot.alive && brain.pendingReportAt !== null && simTime >= brain.pendingReportAt) {
    brain.pendingReportAt = null;
    dispatch(bot.id, { type: 'report_body' });
    return;
  }

  // 1.8. Sheriff Bot high-certainty justice shot! (NEVER random misfires)
  if (bot.alive && bot.role === 'sheriff' && bot.sheriffCooldown <= 0 && !bot.inVentId) {
    const suspect = actors.find((a) => {
      if (a.id === bot.id || !a.alive || a.inVentId) return false;
      if (Math.hypot(a.x - bot.x, a.y - bot.y) > 94) return false;
      const seenId = a.disguise ? a.disguise.targetId : a.id;
      if (brain.clearedIds.has(seenId)) return false;
      return (
        brain.sawKillTargetIds.has(seenId) ||
        (isDetective && (brain.suspicion[seenId] ?? 0) >= 88)
      );
    });
    if (suspect) {
      dispatch(bot.id, { type: 'sheriff_shoot', targetId: suspect.id });
      return;
    }
  }

  // 2. Impostor tactical decisions (Shapeshift, Sabotage incl. Comms, Opportunistic Kill, Vent Escape)
  if (bot.alive && bot.team === 'impostor') {
    if (bot.inVentId) {
      if (simTime >= brain.waitUntil) {
        const currentVent = VENTS.find((v) => v.id === bot.inVentId);
        if (currentVent && currentVent.links.length > 0 && Math.random() < 0.78) {
          const nextVent = currentVent.links[Math.floor(Math.random() * currentVent.links.length)];
          dispatch(bot.id, { type: 'vent_move', ventId: nextVent });
        }
        dispatch(bot.id, { type: 'vent_toggle' });
        brain.path = [];
      }
      dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
      return;
    }

    if (
      bot.role === 'shapeshifter' &&
      !bot.disguise &&
      bot.shapeshiftCooldown <= 0 &&
      Math.random() < 0.018
    ) {
      const witnesses = actors.filter(
        (a) =>
          a.id !== bot.id &&
          a.alive &&
          a.team !== 'impostor' &&
          hasLineOfSight(a.x, a.y, bot.x, bot.y, 330, lockedDoors),
      );
      if (witnesses.length === 0) {
        const crewTargets = actors.filter((a) => a.alive && a.team !== 'impostor');
        if (crewTargets.length > 0) {
          const pick = crewTargets[Math.floor(Math.random() * crewTargets.length)];
          dispatch(bot.id, { type: 'shapeshift', targetId: pick.id });
        }
      }
    }

    // Trigger sabotage strategically (lights / reactor / o2 / comms)
    if (!sabotage && sabotageCooldownLeft <= 0 && simTime >= brain.nextSabotageTryAt) {
      brain.nextSabotageTryAt = simTime + 25 + Math.random() * 20;
      const roll = Math.random();
      if (roll < 0.42) {
        dispatch(bot.id, { type: 'sabotage', kind: 'lights' });
      } else if (roll < 0.64) {
        dispatch(bot.id, { type: 'sabotage', kind: 'reactor' });
      } else if (roll < 0.82) {
        dispatch(bot.id, { type: 'sabotage', kind: 'o2' });
      } else {
        dispatch(bot.id, { type: 'sabotage', kind: 'comms' });
      }
    }

    // Opportunistic kill when target is isolated
    if (bot.killCooldown <= 0) {
      const victim = actors.find(
        (a) =>
          a.id !== bot.id &&
          a.alive &&
          a.team !== 'impostor' &&
          !a.inVentId &&
          Math.hypot(a.x - bot.x, a.y - bot.y) <= 96,
      );
      if (victim) {
        const nearbyCrewWitnesses = actors.filter(
          (w) =>
            w.id !== bot.id &&
            w.id !== victim.id &&
            w.alive &&
            w.team !== 'impostor' &&
            hasLineOfSight(w.x, w.y, victim.x, victim.y, lightsOut ? 170 : 320, lockedDoors),
        );
        if (nearbyCrewWitnesses.length === 0 || (bot.disguise && nearbyCrewWitnesses.length <= 1)) {
          dispatch(bot.id, { type: 'kill', targetId: victim.id });
          if (!bot.disguise && nearbyCrewWitnesses.length === 0 && Math.random() < 0.12) {
            brain.pendingReportAt = simTime + 0.9;
            dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
            return;
          }
          const curRoom = getRoomAt(bot.x, bot.y);
          if (curRoom && LOCKABLE_ROOMS.includes(curRoom.id) && Math.random() < 0.48) {
            dispatch(bot.id, { type: 'lock_door', roomId: curRoom.id });
          }
          const nearVent = VENTS.find((v) => Math.hypot(v.x - bot.x, v.y - bot.y) <= 155);
          if (nearVent && Math.random() < 0.68) {
            dispatch(bot.id, { type: 'vent_toggle' });
            brain.waitUntil = simTime + 0.9;
            return;
          }
          brain.path = [];
          pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
          return;
        }
      }
    }
  }

  // 3. Active Task Channeling (Crew waits 6–12s BEFORE completing task; Impostor/Jester fakes!)
  if (brain.activeTaskId) {
    if (bot.alive && bot.team === 'crew' && sabotage && sabotage.deadlineAt !== null) {
      brain.activeTaskId = null;
      brain.taskWorkEndsAt = 0;
      bot.workingTaskUntil = 0;
      pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
      return;
    }
    if (simTime < brain.taskWorkEndsAt) {
      bot.workingTaskUntil = brain.taskWorkEndsAt;
      dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
      return;
    }
    const finishedId = brain.activeTaskId;
    brain.activeTaskId = null;
    brain.taskWorkEndsAt = 0;
    bot.workingTaskUntil = 0;
    if (bot.team === 'crew') {
      dispatch(bot.id, { type: 'complete_task', taskId: finishedId });
    }
    brain.waitUntil = simTime + 0.8 + Math.random() * 1.4;
    pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
    dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
    return;
  }

  // 4. Watching Security Cameras pause
  if (bot.watchingCameras) {
    if (simTime >= brain.habitEndsAt || commsOut || (sabotage && sabotage.deadlineAt !== null)) {
      dispatch(bot.id, { type: 'set_cameras', active: false });
      pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
    } else {
      dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
      return;
    }
  }

  // 5. General station / post-action pause
  if (simTime < brain.waitUntil) {
    dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
    return;
  }

  // 6. Pick initial destination immediately on match start / after meeting!
  if (!brain.hasGoal) {
    pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
  }

  // Switch immediately to fix active sabotage!
  if (bot.alive && bot.team === 'crew' && sabotage && !brain.goalSabotagePanelId) {
    pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
  }

  // Dynamic target tracking for Buddy Follow / Guardian Angel Shadow / Impostor Stalking
  if ((brain.habitMode === 'buddy' || brain.habitMode === 'guardian_shadow') && brain.buddyTargetId) {
    const buddy = actors.find((a) => a.id === brain.buddyTargetId && a.alive && !a.inVentId);
    if (!buddy || simTime >= brain.habitEndsAt) {
      pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
    } else {
      const distB = Math.hypot(buddy.x - bot.x, buddy.y - bot.y);
      if (brain.habitMode === 'buddy' && distB < 78) {
        dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
        return;
      }
      if (Math.hypot(brain.goalX - buddy.x, brain.goalY - buddy.y) > 75) {
        brain.goalX = buddy.x;
        brain.goalY = buddy.y;
        brain.path = bot.alive ? findWaypointPath(bot.x, bot.y, buddy.x, buddy.y) : [];
      }
    }
  } else if (brain.habitMode === 'stalk' && brain.stalkTargetId) {
    const prey = actors.find((a) => a.id === brain.stalkTargetId && a.alive && !a.inVentId);
    if (!prey || simTime >= brain.habitEndsAt) {
      pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
    } else if (Math.hypot(brain.goalX - prey.x, brain.goalY - prey.y) > 75) {
      brain.goalX = prey.x;
      brain.goalY = prey.y;
      brain.path = findWaypointPath(bot.x, bot.y, prey.x, prey.y);
    }
  }

  // Anti-stuck recovery
  const movedSinceCheck = Math.hypot(bot.x - brain.lastCheckX, bot.y - brain.lastCheckY);
  if (movedSinceCheck < 1.2) {
    brain.stuckTime += 0.016;
    if (brain.stuckTime > 0.55) {
      brain.stuckTime = 0;
      pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
    }
  } else {
    brain.stuckTime = 0;
    brain.lastCheckX = bot.x;
    brain.lastCheckY = bot.y;
  }

  // 7. Reached Destination!
  const distGoal = Math.hypot(brain.goalX - bot.x, brain.goalY - bot.y);
  if (distGoal <= 38) {
    if (brain.goalSabotagePanelId && sabotage) {
      if (sabotage.kind === 'lights') {
        for (let i = 0; i < 5; i++) {
          if (!sabotage.lightSwitches[i]) {
            dispatch(bot.id, { type: 'toggle_light_switch', index: i });
          }
        }
        brain.goalSabotagePanelId = null;
        brain.waitUntil = simTime + 1.1;
        pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
      } else if (sabotage.kind === 'reactor') {
        // Hold this Reactor panel simultaneously until cleared!
        const aliveTotal = actors.filter((a) => a.alive).length;
        if (aliveTotal <= 2) {
          dispatch(bot.id, { type: 'fix_sabotage_panel', panelId: brain.goalSabotagePanelId });
          brain.goalSabotagePanelId = null;
          brain.waitUntil = simTime + 0.9;
          pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
        } else {
          brain.holdingReactorPanelId = brain.goalSabotagePanelId;
          dispatch(bot.id, {
            type: 'hold_reactor_panel',
            panelId: brain.goalSabotagePanelId,
            holding: true,
          });
        }
      } else {
        // O2 or Comms panel fix
        dispatch(bot.id, { type: 'fix_sabotage_panel', panelId: brain.goalSabotagePanelId });
        brain.goalSabotagePanelId = null;
        brain.waitUntil = simTime + 1.2;
        pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
      }
      dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
      return;
    }

    if (brain.habitMode === 'cameras' && bot.alive && !commsOut) {
      dispatch(bot.id, { type: 'set_cameras', active: true });
      brain.habitEndsAt = simTime + 6.5 + Math.random() * 5.0;
      dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
      return;
    }

    if (brain.habitMode === 'admin' && bot.alive) {
      brain.waitUntil = simTime + 4.5 + Math.random() * 3.5;
      pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
      dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
      return;
    }

    if (brain.goalTaskId) {
      const speedMul = getTaskSpeedFactor(settings);
      const ghostMul = bot.alive ? 1.0 : 1.55;
      const baseDur =
        bot.role === 'jester'
          ? 2.2 + Math.random() * 2.2
          : bot.team === 'impostor'
            ? 5.2 + Math.random() * 4.0
            : 6.2 + Math.random() * 5.8;
      const workSec = baseDur * speedMul * ghostMul;

      if (bot.team === 'crew') {
        const tObj = bot.tasks.find((t) => t.id === brain.goalTaskId);
        if (
          tObj?.visual &&
          bot.alive &&
          (tObj.kind === 'medbay_scan' ||
            tObj.kind === 'clear_asteroids' ||
            tObj.kind === 'prime_shields' ||
            tObj.kind === 'empty_chute')
        ) {
          dispatch(bot.id, { type: 'trigger_visual_task', kind: tObj.kind });
        }
      }
      brain.activeTaskId = brain.goalTaskId;
      brain.goalTaskId = null;
      brain.taskWorkEndsAt = simTime + workSec;
      bot.workingTaskUntil = brain.taskWorkEndsAt;
      dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
      return;
    }

    brain.waitUntil = simTime + (bot.role === 'jester' ? 2.4 : 1.4) + Math.random() * 2.2;
    pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
    dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
    return;
  }

  // 8. Advance along waypoint path with natural lane offset + soft separation steering!
  let tx = brain.goalX;
  let ty = brain.goalY;
  while (brain.path.length > 0 && Math.hypot(brain.path[0].x - bot.x, brain.path[0].y - bot.y) < 36) {
    brain.path.shift();
  }
  if (brain.path.length > 0) {
    tx = brain.path[0].x + brain.laneOffsetX * 0.55;
    ty = brain.path[0].y + brain.laneOffsetY * 0.55;
  }

  const dx = tx - bot.x;
  const dy = ty - bot.y;
  const d = Math.hypot(dx, dy) || 1;
  let desiredVx = dx / d;
  let desiredVy = dy / d;

  if (bot.alive && brain.habitMode !== 'stalk') {
    let sepX = 0;
    let sepY = 0;
    for (const other of actors) {
      if (other.id === bot.id || !other.alive || other.inVentId) continue;
      const ox = bot.x - other.x;
      const oy = bot.y - other.y;
      const dist = Math.hypot(ox, oy);
      if (dist > 0.5 && dist < 44) {
        const push = (44 - dist) / 44;
        sepX += (ox / dist) * push * 0.65;
        sepY += (oy / dist) * push * 0.65;
      }
    }
    desiredVx += sepX;
    desiredVy += sepY;
    const mag = Math.hypot(desiredVx, desiredVy) || 1;
    desiredVx /= mag;
    desiredVy /= mag;
  }

  brain.smoothVx += (desiredVx - brain.smoothVx) * 0.28;
  brain.smoothVy += (desiredVy - brain.smoothVy) * 0.28;
  dispatch(bot.id, { type: 'move', vx: brain.smoothVx, vy: brain.smoothVy });
}

/** Runs once per meeting when botDifficulty === 'detective' to analyze the 35s timeline! */
function evaluateDetectiveDeduction(
  bot: AmongActor,
  brain: BotBrain,
  actors: AmongActor[],
  meeting: MeetingState,
): void {
  if (brain.deductionEvaluatedAt === meeting.startedAt) return;
  brain.deductionEvaluatedAt = meeting.startedAt;
  brain.detectiveLeadLine = null;
  if (bot.team !== 'crew') return;

  const aliveOthers = actors.filter((a) => a.alive && a.id !== bot.id);
  const bodyRoom = meeting.bodyRoomName;

  // 1. Check for players seen in or near the body room within the last 14 seconds
  if (bodyRoom) {
    const bodyRoomSightings = brain.timeline
      .filter(
        (e) =>
          e.roomName === bodyRoom &&
          meeting.startedAt - e.at <= 14 &&
          e.targetId !== meeting.callerId &&
          aliveOthers.some((a) => a.id === e.targetId),
      )
      .sort((a, b) => b.at - a.at);

    if (bodyRoomSightings.length > 0) {
      const lead = bodyRoomSightings[0];
      if (!brain.clearedIds.has(lead.targetId)) {
        brain.suspicion[lead.targetId] = (brain.suspicion[lead.targetId] ?? 0) + 26;
        const actor = aliveOthers.find((a) => a.id === lead.targetId);
        if (actor) {
          brain.detectiveLeadLine = pickOne([
            `Ceset ${roomIn(bodyRoom)} bulunmuş; ben az önce ${formatColorName(actor)} oyuncusunu ${roomFrom(bodyRoom)} çıkarken gördüm, açıklama yapsın.`,
            `${roomIn(bodyRoom)} ceset var ve birkaç saniye önce ${formatColorName(actor)} tam o taraftaydı!`,
          ]);
        }
      }
    }

    // 2. Give alibi credit to anyone seen right next to us in a DIFFERENT room right before the meeting!
    if (brain.lastRoomName && brain.lastRoomName !== bodyRoom) {
      const alibiPartners = brain.timeline.filter(
        (e) =>
          e.roomName === brain.lastRoomName &&
          meeting.startedAt - e.at <= 10 &&
          aliveOthers.some((a) => a.id === e.targetId),
      );
      for (const p of alibiPartners) {
        brain.suspicion[p.targetId] = (brain.suspicion[p.targetId] ?? 0) - 22;
      }
    }
  }

  // 3. Check fake-task suspicion flagged during round
  if (!brain.detectiveLeadLine && brain.flaggedFakeTaskIds.size > 0) {
    const fakeId = Array.from(brain.flaggedFakeTaskIds).find((id) =>
      aliveOthers.some((a) => a.id === id),
    );
    if (fakeId) {
      const suspect = aliveOthers.find((a) => a.id === fakeId);
      if (suspect) {
        brain.detectiveLeadLine = `${formatColorName(suspect)} görev panelinde bekledi ama görev çubuğu hiç kıpırdamadı, dikkat edelim!`;
      }
    }
  }
}

export function stepMeetingBot(
  bot: AmongActor,
  brain: BotBrain,
  actors: AmongActor[],
  meeting: MeetingState,
  simTime: number,
  dispatch: (actorId: string, action: AmongClientAction) => void,
  canSpeakNow = true,
  settings?: AmongMatchSettings,
): void {
  if (!bot.alive || meeting.voteRevealEndsAt !== null) return;

  const isDetective = settings?.botDifficulty === 'detective';
  if (isDetective && bot.team === 'crew') {
    evaluateDetectiveDeduction(bot, brain, actors, meeting);
  }

  const isFastTest = (settings?.discussionSec ?? 15) <= 5;
  const perBotCooldown = isFastTest ? 1.0 : 5.0;

  // 1. Opening natural Turkish eyewitness / personality statement
  if (
    canSpeakNow &&
    !brain.meetingSpoke &&
    brain.meetingMessagesSent < MAX_BOT_MESSAGES_PER_MEETING &&
    simTime >= brain.meetingSpeakAt &&
    simTime - brain.meetingLastSentAt >= perBotCooldown
  ) {
    brain.meetingSpoke = true;
    const aliveOthers = actors.filter((a) => a.alive && !isSameIdentity(bot, a));
    let line = '';
    let openingIntent = 'opening:general';

    if (bot.role === 'jester') {
      const randOther = aliveOthers[Math.floor(Math.random() * aliveOthers.length)];
      line = pickOne([
        `Ben... şey, ${roomWasIn(brain.lastRoomName)} sanırım. Tam emin değilim, acele ediyordum.`,
        randOther
          ? `${formatColorName(randOther)} bence biraz gergin ama siz bilirsiniz, beni sorgulamayın.`
          : 'Görevlerimi yapmaya vaktim olmadı, koridorda dolaşıyordum sadece.',
        'Cesedi kim öldürdü bilmiyorum, bana tuhaf tuhaf bakmayın lütfen.',
        'O kadar çok kamera var ki rahat dolaşamıyorum, bence rastgele birini atalım.',
      ]);
      openingIntent = 'opening:jester';
    } else if (bot.team === 'crew') {
      const killRep = brain.killReports[brain.killReports.length - 1];
      const ventRep = brain.ventReports[brain.ventReports.length - 1];
      const clearedId = Array.from(brain.clearedIds).find((id) =>
        aliveOthers.some((a) => a.id === id),
      );

      if (killRep) {
        const colName = COLOR_BY_ID[killRep.seenColorId]?.name ?? killRep.seenColorId;
        const label = `${killRep.seenName} (${colName})`;
        if (killRep.sawSelfDisguise) {
          brain.shapeshifterWarnedInMeeting = true;
          brain.shapeshiftedTargetIdsInMeeting.add(bot.id);
          openingIntent = `shapeshifter_warn:${bot.id}`;
          line = pickOne([
            `DİKKAT! Biri BENİM (${label}) kılığıma girip gözümün önünde cinayet işledi! Kesin Şekil Değiştiren var!`,
            `Herkes dursun! Benim (${label}) kılığımda birini öldüreni gördüm! Şekil Değiştiren beni taklit etti!`,
          ]);
        } else if (killRep.sawVictimDisguise || !aliveOthers.some((a) => a.id === killRep.seenId)) {
          brain.shapeshifterWarnedInMeeting = true;
          openingIntent = `shapeshifter_warn:${killRep.seenId}`;
          line = pickOne([
            `DİKKAT! ${label} kılığında biri gözümün önünde cinayet işledi! Kesin Şekil Değiştiren var!`,
            `Çok garip! ${label} görünümünde biri cinayet işledi, kesin Şekil Değiştiren!`,
          ]);
        } else {
          openingIntent = `accuse:${killRep.seenId}`;
          line = pickOne([
            `ACİL! ${label} gözümün önünde cinayet işledi, kesin Sahtekâr!`,
            `Kendi gözümle gördüm! ${label} öldürdü, hemen oylayalım!`,
            `${label} tam önümde cinayet işledi! Tartışmaya gerek yok, direkt atalım!`,
          ]);
        }
      } else if (brain.duplicateSightingName) {
        brain.shapeshifterWarnedInMeeting = true;
        if (brain.duplicateSightingActorId) {
          brain.shapeshiftedTargetIdsInMeeting.add(brain.duplicateSightingActorId);
        }
        openingIntent = `shapeshifter_warn:${brain.duplicateSightingActorId ?? 'dup'}`;
        line = `DİKKAT! Aynı anda iki tane ${brain.duplicateSightingName} gördüm! Kesin Şekil Değiştiren var, hemen körlemesine oy vermeyelim!`;
      } else if (ventRep) {
        const colName = COLOR_BY_ID[ventRep.seenColorId]?.name ?? ventRep.seenColorId;
        const label = `${ventRep.seenName} (${colName})`;
        if (ventRep.sawSelfDisguise) {
          brain.shapeshifterWarnedInMeeting = true;
          brain.shapeshiftedTargetIdsInMeeting.add(bot.id);
          openingIntent = `shapeshifter_warn:${bot.id}`;
          line = pickOne([
            `DİKKAT! Biri BENİM (${label}) kılığımda havalandırmadan çıktı! Kesin Şekil Değiştiren var!`,
            `Benim (${label}) görünümümde havalandırmaya giren biri oldu, Şekil Değiştiren var!`,
          ]);
        } else {
          openingIntent = `vent:${ventRep.seenId}`;
          line = pickOne([
            `${label} havalandırmadan çıkarken gördüm! Mühendis değilse oylayalım.`,
            `Dikkat! ${label} az önce menfeze atladı, Mühendis misin ${ventRep.seenName}?`,
            `${label} havalandırmadan çıktı, açıklama yapmazsa ona oy veriyorum!`,
          ]);
        }
      } else if (brain.detectiveLeadLine) {
        openingIntent = 'opening:detective_lead';
        line = brain.detectiveLeadLine;
      } else {
        let topSusId = '';
        let topScore = brain.personality === 'aggressive' ? 24 : 28;
        for (const other of aliveOthers) {
          if (brain.jesterBaitIds.has(other.id)) continue;
          if (
            brain.shapeshiftedTargetIdsInMeeting.has(other.id) &&
            !brain.hardNonVisualEvidenceIds.has(other.id)
          ) {
            continue;
          }
          const sc = brain.suspicion[other.id] ?? 0;
          if (sc > topScore) {
            topScore = sc;
            topSusId = other.id;
          }
        }
        if (topSusId) {
          const s = aliveOthers.find((a) => a.id === topSusId)!;
          const sight = brain.sightings.get(topSusId);
          openingIntent = `accuse:${topSusId}`;
          line = sight
            ? pickOne([
                `${formatColorName(s)} en son ${roomIn(sight.roomName)} görüldü${sight.viaCamera ? ' (kameradan izledim)' : ''}, hareketleri çok şüpheli!`,
                `${formatColorName(s)} ${roomIn(sight.roomName)} garip davranıyordu, bir açıklama yapsın.`,
                `${formatColorName(s)} bana çok şüpheli geliyor, ${roomIn(sight.roomName)} yakınındaydı.`,
              ])
            : pickOne([
                `Bence ${formatColorName(s)} en şüpheli kişi, açıklama yapmalı.`,
                `${formatColorName(s)} pek güven vermiyor, neredeydin?`,
                `Şu an en çok ${formatColorName(s)} dikkatimi çekiyor.`,
              ]);
        } else if (clearedId && Math.random() < 0.65) {
          const cl = aliveOthers.find((a) => a.id === clearedId)!;
          const proof = visualTaskProofText(brain.clearedVisualTasks.get(clearedId));
          openingIntent = `vouch_clear:${clearedId}`;
          line = pickOne([
            `${formatColorName(cl)} ${proof}, kesinlikle temiz.`,
            `${formatColorName(cl)} gözümün önünde görsel görevini yaptı, ona güvenebilirsiniz.`,
            `${formatColorName(cl)} masum, ona oy vermeyelim.`,
          ]);
        } else {
          const recentSight = Array.from(brain.sightings.values())
            .filter((s) => aliveOthers.some((a) => a.id === s.targetId))
            .sort((a, b) => b.at - a.at)[0];
          openingIntent = 'opening:alibi';
          if (recentSight?.viaCamera) {
            line = pickOne([
              `Güvenlik kameralarından izledim, ${recentSight.displayName} en son ${roomIn(recentSight.roomName)} göründü.`,
              `Kameradaydım: ${recentSight.displayName} ${roomIn(recentSight.roomName)} koridorundan geçti.`,
            ]);
          } else if (recentSight) {
            line = pickOne([
              `Ben ${roomWasIn(brain.lastRoomName)}, ${recentSight.displayName} ise ${roomIn(recentSight.roomName)} göründü.`,
              `${roomFrom(brain.lastRoomName)} geliyorum, ${recentSight.displayName} ${roomIn(recentSight.roomName)} dolaşıyordu.`,
              `En son ${roomIn(brain.lastRoomName)} görev yaptım, ${recentSight.displayName} ile ${roomIn(recentSight.roomName)} karşılaştım.`,
              meeting.bodyRoomName
                ? `Ceset ${roomIn(meeting.bodyRoomName)} bulunmuş — ben ${roomWasIn(brain.lastRoomName)}, ${recentSight.displayName} ise ${roomIn(recentSight.roomName)} bulunuyordu.`
                : `${roomWasIn(brain.lastRoomName)}, ${recentSight.displayName} de yakınlardaydı.`,
            ]);
          } else if (brain.personality === 'anxious') {
            line = pickOne([
              `Eyvah, ben ${roomWasIn(brain.lastRoomName)} ve kimseyi görmedim! Herkes konumunu yazsın!`,
              `Çok gerginim, ${roomIn(brain.lastRoomName)} tek başımaydım. Kim neredeydi?`,
            ]);
          } else if (brain.personality === 'detective') {
            line = pickOne([
              meeting.bodyRoomName
                ? `Ceset ${roomIn(meeting.bodyRoomName)} bulunmuş. Ben ${roomWasIn(brain.lastRoomName)}, herkes alibisini söylesin.`
                : `Ben ${roomWasIn(brain.lastRoomName)}. Şüpheli gören varsa hemen yazsın.`,
              `Rastgele oy atmayalım; ben ${roomWasIn(brain.lastRoomName)}, net bilgisi olan konuşsun.`,
            ]);
          } else {
            line = pickOne([
              `Ben ${roomIn(brain.lastRoomName)} görev yapıyordum, şüpheli birini görmedim.`,
              `${roomWasIn(brain.lastRoomName)}, etraf sakindi.`,
              `Görevlerle uğraşıyordum, ${roomFrom(brain.lastRoomName)} yeni çıktım.`,
              `Henüz kesin bir kanıt yok, ben ${roomWasIn(brain.lastRoomName)}.`,
            ]);
          }
        }
      }
    } else {
      // Impostor bot bluffs smoothly!
      const innocentTargets = aliveOthers.filter((a) => a.team !== 'impostor');
      const susCrew = innocentTargets.sort(
        (a, b) => (brain.suspicion[b.id] ?? 0) - (brain.suspicion[a.id] ?? 0),
      )[0];
      if (susCrew && Math.random() < 0.56) {
        openingIntent = `accuse:${susCrew.id}`;
        line = pickOne([
          `Ben ${roomWasIn(brain.lastRoomName)}. ${formatColorName(susCrew)} az önce koridordan hızla uzaklaştı, bence şüpheli!`,
          `${formatColorName(susCrew)} bana çok garip geldi, ${roomFrom(brain.lastRoomName)} koşarak geçti.`,
          `Ben görev yapıyordum ama ${formatColorName(susCrew)} pek masum görünmüyor.`,
          `Dikkatimi çekti, ${formatColorName(susCrew)} görev yapmıyor gibi dolaşıyordu.`,
        ]);
      } else {
        openingIntent = 'opening:alibi';
        line = pickOne([
          `Ben ${roomIn(brain.lastRoomName)} görevle uğraşıyordum, kesin kanıt yoksa pas geçelim.`,
          `Kimseyi boşuna suçlamayalım, ${roomIn(brain.lastRoomName)} her şey normaldi.`,
          'Bence bilgi yetersiz, bu tur pas geçip görevlere devam edelim.',
          `Ben ${roomWasIn(brain.lastRoomName)}, pek kimseyi görmedim.`,
        ]);
      }
    }

    if (line && !brain.sentInMeeting.has(openingIntent) && !brain.sentInMeeting.has(`txt:${normalizeTurkish(line)}`)) {
      recordBotSentMeetingMessage(brain, openingIntent, line, simTime);
      dispatch(bot.id, { type: 'meeting_chat', text: line });
    }
  }

  // 1.5. Deliver queued defensive / debate replies (respecting dedup, quota & 5s realistic pacing)
  if (
    canSpeakNow &&
    brain.pendingReplies.length > 0 &&
    brain.meetingMessagesSent < MAX_BOT_MESSAGES_PER_MEETING &&
    simTime - brain.meetingLastSentAt >= perBotCooldown
  ) {
    const dueIdx = brain.pendingReplies.findIndex((r) => simTime >= r.speakAt);
    if (dueIdx >= 0) {
      const [reply] = brain.pendingReplies.splice(dueIdx, 1);
      const normKey = `txt:${normalizeTurkish(reply.text)}`;
      if (!brain.sentInMeeting.has(reply.intentKey) && !brain.sentInMeeting.has(normKey)) {
        recordBotSentMeetingMessage(brain, reply.intentKey, reply.text, simTime);
        dispatch(bot.id, { type: 'meeting_chat', text: reply.text });
      }
    }
  }

  // 2. Cast vote once voting opens (with anti-R1-pile-on guard AND Shapeshifter Skip bias!)
  if (
    !brain.meetingVoted &&
    simTime >= meeting.discussionEndsAt &&
    simTime >= brain.meetingVoteAt &&
    !meeting.votes[bot.id]
  ) {
    brain.meetingVoted = true;
    const aliveOthers = actors.filter((a) => a.alive && !isSameIdentity(bot, a));

    // Jester usually skips so they don't accidentally knock out others prematurely
    if (bot.role === 'jester') {
      dispatch(bot.id, { type: 'cast_vote', targetId: 'skip' });
      return;
    }

    const hasDirectEvidence = brain.sawKillTargetIds.size > 0 || brain.sawVentTargetIds.size > 0;
    const isEmergencyNoBody = meeting.reason === 'emergency';

    let bestTarget = 'skip';
    let bestScore =
      bot.team === 'impostor'
        ? 16
        : hasDirectEvidence
          ? 24
          : isEmergencyNoBody
            ? 38
            : brain.personality === 'aggressive' || brain.personality === 'anxious'
              ? 30
              : brain.personality === 'calm'
                ? 36
                : 33;

    // Shapeshifter warning in this meeting -> Crew leans strongly toward Skip unless hard evidence exists!
    if (bot.team === 'crew' && brain.shapeshifterWarnedInMeeting) {
      bestScore += 22;
    }

    for (const candidate of aliveOthers) {
      if (bot.team === 'impostor' && candidate.team === 'impostor') continue;
      if (bot.team === 'crew' && brain.jesterBaitIds.has(candidate.id) && !brain.sawKillTargetIds.has(candidate.id)) {
        continue;
      }
      let score = (brain.suspicion[candidate.id] ?? 0) + (Math.random() * 8 - 4);
      // Extra caution on cloned innocent when Shapeshifter duplicate warning fired without hard non-visual proof
      if (
        bot.team === 'crew' &&
        brain.shapeshiftedTargetIdsInMeeting.has(candidate.id) &&
        !brain.hardNonVisualEvidenceIds.has(candidate.id)
      ) {
        score -= 20;
      }
      if (score > bestScore) {
        bestScore = score;
        bestTarget = candidate.id;
      }
    }

    dispatch(bot.id, { type: 'cast_vote', targetId: bestTarget });
  }
}
