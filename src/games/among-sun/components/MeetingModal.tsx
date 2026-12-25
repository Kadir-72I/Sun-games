import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Info,
  Megaphone,
  MessageSquare,
  Radio,
  Stamp,
  X,
} from 'lucide-react';
import { amongAudio } from '../audio';
import { COLOR_BY_ID } from '../constants';
import { ROOMS } from '../map';
import { drawAstronautPortrait } from '../renderer';
import type { PublicAmongView, RoomId } from '../types';

interface MeetingModalProps {
  view: PublicAmongView;
  onChat: (text: string) => void;
  onQuickClaim: (
    claimKind: 'kill_saw' | 'accuse' | 'vent_saw' | 'vouch' | 'alibi',
    targetId?: string,
    roomId?: RoomId,
  ) => void;
  onVote: (targetId: string) => void;
}

function formatMatchTimestamp(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(safe / 60)).padStart(2, '0');
  const s = String(safe % 60).padStart(2, '0');
  return `${m}:${s}`;
}

const AstronautPortraitCanvas: React.FC<{
  colorId: string;
  hatId: string;
  skinId?: string;
  alive: boolean;
  size?: number;
}> = React.memo(({ colorId, hatId, skinId, alive, size = 44 }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = size * dpr;
    c.height = size * dpr;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawAstronautPortrait(ctx, size, colorId, hatId, alive, 0, skinId);
    ctx.restore();
  }, [colorId, hatId, skinId, alive, size]);

  return (
    <canvas
      ref={ref}
      style={{ width: size, height: size }}
      className="block shrink-0"
    />
  );
});

export const MeetingModal: React.FC<MeetingModalProps> = ({
  view,
  onChat,
  onQuickClaim,
  onVote,
}) => {
  const meeting = view.meeting;
  const [draft, setDraft] = useState('');
  const [selectedVote, setSelectedVote] = useState<string | null>(null);
  const [claimTargetId, setClaimTargetId] = useState<string>('');
  const [claimRoomId, setClaimRoomId] = useState<RoomId>('cafeteria');
  const chatRef = useRef<HTMLDivElement>(null);
  const lastPoppedCountRef = useRef(0);
  const verdictSoundPlayedRef = useRef(false);

  const me = view.actors.find((a) => a.id === view.myId);
  const actorById = useMemo(() => {
    const map = new Map<string, (typeof view.actors)[number]>();
    for (const a of view.actors) map.set(a.id, a);
    return map;
  }, [view.actors]);

  const isRevealPhase = Boolean(meeting && meeting.voteRevealEndsAt !== null);
  const canVote =
    Boolean(meeting) &&
    !isRevealPhase &&
    !view.isSpectator &&
    Boolean(me?.alive) &&
    view.simTime >= (meeting?.discussionEndsAt ?? Infinity) &&
    !meeting?.votes[view.myId];

  const aliveOthers = useMemo(
    () => view.actors.filter((a) => a.alive && a.id !== view.myId),
    [view.actors, view.myId],
  );

  useEffect(() => {
    if ((!claimTargetId || !aliveOthers.some((o) => o.id === claimTargetId)) && aliveOthers.length > 0) {
      setClaimTargetId(aliveOthers[0].id);
    }
  }, [aliveOthers, claimTargetId]);

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [meeting?.chat.length]);

  // Sequential vote tally: order all votes so they stamp in 1-by-1
  const orderedVoteEntries = useMemo(() => {
    if (!meeting) return [];
    const list: { voter: (typeof view.actors)[number]; targetId: string }[] = [];
    for (const [voterId, targetId] of Object.entries(meeting.votes)) {
      const voter = view.actors.find((a) => a.id === voterId);
      if (voter) list.push({ voter, targetId });
    }
    return list;
  }, [meeting, view.actors]);

  const revealElapsed =
    isRevealPhase && meeting?.voteRevealStartedAt !== null
      ? Math.max(0, view.simTime - (meeting?.voteRevealStartedAt ?? view.simTime))
      : 0;

  const visibleVoteCount = isRevealPhase
    ? Math.min(orderedVoteEntries.length, Math.floor(revealElapsed / 0.28) + 1)
    : 0;

  const allVotesLanded =
    isRevealPhase &&
    (orderedVoteEntries.length === 0 ||
      (visibleVoteCount >= orderedVoteEntries.length &&
        revealElapsed >= orderedVoteEntries.length * 0.28 + 0.35));

  const tallySummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of orderedVoteEntries) {
      counts.set(entry.targetId, (counts.get(entry.targetId) ?? 0) + 1);
    }
    let topId: string | null = null;
    let topCount = 0;
    let tied = false;
    for (const [id, cnt] of counts.entries()) {
      if (cnt > topCount) {
        topCount = cnt;
        topId = id;
        tied = false;
      } else if (cnt === topCount) {
        tied = true;
      }
    }
    const ejectedActor =
      topId && topId !== 'skip' && !tied && topCount > 0
        ? view.actors.find((a) => a.id === topId) ?? null
        : null;
    return { counts, topId, topCount, tied, ejectedActor };
  }, [orderedVoteEntries, view.actors]);

  useEffect(() => {
    if (!isRevealPhase) {
      lastPoppedCountRef.current = 0;
      verdictSoundPlayedRef.current = false;
      return;
    }
    if (visibleVoteCount > lastPoppedCountRef.current) {
      amongAudio.playVotePop(visibleVoteCount);
      lastPoppedCountRef.current = visibleVoteCount;
    }
    if (allVotesLanded && !verdictSoundPlayedRef.current) {
      verdictSoundPlayedRef.current = true;
      amongAudio.playVoteVerdict(Boolean(tallySummary.ejectedActor));
    }
  }, [isRevealPhase, visibleVoteCount, allVotesLanded, tallySummary.ejectedActor]);

  const visibleVotesByTarget = useMemo(() => {
    const map = new Map<string, (typeof view.actors)[number][]>();
    const slice = orderedVoteEntries.slice(0, visibleVoteCount);
    for (const item of slice) {
      const arr = map.get(item.targetId) ?? [];
      arr.push(item.voter);
      map.set(item.targetId, arr);
    }
    return map;
  }, [orderedVoteEntries, visibleVoteCount]);

  const activeSpeakerIds = useMemo(() => {
    const set = new Set<string>();
    if (!meeting) return set;
    const recent = meeting.chat.slice(-4);
    for (const m of recent) {
      if (m.fromId !== 'system' && view.simTime - m.ts <= 3.4) {
        set.add(m.fromId);
      }
    }
    return set;
  }, [meeting, view.simTime]);

  if (!meeting) return null;

  const discussionLeft = Math.max(0, Math.ceil(meeting.discussionEndsAt - view.simTime));
  const votingLeft = Math.max(0, Math.ceil(meeting.votingEndsAt - view.simTime));
  const revealLeft =
    meeting.voteRevealEndsAt !== null
      ? Math.max(0, Math.ceil(meeting.voteRevealEndsAt - view.simTime))
      : 0;
  const myVote = meeting.votes[view.myId];
  const skipVoters = visibleVotesByTarget.get('skip') ?? [];
  const totalAliveCount = view.actors.filter((a) => a.alive).length;
  const votedCount = Object.keys(meeting.votes).length;

  // Circular SVG progress ring for top-right timer pill
  const timerLabel = isRevealPhase
    ? 'AÇILIYOR'
    : discussionLeft > 0
      ? 'TARTIŞMA'
      : 'OYLAMA';
  const timerValue = isRevealPhase ? revealLeft : discussionLeft > 0 ? discussionLeft : votingLeft;
  const timerMax = isRevealPhase
    ? 3
    : discussionLeft > 0
      ? Math.max(1, view.settings.discussionSec)
      : Math.max(1, view.settings.votingSec);
  const timerRatio = Math.max(0, Math.min(1, timerValue / timerMax));
  const timerUrgent = !isRevealPhase && discussionLeft <= 0 && votingLeft <= 10;
  const ringR = 8.5;
  const ringCirc = 2 * Math.PI * ringR;
  const ringStroke = timerUrgent
    ? '#ef4444'
    : discussionLeft > 0
      ? '#f59e0b'
      : '#22d3ee';

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    onChat(clean);
    setDraft('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050c]/88 p-2.5 sm:p-5 backdrop-blur-md">
      <div className="relative flex max-h-[93vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-400/22 bg-[#0B1220]/96 text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        {/* === TOP SPACE-STATION TABLET HEADER === */}
        <div className="grid grid-cols-1 items-center gap-2.5 border-b border-slate-400/14 bg-[#0E172A]/95 px-4 py-3 sm:px-6 md:grid-cols-3">
          {/* Left: Incident Pill + Room/Caller Context */}
          <div className="flex flex-col items-start gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 font-mono text-[11px] font-black tracking-wider ${
                  meeting.reason === 'body'
                    ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                    : 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                }`}
              >
                {meeting.reason === 'body' ? (
                  <Radio className="h-3.5 w-3.5 animate-pulse" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 animate-pulse" />
                )}
                {meeting.reason === 'body' ? 'CESET RAPORLANDI' : 'ACİL TOPLANTI'}
              </span>
              {meeting.reason === 'body' && meeting.victimColorId && (
                <span
                  className="rounded-md border border-white/25 px-1.5 py-0.5 font-mono text-[10px] font-black text-white"
                  style={{ backgroundColor: COLOR_BY_ID[meeting.victimColorId]?.body ?? '#ef4444' }}
                >
                  {meeting.victimName}
                </span>
              )}
            </div>
            <div className="truncate text-[11px] font-medium text-slate-400">
              {meeting.reason === 'body'
                ? `${meeting.bodyRoomName ?? 'Koridor'} • İhbar Eden: ${meeting.callerName}`
                : `Kafeterya • Çağıran: ${meeting.callerName}`}
            </div>
          </div>

          {/* Center: Title + Stage Sub-Badge */}
          <div className="flex flex-col items-start md:items-center text-left md:text-center">
            <h2 className="font-display text-base sm:text-xl font-black tracking-[0.06em] text-white">
              AMONG SUN — ACİL TOPLANTI
            </h2>
            <span className="mt-1 rounded-md border border-slate-400/16 bg-[#141F34] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-slate-300">
              {isRevealPhase
                ? allVotesLanded
                  ? 'KARAR KESİNLEŞTİ • HAVA KİLİDİ HAZIRLANIYOR'
                  : 'OYLAR TEK TEK AÇILIYOR'
                : discussionLeft > 0
                  ? 'TARTIŞMA AŞAMASI • DELİLLERİ PAYLAŞIN'
                  : 'KİMİN SAHTEKÂR OLDUĞUNU TARTIŞIN VE OY VERİN'}
            </span>
          </div>

          {/* Right: Circular SVG Progress-Ring Timer Pill */}
          <div className="flex items-center md:justify-end">
            <div
              className={`inline-flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 font-mono text-xs font-black tabular-nums transition ${
                timerUrgent
                  ? 'border-rose-500/80 bg-rose-950/50 text-rose-200 shadow-[0_0_20px_rgba(239,68,68,0.32)] animate-pulse'
                  : discussionLeft > 0 && !isRevealPhase
                    ? 'border-amber-400/65 bg-amber-950/30 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.2)]'
                    : 'border-cyan-400/70 bg-[#081524] text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.24)]'
              }`}
            >
              <svg viewBox="0 0 22 22" className="h-5 w-5 -rotate-90 shrink-0">
                <circle
                  cx="11"
                  cy="11"
                  r={ringR}
                  fill="none"
                  stroke="rgba(148,163,184,0.22)"
                  strokeWidth="2.5"
                />
                <circle
                  cx="11"
                  cy="11"
                  r={ringR}
                  fill="none"
                  stroke={ringStroke}
                  strokeWidth="2.5"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringCirc * (1 - timerRatio)}
                  strokeLinecap="round"
                />
              </svg>
              <span>
                {timerLabel}: {timerValue}s
              </span>
            </div>
          </div>
        </div>

        {/* === FINAL VERDICT BANNER (Shown once all sequential votes land) === */}
        {isRevealPhase && allVotesLanded && (
          <div
            className={`border-b px-4 py-2 text-center font-mono text-xs sm:text-sm font-black tracking-wider ${
              tallySummary.ejectedActor
                ? 'border-rose-500/50 bg-rose-950/70 text-rose-100'
                : 'border-cyan-400/35 bg-cyan-950/45 text-cyan-200'
            }`}
          >
            {tallySummary.ejectedActor
              ? `KARAR KESİNLEŞTİ: ${tallySummary.ejectedActor.name.toUpperCase()} (${tallySummary.topCount} OY) UZAYA FIRLATILIYOR!`
              : tallySummary.tied
                ? 'OYLAR EŞİT ÇIKTI — KİMSE FIRLATILMADI!'
                : 'ÇOĞUNLUK PAS GEÇTİ — KİMSE FIRLATILMADI!'}
          </div>
        )}

        {/* === MAIN 2-COLUMN TABLET BODY (~56% VOTING LEFT | ~44% CHAT RIGHT) === */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3.5 p-3.5 sm:p-4 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
          {/* LEFT PANEL: 2-COLUMN VOTING GRID + SKIP BAR */}
          <div className="flex min-h-0 flex-col rounded-xl border border-slate-400/14 bg-[#0E172A]/85 p-3 lg:col-span-7">
            <div className="grid flex-1 grid-cols-1 gap-2.5 overflow-y-auto pr-0.5 sm:grid-cols-2 content-start">
              {view.actors.map((a) => {
                const col = COLOR_BY_ID[a.colorId] ?? COLOR_BY_ID.red;
                const hasVoted = Boolean(meeting.votes[a.id]);
                const isSelected = selectedVote === a.id;
                const isCaller = meeting.callerId === a.id;
                const isSpeaking = activeSpeakerIds.has(a.id);
                const isTypingNow = meeting.typingActors.some((t) => t.id === a.id);
                const isImpostorAlly =
                  a.knownRole === 'impostor' || a.knownRole === 'shapeshifter';
                const votersForThis = visibleVotesByTarget.get(a.id) ?? [];
                const isVerdictEjected =
                  isRevealPhase && allVotesLanded && tallySummary.ejectedActor?.id === a.id;

                return (
                  <div
                    key={a.id}
                    onClick={() => {
                      if (canVote && a.alive && !isSelected) {
                        amongAudio.playClick();
                        setSelectedVote(a.id);
                      }
                    }}
                    className={`relative flex flex-col justify-between gap-2 rounded-xl border p-2.5 transition-all duration-200 ${
                      !a.alive
                        ? 'border-slate-700/50 bg-[#0B1220]/75 opacity-60'
                        : isVerdictEjected
                          ? 'border-rose-400 bg-rose-950/60 shadow-[0_0_24px_rgba(239,68,68,0.42)]'
                          : isSelected
                            ? 'border-cyan-400/80 bg-[#15253E] shadow-[0_0_18px_rgba(34,211,238,0.2)]'
                            : isRevealPhase && votersForThis.length > 0
                              ? 'border-rose-500/50 bg-rose-950/25'
                              : canVote
                                ? 'border-slate-400/18 bg-[#141F34]/95 hover:border-cyan-400/55 cursor-pointer'
                                : 'border-slate-400/16 bg-[#141F34]/95'
                    }`}
                  >
                    {isVerdictEjected && (
                      <div className="pointer-events-none absolute -right-1 -top-2 rotate-6 rounded-md border border-rose-300 bg-rose-600 px-2 py-0.5 font-mono text-[9px] font-black text-white shadow-lg">
                        ATILIYOR!
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {/* Real Canvas Astronaut Portrait */}
                        <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-400/15 bg-[#0A111F]">
                          <AstronautPortraitCanvas
                            colorId={a.colorId}
                            hatId={a.hatId}
                            skinId={a.skinId}
                            alive={a.alive}
                            size={44}
                          />
                          {!a.alive && (
                            <div className="absolute inset-0 flex items-center justify-center bg-rose-950/50">
                              <X className="h-6 w-6 text-rose-500 stroke-[3]" />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`truncate text-xs sm:text-[13px] font-extrabold ${
                                isImpostorAlly ? 'text-rose-400' : 'text-white'
                              }`}
                            >
                              {a.name}
                              {a.id === view.myId ? ' (Sen)' : ''}
                            </span>
                            {a.alive && hasVoted && !isRevealPhase && (
                              <span
                                title="Bu oyuncu oyunu kullandı"
                                className="inline-flex items-center rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-black text-emerald-300"
                              >
                                ✓ OYLADI
                              </span>
                            )}
                            {a.alive && !isRevealPhase && (isSpeaking || isTypingNow) && (
                              <span className="inline-flex items-center rounded-full bg-cyan-400/15 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300 animate-pulse">
                                {isTypingNow ? '✎' : '💬'}
                              </span>
                            )}
                          </div>

                          {/* Status Row: Dead / Interactive Vote Controls (ALWAYS available while canVote!) / Color */}
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {!a.alive ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-black text-rose-300">
                                × ÖLÜ
                              </span>
                            ) : canVote ? (
                              isSelected ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onVote(a.id);
                                      setSelectedVote(null);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-0.5 font-mono text-[10px] font-black text-[#03140b] hover:bg-emerald-400 cursor-pointer"
                                  >
                                    <Check className="h-3 w-3" /> Onayla
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedVote(null);
                                    }}
                                    className="rounded-md border border-rose-500/50 bg-rose-950/70 p-0.5 text-rose-300 hover:bg-rose-900 cursor-pointer"
                                    title="Vazgeç"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    amongAudio.playClick();
                                    setSelectedVote(a.id);
                                  }}
                                  className="rounded-md border border-cyan-400/60 bg-cyan-400/15 px-2.5 py-0.5 font-mono text-[10px] font-black text-cyan-200 transition hover:bg-cyan-400/25 hover:border-cyan-300 cursor-pointer"
                                >
                                  [ OYLA ]
                                </button>
                              )
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: col.body }}
                                />
                                {col.name}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right Corner Icon: Caller Megaphone / Interactive Vote Stamp Button / Reveal Count */}
                      <div className="flex shrink-0 items-center gap-1.5">
                        {isCaller && a.alive && !isRevealPhase && (
                          <span
                            title="Toplantıyı Çağıran"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-400/20 bg-[#0E172A] text-slate-300"
                          >
                            <Megaphone className="h-3.5 w-3.5" />
                          </span>
                        )}
                        {a.alive && canVote && (
                          <button
                            type="button"
                            title={isSelected ? `${a.name} için oyu onayla` : `${a.name} oyuncusuna oy ver`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isSelected) {
                                onVote(a.id);
                                setSelectedVote(null);
                              } else {
                                amongAudio.playClick();
                                setSelectedVote(a.id);
                              }
                            }}
                            className={`flex h-8 w-8 items-center justify-center rounded-full border transition active:scale-95 cursor-pointer ${
                              isSelected
                                ? 'border-emerald-400 bg-emerald-500 text-[#03140b] shadow-[0_0_14px_rgba(16,185,129,0.5)] hover:bg-emerald-400'
                                : 'border-cyan-400/55 bg-cyan-400/15 text-cyan-300 hover:border-cyan-300 hover:bg-cyan-400/25'
                            }`}
                          >
                            <Stamp className="h-4 w-4" />
                          </button>
                        )}
                        {isRevealPhase && votersForThis.length > 0 && (
                          <span className="rounded-lg border border-rose-500/60 bg-rose-500/25 px-2 py-0.5 font-mono text-xs font-black tabular-nums text-rose-100">
                            {votersForThis.length} OY
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Sequential Mini Astronaut Voter Stamps (Pop in 1 by 1!) */}
                    {isRevealPhase && votersForThis.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-400/15 pt-1.5">
                        {votersForThis.map((voter) => {
                          const vc = COLOR_BY_ID[voter.colorId] ?? COLOR_BY_ID.red;
                          return (
                            <span
                              key={voter.id}
                              title={`${voter.name} (${vc.name}) oy verdi`}
                              className="inline-flex items-center gap-1 rounded-full border border-white/35 py-0.5 pl-0.5 pr-2 text-[10px] font-black text-white shadow-sm animate-[bounce_0.35s_ease-out_1]"
                              style={{ backgroundColor: vc.body }}
                            >
                              <span className="overflow-hidden rounded-full bg-black/35">
                                <AstronautPortraitCanvas
                                  colorId={voter.colorId}
                                  hatId={voter.hatId}
                                  skinId={voter.skinId}
                                  alive={true}
                                  size={18}
                                />
                              </span>
                              {voter.name}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Full-Width Bottom PAS GEÇ (SKIP) Bar */}
            <div className="mt-3 rounded-xl border border-slate-400/18 bg-[#111A2E] p-2.5">
              <div className="flex items-center justify-between gap-2">
                {canVote ? (
                  <button
                    type="button"
                    onClick={() => {
                      onVote('skip');
                      setSelectedVote(null);
                    }}
                    className="flex flex-1 items-center justify-between rounded-lg border border-slate-400/25 bg-[#162238] px-4 py-2 font-mono text-xs font-black tracking-wider text-slate-100 transition hover:border-cyan-400/60 hover:bg-[#1b2b47] cursor-pointer"
                  >
                    <span className="mx-auto">PAS GEÇ (SKIP)</span>
                  </button>
                ) : (
                  <div className="flex flex-1 items-center justify-between px-2 font-mono text-xs">
                    <span className="font-bold text-slate-300">
                      {isRevealPhase
                        ? 'PAS GEÇ (SKIP)'
                        : myVote
                          ? `✓ Oyun kilitlendi: ${
                              myVote === 'skip'
                                ? 'PAS GEÇTİN'
                                : view.actors.find((a) => a.id === myVote)?.name ?? myVote
                            }`
                          : !me?.alive
                            ? 'Hayaletler oy kullanamaz'
                            : `Oylama ${discussionLeft}s sonra açılacak...`}
                    </span>
                    {isRevealPhase && (
                      <span className="font-black text-emerald-400 tabular-nums">
                        ✓ {skipVoters.length} Oy
                      </span>
                    )}
                  </div>
                )}
              </div>

              {isRevealPhase && skipVoters.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-400/12 pt-2">
                  {skipVoters.map((voter) => {
                    const vc = COLOR_BY_ID[voter.colorId] ?? COLOR_BY_ID.red;
                    return (
                      <span
                        key={voter.id}
                        title={`${voter.name} pas geçti`}
                        className="inline-flex items-center gap-1 rounded-full border border-white/35 py-0.5 pl-0.5 pr-2 text-[10px] font-black text-white shadow animate-[bounce_0.35s_ease-out_1]"
                        style={{ backgroundColor: vc.body }}
                      >
                        <span className="overflow-hidden rounded-full bg-black/35">
                          <AstronautPortraitCanvas
                            colorId={voter.colorId}
                            hatId={voter.hatId}
                            skinId={voter.skinId}
                            alive={true}
                            size={18}
                          />
                        </span>
                        {voter.name}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT PANEL: TARTIŞMA SOHBETİ + COMPACT SINGLE-ROW QUICK CLAIMS */}
          <div className="flex min-h-[320px] flex-col rounded-xl border border-slate-400/14 bg-[#0E172A]/85 p-3 lg:col-span-5">
            {/* Chat Panel Header */}
            <div className="mb-2.5 flex items-center justify-between border-b border-slate-400/12 pb-2">
              <div className="inline-flex items-center gap-2 font-mono text-xs font-black tracking-wider text-slate-200">
                <MessageSquare className="h-3.5 w-3.5 text-cyan-400" />
                TARTIŞMA SOHBETİ
              </div>
              {!me?.alive ? (
                <span className="rounded-md border border-purple-400/40 bg-purple-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-purple-200">
                  👻 HAYALET KANALI
                </span>
              ) : (
                <span className="rounded-md border border-slate-400/18 bg-[#141F34] px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-slate-300">
                  {meeting.chat.length} MESAJ
                </span>
              )}
            </div>

            {/* Scrollable Message Feed with Miniature Hatted Avatars + MM:SS Timestamps */}
            <div
              ref={chatRef}
              className="flex-1 space-y-2 overflow-y-auto pr-1 max-h-60 lg:max-h-none"
            >
              {meeting.chat.map((m) => {
                const col = COLOR_BY_ID[m.colorId];
                const senderActor = actorById.get(m.fromId);
                const isMine = m.fromId === view.myId;
                const timeText = formatMatchTimestamp(m.ts);

                if (m.fromId === 'system') {
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-[11px] font-semibold text-amber-200"
                    >
                      <span>{m.text}</span>
                      <span className="shrink-0 font-mono text-[10px] tabular-nums text-amber-300/70">
                        {timeText}
                      </span>
                    </div>
                  );
                }

                return (
                  <div key={m.id} className="flex items-start gap-2">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-400/20 bg-[#0A111F]">
                      <AstronautPortraitCanvas
                        colorId={m.colorId || senderActor?.colorId || 'cyan'}
                        hatId={senderActor?.hatId ?? 'none'}
                        skinId={senderActor?.skinId}
                        alive={!m.isGhost}
                        size={30}
                      />
                    </div>
                    <div
                      className={`min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                        m.isGhost
                          ? 'border-purple-400/30 bg-purple-950/30 text-purple-100 italic'
                          : isMine
                            ? 'border-cyan-400/30 bg-[#14253B] text-slate-100'
                            : 'border-slate-400/14 bg-[#141F34]/90 text-slate-100'
                      }`}
                    >
                      <div className="mb-0.5 flex items-center justify-between gap-2">
                        <span
                          className="truncate text-[11px] font-extrabold"
                          style={{ color: col?.body ?? '#38bdf8' }}
                        >
                          {m.isGhost ? '👻 ' : ''}
                          {m.fromName}
                          {col ? ` (${col.name})` : ''}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-500">
                          {timeText}
                        </span>
                      </div>
                      <div className="break-words text-slate-200">{m.text}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Bot Typing Indicator */}
            <div className="mt-1.5 flex h-5 items-center gap-2 px-0.5 text-[11px] text-cyan-300/90">
              {meeting.typingActors.length > 0 && !isRevealPhase ? (
                <>
                  <span className="inline-flex gap-0.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-bounce" />
                    <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-bounce [animation-delay:120ms]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-bounce [animation-delay:240ms]" />
                  </span>
                  <span className="truncate font-semibold">
                    {meeting.typingActors.map((t) => t.name).join(', ')} yazıyor...
                  </span>
                </>
              ) : (
                <span className="truncate text-[10px] text-slate-500">
                  Serbest yazabilirsin — botlar ifadelerini analiz ederek oy verir.
                </span>
              )}
            </div>

            {/* Compact Target/Room Selector + Single-Row Quick-Claim Pills */}
            {me?.alive && !view.isSpectator && !isRevealPhase && (
              <div className="mt-1.5 space-y-1.5 border-t border-slate-400/12 pt-2">
                <div className="flex items-center gap-1.5">
                  <select
                    value={claimTargetId}
                    onChange={(e) => setClaimTargetId(e.target.value)}
                    aria-label="Hedef oyuncu"
                    className="min-w-0 flex-1 rounded-lg border border-slate-400/20 bg-[#141F34] px-2 py-1 text-[11px] font-bold text-slate-100 focus:border-cyan-400 focus:outline-none"
                  >
                    {aliveOthers.map((o) => {
                      const oc = COLOR_BY_ID[o.colorId] ?? COLOR_BY_ID.red;
                      return (
                        <option key={o.id} value={o.id}>
                          Hedef: {o.name} ({oc.name})
                        </option>
                      );
                    })}
                  </select>
                  <select
                    value={claimRoomId}
                    onChange={(e) => setClaimRoomId(e.target.value as RoomId)}
                    aria-label="Alibi odası"
                    className="w-[125px] shrink-0 rounded-lg border border-slate-400/20 bg-[#141F34] px-2 py-1 text-[11px] font-bold text-slate-200 focus:border-cyan-400 focus:outline-none"
                  >
                    {ROOMS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Single-Row Compact Deduction Pills */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={!claimTargetId}
                    onClick={() => onQuickClaim('kill_saw', claimTargetId)}
                    className="rounded-full border border-rose-500/50 bg-rose-500/15 px-2.5 py-1 text-[10px] font-extrabold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-40 cursor-pointer"
                  >
                    🔪 Önümde Öldürdü
                  </button>
                  <button
                    type="button"
                    disabled={!claimTargetId}
                    onClick={() => onQuickClaim('accuse', claimTargetId)}
                    className="rounded-full border border-slate-400/22 bg-[#141F34] px-2.5 py-1 text-[10px] font-bold text-slate-200 transition hover:border-rose-400/60 hover:text-rose-200 disabled:opacity-40 cursor-pointer"
                  >
                    Şüpheli
                  </button>
                  <button
                    type="button"
                    disabled={!claimTargetId}
                    onClick={() => onQuickClaim('vent_saw', claimTargetId)}
                    className="rounded-full border border-slate-400/22 bg-[#141F34] px-2.5 py-1 text-[10px] font-bold text-amber-200 transition hover:border-amber-400/60 disabled:opacity-40 cursor-pointer"
                  >
                    Vent Gördüm
                  </button>
                  <button
                    type="button"
                    disabled={!claimTargetId}
                    onClick={() => onQuickClaim('vouch', claimTargetId)}
                    className="rounded-full border border-slate-400/22 bg-[#141F34] px-2.5 py-1 text-[10px] font-bold text-emerald-300 transition hover:border-emerald-400/60 disabled:opacity-40 cursor-pointer"
                  >
                    Temiz / Kefil
                  </button>
                  <button
                    type="button"
                    onClick={() => onQuickClaim('alibi', undefined, claimRoomId)}
                    className="rounded-full border border-slate-400/22 bg-[#141F34] px-2.5 py-1 text-[10px] font-bold text-cyan-200 transition hover:border-cyan-400/60 cursor-pointer"
                  >
                    Alibi Bildir
                  </button>
                  <button
                    type="button"
                    onClick={() => onChat('Nerede oldu? Kim kimi gördü?')}
                    className="rounded-full border border-slate-400/22 bg-[#141F34] px-2.5 py-1 text-[10px] font-bold text-slate-300 transition hover:border-slate-300/50 cursor-pointer"
                  >
                    Nerede?
                  </button>
                </div>
              </div>
            )}

            {/* Free Chat Input + [ GÖNDER ] */}
            {!view.isSpectator && !isRevealPhase && (
              <form onSubmit={submitChat} className="mt-2 flex gap-2">
                <input
                  type="text"
                  maxLength={160}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={me?.alive ? 'Bir mesaj yazın...' : 'Hayalet sohbetine yazın...'}
                  className="min-w-0 flex-1 rounded-xl border border-slate-400/20 bg-[#0A111F] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-xl border border-cyan-400/65 bg-cyan-400/18 px-3.5 py-2 font-mono text-[11px] font-black tracking-wider text-cyan-200 transition hover:bg-cyan-400/28 hover:border-cyan-300 cursor-pointer"
                >
                  [ GÖNDER ]
                </button>
              </form>
            )}
          </div>
        </div>

        {/* === FOOTER TELEMETRY STRIP === */}
        <div className="flex items-center justify-center gap-2 border-t border-slate-400/12 bg-[#080F1C] px-4 py-2 font-mono text-[11px] text-slate-400 tabular-nums">
          <Info className="h-3.5 w-3.5 text-slate-500 shrink-0" />
          <span>
            {isRevealPhase
              ? allVotesLanded
                ? 'Oylama tamamlandı • Hava kilidine geçiliyor'
                : 'Oylar sayılıyor...'
              : discussionLeft > 0
                ? `Tartışma aşaması devam ediyor • Oylama ${discussionLeft}s sonra açılacak`
                : `Tartışma aşaması sona erdi • Oylama devam ediyor (${votedCount}/${totalAliveCount} oy)`}
          </span>
        </div>
      </div>
    </div>
  );
};
