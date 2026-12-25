import type {
  AdvisorRole,
  AiAggression,
  ArmyDoctrine,
  BuildingId,
  CitySpecialization,
  DifficultyLevel,
  FocusId,
  IdeologyId,
  LawId,
  LegacyPerkId,
  MassBuildScope,
  PeaceDealProposal,
  ResourceType,
  ScenarioId,
  SpyOperationKind,
  TechAllocation,
} from '../types';

export interface PublicRoomListing {
  game: 'solaris' | 'imperium' | 'brawl' | 'buckshot';
  code: string;
  hostName: string;
  hostIp: string;
  port: number;
  playerCount: number;
  maxPlayers: number;
  inGame: boolean;
  label: string;
  isLocal: boolean;
  hasPassword?: boolean;
  spectatorCount?: number;
}

export interface ImperiumRoomMember {
  id: string;
  name: string;
  nationId: string;
  ready: boolean;
  turnReady: boolean;
  connected: boolean;
}

export interface ImperiumRoomInfo {
  code: string;
  hostId: string;
  scenarioId: ScenarioId;
  difficulty: DifficultyLevel;
  aiAggression: AiAggression;
  turnTimerSec: number;
  turnEndsAt?: number | null;
  serverNow?: number;
  hasPassword?: boolean;
  spectatorCount?: number;
  isLoadedSave: boolean;
  savedLabel: string;
  inGame: boolean;
  players: ImperiumRoomMember[];
}

export interface ImperiumChatMessage {
  id: string;
  fromId: string;
  fromName: string;
  nationId: string;
  text: string;
  ts: number;
}

export type ImperiumClientAction =
  | { kind: 'recruit'; provId: string; amount: number }
  | { kind: 'disband'; provId: string; amount: number }
  | { kind: 'build'; provId: string; buildingId: BuildingId }
  | { kind: 'assimilate'; provId: string }
  | { kind: 'invest'; provId: string; customCost?: number }
  | { kind: 'bulk_invest'; budgetFraction: number }
  | { kind: 'bulk_assimilate' }
  | { kind: 'festival' }
  | { kind: 'unlock_legacy'; perkId: LegacyPerkId }
  | { kind: 'golden_age' }
  | { kind: 'trade_pact'; targetId: string }
  | { kind: 'toggle_embargo'; targetId: string }
  | { kind: 'ultimatum_demand'; targetId: string; demandKind: 'annex_border' | 'vassalize' }
  | { kind: 'march'; fromId: string; toId: string; troops: number }
  | { kind: 'cancel_march'; orderId: string }
  | { kind: 'cancel_route'; routeId: string }
  | { kind: 'cancel_all_routes' }
  | { kind: 'rally_front' }
  | { kind: 'rally_capital' }
  | { kind: 'rally_province'; targetProvId: string }
  | { kind: 'recruit_border'; targetNationId: string; amountPerCity: number }
  | { kind: 'mass_recruit' }
  | { kind: 'doctrine'; doctrine: ArmyDoctrine }
  | { kind: 'sliders'; taxRate: number; researchRate: number; investRate: number; antiInflationRate: number }
  | { kind: 'take_loan' }
  | { kind: 'repay_loan' }
  | { kind: 'tech'; branch: keyof TechAllocation; amount?: number }
  | { kind: 'tech_bulk'; mode: keyof TechAllocation | 'balanced'; count?: number }
  | { kind: 'law'; lawId: LawId }
  | { kind: 'advisor'; role: AdvisorRole }
  | { kind: 'general' }
  | { kind: 'form'; formableId: string }
  | {
      kind: 'diplomacy';
      targetId: string;
      action:
        | 'improve'
        | 'insult'
        | 'gift'
        | 'pact'
        | 'alliance'
        | 'ultimatum'
        | 'military_access'
        | 'fund_rebels'
        | 'annex_vassal';
    }
  | { kind: 'declare_war'; targetId: string }
  | { kind: 'call_ally'; allyId: string; enemyId: string }
  | { kind: 'peace'; proposal: PeaceDealProposal }
  | { kind: 'respond_offer'; offerId: string; accept: boolean }
  | { kind: 'build_nuke' }
  | { kind: 'launch_nuke'; targetProvId: string }
  | { kind: 'plunder'; provId: string }
  | { kind: 'scorched_earth'; provId: string }
  | { kind: 'release_vassal'; provId: string }
  | { kind: 'toggle_spy'; targetId: string }
  | { kind: 'join_bloc'; partnerId: string }
  | { kind: 'distribute_border'; targetNationId: string }
  | { kind: 'mega_project'; projectId: string }
  | { kind: 'modernize_army' }
  | { kind: 'national_dev' }
  | { kind: 'economic_aid'; targetId: string }
  | { kind: 'change_ideology'; ideologyId: IdeologyId }
  | { kind: 'unlock_focus'; focusId: FocusId }
  | { kind: 'resource_trade'; sellerId: string; resource: ResourceType }
  | { kind: 'toggle_blockade'; targetId: string }
  | { kind: 'purchase_province'; sellerId: string; provId: string }
  | { kind: 'make_puppet'; targetId: string }
  | { kind: 'upgrade_counter_intel' }
  | { kind: 'spy_op'; targetId: string; opKind: SpyOperationKind }
  | { kind: 'vote_council'; vote: 'for' | 'against' | 'abstain' }
  | {
      kind: 'bulk_build';
      buildingId: BuildingId;
      scope: MassBuildScope;
      budgetFraction: number;
      targetNationId?: string;
    }
  | { kind: 'set_specialization'; provId: string; spec: CitySpecialization }
  | { kind: 'rebuild_province'; provId: string }
  | { kind: 'bulk_rebuild' }
  | { kind: 'trade_market'; resource: ResourceType; side: 'buy' | 'sell' }
  | { kind: 'issue_war_bond' }
  | { kind: 'toggle_auto_invest' };
