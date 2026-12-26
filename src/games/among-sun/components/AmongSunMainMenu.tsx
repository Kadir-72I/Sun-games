import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Eye,
  Globe,
  Lock,
  Play,
  RefreshCw,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MpPingBadge } from '../../../components/MpRoomTools';
import { coreAudio } from '../../../engine/audio';
import { amongAudio } from '../audio';
import {
  AMONG_ACHIEVEMENTS,
  AMONG_COLORS,
  AMONG_HATS,
  AMONG_SKINS,
  DEFAULT_AMONG_SETTINGS,
} from '../constants';
import { drawAstronaut, drawAstronautPortrait } from '../renderer';
import type { AmongMatchSettings, AmongRoomListing, AmongSaveData } from '../types';

interface AmongSunMainMenuProps {
  save: AmongSaveData;
  mpConnected: boolean;
  mpRooms: AmongRoomListing[];
  mpPingMs: number | null;
  mpError: string | null;
  autoOpenOnline?: boolean;
  onEnterSoloDropship: () => void;
  onSetHostIp: (host: string) => void;
  onRefreshRooms: () => void;
  onCreateRoom: (settings: AmongMatchSettings, password: string) => void;
  onJoinRoom: (code: string, host?: string, opts?: { password?: string; spectator?: boolean }) => void;
  onBackToPortal: () => void;
}

interface FloatingCrew {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  scale: number;
  colorId: string;
  hatId: string;
  skinId: string;
}

export const AmongSunMainMenu: React.FC<AmongSunMainMenuProps> = ({
  save,
  mpConnected,
  mpRooms,
  mpPingMs,
  mpError,
  autoOpenOnline = false,
  onEnterSoloDropship,
  onSetHostIp,
  onRefreshRooms,
  onCreateRoom,
  onJoinRoom,
  onBackToPortal,
}) => {
  const spaceCanvasRef = useRef<HTMLCanvasElement>(null);
  const avatarCanvasRef = useRef<HTMLCanvasElement>(null);
  const [modal, setModal] = useState<'none' | 'online' | 'how' | 'stats'>(
    autoOpenOnline ? 'online' : 'none',
  );
  const [muted, setMuted] = useState(() => coreAudio.getSettings().muted);
  const [createPassword, setCreatePassword] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [hostInput, setHostInput] = useState('');

  useEffect(() => {
    if (autoOpenOnline) setModal('online');
  }, [autoOpenOnline]);

  // Authentic Among Us deep-space parallax stars + slowly tumbling floating crewmates
  useEffect(() => {
    let rafId = 0;
    const t0 = performance.now();
    const stars = Array.from({ length: 180 }, (_, i) => ({
      x: ((i * 971) % 1600) / 1600,
      y: ((i * 577) % 1000) / 1000,
      speed: 0.008 + (i % 4) * 0.009,
      r: 0.7 + (i % 3) * 0.65,
      twinkle: i * 1.1,
    }));

    const floaters: FloatingCrew[] = Array.from({ length: 8 }, (_, i) => ({
      x: ((i * 0.14 + 0.07) % 1) * 1400,
      y: ((i * 0.23 + 0.12) % 0.85 + 0.08) * 800,
      vx: (i % 2 === 0 ? 1 : -1) * (16 + (i % 4) * 8),
      vy: ((i % 3) - 1) * 8,
      rot: i * 0.9,
      vrot: (i % 2 === 0 ? 1 : -1) * (0.22 + (i % 3) * 0.14),
      scale: 0.95 + (i % 3) * 0.25,
      colorId: AMONG_COLORS[i % AMONG_COLORS.length].id,
      hatId: AMONG_HATS[(i * 2 + 1) % AMONG_HATS.length].id,
      skinId: AMONG_SKINS[i % AMONG_SKINS.length].id,
    }));

    let last = performance.now();
    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const simTime = (now - t0) / 1000;

      const c = spaceCanvasRef.current;
      if (!c) return;
      const rect = c.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.floor(rect.width * dpr));
      const ch = Math.max(1, Math.floor(rect.height * dpr));
      if (c.width !== cw || c.height !== ch) {
        c.width = cw;
        c.height = ch;
      }
      const ctx = c.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = rect.width;
      const h = rect.height;

      // Deep space gradient
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.38, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
      bg.addColorStop(0, '#091522');
      bg.addColorStop(0.55, '#040811');
      bg.addColorStop(1, '#010308');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle space nebula glow
      const neb = ctx.createRadialGradient(w * 0.22, h * 0.28, 10, w * 0.22, h * 0.28, w * 0.38);
      neb.addColorStop(0, 'rgba(56, 189, 248, 0.09)');
      neb.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, w, h);

      const neb2 = ctx.createRadialGradient(w * 0.82, h * 0.72, 10, w * 0.82, h * 0.72, w * 0.35);
      neb2.addColorStop(0, 'rgba(16, 185, 129, 0.08)');
      neb2.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = neb2;
      ctx.fillRect(0, 0, w, h);

      // Parallax scrolling stars
      for (const s of stars) {
        const sx = ((s.x + simTime * s.speed) % 1) * w;
        const sy = s.y * h;
        const alpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(simTime * 2.5 + s.twinkle));
        ctx.fillStyle = `rgba(226, 232, 240, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Floating tumbling crewmates drifting across the void
      for (const f of floaters) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.rot += f.vrot * dt;
        if (f.x < -80) f.x = w + 80;
        if (f.x > w + 80) f.x = -80;
        if (f.y < -80) f.y = h + 80;
        if (f.y > h + 80) f.y = -80;

        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.scale(f.scale, f.scale);
        drawAstronaut(ctx, 0, 0, {
          colorId: f.colorId,
          hatId: f.hatId,
          skinId: f.skinId,
          name: '',
          facing: 1,
          walkPhase: 0,
          moving: false,
          alive: true,
          simTime,
          hideName: true,
        });
        ctx.restore();
      }

      ctx.restore();
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Mini player portrait in top bar (with skin!)
  useEffect(() => {
    const c = avatarCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawAstronautPortrait(ctx, c.width, save.colorId, save.hatId, true, 0, save.skinId);
  }, [save.colorId, save.hatId, save.skinId]);

  const toggleMute = () => {
    coreAudio.toggleMute();
    const isNowMuted = coreAudio.getSettings().muted;
    setMuted(isNowMuted);
    if (!isNowMuted) {
      void amongAudio.unlock();
    }
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#02050b] text-white select-none">
      {/* Live Deep-Space Canvas with Floating Crewmates */}
      <canvas ref={spaceCanvasRef} className="absolute inset-0 block h-full w-full" />

      {/* Top Corner Bar (Version & Return to Sun Games) */}
      <div className="relative z-20 flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToPortal}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400/20 bg-[#0B1220]/90 px-3.5 py-1.5 text-xs font-bold text-slate-200 backdrop-blur-md transition hover:border-cyan-400/60 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Sun Games
          </button>
          <span className="hidden sm:inline-block rounded-xl border border-cyan-400/25 bg-[#0B1220]/85 px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider text-cyan-300 backdrop-blur-md">
            SKELD-01 • v3.0
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-400/20 bg-[#0B1220]/90 py-1.5 pl-2 pr-3.5 backdrop-blur-md">
            <canvas ref={avatarCanvasRef} width={30} height={30} className="h-7 w-7 rounded-full bg-[#111A2E]" />
            <div className="text-left leading-tight">
              <div className="text-xs font-black text-white">{save.playerName || 'Astronot'}</div>
              <div className="text-[10px] font-mono tabular-nums text-emerald-400">
                {save.crewWins + save.impostorWins + save.jesterWins} Zafer • {save.unlockedAchievements.length}/{AMONG_ACHIEVEMENTS.length} Başarım
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Center Space-Station Title + Clean Action Stack */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-8">
        <div className="mb-8 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-slate-400/20 bg-[#0B1220]/85 px-3.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-cyan-300 backdrop-blur-md">
            <span className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.85)]" />
            UZAYDA SOSYAL ÇIKARIM • 8 ROL • 11 ODA
          </div>
          <h1 className="font-display text-5xl sm:text-7xl font-black tracking-[0.12em] text-white drop-shadow-[0_10px_34px_rgba(34,211,238,0.28)]">
            AMONG{' '}
            <span className="bg-gradient-to-r from-cyan-300 via-sky-200 to-emerald-300 bg-clip-text text-transparent">
              SUN
            </span>
          </h1>
          <p className="mt-2.5 text-xs sm:text-sm font-medium text-slate-300/85">
            Canlı 2.5D Dropship • Dedektif Botlar • Raycast Gölge Görüşü • 4–10P Çok Oyunculu
          </p>
        </div>

        {/* Sleek Space-Slate Menu Buttons */}
        <div className="flex w-full max-w-sm flex-col gap-3">
          <button
            type="button"
            onClick={() => {
              amongAudio.playClick();
              onEnterSoloDropship();
            }}
            className="group relative flex items-center justify-center gap-3 overflow-hidden rounded-xl border border-emerald-400/70 bg-gradient-to-r from-emerald-600/95 via-emerald-500/95 to-teal-500/95 px-7 py-3.5 text-base font-black tracking-wider text-[#03140b] shadow-[0_12px_32px_rgba(16,185,129,0.3)] backdrop-blur-md transition duration-150 hover:scale-[1.02] hover:border-emerald-200 cursor-pointer"
          >
            <Play className="h-5 w-5 fill-current" />
            YEREL OYNA
            <span className="rounded-md bg-black/20 px-2 py-0.5 font-mono text-[10px] font-black tracking-normal text-[#03140b]">
              DROPSHIP
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              amongAudio.playClick();
              onRefreshRooms();
              setModal('online');
            }}
            className="flex items-center justify-center gap-3 rounded-xl border border-cyan-400/45 bg-[#0B1220]/90 px-7 py-3.5 text-sm sm:text-base font-black tracking-wider text-slate-100 shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur-md transition duration-150 hover:scale-[1.02] hover:border-cyan-300 hover:bg-[#111A2E] cursor-pointer"
          >
            <Globe className="h-5 w-5 text-cyan-400" />
            ÇEVRİMİÇİ / LAN
            <span className="rounded-md border border-cyan-400/30 bg-cyan-400/12 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-cyan-300">
              {mpRooms.length} Oda
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              amongAudio.playClick();
              setModal('how');
            }}
            className="flex items-center justify-center gap-2.5 rounded-xl border border-slate-400/20 bg-[#0B1220]/82 px-7 py-3 text-sm font-extrabold tracking-wider text-slate-200 backdrop-blur-md transition duration-150 hover:scale-[1.01] hover:border-slate-400/45 hover:bg-[#111A2E] hover:text-white cursor-pointer"
          >
            <BookOpen className="h-4 w-4 text-amber-400" />
            NASIL OYNANIR?
          </button>
        </div>
      </div>

      {/* Bottom Utility Dock */}
      <div className="relative z-20 flex items-center justify-between px-5 pb-5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            title="İstatistikler ve Başarımlar"
            onClick={() => {
              amongAudio.playClick();
              setModal('stats');
            }}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-400/20 bg-[#0B1220]/90 text-amber-400 backdrop-blur-md transition hover:border-amber-400/60 hover:bg-[#111A2E] cursor-pointer"
          >
            <Award className="h-5 w-5" />
          </button>
          <button
            type="button"
            title={muted ? 'Sesi Aç' : 'Sesi Kapat'}
            onClick={toggleMute}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-400/20 bg-[#0B1220]/90 text-cyan-300 backdrop-blur-md transition hover:border-cyan-400/60 hover:bg-[#111A2E] cursor-pointer"
          >
            {muted ? <VolumeX className="h-5 w-5 text-rose-400" /> : <Volume2 className="h-5 w-5" />}
          </button>
        </div>

        <div className="rounded-xl border border-slate-400/16 bg-[#0B1220]/82 px-3 py-1.5 text-right font-mono text-[11px] text-slate-400 backdrop-blur-md">
          Dropship içindeki <strong className="text-cyan-300">Terminal [E]</strong> ile kostüm, evcil hayvan ve kuralları özelleştir!
        </div>
      </div>

      {/* === ONLINE / LAN MODAL === */}
      {modal === 'online' && (
        <div
          onClick={() => setModal('none')}
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#02050c]/82 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-slate-400/22 bg-[#0B1220]/96 p-5 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-400/14 pb-3">
              <div className="flex items-center gap-2.5">
                <Globe className="h-5 w-5 text-cyan-400" />
                <h2 className="font-display text-lg font-black text-white">ÇEVRİMİÇİ / LAN SALONU</h2>
                <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />
              </div>
              <button
                type="button"
                onClick={() => setModal('none')}
                className="rounded-lg border border-slate-400/18 bg-[#111A2E] p-1.5 text-slate-300 hover:border-slate-400/40 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {mpError && (
              <div className="mb-3 rounded-xl border border-rose-500/50 bg-rose-950/60 px-3.5 py-2 text-xs font-bold text-rose-200">
                ⚠ {mpError}
              </div>
            )}

            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold text-sky-200">
                Açık AMONG SUN Odaları ({mpRooms.length})
              </span>
              <button
                type="button"
                onClick={onRefreshRooms}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-950/50 px-2.5 py-1 text-xs font-bold text-sky-200 hover:border-sky-400 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Yenile
              </button>
            </div>

            {mpRooms.length === 0 ? (
              <div className="mb-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-center text-xs text-slate-400">
                Yerel ağda açık oda bulunamadı. Hemen yeni bir Dropship odası kur veya kod/IP ile katıl!
              </div>
            ) : (
              <div className="mb-4 max-h-44 space-y-2 overflow-y-auto pr-1">
                {mpRooms.map((r) => (
                  <div
                    key={`${r.hostIp}:${r.port}:${r.code}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/25 bg-slate-950/75 px-3.5 py-2.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-black text-emerald-300">{r.code}</span>
                        {r.hasPassword && <Lock className="h-3.5 w-3.5 text-amber-400" />}
                        <span className="text-xs font-bold text-white">{r.hostName}</span>
                        <span className="text-[11px] text-slate-400">• {r.label}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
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
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-950/60 px-2.5 py-1.5 text-xs font-bold text-sky-200 cursor-pointer"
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-slate-950/70 p-3.5">
                <div className="text-xs font-black text-emerald-300">🚀 YENİ DROPSHIP ODASI KUR</div>
                <input
                  type="password"
                  maxLength={16}
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  placeholder="Oda Şifresi (isteğe bağlı)"
                  className="w-full rounded-lg border border-slate-700 bg-black/60 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => onCreateRoom(DEFAULT_AMONG_SETTINGS, createPassword)}
                  className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-black text-[#03120a] hover:bg-emerald-400 cursor-pointer"
                >
                  ODA OLUŞTUR &amp; DROPSHIP&apos;E GİR
                </button>
              </div>

              <div className="space-y-2 rounded-xl border border-sky-500/30 bg-slate-950/70 p-3.5">
                <div className="text-xs font-black text-sky-300">🔑 KOD / IP / TÜNEL İLE KATIL</div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={4}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="ODA KODU"
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-black/60 px-3 py-1.5 font-mono text-xs uppercase text-emerald-200 focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      joinCode.trim() &&
                      onJoinRoom(joinCode, hostInput.trim() || undefined, {
                        password: joinPassword,
                      })
                    }
                    className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-black text-slate-950 hover:bg-sky-400 cursor-pointer"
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
                  className="w-full rounded-lg border border-slate-700 bg-black/60 px-3 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={hostInput}
                    onChange={(e) => setHostInput(e.target.value)}
                    placeholder="192.168.x.x:5173 veya https://..."
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-black/60 px-2.5 py-1.5 text-[11px] text-white"
                  />
                  <button
                    type="button"
                    onClick={() => onSetHostIp(hostInput)}
                    className="rounded-lg border border-sky-500/40 bg-sky-950/70 px-2.5 py-1 text-[11px] font-bold text-sky-200 cursor-pointer"
                  >
                    Bağlan
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* === HOW TO PLAY BRIEFING MODAL === */}
      {modal === 'how' && (
        <div
          onClick={() => setModal('none')}
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#02050c]/82 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-slate-400/22 bg-[#0B1220]/96 p-5 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-400/14 pb-2.5">
              <div className="flex items-center gap-2 font-display text-base font-black text-amber-300">
                <BookOpen className="h-5 w-5" /> NASIL OYNANIR? (8 ROL)
              </div>
              <button
                type="button"
                onClick={() => setModal('none')}
                className="rounded-lg border border-slate-400/18 bg-[#111A2E] p-1.5 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs text-slate-200 leading-relaxed">
              <div className="rounded-xl border border-emerald-500/25 bg-[#111A2E] p-3">
                <div className="font-black text-emerald-300">MÜRETTEBAT &amp; ÖZEL ROLLER</div>
                <p className="mt-1 text-slate-300">
                  Görevleri tamamla veya sahtekârı oylayarak uzaya fırlat! <strong className="text-white">Mühendis [V]</strong> havalandırmayı kullanır, <strong className="text-white">Bilim İnsanı [C]</strong> canlı EKG nabızlarını izler, <strong className="text-amber-300">Şerif [F]</strong> sahtekârı vurabilir (masuma ateş ederse kendi düşer), ilk ölen masum <strong className="text-cyan-300">Koruyucu Melek [C]</strong> olarak canlılara gizli kalkan verir!
                </p>
              </div>
              <div className="rounded-xl border border-rose-500/25 bg-[#111A2E] p-3">
                <div className="font-black text-rose-300">SAHTEKÂR &amp; ŞEKİL DEĞİŞTİREN</div>
                <p className="mt-1 text-slate-300">
                  Tenha odalarda avlan <strong className="text-white">[Q]</strong>, havalandırmadan kaç <strong className="text-white">[V]</strong>, ışık/reaktör/O₂/iletişim sabotajı başlat <strong className="text-white">[F]</strong> veya <strong className="text-fuchsia-300">Şekil Değiştiren [X]</strong> olarak başkasının kılığına girip suçu ona at!
                </p>
              </div>
              <div className="rounded-xl border border-fuchsia-500/25 bg-[#111A2E] p-3">
                <div className="font-black text-fuchsia-300">SOYTARI (TARAFSIZ)</div>
                <p className="mt-1 text-slate-300">
                  Ne mürettebat ne sahtekâr! Tek hedefi toplantıda oylanarak uzaya fırlatılmak — fırlatılırsa tek başına kazanır!
                </p>
              </div>
              <div className="rounded-xl border border-slate-400/18 bg-[#0E172A] p-3 font-mono text-[11px] text-slate-300">
                <div className="mb-1 font-bold text-cyan-300">KISAYOLLAR</div>
                WASD / Oklar: Yürü • <strong className="text-white">E</strong>: Kullan/Görev • <strong className="text-white">R</strong>: Bildir • <strong className="text-white">TAB</strong>: Harita • <strong className="text-white">Q</strong>: Öldür • <strong className="text-white">V</strong>: Havalandır • <strong className="text-white">F</strong>: Sabotaj / Şerif • <strong className="text-white">X</strong>: Kılık • <strong className="text-white">C</strong>: Vitals / Kalkan
              </div>
            </div>
          </div>
        </div>
      )}

      {/* === STATS & ACHIEVEMENTS MODAL === */}
      {modal === 'stats' && (
        <div
          onClick={() => setModal('none')}
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#02050c]/82 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-slate-400/22 bg-[#0B1220]/96 p-5 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-400/14 pb-2.5">
              <div className="flex items-center gap-2 font-display text-base font-black text-amber-300">
                <Award className="h-5 w-5" /> KARİYER &amp; BAŞARIMLAR ({save.unlockedAchievements.length}/{AMONG_ACHIEVEMENTS.length})
              </div>
              <button
                type="button"
                onClick={() => setModal('none')}
                className="rounded-lg border border-slate-400/18 bg-[#111A2E] p-1.5 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-4 grid grid-cols-5 gap-2 text-center font-mono tabular-nums">
              {[
                { label: 'Maç', val: save.matchesPlayed, col: 'text-white' },
                { label: 'Mürettebat', val: save.crewWins, col: 'text-emerald-400' },
                { label: 'Sahtekâr', val: save.impostorWins, col: 'text-rose-400' },
                { label: 'Soytarı', val: save.jesterWins, col: 'text-fuchsia-300' },
                { label: 'Görev', val: save.tasksCompleted, col: 'text-amber-300' },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-slate-400/16 bg-[#111A2E] p-2">
                  <div className={`text-base font-black ${s.col}`}>{s.val}</div>
                  <div className="text-[10px] text-slate-400">{s.label}</div>
                </div>
              ))}
            </div>
            <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 pr-1">
              {AMONG_ACHIEVEMENTS.map((ach) => {
                const unlocked = save.unlockedAchievements.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`rounded-xl border p-2.5 text-xs ${
                      unlocked
                        ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-100'
                        : 'border-slate-400/14 bg-[#111A2E]/80 text-slate-400 opacity-70'
                    }`}
                  >
                    <div className="font-bold">
                      {unlocked ? '★ ' : '🔒 '}
                      {ach.name}
                    </div>
                    <div className="mt-0.5 text-[10px] opacity-85">{ach.description}</div>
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
