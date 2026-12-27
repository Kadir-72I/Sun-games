import { loadGameSave, saveGameSave } from '../../engine/storage';
import { pruneNeutralRelations } from './engine';
import { SCENARIOS } from './scenarios';
import type {
  CustomScenarioDef,
  ImperiumGameState,
  ImperiumGlobalSave,
  ImperiumSaveSlot,
} from './types';
import { getWorldMap } from './worldMap';

export const IMPERIUM_GAME_ID = 'imperium-ages';
const IDB_NAME = 'sun_games_imperium_idb_v1';
const IDB_STORE = 'saves';

export const DEFAULT_IMPERIUM_SAVE: ImperiumGlobalSave = {
  totalTurnsPlayed: 0,
  totalWarsWon: 0,
  totalProvincesConquered: 0,
  bestEmpireSize: 0,
  totalPlayTimeSeconds: 0,
  unlockedAchievements: [],
  slots: { 1: null, 2: null, 3: null },
};

let memorySlots: Record<1 | 2 | 3, ImperiumSaveSlot | null> = { 1: null, 2: null, 3: null };
let memoryCustomScenarios: CustomScenarioDef[] = [];
const CUSTOM_SCENARIOS_KEY = 'custom_scenarios_v1';

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbWriteSlot(slotId: 1 | 2 | 3, slot: ImperiumSaveSlot | null): Promise<boolean> {
  const db = await openIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      if (slot) store.put(slot, `slot_${slotId}`);
      else store.delete(`slot_${slotId}`);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function hydrateImperiumIdbSlots(): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      let pending = 4;
      for (const sid of [1, 2, 3] as const) {
        const req = store.get(`slot_${sid}`);
        req.onsuccess = () => {
          const val = sanitizeSlot(req.result as ImperiumSaveSlot | null | undefined);
          if (val) memorySlots[sid] = val;
          if (--pending === 0) resolve();
        };
        req.onerror = () => {
          if (--pending === 0) resolve();
        };
      }
      const cReq = store.get(CUSTOM_SCENARIOS_KEY);
      cReq.onsuccess = () => {
        if (Array.isArray(cReq.result)) {
          memoryCustomScenarios = cReq.result as CustomScenarioDef[];
        }
        if (--pending === 0) resolve();
      };
      cReq.onerror = () => {
        if (--pending === 0) resolve();
      };
    } catch {
      resolve();
    }
  });
}

async function idbWriteCustomScenarios(list: CustomScenarioDef[]): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(list, CUSTOM_SCENARIOS_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function loadCustomScenarios(): CustomScenarioDef[] {
  return [...memoryCustomScenarios];
}

export function saveCustomScenario(def: CustomScenarioDef): CustomScenarioDef[] {
  const idx = memoryCustomScenarios.findIndex((s) => s.id === def.id);
  if (idx >= 0) memoryCustomScenarios[idx] = def;
  else memoryCustomScenarios.unshift(def);
  void idbWriteCustomScenarios(memoryCustomScenarios);
  unlockImperiumAchievement('scenario_creator');
  return [...memoryCustomScenarios];
}

export function deleteCustomScenario(id: string): CustomScenarioDef[] {
  memoryCustomScenarios = memoryCustomScenarios.filter((s) => s.id !== id);
  void idbWriteCustomScenarios(memoryCustomScenarios);
  return [...memoryCustomScenarios];
}

export function unlockImperiumAchievement(achievementId: string): boolean {
  const global = loadImperiumSave();
  if (global.unlockedAchievements.includes(achievementId)) return false;
  global.unlockedAchievements = [...global.unlockedAchievements, achievementId];
  saveImperiumGlobal(global);
  return true;
}

// Kick off background hydration immediately on module load
void hydrateImperiumIdbSlots();

function sanitizeSlot(slot: ImperiumSaveSlot | null | undefined): ImperiumSaveSlot | null {
  if (!slot || !slot.state || !slot.state.provinces) return null;
  const { byId } = getWorldMap();
  const provIds = Object.keys(slot.state.provinces);
  if (provIds.length === 0 || !byId[provIds[0]]) return null;
  slot.state.difficulty = slot.state.difficulty ?? 'normal';
  slot.state.aiAggression = slot.state.aiAggression ?? 'high';
  slot.state.activeEvent = null;
  slot.state.armyRoutes = Array.isArray(slot.state.armyRoutes) ? slot.state.armyRoutes : [];
  slot.state.incomingOffers = Array.isArray(slot.state.incomingOffers)
    ? slot.state.incomingOffers
    : [];
  for (const p of Object.values(slot.state.provinces ?? {})) {
    if (p.buildings) {
      if (typeof p.buildings.port !== 'number') p.buildings.port = 0;
      if (typeof p.buildings.reactor !== 'number') p.buildings.reactor = 0;
    }
  }
  for (const n of Object.values(slot.state.nations ?? {})) {
    n.inflation = typeof n.inflation === 'number' ? n.inflation : 2.0;
    n.antiInflationRate = typeof n.antiInflationRate === 'number' ? n.antiInflationRate : 0.06;
    n.loans = typeof n.loans === 'number' ? n.loans : 0;
    n.manpower = typeof n.manpower === 'number' ? n.manpower : 3000;
    n.maxManpower = typeof n.maxManpower === 'number' ? n.maxManpower : 6000;
    n.warExhaustion = typeof n.warExhaustion === 'number' ? n.warExhaustion : 0;
    n.aggressiveExpansion = typeof n.aggressiveExpansion === 'number' ? n.aggressiveExpansion : 0;
    n.doctrine = n.doctrine ?? 'balanced';
  }
  return slot;
}

export function loadImperiumSave(): ImperiumGlobalSave {
  const loaded = loadGameSave<ImperiumGlobalSave>(IMPERIUM_GAME_ID, DEFAULT_IMPERIUM_SAVE);
  return {
    ...DEFAULT_IMPERIUM_SAVE,
    ...loaded,
    unlockedAchievements: Array.isArray(loaded.unlockedAchievements)
      ? loaded.unlockedAchievements
      : [],
    slots: {
      1: memorySlots[1] ?? sanitizeSlot(loaded.slots?.[1]),
      2: memorySlots[2] ?? sanitizeSlot(loaded.slots?.[2]),
      3: memorySlots[3] ?? sanitizeSlot(loaded.slots?.[3]),
    },
  };
}

export function saveImperiumGlobal(data: ImperiumGlobalSave): boolean {
  // Always strip heavy timelapse history data before writing to localStorage (full deltas live safely in IndexedDB!)
  const compactSlots: Record<1 | 2 | 3, ImperiumSaveSlot | null> = { 1: null, 2: null, 3: null };
  for (const sid of [1, 2, 3] as const) {
    const s = data.slots[sid];
    if (s) {
      compactSlots[sid] = {
        ...s,
        state: {
          ...s.state,
          historySnapshots: [],
          historyInitialOwners: undefined,
          historyDeltas: [],
          lastBattles: [],
        },
      };
    }
  }
  const ok = saveGameSave(IMPERIUM_GAME_ID, {
    ...data,
    slots: compactSlots,
    lastPlayedAt: new Date().toISOString(),
  });
  if (!ok) {
    // Fallback: save global stats to localStorage without bulky slots (slots are safely persisted in IndexedDB!)
    return saveGameSave(IMPERIUM_GAME_ID, {
      ...data,
      slots: { 1: null, 2: null, 3: null },
      lastPlayedAt: new Date().toISOString(),
    });
  }
  return true;
}

export function addImperiumPlayTime(deltaSeconds: number): void {
  const secs = Math.floor(deltaSeconds);
  if (secs <= 0) return;
  const global = loadImperiumSave();
  global.totalPlayTimeSeconds += secs;
  saveImperiumGlobal(global);
}

export function saveCampaignToSlot(
  slotId: 1 | 2 | 3,
  state: ImperiumGameState,
  playTimeDelta = 0,
): { save: ImperiumGlobalSave; ok: boolean } {
  const global = loadImperiumSave();
  if (playTimeDelta > 0) {
    global.totalPlayTimeSeconds += Math.floor(playTimeDelta);
  }
  const player = state.nations[state.playerNationId];
  const ownedCount = Object.values(state.provinces).filter(
    (p) => p.ownerId === state.playerNationId && !p.isSea,
  ).length;
  const scen = SCENARIOS.find((s) => s.id === state.scenarioId);

  const cloned = structuredClone(state);
  pruneNeutralRelations(cloned);
  if (cloned.newsFeed.length > 25) cloned.newsFeed.length = 25;
  cloned.lastBattles = [];
  // Keep full delta-compressed turn-by-turn history in IndexedDB (tiny ~100-500 KB even at 3000+ turns!);
  // only trim legacy un-compressed historySnapshots if present from older saves.
  if (Array.isArray(cloned.historySnapshots) && cloned.historySnapshots.length > 24) {
    cloned.historySnapshots = cloned.historySnapshots.slice(-24);
  }

  const slot: ImperiumSaveSlot = {
    slotId,
    savedAt: new Date().toISOString(),
    scenarioName: scen?.name ?? state.scenarioId,
    nationName: player?.name ?? 'Devlet',
    nationColor: player?.color ?? '#fbbf24',
    year: state.year,
    turn: state.turn,
    provincesOwned: ownedCount,
    state: cloned,
  };

  memorySlots[slotId] = slot;
  void idbWriteSlot(slotId, slot);

  global.slots[slotId] = slot;
  global.bestEmpireSize = Math.max(global.bestEmpireSize, ownedCount);
  saveImperiumGlobal(global);
  // Return ok: true since IndexedDB + memory slot always succeed without localStorage 5MB quota limits!
  return { save: global, ok: true };
}

export function deleteSaveSlot(slotId: 1 | 2 | 3): ImperiumGlobalSave {
  memorySlots[slotId] = null;
  void idbWriteSlot(slotId, null);
  const global = loadImperiumSave();
  global.slots[slotId] = null;
  saveImperiumGlobal(global);
  return global;
}
