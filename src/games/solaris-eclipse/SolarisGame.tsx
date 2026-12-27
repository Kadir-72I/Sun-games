import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Home } from 'lucide-react';
import { coreAudio } from '../../engine/audio';
import { getRecommended2dDpr } from '../../engine/gpuPerf';
import type { GameComponentProps } from '../../engine/types';
import { solarisAudio } from './audio';
import { BIOMES, getSkillUpgradeCost, HEROES, SKILL_TREE, SPELLS } from './data';
import { clearFloorTextureCache } from './floorTextures';
import { renderSolaris } from './renderer';
import { loadSolarisSave, saveSolarisSave } from './save';
import { SolarisSimulation } from './simulation';
import type {
  BiomeId,
  DifficultyId,
  HeroId,
  HudSnapshot,
  RunSummary,
  SkillNodeId,
  SolarisSaveData,
  SpellId,
  UpgradeChoice,
} from './types';
import { GameHud } from './components/GameHud';
import { HubOverlay } from './components/HubOverlay';
import { LevelUpModal } from './components/LevelUpModal';
import { RunEndModal } from './components/RunEndModal';

export function SolarisGame(_props: GameComponentProps) {
  const [save, setSave] = useState<SolarisSaveData>(() => loadSolarisSave());
  const [selectedHero, setSelectedHero] = useState<HeroId>(() => loadSolarisSave().lastHero);
  const [selectedBiome, setSelectedBiome] = useState<BiomeId>(() => loadSolarisSave().lastBiome);
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyId>(
    () => loadSolarisSave().lastDifficulty,
  );

  const [mode, setMode] = useState<'hub' | 'playing'>('hub');
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [levelChoices, setLevelChoices] = useState<UpgradeChoice[] | null>(null);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<SolarisSimulation | null>(null);
  const rafRef = useRef<number>(0);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const levelChoicesRef = useRef<UpgradeChoice[] | null>(null);
  const runSummaryRef = useRef<RunSummary | null>(null);

  levelChoicesRef.current = levelChoices;
  runSummaryRef.current = runSummary;

  const updateAndPersistSave = useCallback((updater: (prev: SolarisSaveData) => SolarisSaveData) => {
    setSave((prev) => {
      const next = updater(prev);
      saveSolarisSave(next);
      return next;
    });
  }, []);

  const handleHudPause = useCallback(() => {
    if (levelChoicesRef.current || runSummaryRef.current) return;
    coreAudio.playUiClick(540);
    setPaused((p) => {
      const next = !p;
      if (simRef.current) simRef.current.paused = next;
      return next;
    });
  }, []);

  useEffect(() => {
    solarisAudio.setMusicMode('menu');
    const onSaveSync = () => setSave(loadSolarisSave());
    window.addEventListener('sun-games-save-updated', onSaveSync);
    return () => {
      window.removeEventListener('sun-games-save-updated', onSaveSync);
      solarisAudio.stopAll();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      simRef.current?.input.detach();
      clearFloorTextureCache();
    };
  }, []);

  const handleUnlockHero = (id: HeroId) => {
    const hero = HEROES.find((h) => h.id === id);
    if (!hero) return;
    updateAndPersistSave((prev) => {
      if (prev.unlockedHeroes.includes(id) || prev.essence < hero.unlockCost) return prev;
      const unlockedHeroes = [...prev.unlockedHeroes, id];
      const unlockedAchievements = [...prev.unlockedAchievements];
      let bonus = 0;
      if (unlockedHeroes.length >= HEROES.length && !unlockedAchievements.includes('all_heroes')) {
        unlockedAchievements.push('all_heroes');
        bonus = 50;
      }
      return {
        ...prev,
        essence: prev.essence - hero.unlockCost + bonus,
        totalEssenceEarned: prev.totalEssenceEarned + bonus,
        unlockedHeroes,
        unlockedAchievements,
      };
    });
  };

  const handleUnlockBiome = (id: BiomeId) => {
    const biome = BIOMES.find((b) => b.id === id);
    if (!biome) return;
    updateAndPersistSave((prev) => {
      if (prev.unlockedBiomes.includes(id) || prev.essence < biome.unlockCost) return prev;
      return {
        ...prev,
        essence: prev.essence - biome.unlockCost,
        unlockedBiomes: [...prev.unlockedBiomes, id],
      };
    });
  };

  const handleUnlockSpell = (id: SpellId) => {
    const sp = SPELLS[id];
    if (!sp) return;
    updateAndPersistSave((prev) => {
      if (prev.unlockedSpells.includes(id) || prev.essence < sp.unlockCost) return prev;
      return {
        ...prev,
        essence: prev.essence - sp.unlockCost,
        unlockedSpells: [...prev.unlockedSpells, id],
      };
    });
  };

  const handleSelectStartingSpell = (id: SpellId | 'hero_default') => {
    updateAndPersistSave((prev) => ({ ...prev, selectedStartingSpell: id }));
  };

  const handleUpgradeSkill = (id: SkillNodeId) => {
    const node = SKILL_TREE.find((s) => s.id === id);
    if (!node) return;
    updateAndPersistSave((prev) => {
      const cur = prev.skillRanks[id] ?? 0;
      if (cur >= node.maxRank) return prev;
      const cost = getSkillUpgradeCost(node, cur);
      if (prev.essence < cost) return prev;
      return {
        ...prev,
        essence: prev.essence - cost,
        skillRanks: {
          ...prev.skillRanks,
          [id]: cur + 1,
        },
      };
    });
  };

  const handleAwardMultiplayerEssence = (amount: number) => {
    if (amount <= 0) return;
    updateAndPersistSave((prev) => ({
      ...prev,
      essence: prev.essence + amount,
      totalEssenceEarned: prev.totalEssenceEarned + amount,
    }));
  };

  const startRun = useCallback(
    (heroId: HeroId, biomeId: BiomeId, difficultyId: DifficultyId) => {
      const latestSave = loadSolarisSave();
      latestSave.lastHero = heroId;
      latestSave.lastBiome = biomeId;
      latestSave.lastDifficulty = difficultyId;
      saveSolarisSave(latestSave);
      setSave(latestSave);

      setPaused(false);
      setLevelChoices(null);
      setRunSummary(null);
      setMode('playing');

      let mountAttempts = 0;
      const tryMountCanvas = () => {
        const canvas = canvasRef.current;
        if (!canvas) {
          if (++mountAttempts < 24) {
            rafRef.current = requestAnimationFrame(tryMountCanvas);
          }
          return;
        }

        simRef.current?.input.detach();

        const sim = new SolarisSimulation(heroId, biomeId, difficultyId, latestSave, {
          onHudUpdate: (snapshot) => setHud(snapshot),
          onLevelUpChoices: (choices) => setLevelChoices(choices),
          onPauseToggle: () => {
            setLevelChoices((curChoices) => {
              if (curChoices) return curChoices;
              setPaused((p) => {
                const next = !p;
                if (simRef.current) simRef.current.paused = next;
                return next;
              });
              return curChoices;
            });
          },
          onRunEnd: (summary) => {
            setLevelChoices(null);
            setPaused(false);
            setRunSummary(summary);
            updateAndPersistSave((prev) => {
              const clearedBiomes =
                summary.victory && !prev.clearedBiomes.includes(summary.biomeId)
                  ? [...prev.clearedBiomes, summary.biomeId]
                  : prev.clearedBiomes;
              const unlockedBiomes =
                summary.newlyUnlockedBiome &&
                !prev.unlockedBiomes.includes(summary.newlyUnlockedBiome)
                  ? [...prev.unlockedBiomes, summary.newlyUnlockedBiome]
                  : prev.unlockedBiomes;
              const unlockedAchievements = Array.from(
                new Set([
                  ...prev.unlockedAchievements,
                  ...summary.newAchievements.map((a) => a.id),
                ]),
              );
              return {
                ...prev,
                essence: prev.essence + summary.essenceEarned,
                totalEssenceEarned: prev.totalEssenceEarned + summary.essenceEarned,
                totalKills: prev.totalKills + summary.kills,
                totalRuns: prev.totalRuns + 1,
                totalPlayTimeSeconds: prev.totalPlayTimeSeconds + Math.round(summary.elapsed),
                bestKillsInRun: Math.max(prev.bestKillsInRun, summary.kills),
                bestEndlessWave:
                  summary.biomeId === 'endless'
                    ? Math.max(prev.bestEndlessWave ?? 0, summary.waveReached)
                    : (prev.bestEndlessWave ?? 0),
                bestEndlessSeconds:
                  summary.biomeId === 'endless'
                    ? Math.max(prev.bestEndlessSeconds, Math.round(summary.elapsed))
                    : prev.bestEndlessSeconds,
                highestLevelReached: Math.max(prev.highestLevelReached, summary.level),
                clearedBiomes,
                unlockedBiomes,
                unlockedAchievements,
              };
            });
          },
        });

        sim.input.attach(canvas);
        simRef.current = sim;

        // Track canvas dimensions via ResizeObserver (zero per-frame getBoundingClientRect!)
        let viewW = canvas.clientWidth || window.innerWidth || 1280;
        let viewH = canvas.clientHeight || window.innerHeight || 720;
        let currentDpr = getRecommended2dDpr();

        const syncCanvasSize = (w: number, h: number) => {
          viewW = Math.max(320, w);
          viewH = Math.max(240, h);
          currentDpr = getRecommended2dDpr();
          const targetW = Math.max(320, Math.floor(viewW * currentDpr));
          const targetH = Math.max(240, Math.floor(viewH * currentDpr));
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          if (simRef.current) {
            simRef.current.viewW = viewW;
            simRef.current.viewH = viewH;
          }
        };

        const initRect = canvas.getBoundingClientRect();
        syncCanvasSize(initRect.width || viewW, initRect.height || viewH);

        resizeObserverRef.current?.disconnect();
        if (typeof ResizeObserver !== 'undefined') {
          const ro = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (entry) {
              syncCanvasSize(entry.contentRect.width, entry.contentRect.height);
            }
          });
          ro.observe(canvas);
          resizeObserverRef.current = ro;
        }

        const ctx = canvas.getContext('2d');
        let lastTime = performance.now();
        const loop = (now: number) => {
          rafRef.current = requestAnimationFrame(loop);
          if (document.hidden) {
            lastTime = now;
            return;
          }
          const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
          lastTime = now;

          const curCanvas = canvasRef.current;
          const curSim = simRef.current;
          if (!curCanvas || !curSim) return;

          try {
            curSim.viewW = viewW;
            curSim.viewH = viewH;

            curSim.update(dt);

            if (ctx) {
              ctx.save();
              ctx.scale(currentDpr, currentDpr);
              renderSolaris(ctx, curSim, viewW, viewH);
              ctx.restore();
            }
          } catch (err) {
            console.error('[SOLARIS loop error]', err);
          }
        };

        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(tryMountCanvas);
    },
    [updateAndPersistSave],
  );

  const stopAndReturnToHub = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    resizeObserverRef.current?.disconnect();
    resizeObserverRef.current = null;
    simRef.current?.input.detach();
    simRef.current = null;
    solarisAudio.setMusicMode('menu');
    setPaused(false);
    setLevelChoices(null);
    setRunSummary(null);
    setHud(null);
    setSave(loadSolarisSave());
    setMode('hub');
  };

  const handleChooseUpgrade = (choice: UpgradeChoice) => {
    setLevelChoices(null);
    simRef.current?.applyUpgrade(choice);
  };

  const handleReroll = () => {
    const next = simRef.current?.rerollChoices();
    if (next) setLevelChoices(next);
  };

  return (
    <div className="relative w-full h-full bg-[#07060c] overflow-hidden">
      {mode === 'hub' && (
        <HubOverlay
          save={save}
          selectedHero={selectedHero}
          selectedBiome={selectedBiome}
          selectedDifficulty={selectedDifficulty}
          onSelectHero={setSelectedHero}
          onSelectBiome={setSelectedBiome}
          onSelectDifficulty={setSelectedDifficulty}
          onSelectStartingSpell={handleSelectStartingSpell}
          onUnlockHero={handleUnlockHero}
          onUnlockBiome={handleUnlockBiome}
          onUnlockSpell={handleUnlockSpell}
          onUpgradeSkill={handleUpgradeSkill}
          onAwardMultiplayerEssence={handleAwardMultiplayerEssence}
          onStartRun={() => startRun(selectedHero, selectedBiome, selectedDifficulty)}
        />
      )}

      {mode === 'playing' && (
        <>
          <canvas
            ref={canvasRef}
            className="block w-full h-full cursor-crosshair"
            onMouseDown={() => coreAudio.ensureContext()}
          />

          {hud && (
            <GameHud
              hud={hud}
              onPause={handleHudPause}
            />
          )}

          {levelChoices && hud && (
            <LevelUpModal
              level={hud.level}
              choices={levelChoices}
              rerollsLeft={hud.rerollsLeft}
              onChoose={handleChooseUpgrade}
              onReroll={handleReroll}
            />
          )}

          {paused && !levelChoices && !runSummary && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0B0E17]/78 backdrop-blur-md p-6">
              <div className="w-full max-w-sm rounded-2xl bg-[#121726] border border-white/[0.09] p-6 text-center shadow-2xl">
                <h2 className="font-display text-xl font-extrabold text-white tracking-wide uppercase">
                  Oyun Duraklatıldı
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Devam etmek için ESC’ye basabilirsin.
                </p>

                <div className="space-y-2.5 mt-6">
                  <button
                    type="button"
                    onClick={() => {
                      coreAudio.playUiClick(700);
                      setPaused(false);
                      if (simRef.current) simRef.current.paused = false;
                    }}
                    className="w-full py-3 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-[#0B0E17] font-display font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Devam Et
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      coreAudio.playUiClick(640);
                      startRun(selectedHero, selectedBiome, selectedDifficulty);
                    }}
                    className="w-full py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-slate-200 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 text-amber-400" />
                    Yeniden Başlat
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      coreAudio.playUiClick(520);
                      stopAndReturnToHub();
                    }}
                    className="w-full py-2.5 rounded-xl bg-white/[0.03] hover:bg-red-500/10 border border-white/[0.07] hover:border-red-500/30 text-slate-300 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Home className="w-4 h-4 text-slate-400" />
                    Lobiye Dön
                  </button>
                </div>
              </div>
            </div>
          )}

          {runSummary && (
            <RunEndModal
              summary={runSummary}
              onRetry={() => startRun(selectedHero, selectedBiome, selectedDifficulty)}
              onBackToHub={stopAndReturnToHub}
            />
          )}
        </>
      )}
    </div>
  );
}
