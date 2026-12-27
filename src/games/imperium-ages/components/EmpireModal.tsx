import React, { useMemo, useState } from 'react';
import {
  Award,
  Banknote,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Crown,
  FlaskConical,
  Gavel,
  Globe2,
  Handshake,
  Package,
  Plus,
  Radiation,
  Shield,
  Sparkles,
  Swords,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  calculateNationFinances,
  getInflationMultiplier,
  getNationProvinces,
  getWarScoreFor,
  ownsRequiredCountry,
} from '../engine';
import {
  getDynamicResourcePrice,
  getNationIdeology,
  getNationIdeologyId,
  getNationResourceSummary,
} from '../expansionEngine';
import {
  ARMY_DOCTRINES,
  ECONOMIC_CYCLE_META,
  FORMABLE_NATIONS,
  IDEOLOGIES,
  LAWS,
  LEGACY_PERKS,
  MEGA_PROJECTS,
  NATIONAL_FOCUSES,
  RESOURCE_META,
} from '../scenarios';
import type {
  AdvisorRole,
  ArmyDoctrine,
  BuildingId,
  FocusBranch,
  FocusId,
  IdeologyId,
  ImperiumGameState,
  LawId,
  LegacyPerkId,
  MassBuildScope,
  ResourceType,
  TechAllocation,
} from '../types';
import { NationFlag } from './NationFlag';

export type EmpireModalTab =
  | 'economy'
  | 'military'
  | 'politics'
  | 'diplomacy'
  | 'bulk'
  | 'focus'
  | 'resources'
  | 'legacy'
  | 'tech'
  | 'laws'
  | 'formables';

type CoreTab = 'economy' | 'military' | 'politics' | 'diplomacy';

function normalizeTab(t: EmpireModalTab): CoreTab {
  if (t === 'military' || t === 'tech') return 'military';
  if (t === 'politics' || t === 'focus' || t === 'laws' || t === 'formables' || t === 'legacy') return 'politics';
  if (t === 'diplomacy') return 'diplomacy';
  return 'economy';
}

interface EmpireModalProps {
  state: ImperiumGameState;
  stateVersion?: number;
  initialTab?: EmpireModalTab;
  onUpdateSliders: (
    taxRate: number,
    researchRate: number,
    investRate: number,
    antiInflationRate: number,
  ) => void;
  onTakeLoan: () => void;
  onRepayLoan: () => void;
  onBulkInvest: (budgetFraction: number) => void;
  onBulkAssimilate: () => void;
  onHostFestival: () => void;
  onUnlockLegacy: (perkId: LegacyPerkId) => void;
  onStartGoldenAge: () => void;
  onAllocateTech: (branch: keyof TechAllocation, amount?: number) => void;
  onAllocateTechBulk?: (mode: keyof TechAllocation | 'balanced', count?: number) => void;
  onEnactLaw: (lawId: LawId) => void;
  onUpgradeAdvisor: (role: AdvisorRole) => void;
  onPromoteGeneral: () => void;
  onFormNation: (formableId: string) => void;
  onBuildMegaProject?: (projectId: string) => void;
  onChangeIdeology?: (ideologyId: IdeologyId) => void;
  onUnlockFocus?: (focusId: FocusId) => void;
  onUpgradeCounterIntel?: () => void;
  onBulkBuild?: (
    buildingId: BuildingId,
    scope: MassBuildScope,
    budgetFraction: number,
    targetNationId?: string,
  ) => void;
  onBulkRebuild?: () => void;
  onTradeMarket?: (resource: ResourceType, side: 'buy' | 'sell') => void;
  onIssueWarBond?: () => void;
  onToggleAutoInvest?: () => void;
  // Optional hooks wired for the consolidated 4-tab view
  onChangeDoctrine?: (doc: ArmyDoctrine) => void;
  onModernizeArmy?: () => void;
  onBuildNuke?: () => void;
  onRespondOffer?: (offerId: string, accept: boolean) => void;
  onOpenPeace?: (warId: string) => void;
  onOpenCouncil?: () => void;
  onOpenLedger?: () => void;
  onOpenCountryInfo?: (nationId: string) => void;
  onClose: () => void;
}

const TECH_BRANCHES: { key: keyof TechAllocation; label: string; desc: string }[] = [
  { key: 'military', label: 'Askerî Doktrin', desc: '+%8 Ordu Saldırı & Savunma Gücü' },
  { key: 'economy', label: 'Ekonomi & Sanayi', desc: '+%7 Şehir Ekonomi Büyümesi' },
  { key: 'taxation', label: 'Maliye & Vergi', desc: '+%4 Vergi Toplama Verimliliği' },
  { key: 'population', label: 'Tarım & İnsan Gücü', desc: '+%8 İnsan Gücü Yenilenmesi' },
  { key: 'administration', label: 'Devlet Yönetimi', desc: '-%3.5 Ordu Bakımı & -%5 Bürokrasi' },
];

const DOCTRINE_ORDER: ArmyDoctrine[] = ['balanced', 'cavalry', 'artillery', 'infantry'];

const LAW_GROUPS: { group: 'economy' | 'military' | 'governance'; label: string }[] = [
  { group: 'economy', label: 'Ekonomi Yasası' },
  { group: 'military', label: 'Askerlik Yasası' },
  { group: 'governance', label: 'Yönetim Yasası' },
];

const RESOURCE_ORDER: ResourceType[] = ['iron', 'oil', 'gold', 'grain', 'timber', 'silk', 'uranium'];

export const EmpireModal: React.FC<EmpireModalProps> = React.memo(({
  state,
  stateVersion = 0,
  initialTab = 'economy',
  onUpdateSliders,
  onTakeLoan,
  onRepayLoan,
  onBulkInvest,
  onBulkAssimilate,
  onHostFestival,
  onUnlockLegacy,
  onStartGoldenAge,
  onAllocateTech,
  onAllocateTechBulk,
  onEnactLaw,
  onUpgradeAdvisor,
  onPromoteGeneral,
  onFormNation,
  onBuildMegaProject,
  onChangeIdeology,
  onUnlockFocus,
  onUpgradeCounterIntel,
  onBulkBuild,
  onBulkRebuild,
  onTradeMarket,
  onIssueWarBond,
  onToggleAutoInvest,
  onChangeDoctrine,
  onModernizeArmy,
  onBuildNuke,
  onRespondOffer,
  onOpenPeace,
  onOpenCouncil,
  onOpenLedger,
  onOpenCountryInfo,
  onClose,
}) => {
  const [tab, setTab] = useState<CoreTab>(() => normalizeTab(initialTab));
  const [showAdvancedEco, setShowAdvancedEco] = useState(false);
  const [showFocusAndFormables, setShowFocusAndFormables] = useState(true);

  const player = state.nations[state.playerNationId];

  const {
    fin,
    resSummary,
    ownedProvs,
    damagedCount,
    unassimilatedCount,
    hasReactor,
    activeWars,
    myOffers,
    alliedNations,
  } = useMemo(() => {
    const pid = state.playerNationId;
    const owned = getNationProvinces(state, pid);
    let damaged = 0;
    let unassim = 0;
    let reactor = false;
    for (let i = 0; i < owned.length; i++) {
      const p = owned[i];
      if (p.controllerId === pid) {
        if ((p.devastation ?? 0) >= 2) damaged++;
        if (p.assimilation < 100) unassim++;
      }
      if ((p.buildings.reactor ?? 0) >= 1) reactor = true;
    }
    const wars = state.wars.filter((w) => w.attackerId === pid || w.defenderId === pid);
    const offers = state.incomingOffers.filter((o) => !o.toNationId || o.toNationId === pid);
    const allies = Object.entries(state.relations)
      .filter(([rk, rel]) => {
        if (!rel.allied) return false;
        const [a, b] = rk.split('|');
        return a === pid || b === pid;
      })
      .map(([rk]) => {
        const [a, b] = rk.split('|');
        return state.nations[a === pid ? b : a];
      })
      .filter((n): n is NonNullable<typeof n> => Boolean(n && !n.eliminated));
    return {
      fin: calculateNationFinances(state, pid),
      resSummary: getNationResourceSummary(state, pid),
      ownedProvs: owned,
      damagedCount: damaged,
      unassimilatedCount: unassim,
      hasReactor: reactor,
      activeWars: wars,
      myOffers: offers,
      alliedNations: allies,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, stateVersion, state.playerNationId]);

  if (!player) return null;

  const currentIdeologyId = getNationIdeologyId(player);
  const currentIdeo = getNationIdeology(player);
  const unlockedFocuses = player.unlockedFocuses ?? [];
  const infMult = getInflationMultiplier(player);
  const legacyPts = player.legacyPoints ?? 0;
  const unlockedLegacies = player.unlockedLegacies ?? [];
  const inGoldenAge = (player.goldenAgeUntilTurn ?? 0) >= state.turn;
  const inFestival = (player.festivalUntilTurn ?? 0) >= state.turn;
  const festivalCost = Math.round((240 + ownedProvs.length * 18) * infMult);
  const techNeed = 110 + player.techLevel * 32;
  const techPct = Math.min(100, Math.round((player.techProgress / techNeed) * 100));
  const cycleMeta = ECONOMIC_CYCLE_META[state.economicCycle ?? 'stable'];
  const activeDoc = player.doctrine ?? 'balanced';

  const tabs: { id: CoreTab; label: string; badge?: string }[] = [
    { id: 'economy', label: 'Ekonomi & Yatırım' },
    {
      id: 'military',
      label: 'Ordu & Teknoloji',
      badge: player.techPoints > 0 ? `+${player.techPoints}` : undefined,
    },
    { id: 'politics', label: 'Politika & Rejim' },
    {
      id: 'diplomacy',
      label: 'Diplomasi & Konsey',
      badge: activeWars.length + myOffers.length > 0 ? String(activeWars.length + myOffers.length) : undefined,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060B17]/80 p-4 backdrop-blur-sm">
      <div className="flex h-[min(88vh,740px)] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0F172A] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#131B2E] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <NationFlag nationId={player.id} color={player.color} name={player.name} size="md" />
            <div>
              <h2 className="font-serif text-base font-bold tracking-wide text-slate-100">
                {player.name} — Devlet Yönetimi
              </h2>
              <p className="text-[11px] text-slate-400">
                <span className="font-medium text-slate-300">{currentIdeo.name}</span> • Tur {state.turn} •{' '}
                {ownedProvs.length} Şehir •{' '}
                <span style={{ color: cycleMeta.color }}>{cycleMeta.name}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.07] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 4 Clean Underlined Tabs */}
        <div className="flex items-center gap-1 border-b border-white/[0.08] bg-[#131B2E]/60 px-5">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold transition ${
                  active ? 'text-[#D4A351]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>{item.label}</span>
                {item.badge && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                      active
                        ? 'bg-[#D4A351] text-[#0B1120]'
                        : 'bg-white/[0.09] text-slate-200'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
                {active && (
                  <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-[#D4A351]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {/* ===================== TAB 1: EKONOMİ & YATIRIM ===================== */}
          {tab === 'economy' && (
            <div className="space-y-4">
              {/* Top 4 Flat KPI Cards */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-white/[0.08] bg-[#182235] p-3">
                  <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                    <span>Hazine</span>
                    <Coins className="h-3.5 w-3.5 text-[#D4A351]" />
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-100">
                    {Math.round(player.treasury).toLocaleString('tr-TR')}
                  </div>
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#0F172A]">
                    <div
                      className={`h-full ${
                        player.treasury >= fin.treasuryCap ? 'bg-[#EF4444]' : 'bg-[#D4A351]'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round((player.treasury / Math.max(1, fin.treasuryCap)) * 100))}%`,
                      }}
                    />
                  </div>
                  <div className="mt-1 text-[9.5px] text-slate-400">
                    Tavan: {fin.treasuryCap.toLocaleString('tr-TR')}g
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#182235] p-3">
                  <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                    <span>Net Gelir / Tur</span>
                    <TrendingUp className="h-3.5 w-3.5 text-[#10B981]" />
                  </div>
                  <div
                    className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                      fin.netIncome >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                    }`}
                  >
                    {fin.netIncome >= 0 ? `+${fin.netIncome.toLocaleString('tr-TR')}` : fin.netIncome.toLocaleString('tr-TR')}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">
                    Vergi +{fin.taxIncome} • Bakım -{fin.armyUpkeep + fin.buildingUpkeep}
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#182235] p-3">
                  <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                    <span>İnsan Gücü</span>
                    <Users className="h-3.5 w-3.5 text-sky-400" />
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-100">
                    {Math.round(player.manpower).toLocaleString('tr-TR')}
                  </div>
                  <div className="mt-1 text-[10px] text-sky-300">
                    +{fin.manpowerGain.toLocaleString('tr-TR')}/tur (Maks {player.maxManpower.toLocaleString('tr-TR')})
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#182235] p-3">
                  <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                    <span>Enflasyon</span>
                    <Banknote className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                  <div
                    className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                      player.inflation >= 12 ? 'text-[#EF4444]' : 'text-slate-100'
                    }`}
                  >
                    %{player.inflation.toFixed(1)}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">
                    Değişim: {fin.inflationDelta > 0 ? `+${fin.inflationDelta}` : fin.inflationDelta}%/tur
                  </div>
                </div>
              </div>

              {/* Main 2-Column Economy Workspace */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Left: Budget Sliders + Concise Balance Sheet */}
                <div className="space-y-4 rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Bütçe & Vergi Dengesi
                    </h3>
                    {onToggleAutoInvest && (
                      <button
                        type="button"
                        onClick={onToggleAutoInvest}
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                          player.autoInvestSurplus
                            ? 'border-[#10B981]/50 bg-[#10B981]/15 text-emerald-300'
                            : 'border-white/[0.08] bg-[#182235] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Oto-Yatırım: {player.autoInvestSurplus ? 'Açık' : 'Kapalı'}
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-300">Vergi Oranı</span>
                        <span className="font-mono font-semibold text-[#D4A351]">
                          %{Math.round(player.taxRate * 100)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={45}
                        value={Math.round(player.taxRate * 100)}
                        onChange={(e) =>
                          onUpdateSliders(
                            Number(e.target.value) / 100,
                            player.researchRate,
                            player.investRate,
                            player.antiInflationRate,
                          )
                        }
                        className="mt-1 h-1.5 w-full cursor-pointer accent-[#D4A351]"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-300">Teknoloji Araştırması</span>
                        <span className="font-mono font-semibold text-sky-300">
                          %{Math.round(player.researchRate * 100)} (-{fin.researchCost}g)
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={35}
                        value={Math.round(player.researchRate * 100)}
                        onChange={(e) =>
                          onUpdateSliders(
                            player.taxRate,
                            Number(e.target.value) / 100,
                            player.investRate,
                            player.antiInflationRate,
                          )
                        }
                        className="mt-1 h-1.5 w-full cursor-pointer accent-sky-400"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-300">Şehir Kalkınma Yatırımı</span>
                        <span className="font-mono font-semibold text-[#10B981]">
                          %{Math.round(player.investRate * 100)} (-{fin.investCost}g)
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={35}
                        value={Math.round(player.investRate * 100)}
                        onChange={(e) =>
                          onUpdateSliders(
                            player.taxRate,
                            player.researchRate,
                            Number(e.target.value) / 100,
                            player.antiInflationRate,
                          )
                        }
                        className="mt-1 h-1.5 w-full cursor-pointer accent-[#10B981]"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-300">Enflasyonla Mücadele</span>
                        <span className="font-mono font-semibold text-slate-200">
                          %{Math.round(player.antiInflationRate * 100)} (-{fin.antiInflationCost}g)
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={25}
                        value={Math.round(player.antiInflationRate * 100)}
                        onChange={(e) =>
                          onUpdateSliders(
                            player.taxRate,
                            player.researchRate,
                            player.investRate,
                            Number(e.target.value) / 100,
                          )
                        }
                        className="mt-1 h-1.5 w-full cursor-pointer accent-slate-300"
                      />
                    </div>
                  </div>

                  {/* Concise 5-Line Income/Expense Breakdown */}
                  <div className="space-y-1.5 border-t border-white/[0.07] pt-3 text-[11.5px]">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Vergi & Kaynak Geliri</span>
                      <span className="font-mono text-[#10B981]">
                        +{(fin.taxIncome + fin.resourceIncome).toLocaleString('tr-TR')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Ticaret, Vasal & Tazminat</span>
                      <span className="font-mono text-[#10B981]">
                        {fin.tradeIncome + fin.vassalIncome >= 0 ? '+' : ''}
                        {(fin.tradeIncome + fin.vassalIncome).toLocaleString('tr-TR')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Ordu & Bina Bakımı</span>
                      <span className="font-mono text-[#EF4444]">
                        -{(fin.armyUpkeep + fin.buildingUpkeep).toLocaleString('tr-TR')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Bürokrasi & Kredi Faizi</span>
                      <span className="font-mono text-slate-300">
                        -{(fin.bureaucracyCost + fin.loanInterest + fin.hoardingInflationDrain).toLocaleString('tr-TR')}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-white/[0.07] pt-1.5 font-semibold">
                      <span className="text-slate-100">Net Denge</span>
                      <span
                        className={`font-mono ${
                          fin.netIncome >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {fin.netIncome >= 0 ? '+' : ''}
                        {fin.netIncome.toLocaleString('tr-TR')} Altın
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right: Quick State Decisions */}
                <div className="flex flex-col justify-between space-y-3 rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Hızlı Devlet Kararları
                    </h3>

                    <button
                      type="button"
                      onClick={() => onBulkInvest(0.35)}
                      className="flex w-full items-center justify-between rounded-lg border border-white/[0.08] bg-[#182235] px-3.5 py-2.5 text-left transition hover:border-[#D4A351]/50 hover:bg-white/[0.06]"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-100">
                          Toplu Ekonomi Yatırımı
                        </div>
                        <div className="text-[10.5px] text-slate-400">
                          Hazinenin %35’ini en verimli şehirlere yatır
                        </div>
                      </div>
                      <span className="rounded-md bg-[#D4A351]/15 px-2 py-1 font-mono text-[10.5px] font-bold text-[#D4A351]">
                        Uygula
                      </span>
                    </button>

                    {onBulkBuild && (
                      <button
                        type="button"
                        onClick={() => onBulkBuild('fort', 'border', 0.35)}
                        className="flex w-full items-center justify-between rounded-lg border border-white/[0.08] bg-[#182235] px-3.5 py-2.5 text-left transition hover:border-[#D4A351]/50 hover:bg-white/[0.06]"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-100">
                            Sınır Kalelerini Güçlendir
                          </div>
                          <div className="text-[10.5px] text-slate-400">
                            Sınır şehirlerine otomatik kale & savunma hattı kur
                          </div>
                        </div>
                        <span className="rounded-md bg-[#182235] px-2 py-1 font-mono text-[10.5px] font-semibold text-slate-200 ring-1 ring-white/10">
                          İnşa Et
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={unassimilatedCount === 0}
                      onClick={onBulkAssimilate}
                      className="flex w-full items-center justify-between rounded-lg border border-white/[0.08] bg-[#182235] px-3.5 py-2.5 text-left transition hover:border-[#D4A351]/50 hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-100">
                          Toplu Asimilasyon & İstikrar
                        </div>
                        <div className="text-[10.5px] text-slate-400">
                          {unassimilatedCount > 0
                            ? `${unassimilatedCount} şehirde asimilasyon başlat`
                            : 'Tüm şehirler tamamen asimile edildi'}
                        </div>
                      </div>
                      <span className="rounded-md bg-white/[0.06] px-2 py-1 text-[10.5px] font-semibold text-slate-200">
                        {unassimilatedCount > 0 ? `${unassimilatedCount} Şehir` : 'Tamam'}
                      </span>
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={player.loans >= 5}
                        onClick={onTakeLoan}
                        className="rounded-lg border border-white/[0.08] bg-[#182235] px-3 py-2 text-left transition hover:border-[#D4A351]/50 disabled:opacity-40"
                      >
                        <div className="text-[11px] font-semibold text-slate-100">
                          Kredi Çek ({player.loans}/5)
                        </div>
                        <div className="text-[10px] text-[#10B981]">+1.200 Altın</div>
                      </button>

                      {player.loans > 0 ? (
                        <button
                          type="button"
                          onClick={onRepayLoan}
                          className="rounded-lg border border-[#10B981]/35 bg-[#10B981]/10 px-3 py-2 text-left transition hover:bg-[#10B981]/20"
                        >
                          <div className="text-[11px] font-semibold text-emerald-200">Kredi Öde</div>
                          <div className="text-[10px] text-slate-300">-1.350 Altın</div>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={inFestival || player.treasury < festivalCost}
                          onClick={onHostFestival}
                          className="rounded-lg border border-white/[0.08] bg-[#182235] px-3 py-2 text-left transition hover:border-[#D4A351]/50 disabled:opacity-40"
                        >
                          <div className="text-[11px] font-semibold text-slate-100">
                            {inFestival ? 'Festival Aktif' : 'Ulusal Festival'}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            +İstikrar ({festivalCost}g)
                          </div>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {onIssueWarBond && (
                        <button
                          type="button"
                          onClick={onIssueWarBond}
                          className="flex-1 rounded-lg border border-white/[0.08] bg-[#182235] px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-200 hover:border-[#D4A351]/45"
                        >
                          Savaş Tahvili Çıkar
                        </button>
                      )}
                      {onBulkRebuild && damagedCount > 0 && (
                        <button
                          type="button"
                          onClick={onBulkRebuild}
                          className="flex-1 rounded-lg border border-orange-400/35 bg-orange-500/10 px-2.5 py-1.5 text-[10.5px] font-semibold text-orange-200 hover:bg-orange-500/20"
                        >
                          Tahribatı Onar ({damagedCount})
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Compact Collapsible: Strategic Resources, Market & Mega Projects */}
              <div className="rounded-xl border border-white/[0.08] bg-[#131B2E]">
                <button
                  type="button"
                  onClick={() => setShowAdvancedEco((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-300 transition hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <Package className="h-3.5 w-3.5 text-[#D4A351]" />
                    Stratejik Kaynaklar, Küresel Piyasa & Mega Projeler
                  </span>
                  {showAdvancedEco ? (
                    <ChevronUp className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                </button>

                {showAdvancedEco && (
                  <div className="space-y-4 border-t border-white/[0.07] p-4">
                    {/* Resources + Market */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                      {RESOURCE_ORDER.map((res) => {
                        const meta = RESOURCE_META[res];
                        const count = resSummary.effective[res];
                        const price = getDynamicResourcePrice(state, res);
                        return (
                          <div
                            key={res}
                            className="rounded-lg border border-white/[0.07] bg-[#182235] p-2 text-center"
                          >
                            <div className="text-[10.5px] font-semibold" style={{ color: meta.color }}>
                              {meta.name}
                            </div>
                            <div className="mt-0.5 font-mono text-sm font-bold text-white">{count}</div>
                            <div className="font-mono text-[9.5px] text-slate-400">{price}g</div>
                            {onTradeMarket && (
                              <div className="mt-1.5 flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => onTradeMarket(res, 'buy')}
                                  className="flex-1 rounded bg-[#10B981]/15 py-0.5 text-[9.5px] font-bold text-emerald-300 hover:bg-[#10B981]/25"
                                >
                                  Al
                                </button>
                                <button
                                  type="button"
                                  disabled={count <= 0}
                                  onClick={() => onTradeMarket(res, 'sell')}
                                  className="flex-1 rounded bg-[#D4A351]/15 py-0.5 text-[9.5px] font-bold text-[#D4A351] hover:bg-[#D4A351]/25 disabled:opacity-35"
                                >
                                  Sat
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Mega Projects */}
                    {onBuildMegaProject && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {MEGA_PROJECTS.map((mp) => {
                          const built = (player.megaProjects ?? []).includes(mp.id);
                          const cost = Math.round(mp.cost * infMult);
                          return (
                            <div
                              key={mp.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#182235] px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-slate-100">
                                  {mp.name}
                                </div>
                                <div className="truncate text-[10px] text-slate-400">{mp.effect}</div>
                              </div>
                              {built ? (
                                <span className="shrink-0 text-[10.5px] font-bold text-[#10B981]">
                                  Tamam ✓
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={player.treasury < cost}
                                  onClick={() => onBuildMegaProject(mp.id)}
                                  className="shrink-0 rounded-md bg-[#D4A351] px-2.5 py-1 font-mono text-[10.5px] font-bold text-[#0B1120] hover:bg-[#E0B468] disabled:opacity-40"
                                >
                                  {cost.toLocaleString('tr-TR')}g
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== TAB 2: ORDU & TEKNOLOJİ ===================== */}
          {tab === 'military' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Left: Technology Tree Allocation */}
                <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                        <FlaskConical className="h-3.5 w-3.5 text-[#D4A351]" />
                        Teknoloji (Sv. {player.techLevel})
                      </h3>
                      <div className="mt-1 h-1.5 w-40 overflow-hidden rounded-full bg-[#0F172A]">
                        <div className="h-full bg-[#D4A351]" style={{ width: `${techPct}%` }} />
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md bg-[#D4A351]/15 px-2 py-1 font-mono text-xs font-bold tabular-nums text-[#D4A351]">
                        {player.techPoints} Puan
                      </span>
                      {onAllocateTechBulk && player.techPoints >= 1 && (
                        <button
                          type="button"
                          onClick={() => onAllocateTechBulk('balanced')}
                          title="Mevcut tüm teknoloji puanlarını 5 dala tek seferde dengeli dağıt"
                          className="rounded-md border border-[#D4A351]/35 bg-[#D4A351]/12 px-2.5 py-1 text-[10.5px] font-semibold text-[#D4A351] transition hover:bg-[#D4A351]/22"
                        >
                          Otomatik Dağıt
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {TECH_BRANCHES.map((b) => (
                      <div
                        key={b.key}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#182235] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-100">{b.label}</span>
                            <span className="font-mono text-[10.5px] font-bold tabular-nums text-[#D4A351]">
                              Sv.{player.tech[b.key]}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400">{b.desc}</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={player.techPoints <= 0}
                            onClick={(e) => onAllocateTech(b.key, e.shiftKey ? 10 : 1)}
                            title="+1 Puan ekle (Shift+Tık: +10)"
                            className="flex h-7 w-7 items-center justify-center rounded-md bg-[#D4A351] text-[#0B1120] transition hover:bg-[#E0B468] disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={player.techPoints < 2}
                            onClick={(e) => onAllocateTech(b.key, e.shiftKey ? 25 : 5)}
                            title="+5 Puan ekle (Shift+Tık: +25)"
                            className="flex h-7 items-center justify-center rounded-md border border-[#D4A351]/35 bg-[#D4A351]/12 px-1.5 font-mono text-[10.5px] font-bold text-[#D4A351] transition hover:bg-[#D4A351]/25 disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            +5
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right: Army Doctrine + Command & Nuclear */}
                <div className="space-y-4">
                  {/* Doctrine */}
                  <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                        <Shield className="h-3.5 w-3.5 text-[#D4A351]" />
                        Ordu Doktrini
                      </h3>
                      <span className="text-[10px] text-slate-400">Süvari &gt; Topçu &gt; Piyade</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {DOCTRINE_ORDER.map((docId) => {
                        const def = ARMY_DOCTRINES[docId];
                        const isActive = activeDoc === docId;
                        const cost = Math.round(def.cost * infMult);
                        return (
                          <button
                            key={docId}
                            type="button"
                            disabled={isActive || !onChangeDoctrine}
                            onClick={() => onChangeDoctrine?.(docId)}
                            className={`rounded-lg border p-2.5 text-left transition ${
                              isActive
                                ? 'border-[#D4A351] bg-[#D4A351]/12'
                                : 'border-white/[0.07] bg-[#182235] hover:border-white/[0.18]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span className={isActive ? 'text-[#D4A351]' : 'text-slate-100'}>
                                {def.name}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400">
                                {isActive ? 'Aktif' : cost > 0 ? `${cost}g` : 'Ücretsiz'}
                              </span>
                            </div>
                            <div className="mt-1 text-[10px] leading-snug text-slate-400">
                              {def.effect}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* General, Military Advisor, Modernization & Nuclear */}
                  <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                      <Swords className="h-3.5 w-3.5 text-[#D4A351]" />
                      Komuta Kademesi & Nükleer
                    </h3>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={player.generalRank >= 5}
                        onClick={onPromoteGeneral}
                        className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#182235] px-3 py-2 text-left hover:border-[#D4A351]/50 disabled:opacity-45"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-100">
                            Başkomutan (Sv.{player.generalRank}/5)
                          </div>
                          <div className="text-[10px] text-slate-400">+%7 Savaş Gücü / sv</div>
                        </div>
                        <span className="font-mono text-[10.5px] font-bold text-[#D4A351]">
                          {player.generalRank >= 5 ? 'MAX' : `${Math.round((260 + player.generalRank * 210) * infMult)}g`}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={player.advisors.military >= 3}
                        onClick={() => onUpgradeAdvisor('military')}
                        className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#182235] px-3 py-2 text-left hover:border-[#D4A351]/50 disabled:opacity-45"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-100">
                            Serasker (Sv.{player.advisors.military}/3)
                          </div>
                          <div className="text-[10px] text-slate-400">+%6 Savaş Gücü / sv</div>
                        </div>
                        <span className="font-mono text-[10.5px] font-bold text-[#D4A351]">
                          {player.advisors.military >= 3 ? 'MAX' : `${Math.round((240 + player.advisors.military * 240) * infMult)}g`}
                        </span>
                      </button>

                      {onModernizeArmy && (
                        <button
                          type="button"
                          disabled={(player.armyModernization ?? 0) >= 5}
                          onClick={onModernizeArmy}
                          className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#182235] px-3 py-2 text-left hover:border-[#D4A351]/50 disabled:opacity-45"
                        >
                          <div>
                            <div className="text-xs font-semibold text-slate-100">
                              Modernizasyon ({player.armyModernization ?? 0}/5)
                            </div>
                            <div className="text-[10px] text-slate-400">+1 Askerî Teknoloji</div>
                          </div>
                          <span className="font-mono text-[10.5px] font-bold text-[#D4A351]">
                            {(player.armyModernization ?? 0) >= 5
                              ? 'MAX'
                              : `${Math.round((4500 + (player.armyModernization ?? 0) * 3500) * infMult).toLocaleString('tr-TR')}g`}
                          </span>
                        </button>
                      )}

                      {onBuildNuke && (
                        <button
                          type="button"
                          disabled={player.techLevel < 8 || !hasReactor}
                          onClick={onBuildNuke}
                          className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#182235] px-3 py-2 text-left hover:border-[#EF4444]/50 disabled:opacity-45"
                        >
                          <div>
                            <div className="flex items-center gap-1 text-xs font-semibold text-slate-100">
                              <Radiation className="h-3.5 w-3.5 text-[#D4A351]" />
                              Nükleer ({player.nukes ?? 0})
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {player.techLevel < 8
                                ? 'Teknoloji Sv.8 gerekli'
                                : !hasReactor
                                  ? 'Şehirde Reaktör inşa et'
                                  : 'Üretime hazır'}
                            </div>
                          </div>
                          <span className="font-mono text-[10.5px] font-bold text-rose-300">Üret</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ===================== TAB 3: POLİTİKA & REJİM ===================== */}
          {tab === 'politics' && (
            <div className="space-y-4">
              {/* Regime / Ideology Selection */}
              <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Devlet Rejimi / İdeoloji
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Mevcut: <strong className="text-[#D4A351]">{currentIdeo.name}</strong>
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {(Object.keys(IDEOLOGIES) as IdeologyId[]).map((iid) => {
                    const def = IDEOLOGIES[iid];
                    const active = currentIdeologyId === iid;
                    const cost = Math.round(def.changeCost * infMult);
                    return (
                      <button
                        key={iid}
                        type="button"
                        disabled={active || !onChangeIdeology}
                        onClick={() => onChangeIdeology?.(iid)}
                        className={`rounded-lg border p-2.5 text-left transition ${
                          active
                            ? 'border-[#D4A351] bg-[#D4A351]/12'
                            : 'border-white/[0.07] bg-[#182235] hover:border-white/[0.18]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span style={{ color: active ? '#D4A351' : def.color }}>{def.name}</span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {active ? 'Aktif' : `${cost}g`}
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] leading-snug text-slate-400">{def.summary}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Laws & Advisors */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#131B2E] p-4 lg:col-span-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                    <Gavel className="h-3.5 w-3.5 text-[#D4A351]" />
                    Devlet Yasaları
                  </h3>
                  <div className="space-y-2.5">
                    {LAW_GROUPS.map((grp) => {
                      const items = (Object.entries(LAWS) as [LawId, (typeof LAWS)[LawId]][]).filter(
                        ([, v]) => v.group === grp.group,
                      );
                      const activeLaw = player.activeLaws[grp.group];
                      return (
                        <div key={grp.group}>
                          <div className="mb-1 text-[10.5px] font-medium text-slate-400">
                            {grp.label}
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {items.map(([lawId, def]) => {
                              const active = activeLaw === lawId;
                              return (
                                <button
                                  key={lawId}
                                  type="button"
                                  disabled={active}
                                  onClick={() => onEnactLaw(lawId)}
                                  className={`rounded-lg border p-2 text-left transition ${
                                    active
                                      ? 'border-[#D4A351] bg-[#D4A351]/12'
                                      : 'border-white/[0.07] bg-[#182235] hover:border-white/[0.18]'
                                  }`}
                                >
                                  <div className="text-[11px] font-semibold text-slate-100">
                                    {def.name}
                                  </div>
                                  <div className="mt-0.5 text-[9.5px] text-slate-400">{def.effect}</div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Economy & Diplomacy Advisors + Simple Golden Age / Legacy */}
                <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                    <Award className="h-3.5 w-3.5 text-[#D4A351]" />
                    Danışmanlar & Altın Çağ
                  </h3>
                  {(['economy', 'diplomacy'] as AdvisorRole[]).map((role) => {
                    const lv = player.advisors[role];
                    const cost = Math.round((240 + lv * 240) * infMult);
                    return (
                      <button
                        key={role}
                        type="button"
                        disabled={lv >= 3}
                        onClick={() => onUpgradeAdvisor(role)}
                        className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-[#182235] px-3 py-2 text-left hover:border-[#D4A351]/50 disabled:opacity-45"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-100">
                            {role === 'economy' ? 'Defterdar' : 'Baş Diplomat'} (Sv.{lv}/3)
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {role === 'economy' ? '+%6 Vergi & -Enflasyon' : '+5 İlişki Bonusu'}
                          </div>
                        </div>
                        <span className="font-mono text-[10.5px] font-bold text-[#D4A351]">
                          {lv >= 3 ? 'MAX' : `${cost}g`}
                        </span>
                      </button>
                    );
                  })}

                  <div className="border-t border-white/[0.07] pt-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1 text-slate-300">
                        <Sparkles className="h-3.5 w-3.5 text-[#D4A351]" />
                        Miras Puanı
                      </span>
                      <span className="font-mono font-bold text-[#D4A351]">{legacyPts}</span>
                    </div>
                    <button
                      type="button"
                      disabled={inGoldenAge || legacyPts < 40}
                      onClick={onStartGoldenAge}
                      className="mt-2 w-full rounded-lg bg-[#D4A351] py-1.5 text-[11px] font-bold text-[#0B1120] transition hover:bg-[#E0B468] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {inGoldenAge ? 'Altın Çağ Aktif ✓' : 'Altın Çağ Başlat (40 Miras)'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Focus Tree, Legacy Perks & Formable Nations */}
              <div className="rounded-xl border border-white/[0.08] bg-[#131B2E]">
                <button
                  type="button"
                  onClick={() => setShowFocusAndFormables((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <Crown className="h-3.5 w-3.5 text-[#D4A351]" />
                    Ulusal Odak Ağacı ({unlockedFocuses.length}/12), Miras & Kurulabilir Devletler
                  </span>
                  {showFocusAndFormables ? (
                    <ChevronUp className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                </button>

                {showFocusAndFormables && (
                  <div className="space-y-4 border-t border-white/[0.07] p-4">
                    {/* 3-Branch Focus Tree */}
                    {onUnlockFocus && (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        {(['conquest', 'economy', 'diplomacy'] as FocusBranch[]).map((branch) => {
                          const title =
                            branch === 'conquest'
                              ? 'Fetih & Ordu'
                              : branch === 'economy'
                                ? 'Sanayi & Ekonomi'
                                : 'Diplomasi & Bilim';
                          const nodes = NATIONAL_FOCUSES.filter((f) => f.branch === branch);
                          return (
                            <div key={branch} className="space-y-1.5">
                              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                                {title}
                              </div>
                              {nodes.map((f) => {
                                const done = unlockedFocuses.includes(f.id);
                                const reqOk = !f.requires || unlockedFocuses.includes(f.requires);
                                const costG = Math.round(f.costGold * infMult);
                                const canBuy = !done && reqOk && player.treasury >= costG && legacyPts >= f.costLegacy;
                                return (
                                  <button
                                    key={f.id}
                                    type="button"
                                    disabled={!canBuy}
                                    onClick={() => onUnlockFocus(f.id)}
                                    className={`w-full rounded-lg border p-2 text-left transition ${
                                      done
                                        ? 'border-[#10B981]/40 bg-[#10B981]/10'
                                        : canBuy
                                          ? 'border-[#D4A351]/50 bg-[#182235] hover:bg-white/[0.07]'
                                          : 'border-white/[0.06] bg-[#182235]/60 opacity-60'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between text-[11px] font-semibold">
                                      <span className={done ? 'text-emerald-300' : 'text-slate-100'}>
                                        {f.name}
                                      </span>
                                      <span className="font-mono text-[9.5px] text-slate-400">
                                        {done ? '✓' : `${f.costLegacy}M`}
                                      </span>
                                    </div>
                                    <div className="mt-0.5 text-[9.5px] text-slate-400">{f.desc}</div>
                                  </button>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Compact Legacy Perks */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {(Object.entries(LEGACY_PERKS) as [LegacyPerkId, (typeof LEGACY_PERKS)[LegacyPerkId]][]).map(
                        ([pid, perk]) => {
                          const owned = unlockedLegacies.includes(pid);
                          return (
                            <button
                              key={pid}
                              type="button"
                              disabled={owned || legacyPts < perk.cost}
                              onClick={() => onUnlockLegacy(pid)}
                              className={`rounded-lg border p-2 text-left transition ${
                                owned
                                  ? 'border-[#10B981]/40 bg-[#10B981]/10'
                                  : 'border-white/[0.07] bg-[#182235] hover:border-[#D4A351]/50 disabled:opacity-45'
                              }`}
                            >
                              <div className="flex items-center justify-between text-[11px] font-semibold">
                                <span className={owned ? 'text-emerald-300' : 'text-slate-100'}>
                                  {perk.name}
                                </span>
                                <span className="font-mono text-[9.5px] text-[#D4A351]">
                                  {owned ? '✓' : `${perk.cost}M`}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[9.5px] text-slate-400">{perk.desc}</div>
                            </button>
                          );
                        },
                      )}
                    </div>

                    {/* Formable Nations */}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {FORMABLE_NATIONS.map((fn) => {
                        const already = state.formedNations.includes(fn.id);
                        const ready =
                          !already && fn.requiredProvinces.every((cid) => ownsRequiredCountry(state, player.id, cid));
                        const ownedReq = fn.requiredProvinces.filter((cid) =>
                          ownsRequiredCountry(state, player.id, cid),
                        ).length;
                        return (
                          <div
                            key={fn.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#182235] px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-slate-100">
                                {fn.name}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                Gereksinim: {ownedReq}/{fn.requiredProvinces.length} ülke
                              </div>
                            </div>
                            {already ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                            ) : (
                              <button
                                type="button"
                                disabled={!ready}
                                onClick={() => onFormNation(fn.id)}
                                className="shrink-0 rounded-md bg-[#D4A351] px-2.5 py-1 text-[10.5px] font-bold text-[#0B1120] hover:bg-[#E0B468] disabled:opacity-35"
                              >
                                İlan Et
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== TAB 4: DİPLOMASİ & KONSEY ===================== */}
          {tab === 'diplomacy' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Active Wars */}
                <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                      <Swords className="h-3.5 w-3.5 text-[#EF4444]" />
                      Aktif Savaşlar ({activeWars.length})
                    </h3>
                    <span className="font-mono text-[10.5px] text-slate-400">
                      Diplomasi Puanı: <strong className="text-slate-100">{Math.floor(player.diplomacyPoints)}</strong>
                    </span>
                  </div>
                  {activeWars.length === 0 ? (
                    <div className="rounded-lg border border-white/[0.06] bg-[#182235]/70 py-5 text-center text-xs text-slate-400">
                      Aktif savaş bulunmuyor.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activeWars.map((w) => {
                        const enemyId = w.attackerId === player.id ? w.defenderId : w.attackerId;
                        const enemy = state.nations[enemyId];
                        const score = Math.round(getWarScoreFor(w, player.id));
                        return (
                          <div
                            key={w.id}
                            className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#182235] px-3 py-2"
                          >
                            <div className="flex items-center gap-2">
                              <NationFlag
                                nationId={enemyId}
                                color={enemy?.color ?? '#ef4444'}
                                name={enemy?.name}
                                size="xs"
                              />
                              <div>
                                <div className="text-xs font-semibold text-white">
                                  {enemy?.name ?? enemyId}
                                </div>
                                <div
                                  className={`font-mono text-[10px] ${
                                    score >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                                  }`}
                                >
                                  Skor: {score >= 0 ? `+${score}` : score}
                                </div>
                              </div>
                            </div>
                            {onOpenPeace && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenPeace(w.id);
                                }}
                                className="rounded-md bg-[#D4A351] px-2.5 py-1 text-[10.5px] font-bold text-[#0B1120] hover:bg-[#E0B468]"
                              >
                                Barış Masası
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Allies & Incoming Offers */}
                <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                    <Handshake className="h-3.5 w-3.5 text-[#10B981]" />
                    Müttefikler ({alliedNations.length}) & Teklifler ({myOffers.length})
                  </h3>

                  {alliedNations.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {alliedNations.map((ally) => (
                        <button
                          key={ally.id}
                          type="button"
                          onClick={() => {
                            if (onOpenCountryInfo) {
                              onClose();
                              onOpenCountryInfo(ally.id);
                            }
                          }}
                          className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#182235] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-[#D4A351]/50"
                        >
                          <NationFlag nationId={ally.id} color={ally.color} name={ally.name} size="xs" />
                          {ally.name}
                        </button>
                      ))}
                    </div>
                  )}

                  {myOffers.length > 0 ? (
                    <div className="space-y-2">
                      {myOffers.map((offer) => {
                        const sender = state.nations[offer.fromNationId];
                        return (
                          <div
                            key={offer.id}
                            className="space-y-1.5 rounded-lg border border-white/[0.07] bg-[#182235] p-2.5"
                          >
                            <div className="text-[11px] font-semibold text-white">
                              {sender?.name ?? offer.fromNationId}
                            </div>
                            <p className="text-[10.5px] text-slate-300">{offer.summary}</p>
                            {onRespondOffer && (
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onRespondOffer(offer.id, true)}
                                  className="flex-1 rounded bg-[#10B981] py-1 text-[10.5px] font-bold text-slate-950"
                                >
                                  Kabul Et
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRespondOffer(offer.id, false)}
                                  className="rounded border border-white/[0.08] bg-[#0F172A] px-2.5 py-1 text-[10.5px] text-slate-300"
                                >
                                  Reddet
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    alliedNations.length === 0 && (
                      <div className="rounded-lg border border-white/[0.06] bg-[#182235]/70 py-5 text-center text-xs text-slate-400">
                        Henüz müttefikin veya bekleyen teklifin yok.
                      </div>
                    )
                  )}
                </div>
              </div>

              {/* Global Council, Counter-Intel & World Ledger Quick Row */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {onUpgradeCounterIntel && (
                  <button
                    type="button"
                    disabled={(player.counterIntelLevel ?? 0) >= 3}
                    onClick={onUpgradeCounterIntel}
                    className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#182235] p-3.5 text-left transition hover:border-[#D4A351]/50 disabled:opacity-50"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-100">
                        Karşı-İstihbarat (Sv.{player.counterIntelLevel ?? 0}/3)
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        Aktif casus ağı: {(player.spyTargetIds ?? []).length} ülke
                      </div>
                    </div>
                    <span className="font-mono text-[11px] font-bold text-[#D4A351]">
                      {(player.counterIntelLevel ?? 0) >= 3 ? 'MAX' : 'Yükselt'}
                    </span>
                  </button>
                )}

                {onOpenCouncil && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCouncil();
                    }}
                    className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#182235] p-3.5 text-left transition hover:border-sky-400/50"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                        <Globe2 className="h-3.5 w-3.5 text-sky-400" />
                        Küresel Konsey (BM)
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {state.councilSession && !state.councilSession.resolved
                          ? 'Aktif oylama bekliyor!'
                          : 'Aktif kararlar ve oylamalar'}
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-sky-300">Aç →</span>
                  </button>
                )}

                {onOpenLedger && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLedger();
                    }}
                    className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#182235] p-3.5 text-left transition hover:border-[#10B981]/50"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                        <BarChart3 className="h-3.5 w-3.5 text-[#10B981]" />
                        Dünya Devletleri Tablosu
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        Tüm ülkelerin nüfus, rejim ve ekonomi sırası
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-[#10B981]">Aç →</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
