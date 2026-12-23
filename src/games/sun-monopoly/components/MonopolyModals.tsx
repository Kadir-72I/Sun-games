import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Gavel,
  Handshake,
  Home,
  ShieldAlert,
  Sparkles,
  Train,
  X,
  Zap,
} from 'lucide-react';
import {
  COLOR_GROUP_HEX,
  MONOPOLY_ASSET_PORTRAITS,
  getTokenPortrait,
} from '../constants';
import {
  canBuildHouse,
  canMortgageProperty,
  canSellHouse,
  getBoardForState,
  getPlayerById,
} from '../engine';
import type { BoardTile, MonopolyState } from '../types';

/* ============================================================================
 * 1) COLLECTIBLE PARCHMENT TITLE DEED MODAL
 * ============================================================================ */
export const PropertyDetailModal: React.FC<{
  state: MonopolyState;
  tileIndex: number;
  myPlayerId: string;
  onBuild: () => void;
  onSell: () => void;
  onMortgage: () => void;
  onUnmortgage: () => void;
  onClose: () => void;
}> = ({
  state,
  tileIndex,
  myPlayerId,
  onBuild,
  onSell,
  onMortgage,
  onUnmortgage,
  onClose,
}) => {
  const tile = getBoardForState(state)[tileIndex];
  const own = state.properties[tileIndex];
  const owner = own ? getPlayerById(state, own.ownerId) : undefined;
  const isMine = own?.ownerId === myPlayerId;
  if (!tile) return null;

  const buildCheck: { ok: boolean; reason?: string } = isMine
    ? canBuildHouse(state, myPlayerId, tileIndex)
    : { ok: false };
  const sellCheck: { ok: boolean; reason?: string } = isMine
    ? canSellHouse(state, myPlayerId, tileIndex)
    : { ok: false };
  const mortCheck: { ok: boolean; reason?: string } = isMine
    ? canMortgageProperty(state, myPlayerId, tileIndex)
    : { ok: false };
  const unmortCost = Math.round((tile.mortgage ?? Math.round((tile.price ?? 0) * 0.5)) * 1.1);
  const currentHouses = own?.houses ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="mono-parchment mono-modal-in relative w-full max-w-sm overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Embossed Property Header Banner */}
        <div
          className="relative flex items-center justify-between px-5 py-4 text-white shadow-md"
          style={{
            background: tile.group
              ? `linear-gradient(180deg, ${COLOR_GROUP_HEX[tile.group]}ee 0%, ${COLOR_GROUP_HEX[tile.group]} 100%)`
              : 'linear-gradient(180deg, #273244 0%, #151c27 100%)',
          }}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
          <div className="relative">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.22em] text-white/85">
              {tile.kind === 'station' && <Train className="h-3 w-3" />}
              {tile.kind === 'utility' && <Zap className="h-3 w-3" />}
              {tile.kind === 'station'
                ? 'İstasyon Tapusu'
                : tile.kind === 'utility'
                  ? 'Kamu Kurumu'
                  : 'Resmî Tapu Senedi'}
            </div>
            <h3 className="mono-serif mt-0.5 text-xl font-black tracking-wide drop-shadow">
              {tile.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="relative rounded-full bg-black/25 p-1.5 text-white hover:bg-black/45 cursor-pointer"
            aria-label="Kapat"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Wax Seal Stamp if Mortgaged */}
        {own?.mortgaged && (
          <div className="mono-wax-seal pointer-events-none absolute top-18 right-5 z-20 rounded-xl border-2 border-amber-200/80 bg-rose-800/95 px-3 py-1 text-[11px] font-black tracking-[0.2em] text-amber-100 shadow-lg">
            İPOTEKLİ
          </div>
        )}

        {/* Deed Body */}
        <div className="space-y-3.5 p-5 text-xs text-[#241a0f]">
          {/* Price & Owner Summary */}
          <div className="flex items-center justify-between rounded-xl border border-[#b58932]/40 bg-white/55 px-3.5 py-2.5">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5630]">
                Tapu Değeri
              </div>
              <div className="font-mono-num text-lg font-black text-[#0a5c3c]">
                {tile.price ? `₺${tile.price}` : '—'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#6e5630]">
                Mülk Sahibi
              </div>
              {owner ? (
                <div className="mt-0.5 flex items-center justify-end gap-1.5 font-extrabold">
                  <img
                    src={getTokenPortrait(owner.token)}
                    alt=""
                    className="h-5 w-5 object-contain"
                  />
                  <span style={{ color: owner.color }} className="drop-shadow-[0_1px_0_rgba(0,0,0,0.25)]">
                    {owner.name}
                  </span>
                </div>
              ) : (
                <div className="font-bold text-[#6e5630]">Banka (Satılık)</div>
              )}
            </div>
          </div>

          {/* Built Houses / Hotel Showcase Strip */}
          {tile.kind === 'property' && own && (
            <div className="flex items-center justify-between rounded-xl border border-[#b58932]/35 bg-[#efe3c4]/70 px-3.5 py-2">
              <span className="text-[11px] font-bold text-[#5a4422]">Mevcut Yapılar</span>
              <div className="flex items-center gap-1">
                {currentHouses === 0 ? (
                  <span className="text-[11px] font-semibold text-[#7a6036]">Boş Arsa</span>
                ) : currentHouses === 5 ? (
                  <span className="inline-flex items-center gap-1 font-extrabold text-rose-800">
                    <img
                      src={MONOPOLY_ASSET_PORTRAITS.hotel}
                      alt="Otel"
                      className="h-7 w-7 object-contain"
                    />
                    Büyük Otel
                  </span>
                ) : (
                  Array.from({ length: currentHouses }).map((_, i) => (
                    <img
                      key={i}
                      src={MONOPOLY_ASSET_PORTRAITS.house}
                      alt="Villa"
                      className="h-6 w-6 object-contain"
                    />
                  ))
                )}
              </div>
            </div>
          )}

          {/* Rent Schedule Table */}
          {tile.rent && (
            <div className="rounded-xl border border-[#b58932]/40 bg-white/50 p-3 space-y-1 font-mono-num text-[11px]">
              {(
                [
                  [0, 'Arsa Kirası', tile.rent[0]],
                  [1, '1 Villa Ev ile', tile.rent[1]],
                  [2, '2 Villa Ev ile', tile.rent[2]],
                  [3, '3 Villa Ev ile', tile.rent[3]],
                  [4, '4 Villa Ev ile', tile.rent[4]],
                  [5, 'Büyük Otel ile', tile.rent[5]],
                ] as [number, string, number][]
              ).map(([tier, label, val]) => {
                const isActiveTier = Boolean(own && !own.mortgaged && currentHouses === tier);
                return (
                  <div
                    key={tier}
                    className={`flex items-center justify-between rounded-md px-2 py-0.5 ${
                      isActiveTier
                        ? 'bg-[#b58932]/25 font-black text-[#181006] ring-1 ring-[#b58932]/60'
                        : tier === 5
                          ? 'font-extrabold text-rose-800'
                          : 'text-[#3a2a14]'
                    }`}
                  >
                    <span>{label}</span>
                    <span>₺{val}</span>
                  </div>
                );
              })}
              <div className="mt-1.5 flex justify-between border-t border-[#b58932]/35 pt-1.5 text-[11px] font-bold text-[#6e501b]">
                <span>Her Bina Maliyeti</span>
                <span>₺{tile.houseCost}</span>
              </div>
            </div>
          )}

          {tile.kind === 'station' && (
            <div className="rounded-xl border border-[#b58932]/40 bg-white/50 p-3 text-[11px] font-mono-num space-y-1">
              <div className="flex justify-between"><span>1 İstasyon</span><span className="font-bold">₺25</span></div>
              <div className="flex justify-between"><span>2 İstasyon</span><span className="font-bold">₺50</span></div>
              <div className="flex justify-between"><span>3 İstasyon</span><span className="font-bold">₺100</span></div>
              <div className="flex justify-between font-black text-[#0a5c3c]"><span>4 İstasyon</span><span>₺200</span></div>
            </div>
          )}

          {tile.kind === 'utility' && (
            <div className="rounded-xl border border-[#b58932]/40 bg-white/50 p-3 text-[11px] space-y-1 text-[#3a2a14]">
              <div className="flex justify-between"><span>1 Kurum Sahibi</span><span className="font-bold">Zar × ₺4</span></div>
              <div className="flex justify-between font-black text-[#0a5c3c]"><span>2 Kurum Sahibi</span><span>Zar × ₺10</span></div>
            </div>
          )}

          {/* Owner Actions */}
          {isMine && tile.price && (
            <div className="space-y-2 border-t border-[#b58932]/35 pt-3">
              {tile.kind === 'property' && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!buildCheck.ok}
                    title={buildCheck.reason}
                    onClick={onBuild}
                    className="mono-emerald-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black disabled:opacity-35 cursor-pointer"
                  >
                    <Home className="h-3.5 w-3.5" />
                    {currentHouses === 4 ? 'Otel Dik' : 'Villa Dik'}
                  </button>
                  <button
                    type="button"
                    disabled={!sellCheck.ok}
                    title={sellCheck.reason}
                    onClick={onSell}
                    className="rounded-xl border border-[#8c641c] bg-[#e5d2a4] px-3 py-2 text-xs font-extrabold text-[#332208] hover:bg-[#dbc287] disabled:opacity-35 cursor-pointer"
                  >
                    Bina Sat
                  </button>
                </div>
              )}
              {!own.mortgaged ? (
                <button
                  type="button"
                  disabled={!mortCheck.ok}
                  title={mortCheck.reason}
                  onClick={onMortgage}
                  className="w-full rounded-xl border border-rose-700/50 bg-rose-700/12 py-2 text-xs font-extrabold text-rose-900 hover:bg-rose-700/20 disabled:opacity-35 cursor-pointer"
                >
                  İpotek Et (+₺{tile.mortgage ?? Math.round((tile.price ?? 0) * 0.5)})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onUnmortgage}
                  className="w-full rounded-xl bg-sky-600 py-2 text-xs font-black text-white hover:bg-sky-500 cursor-pointer"
                >
                  İpotek Kaldır (-₺{unmortCost})
                </button>
              )}
              {!buildCheck.ok && buildCheck.reason && tile.kind === 'property' && (
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#7a5a26]">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  <span>{buildCheck.reason}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2) ROYAL AUCTION HOUSE MODAL
 * ============================================================================ */
export const AuctionModal: React.FC<{
  state: MonopolyState;
  myPlayerId: string;
  onBid: (amount: number) => void;
  onPass: () => void;
}> = ({ state, myPlayerId, onBid, onPass }) => {
  const auc = state.auction;
  if (!auc) return null;
  const tile = getBoardForState(state)[auc.tileIndex];
  const leader = auc.highestBidderId ? getPlayerById(state, auc.highestBidderId) : null;
  const currentBidder = getPlayerById(state, auc.currentBidderId);
  const myTurn = auc.currentBidderId === myPlayerId;
  const myPlayer = getPlayerById(state, myPlayerId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-sm">
      <div className="mono-mahogany mono-modal-in w-full max-w-md overflow-hidden rounded-2xl text-amber-50">
        {/* Top Color Ribbon */}
        <div
          className="h-2 w-full"
          style={{
            backgroundColor: tile.group ? COLOR_GROUP_HEX[tile.group] : '#eab308',
          }}
        />
        <div className="p-6 text-center space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/45 bg-amber-500/15 px-4 py-1 text-[11px] font-black tracking-[0.2em] text-amber-300 uppercase">
            <Gavel className="h-3.5 w-3.5" /> Kraliyet Müzayedesi
          </div>

          <div>
            <h3 className="mono-serif text-2xl font-black text-amber-100">{tile.name}</h3>
            <div className="mt-0.5 text-xs text-amber-200/70">
              Liste Değeri: <span className="font-mono-num font-bold text-amber-300">₺{tile.price}</span>
            </div>
          </div>

          {/* Current Highest Bid Pedestal */}
          <div className="rounded-2xl border border-amber-400/35 bg-black/45 p-4 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300/75">
              En Yüksek Teklif
            </div>
            <div className="font-mono-num text-4xl font-black bg-gradient-to-b from-amber-200 to-amber-500 bg-clip-text text-transparent">
              ₺{auc.highestBid}
            </div>
            {leader ? (
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-bold">
                <img
                  src={getTokenPortrait(leader.token)}
                  alt=""
                  className="h-5 w-5 object-contain"
                />
                <span style={{ color: leader.color }}>{leader.name}</span>
              </div>
            ) : (
              <div className="text-xs text-slate-400">Açılış teklifi bekleniyor</div>
            )}
          </div>

          {/* Active Bidder Status */}
          <div className="flex items-center justify-center gap-2 text-xs text-amber-100/85">
            {currentBidder && (
              <img
                src={getTokenPortrait(currentBidder.token)}
                alt=""
                className="h-5 w-5 object-contain"
              />
            )}
            <span>Sıradaki Teklifçi:</span>
            <strong style={{ color: currentBidder?.color }} className="font-black">
              {currentBidder?.name}
            </strong>
          </div>

          {myTurn && myPlayer ? (
            <div className="space-y-2.5 pt-1">
              <div className="grid grid-cols-4 gap-2">
                {[10, 50, 100, 250].map((inc) => {
                  const amt = auc.highestBid + inc;
                  return (
                    <button
                      key={inc}
                      type="button"
                      disabled={myPlayer.cash < amt}
                      onClick={() => onBid(amt)}
                      className="mono-gold-btn rounded-xl py-2.5 text-xs font-black disabled:opacity-30 cursor-pointer"
                    >
                      <div>+₺{inc}</div>
                      <div className="font-mono-num text-[9px] opacity-80">₺{amt}</div>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={onPass}
                className="w-full rounded-xl border border-rose-400/50 bg-rose-950/50 py-2.5 text-xs font-extrabold text-rose-200 hover:bg-rose-900/60 cursor-pointer"
              >
                Müzayededen Çekil (Pas)
              </button>
            </div>
          ) : (
            <div className="py-2 text-xs font-semibold text-amber-300/75 animate-pulse">
              Rakip teklifini değerlendiriyor...
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3) EXECUTIVE VELVET SPLIT-TABLE TRADE MODAL
 * ============================================================================ */
export const TradeModal: React.FC<{
  state: MonopolyState;
  myPlayerId: string;
  onPropose: (offer: {
    toId: string;
    giveTiles: number[];
    giveCash: number;
    giveJailCards: number;
    wantTiles: number[];
    wantCash: number;
    wantJailCards: number;
  }) => void;
  onAccept: () => void;
  onReject: () => void;
  onClose: () => void;
}> = ({ state, myPlayerId, onPropose, onAccept, onReject, onClose }) => {
  const board = getBoardForState(state);
  const myPlayer = getPlayerById(state, myPlayerId);
  const others = state.players.filter((p) => !p.bankrupt && p.id !== myPlayerId);
  const [targetId, setTargetId] = useState(others[0]?.id ?? '');
  const [giveTiles, setGiveTiles] = useState<number[]>([]);
  const [wantTiles, setWantTiles] = useState<number[]>([]);
  const [giveCash, setGiveCash] = useState(0);
  const [wantCash, setWantCash] = useState(0);

  if (state.trade) {
    const tr = state.trade;
    const fromP = getPlayerById(state, tr.fromId);
    const toP = getPlayerById(state, tr.toId);
    const isRecipient = tr.toId === myPlayerId;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-sm">
        <div className="mono-mahogany mono-modal-in w-full max-w-lg rounded-2xl p-5 text-amber-50 space-y-4">
          <div className="flex items-center justify-center gap-2 text-sm font-black tracking-widest text-amber-300 uppercase">
            <Handshake className="h-5 w-5" /> Takas Anlaşması
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-amber-400/30 bg-emerald-950/45 p-3.5 space-y-2">
              <div className="flex items-center gap-2 font-black text-amber-300">
                {fromP && (
                  <img src={getTokenPortrait(fromP.token)} alt="" className="h-6 w-6 object-contain" />
                )}
                <span>{fromP?.name} Veriyor</span>
              </div>
              <div className="font-mono-num text-base font-black text-emerald-300">₺{tr.giveCash}</div>
              <div className="space-y-1">
                {tr.giveTiles.map((i) => (
                  <div key={i} className="flex items-center gap-1.5 rounded bg-black/35 px-2 py-1">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor: board[i]?.group
                          ? COLOR_GROUP_HEX[board[i].group!]
                          : '#94a3b8',
                      }}
                    />
                    <span>{board[i]?.name}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/45 p-3.5 space-y-2">
              <div className="flex items-center gap-2 font-black text-emerald-300">
                {toP && (
                  <img src={getTokenPortrait(toP.token)} alt="" className="h-6 w-6 object-contain" />
                )}
                <span>{toP?.name} Veriyor</span>
              </div>
              <div className="font-mono-num text-base font-black text-emerald-300">₺{tr.wantCash}</div>
              <div className="space-y-1">
                {tr.wantTiles.map((i) => (
                  <div key={i} className="flex items-center gap-1.5 rounded bg-black/35 px-2 py-1">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor: board[i]?.group
                          ? COLOR_GROUP_HEX[board[i].group!]
                          : '#94a3b8',
                      }}
                    />
                    <span>{board[i]?.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {isRecipient ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onAccept}
                className="mono-emerald-btn rounded-xl py-2.5 text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Anlaşmayı İmzala
              </button>
              <button
                type="button"
                onClick={onReject}
                className="rounded-xl border border-rose-400/50 bg-rose-950/60 py-2.5 text-xs font-extrabold text-rose-200 hover:bg-rose-900/70 cursor-pointer"
              >
                Reddet
              </button>
            </div>
          ) : (
            <div className="text-center text-xs text-amber-200/75 animate-pulse">
              Karşı taraftan imza bekleniyor...
            </div>
          )}
        </div>
      </div>
    );
  }

  const targetPlayer = getPlayerById(state, targetId);
  const myTiles: BoardTile[] = Object.entries(state.properties)
    .filter(([, own]) => own.ownerId === myPlayerId && own.houses === 0)
    .map(([idx]) => board[Number(idx)])
    .filter(Boolean);

  const theirTiles: BoardTile[] = Object.entries(state.properties)
    .filter(([, own]) => own.ownerId === targetId && own.houses === 0)
    .map(([idx]) => board[Number(idx)])
    .filter(Boolean);

  const toggle = (list: number[], setList: (v: number[]) => void, idx: number) => {
    setList(list.includes(idx) ? list.filter((x) => x !== idx) : [...list, idx]);
  };

  const giveTotal =
    giveCash + giveTiles.reduce((acc, idx) => acc + (board[idx]?.price ?? 0), 0);
  const wantTotal =
    wantCash + wantTiles.reduce((acc, idx) => acc + (board[idx]?.price ?? 0), 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="mono-mahogany mono-modal-in w-full max-w-xl rounded-2xl p-5 text-amber-50 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-amber-400/25 pb-3">
          <div className="flex items-center gap-2">
            <Handshake className="h-5 w-5 text-amber-400" />
            <span className="mono-serif text-base font-black tracking-wider text-amber-200">
              TAKAS MASASI
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-amber-200/75 hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Partner Pills */}
        <div className="flex flex-wrap gap-2">
          {others.map((o) => {
            const active = o.id === targetId;
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => {
                  setTargetId(o.id);
                  setWantTiles([]);
                }}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                    : 'border-white/10 bg-black/35 text-slate-300 hover:border-amber-400/40'
                }`}
              >
                <img src={getTokenPortrait(o.token)} alt="" className="h-5 w-5 object-contain" />
                <span>{o.name}</span>
                <span className="font-mono-num text-[10px] text-emerald-300">₺{o.cash}</span>
              </button>
            );
          })}
        </div>

        {/* Split Velvet Trade Columns */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          {/* My Side */}
          <div className="rounded-xl border border-amber-400/30 bg-emerald-950/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-black text-amber-300">
                {myPlayer && (
                  <img
                    src={getTokenPortrait(myPlayer.token)}
                    alt=""
                    className="h-5 w-5 object-contain"
                  />
                )}
                Senin Teklifin
              </span>
              <span className="font-mono-num text-[10px] text-amber-200/80">
                Değer: ₺{giveTotal}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={myPlayer?.cash ?? 99999}
                value={giveCash}
                onChange={(e) => setGiveCash(Math.max(0, Number(e.target.value)))}
                placeholder="Nakit ₺"
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/55 px-2.5 py-1.5 font-mono-num text-xs font-bold text-amber-200 outline-none focus:border-amber-400"
              />
              {[50, 100].map((inc) => (
                <button
                  key={inc}
                  type="button"
                  onClick={() =>
                    setGiveCash((c) => Math.min(myPlayer?.cash ?? c + inc, c + inc))
                  }
                  className="rounded-lg border border-amber-400/35 bg-black/45 px-2 py-1.5 font-mono-num text-[10px] font-bold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                >
                  +{inc}
                </button>
              ))}
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
              {myTiles.length === 0 ? (
                <div className="py-3 text-center text-[11px] text-slate-400">
                  Takaslık boş tapun yok
                </div>
              ) : (
                myTiles.map((t) => {
                  const sel = giveTiles.includes(t.index);
                  return (
                    <button
                      key={t.index}
                      type="button"
                      onClick={() => toggle(giveTiles, setGiveTiles, t.index)}
                      className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition cursor-pointer ${
                        sel
                          ? 'border-amber-300 bg-amber-400/25 font-bold text-amber-100'
                          : 'border-white/10 bg-black/35 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: t.group ? COLOR_GROUP_HEX[t.group] : '#94a3b8',
                          }}
                        />
                        {t.name}
                      </span>
                      <span className="font-mono-num text-[10px] opacity-75">₺{t.price}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Target Side */}
          <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-black text-emerald-300">
                {targetPlayer && (
                  <img
                    src={getTokenPortrait(targetPlayer.token)}
                    alt=""
                    className="h-5 w-5 object-contain"
                  />
                )}
                İstediğin
              </span>
              <span className="font-mono-num text-[10px] text-emerald-200/80">
                Değer: ₺{wantTotal}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={targetPlayer?.cash ?? 99999}
                value={wantCash}
                onChange={(e) => setWantCash(Math.max(0, Number(e.target.value)))}
                placeholder="Nakit ₺"
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/55 px-2.5 py-1.5 font-mono-num text-xs font-bold text-emerald-200 outline-none focus:border-emerald-400"
              />
              {[50, 100].map((inc) => (
                <button
                  key={inc}
                  type="button"
                  onClick={() =>
                    setWantCash((c) => Math.min(targetPlayer?.cash ?? c + inc, c + inc))
                  }
                  className="rounded-lg border border-emerald-400/35 bg-black/45 px-2 py-1.5 font-mono-num text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                >
                  +{inc}
                </button>
              ))}
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
              {theirTiles.length === 0 ? (
                <div className="py-3 text-center text-[11px] text-slate-400">
                  Karşı tarafın boş tapusu yok
                </div>
              ) : (
                theirTiles.map((t) => {
                  const sel = wantTiles.includes(t.index);
                  return (
                    <button
                      key={t.index}
                      type="button"
                      onClick={() => toggle(wantTiles, setWantTiles, t.index)}
                      className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition cursor-pointer ${
                        sel
                          ? 'border-emerald-300 bg-emerald-400/25 font-bold text-emerald-100'
                          : 'border-white/10 bg-black/35 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: t.group ? COLOR_GROUP_HEX[t.group] : '#94a3b8',
                          }}
                        />
                        {t.name}
                      </span>
                      <span className="font-mono-num text-[10px] opacity-75">₺{t.price}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={!targetId || (giveCash === 0 && wantCash === 0 && giveTiles.length === 0 && wantTiles.length === 0)}
          onClick={() => {
            onPropose({
              toId: targetId,
              giveTiles,
              giveCash,
              giveJailCards: 0,
              wantTiles,
              wantCash,
              wantJailCards: 0,
            });
            onClose();
          }}
          className="mono-gold-btn flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-black tracking-[0.16em] uppercase disabled:opacity-35 cursor-pointer"
        >
          <ArrowLeftRight className="h-4 w-4" />
          Teklifi Masaya Sun
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4) 3D-FLIPPING COLLECTIBLE CHANCE / COMMUNITY FOIL CARD OVERLAY
 * ============================================================================ */
export const CardOverlay: React.FC<{
  state: MonopolyState;
  onDismiss: () => void;
}> = ({ state, onDismiss }) => {
  if (!state.drawnCard) return null;
  const { card, playerName } = state.drawnCard;
  const isChance = card.deck === 'chance';
  const drawer = state.players.find((p) => p.name === playerName);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4 backdrop-blur-sm"
      onClick={onDismiss}
    >
      <div
        className={`mono-card-flip-in relative w-full max-w-sm overflow-hidden rounded-2xl border-2 p-6 text-center shadow-[0_28px_70px_rgba(0,0,0,0.85)] ${
          isChance
            ? 'border-amber-300 bg-gradient-to-b from-[#4c3106] via-[#261804] to-[#130c02] text-amber-50'
            : 'border-sky-300 bg-gradient-to-b from-[#0b3552] via-[#061d2f] to-[#030e18] text-sky-50'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Art Deco Inner Gilded Frame */}
        <div
          className={`pointer-events-none absolute inset-2.5 rounded-xl border ${
            isChance ? 'border-amber-300/35' : 'border-sky-300/35'
          }`}
        />

        <div className="relative space-y-3.5 py-1">
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1 text-[10px] font-black uppercase tracking-[0.24em] ${
              isChance
                ? 'border-amber-300/60 bg-amber-400/20 text-amber-200'
                : 'border-sky-300/60 bg-sky-400/20 text-sky-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isChance ? 'Şans Kartı' : 'Kamu Fonu'}
          </div>

          <div className="flex items-center justify-center gap-2 text-xs opacity-85">
            {drawer && (
              <img
                src={getTokenPortrait(drawer.token)}
                alt=""
                className="h-6 w-6 object-contain mono-portrait-drop"
              />
            )}
            <span className="font-bold">{playerName} çekti</span>
          </div>

          <h3 className="mono-serif text-xl font-black tracking-wide">{card.title}</h3>
          <p className="mx-auto max-w-xs text-xs leading-relaxed opacity-95">{card.text}</p>

          <button
            type="button"
            onClick={onDismiss}
            className={`mt-2 inline-flex items-center gap-2 rounded-xl px-7 py-2.5 text-xs font-black tracking-widest uppercase cursor-pointer ${
              isChance
                ? 'mono-gold-btn'
                : 'bg-gradient-to-b from-sky-300 to-sky-500 text-slate-950 shadow-lg hover:brightness-110'
            }`}
          >
            Tamam
            <kbd className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[9px]">SPACE</kbd>
          </button>
        </div>
      </div>
    </div>
  );
};
