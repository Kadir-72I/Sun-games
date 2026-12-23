import React, { useMemo } from 'react';
import { Crown, Radiation, Trophy, X } from 'lucide-react';
import { getGreatPowersRanking } from '../engine';
import type { ImperiumGameState } from '../types';
import { NationFlag } from './NationFlag';

interface GreatPowersModalProps {
  state: ImperiumGameState;
  onSelectNation: (nationId: string) => void;
  onClose: () => void;
}

export const GreatPowersModal: React.FC<GreatPowersModalProps> = ({
  state,
  onSelectNation,
  onClose,
}) => {
  const rows = useMemo(() => getGreatPowersRanking(state), [state]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-400/45 bg-[#081024] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-amber-400/20 bg-[#0b152c] px-5 py-3.5">
          <div className="flex items-center gap-2 font-serif text-lg font-bold text-amber-100">
            <Trophy className="h-5 w-5 text-amber-400" />
            Büyük Güçler Sıralaması (Top 12)
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-4">
          {rows.map((r, idx) => {
            const isPlayer = r.nationId === state.playerNationId;
            return (
              <button
                key={r.nationId}
                type="button"
                onClick={() => {
                  onClose();
                  onSelectNation(r.nationId);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                  isPlayer
                    ? 'border-amber-400/70 bg-amber-400/15'
                    : 'border-slate-800 bg-slate-950/75 hover:border-amber-400/40 hover:bg-slate-900'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-black ${
                      idx === 0
                        ? 'bg-amber-400 text-slate-950'
                        : idx < 3
                          ? 'bg-slate-700 text-amber-200'
                          : 'bg-slate-900 text-slate-400'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <NationFlag nationId={r.nationId} color={r.color} name={r.name} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate font-serif text-sm font-bold text-white">
                      {idx < 8 && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                      <span className="truncate">{r.name}</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {r.provinces} Şehir • Eko {r.economy.toLocaleString('tr-TR')} • Tek Sv.{r.techLevel}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {r.nukes > 0 && (
                    <span className="flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                      <Radiation className="h-3 w-3" /> {r.nukes}
                    </span>
                  )}
                  <span className="font-mono text-sm font-extrabold text-amber-200">
                    {r.score.toLocaleString('tr-TR')}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
