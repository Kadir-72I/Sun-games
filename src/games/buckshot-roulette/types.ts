export type BuckshotMode = 'classic' | 'double_or_nothing' | 'pvp_lan';

export type ShellType = 'live' | 'blank';

export type ItemId =
  | 'magnifying_glass'
  | 'hand_saw'
  | 'drink'
  | 'medkit'
  | 'handcuffs'
  | 'inverter'
  | 'burner_phone'
  | 'adrenaline'
  | 'expired_medicine';

export type SeatIndex = 0 | 1 | 2 | 3; // 0 = Host / Solo, 1..3 = Dealer AI or LAN Players

export type TableAnimKind =
  | 'none'
  | 'rack_reveal'
  | 'shell_loading_seq'
  | 'loading_shells'
  | 'dealing_items'
  | 'aim_opponent'
  | 'aim_self'
  | 'fire_live'
  | 'fire_blank'
  | 'eject_shell'
  | 'saw_barrel'
  | 'cuff_target'
  | 'use_item'
  | 'life_support_cut'
  | 'doctor_revive'
  | 'stage_clear';

export interface LastItemFx {
  seq: number;
  actorSeat: SeatIndex;
  itemId: ItemId;
  stolenFromSeat?: SeatIndex;
  outcome?: 'heal' | 'poison' | 'live' | 'blank';
}

export interface ItemSpec {
  id: ItemId;
  name: string;
  shortName: string;
  desc: string;
  color: string;
  accent: string;
  hotkey: string;
}

export interface PlayerSeatState {
  seat: SeatIndex;
  name: string;
  isAi: boolean;
  hp: number;
  maxHp: number;
  lifeSupportCut: boolean; // Stage 3 sudden-death wire cut (<=2 HP -> no healing!)
  handcuffed: boolean; // Will skip their next turn
  cuffedImmunity: boolean; // Prevents infinite back-to-back handcuff lock
  items: ItemId[]; // Max 8 slots in metal table tray
}

export interface PrivateIntel {
  seat: SeatIndex;
  id: number;
  title: string;
  detail: string;
  shellType?: ShellType;
  shellOffset?: number; // 0 = current chamber, 1 = 2nd shell, etc.
}

export interface EjectedShellFx {
  id: number;
  shell: ShellType;
  reason: 'fired_live' | 'fired_blank' | 'ejected_drink';
  at: number;
}

export interface BuckshotMatchState {
  mode: BuckshotMode;
  stage: number; // 1..3 within current set
  subRoundIndex: number; // 0, 1, 2... shell reload index within current stage
  revivalCount: number; // Classic Stage 1-2 Doctor revivals
  setNumber: number; // 1, 2, 3... in Double or Nothing
  cashPot: number; // Current accumulated $ winnings
  awaitingCashOutChoice: boolean; // True after clearing Stage 3 in Double or Nothing
  finished: boolean;
  winnerSeat: SeatIndex | null;
  cashedOut: boolean;

  seats: PlayerSeatState[];
  turnSeat: SeatIndex;
  awaitingStealTarget: boolean; // True after player uses Adrenaline and must pick an opponent item!
  stealTargetSeat?: SeatIndex;

  // Shotgun & Chamber
  chamber: ShellType[]; // Remaining hidden shells (chamber[0] is currently in barrel)
  revealedLoadout: { live: number; blank: number }; // Shown openly on table during rack_reveal!
  showRackReveal: boolean; // True while shells are displayed openly on the table before loading
  sawedOff: boolean; // Next live shot deals 2 dmg
  aimTarget: SeatIndex | null; // Who the shotgun is currently pointed at

  // Visual / Narrative feedback
  anim: TableAnimKind;
  animSeq: number;
  lastShotOutcome: {
    shooter: SeatIndex;
    target: SeatIndex;
    shell: ShellType;
    damage: number;
    keptTurn: boolean;
  } | null;
  ejectedHistory: EjectedShellFx[]; // Shells spent/ejected during current load (visible on table!)
  lastItemFx: LastItemFx | null;
  privateIntel: PrivateIntel | null;
  statusHeadline: string;
  statusSubline: string;
  dealerMood: 'calm' | 'grin' | 'hurt' | 'angry' | 'shocked';
  actionLog: { id: number; text: string; tone: 'neutral' | 'live' | 'blank' | 'item' | 'warn' }[];
}

/** Network-safe snapshot where secret chamber order & opponent's private intel are masked! */
export interface PublicBuckshotView {
  mode: BuckshotMode;
  stage: number;
  revivalCount?: number;
  setNumber: number;
  cashPot: number;
  awaitingCashOutChoice: boolean;
  finished: boolean;
  winnerSeat: SeatIndex | null;
  cashedOut: boolean;
  mySeat: SeatIndex;
  isSpectator?: boolean;
  stageWins?: number[];

  seats: PlayerSeatState[];
  turnSeat: SeatIndex;
  awaitingStealTarget: boolean;
  stealTargetSeat?: SeatIndex;

  chamberCount: number;
  revealedLoadout: { live: number; blank: number };
  showRackReveal: boolean;
  sawedOff: boolean;
  aimTarget: SeatIndex | null;

  anim: TableAnimKind;
  animSeq: number;
  lastShotOutcome: BuckshotMatchState['lastShotOutcome'];
  ejectedHistory: EjectedShellFx[];
  lastItemFx: LastItemFx | null;
  myIntel: PrivateIntel | null;
  statusHeadline: string;
  statusSubline: string;
  dealerMood: BuckshotMatchState['dealerMood'];
  actionLog: BuckshotMatchState['actionLog'];
}

export type BuckshotPlayerAction =
  | { type: 'shoot'; targetSeat: SeatIndex }
  | { type: 'use_item'; itemIndex: number; targetSeat?: SeatIndex }
  | { type: 'steal_item'; opponentItemIndex: number; targetSeat?: SeatIndex }
  | { type: 'cancel_steal' }
  | { type: 'cash_out' }
  | { type: 'double_down' };

export interface BuckshotSaveData {
  playerName: string;
  classicWins: number;
  matchesPlayed: number;
  bestCashOut: number;
  highestDoubleSet: number;
  totalLiveHits: number;
  totalSelfBlanks: number;
  doubleOrNothingUnlocked: boolean;
  unlockedAchievements: string[];
  playTimeSeconds: number;
  lastPlayedAt: number;
}

export interface BuckshotRoomListing {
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

export interface BuckshotRoomPlayer {
  id: string;
  name: string;
  seat: SeatIndex;
  ready: boolean;
  connected?: boolean;
  wins?: number;
}

export interface BuckshotRoomState {
  code: string;
  hostId: string;
  roundsMode: 'bo3' | 'single';
  maxPlayers?: 2 | 3 | 4;
  turnTimerSec?: number;
  hasPassword?: boolean;
  spectatorCount?: number;
  rematchVotes?: string[];
  inGame: boolean;
  players: BuckshotRoomPlayer[];
}
