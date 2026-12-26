import React, { useEffect, useRef, useState } from 'react';

interface AtmosphereOverlayProps {
  showDust?: boolean;
  ps1Mode?: boolean;
  lowHpCritical?: boolean;
  selfAimTension?: boolean;
  muzzleFlash?: boolean;
  hitImpactFlash?: boolean;
  adrenalineRush?: boolean;
  poisonBlur?: boolean;
  revivePhase: 'none' | 'blackout' | 'shock' | 'recover';
  doctorRevivePhase?: 'none' | 'flatline' | 'shock' | 'bathroom';
}

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  phase: number;
}

/**
 * Industrial Horror Atmosphere & Cinematic Defibrillator Overlay:
 * - Subtle drifting dust motes inside the tungsten light cone (pauses when document.hidden)
 * - Toggleable PS1 scanlines/dither, self-aim heartbeat dread vignette, blast impact flash
 * - Cinematic 4-beat Defibrillator sequence: CRT static tear (140ms) -> live EKG waveform -> 200J flash -> eyelid blur-to-crisp recovery!
 */
export const AtmosphereOverlay: React.FC<AtmosphereOverlayProps> = ({
  showDust = true,
  ps1Mode = false,
  lowHpCritical = false,
  selfAimTension = false,
  muzzleFlash = false,
  hitImpactFlash = false,
  adrenalineRush = false,
  poisonBlur = false,
  revivePhase,
  doctorRevivePhase = 'none',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ekgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [crtStaticBurst, setCrtStaticBurst] = useState(false);

  // Trigger brief 140ms CRT static snow burst when entering blackout
  useEffect(() => {
    if (revivePhase !== 'blackout') {
      setCrtStaticBurst(false);
      return;
    }
    setCrtStaticBurst(true);
    const t = window.setTimeout(() => setCrtStaticBurst(false), 145);
    return () => window.clearTimeout(t);
  }, [revivePhase]);

  // Fast CRT static glitch snow during the initial 140ms blackout tear
  useEffect(() => {
    if (!crtStaticBurst) return;
    const c = staticCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    let rafId = 0;
    const drawStatic = () => {
      rafId = window.requestAnimationFrame(drawStatic);
      if (document.hidden) return;
      const w = c.width;
      const h = c.height;
      const img = ctx.createImageData(w, h);
      const data = img.data;
      for (let i = 0; i < data.length; i += 4) {
        const v = Math.random() * 220;
        data[i] = v * 0.9;
        data[i + 1] = v;
        data[i + 2] = v * 0.85;
        data[i + 3] = 230;
      }
      ctx.putImageData(img, 0, 0);
      // Horizontal VHS/CRT tear bands
      ctx.fillStyle = 'rgba(184, 51, 42, 0.38)';
      ctx.fillRect(0, Math.random() * h, w, 6 + Math.random() * 14);
      ctx.fillStyle = 'rgba(216, 212, 200, 0.45)';
      ctx.fillRect(0, Math.random() * h, w, 2 + Math.random() * 5);
    };
    rafId = window.requestAnimationFrame(drawStatic);
    return () => window.cancelAnimationFrame(rafId);
  }, [crtStaticBurst]);

  // Live animated EKG trace during blackout silence or doctor flatline
  const showEkg =
    (revivePhase === 'blackout' && !crtStaticBurst && doctorRevivePhase === 'none') ||
    doctorRevivePhase === 'flatline';

  useEffect(() => {
    if (!showEkg) return;
    const c = ekgCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    let rafId = 0;
    const t0 = performance.now();
    const isFlat = doctorRevivePhase === 'flatline';

    const drawEkg = (now: number) => {
      rafId = window.requestAnimationFrame(drawEkg);
      if (document.hidden) return;
      const elapsed = (now - t0) / 1000;
      const w = c.width;
      const h = c.height;
      ctx.clearRect(0, 0, w, h);

      // Faint CRT oscilloscope grid
      ctx.strokeStyle = isFlat ? 'rgba(184, 51, 42, 0.14)' : 'rgba(56, 211, 137, 0.12)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      // Sweep trace
      const sweepX = ((elapsed * 260) % (w + 60)) - 20;
      ctx.strokeStyle = isFlat ? '#b8332a' : '#38d389';
      ctx.lineWidth = 2.2;
      ctx.shadowColor = isFlat ? '#ef4444' : '#38d389';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      for (let x = 0; x < Math.min(w, sweepX); x += 2) {
        let y = h * 0.5;
        if (isFlat) {
          y += Math.sin(x * 0.35 + elapsed * 12) * 0.8;
        } else {
          const phase = ((x / 130) % 1 + 1) % 1;
          if (phase > 0.38 && phase < 0.44) {
            y -= Math.sin(((phase - 0.38) / 0.06) * Math.PI) * 7;
          } else if (phase >= 0.48 && phase < 0.51) {
            y += 9;
          } else if (phase >= 0.51 && phase < 0.55) {
            y -= 28;
          } else if (phase >= 0.55 && phase < 0.59) {
            y += 14;
          } else if (phase >= 0.66 && phase < 0.74) {
            y -= Math.sin(((phase - 0.66) / 0.08) * Math.PI) * 9;
          }
        }
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Bright leading phosphor dot
      if (sweepX >= 0 && sweepX <= w) {
        ctx.fillStyle = isFlat ? '#fca5a5' : '#bbf7d0';
        ctx.beginPath();
        ctx.arc(sweepX, h * 0.5, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    };
    rafId = window.requestAnimationFrame(drawEkg);
    return () => window.cancelAnimationFrame(rafId);
  }, [showEkg, doctorRevivePhase]);

  // Subtle floating dust motes in the overhead tungsten light cone
  useEffect(() => {
    if (!showDust) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(320, Math.floor(rect.width * 0.5));
      height = Math.max(180, Math.floor(rect.height * 0.5));
      canvas.width = width;
      canvas.height = height;
    };
    resize();
    window.addEventListener('resize', resize);

    const particles: DustParticle[] = Array.from({ length: 42 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.16,
      vy: -0.05 - Math.random() * 0.14,
      r: 0.65 + Math.random() * 1.25,
      alpha: 0.10 + Math.random() * 0.28,
      phase: Math.random() * Math.PI * 2,
    }));

    let t = 0;
    const draw = () => {
      rafId = window.requestAnimationFrame(draw);
      if (document.hidden) return;
      t += 0.016;
      ctx.clearRect(0, 0, width, height);

      const flicker =
        0.93 +
        Math.sin(t * 7.3) * 0.025 +
        Math.sin(t * 23.1) * 0.015 +
        (Math.random() < 0.012 ? -0.08 : 0);

      for (const p of particles) {
        p.x += p.vx + Math.sin(t * 0.7 + p.phase) * 0.07;
        p.y += p.vy;
        if (p.y < -6) {
          p.y = height + 6;
          p.x = Math.random() * width;
        }
        if (p.x < -6) p.x = width + 6;
        if (p.x > width + 6) p.x = -6;

        const dx = Math.abs(p.x - width * 0.5) / (width * 0.42);
        const beamFactor = Math.max(0.05, 1 - dx * dx);
        ctx.fillStyle = `rgba(253, 224, 165, ${p.alpha * beamFactor * flicker})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [showDust]);

  return (
    <>
      {showDust && (
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 z-20 w-full h-full opacity-85"
        />
      )}

      {/* PS1 Retro Ordered Dither & Scanline Grid (only when PS1 mode toggled on) */}
      {ps1Mode && (
        <>
          <div
            className="pointer-events-none absolute inset-0 z-30 opacity-[0.13]"
            style={{
              backgroundImage:
                'repeating-linear-gradient(0deg, rgba(0,0,0,0.65) 0px, rgba(0,0,0,0.65) 1px, transparent 1px, transparent 3px)',
            }}
          />
          <div
            className="pointer-events-none absolute inset-0 z-30 opacity-[0.075]"
            style={{
              backgroundImage: 'radial-gradient(rgba(255,245,220,0.5) 1px, transparent 0)',
              backgroundSize: '4px 4px',
            }}
          />
        </>
      )}

      {/* Deep Claustrophobic Vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-30 transition-all duration-300"
        style={{
          boxShadow: selfAimTension
            ? 'inset 0 0 210px rgba(0, 0, 0, 0.96), inset 0 0 95px rgba(130, 22, 18, 0.45)'
            : ps1Mode
              ? 'inset 0 0 155px rgba(0, 0, 0, 0.94)'
              : 'inset 0 0 118px rgba(0, 0, 0, 0.80)',
        }}
      />

      {/* Self-Aim Heartbeat Dread Edge Pulse */}
      {selfAimTension && (
        <div
          className="pointer-events-none absolute inset-0 z-30 animate-pulse"
          style={{
            boxShadow: 'inset 0 0 140px rgba(184, 51, 42, 0.42)',
          }}
        />
      )}

      {/* Low-HP crimson heartbeat edge pulse */}
      {lowHpCritical && !selfAimTension && (
        <div
          className="pointer-events-none absolute inset-0 z-30 animate-pulse"
          style={{
            boxShadow: 'inset 0 0 130px rgba(184, 51, 42, 0.55)',
          }}
        />
      )}

      {/* Adrenaline Crimson Tunnel Vision */}
      {adrenalineRush && (
        <div
          className="pointer-events-none absolute inset-0 z-30 animate-pulse"
          style={{
            boxShadow: 'inset 0 0 160px rgba(184, 51, 42, 0.68)',
            background:
              'radial-gradient(circle at center, transparent 42%, rgba(92,16,24,0.38) 100%)',
          }}
        />
      )}

      {/* Expired Medicine Poison Toxic Haze */}
      {poisonBlur && (
        <div
          className="pointer-events-none absolute inset-0 z-30 backdrop-blur-[3px] transition-opacity duration-300"
          style={{
            boxShadow: 'inset 0 0 140px rgba(163, 230, 53, 0.42)',
            background: 'rgba(54, 83, 20, 0.22)',
          }}
        />
      )}

      {/* Subtle warm amber muzzle blast flash (never washes out the dark cellar!) */}
      {muzzleFlash && !hitImpactFlash && (
        <div
          className="pointer-events-none absolute inset-0 z-40 bg-amber-100/10 transition-opacity duration-100"
          style={{
            boxShadow:
              'inset 10px 0 28px rgba(200,138,59,0.28), inset -10px 0 28px rgba(184,51,42,0.24)',
          }}
        />
      )}

      {/* 80ms blinding white-orange blast impact flash when player is directly hit! */}
      {hitImpactFlash && (
        <div
          className="pointer-events-none absolute inset-0 z-50"
          style={{
            background:
              'radial-gradient(circle at center, rgba(255,248,230,0.92) 0%, rgba(255,152,48,0.75) 55%, rgba(184,51,42,0.85) 100%)',
          }}
        />
      )}

      {/* Cinematic 4-Beat Defibrillator Blackout -> CRT Static -> Live EKG -> 200J Shock -> Eyelid Blur Recovery */}
      {revivePhase !== 'none' && doctorRevivePhase === 'none' && (
        <div
          className={`pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center transition-all ${
            revivePhase === 'blackout'
              ? 'bg-[#030404] opacity-100 duration-100'
              : revivePhase === 'shock'
                ? 'bg-[#082418]/92 opacity-100 duration-150'
                : 'bg-black/15 opacity-0 backdrop-blur-[10px] duration-700'
          }`}
        >
          {revivePhase === 'blackout' && crtStaticBurst && (
            <canvas
              ref={staticCanvasRef}
              width={240}
              height={135}
              className="absolute inset-0 w-full h-full object-cover opacity-90"
              style={{ imageRendering: 'pixelated' }}
            />
          )}

          {revivePhase === 'blackout' && !crtStaticBurst && (
            <div className="flex flex-col items-center gap-3">
              <canvas
                ref={ekgCanvasRef}
                width={380}
                height={92}
                className="w-[280px] sm:w-[380px] h-[72px] sm:h-[92px] opacity-90"
              />
              <div className="font-mono text-[10px] tracking-[0.38em] text-[#d8d4c8]/45 uppercase">
                NABIZ ZAYIF • DEFİBRİLATÖR ŞARJ EDİLİYOR
              </div>
            </div>
          )}

          {revivePhase === 'shock' && (
            <div
              className="w-full h-full flex flex-col items-center justify-center gap-2.5"
              style={{
                background:
                  'radial-gradient(circle at center, rgba(210,255,232,0.42) 0%, rgba(16,88,58,0.85) 52%, rgba(3,12,8,0.96) 100%)',
              }}
            >
              <div className="w-72 h-[2px] bg-[#38d389] shadow-[0_0_24px_#38d389]" />
              <div className="font-mono text-sm sm:text-base font-black tracking-[0.34em] text-[#e6fff2] uppercase drop-shadow-[0_0_16px_rgba(56,211,137,0.9)]">
                ⚡ 200J ŞARJ • ŞOK ⚡
              </div>
              <div className="w-72 h-[2px] bg-[#38d389] shadow-[0_0_24px_#38d389]" />
            </div>
          )}

          {revivePhase === 'recover' && (
            <>
              <div className="absolute inset-x-0 top-0 h-[14%] bg-gradient-to-b from-black via-black/70 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 h-[14%] bg-gradient-to-t from-black via-black/70 to-transparent" />
            </>
          )}
        </div>
      )}

      {/* Classic Round 1-2 Doctor Bathroom Revival Cinematic (Flatline EKG -> 200J Shock -> Blurred Bathroom Awakening) */}
      {doctorRevivePhase !== 'none' && (
        <div className="pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#030404]">
          {doctorRevivePhase === 'bathroom' && (
            <img
              src="/assets/buckshot/lobby_bg.jpg"
              alt="Banyo Uyanışı"
              className="absolute inset-0 w-full h-full object-cover opacity-50 blur-[3px] brightness-75 transition-all duration-700"
            />
          )}

          {doctorRevivePhase === 'flatline' && (
            <div className="relative z-10 flex flex-col items-center gap-3.5">
              <canvas
                ref={ekgCanvasRef}
                width={380}
                height={92}
                className="w-[280px] sm:w-[380px] h-[72px] sm:h-[92px]"
              />
              <div className="font-mono text-xs sm:text-sm font-black tracking-[0.38em] text-[#b8332a] uppercase animate-pulse">
                — DÜZ ÇİZGİ • KALP DURDU —
              </div>
              <div className="font-mono text-[10px] text-[#d8d4c8]/55 tracking-[0.26em] uppercase">
                BANYODAN ADIM SESLERİ YAKLAŞIYOR...
              </div>
            </div>
          )}

          {doctorRevivePhase === 'shock' && (
            <div
              className="relative z-10 flex flex-col items-center gap-3 w-full h-full justify-center"
              style={{
                background:
                  'radial-gradient(circle at center, rgba(210,255,232,0.40) 0%, rgba(12,72,48,0.88) 54%, rgba(2,10,6,0.97) 100%)',
              }}
            >
              <div className="w-80 h-[2px] bg-[#38d389] shadow-[0_0_30px_#38d389]" />
              <div className="font-mono text-base sm:text-xl font-black tracking-[0.28em] text-[#e6fff2] uppercase">
                ⚡ DOKTOR: KALK! DAHA BİTMEDİ! ⚡
              </div>
              <div className="font-mono text-[11px] tracking-[0.34em] text-[#38d389] uppercase">
                200J DEFİBRİLATÖR ŞOKU
              </div>
              <div className="w-80 h-[2px] bg-[#38d389] shadow-[0_0_30px_#38d389]" />
            </div>
          )}

          {doctorRevivePhase === 'bathroom' && (
            <div className="relative z-10 flex flex-col items-center gap-2 px-6 py-4 bg-[#0b0d0e]/88 border border-[#c88a3b]/45 backdrop-blur-md">
              <div className="font-mono text-xs sm:text-sm font-black tracking-[0.26em] text-[#c88a3b] uppercase">
                BANYO KAPISINI İTİP MASAYA DÖNÜYORSUN...
              </div>
              <div className="font-mono text-[11px] text-[#d8d4c8]/75">
                Kruvpiye gölgelerin içinde seni bekliyor.
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
