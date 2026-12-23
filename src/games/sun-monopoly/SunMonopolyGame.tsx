import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crown, Trophy } from 'lucide-react';
import { MpReconnectBanner } from '../../components/MpReconnectBanner';
import { loadMpProfile, reportMpMatchResult } from '../../engine/mpProfile';
import { consumePendingInvite, type MpChatMessage } from '../../engine/mpUtils';
import type { GameComponentProps } from '../../engine/types';
import { useParty } from '../../portal/PartyContext';
import { monopolyAudio } from './audio';
import {
  MonopolyBoard3D,
  type CameraPreset,
  type GraphicsQuality,
} from './board3d/MonopolyBoard3D';
import { computeBotAction } from './botAi';
import { MonopolyHudOverlay, type CashDeltaEvent } from './components/MonopolyHudOverlay';
import { MonopolyLobby } from './components/MonopolyLobby';
import {
  AuctionModal,
  CardOverlay,
  PropertyDetailModal,
  TradeModal,
} from './components/MonopolyModals';
import { BOT_PERSONALITIES, getTokenPortrait } from './constants';
import {
  applyMonopolyAction,
  createMonopolyMatch,
  getCurrentPlayer,
  getPlayerNetWorth,
  pushBubble,
  type PlayerSeed,
} from './engine';
import './monopolyUi.css';
import { MonopolyMpClient } from './multiplayer';
import {
  clearMonopolySavedMatch,
  loadMonopolySave,
  saveMonopolyData,
  saveMonopolyMatchSnapshot,
  unlockMonopolyAchievements,
} from './save';
import type {
  BotPersonality,
  MonopolyAction,
  MonopolyRoomListing,
  MonopolyRoomState,
  MonopolyRules,
  MonopolySaveData,
  MonopolyState,
} from './types';

function cloneState(s: MonopolyState): MonopolyState {
  return JSON.parse(JSON.stringify(s)) as MonopolyState;
}

export const SunMonopolyGame: React.FC<GameComponentProps> = () => {
  const { notifyRoomReady } = useParty();
  const [save, setSave] = useState<MonopolySaveData>(() => loadMonopolySave());
  const [screen, setScreen] = useState<'lobby' | 'game'>('lobby');
  const [gameState, setGameState] = useState<MonopolyState | null>(null);
  const [diceRollSeq, setDiceRollSeq] = useState(0);

  // 3D Viewport & HUD State
  const [quality, setQuality] = useState<GraphicsQuality>('high');
  const [camPreset, setCamPreset] = useState<CameraPreset>('overview');
  const [camRequestSeq, setCamRequestSeq] = useState(0);
  const [hoveredTileIdx, setHoveredTileIdx] = useState<number | null>(null);
  const [inspectTile, setInspectTile] = useState<number | null>(null);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState(false);
  const [cashDeltas, setCashDeltas] = useState<CashDeltaEvent[]>([]);

  // Multiplayer
  const [mpConnected, setMpConnected] = useState(false);
  const [mpLocalHost, setMpLocalHost] = useState('');
  const [mpRooms, setMpRooms] = useState<MonopolyRoomListing[]>([]);
  const [mpRoom, setMpRoom] = useState<MonopolyRoomState | null>(null);
  const [mpPlayerId, setMpPlayerId] = useState('');
  const [mpPingMs, setMpPingMs] = useState<number | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpChat, setMpChat] = useState<MpChatMessage[]>([]);
  const [mpReconnectAttempt, setMpReconnectAttempt] = useState(0);
  const [mpHostMigratedName, setMpHostMigratedName] = useState<string | null>(null);
  const [isMpMatch, setIsMpMatch] = useState(false);
  const [isSpectator, setIsSpectator] = useState(false);

  const mpRef = useRef<MonopolyMpClient | null>(null);
  const stateRef = useRef<MonopolyState | null>(null);
  const mpRoomRef = useRef<MonopolyRoomState | null>(null);
  const mpPlayerIdRef = useRef('');
  const partyNotifiedRef = useRef<string | null>(null);
  const recordedRef = useRef(false);
  const prevCashRef = useRef<Record<string, number>>({});
  const deltaIdRef = useRef(1);

  stateRef.current = gameState;
  mpRoomRef.current = mpRoom;
  mpPlayerIdRef.current = mpPlayerId;

  const myPlayerId = isMpMatch ? mpPlayerId : 'local_player';

  const commitState = useCallback((next: MonopolyState, broadcastMp = true) => {
    setGameState(next);
    stateRef.current = next;
    if (broadcastMp && mpRoomRef.current && mpRoomRef.current.hostId === mpPlayerIdRef.current) {
      mpRef.current?.sendHostState(next);
    }
  }, []);

  const performAction = useCallback(
    (actorId: string, action: MonopolyAction) => {
      if (isMpMatch && mpRoomRef.current && mpRoomRef.current.hostId !== mpPlayerIdRef.current) {
        if (actorId === mpPlayerIdRef.current) {
          mpRef.current?.sendAction(action);
        }
        return;
      }
      const cur = stateRef.current;
      if (!cur) return;
      const next = cloneState(cur);
      const res = applyMonopolyAction(next, actorId, action);
      if (!res.ok) return;

      if (action.type === 'roll_dice') {
        monopolyAudio.playDiceRoll();
        setDiceRollSeq((n) => n + 1);
      } else if (action.type === 'buy_property') {
        monopolyAudio.playCashOut();
      } else if (action.type === 'build_house') {
        monopolyAudio.playBuild();
      } else if (action.type === 'auction_bid') {
        monopolyAudio.playAuctionGavel();
      } else if (action.type === 'pay_jail_bail' || action.type === 'use_jail_card') {
        monopolyAudio.playJail();
      } else if (action.type === 'accept_trade' || action.type === 'settle_debt') {
        monopolyAudio.playCashIn();
      }
      commitState(next, true);
    },
    [commitState, isMpMatch],
  );

  // Track live cash deltas (+₺ / -₺ floating popups on player medallions)
  useEffect(() => {
    if (!gameState) {
      prevCashRef.current = {};
      return;
    }
    const prev = prevCashRef.current;
    const spawned: CashDeltaEvent[] = [];
    for (const p of gameState.players) {
      if (typeof prev[p.id] === 'number' && prev[p.id] !== p.cash) {
        spawned.push({
          id: deltaIdRef.current++,
          playerId: p.id,
          delta: p.cash - prev[p.id],
        });
      }
      prev[p.id] = p.cash;
    }
    if (spawned.length > 0) {
      setCashDeltas((list) => [...list.slice(-10), ...spawned]);
      const ids = new Set(spawned.map((s) => s.id));
      const timer = window.setTimeout(() => {
        setCashDeltas((list) => list.filter((item) => !ids.has(item.id)));
      }, 2200);
      return () => window.clearTimeout(timer);
    }
  }, [gameState]);

  const handleSelectCamera = useCallback((preset: CameraPreset) => {
    setCamPreset(preset);
    setCamRequestSeq((n) => n + 1);
  }, []);

  // Global Keyboard Shortcuts (SPACE, 1-2-3, ESC)
  useEffect(() => {
    if (screen !== 'game') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape') {
        setInspectTile(null);
        setTradeOpen(false);
        setPortfolioOpen(false);
        return;
      }
      if (e.key === '1') {
        handleSelectCamera('overview');
        return;
      }
      if (e.key === '2') {
        handleSelectCamera('follow');
        return;
      }
      if (e.key === '3') {
        handleSelectCamera('top');
        return;
      }
      if (e.code === 'Space') {
        const cur = stateRef.current;
        if (!cur) return;
        if (cur.drawnCard) {
          e.preventDefault();
          performAction(myPlayerId, { type: 'dismiss_card' });
          return;
        }
        const activeP = getCurrentPlayer(cur);
        const myTurnNow = !isSpectator && activeP?.id === myPlayerId && !activeP.isBot;
        if (!myTurnNow) return;
        if (cur.phase === 'await_roll') {
          e.preventDefault();
          performAction(myPlayerId, { type: 'roll_dice' });
        } else if (cur.phase === 'await_end') {
          e.preventDefault();
          performAction(myPlayerId, { type: 'end_turn' });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, myPlayerId, isSpectator, performAction, handleSelectCamera]);

  // Connect /ws/monopoly client
  useEffect(() => {
    const client = new MonopolyMpClient();
    mpRef.current = client;

    client.connect({
      onOpen: () => {
        setMpConnected(true);
        setMpReconnectAttempt(0);
        setMpError(null);
      },
      onClose: () => setMpConnected(false),
      onReconnecting: (attempt) => setMpReconnectAttempt(attempt),
      onWelcome: (pid) => setMpPlayerId(pid),
      onRoomsList: (rooms, host) => {
        setMpRooms(rooms);
        if (host) setMpLocalHost(host);
      },
      onRoomState: (room) => {
        setMpRoom(room);
        setMpError(null);
        if (
          room &&
          room.hostId === mpPlayerIdRef.current &&
          !room.inGame &&
          partyNotifiedRef.current !== room.code
        ) {
          partyNotifiedRef.current = room.code;
          notifyRoomReady({ gameId: 'sun-monopoly', code: room.code });
        }
        if (!room) {
          partyNotifiedRef.current = null;
          setMpChat([]);
        }
      },
      onHostMigrated: (_id, name, room) => {
        setMpRoom(room);
        setMpHostMigratedName(name);
        setTimeout(() => setMpHostMigratedName(null), 4000);
      },
      onChat: (msg) => setMpChat((prev) => [...prev.slice(-49), msg]),
      onMatchStart: (room, opts) => {
        recordedRef.current = false;
        prevCashRef.current = {};
        setMpRoom(room);
        setIsMpMatch(true);
        const spec = Boolean(
          opts?.spectator || !room.players.some((p) => p.id === mpPlayerIdRef.current),
        );
        setIsSpectator(spec);
        if (room.hostId === mpPlayerIdRef.current) {
          const seeds: PlayerSeed[] = room.players.map((p) => ({
            id: p.id,
            name: p.name,
            color: p.color,
            token: p.token,
            isBot: false,
          }));
          const fresh = createMonopolyMatch({ players: seeds, rules: room.rules });
          commitState(fresh, true);
        }
        setScreen('game');
      },
      onClientAction: (fromId, action) => {
        if (mpRoomRef.current?.hostId === mpPlayerIdRef.current) {
          performAction(fromId, action);
        }
      },
      onHostState: (remote) => {
        const prev = stateRef.current;
        if (
          prev &&
          prev.phase === 'await_roll' &&
          remote.phase !== 'await_roll' &&
          remote.lastDice
        ) {
          setDiceRollSeq((n) => n + 1);
          monopolyAudio.playDiceRoll();
        }
        setGameState(remote);
        stateRef.current = remote;
      },
      onPing: (ms) => setMpPingMs(ms),
      onError: (msg) => setMpError(msg),
    });

    const inv = consumePendingInvite('sun-monopoly');
    if (inv) {
      const s = loadMonopolySave();
      client.joinRoom(
        inv.code,
        { name: s.playerName, token: s.token, color: s.color },
        inv.password ?? '',
        Boolean(inv.spectator),
      );
    }

    return () => client.disconnect();
  }, [commitState, notifyRoomReady, performAction]);

  // Bot turn runner (Solo or MP Host)
  useEffect(() => {
    if (screen !== 'game' || !gameState || gameState.phase === 'game_over') return;
    if (isMpMatch && mpRoomRef.current?.hostId !== mpPlayerIdRef.current) return;

    const actingBotId = (() => {
      if (gameState.trade) {
        const toP = gameState.players.find((p) => p.id === gameState.trade!.toId);
        if (toP?.isBot) return toP.id;
      }
      if (gameState.phase === 'auction' && gameState.auction) {
        const bidP = gameState.players.find(
          (p) => p.id === gameState.auction!.currentBidderId,
        );
        if (bidP?.isBot) return bidP.id;
      }
      const cur = getCurrentPlayer(gameState);
      return cur?.isBot ? cur.id : null;
    })();

    if (!actingBotId) return;

    const timer = window.setTimeout(() => {
      const cur = stateRef.current;
      if (!cur) return;
      const decision = computeBotAction(cur, actingBotId);
      if (!decision) return;
      const next = cloneState(cur);
      const res = applyMonopolyAction(next, actingBotId, decision.action);
      if (res.ok) {
        if (decision.quote) pushBubble(next, actingBotId, decision.quote);
        if (decision.action.type === 'roll_dice') {
          monopolyAudio.playDiceRoll();
          setDiceRollSeq((n) => n + 1);
        }
        commitState(next, true);
      }
    }, 850);

    return () => window.clearTimeout(timer);
  }, [gameState, screen, isMpMatch, commitState]);

  // Game Over stats, achievements & ELO report
  useEffect(() => {
    if (!gameState || gameState.phase !== 'game_over' || recordedRef.current) return;
    recordedRef.current = true;
    const won = gameState.winnerId === myPlayerId;
    monopolyAudio.playVictory();
    if (!isMpMatch) clearMonopolySavedMatch();

    const me = gameState.players.find((p) => p.id === myPlayerId);
    setSave((prev) => {
      const next: MonopolySaveData = {
        ...prev,
        matchesPlayed: prev.matchesPlayed + 1,
        wins: prev.wins + (won ? 1 : 0),
        totalCashWon: prev.totalCashWon + (won && me ? me.cash : 0),
        totalHousesBuilt: prev.totalHousesBuilt + (me?.stats.housesBuilt ?? 0),
        totalAuctionsWon: prev.totalAuctionsWon + (me?.stats.auctionsWon ?? 0),
        totalTradesDone: prev.totalTradesDone + (me?.stats.tradesDone ?? 0),
        turkeyWins: prev.turkeyWins + (won && gameState.rules.boardId === 'turkey' ? 1 : 0),
        worldWins: prev.worldWins + (won && gameState.rules.boardId === 'world' ? 1 : 0),
        savedMatch: null,
      };
      const cands: string[] = [];
      if (next.wins >= 1) cands.push('first_win');
      if (next.totalHousesBuilt >= 10) cands.push('hotel_tycoon');
      if (next.totalHousesBuilt >= 25) cands.push('collector_20');
      if (next.totalTradesDone >= 3) cands.push('smart_trader');
      if (next.totalAuctionsWon >= 3) cands.push('auction_hunter');
      if (next.turkeyWins >= 1) cands.push('turkey_tour');
      if (next.worldWins >= 1) cands.push('world_tour');
      if (won && me && me.cash >= 3000) cands.push('millionaire');
      if (next.matchesPlayed >= 5) cands.push('veteran_5');
      const { next: withAch } = unlockMonopolyAchievements(next, cands);
      saveMonopolyData(withAch);
      return withAch;
    });

    if (isMpMatch && mpRoomRef.current) {
      const myProf = loadMpProfile();
      reportMpMatchResult({
        matchId: gameState.matchId,
        game: 'monopoly',
        mode: gameState.rules.boardId,
        won,
        participants: gameState.players.map((p) => ({
          id: p.id === myPlayerId ? myProf.id : p.id,
          name: p.name,
          won: p.id === gameState.winnerId,
        })),
      }).catch(() => {});
    }
  }, [gameState, isMpMatch, myPlayerId]);

  const startSolo = (rules: MonopolyRules, totalPlayers: number) => {
    recordedRef.current = false;
    prevCashRef.current = {};
    setIsMpMatch(false);
    setIsSpectator(false);
    setPortfolioOpen(false);
    const botOrder: BotPersonality[] = ['baron', 'trader', 'cautious', 'lucky', 'baron'];
    const seeds: PlayerSeed[] = [
      {
        id: 'local_player',
        name: save.playerName || 'Başkan',
        color: save.color,
        token: save.token,
      },
    ];
    for (let i = 0; i < totalPlayers - 1; i++) {
      const pers = botOrder[i % botOrder.length];
      const meta = BOT_PERSONALITIES[pers];
      seeds.push({
        id: `bot_${i + 1}`,
        name: i === 4 ? 'Baron II' : meta.name,
        color: meta.defaultColor,
        token: meta.defaultToken,
        isBot: true,
        personality: pers,
      });
    }
    const fresh = createMonopolyMatch({ players: seeds, rules });
    setGameState(fresh);
    stateRef.current = fresh;
    setScreen('game');
  };

  if (screen === 'lobby' || !gameState) {
    return (
      <MonopolyLobby
        save={save}
        mpConnected={mpConnected}
        mpLocalHost={mpLocalHost}
        mpRooms={mpRooms}
        mpRoom={mpRoom}
        mpPlayerId={mpPlayerId}
        mpPingMs={mpPingMs}
        mpError={mpError}
        mpChat={mpChat}
        onUpdateProfile={(patch) => {
          setSave((prev) => {
            const next = { ...prev, ...patch };
            saveMonopolyData(next);
            return next;
          });
        }}
        onStartSolo={startSolo}
        onResumeSaved={() => {
          if (save.savedMatch) {
            recordedRef.current = false;
            prevCashRef.current = {};
            setIsMpMatch(false);
            setGameState(save.savedMatch);
            stateRef.current = save.savedMatch;
            setScreen('game');
          }
        }}
        onRefreshRooms={() => mpRef.current?.refreshRooms()}
        onCreateRoom={(rules, maxP, pw) =>
          mpRef.current?.createRoom(
            { name: save.playerName, token: save.token, color: save.color },
            rules,
            maxP,
            pw,
          )
        }
        onJoinRoom={(code, pw, spec) =>
          mpRef.current?.joinRoom(
            code,
            { name: save.playerName, token: save.token, color: save.color },
            pw,
            spec,
          )
        }
        onLeaveRoom={() => mpRef.current?.leaveRoom()}
        onSendChat={(text) => mpRef.current?.sendChat(text)}
        onStartMpMatch={() => mpRef.current?.startMatch()}
      />
    );
  }

  const winner = gameState.winnerId
    ? gameState.players.find((p) => p.id === gameState.winnerId)
    : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#030e09] text-slate-100">
      {isMpMatch && (
        <MpReconnectBanner
          reconnecting={!mpConnected && mpReconnectAttempt > 0}
          attempt={mpReconnectAttempt}
          onRetryNow={() => mpRef.current?.retryNow()}
          hostMigratedName={mpHostMigratedName}
        />
      )}

      {/* 100% FULL-BLEED 3D ROYAL TABLETOP VIEWPORT */}
      <MonopolyBoard3D
        state={gameState}
        diceRollSeq={diceRollSeq}
        quality={quality}
        camPreset={camPreset}
        camRequestSeq={camRequestSeq}
        onTileClick={(idx) => setInspectTile(idx)}
        onHoverTile={setHoveredTileIdx}
      />

      {/* FLOATING ROYAL ART DECO HUD + PORTFOLIO DRAWER */}
      <MonopolyHudOverlay
        state={gameState}
        myPlayerId={myPlayerId}
        isSpectator={isSpectator}
        isMpMatch={isMpMatch}
        mpConnected={mpConnected}
        mpPingMs={mpPingMs}
        hoveredTileIdx={hoveredTileIdx}
        quality={quality}
        camPreset={camPreset}
        cashDeltas={cashDeltas}
        portfolioOpen={portfolioOpen}
        saveFeedback={saveFeedback}
        onSelectCamera={handleSelectCamera}
        onChangeQuality={setQuality}
        onTogglePortfolio={(open) =>
          setPortfolioOpen((prev) => (typeof open === 'boolean' ? open : !prev))
        }
        onOpenTrade={() => setTradeOpen(true)}
        onSaveMatch={() => {
          saveMonopolyMatchSnapshot(gameState);
          setSave(loadMonopolySave());
          setSaveFeedback(true);
          setTimeout(() => setSaveFeedback(false), 1800);
        }}
        onExitToLobby={() => {
          if (isMpMatch) mpRef.current?.leaveRoom();
          setPortfolioOpen(false);
          setScreen('lobby');
        }}
        onInspectTile={(idx) => setInspectTile(idx)}
        onBuildHouse={(idx) => performAction(myPlayerId, { type: 'build_house', tileIndex: idx })}
        onSellHouse={(idx) => performAction(myPlayerId, { type: 'sell_house', tileIndex: idx })}
        onMortgage={(idx) =>
          performAction(myPlayerId, { type: 'mortgage_property', tileIndex: idx })
        }
        onUnmortgage={(idx) =>
          performAction(myPlayerId, { type: 'unmortgage_property', tileIndex: idx })
        }
        onRollDice={() => performAction(myPlayerId, { type: 'roll_dice' })}
        onBuyProperty={() => performAction(myPlayerId, { type: 'buy_property' })}
        onDeclineProperty={() => performAction(myPlayerId, { type: 'decline_property' })}
        onEndTurn={() => performAction(myPlayerId, { type: 'end_turn' })}
        onPayJailBail={() => performAction(myPlayerId, { type: 'pay_jail_bail' })}
        onUseJailCard={() => performAction(myPlayerId, { type: 'use_jail_card' })}
        onSettleDebt={() => performAction(myPlayerId, { type: 'settle_debt' })}
        onDeclareBankruptcy={() => performAction(myPlayerId, { type: 'declare_bankruptcy' })}
      />

      {/* COLLECTIBLE PARCHMENT DEED & ROYAL MODALS */}
      {inspectTile !== null && (
        <PropertyDetailModal
          state={gameState}
          tileIndex={inspectTile}
          myPlayerId={myPlayerId}
          onBuild={() =>
            performAction(myPlayerId, { type: 'build_house', tileIndex: inspectTile })
          }
          onSell={() =>
            performAction(myPlayerId, { type: 'sell_house', tileIndex: inspectTile })
          }
          onMortgage={() =>
            performAction(myPlayerId, { type: 'mortgage_property', tileIndex: inspectTile })
          }
          onUnmortgage={() =>
            performAction(myPlayerId, { type: 'unmortgage_property', tileIndex: inspectTile })
          }
          onClose={() => setInspectTile(null)}
        />
      )}

      {gameState.phase === 'auction' && gameState.auction && (
        <AuctionModal
          state={gameState}
          myPlayerId={myPlayerId}
          onBid={(amt) => performAction(myPlayerId, { type: 'auction_bid', amount: amt })}
          onPass={() => performAction(myPlayerId, { type: 'auction_pass' })}
        />
      )}

      {(tradeOpen || Boolean(gameState.trade)) && (
        <TradeModal
          state={gameState}
          myPlayerId={myPlayerId}
          onPropose={(offer) => performAction(myPlayerId, { type: 'propose_trade', offer })}
          onAccept={() => performAction(myPlayerId, { type: 'accept_trade' })}
          onReject={() => performAction(myPlayerId, { type: 'reject_trade' })}
          onClose={() => setTradeOpen(false)}
        />
      )}

      {gameState.drawnCard && (
        <CardOverlay
          state={gameState}
          onDismiss={() => performAction(myPlayerId, { type: 'dismiss_card' })}
        />
      )}

      {/* ROYAL VICTORY SHOWCASE */}
      {gameState.phase === 'game_over' && winner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 backdrop-blur-md">
          <div className="mono-mahogany mono-modal-in relative w-full max-w-md overflow-hidden rounded-3xl p-7 text-center text-amber-50 space-y-5">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-amber-400/20 to-transparent" />
            <div className="relative flex flex-col items-center gap-3">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/15 px-4 py-1 text-[10px] font-black uppercase tracking-[0.26em] text-amber-300">
                <Trophy className="h-3.5 w-3.5" /> Maçın Şampiyonu
              </div>
              <div
                className="flex h-24 w-24 items-center justify-center rounded-2xl border-2 bg-black/55 p-2 shadow-2xl"
                style={{
                  borderColor: winner.color,
                  boxShadow: `0 0 36px ${winner.color}55`,
                }}
              >
                <img
                  src={getTokenPortrait(winner.token)}
                  alt={winner.name}
                  className="h-full w-full object-contain mono-portrait-drop"
                />
              </div>
              <h2 className="mono-serif flex items-center gap-2 text-3xl font-black text-amber-100">
                <Crown className="h-7 w-7 text-amber-400" /> {winner.name}
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-2xl border border-amber-400/25 bg-black/45 p-3 text-xs">
              <div>
                <div className="text-[10px] text-amber-200/65 uppercase">Nakit</div>
                <div className="font-mono-num mt-0.5 text-sm font-black text-emerald-300">
                  ₺{winner.cash}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-amber-200/65 uppercase">Servet</div>
                <div className="font-mono-num mt-0.5 text-sm font-black text-amber-300">
                  ₺{getPlayerNetWorth(gameState, winner.id)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-amber-200/65 uppercase">Binalar</div>
                <div className="font-mono-num mt-0.5 text-sm font-black text-sky-300">
                  {winner.stats.housesBuilt}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setScreen('lobby')}
              className="mono-gold-btn w-full rounded-xl py-3 text-xs font-black tracking-[0.2em] uppercase cursor-pointer"
            >
              Lobiye Dön
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
