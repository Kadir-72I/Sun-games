import React, { useEffect, useRef } from 'react';

interface AtmosphereOverlayProps {
  showDust?: boolean;
  ps1Mode?: boolean;
  lowHpCritical?: boolean;
  muzzleFlash?: boolean;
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
 * Full-screen Mike Klubnika PS1 / Industrial CRT Post-Processing Layer:
 * - Volumetric flickering overhead lamp cone + drifting dust motes
 * - Toggleable PS1 dither grid + CRT scanlines + blast chromatic aberration
 * - Adrenaline crimson tunnel-vision & Expired Medicine toxic sway
 * - Live blast Defibrillator shock & Classic Round 1-2 Doctor Bathroom Revival!
 */
export const AtmosphereOverlay: React.FC<AtmosphereOverlayProps> = ({
  showDust = true,
  ps1Mode = false,
  lowHpCritical = false,
  muzzleFlash = false,
  adrenalineRush = false,
  poisonBlur = false,
  revivePhase,
  doctorRevivePhase = 'none',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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

    const particles: DustParticle[] = Array.from({ length: 48 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.18,
      vy: -0.06 - Math.random() * 0.16,
      r: 0.7 + Math.random() * 1.4,
      alpha: 0.12 + Math.random() * 0.34,
      phase: Math.random() * Math.PI * 2,
    }));

    let t = 0;
    const draw = () => {
      rafId = window.requestAnimationFrame(draw);
      if (document.hidden) return;
      t += 0.016;
      ctx.clearRect(0, 0, width, height);

      const flicker =
        0.92 +
        Math.sin(t * 7.3) * 0.03 +
        Math.sin(t * 23.1) * 0.02 +
        (Math.random() < 0.015 ? -0.1 : 0);

      const coneGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.02,
        width * 0.03,
        width * 0.5,
        height * 0.46,
        width * 0.50,
      );
      coneGrad.addColorStop(0, `rgba(245, 198, 110, ${0.15 * flicker})`);
      coneGrad.addColorStop(0.5, `rgba(148, 163, 98, ${0.055 * flicker})`);
      coneGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = coneGrad;
      ctx.fillRect(0, 0, width, height);

      for (const p of particles) {
        p.x += p.vx + Math.sin(t * 0.7 + p.phase) * 0.08;
        p.y += p.vy;
        if (p.y < -6) {
          p.y = height + 6;
          p.x = Math.random() * width;
        }
        if (p.x < -6) p.x = width + 6;
        if (p.x > width + 6) p.x = -6;

        const dx = Math.abs(p.x - width * 0.5) / (width * 0.46);
        const beamFactor = Math.max(0.08, 1 - dx * dx);
        ctx.fillStyle = `rgba(253, 230, 175, ${p.alpha * beamFactor * flicker})`;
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
          className="pointer-events-none absolute inset-0 z-20 w-full h-full opacity-90"
        />
      )}

      {/* PS1 Retro Ordered Dither & Scanline Grid (when PS1 mode active) */}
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
              backgroundImage:
                'radial-gradient(rgba(255,245,220,0.5) 1px, transparent 0)',
              backgroundSize: '4px 4px',
            }}
          />
        </>
      )}

      {/* Deep Claustrophobic CRT Vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-30"
        style={{
          boxShadow: ps1Mode
            ? 'inset 0 0 155px rgba(0, 0, 0, 0.94)'
            : 'inset 0 0 110px rgba(0, 0, 0, 0.78)',
        }}
      />

      {/* Low-HP crimson heartbeat edge pulse */}
      {lowHpCritical && (
        <div
          className="pointer-events-none absolute inset-0 z-30 animate-pulse"
          style={{
            boxShadow: 'inset 0 0 130px rgba(220, 38, 38, 0.60)',
          }}
        />
      )}

      {/* Adrenaline Crimson Tunnel Vision */}
      {adrenalineRush && (
        <div
          className="pointer-events-none absolute inset-0 z-30 animate-pulse"
          style={{
            boxShadow: 'inset 0 0 160px rgba(244, 63, 94, 0.72)',
            background:
              'radial-gradient(circle at center, transparent 42%, rgba(136,19,55,0.42) 100%)',
          }}
        />
      )}

      {/* Expired Medicine Poison Toxic Haze */}
      {poisonBlur && (
        <div
          className="pointer-events-none absolute inset-0 z-30 backdrop-blur-[3px] transition-opacity duration-300"
          style={{
            boxShadow: 'inset 0 0 140px rgba(163, 230, 53, 0.45)',
            background: 'rgba(54, 83, 20, 0.22)',
          }}
        />
      )}

      {/* Room-wide white-amber muzzle blast flash + chromatic edge split */}
      {muzzleFlash && (
        <div
          className="pointer-events-none absolute inset-0 z-40 bg-amber-100/28 transition-opacity duration-100"
          style={{
            boxShadow:
              'inset 12px 0 36px rgba(239,68,68,0.45), inset -12px 0 36px rgba(56,189,248,0.40)',
          }}
        />
      )}

      {/* Single-Hit Defibrillator Blackout & Shock Revive Overlay */}
      {revivePhase !== 'none' && doctorRevivePhase === 'none' && (
        <div
          className={`pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center transition-all duration-300 ${
            revivePhase === 'blackout'
              ? 'bg-black opacity-100'
              : revivePhase === 'shock'
                ? 'bg-emerald-950/92 opacity-100'
                : 'bg-black/35 opacity-0'
          }`}
        >
          {revivePhase === 'blackout' && (
            <div className="font-mono text-xs tracking-[0.35em] text-red-500/80 uppercase animate-pulse">
              — SİNYAL KAYBI —
            </div>
          )}
          {revivePhase === 'shock' && (
            <div className="flex flex-col items-center gap-2 animate-bounce">
              <div className="w-64 h-1 bg-emerald-400 shadow-[0_0_25px_#34d399]" />
              <div className="font-mono text-sm sm:text-base font-black tracking-[0.3em] text-emerald-300 uppercase drop-shadow-[0_0_14px_rgba(52,211,153,0.9)]">
                ⚡ DEFİBRİLATÖR ŞOKU — 200J ⚡
              </div>
              <div className="w-64 h-1 bg-emerald-400 shadow-[0_0_25px_#34d399]" />
            </div>
          )}
        </div>
      )}

      {/* Authentic Buckshot Roulette Classic Round 1-2 Doctor Bathroom Revival Cinematic! */}
      {doctorRevivePhase !== 'none' && (
        <div className="pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-black">
          {doctorRevivePhase === 'bathroom' && (
            <img
              src="/assets/buckshot/lobby_bg.jpg"
              alt="Banyo Uyanışı"
              className="absolute inset-0 w-full h-full object-cover opacity-55 blur-[2px] brightness-75 animate-pulse"
            />
          )}

          {doctorRevivePhase === 'flatline' && (
            <div className="relative z-10 flex flex-col items-center gap-4">
              <div className="w-80 h-0.5 bg-red-500 shadow-[0_0_18px_#ef4444]" />
              <div className="font-mono text-xs sm:text-sm font-black tracking-[0.4em] text-red-400 uppercase animate-pulse">
                — KALP DURDU • DÜZ ÇİZGİ —
              </div>
              <div className="font-mono text-[11px] text-stone-400 tracking-widest">
                BANYODAN ADIM SESLERİ GELİYOR...
              </div>
            </div>
          )}

          {doctorRevivePhase === 'shock' && (
            <div className="relative z-10 flex flex-col items-center gap-3 bg-emerald-950/90 w-full h-full justify-center">
              <div className="w-96 h-1.5 bg-emerald-300 shadow-[0_0_35px_#34d399]" />
              <div className="font-mono text-lg sm:text-2xl font-black tracking-[0.26em] text-emerald-200 uppercase animate-bounce">
                ⚡ DOKTOR: KALK! DAHA BİTMEDİ! ⚡
              </div>
              <div className="font-mono text-xs tracking-[0.35em] text-emerald-400">
                DEFİBRİLATÖR — 200 JOULE YÜKLENDİ
              </div>
              <div className="w-96 h-1.5 bg-emerald-300 shadow-[0_0_35px_#34d399]" />
            </div>
          )}

          {doctorRevivePhase === 'bathroom' && (
            <div className="relative z-10 flex flex-col items-center gap-2 px-6 py-4 rounded bg-black/80 border border-amber-500/60">
              <div className="font-mono text-sm sm:text-base font-black tracking-[0.25em] text-amber-300 uppercase">
                BANYO KAPISINI İTİP MASAYA DÖNÜYORSUN...
              </div>
              <div className="font-mono text-xs text-stone-300">
                Kruvpiye gölgelerin içinde seni bekliyor.
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
