import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Castle,
  CheckCircle2,
  Crosshair,
  Dices,
  Flame,
  Hexagon,
  Infinity as InfinityIcon,
  Landmark,
  Lock,
  Moon,
  Shield,
  Sparkles,
  Sun,
  Sword,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import { coreAudio } from '../../../engine/audio';
import { formatTime, TAU } from '../../../engine/math';
import {
  ACHIEVEMENTS,
  BIOMES,
  DIFFICULTIES,
  getSkillUpgradeCost,
  HEROES,
  PASSIVES,
  RARITY_META,
  SKILL_TREE,
  SPELLS,
} from '../data';
import { drawHeroSprite } from '../sprites';
import type {
  BiomeId,
  DifficultyId,
  HeroDefinition,
  HeroId,
  SkillNodeId,
  SolarisSaveData,
  SpellId,
} from '../types';
import { MultiplayerView } from './MultiplayerView';

interface HubOverlayProps {
  save: SolarisSaveData;
  selectedHero: HeroId;
  selectedBiome: BiomeId;
  selectedDifficulty: DifficultyId;
  onSelectHero: (id: HeroId) => void;
  onSelectBiome: (id: BiomeId) => void;
  onSelectDifficulty: (id: DifficultyId) => void;
  onSelectStartingSpell: (id: SpellId | 'hero_default') => void;
  onUnlockHero: (id: HeroId) => void;
  onUnlockBiome: (id: BiomeId) => void;
  onUnlockSpell: (id: SpellId) => void;
  onUpgradeSkill: (id: SkillNodeId) => void;
  onAwardMultiplayerEssence: (amount: number) => void;
  onStartRun: () => void;
}

function HeroClassIcon({ heroId, className = 'w-5 h-5' }: { heroId: HeroId; className?: string }) {
  switch (heroId) {
    case 'paladin':
      return <Sword className={className} />;
    case 'oracle':
      return <Moon className={className} />;
    case 'reaper':
      return <Swords className={className} />;
    case 'berserker':
      return <Flame className={className} />;
    case 'archer':
      return <Crosshair className={className} />;
    case 'engineer':
      return <Hexagon className={className} />;
  }
}

function BiomeIcon({ biomeId, className = 'w-4 h-4' }: { biomeId: BiomeId; className?: string }) {
  switch (biomeId) {
    case 'temple':
      return <Landmark className={className} />;
    case 'desert':
      return <Sun className={className} />;
    case 'citadel':
      return <Castle className={className} />;
    case 'magma':
      return <Flame className={className} />;
    case 'void':
      return <Sparkles className={className} />;
    case 'endless':
      return <InfinityIcon className={className} />;
  }
}

/**
 * Live Animated Top-Down Hero Preview Canvas using the real Phase 2 `drawHeroSprite`.
 */
function HeroPreviewCanvas({ hero }: { hero: HeroDefinition }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let raf = 0;
    const start = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const t = (now - start) / 1000;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.52;

      // Subtle architectural crosshairs & concentric eclipse rings
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, 16);
      ctx.lineTo(cx, h - 16);
      ctx.moveTo(16, cy);
      ctx.lineTo(w - 16, cy);
      ctx.stroke();

      [Math.min(w, h) * 0.28, Math.min(w, h) * 0.42].forEach((r, idx) => {
        ctx.strokeStyle = idx === 0 ? 'rgba(245, 158, 11, 0.14)' : 'rgba(255, 255, 255, 0.05)';
        ctx.setLineDash(idx === 1 ? [8, 10] : []);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // Soft ambient hero color glow behind the platform
      const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, 130);
      glow.addColorStop(0, `${hero.color}30`);
      glow.addColorStop(0.55, `${hero.color}0a`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 130, 0, TAU);
      ctx.fill();

      // Perspective circular eclipse pedestal platform
      ctx.save();
      ctx.translate(cx, cy + 44);
      ctx.scale(1, 0.34);

      ctx.strokeStyle = hero.color;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = '#fde047';
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([16, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, 56, t * 0.65, t * 0.65 + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Subtle drifting ember particles
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 12; i++) {
        const seed = i * 47.3;
        const px = cx + Math.cos(t * 0.6 + seed) * (42 + (i % 4) * 20);
        const py = cy + 35 - (((t * 28 + seed * 9) % 130) + 130) % 130;
        const alpha = Math.sin(((((t * 28 + seed * 9) % 130) + 130) % 130 / 130) * Math.PI);
        ctx.fillStyle = i % 2 === 0 ? hero.color : '#fde047';
        ctx.globalAlpha = alpha * 0.55;
        ctx.beginPath();
        ctx.arc(px, py, 1.8 + (i % 2), 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      // Real Phase 2 Top-Down Hero Warrior scaled cleanly with gentle idle animation!
      const idleAim = Math.PI * 0.18 + Math.sin(t * 1.1) * 0.28;
      const idleSwing = Math.max(0, Math.sin(t * 1.8) - 0.85) * 4.5;
      ctx.save();
      ctx.translate(cx, cy - 6 + Math.sin(t * 2.4) * 3);
      ctx.scale(2.75, 2.75);
      drawHeroSprite(ctx, {
        heroId: hero.id,
        x: 0,
        y: 0,
        radius: 19,
        aimAngle: idleAim,
        walkPhase: t * 3.8,
        moveAngle: idleAim,
        isMoving: true,
        attackSwing: idleSwing,
        swingDir: 1,
        elapsed: t,
        color: hero.color,
        secondaryColor: hero.secondaryColor,
        shield: hero.id === 'paladin' ? 30 : 0,
        focusStacks: hero.id === 'archer' ? 3 : 0,
        korKaniBonus: hero.id === 'berserker' ? 0.25 : 0,
      });
      ctx.restore();

      ctx.restore();
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [hero]);

  return <canvas ref={canvasRef} className="w-full h-full block" />;
}

export function HubOverlay({
  save,
  selectedHero,
  selectedBiome,
  selectedDifficulty,
  onSelectHero,
  onSelectBiome,
  onSelectDifficulty,
  onSelectStartingSpell,
  onUnlockHero,
  onUnlockBiome,
  onUnlockSpell,
  onUpgradeSkill,
  onAwardMultiplayerEssence,
  onStartRun,
}: HubOverlayProps) {
  const [tab, setTab] = useState<'play' | 'forge' | 'spells' | 'multiplayer' | 'achievements'>(() => {
    try {
      const raw = sessionStorage.getItem('sun_games_pending_mp_invite_v1');
      if (raw && JSON.parse(raw)?.gameId === 'solaris-eclipse') return 'multiplayer';
    } catch {
      // ignore
    }
    return 'play';
  });

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('sun_games_pending_mp_invite_v1');
      if (raw && JSON.parse(raw)?.gameId === 'solaris-eclipse') setTab('multiplayer');
    } catch {
      // ignore
    }
  }, []);

  const activeHeroIdx = Math.max(
    0,
    HEROES.findIndex((h) => h.id === selectedHero),
  );
  const activeHero = HEROES[activeHeroIdx] ?? HEROES[0];
  const activeBiome = BIOMES.find((b) => b.id === selectedBiome) ?? BIOMES[0];
  const activeDiff = DIFFICULTIES.find((d) => d.id === selectedDifficulty) ?? DIFFICULTIES[0];

  const heroUnlocked = save.unlockedHeroes.includes(activeHero.id);
  const biomeUnlocked = save.unlockedBiomes.includes(activeBiome.id);

  // Live effective rarity chances
  const luckMult = 1 + (save.skillRanks.luck ?? 0) * 0.22 + activeDiff.rarityBonus;
  const rawWeights = {
    common: Math.max(22, RARITY_META.common.baseWeight / Math.sqrt(luckMult)),
    rare: RARITY_META.rare.baseWeight * (1 + (luckMult - 1) * 0.35),
    epic: RARITY_META.epic.baseWeight * (1 + (luckMult - 1) * 0.75),
    legendary: RARITY_META.legendary.baseWeight * (1 + (luckMult - 1) * 1.15),
    divine: RARITY_META.divine.baseWeight * (1 + (luckMult - 1) * 1.55),
  };
  const sumWeights = Object.values(rawWeights).reduce((a, b) => a + b, 0);

  const statRows = [
    { label: 'Can', val: `${activeHero.stats.maxHp} HP`, pct: Math.min(100, (activeHero.stats.maxHp / 200) * 100) },
    { label: 'Hasar', val: `${activeHero.stats.damage}`, pct: Math.min(100, (activeHero.stats.damage / 52) * 100) },
    {
      label: 'Kritik',
      val: `%${Math.round(activeHero.stats.critChance * 100)}`,
      pct: Math.min(100, (activeHero.stats.critChance / 0.4) * 100),
    },
    { label: 'Hız', val: `${activeHero.stats.speed}`, pct: Math.min(100, (activeHero.stats.speed / 320) * 100) },
  ];

  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-[#0B0E17] text-slate-100 overflow-hidden">
      {/* TOP BAR */}
      <header className="shrink-0 h-14 px-5 sm:px-7 border-b border-white/[0.08] bg-[#0B0E17]/95 flex items-center justify-between gap-4">
        {/* Left: Solar Eclipse Mark + Title + Version */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-7 h-7 rounded-full flex items-center justify-center shrink-0">
            <span className="absolute inset-0 rounded-full bg-amber-500/20 blur-[4px]" />
            <svg viewBox="0 0 28 28" className="relative w-7 h-7" aria-hidden="true">
              <circle cx="14" cy="14" r="10" fill="#F59E0B" />
              <circle cx="11.5" cy="14" r="8.2" fill="#0B0E17" />
            </svg>
          </div>
          <span className="font-display font-bold text-sm sm:text-base tracking-wider text-white truncate">
            SOLARIS: TUTULMA
          </span>
          <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] font-mono text-[11px] text-slate-400">
            v2.1
          </span>
        </div>

        {/* Center: Clean Underline Navigation Tabs */}
        <nav className="flex items-center gap-1 sm:gap-5 h-full">
          {[
            { id: 'play' as const, label: 'Oyna' },
            { id: 'forge' as const, label: 'Güneş Ocağı' },
            { id: 'spells' as const, label: 'Büyü Mahzeni' },
            { id: 'multiplayer' as const, label: 'Çok Oyunculu' },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  coreAudio.playUiClick(640);
                  setTab(item.id);
                }}
                className={`relative h-full px-2 sm:px-1 flex items-center text-xs sm:text-sm font-medium transition cursor-pointer ${
                  active ? 'text-white font-semibold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#F59E0B] rounded-t-full" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Essence & Achievements Pills */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs font-mono font-semibold">
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            <span>{save.essence} Öz</span>
          </div>
          <button
            type="button"
            onClick={() => {
              coreAudio.playUiClick(640);
              setTab(tab === 'achievements' ? 'play' : 'achievements');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold transition cursor-pointer ${
              tab === 'achievements'
                ? 'bg-violet-500/25 border-violet-400 text-violet-100'
                : 'bg-violet-500/10 border-violet-500/25 text-violet-300 hover:border-violet-400/50'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 text-violet-400" />
            <span>
              {save.unlockedAchievements.length}/{ACHIEVEMENTS.length} Başarım
            </span>
          </button>
        </div>
      </header>

      {/* BODY */}
      <main className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-7 py-5">
        {tab === 'play' && (
          <div className="max-w-[1380px] mx-auto h-full grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* LEFT COLUMN: 2x3 Heroes + Compact Hero Info */}
            <section className="lg:col-span-4 rounded-2xl bg-[#121726] border border-white/[0.08] p-4 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                    Kahramanlar
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    {save.unlockedHeroes.length} / {HEROES.length}
                  </span>
                </div>

                {/* 2x3 Flat Hero Cards */}
                <div className="grid grid-cols-3 gap-2">
                  {HEROES.map((hero) => {
                    const unlocked = save.unlockedHeroes.includes(hero.id);
                    const selected = selectedHero === hero.id;
                    return (
                      <button
                        key={hero.id}
                        type="button"
                        onClick={() => {
                          coreAudio.playUiClick(640);
                          onSelectHero(hero.id);
                        }}
                        className={`relative rounded-xl px-2.5 py-3 border text-center transition cursor-pointer flex flex-col items-center justify-center gap-1 ${
                          selected
                            ? 'bg-amber-500/[0.09] border-[#F59E0B] shadow-[0_0_20px_-6px_rgba(245,158,11,0.45)]'
                            : unlocked
                              ? 'bg-[#0E1320] border-white/[0.07] hover:border-white/[0.18]'
                              : 'bg-[#0C101B] border-white/[0.05] opacity-60 hover:opacity-85'
                        }`}
                      >
                        {!unlocked && (
                          <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 text-[9px] font-mono text-amber-300/90">
                            <Lock className="w-2.5 h-2.5" />
                            {hero.unlockCost}
                          </span>
                        )}
                        <div
                          className={`mb-0.5 ${selected ? 'text-[#F59E0B]' : 'text-slate-300'}`}
                        >
                          <HeroClassIcon heroId={hero.id} className="w-5 h-5" />
                        </div>
                        <div className="font-display text-xs font-bold text-white leading-tight">
                          {hero.name}
                        </div>
                        <div className="text-[10px] text-slate-400 leading-tight truncate w-full">
                          {hero.title}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Hero Compact Info Card */}
              <div className="rounded-xl bg-[#0E1320] border border-white/[0.07] p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-white leading-tight">
                      {activeHero.name}
                    </h2>
                    <div className="text-xs text-slate-400 mt-0.5">{activeHero.title}</div>
                  </div>
                  {!heroUnlocked && (
                    <button
                      type="button"
                      disabled={save.essence < activeHero.unlockCost}
                      onClick={() => {
                        coreAudio.playUiClick(780);
                        onUnlockHero(activeHero.id);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-amber-400 disabled:bg-white/[0.06] disabled:text-slate-500 text-[#0B0E17] font-bold text-xs flex items-center gap-1 transition cursor-pointer disabled:cursor-not-allowed shrink-0"
                    >
                      <Sun className="w-3.5 h-3.5" />
                      Aç ({activeHero.unlockCost})
                    </button>
                  )}
                </div>

                {/* Passive & Ulti descriptions */}
                <div className="space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0 mt-0.5">
                      <Shield className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white">
                        Pasif: <span className="text-amber-300">{activeHero.passiveName}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                        {activeHero.passiveDesc}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-violet-500/10 border border-violet-500/25 flex items-center justify-center text-violet-300 shrink-0 mt-0.5">
                      <Sun className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white">
                        Ulti: <span className="text-violet-300">{activeHero.activeName}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                        {activeHero.activeShort}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 4 Slim Stat Bars */}
                <div className="pt-2 border-t border-white/[0.06] space-y-2">
                  {statRows.map((row) => (
                    <div key={row.label} className="grid grid-cols-[44px_1fr_52px] items-center gap-2.5 text-[11px]">
                      <span className="text-slate-400">{row.label}</span>
                      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#F59E0B] transition-all duration-300"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-right text-slate-200 font-medium">
                        {row.val}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* CENTER COLUMN: Live Animated Top-Down Canvas Hero Preview */}
            <section className="lg:col-span-4 rounded-2xl bg-[#121726] border border-white/[0.08] p-4 flex flex-col justify-between min-h-[360px]">
              <div className="text-center text-[11px] font-mono uppercase tracking-[0.18em] text-slate-400">
                GÖRÜNÜM — KAHRAMAN 0{activeHeroIdx + 1}
              </div>

              <div className="flex-1 min-h-[260px] relative">
                <HeroPreviewCanvas hero={activeHero} />
              </div>

              {/* Compact Starting Spell Picker */}
              <div className="pt-3 border-t border-white/[0.07]">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 mb-2">
                  <span>Başlangıç Büyüsü</span>
                  <span className="text-amber-300 font-semibold">
                    {save.selectedStartingSpell === 'hero_default'
                      ? SPELLS[activeHero.defaultSpell].name
                      : (SPELLS[save.selectedStartingSpell]?.name ?? SPELLS[activeHero.defaultSpell].name)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      coreAudio.playUiClick(600);
                      onSelectStartingSpell('hero_default');
                    }}
                    className={`px-2 py-1 rounded-md text-[10px] font-medium border transition cursor-pointer ${
                      save.selectedStartingSpell === 'hero_default'
                        ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                        : 'bg-[#0E1320] border-white/[0.07] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Varsayılan
                  </button>
                  {save.unlockedSpells.map((sid) => {
                    const sp = SPELLS[sid];
                    if (!sp) return null;
                    const active = save.selectedStartingSpell === sid;
                    return (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => {
                          coreAudio.playUiClick(620);
                          onSelectStartingSpell(sid);
                        }}
                        className={`px-2 py-1 rounded-md text-[10px] font-medium border transition cursor-pointer ${
                          active
                            ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                            : 'bg-[#0E1320] border-white/[0.07] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {sp.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* RIGHT COLUMN: Biome Selection + Difficulty + Launch CTA */}
            <section className="lg:col-span-4 rounded-2xl bg-[#121726] border border-white/[0.08] p-4 flex flex-col justify-between gap-4">
              <div className="flex flex-col min-h-0 flex-1">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                    Biyom Seçimi
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {save.unlockedBiomes.length} / {BIOMES.length}
                  </span>
                </div>

                <div className="space-y-2 overflow-y-auto pr-1 flex-1 max-h-[380px]">
                  {BIOMES.map((b) => {
                    const unlocked = save.unlockedBiomes.includes(b.id);
                    const cleared = save.clearedBiomes.includes(b.id);
                    const selected = selectedBiome === b.id;

                    return (
                      <div
                        key={b.id}
                        onClick={() => {
                          coreAudio.playUiClick(600);
                          onSelectBiome(b.id);
                        }}
                        className={`rounded-xl px-3 py-2.5 border transition cursor-pointer ${
                          selected
                            ? 'bg-amber-500/[0.08] border-[#F59E0B]'
                            : unlocked
                              ? 'bg-[#0E1320] border-white/[0.07] hover:border-white/[0.18]'
                              : 'bg-[#0C101B] border-white/[0.05] opacity-65 hover:opacity-90'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 ${
                                selected
                                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                  : 'bg-white/[0.03] border-white/[0.08] text-slate-400'
                              }`}
                            >
                              <BiomeIcon biomeId={b.id} className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-display text-sm font-bold text-white flex items-center gap-1.5 truncate">
                                <span className="truncate">{b.name}</span>
                                {cleared && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                )}
                                {b.essenceExclusive && !unlocked && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-500/30 text-violet-300 font-sans font-semibold shrink-0">
                                    ÖZ
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono truncate">
                                {b.totalWaves > 0 ? `${b.totalWaves} Dalga` : 'Sonsuz'} • {b.bossName} • x
                                {b.essenceMultiplier.toFixed(1)} Öz
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {!unlocked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-amber-300">
                                <Lock className="w-2.5 h-2.5" />
                                {b.unlockCost}
                              </span>
                            ) : selected ? (
                              <span className="block w-2.5 h-2.5 rounded-full bg-[#F59E0B] shadow-[0_0_8px_#F59E0B]" />
                            ) : null}
                          </div>
                        </div>

                        {selected && !unlocked && (
                          <button
                            type="button"
                            disabled={save.essence < b.unlockCost}
                            onClick={(e) => {
                              e.stopPropagation();
                              coreAudio.playUiClick(780);
                              onUnlockBiome(b.id);
                            }}
                            className="mt-2.5 w-full py-1.5 rounded-lg bg-[#F59E0B] hover:bg-amber-400 disabled:bg-white/[0.06] disabled:text-slate-500 text-[#0B0E17] font-bold text-xs transition cursor-pointer disabled:cursor-not-allowed"
                          >
                            Haritayı Aç ({b.unlockCost} Öz)
                          </button>
                        )}
                        {selected && b.id === 'endless' && save.bestEndlessWave > 0 && (
                          <div className="mt-1.5 text-[10px] font-mono text-sky-300">
                            Rekor: Dalga {save.bestEndlessWave} • {formatTime(save.bestEndlessSeconds)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Difficulty Segmented Bar + Launch Button */}
              <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                <div className="grid grid-cols-3 rounded-xl bg-[#0E1320] border border-white/[0.08] p-1 gap-1">
                  {DIFFICULTIES.map((d) => {
                    const active = selectedDifficulty === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          coreAudio.playUiClick(620);
                          onSelectDifficulty(d.id);
                        }}
                        className={`py-2 px-2 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          active
                            ? 'bg-white/[0.07] text-[#F59E0B] border border-amber-500/30'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {d.name.toUpperCase()}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={!heroUnlocked || !biomeUnlocked}
                  onClick={() => {
                    coreAudio.ensureContext();
                    coreAudio.playUiClick(820);
                    onStartRun();
                  }}
                  className="w-full py-3.5 rounded-xl bg-[#F59E0B] hover:bg-amber-400 disabled:bg-white/[0.07] disabled:text-slate-500 text-[#0B0E17] font-display font-extrabold text-sm tracking-wider flex items-center justify-center gap-2 transition cursor-pointer disabled:cursor-not-allowed shadow-[0_8px_24px_-8px_rgba(245,158,11,0.5)]"
                >
                  {!heroUnlocked
                    ? 'ÖNCE KAHRAMANI AÇ'
                    : !biomeUnlocked
                      ? 'ÖNCE HARİTAYI AÇ'
                      : 'SAVAŞA GİR'}
                  {heroUnlocked && biomeUnlocked && <ArrowRight className="w-4 h-4" />}
                </button>
              </div>
            </section>
          </div>
        )}

        {/* TAB: GÜNEŞ OCAĞI (Flat Nocturnal Slate Skill Tree) */}
        {tab === 'forge' && (
          <div className="max-w-[1280px] mx-auto space-y-6">
            {(['meta', 'combat'] as const).map((cat) => (
              <div key={cat}>
                <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400 mb-3">
                  {cat === 'meta' ? 'Kader & Kart Şansı Yükseltmeleri' : 'Kalıcı Savaş Güçlendirmeleri'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {SKILL_TREE.filter((n) => n.category === cat).map((node) => {
                    const rank = save.skillRanks[node.id] ?? 0;
                    const maxed = rank >= node.maxRank;
                    const cost = getSkillUpgradeCost(node, rank);
                    const canAfford = !maxed && save.essence >= cost;

                    return (
                      <div
                        key={node.id}
                        className={`rounded-xl p-4 border flex flex-col justify-between transition ${
                          maxed
                            ? 'bg-amber-500/[0.07] border-amber-500/40'
                            : 'bg-[#121726] border-white/[0.08] hover:border-white/[0.16]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-display font-bold text-sm text-white">
                              {node.name}
                            </span>
                            <span className="font-mono text-xs text-amber-300">
                              {rank}/{node.maxRank}
                            </span>
                          </div>
                          <div className="flex gap-1 mb-3">
                            {Array.from({ length: node.maxRank }).map((_, idx) => (
                              <div
                                key={idx}
                                className={`h-1 flex-1 rounded-full ${
                                  idx < rank ? 'bg-[#F59E0B]' : 'bg-white/[0.08]'
                                }`}
                              />
                            ))}
                          </div>
                          <p className="text-xs text-slate-400 leading-relaxed">{node.description}</p>
                          <div className="mt-2.5 text-xs font-medium text-amber-300 flex items-center gap-1.5">
                            {node.id === 'armor' || node.id === 'vitality' ? (
                              <Shield className="w-3.5 h-3.5" />
                            ) : node.id === 'luck' || node.id === 'reroll' ? (
                              <Dices className="w-3.5 h-3.5" />
                            ) : (
                              <Zap className="w-3.5 h-3.5" />
                            )}
                            {node.effectPerRank}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => {
                            coreAudio.playUiClick(760);
                            onUpgradeSkill(node.id);
                          }}
                          className={`mt-4 w-full py-2 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed ${
                            maxed
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : canAfford
                                ? 'bg-[#F59E0B] hover:bg-amber-400 text-[#0B0E17] font-bold'
                                : 'bg-white/[0.04] text-slate-500 border border-white/[0.06]'
                          }`}
                        >
                          {maxed ? 'MAKSİMUM' : `Yükselt (${cost} Öz)`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB: BÜYÜ MAHZENİ (Arcane Vault & Rarity Odds) */}
        {tab === 'spells' && (
          <div className="max-w-[1280px] mx-auto space-y-6">
            <div className="rounded-xl bg-[#121726] border border-white/[0.08] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-sm font-display font-bold text-white">
                  <Dices className="w-4 h-4 text-amber-400" />
                  Canlı Kart Nadirlik Şansları
                </div>
                <span className="text-xs text-slate-400">
                  Epik kartlar Sv.3+, İlahi kartlar Sv.6+ veya Dalga 3+ sonrası açılır.
                </span>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {(['common', 'rare', 'epic', 'legendary', 'divine'] as const).map((r) => {
                  const meta = RARITY_META[r];
                  const pct = (rawWeights[r] / sumWeights) * 100;
                  return (
                    <div
                      key={r}
                      className="rounded-lg p-2.5 bg-[#0E1320] border border-white/[0.07] text-center"
                    >
                      <div className="text-[10px] font-bold tracking-wider" style={{ color: meta.color }}>
                        {meta.label}
                      </div>
                      <div className="font-mono text-sm font-bold text-white mt-0.5">
                        %{pct.toFixed(1)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400 mb-3">
                Güneş Özüyle Açılan Kadim Büyüler
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {Object.values(SPELLS)
                  .filter((s) => s.unlockCost > 0)
                  .map((sp) => {
                    const unlocked = save.unlockedSpells.includes(sp.id);
                    const canAfford = save.essence >= sp.unlockCost;
                    return (
                      <div
                        key={sp.id}
                        className={`rounded-xl p-4 border flex flex-col justify-between ${
                          unlocked
                            ? 'bg-violet-500/[0.08] border-violet-500/40'
                            : 'bg-[#121726] border-white/[0.08]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/30 text-violet-300 font-semibold">
                              EPİK BÜYÜ
                            </span>
                            {unlocked && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                          </div>
                          <h4 className="font-display text-base font-bold text-white">{sp.name}</h4>
                          <p className="text-xs text-slate-400 mt-1">{sp.shortSummary}</p>
                          <div className="mt-3 text-[11px] text-amber-300/90">
                            Evrim: <strong>{sp.evolvedName}</strong> ({PASSIVES[sp.requiredPassive].name})
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={unlocked || !canAfford}
                          onClick={() => {
                            coreAudio.playUiClick(820);
                            onUnlockSpell(sp.id);
                          }}
                          className={`mt-4 w-full py-2 rounded-lg text-xs font-bold transition cursor-pointer disabled:cursor-not-allowed ${
                            unlocked
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : canAfford
                                ? 'bg-[#F59E0B] hover:bg-amber-400 text-[#0B0E17]'
                                : 'bg-white/[0.04] text-slate-500 border border-white/[0.06]'
                          }`}
                        >
                          {unlocked ? 'AÇILDI' : `Aç (${sp.unlockCost} Öz)`}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400 mb-3">
                Temel Büyüler & Evrim Eşleri
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {Object.values(SPELLS)
                  .filter((s) => s.unlockCost === 0)
                  .map((sp) => (
                    <div
                      key={sp.id}
                      className="rounded-xl p-3.5 bg-[#121726] border border-white/[0.08]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold text-white">{sp.name}</span>
                        <span
                          className="text-[10px] font-semibold"
                          style={{ color: RARITY_META[sp.baseRarity].color }}
                        >
                          {RARITY_META[sp.baseRarity].label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{sp.shortSummary}</p>
                      <div className="text-[11px] text-amber-300/85 mt-2">
                        + {PASSIVES[sp.requiredPassive].name} → <strong>{sp.evolvedName}</strong>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB: MULTIPLAYER */}
        {tab === 'multiplayer' && (
          <div className="max-w-[1280px] mx-auto">
            <MultiplayerView save={save} onAwardEssence={onAwardMultiplayerEssence} />
          </div>
        )}

        {/* TAB: ACHIEVEMENTS */}
        {tab === 'achievements' && (
          <div className="max-w-[1100px] mx-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                SOLARIS Başarımları ({save.unlockedAchievements.length}/{ACHIEVEMENTS.length})
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {ACHIEVEMENTS.map((ach) => {
                const unlocked = save.unlockedAchievements.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`rounded-xl p-4 border flex items-center justify-between gap-4 ${
                      unlocked
                        ? 'bg-violet-500/[0.08] border-violet-500/35'
                        : 'bg-[#121726] border-white/[0.07] opacity-70'
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                          unlocked
                            ? 'bg-amber-500/15 border border-amber-500/35 text-amber-400'
                            : 'bg-white/[0.04] border border-white/[0.06] text-slate-500'
                        }`}
                      >
                        <Trophy className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-display font-bold text-sm text-white flex items-center gap-1.5">
                          {ach.name}
                          {unlocked && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">{ach.description}</p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-amber-300 shrink-0">
                      +{ach.rewardEssence} Öz
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
