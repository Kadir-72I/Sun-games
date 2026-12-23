import type { BoardId, BoardTile } from './types';

function prop(
  index: number,
  name: string,
  shortName: string,
  group: NonNullable<BoardTile['group']>,
  price: number,
  houseCost: number,
  rent: [number, number, number, number, number, number],
): BoardTile {
  return {
    index,
    kind: 'property',
    name,
    shortName,
    group,
    price,
    houseCost,
    rent,
    mortgage: Math.round(price / 2),
  };
}

function station(index: number, name: string, shortName: string): BoardTile {
  return {
    index,
    kind: 'station',
    name,
    shortName,
    price: 200,
    mortgage: 100,
  };
}

function utility(index: number, name: string, shortName: string): BoardTile {
  return {
    index,
    kind: 'utility',
    name,
    shortName,
    price: 150,
    mortgage: 75,
  };
}

export const TURKEY_BOARD: BoardTile[] = [
  { index: 0, kind: 'go', name: 'BAŞLANGIÇ', shortName: 'BAŞLA' },
  prop(1, 'Konya', 'Konya', 'brown', 60, 50, [2, 10, 30, 90, 160, 250]),
  { index: 2, kind: 'community', name: 'Kamu Fonu', shortName: 'Kamu' },
  prop(3, 'Eskişehir', 'Eskişehir', 'brown', 60, 50, [4, 20, 60, 180, 320, 450]),
  { index: 4, kind: 'tax', name: 'Gelir Vergisi', shortName: 'Vergi', taxAmount: 200 },
  station(5, 'Haydarpaşa Garı', 'Haydarpaşa'),
  prop(6, 'Gaziantep', 'Gaziantep', 'lightblue', 100, 50, [6, 30, 90, 270, 400, 550]),
  { index: 7, kind: 'chance', name: 'Şans', shortName: 'Şans' },
  prop(8, 'Adana', 'Adana', 'lightblue', 100, 50, [6, 30, 90, 270, 400, 550]),
  prop(9, 'Mersin', 'Mersin', 'lightblue', 120, 50, [8, 40, 100, 300, 450, 600]),
  { index: 10, kind: 'jail', name: 'HAPİS / ZİYARET', shortName: 'HAPİS' },
  prop(11, 'Samsun', 'Samsun', 'pink', 140, 100, [10, 50, 150, 450, 625, 750]),
  utility(12, 'Elektrik İdaresi', 'Elektrik'),
  prop(13, 'Trabzon', 'Trabzon', 'pink', 140, 100, [10, 50, 150, 450, 625, 750]),
  prop(14, 'Bursa', 'Bursa', 'pink', 160, 100, [12, 60, 180, 500, 700, 900]),
  station(15, 'Sirkeci Garı', 'Sirkeci'),
  prop(16, 'Çeşme', 'Çeşme', 'orange', 180, 100, [14, 70, 200, 550, 750, 950]),
  { index: 17, kind: 'community', name: 'Kamu Fonu', shortName: 'Kamu' },
  prop(18, 'Bodrum', 'Bodrum', 'orange', 180, 100, [14, 70, 200, 550, 750, 950]),
  prop(19, 'Antalya', 'Antalya', 'orange', 200, 100, [16, 80, 220, 600, 800, 1000]),
  { index: 20, kind: 'free_parking', name: 'ÜCRETSİZ PARK', shortName: 'PARK' },
  prop(21, 'Efes', 'Efes', 'red', 220, 150, [18, 90, 250, 700, 875, 1050]),
  { index: 22, kind: 'chance', name: 'Şans', shortName: 'Şans' },
  prop(23, 'Pamukkale', 'Pamukkale', 'red', 220, 150, [18, 90, 250, 700, 875, 1050]),
  prop(24, 'Kapadokya', 'Kapadokya', 'red', 240, 150, [20, 100, 300, 750, 925, 1100]),
  station(25, 'Ankara Garı', 'Ankara G.'),
  prop(26, 'Tunalı Hilmi', 'Tunalı', 'yellow', 260, 150, [22, 110, 330, 800, 975, 1150]),
  prop(27, 'Kızılay', 'Kızılay', 'yellow', 260, 150, [22, 110, 330, 800, 975, 1150]),
  utility(28, 'Su İdaresi', 'Su İdaresi'),
  prop(29, 'Çankaya', 'Çankaya', 'yellow', 280, 150, [24, 120, 360, 850, 1025, 1200]),
  { index: 30, kind: 'go_to_jail', name: 'HAPSE GİR!', shortName: 'TUTUKLA' },
  prop(31, 'Urla', 'Urla', 'green', 300, 200, [26, 130, 390, 900, 1100, 1275]),
  prop(32, 'Karşıyaka', 'Karşıyaka', 'green', 300, 200, [26, 130, 390, 900, 1100, 1275]),
  { index: 33, kind: 'community', name: 'Kamu Fonu', shortName: 'Kamu' },
  prop(34, 'Alsancak', 'Alsancak', 'green', 320, 200, [28, 150, 450, 1000, 1200, 1400]),
  station(35, 'Alsancak Garı', 'İzmir G.'),
  { index: 36, kind: 'chance', name: 'Şans', shortName: 'Şans' },
  prop(37, 'Nişantaşı', 'Nişantaşı', 'darkblue', 350, 200, [35, 175, 500, 1100, 1300, 1500]),
  { index: 38, kind: 'tax', name: 'Lüks Tüketim', shortName: 'Lüks V.', taxAmount: 100 },
  prop(39, 'Boğaziçi', 'Boğaziçi', 'darkblue', 400, 200, [50, 200, 600, 1400, 1700, 2000]),
];

export const WORLD_BOARD: BoardTile[] = [
  { index: 0, kind: 'go', name: 'BAŞLANGIÇ', shortName: 'BAŞLA' },
  prop(1, 'Kahire', 'Kahire', 'brown', 60, 50, [2, 10, 30, 90, 160, 250]),
  { index: 2, kind: 'community', name: 'Kamu Fonu', shortName: 'Kamu' },
  prop(3, 'Atina', 'Atina', 'brown', 60, 50, [4, 20, 60, 180, 320, 450]),
  { index: 4, kind: 'tax', name: 'Gelir Vergisi', shortName: 'Vergi', taxAmount: 200 },
  station(5, 'Heathrow Havalimanı', 'Heathrow'),
  prop(6, 'Lizbon', 'Lizbon', 'lightblue', 100, 50, [6, 30, 90, 270, 400, 550]),
  { index: 7, kind: 'chance', name: 'Şans', shortName: 'Şans' },
  prop(8, 'Madrid', 'Madrid', 'lightblue', 100, 50, [6, 30, 90, 270, 400, 550]),
  prop(9, 'Roma', 'Roma', 'lightblue', 120, 50, [8, 40, 100, 300, 450, 600]),
  { index: 10, kind: 'jail', name: 'HAPİS / ZİYARET', shortName: 'HAPİS' },
  prop(11, 'Prag', 'Prag', 'pink', 140, 100, [10, 50, 150, 450, 625, 750]),
  utility(12, 'Küresel Enerji', 'Enerji'),
  prop(13, 'Viyana', 'Viyana', 'pink', 140, 100, [10, 50, 150, 450, 625, 750]),
  prop(14, 'Amsterdam', 'Amsterdam', 'pink', 160, 100, [12, 60, 180, 500, 700, 900]),
  station(15, 'JFK Havalimanı', 'JFK'),
  prop(16, 'Berlin', 'Berlin', 'orange', 180, 100, [14, 70, 200, 550, 750, 950]),
  { index: 17, kind: 'community', name: 'Kamu Fonu', shortName: 'Kamu' },
  prop(18, 'Münih', 'Münih', 'orange', 180, 100, [14, 70, 200, 550, 750, 950]),
  prop(19, 'Zürih', 'Zürih', 'orange', 200, 100, [16, 80, 220, 600, 800, 1000]),
  { index: 20, kind: 'free_parking', name: 'ÜCRETSİZ PARK', shortName: 'PARK' },
  prop(21, 'Seul', 'Seul', 'red', 220, 150, [18, 90, 250, 700, 875, 1050]),
  { index: 22, kind: 'chance', name: 'Şans', shortName: 'Şans' },
  prop(23, 'Singapur', 'Singapur', 'red', 220, 150, [18, 90, 250, 700, 875, 1050]),
  prop(24, 'Hong Kong', 'Hong Kong', 'red', 240, 150, [20, 100, 300, 750, 925, 1100]),
  station(25, 'Haneda Havalimanı', 'Haneda'),
  prop(26, 'Toronto', 'Toronto', 'yellow', 260, 150, [22, 110, 330, 800, 975, 1150]),
  prop(27, 'Chicago', 'Chicago', 'yellow', 260, 150, [22, 110, 330, 800, 975, 1150]),
  utility(28, 'Uydu Telekom', 'Telekom'),
  prop(29, 'Sydney', 'Sydney', 'yellow', 280, 150, [24, 120, 360, 850, 1025, 1200]),
  { index: 30, kind: 'go_to_jail', name: 'HAPSE GİR!', shortName: 'TUTUKLA' },
  prop(31, 'Paris', 'Paris', 'green', 300, 200, [26, 130, 390, 900, 1100, 1275]),
  prop(32, 'Londra', 'Londra', 'green', 300, 200, [26, 130, 390, 900, 1100, 1275]),
  { index: 33, kind: 'community', name: 'Kamu Fonu', shortName: 'Kamu' },
  prop(34, 'Dubai', 'Dubai', 'green', 320, 200, [28, 150, 450, 1000, 1200, 1400]),
  station(35, 'İGA Havalimanı', 'İGA'),
  { index: 36, kind: 'chance', name: 'Şans', shortName: 'Şans' },
  prop(37, 'Tokyo', 'Tokyo', 'darkblue', 350, 200, [35, 175, 500, 1100, 1300, 1500]),
  { index: 38, kind: 'tax', name: 'Küresel Vergi', shortName: 'Vergi', taxAmount: 100 },
  prop(39, 'New York', 'New York', 'darkblue', 400, 200, [50, 200, 600, 1400, 1700, 2000]),
];

export function getBoardTiles(boardId: BoardId): BoardTile[] {
  return boardId === 'world' ? WORLD_BOARD : TURKEY_BOARD;
}
