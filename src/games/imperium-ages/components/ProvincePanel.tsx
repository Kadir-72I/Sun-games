import React, { useMemo, useState } from 'react';
import {
  Anchor,
  Building2,
  Crown,
  Flame,
  Hammer,
  Handshake,
  MapPin,
  Navigation,
  Radiation,
  Shield,
  Sparkles,
  Swords,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import {
  areAtWar,
  canSeeProvinceArmy,
  findWarBetween,
  getBuildingCost,
  getInflationMultiplier,
  getNationTotalArmy,
  getRelation,
  isCoastalProvince,
} from '../engine';
import { BUILDINGS, CITY_SPECIALIZATIONS, RESOURCE_META, TERRAIN_META } from '../scenarios';
import type { BuildingId, CitySpecialization, ImperiumGameState } from '../types';
import { getWorldMap } from '../worldMap';
import { NationFlag } from './NationFlag';

interface ProvincePanelProps {
  state: ImperiumGameState;
  stateVersion?: number;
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

const BUILDING_ORDER: BuildingId[] = ['fort', 'factory', 'farm', 'university', 'watchtower', 'port', 'reactor'];

function fmtPop(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return `${Math.round(n)}`;
}

function fmtTroops(n: number): string {
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return `${Math.round(n)}`;
}

export const ProvincePanel: React.FC<ProvincePanelProps> = React.memo(({
  state,
  stateVersion = 0,
  provinceId,
  offsetRight = false,
  moveFromProvId,
  marchPercent,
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
  const [drawer, setDrawer] = useState<'none' | 'build' | 'develop'>('none');
  const { byId } = getWorldMap();
  const geo = byId[provinceId];
  const prov = state.provinces[provinceId];
  const player = state.nations[state.playerNationId];
  const owner = prov ? state.nations[prov.ownerId] : undefined;
  const controller = prov ? state.nations[prov.controllerId] : undefined;
  const isPlayerControlled = prov?.controllerId === state.playerNationId;
  const isPlayerOwned = prov?.ownerId === state.playerNationId && isPlayerControlled;
  const isOccupied = Boolean(prov && prov.controllerId !== prov.ownerId);
  const isMoveSource = moveFromProvId === provinceId;

  const { armyVisible, warWithOwner, atWarWithOwner, relWithOwner, ownerTotalArmy } = useMemo(() => {
    if (!geo || !prov || !player) {
      return {
        armyVisible: false,
        warWithOwner: undefined,
        atWarWithOwner: false,
        relWithOwner: null,
        ownerTotalArmy: 0,
      };
    }
    const vis = isPlayerControlled || canSeeProvinceArmy(state, state.playerNationId, provinceId);
    const isForeign = prov.ownerId !== state.playerNationId;
    const war = isForeign ? findWarBetween(state, state.playerNationId, prov.ownerId) : undefined;
    const atWar = areAtWar(state, state.playerNationId, prov.ownerId);
    const rel = isForeign ? getRelation(state, state.playerNationId, prov.ownerId) : null;
    const totalArmy =
      isForeign && !geo.isSea && !atWar && !rel?.allied
        ? getNationTotalArmy(state, prov.ownerId)
        : 0;
    return {
      armyVisible: vis,
      warWithOwner: war,
      atWarWithOwner: atWar,
      relWithOwner: rel,
      ownerTotalArmy: totalArmy,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, stateVersion, provinceId, isPlayerControlled, prov?.ownerId, prov?.controllerId]);

  if (!geo || !prov || !player) return null;

  const infMult = getInflationMultiplier(player);
  const maxRecruitable = Math.max(
    0,
    Math.min(
      Math.floor(player.manpower),
      Math.floor(player.treasury / Math.max(0.1, 4.5 * infMult)),
    ),
  );
  const seaTargets = (geo.seaNeighbors ?? []).filter((id) => Boolean(state.provinces[id]));
  const terrain = TERRAIN_META[geo.terrain];
  const resource = RESOURCE_META[geo.resource];
  const investCost = Math.round(500 * infMult);
  const assimCost = Math.round(400 * infMult);

  return (
    <div
      className={`pointer-events-auto absolute bottom-4 z-20 flex max-h-[calc(100%-24px)] w-[320px] flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#131B2E]/96 text-xs text-slate-100 shadow-2xl backdrop-blur-md transition-all ${
        offsetRight
          ? 'left-[328px] max-w-[calc(100vw-344px)]'
          : 'left-4 max-w-[calc(100vw-2rem)]'
      }`}
    >
      {/* Top Row: Flag + City • Country + Status/Close */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#0F172A]/80 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {!geo.isSea && (
            <NationFlag
              nationId={prov.ownerId}
              color={owner?.color ?? '#64748b'}
              name={owner?.name}
              size="xs"
            />
          )}
          <div className="truncate font-semibold text-slate-100">
            <span>{geo.nameTr}</span>
            <span className="mx-1.5 text-slate-500">•</span>
            <span className="font-normal text-slate-300">
              {geo.isSea ? 'Deniz Bölgesi' : owner?.name ?? prov.ownerId}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-slate-400">
          {prov.isCapital && (
            <span title="Başkent">
              <Crown className="h-3.5 w-3.5 text-[#D4A351]" />
            </span>
          )}
          {isCoastalProvince(provinceId) && !geo.isSea && (
            <span title="Kıyı / Liman">
              <Anchor className="h-3.5 w-3.5 text-sky-400/80" />
            </span>
          )}
          {!prov.isCapital && !isCoastalProvince(provinceId) && (
            <MapPin className="h-3.5 w-3.5 text-slate-500" />
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-0.5 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
            title="Kapat"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
        {/* Occupation / Devastation compact notice if applicable */}
        {(isOccupied || (prov.devastation ?? 0) >= 10) && (
          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-white/[0.07] bg-[#182235] px-2.5 py-1.5 text-[10.5px]">
            {isOccupied && (
              <span className="text-rose-300">
                İşgalde: <strong className="text-white">{controller?.name ?? prov.controllerId}</strong>
              </span>
            )}
            {(prov.devastation ?? 0) >= 10 && (
              <span className="text-orange-300">Tahribat: %{Math.round(prov.devastation ?? 0)}</span>
            )}
          </div>
        )}

        {/* 4-Column Compact Stat Strip */}
        <div className="grid grid-cols-4 gap-1.5 text-center">
          <div className="rounded-lg border border-white/[0.06] bg-[#182235]/80 py-1.5">
            <div className="text-[9.5px] text-slate-400">Nüfus</div>
            <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-100">
              {geo.isSea ? '—' : fmtPop(prov.population)}
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#182235]/80 py-1.5">
            <div className="text-[9.5px] text-slate-400">Ekonomi</div>
            <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-100">
              {geo.isSea ? '—' : Math.round(prov.economy)}
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#182235]/80 py-1.5">
            <div className="text-[9.5px] text-slate-400">Ordu</div>
            <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[#D4A351]">
              {armyVisible ? fmtTroops(prov.armies) : '?'}
            </div>
          </div>
          <div
            className="rounded-lg border border-white/[0.06] bg-[#182235]/80 py-1.5"
            title={`Arazi: ${terrain.name} (+%${Math.round(terrain.defenseBonus * 100)} Savunma) • Kaynak: ${resource.name}`}
          >
            <div className="text-[9.5px] text-slate-400">
              {prov.buildings.fort > 0 ? 'Kale' : 'Arazi'}
            </div>
            <div className="mt-0.5 truncate px-1 text-xs font-bold text-slate-100">
              {prov.buildings.fort > 0 ? `Sv.${prov.buildings.fort}` : terrain.name}
            </div>
          </div>
        </div>

        {/* OWN CITY ACTIONS */}
        {isPlayerControlled ? (
          <>
            {/* 2x2 Primary Action Grid */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!isPlayerOwned || maxRecruitable < 50}
                onClick={() => onRecruit(provinceId, Math.min(500, Math.max(50, maxRecruitable)))}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-[#D4A351] px-2.5 py-2 text-[11.5px] font-bold text-[#0B1120] transition hover:bg-[#E0B468] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Asker Bas
              </button>

              <button
                type="button"
                disabled={prov.armies <= 0}
                onClick={() => onToggleMoveMode(isMoveSource ? null : provinceId)}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11.5px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  isMoveSource
                    ? 'border-[#D4A351] bg-[#D4A351]/20 text-[#D4A351]'
                    : 'border-white/[0.08] bg-[#182235] text-slate-100 hover:bg-white/[0.08]'
                }`}
              >
                <Swords className="h-3.5 w-3.5" />
                {isMoveSource ? 'Hedef Seç...' : 'Yürü / Saldır'}
              </button>

              <button
                type="button"
                onClick={() => setDrawer((d) => (d === 'build' ? 'none' : 'build'))}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11.5px] font-semibold transition ${
                  drawer === 'build'
                    ? 'border-[#D4A351]/60 bg-[#D4A351]/15 text-[#D4A351]'
                    : 'border-white/[0.08] bg-[#182235] text-slate-200 hover:bg-white/[0.08]'
                }`}
              >
                <Building2 className="h-3.5 w-3.5" />
                İnşa Et
              </button>

              <button
                type="button"
                onClick={() => setDrawer((d) => (d === 'develop' ? 'none' : 'develop'))}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11.5px] font-semibold transition ${
                  drawer === 'develop'
                    ? 'border-[#D4A351]/60 bg-[#D4A351]/15 text-[#D4A351]'
                    : 'border-white/[0.08] bg-[#182235] text-slate-200 hover:bg-white/[0.08]'
                }`}
              >
                <Hammer className="h-3.5 w-3.5" />
                Geliştir
              </button>
            </div>

            {/* Quick Recruit Strip (+500, +1K, +5K, Maks) */}
            {isPlayerOwned && (
              <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                {[
                  { label: '+500', amt: 500 },
                  { label: '+1K', amt: 1000 },
                  { label: '+5K', amt: 5000 },
                  { label: 'Maks', amt: maxRecruitable },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    disabled={maxRecruitable < 50}
                    onClick={() => onRecruit(provinceId, Math.max(50, Math.min(opt.amt, maxRecruitable)))}
                    className="rounded-lg border border-white/[0.08] bg-[#182235]/90 py-1.5 font-mono text-[10.5px] font-semibold text-slate-200 transition hover:border-[#D4A351]/45 hover:text-[#D4A351] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* Inline Drawer: Build & Sea Landing */}
            {drawer === 'build' && (
              <div className="max-h-56 space-y-2 overflow-y-auto border-t border-white/[0.07] pt-2.5">
                {isPlayerOwned && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {BUILDING_ORDER.map((bid) => {
                      const def = BUILDINGS[bid];
                      const lv = prov.buildings[bid] ?? 0;
                      const cost = getBuildingCost(player, provinceId, bid, lv);
                      const coastalLocked = bid === 'port' && !isCoastalProvince(provinceId);
                      const techLocked = bid === 'reactor' && player.techLevel < 8;
                      const disabled = lv >= 5 || coastalLocked || techLocked || player.treasury < cost;
                      return (
                        <button
                          key={bid}
                          type="button"
                          disabled={disabled}
                          onClick={() => onBuild(provinceId, bid)}
                          title={def.short}
                          className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#182235] px-2 py-1.5 text-left transition hover:border-[#D4A351]/50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[10.5px] font-semibold text-slate-100">
                              {def.name}
                            </div>
                            <div className="text-[9px] text-slate-400">
                              Sv.{lv}/5
                            </div>
                          </div>
                          <span className="font-mono text-[10px] font-semibold text-[#D4A351]">
                            {lv >= 5 ? 'MAX' : `${cost}g`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Sea Landing Quick Targets */}
                {prov.armies > 0 && seaTargets.length > 0 && onSeaMarch && (
                  <div className="border-t border-white/[0.06] pt-2">
                    <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-sky-300">
                      <Anchor className="h-3 w-3" /> Deniz Çıkarması ({seaTargets.length} Liman)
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
                            className="rounded-md border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-200 hover:bg-sky-500/20"
                          >
                            {tName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Inline Drawer: Develop / Assimilate / Specialize / Disband / War Actions */}
            {drawer === 'develop' && (
              <div className="max-h-60 space-y-2 overflow-y-auto border-t border-white/[0.07] pt-2.5">
                <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                  <span>Asimilasyon: <strong className="text-slate-200">%{Math.round(prov.assimilation)}</strong></span>
                  <span>Huzursuzluk: <strong className={prov.unrest > 35 ? 'text-[#EF4444]' : 'text-[#10B981]'}>%{Math.round(prov.unrest)}</strong></span>
                </div>

                {isPlayerOwned && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={player.treasury < investCost}
                      onClick={() => onInvest(provinceId)}
                      className="rounded-lg border border-white/[0.08] bg-[#182235] px-2 py-1.5 text-[10.5px] font-semibold text-slate-100 hover:border-[#10B981]/50 disabled:opacity-40"
                    >
                      Ekonomi Yatır ({investCost}g)
                    </button>
                    <button
                      type="button"
                      disabled={prov.assimilation >= 100 || player.treasury < assimCost}
                      onClick={() => onAssimilate(provinceId)}
                      className="rounded-lg border border-white/[0.08] bg-[#182235] px-2 py-1.5 text-[10.5px] font-semibold text-slate-100 hover:border-[#D4A351]/50 disabled:opacity-40"
                    >
                      {prov.assimilation >= 100 ? 'Asimile ✓' : `Asimile Et (${assimCost}g)`}
                    </button>
                  </div>
                )}

                {isPlayerOwned && (prov.devastation ?? 0) >= 2 && onRebuildProvince && (
                  <button
                    type="button"
                    onClick={() => onRebuildProvince(provinceId)}
                    className="w-full rounded-lg border border-orange-400/40 bg-orange-500/15 py-1.5 text-[10.5px] font-semibold text-orange-200 hover:bg-orange-500/25"
                  >
                    Tahribatı Onar ({Math.round((180 + (prov.devastation ?? 0) * 7.5) * infMult)}g)
                  </button>
                )}

                {isPlayerOwned && onSetSpecialization && (
                  <div>
                    <div className="mb-1 text-[10px] text-slate-400">
                      Şehir Uzmanlaşması:{' '}
                      <strong className="text-slate-200">
                        {CITY_SPECIALIZATIONS[prov.specialization ?? 'none'].name}
                      </strong>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {(['trade', 'industry', 'fortress', 'science'] as CitySpecialization[]).map((sp) => {
                        const active = prov.specialization === sp;
                        return (
                          <button
                            key={sp}
                            type="button"
                            onClick={() => onSetSpecialization(provinceId, sp)}
                            className={`rounded-md border py-1 text-[9.5px] font-semibold transition ${
                              active
                                ? 'border-[#D4A351] bg-[#D4A351]/20 text-[#D4A351]'
                                : 'border-white/[0.07] bg-[#182235] text-slate-300 hover:bg-white/[0.07]'
                            }`}
                          >
                            {CITY_SPECIALIZATIONS[sp].short}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {prov.armies > 0 && (
                  <button
                    type="button"
                    onClick={() => onDisband(provinceId, Math.max(50, Math.floor(prov.armies * 0.5)))}
                    className="flex w-full items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-[#182235] py-1.5 text-[10.5px] font-medium text-slate-300 hover:bg-white/[0.07]"
                  >
                    <UserMinus className="h-3 w-3" />
                    Ordunun %50’sini Terhis Et
                  </button>
                )}

                {isOccupied && onPlunder && (
                  <button
                    type="button"
                    onClick={() => onPlunder(provinceId)}
                    className="w-full rounded-lg border border-[#D4A351]/40 bg-[#D4A351]/15 py-1.5 text-[10.5px] font-semibold text-[#D4A351] hover:bg-[#D4A351]/25"
                  >
                    Şehri Yağmala (Anında Ganimet)
                  </button>
                )}

                {isPlayerOwned && !prov.isCapital && (onScorchedEarth || onReleaseVassal) && (
                  <div className="flex gap-1.5">
                    {onScorchedEarth && (
                      <button
                        type="button"
                        onClick={() => onScorchedEarth(provinceId)}
                        className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 py-1.5 text-[10px] font-semibold text-rose-300 hover:bg-[#EF4444]/20"
                      >
                        <Flame className="h-3 w-3" /> Yakıp Yık
                      </button>
                    )}
                    {onReleaseVassal && (
                      <button
                        type="button"
                        onClick={() => onReleaseVassal(provinceId)}
                        className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/10 py-1.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/20"
                      >
                        <Sparkles className="h-3 w-3" /> Vasal Bırak
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          /* FOREIGN CITY ACTIONS */
          <div className="space-y-2">
            {relWithOwner && !geo.isSea && (
              <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#182235]/80 px-2.5 py-1.5 text-[11px]">
                <span className="text-slate-400">
                  İlişki:{' '}
                  <strong
                    className={
                      relWithOwner.score >= 15
                        ? 'text-[#10B981]'
                        : relWithOwner.score <= -20
                          ? 'text-[#EF4444]'
                          : 'text-slate-200'
                    }
                  >
                    {relWithOwner.score > 0 ? `+${Math.round(relWithOwner.score)}` : Math.round(relWithOwner.score)}
                  </strong>
                </span>
                <span className="flex items-center gap-1 text-[10.5px] text-slate-300">
                  <Shield className="h-3 w-3 text-slate-400" />
                  {atWarWithOwner
                    ? 'Savaşta'
                    : relWithOwner.allied
                      ? 'Müttefik'
                      : `Top. Ordu ~${fmtTroops(ownerTotalArmy)}`}
                </span>
              </div>
            )}

            {!geo.isSea && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenDiplomacyWith(prov.ownerId)}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#182235] px-2.5 py-2 text-[11.5px] font-semibold text-slate-100 transition hover:bg-white/[0.08]"
                >
                  <Handshake className="h-3.5 w-3.5 text-[#D4A351]" />
                  Diplomasi
                </button>

                {warWithOwner ? (
                  <button
                    type="button"
                    onClick={() => onOpenPeaceWith(warWithOwner.id)}
                    className="flex items-center justify-center gap-1.5 rounded-lg bg-[#D4A351] px-2.5 py-2 text-[11.5px] font-bold text-[#0B1120] transition hover:bg-[#E0B468]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Barış Masası
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onDeclareWar(prov.ownerId)}
                    className="flex items-center justify-center gap-1.5 rounded-lg bg-[#EF4444] px-2.5 py-2 text-[11.5px] font-bold text-white transition hover:brightness-110"
                  >
                    <Swords className="h-3.5 w-3.5" />
                    Savaş İlan Et
                  </button>
                )}
              </div>
            )}

            {atWarWithOwner && (player.nukes ?? 0) > 0 && onLaunchNuke && !geo.isSea && (
              <button
                type="button"
                onClick={() => onLaunchNuke(provinceId)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#EF4444]/50 bg-[#EF4444]/20 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-[#EF4444]/30"
              >
                <Radiation className="h-3.5 w-3.5" />
                Nükleer Fırlat ({player.nukes} Hazır)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
