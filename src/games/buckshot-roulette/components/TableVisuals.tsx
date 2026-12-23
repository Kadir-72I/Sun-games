import React from 'react';
import type {
  BuckshotMatchState,
  PlayerSeatState,
  PublicBuckshotView,
  SeatIndex,
} from '../types';
import { ShellBadgeIcon } from './ItemVectorIcon';

/**
 * Photorealistic PS1/low-fi 3D-render Kruvpiye (Dealer) or LAN Rival emerging from the dark archway
 * across the underground table. Reacts dynamically to shots, grins, turns, and handcuffs,
 * and becomes directly clickable when the player lifts the shotgun to aim!
 */
export const AcrossTableFigure: React.FC<{
  opponent: PlayerSeatState;
  mood: BuckshotMatchState['dealerMood'];
  isTargeted: boolean;
  aimSelectMode: boolean;
  justHitLive: boolean;
  isTurn: boolean;
  onShootClick?: () => void;
}> = ({
  opponent,
  mood,
  isTargeted,
  aimSelectMode,
  justHitLive,
  isTurn,
  onShootClick,
}) => {
  const isHurt = mood === 'hurt' || justHitLive;
  const isGrin = mood === 'grin';
  const dead = opponent.hp <= 0;

  return (
    <div
      onClick={aimSelectMode ? onShootClick : undefined}
      className={`relative flex flex-col items-center select-none transition-all duration-300 ${
        aimSelectMode
          ? 'cursor-crosshair group scale-[1.03]'
          : 'pointer-events-none'
      }`}
      title={aimSelectMode ? `${opponent.name} üzerine ateş et!` : undefined}
    >
      {/* Subtle aura behind Dealer in the dark corridor */}
      <div
        className={`absolute top-2 w-56 h-44 rounded-full blur-3xl transition-all duration-500 ${
          aimSelectMode || isTargeted
            ? 'bg-red-600/35 opacity-100'
            : isTurn
              ? 'bg-amber-500/20 opacity-90'
              : 'bg-black/40 opacity-50'
        }`}
      />

      {/* High-detail PS1-horror 3D-render Dealer portrait */}
      <div
        className={`relative w-44 h-44 sm:w-56 sm:h-56 flex items-end justify-center transition-all duration-300 ${
          dead
            ? 'translate-y-12 opacity-10 scale-90 blur-[2px]'
            : isHurt
              ? '-translate-y-4 -rotate-3 scale-95 brightness-150 contrast-125'
              : isGrin
                ? 'translate-y-1 scale-[1.06]'
                : isTurn
                  ? 'translate-y-0 scale-[1.03]'
                  : 'translate-y-1 scale-100'
        }`}
      >
        <img
          src="/assets/buckshot/dealer.png"
          alt={opponent.name}
          draggable={false}
          className={`w-full h-full object-contain drop-shadow-[0_18px_24px_rgba(0,0,0,0.95)] transition-all duration-300 ${
            !opponent.isAi
              ? 'hue-rotate-[175deg] saturate-75 brightness-95'
              : isHurt
                ? 'sepia saturate-200 hue-rotate-[-30deg]'
                : ''
          }`}
        />

        {/* Crimson hit splatter flash over Dealer when blasted */}
        {justHitLive && (
          <div className="pointer-events-none absolute inset-0 rounded-full bg-red-600/45 blur-xl animate-ping" />
        )}

        {/* Steel Handcuffs locked across wrists when handcuffed! */}
        {opponent.handcuffed && (
          <svg
            viewBox="0 0 180 56"
            className="pointer-events-none absolute bottom-1 w-36 h-12 drop-shadow-[0_4px_10px_rgba(0,0,0,0.95)]"
          >
            <circle cx="52" cy="28" r="16" stroke="#e2e8f0" strokeWidth="5" fill="rgba(15,23,42,0.55)" />
            <circle cx="128" cy="28" r="16" stroke="#e2e8f0" strokeWidth="5" fill="rgba(15,23,42,0.55)" />
            <line
              x1="68"
              y1="28"
              x2="112"
              y2="28"
              stroke="#94a3b8"
              strokeWidth="4.5"
              strokeDasharray="6 4"
            />
          </svg>
        )}

        {/* Diegetic Target Reticle when aiming or selecting Dealer */}
        {(aimSelectMode || isTargeted) && !dead && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-28 h-28 rounded-full border-2 border-red-500/80 group-hover:scale-110 transition-transform shadow-[0_0_28px_rgba(239,68,68,0.75)] flex items-center justify-center">
              <div className="w-3 h-3 rounded-full bg-red-500 shadow-[0_0_12px_#ef4444]" />
            </div>
            {aimSelectMode && (
              <span className="absolute -bottom-1 px-3 py-0.5 rounded bg-red-950/95 border border-red-400 font-mono text-[11px] font-black tracking-widest text-red-100 shadow-lg">
                🎯 {opponent.name}&apos;E SIK [Q]
              </span>
            )}
          </div>
        )}
      </div>

      {/* Subtle diegetic nameplate floating under chin */}
      {!aimSelectMode && (
        <div className="-mt-2 flex items-center gap-1.5 z-10">
          <span
            className={`px-2 py-0.5 rounded-sm font-mono text-[10px] font-black tracking-[0.2em] uppercase border backdrop-blur-sm ${
              isTurn
                ? 'bg-amber-950/85 text-amber-200 border-amber-400/70 shadow-[0_0_14px_rgba(245,158,11,0.35)]'
                : 'bg-black/75 text-stone-400 border-stone-800'
            }`}
          >
            {opponent.name}
          </span>
          {opponent.handcuffed && (
            <span className="px-1.5 py-0.5 rounded-sm bg-slate-900/90 border border-slate-400/60 font-mono text-[9px] font-bold text-slate-200">
              ⛓ KELEPÇELİ
            </span>
          )}
          {opponent.lifeSupportCut && (
            <span className="px-1.5 py-0.5 rounded-sm bg-red-950/95 border border-red-500 font-mono text-[9px] font-bold text-red-300 animate-pulse">
              ✂ KABLO KESİK
            </span>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * Physical Industrial Green-Phosphor CRT Defibrillator Monitor mounted beside the table.
 * Matches Buckshot Roulette's iconic bulky CRT charge display + snapped red wires in Stage 3!
 */
export const DefibrillatorCrtMonitor: React.FC<{
  mySeatState: PlayerSeatState;
  oppSeatState: PlayerSeatState;
  turnSeat: SeatIndex;
  stageLabel: string;
}> = ({ mySeatState, oppSeatState, turnSeat, stageLabel }) => {
  const renderRow = (seat: PlayerSeatState, isMe: boolean) => {
    const slots = Array.from({ length: seat.maxHp }, (_, idx) => idx < seat.hp);
    const activeTurn = turnSeat === seat.seat;
    return (
      <div
        className={`rounded-sm border px-2 py-1.5 transition-colors ${
          seat.lifeSupportCut
            ? 'bg-red-950/55 border-red-500/70'
            : activeTurn
              ? 'bg-emerald-950/55 border-emerald-400/60'
              : 'bg-black/65 border-emerald-950'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="font-mono text-[10px] font-black tracking-widest text-emerald-200 truncate uppercase">
            {activeTurn ? '▶ ' : ''}
            {seat.name}
            {isMe ? ' (SEN)' : ''}
          </span>
          <span
            className={`font-mono text-[11px] font-black ${
              seat.lifeSupportCut
                ? 'text-red-400 animate-pulse'
                : seat.hp === 1
                  ? 'text-amber-300 animate-pulse'
                  : 'text-emerald-300'
            }`}
          >
            {seat.hp}/{seat.maxHp}⚡
          </span>
        </div>

        {/* Glowing Phosphor Charge Blocks */}
        <div className="flex items-center gap-1">
          {slots.map((filled, idx) => (
            <div
              key={idx}
              className={`h-3.5 flex-1 rounded-[1px] border transition-all duration-300 ${
                !filled
                  ? 'bg-[#041008] border-emerald-950/90'
                  : seat.lifeSupportCut
                    ? 'bg-red-500 border-red-200 shadow-[0_0_10px_rgba(239,68,68,0.85)] animate-pulse'
                    : seat.hp === 1
                      ? 'bg-amber-400 border-amber-100 shadow-[0_0_10px_rgba(251,191,36,0.85)]'
                      : 'bg-emerald-400 border-emerald-100 shadow-[0_0_10px_rgba(52,211,153,0.8)]'
              }`}
            />
          ))}
        </div>

        {seat.lifeSupportCut && (
          <div className="mt-1 font-mono text-[9px] font-black text-red-400 tracking-wider uppercase animate-pulse">
            ✂ YAŞAM DESTEĞİ KESİK
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="relative w-52 sm:w-60 rounded-lg bg-gradient-to-b from-[#2b2a26] via-[#1c1b18] to-[#11100e] border-2 border-[#3f3d36] p-2 shadow-[0_18px_36px_rgba(0,0,0,0.92)] select-none"
      style={{ transform: 'perspective(700px) rotateY(9deg)' }}
    >
      {/* Metal Bezel Header */}
      <div className="flex items-center justify-between px-1 mb-1">
        <span className="font-mono text-[9px] font-black tracking-[0.2em] text-stone-400 uppercase">
          CRT-09 • {stageLabel}
        </span>
        <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
      </div>

      {/* Curved Recessed Green Phosphor Glass Screen */}
      <div className="relative rounded bg-[#021208] border-2 border-black p-2 space-y-1.5 overflow-hidden shadow-[inset_0_0_24px_rgba(16,185,129,0.22)]">
        {/* CRT scanlines */}
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(16,185,129,0.28) 0px, rgba(16,185,129,0.28) 1px, transparent 1px, transparent 3px)',
          }}
        />
        {renderRow(oppSeatState, false)}
        {renderRow(mySeatState, true)}
      </div>

      {/* Physical lower bezel knobs */}
      <div className="mt-1.5 flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-stone-800 border border-stone-600" />
          <span className="w-2.5 h-2.5 rounded-full bg-stone-800 border border-stone-600" />
        </div>
        <span className="font-mono text-[8px] text-stone-500 tracking-widest">VOLTA: 200J</span>
      </div>
    </div>
  );
};

/**
 * Photorealistic 3D-render 12-Gauge Pump-Action Shotgun resting on the scarred steel table.
 * Switches seamlessly to sawed-off PNG when cut, lifts toward camera when player clicks to aim,
 * rotates toward Dealer (-90deg) or Player (+90deg), blasts with muzzle flash & shell ejection!
 */
export const ShotgunCenterpiece: React.FC<{
  view: PublicBuckshotView;
  localAimDirection: 'neutral' | 'opponent' | 'self';
  aimSelectMode: boolean;
  flashKind: 'none' | 'live' | 'blank' | 'eject';
  ejectedShell: 'live' | 'blank' | null;
  canInteract: boolean;
  onToggleAimMode: () => void;
}> = ({
  view,
  localAimDirection,
  aimSelectMode,
  flashKind,
  ejectedShell,
  canInteract,
  onToggleAimMode,
}) => {
  let deg = 0;
  if (localAimDirection === 'opponent') deg = -90;
  else if (localAimDirection === 'self') deg = 90;

  const recoilClass =
    flashKind === 'live'
      ? localAimDirection === 'opponent'
        ? 'translate-y-7 scale-110'
        : localAimDirection === 'self'
          ? '-translate-y-6 scale-110'
          : '-translate-x-5'
      : flashKind === 'blank' || flashKind === 'eject'
        ? 'scale-[0.98]'
        : aimSelectMode
          ? '-translate-y-2 scale-[1.06]'
          : '';

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      {/* Sawed-Off 2X Damage indicator */}
      {view.sawedOff && (
        <div className="mb-1 px-2.5 py-0.5 rounded bg-red-950/90 border border-red-500/80 font-mono text-[10px] font-black tracking-[0.2em] text-red-200 shadow-[0_0_18px_rgba(239,68,68,0.6)] animate-pulse">
          🪚 KESİK NAMLU — 2X HASAR
        </div>
      )}

      {/* Interactive Physical Shotgun Stage */}
      <div
        onClick={canInteract ? onToggleAimMode : undefined}
        className={`relative flex items-center justify-center w-[310px] sm:w-[440px] h-[112px] sm:h-[136px] transition-all duration-300 ${
          canInteract ? 'cursor-pointer group' : ''
        } ${recoilClass}`}
        title={canInteract ? 'Tüfeği kaldırmak için tıkla ([Q] Rakip / [E] Kendin)' : undefined}
      >
        {/* Warm tungsten reflection pool on table under gun */}
        <div
          className={`pointer-events-none absolute inset-x-10 inset-y-6 rounded-full blur-2xl transition-all duration-300 ${
            aimSelectMode
              ? 'bg-red-500/25'
              : canInteract
                ? 'bg-amber-400/15 group-hover:bg-amber-300/30'
                : 'bg-black/40'
          }`}
        />

        {/* Rotating 3D-render Shotgun PNG */}
        <div
          className="relative w-full h-full flex items-center justify-center transition-transform duration-300 ease-out"
          style={{ transform: `rotate(${deg}deg)` }}
        >
          <img
            src={
              view.sawedOff
                ? '/assets/buckshot/shotgun_sawed.png'
                : '/assets/buckshot/shotgun.png'
            }
            alt="12 Kalibre Pompalı Tüfek"
            draggable={false}
            className={`w-full h-full object-contain drop-shadow-[0_20px_18px_rgba(0,0,0,0.95)] transition-all duration-200 ${
              canInteract && !aimSelectMode
                ? 'group-hover:brightness-125 group-hover:scale-[1.03]'
                : ''
            } ${aimSelectMode ? 'brightness-125' : ''}`}
          />

          {/* Explosive Orange-White Muzzle Flash on Live Fire */}
          {flashKind === 'live' && (
            <svg
              viewBox="0 0 120 80"
              className="pointer-events-none absolute -right-12 sm:-right-16 top-1/2 -translate-y-1/2 w-28 sm:w-36 h-20 sm:h-24 overflow-visible"
            >
              <polygon
                points="0,40 88,4 62,30 116,40 62,50 88,76"
                fill="#f97316"
                opacity="0.95"
              />
              <polygon points="0,40 62,20 82,40 62,60" fill="#fef08a" />
              <circle cx="10" cy="40" r="18" fill="#ffffff" />
            </svg>
          )}

          {/* Dry Metallic "*TIK*" Spark on Blank Shot */}
          {flashKind === 'blank' && (
            <div className="pointer-events-none absolute -right-8 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-sky-950/90 border border-sky-400 font-mono text-xs font-black text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.75)]">
              *TIK!*
            </div>
          )}
        </div>

        {/* Hover Diegetic Prompt when it's player's turn */}
        {canInteract && !aimSelectMode && localAimDirection === 'neutral' && (
          <div className="pointer-events-none absolute -bottom-1 px-2.5 py-0.5 rounded bg-black/80 border border-amber-500/50 font-mono text-[10px] font-bold tracking-widest text-amber-200 opacity-80 group-hover:opacity-100 transition-opacity">
            TÜFEĞİ AL / NİŞAN AL
          </div>
        )}

        {/* Spinning Ejected Brass Shell Casing */}
        {ejectedShell && (
          <div className="pointer-events-none absolute -top-2 right-1/3 animate-bounce">
            <ShellBadgeIcon type={ejectedShell} size="md" />
          </div>
        )}
      </div>
    </div>
  );
};
