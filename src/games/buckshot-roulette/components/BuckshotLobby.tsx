import React, { useEffect, useState } from 'react';
import { MpChatBox, MpInviteCard, MpPingBadge } from '../../../components/MpRoomTools';
import type { MpChatMessage } from '../../../engine/mpUtils';
import { buckshotAudio } from '../audio';
import { ALL_ITEM_IDS, BUCKSHOT_ACHIEVEMENTS, ITEMS } from '../data';
import type {
  BuckshotRoomListing,
  BuckshotRoomState,
  BuckshotSaveData,
} from '../types';
import { AtmosphereOverlay } from './AtmosphereOverlay';
import { ItemVectorIcon } from './ItemVectorIcon';

interface BuckshotLobbyProps {
  save: BuckshotSaveData;
  autoOpenLan?: boolean;
  mpConnected: boolean;
  mpLocalHost: string;
  mpRooms: BuckshotRoomListing[];
  mpRoom: BuckshotRoomState | null;
  mpPlayerId: string;
  mpIsSpectator?: boolean;
  mpPingMs: number | null;
  mpError: string | null;
  mpChat: MpChatMessage[];
  onUpdateName: (name: string) => void;
  onStartSolo: (mode: 'classic' | 'double_or_nothing') => void;
  onSetHostIp: (hostIp: string) => void;
  onRefreshRooms: () => void;
  onCreateRoom: (opts: {
    roundsMode: 'bo3' | 'single';
    maxPlayers: 2 | 3 | 4;
    turnTimerSec: number;
    password?: string;
  }) => void;
  onJoinRoom: (
    code: string,
    host?: string,
    opts?: { password?: string; spectator?: boolean },
  ) => void;
  onLeaveRoom: () => void;
  onUpdateRoomSettings: (patch: {
    roundsMode?: 'bo3' | 'single';
    maxPlayers?: 2 | 3 | 4;
    turnTimerSec?: number;
    password?: string;
  }) => void;
  onKickPlayer: (targetId: string) => void;
  onSendChat: (text: string) => void;
  onSendEmote: (emote: string) => void;
  onStartMpMatch: () => void;
  onBackToPortal?: () => void;
}

export const BuckshotLobby: React.FC<BuckshotLobbyProps> = ({
  save,
  autoOpenLan = false,
  mpConnected,
  mpLocalHost,
  mpRooms,
  mpRoom,
  mpPlayerId,
  mpIsSpectator = false,
  mpPingMs,
  mpError,
  mpChat,
  onUpdateName,
  onStartSolo,
  onSetHostIp,
  onRefreshRooms,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onUpdateRoomSettings,
  onKickPlayer,
  onSendChat,
  onSendEmote,
  onStartMpMatch,
  onBackToPortal,
}) => {
  const [modal, setModal] = useState<'none' | 'lan' | 'items' | 'records'>(
    mpRoom || autoOpenLan ? 'lan' : 'none',
  );
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [joinPasswordInput, setJoinPasswordInput] = useState('');
  const [hostIpInput, setHostIpInput] = useState('');
  const [selectedRoundsMode, setSelectedRoundsMode] = useState<'bo3' | 'single'>('bo3');
  const [selectedMaxPlayers, setSelectedMaxPlayers] = useState<2 | 3 | 4>(2);
  const [selectedTurnTimer, setSelectedTurnTimer] = useState<number>(25);
  const [createPassword, setCreatePassword] = useState('');

  useEffect(() => {
    if (autoOpenLan) setModal('lan');
  }, [autoOpenLan]);

  const isRoomHost = mpRoom && mpRoom.hostId === mpPlayerId;
  const lanOpen = modal === 'lan' || Boolean(mpRoom);

  return (
    <div className="relative w-full h-full min-h-[640px] bg-black text-stone-100 overflow-hidden flex flex-col justify-between select-none">
      {/* Fullscreen Underground Club Backroom / Bathroom Backdrop */}
      <img
        src="/assets/buckshot/lobby_bg.jpg"
        alt="Yeraltı Kulübü Arka Odası"
        draggable={false}
        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center brightness-[0.86] contrast-[1.08]"
      />

      {/* PS1/CRT Dust, Scanlines & Vignette */}
      <AtmosphereOverlay showDust revivePhase="none" />

      {/* ================= MINIMAL FLOATING TOP CORNERS ================= */}
      <header className="relative z-30 flex items-start justify-between px-4 sm:px-7 pt-4">
        <div>
          <div className="inline-block px-2 py-0.5 rounded-sm bg-black/75 border border-red-700/60 font-mono text-[9px] font-black tracking-[0.25em] text-red-300 uppercase">
            12 KALİBRE YERALTI RULETİ • v2.0
          </div>
          <h1 className="mt-1 font-mono text-2xl sm:text-4xl font-black tracking-tight text-stone-100 drop-shadow-[0_6px_18px_rgba(0,0,0,0.95)]">
            BUCKSHOT: <span className="text-red-500">ÖLÜM MASASI</span>
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden sm:block px-3 py-1.5 rounded bg-black/75 border border-stone-800 backdrop-blur-sm text-right font-mono">
            <div className="text-[9px] text-stone-400 tracking-widest uppercase">
              REKOR NAKİT ÇIKIŞI
            </div>
            <div className="text-sm font-black text-emerald-400">
              ${save.bestCashOut.toLocaleString('tr-TR')}
            </div>
          </div>
          {onBackToPortal && (
            <button
              type="button"
              onClick={onBackToPortal}
              className="px-3 py-2 rounded bg-black/75 hover:bg-stone-900 border border-stone-700 font-mono text-[11px] font-bold tracking-wider text-stone-300"
            >
              ← SUN GAMES
            </button>
          )}
        </div>
      </header>

      {/* ================= CENTER DIEGETIC COUNTER: WAIVER PAPER + PILL BOTTLE + LAN RADIO ================= */}
      <main className="relative z-20 flex-1 flex items-center justify-center px-4 sm:px-8 py-4">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 items-center gap-5">
          {/* LEFT/CENTER: Physical Stained Paper Liability Waiver (General Release of Liability!) */}
          <div className="lg:col-span-7 flex justify-center">
            <div
              className="relative w-full max-w-lg rounded-sm bg-gradient-to-br from-[#e7dec8] via-[#d7ccb2] to-[#c2b596] text-stone-900 p-5 sm:p-6 shadow-[0_28px_70px_rgba(0,0,0,0.95)] border border-[#9c8f73]"
              style={{ transform: 'rotate(-1.2deg)' }}
            >
              {/* Coffee/oil stain & paper grain */}
              <div className="pointer-events-none absolute top-3 right-5 w-16 h-16 rounded-full border-4 border-amber-900/15 blur-[1px]" />
              <div className="pointer-events-none absolute bottom-10 left-4 w-24 h-24 rounded-full bg-amber-950/[0.06] blur-md" />

              {/* Red Industrial Stamp */}
              <div className="flex items-start justify-between gap-2 border-b-2 border-stone-800/70 pb-2.5">
                <div className="font-mono">
                  <div className="text-[10px] font-black tracking-[0.25em] text-stone-700 uppercase">
                    FORM 12-G • ARKA KAPI GİRİŞ BELGESİ
                  </div>
                  <h2 className="text-lg sm:text-xl font-black tracking-tight text-stone-950 uppercase">
                    GENEL SORUMLULUK FERAGATNAMESİ
                  </h2>
                </div>
                <span className="shrink-0 px-2 py-1 border-2 border-red-800/80 text-red-800 font-mono text-[9px] font-black tracking-widest uppercase rotate-6">
                  ONAYSIZ GİRİLMEZ
                </span>
              </div>

              <p className="mt-3 font-mono text-[11px] sm:text-xs leading-relaxed text-stone-800">
                Aşağıda imzası bulunan taraf, 12 kalibre pompalı tüfekle oynanan{' '}
                <strong>Klasik 3 Turluk</strong> yeraltı masasına kendi rızasıyla oturduğunu kabul
                eder. Defibrilatör kablo kopması, ani kalp durması veya Kruvpiye kaynaklı hasarlarda
                kulüp sorumlu tutulamaz.
              </p>

              {/* Signature input line directly on paper */}
              <div className="mt-4 pt-3 border-t border-dashed border-stone-700/60">
                <label className="block font-mono text-[10px] font-black tracking-widest text-stone-700 uppercase mb-1">
                  OYUNCU İMZASI (ADINI YAZ):
                </label>
                <div className="flex items-center gap-2 border-b-2 border-stone-900 pb-1">
                  <span className="font-mono text-sm font-black text-red-900">✕</span>
                  <input
                    type="text"
                    maxLength={14}
                    value={save.playerName}
                    onChange={(e) => {
                      buckshotAudio.playPenScratch();
                      onUpdateName(e.target.value.toUpperCase());
                    }}
                    placeholder="İMZALA..."
                    className="w-full bg-transparent font-mono text-lg sm:text-xl font-black tracking-[0.22em] text-stone-950 uppercase focus:outline-none placeholder:text-stone-500/60"
                  />
                </div>
              </div>

              {/* Primary Classic Mode Stamp CTA */}
              <button
                type="button"
                onClick={() => onStartSolo('classic')}
                className="mt-5 w-full py-3 rounded-sm bg-gradient-to-b from-red-800 to-red-950 hover:from-red-700 hover:to-red-900 border-2 border-stone-950 text-amber-100 font-mono text-xs sm:text-sm font-black tracking-[0.2em] uppercase shadow-[0_8px_20px_rgba(0,0,0,0.5)] transition-transform active:scale-[0.98]"
              >
                🔫 İMZALA VE KLASİK MASAYA OTUR →
              </button>
            </div>
          </div>

          {/* RIGHT: Physical Countertop Objects — Double or Nothing Pill Bottle & 1v1 LAN Radio */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* Object 1: Yellow Pill Bottle — Double or Nothing */}
            <button
              type="button"
              onClick={() => onStartSolo('double_or_nothing')}
              className="group relative text-left rounded-lg bg-[#12100d]/90 hover:bg-[#1a150f]/95 border-2 border-amber-700/60 hover:border-amber-400 p-4 shadow-[0_18px_40px_rgba(0,0,0,0.9)] transition-all hover:-translate-y-1 backdrop-blur-sm"
            >
              <div className="flex items-center gap-4">
                {/* Physical Pill Bottle Graphic */}
                <div className="shrink-0 w-14 h-16 rounded-md bg-gradient-to-b from-amber-500/20 to-amber-950/60 border border-amber-500/50 flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform">
                  <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none">
                    <rect x="20" y="8" width="24" height="8" rx="2" fill="#e7e5e4" />
                    <rect x="16" y="16" width="32" height="40" rx="5" fill="#b45309" stroke="#fbbf24" strokeWidth="2.2" />
                    <rect x="16" y="25" width="32" height="17" fill="#fef3c7" />
                    <text x="32" y="37" textAnchor="middle" fill="#991b1b" fontSize="10" fontWeight="900" fontFamily="monospace">
                      2X $
                    </text>
                  </svg>
                </div>
                <div className="font-mono min-w-0">
                  <div className="text-[10px] font-black tracking-[0.2em] text-amber-400 uppercase">
                    💊 ŞÜPHELİ HAP ŞİŞESİ
                  </div>
                  <div className="text-base sm:text-lg font-black text-amber-100">
                    YA HEP YA HİÇ
                  </div>
                  <p className="mt-0.5 text-[11px] text-stone-400 leading-snug">
                    Sonsuz 3 turluk setler: $70.000&apos;ı alıp çekil ya da 2&apos;ye katla!
                  </p>
                </div>
              </div>
            </button>

            {/* Object 2: Industrial LAN Radio — 1v1 Multiplayer */}
            <button
              type="button"
              onClick={() => {
                setModal('lan');
                onRefreshRooms();
              }}
              className="group relative text-left rounded-lg bg-[#0d1216]/90 hover:bg-[#111920]/95 border-2 border-sky-700/60 hover:border-sky-400 p-4 shadow-[0_18px_40px_rgba(0,0,0,0.9)] transition-all hover:-translate-y-1 backdrop-blur-sm"
            >
              <div className="flex items-center gap-4">
                {/* Physical Industrial Radio Graphic */}
                <div className="shrink-0 w-14 h-16 rounded-md bg-gradient-to-b from-sky-500/20 to-slate-950/80 border border-sky-500/50 flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform">
                  <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none">
                    <line x1="44" y1="6" x2="44" y2="18" stroke="#94a3b8" strokeWidth="3.5" strokeLinecap="round" />
                    <rect x="16" y="16" width="32" height="40" rx="5" fill="#1e293b" stroke="#38bdf8" strokeWidth="2.2" />
                    <rect x="21" y="22" width="22" height="11" rx="2" fill="#082f49" stroke="#7dd3fc" strokeWidth="1.5" />
                    <circle cx="26" cy="27" r="2.2" fill={mpConnected ? '#34d399' : '#ef4444'} />
                    <line x1="22" y1="41" x2="42" y2="41" stroke="#64748b" strokeWidth="2.5" />
                    <line x1="22" y1="47" x2="42" y2="47" stroke="#64748b" strokeWidth="2.5" />
                  </svg>
                </div>
                <div className="font-mono min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black tracking-[0.2em] text-sky-400 uppercase">
                      📻 YEREL AĞ TELSİZİ
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-black/80 border border-sky-700/60 text-[9px] font-bold text-emerald-300">
                      {mpRooms.length} AÇIK MASA
                    </span>
                  </div>
                  <div className="text-base sm:text-lg font-black text-sky-100">
                    2–4 KİŞİ LAN MASASI
                  </div>
                  <p className="mt-0.5 text-[11px] text-stone-400 leading-snug">
                    1v1 veya 3–4 kişilik ölüm masası, seyirci modu, QR davet ve blöf sohbeti!
                  </p>
                </div>
              </div>
            </button>
          </div>
        </div>
      </main>

      {/* ================= MINIMAL BOTTOM UTILITY STRIP (ITEMS GUIDE & RECORDS MODALS) ================= */}
      <footer className="relative z-30 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-7 pb-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setModal('items')}
            className="px-3.5 py-1.5 rounded bg-black/75 hover:bg-stone-900 border border-stone-700/90 font-mono text-[11px] font-bold tracking-wider text-amber-200 backdrop-blur-sm"
          >
            🧰 9 EŞYA REHBERİ
          </button>
          <button
            type="button"
            onClick={() => setModal('records')}
            className="px-3.5 py-1.5 rounded bg-black/75 hover:bg-stone-900 border border-stone-700/90 font-mono text-[11px] font-bold tracking-wider text-stone-200 backdrop-blur-sm"
          >
            🏆 REKORLAR ({save.unlockedAchievements.length}/{BUCKSHOT_ACHIEVEMENTS.length})
          </button>
        </div>

        <div className="font-mono text-[10px] text-stone-400 bg-black/65 px-3 py-1 rounded border border-stone-800/80">
          Klasik Zafer: <strong className="text-amber-300">{save.classicWins}</strong> • Dolu
          İsabet: <strong className="text-red-400">{save.totalLiveHits}</strong>
        </div>
      </footer>

      {/* ================= MODAL 1: 1V1 LAN MULTIPLAYER RADIO TERMINAL ================= */}
      {lanOpen && (
        <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#0b0e11] border-2 border-sky-700/80 p-5 shadow-[0_0_80px_rgba(14,165,233,0.2)]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2.5 font-mono">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    mpConnected ? 'bg-emerald-400 animate-pulse' : 'bg-red-500'
                  }`}
                />
                <span className="text-sm font-black text-sky-300 tracking-wider uppercase">
                  📻 2–4 KİŞİ LAN ÖLÜM MASASI TELSİZİ
                </span>
                {mpLocalHost && (
                  <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-700 text-[11px] text-stone-300">
                    IP: <strong className="text-amber-300">{mpLocalHost}</strong>
                  </span>
                )}
                <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />
              </div>

              <div className="flex items-center gap-2">
                {!mpRoom && (
                  <button
                    type="button"
                    onClick={onRefreshRooms}
                    className="px-2.5 py-1 rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 font-mono text-[11px] text-stone-300"
                  >
                    🔄 YENİLE
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (mpRoom) onLeaveRoom();
                    setModal('none');
                  }}
                  className="px-2.5 py-1 rounded bg-stone-900 hover:bg-red-950 border border-stone-700 font-mono text-xs text-stone-300"
                >
                  ✕ KAPAT
                </button>
              </div>
            </div>

            {mpError && (
              <div className="mt-3 px-4 py-2 rounded bg-red-950/85 border border-red-500/70 font-mono text-xs font-bold text-red-200">
                ⚠ {mpError}
              </div>
            )}

            {mpRoom ? (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-black/70 border border-stone-800 rounded-lg p-4">
                  <div>
                    <div className="font-mono text-[10px] text-stone-400 uppercase flex items-center gap-2">
                      <span>MASA KODU</span>
                      {mpRoom.hasPassword && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-950 border border-amber-600/60 text-amber-300">
                          🔒 ŞİFRELİ
                        </span>
                      )}
                      {mpIsSpectator && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-950 border border-sky-500/60 text-sky-200">
                          👁️ SEYİRCİ
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-3xl font-black tracking-[0.25em] text-amber-300">
                      {mpRoom.code}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isRoomHost ? (
                      <>
                        <div className="flex rounded overflow-hidden border border-stone-700 font-mono text-xs">
                          <button
                            type="button"
                            onClick={() => onUpdateRoomSettings({ roundsMode: 'bo3' })}
                            className={`px-2.5 py-1.5 font-bold ${
                              mpRoom.roundsMode === 'bo3'
                                ? 'bg-amber-600 text-black'
                                : 'bg-stone-900 text-stone-400'
                            }`}
                          >
                            3 Tur
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateRoomSettings({ roundsMode: 'single' })}
                            className={`px-2.5 py-1.5 font-bold ${
                              mpRoom.roundsMode === 'single'
                                ? 'bg-amber-600 text-black'
                                : 'bg-stone-900 text-stone-400'
                            }`}
                          >
                            Tek Tur
                          </button>
                        </div>

                        <div className="flex rounded overflow-hidden border border-stone-700 font-mono text-xs">
                          {([2, 3, 4] as const).map((cnt) => (
                            <button
                              key={cnt}
                              type="button"
                              onClick={() => onUpdateRoomSettings({ maxPlayers: cnt })}
                              className={`px-2 py-1.5 font-bold ${
                                mpRoom.maxPlayers === cnt
                                  ? 'bg-sky-600 text-white'
                                  : 'bg-stone-900 text-stone-400'
                              }`}
                            >
                              {cnt === 2 ? '1v1' : `${cnt}P`}
                            </button>
                          ))}
                        </div>

                        <div className="flex rounded overflow-hidden border border-stone-700 font-mono text-xs">
                          {[0, 20, 30].map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => onUpdateRoomSettings({ turnTimerSec: sec })}
                              className={`px-2 py-1.5 font-bold ${
                                mpRoom.turnTimerSec === sec
                                  ? 'bg-emerald-600 text-black'
                                  : 'bg-stone-900 text-stone-400'
                              }`}
                            >
                              {sec === 0 ? '∞' : `${sec}s`}
                            </button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <span className="px-3 py-1.5 rounded bg-stone-900 border border-stone-700 font-mono text-xs text-amber-300">
                        {mpRoom.roundsMode === 'bo3' ? '3 Tur' : 'Tek Tur'} • {mpRoom.maxPlayers}{' '}
                        Kişi • {mpRoom.turnTimerSec ? `${mpRoom.turnTimerSec}s Tur` : 'Süresiz'}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={onLeaveRoom}
                      className="px-3 py-1.5 rounded bg-red-950 hover:bg-red-900 border border-red-700 font-mono text-xs font-bold text-red-200"
                    >
                      MASADAN KALK
                    </button>
                  </div>
                </div>

                <MpInviteCard
                  gameId="buckshot-roulette"
                  code={mpRoom.code}
                  host={mpLocalHost}
                  hasPassword={mpRoom.hasPassword}
                  spectatorCount={mpRoom.spectatorCount}
                />

                <div
                  className={`grid grid-cols-1 gap-3 ${
                    (mpRoom.maxPlayers ?? 2) > 2 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2'
                  }`}
                >
                  {Array.from({ length: mpRoom.maxPlayers ?? 2 }, (_, seatNum) => {
                    const p = mpRoom.players.find((pl) => pl.seat === seatNum);
                    return (
                      <div
                        key={seatNum}
                        className={`rounded-lg border-2 p-3.5 font-mono ${
                          p
                            ? p.connected === false
                              ? 'bg-stone-900/70 border-amber-500/60'
                              : 'bg-stone-900/90 border-emerald-600/60'
                            : 'bg-black/50 border-dashed border-stone-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px] text-stone-400 uppercase">
                          <span>
                            KOLTUK {seatNum + 1} {seatNum === 0 ? '(KURUCU)' : '(OYUNCU)'}
                          </span>
                          {isRoomHost && p && p.id !== mpPlayerId && (
                            <button
                              type="button"
                              onClick={() => onKickPlayer(p.id)}
                              className="px-1.5 py-0.5 rounded bg-red-950/90 hover:bg-red-800 border border-red-700/70 text-[9px] font-black text-red-200"
                              title="Oyuncuyu masadan at"
                            >
                              ✕ AT
                            </button>
                          )}
                        </div>
                        <div className="mt-1 text-base font-black text-white truncate">
                          {p ? p.name : 'Oyuncu bekleniyor...'}
                        </div>
                        {p && (
                          <div className="mt-1 flex items-center justify-between text-[11px]">
                            <span
                              className={
                                p.connected === false
                                  ? 'text-amber-300 font-bold'
                                  : 'text-emerald-400 font-bold'
                              }
                            >
                              {p.connected === false ? '⏳ BAĞLANIYOR' : '● HAZIR'}
                            </span>
                            {(p.wins ?? 0) > 0 && (
                              <span className="text-amber-300 font-black">🏆 {p.wins}</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <MpChatBox
                  messages={mpChat}
                  onSend={onSendChat}
                  onEmote={onSendEmote}
                  quickEmotes={['Hazırım! 👍', 'Masaya otur 🔫', '4 kişi yapalım 🔥', 'Başlat! ⚡']}
                  compact
                  title="Masa Sohbeti"
                />

                <div className="flex justify-end">
                  {isRoomHost ? (
                    <button
                      type="button"
                      disabled={mpRoom.players.length < 2}
                      onClick={onStartMpMatch}
                      className={`px-6 py-3 rounded-lg font-mono text-xs sm:text-sm font-black tracking-wider uppercase ${
                        mpRoom.players.length >= 2
                          ? 'bg-red-700 hover:bg-red-600 border border-red-400 text-white cursor-pointer'
                          : 'bg-stone-900 border border-stone-800 text-stone-600 cursor-not-allowed'
                      }`}
                    >
                      {mpRoom.players.length >= 2
                        ? `🔫 POMPALIYI DOLDUR VE BAŞLAT (${mpRoom.players.length} KİŞİ)`
                        : 'EN AZ 2 OYUNCU BEKLENİYOR...'}
                    </button>
                  ) : (
                    <span className="font-mono text-xs text-amber-300 animate-pulse">
                      {mpIsSpectator
                        ? 'Seyirci olarak masaya katıldın — maç başlayınca canlı izleyeceksin...'
                        : 'Kurucunun düelloyu başlatması bekleniyor...'}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7">
                  <div className="font-mono text-xs font-bold text-stone-300 mb-2">
                    📡 AĞDAKİ AÇIK MASALAR ({mpRooms.length})
                  </div>
                  {mpRooms.length === 0 ? (
                    <div className="rounded-lg bg-black/60 border border-stone-800 p-6 text-center font-mono text-xs text-stone-500">
                      Şu an açık masa yok. Sağdan yeni masa kurabilir veya Kurucu IP/Tünel adresi
                      girebilirsin.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {mpRooms.map((r) => (
                        <div
                          key={`${r.hostIp}:${r.port}:${r.code}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-900/90 border border-stone-700 px-3.5 py-2.5 font-mono"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-black text-amber-300">{r.code}</span>
                              {r.hasPassword && <span title="Şifreli masa">🔒</span>}
                              <span className="text-xs font-bold text-white">{r.hostName}</span>
                              <span className="px-1.5 py-0.5 rounded bg-black/60 text-[10px] text-sky-300">
                                {r.label}
                              </span>
                            </div>
                            <div className="text-[10px] text-stone-400 mt-0.5">
                              {r.hostIp}:{r.port} • {r.playerCount}/{r.maxPlayers} Oyuncu
                              {(r.spectatorCount ?? 0) > 0 ? ` • 👁️ ${r.spectatorCount}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onJoinRoom(r.code, `${r.hostIp}:${r.port}`, {
                                  password: joinPasswordInput,
                                  spectator: true,
                                })
                              }
                              className="px-2.5 py-1.5 rounded bg-stone-800 hover:bg-stone-700 border border-stone-600 text-[11px] font-bold text-sky-200"
                              title="Masayı canlı izle"
                            >
                              👁️ İZLE
                            </button>
                            <button
                              type="button"
                              disabled={r.inGame || r.playerCount >= r.maxPlayers}
                              onClick={() =>
                                onJoinRoom(r.code, `${r.hostIp}:${r.port}`, {
                                  password: joinPasswordInput,
                                })
                              }
                              className={`px-3.5 py-1.5 rounded text-xs font-black ${
                                r.inGame || r.playerCount >= r.maxPlayers
                                  ? 'bg-stone-800 text-stone-500 cursor-not-allowed'
                                  : 'bg-sky-600 hover:bg-sky-500 text-white'
                              }`}
                            >
                              {r.inGame ? 'MAÇTA' : r.playerCount >= r.maxPlayers ? 'DOLU' : 'OTUR →'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 space-y-3.5">
                  <div className="rounded-lg bg-stone-900/85 border border-stone-700 p-3.5 font-mono space-y-2.5">
                    <div className="text-xs font-black text-amber-300">
                      ➕ YENİ ÖLÜM MASASI KUR
                    </div>
                    <div className="flex gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setSelectedRoundsMode('bo3')}
                        className={`flex-1 py-1.5 rounded border font-bold ${
                          selectedRoundsMode === 'bo3'
                            ? 'bg-amber-600 text-black border-amber-300'
                            : 'bg-black/60 text-stone-400 border-stone-700'
                        }`}
                      >
                        3 Tur (Bo3)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedRoundsMode('single')}
                        className={`flex-1 py-1.5 rounded border font-bold ${
                          selectedRoundsMode === 'single'
                            ? 'bg-amber-600 text-black border-amber-300'
                            : 'bg-black/60 text-stone-400 border-stone-700'
                        }`}
                      >
                        Tek Tur
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                      {([2, 3, 4] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setSelectedMaxPlayers(cnt)}
                          className={`py-1.5 rounded border font-bold ${
                            selectedMaxPlayers === cnt
                              ? 'bg-sky-600 text-white border-sky-300'
                              : 'bg-black/60 text-stone-400 border-stone-700'
                          }`}
                        >
                          {cnt === 2 ? '1v1 (2)' : `${cnt} Kişi`}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                      {[
                        { sec: 0, label: 'Süresiz' },
                        { sec: 20, label: '20 sn' },
                        { sec: 30, label: '30 sn' },
                      ].map((opt) => (
                        <button
                          key={opt.sec}
                          type="button"
                          onClick={() => setSelectedTurnTimer(opt.sec)}
                          className={`py-1 rounded border font-bold ${
                            selectedTurnTimer === opt.sec
                              ? 'bg-emerald-600 text-black border-emerald-300'
                              : 'bg-black/60 text-stone-400 border-stone-700'
                          }`}
                        >
                          ⏱ {opt.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="password"
                      maxLength={24}
                      value={createPassword}
                      onChange={(e) => setCreatePassword(e.target.value)}
                      placeholder="Masa Şifresi (isteğe bağlı)"
                      className="w-full px-2.5 py-1.5 rounded bg-black border border-stone-700 text-[11px] text-stone-200 placeholder:text-stone-500"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onCreateRoom({
                          roundsMode: selectedRoundsMode,
                          maxPlayers: selectedMaxPlayers,
                          turnTimerSec: selectedTurnTimer,
                          password: createPassword,
                        })
                      }
                      className="w-full py-2 rounded bg-red-700 hover:bg-red-600 border border-red-400 text-xs font-black text-white"
                    >
                      MASA OLUŞTUR ({selectedMaxPlayers} KİŞİ)
                    </button>
                  </div>

                  <div className="rounded-lg bg-stone-900/85 border border-stone-700 p-3.5 font-mono space-y-2">
                    <div className="text-xs font-black text-sky-300">
                      🔑 KOD / IP / TÜNEL İLE KATIL
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        maxLength={4}
                        value={roomCodeInput}
                        onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                        placeholder="ODA KODU"
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-black border border-stone-700 text-xs font-black tracking-widest text-white uppercase"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          roomCodeInput.trim() &&
                          onJoinRoom(roomCodeInput, hostIpInput.trim() || undefined, {
                            password: joinPasswordInput,
                          })
                        }
                        className="px-3 py-1.5 rounded bg-sky-700 hover:bg-sky-600 text-xs font-black text-white"
                      >
                        KATIL
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          roomCodeInput.trim() &&
                          onJoinRoom(roomCodeInput, hostIpInput.trim() || undefined, {
                            password: joinPasswordInput,
                            spectator: true,
                          })
                        }
                        className="px-2.5 py-1.5 rounded bg-stone-800 hover:bg-stone-700 border border-stone-600 text-xs font-bold text-sky-200"
                        title="Seyirci olarak izle"
                      >
                        👁️
                      </button>
                    </div>
                    <input
                      type="password"
                      maxLength={24}
                      value={joinPasswordInput}
                      onChange={(e) => setJoinPasswordInput(e.target.value)}
                      placeholder="Oda Şifresi (varsa)"
                      className="w-full px-2.5 py-1 rounded bg-black border border-stone-700 text-[11px] text-stone-200 placeholder:text-stone-500"
                    />
                    <div className="flex gap-2 pt-1 border-t border-stone-800">
                      <input
                        type="text"
                        value={hostIpInput}
                        onChange={(e) => setHostIpInput(e.target.value)}
                        placeholder="IP veya Tünel (192.168.x.x:5173 / https://...)"
                        className="flex-1 min-w-0 px-2.5 py-1 rounded bg-black border border-stone-700 text-[11px] text-stone-200"
                      />
                      <button
                        type="button"
                        onClick={() => onSetHostIp(hostIpInput)}
                        className="px-3 py-1 rounded bg-stone-800 hover:bg-stone-700 border border-stone-600 text-[11px] font-bold text-stone-200"
                      >
                        BAĞLAN
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= MODAL 2: 9 ITEMS DOSSIER ================= */}
      {modal === 'items' && !mpRoom && (
        <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[88vh] overflow-y-auto rounded-xl bg-[#0e0c0b] border-2 border-amber-700/70 p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-stone-800 font-mono">
              <span className="text-sm font-black tracking-widest text-amber-300 uppercase">
                🧰 9 TAKTİK EŞYA REHBERİ
              </span>
              <button
                type="button"
                onClick={() => setModal('none')}
                className="px-2.5 py-1 rounded bg-stone-900 border border-stone-700 text-xs text-stone-300"
              >
                ✕ KAPAT
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {ALL_ITEM_IDS.map((id) => {
                const spec = ITEMS[id];
                return (
                  <div
                    key={id}
                    className="rounded-lg bg-stone-950/90 border border-stone-800 p-3 flex items-start gap-3"
                  >
                    <div className="shrink-0 w-11 h-11 rounded bg-stone-900 border border-stone-700 flex items-center justify-center">
                      <ItemVectorIcon itemId={id} className="w-8 h-8" />
                    </div>
                    <div className="font-mono min-w-0">
                      <div className="text-xs font-black text-amber-300">{spec.name}</div>
                      <p className="mt-1 text-[11px] text-stone-300 leading-snug">{spec.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 3: RECORDS & ACHIEVEMENTS ================= */}
      {modal === 'records' && !mpRoom && (
        <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-xl bg-[#0e0c0b] border-2 border-stone-700 p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-stone-800 font-mono">
              <span className="text-sm font-black tracking-widest text-amber-300 uppercase">
                🏆 REKORLAR & BAŞARIMLAR
              </span>
              <button
                type="button"
                onClick={() => setModal('none')}
                className="px-2.5 py-1 rounded bg-stone-900 border border-stone-700 text-xs text-stone-300"
              >
                ✕ KAPAT
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono mb-4">
              <div className="rounded bg-stone-950 border border-stone-800 p-3">
                <div className="text-[10px] text-stone-400">KLASİK ZAFER</div>
                <div className="text-2xl font-black text-amber-300">{save.classicWins}</div>
              </div>
              <div className="rounded bg-stone-950 border border-stone-800 p-3">
                <div className="text-[10px] text-stone-400">REKOR NAKİT</div>
                <div className="text-2xl font-black text-emerald-400">
                  ${save.bestCashOut.toLocaleString('tr-TR')}
                </div>
              </div>
              <div className="rounded bg-stone-950 border border-stone-800 p-3">
                <div className="text-[10px] text-stone-400">DOLU İSABET</div>
                <div className="text-2xl font-black text-red-400">{save.totalLiveHits}</div>
              </div>
              <div className="rounded bg-stone-950 border border-stone-800 p-3">
                <div className="text-[10px] text-stone-400">KENDİNE BOŞ</div>
                <div className="text-2xl font-black text-sky-400">{save.totalSelfBlanks}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {BUCKSHOT_ACHIEVEMENTS.map((ach) => {
                const unlocked = save.unlockedAchievements.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`rounded-lg border p-3 font-mono flex items-center justify-between gap-2 ${
                      unlocked
                        ? 'bg-amber-950/35 border-amber-500/60'
                        : 'bg-stone-950/75 border-stone-800 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-black text-amber-200">
                        {unlocked ? '★ ' : '🔒 '}
                        {ach.name}
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5">{ach.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
