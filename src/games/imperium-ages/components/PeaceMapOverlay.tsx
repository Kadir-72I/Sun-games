import React from 'react';
import { Check, Coins, Crown, Star, X } from 'lucide-react';
import {
  evaluatePeaceTreaty,
  getCoalitionAlliesAgainst,
  getCoalitionWarScore,
  getPeaceDealScoreCost,
} from '../engine';
import type { ImperiumGameState, PeaceDealProposal } from '../types';
import { NationFlag } from './NationFlag';

interface PeaceMapOverlayProps {
  state: ImperiumGameState;
  warId: string;
  allocations: Record<string, string>; // provId -> recipientNationId
  activeRecipientId: string;
  demandVassal: boolean;
  demandReparations: boolean;
  onSelectRecipient: (nationId: string) => void;
  onToggleVassal: () => void;
  onToggleReparations: () => void;
  onAssignAllOccupied: () => void;
  onAnnexAllToRecipient: () => void;
  onClearSelection: () => void;
  onSubmit: (proposal: PeaceDealProposal) => void;
  onCancel: () => void;
}

export const PeaceMapOverlay: React.FC<PeaceMapOverlayProps> = ({
  state,
  warId,
  allocations,
  activeRecipientId,
  demandVassal,
  demandReparations,
  onSelectRecipient,
  onToggleVassal,
  onToggleReparations,
  onAssignAllOccupied,
  onAnnexAllToRecipient,
  onClearSelection,
  onSubmit,
  onCancel,
}) => {
  const war = state.wars.find((w) => w.id === warId);
  if (!war) return null;
  const playerId = state.playerNationId;
  const enemyId = war.attackerId === playerId ? war.defenderId : war.attackerId;
  const enemy = state.nations[enemyId];
  const player = state.nations[playerId];
  if (!enemy || !player) return null;

  const allies = getCoalitionAlliesAgainst(state, playerId, enemyId);
  const recipients = [playerId, ...allies];

  const annexProvinceIds: string[] = [];
  const allyTransfers: Record<string, string> = {};
  for (const [pid, recId] of Object.entries(allocations)) {
    if (recId === playerId) annexProvinceIds.push(pid);
    else allyTransfers[pid] = recId;
  }

  const totalStars = Math.max(0, Math.round(getCoalitionWarScore(state, warId, playerId)));
  const deal: PeaceDealProposal = {
    warId,
    targetNationId: enemyId,
    annexProvinceIds,
    allyTransfers,
    demandVassal,
    demandReparations,
  };
  const usedStars = getPeaceDealScoreCost(state, deal);
  const ev = evaluatePeaceTreaty(state, playerId, deal);
  const activeRec = state.nations[activeRecipientId] ?? player;

  return (
    <div className="pointer-events-auto absolute left-1/2 top-16 z-30 w-[740px] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-white/[0.1] bg-[#131B2E]/96 px-4 py-3 text-xs text-slate-100 shadow-2xl backdrop-blur-md">
      {/* Row 1: Title + Coalition Stars + AI Accept Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <NationFlag nationId={enemyId} color={enemy.color} name={enemy.name} size="md" />
          <div>
            <div className="text-sm font-bold text-white">
              Barış Konferansı — {enemy.name}
            </div>
            <div className="text-[10px] text-slate-400">
              Alıcıyı seç ve haritada <strong className="text-slate-200">{enemy.name}</strong> şehirlerine tıkla →{' '}
              <strong style={{ color: activeRec.color }}>{activeRec.name}</strong> rengiyle işaretlenir
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 rounded-lg border border-[#D4A351]/35 bg-[#D4A351]/12 px-2.5 py-1 font-mono text-xs font-bold text-[#D4A351] tabular-nums">
            <Star className="h-3.5 w-3.5 fill-[#D4A351] text-[#D4A351]" />
            {usedStars} / {totalStars}
          </span>
          <span
            className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
              ev.willAccept
                ? 'bg-[#10B981]/15 text-[#10B981]'
                : 'bg-[#EF4444]/15 text-[#EF4444]'
            }`}
          >
            {ev.summary}
          </span>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
            title="Barış Konferansından Çık"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Row 2: Recipient Selector Tabs (Player + ALL Coalition Allies!) */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Toprak Alıcısı:
        </span>
        {recipients.map((rid) => {
          const rn = state.nations[rid];
          if (!rn) return null;
          const active = rid === activeRecipientId;
          const count = Object.values(allocations).filter((v) => v === rid).length;
          return (
            <button
              key={rid}
              type="button"
              onClick={() => onSelectRecipient(rid)}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                active
                  ? 'border-[#D4A351]/60 bg-[#D4A351]/15 text-[#D4A351]'
                  : 'border-white/[0.06] bg-[#182235] text-slate-300 hover:bg-white/[0.08]'
              }`}
            >
              <NationFlag nationId={rid} color={rn.color} name={rn.name} size="xs" />
              <span>{rid === playerId ? `${rn.name} (Sen)` : `${rn.name} (Müttefik)`}</span>
              <span className="rounded bg-[#0F172A] px-1.5 font-mono text-[10px] text-[#D4A351] tabular-nums">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Row 3: Quick Actions + Sign */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onAssignAllOccupied}
            className="rounded-lg border border-white/[0.08] bg-[#182235] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]"
          >
            Tüm İşgalleri Dağıt
          </button>
          <button
            type="button"
            onClick={onAnnexAllToRecipient}
            className="rounded-lg border border-white/[0.08] bg-[#182235] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]"
          >
            Tümünü {activeRec.name}’ye Ver
          </button>
          <button
            type="button"
            onClick={onClearSelection}
            className="rounded-lg border border-white/[0.06] bg-[#0F172A] px-2 py-1 text-[11px] font-medium text-slate-400 transition hover:text-white"
          >
            Temizle ({Object.keys(allocations).length})
          </button>
          <button
            type="button"
            onClick={onToggleReparations}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
              demandReparations
                ? 'border-[#D4A351]/60 bg-[#D4A351]/15 text-[#D4A351]'
                : 'border-white/[0.06] bg-[#182235] text-slate-300'
            }`}
          >
            <Coins className="h-3 w-3" /> Tazminat
          </button>
          <button
            type="button"
            onClick={onToggleVassal}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
              demandVassal
                ? 'border-[#D4A351]/60 bg-[#D4A351]/15 text-[#D4A351]'
                : 'border-white/[0.06] bg-[#182235] text-slate-300'
            }`}
          >
            <Crown className="h-3 w-3" /> Vasal Yap
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSubmit(deal)}
          className="flex items-center gap-1.5 rounded-lg bg-[#D4A351] px-4 py-1.5 text-xs font-bold text-[#0B1120] transition hover:bg-[#E0B468]"
        >
          <Check className="h-3.5 w-3.5" />
          Antlaşmayı İmzala
        </button>
      </div>
    </div>
  );
};
