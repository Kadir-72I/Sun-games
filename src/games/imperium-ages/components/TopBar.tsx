import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  Compass,
  FlaskConical,
  Globe2,
  HelpCircle,
  History,
  LogOut,
  MessageSquare,
  Pause,
  Play,
  Save,
  Scale,
  ScrollText,
  Swords,
  Trophy,
  Users,
  Wifi,
} from 'lucide-react';
import { calculateNationFinances, getNationProvinces, getWarScoreFor } from '../engine';
import { getNationIdeology } from '../expansionEngine';
import type { ImperiumRoomInfo } from '../multiplayer/protocol';
import type { ImperiumGameState, ImperiumGlobalSave, MapMode } from '../types';
import type { EmpireModalTab } from './EmpireModal';
import { NationFlag } from './NationFlag';

const MONTHS_TR = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
];

function formatCompactNum(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${Math.round(n).toLocaleString('tr-TR')}`;
}

type PopoverKind = 'offers' | 'wars' | 'decisions' | 'world' | 'nations' | 'save' | null;

interface TopBarProps {
  state: ImperiumGameState;
  stateVersion?: number;
  mapMode: MapMode;
  autoTurn: boolean;
  saveData: ImperiumGlobalSave;
  onChangeMapMode: (m: MapMode) => void;
  onNextTurn: () => void;
  onToggleAutoTurn: () => void;
  onOpenEmpire: (tab?: EmpireModalTab) => void;
  onOpenCountryMenu?: () => void;
  onOpenHotkeys?: () => void;
  onOpenGreatPowers?: () => void;
  onOpenCouncil?: () => void;
  onOpenLedger?: () => void;
  onOpenTimelapse?: () => void;
  onOpenArmies: () => void;
  onOpenDiplomacy: () => void;
  onOpenPeace?: (warId: string) => void;
  onSelectNationSearch?: (nationId: string) => void;
  onRespondOffer: (offerId: string, accept: boolean) => void;
  onSaveToSlot: (slotId: 1 | 2 | 3) => void;
  onBackToLobby: () => void;
  // Multiplayer optional props
  mpRoom?: ImperiumRoomInfo | null;
  mpPlayerId?: string;
  mpPingMs?: number | null;
  mpTurnSecondsLeft?: number | null;
  mpUnreadChat?: number;
  onToggleChat?: () => void;
  onToggleTurnReady?: () => void;
  onForceNextTurn?: () => void;
}

export const TopBar: React.FC<TopBarProps> = React.memo(({
  state,
  stateVersion = 0,
  autoTurn,
  saveData,
  onNextTurn,
  onToggleAutoTurn,
  onOpenEmpire,
  onOpenCountryMenu,
  onOpenHotkeys,
  onOpenGreatPowers,
  onOpenCouncil,
  onOpenLedger,
  onOpenTimelapse,
  onOpenArmies,
  onOpenDiplomacy,
  onOpenPeace,
  onSelectNationSearch,
  onRespondOffer,
  onSaveToSlot,
  onBackToLobby,
  mpRoom,
  mpPlayerId,
  mpPingMs,
  mpTurnSecondsLeft,
  mpUnreadChat = 0,
  onToggleChat,
  onToggleTurnReady,
  onForceNextTurn,
}) => {
  const [openMenu, setOpenMenu] = useState<PopoverKind>(null);
  const [nationQuery, setNationQuery] = useState('');

  const toggleMenu = (kind: Exclude<PopoverKind, null>) => {
    setOpenMenu((prev) => (prev === kind ? null : kind));
  };

  const player = state.nations[state.playerNationId];
  const { fin, ownedCount, rebelHotspot, activeWars, myOffers } = useMemo(() => {
    const owned = getNationProvinces(state, state.playerNationId);
    return {
      fin: calculateNationFinances(state, state.playerNationId),
      ownedCount: owned.length,
      rebelHotspot: owned.find((p) => p.unrest >= 65) ?? null,
      activeWars: state.wars.filter(
        (w) => w.attackerId === state.playerNationId || w.defenderId === state.playerNationId,
      ),
      myOffers: state.incomingOffers.filter(
        (o) => !o.toNationId || o.toNationId === state.playerNationId,
      ),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, state.playerNationId, stateVersion]);

  const filteredNations = useMemo(() => {
    if (openMenu !== 'nations') return [];
    const q = nationQuery.trim().toLowerCase();
    return Object.values(state.nations)
      .filter((n) => !n.eliminated && (!q || n.name.toLowerCase().includes(q)))
      .slice(0, 28);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, stateVersion, openMenu, nationQuery]);

  if (!player) return null;

  const ideo = getNationIdeology(player);
  const councilActive = Boolean(state.councilSession && !state.councilSession.resolved);
  const lowStability = player.stability < 48;
  const highInflation = player.inflation >= 12;
  const decisionAlertCount =
    (player.techPoints > 0 ? 1 : 0) +
    (councilActive ? 1 : 0) +
    (lowStability ? 1 : 0) +
    (highInflation ? 1 : 0) +
    (rebelHotspot ? 1 : 0);

  const monthLabel = MONTHS_TR[(state.month - 1) % 12] ?? 'Oca';
  const isMp = Boolean(mpRoom);
  const isMpHost = Boolean(mpRoom && mpPlayerId && mpRoom.hostId === mpPlayerId);
  const connectedPlayers = mpRoom ? mpRoom.players.filter((p) => p.connected) : [];
  const readyCount = connectedPlayers.filter((p) => p.turnReady).length;
  const myMpMember = mpRoom?.players.find((p) => p.id === mpPlayerId);
  const myTurnReady = Boolean(myMpMember?.turnReady);

  return (
    <header className="pointer-events-auto relative z-40 flex h-[52px] w-full flex-nowrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0F172A]/98 px-3.5 text-xs text-slate-100 whitespace-nowrap">
      {/* LEFT: Brand Mark + Active Nation + Core Vitals */}
      <div className="flex min-w-0 shrink-0 items-center gap-3">
        {/* Compact Brand */}
        <button
          type="button"
          onClick={() => toggleMenu('save')}
          className="hidden shrink-0 items-center gap-2 pr-1 text-left transition hover:opacity-90 xl:flex"
          title="Kayıt & Lobi Menüsü"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#D4A351]/35 bg-[#D4A351]/10 text-[#D4A351]">
            <Compass className="h-4 w-4" />
          </span>
          <div className="leading-none">
            <div className="font-serif text-[13px] font-bold tracking-wider text-[#D4A351]">
              İMPERIUM
            </div>
            <div className="mt-0.5 text-[8.5px] font-medium tracking-[0.14em] text-slate-400">
              ÇAĞLARIN TARİHİ
            </div>
          </div>
        </button>

        <div className="hidden h-6 w-px bg-white/[0.08] xl:block" />

        {/* Country Identity + Inline Vitals */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenCountryMenu ?? (() => onOpenEmpire('economy'))}
            className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-left transition hover:bg-white/[0.05]"
            title={`${player.name} • ${ownedCount} Şehir — Ülke Menüsü`}
          >
            <NationFlag nationId={player.id} color={player.color} name={player.name} size="sm" />
            <div className="flex flex-col leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="max-w-[160px] truncate font-serif text-[13px] font-bold tracking-wide text-slate-100 sm:max-w-[220px] lg:max-w-[280px] xl:max-w-[360px]">
                  {player.name.toLocaleUpperCase('tr-TR')}
                </span>
                <span className="shrink-0 rounded-md border border-white/[0.08] bg-[#182235] px-1.5 py-0.5 text-[9.5px] font-medium text-slate-300">
                  {ideo.name}
                </span>
              </div>

              {/* Clean Single-Row Vitals right underneath or beside */}
              <div className="mt-0.5 flex items-center gap-3 text-[11px] tabular-nums">
                {/* Treasury + Net Income with Hover Breakdown */}
                <div className="group relative inline-flex items-center gap-1">
                  <Coins className="h-3 w-3 text-[#D4A351]" />
                  <span className="font-semibold text-slate-100">
                    {formatCompactNum(player.treasury)}
                  </span>
                  <span
                    className={`font-semibold ${
                      fin.netIncome >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                    }`}
                  >
                    ({fin.netIncome >= 0 ? `+${formatCompactNum(fin.netIncome)}` : formatCompactNum(fin.netIncome)})
                  </span>

                  {/* Clean Budget Hover Popover */}
                  <div className="pointer-events-none invisible absolute left-0 top-full z-50 mt-2 w-56 rounded-xl border border-white/[0.09] bg-[#131B2E]/98 p-3 text-[11px] text-slate-200 opacity-0 shadow-2xl transition group-hover:visible group-hover:opacity-100">
                    <div className="mb-1.5 border-b border-white/[0.07] pb-1 font-semibold text-[#D4A351]">
                      Hazine & Bütçe Dökümü
                    </div>
                    <div className="space-y-1 font-mono text-[10.5px]">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Vergi</span>
                        <span className="text-[#10B981]">+{fin.taxIncome}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Kaynak & Ticaret</span>
                        <span className="text-[#10B981]">+{fin.resourceIncome + fin.tradeIncome}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Ordu & Bina Bakımı</span>
                        <span className="text-[#EF4444]">-{fin.armyUpkeep + fin.buildingUpkeep}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Bürokrasi & Yatırım</span>
                        <span className="text-slate-300">-{fin.bureaucracyCost + fin.researchCost + fin.investCost}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Enflasyon</span>
                        <span className={player.inflation >= 10 ? 'text-[#EF4444]' : 'text-slate-200'}>
                          %{player.inflation.toFixed(1)}
                        </span>
                      </div>
                      <div className="mt-1 flex justify-between border-t border-white/[0.07] pt-1 font-bold">
                        <span>Net / Tur</span>
                        <span className={fin.netIncome >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                          {fin.netIncome >= 0 ? '+' : ''}
                          {fin.netIncome}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <span
                  className="inline-flex items-center gap-1 text-slate-300"
                  title={`İnsan Gücü: ${Math.round(player.manpower).toLocaleString('tr-TR')} / ${player.maxManpower.toLocaleString('tr-TR')} (+${fin.manpowerGain}/tur)`}
                >
                  <Users className="h-3 w-3 text-slate-400" />
                  <span className="font-medium text-slate-200">{formatCompactNum(player.manpower)}</span>
                </span>

                <span
                  className="inline-flex items-center gap-1 text-slate-300"
                  title={`İstikrar: %${player.stability}`}
                >
                  <Scale className="h-3 w-3 text-slate-400" />
                  <span
                    className={`font-medium ${
                      player.stability < 50 ? 'text-[#EF4444]' : 'text-slate-200'
                    }`}
                  >
                    %{player.stability}
                  </span>
                </span>

                <span
                  className="hidden items-center gap-1 text-slate-300 sm:inline-flex"
                  title={`Teknoloji Seviyesi ${player.techLevel} (${player.techPoints} puan)`}
                >
                  <FlaskConical className="h-3 w-3 text-[#D4A351]/80" />
                  <span className="font-medium text-slate-200">Sv. {player.techLevel}</span>
                </span>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* CENTER: Compact Circular Alert Badges (Replaces ALL Floating Map Alert Banners!) */}
      <div className="flex shrink-0 items-center gap-2">
        {/* 1. Incoming Offers & News Bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('offers')}
            className={`relative flex h-8 w-8 items-center justify-center rounded-full border transition ${
              openMenu === 'offers'
                ? 'border-[#D4A351]/60 bg-[#182235] text-[#D4A351]'
                : myOffers.length > 0
                  ? 'border-[#D4A351]/40 bg-[#182235] text-[#D4A351] hover:border-[#D4A351]/70'
                  : 'border-white/[0.08] bg-[#182235]/80 text-slate-400 hover:bg-[#182235] hover:text-slate-200'
            }`}
            title={
              myOffers.length > 0
                ? `${myOffers.length} Diplomatik Teklif & Bildirim`
                : 'Bildirimler & Gelen Teklifler'
            }
          >
            <Bell className="h-3.5 w-3.5" />
            {myOffers.length > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EF4444] px-1 text-[9px] font-bold text-white">
                {myOffers.length}
              </span>
            )}
          </button>

          {openMenu === 'offers' && (
            <div className="absolute left-1/2 top-11 z-50 w-80 -translate-x-1/2 rounded-xl border border-white/[0.09] bg-[#131B2E]/98 p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between border-b border-white/[0.07] pb-1.5">
                <span className="text-xs font-semibold text-slate-100">Gelen Teklifler & Haberler</span>
                <span className="text-[10px] text-slate-400">{myOffers.length} teklif</span>
              </div>

              {myOffers.length > 0 ? (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-0.5">
                  {myOffers.map((offer) => {
                    const sender = state.nations[offer.fromNationId];
                    const badge =
                      offer.kind === 'peace'
                        ? offer.isDemand
                          ? { text: 'TOPRAK TALEBİ', cls: 'bg-[#EF4444]/20 text-rose-300' }
                          : { text: 'BARIŞ', cls: 'bg-[#10B981]/20 text-emerald-300' }
                        : offer.kind === 'call_ally'
                          ? { text: 'SAVAŞ ÇAĞRISI', cls: 'bg-[#EF4444]/20 text-rose-300' }
                          : offer.kind === 'alliance'
                            ? { text: 'İTTİFAK', cls: 'bg-sky-500/20 text-sky-300' }
                            : offer.kind === 'access'
                              ? { text: 'GEÇİŞ İZNİ', cls: 'bg-teal-500/20 text-teal-300' }
                              : offer.kind === 'trade_pact'
                                ? { text: 'TİCARET PAKTI', cls: 'bg-[#10B981]/20 text-emerald-300' }
                                : offer.kind === 'resource_trade'
                                  ? { text: 'KAYNAK', cls: 'bg-[#D4A351]/20 text-[#D4A351]' }
                                  : offer.kind === 'purchase_province'
                                    ? { text: 'TOPRAK TEKLİFİ', cls: 'bg-[#D4A351]/20 text-[#D4A351]' }
                                    : { text: 'PAKT', cls: 'bg-[#D4A351]/20 text-[#D4A351]' };
                    return (
                      <div
                        key={offer.id}
                        className="space-y-2 rounded-lg border border-white/[0.07] bg-[#182235] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-semibold text-white">
                            <NationFlag
                              nationId={offer.fromNationId}
                              color={sender?.color ?? '#64748b'}
                              name={sender?.name}
                              size="xs"
                            />
                            <span className="truncate">{sender?.name ?? offer.fromNationId}</span>
                          </span>
                          <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${badge.cls}`}>
                            {badge.text}
                          </span>
                        </div>
                        <p className="whitespace-normal text-[11px] leading-snug text-slate-300">
                          {offer.summary}
                        </p>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onRespondOffer(offer.id, true);
                              if (myOffers.length <= 1) setOpenMenu(null);
                            }}
                            className="flex-1 rounded-md bg-[#10B981] py-1 text-[11px] font-semibold text-slate-950 transition hover:brightness-110"
                          >
                            Kabul Et
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onRespondOffer(offer.id, false);
                              if (myOffers.length <= 1) setOpenMenu(null);
                            }}
                            className="rounded-md border border-white/[0.08] bg-[#0F172A] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:bg-white/[0.06]"
                          >
                            Reddet
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="text-[11px] text-slate-400">Bekleyen diplomatik teklif yok.</div>
                  {state.newsFeed.slice(0, 4).map((item, idx) => (
                    <div
                      key={`${item.turn}-${idx}`}
                      className="whitespace-normal rounded-lg border border-white/[0.06] bg-[#182235]/80 px-2.5 py-1.5 text-[10.5px] leading-snug text-slate-300"
                    >
                      <span className="mr-1.5 font-mono text-[9.5px] text-slate-500">T{item.turn}</span>
                      {item.text}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. Active Wars Swords Badge */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('wars')}
            className={`relative flex h-8 w-8 items-center justify-center rounded-full border transition ${
              openMenu === 'wars'
                ? 'border-[#EF4444]/60 bg-[#182235] text-[#EF4444]'
                : activeWars.length > 0
                  ? 'border-[#EF4444]/40 bg-[#182235] text-[#EF4444] hover:border-[#EF4444]/70'
                  : 'border-white/[0.08] bg-[#182235]/80 text-slate-400 hover:bg-[#182235] hover:text-slate-200'
            }`}
            title={
              activeWars.length > 0
                ? `${activeWars.length} Aktif Savaş`
                : 'Aktif Savaş Yok'
            }
          >
            <Swords className="h-3.5 w-3.5" />
            {activeWars.length > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EF4444] px-1 text-[9px] font-bold text-white">
                {activeWars.length}
              </span>
            )}
          </button>

          {openMenu === 'wars' && (
            <div className="absolute left-1/2 top-11 z-50 w-72 -translate-x-1/2 rounded-xl border border-white/[0.09] bg-[#131B2E]/98 p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between border-b border-white/[0.07] pb-1.5">
                <span className="text-xs font-semibold text-slate-100">Aktif Savaşlar</span>
                <span className="text-[10px] text-slate-400">{activeWars.length} cephe</span>
              </div>
              {activeWars.length === 0 ? (
                <div className="py-2 text-center text-[11px] text-slate-400">
                  Ülken şu an barış içinde.
                </div>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto">
                  {activeWars.map((w) => {
                    const enemyId = w.attackerId === player.id ? w.defenderId : w.attackerId;
                    const enemy = state.nations[enemyId];
                    const score = Math.round(getWarScoreFor(w, player.id));
                    return (
                      <div
                        key={w.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#182235] px-2.5 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <NationFlag
                            nationId={enemyId}
                            color={enemy?.color ?? '#ef4444'}
                            name={enemy?.name}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">
                              {enemy?.name ?? enemyId}
                            </div>
                            <div
                              className={`font-mono text-[10px] ${
                                score >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                              }`}
                            >
                              Savaş Skoru: {score >= 0 ? `+${score}` : score}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            if (onOpenPeace) onOpenPeace(w.id);
                            else onOpenDiplomacy();
                          }}
                          className="shrink-0 rounded-md bg-[#D4A351] px-2 py-1 text-[10px] font-bold text-[#0B1120] hover:brightness-110"
                        >
                          Barış
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. Tech Points / Council / Stability Decisions Badge */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('decisions')}
            className={`relative flex h-8 w-8 items-center justify-center rounded-full border transition ${
              openMenu === 'decisions'
                ? 'border-[#D4A351]/60 bg-[#182235] text-[#D4A351]'
                : decisionAlertCount > 0
                  ? 'border-[#D4A351]/45 bg-[#182235] text-[#D4A351] hover:border-[#D4A351]/75'
                  : 'border-white/[0.08] bg-[#182235]/80 text-slate-400 hover:bg-[#182235] hover:text-slate-200'
            }`}
            title="Teknoloji Puanı, Konsey & Devlet Uyarıları"
          >
            <ScrollText className="h-3.5 w-3.5" />
            {player.techPoints > 0 ? (
              <span className="absolute -right-1 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D4A351] px-1 text-[9px] font-extrabold text-[#0B1120]">
                +{player.techPoints}
              </span>
            ) : decisionAlertCount > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#D4A351]" />
            ) : null}
          </button>

          {openMenu === 'decisions' && (
            <div className="absolute left-1/2 top-11 z-50 w-72 -translate-x-1/2 rounded-xl border border-white/[0.09] bg-[#131B2E]/98 p-3 shadow-2xl">
              <div className="mb-2 border-b border-white/[0.07] pb-1.5 text-xs font-semibold text-slate-100">
                Devlet Uyarıları & Kararlar
              </div>
              <div className="space-y-1.5">
                {player.techPoints > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenEmpire('military');
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-[#D4A351]/30 bg-[#182235] px-2.5 py-2 text-left text-[11px] hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-2 text-slate-100">
                      <FlaskConical className="h-3.5 w-3.5 text-[#D4A351]" />
                      {player.techPoints} Teknoloji Puanı Hazır
                    </span>
                    <span className="text-[10px] font-semibold text-[#D4A351]">Dağıt →</span>
                  </button>
                )}
                {councilActive && onOpenCouncil && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenCouncil();
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-sky-400/30 bg-[#182235] px-2.5 py-2 text-left text-[11px] hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-2 text-slate-100">
                      <Globe2 className="h-3.5 w-3.5 text-sky-400" />
                      Küresel Konsey Oylaması
                    </span>
                    <span className="text-[10px] font-semibold text-sky-300">Oyla →</span>
                  </button>
                )}
                {(lowStability || highInflation || rebelHotspot) && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenEmpire('economy');
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-[#EF4444]/30 bg-[#182235] px-2.5 py-2 text-left text-[11px] hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-2 text-rose-200">
                      <AlertTriangle className="h-3.5 w-3.5 text-[#EF4444]" />
                      {rebelHotspot
                        ? 'İsyan Riski Yüksek'
                        : highInflation
                          ? `Enflasyon %${player.inflation.toFixed(1)}`
                          : `Düşük İstikrar (%${player.stability})`}
                    </span>
                    <span className="text-[10px] font-semibold text-rose-300">Düzelt →</span>
                  </button>
                )}
                {decisionAlertCount === 0 && (
                  <div className="py-2 text-center text-[11px] text-slate-400">
                    Tüm devlet göstergeleri dengede.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 4. MP Chat Badge (Multiplayer only) */}
        {isMp && onToggleChat && (
          <button
            type="button"
            onClick={onToggleChat}
            className="relative flex h-8 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#182235] px-2.5 text-[11px] font-medium text-slate-200 transition hover:bg-white/[0.08]"
            title="Çok Oyunculu Sohbet & Gecikme"
          >
            <MessageSquare className="h-3.5 w-3.5 text-sky-400" />
            {mpPingMs !== null && mpPingMs !== undefined && (
              <span className="flex items-center gap-0.5 font-mono text-[10px] text-slate-300">
                <Wifi className="h-3 w-3 text-[#10B981]" />
                {mpPingMs}ms
              </span>
            )}
            {mpUnreadChat > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EF4444] px-1 text-[9px] font-bold text-white">
                {mpUnreadChat}
              </span>
            )}
          </button>
        )}
      </div>

      {/* RIGHT: Ghost Management Buttons + Date/Turn + Primary Brass-Gold CTA */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onOpenEmpire('economy')}
          className="rounded-lg border border-white/[0.08] bg-[#182235]/80 px-2.5 py-1.5 text-[11.5px] font-medium text-slate-200 transition hover:border-white/[0.15] hover:bg-[#182235] hover:text-white"
        >
          Devlet
        </button>

        <button
          type="button"
          onClick={onOpenArmies}
          className="rounded-lg border border-white/[0.08] bg-[#182235]/80 px-2.5 py-1.5 text-[11.5px] font-medium text-slate-200 transition hover:border-white/[0.15] hover:bg-[#182235] hover:text-white"
        >
          Ordu
        </button>

        {/* Diplomacy / Nation Search */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('nations')}
            className="rounded-lg border border-white/[0.08] bg-[#182235]/80 px-2.5 py-1.5 text-[11.5px] font-medium text-slate-200 transition hover:border-white/[0.15] hover:bg-[#182235] hover:text-white"
          >
            Diplomasi
          </button>
          {openMenu === 'nations' && (
            <div className="absolute right-0 top-11 z-50 w-64 rounded-xl border border-white/[0.09] bg-[#131B2E]/98 p-2.5 shadow-2xl">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-200">Ülke Ara</span>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenEmpire('diplomacy');
                  }}
                  className="text-[10px] font-semibold text-[#D4A351] hover:underline"
                >
                  Diplomasi Özeti →
                </button>
              </div>
              <input
                type="text"
                autoFocus
                value={nationQuery}
                onChange={(e) => setNationQuery(e.target.value)}
                placeholder="Ülke adı yaz..."
                className="mb-2 w-full rounded-lg border border-white/[0.09] bg-[#0F172A] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-[#D4A351]/60 focus:outline-none"
              />
              <div className="max-h-56 space-y-0.5 overflow-y-auto">
                {filteredNations.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        setNationQuery('');
                        if (onSelectNationSearch) onSelectNationSearch(n.id);
                        else onOpenDiplomacy();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-200 transition hover:bg-white/[0.06]"
                    >
                      <NationFlag nationId={n.id} color={n.color} name={n.name} size="xs" />
                      <span className="truncate font-medium">{n.name}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* World Tools + Save/Menu Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('world')}
            className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#182235]/80 px-2.5 py-1.5 text-[11.5px] font-medium text-slate-200 transition hover:border-white/[0.15] hover:bg-[#182235] hover:text-white"
          >
            <span>Dünya</span>
            <ChevronDown className="h-3 w-3 text-slate-400" />
          </button>

          {openMenu === 'world' && (
            <div className="absolute right-0 top-11 z-50 w-56 rounded-xl border border-white/[0.09] bg-[#131B2E]/98 p-1.5 text-xs shadow-2xl">
              {onOpenLedger && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenLedger();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-slate-200 hover:bg-white/[0.06]"
                >
                  <BarChart3 className="h-3.5 w-3.5 text-[#10B981]" />
                  Dünya Tablosu & Grafikler
                </button>
              )}
              {onOpenGreatPowers && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenGreatPowers();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-slate-200 hover:bg-white/[0.06]"
                >
                  <Trophy className="h-3.5 w-3.5 text-[#D4A351]" />
                  Büyük Güçler (Top 12)
                </button>
              )}
              {onOpenCouncil && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenCouncil();
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left font-medium text-slate-200 hover:bg-white/[0.06]"
                >
                  <span className="flex items-center gap-2">
                    <Globe2 className="h-3.5 w-3.5 text-sky-400" />
                    Küresel Konsey (BM)
                  </span>
                  {councilActive && (
                    <span className="rounded bg-[#D4A351] px-1.5 py-0.5 text-[9px] font-bold text-[#0B1120]">
                      OYLA
                    </span>
                  )}
                </button>
              )}
              {onOpenTimelapse && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenTimelapse();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-slate-200 hover:bg-white/[0.06]"
                >
                  <History className="h-3.5 w-3.5 text-slate-400" />
                  Harita Timelapse
                </button>
              )}
              {onOpenHotkeys && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenHotkeys();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-slate-300 hover:bg-white/[0.06]"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
                  Klavye Kısayolları [H]
                </button>
              )}
              <div className="my-1 border-t border-white/[0.07]" />
              <button
                type="button"
                onClick={() => setOpenMenu('save')}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-slate-200 hover:bg-white/[0.06]"
              >
                <Save className="h-3.5 w-3.5 text-[#D4A351]" />
                {isMp && !isMpHost ? 'Oda & Çıkış Menüsü' : 'Kampanyayı Kaydet / Çık'}
              </button>
            </div>
          )}

          {openMenu === 'save' && (
            <div className="absolute right-0 top-11 z-50 w-60 rounded-xl border border-white/[0.09] bg-[#131B2E]/98 p-2 shadow-2xl">
              {(!isMp || isMpHost) && (
                <>
                  <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Kayıt Yuvası Seç
                  </div>
                  {([1, 2, 3] as const).map((slotId) => {
                    const existing = saveData.slots[slotId];
                    return (
                      <button
                        key={slotId}
                        type="button"
                        onClick={() => {
                          onSaveToSlot(slotId);
                          setOpenMenu(null);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-white/[0.06]"
                      >
                        <div>
                          <div className="font-semibold text-white">Yuva {slotId}</div>
                          <div className="text-[10px] text-slate-400">
                            {existing
                              ? `${existing.nationName} • ${existing.year} (T${existing.turn})`
                              : 'Boş Yuva'}
                          </div>
                        </div>
                        <span className="rounded bg-[#D4A351]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#D4A351]">
                          Yaz
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
              <div className="mt-1 border-t border-white/[0.07] pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onBackToLobby();
                  }}
                  className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-rose-300 transition hover:bg-[#EF4444]/15"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {isMp ? 'Odadan Ayrıl ve Lobiye Dön' : 'Senaryo Lobisine Dön'}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="mx-0.5 h-5 w-px bg-white/[0.08]" />

        {/* Date + Turn Pill */}
        <div className="hidden items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#182235]/80 px-2.5 py-1.5 font-mono text-[11px] tabular-nums text-slate-200 md:flex">
          <span>
            {monthLabel} {state.year}
          </span>
          <span className="text-slate-500">•</span>
          <span className="text-slate-300">Tur {state.turn}</span>
        </div>

        {/* Turn Controls: Single-Player vs Simultaneous Multiplayer */}
        {isMp ? (
          <div className="flex items-center gap-1.5">
            {mpTurnSecondsLeft !== null && mpTurnSecondsLeft !== undefined && (
              <span
                className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 font-mono text-[11px] font-semibold tabular-nums ${
                  mpTurnSecondsLeft <= 10
                    ? 'border-[#EF4444]/50 bg-[#EF4444]/15 text-rose-200'
                    : 'border-white/[0.08] bg-[#182235] text-slate-200'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {mpTurnSecondsLeft}s
              </span>
            )}
            <button
              type="button"
              onClick={onToggleTurnReady}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition active:scale-[0.98] ${
                myTurnReady
                  ? 'border border-[#10B981]/50 bg-[#10B981]/20 text-emerald-200'
                  : 'bg-[#D4A351] text-[#0B1120] hover:bg-[#E0B468]'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {myTurnReady
                ? `Hazır (${readyCount}/${connectedPlayers.length})`
                : `Tura Hazır (${readyCount}/${connectedPlayers.length})`}
            </button>
            {isMpHost && (
              <button
                type="button"
                onClick={onForceNextTurn}
                title="Host: Herkesi beklemeden turu şimdi çöz"
                className="rounded-lg border border-white/[0.08] bg-[#182235] px-2 py-1.5 text-[10.5px] font-semibold text-[#D4A351] hover:bg-white/[0.08]"
              >
                Geç
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleAutoTurn}
              title={autoTurn ? 'Otomatik Turu Durdur' : 'Otomatik Tur Başlat'}
              className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                autoTurn
                  ? 'border-[#10B981]/50 bg-[#10B981]/20 text-emerald-200'
                  : 'border-white/[0.08] bg-[#182235]/80 text-slate-300 hover:bg-[#182235] hover:text-white'
              }`}
            >
              {autoTurn ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              disabled={Boolean(state.activeEvent)}
              onClick={onNextTurn}
              title={state.activeEvent ? 'Önce aktif Tarihî Olay için karar ver' : 'Sonraki Tura Geç [SPACE]'}
              className="flex items-center gap-1.5 rounded-lg bg-[#D4A351] px-3.5 py-1.5 text-xs font-bold text-[#0B1120] transition hover:bg-[#E0B468] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>{state.activeEvent ? 'Olay' : 'Sonraki Tur'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
});
