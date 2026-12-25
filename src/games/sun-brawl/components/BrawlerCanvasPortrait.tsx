import React, { useEffect, useState } from 'react';
import {
  getBrawlerImageUrl,
  isBrawlerImageLoaded,
  preloadBrawlerImages,
  subscribeBrawlAssets,
} from '../assets';
import { BRAWLERS } from '../data';
import type { BrawlerId } from '../types';

export type PortraitMood = 'idle' | 'victory' | 'defeat';

interface BrawlerCanvasPortraitProps {
  brawlerId: BrawlerId;
  size?: number;
  animate?: boolean;
  mood?: PortraitMood;
  /** 'full' renders full transparent character art; 'avatar' zooms cleanly onto head & upper torso */
  variant?: 'full' | 'avatar';
  showShadow?: boolean;
  /** Elevate fetchpriority for the primary LCP lobby hero portrait */
  priority?: boolean;
  className?: string;
}

/**
 * High-resolution Hybrid Brawler Portrait rendered from transparent action-pose PNGs
 * with smooth GPU-accelerated idle / victory / defeat animations, elliptical ground shadow,
 * subtle hero-accent rim glow, and a clean shimmer placeholder while loading.
 */
export const BrawlerCanvasPortrait: React.FC<BrawlerCanvasPortraitProps> = ({
  brawlerId,
  size = 180,
  animate = true,
  mood = 'idle',
  variant = 'full',
  showShadow = true,
  priority = false,
  className = '',
}) => {
  const spec = BRAWLERS[brawlerId];
  const src = getBrawlerImageUrl(brawlerId);
  const [loaded, setLoaded] = useState<boolean>(() => isBrawlerImageLoaded(brawlerId));

  useEffect(() => {
    preloadBrawlerImages();
    setLoaded(isBrawlerImageLoaded(brawlerId));
    return subscribeBrawlAssets(() => {
      if (isBrawlerImageLoaded(brawlerId)) {
        setLoaded(true);
      }
    });
  }, [brawlerId]);

  // Avatar mode: head + upper torso crop for player profile pills and compact badges
  if (variant === 'avatar') {
    return (
      <div
        className={`relative overflow-hidden select-none ${className}`}
        style={{ width: size, height: size }}
      >
        {!loaded && (
          <div
            className="absolute inset-0 animate-pulse rounded-full"
            style={{
              background: `radial-gradient(circle, ${spec.accentColor}44 0%, rgba(15,23,42,0.7) 100%)`,
            }}
          />
        )}
        <img
          src={src}
          alt={spec.name}
          width={size}
          height={size}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          className={`h-full w-full object-cover object-top transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            transform: 'scale(1.55) translateY(8%)',
            transformOrigin: '50% 18%',
          }}
        />
      </div>
    );
  }

  const animClass = !animate
    ? ''
    : mood === 'victory'
      ? 'sb-anim-victory'
      : mood === 'defeat'
        ? 'sb-anim-defeat'
        : 'sb-anim-idle';

  const shadowAnimClass = !animate
    ? ''
    : mood === 'victory'
      ? 'sb-shadow-victory'
      : mood === 'idle'
        ? 'sb-shadow-idle'
        : '';

  const rimColor = mood === 'victory' ? '#facc15' : spec.accentColor;

  return (
    <div
      className={`relative flex items-end justify-center select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {/* Subtle hero-colored ambient aura behind portrait */}
      <div
        className={`pointer-events-none absolute inset-4 rounded-full blur-2xl transition-opacity duration-300 ${
          mood === 'victory' ? 'opacity-45' : mood === 'defeat' ? 'opacity-15' : 'opacity-28'
        }`}
        style={{ backgroundColor: rimColor }}
      />

      {/* Victory orbiting golden sparkle stars */}
      {animate && mood === 'victory' && loaded && (
        <div className="sb-sparkle-orbit pointer-events-none absolute inset-2 z-20">
          <span className="absolute left-1/2 top-0 -translate-x-1/2 text-xs text-amber-300 drop-shadow-[0_0_6px_#fde047]">
            ✦
          </span>
          <span className="absolute bottom-2 right-2 text-[11px] text-yellow-200 drop-shadow-[0_0_6px_#facc15]">
            ★
          </span>
          <span className="absolute bottom-4 left-2 text-[10px] text-amber-200 drop-shadow-[0_0_5px_#facc15]">
            ✦
          </span>
        </div>
      )}

      {/* Ground elliptical contact shadow (shrinks & fades smoothly when hopping) */}
      {showShadow && (
        <div
          className={`pointer-events-none absolute bottom-1 left-1/2 z-0 -translate-x-1/2 rounded-full bg-[#04091a]/75 blur-[3px] ${shadowAnimClass}`}
          style={{
            width: Math.round(size * 0.56),
            height: Math.max(8, Math.round(size * 0.1)),
          }}
        />
      )}

      {/* Soft silhouette shimmer placeholder while PNG decodes */}
      {!loaded && (
        <div
          className="pointer-events-none absolute inset-x-[22%] bottom-3 top-4 animate-pulse rounded-[42%]"
          style={{
            background: `linear-gradient(180deg, ${spec.accentColor}30 0%, rgba(148,163,184,0.16) 55%, rgba(15,23,42,0.12) 100%)`,
            filter: 'blur(4px)',
          }}
        />
      )}

      {/* Crisp Transparent High-Res Action-Pose PNG */}
      <img
        src={src}
        alt={spec.name}
        width={size}
        height={size}
        decoding="async"
        fetchPriority={priority ? 'high' : undefined}
        draggable={false}
        onLoad={() => setLoaded(true)}
        className={`relative z-10 h-full w-full object-contain object-bottom transition-opacity duration-200 ${
          loaded ? 'opacity-100' : 'opacity-0'
        } ${animClass}`}
        style={{
          filter:
            mood === 'defeat'
              ? `saturate(0.84) brightness(0.9) drop-shadow(0 6px 10px rgba(4, 9, 26, 0.55))`
              : `drop-shadow(0 0 12px ${rimColor}42) drop-shadow(0 8px 12px rgba(4, 9, 26, 0.45))`,
        }}
      />
    </div>
  );
};
