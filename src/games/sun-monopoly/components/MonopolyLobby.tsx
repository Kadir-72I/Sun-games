import React, { useState } from 'react';
import {
  Building2,
  Check,
  Crown,
  Globe,
  Landmark,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { MpChatBox, MpInviteCard, MpPingBadge } from '../../../components/MpRoomTools';
import type { MpChatMessage } from '../../../engine/mpUtils';
import {
  DEFAULT_MONOPOLY_RULES,
  MONOPOLY_ASSET_PORTRAITS,
  MONOPOLY_TOKENS,
  PLAYER_COLORS,
  getTokenPortrait,
} from '../constants';
import type {
  MonopolyRoomListing,
  MonopolyRoomState,
  MonopolyRules,
  MonopolySaveData,
  TokenId,
} from '../types';
import { TokenPreview3D } from './TokenPreview3D';

interface MonopolyLobbyProps {
  save: MonopolySaveData;
  mpConnected: boolean;
  mpLocalHost: string;
  mpRooms: MonopolyRoomListing[];
  mpRoom: MonopolyRoomState | null;
  mpPlayerId: string;
  mpPingMs: number | null;
  mpError: string | null;
  mpChat: MpChatMessage[];
  onUpdateProfile: (patch: { playerName?: string; token?: TokenId; color?: string }) => void;
  onStartSolo: (rules: MonopolyRules, totalPlayers: number) => void;
  onResumeSaved: () => void;
  onRefreshRooms: () => void;
  onCreateRoom: (rules: MonopolyRules, maxPlayers: number, password: string) => void;
  onJoinRoom: (code: string, password?: string, spectator?: boolean) => void;
  onLeaveRoom: () => void;
  onSendChat: (text: string) => void;
  onStartMpMatch: () => void;
}

export const MonopolyLobby: React.FC<MonopolyLobbyProps> = ({
  save,
  mpConnected,
  mpLocalHost,
  mpRooms,
  mpRoom,
  mpPlayerId,
  mpPingMs,
  mpError,
  mpChat,
  onUpdateProfile,
  onStartSolo,
  onResumeSaved,
  onRefreshRooms,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSendChat,
  onStartMpMatch,
}) => {
  const [tab, setTab] = useState<'solo' | 'mp'>(mpRoom ? 'mp' : 'solo');
  const [rules, setRules] = useState<MonopolyRules>(DEFAULT_MONOPOLY_RULES);
  const [totalPlayers, setTotalPlayers] = useState(4);
  const [joinCode, setJoinCode] = useState('');
  const [password, setPassword] = useState('');

  const selectedTokenMeta =
    MONOPOLY_TOKENS.find((t) => t.id === save.token) ?? MONOPOLY_TOKENS[0];

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-y-auto text-[#f8f2e2]"
      style={{
        background:
          'radial-gradient(ellipse 75% 55% at 50% 0%, rgba(16, 78, 52, 0.55) 0%, rgba(6, 22, 15, 0.96) 55%, #030a07 100%)',
      }}
    >
      {/* Subtle gilded top hairline */}
      <div className="pointer-events-none h-[2px] w-full bg-gradient-to-r from-transparent via-amber-400/65 to-transparent" />

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-5 sm:px-6">
        {/* Royal Art Deco Header */}
        <header className="mono-glass flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4">
          <div className="flex items-center gap-3.5">
            <div className="relative flex h-12 w-12 items-center justify-center rounded-xl border border-amber-400/50 bg-gradient-to-br from-amber-500/20 to-emerald-950/80 shadow-inner">
              <img
                src={MONOPOLY_ASSET_PORTRAITS.die}
                alt="Sun Monopoly 3D"
                className="h-10 w-10 object-contain mono-portrait-drop"
              />
            </div>
            <div>
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.28em] text-amber-300/90">
                <Sparkles className="h-3 w-3" /> 3D Royal Edition
              </div>
              <h1 className="mono-serif bg-gradient-to-r from-[#fef3c7] via-[#f5c451] to-[#fde68a] bg-clip-text text-2xl sm:text-3xl font-black tracking-[0.12em] text-transparent">
                SUN MONOPOLY
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Compact Career Stats */}
            <div className="hidden md:flex items-center gap-3 rounded-xl border border-amber-400/20 bg-black/35 px-3.5 py-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-amber-200 font-bold">
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
                {save.wins} Zafer
              </span>
              <span className="h-3.5 w-px bg-amber-400/25" />
              <span className="inline-flex items-center gap-1.5 text-emerald-200 font-bold">
                <Building2 className="h-3.5 w-3.5 text-emerald-400" />
                {save.totalHousesBuilt} Bina
              </span>
            </div>

            {/* Mode Switcher */}
            <div className="flex rounded-xl border border-amber-400/30 bg-black/45 p-1">
              <button
                type="button"
                onClick={() => setTab('solo')}
                className={`rounded-lg px-4 py-1.5 text-xs font-extrabold tracking-wide transition cursor-pointer ${
                  tab === 'solo'
                    ? 'mono-gold-btn'
                    : 'text-amber-100/75 hover:text-amber-100'
                }`}
              >
                Tek Kişilik
              </button>
              <button
                type="button"
                onClick={() => setTab('mp')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-extrabold tracking-wide transition cursor-pointer ${
                  tab === 'mp'
                    ? 'mono-emerald-btn'
                    : 'text-emerald-100/75 hover:text-emerald-100'
                }`}
              >
                <Globe className="h-3.5 w-3.5" /> Çok Oyunculu
              </button>
            </div>
          </div>
        </header>

        {/* Saved Solo Match Resume Banner */}
        {save.savedMatch && save.savedMatch.phase !== 'game_over' && (
          <div className="mono-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl border-emerald-400/45 px-5 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40">
                <img
                  src={getTokenPortrait(save.token)}
                  alt=""
                  className="h-8 w-8 object-contain mono-portrait-drop"
                />
              </div>
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
                  Kayıtlı Maçın Masada Seni Bekliyor
                </div>
                <div className="text-xs text-amber-100/80">
                  Tur {save.savedMatch.roundNumber} •{' '}
                  {save.savedMatch.rules.boardId === 'world'
                    ? 'Dünya Metropolleri'
                    : 'Türkiye Turu'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onResumeSaved}
              className="mono-emerald-btn inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-black tracking-wide cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Maça Devam Et
            </button>
          </div>
        )}

        {/* Main 2-Column Royal Showcase Grid */}
        <div className="grid flex-1 grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT COLUMN (5 cols): Live Spinning 3D Token Pedestal + Portrait Picker */}
          <section className="mono-glass lg:col-span-5 flex flex-col rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-[0.24em] text-amber-300/85">
                Piyon Vitrini
              </span>
              <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                {selectedTokenMeta.label}
              </span>
            </div>

            {/* Live Spinning 3D Token Turntable */}
            <div
              className="relative overflow-hidden rounded-2xl border border-amber-400/30"
              style={{
                background:
                  'radial-gradient(circle at 50% 42%, rgba(234, 179, 8, 0.22) 0%, rgba(10, 40, 28, 0.72) 52%, rgba(3, 12, 9, 0.94) 100%)',
              }}
            >
              <TokenPreview3D token={save.token} color={save.color} />
              <div className="pointer-events-none absolute inset-x-0 bottom-2 text-center">
                <span className="mono-serif text-xs font-bold tracking-[0.2em] text-amber-200/90 uppercase">
                  {save.playerName || 'Başkan'}
                </span>
              </div>
            </div>

            {/* Player Name + Jewel Color Picker */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                <input
                  value={save.playerName}
                  onChange={(e) => onUpdateProfile({ playerName: e.target.value.slice(0, 18) })}
                  placeholder="Oyuncu Adın"
                  aria-label="Oyuncu Adın"
                  className="min-w-0 flex-1 rounded-xl border border-amber-400/30 bg-black/50 px-3.5 py-2 text-sm font-bold text-amber-50 placeholder:text-slate-400 outline-none focus:border-amber-400 transition"
                />
                <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/40 px-2 py-1.5">
                  {PLAYER_COLORS.map((c) => {
                    const active = save.color === c.hex;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        title={c.label}
                        onClick={() => onUpdateProfile({ color: c.hex })}
                        className={`h-6 w-6 rounded-full border-2 transition cursor-pointer ${
                          active ? 'border-white scale-115 shadow-lg' : 'border-black/40 opacity-80 hover:opacity-100'
                        }`}
                        style={{
                          backgroundColor: c.hex,
                          boxShadow: active ? `0 0 12px ${c.hex}` : undefined,
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* 8 Blender Studio Portrait Picker Grid (Zero Emojis!) */}
              <div className="grid grid-cols-4 gap-2">
                {MONOPOLY_TOKENS.map((t) => {
                  const active = save.token === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onUpdateProfile({ token: t.id })}
                      className={`group flex flex-col items-center gap-1 rounded-xl border p-2 transition cursor-pointer ${
                        active
                          ? 'border-amber-400 bg-gradient-to-b from-amber-500/22 to-amber-900/15 shadow-[0_0_18px_rgba(234,179,8,0.22)]'
                          : 'border-white/10 bg-black/35 hover:border-amber-400/40 hover:bg-white/5'
                      }`}
                    >
                      <img
                        src={t.portrait}
                        alt={t.label}
                        className="h-11 w-11 object-contain transition-transform duration-200 group-hover:scale-110 mono-portrait-drop"
                      />
                      <span
                        className={`text-[10px] font-bold leading-tight truncate w-full text-center ${
                          active ? 'text-amber-200' : 'text-slate-300'
                        }`}
                      >
                        {t.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN (7 cols): Solo Match Setup OR Multiplayer Salon */}
          <section className="mono-glass lg:col-span-7 flex flex-col justify-between rounded-2xl p-5 sm:p-6">
            {tab === 'solo' ? (
              <div className="flex h-full flex-col justify-between gap-5">
                <div className="space-y-5">
                  {/* Board Selection */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-[0.24em] text-amber-300/85">
                        3D Oyun Tahtası
                      </span>
                      <span className="text-[11px] text-emerald-300/80 font-semibold">
                        40 Özel Tapu • 17 Blender Modeli
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {(
                        [
                          {
                            id: 'turkey',
                            title: 'Türkiye Turu',
                            badge: 'KLASİK',
                            cities: 'Boğaziçi • Nişantaşı • Kapadokya • Bodrum',
                            img: MONOPOLY_ASSET_PORTRAITS.hotel,
                          },
                          {
                            id: 'world',
                            title: 'Dünya Metropolleri',
                            badge: 'KÜRESEL',
                            cities: 'New York • Tokyo • Paris • Londra • Dubai',
                            img: MONOPOLY_ASSET_PORTRAITS.house,
                          },
                        ] as const
                      ).map((b) => {
                        const active = rules.boardId === b.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setRules((r) => ({ ...r, boardId: b.id }))}
                            className={`relative flex items-center gap-3 overflow-hidden rounded-2xl border p-4 text-left transition cursor-pointer ${
                              active
                                ? 'border-amber-400 bg-gradient-to-br from-amber-500/20 via-emerald-950/60 to-black/70 shadow-[0_0_24px_rgba(234,179,8,0.18)]'
                                : 'border-white/10 bg-black/35 hover:border-amber-400/40'
                            }`}
                          >
                            <img
                              src={b.img}
                              alt=""
                              className="h-14 w-14 shrink-0 object-contain mono-portrait-drop"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black tracking-widest text-amber-300">
                                  {b.badge}
                                </span>
                                {active && <Check className="h-3.5 w-3.5 text-amber-300" />}
                              </div>
                              <div className="mono-serif mt-1 text-base font-black text-amber-50">
                                {b.title}
                              </div>
                              <div className="mt-0.5 text-[11px] text-emerald-200/75 line-clamp-2">
                                {b.cities}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Player Count Pill Selector */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-[0.24em] text-amber-300/85">
                        Masa Kapasitesi
                      </span>
                      <span className="text-xs font-bold text-amber-200">
                        1 Sen + {totalPlayers - 1} Akıllı Bot
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {[2, 3, 4, 5, 6].map((n) => {
                        const active = totalPlayers === n;
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setTotalPlayers(n)}
                            className={`rounded-xl border py-2.5 text-center transition cursor-pointer ${
                              active
                                ? 'mono-gold-btn font-black'
                                : 'border-white/10 bg-black/35 text-slate-200 hover:border-amber-400/40'
                            }`}
                          >
                            <div className="font-mono text-base font-black leading-none">{n}</div>
                            <div className="mt-0.5 text-[9px] font-bold uppercase opacity-80">
                              Oyuncu
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Royal House Rules Cards */}
                  <div className="space-y-2.5">
                    <span className="text-[10px] font-black uppercase tracking-[0.24em] text-amber-300/85">
                      Masa Kuralları
                    </span>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {(
                        [
                          {
                            key: 'freeParkingPot',
                            title: 'Park Kasası',
                            desc: 'Vergiler orta havuzda birikir',
                          },
                          {
                            key: 'doubleGoSalary',
                            title: 'Çift Maaş',
                            desc: 'Başlangıçta durana ₺400',
                          },
                          {
                            key: 'quickStart',
                            title: 'Hızlı Başla',
                            desc: 'Herkese 2 tapu hediye',
                          },
                        ] as const
                      ).map((opt) => {
                        const enabled = rules[opt.key];
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() =>
                              setRules((r) => ({ ...r, [opt.key]: !r[opt.key] }))
                            }
                            className={`flex flex-col items-start rounded-xl border p-3 text-left transition cursor-pointer ${
                              enabled
                                ? 'border-emerald-400/60 bg-emerald-950/45 text-emerald-100'
                                : 'border-white/10 bg-black/30 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between">
                              <span className="text-xs font-extrabold">{opt.title}</span>
                              <span
                                className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                                  enabled
                                    ? 'border-emerald-300 bg-emerald-400 text-slate-950'
                                    : 'border-white/25 bg-black/40'
                                }`}
                              >
                                {enabled && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                              </span>
                            </div>
                            <span className="mt-1 text-[10px] opacity-75">{opt.desc}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Primary Launch Button */}
                <button
                  type="button"
                  onClick={() => onStartSolo(rules, totalPlayers)}
                  className="mono-gold-btn flex w-full items-center justify-center gap-2.5 rounded-2xl py-4 text-sm sm:text-base font-black tracking-[0.18em] uppercase cursor-pointer"
                >
                  <Play className="h-5 w-5 fill-current" />
                  3D MASAYI BAŞLAT
                </button>
              </div>
            ) : (
              /* MULTIPLAYER SALON */
              <div className="flex h-full flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Landmark className="h-4 w-4 text-amber-400" />
                    <span className="mono-serif text-sm font-black tracking-wider text-amber-200">
                      ÇOK OYUNCULU SALON
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />
                    <button
                      type="button"
                      onClick={onRefreshRooms}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-black/45 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/15 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Yenile
                    </button>
                  </div>
                </div>

                {mpError && (
                  <div className="rounded-xl border border-rose-500/50 bg-rose-950/65 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
                    {mpError}
                  </div>
                )}

                {!mpRoom ? (
                  <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
                    {/* Create Room */}
                    <div className="flex flex-col justify-between rounded-2xl border border-amber-400/25 bg-black/35 p-4 space-y-3">
                      <div className="space-y-3">
                        <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                          Yeni Masa Kur
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(
                            [
                              ['turkey', 'Türkiye'],
                              ['world', 'Dünya'],
                            ] as const
                          ).map(([id, lbl]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setRules((r) => ({ ...r, boardId: id }))}
                              className={`rounded-lg border py-1.5 text-xs font-bold cursor-pointer ${
                                rules.boardId === id
                                  ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                                  : 'border-white/10 bg-black/40 text-slate-300'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/50 px-3 py-2">
                          <Lock className="h-3.5 w-3.5 text-slate-400" />
                          <input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Oda şifresi (opsiyonel)"
                            className="w-full bg-transparent text-xs text-white outline-none"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onCreateRoom(rules, totalPlayers, password)}
                        className="mono-emerald-btn w-full rounded-xl py-2.5 text-xs font-black tracking-wider uppercase cursor-pointer"
                      >
                        Oda Oluştur ({totalPlayers} Kişi)
                      </button>
                    </div>

                    {/* Join Room */}
                    <div className="flex flex-col rounded-2xl border border-emerald-400/25 bg-black/35 p-4 space-y-3">
                      <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
                        Masaya Katıl
                      </div>
                      <div className="flex gap-2">
                        <input
                          value={joinCode}
                          onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                          placeholder="ODA KODU"
                          className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/50 px-3 py-2 font-mono text-xs font-bold tracking-widest text-amber-200 outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          onClick={() => onJoinRoom(joinCode, password, false)}
                          className="mono-gold-btn rounded-xl px-4 py-2 text-xs font-black cursor-pointer"
                        >
                          Katıl
                        </button>
                      </div>
                      <div className="flex-1 space-y-1.5 overflow-y-auto max-h-44">
                        {mpRooms.length === 0 ? (
                          <div className="rounded-xl border border-white/5 bg-black/30 p-4 text-center text-[11px] text-slate-400">
                            Açık yerel oda bulunamadı. Yeni masa kur veya kod gir.
                          </div>
                        ) : (
                          mpRooms.map((r) => (
                            <div
                              key={r.code}
                              className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-mono font-black text-amber-300">{r.code}</span>
                                <span className="mx-1.5 text-slate-500">•</span>
                                <span className="font-semibold">{r.hostName}</span>
                                <span className="ml-1.5 text-[10px] text-slate-400">
                                  ({r.playerCount}/{r.maxPlayers})
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onJoinRoom(r.code, password, false)}
                                className="mono-emerald-btn rounded-lg px-2.5 py-1 text-[10px] font-black cursor-pointer"
                              >
                                Katıl
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="flex flex-col justify-between rounded-2xl border border-emerald-400/35 bg-black/40 p-4 space-y-3">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-base font-black tracking-widest text-amber-300">
                            ODA #{mpRoom.code}
                          </span>
                          <button
                            type="button"
                            onClick={onLeaveRoom}
                            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                          >
                            Ayrıl
                          </button>
                        </div>
                        <MpInviteCard
                          gameId="sun-monopoly"
                          code={mpRoom.code}
                          host={mpLocalHost}
                          hasPassword={mpRoom.hasPassword}
                          spectatorCount={mpRoom.spectatorCount}
                          compact
                        />
                        <div className="space-y-1.5">
                          {mpRoom.players.map((p) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs"
                            >
                              <span className="flex items-center gap-2 font-bold">
                                <span
                                  className="flex h-7 w-7 items-center justify-center rounded-full border-2 bg-black/60 p-0.5"
                                  style={{ borderColor: p.color }}
                                >
                                  <img
                                    src={getTokenPortrait(p.token)}
                                    alt=""
                                    className="h-full w-full object-contain"
                                  />
                                </span>
                                {p.name}
                                {p.id === mpRoom.hostId && (
                                  <Crown className="h-3.5 w-3.5 text-amber-400" />
                                )}
                              </span>
                              <Users className="h-3.5 w-3.5 text-emerald-300/70" />
                            </div>
                          ))}
                        </div>
                      </div>
                      {mpRoom.hostId === mpPlayerId && (
                        <button
                          type="button"
                          onClick={onStartMpMatch}
                          className="mono-gold-btn w-full rounded-xl py-3 text-xs font-black tracking-widest uppercase cursor-pointer"
                        >
                          3D MAÇI BAŞLAT
                        </button>
                      )}
                    </div>
                    <MpChatBox messages={mpChat} onSend={onSendChat} />
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
