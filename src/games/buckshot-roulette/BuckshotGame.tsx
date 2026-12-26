import React, { useCallback, useEffect, useRef, useState } from 'react';
import { coreAudio } from '../../engine/audio';
import { consumePendingInvite, type MpChatMessage } from '../../engine/mpUtils';
import type { GameComponentProps } from '../../engine/types';
import { useParty } from '../../portal/PartyContext';
import { buckshotAudio } from './audio';
import type { CrateQueueEntry } from './components/Buckshot3DViewport';
import { BuckshotLobby } from './components/BuckshotLobby';
import { TableScene } from './components/TableScene';
import { BuckshotEngine } from './engine';
import { BuckshotMpClient } from './multiplayer';
import { loadBuckshotSave, saveBuckshotData } from './save';
import type {
  BuckshotPlayerAction,
  BuckshotRoomListing,
  BuckshotRoomState,
  BuckshotSaveData,
  ItemId,
  PublicBuckshotView,
  SeatIndex,
  ShellType,
} from './types';

export const BuckshotGame: React.FC<GameComponentProps> = ({ onExitToPortal }) => {
  const { notifyRoomReady } = useParty();
  const partyNotifiedCodeRef = useRef<string | null>(null);
  const [save, setSave] = useState<BuckshotSaveData>(() => loadBuckshotSave());
  const [screen, setScreen] = useState<'lobby' | 'table'>('lobby');
  const [view, setView] = useState<PublicBuckshotView | null>(null);

  // Visual & audio choreography state
  const [localAimDirection, setLocalAimDirection] = useState<'neutral' | 'opponent' | 'self'>(
    'neutral',
  );
  const [flashKind, setFlashKind] = useState<'none' | 'live' | 'blank' | 'eject'>('none');
  const [ejectedShell, setEjectedShell] = useState<ShellType | null>(null);
  const [screenShake, setScreenShake] = useState(false);
  const [revivePhase, setRevivePhase] = useState<'none' | 'blackout' | 'shock' | 'recover'>('none');
  const [doctorRevivePhase, setDoctorRevivePhase] = useState<'none' | 'flatline' | 'shock' | 'bathroom'>('none');
  const [hitImpactFlash, setHitImpactFlash] = useState(false);
  const [aimSelectMode, setAimSelectMode] = useState(false);
  const [poisonBlur, setPoisonBlur] = useState(false);
  const [ps1Mode, setPs1Mode] = useState(false);
  const [busyAnimating, setBusyAnimating] = useState(false);
  const [crateQueue, setCrateQueue] = useState<CrateQueueEntry[]>([]);
  const [lastPlacedCrateItem, setLastPlacedCrateItem] = useState<{
    seq: number;
    slotIndex: number;
    itemId: ItemId;
  } | null>(null);
  const [muted, setMuted] = useState(buckshotAudio.muted);
  const [clubDroneOn, setClubDroneOn] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [newlyUnlockedAchievements, setNewlyUnlockedAchievements] = useState<string[]>([]);

  // LAN 2-4P Multiplayer state
  const [mpConnected, setMpConnected] = useState(false);
  const [mpLocalHost, setMpLocalHost] = useState('');
  const [mpRooms, setMpRooms] = useState<BuckshotRoomListing[]>([]);
  const [mpRoom, setMpRoom] = useState<BuckshotRoomState | null>(null);
  const [mpPlayerId, setMpPlayerId] = useState('');
  const [mpIsSpectator, setMpIsSpectator] = useState(false);
  const [mpPingMs, setMpPingMs] = useState<number | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpChat, setMpChat] = useState<MpChatMessage[]>([]);
  const [emoteToast, setEmoteToast] = useState<string | null>(null);
  const [turnSecondsLeft, setTurnSecondsLeft] = useState<number | null>(null);
  const [focusedOppSeat, setFocusedOppSeat] = useState<SeatIndex>(1);
  const [autoOpenLan, setAutoOpenLan] = useState(false);

  const engineRef = useRef<BuckshotEngine | null>(null);
  const mpClientRef = useRef<BuckshotMpClient | null>(null);
  const mpRoomRef = useRef<BuckshotRoomState | null>(null);
  const mpPlayerIdRef = useRef('');
  const focusedOppSeatRef = useRef<SeatIndex>(1);
  const matchRecordedRef = useRef(false);
  const matchEndNotifiedRef = useRef(false);
  const prevAnimSeqRef = useRef(0);
  const crateSeqRef = useRef(1);
  const crateQueueRef = useRef<CrateQueueEntry[]>([]);
  const aimSelectModeRef = useRef(false);
  const guestCrateReadyRef = useRef<Set<string>>(new Set());
  const rackOpenedAtRef = useRef<number>(0);
  const [guestReadyTick, setGuestReadyTick] = useState(0);
  const localMatchStatsRef = useRef({
    liveHits: 0,
    selfBlanks: 0,
    consecutiveSelfBlanks: 0,
    maxConsecutiveSelfBlanks: 0,
    sawedDoubleHit: false,
    usedAdrenalineSteal: false,
    doctorRevived: false,
    expiredMedicineHealed: false,
    inverterArmedForShot: false,
    saboteurHit: false,
  });
  const timersRef = useRef<number[]>([]);

  mpRoomRef.current = mpRoom;
  mpPlayerIdRef.current = mpPlayerId;
  focusedOppSeatRef.current = focusedOppSeat;
  crateQueueRef.current = crateQueue;
  aimSelectModeRef.current = aimSelectMode;

  useEffect(() => {
    if (mpRoom && mpRoom.hostId === mpPlayerId && !mpRoom.inGame && partyNotifiedCodeRef.current !== mpRoom.code) {
      partyNotifiedCodeRef.current = mpRoom.code;
      notifyRoomReady({ gameId: 'buckshot-roulette', code: mpRoom.code });
    } else if (!mpRoom) {
      partyNotifiedCodeRef.current = null;
    }
  }, [mpRoom, mpPlayerId, notifyRoomReady]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const showNotice = useCallback(
    (msg: string) => {
      setErrorBanner(msg);
      scheduleTimer(() => setErrorBanner(null), 2600);
    },
    [scheduleTimer],
  );

  const resetLocalMatchStats = useCallback(() => {
    localMatchStatsRef.current = {
      liveHits: 0,
      selfBlanks: 0,
      consecutiveSelfBlanks: 0,
      maxConsecutiveSelfBlanks: 0,
      sawedDoubleHit: false,
      usedAdrenalineSteal: false,
      doctorRevived: false,
      expiredMedicineHealed: false,
      inverterArmedForShot: false,
      saboteurHit: false,
    };
  }, []);

  // Keep Buckshot audio mute button & cloud saves synced with portal events!
  useEffect(() => {
    const unsubAudio = coreAudio.subscribe((s) => {
      setMuted(s.muted);
    });
    const onSaveUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ gameId?: string }>).detail;
      if (!detail?.gameId || detail.gameId === '*' || detail.gameId === 'buckshot-roulette') {
        setSave(loadBuckshotSave());
      }
    };
    window.addEventListener('sun-games-save-updated', onSaveUpdated);
    return () => {
      unsubAudio();
      window.removeEventListener('sun-games-save-updated', onSaveUpdated);
    };
  }, []);

  // Trigger audio + visual effects when a PublicBuckshotView updates (works identically for Solo, Host, and LAN Guest!)
  const playViewDeltaEffects = useCallback(
    (prev: PublicBuckshotView | null, next: PublicBuckshotView, sawedBefore = false) => {
      if (next.animSeq === prevAnimSeqRef.current) return;
      prevAnimSeqRef.current = next.animSeq;

      const stats = localMatchStatsRef.current;

      if (next.anim === 'doctor_revive') {
        setLocalAimDirection('neutral');
        setAimSelectMode(false);
        stats.doctorRevived = true;
        buckshotAudio.playDoctorFlatlineRevive();
        setDoctorRevivePhase('flatline');
        scheduleTimer(() => setDoctorRevivePhase('shock'), 1250);
        scheduleTimer(() => setDoctorRevivePhase('bathroom'), 2050);
        scheduleTimer(() => setDoctorRevivePhase('none'), 3050);
        return;
      }

      if (next.anim === 'stage_clear' || next.awaitingCashOutChoice) {
        setLocalAimDirection('neutral');
        setAimSelectMode(false);
        buckshotAudio.playBriefcaseOpen();
      }

      // New shell rack revealed -> check if new items arrived for mySeat so we open the 3D Item Crate!
      if (next.showRackReveal && (!prev || !prev.showRackReveal || next.anim === 'rack_reveal')) {
        setLocalAimDirection('neutral');
        setAimSelectMode(false);
        stats.consecutiveSelfBlanks = 0;
        stats.inverterArmedForShot = false;
        guestCrateReadyRef.current.clear();
        rackOpenedAtRef.current = Date.now();

        const myItemsNow = next.seats[next.mySeat].items;
        const sameStage =
          prev && prev.stage === next.stage && prev.setNumber === next.setNumber;
        const prevCount = sameStage ? prev.seats[next.mySeat].items.length : 0;

        if (myItemsNow.length > prevCount && !next.isSpectator) {
          const incoming: CrateQueueEntry[] = [];
          for (let idx = prevCount; idx < myItemsNow.length; idx++) {
            incoming.push({ slotIndex: idx, itemId: myItemsNow[idx] });
          }
          setCrateQueue(incoming);
          buckshotAudio.playCrateOpen();
        } else {
          if (next.mode === 'pvp_lan' && !engineRef.current && !next.isSpectator) {
            mpClientRef.current?.sendCrateReady();
          }
          const count = Math.min(8, next.revealedLoadout.live + next.revealedLoadout.blank);
          for (let i = 0; i < count; i++) {
            buckshotAudio.playShellInsert(i);
          }
        }
        return;
      }

      if (next.anim === 'loading_shells') {
        setLocalAimDirection('neutral');
        setAimSelectMode(false);
        const count = Math.min(8, next.revealedLoadout.live + next.revealedLoadout.blank);
        for (let i = 0; i < count; i++) {
          buckshotAudio.playShellInsert(i);
        }
        buckshotAudio.playPumpRack(count * 0.20 + 0.08);
        return;
      }

      if (next.anim === 'saw_barrel') {
        setLocalAimDirection('neutral');
        buckshotAudio.playSawBarrel();
        return;
      }

      if (next.anim === 'cuff_target') {
        setLocalAimDirection('neutral');
        buckshotAudio.playHandcuffs();
        return;
      }

      if (next.anim === 'life_support_cut') {
        setLocalAimDirection('neutral');
        buckshotAudio.playDefibCut();
        return;
      }

      if (next.anim === 'eject_shell') {
        setLocalAimDirection('neutral');
        buckshotAudio.playBeerOpen();
        const latestEj = next.ejectedHistory[next.ejectedHistory.length - 1];
        setFlashKind('eject');
        setEjectedShell(latestEj?.shell ?? 'blank');
        scheduleTimer(() => {
          setFlashKind('none');
          setEjectedShell(null);
        }, 680);
        return;
      }

      if (next.anim === 'use_item') {
        setLocalAimDirection('neutral');
        const fx = next.lastItemFx;
        if (fx && fx.actorSeat === next.mySeat) {
          if (fx.stolenFromSeat !== undefined) stats.usedAdrenalineSteal = true;
          if (fx.itemId === 'inverter') stats.inverterArmedForShot = true;
          if (fx.itemId === 'expired_medicine' && fx.outcome === 'heal') {
            const prevHp = prev?.seats[next.mySeat]?.hp ?? 0;
            if (next.seats[next.mySeat].hp - prevHp >= 2) stats.expiredMedicineHealed = true;
          }
        }
        if (fx?.itemId === 'magnifying_glass') {
          buckshotAudio.playMagnifier(fx.outcome === 'live');
        } else if (fx?.itemId === 'burner_phone') {
          buckshotAudio.playBurnerPhone();
        } else if (fx?.itemId === 'medkit') {
          buckshotAudio.playCigarette();
        } else if (fx?.itemId === 'expired_medicine') {
          const lucky = fx.outcome === 'heal';
          buckshotAudio.playExpiredPills(lucky);
          if (!lucky && fx.actorSeat === next.mySeat) {
            setPoisonBlur(true);
            setScreenShake(true);
            scheduleTimer(() => setScreenShake(false), 320);
            scheduleTimer(() => setPoisonBlur(false), 1150);
          }
        } else if (fx?.itemId === 'inverter') {
          buckshotAudio.playInverter();
        } else if (fx?.itemId === 'adrenaline') {
          buckshotAudio.playAdrenaline();
        } else {
          buckshotAudio.playCigarette();
        }
        return;
      }

      if (next.anim === 'fire_live' && next.lastShotOutcome) {
        const outcome = next.lastShotOutcome;
        if (outcome.shooter === next.mySeat) {
          stats.consecutiveSelfBlanks = 0;
          if (outcome.target !== next.mySeat) {
            stats.liveHits += 1;
            if ((sawedBefore || outcome.damage >= 2) && outcome.damage >= 2) {
              stats.sawedDoubleHit = true;
            }
            if (stats.inverterArmedForShot) stats.saboteurHit = true;
          }
          stats.inverterArmedForShot = false;
        }

        const aimDir = outcome.target === next.mySeat ? 'self' : 'opponent';
        setLocalAimDirection(aimDir);
        setFlashKind('live');
        setEjectedShell('live');
        setScreenShake(true);
        const hitMe = outcome.target === next.mySeat;
        buckshotAudio.playLiveBlast(sawedBefore || outcome.damage >= 2);

        // Signature Buckshot Roulette 80ms Impact Flash -> CRT Static Tear -> EKG -> 200J Defibrillator Shock -> Eyelid Recovery!
        if (hitMe) {
          setHitImpactFlash(true);
          scheduleTimer(() => setHitImpactFlash(false), 85);
        }
        if (hitMe && !next.finished) {
          scheduleTimer(() => {
            setRevivePhase('blackout');
            buckshotAudio.playDefibRevive();
          }, 80);
          scheduleTimer(() => setRevivePhase('shock'), 960);
          scheduleTimer(() => setRevivePhase('recover'), 1400);
          scheduleTimer(() => setRevivePhase('none'), 1980);
        }

        // If Stage 3 wire cut triggered simultaneously, layer a defib cut spark right after!
        const prevCut = prev ? prev.seats.filter((s) => s.lifeSupportCut).length : 0;
        const nextCut = next.seats.filter((s) => s.lifeSupportCut).length;
        if (nextCut > prevCut) {
          scheduleTimer(() => buckshotAudio.playDefibCut(), 360);
        }

        scheduleTimer(() => {
          setScreenShake(false);
        }, 300);
        scheduleTimer(() => {
          setFlashKind('none');
          setEjectedShell(null);
          setLocalAimDirection('neutral');
        }, 720);
        return;
      }

      if (next.anim === 'fire_blank' && next.lastShotOutcome) {
        const outcome = next.lastShotOutcome;
        if (outcome.shooter === next.mySeat) {
          stats.inverterArmedForShot = false;
          if (outcome.target === next.mySeat) {
            stats.selfBlanks += 1;
            stats.consecutiveSelfBlanks += 1;
            stats.maxConsecutiveSelfBlanks = Math.max(
              stats.maxConsecutiveSelfBlanks,
              stats.consecutiveSelfBlanks,
            );
          } else {
            stats.consecutiveSelfBlanks = 0;
          }
        }

        const aimDir = outcome.target === next.mySeat ? 'self' : 'opponent';
        setLocalAimDirection(aimDir);
        setFlashKind('blank');
        setEjectedShell('blank');
        buckshotAudio.playBlankClick();
        scheduleTimer(() => {
          setFlashKind('none');
          setEjectedShell(null);
          setLocalAimDirection('neutral');
        }, 620);
      }
    },
    [scheduleTimer],
  );

  // Persist stats & unlock all 12 achievements when a match concludes (works for Solo, Host, AND LAN Guest!)
  const recordMatchCompletion = useCallback((finalView: PublicBuckshotView) => {
    if (matchRecordedRef.current) return;
    matchRecordedRef.current = true;

    const eng = engineRef.current;
    const localStats = localMatchStatsRef.current;
    const won = finalView.winnerSeat === finalView.mySeat;
    buckshotAudio.playVictory(won);

    const liveHits = Math.max(eng?.statsTracker.liveHitsThisMatch ?? 0, localStats.liveHits);
    const selfBlanks = Math.max(eng?.statsTracker.selfBlanksThisMatch ?? 0, localStats.selfBlanks);
    const maxConsecSelfBlanks = Math.max(
      eng?.statsTracker.maxConsecutiveSelfBlanks ?? 0,
      localStats.maxConsecutiveSelfBlanks,
    );
    const sawedDouble = Boolean(eng?.statsTracker.sawedDoubleHit || localStats.sawedDoubleHit);
    const stoleItem = Boolean(eng?.statsTracker.usedAdrenalineSteal || localStats.usedAdrenalineSteal);
    const doctorRevived = Boolean(
      eng?.statsTracker.doctorRevived || localStats.doctorRevived || (finalView.revivalCount ?? 0) > 0,
    );
    const expHealed = Boolean(
      eng?.statsTracker.expiredMedicineHealed || localStats.expiredMedicineHealed,
    );
    const saboteurHit = Boolean(eng?.statsTracker.saboteurHit || localStats.saboteurHit);

    setSave((prev) => {
      const next: BuckshotSaveData = {
        ...prev,
        matchesPlayed: prev.matchesPlayed + 1,
        classicWins: prev.classicWins + (finalView.mode === 'classic' && won ? 1 : 0),
        bestCashOut:
          finalView.mode === 'double_or_nothing' && won
            ? Math.max(prev.bestCashOut, finalView.cashPot)
            : prev.bestCashOut,
        highestDoubleSet:
          finalView.mode === 'double_or_nothing'
            ? Math.max(prev.highestDoubleSet, finalView.setNumber)
            : prev.highestDoubleSet,
        totalLiveHits: prev.totalLiveHits + liveHits,
        totalSelfBlanks: prev.totalSelfBlanks + selfBlanks,
        unlockedAchievements: [...prev.unlockedAchievements],
      };

      const unlockedNow: string[] = [];
      const tryUnlock = (id: string, cond: boolean) => {
        if (cond && !next.unlockedAchievements.includes(id)) {
          next.unlockedAchievements.push(id);
          unlockedNow.push(id);
        }
      };

      tryUnlock('beat_dealer', finalView.mode === 'classic' && won);
      tryUnlock('cold_nerves', selfBlanks >= 4);
      tryUnlock('sawed_execution', sawedDouble);
      tryUnlock(
        'high_roller',
        finalView.mode === 'double_or_nothing' && finalView.cashedOut && finalView.cashPot >= 140_000,
      );
      tryUnlock(
        'millionaire',
        finalView.mode === 'double_or_nothing' && finalView.cashedOut && finalView.cashPot >= 500_000,
      );
      tryUnlock('thief', stoleItem);
      tryUnlock('first_blood', liveHits >= 1);
      tryUnlock('doctor_visit', doctorRevived);
      tryUnlock('russian_nerves', maxConsecSelfBlanks >= 2);
      tryUnlock('gambler_luck', expHealed);
      tryUnlock('saboteur', saboteurHit);
      tryUnlock(
        'table_survivor',
        finalView.mode === 'double_or_nothing' &&
          (finalView.setNumber >= 2 && (won || finalView.cashedOut || finalView.setNumber >= 3)),
      );

      if (unlockedNow.length > 0) {
        setNewlyUnlockedAchievements(unlockedNow);
      }
      saveBuckshotData(next);
      return next;
    });
  }, []);

  // Broadcast seat-masked PublicBuckshotView to every non-host player + spectators
  const broadcastMpViews = useCallback((eng: BuckshotEngine) => {
    if (eng.state.mode !== 'pvp_lan' || !mpClientRef.current) return;
    const room = mpRoomRef.current;
    if (!room) return;
    for (const p of room.players) {
      if (p.id === mpPlayerIdRef.current) continue;
      mpClientRef.current.sendHostView(eng.toPublicView(p.seat), p.id);
    }
    if ((room.spectatorCount ?? 0) > 0) {
      mpClientRef.current.sendHostView(eng.toPublicView(0, true), '__SPECTATORS__');
    }
  }, []);

  // Sync local view + LAN Guest/Spectator views whenever Host/Solo engine changes
  const syncFromEngine = useCallback(
    (prevSnapshot: PublicBuckshotView | null, sawedBefore = false) => {
      const eng = engineRef.current;
      if (!eng) return;
      const hostView = eng.toPublicView(0);
      setView(hostView);
      playViewDeltaEffects(prevSnapshot, hostView, sawedBefore);
      broadcastMpViews(eng);

      if (hostView.finished) {
        if (
          eng.state.mode === 'pvp_lan' &&
          !matchEndNotifiedRef.current &&
          hostView.winnerSeat !== null
        ) {
          matchEndNotifiedRef.current = true;
          mpClientRef.current?.notifyMatchEnd(hostView.winnerSeat);
        }
        recordMatchCompletion(hostView);
      }
    },
    [broadcastMpViews, playViewDeltaEffects, recordMatchCompletion],
  );

  // Execute an action on the authoritative engine (with dramatic 380ms barrel rotation suspense before firing!)
  const runAuthoritativeAction = useCallback(
    (actorSeat: SeatIndex, action: BuckshotPlayerAction) => {
      const eng = engineRef.current;
      if (!eng || eng.state.finished) return;

      if (action.type === 'shoot') {
        setBusyAnimating(true);
        const mySeat: SeatIndex = 0;
        setLocalAimDirection(action.targetSeat === mySeat ? 'self' : 'opponent');

        // Also broadcast intermediate aim pose to LAN Guests + Spectators so everyone sees the barrel turn before blast!
        if (eng.state.mode === 'pvp_lan' && mpClientRef.current) {
          eng.state.aimTarget = action.targetSeat;
          broadcastMpViews(eng);
        }

        scheduleTimer(() => {
          const currentEng = engineRef.current;
          if (!currentEng) return;
          const prevSnap = currentEng.toPublicView(0);
          const sawedBefore = currentEng.state.sawedOff;
          const res = currentEng.applyAction(actorSeat, action);
          if (!res.ok && res.msg && actorSeat === 0) {
            showNotice(res.msg);
          }
          syncFromEngine(prevSnap, sawedBefore);
          scheduleTimer(() => {
            setBusyAnimating(false);
            setLocalAimDirection('neutral');
          }, 680);
        }, 380);
        return;
      }

      const prevSnap = eng.toPublicView(0);
      const sawedBefore = eng.state.sawedOff;
      const res = eng.applyAction(actorSeat, action);
      if (!res.ok && res.msg && actorSeat === 0) {
        showNotice(res.msg);
        return;
      }
      syncFromEngine(prevSnap, sawedBefore);
    },
    [broadcastMpViews, scheduleTimer, showNotice, syncFromEngine],
  );

  // Connect LAN Multiplayer client once
  useEffect(() => {
    const client = new BuckshotMpClient();
    mpClientRef.current = client;

    client.connect({
      onOpen: () => {
        setMpConnected(true);
        setMpError(null);
      },
      onClose: () => {
        setMpConnected(false);
      },
      onWelcome: (pid) => {
        setMpPlayerId(pid);
      },
      onRoomsList: (rooms, localHost) => {
        setMpRooms(rooms);
        if (localHost) setMpLocalHost(localHost);
      },
      onRoomState: (room) => {
        setMpRoom(room);
        setMpError(null);
        if (!room) {
          setMpIsSpectator(false);
          setMpChat([]);
        } else if (!room.inGame) {
          setScreen('lobby');
        }
      },
      onSpectatorJoined: (room) => {
        setMpRoom(room);
        setMpIsSpectator(true);
        setMpError(null);
        if (room.inGame) {
          setScreen('table');
        }
      },
      onKicked: (msg) => {
        clearTimers();
        engineRef.current = null;
        setView(null);
        setMpRoom(null);
        setMpIsSpectator(false);
        setScreen('lobby');
        setMpError(msg);
      },
      onChat: (msg) => {
        setMpChat((prev) => [...prev.slice(-59), msg]);
      },
      onEmote: (ev) => {
        const line = `${ev.fromName}: ${ev.emote}`;
        setEmoteToast(line);
        scheduleTimer(() => setEmoteToast((cur) => (cur === line ? null : cur)), 2600);
        setMpChat((prev) => [
          ...prev.slice(-59),
          {
            id: `em_${ev.ts}_${Math.random()}`,
            fromId: ev.fromId,
            fromName: ev.fromName,
            text: ev.emote,
            ts: ev.ts,
          },
        ]);
      },
      onMatchStart: (room, opts) => {
        setMpRoom(room);
        setMpError(null);
        clearTimers();
        matchRecordedRef.current = false;
        matchEndNotifiedRef.current = false;
        prevAnimSeqRef.current = 0;
        resetLocalMatchStats();
        guestCrateReadyRef.current.clear();
        setNewlyUnlockedAchievements([]);
        setLocalAimDirection('neutral');
        setAimSelectMode(false);
        setHitImpactFlash(false);
        setFlashKind('none');
        setEjectedShell(null);
        setCrateQueue([]);
        setLastPlacedCrateItem(null);
        setBusyAnimating(false);

        const isHost = room.hostId === mpPlayerIdRef.current;
        const isSpec = Boolean(
          opts?.spectator || !room.players.some((p) => p.id === mpPlayerIdRef.current),
        );
        setMpIsSpectator(isSpec);

        if (isHost) {
          const sorted = [...room.players].sort((a, b) => a.seat - b.seat);
          const eng = new BuckshotEngine({
            mode: 'pvp_lan',
            player0Name: sorted[0]?.name ?? 'OYUNCU 1',
            player1Name: sorted[1]?.name ?? 'OYUNCU 2',
            playerNames: sorted.map((p) => p.name),
            pvpBestOf3: room.roundsMode === 'bo3',
          });
          engineRef.current = eng;
          setScreen('table');
          syncFromEngine(null, false);
        } else {
          engineRef.current = null;
          setScreen('table');
        }
      },
      onClientAction: (fromId, action) => {
        // Host receives Guest (Seat 1..3) action
        if (engineRef.current && engineRef.current.state.mode === 'pvp_lan') {
          const sender = mpRoomRef.current?.players.find((p) => p.id === fromId);
          if (sender) {
            runAuthoritativeAction(sender.seat, action);
          }
        }
      },
      onCrateReady: (fromId) => {
        guestCrateReadyRef.current.add(fromId);
        setGuestReadyTick((n) => n + 1);
      },
      onRequestSync: (targetPlayerId, seat) => {
        const eng = engineRef.current;
        if (!eng || eng.state.mode !== 'pvp_lan' || !mpClientRef.current) return;
        if (targetPlayerId === '__SPECTATORS__') {
          mpClientRef.current.sendHostView(eng.toPublicView(0, true), '__SPECTATORS__');
          return;
        }
        const targetSeat =
          seat ?? mpRoomRef.current?.players.find((p) => p.id === targetPlayerId)?.seat;
        if (targetSeat !== undefined) {
          mpClientRef.current.sendHostView(eng.toPublicView(targetSeat), targetPlayerId);
        } else {
          broadcastMpViews(eng);
        }
      },
      onHostView: (guestView) => {
        // Guest or Spectator receives masked PublicBuckshotView
        setView((prev) => {
          // Track intermediate aim target rotation sent by Host before shot lands!
          if (guestView.aimTarget !== null && guestView.anim !== 'fire_live' && guestView.anim !== 'fire_blank') {
            setLocalAimDirection(
              guestView.aimTarget === guestView.mySeat ? 'self' : 'opponent',
            );
          }
          playViewDeltaEffects(prev, guestView, prev?.sawedOff ?? false);
          if (guestView.finished && !guestView.isSpectator) {
            recordMatchCompletion(guestView);
          }
          return guestView;
        });
      },
      onOpponentLeft: (msg) => {
        clearTimers();
        engineRef.current = null;
        setView(null);
        setScreen('lobby');
        setMpError(msg);
      },
      onPing: (ms) => setMpPingMs(ms),
      onError: (msg) => setMpError(msg),
    });

    // Auto-join from shared invite link (?game=buckshot-roulette&room=XXXX&host=...)
    const invite = consumePendingInvite('buckshot-roulette');
    if (invite) {
      setAutoOpenLan(true);
      const pname = loadBuckshotSave().playerName || 'OYUNCU';
      if (invite.host) {
        client.joinRoomAtHost(
          invite.host,
          invite.code,
          pname,
          invite.password ?? '',
          Boolean(invite.spectator),
        );
      } else {
        client.joinRoom(
          invite.code,
          pname,
          invite.password ?? '',
          Boolean(invite.spectator),
        );
      }
    }

    return () => {
      clearTimers();
      buckshotAudio.dispose();
      client.disconnect();
    };
  }, [broadcastMpViews, clearTimers, playViewDeltaEffects, recordMatchCompletion, resetLocalMatchStats, runAuthoritativeAction, scheduleTimer, syncFromEngine]);

  // Keep focusedOppSeat pointed at a living opponent whenever seats update
  useEffect(() => {
    if (!view) return;
    const cur = view.seats[focusedOppSeat];
    if (focusedOppSeat === view.mySeat || !cur || cur.hp <= 0) {
      const nextAlive = view.seats.find((s) => s.seat !== view.mySeat && s.hp > 0);
      if (nextAlive) setFocusedOppSeat(nextAlive.seat);
    }
  }, [view, focusedOppSeat]);

  // LAN AFK Turn Countdown Timer (Host auto-fires if turn expires so table never stalls)
  useEffect(() => {
    const timerSec = mpRoom?.turnTimerSec ?? 0;
    if (
      screen !== 'table' ||
      !view ||
      view.mode !== 'pvp_lan' ||
      view.finished ||
      view.showRackReveal ||
      timerSec <= 0
    ) {
      setTurnSecondsLeft(null);
      return;
    }

    let left = timerSec;
    setTurnSecondsLeft(left);

    const iv = window.setInterval(() => {
      left -= 1;
      setTurnSecondsLeft(Math.max(0, left));
      if (left <= 0) {
        window.clearInterval(iv);
        const eng = engineRef.current;
        if (eng && !eng.state.finished && !eng.state.showRackReveal) {
          const actor = eng.state.turnSeat;
          const target =
            eng.state.seats.find((s) => s.seat !== actor && s.hp > 0)?.seat ?? actor;
          runAuthoritativeAction(actor, { type: 'shoot', targetSeat: target });
        }
      }
    }, 1000);

    return () => window.clearInterval(iv);
  }, [
    screen,
    view?.mode,
    view?.finished,
    view?.showRackReveal,
    view?.turnSeat,
    view?.animSeq,
    mpRoom?.turnTimerSec,
    runAuthoritativeAction,
  ]);

  // Start Solo Match (Classic or Double-or-Nothing)
  const startSoloMatch = useCallback(
    (mode: 'classic' | 'double_or_nothing') => {
      clearTimers();
      matchRecordedRef.current = false;
      prevAnimSeqRef.current = 0;
      resetLocalMatchStats();
      setNewlyUnlockedAchievements([]);
      setLocalAimDirection('neutral');
      setAimSelectMode(false);
      setHitImpactFlash(false);
      setFlashKind('none');
      setEjectedShell(null);
      setDoctorRevivePhase('none');
      setPoisonBlur(false);
      setCrateQueue([]);
      setLastPlacedCrateItem(null);
      setBusyAnimating(false);

      const eng = new BuckshotEngine({
        mode,
        player0Name: save.playerName || 'OYUNCU',
      });
      engineRef.current = eng;
      setScreen('table');
      syncFromEngine(null, false);
    },
    [clearTimers, save.playerName, syncFromEngine],
  );

  // Pull 1 item out of the 3D Item Crate and arc it onto its table slot!
  const handlePullFromCrate = useCallback(() => {
    setCrateQueue((prev) => {
      if (prev.length === 0) return prev;
      const [pulled, ...rest] = prev;
      buckshotAudio.playItemPlace();
      setLastPlacedCrateItem({
        seq: ++crateSeqRef.current,
        slotIndex: pulled.slotIndex,
        itemId: pulled.itemId,
      });
      if (rest.length === 0) {
        // Notify LAN Host when Guest finishes unpacking crate!
        if (!engineRef.current) {
          mpClientRef.current?.sendCrateReady();
        }
        // Once the last item is placed, play shell insert sounds as the shell rack opens!
        scheduleTimer(() => {
          const eng = engineRef.current;
          const cnt = eng ? eng.state.revealedLoadout.live + eng.state.revealedLoadout.blank : 4;
          for (let i = 0; i < Math.min(8, cnt); i++) buckshotAudio.playShellInsert(i);
        }, 380);
      }
      return rest;
    });
  }, [scheduleTimer]);

  const handlePullAllFromCrate = useCallback(() => {
    const remaining = crateQueueRef.current.length;
    for (let i = 0; i < remaining; i++) {
      scheduleTimer(() => handlePullFromCrate(), i * 210);
    }
  }, [handlePullFromCrate, scheduleTimer]);

  // Dismiss Open Shell Rack (only auto-dismisses AFTER the 3D Item Crate is completely unpacked!)
  const handleDismissRack = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || !eng.state.showRackReveal || crateQueueRef.current.length > 0) return;
    const prev = eng.toPublicView(0);
    eng.dismissRackReveal();
    syncFromEngine(prev, false);
  }, [syncFromEngine]);

  useEffect(() => {
    if (
      screen !== 'table' ||
      !view ||
      !view.showRackReveal ||
      crateQueue.length > 0 ||
      doctorRevivePhase !== 'none'
    ) {
      return;
    }
    // Only authoritative engine owner auto-dismisses the rack
    if (!engineRef.current) return;

    // In LAN PvP, wait for connected guests to unpack their crates (or fall back safely after 8s!)
    const connectedGuests =
      view.mode === 'pvp_lan' && mpRoom
        ? mpRoom.players.filter((p) => p.id !== mpPlayerId && p.connected)
        : [];
    const allGuestsReady =
      connectedGuests.length === 0 ||
      connectedGuests.every((g) => guestCrateReadyRef.current.has(g.id));

    const elapsed = Date.now() - rackOpenedAtRef.current;
    const delayMs = allGuestsReady ? 2800 : Math.max(1200, 8000 - elapsed);
    const t = window.setTimeout(() => {
      handleDismissRack();
    }, delayMs);
    return () => window.clearTimeout(t);
  }, [
    screen,
    view?.mode,
    view?.showRackReveal,
    view?.animSeq,
    crateQueue.length,
    doctorRevivePhase,
    mpRoom,
    mpPlayerId,
    guestReadyTick,
    handleDismissRack,
  ]);

  // Step-by-Step Smart Kruvpiye AI Pacing (Solo modes)
  useEffect(() => {
    if (screen !== 'table' || !view) return;
    const eng = engineRef.current;
    if (!eng) return;
    if (
      view.finished ||
      view.awaitingCashOutChoice ||
      view.showRackReveal ||
      busyAnimating ||
      view.turnSeat !== 1 ||
      !eng.state.seats[1].isAi
    ) {
      return;
    }

    const aiTimer = window.setTimeout(() => {
      const currentEng = engineRef.current;
      if (!currentEng || currentEng.state.turnSeat !== 1 || currentEng.state.showRackReveal) {
        return;
      }
      const nextAction = currentEng.chooseNextDealerAction();
      if (nextAction) {
        runAuthoritativeAction(1, nextAction);
      }
    }, 1150);

    return () => window.clearTimeout(aiTimer);
  }, [
    screen,
    view?.turnSeat,
    view?.animSeq,
    view?.showRackReveal,
    view?.finished,
    view?.awaitingCashOutChoice,
    busyAnimating,
    runAuthoritativeAction,
  ]);

  // Low-HP critical heartbeat sound + active play-time counter
  useEffect(() => {
    if (screen !== 'table' || !view || view.finished) return;
    const myHp = view.seats[view.mySeat].hp;
    const hb =
      myHp === 1
        ? window.setInterval(() => {
            buckshotAudio.playHeartbeat();
          }, 1650)
        : null;

    const pt = window.setInterval(() => {
      setSave((prev) => {
        const updated = { ...prev, playTimeSeconds: prev.playTimeSeconds + 5 };
        saveBuckshotData(updated);
        return updated;
      });
    }, 5000);

    return () => {
      if (hb !== null) window.clearInterval(hb);
      window.clearInterval(pt);
    };
  }, [screen, view?.finished, view?.mySeat, view?.seats]);

  // Player action handler (routes directly to local engine or over /ws/buckshot if LAN Guest!)
  const handlePlayerAction = useCallback(
    (action: BuckshotPlayerAction) => {
      if (!view || busyAnimating) return;

      if (view.mode === 'pvp_lan' && !engineRef.current) {
        // We are LAN Guest (Seat 1): send action to Host!
        mpClientRef.current?.sendClientAction(action);
        return;
      }

      runAuthoritativeAction(view.mySeat, action);
    },
    [busyAnimating, runAuthoritativeAction, view],
  );

  // Auto-lower shotgun whenever turn ends, modal/rack/crate opens, or animation locks input
  useEffect(() => {
    if (
      screen !== 'table' ||
      !view ||
      view.isSpectator ||
      view.finished ||
      view.awaitingCashOutChoice ||
      view.showRackReveal ||
      view.awaitingStealTarget ||
      crateQueue.length > 0 ||
      busyAnimating ||
      view.turnSeat !== view.mySeat
    ) {
      setAimSelectMode(false);
    }
  }, [
    screen,
    view?.isSpectator,
    view?.finished,
    view?.awaitingCashOutChoice,
    view?.showRackReveal,
    view?.awaitingStealTarget,
    view?.turnSeat,
    view?.mySeat,
    crateQueue.length,
    busyAnimating,
  ]);

  // Keyboard shortcuts during tabletop match ([SPACE]/[F] Aim, [Q/1] Opponent, [E/2] Self, [ESC] Lower/Cancel, [1-8] Item/Steal)
  useEffect(() => {
    if (screen !== 'table' || !view) return;

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.repeat) return;
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (ev.code === 'Space' && crateQueueRef.current.length > 0) {
        ev.preventDefault();
        handlePullFromCrate();
        return;
      }

      if (ev.code === 'Space' && view.showRackReveal) {
        ev.preventDefault();
        handleDismissRack();
        return;
      }

      if (
        view.isSpectator ||
        view.finished ||
        view.awaitingCashOutChoice ||
        view.showRackReveal ||
        crateQueueRef.current.length > 0 ||
        busyAnimating ||
        view.turnSeat !== view.mySeat
      ) {
        return;
      }

      const mySeat = view.mySeat;
      const prefOpp = focusedOppSeatRef.current;
      const oppSeat: SeatIndex =
        prefOpp !== mySeat && view.seats[prefOpp] && view.seats[prefOpp].hp > 0
          ? prefOpp
          : (view.seats.find((s) => s.seat !== mySeat && s.hp > 0)?.seat ??
            ((mySeat === 0 ? 1 : 0) as SeatIndex));
      const key = ev.key.toLowerCase();

      if (ev.code === 'Escape') {
        if (aimSelectModeRef.current) {
          ev.preventDefault();
          setAimSelectMode(false);
          setLocalAimDirection('neutral');
          return;
        }
        if (view.awaitingStealTarget) {
          ev.preventDefault();
          handlePlayerAction({ type: 'cancel_steal' });
          return;
        }
      }

      if (!view.awaitingStealTarget && (ev.code === 'Space' || key === 'f')) {
        ev.preventDefault();
        setAimSelectMode((prev) => {
          const next = !prev;
          if (next) buckshotAudio.playAimCock();
          return next;
        });
        return;
      }

      if (!view.awaitingStealTarget && (key === 'q' || (aimSelectModeRef.current && key === '1'))) {
        ev.preventDefault();
        setAimSelectMode(false);
        handlePlayerAction({ type: 'shoot', targetSeat: oppSeat });
        return;
      }
      if (!view.awaitingStealTarget && (key === 'e' || (aimSelectModeRef.current && key === '2'))) {
        ev.preventDefault();
        setAimSelectMode(false);
        handlePlayerAction({ type: 'shoot', targetSeat: mySeat });
        return;
      }

      if (aimSelectModeRef.current) return;

      const num = Number(ev.key);
      if (num >= 1 && num <= 8) {
        const slotIdx = num - 1;
        if (view.awaitingStealTarget) {
          const oppItem = view.seats[oppSeat].items[slotIdx];
          if (oppItem && oppItem !== 'adrenaline') {
            ev.preventDefault();
            handlePlayerAction({
              type: 'steal_item',
              opponentItemIndex: slotIdx,
              targetSeat: oppSeat,
            });
          }
        } else {
          const myItem = view.seats[mySeat].items[slotIdx];
          if (myItem) {
            ev.preventDefault();
            handlePlayerAction({
              type: 'use_item',
              itemIndex: slotIdx,
              targetSeat: oppSeat,
            });
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, view, busyAnimating, handleDismissRack, handlePlayerAction, handlePullFromCrate]);

  const handleToggleMute = () => {
    const nextMuted = buckshotAudio.toggleMute();
    setMuted(nextMuted);
  };

  // Smoothly duck high-energy music to 0.18 on Victory/Defeat modal and restore when returning to lobby or rematch!
  useEffect(() => {
    const isMatchEnd = screen === 'table' && Boolean(view?.finished);
    buckshotAudio.setMatchEndDuck(isMatchEnd);
  }, [screen, view?.finished]);

  // Reactive 3-state hybrid MP3 music synced with lobby, normal table, and sudden-death / Double or Nothing!
  useEffect(() => {
    if (!clubDroneOn || muted) {
      buckshotAudio.setMusicMood('off');
      return;
    }
    if (screen !== 'table' || !view) {
      buckshotAudio.setMusicMood('lobby');
      return;
    }
    const anyCut = view.seats.some((s) => s.lifeSupportCut);
    if (anyCut || view.mode === 'double_or_nothing') {
      buckshotAudio.setMusicMood('sudden_death');
    } else {
      buckshotAudio.setMusicMood('table');
    }
  }, [clubDroneOn, muted, screen, view?.stage, view?.mode, view?.seats]);

  const handleToggleDrone = () => {
    if (clubDroneOn) {
      buckshotAudio.setMusicMood('off');
      setClubDroneOn(false);
    } else {
      if (buckshotAudio.muted) {
        const nextMuted = buckshotAudio.toggleMute();
        setMuted(nextMuted);
      }
      setClubDroneOn(true);
    }
  };

  const handleExitTable = () => {
    clearTimers();
    setAimSelectMode(false);
    setHitImpactFlash(false);
    if (view?.mode === 'pvp_lan' && mpRoomRef.current) {
      if (mpRoomRef.current.hostId === mpPlayerIdRef.current) {
        mpClientRef.current?.returnLobby();
      } else {
        mpClientRef.current?.leaveRoom();
      }
    }
    engineRef.current = null;
    setView(null);
    setScreen('lobby');
  };

  const handleUpdateName = (raw: string) => {
    const cleaned = raw.replace(/[^A-ZÇĞİÖŞÜ0-9 _-]/gi, '').slice(0, 14);
    setSave((prev) => {
      const updated = { ...prev, playerName: cleaned };
      saveBuckshotData(updated);
      return updated;
    });
    if (mpRoom && cleaned.trim()) {
      mpClientRef.current?.updateMember({ name: cleaned.trim() });
    }
  };

  if (screen === 'table' && view) {
    return (
      <TableScene
        view={view}
        focusedOppSeat={focusedOppSeat}
        localAimDirection={localAimDirection}
        aimSelectMode={aimSelectMode}
        flashKind={flashKind}
        hitImpactFlash={hitImpactFlash}
        ejectedShell={ejectedShell}
        screenShake={screenShake}
        revivePhase={revivePhase}
        doctorRevivePhase={doctorRevivePhase}
        poisonBlur={poisonBlur}
        ps1Mode={ps1Mode}
        busyAnimating={busyAnimating}
        crateQueue={crateQueue}
        lastPlacedCrateItem={lastPlacedCrateItem}
        muted={muted}
        clubDroneOn={clubDroneOn}
        pingMs={view.mode === 'pvp_lan' ? mpPingMs : null}
        mpConnected={mpConnected}
        mpRoom={mpRoom}
        mpPlayerId={mpPlayerId}
        isLanGuest={view.mode === 'pvp_lan' && !engineRef.current}
        mpChat={mpChat}
        emoteToast={emoteToast}
        turnSecondsLeft={turnSecondsLeft}
        errorBanner={errorBanner}
        newlyUnlockedAchievements={newlyUnlockedAchievements}
        onSelectOppSeat={setFocusedOppSeat}
        onSetAimSelectMode={(next) => {
          setAimSelectMode(next);
          if (next) buckshotAudio.playAimCock();
          else setLocalAimDirection('neutral');
        }}
        onPullFromCrate={handlePullFromCrate}
        onPullAllFromCrate={handlePullAllFromCrate}
        onTogglePs1Mode={() => setPs1Mode((v) => !v)}
        onToggleMute={handleToggleMute}
        onToggleDrone={handleToggleDrone}
        onDismissRack={handleDismissRack}
        onAction={handlePlayerAction}
        onSendChat={(text) => mpClientRef.current?.sendChat(text)}
        onSendEmote={(em) => mpClientRef.current?.sendEmote(em)}
        onVoteRematch={() => mpClientRef.current?.voteRematch()}
        onRematch={() =>
          startSoloMatch(view.mode === 'double_or_nothing' ? 'double_or_nothing' : 'classic')
        }
        onExitToLobby={handleExitTable}
      />
    );
  }

  return (
    <BuckshotLobby
      save={save}
      autoOpenLan={autoOpenLan}
      mpConnected={mpConnected}
      mpLocalHost={mpLocalHost}
      mpRooms={mpRooms}
      mpRoom={mpRoom}
      mpPlayerId={mpPlayerId}
      mpIsSpectator={mpIsSpectator}
      mpPingMs={mpPingMs}
      mpError={mpError}
      mpChat={mpChat}
      onUpdateName={handleUpdateName}
      onStartSolo={startSoloMatch}
      onSetHostIp={(ip) => mpClientRef.current?.setServerHost(ip)}
      onRefreshRooms={() => mpClientRef.current?.requestRoomsList()}
      onCreateRoom={(opts) =>
        mpClientRef.current?.createRoom(save.playerName || 'OYUNCU 1', opts.roundsMode, {
          maxPlayers: opts.maxPlayers,
          turnTimerSec: opts.turnTimerSec,
          password: opts.password,
        })
      }
      onJoinRoom={(code, host, opts) => {
        const pname = save.playerName || 'OYUNCU';
        if (host) {
          mpClientRef.current?.joinRoomAtHost(
            host,
            code,
            pname,
            opts?.password ?? '',
            Boolean(opts?.spectator),
          );
        } else {
          mpClientRef.current?.joinRoom(
            code,
            pname,
            opts?.password ?? '',
            Boolean(opts?.spectator),
          );
        }
      }}
      onLeaveRoom={() => {
        setAutoOpenLan(false);
        setMpIsSpectator(false);
        mpClientRef.current?.leaveRoom();
      }}
      onUpdateRoomSettings={(patch) => mpClientRef.current?.updateSettings(patch)}
      onKickPlayer={(targetId) => mpClientRef.current?.kickPlayer(targetId)}
      onSendChat={(text) => mpClientRef.current?.sendChat(text)}
      onSendEmote={(em) => mpClientRef.current?.sendEmote(em)}
      onStartMpMatch={() => mpClientRef.current?.startMatch()}
      onBackToPortal={onExitToPortal}
    />
  );
};
