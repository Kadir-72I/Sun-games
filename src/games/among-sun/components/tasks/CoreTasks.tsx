import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Cloud, Folder } from 'lucide-react';
import { getRecommended2dDpr } from '../../../../engine/gpuPerf';
import { amongAudio } from '../../audio';
import { COLOR_BY_ID } from '../../constants';
import { drawAstronaut } from '../../renderer';

/* =========================================================================
 * SHARED MINI ANIMATED ASTRONAUT & EKG HELPERS
 * ========================================================================= */

const MiniAnimatedCrew: React.FC<{
  colorId: string;
  moving: boolean;
  scanning?: boolean;
  size?: number;
}> = ({ colorId, moving, scanning = false, size = 56 }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let rafId = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
      const c = ref.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const t = (now - t0) / 1000;
      const dpr = getRecommended2dDpr();
      if (c.width !== size * dpr || c.height !== size * dpr) {
        c.width = size * dpr;
        c.height = size * dpr;
      }
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.translate(size / 2, size * 0.66);
      const sc = size / 56;
      ctx.scale(sc, sc);
      drawAstronaut(ctx, 0, 0, {
        colorId,
        hatId: 'none',
        name: '',
        facing: 1,
        walkPhase: moving ? t * 14 : 0,
        moving,
        alive: true,
        medbayScanning: scanning,
        simTime: t,
        hideName: true,
      });
      ctx.restore();
    };
    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [colorId, moving, scanning, size]);

  return <canvas ref={ref} style={{ width: size, height: size }} className="block" />;
};

const MedbayEkgCanvas: React.FC = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let rafId = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
      const c = ref.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const t = (now - t0) / 1000;
      const W = c.width;
      const H = c.height;
      ctx.fillStyle = '#041210';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(45,212,191,0.16)';
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 22) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y < H; y += 18) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let x = 0; x < W; x += 2) {
        const phase = ((x / 76 + t * 2.0) % 1 + 1) % 1;
        let y = H / 2;
        if (phase > 0.34 && phase < 0.42) y -= 5 * Math.sin(((phase - 0.34) / 0.08) * Math.PI);
        else if (phase >= 0.46 && phase < 0.5) y += 7;
        else if (phase >= 0.5 && phase < 0.55) y -= 22;
        else if (phase >= 0.55 && phase < 0.6) y += 11;
        else if (phase >= 0.66 && phase < 0.76) y -= 7 * Math.sin(((phase - 0.66) / 0.1) * Math.PI);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);
  return (
    <canvas
      ref={ref}
      width={260}
      height={58}
      className="block w-full rounded-lg border-2 border-[#151B22] bg-[#041210] shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)]"
    />
  );
};

/* =========================================================================
 * 1) KABLOLARI BAĞLA (fix_wiring — Reference Image 1 Top-Left)
 * Copper-clamped terminals, real Pointer Events Bezier sagging wire drag,
 * electric spark bursts, and right-side green status LEDs!
 * ========================================================================= */

const WIRE_COLORS = [
  { id: 'red', hex: '#D93B3B', hi: '#FCA5A5', dark: '#7F1D1D', label: 'Kırmızı' },
  { id: 'blue', hex: '#3574D6', hi: '#93C5FD', dark: '#1E3A8A', label: 'Mavi' },
  { id: 'yellow', hex: '#E6B82E', hi: '#FEF08A', dark: '#854D0E', label: 'Sarı' },
  { id: 'magenta', hex: '#C93BA8', hi: '#F5A3E4', dark: '#701A5D', label: 'Pembe' },
];

export const FixWiringTask: React.FC<{ taskId: string; onDone: () => void }> = ({
  taskId,
  onDone,
}) => {
  const rightOrder = useMemo(() => {
    const arr = [...WIRE_COLORS];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }, [taskId]);

  const [connected, setConnected] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [sparkId, setSparkId] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ colorId: string; x: number; y: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const sparkTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (sparkTimerRef.current !== null) window.clearTimeout(sparkTimerRef.current);
    };
  }, []);

  const rowY = [46, 114, 182, 250];
  const leftAnchorX = 82;
  const rightAnchorX = 398;

  const tryConnect = (leftId: string, rightId: string) => {
    if (leftId === rightId && !connected.includes(rightId)) {
      amongAudio.playWireSnap();
      setSparkId(rightId);
      if (sparkTimerRef.current !== null) window.clearTimeout(sparkTimerRef.current);
      sparkTimerRef.current = window.setTimeout(() => {
        sparkTimerRef.current = null;
        setSparkId(null);
      }, 380);
      const next = [...connected, rightId];
      setConnected(next);
      setSelected(null);
      if (next.length === WIRE_COLORS.length) onDone();
    } else if (leftId !== rightId) {
      amongAudio.playErrorBuzz();
      setSelected(null);
    }
  };

  const getSvgCoords = (clientX: number, clientY: number) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return { x: 240, y: 150 };
    return {
      x: ((clientX - rect.left) / rect.width) * 480,
      y: ((clientY - rect.top) / rect.height) * 296,
    };
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between font-mono text-[11px] font-bold text-slate-300">
        <span>Soldaki bakır kelepçeden tutup sağdaki eşleşen yuvaya sürükle</span>
        <span className="text-emerald-300">{connected.length} / 4</span>
      </div>

      <div
        ref={boxRef}
        onPointerMove={(e) => {
          if (!drag) return;
          const pt = getSvgCoords(e.clientX, e.clientY);
          setDrag({ ...drag, x: pt.x, y: pt.y });
        }}
        onPointerUp={(e) => {
          if (!drag) return;
          const pt = getSvgCoords(e.clientX, e.clientY);
          // Check proximity to right sockets
          let hitIdx = -1;
          for (let i = 0; i < rightOrder.length; i++) {
            if (Math.hypot(pt.x - rightAnchorX, pt.y - rowY[i]) <= 52) {
              hitIdx = i;
              break;
            }
          }
          if (hitIdx >= 0) {
            tryConnect(drag.colorId, rightOrder[hitIdx].id);
          }
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
        className="relative h-[296px] w-full overflow-hidden rounded-xl border-2 border-[#151B22] touch-none select-none"
        style={{
          background: 'linear-gradient(180deg, #626E7C 0%, #4E5966 55%, #414B57 100%)',
          boxShadow: 'inset 0 6px 18px rgba(0,0,0,0.55)',
        }}
      >
        {/* Subtle recessed industrial metal seams */}
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-[#151B22]/30" />
        <div className="pointer-events-none absolute inset-y-0 left-[94px] w-px bg-[#151B22]/35" />
        <div className="pointer-events-none absolute inset-y-0 right-[94px] w-px bg-[#151B22]/35" />

        {/* SVG Cable Layer (Sagging Insulated Bezier Wires + Sparks!) */}
        <svg viewBox="0 0 480 296" className="pointer-events-none absolute inset-0 h-full w-full">
          {/* Connected Wires */}
          {connected.map((cid) => {
            const w = WIRE_COLORS.find((c) => c.id === cid)!;
            const li = WIRE_COLORS.findIndex((c) => c.id === cid);
            const ri = rightOrder.findIndex((c) => c.id === cid);
            const y1 = rowY[li];
            const y2 = rowY[ri];
            const sag = 18 + Math.abs(y2 - y1) * 0.1;
            const d = `M ${leftAnchorX} ${y1} C ${leftAnchorX + 105} ${y1 + sag}, ${rightAnchorX - 105} ${y2 + sag}, ${rightAnchorX} ${y2}`;
            return (
              <g key={cid}>
                <path d={d} stroke="rgba(0,0,0,0.48)" strokeWidth="14" fill="none" strokeLinecap="round" transform="translate(0,4)" />
                <path d={d} stroke="#151B22" strokeWidth="13.5" fill="none" strokeLinecap="round" />
                <path d={d} stroke={w.hex} strokeWidth="9.5" fill="none" strokeLinecap="round" />
                <path d={d} stroke={w.hi} strokeWidth="2.4" strokeOpacity="0.65" fill="none" strokeLinecap="round" transform="translate(0,-1.8)" />
                {/* Electric Spark burst when snapped */}
                {sparkId === cid && (
                  <g transform={`translate(${rightAnchorX - 4}, ${y2})`}>
                    {[0, 45, 90, 135, 180, 225, 270, 315].map((ang) => {
                      const rad = (ang * Math.PI) / 180;
                      return (
                        <line
                          key={ang}
                          x1={Math.cos(rad) * 5}
                          y1={Math.sin(rad) * 5}
                          x2={Math.cos(rad) * 20}
                          y2={Math.sin(rad) * 20}
                          stroke="#FEF08A"
                          strokeWidth="2.6"
                          strokeLinecap="round"
                        />
                      );
                    })}
                    <circle r="7" fill="#FFFFFF" />
                  </g>
                )}
              </g>
            );
          })}

          {/* Active Dragging Wire */}
          {drag && (() => {
            const w = WIRE_COLORS.find((c) => c.id === drag.colorId)!;
            const li = WIRE_COLORS.findIndex((c) => c.id === drag.colorId);
            const y1 = rowY[li];
            const midX = (leftAnchorX + drag.x) / 2;
            const sag = Math.min(34, Math.abs(drag.x - leftAnchorX) * 0.14 + 12);
            const d = `M ${leftAnchorX} ${y1} C ${midX} ${y1 + sag}, ${midX} ${drag.y + sag}, ${drag.x} ${drag.y}`;
            return (
              <g>
                <path d={d} stroke="rgba(0,0,0,0.45)" strokeWidth="14" fill="none" strokeLinecap="round" transform="translate(0,4)" />
                <path d={d} stroke="#151B22" strokeWidth="13.5" fill="none" strokeLinecap="round" />
                <path d={d} stroke={w.hex} strokeWidth="9.5" fill="none" strokeLinecap="round" />
                <path d={d} stroke={w.hi} strokeWidth="2.4" strokeOpacity="0.7" fill="none" strokeLinecap="round" transform="translate(0,-1.8)" />
                {/* Stripped glowing copper tip */}
                <circle cx={drag.x} cy={drag.y} r="6" fill="#F59E0B" stroke="#151B22" strokeWidth="2" />
                <circle cx={drag.x} cy={drag.y} r="10" fill="rgba(254,240,138,0.3)" />
              </g>
            );
          })()}
        </svg>

        {/* Left Copper-Clamped Wire Terminals */}
        {WIRE_COLORS.map((w, i) => {
          const isDone = connected.includes(w.id);
          const isActive = drag?.colorId === w.id || selected === w.id;
          return (
            <button
              key={w.id}
              type="button"
              disabled={isDone}
              onPointerDown={(e) => {
                if (isDone) return;
                e.preventDefault();
                boxRef.current?.setPointerCapture(e.pointerId);
                setSelected(w.id);
                const pt = getSvgCoords(e.clientX, e.clientY);
                setDrag({ colorId: w.id, x: pt.x, y: pt.y });
                amongAudio.playClick();
              }}
              style={{ top: rowY[i] - 21 }}
              className={`absolute left-1.5 flex h-[42px] w-[82px] items-center justify-between rounded-r-md border-2 border-[#151B22] pr-1.5 pl-1 transition cursor-grab active:cursor-grabbing ${
                isActive ? 'ring-2 ring-amber-300 brightness-110' : ''
              }`}
            >
              {/* Colored wire jacket coming out of wall */}
              <span
                className="h-3.5 w-8 rounded-l-sm border-y-2 border-[#151B22]"
                style={{ background: `linear-gradient(180deg, ${w.hi} 0%, ${w.hex} 45%, ${w.dark} 100%)` }}
              />
              {/* Copper Clamp Bracket */}
              <span
                className="flex h-8 w-7 flex-col items-center justify-between rounded-sm border-2 border-[#151B22] py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]"
                style={{ background: 'linear-gradient(180deg, #D98A54 0%, #B46330 60%, #8A451C 100%)' }}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#3D1D0A]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#3D1D0A]" />
              </span>
            </button>
          );
        })}

        {/* Right Color-Coded Sockets + Glowing Green Status LEDs */}
        {rightOrder.map((w, i) => {
          const isDone = connected.includes(w.id);
          return (
            <button
              key={w.id}
              type="button"
              disabled={isDone}
              onClick={() => {
                if (selected && !isDone) tryConnect(selected, w.id);
              }}
              style={{ top: rowY[i] - 21 }}
              className="absolute right-1.5 flex h-[42px] w-[86px] items-center justify-between rounded-l-md border-2 border-[#151B22] bg-gradient-to-b from-[#7E8C9C] to-[#576473] px-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] cursor-pointer"
            >
              {/* Status LED (bright emerald green when connected!) */}
              <span
                className={`h-3 w-3 rounded-full border border-[#151B22] transition-all ${
                  isDone
                    ? 'bg-[#4ADE80] shadow-[0_0_10px_#4ADE80]'
                    : 'bg-[#2C3540]'
                }`}
              />
              {/* Recessed copper terminal ring */}
              <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#151B22] bg-[#8E5B32] shadow-inner">
                <span className="h-2.5 w-2.5 rounded-full bg-[#1C1410]" />
              </span>
              {/* Color identifier badge */}
              <span
                className="h-4 w-4 rounded-full border-2 border-[#151B22]"
                style={{ background: w.hex }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* =========================================================================
 * 2) KART OKUT (swipe_card — Reference Image 1 Top-Right)
 * Beige-slate metal card reader, retro green LCD, red/green LEDs,
 * stitched brown leather wallet + ID card pop-out, real Pointer speed check!
 * ========================================================================= */

export const SwipeCardTask: React.FC<{
  playerColorId?: string;
  playerName?: string;
  onDone: () => void;
}> = ({ playerColorId = 'cyan', playerName = 'ASTRONOT', onDone }) => {
  const [cardOut, setCardOut] = useState(false);
  const [pct, setPct] = useState(0);
  const pctRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const startMsRef = useRef<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'ok' | 'err'>('idle');
  const [lcdText, setLcdText] = useState('CÜZDANDAN KARTI ÇIKAR');
  const trackRef = useRef<HTMLDivElement>(null);

  const finishSwipe = (endPct: number) => {
    setDragging(false);
    const startMs = startMsRef.current;
    startMsRef.current = null;
    if (endPct < 80) {
      setStatus('err');
      setLcdText('EKSİK OKUTMA • TEKRAR');
      amongAudio.playCardSwipe(false);
      pctRef.current = 0;
      setPct(0);
      return;
    }
    const sec = (Date.now() - (startMs ?? Date.now())) / 1000;
    if (sec < 0.45) {
      setStatus('err');
      setLcdText('ÇOK HIZLI! YAVAŞ ÇEK');
      amongAudio.playCardSwipe(false);
      pctRef.current = 0;
      setPct(0);
    } else if (sec > 1.35) {
      setStatus('err');
      setLcdText('ÇOK YAVAŞ! AKICI ÇEK');
      amongAudio.playCardSwipe(false);
      pctRef.current = 0;
      setPct(0);
    } else {
      setStatus('ok');
      setLcdText('OKUNDU • TAMAMLANDI ✓');
      amongAudio.playCardSwipe(true);
      onDone();
    }
  };

  return (
    <div className="space-y-3">
      {/* Upper Card Reader Slot Housing */}
      <div
        className="rounded-xl border-2 border-[#151B22] p-3"
        style={{
          background: 'linear-gradient(180deg, #C0B5A0 0%, #A39884 100%)',
          boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.4), inset 0 -2px 0 rgba(0,0,0,0.25)',
        }}
      >
        {/* Direction Arrows + Deep Dark Swipe Track */}
        <div className="flex items-center gap-2">
          <span className="font-mono text-base font-black text-[#3B362D]">➔</span>
          <div
            ref={trackRef}
            onPointerDown={(e) => {
              if (!cardOut || status === 'ok') return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
              setStatus('idle');
              setLcdText('OKUNUYOR...');
              startMsRef.current = Date.now();
              const r = e.currentTarget.getBoundingClientRect();
              const p = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
              pctRef.current = p;
              setPct(p);
            }}
            onPointerMove={(e) => {
              if (!dragging || !trackRef.current) return;
              const r = trackRef.current.getBoundingClientRect();
              const p = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
              pctRef.current = p;
              setPct(p);
            }}
            onPointerUp={() => {
              if (!dragging) return;
              finishSwipe(pctRef.current);
            }}
            onPointerCancel={() => {
              if (!dragging) return;
              finishSwipe(pctRef.current);
            }}
            className={`relative h-14 flex-1 rounded-lg border-2 border-[#151B22] bg-[#1C2128] shadow-[inset_0_5px_12px_rgba(0,0,0,0.85)] touch-none ${
              cardOut ? 'cursor-grab active:cursor-grabbing' : 'opacity-80'
            }`}
          >
            {/* Dark magnetic slot groove */}
            <div className="pointer-events-none absolute inset-x-3 top-1/2 h-3 -translate-y-1/2 rounded-sm bg-[#090B0E] border border-white/10" />

            {/* Sliding Astronaut ID Card inside slot */}
            {cardOut && (
              <div
                style={{ left: `calc(${pct * 0.72}% + 6px)` }}
                className={`pointer-events-none absolute top-1 flex h-11 w-[112px] items-center gap-1.5 rounded-md border-2 border-[#151B22] bg-gradient-to-b from-[#F8FAFC] to-[#DCE7F2] px-1.5 shadow-[0_4px_8px_rgba(0,0,0,0.5)] ${
                  dragging ? '' : 'transition-all duration-300'
                }`}
              >
                <div className="h-8 w-8 shrink-0 overflow-hidden rounded border border-[#151B22]/40 bg-[#C7D7E8]">
                  <MiniAnimatedCrew colorId={playerColorId} moving={false} size={32} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate rounded-xs bg-[#2B6CB0] px-1 py-0.5 text-[7px] font-black text-white">
                    {playerName.toUpperCase().slice(0, 10)}
                  </div>
                  <div className="mt-1 flex gap-0.5">
                    <span className="h-2 w-3 rounded-[1px] bg-[#D8A62E]" />
                    <span className="h-2 flex-1 bg-[repeating-linear-gradient(90deg,#1E293B_0px,#1E293B_1.5px,transparent_1.5px,transparent_3px)]" />
                  </div>
                </div>
              </div>
            )}
          </div>
          <span className="font-mono text-base font-black text-[#3B362D]">⬅</span>
        </div>

        {/* Retro Green LCD Readout + Green/Red Status LEDs */}
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="flex-1 rounded-md border-2 border-[#151B22] bg-[#5E8C62] px-3 py-1.5 font-mono text-xs font-black tracking-wide text-[#0F2413] shadow-[inset_0_3px_6px_rgba(0,0,0,0.45)]">
            {lcdText}
          </div>
          <div className="flex items-center gap-2.5 pr-1">
            <div className="flex flex-col items-center">
              <span className="font-mono text-[8px] font-black text-[#2C2820]">OK</span>
              <span
                className={`h-4 w-4 rounded-full border-2 border-[#151B22] transition-all ${
                  status === 'ok'
                    ? 'bg-[#4ADE80] shadow-[0_0_12px_#4ADE80]'
                    : 'bg-[#2C4731]'
                }`}
              />
            </div>
            <div className="flex flex-col items-center">
              <span className="font-mono text-[8px] font-black text-[#2C2820]">HATA</span>
              <span
                className={`h-4 w-4 rounded-full border-2 border-[#151B22] transition-all ${
                  status === 'err'
                    ? 'bg-[#EF4444] shadow-[0_0_12px_#EF4444]'
                    : 'bg-[#4F2525]'
                }`}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Stitched Brown Leather Wallet */}
      <div className="relative mx-auto flex h-[112px] w-full max-w-[340px] items-end justify-center pt-5">
        {/* Leather Wallet Body */}
        <div
          className="relative flex h-[86px] w-full items-center justify-between rounded-xl border-[2.5px] border-[#1B1410] px-4 shadow-[0_6px_14px_rgba(0,0,0,0.45),inset_0_2px_0_rgba(255,255,255,0.18)]"
          style={{
            background: 'linear-gradient(180deg, #8A5B3A 0%, #6A4328 100%)',
          }}
        >
          {/* Dashed stitching border */}
          <div className="pointer-events-none absolute inset-1.5 rounded-lg border border-dashed border-[#D6A880]/45" />
          {/* Left decorative card pocket */}
          <div className="relative h-12 w-28 rounded-md border-2 border-[#1B1410] bg-[#55341E] p-1.5">
            <div className="h-3 w-full rounded-xs bg-[#CBD5E1]/75" />
            <div className="mt-1 h-4 w-20 rounded-xs bg-[#4A759E]/80" />
          </div>
          {/* Right ID Card Pocket (click to pull card up into slot!) */}
          <div className="relative flex h-12 w-32 items-end justify-center rounded-md border-2 border-[#1B1410] bg-[#55341E]">
            {!cardOut ? (
              <button
                type="button"
                onClick={() => {
                  amongAudio.playClick();
                  setCardOut(true);
                  setLcdText('LÜTFEN KARTI ÇEKİN (0.5-1.3sn)');
                }}
                className="group -mb-1 -translate-y-4 rotate-2 rounded-md border-2 border-[#151B22] bg-gradient-to-b from-[#F8FAFC] to-[#DBEAFE] px-2.5 py-1.5 text-left shadow-[0_6px_12px_rgba(0,0,0,0.45)] transition hover:-translate-y-6 hover:rotate-0 cursor-pointer"
              >
                <div className="rounded-xs bg-[#2B6CB0] px-1.5 py-0.5 font-mono text-[8px] font-black text-white">
                  ASTRONOT KİMLİĞİ
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <div className="h-6 w-6 rounded-xs border border-[#151B22]/30 bg-[#BFDBFE] flex items-center justify-center text-[10px]">
                    🧑‍🚀
                  </div>
                  <div className="text-[8px] font-black text-[#1E293B]">
                    TIKLA &amp; ÇIKAR
                  </div>
                </div>
              </button>
            ) : (
              <span className="pb-2 font-mono text-[9px] font-bold text-[#D6A880]/70">
                KART YARIKTA ▲
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
 * 3) DİSTRİBÜTÖRÜ KALİBRE ET (calibrate_distributor — Image 1 Bottom-Right)
 * 3 stacked rotating rings (Yellow, Blue, Cyan), segmented power bars,
 * recessed red physical push buttons & status LEDs!
 * ========================================================================= */

export const DistributorTask: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [stage, setStage] = useState(0);
  const [angles, setAngles] = useState([0, 130, 250]);
  const [errFlash, setErrFlash] = useState(false);
  const anglesRef = useRef([0, 130, 250]);
  const stageRef = useRef(0);
  const errTimerRef = useRef<number | null>(null);
  stageRef.current = stage;

  useEffect(() => {
    return () => {
      if (errTimerRef.current !== null) window.clearTimeout(errTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const speeds = [165, 215, 265];
    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const cur = stageRef.current;
      const next = anglesRef.current.map((a, i) =>
        i === cur ? (a + speeds[i] * dt) % 360 : a,
      );
      anglesRef.current = next;
      setAngles(next);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const ringSpec = [
    { color: '#FACC15', glow: 'rgba(250,204,21,0.55)', seg: '#EAB308' },
    { color: '#3B82F6', glow: 'rgba(59,130,246,0.55)', seg: '#2563EB' },
    { color: '#22D3EE', glow: 'rgba(34,211,238,0.55)', seg: '#06B6D4' },
  ];

  const handlePress = (idx: number) => {
    if (idx !== stage) return;
    const a = anglesRef.current[stage];
    const dist = Math.min(a, 360 - a);
    if (dist <= 30) {
      amongAudio.playDistributorLock(true);
      const next = stage + 1;
      setStage(next);
      if (next >= 3) onDone();
    } else {
      amongAudio.playDistributorLock(false);
      setErrFlash(true);
      setStage(0);
      if (errTimerRef.current !== null) window.clearTimeout(errTimerRef.current);
      errTimerRef.current = window.setTimeout(() => {
        errTimerRef.current = null;
        setErrFlash(false);
      }, 320);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="font-mono text-[11px] font-bold text-slate-300">
        Halka çentiği sağdaki hizalama çizgisine geldiğinde kırmızı düğmeye bas!
      </div>
      <div
        className={`space-y-3 rounded-xl border-2 border-[#151B22] p-3 transition-colors ${
          errFlash ? 'bg-[#3D151B]' : 'bg-[#26303B]'
        }`}
        style={{ boxShadow: 'inset 0 4px 12px rgba(0,0,0,0.55)' }}
      >
        {[0, 1, 2].map((i) => {
          const locked = i < stage;
          const active = i === stage;
          const ang = angles[i];
          const inZone = active && Math.min(ang, 360 - ang) <= 30;
          const spec = ringSpec[i];
          const activeSegs = locked
            ? 8
            : active
              ? Math.max(1, Math.round(((180 - Math.min(ang, 360 - ang)) / 180) * 8))
              : 1;

          return (
            <div
              key={i}
              className="flex items-center justify-between gap-3 rounded-lg border-2 border-[#151B22] bg-[#1E2630] px-3 py-2"
            >
              {/* Mechanical Rotating Calibration Ring */}
              <div className="relative h-16 w-16 shrink-0">
                <svg viewBox="0 0 64 64" className="h-16 w-16">
                  {/* Outer metal ring housing */}
                  <circle cx="32" cy="32" r="28" fill="#141A22" stroke="#475569" strokeWidth="2.5" />
                  {/* Rotating colored calibration arc + pointer notch */}
                  <g transform={`rotate(${locked ? 0 : ang} 32 32)`}>
                    <circle
                      cx="32"
                      cy="32"
                      r="21"
                      fill="none"
                      stroke={spec.color}
                      strokeWidth="7"
                      strokeDasharray="106 26"
                      strokeLinecap="round"
                    />
                    <rect x="44" y="29" width="14" height="6" rx="2" fill="#FFFFFF" stroke="#151B22" strokeWidth="1.5" />
                  </g>
                  {/* Brushed steel center hub */}
                  <circle cx="32" cy="32" r="11" fill="#5B6978" stroke="#151B22" strokeWidth="2" />
                  <circle cx="32" cy="32" r="4" fill="#2A333E" />
                </svg>
                {/* Right target alignment notch */}
                <span
                  className={`absolute -right-1 top-1/2 h-4 w-2 -translate-y-1/2 rounded-xs border border-[#151B22] ${
                    locked || inZone ? 'bg-[#4ADE80] shadow-[0_0_8px_#4ADE80]' : 'bg-[#64748B]'
                  }`}
                />
              </div>

              {/* Segmented Horizontal Power Bar */}
              <div className="flex h-7 flex-1 items-center gap-1 rounded-md border-2 border-[#151B22] bg-[#10151C] p-1">
                {Array.from({ length: 8 }, (_, sIdx) => (
                  <span
                    key={sIdx}
                    className="h-full flex-1 rounded-[2px] transition-colors"
                    style={{
                      background: sIdx < activeSegs ? spec.seg : '#222B36',
                      boxShadow: sIdx < activeSegs ? `0 0 6px ${spec.glow}` : 'none',
                    }}
                  />
                ))}
              </div>

              {/* Recessed Physical Red Push Button + Status LED */}
              <div className="flex items-center gap-2 rounded-lg border-2 border-[#151B22] bg-[#36414F] px-2.5 py-1.5">
                <button
                  type="button"
                  disabled={!active}
                  onClick={() => handlePress(i)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border-[2.5px] border-[#151B22] transition cursor-pointer active:translate-y-0.5 disabled:opacity-45 ${
                    locked
                      ? 'bg-gradient-to-b from-[#34D399] to-[#15803D]'
                      : inZone
                        ? 'bg-gradient-to-b from-[#F87171] to-[#B91C1C] shadow-[0_0_16px_rgba(248,113,113,0.75)]'
                        : 'bg-gradient-to-b from-[#DC2626] to-[#7F1D1D] shadow-[inset_0_2px_0_rgba(255,255,255,0.35),0_2px_0_#151B22]'
                  }`}
                  aria-label={`Halka ${i + 1} Kilitle`}
                >
                  <span className="h-5 w-5 rounded-full bg-white/15" />
                </button>
                <span
                  className={`h-3 w-3 rounded-full border border-[#151B22] ${
                    locked
                      ? 'bg-[#4ADE80] shadow-[0_0_8px_#4ADE80]'
                      : active
                        ? 'bg-[#EF4444] animate-pulse'
                        : 'bg-[#1E2630]'
                  }`}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* =========================================================================
 * 4) REAKTÖRÜ BAŞLAT (start_reactor — Reference Image 2 Top-Right)
 * 5 round top green stage LEDs, left dark cyan CRT 3x3 display,
 * right 3x3 embossed physical metallic square buttons!
 * ========================================================================= */

export const StartReactorTask: React.FC<{ taskId: string; onDone: () => void }> = ({
  taskId,
  onDone,
}) => {
  const seq = useMemo(
    () => Array.from({ length: 5 }, () => Math.floor(Math.random() * 9)),
    [taskId],
  );
  const [round, setRound] = useState(1);
  const [replayKey, setReplayKey] = useState(0);
  const [flashIdx, setFlashIdx] = useState<number | null>(null);
  const [pressedIdx, setPressedIdx] = useState<number | null>(null);
  const [input, setInput] = useState<number[]>([]);
  const [showing, setShowing] = useState(true);
  const [errFlash, setErrFlash] = useState(false);
  const padTimersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const timers = padTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  const schedulePadTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      padTimersRef.current.delete(id);
      fn();
    }, ms);
    padTimersRef.current.add(id);
  };

  useEffect(() => {
    let alive = true;
    setShowing(true);
    setInput([]);
    const timers: number[] = [];
    for (let i = 0; i < round; i++) {
      timers.push(
        window.setTimeout(() => {
          if (!alive) return;
          setFlashIdx(seq[i]);
          amongAudio.playManifoldBeep(seq[i] + 1);
        }, 360 + i * 460),
      );
      timers.push(
        window.setTimeout(() => {
          if (alive) setFlashIdx(null);
        }, 650 + i * 460),
      );
    }
    timers.push(
      window.setTimeout(() => {
        if (alive) setShowing(false);
      }, 420 + round * 460),
    );
    return () => {
      alive = false;
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [round, seq, replayKey]);

  const handlePadPress = (idx: number) => {
    if (showing || errFlash) return;
    setPressedIdx(idx);
    schedulePadTimer(() => setPressedIdx(null), 150);
    const expected = seq[input.length];
    if (idx === expected) {
      amongAudio.playManifoldBeep(idx + 1);
      const next = [...input, idx];
      setInput(next);
      if (next.length === round) {
        if (round >= 5) {
          onDone();
        } else {
          schedulePadTimer(() => setRound((r) => r + 1), 360);
        }
      }
    } else {
      amongAudio.playErrorBuzz();
      setErrFlash(true);
      setInput([]);
      schedulePadTimer(() => {
        setErrFlash(false);
        setReplayKey((k) => k + 1);
      }, 480);
    }
  };

  return (
    <div className="space-y-3">
      {/* Top 5 Round Green Stage LEDs */}
      <div className="flex items-center justify-center gap-3.5 py-0.5">
        {[1, 2, 3, 4, 5].map((st) => {
          const lit = st < round || (st === round && input.length === round);
          return (
            <div
              key={st}
              className={`h-5 w-5 rounded-full border-2 border-[#151B22] transition-all ${
                lit
                  ? 'bg-[#4ADE80] shadow-[0_0_12px_#4ADE80,inset_0_2px_2px_rgba(255,255,255,0.5)]'
                  : 'bg-[#1D2926] shadow-inner'
              }`}
            />
          );
        })}
      </div>

      {/* Dual-Bay Console: Left CRT Memory Screen | Right 3x3 Embossed Metallic Keypad */}
      <div className="grid grid-cols-2 gap-3.5">
        {/* Left Cyan CRT Display */}
        <div
          className={`rounded-xl border-[3px] border-[#151B22] p-3 transition-colors ${
            errFlash ? 'bg-[#45141C]' : 'bg-[#0C212E]'
          }`}
          style={{
            boxShadow: 'inset 0 6px 16px rgba(0,0,0,0.8), 0 1px 0 rgba(255,255,255,0.16)',
          }}
        >
          <div className="grid grid-cols-3 gap-2">
            {Array.from({ length: 9 }, (_, i) => {
              const lit = flashIdx === i;
              return (
                <div
                  key={i}
                  className={`aspect-square rounded-md border-2 transition-all duration-100 ${
                    errFlash
                      ? 'border-rose-400 bg-rose-500/80 shadow-[0_0_14px_#f43f5e]'
                      : lit
                        ? 'border-[#BAE6FD] bg-[#67E8F9] shadow-[0_0_18px_#38BDF8]'
                        : 'border-[#1A3E52] bg-[#102E3F]'
                  }`}
                />
              );
            })}
          </div>
          <div className="mt-2 text-center font-mono text-[10px] font-black tracking-wider text-cyan-300/80">
            {showing ? 'DİZİ GÖSTERİLİYOR...' : 'SIRA SENDE'}
          </div>
        </div>

        {/* Right Embossed Metallic 3x3 Button Pad */}
        <div
          className="rounded-xl border-[3px] border-[#151B22] bg-[#36404C] p-3"
          style={{ boxShadow: 'inset 0 4px 10px rgba(0,0,0,0.55)' }}
        >
          <div className="grid grid-cols-3 gap-2">
            {Array.from({ length: 9 }, (_, i) => {
              const isPressed = pressedIdx === i;
              return (
                <button
                  key={i}
                  type="button"
                  disabled={showing}
                  onClick={() => handlePadPress(i)}
                  className={`aspect-square rounded-md border-2 border-[#151B22] transition-all cursor-pointer disabled:opacity-65 ${
                    isPressed
                      ? 'translate-y-0.5 bg-gradient-to-b from-[#38BDF8] to-[#0284C7] shadow-[inset_0_2px_6px_rgba(0,0,0,0.5)]'
                      : 'bg-gradient-to-b from-[#8A98A8] to-[#5B6876] shadow-[inset_0_2px_0_rgba(255,255,255,0.45),0_3px_0_#151B22] hover:brightness-110 active:translate-y-0.5'
                  }`}
                  aria-label={`Reaktör Tuşu ${i + 1}`}
                />
              );
            })}
          </div>
          <div className="mt-2 text-center font-mono text-[10px] font-black tracking-wider text-slate-300">
            AŞAMA {round} / 5
          </div>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
 * 5) MANİFOLD AÇ (unlock_manifolds)
 * Bolted brushed steel 2x5 recessed metallic keypad (1..10)
 * ========================================================================= */

export const UnlockManifoldsTask: React.FC<{ taskId: string; onDone: () => void }> = ({
  taskId,
  onDone,
}) => {
  const grid = useMemo(() => {
    const nums = Array.from({ length: 10 }, (_, i) => i + 1);
    for (let i = nums.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [nums[i], nums[j]] = [nums[j], nums[i]];
    }
    return nums;
  }, [taskId]);
  const [nextNum, setNextNum] = useState(1);
  const [err, setErr] = useState(false);
  const errTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (errTimerRef.current !== null) window.clearTimeout(errTimerRef.current);
    };
  }, []);

  const press = (num: number) => {
    if (num === nextNum) {
      amongAudio.playManifoldBeep(num);
      const next = nextNum + 1;
      setNextNum(next);
      if (next > 10) onDone();
    } else {
      amongAudio.playErrorBuzz();
      setErr(true);
      setNextNum(1);
      if (errTimerRef.current !== null) window.clearTimeout(errTimerRef.current);
      errTimerRef.current = window.setTimeout(() => {
        errTimerRef.current = null;
        setErr(false);
      }, 360);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between font-mono text-xs font-bold text-slate-300">
        <span>1&apos;den 10&apos;a sırayla metal tuşlara bas</span>
        <span className="rounded border border-[#151B22] bg-[#141A22] px-2 py-0.5 text-emerald-300">
          SIRADAKİ: {Math.min(10, nextNum)}
        </span>
      </div>

      <div
        className={`grid grid-cols-5 gap-2.5 rounded-xl border-2 border-[#151B22] p-3.5 transition-colors ${
          err ? 'bg-[#4C171F]' : 'bg-[#2C3642]'
        }`}
        style={{ boxShadow: 'inset 0 5px 14px rgba(0,0,0,0.6)' }}
      >
        {grid.map((num) => {
          const pressed = num < nextNum;
          return (
            <button
              key={num}
              type="button"
              onClick={() => press(num)}
              className={`h-14 rounded-lg border-2 border-[#151B22] font-mono text-xl font-black transition-all cursor-pointer ${
                pressed
                  ? 'translate-y-0.5 bg-gradient-to-b from-[#166534] to-[#14532D] text-[#6EE7B7] shadow-[inset_0_3px_8px_rgba(0,0,0,0.6),0_0_12px_rgba(52,211,153,0.4)]'
                  : 'bg-gradient-to-b from-[#8A98A8] to-[#5A6776] text-[#0F172A] shadow-[inset_0_2px_0_rgba(255,255,255,0.45),0_3px_0_#151B22] hover:brightness-110 active:translate-y-0.5'
              }`}
            >
              {num}
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* =========================================================================
 * 6) KALKAN HAZIRLA (prime_shields)
 * Gold-slate riveted steel chassis with 7 bevelled glass hexagonal cells
 * ========================================================================= */

const SHIELD_HEX_CENTERS = [
  { x: 140, y: 115 },
  { x: 140, y: 47 },
  { x: 199, y: 81 },
  { x: 199, y: 149 },
  { x: 140, y: 183 },
  { x: 81, y: 149 },
  { x: 81, y: 81 },
];

function hexPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(' ');
}

export const PrimeShieldsTask: React.FC<{
  visual?: boolean;
  onTriggerVisual?: () => void;
  onDone: () => void;
}> = ({ visual, onTriggerVisual, onDone }) => {
  const [cells, setCells] = useState<boolean[]>([false, true, false, true, false, false, true]);
  const activeCount = cells.filter(Boolean).length;
  const pct = Math.round((activeCount / 7) * 100);

  const clickCell = (idx: number) => {
    if (cells[idx]) return;
    const next = [...cells];
    next[idx] = true;
    const newCount = next.filter(Boolean).length;
    amongAudio.playShieldCell(newCount);
    setCells(next);
    if (next.every(Boolean)) {
      if (visual) onTriggerVisual?.();
      onDone();
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between font-mono text-xs font-bold text-amber-200/90">
        <span>Kırmızı pasif kalkan hücrelerine basıp %100 şarj et</span>
        <span className="text-cyan-300">KALKAN: %{pct}</span>
      </div>

      <div className="flex items-center gap-3 rounded-xl border-2 border-[#151B22] bg-[#1D1B17] p-3 shadow-[inset_0_4px_14px_rgba(0,0,0,0.75)]">
        <svg viewBox="0 0 280 230" className="mx-auto h-52 flex-1">
          {SHIELD_HEX_CENTERS.map((pt, idx) => {
            const on = cells[idx];
            return (
              <g
                key={idx}
                onClick={() => clickCell(idx)}
                style={{ cursor: on ? 'default' : 'pointer' }}
              >
                <polygon
                  points={hexPoints(pt.x, pt.y, 33)}
                  fill="#151B22"
                />
                <polygon
                  points={hexPoints(pt.x, pt.y, 29.5)}
                  fill={on ? '#E0F2FE' : '#B91C1C'}
                  stroke={on ? '#38BDF8' : '#FCA5A5'}
                  strokeWidth="2.5"
                />
                <polygon
                  points={hexPoints(pt.x, pt.y, 21)}
                  fill={on ? '#7DD3FC' : '#DC2626'}
                  fillOpacity={on ? '0.65' : '0.75'}
                />
                <polygon
                  points={hexPoints(pt.x, pt.y - 4, 12)}
                  fill="#FFFFFF"
                  fillOpacity={on ? '0.55' : '0.16'}
                />
              </g>
            );
          })}
        </svg>

        {/* Vertical Shield Energy Gauge */}
        <div className="flex h-48 w-9 flex-col justify-end rounded-lg border-2 border-[#151B22] bg-[#10141A] p-1">
          <div
            className="w-full rounded-sm transition-all duration-200"
            style={{
              height: `${pct}%`,
              background: 'linear-gradient(180deg, #E0F2FE 0%, #38BDF8 55%, #0284C7 100%)',
              boxShadow: '0 0 12px rgba(56,189,248,0.65)',
            }}
          />
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
 * 7) VERİ İNDİR / YÜKLE (download_data)
 * Steel telemetry terminal with source folder, target cloud, running mini
 * astronaut carrying packets, segmented bar & heavy START button!
 * ========================================================================= */

export const DownloadDataTask: React.FC<{
  title: string;
  playerColorId?: string;
  onDone: () => void;
}> = ({ title, playerColorId = 'cyan', onDone }) => {
  const [pct, setPct] = useState(0);
  const [running, setRunning] = useState(false);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!running) return;
    const iv = window.setInterval(() => {
      setPct((p) => {
        const next = Math.min(100, p + 3.8 + Math.random() * 2.2);
        if (next >= 100 && !doneRef.current) {
          doneRef.current = true;
          window.clearInterval(iv);
          onDoneRef.current();
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(iv);
  }, [running]);

  const isUpload = title.toLowerCase().includes('yükle');
  const secLeft = running ? Math.max(0, ((100 - pct) / 48) * 1.1).toFixed(1) : '2.2';
  const filledSegs = Math.round((pct / 100) * 16);

  return (
    <div className="space-y-3.5">
      {/* Recessed Data Telemetry Screen */}
      <div className="rounded-xl border-2 border-[#151B22] bg-[#0B1722] p-4 shadow-[inset_0_5px_14px_rgba(0,0,0,0.75)]">
        <div className="flex items-center justify-between gap-2">
          {/* Source Bay */}
          <div className="flex flex-col items-center gap-1 rounded-lg border-2 border-[#151B22] bg-[#1A2938] px-3 py-2">
            <Folder className="h-8 w-8 text-amber-300" />
            <span className="font-mono text-[9px] font-black text-amber-200">
              {isUpload ? 'TABLET' : 'ODA DOSYASI'}
            </span>
          </div>

          {/* Animated Packet Runner Track */}
          <div className="relative flex h-16 flex-1 items-center overflow-hidden rounded-lg border border-cyan-500/25 bg-[#061019] px-2">
            <div className="pointer-events-none absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 border-t border-dashed border-cyan-400/40" />
            <div
              className="relative z-10 transition-all duration-100"
              style={{ left: `${running ? pct * 0.72 : 4}%` }}
            >
              <MiniAnimatedCrew colorId={playerColorId} moving={running && pct < 100} size={46} />
            </div>
            {running && pct < 100 && (
              <span
                className="pointer-events-none absolute top-2 rounded-xs bg-amber-300 px-1 font-mono text-[8px] font-black text-slate-950"
                style={{ left: `${((pct * 2.4) % 72) + 12}%` }}
              >
                PKT
              </span>
            )}
          </div>

          {/* Target Server Bay */}
          <div className="flex flex-col items-center gap-1 rounded-lg border-2 border-[#151B22] bg-[#1A2938] px-3 py-2">
            <Cloud className="h-8 w-8 text-cyan-300" />
            <span className="font-mono text-[9px] font-black text-cyan-200">
              {isUpload ? 'MERKEZ SUNUCU' : 'BULUT'}
            </span>
          </div>
        </div>

        {/* Segmented Green Telemetry Progress Bar */}
        <div className="mt-4 flex h-6 gap-1 rounded-md border-2 border-[#151B22] bg-[#04090F] p-1">
          {Array.from({ length: 16 }, (_, i) => (
            <span
              key={i}
              className={`h-full flex-1 rounded-[2px] transition-colors ${
                i < filledSegs
                  ? 'bg-[#34D399] shadow-[0_0_6px_rgba(52,211,153,0.6)]'
                  : 'bg-[#16222E]'
              }`}
            />
          ))}
        </div>

        <div className="mt-2 flex items-center justify-between font-mono text-xs font-black">
          <span className="text-emerald-300">
            {running ? `AKTARILIYOR... %${Math.round(pct)}` : 'HAZIR'}
          </span>
          <span className="text-slate-400">TAHMİNİ SÜRE: {secLeft} sn</span>
        </div>
      </div>

      {/* Heavy Metallic Press-Button */}
      <button
        type="button"
        disabled={running}
        onClick={() => {
          amongAudio.playSwitchClack(true);
          setRunning(true);
        }}
        className="w-full rounded-xl border-[2.5px] border-[#151B22] bg-gradient-to-b from-[#34D399] to-[#15803D] py-3 font-mono text-sm font-black tracking-wider text-[#041E11] shadow-[inset_0_2px_0_rgba(255,255,255,0.45),0_4px_0_#151B22] transition hover:brightness-110 active:translate-y-0.5 disabled:opacity-55 cursor-pointer"
      >
        {running ? `VERİ AKTARILIYOR (%${Math.round(pct)})` : 'VERİ AKTARIMINI BAŞLAT'}
      </button>
    </div>
  );
};

/* =========================================================================
 * 8) REVİR TARAMASI (medbay_scan)
 * Sterile dark-teal medical biometric console with player-colored scanned
 * astronaut, live green EKG pulse & progressive biometric telemetry report!
 * ========================================================================= */

export const MedbayScanTask: React.FC<{
  playerColorId?: string;
  playerName?: string;
  onStartScan: () => void;
  onDone: () => void;
}> = ({ playerColorId = 'cyan', playerName = 'Astronot', onStartScan, onDone }) => {
  const [pct, setPct] = useState(0);
  const doneRef = useRef(false);
  const cbRef = useRef({ onStartScan, onDone });
  cbRef.current = { onStartScan, onDone };

  useEffect(() => {
    cbRef.current.onStartScan();
    amongAudio.playMedbayHum();
    const iv = window.setInterval(() => {
      setPct((p) => {
        const next = Math.min(100, p + 3.2);
        if (next >= 100 && !doneRef.current) {
          doneRef.current = true;
          window.clearInterval(iv);
          cbRef.current.onDone();
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(iv);
  }, []);

  const col = COLOR_BY_ID[playerColorId] ?? COLOR_BY_ID.cyan;
  const bloodType = ['O+', 'A+', 'B-', 'AB+'][playerName.length % 4];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-3">
        {/* Left Laser Biometric Scanner Chamber */}
        <div className="relative col-span-2 flex flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-[#151B22] bg-[#061A1B] py-4 shadow-[inset_0_5px_16px_rgba(0,0,0,0.85)]">
          <MiniAnimatedCrew colorId={playerColorId} moving={false} scanning size={86} />
          <div className="mt-1 font-mono text-[10px] font-black text-emerald-300">
            %{Math.round(pct)} TARANDI
          </div>
        </div>

        {/* Right Live EKG & Line-by-Line Biometric Report */}
        <div className="col-span-3 space-y-2">
          <MedbayEkgCanvas />
          <div className="space-y-1 rounded-xl border-2 border-[#151B22] bg-[#061716] p-2.5 font-mono text-[11px] font-bold text-teal-200 shadow-inner">
            <div className="flex justify-between">
              <span className="text-teal-400/75">KİMLİK:</span>
              <span>{playerName.toUpperCase()}</span>
            </div>
            {pct >= 18 && (
              <div className="flex justify-between">
                <span className="text-teal-400/75">RENK KODU:</span>
                <span style={{ color: col.body }}>{col.name.toUpperCase()}</span>
              </div>
            )}
            {pct >= 36 && (
              <div className="flex justify-between">
                <span className="text-teal-400/75">BOY / AĞIRLIK:</span>
                <span>1.07 m • 42 kg</span>
              </div>
            )}
            {pct >= 58 && (
              <div className="flex justify-between">
                <span className="text-teal-400/75">KAN GRUBU:</span>
                <span>{bloodType}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-teal-500/20 pt-1">
              <span className="text-teal-400/75">DURUM:</span>
              <span className={pct >= 98 ? 'text-emerald-300' : 'text-amber-300'}>
                {pct >= 98 ? 'ONAYLANDI ✓' : 'TARANIYOR...'}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="h-3.5 w-full overflow-hidden rounded-full border-2 border-[#151B22] bg-[#061213]">
        <div
          className="h-full bg-gradient-to-r from-teal-400 to-emerald-400 transition-all duration-100"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};
