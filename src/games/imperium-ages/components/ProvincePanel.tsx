import React, { useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Building2,
  Coins,
  Crown,
  Flag,
  Flame,
  Handshake,
  Mountain,
  Navigation,
  Shield,
  Sparkles,
  Swords,
  TrendingUp,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  areAtWar,
  canSeeProvinceArmy,
  findWarBetween,
  getBuildingCost,
  getInflationMultiplier,
  getNationProvinces,
  getNationTotalArmy,
  getProvinceSupplyLimit,
  getRelation,
  isCoastalProvince,
} from '../engine';
import { BUILDINGS, CITY_SPECIALIZATIONS, RESOURCE_META, TERRAIN_META } from '../scenarios';
import type { BuildingId, CitySpecialization, ImperiumGameState, TerrainType } from '../types';
import { getWorldMap } from '../worldMap';
import { NationFlag } from './NationFlag';

const BIOME_HEADER_GRADIENT: Record<TerrainType, string> = {
  plains: 'from-emerald-950/90 via-teal-900/50 to-slate-950/90',
  forest: 'from-green-950/95 via-emerald-900/55 to-slate-950/90',
  hills: 'from-amber-950/90 via-stone-800/55 to-slate-950/90',
  mountains: 'from-slate-800/95 via-zinc-700/55 to-slate-950/95',
  desert: 'from-amber-900/85 via-orange-950/60 to-slate-950/90',
  tundra: 'from-sky-950/95 via-slate-800/60 to-slate-950/95',
  jungle: 'from-emerald-950/95 via-lime-950/55 to-slate-950/90',
};

interface ProvincePanelProps {
  state: ImperiumGameState;
  provinceId: string;
  offsetRight?: boolean;
  moveFromProvId: string | null;
  marchPercent: number;
  onChangeMarchPercent: (pct: number) => void;
  onToggleMoveMode: (provId: string | null) => void;
  onRecruit: (provId: string, amount: number) => void;
  onDisband: (provId: string, amount: number) => void;
  onBuild: (provId: string, buildingId: BuildingId) => void;
  onAssimilate: (provId: string) => void;
  onInvest: (provId: string, customCost?: number) => void;
  onSeaMarch?: (fromId: string, toId: string, troops: number) => void;
  onPlunder?: (provId: string) => void;
  onScorchedEarth?: (provId: string) => void;
  onReleaseVassal?: (provId: string) => void;
  onLaunchNuke?: (provId: string) => void;
  onSetSpecialization?: (provId: string, spec: CitySpecialization) => void;
  onRebuildProvince?: (provId: string) => void;
  onOpenDiplomacyWith: (nationId: string) => void;
  onDeclareWar: (targetNationId: string) => void;
  onOpenPeaceWith: (warId: string) => void;
  onClose: () => void;
}

const BUILDING_ORDER: BuildingId[] = ['farm', 'factory', 'fort', 'watchtower', 'university', 'port', 'reactor'];

export const ProvincePanel: React.FC<ProvincePanelProps> = ({
  state,
  provinceId,
  offsetRight = false,
  moveFromProvId,
  marchPercent,
  onChangeMarchPercent,
  onToggleMoveMode,
  onRecruit,
  onDisband,
  onBuild,
  onAssimilate,
  onInvest,
  onSeaMarch,
  onPlunder,
  onScorchedEarth,
  onReleaseVassal,
  onLaunchNuke,
  onSetSpecialization,
  onRebuildProvince,
  onOpenDiplomacyWith,
  onDeclareWar,
  onOpenPeaceWith,
  onClose,
}) => {
  const [recruitAmount, setRecruitAmount] = useState<number>(500);
  const [investAmount, setInvestAmount] = useState<number>(210);
  const { byId } = getWorldMap();
  const geo = byId[provinceId];
  const prov = state.provinces[provinceId];
  const player = state.nations[state.playerNationId];
  if (!geo || !prov || !player) return null;

  const owner = state.nations[prov.ownerId];
  const controller = state.nations[prov.controllerId];
  const isPlayerControlled = prov.controllerId === state.playerNationId;
  const isPlayerOwned = prov.ownerId === state.playerNationId && isPlayerControlled;
  const isOccupied = prov.controllerId !== prov.ownerId;
  const isMoveSource = moveFromProvId === provinceId;
  const armyVisible = isPlayerControlled || canSeeProvinceArmy(state, state.playerNationId, provinceId);
  const maxRecruitable = Math.max(0, Math.min(player.manpower, Math.floor(player.treasury / Math.max(0.1, 4.5 * getInflationMultiplier(player)))));
  const seaTargets = (geo.seaNeighbors ?? []).filter((id) => Boolean(state.provinces[id]));

  const terrain = TERRAIN_META[geo.terrain];
  const resource = RESOURCE_META[geo.resource];
  const infMult = getInflationMultiplier(player);
  const recruit500Cost = Math.round(500 * 4.5 * infMult);
  const recruit1200Cost = Math.round(1200 * 4.5 * infMult);
  const investCost = Math.round(500 * infMult);
  const assimCost = Math.round(400 * infMult);
  const supplyLimit = getProvinceSupplyLimit(prov, geo);
  const overSupply = prov.armies > supplyLimit;

  const warWithOwner =
    prov.ownerId !== state.playerNationId
      ? findWarBetween(state, state.playerNationId, prov.ownerId)
      : undefined;
  const atWarWithOwner = areAtWar(state, state.playerNationId, prov.ownerId);
  const relWithOwner =
    prov.ownerId !== state.playerNationId
      ? getRelation(state, state.playerNationId, prov.ownerId)
      : null;

  const biomeGrad = geo.isSea
    ? 'from-sky-950/95 via-cyan-900/55 to-slate-950/95'
    : BIOME_HEADER_GRADIENT[geo.terrain] ?? BIOME_HEADER_GRADIENT.plains;

  return (
    <div
      className={`pointer-events-auto absolute bottom-4 z-20 w-[372px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-amber-400/40 bg-[#080f22]/97 text-xs text-slate-100 shadow-2xl transition-all ${
        offsetRight ? 'left-[296px]' : 'left-4'
      }`}
    >
      {/* Panoramic Biome / Terrain Header */}
      <div className={`border-b border-amber-400/20 bg-gradient-to-r px-4 py-3 ${biomeGrad}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {prov.isCapital && <Crown className="h-4 w-4 shrink-0 text-amber-400" />}
              <h3 className="truncate font-serif text-base font-bold text-amber-100 drop-shadow">
                {geo.nameTr}
              </h3>
              {isOccupied && (
                <span className="rounded bg-rose-500/30 px-1.5 py-0.5 text-[10px] font-bold text-rose-100">
                  İşgal Altında
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={geo.isSea}
              onClick={() => !geo.isSea && onOpenDiplomacyWith(prov.ownerId)}
              className="mt-1 flex items-center gap-1.5 text-left text-[11px] text-slate-200 transition hover:text-amber-200 disabled:cursor-default"
              title={geo.isSea ? 'Uluslararası Deniz Bölgesi' : 'Ülke Menüsünü Aç'}
            >
              {!geo.isSea && (
                <NationFlag nationId={prov.ownerId} color={owner?.color ?? '#94a3b8'} name={owner?.name} size="xs" />
              )}
              <span className="font-semibold">{geo.isSea ? 'Uluslararası Deniz' : owner?.name ?? prov.ownerId}</span>
              {isOccupied && controller && !geo.isSea && (
                <span className="text-rose-300">(Kontrol: {controller.name})</span>
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-950/50 p-1 text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="p-3.5 pt-2.5">

      {/* Terrain, Resource & Supply Limit */}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-2 py-0.5 text-[10px] text-slate-200">
          <Mountain className="h-3 w-3 text-slate-400" />
          {terrain.name}
          {terrain.defenseBonus > 0 && (
            <span className="font-semibold text-emerald-400">
              +%{Math.round(terrain.defenseBonus * 100)}
            </span>
          )}
        </span>
        <span
          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-2 py-0.5 text-[10px]"
          style={{ color: resource.color }}
        >
          <Sparkles className="h-3 w-3" />
          {resource.name}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
            overSupply
              ? 'border-rose-500/50 bg-rose-500/20 text-rose-200'
              : 'border-slate-700 bg-slate-900/90 text-slate-300'
          }`}
          title="Bu şehirdeki garnizon İkmal Limitini aşarsa her tur yıpranma (kayıp) yaşanır!"
        >
          {overSupply && <AlertTriangle className="h-3 w-3 text-rose-400" />}
          İkmal: {(supplyLimit / 1000).toFixed(1)}K
        </span>
      </div>

      {/* Core Stats Row */}
      <div className="mt-2.5 grid grid-cols-4 gap-1.5">
        <div className="rounded-lg bg-slate-900/80 p-2 text-center">
          <div className="flex items-center justify-center gap-0.5 text-[10px] text-slate-400">
            <Swords className="h-3 w-3 text-rose-400" /> Ordu
          </div>
          <div
            className={`mt-0.5 font-bold tabular-nums ${
              overSupply ? 'text-rose-300' : 'text-white'
            }`}
          >
            {armyVisible ? prov.armies.toLocaleString('tr-TR') : '?'}
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/80 p-2 text-center">
          <div className="flex items-center justify-center gap-0.5 text-[10px] text-slate-400">
            <Users className="h-3 w-3 text-sky-400" /> Nüfus
          </div>
          <div className="mt-0.5 font-bold tabular-nums text-sky-200">
            {(prov.population / 1000).toFixed(0)}K
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/80 p-2 text-center">
          <div className="flex items-center justify-center gap-0.5 text-[10px] text-slate-400">
            <Coins className="h-3 w-3 text-amber-400" /> Ekonomi
          </div>
          <div className="mt-0.5 font-bold tabular-nums text-amber-200">
            {prov.economy.toLocaleString('tr-TR')}
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/80 p-2 text-center">
          <div className="flex items-center justify-center gap-0.5 text-[10px] text-slate-400">
            <Flame className="h-3 w-3 text-orange-400" /> İsyan
          </div>
          <div
            className={`mt-0.5 font-bold tabular-nums ${
              prov.unrest >= 50
                ? 'text-rose-400'
                : prov.unrest >= 20
                  ? 'text-amber-300'
                  : 'text-emerald-400'
            }`}
          >
            %{Math.round(prov.unrest)}
          </div>
        </div>
      </div>

      {/* Assimilation bar */}
      {isPlayerOwned && (
        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg bg-slate-900/60 px-2.5 py-1.5">
          <div className="flex-1">
            <div className="flex justify-between text-[10px]">
              <span className="text-slate-400">Asimilasyon</span>
              <span className="font-semibold text-amber-200">%{Math.round(prov.assimilation)}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-400"
                style={{ width: `${Math.min(100, prov.assimilation)}%` }}
              />
            </div>
          </div>
          {prov.assimilation < 100 && (
            <button
              type="button"
              onClick={() => onAssimilate(provinceId)}
              className="shrink-0 rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 transition hover:bg-amber-400/25"
            >
              Asimile Et ({assimCost}g)
            </button>
          )}
        </div>
      )}

      {/* Player Controlled Actions */}
      {isPlayerControlled ? (
        <div className="mt-3 space-y-2.5">
          {/* Army March Controls */}
          <div className="rounded-xl border border-amber-400/25 bg-slate-950/75 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={prov.armies <= 0}
                onClick={() => onToggleMoveMode(isMoveSource ? null : provinceId)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                  isMoveSource
                    ? 'bg-amber-400 text-slate-950 shadow-[0_0_14px_rgba(251,191,36,0.4)]'
                    : prov.armies > 0
                      ? 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                      : 'cursor-not-allowed bg-slate-800 text-slate-500'
                }`}
              >
                <Navigation className="h-3.5 w-3.5" />
                {isMoveSource ? 'Hedef Şehre Tıkla [M: İptal]' : 'Orduyu Yürüt [M]'}
              </button>
              <div className="flex gap-1">
                {[25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => onChangeMarchPercent(pct)}
                    className={`rounded-md px-1.5 py-1.5 text-[10px] font-bold transition ${
                      marchPercent === pct
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    %{pct}
                  </button>
                ))}
              </div>
            </div>
            {isMoveSource ? (
              <div className="mt-1.5 text-[10px] text-amber-300">
                Gönderilecek:{' '}
                <strong>
                  {Math.max(1, Math.floor((prov.armies * marchPercent) / 100)).toLocaleString('tr-TR')} asker
                </strong>{' '}
                — Haritada komşu veya <strong>uzak herhangi bir şehre</strong> tıkla (çok turlu otomatik rota!).
              </div>
            ) : prov.armies > 0 ? (
              <div className="mt-1.5 text-[10px] text-slate-400">
                Hızlı: <strong className="text-slate-200">Sağ Tık</strong> (Yürü/Saldır) •{' '}
                <strong className="text-slate-200">Shift+Sağ Tık</strong> (%50 Böl) •{' '}
                <strong className="text-slate-200">Z</strong> (Geri Al)
              </div>
            ) : null}

            {/* AoH2-style Sea Landing Quick Links for Coastal Cities */}
            {prov.armies > 0 && seaTargets.length > 0 && onSeaMarch && (
              <div className="mt-2 border-t border-sky-500/20 pt-2">
                <div className="mb-1 flex items-center gap-1 text-[10px] font-bold text-sky-300">
                  <Anchor className="h-3 w-3" /> Deniz Yolu / Çıkarma ({seaTargets.length} Liman)
                </div>
                <div className="flex flex-wrap gap-1">
                  {seaTargets.slice(0, 6).map((tid) => {
                    const tName = byId[tid]?.nameTr ?? tid;
                    const sendTroops = Math.max(1, Math.floor((prov.armies * marchPercent) / 100));
                    return (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => onSeaMarch(provinceId, tid, sendTroops)}
                        className="rounded-md border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-100 hover:bg-sky-500/30"
                        title={`${sendTroops} askeri deniz yoluyla ${tName} şehrine gönder`}
                      >
                        ⚓ {tName}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isOccupied && isPlayerControlled && onPlunder && (
              <button
                type="button"
                onClick={() => onPlunder(provinceId)}
                className="mt-2 w-full rounded-lg border border-amber-400/45 bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-bold text-amber-100 hover:bg-amber-500/30"
              >
                💰 Şehri Yağmala (Anında Ganimet)
              </button>
            )}

            {isPlayerOwned && !prov.isCapital && (onScorchedEarth || onReleaseVassal) && (
              <div className="mt-2 flex gap-1.5">
                {onScorchedEarth && (
                  <button
                    type="button"
                    onClick={() => onScorchedEarth(provinceId)}
                    className="flex-1 rounded-lg border border-orange-500/35 bg-orange-500/15 px-2 py-1 text-[10px] font-bold text-orange-200 hover:bg-orange-500/25"
                  >
                    🔥 Yakıp Yık
                  </button>
                )}
                {onReleaseVassal && (
                  <button
                    type="button"
                    onClick={() => onReleaseVassal(provinceId)}
                    className="flex-1 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-2 py-1 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/25"
                  >
                    👑 Vasal Bırak
                  </button>
                )}
              </div>
            )}

            {/* War Devastation Warning & Instant Rebuild */}
            {isPlayerOwned && (prov.devastation ?? 0) >= 2 && onRebuildProvince && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-rose-500/45 bg-rose-950/35 px-2.5 py-1.5">
                <span className="text-[10px] font-bold text-rose-200">
                  🏚️ Savaş Tahribatı: %{Math.round(prov.devastation ?? 0)}
                </span>
                <button
                  type="button"
                  onClick={() => onRebuildProvince(provinceId)}
                  className="rounded-md bg-orange-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950 hover:bg-orange-300"
                >
                  Yeniden İmar ({Math.round((180 + (prov.devastation ?? 0) * 7.5) * infMult)}g)
                </button>
              </div>
            )}

            {/* Strategic City Specialization Selector */}
            {isPlayerOwned && onSetSpecialization && (
              <div className="mt-2 border-t border-slate-800/90 pt-2">
                <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-slate-400">
                  <span>🏛️ Şehir Uzmanlaşması</span>
                  <span style={{ color: CITY_SPECIALIZATIONS[prov.specialization ?? 'none'].color }}>
                    {CITY_SPECIALIZATIONS[prov.specialization ?? 'none'].name}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {(['none', 'trade', 'industry', 'fortress', 'science'] as CitySpecialization[]).map((sp) => {
                    const meta = CITY_SPECIALIZATIONS[sp];
                    const active = (prov.specialization ?? 'none') === sp;
                    return (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => onSetSpecialization(provinceId, sp)}
                        title={`${meta.name}: ${meta.desc} (${meta.cost > 0 ? `${Math.round(meta.cost * infMult)}g` : 'Ücretsiz'})`}
                        className={`rounded-md border py-1 text-[9px] font-bold transition ${
                          active
                            ? 'border-amber-400 bg-amber-400/20 text-white'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {meta.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Disband / Discharge Army Controls (reduces upkeep & refunds 65% manpower) */}
            {prov.armies > 0 && (
              <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-slate-800/90 pt-2">
                <span
                  className="flex items-center gap-1 text-[10px] font-semibold text-slate-400"
                  title="Ordu bakım maliyetini düşürür ve askerlerin %65’ini İnsan Gücüne iade eder"
                >
                  <UserMinus className="h-3 w-3 text-orange-400" /> Orduyu İhraç Et:
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => onDisband(provinceId, Math.min(250, prov.armies))}
                    className="rounded-md border border-orange-500/35 bg-orange-500/10 px-2 py-1 text-[10px] font-bold text-orange-200 transition hover:bg-orange-500/25"
                  >
                    -250
                  </button>
                  <button
                    type="button"
                    onClick={() => onDisband(provinceId, Math.max(1, Math.floor(prov.armies * 0.5)))}
                    className="rounded-md border border-orange-500/35 bg-orange-500/10 px-2 py-1 text-[10px] font-bold text-orange-200 transition hover:bg-orange-500/25"
                  >
                    %50
                  </button>
                  <button
                    type="button"
                    onClick={() => onDisband(provinceId, prov.armies)}
                    className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[10px] font-bold text-rose-200 transition hover:bg-rose-500/30"
                  >
                    Tümü
                  </button>
                </div>
              </div>
            )}
          </div>

          {isPlayerOwned && (
            <>
              {/* Recruit Slider + Exact Input (Hotkey [W]) */}
              <div className="rounded-xl border border-rose-500/25 bg-slate-950/75 p-2">
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="font-bold text-rose-200">Asker Bas [R]</span>
                  <span className="font-mono text-slate-300">
                    Maliyet: {Math.round(recruitAmount * 4.5 * infMult).toLocaleString('tr-TR')}g
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={50}
                    max={Math.max(500, Math.min(20000, maxRecruitable || 2000))}
                    step={50}
                    value={Math.min(Math.max(50, recruitAmount), Math.max(500, Math.min(20000, maxRecruitable || 2000)))}
                    onChange={(e) => setRecruitAmount(Number(e.target.value))}
                    className="h-1.5 flex-1 accent-rose-500"
                  />
                  <input
                    type="number"
                    min={50}
                    max={99999}
                    value={recruitAmount}
                    onChange={(e) => setRecruitAmount(Math.max(50, Number(e.target.value) || 50))}
                    className="w-16 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-center font-mono text-[10px] text-white"
                  />
                  <button
                    type="button"
                    onClick={() => onRecruit(provinceId, recruitAmount)}
                    className="flex items-center gap-0.5 rounded-lg border border-rose-500/45 bg-rose-500/25 px-2 py-1 text-[10px] font-bold text-rose-100 hover:bg-rose-500/35"
                  >
                    <UserPlus className="h-3 w-3" /> Bas
                  </button>
                </div>
              </div>

              {/* Invest Slider + Exact Input */}
              <div className="rounded-xl border border-emerald-500/25 bg-slate-950/75 p-2">
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="font-bold text-emerald-200">Ekonomik Yatırım</span>
                  <span className="font-mono text-slate-300">Altın Tutarı</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={50}
                    max={Math.max(500, Math.min(5000, Math.floor(player.treasury) || 500))}
                    step={10}
                    value={Math.min(Math.max(50, investAmount), Math.max(500, Math.min(5000, Math.floor(player.treasury) || 500)))}
                    onChange={(e) => setInvestAmount(Number(e.target.value))}
                    className="h-1.5 flex-1 accent-emerald-500"
                  />
                  <input
                    type="number"
                    min={50}
                    max={50000}
                    value={investAmount}
                    onChange={(e) => setInvestAmount(Math.max(50, Number(e.target.value) || 50))}
                    className="w-16 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-center font-mono text-[10px] text-white"
                  />
                  <button
                    type="button"
                    onClick={() => onInvest(provinceId, investAmount)}
                    className="flex items-center gap-0.5 rounded-lg border border-emerald-500/45 bg-emerald-500/25 px-2 py-1 text-[10px] font-bold text-emerald-100 hover:bg-emerald-500/35"
                  >
                    <TrendingUp className="h-3 w-3" /> Yatır
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => onRecruit(provinceId, 500)}
                  className="flex flex-col items-center rounded-lg border border-rose-500/35 bg-rose-500/15 px-1.5 py-1.5 font-semibold text-rose-200 transition hover:bg-rose-500/25"
                >
                  <span className="flex items-center gap-0.5 text-[11px]">
                    <UserPlus className="h-3 w-3" /> +500
                  </span>
                  <span className="text-[9px] text-rose-300/80">{recruit500Cost}g</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRecruit(provinceId, 1200)}
                  className="flex flex-col items-center rounded-lg border border-rose-500/35 bg-rose-500/15 px-1.5 py-1.5 font-semibold text-rose-200 transition hover:bg-rose-500/25"
                >
                  <span className="flex items-center gap-0.5 text-[11px]">
                    <UserPlus className="h-3 w-3" /> +1.2K
                  </span>
                  <span className="text-[9px] text-rose-300/80">{recruit1200Cost}g</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRecruit(provinceId, 99999)}
                  className="flex flex-col items-center rounded-lg border border-rose-500/45 bg-rose-500/20 px-1.5 py-1.5 font-semibold text-rose-100 transition hover:bg-rose-500/35"
                >
                  <span className="text-[11px]">Maks Al</span>
                  <span className="text-[9px] text-rose-200/80">İnsan Gücü</span>
                </button>
                <button
                  type="button"
                  onClick={() => onInvest(provinceId)}
                  className="flex flex-col items-center rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-1.5 font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                >
                  <span className="flex items-center gap-0.5 text-[11px]">
                    <TrendingUp className="h-3 w-3" /> Yatırım
                  </span>
                  <span className="text-[9px] text-emerald-300/80">{investCost}g</span>
                </button>
              </div>

              {/* 5 Buildings Grid */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span className="flex items-center gap-1">
                    <Building2 className="h-3 w-3 text-amber-400" />
                    Şehir Binaları (Sv.0–3)
                  </span>
                  {player.inflation >= 5 && (
                    <span className="text-[9px] text-amber-300">
                      +%{player.inflation.toFixed(0)} Enflasyon
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {BUILDING_ORDER.map((bid) => {
                    const def = BUILDINGS[bid];
                    const lv = prov.buildings[bid] ?? 0;
                    const nextCost = getBuildingCost(player, provinceId, bid, lv);
                    const lockedLand = bid === 'port' && !isCoastalProvince(provinceId);
                    return (
                      <button
                        key={bid}
                        type="button"
                        disabled={lv >= 3 || lockedLand}
                        onClick={() => onBuild(provinceId, bid)}
                        title={
                          lockedLand
                            ? 'Liman yalnızca deniz bağlantısı olan kıyı şehirlerine yapılabilir'
                            : `${def.name} — ${def.short}`
                        }
                        className={`flex flex-col items-center rounded-lg border p-1 text-center transition ${
                          lockedLand
                            ? 'cursor-not-allowed border-slate-800/70 bg-slate-950/60 opacity-40'
                            : lv >= 3
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-amber-400/50 hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate text-[9px] font-bold" style={{ color: def.color }}>
                          {def.name.split(' ')[0]}
                        </span>
                        <div className="my-1 flex gap-0.5">
                          {[1, 2, 3].map((pip) => (
                            <span
                              key={pip}
                              className={`h-1.5 w-1.5 rounded-sm ${
                                lv >= pip ? 'bg-amber-400' : 'bg-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[8.5px] text-slate-400">
                          {lockedLand ? 'KARA' : lv >= 3 ? 'MAKS' : `${nextCost}g`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        owner && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-slate-700/80 bg-slate-950/75 p-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Devlet Gücü</span>
              <span className="font-semibold text-slate-200">
                {getNationProvinces(state, owner.id).length} Şehir •{' '}
                {getNationTotalArmy(state, owner.id).toLocaleString('tr-TR')} Asker
              </span>
            </div>
            {relWithOwner && (
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Diplomatik İlişki</span>
                <span
                  className={`font-bold ${
                    atWarWithOwner
                      ? 'text-rose-400'
                      : relWithOwner.allied
                        ? 'text-sky-300'
                        : relWithOwner.score >= 0
                          ? 'text-emerald-400'
                          : 'text-orange-400'
                  }`}
                >
                  {atWarWithOwner
                    ? 'SAVAŞ HALİNDE'
                    : relWithOwner.allied
                      ? `Müttefik (${relWithOwner.score})`
                      : `${relWithOwner.score > 0 ? '+' : ''}${relWithOwner.score}`}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onOpenDiplomacyWith(owner.id)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-2 font-bold text-sky-200 transition hover:bg-sky-500/25"
              >
                <Handshake className="h-3.5 w-3.5" />
                Diplomasi
              </button>
              {atWarWithOwner && (player.nukes ?? 0) > 0 && onLaunchNuke && (
                <button
                  type="button"
                  onClick={() => onLaunchNuke(provinceId)}
                  className="flex items-center justify-center gap-1 rounded-lg border border-amber-400/75 bg-amber-500/25 px-2.5 py-1.5 font-extrabold text-amber-100 shadow hover:bg-amber-500/40"
                >
                  ☢ Nükleer At ({player.nukes})
                </button>
              )}
              {warWithOwner ? (
                <button
                  type="button"
                  onClick={() => onOpenPeaceWith(warWithOwner.id)}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-2 font-bold text-emerald-200 transition hover:bg-emerald-500/30"
                >
                  <Flag className="h-3.5 w-3.5" />
                  Barış Görüş
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onDeclareWar(owner.id)}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/20 px-3 py-2 font-bold text-rose-200 transition hover:bg-rose-500/35"
                >
                  <Swords className="h-3.5 w-3.5" />
                  Savaş İlan Et
                </button>
              )}
            </div>
            {geo.seaNeighbors.length > 0 && (
              <div className="flex items-center gap-1 text-[10px] text-sky-300/80">
                <Shield className="h-3 w-3" />
                Deniz bağlantısı mevcut ({geo.seaNeighbors.length} hat)
              </div>
            )}
          </div>
        )
      )}
      </div>
    </div>
  );
};
