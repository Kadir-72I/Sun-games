import React, { useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Crosshair,
  Globe,
  Palette,
  Play,
  RefreshCw,
  Shield,
  Sliders,
  Swords,
  Users,
} from 'lucide-react';
import { MpChatBox, MpInviteCard, MpPingBadge } from '../../../components/MpRoomTools';
import type { MpChatMessage } from '../../../engine/mpUtils';
import { getRankForElo } from '../skins';
import type {
  BotDifficulty,
  StrikeMode,
  StrikeRoomListing,
  StrikeRoomState,
  StrikeSaveData,
  TeamId,
} from '../types';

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
  const [tab, setTab] = useState<'solo' | 'mp'>(mpRoom ? 'mp' : 'solo');
  const [mode, setMode] = useState<StrikeMode>('competitive');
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

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-slate-950 text-white">
      {/* Cinematic CS2 Cover Backdrop */}
      <div
        className="absolute inset-0 bg-cover bg-center opacity-35"
        style={{ backgroundImage: "url('/covers/sun-strike-2.jpg')" }}
      />
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/88 to-slate-950/65" />

      {/* Top Nav Bar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-950/75 px-5 py-3 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExitToPortal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/15"
          >
            <ArrowLeft className="h-4 w-4" /> Portal
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-black tracking-tight text-amber-400">SUN STRIKE 2</span>
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-black text-amber-300">
                DUST II • 3D PBR
              </span>
            </div>
            <div className="text-[11px] text-slate-400">
              Blender 5.3 İskeletli CT/T • 10 Hareketli Silah • Gerçek Spray & Wallbang • 60ms Online
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-white/15 bg-black/45 px-3 py-1.5 text-xs">
            <span className="font-black" style={{ color: rank.color }}>
              {rank.tier} • {rank.name}
            </span>
            <span className="font-mono text-amber-300">{save.credits} Cr</span>
          </div>
          <button
            type="button"
            onClick={onOpenArsenal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-black text-amber-200 hover:bg-amber-500/25"
          >
            <Palette className="h-4 w-4" /> Cephanelik & Skinler
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-black text-white hover:bg-white/20"
          >
            <Sliders className="h-4 w-4" /> Ayarlar
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 overflow-y-auto p-5 md:flex-row">
        {/* Left Navigation & Profile */}
        <div className="flex w-full flex-col gap-3 md:w-72">
          <div className="rounded-2xl border border-white/15 bg-slate-950/85 p-4 backdrop-blur">
            <label className="mb-1.5 block text-[11px] font-bold text-slate-400">OPERATÖR ADIN</label>
            <input
              type="text"
              value={playerName}
              maxLength={18}
              onChange={(e) => onChangePlayerName(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-sm font-bold text-white outline-none focus:border-amber-400"
            />
          </div>

          <div className="flex flex-col gap-2 rounded-2xl border border-white/15 bg-slate-950/85 p-3 backdrop-blur">
            <button
              type="button"
              onClick={() => setTab('solo')}
              className={`flex items-center gap-2.5 rounded-xl px-4 py-3 text-left text-sm font-black transition ${
                tab === 'solo'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950'
                  : 'bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              <Bot className="h-5 w-5" />
              <div>
                <div>TEK OYUNCULU / BOTLAR</div>
                <div className="text-[10px] font-bold opacity-80">Anında Dust II'ye Gir</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('mp');
                onRefreshRooms();
              }}
              className={`flex items-center justify-between rounded-xl px-4 py-3 text-left text-sm font-black transition ${
                tab === 'mp'
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white'
                  : 'bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Globe className="h-5 w-5" />
                <div>
                  <div>ÇOK OYUNCULU ONLINE</div>
                  <div className="text-[10px] font-bold opacity-80">Arkadaşınla 2–10P Oda</div>
                </div>
              </div>
              <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />
            </button>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-950/80 p-4 text-xs text-slate-300">
            <div className="mb-1.5 font-black text-amber-300">HARİTA: DUST II (CS2 PBR)</div>
            <p className="leading-relaxed text-slate-400">
              A Uzun & Araba, Catwalk, Orta Çift Kapı (Wallbang!), Xbox, Üst/Alt B Tünelleri ve A/B Bomba Bölgeleri — akıllı duman/flaş duyarlı taktik botlarla!
            </p>
          </div>
        </div>

        {/* Right Panel: Solo Config OR Online Room */}
        <div className="flex-1 rounded-2xl border border-white/15 bg-slate-950/85 p-5 backdrop-blur">
          {tab === 'solo' ? (
            <div className="flex flex-col gap-5">
              <div>
                <h2 className="text-lg font-black text-amber-300">OYUN MODU SEÇ</h2>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(
                    [
                      ['competitive', '5v5 REKABETÇİ', 'Tam Dust II • C4 & Ekonomi'],
                      ['wingman', '2v2 WINGMAN', 'A Bölgesi Odaklı Hızlı Maç'],
                      ['deathmatch', 'ÖLÜM MAÇI', 'Anında Doğma • Ücretsiz Silah'],
                    ] as Array<[StrikeMode, string, string]>
                  ).map(([m, title, desc]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setMode(m);
                        if (m === 'wingman') setBotCount(4);
                        else if (botCount < 6) setBotCount(10);
                      }}
                      className={`rounded-xl border p-3.5 text-left transition ${
                        mode === m
                          ? 'border-amber-400 bg-amber-500/20 text-white'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <div className="text-sm font-black">{title}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-2 text-xs font-black text-slate-300">TARAF SEÇ</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTeam('ct')}
                      className={`flex items-center justify-center gap-2 rounded-xl border py-3 text-xs font-black ${
                        team === 'ct'
                          ? 'border-sky-400 bg-sky-500/25 text-sky-200'
                          : 'border-white/10 bg-white/5 text-slate-400'
                      }`}
                    >
                      <Shield className="h-4 w-4" /> CT (SAS)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTeam('t')}
                      className={`flex items-center justify-center gap-2 rounded-xl border py-3 text-xs font-black ${
                        team === 't'
                          ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                          : 'border-white/10 bg-white/5 text-slate-400'
                      }`}
                    >
                      <Swords className="h-4 w-4" /> T (PHOENIX)
                    </button>
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-black text-slate-300">BOT ZORLUĞU</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['easy', 'KOLAY'],
                        ['medium', 'ORTA'],
                        ['hard', 'ZOR'],
                      ] as Array<[BotDifficulty, string]>
                    ).map(([d, lbl]) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setBotDifficulty(d)}
                        className={`rounded-xl border py-3 text-xs font-black ${
                          botDifficulty === d
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-white/10 bg-white/5 text-slate-400'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {mode !== 'deathmatch' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5 text-xs font-black text-slate-300">MAÇ UZUNLUĞU</div>
                    <div className="grid grid-cols-3 gap-2">
                      {[8, 12, 24].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setMaxRounds(r)}
                          className={`rounded-lg border py-2 text-xs font-black ${
                            maxRounds === r
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-white/10 bg-white/5 text-slate-400'
                          }`}
                        >
                          {r === 24 ? 'MR12 (24R)' : r === 12 ? 'Kısa (12R)' : 'Hızlı (8R)'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 text-xs font-black text-slate-300">
                      TOPLAM OYUNCU ({botCount} Kişi)
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={mode === 'wingman' ? 4 : 10}
                      step={2}
                      value={botCount}
                      onChange={(e) => setBotCount(Number(e.target.value))}
                      className="mt-2 w-full accent-amber-500"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  onStartSolo({ mode, maxRounds, botCount, botDifficulty, playerTeam: team })
                }
                className="mt-2 flex items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 py-4 text-base font-black tracking-wide text-slate-950 shadow-xl transition hover:brightness-110"
              >
                <Play className="h-5 w-5 fill-current" /> DUST II MAÇINI BAŞLAT
              </button>
            </div>
          ) : mpRoom ? (
            /* Active Online Room Lobby */
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <div className="text-lg font-black text-sky-300">
                    ODA KODU: <span className="font-mono text-amber-300">{mpRoom.code}</span>
                  </div>
                  <div className="text-xs text-slate-400">
                    Dust II • {mpRoom.settings.mode.toUpperCase()} •{' '}
                    {mpRoom.settings.fillBots ? 'Boş yerler Botla dolar' : 'Sadece İnsan Oyuncular'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-xs font-black text-rose-200 hover:bg-rose-500/35"
                >
                  ODADAN AYRIL
                </button>
              </div>

              <MpInviteCard gameId="sun-strike-2" code={mpRoom.code} host={mpLocalHost} />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(['ct', 't'] as const).map((tKey) => (
                  <div
                    key={tKey}
                    className={`rounded-xl border p-3 ${
                      tKey === 'ct'
                        ? 'border-sky-400/35 bg-sky-950/35'
                        : 'border-amber-400/35 bg-amber-950/35'
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-black">
                        {tKey === 'ct' ? 'CT — SAS' : 'T — PHOENIX'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateMember({ team: tKey })}
                        className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold hover:bg-white/20"
                      >
                        Bu Takıma Geç
                      </button>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {mpRoom.players
                        .filter((p) => p.team === tKey)
                        .map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between rounded-lg bg-black/40 px-2.5 py-1.5 text-xs font-bold"
                          >
                            <span>
                              {p.name} {p.id === mpRoom.hostId && <span className="text-amber-300">★</span>}
                            </span>
                            <span className={p.ready ? 'text-emerald-400' : 'text-slate-500'}>
                              {p.ready ? 'HAZIR' : 'Bekliyor'}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                ))}
              </div>

              <MpChatBox messages={mpChat} onSend={onSendChat} />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateMember({ ready: !(myMember?.ready ?? false) })}
                  className="flex-1 rounded-xl border border-emerald-400/40 bg-emerald-500/20 py-3 text-sm font-black text-emerald-200 hover:bg-emerald-500/30"
                >
                  {myMember?.ready ? 'HAZIRLIĞI İPTAL ET' : 'HAZIRIM ✓'}
                </button>
                {isHost && (
                  <button
                    type="button"
                    onClick={onStartMpMatch}
                    className="flex-1 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 py-3 text-sm font-black text-slate-950 shadow-lg hover:brightness-110"
                  >
                    MAÇI BAŞLAT ▶
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Online Room Browser + Create */
            <div className="flex flex-col gap-4">
              {mpError && (
                <div className="rounded-lg border border-rose-500/50 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200">
                  {mpError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Create Room */}
                <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-black/35 p-4">
                  <div className="text-sm font-black text-amber-300">YENİ ONLINE ODA KUR</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['competitive', 'wingman', 'deathmatch'] as StrikeMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMode(m)}
                        className={`rounded-lg border py-1.5 text-[11px] font-black ${
                          mode === m ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-white/10 bg-white/5 text-slate-400'
                        }`}
                      >
                        {m === 'competitive' ? '5v5' : m === 'wingman' ? '2v2' : 'DM'}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-300">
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
                    placeholder="Oda Şifresi (isteğe bağlı)"
                    className="rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    disabled={!mpConnected}
                    onClick={() =>
                      onCreateRoom({ mode, maxRounds, fillBots, botDifficulty, team, password: roomPassword })
                    }
                    className="rounded-xl bg-amber-500 py-2.5 text-xs font-black text-slate-950 hover:brightness-110 disabled:opacity-45"
                  >
                    ONLINE ODA OLUŞTUR
                  </button>
                </div>

                {/* Join by Code */}
                <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-black/35 p-4">
                  <div className="text-sm font-black text-sky-300">KOD İLE ODAYA KATIL</div>
                  <input
                    type="text"
                    value={joinCode}
                    maxLength={6}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="ODA KODU (Örn: A7K2)"
                    className="rounded-lg border border-white/15 bg-black/50 px-3 py-2 font-mono text-sm font-bold uppercase text-white outline-none focus:border-sky-400"
                  />
                  <input
                    type="text"
                    value={joinPassword}
                    onChange={(e) => setJoinPassword(e.target.value)}
                    placeholder="Şifre (varsa)"
                    className="rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    disabled={!mpConnected || joinCode.trim().length < 2}
                    onClick={() => onJoinRoom(joinCode, joinPassword)}
                    className="rounded-xl bg-sky-500 py-2.5 text-xs font-black text-slate-950 hover:brightness-110 disabled:opacity-45"
                  >
                    ODAYA KATIL
                  </button>
                </div>
              </div>

              {/* Active Rooms List */}
              <div className="rounded-xl border border-white/10 bg-black/35 p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-slate-300">
                    <Users className="h-4 w-4 text-emerald-400" /> AKTİF SUN STRIKE 2 ODALARI ({mpRooms.length})
                  </span>
                  <button
                    type="button"
                    onClick={onRefreshRooms}
                    className="inline-flex items-center gap-1 rounded bg-white/10 px-2.5 py-1 text-[11px] font-bold hover:bg-white/20"
                  >
                    <RefreshCw className="h-3 w-3" /> Yenile
                  </button>
                </div>
                {mpRooms.length === 0 ? (
                  <div className="py-5 text-center text-xs text-slate-500">
                    Henüz açık oda yok — hemen yukarıdan yeni bir oda kurabilirsin!
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {mpRooms.map((r) => (
                      <div
                        key={r.code}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-900/75 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-black text-amber-300">{r.code}</span>{' '}
                          <span className="font-bold text-white">{r.hostName}</span>{' '}
                          <span className="text-slate-400">• {r.label}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-300">
                            {r.playerCount}/{r.maxPlayers}
                          </span>
                          <button
                            type="button"
                            onClick={() => onJoinRoom(r.code, joinPassword)}
                            className="rounded-lg bg-emerald-500 px-3 py-1 font-black text-slate-950 hover:brightness-110"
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
      </div>
    </div>
  );
};
