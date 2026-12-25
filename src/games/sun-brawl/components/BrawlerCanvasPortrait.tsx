import React, { useEffect, useRef } from 'react';
import { drawStylizedBrawler } from '../brawlerSprites';
import { BRAWLERS } from '../data';
import type { BrawlerId } from '../types';

export type PortraitMood = 'idle' | 'victory' | 'defeat';

interface BrawlerCanvasPortraitProps {
  brawlerId: BrawlerId;
  size?: number;
  animate?: boolean;
  mood?: PortraitMood;
  className?: string;
}

/**
 * Live 60 FPS Canvas 2D Brawler Portrait using our 360-degree animated stylized 2.5D character art
 * (replaces all old static T-pose PNG portraits across Lobby, Hero Details, Post-Match & Starr Drops!).
 */
export const BrawlerCanvasPortrait: React.FC<BrawlerCanvasPortraitProps> = ({
  brawlerId,
  size = 180,
  animate = true,
  mood = 'idle',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spec = BRAWLERS[brawlerId];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.max(32, Math.round(size * dpr));
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }

    const renderFrame = (timeSec: number) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const charScale = size / 84;
      const aimAngle =
        mood === 'victory'
          ? -0.45 + Math.sin(timeSec * 5) * 0.25
          : mood === 'defeat'
            ? 0.55
            : 0.16 + Math.sin(timeSec * 1.9) * 0.16;

      drawStylizedBrawler(
        ctx,
        brawlerId,
        size * 0.5,
        size * 0.68,
        aimAngle,
        mood === 'victory' ? timeSec * 10 : 0,
        charScale,
        {
          timeSec,
          idlePhase: timeSec * 3.1,
          speedRatio: mood === 'victory' ? 0.5 : 0,
          mood,
          recoil: mood === 'victory' ? Math.max(0, Math.sin(timeSec * 6) - 0.65) : 0,
        },
      );
      ctx.restore();
    };

    if (!animate) {
      renderFrame(0.6);
      return;
    }

    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      renderFrame(now * 0.001);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [brawlerId, size, animate, mood]);

  return (
    <div
      className={`relative flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {/* Glowing radial spotlight behind hero */}
      <div
        className={`pointer-events-none absolute inset-2 rounded-full blur-2xl ${
          mood === 'victory' ? 'opacity-70' : mood === 'defeat' ? 'opacity-20' : 'opacity-45'
        }`}
        style={{ backgroundColor: mood === 'victory' ? '#facc15' : spec.accentColor }}
      />
      <canvas
        ref={canvasRef}
        width={size}
        height={size}
        className="relative z-10 block h-full w-full"
      />
    </div>
  );
};
