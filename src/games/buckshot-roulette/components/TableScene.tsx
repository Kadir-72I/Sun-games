import React, { useEffect, useState } from 'react';
import { MpChatBox, MpPingBadge } from '../../../components/MpRoomTools';
import type { MpChatMessage } from '../../../engine/mpUtils';
import { BUCKSHOT_ACHIEVEMENTS, ITEMS } from '../data';
import type {
  BuckshotPlayerAction,
  BuckshotRoomState,
  ItemId,
  PublicBuckshotView,
  SeatIndex,
  ShellType,
} from '../types';
import { AtmosphereOverlay } from './AtmosphereOverlay';
import { Buckshot3DViewport, type CrateQueueEntry } from './Buckshot3DViewport';
import { ItemVectorIcon } from './ItemVectorIcon';

const BUCKSHOT_BLUFF_EMOTES = [
  'İçinde dolu var! 🔴',
  'Bana güven 😉',
  'Kendime sıkıyorum... 😰',
  'Sıra sende! 🔫',
];

interface TableSceneProps {
  view: PublicBuckshotView;
  focusedOppSeat: SeatIndex;
  localAimDirection: 'neutral' | 'opponent' | 'self';
  aimSelectMode: boolean;
  flashKind: 'none' | 'live' | 'blank' | 'eject';
  hitImpactFlash?: boolean;
  ejectedShell: ShellType | null;
  screenShake: boolean;
  revivePhase: 'none' | 'blackout' | 'shock' | 'recover';
  doctorRevivePhase?: 'none' | 'flatline' | 'shock' | 'bathroom';
  poisonBlur?: boolean;
  ps1Mode: boolean;
  busyAnimating: boolean;
  crateQueue: CrateQueueEntry[];
  lastPlacedCrateItem: { seq: number; slotIndex: number; itemId: ItemId } | null;
  muted: boolean;
  clubDroneOn: boolean;
  pingMs?: number | null;
  mpConnected?: boolean;
  mpRoom?: BuckshotRoomState | null;
  mpPlayerId?: string;
  isLanGuest?: boolean;
  mpChat?: MpChatMessage[];
  emoteToast?: string | null;
  turnSecondsLeft?: number | null;
  errorBanner?: string | null;
  newlyUnlockedAchievements: string[];
  onSelectOppSeat: (seat: SeatIndex) => void;
  onSetAimSelectMode: (next: boolean) => void;
  onPullFromCrate: () => void;
  onPullAllFromCrate: () => void;
  onTogglePs1Mode: () => void;
  onToggleMute: () => void;
  onToggleDrone: () => void;
  onDismissRack: () => void;
  onAction: (action: BuckshotPlayerAction) => void;
  onSendChat?: (text: string) => void;
  onSendEmote?: (emote: string) => void;
  onVoteRematch?: () => void;
  onRematch: () => void;
  onExitToLobby: () => void;
}

export const TableScene: React.FC<TableSceneProps> = ({
  view,
  focusedOppSeat,
  localAimDirection,
  aimSelectMode,
  flashKind,
  hitImpactFlash = false,
  ejectedShell,
  screenShake,
  revivePhase,
  doctorRevivePhase = 'none',
  poisonBlur = false,
  ps1Mode,
  busyAnimating,
  crateQueue,
  lastPlacedCrateItem,
  muted,
  clubDroneOn,
  pingMs,
  mpConnected = true,
  mpRoom,
  mpPlayerId = '',
  isLanGuest = false,
  mpChat = [],
  emoteToast,
  turnSecondsLeft,
  errorBanner,
  newlyUnlockedAchievements,
  onSelectOppSeat,
  onSetAimSelectMode,
  onPullFromCrate,
  onPullAllFromCrate,
  onTogglePs1Mode,
  onToggleMute,
  onToggleDrone,
  onDismissRack,
  onAction,
  onSendChat,
  onSendEmote,
  onVoteRematch,
  onRematch,
  onExitToLobby,
}) => {
  const [hoveredItem, setHoveredItem] = useState<{
    itemId: ItemId;
    slotIndex: number;
    owner: 'me' | 'opp';
  } | null>(null);
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);
  const [showLogDrawer, setShowLogDrawer] = useState(false);
  const [showChatDrawer, setShowChatDrawer] = useState(false);
  const [aimPreviewTarget, setAimPreviewTarget] = useState<'none' | 'opponent' | 'self'>('none');
  const [dismissedIntelId, setDismissedIntelId] = useState<number | null>(null);

  const isSpectator = Boolean(view.isSpectator);
  const mySeat: SeatIndex = view.mySeat;
  const oppSeat: SeatIndex =
    focusedOppSeat !== mySeat &&
    view.seats[focusedOppSeat] &&
    view.seats[focusedOppSeat].hp > 0
      ? focusedOppSeat
      : (view.seats.find((s) => s.seat !== mySeat && s.hp > 0)?.seat ??
        view.seats.find((s) => s.seat !== mySeat)?.seat ??
        ((mySeat === 0 ? 1 : 0) as SeatIndex));
  const myState = view.seats[mySeat];
  const oppState = view.seats[oppSeat];

  const crateOpen = crateQueue.length > 0 && !isSpectator;
  const isMyTurn =
    !isSpectator &&
    !view.finished &&
    !view.awaitingCashOutChoice &&
    view.turnSeat === mySeat &&
    !busyAnimating &&
    !crateOpen;

  const activeAimMode =
    isMyTurn && !view.showRackReveal && !view.awaitingStealTarget && aimSelectMode;

  const lowHpCritical = myState.hp === 1 && !view.finished;
  const selfAimTension =
    localAimDirection === 'self' || (activeAimMode && aimPreviewTarget === 'self');

  // Clear aim hover preview whenever aim mode closes
  useEffect(() => {
    if (!activeAimMode) {
      setAimPreviewTarget('none');
    }
  }, [activeAimMode]);

  // Immediately clear sticky hoveredItem / hoverLabel whenever turn shifts, aim opens, item resolves, or player gets hit!
  useEffect(() => {
    if (
      !isMyTurn ||
      activeAimMode ||
      crateOpen ||
      revivePhase !== 'none' ||
      doctorRevivePhase !== 'none' ||
      view.finished ||
      view.showRackReveal
    ) {
      setHoveredItem(null);
      setHoverLabel(null);
    }
  }, [
    isMyTurn,
    activeAimMode,
    crateOpen,
    revivePhase,
    doctorRevivePhase,
    view.finished,
    view.showRackReveal,
    view.animSeq,
  ]);

  // Auto-fade private intel strip after ~4.8s (while keeping it hidden if already dismissed)
  const intelId = view.myIntel?.id ?? null;
  useEffect(() => {
    if (!intelId) {
      setDismissedIntelId(null);
      return;
    }
    setDismissedIntelId(null);
    const t = window.setTimeout(() => {
      setDismissedIntelId(intelId);
    }, 4800);
    return () => window.clearTimeout(t);
  }, [intelId]);

  const showIntelStrip =
    Boolean(view.myIntel) &&
    dismissedIntelId !== view.myIntel?.id &&
    !view.showRackReveal &&
    !crateOpen;

  const inspectedItem = crateOpen
    ? { itemId: crateQueue[0].itemId, slotIndex: crateQueue[0].slotIndex, owner: 'me' as const, fromCrate: true }
    : hoveredItem
      ? { ...hoveredItem, fromCrate: false }
      : null;
  const inspectedSpec = inspectedItem ? ITEMS[inspectedItem.itemId] : null;

  const fireAt = (targetSeat: SeatIndex) => {
    onSetAimSelectMode(false);
    setAimPreviewTarget('none');
    onAction({ type: 'shoot', targetSeat });
  };

  // Top-left single bracketed match status label
  const modeLabel =
    view.mode === 'classic'
      ? `TUR ${view.stage}/3 • KLASİK`
      : view.mode === 'double_or_nothing'
        ? `YA HEP YA HİÇ • SET ${view.setNumber}${view.cashPot > 0 ? ` • $${view.cashPot.toLocaleString('tr-TR')}` : ''}`
        : view.seats.length > 2
          ? `${view.seats.length} KİŞİ LAN • TUR ${view.stage}`
          : `1V1 LAN • TUR ${view.stage}`;

  // Single faint monospace whisper line under the bottom bar
  const whisperLine = crateOpen
    ? '3D KUTUDAN EŞYALARI AL VE MASAYA YERLEŞTİR.'
    : view.statusSubline || view.statusHeadline;

  return (
    <div className="relative w-full h-full min-h-[640px] bg-black text-[#d8d4c8] overflow-hidden select-none">
      {/* ================= REAL-TIME 3D BLENDER (.GLB) + THREE.JS 1ST-PERSON TABLETOP ================= */}
      <Buckshot3DViewport
        view={view}
        focusedOppSeat={oppSeat}
        localAimDirection={localAimDirection}
        aimSelectMode={activeAimMode}
        aimPreviewTarget={activeAimMode ? aimPreviewTarget : 'none'}
        busyAnimating={busyAnimating}
        ps1Mode={ps1Mode}
        flashKind={flashKind}
        ejectedShell={ejectedShell}
        screenShake={screenShake}
        canInteract={isMyTurn}
        crateQueue={crateOpen ? crateQueue : []}
        lastPlacedCrateItem={lastPlacedCrateItem}
        onPullFromCrate={onPullFromCrate}
        onToggleAimMode={() => onSetAimSelectMode(!activeAimMode)}
        onShootTarget={fireAt}
        onUseItem={(idx) => {
          setHoveredItem(null);
          setHoverLabel(null);
          onSetAimSelectMode(false);
          onAction({ type: 'use_item', itemIndex: idx, targetSeat: oppSeat });
        }}
        onStealItem={(oppIdx) => {
          setHoveredItem(null);
          setHoverLabel(null);
          onSetAimSelectMode(false);
          onAction({ type: 'steal_item', opponentItemIndex: oppIdx, targetSeat: oppSeat });
        }}
        onHoverItem={setHoveredItem}
        onHoverLabel={setHoverLabel}
      />

      {/* Dust Motes, Scanlines, Self-Aim Dread Vignette, 80ms Impact Flash & 4-Beat Defibrillator */}
      <AtmosphereOverlay
        showDust
        ps1Mode={ps1Mode}
        lowHpCritical={lowHpCritical}
        selfAimTension={selfAimTension}
        muzzleFlash={flashKind === 'live'}
        hitImpactFlash={hitImpactFlash}
        adrenalineRush={view.awaitingStealTarget && isMyTurn}
        poisonBlur={poisonBlur}
        revivePhase={revivePhase}
        doctorRevivePhase={doctorRevivePhase}
      />

      {/* ================= DIEGETIC 3-4P LAN OPPONENT NAMEPLATE PLAQUE ================= */}
      {view.seats.length > 2 && !view.finished && !activeAimMode && !crateOpen && (
        <div className="pointer-events-none absolute top-[18%] left-1/2 -translate-x-1/2 z-20 px-3 py-0.5 bg-[#0b0d0e]/78 border border-[#d8d4c8]/18 backdrop-blur-sm font-mono text-[10px] tracking-[0.22em] text-[#d8d4c8]/85 uppercase">
          [ {oppState.name} • {oppState.hp}/{oppState.maxHp}⚡{oppState.handcuffed ? ' • KELEPÇELİ' : ''} ]
        </div>
      )}

      {/* ================= DIEGETIC 3D TARGETING RETICLES (WHEN SHOTGUN LIFTED!) ================= */}
      {activeAimMode && (
        <>
          {/* Sharp 4-corner red targeting reticle over Dealer / Opponent */}
          <button
            type="button"
            onMouseEnter={() => setAimPreviewTarget('opponent')}
            onMouseLeave={() => setAimPreviewTarget('none')}
            onClick={() => fireAt(oppSeat)}
            className="group absolute top-[32%] left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 cursor-pointer focus:outline-none"
          >
            <span
              className={`px-2 py-0.5 font-mono text-[11px] font-bold tracking-[0.24em] uppercase transition-colors ${
                aimPreviewTarget === 'opponent'
                  ? 'text-[#f06559] bg-[#0b0d0e]/85'
                  : 'text-[#d9483b] bg-[#0b0d0e]/65'
              }`}
            >
              [ {oppState.name} ]
            </span>
            <span
              className={`relative w-24 h-20 block transition-transform duration-150 ${
                aimPreviewTarget === 'opponent' ? 'scale-105' : 'group-hover:scale-105'
              }`}
            >
              {/* 4 sharp corner brackets */}
              <span className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-[#b8332a]" />
              <span className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-[#b8332a]" />
              <span className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-[#b8332a]" />
              <span className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-[#b8332a]" />
              {/* Center subtle crosshair */}
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-px bg-[#b8332a]/65" />
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-5 w-px bg-[#b8332a]/65" />
            </span>
          </button>

          {/* Minimal lower-center self-aim reticle */}
          <button
            type="button"
            onMouseEnter={() => setAimPreviewTarget('self')}
            onMouseLeave={() => setAimPreviewTarget('none')}
            onClick={() => fireAt(mySeat)}
            className={`absolute bottom-[16%] left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 bg-[#0b0d0e]/84 backdrop-blur-sm border font-mono text-[11px] font-bold tracking-[0.24em] uppercase transition-all cursor-pointer active:scale-95 ${
              aimPreviewTarget === 'self'
                ? 'border-[#c88a3b] text-[#f3dfb8] shadow-[0_0_24px_rgba(200,138,59,0.28)] scale-105'
                : 'border-[#d8d4c8]/25 text-[#d8d4c8]/85 hover:border-[#c88a3b]/70'
            }`}
          >
            [ KENDİN ]
          </button>
        </>
      )}

      {/* ================= ULTRA-MINIMAL TOP CORNERS (CHARCOAL & BONE BRACKETS) ================= */}
      <div className="pointer-events-none absolute top-3.5 inset-x-4 sm:inset-x-6 z-30 flex items-start justify-between gap-2">
        {/* Top-Left: Single corner-bracketed badge + optional active micro-tags */}
        <div className="pointer-events-auto flex flex-col items-start gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative px-3 py-1 bg-[#0b0d0e]/84 backdrop-blur-sm border-x border-[#c88a3b]/55 font-mono text-[11px] font-semibold tracking-[0.2em] text-[#d8d4c8] uppercase">
              <span className="absolute top-0 left-0 w-1.5 h-px bg-[#c88a3b]/55" />
              <span className="absolute bottom-0 left-0 w-1.5 h-px bg-[#c88a3b]/55" />
              <span className="absolute top-0 right-0 w-1.5 h-px bg-[#c88a3b]/55" />
              <span className="absolute bottom-0 right-0 w-1.5 h-px bg-[#c88a3b]/55" />
              {modeLabel}
            </div>

            {view.sawedOff && (
              <div className="px-2 py-1 bg-[#0b0d0e]/84 border border-[#b8332a]/70 font-mono text-[10px] font-bold tracking-[0.16em] text-[#e06c62] uppercase">
                2X KESİK
              </div>
            )}

            {isSpectator && (
              <div className="px-2 py-1 bg-[#0b0d0e]/84 border border-[#d8d4c8]/25 font-mono text-[10px] font-bold tracking-[0.16em] text-[#d8d4c8]/80 uppercase">
                SEYİRCİ
              </div>
            )}

            {typeof turnSecondsLeft === 'number' && !view.finished && !view.showRackReveal && (
              <div
                className={`px-2 py-1 bg-[#0b0d0e]/84 border font-mono text-[10px] font-bold tracking-wider ${
                  turnSecondsLeft <= 6
                    ? 'border-[#b8332a] text-[#e06c62] animate-pulse'
                    : 'border-[#c88a3b]/45 text-[#c88a3b]'
                }`}
              >
                ⏱ {turnSecondsLeft}s
              </div>
            )}

            {view.mode === 'pvp_lan' && (
              <MpPingBadge pingMs={pingMs ?? null} connected={mpConnected} />
            )}
          </div>

          {/* 3-4 Player LAN compact seat switcher pills */}
          {view.seats.length > 2 && !view.finished && (
            <div className="flex flex-wrap items-center gap-1">
              {view.seats.map((seat) => {
                const isMe = !isSpectator && seat.seat === mySeat;
                const isDead = seat.hp <= 0;
                const isTurn = view.turnSeat === seat.seat;
                const isFocused = seat.seat === oppSeat && !isMe;
                const canTarget = !isMe && !isDead;
                return (
                  <button
                    key={seat.seat}
                    type="button"
                    disabled={!canTarget}
                    onClick={() => canTarget && onSelectOppSeat(seat.seat)}
                    className={`px-2 py-0.5 bg-[#0b0d0e]/84 backdrop-blur-sm border font-mono text-[10px] tracking-wider uppercase transition ${
                      isDead
                        ? 'border-[#d8d4c8]/10 text-[#d8d4c8]/30 line-through cursor-default'
                        : isFocused
                          ? 'border-[#b8332a] text-[#f08b82] cursor-pointer'
                          : isTurn
                            ? 'border-[#38d389]/70 text-[#38d389]'
                            : 'border-[#d8d4c8]/18 text-[#d8d4c8]/75 hover:border-[#c88a3b]/65 cursor-pointer'
                    }`}
                  >
                    {isTurn ? '▸ ' : ''}
                    {seat.name}
                    {isMe ? ' (SEN)' : ''} {isDead ? '×' : `${seat.hp}⚡`}
                    {seat.handcuffed ? ' ⛓' : ''}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Top-Right: Quiet bracketed controls */}
        <div className="pointer-events-auto flex items-center gap-1.5 font-mono text-[10px] tracking-[0.14em]">
          <button
            type="button"
            onClick={onTogglePs1Mode}
            className={`px-2 py-1 bg-[#0b0d0e]/84 backdrop-blur-sm border transition cursor-pointer ${
              ps1Mode
                ? 'border-[#38d389]/60 text-[#38d389]'
                : 'border-[#d8d4c8]/18 text-[#d8d4c8]/75 hover:border-[#c88a3b]/55 hover:text-[#d8d4c8]'
            }`}
            title="PS1 retro CRT görünümü / HD Gritty görünüm"
          >
            [ {ps1Mode ? 'PS1' : 'HD'} ]
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="px-2 py-1 bg-[#0b0d0e]/84 backdrop-blur-sm border border-[#d8d4c8]/18 text-[#d8d4c8]/80 hover:border-[#c88a3b]/55 hover:text-[#d8d4c8] transition cursor-pointer"
            title={muted ? 'Sesi aç' : 'Sesi kapat'}
          >
            [ {muted ? '🔇' : '🔊'} ]
          </button>

          <button
            type="button"
            onClick={onToggleDrone}
            className={`px-2 py-1 bg-[#0b0d0e]/84 backdrop-blur-sm border transition cursor-pointer ${
              clubDroneOn
                ? 'border-[#c88a3b]/65 text-[#c88a3b]'
                : 'border-[#d8d4c8]/18 text-[#d8d4c8]/65 hover:border-[#c88a3b]/55'
            }`}
            title={clubDroneOn ? 'Yeraltı kulüp basını kapat' : 'Yeraltı kulüp basını aç'}
          >
            [ 🎵 ]
          </button>

          <button
            type="button"
            onClick={() => setShowLogDrawer((v) => !v)}
            className={`px-2 py-1 bg-[#0b0d0e]/84 backdrop-blur-sm border transition cursor-pointer ${
              showLogDrawer
                ? 'border-[#c88a3b]/70 text-[#c88a3b]'
                : 'border-[#d8d4c8]/18 text-[#d8d4c8]/75 hover:border-[#c88a3b]/55'
            }`}
            title="Masa geçmişi"
          >
            [ LOG ]
          </button>

          {view.mode === 'pvp_lan' && onSendChat && (
            <button
              type="button"
              onClick={() => setShowChatDrawer((v) => !v)}
              className={`px-2 py-1 bg-[#0b0d0e]/84 backdrop-blur-sm border transition cursor-pointer ${
                showChatDrawer
                  ? 'border-[#c88a3b]/70 text-[#c88a3b]'
                  : 'border-[#d8d4c8]/18 text-[#d8d4c8]/75 hover:border-[#c88a3b]/55'
              }`}
              title="Masa sohbeti ve blöf"
            >
              [ CHAT{mpChat.length > 0 ? ` ${mpChat.length}` : ''} ]
            </button>
          )}

          <button
            type="button"
            onClick={onExitToLobby}
            className="px-2 py-1 bg-[#0b0d0e]/84 backdrop-blur-sm border border-[#d8d4c8]/18 text-[#d8d4c8]/75 hover:border-[#b8332a]/80 hover:text-[#e06c62] transition cursor-pointer"
            title="Lobiye dön"
          >
            [ ESC ]
          </button>
        </div>
      </div>

      {/* Transient validation / MP notice */}
      {errorBanner && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1 bg-[#0b0d0e]/92 border border-[#c88a3b]/65 font-mono text-[11px] tracking-wider text-[#e2b475]">
          [ UYARI ] {errorBanner}
        </div>
      )}

      {/* Live Bluff / Emote Toast */}
      {emoteToast && (
        <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1 bg-[#0b0d0e]/90 border border-[#c88a3b]/50 font-mono text-[11px] tracking-wider text-[#d8d4c8]">
          {emoteToast}
        </div>
      )}

      {/* ================= COMPACT TOP-CENTER CONTEXT STRIPS (1 LINE, UNOBTRUSIVE) ================= */}
      {/* 1) Item Crate Unpacking Strip */}
      {crateOpen && !view.finished && (
        <div className="pointer-events-auto absolute top-14 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center gap-2.5 px-3.5 py-1.5 bg-[#0b0d0e]/86 backdrop-blur-sm border border-[#c88a3b]/45 font-mono text-[11px] tracking-[0.14em] uppercase">
          <span className="text-[#c88a3b] font-bold">EŞYA SEÇ • KALAN: {crateQueue.length}</span>
          <span className="text-[#d8d4c8]/25">|</span>
          <button
            type="button"
            onClick={onPullFromCrate}
            className="px-2 py-0.5 border border-[#c88a3b]/60 text-[#f3dfb8] hover:bg-[#c88a3b]/20 transition cursor-pointer"
          >
            [ BOŞLUK: AL ]
          </button>
          {crateQueue.length > 1 && (
            <button
              type="button"
              onClick={onPullAllFromCrate}
              className="px-2 py-0.5 border border-[#d8d4c8]/20 text-[#d8d4c8]/80 hover:border-[#d8d4c8]/45 transition cursor-pointer"
            >
              [ HEPSİNİ AL ]
            </button>
          )}
        </div>
      )}

      {/* 2) Shell Rack Reveal Strip */}
      {view.showRackReveal && !crateOpen && (
        <div className="pointer-events-auto absolute top-14 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center gap-3 px-4 py-1.5 bg-[#0b0d0e]/86 backdrop-blur-sm border border-[#d8d4c8]/20 font-mono text-[11px] tracking-[0.16em] uppercase">
          <span className="text-[#e06c62] font-bold">● {view.revealedLoadout.live} DOLU</span>
          <span className="text-[#d8d4c8]/30">•</span>
          <span className="text-[#9cb8cf] font-bold">● {view.revealedLoadout.blank} BOŞ</span>
          <span className="text-[#d8d4c8]/25">|</span>
          {isLanGuest || isSpectator ? (
            <span className="text-[#c88a3b]/85 tracking-[0.14em]">HOST ŞARJÖRÜ SÜRÜYOR...</span>
          ) : (
            <button
              type="button"
              onClick={onDismissRack}
              className="px-2.5 py-0.5 border border-[#c88a3b]/60 text-[#f3dfb8] hover:bg-[#c88a3b]/20 transition cursor-pointer"
            >
              [ NAMLUYA SÜR — BOŞLUK ]
            </button>
          )}
        </div>
      )}

      {/* 3) Adrenaline Steal Strip */}
      {view.awaitingStealTarget && isMyTurn && (
        <div className="pointer-events-auto absolute top-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-1.5 bg-[#0b0d0e]/90 backdrop-blur-sm border border-[#b8332a]/75 font-mono text-[11px] tracking-[0.14em] text-[#f08b82] uppercase">
          <span>ADRENALİN • KARŞIDAN EŞYA SEÇ [1-8]</span>
          <button
            type="button"
            onClick={() => onAction({ type: 'cancel_steal' })}
            className="px-2 py-0.5 border border-[#b8332a]/60 text-[#d8d4c8] hover:bg-[#b8332a]/25 transition cursor-pointer"
          >
            [ ESC: İPTAL ]
          </button>
        </div>
      )}

      {/* 4) Auto-Fading Subtle Charcoal Intel Strip (NO bright blue box!) */}
      {showIntelStrip && view.myIntel && (
        <div
          className={`pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 bg-[#0b0d0e]/88 backdrop-blur-sm border font-mono text-[11px] tracking-[0.12em] flex items-center gap-2.5 transition-opacity ${
            view.myIntel.shellType === 'live'
              ? 'border-[#b8332a]/75 text-[#f08b82]'
              : view.myIntel.shellType === 'blank'
                ? 'border-[#38d389]/65 text-[#7fe6b3]'
                : 'border-[#c88a3b]/65 text-[#e6be83]'
          }`}
        >
          <span className="font-bold uppercase tracking-[0.18em] opacity-85">[ İSTİHBARAT ]</span>
          <span className="text-[#d8d4c8]">{view.myIntel.detail}</span>
        </div>
      )}

      {/* ================= BOTTOM ULTRA-MINIMAL STRIP & WHISPER LINE ================= */}
      <div className="pointer-events-none absolute bottom-3.5 inset-x-4 z-30 flex flex-col items-center gap-1.5">
        {/* Compact 1-2 line charcoal item tooltip (replaces giant orange card) */}
        {inspectedItem && inspectedSpec && (
          <div className="max-w-xl px-3.5 py-1.5 bg-[#0b0d0e]/88 backdrop-blur-sm border border-[#d8d4c8]/18 flex items-center gap-2.5 font-mono text-[11px] leading-snug">
            <ItemVectorIcon itemId={inspectedItem.itemId} className="w-5 h-5 shrink-0 opacity-90" />
            <div className="min-w-0">
              <span className="font-bold text-[#c88a3b] uppercase tracking-wider">
                {inspectedSpec.name}
              </span>
              <span className="text-[#d8d4c8]/40 mx-1.5">—</span>
              <span className="text-[#d8d4c8]/85">{inspectedSpec.desc}</span>
              <span className="text-[#d8d4c8]/45 ml-2 text-[10px] uppercase tracking-wider">
                {inspectedItem.fromCrate
                  ? '[BOŞLUK: AL]'
                  : view.awaitingStealTarget && inspectedItem.owner === 'opp'
                    ? '[TIKLA: ÇAL]'
                    : inspectedItem.owner === 'me'
                      ? '[TIKLA: KULLAN]'
                      : ''}
              </span>
            </div>
          </div>
        )}

        {/* Single thin bottom command strip */}
        {activeAimMode ? (
          <div className="pointer-events-auto px-4 py-1.5 bg-[#0b0d0e]/84 backdrop-blur-sm border border-[#c88a3b]/45 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 font-mono text-[11px] tracking-[0.14em] uppercase">
            <span className="text-[#d8d4c8]/65">HEDEF SEÇ:</span>
            <button
              type="button"
              onMouseEnter={() => setAimPreviewTarget('opponent')}
              onMouseLeave={() => setAimPreviewTarget('none')}
              onClick={() => fireAt(oppSeat)}
              className={`transition cursor-pointer ${
                aimPreviewTarget === 'opponent'
                  ? 'text-[#f06559] font-bold'
                  : 'text-[#d8d4c8] hover:text-[#f06559]'
              }`}
            >
              <span className="text-[#c88a3b]">[Q / 1]</span> {oppState.name}
            </button>
            <span className="text-[#d8d4c8]/25">•</span>
            <button
              type="button"
              onMouseEnter={() => setAimPreviewTarget('self')}
              onMouseLeave={() => setAimPreviewTarget('none')}
              onClick={() => fireAt(mySeat)}
              className={`transition cursor-pointer ${
                aimPreviewTarget === 'self'
                  ? 'text-[#f3dfb8] font-bold'
                  : 'text-[#d8d4c8] hover:text-[#f3dfb8]'
              }`}
            >
              <span className="text-[#c88a3b]">[E / 2]</span> KENDİN
            </button>
            <span className="text-[#d8d4c8]/25">•</span>
            <button
              type="button"
              onClick={() => onSetAimSelectMode(false)}
              className="text-[#d8d4c8]/70 hover:text-[#d8d4c8] transition cursor-pointer"
            >
              <span className="text-[#d8d4c8]/50">[ESC]</span> BIRAK
            </button>
          </div>
        ) : isMyTurn && !view.showRackReveal && !view.awaitingStealTarget ? (
          <button
            type="button"
            onClick={() => onSetAimSelectMode(true)}
            className="pointer-events-auto px-4 py-1.5 bg-[#0b0d0e]/82 hover:bg-[#0b0d0e]/92 backdrop-blur-sm border border-[#d8d4c8]/18 hover:border-[#c88a3b]/55 font-mono text-[11px] tracking-[0.16em] text-[#d8d4c8]/85 uppercase transition cursor-pointer"
          >
            {hoverLabel && !inspectedItem ? (
              <span className="text-[#c88a3b]">{hoverLabel}</span>
            ) : (
              <>
                TÜFEĞİ AL <span className="text-[#c88a3b]">[BOŞLUK]</span>
                <span className="text-[#d8d4c8]/30 mx-2">•</span>
                VEYA MASADAN EŞYA KULLAN
              </>
            )}
          </button>
        ) : null}

        {/* Single faint monospace whisper line (no boxed bar!) */}
        <div className="max-w-2xl text-center font-mono text-[10px] sm:text-[11px] tracking-[0.16em] text-[#d8d4c8]/55 uppercase truncate">
          {whisperLine}
        </div>
      </div>

      {/* ================= SLIDE-OVER CHAT & BLUFF DRAWER (LAN) ================= */}
      {showChatDrawer && view.mode === 'pvp_lan' && onSendChat && (
        <div className="absolute top-13 right-4 z-40 w-80 shadow-2xl">
          <MpChatBox
            messages={mpChat}
            onSend={onSendChat}
            onEmote={onSendEmote}
            quickEmotes={BUCKSHOT_BLUFF_EMOTES}
            compact
            title="Masa Sohbeti & Blöf"
          />
        </div>
      )}

      {/* ================= SLIDE-OVER ACTION LOG DRAWER ================= */}
      {showLogDrawer && (
        <div className="absolute top-13 right-4 z-40 w-80 max-h-80 bg-[#0b0d0e]/94 border border-[#d8d4c8]/18 p-3 shadow-2xl flex flex-col backdrop-blur-md">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#d8d4c8]/14 font-mono text-[10px] tracking-[0.18em]">
            <span className="font-bold text-[#c88a3b] uppercase">
              MASA KAYDI ({view.actionLog.length})
            </span>
            <button
              type="button"
              onClick={() => setShowLogDrawer(false)}
              className="text-[#d8d4c8]/55 hover:text-[#d8d4c8] px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="space-y-1.5 overflow-y-auto pr-1">
            {view.actionLog.map((entry) => (
              <div
                key={entry.id}
                className={`font-mono text-[10px] leading-snug border-l-2 pl-2 ${
                  entry.tone === 'live'
                    ? 'border-[#b8332a] text-[#e07970]'
                    : entry.tone === 'blank'
                      ? 'border-[#38d389]/70 text-[#97d6b7]'
                      : entry.tone === 'item'
                        ? 'border-[#c88a3b] text-[#e3be88]'
                        : entry.tone === 'warn'
                          ? 'border-[#b8332a] text-[#f08b82] font-bold'
                          : 'border-[#d8d4c8]/25 text-[#d8d4c8]/60'
                }`}
              >
                {entry.text}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================= DOUBLE OR NOTHING: CASH BRIEFCASE MODAL ================= */}
      {view.awaitingCashOutChoice && !view.finished && (
        <div className="absolute inset-0 z-50 bg-black/86 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#0b0d0e] border border-[#c88a3b]/60 p-6 shadow-[0_0_70px_rgba(0,0,0,0.95)] text-center">
            <div className="font-mono text-[10px] font-bold tracking-[0.28em] text-[#c88a3b] uppercase">
              YA HEP YA HİÇ • SET {view.setNumber} TAMAMLANDI
            </div>
            <h2 className="mt-2 font-mono text-4xl font-black text-[#38d389]">
              ${view.cashPot.toLocaleString('tr-TR')}
            </h2>
            <p className="mt-3 font-mono text-xs text-[#d8d4c8]/80 leading-relaxed">
              Demir nakit çantası masaya kondu. Parayı alıp sağ çıkabilir ya da ölümü göze alıp
              bir sonraki sette ödülü <strong className="text-[#c88a3b]">2 KATINA</strong>{' '}
              çıkarabilirsin.
            </p>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onAction({ type: 'cash_out' })}
                className="px-4 py-3 bg-[#10241b] hover:bg-[#173628] border border-[#38d389]/65 font-mono text-xs font-bold text-[#7fe6b3] uppercase tracking-[0.14em] cursor-pointer"
              >
                [ NAKİTİ AL VE ÇEKİL ]
              </button>
              <button
                type="button"
                onClick={() => onAction({ type: 'double_down' })}
                className="px-4 py-3 bg-[#260e0d] hover:bg-[#3a1513] border border-[#b8332a]/80 font-mono text-xs font-bold text-[#f08b82] uppercase tracking-[0.14em] cursor-pointer"
              >
                [ 2&apos;YE KATLA • SET {view.setNumber + 1} ]
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= END OF MATCH CRT REPORT MODAL ================= */}
      {view.finished && (
        <div className="absolute inset-0 z-50 bg-black/88 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md border p-6 shadow-2xl text-center bg-[#0b0d0e] ${
              view.winnerSeat === mySeat
                ? 'border-[#38d389]/65'
                : 'border-[#b8332a]/75'
            }`}
          >
            <div className="font-mono text-[10px] font-bold tracking-[0.28em] uppercase text-[#d8d4c8]/55">
              {view.cashedOut
                ? 'KASA ÇIKIŞ MAKBUZU'
                : isSpectator
                  ? 'MAÇ SONUCU — SEYİRCİ'
                  : view.winnerSeat === mySeat
                    ? 'ÖLÜM MASASI — ZAFER'
                    : 'DEFİBRİLATÖR SUSTU'}
            </div>
            <h2
              className={`mt-2 font-mono text-2xl sm:text-3xl font-black tracking-wide ${
                isSpectator
                  ? 'text-[#c88a3b]'
                  : view.winnerSeat === mySeat
                    ? 'text-[#38d389]'
                    : 'text-[#d9483b]'
              }`}
            >
              {view.cashedOut
                ? `$${view.cashPot.toLocaleString('tr-TR')} İLE ÇIKTIN!`
                : isSpectator
                  ? `${view.winnerSeat !== null ? view.seats[view.winnerSeat]?.name ?? 'KAZANAN' : 'MAÇ'} KAZANDI`
                  : view.winnerSeat === mySeat
                    ? 'MASADAN SAĞ ÇIKTIN'
                    : 'KARANLIĞA GÖMÜLDÜN'}
            </h2>
            <p className="mt-2 font-mono text-xs text-[#d8d4c8]/75">{view.statusSubline}</p>

            {view.mode === 'pvp_lan' && mpRoom && mpRoom.players.length > 0 && (
              <div className="mt-3 bg-black/65 border border-[#d8d4c8]/15 p-2.5 text-left font-mono">
                <div className="text-[9px] font-bold tracking-[0.2em] text-[#c88a3b] uppercase mb-1.5">
                  OTURUM SKOR TABLOSU
                </div>
                <div className="space-y-1">
                  {[...mpRoom.players]
                    .sort((a, b) => (b.wins ?? 0) - (a.wins ?? 0))
                    .map((pl) => (
                      <div
                        key={pl.id}
                        className="flex items-center justify-between text-[11px] text-[#d8d4c8]"
                      >
                        <span className={pl.seat === view.winnerSeat ? 'text-[#38d389] font-bold' : ''}>
                          {pl.seat === view.winnerSeat ? '▸ ' : ''}
                          {pl.name}
                        </span>
                        <span className="font-bold text-[#c88a3b]">{pl.wins ?? 0} Galibiyet</span>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {view.cashPot > 0 && view.winnerSeat === mySeat && (
              <div className="mt-3 inline-block px-4 py-1 bg-[#10241b] border border-[#38d389]/55 font-mono text-sm font-bold text-[#38d389]">
                ÖDÜL: ${view.cashPot.toLocaleString('tr-TR')}
              </div>
            )}

            {newlyUnlockedAchievements.length > 0 && (
              <div className="mt-4 bg-[#1a140b]/70 border border-[#c88a3b]/45 p-2.5 text-left">
                <div className="font-mono text-[9px] font-bold tracking-[0.2em] text-[#c88a3b] uppercase mb-1">
                  YENİ BAŞARIMLAR
                </div>
                {newlyUnlockedAchievements.map((achId) => {
                  const ach = BUCKSHOT_ACHIEVEMENTS.find((a) => a.id === achId);
                  if (!ach) return null;
                  return (
                    <div key={ach.id} className="font-mono text-[11px] text-[#d8d4c8]">
                      ★ <strong className="text-[#e6be83]">{ach.name}</strong> — {ach.desc}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {view.mode !== 'pvp_lan' ? (
                <button
                  type="button"
                  onClick={onRematch}
                  className="px-4 py-2 bg-[#c88a3b] hover:bg-[#d89c4f] text-[#0b0d0e] font-mono text-xs font-black tracking-[0.16em] uppercase cursor-pointer"
                >
                  [ YENİDEN OTUR ]
                </button>
              ) : (
                !isSpectator &&
                onVoteRematch && (
                  <button
                    type="button"
                    onClick={onVoteRematch}
                    className={`px-4 py-2 font-mono text-xs font-bold tracking-[0.14em] uppercase border cursor-pointer ${
                      mpRoom?.rematchVotes?.includes(mpPlayerId)
                        ? 'bg-[#10241b] border-[#38d389]/70 text-[#7fe6b3]'
                        : 'bg-[#c88a3b] hover:bg-[#d89c4f] border-[#c88a3b] text-[#0b0d0e]'
                    }`}
                  >
                    [{' '}
                    {mpRoom?.rematchVotes?.includes(mpPlayerId)
                      ? 'RÖVANŞ OYLANDI'
                      : 'RÖVANŞ OYLA'}{' '}
                    {mpRoom?.rematchVotes?.length ?? 0}/{mpRoom?.players.length ?? 2} ]
                  </button>
                )
              )}
              <button
                type="button"
                onClick={onExitToLobby}
                className="px-4 py-2 bg-[#16191b] hover:bg-[#222629] border border-[#d8d4c8]/20 text-[#d8d4c8] font-mono text-xs font-bold tracking-[0.14em] uppercase cursor-pointer"
              >
                [ {view.mode === 'pvp_lan' ? 'ODA LOBİSİ' : 'KULÜP ODASI'} ]
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
