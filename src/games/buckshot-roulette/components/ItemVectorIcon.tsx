import React from 'react';
import type { ItemId, ShellType } from '../types';

export const ShellBadgeIcon: React.FC<{
  type: ShellType;
  size?: 'sm' | 'md' | 'lg';
  spent?: boolean;
}> = ({ type, size = 'md', spent = false }) => {
  const dims =
    size === 'lg' ? 'w-9 h-20' : size === 'sm' ? 'w-4 h-9' : 'w-6 h-14';
  const isLive = type === 'live';

  return (
    <div
      className={`relative inline-flex flex-col justify-end rounded-t-sm overflow-hidden select-none transition-transform ${dims} ${
        spent ? 'opacity-55 rotate-12' : 'shadow-[0_6px_14px_rgba(0,0,0,0.75)]'
      }`}
      title={isLive ? 'DOLU FİŞEK (Kırmızı)' : 'BOŞ FİŞEK (Mavi)'}
    >
      {/* Crimped top fold */}
      <div
        className={`h-[12%] w-full border-b border-black/40 ${
          isLive ? 'bg-red-900' : 'bg-sky-950'
        }`}
      />
      {/* Ribbed plastic hull */}
      <div
        className={`relative flex-1 w-full border-x ${
          isLive
            ? 'bg-gradient-to-r from-red-800 via-red-600 to-red-900 border-red-400/30'
            : 'bg-gradient-to-r from-slate-800 via-sky-700 to-slate-900 border-sky-400/30'
        }`}
      >
        <div className="absolute inset-y-0 left-[22%] w-[16%] bg-white/15" />
        {size === 'lg' && (
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center font-mono text-[8px] font-black tracking-tighter text-white/85">
            12G
          </div>
        )}
      </div>
      {/* High-brass base */}
      <div className="h-[26%] w-full bg-gradient-to-r from-amber-700 via-yellow-400 to-amber-800 border-t border-amber-950/70" />
      <div className="h-[6%] w-full bg-amber-900 border-t border-black/50" />
    </div>
  );
};

export const ItemVectorIcon: React.FC<{
  itemId: ItemId;
  className?: string;
}> = ({ itemId, className = 'w-10 h-10' }) => {
  switch (itemId) {
    case 'magnifying_glass':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <circle cx="27" cy="27" r="16" stroke="#38bdf8" strokeWidth="4" fill="#0c4a6e" fillOpacity="0.45" />
          <path d="M19 21 A10 10 0 0 1 31 17" stroke="#bae6fd" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="39" y1="39" x2="55" y2="55" stroke="#a16207" strokeWidth="7" strokeLinecap="round" />
          <line x1="39" y1="39" x2="55" y2="55" stroke="#facc15" strokeWidth="2" strokeLinecap="round" />
          <circle cx="27" cy="27" r="4" fill="#ef4444" opacity="0.85" />
        </svg>
      );

    case 'hand_saw':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          {/* Saw blade with jagged teeth */}
          <path
            d="M8 38 L44 16 L49 23 L43 28 L45 31 L39 33 L40 36 L34 38 L35 41 L28 43 L29 46 L22 47 L14 48 Z"
            fill="#cbd5e1"
            stroke="#64748b"
            strokeWidth="2"
          />
          {/* Blood / rust accent */}
          <path d="M14 44 L34 33" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round" />
          {/* Wooden grip */}
          <path
            d="M42 15 L54 11 C58 10 60 15 57 20 L49 28 Z"
            fill="#9a3412"
            stroke="#fdba74"
            strokeWidth="2"
          />
          <circle cx="51" cy="18" r="2.2" fill="#1c1917" />
        </svg>
      );

    case 'drink':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <rect x="17" y="13" width="30" height="41" rx="5" fill="#14532d" stroke="#fbbf24" strokeWidth="2.5" />
          <rect x="19" y="9" width="26" height="5" rx="2" fill="#cbd5e1" />
          <path d="M17 24 H47 V42 H17 Z" fill="#ca8a04" />
          <path d="M17 30 H47 V36 H17 Z" fill="#713f12" />
          <text x="32" y="35.5" textAnchor="middle" fill="#fef3c7" fontSize="8" fontWeight="900" fontFamily="monospace">
            BİRA
          </text>
          <circle cx="24" cy="14" r="2.2" fill="#fef9c3" opacity="0.8" />
        </svg>
      );

    case 'medkit':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          {/* Protruding cigarettes */}
          <rect x="21" y="9" width="5" height="14" rx="1" fill="#f59e0b" />
          <rect x="29" y="6" width="5" height="17" rx="1" fill="#f59e0b" />
          <rect x="37" y="10" width="5" height="13" rx="1" fill="#f59e0b" />
          {/* Classic Red & White Cigarette Pack */}
          <rect x="15" y="19" width="34" height="36" rx="4" fill="#f5f5f4" stroke="#991b1b" strokeWidth="2.5" />
          <path d="M15 19 H49 V31 L32 39 L15 31 Z" fill="#b91c1c" />
          <line x1="21" y1="45" x2="43" y2="45" stroke="#57534e" strokeWidth="2" />
          {/* Rising smoke curl */}
          <path d="M32 4 C35 1 38 4 41 2" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        </svg>
      );

    case 'handcuffs':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <circle cx="19" cy="38" r="11" stroke="#cbd5e1" strokeWidth="4.5" fill="#0f172a" fillOpacity="0.5" />
          <circle cx="45" cy="38" r="11" stroke="#cbd5e1" strokeWidth="4.5" fill="#0f172a" fillOpacity="0.5" />
          <path d="M24 27 L29 18 H35 L40 27" stroke="#94a3b8" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="19" cy="25" r="2.2" fill="#f8fafc" />
          <circle cx="45" cy="25" r="2.2" fill="#f8fafc" />
        </svg>
      );

    case 'inverter':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <rect x="14" y="16" width="36" height="34" rx="6" fill="#3b0764" stroke="#c084fc" strokeWidth="2.8" />
          <path d="M22 16 V10 M42 16 V10" stroke="#e9d5ff" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M22 33 H40 M35 27 L42 33 L35 39" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M42 41 H24 M29 36 L22 41 L29 46" stroke="#38bdf8" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'burner_phone':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <line x1="41" y1="7" x2="41" y2="16" stroke="#fbbf24" strokeWidth="3.5" strokeLinecap="round" />
          <rect x="19" y="14" width="26" height="42" rx="5" fill="#27272a" stroke="#f59e0b" strokeWidth="2.5" />
          <rect x="23" y="19" width="18" height="12" rx="2" fill="#422006" stroke="#fbbf24" strokeWidth="1.5" />
          <text x="32" y="28" textAnchor="middle" fill="#fde047" fontSize="8" fontFamily="monospace">
            ???
          </text>
          <g fill="#a1a1aa">
            <rect x="24" y="35" width="4" height="3" rx="0.8" />
            <rect x="30" y="35" width="4" height="3" rx="0.8" />
            <rect x="36" y="35" width="4" height="3" rx="0.8" />
            <rect x="24" y="41" width="4" height="3" rx="0.8" />
            <rect x="30" y="41" width="4" height="3" rx="0.8" />
            <rect x="36" y="41" width="4" height="3" rx="0.8" />
            <rect x="24" y="47" width="4" height="3" rx="0.8" />
            <rect x="30" y="47" width="4" height="3" rx="0.8" />
            <rect x="36" y="47" width="4" height="3" rx="0.8" />
          </g>
        </svg>
      );

    case 'adrenaline':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <line x1="12" y1="52" x2="23" y2="41" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
          <path
            d="M21 37 L41 17 L47 23 L27 43 Z"
            fill="#881337"
            stroke="#fb7185"
            strokeWidth="2.5"
          />
          <path d="M26 38 L37 27 L41 31 L30 42 Z" fill="#f43f5e" />
          <line x1="44" y1="20" x2="53" y2="11" stroke="#fda4af" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="49" y1="7" x2="57" y2="15" stroke="#fda4af" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );

    case 'expired_medicine':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <rect x="22" y="10" width="20" height="7" rx="2" fill="#e2e8f0" />
          <rect x="18" y="17" width="28" height="37" rx="5" fill="#78350f" stroke="#bef264" strokeWidth="2.5" />
          <rect x="18" y="27" width="28" height="16" fill="#ecfccb" />
          <text x="32" y="38" textAnchor="middle" fill="#dc2626" fontSize="11" fontWeight="900" fontFamily="monospace">
            40%
          </text>
          <circle cx="25" cy="48" r="2.2" fill="#a3e635" />
          <circle cx="33" cy="49" r="2.2" fill="#ef4444" />
          <circle cx="39" cy="47" r="2.2" fill="#a3e635" />
        </svg>
      );
  }
};
