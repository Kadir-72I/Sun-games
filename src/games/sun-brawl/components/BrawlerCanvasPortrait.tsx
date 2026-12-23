import React from 'react';
import { BRAWLERS } from '../data';
import type { BrawlerId } from '../types';

export type PortraitMood = 'idle' | 'victory' | 'defeat';

interface BrawlerCanvasPortraitProps {
  brawlerId: BrawlerId;
  size?: number;
  animate?: boolean;
  mood?: PortraitMood;
  className?: string;
}

const PORTRAIT_ANIM_STYLES = `
@keyframes sbHeroPop {
  0% { transform: translateY(22px) scaleX(1.16) scaleY(0.76); opacity: 0; }
  55% { transform: translateY(-10px) scaleX(0.94) scaleY(1.08); opacity: 1; }
  80% { transform: translateY(3px) scaleX(1.03) scaleY(0.97); }
  100% { transform: translateY(0px) scaleX(1) scaleY(1); }
}
@keyframes sbIdleBreath {
  0%, 100% { transform: translateY(0px) scaleX(1) scaleY(1) rotate(0deg); }
  50% { transform: translateY(-4px) scaleX(0.975) scaleY(1.032) rotate(0.8deg); }
}
@keyframes sbVictoryDance {
  0%, 100% { transform: translateY(0px) scaleX(1.05) scaleY(0.95) rotate(-3deg); }
  25% { transform: translateY(-16px) scaleX(0.94) scaleY(1.07) rotate(4deg); }
  50% { transform: translateY(-2px) scaleX(1.06) scaleY(0.94) rotate(-2deg); }
  75% { transform: translateY(-13px) scaleX(0.95) scaleY(1.06) rotate(-5deg); }
}
@keyframes sbDefeatSlump {
  0%, 100% { transform: translateY(8px) scaleX(1.05) scaleY(0.92) rotate(-5deg); }
  50% { transform: translateY(12px) scaleX(1.07) scaleY(0.89) rotate(-7.5deg); }
}
@keyframes sbShadowPulse {
  0%, 100% { transform: scaleX(1); opacity: 0.48; }
  50% { transform: scaleX(0.84); opacity: 0.34; }
}
@keyframes sbShadowVictory {
  0%, 100% { transform: scaleX(1.08); opacity: 0.5; }
  25%, 75% { transform: scaleX(0.72); opacity: 0.25; }
}
`;

export const BrawlerCanvasPortrait: React.FC<BrawlerCanvasPortraitProps> = ({
  brawlerId,
  size = 180,
  animate = true,
  mood = 'idle',
  className = '',
}) => {
  const spec = BRAWLERS[brawlerId];

  const imgAnimation = !animate
    ? undefined
    : mood === 'victory'
      ? 'sbVictoryDance 1.05s ease-in-out infinite'
      : mood === 'defeat'
        ? 'sbDefeatSlump 2.4s ease-in-out infinite'
        : 'sbIdleBreath 2.3s ease-in-out infinite';

  const shadowAnimation = !animate
    ? undefined
    : mood === 'victory'
      ? 'sbShadowVictory 1.05s ease-in-out infinite'
      : mood === 'defeat'
        ? undefined
        : 'sbShadowPulse 2.3s ease-in-out infinite';

  return (
    <div
      className={`relative flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <style>{PORTRAIT_ANIM_STYLES}</style>
      {/* Glowing radial spotlight behind hero */}
      <div
        className={`pointer-events-none absolute inset-2 rounded-full blur-2xl ${
          mood === 'victory' ? 'opacity-70' : mood === 'defeat' ? 'opacity-20' : 'opacity-50'
        }`}
        style={{ backgroundColor: mood === 'victory' ? '#facc15' : spec.accentColor }}
      />
      {/* Dynamic ground pedestal shadow */}
      <div
        className="pointer-events-none absolute bottom-1.5 h-4 w-3/5 rounded-full bg-black/50 blur-[2px]"
        style={{ animation: shadowAnimation }}
      />
      <div
        key={brawlerId}
        className="relative z-10 flex h-full w-full items-center justify-center"
        style={animate ? { animation: 'sbHeroPop 0.36s cubic-bezier(0.22, 1, 0.36, 1) both' } : undefined}
      >
        <img
          src={`/assets/sun-brawl/brawlers/${brawlerId}.png`}
          alt={spec.name}
          draggable={false}
          className="max-h-full max-w-full origin-bottom object-contain drop-shadow-[0_8px_12px_rgba(0,0,0,0.65)]"
          style={{
            animation: imgAnimation,
            filter: mood === 'defeat' ? 'saturate(0.76) brightness(0.88)' : undefined,
          }}
        />
      </div>
    </div>
  );
};
