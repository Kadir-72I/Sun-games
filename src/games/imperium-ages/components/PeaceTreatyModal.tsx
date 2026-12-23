import React, { useMemo, useState } from 'react';
import { Check, Coins, Crown, Flag, Scale, Swords, X } from 'lucide-react';
import {
  evaluatePeaceTreaty,
  getCityWarScoreCost,
  getNationProvinces,
  getPeaceDealScoreCost,
  getWarScoreFor,
  isHumanNation,
} from '../engine';
import type { ImperiumGameState, PeaceDealProposal } from '../types';
import { getWorldMap } from '../worldMap';

interface PeaceTreatyModalProps {
  state: ImperiumGameState;
  warId: string;
  onSignPeace: (proposal: PeaceDealProposal) => void;
  onClose: () => void;
}

export const PeaceTreatyModal: React.FC<PeaceTreatyModalProps> = ({
  state,
  warId,
  onSignPeace,
  onClose,
}) => {
  const war = state.wars.find((w) => w.id === warId);
  const { byId } = getWorldMap();

  const targetId = war
    ? war.attackerId === state.playerNationId
      ? war.defenderId
      : war.attackerId
    : '';
  const target = state.nations[targetId];
  const player = state.nations[state.playerNationId];

  const occupiedEnemyProvs = useMemo(() => {
    if (!targetId) return [];
    return Object.values(state.provinces).filter(
      (p) => p.ownerId === targetId && p.controllerId === state.playerNationId,
    );
  }, [state.provinces, targetId, state.playerNationId]);

  const totalEnemyProvs = useMemo(
    () => (targetId ? getNationProvinces(state, targetId).length : 0),
    [state, targetId],
  );
  const fullyOccupied = totalEnemyProvs > 0 && occupiedEnemyProvs.length === totalEnemyProvs;

  const [selectedProvIds, setSelectedProvIds] = useState<string[]>(() =>
    occupiedEnemyProvs.map((p) => p.id),
  );
  const [demandVassal, setDemandVassal] = useState(false);
  const [demandReparations, setDemandReparations] = useState(false);

  if (!war || !target || !player) return null;

  const myScore = Math.round(getWarScoreFor(war, state.playerNationId));
  const proposal: PeaceDealProposal = {
    warId: war.id,
    targetNationId: targetId,
    annexProvinceIds: selectedProvIds,
    demandVassal,
    demandReparations,
  };
  const isTargetHuman = isHumanNation(state, targetId) && targetId !== state.playerNationId;
  const totalCost = getPeaceDealScoreCost(state, proposal);
  const peaceEval = evaluatePeaceTreaty(state, state.playerNationId, proposal);
  const canAccept = isTargetHuman || peaceEval.willAccept;

  const toggleProv = (pid: string) => {
    setSelectedProvIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid],
    );
  };

  const myCasualties =
    war.attackerId === state.playerNationId ? war.attackerCasualties : war.defenderCasualties;
  const enemyCasualties =
    war.attackerId === state.playerNationId ? war.defenderCasualties : war.attackerCasualties;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-400/45 bg-[#091226] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-400/20 bg-[#0c1830] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Scale className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="font-serif text-lg font-bold text-amber-100">
                Barış Antlaşması Konferansı
              </h2>
              <p className="text-xs text-slate-400">
                {player.name} ↔ {target.name} ({occupiedEnemyProvs.length}/{totalEnemyProvs} Şehir İşgalde)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* War Score Meter */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">Savaş Skoru</span>
              <span
                className={`text-base font-extrabold tabular-nums ${
                  myScore >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {myScore > 0 ? `+${myScore}` : myScore} / 100
                {fullyOccupied && ' (TAM İŞGAL — TÜM ÜLKEYİ FETHET!)'}
              </span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${
                  myScore >= 0
                    ? 'bg-gradient-to-r from-amber-400 to-emerald-400'
                    : 'bg-rose-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(4, (myScore + 100) / 2))}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400">
              <span className="flex items-center gap-1">
                <Swords className="h-3.5 w-3.5 text-sky-400" />
                Senin Kayıpların:{' '}
                <strong className="text-slate-200">{myCasualties.toLocaleString('tr-TR')}</strong>
              </span>
              <span className="flex items-center gap-1">
                <Swords className="h-3.5 w-3.5 text-rose-400" />
                Düşman Kayıpları:{' '}
                <strong className="text-rose-200">{enemyCasualties.toLocaleString('tr-TR')}</strong>
              </span>
            </div>
          </div>

          {/* Occupied Cities Selection */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                İşgal Ettiğin Düşman Şehirleri ({occupiedEnemyProvs.length}/{totalEnemyProvs})
              </span>
              {occupiedEnemyProvs.length > 0 && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedProvIds(occupiedEnemyProvs.map((p) => p.id))}
                    className="text-[11px] font-semibold text-amber-300 hover:underline"
                  >
                    Tümünü Seç
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedProvIds([])}
                    className="text-[11px] text-slate-400 hover:underline"
                  >
                    Temizle
                  </button>
                </div>
              )}
            </div>

            {occupiedEnemyProvs.length > 0 ? (
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {occupiedEnemyProvs.map((p) => {
                  const checked = selectedProvIds.includes(p.id);
                  const starCost = getCityWarScoreCost(state, targetId, p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleProv(p.id)}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                        checked
                          ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-semibold">
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded border ${
                            checked
                              ? 'border-emerald-400 bg-emerald-400 text-slate-950'
                              : 'border-slate-600'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        {byId[p.id]?.nameTr ?? p.id}
                        {p.isCapital && (
                          <span className="rounded bg-amber-400/20 px-1 text-[9px] text-amber-300">
                            Başkent
                          </span>
                        )}
                      </span>
                      <span className="font-bold text-amber-300">{starCost} ★</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-center text-xs text-slate-400">
                Henüz işgal ettiğin düşman şehri yok. Ülkeyi fethetmek için şehirlerini tek tek
                ele geçir veya Beyaz Barış (0 ★) imzala.
              </div>
            )}
          </div>

          {/* Extra Demands */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={selectedProvIds.length >= totalEnemyProvs}
              onClick={() => setDemandVassal((v) => !v)}
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                demandVassal
                  ? 'border-purple-400/60 bg-purple-500/20 text-purple-100'
                  : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 disabled:opacity-40'
              }`}
            >
              <span className="flex items-center gap-2 font-semibold">
                <Crown className="h-4 w-4 text-purple-400" />
                Vasal Yap (%15 Haraç)
              </span>
              <span className="font-bold text-amber-300">35 ★</span>
            </button>

            <button
              type="button"
              onClick={() => setDemandReparations((v) => !v)}
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                demandReparations
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                  : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
              }`}
            >
              <span className="flex items-center gap-2 font-semibold">
                <Coins className="h-4 w-4 text-amber-400" />
                Savaş Tazminatı (15 Tur)
              </span>
              <span className="font-bold text-amber-300">12 ★</span>
            </button>
          </div>

          {/* Transparent AI Strategic Peace Decision Breakdown (or Human Player Notice) */}
          {isTargetHuman ? (
            <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs text-amber-100">
              <strong>İnsan Oyuncuyla Barış Masası:</strong> Seçtiğin şartlar karşı oyuncunun üst barındaki <strong>Teklifler</strong> zarfına gönderilecek; karşı oyuncu Kabul Et dediğinde antlaşma yürürlüğe girer!
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 text-xs">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-bold text-slate-300">
                  {target.name} — Yapay Zeka Barış Değerlendirmesi
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold ${
                    peaceEval.willAccept
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {peaceEval.willAccept ? `✓ ${peaceEval.summary}` : `✕ ${peaceEval.summary}`}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {peaceEval.factors.map((f, idx) => (
                  <span
                    key={idx}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                      f.delta >= 0
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                    }`}
                  >
                    {f.label}:{' '}
                    <strong className="tabular-nums">
                      {f.delta > 0 ? `+${f.delta}` : f.delta}
                    </strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#0b152c] px-5 py-3.5">
          <div className="text-xs">
            <span className="text-slate-400">Talep Bedeli: </span>
            <strong className="text-amber-300">{totalCost} ★</strong>
            {!isTargetHuman && (
              <>
                <span className="text-slate-400"> • AI Kararı: </span>
                <strong className={canAccept ? 'text-emerald-400' : 'text-rose-400'}>
                  {canAccept ? `KABUL EDER (+${peaceEval.score})` : `REDDEDER (${peaceEval.score})`}
                </strong>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={!canAccept}
            onClick={() => onSignPeace(proposal)}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Flag className="h-4 w-4" />
            {isTargetHuman
              ? 'OYUNCUYA BARIŞ TEKLİFİ GÖNDER'
              : totalCost === 0
                ? 'BEYAZ BARIŞ İMZALA'
                : selectedProvIds.length === totalEnemyProvs
                  ? 'TÜM ÜLKEYİ İLHAK ET!'
                  : 'BARIŞ ANTLAŞMASINI İMZALA'}
          </button>
        </div>
      </div>
    </div>
  );
};
