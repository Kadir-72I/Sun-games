import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Coins,
  Crosshair,
  Flame,
  Gift,
  RotateCcw,
  Skull,
  Sparkles,
  Star,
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

  // Smooth count-up animations when entering Stage 2!
  useEffect(() => {
    if (stage !== 'rewards') return;
    let raf = 0;
    const start = performance.now();
    const dur = 750;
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

  // Partition players into Left (Blue / Top 3) and Right (Red / Rivals)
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
      <div
        key={st.id}
        className="relative flex flex-col items-center"
      >
        {/* Golden MVP Spotlight Column behind Yıldız Oyuncu! */}
        {st.isMvp && (
          <div className="pointer-events-none absolute -inset-x-1 -top-4 bottom-2 rounded-2xl bg-gradient-to-b from-yellow-300/45 via-amber-400/20 to-transparent blur-[1px]" />
        )}

        {/* Rank Pill for Showdown */}
        {st.rank !== undefined && (
          <span
            className={`relative z-10 mb-0.5 rounded-md border-2 border-black px-2 py-0.5 font-mono text-[10px] font-black shadow ${
              st.rank === 1
                ? 'bg-amber-400 text-slate-950'
                : st.rank <= 3
                  ? 'bg-sky-300 text-slate-950'
                  : 'bg-slate-800 text-slate-200'
            }`}
          >
            #{st.rank}
          </span>
        )}

        {/* Animated Brawler Portrait (existing PNG untouched, Victory Dance or Defeat Slump!) */}
        <div className="relative z-10">
          <BrawlerCanvasPortrait
            brawlerId={st.brawlerId}
            size={112}
            mood={mood}
          />
          {st.isMvp && (
            <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap -skew-x-6 rounded-md border-2 border-black bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-300 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-slate-950 shadow-[0_3px_0_#000]">
              <span className="inline-flex skew-x-6 items-center gap-1">
                <Star className="h-3 w-3 fill-slate-950" /> YILDIZ OYUNCU
              </span>
            </div>
          )}
        </div>

        {/* Stat Box (Exact Brawl Stars Style!) */}
        <div
          className={`relative z-10 mt-2 w-full min-w-[138px] max-w-[168px] rounded-xl border-3 p-2 text-left shadow-[0_5px_0_rgba(0,0,0,0.55)] ${
            st.isMvp
              ? 'border-amber-300 bg-[#0b1536]/92'
              : side === 'blue'
                ? 'border-[#102b73] bg-[#0b235c]/88'
                : 'border-[#6b1111] bg-[#4f0d0d]/88'
          }`}
        >
          {/* Name + Kudos Button */}
          <div className="flex items-start justify-between gap-1 border-b border-white/15 pb-1">
            <div className="min-w-0">
              <div
                className={`truncate text-xs font-black leading-tight ${
                  st.isPlayer ? 'text-amber-300' : 'text-white'
                }`}
              >
                {st.name} {st.isPlayer ? '★' : ''}
              </div>
              <div className="truncate text-[9px] font-bold text-white/65">{spec.name}</div>
            </div>
            <button
              type="button"
              onClick={() => handleKudos(st.id)}
              title="Beğeni (Kudos) Ver"
              className={`flex shrink-0 items-center gap-0.5 rounded-full border-2 border-black px-1.5 py-0.5 text-[10px] font-black transition ${
                liked
                  ? 'scale-110 bg-amber-400 text-slate-950 shadow-[0_0_12px_#facc15]'
                  : 'bg-sky-500/85 text-white hover:bg-sky-400'
              }`}
            >
              <ThumbsUp className="h-3 w-3" />
              {kudosCount > 0 && <span>{kudosCount}</span>}
            </button>
          </div>

          {/* Kills & Deaths Row */}
          <div className="mt-1.5 flex items-center justify-between font-mono text-xs font-black">
            <span className="flex items-center gap-1 text-emerald-300" title="Alaşağı Etme">
              <Crosshair className="h-3.5 w-3.5 text-sky-300" />
              {st.kills}
            </span>
            <span className="flex items-center gap-1 text-rose-200" title="Ölüm">
              <Skull className="h-3.5 w-3.5 text-white" />
              {st.deaths}
            </span>
          </div>

          {/* Damage Row */}
          <div
            className="mt-1 flex items-center justify-center gap-1 rounded-lg bg-black/35 py-0.5 font-mono text-xs font-black text-amber-200"
            title="Verilen Hasar"
          >
            <Flame className="h-3.5 w-3.5 text-amber-400" />
            {st.damageDealt.toLocaleString('tr-TR')}
          </div>
        </div>

        {/* Highlight Tag ("En çok alaşağı" / "En çok hasar") */}
        {st.highlightTag && (
          <div className="relative z-10 mt-1 text-center text-[11px] font-black tracking-wide text-amber-300 drop-shadow-[0_2px_0_#000]">
            {st.highlightTag}
          </div>
        )}
      </div>
    );
  };

  // === STAGE 1: DIAGONAL BLUE vs RED STATS & YILDIZ OYUNCU (MVP) ===
  if (stage === 'stats') {
    return (
      <div className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#1547b5] text-white select-none">
        {/* Diagonal Red Right Half (Exact Brawl Stars Split!) */}
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#dc2626] via-[#c41c1c] to-[#8f1111]"
          style={{ clipPath: 'polygon(53% 0, 100% 0, 100% 100%, 47% 100%)' }}
        />
        {/* Crisp Angled Slash Border */}
        <div
          className="pointer-events-none absolute inset-0 bg-black/35"
          style={{ clipPath: 'polygon(52.4% 0, 53.6% 0, 47.6% 100%, 46.4% 100%)' }}
        />

        {/* Top Header */}
        <div className="relative z-10 flex items-center justify-between px-6 pt-4">
          <div>
            <h1
              className={`-skew-x-6 text-4xl font-black italic tracking-wide drop-shadow-[0_5px_0_#000] ${
                result.won ? 'text-amber-300' : 'text-rose-200'
              }`}
            >
              {result.headline}
            </h1>
            <div className="mt-0.5 text-xs font-extrabold uppercase tracking-wider text-white/90 drop-shadow-[0_2px_0_#000]">
              {MODE_META[result.mode].name} • {result.subline}
            </div>
          </div>
          <div className="-skew-x-6 rounded-xl border-3 border-black bg-black/55 px-4 py-1.5 text-xs font-black text-amber-300 shadow-[0_4px_0_#000]">
            <span className="inline-block skew-x-6">MAÇ İSTATİSTİKLERİ &amp; MVP</span>
          </div>
        </div>

        {/* Center Split Columns */}
        <div className="relative z-10 grid min-h-0 flex-1 grid-cols-1 items-center gap-6 overflow-y-auto px-5 py-3 lg:grid-cols-2">
          {/* LEFT: BLUE TEAM / TOP 3 */}
          <div className="flex flex-col items-center">
            <div className="mb-3 -skew-x-6 rounded-xl border-3 border-black bg-[#0d276b] px-4 py-1 text-xs font-black uppercase tracking-widest text-sky-300 shadow-[0_4px_0_#000]">
              <span className="inline-block skew-x-6">
                {leftTitle} {leftWon ? '🏆' : ''}
              </span>
            </div>
            <div className="grid w-full grid-cols-3 gap-2.5 sm:gap-3">
              {leftGroup.map((st) => renderPlayerCard(st, 'blue', leftWon))}
            </div>
          </div>

          {/* RIGHT: RED TEAM / RIVALS */}
          <div className="flex flex-col items-center">
            <div className="mb-3 -skew-x-6 rounded-xl border-3 border-black bg-[#660e0e] px-4 py-1 text-xs font-black uppercase tracking-widest text-rose-200 shadow-[0_4px_0_#000]">
              <span className="inline-block skew-x-6">
                {rightTitle} {rightWon ? '🏆' : ''}
              </span>
            </div>
            <div className="grid w-full grid-cols-3 gap-2.5 sm:gap-3">
              {rightGroup.map((st) => renderPlayerCard(st, 'red', rightWon))}
            </div>
          </div>
        </div>

        {/* Bottom Continue Dock */}
        <div className="relative z-10 flex items-center justify-between px-6 pb-5 pt-2">
          <div className="hidden rounded-xl border-2 border-black/70 bg-black/45 px-3.5 py-1.5 text-xs font-bold text-white/90 sm:block">
            İpucu: Beğendiğin oyunculara <strong className="text-amber-300">👍 Beğeni</strong> gönderebilirsin!
          </div>
          <button
            type="button"
            onClick={() => setStage('rewards')}
            className="ml-auto flex -skew-x-6 items-center gap-2 rounded-2xl border-4 border-black bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 px-9 py-3.5 text-lg font-black uppercase tracking-wider text-slate-950 shadow-[0_6px_0_#000] transition hover:brightness-110 active:translate-y-0.5"
          >
            <span className="skew-x-6">DEVAM ET</span>
            <ArrowRight className="h-5 w-5 skew-x-6" />
          </button>
        </div>
      </div>
    );
  }

  // === STAGE 2: KAZANDIN! / KAYBETTİN! TROPHY & REWARD CELEBRATION ===
  const brawlerSpec = BRAWLERS[result.brawlerId];
  const brawlerTrophies = save.brawlerTrophies[result.brawlerId] ?? 0;
  const brawlerRank = getBrawlerRank(brawlerTrophies);
  const nextMilestone =
    TROPHY_ROAD.find((m) => save.trophies < m.trophies) ?? TROPHY_ROAD[TROPHY_ROAD.length - 1];
  const isLocalMvp = result.playerStats.some((s) => s.isPlayer && s.isMvp);

  return (
    <div
      className={`fixed inset-0 z-40 flex flex-col justify-between overflow-hidden text-white select-none ${
        result.won
          ? 'bg-gradient-to-br from-[#2563eb] via-[#1d4ed8] to-[#1e3a8a]'
          : 'bg-gradient-to-br from-[#9f1239] via-[#7f1d1d] to-[#3b0a18]'
      }`}
    >
      {/* Diagonal Brawl Stripes Backdrop */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'repeating-linear-gradient(-22deg, rgba(255,255,255,0.22) 0px, rgba(255,255,255,0.22) 26px, transparent 26px, transparent 74px)',
        }}
      />

      {/* TOP BAR: Kazandın!/Kaybettin! + Trophy Bars */}
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-4 px-6 pt-5">
        {/* Top-Left: Giant Headline + Brawler Trophy Progress */}
        <div>
          <h1 className="-skew-x-6 text-5xl font-black italic tracking-wide text-white drop-shadow-[0_6px_0_#000]">
            {result.headline}
          </h1>
          <div className="mt-2 flex items-center gap-3">
            <div className="flex -skew-x-6 items-center gap-1.5 rounded-xl border-3 border-black bg-black/60 px-3.5 py-1.5 shadow-[0_4px_0_#000]">
              <Trophy className="h-5 w-5 skew-x-6 fill-amber-400 text-amber-300" />
              <span
                className={`skew-x-6 font-mono text-xl font-black ${
                  result.trophiesDelta >= 0 ? 'text-emerald-300' : 'text-rose-400'
                }`}
              >
                {animTrophy >= 0 ? `+${animTrophy}` : animTrophy}
              </span>
            </div>

            <div className="flex -skew-x-6 items-center gap-2 rounded-xl border-3 border-black bg-[#101c42]/90 px-3.5 py-1.5 shadow-[0_4px_0_#000]">
              <span className="skew-x-6 rounded bg-fuchsia-600 px-1.5 py-0.5 font-mono text-[10px] font-black text-white">
                KADEME {brawlerRank}
              </span>
              <span className="skew-x-6 font-mono text-sm font-black text-amber-300">
                🏆 {brawlerTrophies}
              </span>
            </div>
          </div>
        </div>

        {/* Top-Right: Total Trophies + Gold + Sun Pass XP */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex -skew-x-6 items-center gap-3 rounded-2xl border-3 border-black bg-[#0d1940]/92 px-4 py-2 shadow-[0_5px_0_#000]">
            <div className="skew-x-6 text-right">
              <div className="text-[10px] font-black uppercase text-sky-300">KUPA YOLU</div>
              <div className="font-mono text-base font-black text-amber-300">
                🏆 {save.trophies} / {nextMilestone.trophies}
              </div>
            </div>
            <div className="h-10 w-0.5 skew-x-6 bg-white/15" />
            <div className="skew-x-6 text-right">
              <div className="text-[10px] font-black uppercase text-amber-200">KAZANILAN</div>
              <div className="flex items-center gap-2 font-mono text-base font-black">
                <span className="flex items-center gap-1 text-amber-300">
                  <Coins className="h-4 w-4" /> +{animGold}
                </span>
                <span className="flex items-center gap-1 text-emerald-300">
                  <Ticket className="h-4 w-4" /> +{animXp} XP
                </span>
              </div>
            </div>
          </div>

          {/* Sun Pass Progress Pill */}
          <div className="flex -skew-x-6 items-center gap-2 rounded-xl border-2 border-black bg-black/55 px-3 py-1 text-xs font-black">
            <span className="skew-x-6 text-amber-300">SUN PASS Sv.{save.passTier ?? 1}</span>
            <div className="h-2.5 w-28 skew-x-6 overflow-hidden rounded-full border border-black bg-slate-900">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-lime-300 transition-all"
                style={{
                  width: `${Math.min(100, ((save.passXp ?? 0) / SUN_PASS_TIER_XP) * 100)}%`,
                }}
              />
            </div>
            <span className="skew-x-6 font-mono text-[10px] text-white">
              {save.passXp ?? 0}/{SUN_PASS_TIER_XP}
            </span>
          </div>
        </div>
      </div>

      {/* CENTER HERO CELEBRATION / DEFEAT STAGE */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-4">
        {isLocalMvp && (
          <div className="mb-1 -skew-x-6 animate-bounce rounded-xl border-3 border-black bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-300 px-4 py-1 text-sm font-black uppercase text-slate-950 shadow-[0_5px_0_#000]">
            <span className="inline-flex skew-x-6 items-center gap-1.5">
              <Sparkles className="h-4 w-4" /> MAÇIN YILDIZ OYUNCUSU (MVP)!
            </span>
          </div>
        )}
        <BrawlerCanvasPortrait
          brawlerId={result.brawlerId}
          size={265}
          mood={result.won ? 'victory' : 'defeat'}
        />
        <div className="mt-1 text-3xl font-black tracking-wider text-amber-300 drop-shadow-[0_4px_0_#000]">
          {brawlerSpec.name}
        </div>
        <div className="mt-0.5 flex items-center gap-3 text-xs font-black text-white/90 drop-shadow-[0_2px_0_#000]">
          <span>Alaşağı: {result.kills}</span>
          <span>•</span>
          <span>Ölüm: {result.deaths}</span>
          <span>•</span>
          <span>Hasar: {result.damageDealt.toLocaleString('tr-TR')}</span>
        </div>

        {result.starrDropEarned && save.pendingStarrDrops > 0 && (
          <button
            type="button"
            onClick={onOpenStarrDrop}
            className="mt-4 flex -skew-x-6 animate-pulse items-center gap-2 rounded-2xl border-4 border-black bg-gradient-to-r from-fuchsia-400 via-amber-300 to-yellow-400 px-6 py-3 text-sm font-black uppercase text-slate-950 shadow-[0_6px_0_#000] transition hover:scale-105"
          >
            <Gift className="h-5 w-5 skew-x-6" />
            <span className="skew-x-6">YILDIZ HEDİYESİ KAZANDIN — HEMEN AÇ!</span>
          </button>
        )}
      </div>

      {/* BOTTOM BAR: Exact Brawl Stars Yellow TEKRAR OYNA + Blue ÇIKIŞ */}
      <div className="relative z-10 flex items-center justify-between gap-3 px-6 pb-5">
        <button
          type="button"
          onClick={() => setStage('stats')}
          className="-skew-x-6 rounded-xl border-3 border-black bg-black/50 px-4 py-2.5 text-xs font-black text-white shadow-[0_4px_0_#000] hover:bg-black/70"
        >
          <span className="inline-block skew-x-6">← İSTATİSTİKLER</span>
        </button>

        <div className="flex items-center gap-3">
          {!isMultiplayer ? (
            <button
              type="button"
              onClick={onReplay}
              className="flex -skew-x-6 items-center gap-2 rounded-2xl border-4 border-black bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 px-7 py-3.5 text-lg font-black uppercase tracking-wider text-slate-950 shadow-[0_6px_0_#000] transition hover:brightness-110 active:translate-y-0.5"
            >
              <RotateCcw className="h-5 w-5 skew-x-6" />
              <span className="skew-x-6">TEKRAR OYNA</span>
            </button>
          ) : (
            !isSpectator && (
              <button
                type="button"
                onClick={onReplay}
                disabled={hasVotedRematch}
                className={`flex -skew-x-6 items-center gap-2 rounded-2xl border-4 border-black px-7 py-3.5 text-base font-black uppercase tracking-wider shadow-[0_6px_0_#000] transition ${
                  hasVotedRematch
                    ? 'bg-emerald-500 text-slate-950 opacity-90'
                    : 'bg-gradient-to-b from-emerald-300 via-emerald-400 to-green-500 text-slate-950 hover:brightness-110 active:translate-y-0.5'
                }`}
              >
                <RotateCcw className="h-5 w-5 skew-x-6" />
                <span className="skew-x-6">
                  {hasVotedRematch
                    ? `RÖVANŞ OYU VERİLDİ ✓ (${rematchVotes}/${Math.max(1, rematchTotal)})`
                    : `RÖVANŞ İSTE (${rematchVotes}/${Math.max(1, rematchTotal)})`}
                </span>
              </button>
            )
          )}
          <button
            type="button"
            onClick={onExit}
            className="flex -skew-x-6 items-center gap-2 rounded-2xl border-4 border-black bg-gradient-to-b from-sky-400 to-blue-600 px-8 py-3.5 text-lg font-black uppercase tracking-wider text-white shadow-[0_6px_0_#000] transition hover:brightness-110 active:translate-y-0.5"
          >
            <span className="skew-x-6 drop-shadow-[0_2px_0_#000]">ÇIKIŞ</span>
          </button>
        </div>
      </div>
    </div>
  );
};
