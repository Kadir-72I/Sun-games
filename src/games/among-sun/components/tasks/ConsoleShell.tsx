import React, { useEffect } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { amongAudio } from '../../audio';

export type ConsoleTheme = 'steel' | 'beige' | 'gold' | 'teal' | 'alarm';

export interface ConsoleShellProps {
  title: string;
  subtitle?: string;
  theme?: ConsoleTheme;
  isSabotage?: boolean;
  done?: boolean;
  hazardTop?: boolean;
  maxWidthClass?: string;
  onClose: () => void;
  children: React.ReactNode;
}

/** Realistic slotted metal screw SVG for the 4 corners of every industrial machine console */
export const SlottedScrew: React.FC<{ angle?: number; className?: string }> = ({
  angle = 35,
  className = '',
}) => (
  <svg
    viewBox="0 0 24 24"
    className={`h-4 w-4 shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.75)] ${className}`}
    aria-hidden="true"
  >
    <defs>
      <radialGradient id="screwMetal" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#9aa7b5" />
        <stop offset="55%" stopColor="#5e6b79" />
        <stop offset="100%" stopColor="#2c3540" />
      </radialGradient>
    </defs>
    <circle cx="12" cy="12" r="10" fill="url(#screwMetal)" stroke="#151B22" strokeWidth="2.2" />
    <g transform={`rotate(${angle} 12 12)`}>
      <rect x="4.5" y="10.4" width="15" height="3.2" rx="1.2" fill="#18202A" />
      <line x1="5.5" y1="13.8" x2="18.5" y2="13.8" stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" />
    </g>
  </svg>
);

const THEME_STYLES: Record<
  ConsoleTheme,
  {
    outerBg: string;
    innerBg: string;
    plateBg: string;
    plateText: string;
    borderAccent: string;
  }
> = {
  steel: {
    outerBg: 'linear-gradient(180deg, #566372 0%, #44505E 52%, #353F4B 100%)',
    innerBg: 'linear-gradient(180deg, #2C3540 0%, #232B34 100%)',
    plateBg: 'linear-gradient(180deg, #647384 0%, #485463 100%)',
    plateText: 'text-[#F1F5F9]',
    borderAccent: '#151B22',
  },
  beige: {
    outerBg: 'linear-gradient(180deg, #BDB29E 0%, #A79C88 55%, #8E836F 100%)',
    innerBg: 'linear-gradient(180deg, #9C917D 0%, #867B68 100%)',
    plateBg: 'linear-gradient(180deg, #C9BFAB 0%, #A89E8B 100%)',
    plateText: 'text-[#1E242B]',
    borderAccent: '#1B1F24',
  },
  gold: {
    outerBg: 'linear-gradient(180deg, #746C5C 0%, #5B5447 55%, #464036 100%)',
    innerBg: 'linear-gradient(180deg, #34302A 0%, #26231F 100%)',
    plateBg: 'linear-gradient(180deg, #8A806C 0%, #645C4D 100%)',
    plateText: 'text-[#FEF3C7]',
    borderAccent: '#151B22',
  },
  teal: {
    outerBg: 'linear-gradient(180deg, #4B666C 0%, #384F55 55%, #2B3D42 100%)',
    innerBg: 'linear-gradient(180deg, #1E3136 0%, #152428 100%)',
    plateBg: 'linear-gradient(180deg, #5A7B82 0%, #3E585E 100%)',
    plateText: 'text-[#E6FFFA]',
    borderAccent: '#121B1E',
  },
  alarm: {
    outerBg: 'linear-gradient(180deg, #565C66 0%, #424954 55%, #313740 100%)',
    innerBg: 'linear-gradient(180deg, #272D36 0%, #1E232B 100%)',
    plateBg: 'linear-gradient(180deg, #636B78 0%, #474F5B 100%)',
    plateText: 'text-[#FEF2F2]',
    borderAccent: '#151B22',
  },
};

export const ConsoleShell: React.FC<ConsoleShellProps> = ({
  title,
  theme = 'steel',
  isSabotage = false,
  done = false,
  hazardTop = false,
  maxWidthClass = 'max-w-[540px]',
  onClose,
  children,
}) => {
  // ESC key closes console cleanly anytime
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        amongAudio.playClick();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const st = THEME_STYLES[theme];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#04070D]/80 p-3 sm:p-4 backdrop-blur-[3px] select-none"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          amongAudio.playClick();
          onClose();
        }
      }}
    >
      <div
        className={`relative w-full ${maxWidthClass} rounded-2xl p-2.5 sm:p-3 shadow-[0_28px_80px_rgba(0,0,0,0.85)]`}
        style={{
          background: st.outerBg,
          border: `3.5px solid ${st.borderAccent}`,
          boxShadow:
            '0 26px 70px rgba(0,0,0,0.85), inset 0 2px 0 rgba(255,255,255,0.26), inset 0 -3px 0 rgba(0,0,0,0.45)',
        }}
      >
        {/* Optional top hazard stripe accent (e.g. Empty Chute / Lights Breaker) */}
        {hazardTop && (
          <div
            className="pointer-events-none absolute inset-x-3 top-1.5 h-2.5 rounded-sm border border-[#151B22]"
            style={{
              backgroundImage:
                'repeating-linear-gradient(-45deg, #D8A62E 0px, #D8A62E 9px, #1E242B 9px, #1E242B 18px)',
            }}
          />
        )}

        {/* 4 Corner Slotted Metal Screws */}
        <div className="pointer-events-none absolute left-2 top-2 z-20">
          <SlottedScrew angle={28} />
        </div>
        <div className="pointer-events-none absolute right-2 top-2 z-20">
          <SlottedScrew angle={-42} />
        </div>
        <div className="pointer-events-none absolute bottom-2 left-2 z-20">
          <SlottedScrew angle={64} />
        </div>
        <div className="pointer-events-none absolute bottom-2 right-2 z-20">
          <SlottedScrew angle={15} />
        </div>

        {/* Riveted Metal Top Nameplate + Heavy Mechanical Close Button */}
        <div className="relative z-10 mb-2.5 flex items-center justify-between gap-2 px-5 pt-0.5">
          {/* Status LED on left */}
          <div className="flex items-center gap-2">
            <span
              className={`h-3.5 w-3.5 rounded-full border-2 border-[#151B22] transition-all ${
                done
                  ? 'bg-[#34D399] shadow-[0_0_12px_#34D399]'
                  : isSabotage
                    ? 'bg-[#EF4444] shadow-[0_0_10px_#EF4444] animate-pulse'
                    : 'bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]'
              }`}
            />
          </div>

          {/* Center Riveted Nameplate */}
          <div
            className={`relative flex items-center gap-2 rounded-lg border-2 border-[#151B22] px-4 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_2px_4px_rgba(0,0,0,0.45)] ${st.plateText}`}
            style={{ background: st.plateBg }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#18202A]/70" />
            <h2 className="font-display text-xs sm:text-sm font-black tracking-[0.12em] uppercase">
              {title}
            </h2>
            <span className="h-1.5 w-1.5 rounded-full bg-[#18202A]/70" />
          </div>

          {/* Heavy Mechanical Red-Grey Close Button */}
          <button
            type="button"
            onClick={() => {
              amongAudio.playClick();
              onClose();
            }}
            aria-label="Kapat (ESC)"
            title="Kapat (ESC)"
            className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[#151B22] bg-gradient-to-b from-[#C94B4B] to-[#8F2B2B] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_0_#151B22] transition active:translate-y-0.5 active:shadow-none hover:brightness-110 cursor-pointer"
          >
            <X className="h-4 w-4 stroke-[3]" />
          </button>
        </div>

        {/* Recessed Inner Brushed Steel Cavity */}
        <div
          className="relative overflow-hidden rounded-xl border-2 border-[#151B22] p-3 sm:p-4 text-slate-100"
          style={{
            background: st.innerBg,
            boxShadow:
              'inset 0 4px 12px rgba(0,0,0,0.6), inset 0 -1px 0 rgba(255,255,255,0.12)',
          }}
        >
          {children}

          {/* ~0.65s Green TAMAMLANDI ✓ LED Celebration Overlay */}
          {done && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#06130E]/74 backdrop-blur-[2px]">
              <div className="flex items-center gap-3 rounded-xl border-[3px] border-[#151B22] bg-gradient-to-b from-[#166534] to-[#0D3F22] px-6 py-3.5 text-base sm:text-lg font-black tracking-[0.1em] text-[#A7F3D0] shadow-[0_0_40px_rgba(52,211,153,0.6),inset_0_1px_0_rgba(255,255,255,0.35)]">
                <span className="h-3.5 w-3.5 rounded-full border border-[#062414] bg-[#4ADE80] shadow-[0_0_14px_#4ADE80]" />
                <CheckCircle2 className="h-5 w-5 text-[#6EE7B7]" />
                <span>TAMAMLANDI ✓</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
