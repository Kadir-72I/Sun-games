import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Cloud, Folder, ShieldAlert, X } from 'lucide-react';
import { amongAudio } from '../audio';
import { drawAstronaut } from '../renderer';
import type { ActiveSabotage, TaskInstance } from '../types';

export interface TaskModalProps {
  task?: TaskInstance | null;
  sabotage?: ActiveSabotage | null;
  sabotagePanelId?: string | null;
  onCompleteTask: (taskId: string) => void;
  onStartMedbayScan: () => void;
  onTriggerVisualTask?: (
    kind: 'medbay_scan' | 'clear_asteroids' | 'prime_shields' | 'empty_chute',
  ) => void;
  onToggleLightSwitch: (idx: number) => void;
  onFixSabotagePanel: (panelId: string) => void;
  onHoldReactorPanel?: (panelId: string, holding: boolean) => void;
  aliveCount?: number;
  onClose: () => void;
}

const WIRE_COLORS = [
  { id: 'red', hex: '#ef4444', glow: '#fca5a5', symbol: '▲', label: 'Kırmızı' },
  { id: 'blue', hex: '#3b82f6', glow: '#93c5fd', symbol: '●', label: 'Mavi' },
  { id: 'yellow', hex: '#facc15', glow: '#fef08a', symbol: '■', label: 'Sarı' },
  { id: 'emerald', hex: '#10b981', glow: '#6ee7b7', symbol: '★', label: 'Yeşil' },
];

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

/** Tiny animated running astronaut used inside Download/Upload Data & MedBay Scan */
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
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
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

/** 60fps Canvas Radar for Clear Asteroids with rotating polygons, twin lasers & explosion particles */
const AsteroidsRadarCanvas: React.FC<{
  onHit: () => void;
  onFireVisual: () => void;
  leftCount: number;
}> = ({ onHit, onFireVisual, leftCount }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const aimRef = useRef({ x: 220, y: 120 });
  const stateRef = useRef({
    rocks: Array.from({ length: 5 }, (_, i) => ({
      id: i + 1,
      x: 70 + ((i * 75) % 300),
      y: 45 + ((i * 53) % 150),
      vx: (i % 2 === 0 ? 1 : -1) * (46 + (i % 3) * 18),
      vy: (i % 3 === 0 ? 1 : -1) * (30 + (i % 2) * 18),
      r: 18 + (i % 3) * 5,
      rot: i * 1.1,
      vrot: (i % 2 === 0 ? 1 : -1) * 1.2,
    })),
    lasers: [] as { x: number; y: number; life: number }[],
    particles: [] as { x: number; y: number; vx: number; vy: number; life: number; color: string }[],
  });

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const W = 440;
    const H = 230;

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;

      const st = stateRef.current;
      for (const rk of st.rocks) {
        rk.x += rk.vx * dt;
        rk.y += rk.vy * dt;
        rk.rot += rk.vrot * dt;
        if (rk.x < rk.r + 8 || rk.x > W - rk.r - 8) rk.vx *= -1;
        if (rk.y < rk.r + 8 || rk.y > H - rk.r - 8) rk.vy *= -1;
        rk.x = Math.max(rk.r + 8, Math.min(W - rk.r - 8, rk.x));
        rk.y = Math.max(rk.r + 8, Math.min(H - rk.r - 8, rk.y));
      }
      st.lasers = st.lasers
        .map((l) => ({ ...l, life: l.life - dt }))
        .filter((l) => l.life > 0);
      st.particles = st.particles
        .map((p) => ({
          ...p,
          x: p.x + p.vx * dt,
          y: p.y + p.vy * dt,
          life: p.life - dt,
        }))
        .filter((p) => p.life > 0);

      // Background + Radar Grid
      ctx.fillStyle = '#031108';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(74,222,128,0.14)';
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y < H; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Twin radar sweep circles
      ctx.strokeStyle = 'rgba(74,222,128,0.22)';
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 65, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 110, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating Polygon Asteroids
      for (const rk of st.rocks) {
        ctx.save();
        ctx.translate(rk.x, rk.y);
        ctx.rotate(rk.rot);
        ctx.fillStyle = '#14532d';
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        const pts = 7;
        for (let i = 0; i < pts; i++) {
          const ang = (i / pts) * Math.PI * 2;
          const rad = rk.r * (i % 2 === 0 ? 1 : 0.78);
          if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#052e16';
        ctx.beginPath();
        ctx.arc(-rk.r * 0.28, -rk.r * 0.16, rk.r * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(rk.r * 0.22, rk.r * 0.25, rk.r * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Twin Laser Beams
      for (const l of st.lasers) {
        const a = Math.min(1, l.life / 0.18);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 4 * a + 1;
        ctx.beginPath();
        ctx.moveTo(0, H);
        ctx.lineTo(l.x, l.y);
        ctx.moveTo(W, H);
        ctx.lineTo(l.x, l.y);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6 * a;
        ctx.stroke();
        ctx.restore();
      }

      // Explosion Particles
      for (const p of st.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / 0.45);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.8 + (1 - p.life / 0.45) * 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Crosshair Reticle
      const aim = aimRef.current;
      ctx.strokeStyle = 'rgba(134,239,172,0.9)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(aim.x, aim.y, 14, 0, Math.PI * 2);
      ctx.moveTo(aim.x - 20, aim.y);
      ctx.lineTo(aim.x - 6, aim.y);
      ctx.moveTo(aim.x + 6, aim.y);
      ctx.lineTo(aim.x + 20, aim.y);
      ctx.moveTo(aim.x, aim.y - 20);
      ctx.lineTo(aim.x, aim.y - 6);
      ctx.moveTo(aim.x, aim.y + 6);
      ctx.lineTo(aim.x, aim.y + 20);
      ctx.stroke();
    };
    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handlePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    aimRef.current = {
      x: ((e.clientX - r.left) / r.width) * 440,
      y: ((e.clientY - r.top) / r.height) * 230,
    };
  };

  const handleClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    handlePointer(e);
    const { x, y } = aimRef.current;
    const st = stateRef.current;
    amongAudio.playLaser();
    onFireVisual();
    st.lasers.push({ x, y, life: 0.18 });
    const hitIdx = st.rocks.findIndex((rk) => Math.hypot(rk.x - x, rk.y - y) <= rk.r + 12);
    if (hitIdx >= 0) {
      const rk = st.rocks[hitIdx];
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 60 + Math.random() * 90;
        st.particles.push({
          x: rk.x,
          y: rk.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.45,
          color: i % 2 === 0 ? '#4ade80' : '#fef08a',
        });
      }
      st.rocks[hitIdx] = {
        ...rk,
        x: 60 + Math.random() * 320,
        y: 35 + Math.random() * 150,
        vx: (Math.random() > 0.5 ? 1 : -1) * (50 + Math.random() * 38),
        vy: (Math.random() > 0.5 ? 1 : -1) * (32 + Math.random() * 28),
      };
      onHit();
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between font-mono text-xs font-black text-emerald-300">
        <span>🎯 SİLAH RADARI — HEDEF: ASTEROİDLER</span>
        <span>KALAN: {leftCount}</span>
      </div>
      <canvas
        ref={canvasRef}
        width={440}
        height={230}
        onPointerMove={handlePointer}
        onPointerDown={handleClick}
        className="block h-[230px] w-full rounded-xl border-2 border-emerald-500/60 bg-[#031108] cursor-crosshair touch-none"
      />
    </div>
  );
};

/** Live scrolling EKG pulse waveform for MedBay Scan */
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
      ctx.fillStyle = '#020b08';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(45,212,191,0.18)';
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let x = 0; x < W; x += 2) {
        const phase = ((x / 72 + t * 2.1) % 1 + 1) % 1;
        let y = H / 2;
        if (phase > 0.35 && phase < 0.42) y -= 6 * Math.sin(((phase - 0.35) / 0.07) * Math.PI);
        else if (phase >= 0.46 && phase < 0.5) y += 7;
        else if (phase >= 0.5 && phase < 0.55) y -= 22;
        else if (phase >= 0.55 && phase < 0.6) y += 11;
        else if (phase >= 0.66 && phase < 0.76) y -= 8 * Math.sin(((phase - 0.66) / 0.1) * Math.PI);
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
      width={280}
      height={54}
      className="block w-full rounded-lg border border-teal-500/35 bg-[#020b08]"
    />
  );
};

/** Calibrate Distributor: 3 spinning phase wheels locked inside target arc */
const DistributorTask: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [stage, setStage] = useState(0); // 0, 1, 2
  const [angles, setAngles] = useState([0, 120, 240]);
  const [flashErr, setFlashErr] = useState(false);
  const anglesRef = useRef([0, 120, 240]);
  const stageRef = useRef(0);
  stageRef.current = stage;

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const speeds = [175, 225, 275];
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

  const colors = ['#facc15', '#3b82f6', '#22d3ee'];

  const handleLock = () => {
    const a = anglesRef.current[stage];
    const dist = Math.min(a, 360 - a); // target is 0° (right side)
    if (dist <= 28) {
      amongAudio.playDistributorLock(true);
      const next = stage + 1;
      if (next >= 3) {
        setStage(3);
        onDone();
      } else {
        setStage(next);
      }
    } else {
      amongAudio.playDistributorLock(false);
      setFlashErr(true);
      setStage(0);
      window.setTimeout(() => setFlashErr(false), 320);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-300">
        Her dönen çarkın ibresi sağdaki <strong className="text-emerald-300">yeşil kilit bölgesine</strong> geldiğinde düğmeye bas!
      </p>
      <div
        className={`space-y-3 rounded-xl border-2 p-4 transition-colors ${
          flashErr ? 'border-rose-500 bg-rose-950/35' : 'border-slate-700 bg-[#040911]'
        }`}
      >
        {[0, 1, 2].map((i) => {
          const locked = i < stage;
          const active = i === stage;
          const ang = angles[i];
          const inZone = active && Math.min(ang, 360 - ang) <= 28;
          return (
            <div key={i} className="flex items-center justify-between gap-4">
              <div className="relative h-14 w-14 shrink-0 rounded-full border-4 border-slate-700 bg-black">
                <div
                  className="absolute right-0 top-1/2 h-4 w-2.5 -translate-y-1/2 rounded-l"
                  style={{ background: locked || inZone ? '#34d399' : '#334155' }}
                />
                <div
                  className="absolute inset-0 flex items-center justify-center"
                  style={{ transform: `rotate(${locked ? 0 : ang}deg)` }}
                >
                  <div
                    className="ml-auto mr-0.5 h-1.5 w-6 rounded-full"
                    style={{ background: colors[i] }}
                  />
                </div>
                <div
                  className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{ background: colors[i] }}
                />
              </div>

              <div className="h-3 flex-1 overflow-hidden rounded-full border border-slate-700 bg-slate-950">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: locked ? '100%' : active ? `${Math.max(15, 100 - Math.min(ang, 360 - ang))}%` : '10%',
                    background: locked ? '#34d399' : colors[i],
                  }}
                />
              </div>

              <button
                type="button"
                disabled={!active}
                onClick={handleLock}
                className={`rounded-lg border-2 px-3 py-2 font-mono text-xs font-black transition cursor-pointer disabled:opacity-35 ${
                  locked
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : inZone
                      ? 'border-emerald-300 bg-emerald-500 text-[#02120a] shadow-[0_0_16px_rgba(52,211,153,0.6)]'
                      : 'border-slate-500 bg-slate-800 text-white hover:bg-slate-700'
                }`}
              >
                {locked ? 'KİLİTLİ' : 'BAS'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** Stabilize Steering: Drag crosshair to center & hold steady */
const SteeringTask: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const startPos = useMemo(
    () => ({
      x: 20 + Math.random() * 18 + (Math.random() > 0.5 ? 42 : 0),
      y: 20 + Math.random() * 18 + (Math.random() > 0.5 ? 42 : 0),
    }),
    [],
  );
  const [pos, setPos] = useState(startPos);
  const [dragging, setDragging] = useState(false);
  const [lockPct, setLockPct] = useState(0);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const areaRef = useRef<HTMLDivElement>(null);

  const dist = Math.hypot(pos.x - 50, pos.y - 50);
  const centered = dist <= 10;

  useEffect(() => {
    if (!centered || doneRef.current) {
      setLockPct(0);
      return;
    }
    const iv = window.setInterval(() => {
      setLockPct((p) => {
        const next = Math.min(100, p + 18);
        if (next >= 100 && !doneRef.current) {
          doneRef.current = true;
          window.clearInterval(iv);
          amongAudio.playSteeringLock();
          onDoneRef.current();
        }
        return next;
      });
    }, 55);
    return () => window.clearInterval(iv);
  }, [centered]);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const r = areaRef.current?.getBoundingClientRect();
    if (!r) return;
    setPos({
      x: Math.max(8, Math.min(92, ((clientX - r.left) / r.width) * 100)),
      y: Math.max(8, Math.min(92, ((clientY - r.top) / r.height) * 100)),
    });
  };

  return (
    <div className="space-y-3 text-center">
      <p className="text-xs text-slate-300">
        Nişangahı sürükleyip tam merkeze getir ve kilitlenene kadar sabit tut!
      </p>
      <div
        ref={areaRef}
        onPointerDown={(e) => {
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={() => setDragging(false)}
        className="relative mx-auto h-52 w-full overflow-hidden rounded-xl border-2 border-sky-400/50 bg-[#030914] cursor-move touch-none select-none"
      >
        {/* Starfield backdrop */}
        {Array.from({ length: 28 }, (_, i) => (
          <div
            key={i}
            className="pointer-events-none absolute h-1 w-1 rounded-full bg-white/60"
            style={{
              left: `${(i * 37) % 98}%`,
              top: `${(i * 53) % 96}%`,
              opacity: 0.3 + (i % 4) * 0.18,
            }}
          />
        ))}
        {/* Center guide cross */}
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-sky-400/35" />
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-sky-400/35" />
        <div
          className={`pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed ${
            centered ? 'border-emerald-400' : 'border-sky-400/55'
          }`}
        />

        {/* Draggable crosshair */}
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
        >
          <div
            className={`relative flex h-11 w-11 items-center justify-center rounded-full border-2 transition-colors ${
              centered
                ? 'border-emerald-400 bg-emerald-400/20 shadow-[0_0_20px_rgba(52,211,153,0.65)]'
                : 'border-rose-400 bg-rose-400/15'
            }`}
          >
            <div
              className={`h-2.5 w-2.5 rounded-full ${
                centered ? 'bg-emerald-300' : 'bg-rose-400'
              }`}
            />
          </div>
        </div>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-full border border-white/10 bg-black">
        <div
          className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all"
          style={{ width: `${lockPct}%` }}
        />
      </div>
      <div className="font-mono text-xs font-black text-sky-300">
        {centered ? `KİLİTLENİYOR... %${lockPct}` : 'MERKEZE HİZALA'}
      </div>
    </div>
  );
};

/** Align Engine Output: Slide vertical throttle until wing aligns to 0° */
const AlignEngineTask: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const initialAngle = useMemo(() => (Math.random() > 0.5 ? 28 : -28), []);
  const [angle, setAngle] = useState(initialAngle);
  const doneRef = useRef(false);
  const aligned = Math.abs(angle) <= 4;

  const handleChange = (val: number) => {
    setAngle(val);
    if (Math.abs(val) <= 4 && !doneRef.current) {
      doneRef.current = true;
      amongAudio.playEngineAlign();
      onDone();
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-300">
        Sağdaki kolu sürükleyerek motor kanadını <strong className="text-emerald-300">0° yatay eksene</strong> hizala!
      </p>
      <div className="grid grid-cols-5 gap-3 items-center rounded-xl border-2 border-slate-600 bg-[#050c14] p-4">
        <div className="relative col-span-4 flex h-44 items-center justify-center overflow-hidden rounded-xl border border-slate-700 bg-[#02060b]">
          {/* Horizontal laser guideline */}
          <div
            className={`absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 ${
              aligned ? 'bg-emerald-400 shadow-[0_0_12px_#34d399]' : 'bg-rose-500/70'
            }`}
          />
          {/* Rotating Engine Wing SVG */}
          <svg viewBox="0 0 240 120" className="h-32 w-full">
            <g transform={`translate(120, 60) rotate(${angle})`}>
              <polygon
                points="-95,-14 75,-28 95,0 75,28 -95,14"
                fill={aligned ? '#065f46' : '#334155'}
                stroke={aligned ? '#34d399' : '#94a3b8'}
                strokeWidth="4"
              />
              <rect
                x="-82"
                y="-6"
                width="145"
                height="12"
                rx="4"
                fill={aligned ? '#34d399' : '#f59e0b'}
              />
            </g>
          </svg>
          <div className="absolute bottom-2 left-3 font-mono text-[11px] font-black text-slate-300">
            SAPMA: {angle > 0 ? `+${angle}` : angle}°
          </div>
        </div>

        <div className="col-span-1 flex h-44 flex-col items-center justify-center">
          <input
            type="range"
            min={-40}
            max={40}
            step={1}
            value={angle}
            onChange={(e) => handleChange(Number(e.target.value))}
            className="h-36 w-8 cursor-pointer accent-emerald-400"
            style={{ writingMode: 'vertical-lr' }}
          />
        </div>
      </div>
    </div>
  );
};

export const TaskModal: React.FC<TaskModalProps> = ({
  task,
  sabotage,
  sabotagePanelId,
  onCompleteTask,
  onStartMedbayScan,
  onTriggerVisualTask,
  onToggleLightSwitch,
  onFixSabotagePanel,
  onHoldReactorPanel,
  aliveCount = 6,
  onClose,
}) => {
  const [doneBanner, setDoneBanner] = useState(false);
  const doneRef = useRef(false);
  const callbacksRef = useRef({
    onCompleteTask,
    onStartMedbayScan,
    onTriggerVisualTask,
    onFixSabotagePanel,
    onClose,
  });
  callbacksRef.current = {
    onCompleteTask,
    onStartMedbayScan,
    onTriggerVisualTask,
    onFixSabotagePanel,
    onClose,
  };

  const taskId = task?.id;
  const taskKind = task?.kind;
  const taskVisual = task?.visual;

  const finishTask = useCallback(() => {
    if (!taskId || doneRef.current) return;
    doneRef.current = true;
    setDoneBanner(true);
    window.setTimeout(() => {
      callbacksRef.current.onCompleteTask(taskId);
      callbacksRef.current.onClose();
    }, 620);
  }, [taskId]);

  // === 1. FIX WIRING (Pointer drag-and-drop elastic SVG bezier + click fallback) ===
  const rightWireOrder = useMemo(() => {
    const arr = [...WIRE_COLORS];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }, [task?.id]);
  const [selectedWire, setSelectedWire] = useState<string | null>(null);
  const [connectedWires, setConnectedWires] = useState<string[]>([]);
  const [sparkWireId, setSparkWireId] = useState<string | null>(null);
  const [dragWire, setDragWire] = useState<{ colorId: string; x: number; y: number } | null>(null);
  const wireBoxRef = useRef<HTMLDivElement>(null);

  const connectWirePair = (leftId: string, rightId: string) => {
    if (leftId === rightId && !connectedWires.includes(rightId)) {
      amongAudio.playWireSnap();
      setSparkWireId(rightId);
      window.setTimeout(() => setSparkWireId(null), 320);
      const next = [...connectedWires, rightId];
      setConnectedWires(next);
      setSelectedWire(null);
      if (next.length === WIRE_COLORS.length) finishTask();
    } else if (leftId !== rightId) {
      amongAudio.playErrorBuzz();
      setSelectedWire(null);
    }
  };

  // === 2. SWIPE CARD (Wallet Pull-Out + Real Pointer Swipe Speed Meter) ===
  const [cardOutOfWallet, setCardOutOfWallet] = useState(false);
  const [cardVal, setCardVal] = useState(0);
  const cardValRef = useRef(0);
  const [cardDragging, setCardDragging] = useState(false);
  const cardStartMsRef = useRef<number | null>(null);
  const [cardStatus, setCardStatus] = useState<'idle' | 'ok' | 'err'>('idle');
  const [cardMsg, setCardMsg] = useState('Önce cüzdandan kimlik kartını çıkar!');
  const cardTrackRef = useRef<HTMLDivElement>(null);

  const finishCardSwipe = (endVal: number) => {
    setCardDragging(false);
    if (endVal < 78) {
      setCardStatus('err');
      setCardMsg('EKSİK OKUTMA! Kartı sağ uca kadar çek.');
      amongAudio.playCardSwipe(false);
      cardValRef.current = 0;
      setCardVal(0);
      cardStartMsRef.current = null;
      return;
    }
    const elapsed = (Date.now() - (cardStartMsRef.current ?? Date.now())) / 1000;
    if (elapsed < 0.3) {
      setCardStatus('err');
      setCardMsg('ÇOK HIZLI! Biraz daha yavaş okut.');
      amongAudio.playCardSwipe(false);
      cardValRef.current = 0;
      setCardVal(0);
    } else if (elapsed > 1.55) {
      setCardStatus('err');
      setCardMsg('ÇOK YAVAŞ! Biraz daha akıcı kaydır.');
      amongAudio.playCardSwipe(false);
      cardValRef.current = 0;
      setCardVal(0);
    } else {
      setCardStatus('ok');
      setCardMsg('ONAYLANDI! Erişim izni verildi ✓');
      amongAudio.playCardSwipe(true);
      finishTask();
    }
    cardStartMsRef.current = null;
  };

  // === 3. START REACTOR (5-Stage Dual-Panel Simon Says with Pentatonic Notes) ===
  const reactorSeq = useMemo(
    () => Array.from({ length: 5 }, () => Math.floor(Math.random() * 9)),
    [taskId],
  );
  const [reactorRound, setReactorRound] = useState(1);
  const [reactorReplayKey, setReactorReplayKey] = useState(0);
  const [reactorFlashIdx, setReactorFlashIdx] = useState<number | null>(null);
  const [reactorInput, setReactorInput] = useState<number[]>([]);
  const [reactorShowing, setReactorShowing] = useState(false);
  const [reactorErrFlash, setReactorErrFlash] = useState(false);

  useEffect(() => {
    if (taskKind !== 'start_reactor') return;
    let alive = true;
    const len = reactorRound;
    setReactorShowing(true);
    setReactorInput([]);
    const timers: number[] = [];
    for (let i = 0; i < len; i++) {
      timers.push(
        window.setTimeout(() => {
          if (!alive) return;
          setReactorFlashIdx(reactorSeq[i]);
          amongAudio.playManifoldBeep(reactorSeq[i] + 1);
        }, 380 + i * 470),
      );
      timers.push(
        window.setTimeout(() => {
          if (!alive) return;
          setReactorFlashIdx(null);
        }, 680 + i * 470),
      );
    }
    timers.push(
      window.setTimeout(() => {
        if (alive) setReactorShowing(false);
      }, 420 + len * 470),
    );
    return () => {
      alive = false;
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [taskKind, reactorRound, reactorSeq, reactorReplayKey]);

  // === 4. CLEAR ASTEROIDS COUNTER ===
  const [asteroidsLeft, setAsteroidsLeft] = useState(8);

  // === 5. DOWNLOAD DATA & MEDBAY SCAN ===
  const [downloadPct, setDownloadPct] = useState(0);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (taskKind === 'medbay_scan') {
      callbacksRef.current.onStartMedbayScan();
      amongAudio.playMedbayHum();
      setDownloading(true);
    }
  }, [taskId, taskKind]);

  useEffect(() => {
    if (!downloading) return;
    const iv = window.setInterval(() => {
      setDownloadPct((p) => {
        const step = taskKind === 'medbay_scan' ? 3.2 : 3.4 + Math.random() * 2.2;
        const next = Math.min(100, p + step);
        if (next >= 100) {
          window.clearInterval(iv);
          finishTask();
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(iv);
  }, [downloading, taskId, taskKind, finishTask]);

  // === 6. EMPTY CHUTE ===
  const [chutePct, setChutePct] = useState(0);
  const [chuteHolding, setChuteHolding] = useState(false);
  const debrisItems = useMemo(
    () => [
      { id: 1, icon: '🍂', left: 16, baseY: 70, delay: 0, spin: 25 },
      { id: 2, icon: '🍁', left: 36, baseY: 62, delay: 0.14, spin: -40 },
      { id: 3, icon: '💎', left: 56, baseY: 73, delay: 0.28, spin: 18 },
      { id: 4, icon: '🥤', left: 74, baseY: 66, delay: 0.42, spin: -30 },
      { id: 5, icon: '🔩', left: 26, baseY: 52, delay: 0.52, spin: 55 },
      { id: 6, icon: '📄', left: 48, baseY: 48, delay: 0.18, spin: -22 },
      { id: 7, icon: '🍂', left: 66, baseY: 50, delay: 0.62, spin: 38 },
      { id: 8, icon: '🥫', left: 40, baseY: 76, delay: 0.35, spin: -48 },
    ],
    [],
  );

  useEffect(() => {
    if (!chuteHolding) return;
    amongAudio.playTrashRumble();
    if (taskVisual) callbacksRef.current.onTriggerVisualTask?.('empty_chute');
    const iv = window.setInterval(() => {
      setChutePct((p) => {
        const next = Math.min(100, p + 5.2);
        if (Math.floor(next) % 25 === 0) amongAudio.playTrashRumble();
        if (next >= 100) {
          window.clearInterval(iv);
          finishTask();
        }
        return next;
      });
    }, 80);
    return () => window.clearInterval(iv);
  }, [chuteHolding, taskId, taskVisual, finishTask]);

  // === 7. PRIME SHIELDS ===
  const [shieldCells, setShieldCells] = useState<boolean[]>([
    false,
    true,
    false,
    true,
    false,
    false,
    true,
  ]);

  // === 9. UNLOCK MANIFOLDS (1..10 shuffled grid) ===
  const manifoldGrid = useMemo(() => {
    const nums = Array.from({ length: 10 }, (_, i) => i + 1);
    for (let i = nums.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [nums[i], nums[j]] = [nums[j], nums[i]];
    }
    return nums;
  }, [taskId]);
  const [manifoldNext, setManifoldNext] = useState(1);
  const [manifoldErr, setManifoldErr] = useState(false);

  // === SABOTAGE: O2 CODE, SIMULTANEOUS REACTOR HOLD & COMMS RADIO TUNER ===
  const o2Code = useMemo(
    () => String(10000 + Math.floor(Math.random() * 89999)),
    [sabotagePanelId],
  );
  const [o2Input, setO2Input] = useState('');
  const [reactorHoldPct, setReactorHoldPct] = useState(0);
  const [reactorHolding, setReactorHolding] = useState(false);

  const commsTarget = sabotage?.commsTargetFreq ?? 52;
  const [commsFreq, setCommsFreq] = useState(() => (commsTarget > 50 ? 18 : 82));
  const [commsLockSec, setCommsLockSec] = useState(0);
  const commsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const commsAccuracy = Math.max(0, Math.round(100 - Math.abs(commsFreq - commsTarget) * 2.5));
  const commsFixedRef = useRef(false);

  const needsSimultaneousReactor = sabotage?.kind === 'reactor' && aliveCount > 2;

  // Broadcast live hold_reactor_panel state when simultaneous reactor is required!
  useEffect(() => {
    if (!needsSimultaneousReactor || !sabotagePanelId) return;
    onHoldReactorPanel?.(sabotagePanelId, reactorHolding);
    return () => {
      if (reactorHolding) {
        onHoldReactorPanel?.(sabotagePanelId, false);
      }
    };
  }, [needsSimultaneousReactor, sabotagePanelId, reactorHolding, onHoldReactorPanel]);

  // Solo / <=2 alive fallback reactor hold progress bar
  useEffect(() => {
    if (needsSimultaneousReactor || !reactorHolding || !sabotagePanelId) return;
    const iv = window.setInterval(() => {
      setReactorHoldPct((p) => {
        const next = Math.min(100, p + 9);
        if (next >= 100) {
          window.clearInterval(iv);
          callbacksRef.current.onFixSabotagePanel(sabotagePanelId);
          callbacksRef.current.onClose();
        }
        return next;
      });
    }, 90);
    return () => window.clearInterval(iv);
  }, [needsSimultaneousReactor, reactorHolding, sabotagePanelId]);

  // Comms Radio Frequency Oscilloscope + 1.2s Signal Lock!
  useEffect(() => {
    if (sabotage?.kind !== 'comms' || !sabotagePanelId) return;
    commsFixedRef.current = false;
    let rafId = 0;
    const t0 = performance.now();
    const drawWave = (now: number) => {
      rafId = window.requestAnimationFrame(drawWave);
      const c = commsCanvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const W = c.width;
      const H = c.height;
      const t = (now - t0) / 1000;
      ctx.fillStyle = '#030b12';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(56,189,248,0.12)';
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 30) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();

      const targetCycles = 1.5 + (commsTarget / 100) * 5.2;
      const myCycles = 1.5 + (commsFreq / 100) * 5.2;
      const noiseAmt = Math.max(0, (100 - commsAccuracy) / 100) * 14;

      // Target Red Wave
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 3) {
        const phase = (x / W) * Math.PI * 2 * targetCycles + t * 3.5;
        const y = H / 2 + Math.sin(phase) * (H * 0.34);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Player Green Wave (static jitter decreases as frequency aligns!)
      ctx.strokeStyle = commsAccuracy >= 92 ? '#34d399' : '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 3) {
        const phase = (x / W) * Math.PI * 2 * myCycles + t * 3.5;
        const jitter = noiseAmt > 0.5 ? (Math.sin(x * 0.7 + t * 26) * noiseAmt) : 0;
        const y = H / 2 + Math.sin(phase) * (H * 0.34) + jitter;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    rafId = window.requestAnimationFrame(drawWave);
    return () => window.cancelAnimationFrame(rafId);
  }, [sabotage?.kind, sabotagePanelId, commsTarget, commsFreq, commsAccuracy]);

  useEffect(() => {
    if (sabotage?.kind !== 'comms' || !sabotagePanelId) return;
    const iv = window.setInterval(() => {
      if (commsAccuracy >= 92) {
        setCommsLockSec((s) => {
          const next = Math.min(1.2, s + 0.1);
          if (next >= 1.2 && !commsFixedRef.current) {
            commsFixedRef.current = true;
            callbacksRef.current.onFixSabotagePanel(sabotagePanelId);
            callbacksRef.current.onClose();
          }
          return next;
        });
      } else {
        setCommsLockSec((s) => Math.max(0, s - 0.15));
      }
    }, 100);
    return () => window.clearInterval(iv);
  }, [sabotage?.kind, sabotagePanelId, commsAccuracy]);

  const title = sabotage
    ? sabotage.kind === 'lights'
      ? '⚡ Işık Sigorta Kutusu'
      : sabotage.kind === 'reactor'
        ? '☢️ Reaktör Biyometrik El Tarayıcısı'
        : sabotage.kind === 'comms'
          ? '📡 İletişim Radyo Frekans Eşleştirme'
          : '🫧 O₂ Acil Şifre Paneli'
    : task?.title ?? 'Görev Konsolu';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#02060d]/82 p-4 backdrop-blur-md">
      <div
        className={`relative w-full max-w-lg overflow-hidden rounded-2xl border-2 bg-gradient-to-b from-[#0b1826] to-[#060f1a] p-5 text-slate-100 shadow-[0_0_55px_rgba(14,165,233,0.28)] ${
          sabotage ? 'border-rose-500/80' : 'border-sky-400/60'
        }`}
      >
        {/* Industrial Brushed-Steel Corner Bolts */}
        <div className="pointer-events-none absolute left-2.5 top-2.5 h-3 w-3 rounded-full border border-slate-500 bg-slate-700 shadow-inner" />
        <div className="pointer-events-none absolute right-2.5 top-2.5 h-3 w-3 rounded-full border border-slate-500 bg-slate-700 shadow-inner" />
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 h-3 w-3 rounded-full border border-slate-500 bg-slate-700 shadow-inner" />
        <div className="pointer-events-none absolute bottom-2.5 right-2.5 h-3 w-3 rounded-full border border-slate-500 bg-slate-700 shadow-inner" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-sky-500/20 pb-3 pl-2 pr-1">
          <div className="flex items-center gap-2.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                doneBanner
                  ? 'bg-emerald-400 shadow-[0_0_10px_#34d399]'
                  : sabotage
                    ? 'bg-rose-500 shadow-[0_0_10px_#f43f5e] animate-pulse'
                    : 'bg-sky-400 shadow-[0_0_8px_#38bdf8]'
              }`}
            />
            {sabotage && <ShieldAlert className="h-5 w-5 text-rose-400 animate-pulse" />}
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-sky-400/80">
                {sabotage ? 'ACİL ARIZA MÜDAHALE PANELİ' : 'THE SKELD GÖREV TERMİNALİ'}
              </div>
              <h2 className="font-display text-base font-black text-white">{title}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-800/90 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Big Animated Task Completed Stamp */}
        {doneBanner && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#020806]/65 backdrop-blur-[2px]">
            <div className="flex items-center gap-2.5 rounded-2xl border-4 border-emerald-400 bg-emerald-950/95 px-7 py-4 text-xl font-black tracking-wider text-emerald-300 shadow-[0_0_45px_rgba(16,185,129,0.65)] -rotate-3 animate-bounce">
              <CheckCircle2 className="h-7 w-7 text-emerald-300" />
              GÖREV TAMAMLANDI!
            </div>
          </div>
        )}

        <div className="mt-4">
          {/* === SABOTAGE: LIGHTS === */}
          {sabotage?.kind === 'lights' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-300">
                Tüm 5 sigorta şalterini <strong className="text-emerald-300">AÇIK (Yeşil LED)</strong> konuma getir!
              </p>
              <div className="grid grid-cols-5 gap-2.5 rounded-xl border-2 border-slate-700 bg-[#050a10] p-3">
                {sabotage.lightSwitches.map((isOn, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      amongAudio.playClick();
                      onToggleLightSwitch(idx);
                    }}
                    className={`flex flex-col items-center justify-between rounded-xl border-2 py-3.5 transition cursor-pointer ${
                      isOn
                        ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.2)]'
                        : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-amber-400'
                    }`}
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        isOn ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-rose-600'
                      }`}
                    />
                    <span
                      className={`my-3 h-8 w-5 rounded border border-black/50 transition-transform ${
                        isOn ? 'bg-emerald-400 -translate-y-1.5' : 'bg-slate-600 translate-y-1.5'
                      }`}
                    />
                    <span className="font-mono text-[10px] font-black">
                      {isOn ? 'AÇIK' : 'KAPALI'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* === SABOTAGE: REACTOR (Simultaneous 2-Player Hold!) === */}
          {sabotage?.kind === 'reactor' && (() => {
            const topHeld = (sabotage.holdingReactorPanels?.panel_reactor_top?.length ?? 0) > 0;
            const botHeld = (sabotage.holdingReactorPanels?.panel_reactor_bot?.length ?? 0) > 0;
            const syncPct = needsSimultaneousReactor
              ? Math.min(100, Math.round(((sabotage.reactorBothHeldSec ?? 0) / 0.6) * 100))
              : reactorHoldPct;
            return (
              <div className="space-y-4 text-center">
                <p className="text-xs text-rose-200">
                  {needsSimultaneousReactor
                    ? 'Üst ve Alt Reaktör tarayıcılarını AYNI ANDA basılı tut! (Diğer panelde bir arkadaşın veya bot beklemeli)'
                    : 'Reaktörü stabilize etmek için el tarayıcı sensörüne basılı tut!'}
                </p>
                {needsSimultaneousReactor && (
                  <div className="grid grid-cols-2 gap-2 font-mono text-[11px] font-black">
                    <div
                      className={`rounded-lg border px-2.5 py-1.5 ${
                        topHeld
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'border-rose-500/40 bg-rose-950/35 text-rose-300'
                      }`}
                    >
                      ÜST PANEL: {topHeld ? '✓ BASILI' : 'BEKLİYOR'}
                    </div>
                    <div
                      className={`rounded-lg border px-2.5 py-1.5 ${
                        botHeld
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'border-rose-500/40 bg-rose-950/35 text-rose-300'
                      }`}
                    >
                      ALT PANEL: {botHeld ? '✓ BASILI' : 'BEKLİYOR'}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onPointerDown={() => {
                    amongAudio.playClick();
                    setReactorHolding(true);
                  }}
                  onPointerUp={() => setReactorHolding(false)}
                  onPointerLeave={() => setReactorHolding(false)}
                  onPointerCancel={() => setReactorHolding(false)}
                  className={`relative mx-auto flex h-40 w-40 flex-col items-center justify-center overflow-hidden rounded-2xl border-2 font-mono text-xs font-black transition cursor-pointer ${
                    reactorHolding
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 scale-95 shadow-[0_0_30px_rgba(16,185,129,0.35)]'
                      : 'border-rose-400/75 bg-rose-950/50 text-rose-200 hover:bg-rose-900/50'
                  }`}
                >
                  {reactorHolding && (
                    <div
                      className="pointer-events-none absolute inset-x-0 h-1 bg-emerald-300 shadow-[0_0_12px_#34d399]"
                      style={{ top: `${Math.max(12, syncPct)}%` }}
                    />
                  )}
                  <span className="text-5xl">🖐️</span>
                  <span className="mt-2">
                    {reactorHolding
                      ? topHeld && botHeld
                        ? 'EŞZAMANLI KİLİT!'
                        : 'BASILI TUTULUYOR...'
                      : 'BASILI TUT'}
                  </span>
                </button>
                <div className="h-3.5 w-full overflow-hidden rounded-full border border-white/10 bg-slate-950">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all"
                    style={{ width: `${syncPct}%` }}
                  />
                </div>
              </div>
            );
          })()}

          {/* === SABOTAGE: COMMS RADIO FREQUENCY MATCHING === */}
          {sabotage?.kind === 'comms' && sabotagePanelId && (
            <div className="space-y-4">
              <p className="text-xs text-slate-300">
                Yeşil dalgayı kırmızı hedef dalgayla <strong className="text-emerald-300">%92+</strong> eşleştir ve 1.2 saniye sabit tut!
              </p>
              <div className="overflow-hidden rounded-xl border-2 border-sky-500/40 bg-[#030b12] p-2">
                <canvas
                  ref={commsCanvasRef}
                  width={420}
                  height={130}
                  className="block h-[130px] w-full rounded-lg"
                />
              </div>
              <div className="flex items-center justify-between font-mono text-xs font-black">
                <span className={commsAccuracy >= 92 ? 'text-emerald-300' : 'text-amber-300'}>
                  SİNYAL UYUMU: %{commsAccuracy}
                </span>
                <span className="text-sky-300">
                  {commsAccuracy >= 92
                    ? `KİLİTLENİYOR (${Math.round((commsLockSec / 1.2) * 100)}%)`
                    : `FREKANS: ${(88 + commsFreq * 0.2).toFixed(1)} MHz`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    amongAudio.playClick();
                    setCommsFreq((f) => Math.max(0, f - 2));
                  }}
                  className="rounded-lg border border-slate-600 bg-slate-900 px-3 py-1.5 font-mono text-sm font-black text-white hover:border-sky-400 cursor-pointer"
                >
                  −
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={commsFreq}
                  onChange={(e) => setCommsFreq(Number(e.target.value))}
                  className="flex-1 accent-emerald-400 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => {
                    amongAudio.playClick();
                    setCommsFreq((f) => Math.min(100, f + 2));
                  }}
                  className="rounded-lg border border-slate-600 bg-slate-900 px-3 py-1.5 font-mono text-sm font-black text-white hover:border-sky-400 cursor-pointer"
                >
                  +
                </button>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full border border-white/10 bg-slate-950">
                <div
                  className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all"
                  style={{ width: `${Math.round((commsLockSec / 1.2) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* === SABOTAGE: O2 CODE === */}
          {sabotage?.kind === 'o2' && sabotagePanelId && (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border-2 border-amber-400/70 bg-amber-300/20 px-3.5 py-2 font-mono text-xs -rotate-1 shadow">
                <span className="font-bold text-amber-200">📌 Bugünün O₂ Kodu:</span>
                <span className="text-xl font-black tracking-[0.22em] text-amber-300">{o2Code}</span>
              </div>
              <div className="rounded-xl border border-emerald-500/40 bg-[#020806] px-3 py-2.5 text-center font-mono text-2xl font-black tracking-[0.35em] text-emerald-300 shadow-inner">
                {o2Input.padEnd(5, '_')}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'SİL', '0', 'OK'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      amongAudio.playClick();
                      if (k === 'SİL') {
                        setO2Input('');
                      } else if (k === 'OK') {
                        if (o2Input === o2Code) {
                          onFixSabotagePanel(sabotagePanelId);
                          onClose();
                        } else {
                          amongAudio.playCardSwipe(false);
                          setO2Input('');
                        }
                      } else if (o2Input.length < 5) {
                        const next = o2Input + k;
                        setO2Input(next);
                        if (next === o2Code) {
                          onFixSabotagePanel(sabotagePanelId);
                          onClose();
                        }
                      }
                    }}
                    className="rounded-xl border border-slate-700 bg-slate-900 py-2.5 font-mono text-sm font-black text-white hover:border-sky-400 hover:bg-slate-800 cursor-pointer"
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* === TASK 1: FIX WIRING (Pointer Drag & Drop Elastic Bezier Wires + Spark Flash!) === */}
          {task?.kind === 'fix_wiring' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-300">
                Soldaki kablo ucunu <strong className="text-amber-300">sürükleyip</strong> (veya tıklayıp) sağdaki aynı renk ve sembole bağla!
              </p>
              <div
                ref={wireBoxRef}
                onPointerMove={(e) => {
                  if (!dragWire || !wireBoxRef.current) return;
                  const r = wireBoxRef.current.getBoundingClientRect();
                  setDragWire({
                    ...dragWire,
                    x: ((e.clientX - r.left) / r.width) * 400,
                    y: ((e.clientY - r.top) / r.height) * 230,
                  });
                }}
                onPointerUp={(e) => {
                  if (!dragWire || !wireBoxRef.current) return;
                  const r = wireBoxRef.current.getBoundingClientRect();
                  const dropX = ((e.clientX - r.left) / r.width) * 400;
                  const dropY = ((e.clientY - r.top) / r.height) * 230;
                  if (dropX > 260) {
                    const rowIdx = Math.max(0, Math.min(3, Math.floor(((dropY - 8) / 214) * 4)));
                    const targetWire = rightWireOrder[rowIdx];
                    if (targetWire) connectWirePair(dragWire.colorId, targetWire.id);
                  }
                  setDragWire(null);
                }}
                onPointerLeave={() => setDragWire(null)}
                className="relative rounded-xl border-2 border-slate-600 bg-[#070b11] p-4 shadow-inner touch-none select-none"
              >
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  viewBox="0 0 400 230"
                  preserveAspectRatio="none"
                >
                  {connectedWires.map((cid) => {
                    const lIdx = WIRE_COLORS.findIndex((w) => w.id === cid);
                    const rIdx = rightWireOrder.findIndex((w) => w.id === cid);
                    const w = WIRE_COLORS[lIdx];
                    const y1 = 36 + lIdx * 52;
                    const y2 = 36 + rIdx * 52;
                    return (
                      <g key={cid}>
                        <path
                          d={`M 78 ${y1} C 185 ${y1}, 215 ${y2}, 322 ${y2}`}
                          fill="none"
                          stroke={w.hex}
                          strokeWidth={11}
                          strokeLinecap="round"
                        />
                        <path
                          d={`M 78 ${y1} C 185 ${y1}, 215 ${y2}, 322 ${y2}`}
                          fill="none"
                          stroke={w.glow}
                          strokeWidth={3}
                          strokeLinecap="round"
                          opacity={0.75}
                        />
                        {sparkWireId === cid && (
                          <g transform={`translate(322, ${y2})`}>
                            <circle r={16} fill="rgba(254,240,138,0.65)" />
                            <circle r={7} fill="#ffffff" />
                          </g>
                        )}
                      </g>
                    );
                  })}
                  {dragWire && (() => {
                    const lIdx = WIRE_COLORS.findIndex((w) => w.id === dragWire.colorId);
                    const w = WIRE_COLORS[lIdx];
                    if (!w) return null;
                    const y1 = 36 + lIdx * 52;
                    return (
                      <path
                        d={`M 78 ${y1} C ${78 + (dragWire.x - 78) * 0.5} ${y1}, ${dragWire.x - (dragWire.x - 78) * 0.3} ${dragWire.y}, ${dragWire.x} ${dragWire.y}`}
                        fill="none"
                        stroke={w.hex}
                        strokeWidth={10}
                        strokeLinecap="round"
                        opacity={0.92}
                      />
                    );
                  })()}
                </svg>

                <div className="relative z-10 flex justify-between">
                  <div className="flex flex-col gap-3">
                    {WIRE_COLORS.map((w) => {
                      const done = connectedWires.includes(w.id);
                      const sel = selectedWire === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          disabled={done}
                          onPointerDown={(e) => {
                            if (done) return;
                            amongAudio.playClick();
                            setSelectedWire(w.id);
                            if (wireBoxRef.current) {
                              const r = wireBoxRef.current.getBoundingClientRect();
                              setDragWire({
                                colorId: w.id,
                                x: ((e.clientX - r.left) / r.width) * 400,
                                y: ((e.clientY - r.top) / r.height) * 230,
                              });
                            }
                          }}
                          style={{ background: w.hex }}
                          className={`flex h-10 w-24 items-center justify-between rounded-r-md border-2 px-2.5 text-xs font-black text-slate-950 transition cursor-grab active:cursor-grabbing ${
                            sel
                              ? 'scale-105 border-white shadow-[0_0_16px_white]'
                              : 'border-black/45'
                          } ${done ? 'opacity-50' : ''}`}
                        >
                          <span>{w.symbol}</span>
                          <span className="h-3.5 w-2 rounded-sm bg-amber-200/90" />
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-col gap-3">
                    {rightWireOrder.map((w) => {
                      const done = connectedWires.includes(w.id);
                      return (
                        <button
                          key={w.id}
                          type="button"
                          disabled={done}
                          onClick={() => {
                            if (!selectedWire) return;
                            connectWirePair(selectedWire, w.id);
                          }}
                          style={{ background: w.hex }}
                          className={`flex h-10 w-24 items-center justify-between rounded-l-md border-2 border-black/45 px-2.5 text-xs font-black text-slate-950 transition cursor-pointer hover:brightness-110 ${
                            done ? 'opacity-50' : ''
                          }`}
                        >
                          <span className="h-3.5 w-2 rounded-sm bg-amber-200/90" />
                          <span>{w.symbol}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* === TASK 2: SWIPE CARD (Wallet + Real Pointer Swipe Speed Reader!) === */}
          {task?.kind === 'swipe_card' && (
            <div className="space-y-4">
              <div
                className={`rounded-xl border-2 px-3 py-2 text-center font-mono text-xs font-black tracking-wide ${
                  cardStatus === 'ok'
                    ? 'border-emerald-400 bg-emerald-950/60 text-emerald-300'
                    : cardStatus === 'err'
                      ? 'border-rose-400 bg-rose-950/60 text-rose-300'
                      : 'border-emerald-500/40 bg-[#03110c] text-emerald-300'
                }`}
              >
                {cardMsg}
              </div>

              {!cardOutOfWallet ? (
                <button
                  type="button"
                  onClick={() => {
                    amongAudio.playClick();
                    setCardOutOfWallet(true);
                    setCardMsg('Kartı okuyucu rayından dengeli hızla sağa sürükle (0.4s–1.3s)');
                  }}
                  className="mx-auto flex w-60 flex-col items-center rounded-2xl border-4 border-amber-900 bg-gradient-to-b from-amber-800 to-amber-950 p-4 shadow-xl transition hover:scale-105 cursor-pointer"
                >
                  <div className="mb-2 w-full rounded-lg border border-sky-300/60 bg-gradient-to-r from-sky-200 to-white px-3 py-2 text-left text-slate-900 shadow">
                    <div className="text-[9px] font-black uppercase text-sky-700">MÜRETTEBAT KİMLİK</div>
                    <div className="text-xs font-black">THE SKELD PERSONEL</div>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-amber-200">
                    ▲ CÜZDANDAN ÇIKAR
                  </span>
                </button>
              ) : (
                <div className="space-y-3 rounded-xl border-2 border-slate-600 bg-slate-900/90 p-4">
                  <div
                    ref={cardTrackRef}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setCardDragging(true);
                      cardStartMsRef.current = Date.now();
                      cardValRef.current = 0;
                      setCardVal(0);
                      setCardStatus('idle');
                    }}
                    onPointerMove={(e) => {
                      if (!cardDragging || !cardTrackRef.current) return;
                      const r = cardTrackRef.current.getBoundingClientRect();
                      const pct = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
                      cardValRef.current = pct;
                      setCardVal(pct);
                    }}
                    onPointerUp={() => {
                      if (cardDragging) finishCardSwipe(cardValRef.current);
                    }}
                    className="relative h-20 w-full overflow-hidden rounded-xl border-2 border-slate-700 bg-[#05080f] cursor-grab active:cursor-grabbing touch-none select-none"
                  >
                    {/* Reader magnetic slot line */}
                    <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 bg-black border-y border-slate-700" />
                    {/* Draggable ID Card */}
                    <div
                      className="absolute top-2 bottom-2 w-28 rounded-lg border-2 border-sky-300 bg-gradient-to-br from-sky-100 to-sky-300 px-2.5 py-1.5 text-slate-950 shadow-lg transition-transform duration-75"
                      style={{ left: `calc(${cardVal * 0.72}% + 4px)` }}
                    >
                      <div className="text-[8px] font-black uppercase text-sky-800">ID • SKELD</div>
                      <div className="text-[10px] font-black">ERİŞİM KARTI</div>
                      <div className="mt-1 h-2 w-full rounded bg-slate-900" />
                    </div>
                  </div>
                  <div className="flex justify-between font-mono text-[10px] font-bold text-slate-400">
                    <span>◀ SOL BAŞLANGIÇ</span>
                    <span>DENGELİ HIZLA ÇEK</span>
                    <span>SAĞ OKUYUCU ▶</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* === TASK 3: START REACTOR (5-Stage Dual-Panel Simon Says!) === */}
          {task?.kind === 'start_reactor' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between font-mono text-xs text-sky-300">
                <span>Aşama {reactorRound} / 5</span>
                <span>{reactorShowing ? 'DİKKATLE İZLE...' : 'SIRAYI TEKRARLA!'}</span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-xl border-2 border-slate-600 bg-[#050a12] p-3">
                  <div className="mb-2 flex justify-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((st) => (
                      <span
                        key={st}
                        className={`h-2.5 w-2.5 rounded-full ${
                          st < reactorRound
                            ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                            : st === reactorRound
                              ? 'bg-sky-400'
                              : 'bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {Array.from({ length: 9 }, (_, i) => (
                      <div
                        key={i}
                        className={`h-12 rounded-lg border transition ${
                          reactorFlashIdx === i
                            ? 'border-sky-200 bg-sky-400 shadow-[0_0_20px_#38bdf8]'
                            : 'border-slate-800 bg-slate-950'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div
                  className={`rounded-xl border-2 p-3 transition ${
                    reactorErrFlash
                      ? 'border-rose-500 bg-rose-950/50'
                      : 'border-slate-600 bg-[#0c1420]'
                  }`}
                >
                  <div className="mb-2 flex justify-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((st) => (
                      <span
                        key={st}
                        className={`h-2.5 w-2.5 rounded-full ${
                          st <= reactorInput.length
                            ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                            : 'bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {Array.from({ length: 9 }, (_, i) => (
                      <button
                        key={i}
                        type="button"
                        disabled={reactorShowing}
                        onClick={() => {
                          amongAudio.playManifoldBeep(i + 1);
                          const next = [...reactorInput, i];
                          const idx = next.length - 1;
                          if (i !== reactorSeq[idx]) {
                            amongAudio.playErrorBuzz();
                            setReactorErrFlash(true);
                            setReactorInput([]);
                            window.setTimeout(() => {
                              setReactorErrFlash(false);
                              setReactorReplayKey((k) => k + 1);
                            }, 380);
                            return;
                          }
                          setReactorInput(next);
                          if (next.length === reactorRound) {
                            if (reactorRound >= 5) finishTask();
                            else setReactorRound((r) => r + 1);
                          }
                        }}
                        className="h-12 rounded-lg border-2 border-slate-600 bg-slate-800 active:scale-95 active:bg-emerald-400 hover:bg-slate-700 cursor-pointer disabled:opacity-50"
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* === TASK 4: CLEAR ASTEROIDS (60fps Canvas Radar + Twin Lasers!) === */}
          {task?.kind === 'clear_asteroids' && (
            <AsteroidsRadarCanvas
              leftCount={asteroidsLeft}
              onFireVisual={() => onTriggerVisualTask?.('clear_asteroids')}
              onHit={() => {
                setAsteroidsLeft((prev) => {
                  const next = Math.max(0, prev - 1);
                  if (next === 0) finishTask();
                  return next;
                });
              }}
            />
          )}

          {/* === TASK 5: DOWNLOAD DATA === */}
          {task?.kind === 'download_data' && (
            <div className="space-y-4 text-center">
              <div className="relative flex items-center justify-between rounded-xl border-2 border-slate-600 bg-gradient-to-b from-[#0b1f33] to-[#061220] px-6 py-5 overflow-hidden">
                <div className="flex flex-col items-center gap-1 text-amber-300">
                  <Folder className="h-10 w-10 fill-amber-400/30" />
                  <span className="font-mono text-[10px] font-black">GEMİ DOSYASI</span>
                </div>
                <div className="relative mx-3 h-16 flex-1 overflow-hidden">
                  <div className="absolute inset-x-0 bottom-2 h-1 rounded-full bg-sky-500/30" />
                  <div
                    className="absolute bottom-1 -translate-x-1/2 transition-all duration-100"
                    style={{ left: downloading ? `${12 + ((downloadPct * 3.2) % 78)}%` : '14%' }}
                  >
                    <MiniAnimatedCrew colorId="cyan" moving={downloading} size={48} />
                  </div>
                  {downloading && (
                    <span
                      className="absolute top-1 text-base transition-all duration-100"
                      style={{ left: `${16 + ((downloadPct * 4.1) % 72)}%` }}
                    >
                      📄
                    </span>
                  )}
                </div>
                <div className="flex flex-col items-center gap-1 text-sky-300">
                  <Cloud className="h-10 w-10 fill-sky-400/25" />
                  <span className="font-mono text-[10px] font-black">ANA SUNUCU</span>
                </div>
              </div>
              <div className="h-4 w-full overflow-hidden rounded-full border border-sky-400/45 bg-black">
                <div
                  className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all"
                  style={{ width: `${Math.round(downloadPct)}%` }}
                />
              </div>
              <div className="flex items-center justify-between font-mono text-xs font-black text-sky-300">
                <span>
                  {downloading
                    ? `Tahmini Süre: ${Math.max(1, Math.ceil((100 - downloadPct) / 36))}s`
                    : 'Aktarıma Hazır'}
                </span>
                <span>%{Math.round(downloadPct)}</span>
              </div>
              {!downloading && (
                <button
                  type="button"
                  onClick={() => {
                    amongAudio.playClick();
                    setDownloading(true);
                  }}
                  className="rounded-xl border-2 border-emerald-300 bg-emerald-500 px-7 py-2.5 text-xs font-black text-[#03120a] hover:bg-emerald-400 shadow-lg cursor-pointer"
                >
                  İNDİRMEYİ BAŞLAT
                </button>
              )}
            </div>
          )}

          {/* === TASK 6: MEDBAY SCAN (Live EKG + Biometric Telemetry) === */}
          {task?.kind === 'medbay_scan' && (
            <div className="space-y-3">
              <div className="grid grid-cols-5 gap-3 rounded-xl border-2 border-emerald-500/45 bg-[#03110d] p-3.5">
                <div className="relative col-span-2 flex h-36 items-center justify-center overflow-hidden rounded-xl border border-emerald-400/40 bg-[#020a08]">
                  <MiniAnimatedCrew colorId="green" moving={false} scanning={true} size={86} />
                </div>
                <div className="col-span-3 flex flex-col justify-between space-y-1.5 font-mono text-[11px] text-emerald-200">
                  <div className="font-black text-emerald-400">🧬 REVİR BİYOMETRİK TARAMA</div>
                  <div className={downloadPct > 15 ? 'opacity-100' : 'opacity-25'}>ID: SUN-CREW-09</div>
                  <div className={downloadPct > 35 ? 'opacity-100' : 'opacity-25'}>BOY: 1.07m • KİLO: 41 kg</div>
                  <div className={downloadPct > 60 ? 'opacity-100' : 'opacity-25'}>KAN GRUBU: O Rh+</div>
                  <div className={downloadPct > 80 ? 'font-black text-teal-300' : 'opacity-25'}>
                    DURUM: ANOMALİ YOK (TEMİZ ✓)
                  </div>
                </div>
              </div>
              <MedbayEkgCanvas />
              <div className="h-3.5 w-full overflow-hidden rounded-full border border-emerald-500/45 bg-black">
                <div
                  className="h-full bg-gradient-to-r from-emerald-600 to-teal-300 transition-all"
                  style={{ width: `${Math.round(downloadPct)}%` }}
                />
              </div>
            </div>
          )}

          {/* === TASK 7: EMPTY CHUTE === */}
          {task?.kind === 'empty_chute' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-300">
                Hava kilidini açıp atıkları uzaya boşaltmak için kırmızı kolu aşağı çekip basılı tut!
              </p>
              <div className="grid grid-cols-5 gap-3 items-center">
                <div
                  className={`relative col-span-3 h-44 overflow-hidden rounded-xl border-4 border-slate-500 bg-[#040910] shadow-inner ${
                    chuteHolding ? 'animate-[pulse_0.22s_infinite]' : ''
                  }`}
                >
                  <div
                    className={`pointer-events-none absolute inset-x-0 bottom-0 transition-all duration-200 ${
                      chuteHolding
                        ? 'h-8 bg-black border-t-2 border-emerald-400/70'
                        : 'h-4 bg-amber-500/35 border-t-2 border-amber-400'
                    }`}
                  />
                  {debrisItems.map((item) => {
                    const fallProgress = chuteHolding
                      ? Math.min(130, item.baseY + (chutePct * 1.55 - item.delay * 36))
                      : item.baseY;
                    return (
                      <span
                        key={item.id}
                        className="absolute text-2xl transition-all duration-100"
                        style={{
                          left: `${item.left}%`,
                          top: `${fallProgress}%`,
                          transform: `rotate(${chuteHolding ? item.spin * (chutePct / 15) : 0}deg)`,
                          opacity: fallProgress > 105 ? 0 : 0.96,
                        }}
                      >
                        {item.icon}
                      </span>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onPointerDown={() => {
                    amongAudio.playClick();
                    setChuteHolding(true);
                  }}
                  onPointerUp={() => setChuteHolding(false)}
                  onPointerLeave={() => setChuteHolding(false)}
                  className="relative col-span-2 flex h-44 flex-col items-center justify-between rounded-xl border-2 border-slate-600 bg-slate-900 p-3 cursor-pointer"
                >
                  <div className="w-3 flex-1 rounded-full bg-black border border-slate-700" />
                  <div
                    className={`absolute left-1/2 -translate-x-1/2 flex h-12 w-24 items-center justify-center rounded-xl border-2 font-mono text-[11px] font-black shadow-xl transition-all duration-150 ${
                      chuteHolding
                        ? 'top-[62%] border-emerald-300 bg-emerald-600 text-white'
                        : 'top-[14%] border-rose-300 bg-rose-600 text-white hover:bg-rose-500'
                    }`}
                  >
                    {chuteHolding ? '🔓 AÇIK!' : '⬇️ ÇEK'}
                  </div>
                  <span className="mt-2 font-mono text-[10px] font-bold text-slate-300">
                    {chuteHolding ? 'BOŞALTILIYOR...' : 'BASILI TUT'}
                  </span>
                </button>
              </div>
              <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-950 border border-white/10">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                  style={{ width: `${Math.round(chutePct)}%` }}
                />
              </div>
            </div>
          )}

          {/* === TASK 8: PRIME SHIELDS === */}
          {task?.kind === 'prime_shields' && (
            <div className="space-y-3 text-center">
              <p className="text-xs text-slate-300">
                Tüm kırmızı altıgen kalkan panellerine tıklayarak beyaza (aktif kalkan) çevir!
              </p>
              <div className="mx-auto max-w-[295px] rounded-2xl border-4 border-slate-600 bg-[#0b131e] p-2.5 shadow-inner">
                <svg viewBox="0 0 280 230" className="h-auto w-full">
                  {SHIELD_HEX_CENTERS.map((pt, i) => {
                    const ok = shieldCells[i];
                    return (
                      <g
                        key={i}
                        onClick={() => {
                          amongAudio.playClick();
                          const next = shieldCells.map((v, idx) => (idx === i ? true : v));
                          setShieldCells(next);
                          if (next.every(Boolean)) {
                            onTriggerVisualTask?.('prime_shields');
                            finishTask();
                          }
                        }}
                        style={{ cursor: ok ? 'default' : 'pointer' }}
                      >
                        <polygon
                          points={hexPoints(pt.x, pt.y, 31)}
                          fill={ok ? 'rgba(224,242,254,0.9)' : 'rgba(220,38,38,0.72)'}
                          stroke={ok ? '#38bdf8' : '#fca5a5'}
                          strokeWidth={3.5}
                        />
                        <text
                          x={pt.x}
                          y={pt.y + 5}
                          textAnchor="middle"
                          fill={ok ? '#0369a1' : '#fff1f2'}
                          fontSize={12}
                          fontWeight="900"
                          fontFamily="monospace"
                        >
                          {ok ? 'AKTİF' : 'KAPALI'}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}

          {/* === TASK 9 (NEW): UNLOCK MANIFOLDS (1..10 Sequential Grid) === */}
          {task?.kind === 'unlock_manifolds' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between font-mono text-xs text-sky-300">
                <span>Sayıları 1'den 10'a kadar sırayla bas!</span>
                <span className="font-black text-emerald-300">Sıradaki: {manifoldNext}</span>
              </div>
              <div
                className={`grid grid-cols-5 gap-2 rounded-xl border-2 p-3 transition ${
                  manifoldErr
                    ? 'border-rose-500 bg-rose-950/45'
                    : 'border-slate-600 bg-[#05101a]'
                }`}
              >
                {manifoldGrid.map((num) => {
                  const pressed = num < manifoldNext;
                  return (
                    <button
                      key={num}
                      type="button"
                      disabled={pressed}
                      onClick={() => {
                        if (num === manifoldNext) {
                          amongAudio.playManifoldBeep(num);
                          if (num === 10) {
                            setManifoldNext(11);
                            finishTask();
                          } else {
                            setManifoldNext((n) => n + 1);
                          }
                        } else {
                          amongAudio.playErrorBuzz();
                          setManifoldErr(true);
                          setManifoldNext(1);
                          window.setTimeout(() => setManifoldErr(false), 320);
                        }
                      }}
                      className={`flex h-14 items-center justify-center rounded-xl border-2 font-mono text-lg font-black transition cursor-pointer ${
                        pressed
                          ? 'border-emerald-400 bg-emerald-500/25 text-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.3)]'
                          : 'border-sky-400/45 bg-slate-800/90 text-sky-100 hover:bg-sky-900/70 hover:border-sky-300 active:scale-95'
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* === TASK 10 (NEW): CALIBRATE DISTRIBUTOR === */}
          {task?.kind === 'calibrate_distributor' && <DistributorTask onDone={finishTask} />}

          {/* === TASK 11 (NEW): STABILIZE STEERING === */}
          {task?.kind === 'stabilize_steering' && <SteeringTask onDone={finishTask} />}

          {/* === TASK 12 (NEW): ALIGN ENGINE OUTPUT === */}
          {task?.kind === 'align_engine_output' && <AlignEngineTask onDone={finishTask} />}
        </div>
      </div>
    </div>
  );
};
