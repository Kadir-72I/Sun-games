import type { MpChatMessage } from '../../engine/mpUtils';

export type BoardId = 'turkey' | 'world';

export type TokenId =
  | 'crown'
  | 'car'
  | 'plane'
  | 'yacht'
  | 'rocket'
  | 'diamond'
  | 'cat'
  | 'mask';

export type BotPersonality = 'baron' | 'trader' | 'cautious' | 'lucky';

export type ColorGroupId =
  | 'brown'
  | 'lightblue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'darkblue';

export type TileKind =
  | 'go'
  | 'property'
  | 'station'
  | 'utility'
  | 'tax'
  | 'chance'
  | 'community'
  | 'jail'
  | 'free_parking'
  | 'go_to_jail';

export interface BoardTile {
  index: number;
  kind: TileKind;
  name: string;
  shortName?: string;
  group?: ColorGroupId;
  price?: number;
  houseCost?: number;
  /** [base, 1h, 2h, 3h, 4h, hotel] */
  rent?: [number, number, number, number, number, number];
  mortgage?: number;
  taxAmount?: number;
}

export type CardEffect =
  | { kind: 'cash'; amount: number }
  | { kind: 'move_to'; tileIndex: number; collectGo?: boolean }
  | { kind: 'move_steps'; steps: number }
  | { kind: 'nearest_station'; doubleRent?: boolean }
  | { kind: 'go_to_jail' }
  | { kind: 'jail_free_card' }
  | { kind: 'repairs'; perHouse: number; perHotel: number }
  | { kind: 'pay_each'; amount: number }
  | { kind: 'collect_each'; amount: number };

export interface ChanceCard {
  id: string;
  deck: 'chance' | 'community';
  title: string;
  text: string;
  effect: CardEffect;
}

export interface MonopolyRules {
  boardId: BoardId;
  startingCash: number;
  freeParkingPot: boolean;
  doubleGoSalary: boolean;
  quickStart: boolean;
  turnTimerSec: number;
}

export interface PropertyOwnership {
  ownerId: string;
  /** 0 = arsa, 1..4 = ev, 5 = otel */
  houses: number;
  mortgaged: boolean;
}

export interface AuctionState {
  tileIndex: number;
  highestBid: number;
  highestBidderId: string | null;
  activeBidderIds: string[];
  currentBidderId: string;
  startedAt: number;
}

export interface TradeOffer {
  id: string;
  fromId: string;
  toId: string;
  giveTiles: number[];
  giveCash: number;
  giveJailCards: number;
  wantTiles: number[];
  wantCash: number;
  wantJailCards: number;
  createdAt: number;
}

export interface MonopolyPlayer {
  id: string;
  name: string;
  color: string;
  token: TokenId;
  isBot: boolean;
  personality?: BotPersonality;
  cash: number;
  position: number;
  inJail: boolean;
  jailTurns: number;
  jailFreeCards: number;
  bankrupt: boolean;
  doublesStreak: number;
  stats: {
    rentPaid: number;
    rentCollected: number;
    housesBuilt: number;
    auctionsWon: number;
    tradesDone: number;
  };
}

export interface MonopolyLogEntry {
  id: number;
  text: string;
  tone: 'info' | 'cash' | 'warn' | 'good' | 'trade' | 'jail';
  ts: number;
}

export interface DrawnCardBanner {
  card: ChanceCard;
  playerName: string;
  drawnAt: number;
}

export interface BotQuoteBubble {
  playerId: string;
  text: string;
  expiresAt: number;
}

export type MonopolyPhase =
  | 'await_roll'
  | 'await_buy'
  | 'auction'
  | 'await_end'
  | 'in_debt'
  | 'game_over';

export interface MonopolyState {
  matchId: string;
  rules: MonopolyRules;
  phase: MonopolyPhase;
  players: MonopolyPlayer[];
  turnIndex: number;
  roundNumber: number;
  properties: Record<number, PropertyOwnership>;
  lastDice: [number, number] | null;
  rolledDouble: boolean;
  freeParkingPool: number;
  pendingBuyTile: number | null;
  debtAmount: number;
  debtCreditorId: string | null; // null = bank
  auction: AuctionState | null;
  trade: TradeOffer | null;
  drawnCard: DrawnCardBanner | null;
  chanceDeck: string[];
  communityDeck: string[];
  logs: MonopolyLogEntry[];
  bubbles: BotQuoteBubble[];
  winnerId: string | null;
  nextLogId: number;
  updatedAt: number;
  /** Optional deterministic dice override used only by unit tests */
  rngCounter?: number;
}

export type MonopolyAction =
  | { type: 'roll_dice'; forcedDice?: [number, number] }
  | { type: 'pay_jail_bail' }
  | { type: 'use_jail_card' }
  | { type: 'buy_property' }
  | { type: 'decline_property' }
  | { type: 'auction_bid'; amount: number }
  | { type: 'auction_pass' }
  | { type: 'build_house'; tileIndex: number }
  | { type: 'sell_house'; tileIndex: number }
  | { type: 'mortgage_property'; tileIndex: number }
  | { type: 'unmortgage_property'; tileIndex: number }
  | { type: 'propose_trade'; offer: Omit<TradeOffer, 'id' | 'fromId' | 'createdAt'> }
  | { type: 'accept_trade' }
  | { type: 'reject_trade' }
  | { type: 'settle_debt' }
  | { type: 'declare_bankruptcy' }
  | { type: 'dismiss_card' }
  | { type: 'end_turn' };

export interface MonopolySaveData {
  playerName: string;
  token: TokenId;
  color: string;
  matchesPlayed: number;
  wins: number;
  totalCashWon: number;
  totalHousesBuilt: number;
  totalAuctionsWon: number;
  totalTradesDone: number;
  bankruptciesCaused: number;
  turkeyWins: number;
  worldWins: number;
  playTimeSeconds: number;
  unlockedAchievements: string[];
  savedMatch: MonopolyState | null;
  lastPlayedAt?: string;
}

export interface MonopolyRoomListing {
  game: 'monopoly';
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

export interface MonopolyRoomPlayer {
  id: string;
  name: string;
  token: TokenId;
  color: string;
  ready: boolean;
  connected: boolean;
}

export interface MonopolyRoomState {
  code: string;
  hostId: string;
  hasPassword: boolean;
  rules: MonopolyRules;
  maxPlayers: number;
  inGame: boolean;
  spectatorCount: number;
  rematchVotes: string[];
  players: MonopolyRoomPlayer[];
}

export interface MonopolyLobbyChat extends MpChatMessage {}
