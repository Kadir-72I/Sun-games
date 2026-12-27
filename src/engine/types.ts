import type { ComponentType } from 'react';

export interface GameSummaryStats {
  playTimeSeconds: number;
  bestScoreLabel: string;
  bestScoreValue: string;
  achievementsUnlocked: number;
  achievementsTotal: number;
  lastPlayedAt?: string;
}

export interface GameComponentProps {
  onExitToPortal: () => void;
}

export interface GameAchievementItem {
  id: string;
  name: string;
  description: string;
  unlocked: boolean;
  category?: string;
  rewardText?: string;
}

export interface GameManifest {
  id: string;
  title: string;
  subtitle: string;
  genre: string;
  tags: string[];
  version: string;
  description: string;
  highlights: string[];
  accentColor: string;
  secondaryColor: string;
  coverImage?: string;
  coverThumb?: string;
  controlsHint: string;
  featured?: boolean;
  readSummaryStats: () => GameSummaryStats;
  readAchievements: () => GameAchievementItem[];
  Component: ComponentType<GameComponentProps>;
}
