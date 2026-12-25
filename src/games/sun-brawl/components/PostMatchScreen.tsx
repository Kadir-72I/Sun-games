import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Coins,
  Crosshair,
  Crown,
  Flame,
  Gift,
  RotateCcw,
  Skull,
  Sparkles,
  ThumbsUp,
  Ticket,
  Trophy,
} from 'lucide-react';
import { brawlAudio } from '../audio';
import { BRAWLERS, getBrawlerRank, MODE_META, SUN_PASS_TIER_XP, TROPHY_ROAD } from '../data';
import type { BrawlSaveData, FighterMatchStat, MatchResultSummary } from '../types';
import { BrawlerCanvasPortrait } from './BrawlerCanvasPortrait';

interface PostMatchScreenProps {
  result: MatchResultSummary;
  save: BrawlSaveData;
  isMultiplayer: boolean;
  isSpectator?: boolean;
  rematchVotes?: number;
  rematchTotal?: number;
  hasVotedRematch?: boolean;
  onOpenStarrDrop: () => void;
  onReplay: () => void;
  onExit: () => void;
}

export const PostMatchScreen: React.FC<PostMatchScreenProps> = ({
  result,
  save,
  isMultiplayer,
  isSpectator = false,
  rematchVotes = 0,
  rematchTotal = 0,
  hasVotedRematch = false,
  onOpenStarrDrop,
  onReplay,
  onExit,
}) => {
  const [stage, setStage] = useState<'stats' | 'rewards'>('stats');
  const [kudosMap, setKudosMap] = useState<Record<string, number>>({});
  const [givenKudos, setGivenKudos] = useState<Record<string, boolean>>({});
  const [animTrophy, setAnimTrophy] = useState(0);
  const [animGold, setAnimGold] = useState(0);
  const [animXp, setAnimXp] = useState(0);

  // Smooth count-up animations on Stage 2
  useEffect(() => {
    if (stage !== 'rewards') return;
    let raf = 0;
    const start = performance.now();
    const dur = 760;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const ease = 1 - Math.pow(1 - p, 3);
      setAnimTrophy(Math.round(result.trophiesDelta * ease));
      setAnimGold(Math.round(result.goldEarned * ease));
      setAnimXp(Math.round(result.xpEarned * ease));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stage, result]);

  const handleKudos = (id: string) => {
    if (givenKudos[id]) return;
    brawlAudio.playKudos();
    setGivenKudos((prev) => ({ ...prev, [id]: true }));
    setKudosMap((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
  };

  let leftGroup: FighterMatchStat[] = [];
  let rightGroup: FighterMatchStat[] = [];
  let leftTitle = 'MAVİ TAKIM';
  let rightTitle = 'KIRMIZI TAKIM';
  let leftWon = result.won;
  let rightWon = !result.won;

  if (result.mode === 'showdown') {
    leftTitle = 'İLK 3 PODYUM';
    rightTitle = 'ARENA SIRALAMASI';
    leftGroup = result.playerStats.slice(0, 3);
    const rest = result.playerStats.slice(3);
    const meInRest = rest.find((s) => s.isPlayer);
    const others = rest.filter((s) => !s.isPlayer).slice(0, meInRest ? 2 : 3);
    rightGroup = meInRest ? [meInRest, ...others] : others;
    leftWon = true;
    rightWon = false;
  } else {
    leftGroup = result.playerStats.filter((s) => s.team === 'blue');
    rightGroup = result.playerStats.filter((s) => s.team === 'red');
    const localTeam = result.playerStats.find((s) => s.isPlayer)?.team ?? 'blue';
    leftWon = localTeam === 'blue' ? result.won : !result.won;
    rightWon = !leftWon;
  }

  const renderPlayerCard = (st: FighterMatchStat, side: 'blue' | 'red', sideWon: boolean) => {
    const spec = BRAWLERS[st.brawlerId];
    const mood =
      result.mode === 'showdown'
        ? (st.rank ?? 10) <= 4
          ? 'victory'
          : 'defeat'
        : sideWon
          ? 'victory'
          : 'defeat';
    const kudosCount = kudosMap[st.id] ?? 0;
    const liked = Boolean(givenKudos[st.id]);

    return (
      <div key={st.id} className="relative flex flex-col items-center">
        {/* Golden MVP Spotlight behind Star Player */}
        {st.isMvp && (
          <div className="pointer-events-none absolute -inset-x-1 -top-3 bottom-1 rounded-3xl bg-gradient-to-b from-amber-300/22 via-amber-400/10 to-transparent" />
        )}

        {/* Showdown Rank Pill */}
        {st.rank !== undefined && (
          <span
            className={`relative z-10 mb-1 rounded-full px-2.5 py-0.5 font-mono-num text-[10px] font-extrabold ${
              st.rank === 1
                ? 'bg-amber-400 text-slate-950'
                : st.rank <= 3
                  ? 'bg-sky-400 text-slate-950'
                  : 'bg-white/12 text-slate-200'
            }`}
          >
            #{st.rank}
          </span>
        )}

        {/* Animated High-Res PNG Portrait */}
        <div className="relative z-10">
          <BrawlerCanvasPortrait brawlerId={st.brawlerId} size={124} mood={mood} />
          {st.isMvp && (
            <div className="absolute -bottom-1 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-yellow-200/70 bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-300 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-950 shadow-lg">
              <Crown className="h-3 w-3 fill-slate-950" /> Yıldız Oyuncu
            </div>
          )}
        </div>

        {/* Clean Cobalt-Slate Stat Card */}
        <div
          className={`relative z-10 mt-2.5 w-full min-w-[138px] max-w-[172px] rounded-2xl border p-2.5 text-left backdrop-blur-md ${
            st.isMvp
              ? 'border-amber-300/65 bg-[#152248]/95 shadow-[0_0_24px_rgba(250,204,21,0.18)]'
              : side === 'blue'
                ? 'border-sky-400/25 bg-[#101c3d]/90'
                : 'border-rose-400/25 bg-[#2a1324]/90'
          }`}
        >
          <div className="flex items-start justify-between gap-1 border-b border-white/10 pb-1.5">
            <div className="min-w-0">
              <div
                className={`truncate text-xs font-bold leading-tight ${
                  st.isPlayer ? 'text-amber-300' : 'text-white'
                }`}
              >
                {st.name} {st.isPlayer ? '★' : ''}
              </div>
              <div className="truncate text-[10px] text-slate-400">{spec.name}</div>
            </div>
            <button
              type="button"
              onClick={() => handleKudos(st.id)}
              title="Beğeni (Kudos) Ver"
              className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
                liked
                  ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-[0_0_12px_rgba(250,204,21,0.6)]'
                  : 'border-white/15 bg-white/8 text-slate-200 hover:bg-sky-400 hover:text-slate-950'
              }`}
            >
              <ThumbsUp className="h-3 w-3" />
              {kudosCount > 0 && <span>{kudosCount}</span>}
            </button>
          </div>

          <div className="mt-2 flex items-center justify-between font-mono-num text-xs font-bold">
            <span className="flex items-center gap-1 text-emerald-300" title="Alaşağı">
              <Crosshair className="h-3.5 w-3.5 text-sky-300" />
              {st.kills}
            </span>
            <span className="flex items-center gap-1 text-rose-300" title="Ölüm">
              <Skull className="h-3.5 w-3.5 text-slate-300" />
              {st.deaths}
            </span>
          </div>

          <div
            className="mt-1.5 flex items-center justify-center gap-1 rounded-xl bg-black/28 py-1 font-mono-num text-xs font-bold text-amber-200"
            title="Verilen Hasar"
          >
            <Flame className="h-3.5 w-3.5 text-amber-400" />
            {st.damageDealt.toLocaleString('tr-TR')}
          </div>
        </div>

        {st.highlightTag && (
          <div className="relative z-10 mt-1 text-center text-[11px] font-bold text-amber-300">
            {st.highlightTag}
          </div>
        )}
      </div>
    );
  };

  // === STAGE 1: MODERN COBALT 3v3 / SHOWDOWN PODIUM ===
  if (stage === 'stats') {
    return (
      <div
        className="fixed inset-0 z-40 flex flex-col overflow-hidden text-white select-none"
        style={{
          background:
            'radial-gradient(ellipse 90% 75% at 50% 35%, #16285a 0%, #0e1836 55%, #070c1c 100%)',
        }}
      >
        {/* Subtle Blue vs Red Ambient Split Glow */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-sky-500/12 to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-rose-500/14 to-transparent" />

        {/* Header */}
        <header className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0B1228]/70 px-6 py-4 backdrop-blur-md">
          <div>
            <h1
              className={`font-display text-3xl font-black tracking-wide sm:text-4xl ${
                result.won ? 'text-amber-300' : 'text-rose-300'
              }`}
            >
              {result.headline}
            </h1>
            <div className="mt-0.5 text-xs font-semibold text-slate-300">
              {MODE_META[result.mode].name} • {result.subline}
            </div>
          </div>
          <div className="rounded-full border border-white/12 bg-white/6 px-4 py-1.5 text-xs font-bold text-amber-200">
            Maç Podyumu &amp; Yıldız Oyuncu
          </div>
        </header>

        {/* Podium Columns */}
        <div className="relative z-10 grid min-h-0 flex-1 grid-cols-1 items-center gap-6 overflow-y-auto px-6 py-4 lg:grid-cols-2">
          <div className="flex flex-col items-center">
            <div className="mb-3 rounded-full border border-sky-400/35 bg-sky-500/15 px-4 py-1 text-xs font-extrabold tracking-widest text-sky-300">
              {leftTitle} {leftWon ? '🏆' : ''}
            </div>
            <div className="grid w-full grid-cols-3 gap-3">
              {leftGroup.map((st) => renderPlayerCard(st, 'blue', leftWon))}
            </div>
          </div>

          <div className="flex flex-col items-center">
            <div className="mb-3 rounded-full border border-rose-400/35 bg-rose-500/15 px-4 py-1 text-xs font-extrabold tracking-widest text-rose-300">
              {rightTitle} {rightWon ? '🏆' : ''}
            </div>
            <div className="grid w-full grid-cols-3 gap-3">
              {rightGroup.map((st) => renderPlayerCard(st, 'red', rightWon))}
            </div>
          </div>
        </div>

        {/* Footer Continue */}
        <footer className="relative z-10 flex items-center justify-between border-t border-white/10 bg-[#0B1228]/70 px-6 py-4 backdrop-blur-md">
          <div className="hidden text-xs text-slate-300 sm:block">
            Beğendiğin oyunculara <strong className="text-amber-300">👍 Kudos</strong> gönderebilirsin.
          </div>
          <button
            type="button"
            onClick={() => setStage('rewards')}
            className="ml-auto flex items-center gap-2 rounded-2xl border border-yellow-200/70 border-b-4 border-b-amber-700 bg-gradient-to-b from-yellow-300 via-amber-400 to-amber-500 px-8 py-3 font-display text-base font-black uppercase tracking-wider text-slate-950 shadow-[0_10px_24px_-4px_rgba(245,158,11,0.5)] transition hover:-translate-y-0.5 hover:brightness-108 active:translate-y-0.5"
          >
            <span>Devam Et</span>
            <ArrowRight className="h-5 w-5" />
          </button>
        </footer>
      </div>
    );
  }

  // === STAGE 2: REWARDS, SUN PASS PROGRESSION & MP REMATCH ===
  const brawlerSpec = BRAWLERS[result.brawlerId];
  const brawlerTrophies = save.brawlerTrophies[result.brawlerId] ?? 0;
  const brawlerRank = getBrawlerRank(brawlerTrophies);
  const nextMilestone =
    TROPHY_ROAD.find((m) => save.trophies < m.trophies) ?? TROPHY_ROAD[TROPHY_ROAD.length - 1];
  const isLocalMvp = result.playerStats.some((s) => s.isPlayer && s.isMvp);
  const passPct = Math.min(100, Math.round(((save.passXp ?? 0) / SUN_PASS_TIER_XP) * 100));

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col justify-between overflow-hidden text-white select-none"
      style={{
        background: result.won
          ? 'radial-gradient(ellipse 85% 70% at 50% 42%, #1a3373 0%, #0f1b3f 55%, #070d1e 100%)'
          : 'radial-gradient(ellipse 85% 70% at 50% 42%, #47162b 0%, #1d1024 55%, #090b18 100%)',
      }}
    >
      {/* Top Rewards Header */}
      <header className="relative z-10 flex flex-wrap items-start justify-between gap-4 border-b border-white/10 bg-[#0B1228]/65 px-6 py-4 backdrop-blur-md">
        <div>
          <h1
            className={`font-display text-4xl font-black tracking-wide ${
              result.won ? 'text-amber-300' : 'text-rose-300'
            }`}
          >
            {result.headline}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#141D3B]/90 px-3 py-1">
              <Trophy className="h-4 w-4 text-amber-400" />
              <span
                className={`font-mono-num text-lg font-black ${
                  result.trophiesDelta >= 0 ? 'text-emerald-300' : 'text-rose-400'
                }`}
              >
                {animTrophy >= 0 ? `+${animTrophy}` : animTrophy}
              </span>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-white/12 bg-[#141D3B]/90 px-3 py-1.5 text-xs">
              <span className="rounded bg-fuchsia-500/25 px-1.5 py-0.5 font-mono-num font-bold text-fuchsia-200">
                Kademe {brawlerRank}
              </span>
              <span className="font-mono-num font-bold text-amber-300">
                🏆 {brawlerTrophies}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-4 rounded-2xl border border-white/12 bg-[#141D3B]/90 px-4 py-2">
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Kupa Yolu
              </div>
              <div className="font-mono-num text-sm font-bold text-amber-300">
                🏆 {save.trophies} / {nextMilestone.trophies}
              </div>
            </div>
            <div className="h-8 w-px bg-white/12" />
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Kazanılan
              </div>
              <div className="flex items-center gap-3 font-mono-num text-sm font-bold">
                <span className="flex items-center gap-1 text-amber-300">
                  <Coins className="h-3.5 w-3.5" /> +{animGold}
                </span>
                <span className="flex items-center gap-1 text-emerald-300">
                  <Ticket className="h-3.5 w-3.5" /> +{animXp} XP
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-full border border-white/10 bg-[#0F172A]/85 px-3.5 py-1 text-xs">
            <span className="font-bold text-fuchsia-300">Sun Pass K.{save.passTier ?? 1}</span>
            <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-300 to-emerald-400 transition-all"
                style={{ width: `${passPct}%` }}
              />
            </div>
            <span className="font-mono-num text-[11px] text-slate-300">
              {save.passXp ?? 0}/{SUN_PASS_TIER_XP}
            </span>
          </div>
        </div>
      </header>

      {/* Center Hero Celebration / Defeat */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-4">
        {isLocalMvp && (
          <div className="mb-2 flex items-center gap-1.5 rounded-full border border-yellow-200/60 bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-300 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow-lg">
            <Sparkles className="h-3.5 w-3.5" /> Maçın Yıldız Oyuncusu (MVP)
          </div>
        )}

        <BrawlerCanvasPortrait
          brawlerId={result.brawlerId}
          size={255}
          mood={result.won ? 'victory' : 'defeat'}
        />

        <div className="mt-2 font-display text-3xl font-black tracking-wider text-white">
          {brawlerSpec.name}
        </div>
        <div className="mt-1 flex items-center gap-3 font-mono-num text-xs font-semibold text-slate-300">
          <span>Alaşağı: {result.kills}</span>
          <span className="text-white/25">•</span>
          <span>Ölüm: {result.deaths}</span>
          <span className="text-white/25">•</span>
          <span>Hasar: {result.damageDealt.toLocaleString('tr-TR')}</span>
        </div>

        {result.starrDropEarned && save.pendingStarrDrops > 0 && (
          <button
            type="button"
            onClick={onOpenStarrDrop}
            className="mt-4 flex animate-pulse items-center gap-2 rounded-2xl border border-yellow-200/60 bg-gradient-to-r from-fuchsia-500 via-amber-400 to-yellow-300 px-6 py-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow-[0_0_28px_rgba(250,204,21,0.45)] transition hover:scale-105"
          >
            <Gift className="h-4 w-4" />
            Yıldız Hediyesi Kazandın — Hemen Aç!
          </button>
        )}
      </div>

      {/* Bottom Action Bar */}
      <footer className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#0B1228]/70 px-6 py-4 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setStage('stats')}
          className="rounded-xl border border-white/12 bg-white/8 px-4 py-2.5 text-xs font-bold text-slate-200 transition hover:bg-white/14"
        >
          ← Podyuma Dön
        </button>

        <div className="flex items-center gap-3">
          {!isMultiplayer ? (
            <button
              type="button"
              onClick={onReplay}
              className="flex items-center gap-2 rounded-2xl border border-yellow-200/70 border-b-4 border-b-amber-700 bg-gradient-to-b from-yellow-300 via-amber-400 to-amber-500 px-7 py-3 font-display text-base font-black uppercase tracking-wider text-slate-950 shadow-[0_10px_24px_-4px_rgba(245,158,11,0.5)] transition hover:-translate-y-0.5 hover:brightness-108 active:translate-y-0.5"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Tekrar Oyna</span>
            </button>
          ) : (
            !isSpectator && (
              <button
                type="button"
                onClick={onReplay}
                disabled={hasVotedRematch}
                className={`flex items-center gap-2 rounded-2xl border px-6 py-3 font-display text-sm font-black uppercase tracking-wider transition ${
                  hasVotedRematch
                    ? 'border-emerald-300/60 bg-emerald-500/25 text-emerald-200'
                    : 'border-emerald-200/60 border-b-4 border-b-emerald-700 bg-gradient-to-b from-emerald-300 to-emerald-500 text-slate-950 hover:-translate-y-0.5 hover:brightness-108'
                }`}
              >
                <RotateCcw className="h-4 w-4" />
                <span>
                  {hasVotedRematch
                    ? `Rövanş Oyu Verildi ✓ (${rematchVotes}/${Math.max(1, rematchTotal)})`
                    : `Rövanş İste (${rematchVotes}/${Math.max(1, rematchTotal)})`}
                </span>
              </button>
            )
          )}
          <button
            type="button"
            onClick={onExit}
            className="rounded-2xl border border-white/15 bg-[#192852] px-7 py-3 font-display text-base font-extrabold uppercase tracking-wider text-white transition hover:bg-[#233770]"
          >
            Lobiye Dön
          </button>
        </div>
      </footer>
    </div>
  );
};
