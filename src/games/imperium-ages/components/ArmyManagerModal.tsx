import React, { useMemo, useState } from 'react';
import {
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
    () =>
      getControlledProvinces(state, player.id).sort((a, b) =>
        (byId[a.id]?.nameTr ?? a.id).localeCompare(byId[b.id]?.nameTr ?? b.id, 'tr'),
      ),
    [state, player.id, byId],
  );
  const [targetCityId, setTargetCityId] = useState<string>(
    selectedProvId && state.provinces[selectedProvId] ? selectedProvId : player.capitalId,
  );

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

  const [borderTargetNationId, setBorderTargetNationId] = useState<string>(
    neighborNations[0]?.id ?? '',
  );
  const [borderAmount, setBorderAmount] = useState<number>(500);
  const totalArmy = getNationTotalArmy(state, player.id);
  const infMult = getInflationMultiplier(player);
  const activeDoc = player.doctrine ?? 'balanced';

  const garrisons = controlledList
    .filter((p) => p.armies > 0)
    .sort((a, b) => b.armies - a.armies);

  const myRoutes = (state.armyRoutes ?? []).filter((r) => r.nationId === player.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060B17]/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0F172A] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#131B2E] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#182235] text-[#D4A351]">
              <Swords className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-serif text-base font-bold tracking-wide text-slate-100">
                Ordu & Cephe Komutanlığı
              </h2>
              <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-400">
                <span>
                  Toplam Ordu:{' '}
                  <strong className="font-mono text-slate-100">{totalArmy.toLocaleString('tr-TR')}</strong>
                </span>
                <span>•</span>
                <span>
                  Doktrin: <strong className="text-[#D4A351]">{ARMY_DOCTRINES[activeDoc].name}</strong>
                </span>
                <span>•</span>
                <span>{garrisons.length} Aktif Garnizon</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.07] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {/* 1. Primary Frontline Commands */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={onMassRecruit}
              className="flex items-center justify-center gap-2 rounded-lg bg-[#D4A351] px-3.5 py-2.5 text-xs font-bold text-[#0B1120] transition hover:bg-[#E0B468]"
            >
              <UserPlus className="h-4 w-4" />
              Cephede Toplu Asker Bas
            </button>
            <button
              type="button"
              onClick={onRallyFront}
              className="flex items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-[#182235] px-3.5 py-2.5 text-xs font-semibold text-slate-100 transition hover:border-[#D4A351]/50 hover:bg-white/[0.07]"
            >
              <Navigation className="h-4 w-4 text-[#D4A351]" />
              Tüm Orduları Cepheye Topla
            </button>
            <button
              type="button"
              onClick={onRallyCapital}
              className="flex items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-[#182235] px-3.5 py-2.5 text-xs font-semibold text-slate-100 transition hover:border-white/[0.18] hover:bg-white/[0.07]"
            >
              <Crown className="h-4 w-4 text-slate-300" />
              Tüm Orduları Başkente Çek
            </button>
          </div>

          {/* 2. Border Operations & Rally to Specific City */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-xl border border-white/[0.08] bg-[#131B2E] p-3.5">
              <div className="mb-2 text-xs font-semibold text-slate-200">
                Sınır Hazırlığı (Hedef Ülke Seç)
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={borderTargetNationId || (neighborNations[0]?.id ?? '')}
                  onChange={(e) => setBorderTargetNationId(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#0F172A] px-2.5 py-2 text-xs text-white focus:border-[#D4A351]/60 focus:outline-none"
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
                  className="w-20 rounded-lg border border-white/[0.08] bg-[#0F172A] px-2 py-2 text-center font-mono text-xs text-white"
                  title="Her sınır şehrine basılacak asker sayısı"
                />
                <button
                  type="button"
                  disabled={!onRecruitOnBorder || neighborNations.length === 0}
                  onClick={() => {
                    const tid = borderTargetNationId || neighborNations[0]?.id;
                    if (tid) onRecruitOnBorder?.(tid, borderAmount);
                  }}
                  className="shrink-0 rounded-lg bg-[#D4A351] px-3 py-2 text-xs font-bold text-[#0B1120] hover:bg-[#E0B468] disabled:opacity-40"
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
                    className="shrink-0 rounded-lg border border-white/[0.08] bg-[#182235] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-[#D4A351]/50 disabled:opacity-40"
                  >
                    Eşit Dağıt
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#131B2E] p-3.5">
              <div className="mb-2 text-xs font-semibold text-slate-200">
                Seçilen Şehre Tüm Orduları Topla
              </div>
              <div className="flex gap-2">
                <select
                  value={targetCityId}
                  onChange={(e) => setTargetCityId(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#0F172A] px-2.5 py-2 text-xs text-white focus:border-[#D4A351]/60 focus:outline-none"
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
                  className="shrink-0 rounded-lg border border-white/[0.08] bg-[#182235] px-3.5 py-2 text-xs font-semibold text-slate-100 hover:border-[#D4A351]/50 disabled:opacity-40"
                >
                  Sevk Et
                </button>
              </div>
            </div>
          </div>

          {/* 3. Army Doctrine */}
          <div className="rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Shield className="h-3.5 w-3.5 text-[#D4A351]" />
                Ordu Doktrini
              </h3>
              <span className="text-[10.5px] text-slate-400">
                Süvari &gt; Topçu &gt; Piyade &gt; Süvari (+%10 avantaj)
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
                    className={`rounded-lg border p-3 text-left transition ${
                      isActive
                        ? 'border-[#D4A351] bg-[#D4A351]/12'
                        : 'border-white/[0.07] bg-[#182235] hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                      <span className={isActive ? 'text-[#D4A351]' : 'text-slate-100'}>
                        {def.name}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {isActive ? 'Aktif' : cost > 0 ? `${cost}g` : 'Ücretsiz'}
                      </span>
                    </div>
                    <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-[#0F172A]">
                      <div className="bg-[#10B981]" style={{ width: `${def.infantryPct}%` }} />
                      <div className="bg-sky-400" style={{ width: `${def.cavalryPct}%` }} />
                      <div className="bg-[#D4A351]" style={{ width: `${def.artilleryPct}%` }} />
                    </div>
                    <div className="mt-1.5 text-[10px] leading-snug text-slate-400">{def.effect}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Garrisons & Active Multi-Turn Routes */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Aktif Garnizonlar ({garrisons.length})
                </h3>
                <span className="text-[10px] text-slate-400">Odaklanmak için tıkla</span>
              </div>
              {garrisons.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  Konuşlu ordun yok.
                </div>
              ) : (
                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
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
                        className="flex w-full items-center justify-between rounded-lg border border-white/[0.06] bg-[#182235] px-3 py-2 text-left text-xs transition hover:border-[#D4A351]/50"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Crosshair className="h-3.5 w-3.5 shrink-0 text-[#D4A351]" />
                          <span className="truncate font-medium text-slate-100">
                            {g.isCapital ? `★ ${geo?.nameTr ?? g.id}` : geo?.nameTr ?? g.id}
                          </span>
                        </div>
                        <span className="font-mono font-bold text-[#D4A351]">
                          {g.armies.toLocaleString('tr-TR')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                  <Compass className="h-3.5 w-3.5 text-sky-400" />
                  Otomatik Rotalar ({myRoutes.length})
                </h3>
                {myRoutes.length > 0 && (
                  <button
                    type="button"
                    onClick={onCancelAllRoutes}
                    className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/15 px-2 py-0.5 text-[10px] font-semibold text-rose-200 hover:bg-[#EF4444]/25"
                  >
                    Tümünü İptal Et
                  </button>
                )}
              </div>
              {myRoutes.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  Devam eden çok turlu otomatik rota yok.
                </div>
              ) : (
                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {myRoutes.map((r) => {
                    const fromName = byId[r.currentProvId]?.nameTr ?? r.currentProvId;
                    const destId = r.path[r.path.length - 1] ?? r.currentProvId;
                    const destName = byId[destId]?.nameTr ?? destId;
                    return (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#182235] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-100">
                            {fromName} → <strong className="text-sky-300">{destName}</strong>
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {r.troops.toLocaleString('tr-TR')} asker • {r.path.length} tur
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onCancelRoute(r.id)}
                          title="Rotayı İptal Et"
                          className="rounded p-1 text-slate-400 hover:bg-[#EF4444]/15 hover:text-rose-300"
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
