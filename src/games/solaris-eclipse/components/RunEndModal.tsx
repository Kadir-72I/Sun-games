import { Compass, Home, RotateCcw, Skull, Sparkles, Swords, Timer, Trophy } from 'lucide-react';
import { coreAudio } from '../../../engine/audio';
import { formatTime } from '../../../engine/math';
import { getBiomeById, getHeroById } from '../data';
import type { RunSummary } from '../types';

interface RunEndModalProps {
  summary: RunSummary;
  onRetry: () => void;
  onBackToHub: () => void;
}

export function RunEndModal({ summary, onRetry, onBackToHub }: RunEndModalProps) {
  const hero = getHeroById(summary.heroId);
  const biome = getBiomeById(summary.biomeId);
  const unlockedBiomeDef = summary.newlyUnlockedBiome
    ? getBiomeById(summary.newlyUnlockedBiome)
    : null;

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0B0E17]/82 backdrop-blur-md p-6 overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl bg-[#121726] border border-white/[0.09] shadow-2xl overflow-hidden">
        {/* Top Accent Line */}
        <div
          className="h-[3px] w-full"
          style={{ backgroundColor: summary.victory ? '#F59E0B' : '#DC2626' }}
        />

        <div className="p-6 sm:p-7">
          <div className="text-center">
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold tracking-widest uppercase mb-3 ${
                summary.victory
                  ? 'bg-amber-500/12 border-amber-500/35 text-amber-300'
                  : 'bg-red-500/12 border-red-500/35 text-red-300'
              }`}
            >
              {summary.victory ? <Trophy className="w-3.5 h-3.5" /> : <Skull className="w-3.5 h-3.5" />}
              {summary.victory ? 'Bölüm Zaferi' : 'Tutulmaya Yenildin'}
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-wide uppercase">
              {summary.victory ? 'Güneş Yeniden Doğdu' : 'Savaş Sona Erdi'}
            </h2>
            <p className="text-xs text-slate-400 mt-1.5">
              {hero.name} ({hero.title}) • {biome.name}
            </p>
          </div>

          {/* Clean 2x2 Stats Grid */}
          <div className="grid grid-cols-2 gap-3 mt-6">
            <div className="p-3.5 rounded-xl bg-[#0E1320] border border-white/[0.07]">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Swords className="w-3.5 h-3.5 text-sky-400" />
                <span>Dalga</span>
              </div>
              <div className="font-mono text-lg font-bold text-white mt-1">
                Dalga {summary.waveReached}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0E1320] border border-white/[0.07]">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Timer className="w-3.5 h-3.5 text-violet-400" />
                <span>Süre</span>
              </div>
              <div className="font-mono text-lg font-bold text-white mt-1">
                {formatTime(summary.elapsed)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0E1320] border border-white/[0.07]">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Skull className="w-3.5 h-3.5 text-rose-400" />
                <span>Öldürülen Düşman</span>
              </div>
              <div className="font-mono text-lg font-bold text-white mt-1">
                {summary.kills}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-500/[0.08] border border-amber-500/30">
              <div className="flex items-center gap-1.5 text-[11px] text-amber-300/85">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Kazanılan Öz</span>
              </div>
              <div className="font-mono text-lg font-extrabold text-amber-300 mt-1">
                +{summary.essenceEarned} Öz
              </div>
            </div>
          </div>

          {/* Unlocked Biome Notice */}
          {unlockedBiomeDef && (
            <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2.5 text-xs text-emerald-200">
              <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                <strong>Yeni Biyom Açıldı:</strong> {unlockedBiomeDef.name}
              </span>
            </div>
          )}

          {/* Newly Unlocked Achievements */}
          {summary.newAchievements.length > 0 && (
            <div className="mt-4 space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                Açılan Başarımlar
              </div>
              {summary.newAchievements.map((a) => (
                <div
                  key={a.id}
                  className="px-3 py-2 rounded-lg bg-violet-500/10 border border-violet-500/25 flex items-center justify-between text-xs"
                >
                  <span className="flex items-center gap-2 text-slate-100 font-medium">
                    <Trophy className="w-3.5 h-3.5 text-amber-400" />
                    {a.name}
                  </span>
                  <span className="font-mono font-semibold text-amber-300">
                    +{a.rewardEssence} Öz
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-3 mt-6">
            <button
              type="button"
              onClick={() => {
                coreAudio.playUiClick(740);
                onRetry();
              }}
              className="py-3 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-[#0B0E17] font-display font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Tekrar Oyna
            </button>
            <button
              type="button"
              onClick={() => {
                coreAudio.playUiClick(600);
                onBackToHub();
              }}
              className="py-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-slate-200 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Home className="w-4 h-4 text-slate-400" />
              Lobiye Dön
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
