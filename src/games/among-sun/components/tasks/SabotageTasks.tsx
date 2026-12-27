import React, { useEffect, useMemo, useRef, useState } from 'react';
import { amongAudio } from '../../audio';
import type { ActiveSabotage } from '../../types';

/* =========================================================================
 * 1) IŞIKLARI ONAR (lights — Reference Image 2 Bottom-Left)
 * Heavy high-voltage breaker cabinet with side glass fuse tubes, warning
 * decals, 5 chunky 3D vertical metallic toggle switches & round glass LEDs!
 * ========================================================================= */

export const LightsSabotagePanel: React.FC<{
  switches: boolean[];
  onToggle: (idx: number) => void;
}> = ({ switches, onToggle }) => (
  <div className="space-y-2.5">
    <div className="flex items-center justify-between font-mono text-[11px] font-bold text-slate-300">
      <span>Tüm 5 yüksek-gerilim şalterini AÇIK (Yeşil LED) konuma getir!</span>
      <span className="text-emerald-300">
        {switches.filter(Boolean).length} / {switches.length} AÇIK
      </span>
    </div>

    <div
      className="relative rounded-xl border-2 border-[#151B22] p-3"
      style={{
        background: 'linear-gradient(180deg, #4B5563 0%, #37404C 100%)',
        boxShadow: 'inset 0 5px 14px rgba(0,0,0,0.6)',
      }}
    >
      {/* Top Warning Decals */}
      <div className="mb-2.5 flex items-center justify-between px-1">
        <span className="inline-flex items-center gap-1 rounded border border-[#151B22] bg-[#D8A62E] px-1.5 py-0.5 font-mono text-[9px] font-black text-[#151B22]">
          ⚠ YÜKSEK GERİLİM
        </span>
        <span className="inline-flex items-center gap-1 rounded border border-[#151B22] bg-[#D8A62E] px-1.5 py-0.5 font-mono text-[9px] font-black text-[#151B22]">
          ⚡ 440V AC
        </span>
      </div>

      {/* Main Breaker Body: Left Fuse Tube | 5 Big Metallic Toggle Switches | Right Fuse Tube */}
      <div className="flex items-center gap-2">
        {/* Left Glass Fuse Tube */}
        <div className="hidden sm:flex h-28 w-5 flex-col items-center justify-between rounded-sm border-2 border-[#151B22] bg-[#252E38] py-1">
          <span className="h-3 w-3 rounded-xs bg-[#C8A474] border border-[#151B22]" />
          <span className="h-14 w-2.5 rounded-full border border-amber-200/40 bg-amber-300/20" />
          <span className="h-3 w-3 rounded-xs bg-[#C8A474] border border-[#151B22]" />
        </div>

        {/* 5 Big Physical Vertical Toggle Switches + Round Glass LEDs */}
        <div className="grid flex-1 grid-cols-5 gap-2">
          {switches.map((isOn, idx) => (
            <div key={idx} className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  amongAudio.playSwitchClack(!isOn);
                  onToggle(idx);
                }}
                aria-label={`Şalter 0${idx + 1} (${isOn ? 'Açık' : 'Kapalı'})`}
                className="relative flex h-24 w-full items-center justify-center rounded-lg border-2 border-[#151B22] bg-[#1D242E] p-1.5 shadow-[inset_0_5px_12px_rgba(0,0,0,0.85)] cursor-pointer hover:brightness-110"
              >
                {/* Recessed switch slot */}
                <span className="h-16 w-4 rounded-sm bg-[#0B0F14] border border-white/10" />
                {/* 3D Metallic Perspective Switch Lever */}
                <span
                  className={`absolute left-1/2 h-11 w-9 -translate-x-1/2 rounded-md border-2 border-[#151B22] transition-all duration-150 ${
                    isOn
                      ? 'top-2 bg-gradient-to-b from-[#CBD5E1] via-[#94A3B8] to-[#64748B] shadow-[0_6px_8px_rgba(0,0,0,0.7),inset_0_2px_0_rgba(255,255,255,0.65)]'
                      : 'bottom-2 bg-gradient-to-t from-[#CBD5E1] via-[#7E8C9C] to-[#475569] shadow-[0_-4px_8px_rgba(0,0,0,0.7),inset_0_-2px_0_rgba(255,255,255,0.5)]'
                  }`}
                >
                  <span className="absolute inset-x-1.5 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#151B22]/35" />
                </span>
              </button>

              {/* Breaker Label */}
              <span className="font-mono text-[10px] font-black text-amber-200">
                0{idx + 1}
              </span>

              {/* Chunky Round Glass LED Bulb */}
              <span
                className={`h-6 w-6 rounded-full border-2 border-[#151B22] transition-all ${
                  isOn
                    ? 'bg-radial from-[#BBF7D0] via-[#4ADE80] to-[#15803D] shadow-[0_0_16px_#4ADE80]'
                    : 'bg-[#1D2621] shadow-inner'
                }`}
                style={{
                  background: isOn
                    ? 'radial-gradient(circle at 35% 30%, #DCFCE7 0%, #4ADE80 45%, #15803D 100%)'
                    : 'radial-gradient(circle at 35% 30%, #3F4A46 0%, #1B2220 100%)',
                }}
              />
            </div>
          ))}
        </div>

        {/* Right Glass Fuse Tube */}
        <div className="hidden sm:flex h-28 w-5 flex-col items-center justify-between rounded-sm border-2 border-[#151B22] bg-[#252E38] py-1">
          <span className="h-3 w-3 rounded-xs bg-[#C8A474] border border-[#151B22]" />
          <span className="h-14 w-2.5 rounded-full border border-amber-200/40 bg-amber-300/20" />
          <span className="h-3 w-3 rounded-xs bg-[#C8A474] border border-[#151B22]" />
        </div>
      </div>

      {/* Bottom Hazard Accent Trim */}
      <div
        className="mt-3 h-2.5 w-full rounded-sm border border-[#151B22]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(-45deg, #D8A62E 0px, #D8A62E 9px, #1E242B 9px, #1E242B 18px)',
        }}
      />
    </div>
  </div>
);

/* =========================================================================
 * 2) İLETİŞİMİ ONAR (comms — Reference Image 2 Bottom-Right)
 * Brushed steel radio console: left curved greenish CRT oscilloscope
 * (red target wave + green player wave), top-right %XX UYUM + warning lamp,
 * bottom-right knurled metallic rotary frequency knob (Pointer + Arrow keys)!
 * ========================================================================= */

export const CommsSabotagePanel: React.FC<{
  targetFreq: number;
  onFixed: () => void;
}> = ({ targetFreq, onFixed }) => {
  const [freq, setFreq] = useState(() => (targetFreq > 50 ? 18 : 82));
  const [lockSec, setLockSec] = useState(0);
  const [dragging, setDragging] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const lastDragXRef = useRef(0);
  const lastAngleRef = useRef<number | null>(null);
  const fixedRef = useRef(false);
  const onFixedRef = useRef(onFixed);
  onFixedRef.current = onFixed;

  const accuracy = Math.max(0, Math.round(100 - Math.abs(freq - targetFreq) * 2.5));
  const aligned = accuracy >= 92;

  // Keyboard ArrowLeft / ArrowRight fine-tuning support
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'KeyA') {
        setFreq((f) => Math.max(0, f - 2));
        amongAudio.playKnobTick();
      } else if (e.key === 'ArrowRight' || e.key === 'KeyD') {
        setFreq((f) => Math.min(100, f + 2));
        amongAudio.playKnobTick();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 60 FPS Greenish Curved CRT Oscilloscope
  useEffect(() => {
    let rafId = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const W = c.width;
      const H = c.height;
      const t = (now - t0) / 1000;

      // Retro greenish CRT oscilloscope glass
      const bg = ctx.createRadialGradient(W / 2, H / 2, 12, W / 2, H / 2, W * 0.65);
      bg.addColorStop(0, '#2C3D28');
      bg.addColorStop(1, '#121D11');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Graticule grid
      ctx.strokeStyle = 'rgba(134, 239, 172, 0.14)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y <= H; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(134, 239, 172, 0.28)';
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.moveTo(W / 2, 0);
      ctx.lineTo(W / 2, H);
      ctx.stroke();

      const targetCycles = 1.6 + (targetFreq / 100) * 4.8;
      const myCycles = 1.6 + (freq / 100) * 4.8;
      const noiseAmt = Math.max(0, (100 - accuracy) / 100) * 14;

      // Red target sine wave
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 2) {
        const ph = (x / W) * Math.PI * 2 * targetCycles + t * 3.2;
        const y = H / 2 + Math.sin(ph) * (H * 0.34);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Player bright green sine wave + static interference when misaligned
      ctx.strokeStyle = aligned ? '#4ADE80' : '#86EFAC';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 2) {
        const ph = (x / W) * Math.PI * 2 * myCycles + t * 3.2;
        const jitter = noiseAmt > 0.6 ? Math.sin(x * 0.55 + t * 28) * noiseAmt : 0;
        const y = H / 2 + Math.sin(ph) * (H * 0.34) + jitter;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Subtle CRT scanlines
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      for (let sy = 0; sy < H; sy += 4) ctx.fillRect(0, sy, W, 1);
    };
    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [targetFreq, freq, accuracy, aligned]);

  // 1.2s Signal Lock Timer at >=92% alignment!
  useEffect(() => {
    const iv = window.setInterval(() => {
      if (aligned) {
        setLockSec((s) => {
          const next = Math.min(1.2, s + 0.1);
          if (next >= 1.2 && !fixedRef.current) {
            fixedRef.current = true;
            window.clearInterval(iv);
            onFixedRef.current();
          }
          return next;
        });
      } else {
        setLockSec((s) => Math.max(0, s - 0.15));
      }
    }, 100);
    return () => window.clearInterval(iv);
  }, [aligned]);

  const knobDeg = -135 + (freq / 100) * 270;

  return (
    <div className="space-y-2.5">
      <div className="font-mono text-[11px] font-bold text-slate-300">
        Döner frekans düğmesini çevirip yeşil dalgayı kırmızı hedefe eşle (%92+ uyumda 1.2 sn tut)
      </div>

      <div className="grid grid-cols-12 items-center gap-3 rounded-xl border-2 border-[#151B22] bg-[#36414F] p-3 shadow-inner">
        {/* Left: Curved Greenish CRT Oscilloscope */}
        <div className="col-span-7 overflow-hidden rounded-2xl border-[3px] border-[#151B22] bg-[#121D11] shadow-[inset_0_6px_16px_rgba(0,0,0,0.85)]">
          <canvas ref={canvasRef} width={280} height={176} className="block h-[176px] w-full" />
        </div>

        {/* Right: %XX UYUM Digital Display + Warning Lamp + Knurled Rotary Knob */}
        <div className="col-span-5 flex flex-col items-center justify-between gap-3">
          {/* Top Status Row */}
          <div className="flex w-full items-center justify-between gap-2">
            <div className="flex-1 rounded-md border-2 border-[#151B22] bg-[#0B1712] px-2.5 py-1.5 text-center font-mono text-xs font-black text-[#4ADE80] shadow-inner">
              %{accuracy} UYUM
            </div>
            <span
              className={`h-7 w-7 shrink-0 rounded-full border-2 border-[#151B22] transition-all ${
                aligned
                  ? 'shadow-[0_0_16px_#4ADE80]'
                  : 'shadow-[0_0_14px_#EF4444] animate-pulse'
              }`}
              style={{
                background: aligned
                  ? 'radial-gradient(circle at 35% 30%, #DCFCE7 0%, #4ADE80 50%, #15803D 100%)'
                  : 'radial-gradient(circle at 35% 30%, #FECACA 0%, #EF4444 50%, #991B1B 100%)',
              }}
            />
          </div>

          {/* Knurled Metallic Rotary Frequency Knob */}
          <div className="relative flex flex-col items-center">
            <div
              ref={knobRef}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragging(true);
                lastDragXRef.current = e.clientX;
                const r = e.currentTarget.getBoundingClientRect();
                const cx = r.left + r.width / 2;
                const cy = r.top + r.height / 2;
                lastAngleRef.current = Math.atan2(e.clientY - cy, e.clientX - cx);
              }}
              onPointerMove={(e) => {
                if (!dragging || !knobRef.current) return;
                const r = knobRef.current.getBoundingClientRect();
                const cx = r.left + r.width / 2;
                const cy = r.top + r.height / 2;
                const distFromCenter = Math.hypot(e.clientX - cx, e.clientY - cy);
                let deltaFreq = 0;
                if (distFromCenter >= 16 && lastAngleRef.current !== null) {
                  const ang = Math.atan2(e.clientY - cy, e.clientX - cx);
                  let dAng = ang - lastAngleRef.current;
                  if (dAng > Math.PI) dAng -= Math.PI * 2;
                  if (dAng < -Math.PI) dAng += Math.PI * 2;
                  lastAngleRef.current = ang;
                  deltaFreq = (dAng / (Math.PI * 1.5)) * 100;
                } else {
                  deltaFreq = (e.clientX - lastDragXRef.current) * 0.55;
                }
                lastDragXRef.current = e.clientX;
                if (Math.abs(deltaFreq) > 0.15) {
                  amongAudio.playKnobTick();
                  setFreq((f) => Math.max(0, Math.min(100, f + deltaFreq)));
                }
              }}
              onPointerUp={() => {
                setDragging(false);
                lastAngleRef.current = null;
              }}
              onPointerCancel={() => {
                setDragging(false);
                lastAngleRef.current = null;
              }}
              className="relative flex h-24 w-24 items-center justify-center rounded-full border-[3px] border-[#151B22] bg-[#222B36] shadow-[0_6px_14px_rgba(0,0,0,0.65)] cursor-grab active:cursor-grabbing touch-none"
            >
              {/* Tick marks around dial */}
              <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full">
                {Array.from({ length: 13 }, (_, i) => {
                  const a = ((-135 + i * 22.5) * Math.PI) / 180;
                  return (
                    <line
                      key={i}
                      x1={50 + Math.cos(a) * 41}
                      y1={50 + Math.sin(a) * 41}
                      x2={50 + Math.cos(a) * 47}
                      y2={50 + Math.sin(a) * 47}
                      stroke={i === 6 ? '#4ADE80' : '#94A3B8'}
                      strokeWidth="2"
                    />
                  );
                })}
              </svg>
              {/* Rotating Knurled Metal Cap */}
              <div
                style={{ transform: `rotate(${knobDeg}deg)` }}
                className="pointer-events-none relative flex h-16 w-16 items-center justify-center rounded-full border-[2.5px] border-[#151B22] bg-gradient-to-b from-[#9AA8B7] via-[#677687] to-[#414C59] shadow-[inset_0_2px_0_rgba(255,255,255,0.5)]"
              >
                <span className="absolute top-1.5 h-4 w-1.5 rounded-full bg-[#151B22]" />
              </div>
            </div>
            <span className="mt-1 font-mono text-[10px] font-black tracking-widest text-slate-300">
              FREKANS {aligned ? `• KİLİT ${Math.round((lockSec / 1.2) * 100)}%` : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Signal Lock Progress Bar */}
      <div className="h-2.5 w-full overflow-hidden rounded-full border-2 border-[#151B22] bg-[#121820]">
        <div
          className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-100"
          style={{ width: `${Math.round((lockSec / 1.2) * 100)}%` }}
        />
      </div>
    </div>
  );
};

/* =========================================================================
 * 3) REAKTÖR SABOTAJI (reactor)
 * Heavy red-alarm biometric handprint scanner console preserving 100% of
 * simultaneous 2-player hold (`holdingReactorPanels`) + <=2 solo fallback!
 * ========================================================================= */

export const ReactorSabotagePanel: React.FC<{
  sabotage: ActiveSabotage;
  panelId: string;
  aliveCount: number;
  onHoldReactorPanel?: (panelId: string, holding: boolean) => void;
  onFixSolo: () => void;
}> = ({ sabotage, panelId, aliveCount, onHoldReactorPanel, onFixSolo }) => {
  const [holding, setHolding] = useState(false);
  const [soloPct, setSoloPct] = useState(0);
  const doneRef = useRef(false);
  const onFixSoloRef = useRef(onFixSolo);
  onFixSoloRef.current = onFixSolo;

  const needsSimultaneous = aliveCount > 2;

  useEffect(() => {
    if (!needsSimultaneous) return;
    onHoldReactorPanel?.(panelId, holding);
    return () => {
      if (holding) onHoldReactorPanel?.(panelId, false);
    };
  }, [needsSimultaneous, panelId, holding, onHoldReactorPanel]);

  useEffect(() => {
    if (needsSimultaneous || !holding) return;
    const iv = window.setInterval(() => {
      setSoloPct((p) => {
        const next = Math.min(100, p + 9);
        if (next >= 100 && !doneRef.current) {
          doneRef.current = true;
          window.clearInterval(iv);
          onFixSoloRef.current();
        }
        return next;
      });
    }, 90);
    return () => window.clearInterval(iv);
  }, [needsSimultaneous, holding]);

  const topHeld = (sabotage.holdingReactorPanels?.panel_reactor_top?.length ?? 0) > 0;
  const botHeld = (sabotage.holdingReactorPanels?.panel_reactor_bot?.length ?? 0) > 0;
  const heldCount = (topHeld ? 1 : 0) + (botHeld ? 1 : 0);
  const syncPct = needsSimultaneous
    ? Math.min(100, Math.round(((sabotage.reactorBothHeldSec ?? 0) / 0.6) * 100))
    : soloPct;

  return (
    <div className="space-y-3 text-center">
      {/* Status Banner */}
      <div
        className={`rounded-lg border-2 border-[#151B22] px-3 py-1.5 font-mono text-xs font-black tracking-wider ${
          heldCount >= 2 || syncPct >= 100
            ? 'bg-[#0F3D27] text-[#6EE7B7]'
            : 'bg-[#45141C] text-[#FCA5A5]'
        }`}
      >
        {needsSimultaneous
          ? heldCount >= 2
            ? '2/2 SENKRONİZE — REAKTÖR STABİL ✓'
            : `PANEL ${heldCount}/2 TUTULUYOR — DİĞER PANEL BEKLENİYOR`
          : holding
            ? 'TARANIYOR — BASILI TUT!'
            : 'ELİNİ TARAYICI CAMA BASILI TUT'}
      </div>

      {needsSimultaneous && (
        <div className="grid grid-cols-2 gap-2 font-mono text-[11px] font-black">
          <div
            className={`rounded-md border-2 border-[#151B22] py-1.5 ${
              topHeld ? 'bg-[#14532D] text-[#86EFAC]' : 'bg-[#26171C] text-rose-300'
            }`}
          >
            ÜST PANEL: {topHeld ? '✓ TUTULUYOR' : 'BOŞ'}
          </div>
          <div
            className={`rounded-md border-2 border-[#151B22] py-1.5 ${
              botHeld ? 'bg-[#14532D] text-[#86EFAC]' : 'bg-[#26171C] text-rose-300'
            }`}
          >
            ALT PANEL: {botHeld ? '✓ TUTULUYOR' : 'BOŞ'}
          </div>
        </div>
      )}

      {/* Glowing Cyan Biometric Handprint Glass Scanner */}
      <button
        type="button"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setHolding(true);
          amongAudio.playMedbayHum();
        }}
        onPointerUp={() => setHolding(false)}
        onPointerCancel={() => setHolding(false)}
        className={`relative mx-auto flex h-44 w-44 flex-col items-center justify-center overflow-hidden rounded-2xl border-[3px] border-[#151B22] transition touch-none cursor-pointer ${
          holding
            ? 'bg-[#0B3647] shadow-[0_0_32px_rgba(56,189,248,0.55),inset_0_4px_14px_rgba(0,0,0,0.6)]'
            : 'bg-[#0B2230] shadow-[inset_0_6px_16px_rgba(0,0,0,0.8)] hover:brightness-110'
        }`}
      >
        {/* Stylized Glowing Handprint SVG */}
        <svg viewBox="0 0 100 110" className="h-28 w-28">
          <g fill={holding ? '#67E8F9' : '#38BDF8'} opacity={holding ? 1 : 0.72}>
            <rect x="30" y="48" width="40" height="40" rx="14" />
            <rect x="25" y="22" width="9" height="32" rx="4.5" />
            <rect x="38" y="13" width="9.5" height="38" rx="4.7" />
            <rect x="51" y="15" width="9.5" height="36" rx="4.7" />
            <rect x="64" y="24" width="9" height="30" rx="4.5" />
            <rect x="16" y="48" width="11" height="24" rx="5.5" transform="rotate(-24 21 60)" />
          </g>
        </svg>

        {/* Animated Scanning Laser Bar when Held */}
        {holding && (
          <div className="pointer-events-none absolute inset-x-2 top-1/2 h-1.5 -translate-y-1/2 bg-[#A5F3FC] shadow-[0_0_16px_#22D3EE] animate-bounce" />
        )}
        <span className="mt-1 font-mono text-[10px] font-black tracking-widest text-cyan-200">
          {holding ? 'BASILI TUTULUYOR...' : 'BASILI TUT'}
        </span>
      </button>

      <div className="h-3 w-full overflow-hidden rounded-full border-2 border-[#151B22] bg-[#121820]">
        <div
          className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-100"
          style={{ width: `${syncPct}%` }}
        />
      </div>
    </div>
  );
};

/* =========================================================================
 * 4) O₂ SABOTAJI (o2)
 * Taped handwritten yellow sticky note with 5-digit emergency code,
 * green LCD readout, recessed metallic 0-9 + X / OK keypad (+ keyboard)!
 * ========================================================================= */

export const O2SabotagePanel: React.FC<{
  panelId: string;
  onFixed: () => void;
}> = ({ panelId, onFixed }) => {
  const code = useMemo(() => String(10000 + Math.floor(Math.random() * 89999)), [panelId]);
  const [input, setInput] = useState('');
  const [errFlash, setErrFlash] = useState(false);
  const errTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (errTimerRef.current !== null) window.clearTimeout(errTimerRef.current);
    };
  }, []);

  const triggerErrFlash = () => {
    setErrFlash(true);
    if (errTimerRef.current !== null) window.clearTimeout(errTimerRef.current);
    errTimerRef.current = window.setTimeout(() => {
      errTimerRef.current = null;
      setErrFlash(false);
    }, 360);
  };

  const submit = (val: string) => {
    if (val === code) {
      onFixed();
    } else {
      amongAudio.playErrorBuzz();
      triggerErrFlash();
      setInput('');
    }
  };

  const pushDigit = (d: string) => {
    if (input.length >= 5) return;
    amongAudio.playKeypadBeep(Number(d));
    const next = input + d;
    setInput(next);
  };

  // Full keyboard digit + Backspace + Enter support
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        setInput((cur) => {
          if (cur.length >= 5) return cur;
          amongAudio.playKeypadBeep(Number(e.key));
          return cur + e.key;
        });
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        amongAudio.playClick();
        setInput((cur) => cur.slice(0, -1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        setInput((cur) => {
          if (cur === code) {
            onFixed();
            return cur;
          }
          amongAudio.playErrorBuzz();
          triggerErrFlash();
          return '';
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [code, onFixed]);

  return (
    <div className="relative space-y-3">
      {/* Top LCD + Taped Yellow Sticky Note */}
      <div className="flex items-center justify-between gap-3">
        <div
          className={`flex-1 rounded-lg border-2 border-[#151B22] px-3 py-2.5 text-center font-mono text-2xl font-black tracking-[0.28em] shadow-[inset_0_4px_10px_rgba(0,0,0,0.65)] transition-colors ${
            errFlash
              ? 'bg-[#6B1A24] text-rose-200'
              : 'bg-[#4E7B52] text-[#0D2111]'
          }`}
        >
          {input.padEnd(5, '_')}
        </div>

        {/* Taped Yellow Sticky Note */}
        <div className="relative shrink-0 rotate-3 rounded-sm border-2 border-[#8A6D1C] bg-[#FDE047] px-3 py-2 text-center shadow-[0_6px_12px_rgba(0,0,0,0.45)]">
          {/* Translucent adhesive tape strip */}
          <span className="pointer-events-none absolute -top-2 left-1/2 h-3.5 w-10 -translate-x-1/2 -rotate-3 bg-white/60 border border-black/10" />
          <div className="font-mono text-[9px] font-black text-[#5C4408]">ACİL KOD:</div>
          <div className="font-mono text-lg font-black tracking-widest text-[#1C1404]">
            {code}
          </div>
        </div>
      </div>

      {/* Physical Recessed Metallic 0-9 + X / OK Keypad */}
      <div className="mx-auto grid max-w-[280px] grid-cols-3 gap-2 rounded-xl border-2 border-[#151B22] bg-[#262F3A] p-3 shadow-inner">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => pushDigit(d)}
            className="h-12 rounded-lg border-2 border-[#151B22] bg-gradient-to-b from-[#8A98A8] to-[#5B6876] font-mono text-lg font-black text-[#0F172A] shadow-[inset_0_2px_0_rgba(255,255,255,0.45),0_3px_0_#151B22] transition hover:brightness-110 active:translate-y-0.5 cursor-pointer"
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            amongAudio.playClick();
            setInput('');
          }}
          className="h-12 rounded-lg border-2 border-[#151B22] bg-gradient-to-b from-[#DC2626] to-[#8F1D1D] font-mono text-lg font-black text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.35),0_3px_0_#151B22] transition hover:brightness-110 active:translate-y-0.5 cursor-pointer"
        >
          ✕
        </button>
        <button
          type="button"
          onClick={() => pushDigit('0')}
          className="h-12 rounded-lg border-2 border-[#151B22] bg-gradient-to-b from-[#8A98A8] to-[#5B6876] font-mono text-lg font-black text-[#0F172A] shadow-[inset_0_2px_0_rgba(255,255,255,0.45),0_3px_0_#151B22] transition hover:brightness-110 active:translate-y-0.5 cursor-pointer"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => submit(input)}
          className="h-12 rounded-lg border-2 border-[#151B22] bg-gradient-to-b from-[#22C55E] to-[#15803D] font-mono text-lg font-black text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.4),0_3px_0_#151B22] transition hover:brightness-110 active:translate-y-0.5 cursor-pointer"
        >
          ✓
        </button>
      </div>
    </div>
  );
};
