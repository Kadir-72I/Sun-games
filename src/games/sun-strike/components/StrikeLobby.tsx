import React, { useState } from 'react';
import {
  Check,
  Globe,
  Play,
  Power,
  RefreshCw,
  Settings,
  Users,
} from 'lucide-react';
import { MpChatBox, MpInviteCard, MpPingBadge } from '../../../components/MpRoomTools';
import type { MpChatMessage } from '../../../engine/mpUtils';
import { getRankForElo, WEAPON_SKINS } from '../skins';
import type {
  BotDifficulty,
  StrikeMode,
  StrikeRoomListing,
  StrikeRoomState,
  StrikeSaveData,
  TeamId,
} from '../types';
import {
  Cs2PremierRatingBadge,
  Cs2WeaponIcon,
  CtCrestIcon,
  OperatorSilhouette,
  TCrestIcon,
} from './Cs2Icons';

interface StrikeLobbyProps {
  save: StrikeSaveData;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  mpConnected: boolean;
  mpPingMs: number | null;
  mpLocalHost: string;
  mpPlayerId: string;
  mpRooms: StrikeRoomListing[];
  mpRoom: StrikeRoomState | null;
  mpChat: MpChatMessage[];
  mpError: string | null;
  onStartSolo: (opts: {
    mode: StrikeMode;
    maxRounds: number;
    botCount: number;
    botDifficulty: BotDifficulty;
    playerTeam: TeamId;
  }) => void;
  onCreateRoom: (opts: {
    mode: StrikeMode;
    maxRounds: number;
    fillBots: boolean;
    botDifficulty: BotDifficulty;
    team: TeamId;
    password: string;
  }) => void;
  onJoinRoom: (code: string, password: string, spectator?: boolean) => void;
  onRefreshRooms: () => void;
  onUpdateMember: (patch: { team?: TeamId; ready?: boolean }) => void;
  onStartMpMatch: () => void;
  onLeaveRoom: () => void;
  onSendChat: (text: string) => void;
  onOpenArsenal: () => void;
  onOpenSettings: () => void;
  onExitToPortal: () => void;
}

type PlayTab = 'competitive' | 'wingman' | 'deathmatch' | 'online';

export const StrikeLobby: React.FC<StrikeLobbyProps> = ({
  save,
  playerName,
  onChangePlayerName,
  mpConnected,
  mpPingMs,
  mpLocalHost,
  mpPlayerId,
  mpRooms,
  mpRoom,
  mpChat,
  mpError,
  onStartSolo,
  onCreateRoom,
  onJoinRoom,
  onRefreshRooms,
  onUpdateMember,
  onStartMpMatch,
  onLeaveRoom,
  onSendChat,
  onOpenArsenal,
  onOpenSettings,
  onExitToPortal,
}) => {
  const [playTab, setPlayTab] = useState<PlayTab>(mpRoom ? 'online' : 'competitive');
  const [mpMode, setMpMode] = useState<StrikeMode>('competitive');
  const [maxRounds, setMaxRounds] = useState<number>(12);
  const [botCount, setBotCount] = useState<number>(10);
  const [fillBots, setFillBots] = useState<boolean>(true);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('medium');
  const [team, setTeam] = useState<TeamId>('ct');
  const [roomPassword, setRoomPassword] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');

  const rank = getRankForElo(save.premierElo);
  const isHost = mpRoom ? mpRoom.hostId === mpPlayerId : false;
  const myMember = mpRoom?.players.find((p) => p.id === mpPlayerId);
  const soloMode: StrikeMode = playTab === 'online' ? mpMode : playTab;

  const selectPlayTab = (t: PlayTab) => {
    setPlayTab(t);
    if (t === 'wingman') setBotCount(4);
    else if (t === 'competitive' || t === 'deathmatch') {
      if (botCount < 6) setBotCount(10);
    } else if (t === 'online') {
      onRefreshRooms();
    }
  };

  const kdRatio = (save.kills / Math.max(1, save.deaths)).toFixed(2);
  const hsPct = Math.round((save.headshots / Math.max(1, save.kills)) * 100);

  return (
    <div className="cs2-font relative flex h-full w-full flex-col overflow-hidden bg-[#0a0f15] text-white select-none">
      {/* ================================================================
          PANORAMIC DUST II CS2 MAIN MENU BACKDROP
      ================================================================ */}
      <div
        className="absolute inset-0 bg-cover bg-center opacity-45 scale-[1.02]"
        style={{ backgroundImage: "url('/covers/sun-strike-2.webp?v=2')" }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#0b1017]/88 via-[#0d131c]/65 to-[#080c12]/94" />

      {/* ================================================================
          1. TOP COUNTER-STRIKE 2 GLOBAL PANORAMA NAVIGATION BAR
      ================================================================ */}
      <header className="cs2-glass relative z-20 flex h-14 items-center justify-between border-b border-white/12 px-5">
        {/* Left: CS2 Home / Logo */}
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center border border-[#e5a94c]/60 bg-[#e5a94c]/15 font-black text-[#f5c774]">
            S2
          </div>
          <div className="leading-none">
            <div className="text-lg font-black tracking-[0.14em] uppercase text-white">
              SUN STRIKE <span className="text-[#e5a94c]">2</span>
            </div>
            <div className="text-[10px] font-semibold tracking-[0.2em] text-slate-400 uppercase">
              COUNTER-STRIKE 2 REPLİKA • DUST II
            </div>
          </div>
        </div>

        {/* Center: Iconic CS2 Top Navigation Tabs (OYNA | ENVANTER | AYARLAR) */}
        <nav className="flex h-full items-stretch gap-1">
          <button
            type="button"
            className="relative flex items-center border-b-2 border-[#4ade80] bg-white/8 px-6 text-base font-extrabold tracking-[0.16em] uppercase text-white"
          >
            OYNA
          </button>
          <button
            type="button"
            onClick={onOpenArsenal}
            className="flex items-center border-b-2 border-transparent px-6 text-base font-bold tracking-[0.16em] uppercase text-slate-300 transition hover:bg-white/6 hover:text-white"
          >
            ENVANTER
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-2 border-b-2 border-transparent px-5 text-base font-bold tracking-[0.16em] uppercase text-slate-300 transition hover:bg-white/6 hover:text-white"
          >
            <Settings className="h-4 w-4" />
            AYARLAR
          </button>
        </nav>

        {/* Right: Portal Exit Power Button */}
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2 border border-white/12 bg-black/40 px-2.5 py-1 text-xs font-bold text-[#f5c774] sm:flex">
            <span>{save.credits.toLocaleString('tr-TR')} KREDİ</span>
          </div>
          <button
            type="button"
            onClick={onExitToPortal}
            title="Sun Games Portalına Dön"
            className="flex h-9 items-center gap-1.5 border border-white/15 bg-white/5 px-3 text-xs font-bold tracking-wider uppercase text-slate-300 transition hover:border-rose-400/50 hover:bg-rose-500/20 hover:text-white"
          >
            <Power className="h-4 w-4" />
            <span className="hidden sm:inline">PORTAL</span>
          </button>
        </div>
      </header>

      {/* ================================================================
          2. MAIN CS2 WORKSPACE (PLAY PANEL LEFT + PLAYER PROFILE SIDEBAR RIGHT)
      ================================================================ */}
      <div className="relative z-10 flex flex-1 overflow-hidden">
        {/* LEFT / CENTER: CS2 PLAY MENU WORKSPACE */}
        <main className="flex flex-1 flex-col overflow-y-auto">
          {/* Authentic CS2 Play Sub-Tab Ribbon */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/45 px-6">
            <div className="flex items-stretch">
              {(
                [
                  ['competitive', 'REKABETÇİ'],
                  ['wingman', 'YOLDAŞ (2v2)'],
                  ['deathmatch', 'ÖLÜM MAÇI'],
                  ['online', 'ÇEVRİMİÇİ / LAN'],
                ] as Array<[PlayTab, string]>
              ).map(([key, label]) => {
                const active = playTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => selectPlayTab(key)}
                    className={`relative flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-extrabold tracking-[0.14em] uppercase transition ${
                      active
                        ? 'border-white bg-white/8 text-white'
                        : 'border-transparent text-slate-400 hover:bg-white/4 hover:text-slate-200'
                    }`}
                  >
                    {key === 'online' && <Globe className="h-3.5 w-3.5 text-[#6ea8e6]" />}
                    {label}
                    {key === 'online' && mpRooms.length > 0 && (
                      <span className="bg-[#4ade80]/20 px-1.5 py-0.2 font-mono text-[10px] text-[#86efac]">
                        {mpRooms.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 py-2">
              <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />
            </div>
          </div>

          {/* PLAY CONTENT AREA */}
          <div className="flex flex-1 flex-col justify-between p-6">
            {playTab !== 'online' ? (
              <>
                <div className="flex flex-col gap-5">
                  {/* Map Section Header */}
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-xl font-black tracking-[0.14em] uppercase text-white">
                        {playTab === 'competitive'
                          ? '5v5 REKABETÇİ — AKTİF GÖREV HARİTASI'
                          : playTab === 'wingman'
                            ? '2v2 YOLDAŞ — A BÖLGESİ TAKTİK MAÇI'
                            : 'ÖLÜM MAÇI — ANINDA DOĞMA & ÜCRETSİZ SİLAHLAR'}
                      </h2>
                      <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                        POLY HAVEN PBR DUST II • GERÇEK CS2 SPRAY &amp; FOLLOW-RECOIL • AKILLI TAKTİK BOTLAR
                      </p>
                    </div>
                  </div>

                  {/* Hero CS2 Active-Duty Map Selection Card (DUST II) */}
                  <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                    <div className="group relative overflow-hidden border-2 border-[#4ade80] bg-[#101822] shadow-[0_12px_40px_rgba(0,0,0,0.65)] xl:col-span-5">
                      <div
                        className="h-52 w-full bg-cover bg-center transition-transform duration-500 group-hover:scale-105"
                        style={{ backgroundImage: "url('/covers/sun-strike-2.webp?v=2')" }}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#090d13] via-[#090d13]/30 to-transparent" />
                      {/* CS2 Selected Green Check Badge */}
                      <div className="absolute top-3 right-3 flex items-center gap-1 bg-[#22c55e] px-2.5 py-0.5 text-xs font-black tracking-wider uppercase text-slate-950 shadow">
                        <Check className="h-3.5 w-3.5 stroke-[3]" /> SEÇİLİ
                      </div>
                      <div className="absolute top-3 left-3 border border-white/25 bg-black/70 px-2 py-0.5 text-[10px] font-bold tracking-[0.18em] uppercase text-slate-200">
                        AKTİF GÖREV GRUBU
                      </div>
                      <div className="absolute right-0 bottom-0 left-0 flex items-end justify-between p-4">
                        <div>
                          <div className="text-3xl leading-none font-black tracking-[0.1em] uppercase text-white">
                            DUST II
                          </div>
                          <div className="mt-1 text-xs font-semibold tracking-wider text-slate-300 uppercase">
                            DE_DUST2 • İMHA GÖREVİ • 31K PBR MİMARİ
                          </div>
                        </div>
                        <div className="text-right font-mono text-xs text-slate-300">
                          <div>A UZUN • CATWALK</div>
                          <div>ORTA KAPI • B TÜNEL</div>
                        </div>
                      </div>
                    </div>

                    {/* Right Match Parameters Panel (CS2 Frosted Modular Cards) */}
                    <div className="cs2-glass flex flex-col justify-between gap-4 border border-white/12 p-5 xl:col-span-7">
                      {/* Team Side Picker */}
                      <div>
                        <div className="mb-2 text-xs font-extrabold tracking-[0.16em] uppercase text-slate-400">
                          BAŞLANGIÇ TARAFI SEÇ
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => setTeam('ct')}
                            className={`flex items-center gap-3 border p-3.5 text-left transition ${
                              team === 'ct'
                                ? 'border-[#6ea8e6] bg-[#6ea8e6]/18 text-white'
                                : 'border-white/12 bg-black/35 text-slate-400 hover:border-white/30 hover:text-slate-200'
                            }`}
                          >
                            <CtCrestIcon className="h-8 w-8 shrink-0 text-[#6ea8e6]" />
                            <div>
                              <div className="text-base font-black tracking-wider uppercase">
                                ANTİ-TERÖRİST
                              </div>
                              <div className="text-xs font-semibold text-slate-400">
                                SAS • M4A1-S / USP-S
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => setTeam('t')}
                            className={`flex items-center gap-3 border p-3.5 text-left transition ${
                              team === 't'
                                ? 'border-[#e5a94c] bg-[#e5a94c]/18 text-white'
                                : 'border-white/12 bg-black/35 text-slate-400 hover:border-white/30 hover:text-slate-200'
                            }`}
                          >
                            <TCrestIcon className="h-8 w-8 shrink-0 text-[#e5a94c]" />
                            <div>
                              <div className="text-base font-black tracking-wider uppercase">
                                TERÖRİST
                              </div>
                              <div className="text-xs font-semibold text-slate-400">
                                PHOENIX • AK-47 / GLOCK-18
                              </div>
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* Bot Difficulty + Match Length */}
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <div className="mb-2 text-xs font-extrabold tracking-[0.16em] uppercase text-slate-400">
                            BOT ZORLUK SEVİYESİ
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                ['easy', 'KOLAY'],
                                ['medium', 'ORTA'],
                                ['hard', 'UZMAN'],
                              ] as Array<[BotDifficulty, string]>
                            ).map(([d, lbl]) => (
                              <button
                                key={d}
                                type="button"
                                onClick={() => setBotDifficulty(d)}
                                className={`border py-2.5 text-xs font-extrabold tracking-wider uppercase transition ${
                                  botDifficulty === d
                                    ? 'border-[#4ade80] bg-[#4ade80]/18 text-[#86efac]'
                                    : 'border-white/12 bg-black/35 text-slate-400 hover:bg-white/6'
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>

                        {playTab !== 'deathmatch' ? (
                          <div>
                            <div className="mb-2 text-xs font-extrabold tracking-[0.16em] uppercase text-slate-400">
                              MAÇ FORMATI
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {[
                                [8, 'HIZLI (8R)'],
                                [12, 'KISA (12R)'],
                                [24, 'MR12 (24R)'],
                              ].map(([r, lbl]) => (
                                <button
                                  key={String(r)}
                                  type="button"
                                  onClick={() => setMaxRounds(Number(r))}
                                  className={`border py-2.5 text-xs font-extrabold tracking-wider uppercase transition ${
                                    maxRounds === Number(r)
                                      ? 'border-white bg-white/15 text-white'
                                      : 'border-white/12 bg-black/35 text-slate-400 hover:bg-white/6'
                                  }`}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="mb-2 text-xs font-extrabold tracking-[0.16em] uppercase text-slate-400">
                              ÖLÜM MAÇI KURALLARI
                            </div>
                            <div className="border border-white/10 bg-black/35 px-3 py-2 text-xs font-semibold text-slate-300">
                              30 Öldürme / 6 Dakika • Tüm silahlar ücretsiz ([B])
                            </div>
                          </div>
                        )}
                      </div>

                      {playTab !== 'deathmatch' && (
                        <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-3">
                          <span className="text-xs font-extrabold tracking-[0.16em] uppercase text-slate-400">
                            TOPLAM OYUNCU ({botCount} KİŞİ — {botCount / 2}v{botCount / 2})
                          </span>
                          <input
                            type="range"
                            min={2}
                            max={playTab === 'wingman' ? 4 : 10}
                            step={2}
                            value={botCount}
                            onChange={(e) => setBotCount(Number(e.target.value))}
                            className="w-44 accent-[#4ade80]"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* BOTTOM ICONIC CS2 GREEN LAUNCH BAR ("BAŞLAT" / GO!) */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/12 pt-4">
                  <div className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                    HARİTA: <span className="text-white">DUST II</span> • MOD:{' '}
                    <span className="text-white">
                      {soloMode === 'competitive'
                        ? 'REKABETÇİ'
                        : soloMode === 'wingman'
                          ? 'YOLDAŞ'
                          : 'ÖLÜM MAÇI'}
                    </span>{' '}
                    • BOTLAR: <span className="text-[#86efac]">{botDifficulty.toUpperCase()}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onStartSolo({
                        mode: soloMode,
                        maxRounds,
                        botCount,
                        botDifficulty,
                        playerTeam: team,
                      })
                    }
                    className="flex min-w-[240px] items-center justify-center gap-3 border border-[#86efac]/60 bg-gradient-to-b from-[#39b54a] to-[#268434] px-10 py-3.5 text-2xl font-black tracking-[0.18em] uppercase text-white shadow-[0_0_28px_rgba(57,181,74,0.42)] transition hover:brightness-110 active:scale-[0.99]"
                  >
                    <Play className="h-5 w-5 fill-current" />
                    BAŞLAT
                  </button>
                </div>
              </>
            ) : mpRoom ? (
              /* ============================================================
                 CS2 ONLINE PARTY / ROOM LOBBY
              ============================================================ */
              <div className="cs2-glass flex flex-col gap-4 border border-white/15 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 pb-3">
                  <div>
                    <div className="text-xl font-black tracking-[0.12em] uppercase text-white">
                      ÇEVRİMİÇİ LÖBİ — KOD:{' '}
                      <span className="font-mono text-[#f5c774]">{mpRoom.code}</span>
                    </div>
                    <div className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                      DE_DUST2 • {mpRoom.settings.mode} •{' '}
                      {mpRoom.settings.fillBots ? 'BOŞ YERLER BOTLA DOLAR' : 'SADECE OYUNCULAR'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onLeaveRoom}
                    className="border border-rose-400/50 bg-rose-500/20 px-4 py-1.5 text-xs font-extrabold tracking-widest uppercase text-rose-200 hover:bg-rose-500/35"
                  >
                    ODADAN AYRIL
                  </button>
                </div>

                <MpInviteCard gameId="sun-strike-2" code={mpRoom.code} host={mpLocalHost} />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(['ct', 't'] as const).map((tKey) => (
                    <div
                      key={tKey}
                      className="border p-3.5"
                      style={{
                        borderColor: tKey === 'ct' ? 'rgba(110,168,230,0.4)' : 'rgba(229,169,76,0.4)',
                        backgroundColor: tKey === 'ct' ? 'rgba(110,168,230,0.08)' : 'rgba(229,169,76,0.08)',
                      }}
                    >
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="flex items-center gap-2 text-sm font-black tracking-wider uppercase">
                          {tKey === 'ct' ? (
                            <CtCrestIcon className="h-4 w-4 text-[#6ea8e6]" />
                          ) : (
                            <TCrestIcon className="h-4 w-4 text-[#e5a94c]" />
                          )}
                          {tKey === 'ct' ? 'CT — SAS' : 'T — PHOENIX'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateMember({ team: tKey })}
                          className="border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-bold tracking-wider uppercase hover:bg-white/20"
                        >
                          KATIL
                        </button>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {mpRoom.players
                          .filter((p) => p.team === tKey)
                          .map((p) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between bg-black/45 px-3 py-1.5 text-sm font-bold"
                            >
                              <span>
                                {p.name}{' '}
                                {p.id === mpRoom.hostId && <span className="text-[#f5c774]">★</span>}
                              </span>
                              <span
                                className={
                                  p.ready
                                    ? 'text-xs font-extrabold tracking-wider text-[#86efac]'
                                    : 'text-xs text-slate-500'
                                }
                              >
                                {p.ready ? 'HAZIR' : 'BEKLİYOR'}
                              </span>
                            </div>
                          ))}
                      </div>
                    </div>
                  ))}
                </div>

                <MpChatBox messages={mpChat} onSend={onSendChat} />

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => onUpdateMember({ ready: !(myMember?.ready ?? false) })}
                    className="flex-1 border border-[#4ade80]/50 bg-[#4ade80]/15 py-3 text-base font-extrabold tracking-[0.14em] uppercase text-[#86efac] transition hover:bg-[#4ade80]/25"
                  >
                    {myMember?.ready ? 'HAZIRLIĞI İPTAL ET' : 'HAZIRIM ✓'}
                  </button>
                  {isHost && (
                    <button
                      type="button"
                      onClick={onStartMpMatch}
                      className="flex-1 border border-[#86efac]/60 bg-gradient-to-b from-[#39b54a] to-[#268434] py-3 text-lg font-black tracking-[0.16em] uppercase text-white shadow-lg transition hover:brightness-110"
                    >
                      MAÇI BAŞLAT ▶
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* ============================================================
                 CS2 SERVER BROWSER / CREATE & JOIN ONLINE ROOMS
              ============================================================ */
              <div className="flex flex-col gap-4">
                {mpError && (
                  <div className="border-l-4 border-rose-500 bg-rose-500/15 px-4 py-2 text-sm font-bold text-rose-200">
                    {mpError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {/* Create Online Room */}
                  <div className="cs2-glass flex flex-col gap-3 border border-white/12 p-5">
                    <div className="border-b border-white/10 pb-2 text-base font-extrabold tracking-[0.14em] uppercase text-[#f5c774]">
                      YENİ ÇEVRİMİÇİ ODA KUR
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['competitive', 'wingman', 'deathmatch'] as StrikeMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setMpMode(m)}
                          className={`border py-2 text-xs font-extrabold tracking-wider uppercase ${
                            mpMode === m
                              ? 'border-white bg-white/15 text-white'
                              : 'border-white/12 bg-black/35 text-slate-400'
                          }`}
                        >
                          {m === 'competitive' ? '5v5' : m === 'wingman' ? '2v2' : 'ÖLÜM MAÇI'}
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                      <input
                        type="checkbox"
                        checked={fillBots}
                        onChange={(e) => setFillBots(e.target.checked)}
                      />
                      Boş slotları akıllı CT/T botlarla doldur
                    </label>
                    <input
                      type="text"
                      value={roomPassword}
                      onChange={(e) => setRoomPassword(e.target.value)}
                      placeholder="Oda Şifresi (İsteğe bağlı)"
                      className="border border-white/15 bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-white/50"
                    />
                    <button
                      type="button"
                      disabled={!mpConnected}
                      onClick={() =>
                        onCreateRoom({
                          mode: mpMode,
                          maxRounds,
                          fillBots,
                          botDifficulty,
                          team,
                          password: roomPassword,
                        })
                      }
                      className="border border-[#86efac]/50 bg-gradient-to-b from-[#39b54a] to-[#268434] py-2.5 text-sm font-black tracking-[0.14em] uppercase text-white hover:brightness-110 disabled:opacity-45"
                    >
                      ODA OLUŞTUR
                    </button>
                  </div>

                  {/* Join by Code */}
                  <div className="cs2-glass flex flex-col gap-3 border border-white/12 p-5">
                    <div className="border-b border-white/10 pb-2 text-base font-extrabold tracking-[0.14em] uppercase text-[#8ec5ff]">
                      ODA KODU İLE KATIL
                    </div>
                    <input
                      type="text"
                      value={joinCode}
                      maxLength={6}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="ODA KODU (ÖRN: A7K2)"
                      className="border border-white/15 bg-black/50 px-3 py-2 font-mono text-base font-bold uppercase text-white outline-none focus:border-[#6ea8e6]"
                    />
                    <input
                      type="text"
                      value={joinPassword}
                      onChange={(e) => setJoinPassword(e.target.value)}
                      placeholder="Şifre (Varsa)"
                      className="border border-white/15 bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-[#6ea8e6]"
                    />
                    <button
                      type="button"
                      disabled={!mpConnected || joinCode.trim().length < 2}
                      onClick={() => onJoinRoom(joinCode, joinPassword)}
                      className="border border-[#6ea8e6]/60 bg-[#6ea8e6]/25 py-2.5 text-sm font-black tracking-[0.14em] uppercase text-[#8ec5ff] hover:bg-[#6ea8e6]/35 disabled:opacity-45"
                    >
                      ODAYA BAĞLAN
                    </button>
                  </div>
                </div>

                {/* Active Server Browser Table */}
                <div className="cs2-glass border border-white/12 p-4">
                  <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
                    <span className="inline-flex items-center gap-2 text-sm font-extrabold tracking-[0.14em] uppercase text-slate-200">
                      <Users className="h-4 w-4 text-[#4ade80]" /> AKTİF SUNUCULAR / ODALAR ({mpRooms.length})
                    </span>
                    <button
                      type="button"
                      onClick={onRefreshRooms}
                      className="inline-flex items-center gap-1.5 border border-white/15 bg-white/8 px-3 py-1 text-xs font-bold tracking-wider uppercase hover:bg-white/15"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> YENİLE
                    </button>
                  </div>
                  {mpRooms.length === 0 ? (
                    <div className="py-6 text-center text-sm text-slate-500">
                      Şu an açık çevrimiçi oda bulunmuyor — yukarıdan yeni oda kurabilirsin.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {mpRooms.map((r) => (
                        <div
                          key={r.code}
                          className="flex flex-wrap items-center justify-between gap-2 border border-white/10 bg-black/45 px-4 py-2 text-sm"
                        >
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-black text-[#f5c774]">{r.code}</span>
                            <span className="font-bold text-white">{r.hostName}</span>
                            <span className="text-xs text-slate-400 uppercase">{r.label}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-xs text-slate-300">
                              {r.playerCount}/{r.maxPlayers}
                            </span>
                            <button
                              type="button"
                              onClick={() => onJoinRoom(r.code, joinPassword)}
                              className="bg-[#39b54a] px-4 py-1 text-xs font-black tracking-wider uppercase text-white hover:brightness-110"
                            >
                              KATIL
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </main>

        {/* ================================================================
            3. RIGHT-HAND AUTHENTIC CS2 PROFILE & PREMIER RATING SIDEBAR
        ================================================================ */}
        <aside className="cs2-glass hidden w-80 shrink-0 flex-col justify-between border-l border-white/12 p-5 lg:flex">
          <div className="flex flex-col gap-4">
            {/* Player Identity Card */}
            <div className="border-b border-white/12 pb-4">
              <div className="flex items-center gap-3">
                <div
                  className="flex h-14 w-14 shrink-0 items-center justify-center border-2 bg-black/50"
                  style={{ borderColor: team === 'ct' ? '#6ea8e6' : '#e5a94c' }}
                >
                  <OperatorSilhouette
                    team={team}
                    className={`h-11 w-11 ${team === 'ct' ? 'text-[#8ec5ff]' : 'text-[#f5c774]'}`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <label className="block text-[10px] font-bold tracking-[0.18em] text-slate-400 uppercase">
                    OPERATÖR PROFİLİ
                  </label>
                  <input
                    type="text"
                    value={playerName}
                    maxLength={18}
                    onChange={(e) => onChangePlayerName(e.target.value)}
                    className="mt-0.5 w-full border-b border-white/20 bg-transparent pb-0.5 text-lg font-black tracking-wide text-white outline-none focus:border-[#4ade80]"
                  />
                </div>
              </div>

              {/* Authentic Slanted CS2 Premier Rating Ribbon */}
              <div className="mt-4 flex items-center justify-between border border-white/10 bg-black/40 p-3">
                <div>
                  <div className="text-[10px] font-bold tracking-[0.18em] text-slate-400 uppercase">
                    CS PREMIER DERECE
                  </div>
                  <div className="text-sm font-black tracking-wider uppercase" style={{ color: rank.color }}>
                    {rank.name}
                  </div>
                </div>
                <Cs2PremierRatingBadge elo={save.premierElo} />
              </div>
            </div>

            {/* Career Telemetry Strip */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="border border-white/10 bg-black/35 py-2">
                <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">K/D</div>
                <div className="font-mono text-lg font-black text-white">{kdRatio}</div>
              </div>
              <div className="border border-white/10 bg-black/35 py-2">
                <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">KAFA %</div>
                <div className="font-mono text-lg font-black text-rose-400">%{hsPct}</div>
              </div>
              <div className="border border-white/10 bg-black/35 py-2">
                <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">ZAFER</div>
                <div className="font-mono text-lg font-black text-[#86efac]">{save.matchesWon}</div>
              </div>
            </div>

            {/* Equipped Loadout Skin Preview (Click to open CS2 Inventory!) */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-extrabold tracking-[0.16em] text-slate-400 uppercase">
                  KUŞANILAN YÜKLEME
                </span>
                <button
                  type="button"
                  onClick={onOpenArsenal}
                  className="text-[11px] font-bold tracking-wider text-[#6ea8e6] uppercase hover:underline"
                >
                  DÜZENLE →
                </button>
              </div>
              <div className="flex flex-col gap-1.5">
                {(['ak47', 'm4a1s', 'knife'] as const).map((wid) => {
                  const sid = save.equippedSkins[wid] ?? 'default';
                  const sk = WEAPON_SKINS[sid] ?? WEAPON_SKINS.default;
                  return (
                    <button
                      key={wid}
                      type="button"
                      onClick={onOpenArsenal}
                      className="flex items-center justify-between border border-white/10 bg-black/45 px-3 py-2 text-left transition hover:border-white/30"
                      style={{ borderLeft: `3px solid ${sk.rarityColor}` }}
                    >
                      <div className="flex items-center gap-2.5">
                        <Cs2WeaponIcon id={wid} className="h-4 w-12 text-white/90" />
                        <div>
                          <div className="text-xs font-extrabold tracking-wider uppercase text-white">
                            {wid === 'ak47' ? 'AK-47' : wid === 'm4a1s' ? 'M4A1-S' : 'KARAMBIT'}
                          </div>
                          <div className="text-[10px] font-semibold" style={{ color: sk.rarityColor }}>
                            {sk.name}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bottom Server Info */}
          <div className="border-t border-white/12 pt-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            <div className="flex items-center justify-between">
              <span>SUNUCU BÖLGESİ</span>
              <span className="text-[#86efac]">FRANKFURT • EU</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
