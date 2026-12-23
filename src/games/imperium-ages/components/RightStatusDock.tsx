import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Compass, ScrollText, Swords } from 'lucide-react';
import type { ImperiumGameState } from '../types';
import { getWorldMap } from '../worldMap';
import { NationFlag } from './NationFlag';

interface RightStatusDockProps {
  state: ImperiumGameState;
  onOpenPeace: (warId: string) => void;
  onFocusProvince: (provId: string) => void;
}

export const RightStatusDock: React.FC<RightStatusDockProps> = ({
  state,
  onOpenPeace,
  onFocusProvince,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState<'wars' | 'routes' | 'news'>('wars');

  const { byId } = getWorldMap();
  const playerId = state.playerNationId;
  const myWars = state.wars.filter((w) => w.attackerId === playerId || w.defenderId === playerId);
  const myRoutes = (state.armyRoutes ?? []).filter((r) => r.nationId === playerId);
  const news = state.newsFeed.slice(0, 12);

  return (
    <div className="pointer-events-auto absolute right-3 top-14 z-20 w-[268px] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-amber-400/35 bg-[#081024]/95 text-xs text-slate-100 shadow-2xl backdrop-blur-md">
      {/* Header Tabs */}
      <div className="flex items-center justify-between border-b border-amber-400/20 bg-[#0b152c] px-2 py-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setTab('wars');
              setCollapsed(false);
            }}
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
              tab === 'wars' && !collapsed
                ? 'bg-rose-500/25 text-rose-100 ring-1 ring-rose-400/40'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Swords className="h-3 w-3 text-rose-400" />
            Savaş ({myWars.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('routes');
              setCollapsed(false);
            }}
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
              tab === 'routes' && !collapsed
                ? 'bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/40'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Compass className="h-3 w-3 text-sky-400" />
            Rota ({myRoutes.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('news');
              setCollapsed(false);
            }}
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
              tab === 'news' && !collapsed
                ? 'bg-amber-400/25 text-amber-100 ring-1 ring-amber-400/40'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <ScrollText className="h-3 w-3 text-amber-300" />
            Haber
          </button>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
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
                    className="w-full rounded-xl border border-rose-500/30 bg-slate-950/75 p-2 text-left transition hover:border-rose-400/60 hover:bg-slate-900"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 font-semibold text-white">
                        <NationFlag nationId={enemyId} color={enemy?.color ?? '#64748b'} name={enemy?.name} size="xs" />
                        <span className="truncate">{enemy?.name ?? enemyId}</span>
                      </span>
                      <span className={`font-mono text-[11px] font-bold ${score >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {score >= 0 ? `+${score}` : score}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-rose-950">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-amber-300"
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
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-sky-500/25 bg-slate-950/75 px-2.5 py-1.5 text-left transition hover:border-sky-400/55"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-sky-100">
                        {fromName} → {destName}
                      </div>
                      <div className="text-[10px] text-slate-400">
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
                    ? 'border-rose-500/25 bg-rose-950/20 text-rose-100'
                    : item.tone === 'peace'
                      ? 'border-emerald-500/25 bg-emerald-950/20 text-emerald-100'
                      : 'border-slate-800 bg-slate-950/60 text-slate-200'
                }`}
              >
                <span className="mr-1 font-mono text-[9px] font-bold text-amber-300">T{item.turn}</span>
                {item.text}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
