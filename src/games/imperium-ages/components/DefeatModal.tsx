import React, { useEffect, useRef } from 'react';
import {
  Calendar,
  Eye,
  Flame,
  History,
  Home,
  RotateCcw,
  Skull,
  Sparkles,
  Swords,
} from 'lucide-react';
import { getLeaderInfo } from '../leaders';
import type { ImperiumGameState } from '../types';
import { NationFlag } from './NationFlag';

interface DefeatModalProps {
  state: ImperiumGameState;
  isMultiplayer: boolean;
  onOpenTimelapse: () => void;
  onRetry: () => void;
  onSpectate: () => void;
  onBackToLobby: () => void;
}

export const DefeatModal: React.FC<DefeatModalProps> = ({
  state,
  isMultiplayer,
  onOpenTimelapse,
  onRetry,
  onSpectate,
  onBackToLobby,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const player = state.nations[state.playerNationId];

  // Dramatic Fall-of-Empire Canvas: rising burning embers, drifting ash & crimson smoke glow
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    interface Particle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      alpha: number;
      decay: number;
      isEmber: boolean;
      hue: number;
      phase: number;
    }

    const particles: Particle[] = [];

    const spawnEmber = () => {
      particles.push({
        x: Math.random() * canvas.width,
        y: canvas.height + 10,
        vx: (Math.random() - 0.5) * 1.1,
        vy: -(1.1 + Math.random() * 2.5),
        size: 1.6 + Math.random() * 2.8,
        alpha: 0.75 + Math.random() * 0.25,
        decay: 0.0035 + Math.random() * 0.004,
        isEmber: true,
        hue: 8 + Math.random() * 34, // crimson to orange-gold
        phase: Math.random() * Math.PI * 2,
      });
    };

    const spawnAsh = () => {
      particles.push({
        x: Math.random() * canvas.width,
        y: -12,
        vx: (Math.random() - 0.35) * 0.85,
        vy: 0.65 + Math.random() * 1.35,
        size: 2.2 + Math.random() * 4.2,
        alpha: 0.35 + Math.random() * 0.3,
        decay: 0.0018 + Math.random() * 0.002,
        isEmber: false,
        hue: 0,
        phase: Math.random() * Math.PI * 2,
      });
    };

    for (let i = 0; i < 55; i++) {
      spawnEmber();
      particles[particles.length - 1].y = Math.random() * canvas.height;
    }
    for (let i = 0; i < 40; i++) {
      spawnAsh();
      particles[particles.length - 1].y = Math.random() * canvas.height;
    }

    let frame = 0;
    const tick = () => {
      frame++;
      if (frame % 3 === 0 && particles.length < 240) spawnEmber();
      if (frame % 5 === 0 && particles.length < 240) spawnAsh();

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Flickering crimson bottom firelight
      const flicker = 0.16 + Math.sin(frame * 0.06) * 0.04;
      const fireGlow = ctx.createRadialGradient(
        canvas.width * 0.5,
        canvas.height * 1.05,
        20,
        canvas.width * 0.5,
        canvas.height * 0.85,
        canvas.height * 0.75,
      );
      fireGlow.addColorStop(0, `rgba(225, 29, 72, ${flicker * 1.6})`);
      fireGlow.addColorStop(0.45, `rgba(127, 29, 29, ${flicker * 0.85})`);
      fireGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = fireGlow;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx + Math.sin(frame * 0.03 + p.phase) * (p.isEmber ? 0.55 : 0.35);
        p.y += p.vy;
        p.alpha -= p.decay;

        if (p.alpha <= 0 || p.y < -25 || p.y > canvas.height + 30) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        if (p.isEmber) {
          ctx.shadowBlur = 10;
          ctx.shadowColor = `hsl(${p.hue}, 95%, 55%)`;
          ctx.fillStyle = `hsl(${p.hue}, 98%, 62%)`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#94a3b8';
          ctx.translate(p.x, p.y);
          ctx.rotate(frame * 0.02 + p.phase);
          ctx.fillRect(-p.size * 0.5, -p.size * 0.25, p.size, p.size * 0.5);
        }
        ctx.restore();
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  if (!player) return null;

  const conqueror = state.defeatedBy ? state.nations[state.defeatedBy] : undefined;
  const conquerorName = conqueror?.name ?? state.defeatedBy ?? 'Düşman Güçler';
  const leader = getLeaderInfo(state.scenarioId, player.id, player.name, player.isRebel);
  const photo = leader.photoUrl ?? player.leaderPhotoUrl;
  const recordedTurns = (state.historyDeltas?.length ?? 0) + (state.historySnapshots?.length ?? 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/88 p-4 backdrop-blur-md">
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-0" />

      <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-3xl border-2 border-rose-500/65 bg-gradient-to-b from-[#230912]/95 via-[#12070d]/98 to-[#070a14]/98 p-6 text-center text-slate-100 shadow-[0_0_90px_rgba(225,29,72,0.38)]">
        {/* Fallen Crown / Skull Emblem */}
        <div className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-rose-500/80 bg-rose-950/75 shadow-[0_0_40px_rgba(244,63,94,0.55)]">
          <Skull className="h-10 w-10 animate-pulse text-rose-400" />
          <Flame className="absolute -bottom-1 -right-1 h-6 w-6 text-orange-400 drop-shadow" />
        </div>

        <div className="mt-3 flex items-center justify-center gap-2 text-xs font-extrabold uppercase tracking-[0.26em] text-rose-400">
          <Swords className="h-3.5 w-3.5" />
          İMPARATORLUK DÜŞTÜ
          <Swords className="h-3.5 w-3.5" />
        </div>

        <h1 className="mt-1 bg-gradient-to-r from-rose-200 via-red-400 to-orange-300 bg-clip-text font-serif text-3xl font-black tracking-wide text-transparent sm:text-4xl">
          TARİHTEN SİLİNDİN!
        </h1>

        <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-slate-300">
          <strong className="text-rose-200">{player.name}</strong> son kalesini de kaybetti ve tarih sahnesinden çekildi.
          Toprakların <strong className="text-amber-300">{conquerorName}</strong> tarafından tamamen ilhak edildi.
        </p>

        {/* Fallen Ruler vs Conqueror Showcase */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <div className="flex items-center gap-3 rounded-2xl border border-rose-500/35 bg-slate-950/75 px-4 py-2.5 opacity-85">
            <div className="grayscale">
              <NationFlag nationId={player.id} color={player.color} name={player.name} size="lg" />
            </div>
            <div className="text-left">
              <div className="font-serif text-base font-bold text-rose-200 line-through decoration-rose-500/80">
                {player.name}
              </div>
              <div className="text-[11px] text-slate-400">{leader.name}</div>
            </div>
            {photo && (
              <img
                src={photo}
                alt={leader.name}
                className="h-11 w-11 rounded-xl border border-rose-500/50 object-cover object-top grayscale"
              />
            )}
          </div>

          {conqueror && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-amber-400/35 bg-slate-950/75 px-4 py-2.5">
              <NationFlag nationId={conqueror.id} color={conqueror.color} name={conqueror.name} size="md" />
              <div className="text-left">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                  Fatih Devlet
                </div>
                <div className="font-serif text-sm font-bold text-amber-100">{conqueror.name}</div>
              </div>
            </div>
          )}
        </div>

        {/* Reign Summary Stats */}
        <div className="mt-5 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-rose-500/25 bg-black/45 p-3">
            <Calendar className="mx-auto h-4 w-4 text-rose-400" />
            <div className="mt-1 font-serif text-lg font-extrabold text-amber-200">{state.year}</div>
            <div className="text-[10px] uppercase text-slate-400">Çöküş Yılı</div>
          </div>
          <div className="rounded-xl border border-rose-500/25 bg-black/45 p-3">
            <History className="mx-auto h-4 w-4 text-sky-400" />
            <div className="mt-1 font-mono text-lg font-extrabold text-sky-200">
              {state.turn.toLocaleString('tr-TR')}
            </div>
            <div className="text-[10px] uppercase text-slate-400">
              Hayatta Kalınan Tur{recordedTurns > 0 ? ` (${recordedTurns} kayıt)` : ''}
            </div>
          </div>
          <div className="rounded-xl border border-rose-500/25 bg-black/45 p-3">
            <Sparkles className="mx-auto h-4 w-4 text-violet-400" />
            <div className="mt-1 font-mono text-lg font-extrabold text-violet-200">
              Sv.{player.techLevel}
            </div>
            <div className="text-[10px] uppercase text-slate-400">Teknoloji Zirvesi</div>
          </div>
        </div>

        {/* Action Buttons including Timelapse */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onOpenTimelapse}
            className="flex items-center gap-2 rounded-xl border border-sky-400/65 bg-sky-500/25 px-5 py-2.5 text-xs font-extrabold text-sky-100 shadow-lg transition hover:bg-sky-500/40"
          >
            <History className="h-4 w-4" />
            Harita Timelapse İzle
          </button>

          {!isMultiplayer && (
            <button
              type="button"
              onClick={onRetry}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 px-5 py-2.5 text-xs font-black text-slate-950 shadow-lg transition hover:brightness-110"
            >
              <RotateCcw className="h-4 w-4" />
              Aynı Ülkeyle Tekrar Dene
            </button>
          )}

          <button
            type="button"
            onClick={onSpectate}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-xs font-bold text-slate-200 transition hover:bg-slate-800"
          >
            <Eye className="h-4 w-4" />
            Haritayı İncele
          </button>

          <button
            type="button"
            onClick={onBackToLobby}
            className="flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-950/60 px-4 py-2.5 text-xs font-bold text-rose-100 transition hover:bg-rose-900/70"
          >
            <Home className="h-4 w-4" />
            Lobiye Dön
          </button>
        </div>
      </div>
    </div>
  );
};
