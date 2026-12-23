import React, { useEffect, useRef, useState } from 'react';
import { Crown, Eye, Globe, Lock, Play, RefreshCw, Settings, UserX, Users } from 'lucide-react';
import { MpChatBox, MpInviteCard, MpPingBadge } from '../../../components/MpRoomTools';
import type { MpChatMessage } from '../../../engine/mpUtils';
import { AMONG_COLORS, AMONG_HATS, DEFAULT_AMONG_SETTINGS } from '../constants';
import { drawAstronaut } from '../renderer';
import type {
  AmongMatchSettings,
  AmongRoomListing,
  AmongRoomState,
  AmongSaveData,
} from '../types';

interface AmongSunLobbyProps {
  save: AmongSaveData;
  autoOpenMp?: boolean;
  mpConnected: boolean;
  mpLocalHost: string;
  mpRooms: AmongRoomListing[];
  mpRoom: AmongRoomState | null;
  mpPlayerId: string;
  mpIsSpectator: boolean;
  mpPingMs: number | null;
  mpError: string | null;
  mpChat: MpChatMessage[];
  onUpdateProfile: (patch: { playerName?: string; colorId?: string; hatId?: string }) => void;
  onStartSolo: (settings: AmongMatchSettings) => void;
  onSetHostIp: (host: string) => void;
  onRefreshRooms: () => void;
  onCreateRoom: (settings: AmongMatchSettings, password: string) => void;
  onJoinRoom: (code: string, host?: string, opts?: { password?: string; spectator?: boolean }) => void;
  onLeaveRoom: () => void;
  onUpdateRoomSettings: (patch: Partial<AmongMatchSettings>) => void;
  onKickPlayer: (targetId: string) => void;
  onSendChat: (text: string) => void;
  onSendEmote: (emote: string) => void;
  onStartMpMatch: () => void;
  onBackToPortal: () => void;
}

export const AmongSunLobby: React.FC<AmongSunLobbyProps> = ({
  save,
  autoOpenMp = false,
  mpConnected,
  mpLocalHost,
  mpRooms,
  mpRoom,
  mpPlayerId,
  mpIsSpectator,
  mpPingMs,
  mpError,
  mpChat,
  onUpdateProfile,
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
  const [tab, setTab] = useState<'solo' | 'mp'>(mpRoom || autoOpenMp ? 'mp' : 'solo');
  const [soloSettings, setSoloSettings] = useState<AmongMatchSettings>(DEFAULT_AMONG_SETTINGS);
  const [createPassword, setCreatePassword] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [hostInput, setHostInput] = useState('');
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (autoOpenMp || mpRoom) setTab('mp');
  }, [autoOpenMp, mpRoom]);

  // Live astronaut preview canvas
  useEffect(() => {
    let rafId = 0;
    const t0 = performance.now();
    const render = () => {
      rafId = window.requestAnimationFrame(render);
      const c = previewCanvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const t = (performance.now() - t0) / 1000;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#07110d';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.save();
      ctx.translate(c.width / 2, c.height * 0.62);
      ctx.scale(2.1, 2.1);
      drawAstronaut(ctx, 0, 0, {
        colorId: save.colorId,
        hatId: save.hatId,
        name: save.playerName || 'Astronot',
        facing: 1,
        walkPhase: t * 6,
        moving: true,
        alive: true,
        simTime: t,
      });
      ctx.restore();
    };
    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [save.colorId, save.hatId, save.playerName]);

  const activeSettings = mpRoom ? mpRoom.settings : soloSettings;
  const isHost = Boolean(mpRoom && mpRoom.hostId === mpPlayerId);
  const canEditRules = !mpRoom || isHost;

  const patchSettings = (patch: Partial<AmongMatchSettings>) => {
    if (mpRoom) {
      if (isHost) onUpdateRoomSettings(patch);
    } else {
      setSoloSettings((prev) => {
        const next = { ...prev, ...patch };
        if (next.maxPlayers < 6 && next.impostorCount > 1) next.impostorCount = 1;
        return next;
      });
    }
  };

  return (
    <div className="flex h-full overflow-y-auto flex-col bg-[#050807] text-[#e9f4ee]">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#182c23] bg-[#09100d] px-5 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToPortal}
            className="rounded-lg border border-[#1d3328] bg-[#0e1914] px-3 py-1.5 text-xs font-bold text-[#c6dad0] hover:border-emerald-400 cursor-pointer"
          >
            ← Sun Games
          </button>
          <div>
            <h1 className="font-display text-lg sm:text-xl font-black tracking-wide text-white">
              AMONG <span className="text-emerald-400">SUN</span>
            </h1>
            <p className="text-[11px] text-[#84a192]">
              Uzayda Sosyal Çıkarım • 11 Oda • Raycast Görüş • Akıllı Botlar &amp; 4–10P LAN
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-[#1a2e25] bg-[#050907] p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                if (!mpRoom) setTab('solo');
              }}
              className={`rounded-md px-3.5 py-1.5 transition cursor-pointer ${
                tab === 'solo'
                  ? 'bg-emerald-500 text-[#03120a]'
                  : 'text-[#8fad9e] hover:text-white'
              }`}
            >
              🤖 Tek Oyunculu (Botlar)
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('mp');
                onRefreshRooms();
              }}
              className={`rounded-md px-3.5 py-1.5 transition cursor-pointer ${
                tab === 'mp'
                  ? 'bg-emerald-500 text-[#03120a]'
                  : 'text-[#8fad9e] hover:text-white'
              }`}
            >
              🌐 Çok Oyunculu ({mpRooms.length})
            </button>
          </div>
          {tab === 'mp' && <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />}
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-5 p-5 lg:grid-cols-12">
        {/* LEFT COLUMN: Astronaut Customization + Match Rules */}
        <div className="space-y-4 lg:col-span-5">
          {/* Astronaut Profile & Cosmetics */}
          <div className="rounded-2xl border border-[#1a2e25] bg-[#0a120e] p-4 space-y-3">
            <div className="flex items-center gap-4">
              <canvas
                ref={previewCanvasRef}
                width={120}
                height={130}
                className="shrink-0 rounded-xl border border-[#1d352a]"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#84a192]">
                  Astronot Adı
                </label>
                <input
                  type="text"
                  maxLength={14}
                  value={save.playerName}
                  onChange={(e) => onUpdateProfile({ playerName: e.target.value })}
                  className="w-full rounded-lg border border-[#1f372c] bg-[#050907] px-3 py-1.5 text-sm font-bold text-white focus:border-emerald-400 focus:outline-none"
                />
                <div className="text-[11px] text-[#8fad9e]">
                  Zafer: <strong className="text-emerald-300">{save.crewWins + save.impostorWins}</strong> • Görev:{' '}
                  <strong className="text-amber-300">{save.tasksCompleted}</strong> • Suikast:{' '}
                  <strong className="text-rose-400">{save.impostorKills}</strong>
                </div>
              </div>
            </div>

            {/* 12 Colors */}
            <div>
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#84a192]">
                Uzay Giysisi Rengi (12)
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {AMONG_COLORS.map((c) => {
                  const takenByOther = Boolean(
                    mpRoom?.players.some((p) => p.id !== mpPlayerId && p.colorId === c.id),
                  );
                  const active = save.colorId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={takenByOther}
                      title={takenByOther ? `${c.name} (Dolu)` : c.name}
                      onClick={() => onUpdateProfile({ colorId: c.id })}
                      className={`h-8 rounded-lg border-2 transition cursor-pointer ${
                        active
                          ? 'border-white scale-105 shadow-[0_0_12px_rgba(255,255,255,0.45)]'
                          : takenByOther
                            ? 'opacity-25 border-transparent cursor-not-allowed'
                            : 'border-black/50 hover:border-white/70'
                      }`}
                      style={{ backgroundColor: c.body }}
                    />
                  );
                })}
              </div>
            </div>

            {/* 8 Hats */}
            <div>
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#84a192]">
                Şapka Kozmetiği (8)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {AMONG_HATS.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => onUpdateProfile({ hatId: h.id })}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      save.hatId === h.id
                        ? 'bg-emerald-500 text-[#03120a]'
                        : 'border border-[#1d3328] bg-[#0e1914] text-[#9bb6a8] hover:text-white'
                    }`}
                  >
                    {h.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Match Rules & Special Roles */}
          <div className="rounded-2xl border border-[#1a2e25] bg-[#0a120e] p-4 space-y-3 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-emerald-300">
              <Settings className="h-4 w-4" /> Maç Kuralları &amp; Özel Roller
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <span className="text-[10px] text-[#84a192]">Toplam Oyuncu: {activeSettings.maxPlayers}</span>
                <input
                  type="range"
                  min={4}
                  max={10}
                  disabled={!canEditRules}
                  value={activeSettings.maxPlayers}
                  onChange={(e) => patchSettings({ maxPlayers: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </div>
              <div>
                <span className="text-[10px] text-[#84a192]">Sahtekâr Sayısı</span>
                <div className="mt-1 flex gap-1.5">
                  {([1, 2] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={!canEditRules || (cnt === 2 && activeSettings.maxPlayers < 6)}
                      onClick={() => patchSettings({ impostorCount: cnt })}
                      className={`flex-1 rounded py-1 font-bold transition cursor-pointer disabled:opacity-35 ${
                        activeSettings.impostorCount === cnt
                          ? 'bg-rose-500 text-white'
                          : 'bg-[#0f1a15] text-[#8fad9e]'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: 'enableEngineer', label: '🔧 Mühendis (Vent)' },
                  { key: 'enableScientist', label: '🩺 Bilim İnsanı (Vitals)' },
                  { key: 'enableShapeshifter', label: '🎭 Şekil Değiştiren' },
                  { key: 'confirmEjects', label: '👁️ Atılma Rolü Göster' },
                ] as const
              ).map((r) => (
                <label
                  key={r.key}
                  className="flex items-center gap-2 rounded-lg border border-[#182b22] bg-[#070f0c] px-2.5 py-1.5 text-[11px] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    disabled={!canEditRules}
                    checked={activeSettings[r.key]}
                    onChange={(e) => patchSettings({ [r.key]: e.target.checked })}
                    className="accent-emerald-500"
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Solo Launch OR Multiplayer Hub & Room */}
        <div className="lg:col-span-7">
          {tab === 'solo' && !mpRoom ? (
            <div className="flex h-full flex-col justify-between rounded-2xl border border-emerald-500/35 bg-[#0a120e] p-6">
              <div className="space-y-4">
                <div className="relative overflow-hidden rounded-xl border border-[#1d3429] h-52">
                  <img
                    src="/assets/among-sun-cover.jpg"
                    alt="AMONG SUN"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0a120e] via-transparent to-black/25" />
                  <div className="absolute bottom-3 left-4">
                    <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300">
                      AKILLI GÖRGÜ TANIĞI BOTLARI
                    </div>
                    <h2 className="font-display text-2xl font-black text-white">
                      Tek Oyunculu Uzay Görevi
                    </h2>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <div className="rounded-xl border border-[#172820] bg-[#070f0c] p-3.5">
                    <div className="font-bold text-emerald-300">🔍 Görgü Tanığı Hafızası</div>
                    <p className="mt-1 text-[#8fad9e] leading-relaxed">
                      Botlar kimin hangi odada olduğunu, havalandırmadan çıkanı ve Revir taramasını hatırlayıp toplantıda Türkçe raporlar!
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#172820] bg-[#070f0c] p-3.5">
                    <div className="font-bold text-rose-400">⚡ Sabotaj, Kamera &amp; Özel Roller</div>
                    <p className="mt-1 text-[#8fad9e] leading-relaxed">
                      8 mini-görev, canlı 4 güvenlik kamerası, yönetim radarı, Mühendis/Bilim İnsanı/Şekil Değiştiren rolleri!
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onStartSolo(soloSettings)}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-4 text-sm font-black tracking-wider text-[#03120a] shadow-[0_0_28px_rgba(16,185,129,0.4)] transition hover:bg-emerald-400 cursor-pointer"
              >
                <Play className="h-5 w-5 fill-current" />
                GEMİYİ BAŞLAT ({soloSettings.maxPlayers} KİŞİ • {soloSettings.impostorCount} SAHTEKÂR)
              </button>
            </div>
          ) : mpRoom ? (
            <div className="space-y-4 rounded-2xl border border-emerald-500/40 bg-[#0a120e] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#182c23] pb-3">
                <div>
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase text-[#84a192]">
                    <span>ODA KODU</span>
                    {mpRoom.hasPassword && <Lock className="h-3 w-3 text-emerald-400" />}
                    {mpIsSpectator && (
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-300">
                        👁️ Seyirci
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-3xl font-black tracking-[0.25em] text-emerald-300">
                    {mpRoom.code}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="rounded-lg border border-rose-500/45 bg-rose-950/50 px-3.5 py-2 text-xs font-bold text-rose-200 hover:bg-rose-900/60 cursor-pointer"
                >
                  Odadan Ayrıl
                </button>
              </div>

              <MpInviteCard
                gameId="among-sun"
                code={mpRoom.code}
                host={mpLocalHost}
                hasPassword={mpRoom.hasPassword}
                spectatorCount={mpRoom.spectatorCount}
              />

              {/* Room Roster */}
              <div>
                <div className="mb-2 text-xs font-bold text-[#8fad9e]">
                  Mürettebat ({mpRoom.players.length}/{mpRoom.settings.maxPlayers} insan — boş koltuklar akıllı botlarla dolar)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {mpRoom.players.map((p) => {
                    const col = AMONG_COLORS.find((c) => c.id === p.colorId) ?? AMONG_COLORS[0];
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl border border-[#1b3127] bg-[#070f0c] px-3 py-2"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-6 w-6 rounded-full border border-white/40"
                            style={{ backgroundColor: col.body }}
                          />
                          <div>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                              {p.id === mpRoom.hostId && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                              <span>{p.name}</span>
                            </div>
                            <div className="text-[10px] text-[#84a192]">
                              {col.name} • {p.connected ? 'Çevrimiçi' : 'Bağlanıyor...'}
                            </div>
                          </div>
                        </div>
                        {isHost && p.id !== mpPlayerId && (
                          <button
                            type="button"
                            onClick={() => onKickPlayer(p.id)}
                            className="rounded p-1 text-rose-400 hover:bg-rose-950 cursor-pointer"
                            title="Odadan at"
                          >
                            <UserX className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <MpChatBox
                messages={mpChat}
                onSend={onSendChat}
                onEmote={onSendEmote}
                quickEmotes={['Hazırım! 👍', 'Başlat! 🚀', 'Şüpheli 👀', 'GG! 🔥']}
                compact
                title="Lobi Sohbeti"
              />

              {isHost ? (
                <button
                  type="button"
                  onClick={onStartMpMatch}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3.5 text-sm font-black text-[#03120a] hover:bg-emerald-400 cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" />
                  MAÇI BAŞLAT ({mpRoom.players.length} İnsan +{' '}
                  {Math.max(0, mpRoom.settings.maxPlayers - mpRoom.players.length)} Bot)
                </button>
              ) : (
                <div className="text-center text-xs font-semibold text-emerald-300 animate-pulse">
                  Oda kurucusunun gemiyi başlatması bekleniyor...
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4 rounded-2xl border border-[#1a2e25] bg-[#0a120e] p-5">
              {mpError && (
                <div className="rounded-lg border border-rose-500/50 bg-rose-950/50 px-3 py-2 text-xs font-bold text-rose-200">
                  ⚠ {mpError}
                </div>
              )}

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Globe className="h-4 w-4 text-emerald-400" />
                  Açık AMONG SUN Odaları ({mpRooms.length})
                </div>
                <button
                  type="button"
                  onClick={onRefreshRooms}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#1e352a] bg-[#0e1914] px-2.5 py-1 text-xs text-[#c6dad0] hover:border-emerald-400 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Yenile
                </button>
              </div>

              {mpRooms.length === 0 ? (
                <div className="rounded-xl border border-[#16271f] bg-[#060c09] p-5 text-center text-xs text-[#84a192]">
                  Yerel ağda açık oda yok. Aşağıdan yeni oda kur veya arkadaşının kod/IP/tünel adresiyle katıl!
                </div>
              ) : (
                <div className="space-y-2">
                  {mpRooms.map((r) => (
                    <div
                      key={`${r.hostIp}:${r.port}:${r.code}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1b3127] bg-[#070f0c] px-3.5 py-2.5"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-black text-emerald-300">{r.code}</span>
                          {r.hasPassword && <Lock className="h-3.5 w-3.5 text-emerald-400" />}
                          <span className="text-xs font-bold text-white">{r.hostName}</span>
                          <span className="text-[11px] text-[#84a192]">• {r.label}</span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[10px] text-[#759284]">
                          <Users className="h-3 w-3" /> {r.playerCount}/{r.maxPlayers} • {r.hostIp}
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onJoinRoom(r.code, `${r.hostIp}:${r.port}`, {
                              password: joinPassword,
                              spectator: true,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[#223d30] bg-[#102018] px-2.5 py-1.5 text-xs font-bold text-emerald-200 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" /> İzle
                        </button>
                        <button
                          type="button"
                          disabled={r.inGame || r.playerCount >= r.maxPlayers}
                          onClick={() =>
                            onJoinRoom(r.code, `${r.hostIp}:${r.port}`, { password: joinPassword })
                          }
                          className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-black text-[#03120a] disabled:opacity-40 cursor-pointer"
                        >
                          {r.inGame ? 'Maçta' : 'Katıl →'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Create & Join Controls */}
              <div className="grid grid-cols-1 gap-3 border-t border-[#182c23] pt-4 sm:grid-cols-2">
                <div className="space-y-2 rounded-xl border border-[#1a2e25] bg-[#070f0c] p-3.5">
                  <div className="text-xs font-bold text-emerald-300">➕ Yeni Oda Kur</div>
                  <input
                    type="password"
                    maxLength={16}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    placeholder="Oda Şifresi (isteğe bağlı)"
                    className="w-full rounded-lg border border-[#1d3328] bg-[#050907] px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => onCreateRoom(soloSettings, createPassword)}
                    className="w-full rounded-lg bg-emerald-500 py-2 text-xs font-black text-[#03120a] hover:bg-emerald-400 cursor-pointer"
                  >
                    ODA OLUŞTUR ({soloSettings.maxPlayers} KİŞİ)
                  </button>
                </div>

                <div className="space-y-2 rounded-xl border border-[#1a2e25] bg-[#070f0c] p-3.5">
                  <div className="text-xs font-bold text-emerald-300">🔑 Kod / IP / Tünel ile Katıl</div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={4}
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="ODA KODU"
                      className="min-w-0 flex-1 rounded-lg border border-[#1d3328] bg-[#050907] px-2.5 py-1.5 font-mono text-xs uppercase text-emerald-200"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        joinCode.trim() &&
                        onJoinRoom(joinCode, hostInput.trim() || undefined, {
                          password: joinPassword,
                        })
                      }
                      className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-[#03120a] cursor-pointer"
                    >
                      KATIL
                    </button>
                  </div>
                  <input
                    type="password"
                    maxLength={16}
                    value={joinPassword}
                    onChange={(e) => setJoinPassword(e.target.value)}
                    placeholder="Oda Şifresi (varsa)"
                    className="w-full rounded-lg border border-[#1d3328] bg-[#050907] px-2.5 py-1 text-xs text-white"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={hostInput}
                      onChange={(e) => setHostInput(e.target.value)}
                      placeholder="192.168.x.x:5173 veya https://..."
                      className="min-w-0 flex-1 rounded-lg border border-[#1d3328] bg-[#050907] px-2.5 py-1 text-[11px] text-white"
                    />
                    <button
                      type="button"
                      onClick={() => onSetHostIp(hostInput)}
                      className="rounded-lg border border-[#223d30] bg-[#102018] px-2.5 py-1 text-[11px] font-bold text-emerald-200 cursor-pointer"
                    >
                      Bağlan
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
