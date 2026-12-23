import React, { useState } from 'react';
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
import { ItemVectorIcon, ShellBadgeIcon } from './ItemVectorIcon';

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
  flashKind: 'none' | 'live' | 'blank' | 'eject';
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
  mpChat?: MpChatMessage[];
  emoteToast?: string | null;
  turnSecondsLeft?: number | null;
  errorBanner?: string | null;
  newlyUnlockedAchievements: string[];
  onSelectOppSeat: (seat: SeatIndex) => void;
  onPullFromCrate: () => void;
  onPullAllFromCrate: () => void;
  onTogglePs1Mode: () => void;
  onToggleMute: () => void;
  onToggleDrone: () => void;
  onDismissRack: () => void;
  onAction: (action: BuckshotPlayerAction) => void;
  onPickAimMode?: () => void;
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
  flashKind,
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
  mpChat = [],
  emoteToast,
  turnSecondsLeft,
  errorBanner,
  newlyUnlockedAchievements,
  onSelectOppSeat,
  onPullFromCrate,
  onPullAllFromCrate,
  onTogglePs1Mode,
  onToggleMute,
  onToggleDrone,
  onDismissRack,
  onAction,
  onPickAimMode,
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
  const [aimSelectMode, setAimSelectMode] = useState(false);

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

  // Show full, non-truncated item inspection card either for the item currently inside the open crate
  // OR for whichever 3D item on the table the player is hovering!
  const inspectedItem = crateOpen
    ? { itemId: crateQueue[0].itemId, slotIndex: crateQueue[0].slotIndex, owner: 'me' as const, fromCrate: true }
    : hoveredItem
      ? { ...hoveredItem, fromCrate: false }
      : null;
  const inspectedSpec = inspectedItem ? ITEMS[inspectedItem.itemId] : null;

  const fireAt = (targetSeat: SeatIndex) => {
    setAimSelectMode(false);
    onAction({ type: 'shoot', targetSeat });
  };

  return (
    <div className="relative w-full h-full min-h-[640px] bg-black text-stone-100 overflow-hidden select-none">
      {/* ================= REAL-TIME 3D BLENDER (.GLB) + THREE.JS 1ST-PERSON TABLETOP ================= */}
      <Buckshot3DViewport
        view={view}
        focusedOppSeat={oppSeat}
        localAimDirection={localAimDirection}
        aimSelectMode={activeAimMode}
        ps1Mode={ps1Mode}
        flashKind={flashKind}
        ejectedShell={ejectedShell}
        screenShake={screenShake}
        canInteract={isMyTurn}
        crateQueue={crateOpen ? crateQueue : []}
        lastPlacedCrateItem={lastPlacedCrateItem}
        onPullFromCrate={onPullFromCrate}
        onToggleAimMode={() => {
          setAimSelectMode((prev) => {
            const next = !prev;
            if (next) onPickAimMode?.();
            return next;
          });
        }}
        onShootTarget={fireAt}
        onUseItem={(idx) => {
          setAimSelectMode(false);
          onAction({ type: 'use_item', itemIndex: idx, targetSeat: oppSeat });
        }}
        onStealItem={(oppIdx) => {
          setAimSelectMode(false);
          onAction({ type: 'steal_item', opponentItemIndex: oppIdx, targetSeat: oppSeat });
        }}
        onHoverItem={setHoveredItem}
        onHoverLabel={setHoverLabel}
      />

      {/* PS1/CRT Dust Motes, Scanlines, Vignette, Adrenaline Rush & Doctor Revival */}
      <AtmosphereOverlay
        showDust
        ps1Mode={ps1Mode}
        lowHpCritical={lowHpCritical}
        muzzleFlash={flashKind === 'live'}
        adrenalineRush={view.awaitingStealTarget && isMyTurn}
        poisonBlur={poisonBlur}
        revivePhase={revivePhase}
        doctorRevivePhase={doctorRevivePhase}
      />

      {/* ================= DIEGETIC 3D TARGETING RETICLES (WHEN SHOTGUN LIFTED!) ================= */}
      {activeAimMode && (
        <>
          <button
            type="button"
            onClick={() => fireAt(oppSeat)}
            className="absolute top-[28%] left-1/2 -translate-x-1/2 z-30 px-6 py-2.5 rounded-sm bg-black/80 hover:bg-red-950/95 border-2 border-red-500/90 font-mono text-sm font-black tracking-[0.28em] text-red-200 uppercase shadow-[0_0_32px_rgba(239,68,68,0.55)] transition-transform hover:scale-105 active:scale-95 cursor-pointer"
          >
            [ 🎯 {oppState.name} ]
          </button>
          <button
            type="button"
            onClick={() => fireAt(mySeat)}
            className="absolute bottom-[20%] left-1/2 -translate-x-1/2 z-30 px-6 py-2.5 rounded-sm bg-black/80 hover:bg-sky-950/95 border-2 border-sky-400/90 font-mono text-sm font-black tracking-[0.28em] text-sky-200 uppercase shadow-[0_0_30px_rgba(56,189,248,0.5)] transition-transform hover:scale-105 active:scale-95 cursor-pointer"
          >
            [ 🎲 KENDİN ]
          </button>
        </>
      )}

      {/* ================= ULTRA-MINIMAL FLOATING CORNER CONTROLS ================= */}
      <div className="pointer-events-none absolute top-3 inset-x-3 sm:inset-x-5 z-30 flex items-start justify-between">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <div className="px-2.5 py-1 rounded bg-black/75 border border-stone-800/80 backdrop-blur-sm font-mono text-[10px] font-black tracking-[0.18em] text-stone-300 uppercase">
            {view.mode === 'classic'
              ? `KLASİK • TUR ${view.stage}/3`
              : view.mode === 'double_or_nothing'
                ? `YA HEP YA HİÇ • SET ${view.setNumber}`
                : view.seats.length > 2
                  ? `${view.seats.length} KİŞİ LAN • TUR ${view.stage}`
                  : `1V1 LAN • TUR ${view.stage}`}
          </div>
          {isSpectator && (
            <div className="px-2.5 py-1 rounded bg-sky-950/90 border border-sky-400/70 font-mono text-[10px] font-black text-sky-200 uppercase">
              👁️ SEYİRCİ MODU
            </div>
          )}
          {typeof turnSecondsLeft === 'number' && !view.finished && !view.showRackReveal && (
            <div
              className={`px-2.5 py-1 rounded border font-mono text-[10px] font-black ${
                turnSecondsLeft <= 6
                  ? 'bg-red-950/90 border-red-400 text-red-200 animate-pulse'
                  : 'bg-black/75 border-amber-500/60 text-amber-300'
              }`}
            >
              ⏱ {turnSecondsLeft}s
            </div>
          )}
          {(view.mode === 'double_or_nothing' || view.cashPot > 0) && (
            <div className="px-2.5 py-1 rounded bg-emerald-950/85 border border-emerald-500/60 font-mono text-[11px] font-black text-emerald-300">
              ${view.cashPot.toLocaleString('tr-TR')}
            </div>
          )}
          {view.sawedOff && (
            <div className="px-2.5 py-1 rounded bg-red-950/90 border border-red-500/80 font-mono text-[10px] font-black text-red-200 animate-pulse">
              🪚 KESİK NAMLU (2X HASAR)
            </div>
          )}
          {view.mode === 'pvp_lan' && (
            <MpPingBadge pingMs={pingMs ?? null} connected={mpConnected} />
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {view.mode === 'pvp_lan' && onSendChat && (
            <button
              type="button"
              onClick={() => setShowChatDrawer((v) => !v)}
              className={`px-2 h-8 rounded bg-black/75 hover:bg-black/95 border flex items-center gap-1 font-mono text-[10px] font-black ${
                showChatDrawer
                  ? 'border-amber-400 text-amber-300'
                  : 'border-stone-800 text-stone-300'
              }`}
              title="Masa sohbeti ve blöf ifadeleri"
            >
              💬 {mpChat.length > 0 && <span className="text-amber-300">{mpChat.length}</span>}
            </button>
          )}
          <button
            type="button"
            onClick={onTogglePs1Mode}
            className={`px-2 h-8 rounded bg-black/75 hover:bg-black/95 border font-mono text-[10px] font-black tracking-wider cursor-pointer ${
              ps1Mode
                ? 'border-emerald-500/70 text-emerald-300'
                : 'border-sky-500/70 text-sky-300'
            }`}
            title="Orijinal PS1/CRT retro filtresi veya keskin HD görünüm arasında geç"
          >
            {ps1Mode ? 'PS1' : 'HD'}
          </button>
          <button
            type="button"
            onClick={onToggleDrone}
            className={`w-8 h-8 rounded bg-black/75 hover:bg-black/95 border flex items-center justify-center text-xs ${
              clubDroneOn
                ? 'border-amber-500/70 text-amber-300'
                : 'border-stone-800 text-stone-400'
            }`}
            title={clubDroneOn ? 'Yeraltı kulüp basını kapat' : 'Yeraltı kulüp basını aç'}
          >
            🎵
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="w-8 h-8 rounded bg-black/75 hover:bg-black/95 border border-stone-800 text-stone-300 flex items-center justify-center text-xs"
            title={muted ? 'Sesi aç' : 'Sesi kapat'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            type="button"
            onClick={() => setShowLogDrawer((v) => !v)}
            className={`w-8 h-8 rounded bg-black/75 hover:bg-black/95 border flex items-center justify-center text-xs ${
              showLogDrawer
                ? 'border-amber-400 text-amber-300'
                : 'border-stone-800 text-stone-300'
            }`}
            title="Masa geçmişi"
          >
            📜
          </button>
          <button
            type="button"
            onClick={onExitToLobby}
            className="px-2.5 h-8 rounded bg-black/75 hover:bg-red-950/90 border border-stone-800 hover:border-red-600/70 font-mono text-[10px] font-bold tracking-wider text-stone-300 hover:text-red-200"
          >
            ÇIKIŞ
          </button>
        </div>
      </div>

      {/* Transient validation / MP notice */}
      {errorBanner && (
        <div className="pointer-events-none absolute top-13 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded bg-black/90 border border-amber-500/80 font-mono text-xs font-bold text-amber-200 shadow-2xl">
          ⚠ {errorBanner}
        </div>
      )}

      {/* Live Bluff / Emote Toast */}
      {emoteToast && (
        <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded-full bg-amber-950/95 border border-amber-400/80 font-mono text-xs font-black text-amber-100 shadow-2xl">
          💬 {emoteToast}
        </div>
      )}

      {/* 3-4 Player Table Seat Selector Strip */}
      {view.seats.length > 2 && !view.finished && (
        <div className="pointer-events-auto absolute top-13 left-3 sm:left-5 z-30 flex flex-wrap items-center gap-1.5">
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
                className={`px-2.5 py-1 rounded border font-mono text-[10px] transition text-left ${
                  isDead
                    ? 'bg-black/60 border-stone-800 text-stone-600 line-through cursor-default'
                    : isFocused
                      ? 'bg-red-950/90 border-red-400 text-red-100 shadow-[0_0_16px_rgba(248,113,113,0.4)]'
                      : isTurn
                        ? 'bg-emerald-950/85 border-emerald-400 text-emerald-100'
                        : 'bg-black/80 border-stone-700 text-stone-200 hover:border-amber-400'
                }`}
              >
                <div className="flex items-center gap-1.5 font-black">
                  <span>{isTurn ? '▶' : isFocused ? '🎯' : '•'}</span>
                  <span>
                    {seat.name}
                    {isMe ? ' (SEN)' : ''}
                  </span>
                  {seat.handcuffed && <span title="Kelepçeli">⛓️</span>}
                </div>
                <div className="text-[9px] opacity-80">
                  {isDead ? 'ELENDİ' : `${seat.hp}/${seat.maxHp}⚡ • ${seat.items.length} Eşya`}
                  {view.stageWins ? ` • ${view.stageWins[seat.seat] ?? 0}⭐` : ''}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* ================= 3D ITEM CRATE UNPACKING CONTROLS ================= */}
      {crateOpen && !view.finished && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2">
          <div className="px-4 py-1.5 rounded-lg bg-black/85 border border-amber-500/80 backdrop-blur-sm font-mono text-xs font-black tracking-widest text-amber-300 uppercase shadow-2xl">
            📦 EŞYA KUTUSU AÇILDI — KALAN: {crateQueue.length}
          </div>
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onPullFromCrate}
              className="px-5 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-black font-mono text-xs font-black tracking-wider uppercase shadow-xl transition-transform active:scale-95"
            >
              KUTUDAN AL VE MASAYA KOY [BOŞLUK]
            </button>
            {crateQueue.length > 1 && (
              <button
                type="button"
                onClick={onPullAllFromCrate}
                className="px-3.5 py-1.5 rounded bg-stone-900/90 hover:bg-stone-800 border border-stone-600 text-stone-200 font-mono text-[11px] font-bold tracking-wider uppercase"
              >
                HEPSİNİ DİZ
              </button>
            )}
          </div>
        </div>
      )}

      {/* ================= 3D SHELL RACK REVEAL HUD OVERLAY (AFTER CRATE CLOSES!) ================= */}
      {view.showRackReveal && !crateOpen && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2">
          <div className="px-4 py-2 rounded-lg bg-black/80 border border-amber-600/70 backdrop-blur-sm flex items-center gap-3 font-mono text-xs font-black shadow-2xl">
            <span className="text-amber-300 tracking-widest uppercase">YENİ ŞARJÖR:</span>
            <span className="px-2.5 py-0.5 rounded bg-red-950/90 border border-red-500/70 text-red-200">
              🔴 {view.revealedLoadout.live} DOLU
            </span>
            <span className="px-2.5 py-0.5 rounded bg-sky-950/90 border border-sky-500/70 text-sky-200">
              🔵 {view.revealedLoadout.blank} BOŞ
            </span>
          </div>
          <button
            type="button"
            onClick={onDismissRack}
            className="pointer-events-auto px-5 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-black font-mono text-[11px] font-black tracking-[0.2em] uppercase shadow-xl transition-transform active:scale-95"
          >
            NAMLUYA SÜR [BOŞLUK]
          </button>
        </div>
      )}

      {/* ================= ADRENALINE STEAL PROMPT ================= */}
      {view.awaitingStealTarget && isMyTurn && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-2 rounded-lg bg-rose-950/90 border border-rose-400 font-mono text-xs font-black text-rose-100 shadow-2xl animate-pulse">
          <span>💉 KARŞI MASADAKİ BİR 3D EŞYAYA TIKLA (veya [1-8])</span>
          <button
            type="button"
            onClick={() => onAction({ type: 'cancel_steal' })}
            className="px-2 py-0.5 rounded bg-black/80 border border-rose-300/60 text-[10px] text-rose-200"
          >
            İPTAL
          </button>
        </div>
      )}

      {/* ================= PRIVATE SECRET INTEL STRIP (MAGNIFIER / BURNER PHONE) ================= */}
      {view.myIntel && !view.showRackReveal && !crateOpen && (
        <div
          className={`pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg border-2 font-mono shadow-2xl flex items-center gap-3 backdrop-blur-sm ${
            view.myIntel.shellType === 'live'
              ? 'bg-red-950/90 border-red-500 text-red-100'
              : view.myIntel.shellType === 'blank'
                ? 'bg-sky-950/90 border-sky-400 text-sky-100'
                : 'bg-amber-950/90 border-amber-500 text-amber-100'
          }`}
        >
          {view.myIntel.shellType && (
            <ShellBadgeIcon type={view.myIntel.shellType} size="sm" />
          )}
          <div>
            <div className="text-[9px] font-black tracking-[0.2em] uppercase opacity-75">
              🔒 GİZLİ İSTİHBARAT ({view.myIntel.title})
            </div>
            <div className="text-xs sm:text-sm font-black">{view.myIntel.detail}</div>
          </div>
        </div>
      )}

      {/* ================= BOTTOM DIEGETIC CONTROLS, FULL ITEM CARD & STATUS BAR ================= */}
      <div className="pointer-events-none absolute bottom-3 inset-x-3 sm:inset-x-6 z-30 flex flex-col items-center gap-2">
        {/* Crystal-Clear Multi-Line Item Inspection Card (NEVER truncated!) */}
        {inspectedItem && inspectedSpec && (
          <div className="w-full max-w-xl rounded-xl bg-[#0b0a09]/95 border-2 border-amber-500/80 px-4 py-3 shadow-[0_16px_44px_rgba(0,0,0,0.95)] backdrop-blur-md flex items-center gap-3.5">
            <div className="shrink-0 w-12 h-12 rounded-lg bg-stone-900 border border-stone-700 flex items-center justify-center">
              <ItemVectorIcon itemId={inspectedItem.itemId} className="w-9 h-9" />
            </div>
            <div className="min-w-0 flex-1 font-mono">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-black tracking-wide text-amber-300 uppercase">
                  {inspectedSpec.name}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-stone-900 border border-stone-700 text-[10px] font-bold text-stone-300">
                  {inspectedItem.fromCrate
                    ? `KUTUDAN ÇIKIYOR → YUVA ${inspectedItem.slotIndex + 1}`
                    : inspectedItem.owner === 'me'
                      ? `SENİN YUVAN [${inspectedItem.slotIndex + 1}]`
                      : `KARŞI TEPSİ [${inspectedItem.slotIndex + 1}]`}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-stone-200 whitespace-normal break-words">
                {inspectedSpec.desc}
              </p>
            </div>
          </div>
        )}

        {/* 3D Hover Prompt Badge (when hovering shotgun / dealer / crate) */}
        {hoverLabel && !inspectedItem && (
          <div className="px-3.5 py-1 rounded bg-black/85 border border-amber-500/70 font-mono text-xs font-black tracking-wider text-amber-200 shadow-lg">
            {hoverLabel}
          </div>
        )}

        {/* Quick Aim / Fire Buttons when it's your turn */}
        {isMyTurn && !view.showRackReveal && !view.awaitingStealTarget && (
          <div className="pointer-events-auto flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => fireAt(oppSeat)}
              className={`px-4 py-1.5 rounded-sm border font-mono text-[11px] font-black tracking-widest uppercase transition-all active:scale-95 ${
                activeAimMode
                  ? 'bg-red-800/95 hover:bg-red-700 border-red-300 text-white shadow-[0_0_24px_rgba(239,68,68,0.65)] scale-105'
                  : 'bg-black/80 hover:bg-red-950/90 border-red-700/75 hover:border-red-400 text-red-200 backdrop-blur-sm'
              }`}
            >
              🎯 {oppState.name}&apos;E SIK <span className="opacity-70">[Q]</span>
            </button>

            <button
              type="button"
              onClick={() => fireAt(mySeat)}
              className={`px-4 py-1.5 rounded-sm border font-mono text-[11px] font-black tracking-widest uppercase transition-all active:scale-95 ${
                activeAimMode
                  ? 'bg-sky-900/95 hover:bg-sky-800 border-sky-300 text-white shadow-[0_0_24px_rgba(56,189,248,0.6)] scale-105'
                  : 'bg-black/80 hover:bg-sky-950/90 border-sky-700/75 hover:border-sky-400 text-sky-200 backdrop-blur-sm'
              }`}
            >
              🎲 KENDİNE SIK <span className="opacity-70">[E]</span>
            </button>
          </div>
        )}

        {/* Clean Unclipped Status Strip */}
        <div className="pointer-events-auto w-full max-w-3xl px-4 py-1.5 rounded bg-black/80 border border-stone-800/90 backdrop-blur-sm flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span
              className={`font-black tracking-wider uppercase ${
                isMyTurn ? 'text-amber-300' : 'text-stone-300'
              }`}
            >
              {crateOpen ? 'EŞYALARINI KUTUDAN MASAYA DİZ' : view.statusHeadline}
            </span>
            <span className="text-stone-400">
              {crateOpen
                ? '3D eşya kutusuna tıkla veya [BOŞLUK] tuşuna bas.'
                : view.statusSubline}
            </span>
          </div>
          <div className="shrink-0 flex items-center gap-2 text-[10px]">
            <span className="text-emerald-300 font-bold">
              SEN: {myState.hp}/{myState.maxHp}⚡
            </span>
            <span className="text-stone-600">|</span>
            <span className="text-stone-300">
              {oppState.name}: {oppState.hp}/{oppState.maxHp}⚡
            </span>
          </div>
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
        <div className="absolute top-13 right-4 z-40 w-80 max-h-80 rounded-lg bg-[#0c0b0a]/95 border border-stone-700 p-3 shadow-2xl flex flex-col backdrop-blur-md">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-stone-800 font-mono text-[11px]">
            <span className="font-black tracking-widest text-amber-300 uppercase">
              MASA KAYDI ({view.actionLog.length})
            </span>
            <button
              type="button"
              onClick={() => setShowLogDrawer(false)}
              className="text-stone-400 hover:text-white px-1"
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
                    ? 'border-red-500 text-red-300'
                    : entry.tone === 'blank'
                      ? 'border-sky-400 text-sky-200'
                      : entry.tone === 'item'
                        ? 'border-amber-400 text-amber-200'
                        : entry.tone === 'warn'
                          ? 'border-rose-500 text-rose-300 font-bold'
                          : 'border-stone-600 text-stone-400'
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
        <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl bg-[#0e0c0b] border-2 border-amber-500/80 p-6 shadow-[0_0_80px_rgba(245,158,11,0.3)] text-center">
            <div className="font-mono text-[11px] font-black tracking-[0.28em] text-amber-400 uppercase">
              YA HEP YA HİÇ • SET {view.setNumber} TAMAMLANDI
            </div>
            <h2 className="mt-2 font-mono text-4xl font-black text-emerald-400">
              ${view.cashPot.toLocaleString('tr-TR')}
            </h2>
            <p className="mt-3 font-mono text-xs text-stone-300 leading-relaxed">
              Demir nakit çantası masaya kondu. Parayı alıp sağ çıkabilir ya da ölümü göze alıp
              bir sonraki sette ödülü <strong className="text-amber-300">2 KATINA</strong>{' '}
              çıkarabilirsin.
            </p>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onAction({ type: 'cash_out' })}
                className="px-4 py-3 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-300 font-mono text-xs font-black text-white uppercase tracking-wider"
              >
                💼 NAKİTİ AL VE ÇEKİL
              </button>
              <button
                type="button"
                onClick={() => onAction({ type: 'double_down' })}
                className="px-4 py-3 rounded-lg bg-gradient-to-b from-red-700 to-red-950 hover:from-red-600 hover:to-red-900 border border-amber-400 font-mono text-xs font-black text-amber-200 uppercase tracking-wider"
              >
                🔥 2&apos;YE KATLA (SET {view.setNumber + 1})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= END OF MATCH CRT REPORT MODAL ================= */}
      {view.finished && (
        <div className="absolute inset-0 z-50 bg-black/88 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md rounded-xl border-2 p-6 shadow-2xl text-center bg-[#0c0b0a] ${
              view.winnerSeat === mySeat
                ? 'border-emerald-500/80 shadow-[0_0_70px_rgba(16,185,129,0.28)]'
                : 'border-red-600/80 shadow-[0_0_70px_rgba(220,38,38,0.35)]'
            }`}
          >
            <div className="font-mono text-[10px] font-bold tracking-[0.28em] uppercase text-stone-400">
              {view.cashedOut
                ? 'KASA ÇIKIŞ MAKBUZU'
                : isSpectator
                  ? 'MAÇ SONUCU — SEYİRCİ'
                  : view.winnerSeat === mySeat
                    ? 'ÖLÜM MASASI — ZAFER'
                    : 'DEFİBRİLATÖR SUSTU'}
            </div>
            <h2
              className={`mt-2 font-mono text-2xl sm:text-3xl font-black ${
                isSpectator
                  ? 'text-amber-300'
                  : view.winnerSeat === mySeat
                    ? 'text-emerald-400'
                    : 'text-red-500'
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
            <p className="mt-2 font-mono text-xs text-stone-300">{view.statusSubline}</p>

            {view.mode === 'pvp_lan' && mpRoom && mpRoom.players.length > 0 && (
              <div className="mt-3 rounded-lg bg-black/70 border border-stone-800 p-2.5 text-left font-mono">
                <div className="text-[9px] font-black tracking-widest text-amber-300 uppercase mb-1.5">
                  🏆 OTURUM SKOR TABLOSU
                </div>
                <div className="space-y-1">
                  {[...mpRoom.players]
                    .sort((a, b) => (b.wins ?? 0) - (a.wins ?? 0))
                    .map((pl) => (
                      <div
                        key={pl.id}
                        className="flex items-center justify-between text-[11px] text-stone-200"
                      >
                        <span className={pl.seat === view.winnerSeat ? 'text-emerald-300 font-black' : ''}>
                          {pl.seat === view.winnerSeat ? '👑 ' : ''}
                          {pl.name}
                        </span>
                        <span className="font-black text-amber-300">{pl.wins ?? 0} Galibiyet</span>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {view.cashPot > 0 && view.winnerSeat === mySeat && (
              <div className="mt-3 inline-block px-4 py-1.5 rounded bg-emerald-950/90 border border-emerald-500/60 font-mono text-base font-black text-emerald-300">
                ÖDÜL: ${view.cashPot.toLocaleString('tr-TR')}
              </div>
            )}

            {newlyUnlockedAchievements.length > 0 && (
              <div className="mt-4 rounded bg-amber-950/40 border border-amber-500/50 p-2.5 text-left">
                <div className="font-mono text-[9px] font-black tracking-widest text-amber-300 uppercase mb-1">
                  🎖 YENİ BAŞARIMLAR
                </div>
                {newlyUnlockedAchievements.map((achId) => {
                  const ach = BUCKSHOT_ACHIEVEMENTS.find((a) => a.id === achId);
                  if (!ach) return null;
                  return (
                    <div key={ach.id} className="font-mono text-[11px] text-amber-100">
                      ★ <strong>{ach.name}</strong> — {ach.desc}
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
                  className="px-4 py-2 rounded bg-amber-600 hover:bg-amber-500 text-black font-mono text-xs font-black tracking-wider uppercase"
                >
                  🔄 YENİDEN OTUR
                </button>
              ) : (
                !isSpectator &&
                onVoteRematch && (
                  <button
                    type="button"
                    onClick={onVoteRematch}
                    className={`px-4 py-2 rounded font-mono text-xs font-black tracking-wider uppercase border ${
                      mpRoom?.rematchVotes?.includes(mpPlayerId)
                        ? 'bg-emerald-800 border-emerald-400 text-emerald-100'
                        : 'bg-amber-600 hover:bg-amber-500 border-amber-300 text-black'
                    }`}
                  >
                    🔄{' '}
                    {mpRoom?.rematchVotes?.includes(mpPlayerId)
                      ? 'RÖVANŞ OYLANDI'
                      : 'RÖVANŞ OYLA'}{' '}
                    ({mpRoom?.rematchVotes?.length ?? 0}/{mpRoom?.players.length ?? 2})
                  </button>
                )
              )}
              <button
                type="button"
                onClick={onExitToLobby}
                className="px-4 py-2 rounded bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-100 font-mono text-xs font-bold tracking-wider uppercase"
              >
                🚪 {view.mode === 'pvp_lan' ? 'ODA LOBİSİ' : 'KULÜP ODASI'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
