import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
  Coins,
  Globe2,
  Swords,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  buildNationProvinceIndex,
  calculateNationFinances,
  getNationProvinces,
  getNationTotalArmy,
} from '../engine';
import { getNationIdeology } from '../expansionEngine';
import { ECONOMIC_CYCLE_META } from '../scenarios';
import type { ImperiumGameState, LedgerPoint } from '../types';
import { NationFlag } from './NationFlag';

interface LedgerModalProps {
  state: ImperiumGameState;
  stateVersion?: number;
  onSelectNation?: (nationId: string) => void;
  onClose: () => void;
}

type ChartMetric = 'treasury' | 'netIncome' | 'population' | 'armies' | 'provinces' | 'inflation';
type SortKey = 'cities' | 'economy' | 'population' | 'tech' | 'income';

const METRICS: { id: ChartMetric; label: string; color: string; suffix?: string }[] = [
  { id: 'treasury', label: 'Hazine (Altın)', color: '#fbbf24' },
  { id: 'netIncome', label: 'Net Gelir / Tur', color: '#34d399' },
  { id: 'population', label: 'Toplam Nüfus', color: '#38bdf8' },
  { id: 'armies', label: 'Ordu Gücü', color: '#f43f5e' },
  { id: 'provinces', label: 'Şehir Sayısı', color: '#a855f7' },
  { id: 'inflation', label: 'Enflasyon (%)', color: '#f97316', suffix: '%' },
];

export const LedgerModal: React.FC<LedgerModalProps> = React.memo(({ state, stateVersion = 0, onSelectNation, onClose }) => {
  const [tab, setTab] = useState<'charts' | 'world'>('charts');
  const [metric, setMetric] = useState<ChartMetric>('treasury');
  const [sortBy, setSortBy] = useState<SortKey>('cities');
  const [search, setSearch] = useState('');

  const player = state.nations[state.playerNationId];
  const cycleMeta = ECONOMIC_CYCLE_META[state.economicCycle ?? 'stable'];

  // Ensure at least the current live point exists even on Turn 1
  const points = useMemo<LedgerPoint[]>(() => {
    const existing = state.playerLedger ?? [];
    if (existing.length > 0) return existing;
    if (!player) return [];
    const fin = calculateNationFinances(state, player.id);
    return [
      {
        turn: state.turn,
        year: state.year,
        treasury: Math.round(player.treasury),
        netIncome: Math.round(fin.netIncome),
        population: Math.round(fin.totalPopulation),
        armies: Math.round(getNationTotalArmy(state, player.id)),
        provinces: getNationProvinces(state, player.id).length,
        inflation: Number(player.inflation.toFixed(1)),
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, stateVersion, player]);

  // Single O(2,770) pass over provinces + relations for ALL nations instead of O(N * 2,770)!
  const baseWorldRows = useMemo(() => {
    if (tab !== 'world') return [];
    const index = buildNationProvinceIndex(state);
    return Object.values(state.nations)
      .filter((n) => !n.eliminated && !n.isRebel)
      .map((n) => {
        const provs = index.owned[n.id] ?? [];
        const fin = calculateNationFinances(state, n.id, index);
        const ideo = getNationIdeology(n);
        return {
          id: n.id,
          name: n.name,
          color: n.color,
          ideologyName: ideo.name,
          ideologyColor: ideo.color,
          cities: provs.length,
          economy: Math.round(fin.totalEconomy),
          population: Math.round(fin.totalPopulation),
          armies: Math.round(index.armies[n.id] ?? 0),
          tech: n.techLevel,
          income: Math.round(fin.netIncome),
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, stateVersion, tab]);

  const worldRows = useMemo(() => {
    const copy = [...baseWorldRows];
    copy.sort((a, b) => b[sortBy] - a[sortBy]);
    return copy;
  }, [baseWorldRows, sortBy]);

  const activeMetric = METRICS.find((m) => m.id === metric) ?? METRICS[0];
  const values = points.map((p) => p[metric]);
  const minVal = Math.min(...values, 0);
  const maxVal = Math.max(...values, minVal + 1);
  const span = Math.max(1, maxVal - minVal);

  const svgW = 760;
  const svgH = 260;
  const padX = 48;
  const padY = 22;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  const polyPoints = points
    .map((pt, i) => {
      const x = padX + (points.length === 1 ? plotW * 0.5 : (i / (points.length - 1)) * plotW);
      const y = padY + plotH - ((pt[metric] - minVal) / span) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPoints =
    points.length > 1
      ? `${padX},${padY + plotH} ${polyPoints} ${padX + plotW},${padY + plotH}`
      : '';

  const latest = points[points.length - 1];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060A14]/82 p-4 backdrop-blur-md">
      <div className="flex h-[min(86vh,720px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0F172A] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#131B2E] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#D4A351]/35 bg-[#D4A351]/12 text-[#D4A351]">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Devlet Defteri & Dünya Ülkeleri
              </h2>
              <p className="text-[11px] text-slate-400">
                Ekonomi Döngüsü:{' '}
                <strong style={{ color: cycleMeta.color }}>{cycleMeta.name}</strong> • {points.length} turluk kayıt
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-white/[0.08] bg-[#0F172A] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTab('charts')}
                className={`rounded-md px-3 py-1 font-semibold transition ${
                  tab === 'charts' ? 'bg-[#D4A351] text-[#0B1120]' : 'text-slate-300 hover:text-white'
                }`}
              >
                Canlı Grafikler
              </button>
              <button
                type="button"
                onClick={() => setTab('world')}
                className={`rounded-md px-3 py-1 font-semibold transition ${
                  tab === 'world' ? 'bg-[#D4A351] text-[#0B1120]' : 'text-slate-300 hover:text-white'
                }`}
              >
                Dünya Ülkeleri Tablosu
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        {tab === 'charts' ? (
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {/* Metric Selector Pills */}
            <div className="flex flex-wrap gap-1.5">
              {METRICS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetric(m.id)}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    metric === m.id
                      ? 'border-[#D4A351]/60 bg-[#D4A351]/15 text-white'
                      : 'border-white/[0.06] bg-[#182235] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                  {m.label}
                </button>
              ))}
            </div>

            {/* Live SVG Line Chart */}
            <div className="rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="text-sm font-bold" style={{ color: activeMetric.color }}>
                  {activeMetric.label} — Tarihsel Gelişim
                </span>
                {latest && (
                  <span className="font-mono text-sm font-bold text-white tabular-nums">
                    Güncel: {latest[metric].toLocaleString('tr-TR')}
                    {activeMetric.suffix ?? ''}
                  </span>
                )}
              </div>

              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="h-60 w-full overflow-visible">
                <defs>
                  <linearGradient id="ledgerAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={activeMetric.color} stopOpacity="0.35" />
                    <stop offset="100%" stopColor={activeMetric.color} stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {/* Horizontal Grid Lines */}
                {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                  const y = padY + plotH * (1 - r);
                  const val = Math.round(minVal + span * r);
                  return (
                    <g key={r}>
                      <line
                        x1={padX}
                        y1={y}
                        x2={padX + plotW}
                        y2={y}
                        stroke="rgba(148,163,184,0.14)"
                        strokeDasharray="4 4"
                      />
                      <text x={padX - 6} y={y + 3} textAnchor="end" fontSize="10" fill="#94a3b8" fontFamily="monospace">
                        {val >= 1_000_000 ? `${(val / 1_000_000).toFixed(1)}M` : val >= 10_000 ? `${(val / 1000).toFixed(0)}K` : val}
                      </text>
                    </g>
                  );
                })}

                {areaPoints && <polygon points={areaPoints} fill="url(#ledgerAreaGrad)" />}
                {points.length > 1 ? (
                  <polyline
                    fill="none"
                    stroke={activeMetric.color}
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={polyPoints}
                  />
                ) : (
                  <circle
                    cx={padX + plotW * 0.5}
                    cy={padY + plotH * 0.5}
                    r="5"
                    fill={activeMetric.color}
                  />
                )}

                {/* Start & End Turn Labels */}
                {points.length > 0 && (
                  <>
                    <text x={padX} y={svgH - 4} fontSize="10" fill="#94a3b8" fontFamily="monospace">
                      T{points[0].turn} ({points[0].year})
                    </text>
                    <text x={padX + plotW} y={svgH - 4} textAnchor="end" fontSize="10" fill="#fbbf24" fontFamily="monospace">
                      T{points[points.length - 1].turn} ({points[points.length - 1].year})
                    </text>
                  </>
                )}
              </svg>
            </div>

            {/* KPI Summary Row */}
            {latest && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-white/[0.06] bg-[#182235] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Coins className="h-3.5 w-3.5 text-[#D4A351]" /> Hazine
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-[#D4A351] tabular-nums">
                    {latest.treasury.toLocaleString('tr-TR')}g
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-[#182235] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <TrendingUp className="h-3.5 w-3.5 text-[#10B981]" /> Net Gelir
                  </div>
                  <div className={`mt-1 font-mono text-base font-bold tabular-nums ${latest.netIncome >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}`}>
                    {latest.netIncome >= 0 ? '+' : ''}
                    {latest.netIncome.toLocaleString('tr-TR')}g
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-[#182235] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Users className="h-3.5 w-3.5 text-sky-400" /> Nüfus
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-white tabular-nums">
                    {(latest.population / 1_000_000).toFixed(2)}M
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-[#182235] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Swords className="h-3.5 w-3.5 text-[#EF4444]" /> Toplam Ordu
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-white tabular-nums">
                    {latest.armies.toLocaleString('tr-TR')}
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ülke ara..."
                className="w-60 rounded-lg border border-white/[0.08] bg-[#182235] px-3 py-1.5 text-xs text-white focus:border-[#D4A351] focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                {(
                  [
                    { k: 'cities', l: 'Şehir' },
                    { k: 'economy', l: 'Ekonomi' },
                    { k: 'population', l: 'Nüfus' },
                    { k: 'tech', l: 'Teknoloji' },
                    { k: 'income', l: 'Net Gelir' },
                  ] as { k: SortKey; l: string }[]
                ).map((s) => (
                  <button
                    key={s.k}
                    type="button"
                    onClick={() => setSortBy(s.k)}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      sortBy === s.k ? 'bg-[#D4A351] text-[#0B1120]' : 'bg-[#182235] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {s.l}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#131B2E]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-[#182235] text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Ülke</th>
                    <th className="px-3 py-2">Rejim</th>
                    <th className="px-3 py-2 text-right">Şehir</th>
                    <th className="px-3 py-2 text-right">Ekonomi</th>
                    <th className="px-3 py-2 text-right">Nüfus</th>
                    <th className="px-3 py-2 text-right">Teknoloji</th>
                    <th className="px-3 py-2 text-right">Net Gelir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {worldRows
                    .filter((r) => !search.trim() || r.name.toLowerCase().includes(search.toLowerCase()))
                    .slice(0, 80)
                    .map((r, idx) => (
                      <tr
                        key={r.id}
                        onClick={() => {
                          if (onSelectNation) {
                            onSelectNation(r.id);
                            onClose();
                          }
                        }}
                        className={`cursor-pointer transition hover:bg-white/[0.04] ${
                          r.id === state.playerNationId ? 'bg-[#D4A351]/10' : ''
                        }`}
                      >
                        <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2 font-semibold text-white">
                            <NationFlag nationId={r.id} color={r.color} name={r.name} size="xs" />
                            <span>{r.name}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-[11px] font-medium" style={{ color: r.ideologyColor }}>
                          {r.ideologyName}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-[#D4A351] tabular-nums">{r.cities}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-200 tabular-nums">
                          {r.economy.toLocaleString('tr-TR')}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-slate-200 tabular-nums">
                          {(r.population / 1_000_000).toFixed(2)}M
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-violet-300 tabular-nums">Sv.{r.tech}</td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-semibold tabular-nums ${
                            r.income >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                          }`}
                        >
                          {r.income >= 0 ? '+' : ''}
                          {r.income.toLocaleString('tr-TR')}g
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
