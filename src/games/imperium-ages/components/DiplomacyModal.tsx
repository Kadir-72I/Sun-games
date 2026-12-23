import React, { useMemo, useState } from 'react';
import {
  Crown,
  Flag,
  Gift,
  Handshake,
  Search,
  Shield,
  Sparkles,
  Swords,
  ThumbsDown,
  ThumbsUp,
  TriangleAlert,
  X,
} from 'lucide-react';
import {
  areAtWar,
  buildNationProvinceIndex,
  evaluateAccessOffer,
  evaluateAllianceOffer,
  evaluateAllyCall,
  evaluatePactOffer,
  evaluateUltimatum,
  findWarBetween,
  getArmyStrengthTier,
  getNationProvinces,
  getRelation,
  getWarScoreFor,
  isHumanNation,
} from '../engine';
import type { ImperiumGameState } from '../types';
import { getWorldMap } from '../worldMap';
import { NationFlag } from './NationFlag';

interface DiplomacyModalProps {
  state: ImperiumGameState;
  initialTargetId?: string | null;
  onAction: (
    targetId: string,
    action:
      | 'improve'
      | 'insult'
      | 'gift'
      | 'pact'
      | 'alliance'
      | 'ultimatum'
      | 'military_access'
      | 'fund_rebels'
      | 'annex_vassal',
  ) => void;
  onTradePact: (targetId: string) => void;
  onToggleEmbargo: (targetId: string) => void;
  onSendUltimatum: (targetId: string, kind: 'annex_border' | 'vassalize') => void;
  onCallAlly: (allyId: string, enemyId: string) => void;
  onDeclareWar: (targetId: string) => void;
  onOpenPeace: (warId: string) => void;
  onFocusNation: (nationId: string) => void;
  onClose: () => void;
}

export const DiplomacyModal: React.FC<DiplomacyModalProps> = ({
  state,
  initialTargetId,
  onAction,
  onTradePact,
  onToggleEmbargo,
  onSendUltimatum,
  onCallAlly,
  onDeclareWar,
  onOpenPeace,
  onFocusNation,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const player = state.nations[state.playerNationId];

  // Determine direct neighbor nation IDs for sorting convenience
  const neighborNationIds = useMemo(() => {
    const { byId } = getWorldMap();
    const set = new Set<string>();
    const myProvs = getNationProvinces(state, state.playerNationId);
    for (const p of myProvs) {
      for (const nid of byId[p.id]?.neighbors ?? []) {
        const owner = state.provinces[nid]?.ownerId;
        if (owner && owner !== state.playerNationId) set.add(owner);
      }
    }
    return set;
  }, [state]);

  const provIndex = useMemo(() => buildNationProvinceIndex(state), [state]);

  const sortedNations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return Object.values(state.nations)
      .filter((n) => !n.eliminated && n.id !== state.playerNationId)
      .filter((n) => !q || n.name.toLowerCase().includes(q))
      .map((n) => {
        const war = findWarBetween(state, state.playerNationId, n.id);
        const rel = getRelation(state, state.playerNationId, n.id);
        const isNeighbor = neighborNationIds.has(n.id);
        const provCount = provIndex.owned[n.id]?.length ?? 0;
        const army = provIndex.armies[n.id] ?? 0;
        const rank =
          (war ? 1000 : 0) +
          (rel.allied ? 500 : 0) +
          (isNeighbor ? 250 : 0) +
          provCount * 5;
        return { nation: n, war, rel, isNeighbor, provCount, army, rank };
      })
      .sort((a, b) => b.rank - a.rank);
  }, [state, search, neighborNationIds, provIndex]);

  const [selectedId, setSelectedId] = useState<string>(
    initialTargetId && initialTargetId !== state.playerNationId
      ? initialTargetId
      : sortedNations[0]?.nation.id ?? '',
  );

  const selected =
    sortedNations.find((x) => x.nation.id === selectedId) ?? sortedNations[0] ?? null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex h-[min(82vh,680px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#081022] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-400/20 bg-[#0b152c] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Handshake className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="font-serif text-lg font-bold text-amber-100">
                Diplomasi & Dış İlişkiler
              </h2>
              <p className="text-xs text-slate-400">
                Mevcut Diplomasi Puanı:{' '}
                <strong className="text-sky-300">{player?.diplomacyPoints ?? 0}</strong> • Aktif
                Savaşlar:{' '}
                <strong className="text-rose-300">
                  {
                    state.wars.filter(
                      (w) =>
                        w.attackerId === state.playerNationId ||
                        w.defenderId === state.playerNationId,
                    ).length
                  }
                </strong>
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

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[290px_1fr]">
          {/* Left: Nation List */}
          <div className="flex min-h-0 flex-col border-r border-slate-800 bg-slate-950/50">
            <div className="border-b border-slate-800 p-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Devlet ara..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {sortedNations.map(({ nation, war, rel, isNeighbor, provCount }) => {
                const isSel = selected?.nation.id === nation.id;
                return (
                  <button
                    key={nation.id}
                    type="button"
                    onClick={() => setSelectedId(nation.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                      isSel
                        ? 'border-amber-400/60 bg-amber-400/15'
                        : 'border-transparent bg-slate-900/50 hover:border-slate-700 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <NationFlag nationId={nation.id} color={nation.color} name={nation.name} size="xs" />
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-white">
                          {nation.name}
                          {isHumanNation(state, nation.id) && (
                            <span className="ml-1.5 rounded bg-amber-400/20 px-1 py-0.5 text-[9px] font-extrabold text-amber-300">
                              OYUNCU
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span>{provCount} şehir</span>
                          {isNeighbor && <span className="text-amber-300">• Komşu</span>}
                          {nation.vassalOf === state.playerNationId && (
                            <span className="text-purple-300">• Vasal</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {war ? (
                        <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                          SAVAŞ
                        </span>
                      ) : rel.allied ? (
                        <span className="rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                          MÜTTEFİK
                        </span>
                      ) : (
                        <span
                          className={`font-bold tabular-nums ${
                            rel.score >= 20
                              ? 'text-emerald-400'
                              : rel.score <= -20
                                ? 'text-rose-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {rel.score > 0 ? `+${rel.score}` : rel.score}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Selected Nation Detail & Actions */}
          <div className="overflow-y-auto p-5">
            {selected ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                  <div className="flex items-center gap-3">
                    <NationFlag nationId={selected.nation.id} color={selected.nation.color} name={selected.nation.name} size="lg" />
                    <div>
                      <h3 className="font-serif text-xl font-bold text-white">
                        {selected.nation.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span>{selected.nation.ideology}</span>
                        <span>• Teknoloji Sv.{selected.nation.techLevel}</span>
                        {selected.nation.vassalOf && (
                          <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-purple-200">
                            Vasal ({state.nations[selected.nation.vassalOf]?.name})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onFocusNation(selected.nation.id);
                      onClose();
                    }}
                    className="rounded-lg border border-amber-400/35 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/20"
                  >
                    Haritada Göster
                  </button>
                </div>

                {/* Comparison Stats */}
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <div className="text-[11px] text-slate-400">Şehir Sayısı</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-white">
                      {selected.provCount}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <div className="text-[11px] text-slate-400">Tahmini Ordu</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-rose-300">
                      {getArmyStrengthTier(selected.army)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <div className="text-[11px] text-slate-400">İlişki Skoru</div>
                    <div
                      className={`mt-1 text-lg font-bold tabular-nums ${
                        selected.rel.score >= 20
                          ? 'text-emerald-400'
                          : selected.rel.score <= -20
                            ? 'text-rose-400'
                            : 'text-amber-200'
                      }`}
                    >
                      {selected.rel.score > 0 ? `+${selected.rel.score}` : selected.rel.score} / 100
                    </div>
                  </div>
                </div>

                {/* Active Treaties Strip */}
                <div className="flex flex-wrap gap-2 text-xs">
                  {selected.war && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/20 px-3 py-1 font-bold text-rose-200">
                      <Swords className="h-3.5 w-3.5" />
                      Aktif Savaş • Skorun:{' '}
                      {Math.round(getWarScoreFor(selected.war, state.playerNationId))}
                    </span>
                  )}
                  {selected.rel.allied && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/20 px-3 py-1 font-bold text-sky-200">
                      <Crown className="h-3.5 w-3.5" /> Müttefik
                    </span>
                  )}
                  {selected.rel.nonAggressionUntilTurn > state.turn && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-emerald-200">
                      <Shield className="h-3.5 w-3.5" /> Saldırmazlık Paktı (
                      {selected.rel.nonAggressionUntilTurn - state.turn} tur)
                    </span>
                  )}
                  {selected.rel.truceUntilTurn > state.turn && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-amber-200">
                      Ateşkes ({selected.rel.truceUntilTurn - state.turn} tur)
                    </span>
                  )}
                  {(selected.rel.militaryAccessUntilTurn ?? 0) > state.turn && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-teal-400/40 bg-teal-500/15 px-3 py-1 text-teal-200">
                      Askeri Geçiş İzni ({(selected.rel.militaryAccessUntilTurn ?? 0) - state.turn} tur)
                    </span>
                  )}
                  {selected.nation.vassalOf === state.playerNationId && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/50 bg-purple-500/20 px-3 py-1 font-bold text-purple-200">
                      Senin Vasalın
                    </span>
                  )}
                  {(selected.rel.tradePactUntilTurn ?? 0) >= state.turn && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 py-1 font-semibold text-amber-200">
                      Ticaret Anlaşması ({(selected.rel.tradePactUntilTurn ?? 0) - state.turn} tur)
                    </span>
                  )}
                  {selected.rel.embargoBy?.includes(state.playerNationId) && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/20 px-3 py-1 font-bold text-rose-200">
                      Ambargo Altında
                    </span>
                  )}
                </div>

                {/* Diplomatic Actions Grid */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => onAction(selected.nation.id, 'improve')}
                    className="flex items-center justify-between rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-left transition hover:bg-emerald-500/20"
                  >
                    <span className="flex items-center gap-2 font-semibold text-emerald-200">
                      <ThumbsUp className="h-4 w-4" /> İlişki Geliştir
                    </span>
                    <span className="text-[11px] text-emerald-300/80">1 Dip.</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onAction(selected.nation.id, 'gift')}
                    className="flex items-center justify-between rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-left transition hover:bg-amber-500/20"
                  >
                    <span className="flex items-center gap-2 font-semibold text-amber-200">
                      <Gift className="h-4 w-4" /> Hediye Gönder (+28)
                    </span>
                    <span className="text-[11px] text-amber-300/80">250 Altın</span>
                  </button>

                  {(() => {
                    const isTargetHuman = isHumanNation(state, selected.nation.id);
                    const pactEval = evaluatePactOffer(state, state.playerNationId, selected.nation.id);
                    const allyEval = evaluateAllianceOffer(state, state.playerNationId, selected.nation.id);
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => onAction(selected.nation.id, 'pact')}
                          className="flex items-center justify-between rounded-xl border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 text-left transition hover:bg-sky-500/20"
                        >
                          <span className="flex items-center gap-2 font-semibold text-sky-200">
                            <Shield className="h-4 w-4" /> Saldırmazlık Paktı
                          </span>
                          <span className="flex items-center gap-1.5 text-[10px]">
                            <span className="text-sky-300/80">2 Dip.</span>
                            {isTargetHuman ? (
                              <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-extrabold text-amber-200">
                                Teklif
                              </span>
                            ) : (
                              pactEval.canPropose && (
                                <span
                                  className={`rounded px-1.5 py-0.5 font-extrabold ${
                                    pactEval.willAccept
                                      ? 'bg-emerald-500/25 text-emerald-300'
                                      : 'bg-rose-500/25 text-rose-300'
                                  }`}
                                >
                                  {pactEval.willAccept ? `✓ +${pactEval.score}` : `✕ ${pactEval.score}`}
                                </span>
                              )
                            )}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onAction(selected.nation.id, 'alliance')}
                          className="flex items-center justify-between rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3.5 py-2.5 text-left transition hover:bg-indigo-500/25"
                        >
                          <span className="flex items-center gap-2 font-semibold text-indigo-200">
                            <Sparkles className="h-4 w-4" /> İttifak Kur
                          </span>
                          <span className="flex items-center gap-1.5 text-[10px]">
                            <span className="text-indigo-300/80">3 Dip.</span>
                            {isTargetHuman ? (
                              <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-extrabold text-amber-200">
                                Teklif
                              </span>
                            ) : (
                              allyEval.canPropose && (
                                <span
                                  className={`rounded px-1.5 py-0.5 font-extrabold ${
                                    allyEval.willAccept
                                      ? 'bg-emerald-500/25 text-emerald-300'
                                      : 'bg-rose-500/25 text-rose-300'
                                  }`}
                                >
                                  {allyEval.willAccept ? `✓ +${allyEval.score}` : `✕ ${allyEval.score}`}
                                </span>
                              )
                            )}
                          </span>
                        </button>
                      </>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() => onAction(selected.nation.id, 'insult')}
                    className="flex items-center justify-between rounded-xl border border-orange-500/35 bg-orange-500/10 px-3.5 py-2.5 text-left transition hover:bg-orange-500/20"
                  >
                    <span className="flex items-center gap-2 font-semibold text-orange-200">
                      <ThumbsDown className="h-4 w-4" /> Diplomatik Hakaret
                    </span>
                    <span className="text-[11px] text-orange-300/80">1 Dip. (-35 İl.)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onTradePact(selected.nation.id)}
                    className="flex items-center justify-between rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-left transition hover:bg-amber-500/20"
                  >
                    <span className="flex items-center gap-2 font-semibold text-amber-200">
                      <Handshake className="h-4 w-4" /> Ticaret Anlaşması (+%8 Gelir)
                    </span>
                    <span className="text-[11px] text-amber-300/80">2 Dip. • 18 Tur</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleEmbargo(selected.nation.id)}
                    className="flex items-center justify-between rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-left transition hover:bg-rose-500/20"
                  >
                    <span className="flex items-center gap-2 font-semibold text-rose-200">
                      <TriangleAlert className="h-4 w-4" />{' '}
                      {selected.rel.embargoBy?.includes(state.playerNationId)
                        ? 'Ambargoyu Kaldır'
                        : 'Ekonomik Ambargo Uygula'}
                    </span>
                    <span className="text-[11px] text-rose-300/80">1 Dip. (-%12 Gelir)</span>
                  </button>

                  {/* AoH2 Ultimatum Section (Demand Border Cities or Vassalization!) */}
                  {!selected.war && !selected.rel.allied && (() => {
                    const borderUlt = evaluateUltimatum(state, state.playerNationId, selected.nation.id, 'annex_border');
                    const vassalUlt = evaluateUltimatum(state, state.playerNationId, selected.nation.id, 'vassalize');
                    return (
                      <div className="sm:col-span-2 rounded-xl border border-purple-400/40 bg-purple-950/35 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-xs font-extrabold text-purple-200">
                            <TriangleAlert className="h-4 w-4 text-purple-400" />
                            AoH2 Ültimatom Diplomasisi (3 Dip. Puanı)
                          </span>
                          <span className="font-mono text-[11px] font-bold text-amber-300">
                            Güç Oranın: {Math.max(borderUlt.powerRatio, vassalUlt.powerRatio)}x
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300">
                          Üstün ordunla komşunu korkut! Kabul ederse savaşmadan boyun eğer; reddederse <strong>otomatik savaş</strong> başlar.
                        </p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <button
                            type="button"
                            disabled={!borderUlt.canSend}
                            onClick={() => onSendUltimatum(selected.nation.id, 'annex_border')}
                            className="flex flex-col items-start rounded-lg border border-purple-400/45 bg-purple-500/20 px-3 py-2 text-left transition hover:bg-purple-500/35 disabled:opacity-45"
                          >
                            <div className="flex w-full items-center justify-between text-xs font-bold text-white">
                              <span>Sınır Şehirlerini İste ({borderUlt.borderCityIds.length})</span>
                              <span className={borderUlt.willSubmit ? 'text-emerald-300' : 'text-rose-300'}>
                                {borderUlt.willSubmit ? 'Korkuyor ✓' : 'Direnebilir ⚔'}
                              </span>
                            </div>
                            <span className="mt-0.5 text-[10px] text-purple-200/80">{borderUlt.summary}</span>
                          </button>

                          <button
                            type="button"
                            disabled={!vassalUlt.canSend}
                            onClick={() => onSendUltimatum(selected.nation.id, 'vassalize')}
                            className="flex flex-col items-start rounded-lg border border-fuchsia-400/45 bg-fuchsia-500/20 px-3 py-2 text-left transition hover:bg-fuchsia-500/35 disabled:opacity-45"
                          >
                            <div className="flex w-full items-center justify-between text-xs font-bold text-white">
                              <span>Vasal Olmaya Zorla</span>
                              <span className={vassalUlt.willSubmit ? 'text-emerald-300' : 'text-rose-300'}>
                                {vassalUlt.willSubmit ? 'Korkuyor ✓' : 'Direnebilir ⚔'}
                              </span>
                            </div>
                            <span className="mt-0.5 text-[10px] text-fuchsia-200/80">{vassalUlt.summary}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {(() => {
                    const isTargetHuman = isHumanNation(state, selected.nation.id);
                    const accEval = evaluateAccessOffer(state, state.playerNationId, selected.nation.id);
                    return (
                      <button
                        type="button"
                        onClick={() => onAction(selected.nation.id, 'military_access')}
                        className="flex items-center justify-between rounded-xl border border-teal-400/40 bg-teal-500/15 px-3.5 py-2.5 text-left transition hover:bg-teal-500/25"
                      >
                        <span className="flex items-center gap-2 font-semibold text-teal-200">
                          <Flag className="h-4 w-4" /> Askeri Geçiş İzni
                        </span>
                        <span className="flex items-center gap-1.5 text-[10px]">
                          <span className="text-teal-300/80">1 Dip.</span>
                          {isTargetHuman ? (
                            <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-extrabold text-amber-200">
                              Teklif
                            </span>
                          ) : (
                            accEval.canPropose && (
                              <span
                                className={`rounded px-1.5 py-0.5 font-extrabold ${
                                  accEval.willAccept
                                    ? 'bg-emerald-500/25 text-emerald-300'
                                    : 'bg-rose-500/25 text-rose-300'
                                }`}
                              >
                                {accEval.willAccept ? `✓ +${accEval.score}` : `✕ ${accEval.score}`}
                              </span>
                            )
                          )}
                        </span>
                      </button>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() => onAction(selected.nation.id, 'fund_rebels')}
                    className="flex items-center justify-between rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-left transition hover:bg-rose-500/25"
                  >
                    <span className="flex items-center gap-2 font-semibold text-rose-200">
                      <Swords className="h-4 w-4" /> İsyan Destekle (Casusluk)
                    </span>
                    <span className="text-[11px] text-rose-300/80">2 Dip. • 280g</span>
                  </button>

                  {selected.nation.vassalOf === state.playerNationId && (
                    <button
                      type="button"
                      onClick={() => onAction(selected.nation.id, 'annex_vassal')}
                      className="sm:col-span-2 flex items-center justify-between rounded-xl border border-amber-400/60 bg-amber-400/20 px-3.5 py-2.5 text-left transition hover:bg-amber-400/30"
                    >
                      <span className="flex items-center gap-2 font-extrabold text-amber-100">
                        <Crown className="h-4 w-4 text-amber-300" /> Vasalı Barışçıl İlhak Et
                      </span>
                      <span className="text-[11px] font-bold text-amber-200">4 Dip. • İlişki +45</span>
                    </button>
                  )}
                </div>

                {/* Transparent EU4/AoH3-Style AI Strategic Decision Breakdown (or Human Player Banner) */}
                {!selected.war && !selected.rel.allied && (() => {
                  if (isHumanNation(state, selected.nation.id)) {
                    return (
                      <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-100">
                        <strong>İnsan Oyuncu Devleti:</strong> Gönderdiğin İttifak ve Pakt teklifleri doğrudan karşı oyuncunun üst barındaki <strong>Teklifler</strong> zarfına anında iletilir!
                      </div>
                    );
                  }
                  const allyEval = evaluateAllianceOffer(state, state.playerNationId, selected.nation.id);
                  if (!allyEval.canPropose || allyEval.factors.length === 0) return null;
                  return (
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-[11px]">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-bold text-slate-300">
                          Yapay Zeka İttifak Değerlendirmesi
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 font-extrabold ${
                            allyEval.willAccept
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {allyEval.willAccept ? `✓ ${allyEval.summary}` : `✕ ${allyEval.summary}`}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {allyEval.factors.map((f, idx) => (
                          <span
                            key={idx}
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                              f.delta > 0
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
                  );
                })()}

                {/* Call Allies to War — either when viewing an Ally OR when viewing an Enemy at War! */}
                {(() => {
                  const playerWars = state.wars.filter(
                    (w) =>
                      w.attackerId === state.playerNationId ||
                      w.defenderId === state.playerNationId,
                  );
                  const playerEnemyIds = playerWars.map((w) =>
                    w.attackerId === state.playerNationId ? w.defenderId : w.attackerId,
                  );

                  // Case A: Selected nation is our ALLY -> call them against any of our active enemies
                  if (selected.rel.allied && playerEnemyIds.length > 0) {
                    return (
                      <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                          <Swords className="h-4 w-4 text-amber-400" />
                          Müttefiki Savaşa Çağır ({selected.nation.name})
                        </div>
                        <div className="space-y-1.5">
                          {playerEnemyIds.map((eid) => {
                            const enemy = state.nations[eid];
                            if (!enemy || enemy.eliminated) return null;
                            const already = areAtWar(state, selected.nation.id, eid);
                            const ev = evaluateAllyCall(
                              state,
                              state.playerNationId,
                              selected.nation.id,
                              eid,
                              false,
                            );
                            return (
                              <div
                                key={eid}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/70 px-3 py-2 text-xs"
                              >
                                <div>
                                  <div className="font-bold text-white">
                                    Düşman: {enemy.name}
                                  </div>
                                  <div
                                    className={`text-[10px] ${
                                      already
                                        ? 'text-emerald-400'
                                        : ev.willAccept
                                          ? 'text-emerald-300'
                                          : 'text-orange-300'
                                    }`}
                                  >
                                    {already ? 'Sizinle birlikte savaşta ✓' : ev.reason}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={already || !ev.canCall}
                                  onClick={() => onCallAlly(selected.nation.id, eid)}
                                  className="rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                                >
                                  {already ? 'Savaşta' : 'Savaşa Çağır'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }

                  // Case B: Selected nation is an ENEMY we are at war with -> call any of our allies!
                  if (selected.war) {
                    const myAllies = Object.values(state.nations).filter(
                      (n) =>
                        !n.eliminated &&
                        n.id !== state.playerNationId &&
                        n.id !== selected.nation.id &&
                        getRelation(state, state.playerNationId, n.id).allied,
                    );
                    if (myAllies.length > 0) {
                      return (
                        <div className="rounded-xl border border-sky-400/35 bg-sky-500/10 p-3.5 space-y-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-sky-200">
                            <Crown className="h-4 w-4 text-sky-400" />
                            Müttefiklerini Bu Savaşa Çağır ({myAllies.length} Müttefik)
                          </div>
                          <div className="space-y-1.5">
                            {myAllies.map((ally) => {
                              const already = areAtWar(state, ally.id, selected.nation.id);
                              const ev = evaluateAllyCall(
                                state,
                                state.playerNationId,
                                ally.id,
                                selected.nation.id,
                                false,
                              );
                              return (
                                <div
                                  key={ally.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/70 px-3 py-2 text-xs"
                                >
                                  <div className="flex items-center gap-2">
                                    <span
                                      className="h-3 w-3 rounded-full border border-white/40"
                                      style={{ backgroundColor: ally.color }}
                                    />
                                    <div>
                                      <div className="font-bold text-white">{ally.name}</div>
                                      <div
                                        className={`text-[10px] ${
                                          already
                                            ? 'text-emerald-400'
                                            : ev.willAccept
                                              ? 'text-emerald-300'
                                              : 'text-orange-300'
                                        }`}
                                      >
                                        {already ? 'Sizinle birlikte savaşta ✓' : ev.reason}
                                      </div>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={already || !ev.canCall}
                                    onClick={() => onCallAlly(ally.id, selected.nation.id)}
                                    className="rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                                  >
                                    {already ? 'Savaşta' : 'Savaşa Çağır'}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }
                  }
                  return null;
                })()}

                {/* Primary War / Peace CTA */}
                <div className="pt-2">
                  {selected.war ? (
                    <button
                      type="button"
                      onClick={() => onOpenPeace(selected.war!.id)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg transition hover:brightness-110"
                    >
                      <Flag className="h-4 w-4" />
                      BARIŞ ANTLAŞMASI GÖRÜŞ (Savaş Skoru:{' '}
                      {Math.round(getWarScoreFor(selected.war, state.playerNationId))})
                    </button>
                  ) : !areAtWar(state, state.playerNationId, selected.nation.id) ? (
                    <button
                      type="button"
                      onClick={() => onDeclareWar(selected.nation.id)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-5 py-3 text-sm font-extrabold text-white shadow-lg transition hover:brightness-110"
                    >
                      <Swords className="h-4 w-4" />
                      {selected.nation.name.toUpperCase()} DEVLETİNE SAVAŞ İLAN ET
                    </button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                Listeden bir devlet seç.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
