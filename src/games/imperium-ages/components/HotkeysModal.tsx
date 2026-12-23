import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface HotkeysModalProps {
  onClose: () => void;
}

const SHORTCUTS: { key: string; desc: string }[] = [
  { key: 'W A S D / Oklar', desc: 'Haritada kamera hareketi' },
  { key: 'Fare Tekerleği', desc: 'Haritayı yakınlaştır / uzaklaştır' },
  { key: 'Space', desc: 'Sonraki Tura Geç' },
  { key: 'M', desc: 'Seçili şehirdeki orduyu yürütme modunu aç / kapat' },
  { key: 'R', desc: 'Seçili şehirde kaydırmalı Asker Bas barını aç' },
  { key: 'I', desc: 'Seçili şehirde kaydırmalı Yatırım Yap barını aç' },
  { key: 'Sağ Tık', desc: 'Seçili orduyu uzak şehre otomatik rotayla gönder' },
  { key: 'Enter', desc: 'Açık kaydırmalı barı (Yürüt / Bas / Yatır) onayla' },
  { key: 'Esc', desc: 'Açık barı veya pencereyi kapat' },
  { key: '1 – 5', desc: 'Harita modlarını değiştir (Siyasi, Diplomasi, Ekonomi, Kaynak, İsyan)' },
  { key: 'H', desc: 'Bu kısayol rehberini aç / kapat' },
];

export const HotkeysModal: React.FC<HotkeysModalProps> = ({ onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
    <div className="w-full max-w-md overflow-hidden rounded-2xl border border-amber-400/45 bg-[#081024] text-slate-100 shadow-2xl">
      <div className="flex items-center justify-between border-b border-amber-400/20 bg-[#0b152c] px-4 py-3">
        <div className="flex items-center gap-2 font-serif text-base font-bold text-amber-100">
          <Keyboard className="h-4 w-4 text-amber-400" />
          Klavye Kısayolları
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="space-y-1.5 p-4">
        {SHORTCUTS.map((s) => (
          <div
            key={s.key}
            className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs"
          >
            <kbd className="rounded border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-200">
              {s.key}
            </kbd>
            <span className="text-right text-slate-300">{s.desc}</span>
          </div>
        ))}
      </div>
    </div>
  </div>
);
