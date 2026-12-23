import { Trophy, RotateCcw, Home, Sparkles, Skull, Swords, Flame, Compass } from 'lucide-react';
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
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 backdrop-blur-md p-6 overflow-y-auto">
      <div className="w-full max-w-xl rounded-3xl bg-gradient-to-b from-[#191228] to-[#0d0a16] border border-amber-400/30 shadow-2xl p-7">
        <div className="text-center">
          <div
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold tracking-widest mb-3 ${
              summary.victory
                ? 'bg-amber-500/20 border border-amber-400/50 text-amber-300'
                : 'bg-rose-500/20 border border-rose-400/45 text-rose-300'
            }`}
          >
            {summary.victory ? <Trophy className="w-4 h-4" /> : <Skull className="w-4 h-4" />}
            {summary.victory ? 'BÖLÜM ZAFERİ!' : 'TUTULMAYA YENİLDİN'}
          </div>

          <h2 className="font-display text-3xl font-extrabold text-white">
            {summary.victory ? 'Güneş Yeniden Doğdu' : 'Savaş Sona Erdi'}
          </h2>
          <p className="text-sm text-amber-200/70 mt-1">
            {hero.name} ({hero.title}) • {biome.name}
          </p>
        </div>

        {/* Core Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
          <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 text-center">
            <Swords className="w-4 h-4 text-sky-400 mx-auto mb-1" />
            <div className="font-mono-num text-base font-bold text-white">
              Dalga {summary.waveReached}
            </div>
            <div className="text-[10px] uppercase text-amber-200/50">
              {formatTime(summary.elapsed)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 text-center">
            <Skull className="w-4 h-4 text-rose-400 mx-auto mb-1" />
            <div className="font-mono-num text-base font-bold text-white">{summary.kills}</div>
            <div className="text-[10px] uppercase text-amber-200/50">Yok Edilen</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 text-center">
            <Flame className="w-4 h-4 text-orange-400 mx-auto mb-1" />
            <div className="font-mono-num text-base font-bold text-white">
              {summary.damageDealt.toLocaleString('tr-TR')}
            </div>
            <div className="text-[10px] uppercase text-amber-200/50">Toplam Hasar</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-center">
            <Sparkles className="w-4 h-4 text-amber-400 mx-auto mb-1" />
            <div className="font-mono-num text-base font-extrabold text-amber-300">
              +{summary.essenceEarned}
            </div>
            <div className="text-[10px] uppercase text-amber-200/70">Güneş Özü</div>
          </div>
        </div>

        {/* Unlocked Biome Notice */}
        {unlockedBiomeDef && (
          <div className="mt-4 p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center gap-3 text-sm text-emerald-200">
            <Compass className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <strong>Yeni Biyom Açıldı:</strong> {unlockedBiomeDef.name} ({unlockedBiomeDef.subtitle})
            </div>
          </div>
        )}

        {/* Newly Unlocked Achievements */}
        {summary.newAchievements.length > 0 && (
          <div className="mt-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
              Kazanılan Yeni Başarımlar
            </div>
            {summary.newAchievements.map((a) => (
              <div
                key={a.id}
                className="px-3.5 py-2.5 rounded-xl bg-amber-500/12 border border-amber-400/35 flex items-center justify-between text-xs"
              >
                <span className="flex items-center gap-2 text-amber-100 font-semibold">
                  <Trophy className="w-4 h-4 text-amber-400" />
                  {a.name}
                </span>
                <span className="font-mono-num font-bold text-amber-300">
                  +{a.rewardEssence} Öz
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Buttons */}
        <div className="grid grid-cols-2 gap-3 mt-6">
          <button
            type="button"
            onClick={() => {
              coreAudio.playUiClick(740);
              onRetry();
            }}
            className="py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-stone-950 font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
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
            className="py-3.5 rounded-2xl bg-white/8 hover:bg-amber-500/15 border border-white/15 hover:border-amber-400/40 text-amber-100 font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Home className="w-4 h-4 text-amber-400" />
            Sığınağa Dön (Güneş Ocağı)
          </button>
        </div>
      </div>
    </div>
  );
}
