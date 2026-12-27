/**
 * Lightweight, dependency-free registry of known Sun Games IDs.
 * Kept separate from `registry.ts` so `storage.ts` never creates a circular import
 * or pulls game manifests/bundles into core engine utilities.
 */
export const KNOWN_GAME_IDS = [
  'sun-strike-2',
  'sun-monopoly',
  'among-sun',
  'buckshot-roulette',
  'sun-brawl',
  'imperium-ages',
  'solaris-eclipse',
] as const;

export type KnownGameId = (typeof KNOWN_GAME_IDS)[number];

export const KNOWN_GAME_ID_SET: ReadonlySet<string> = new Set<string>(KNOWN_GAME_IDS);
