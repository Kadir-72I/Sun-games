import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Map as MapIcon,
  Minus,
  Navigation,
  Plus,
  ScrollText,
  X,
} from 'lucide-react';
import { clamp } from '../../engine/math';
import { readUnifiedPlayerName } from '../../engine/mpProfile';
import { consumePendingInvite } from '../../engine/mpUtils';
import type { GameComponentProps } from '../../engine/types';
import { useParty } from '../../portal/PartyContext';
import { imperiumAudio, type ImperiumSoundKind } from './audio';
import { ArmyManagerModal } from './components/ArmyManagerModal';
import { BattleSummaryToast } from './components/BattleSummaryToast';
import { ChatPanel } from './components/ChatPanel';
import { CountryInfoModal } from './components/CountryInfoModal';
import { DefeatModal } from './components/DefeatModal';
import { EmpireModal, type EmpireModalTab } from './components/EmpireModal';
import { GlobalCouncilModal } from './components/GlobalCouncilModal';
import { GreatPowersModal } from './components/GreatPowersModal';
import { HotkeysModal } from './components/HotkeysModal';
import { LedgerModal } from './components/LedgerModal';
import { Minimap } from './components/Minimap';
import { PeaceMapOverlay } from './components/PeaceMapOverlay';
import { ProvincePanel } from './components/ProvincePanel';
import { RightStatusDock } from './components/RightStatusDock';
import { ScenarioLobby } from './components/ScenarioLobby';
import { disposeTimelapseCache, TimelapseModal } from './components/TimelapseModal';
import { TopBar } from './components/TopBar';
import { WorldConquestModal } from './components/WorldConquestModal';
import {
  advanceTurn,
  createNewCampaign,
  findNearestSeaZone,
  getCoalitionAlliesAgainst,
  getNationProvinces,
  getVisibleArmyProvinceIds,
  resolveHistoricalEvent,
} from './engine';
import { createCustomCampaign } from './expansionEngine';
import { disposeWorldMapCache, renderWorldMap, screenToWorld, type MapCamera } from './mapRenderer';
import { applyHumanAction } from './multiplayer/applyAction';
import { ImperiumMpClient } from './multiplayer/client';
import type {
  ImperiumChatMessage,
  ImperiumClientAction,
  ImperiumRoomInfo,
  PublicRoomListing,
} from './multiplayer/protocol';
import {
  addImperiumPlayTime,
  loadImperiumSave,
  saveCampaignToSlot,
  saveImperiumGlobal,
} from './save';
import type {
  AdvisorRole,
  AiAggression,
  BuildingId,
  CustomScenarioDef,
  DifficultyLevel,
  ImperiumGameState,
  ImperiumGlobalSave,
  LawId,
  MapMode,
  PeaceDealProposal,
  ScenarioId,
  TechAllocation,
  TurnVisualEvent,
} from './types';
import { getWorldMap, hitTestProvince, MAP_H, MAP_W } from './worldMap';

export const ImperiumGame: React.FC<GameComponentProps> = () => {
  const { notifyRoomReady } = useParty();
  const partyNotifiedCodeRef = useRef<string | null>(null);
  const [mode, setMode] = useState<'lobby' | 'playing'>('lobby');
  const [version, setVersion] = useState(0);
  const versionRef = useRef(0);
  const dirtyRef = useRef(true);
  const lastHoverHitAtRef = useRef(0);
  const bump = useCallback(() => {
    versionRef.current += 1;
    dirtyRef.current = true;
    setVersion((v) => v + 1);
  }, []);

  const stateRef = useRef<ImperiumGameState | null>(null);
  const [saveData, setSaveData] = useState<ImperiumGlobalSave>(() => loadImperiumSave());

  // === MULTIPLAYER STATE ===
  const mpClientRef = useRef<ImperiumMpClient | null>(null);
  if (!mpClientRef.current) mpClientRef.current = new ImperiumMpClient();

  const [mpConnected, setMpConnected] = useState(false);
  const [mpPlayerId, setMpPlayerId] = useState('');
  const mpPlayerIdRef = useRef('');
  const [mpPingMs, setMpPingMs] = useState<number | null>(null);
  const [mpRoom, setMpRoom] = useState<ImperiumRoomInfo | null>(null);
  const mpRoomRef = useRef<ImperiumRoomInfo | null>(null);
  const [mpPublicRooms, setMpPublicRooms] = useState<PublicRoomListing[]>([]);
  const [mpLocalHost, setMpLocalHost] = useState<string>('');
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpChatMessages, setMpChatMessages] = useState<ImperiumChatMessage[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen;
  const [mpUnreadChat, setMpUnreadChat] = useState(0);
  const [mpTurnSecondsLeft, setMpTurnSecondsLeft] = useState<number | null>(null);
  const mpTurnSecRef = useRef<number | null>(null);
  const mpSyncThrottleRef = useRef<number | null>(null);
  const mpLastSyncedVersionRef = useRef<number>(-1);
  const mpPendingToastRef = useRef<{ nationId: string; text: string; tone: 'ok' | 'err' | 'war' } | null>(null);
  const modeRef = useRef<'lobby' | 'playing'>('lobby');
  modeRef.current = mode;

  // Lightweight RAM-only play-time accumulator (flushed ONLY on turn end, manual save, hidden/pagehide, unmount)
  const pendingPlayTimeRef = useRef<number>(0);
  const playSessionStartMsRef = useRef<number | null>(null);

  const accumulatePlayTime = useCallback(() => {
    const startMs = playSessionStartMsRef.current;
    if (startMs !== null) {
      const elapsedSec = Math.max(0, (Date.now() - startMs) * 0.001);
      pendingPlayTimeRef.current += elapsedSec;
      playSessionStartMsRef.current =
        modeRef.current === 'playing' && !document.hidden ? Date.now() : null;
    }
  }, []);

  const consumePendingPlayTime = useCallback((): number => {
    accumulatePlayTime();
    const whole = Math.floor(pendingPlayTimeRef.current);
    if (whole > 0) pendingPlayTimeRef.current -= whole;
    return whole;
  }, [accumulatePlayTime]);

  const flushPendingPlayTime = useCallback(() => {
    const secs = consumePendingPlayTime();
    if (secs > 0) addImperiumPlayTime(secs);
  }, [consumePendingPlayTime]);

  const [mapMode, setMapMode] = useState<MapMode>('political');
  const mapModeRef = useRef<MapMode>('political');
  mapModeRef.current = mapMode;

  const [selectedProvId, setSelectedProvId] = useState<string | null>(null);
  const selectedProvRef = useRef<string | null>(null);
  selectedProvRef.current = selectedProvId;

  // Zero-re-render hover refs (direct DOM manipulation — zero React re-renders on mousemove!)
  const hoveredProvRef = useRef<string | null>(null);
  const hoverVisCacheRef = useRef<{ key: string; set: Set<string> }>({ key: '', set: new Set() });
  const hoverWrapRef = useRef<HTMLDivElement | null>(null);
  const hoverDotRef = useRef<HTMLSpanElement | null>(null);
  const hoverNameRef = useRef<HTMLSpanElement | null>(null);
  const hoverOwnerRef = useRef<HTMLSpanElement | null>(null);
  const hoverArmyRef = useRef<HTMLSpanElement | null>(null);

  const updateHoverBadge = useCallback((hitId: string | null) => {
    const wrap = hoverWrapRef.current;
    if (!wrap) return;
    const st = stateRef.current;
    if (!hitId || !st || !st.provinces[hitId]) {
      wrap.style.display = 'none';
      return;
    }
    const { byId } = getWorldMap();
    const g = byId[hitId];
    const p = st.provinces[hitId];
    if (!g || !p) {
      wrap.style.display = 'none';
      return;
    }
    const owner = st.nations[p.ownerId];
    wrap.style.display = 'flex';
    if (hoverDotRef.current) {
      hoverDotRef.current.style.display = g.isSea ? 'none' : 'inline-block';
      hoverDotRef.current.style.backgroundColor = owner?.color ?? '#94a3b8';
    }
    if (hoverNameRef.current) hoverNameRef.current.textContent = g.nameTr;
    if (hoverOwnerRef.current) {
      hoverOwnerRef.current.textContent = g.isSea
        ? '(Deniz Bölgesi)'
        : `(${owner?.name ?? p.ownerId})`;
    }
    if (hoverArmyRef.current) {
      if (p.armies > 0) {
        let canSee = p.controllerId === st.playerNationId;
        if (!canSee) {
          const visKey = `${st.scenarioId}|${st.playerNationId}|T${st.turn}|V${versionRef.current}`;
          if (hoverVisCacheRef.current.key !== visKey) {
            hoverVisCacheRef.current = {
              key: visKey,
              set: getVisibleArmyProvinceIds(st, st.playerNationId),
            };
          }
          canSee = hoverVisCacheRef.current.set.has(hitId);
        }
        hoverArmyRef.current.style.display = 'inline-flex';
        hoverArmyRef.current.textContent = `⚔ ${canSee ? p.armies.toLocaleString('tr-TR') : '?'}`;
      } else {
        hoverArmyRef.current.style.display = 'none';
        hoverArmyRef.current.textContent = '';
      }
    }
  }, []);

  const [moveFromProvId, setMoveFromProvId] = useState<string | null>(null);
  const moveFromRef = useRef<string | null>(null);
  moveFromRef.current = moveFromProvId;

  useEffect(() => {
    dirtyRef.current = true;
  }, [mapMode, selectedProvId, moveFromProvId, mode]);

  const [marchPercent, setMarchPercent] = useState<number>(75);
  const [pendingMoveDraft, setPendingMoveDraft] = useState<{
    fromId: string;
    toId: string;
    amount: number;
    maxTroops: number;
  } | null>(null);
  const [pendingRecruitDraft, setPendingRecruitDraft] = useState<{
    provId: string;
    amount: number;
    maxAmount: number;
  } | null>(null);
  const [pendingInvestDraft, setPendingInvestDraft] = useState<{
    provId: string;
    amount: number;
    maxAmount: number;
  } | null>(null);
  const pendingMoveDraftRef = useRef(pendingMoveDraft);
  pendingMoveDraftRef.current = pendingMoveDraft;
  const pendingRecruitDraftRef = useRef(pendingRecruitDraft);
  pendingRecruitDraftRef.current = pendingRecruitDraft;
  const pendingInvestDraftRef = useRef(pendingInvestDraft);
  pendingInvestDraftRef.current = pendingInvestDraft;
  const [autoTurn, setAutoTurn] = useState(false);

  const [empireModalOpen, setEmpireModalOpen] = useState(false);
  const [empireInitialTab, setEmpireInitialTab] = useState<EmpireModalTab>('economy');
  const [armyModalOpen, setArmyModalOpen] = useState(false);
  const [countryInfoNationId, setCountryInfoNationId] = useState<string | null>(null);
  const [hotkeysOpen, setHotkeysOpen] = useState(false);
  const [greatPowersOpen, setGreatPowersOpen] = useState(false);
  const [councilOpen, setCouncilOpen] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [timelapseOpen, setTimelapseOpen] = useState(false);
  const [mapModesMenuOpen, setMapModesMenuOpen] = useState(false);
  const [minimapOpen, setMinimapOpen] = useState(false);
  const [pendingOrdersCollapsed, setPendingOrdersCollapsed] = useState(false);
  const [victoryDismissed, setVictoryDismissed] = useState(false);
  const [defeatDismissed, setDefeatDismissed] = useState(false);
  const [dismissedBattleId, setDismissedBattleId] = useState<string | null>(null);
  const [peaceWarId, setPeaceWarId] = useState<string | null>(null);
  const [peaceAllocations, setPeaceAllocations] = useState<Record<string, string>>({});
  const [peaceActiveRecipientId, setPeaceActiveRecipientId] = useState<string>('');
  const [peaceDemandVassal, setPeaceDemandVassal] = useState(false);
  const [peaceDemandReparations, setPeaceDemandReparations] = useState(false);
  const peaceWarIdRef = useRef<string | null>(null);
  peaceWarIdRef.current = peaceWarId;
  const peaceAllocationsRef = useRef<Record<string, string>>({});
  peaceAllocationsRef.current = peaceAllocations;
  const peaceActiveRecipientRef = useRef<string>('');
  peaceActiveRecipientRef.current = peaceActiveRecipientId;
  const [feedCollapsed, setFeedCollapsed] = useState(false);

  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' | 'war' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, tone: 'ok' | 'err' | 'war' = 'ok') => {
    setToast({ text, tone });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<MapCamera>({ x: MAP_W * 0.54, y: MAP_H * 0.36, zoom: 0.72 });
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; cx: number; cy: number; moved: boolean }>({
    active: false,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
    moved: false,
  });
  const keysRef = useRef<Set<string>>(new Set());

  const [animSpeed, setAnimSpeed] = useState<1 | 2>(1);
  const animSpeedRef = useRef<1 | 2>(1);
  animSpeedRef.current = animSpeed;

  const animRef = useRef<{
    events: TurnVisualEvent[];
    startMs: number;
    durationMs: number;
    stage2SfxPlayed: boolean;
    stage2Sound: 'none' | 'clash' | 'capture' | 'nuke';
    shakeIntensity: number;
  }>({
    events: [],
    startMs: 0,
    durationMs: 1350,
    stage2SfxPlayed: true,
    stage2Sound: 'none',
    shakeIntensity: 0,
  });

  const startTurnPlayback = useCallback(
    (
      events: TurnVisualEvent[],
      battles: { attackerId: string; attackerWon: boolean; attackerLosses: number; defenderLosses: number }[],
      myNationId: string,
    ) => {
      const hasNuke = events.some((ev) => ev.kind === 'nuke');
      const hasMarch = events.some((ev) => ev.kind === 'march');
      const hasCapitalBattle = events.some(
        (ev) => (ev.kind === 'capture' || ev.kind === 'battle') && ev.isCapital,
      );
      const hasHeavyBattle = battles.some((b) => b.attackerLosses + b.defenderLosses >= 1200);
      const playerCaptured = battles.some((b) => b.attackerId === myNationId && b.attackerWon);
      const hasAnyBattle =
        battles.length > 0 ||
        events.some((ev) => ev.kind === 'battle' || ev.kind === 'capture' || ev.kind === 'mid_battle');

      const durationMs = animSpeedRef.current === 2 ? 680 : 1350;
      const stage2Sound: 'none' | 'clash' | 'capture' | 'nuke' = hasNuke
        ? 'nuke'
        : playerCaptured
          ? 'capture'
          : hasAnyBattle
            ? 'clash'
            : 'none';
      const shakeIntensity = hasNuke ? 3.5 : hasCapitalBattle || hasHeavyBattle ? 2.2 : 0;

      animRef.current = {
        events,
        startMs: performance.now(),
        durationMs,
        stage2SfxPlayed: stage2Sound === 'none',
        stage2Sound,
        shakeIntensity,
      };
      dirtyRef.current = true;

      // Stage 1 immediate sound: march cadence if armies are moving, else turn drum
      if (hasMarch) imperiumAudio.playMarch();
      else imperiumAudio.playTurnDrum();
    },
    [],
  );

  const isAnimPlaying = useCallback(() => {
    const a = animRef.current;
    return a.events.length > 0 && performance.now() - a.startMs < a.durationMs;
  }, []);

  const skipActiveAnimation = useCallback(() => {
    const a = animRef.current;
    if (a.events.length > 0 && performance.now() - a.startMs < a.durationMs) {
      a.startMs = 0;
      a.stage2SfxPlayed = true;
      dirtyRef.current = true;
      return true;
    }
    return false;
  }, []);

  const syncGlobalStats = useCallback(
    (delta?: { turns?: number; warsWon?: number; annexed?: number; formed?: boolean; allied?: boolean }) => {
      const st = stateRef.current;
      const g = loadImperiumSave();
      const pendingSecs = consumePendingPlayTime();
      if (pendingSecs > 0) g.totalPlayTimeSeconds += pendingSecs;
      if (delta?.turns) g.totalTurnsPlayed += delta.turns;
      if (delta?.warsWon) g.totalWarsWon += delta.warsWon;
      if (delta?.annexed) g.totalProvincesConquered += delta.annexed;

      const addAch = (id: string) => {
        if (!g.unlockedAchievements.includes(id)) g.unlockedAchievements.push(id);
      };

      if (st) {
        const ownedCount = getNationProvinces(st, st.playerNationId).length;
        g.bestEmpireSize = Math.max(g.bestEmpireSize, ownedCount);
        if (ownedCount >= 20) addAch('empire_15');
        if (ownedCount >= 55) addAch('empire_40');
        if (st.victoryAchieved) addAch('world_conquest');
        if (st.scenarioId === 'shattered' && ownedCount >= 25) addAch('shattered_king');
        const p = st.nations[st.playerNationId];
        if (p && p.techLevel >= 10) addAch('tech_10');
        if (p && p.treasury >= 25000) addAch('wealthy_empire');
      }
      if ((delta?.annexed ?? 0) > 0) addAch('first_conquest');
      if (delta?.formed) addAch('form_nation');
      if (delta?.allied) addAch('diplomat');

      saveImperiumGlobal(g);
      setSaveData(g);
    },
    [consumePendingPlayTime],
  );

  const focusCameraOnNation = useCallback((nationId: string, zoom = 1.45) => {
    const st = stateRef.current;
    if (!st) return;
    const n = st.nations[nationId];
    if (!n) return;
    const { byId } = getWorldMap();
    const capGeo = byId[n.capitalId];
    if (capGeo) {
      cameraRef.current = {
        x: clamp(capGeo.center[0], 100, MAP_W - 100),
        y: clamp(capGeo.center[1], 80, MAP_H - 80),
        zoom: clamp(zoom, 0.26, 12.0),
      };
      dirtyRef.current = true;
    }
  }, []);

  const playSound = (sound?: ImperiumSoundKind) => {
    if (sound === 'coin') imperiumAudio.playCoin();
    else if (sound === 'drum') imperiumAudio.playTurnDrum();
    else if (sound === 'horn') imperiumAudio.playWarHorn();
    else if (sound === 'fanfare') imperiumAudio.playFanfare();
    else if (sound === 'march') imperiumAudio.playMarch();
    else if (sound === 'recruit') imperiumAudio.playRecruit();
    else if (sound === 'build') imperiumAudio.playBuild();
    else if (sound === 'peace') imperiumAudio.playPeaceSeal();
    else if (sound === 'capture') imperiumAudio.playCapture();
    else if (sound === 'nuke') imperiumAudio.playNuke();
  };

  const syncWarMusic = useCallback((st: ImperiumGameState | null) => {
    if (!st) {
      imperiumAudio.setWarMode(false);
      return;
    }
    const inWar = st.wars.some(
      (w) => w.attackerId === st.playerNationId || w.defenderId === st.playerNationId,
    );
    imperiumAudio.setWarMode(inWar);
  }, []);

  // Coalesced Host sync: prevents slider drags & rapid actions from spamming multi-MB WS frames
  const scheduleHostSync = useCallback(
    (
      immediate: boolean,
      toastForNation?: { nationId: string; text: string; tone: 'ok' | 'err' | 'war' } | null,
    ) => {
      const st = stateRef.current;
      const room = mpRoomRef.current;
      if (!st || !room || room.hostId !== mpPlayerIdRef.current) return;
      if (toastForNation) mpPendingToastRef.current = toastForNation;

      const flush = () => {
        if (mpSyncThrottleRef.current !== null) {
          window.clearTimeout(mpSyncThrottleRef.current);
          mpSyncThrottleRef.current = null;
        }
        const curSt = stateRef.current;
        const curRoom = mpRoomRef.current;
        if (!curSt || !curRoom || curRoom.hostId !== mpPlayerIdRef.current) return;
        const t = mpPendingToastRef.current;
        mpPendingToastRef.current = null;
        // Skip redundant broadcast if no state version changed and no toast needs delivery
        if (!t && mpLastSyncedVersionRef.current === versionRef.current) return;
        mpLastSyncedVersionRef.current = versionRef.current;
        mpClientRef.current?.syncState({ state: curSt, toastForNation: t });
      };

      if (immediate) {
        flush();
      } else if (mpSyncThrottleRef.current === null) {
        mpSyncThrottleRef.current = window.setTimeout(flush, 260);
      }
    },
    [],
  );

  // Resolve a turn (Single-Player OR Multiplayer Host!)
  const resolveTurnAuthoritative = useCallback(() => {
    const st = stateRef.current;
    if (!st) return;
    const room = mpRoomRef.current;
    if (st.activeEvent) {
      if (room) {
        // In Multiplayer, never stall other players behind a host-only historical event modal!
        const firstChoice = st.activeEvent.choices[0];
        if (firstChoice) resolveHistoricalEvent(st, firstChoice);
        else st.activeEvent = null;
      } else {
        showToast('Önce aktif Tarihî Olay için bir karar seçmelisin!', 'err');
        return;
      }
    }

    if (mpSyncThrottleRef.current !== null) {
      window.clearTimeout(mpSyncThrottleRef.current);
      mpSyncThrottleRef.current = null;
    }

    if (room) {
      // Only currently connected human players are excluded from AI!
      st.humanNationIds = room.players.filter((p) => p.connected && p.nationId).map((p) => p.nationId);
    }

    const { visualEvents, battles } = advanceTurn(st);
    startTurnPlayback(visualEvents, battles, st.playerNationId);
    syncWarMusic(st);

    setMoveFromProvId(null);
    syncGlobalStats({ turns: 1 });
    bump();

    if (room && room.hostId === mpPlayerIdRef.current) {
      mpLastSyncedVersionRef.current = versionRef.current;
      mpClientRef.current?.syncState({
        state: st,
        visualEvents,
        battles,
        turnResolved: true,
        resetTurnReady: true,
      });
      if (room.turnTimerSec > 0) {
        mpTurnSecRef.current = room.turnTimerSec;
        setMpTurnSecondsLeft(room.turnTimerSec);
      }
    }
  }, [bump, startTurnPlayback, syncGlobalStats, syncWarMusic]);

  // Connect to /ws/imperium when opening Multiplayer tab
  const ensureMpConnected = useCallback(() => {
    const client = mpClientRef.current!;
    if (client.isConnectedOrConnecting()) return;
    setMpError(null);
    client.connect({
      onOpen: () => {
        setMpConnected(true);
        setMpError(null);
      },
      onClose: () => {
        setMpConnected(false);
        // If we dropped while waiting in the pre-game lobby, clear stale room so user isn't stuck on ghost UI
        if (modeRef.current === 'lobby' && mpRoomRef.current && !mpRoomRef.current.inGame) {
          mpRoomRef.current = null;
          setMpRoom(null);
        }
      },
      onError: (msg) => {
        setMpError(msg);
        showToast(msg, 'err');
      },
      onWelcome: (pid) => {
        const prevRoom = mpRoomRef.current;
        const wasInPlayingMatch = modeRef.current === 'playing' && prevRoom && prevRoom.inGame;
        mpPlayerIdRef.current = pid;
        setMpPlayerId(pid);
        // Seamless auto-rejoin if a brief Wi-Fi blip dropped us mid-match!
        if (wasInPlayingMatch && prevRoom) {
          const myName = readUnifiedPlayerName('imperium_mp_name', 'Hükümdar');
          client.joinRoom(prevRoom.code, myName);
        }
      },
      onPing: (rtt) => setMpPingMs(rtt),
      onRoomsList: (rooms, localHost) => {
        setMpPublicRooms(rooms);
        if (localHost) setMpLocalHost(localHost);
      },
      onRoomState: (room) => {
        mpRoomRef.current = room;
        setMpRoom(room);
        setMpError(null);
        if (room && room.hostId === mpPlayerIdRef.current && !room.inGame && partyNotifiedCodeRef.current !== room.code) {
          partyNotifiedCodeRef.current = room.code;
          notifyRoomReady({ gameId: 'imperium-ages', code: room.code });
        }
        if (!room) partyNotifiedCodeRef.current = null;
      },
      onMatchStart: (room, incomingState) => {
        mpRoomRef.current = room;
        setMpRoom(room);
        const me = room.players.find((p) => p.id === mpPlayerIdRef.current);
        const myNationId = me?.nationId || incomingState.playerNationId;
        incomingState.playerNationId = myNationId;
        stateRef.current = incomingState;
        setMode('playing');
        setSelectedProvId(incomingState.nations[myNationId]?.capitalId ?? null);
        setMoveFromProvId(null);
        setAutoTurn(false);
        setEmpireModalOpen(false);
        setPeaceWarId(null);
        const initSec = room.turnTimerSec > 0 ? room.turnTimerSec : null;
        mpTurnSecRef.current = initSec;
        setMpTurnSecondsLeft(initSec);
        focusCameraOnNation(myNationId, 1.55);
        syncWarMusic(incomingState);
        imperiumAudio.startAmbientMusic();
        imperiumAudio.playFanfare();
        bump();
      },
      onSyncState: ({ room, state: synced, visualEvents, battles, turnResolved, toastForNation }) => {
        mpRoomRef.current = room;
        setMpRoom(room);
        const prev = stateRef.current;
        const me = room.players.find((p) => p.id === mpPlayerIdRef.current);
        const myNationId = me?.nationId || prev?.playerNationId || synced.playerNationId;
        synced.playerNationId = myNationId;

        // Preserve & incrementally append guest timelapse history when host strips bulky history blobs!
        if (prev && prev.scenarioId === synced.scenarioId) {
          if (!synced.historyInitialOwners && prev.historyInitialOwners) {
            synced.historyInitialOwners = prev.historyInitialOwners;
            synced.historyInitialTurn = prev.historyInitialTurn;
            synced.historyInitialYear = prev.historyInitialYear;
          }
          if ((!synced.historySnapshots || synced.historySnapshots.length === 0) && prev.historySnapshots?.length) {
            synced.historySnapshots = prev.historySnapshots;
          }
          if (!synced.historyDeltas && prev.historyDeltas) {
            synced.historyDeltas = prev.historyDeltas;
          } else if (
            turnResolved &&
            synced.historyDeltas &&
            synced.historyDeltas.length === 1 &&
            prev.historyDeltas &&
            prev.historyDeltas.length > 0
          ) {
            const incoming = synced.historyDeltas[0];
            const prevLast = prev.historyDeltas[prev.historyDeltas.length - 1];
            if (incoming.turn > prevLast.turn) {
              synced.historyDeltas = [...prev.historyDeltas, incoming];
            } else {
              synced.historyDeltas = prev.historyDeltas;
            }
          }
        }

        stateRef.current = synced;
        syncWarMusic(synced);

        // If reconnecting mid-game from lobby, jump straight into the live map!
        setMode((prev) => {
          if (prev !== 'playing') {
            setSelectedProvId(synced.nations[myNationId]?.capitalId ?? null);
            focusCameraOnNation(myNationId, 1.55);
            imperiumAudio.startAmbientMusic();
            showToast('Çok oyunculu maça yeniden bağlandın!', 'ok');
          }
          return 'playing';
        });

        if (turnResolved) {
          startTurnPlayback(visualEvents, battles, myNationId);
          setMoveFromProvId(null);
          const rem = mpClientRef.current?.getRemainingTurnSeconds(room) ?? (room.turnTimerSec > 0 ? room.turnTimerSec : null);
          mpTurnSecRef.current = rem;
          setMpTurnSecondsLeft(rem);
        }

        if (toastForNation && toastForNation.nationId === myNationId) {
          showToast(toastForNation.text, toastForNation.tone);
        }
        bump();
      },
      onPlayerAction: (_fromId, nationId, action) => {
        // Host executes client's action authoritatively on their own nationId!
        const st = stateRef.current;
        const room = mpRoomRef.current;
        if (!st || !room || room.hostId !== mpPlayerIdRef.current) return;
        const res = applyHumanAction(st, nationId, action);
        const urgent =
          action.kind === 'declare_war' ||
          action.kind === 'peace' ||
          action.kind === 'diplomacy' ||
          action.kind === 'trade_pact' ||
          action.kind === 'resource_trade' ||
          action.kind === 'purchase_province' ||
          action.kind === 'call_ally' ||
          action.kind === 'respond_offer';
        bump();
        scheduleHostSync(
          urgent || Boolean(res.message),
          res.message ? { nationId, text: res.message, tone: res.tone } : null,
        );
      },
      onAllReady: () => {
        const room = mpRoomRef.current;
        if (room && room.hostId === mpPlayerIdRef.current) {
          resolveTurnAuthoritative();
        }
      },
      onPlayerDisconnected: (_pid, nationId, name) => {
        const st = stateRef.current;
        if (st && Array.isArray(st.humanNationIds)) {
          st.humanNationIds = st.humanNationIds.filter((id) => id !== nationId);
        }
        showToast(`${name} bağlantısı koptu — ülkesini geçici olarak AI devraldı!`, 'err');
        bump();
      },
      onPlayerReconnected: (pid, nationId, name) => {
        const st = stateRef.current;
        const room = mpRoomRef.current;
        if (st && room && room.hostId === mpPlayerIdRef.current) {
          if (!Array.isArray(st.humanNationIds)) st.humanNationIds = [];
          if (nationId && nationId !== '__SPECTATOR__' && !st.humanNationIds.includes(nationId)) {
            st.humanNationIds.push(nationId);
          }
          mpClientRef.current?.syncState({ state: st, targetPlayerId: pid });
          showToast(
            nationId === '__SPECTATOR__'
              ? `${name} seyirci olarak katıldı!`
              : `${name} oyuna geri bağlandı!`,
            'ok',
          );
          bump();
        }
      },
      onSpectatorJoined: (room) => {
        mpRoomRef.current = room;
        setMpRoom(room);
        setMpError(null);
        showToast('Seyirci olarak odaya katıldın!', 'ok');
      },
      onKicked: (msg) => {
        mpRoomRef.current = null;
        setMpRoom(null);
        setMode('lobby');
        setMpError(msg);
        showToast(msg, 'err');
      },
      onPromotedHost: () => {
        const st = stateRef.current;
        const room = mpRoomRef.current;
        bump();
        if (st && room && room.inGame) {
          st.humanNationIds = room.players
            .filter((p) => p.connected && p.nationId)
            .map((p) => p.nationId);
          // Immediately re-broadcast authoritative state so all peers stay synchronized!
          mpLastSyncedVersionRef.current = versionRef.current;
          mpClientRef.current?.syncState({ state: st });
        }
        showToast('Yeni Oda Sahibi (Host) sensin — bağlantı devralındı!', 'ok');
      },
      onChat: (msg) => {
        setMpChatMessages((prev) => [...prev.slice(-49), msg]);
        if (!chatOpenRef.current) {
          setMpUnreadChat((n) => n + 1);
        }
      },
    });
  }, [bump, focusCameraOnNation, resolveTurnAuthoritative, scheduleHostSync, showToast]);

  // Auto-join from invite link or Launcher Multiplayer Hub!
  useEffect(() => {
    const inv = consumePendingInvite('imperium-ages');
    if (!inv) return;
    ensureMpConnected();
    const myName = readUnifiedPlayerName('imperium_mp_name', 'Hükümdar');
    mpClientRef.current?.joinRoomAtHost(
      inv.host ?? '',
      inv.code,
      myName,
      '',
      inv.password ?? '',
      Boolean(inv.spectator),
    );
  }, [ensureMpConnected]);

  // Server-Authoritative Multiplayer Turn Countdown Display (ZERO tab-sleep drift!)
  // The server (/ws/imperium) owns turnEndsAt and fires 'all_ready' to the host when time expires.
  useEffect(() => {
    if (mode !== 'playing' || !mpRoom || mpRoom.turnTimerSec <= 0) {
      mpTurnSecRef.current = null;
      setMpTurnSecondsLeft(null);
      return;
    }
    const updateRemaining = () => {
      const rem = mpClientRef.current?.getRemainingTurnSeconds(mpRoomRef.current) ?? null;
      if (rem !== null) {
        mpTurnSecRef.current = rem;
        setMpTurnSecondsLeft(rem);
      }
    };
    updateRemaining();
    const id = window.setInterval(updateRemaining, 250);
    return () => window.clearInterval(id);
  }, [mode, mpRoom?.code, mpRoom?.turnTimerSec, mpRoom?.turnEndsAt]);

  // Unified Action Dispatcher (Single-Player, Multiplayer Host, AND Multiplayer Guest!)
  const dispatchAction = useCallback(
    (action: ImperiumClientAction) => {
      const st = stateRef.current;
      if (!st) return;

      const room = mpRoomRef.current;
      const isMp = Boolean(room);
      const isHost = Boolean(room && room.hostId === mpPlayerIdRef.current);

      if (isMp && !isHost) {
        // Guest sends action to Host for authoritative execution + state broadcast
        mpClientRef.current?.sendAction(action);
        if (action.kind === 'peace') setPeaceWarId(null);
        return;
      }

      const res = applyHumanAction(st, st.playerNationId, action);
      if (res.ok) {
        playSound(res.sound);
        syncWarMusic(st);
        // Immediate diplomatic map visual pulses on war declaration or peace treaty!
        if (action.kind === 'declare_war') {
          const { byId: mapById } = getWorldMap();
          const pCap = mapById[st.nations[st.playerNationId]?.capitalId ?? ''];
          const tNat = st.nations[action.targetId];
          const tCap = tNat ? mapById[tNat.capitalId] : null;
          if (pCap && tCap) {
            animRef.current = {
              events: [
                {
                  kind: 'war_declare',
                  fromX: pCap.center[0],
                  fromY: pCap.center[1],
                  toX: tCap.center[0],
                  toY: tCap.center[1],
                  color: '#ef4444',
                  defenderColor: tNat?.color ?? '#f43f5e',
                  troops: 0,
                  provinceName: `${st.nations[st.playerNationId]?.name ?? ''} ⚔ ${tNat?.name ?? ''}`,
                },
              ],
              startMs: performance.now(),
              durationMs: animSpeedRef.current === 2 ? 550 : 950,
              stage2SfxPlayed: true,
              stage2Sound: 'none',
              shakeIntensity: 1.6,
            };
          }
        } else if (action.kind === 'peace') {
          setPeaceWarId(null);
          const { byId: mapById } = getWorldMap();
          const pCap = mapById[st.nations[st.playerNationId]?.capitalId ?? ''];
          const tNat = st.nations[action.proposal.targetNationId];
          const tCap = tNat ? mapById[tNat.capitalId] : null;
          if (pCap && tCap) {
            animRef.current = {
              events: [
                {
                  kind: 'peace_sign',
                  fromX: pCap.center[0],
                  fromY: pCap.center[1],
                  toX: tCap.center[0],
                  toY: tCap.center[1],
                  color: '#fbbf24',
                  troops: 0,
                },
              ],
              startMs: performance.now(),
              durationMs: animSpeedRef.current === 2 ? 550 : 950,
              stage2SfxPlayed: true,
              stage2Sound: 'none',
              shakeIntensity: 0,
            };
          }
        }
        if (
          (action.kind === 'disband' || action.kind === 'march') &&
          moveFromRef.current &&
          (st.provinces[moveFromRef.current]?.armies ?? 0) <= 0
        ) {
          setMoveFromProvId(null);
        }
        if (res.annexed || res.formed || res.allied) {
          syncGlobalStats({
            warsWon: res.annexed ? 1 : 0,
            annexed: res.annexed,
            formed: res.formed,
            allied: res.allied,
          });
        }
        if (res.message) showToast(res.message, res.tone);
        bump();
        if (isMp && isHost) {
          const urgent =
            action.kind === 'declare_war' ||
            action.kind === 'peace' ||
            action.kind === 'diplomacy' ||
            action.kind === 'trade_pact' ||
            action.kind === 'resource_trade' ||
            action.kind === 'purchase_province' ||
            action.kind === 'call_ally' ||
            action.kind === 'respond_offer';
          scheduleHostSync(urgent);
        }
      } else if (res.message) {
        showToast(res.message, 'err');
      }
    },
    [bump, scheduleHostSync, showToast, syncGlobalStats, syncWarMusic],
  );

  // Start Single-Player Campaign
  const handleStartCampaign = useCallback(
    (
      scenarioId: ScenarioId,
      nationId: string,
      difficulty: DifficultyLevel,
      aiAggression: AiAggression,
    ) => {
      if (mpRoomRef.current) {
        mpClientRef.current?.leaveRoom();
        mpRoomRef.current = null;
        setMpRoom(null);
      }
      const fresh = createNewCampaign(scenarioId, nationId, difficulty, aiAggression);
      stateRef.current = fresh;
      setMode('playing');
      setSelectedProvId(fresh.nations[fresh.playerNationId]?.capitalId ?? null);
      setMoveFromProvId(null);
      setAutoTurn(false);
      setEmpireModalOpen(false);
      setPeaceWarId(null);
      setVictoryDismissed(false);
      setDefeatDismissed(false);
      focusCameraOnNation(fresh.playerNationId, 1.55);
      syncWarMusic(fresh);
      imperiumAudio.startAmbientMusic();
      imperiumAudio.playFanfare();
      syncGlobalStats();
      bump();
    },
    [bump, focusCameraOnNation, syncGlobalStats, syncWarMusic],
  );

  // Start Custom Scenario Campaign from Scenario Editor
  const handleStartCustomCampaign = useCallback(
    (
      def: CustomScenarioDef,
      nationId: string,
      difficulty: DifficultyLevel,
      aiAggression: AiAggression,
    ) => {
      if (mpRoomRef.current) {
        mpClientRef.current?.leaveRoom();
        mpRoomRef.current = null;
        setMpRoom(null);
      }
      const fresh = createCustomCampaign(def, nationId, difficulty, aiAggression);
      stateRef.current = fresh;
      setMode('playing');
      setSelectedProvId(fresh.nations[fresh.playerNationId]?.capitalId ?? null);
      setMoveFromProvId(null);
      setAutoTurn(false);
      setEmpireModalOpen(false);
      setPeaceWarId(null);
      setVictoryDismissed(false);
      setDefeatDismissed(false);
      focusCameraOnNation(fresh.playerNationId, 1.55);
      syncWarMusic(fresh);
      imperiumAudio.startAmbientMusic();
      imperiumAudio.playFanfare();
      syncGlobalStats();
      bump();
    },
    [bump, focusCameraOnNation, syncGlobalStats, syncWarMusic],
  );

  // Start Multiplayer Campaign (called by Host in MultiplayerLobby)
  const handleStartMpCampaign = useCallback((initialState: ImperiumGameState) => {
    mpClientRef.current?.startMatch(initialState);
  }, []);

  const handleLoadSave = useCallback(
    (loadedState: ImperiumGameState) => {
      if (mpRoomRef.current) {
        mpClientRef.current?.leaveRoom();
        mpRoomRef.current = null;
        setMpRoom(null);
      }
      loadedState.humanNationIds = undefined;
      stateRef.current = loadedState;
      setMode('playing');
      setSelectedProvId(loadedState.nations[loadedState.playerNationId]?.capitalId ?? null);
      setMoveFromProvId(null);
      setAutoTurn(false);
      setEmpireModalOpen(false);
      setPeaceWarId(null);
      setVictoryDismissed(false);
      setDefeatDismissed(false);
      focusCameraOnNation(loadedState.playerNationId, 1.7);
      syncWarMusic(loadedState);
      imperiumAudio.startAmbientMusic();
      imperiumAudio.playCoin();
      showToast('Kayıtlı kampanya yüklendi!', 'ok');
      bump();
    },
    [bump, focusCameraOnNation, showToast, syncWarMusic],
  );

  const handleBackToLobby = useCallback(() => {
    flushPendingPlayTime();
    imperiumAudio.stopMusic();
    setAutoTurn(false);
    setChatOpen(false);
    if (mpRoomRef.current) {
      mpClientRef.current?.leaveRoom();
      mpRoomRef.current = null;
      setMpRoom(null);
    }
    setMode('lobby');
    setSaveData(loadImperiumSave());
  }, [flushPendingPlayTime]);

  // Cleanup music, timers, WS, play-time & offscreen map caches on unmount
  useEffect(() => {
    return () => {
      flushPendingPlayTime();
      imperiumAudio.stopMusic();
      mpClientRef.current?.disconnect();
      disposeWorldMapCache();
      disposeTimelapseCache();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (mpSyncThrottleRef.current !== null) window.clearTimeout(mpSyncThrottleRef.current);
    };
  }, [flushPendingPlayTime]);

  // RAM-only play-time tracking: flush ONLY on visibilitychange (document.hidden), pagehide, turn end, save, or unmount!
  useEffect(() => {
    if (mode !== 'playing') {
      playSessionStartMsRef.current = null;
      return;
    }
    playSessionStartMsRef.current = document.hidden ? null : Date.now();

    const onVisibilityChange = () => {
      if (document.hidden) {
        flushPendingPlayTime();
        playSessionStartMsRef.current = null;
      } else if (modeRef.current === 'playing') {
        playSessionStartMsRef.current = Date.now();
      }
    };
    const onPageHide = () => {
      flushPendingPlayTime();
      playSessionStartMsRef.current = null;
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      flushPendingPlayTime();
      playSessionStartMsRef.current = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [mode, flushPendingPlayTime]);

  const handleToggleTurnReady = useCallback(() => {
    const room = mpRoomRef.current;
    if (!room) return;
    const me = room.players.find((p) => p.id === mpPlayerIdRef.current);
    mpClientRef.current?.setTurnReady(!me?.turnReady);
  }, []);

  // Auto-turn interval (Single-Player only)
  useEffect(() => {
    if (!autoTurn || mode !== 'playing' || mpRoom) return;
    const id = window.setInterval(() => {
      const st = stateRef.current;
      if (!st || st.activeEvent || empireModalOpen || peaceWarId) return;
      if (st.nations[st.playerNationId]?.eliminated) {
        setAutoTurn(false);
        return;
      }
      resolveTurnAuthoritative();
    }, 950);
    return () => window.clearInterval(id);
  }, [autoTurn, mode, mpRoom, empireModalOpen, peaceWarId, resolveTurnAuthoritative]);

  // Keyboard shortcuts
  useEffect(() => {
    if (mode !== 'playing') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const key = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        keysRef.current.add(key);
        return;
      }

      if (key === 'h') {
        setHotkeysOpen((v) => !v);
        return;
      }
      // Undo last pending march order (Z or Ctrl+Z)
      if (key === 'z' && !empireModalOpen && !armyModalOpen && !peaceWarId) {
        const st = stateRef.current;
        if (st) {
          const myOrders = st.pendingOrders.filter((o) => o.nationId === st.playerNationId);
          const lastOrd = myOrders[myOrders.length - 1];
          if (lastOrd) {
            e.preventDefault();
            dispatchAction({ kind: 'cancel_march', orderId: lastOrd.id });
            showToast('Son yürüyüş emri geri alındı.', 'ok');
          }
        }
        return;
      }
      if (key === 'r' && !empireModalOpen && !armyModalOpen && !peaceWarId) {
        const st = stateRef.current;
        const sel = selectedProvRef.current;
        if (st && sel) {
          const ps = st.provinces[sel];
          const pl = st.nations[st.playerNationId];
          if (ps && pl && ps.ownerId === st.playerNationId && ps.controllerId === st.playerNationId) {
            const maxAmt = Math.max(50, Math.min(20000, pl.manpower, Math.floor(pl.treasury / 4.5)));
            setPendingInvestDraft(null);
            setPendingMoveDraft(null);
            setPendingRecruitDraft({ provId: sel, amount: Math.min(500, maxAmt), maxAmount: maxAmt });
            return;
          }
        }
      }
      if (key === 'i' && !empireModalOpen && !armyModalOpen && !peaceWarId) {
        const st = stateRef.current;
        const sel = selectedProvRef.current;
        if (st && sel) {
          const ps = st.provinces[sel];
          const pl = st.nations[st.playerNationId];
          if (ps && pl && ps.ownerId === st.playerNationId && ps.controllerId === st.playerNationId) {
            const maxGold = Math.max(50, Math.min(5000, Math.floor(pl.treasury)));
            setPendingRecruitDraft(null);
            setPendingMoveDraft(null);
            setPendingInvestDraft({ provId: sel, amount: Math.min(250, maxGold), maxAmount: maxGold });
            return;
          }
        }
      }
      if (key === 'escape') {
        if (pendingRecruitDraftRef.current) { setPendingRecruitDraft(null); return; }
        if (pendingInvestDraftRef.current) { setPendingInvestDraft(null); return; }
        setCountryInfoNationId(null);
      }
      if (key === 'enter') {
        const rDraft = pendingRecruitDraftRef.current;
        if (rDraft) {
          dispatchAction({ kind: 'recruit', provId: rDraft.provId, amount: rDraft.amount });
          setPendingRecruitDraft(null);
          return;
        }
        const iDraft = pendingInvestDraftRef.current;
        if (iDraft) {
          dispatchAction({ kind: 'invest', provId: iDraft.provId, customCost: iDraft.amount });
          setPendingInvestDraft(null);
          return;
        }
      }
      if (key === 'm' && !empireModalOpen && !armyModalOpen && !peaceWarId) {
        const st = stateRef.current;
        const sel = selectedProvRef.current;
        if (moveFromRef.current) {
          setMoveFromProvId(null);
          setPendingMoveDraft(null);
        } else if (st && sel) {
          const prov = st.provinces[sel];
          if (prov && prov.controllerId === st.playerNationId && prov.armies > 0) {
            setMoveFromProvId(sel);
            showToast('Hedef şehre tıkla [M: İptal]', 'ok');
          } else {
            showToast('Seçili şehirde hareket ettirilecek askerin yok!', 'err');
          }
        }
        return;
      }

      if (e.key === 'Enter' && pendingMoveDraftRef.current) {
        e.preventDefault();
        const d = pendingMoveDraftRef.current;
        dispatchAction({ kind: 'march', fromId: d.fromId, toId: d.toId, troops: d.amount });
        setPendingMoveDraft(null);
        setMoveFromProvId(null);
        return;
      }

      if (e.code === 'Space') {
        if (stateRef.current?.activeEvent) {
          e.preventDefault();
          return;
        }
        if (skipActiveAnimation()) {
          e.preventDefault();
          return;
        }
        if (!empireModalOpen && !armyModalOpen && !peaceWarId && !pendingMoveDraftRef.current) {
          e.preventDefault();
          if (mpRoomRef.current) handleToggleTurnReady();
          else resolveTurnAuthoritative();
        }
      } else if (e.key === 'Escape') {
        if (pendingMoveDraftRef.current) {
          setPendingMoveDraft(null);
          setMoveFromProvId(null);
        } else if (peaceWarId) setPeaceWarId(null);
        else if (armyModalOpen) setArmyModalOpen(false);
        else if (empireModalOpen) setEmpireModalOpen(false);
        else if (moveFromRef.current) setMoveFromProvId(null);
        else setSelectedProvId(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [mode, empireModalOpen, armyModalOpen, peaceWarId, resolveTurnAuthoritative, handleToggleTurnReady, dispatchAction, showToast, skipActiveAnimation]);

  // On-Demand / Dirty-Flag 60 FPS Canvas Loop
  useEffect(() => {
    if (mode !== 'playing') return;
    let raf = 0;
    let lastTs = performance.now();
    let lastPulseDrawMs = 0;
    dirtyRef.current = true;

    const onResize = () => {
      dirtyRef.current = true;
    };
    window.addEventListener('resize', onResize);

    const frame = (ts: number) => {
      if (document.hidden) {
        lastTs = ts;
        raf = window.requestAnimationFrame(frame);
        return;
      }
      try {
        const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) * 0.001));
        lastTs = ts;

        const keys = keysRef.current;
        if (keys.size > 0) {
          const speed = (680 / cameraRef.current.zoom) * dt;
          if (keys.has('w') || keys.has('arrowup')) cameraRef.current.y -= speed;
          if (keys.has('s') || keys.has('arrowdown')) cameraRef.current.y += speed;
          if (keys.has('a') || keys.has('arrowleft')) cameraRef.current.x -= speed;
          if (keys.has('d') || keys.has('arrowright')) cameraRef.current.x += speed;
          cameraRef.current.x = clamp(cameraRef.current.x, 40, MAP_W - 40);
          cameraRef.current.y = clamp(cameraRef.current.y, 40, MAP_H - 40);
          dirtyRef.current = true;
        }

        const elapsed = ts - animRef.current.startMs;
        const animActive =
          animRef.current.events.length > 0 && elapsed < animRef.current.durationMs;
        const pulseTick = moveFromRef.current !== null && ts - lastPulseDrawMs >= 55;

        // Trigger Stage 2 combat/capture/nuke SFX right when clashes ignite (~40% progress)!
        if (animActive && !animRef.current.stage2SfxPlayed) {
          const p = clamp(elapsed / animRef.current.durationMs, 0, 1);
          if (p >= 0.4) {
            animRef.current.stage2SfxPlayed = true;
            const s2 = animRef.current.stage2Sound;
            if (s2 === 'nuke') imperiumAudio.playNuke();
            else if (s2 === 'capture') imperiumAudio.playCapture();
            else if (s2 === 'clash') imperiumAudio.playBattleClash();
          }
        }

        const needsDraw = dirtyRef.current || animActive || pulseTick;
        if (needsDraw) {
          dirtyRef.current = false;
          if (pulseTick) lastPulseDrawMs = ts;
          const canvas = canvasRef.current;
          const st = stateRef.current;
          if (canvas && st) {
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
              const animProgress = animActive
                ? clamp(elapsed / animRef.current.durationMs, 0, 1)
                : 0;
              // Subtle micro camera shake during Stage 2 on nukes / capital falls / heavy battles
              let shakeX = 0;
              let shakeY = 0;
              if (animActive && animRef.current.shakeIntensity > 0 && animProgress >= 0.38 && animProgress <= 0.78) {
                const decay = 1 - (animProgress - 0.38) / 0.4;
                const amp = animRef.current.shakeIntensity * decay;
                shakeX = Math.sin(ts * 0.085) * amp;
                shakeY = Math.cos(ts * 0.11) * amp * 0.85;
              }
              ctx.save();
              ctx.scale(dpr, dpr);
              renderWorldMap(ctx, rect.width, rect.height, {
                state: st,
                stateVersion: versionRef.current,
                camera: cameraRef.current,
                mapMode: mapModeRef.current,
                selectedProvId: selectedProvRef.current,
                hoveredProvId: hoveredProvRef.current,
                moveFromProvId: moveFromRef.current,
                animEvents: animActive ? animRef.current.events : [],
                animProgress,
                timeSec: ts * 0.001,
                peacePreviewAllocations: peaceWarIdRef.current ? peaceAllocationsRef.current : undefined,
                cameraShakeX: shakeX,
                cameraShakeY: shakeY,
              });
              ctx.restore();
            }
          }
        }
      } catch {
        // Defensive guard
      }
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [mode]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 0 || e.button === 1) {
      dragRef.current = {
        active: true,
        sx: e.clientX,
        sy: e.clientY,
        cx: cameraRef.current.x,
        cy: cameraRef.current.y,
        moved: false,
      };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.sx;
      const dy = e.clientY - dragRef.current.sy;
      if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
      cameraRef.current.x = clamp(dragRef.current.cx - dx / cameraRef.current.zoom, 40, MAP_W - 40);
      cameraRef.current.y = clamp(dragRef.current.cy - dy / cameraRef.current.zoom, 40, MAP_H - 40);
      dirtyRef.current = true;
      return;
    }

    const nowMs = performance.now();
    if (nowMs - lastHoverHitAtRef.current < 24) return;
    lastHoverHitAtRef.current = nowMs;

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
      updateHoverBadge(hit);
    }
  };

  const executeMarch = useCallback(
    (fromId: string, toId: string) => {
      const st = stateRef.current;
      if (!st) return;
      const fromProv = st.provinces[fromId];
      if (!fromProv || fromProv.armies <= 0) {
        showToast('Bu şehirde hareket edecek asker yok.', 'err');
        return;
      }
      const sendCount = Math.max(1, Math.floor((fromProv.armies * marchPercent) / 100));
      dispatchAction({ kind: 'march', fromId, toId, troops: sendCount });
    },
    [marchPercent, showToast, dispatchAction],
  );

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved || e.button !== 0) return;

    // Instant click-to-skip when a turn animation is playing (without losing click responsiveness)
    if (isAnimPlaying()) {
      skipActiveAnimation();
      return;
    }

    const canvas = canvasRef.current;
    const st = stateRef.current;
    if (!canvas || !st) return;
    const rect = canvas.getBoundingClientRect();

    const [wx, wy] = screenToWorld(
      e.clientX - rect.left,
      e.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
    );
    const hitRaw = hitTestProvince(wx, wy)?.id ?? null;
    const hit = moveFromRef.current && !hitRaw ? (findNearestSeaZone(wx, wy)?.id ?? null) : hitRaw;

    // AoH2 Multi-Recipient Live Peace Conference Map Picking: click ANY enemy province to assign to active recipient!
    if (peaceWarIdRef.current && hitRaw && st.provinces[hitRaw]) {
      const war = st.wars.find((w) => w.id === peaceWarIdRef.current);
      if (war) {
        const enemyId = war.attackerId === st.playerNationId ? war.defenderId : war.attackerId;
        if (st.provinces[hitRaw].ownerId === enemyId) {
          const recId = peaceActiveRecipientRef.current || st.playerNationId;
          setPeaceAllocations((prev) => {
            const next = { ...prev };
            if (next[hitRaw] === recId) delete next[hitRaw];
            else next[hitRaw] = recId;
            return next;
          });
          dirtyRef.current = true;
          return;
        }
      }
    }

    if (moveFromRef.current && hit && hit !== moveFromRef.current) {
      const fromProv = st.provinces[moveFromRef.current];
      if (fromProv && fromProv.controllerId === st.playerNationId && fromProv.armies > 0) {
        const defaultAmt = Math.max(1, Math.round((fromProv.armies * marchPercent) / 100));
        setPendingMoveDraft({
          fromId: moveFromRef.current,
          toId: hit,
          amount: defaultAmt,
          maxTroops: fromProv.armies,
        });
      }
      setMoveFromProvId(null);
      return;
    }

    setPendingMoveDraft(null);
    setMoveFromProvId(null);
    setSelectedProvId(hit);
    // Live Country Menu switching: if Country Menu is open and user clicks another nation's city, switch to it!
    if (hit && st.provinces[hit] && !st.provinces[hit].isSea) {
      setCountryInfoNationId((prev) => (prev ? st.provinces[hit].ownerId : null));
    }
  };

  // Fast Right-Click Controls:
  // - Right-Click: instant march/attack/sea-landing to target (auto BFS multi-turn route!)
  // - Shift + Right-Click: instant 50% army split to target!
  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    const st = stateRef.current;
    if (!canvas || !st) return;

    const sourceId = moveFromRef.current ?? selectedProvRef.current;
    if (!sourceId) return;
    const sourceProv = st.provinces[sourceId];
    if (!sourceProv || sourceProv.controllerId !== st.playerNationId || sourceProv.armies <= 0) {
      setMoveFromProvId(null);
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const [wx, wy] = screenToWorld(
      e.clientX - rect.left,
      e.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
    );
    const hitRaw = hitTestProvince(wx, wy)?.id ?? null;
    // Allow right-clicking open ocean to automatically embark onto the nearest sea zone!
    const targetId = hitRaw ?? (findNearestSeaZone(wx, wy)?.id ?? null);
    if (targetId && targetId !== sourceId) {
      const pct = e.shiftKey ? 50 : marchPercent;
      const sendTroops = Math.max(1, Math.floor((sourceProv.armies * pct) / 100));
      setPendingMoveDraft(null);
      setMoveFromProvId(null);
      dispatchAction({ kind: 'march', fromId: sourceId, toId: targetId, troops: sendTroops });
    } else {
      setMoveFromProvId(null);
    }
  };

  // Double-Click own city -> instant quick Recruit draft bar!
  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const st = stateRef.current;
    if (!canvas || !st) return;
    const rect = canvas.getBoundingClientRect();
    const [wx, wy] = screenToWorld(
      e.clientX - rect.left,
      e.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
    );
    const hitId = hitTestProvince(wx, wy)?.id ?? null;
    if (!hitId) return;
    const ps = st.provinces[hitId];
    const pl = st.nations[st.playerNationId];
    if (ps && pl && ps.ownerId === st.playerNationId && ps.controllerId === st.playerNationId) {
      setSelectedProvId(hitId);
      const maxAmt = Math.max(50, Math.min(20000, Math.floor(pl.manpower), Math.floor(pl.treasury / 4.5)));
      setPendingInvestDraft(null);
      setPendingMoveDraft(null);
      setPendingRecruitDraft({ provId: hitId, amount: Math.min(500, maxAmt), maxAmount: maxAmt });
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const [beforeX, beforeY] = screenToWorld(mx, my, cameraRef.current, rect.width, rect.height);
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    const nextZoom = clamp(cameraRef.current.zoom * factor, 0.24, 12.0);
    cameraRef.current.zoom = nextZoom;

    const [afterX, afterY] = screenToWorld(mx, my, cameraRef.current, rect.width, rect.height);
    cameraRef.current.x = clamp(cameraRef.current.x + (beforeX - afterX), 40, MAP_W - 40);
    cameraRef.current.y = clamp(cameraRef.current.y + (beforeY - afterY), 40, MAP_H - 40);
    dirtyRef.current = true;
  };

  const handleSaveToSlot = (slotId: 1 | 2 | 3) => {
    const st = stateRef.current;
    if (!st) return;
    const { save: updated, ok } = saveCampaignToSlot(slotId, st, consumePendingPlayTime());
    setSaveData(updated);
    if (ok) {
      imperiumAudio.playCoin();
      showToast(`Kampanya Yuva ${slotId} üzerine kaydedildi!`, 'ok');
    } else {
      showToast('Tarayıcı depolama alanı dolu! Eski bir kayıt yuvasını silip tekrar dene.', 'err');
    }
  };

  if (mode === 'lobby' || !stateRef.current) {
    return (
      <ScenarioLobby
        onStartCampaign={handleStartCampaign}
        onStartCustomCampaign={handleStartCustomCampaign}
        onLoadSave={handleLoadSave}
        mpClient={mpClientRef.current!}
        mpConnected={mpConnected}
        mpPlayerId={mpPlayerId}
        mpPingMs={mpPingMs}
        mpRoom={mpRoom}
        mpPublicRooms={mpPublicRooms}
        mpLocalHost={mpLocalHost}
        mpError={mpError}
        mpChatMessages={mpChatMessages}
        onOpenMpTab={ensureMpConnected}
        onStartMpCampaign={handleStartMpCampaign}
      />
    );
  }

  const state = stateRef.current;
  const { byId } = getWorldMap();
  const playerPendingOrders = state.pendingOrders.filter(
    (o) => o.nationId === state.playerNationId,
  );

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0B1220] select-none">
      <TopBar
        state={state}
        stateVersion={version}
        mapMode={mapMode}
        autoTurn={autoTurn}
        saveData={saveData}
        onChangeMapMode={setMapMode}
        onNextTurn={resolveTurnAuthoritative}
        onToggleAutoTurn={() => setAutoTurn((v) => !v)}
        onOpenEmpire={(tab) => {
          setEmpireInitialTab(tab ?? 'economy');
          setEmpireModalOpen(true);
        }}
        onOpenPeace={(warId) => {
          setPeaceAllocations({});
          setPeaceActiveRecipientId(state.playerNationId);
          setPeaceDemandVassal(false);
          setPeaceDemandReparations(false);
          setPeaceWarId(warId);
        }}
        onOpenCountryMenu={() =>
          setCountryInfoNationId((prev) => (prev === state.playerNationId ? null : state.playerNationId))
        }
        onOpenHotkeys={() => setHotkeysOpen(true)}
        onOpenGreatPowers={() => setGreatPowersOpen(true)}
        onOpenCouncil={() => setCouncilOpen(true)}
        onOpenLedger={() => setLedgerOpen(true)}
        onOpenTimelapse={() => setTimelapseOpen(true)}
        onSelectNationSearch={(nid) => {
          setCountryInfoNationId(nid);
          focusCameraOnNation(nid, 1.85);
        }}
        onOpenArmies={() => setArmyModalOpen(true)}
        onOpenDiplomacy={() => {
          const activeWar = state.wars.find(
            (w) => w.attackerId === state.playerNationId || w.defenderId === state.playerNationId,
          );
          if (activeWar) {
            const enemyId =
              activeWar.attackerId === state.playerNationId ? activeWar.defenderId : activeWar.attackerId;
            setCountryInfoNationId(enemyId);
            focusCameraOnNation(enemyId, 1.85);
            return;
          }
          const pendingOffer = state.incomingOffers.find(
            (o) => (o.toNationId ?? state.playerNationId) === state.playerNationId,
          );
          if (pendingOffer) {
            setCountryInfoNationId(pendingOffer.fromNationId);
            focusCameraOnNation(pendingOffer.fromNationId, 1.85);
            return;
          }
          setCountryInfoNationId(state.playerNationId);
        }}
        onRespondOffer={(offerId, accept) =>
          dispatchAction({ kind: 'respond_offer', offerId, accept })
        }
        onSaveToSlot={handleSaveToSlot}
        onBackToLobby={handleBackToLobby}
        mpRoom={mpRoom}
        mpPlayerId={mpPlayerId}
        mpPingMs={mpPingMs}
        mpTurnSecondsLeft={mpTurnSecondsLeft}
        mpUnreadChat={mpUnreadChat}
        onToggleChat={() => {
          setChatOpen((v) => {
            if (!v) setMpUnreadChat(0);
            return !v;
          });
        }}
        onToggleTurnReady={handleToggleTurnReady}
        onForceNextTurn={resolveTurnAuthoritative}
      />

      {/* Interactive Fullscreen World Map */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            dragRef.current.active = false;
            if (hoveredProvRef.current !== null) {
              hoveredProvRef.current = null;
              dirtyRef.current = true;
              updateHoverBadge(null);
            }
          }}
          onContextMenu={handleContextMenu}
          onDoubleClick={handleDoubleClick}
          onWheel={handleWheel}
          className={`h-full w-full ${
            moveFromProvId ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
          }`}
        />

        {/* Toast Notification */}
        {toast && (
          <div
            className={`pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-xl border px-4 py-2 text-xs font-semibold shadow-2xl backdrop-blur-md ${
              toast.tone === 'war'
                ? 'border-[#EF4444]/45 bg-[#1B1220]/95 text-rose-100'
                : toast.tone === 'err'
                  ? 'border-[#D4A351]/45 bg-[#1C1A24]/95 text-amber-100'
                  : 'border-white/[0.1] bg-[#131B2E]/95 text-slate-100'
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Pending March Orders Queue (Top-Left, shifts cleanly when Country Menu is open & collapsible) */}
        {playerPendingOrders.length > 0 && (
          pendingOrdersCollapsed ? (
            <button
              type="button"
              onClick={() => setPendingOrdersCollapsed(false)}
              title="Bekleyen Emirleri Genişlet"
              className={`pointer-events-auto absolute top-3 z-20 flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#131B2E]/95 px-3 py-1.5 text-[11px] font-semibold text-slate-100 shadow-lg backdrop-blur-md transition hover:border-[#D4A351]/40 ${
                countryInfoNationId ? 'left-[328px]' : 'left-4'
              }`}
            >
              <Navigation className="h-3.5 w-3.5 text-[#D4A351]" />
              <span>Bekleyen Emirler ({playerPendingOrders.length})</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>
          ) : (
            <div
              className={`pointer-events-auto absolute top-3 z-20 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-white/[0.08] bg-[#131B2E]/95 p-2.5 text-xs shadow-xl backdrop-blur-md transition-all ${
                countryInfoNationId ? 'left-[328px]' : 'left-4'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#D4A351]">
                <span className="flex items-center gap-1.5">
                  <Navigation className="h-3 w-3" /> Bekleyen Emirler ({playerPendingOrders.length})
                </span>
                <button
                  type="button"
                  onClick={() => setPendingOrdersCollapsed(true)}
                  title="Daralt"
                  className="rounded p-0.5 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="max-h-36 space-y-1 overflow-y-auto">
                {playerPendingOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-[#182235] px-2.5 py-1.5"
                  >
                    <span className="truncate text-[11px] text-slate-200">
                      {byId[ord.fromId]?.nameTr} → <strong className="text-white">{byId[ord.toId]?.nameTr}</strong>{' '}
                      <span className="font-mono text-[#D4A351] tabular-nums">({ord.troops.toLocaleString('tr-TR')})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => dispatchAction({ kind: 'cancel_march', orderId: ord.id })}
                      title="Emri İptal Et"
                      className="rounded p-0.5 text-slate-400 transition hover:bg-[#EF4444]/15 hover:text-[#EF4444]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )
        )}

        {/* Zero-Re-Render Hover Mini Tag (offset cleanly below Top-Right dock) */}
        <div
          ref={hoverWrapRef}
          style={{ display: 'none' }}
          className="pointer-events-none absolute right-4 top-14 z-10 items-center gap-2 rounded-xl border border-white/[0.08] bg-[#131B2E]/92 px-3 py-1.5 text-xs shadow-lg backdrop-blur-md"
        >
          <span ref={hoverDotRef} className="h-2.5 w-2.5 rounded-full border border-white/40" />
          <span ref={hoverNameRef} className="font-semibold text-white" />
          <span ref={hoverOwnerRef} className="text-slate-400" />
          <span ref={hoverArmyRef} className="items-center gap-0.5 font-mono font-semibold text-[#D4A351] tabular-nums" />
        </div>

        {/* Bottom-Center Army Move Slider Bar ([M] Shortcut or Right-Click) */}
        {pendingMoveDraft && (
          <div className="pointer-events-auto absolute bottom-5 left-1/2 z-30 w-[min(440px,calc(100vw-2rem))] -translate-x-1/2 rounded-xl border border-white/[0.1] bg-[#131B2E]/96 p-3.5 text-xs text-white shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                <Navigation className="h-3.5 w-3.5 text-[#D4A351]" />
                <span>{byId[pendingMoveDraft.fromId]?.nameTr}</span>
                <span className="text-slate-500">→</span>
                <span className="text-[#10B981]">{byId[pendingMoveDraft.toId]?.nameTr}</span>
              </div>
              <span className="font-mono text-sm font-bold text-[#D4A351] tabular-nums">
                {pendingMoveDraft.amount.toLocaleString('tr-TR')} /{' '}
                {pendingMoveDraft.maxTroops.toLocaleString('tr-TR')}
              </span>
            </div>

            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="range"
                min={1}
                max={pendingMoveDraft.maxTroops}
                value={pendingMoveDraft.amount}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(pendingMoveDraft.maxTroops, Number(e.target.value)));
                  setPendingMoveDraft((prev) => (prev ? { ...prev, amount: val } : null));
                  setMarchPercent(Math.round((val / pendingMoveDraft.maxTroops) * 100));
                }}
                className="h-1.5 flex-1 cursor-pointer accent-[#D4A351]"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {[25, 50, 75, 100].map((pct) => {
                  const val = Math.max(1, Math.round((pendingMoveDraft.maxTroops * pct) / 100));
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setPendingMoveDraft((prev) => (prev ? { ...prev, amount: val } : null));
                        setMarchPercent(pct);
                      }}
                      className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                        Math.abs(pendingMoveDraft.amount - val) <= 1
                          ? 'bg-[#D4A351] text-[#0B1120]'
                          : 'border border-white/[0.06] bg-[#182235] text-slate-200 hover:bg-white/[0.08]'
                      }`}
                    >
                      {pct === 100 ? 'Tümü' : `%${pct}`}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPendingMoveDraft(null)}
                  className="rounded-lg border border-white/[0.08] bg-[#182235] px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:bg-white/[0.08]"
                >
                  İptal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dispatchAction({
                      kind: 'march',
                      fromId: pendingMoveDraft.fromId,
                      toId: pendingMoveDraft.toId,
                      troops: pendingMoveDraft.amount,
                    });
                    setPendingMoveDraft(null);
                  }}
                  className="rounded-lg bg-[#D4A351] px-4 py-1.5 text-[11px] font-bold text-[#0B1120] transition hover:bg-[#E0B468]"
                >
                  Gönder
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Floating Recruit Bar ([R]) */}
        {pendingRecruitDraft && (
          <div className="pointer-events-auto absolute bottom-5 left-1/2 z-30 w-[390px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl border border-white/[0.1] bg-[#131B2E]/96 p-3.5 text-xs text-slate-100 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white">
                Asker Bas: {byId[pendingRecruitDraft.provId]?.nameTr ?? pendingRecruitDraft.provId}
              </span>
              <span className="font-mono font-bold text-[#D4A351] tabular-nums">
                {pendingRecruitDraft.amount.toLocaleString('tr-TR')} asker
              </span>
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="range"
                min={50}
                max={pendingRecruitDraft.maxAmount}
                step={50}
                value={pendingRecruitDraft.amount}
                onChange={(e) =>
                  setPendingRecruitDraft((p) => (p ? { ...p, amount: Number(e.target.value) } : null))
                }
                className="h-1.5 flex-1 cursor-pointer accent-[#D4A351]"
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {[25, 50, 75, 100].map((pct) => {
                  const val = Math.max(50, Math.round((pendingRecruitDraft.maxAmount * pct) / 100));
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setPendingRecruitDraft((p) => (p ? { ...p, amount: val } : null))}
                      className="rounded-lg border border-white/[0.06] bg-[#182235] px-2 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]"
                    >
                      {pct === 100 ? 'Maks' : `%${pct}`}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPendingRecruitDraft(null)}
                  className="rounded-lg border border-white/[0.08] bg-[#182235] px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:bg-white/[0.08]"
                >
                  İptal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dispatchAction({ kind: 'recruit', provId: pendingRecruitDraft.provId, amount: pendingRecruitDraft.amount });
                    setPendingRecruitDraft(null);
                  }}
                  className="rounded-lg bg-[#D4A351] px-4 py-1.5 text-[11px] font-bold text-[#0B1120] transition hover:bg-[#E0B468]"
                >
                  Asker Bas
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Floating Invest Bar ([I]) */}
        {pendingInvestDraft && (
          <div className="pointer-events-auto absolute bottom-5 left-1/2 z-30 w-[390px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl border border-white/[0.1] bg-[#131B2E]/96 p-3.5 text-xs text-slate-100 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white">
                Yatırım: {byId[pendingInvestDraft.provId]?.nameTr ?? pendingInvestDraft.provId}
              </span>
              <span className="font-mono font-bold text-[#10B981] tabular-nums">
                {pendingInvestDraft.amount.toLocaleString('tr-TR')} Altın
              </span>
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="range"
                min={50}
                max={pendingInvestDraft.maxAmount}
                step={25}
                value={pendingInvestDraft.amount}
                onChange={(e) =>
                  setPendingInvestDraft((p) => (p ? { ...p, amount: Number(e.target.value) } : null))
                }
                className="h-1.5 flex-1 cursor-pointer accent-[#10B981]"
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {[25, 50, 75, 100].map((pct) => {
                  const val = Math.max(50, Math.round((pendingInvestDraft.maxAmount * pct) / 100));
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setPendingInvestDraft((p) => (p ? { ...p, amount: val } : null))}
                      className="rounded-lg border border-white/[0.06] bg-[#182235] px-2 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]"
                    >
                      {pct === 100 ? 'Maks' : `%${pct}`}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPendingInvestDraft(null)}
                  className="rounded-lg border border-white/[0.08] bg-[#182235] px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:bg-white/[0.08]"
                >
                  İptal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dispatchAction({ kind: 'invest', provId: pendingInvestDraft.provId, customCost: pendingInvestDraft.amount });
                    setPendingInvestDraft(null);
                  }}
                  className="rounded-lg bg-[#10B981] px-4 py-1.5 text-[11px] font-bold text-[#0B1120] transition hover:bg-emerald-400"
                >
                  Yatır
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active [M] Move Mode Floating Hint */}
        {moveFromProvId && !pendingMoveDraft && (
          <div className="pointer-events-none absolute bottom-5 left-1/2 z-30 -translate-x-1/2 rounded-xl border border-[#D4A351]/45 bg-[#131B2E]/96 px-4 py-2 text-xs font-semibold text-slate-100 shadow-xl backdrop-blur-md">
            <span className="mr-2 rounded bg-[#D4A351] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0B1120]">
              M
            </span>
            <strong className="text-[#D4A351]">{byId[moveFromProvId]?.nameTr}</strong> şehrinden hedef şehre tıkla (İptal: ESC)
          </div>
        )}

        {/* Battle Summary Card for Latest Player Battle */}
        {(() => {
          const latestPlayerBattle = state.lastBattles.find(
            (b) => b.attackerId === state.playerNationId || b.defenderId === state.playerNationId,
          );
          if (!latestPlayerBattle || latestPlayerBattle.id === dismissedBattleId) return null;
          return (
            <BattleSummaryToast
              state={state}
              battle={latestPlayerBattle}
              onDismiss={() => setDismissedBattleId(latestPlayerBattle.id)}
            />
          );
        })()}

        {/* Top-Right Collapsible Dock (Wars / Routes / News) */}
        <RightStatusDock
          state={state}
          stateVersion={version}
          onOpenPeace={(warId) => setPeaceWarId(warId)}
          onFocusProvince={(provId) => {
            const g = byId[provId];
            if (g) {
              cameraRef.current = { x: clamp(g.center[0], 100, MAP_W - 100), y: clamp(g.center[1], 80, MAP_H - 80), zoom: Math.max(cameraRef.current.zoom, 2.2) };
              dirtyRef.current = true;
              setSelectedProvId(provId);
            }
          }}
        />

        {/* Selected Province Compact Floating Card (Bottom-Left) */}
        {selectedProvId && state.provinces[selectedProvId] && (
          <ProvincePanel
            state={state}
            stateVersion={version}
            provinceId={selectedProvId}
            offsetRight={Boolean(countryInfoNationId)}
            moveFromProvId={moveFromProvId}
            marchPercent={marchPercent}
            onChangeMarchPercent={setMarchPercent}
            onToggleMoveMode={setMoveFromProvId}
            onRecruit={(provId, amount) => dispatchAction({ kind: 'recruit', provId, amount })}
            onDisband={(provId, amount) => dispatchAction({ kind: 'disband', provId, amount })}
            onBuild={(provId, buildingId: BuildingId) =>
              dispatchAction({ kind: 'build', provId, buildingId })
            }
            onAssimilate={(provId) => dispatchAction({ kind: 'assimilate', provId })}
            onInvest={(provId, customCost) => dispatchAction({ kind: 'invest', provId, customCost })}
            onSeaMarch={(fromId, toId, troops) => dispatchAction({ kind: 'march', fromId, toId, troops })}
            onPlunder={(provId) => dispatchAction({ kind: 'plunder', provId })}
            onScorchedEarth={(provId) => dispatchAction({ kind: 'scorched_earth', provId })}
            onReleaseVassal={(provId) => dispatchAction({ kind: 'release_vassal', provId })}
            onSetSpecialization={(provId, spec) => dispatchAction({ kind: 'set_specialization', provId, spec })}
            onRebuildProvince={(provId) => dispatchAction({ kind: 'rebuild_province', provId })}
            onLaunchNuke={(targetProvId) => {
              dispatchAction({ kind: 'launch_nuke', targetProvId });
              const g = byId[targetProvId];
              if (g) {
                animRef.current = {
                  events: [{ kind: 'nuke', fromX: g.center[0], fromY: g.center[1], toX: g.center[0], toY: g.center[1], color: '#facc15', troops: 0, provinceName: g.nameTr }],
                  startMs: performance.now(),
                  durationMs: animSpeedRef.current === 2 ? 750 : 1450,
                  stage2SfxPlayed: true,
                  stage2Sound: 'none',
                  shakeIntensity: 3.8,
                };
              }
            }}
            onOpenDiplomacyWith={(nid) => {
              setCountryInfoNationId(nid);
            }}
            onDeclareWar={(targetId) => dispatchAction({ kind: 'declare_war', targetId })}
            onOpenPeaceWith={(warId) => setPeaceWarId(warId)}
            onClose={() => {
              setSelectedProvId(null);
              setMoveFromProvId(null);
            }}
          />
        )}

        {/* Bottom-Right Map Tools & Minimap */}
        <div className="pointer-events-auto absolute bottom-4 right-4 z-20 flex flex-col items-end gap-2">
          {mpRoom && chatOpen && (
            <ChatPanel
              messages={mpChatMessages}
              state={state}
              onSend={(txt) => mpClientRef.current?.sendChat(txt)}
              onClose={() => setChatOpen(false)}
            />
          )}

          {minimapOpen && (
            <Minimap
              state={state}
              stateVersion={versionRef.current}
              cameraRef={cameraRef}
              viewportSize={{
                w: canvasRef.current?.clientWidth ?? 1280,
                h: canvasRef.current?.clientHeight ?? 720,
              }}
              onJumpToWorld={(wx, wy) => {
                cameraRef.current.x = clamp(wx, 60, MAP_W - 60);
                cameraRef.current.y = clamp(wy, 60, MAP_H - 60);
                dirtyRef.current = true;
              }}
            />
          )}

          {/* Extra Map Modes Popover */}
          {mapModesMenuOpen && (
            <div className="flex flex-wrap items-center justify-end gap-1 rounded-xl border border-white/[0.08] bg-[#131B2E]/96 p-1.5 shadow-xl backdrop-blur-md">
              {(
                [
                  { id: 'population' as MapMode, label: 'Nüfus' },
                  { id: 'unrest' as MapMode, label: 'Huzursuzluk' },
                  { id: 'resources' as MapMode, label: 'Kaynak' },
                  { id: 'devastation' as MapMode, label: 'Tahribat' },
                ]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMapMode(m.id);
                    setMapModesMenuOpen(false);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    mapMode === m.id
                      ? 'border border-[#D4A351]/45 bg-[#D4A351]/15 text-[#D4A351]'
                      : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}

          {/* Sleek Reference-Matched Bottom-Right Tools Card */}
          <div className="rounded-xl border border-white/[0.08] bg-[#131B2E]/95 p-2 shadow-2xl backdrop-blur-md">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'political' as MapMode, label: 'Siyasi' },
                  { id: 'diplomacy' as MapMode, label: 'Diplomasi' },
                  { id: 'economy' as MapMode, label: 'Ekonomi' },
                ]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMapMode(m.id);
                    setMapModesMenuOpen(false);
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    mapMode === m.id
                      ? 'border border-[#D4A351]/45 bg-[#D4A351]/15 text-[#D4A351]'
                      : 'border border-transparent bg-[#182235] text-slate-300 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  {mapMode === m.id && <span className="h-1.5 w-1.5 rounded-full bg-[#D4A351]" />}
                  {m.label}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setMapModesMenuOpen((v) => !v)}
                title="Diğer Harita Modları (Nüfus, Huzursuzluk, Kaynak, Tahribat)"
                className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                  mapModesMenuOpen || ['population', 'unrest', 'resources', 'devastation'].includes(mapMode)
                    ? 'border-[#D4A351]/45 bg-[#D4A351]/15 text-[#D4A351]'
                    : 'border-white/[0.06] bg-[#182235] text-slate-300 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                +
              </button>

              <span className="mx-0.5 h-4 w-px bg-white/[0.08]" />

              <button
                type="button"
                onClick={() => setAnimSpeed((v) => (v === 1 ? 2 : 1))}
                title="Tur Animasyon Hızı (1x Sinematik / 2x Hızlı)"
                className={`rounded-lg border px-2 py-1 font-mono text-[11px] font-bold transition ${
                  animSpeed === 2
                    ? 'border-[#D4A351]/50 bg-[#D4A351] text-[#0B1120]'
                    : 'border-white/[0.06] bg-[#182235] text-slate-200 hover:bg-white/[0.08]'
                }`}
              >
                {animSpeed}x
              </button>

              <span className="mx-0.5 h-4 w-px bg-white/[0.08]" />

              <button
                type="button"
                onClick={() => {
                  cameraRef.current.zoom = clamp(cameraRef.current.zoom * 1.32, 0.24, 12.0);
                  dirtyRef.current = true;
                }}
                title="Yakınlaştır"
                className="rounded-lg p-1 text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  cameraRef.current.zoom = clamp(cameraRef.current.zoom * 0.76, 0.24, 12.0);
                  dirtyRef.current = true;
                }}
                title="Uzaklaştır"
                className="rounded-lg p-1 text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => focusCameraOnNation(state.playerNationId, 2.2)}
                title="Başkente Odaklan"
                className="rounded-lg p-1 text-[#D4A351] transition hover:bg-white/[0.08]"
              >
                <Crosshair className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  cameraRef.current = { x: MAP_W * 0.5, y: MAP_H * 0.45, zoom: 0.36 };
                  dirtyRef.current = true;
                }}
                title="Tüm Dünya"
                className="rounded-lg p-1 text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
              >
                <Compass className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMinimapOpen((v) => !v)}
                title={minimapOpen ? 'Mini Haritayı Gizle' : 'Mini Haritayı Göster'}
                className={`rounded-lg p-1 transition ${
                  minimapOpen
                    ? 'bg-[#D4A351]/15 text-[#D4A351]'
                    : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-1.5 border-t border-white/[0.06] pt-1 text-center text-[10px] text-slate-400">
              Sağ Tık: Yürü/Saldır • Shift+Sağ Tık: %50 Böl • Z: Geri Al
            </div>
          </div>
        </div>
      </div>

      {hotkeysOpen && <HotkeysModal onClose={() => setHotkeysOpen(false)} />}

      {greatPowersOpen && (
        <GreatPowersModal
          state={state}
          onSelectNation={(nid) => setCountryInfoNationId(nid)}
          onClose={() => setGreatPowersOpen(false)}
        />
      )}

      {councilOpen && (
        <GlobalCouncilModal
          state={state}
          onVote={(vote) => {
            dispatchAction({ kind: 'vote_council', vote });
          }}
          onClose={() => setCouncilOpen(false)}
        />
      )}

      {ledgerOpen && (
        <LedgerModal
          state={state}
          stateVersion={version}
          onSelectNation={(nid) => {
            setCountryInfoNationId(nid);
            focusCameraOnNation(nid, 1.85);
          }}
          onClose={() => setLedgerOpen(false)}
        />
      )}

      {/* Historical / Chain Event Decision Modal */}
      {state.activeEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060A14]/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0F172A] p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#D4A351]">
              <ScrollText className="h-4 w-4" />
              Tarihî Olay • {state.year}
            </div>
            <h3 className="mt-1.5 text-lg font-bold text-white">
              {state.activeEvent.title}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              {state.activeEvent.description}
            </p>
            <div className="mt-4 space-y-2">
              {state.activeEvent.choices.map((ch, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    resolveHistoricalEvent(state, ch);
                    imperiumAudio.playCoin();
                    bump();
                  }}
                  className="flex w-full flex-col rounded-xl border border-white/[0.08] bg-[#182235] px-4 py-2.5 text-left transition hover:border-[#D4A351]/50 hover:bg-[#1E2A42]"
                >
                  <span className="text-xs font-semibold text-white">{ch.label}</span>
                  <span className="mt-0.5 text-[11px] font-medium text-[#D4A351]">{ch.effectText}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {timelapseOpen && <TimelapseModal state={state} onClose={() => setTimelapseOpen(false)} />}

      {state.victoryAchieved && !victoryDismissed && (
        <WorldConquestModal
          state={state}
          onOpenTimelapse={() => {
            setVictoryDismissed(true);
            setTimelapseOpen(true);
          }}
          onContinue={() => setVictoryDismissed(true)}
        />
      )}

      {countryInfoNationId && state.nations[countryInfoNationId] && (
        <CountryInfoModal
          state={state}
          stateVersion={version}
          nationId={countryInfoNationId}
          onOpenEmpire={(tab) => {
            setEmpireInitialTab(tab ?? 'economy');
            setEmpireModalOpen(true);
          }}
          onDiplomacyAction={(targetId, action) =>
            dispatchAction({ kind: 'diplomacy', targetId, action })
          }
          onTradePact={(targetId) => dispatchAction({ kind: 'trade_pact', targetId })}
          onToggleEmbargo={(targetId) => dispatchAction({ kind: 'toggle_embargo', targetId })}
          onUltimatum={(targetId, demandKind) =>
            dispatchAction({ kind: 'ultimatum_demand', targetId, demandKind })
          }
          onDeclareWar={(targetId) => dispatchAction({ kind: 'declare_war', targetId })}
          onOpenPeace={(warId) => {
            setPeaceAllocations({});
            setPeaceActiveRecipientId(state.playerNationId);
            setPeaceDemandVassal(false);
            setPeaceDemandReparations(false);
            setPeaceWarId(warId);
          }}
          onCallAlly={(allyId, enemyId) => dispatchAction({ kind: 'call_ally', allyId, enemyId })}
          onBuildNuke={() => dispatchAction({ kind: 'build_nuke' })}
          onUpgradeModernization={() => dispatchAction({ kind: 'modernize_army' })}
          onNationalDevelopment={() => dispatchAction({ kind: 'national_dev' })}
          onSendEconomicAid={(targetId) => dispatchAction({ kind: 'economic_aid', targetId })}
          onToggleSpy={(tid) => dispatchAction({ kind: 'toggle_spy', targetId: tid })}
          onJoinBloc={(pid) => dispatchAction({ kind: 'join_bloc', partnerId: pid })}
          onRespondOffer={(offerId, accept) => dispatchAction({ kind: 'respond_offer', offerId, accept })}
          onResourceTrade={(sellerId, resource) =>
            dispatchAction({ kind: 'resource_trade', sellerId, resource })
          }
          onToggleBlockade={(targetId) => dispatchAction({ kind: 'toggle_blockade', targetId })}
          onPurchaseProvince={(sellerId, provId) =>
            dispatchAction({ kind: 'purchase_province', sellerId, provId })
          }
          onMakePuppet={(targetId) => dispatchAction({ kind: 'make_puppet', targetId })}
          onSpyOp={(targetId, opKind) => dispatchAction({ kind: 'spy_op', targetId, opKind })}
          onClose={() => setCountryInfoNationId(null)}
        />
      )}

      {/* AoH2 Multi-Recipient Live-Map Peace Conference Top Bar */}
      {peaceWarId && (
        <PeaceMapOverlay
          state={state}
          warId={peaceWarId}
          allocations={peaceAllocations}
          activeRecipientId={peaceActiveRecipientId || state.playerNationId}
          demandVassal={peaceDemandVassal}
          demandReparations={peaceDemandReparations}
          onSelectRecipient={(nid) => setPeaceActiveRecipientId(nid)}
          onToggleVassal={() => setPeaceDemandVassal((v) => !v)}
          onToggleReparations={() => setPeaceDemandReparations((v) => !v)}
          onAssignAllOccupied={() => {
            const war = state.wars.find((w) => w.id === peaceWarId);
            if (!war) return;
            const enemyId = war.attackerId === state.playerNationId ? war.defenderId : war.attackerId;
            const allies = getCoalitionAlliesAgainst(state, state.playerNationId, enemyId);
            const validRecipients = new Set([state.playerNationId, ...allies]);
            const next: Record<string, string> = {};
            for (const p of Object.values(state.provinces)) {
              if (p.ownerId === enemyId && !p.isSea && validRecipients.has(p.controllerId)) {
                next[p.id] = p.controllerId;
              }
            }
            setPeaceAllocations(next);
            dirtyRef.current = true;
          }}
          onAnnexAllToRecipient={() => {
            const war = state.wars.find((w) => w.id === peaceWarId);
            if (!war) return;
            const enemyId = war.attackerId === state.playerNationId ? war.defenderId : war.attackerId;
            const recId = peaceActiveRecipientId || state.playerNationId;
            const next: Record<string, string> = { ...peaceAllocations };
            for (const p of Object.values(state.provinces)) {
              if (p.ownerId === enemyId && !p.isSea && !next[p.id]) {
                next[p.id] = recId;
              }
            }
            setPeaceAllocations(next);
            dirtyRef.current = true;
          }}
          onClearSelection={() => {
            setPeaceAllocations({});
            dirtyRef.current = true;
          }}
          onSubmit={(proposal: PeaceDealProposal) => {
            dispatchAction({ kind: 'peace', proposal });
            setPeaceWarId(null);
            setPeaceAllocations({});
            dirtyRef.current = true;
          }}
          onCancel={() => {
            setPeaceWarId(null);
            setPeaceAllocations({});
            dirtyRef.current = true;
          }}
        />
      )}

      {/* Modals */}
      {armyModalOpen && (
        <ArmyManagerModal
          state={state}
          selectedProvId={selectedProvId}
          onRallyFront={() => dispatchAction({ kind: 'rally_front' })}
          onRallyCapital={() => dispatchAction({ kind: 'rally_capital' })}
          onRallyToProvince={(targetProvId) => dispatchAction({ kind: 'rally_province', targetProvId })}
          onRecruitOnBorder={(targetNationId, amountPerCity) =>
            dispatchAction({ kind: 'recruit_border', targetNationId, amountPerCity })
          }
          onDistributeBorder={(targetNationId) =>
            dispatchAction({ kind: 'distribute_border', targetNationId })
          }
          onMassRecruit={() => dispatchAction({ kind: 'mass_recruit' })}
          onChangeDoctrine={(doctrine) => dispatchAction({ kind: 'doctrine', doctrine })}
          onCancelRoute={(routeId) => dispatchAction({ kind: 'cancel_route', routeId })}
          onCancelAllRoutes={() => dispatchAction({ kind: 'cancel_all_routes' })}
          onFocusProvince={(provId) => {
            const g = byId[provId];
            if (g) {
              cameraRef.current = {
                x: clamp(g.center[0], 100, MAP_W - 100),
                y: clamp(g.center[1], 80, MAP_H - 80),
                zoom: Math.max(cameraRef.current.zoom, 2.2),
              };
              dirtyRef.current = true;
              setSelectedProvId(provId);
            }
          }}
          onClose={() => setArmyModalOpen(false)}
        />
      )}

      {empireModalOpen && (
        <EmpireModal
          state={state}
          stateVersion={version}
          initialTab={empireInitialTab}
          onUpdateSliders={(taxRate, researchRate, investRate, antiInflationRate) =>
            dispatchAction({ kind: 'sliders', taxRate, researchRate, investRate, antiInflationRate })
          }
          onTakeLoan={() => dispatchAction({ kind: 'take_loan' })}
          onRepayLoan={() => dispatchAction({ kind: 'repay_loan' })}
          onBulkInvest={(budgetFraction) => dispatchAction({ kind: 'bulk_invest', budgetFraction })}
          onBulkAssimilate={() => dispatchAction({ kind: 'bulk_assimilate' })}
          onHostFestival={() => dispatchAction({ kind: 'festival' })}
          onUnlockLegacy={(perkId) => dispatchAction({ kind: 'unlock_legacy', perkId })}
          onStartGoldenAge={() => dispatchAction({ kind: 'golden_age' })}
          onAllocateTech={(branch: keyof TechAllocation, amount?: number) =>
            dispatchAction({ kind: 'tech', branch, amount })
          }
          onAllocateTechBulk={(mode, count) => dispatchAction({ kind: 'tech_bulk', mode, count })}
          onEnactLaw={(lawId: LawId) => dispatchAction({ kind: 'law', lawId })}
          onUpgradeAdvisor={(role: AdvisorRole) => dispatchAction({ kind: 'advisor', role })}
          onPromoteGeneral={() => dispatchAction({ kind: 'general' })}
          onFormNation={(formableId) => dispatchAction({ kind: 'form', formableId })}
          onBuildMegaProject={(projectId) => dispatchAction({ kind: 'mega_project', projectId })}
          onChangeIdeology={(ideologyId) => dispatchAction({ kind: 'change_ideology', ideologyId })}
          onUnlockFocus={(focusId) => dispatchAction({ kind: 'unlock_focus', focusId })}
          onUpgradeCounterIntel={() => dispatchAction({ kind: 'upgrade_counter_intel' })}
          onBulkBuild={(buildingId, scope, budgetFraction, targetNationId) =>
            dispatchAction({ kind: 'bulk_build', buildingId, scope, budgetFraction, targetNationId })
          }
          onBulkRebuild={() => dispatchAction({ kind: 'bulk_rebuild' })}
          onTradeMarket={(resource, side) => dispatchAction({ kind: 'trade_market', resource, side })}
          onIssueWarBond={() => dispatchAction({ kind: 'issue_war_bond' })}
          onToggleAutoInvest={() => dispatchAction({ kind: 'toggle_auto_invest' })}
          onChangeDoctrine={(doctrine) => dispatchAction({ kind: 'doctrine', doctrine })}
          onModernizeArmy={() => dispatchAction({ kind: 'modernize_army' })}
          onBuildNuke={() => dispatchAction({ kind: 'build_nuke' })}
          onRespondOffer={(offerId, accept) => dispatchAction({ kind: 'respond_offer', offerId, accept })}
          onOpenPeace={(warId) => {
            setEmpireModalOpen(false);
            setPeaceAllocations({});
            setPeaceActiveRecipientId(state.playerNationId);
            setPeaceDemandVassal(false);
            setPeaceDemandReparations(false);
            setPeaceWarId(warId);
          }}
          onOpenCouncil={() => {
            setEmpireModalOpen(false);
            setCouncilOpen(true);
          }}
          onOpenLedger={() => {
            setEmpireModalOpen(false);
            setLedgerOpen(true);
          }}
          onOpenCountryInfo={(nid) => {
            setEmpireModalOpen(false);
            setCountryInfoNationId(nid);
            focusCameraOnNation(nid, 1.85);
          }}
          onClose={() => setEmpireModalOpen(false)}
        />
      )}

      {/* Total Defeat / Empire Fallen Dramatic Cinematic Modal */}
      {state.nations[state.playerNationId]?.eliminated && !defeatDismissed && (
        <DefeatModal
          state={state}
          isMultiplayer={Boolean(mpRoom)}
          onOpenTimelapse={() => setTimelapseOpen(true)}
          onRetry={() =>
            handleStartCampaign(
              state.scenarioId,
              state.playerNationId,
              state.difficulty,
              state.aiAggression,
            )
          }
          onSpectate={() => setDefeatDismissed(true)}
          onBackToLobby={handleBackToLobby}
        />
      )}
    </div>
  );
};
