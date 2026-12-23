import React from 'react';
import { ScrollText } from 'lucide-react';
import type { HistoricalEvent, HistoricalEventChoice } from '../types';

interface EventModalProps {
  event: HistoricalEvent;
  onChoose: (choice: HistoricalEventChoice) => void;
}

export const EventModal: React.FC<EventModalProps> = ({ event, onChoose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-amber-400/45 bg-[#091226] p-6 text-slate-100 shadow-[0_0_50px_rgba(251,191,36,0.2)]">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-400/15 text-amber-300">
            <ScrollText className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
              Tarihsel Devlet Olayı
            </div>
            <h2 className="font-serif text-xl font-bold text-amber-100">{event.title}</h2>
          </div>
        </div>

        <p className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-sm leading-relaxed text-slate-200">
          {event.description}
        </p>

        <div className="mt-5 space-y-2.5">
          {event.choices.map((choice, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onChoose(choice)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-slate-900/90 px-4 py-3 text-left transition hover:border-amber-300 hover:bg-amber-400/15"
            >
              <span className="text-sm font-bold text-white">{choice.label}</span>
              <span className="shrink-0 rounded-lg bg-amber-400/15 px-2.5 py-1 text-xs font-semibold text-amber-200">
                {choice.effectText}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
