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
    <div className="pointer-events-auto absolute left-1/2 top-14 z-30 w-[740px] max-w-[calc(100vw-1.5rem)] -translate-x-1/2 overflow-hidden rounded-2xl border-2 border-amber-400/75 bg-[#081024]/97 px-4 py-3 text-xs text-slate-100 shadow-2xl backdrop-blur-md">
      {/* Row 1: Title + Coalition Stars + AI Accept Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <NationFlag nationId={enemyId} color={enemy.color} name={enemy.name} size="md" />
          <div>
            <div className="font-serif text-sm font-bold text-amber-100">
              Koalisyon Barış Konferansı — {enemy.name}
            </div>
            <div className="text-[10px] text-slate-300">
              Aşağıdan alıcıyı seç, haritada <strong>{enemy.name}</strong>’nin herhangi bir şehrine tıkla →{' '}
              <strong style={{ color: activeRec.color }}>{activeRec.name}</strong> rengiyle boyanır!
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-400/15 px-2.5 py-1 font-mono text-xs font-extrabold text-amber-200">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            {usedStars} / {totalStars} Yıldız
          </span>
          <span
            className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
              ev.willAccept
                ? 'bg-emerald-500/25 text-emerald-200'
                : 'bg-rose-500/25 text-rose-200'
            }`}
          >
            {ev.summary}
          </span>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            title="Barış Konferansından Çık"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Row 2: Recipient Selector Tabs (Player + ALL Coalition Allies!) */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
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
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                active
                  ? 'border-amber-300 bg-amber-400/25 text-amber-100 shadow'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <NationFlag nationId={rid} color={rn.color} name={rn.name} size="xs" />
              <span>{rid === playerId ? `${rn.name} (Sen)` : `${rn.name} (Müttefik)`}</span>
              <span className="rounded bg-slate-950/70 px-1 font-mono text-[10px] text-amber-200">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Row 3: Quick Actions + Sign */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onAssignAllOccupied}
            className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold text-amber-100 hover:bg-amber-400/25"
          >
            Tüm İşgalleri Dağıt
          </button>
          <button
            type="button"
            onClick={onAnnexAllToRecipient}
            className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-100 hover:bg-sky-500/25"
          >
            Tümünü {activeRec.name}’ye Ver
          </button>
          <button
            type="button"
            onClick={onClearSelection}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:bg-slate-800"
          >
            Temizle ({Object.keys(allocations).length})
          </button>
          <button
            type="button"
            onClick={onToggleReparations}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
              demandReparations
                ? 'border-amber-400 bg-amber-400/20 text-amber-100'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            <Coins className="h-3 w-3" /> Tazminat
          </button>
          <button
            type="button"
            onClick={onToggleVassal}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
              demandVassal
                ? 'border-purple-400 bg-purple-500/25 text-purple-100'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            <Crown className="h-3 w-3" /> Vasal Yap
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSubmit(deal)}
          className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-1.5 text-xs font-extrabold text-slate-950 shadow hover:brightness-110"
        >
          <Check className="h-3.5 w-3.5" />
          Antlaşmayı İmzala
        </button>
      </div>
    </div>
  );
};
