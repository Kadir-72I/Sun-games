import type { BrawlArenaMap, BrawlMode, TileKind } from './types';

export const TILE_SIZE = 56;

const CHAR_TO_TILE: Record<string, TileKind> = {
  '.': 'floor',
  '#': 'wall',
  'S': 'steel',
  'B': 'bush',
  'W': 'water',
  'G': 'gem_mine',
  '1': 'goal_blue',
  '2': 'goal_red',
  'J': 'jump_pad',
  'V': 'speed_tile',
};

function parseMap(
  id: BrawlArenaMap['id'],
  name: string,
  mode: BrawlMode,
  theme: BrawlArenaMap['theme'],
  rowsStr: string[],
  spawnsBlue: [number, number][],
  spawnsRed: [number, number][],
  spawnsShowdown: [number, number][],
  crateSpawns: [number, number][],
  safeBlue?: [number, number],
  safeRed?: [number, number],
): BrawlArenaMap {
  const rows = rowsStr.length;
  const cols = rowsStr[0].length;
  const tiles: TileKind[] = new Array(rows * cols).fill('floor');

  for (let r = 0; r < rows; r++) {
    const line = rowsStr[r];
    for (let c = 0; c < cols; c++) {
      const ch = line[c] ?? '.';
      tiles[r * cols + c] = CHAR_TO_TILE[ch] ?? 'floor';
    }
  }

  const toWorld = ([c, r]: [number, number]) => ({
    x: (c + 0.5) * TILE_SIZE,
    y: (r + 0.5) * TILE_SIZE,
  });

  return {
    id,
    name,
    mode,
    theme,
    cols,
    rows,
    tileSize: TILE_SIZE,
    tiles,
    spawnsBlue: spawnsBlue.map(toWorld),
    spawnsRed: spawnsRed.map(toWorld),
    spawnsShowdown: spawnsShowdown.map(toWorld),
    crateSpawns: crateSpawns.map(toWorld),
    safeBlue: safeBlue ? toWorld(safeBlue) : undefined,
    safeRed: safeRed ? toWorld(safeRed) : undefined,
  };
}

/**
 * 1. VAHŞİ KANYON — 28x28 Showdown Battle Royale (Feast or Famine / Skull Creek inspired!)
 * Rich central bush ring + power cube cluster, water lakes, breakable canyon walls!
 */
const SHOWDOWN_GRID = [
  'SSSSSSSSSSSSSSSSSSSSSSSSSSSS',
  'S....BB..............BB....S',
  'S....BB...##....##...BB....S',
  'S...###..J##....##J..###...S',
  'S......VV..........VV......S',
  'S..BB....WW......WW....BB..S',
  'S..BB....WW..##..WW....BB..S',
  'S..##........##........##..S',
  'S.......BBBB....BBBB.......S',
  'S...##..B..B....B..B..##...S',
  'S...##..B....BB....B..##...S',
  'S.......B...BBBB...B.......S',
  'S..BB......BB..BB......BB..S',
  'S..BB..##..B....B..##..BB..S',
  'S..BB..##..B....B..##..BB..S',
  'S..BB......BB..BB......BB..S',
  'S.......B...BBBB...B.......S',
  'S...##..B....BB....B..##...S',
  'S...##..B..B....B..B..##...S',
  'S.......BBBB....BBBB.......S',
  'S..##........##........##..S',
  'S..BB....WW..##..WW....BB..S',
  'S..BB....WW......WW....BB..S',
  'S......VV..........VV......S',
  'S...###..J##....##J..###...S',
  'S....BB...##....##...BB....S',
  'S....BB..............BB....S',
  'SSSSSSSSSSSSSSSSSSSSSSSSSSSS',
];

/**
 * 2. KRİSTAL MADENİ — 24x18 3v3 Gem Grab (Hard Rock Mine inspired!)
 * Blue spawns Left, Red spawns Right, Purple Gem Mine dead-center!
 */
const GEM_GRAB_GRID = [
  'SSSSSSSSSSSSSSSSSSSSSSSS',
  'S....BBB........BBB....S',
  'S....BBB...##...BBB....S',
  'S...##.J...##...J.##...S',
  'S......V...BB...V......S',
  'S..BB..##..BB..##..BB..S',
  'S..BB..##......##..BB..S',
  'S......WW......WW......S',
  'S....#.....GG.....#....S',
  'S....#.....GG.....#....S',
  'S......WW......WW......S',
  'S..BB..##......##..BB..S',
  'S..BB..##..BB..##..BB..S',
  'S......V...BB...V......S',
  'S...##.J...##...J.##...S',
  'S....BBB...##...BBB....S',
  'S....BBB........BBB....S',
  'SSSSSSSSSSSSSSSSSSSSSSSS',
];

/**
 * 3. SÜPER STADYUM — 26x17 3v3 Brawl Ball (Backyard Bowl / Super Stadium inspired!)
 * Blue Goal on Left ('1'), Red Goal on Right ('2'), destructible goal-box cover walls!
 */
const BRAWL_BALL_GRID = [
  'SSSSSSSSSSSSSSSSSSSSSSSSSS',
  'S....BBB..........BBB....S',
  'S....BBB...####...BBB....S',
  'S..........#..#..........S',
  'S...#..............#.....S',
  'S...#..BB......BB..#.....S',
  '1...#..BB......BB..#.....2',
  '1......................#.2',
  '1......................#.2',
  '1......................#.2',
  '1...#..BB......BB..#.....2',
  'S...#..BB......BB..#.....S',
  'S...#..............#.....S',
  'S..........#..#..........S',
  'S....BBB...####...BBB....S',
  'S....BBB..........BBB....S',
  'SSSSSSSSSSSSSSSSSSSSSSSSSS',
];

/**
 * 4. KADİM HARABE — 22x16 3v3 Knockout (Goldarm Gulch / Belle's Rock inspired!)
 * Tight symmetrical dueling lanes, side Jump Pads, central cover pillars, flank speed tiles!
 */
const KNOCKOUT_GRID = [
  'SSSSSSSSSSSSSSSSSSSSSS',
  'S...BB..........BB...S',
  'S..JBB..VV..VV..BBJ..S',
  'S......##....##......S',
  'S..##..##....##..##..S',
  'S..BB.....WW.....BB..S',
  'S......#..WW..#......S',
  'S..VV..#......#..VV..S',
  'S..VV..#......#..VV..S',
  'S......#..WW..#......S',
  'S..BB.....WW.....BB..S',
  'S..##..##....##..##..S',
  'S......##....##......S',
  'S..JBB..VV..VV..BBJ..S',
  'S...BB..........BB...S',
  'SSSSSSSSSSSSSSSSSSSSSS',
];

/**
 * 5. ALTIN KASA — 26x18 3v3 Heist (Kaboom Canyon / Safe Zone inspired!)
 * Blue Safe Left (col 4, row 8.5), Red Safe Right (col 21, row 8.5), flanking Jump Pads & Speed Tiles!
 */
const HEIST_GRID = [
  'SSSSSSSSSSSSSSSSSSSSSSSSSS',
  'S.....BBB........BBB.....S',
  'S..J..BBB..VVVV..BBB..J..S',
  'S....##....####....##....S',
  'S....##............##....S',
  'S..#....BB..WW..BB....#..S',
  'S..#.##.BB..WW..BB.##.#..S',
  'S.......#........#.......S',
  'S........VV....VV........S',
  'S........VV....VV........S',
  'S.......#........#.......S',
  'S..#.##.BB..WW..BB.##.#..S',
  'S..#....BB..WW..BB....#..S',
  'S....##............##....S',
  'S....##....####....##....S',
  'S..J..BBB..VVVV..BBB..J..S',
  'S.....BBB........BBB.....S',
  'SSSSSSSSSSSSSSSSSSSSSSSSSS',
];

export function createArenaMap(mode: BrawlMode): BrawlArenaMap {
  if (mode === 'knockout') {
    return parseMap(
      'knockout_ruins',
      'Kadim Harabe',
      'knockout',
      'canyon',
      KNOCKOUT_GRID,
      [
        [2, 4],
        [2, 7.5],
        [2, 11],
      ],
      [
        [19, 4],
        [19, 7.5],
        [19, 11],
      ],
      [],
      [],
    );
  }

  if (mode === 'heist') {
    return parseMap(
      'heist_vault',
      'Altın Kasa',
      'heist',
      'mine',
      HEIST_GRID,
      [
        [2, 5],
        [2, 8.5],
        [2, 12],
      ],
      [
        [23, 5],
        [23, 8.5],
        [23, 12],
      ],
      [],
      [],
      [4.5, 8.5],
      [20.5, 8.5],
    );
  }
  if (mode === 'gem_grab') {
    return parseMap(
      'crystal_mine',
      'Kristal Madeni',
      'gem_grab',
      'mine',
      GEM_GRAB_GRID,
      [
        [2, 5],
        [2, 8.5],
        [2, 12],
      ],
      [
        [21, 5],
        [21, 8.5],
        [21, 12],
      ],
      [],
      [],
    );
  }

  if (mode === 'brawl_ball') {
    // Fix symmetric right-side goal wall cleanly
    const fixedRows = BRAWL_BALL_GRID.map((row, r) => {
      if (r === 7 || r === 8 || r === 9) {
        return '1........................2';
      }
      if (r === 4 || r === 5 || r === 6 || r === 10 || r === 11 || r === 12) {
        const chars = row.split('');
        chars[4] = '#';
        chars[21] = '#';
        chars[3] = '.';
        chars[19] = '.';
        return chars.join('');
      }
      return row;
    });
    return parseMap(
      'super_stadium',
      'Süper Stadyum',
      'brawl_ball',
      'stadium',
      fixedRows,
      [
        [6, 5],
        [7, 8],
        [6, 11],
      ],
      [
        [19, 5],
        [18, 8],
        [19, 11],
      ],
      [],
      [],
    );
  }

  return parseMap(
    'wild_canyon',
    'Vahşi Kanyon',
    'showdown',
    'canyon',
    SHOWDOWN_GRID,
    [],
    [],
    [
      [2, 2],
      [25, 2],
      [2, 25],
      [25, 25],
      [13.5, 2],
      [13.5, 25],
      [2, 13.5],
      [25, 13.5],
      [7, 4],
      [20, 23],
    ],
    [
      // Center feast power cubes!
      [13, 13],
      [14, 13],
      [13, 14],
      [14, 14],
      // Outer power cube pairs
      [4, 4],
      [23, 4],
      [4, 23],
      [23, 23],
      [13.5, 8],
      [13.5, 19],
      [8, 13.5],
      [19, 13.5],
      [6, 18],
      [21, 9],
    ],
  );
}
