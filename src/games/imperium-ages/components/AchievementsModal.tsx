import React, { useState } from 'react';
import { Award, CheckCircle2, Lock, Trophy, X } from 'lucide-react';
import { IMPERIUM_ACHIEVEMENTS } from '../scenarios';

interface AchievementsModalProps {
  unlockedIds: string[];
  onClose: () => void;
}

export const AchievementsModal: React.FC<AchievementsModalProps> = ({ unlockedIds, onClose }) => {
  const [filter, setFilter] = useState<'Tümü' | 'Fetih' | 'Diplomasi' | 'Ekonomi' | 'Özel'>('Tümü');
  const unlockedSet = new Set(unlockedIds);
  const total = IMPERIUM_ACHIEVEMENTS.length;
  const count = IMPERIUM_ACHIEVEMENTS.filter((a) => unlockedSet.has(a.id)).length;
  const pct = Math.round((count / Math.max(1, total)) * 100);

  const visible = IMPERIUM_ACHIEVEMENTS.filter((a) => filter === 'Tümü' || a.category === filter);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
      <div className="flex h-[min(84vh,680px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-400/45 bg-[#081024] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-400/20 bg-[#0b152c] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/45 bg-amber-400/15 text-amber-300">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-bold text-amber-100">
                İmparatorluk Başarımları & Madalyalar
              </h2>
              <p className="text-xs text-slate-400">
                Açılan: <strong className="text-amber-300">{count} / {total}</strong> (%{pct})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Progress + Category Filter */}
        <div className="border-b border-slate-800 bg-slate-950/60 px-5 py-3">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-gradient-to-r from-amber-500 via-yellow-400 to-emerald-400 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(['Tümü', 'Fetih', 'Diplomasi', 'Ekonomi', 'Özel'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                  filter === cat
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        <div className="grid flex-1 grid-cols-1 gap-2.5 overflow-y-auto p-5 sm:grid-cols-2">
          {visible.map((ach) => {
            const done = unlockedSet.has(ach.id);
            return (
              <div
                key={ach.id}
                className={`flex items-start gap-3 rounded-xl border p-3.5 transition ${
                  done
                    ? 'border-amber-400/55 bg-gradient-to-br from-amber-500/15 to-slate-900/90 shadow-lg'
                    : 'border-slate-800 bg-slate-900/55 opacity-70'
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                    done
                      ? 'border-amber-300 bg-amber-400/20 text-amber-300'
                      : 'border-slate-700 bg-slate-950 text-slate-500'
                  }`}
                >
                  {done ? <Award className="h-5 w-5" /> : <Lock className="h-4 w-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-serif text-sm font-bold text-white">{ach.name}</span>
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                        {ach.category}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-300">{ach.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
