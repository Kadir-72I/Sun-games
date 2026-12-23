import { BOT_PERSONALITIES, COLOR_BY_ID } from './constants.ts';
import {
  ADMIN_CONSOLE,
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
} from './types';
import { hasLineOfSight } from './visibility.ts';

export interface SightingRecord {
  targetId: string;
  displayName: string;
  displayColorId: string;
  roomName: string;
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
  | 'stalk';

export interface BotBrain {
  personality: BotPersonality;
  habitMode: BotHabitMode;
  hasGoal: boolean;
  path: WaypointNode[];
  goalX: number;
  goalY: number;
  goalTaskId: string | null;
  goalSabotagePanelId: string | null;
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
  sawKillTargetIds: Set<string>;
  sawVentTargetIds: Set<string>;
  killReports: WitnessReport[];
  ventReports: WitnessReport[];
  clearedIds: Set<string>;
  suspicion: Record<string, number>;
  claimedRoomsInMeeting: Map<string, string>;
  meetingSpoke: boolean;
  meetingSpeakAt: number;
  meetingVoteAt: number;
  meetingVoted: boolean;
  pendingReportAt: number | null;
  pendingReplies: { text: string; speakAt: number }[];
  defendedCount: number;
  lastReplyAt: number;
}

function pickOne<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function getTaskSpeedFactor(settings: AmongMatchSettings): number {
  if (settings.botTaskSpeed === 'slow') return 1.48;
  if (settings.botTaskSpeed === 'fast') return 0.62;
  return 1.0;
}

export function queueBotReply(
  brain: BotBrain,
  simTime: number,
  text: string,
  delaySec: number,
): void {
  if (!text || brain.defendedCount >= 4 || brain.pendingReplies.length >= 2) return;
  if (brain.pendingReplies.some((r) => r.text === text)) return;
  brain.defendedCount += 1;
  brain.pendingReplies.push({ text, speakAt: simTime + delaySec });
}

export function createBotBrain(simTime: number, seedIndex = 0): BotBrain {
  const personality =
    BOT_PERSONALITIES[(seedIndex + Math.floor(Math.random() * BOT_PERSONALITIES.length)) % BOT_PERSONALITIES.length];
  return {
    personality,
    habitMode: 'task',
    hasGoal: false,
    path: [],
    goalX: 1330,
    goalY: 215,
    goalTaskId: null,
    goalSabotagePanelId: null,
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
    sawKillTargetIds: new Set(),
    sawVentTargetIds: new Set(),
    killReports: [],
    ventReports: [],
    clearedIds: new Set(),
    suspicion: {},
    claimedRoomsInMeeting: new Map(),
    meetingSpoke: false,
    meetingSpeakAt: 0,
    meetingVoteAt: 0,
    meetingVoted: false,
    pendingReportAt: null,
    pendingReplies: [],
    defendedCount: 0,
    lastReplyAt: 0,
  };
}

export function clearRoundWitnessReports(brain: BotBrain): void {
  brain.killReports = [];
  brain.ventReports = [];
  brain.sawKillTargetIds.clear();
  brain.sawVentTargetIds.clear();
  brain.sightings.clear();
  brain.activeTaskId = null;
  brain.taskWorkEndsAt = 0;
  brain.habitMode = 'task';
  brain.buddyTargetId = null;
  brain.stalkTargetId = null;
  brain.recentRooms = [{ roomName: 'Kafeterya', at: 0 }];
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
  brain.defendedCount = 0;
  brain.lastReplyAt = 0;

  const isFastTest = discussionSec <= 5;
  const hasUrgentReport = brain.killReports.length > 0 || brain.ventReports.length > 0;
  if (isFastTest) {
    brain.meetingSpeakAt = hasUrgentReport
      ? simTime + 0.7 + Math.random() * 0.6
      : simTime + 1.0 + botIndex * 0.35 + Math.random() * 0.5;
  } else if (hasUrgentReport) {
    // Urgent eyewitness speaks right after the 2.2s Report/Emergency splash finishes!
    brain.meetingSpeakAt = simTime + 3.0 + Math.random() * 1.1;
  } else {
    // Calm, readable human-paced staggered conversation (roughly 1 bot every ~2.8–3.8s!)
    const baseDelay = 3.8 + botIndex * 3.1;
    const jitter = Math.random() * 1.4;
    const personalityShift =
      brain.personality === 'aggressive' || brain.personality === 'anxious'
        ? -0.6
        : brain.personality === 'calm'
          ? 1.1
          : 0;
    const maxWindow = Math.max(8, discussionSec + 10);
    brain.meetingSpeakAt =
      simTime + Math.min(maxWindow, Math.max(3.6, baseDelay + jitter + personalityShift));
  }

  // Ensure bots finish voting swiftly enough for short-discussion games & unit tests while feeling natural in live games
  const voteSpread = isFastTest ? 3.2 : 11.5;
  brain.meetingVoteAt = simTime + discussionSec + (isFastTest ? 1.1 : 2.2) + Math.random() * voteSpread;
}

export function getTypingBotsForMeeting(
  brains: Map<string, BotBrain>,
  actors: AmongActor[],
  simTime: number,
  meeting: MeetingState,
): { id: string; name: string; colorId: string }[] {
  if (meeting.resolved || meeting.voteRevealEndsAt !== null) return [];
  const typing: { id: string; name: string; colorId: string }[] = [];
  for (const a of actors) {
    if (!a.isBot || !a.alive) continue;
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
  eventType: 'kill' | 'vent' | 'medbay',
  culprit: AmongActor,
  lockedDoors: LockedDoor[],
  lightsOut: boolean,
  victimId?: string,
): void {
  const maxDist = lightsOut ? 175 : 345;
  // Witness ONLY sees the DISGUISED appearance if culprit is shapeshifted — NEVER leaks real identity!
  const seenId = culprit.disguise ? culprit.disguise.targetId : culprit.id;
  const seenName = culprit.disguise ? culprit.disguise.name : culprit.name;
  const seenColorId = culprit.disguise ? culprit.disguise.colorId : culprit.colorId;

  for (const witness of actors) {
    if (!witness.isBot || !witness.alive || witness.id === culprit.id) continue;
    if (witness.team === 'impostor' && eventType !== 'medbay') continue;
    const brain = brains.get(witness.id);
    if (!brain) continue;

    // Witness either sees directly OR sees via active Security Cameras!
    let sawEvent = hasLineOfSight(witness.x, witness.y, culprit.x, culprit.y, maxDist, lockedDoors);
    if (!sawEvent && witness.watchingCameras && !lightsOut) {
      sawEvent = SECURITY_CAMERAS.some(
        (cam) => Math.hypot(cam.x - culprit.x, cam.y - culprit.y) <= 230,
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
    } else if (eventType === 'medbay') {
      brain.clearedIds.add(culprit.id);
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
  const spName = speaker?.name ?? 'Dostum';
  const recentSight = Array.from(brain.sightings.values())
    .filter(
      (s) =>
        s.targetId !== bot.id &&
        s.targetId !== speaker?.id &&
        actors.some((a) => a.alive && a.id === s.targetId),
    )
    .sort((a, b) => b.at - a.at)[0];
  const witnessHint = recentSight
    ? `${recentSight.displayName} beni ${recentSight.roomName} tarafında görmüş olmalı`
    : 'görev başındaydım';
  const completedTaskCount = bot.tasks.filter((t) => t.completed).length;

  if (kind === 'vouch') {
    return pickOne([
      `Sağ ol ${spName}, gerçekten temizim — beraber gezelim sonraki tur.`,
      `Teşekkürler ${spName}, ikimiz birbirimizi kollayalım.`,
      `Aynen öyle ${spName}, görevlerimi yapıyorum sadece.`,
      `Eyvallah ${spName}, ben de sana güveniyorum.`,
      `Süper, en azından birbirimizden eminiz ${spName}!`,
    ]);
  }

  if (kind === 'question') {
    if (bot.team === 'crew') {
      if (brain.personality === 'detective' || brain.personality === 'observer') {
        return pickOne([
          `En son ${room} odasındaydım (${completedTaskCount} görev bitti). ${recentSight ? `${recentSight.displayName} ise ${recentSight.roomName} yönüne gidiyordu.` : 'Etrafta garip biri yoktu.'}`,
          `${room} bölgesindeydim, hatta biraz önce etrafı kontrol ettim. ${spName}, sen hangi odadaydın?`,
          `Ben ${room} tarafındaydım, ${witnessHint}. Cesede en yakın kim vardı bakalım.`,
        ]);
      }
      if (brain.personality === 'anxious') {
        return pickOne([
          `Yeminle ${room} odasındaydım, ışıklardan beri tedirginim zaten!`,
          `${room} civarındaydım ${spName}, kimseyi takip etmedim! ${recentSight ? `${recentSight.displayName} geçti yanımdan.` : ''}`.trim(),
          `Kendi görevimi yapmaya çalışıyordum (${room}), lütfen bana yüklenmeyin!`,
        ]);
      }
      return pickOne([
        `Ben ${room} odasındaydım, şimdiye kadar ${completedTaskCount} görev bitirdim.`,
        recentSight
          ? `${room} tarafındaydım, en son ${recentSight.displayName}'i ${recentSight.roomName} civarında gördüm.`
          : `${room} bölgesindeydim, etrafta pek kimse yoktu.`,
        `Kendi görevlerimle uğraşıyordum, en son ${room} odasından çıktım.`,
        `Ben masumum, ${room} odasında ${witnessHint}.`,
        `${room} civarındaydım. Senin konumun neresiydi ${spName}?`,
      ]);
    }
    // Impostor calm alibi bluff
    return pickOne([
      `Ben ${room} odasında kablolarla uğraşıyordum, ortalık sakindi.`,
      recentSight
        ? `${room} tarafındaydım, ${recentSight.displayName} de ${recentSight.roomName} civarından geçiyordu.`
        : `${room} koridorundaydım, cesede çok uzaktaydım.`,
      `Görev panelindeydim, en son ${room} odasından çıktım ${spName}.`,
      `Normal görevlerimi yapıyorum ${spName}, neden özellikle bana sordun?`,
      `${room} odasındaydım, başka biri de oraya yakındı sanki.`,
      `Ben temizim ${spName}, asıl senin kimi gördüğünü merak ettim.`,
    ]);
  }

  // kind === 'accuse' | 'vent'
  if (bot.team === 'crew') {
    if (kind === 'vent' && bot.role === 'engineer') {
      return pickOne([
        `Hey durun! Ben MÜHENDİSİM, havalandırmayı görev için kullanabiliyorum!`,
        `Sakin olun, ben Mühendisim! Menfezden çıkınca hemen Sahtekâr sanmayın.`,
        `Doğru gördün ${spName} ama ben Mühendisim, rolüm gereği havalandırma kullanabiliyorum!`,
        `Beni atmayın! Mühendis olduğum için havalandırmaya girdim, kesinlikle Mürettebatım!`,
      ]);
    }
    if (kind === 'vent') {
      return pickOne([
        `Ne havalandırması ${spName}?! Biri benim kılığıma girmiştir, Şekil Değiştiren var!`,
        `İmkansız! Ben ${room} odasındaydım, havalandırmadan çıkan ben değildim!`,
        `Kesinlikle ben değildim ${spName}, Şekil Değiştiren beni taklit etmiş olmalı!`,
        `Yalan söyleme ${spName}, ben görev yapıyordum! Havalandırma falan kullanmadım.`,
        `Bir dakika, o sırada ${room} bölgesindeydim — ${witnessHint}!`,
      ]);
    }
    if (brain.personality === 'aggressive') {
      return pickOne([
        `Ne alaka ${spName}?! Ben ${room} odasındaydım, asıl sen hedef saptırıyorsun!`,
        `Boş yapma ${spName}! Kanıtın yok, ${completedTaskCount} görev bitirdim bile!`,
        `Beni atarsanız sonraki tur ilk ${spName}'i fırlatın, ben kesin temizim!`,
      ]);
    }
    if (brain.personality === 'anxious') {
      return pickOne([
        `Hayır hayır ben değilim! Yemin ederim ${room} odasındaydım, lütfen atmayın!`,
        `Neden hep ben şüpheli oluyorum?! ${room} tarafında ${witnessHint}!`,
        `Şekil Değiştiren benim kılığıma girmiş olabilir ${spName}, gerçekten masumum!`,
      ]);
    }
    return pickOne([
      `Hayır kesinlikle ben değilim! ${room} odasında görev yapıyordum!`,
      `Beni boşuna atmayın, ben Mürettebatım! ${completedTaskCount} görev bitirdim bile.`,
      `${spName} yanlış görüyorsun! Biri kılığıma girmiş olabilir, Şekil Değiştiren'i unutmayın.`,
      `Ben olsam neden buraya geleyim? ${room} tarafında ${witnessHint}.`,
      `Kanıtın olmadan suçlama ${spName}! Beni atarsanız Sahtekâr kazanacak.`,
      `Durun hemen oy vermeyin! ${spName}, beni tam nerede ve kiminle gördün?`,
      `Eğer beni atarsanız sonraki tur ${spName}'e dikkat edin, ben temizim!`,
    ]);
  }

  // Impostor smooth bluff & counter-accusation!
  if (kind === 'vent') {
    return pickOne([
      `Saçmalama ${spName}, ben Mühendisim! Havalandırmadan kestirme geçtim.`,
      `Ne?! Ben menfez falan kullanmadım, Şekil Değiştiren benim kılığıma girmiştir!`,
      `${spName} iftira atıyor! O sırada ${room} odasındaydım, bence asıl ${spName} Sahtekâr!`,
      `Yanlış renk gördün ${spName}, beni atarsanız maçı kaybedersiniz.`,
      `Ben ${room} tarafındaydım, ${spName} neden sürekli beni hedef alıyor?`,
    ]);
  }
  return pickOne([
    `Bana iftira atıyorsun ${spName}! Ben ${room} odasında görev başındaydım.`,
    `Asıl ${spName} çok şüpheli, beni hedef gösterip kendi izini kaybettiriyor!`,
    `Kesinlikle ben değilim! Şekil Değiştiren varsa benim kılığıma girmiştir.`,
    `Kanıtın yok ${spName}! Boşuna beni atıp Sahtekâra maçı vermeyin.`,
    `Çok komik ${spName}, ben ${room} tarafında ${witnessHint}. Bence sen kendin Sahtekârsın!`,
    `Ben temizim arkadaşlar, ${spName} kendi yaptığı suçu bana atmaya çalışıyor!`,
    `Bana inanmıyorsanız atın ama sonra ${spName}'in Sahtekâr olduğunu göreceksiniz.`,
    `Bu tur beni atmak büyük hata olur, ${spName} çok aceleci suçluyor!`,
    `Ben ${room} odasındaydım, ${spName} yalan söylüyor. Bence oylar ona gitmeli.`,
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
  if (normText.includes('silah') || normText.includes('o2') || normText.includes('oksijen') || normText.includes('weapon')) return 'Silah & O₂';
  if (normText.includes('ust motor') || normText.includes('upper')) return 'Üst Motor';
  if (normText.includes('alt motor') || normText.includes('lower')) return 'Alt Motor';
  return null;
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
): void {
  const speaker = actors.find((a) => a.id === speakerId);
  let debateJumpIns = 0;

  for (const bot of actors) {
    if (!bot.isBot || !bot.alive || bot.id === speakerId) continue;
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
          speaker
        ) {
          brain.suspicion[speakerId] = (brain.suspicion[speakerId] ?? 0) + 42;
          debateJumpIns += 1;
          queueBotReply(
            brain,
            simTime,
            `Bir dakika! ${speaker.name} yalan söylüyor, onu az önce ${speakerSight.roomName} tarafında gördüm!`,
            2.1 + Math.random() * 1.4,
          );
          continue;
        }
        if (
          speakerSight &&
          simTime - speakerSight.at <= 18 &&
          speakerSight.roomName === claimedRoomName &&
          speaker &&
          Math.random() < 0.55
        ) {
          brain.suspicion[speakerId] = (brain.suspicion[speakerId] ?? 0) - 18;
          debateJumpIns += 1;
          queueBotReply(
            brain,
            simTime,
            `Doğruluyorum, ${speaker.name} gerçekten ${claimedRoomName} tarafındaydı.`,
            2.2 + Math.random() * 1.4,
          );
          continue;
        }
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
      const line =
        claimKind === 'kill_saw' && bot.team === 'crew'
          ? pickOne([
              `NE?! Ben kimseyi öldürmedim ${speaker?.name ?? ''}! Kesin Şekil Değiştiren benim kılığıma girdi!`,
              `Yeminle ben değildim! Ben ${brain.lastRoomName} odasındaydım, ${speaker?.name ?? 'sen'} Şekil Değiştiren'i gördün!`,
              `Durun hemen atmayın! Ben masumum, ${speaker?.name ?? 'biri'} bana iftira atıyor ya da kılığıma girildi!`,
            ])
          : buildDefenseLine(bot, brain, speaker, actors, defKind);
      queueBotReply(brain, simTime, line, 1.4 + Math.random() * 1.2);
      continue;
    }

    // Another innocent bot who cleared the accused target jumps in to vouch!
    if (
      allowReplies &&
      targetId &&
      bot.team === 'crew' &&
      (claimKind === 'kill_saw' || claimKind === 'accuse' || claimKind === 'vent_saw') &&
      brain.clearedIds.has(targetId) &&
      debateJumpIns < 1
    ) {
      const tActor = actors.find((a) => a.id === targetId);
      if (tActor) {
        debateJumpIns += 1;
        queueBotReply(
          brain,
          simTime,
          claimKind === 'kill_saw'
            ? `Bekleyin! ${formatColorName(tActor)} Revir'de tarama yaptı, temiz! Şekil Değiştiren onun kılığına girmiş olabilir!`
            : `Hayır durun, ${formatColorName(tActor)} Revir'de tarama yaptı, kesin temiz!`,
          2.2 + Math.random() * 1.4,
        );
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
      if (tActor && claimKind === 'kill_saw' && bot.team === 'crew') {
        debateJumpIns += 1;
        const sight = brain.sightings.get(targetId);
        queueBotReply(
          brain,
          simTime,
          sight
            ? `${speaker?.name ?? 'Sen'} haklı olabilir, ben de ${tActor.name}'i ${sight.roomName} yakınında gördüm — oyum ona!`
            : pickOne([
                `Eğer gözünle gördüysen ${speaker?.name ?? ''}, oyum ${tActor.name} yönünde! Yanlış çıkarsa sonraki tur sana bakarız.`,
                `Tamam ${speaker?.name ?? 'kaptan'}, net tanıklık varsa ${formatColorName(tActor)} atılsın!`,
                `Şekil Değiştiren ihtimalini unutmayalım ama şu an en güçlü kanıt ${tActor.name} aleyhine.`,
              ]),
          2.6 + Math.random() * 1.6,
        );
      } else if (tActor && (brain.suspicion[targetId] ?? 0) >= 26 && Math.random() < 0.5) {
        debateJumpIns += 1;
        queueBotReply(
          brain,
          simTime,
          pickOne([
            `Katılıyorum, ${tActor.name} bana da çok garip gelmişti!`,
            `Evet, ${formatColorName(tActor)} az önce benim yanımdan da şüpheli geçti.`,
            `${speaker?.name ?? 'Haklı'} bence doğru söylüyor, oyum ${tActor.name} yönünde.`,
          ]),
          2.6 + Math.random() * 1.6,
        );
      }
    }

    if (bot.team === 'impostor') {
      // Impostor bots pile onto accused crewmates to survive!
      if (targetId && (claimKind === 'kill_saw' || claimKind === 'accuse' || claimKind === 'vent_saw')) {
        const target = actors.find((a) => a.id === targetId);
        if (target && target.team === 'crew') {
          brain.suspicion[targetId] =
            (brain.suspicion[targetId] ?? 0) + (claimKind === 'kill_saw' ? 48 : 30);
        }
      }
      continue;
    }

    const isHumanSpeaker = Boolean(speaker && !speaker.isBot);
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
      if (claimKind === 'kill_saw') {
        // Eyewitness murder claim carries massive weight so bots really think & vote on it!
        brain.suspicion[targetId] = (brain.suspicion[targetId] ?? 0) + 68 * trustMultiplier;
      } else if (claimKind === 'vent_saw') {
        brain.suspicion[targetId] = (brain.suspicion[targetId] ?? 0) + 42 * trustMultiplier;
      } else if (claimKind === 'accuse') {
        brain.suspicion[targetId] = (brain.suspicion[targetId] ?? 0) + 30 * trustMultiplier;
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

/** Deep Turkish NLP free-text chat analyzer: parses eyewitness kills, vents, shapeshifter warnings,
 *  accusations, negated vouches, room alibis, skip suggestions, self-defense, and questions so bots
 *  genuinely reason and vote according to EVERY message the player writes! */
export function parseFreeChatForBots(
  brains: Map<string, BotBrain>,
  actors: AmongActor[],
  speakerId: string,
  rawText: string,
  simTime = 0,
  allowReplies = true,
  isBotSpeaker = false,
): void {
  const norm = normalizeTurkish(rawText);
  if (!norm) return;
  const speaker = actors.find((a) => a.id === speakerId);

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
  const isQuestion = questionPhrases.some((w) => norm.includes(w)) || rawText.includes('?');
  const mentionedRoom = detectMentionedRoom(norm);

  // Negation guard: "mavi katil değil" / "kırmızıya oy vermeyin" -> treat as VOUCH, never accuse!
  const isNegatedGuilt =
    norm.includes('katil degil') ||
    norm.includes('sahtekar degil') ||
    norm.includes('o degil') ||
    norm.includes('atmayin') ||
    norm.includes('oy vermeyin');

  // 1. Speaker states their own alibi room ("Ben Elektrik odasındaydım" / "Güvenlikteydim")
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
    );
  }

  // 2. Shapeshifter warning ("iki tane sarı gördüm" / "şekil değiştiren var") -> bots soften blind votes!
  if (isShapeshift && !isBotSpeaker) {
    let reacted = 0;
    for (const bot of actors) {
      if (!bot.isBot || !bot.alive || bot.id === speakerId) continue;
      const brain = brains.get(bot.id);
      if (!brain) continue;
      if (bot.team === 'crew') {
        for (const key of Object.keys(brain.suspicion)) {
          if ((brain.suspicion[key] ?? 0) > 20 && (brain.suspicion[key] ?? 0) < 85) {
            brain.suspicion[key] *= 0.72;
          }
        }
        if (allowReplies && reacted < 1) {
          reacted += 1;
          queueBotReply(
            brain,
            simTime,
            pickOne([
              `Şekil Değiştiren varsa çok dikkatli olalım! Herkes hangi odadaydı tek tek yazsın.`,
              `İyi uyardın ${speaker?.name ?? ''}, kılık değiştirip tuzak kurmuş olabilirler!`,
            ]),
            2.0 + Math.random() * 1.2,
          );
        }
      }
    }
  }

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

    matchedAnyActor = true;
    const canReplyHere = allowReplies && (!isBotSpeaker || isKillSaw || isAccuse || isVent);

    if (isVouch || isNegatedGuilt) {
      applyClaimToBotBrains(
        brains,
        actors,
        speakerId,
        'vouch',
        a.id,
        simTime,
        !isBotSpeaker && allowReplies,
      );
    } else if (isKillSaw) {
      applyClaimToBotBrains(brains, actors, speakerId, 'kill_saw', a.id, simTime, canReplyHere);
    } else if (isVent) {
      applyClaimToBotBrains(brains, actors, speakerId, 'vent_saw', a.id, simTime, canReplyHere);
    } else if (isAccuse) {
      applyClaimToBotBrains(brains, actors, speakerId, 'accuse', a.id, simTime, canReplyHere);
    } else if (!isBotSpeaker && allowReplies && a.isBot) {
      const brain = brains.get(a.id);
      if (brain) {
        // Player named a specific bot with a room or question -> bot responds with alibi/context!
        const line = mentionedRoom
          ? `Doğru, ${mentionedRoom} civarından geçtim ama görevimi yapıyordum ${speaker?.name ?? ''}.`
          : buildDefenseLine(a, brain, speaker, actors, isQuestion ? 'question' : 'question');
        queueBotReply(brain, simTime, line, 1.5 + Math.random() * 1.2);
      }
    }
  }

  // 4. Human self-defense ("Ben yapmadım, görevdeydim!") -> softens mild suspicions on unsure bots
  if (!isBotSpeaker && isSelfDefense && !matchedAnyActor) {
    let answered = 0;
    for (const bot of actors) {
      if (!bot.isBot || !bot.alive || bot.id === speakerId) continue;
      const brain = brains.get(bot.id);
      if (!brain) continue;
      if (!brain.sawKillTargetIds.has(speakerId)) {
        brain.suspicion[speakerId] = Math.max(0, (brain.suspicion[speakerId] ?? 0) - 14);
        if (allowReplies && answered < 1 && (brain.suspicion[speakerId] ?? 0) >= 10) {
          answered += 1;
          queueBotReply(
            brain,
            simTime,
            pickOne([
              `Tamam ${speaker?.name ?? ''}, şimdilik sana şans veriyorum ama sonraki tur seni izleyeceğim.`,
              `Peki hangi odada hangi görevi yaptın ${speaker?.name ?? ''}?`,
            ]),
            2.0 + Math.random() * 1.2,
          );
        }
      } else if (allowReplies && answered < 1) {
        answered += 1;
        queueBotReply(
          brain,
          simTime,
          `Yalan söyleme ${speaker?.name ?? ''}, seni kendi gözlerimle gördüm!`,
          1.6 + Math.random() * 0.9,
        );
      }
    }
    return;
  }

  // 5. Human suggests skipping ("skip atlayalım, kanıt yok") -> biases undecided bots toward skip!
  if (!isBotSpeaker && isSkip && !matchedAnyActor) {
    let replied = 0;
    for (const bot of actors) {
      if (!bot.isBot || !bot.alive || bot.id === speakerId) continue;
      const brain = brains.get(bot.id);
      if (!brain) continue;
      if (brain.sawKillTargetIds.size === 0 && brain.sawVentTargetIds.size === 0) {
        for (const k of Object.keys(brain.suspicion)) {
          brain.suspicion[k] = Math.max(0, (brain.suspicion[k] ?? 0) - 12);
        }
        if (allowReplies && replied < 1) {
          replied += 1;
          queueBotReply(
            brain,
            simTime,
            pickOne([
              'Katılıyorum, net kanıt yok — bu tur atlayıp ikili dolaşalım.',
              'Bence de skip en mantıklısı, boşuna masum kaybetmeyelim.',
              'Tamam atlayalım ama herkes gözünü açık tutsun.',
            ]),
            1.8 + Math.random() * 1.2,
          );
        }
      }
    }
    return;
  }

  // 6. General question or free chat from human without naming a specific player -> 1–2 bots respond!
  if (!isBotSpeaker && allowReplies && !matchedAnyActor) {
    const aliveBots = actors.filter((a) => a.isBot && a.alive && a.id !== speakerId);
    const responderCount = isQuestion ? 2 : 1;
    const picked = aliveBots.sort(() => Math.random() - 0.5).slice(0, responderCount);
    picked.forEach((bot, idx) => {
      const brain = brains.get(bot.id);
      if (!brain) return;
      const reply = buildDefenseLine(bot, brain, speaker, actors, 'question');
      queueBotReply(brain, simTime, reply, 1.8 + idx * 2.2 + Math.random() * 1.0);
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

  // 1. Living Crewmates prioritize active sabotages!
  if (bot.team === 'crew' && sabotage && bot.alive) {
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

  // 3. Natural Between-Task Ship Habits for Living Crewmates (Cameras, Admin Radar, Buddy System, Patrol)
  // Skip habits in the first 4 seconds of match start so everyone leaves Cafeteria briskly!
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

    if ((brain.personality === 'anxious' || roll < 0.62)) {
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

    // Scenic room patrol
    const randRoom = ROOMS[Math.floor(Math.random() * ROOMS.length)];
    brain.habitMode = 'patrol';
    brain.goalX = randRoom.rect.x + randRoom.rect.w * (0.3 + Math.random() * 0.4);
    brain.goalY = randRoom.rect.y + randRoom.rect.h * (0.3 + Math.random() * 0.4);
    brain.path = findWaypointPath(bot.x, bot.y, brain.goalX, brain.goalY);
    return;
  }

  // 4. Crewmates & Ghosts head to their next uncompleted task; Impostors fake tasks convincingly
  const remaining = bot.tasks.filter((t) => !t.completed);
  if (remaining.length > 0) {
    // Prefer a task in a DIFFERENT room first on match start so bots fan out immediately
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

  // 5. Fallback patrol once all tasks are done (or check cameras/admin)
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

  const lightsOut = sabotage?.kind === 'lights';
  const visionDist = bot.team === 'impostor' ? 375 : lightsOut ? 170 : 325;

  // 1. Periodic eyewitness observation (direct vision + Security Cameras!) & body reporting
  if (bot.alive && simTime >= brain.nextObserveAt) {
    brain.nextObserveAt = simTime + 0.35;

    for (const other of actors) {
      if (other.id === bot.id || !other.alive || other.inVentId) continue;
      const directSee = hasLineOfSight(bot.x, bot.y, other.x, other.y, visionDist, lockedDoors);
      const camSee =
        !directSee &&
        bot.watchingCameras &&
        !lightsOut &&
        SECURITY_CAMERAS.some((cam) => Math.hypot(cam.x - other.x, cam.y - other.y) <= 225);

      if (directSee || camSee) {
        const seenId = other.disguise ? other.disguise.targetId : other.id;
        const seenName = other.disguise ? other.disguise.name : other.name;
        const seenColor = other.disguise ? other.disguise.colorId : other.colorId;
        brain.sightings.set(seenId, {
          targetId: seenId,
          displayName: seenName,
          displayColorId: seenColor,
          roomName: getRoomNameAt(other.x, other.y),
          viaCamera: camSee,
          at: simTime,
        });
      }
    }

    // Check for dead bodies in sight
    if (brain.pendingReportAt === null && bot.team === 'crew') {
      for (const body of bodies) {
        if (hasLineOfSight(bot.x, bot.y, body.x, body.y, Math.min(240, visionDist), lockedDoors)) {
          if (bot.watchingCameras) dispatch(bot.id, { type: 'set_cameras', active: false });
          // Anyone actually VISIBLE fleeing near the body gets suspicion under their DISGUISED identity!
          for (const other of actors) {
            if (other.id === bot.id || !other.alive || other.inVentId) continue;
            if (
              Math.hypot(other.x - body.x, other.y - body.y) < 265 &&
              hasLineOfSight(bot.x, bot.y, other.x, other.y, visionDist, lockedDoors)
            ) {
              const seenId = other.disguise ? other.disguise.targetId : other.id;
              if (seenId !== bot.id && seenId !== body.victimId) {
                brain.suspicion[seenId] = (brain.suspicion[seenId] ?? 0) + 36;
              }
            }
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

  // 2. Impostor tactical decisions (Shapeshift, Sabotage, Opportunistic Kill, Vent Escape, Occasional Self-Report)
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

    // Shapeshifter disguises when alone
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
          a.team === 'crew' &&
          hasLineOfSight(a.x, a.y, bot.x, bot.y, 330, lockedDoors),
      );
      if (witnesses.length === 0) {
        const crewTargets = actors.filter((a) => a.alive && a.team === 'crew');
        if (crewTargets.length > 0) {
          const pick = crewTargets[Math.floor(Math.random() * crewTargets.length)];
          dispatch(bot.id, { type: 'shapeshift', targetId: pick.id });
        }
      }
    }

    // Trigger sabotage strategically
    if (!sabotage && sabotageCooldownLeft <= 0 && simTime >= brain.nextSabotageTryAt) {
      brain.nextSabotageTryAt = simTime + 25 + Math.random() * 20;
      const roll = Math.random();
      if (roll < 0.50) {
        dispatch(bot.id, { type: 'sabotage', kind: 'lights' });
      } else if (roll < 0.78) {
        dispatch(bot.id, { type: 'sabotage', kind: 'reactor' });
      } else {
        dispatch(bot.id, { type: 'sabotage', kind: 'o2' });
      }
    }

    // Opportunistic kill when target is isolated
    if (bot.killCooldown <= 0) {
      const victim = actors.find(
        (a) =>
          a.id !== bot.id &&
          a.alive &&
          a.team === 'crew' &&
          !a.inVentId &&
          Math.hypot(a.x - bot.x, a.y - bot.y) <= 96,
      );
      if (victim) {
        const nearbyCrewWitnesses = actors.filter(
          (w) =>
            w.id !== bot.id &&
            w.id !== victim.id &&
            w.alive &&
            w.team === 'crew' &&
            hasLineOfSight(w.x, w.y, victim.x, victim.y, lightsOut ? 170 : 320, lockedDoors),
        );
        if (nearbyCrewWitnesses.length === 0 || (bot.disguise && nearbyCrewWitnesses.length <= 1)) {
          dispatch(bot.id, { type: 'kill', targetId: victim.id });
          // Occasional bold self-report if no witness & not disguised (~12%)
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

  // 3. Active Task Channeling (Crew waits 6–12s BEFORE completing task; Impostor fakes 5–9s!)
  if (brain.activeTaskId) {
    // Interrupt crew task immediately if critical sabotage triggers!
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
    // Finished realistic work duration -> NOW complete task (if crew)!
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

  // 4. Watching Security Cameras / Admin Radar pause
  if (bot.watchingCameras) {
    if (simTime >= brain.habitEndsAt || (sabotage && sabotage.deadlineAt !== null)) {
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

  // Dynamic target tracking for Buddy Follow / Impostor Stalking
  if (brain.habitMode === 'buddy' && brain.buddyTargetId) {
    const buddy = actors.find((a) => a.id === brain.buddyTargetId && a.alive && !a.inVentId);
    if (!buddy || simTime >= brain.habitEndsAt) {
      pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
    } else {
      const distB = Math.hypot(buddy.x - bot.x, buddy.y - bot.y);
      if (distB < 78) {
        // Comfortably near buddy — slow/idle naturally
        dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
        return;
      }
      if (Math.hypot(brain.goalX - buddy.x, brain.goalY - buddy.y) > 95) {
        brain.goalX = buddy.x;
        brain.goalY = buddy.y;
        brain.path = findWaypointPath(bot.x, bot.y, buddy.x, buddy.y);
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
      } else {
        dispatch(bot.id, { type: 'fix_sabotage_panel', panelId: brain.goalSabotagePanelId });
      }
      brain.goalSabotagePanelId = null;
      brain.waitUntil = simTime + 1.1;
      pickBotDestination(bot, brain, actors, sabotage, simTime, settings);
      dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
      return;
    }

    if (brain.habitMode === 'cameras' && bot.alive) {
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
      // START realistic task channeling duration BEFORE completing!
      const speedMul = getTaskSpeedFactor(settings);
      const ghostMul = bot.alive ? 1.0 : 1.55;
      const baseDur = bot.team === 'impostor' ? 5.2 + Math.random() * 4.0 : 6.2 + Math.random() * 5.8;
      const workSec = baseDur * speedMul * ghostMul;

      if (bot.team === 'crew') {
        const tObj = bot.tasks.find((t) => t.id === brain.goalTaskId);
        if (tObj?.kind === 'medbay_scan' && bot.alive) {
          dispatch(bot.id, { type: 'start_medbay_scan' });
        }
      }
      brain.activeTaskId = brain.goalTaskId;
      brain.goalTaskId = null;
      brain.taskWorkEndsAt = simTime + workSec;
      bot.workingTaskUntil = brain.taskWorkEndsAt;
      dispatch(bot.id, { type: 'move', vx: 0, vy: 0 });
      return;
    }

    // Patrol pause before moving on
    brain.waitUntil = simTime + 1.4 + Math.random() * 2.2;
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

  // Soft boids separation so living bots don't merge on top of each other (skip when stalking prey)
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

  // Smooth acceleration/steering interpolation
  brain.smoothVx += (desiredVx - brain.smoothVx) * 0.28;
  brain.smoothVy += (desiredVy - brain.smoothVy) * 0.28;
  dispatch(bot.id, { type: 'move', vx: brain.smoothVx, vy: brain.smoothVy });
}

export function stepMeetingBot(
  bot: AmongActor,
  brain: BotBrain,
  actors: AmongActor[],
  meeting: MeetingState,
  simTime: number,
  dispatch: (actorId: string, action: AmongClientAction) => void,
  canSpeakNow = true,
): void {
  if (!bot.alive || meeting.voteRevealEndsAt !== null) return;

  // 1. Opening natural Turkish eyewitness / personality statement (respecting global readable pacing!)
  if (canSpeakNow && !brain.meetingSpoke && simTime >= brain.meetingSpeakAt) {
    brain.meetingSpoke = true;
    const aliveOthers = actors.filter((a) => a.alive && a.id !== bot.id);
    let line = '';

    if (bot.team === 'crew') {
      const killRep = brain.killReports[brain.killReports.length - 1];
      const ventRep = brain.ventReports[brain.ventReports.length - 1];
      const clearedId = Array.from(brain.clearedIds).find((id) =>
        aliveOthers.some((a) => a.id === id),
      );

      if (killRep) {
        const colName = COLOR_BY_ID[killRep.seenColorId]?.name ?? killRep.seenColorId;
        const label = `${killRep.seenName} (${colName})`;
        if (killRep.sawSelfDisguise) {
          line = pickOne([
            `DİKKAT! Biri BENİM (${label}) kılığıma girip gözümün önünde cinayet işledi! Kesin Şekil Değiştiren var!`,
            `Herkes dursun! Benim (${label}) kılığımda birini öldüreni gördüm! Şekil Değiştiren beni taklit etti!`,
          ]);
        } else if (killRep.sawVictimDisguise || !aliveOthers.some((a) => a.id === killRep.seenId)) {
          line = pickOne([
            `DİKKAT! ${label} kılığında biri gözümün önünde cinayet işledi! Kesin Şekil Değiştiren var!`,
            `Çok garip! ${label} gibi görünen biri cinayet işledi, kesin Şekil Değiştiren!`,
          ]);
        } else {
          line = pickOne([
            `ACİL! ${label} gözümün önünde cinayet işledi, kesin Sahtekâr!`,
            `Ben kendi gözümle gördüm! ${label} öldürdü, hemen oylayalım!`,
            `${label} tam önümde cinayet işledi! Hiç tartışmaya gerek yok, direkt atın!`,
          ]);
        }
      } else if (ventRep) {
        const colName = COLOR_BY_ID[ventRep.seenColorId]?.name ?? ventRep.seenColorId;
        const label = `${ventRep.seenName} (${colName})`;
        if (ventRep.sawSelfDisguise) {
          line = pickOne([
            `DİKKAT! Biri BENİM (${label}) kılığımda havalandırmadan çıktı! Şekil Değiştiren var!`,
            `Benim (${label}) görünümümde havalandırmaya giren biri oldu, Şekil Değiştiren olabilir!`,
          ]);
        } else {
          line = pickOne([
            `${label} havalandırmadan çıkarken gördüm! Mühendis değilse oylayalım.`,
            `Dikkat! ${label} az önce menfeze atladı, Mühendis misin ${ventRep.seenName}?`,
            `${label} havalandırmadan çıktı, açıklama yapmazsa ona oy veriyorum!`,
          ]);
        }
      } else {
        let topSusId = '';
        let topScore = brain.personality === 'aggressive' ? 20 : 25;
        for (const other of aliveOthers) {
          const sc = brain.suspicion[other.id] ?? 0;
          if (sc > topScore) {
            topScore = sc;
            topSusId = other.id;
          }
        }
        if (topSusId) {
          const s = aliveOthers.find((a) => a.id === topSusId)!;
          const sight = brain.sightings.get(topSusId);
          line = sight
            ? pickOne([
                `${formatColorName(s)} en son ${sight.roomName} civarındaydı${sight.viaCamera ? ' (kameradan gördüm)' : ''}, hareketleri çok şüpheli!`,
                `${formatColorName(s)} ${sight.roomName} tarafında garip davranıyordu, bir açıklama yapsın.`,
                `Ben ${formatColorName(s)} kişisinden şüpheleniyorum, ${sight.roomName} yakınındaydı.`,
              ])
            : pickOne([
                `Bence ${formatColorName(s)} en şüpheli kişi, ona oy veriyorum.`,
                `${formatColorName(s)} pek güven vermiyor, açıklama yapsa iyi olur.`,
                `Şu an en çok ${formatColorName(s)} dikkatimi çekiyor.`,
              ]);
        } else if (clearedId && Math.random() < 0.65) {
          const cl = aliveOthers.find((a) => a.id === clearedId)!;
          line = pickOne([
            `${formatColorName(cl)} Revir'de tarama yaptı, o kesin temiz.`,
            `${formatColorName(cl)} benim yanımda tarandı, ona güvenebilirsiniz.`,
            `${formatColorName(cl)} masum, ona oy vermeyelim.`,
          ]);
        } else {
          const recentSight = Array.from(brain.sightings.values())
            .filter((s) => aliveOthers.some((a) => a.id === s.targetId))
            .sort((a, b) => b.at - a.at)[0];
          if (recentSight?.viaCamera) {
            line = pickOne([
              `Güvenlik kameralarından izledim, ${recentSight.displayName} en son ${recentSight.roomName} bölgesinden geçti.`,
              `Kameradaydım: ${recentSight.displayName}'i ${recentSight.roomName} koridorunda gördüm.`,
            ]);
          } else if (recentSight) {
            line = pickOne([
              `Ben ${brain.lastRoomName} odasındaydım, ${recentSight.displayName}'i ${recentSight.roomName} tarafında gördüm.`,
              `${brain.lastRoomName} civarından geliyorum, ${recentSight.displayName} ${recentSight.roomName} bölgesindeydi.`,
              `En son ${brain.lastRoomName} odasında görev yaptım, ${recentSight.displayName}'e ${recentSight.roomName} yakınında rastladım.`,
              meeting.bodyRoomName
                ? `Ceset ${meeting.bodyRoomName} odasındaymış — ben ${brain.lastRoomName} tarafındaydım, ${recentSight.displayName} ise ${recentSight.roomName} yakınındaydı.`
                : `${brain.lastRoomName} odasındaydım, ${recentSight.displayName} de yakındaydı.`,
            ]);
          } else if (brain.personality === 'anxious') {
            line = pickOne([
              `Eyvah, ben ${brain.lastRoomName} odasındaydım ve kimseyi görmedim! Herkes konumunu yazsın!`,
              `Çok gerginim, ${brain.lastRoomName} tarafında tek başımaydım. Kim nerdeydi?`,
            ]);
          } else if (brain.personality === 'detective') {
            line = pickOne([
              meeting.bodyRoomName
                ? `Ceset ${meeting.bodyRoomName} bölgesinde bulunmuş. Ben ${brain.lastRoomName} odasındaydım, herkes alibisini söylesin.`
                : `Ben ${brain.lastRoomName} odasındaydım. Şüpheli gören varsa hemen yazsın.`,
              `Rastgele oy atmayalım; ben ${brain.lastRoomName} odasındaydım, net bilgisi olan konuşsun.`,
            ]);
          } else {
            line = pickOne([
              `Ben ${brain.lastRoomName} odasında görev yapıyordum, şüpheli birini görmedim.`,
              `${brain.lastRoomName} bölgesindeydim, etraf sakindi.`,
              `Görevlerle uğraşıyordum, ${brain.lastRoomName} odasından yeni çıktım.`,
              `Henüz kesin bir kanıt yok, ben ${brain.lastRoomName} odasındaydım.`,
            ]);
          }
        }
      }
    } else {
      // Impostor bot bluffs smoothly!
      const innocentTargets = aliveOthers.filter((a) => a.team === 'crew');
      const susCrew = innocentTargets.sort(
        (a, b) => (brain.suspicion[b.id] ?? 0) - (brain.suspicion[a.id] ?? 0),
      )[0];
      if (susCrew && Math.random() < 0.56) {
        line = pickOne([
          `Ben ${brain.lastRoomName} tarafındaydım. ${formatColorName(susCrew)} az önce koridordan hızla uzaklaştı, bence o şüpheli!`,
          `${formatColorName(susCrew)} bana çok garip geldi, ${brain.lastRoomName} yakınından koşarak geçti.`,
          `Ben görev yapıyordum ama ${formatColorName(susCrew)} pek masum görünmüyor.`,
          `Dikkatimi çekti, ${formatColorName(susCrew)} görev yapmıyor gibi dolaşıyordu.`,
        ]);
      } else {
        line = pickOne([
          `Ben ${brain.lastRoomName} odasında görevle uğraşıyordum, kesin kanıt yoksa atlayalım.`,
          `Kimseyi suçlamayalım, ${brain.lastRoomName} tarafında her şey normaldi.`,
          `Bence bilgi yetersiz, bu tur atlayıp görevlere devam edelim.`,
          `Ben ${brain.lastRoomName} odasındaydım, pek kimseyi görmedim.`,
        ]);
      }
    }

    if (line) {
      dispatch(bot.id, { type: 'meeting_chat', text: line });
    }
  }

  // 1.5. Deliver queued defensive / debate replies (also respecting readable chat cadence)!
  if (canSpeakNow && brain.pendingReplies.length > 0 && simTime - brain.lastReplyAt >= 1.5) {
    const dueIdx = brain.pendingReplies.findIndex((r) => simTime >= r.speakAt);
    if (dueIdx >= 0) {
      const [reply] = brain.pendingReplies.splice(dueIdx, 1);
      brain.lastReplyAt = simTime;
      dispatch(bot.id, { type: 'meeting_chat', text: reply.text });
    }
  }

  // 2. Cast vote once voting opens
  if (
    !brain.meetingVoted &&
    simTime >= meeting.discussionEndsAt &&
    simTime >= brain.meetingVoteAt &&
    !meeting.votes[bot.id]
  ) {
    brain.meetingVoted = true;
    const aliveOthers = actors.filter((a) => a.alive && a.id !== bot.id);

    let bestTarget = 'skip';
    let bestScore =
      bot.team === 'impostor'
        ? 12
        : brain.personality === 'aggressive' || brain.personality === 'anxious'
          ? 21
          : brain.personality === 'calm'
            ? 30
            : 25;

    for (const candidate of aliveOthers) {
      if (bot.team === 'impostor' && candidate.team === 'impostor') continue;
      const score = (brain.suspicion[candidate.id] ?? 0) + (Math.random() * 8 - 4);
      if (score > bestScore) {
        bestScore = score;
        bestTarget = candidate.id;
      }
    }

    dispatch(bot.id, { type: 'cast_vote', targetId: bestTarget });
  }
}
