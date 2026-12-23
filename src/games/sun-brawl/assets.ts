import type { BrawlerId } from './types';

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

let started = false;
const listeners = new Set<() => void>();

function loadImg(url: string, onOk: (img: HTMLImageElement) => void): void {
  if (typeof window === 'undefined') return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    onOk(img);
    for (const cb of listeners) cb();
  };
  img.src = url;
}

export function preloadBrawlAssets(): void {
  if (started) return;
  started = true;
  for (const id of BRAWLER_IDS) {
    loadImg(`/assets/sun-brawl/brawlers/${id}.png`, (img) => {
      assets.brawlers[id] = img;
    });
  }
  for (const theme of ['canyon', 'mine', 'stadium'] as const) {
    loadImg(`/assets/sun-brawl/maps/${theme}_floor.jpg`, (img) => {
      assets.floors[theme] = img;
    });
  }
  loadImg('/assets/sun-brawl/lobby-bg.jpg', (img) => {
    assets.lobbyBg = img;
  });
}

export function getBrawlAssets(): LoadedBrawlAssets {
  preloadBrawlAssets();
  return assets;
}

export function subscribeBrawlAssets(cb: () => void): () => void {
  preloadBrawlAssets();
  listeners.add(cb);
  return () => listeners.delete(cb);
}
