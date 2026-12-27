import type { BrawlerId } from './types';

export const BRAWLER_ASSET_VERSION = '4';

export interface LoadedBrawlAssets {
  brawlers: Partial<Record<BrawlerId, HTMLImageElement>>;
  floors: Partial<Record<'canyon' | 'mine' | 'stadium', HTMLImageElement>>;
  lobbyBg: HTMLImageElement | null;
}

const BRAWLER_IDS: BrawlerId[] = [
  'roxy',
  'revolt',
  'titan',
  'melody',
  'spark',
  'boomer',
  'snipa',
  'phantom',
];

const assets: LoadedBrawlAssets = {
  brawlers: {},
  floors: {},
  lobbyBg: null,
};

const loadedBrawlerSet = new Set<BrawlerId>();
const failedBrawlerSet = new Set<BrawlerId>();

let brawlerPreloadStarted = false;
let allAssetsStarted = false;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const cb of listeners) cb();
}

export function getBrawlerImageUrl(id: BrawlerId): string {
  return `/assets/sun-brawl/brawlers/${id}.webp?v=${BRAWLER_ASSET_VERSION}`;
}

export function isBrawlerImageLoaded(id: BrawlerId): boolean {
  return loadedBrawlerSet.has(id);
}

export function hasBrawlerImageFailed(id: BrawlerId): boolean {
  return failedBrawlerSet.has(id);
}

function loadImg(
  url: string,
  onOk: (img: HTMLImageElement) => void,
  onErr?: () => void,
): void {
  if (typeof window === 'undefined') return;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    onOk(img);
    notifyListeners();
  };
  img.onerror = () => {
    onErr?.();
    notifyListeners();
  };
  img.src = url;
}

/**
 * Preloads all 8 high-resolution transparent action-pose brawler PNGs with cache-busting `?v=3`
 * and notifies reactive portrait subscribers as soon as each image completes loading.
 */
export function preloadBrawlerImages(): void {
  if (brawlerPreloadStarted) return;
  brawlerPreloadStarted = true;
  for (const id of BRAWLER_IDS) {
    loadImg(
      getBrawlerImageUrl(id),
      (img) => {
        assets.brawlers[id] = img;
        loadedBrawlerSet.add(id);
        failedBrawlerSet.delete(id);
      },
      () => {
        failedBrawlerSet.add(id);
      },
    );
  }
}

export function preloadBrawlAssets(): void {
  preloadBrawlerImages();
  if (allAssetsStarted) return;
  allAssetsStarted = true;
  for (const theme of ['canyon', 'mine', 'stadium'] as const) {
    loadImg(`/assets/sun-brawl/maps/${theme}_floor.jpg`, (img) => {
      assets.floors[theme] = img;
    });
  }
}

export function getBrawlAssets(): LoadedBrawlAssets {
  preloadBrawlAssets();
  return assets;
}

export function subscribeBrawlAssets(cb: () => void): () => void {
  preloadBrawlerImages();
  listeners.add(cb);
  return () => listeners.delete(cb);
}
