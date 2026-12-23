import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  Banknote,
  CheckCircle2,
  Coins,
  Crown,
  FlaskConical,
  Gavel,
  GitBranch,
  Landmark,
  Package,
  Plus,
  Shield,
  Sparkles,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import {
  calculateNationFinances,
  getInflationMultiplier,
  getNationProvinces,
  ownsRequiredCountry,
} from '../engine';
import {
  getDynamicResourcePrice,
  getNationIdeologyId,
  getNationResourceSummary,
} from '../expansionEngine';
import {
  BUILDINGS,
  ECONOMIC_CYCLE_META,
  FORMABLE_NATIONS,
  formatNationNameForIdeology,
  IDEOLOGIES,
  LAWS,
  LEGACY_PERKS,
  MEGA_PROJECTS,
  NATIONAL_FOCUSES,
  RESOURCE_META,
} from '../scenarios';
import type {
  AdvisorRole,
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
import { TURKISH_COUNTRY_NAMES } from '../worldMap';

export type EmpireModalTab =
  | 'economy'
  | 'bulk'
  | 'focus'
  | 'resources'
  | 'legacy'
  | 'tech'
  | 'laws'
  | 'formables';

interface EmpireModalProps {
  state: ImperiumGameState;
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
  onAllocateTech: (branch: keyof TechAllocation) => void;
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
  onClose: () => void;
}

const TECH_BRANCHES: { key: keyof TechAllocation; label: string; desc: string }[] = [
  { key: 'military', label: 'Askeri Doktrin', desc: '+%8 Ordu Saldırı & Savunma Gücü' },
  { key: 'economy', label: 'Ekonomi & Sanayi', desc: '+%7 Şehir Ekonomi Büyümesi & Yatırım' },
  { key: 'taxation', label: 'Maliye & Vergi', desc: '+%5.5 Vergi Toplama Verimliliği' },
  { key: 'population', label: 'Tarım & İnsan Gücü', desc: '+%8 Nüfus & İnsan Gücü Yenilenmesi' },
  { key: 'administration', label: 'Devlet Yönetimi', desc: '-%4 Ordu Bakımı, -%0.1 Enflasyon & +4 Asimilasyon' },
];

const ADVISOR_META: { role: AdvisorRole; name: string; effect: string }[] = [
  { role: 'economy', name: 'Baş Defterdar (Ekonomi)', effect: 'Sv. başına +%8 Vergi & -%0.18 Enflasyon' },
  { role: 'military', name: 'Serasker (Askeri)', effect: 'Sv. başına +%6 Ordu Savaş Gücü' },
  { role: 'diplomacy', name: 'Baş Diplomat', effect: 'Sv. başına +5 İlişki Geliştirme Bonusu' },
];

const LAW_GROUPS: { group: 'economy' | 'military' | 'governance'; label: string }[] = [
  { group: 'economy', label: 'Ekonomi Yasaları' },
  { group: 'military', label: 'Askerlik Yasaları' },
  { group: 'governance', label: 'Yönetim Yasaları' },
];

export const EmpireModal: React.FC<EmpireModalProps> = ({
  state,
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
  onClose,
}) => {
  const [tab, setTab] = useState<EmpireModalTab>(initialTab);
  const [massBuildingId, setMassBuildingId] = useState<BuildingId>('farm');
  const [massScope, setMassScope] = useState<MassBuildScope>('all');
  const [massTargetNationId, setMassTargetNationId] = useState<string>('');
  const player = state.nations[state.playerNationId];
  const fin = calculateNationFinances(state, state.playerNationId);

  if (!player) return null;

  const currentIdeologyId = getNationIdeologyId(player);
  const resSummary = getNationResourceSummary(state, state.playerNationId);
  const unlockedFocuses = player.unlockedFocuses ?? [];
  const damagedCount = getNationProvinces(state, state.playerNationId).filter(
    (p) => p.controllerId === state.playerNationId && (p.devastation ?? 0) >= 2,
  ).length;
  const cycleMeta = ECONOMIC_CYCLE_META[state.economicCycle ?? 'stable'];

  const infMult = getInflationMultiplier(player);
  const ownedProvs = getNationProvinces(state, state.playerNationId);
  const unassimilatedCount = ownedProvs.filter((p) => p.controllerId === state.playerNationId && p.assimilation < 100).length;
  const legacyPts = player.legacyPoints ?? 0;
  const unlockedLegacies = player.unlockedLegacies ?? [];
  const inGoldenAge = (player.goldenAgeUntilTurn ?? 0) >= state.turn;
  const inFestival = (player.festivalUntilTurn ?? 0) >= state.turn;
  const festivalCost = Math.round((240 + ownedProvs.length * 18) * infMult);
  const techNeed = 110 + player.techLevel * 32;
  const techPct = Math.min(100, Math.round((player.techProgress / techNeed) * 100));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex h-[min(86vh,720px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#081022] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-400/20 bg-[#0b152c] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/40 shadow"
              style={{ backgroundColor: player.color }}
            >
              <Landmark className="h-4 w-4 text-white drop-shadow" />
            </span>
            <div>
              <h2 className="font-serif text-lg font-bold text-amber-100">
                {player.name} — Devlet & Maliye Yönetimi
              </h2>
              <p className="text-xs text-slate-400">
                Hazine: <strong className="text-amber-300">{Math.round(player.treasury).toLocaleString('tr-TR')} Altın</strong> •
                Enflasyon: <strong className={player.inflation >= 15 ? 'text-rose-400' : 'text-emerald-300'}>%{player.inflation.toFixed(1)}</strong> •
                İnsan Gücü: <strong className="text-sky-300">{Math.round(player.manpower).toLocaleString('tr-TR')}/{player.maxManpower.toLocaleString('tr-TR')}</strong>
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

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-slate-800 bg-slate-950/60 px-4 py-2">
          {[
            { id: 'economy' as const, label: 'Ekonomi & Maliye', icon: Coins },
            {
              id: 'focus' as const,
              label: `Rejim & Odak (${unlockedFocuses.length}/12)`,
              icon: GitBranch,
            },
            {
              id: 'resources' as const,
              label: 'Kaynak & İstihbarat',
              icon: Package,
            },
            {
              id: 'bulk' as const,
              label: `Toplu Yönetim${unassimilatedCount > 0 ? ` (${unassimilatedCount})` : ''}`,
              icon: TrendingUp,
            },
            {
              id: 'legacy' as const,
              label: `Miras & Altın Çağ (${legacyPts})`,
              icon: Sparkles,
            },
            {
              id: 'tech' as const,
              label: `Teknoloji${player.techPoints > 0 ? ` (+${player.techPoints})` : ''}`,
              icon: FlaskConical,
            },
            { id: 'laws' as const, label: 'Yasalar & Konsey', icon: Gavel },
            { id: 'formables' as const, label: 'Kurulabilir', icon: Crown },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'economy' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* Income / Expense Breakdown */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2 text-xs">
                  <h3 className="font-serif text-sm font-bold text-amber-200">
                    Tur Başına Hazine Dengesi
                  </h3>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Vergi Geliri</span>
                    <span className="font-semibold tabular-nums text-emerald-400">+{fin.taxIncome}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Stratejik Kaynak Geliri</span>
                    <span className="font-semibold tabular-nums text-emerald-400">+{fin.resourceIncome}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Ticaret Anlaşması Geliri</span>
                    <span className="font-semibold tabular-nums text-sky-300">+{fin.tradeIncome}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Vasal &amp; Savaş Tazminatı</span>
                    <span className="font-semibold tabular-nums text-emerald-400">
                      {fin.vassalIncome >= 0 ? `+${fin.vassalIncome}` : fin.vassalIncome}
                    </span>
                  </div>
                  <div className="my-1 border-t border-slate-800" />
                  <div className="flex justify-between">
                    <span className="text-slate-400">Ordu Bakımı &amp; Savaş İkmali</span>
                    <span className="font-semibold tabular-nums text-rose-400">-{fin.armyUpkeep}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Bina Bakım Gideri</span>
                    <span className="font-semibold tabular-nums text-rose-400">-{fin.buildingUpkeep}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">İmparatorluk Bürokrasi Gideri</span>
                    <span className="font-semibold tabular-nums text-orange-300">-{fin.bureaucracyCost}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Devlet Kredisi Faizi ({player.loans} kredi)</span>
                    <span className="font-semibold tabular-nums text-rose-400">-{fin.loanInterest}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Araştırma Bütçesi</span>
                    <span className="font-semibold tabular-nums text-purple-300">-{fin.researchCost}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Ekonomi Yatırımı</span>
                    <span className="font-semibold tabular-nums text-sky-300">-{fin.investCost}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Enflasyonla Mücadele</span>
                    <span className="font-semibold tabular-nums text-teal-300">-{fin.antiInflationCost}</span>
                  </div>
                  <div className="my-1 border-t border-amber-400/25 pt-2 flex justify-between text-sm">
                    <span className="font-bold text-white">Net Bakiye / Tur</span>
                    <span
                      className={`font-extrabold tabular-nums ${
                        fin.netIncome >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {fin.netIncome >= 0 ? `+${fin.netIncome}` : fin.netIncome} Altın
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 text-[11px] text-sky-300">
                    <span>İnsan Gücü Yenilenmesi</span>
                    <span className="font-bold tabular-nums">+{fin.manpowerGain.toLocaleString('tr-TR')} / tur</span>
                  </div>
                </div>

                {/* Budget Sliders */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3.5">
                  <h3 className="font-serif text-sm font-bold text-amber-200">
                    Maliye & Para Politikası
                  </h3>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-200">Vergi Oranı</span>
                      <span className="font-bold tabular-nums text-amber-300">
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
                      className="mt-1 w-full accent-amber-400"
                    />
                    <div className="text-[10px] text-slate-400">
                      %30 üzeri vergi hem İstikrarı düşürür hem Enflasyonu körükler.
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-200">Enflasyonla Mücadele (Merkez Bankası)</span>
                      <span className="font-bold tabular-nums text-teal-300">
                        %{Math.round(player.antiInflationRate * 100)} (
                        {fin.inflationDelta > 0 ? `+${fin.inflationDelta}` : fin.inflationDelta}%/tur)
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
                      className="mt-1 w-full accent-teal-400"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-200">Teknoloji Araştırması</span>
                      <span className="font-bold tabular-nums text-purple-300">
                        %{Math.round(player.researchRate * 100)}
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
                      className="mt-1 w-full accent-purple-400"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-200">Şehir Kalkınma Yatırımı</span>
                      <span className="font-bold tabular-nums text-sky-300">
                        %{Math.round(player.investRate * 100)}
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
                      className="mt-1 w-full accent-sky-400"
                    />
                  </div>
                </div>
              </div>

              {/* Central Bank Loans & War Exhaustion / Coalition Risk */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-amber-400/25 bg-slate-900/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-serif text-sm font-bold text-amber-200">
                      <Banknote className="h-4 w-4 text-amber-400" />
                      Devlet Kredisi ({player.loans}/5)
                    </span>
                    <span className="flex items-center gap-1 text-xs font-bold text-amber-300">
                      <TrendingUp className="h-3.5 w-3.5" />
                      Enflasyon: %{player.inflation.toFixed(1)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Enflasyon tüm asker, bina ve bakım giderlerini <strong>+%{player.inflation.toFixed(1)}</strong> artırır.
                    Acil savaş finansmanı için kredi çekebilirsin (32 Altın/tur faiz).
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={player.loans >= 5}
                      onClick={onTakeLoan}
                      className="rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-xs font-bold text-amber-100 transition hover:bg-amber-400/25 disabled:opacity-40"
                    >
                      Kredi Çek (+600g / +%3.5 Enf.)
                    </button>
                    <button
                      type="button"
                      disabled={player.loans <= 0}
                      onClick={onRepayLoan}
                      className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/25 disabled:opacity-40"
                    >
                      Kredi Öde (-640g / -%1 Enf.)
                    </button>
                  </div>

                  {/* War Bonds + Auto-Invest Surplus Fund + Economic Cycle */}
                  <div className="mt-2 space-y-2 border-t border-slate-800 pt-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Küresel Ekonomi Döngüsü:</span>
                      <span className="font-bold" style={{ color: cycleMeta.color }}>
                        {cycleMeta.name}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {onIssueWarBond && (
                        <button
                          type="button"
                          disabled={(player.warBondUntilTurn ?? 0) > state.turn}
                          onClick={onIssueWarBond}
                          className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-2 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-400/25 disabled:opacity-40"
                        >
                          {(player.warBondUntilTurn ?? 0) > state.turn
                            ? `Tahvil Aktif (${(player.warBondUntilTurn ?? 0) - state.turn}T)`
                            : '📜 Savaş Tahvili Çıkar'}
                        </button>
                      )}
                      {onToggleAutoInvest && (
                        <button
                          type="button"
                          onClick={onToggleAutoInvest}
                          className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                            player.autoInvestSurplus
                              ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                              : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                          }`}
                          title="Hazine enflasyon tavanına yaklaşınca fazla altını otomatik şehirlere yatırır!"
                        >
                          🤖 Oto-Yatırım: {player.autoInvestSurplus ? 'AÇIK' : 'KAPALI'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3 text-xs">
                  <h3 className="flex items-center gap-2 font-serif text-sm font-bold text-amber-200">
                    <AlertTriangle className="h-4 w-4 text-orange-400" />
                    Savaş Yorgunluğu & Koalisyon Riski
                  </h3>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-300">Savaş Yorgunluğu</span>
                      <span className="font-bold text-orange-300">%{Math.round(player.warExhaustion)} / 100</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-500"
                        style={{ width: `${Math.min(100, player.warExhaustion)}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-300">Saldırgan Genişleme (AE)</span>
                      <span
                        className={`font-bold ${
                          player.aggressiveExpansion >= 38 ? 'text-rose-400' : 'text-emerald-300'
                        }`}
                      >
                        {Math.round(player.aggressiveExpansion)} / 100{' '}
                        {player.aggressiveExpansion >= 38 && '(KOALİSYON RİSKİ!)'}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 via-amber-400 to-rose-600"
                        style={{ width: `${Math.min(100, player.aggressiveExpansion)}%` }}
                      />
                    </div>
                    <div className="mt-1 text-[10px] text-slate-400">
                      Çok hızlı şehir ilhak etmek AE’yi 38 üzerine çıkarır ve komşuları sana karşı Koalisyon kurmaya iter!
                    </div>
                  </div>
                </div>
              </div>

              {/* Dev Projeler & Harikalar (Gold Sinks!) */}
              {onBuildMegaProject && (
                <div className="rounded-2xl border border-amber-400/30 bg-slate-900/70 p-4">
                  <h3 className="mb-2 font-serif text-sm font-bold text-amber-200">
                    Dev Projeler & Harikalar (Yüksek Hazine Yatırımı)
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {MEGA_PROJECTS.map((mp) => {
                      const built = (player.megaProjects ?? []).includes(mp.id);
                      const cost = Math.round(mp.cost * infMult);
                      return (
                        <button
                          key={mp.id}
                          type="button"
                          disabled={built}
                          onClick={() => onBuildMegaProject(mp.id)}
                          className={`rounded-xl border p-3 text-left transition ${
                            built
                              ? 'border-emerald-400/50 bg-emerald-500/15'
                              : 'border-slate-700 bg-slate-950/75 hover:border-amber-400/60 hover:bg-slate-900'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-xs font-bold">
                            <span style={{ color: mp.color }}>{mp.name}</span>
                            <span className="font-mono text-[10px] text-amber-200">
                              {built ? 'TAMAMLANDI ✓' : `${cost.toLocaleString('tr-TR')}g`}
                            </span>
                          </div>
                          <div className="mt-1 text-[10px] leading-snug text-slate-400">{mp.effect}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'bulk' && (
            <div className="space-y-4">
              {/* NEW: 7-BUILDING MASS CONSTRUCTION SYSTEM */}
              {onBulkBuild && (
                <div className="rounded-2xl border border-emerald-400/35 bg-gradient-to-br from-emerald-950/30 to-slate-900/80 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-sm font-bold text-emerald-200">
                        🏗️ Toplu Bina İnşa Sistemi (Tüm 7 Bina Türü!)
                      </h3>
                      <p className="text-[11px] text-slate-300">
                        İstediğin binayı ve kapsamı (tüm şehirler, sınırlar veya seçtiğin bir ülkeye komşu şehirler) seçip tek tıkla topluca inşa et!
                      </p>
                    </div>
                    {damagedCount > 0 && onBulkRebuild && (
                      <button
                        type="button"
                        onClick={onBulkRebuild}
                        className="rounded-xl border border-orange-400/50 bg-orange-500/20 px-3 py-1.5 text-xs font-extrabold text-orange-100 hover:bg-orange-500/35"
                      >
                        🔧 Toplu Yeniden İmar ({damagedCount} Tahrip Şehir)
                      </button>
                    )}
                  </div>

                  {/* Building Type Selector */}
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
                    {(Object.keys(BUILDINGS) as BuildingId[]).map((bid) => {
                      const b = BUILDINGS[bid];
                      const active = massBuildingId === bid;
                      return (
                        <button
                          key={bid}
                          type="button"
                          onClick={() => setMassBuildingId(bid)}
                          className={`rounded-xl border px-2 py-2 text-center text-[11px] font-bold transition ${
                            active
                              ? 'border-emerald-400 bg-emerald-500/25 text-white'
                              : 'border-slate-700 bg-slate-950/75 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          <div>{b.name}</div>
                          <div className="mt-0.5 font-mono text-[9px] text-amber-300">
                            {Math.round(b.baseCost * infMult).toLocaleString('tr-TR')}g+
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Scope Selector + Country Picker */}
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        { id: 'all' as MassBuildScope, label: 'Tüm Şehirler' },
                        { id: 'border' as MassBuildScope, label: 'Tüm Sınırlar' },
                        { id: 'coastal' as MassBuildScope, label: 'Kıyı Şehirleri' },
                        { id: 'vs_nation' as MassBuildScope, label: 'Seçili Ülke Sınırı' },
                      ]
                    ).map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setMassScope(sc.id)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                          massScope === sc.id
                            ? 'bg-amber-400 text-slate-950'
                            : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}

                    {massScope === 'vs_nation' && (
                      <select
                        value={massTargetNationId}
                        onChange={(e) => setMassTargetNationId(e.target.value)}
                        className="rounded-lg border border-amber-400/50 bg-slate-950 px-2.5 py-1 text-xs text-amber-100"
                      >
                        <option value="">-- Komşu Ülke Seç --</option>
                        {Object.values(state.nations)
                          .filter((n) => !n.eliminated && n.id !== player.id)
                          .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
                          .map((n) => (
                            <option key={n.id} value={n.id}>
                              {n.name}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>

                  {/* Execute Mass Build by Budget Fraction */}
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { f: 0.25, label: 'Hazine %25' },
                      { f: 0.5, label: 'Hazine %50' },
                      { f: 0.75, label: 'Hazine %75' },
                      { f: 1.0, label: 'Tüm Hazine' },
                    ].map((opt) => (
                      <button
                        key={opt.f}
                        type="button"
                        disabled={massScope === 'vs_nation' && !massTargetNationId}
                        onClick={() =>
                          onBulkBuild(
                            massBuildingId,
                            massScope,
                            opt.f,
                            massScope === 'vs_nation' ? massTargetNationId : undefined,
                          )
                        }
                        className="rounded-xl bg-emerald-500/25 py-2 text-xs font-extrabold text-emerald-100 transition hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-40"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* AoH2 Bulk Economic Investment */}
                <div className="rounded-2xl border border-amber-400/30 bg-slate-900/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 font-serif text-sm font-bold text-amber-200">
                      <Coins className="h-4 w-4 text-amber-400" />
                      Tüm Şehirlere Toplu Yatırım
                    </h3>
                    <span className="rounded bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                      {Math.round(210 * infMult)}g / şehir
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Tek tek şehir seçmek yerine en az gelişmiş ve en kalabalık şehirlerinden
                    başlayarak bütçenin seçtiğin oranıyla aynı anda ekonomi ve kalkınma yatırımı yap!
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { frac: 0.25, label: 'Hazine %25' },
                      { frac: 0.5, label: 'Hazine %50' },
                      { frac: 0.75, label: 'Hazine %75' },
                    ].map((opt) => (
                      <button
                        key={opt.frac}
                        type="button"
                        onClick={() => onBulkInvest(opt.frac)}
                        className="rounded-xl border border-amber-400/45 bg-amber-400/15 px-3 py-2.5 text-xs font-extrabold text-amber-100 transition hover:bg-amber-400/30"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* AoH2 Bulk Assimilation */}
                <div className="rounded-2xl border border-emerald-400/30 bg-slate-900/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 font-serif text-sm font-bold text-emerald-200">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      Toplu Asimilasyon Kampanyası
                    </h3>
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      {unassimilatedCount} Şehir Bekliyor
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Yeni fethettiğin ve asimilasyonu %100 olmayan tüm şehirlerde tek tıkla kültürel
                    bütünleşme ve isyan azaltma başlat! (Şehir başı {Math.round(135 * infMult)} Altın)
                  </p>
                  <button
                    type="button"
                    disabled={unassimilatedCount === 0}
                    onClick={onBulkAssimilate}
                    className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 py-2.5 text-xs font-extrabold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {unassimilatedCount === 0
                      ? 'Tüm Şehirler %100 Asimile ✓'
                      : `Tüm ${unassimilatedCount} Şehirde Asimilasyon Başlat!`}
                  </button>
                </div>
              </div>

              {/* AoH2 National Festival */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-sky-400/35 bg-gradient-to-r from-sky-950/60 via-slate-900/80 to-indigo-950/60 p-4">
                <div className="max-w-xl">
                  <div className="flex items-center gap-2 font-serif text-base font-bold text-sky-200">
                    <Sparkles className="h-4 w-4 text-amber-300" />
                    AoH2 Ulusal Festival Düzenle
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    Tüm ülkede 6 turluk şenlik ilan et: anında <strong className="text-emerald-300">+12 İstikrar</strong>, tüm
                    şehirlerde <strong className="text-sky-300">-18 İsyan</strong>, +%{35} Nüfus büyümesi ve +%15 İnsan Gücü!
                  </p>
                </div>
                <button
                  type="button"
                  disabled={inFestival}
                  onClick={onHostFestival}
                  className="rounded-xl border border-amber-400/60 bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-400"
                >
                  {inFestival
                    ? `Devam Ediyor (${(player.festivalUntilTurn ?? 0) - state.turn + 1} tur)`
                    : `Festival Başlat (${festivalCost.toLocaleString('tr-TR')} Altın)`}
                </button>
              </div>
            </div>
          )}

          {tab === 'legacy' && (
            <div className="space-y-4">
              {/* AoH3 Golden Age Banner */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-amber-400/60 bg-gradient-to-r from-amber-500/20 via-yellow-500/10 to-orange-500/20 p-4">
                <div>
                  <div className="flex items-center gap-2 font-serif text-base font-bold text-amber-200">
                    <Crown className="h-5 w-5 text-amber-300" />
                    AoH3 Uygarlık Altın Çağı (12 Tur)
                  </div>
                  <p className="mt-1 text-xs text-slate-200">
                    Tüm imparatorlukta Altın Çağ başlat: <strong className="text-amber-300">+%22 Vergi Geliri</strong>,{' '}
                    <strong className="text-emerald-300">+%20 İnsan Gücü</strong>,{' '}
                    <strong className="text-purple-300">+%25 Araştırma</strong> ve ordulara <strong className="text-rose-300">+%8 Moral Savaş Gücü</strong>!
                  </p>
                </div>
                <button
                  type="button"
                  disabled={inGoldenAge}
                  onClick={onStartGoldenAge}
                  className="rounded-xl border border-amber-300 bg-gradient-to-r from-yellow-400 to-amber-500 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {inGoldenAge
                    ? `★ ALTIN ÇAĞ AKTİF (${(player.goldenAgeUntilTurn ?? 0) - state.turn + 1} tur)`
                    : `ALTIN ÇAĞ İLAN ET (85 Miras • ${Math.round(380 * infMult)}g)`}
                </button>
              </div>

              {/* Legacy Points Header */}
              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2.5 text-xs">
                <span className="text-slate-300">
                  Miras Puanı her tur şehir sayına göre otomatik birikir ve kalıcı uygarlık bonusları açar.
                </span>
                <span className="font-mono text-sm font-extrabold text-amber-300">
                  {legacyPts} Miras Puanı
                </span>
              </div>

              {/* 6 AoH3 Civilization Legacy Perks */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(Object.keys(LEGACY_PERKS) as LegacyPerkId[]).map((pid) => {
                  const perk = LEGACY_PERKS[pid];
                  const unlocked = unlockedLegacies.includes(pid);
                  return (
                    <div
                      key={pid}
                      className={`flex flex-col justify-between rounded-2xl border p-4 ${
                        unlocked
                          ? 'border-emerald-400/50 bg-emerald-500/10'
                          : 'border-slate-800 bg-slate-900/65'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                            {perk.category}
                          </span>
                          <span className="text-[11px] font-bold text-slate-300">
                            {unlocked ? 'AÇILDI ✓' : `${perk.cost} Puan`}
                          </span>
                        </div>
                        <div className="mt-2 font-serif text-sm font-bold text-white">
                          {perk.name}
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-300">{perk.desc}</p>
                      </div>
                      <button
                        type="button"
                        disabled={unlocked || legacyPts < perk.cost}
                        onClick={() => onUnlockLegacy(pid)}
                        className="mt-3 w-full rounded-xl border border-amber-400/40 bg-amber-400/20 py-2 text-xs font-extrabold text-amber-100 transition hover:bg-amber-400/35 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {unlocked ? 'Aktif Miras ✓' : `Mirası Aç (${perk.cost} Puan)`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'tech' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-purple-400/30 bg-slate-900/70 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-purple-200">
                    Teknoloji Seviyesi {player.techLevel} → {player.techLevel + 1}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-amber-300">
                      Kullanılabilir Puan: {player.techPoints}
                    </span>
                    {onAllocateTechBulk && player.techPoints >= 5 && (
                      <button
                        type="button"
                        onClick={() => onAllocateTechBulk('balanced')}
                        className="rounded-lg border border-purple-400/50 bg-purple-500/25 px-2.5 py-1 text-[10px] font-bold text-purple-100 hover:bg-purple-500/40"
                      >
                        Tümünü Dengeli Dağıt ({player.techPoints})
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-purple-500 to-fuchsia-400"
                    style={{ width: `${techPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {TECH_BRANCHES.map((b) => (
                  <div
                    key={b.key}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">
                        {b.label}{' '}
                        <span className="ml-1 rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] text-purple-300">
                          Sv.{player.tech[b.key]}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{b.desc}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {onAllocateTechBulk && player.techPoints >= 10 && (
                        <button
                          type="button"
                          onClick={() => onAllocateTechBulk(b.key, 10)}
                          className="h-8 rounded-lg border border-purple-400/50 bg-purple-500/25 px-2 font-mono text-[11px] font-bold text-purple-100 transition hover:bg-purple-500/40"
                          title="Bu dala +10 puan ekle"
                        >
                          +10
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={player.techPoints <= 0}
                        onClick={() => onAllocateTech(b.key)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-500 font-bold text-white transition hover:bg-purple-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-600"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4">
                <div className="flex items-center gap-3">
                  <Award className="h-8 w-8 text-amber-400" />
                  <div>
                    <div className="font-serif text-sm font-bold text-amber-100">
                      Başkomutan Rütbesi: {player.generalRank} / 5
                    </div>
                    <div className="text-xs text-slate-300">
                      Her rütbe tüm ordularına <strong>+%7 Savaş Gücü</strong> kazandırır (Şu an: +
                      %{player.generalRank * 7}).
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={player.generalRank >= 5}
                  onClick={onPromoteGeneral}
                  className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-40"
                >
                  {player.generalRank >= 5
                    ? 'MAKSİMUM RÜTBE'
                    : `Terfi Ettir (${Math.round(280 * (player.generalRank + 1) * infMult)} Altın)`}
                </button>
              </div>
            </div>
          )}

          {tab === 'laws' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {LAW_GROUPS.map((g) => (
                  <div
                    key={g.group}
                    className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2"
                  >
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      {g.label}
                    </h3>
                    {(Object.keys(LAWS) as LawId[])
                      .filter((lid) => LAWS[lid].group === g.group)
                      .map((lid) => {
                        const law = LAWS[lid];
                        const active = player.activeLaws[g.group] === lid;
                        const cost = Math.round(law.cost * infMult);
                        return (
                          <button
                            key={lid}
                            type="button"
                            disabled={active}
                            onClick={() => onEnactLaw(lid)}
                            className={`w-full rounded-xl border p-2.5 text-left transition ${
                              active
                                ? 'border-emerald-400/60 bg-emerald-500/15'
                                : 'border-slate-700/80 bg-slate-950/70 hover:border-amber-400/50'
                            }`}
                          >
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span className={active ? 'text-emerald-200' : 'text-white'}>
                                {law.name}
                              </span>
                              <span className="text-[10px] text-amber-300">
                                {active ? 'Yürürlükte' : `${cost}g`}
                              </span>
                            </div>
                            <div className="mt-1 text-[11px] text-slate-400">{law.effect}</div>
                          </button>
                        );
                      })}
                  </div>
                ))}
              </div>

              <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <UserCheck className="h-4 w-4" />
                  Devlet Konseyi Danışmanları (Sv.0–3)
                </h3>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {ADVISOR_META.map((adv) => {
                    const lv = player.advisors[adv.role];
                    const nextCost = Math.round(260 * (lv + 1) * infMult);
                    return (
                      <div
                        key={adv.role}
                        className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-white">{adv.name}</span>
                            <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              Sv.{lv}/3
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-400">{adv.effect}</p>
                        </div>
                        <button
                          type="button"
                          disabled={lv >= 3}
                          onClick={() => onUpgradeAdvisor(adv.role)}
                          className="mt-3 w-full rounded-lg border border-amber-400/35 bg-amber-400/15 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-400/25 disabled:opacity-40"
                        >
                          {lv >= 3 ? 'Maksimum Seviye' : `Geliştir (${nextCost} Altın)`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'formables' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Gerekli tüm ülkelerin bütün şehirlerini fethettiğinde yeni bir büyük imparatorluk
                ilan edebilirsin!
              </p>
              {FORMABLE_NATIONS.map((f) => {
                const alreadyFormed = state.formedNations.includes(f.id);
                const ownedReqs = f.requiredProvinces.filter((cid) =>
                  ownsRequiredCountry(state, state.playerNationId, cid),
                );
                const canForm = !alreadyFormed && ownedReqs.length === f.requiredProvinces.length;

                return (
                  <div
                    key={f.id}
                    className={`rounded-2xl border p-4 ${
                      canForm
                        ? 'border-amber-400 bg-amber-400/10'
                        : 'border-slate-800 bg-slate-900/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-6 w-6 rounded-md border border-white/40"
                          style={{ backgroundColor: f.color }}
                        />
                        <div>
                          <div className="font-serif text-base font-bold text-white">{f.name}</div>
                          <div className="text-xs text-slate-400">{f.description}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!canForm}
                        onClick={() => onFormNation(f.id)}
                        className="flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {alreadyFormed
                          ? 'Kuruldu'
                          : canForm
                            ? 'Devleti İlan Et!'
                            : `${ownedReqs.length}/${f.requiredProvinces.length} Ülke`}
                      </button>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {f.requiredProvinces.map((cid) => {
                        const has = ownsRequiredCountry(state, state.playerNationId, cid);
                        return (
                          <span
                            key={cid}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                              has
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {has ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <Shield className="h-3 w-3 opacity-50" />
                            )}
                            {TURKISH_COUNTRY_NAMES[cid] ?? cid}
                          </span>
                        );
                      })}
                    </div>
                    <div className="mt-2 text-[11px] text-amber-300/90">
                      Ödül: +{f.bonusTreasury.toLocaleString('tr-TR')} Altın, +{f.bonusTechPoints}{' '}
                      Teknoloji Puanı, %100 İstikrar, -%4 Enflasyon
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* NEW TAB: IDEOLOGY & 3-BRANCH NATIONAL FOCUS TREE */}
          {tab === 'focus' && (
            <div className="space-y-5">
              {/* 6 Playable Ideologies */}
              <div className="rounded-2xl border border-amber-400/25 bg-slate-900/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif text-base font-bold text-amber-200">
                      Devlet Rejimi & İdeoloji Değişimi
                    </h3>
                    <p className="text-xs text-slate-400">
                      Rejim değiştirince ülke adın, lider unvanın ve tüm savaş/ekonomi çarpanların anında dönüşür.
                    </p>
                  </div>
                  <span
                    className="rounded-lg border border-white/20 px-3 py-1 text-xs font-extrabold text-white"
                    style={{ backgroundColor: `${IDEOLOGIES[currentIdeologyId].color}33` }}
                  >
                    Aktif: {IDEOLOGIES[currentIdeologyId].name} ({player.leaderTitle ?? IDEOLOGIES[currentIdeologyId].leaderTitle})
                  </span>
                </div>

                <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {(Object.keys(IDEOLOGIES) as IdeologyId[]).map((idKey) => {
                    const def = IDEOLOGIES[idKey];
                    const isActive = currentIdeologyId === idKey;
                    const cost = Math.round(def.changeCost * infMult);
                    const previewName = formatNationNameForIdeology(player.baseName ?? player.name, idKey);
                    return (
                      <div
                        key={idKey}
                        className={`flex flex-col justify-between rounded-xl border p-3 ${
                          isActive
                            ? 'border-amber-400 bg-amber-400/10'
                            : 'border-slate-800 bg-slate-950/70'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-white" style={{ color: def.color }}>
                              {def.name}
                            </span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                              {def.badge}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] font-semibold text-amber-200/90">
                            → {previewName}
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-slate-400">{def.summary}</p>
                        </div>
                        <button
                          type="button"
                          disabled={isActive || !onChangeIdeology}
                          onClick={() => onChangeIdeology?.(idKey)}
                          className={`mt-2.5 w-full rounded-lg py-1.5 text-[11px] font-bold transition ${
                            isActive
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-slate-800 text-amber-200 hover:bg-amber-400 hover:text-slate-950'
                          }`}
                        >
                          {isActive ? 'Aktif Rejim' : `Devrim Başlat (${cost.toLocaleString('tr-TR')} Altın)`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3-Branch National Focus Tree */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h3 className="font-serif text-base font-bold text-amber-200">
                      Ulusal Odak Ağacı (3 Dal • 12 Stratejik Aşama)
                    </h3>
                    <p className="text-xs text-slate-400">
                      Miras Puanı ({legacyPts}) ve Hazine harcayarak imparatorluğuna kalıcı yön ver.
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  {(
                    [
                      { branch: 'conquest' as FocusBranch, title: '⚔️ Fetih & Ordu', accent: 'border-rose-500/35' },
                      { branch: 'economy' as FocusBranch, title: '🏭 Sanayi & Ekonomi', accent: 'border-amber-400/35' },
                      { branch: 'diplomacy' as FocusBranch, title: '🌐 Diplomasi & Bilim', accent: 'border-sky-400/35' },
                    ]
                  ).map((col) => {
                    const nodes = NATIONAL_FOCUSES.filter((f) => f.branch === col.branch);
                    return (
                      <div key={col.branch} className={`space-y-2.5 rounded-xl border ${col.accent} bg-slate-950/60 p-3`}>
                        <div className="text-center font-serif text-xs font-extrabold text-slate-100">
                          {col.title}
                        </div>
                        {nodes.map((node) => {
                          const done = unlockedFocuses.includes(node.id);
                          const reqMet = !node.requires || unlockedFocuses.includes(node.requires);
                          const gCost = Math.round(node.costGold * infMult);
                          const canBuy = !done && reqMet && player.treasury >= gCost && legacyPts >= node.costLegacy;
                          return (
                            <div
                              key={node.id}
                              className={`rounded-lg border p-2.5 text-xs ${
                                done
                                  ? 'border-emerald-500/50 bg-emerald-500/10'
                                  : reqMet
                                    ? 'border-slate-700 bg-slate-900/90'
                                    : 'border-slate-800/70 bg-slate-950/60 opacity-55'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 font-bold text-white">
                                <span>{node.tier}. {node.name}</span>
                                {done && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                              </div>
                              <p className="mt-1 text-[11px] leading-snug text-slate-400">{node.desc}</p>
                              {!done && (
                                <button
                                  type="button"
                                  disabled={!canBuy || !onUnlockFocus}
                                  onClick={() => onUnlockFocus?.(node.id)}
                                  className="mt-2 w-full rounded-md bg-amber-400/20 py-1 text-[11px] font-bold text-amber-200 transition hover:bg-amber-400 hover:text-slate-950 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                                >
                                  {reqMet
                                    ? `Aç (${gCost.toLocaleString('tr-TR')} Altın • ${node.costLegacy} Miras)`
                                    : 'Önceki Odak Gerekli'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* NEW TAB: STRATEGIC RESOURCES, TRADE & COUNTER-INTELLIGENCE */}
          {tab === 'resources' && (
            <div className="space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {(Object.keys(RESOURCE_META) as ResourceType[]).map((rk) => {
                  const meta = RESOURCE_META[rk];
                  const ownedC = resSummary.owned[rk];
                  const impC = resSummary.imported[rk];
                  const effC = resSummary.effective[rk];
                  return (
                    <div
                      key={rk}
                      className={`rounded-xl border p-3 ${
                        effC > 0 ? 'border-slate-700 bg-slate-900/80' : 'border-rose-500/35 bg-rose-950/20'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold" style={{ color: meta.color }}>
                          ● {meta.name}
                        </span>
                        <span className="font-mono text-sm font-black text-white">{effC}</span>
                      </div>
                      <div className="mt-1 text-[10px] text-slate-400">
                        Yerli: {ownedC} {impC > 0 ? `• İthal: +${impC}` : ''}
                      </div>
                      <div className="mt-1 text-[10px] text-slate-300">{meta.bonus}</div>
                    </div>
                  );
                })}
              </div>

              {/* Active Strategic Resource Balance Impact */}
              <div className="rounded-xl border border-amber-400/25 bg-slate-900/75 p-4 text-xs">
                <div className="font-serif text-sm font-bold text-amber-200">
                  Stratejik Kaynak & Lojistik Etkileri
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <div className="rounded-lg bg-slate-950/70 p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">Asker Basım Maliyeti</div>
                    <div className={`font-mono text-sm font-bold ${resSummary.recruitCostMult > 1 ? 'text-rose-300' : 'text-emerald-300'}`}>
                      x{resSummary.recruitCostMult.toFixed(2)} {resSummary.recruitCostMult > 1 ? '(Demir/Petrol Eksik)' : '(Tam İkmal)'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">Kaynak Savaş Gücü</div>
                    <div className={`font-mono text-sm font-bold ${resSummary.combatMult < 1 ? 'text-rose-300' : 'text-emerald-300'}`}>
                      {resSummary.combatMult >= 1 ? `+${Math.round((resSummary.combatMult - 1) * 100)}%` : `${Math.round((resSummary.combatMult - 1) * 100)}%`}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">Nükleer Üretim Maliyeti</div>
                    <div className={`font-mono text-sm font-bold ${resSummary.nukeCostMult > 1 ? 'text-amber-300' : 'text-cyan-300'}`}>
                      x{resSummary.nukeCostMult.toFixed(2)} {resSummary.effective.uranium > 0 ? '(Uranyum İndirimi!)' : '(Uranyum Yok)'}
                    </div>
                  </div>
                </div>
                {resSummary.isBlockaded && (
                  <div className="mt-2.5 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3 py-2 font-bold text-rose-200">
                    ⚓ DİKKAT: Limanların düşman Deniz Ablukası altında! (-%22 gelir ve ithal kaynak akışı kesildi!)
                  </div>
                )}
              </div>

              {/* Dynamic Global Commodity Market */}
              {onTradeMarket && (
                <div className="rounded-xl border border-amber-400/30 bg-slate-900/75 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-serif text-sm font-bold text-amber-200">
                        📊 Dinamik Küresel Kaynak Borsası (12 Turluk Sözleşme)
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Fiyatlar dünyadaki savaş sayısına göre canlı dalgalanır — eksik kaynağı anında al, fazlanı sat!
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {(Object.keys(RESOURCE_META) as ResourceType[]).map((rk) => {
                      const meta = RESOURCE_META[rk];
                      const dynPrice = getDynamicResourcePrice(state, rk);
                      const mult = state.marketMultipliers?.[rk] ?? 1.0;
                      const buyP = Math.round(dynPrice * 1.12);
                      const sellP = Math.round(dynPrice * 0.88);
                      return (
                        <div key={rk} className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
                          <div className="flex items-center justify-between">
                            <span className="font-bold" style={{ color: meta.color }}>
                              {meta.name}
                            </span>
                            <span
                              className={`font-mono text-[10px] font-bold ${
                                mult > 1.05 ? 'text-rose-300' : mult < 0.95 ? 'text-emerald-300' : 'text-slate-400'
                              }`}
                            >
                              {mult > 1.05 ? '▲' : mult < 0.95 ? '▼' : '•'} x{mult.toFixed(2)}
                            </span>
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => onTradeMarket(rk, 'buy')}
                              className="rounded bg-sky-500/20 py-1 text-[10px] font-bold text-sky-200 hover:bg-sky-500/35"
                            >
                              Al (-{buyP}g/T)
                            </button>
                            <button
                              type="button"
                              disabled={resSummary.effective[rk] < 1}
                              onClick={() => onTradeMarket(rk, 'sell')}
                              className="rounded bg-emerald-500/20 py-1 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/35 disabled:opacity-35"
                            >
                              Sat (+{sellP}g/T)
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Active Resource Trade Contracts */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-xs">
                <div className="font-serif text-sm font-bold text-sky-200">
                  Aktif Stratejik Kaynak Ticaret Hatları
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Başka ülkelerin menüsünden (haritada şehirlerine tıkla) Petrol, Demir, Uranyum vb. ithal edebilirsin.
                </p>
                {(state.resourceTrades ?? []).filter(
                  (t) => t.untilTurn > state.turn && (t.buyerId === player.id || t.sellerId === player.id),
                ).length === 0 ? (
                  <div className="mt-2 text-slate-500">Şu an aktif kaynak ithalat/ihracat sözleşmen yok.</div>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {(state.resourceTrades ?? [])
                      .filter((t) => t.untilTurn > state.turn && (t.buyerId === player.id || t.sellerId === player.id))
                      .map((deal) => {
                        const isBuyer = deal.buyerId === player.id;
                        const partner = state.nations[isBuyer ? deal.sellerId : deal.buyerId];
                        return (
                          <div key={deal.id} className="flex items-center justify-between rounded-lg bg-slate-950/75 px-3 py-2">
                            <span>
                              <strong style={{ color: RESOURCE_META[deal.resource].color }}>
                                {RESOURCE_META[deal.resource].name}
                              </strong>{' '}
                              {isBuyer ? `← ${partner?.name ?? deal.sellerId}` : `→ ${partner?.name ?? deal.buyerId}`}
                            </span>
                            <span className="font-mono text-[11px] text-slate-300">
                              {isBuyer ? `-${deal.goldPerTurn}` : `+${deal.goldPerTurn}`} Altın/tur • {deal.untilTurn - state.turn} tur kaldı
                            </span>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Counter-Intelligence Defense */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-500/35 bg-violet-950/20 p-4">
                <div>
                  <div className="font-serif text-sm font-bold text-violet-200">
                    🛡️ Karşı-İstihbarat Savunması (Sv. {player.counterIntelLevel ?? 0}/3)
                  </div>
                  <p className="mt-0.5 text-xs text-slate-300">
                    Düşman devletlerin teknoloji çalma, sabotaj ve darbe kışkırtma girişimlerini engeller (-%
                    {(player.counterIntelLevel ?? 0) * 18} düşman başarısı).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={(player.counterIntelLevel ?? 0) >= 3 || !onUpgradeCounterIntel}
                  onClick={() => onUpgradeCounterIntel?.()}
                  className="rounded-xl bg-violet-500 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-violet-400 disabled:bg-slate-800 disabled:text-slate-500"
                >
                  {(player.counterIntelLevel ?? 0) >= 3
                    ? 'Maksimum Seviye'
                    : `Yükselt (${Math.round(950 * ((player.counterIntelLevel ?? 0) + 1) * infMult).toLocaleString('tr-TR')} Altın)`}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
