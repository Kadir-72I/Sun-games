import type {
  AiPersonality,
  ArmyDoctrine,
  BuildingId,
  CitySpecialization,
  EconomicCycle,
  FocusBranch,
  FocusId,
  FormableNationDef,
  HistoricalEvent,
  IdeologyId,
  LawId,
  LegacyPerkId,
  ResourceType,
  ScenarioDefinition,
  ScenarioId,
  TerrainType,
} from './types';

export const SCENARIOS: ScenarioDefinition[] = [
  {
    id: '1444',
    name: '1444 — İmparatorluklar Çağı',
    year: 1444,
    monthsPerTurn: 3,
    eraLabel: 'Orta Çağ’ın Sonu',
    description:
      'Osmanlı Anadolu ve Balkanlar’da yükseliyor; Memlükler, Fransa, Kastilya, Lehistan, Avusturya, Timur ve Ming dünyayı paylaşıyor.',
    featuredNationIds: ['OTT', 'FRA', 'CAS', 'AUS', 'MAM', 'POL', 'MOS', 'MNG'],
  },
  {
    id: '1914',
    name: '1914 — Büyük Savaş Arifesi',
    year: 1914,
    monthsPerTurn: 1,
    eraLabel: 'Sanayi & İmparatorluk Çağı',
    description:
      'İttifak ve İtilaf blokları gerilim zirvesinde! Osmanlı, Alman İmparatorluğu, Britanya, Rusya, Avusturya-Macaristan ve ABD sahnede.',
    featuredNationIds: ['OTT', 'GER', 'GBR', 'RUS', 'AUH', 'FRA', 'USA', 'JPN'],
  },
  {
    id: '1936',
    name: '1936 — II. Dünya Savaşı',
    year: 1936,
    monthsPerTurn: 1,
    eraLabel: 'Modern Savaş Çağı',
    description:
      'Avrupa ve Pasifik’te fırtına yaklaşıyor. Genç Türkiye Cumhuriyeti, Almanya, Sovyetler Birliği, Britanya, İtalya, Japonya ve ABD.',
    featuredNationIds: ['TUR', 'GER', 'SOV', 'GBR', 'FRA', 'ITA', 'JPN', 'USA'],
  },
  {
    id: '2026',
    name: '2026 — Modern Dünya',
    year: 2026,
    monthsPerTurn: 1,
    eraLabel: 'Bilgi & Küresel Çağ',
    description:
      'Günümüz sınırlarıyla tüm dünya ülkeleri! Türkiye, ABD, Çin, Rusya, Almanya, Fransa, Hindistan, Brezilya ve 170+ devlet.',
    featuredNationIds: ['792', '840', '156', '643', '276', '250', '356', '076'],
  },
  {
    id: '2026_alt',
    name: '2026 Alternatif — Çok Kutuplu Dünya',
    year: 2026,
    monthsPerTurn: 1,
    eraLabel: 'Alternatif Tarih',
    description:
      'Alternatif 2026: Kürdistan, Katalonya, İskoçya, Bask, Flandre, Filistin, Tibet, Doğu Türkistan, Belucistan, Keşmir, Tamil Eelam, Québec ve Batı Papua bağımsız!',
    featuredNationIds: ['KUR', 'CAT', 'SCO', 'TIB', 'ETK', 'QUE', '792', '840'],
  },
  {
    id: 'shattered',
    name: 'Parçalanmış Dünya — Eyaletler Kaosu',
    year: 2026,
    monthsPerTurn: 1,
    eraLabel: 'Sandbox Kaos',
    description:
      'Tüm büyük devletler bölgesel eyaletlere bölündü (~300 dengeli bağımsız devlet)! Eşit şartlardan sıfırdan süper güç kur.',
    featuredNationIds: [],
  },
];

export interface AltNationDef {
  id: string;
  name: string;
  color: string;
  ideology: string;
  personality: AiPersonality;
  capitalId: string;
  provinces: string[];
  bonusTreasury?: number;
  bonusTech?: number;
}

export const ALT_2026_NATIONS: AltNationDef[] = [
  {
    id: 'KUR',
    name: 'Kürdistan',
    color: '#facc15',
    ideology: 'Cumhuriyet',
    personality: 'expansionist',
    capitalId: '792:20',
    provinces: [
      '792:2', '792:4', '792:11', '792:12', '792:20', '792:22', '792:29',
      '792:46', '792:48', '792:55', '792:61', '792:62', '792:64', '792:71', '792:72', '792:75',
      '368:1', '368:2', '368:3', '368:7', '368:14', '368:17', '368:19',
      '364:2', '364:14', '364:18', '364:22', '364:34', '364:35',
      '760:6', '760:8', '760:14', '760:15',
    ],
    bonusTreasury: 1200,
    bonusTech: 1,
  },
  {
    id: 'CAT',
    name: 'Katalonya',
    color: '#f59e0b',
    ideology: 'Cumhuriyet',
    personality: 'mercantile',
    capitalId: '724:5',
    provinces: ['724:5', '724:24', '724:25'],
    bonusTreasury: 1100,
    bonusTech: 1,
  },
  {
    id: 'SCO',
    name: 'İskoçya',
    color: '#0284c7',
    ideology: 'Demokrasi',
    personality: 'diplomat',
    capitalId: '826:6',
    provinces: ['826:6', '826:7', '826:9', '826:23', '826:25', '826:33', '826:35', '826:39'],
    bonusTreasury: 1100,
    bonusTech: 1,
  },
  {
    id: 'BSQ',
    name: 'Bask Bölgesi',
    color: '#16a34a',
    ideology: 'Cumhuriyet',
    personality: 'defensive',
    capitalId: '724:2',
    provinces: ['724:2', '724:20'],
    bonusTreasury: 900,
  },
  {
    id: 'FLA',
    name: 'Flandre',
    color: '#eab308',
    ideology: 'Demokrasi',
    personality: 'mercantile',
    capitalId: '056:1',
    provinces: ['056:1', '056:3'],
    bonusTreasury: 1000,
  },
  {
    id: 'PAL',
    name: 'Filistin',
    color: '#15803d',
    ideology: 'Cumhuriyet',
    personality: 'defensive',
    capitalId: '275:0',
    provinces: ['275:0'],
    bonusTreasury: 900,
  },
  {
    id: 'TIB',
    name: 'Tibet',
    color: '#d97706',
    ideology: 'Cumhuriyet',
    personality: 'defensive',
    capitalId: '156:11',
    provinces: ['156:11', '156:42', '156:36'],
    bonusTreasury: 900,
  },
  {
    id: 'ETK',
    name: 'Doğu Türkistan',
    color: '#38bdf8',
    ideology: 'Cumhuriyet',
    personality: 'expansionist',
    capitalId: '156:9',
    provinces: ['156:9', '156:10', '156:41'],
    bonusTreasury: 1000,
  },
  {
    id: 'BAL',
    name: 'Belucistan',
    color: '#0d9488',
    ideology: 'Cumhuriyet',
    personality: 'defensive',
    capitalId: '586:4',
    provinces: ['586:4', '586:6', '364:11', '364:17'],
    bonusTreasury: 850,
  },
  {
    id: 'KAS',
    name: 'Keşmir',
    color: '#10b981',
    ideology: 'Cumhuriyet',
    personality: 'defensive',
    capitalId: '356:1',
    provinces: ['356:1', '356:28', '356:31', '586:7'],
    bonusTreasury: 900,
  },
  {
    id: 'TAM',
    name: 'Tamil Eelam',
    color: '#dc2626',
    ideology: 'Cumhuriyet',
    personality: 'expansionist',
    capitalId: '144:4',
    provinces: ['144:4', '144:5', '144:6', '144:7', '144:8'],
    bonusTreasury: 850,
  },
  {
    id: 'QUE',
    name: 'Québec',
    color: '#2563eb',
    ideology: 'Demokrasi',
    personality: 'mercantile',
    capitalId: '124:3',
    provinces: ['124:2', '124:3'],
    bonusTreasury: 1200,
    bonusTech: 1,
  },
  {
    id: 'WPA',
    name: 'Batı Papua',
    color: '#0ea5e9',
    ideology: 'Cumhuriyet',
    personality: 'defensive',
    capitalId: '360:7',
    provinces: ['360:7', '360:26'],
    bonusTreasury: 800,
  },
];

export const KURDISTAN_ALT_CAPITAL = '792:20';
export const KURDISTAN_ALT_PROVINCES: string[] = ALT_2026_NATIONS[0].provinces;

export interface HistoricalEmpireTemplate {
  id: string;
  name: string;
  color: string;
  ideology: string;
  personality: AiPersonality;
  capitalId: string;
  provinces: string[];
  bonusTreasury?: number;
  bonusTech?: number;
}

export const SCENARIO_EMPIRES: Record<Exclude<ScenarioId, '2026' | '2026_alt' | 'shattered' | 'custom'>, HistoricalEmpireTemplate[]> = {
  '1444': [
    {
      id: 'OTT',
      name: 'Osmanlı İmparatorluğu',
      color: '#dc2626',
      ideology: 'Monarşi',
      personality: 'expansionist',
      capitalId: '792',
      provinces: ['792', '100', '300', '807'],
      bonusTreasury: 1400,
      bonusTech: 2,
    },
    {
      id: 'MAM',
      name: 'Memlük Sultanlığı',
      color: '#f59e0b',
      ideology: 'Monarşi',
      personality: 'defensive',
      capitalId: '818',
      provinces: ['818', '760', '422', '376', '275', '400', '682'],
      bonusTreasury: 1100,
    },
    {
      id: 'QAR',
      name: 'Karakoyunlular',
      color: '#0891b2',
      ideology: 'Monarşi',
      personality: 'expansionist',
      capitalId: '368',
      provinces: ['368', '031', '051'],
      bonusTreasury: 900,
    },
    {
      id: 'TIM',
      name: 'Timur İmparatorluğu',
      color: '#9333ea',
      ideology: 'Monarşi',
      personality: 'expansionist',
      capitalId: '860',
      provinces: ['364', '004', '860', '795', '762', '586'],
      bonusTreasury: 1200,
    },
    {
      id: 'AUS',
      name: 'Avusturya Arşidüklüğü',
      color: '#e2e8f0',
      ideology: 'Monarşi',
      personality: 'diplomat',
      capitalId: '040',
      provinces: ['040', '348', '203', '703', '705', '191', '070'],
      bonusTreasury: 1100,
    },
    {
      id: 'FRA',
      name: 'Fransa Krallığı',
      color: '#2563eb',
      ideology: 'Monarşi',
      personality: 'expansionist',
      capitalId: '250',
      provinces: ['250'],
      bonusTreasury: 1250,
    },
    {
      id: 'BUR',
      name: 'Burgonya Dükalığı',
      color: '#a21caf',
      ideology: 'Monarşi',
      personality: 'mercantile',
      capitalId: '056',
      provinces: ['056', '442', '528'],
      bonusTreasury: 1050,
    },
    {
      id: 'CAS',
      name: 'İspanya (Kastilya)',
      color: '#eab308',
      ideology: 'Monarşi',
      personality: 'mercantile',
      capitalId: '724',
      provinces: ['724'],
      bonusTreasury: 1200,
    },
    {
      id: 'POR',
      name: 'Portekiz Krallığı',
      color: '#0d9488',
      ideology: 'Monarşi',
      personality: 'mercantile',
      capitalId: '620',
      provinces: ['620'],
      bonusTreasury: 1000,
    },
    {
      id: 'ENG',
      name: 'İngiltere Krallığı',
      color: '#f43f5e',
      ideology: 'Monarşi',
      personality: 'mercantile',
      capitalId: '826',
      provinces: ['826', '372'],
      bonusTreasury: 1150,
    },
    {
      id: 'POL',
      name: 'Lehistan-Litvanya',
      color: '#ec4899',
      ideology: 'Monarşi',
      personality: 'defensive',
      capitalId: '616',
      provinces: ['616', '440', '112', '804'],
      bonusTreasury: 1050,
    },
    {
      id: 'GOL',
      name: 'Altın Orda',
      color: '#ca8a04',
      ideology: 'Hanlık',
      personality: 'expansionist',
      capitalId: '398',
      provinces: ['398', '417'],
      bonusTreasury: 900,
    },
    {
      id: 'MOS',
      name: 'Moskova Knezliği',
      color: '#16a34a',
      ideology: 'Monarşi',
      personality: 'expansionist',
      capitalId: '643',
      provinces: ['643'],
      bonusTreasury: 1100,
    },
    {
      id: 'KAL',
      name: 'Kalmar Birliği',
      color: '#0284c7',
      ideology: 'Monarşi',
      personality: 'mercantile',
      capitalId: '208',
      provinces: ['208', '752', '578', '246', '352'],
    },
    {
      id: 'HRE',
      name: 'Kutsal Roma (Alman)',
      color: '#64748b',
      ideology: 'Monarşi',
      personality: 'defensive',
      capitalId: '276',
      provinces: ['276', '756'],
      bonusTreasury: 1100,
    },
    {
      id: 'VEN',
      name: 'Venedik Cumhuriyeti',
      color: '#10b981',
      ideology: 'Cumhuriyet',
      personality: 'mercantile',
      capitalId: '380',
      provinces: ['380', '499', '196'],
    },
    {
      id: 'MNG',
      name: 'Ming Hanedanlığı',
      color: '#f97316',
      ideology: 'İmparatorluk',
      personality: 'defensive',
      capitalId: '156',
      provinces: ['156', '158', '496'],
      bonusTreasury: 1600,
    },
    {
      id: 'JPN',
      name: 'Ashikaga Şogunluğu',
      color: '#be123c',
      ideology: 'Şogunluk',
      personality: 'defensive',
      capitalId: '392',
      provinces: ['392'],
      bonusTreasury: 1000,
    },
    {
      id: 'DEL',
      name: 'Delhi Sultanlığı',
      color: '#14b8a6',
      ideology: 'Monarşi',
      personality: 'expansionist',
      capitalId: '356',
      provinces: ['356', '050', '524', '144'],
      bonusTreasury: 1200,
    },
    {
      id: 'ETH',
      name: 'Etiyopya İmparatorluğu',
      color: '#65a30d',
      ideology: 'İmparatorluk',
      personality: 'defensive',
      capitalId: '231',
      provinces: ['231', '232'],
      bonusTreasury: 850,
    },
    {
      id: 'AZT',
      name: 'Aztek İmparatorluğu',
      color: '#84cc16',
      ideology: 'İmparatorluk',
      personality: 'expansionist',
      capitalId: '484',
      provinces: ['484'],
    },
    {
      id: 'INC',
      name: 'İnka İmparatorluğu',
      color: '#d97706',
      ideology: 'İmparatorluk',
      personality: 'defensive',
      capitalId: '604',
      provinces: ['604', '068', '218', '152'],
    },
  ],
  '1914': [
    {
      id: 'OTT',
      name: 'Osmanlı İmparatorluğu',
      color: '#dc2626',
      ideology: 'Monarşi',
      personality: 'defensive',
      capitalId: '792',
      provinces: ['792', '760', '368', '422', '376', '275', '400', '682', '887', '414'],
      bonusTreasury: 1500,
    },
    {
      id: 'GER',
      name: 'Alman İmparatorluğu',
      color: '#475569',
      ideology: 'Monarşi',
      personality: 'expansionist',
      capitalId: '276',
      provinces: ['276', '516', '834', '120', '768'],
      bonusTreasury: 2000,
      bonusTech: 3,
    },
    {
      id: 'AUH',
      name: 'Avusturya-Macaristan',
      color: '#f59e0b',
      ideology: 'Monarşi',
      personality: 'expansionist',
      capitalId: '040',
      provinces: ['040', '348', '203', '703', '191', '705', '070'],
      bonusTreasury: 1650,
    },
    {
      id: 'GBR',
      name: 'Britanya İmparatorluğu',
      color: '#e11d48',
      ideology: 'Demokrasi',
      personality: 'mercantile',
      capitalId: '826',
      provinces: ['826', '372', '124', '036', '554', '356', '586', '050', '104', '144', '818', '729', '710', '566', '404', '800', '288', '196', '458'],
      bonusTreasury: 2500,
      bonusTech: 3,
    },
    {
      id: 'FRA',
      name: 'Fransa Cumhuriyeti',
      color: '#2563eb',
      ideology: 'Demokrasi',
      personality: 'diplomat',
      capitalId: '250',
      provinces: ['250', '012', '788', '504', '466', '562', '148', '686', '384', '450', '704', '116', '418'],
      bonusTreasury: 1900,
      bonusTech: 2,
    },
    {
      id: 'RUS',
      name: 'Rus İmparatorluğu',
      color: '#15803d',
      ideology: 'Monarşi',
      personality: 'expansionist',
      capitalId: '643',
      provinces: ['643', '804', '112', '616', '246', '233', '428', '440', '498', '268', '051', '031', '398', '860', '795', '417', '762'],
      bonusTreasury: 1950,
    },
    {
      id: 'ITA',
      name: 'İtalya Krallığı',
      color: '#10b981',
      ideology: 'Monarşi',
      personality: 'expansionist',
      capitalId: '380',
      provinces: ['380', '434', '232', '706'],
      bonusTreasury: 1300,
    },
    {
      id: 'USA',
      name: 'ABD',
      color: '#0ea5e9',
      ideology: 'Demokrasi',
      personality: 'mercantile',
      capitalId: '840',
      provinces: ['840', '608', '630'],
      bonusTreasury: 2400,
      bonusTech: 3,
    },
    {
      id: 'JPN',
      name: 'Japon İmparatorluğu',
      color: '#f43f5e',
      ideology: 'Monarşi',
      personality: 'expansionist',
      capitalId: '392',
      provinces: ['392', '408', '410', '158'],
      bonusTreasury: 1500,
      bonusTech: 2,
    },
    {
      id: 'CHN',
      name: 'Çin Cumhuriyeti',
      color: '#eab308',
      ideology: 'Cumhuriyet',
      personality: 'defensive',
      capitalId: '156',
      provinces: ['156', '496'],
      bonusTreasury: 1300,
    },
  ],
  '1936': [
    {
      id: 'TUR',
      name: 'Türkiye Cumhuriyeti',
      color: '#e11d48',
      ideology: 'Cumhuriyet',
      personality: 'defensive',
      capitalId: '792',
      provinces: ['792'],
      bonusTreasury: 1400,
      bonusTech: 2,
    },
    {
      id: 'GER',
      name: 'Almanya',
      color: '#52525b',
      ideology: 'Otokrasi',
      personality: 'expansionist',
      capitalId: '276',
      provinces: ['276'],
      bonusTreasury: 2300,
      bonusTech: 4,
    },
    {
      id: 'SOV',
      name: 'Sovyetler Birliği',
      color: '#991b1b',
      ideology: 'Sosyalizm',
      personality: 'expansionist',
      capitalId: '643',
      provinces: ['643', '804', '112', '268', '051', '031', '398', '860', '795', '417', '762'],
      bonusTreasury: 2200,
      bonusTech: 3,
    },
    {
      id: 'GBR',
      name: 'Birleşik Krallık',
      color: '#db2777',
      ideology: 'Demokrasi',
      personality: 'diplomat',
      capitalId: '826',
      provinces: ['826', '124', '036', '554', '356', '586', '050', '104', '144', '818', '729', '710', '566', '404', '196', '376', '275', '400', '458', 'NCY'],
      bonusTreasury: 2400,
      bonusTech: 4,
    },
    {
      id: 'FRA',
      name: 'Fransa',
      color: '#2563eb',
      ideology: 'Demokrasi',
      personality: 'defensive',
      capitalId: '250',
      provinces: ['250', '012', '788', '504', '760', '422', '466', '562', '148', '686', '450', '704', '116', '418'],
      bonusTreasury: 1950,
      bonusTech: 3,
    },
    {
      id: 'ITA',
      name: 'İtalya',
      color: '#16a34a',
      ideology: 'Otokrasi',
      personality: 'expansionist',
      capitalId: '380',
      provinces: ['380', '434', '232', '706'],
      bonusTreasury: 1550,
      bonusTech: 3,
    },
    {
      id: 'JPN',
      name: 'Japonya',
      color: '#f43f5e',
      ideology: 'İmparatorluk',
      personality: 'expansionist',
      capitalId: '392',
      provinces: ['392', '408', '410', '158'],
      bonusTreasury: 1850,
      bonusTech: 3,
    },
    {
      id: 'USA',
      name: 'ABD',
      color: '#0ea5e9',
      ideology: 'Demokrasi',
      personality: 'mercantile',
      capitalId: '840',
      provinces: ['840', '608', '630'],
      bonusTreasury: 2700,
      bonusTech: 4,
    },
    {
      id: 'YUG',
      name: 'Yugoslavya',
      color: '#6366f1',
      ideology: 'Monarşi',
      personality: 'defensive',
      capitalId: '688',
      provinces: ['688', '191', '070', '705', '499', '807', 'XKX'],
    },
    {
      id: 'CZS',
      name: 'Çekoslovakya',
      color: '#06b6d4',
      ideology: 'Demokrasi',
      personality: 'defensive',
      capitalId: '203',
      provinces: ['203', '703'],
    },
  ],
};

export const BUILDINGS: Record<
  BuildingId,
  { name: string; short: string; baseCost: number; color: string }
> = {
  farm: { name: 'Çiftlik', short: '+%15 Nüfus & Askere Alım', baseCost: 1200, color: '#34d399' },
  factory: { name: 'Fabrika', short: '+%22 Eyalet Geliri', baseCost: 1800, color: '#fbbf24' },
  fort: { name: 'Kale', short: '+%24 Savunma Bonusu', baseCost: 1600, color: '#94a3b8' },
  watchtower: { name: 'Gözetleme Kulesi', short: '-%25 İsyan & Savaş Sisi Açıcı', baseCost: 1100, color: '#38bdf8' },
  university: { name: 'Üniversite', short: '+%18 Teknoloji Araştırması', baseCost: 2200, color: '#c084fc' },
  port: { name: 'Liman', short: '+100 Donanma, +%18 Ticaret & Çıkarma', baseCost: 1900, color: '#0ea5e9' },
  reactor: { name: 'Nükleer Reaktör', short: 'Sv.8+ Atom Bombası Üretimi Açar', baseCost: 4500, color: '#facc15' },
};

export interface MegaProjectDef {
  id: string;
  name: string;
  cost: number;
  effect: string;
  color: string;
}

export const MEGA_PROJECTS: MegaProjectDef[] = [
  { id: 'central_bank', name: 'Merkez Bankası', cost: 6500, effect: 'Hazine enflasyon tavanını +%60 yükseltir & enflasyonu düşürür', color: '#fbbf24' },
  { id: 'high_speed_rail', name: 'Hızlı Tren & Lojistik Ağı', cost: 9500, effect: 'Tüm şehirlerde +%15 vergi & ekonomi verimi', color: '#38bdf8' },
  { id: 'military_academy', name: 'Yüksek Askerî Akademi', cost: 13000, effect: '+1 General Rütbesi & +%12 muharebe gücü', color: '#f43f5e' },
  { id: 'grand_monument', name: 'İmparatorluk Anıtı', cost: 16000, effect: '+15 İstikrar & -%30 tüm şehirlerde isyan riski', color: '#c084fc' },
  { id: 'space_center', name: 'Ulusal Uzay Üssü', cost: 28000, effect: '+2 Teknoloji Seviyesi & +4 Teknoloji Puanı', color: '#34d399' },
];

export const ARMY_DOCTRINES: Record<
  ArmyDoctrine,
  {
    name: string;
    subtitle: string;
    effect: string;
    counters: ArmyDoctrine | null;
    cost: number;
    color: string;
    upkeepMult: number;
    infantryPct: number;
    cavalryPct: number;
    artilleryPct: number;
  }
> = {
  balanced: {
    name: 'Dengeli Ordu',
    subtitle: 'Karma Piyade • Süvari • Topçu',
    effect: '+%5 genel savaş uyumu, dengeli bakım',
    counters: null,
    cost: 0,
    color: '#fbbf24',
    upkeepMult: 1.0,
    infantryPct: 60,
    cavalryPct: 20,
    artilleryPct: 20,
  },
  cavalry: {
    name: 'Yıldırım Süvari',
    subtitle: 'Hızlı Taarruz & Akın',
    effect: 'Ova/Çölde +%22 taarruz, Topçuya karşı +%10 bonus',
    counters: 'artillery',
    cost: 180,
    color: '#38bdf8',
    upkeepMult: 1.08,
    infantryPct: 35,
    cavalryPct: 50,
    artilleryPct: 15,
  },
  artillery: {
    name: 'Kuşatma Topçusu',
    subtitle: 'Kale Yıkıcı Ağır Batarya',
    effect: 'Düşman kale savunmasının %55’ini kırar, +%12 taarruz, Piyadeye +%10',
    counters: 'infantry',
    cost: 220,
    color: '#f97316',
    upkeepMult: 1.14,
    infantryPct: 40,
    cavalryPct: 10,
    artilleryPct: 50,
  },
  infantry: {
    name: 'Demir Piyade',
    subtitle: 'Sarsılmaz Cephe Savunması',
    effect: '+%18 savunma, -%18 ordu bakımı, Süvariye karşı +%10 bonus',
    counters: 'cavalry',
    cost: 160,
    color: '#34d399',
    upkeepMult: 0.82,
    infantryPct: 80,
    cavalryPct: 10,
    artilleryPct: 10,
  },
};

export const LEGACY_PERKS: Record<
  LegacyPerkId,
  { name: string; cost: number; desc: string; category: string }
> = {
  trade_network: {
    name: 'İpek & Ticaret Ağı',
    cost: 45,
    desc: 'Ticaret Anlaşması gelirlerini +%50, genel vergiyi +%8 artırır.',
    category: 'Ekonomi',
  },
  admin_reform: {
    name: 'Merkezi İdari Reform',
    cost: 50,
    desc: 'İmparatorluk Bürokrasi giderlerini -%35 azaltır, asimilasyonu hızlandırır.',
    category: 'Yönetim',
  },
  siege_corps: {
    name: 'İmparatorluk Topçu Ocağı',
    cost: 55,
    desc: 'Tüm ordulara +%10 saldırı gücü ve kalelere karşı ek kuşatma bonusu.',
    category: 'Askeri',
  },
  grand_diplomacy: {
    name: 'Büyük Diplomasi Geleneği',
    cost: 45,
    desc: 'Her tur +1 ekstra Diplomasi Puanı ve Ültimatom/İttifak kabul şansı artışı.',
    category: 'Diplomasi',
  },
  national_pride: {
    name: 'Ulusal Birlik Mirası',
    cost: 40,
    desc: 'İsyan artışını -%30 düşürür, insan gücü yenilenmesini +%15 artırır.',
    category: 'Toplum',
  },
  war_economy: {
    name: 'Seferberlik Sanayisi',
    cost: 60,
    desc: 'Savaşta ordu bakım maliyetini -%15 düşürür, bina bakımını azaltır.',
    category: 'Askeri',
  },
};

export const TERRAIN_META: Record<
  TerrainType,
  { name: string; defenseBonus: number; color: string }
> = {
  plains: { name: 'Ova', defenseBonus: 0, color: '#65a30d' },
  forest: { name: 'Orman', defenseBonus: 0.14, color: '#15803d' },
  hills: { name: 'Tepe', defenseBonus: 0.18, color: '#a16207' },
  mountains: { name: 'Dağlık', defenseBonus: 0.34, color: '#64748b' },
  desert: { name: 'Çöl', defenseBonus: 0.1, color: '#d97706' },
  tundra: { name: 'Tundra', defenseBonus: 0.2, color: '#38bdf8' },
  jungle: { name: 'Orman/Cangıl', defenseBonus: 0.24, color: '#059669' },
};

export const RESOURCE_META: Record<
  ResourceType,
  { name: string; bonus: string; color: string; tradePrice: number }
> = {
  grain: { name: 'Tahıl', bonus: '+%15 Nüfus Artışı & İstikrar', color: '#a3e635', tradePrice: 120 },
  iron: { name: 'Demir', bonus: '+%10 Ordu Gücü & Ucuz Asker', color: '#94a3b8', tradePrice: 180 },
  gold: { name: 'Altın', bonus: '+%35 Vergi Geliri', color: '#fbbf24', tradePrice: 260 },
  oil: { name: 'Petrol', bonus: '+%20 Ekonomi & Asker Lojistiği', color: '#f97316', tradePrice: 240 },
  silk: { name: 'İpek', bonus: '+%25 Ticaret Geliri', color: '#c084fc', tradePrice: 170 },
  timber: { name: 'Kereste', bonus: '-%15 Bina Maliyeti', color: '#34d399', tradePrice: 110 },
  uranium: { name: 'Uranyum', bonus: 'Nükleer Bomba %50 İndirim & +Teknoloji', color: '#22d3ee', tradePrice: 360 },
};

export const CITY_SPECIALIZATIONS: Record<
  CitySpecialization,
  { name: string; short: string; color: string; cost: number; desc: string }
> = {
  none: {
    name: 'Dengeli Şehir',
    short: 'Dengeli',
    color: '#94a3b8',
    cost: 0,
    desc: 'Standart şehir yönetimi (ekstra uzmanlaşma yok).',
  },
  trade: {
    name: 'Ticaret Merkezi',
    short: 'Ticaret',
    color: '#fbbf24',
    cost: 750,
    desc: '+%25 Şehir Vergi Geliri & +%15 Ticaret katkısı.',
  },
  industry: {
    name: 'Sanayi Üssü',
    short: 'Sanayi',
    color: '#f97316',
    cost: 800,
    desc: '+%35 Ekonomi Büyümesi & fabrika verimi artışı.',
  },
  fortress: {
    name: 'Askerî Garnizon',
    short: 'Garnizon',
    color: '#f43f5e',
    cost: 850,
    desc: '-%20 Asker Basım Maliyeti & +%18 Şehir Savunması.',
  },
  science: {
    name: 'Bilim & Üniversite Kenti',
    short: 'Bilim',
    color: '#38bdf8',
    cost: 850,
    desc: '+%40 Araştırma Katkısı & -%25 İsyan Riski.',
  },
};

export const ECONOMIC_CYCLE_META: Record<
  EconomicCycle,
  { name: string; color: string; taxMult: number; desc: string }
> = {
  boom: {
    name: 'Küresel Ekonomik Patlama',
    color: '#34d399',
    taxMult: 1.14,
    desc: 'Küresel piyasalarda canlılık: Tüm ülkelerde +%14 gelir ve hızlı yatırım!',
  },
  stable: {
    name: 'İstikrarlı Piyasalar',
    color: '#38bdf8',
    taxMult: 1.0,
    desc: 'Küresel ekonomi dengeli seyrediyor.',
  },
  recession: {
    name: 'Küresel Ekonomik Durgunluk',
    color: '#f43f5e',
    taxMult: 0.88,
    desc: 'Küresel daralma: Tüm ülkelerde -%12 gelir — bütçeni ve rezervlerini dikkatli yönet!',
  },
};

export interface IdeologyDef {
  id: IdeologyId;
  name: string;
  color: string;
  badge: string;
  leaderTitle: string;
  summary: string;
  taxMult: number;
  combatMult: number;
  recruitCostMult: number;
  researchMult: number;
  diplomacyBonus: number;
  unrestMult: number;
  changeCost: number;
}

export const IDEOLOGIES: Record<IdeologyId, IdeologyDef> = {
  democracy: {
    id: 'democracy',
    name: 'Demokrasi',
    color: '#38bdf8',
    badge: 'DEM',
    leaderTitle: 'Başbakan',
    summary: '+%15 Vergi, +%18 Araştırma, -%25 İsyan, +1 Diplomasi; asker basımı +%10 pahalı',
    taxMult: 1.15,
    combatMult: 1.0,
    recruitCostMult: 1.1,
    researchMult: 1.18,
    diplomacyBonus: 1,
    unrestMult: 0.75,
    changeCost: 1400,
  },
  republic: {
    id: 'republic',
    name: 'Cumhuriyet',
    color: '#10b981',
    badge: 'CUM',
    leaderTitle: 'Cumhurbaşkanı',
    summary: '+%8 Vergi, +%8 Araştırma, +%5 Savaş Gücü — dengeli modern devlet',
    taxMult: 1.08,
    combatMult: 1.05,
    recruitCostMult: 1.0,
    researchMult: 1.08,
    diplomacyBonus: 0.5,
    unrestMult: 0.88,
    changeCost: 1200,
  },
  monarchy: {
    id: 'monarchy',
    name: 'Monarşi',
    color: '#f59e0b',
    badge: 'MON',
    leaderTitle: 'Hükümdar',
    summary: '+%10 Savaş Gücü, +%10 Vergi, yüksek meşruiyet & hanedan diplomasisi',
    taxMult: 1.1,
    combatMult: 1.1,
    recruitCostMult: 0.96,
    researchMult: 0.96,
    diplomacyBonus: 0.6,
    unrestMult: 0.85,
    changeCost: 1500,
  },
  communism: {
    id: 'communism',
    name: 'Komünizm',
    color: '#ef4444',
    badge: 'KOM',
    leaderTitle: 'Genel Sekreter',
    summary: '-%22 Asker Maliyeti, +%10 Savaş Gücü, hızlı sanayi; -%8 Vergi, -0.5 Diplomasi',
    taxMult: 0.92,
    combatMult: 1.1,
    recruitCostMult: 0.78,
    researchMult: 1.04,
    diplomacyBonus: -0.5,
    unrestMult: 0.92,
    changeCost: 1400,
  },
  fascism: {
    id: 'fascism',
    name: 'Faşizm',
    color: '#a855f7',
    badge: 'FAŞ',
    leaderTitle: 'Başkomutan',
    summary: '+%20 Savaş Gücü, -%18 Asker Maliyeti; -1 Diplomasi & +%20 İsyan riski',
    taxMult: 0.98,
    combatMult: 1.2,
    recruitCostMult: 0.82,
    researchMult: 0.95,
    diplomacyBonus: -1,
    unrestMult: 1.2,
    changeCost: 1600,
  },
  theocracy: {
    id: 'theocracy',
    name: 'Teokrasi',
    color: '#14b8a6',
    badge: 'TEO',
    leaderTitle: 'Yüce Rehber',
    summary: '-%40 İsyan Riski, +%12 Savaş Gücü, yüksek istikrar; -%14 Araştırma',
    taxMult: 1.0,
    combatMult: 1.12,
    recruitCostMult: 0.92,
    researchMult: 0.86,
    diplomacyBonus: 0,
    unrestMult: 0.6,
    changeCost: 1400,
  },
};

export function inferIdeologyId(label?: string): IdeologyId {
  const s = (label ?? '').toLowerCase();
  if (s.includes('demok')) return 'democracy';
  if (s.includes('monar') || s.includes('saltanat') || s.includes('imparator') || s.includes('krall')) return 'monarchy';
  if (s.includes('komün') || s.includes('sosyal') || s.includes('sovyet')) return 'communism';
  if (s.includes('faş') || s.includes('otorit') || s.includes('diktat') || s.includes('reich')) return 'fascism';
  if (s.includes('teok') || s.includes('hilafet') || s.includes('islam')) return 'theocracy';
  return 'republic';
}

export function formatNationNameForIdeology(baseName: string, ideologyId: IdeologyId): string {
  const clean = baseName
    .replace(/\s+(Cumhuriyeti|Halk Cumhuriyeti|İmparatorluğu|Krallığı|Saltanatı|Federasyonu|Birliği|Devleti|İslam Devleti|Yüce Devleti)$/i, '')
    .trim();
  const root = clean || baseName;
  switch (ideologyId) {
    case 'democracy':
      return `${root} Federasyonu`;
    case 'republic':
      return `${root} Cumhuriyeti`;
    case 'monarchy':
      return `${root} İmparatorluğu`;
    case 'communism':
      return `${root} Halk Cumhuriyeti`;
    case 'fascism':
      return `Yüce ${root} Devleti`;
    case 'theocracy':
      return `Kutsal ${root} Devleti`;
  }
}

export interface NationalFocusDef {
  id: FocusId;
  branch: FocusBranch;
  tier: 1 | 2 | 3 | 4;
  name: string;
  desc: string;
  costGold: number;
  costLegacy: number;
  requires?: FocusId;
}

export const NATIONAL_FOCUSES: NationalFocusDef[] = [
  // Branch 1: Fetih & Ordu
  {
    id: 'conq_mobilization',
    branch: 'conquest',
    tier: 1,
    name: 'Genel Seferberlik Yasası',
    desc: 'Asker basım maliyeti -%12, maksimum insan gücü +%25 artar.',
    costGold: 1400,
    costLegacy: 10,
  },
  {
    id: 'conq_blitzkrieg',
    branch: 'conquest',
    tier: 2,
    name: 'Yıldırım Harekatı Doktrini',
    desc: 'Tüm ordulara kalıcı +%10 muharebe gücü kazandırır.',
    costGold: 2600,
    costLegacy: 18,
    requires: 'conq_mobilization',
  },
  {
    id: 'conq_iron_fortress',
    branch: 'conquest',
    tier: 3,
    name: 'Demir Kale & Lojistik',
    desc: 'Ordu bakım maliyeti -%15 düşer, savaş yorgunluğu %30 daha yavaş artar.',
    costGold: 4200,
    costLegacy: 25,
    requires: 'conq_blitzkrieg',
  },
  {
    id: 'conq_imperial_hegemony',
    branch: 'conquest',
    tier: 4,
    name: 'Cihan Hâkimiyeti Fermanı',
    desc: '+%15 savaş gücü, anında +1 Nükleer Bomba ve +1 General rütbesi.',
    costGold: 7500,
    costLegacy: 40,
    requires: 'conq_iron_fortress',
  },

  // Branch 2: Sanayi & Ekonomi
  {
    id: 'eco_industrialization',
    branch: 'economy',
    tier: 1,
    name: 'Beş Yıllık Kalkınma Planı',
    desc: 'Tüm şehirlerde +%12 vergi ve ekonomi geliri sağlar.',
    costGold: 1300,
    costLegacy: 10,
  },
  {
    id: 'eco_resource_boom',
    branch: 'economy',
    tier: 2,
    name: 'Stratejik Maden & Enerji Hamlesi',
    desc: 'Petrol/Demir/Uranyum eksikliği cezalarını yarıya indirir ve ticaret gelirini +%25 artırır.',
    costGold: 2500,
    costLegacy: 16,
    requires: 'eco_industrialization',
  },
  {
    id: 'eco_central_treasury',
    branch: 'economy',
    tier: 3,
    name: 'Altın Rezerv Reformu',
    desc: 'Enflasyon tavanını +%35 genişletir ve anında -%5 enflasyon düşürür.',
    costGold: 4000,
    costLegacy: 24,
    requires: 'eco_resource_boom',
  },
  {
    id: 'eco_golden_prosperity',
    branch: 'economy',
    tier: 4,
    name: 'Ekonomik Süper Güç',
    desc: '+%20 genel vergi geliri ve tüm şehirlere anında +150 ekonomi yatırımı.',
    costGold: 7000,
    costLegacy: 38,
    requires: 'eco_central_treasury',
  },

  // Branch 3: Diplomasi & Bilim
  {
    id: 'dip_foreign_corps',
    branch: 'diplomacy',
    tier: 1,
    name: 'Küresel Elçilik Ağı',
    desc: 'Her tur +1.5 ekstra Diplomasi Puanı ve ittifak/ticaret kabul şansı artışı.',
    costGold: 1200,
    costLegacy: 10,
  },
  {
    id: 'dip_puppet_doctrine',
    branch: 'diplomacy',
    tier: 2,
    name: 'Nüfuz Alanı & Uydu Doktrini',
    desc: 'Kukla ve vasal devletlerden alınan haraç +%40 artar, toprak satın alma %20 ucuzlar.',
    costGold: 2400,
    costLegacy: 18,
    requires: 'dip_foreign_corps',
  },
  {
    id: 'dip_shadow_agency',
    branch: 'diplomacy',
    tier: 3,
    name: 'Gölge İstihbarat Teşkilatı',
    desc: 'Casusluk operasyon başarı oranı +%25 artar, Karşı-İstihbarat seviyesi +1 yükselir.',
    costGold: 3800,
    costLegacy: 24,
    requires: 'dip_puppet_doctrine',
  },
  {
    id: 'dip_world_order',
    branch: 'diplomacy',
    tier: 4,
    name: 'Yeni Dünya Düzeni',
    desc: '+%25 Araştırma hızı, +2 Teknoloji Seviyesi ve Küresel Konsey’de çift oy ağırlığı.',
    costGold: 6800,
    costLegacy: 38,
    requires: 'dip_shadow_agency',
  },
];

export const LAWS: Record<
  LawId,
  { group: 'economy' | 'military' | 'governance'; name: string; effect: string; cost: number }
> = {
  tax_balanced: { group: 'economy', name: 'Dengeli Vergi', effect: 'Standart gelir & istikrar', cost: 0 },
  tax_feudal: { group: 'economy', name: 'Savaş Ekonomisi', effect: '+%18 Vergi, -2 İstikrar/tur', cost: 180 },
  tax_mercantile: { group: 'economy', name: 'Serbest Ticaret', effect: '+%22 Eyalet Gelişimi & +10% Gelir', cost: 220 },
  mil_volunteer: { group: 'military', name: 'Gönüllü Ordu', effect: '-%15 Ordu Bakım Maliyeti', cost: 0 },
  mil_conscription: { group: 'military', name: 'Zorunlu Askerlik', effect: '+%40 Askere Alım Kapasitesi', cost: 200 },
  mil_professional: { group: 'military', name: 'Profesyonel Ordu', effect: '+%18 Savaş Gücü (+%12 Bakım)', cost: 260 },
  gov_central: { group: 'governance', name: 'Merkezi Otorite', effect: '+%30 Hızlı Asimilasyon', cost: 0 },
  gov_tolerant: { group: 'governance', name: 'Hoşgörü Fermanı', effect: '-%50 İsyan Riski & +1 Diplomasi', cost: 200 },
};

export const FORMABLE_NATIONS: FormableNationDef[] = [
  {
    id: 'GREAT_OTTOMAN',
    name: 'Büyük Osmanlı İmparatorluğu',
    color: '#b91c1c',
    requiredProvinces: ['792', '300', '100', '760', '368', '818'],
    description: 'Anadolu, Balkanlar, Levant ve Mısır’ı tek sancak altında birleştir!',
    bonusTreasury: 2000,
    bonusTechPoints: 4,
  },
  {
    id: 'TURAN',
    name: 'Büyük Türk Birliği (Turan)',
    color: '#0284c7',
    requiredProvinces: ['792', '031', '398', '860', '795', '417'],
    description: 'Anadolu’dan Orta Asya bozkırlarına uzanan büyük birlik.',
    bonusTreasury: 2200,
    bonusTechPoints: 5,
  },
  {
    id: 'ROMAN_EMPIRE',
    name: 'Roma İmparatorluğu',
    color: '#9333ea',
    requiredProvinces: ['380', '250', '724', '300', '792', '818'],
    description: 'Akdeniz’i yeniden Mare Nostrum ilan et!',
    bonusTreasury: 2600,
    bonusTechPoints: 5,
  },
  {
    id: 'EU_FED',
    name: 'Avrupa Federasyonu',
    color: '#1d4ed8',
    requiredProvinces: ['276', '250', '380', '724', '616', '528'],
    description: 'Avrupa kıtasını tek bayrak altında topla.',
    bonusTreasury: 2500,
    bonusTechPoints: 6,
  },
  {
    id: 'ARAB_CALIPHATE',
    name: 'Büyük Arap Birliği',
    color: '#059669',
    requiredProvinces: ['682', '818', '368', '760', '434', '012'],
    description: 'Ortadoğu ve Kuzey Afrika’yı birleştiren büyük güç.',
    bonusTreasury: 2100,
    bonusTechPoints: 4,
  },
  {
    id: 'BYZANTINE',
    name: 'Bizans İmparatorluğu',
    color: '#7c3aed',
    requiredProvinces: ['300', '792', '100', '807'],
    description: 'Konstantinopolis ve Ege’yi yeniden tek taç altında topla!',
    bonusTreasury: 1900,
    bonusTechPoints: 4,
  },
  {
    id: 'SOVIET_UNION',
    name: 'Sovyet Sosyalist Cumhuriyetler',
    color: '#991b1b',
    requiredProvinces: ['643', '804', '112', '398', '268', '031', '860'],
    description: 'Avrasya cumhuriyetlerini kızıl bayrak altında birleştir.',
    bonusTreasury: 2500,
    bonusTechPoints: 5,
  },
  {
    id: 'GERMAN_EMPIRE',
    name: 'Büyük Alman İmparatorluğu',
    color: '#334155',
    requiredProvinces: ['276', '040', '616', '203'],
    description: 'Orta Avrupa’daki Alman topraklarını bir araya getir.',
    bonusTreasury: 2200,
    bonusTechPoints: 4,
  },
  {
    id: 'AUSTRO_HUNGARY',
    name: 'Avusturya-Macaristan İmparatorluğu',
    color: '#d97706',
    requiredProvinces: ['040', '348', '203', '703', '191', '705'],
    description: 'Tuna havzasını yeniden imparatorlukta birleştir.',
    bonusTreasury: 2000,
    bonusTechPoints: 4,
  },
  {
    id: 'SCANDINAVIA',
    name: 'İskandinav Birliği',
    color: '#0369a1',
    requiredProvinces: ['752', '578', '208', '246', '352'],
    description: 'Kuzey krallıklarını Kalmar ruhuyla birleştir.',
    bonusTreasury: 1800,
    bonusTechPoints: 4,
  },
  {
    id: 'IBERIA',
    name: 'İber Birliği',
    color: '#ca8a04',
    requiredProvinces: ['724', '620'],
    description: 'İspanya ve Portekiz’i tek taç altında birleştir.',
    bonusTreasury: 1600,
    bonusTechPoints: 3,
  },
  {
    id: 'POL_LIT',
    name: 'Lehistan-Litvanya Birliği',
    color: '#db2777',
    requiredProvinces: ['616', '440', '112', '804'],
    description: 'Doğu Avrupa’nın tarihî süper gücünü dirilt.',
    bonusTreasury: 2000,
    bonusTechPoints: 4,
  },
  {
    id: 'PERSIAN_EMPIRE',
    name: 'Büyük Pers İmparatorluğu',
    color: '#0f766e',
    requiredProvinces: ['364', '368', '004', '795', '031', '051'],
    description: 'İran’dan Mezopotamya ve Kafkasya’ya uzanan imparatorluk.',
    bonusTreasury: 2100,
    bonusTechPoints: 4,
  },
  {
    id: 'MONGOL_EMPIRE',
    name: 'Büyük Moğol İmparatorluğu',
    color: '#b45309',
    requiredProvinces: ['496', '156', '398', '643', '860'],
    description: 'Bozkırların efsanevi cihan imparatorluğunu yeniden kur!',
    bonusTreasury: 3000,
    bonusTechPoints: 6,
  },
  {
    id: 'YUGOSLAVIA',
    name: 'Yugoslav Federasyonu',
    color: '#4f46e5',
    requiredProvinces: ['688', '191', '070', '705', '499', '807'],
    description: 'Güney Slav halklarını tek federasyonda birleştir.',
    bonusTreasury: 1700,
    bonusTechPoints: 3,
  },
  {
    id: 'GRAN_COLOMBIA',
    name: 'Büyük Kolombiya',
    color: '#eab308',
    requiredProvinces: ['170', '862', '218'],
    description: 'And dağları ve Karayip kıyılarında büyük birlik.',
    bonusTreasury: 1800,
    bonusTechPoints: 3,
  },
  {
    id: 'AFRICAN_UNION',
    name: 'Afrika Birliği',
    color: '#15803d',
    requiredProvinces: ['818', '710', '566', '231', '404', '012'],
    description: 'Afrika kıtasının tüm büyük merkezlerini birleştir.',
    bonusTreasury: 2800,
    bonusTechPoints: 6,
  },
  {
    id: 'GREATER_KURDISTAN',
    name: 'Birleşik Kürdistan',
    color: '#facc15',
    requiredProvinces: ['368', '760', '364'],
    description: 'Ortadoğu’da tarihi birliği sağla ve bölgesel güç ol.',
    bonusTreasury: 1900,
    bonusTechPoints: 4,
  },
];

export const HISTORICAL_EVENTS: HistoricalEvent[] = [
  {
    id: 'gold_vein',
    title: 'Yeni Altın Damarı Bulundu!',
    description: 'Madencilerimiz sınır bölgelerinde zengin bir altın damarı keşfetti. Fakat aşırı altın akışı enflasyonu tetikleyebilir!',
    choices: [
      { label: 'Doğrudan Hazineye Aktar', effectText: '+550 Altın, +%2.5 Enflasyon', treasuryDelta: 550, inflationDelta: 2.5 },
      { label: 'Merkez Rezervine ve Bilime Yatır', effectText: '+220 Altın, +45 Araştırma, -%1 Enflasyon', treasuryDelta: 220, techProgressDelta: 45, inflationDelta: -1 },
    ],
  },
  {
    id: 'military_reformer',
    title: 'Dâhi Komutan Önerisi',
    description: 'Genç bir subay yeni piyade düzeni ve ikmal reformu öneriyor.',
    choices: [
      { label: 'Reformu Destekle', effectText: '-240 Altın, +2.200 İnsan Gücü', treasuryDelta: -240, manpowerDelta: 2200 },
      { label: 'Araştırma Kuruluna Al', effectText: '+55 Araştırma, +4 İstikrar', techProgressDelta: 55, stabilityDelta: 4 },
    ],
  },
  {
    id: 'inflation_crisis',
    title: 'Piyasalarda Fiyat Artışı',
    description: 'Tüccar loncaları para değerindeki dalgalanma yüzünden şikayetçi. Nasıl müdahale edelim?',
    choices: [
      { label: 'Sıkı Para Politikası Uygula', effectText: '-220 Altın, -%4 Enflasyon, +4 İstikrar', treasuryDelta: -220, inflationDelta: -4, stabilityDelta: 4 },
      { label: 'Darphanede Para Bas', effectText: '+420 Altın, +%4.5 Enflasyon, -4 İstikrar', treasuryDelta: 420, inflationDelta: 4.5, stabilityDelta: -4 },
    ],
  },
  {
    id: 'merchant_guild',
    title: 'Büyük Kervan & Ticaret Fuarı',
    description: 'Yabancı tüccarlar başkentinde uluslararası ticaret fuarı kurmak istiyor.',
    choices: [
      { label: 'Vergi İndirimiyle Aç', effectText: '+450 Altın, +5 İstikrar', treasuryDelta: 450, stabilityDelta: 5 },
      { label: 'Diplomatik Zirveye Çevir', effectText: '+250 Altın, +4 Diplomasi Puanı', treasuryDelta: 250, diplomacyDelta: 4 },
    ],
  },
  {
    id: 'border_tension',
    title: 'Sınırda Gerginlik',
    description: 'Sınır garnizonları komşu askerlerle sürtüşme yaşadı. Halk kararını bekliyor.',
    choices: [
      { label: 'Orduyu Teyakkuza Geçir', effectText: 'Başkentte +1.200 Asker, -150 Altın', treasuryDelta: -150, armyInCapital: 1200 },
      { label: 'Diplomatik Nota Gönder', effectText: '+3 Diplomasi, +5 İstikrar', diplomacyDelta: 3, stabilityDelta: 5 },
    ],
  },
  {
    id: 'harvest_boom',
    title: 'Bereketli Hasat Yılı',
    description: 'Ülke genelinde olağanüstü verimli hasat alındı, halkın morali yüksek.',
    choices: [
      { label: 'Halka Dağıt', effectText: '+10 İstikrar, +200 Altın', stabilityDelta: 10, treasuryDelta: 200 },
      { label: 'İhraç Et', effectText: '+550 Altın', treasuryDelta: 550 },
    ],
  },
  {
    id: 'uranium_discovery',
    title: 'Stratejik Uranyum & Petrol Keşfi!',
    description: 'Jeologlar ülkenin dağlık kesiminde dev enerji ve maden rezervi buldu. Yabancı yatırımcılar pay istiyor.',
    choices: [
      { label: 'Devletleştir ve Araştır', effectText: '-400 Altın, +90 Araştırma, +8 Miras (Zincir Olay!)', treasuryDelta: -400, techProgressDelta: 90, legacyDelta: 8, nextEventId: 'energy_boom_followup' },
      { label: 'Hemen Satışa Çıkar', effectText: '+1.600 Altın, +%1.5 Enflasyon', treasuryDelta: 1600, inflationDelta: 1.5 },
    ],
  },
  {
    id: 'ideological_awakening',
    title: 'Büyük Siyasi Uyanış',
    description: 'Başkentte reformcular ve gelenekçiler arasında büyük bir tartışma başladı. Devletin rotasını belirleme vakti!',
    choices: [
      { label: 'Demokratik Reformları Başlat', effectText: 'Rejim -> Demokrasi, +8 İstikrar, +60 Araştırma', ideologyShift: 'democracy', stabilityDelta: 8, techProgressDelta: 60 },
      { label: 'Güçlü Merkezi Otorite Kur', effectText: 'Rejim -> Faşizm, Başkentte +1.800 Asker, -6 İstikrar', ideologyShift: 'fascism', armyInCapital: 1800, stabilityDelta: -6 },
      { label: 'Mevcut Düzeni Koru', effectText: '+5 İstikrar, +5 Miras Puanı', stabilityDelta: 5, legacyDelta: 5 },
    ],
  },
  {
    id: 'coup_rumors',
    title: 'Kışlada Darbe Söylentileri!',
    description: 'İstihbarat, bazı generallerin gizli toplantılar yaptığını bildirdi. Müdahale etmezsen kriz büyüyebilir.',
    choices: [
      { label: 'Orduya Zam ve Terfi Ver', effectText: '-650 Altın, +6 İstikrar, +1.500 İnsan Gücü', treasuryDelta: -650, stabilityDelta: 6, manpowerDelta: 1500 },
      { label: 'Sert Tasfiye Başlat', effectText: '-8 İstikrar, +10 Miras (Zincir Olay!)', stabilityDelta: -8, legacyDelta: 10, nextEventId: 'coup_aftermath' },
    ],
  },
];

export const CHAIN_FOLLOWUP_EVENTS: Record<string, HistoricalEvent> = {
  energy_boom_followup: {
    id: 'energy_boom_followup',
    title: 'Enerji Hamlesi Meyvelerini Verdi!',
    description: 'Devletleştirdiğin enerji ve maden sahaları tam kapasite üretime geçti. Sanayi ve bilim patlama yaşıyor!',
    choices: [
      { label: 'Sanayi Fonuna Aktar', effectText: '+2.400 Altın, +100 Araştırma', treasuryDelta: 2400, techProgressDelta: 100 },
      { label: 'Askerî Üretime Yönlendir', effectText: 'Başkentte +3.000 Asker, +3.000 İnsan Gücü', armyInCapital: 3000, manpowerDelta: 3000 },
    ],
  },
  coup_aftermath: {
    id: 'coup_aftermath',
    title: 'Tasfiye Sonrası Yeni Düzen',
    description: 'Darbe girişimi bastırıldı. Halk kararlı liderliğini destekliyor; meclis yeni anayasa paketi önerdi.',
    choices: [
      { label: 'İstikrar ve Refah Paketi', effectText: '+14 İstikrar, +900 Altın', stabilityDelta: 14, treasuryDelta: 900 },
      { label: 'Sıkıyönetim ve Ordu Güçlendirme', effectText: '+8 İstikrar, Başkentte +2.200 Asker', stabilityDelta: 8, armyInCapital: 2200 },
    ],
  },
};

export const IMPERIUM_ACHIEVEMENTS: {
  id: string;
  name: string;
  description: string;
  category: 'Fetih' | 'Ekonomi' | 'Diplomasi' | 'Özel';
}[] = [
  { id: 'first_conquest', name: 'İlk Fetih', description: 'Bir savaşta en az 1 şehir ilhak et.', category: 'Fetih' },
  { id: 'empire_15', name: 'Bölgesel Güç', description: 'Tek bir kampanyada 20 şehre ulaş.', category: 'Fetih' },
  { id: 'empire_40', name: 'Cihan İmparatorluğu', description: 'Tek bir kampanyada 55 şehre ulaş.', category: 'Fetih' },
  { id: 'world_conquest', name: 'Mutlak Dünya Hâkimi', description: 'Dünyadaki tüm kara şehirlerini fethet!', category: 'Fetih' },
  { id: 'form_nation', name: 'Tarih Yazan', description: 'Bir Kurulabilir Devlet ilan et.', category: 'Fetih' },
  { id: 'nuclear_age', name: 'Atom Çağı', description: 'İlk Nükleer Bombanı üret veya fırlat.', category: 'Fetih' },
  { id: 'shattered_king', name: 'Kaosun Efendisi', description: 'Parçalanmış Dünya senaryosunda 25 şehre ulaş.', category: 'Fetih' },
  { id: 'diplomat', name: 'Büyük Diplomat', description: 'Başka bir devletle İttifak kur.', category: 'Diplomasi' },
  { id: 'alaska_buyer', name: 'Alaska Tüccarı', description: 'Altın ödeyerek başka bir ülkeden şehir satın al.', category: 'Diplomasi' },
  { id: 'puppet_master', name: 'Kukla Ustası', description: 'Bir ülkeyi Kukla Devletin haline getir.', category: 'Diplomasi' },
  { id: 'shadow_agent', name: 'Gölge Ajan', description: 'Başarılı bir Casusluk Operasyonu düzenle.', category: 'Diplomasi' },
  { id: 'council_voice', name: 'Küresel Konsey Sesi', description: 'Bir Küresel Konsey (BM) oylamasına katıl.', category: 'Diplomasi' },
  { id: 'tech_10', name: 'Aydınlanma Çağı', description: 'Teknoloji Seviyesi 10’a ulaş.', category: 'Ekonomi' },
  { id: 'mega_builder', name: 'Harikalar Mimarı', description: 'Bir Mega Proje (Harika) inşa et.', category: 'Ekonomi' },
  { id: 'resource_baron', name: 'Kaynak Baronu', description: 'Başka bir ülkeyle Stratejik Kaynak ticareti yap.', category: 'Ekonomi' },
  { id: 'sea_blockader', name: 'Denizlerin Efendisi', description: 'Savaşta bir düşman ülkeye Deniz Ablukası uygula.', category: 'Ekonomi' },
  { id: 'wealthy_empire', name: 'Altın Hazine', description: 'Hazinede 25.000 altına ulaş.', category: 'Ekonomi' },
  { id: 'ideology_shift', name: 'Devrimci Lider', description: 'Ülkenin rejimini/ideolojisini değiştir.', category: 'Özel' },
  { id: 'focus_master', name: 'Büyük Vizyon', description: 'Ulusal Odak Ağacından en az 4 odak aç.', category: 'Özel' },
  { id: 'scenario_creator', name: 'Dünya Mimarı', description: 'Senaryo Editöründe kendi özel senaryonu kaydet.', category: 'Özel' },
];

export const DIFFICULTY_META = {
  normal: { name: 'Normal', desc: 'Dengeli ekonomi ve yapay zeka' },
  hard: { name: 'Zor', desc: 'AI +%22 gelir & +%10 savaş gücü' },
  legendary: { name: 'Efsanevi', desc: 'AI +%45 gelir & +%18 savaş gücü, sert koalisyon' },
} as const;

export const AI_AGGRESSION_META = {
  normal: { name: 'Normal', desc: 'İlk 6 tur barış & ekonomi, dünyada en fazla 12 aktif savaş (turda maks 2)' },
  high: { name: 'Yüksek', desc: '4. turdan sonra aktif genişleme, en fazla 20 eşzamanlı savaş (turda maks 3)' },
  chaos: { name: 'Kaos', desc: '2. turdan itibaren yoğun çatışmalar, en fazla 28 savaş (turda maks 5)' },
} as const;

/** Authentic 2026 country populations (in millions) so ledger & map show realistic global scale */
export const REAL_COUNTRY_POP_MILLIONS: Record<string, number> = {
  '156': 1410, '356': 1435, '840': 336, '360': 279, '586': 245, '566': 228,
  '076': 217, '050': 174, '643': 144, '484': 130, '231': 129, '392': 124,
  '608': 118, '818': 114, '180': 105, '704': 100, '364': 89, '792': 85.5,
  '276': 84.5, '764': 72, '826': 68.5, '250': 68.2, '834': 68, '710': 61,
  '380': 59, '404': 56, '104': 55, '170': 52.5, '410': 51.7, '800': 49,
  '729': 49, '724': 48.5, '032': 46.5, '012': 46, '368': 46, '004': 42,
  '124': 40.5, '504': 38, '616': 37.5, '682': 37, '804': 37, '024': 37,
  '860': 36.5, '887': 35, '458': 34.5, '604': 34.5, '288': 34, '508': 34,
  '450': 31, '524': 31, '862': 29, '384': 29, '120': 28.5, '562': 27,
  '036': 27, '408': 26.2, '760': 24, '158': 23.5, '466': 23.5, '854': 23,
  '144': 22, '454': 21, '894': 20.5, '398': 20.1, '152': 19.6, '642': 19,
  '706': 18.5, '148': 18.5, '218': 18.2, '686': 18, '528': 17.9, '320': 17.8,
  '116': 17, '716': 16.5, '324': 14.2, '646': 14, '204': 13.8, '108': 13.5,
  '788': 12.5, '068': 12.4, '332': 11.8, '056': 11.8, '400': 11.4, '214': 11.3,
  '192': 11.1, '728': 11.2, '203': 10.9, '752': 10.6, '620': 10.5, '300': 10.4,
  '762': 10.3, '031': 10.2, '598': 10.3, '340': 10.6, '784': 10, '376': 9.8,
  '348': 9.6, '112': 9.2, '040': 9.1, '756': 8.9, '694': 8.8, '768': 9.1,
  '418': 7.6, '417': 7.1, '434': 6.9, '600': 6.8, '558': 7, '688': 6.6,
  '795': 6.5, '100': 6.4, '222': 6.3, '178': 6.1, '208': 5.95, '246': 5.6,
  '578': 5.55, '703': 5.45, '275': 5.4, '372': 5.3, '422': 5.3, '554': 5.25,
  '188': 5.2, '430': 5.4, '140': 5.6, '478': 4.9, '512': 4.7, '591': 4.5,
  '414': 4.3, '191': 3.85, '232': 3.75, '268': 3.7, '496': 3.45, '858': 3.4,
  '070': 3.2, '051': 3.0, '440': 2.88, '388': 2.8, '634': 2.8, '008': 2.75,
  '270': 2.75, '072': 2.68, '516': 2.6, '498': 2.5, '266': 2.45, '426': 2.3,
  '705': 2.12, '624': 2.15, '428': 1.87, '807': 1.83, '226': 1.7, 'XKX': 1.6,
  '780': 1.53, '233': 1.37, '626': 1.36, '480': 1.26, '748': 1.2, '262': 1.15,
  '196': 0.92, '242': 0.93, '328': 0.81, '064': 0.79, '732': 0.6, '442': 0.67,
  '499': 0.62, '740': 0.62, '096': 0.45, '084': 0.41, '044': 0.41, '352': 0.39,
  'NCY': 0.38, '548': 0.33, '090': 0.74, '304': 0.056,
};

export const ERA_POP_MULTIPLIER: Record<ScenarioId, number> = {
  '1444': 0.075,
  '1914': 0.23,
  '1936': 0.28,
  '2026': 1.0,
  '2026_alt': 1.0,
  shattered: 1.0,
  custom: 1.0,
};

/** Authentic real-world regimes for 2026 / 2026_alt (fixes 181/181 Cumhuriyet issue!) */
export const MODERN_COUNTRY_IDEOLOGIES: Record<string, { label: string; id: IdeologyId }> = {
  // Constitutional & Absolute Monarchies
  '826': { label: 'Monarşi', id: 'monarchy' },
  '724': { label: 'Monarşi', id: 'monarchy' },
  '392': { label: 'Monarşi', id: 'monarchy' },
  '752': { label: 'Monarşi', id: 'monarchy' },
  '578': { label: 'Monarşi', id: 'monarchy' },
  '208': { label: 'Monarşi', id: 'monarchy' },
  '528': { label: 'Monarşi', id: 'monarchy' },
  '056': { label: 'Monarşi', id: 'monarchy' },
  '442': { label: 'Monarşi', id: 'monarchy' },
  '682': { label: 'Monarşi', id: 'monarchy' },
  '400': { label: 'Monarşi', id: 'monarchy' },
  '504': { label: 'Monarşi', id: 'monarchy' },
  '512': { label: 'Monarşi', id: 'monarchy' },
  '634': { label: 'Monarşi', id: 'monarchy' },
  '784': { label: 'Monarşi', id: 'monarchy' },
  '414': { label: 'Monarşi', id: 'monarchy' },
  '764': { label: 'Monarşi', id: 'monarchy' },
  '458': { label: 'Monarşi', id: 'monarchy' },
  '116': { label: 'Monarşi', id: 'monarchy' },
  '064': { label: 'Monarşi', id: 'monarchy' },
  '096': { label: 'Monarşi', id: 'monarchy' },
  '426': { label: 'Monarşi', id: 'monarchy' },
  '748': { label: 'Monarşi', id: 'monarchy' },
  // Socialist / Communist One-Party States
  '156': { label: 'Komünizm', id: 'communism' },
  '408': { label: 'Komünizm', id: 'communism' },
  '704': { label: 'Komünizm', id: 'communism' },
  '192': { label: 'Komünizm', id: 'communism' },
  '418': { label: 'Komünizm', id: 'communism' },
  // Theocratic States
  '364': { label: 'Teokrasi', id: 'theocracy' },
  '004': { label: 'Teokrasi', id: 'theocracy' },
  // Authoritarian / Strongman Regimes
  '104': { label: 'Faşizm', id: 'fascism' },
  '232': { label: 'Faşizm', id: 'fascism' },
  '795': { label: 'Faşizm', id: 'fascism' },
  '112': { label: 'Faşizm', id: 'fascism' },
  // Parliamentary / Liberal Democracies
  '840': { label: 'Demokrasi', id: 'democracy' },
  '276': { label: 'Demokrasi', id: 'democracy' },
  '250': { label: 'Demokrasi', id: 'democracy' },
  '380': { label: 'Demokrasi', id: 'democracy' },
  '124': { label: 'Demokrasi', id: 'democracy' },
  '036': { label: 'Demokrasi', id: 'democracy' },
  '554': { label: 'Demokrasi', id: 'democracy' },
  '410': { label: 'Demokrasi', id: 'democracy' },
  '158': { label: 'Demokrasi', id: 'democracy' },
  '246': { label: 'Demokrasi', id: 'democracy' },
  '352': { label: 'Demokrasi', id: 'democracy' },
  '756': { label: 'Demokrasi', id: 'democracy' },
  '040': { label: 'Demokrasi', id: 'democracy' },
  '616': { label: 'Demokrasi', id: 'democracy' },
  '203': { label: 'Demokrasi', id: 'democracy' },
  '300': { label: 'Demokrasi', id: 'democracy' },
  '620': { label: 'Demokrasi', id: 'democracy' },
  '372': { label: 'Demokrasi', id: 'democracy' },
  '376': { label: 'Demokrasi', id: 'democracy' },
  '356': { label: 'Demokrasi', id: 'democracy' },
  '076': { label: 'Demokrasi', id: 'democracy' },
  '032': { label: 'Demokrasi', id: 'democracy' },
  '152': { label: 'Demokrasi', id: 'democracy' },
  '484': { label: 'Demokrasi', id: 'democracy' },
  '710': { label: 'Demokrasi', id: 'democracy' },
  '804': { label: 'Demokrasi', id: 'democracy' },
  '642': { label: 'Demokrasi', id: 'democracy' },
  '100': { label: 'Demokrasi', id: 'democracy' },
  '191': { label: 'Demokrasi', id: 'democracy' },
  '705': { label: 'Demokrasi', id: 'democracy' },
  '703': { label: 'Demokrasi', id: 'democracy' },
  '233': { label: 'Demokrasi', id: 'democracy' },
  '428': { label: 'Demokrasi', id: 'democracy' },
  '440': { label: 'Demokrasi', id: 'democracy' },
  '858': { label: 'Demokrasi', id: 'democracy' },
  '188': { label: 'Demokrasi', id: 'democracy' },
  '196': { label: 'Demokrasi', id: 'democracy' },
  // Republics (explicit clarity for key countries)
  '792': { label: 'Cumhuriyet', id: 'republic' },
  '643': { label: 'Cumhuriyet', id: 'republic' },
  '031': { label: 'Cumhuriyet', id: 'republic' },
  '051': { label: 'Cumhuriyet', id: 'republic' },
  '268': { label: 'Cumhuriyet', id: 'republic' },
  '398': { label: 'Cumhuriyet', id: 'republic' },
  '860': { label: 'Cumhuriyet', id: 'republic' },
  '818': { label: 'Cumhuriyet', id: 'republic' },
  '368': { label: 'Cumhuriyet', id: 'republic' },
  '760': { label: 'Cumhuriyet', id: 'republic' },
  '586': { label: 'Cumhuriyet', id: 'republic' },
  '360': { label: 'Cumhuriyet', id: 'republic' },
  '566': { label: 'Cumhuriyet', id: 'republic' },
};

/** Authentic regimes for non-template countries in 1914 / 1936 */
export const HISTORICAL_1936_REPUBLICS = new Set([
  '840', '484', '076', '032', '152', '170', '604', '862', '068', '218', '858', '600',
  '192', '756', '246', '616', '203', '703', '156', '372', '620', '724', '233', '428', '440',
  '188', '591', '320', '340', '222', '558', '214', '332', '430',
]);
export const HISTORICAL_1936_COMMUNIST = new Set(['496']);

export function getAuthenticScenarioIdeology(
  scenarioId: ScenarioId,
  countryId: string,
): { label: string; id: IdeologyId } {
  if (scenarioId === '2026' || scenarioId === '2026_alt') {
    return MODERN_COUNTRY_IDEOLOGIES[countryId] ?? { label: 'Cumhuriyet', id: 'republic' };
  }
  if (scenarioId === '1936') {
    if (HISTORICAL_1936_COMMUNIST.has(countryId)) return { label: 'Komünizm', id: 'communism' };
    if (HISTORICAL_1936_REPUBLICS.has(countryId)) return { label: 'Cumhuriyet', id: 'republic' };
    if (countryId === '620' || countryId === '300') return { label: 'Faşizm', id: 'fascism' };
    return { label: 'Monarşi', id: 'monarchy' };
  }
  if (scenarioId === '1914') {
    if (HISTORICAL_1936_REPUBLICS.has(countryId)) return { label: 'Cumhuriyet', id: 'republic' };
    return { label: 'Monarşi', id: 'monarchy' };
  }
  // 1444 & fallback
  if (countryId === '756' || countryId === '380') return { label: 'Cumhuriyet', id: 'republic' };
  return { label: 'Monarşi', id: 'monarchy' };
}

export function deterministicNationColor(id: string): string {
  const palette = [
    '#e11d48', '#2563eb', '#16a34a', '#d97706', '#9333ea',
    '#0891b2', '#ea580c', '#4f46e5', '#059669', '#db2777',
    '#ca8a04', '#0284c7', '#7c3aed', '#be123c', '#15803d',
  ];
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return palette[Math.abs(hash) % palette.length];
}
