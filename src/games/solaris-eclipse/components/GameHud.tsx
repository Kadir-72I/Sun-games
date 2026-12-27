import { memo, useEffect, useState } from 'react';
import { Flame, Pause, Shield, Wind, Zap } from 'lucide-react';
import { formatTime } from '../../../engine/math';
import { PASSIVES, SPELLS } from '../data';
import type { HudSnapshot } from '../types';

interface GameHudProps {
  hud: HudSnapshot;
  onPause: () => void;
}

export const GameHud = memo(function GameHud({ hud, onPause }: GameHudProps) {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const xpPct = Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNext)) * 100));
  const shieldPct = Math.max(0, Math.min(100, (hud.shield / Math.max(1, hud.maxHp * 0.5)) * 100));

  // Delayed trailing damage bar smoothly drains behind HP when taking damage
  const [trailPct, setTrailPct] = useState(hpPct);
  useEffect(() => {
    if (hpPct >= trailPct) {
      setTrailPct(hpPct);
      return;
    }
    const timer = window.setTimeout(() => {
      setTrailPct(hpPct);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [hpPct, trailPct]);

  const activeReady = hud.activeCooldownRatio >= 1;
  const dashReady = hud.dashCooldownRatio >= 1;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* TOP BAR */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Subtle Combo & Revive Status */}
        <div className="flex items-center gap-2 min-w-[120px]">
          {hud.comboCount >= 5 && (
            <div className="px-3 py-1.5 rounded-lg bg-[#121726]/90 border border-amber-500/35 flex items-center gap-1.5">
              <span className="font-mono text-sm font-bold text-amber-400">{hud.comboCount}x</span>
              <span className="text-[10px] uppercase tracking-wider text-slate-400">Kombo</span>
            </div>
          )}
          {hud.revivesLeft > 0 && (
            <div className="px-2.5 py-1.5 rounded-lg bg-[#121726]/85 border border-white/[0.09] flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              Anka ×{hud.revivesLeft}
            </div>
          )}
        </div>

        {/* Top-Center: Sharp Modern Boss Bar (only when Boss is active) */}
        <div className="flex flex-col items-center flex-1 max-w-[480px]">
          {hud.boss && (
            <div className="w-full rounded-xl bg-[#121726]/92 backdrop-blur-md border border-white/[0.1] px-4 py-2.5 shadow-xl">
              <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-display font-bold tracking-wider text-white truncate">
                    {hud.boss.name}
                  </span>
                  <span className="text-[11px] text-slate-400 hidden sm:inline truncate">
                    {hud.boss.title}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-400/35 font-mono text-[10px] font-bold text-violet-300">
                    FAZ {hud.boss.phase}
                  </span>
                  <span className="font-mono text-[11px] text-slate-300">
                    {hud.boss.hp} / {hud.boss.maxHp}
                  </span>
                </div>
              </div>
              <div className="h-2 w-full rounded-full bg-[#0B0E17] overflow-hidden border border-white/[0.06]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#DC2626] via-[#A855F7] to-[#F59E0B] transition-all duration-100"
                  style={{
                    width: `${Math.max(0, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {hud.shrineProgress > 0.01 && (
            <div className="mt-2 px-3.5 py-1 rounded-lg bg-[#121726]/90 border border-amber-500/40 text-xs font-medium text-amber-300 font-mono">
              Güneş Sunağı %{Math.round(hud.shrineProgress * 100)}
            </div>
          )}
        </div>

        {/* Top-Right: Flat Pause Button */}
        <div className="flex items-center justify-end min-w-[120px]">
          <button
            type="button"
            onClick={onPause}
            className="pointer-events-auto p-2 rounded-lg bg-[#121726]/85 hover:bg-[#1a2135] border border-white/[0.09] text-slate-300 hover:text-white transition cursor-pointer"
            title="Duraklat (ESC)"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* TOP-CENTER CINEMATIC BANNER */}
      {hud.bannerText && (
        <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 text-center px-6 py-2.5 rounded-xl bg-[#121726]/90 backdrop-blur-md border border-white/[0.1] shadow-2xl">
          <div className="font-display text-lg sm:text-xl font-extrabold tracking-widest text-white whitespace-nowrap">
            {hud.bannerText}
          </div>
          {hud.bannerSubtext && (
            <div className="text-xs text-amber-300/90 mt-0.5">{hud.bannerSubtext}</div>
          )}
        </div>
      )}

      {/* BOTTOM HUD BAR (Reference Image 2 Layout) */}
      <div className="w-full flex flex-col gap-2">
        {/* Compact Active Build Strip (Spells & Passives) */}
        {(hud.spells.length > 0 || hud.passives.length > 0) && (
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            {hud.spells.map((s) => {
              const def = SPELLS[s.id];
              return (
                <div
                  key={s.id}
                  className={`px-2 py-0.5 rounded-md bg-[#121726]/82 border text-[10px] flex items-center gap-1.5 ${
                    s.evolved
                      ? 'border-amber-400/60 text-amber-200 font-semibold'
                      : 'border-white/[0.08] text-slate-300'
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: s.evolved ? '#F59E0B' : def.color }}
                  />
                  <span>{s.evolved ? def.evolvedName : def.name}</span>
                  <span className="font-mono text-[9px] text-slate-400">
                    {s.evolved ? '★' : `Lv.${s.level}`}
                  </span>
                </div>
              );
            })}
            {hud.passives.map((p) => {
              const def = PASSIVES[p.id];
              return (
                <div
                  key={p.id}
                  className="hidden md:flex px-2 py-0.5 rounded-md bg-[#0B0E17]/75 border border-white/[0.06] text-[10px] text-slate-400 items-center gap-1"
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: def.color }} />
                  <span>{def.name}</span>
                  <span className="font-mono text-[9px] text-slate-300">+{p.level}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Main 3-Zone Bottom Strip: Left HP+LV | Center Ability Squares | Right Wave & Time */}
        <div className="grid grid-cols-1 sm:grid-cols-3 items-end gap-3">
          {/* Bottom-Left: Crimson-Amber Delayed-Damage Health Bar + Shield + Level Badge */}
          <div className="flex items-center gap-2.5">
            <div className="w-60 sm:w-68 space-y-1.5">
              <div className="relative h-7 rounded-lg bg-[#121726]/92 border border-white/[0.1] overflow-hidden">
                {/* Delayed damage trailing bar */}
                <div
                  className="absolute inset-y-0 left-0 bg-amber-300/65 transition-all duration-500 ease-out"
                  style={{ width: `${trailPct}%` }}
                />
                {/* Actual crimson-amber HP fill */}
                <div
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#B91C1C] via-[#DC2626] to-[#EA580C] transition-all duration-100"
                  style={{ width: `${hpPct}%` }}
                />
                {/* Thin ice-blue shield bar along top edge when active */}
                {hud.shield > 0 && (
                  <div
                    className="absolute top-0 left-0 h-[3px] bg-sky-300 shadow-[0_0_8px_#38BDF8] transition-all duration-100"
                    style={{ width: `${shieldPct}%` }}
                  />
                )}
                {/* Crisp HP Text Overlay */}
                <div className="relative z-10 h-full px-2.5 flex items-center justify-between text-xs font-mono font-bold text-white drop-shadow">
                  <span>
                    HP {hud.hp} / {hud.maxHp}
                  </span>
                  {hud.shield > 0 && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-sky-200">
                      <Shield className="w-3 h-3" /> +{hud.shield}
                    </span>
                  )}
                </div>
              </div>

              {/* Ultra-slim XP progress bar */}
              <div className="h-1 w-full rounded-full bg-[#121726]/90 overflow-hidden border border-white/[0.06]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-400 to-[#F59E0B] transition-all duration-150"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>

            {/* Compact Square Level Badge */}
            <div className="h-9 px-3 rounded-lg bg-[#121726]/92 border border-white/[0.1] flex items-center justify-center font-mono text-xs font-bold text-slate-200 shrink-0">
              SV. {hud.level}
            </div>
          </div>

          {/* Bottom-Center: Flat Dark Square Ability Slots (Ulti + Dash) */}
          <div className="flex items-end justify-center gap-2.5">
            {/* Active / Ultimate Slot */}
            <div className="flex flex-col items-center gap-1">
              <div
                className={`relative w-12 h-12 rounded-xl bg-[#121726]/92 border flex flex-col items-center justify-center overflow-hidden transition ${
                  activeReady
                    ? 'border-[#F59E0B]/80 shadow-[0_0_16px_-4px_rgba(245,158,11,0.5)]'
                    : 'border-white/[0.1]'
                }`}
              >
                {!activeReady && (
                  <div
                    className="absolute inset-x-0 bottom-0 bg-[#0B0E17]/75 transition-all duration-75"
                    style={{ height: `${(1 - hud.activeCooldownRatio) * 100}%` }}
                  />
                )}
                <Zap
                  className={`relative z-10 w-5 h-5 ${
                    activeReady ? 'text-[#F59E0B]' : 'text-slate-500'
                  }`}
                />
                {!activeReady && (
                  <span className="relative z-10 font-mono text-[10px] font-bold text-slate-200 leading-none mt-0.5">
                    {hud.activeCooldownSeconds.toFixed(1)}
                  </span>
                )}
              </div>
              <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                E / SAĞ
              </span>
            </div>

            {/* Dash Slot */}
            <div className="flex flex-col items-center gap-1">
              <div
                className={`relative w-12 h-12 rounded-xl bg-[#121726]/92 border flex items-center justify-center overflow-hidden transition ${
                  dashReady
                    ? 'border-[#F59E0B]/70 shadow-[0_0_14px_-4px_rgba(245,158,11,0.4)]'
                    : 'border-white/[0.1]'
                }`}
              >
                {!dashReady && (
                  <div
                    className="absolute inset-x-0 bottom-0 bg-[#0B0E17]/75 transition-all duration-75"
                    style={{ height: `${(1 - hud.dashCooldownRatio) * 100}%` }}
                  />
                )}
                <Wind
                  className={`relative z-10 w-5 h-5 ${
                    dashReady ? 'text-amber-300' : 'text-slate-500'
                  }`}
                />
              </div>
              <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                SPACE
              </span>
            </div>
          </div>

          {/* Bottom-Right: Clean Wave Counter, Remaining & Elapsed Time */}
          <div className="text-right">
            <div className="font-display text-sm sm:text-base font-bold tracking-wider text-white">
              {hud.totalWaves > 0 ? `DALGA ${hud.wave} / ${hud.totalWaves}` : `DALGA ${hud.wave}`}
            </div>
            <div className="font-mono text-[11px] text-slate-400 mt-0.5">
              {hud.isIntermission
                ? `Sonraki dalga ${Math.ceil(hud.intermissionTimer)}sn`
                : `Kalan ${hud.waveEnemiesRemaining}`}{' '}
              • {formatTime(hud.elapsed)} • {hud.essenceEarned} Öz
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
