import React from 'react';
import { RotateCcw, Shield, ShoppingCart, X } from 'lucide-react';
import type { GrenadeId, StrikePlayer, WeaponId } from '../types';
import { ALL_GRENADE_IDS, GEAR_PRICES, GRENADES, WEAPONS } from '../weapons';

interface BuyMenuModalProps {
  player: StrikePlayer;
  canBuy: boolean;
  isDeathmatch: boolean;
  onBuy: (kind: 'weapon' | 'armor' | 'helmet' | 'kit' | 'grenade' | 'refund', id: string) => void;
  onClose: () => void;
}

export const BuyMenuModal: React.FC<BuyMenuModalProps> = ({
  player,
  canBuy,
  isDeathmatch,
  onBuy,
  onClose,
}) => {
  const pistols: WeaponId[] = player.team === 'ct' ? ['usps', 'deagle'] : ['glock18', 'deagle'];
  const midTier: WeaponId[] =
    player.team === 'ct' ? ['mp9', 'nova'] : ['mac10', 'nova'];
  const rifles: WeaponId[] =
    isDeathmatch
      ? ['ak47', 'm4a1s', 'awp']
      : player.team === 'ct'
        ? ['m4a1s', 'awp']
        : ['ak47', 'awp'];

  const isOwnedWep = (id: WeaponId) => player.primary === id || player.secondary === id;
  const canRefund = (id: string) => player.roundPurchases.some((r) => r.id === id);

  const renderWeaponCard = (id: WeaponId) => {
    const def = WEAPONS[id];
    const cost = isDeathmatch ? 0 : def.price;
    const owned = isOwnedWep(id);
    const affordable = canBuy && player.money >= cost && !owned;
    const refundable = canBuy && canRefund(id);

    return (
      <div
        key={id}
        className={`flex flex-col justify-between rounded-xl border p-3 transition ${
          owned
            ? 'border-amber-400/70 bg-amber-500/15'
            : affordable
              ? 'border-white/15 bg-slate-900/80 hover:border-amber-400/60 hover:bg-slate-800/90'
              : 'border-white/5 bg-slate-950/60 opacity-50'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-sm font-black text-white">{def.name}</div>
            <div className="text-[11px] text-slate-400">
              Hasar {def.baseDamage} • AP %{Math.round(def.armorPen * 100)} • {def.magSize}/{def.reserveMax}
            </div>
          </div>
          <span className="font-mono text-xs font-black text-emerald-400">
            {isDeathmatch ? 'ÜCRETSİZ' : `$${cost}`}
          </span>
        </div>
        <div className="mt-2.5 flex items-center gap-1.5">
          <button
            type="button"
            disabled={!affordable}
            onClick={() => onBuy('weapon', id)}
            className="flex-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-black text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
          >
            {owned ? 'KUŞANILDI' : 'SATIN AL'}
          </button>
          {refundable && (
            <button
              type="button"
              title="İade Et"
              onClick={() => onBuy('refund', id)}
              className="rounded-lg border border-rose-400/40 bg-rose-500/20 p-1.5 text-rose-200 hover:bg-rose-500/35"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const helmetCost = isDeathmatch
    ? 0
    : player.armor >= 100
      ? GEAR_PRICES.helmetUpgrade
      : GEAR_PRICES.kevlarHelmet;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-[980px] max-w-[96vw] rounded-2xl border border-amber-400/35 bg-slate-950/95 p-5 text-white shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <ShoppingCart className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-lg font-black tracking-wide">CS2 SATIN ALMA MENÜSÜ (B)</h2>
              <p className="text-xs text-slate-400">
                {player.team === 'ct' ? 'Counter-Terrorist (SAS) Cephaneliği' : 'Terrorist (Phoenix) Cephaneliği'}
                {!canBuy && ' • Satın alma bölgesi/süresi dışında!'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-lg border border-emerald-400/40 bg-emerald-950/60 px-3.5 py-1.5 font-mono text-lg font-black text-emerald-400">
              ${player.money.toLocaleString('en-US')}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/15 bg-white/5 p-2 text-slate-300 hover:bg-white/15 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {/* Column 1: Equipment */}
          <div className="flex flex-col gap-2.5">
            <div className="text-xs font-black tracking-wider text-sky-300">EKİPMAN</div>
            <button
              type="button"
              disabled={!canBuy || player.armor >= 100 || player.money < (isDeathmatch ? 0 : GEAR_PRICES.kevlar)}
              onClick={() => onBuy('armor', 'kevlar')}
              className="flex items-center justify-between rounded-xl border border-white/15 bg-slate-900/80 p-3 text-left hover:border-sky-400/60 disabled:opacity-45"
            >
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-sky-300" />
                <div>
                  <div className="text-xs font-black">Kevlar Yelek</div>
                  <div className="text-[10px] text-slate-400">100 Gövde Zırhı</div>
                </div>
              </div>
              <span className="font-mono text-xs font-black text-emerald-400">
                {player.armor >= 100 ? 'VAR' : `$${GEAR_PRICES.kevlar}`}
              </span>
            </button>

            <button
              type="button"
              disabled={!canBuy || (player.armor >= 100 && player.hasHelmet) || player.money < helmetCost}
              onClick={() => onBuy('helmet', 'kevlarHelmet')}
              className="flex items-center justify-between rounded-xl border border-white/15 bg-slate-900/80 p-3 text-left hover:border-sky-400/60 disabled:opacity-45"
            >
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-amber-300" />
                <div>
                  <div className="text-xs font-black">Kevlar + Kask</div>
                  <div className="text-[10px] text-slate-400">Kafa zırh koruması</div>
                </div>
              </div>
              <span className="font-mono text-xs font-black text-emerald-400">
                {player.hasHelmet && player.armor >= 100 ? 'VAR' : `$${helmetCost}`}
              </span>
            </button>

            {player.team === 'ct' && (
              <button
                type="button"
                disabled={!canBuy || player.hasDefuseKit || player.money < (isDeathmatch ? 0 : GEAR_PRICES.defuseKit)}
                onClick={() => onBuy('kit', 'defuseKit')}
                className="flex items-center justify-between rounded-xl border border-white/15 bg-slate-900/80 p-3 text-left hover:border-emerald-400/60 disabled:opacity-45"
              >
                <div>
                  <div className="text-xs font-black">C4 İmha Kiti</div>
                  <div className="text-[10px] text-slate-400">İmha süresi 10s → 5s</div>
                </div>
                <span className="font-mono text-xs font-black text-emerald-400">
                  {player.hasDefuseKit ? 'VAR' : `$${GEAR_PRICES.defuseKit}`}
                </span>
              </button>
            )}

            <div className="mt-2 text-xs font-black tracking-wider text-orange-300">BOMBALAR (EN FAZLA 4)</div>
            <div className="grid grid-cols-2 gap-2">
              {ALL_GRENADE_IDS.map((gid: GrenadeId) => {
                const g = GRENADES[gid];
                const cnt = player.grenades[gid];
                const cost = isDeathmatch ? 0 : g.price;
                return (
                  <button
                    key={gid}
                    type="button"
                    disabled={!canBuy || cnt >= g.maxCarry || player.money < cost}
                    onClick={() => onBuy('grenade', gid)}
                    className="rounded-xl border border-white/15 bg-slate-900/80 p-2.5 text-left hover:border-orange-400/60 disabled:opacity-45"
                  >
                    <div className="text-xs font-black" style={{ color: g.color }}>
                      {g.shortName} ({cnt}/{g.maxCarry})
                    </div>
                    <div className="font-mono text-[11px] font-bold text-emerald-400">${cost}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Column 2: Pistols */}
          <div className="flex flex-col gap-2.5">
            <div className="text-xs font-black tracking-wider text-amber-300">TABANCALAR</div>
            {pistols.map(renderWeaponCard)}
          </div>

          {/* Column 3: Mid-Tier */}
          <div className="flex flex-col gap-2.5">
            <div className="text-xs font-black tracking-wider text-emerald-300">ORTA SEVİYE (SMG / POMPALI)</div>
            {midTier.map(renderWeaponCard)}
          </div>

          {/* Column 4: Rifles & AWP */}
          <div className="flex flex-col gap-2.5">
            <div className="text-xs font-black tracking-wider text-rose-300">TÜFEKLER & KESKİN NİŞANCI</div>
            {rifles.map(renderWeaponCard)}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-slate-400">
          <span>İpucu: Raund başında aldığın ekipmanları geri iade tuşuyla satabilirsin.</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/15 px-4 py-1.5 font-black text-white hover:bg-white/25"
          >
            KAPAT & MAÇA DÖN (ESC / B)
          </button>
        </div>
      </div>
    </div>
  );
};
