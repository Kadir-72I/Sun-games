import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Coins,
  Crown,
  FlaskConical,
  Landmark,
  ScrollText,
  Shield,
  Swords,
  Users,
  X,
} from 'lucide-react';
import {
  areAtWar,
  calculateNationFinances,
  findWarBetween,
  getArmyStrengthTier,
  getNationProvinces,
  getNationTotalArmy,
  getRelation,
} from '../engine';
import {
  evaluateProvincePurchase,
  getNationResourceSummary,
} from '../expansionEngine';
import { getLeaderInfo, resolveLeaderPhotoUrl } from '../leaders';
import { RESOURCE_META } from '../scenarios';
import type { ImperiumGameState, ResourceType, SpyOperationKind } from '../types';
import { getWorldMap } from '../worldMap';
import type { EmpireModalTab } from './EmpireModal';
import { NationFlag } from './NationFlag';

export type CountryDiplomacyAction =
  | 'improve'
  | 'insult'
  | 'gift'
  | 'pact'
  | 'alliance'
  | 'military_access'
  | 'fund_rebels'
  | 'annex_vassal';

interface CountryInfoModalProps {
  state: ImperiumGameState;
  stateVersion?: number;
  nationId: string;
  onOpenEmpire: (tab?: EmpireModalTab) => void;
  onDiplomacyAction: (targetId: string, action: CountryDiplomacyAction) => void;
  onTradePact: (targetId: string) => void;
  onToggleEmbargo: (targetId: string) => void;
  onUltimatum: (targetId: string, demandKind: 'annex_border' | 'vassalize') => void;
  onDeclareWar: (targetId: string) => void;
  onOpenPeace: (warId: string) => void;
  onCallAlly: (allyId: string, enemyId: string) => void;
  onBuildNuke: () => void;
  onUpgradeModernization: () => void;
  onNationalDevelopment: () => void;
  onSendEconomicAid: (targetId: string) => void;
  onToggleSpy: (targetId: string) => void;
  onJoinBloc: (partnerId: string) => void;
  onRespondOffer: (offerId: string, accept: boolean) => void;
  onResourceTrade?: (sellerId: string, resource: ResourceType) => void;
  onToggleBlockade?: (targetId: string) => void;
  onPurchaseProvince?: (sellerId: string, provId: string) => void;
  onMakePuppet?: (targetId: string) => void;
  onSpyOp?: (targetId: string, opKind: SpyOperationKind) => void;
  onClose: () => void;
}

export const CountryInfoModal: React.FC<CountryInfoModalProps> = React.memo(({
  state,
  stateVersion = 0,
  nationId,
  onOpenEmpire,
  onDiplomacyAction,
  onTradePact,
  onToggleEmbargo,
  onUltimatum,
  onDeclareWar,
  onOpenPeace,
  onCallAlly,
  onBuildNuke,
  onUpgradeModernization,
  onNationalDevelopment,
  onSendEconomicAid,
  onToggleSpy,
  onJoinBloc,
  onRespondOffer,
  onResourceTrade,
  onToggleBlockade,
  onPurchaseProvince,
  onMakePuppet,
  onSpyOp,
  onClose,
}) => {
  const nation = state.nations[nationId];
  const [buyCityId, setBuyCityId] = useState<string>('');
  const [sideTab, setSideTab] = useState<'overview' | 'diplomacy' | 'trade'>('overview');
  const leaderMeta = nation
    ? getLeaderInfo(state.scenarioId, nation.id, nation.name, nation.isRebel)
    : { name: '', title: '' };
  const [photoUrl, setPhotoUrl] = useState<string | null>(
    leaderMeta.photoUrl ?? nation?.leaderPhotoUrl ?? null,
  );
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    const initial = leaderMeta.photoUrl ?? nation?.leaderPhotoUrl ?? null;
    setPhotoUrl(initial);
    let cancelled = false;
    if (!initial && leaderMeta.wikiTitle) {
      resolveLeaderPhotoUrl(leaderMeta.wikiTitle).then((url) => {
        if (!cancelled && url) {
          setPhotoUrl(url);
          setImgFailed(false);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [nationId, nation?.leaderPhotoUrl, leaderMeta.photoUrl, leaderMeta.wikiTitle]);

  const playerId = state.playerNationId;
  const player = state.nations[playerId];
  const isPlayer = nationId === playerId;

  const {
    provs,
    fin,
    totalArmy,
    avgUnrest,
    activeWars,
    rel,
    warWithMe,
    playerWars,
    incomingFromThis,
    theirRes,
    purchasable,
  } = useMemo(() => {
    if (!nation) {
      return {
        provs: [],
        fin: calculateNationFinances(state, nationId),
        totalArmy: 0,
        avgUnrest: 0,
        activeWars: [],
        rel: null,
        warWithMe: undefined,
        playerWars: [],
        incomingFromThis: [],
        theirRes: null,
        purchasable: [],
      };
    }
    const nationProvs = getNationProvinces(state, nationId);
    const nationFin = calculateNationFinances(state, nationId);
    const army = getNationTotalArmy(state, nationId);
    const unrest =
      nationProvs.length > 0
        ? Math.round(nationProvs.reduce((s, p) => s + p.unrest, 0) / nationProvs.length)
        : 0;
    const wars = state.wars.filter((w) => w.attackerId === nationId || w.defenderId === nationId);
    const relation = !isPlayer ? getRelation(state, playerId, nationId) : null;
    const warMe = !isPlayer ? findWarBetween(state, playerId, nationId) : undefined;
    const pWars = state.wars.filter((w) => w.attackerId === playerId || w.defenderId === playerId);
    const incoming = !isPlayer
      ? state.incomingOffers.filter(
          (o) => o.fromNationId === nationId && (o.toNationId ?? playerId) === playerId,
        )
      : [];
    const res = !isPlayer && !warMe ? getNationResourceSummary(state, nationId) : null;
    const buyable = !isPlayer && !warMe
      ? nationProvs.filter((p) => !p.isCapital && p.controllerId === nationId).slice(0, 25)
      : [];
    return {
      provs: nationProvs,
      fin: nationFin,
      totalArmy: army,
      avgUnrest: unrest,
      activeWars: wars,
      rel: relation,
      warWithMe: warMe,
      playerWars: pWars,
      incomingFromThis: incoming,
      theirRes: res,
      purchasable: buyable,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, stateVersion, nationId, playerId, isPlayer, Boolean(nation)]);

  if (!nation) return null;

  const { byId } = getWorldMap();
  const capitalName = byId[nation.capitalId]?.nameTr ?? nation.capitalId;
  const leaderName = leaderMeta.name || nation.leaderName || `${nation.name} Lideri`;
  const leaderTitle = leaderMeta.title || nation.leaderTitle || 'Devlet Lideri';
  const initials = leaderName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const hasSpy = (player?.spyTargetIds ?? []).includes(nationId);

  return (
    <aside className="pointer-events-auto absolute bottom-4 left-4 top-[64px] z-30 flex max-h-[calc(100%-80px)] w-[296px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#131B2E]/96 text-slate-100 shadow-2xl backdrop-blur-md">
      {/* Top Banner */}
      <div
        className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3.5 py-2.5"
        style={{ background: `linear-gradient(120deg, ${nation.color}38 0%, #0F172A 82%)` }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <NationFlag nationId={nation.id} color={nation.color} name={nation.name} size="lg" />
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-white">{nation.name}</h2>
            <div className="truncate text-[10px] text-slate-300">
              {provs.length} Şehir • İstikrar %{Math.round(nation.stability)}
              {rel && ` • İlişki ${rel.score >= 0 ? `+${rel.score}` : rel.score}`}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
          aria-label="Kapat"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
        {/* Leader Portrait & Core Card */}
        <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-[#182235] p-2.5">
          <div
            className="flex h-16 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border"
            style={{ borderColor: `${nation.color}88`, backgroundColor: `${nation.color}20` }}
          >
            {photoUrl && !imgFailed ? (
              <img
                src={photoUrl}
                alt={leaderName}
                className="h-full w-full object-cover object-top"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-slate-200">
                <Crown className="h-4 w-4 text-[#D4A351]" />
                <span className="text-xs font-bold">{initials || '★'}</span>
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="truncate text-xs font-bold text-white">{leaderName}</div>
            <div className="truncate text-[10px] text-[#D4A351]">{leaderTitle}</div>
            <div className="flex items-center gap-1 text-[10px] text-slate-300">
              <Crown className="h-3 w-3 text-[#D4A351]" />
              <span className="truncate">{capitalName}</span>
            </div>
            <div className="text-[10px] text-slate-400">
              {nation.ideology} • Ordu: <strong className="font-mono text-slate-200 tabular-nums">{isPlayer ? totalArmy.toLocaleString('tr-TR') : getArmyStrengthTier(totalArmy)}</strong>
            </div>
          </div>
        </div>

        {/* Active Treaties / Status Badges (clearly shows Military Access, Alliance, Pact, Trade, Truce!) */}
        {!isPlayer && rel && (
          <div className="flex flex-wrap gap-1">
            {warWithMe && (
              <span className="rounded-md border border-rose-400/60 bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-bold text-rose-100">
                ⚔ Savaşta
              </span>
            )}
            {rel.allied && (
              <span className="rounded-md border border-sky-400/60 bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-bold text-sky-100">
                🤝 Müttefik
              </span>
            )}
            {(rel.militaryAccessUntilTurn ?? 0) > state.turn && (
              <span className="rounded-md border border-indigo-400/60 bg-indigo-500/25 px-1.5 py-0.5 text-[10px] font-bold text-indigo-100">
                🚪 Askerî Geçiş ({(rel.militaryAccessUntilTurn ?? 0) - state.turn} tur)
              </span>
            )}
            {rel.nonAggressionUntilTurn > state.turn && (
              <span className="rounded-md border border-emerald-400/50 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-100">
                📜 Pakt ({rel.nonAggressionUntilTurn - state.turn} tur)
              </span>
            )}
            {(rel.tradePactUntilTurn ?? 0) > state.turn && (
              <span className="rounded-md border border-teal-400/50 bg-teal-500/20 px-1.5 py-0.5 text-[10px] font-bold text-teal-100">
                ⚖ Ticaret ({(rel.tradePactUntilTurn ?? 0) - state.turn} tur)
              </span>
            )}
            {rel.truceUntilTurn > state.turn && (
              <span className="rounded-md border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-100">
                🕊 Ateşkes ({rel.truceUntilTurn - state.turn} tur)
              </span>
            )}
          </div>
        )}

        {/* Incoming Offers from this Nation */}
        {incomingFromThis.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-sky-400/50 bg-sky-950/40 p-2.5">
            <div className="text-[10px] font-bold uppercase text-sky-300">Gelen Teklif</div>
            {incomingFromThis.map((o) => (
              <div key={o.id} className="space-y-1.5">
                <p className="text-[11px] text-sky-100">{o.summary}</p>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onRespondOffer(o.id, true)}
                    className="flex-1 rounded-lg bg-emerald-500/25 py-1 text-[10px] font-bold text-emerald-100 hover:bg-emerald-500/40"
                  >
                    Kabul Et
                  </button>
                  <button
                    type="button"
                    onClick={() => onRespondOffer(o.id, false)}
                    className="flex-1 rounded-lg bg-rose-500/25 py-1 text-[10px] font-bold text-rose-100 hover:bg-rose-500/40"
                  >
                    Reddet
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Clean 3-Tab Switcher for Foreign Countries */}
        {!isPlayer && (
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.06] bg-[#0F172A] p-1 text-[10px] font-semibold">
            {(
              [
                { id: 'overview' as const, label: 'Genel' },
                { id: 'diplomacy' as const, label: 'Diplomasi' },
                { id: 'trade' as const, label: 'Ticaret/Ajan' },
              ]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSideTab(t.id)}
                className={`rounded-lg py-1 transition ${
                  sideTab === t.id
                    ? 'bg-[#D4A351] text-[#0B1120]'
                    : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        {/* Compact Metrics Strip */}
        {(isPlayer || sideTab === 'overview') && (
        <div className="grid grid-cols-2 gap-1.5">
          <div className="rounded-lg border border-white/[0.06] bg-[#182235] px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[9px] uppercase text-slate-400">
              <Users className="h-3 w-3 text-sky-400" /> Nüfus
            </div>
            <div className="font-mono text-xs font-bold text-white tabular-nums">
              {fin.totalPopulation >= 1_000_000
                ? `${(fin.totalPopulation / 1_000_000).toFixed(1)}M`
                : `${Math.round(fin.totalPopulation / 1000)}K`}
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#182235] px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[9px] uppercase text-slate-400">
              <Coins className="h-3 w-3 text-[#D4A351]" /> Hazine / Tur
            </div>
            <div className="font-mono text-[11px] font-bold text-[#D4A351] tabular-nums">
              {Math.round(nation.treasury).toLocaleString('tr-TR')}g ({fin.netIncome >= 0 ? `+${Math.round(fin.netIncome)}` : Math.round(fin.netIncome)})
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#182235] px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[9px] uppercase text-slate-400">
              <AlertTriangle className="h-3 w-3 text-[#D4A351]" /> Huzursuzluk
            </div>
            <div
              className={`font-mono text-xs font-bold tabular-nums ${
                avgUnrest >= 45 ? 'text-[#EF4444]' : avgUnrest >= 20 ? 'text-[#D4A351]' : 'text-[#10B981]'
              }`}
            >
              %{avgUnrest}
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#182235] px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[9px] uppercase text-slate-400">
              <FlaskConical className="h-3 w-3 text-violet-400" /> Teknoloji
            </div>
            <div className="font-mono text-xs font-bold text-white tabular-nums">Sv. {nation.techLevel}</div>
          </div>
        </div>
        )}

        {/* Active Wars Section */}
        {(isPlayer || sideTab === 'overview') && (
        <div className="border-t border-slate-800/90 pt-2">
          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Shield className="h-3 w-3 text-rose-400" />
            Savaştığı Ülkeler ({activeWars.length})
          </div>
          {activeWars.length === 0 ? (
            <div className="rounded-lg bg-slate-900/50 px-2.5 py-1 text-[11px] text-slate-400">
              Barış halinde
            </div>
          ) : (
            <div className="space-y-1">
              {activeWars.map((w) => {
                const enemyId = w.attackerId === nationId ? w.defenderId : w.attackerId;
                const enemy = state.nations[enemyId];
                const score = w.attackerId === nationId ? Math.round(w.attackerScore) : Math.round(-w.attackerScore);
                return (
                  <div
                    key={w.id}
                    className="flex items-center justify-between rounded-lg border border-rose-500/25 bg-rose-950/20 px-2 py-1 text-[11px]"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      <NationFlag nationId={enemyId} color={enemy?.color ?? '#64748b'} name={enemy?.name} size="xs" />
                      <span className="truncate">{enemy?.name ?? enemyId}</span>
                    </span>
                    <span className={`font-mono text-[10px] font-bold ${score >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {score >= 0 ? '+' : ''}
                      {score}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* Full Actions & Integrated Diplomacy (replaces separate DiplomacyModal!) */}
        <div className="border-t border-slate-800/90 pt-2">
          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
            {isPlayer
              ? 'Devlet Kararları & Yatırımlar'
              : sideTab === 'trade'
                ? 'Ticaret, İstihbarat & Toprak Alımı'
                : 'Diplomasi & Savaş Eylemleri'}
          </div>

          {isPlayer ? (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => { onClose(); onOpenEmpire('economy'); }}
                className="flex w-full items-center gap-2 rounded-lg border border-[#D4A351]/35 bg-[#D4A351]/12 px-2.5 py-1.5 text-left text-[11px] font-semibold text-[#D4A351] transition hover:bg-[#D4A351]/20"
              >
                <Landmark className="h-3.5 w-3.5" />
                Ekonomi, Yatırım & Yönetim
              </button>
              <button
                type="button"
                onClick={() => { onClose(); onOpenEmpire('military'); }}
                className="flex w-full items-center gap-2 rounded-lg border border-white/[0.06] bg-[#182235] px-2.5 py-1.5 text-left text-[11px] font-semibold text-slate-100 transition hover:bg-white/[0.08]"
              >
                <FlaskConical className="h-3.5 w-3.5 text-violet-400" />
                Ordu & Teknoloji
              </button>
              <button
                type="button"
                onClick={() => { onClose(); onOpenEmpire('politics'); }}
                className="flex w-full items-center gap-2 rounded-lg border border-white/[0.06] bg-[#182235] px-2.5 py-1.5 text-left text-[11px] font-semibold text-slate-100 transition hover:bg-white/[0.08]"
              >
                <ScrollText className="h-3.5 w-3.5 text-[#D4A351]" />
                Politika, Rejim & Devlet Kurma
              </button>
              <button
                type="button"
                onClick={onUpgradeModernization}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#182235] px-2.5 py-1.5 text-left text-[11px] font-semibold text-slate-100 transition hover:bg-white/[0.08]"
              >
                <span>Ordu Modernizasyonu</span>
                <span className="font-mono text-[10px] text-[#D4A351]">Sv.{nation.armyModernization ?? 0}/5</span>
              </button>
              <button
                type="button"
                onClick={onNationalDevelopment}
                className="flex w-full items-center gap-2 rounded-lg border border-white/[0.06] bg-[#182235] px-2.5 py-1.5 text-left text-[11px] font-semibold text-[#10B981] transition hover:bg-white/[0.08]"
              >
                Ulusal Kalkınma Kampanyası
              </button>
              <button
                type="button"
                onClick={onBuildNuke}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#182235] px-2.5 py-1.5 text-left text-[11px] font-semibold text-slate-100 transition hover:bg-white/[0.08]"
              >
                <span>Nükleer Bomba Üret</span>
                <span className="font-mono text-[10px] text-[#D4A351]">Stok: {nation.nukes ?? 0}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              {/* Primary War / Peace CTA */}
              {warWithMe ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPeace(warWithMe.id);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#D4A351] py-2 text-xs font-bold text-[#0B1120] transition hover:bg-[#E0B468]"
                >
                  Harita Üzerinde Barış Konferansı
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onDeclareWar(nationId)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#EF4444]/45 bg-[#EF4444]/15 py-2 text-xs font-bold text-[#EF4444] transition hover:bg-[#EF4444]/25"
                >
                  <Swords className="h-3.5 w-3.5" /> Savaş İlan Et
                </button>
              )}

              {/* Call Ally into active war */}
              {rel?.allied && playerWars.length > 0 && !warWithMe && (
                <div className="space-y-1 rounded-lg border border-amber-400/30 bg-amber-950/20 p-2">
                  <div className="text-[10px] font-bold text-amber-200">Müttefiki Savaşa Çağır</div>
                  {playerWars.map((pw) => {
                    const eId = pw.attackerId === playerId ? pw.defenderId : pw.attackerId;
                    if (areAtWar(state, nationId, eId)) return null;
                    return (
                      <button
                        key={pw.id}
                        type="button"
                        onClick={() => onCallAlly(nationId, eId)}
                        className="w-full rounded bg-amber-400/20 px-2 py-1 text-left text-[10px] font-bold text-amber-100 hover:bg-amber-400/35"
                      >
                        ⚔ {state.nations[eId]?.name ?? eId}’ye karşı çağır
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Full Diplomacy Action Grid */}
              {sideTab !== 'trade' && (
              <div className="grid grid-cols-2 gap-1">
                <button type="button" onClick={() => onDiplomacyAction(nationId, 'improve')} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-emerald-200 hover:bg-slate-800">
                  + İlişki Geliştir
                </button>
                <button type="button" onClick={() => onDiplomacyAction(nationId, 'insult')} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-rose-200 hover:bg-slate-800">
                  − Hakaret Et
                </button>
                <button type="button" onClick={() => onDiplomacyAction(nationId, 'gift')} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-amber-200 hover:bg-slate-800">
                  🎁 Hediye Gönder
                </button>
                <button type="button" onClick={() => onSendEconomicAid(nationId)} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-amber-100 hover:bg-slate-800">
                  💰 Yardım (2.5K)
                </button>
                <button type="button" onClick={() => onDiplomacyAction(nationId, 'pact')} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-sky-200 hover:bg-slate-800">
                  📜 Saldırmazlık
                </button>
                <button type="button" onClick={() => onDiplomacyAction(nationId, 'alliance')} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-sky-100 hover:bg-slate-800">
                  🤝 İttifak Kur
                </button>
                <button type="button" onClick={() => onDiplomacyAction(nationId, 'military_access')} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-indigo-200 hover:bg-slate-800">
                  🚪 Askerî Geçiş
                </button>
                <button type="button" onClick={() => onTradePact(nationId)} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-teal-200 hover:bg-slate-800">
                  ⚖ Ticaret Paktı
                </button>
                <button type="button" onClick={() => onToggleEmbargo(nationId)} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-orange-200 hover:bg-slate-800">
                  🚫 Ambargo
                </button>
                <button type="button" onClick={() => onDiplomacyAction(nationId, 'fund_rebels')} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-rose-300 hover:bg-slate-800">
                  🔥 İsyan Destekle
                </button>
                <button type="button" onClick={() => onToggleSpy(nationId)} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-violet-200 hover:bg-slate-800">
                  👁 {hasSpy ? 'Casusu Çek' : 'Casus Ağı'}
                </button>
                <button type="button" onClick={() => onJoinBloc(nationId)} className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-[10px] font-semibold text-emerald-200 hover:bg-slate-800">
                  🛡 İttifak Bloğu
                </button>
                <button type="button" onClick={() => onUltimatum(nationId, 'annex_border')} className="rounded-lg border border-rose-500/35 bg-rose-950/40 px-2 py-1.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-900/50">
                  ⚠ Ültimatom (Sınır)
                </button>
                <button type="button" onClick={() => onUltimatum(nationId, 'vassalize')} className="rounded-lg border border-rose-500/35 bg-rose-950/40 px-2 py-1.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-900/50">
                  👑 Ültimatom (Vasal)
                </button>
              </div>
              )}
              {nation.vassalOf === playerId && sideTab !== 'trade' && (
                <div className="space-y-1">
                  {nation.puppetOf !== playerId && onMakePuppet && (
                    <button
                      type="button"
                      onClick={() => onMakePuppet(nationId)}
                      className="w-full rounded-lg border border-fuchsia-400/50 bg-fuchsia-500/20 py-1.5 text-[11px] font-bold text-fuchsia-100 hover:bg-fuchsia-500/35"
                    >
                      🎭 Kukla Devlete Dönüştür (850g • +%65 Haraç)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDiplomacyAction(nationId, 'annex_vassal')}
                    className="w-full rounded-lg border border-purple-400/50 bg-purple-500/20 py-1.5 text-[11px] font-bold text-purple-100 hover:bg-purple-500/35"
                  >
                    👑 Vasalı Barışçıl İlhak Et
                  </button>
                </div>
              )}

              {/* Naval Blockade Button when at war */}
              {Boolean(warWithMe) && onToggleBlockade && (
                <button
                  type="button"
                  onClick={() => onToggleBlockade(nationId)}
                  className={`w-full rounded-lg border py-1.5 text-[11px] font-bold transition ${
                    (state.activeBlockades ?? []).some(
                      (b) => b.attackerId === playerId && b.targetId === nationId,
                    )
                      ? 'border-rose-400 bg-rose-500/30 text-rose-100'
                      : 'border-sky-400/45 bg-sky-500/15 text-sky-100 hover:bg-sky-500/30'
                  }`}
                >
                  ⚓{' '}
                  {(state.activeBlockades ?? []).some(
                    (b) => b.attackerId === playerId && b.targetId === nationId,
                  )
                    ? 'Deniz Ablukasını Kaldır (Aktif!)'
                    : 'Deniz Ablukası Uygula (-%22 Gelir)'}
                </button>
              )}

              {/* Active Spy Operations (when Spy Network is active!) */}
              {sideTab !== 'overview' && hasSpy && onSpyOp && (
                <div className="space-y-1 rounded-xl border border-violet-500/35 bg-violet-950/25 p-2">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-violet-300">
                    🕵️ Casusluk Operasyonları (2 DP)
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => onSpyOp(nationId, 'steal_tech')}
                      className="rounded border border-violet-500/35 bg-slate-950/75 px-1.5 py-1 text-[10px] font-semibold text-sky-200 hover:bg-violet-900/40"
                    >
                      🧪 Teknoloji Çal
                    </button>
                    <button
                      type="button"
                      onClick={() => onSpyOp(nationId, 'sabotage')}
                      className="rounded border border-violet-500/35 bg-slate-950/75 px-1.5 py-1 text-[10px] font-semibold text-orange-200 hover:bg-violet-900/40"
                    >
                      💥 Sabotaj Yap
                    </button>
                    <button
                      type="button"
                      onClick={() => onSpyOp(nationId, 'spread_ideology')}
                      className="rounded border border-violet-500/35 bg-slate-950/75 px-1.5 py-1 text-[10px] font-semibold text-amber-200 hover:bg-violet-900/40"
                    >
                      📢 İdeoloji / Darbe
                    </button>
                    <button
                      type="button"
                      onClick={() => onSpyOp(nationId, 'weaken_command')}
                      className="rounded border border-violet-500/35 bg-slate-950/75 px-1.5 py-1 text-[10px] font-semibold text-rose-200 hover:bg-violet-900/40"
                    >
                      🎯 Orduyu Zayıflat
                    </button>
                  </div>
                </div>
              )}

              {/* Strategic Resource Import from this Country */}
              {sideTab !== 'overview' && !warWithMe && onResourceTrade && theirRes && (() => {
                const avail = (['oil', 'iron', 'uranium', 'gold', 'grain', 'silk', 'timber'] as ResourceType[]).filter(
                  (r) => theirRes.effective[r] >= 1,
                );
                if (avail.length === 0) return null;
                return (
                  <div className="space-y-1 rounded-xl border border-teal-500/30 bg-teal-950/20 p-2">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-teal-300">
                      📦 Kaynak İthal Et (20 Tur)
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {avail.map((rk) => (
                        <button
                          key={rk}
                          type="button"
                          onClick={() => onResourceTrade(nationId, rk)}
                          className="rounded border border-slate-700 bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold hover:border-amber-400"
                          style={{ color: RESOURCE_META[rk].color }}
                          title={`${RESOURCE_META[rk].tradePrice} Altın/tur`}
                        >
                          +{RESOURCE_META[rk].name} ({RESOURCE_META[rk].tradePrice}g)
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Alaska-Style Province Purchase */}
              {sideTab !== 'overview' && !warWithMe && onPurchaseProvince && purchasable.length > 0 && (() => {
                const chosenId = purchasable.some((p) => p.id === buyCityId) ? buyCityId : purchasable[0].id;
                const evalRes = evaluateProvincePurchase(state, playerId, nationId, chosenId);
                return (
                  <div className="space-y-1.5 rounded-xl border border-amber-400/30 bg-amber-950/15 p-2">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                      🤝 Toprak Satın Al (Alaska Modeli)
                    </div>
                    <select
                      value={chosenId}
                      onChange={(e) => setBuyCityId(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] text-slate-100"
                    >
                      {purchasable.map((p) => (
                        <option key={p.id} value={p.id}>
                          {byId[p.id]?.nameTr ?? p.id} (Eko {p.economy})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onPurchaseProvince(nationId, chosenId)}
                      className={`w-full rounded-lg py-1 text-[10px] font-bold transition ${
                        evalRes.willAccept
                          ? 'bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/40'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      Teklif Et: {evalRes.price.toLocaleString('tr-TR')} Altın ({evalRes.willAccept ? 'Kabul Yüksek' : 'İlişki Gerekli'})
                    </button>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
});
