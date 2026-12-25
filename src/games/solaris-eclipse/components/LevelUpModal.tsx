import { useEffect } from 'react';
import {
  CircleDot,
  Cpu,
  Crosshair,
  Crown,
  Dices,
  Flame,
  Heart,
  Orbit,
  Shield,
  Sparkles,
  Star,
  Sun,
  Zap,
} from 'lucide-react';
import { coreAudio } from '../../../engine/audio';
import type { CardRarity, UpgradeChoice } from '../types';

interface LevelUpModalProps {
  level: number;
  choices: UpgradeChoice[];
  rerollsLeft: number;
  onChoose: (choice: UpgradeChoice) => void;
  onReroll: () => void;
}

const CARD_RARITY_STYLE: Record<
  CardRarity,
  {
    label: string;
    accent: string;
    badgeCls: string;
    iconBg: string;
    pillCls: string;
    cardBorder: string;
  }
> = {
  common: {
    label: 'YAYGIN',
    accent: '#94A3B8',
    badgeCls: 'bg-slate-500/15 border-slate-400/30 text-slate-300',
    iconBg: 'bg-slate-500/10 border-slate-400/25',
    pillCls: 'bg-slate-500/12 border-slate-400/25 text-slate-200',
    cardBorder: 'border-white/[0.08] hover:border-slate-400/45',
  },
  rare: {
    label: 'NADİR',
    accent: '#38BDF8',
    badgeCls: 'bg-sky-500/15 border-sky-400/35 text-sky-300',
    iconBg: 'bg-sky-500/10 border-sky-400/30 shadow-[0_0_20px_-6px_rgba(56,189,248,0.45)]',
    pillCls: 'bg-sky-500/12 border-sky-400/25 text-sky-300',
    cardBorder: 'border-white/[0.08] hover:border-sky-400/50',
  },
  epic: {
    label: 'EPİK',
    accent: '#8B5CF6',
    badgeCls: 'bg-violet-500/15 border-violet-400/35 text-violet-300',
    iconBg: 'bg-violet-500/12 border-violet-400/35 shadow-[0_0_20px_-6px_rgba(139,92,246,0.5)]',
    pillCls: 'bg-violet-500/15 border-violet-400/30 text-violet-300',
    cardBorder: 'border-white/[0.09] hover:border-violet-400/55',
  },
  legendary: {
    label: 'EFSANEVİ',
    accent: '#F59E0B',
    badgeCls: 'bg-amber-500/15 border-amber-400/40 text-amber-300',
    iconBg: 'bg-amber-500/12 border-amber-400/35 shadow-[0_0_22px_-6px_rgba(245,158,11,0.5)]',
    pillCls: 'bg-amber-500/12 border-amber-400/30 text-amber-300',
    cardBorder: 'border-amber-500/35 hover:border-amber-400/75',
  },
  divine: {
    label: 'İLAHİ',
    accent: '#F59E0B',
    badgeCls: 'bg-amber-500/20 border-amber-400/55 text-amber-200',
    iconBg: 'bg-amber-500/15 border-amber-400/45 shadow-[0_0_26px_-4px_rgba(245,158,11,0.65)]',
    pillCls: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
    cardBorder: 'border-[#F59E0B]/70 shadow-[0_0_32px_-10px_rgba(245,158,11,0.45)] hover:border-amber-300',
  },
};

function CardIcon({ choice, accent }: { choice: UpgradeChoice; accent: string }) {
  const cls = 'w-7 h-7';
  if (choice.rarity === 'divine' || choice.isEvolution) {
    return <Crown className={cls} style={{ color: '#F59E0B' }} />;
  }
  if (choice.spellId === 'orbitals') return <Orbit className={cls} style={{ color: accent }} />;
  if (choice.spellId === 'chain') return <Zap className={cls} style={{ color: accent }} />;
  if (choice.spellId === 'nova' || choice.spellId === 'phoenix' || choice.spellId === 'meteor') {
    return <Flame className={cls} style={{ color: accent }} />;
  }
  if (choice.spellId === 'homing') return <Crosshair className={cls} style={{ color: accent }} />;
  if (choice.spellId === 'aura') return <Shield className={cls} style={{ color: accent }} />;
  if (choice.spellId === 'blackhole') return <CircleDot className={cls} style={{ color: accent }} />;
  if (choice.spellId === 'laser') return <Sun className={cls} style={{ color: accent }} />;
  if (choice.spellId === 'turret') return <Cpu className={cls} style={{ color: accent }} />;
  if (choice.kind === 'heal' || choice.passiveId === 'vitality' || choice.passiveId === 'vampirism') {
    return <Heart className={cls} style={{ color: accent }} />;
  }
  if (choice.kind === 'boon') return <Star className={cls} style={{ color: accent }} />;
  return <Sparkles className={cls} style={{ color: accent }} />;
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
        coreAudio.playUiClick(740);
        onChoose(choices[0]);
      } else if (e.code === 'Digit2' && choices[1]) {
        coreAudio.playUiClick(740);
        onChoose(choices[1]);
      } else if (e.code === 'Digit3' && choices[2]) {
        coreAudio.playUiClick(740);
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
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0B0E17]/74 backdrop-blur-[5px] p-5 sm:p-8">
      <div className="w-full max-w-[920px]">
        {/* Header */}
        <div className="text-center mb-7">
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-white uppercase">
            Gücünü Yükselt
          </h2>
          <div className="text-xs font-mono tracking-[0.2em] text-slate-400 uppercase mt-1.5">
            SEVİYE {level} • BİR KART SEÇ
          </div>
        </div>

        {/* 3 Clean Flat Vertical Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
          {choices.map((c, idx) => {
            const st = CARD_RARITY_STYLE[c.rarity];
            const isPrimaryCta = c.rarity === 'divine' || Boolean(c.isEvolution);
            const levelText =
              c.nextLevel !== undefined
                ? c.currentLevel === 0
                  ? 'Yeni'
                  : `Sv. ${c.nextLevel}/5`
                : c.isEvolution
                  ? 'Evrim'
                  : 'Nimet';

            return (
              <div
                key={c.id}
                onClick={() => {
                  coreAudio.playUiClick(isPrimaryCta ? 900 : 720);
                  onChoose(c);
                }}
                onMouseEnter={() => coreAudio.playUiHover()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    coreAudio.playUiClick(isPrimaryCta ? 900 : 720);
                    onChoose(c);
                  }
                }}
                className={`group relative rounded-xl bg-[#121726]/95 border ${st.cardBorder} overflow-hidden transition-all duration-150 hover:-translate-y-1 cursor-pointer flex flex-col justify-between min-h-[320px]`}
              >
                {/* Thin Top Rarity Accent Bar */}
                <div className="h-[3px] w-full shrink-0" style={{ backgroundColor: st.accent }} />

                <div className="p-5 flex-1 flex flex-col">
                  {/* Top Row: Rarity Badge & Mono Level */}
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold tracking-wider uppercase ${st.badgeCls}`}
                    >
                      {c.isEvolution ? 'İLAHİ EVRİM' : st.label}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {levelText}
                    </span>
                  </div>

                  {/* Center Icon Tile */}
                  <div className="my-5 flex justify-center">
                    <div
                      className={`w-16 h-16 rounded-2xl border flex items-center justify-center transition-transform duration-150 group-hover:scale-105 ${st.iconBg}`}
                    >
                      <CardIcon choice={c} accent={st.accent} />
                    </div>
                  </div>

                  {/* Title + Stat Pill + Concise Description */}
                  <div className="text-center flex-1 flex flex-col items-center">
                    <h3 className="font-display text-lg font-bold text-white leading-snug">
                      {c.title}
                    </h3>

                    {c.tags.length > 0 && (
                      <div
                        className={`mt-2 inline-flex flex-wrap items-center justify-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium ${st.pillCls}`}
                      >
                        {c.tags.slice(0, 2).join(' • ')}
                      </div>
                    )}

                    <p className="mt-3 text-xs text-slate-400 leading-relaxed line-clamp-3">
                      {c.shortSummary}
                    </p>

                    {c.synergyHint && (
                      <div className="mt-2 text-[11px] text-amber-300/85 font-medium">
                        {c.synergyHint}
                      </div>
                    )}
                  </div>

                  {/* Bottom Flat Select Button */}
                  <div className="mt-5 pt-2">
                    <div
                      className={`w-full py-2.5 rounded-lg text-center text-xs font-bold tracking-wide transition flex items-center justify-center gap-2 ${
                        isPrimaryCta
                          ? 'bg-[#F59E0B] group-hover:bg-amber-400 text-[#0B0E17]'
                          : 'bg-white/[0.05] group-hover:bg-white/[0.11] border border-white/[0.08] text-slate-100'
                      }`}
                    >
                      <span>Seç</span>
                      <span
                        className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                          isPrimaryCta ? 'bg-black/15 text-[#0B0E17]' : 'bg-black/35 text-slate-400'
                        }`}
                      >
                        {idx + 1}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Minimal Reroll Control */}
        {rerollsLeft > 0 && (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => {
                coreAudio.playUiClick(680);
                onReroll();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#121726]/90 hover:bg-[#192033] border border-white/[0.1] text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
            >
              <Dices className="w-3.5 h-3.5 text-amber-400" />
              Kartları Yenile (R) • <span className="font-mono text-amber-300">{rerollsLeft}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
