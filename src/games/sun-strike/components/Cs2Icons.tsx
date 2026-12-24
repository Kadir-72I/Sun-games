import React from 'react';
import type { GrenadeId, TeamId, WeaponId } from '../types';

export type Cs2GlyphId =
  | WeaponId
  | GrenadeId
  | 'c4'
  | 'kevlar'
  | 'kevlarHelmet'
  | 'defuseKit';

/**
 * Crisp Counter-Strike 2 Panorama monochrome silhouette icons for all weapons, grenades & gear.
 * Used identically across Killfeed, Buy Menu, Inventory, Scoreboard & Bottom-Right Loadout Stack.
 */
export const Cs2WeaponIcon: React.FC<{
  id: Cs2GlyphId;
  className?: string;
}> = ({ id, className = 'h-6 w-auto' }) => {
  switch (id) {
    case 'ak47':
      return (
        <svg viewBox="0 0 110 34" fill="currentColor" className={className}>
          <path d="M4 13h19l6-3h26l2-3h5l2 3h19v-2h5v2h17v3H88v2h-5v-1H63l-3 3H51l-2 2 6 11-5 1-7-10-4-1-4 8-5-1 3-8h-9l-14 5-5-1z" />
          <path d="M59 17h18v2H59z" opacity="0.65" />
        </svg>
      );
    case 'm4a1s':
      return (
        <svg viewBox="0 0 120 34" fill="currentColor" className={className}>
          <path d="M3 10h15v2h11v-2h4l2-4h16l2 4h19v-4h3v4h10v1h31v5H85v1H72v2H56l-1 10-5 1 1-10-8-1-3 8-5-1 3-8h-8l-12 3H3v-11z" />
          <rect x="86" y="10" width="30" height="7" rx="1.5" />
        </svg>
      );
    case 'awp':
      return (
        <svg viewBox="0 0 126 36" fill="currentColor" className={className}>
          {/* Scope */}
          <path d="M31 5h8l2 2h16l3-2h11v5H60l-3-1H41l-2 1h-8V5z" />
          <rect x="41" y="9" width="3" height="4" />
          <rect x="55" y="9" width="3" height="4" />
          {/* Barrel & 3-port brake */}
          <path d="M62 12h54v-1h8v5h-8v-1H62z" />
          {/* Iconic thumbhole chassis + box mag + folded bipod */}
          <path d="M4 13h68l2 4H64v5h-9v-5H45l-3 9h-5l1-9H26l-2 7H8l-4-1v-10zm5 3v4h11l1-4H9z" />
          <path d="M72 17h20v2H72z" opacity="0.7" />
        </svg>
      );
    case 'deagle':
      return (
        <svg viewBox="0 0 64 36" fill="currentColor" className={className}>
          <path d="M10 8h47l2 3v6H29l-3 4h-3l-5 12H7l6-15-5-3 2-7zm15 11v4h6l2-4h-8z" />
          <rect x="13" y="6" width="4" height="2" />
          <rect x="52" y="6" width="3" height="2" />
        </svg>
      );
    case 'usps':
      return (
        <svg viewBox="0 0 84 36" fill="currentColor" className={className}>
          <path d="M8 9h34v2h38v6H42v2H26l-2 4h-3l-4 10H8l4-13-4-2V9zm13 10v3h5l1-3h-6z" />
          <rect x="43" y="10" width="37" height="7" rx="1" />
        </svg>
      );
    case 'glock18':
      return (
        <svg viewBox="0 0 58 36" fill="currentColor" className={className}>
          <path d="M9 9h41v8H27l-2 4h-3l-4 12H8l5-14-4-2V9zm12 10v3h5l1-3h-6z" />
        </svg>
      );
    case 'mp9':
      return (
        <svg viewBox="0 0 84 38" fill="currentColor" className={className}>
          <path d="M5 10h20v-2h34v3h14v4H62v3h-4l2 10h-5l-3-10H38l-4 16h-5l3-16h-8l-15 5H5V10zm4 3v5l12-3v-2H9z" />
        </svg>
      );
    case 'mac10':
      return (
        <svg viewBox="0 0 74 38" fill="currentColor" className={className}>
          <path d="M4 13h22V8h30v4h12v4H56v4H44v15h-6V20H26v-3H8v5H4v-9z" />
          <rect x="34" y="5" width="4" height="3" />
        </svg>
      );
    case 'nova':
      return (
        <svg viewBox="0 0 116 32" fill="currentColor" className={className}>
          <path d="M3 16l24-6h84v3H97v4H68v-2H43l-4 4H26l-18 6-5-2v-7z" />
          <rect x="64" y="13" width="24" height="5" rx="1" />
        </svg>
      );
    case 'knife':
      return (
        <svg viewBox="0 0 64 38" fill="currentColor" className={className}>
          {/* Iconic Karambit curved claw + finger ring */}
          <path d="M13 24a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm0 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6z" />
          <path d="M16 24c3-7 9-12 17-14 11-3 22 0 28 11-7-4-15-5-24-2-6 2-11 6-14 10l-7-5z" />
        </svg>
      );
    case 'he':
      return (
        <svg viewBox="0 0 32 36" fill="currentColor" className={className}>
          <rect x="13" y="4" width="6" height="5" rx="1" />
          <path d="M19 6h5l2 9h-2l-2-7h-3z" />
          <circle cx="10" cy="7" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="16" cy="21" r="10.5" />
          <rect x="7" y="19" width="18" height="2.4" fill="#0b0f14" opacity="0.45" />
        </svg>
      );
    case 'flash':
      return (
        <svg viewBox="0 0 28 38" fill="currentColor" className={className}>
          <rect x="11" y="3" width="6" height="5" />
          <path d="M17 5h5l1 12h-2l-1-10h-3z" />
          <circle cx="8" cy="6" r="2.3" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <rect x="8" y="9" width="12" height="25" rx="2" />
          <rect x="7" y="13" width="14" height="3" fill="#0b0f14" opacity="0.4" />
        </svg>
      );
    case 'smoke':
      return (
        <svg viewBox="0 0 28 38" fill="currentColor" className={className}>
          <rect x="11" y="3" width="6" height="5" />
          <path d="M17 5h5l1 13h-2l-1-11h-3z" />
          <rect x="7" y="9" width="14" height="25" rx="2" />
          <rect x="7" y="16" width="14" height="4" fill="#0b0f14" opacity="0.45" />
        </svg>
      );
    case 'molotov':
      return (
        <svg viewBox="0 0 28 40" fill="currentColor" className={className}>
          <path d="M15 2c2 2 3 4 1 7-1-2-3-1-2-4 0-1 0-2 1-3z" />
          <path d="M12 8h4l1 7 4 4v17H7V19l4-4 1-7z" />
        </svg>
      );
    case 'c4':
      return (
        <svg viewBox="0 0 36 32" fill="currentColor" className={className}>
          <rect x="3" y="7" width="30" height="20" rx="2" />
          <rect x="8" y="10" width="12" height="5" fill="#0b0f14" opacity="0.65" />
          <circle cx="25" cy="12.5" r="2.2" fill="#ef4444" />
          <rect x="9" y="17" width="18" height="7" fill="#0b0f14" opacity="0.4" />
        </svg>
      );
    case 'kevlar':
      return (
        <svg viewBox="0 0 34 36" fill="currentColor" className={className}>
          <path d="M11 4h12l2 6 5 2v20H4V12l5-2 2-6zm3 3l-1 4h8l-1-4h-6z" />
        </svg>
      );
    case 'kevlarHelmet':
      return (
        <svg viewBox="0 0 36 38" fill="currentColor" className={className}>
          <path d="M11 9a7 7 0 0 1 14 0v3H11V9z" />
          <path d="M11 15h14l2 4 5 2v14H4V21l5-2 2-4z" />
        </svg>
      );
    case 'defuseKit':
      return (
        <svg viewBox="0 0 36 34" fill="currentColor" className={className}>
          <path d="M11 6l6 10 6-10 3 2-6 11 4 9-3 1-4-7-4 7-3-1 4-9L8 8l3-2z" />
          <circle cx="17" cy="18" r="2.2" fill="#0b0f14" />
        </svg>
      );
  }
};

/** Authentic CS2 Counter-Terrorist Emblem (Wings + Crosshair) */
export const CtCrestIcon: React.FC<{ className?: string }> = ({ className = 'h-6 w-6' }) => (
  <svg viewBox="0 0 36 36" fill="currentColor" className={className}>
    <circle cx="18" cy="18" r="14" fill="none" stroke="currentColor" strokeWidth="2.2" />
    <path d="M18 4v6M18 26v6M4 18h6M26 18h6" stroke="currentColor" strokeWidth="2.2" />
    <path d="M18 11l6 5-2 8-4 2-4-2-2-8 6-5z" opacity="0.9" />
  </svg>
);

/** Authentic CS2 Terrorist Emblem (Phoenix Star / Tactical Ring) */
export const TCrestIcon: React.FC<{ className?: string }> = ({ className = 'h-6 w-6' }) => (
  <svg viewBox="0 0 36 36" fill="currentColor" className={className}>
    <circle cx="18" cy="18" r="14" fill="none" stroke="currentColor" strokeWidth="2.2" />
    <path d="M18 7l3.1 6.8 7.4.8-5.5 5 1.5 7.3L18 23.2 11.5 26.9 13 19.6l-5.5-5 7.4-.8L18 7z" />
  </svg>
);

/** Iconic CS2 Killfeed Headshot Crosshair-Skull Icon */
export const HeadshotIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <circle cx="12" cy="12" r="7" />
    <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    <circle cx="12" cy="12" r="2.3" fill="currentColor" />
  </svg>
);

/** Iconic CS2 Killfeed Wallbang Penetration Icon */
export const WallbangIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <rect x="9" y="3" width="5" height="18" opacity="0.55" />
    <path d="M2 11h15l-2.5-3 2-1.5L22 12l-5.5 5.5-2-1.5 2.5-3H2v-2z" />
  </svg>
);

/** Iconic CS2 Through-Smoke Kill Icon */
export const SmokeKillIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M7 18h10a4 4 0 0 0 .5-7.95A5.5 5.5 0 0 0 7.2 8.4 4.2 4.2 0 0 0 7 18z" opacity="0.85" />
  </svg>
);

/** Iconic CS2 Flashed / Blind Kill Starburst Icon */
export const BlindKillIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M12 2l2.1 5.9L20 6l-3.2 5.3L22 14l-6.1 1.2L17 21l-5-3.8L7 21l1.1-5.8L2 14l5.2-2.7L4 6l5.9 1.9L12 2z" />
  </svg>
);

/** Minimalist CS2 Operator Avatar Silhouette for Top HUD Team Cards */
export const OperatorSilhouette: React.FC<{ team: TeamId; className?: string }> = ({
  team,
  className = 'h-7 w-7',
}) =>
  team === 'ct' ? (
    <svg viewBox="0 0 32 32" fill="currentColor" className={className}>
      {/* SAS Helmet + S10 Gas Mask Silhouette */}
      <path d="M16 4c-5 0-8.5 3.4-8.5 8 0 2 .6 3.8 1.7 5.2l-3.7 3.2C4.2 21.6 3.5 23.2 3.5 25v4h25v-4c0-1.8-.7-3.4-2-4.6l-3.7-3.2c1.1-1.4 1.7-3.2 1.7-5.2 0-4.6-3.5-8-8.5-8z" />
      <circle cx="13" cy="12.5" r="2" fill="#0b121b" />
      <circle cx="19" cy="12.5" r="2" fill="#0b121b" />
      <circle cx="16" cy="16.2" r="1.7" fill="#0b121b" />
    </svg>
  ) : (
    <svg viewBox="0 0 32 32" fill="currentColor" className={className}>
      {/* Phoenix Balaclava + Forehead Goggles Silhouette */}
      <path d="M16 4c-4.5 0-7.5 3.2-7.5 7.6 0 2 .7 3.9 1.8 5.3L6 20.4C4.6 21.5 3.8 23.2 3.8 25v4h24.4v-4c0-1.8-.8-3.5-2.2-4.6l-4.3-3.5c1.1-1.4 1.8-3.3 1.8-5.3C23.5 7.2 20.5 4 16 4z" />
      <rect x="10.5" y="10.8" width="11" height="3.2" rx="1.4" fill="#0b121b" />
    </svg>
  );

/**
 * Exact Counter-Strike 2 Slanted Premier CS Rating Badge!
 * Color tiers match CS2 Premier: Grey <5k, Light Blue 5k+, Blue 10k+, Purple 15k+, Pink 20k+, Red 25k+, Gold 30k+
 */
export const Cs2PremierRatingBadge: React.FC<{ elo: number; compact?: boolean }> = ({
  elo,
  compact = false,
}) => {
  const tierColor =
    elo >= 30000
      ? '#ffd700'
      : elo >= 25000
        ? '#eb4b4b'
        : elo >= 20000
          ? '#d32ce6'
          : elo >= 15000
            ? '#8847ff'
            : elo >= 10000
              ? '#4b69ff'
              : elo >= 5000
                ? '#5e98d9'
                : '#b0c3d9';

  const formatted = Math.max(0, Math.round(elo)).toLocaleString('en-US');
  const [thousands, rest] = formatted.includes(',') ? formatted.split(',') : [formatted, ''];

  return (
    <div
      className={`inline-flex items-stretch select-none ${compact ? 'h-7' : 'h-9'}`}
      style={{ transform: 'skewX(-12deg)' }}
    >
      {/* Left metallic CS2 double accent stripes */}
      <div className="w-1.5" style={{ backgroundColor: tierColor }} />
      <div className="ml-0.5 w-1 opacity-75" style={{ backgroundColor: tierColor }} />
      {/* Rating body with subtle diagonal hatch */}
      <div
        className={`relative flex items-baseline justify-center border-y border-r px-3 font-black tracking-tight tabular-nums ${
          compact ? 'text-base leading-7' : 'text-xl leading-9'
        }`}
        style={{
          borderColor: `${tierColor}66`,
          background: `linear-gradient(135deg, rgba(16,22,29,0.95) 0%, ${tierColor}28 100%)`,
          color: tierColor,
          fontFamily: "'Barlow Condensed', 'Inter', sans-serif",
        }}
      >
        <span style={{ transform: 'skewX(12deg)' }} className="inline-flex items-baseline">
          <span>{thousands}</span>
          {rest && <span className="text-[0.76em] opacity-85">,{rest}</span>}
        </span>
      </div>
    </div>
  );
};
