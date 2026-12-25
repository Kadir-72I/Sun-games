import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  Crown,
  FastForward,
  Flame,
  FlaskConical,
  Globe2,
  Handshake,
  HelpCircle,
  History,
  Landmark,
  LogOut,
  Mail,
  MessageSquare,
  Pause,
  Play,
  Save,
  ShieldCheck,
  Swords,
  TrendingUp,
  Trophy,
  Users,
  Wifi,
} from 'lucide-react';
import { calculateNationFinances, getNationProvinces } from '../engine';
import type { ImperiumRoomInfo } from '../multiplayer/protocol';
import type { ImperiumGameState, ImperiumGlobalSave, MapMode } from '../types';
import { NationFlag } from './NationFlag';

const MONTHS_TR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

const MAP_MODES: { id: MapMode; label: string }[] = [
  { id: 'political', label: 'Siyasi' },
  { id: 'diplomacy', label: 'Diplomasi' },
  { id: 'economy', label: 'Ekonomi' },
  { id: 'population', label: 'Nüfus' },
  { id: 'resources', label: 'Kaynak' },
  { id: 'devastation', label: 'Tahribat' },
  { id: 'unrest', label: 'İsyan' },
];

function formatCompactNum(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${Math.round(n).toLocaleString('tr-TR')}`;
}

interface TopBarProps {
  state: ImperiumGameState;
  stateVersion?: number;
  mapMode: MapMode;
  autoTurn: boolean;
  saveData: ImperiumGlobalSave;
  onChangeMapMode: (m: MapMode) => void;
  onNextTurn: () => void;
  onToggleAutoTurn: () => void;
  onOpenEmpire: () => void;
  onOpenCountryMenu?: () => void;
  onOpenHotkeys?: () => void;
  onOpenGreatPowers?: () => void;
  onOpenCouncil?: () => void;
  onOpenLedger?: () => void;
  onOpenTimelapse?: () => void;
  onOpenArmies: () => void;
  onOpenDiplomacy: () => void;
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

export const TopBar: React.FC<TopBarProps> = ({
  state,
  stateVersion = 0,
  mapMode,
  autoTurn,
  saveData,
  onChangeMapMode,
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
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const [offersMenuOpen, setOffersMenuOpen] = useState(false);
  const [nationSearchOpen, setNationSearchOpen] = useState(false);
  const [worldMenuOpen, setWorldMenuOpen] = useState(false);
  const [nationQuery, setNationQuery] = useState('');
  const councilActive = Boolean(state.councilSession && !state.councilSession.resolved);

  const player = state.nations[state.playerNationId];
  const { fin, ownedCount } = useMemo(
    () => ({
      fin: calculateNationFinances(state, state.playerNationId),
      ownedCount: getNationProvinces(state, state.playerNationId).length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, state.playerNationId, stateVersion],
  );
  const activeWars = state.wars.filter(
    (w) => w.attackerId === state.playerNationId || w.defenderId === state.playerNationId,
  );
  const myOffers = state.incomingOffers.filter(
    (o) => !o.toNationId || o.toNationId === state.playerNationId,
  );
  const monthLabel = MONTHS_TR[(state.month - 1) % 12] ?? 'Ocak';

  const isMp = Boolean(mpRoom);
  const isMpHost = Boolean(mpRoom && mpPlayerId && mpRoom.hostId === mpPlayerId);
  const connectedPlayers = mpRoom ? mpRoom.players.filter((p) => p.connected) : [];
  const readyCount = connectedPlayers.filter((p) => p.turnReady).length;
  const myMpMember = mpRoom?.players.find((p) => p.id === mpPlayerId);
  const myTurnReady = Boolean(myMpMember?.turnReady);

  if (!player) return null;

  return (
    <div className="pointer-events-auto relative z-40 flex h-12 w-full flex-nowrap items-center justify-between gap-2 border-b border-amber-400/25 bg-[#070d1c]/98 px-3 text-[11px] text-slate-100 shadow-lg whitespace-nowrap">
      {/* Left: Nation & Essential Vitals (zero overlap, clean breathing room!) */}
      <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenCountryMenu ?? onOpenEmpire}
          className="flex shrink-0 items-center gap-2 rounded-lg border border-amber-400/35 bg-slate-900/90 px-2.5 py-1 text-left transition hover:border-amber-300"
          title={`${player.name} • Ülke Menüsünü Aç (${ownedCount} Şehir)`}
        >
          <NationFlag nationId={player.id} color={player.color} name={player.name} size="sm" />
          <div className="max-w-[125px] truncate">
            <div className="truncate font-serif text-xs font-bold leading-tight text-amber-100">
              {player.name}
            </div>
            <div className="truncate text-[9px] leading-tight text-slate-400">
              {ownedCount} Şehir
            </div>
          </div>
        </button>

        {/* Treasury with Live Inflation Cap Gauge & Rich Hover Breakdown */}
        <div className="group relative shrink-0">
          <button
            type="button"
            onClick={onOpenEmpire}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700/70 bg-slate-900/80 px-2 py-0.5 leading-tight transition hover:border-amber-400/50"
          >
            <Coins className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <div className="text-left">
              <div className="font-bold tabular-nums text-amber-100">
                {formatCompactNum(player.treasury)}
              </div>
              <div
                className={`text-[9px] font-semibold tabular-nums ${
                  fin.netIncome >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {fin.netIncome >= 0 ? `+${formatCompactNum(fin.netIncome)}` : formatCompactNum(fin.netIncome)}
              </div>
              <div className="mt-0.5 h-1 w-12 overflow-hidden rounded-full bg-slate-800" title="Hazine Enflasyon Tavanı Doluluk Oranı">
                <div
                  className={`h-full transition-all ${
                    player.treasury >= fin.treasuryCap
                      ? 'bg-rose-500'
                      : player.treasury >= fin.treasuryCap * 0.8
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                  style={{ width: `${Math.min(100, Math.round((player.treasury / Math.max(1, fin.treasuryCap)) * 100))}%` }}
                />
              </div>
            </div>
          </button>
          <div className="pointer-events-none invisible absolute left-0 top-full z-50 mt-1.5 w-56 rounded-xl border border-amber-400/40 bg-[#081024]/98 p-2.5 text-[11px] text-slate-200 opacity-0 shadow-2xl transition group-hover:visible group-hover:opacity-100">
            <div className="mb-1.5 border-b border-slate-800 pb-1 font-serif text-xs font-bold text-amber-200">
              Hazine & Bütçe Dökümü
            </div>
            <div className="space-y-0.5 font-mono text-[10px]">
              <div className="flex justify-between"><span className="text-slate-400">Vergi:</span><span className="text-emerald-300">+{Math.round(fin.taxIncome)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Ticaret:</span><span className="text-emerald-300">+{Math.round(fin.tradeIncome)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Kaynak:</span><span className="text-emerald-300">+{Math.round(fin.resourceIncome)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Ordu Bakım:</span><span className="text-rose-300">-{Math.round(fin.armyUpkeep)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Araştırma/Yat.:</span><span className="text-amber-300">-{Math.round(fin.researchCost + fin.investCost)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Enflasyon:</span><span className={player.inflation >= 8 ? 'text-rose-400 font-bold' : 'text-emerald-300'}>%{player.inflation.toFixed(1)}</span></div>
              {fin.hoardingInflationDrain > 0 && (
                <div className="flex justify-between text-rose-400"><span>Enflasyon Kesintisi:</span><span>-{fin.hoardingInflationDrain}</span></div>
              )}
              <div className="flex justify-between text-slate-400">
                <span>Hazine Tavanı:</span>
                <span className="text-amber-200">{formatCompactNum(fin.treasuryCap)}</span>
              </div>
              <div className="mt-1 flex justify-between border-t border-slate-800 pt-1 font-bold">
                <span>Net / Tur:</span>
                <span className={fin.netIncome >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {fin.netIncome >= 0 ? '+' : ''}{Math.round(fin.netIncome)}g
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* High-Inflation Warning Badge ONLY when Inflation >= 8% */}
        {player.inflation >= 8 && (
          <button
            type="button"
            onClick={onOpenEmpire}
            className="flex shrink-0 items-center gap-1 rounded-lg border border-rose-500/60 bg-rose-500/15 px-1.5 py-1 text-[10px] font-bold text-rose-200 transition hover:bg-rose-500/25"
            title="Yüksek Enflasyon Uyarısı! Maliye sekmesinden önlem al."
          >
            <TrendingUp className="h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>%{player.inflation.toFixed(1)}</span>
          </button>
        )}

        {/* Manpower */}
        <button
          type="button"
          onClick={onOpenEmpire}
          className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700/70 bg-slate-900/80 px-2 py-0.5 leading-tight transition hover:border-sky-400/40"
          title={`İnsan Gücü: ${Math.round(player.manpower).toLocaleString('tr-TR')} / ${player.maxManpower.toLocaleString('tr-TR')} (+${fin.manpowerGain}/tur)`}
        >
          <Users className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <div className="text-left">
            <div className="font-bold tabular-nums text-sky-100">
              {formatCompactNum(player.manpower)}
            </div>
            <div className="text-[9px] tabular-nums text-sky-300/80">
              +{formatCompactNum(fin.manpowerGain)}
            </div>
          </div>
        </button>

        {/* Tech Level + Live Research Progress Mini-Bar */}
        <button
          type="button"
          onClick={onOpenEmpire}
          className="relative flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700/70 bg-slate-900/80 px-2 py-0.5 transition hover:border-purple-400/50"
          title="Teknoloji Seviyesi & Araştırma İlerlemesi"
        >
          <FlaskConical className="h-3.5 w-3.5 shrink-0 text-purple-400" />
          <div className="text-left">
            <div className="font-bold leading-none tabular-nums text-purple-200">Sv.{player.techLevel}</div>
            <div className="mt-0.5 h-1 w-9 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-purple-400"
                style={{
                  width: `${Math.min(100, Math.round((player.techProgress / Math.max(1, 110 + player.techLevel * 32)) * 100))}%`,
                }}
              />
            </div>
          </div>
          {player.techPoints > 0 && (
            <span className="flex h-3.5 min-w-3.5 animate-pulse items-center justify-center rounded-full bg-purple-500 px-1 text-[8px] font-extrabold text-white">
              +{player.techPoints}
            </span>
          )}
        </button>

        {/* Diplomacy Points + Stability Compact Pair (never overlaps!) */}
        <button
          type="button"
          onClick={onOpenDiplomacy}
          className="hidden shrink-0 items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-900/80 px-2 py-1 transition hover:border-sky-400/50 lg:flex"
          title={`Diplomasi Puanı: ${player.diplomacyPoints} • İstikrar: %${player.stability}`}
        >
          <span className="flex items-center gap-1 font-bold tabular-nums text-sky-200">
            <Handshake className="h-3.5 w-3.5 text-sky-400" />
            {Math.floor(player.diplomacyPoints)}
          </span>
          <span className="h-3 w-px bg-slate-700" />
          <span className="flex items-center gap-1 font-bold tabular-nums text-white">
            <ShieldCheck
              className={`h-3.5 w-3.5 ${
                player.stability >= 70
                  ? 'text-emerald-400'
                  : player.stability >= 45
                    ? 'text-amber-400'
                    : 'text-rose-400'
              }`}
            />
            %{player.stability}
          </span>
        </button>

        {/* Active Wars Badge */}
        {activeWars.length > 0 && (
          <button
            type="button"
            onClick={onOpenDiplomacy}
            className="flex shrink-0 items-center gap-1 rounded-lg border border-rose-500/60 bg-rose-500/20 px-2 py-1 font-bold text-rose-200 transition hover:bg-rose-500/30"
            title={`${activeWars.length} aktif savaş`}
          >
            <Swords className="h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>{activeWars.length}</span>
          </button>
        )}

        {/* War Exhaustion pill if notable */}
        {player.warExhaustion >= 20 && (
          <button
            type="button"
            onClick={onOpenEmpire}
            className="hidden shrink-0 items-center gap-0.5 rounded-lg border border-orange-500/50 bg-orange-500/15 px-1.5 py-1 text-[10px] font-bold text-orange-200 2xl:flex"
            title="Savaş Yorgunluğu"
          >
            <Flame className="h-3 w-3 shrink-0 text-orange-400" />
            %{Math.round(player.warExhaustion)}
          </button>
        )}
      </div>

      {/* Right: Core Menus + Unified World Dropdown + Compact Turn Cluster */}
      <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
        {/* Multiplayer Room Code + Ping + Chat Toggle */}
        {isMp && mpRoom && (
          <>
            <div
              className="flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2 py-1 text-[10px] font-bold text-amber-200"
              title="Aktif Çok Oyunculu Oda"
            >
              <Wifi className="h-3 w-3 text-emerald-400" />
              <span className="font-mono tracking-wider">{mpRoom.code}</span>
              {mpPingMs && <span className="text-emerald-300">{mpPingMs}ms</span>}
            </div>
            <button
              type="button"
              onClick={onToggleChat}
              className="relative flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/90 px-2 py-1.5 font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white"
              title="Oda Sohbeti"
            >
              <MessageSquare className="h-3.5 w-3.5 text-amber-300" />
              {mpUnreadChat > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-extrabold text-white">
                  {mpUnreadChat}
                </span>
              )}
            </button>
          </>
        )}

        {/* Incoming Diplomatic Offers Envelope (Non-intrusive!) */}
        {myOffers.length > 0 && (
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setOffersMenuOpen((v) => !v);
                setSaveMenuOpen(false);
              }}
              className="flex animate-pulse items-center gap-1.5 rounded-lg border border-amber-400/70 bg-amber-400/20 px-2.5 py-1.5 font-bold text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.28)] transition hover:bg-amber-400/30"
              title="Gelen diplomatik teklifler"
            >
              <Mail className="h-3.5 w-3.5 text-amber-300" />
              <span>Teklifler ({myOffers.length})</span>
            </button>
            {offersMenuOpen && (
              <div className="absolute left-0 top-10 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-amber-400/40 bg-[#091226] p-3 shadow-2xl">
                <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <span>Gelen Diplomatik Teklifler</span>
                  <span className="text-[10px] font-normal text-slate-400">
                    {myOffers.length} aktif
                  </span>
                </div>
                <div className="max-h-72 space-y-2 overflow-y-auto">
                  {myOffers.map((offer) => {
                    const sender = state.nations[offer.fromNationId];
                    const badge =
                      offer.kind === 'peace'
                        ? offer.isDemand
                          ? { text: 'TOPRAK TALEBİ', cls: 'bg-rose-500/30 text-rose-200' }
                          : { text: 'BARIŞ', cls: 'bg-emerald-500/20 text-emerald-300' }
                        : offer.kind === 'call_ally'
                          ? { text: 'SAVAŞ ÇAĞRISI', cls: 'bg-rose-500/25 text-rose-200' }
                          : offer.kind === 'alliance'
                            ? { text: 'İTTİFAK', cls: 'bg-sky-500/20 text-sky-300' }
                            : offer.kind === 'access'
                              ? { text: 'GEÇİŞ İZNİ', cls: 'bg-teal-500/20 text-teal-300' }
                              : offer.kind === 'trade_pact'
                                ? { text: 'TİCARET PAKTI', cls: 'bg-emerald-500/20 text-emerald-300' }
                                : offer.kind === 'resource_trade'
                                  ? { text: 'KAYNAK TİCARETİ', cls: 'bg-orange-500/20 text-orange-200' }
                                  : offer.kind === 'purchase_province'
                                    ? { text: 'TOPRAK TEKLİFİ', cls: 'bg-amber-500/25 text-amber-200' }
                                    : { text: 'PAKT', cls: 'bg-amber-500/20 text-amber-300' };
                    return (
                      <div
                        key={offer.id}
                        className="rounded-xl border border-slate-800 bg-slate-900/90 p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-bold text-white">
                            <span
                              className="h-2.5 w-2.5 rounded-full border border-white/40"
                              style={{ backgroundColor: sender?.color ?? '#94a3b8' }}
                            />
                            {sender?.name ?? offer.fromNationId}
                          </span>
                          <span className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold ${badge.cls}`}>
                            {badge.text}
                          </span>
                        </div>
                        <p className="text-[11px] leading-snug text-slate-300">{offer.summary}</p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onRespondOffer(offer.id, true);
                              if (myOffers.length <= 1) setOffersMenuOpen(false);
                            }}
                            className="rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-950 transition hover:bg-emerald-400"
                          >
                            Kabul Et
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onRespondOffer(offer.id, false);
                              if (myOffers.length <= 1) setOffersMenuOpen(false);
                            }}
                            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 transition hover:bg-rose-500/25"
                          >
                            Reddet
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onOpenEmpire}
          className="flex shrink-0 items-center gap-1 rounded-lg border border-amber-400/30 bg-slate-900/90 px-2 py-1.5 font-semibold text-amber-100 transition hover:border-amber-300 hover:bg-slate-800"
          title="Devlet, Toplu Yatırım, Asimilasyon & Uygarlık Mirası"
        >
          <Landmark className="h-3.5 w-3.5 text-amber-400" />
          <span className="hidden lg:inline">Devlet</span>
        </button>

        <button
          type="button"
          onClick={onOpenArmies}
          className="flex shrink-0 items-center gap-1 rounded-lg border border-rose-400/35 bg-slate-900/90 px-2 py-1.5 font-semibold text-rose-100 transition hover:border-rose-300 hover:bg-slate-800"
          title="Ordu, Birim Oranı (Piyade/Süvari/Topçu), Doktrin & Seferberlik"
        >
          <Swords className="h-3.5 w-3.5 text-rose-400" />
          <span className="hidden lg:inline">Ordular</span>
        </button>

        {/* Quick Nation Search (replaces separate Diplomacy Modal!) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNationSearchOpen((v) => !v)}
            className="flex shrink-0 items-center gap-1 rounded-lg border border-sky-400/35 bg-slate-900/90 px-2 py-1.5 font-semibold text-sky-100 transition hover:border-sky-300 hover:bg-slate-800"
            title="Ülke Ara ve Ülke Menüsünü Aç (Diplomasi)"
          >
            <Crown className="h-3.5 w-3.5 text-sky-400" />
            <span className="hidden lg:inline">Ülkeler</span>
          </button>
          {nationSearchOpen && (
            <div className="absolute right-0 top-full z-50 mt-1.5 w-64 overflow-hidden rounded-xl border border-sky-400/40 bg-[#081024]/98 p-2 shadow-2xl">
              <input
                type="text"
                autoFocus
                value={nationQuery}
                onChange={(e) => setNationQuery(e.target.value)}
                placeholder="Ülke ara..."
                className="mb-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {Object.values(state.nations)
                  .filter((n) => !n.eliminated && (!nationQuery.trim() || n.name.toLowerCase().includes(nationQuery.trim().toLowerCase())))
                  .slice(0, 25)
                  .map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setNationSearchOpen(false);
                        setNationQuery('');
                        if (onSelectNationSearch) onSelectNationSearch(n.id);
                        else onOpenDiplomacy();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800"
                    >
                      <NationFlag nationId={n.id} color={n.color} name={n.name} size="xs" />
                      <span className="truncate font-semibold">{n.name}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* Unified World Tools Dropdown (Ledger, UN Council, Great Powers, Timelapse, Hotkeys) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setWorldMenuOpen((v) => !v);
              setSaveMenuOpen(false);
              setOffersMenuOpen(false);
              setNationSearchOpen(false);
            }}
            className={`relative flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1.5 font-semibold transition ${
              councilActive
                ? 'border-amber-400 bg-amber-400/20 text-amber-100'
                : 'border-slate-700 bg-slate-900/90 text-slate-200 hover:border-sky-400/50 hover:text-white'
            }`}
            title="Dünya Araçları (Grafikler, BM Konseyi, Büyük Güçler, Timelapse, Kısayollar)"
          >
            <Globe2 className={`h-3.5 w-3.5 ${councilActive ? 'animate-pulse text-amber-300' : 'text-sky-400'}`} />
            <span className="hidden lg:inline">Dünya</span>
            <ChevronDown className="h-3 w-3 opacity-70" />
            {councilActive && (
              <span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-ping rounded-full bg-amber-400" />
            )}
          </button>

          {worldMenuOpen && (
            <div className="absolute right-0 top-10 z-50 w-56 rounded-xl border border-amber-400/35 bg-[#081024]/98 p-1.5 text-xs shadow-2xl">
              {onOpenLedger && (
                <button
                  type="button"
                  onClick={() => {
                    setWorldMenuOpen(false);
                    onOpenLedger();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-emerald-200 hover:bg-slate-800"
                >
                  <BarChart3 className="h-4 w-4 text-emerald-400" />
                  Devlet Defteri & Grafikler
                </button>
              )}
              {onOpenCouncil && (
                <button
                  type="button"
                  onClick={() => {
                    setWorldMenuOpen(false);
                    onOpenCouncil();
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-sky-200 hover:bg-slate-800"
                >
                  <span className="flex items-center gap-2">
                    <Globe2 className="h-4 w-4 text-sky-400" />
                    Küresel Konsey (BM)
                  </span>
                  {councilActive && (
                    <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-slate-950">
                      OYLA
                    </span>
                  )}
                </button>
              )}
              {onOpenGreatPowers && (
                <button
                  type="button"
                  onClick={() => {
                    setWorldMenuOpen(false);
                    onOpenGreatPowers();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-amber-200 hover:bg-slate-800"
                >
                  <Trophy className="h-4 w-4 text-amber-400" />
                  Büyük Güçler (Top 12)
                </button>
              )}
              {onOpenTimelapse && (
                <button
                  type="button"
                  onClick={() => {
                    setWorldMenuOpen(false);
                    onOpenTimelapse();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-sky-100 hover:bg-slate-800"
                >
                  <History className="h-4 w-4 text-sky-300" />
                  Harita Timelapse İzle
                </button>
              )}
              {onOpenHotkeys && (
                <button
                  type="button"
                  onClick={() => {
                    setWorldMenuOpen(false);
                    onOpenHotkeys();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-slate-300 hover:bg-slate-800"
                >
                  <HelpCircle className="h-4 w-4 text-slate-400" />
                  Klavye Kısayolları [H]
                </button>
              )}
            </div>
          )}
        </div>

        {/* Save Menu (Single-player OR Multiplayer Host) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setSaveMenuOpen((v) => !v);
              setOffersMenuOpen(false);
            }}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 font-semibold text-slate-200 transition hover:border-emerald-400/50 hover:text-white"
            title={isMp && !isMpHost ? 'Oda Menüsü' : 'Kampanyayı Kaydet (3 Yuva)'}
          >
            <Save className="h-3.5 w-3.5 text-emerald-400" />
            {isMp && !isMpHost ? 'Menü' : 'Kaydet'}
          </button>
          {saveMenuOpen && (
            <div className="absolute right-0 top-10 z-50 w-60 rounded-xl border border-amber-400/30 bg-[#091226] p-2 shadow-2xl">
              {(!isMp || isMpHost) && (
                <>
                  <div className="mb-1.5 px-2 text-[11px] font-bold uppercase tracking-wider text-amber-300">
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
                          setSaveMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-amber-400/15"
                      >
                        <div>
                          <div className="font-semibold text-white">Yuva {slotId}</div>
                          <div className="text-[10px] text-slate-400">
                            {existing
                              ? `${existing.nationName} • ${existing.year} (T${existing.turn})`
                              : 'Boş Yuva'}
                          </div>
                        </div>
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          Yaz
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
              <div className="mt-1 border-t border-slate-800 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSaveMenuOpen(false);
                    onBackToLobby();
                  }}
                  className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-rose-300 transition hover:bg-rose-500/15"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {isMp ? 'Odadan Ayrıl ve Lobiye Dön' : 'Senaryo Lobisine Dön'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Turn Controls: Single-Player vs Simultaneous Multiplayer! */}
        {isMp ? (
          <div className="flex items-center gap-1.5">
            {mpTurnSecondsLeft !== null && mpTurnSecondsLeft !== undefined && (
              <span
                className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 font-mono text-xs font-bold tabular-nums ${
                  mpTurnSecondsLeft <= 10
                    ? 'border-rose-500/60 bg-rose-500/20 text-rose-200'
                    : 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {mpTurnSecondsLeft}s
              </span>
            )}
            <button
              type="button"
              onClick={onToggleTurnReady}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold shadow transition active:scale-95 ${
                myTurnReady
                  ? 'border border-emerald-400 bg-emerald-500/25 text-emerald-200'
                  : 'bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 hover:brightness-110'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              {myTurnReady ? `HAZIR ✓ (${readyCount}/${connectedPlayers.length})` : `TURA HAZIRIM (${readyCount}/${connectedPlayers.length})`}
            </button>
            {isMpHost && (
              <button
                type="button"
                onClick={onForceNextTurn}
                title="Host: Herkesi beklemeden turu şimdi çöz"
                className="rounded-lg border border-amber-400/40 bg-slate-900 px-2 py-1.5 text-[10px] font-bold text-amber-200 transition hover:bg-amber-400/20"
              >
                Geç
              </button>
            )}
          </div>
        ) : (
          <div className="ml-1 flex shrink-0 items-center gap-1 rounded-xl border border-amber-400/25 bg-slate-950/80 p-0.5 pl-2">
            {/* Compact Date + Turn right inside the Turn Control Cluster */}
            <div className="mr-1 leading-tight">
              <div className="text-[9px] font-bold text-slate-400">Tur {state.turn}</div>
              <div className="font-mono text-[11px] font-bold tabular-nums text-amber-200">
                {monthLabel.slice(0, 3)} {state.year}
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleAutoTurn}
              title={autoTurn ? 'Otomatik Turu Durdur' : 'Otomatik Tur Başlat'}
              className={`flex items-center justify-center rounded-lg border p-1.5 font-semibold transition ${
                autoTurn
                  ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                  : 'border-slate-700 bg-slate-900/90 text-slate-300 hover:border-slate-500'
              }`}
            >
              {autoTurn ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              disabled={Boolean(state.activeEvent)}
              onClick={onNextTurn}
              title={state.activeEvent ? 'Önce aktif Tarihî Olay için karar ver' : 'Sonraki Tura Geç [SPACE]'}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 shadow-[0_0_14px_rgba(251,191,36,0.28)] transition hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <FastForward className="h-3.5 w-3.5 fill-slate-950" />
              {state.activeEvent ? 'OLAY' : 'SONRAKİ TUR'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
