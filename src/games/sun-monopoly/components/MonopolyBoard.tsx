import React from 'react';
import { Dices, Home, Lock, Sparkles, Train, Zap } from 'lucide-react';
import { COLOR_GROUP_HEX, MONOPOLY_TOKENS } from '../constants';
import { getBoardForState, getCurrentPlayer } from '../engine';
import type { BoardTile, MonopolyState } from '../types';

interface MonopolyBoardProps {
  state: MonopolyState;
  myPlayerId: string;
  isSpectator: boolean;
  diceRolling: boolean;
  onTileClick: (tileIndex: number) => void;
  onRollDice: () => void;
  onBuyProperty: () => void;
  onDeclineProperty: () => void;
  onEndTurn: () => void;
  onPayJailBail: () => void;
  onUseJailCard: () => void;
  onSettleDebt: () => void;
  onDeclareBankruptcy: () => void;
}

/** Maps a 0..39 tile index onto an 11x11 CSS grid (row 1..11, col 1..11) */
function getGridCoords(index: number): { row: number; col: number; side: 'bottom' | 'left' | 'top' | 'right' | 'corner' } {
  if (index === 0) return { row: 11, col: 11, side: 'corner' };
  if (index > 0 && index < 10) return { row: 11, col: 11 - index, side: 'bottom' };
  if (index === 10) return { row: 11, col: 1, side: 'corner' };
  if (index > 10 && index < 20) return { row: 21 - index, col: 1, side: 'left' };
  if (index === 20) return { row: 1, col: 1, side: 'corner' };
  if (index > 20 && index < 30) return { row: 1, col: index - 19, side: 'top' };
  if (index === 30) return { row: 1, col: 11, side: 'corner' };
  return { row: index - 29, col: 11, side: 'right' };
}

const DIE_PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

function DieFace({ value, rolling }: { value: number; rolling: boolean }) {
  const pips = DIE_PIPS[value] ?? DIE_PIPS[1];
  return (
    <div
      className={`relative h-12 w-12 rounded-xl border-2 border-amber-300 bg-gradient-to-br from-[#fef9c3] via-[#facc15] to-[#ca8a04] shadow-[0_6px_14px_rgba(0,0,0,0.5)] transition-transform ${
        rolling ? 'animate-spin' : ''
      }`}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full">
        {pips.map(([cx, cy], i) => (
          <circle key={i} cx={cx} cy={cy} r="9" fill="#1c1917" />
        ))}
      </svg>
    </div>
  );
}

export const MonopolyBoard: React.FC<MonopolyBoardProps> = ({
  state,
  myPlayerId,
  isSpectator,
  diceRolling,
  onTileClick,
  onRollDice,
  onBuyProperty,
  onDeclineProperty,
  onEndTurn,
  onPayJailBail,
  onUseJailCard,
  onSettleDebt,
  onDeclareBankruptcy,
}) => {
  const board = getBoardForState(state);
  const current = getCurrentPlayer(state);
  const isMyTurn = !isSpectator && current?.id === myPlayerId && !current.isBot;
  const now = Date.now();
  const activeBubbles = state.bubbles.filter((b) => b.expiresAt > now);

  const pendingTile: BoardTile | null =
    state.pendingBuyTile !== null ? (board[state.pendingBuyTile] ?? null) : null;

  return (
    <div className="relative mx-auto aspect-square h-full max-h-[calc(100vh-52px)] w-auto max-w-full rounded-2xl border-4 border-amber-500/70 bg-[#0b261b] p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
      <div
        className="grid h-full w-full gap-[2px]"
        style={{
          gridTemplateColumns: '1.45fr repeat(9, 1fr) 1.45fr',
          gridTemplateRows: '1.45fr repeat(9, 1fr) 1.45fr',
        }}
      >
        {board.map((tile) => {
          const { row, col, side } = getGridCoords(tile.index);
          const own = state.properties[tile.index];
          const owner = own ? state.players.find((p) => p.id === own.ownerId) : null;
          const occupants = state.players.filter((p) => !p.bankrupt && p.position === tile.index);
          const groupColor = tile.group ? COLOR_GROUP_HEX[tile.group] : null;
          const isCorner = side === 'corner';

          return (
            <button
              key={tile.index}
              type="button"
              onClick={() => onTileClick(tile.index)}
              style={{
                gridRow: row,
                gridColumn: col,
                boxShadow: owner ? `inset 0 0 0 2px ${owner.color}` : undefined,
              }}
              className={`group relative flex flex-col items-center justify-between overflow-hidden rounded-[4px] border border-emerald-950/60 bg-[#f7f3e6] p-0.5 text-center text-[#1c1917] transition hover:z-20 hover:scale-[1.06] hover:shadow-xl cursor-pointer ${
                own?.mortgaged ? 'opacity-55 grayscale-[0.55]' : ''
              }`}
              title={`${tile.name}${tile.price ? ` — ₺${tile.price}` : ''}`}
            >
              {/* Color Band for Properties */}
              {groupColor && (
                <div
                  className="w-full shrink-0 border-b border-black/20"
                  style={{ height: side === 'left' || side === 'right' ? '20%' : '22%', backgroundColor: groupColor }}
                />
              )}

              {/* Houses / Hotel */}
              {own && own.houses > 0 && (
                <div className="pointer-events-none absolute top-[1px] right-[2px] flex items-center gap-[1px]">
                  {own.houses === 5 ? (
                    <span className="h-2.5 w-3 rounded-xs border border-black/50 bg-red-600 shadow" title="Otel" />
                  ) : (
                    Array.from({ length: own.houses }).map((_, hi) => (
                      <span
                        key={hi}
                        className="h-2 w-2 rounded-[1px] border border-black/40 bg-emerald-500 shadow"
                        title="Ev"
                      />
                    ))
                  )}
                </div>
              )}

              {/* Tile Icon / Title */}
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-0.5 leading-[1.02]">
                {tile.kind === 'station' && <Train className="mb-0.5 h-3 w-3 text-slate-700" />}
                {tile.kind === 'utility' && <Zap className="mb-0.5 h-3 w-3 text-amber-600" />}
                {tile.kind === 'chance' && <Sparkles className="mb-0.5 h-3.5 w-3.5 text-amber-600" />}
                {tile.kind === 'community' && <Home className="mb-0.5 h-3 w-3 text-sky-600" />}
                {tile.kind === 'go_to_jail' && <Lock className="mb-0.5 h-3.5 w-3.5 text-rose-700" />}
                <span
                  className={`font-bold tracking-tight ${
                    isCorner ? 'text-[9px] sm:text-[10px]' : 'text-[7px] sm:text-[8px]'
                  } line-clamp-2`}
                >
                  {tile.shortName || tile.name}
                </span>
                {tile.price && (
                  <span className="font-mono text-[6.5px] sm:text-[7.5px] font-extrabold text-emerald-800">
                    ₺{tile.price}
                  </span>
                )}
                {tile.taxAmount && (
                  <span className="font-mono text-[6.5px] sm:text-[7.5px] font-extrabold text-rose-700">
                    -₺{tile.taxAmount}
                  </span>
                )}
              </div>

              {/* Owner dot bar */}
              {owner && (
                <div className="h-[3px] w-full shrink-0" style={{ backgroundColor: owner.color }} />
              )}

              {/* Player Tokens on this tile */}
              {occupants.length > 0 && (
                <div className="pointer-events-none absolute inset-0 flex flex-wrap items-center justify-center gap-0.5 bg-black/5 p-0.5">
                  {occupants.map((pl) => {
                    const tok = MONOPOLY_TOKENS.find((t) => t.id === pl.token)?.emoji ?? '👑';
                    return (
                      <span
                        key={pl.id}
                        style={{ borderColor: pl.color, backgroundColor: '#ffffff' }}
                        className="flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center rounded-full border-2 text-[10px] sm:text-[12px] shadow-md transition-all"
                        title={pl.name}
                      >
                        {tok}
                      </span>
                    );
                  })}
                </div>
              )}
            </button>
          );
        })}

        {/* CENTER TABLE AREA (rows 2..10, cols 2..10) */}
        <div
          style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
          className="relative flex flex-col items-center justify-between overflow-hidden rounded-lg border-2 border-amber-500/40 bg-gradient-to-br from-[#0e3425] via-[#092117] to-[#06150f] p-3 text-center text-[#f7f3e6] shadow-inner"
        >
          {/* Decorative center logo */}
          <div className="flex w-full items-center justify-between gap-2 text-[10px] font-bold">
            <span className="rounded-md border border-amber-400/40 bg-black/35 px-2 py-0.5 font-mono text-amber-300">
              TUR {state.roundNumber}
            </span>
            <span className="font-display text-xs sm:text-sm font-black tracking-[0.2em] text-amber-300">
              SUN MONOPOLY
            </span>
            {state.rules.freeParkingPot ? (
              <span className="rounded-md border border-emerald-400/40 bg-emerald-950/60 px-2 py-0.5 font-mono text-emerald-300">
                Park: ₺{state.freeParkingPool}
              </span>
            ) : (
              <span className="w-12" />
            )}
          </div>

          {/* Bot Speech Bubbles */}
          {activeBubbles.length > 0 && (
            <div className="pointer-events-none flex flex-wrap justify-center gap-1.5 px-2">
              {activeBubbles.slice(-2).map((b) => {
                const speaker = state.players.find((p) => p.id === b.playerId);
                return (
                  <div
                    key={b.playerId + b.expiresAt}
                    className="rounded-xl border border-amber-400/50 bg-[#0d1c15]/95 px-2.5 py-1 text-[10px] text-amber-100 shadow-lg"
                  >
                    <strong style={{ color: speaker?.color ?? '#34d399' }}>
                      {speaker?.name}:
                    </strong>{' '}
                    “{b.text}”
                  </div>
                );
              })}
            </div>
          )}

          {/* Dice + Turn Controls */}
          <div className="flex flex-col items-center gap-2.5">
            <div className="flex items-center gap-3">
              <DieFace value={state.lastDice?.[0] ?? 5} rolling={diceRolling} />
              <DieFace value={state.lastDice?.[1] ?? 2} rolling={diceRolling} />
            </div>

            <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-1 text-xs font-semibold">
              Sıra:{' '}
              <span style={{ color: current?.color ?? '#34d399' }} className="font-black">
                {current?.name}
              </span>
              {current?.inJail ? ' (Hapiste 🔒)' : ''}
            </div>

            {/* Action Buttons for Local Human Player */}
            {isMyTurn && state.phase === 'await_roll' && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onRollDice}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 px-5 py-2 text-sm font-black text-slate-950 shadow-[0_6px_20px_rgba(234,179,8,0.45)] transition hover:brightness-110 active:scale-95 cursor-pointer"
                >
                  <Dices className="h-4 w-4" />
                  ZAR AT
                </button>
                {current.inJail && current.cash >= 50 && (
                  <button
                    type="button"
                    onClick={onPayJailBail}
                    className="rounded-xl border border-amber-400/60 bg-black/45 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                  >
                    ₺50 Kefalet
                  </button>
                )}
                {current.inJail && current.jailFreeCards > 0 && (
                  <button
                    type="button"
                    onClick={onUseJailCard}
                    className="rounded-xl border border-emerald-400/60 bg-emerald-950/60 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-800/60 cursor-pointer"
                  >
                    Kartla Çık
                  </button>
                )}
              </div>
            )}

            {isMyTurn && state.phase === 'await_buy' && pendingTile && (
              <div className="rounded-xl border-2 border-amber-400/70 bg-[#0b1f16]/95 p-2.5 shadow-xl space-y-2">
                <div className="text-xs font-bold text-amber-200">
                  {pendingTile.name} — ₺{pendingTile.price}
                </div>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    disabled={current.cash < (pendingTile.price ?? 0)}
                    onClick={onBuyProperty}
                    className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
                  >
                    Satın Al (₺{pendingTile.price})
                  </button>
                  <button
                    type="button"
                    onClick={onDeclineProperty}
                    className="rounded-lg border border-amber-400/60 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                  >
                    Açık Artırmaya Çıkar
                  </button>
                </div>
              </div>
            )}

            {isMyTurn && state.phase === 'in_debt' && (
              <div className="rounded-xl border-2 border-rose-500 bg-rose-950/90 p-2.5 shadow-xl space-y-2">
                <div className="text-xs font-bold text-rose-100">
                  Borç: ₺{state.debtAmount} (Nakit: ₺{current.cash})
                </div>
                <p className="text-[10px] text-rose-200">
                  Tapularına tıklayıp ev satabilir veya ipotek edebilirsin.
                </p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    disabled={current.cash < state.debtAmount}
                    onClick={onSettleDebt}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950 disabled:opacity-40 cursor-pointer"
                  >
                    Borcu Öde
                  </button>
                  <button
                    type="button"
                    onClick={onDeclareBankruptcy}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
                  >
                    İflas Et
                  </button>
                </div>
              </div>
            )}

            {isMyTurn && state.phase === 'await_end' && (
              <button
                type="button"
                onClick={onEndTurn}
                className="rounded-xl bg-emerald-500 px-5 py-2 text-sm font-black text-slate-950 shadow-lg hover:bg-emerald-400 cursor-pointer"
              >
                {state.rolledDouble ? 'TEKRAR ZAR AT' : 'TURU BİTİR'}
              </button>
            )}
          </div>

          {/* Mini Event Feed */}
          <div className="w-full max-h-24 overflow-y-auto rounded-lg border border-white/10 bg-black/40 p-2 text-left text-[10px] space-y-0.5">
            {state.logs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className={
                  log.tone === 'good'
                    ? 'text-emerald-300'
                    : log.tone === 'warn'
                      ? 'text-amber-300'
                      : log.tone === 'jail'
                        ? 'text-rose-300'
                        : log.tone === 'trade'
                          ? 'text-sky-300'
                          : 'text-slate-200'
                }
              >
                {log.text}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
