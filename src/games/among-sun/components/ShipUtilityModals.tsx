import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  DoorClosed,
  Grid,
  Map as MapIcon,
  Maximize2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { amongAudio } from '../audio';
import { COLOR_BY_ID } from '../constants';
import {
  CORRIDORS,
  getRoomAt,
  LOCKABLE_ROOMS,
  MAP_HEIGHT,
  MAP_WIDTH,
  ROOM_BY_ID,
  ROOMS,
  SECURITY_CAMERAS,
} from '../map';
import { drawAstronaut, drawAstronautPortrait, renderAmongWorld } from '../renderer';
import type { PublicAmongView, RoomId, SabotageKind } from '../types';

const MiniAstronautCanvas: React.FC<{
  colorId: string;
  hatId: string;
  alive: boolean;
  size?: number;
}> = React.memo(({ colorId, hatId, alive, size = 36 }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = size * dpr;
    c.height = size * dpr;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawAstronautPortrait(ctx, size, colorId, hatId, alive, 0);
    ctx.restore();
  }, [colorId, hatId, alive, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} className="block shrink-0" />;
});

/** 1. LIVE 4-CAMERA SECURITY CCTV MODAL (CRT Scanlines + Single-Cam Focus) */
export const SecurityModal: React.FC<{ view: PublicAmongView; onClose: () => void }> = ({
  view,
  onClose,
}) => {
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const singleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const [focusedIdx, setFocusedIdx] = useState<number | null>(null);
  const focusedRef = useRef<number | null>(null);
  focusedRef.current = focusedIdx;

  useEffect(() => {
    let rafId = 0;
    const draw = () => {
      rafId = window.requestAnimationFrame(draw);
      const v = viewRef.current;
      const focus = focusedRef.current;
      if (focus !== null) {
        const c = singleCanvasRef.current;
        const cam = SECURITY_CAMERAS[focus];
        if (c && cam) {
          const ctx = c.getContext('2d');
          if (ctx) {
            renderAmongWorld(ctx, c.width, c.height, v, { x: cam.x, y: cam.y, zoom: 0.92 });
          }
        }
      } else {
        SECURITY_CAMERAS.forEach((cam, idx) => {
          const c = canvasRefs.current[idx];
          if (!c) return;
          const ctx = c.getContext('2d');
          if (!ctx) return;
          renderAmongWorld(ctx, c.width, c.height, v, { x: cam.x, y: cam.y, zoom: 0.62 });
        });
      }
    };
    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const mins = String(Math.floor(view.simTime / 60)).padStart(2, '0');
  const secs = String(Math.floor(view.simTime % 60)).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#02060c]/85 p-3 sm:p-4 backdrop-blur-md">
      <div className="w-full max-w-4xl rounded-2xl border-2 border-sky-400/50 bg-[#050d14] p-4 text-white shadow-[0_0_50px_rgba(56,189,248,0.2)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-sky-500/25 pb-2.5">
          <div className="flex items-center gap-2 font-mono text-xs sm:text-sm font-black text-sky-300">
            <Camera className="h-4 w-4" /> GÜVENLİK MONİTÖRÜ — CANLI CCTV
            <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-[10px] text-rose-300 animate-pulse">
              ● CANLI KAYIT
            </span>
            <span className="hidden sm:inline rounded bg-slate-900 px-2 py-0.5 text-[10px] text-slate-400">
              T+{mins}:{secs}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {focusedIdx !== null && (
              <button
                type="button"
                onClick={() => setFocusedIdx(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-950/60 px-2.5 py-1 text-xs font-bold text-sky-200 hover:bg-sky-900 cursor-pointer"
              >
                <Grid className="h-3.5 w-3.5" /> 4&apos;lü Görünüm
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {view.commsSabotaged ? (
          <div className="flex h-[320px] flex-col items-center justify-center rounded-xl border-2 border-rose-500/60 bg-[#0c0408] text-center font-mono">
            <div className="text-4xl animate-pulse">📡</div>
            <div className="mt-2 text-lg font-black tracking-widest text-rose-400">
              İLETİŞİM KESİLDİ — SİNYAL YOK
            </div>
            <p className="mt-1.5 max-w-sm text-xs text-rose-200/75">
              Kamera yayını parazit altında! Yönetim odasındaki İletişim Radyo Konsolu tamir edilene kadar kameralar çevrimdışı.
            </p>
          </div>
        ) : focusedIdx !== null ? (
          <div className="relative overflow-hidden rounded-xl border-2 border-sky-400/50 bg-black">
            <canvas
              ref={singleCanvasRef}
              width={780}
              height={420}
              className="block h-[360px] sm:h-[420px] w-full object-cover"
            />
            {/* CRT Scanline Overlay */}
            <div
              className="pointer-events-none absolute inset-0 opacity-25"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(0deg, rgba(0,0,0,0.65) 0px, rgba(0,0,0,0.65) 1px, transparent 1px, transparent 3px)',
              }}
            />
            <div className="pointer-events-none absolute left-3 top-3 rounded bg-black/80 px-2.5 py-1 font-mono text-xs font-bold text-sky-300">
              CAM-0{focusedIdx + 1} • {SECURITY_CAMERAS[focusedIdx].label}
            </div>
            <div className="absolute bottom-3 right-3 flex gap-1.5">
              {SECURITY_CAMERAS.map((cam, i) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => setFocusedIdx(i)}
                  className={`rounded-md px-2 py-1 font-mono text-[10px] font-black cursor-pointer ${
                    i === focusedIdx
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-black/75 text-sky-200 border border-sky-500/40 hover:bg-sky-950'
                  }`}
                >
                  C{i + 1}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {SECURITY_CAMERAS.map((cam, idx) => (
              <div
                key={cam.id}
                role="button"
                tabIndex={0}
                onClick={() => setFocusedIdx(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setFocusedIdx(idx);
                }}
                className="group relative overflow-hidden rounded-xl border border-sky-500/35 bg-black hover:border-sky-300 cursor-pointer"
              >
                <canvas
                  ref={(el) => {
                    canvasRefs.current[idx] = el;
                  }}
                  width={390}
                  height={215}
                  className="block h-44 w-full object-cover"
                />
                {/* CRT Scanline Overlay */}
                <div
                  className="pointer-events-none absolute inset-0 opacity-25"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(0deg, rgba(0,0,0,0.65) 0px, rgba(0,0,0,0.65) 1px, transparent 1px, transparent 3px)',
                  }}
                />
                <div className="pointer-events-none absolute left-2 top-2 rounded bg-black/80 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                  CAM-0{idx + 1} • {cam.label}
                </div>
                <div className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/75 p-1 text-sky-300 opacity-0 transition group-hover:opacity-100">
                  <Maximize2 className="h-3.5 w-3.5" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/** 2. ADMIN LIVE OCCUPANCY HOLOGRAPHIC BLUEPRINT RADAR */
export const AdminMapModal: React.FC<{ view: PublicAmongView; onClose: () => void }> = ({
  view,
  onClose,
}) => {
  const counts = new Map<RoomId, number>();
  for (const a of view.actors) {
    if (!a.alive) continue;
    const room = getRoomAt(a.x, a.y);
    if (room) counts.set(room.id, (counts.get(room.id) ?? 0) + 1);
  }
  for (const b of view.bodies) {
    counts.set(b.roomId, (counts.get(b.roomId) ?? 0) + 1);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020806]/85 p-3 sm:p-4 backdrop-blur-md">
      <div className="w-full max-w-4xl rounded-2xl border-2 border-emerald-400/55 bg-[#04100b] p-4 sm:p-5 text-emerald-100 shadow-[0_0_50px_rgba(16,185,129,0.22)]">
        <div className="mb-2.5 flex items-center justify-between border-b border-emerald-900/70 pb-2.5">
          <div className="flex items-center gap-2 font-mono text-sm font-black text-emerald-300">
            <MapIcon className="h-4 w-4" /> YÖNETİM RADARI — CANLI GEMİ PLANI
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-emerald-950 p-1.5 text-emerald-300 hover:bg-emerald-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-3 text-xs text-emerald-200/75">
          Odaların içindeki tüm canlıları ve cesetleri anonim radar ikonu olarak gösterir (koridorlar ve renkler gizlidir).
        </p>

        {/* Interactive SVG Holographic Ship Blueprint */}
        {view.commsSabotaged ? (
          <div className="flex h-[320px] flex-col items-center justify-center rounded-xl border-2 border-rose-500/60 bg-[#0d0508] text-center font-mono">
            <div className="text-4xl animate-pulse">📡</div>
            <div className="mt-2 text-lg font-black tracking-widest text-rose-400">
              İLETİŞİM KESİLDİ — RADAR ÇEVRİMDIŞI
            </div>
            <p className="mt-1.5 max-w-sm text-xs text-rose-200/75">
              Yönetim odasındaki radyo frekansı yeniden hizalanana kadar gemi radarı çalışmıyor.
            </p>
          </div>
        ) : (
        <div className="overflow-hidden rounded-xl border border-emerald-500/35 bg-[#020a07] p-2">
          <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="h-auto w-full">
            <defs>
              <pattern id="adminRadarGrid" width="120" height="120" patternUnits="userSpaceOnUse">
                <path
                  d="M 120 0 L 0 0 0 120"
                  fill="none"
                  stroke="rgba(16,185,129,0.12)"
                  strokeWidth="3"
                />
              </pattern>
            </defs>
            <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="url(#adminRadarGrid)" />

            {/* Corridors */}
            {CORRIDORS.map((c, i) => (
              <rect
                key={i}
                x={c.x}
                y={c.y}
                width={c.w}
                height={c.h}
                rx={12}
                fill="#071a13"
                stroke="#14533c"
                strokeWidth={5}
              />
            ))}

            {/* Rooms + Glowing Occupant Silhouettes */}
            {ROOMS.map((r) => {
              const count = counts.get(r.id) ?? 0;
              const cx = r.rect.x + r.rect.w / 2;
              const cy = r.rect.y + r.rect.h / 2;
              return (
                <g key={r.id}>
                  <rect
                    x={r.rect.x}
                    y={r.rect.y}
                    width={r.rect.w}
                    height={r.rect.h}
                    rx={18}
                    fill={count > 0 ? '#0c2e21' : '#061811'}
                    stroke={count > 0 ? '#34d399' : '#1b5e44'}
                    strokeWidth={count > 0 ? 10 : 6}
                  />
                  <text
                    x={cx}
                    y={r.rect.y + 48}
                    textAnchor="middle"
                    fill={count > 0 ? '#a7f3d0' : '#4b8f74'}
                    fontSize={34}
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {r.name}
                  </text>

                  {/* Draw mini astronaut radar silhouettes inside the room */}
                  {Array.from({ length: Math.min(count, 8) }, (_, idx) => {
                    const cols = Math.min(count, 4);
                    const row = Math.floor(idx / 4);
                    const colIdx = idx % 4;
                    const px = cx + (colIdx - (cols - 1) / 2) * 58;
                    const py = cy + 28 + row * 68;
                    return (
                      <g key={idx} transform={`translate(${px}, ${py})`}>
                        <rect
                          x={-18}
                          y={-22}
                          width={36}
                          height={40}
                          rx={14}
                          fill="#34d399"
                          stroke="#022c22"
                          strokeWidth={4}
                        />
                        <rect x={-4} y={-14} width={22} height={13} rx={6} fill="#ecfdf5" />
                      </g>
                    );
                  })}

                  {count > 0 && (
                    <g transform={`translate(${r.rect.x + r.rect.w - 34}, ${r.rect.y + 34})`}>
                      <circle r={26} fill="#10b981" stroke="#022c22" strokeWidth={5} />
                      <text
                        y={11}
                        textAnchor="middle"
                        fill="#022c22"
                        fontSize={30}
                        fontWeight="900"
                        fontFamily="monospace"
                      >
                        {count}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
        )}
      </div>
    </div>
  );
};

/** 3. SCIENTIST VITALS ANIMATED SVG ECG HEARTBEAT MONITOR */
export const VitalsModal: React.FC<{ view: PublicAmongView; onClose: () => void }> = ({
  view,
  onClose,
}) => {
  const [ecgTick, setEcgTick] = useState(0);

  useEffect(() => {
    let rafId = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      rafId = window.requestAnimationFrame(loop);
      setEcgTick((now - t0) / 1000);
    };
    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const buildEcgPath = (alive: boolean, phaseOffset: number): string => {
    if (!alive) return 'M 0 18 L 120 18';
    const pts: string[] = [];
    for (let x = 0; x <= 120; x += 3) {
      const cycle = ((x / 120 + ecgTick * 0.72 + phaseOffset) % 1 + 1) % 1;
      let y = 18;
      if (cycle > 0.22 && cycle < 0.28) y = 15;
      else if (cycle >= 0.32 && cycle < 0.36) y = 22;
      else if (cycle >= 0.36 && cycle < 0.42) y = 4;
      else if (cycle >= 0.42 && cycle < 0.47) y = 29;
      else if (cycle >= 0.47 && cycle < 0.54) y = 14;
      else if (cycle >= 0.6 && cycle < 0.68) y = 16;
      pts.push(`${x === 0 ? 'M' : 'L'} ${x} ${y.toFixed(1)}`);
    }
    return pts.join(' ');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#02080a]/85 p-3 sm:p-4 backdrop-blur-md">
      <div className="w-full max-w-3xl rounded-2xl border-2 border-teal-400/55 bg-[#051215] p-5 text-white shadow-[0_0_50px_rgba(45,212,191,0.2)]">
        <div className="mb-3 flex items-center justify-between border-b border-teal-900/70 pb-2.5">
          <div className="flex items-center gap-2 font-mono text-sm font-black text-teal-300">
            <Activity className="h-4 w-4 animate-pulse" /> BİLİM İNSANI — CANLI EKG VİTALS MONİTÖRÜ
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {view.commsSabotaged ? (
          <div className="flex h-[260px] flex-col items-center justify-center rounded-xl border-2 border-rose-500/60 bg-[#0c0408] text-center font-mono">
            <div className="text-4xl animate-pulse">📡</div>
            <div className="mt-2 text-lg font-black tracking-widest text-rose-400">
              İLETİŞİM KESİLDİ — EKG SİNYALİ YOK
            </div>
            <p className="mt-1.5 max-w-sm text-xs text-rose-200/75">
              İletişim sabotajı aktifken biyometrik yaşam verileri alınamaz.
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
          {view.actors.map((a, idx) => {
            const col = COLOR_BY_ID[a.colorId] ?? COLOR_BY_ID.red;
            const deadAgo =
              !a.alive && a.diedAt !== undefined
                ? Math.max(0, Math.round(view.simTime - a.diedAt))
                : null;
            const bpm = 72 + ((idx * 7) % 13);

            return (
              <div
                key={a.id}
                className={`rounded-xl border p-3 font-mono ${
                  a.alive
                    ? 'border-emerald-500/45 bg-emerald-950/25'
                    : 'border-rose-500/60 bg-rose-950/35'
                }`}
              >
                <div className="flex items-center gap-2">
                  <MiniAstronautCanvas
                    colorId={a.colorId}
                    hatId={a.hatId}
                    alive={a.alive}
                    size={34}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-black text-white">{a.name}</div>
                    <div className="text-[10px]" style={{ color: col.body }}>
                      {col.name}
                    </div>
                  </div>
                </div>

                {/* Live Animated SVG ECG Waveform */}
                <div className="mt-2 rounded-lg border border-black/50 bg-[#02080a] px-2 py-1">
                  <svg viewBox="0 0 120 34" className="h-8 w-full">
                    <line
                      x1="0"
                      y1="18"
                      x2="120"
                      y2="18"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="1"
                    />
                    <path
                      d={buildEcgPath(a.alive, idx * 0.19)}
                      fill="none"
                      stroke={a.alive ? '#34d399' : '#f43f5e'}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                <div
                  className={`mt-1.5 flex items-center justify-between text-[10px] font-black ${
                    a.alive ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  <span>{a.alive ? `CANLI • ${bpm} BPM` : 'ÖLÜ • 0 BPM'}</span>
                  {deadAgo !== null && <span className="text-rose-300/85">{deadAgo}sn önce</span>}
                </div>
              </div>
            );
          })}
        </div>
        )}
      </div>
    </div>
  );
};

/** 4. IMPOSTOR INTERACTIVE SVG BLUEPRINT SABOTAGE & DOOR LOCK TABLET */
export const SabotageModal: React.FC<{
  view: PublicAmongView;
  onSabotage: (kind: SabotageKind) => void;
  onLockDoor: (roomId: RoomId) => void;
  onClose: () => void;
}> = ({ view, onSabotage, onLockDoor, onClose }) => {
  const sabBlocked = Boolean(view.sabotage) || view.sabotageCooldownLeft > 0;

  const sabNodes: { kind: SabotageKind; roomId: RoomId; icon: string; label: string }[] = [
    { kind: 'lights', roomId: 'electrical', icon: '⚡', label: 'IŞIKLAR' },
    { kind: 'reactor', roomId: 'reactor', icon: '☢️', label: 'REAKTÖR' },
    { kind: 'o2', roomId: 'weapons_o2', icon: '🫧', label: 'OKSİJEN' },
    { kind: 'comms', roomId: 'admin', icon: '📡', label: 'İLETİŞİM' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d0204]/85 p-3 sm:p-4 backdrop-blur-md">
      <div className="w-full max-w-4xl rounded-2xl border-2 border-rose-500/60 bg-[#130609] p-4 sm:p-5 text-white shadow-[0_0_55px_rgba(244,63,94,0.28)]">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-rose-900/70 pb-2.5">
          <div className="flex items-center gap-2 font-mono text-sm font-black text-rose-400">
            <ShieldAlert className="h-4 w-4" /> SAHTEKÂR TAKTİK HARİTASI — SABOTAJ &amp; KAPI KİLİDİ
          </div>
          <div className="flex items-center gap-2">
            {view.sabotageCooldownLeft > 0 && (
              <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                Sabotaj Bekleme: {Math.ceil(view.sabotageCooldownLeft)}s
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-rose-950 p-1.5 text-rose-200 hover:bg-rose-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <p className="mb-3 text-xs text-rose-200/75">
          Harita üzerindeki <strong className="text-amber-300">⚡/☢️/🫧/📡</strong> simgelerine tıklayarak sabotaj başlat veya <strong className="text-rose-300">🔒</strong> simgeleriyle oda kapılarını 10 sn kilitle!
        </p>

        {/* Interactive SVG Sabotage Blueprint */}
        <div className="overflow-hidden rounded-xl border border-rose-500/35 bg-[#090305] p-2">
          <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="h-auto w-full">
            {CORRIDORS.map((c, i) => (
              <rect
                key={i}
                x={c.x}
                y={c.y}
                width={c.w}
                height={c.h}
                rx={12}
                fill="#1d0b10"
                stroke="#4c1522"
                strokeWidth={5}
              />
            ))}

            {ROOMS.map((r) => (
              <g key={r.id}>
                <rect
                  x={r.rect.x}
                  y={r.rect.y}
                  width={r.rect.w}
                  height={r.rect.h}
                  rx={18}
                  fill="#240d13"
                  stroke="#6b1d2e"
                  strokeWidth={7}
                />
                <text
                  x={r.rect.x + r.rect.w / 2}
                  y={r.rect.y + 46}
                  textAnchor="middle"
                  fill="#fda4af"
                  fontSize={32}
                  fontWeight="bold"
                  fontFamily="monospace"
                >
                  {r.name}
                </text>
              </g>
            ))}

            {/* Clickable Door Lock Badges on Blueprint */}
            {LOCKABLE_ROOMS.map((rId) => {
              const room = ROOM_BY_ID[rId];
              if (!room) return null;
              const cd = view.doorCooldowns[rId] ?? 0;
              const cx = room.rect.x + room.rect.w - 58;
              const cy = room.rect.y + room.rect.h - 58;
              return (
                <g
                  key={rId}
                  onClick={() => {
                    if (cd > 0) return;
                    onLockDoor(rId);
                    onClose();
                  }}
                  style={{ cursor: cd > 0 ? 'not-allowed' : 'pointer', opacity: cd > 0 ? 0.45 : 1 }}
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={44}
                    fill={cd > 0 ? '#1f2937' : '#881337'}
                    stroke="#fda4af"
                    strokeWidth={6}
                  />
                  <text
                    x={cx}
                    y={cy + 12}
                    textAnchor="middle"
                    fill="#fff"
                    fontSize={cd > 0 ? 28 : 36}
                    fontWeight="900"
                  >
                    {cd > 0 ? `${Math.ceil(cd)}s` : '🔒'}
                  </text>
                </g>
              );
            })}

            {/* Clickable Critical Sabotage Nodes on Blueprint */}
            {sabNodes.map((node) => {
              const room = ROOM_BY_ID[node.roomId];
              if (!room) return null;
              const cx = room.rect.x + room.rect.w / 2;
              const cy = room.rect.y + room.rect.h / 2 + 24;
              return (
                <g
                  key={node.kind}
                  onClick={() => {
                    if (sabBlocked) return;
                    onSabotage(node.kind);
                    onClose();
                  }}
                  style={{
                    cursor: sabBlocked ? 'not-allowed' : 'pointer',
                    opacity: sabBlocked ? 0.4 : 1,
                  }}
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={62}
                    fill="#e11d48"
                    stroke="#fef08a"
                    strokeWidth={8}
                  />
                  <text x={cx} y={cy + 4} textAnchor="middle" fill="#fff" fontSize={46}>
                    {node.icon}
                  </text>
                  <text
                    x={cx}
                    y={cy + 40}
                    textAnchor="middle"
                    fill="#fef08a"
                    fontSize={22}
                    fontWeight="900"
                    fontFamily="monospace"
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Quick Fallback Action Row */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {sabNodes.map((s) => (
              <button
                key={s.kind}
                type="button"
                disabled={sabBlocked}
                onClick={() => {
                  onSabotage(s.kind);
                  onClose();
                }}
                className="rounded-lg border border-rose-500/60 bg-rose-950/70 px-3 py-1.5 font-mono text-xs font-black text-rose-100 hover:bg-rose-800 disabled:opacity-40 cursor-pointer"
              >
                {s.icon} {s.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <DoorClosed className="h-3.5 w-3.5 text-rose-400" />
            {LOCKABLE_ROOMS.map((rId) => {
              const cd = view.doorCooldowns[rId] ?? 0;
              return (
                <button
                  key={rId}
                  type="button"
                  disabled={cd > 0}
                  onClick={() => {
                    onLockDoor(rId);
                    onClose();
                  }}
                  className="rounded-md border border-rose-800/70 bg-black/60 px-2 py-1 text-[11px] font-bold text-rose-200 hover:border-rose-400 disabled:opacity-40 cursor-pointer"
                >
                  {ROOM_BY_ID[rId]?.name}
                  {cd > 0 ? ` (${Math.ceil(cd)}s)` : ''}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

/** 5. SHAPESHIFTER DISGUISE MODAL (With Real Astronaut Portraits) */
export const ShapeshiftModal: React.FC<{
  view: PublicAmongView;
  onShift: (targetId: string | null) => void;
  onClose: () => void;
}> = ({ view, onShift, onClose }) => {
  const targets = view.actors.filter((a) => a.alive && a.id !== view.myId);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c0212]/85 p-4 backdrop-blur-md">
      <div className="w-full max-w-lg rounded-2xl border-2 border-fuchsia-400/60 bg-[#120718] p-5 text-white shadow-[0_0_50px_rgba(217,70,239,0.28)]">
        <div className="mb-3 flex items-center justify-between border-b border-fuchsia-900/70 pb-2.5">
          <div className="flex items-center gap-2 font-mono text-sm font-black text-fuchsia-300">
            <Sparkles className="h-4 w-4" /> ŞEKİL DEĞİŞTİR (20 sn Kılık Değiştir)
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-fuchsia-950 p-1.5 text-fuchsia-200 hover:bg-fuchsia-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {targets.map((a) => {
            const col = COLOR_BY_ID[a.colorId] ?? COLOR_BY_ID.red;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  onShift(a.id);
                  onClose();
                }}
                className="flex items-center gap-2.5 rounded-xl border border-fuchsia-500/35 bg-black/55 p-2 text-left transition hover:border-fuchsia-300 hover:bg-fuchsia-950/50 cursor-pointer"
              >
                <div className="rounded-lg border border-white/15 bg-[#09030f] p-0.5">
                  <MiniAstronautCanvas
                    colorId={a.colorId}
                    hatId={a.hatId}
                    alive={true}
                    size={38}
                  />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-extrabold text-white">{a.name}</div>
                  <div className="text-[10px] font-bold" style={{ color: col.body }}>
                    {col.name}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        {view.myDisguiseEndsAt && (
          <button
            type="button"
            onClick={() => {
              onShift(null);
              onClose();
            }}
            className="mt-3 w-full rounded-xl border border-fuchsia-400/60 bg-fuchsia-950/80 py-2.5 text-xs font-black text-fuchsia-200 hover:bg-fuchsia-900 cursor-pointer"
          >
            Orijinal Kılığına Dön
          </button>
        )}
      </div>
    </div>
  );
};

/** 6. SPACE EJECTION CINEMATIC OVERLAY (Multi-layer Starfield + Typewriter Reveal) */
export const EjectionOverlay: React.FC<{ view: PublicAmongView }> = ({ view }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ej = view.ejection;
  const [typedCount, setTypedCount] = useState(0);

  useEffect(() => {
    if (!ej) return;
    setTypedCount(0);
    const fullLen = ej.reasonText.length;
    const iv = window.setInterval(() => {
      setTypedCount((n) => {
        if (n >= fullLen) {
          window.clearInterval(iv);
          return fullLen;
        }
        const ch = ej.reasonText[n];
        if (ch && ch !== ' ') amongAudio.playTypewriterTick();
        return n + 1;
      });
    }, 42);
    return () => window.clearInterval(iv);
  }, [ej?.reasonText]);

  useEffect(() => {
    if (!ej) return;
    let rafId = 0;
    const start = performance.now();
    const draw = () => {
      rafId = window.requestAnimationFrame(draw);
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const t = (performance.now() - start) / 1000;

      const bg = ctx.createRadialGradient(c.width * 0.5, c.height * 0.5, 40, c.width * 0.5, c.height * 0.5, c.width * 0.7);
      bg.addColorStop(0, '#07111f');
      bg.addColorStop(1, '#010307');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, c.width, c.height);

      for (let i = 0; i < 110; i++) {
        const speed = 14 + (i % 5) * 14;
        const sx = ((i * 197 - t * speed) % c.width + c.width) % c.width;
        const sy = (i * 89) % c.height;
        const r = i % 7 === 0 ? 2.4 : 1.3;
        ctx.fillStyle = i % 9 === 0 ? 'rgba(186,230,253,0.9)' : 'rgba(255,255,255,0.72)';
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (ej.ejectedColorId && ej.ejectedName) {
        const px = -50 + Math.min(1.22, t / 4.2) * (c.width + 110);
        const py = c.height * 0.48 + Math.sin(t * 2.5) * 20;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(t * 2.4);
        ctx.scale(1.35, 1.35);
        drawAstronaut(ctx, 0, 0, {
          colorId: ej.ejectedColorId,
          hatId: ej.ejectedHatId ?? 'none',
          name: '',
          facing: 1,
          walkPhase: 0,
          moving: false,
          alive: true,
          simTime: t,
          hideName: true,
        });
        ctx.restore();
      }
    };
    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [ej?.ejectedId, ej?.ejectedColorId, ej?.ejectedHatId, ej?.ejectedName, ej?.reasonText]);

  if (!ej) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#010307] p-4">
      <div className="relative w-full max-w-3xl overflow-hidden rounded-2xl border-2 border-sky-500/30 shadow-[0_0_60px_rgba(14,165,233,0.18)]">
        <canvas ref={canvasRef} width={820} height={370} className="block w-full" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_58%,rgba(0,0,0,0.72)_100%)]" />
      </div>
      <div className="mt-6 min-h-[2.5rem] text-center font-mono text-lg sm:text-2xl font-black tracking-wide text-white">
        {ej.reasonText.slice(0, typedCount)}
        <span className="ml-0.5 inline-block h-5 w-2 bg-sky-400 align-middle animate-pulse" />
      </div>
    </div>
  );
};
