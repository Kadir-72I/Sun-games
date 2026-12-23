import { useEffect, useState } from 'react';
import {
  Flame,
  Swords,
  Trophy,
  Lock,
  CheckCircle2,
  Sparkles,
  Play,
  Shield,
  Zap,
  Compass,
  Crown,
  BookOpen,
  Dices,
  Users,
} from 'lucide-react';
import { coreAudio } from '../../../engine/audio';
import { formatTime } from '../../../engine/math';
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
import { MultiplayerView } from './MultiplayerView';
import type {
  BiomeId,
  DifficultyId,
  HeroId,
  SkillNodeId,
  SolarisSaveData,
  SpellId,
} from '../types';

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
  const [tab, setTab] = useState<'play' | 'multiplayer' | 'spells' | 'forge' | 'achievements'>(() => {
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

  const activeHero = HEROES.find((h) => h.id === selectedHero) ?? HEROES[0];
  const activeBiome = BIOMES.find((b) => b.id === selectedBiome) ?? BIOMES[0];
  const activeDiff = DIFFICULTIES.find((d) => d.id === selectedDifficulty) ?? DIFFICULTIES[0];

  const heroUnlocked = save.unlockedHeroes.includes(activeHero.id);
  const biomeUnlocked = save.unlockedBiomes.includes(activeBiome.id);

  // Live effective rarity chances based on current Güneş Ocağı Luck + Difficulty
  const luckMult = 1 + (save.skillRanks.luck ?? 0) * 0.22 + activeDiff.rarityBonus;
  const rawWeights = {
    common: Math.max(22, RARITY_META.common.baseWeight / Math.sqrt(luckMult)),
    rare: RARITY_META.rare.baseWeight * (1 + (luckMult - 1) * 0.35),
    epic: RARITY_META.epic.baseWeight * (1 + (luckMult - 1) * 0.75),
    legendary: RARITY_META.legendary.baseWeight * (1 + (luckMult - 1) * 1.15),
    divine: RARITY_META.divine.baseWeight * (1 + (luckMult - 1) * 1.55),
  };
  const sumWeights = Object.values(rawWeights).reduce((a, b) => a + b, 0);

  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-[#08060f]/95 overflow-y-auto">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[780px] h-[360px] rounded-full bg-amber-500/12 blur-[120px]" />
        <div className="absolute bottom-0 right-10 w-[520px] h-[320px] rounded-full bg-purple-700/10 blur-[120px]" />
      </div>

      {/* Top Header */}
      <div className="relative z-10 max-w-6xl w-full mx-auto px-6 pt-5 pb-4 flex flex-wrap items-center justify-between gap-4 border-b border-amber-500/15">
        <div>
          <div className="text-[11px] uppercase tracking-[0.25em] text-amber-400/80 font-semibold">
            Güneş Sığınağı • v1.3
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide bg-gradient-to-r from-amber-200 via-amber-400 to-orange-400 bg-clip-text text-transparent">
            SOLARIS: TUTULMA
          </h1>
        </div>

        {/* 5 Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-white/[0.04] border border-white/10">
          {[
            { id: 'play' as const, label: 'Tek Oyunculu', icon: Swords },
            { id: 'multiplayer' as const, label: 'Çok Oyunculu', icon: Users },
            { id: 'spells' as const, label: 'Kadim Büyüler', icon: BookOpen },
            { id: 'forge' as const, label: 'Güneş Ocağı', icon: Flame },
            {
              id: 'achievements' as const,
              label: `Başarımlar (${save.unlockedAchievements.length}/${ACHIEVEMENTS.length})`,
              icon: Trophy,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  coreAudio.playUiClick(620);
                  setTab(item.id);
                }}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 shadow-md shadow-amber-500/25'
                    : 'text-amber-100/70 hover:text-amber-100 hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Essence Counter */}
        <div className="flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-amber-500/12 border border-amber-400/35">
          <Sparkles className="w-5 h-5 text-amber-400" />
          <div>
            <div className="text-[10px] uppercase tracking-wider text-amber-200/60 leading-none">
              Güneş Özü
            </div>
            <div className="font-mono-num text-lg font-extrabold text-amber-300 leading-tight">
              {save.essence}
            </div>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="relative z-10 max-w-6xl w-full mx-auto px-6 py-5 flex-1">
        {tab === 'play' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* LEFT: 6 Heroes + Starting Spell + Hero Detail */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-amber-100 flex items-center gap-2">
                  <Crown className="w-5 h-5 text-amber-400" />
                  1. Kahraman ({save.unlockedHeroes.length}/{HEROES.length} Açık)
                </h2>
                <span className="text-xs text-amber-200/55">Güneş Özü ile yeni sınıflar aç</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {HEROES.map((hero) => {
                  const unlocked = save.unlockedHeroes.includes(hero.id);
                  const selected = selectedHero === hero.id;
                  return (
                    <div
                      key={hero.id}
                      onClick={() => {
                        coreAudio.playUiClick(640);
                        onSelectHero(hero.id);
                      }}
                      className={`relative rounded-2xl p-3 border transition-all cursor-pointer ${
                        selected
                          ? 'bg-gradient-to-b from-amber-500/20 to-[#161124] border-amber-400 shadow-lg shadow-amber-500/15'
                          : 'bg-[#120e1e]/90 border-white/10 hover:border-amber-400/40'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center border"
                          style={{
                            background: `radial-gradient(circle, ${hero.color}38, transparent)`,
                            borderColor: `${hero.color}70`,
                          }}
                        >
                          <div
                            className="w-4 h-4 rounded-full"
                            style={{ backgroundColor: hero.color, boxShadow: `0 0 12px ${hero.color}` }}
                          />
                        </div>
                        {!unlocked && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/55 border border-amber-400/35 text-[10px] font-mono-num text-amber-300">
                            <Lock className="w-3 h-3" /> {hero.unlockCost}
                          </span>
                        )}
                      </div>
                      <div className="font-display text-sm font-bold text-white leading-tight">
                        {hero.name}
                      </div>
                      <div className="text-[11px] font-semibold" style={{ color: hero.color }}>
                        {hero.title}
                      </div>
                      <div className="text-[10px] text-amber-100/50 mt-0.5 truncate">{hero.role}</div>
                    </div>
                  );
                })}
              </div>

              {/* Selected Hero Compact Card */}
              <div className="rounded-2xl bg-[#120e1e]/95 border border-amber-500/20 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-white">
                      {activeHero.name}{' '}
                      <span className="text-xs font-normal text-amber-300">
                        — {activeHero.title}
                      </span>
                    </h3>
                    <p className="text-xs text-amber-100/70 mt-0.5">{activeHero.summary}</p>
                  </div>

                  {!heroUnlocked && (
                    <button
                      type="button"
                      disabled={save.essence < activeHero.unlockCost}
                      onClick={() => {
                        coreAudio.playUiClick(780);
                        onUnlockHero(activeHero.id);
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-white/40 text-stone-950 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Kahramanı Aç ({activeHero.unlockCost} Öz)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/8">
                    <div className="text-[10px] uppercase tracking-wider text-amber-300/80 font-bold">
                      Sol Tık • {activeHero.primaryName}
                    </div>
                    <div className="text-amber-100/75 mt-0.5">{activeHero.primaryShort}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/8">
                    <div className="text-[10px] uppercase tracking-wider text-orange-300/90 font-bold">
                      Sağ Tık / E • {activeHero.activeName}
                    </div>
                    <div className="text-amber-100/75 mt-0.5">{activeHero.activeShort}</div>
                  </div>
                </div>

                {/* Starting Spell Picker */}
                <div className="pt-2 border-t border-white/8 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-amber-200/80">Başlangıç Büyüsü:</span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        coreAudio.playUiClick(600);
                        onSelectStartingSpell('hero_default');
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                        save.selectedStartingSpell === 'hero_default'
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-white/5 border-white/10 text-amber-100/65 hover:border-amber-400/40'
                      }`}
                    >
                      Varsayılan ({SPELLS[activeHero.defaultSpell].name})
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
                            coreAudio.playUiClick(640);
                            onSelectStartingSpell(sid);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-white/5 border-white/10 text-amber-100/65 hover:border-amber-400/40'
                          }`}
                        >
                          {sp.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT: Difficulty + 6 Biomes + Launch */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                {/* Difficulty Picker */}
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-200/70 mb-2">
                    2. Zorluk Modu
                  </div>
                  <div className="grid grid-cols-3 gap-2">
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
                          className={`p-2.5 rounded-xl border text-center transition cursor-pointer ${
                            active
                              ? 'bg-white/10 border-amber-400 shadow-md'
                              : 'bg-[#120e1e]/85 border-white/10 hover:border-white/25'
                          }`}
                        >
                          <div className="font-display text-xs font-extrabold" style={{ color: d.color }}>
                            {d.name}
                          </div>
                          <div className="font-mono-num text-[10px] text-amber-200/75 mt-0.5">
                            x{d.essenceMult.toFixed(2).replace(/\.00$/, '.0')} Öz
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[11px] text-amber-100/55 mt-1.5">{activeDiff.tagline}</div>
                </div>

                {/* Biomes */}
                <div>
                  <h2 className="font-display text-base font-bold text-amber-100 flex items-center gap-2 mb-2">
                    <Compass className="w-4 h-4 text-amber-400" />
                    3. Biyom & Özel Haritalar
                  </h2>

                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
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
                          className={`rounded-2xl p-3 border transition cursor-pointer ${
                            selected
                              ? 'bg-gradient-to-r from-amber-500/18 to-[#161124] border-amber-400'
                              : 'bg-[#120e1e]/85 border-white/10 hover:border-amber-400/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor: b.palette.accent,
                                  boxShadow: `0 0 8px ${b.palette.accent}`,
                                }}
                              />
                              <div>
                                <div className="font-display text-sm font-bold text-white flex items-center gap-1.5 flex-wrap">
                                  {b.name}
                                  {b.essenceExclusive && (
                                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 font-sans font-bold">
                                      ÖZ ÖZEL
                                    </span>
                                  )}
                                  {cleared && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                  )}
                                </div>
                                <div className="text-[10px] text-amber-200/60">
                                  {b.sizeLabel} • {b.totalWaves > 0 ? `${b.totalWaves} Dalga` : 'Sonsuz'} • {b.bossName}
                                </div>
                              </div>
                            </div>

                            {!unlocked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/50 border border-amber-400/35 text-[11px] font-mono-num text-amber-300 shrink-0">
                                <Lock className="w-3 h-3" /> {b.unlockCost}
                              </span>
                            ) : (
                              <span className="text-[11px] px-2 py-0.5 rounded-md bg-white/5 text-amber-300 font-bold shrink-0">
                                x{b.essenceMultiplier.toFixed(1)}
                              </span>
                            )}
                          </div>

                          {selected && (
                            <div className="mt-2 pt-2 border-t border-white/10 text-xs text-amber-100/70 space-y-2">
                              <p>{b.description}</p>
                              {b.id === 'endless' && save.bestEndlessWave > 0 && (
                                <div className="text-sky-300 font-mono-num text-[11px]">
                                  En İyi: Dalga {save.bestEndlessWave} • {formatTime(save.bestEndlessSeconds)}
                                </div>
                              )}
                              {!unlocked && (
                                <button
                                  type="button"
                                  disabled={save.essence < b.unlockCost}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    coreAudio.playUiClick(780);
                                    onUnlockBiome(b.id);
                                  }}
                                  className="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-white/40 text-stone-950 font-bold text-xs transition cursor-pointer disabled:cursor-not-allowed"
                                >
                                  {b.essenceExclusive
                                    ? `Güneş Özüyle Aç (${b.unlockCost} Öz)`
                                    : `Erken Aç (${b.unlockCost} Öz) — veya önceki bölümü bitir`}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Start Button */}
              <div>
                <button
                  type="button"
                  disabled={!heroUnlocked || !biomeUnlocked}
                  onClick={() => {
                    coreAudio.ensureContext();
                    coreAudio.playUiClick(820);
                    onStartRun();
                  }}
                  className="shimmer-hover relative overflow-hidden w-full py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 hover:from-amber-300 hover:to-orange-400 disabled:from-stone-700 disabled:to-stone-800 disabled:text-stone-400 text-stone-950 font-display font-extrabold text-lg tracking-wider shadow-xl shadow-amber-500/25 flex items-center justify-center gap-3 transition cursor-pointer disabled:cursor-not-allowed"
                >
                  <Play className="w-5 h-5 fill-current" />
                  {!heroUnlocked
                    ? 'ÖNCE KAHRAMANI AÇ'
                    : !biomeUnlocked
                      ? 'ÖNCE HARİTAYI AÇ'
                      : 'SAVAŞA GİR'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB: MULTIPLAYER */}
        {tab === 'multiplayer' && (
          <MultiplayerView save={save} onAwardEssence={onAwardMultiplayerEssence} />
        )}

        {/* TAB 2: KADİM BÜYÜLER (Essence-Exclusive Spells & 5-Tier Rarity Odds) */}
        {tab === 'spells' && (
          <div className="space-y-5">
            {/* Live Rarity Drop Odds Banner */}
            <div className="rounded-2xl bg-[#130f20] border border-amber-500/25 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Dices className="w-5 h-5 text-amber-400" />
                  <h2 className="font-display text-base font-bold text-amber-100">
                    Canlı Kart Nadirlik Şansları
                  </h2>
                </div>
                <span className="text-xs text-amber-200/65">
                  Güneş Ocağı’ndaki <strong>Kader Şansı</strong> ve yüksek zorluklar bu oranları artırır!
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {(['common', 'rare', 'epic', 'legendary', 'divine'] as const).map((r) => {
                  const meta = RARITY_META[r];
                  const pct = (rawWeights[r] / sumWeights) * 100;
                  return (
                    <div
                      key={r}
                      className="rounded-xl p-2.5 bg-black/40 border border-white/10 text-center"
                    >
                      <div className="text-[10px] font-extrabold tracking-wider" style={{ color: meta.color }}>
                        {meta.label}
                      </div>
                      <div className="font-mono-num text-sm font-extrabold text-white mt-0.5">
                        %{pct.toFixed(1)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Essence-Exclusive Arcane Spells */}
            <div>
              <h3 className="font-display text-lg font-bold text-amber-100 mb-3">
                Sadece Güneş Özüyle Açılan Kadim Büyüler
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {Object.values(SPELLS)
                  .filter((s) => s.unlockCost > 0)
                  .map((sp) => {
                    const unlocked = save.unlockedSpells.includes(sp.id);
                    const canAfford = save.essence >= sp.unlockCost;
                    return (
                      <div
                        key={sp.id}
                        className={`rounded-2xl p-4 border flex flex-col justify-between ${
                          unlocked
                            ? 'bg-purple-500/12 border-purple-400/50'
                            : 'bg-[#120e1e]/95 border-white/10'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] px-2 py-0.5 rounded bg-purple-500/25 border border-purple-400/45 text-purple-200 font-bold">
                              EPİK BÜYÜ
                            </span>
                            {unlocked && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                          </div>
                          <h4 className="font-display text-lg font-bold text-white">{sp.name}</h4>
                          <p className="text-xs text-amber-100/75 mt-1">{sp.shortSummary}</p>
                          <div className="flex flex-wrap gap-1 mt-2.5">
                            {sp.levelTags[0].map((t) => (
                              <span
                                key={t}
                                className="text-[10px] px-2 py-0.5 rounded bg-black/40 border border-white/10 text-amber-200"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                          <div className="mt-3 text-[11px] text-amber-300/85">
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
                          className={`mt-4 w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed ${
                            unlocked
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                              : canAfford
                                ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-stone-950 hover:from-amber-300'
                                : 'bg-white/5 text-white/35 border border-white/10'
                          }`}
                        >
                          {unlocked ? (
                            'AÇILDI (Havuzda & Başlangıçta)'
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              Aç ({sp.unlockCost} Güneş Özü)
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Base Spells Reference */}
            <div>
              <h3 className="font-display text-base font-bold text-amber-200/80 mb-2.5">
                Temel Büyüler & Evrim Eşleri
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {Object.values(SPELLS)
                  .filter((s) => s.unlockCost === 0)
                  .map((sp) => (
                    <div
                      key={sp.id}
                      className="rounded-xl p-3.5 bg-white/[0.03] border border-white/10 flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold text-white">{sp.name}</span>
                        <span
                          className="text-[10px] font-bold"
                          style={{ color: RARITY_META[sp.baseRarity].color }}
                        >
                          {RARITY_META[sp.baseRarity].label}
                        </span>
                      </div>
                      <p className="text-xs text-amber-100/65 mt-1">{sp.shortSummary}</p>
                      <div className="text-[11px] text-amber-300/85 mt-2">
                        + {PASSIVES[sp.requiredPassive].name} → <strong>{sp.evolvedName}</strong>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: GÜNEŞ OCAĞI (10-Node Skill Tree with Luck & Reroll) */}
        {tab === 'forge' && (
          <div className="space-y-5">
            {(['meta', 'combat'] as const).map((cat) => (
              <div key={cat}>
                <h2 className="font-display text-lg font-bold text-amber-100 mb-3">
                  {cat === 'meta'
                    ? 'Kader, Kart Şansı & Meta Yükseltmeleri'
                    : 'Kalıcı Savaş Güçlendirmeleri'}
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
                        className={`rounded-2xl p-4 border flex flex-col justify-between ${
                          maxed
                            ? 'bg-amber-500/12 border-amber-400/50'
                            : 'bg-[#120e1e]/95 border-white/10 hover:border-amber-400/35'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-display font-bold text-sm text-white">
                              {node.name}
                            </span>
                            <span className="font-mono-num text-xs px-2 py-0.5 rounded bg-black/40 text-amber-300">
                              {rank}/{node.maxRank}
                            </span>
                          </div>
                          <div className="flex gap-1 mb-2.5">
                            {Array.from({ length: node.maxRank }).map((_, idx) => (
                              <div
                                key={idx}
                                className={`h-1.5 flex-1 rounded-full ${
                                  idx < rank ? 'bg-amber-400' : 'bg-white/10'
                                }`}
                              />
                            ))}
                          </div>
                          <p className="text-xs text-amber-100/65 leading-relaxed">
                            {node.description}
                          </p>
                          <div className="mt-2 text-xs font-semibold text-amber-300 flex items-center gap-1.5">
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
                          className={`mt-3.5 w-full py-2 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed ${
                            maxed
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                              : canAfford
                                ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-stone-950 hover:from-amber-300'
                                : 'bg-white/5 text-amber-100/35 border border-white/10'
                          }`}
                        >
                          {maxed ? (
                            'MAKSİMUM'
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              Yükselt ({cost} Öz)
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 4: ACHIEVEMENTS */}
        {tab === 'achievements' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {ACHIEVEMENTS.map((ach) => {
              const unlocked = save.unlockedAchievements.includes(ach.id);
              return (
                <div
                  key={ach.id}
                  className={`rounded-2xl p-4 border flex items-center justify-between gap-4 ${
                    unlocked
                      ? 'bg-amber-500/12 border-amber-400/45'
                      : 'bg-[#120e1e]/85 border-white/10 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        unlocked
                          ? 'bg-amber-400 text-stone-950 shadow-lg shadow-amber-500/30'
                          : 'bg-white/5 text-amber-200/35'
                      }`}
                    >
                      <Trophy className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-display font-bold text-sm text-white flex items-center gap-2">
                        {ach.name}
                        {unlocked && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                      </div>
                      <p className="text-xs text-amber-100/65 mt-0.5">{ach.description}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono-num text-xs font-bold text-amber-300">
                      +{ach.rewardEssence} Öz
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
