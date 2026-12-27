import React, { useEffect, useRef } from 'react';
import { Crown, Globe2, History, Sparkles, Trophy, Users } from 'lucide-react';
import { calculateNationFinances, getNationProvinces } from '../engine';
import { getLeaderInfo } from '../leaders';
import type { ImperiumGameState } from '../types';
import { NationFlag } from './NationFlag';

interface WorldConquestModalProps {
  state: ImperiumGameState;
  onOpenTimelapse: () => void;
  onContinue: () => void;
}

export const WorldConquestModal: React.FC<WorldConquestModalProps> = ({
  state,
  onOpenTimelapse,
  onContinue,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const player = state.nations[state.playerNationId];

  // Animated Imperial Gold Fireworks & Confetti Canvas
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
      color: string;
      alpha: number;
      decay: number;
      isConfetti: boolean;
      rot: number;
      vrot: number;
    }

    const palette = ['#fbbf24', '#fde047', '#f59e0b', '#38bdf8', '#f43f5e', '#34d399', '#ffffff'];
    const particles: Particle[] = [];

    const spawnFirework = () => {
      const cx = canvas.width * (0.15 + Math.random() * 0.7);
      const cy = canvas.height * (0.12 + Math.random() * 0.42);
      const baseColor = palette[Math.floor(Math.random() * palette.length)];
      for (let i = 0; i < 42; i++) {
        const ang = (i / 42) * Math.PI * 2 + Math.random() * 0.15;
        const spd = 1.6 + Math.random() * 4.2;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 2.2 + Math.random() * 2.4,
          color: i % 3 === 0 ? '#fef08a' : baseColor,
          alpha: 1,
          decay: 0.011 + Math.random() * 0.01,
          isConfetti: false,
          rot: 0,
          vrot: 0,
        });
      }
    };

    const spawnConfetti = () => {
      for (let i = 0; i < 6; i++) {
        particles.push({
          x: Math.random() * canvas.width,
          y: -12,
          vx: (Math.random() - 0.5) * 1.4,
          vy: 1.5 + Math.random() * 2.4,
          size: 5 + Math.random() * 5,
          color: palette[Math.floor(Math.random() * palette.length)],
          alpha: 0.95,
          decay: 0.0028,
          isConfetti: true,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.16,
        });
      }
    };

    spawnFirework();
    let frame = 0;

    const tick = () => {
      if (document.hidden) {
        raf = requestAnimationFrame(tick);
        return;
      }
      frame++;
      if (frame % 38 === 0) spawnFirework();
      if (frame % 6 === 0 && particles.length < 420) spawnConfetti();

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        if (!p.isConfetti) {
          p.vy += 0.045;
          p.vx *= 0.985;
        } else {
          p.rot += p.vrot;
          p.x += Math.sin(frame * 0.04 + i) * 0.4;
        }
        p.alpha -= p.decay;
        if (p.alpha <= 0 || p.y > canvas.height + 20) {
          particles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;
        if (p.isConfetti) {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.size * 0.5, -p.size * 0.25, p.size, p.size * 0.5);
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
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

  const owned = getNationProvinces(state, player.id);
  const fin = calculateNationFinances(state, player.id);
  const leader = getLeaderInfo(state.scenarioId, player.id, player.name, player.isRebel);
  const photo = leader.photoUrl ?? player.leaderPhotoUrl;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/88 p-4 backdrop-blur-md">
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-0" />

      <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-3xl border-2 border-amber-400/80 bg-gradient-to-b from-[#0f1c3d]/95 via-[#091228]/98 to-[#060c1b]/98 p-6 text-center text-slate-100 shadow-[0_0_80px_rgba(251,191,36,0.35)]">
        {/* Rotating Golden Crown Emblem */}
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-amber-300 bg-amber-400/20 shadow-[0_0_36px_rgba(251,191,36,0.55)]">
          <Crown className="h-11 w-11 animate-bounce text-amber-300" />
        </div>

        <div className="mt-3 flex items-center justify-center gap-2 text-xs font-extrabold uppercase tracking-[0.25em] text-amber-300">
          <Sparkles className="h-4 w-4" />
          Mutlak Dünya Hâkimiyeti
          <Sparkles className="h-4 w-4" />
        </div>

        <h1 className="mt-1 bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text font-serif text-3xl font-black tracking-wide text-transparent sm:text-4xl">
          DÜNYA İMPARATORLUĞU KURULDU!
        </h1>

        {/* Flag + Leader Portrait Showcase */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-4">
          <div className="flex items-center gap-3 rounded-2xl border border-amber-400/40 bg-slate-950/75 px-4 py-3 shadow-lg">
            <NationFlag nationId={player.id} color={player.color} name={player.name} size="lg" />
            <div className="text-left">
              <div className="font-serif text-lg font-bold text-amber-100">{player.name}</div>
              <div className="text-xs text-slate-300">{leader.name} • {leader.title}</div>
            </div>
            {photo && (
              <img
                src={photo}
                alt={leader.name}
                className="h-12 w-12 rounded-xl border border-amber-300/60 object-cover object-top shadow"
              />
            )}
          </div>
        </div>

        {/* Conquest Grand Stats */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-amber-400/25 bg-slate-900/80 p-3">
            <Globe2 className="mx-auto h-4 w-4 text-amber-400" />
            <div className="mt-1 font-mono text-lg font-extrabold text-amber-200">
              {owned.length.toLocaleString('tr-TR')}
            </div>
            <div className="text-[10px] uppercase text-slate-400">Fethedilen Şehir</div>
          </div>
          <div className="rounded-xl border border-amber-400/25 bg-slate-900/80 p-3">
            <Users className="mx-auto h-4 w-4 text-sky-400" />
            <div className="mt-1 font-mono text-lg font-extrabold text-sky-200">
              {(fin.totalPopulation / 1_000_000).toFixed(1)}M
            </div>
            <div className="text-[10px] uppercase text-slate-400">Toplam Nüfus</div>
          </div>
          <div className="rounded-xl border border-amber-400/25 bg-slate-900/80 p-3">
            <Trophy className="mx-auto h-4 w-4 text-emerald-400" />
            <div className="mt-1 font-mono text-lg font-extrabold text-emerald-200">
              {state.year}
            </div>
            <div className="text-[10px] uppercase text-slate-400">Zafer Yılı (T{state.turn})</div>
          </div>
          <div className="rounded-xl border border-amber-400/25 bg-slate-900/80 p-3">
            <Crown className="mx-auto h-4 w-4 text-violet-400" />
            <div className="mt-1 font-mono text-lg font-extrabold text-violet-200">
              Sv.{player.techLevel}
            </div>
            <div className="text-[10px] uppercase text-slate-400">Teknoloji Zirvesi</div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenTimelapse}
            className="flex items-center gap-2 rounded-xl border border-sky-400/60 bg-sky-500/20 px-5 py-2.5 text-xs font-extrabold text-sky-100 transition hover:bg-sky-500/35"
          >
            <History className="h-4 w-4" />
            Harita Timelapse İzle
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 px-6 py-2.5 text-xs font-black text-slate-950 shadow-lg transition hover:brightness-110"
          >
            Oynamaya Devam Et
          </button>
        </div>
      </div>
    </div>
  );
};
