import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Compass, ScrollText, Swords } from 'lucide-react';
import type { ImperiumGameState } from '../types';
import { getWorldMap } from '../worldMap';
import { NationFlag } from './NationFlag';

interface RightStatusDockProps {
  state: ImperiumGameState;
  stateVersion?: number;
  onOpenPeace: (warId: string) => void;
  onFocusProvince: (provId: string) => void;
}

export const RightStatusDock: React.FC<RightStatusDockProps> = React.memo(({
  state,
  stateVersion = 0,
  onOpenPeace,
  onFocusProvince,
}) => {
  const [collapsed, setCollapsed] = useState(true);
  const [tab, setTab] = useState<'wars' | 'routes' | 'news'>('wars');

  const { byId } = getWorldMap();
  const playerId = state.playerNationId;
  const { myWars, myRoutes, news } = useMemo(() => {
    return {
      myWars: state.wars.filter((w) => w.attackerId === playerId || w.defenderId === playerId),
      myRoutes: (state.armyRoutes ?? []).filter((r) => r.nationId === playerId),
      news: state.newsFeed.slice(0, 12),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, stateVersion, playerId]);

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        title="Aktif Savaşlar, Rotalar ve Haberleri Genişlet"
        className="pointer-events-auto absolute right-4 top-3 z-20 flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#131B2E]/95 px-3 py-1.5 text-[11px] font-semibold text-slate-200 shadow-lg backdrop-blur-md transition hover:border-[#D4A351]/40 hover:text-white"
      >
        <Swords className={`h-3.5 w-3.5 ${myWars.length > 0 ? 'text-[#EF4444]' : 'text-slate-400'}`} />
        <span>
          {myWars.length > 0
            ? `Aktif Savaşlar (${myWars.length})`
            : myRoutes.length > 0
              ? `Aktif Rotalar (${myRoutes.length})`
              : 'Savaş & Haberler'}
        </span>
        {myWars.length > 0 && myRoutes.length > 0 && (
          <span className="font-mono text-[10px] text-[#D4A351]">• {myRoutes.length} Rota</span>
        )}
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </button>
    );
  }

  return (
    <div className="pointer-events-auto absolute right-4 top-3 z-20 w-[268px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-white/[0.08] bg-[#131B2E]/95 text-xs text-slate-100 shadow-xl backdrop-blur-md">
      {/* Header Tabs */}
      <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#0F172A]/80 px-2 py-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setTab('wars');
              setCollapsed(false);
            }}
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
              tab === 'wars' && !collapsed
                ? 'bg-[#EF4444]/15 text-[#EF4444]'
                : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
            }`}
          >
            <Swords className="h-3 w-3" />
            Savaş ({myWars.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('routes');
              setCollapsed(false);
            }}
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
              tab === 'routes' && !collapsed
                ? 'bg-[#D4A351]/15 text-[#D4A351]'
                : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
            }`}
          >
            <Compass className="h-3 w-3" />
            Rota ({myRoutes.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('news');
              setCollapsed(false);
            }}
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
              tab === 'news' && !collapsed
                ? 'bg-white/[0.09] text-white'
                : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
            }`}
          >
            <ScrollText className="h-3 w-3" />
            Haber
          </button>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="rounded-md p-1 text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
          title={collapsed ? 'Genişlet' : 'Daralt'}
        >
          {collapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Body */}
      {!collapsed && (
        <div className="max-h-52 space-y-1.5 overflow-y-auto p-2.5">
          {tab === 'wars' && (
            myWars.length === 0 ? (
              <div className="py-3 text-center text-[11px] text-slate-400">
                Aktif savaşın yok. Barış dönemi!
              </div>
            ) : (
              myWars.map((w) => {
                const enemyId = w.attackerId === playerId ? w.defenderId : w.attackerId;
                const enemy = state.nations[enemyId];
                const score = w.attackerId === playerId ? Math.round(w.attackerScore) : Math.round(-w.attackerScore);
                const pct = Math.max(5, Math.min(95, 50 + score * 0.5));
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onOpenPeace(w.id)}
                    className="w-full rounded-lg border border-white/[0.06] bg-[#182235] p-2 text-left transition hover:border-[#EF4444]/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 font-semibold text-white">
                        <NationFlag nationId={enemyId} color={enemy?.color ?? '#64748b'} name={enemy?.name} size="xs" />
                        <span className="truncate">{enemy?.name ?? enemyId}</span>
                      </span>
                      <span className={`font-mono text-[11px] font-bold tabular-nums ${score >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}`}>
                        {score >= 0 ? `+${score}` : score}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#0F172A]">
                      <div
                        className="h-full bg-[#D4A351]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })
            )
          )}

          {tab === 'routes' && (
            myRoutes.length === 0 ? (
              <div className="py-3 text-center text-[11px] text-slate-400">
                Yolda olan otomatik ordu rotası yok.
              </div>
            ) : (
              myRoutes.slice(0, 10).map((r) => {
                const fromName = byId[r.currentProvId]?.nameTr ?? r.currentProvId;
                const destId = r.path[r.path.length - 1] ?? r.currentProvId;
                const destName = byId[destId]?.nameTr ?? destId;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onFocusProvince(destId)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#182235] px-2.5 py-1.5 text-left transition hover:border-[#D4A351]/40"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-white">
                        {fromName} → {destName}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                        ⚔ {r.troops.toLocaleString('tr-TR')} • {r.path.length} tur
                      </div>
                    </div>
                  </button>
                );
              })
            )
          )}

          {tab === 'news' && (
            news.map((item, idx) => (
              <div
                key={`${item.turn}-${idx}`}
                className={`rounded-lg border px-2 py-1.5 text-[11px] leading-snug ${
                  item.tone === 'war'
                    ? 'border-[#EF4444]/25 bg-[#EF4444]/10 text-rose-100'
                    : item.tone === 'peace'
                      ? 'border-[#10B981]/25 bg-[#10B981]/10 text-emerald-100'
                      : 'border-white/[0.06] bg-[#182235] text-slate-200'
                }`}
              >
                <span className="mr-1 font-mono text-[9px] font-bold text-[#D4A351]">T{item.turn}</span>
                {item.text}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
});
