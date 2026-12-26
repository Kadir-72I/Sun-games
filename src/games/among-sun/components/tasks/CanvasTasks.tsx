import React, { useEffect, useMemo, useRef, useState } from 'react';
import { amongAudio } from '../../audio';

/* =========================================================================
 * 1) ÇÖPÜ BOŞALT (empty_chute — Reference Image 1 Bottom-Left)
 * Left: 60fps Canvas circular glass trash chamber with stylized cel-shaded
 * cans, gears, leaves, crumpled papers & boxes above a bottom iron grate.
 * Right: Yellow-black hazard rail + coiled springs + 3D silver-red PULL LEVER!
 * ========================================================================= */

interface TrashPiece {
  kind: 'can' | 'gear' | 'leaf' | 'paper' | 'box';
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  scale: number;
  color: string;
}

function createInitialTrash(): TrashPiece[] {
  return [
    { kind: 'can', x: 74, y: 124, vx: 0, vy: 0, rot: -0.45, vrot: 0, scale: 1, color: '#D93B3B' },
    { kind: 'gear', x: 122, y: 132, vx: 0, vy: 0, rot: 0.2, vrot: 0, scale: 1.05, color: '#94A3B8' },
    { kind: 'paper', x: 108, y: 98, vx: 0, vy: 0, rot: 0.35, vrot: 0, scale: 1, color: '#E2E8F0' },
    { kind: 'leaf', x: 56, y: 104, vx: 0, vy: 0, rot: -0.3, vrot: 0, scale: 1, color: '#4ADE80' },
    { kind: 'box', x: 94, y: 142, vx: 0, vy: 0, rot: 0.14, vrot: 0, scale: 0.95, color: '#C28B53' },
    { kind: 'can', x: 138, y: 108, vx: 0, vy: 0, rot: 0.72, vrot: 0, scale: 0.9, color: '#38BDF8' },
    { kind: 'leaf', x: 84, y: 84, vx: 0, vy: 0, rot: 0.52, vrot: 0, scale: 0.9, color: '#F59E0B' },
    { kind: 'paper', x: 64, y: 138, vx: 0, vy: 0, rot: -0.5, vrot: 0, scale: 0.92, color: '#CBD5E1' },
    { kind: 'gear', x: 128, y: 82, vx: 0, vy: 0, rot: 0.8, vrot: 0, scale: 0.85, color: '#64748B' },
    { kind: 'box', x: 112, y: 118, vx: 0, vy: 0, rot: -0.22, vrot: 0, scale: 0.88, color: '#B57B45' },
  ];
}

function drawTrashPiece(ctx: CanvasRenderingContext2D, p: TrashPiece) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.scale(p.scale, p.scale);
  ctx.strokeStyle = '#151B22';
  ctx.lineWidth = 1.8;

  if (p.kind === 'can') {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.roundRect(-10, -14, 20, 28, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(-9, -4, 18, 8);
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(-8, -14, 16, 4);
  } else if (p.kind === 'gear') {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = i % 2 === 0 ? 15 : 11;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1E2733';
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (p.kind === 'leaf') {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-11, 0);
    ctx.lineTo(11, 0);
    ctx.stroke();
  } else if (p.kind === 'paper') {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(-11, -10);
    ctx.lineTo(9, -12);
    ctx.lineTo(13, 8);
    ctx.lineTo(-8, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-6, -4);
    ctx.lineTo(6, -5);
    ctx.moveTo(-5, 2);
    ctx.lineTo(7, 1);
    ctx.stroke();
  } else {
    ctx.fillStyle = p.color;
    ctx.fillRect(-12, -10, 24, 20);
    ctx.strokeRect(-12, -10, 24, 20);
    ctx.fillStyle = '#E2C69E';
    ctx.fillRect(-12, -2, 24, 4);
  }
  ctx.restore();
}

export const EmptyChuteTask: React.FC<{
  visual?: boolean;
  onTriggerVisual?: () => void;
  onDone: () => void;
}> = ({ visual, onTriggerVisual, onDone }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [leverPct, setLeverPct] = useState(0); // 0 top .. 100 bottom
  const [dragging, setDragging] = useState(false);
  const [holdSec, setHoldSec] = useState(0);

  const leverRef = useRef(0);
  const piecesRef = useRef<TrashPiece[]>(createInitialTrash());
  const doneRef = useRef(false);
  const visualFiredRef = useRef(false);
  const rumbleAccRef = useRef(0);
  const cbRef = useRef({ onDone, onTriggerVisual, visual });
  cbRef.current = { onDone, onTriggerVisual, visual };

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const W = 200;
    const H = 220;

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const open = leverRef.current >= 78;
      const pieces = piecesRef.current;

      if (open && !doneRef.current) {
        if (cbRef.current.visual && !visualFiredRef.current) {
          visualFiredRef.current = true;
          cbRef.current.onTriggerVisual?.();
        }
        rumbleAccRef.current += dt;
        if (rumbleAccRef.current >= 0.24) {
          rumbleAccRef.current = 0;
          amongAudio.playTrashRumble();
        }
        setHoldSec((prev) => {
          const next = Math.min(1.4, prev + dt);
          if (next >= 1.4 && !doneRef.current) {
            doneRef.current = true;
            cbRef.current.onDone();
          }
          return next;
        });
      }

      // Update trash physics
      for (const p of pieces) {
        if (open) {
          p.vy += 420 * dt;
          p.vx += (Math.random() - 0.5) * 140 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += (p.vrot || (p.x > 100 ? 2.4 : -2.6)) * dt;
        } else {
          // Gentle settling bounce inside chamber when closed
          p.vy = 0;
          p.vx *= 0.85;
        }
      }

      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, W, H);

      // Chamber shake when chute is roaring open!
      ctx.save();
      if (open && !doneRef.current) {
        ctx.translate((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3);
      }

      // Recessed chamber dark backing
      ctx.fillStyle = '#1E2733';
      ctx.fillRect(0, 0, W, H);

      // Circular glass window clip
      ctx.save();
      ctx.beginPath();
      ctx.arc(100, 102, 74, 0, Math.PI * 2);
      ctx.clip();

      const innerGrad = ctx.createRadialGradient(85, 80, 10, 100, 102, 78);
      innerGrad.addColorStop(0, '#4A596B');
      innerGrad.addColorStop(1, '#1F2833');
      ctx.fillStyle = innerGrad;
      ctx.fillRect(20, 20, 160, 170);

      for (const p of pieces) {
        if (p.y < H + 30) drawTrashPiece(ctx, p);
      }

      // Glass curved specular sheen
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(100, 102, 62, -Math.PI * 0.82, -Math.PI * 0.42);
      ctx.stroke();
      ctx.restore();

      // Thick riveted metallic porthole ring
      ctx.strokeStyle = '#151B22';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(100, 102, 74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#7E8E9E';
      ctx.lineWidth = 5;
      ctx.stroke();

      // Bottom Iron Grate Hatch (opens wide when lever pulled down!)
      ctx.fillStyle = '#141A22';
      ctx.strokeStyle = '#151B22';
      ctx.lineWidth = 2;
      ctx.fillRect(26, 182, 148, 28);
      ctx.strokeRect(26, 182, 148, 28);
      if (!open) {
        ctx.fillStyle = '#4B5868';
        for (let gx = 34; gx <= 162; gx += 14) {
          ctx.fillRect(gx, 185, 7, 22);
        }
      } else {
        // Open dark airlock vacuum abyss!
        ctx.fillStyle = '#05080D';
        ctx.fillRect(30, 185, 140, 22);
        ctx.fillStyle = '#38BDF8';
        ctx.globalAlpha = 0.25;
        ctx.fillRect(30, 185, 140, 6);
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const updateLever = (clientY: number) => {
    const r = trackRef.current?.getBoundingClientRect();
    if (!r) return;
    const p = Math.max(0, Math.min(100, ((clientY - r.top) / r.height) * 100));
    if (p >= 78 && leverRef.current < 78) amongAudio.playLeverPull();
    leverRef.current = p;
    setLeverPct(p);
  };

  const releaseLever = () => {
    setDragging(false);
    if (!doneRef.current) {
      leverRef.current = 0;
      setLeverPct(0);
    }
  };

  const pctFilled = Math.min(100, Math.round((holdSec / 1.4) * 100));

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between font-mono text-[11px] font-bold text-slate-300">
        <span>Kırmızı kolu aşağı çek ve hazne boşalana kadar basılı tut!</span>
        <span className="text-amber-300">%{pctFilled}</span>
      </div>

      <div className="grid grid-cols-12 items-center gap-3 rounded-xl border-2 border-[#151B22] bg-[#36414F] p-3 shadow-[inset_0_4px_12px_rgba(0,0,0,0.5)]">
        {/* Left: Circular Glass Trash Chamber */}
        <div className="col-span-7 overflow-hidden rounded-xl border-2 border-[#151B22] bg-[#1E2733]">
          <canvas ref={canvasRef} width={200} height={220} className="block h-[218px] w-full" />
        </div>

        {/* Right: Yellow-Black Hazard Track + Spring-Loaded 3D Metallic Pull Lever */}
        <div className="col-span-5 flex flex-col items-center">
          <div
            ref={trackRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
              updateLever(e.clientY);
            }}
            onPointerMove={(e) => {
              if (!dragging) return;
              updateLever(e.clientY);
            }}
            onPointerUp={releaseLever}
            onPointerCancel={releaseLever}
            className="relative flex h-[204px] w-[104px] flex-col items-center justify-between rounded-lg border-2 border-[#151B22] py-1.5 cursor-grab active:cursor-grabbing touch-none"
            style={{
              backgroundImage:
                'repeating-linear-gradient(-45deg, #D8A62E 0px, #D8A62E 10px, #1E242B 10px, #1E242B 20px)',
            }}
          >
            <span className="rounded bg-[#151B22]/90 px-2 py-0.5 font-mono text-[9px] font-black text-amber-300">
              ▼ ÇEK ▼
            </span>
            {/* Recessed vertical metal slot */}
            <div className="pointer-events-none absolute inset-y-7 left-1/2 w-5 -translate-x-1/2 rounded-full border-2 border-[#151B22] bg-[#0F141A] shadow-inner" />

            {/* 3D Silver-Red Metallic Lever Handle */}
            <div
              style={{ top: `calc(${leverPct * 0.64}% + 22px)` }}
              className={`pointer-events-none absolute inset-x-[-8px] flex items-center justify-center ${
                dragging ? '' : 'transition-all duration-300'
              }`}
            >
              <div className="flex h-10 w-[114px] items-center justify-between rounded-lg border-[2.5px] border-[#151B22] bg-gradient-to-b from-[#94A3B8] to-[#475569] px-1.5 shadow-[0_6px_12px_rgba(0,0,0,0.6),inset_0_2px_0_rgba(255,255,255,0.45)]">
                <span className="h-5 w-2.5 rounded-xs bg-[#2B3440]" />
                <span className="flex h-6 flex-1 mx-1.5 items-center justify-center rounded-md border-2 border-[#151B22] bg-gradient-to-b from-[#EF4444] to-[#991B1B] font-mono text-[10px] font-black text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
                  ÇEK
                </span>
                <span className="h-5 w-2.5 rounded-xs bg-[#2B3440]" />
              </div>
            </div>

            <span className="rounded bg-[#151B22]/90 px-2 py-0.5 font-mono text-[9px] font-black text-emerald-300">
              {leverPct >= 78 ? 'AÇIK!' : 'TUT'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
 * 2) ASTEROİDLERİ TEMİZLE (clear_asteroids — Reference Image 2 Top-Left)
 * Heavy bolted emerald-green CRT radar monitor, scanlines, cratered
 * textured brown-grey polygonal asteroids, crosshair & twin green lasers!
 * ========================================================================= */

interface RockEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  vrot: number;
  verts: number[];
  craters: { ox: number; oy: number; cr: number }[];
}

function spawnRock(startRight = false): RockEntity {
  const r = 17 + Math.random() * 10;
  return {
    x: startRight ? 455 + Math.random() * 40 : 120 + Math.random() * 300,
    y: 34 + Math.random() * 172,
    vx: -(52 + Math.random() * 48),
    vy: (Math.random() - 0.5) * 44,
    r,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() > 0.5 ? 1 : -1) * (0.7 + Math.random() * 1.1),
    verts: Array.from({ length: 9 }, () => 0.78 + Math.random() * 0.28),
    craters: [
      { ox: -r * 0.28, oy: -r * 0.16, cr: r * 0.22 },
      { ox: r * 0.24, oy: r * 0.2, cr: r * 0.17 },
      { ox: r * 0.12, oy: -r * 0.3, cr: r * 0.12 },
    ],
  };
}

export const ClearAsteroidsTask: React.FC<{
  visual?: boolean;
  onTriggerVisual?: () => void;
  onDone: () => void;
}> = ({ visual, onTriggerVisual, onDone }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [left, setLeft] = useState(10);
  const leftRef = useRef(10);
  const aimRef = useRef({ x: 230, y: 120 });
  const doneRef = useRef(false);
  const cbRef = useRef({ onDone, onTriggerVisual, visual });
  cbRef.current = { onDone, onTriggerVisual, visual };

  const stateRef = useRef({
    rocks: Array.from({ length: 5 }, () => spawnRock(false)),
    lasers: [] as { x: number; y: number; life: number }[],
    blasts: [] as { x: number; y: number; life: number }[],
    chunks: [] as { x: number; y: number; vx: number; vy: number; r: number; life: number }[],
  });

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const W = 460;
    const H = 240;

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;

      const st = stateRef.current;
      for (let i = 0; i < st.rocks.length; i++) {
        const rk = st.rocks[i];
        rk.x += rk.vx * dt;
        rk.y += rk.vy * dt;
        rk.rot += rk.vrot * dt;
        if (rk.y < rk.r + 12 || rk.y > H - rk.r - 12) rk.vy *= -1;
        if (rk.x < -rk.r - 16) st.rocks[i] = spawnRock(true);
      }
      st.lasers = st.lasers.map((l) => ({ ...l, life: l.life - dt })).filter((l) => l.life > 0);
      st.blasts = st.blasts.map((b) => ({ ...b, life: b.life - dt })).filter((b) => b.life > 0);
      st.chunks = st.chunks
        .map((p) => ({ ...p, x: p.x + p.vx * dt, y: p.y + p.vy * dt, life: p.life - dt }))
        .filter((p) => p.life > 0);

      // Emerald CRT Screen Gradient Backdrop
      const bg = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.65);
      bg.addColorStop(0, '#0F3626');
      bg.addColorStop(0.7, '#082018');
      bg.addColorStop(1, '#04120D');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Circular Radar Grid + Cross Lines
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.22)';
      ctx.lineWidth = 1;
      for (const rad of [48, 96, 148, 200]) {
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.moveTo(W / 2, 0);
      ctx.lineTo(W / 2, H);
      ctx.stroke();

      // Gentle Rotating Radar Sweep Cone
      const sweepAng = (t * 1.1) % (Math.PI * 2);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(sweepAng);
      const swGrad = ctx.createLinearGradient(0, 0, 210, 0);
      swGrad.addColorStop(0, 'rgba(74, 222, 128, 0.20)');
      swGrad.addColorStop(1, 'rgba(74, 222, 128, 0)');
      ctx.fillStyle = swGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 220, -0.22, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(134, 239, 172, 0.5)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(220, 0);
      ctx.stroke();
      ctx.restore();

      // Cratered Brown-Grey Textured Polygonal Asteroids (Image 2 Top-Left!)
      for (const rk of st.rocks) {
        ctx.save();
        ctx.translate(rk.x, rk.y);
        ctx.rotate(rk.rot);
        ctx.fillStyle = '#80766B';
        ctx.strokeStyle = '#18202B';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        rk.verts.forEach((v, idx) => {
          const a = (idx / rk.verts.length) * Math.PI * 2;
          const px = Math.cos(a) * rk.r * v;
          const py = Math.sin(a) * rk.r * v;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Subtle sunlit upper rim + shaded lower half
        ctx.fillStyle = 'rgba(255, 245, 230, 0.16)';
        ctx.beginPath();
        ctx.arc(-rk.r * 0.18, -rk.r * 0.2, rk.r * 0.45, 0, Math.PI * 2);
        ctx.fill();

        // Dark recessed asteroid craters
        for (const cr of rk.craters) {
          ctx.fillStyle = '#574F47';
          ctx.strokeStyle = '#38322C';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(cr.ox, cr.oy, cr.cr, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Twin Glowing Green Laser Beams from Bottom-Left & Bottom-Right Corners
      for (const l of st.lasers) {
        const a = Math.min(1, l.life / 0.18);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#4ADE80';
        ctx.lineWidth = 6 * a + 1.5;
        ctx.beginPath();
        ctx.moveTo(16, H);
        ctx.lineTo(l.x, l.y);
        ctx.moveTo(W - 16, H);
        ctx.lineTo(l.x, l.y);
        ctx.stroke();
        ctx.strokeStyle = '#ECFDF5';
        ctx.lineWidth = 2.2 * a;
        ctx.stroke();
        ctx.restore();
      }

      // Green Blast Rings & Shattered Rock Chunks
      for (const b of st.blasts) {
        const p = 1 - b.life / 0.32;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - p);
        ctx.strokeStyle = '#86EFAC';
        ctx.lineWidth = 3 * (1 - p);
        ctx.beginPath();
        ctx.arc(b.x, b.y, 10 + p * 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      for (const ch of st.chunks) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, ch.life / 0.42);
        ctx.fillStyle = '#8C8175';
        ctx.strokeStyle = '#18202B';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(ch.x, ch.y, ch.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Crisp Green Targeting Crosshair Reticle
      const aim = aimRef.current;
      ctx.strokeStyle = '#86EFAC';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(aim.x, aim.y, 16, 0, Math.PI * 2);
      ctx.moveTo(aim.x - 24, aim.y);
      ctx.lineTo(aim.x - 7, aim.y);
      ctx.moveTo(aim.x + 7, aim.y);
      ctx.lineTo(aim.x + 24, aim.y);
      ctx.moveTo(aim.x, aim.y - 24);
      ctx.lineTo(aim.x, aim.y - 7);
      ctx.moveTo(aim.x, aim.y + 7);
      ctx.lineTo(aim.x, aim.y + 24);
      ctx.stroke();

      // Subtle CRT Scanlines Overlay
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      for (let sy = 0; sy < H; sy += 4) {
        ctx.fillRect(0, sy, W, 1);
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const updateAim = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    aimRef.current = {
      x: ((e.clientX - r.left) / r.width) * 460,
      y: ((e.clientY - r.top) / r.height) * 240,
    };
  };

  const fire = (e: React.PointerEvent<HTMLCanvasElement>) => {
    updateAim(e);
    if (doneRef.current) return;
    const { x, y } = aimRef.current;
    const st = stateRef.current;
    amongAudio.playLaser();
    if (cbRef.current.visual) cbRef.current.onTriggerVisual?.();
    st.lasers.push({ x, y, life: 0.18 });

    const hitIdx = st.rocks.findIndex((rk) => Math.hypot(rk.x - x, rk.y - y) <= rk.r + 14);
    if (hitIdx >= 0) {
      const rk = st.rocks[hitIdx];
      st.blasts.push({ x: rk.x, y: rk.y, life: 0.32 });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 65 + Math.random() * 85;
        st.chunks.push({
          x: rk.x,
          y: rk.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: 3 + Math.random() * 3.5,
          life: 0.42,
        });
      }
      st.rocks[hitIdx] = spawnRock(true);
      const next = Math.max(0, leftRef.current - 1);
      leftRef.current = next;
      setLeft(next);
      if (next <= 0 && !doneRef.current) {
        doneRef.current = true;
        cbRef.current.onDone();
      }
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Curved Recessed CRT Bezel */}
      <div className="overflow-hidden rounded-2xl border-[3px] border-[#151B22] bg-[#04120D] shadow-[inset_0_8px_18px_rgba(0,0,0,0.85)]">
        <canvas
          ref={canvasRef}
          width={460}
          height={240}
          onPointerMove={updateAim}
          onPointerDown={fire}
          className="block h-[238px] w-full cursor-crosshair touch-none"
        />
      </div>

      {/* Lower Mechanical Control Strip (Toggle Switches + ATEŞ Badge + Digital Counter) */}
      <div className="flex items-center justify-between rounded-lg border-2 border-[#151B22] bg-[#36414F] px-3 py-2 shadow-inner">
        <div className="flex items-center gap-2">
          <span className="h-4 w-4 rounded-full border-2 border-[#151B22] bg-[#64748B]" />
          <span className="h-4 w-4 rounded-full border-2 border-[#151B22] bg-[#64748B]" />
          <span className="rounded border border-[#151B22] bg-[#1F2733] px-2.5 py-0.5 font-mono text-[10px] font-black text-slate-200">
            ATEŞ: TIKLA
          </span>
        </div>
        <div className="rounded-md border-2 border-[#151B22] bg-[#061A12] px-3 py-1 font-mono text-xs font-black tracking-wider text-[#4ADE80] shadow-inner">
          KALAN: {String(left).padStart(2, '0')}
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
 * 3) ROTAYI DENGELE (stabilize_steering / chart_course)
 * Deep navy star-chart glass screen with 4 golden waypoints; player drags
 * metallic mini spaceship smoothly through all 4 stations!
 * ========================================================================= */

export const ChartCourseTask: React.FC<{ taskId: string; onDone: () => void }> = ({
  taskId,
  onDone,
}) => {
  const waypoints = useMemo(() => {
    const y1 = 45 + Math.floor(Math.random() * 110);
    const y2 = 40 + Math.floor(Math.random() * 120);
    const y3 = 40 + Math.floor(Math.random() * 120);
    const y4 = 45 + Math.floor(Math.random() * 110);
    return [
      { x: 52, y: y1 },
      { x: 175, y: y2 },
      { x: 300, y: y3 },
      { x: 416, y: y4 },
    ];
  }, [taskId]);

  const [step, setStep] = useState(0); // 0 -> moving toward waypoint 1, ..., 3 -> done
  const [shipPos, setShipPos] = useState(waypoints[0]);
  const [dragging, setDragging] = useState(false);
  const doneRef = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const handleMove = (clientX: number, clientY: number) => {
    if (doneRef.current || !svgRef.current) return;
    const r = svgRef.current.getBoundingClientRect();
    const x = Math.max(24, Math.min(444, ((clientX - r.left) / r.width) * 468));
    const y = Math.max(20, Math.min(196, ((clientY - r.top) / r.height) * 216));
    setShipPos({ x, y });

    const nextIdx = step + 1;
    if (nextIdx < waypoints.length) {
      const target = waypoints[nextIdx];
      if (Math.hypot(x - target.x, y - target.y) <= 28) {
        amongAudio.playCourseWaypoint(nextIdx);
        setStep(nextIdx);
        if (nextIdx === waypoints.length - 1 && !doneRef.current) {
          doneRef.current = true;
          setShipPos(target);
          setDragging(false);
          onDone();
        }
      }
    }
  };

  const nextWp = waypoints[Math.min(waypoints.length - 1, step + 1)];
  const shipAngle =
    (Math.atan2(nextWp.y - shipPos.y, nextWp.x - shipPos.x) * 180) / Math.PI;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between font-mono text-[11px] font-bold text-slate-300">
        <span>Uzay gemisini tutup altın rotadaki 4 istasyondan geçir!</span>
        <span className="text-cyan-300">{step + 1} / 4 İSTASYON</span>
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 468 216"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          handleMove(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          handleMove(e.clientX, e.clientY);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        className="block h-[220px] w-full rounded-xl border-[3px] border-[#151B22] bg-[#071528] shadow-[inset_0_6px_18px_rgba(0,0,0,0.85)] cursor-grab active:cursor-grabbing touch-none"
      >
        {/* Starfield & Grid */}
        {Array.from({ length: 34 }, (_, i) => (
          <circle
            key={i}
            cx={(i * 67 + 19) % 460}
            cy={(i * 43 + 13) % 206}
            r={i % 4 === 0 ? 1.8 : 1.1}
            fill={i % 5 === 0 ? '#93C5FD' : '#E2E8F0'}
            opacity={0.35 + (i % 4) * 0.16}
          />
        ))}
        {/* Golden Dashed Target Flight Path */}
        <polyline
          points={waypoints.map((w) => `${w.x},${w.y}`).join(' ')}
          fill="none"
          stroke="#FACC15"
          strokeWidth="3"
          strokeDasharray="9 7"
          opacity="0.7"
        />
        {/* Completed Luminous Cyan Trail */}
        <polyline
          points={[...waypoints.slice(0, step + 1), shipPos]
            .map((w) => `${w.x.toFixed(1)},${w.y.toFixed(1)}`)
            .join(' ')}
          fill="none"
          stroke="#38BDF8"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 4 Star-Chart Waypoint Nodes */}
        {waypoints.map((w, i) => {
          const passed = i <= step;
          const isNext = i === step + 1;
          return (
            <g key={i}>
              {isNext && (
                <circle
                  cx={w.x}
                  cy={w.y}
                  r="20"
                  fill="none"
                  stroke="#FACC15"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
              )}
              <circle
                cx={w.x}
                cy={w.y}
                r="11"
                fill={passed ? '#34D399' : isNext ? '#FACC15' : '#1E3A5F'}
                stroke="#151B22"
                strokeWidth="2.5"
              />
              <text
                x={w.x}
                y={w.y + 4}
                textAnchor="middle"
                fill={passed || isNext ? '#04120A' : '#BAE6FD'}
                fontSize="11"
                fontWeight="900"
                fontFamily="monospace"
              >
                {i + 1}
              </text>
            </g>
          );
        })}

        {/* Draggable Metallic Mini Spaceship Icon */}
        <g transform={`translate(${shipPos.x}, ${shipPos.y}) rotate(${shipAngle})`}>
          <polygon
            points="18,0 -13,-11 -7,0 -13,11"
            fill="#CBD5E1"
            stroke="#151B22"
            strokeWidth="2.4"
          />
          <polygon points="8,0 -5,-5 -2,0 -5,5" fill="#38BDF8" />
        </g>
      </svg>
    </div>
  );
};

/* =========================================================================
 * 4) MOTOR HİZALA (align_engine_output)
 * Left: Top-down 2.5D engine exhaust nozzle + glowing green center laser line.
 * Right: Notched steel vertical track with Pointer-draggable red-steel handle!
 * ========================================================================= */

export const AlignEngineTask: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const initialAngle = useMemo(() => (Math.random() > 0.5 ? 28 : -28), []);
  const [angle, setAngle] = useState(initialAngle);
  const [dragging, setDragging] = useState(false);
  const doneRef = useRef(false);
  const railRef = useRef<HTMLDivElement>(null);

  const aligned = Math.abs(angle) <= 4;

  const updateAngle = (clientY: number) => {
    if (doneRef.current || !railRef.current) return;
    const r = railRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
    const deg = Math.round((ratio - 0.5) * 76); // -38..+38
    setAngle(deg);
    if (Math.abs(deg) <= 4 && !doneRef.current) {
      doneRef.current = true;
      setAngle(0);
      setDragging(false);
      amongAudio.playEngineAlign();
      onDone();
    }
  };

  const handlePct = ((angle + 38) / 76) * 100;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between font-mono text-[11px] font-bold text-slate-300">
        <span>Sağdaki türbin kolunu sürükleyip egzozu yeşil lazere hizala</span>
        <span className={aligned ? 'text-emerald-300' : 'text-amber-300'}>
          SAPMA: {angle > 0 ? `+${angle}` : angle}°
        </span>
      </div>

      <div className="grid grid-cols-12 items-center gap-3 rounded-xl border-2 border-[#151B22] bg-[#2D3744] p-3 shadow-inner">
        {/* Left: Detailed 2.5D Top-Down Engine Exhaust Nozzle Bay */}
        <div className="relative col-span-9 flex h-[204px] items-center justify-center overflow-hidden rounded-xl border-2 border-[#151B22] bg-[#0B141D] shadow-[inset_0_6px_16px_rgba(0,0,0,0.85)]">
          {/* Center Green Alignment Laser Line */}
          <div
            className={`pointer-events-none absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 ${
              aligned
                ? 'bg-[#4ADE80] shadow-[0_0_14px_#4ADE80]'
                : 'bg-[#22C55E]/55 border-t border-dashed border-[#4ADE80]'
            }`}
          />
          <svg viewBox="0 0 280 150" className="h-40 w-full">
            {/* Engine Rear Mount Block */}
            <rect x="20" y="34" width="60" height="82" rx="8" fill="#475569" stroke="#151B22" strokeWidth="3" />
            <rect x="30" y="46" width="40" height="58" rx="4" fill="#334155" stroke="#151B22" strokeWidth="2" />
            {/* Pivoting 2.5D Exhaust Nozzle */}
            <g transform={`translate(90, 75) rotate(${angle})`}>
              <polygon
                points="0,-32 118,-44 136,-24 136,24 118,44 0,32"
                fill={aligned ? '#14532D' : '#536273'}
                stroke="#151B22"
                strokeWidth="3"
              />
              <rect
                x="18"
                y="-14"
                width="98"
                height="28"
                rx="4"
                fill={aligned ? '#34D399' : '#EA8636'}
                stroke="#151B22"
                strokeWidth="2"
              />
              <line x1="0" y1="0" x2="148" y2="0" stroke={aligned ? '#A7F3D0' : '#FDE047'} strokeWidth="2.4" strokeDasharray="6 4" />
            </g>
          </svg>
          {/* Lock LEDs top-left */}
          <div className="absolute left-3 top-2.5 flex items-center gap-1.5">
            <span
              className={`h-3 w-3 rounded-full border border-[#151B22] ${
                aligned ? 'bg-[#4ADE80] shadow-[0_0_10px_#4ADE80]' : 'bg-[#EF4444]'
              }`}
            />
            <span className="font-mono text-[10px] font-black text-slate-300">
              {aligned ? 'HİZALANDI ✓' : 'KALİBRE EDİLİYOR'}
            </span>
          </div>
        </div>

        {/* Right: Notched Vertical Steel Track + Red-Steel Handle */}
        <div className="col-span-3 flex flex-col items-center">
          <div
            ref={railRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
              updateAngle(e.clientY);
            }}
            onPointerMove={(e) => {
              if (!dragging) return;
              updateAngle(e.clientY);
            }}
            onPointerUp={() => setDragging(false)}
            onPointerCancel={() => setDragging(false)}
            className="relative flex h-[196px] w-[72px] flex-col items-center justify-center rounded-lg border-2 border-[#151B22] bg-[#1E2733] cursor-ns-resize touch-none shadow-inner"
          >
            {/* Track notch marks */}
            <div className="pointer-events-none absolute inset-y-4 left-1/2 w-2.5 -translate-x-1/2 rounded-full bg-[#0C1117]" />
            <div className="pointer-events-none absolute inset-x-2 top-1/2 h-1 -translate-y-1/2 bg-[#4ADE80]/70" />

            {/* Draggable Red-Steel Handle */}
            <div
              style={{ top: `calc(${handlePct * 0.78}% + 8px)` }}
              className="pointer-events-none absolute inset-x-[-6px] flex h-9 items-center justify-center rounded-md border-[2.5px] border-[#151B22] bg-gradient-to-b from-[#EF4444] to-[#991B1B] shadow-[0_4px_8px_rgba(0,0,0,0.6),inset_0_2px_0_rgba(255,255,255,0.4)]"
            >
              <span className="h-1 w-10 rounded-full bg-white/40" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
