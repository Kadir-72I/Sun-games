import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Megaphone,
  MessageSquare,
  Send,
  Shield,
  Skull,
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

  // Authentic Among Us sequential vote tally: order all votes so they stamp in 1-by-1!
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

  // Reveal 1 vote stamp every 0.28s (authentic Among Us plop-plop-plop tally!)
  const visibleVoteCount = isRevealPhase
    ? Math.min(orderedVoteEntries.length, Math.floor(revealElapsed / 0.28) + 1)
    : 0;

  const allVotesLanded =
    isRevealPhase &&
    (orderedVoteEntries.length === 0 ||
      (visibleVoteCount >= orderedVoteEntries.length &&
        revealElapsed >= orderedVoteEntries.length * 0.28 + 0.35));

  // Determine tally winner / tie for the dramatic final Verdict Stamp!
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

  // Play crisp ascending plop sound as each vote lands, then final verdict chord!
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

  // Group currently-revealed votes per target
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

  // Recently speaking actor IDs (for live speech pulse on vote cards)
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

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    onChat(clean);
    setDraft('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050c]/88 p-2.5 sm:p-5 backdrop-blur-md">
      <div className="relative flex max-h-[93vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border-2 border-sky-400/50 bg-[#060f1a]/95 text-slate-100 shadow-[0_0_55px_rgba(14,165,233,0.22)]">
        {/* Holographic Top Scan Accent */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-sky-400 to-transparent opacity-80" />

        {/* === TOP MEETING TABLET HEADER === */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-500/25 bg-[#040a12] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                meeting.reason === 'body'
                  ? 'border-rose-500/60 bg-rose-950/60 text-rose-400'
                  : 'border-amber-400/60 bg-amber-950/50 text-amber-300'
              }`}
            >
              {meeting.reason === 'body' ? (
                <Skull className="h-5 w-5" />
              ) : (
                <AlertTriangle className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-display text-sm sm:text-lg font-black tracking-wide text-white">
                  {meeting.reason === 'body'
                    ? `CESET RAPORLANDI — ${meeting.victimName} (${meeting.bodyRoomName ?? 'Koridor'})`
                    : `ACİL TOPLANTI — Çağıran: ${meeting.callerName}`}
                </h2>
                {meeting.reason === 'body' && meeting.victimColorId && (
                  <span
                    className="rounded-md border border-white/25 px-1.5 py-0.5 font-mono text-[10px] font-black text-white"
                    style={{ backgroundColor: COLOR_BY_ID[meeting.victimColorId]?.body ?? '#ef4444' }}
                  >
                    {COLOR_BY_ID[meeting.victimColorId]?.name ?? meeting.victimColorId}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-sky-200/70">
                {isRevealPhase
                  ? allVotesLanded
                    ? 'Oylama sonuçlandı! Hava kilidi hazırlanıyor...'
                    : 'Oylar tek tek açılıyor...'
                  : discussionLeft > 0
                    ? 'Tartışma aşaması: İstediğini yaz — botlar her cümleni analiz edip ona göre oy verir!'
                    : `Oylama açık (${votedCount}/${totalAliveCount} oy kullanıldı). Şüpheliyi seç veya oyu atla!`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 font-mono text-xs font-black">
            {isRevealPhase ? (
              <span className="rounded-lg border border-sky-400/75 bg-sky-500/20 px-3 py-1.5 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.35)] animate-pulse">
                📊 OYLAR AÇILIYOR: {revealLeft}s
              </span>
            ) : discussionLeft > 0 ? (
              <span className="rounded-lg border border-amber-400/60 bg-amber-500/15 px-3 py-1.5 text-amber-300">
                💬 TARTIŞMA: {discussionLeft}s
              </span>
            ) : (
              <span className="rounded-lg border border-emerald-400/60 bg-emerald-500/15 px-3 py-1.5 text-emerald-300">
                🗳️ OYLAMA: {votingLeft}s
              </span>
            )}
          </div>
        </div>

        {/* === DRAMATIC FINAL VOTE TALLY VERDICT BANNER (Authentic Among Us Post-Vote Stamp!) === */}
        {isRevealPhase && allVotesLanded && (
          <div
            className={`border-b-2 px-4 py-2.5 text-center font-mono text-xs sm:text-sm font-black tracking-wider transition-all ${
              tallySummary.ejectedActor
                ? 'border-rose-500/70 bg-gradient-to-r from-rose-950/90 via-rose-900/85 to-rose-950/90 text-rose-100'
                : 'border-sky-400/60 bg-gradient-to-r from-slate-900/95 via-sky-950/90 to-slate-900/95 text-sky-200'
            }`}
          >
            {tallySummary.ejectedActor
              ? `🚀 KARAR KESİNLEŞTİ: ${tallySummary.ejectedActor.name.toUpperCase()} (${tallySummary.topCount} OY) UZAYA FIRLATILIYOR!`
              : tallySummary.tied
                ? '⚖️ OYLAR EŞİT ÇIKTI — KİMSE FIRLATILMADI!'
                : '⏭️ ÇOĞUNLUK OYU ATLADI — KİMSE FIRLATILMADI!'}
          </div>
        )}

        {/* === MAIN 2-COLUMN TABLET BODY === */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
          {/* LEFT: PLAYER CARDS & SEQUENTIAL ANIMATED VOTE TALLY */}
          <div className="flex flex-col border-b border-sky-500/20 p-3.5 sm:p-4 lg:col-span-7 lg:border-b-0 lg:border-r overflow-y-auto">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                    className={`relative flex flex-col justify-between gap-1.5 rounded-xl border p-2.5 transition-all duration-300 ${
                      !a.alive
                        ? 'border-slate-800/80 bg-[#040910] opacity-55'
                        : isVerdictEjected
                          ? 'border-rose-400 bg-rose-950/65 scale-[1.03] shadow-[0_0_26px_rgba(244,63,94,0.5)]'
                          : isSelected
                            ? 'border-emerald-400 bg-emerald-950/45 shadow-[0_0_16px_rgba(16,185,129,0.22)]'
                            : isRevealPhase && votersForThis.length > 0
                              ? 'border-rose-400/65 bg-rose-950/30'
                              : 'border-sky-500/20 bg-[#0a1625]/90 hover:border-sky-400/50'
                    }`}
                  >
                    {isVerdictEjected && (
                      <div className="pointer-events-none absolute -right-1 -top-2 rotate-6 rounded-md border-2 border-rose-300 bg-rose-600 px-2 py-0.5 font-mono text-[10px] font-black text-white shadow-lg">
                        ATILIYOR!
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {/* Real Canvas Astronaut Portrait */}
                        <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#050c15] overflow-hidden">
                          <AstronautPortraitCanvas
                            colorId={a.colorId}
                            hatId={a.hatId}
                            skinId={a.skinId}
                            alive={a.alive}
                            size={44}
                          />
                          {!a.alive && (
                            <div className="absolute inset-0 flex items-center justify-center bg-rose-950/55">
                              <X className="h-7 w-7 text-rose-500 stroke-[3]" />
                            </div>
                          )}
                          {isCaller && a.alive && (
                            <span
                              title="Toplantıyı Çağıran"
                              className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[#090d14] shadow"
                            >
                              <Megaphone className="h-2.5 w-2.5" />
                            </span>
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`truncate text-xs font-extrabold ${
                                isImpostorAlly ? 'text-rose-400' : 'text-white'
                              }`}
                            >
                              {a.name}
                            </span>
                            {a.id === view.myId && (
                              <span className="rounded bg-sky-500/25 px-1 py-0.5 text-[9px] font-black text-sky-300">
                                SEN
                              </span>
                            )}
                            {a.alive && !isRevealPhase && (isSpeaking || isTypingNow) && (
                              <span className="inline-flex items-center rounded-full bg-sky-400/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-300 animate-pulse">
                                {isTypingNow ? '✎' : '💬'}
                              </span>
                            )}
                          </div>

                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: col.body }}
                              />
                              {col.name}
                            </span>
                            {!a.alive && <span className="font-bold text-rose-400">• ÖLÜ</span>}
                            {a.alive && hasVoted && !isRevealPhase && (
                              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-black text-emerald-300">
                                ✓ OY VERDİ
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Vote Action Buttons */}
                      {canVote && a.alive && (
                        <div className="flex shrink-0 items-center gap-1">
                          {isSelected ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onVote(a.id);
                                  setSelectedVote(null);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-black text-[#03120a] hover:bg-emerald-400 cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" /> Onayla
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedVote(null)}
                                className="rounded-lg border border-rose-500/50 bg-rose-950/60 p-1.5 text-rose-300 hover:bg-rose-900 cursor-pointer"
                                title="Vazgeç"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSelectedVote(a.id)}
                              className="rounded-lg border border-sky-500/35 bg-sky-950/40 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 hover:border-emerald-400 hover:text-emerald-200 cursor-pointer"
                            >
                              Oyla
                            </button>
                          )}
                        </div>
                      )}

                      {/* Reveal Phase Live Vote Count Badge */}
                      {isRevealPhase && votersForThis.length > 0 && (
                        <span className="shrink-0 rounded-lg border border-rose-400/70 bg-rose-500/30 px-2 py-0.5 font-mono text-xs font-black text-rose-100">
                          {votersForThis.length} OY
                        </span>
                      )}
                    </div>

                    {/* Sequential Mini Astronaut Voter Stamps (Pop in 1 by 1!) */}
                    {isRevealPhase && votersForThis.length > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-1.5">
                        {votersForThis.map((voter) => {
                          const vc = COLOR_BY_ID[voter.colorId] ?? COLOR_BY_ID.red;
                          return (
                            <span
                              key={voter.id}
                              title={`${voter.name} (${vc.name}) oy verdi`}
                              className="inline-flex items-center gap-1 rounded-full border border-white/40 pr-2 pl-0.5 py-0.5 text-[10px] font-black text-white shadow-md animate-[bounce_0.35s_ease-out_1]"
                              style={{ backgroundColor: vc.body }}
                            >
                              <span className="rounded-full bg-black/35 overflow-hidden">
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

            {/* Bottom Skip Bar & Animated Skip Tally Row */}
            <div className="mt-3.5 rounded-xl border border-sky-500/25 bg-[#040a12] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-300">
                  {isRevealPhase ? (
                    <span className="font-bold text-sky-300">
                      ⏭️ Oyu Atlayanlar (SKIP): {skipVoters.length}
                    </span>
                  ) : myVote ? (
                    <span className="font-bold text-emerald-300">
                      ✓ Oyun kilitlendi:{' '}
                      {myVote === 'skip'
                        ? 'OYU ATLADIN'
                        : view.actors.find((a) => a.id === myVote)?.name ?? myVote}
                    </span>
                  ) : !me?.alive ? (
                    <span className="text-rose-300">👻 Hayaletler oy kullanamaz.</span>
                  ) : discussionLeft > 0 ? (
                    <span>Oylama {discussionLeft} saniye sonra açılacak...</span>
                  ) : (
                    <span>Şüpheliyi seç veya oyu atla.</span>
                  )}
                </div>

                {canVote && (
                  <button
                    type="button"
                    onClick={() => {
                      onVote('skip');
                      setSelectedVote(null);
                    }}
                    className="rounded-lg border border-sky-400/45 bg-slate-800 px-4 py-2 text-xs font-black text-white hover:border-emerald-400 hover:bg-slate-700 cursor-pointer"
                  >
                    ⏭️ OYU ATLA (SKIP)
                  </button>
                )}
              </div>

              {isRevealPhase && (
                <div className="mt-2 flex flex-wrap gap-1.5 min-h-[24px]">
                  {skipVoters.length === 0 ? (
                    <span className="text-[11px] italic text-slate-500">
                      {allVotesLanded ? 'Kimse oyu atlamadı.' : 'Sayılıyor...'}
                    </span>
                  ) : (
                    skipVoters.map((voter) => {
                      const vc = COLOR_BY_ID[voter.colorId] ?? COLOR_BY_ID.red;
                      return (
                        <span
                          key={voter.id}
                          title={`${voter.name} oyu atladı`}
                          className="inline-flex items-center gap-1 rounded-full border border-white/40 pr-2 pl-0.5 py-0.5 text-[10px] font-black text-white shadow animate-[bounce_0.35s_ease-out_1]"
                          style={{ backgroundColor: vc.body }}
                        >
                          <span className="rounded-full bg-black/35 overflow-hidden">
                            <AstronautPortraitCanvas
                              colorId={voter.colorId}
                              hatId={voter.hatId}
                              alive={true}
                              size={18}
                            />
                          </span>
                          {voter.name}
                        </span>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: READABLE CHAT + TYPING INDICATOR + QUICK DEDUCTION CHIPS (WITH "ÖNÜMDE ÖLDÜRDÜ!") */}
          <div className="flex min-h-[300px] flex-col p-3.5 sm:p-4 lg:col-span-5 bg-[#040b14]/70">
            <div className="mb-2 flex items-center justify-between text-xs font-bold text-sky-300">
              <span className="inline-flex items-center gap-1.5">
                <MessageSquare className="h-4 w-4" />
                Toplantı İletişim Kanalı {!me?.alive ? '(👻 Hayalet Görünür)' : ''}
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                {meeting.chat.length} mesaj
              </span>
            </div>

            {/* Chat Feed */}
            <div
              ref={chatRef}
              className="flex-1 space-y-2 overflow-y-auto rounded-xl border border-sky-500/20 bg-[#030810] p-3 max-h-60 lg:max-h-[275px]"
            >
              {meeting.chat.map((m) => {
                const col = COLOR_BY_ID[m.colorId];
                const isMine = m.fromId === view.myId;
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                      m.fromId === 'system'
                        ? 'border border-amber-500/40 bg-amber-950/35 text-amber-200 font-semibold'
                        : m.isGhost
                          ? 'border border-sky-500/30 bg-sky-950/25 text-sky-200 italic'
                          : isMine
                            ? 'border border-emerald-500/35 bg-emerald-950/30 text-emerald-50'
                            : 'border border-white/10 bg-[#0b1624] text-slate-100'
                    }`}
                  >
                    <div className="mb-0.5 flex items-center gap-1.5">
                      {m.fromId !== 'system' && (
                        <span
                          className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-white/40"
                          style={{ backgroundColor: col?.body ?? '#38bdf8' }}
                        />
                      )}
                      <span
                        className="font-extrabold text-[11px]"
                        style={{
                          color: m.fromId === 'system' ? '#fbbf24' : col?.body ?? '#38bdf8',
                        }}
                      >
                        {m.isGhost ? '👻 ' : ''}
                        {m.fromName}
                      </span>
                    </div>
                    <div className="pl-0.5">{m.text}</div>
                  </div>
                );
              })}
            </div>

            {/* Live Bot Typing Indicator Bar */}
            <div className="mt-1.5 flex h-5 items-center gap-2 px-1 text-[11px] text-sky-300/90">
              {meeting.typingActors.length > 0 && !isRevealPhase ? (
                <>
                  <span className="inline-flex gap-0.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-bounce" />
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-bounce [animation-delay:120ms]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-bounce [animation-delay:240ms]" />
                  </span>
                  <span className="truncate font-semibold">
                    {meeting.typingActors.map((t) => t.name).join(', ')} yazıyor...
                  </span>
                </>
              ) : (
                <span className="text-[10px] text-slate-400">
                  Her şeyi serbest yazabilirsin (örn: &quot;Kırmızı önümde öldürdü!&quot;, &quot;Mavi temiz&quot;, &quot;Skip atlayalım&quot;)
                </span>
              )}
            </div>

            {/* Compact 1-Click Deduction Quick-Claim Panel (Includes "ÖNÜMDE ÖLDÜRDÜ!") */}
            {me?.alive && !view.isSpectator && !isRevealPhase && (
              <div className="mt-1.5 space-y-2 rounded-xl border border-sky-500/25 bg-[#081320] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    <Shield className="h-3.5 w-3.5 text-emerald-400" />
                    Hızlı İfade (Botları İkna Et)
                  </div>
                  <select
                    value={claimRoomId}
                    onChange={(e) => setClaimRoomId(e.target.value as RoomId)}
                    className="rounded-md border border-sky-500/30 bg-[#040a12] px-2 py-0.5 text-[10px] font-bold text-sky-100"
                    title="Alibi odanı seç"
                  >
                    {ROOMS.map((r) => (
                      <option key={r.id} value={r.id}>
                        📍 {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Clickable Target Pills */}
                <div className="flex flex-wrap gap-1">
                  {aliveOthers.map((o) => {
                    const oc = COLOR_BY_ID[o.colorId] ?? COLOR_BY_ID.red;
                    const active = claimTargetId === o.id;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setClaimTargetId(o.id)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                          active
                            ? 'border-white bg-white/15 text-white scale-[1.03]'
                            : 'border-white/15 bg-[#040a12] text-slate-300 hover:border-sky-400/50'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: oc.body }}
                        />
                        {o.name}
                      </button>
                    );
                  })}
                </div>

                {/* Primary Eyewitness Kill Callout Button! */}
                <button
                  type="button"
                  disabled={!claimTargetId}
                  onClick={() => onQuickClaim('kill_saw', claimTargetId)}
                  className="w-full rounded-lg border border-rose-300/60 bg-gradient-to-r from-rose-700 to-red-600 px-2.5 py-1.5 text-[11px] font-black text-white shadow hover:from-rose-600 hover:to-red-500 disabled:opacity-40 cursor-pointer"
                >
                  🔪 ÖNÜMDE ÖLDÜRDÜ! (Gözümle Gördüm)
                </button>

                <div className="grid grid-cols-2 gap-1.5 text-[11px] font-extrabold">
                  <button
                    type="button"
                    disabled={!claimTargetId}
                    onClick={() => onQuickClaim('accuse', claimTargetId)}
                    className="rounded-lg bg-rose-600/85 px-2 py-1.5 text-white hover:bg-rose-500 disabled:opacity-40 cursor-pointer"
                  >
                    🚨 Şüpheli!
                  </button>
                  <button
                    type="button"
                    disabled={!claimTargetId}
                    onClick={() => onQuickClaim('vent_saw', claimTargetId)}
                    className="rounded-lg bg-amber-500/90 px-2 py-1.5 text-[#081018] hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
                  >
                    🕳️ Ventten Çıktı!
                  </button>
                  <button
                    type="button"
                    disabled={!claimTargetId}
                    onClick={() => onQuickClaim('vouch', claimTargetId)}
                    className="rounded-lg bg-emerald-600/85 px-2 py-1.5 text-white hover:bg-emerald-500 disabled:opacity-40 cursor-pointer"
                  >
                    ✅ Temiz / Kefilim
                  </button>
                  <button
                    type="button"
                    onClick={() => onQuickClaim('alibi', undefined, claimRoomId)}
                    className="rounded-lg border border-sky-500/40 bg-sky-950/60 px-2 py-1.5 text-sky-200 hover:border-sky-300 cursor-pointer"
                  >
                    📍 Alibi Bildir
                  </button>
                </div>
              </div>
            )}

            {/* Free Chat Input */}
            {!view.isSpectator && !isRevealPhase && (
              <form onSubmit={submitChat} className="mt-2 flex gap-2">
                <input
                  type="text"
                  maxLength={160}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={
                    me?.alive
                      ? 'İstediğini yaz: "Kırmızı önümde öldürdü", "Mavi temiz", "Skip"...'
                      : 'Hayalet sohbeti...'
                  }
                  className="min-w-0 flex-1 rounded-xl border border-sky-500/30 bg-[#030810] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-black text-[#03101a] hover:bg-sky-400 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
