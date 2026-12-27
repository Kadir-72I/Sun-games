import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FastForward,
  History,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import type { HistoryDeltaFrame, ImperiumGameState } from '../types';
import { getWorldMap, MAP_H, MAP_W } from '../worldMap';
import { NationFlag } from './NationFlag';

interface TimelapseModalProps {
  state: ImperiumGameState;
  onClose: () => void;
}

const W = 960;
const H = 480;

interface CachedTimelapseGeo {
  provPaths: { id: string; path: Path2D }[];
  coastlinePath: Path2D;
}

let cachedTimelapseGeo: CachedTimelapseGeo | null = null;
let cachedTimelapseBackdrop: HTMLCanvasElement | null = null;
let cachedTimelapseNukeSprite: HTMLCanvasElement | null = null;

function getTimelapseBackdrop(): HTMLCanvasElement | null {
  if (cachedTimelapseBackdrop) return cachedTimelapseBackdrop;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) return null;
  const oceanGrad = g.createRadialGradient(W * 0.5, H * 0.45, 40, W * 0.5, H * 0.5, W * 0.72);
  oceanGrad.addColorStop(0, '#0c1f3c');
  oceanGrad.addColorStop(0.65, '#071429');
  oceanGrad.addColorStop(1, '#040b18');
  g.fillStyle = oceanGrad;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = W / 6; x < W; x += W / 6) {
    g.moveTo(x, 0);
    g.lineTo(x, H);
  }
  for (let y = H / 4; y < H; y += H / 4) {
    g.moveTo(0, y);
    g.lineTo(W, y);
  }
  g.stroke();
  cachedTimelapseBackdrop = c;
  return c;
}

function getTimelapseNukeSprite(): HTMLCanvasElement | null {
  if (cachedTimelapseNukeSprite) return cachedTimelapseNukeSprite;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 80;
  c.height = 80;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = g.createRadialGradient(40, 40, 2, 40, 40, 38);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  grad.addColorStop(0.35, 'rgba(251, 146, 60, 0.92)');
  grad.addColorStop(0.7, 'rgba(239, 68, 68, 0.5)');
  grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 80, 80);
  cachedTimelapseNukeSprite = c;
  return c;
}

export function disposeTimelapseCache(): void {
  cachedTimelapseGeo = null;
  if (cachedTimelapseBackdrop) {
    cachedTimelapseBackdrop.width = 0;
    cachedTimelapseBackdrop.height = 0;
    cachedTimelapseBackdrop = null;
  }
  if (cachedTimelapseNukeSprite) {
    cachedTimelapseNukeSprite.width = 0;
    cachedTimelapseNukeSprite.height = 0;
    cachedTimelapseNukeSprite = null;
  }
}

function getTimelapseGeo(): CachedTimelapseGeo {
  if (cachedTimelapseGeo) return cachedTimelapseGeo;
  const { provinces } = getWorldMap();
  const provPaths: { id: string; path: Path2D }[] = [];
  const coastlinePath = new Path2D();

  for (let p = 0; p < provinces.length; p++) {
    const g = provinces[p];
    if (g.isSea) continue;
    const path = new Path2D();
    for (let r = 0; r < g.rings.length; r++) {
      const ring = g.rings[r];
      if (ring.length < 3) continue;
      let prevX = ring[0][0];
      let validRing = true;
      for (let i = 1; i < ring.length; i++) {
        if (Math.abs(ring[i][0] - prevX) > MAP_W * 0.45) {
          validRing = false;
          break;
        }
        prevX = ring[i][0];
      }
      if (!validRing) continue;
      for (let i = 0; i < ring.length; i++) {
        const [rx, ry] = ring[i];
        if (i === 0) {
          path.moveTo(rx, ry);
          coastlinePath.moveTo(rx, ry);
        } else {
          path.lineTo(rx, ry);
          coastlinePath.lineTo(rx, ry);
        }
      }
      path.closePath();
      coastlinePath.closePath();
    }
    provPaths.push({ id: g.id, path });
  }

  cachedTimelapseGeo = { provPaths, coastlinePath };
  return cachedTimelapseGeo;
}

interface TimelineMeta {
  turn: number;
  year: number;
  kind: 'snapshot' | 'delta_base' | 'delta' | 'live';
  snapshotIdx?: number;
  deltaIdx?: number;
  moves?: HistoryDeltaFrame['moves'];
}

type SpeedOption = 1 | 2 | 5 | 10;
const SPEED_MS: Record<SpeedOption, number> = {
  1: 340,
  2: 165,
  5: 68,
  10: 28,
};

export const TimelapseModal: React.FC<TimelapseModalProps> = ({ state, onClose }) => {
  const legacySnaps = state.historySnapshots ?? [];
  const deltas = state.historyDeltas ?? [];
  const hasDeltaHistory = Boolean(state.historyInitialOwners);

  // Build unified timeline: optional legacy frames + delta-compressed every-turn frames + live state
  const timeline = useMemo<TimelineMeta[]>(() => {
    const items: TimelineMeta[] = [];
    const deltaStartTurn = state.historyInitialTurn ?? 1;

    // Include any older legacy snapshots strictly before delta recording began
    for (let i = 0; i < legacySnaps.length; i++) {
      const s = legacySnaps[i];
      if (!hasDeltaHistory || s.turn < deltaStartTurn) {
        items.push({ turn: s.turn, year: s.year, kind: 'snapshot', snapshotIdx: i });
      }
    }

    if (hasDeltaHistory) {
      items.push({
        turn: deltaStartTurn,
        year: state.historyInitialYear ?? state.year,
        kind: 'delta_base',
      });
      for (let i = 0; i < deltas.length; i++) {
        const d = deltas[i];
        items.push({
          turn: d.turn,
          year: d.year,
          kind: 'delta',
          deltaIdx: i,
          moves: d.moves,
        });
      }
    }

    const last = items[items.length - 1];
    if (!last || last.turn < state.turn) {
      items.push({ turn: state.turn, year: state.year, kind: 'live' });
    } else if (items.length === 0) {
      items.push({ turn: state.turn, year: state.year, kind: 'live' });
    }

    return items;
  }, [legacySnaps, deltas, hasDeltaHistory, state.historyInitialTurn, state.historyInitialYear, state.turn, state.year]);

  // Precompute live owners map once for final frame fallback
  const liveOwners = useMemo(() => {
    const out: Record<string, string> = {};
    for (const p of Object.values(state.provinces)) {
      if (!p.isSea) out[p.id] = p.controllerId || p.ownerId;
    }
    return out;
  }, [state.provinces]);

  // Fast checkpoint cache every 40 delta frames so scrubbing even 5,000 turns is instant
  const deltaCheckpoints = useMemo(() => {
    const map = new Map<number, Record<string, string>>();
    if (!state.historyInitialOwners) return map;
    const running: Record<string, string> = { ...state.historyInitialOwners };
    map.set(-1, { ...running });
    for (let i = 0; i < deltas.length; i++) {
      const ch = deltas[i].changes;
      for (const pid of Object.keys(ch)) {
        running[pid] = ch[pid];
      }
      if ((i + 1) % 40 === 0) {
        map.set(i, { ...running });
      }
    }
    return map;
  }, [state.historyInitialOwners, deltas]);

  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(timeline.length > 1);
  const [speed, setSpeed] = useState<SpeedOption>(() =>
    timeline.length > 400 ? 10 : timeline.length > 120 ? 5 : timeline.length > 40 ? 2 : 1,
  );
  const [showMoves, setShowMoves] = useState(true);
  const [topNations, setTopNations] = useState<{ id: string; count: number; pct: number }[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const incrementalRef = useRef<{ deltaIdx: number; owners: Record<string, string> } | null>(null);

  // Resolve owners dictionary for any timeline index in O(1) amortized time
  const resolveFrameOwners = (idx: number): Record<string, string> => {
    const item = timeline[idx];
    if (!item) return liveOwners;
    if (item.kind === 'live') return liveOwners;
    if (item.kind === 'snapshot' && item.snapshotIdx !== undefined) {
      return legacySnaps[item.snapshotIdx]?.owners ?? liveOwners;
    }
    if (item.kind === 'delta_base') {
      const base = { ...(state.historyInitialOwners ?? liveOwners) };
      incrementalRef.current = { deltaIdx: -1, owners: base };
      return base;
    }
    if (item.kind === 'delta' && item.deltaIdx !== undefined) {
      const target = item.deltaIdx;
      const inc = incrementalRef.current;
      // Fast path: stepping forward sequentially by 1..5 frames
      if (inc && target >= inc.deltaIdx && target - inc.deltaIdx <= 8) {
        for (let d = inc.deltaIdx + 1; d <= target; d++) {
          const ch = deltas[d]?.changes;
          if (ch) {
            for (const pid of Object.keys(ch)) inc.owners[pid] = ch[pid];
          }
        }
        inc.deltaIdx = target;
        return inc.owners;
      }
      // Random-access jump: pick nearest checkpoint <= target
      const cpIdx = target < 39 ? -1 : Math.floor((target + 1) / 40) * 40 - 1;
      const cp = deltaCheckpoints.get(cpIdx) ?? state.historyInitialOwners ?? liveOwners;
      const working: Record<string, string> = { ...cp };
      for (let d = cpIdx + 1; d <= target; d++) {
        const ch = deltas[d]?.changes;
        if (ch) {
          for (const pid of Object.keys(ch)) working[pid] = ch[pid];
        }
      }
      incrementalRef.current = { deltaIdx: target, owners: working };
      return working;
    }
    return liveOwners;
  };

  useEffect(() => {
    if (!playing || timeline.length <= 1) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setFrameIdx((prev) => {
        if (prev + 1 >= timeline.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, SPEED_MS[speed]);
    return () => window.clearInterval(id);
  }, [playing, speed, timeline.length]);

  useEffect(() => {
    return () => {
      const c = canvasRef.current;
      if (c) {
        c.width = 0;
        c.height = 0;
      }
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Deep cartographic ocean backdrop (cached offscreen canvas!)
    const backdrop = getTimelapseBackdrop();
    if (backdrop) {
      ctx.drawImage(backdrop, 0, 0);
    } else {
      ctx.fillStyle = '#071429';
      ctx.fillRect(0, 0, W, H);
    }

    const owners = resolveFrameOwners(frameIdx);
    const { provPaths, coastlinePath } = getTimelapseGeo();
    const sx = W / MAP_W;
    const sy = H / MAP_H;

    // 2. Crisp real-polygon map rendering in world coordinates
    ctx.save();
    ctx.scale(sx, sy);

    // Outer coastline shadow halo
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.lineWidth = 5.5;
    ctx.lineJoin = 'round';
    ctx.stroke(coastlinePath);

    // Count provinces per nation while rendering crisp polygons
    const counts = new Map<string, number>();
    let totalLand = 0;

    for (let i = 0; i < provPaths.length; i++) {
      const { id, path } = provPaths[i];
      const ownerId = owners[id];
      const nat = ownerId ? state.nations[ownerId] : undefined;
      ctx.fillStyle = nat?.color ?? '#334155';
      ctx.fill(path);
      if (ownerId) {
        counts.set(ownerId, (counts.get(ownerId) ?? 0) + 1);
      }
      totalLand++;
    }

    // Crisp subtle coastline contour over land
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke(coastlinePath);

    // 3. Draw recorded army movements, battles, captures & nuclear strikes for this turn!
    const currentItem = timeline[frameIdx];
    const moves = showMoves ? currentItem?.moves : undefined;
    if (moves && moves.length > 0) {
      for (let i = 0; i < moves.length; i++) {
        const [fx, fy, tx, ty, color, kindCode = 0] = moves[i];
        // Guard against dateline wrap lines
        if (Math.abs(tx - fx) > MAP_W * 0.45) continue;

        if (kindCode === 3) {
          // Nuclear strike shockwave via cached offscreen sprite
          const nukeSprite = getTimelapseNukeSprite();
          if (nukeSprite) {
            ctx.drawImage(nukeSprite, tx - 40, ty - 40, 80, 80);
          }
          continue;
        }

        const dx = tx - fx;
        const dy = ty - fy;
        const dist = Math.hypot(dx, dy);
        if (dist < 2) continue;

        // Movement vector line
        ctx.strokeStyle = kindCode === 1 ? '#fde047' : kindCode === 2 ? '#ffffff' : color;
        ctx.lineWidth = kindCode >= 1 ? 3.2 : 2.1;
        ctx.globalAlpha = kindCode >= 1 ? 0.92 : 0.72;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        // Arrowhead
        const ang = Math.atan2(dy, dx);
        const headLen = kindCode >= 1 ? 11 : 8;
        ctx.fillStyle = kindCode === 1 ? '#fde047' : color;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - headLen * Math.cos(ang - 0.48), ty - headLen * Math.sin(ang - 0.48));
        ctx.lineTo(tx - headLen * Math.cos(ang + 0.48), ty - headLen * Math.sin(ang + 0.48));
        ctx.closePath();
        ctx.fill();

        // Battle / Capture impact flash
        if (kindCode === 1 || kindCode === 2) {
          ctx.fillStyle = kindCode === 1 ? 'rgba(251, 191, 36, 0.85)' : 'rgba(255, 255, 255, 0.85)';
          ctx.beginPath();
          ctx.arc(tx, ty, kindCode === 1 ? 6.5 : 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    ctx.restore();

    // Update live Top-5 ranking bar for this frame
    const ranked = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, count]) => ({
        id,
        count,
        pct: totalLand > 0 ? Math.round((count / totalLand) * 1000) / 10 : 0,
      }));
    setTopNations(ranked);
  }, [frameIdx, timeline, showMoves, state.nations, deltaCheckpoints, legacySnaps, liveOwners]);

  const currentItem = timeline[frameIdx];
  const moveCount = currentItem?.moves?.length ?? 0;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/88 p-3 backdrop-blur-md">
      <div className="flex w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-amber-400/45 bg-[#081024] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/20 bg-[#0b152c] px-5 py-3">
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-amber-400" />
            <div>
              <div className="font-serif text-base font-bold text-amber-100">
                Dünya Tarihi Zaman Çizelgesi (Timelapse)
              </div>
              <div className="text-[11px] text-slate-400">
                {hasDeltaHistory
                  ? `${timeline.length.toLocaleString('tr-TR')} tur kayıtlı • Her sınır değişimi ve ordu hareketi`
                  : `${timeline.length} eski kayıt karesi • Yeni turlardan itibaren her tur & hareket kaydedilir`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMoves((v) => !v)}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                showMoves
                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
              title="Haritada ordu yürüyüşlerini ve savaş oklarını göster/gizle"
            >
              <Navigation className="h-3.5 w-3.5" />
              Hareketler {moveCount > 0 && showMoves ? `(${moveCount})` : ''}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Map Canvas */}
        <div className="p-4">
          <div className="relative overflow-hidden rounded-xl border border-amber-400/20 bg-[#040b18] shadow-inner">
            <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" />

            {/* Floating Year / Turn Watermark */}
            <div className="pointer-events-none absolute left-3 top-3 rounded-lg border border-amber-400/35 bg-slate-950/80 px-3 py-1.5 backdrop-blur-sm">
              <div className="font-serif text-lg font-black leading-none text-amber-200">
                {currentItem ? currentItem.year : state.year}
              </div>
              <div className="mt-0.5 font-mono text-[10px] font-semibold text-slate-300">
                Tur {currentItem ? currentItem.turn : state.turn} • Kare {frameIdx + 1}/{timeline.length}
              </div>
            </div>
          </div>

          {/* Live Top-5 Empires Strip */}
          {topNations.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {topNations.map((entry, idx) => {
                const nat = state.nations[entry.id];
                if (!nat) return null;
                return (
                  <div
                    key={entry.id}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${
                      entry.id === state.playerNationId
                        ? 'border-amber-400/50 bg-amber-400/10'
                        : 'border-slate-800 bg-slate-900/75'
                    }`}
                  >
                    <span className="font-mono text-[10px] font-bold text-slate-400">
                      {idx === 0 ? <Trophy className="h-3.5 w-3.5 text-amber-400" /> : `#${idx + 1}`}
                    </span>
                    <NationFlag nationId={nat.id} color={nat.color} name={nat.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-bold text-slate-100">{nat.name}</div>
                      <div className="font-mono text-[10px] text-slate-400">
                        {entry.count} şehir (%{entry.pct})
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Playback Controls + Speed + Scrubber */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={timeline.length <= 1}
                onClick={() => {
                  if (!playing && frameIdx >= timeline.length - 1) setFrameIdx(0);
                  setPlaying((p) => !p);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-400/20 px-3.5 py-1.5 text-xs font-bold text-amber-100 hover:bg-amber-400/30 disabled:opacity-40"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? 'Duraklat' : 'Oynat'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFrameIdx(0);
                  if (timeline.length > 1) setPlaying(true);
                }}
                className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800"
                title="Başa Sar ve Oynat"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              {/* Speed selector */}
              <div className="ml-1 flex items-center rounded-lg border border-slate-700/80 bg-slate-900/90 p-0.5">
                <FastForward className="mx-1.5 h-3 w-3 text-slate-400" />
                {([1, 2, 5, 10] as SpeedOption[]).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSpeed(sp)}
                    className={`rounded-md px-2 py-1 font-mono text-[11px] font-bold transition ${
                      speed === sp
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-1 items-center gap-2.5">
              <input
                type="range"
                min={0}
                max={Math.max(0, timeline.length - 1)}
                value={frameIdx}
                onChange={(e) => {
                  setPlaying(false);
                  setFrameIdx(Number(e.target.value));
                }}
                className="h-2 flex-1 cursor-pointer accent-amber-400"
              />
              <span className="min-w-[105px] text-right font-mono text-xs font-bold text-amber-200">
                {currentItem ? `Tur ${currentItem.turn} (${currentItem.year})` : `Tur ${state.turn}`}
              </span>
            </div>
          </div>

          {timeline.length <= 1 && (
            <p className="mt-2 text-center text-[11px] text-slate-400">
              Henüz tek kayıt karesi var — turları ilerlettikçe her turdaki sınır değişimleri ve ordu hareketleri burada canlı kaydedilecek!
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
