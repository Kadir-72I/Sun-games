export type ScenarioId = '1444' | '1914' | '1936' | '2026' | '2026_alt' | 'shattered' | 'custom';
export type DifficultyLevel = 'normal' | 'hard' | 'legendary';
export type AiAggression = 'normal' | 'high' | 'chaos';
export type MapMode =
  | 'political'
  | 'diplomacy'
  | 'economy'
  | 'population'
  | 'unrest'
  | 'resources'
  | 'devastation';
export type CitySpecialization = 'none' | 'trade' | 'industry' | 'fortress' | 'science';
export type EconomicCycle = 'boom' | 'stable' | 'recession';
export type MassBuildScope = 'all' | 'border' | 'coastal' | 'vs_nation';
export type TerrainType = 'plains' | 'forest' | 'hills' | 'mountains' | 'desert' | 'tundra' | 'jungle';
export type ResourceType = 'grain' | 'iron' | 'gold' | 'oil' | 'silk' | 'timber' | 'uranium';
export type IdeologyId = 'democracy' | 'monarchy' | 'republic' | 'communism' | 'fascism' | 'theocracy';
export type FocusBranch = 'conquest' | 'economy' | 'diplomacy';
export type FocusId =
  | 'conq_mobilization'
  | 'conq_blitzkrieg'
  | 'conq_iron_fortress'
  | 'conq_imperial_hegemony'
  | 'eco_industrialization'
  | 'eco_resource_boom'
  | 'eco_central_treasury'
  | 'eco_golden_prosperity'
  | 'dip_foreign_corps'
  | 'dip_puppet_doctrine'
  | 'dip_shadow_agency'
  | 'dip_world_order';
export type SpyOperationKind = 'steal_tech' | 'sabotage' | 'spread_ideology' | 'weaken_command';
export type CouncilResolutionKind =
  | 'global_embargo'
  | 'nuclear_treaty'
  | 'world_peace_year'
  | 'free_trade';
export type BuildingId = 'farm' | 'factory' | 'fort' | 'watchtower' | 'university' | 'port' | 'reactor';
export type ArmyDoctrine = 'balanced' | 'cavalry' | 'artillery' | 'infantry';
export type LawId =
  | 'tax_balanced'
  | 'tax_feudal'
  | 'tax_mercantile'
  | 'mil_volunteer'
  | 'mil_conscription'
  | 'mil_professional'
  | 'gov_central'
  | 'gov_tolerant';
export type AdvisorRole = 'economy' | 'military' | 'diplomacy';
export type AiPersonality = 'expansionist' | 'defensive' | 'mercantile' | 'diplomat';
export type LegacyPerkId =
  | 'trade_network'
  | 'admin_reform'
  | 'siege_corps'
  | 'grand_diplomacy'
  | 'national_pride'
  | 'war_economy';

export interface ProvinceGeometry {
  id: string; // e.g. '792:0' (İstanbul), '792:1' (Ankara), or '400' for single-city countries
  countryId: string; // parent ISO country code e.g. '792'
  isoName: string;
  countryNameTr: string; // e.g. 'Türkiye'
  nameTr: string; // City name e.g. 'İstanbul', 'Ankara', 'Şam'
  isCountryCapital: boolean;
  rings: [number, number][][]; // projected map coordinates (0..MAP_W, 0..MAP_H)
  center: [number, number];
  bounds: [number, number, number, number]; // minX, minY, maxX, maxY
  area: number; // projected polygon area in px²
  neighbors: string[]; // land + sea-lane city neighbors
  seaNeighbors: string[]; // subset connected via sea lanes
  terrain: TerrainType;
  resource: ResourceType;
  basePopulation: number;
  baseEconomy: number;
  isSea?: boolean;
}

export interface ProvinceState {
  id: string;
  ownerId: string; // legal owner nation ID
  controllerId: string; // current wartime occupier (usually === ownerId)
  coreOwnerId: string; // original culture/core owner
  population: number;
  economy: number;
  development: number; // 1..10
  assimilation: number; // 0..100
  unrest: number; // 0..100
  armies: number; // garrison troop count
  buildings: Record<BuildingId, number>; // level 0..5
  devastation?: number; // 0..100 war/nuke/plunder damage reducing tax & growth
  specialization?: CitySpecialization; // Strategic city role (Trade/Industry/Fortress/Science)
  isCapital: boolean;
  isSea?: boolean;
}

export interface TechAllocation {
  economy: number;
  military: number;
  taxation: number;
  population: number;
  administration: number;
}

export interface NationState {
  id: string;
  name: string;
  baseName?: string; // Un-decorated core name used when dynamically switching ideologies
  color: string;
  ideology: string;
  ideologyId?: IdeologyId;
  personality: AiPersonality;
  capitalId: string; // city province ID
  treasury: number;
  inflation: number; // 0..50 (%) — increases all recruit, building, upkeep, investment costs
  antiInflationRate: number; // 0..0.25 — monetary policy budget share fighting inflation
  loans: number; // 0..5 active state loans
  manpower: number; // available recruitable manpower pool
  maxManpower: number;
  warExhaustion: number; // 0..100 — reduces tax income & increases unrest
  aggressiveExpansion: number; // 0..100 — high AE triggers neighbor Coalition wars
  techLevel: number;
  techProgress: number;
  techPoints: number;
  tech: TechAllocation;
  diplomacyPoints: number;
  movementPoints: number;
  stability: number; // 0..100
  taxRate: number; // 0.10 .. 0.45
  researchRate: number; // 0.0 .. 0.35
  investRate: number; // 0.0 .. 0.35
  vassalOf: string | null;
  puppetOf?: string | null; // Ideological puppet state — pays higher tribute & joins overlord wars
  activeLaws: {
    economy: LawId;
    military: LawId;
    governance: LawId;
  };
  advisors: Record<AdvisorRole, number>; // level 0..3
  generalRank: number; // 0..5
  doctrine: ArmyDoctrine; // Infantry / Cavalry / Artillery / Balanced tactical focus
  legacyPoints?: number; // AoH3 Civilization Legacy points
  unlockedLegacies?: LegacyPerkId[];
  unlockedFocuses?: FocusId[]; // 3-branch National Focus Tree unlocked nodes
  goldenAgeUntilTurn?: number; // AoH3 12-turn Golden Age boost
  festivalUntilTurn?: number; // AoH2 National Festival boost
  leaderName?: string;
  leaderPhotoUrl?: string;
  leaderTitle?: string;
  nukes?: number; // AoH3 Nuclear Bombs stockpile
  armyModernization?: number; // 0..5 gold-sink military upgrade tiers
  megaProjects?: string[]; // Built Mega Projects / Wonders IDs
  allianceBlocId?: string | null; // Coalition / Alliance Bloc ID
  spyTargetIds?: string[]; // Nations where we maintain an active Spy Network (lifts Fog of War!)
  counterIntelLevel?: number; // 0..3 counter-intelligence defense against enemy spy ops
  commandWeakenedUntilTurn?: number; // Temporary debuff from enemy spy assassination/disruption
  lastSpyOpTurn?: Record<string, number>; // targetNationId -> turn of last spy op (cooldown)
  lastIdeologyChangeTurn?: number;
  autoInvestSurplus?: boolean; // Automatically invests excess treasury near inflation cap into cities & research!
  warBondUntilTurn?: number; // Active emergency War Bond window
  nukedByIds?: string[]; // Nations that nuked us (triggers MAD nuclear retaliation for AI!)
  lastNukeTurn?: number; // Cooldown for AI MAD nuclear launches
  lastPeaceTurn?: number; // 8-turn peace breathing window after ending a war
  lastCoalitionTurn?: number; // 20-turn coalition cooldown
  isRebel?: boolean;
  rebelParentId?: string;
  eliminated: boolean;
}

export interface WarState {
  id: string;
  attackerId: string;
  defenderId: string;
  startedTurn: number;
  attackerScore: number; // -100..100 from attacker POV
  attackerCasualties: number;
  defenderCasualties: number;
  isCoalition?: boolean;
  lockedToLeaderId?: string; // Called-in ally cannot sign separate peace until war leader makes peace!
}

export interface MarchOrder {
  id: string;
  nationId: string;
  fromId: string;
  toId: string;
  troops: number;
  remainingPath?: string[]; // Next city IDs after arriving at toId (auto-march!)
}

export interface ArmyRoute {
  id: string;
  nationId: string;
  currentProvId: string;
  path: string[]; // Ordered upcoming province IDs to march through (path[0] = next hop)
  troops: number;
}

export interface BattleReport {
  id: string;
  provinceId: string;
  provinceName: string;
  attackerId: string;
  defenderId: string;
  attackerStart: number;
  defenderStart: number;
  attackerLosses: number;
  defenderLosses: number;
  attackerWon: boolean;
  terrainBonus: number;
  fortBonus: number;
  supplyPenalty?: number;
  encircled?: boolean;
  x: number;
  y: number;
}

export interface TurnVisualEvent {
  kind: 'march' | 'battle' | 'capture' | 'mid_battle' | 'nuke' | 'war_declare' | 'peace_sign';
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
  defenderColor?: string;
  troops: number;
  attackerWon?: boolean;
  attackerLosses?: number;
  defenderLosses?: number;
  provinceId?: string;
  provinceName?: string;
  isSea?: boolean;
  isCapital?: boolean;
}

export interface HistoricalEventChoice {
  label: string;
  effectText: string;
  treasuryDelta?: number;
  stabilityDelta?: number;
  techProgressDelta?: number;
  armyInCapital?: number;
  diplomacyDelta?: number;
  inflationDelta?: number;
  manpowerDelta?: number;
  legacyDelta?: number;
  ideologyShift?: IdeologyId;
  nextEventId?: string; // Chains into a follow-up event!
}

export interface HistoricalEvent {
  id: string;
  title: string;
  description: string;
  choices: HistoricalEventChoice[];
}

export interface FormableNationDef {
  id: string;
  name: string;
  color: string;
  requiredProvinces: string[]; // ISO country IDs — player must own all cities (or capital) of these countries
  description: string;
  bonusTreasury: number;
  bonusTechPoints: number;
}

export interface DiplomaticFactor {
  label: string;
  delta: number;
}

export interface DiplomaticEvaluation {
  canPropose: boolean;
  willAccept: boolean;
  score: number;
  summary: string;
  factors: DiplomaticFactor[];
}

export interface IncomingOffer {
  id: string;
  fromNationId: string;
  toNationId?: string; // Target human nation ID (defaults to playerNationId in single-player)
  kind:
    | 'alliance'
    | 'pact'
    | 'peace'
    | 'call_ally'
    | 'access'
    | 'trade_pact'
    | 'resource_trade'
    | 'purchase_province';
  createdTurn: number;
  expiresTurn: number;
  summary: string;
  isDemand?: boolean; // True when winning AI demands player's occupied cities!
  peaceDeal?: PeaceDealProposal;
  callAllyEnemyId?: string;
  resourceTrade?: { resource: ResourceType; goldPerTurn: number };
  purchaseProvince?: { provId: string; price: number };
}

export interface PeaceDealProposal {
  warId: string;
  targetNationId: string;
  annexProvinceIds: string[];
  allyTransfers?: Record<string, string>; // provId -> allied recipient nationId!
  demandVassal: boolean;
  demandReparations: boolean;
}

export interface DiplomacyRelation {
  score: number; // -100..100
  allied: boolean;
  nonAggressionUntilTurn: number;
  truceUntilTurn: number;
  militaryAccessUntilTurn?: number;
  tradePactUntilTurn?: number;
  embargoBy?: string[];
  reparationsFrom?: string;
  reparationsUntilTurn?: number;
}

export interface ScenarioDefinition {
  id: ScenarioId;
  name: string;
  year: number;
  monthsPerTurn: number;
  eraLabel: string;
  description: string;
  featuredNationIds: string[];
}

export interface AllianceBloc {
  id: string;
  name: string;
  color: string;
  leaderId: string;
  memberIds: string[];
}

export interface HistorySnapshot {
  turn: number;
  year: number;
  owners: Record<string, string>; // provinceId -> ownerId (land only)
}

export interface ResourceTradeDeal {
  id: string;
  sellerId: string;
  buyerId: string;
  resource: ResourceType;
  goldPerTurn: number;
  untilTurn: number;
}

export interface NavalBlockade {
  attackerId: string;
  targetId: string;
  startedTurn: number;
}

export interface GlobalCouncilSession {
  id: string;
  turn: number;
  expiresTurn: number;
  kind: CouncilResolutionKind;
  targetNationId?: string;
  title: string;
  description: string;
  votesFor: string[];
  votesAgainst: string[];
  playerVote?: 'for' | 'against' | 'abstain';
  resolved: boolean;
  passed?: boolean;
}

export interface ActiveCouncilEffect {
  kind: CouncilResolutionKind;
  targetNationId?: string;
  untilTurn: number;
  label: string;
}

export interface CustomScenarioNation {
  id: string;
  name: string;
  color: string;
  ideologyId: IdeologyId;
  capitalId: string;
  leaderName?: string;
}

export interface CustomScenarioDef {
  id: string;
  name: string;
  year: number;
  monthsPerTurn: number;
  description: string;
  createdAt: string;
  nations: Record<string, CustomScenarioNation>;
  provinceOwners: Record<string, string>; // provId -> nationId
}

export interface HistoryDeltaFrame {
  turn: number;
  year: number;
  changes: Record<string, string>; // provinceId -> new controllerId (or ownerId) for provinces changed this turn
  moves?: [number, number, number, number, string, number?][]; // [fromX, fromY, toX, toY, color, kindCode: 0=march,1=battle,2=capture,3=nuke]
}

export interface LedgerPoint {
  turn: number;
  year: number;
  treasury: number;
  netIncome: number;
  population: number;
  armies: number;
  provinces: number;
  inflation: number;
}

export interface ImperiumGameState {
  scenarioId: ScenarioId;
  difficulty: DifficultyLevel;
  aiAggression: AiAggression;
  turn: number;
  year: number;
  month: number; // 1..12
  monthsPerTurn: number;
  playerNationId: string;
  humanNationIds?: string[]; // Connected human players in Multiplayer (AI skips these nations!)
  provinces: Record<string, ProvinceState>;
  nations: Record<string, NationState>;
  relations: Record<string, DiplomacyRelation>; // key = sorted "idA|idB"
  wars: WarState[];
  pendingOrders: MarchOrder[];
  armyRoutes: ArmyRoute[]; // Multi-turn automatic march routes
  incomingOffers: IncomingOffer[];
  newsFeed: { turn: number; text: string; tone: 'war' | 'peace' | 'info' | 'event' }[];
  activeEvent: HistoricalEvent | null;
  pendingChainEvent?: { eventId: string; triggerTurn: number } | null;
  formedNations: string[];
  lastBattles: BattleReport[];
  allianceBlocs?: AllianceBloc[];
  resourceTrades?: ResourceTradeDeal[];
  activeBlockades?: NavalBlockade[];
  councilSession?: GlobalCouncilSession | null;
  activeCouncilEffects?: ActiveCouncilEffect[];
  lastCouncilTurn?: number;
  economicCycle?: EconomicCycle;
  economicCycleUntilTurn?: number;
  marketMultipliers?: Record<ResourceType, number>; // Dynamic global commodity market multipliers (0.65..2.1)
  playerLedger?: LedgerPoint[]; // Live historical stats for Ledger charts!
  customScenarioId?: string;
  customScenarioName?: string;
  historySnapshots?: HistorySnapshot[];
  historyInitialTurn?: number;
  historyInitialYear?: number;
  historyInitialOwners?: Record<string, string>;
  historyDeltas?: HistoryDeltaFrame[];
  victoryAchieved: boolean;
  defeatedBy?: string | null; // Name of conquering nation when player's empire falls
}

export interface ImperiumSaveSlot {
  slotId: number;
  savedAt: string;
  scenarioName: string;
  nationName: string;
  nationColor: string;
  year: number;
  turn: number;
  provincesOwned: number;
  state: ImperiumGameState;
}

export interface ImperiumGlobalSave {
  totalTurnsPlayed: number;
  totalWarsWon: number;
  totalProvincesConquered: number;
  bestEmpireSize: number;
  totalPlayTimeSeconds: number;
  unlockedAchievements: string[];
  slots: Record<number, ImperiumSaveSlot | null>;
  lastPlayedAt?: string;
}
