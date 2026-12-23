import React, { useMemo, useState } from 'react';
import {
  Anchor,
  Compass,
  Crosshair,
  Crown,
  Navigation,
  Shield,
  Swords,
  UserPlus,
  X,
} from 'lucide-react';
import {
  getControlledProvinces,
  getInflationMultiplier,
  getNationNavalPower,
  getNationTotalArmy,
} from '../engine';
import { ARMY_DOCTRINES } from '../scenarios';
import type { ArmyDoctrine, ImperiumGameState } from '../types';
import { getWorldMap } from '../worldMap';

interface ArmyManagerModalProps {
  state: ImperiumGameState;
  selectedProvId?: string | null;
  onRallyFront: () => void;
  onRallyCapital: () => void;
  onRallyToProvince?: (targetProvId: string) => void;
  onRecruitOnBorder?: (targetNationId: string, amountPerCity: number) => void;
  onDistributeBorder?: (targetNationId: string) => void;
  onMassRecruit: () => void;
  onChangeDoctrine: (doc: ArmyDoctrine) => void;
  onCancelRoute: (routeId: string) => void;
  onCancelAllRoutes: () => void;
  onFocusProvince: (provId: string) => void;
  onClose: () => void;
}

const DOCTRINE_ORDER: ArmyDoctrine[] = ['balanced', 'cavalry', 'artillery', 'infantry'];

export const ArmyManagerModal: React.FC<ArmyManagerModalProps> = ({
  state,
  selectedProvId,
  onRallyFront,
  onRallyCapital,
  onRallyToProvince,
  onRecruitOnBorder,
  onDistributeBorder,
  onMassRecruit,
  onChangeDoctrine,
  onCancelRoute,
  onCancelAllRoutes,
  onFocusProvince,
  onClose,
}) => {
  const player = state.nations[state.playerNationId];
  if (!player) return null;

  const { byId } = getWorldMap();
  const controlledList = useMemo(
    () => getControlledProvinces(state, player.id).sort((a, b) => (byId[a.id]?.nameTr ?? a.id).localeCompare(byId[b.id]?.nameTr ?? b.id, 'tr')),
    [state, player.id, byId],
  );
  const [targetCityId, setTargetCityId] = useState<string>(selectedProvId && state.provinces[selectedProvId] ? selectedProvId : player.capitalId);

  const neighborNations = useMemo(() => {
    const ids = new Set<string>();
    for (const p of controlledList) {
      for (const nid of byId[p.id]?.neighbors ?? []) {
        const np = state.provinces[nid];
        if (np && np.controllerId !== player.id && !state.nations[np.controllerId]?.eliminated) {
          ids.add(np.controllerId);
        }
      }
    }
    return [...ids]
      .map((id) => state.nations[id])
      .filter((n): n is NonNullable<typeof n> => Boolean(n))
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }, [controlledList, byId, state.provinces, state.nations, player.id]);
  const [borderTargetNationId, setBorderTargetNationId] = useState<string>(neighborNations[0]?.id ?? '');
  const [borderAmount, setBorderAmount] = useState<number>(500);
  const totalArmy = getNationTotalArmy(state, player.id);
  const navalPower = getNationNavalPower(state, player.id);
  const infMult = getInflationMultiplier(player);
  const activeDoc = player.doctrine ?? 'balanced';

  const garrisons = getControlledProvinces(state, player.id)
    .filter((p) => p.armies > 0)
    .sort((a, b) => b.armies - a.armies);

  const myRoutes = (state.armyRoutes ?? []).filter((r) => r.nationId === player.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#080f22] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-400/20 bg-[#0b152c] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-400/40 bg-rose-500/15 text-rose-300">
              <Swords className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-bold text-amber-100">
                Ordu, Cephe & Donanma Komutanlığı
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
                <span>
                  Toplam Ordu: <strong className="text-amber-200">{totalArmy.toLocaleString('tr-TR')}</strong>
                </span>
                <span>•</span>
                <span className="flex items-center gap-1 text-sky-300">
                  <Anchor className="h-3.5 w-3.5" />
                  Donanma Gücü: <strong>{navalPower}</strong>
                </span>
                <span>•</span>
                <span>
                  Aktif Doktrin: <strong className="text-amber-300">{ARMY_DOCTRINES[activeDoc].name}</strong>
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {/* 1. One-Click Mass Strategic Commands */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              onClick={onRallyFront}
              className="flex items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-amber-400/15 px-3.5 py-3 text-xs font-extrabold text-amber-100 transition hover:bg-amber-400/25"
            >
              <Navigation className="h-4 w-4 text-amber-300" />
              Tüm Orduları Cepheye Topla
            </button>
            <button
              type="button"
              onClick={onRallyCapital}
              className="flex items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3.5 py-3 text-xs font-extrabold text-sky-100 transition hover:bg-sky-500/25"
            >
              <Crown className="h-4 w-4 text-sky-300" />
              Tüm Orduları Başkente Çek
            </button>
            <button
              type="button"
              onClick={onMassRecruit}
              className="flex items-center justify-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3.5 py-3 text-xs font-extrabold text-emerald-100 transition hover:bg-emerald-500/25"
            >
              <UserPlus className="h-4 w-4 text-emerald-300" />
              Cephede Toplu Asker Bas
            </button>
          </div>

          {/* 1B. Rally ALL armies to ANY chosen city + Recruit on Border of ANY neighbor country */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-2xl border border-violet-400/30 bg-violet-950/20 p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-violet-200">
                <Crosshair className="h-4 w-4 text-violet-400" />
                Seçilen Şehre Tüm Orduları Topla
              </div>
              <div className="flex gap-2">
                <select
                  value={targetCityId}
                  onChange={(e) => setTargetCityId(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                >
                  {controlledList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.isCapital ? `★ ${byId[c.id]?.nameTr ?? c.id}` : byId[c.id]?.nameTr ?? c.id} ({c.armies})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!targetCityId || !onRallyToProvince}
                  onClick={() => targetCityId && onRallyToProvince?.(targetCityId)}
                  className="shrink-0 rounded-lg border border-violet-400/50 bg-violet-500/25 px-3 py-2 text-xs font-bold text-violet-100 hover:bg-violet-500/35 disabled:opacity-45"
                >
                  Tümünü Gönder
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-rose-400/30 bg-rose-950/20 p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-rose-200">
                <UserPlus className="h-4 w-4 text-rose-400" />
                Sınırda Toplu Asker Bas (Ülke Seç)
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={borderTargetNationId || (neighborNations[0]?.id ?? '')}
                  onChange={(e) => setBorderTargetNationId(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                >
                  {neighborNations.length === 0 ? (
                    <option value="">Komşu ülke yok</option>
                  ) : (
                    neighborNations.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                      </option>
                    ))
                  )}
                </select>
                <input
                  type="number"
                  min={50}
                  max={20000}
                  step={50}
                  value={borderAmount}
                  onChange={(e) => setBorderAmount(Math.max(50, Number(e.target.value) || 50))}
                  className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-center font-mono text-xs text-white"
                  title="Her sınır şehrine basılacak asker sayısı"
                />
                <button
                  type="button"
                  disabled={!onRecruitOnBorder || neighborNations.length === 0}
                  onClick={() => {
                    const tid = borderTargetNationId || neighborNations[0]?.id;
                    if (tid) onRecruitOnBorder?.(tid, borderAmount);
                  }}
                  className="shrink-0 rounded-lg border border-rose-400/50 bg-rose-500/25 px-3 py-2 text-xs font-bold text-rose-100 hover:bg-rose-500/35 disabled:opacity-45"
                >
                  Sınıra Bas
                </button>
                {onDistributeBorder && (
                  <button
                    type="button"
                    disabled={neighborNations.length === 0}
                    onClick={() => {
                      const tid = borderTargetNationId || neighborNations[0]?.id;
                      if (tid) onDistributeBorder(tid);
                    }}
                    className="shrink-0 rounded-lg border border-amber-400/50 bg-amber-400/20 px-3 py-2 text-xs font-bold text-amber-100 hover:bg-amber-400/30 disabled:opacity-45"
                    title="Sahip olduğun tüm orduları bu ülkenin sınır şehirlerine eşit bölerek yürütür"
                  >
                    Orduları Sınıra Eşit Dağıt
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 2. Army Doctrine Selector (Infantry / Cavalry / Artillery / Balanced) */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-serif text-sm font-bold text-amber-200">
                <Shield className="h-4 w-4 text-amber-400" />
                Ordu Doktrini (Piyade / Süvari / Topçu Üstünlüğü)
              </h3>
              <span className="text-[10px] text-slate-400">
                Süvari &gt; Topçu &gt; Piyade &gt; Süvari (+%10 taktik avantaj)
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {DOCTRINE_ORDER.map((docId) => {
                const def = ARMY_DOCTRINES[docId];
                const isActive = activeDoc === docId;
                const cost = Math.round(def.cost * infMult);
                return (
                  <button
                    key={docId}
                    type="button"
                    disabled={isActive}
                    onClick={() => onChangeDoctrine(docId)}
                    className={`rounded-xl border p-3 text-left transition ${
                      isActive
                        ? 'border-amber-400 bg-amber-400/15 shadow-[0_0_16px_rgba(251,191,36,0.18)]'
                        : 'border-slate-700/80 bg-slate-950/70 hover:border-amber-400/50 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-xs" style={{ color: def.color }}>
                        {def.name}
                      </span>
                      <span className="text-[10px] font-bold text-slate-400">
                        {isActive ? 'AKTİF ✓' : cost > 0 ? `${cost}g` : 'Ücretsiz'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] font-medium text-slate-300">{def.subtitle}</div>
                    {/* AoH3 Unit Ratio Stacked Bar */}
                    <div className="mt-1.5">
                      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div className="bg-emerald-400" style={{ width: `${def.infantryPct}%` }} title="Piyade" />
                        <div className="bg-sky-400" style={{ width: `${def.cavalryPct}%` }} title="Süvari" />
                        <div className="bg-orange-400" style={{ width: `${def.artilleryPct}%` }} title="Topçu" />
                      </div>
                      <div className="mt-0.5 flex justify-between font-mono text-[9px] text-slate-400">
                        <span className="text-emerald-300">P %{def.infantryPct}</span>
                        <span className="text-sky-300">S %{def.cavalryPct}</span>
                        <span className="text-orange-300">T %{def.artilleryPct}</span>
                      </div>
                    </div>
                    <div className="mt-1.5 text-[10px] leading-snug text-slate-400">{def.effect}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Active Multi-Turn Auto-Routes + Garrison Roster */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Garrison Roster */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-serif text-sm font-bold text-amber-200">
                  Aktif Garnizonlar ({garrisons.length} Şehir)
                </h3>
                <span className="text-[10px] text-slate-400">Tıkla → Haritada Odaklan</span>
              </div>
              {garrisons.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  Şu an konuşlu ordun yok. Yukarıdan cephede asker basabilirsin!
                </div>
              ) : (
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {garrisons.slice(0, 40).map((g) => {
                    const geo = byId[g.id];
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          onFocusProvince(g.id);
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-left text-xs transition hover:border-amber-400/50 hover:bg-slate-900"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Crosshair className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                          <span className="truncate font-semibold text-white">
                            {g.isCapital ? `★ ${geo?.nameTr ?? g.id}` : geo?.nameTr ?? g.id}
                          </span>
                          {g.controllerId !== g.ownerId && (
                            <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold text-rose-300">
                              İşgal
                            </span>
                          )}
                        </div>
                        <span className="font-mono font-bold text-amber-200">
                          ⚔ {g.armies.toLocaleString('tr-TR')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Active Multi-Turn Auto-Routes */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 font-serif text-sm font-bold text-sky-200">
                  <Compass className="h-4 w-4 text-sky-400" />
                  Otomatik Uzun Rotalar ({myRoutes.length})
                </h3>
                {myRoutes.length > 0 && (
                  <button
                    type="button"
                    onClick={onCancelAllRoutes}
                    className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/25"
                  >
                    Tümünü İptal Et
                  </button>
                )}
              </div>
              <p className="mb-2 text-[10px] text-slate-400">
                İpucu: Bir ordun seçiliyken haritada uzak herhangi bir şehre <strong>Sağ Tıkla</strong> — ordun en kısa yoldan her tur otomatik ilerler!
              </p>
              {myRoutes.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-500">
                  Devam eden çok turlu otomatik rota yok.
                </div>
              ) : (
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {myRoutes.map((r) => {
                    const fromName = byId[r.currentProvId]?.nameTr ?? r.currentProvId;
                    const destId = r.path[r.path.length - 1] ?? r.currentProvId;
                    const destName = byId[destId]?.nameTr ?? destId;
                    return (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-sky-500/25 bg-slate-950/75 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-sky-100">
                            {fromName} → <strong>{destName}</strong>
                          </div>
                          <div className="text-[10px] text-slate-400">
                            ⚔ {r.troops.toLocaleString('tr-TR')} asker • {r.path.length} tur kaldı
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onCancelRoute(r.id)}
                          title="Rotayı İptal Et"
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
