import React from 'react';
import { Check, Globe2, Minus, Scale, ShieldAlert, X } from 'lucide-react';
import { getFocusModifiers } from '../expansionEngine';
import type { ImperiumGameState } from '../types';
import { NationFlag } from './NationFlag';

interface GlobalCouncilModalProps {
  state: ImperiumGameState;
  onVote: (vote: 'for' | 'against' | 'abstain') => void;
  onClose: () => void;
}

export const GlobalCouncilModal: React.FC<GlobalCouncilModalProps> = ({
  state,
  onVote,
  onClose,
}) => {
  const session = state.councilSession;
  const activeEffects = (state.activeCouncilEffects ?? []).filter((e) => e.untilTurn > state.turn);
  const player = state.nations[state.playerNationId];
  const hasDoubleVote = player ? getFocusModifiers(player).councilDoubleVote : false;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-sky-400/45 bg-[#081024] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-sky-400/20 bg-[#0b1732] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-400/40 bg-sky-500/20 text-sky-300">
              <Globe2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-serif text-base font-bold text-sky-100">
                Küresel Konsey (Büyük Güçler Meclisi)
              </h2>
              <p className="text-[11px] text-slate-400">
                Uluslararası yaptırımlar, nükleer antlaşmalar ve küresel ticaret kararları
                {hasDoubleVote ? ' • Çift Oy Ağırlığın Aktif (2x)!' : ''}
              </p>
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

        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
          {/* Active Voting Session */}
          {session && !session.resolved ? (
            <div className="rounded-2xl border border-amber-400/45 bg-gradient-to-b from-amber-500/10 to-slate-950/85 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  <Scale className="h-3 w-3" />
                  Aktif Oylama
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  Son Tur: {session.expiresTurn} ({Math.max(1, session.expiresTurn - state.turn)} tur kaldı)
                </span>
              </div>

              <h3 className="mt-2 font-serif text-lg font-bold text-white">{session.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">{session.description}</p>

              {session.targetNationId && state.nations[session.targetNationId] && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-950/30 px-3 py-2">
                  <NationFlag
                    nationId={session.targetNationId}
                    color={state.nations[session.targetNationId].color}
                    name={state.nations[session.targetNationId].name}
                    size="sm"
                  />
                  <span className="text-xs font-bold text-rose-200">
                    Hedef Devlet: {state.nations[session.targetNationId].name}
                  </span>
                </div>
              )}

              <div className="mt-4 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onVote('for')}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
                >
                  <Check className="h-4 w-4" />
                  EVET OYU {hasDoubleVote ? '(2x)' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => onVote('against')}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-rose-500 py-2.5 text-xs font-extrabold text-white transition hover:bg-rose-400"
                >
                  <X className="h-4 w-4" />
                  HAYIR OYU {hasDoubleVote ? '(2x)' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => onVote('abstain')}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold text-slate-200 transition hover:bg-slate-800"
                >
                  <Minus className="h-4 w-4" />
                  Çekimser
                </button>
              </div>
            </div>
          ) : session && session.resolved ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 text-xs">
              <div className="font-bold text-slate-200">Son Oylama Sonucu: {session.title}</div>
              <div className="mt-1 flex items-center gap-3">
                <span className={session.passed ? 'font-bold text-emerald-300' : 'font-bold text-rose-300'}>
                  {session.passed ? 'KABUL EDİLDİ' : 'REDDEDİLDİ'}
                </span>
                <span className="font-mono text-slate-400">
                  Evet: {session.votesFor.length} • Hayır: {session.votesAgainst.length}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-center text-xs text-slate-400">
              Şu an açık oylama yok. Küresel Konsey 14. turdan itibaren her 18 turda bir büyük güçlerle toplanır.
            </div>
          )}

          {/* Active Enacted Resolutions */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
              <ShieldAlert className="h-4 w-4" />
              Yürürlükteki Küresel Kararlar ({activeEffects.length})
            </div>
            {activeEffects.length === 0 ? (
              <p className="text-xs text-slate-500">Şu an yürürlükte olan uluslararası yaptırım veya anlaşma yok.</p>
            ) : (
              <div className="space-y-2">
                {activeEffects.map((ef, idx) => (
                  <div
                    key={`${ef.kind}:${idx}`}
                    className="flex items-center justify-between rounded-lg border border-sky-500/25 bg-slate-950/75 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-slate-100">{ef.label}</span>
                    <span className="font-mono text-[11px] text-sky-300">
                      {ef.untilTurn - state.turn} tur kaldı
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
