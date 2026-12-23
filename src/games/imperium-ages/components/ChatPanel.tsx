import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import type { ImperiumGameState } from '../types';
import type { ImperiumChatMessage } from '../multiplayer/protocol';

interface ChatPanelProps {
  messages: ImperiumChatMessage[];
  state?: ImperiumGameState | null;
  onSend: (text: string) => void;
  onClose: () => void;
}

export const ChatPanel: React.FC<ChatPanelProps> = ({ messages, state, onSend, onClose }) => {
  const [input, setInput] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = input.trim();
    if (!clean) return;
    onSend(clean);
    setInput('');
  };

  return (
    <div className="pointer-events-auto flex h-72 w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#080f22]/97 text-xs text-slate-100 shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-800 bg-[#0b152c] px-3.5 py-2">
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
          <MessageSquare className="h-3.5 w-3.5" />
          Oda Sohbeti
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-0.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div ref={listRef} className="flex-1 space-y-1.5 overflow-y-auto p-3">
        {messages.length === 0 ? (
          <div className="py-10 text-center text-[11px] text-slate-500">
            Henüz mesaj yok. Arkadaşlarına mesaj gönder!
          </div>
        ) : (
          messages.map((m) => {
            const nat = state?.nations[m.nationId];
            return (
              <div key={m.id} className="rounded-lg bg-slate-900/80 px-2.5 py-1.5 leading-snug">
                <div className="flex items-center gap-1.5 text-[10px]">
                  {nat && (
                    <span
                      className="h-2 w-2 rounded-full border border-white/40"
                      style={{ backgroundColor: nat.color }}
                    />
                  )}
                  <span className="font-bold text-amber-200">{m.fromName}</span>
                  {nat && <span className="text-slate-500">({nat.name})</span>}
                </div>
                <div className="mt-0.5 break-words text-[11px] text-slate-100">{m.text}</div>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={submit} className="flex gap-1.5 border-t border-slate-800 bg-slate-950/80 p-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={200}
          placeholder="Mesaj yaz..."
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        />
        <button
          type="submit"
          className="flex items-center justify-center rounded-lg bg-amber-400 px-2.5 py-1.5 text-slate-950 transition hover:bg-amber-300"
          title="Gönder"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
};
