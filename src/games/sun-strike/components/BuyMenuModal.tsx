import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { GrenadeId, StrikePlayer, WeaponId } from '../types';
import { ALL_GRENADE_IDS, ECONOMY, GEAR_PRICES, GRENADES, WEAPONS } from '../weapons';
import { Cs2WeaponIcon, CtCrestIcon, TCrestIcon, type Cs2GlyphId } from './Cs2Icons';

interface BuyMenuModalProps {
  player: StrikePlayer;
  teammates?: StrikePlayer[];
  buyTimeLeftSec?: number;
  lossStreak?: number;
  canBuy: boolean;
  isDeathmatch: boolean;
  onBuy: (kind: 'weapon' | 'armor' | 'helmet' | 'kit' | 'grenade' | 'refund', id: string) => void;
  onClose: () => void;
}

export const BuyMenuModal: React.FC<BuyMenuModalProps> = ({
  player,
  teammates = [],
  buyTimeLeftSec,
  lossStreak = 0,
  canBuy,
  isDeathmatch,
  onBuy,
  onClose,
}) => {
  const isCt = player.team === 'ct';
  const accent = isCt ? '#6ea8e6' : '#e5a94c';
  const [hoveredWep, setHoveredWep] = useState<WeaponId | null>(player.primary ?? player.secondary ?? 'ak47');

  const pistols: WeaponId[] = isCt ? ['usps', 'deagle'] : ['glock18', 'deagle'];
  const midTier: WeaponId[] = isCt ? ['mp9', 'nova'] : ['mac10', 'nova'];
  const rifles: WeaponId[] = isDeathmatch ? ['ak47', 'm4a1s', 'awp'] : isCt ? ['m4a1s', 'awp'] : ['ak47', 'awp'];

  const isOwnedWep = (id: WeaponId) => player.primary === id || player.secondary === id;
  const canRefund = (id: string) => !isDeathmatch && canBuy && player.roundPurchases.some((r) => r.id === id);

  const helmetCost = isDeathmatch
    ? 0
    : player.armor >= 100
      ? GEAR_PRICES.helmetUpgrade
      : GEAR_PRICES.kevlarHelmet;
  const kevlarCost = isDeathmatch ? 0 : GEAR_PRICES.kevlar;
  const kitCost = isDeathmatch ? 0 : GEAR_PRICES.defuseKit;

  const totalGrenades = ALL_GRENADE_IDS.reduce((s, g) => s + player.grenades[g], 0);
  const nextMinBonus = Math.min(ECONOMY.lossMax, ECONOMY.lossBase + lossStreak * ECONOMY.lossStep);

  const renderTile = (params: {
    keyId: string;
    glyph: Cs2GlyphId;
    title: string;
    subtitle?: string;
    cost: number;
    owned: boolean;
    disabled: boolean;
    refundable: boolean;
    countLabel?: string;
    onLeftClick: () => void;
    onRefund: () => void;
    onHover?: () => void;
  }) => {
    const {
      keyId,
      glyph,
      title,
      subtitle,
      cost,
      owned,
      disabled,
      refundable,
      countLabel,
      onLeftClick,
      onRefund,
      onHover,
    } = params;

    return (
      <div
        key={keyId}
        onMouseEnter={onHover}
        onContextMenu={(e) => {
          if (refundable) {
            e.preventDefault();
            onRefund();
          }
        }}
        className={`group relative flex min-h-[96px] flex-col justify-between border transition-all ${
          owned
            ? 'bg-white/10'
            : disabled
              ? 'border-white/5 bg-black/30 opacity-45'
              : 'border-white/12 bg-[#111822]/80 hover:border-white/55 hover:bg-[#192331]/90'
        }`}
        style={{
          borderColor: owned ? accent : undefined,
        }}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={onLeftClick}
          className="flex h-full w-full flex-col justify-between p-2.5 text-left disabled:cursor-not-allowed"
        >
          {/* Top Row: Name + Owned Check */}
          <div className="flex w-full items-start justify-between gap-1">
            <div>
              <div className="text-sm leading-tight font-extrabold tracking-wide uppercase text-white">
                {title}
              </div>
              {subtitle && (
                <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  {subtitle}
                </div>
              )}
            </div>
            {countLabel ? (
              <span className="font-mono text-[11px] font-bold text-slate-300">{countLabel}</span>
            ) : owned ? (
              <span
                className="px-1.5 py-0.5 text-[10px] font-black tracking-wider uppercase"
                style={{ backgroundColor: `${accent}30`, color: accent }}
              >
                VAR
              </span>
            ) : null}
          </div>

          {/* Center Crisp CS2 Silhouette */}
          <div className="my-1.5 flex h-9 items-center justify-center">
            <Cs2WeaponIcon
              id={glyph}
              className={`h-8 max-w-full transition-transform group-hover:scale-105 ${
                owned ? 'text-white' : 'text-white/85'
              }`}
            />
          </div>

          {/* Bottom Row: Price */}
          <div className="flex w-full items-center justify-between">
            <span
              className={`font-mono text-xs font-extrabold ${
                isDeathmatch
                  ? 'text-[#86efac]'
                  : player.money >= cost || owned
                    ? 'text-[#86efac]'
                    : 'text-[#ef4444]'
              }`}
            >
              {isDeathmatch ? 'ÜCRETSİZ' : `$${cost.toLocaleString('en-US')}`}
            </span>
            {refundable && (
              <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                SAĞ TIK İADE
              </span>
            )}
          </div>
        </button>

        {/* Explicit CS2 Sell-Back / Refund Icon Button */}
        {refundable && (
          <button
            type="button"
            title="İade Et (Tam Ücret)"
            onClick={(e) => {
              e.stopPropagation();
              onRefund();
            }}
            className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center border border-rose-400/50 bg-[#1a0d12]/90 text-rose-300 transition hover:bg-rose-600 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  };

  const inspectWep = hoveredWep ? WEAPONS[hoveredWep] : null;

  return (
    <div className="cs2-font fixed inset-0 z-50 flex items-center justify-center bg-[#070b10]/72 p-4 backdrop-blur-md">
      <div className="cs2-glass-strong flex w-[1140px] max-w-[97vw] flex-col border border-white/15 text-white shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
        {/* ============================================================
            TOP CS2 BUY MENU ECONOMY & TEAMMATE LOADOUT HEADER
        ============================================================ */}
        <div
          className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 bg-black/45 px-6 py-3.5"
          style={{ borderTop: `3px solid ${accent}` }}
        >
          {/* Left: Cash + Next Round Min Bonus */}
          <div className="flex items-center gap-5">
            <div>
              <div className="text-3xl leading-none font-black tracking-wide text-[#86efac] tabular-nums">
                ${player.money.toLocaleString('en-US')}
              </div>
              {!isDeathmatch && (
                <div className="mt-0.5 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  GELECEK RAUND MİN: <span className="text-emerald-300">+${nextMinBonus.toLocaleString('en-US')}</span>
                </div>
              )}
            </div>

            <div className="h-9 w-px bg-white/15" />

            <div className="flex items-center gap-2.5">
              {isCt ? (
                <CtCrestIcon className="h-7 w-7 text-[#6ea8e6]" />
              ) : (
                <TCrestIcon className="h-7 w-7 text-[#e5a94c]" />
              )}
              <div>
                <div className="text-lg leading-tight font-extrabold tracking-[0.14em] uppercase">
                  {isCt ? 'ANTİ-TERÖRİST SATIN ALMA' : 'TERÖRİST SATIN ALMA'}
                </div>
                <div className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  {!canBuy
                    ? 'SATIN ALMA SÜRESİ / BÖLGESİ DIŞINDA'
                    : isDeathmatch
                      ? 'ÖLÜM MAÇI — TÜM SİLAHLAR ÜCRETSİZ'
                      : `SATIN ALMA AÇIK${buyTimeLeftSec !== undefined ? ` • ${Math.max(0, Math.ceil(buyTimeLeftSec))} SN` : ''} • İADE İÇİN SAĞ TIKLA`}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Teammate Live Loadout Strip (Authentic CS2 Economy Coordination!) */}
          <div className="flex items-center gap-3">
            {teammates.length > 0 && !isDeathmatch && (
              <div className="hidden items-center gap-1.5 border border-white/10 bg-black/35 px-2.5 py-1.5 lg:flex">
                <span className="mr-1 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                  TAKIM
                </span>
                {teammates.slice(0, 4).map((tm) => (
                  <div
                    key={tm.id}
                    className="flex flex-col items-center border-l border-white/10 pl-2 text-[10px]"
                  >
                    <span className="max-w-[54px] truncate font-bold text-slate-300">{tm.name}</span>
                    <span className="font-mono font-bold text-[#86efac]">${tm.money}</span>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center border border-white/15 bg-white/5 text-slate-300 transition hover:border-white/40 hover:bg-white/15 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* ============================================================
            EXACT COUNTER-STRIKE 2 FIVE-COLUMN GRID (1..5)
        ============================================================ */}
        <div className="grid grid-cols-1 gap-3.5 p-5 sm:grid-cols-2 lg:grid-cols-5">
          {/* COLUMN 1: EKİPMAN */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
              <span className="text-xs font-extrabold tracking-[0.16em] uppercase text-slate-200">
                EKİPMAN
              </span>
              <span className="font-mono text-xs font-black text-slate-500">1</span>
            </div>
            {renderTile({
              keyId: 'kevlar',
              glyph: 'kevlar',
              title: 'KEVLAR YELEK',
              subtitle: '100 Gövde Zırhı',
              cost: kevlarCost,
              owned: player.armor >= 100,
              disabled: !canBuy || player.armor >= 100 || player.money < kevlarCost,
              refundable: canRefund('kevlar'),
              onLeftClick: () => onBuy('armor', 'kevlar'),
              onRefund: () => onBuy('refund', 'kevlar'),
            })}
            {renderTile({
              keyId: 'kevlarHelmet',
              glyph: 'kevlarHelmet',
              title: 'KEVLAR + KASK',
              subtitle: 'Kafa + Gövde Zırhı',
              cost: helmetCost,
              owned: player.armor >= 100 && player.hasHelmet,
              disabled: !canBuy || (player.armor >= 100 && player.hasHelmet) || player.money < helmetCost,
              refundable: canRefund('kevlarHelmet'),
              onLeftClick: () => onBuy('helmet', 'kevlarHelmet'),
              onRefund: () => onBuy('refund', 'kevlarHelmet'),
            })}
            {isCt &&
              renderTile({
                keyId: 'defuseKit',
                glyph: 'defuseKit',
                title: 'İMHA KİTİ',
                subtitle: 'C4 İmha: 10s → 5s',
                cost: kitCost,
                owned: player.hasDefuseKit,
                disabled: !canBuy || player.hasDefuseKit || player.money < kitCost,
                refundable: canRefund('defuseKit'),
                onLeftClick: () => onBuy('kit', 'defuseKit'),
                onRefund: () => onBuy('refund', 'defuseKit'),
              })}
          </div>

          {/* COLUMN 2: TABANCALAR */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
              <span className="text-xs font-extrabold tracking-[0.16em] uppercase text-slate-200">
                TABANCALAR
              </span>
              <span className="font-mono text-xs font-black text-slate-500">2</span>
            </div>
            {pistols.map((id) => {
              const def = WEAPONS[id];
              const cost = isDeathmatch ? 0 : def.price;
              const owned = isOwnedWep(id);
              return renderTile({
                keyId: id,
                glyph: id,
                title: def.shortName,
                subtitle: `${def.magSize}/${def.reserveMax}`,
                cost,
                owned,
                disabled: !canBuy || owned || player.money < cost,
                refundable: canRefund(id),
                onLeftClick: () => onBuy('weapon', id),
                onRefund: () => onBuy('refund', id),
                onHover: () => setHoveredWep(id),
              });
            })}
          </div>

          {/* COLUMN 3: ORTA SINIF (SMG & POMPALI) */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
              <span className="text-xs font-extrabold tracking-[0.16em] uppercase text-slate-200">
                ORTA SINIF
              </span>
              <span className="font-mono text-xs font-black text-slate-500">3</span>
            </div>
            {midTier.map((id) => {
              const def = WEAPONS[id];
              const cost = isDeathmatch ? 0 : def.price;
              const owned = isOwnedWep(id);
              return renderTile({
                keyId: id,
                glyph: id,
                title: def.shortName,
                subtitle: def.category === 'shotgun' ? 'Pompalı • $900 Ödül' : 'SMG • $600 Ödül',
                cost,
                owned,
                disabled: !canBuy || owned || player.money < cost,
                refundable: canRefund(id),
                onLeftClick: () => onBuy('weapon', id),
                onRefund: () => onBuy('refund', id),
                onHover: () => setHoveredWep(id),
              });
            })}
          </div>

          {/* COLUMN 4: TÜFEKLER */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
              <span className="text-xs font-extrabold tracking-[0.16em] uppercase text-slate-200">
                TÜFEKLER
              </span>
              <span className="font-mono text-xs font-black text-slate-500">4</span>
            </div>
            {rifles.map((id) => {
              const def = WEAPONS[id];
              const cost = isDeathmatch ? 0 : def.price;
              const owned = isOwnedWep(id);
              return renderTile({
                keyId: id,
                glyph: id,
                title: def.shortName,
                subtitle: def.hasScope ? 'Keskin Nişancı' : def.suppressed ? 'Susturuculu Tüfek' : 'Taarruz Tüfeği',
                cost,
                owned,
                disabled: !canBuy || owned || player.money < cost,
                refundable: canRefund(id),
                onLeftClick: () => onBuy('weapon', id),
                onRefund: () => onBuy('refund', id),
                onHover: () => setHoveredWep(id),
              });
            })}
          </div>

          {/* COLUMN 5: BOMBALAR (UTILITY) */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
              <span className="text-xs font-extrabold tracking-[0.16em] uppercase text-slate-200">
                BOMBALAR ({totalGrenades}/4)
              </span>
              <span className="font-mono text-xs font-black text-slate-500">5</span>
            </div>
            {ALL_GRENADE_IDS.map((gid: GrenadeId) => {
              const g = GRENADES[gid];
              const cnt = player.grenades[gid];
              const cost = isDeathmatch ? 0 : g.price;
              const maxed = cnt >= g.maxCarry || totalGrenades >= 4;
              return renderTile({
                keyId: gid,
                glyph: gid,
                title: g.shortName,
                subtitle: g.name,
                cost,
                owned: cnt > 0,
                disabled: !canBuy || maxed || player.money < cost,
                refundable: canRefund(gid),
                countLabel: `${cnt}/${g.maxCarry}`,
                onLeftClick: () => onBuy('grenade', gid),
                onRefund: () => onBuy('refund', gid),
              });
            })}
          </div>
        </div>

        {/* ============================================================
            BOTTOM CS2 LIVE WEAPON TELEMETRY & LOADOUT STRIP
        ============================================================ */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/15 bg-black/50 px-6 py-3">
          {inspectWep ? (
            <div className="flex flex-wrap items-center gap-6">
              <div className="flex items-center gap-3">
                <Cs2WeaponIcon id={inspectWep.id} className="h-7 w-auto text-white/90" />
                <div>
                  <div className="text-sm font-black tracking-wider uppercase text-white">
                    {inspectWep.name}
                  </div>
                  <div className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    ÖLDÜRME ÖDÜLÜ: <span className="text-[#86efac]">+${inspectWep.killReward}</span> • ŞARJÖR {inspectWep.magSize}/{inspectWep.reserveMax}
                  </div>
                </div>
              </div>

              {/* CS2 Stat Progress Bars */}
              <div className="hidden items-center gap-4 md:flex">
                {[
                  ['HASAR', Math.min(100, (inspectWep.baseDamage / 115) * 100), `${inspectWep.baseDamage}`],
                  ['ZIRH DELME', inspectWep.armorPen * 100, `%${Math.round(inspectWep.armorPen * 100)}`],
                  ['ATEŞ HIZI', Math.min(100, (inspectWep.rpm / 860) * 100), `${inspectWep.rpm}`],
                  ['HAREKET', Math.min(100, (inspectWep.moveSpeed / 5.6) * 100), `${Math.round((inspectWep.moveSpeed / 5.55) * 250)}u`],
                ].map(([label, pct, val]) => (
                  <div key={String(label)} className="w-24">
                    <div className="flex justify-between text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                      <span>{label}</span>
                      <span className="text-white">{val}</span>
                    </div>
                    <div className="mt-0.5 h-1 w-full bg-white/15">
                      <div className="h-full" style={{ width: `${pct}%`, backgroundColor: accent }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-400">Özelliklerini görmek için bir silahın üzerine gel.</div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="border border-white/25 bg-white/10 px-5 py-1.5 text-xs font-extrabold tracking-[0.14em] uppercase text-white transition hover:bg-white/20"
          >
            KAPAT &amp; MAÇA DÖN [ESC / B]
          </button>
        </div>
      </div>
    </div>
  );
};
