import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  ChevronDown,
  ChevronUp,
  Crown,
  Eye,
  Handshake,
  Home,
  Keyboard,
  Lock,
  LogOut,
  Save,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { MpPingBadge } from '../../../components/MpRoomTools';
import type { CameraPreset, GraphicsQuality } from '../board3d/MonopolyBoard3D';
import {
  COLOR_GROUP_HEX,
  COLOR_GROUP_LABEL,
  MONOPOLY_ASSET_PORTRAITS,
  getTokenPortrait,
} from '../constants';
import {
  canBuildHouse,
  canMortgageProperty,
  canSellHouse,
  getBoardForState,
  getCurrentPlayer,
  getPlayerNetWorth,
  ownsFullColorGroup,
} from '../engine';
import type { BoardTile, ColorGroupId, MonopolyState } from '../types';

export interface CashDeltaEvent {
  id: number;
  playerId: string;
  delta: number;
}

interface MonopolyHudOverlayProps {
  state: MonopolyState;
  myPlayerId: string;
  isSpectator: boolean;
  isMpMatch: boolean;
  mpConnected: boolean;
  mpPingMs: number | null;
  hoveredTileIdx: number | null;
  quality: GraphicsQuality;
  camPreset: CameraPreset;
  cashDeltas: CashDeltaEvent[];
  portfolioOpen: boolean;
  saveFeedback: boolean;
  onSelectCamera: (preset: CameraPreset) => void;
  onChangeQuality: (q: GraphicsQuality) => void;
  onTogglePortfolio: (open?: boolean) => void;
  onOpenTrade: () => void;
  onSaveMatch: () => void;
  onExitToLobby: () => void;
  onInspectTile: (tileIndex: number) => void;
  onBuildHouse: (tileIndex: number) => void;
  onSellHouse: (tileIndex: number) => void;
  onMortgage: (tileIndex: number) => void;
  onUnmortgage: (tileIndex: number) => void;
  onRollDice: () => void;
  onBuyProperty: () => void;
  onDeclineProperty: () => void;
  onEndTurn: () => void;
  onPayJailBail: () => void;
  onUseJailCard: () => void;
  onSettleDebt: () => void;
  onDeclareBankruptcy: () => void;
}

const GROUP_ORDER: ColorGroupId[] = [
  'brown',
  'lightblue',
  'pink',
  'orange',
  'red',
  'yellow',
  'green',
  'darkblue',
];

export const MonopolyHudOverlay: React.FC<MonopolyHudOverlayProps> = ({
  state,
  myPlayerId,
  isSpectator,
  isMpMatch,
  mpConnected,
  mpPingMs,
  hoveredTileIdx,
  quality,
  camPreset,
  cashDeltas,
  portfolioOpen,
  saveFeedback,
  onSelectCamera,
  onChangeQuality,
  onTogglePortfolio,
  onOpenTrade,
  onSaveMatch,
  onExitToLobby,
  onInspectTile,
  onBuildHouse,
  onSellHouse,
  onMortgage,
  onUnmortgage,
  onRollDice,
  onBuyProperty,
  onDeclineProperty,
  onEndTurn,
  onPayJailBail,
  onUseJailCard,
  onSettleDebt,
  onDeclareBankruptcy,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(true);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [settingsOpen]);

  const board = getBoardForState(state);
  const current = getCurrentPlayer(state);
  const isMyTurn = !isSpectator && current?.id === myPlayerId && !current.isBot;
  const now = Date.now();
  const activeBubbles = state.bubbles.filter((b) => b.expiresAt > now);
  const pendingTile: BoardTile | null =
    state.pendingBuyTile !== null ? (board[state.pendingBuyTile] ?? null) : null;
  const hoveredTile: BoardTile | null =
    hoveredTileIdx !== null ? (board[hoveredTileIdx] ?? null) : null;

  const myOwnedTiles = Object.entries(state.properties)
    .filter(([, own]) => own.ownerId === myPlayerId)
    .map(([idx]) => board[Number(idx)])
    .filter(Boolean);

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-3.5 text-[#f8f2e2]">
      {/* TOP HUD ROW: Status Ribbon + Compact Right Controls */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        {/* Top-Left Brand + Turn + Board Pill */}
        <div className="pointer-events-auto mono-glass-soft flex flex-wrap items-center gap-2 rounded-2xl px-3.5 py-2">
          <span className="mono-serif text-xs font-black tracking-[0.14em] text-amber-300">
            {state.rules.boardId === 'world' ? 'DÜNYA METROPÖLLERİ' : 'TÜRKİYE TURU'}
          </span>
          <span className="h-3.5 w-px bg-amber-400/30" />
          <span className="font-mono-num text-[11px] font-extrabold text-amber-100">
            TUR {state.roundNumber}
          </span>
          {state.rules.freeParkingPot && (
            <>
              <span className="h-3.5 w-px bg-amber-400/30" />
              <span className="font-mono-num text-[11px] font-bold text-emerald-300">
                Park: ₺{state.freeParkingPool}
              </span>
            </>
          )}
          {state.lastDice && (
            <>
              <span className="h-3.5 w-px bg-amber-400/30" />
              <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] font-black text-amber-200">
                <img
                  src={MONOPOLY_ASSET_PORTRAITS.die}
                  alt=""
                  className="h-4 w-4 object-contain"
                />
                {state.lastDice[0]} + {state.lastDice[1]} ={' '}
                {state.lastDice[0] + state.lastDice[1]}
              </span>
            </>
          )}
          {isMpMatch && <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />}
        </div>

        {/* Top-Right Compact Controls: Camera + Portfolio + Trade + Gear Settings */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {/* Camera Presets */}
          <div className="mono-glass-soft flex items-center rounded-xl p-1 text-[11px] font-bold">
            <Camera className="mx-1.5 h-3.5 w-3.5 text-amber-300/90" />
            {(
              [
                ['overview', 'Genel', '1'],
                ['follow', 'Takip', '2'],
                ['top', 'Üstten', '3'],
              ] as [CameraPreset, string, string][]
            ).map(([id, label, keyHint]) => (
              <button
                key={id}
                type="button"
                onClick={() => onSelectCamera(id)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition cursor-pointer ${
                  camPreset === id
                    ? 'mono-gold-btn font-black'
                    : 'text-amber-100/80 hover:bg-white/10 hover:text-white'
                }`}
                title={`${label} Kamera (${keyHint})`}
              >
                <span>{label}</span>
                <span className="hidden xl:inline text-[9px] opacity-65">[{keyHint}]</span>
              </button>
            ))}
          </div>

          {/* My Properties & Build Drawer Toggle */}
          {!isSpectator && (
            <button
              type="button"
              onClick={() => onTogglePortfolio()}
              className={`mono-glass-soft inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-extrabold transition cursor-pointer ${
                portfolioOpen
                  ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                  : 'text-amber-100 hover:border-amber-400/60'
              }`}
              title="Tapularım ve Hızlı İnşaat"
            >
              <Building2 className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">Tapularım</span>
              <span className="rounded-md bg-amber-400/20 px-1.5 py-0.5 font-mono-num text-[10px] font-black text-amber-300">
                {myOwnedTiles.length}
              </span>
            </button>
          )}

          {/* Trade Button */}
          {!isSpectator && (
            <button
              type="button"
              onClick={onOpenTrade}
              className="mono-glass-soft inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-extrabold text-sky-200 hover:border-sky-400/60 transition cursor-pointer"
              title="Oyuncularla Takas"
            >
              <Handshake className="h-3.5 w-3.5 text-sky-400" />
              <span className="hidden sm:inline">Takas</span>
            </button>
          )}

          {/* Compact Settings Gear Popover */}
          <div ref={settingsRef} className="relative">
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              className={`mono-glass-soft flex h-9 w-9 items-center justify-center rounded-xl transition cursor-pointer ${
                settingsOpen
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'text-amber-200/90 hover:border-amber-400/60'
              }`}
              title="Ayarlar, Grafik & Menü"
              aria-label="Ayarlar Menüsü"
            >
              <Settings className="h-4 w-4" />
            </button>

            {settingsOpen && (
              <div className="mono-glass mono-modal-in absolute right-0 mt-2 w-60 rounded-2xl p-3.5 space-y-3 z-40">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300/90">
                    3D Grafik Kalitesi
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/45 p-1">
                    {(
                      [
                        ['low', 'Düşük'],
                        ['medium', 'Orta'],
                        ['high', 'Yüksek'],
                      ] as [GraphicsQuality, string][]
                    ).map(([q, lbl]) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onChangeQuality(q)}
                        className={`rounded-lg py-1.5 text-[10px] font-extrabold transition cursor-pointer ${
                          quality === q
                            ? 'mono-emerald-btn'
                            : 'text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="h-px bg-amber-400/20" />

                <div className="space-y-1.5">
                  {!isMpMatch && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveMatch();
                        setSettingsOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/22 cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {saveFeedback ? 'Kaydedildi ✓' : 'Maçı Kaydet'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      onExitToLobby();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/12 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/22 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Lobiye Dön
                  </button>
                </div>

                <div className="h-px bg-amber-400/20" />

                <div className="space-y-1 text-[10px] text-slate-300/90">
                  <div className="flex items-center gap-1.5 font-bold text-amber-300/80">
                    <Keyboard className="h-3 w-3" /> Kısayollar
                  </div>
                  <div className="flex justify-between">
                    <span>Zar At / Tur Bitir</span>
                    <kbd className="rounded bg-white/10 px-1.5 font-mono text-[9px]">SPACE</kbd>
                  </div>
                  <div className="flex justify-between">
                    <span>Kamera Açıları</span>
                    <kbd className="rounded bg-white/10 px-1.5 font-mono text-[9px]">1 • 2 • 3</kbd>
                  </div>
                  <div className="flex justify-between">
                    <span>Pencereleri Kapat</span>
                    <kbd className="rounded bg-white/10 px-1.5 font-mono text-[9px]">ESC</kbd>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* HOVERED TILE FLOATING TOOLTIP */}
      {hoveredTile && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-20 -translate-x-1/2">
          <div className="mono-glass-soft inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold text-amber-100">
            {hoveredTile.group && (
              <span
                className="h-2.5 w-2.5 rounded-full border border-white/50"
                style={{ backgroundColor: COLOR_GROUP_HEX[hoveredTile.group] }}
              />
            )}
            <Eye className="h-3.5 w-3.5 text-amber-400" />
            <span>{hoveredTile.name}</span>
            {hoveredTile.price && (
              <span className="font-mono-num text-emerald-300">₺{hoveredTile.price}</span>
            )}
            <span className="text-[10px] text-amber-200/60">• Tıkla</span>
          </div>
        </div>
      )}

      {/* BOT SPEECH BUBBLES (with Real 3D Blender Portraits!) */}
      {activeBubbles.length > 0 && (
        <div className="pointer-events-none absolute top-26 left-1/2 z-20 -translate-x-1/2 flex flex-wrap justify-center gap-2 max-w-xl px-3">
          {activeBubbles.slice(-2).map((b) => {
            const speaker = state.players.find((p) => p.id === b.playerId);
            return (
              <div
                key={b.playerId + b.expiresAt}
                className="mono-glass flex items-center gap-2.5 rounded-2xl px-3.5 py-2 text-xs text-amber-50"
              >
                {speaker && (
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 bg-black/60 p-0.5"
                    style={{ borderColor: speaker.color }}
                  >
                    <img
                      src={getTokenPortrait(speaker.token)}
                      alt=""
                      className="h-full w-full object-contain"
                    />
                  </span>
                )}
                <div>
                  <strong style={{ color: speaker?.color ?? '#34d399' }} className="font-black">
                    {speaker?.name}:
                  </strong>{' '}
                  <span className="text-amber-100/95">“{b.text}”</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* LEFT FLOATING PLAYER MEDALLIONS (Transparent Glass, Full 3D Visibility) */}
      <div className="pointer-events-none absolute left-2.5 sm:left-3.5 top-16 bottom-36 z-20 flex flex-col justify-center gap-2 w-48 sm:w-52">
        {state.players.map((p, idx) => {
          const isTurn = idx === state.turnIndex;
          const net = getPlayerNetWorth(state, p.id);
          const ownedTiles = Object.entries(state.properties)
            .filter(([, o]) => o.ownerId === p.id)
            .map(([ti]) => board[Number(ti)])
            .filter(Boolean);
          const playerDeltas = cashDeltas.filter((d) => d.playerId === p.id);

          return (
            <div
              key={p.id}
              className={`pointer-events-auto mono-glass-soft relative rounded-2xl px-2.5 py-2 transition-all duration-300 ${
                isTurn ? 'mono-turn-card translate-x-1.5' : ''
              } ${p.bankrupt ? 'opacity-40 grayscale' : ''}`}
            >
              {/* Floating Animated Cash Delta Popups */}
              {playerDeltas.map((d) => (
                <span
                  key={d.id}
                  className={`mono-cash-delta pointer-events-none absolute -top-2.5 right-2 z-30 rounded-full px-2 py-0.5 font-mono-num text-[11px] font-black shadow-lg ${
                    d.delta > 0
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-rose-500 text-white'
                  }`}
                >
                  {d.delta > 0 ? `+₺${d.delta}` : `-₺${Math.abs(d.delta)}`}
                </span>
              ))}

              <div className="flex items-center gap-2.5">
                {/* Real Blender 3D Token Medallion */}
                <div
                  className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 bg-gradient-to-b from-black/55 to-black/80 p-1 shadow-inner"
                  style={{
                    borderColor: p.color,
                    boxShadow: isTurn ? `0 0 14px ${p.color}66` : undefined,
                  }}
                >
                  <img
                    src={getTokenPortrait(p.token)}
                    alt={p.name}
                    className="h-full w-full object-contain mono-portrait-drop"
                  />
                  {isTurn && (
                    <span className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow">
                      <Crown className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>

                {/* Name + Cash + Net Worth */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-black text-amber-50">{p.name}</span>
                    {p.inJail && !p.bankrupt && (
                      <Lock className="h-3 w-3 shrink-0 text-rose-400" />
                    )}
                    {p.bankrupt && (
                      <span className="text-[9px] font-black text-rose-400">İFLAS</span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-baseline justify-between font-mono-num">
                    <span className="text-sm font-black text-emerald-300">₺{p.cash}</span>
                    <span className="text-[10px] text-amber-200/60">S:₺{net}</span>
                  </div>
                  {ownedTiles.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-[3px]">
                      {ownedTiles.map((t) => (
                        <button
                          key={t.index}
                          type="button"
                          onClick={() => onInspectTile(t.index)}
                          title={`${t.name} (Detay için tıkla)`}
                          className="h-2.5 w-2.5 rounded-[3px] border border-white/40 transition hover:scale-125 cursor-pointer"
                          style={{
                            backgroundColor: t.group ? COLOR_GROUP_HEX[t.group] : '#cbd5e1',
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* RIGHT SLIDE-OUT "TAPULARIM & İNŞAAT" PORTFOLIO DRAWER */}
      {portfolioOpen && !isSpectator && (
        <aside className="pointer-events-auto mono-glass mono-drawer-in absolute top-16 right-3 bottom-24 z-30 flex w-80 max-w-[90vw] flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-amber-400/25 px-4 py-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-amber-400" />
              <span className="mono-serif text-xs font-black tracking-widest text-amber-200 uppercase">
                Tapularım & İnşaat
              </span>
            </div>
            <button
              type="button"
              onClick={() => onTogglePortfolio(false)}
              className="rounded-lg p-1 text-amber-200/75 hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label="Kapat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {myOwnedTiles.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-black/35 p-6 text-center text-xs text-slate-400">
                Henüz tapun yok. 3D tahtada boş arsaların üzerine gelip satın alarak emlak imparatorluğunu kur!
              </div>
            ) : (
              <>
                {GROUP_ORDER.map((grp) => {
                  const groupTiles = myOwnedTiles.filter((t) => t.group === grp);
                  if (groupTiles.length === 0) return null;
                  const fullSet = ownsFullColorGroup(state, myPlayerId, grp);
                  return (
                    <div
                      key={grp}
                      className="rounded-xl border border-white/10 bg-black/35 overflow-hidden"
                    >
                      <div
                        className="flex items-center justify-between px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-white"
                        style={{ backgroundColor: COLOR_GROUP_HEX[grp] }}
                      >
                        <span>{COLOR_GROUP_LABEL[grp]}</span>
                        {fullSet && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-black/40 px-2 py-0.5 text-amber-200">
                            <Crown className="h-2.5 w-2.5" /> TAM SET
                          </span>
                        )}
                      </div>
                      <div className="divide-y divide-white/10">
                        {groupTiles.map((tile) => {
                          const own = state.properties[tile.index];
                          const build = canBuildHouse(state, myPlayerId, tile.index);
                          const sell = canSellHouse(state, myPlayerId, tile.index);
                          const mort = canMortgageProperty(state, myPlayerId, tile.index);
                          return (
                            <div key={tile.index} className="p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => onInspectTile(tile.index)}
                                  className="text-left text-xs font-extrabold text-amber-50 hover:text-amber-300 cursor-pointer"
                                >
                                  {tile.name}
                                  {own?.mortgaged && (
                                    <span className="ml-1.5 rounded bg-rose-600/80 px-1.5 py-0.5 text-[9px] font-black text-white">
                                      İPOTEK
                                    </span>
                                  )}
                                </button>
                                <div className="flex items-center gap-0.5">
                                  {own?.houses === 5 ? (
                                    <img
                                      src={MONOPOLY_ASSET_PORTRAITS.hotel}
                                      alt="Otel"
                                      title="Büyük Otel"
                                      className="h-6 w-6 object-contain"
                                    />
                                  ) : (
                                    Array.from({ length: own?.houses ?? 0 }).map((_, hi) => (
                                      <img
                                        key={hi}
                                        src={MONOPOLY_ASSET_PORTRAITS.house}
                                        alt="Ev"
                                        title="Villa Ev"
                                        className="h-5 w-5 object-contain"
                                      />
                                    ))
                                  )}
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  disabled={!build.ok}
                                  onClick={() => onBuildHouse(tile.index)}
                                  title={build.reason ?? `Bina Dik (₺${tile.houseCost})`}
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500/90 px-2 py-1 text-[10px] font-black text-slate-950 disabled:opacity-30 cursor-pointer"
                                >
                                  <Home className="h-3 w-3" />
                                  {own?.houses === 4 ? 'Otel' : '+Ev'} (₺{tile.houseCost})
                                </button>
                                {own && own.houses > 0 && (
                                  <button
                                    type="button"
                                    disabled={!sell.ok}
                                    onClick={() => onSellHouse(tile.index)}
                                    className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-2 py-1 text-[10px] font-bold text-amber-200 disabled:opacity-30 cursor-pointer"
                                  >
                                    Sat
                                  </button>
                                )}
                                {!own?.mortgaged ? (
                                  <button
                                    type="button"
                                    disabled={!mort.ok}
                                    onClick={() => onMortgage(tile.index)}
                                    className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-2 py-1 text-[10px] font-bold text-rose-200 disabled:opacity-30 cursor-pointer"
                                  >
                                    İpotek
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onUnmortgage(tile.index)}
                                    className="rounded-lg bg-sky-400 px-2 py-1 text-[10px] font-black text-slate-950 cursor-pointer"
                                  >
                                    Kaldır
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {/* Stations & Utilities */}
                {myOwnedTiles.some((t) => !t.group) && (
                  <div className="rounded-xl border border-white/10 bg-black/35 overflow-hidden">
                    <div className="bg-slate-700/90 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-amber-100">
                      İstasyon & Kurumlar
                    </div>
                    <div className="divide-y divide-white/10">
                      {myOwnedTiles
                        .filter((t) => !t.group)
                        .map((tile) => {
                          const own = state.properties[tile.index];
                          const mort = canMortgageProperty(state, myPlayerId, tile.index);
                          return (
                            <div
                              key={tile.index}
                              className="flex items-center justify-between gap-2 p-2.5"
                            >
                              <button
                                type="button"
                                onClick={() => onInspectTile(tile.index)}
                                className="text-xs font-bold text-amber-50 hover:text-amber-300 cursor-pointer"
                              >
                                {tile.name}
                              </button>
                              {!own?.mortgaged ? (
                                <button
                                  type="button"
                                  disabled={!mort.ok}
                                  onClick={() => onMortgage(tile.index)}
                                  className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-2 py-1 text-[10px] font-bold text-rose-200 disabled:opacity-30 cursor-pointer"
                                >
                                  İpotek
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onUnmortgage(tile.index)}
                                  className="rounded-lg bg-sky-400 px-2 py-1 text-[10px] font-black text-slate-950 cursor-pointer"
                                >
                                  Kaldır
                                </button>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      )}

      {/* BOTTOM HUD ROW: Collapsible Event Feed + Center Royal Action Dock */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left Compact Event Feed */}
        <div className="pointer-events-auto hidden md:block w-64">
          <div className="mono-glass-soft overflow-hidden rounded-2xl">
            <button
              type="button"
              onClick={() => setLogOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2 text-[10px] font-black uppercase tracking-[0.2em] text-amber-300/90 hover:bg-white/5 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3 w-3" /> Masa Akışı
              </span>
              {logOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" />
              )}
            </button>
            {logOpen && (
              <div className="max-h-28 overflow-y-auto px-3 pb-2.5 text-[10.5px] leading-snug space-y-1">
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
                              : 'text-slate-200/90'
                    }
                  >
                    {log.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom-Center Royal Action Dock */}
        <div className="pointer-events-auto mx-auto flex flex-col items-center">
          <div className="mono-glass flex flex-col items-center gap-2 rounded-2xl px-5 py-3">
            {/* Active Turn Line */}
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-100/90">
              {current && (
                <img
                  src={getTokenPortrait(current.token)}
                  alt=""
                  className="h-5 w-5 object-contain"
                />
              )}
              <span>Sıra:</span>
              <span style={{ color: current?.color ?? '#34d399' }} className="font-black">
                {current?.name}
              </span>
              {current?.inJail && (
                <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-black text-rose-300">
                  HAPİSTE
                </span>
              )}
              {!isMyTurn && current?.isBot && (
                <span className="text-[11px] text-amber-300/75 animate-pulse">
                  • Hamle yapıyor...
                </span>
              )}
            </div>

            {/* AWAIT ROLL */}
            {isMyTurn && state.phase === 'await_roll' && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onRollDice}
                  className="mono-gold-btn inline-flex items-center gap-2 rounded-xl px-7 py-2.5 text-sm font-black tracking-[0.14em] uppercase cursor-pointer"
                >
                  <img
                    src={MONOPOLY_ASSET_PORTRAITS.die}
                    alt=""
                    className="h-5 w-5 object-contain"
                  />
                  ZAR AT
                  <kbd className="hidden sm:inline rounded bg-black/20 px-1.5 py-0.5 font-mono text-[9px] font-bold">
                    SPACE
                  </kbd>
                </button>
                {current.inJail && current.cash >= 50 && (
                  <button
                    type="button"
                    onClick={onPayJailBail}
                    className="rounded-xl border border-amber-400/55 bg-black/55 px-3.5 py-2.5 text-xs font-extrabold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                  >
                    ₺50 Kefalet
                  </button>
                )}
                {current.inJail && current.jailFreeCards > 0 && (
                  <button
                    type="button"
                    onClick={onUseJailCard}
                    className="mono-emerald-btn rounded-xl px-3.5 py-2.5 text-xs font-black cursor-pointer"
                  >
                    Kartla Çık
                  </button>
                )}
              </div>
            )}

            {/* AWAIT BUY */}
            {isMyTurn && state.phase === 'await_buy' && pendingTile && (
              <div className="flex flex-col items-center gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-100">
                  {pendingTile.group && (
                    <span
                      className="h-3 w-3 rounded-full border border-white/60"
                      style={{ backgroundColor: COLOR_GROUP_HEX[pendingTile.group] }}
                    />
                  )}
                  <span className="mono-serif text-sm">{pendingTile.name}</span>
                  <span className="font-mono-num text-amber-300">— ₺{pendingTile.price}</span>
                </div>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={current.cash < (pendingTile.price ?? 0)}
                    onClick={onBuyProperty}
                    className="mono-emerald-btn rounded-xl px-5 py-2 text-xs font-black tracking-wide disabled:opacity-35 cursor-pointer"
                  >
                    Satın Al (₺{pendingTile.price})
                  </button>
                  <button
                    type="button"
                    onClick={onDeclineProperty}
                    className="rounded-xl border border-amber-400/55 bg-amber-500/12 px-4 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                  >
                    Açık Artırmaya Çıkar
                  </button>
                </div>
              </div>
            )}

            {/* IN DEBT */}
            {isMyTurn && state.phase === 'in_debt' && (
              <div className="flex flex-col items-center gap-2">
                <div className="text-xs font-extrabold text-rose-200">
                  Borç: <span className="font-mono-num">₺{state.debtAmount}</span> • Nakit:{' '}
                  <span className="font-mono-num text-emerald-300">₺{current.cash}</span>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onTogglePortfolio(true)}
                    className="rounded-xl border border-amber-400/55 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                  >
                    Tapuları Yönet
                  </button>
                  <button
                    type="button"
                    disabled={current.cash < state.debtAmount}
                    onClick={onSettleDebt}
                    className="mono-emerald-btn rounded-xl px-4 py-1.5 text-xs font-black disabled:opacity-35 cursor-pointer"
                  >
                    Borcu Öde
                  </button>
                  <button
                    type="button"
                    onClick={onDeclareBankruptcy}
                    className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-black text-white hover:bg-rose-500 cursor-pointer"
                  >
                    İflas Et
                  </button>
                </div>
              </div>
            )}

            {/* AWAIT END */}
            {isMyTurn && state.phase === 'await_end' && (
              <button
                type="button"
                onClick={onEndTurn}
                className="mono-emerald-btn inline-flex items-center gap-2 rounded-xl px-7 py-2.5 text-sm font-black tracking-[0.12em] uppercase cursor-pointer"
              >
                <span>{state.rolledDouble ? 'TEKRAR ZAR AT' : 'TURU BİTİR'}</span>
                <kbd className="hidden sm:inline rounded bg-black/20 px-1.5 py-0.5 font-mono text-[9px] font-bold">
                  SPACE
                </kbd>
              </button>
            )}
          </div>
        </div>

        {/* Bottom-Right Subtle Controls Legend (balances bottom-left log cleanly) */}
        <div className="hidden lg:flex w-64 justify-end">
          <div className="mono-glass-soft rounded-xl px-3 py-1.5 text-[10px] font-medium text-amber-100/70">
            Sürükle: Döndür • Tekerlek: Yakınlaş • Kareye Tıkla: Tapu
          </div>
        </div>
      </div>
    </div>
  );
};
