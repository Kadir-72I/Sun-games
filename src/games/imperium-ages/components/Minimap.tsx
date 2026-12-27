import React, { useEffect, useRef } from 'react';
import type { MapCamera } from '../mapRenderer';
import type { ImperiumGameState } from '../types';
import { getWorldMap, MAP_H, MAP_W } from '../worldMap';

interface MinimapProps {
  state: ImperiumGameState;
  stateVersion: number;
  cameraRef: React.MutableRefObject<MapCamera>;
  viewportSize: { w: number; h: number };
  onJumpToWorld: (wx: number, wy: number) => void;
}

const MINI_W = 224;
const MINI_H = 112;

export const Minimap: React.FC<MinimapProps> = ({
  state,
  stateVersion,
  cameraRef,
  viewportSize,
  onJumpToWorld,
}) => {
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Redraw static nation colors only when game state changes
  useEffect(() => {
    const canvas = baseCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#071326';
    ctx.fillRect(0, 0, MINI_W, MINI_H);

    const sx = MINI_W / MAP_W;
    const sy = MINI_H / MAP_H;
    const { provinces } = getWorldMap();

    for (let i = 0; i < provinces.length; i++) {
      const geo = provinces[i];
      if (geo.isSea) continue;
      const ps = state.provinces[geo.id];
      if (!ps) continue;
      const nation = state.nations[ps.controllerId] ?? state.nations[ps.ownerId];
      ctx.fillStyle = nation?.color ?? '#334155';
      const [b0, b1, b2, b3] = geo.bounds;
      const x = b0 * sx;
      const y = b1 * sy;
      const w = Math.max(1.4, (b2 - b0) * sx);
      const h = Math.max(1.4, (b3 - b1) * sy);
      ctx.fillRect(x, y, w, h);
    }
  }, [state, stateVersion]);

  // Lightweight viewport rectangle refresh (10fps polling is plenty & 0 overhead)
  useEffect(() => {
    const drawRect = () => {
      const ov = overlayCanvasRef.current;
      if (!ov) return;
      const ctx = ov.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, MINI_W, MINI_H);

      const cam = cameraRef.current;
      const vw = viewportSize.w / Math.max(0.2, cam.zoom);
      const vh = viewportSize.h / Math.max(0.2, cam.zoom);
      const sx = MINI_W / MAP_W;
      const sy = MINI_H / MAP_H;

      const rx = (cam.x - vw * 0.5) * sx;
      const ry = (cam.y - vh * 0.5) * sy;
      const rw = Math.min(MINI_W, Math.max(10, vw * sx));
      const rh = Math.min(MINI_H, Math.max(8, vh * sy));

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
      ctx.fillRect(rx, ry, rw, rh);
    };

    drawRect();
    const id = window.setInterval(() => {
      if (!document.hidden) drawRect();
    }, 120);
    return () => window.clearInterval(id);
  }, [cameraRef, viewportSize]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    onJumpToWorld(nx * MAP_W, ny * MAP_H);
  };

  return (
    <div
      onClick={handleClick}
      className="relative cursor-pointer overflow-hidden rounded-xl border border-white/[0.1] bg-[#0F172A] shadow-2xl transition hover:border-[#D4A351]/50"
      style={{ width: MINI_W, height: MINI_H }}
      title="Haritada hızla ışınlanmak için tıkla"
    >
      <canvas ref={baseCanvasRef} width={MINI_W} height={MINI_H} className="block h-full w-full" />
      <canvas
        ref={overlayCanvasRef}
        width={MINI_W}
        height={MINI_H}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      <div className="pointer-events-none absolute bottom-1 right-1.5 rounded bg-[#0F172A]/85 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wider text-slate-300">
        Dünya
      </div>
    </div>
  );
};
