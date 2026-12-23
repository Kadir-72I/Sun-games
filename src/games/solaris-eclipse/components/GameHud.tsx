import { Flame, Pause, Shield, Skull, Sparkles, Zap, Heart, Swords } from 'lucide-react';
import { formatTime } from '../../../engine/math';
import { PASSIVES, SPELLS } from '../data';
import type { HudSnapshot } from '../types';

interface GameHudProps {
  hud: HudSnapshot;
  onPause: () => void;
}

export function GameHud({ hud, onPause }: GameHudProps) {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const xpPct = Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNext)) * 100));
  const nextBossWave =
    Math.ceil(hud.wave / Math.max(1, hud.bossEveryWaves)) * hud.bossEveryWaves;
  const waveDefeated = Math.max(0, hud.waveEnemiesTotal - hud.waveEnemiesRemaining);
  const wavePct =
    hud.waveEnemiesTotal > 0
      ? Math.max(0, Math.min(100, (waveDefeated / hud.waveEnemiesTotal) * 100))
      : 100;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-4">
      {/* TOP BAR */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Stats Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3.5 py-2 rounded-xl bg-black/60 backdrop-blur-md border border-amber-500/25 flex items-center gap-2">
            <Skull className="w-4 h-4 text-rose-400" />
            <span className="font-mono-num text-sm font-bold text-white">{hud.kills}</span>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-black/60 backdrop-blur-md border border-amber-500/25 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span className="font-mono-num text-sm font-bold text-amber-300">
              {hud.essenceEarned}
            </span>
          </div>
          <div className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 font-mono-num text-xs text-amber-100/70">
            {formatTime(hud.elapsed)}
          </div>
          <div className="px-2.5 py-2 rounded-xl bg-black/50 border border-white/10 text-[11px] font-bold text-amber-200/80">
            {hud.difficultyName}
          </div>
          {hud.revivesLeft > 0 && (
            <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center gap-1.5 text-xs font-bold text-amber-200">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              Anka x{hud.revivesLeft}
            </div>
          )}
        </div>

        {/* Top-Center: Boss Bar OR Wave Tracker */}
        <div className="flex flex-col items-center">
          {hud.boss ? (
            <div className="w-[min(540px,54vw)] rounded-2xl bg-black/75 backdrop-blur-md border border-purple-400/45 px-5 py-2.5 shadow-2xl shadow-purple-950/60">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 font-mono-num text-[10px] font-bold text-amber-300">
                    DALGA {hud.wave}
                  </span>
                  <span className="font-display font-extrabold text-sm tracking-wider text-amber-200">
                    {hud.boss.name}
                  </span>
                  <span className="text-purple-300/80 hidden sm:inline">{hud.boss.title}</span>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-purple-500/25 border border-purple-400/40 font-mono-num text-[11px] font-bold text-purple-200">
                  FAZ {hud.boss.phase}
                </span>
              </div>
              <div className="h-3.5 w-full rounded-full bg-white/10 overflow-hidden p-0.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-purple-500 via-fuchsia-500 to-amber-400 transition-all duration-100"
                  style={{
                    width: `${Math.max(0, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100)}%`,
                  }}
                />
              </div>
              <div className="text-right font-mono-num text-[11px] text-amber-100/70 mt-1">
                {hud.boss.hp} / {hud.boss.maxHp}
              </div>
            </div>
          ) : (
            <div className="min-w-[260px] px-5 py-2.5 rounded-2xl bg-black/65 backdrop-blur-md border border-amber-500/25 text-center shadow-lg">
              <div className="flex items-center justify-center gap-2.5">
                <Swords className="w-4 h-4 text-amber-400" />
                <span className="font-display text-base font-extrabold tracking-wider text-amber-100">
                  {hud.totalWaves > 0
                    ? `DALGA ${hud.wave} / ${hud.totalWaves}`
                    : `DALGA ${hud.wave}`}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-purple-500/20 border border-purple-400/35 text-purple-200 font-semibold">
                  Boss: D.{nextBossWave}
                </span>
              </div>

              <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all duration-200"
                  style={{ width: `${hud.isIntermission ? 100 : wavePct}%` }}
                />
              </div>

              <div className="text-[11px] text-amber-200/75 mt-1 font-medium">
                {hud.isIntermission
                  ? `Sonraki dalga ${Math.ceil(hud.intermissionTimer)} sn...`
                  : `Kalan Düşman: ${hud.waveEnemiesRemaining}`}
              </div>
            </div>
          )}

          {hud.shrineProgress > 0.01 && (
            <div className="mt-2 px-4 py-1.5 rounded-full bg-amber-500/25 border border-amber-300/60 text-xs font-bold text-amber-200">
              Güneş Sunağı Etkinleştiriliyor %{Math.round(hud.shrineProgress * 100)}
            </div>
          )}
        </div>

        {/* Top-Right: Combo + Pause */}
        <div className="flex items-center gap-3">
          {hud.comboCount >= 5 && (
            <div className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500/25 to-orange-500/25 border border-amber-400/50 text-right">
              <div className="font-mono-num text-lg font-extrabold text-amber-300 leading-none">
                {hud.comboCount}x
              </div>
              <div className="text-[10px] uppercase tracking-wider text-amber-100/80">KOMBO</div>
            </div>
          )}

          <button
            type="button"
            onClick={onPause}
            className="pointer-events-auto p-2.5 rounded-xl bg-black/60 hover:bg-amber-500/20 border border-white/15 hover:border-amber-400/50 text-amber-100 transition cursor-pointer"
            title="Duraklat (ESC)"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* TOP-CENTER CINEMATIC BANNER (above hero so combat stays clear) */}
      {hud.bannerText && (
        <div className="pointer-events-none absolute top-28 left-1/2 -translate-x-1/2 text-center px-8 py-3.5 rounded-3xl bg-black/65 backdrop-blur-md border border-amber-400/35 shadow-2xl">
          <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-widest bg-gradient-to-r from-amber-200 via-amber-400 to-orange-300 bg-clip-text text-transparent whitespace-nowrap">
            {hud.bannerText}
          </div>
          {hud.bannerSubtext && (
            <div className="text-xs sm:text-sm text-amber-100/80 mt-0.5">{hud.bannerSubtext}</div>
          )}
        </div>
      )}

      {/* BOTTOM HUD */}
      <div className="w-full max-w-4xl mx-auto space-y-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {hud.spells.map((s) => {
              const def = SPELLS[s.id];
              return (
                <div
                  key={s.id}
                  className={`px-2.5 py-1 rounded-lg bg-black/65 backdrop-blur-md border text-[11px] flex items-center gap-1.5 ${
                    s.evolved
                      ? 'border-yellow-300 shadow-md shadow-amber-500/30 text-yellow-200 font-bold'
                      : 'border-white/15 text-amber-100/85'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: s.evolved ? '#fde047' : def.color }}
                  />
                  <span>{s.evolved ? def.evolvedName : def.name}</span>
                  <span className="font-mono-num text-[10px] text-amber-300/85">
                    {s.evolved ? '★' : `Lv.${s.level}`}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="hidden md:flex items-center gap-1.5">
            {hud.passives.map((p) => {
              const def = PASSIVES[p.id];
              return (
                <div
                  key={p.id}
                  className="px-2 py-1 rounded-lg bg-black/55 border border-white/10 text-[10px] text-amber-100/75 flex items-center gap-1"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: def.color }}
                  />
                  {def.name}
                  <span className="font-mono-num text-amber-300">+{p.level}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Main Health + Ability Bar */}
        <div className="rounded-2xl bg-black/70 backdrop-blur-xl border border-amber-500/25 p-3 shadow-2xl space-y-2">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-stone-950 flex flex-col items-center justify-center shrink-0 shadow-lg shadow-amber-500/25">
              <span className="text-[9px] font-bold uppercase leading-none">SEV</span>
              <span className="font-mono-num text-lg font-extrabold leading-tight">
                {hud.level}
              </span>
            </div>

            <div className="flex-1 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-emerald-300">
                  <Heart className="w-3.5 h-3.5 fill-emerald-400/40" />
                  <span className="font-mono-num">
                    {hud.hp} / {hud.maxHp}
                  </span>
                  {hud.shield > 0 && (
                    <span className="inline-flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 font-mono-num text-[11px]">
                      <Shield className="w-3 h-3" /> +{hud.shield}
                    </span>
                  )}
                </span>
                <span className="text-[11px] text-amber-200/60">XP %{Math.round(xpPct)}</span>
              </div>

              <div className="h-3.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-lime-300 transition-all duration-100"
                  style={{ width: `${hpPct}%` }}
                />
              </div>

              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 via-amber-300 to-yellow-300 transition-all duration-150"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="w-24 rounded-xl bg-white/[0.04] border border-white/10 p-2">
                <div className="flex items-center justify-between text-[10px] text-amber-100/70 mb-1">
                  <span className="font-bold">DASH</span>
                  <span className="text-amber-300">SPACE</span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-75 ${
                      hud.dashCooldownRatio >= 1 ? 'bg-amber-400' : 'bg-amber-500/50'
                    }`}
                    style={{ width: `${hud.dashCooldownRatio * 100}%` }}
                  />
                </div>
              </div>

              <div
                className={`min-w-44 rounded-xl border p-2 transition ${
                  hud.activeCooldownRatio >= 1
                    ? 'bg-amber-500/15 border-amber-400/60'
                    : 'bg-white/[0.04] border-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] mb-1">
                  <span className="font-bold text-amber-200 whitespace-nowrap flex items-center gap-1">
                    <Zap className="w-3 h-3 text-amber-400 shrink-0" />
                    {hud.activeName}
                  </span>
                  <span className="font-mono-num text-amber-300 shrink-0">
                    {hud.activeCooldownRatio >= 1
                      ? 'SAĞ / E'
                      : `${hud.activeCooldownSeconds.toFixed(1)}s`}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-75 ${
                      hud.activeCooldownRatio >= 1
                        ? 'bg-gradient-to-r from-amber-400 to-orange-400'
                        : 'bg-orange-500/50'
                    }`}
                    style={{ width: `${hud.activeCooldownRatio * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
