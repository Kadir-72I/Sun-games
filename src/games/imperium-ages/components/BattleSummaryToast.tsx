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
    <div className="pointer-events-auto absolute left-1/2 top-16 z-30 w-[356px] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-white/[0.1] bg-[#131B2E]/96 text-xs text-slate-100 shadow-2xl backdrop-blur-md">
      <div
        className={`flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2 ${
          playerWon ? 'bg-[#10B981]/12' : 'bg-[#EF4444]/12'
        }`}
      >
        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
          {playerWon ? <Trophy className="h-3.5 w-3.5 text-[#D4A351]" /> : <Swords className="h-3.5 w-3.5 text-[#EF4444]" />}
          <span>{battle.provinceName} Muharebesi — {playerWon ? 'Zafer' : 'Yenilgi'}</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded p-0.5 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2.5 p-3">
        {/* Attacker */}
        <div className="rounded-lg border border-white/[0.06] bg-[#182235] p-2">
          <div className="flex items-center gap-1.5">
            <NationFlag nationId={battle.attackerId} color={att?.color ?? '#ef4444'} name={att?.name} size="xs" />
            <span className="truncate font-semibold text-white">{att?.name ?? battle.attackerId}</span>
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>Saldıran</span>
            <span className="font-mono text-slate-200 tabular-nums">{battle.attackerStart.toLocaleString('tr-TR')}</span>
          </div>
          <div className="flex justify-between text-[10px] text-[#EF4444]">
            <span>Kayıp</span>
            <span className="font-mono font-bold tabular-nums">-{battle.attackerLosses.toLocaleString('tr-TR')}</span>
          </div>
        </div>

        {/* Defender */}
        <div className="rounded-lg border border-white/[0.06] bg-[#182235] p-2">
          <div className="flex items-center gap-1.5">
            <NationFlag nationId={battle.defenderId} color={def?.color ?? '#38bdf8'} name={def?.name} size="xs" />
            <span className="truncate font-semibold text-white">{def?.name ?? battle.defenderId}</span>
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>Savunan</span>
            <span className="font-mono text-slate-200 tabular-nums">{battle.defenderStart.toLocaleString('tr-TR')}</span>
          </div>
          <div className="flex justify-between text-[10px] text-[#EF4444]">
            <span>Kayıp</span>
            <span className="font-mono font-bold tabular-nums">-{battle.defenderLosses.toLocaleString('tr-TR')}</span>
          </div>
        </div>
      </div>

      {(battle.terrainBonus > 0 || battle.fortBonus > 0 || battle.encircled || (battle.supplyPenalty ?? 0) > 0) && (
        <div className="flex flex-wrap items-center justify-center gap-3 border-t border-white/[0.06] bg-[#0F172A]/80 px-3 py-1.5 text-[10px] text-slate-300">
          {battle.terrainBonus > 0 && (
            <span className="flex items-center gap-1">
              <Shield className="h-3 w-3 text-[#D4A351]" />
              Arazi +% {battle.terrainBonus}
            </span>
          )}
          {battle.fortBonus > 0 && <span>Kale +%{battle.fortBonus}</span>}
          {battle.encircled && (
            <span className="font-semibold text-[#D4A351]">Kuşatma (-%18 Savunma)</span>
          )}
          {(battle.supplyPenalty ?? 0) > 0 && (
            <span className="font-semibold text-[#EF4444]">İkmal Aşımı (-%{battle.supplyPenalty})</span>
          )}
        </div>
      )}
    </div>
  );
};
