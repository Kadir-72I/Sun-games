import { useEffect } from 'react';
import {
  Sparkles,
  Crown,
  Zap,
  Flame,
  Shield,
  Crosshair,
  Orbit,
  Sun,
  Dices,
  Star,
  Cpu,
  CircleDot,
  Heart,
} from 'lucide-react';
import { coreAudio } from '../../../engine/audio';
import { RARITY_META } from '../data';
import type { UpgradeChoice } from '../types';

interface LevelUpModalProps {
  level: number;
  choices: UpgradeChoice[];
  rerollsLeft: number;
  onChoose: (choice: UpgradeChoice) => void;
  onReroll: () => void;
}

function CardIcon({ choice }: { choice: UpgradeChoice }) {
  const cls = 'w-6 h-6';
  if (choice.rarity === 'divine' || choice.isEvolution) {
    return <Crown className={`${cls} text-yellow-200`} />;
  }
  if (choice.spellId === 'orbitals') return <Orbit className={cls} style={{ color: choice.color }} />;
  if (choice.spellId === 'chain') return <Zap className={cls} style={{ color: choice.color }} />;
  if (choice.spellId === 'nova' || choice.spellId === 'phoenix')
    return <Flame className={cls} style={{ color: choice.color }} />;
  if (choice.spellId === 'homing') return <Crosshair className={cls} style={{ color: choice.color }} />;
  if (choice.spellId === 'aura') return <Shield className={cls} style={{ color: choice.color }} />;
  if (choice.spellId === 'blackhole') return <CircleDot className={cls} style={{ color: choice.color }} />;
  if (choice.spellId === 'laser') return <Sun className={cls} style={{ color: choice.color }} />;
  if (choice.spellId === 'turret') return <Cpu className={cls} style={{ color: choice.color }} />;
  if (choice.kind === 'heal' || choice.passiveId === 'vitality' || choice.passiveId === 'vampirism') {
    return <Heart className={cls} style={{ color: choice.color }} />;
  }
  if (choice.kind === 'boon') return <Star className={cls} style={{ color: choice.color }} />;
  return <Sparkles className={cls} style={{ color: choice.color }} />;
}

export function LevelUpModal({
  level,
  choices,
  rerollsLeft,
  onChoose,
  onReroll,
}: LevelUpModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Digit1' && choices[0]) {
        coreAudio.playUiClick(760);
        onChoose(choices[0]);
      } else if (e.code === 'Digit2' && choices[1]) {
        coreAudio.playUiClick(760);
        onChoose(choices[1]);
      } else if (e.code === 'Digit3' && choices[2]) {
        coreAudio.playUiClick(760);
        onChoose(choices[2]);
      } else if (e.code === 'KeyR' && rerollsLeft > 0) {
        coreAudio.playUiClick(680);
        onReroll();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choices, rerollsLeft, onChoose, onReroll]);

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/78 backdrop-blur-md p-6">
      <div className="w-full max-w-4xl">
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-xs font-bold tracking-widest mb-2.5">
            <Sparkles className="w-4 h-4" />
            SEVİYE {level} • KART SEÇ
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
            Gücünü Yükselt
          </h2>
          <p className="text-xs text-amber-100/60 mt-1">
            Hızlı seçim: <span className="font-mono-num text-amber-300">1 / 2 / 3</span>
            {rerollsLeft > 0 && (
              <>
                {' '}• Yenile: <span className="font-mono-num text-amber-300">R</span>
              </>
            )}
          </p>
        </div>

        {/* 1-Second Scannable 5-Tier Rarity Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {choices.map((c, idx) => {
            const rMeta = RARITY_META[c.rarity];
            const isDivine = c.rarity === 'divine';
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  coreAudio.playUiClick(isDivine ? 960 : c.rarity === 'legendary' ? 860 : 740);
                  onChoose(c);
                }}
                onMouseEnter={() => coreAudio.playUiHover()}
                className={`group relative text-left rounded-3xl p-5 border-2 bg-gradient-to-b ${rMeta.bg} ${rMeta.border} transition-all duration-200 hover:-translate-y-1.5 cursor-pointer flex flex-col justify-between min-h-[255px] overflow-hidden`}
              >
                {isDivine && (
                  <div className="pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full bg-yellow-300/20 blur-2xl animate-pulse" />
                )}

                <div>
                  {/* Top Row: Rarity Pill + Level Tag + Hotkey */}
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <span
                      className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-extrabold tracking-wider ${rMeta.badgeBg}`}
                    >
                      {rMeta.label}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {c.nextLevel !== undefined && (
                        <span className="px-2 py-0.5 rounded-md bg-black/50 font-mono-num text-[11px] font-bold text-amber-200">
                          {c.currentLevel === 0 ? 'YENİ' : `Sv.${c.currentLevel}→${c.nextLevel}`}
                        </span>
                      )}
                      <span className="w-6 h-6 rounded-md bg-white/10 border border-white/15 font-mono-num text-xs font-bold text-amber-100 flex items-center justify-center">
                        {idx + 1}
                      </span>
                    </div>
                  </div>

                  {/* Icon + Title + Crisp 1-line summary */}
                  <div className="flex items-center gap-3 mb-3">
                    <div
                      className="w-12 h-12 rounded-2xl flex items-center justify-center border shrink-0"
                      style={{
                        background: `radial-gradient(circle, ${c.color}42, transparent)`,
                        borderColor: `${c.color}80`,
                      }}
                    >
                      <CardIcon choice={c} />
                    </div>
                    <h3 className="font-display text-lg font-extrabold text-white leading-tight group-hover:text-amber-200 transition">
                      {c.title}
                    </h3>
                  </div>

                  <p className="text-xs text-amber-100/80 font-medium leading-snug mb-3.5">
                    {c.shortSummary}
                  </p>

                  {/* Instant-read Colored Stat Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {c.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-1 rounded-lg bg-black/45 border border-white/15 text-[11px] font-bold"
                        style={{ color: isDivine ? '#fef08a' : rMeta.color }}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Compact Evolution / Synergy Footer */}
                <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-amber-300/90 truncate">
                    {c.synergyHint ?? (c.kind === 'boon' ? 'Özel Nimet Kartı' : 'Anında Etki')}
                  </span>
                  <span className="text-xs font-extrabold text-amber-200 group-hover:translate-x-1 transition-transform shrink-0">
                    AL →
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Reroll Action Bar */}
        <div className="mt-5 flex items-center justify-center">
          <button
            type="button"
            disabled={rerollsLeft <= 0}
            onClick={() => {
              coreAudio.playUiClick(680);
              onReroll();
            }}
            className={`inline-flex items-center gap-2.5 px-5 py-2.5 rounded-2xl border text-xs font-bold transition ${
              rerollsLeft > 0
                ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/50 text-amber-200 cursor-pointer'
                : 'bg-white/5 border-white/10 text-amber-100/35 cursor-not-allowed'
            }`}
          >
            <Dices className="w-4 h-4 text-amber-400" />
            {rerollsLeft > 0
              ? `Kartları Yenile (R) • Kalan Hak: ${rerollsLeft}`
              : 'Yenileme Hakkı Yok (Güneş Ocağı’ndan Kader Zarı aç)'}
          </button>
        </div>
      </div>
    </div>
  );
}
