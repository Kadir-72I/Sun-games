import React from 'react';
import { Shield, Swords, Trophy, X } from 'lucide-react';
import type { BattleReport, ImperiumGameState } from '../types';
import { NationFlag } from './NationFlag';

interface BattleSummaryToastProps {
  state: ImperiumGameState;
  battle: BattleReport;
  onDismiss: () => void;
}

export const BattleSummaryToast: React.FC<BattleSummaryToastProps> = ({
  state,
  battle,
  onDismiss,
}) => {
  const att = state.nations[battle.attackerId];
  const def = state.nations[battle.defenderId];
  const playerWon =
    (battle.attackerId === state.playerNationId && battle.attackerWon) ||
    (battle.defenderId === state.playerNationId && !battle.attackerWon);

  return (
    <div className="pointer-events-auto absolute left-1/2 top-24 z-30 w-[360px] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-amber-400/55 bg-[#081024]/97 text-xs text-slate-100 shadow-2xl backdrop-blur-md">
      <div
        className={`flex items-center justify-between px-3.5 py-2 ${
          playerWon
            ? 'bg-gradient-to-r from-emerald-900/70 via-amber-900/50 to-slate-900'
            : 'bg-gradient-to-r from-rose-900/75 via-slate-900 to-slate-900'
        }`}
      >
        <div className="flex items-center gap-1.5 font-serif text-xs font-bold text-amber-100">
          {playerWon ? <Trophy className="h-3.5 w-3.5 text-amber-300" /> : <Swords className="h-3.5 w-3.5 text-rose-300" />}
          <span>{battle.provinceName} Muharebesi — {playerWon ? 'ZAFER!' : 'YENİLGİ'}</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded p-0.5 text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 p-3">
        {/* Attacker */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2">
          <div className="flex items-center gap-1.5">
            <NationFlag nationId={battle.attackerId} color={att?.color ?? '#ef4444'} name={att?.name} size="xs" />
            <span className="truncate font-bold text-white">{att?.name ?? battle.attackerId}</span>
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>Saldıran:</span>
            <span className="font-mono text-slate-200">{battle.attackerStart.toLocaleString('tr-TR')}</span>
          </div>
          <div className="flex justify-between text-[10px] text-rose-300">
            <span>Kayıp:</span>
            <span className="font-mono font-bold">-{battle.attackerLosses.toLocaleString('tr-TR')}</span>
          </div>
        </div>

        {/* Defender */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2">
          <div className="flex items-center gap-1.5">
            <NationFlag nationId={battle.defenderId} color={def?.color ?? '#38bdf8'} name={def?.name} size="xs" />
            <span className="truncate font-bold text-white">{def?.name ?? battle.defenderId}</span>
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>Savunan:</span>
            <span className="font-mono text-slate-200">{battle.defenderStart.toLocaleString('tr-TR')}</span>
          </div>
          <div className="flex justify-between text-[10px] text-rose-300">
            <span>Kayıp:</span>
            <span className="font-mono font-bold">-{battle.defenderLosses.toLocaleString('tr-TR')}</span>
          </div>
        </div>
      </div>

      {(battle.terrainBonus > 0 || battle.fortBonus > 0 || battle.encircled || (battle.supplyPenalty ?? 0) > 0) && (
        <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-800/80 bg-slate-950/60 px-3 py-1.5 text-[10px] text-slate-300">
          {battle.terrainBonus > 0 && (
            <span className="flex items-center gap-1">
              <Shield className="h-3 w-3 text-amber-400" />
              Arazi: +%{battle.terrainBonus}
            </span>
          )}
          {battle.fortBonus > 0 && <span>Kale: +%{battle.fortBonus}</span>}
          {battle.encircled && (
            <span className="font-semibold text-amber-300">Kuşatma (-%18 Savunma)</span>
          )}
          {(battle.supplyPenalty ?? 0) > 0 && (
            <span className="font-semibold text-rose-300">İkmal Aşımı (-%{battle.supplyPenalty})</span>
          )}
        </div>
      )}
    </div>
  );
};
