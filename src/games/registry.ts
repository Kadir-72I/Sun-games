import type { GameManifest } from '../engine/types';
import { sunStrikeManifest } from './sun-strike/manifest';
import { amongSunManifest } from './among-sun/manifest';
import { buckshotManifest } from './buckshot-roulette/manifest';
import { imperiumManifest } from './imperium-ages/manifest';
import { solarisManifest } from './solaris-eclipse/manifest';
import { sunBrawlManifest } from './sun-brawl/manifest';
import { sunMonopolyManifest } from './sun-monopoly/manifest';

/**
 * Central Sun Games Registry.
 * Every new full game added in future prompts registers a single manifest here.
 */
export const GAME_REGISTRY: GameManifest[] = [
  sunStrikeManifest,
  sunMonopolyManifest,
  amongSunManifest,
  buckshotManifest,
  sunBrawlManifest,
  imperiumManifest,
  solarisManifest,
];

// Registry order breaks ties deterministically when multiple manifests request featuring.
GAME_REGISTRY.forEach((game, index) => { game.featured = index === GAME_REGISTRY.findIndex((entry) => entry.featured); });

export function getGameById(id: string): GameManifest | undefined {
  return GAME_REGISTRY.find((g) => g.id === id);
}
