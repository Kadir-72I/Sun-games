import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Coins,
  Crown,
  Flame,
  FolderOpen,
  Globe2,
  Paintbrush,
  Play,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { clamp } from '../../../engine/math';
import { createNewCampaign, getNationProvinces, getNationTotalArmy } from '../engine';
import { createCustomCampaign } from '../expansionEngine';
import { renderWorldMap, screenToWorld, type MapCamera } from '../mapRenderer';
import type { ImperiumMpClient } from '../multiplayer/client';
import type {
  ImperiumChatMessage,
  ImperiumRoomInfo,
  PublicRoomListing,
} from '../multiplayer/protocol';
import {
  deleteCustomScenario,
  deleteSaveSlot,
  hydrateImperiumIdbSlots,
  loadCustomScenarios,
  loadImperiumSave,
  saveCustomScenario,
} from '../save';
import { AI_AGGRESSION_META, DIFFICULTY_META, IMPERIUM_ACHIEVEMENTS, SCENARIOS } from '../scenarios';
import type {
  AiAggression,
  CustomScenarioDef,
  DifficultyLevel,
  ImperiumGameState,
  ImperiumGlobalSave,
  ScenarioId,
} from '../types';
import { getWorldMap, hitTestProvince, MAP_H, MAP_W } from '../worldMap';
import { AchievementsModal } from './AchievementsModal';
import { MultiplayerLobby } from './MultiplayerLobby';
import { NationFlag } from './NationFlag';
import { ScenarioEditorModal } from './ScenarioEditorModal';

interface ScenarioLobbyProps {
  onStartCampaign: (
    scenarioId: ScenarioId,
    nationId: string,
    difficulty: DifficultyLevel,
    aiAggression: AiAggression,
  ) => void;
  onStartCustomCampaign?: (
    def: CustomScenarioDef,
    nationId: string,
    difficulty: DifficultyLevel,
    aiAggression: AiAggression,
  ) => void;
  onLoadSave: (state: ImperiumGameState) => void;
  mpClient: ImperiumMpClient;
  mpConnected: boolean;
  mpPlayerId: string;
  mpPingMs: number | null;
  mpRoom: ImperiumRoomInfo | null;
  mpPublicRooms: PublicRoomListing[];
  mpLocalHost: string;
  mpError: string | null;
  mpChatMessages: ImperiumChatMessage[];
  onOpenMpTab: () => void;
  onStartMpCampaign: (state: ImperiumGameState) => void;
}

export const ScenarioLobby: React.FC<ScenarioLobbyProps> = ({
  onStartCampaign,
  onStartCustomCampaign,
  onLoadSave,
  mpClient,
  mpConnected,
  mpPlayerId,
  mpPingMs,
  mpRoom,
  mpPublicRooms,
  mpLocalHost,
  mpError,
  mpChatMessages,
  onOpenMpTab,
  onStartMpCampaign,
}) => {
  const [tab, setTab] = useState<'new' | 'mp' | 'saves'>(() => {
    if (mpRoom) return 'mp';
    try {
      const raw = sessionStorage.getItem('sun_games_pending_mp_invite_v1');
      if (raw && JSON.parse(raw)?.gameId === 'imperium-ages') return 'mp';
    } catch {
      // ignore
    }
    return 'new';
  });
  const [scenarioId, setScenarioId] = useState<ScenarioId>('1444');
  const [selectedCustomDef, setSelectedCustomDef] = useState<CustomScenarioDef | null>(null);
  const [customScenarios, setCustomScenarios] = useState<CustomScenarioDef[]>(() => loadCustomScenarios());
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingDef, setEditingDef] = useState<CustomScenarioDef | null>(null);
  const [achievementsOpen, setAchievementsOpen] = useState(false);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('normal');
  const [aiAggression, setAiAggression] = useState<AiAggression>('normal');
  const [saveData, setSaveData] = useState<ImperiumGlobalSave>(() => loadImperiumSave());

  useEffect(() => {
    void hydrateImperiumIdbSlots().then(() => {
      setCustomScenarios(loadCustomScenarios());
      setSaveData(loadImperiumSave());
    });
  }, []);

  const previewState = useMemo(
    () =>
      selectedCustomDef
        ? createCustomCampaign(selectedCustomDef, undefined, difficulty, aiAggression)
        : createNewCampaign(scenarioId, undefined, difficulty, aiAggression),
    [scenarioId, selectedCustomDef, difficulty, aiAggression],
  );
  const scenario = useMemo(
    () => SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0],
    [scenarioId],
  );

  const [selectedNationId, setSelectedNationId] = useState<string>(previewState.playerNationId);
  const hoveredProvRef = useRef<string | null>(null);
  const hoverLabelRef = useRef<HTMLDivElement | null>(null);
  const dirtyRef = useRef(true);

  useEffect(() => {
    setSelectedNationId(previewState.playerNationId);
    dirtyRef.current = true;
  }, [scenarioId, selectedCustomDef]);

  useEffect(() => {
    dirtyRef.current = true;
  }, [selectedNationId, previewState, tab]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<MapCamera>({ x: MAP_W * 0.54, y: MAP_H * 0.36, zoom: 0.58 });
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; cx: number; cy: number; moved: boolean }>({
    active: false,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
    moved: false,
  });

  const focusNation = (nid: string) => {
    setSelectedNationId(nid);
    const n = previewState.nations[nid];
    if (!n) return;
    const { byId } = getWorldMap();
    const capGeo = byId[n.capitalId];
    if (capGeo) {
      cameraRef.current = {
        x: clamp(capGeo.center[0], 120, MAP_W - 120),
        y: clamp(capGeo.center[1], 80, MAP_H - 80),
        zoom: Math.max(cameraRef.current.zoom, 0.85),
      };
      dirtyRef.current = true;
    }
  };

  useEffect(() => {
    if (tab !== 'new') return;
    let raf = 0;
    dirtyRef.current = true;
    const onResize = () => {
      dirtyRef.current = true;
    };
    window.addEventListener('resize', onResize);

    const renderState = { ...previewState, playerNationId: selectedNationId };
    const activeNation = renderState.nations[selectedNationId];

    const render = (ts: number) => {
      try {
        if (dirtyRef.current) {
          dirtyRef.current = false;
          const canvas = canvasRef.current;
          if (canvas) {
            const rect = canvas.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
            const cw = Math.max(1, Math.floor(rect.width * dpr));
            const ch = Math.max(1, Math.floor(rect.height * dpr));
            if (canvas.width !== cw || canvas.height !== ch) {
              canvas.width = cw;
              canvas.height = ch;
            }
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.save();
              ctx.scale(dpr, dpr);
              renderWorldMap(ctx, rect.width, rect.height, {
                state: renderState,
                stateVersion: 1,
                camera: cameraRef.current,
                mapMode: 'political',
                selectedProvId: activeNation?.capitalId ?? null,
                hoveredProvId: hoveredProvRef.current,
                moveFromProvId: null,
                animEvents: [],
                animProgress: 0,
                timeSec: ts * 0.001,
              });
              ctx.restore();
            }
          }
        }
      } catch {
        // guard
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [tab, previewState, selectedNationId]);

  const selectedNation =
    previewState.nations[selectedNationId] ?? previewState.nations[previewState.playerNationId];
  const selectedProvs = useMemo(
    () => (selectedNation ? getNationProvinces(previewState, selectedNation.id) : []),
    [previewState, selectedNation],
  );
  const selectedArmy = useMemo(
    () => (selectedNation ? getNationTotalArmy(previewState, selectedNation.id) : 0),
    [previewState, selectedNation],
  );

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      sx: e.clientX,
      sy: e.clientY,
      cx: cameraRef.current.x,
      cy: cameraRef.current.y,
      moved: false,
    };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.sx;
      const dy = e.clientY - dragRef.current.sy;
      if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
      cameraRef.current.x = clamp(dragRef.current.cx - dx / cameraRef.current.zoom, 60, MAP_W - 60);
      cameraRef.current.y = clamp(dragRef.current.cy - dy / cameraRef.current.zoom, 60, MAP_H - 60);
      dirtyRef.current = true;
      return;
    }
    const [wx, wy] = screenToWorld(
      e.clientX - rect.left,
      e.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
    );
    const hit = hitTestProvince(wx, wy)?.id ?? null;
    if (hit !== hoveredProvRef.current) {
      hoveredProvRef.current = hit;
      dirtyRef.current = true;
      const lbl = hoverLabelRef.current;
      if (lbl) {
        if (hit && previewState.provinces[hit]) {
          const { byId } = getWorldMap();
          const n = previewState.nations[previewState.provinces[hit].ownerId];
          lbl.textContent = `${byId[hit]?.nameTr ?? hit} • ${n?.name ?? ''}`;
          lbl.style.display = 'block';
        } else {
          lbl.style.display = 'none';
        }
      }
    }
  };

  const handleCanvasMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const [wx, wy] = screenToWorld(
      e.clientX - rect.left,
      e.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
    );
    const hit = hitTestProvince(wx, wy)?.id ?? null;
    if (hit && previewState.provinces[hit]) {
      setSelectedNationId(previewState.provinces[hit].ownerId);
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    cameraRef.current.zoom = clamp(cameraRef.current.zoom * factor, 0.25, 8.0);
    dirtyRef.current = true;
  };

  const savedSlotsCount = ([1, 2, 3] as const).filter((id) => Boolean(saveData.slots[id])).length;
  const totalWorldCities = getWorldMap().provinces.length;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#060b18] text-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-400/20 bg-[#080f22]/95 px-5 py-3 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.2)]">
            <Crown className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-serif text-lg font-bold tracking-wide text-amber-100">
              IMPERIUM: ÇAĞLARIN TARİHİ <span className="text-xs font-sans text-amber-400">v4.1</span>
            </h1>
            <p className="text-[11px] text-slate-400">
              {totalWorldCities} Şehir • AI v4.1 • Gerçekçi Diplomasi & Barış • LAN Açık Odalar (2–8)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-900/70 p-1">
          <button
            type="button"
            onClick={() => setTab('new')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === 'new'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Globe2 className="h-4 w-4" />
            Tek Oyunculu
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('mp');
              onOpenMpTab();
            }}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === 'mp'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Users className="h-4 w-4" />
            Çok Oyunculu (2–8)
          </button>
          <button
            type="button"
            onClick={() => setTab('saves')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === 'saves'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <FolderOpen className="h-4 w-4" />
            Kayıtlar ({savedSlotsCount}/3)
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingDef(null);
              setEditorOpen(true);
            }}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <Paintbrush className="h-4 w-4" />
            Editör
          </button>
          <button
            type="button"
            onClick={() => setAchievementsOpen(true)}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-400/20"
          >
            <Trophy className="h-4 w-4" />
            {saveData.unlockedAchievements.length}/{IMPERIUM_ACHIEVEMENTS.length}
          </button>
        </div>
      </div>

      {tab === 'mp' ? (
        <MultiplayerLobby
          client={mpClient}
          connected={mpConnected}
          playerId={mpPlayerId}
          pingMs={mpPingMs}
          room={mpRoom}
          publicRooms={mpPublicRooms}
          localHost={mpLocalHost}
          error={mpError}
          chatMessages={mpChatMessages}
          saveData={saveData}
          onStartMpCampaign={onStartMpCampaign}
        />
      ) : tab === 'new' ? (
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[360px_1fr]">
          {/* Left Column */}
          <div className="flex min-h-0 flex-col border-r border-amber-400/15 bg-[#091124]/95">
            <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4">
              {/* 1. Scenario */}
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
                  <Calendar className="h-3.5 w-3.5" />
                  1. Tarihsel Senaryo
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SCENARIOS.map((s) => {
                    const active = !selectedCustomDef && s.id === scenarioId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedCustomDef(null);
                          setScenarioId(s.id);
                        }}
                        className={`rounded-xl border p-2 text-left transition ${
                          active
                            ? 'border-amber-400 bg-amber-400/15 shadow-[0_0_14px_rgba(251,191,36,0.16)]'
                            : 'border-slate-700/70 bg-slate-900/60 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-serif text-sm font-bold text-amber-200">
                            {s.id === '2026_alt'
                              ? '2026 ALT'
                              : s.id === 'shattered'
                                ? 'PARÇALANMIŞ'
                                : s.id}
                          </span>
                          <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[9px] text-slate-300">
                            {s.monthsPerTurn} Ay/Tur
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10px] font-medium text-slate-200 line-clamp-1">
                          {s.eraLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Scenarios Created by User */}
                {customScenarios.length > 0 && (
                  <div className="mt-2 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      🗺️ Özel Senaryolarım ({customScenarios.length})
                    </div>
                    {customScenarios.map((cs) => {
                      const active = selectedCustomDef?.id === cs.id;
                      return (
                        <div
                          key={cs.id}
                          className={`flex items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                            active
                              ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100'
                              : 'border-slate-800 bg-slate-900/70 text-slate-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedCustomDef(cs)}
                            className="min-w-0 flex-1 truncate text-left font-semibold"
                          >
                            {cs.name} ({cs.year})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDef(cs);
                              setEditorOpen(true);
                            }}
                            className="rounded px-1.5 py-0.5 text-[10px] text-sky-300 hover:bg-slate-800"
                          >
                            Düzenle
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = deleteCustomScenario(cs.id);
                              setCustomScenarios(next);
                              if (selectedCustomDef?.id === cs.id) setSelectedCustomDef(null);
                            }}
                            className="rounded p-1 text-rose-400 hover:bg-slate-800"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <p className="mt-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2 text-[11px] leading-relaxed text-slate-300">
                  {selectedCustomDef ? selectedCustomDef.description : scenario.description}
                </p>
              </div>

              {/* 2. Difficulty & AI Aggression */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <Shield className="h-3 w-3 text-amber-400" /> Zorluk
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-slate-950/70 p-0.5">
                    {(['normal', 'hard', 'legendary'] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDifficulty(d)}
                        title={DIFFICULTY_META[d].desc}
                        className={`rounded-md py-1 text-[10px] font-bold transition ${
                          difficulty === d
                            ? 'bg-amber-400 text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {DIFFICULTY_META[d].name}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <Flame className="h-3 w-3 text-rose-400" /> AI Saldırganlık
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-slate-950/70 p-0.5">
                    {(['normal', 'high', 'chaos'] as const).map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setAiAggression(a)}
                        title={AI_AGGRESSION_META[a].desc}
                        className={`rounded-md py-1 text-[10px] font-bold transition ${
                          aiAggression === a
                            ? 'bg-rose-500 text-white'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {AI_AGGRESSION_META[a].name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 3. Featured Nations */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
                  <span className="flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5" />
                    2. Öne Çıkan Devletler
                  </span>
                  <span className="text-[10px] font-normal normal-case text-slate-400">
                    veya haritadan seç
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {scenario.featuredNationIds.map((nid) => {
                    const nat = previewState.nations[nid];
                    if (!nat) return null;
                    const active = nat.id === selectedNationId;
                    return (
                      <button
                        key={nid}
                        type="button"
                        onClick={() => focusNation(nid)}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                          active
                            ? 'border-amber-300 bg-amber-400/20 text-amber-100'
                            : 'border-slate-700/70 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white'
                        }`}
                      >
                        <NationFlag nationId={nat.id} color={nat.color} name={nat.name} size="xs" />
                        {nat.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Nation Dossier */}
              {selectedNation && (
                <div className="rounded-xl border border-amber-400/30 bg-slate-950/80 p-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-5 w-5 shrink-0 rounded-md border border-amber-200/50 shadow"
                      style={{ backgroundColor: selectedNation.color }}
                    />
                    <div className="min-w-0">
                      <div className="truncate font-serif text-sm font-bold text-white">
                        {selectedNation.name}
                      </div>
                      <div className="text-[10px] text-amber-300/80">
                        {selectedNation.ideology} • Teknoloji Sv.{selectedNation.techLevel}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
                    <div className="rounded-lg bg-slate-900/80 px-2.5 py-1.5">
                      <div className="text-[10px] text-slate-400">Şehir Sayısı</div>
                      <div className="font-semibold tabular-nums text-white">{selectedProvs.length} Şehir</div>
                    </div>
                    <div className="rounded-lg bg-slate-900/80 px-2.5 py-1.5">
                      <div className="flex items-center gap-1 text-[10px] text-slate-400">
                        <Swords className="h-3 w-3 text-rose-400" /> Ordu
                      </div>
                      <div className="font-semibold tabular-nums text-rose-200">
                        {selectedArmy.toLocaleString('tr-TR')}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-900/80 px-2.5 py-1.5">
                      <div className="flex items-center gap-1 text-[10px] text-slate-400">
                        <Coins className="h-3 w-3 text-amber-400" /> Hazine
                      </div>
                      <div className="font-semibold tabular-nums text-amber-200">
                        {selectedNation.treasury.toLocaleString('tr-TR')} Altın
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-900/80 px-2.5 py-1.5">
                      <div className="text-[10px] text-slate-400">İnsan Gücü</div>
                      <div className="font-semibold tabular-nums text-sky-200">
                        {(selectedNation.manpower / 1000).toFixed(1)}K
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Pinned Start Button */}
            <div className="shrink-0 border-t border-amber-400/15 bg-[#080f22] p-3.5">
              <button
                type="button"
                onClick={() => {
                  if (!selectedNation) return;
                  if (selectedCustomDef && onStartCustomCampaign) {
                    onStartCustomCampaign(selectedCustomDef, selectedNation.id, difficulty, aiAggression);
                  } else {
                    onStartCampaign(scenarioId, selectedNation.id, difficulty, aiAggression);
                  }
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 px-5 py-3 text-sm font-extrabold tracking-wide text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.35)] transition hover:brightness-110 active:scale-[0.99]"
              >
                <Play className="h-4 w-4 fill-slate-950" />
                KAMPANYAYA BAŞLA
              </button>
            </div>
          </div>

          {/* Right Column: Live World Preview */}
          <div className="relative min-h-[340px] flex-1 overflow-hidden bg-[#060b18]">
            <canvas
              ref={canvasRef}
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={() => {
                dragRef.current.active = false;
                if (hoveredProvRef.current !== null) {
                  hoveredProvRef.current = null;
                  dirtyRef.current = true;
                  if (hoverLabelRef.current) hoverLabelRef.current.style.display = 'none';
                }
              }}
              onWheel={handleCanvasWheel}
              className="h-full w-full cursor-grab active:cursor-grabbing"
            />
            <div className="pointer-events-none absolute left-4 top-4 rounded-lg border border-amber-400/25 bg-[#070d1c]/92 px-3 py-1.5 text-xs text-slate-200">
              Yakınlaşınca şehir sınırlarını gör • Herhangi bir devlete tıklayıp oyna
            </div>
            <div
              ref={hoverLabelRef}
              style={{ display: 'none' }}
              className="pointer-events-none absolute bottom-4 left-4 rounded-lg border border-amber-300/40 bg-[#070d1c]/95 px-3 py-1.5 text-xs font-semibold text-amber-100 shadow-lg"
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-4xl space-y-4">
            <div className="text-center">
              <h2 className="font-serif text-2xl font-bold text-amber-100">
                Kayıtlı Kampanyalar (3 Yuva)
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Kayıtların Sun Games Yedekleme sistemiyle tam uyumludur.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {([1, 2, 3] as const).map((slotId) => {
                const slot = saveData.slots[slotId];
                return (
                  <div
                    key={slotId}
                    className="flex flex-col justify-between rounded-2xl border border-amber-400/20 bg-[#0a1328]/90 p-5 shadow-xl"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="rounded-md bg-amber-400/15 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                          YUVA {slotId}
                        </span>
                        {slot && (
                          <button
                            type="button"
                            onClick={() => setSaveData(deleteSaveSlot(slotId))}
                            title="Kaydı Sil"
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-300"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      {slot ? (
                        <div className="mt-4 space-y-2.5">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-4 w-4 rounded-sm border border-white/40"
                              style={{ backgroundColor: slot.nationColor }}
                            />
                            <span className="font-serif text-lg font-bold text-white">
                              {slot.nationName}
                            </span>
                          </div>
                          <div className="text-xs text-amber-300/90">{slot.scenarioName}</div>
                          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                            <div className="rounded-lg bg-slate-900/80 p-2">
                              <div className="text-[10px] text-slate-400">Yıl / Tur</div>
                              <div className="font-semibold tabular-nums text-white">
                                {slot.year} • T{slot.turn}
                              </div>
                            </div>
                            <div className="rounded-lg bg-slate-900/80 p-2">
                              <div className="text-[10px] text-slate-400">Şehir</div>
                              <div className="font-semibold tabular-nums text-white">
                                {slot.provincesOwned}
                              </div>
                            </div>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Kayıt: {new Date(slot.savedAt).toLocaleString('tr-TR')}
                          </div>
                        </div>
                      ) : (
                        <div className="my-10 text-center text-sm text-slate-500">
                          Boş Kayıt Yuvası
                        </div>
                      )}
                    </div>

                    {slot && (
                      <button
                        type="button"
                        onClick={() => onLoadSave(structuredClone(slot.state))}
                        className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-300"
                      >
                        <Play className="h-4 w-4 fill-slate-950" />
                        Devam Et
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {editorOpen && (
        <ScenarioEditorModal
          initialScenario={editingDef}
          onSave={(def, playNow) => {
            const next = saveCustomScenario(def);
            setCustomScenarios(next);
            setSaveData(loadImperiumSave());
            setEditorOpen(false);
            setSelectedCustomDef(def);
            if (playNow && onStartCustomCampaign) {
              const firstNid = Object.keys(def.nations)[0] ?? '792';
              onStartCustomCampaign(def, firstNid, difficulty, aiAggression);
            }
          }}
          onClose={() => setEditorOpen(false)}
        />
      )}

      {achievementsOpen && (
        <AchievementsModal
          unlockedIds={saveData.unlockedAchievements}
          onClose={() => setAchievementsOpen(false)}
        />
      )}
    </div>
  );
};
