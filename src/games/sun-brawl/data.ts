import type {
  BrawlerId,
  BrawlerRarity,
  BrawlerSpec,
  BrawlMode,
  StarrDropRarity,
  TrophyRoadMilestone,
} from './types';

export const RARITY_META: Record<
  BrawlerRarity,
  { name: string; color: string; bg: string; border: string }
> = {
  starter: {
    name: 'Başlangıç',
    color: '#93c5fd',
    bg: 'rgba(59,130,246,0.18)',
    border: '#60a5fa',
  },
  rare: {
    name: 'Ender',
    color: '#4ade80',
    bg: 'rgba(34,197,94,0.18)',
    border: '#22c55e',
  },
  super_rare: {
    name: 'Süper Ender',
    color: '#38bdf8',
    bg: 'rgba(14,165,233,0.2)',
    border: '#0ea5e9',
  },
  epic: {
    name: 'Destansı',
    color: '#c084fc',
    bg: 'rgba(168,85,247,0.22)',
    border: '#a855f7',
  },
  mythic: {
    name: 'Gizemli',
    color: '#fb7185',
    bg: 'rgba(244,63,94,0.22)',
    border: '#f43f5e',
  },
  legendary: {
    name: 'Efsanevi',
    color: '#fde047',
    bg: 'rgba(234,179,8,0.24)',
    border: '#facc15',
  },
};

export const STARR_DROP_META: Record<
  StarrDropRarity,
  { name: string; color: string; glow: string; goldMin: number; goldMax: number; brawlerChance: number }
> = {
  rare: { name: 'ENDER', color: '#22c55e', glow: 'rgba(34,197,94,0.55)', goldMin: 60, goldMax: 110, brawlerChance: 0.0 },
  super_rare: { name: 'SÜPER ENDER', color: '#0ea5e9', glow: 'rgba(14,165,233,0.6)', goldMin: 120, goldMax: 210, brawlerChance: 0.05 },
  epic: { name: 'DESTANSI', color: '#a855f7', glow: 'rgba(168,85,247,0.65)', goldMin: 220, goldMax: 360, brawlerChance: 0.16 },
  mythic: { name: 'GİZEMLİ', color: '#f43f5e', glow: 'rgba(244,63,94,0.72)', goldMin: 380, goldMax: 580, brawlerChance: 0.35 },
  legendary: { name: 'EFSANEVİ!!', color: '#facc15', glow: 'rgba(250,204,21,0.88)', goldMin: 650, goldMax: 1000, brawlerChance: 0.72 },
};

export const BRAWLERS: Record<BrawlerId, BrawlerSpec> = {
  roxy: {
    id: 'roxy',
    name: 'ROXY',
    title: 'Av Tüfeği Yıldızı',
    role: 'Hasar Verici',
    rarity: 'starter',
    unlockCostGold: 0,
    unlockTrophies: 0,
    baseHp: 3800,
    baseDamage: 320, // x5 pellets = 1600 point-blank!
    baseSuperDamage: 360, // x9 pellets + breaks walls + knockback!
    speed: 245,
    range: 270,
    reloadSec: 1.45,
    attackType: 'shotgun',
    attackSpreadDeg: 34,
    superName: 'Süper Saçma',
    superDesc: 'Duvarları parçalayan ve rakipleri geri savuran 9 mermilik dev patlama!',
    gadgetName: 'Hızlı Atılım',
    gadgetDesc: 'Baktığın yöne hızla atılarak rakiplere anında yaklaş veya kaç.',
    starPowerName: 'Şok Kovanı',
    starPowerDesc: 'Süper Saçma isabet eden rakipleri 2.2 saniye boyunca yavaşlatır.',
    hyperName: 'Çifte Namlu',
    hyperDesc: 'Süper Saçma %35 daha geniş yayılır ve 13 ağır saçma fırlatır!',
    primaryColor: '#9333ea',
    secondaryColor: '#3b82f6',
    accentColor: '#fde047',
    hatStyle: 'bandana',
  },
  revolt: {
    id: 'revolt',
    name: 'REVOLT',
    title: 'Çift Tabancalı Şerif',
    role: 'Keskin Atıcı',
    rarity: 'starter',
    unlockCostGold: 0,
    unlockTrophies: 0,
    baseHp: 2950,
    baseDamage: 340, // x6 bullets = 2040 full beam!
    baseSuperDamage: 350, // x12 wall-breaking bullets!
    speed: 252,
    range: 410,
    reloadSec: 1.55,
    attackType: 'stream',
    attackSpreadDeg: 6,
    superName: 'Kurşun Fırtınası',
    superDesc: 'Önündeki tüm duvarları parçalayan 12 mermilik uzun menzilli yaylım ateşi!',
    gadgetName: 'Hızlı Şarjör',
    gadgetDesc: 'Anında +2 mermi barı doldurarak aralıksız ateş et!',
    starPowerName: 'Çift Hızlı Çizme',
    starPowerDesc: 'Kalıcı +%12 hareket hızı kazanarak mermilerden ustaca sıyrılır.',
    hyperName: 'İkili Yaylım',
    hyperDesc: 'Kurşun Fırtınası +4 ekstra delici plazma mermisiyle 16 atışa çıkar!',
    primaryColor: '#ef4444',
    secondaryColor: '#1d4ed8',
    accentColor: '#fbbf24',
    hatStyle: 'pompadour',
  },
  titan: {
    id: 'titan',
    name: 'TITAN',
    title: 'Ağır Sıklet Şampiyon',
    role: 'Tank',
    rarity: 'rare',
    unlockCostGold: 350,
    unlockTrophies: 25,
    baseHp: 6200,
    baseDamage: 460, // x3 rapid heavy punches = 1380
    baseSuperDamage: 1200,
    speed: 262,
    range: 155,
    reloadSec: 0.9,
    attackType: 'melee',
    attackSpreadDeg: 46,
    superName: 'Gökten İniş',
    superDesc: 'Duvarların üstünden havaya sıçrayıp inişte çevreyi parçalar ve rakipleri savurur!',
    gadgetName: 'Demir Kalkan',
    gadgetDesc: '3.5 saniye boyunca gelen tüm hasarı %50 azaltan koruyucu kalkan açar.',
    starPowerName: 'Alevli Yumruk',
    starPowerDesc: 'Canı %45 altındayken +%25 hızlı dolar ve yumrukları rakipleri yakar.',
    hyperName: 'Yer Çekimi Çöküşü',
    hyperDesc: 'Gökten İniş sonrası yerde 4 saniye yanan dev bir ateş çemberi bırakır!',
    primaryColor: '#2563eb',
    secondaryColor: '#f59e0b',
    accentColor: '#38bdf8',
    hatStyle: 'mask',
  },
  melody: {
    id: 'melody',
    name: 'MELODY',
    title: 'Güneş Ozanı',
    role: 'Destek / Şifacı',
    rarity: 'super_rare',
    unlockCostGold: 550,
    unlockTrophies: 60,
    baseHp: 4200,
    baseDamage: 820,
    baseSuperDamage: 2400, // healing amount!
    speed: 246,
    range: 315,
    reloadSec: 1.55,
    attackType: 'wave',
    attackSpreadDeg: 52,
    superName: 'Altın Senfoni',
    superDesc: 'Duvarlardan geçen dev nota dalgasıyla kendini ve takımını +2400 iyileştirir!',
    gadgetName: 'Şifa Çemberi',
    gadgetDesc: 'Altında 5 saniye boyunca takımını iyileştiren müzik alanı oluşturur.',
    starPowerName: 'Ritim Şifası',
    starPowerDesc: 'Ana saldırı dalgaları 220px yakınındaki takım arkadaşlarını +320 iyileştirir.',
    hyperName: 'Kraliyet Konçertosu',
    hyperDesc: 'Altın Senfoni şifa verirken takım arkadaşlarına 3 sn +%25 hız artışı kazandırır!',
    primaryColor: '#facc15',
    secondaryColor: '#7c3aed',
    accentColor: '#2ee8c5',
    hatStyle: 'sombrero',
  },
  spark: {
    id: 'spark',
    name: 'SPARK',
    title: 'Plazma Mühendisi',
    role: 'Kontrol',
    rarity: 'super_rare',
    unlockCostGold: 700,
    unlockTrophies: 110,
    baseHp: 3350,
    baseDamage: 1080,
    baseSuperDamage: 320, // turret bolt dmg
    speed: 245,
    range: 385,
    reloadSec: 1.65,
    attackType: 'bounce',
    attackSpreadDeg: 4,
    superName: 'Otomatik Taret',
    superDesc: 'Rakiplere otomatik ateş eden yüksek canlı bir plazma tareti kurar!',
    gadgetName: 'Şok Dalgası',
    gadgetDesc: 'Taretin (veya kendinin) etrafında rakipleri 3 sn yavaşlatan elektrik dalgası yayar.',
    starPowerName: 'Enerji Tamiri',
    starPowerDesc: 'Taretin 260px yakınındayken tareti +180/sn onarır ve +%15 hızlı dolar.',
    hyperName: 'Süper Bobin',
    hyperDesc: 'Hiperşarjlı Taret +%40 daha fazla canla kurulur ve çok daha hızlı ateş eder!',
    primaryColor: '#f97316',
    secondaryColor: '#0284c7',
    accentColor: '#38bdf8',
    hatStyle: 'goggles',
  },
  boomer: {
    id: 'boomer',
    name: 'BOOMER',
    title: 'Maden Patlatıcı',
    role: 'Atıcı',
    rarity: 'epic',
    unlockCostGold: 950,
    unlockTrophies: 175,
    baseHp: 3000,
    baseDamage: 1480,
    baseSuperDamage: 2450,
    speed: 248,
    range: 350,
    reloadSec: 1.65,
    attackType: 'lob',
    attackSpreadDeg: 10,
    superName: 'Dev Fıçı Bomba',
    superDesc: 'Duvarların üstünden atılan devasa patlayıcı — tüm siperleri yok eder!',
    gadgetName: 'Dinamit Çılgınlığı',
    gadgetDesc: '3 saniye hız artışı kazanır ve etrafına 6 adet mini dinamit saçar!',
    starPowerName: 'Yıkım Ustası',
    starPowerDesc: 'Dev Fıçı Bomba +%25 ekstra hasar verir ve daha geniş alanda patlar.',
    hyperName: 'Misket Fıçısı',
    hyperDesc: 'Dev Fıçı Bomba patladıktan sonra etrafa 4 adet ekstra mini dinamit saçar!',
    primaryColor: '#dc2626',
    secondaryColor: '#fbbf24',
    accentColor: '#fb923c',
    hatStyle: 'helmet',
  },
  snipa: {
    id: 'snipa',
    name: 'SNIPA',
    title: 'Uzak Mesafe Leydisi',
    role: 'Keskin Nişancı',
    rarity: 'mythic',
    unlockCostGold: 1300,
    unlockTrophies: 260,
    baseHp: 2650,
    baseDamage: 1750, // scales from 45% up close to 100% at max range!
    baseSuperDamage: 950, // each of 3 dropped bombs
    speed: 245,
    range: 495,
    reloadSec: 1.95,
    attackType: 'sniper',
    attackSpreadDeg: 2,
    superName: 'Zarif Kaçış',
    superDesc: 'Havaya sıçrayıp tehlikeden uzaklaşır ve arkasında duvar yıkan 3 bomba bırakır!',
    gadgetName: 'İtici Atış',
    gadgetDesc: 'En yakın rakibe doğru onu geri iten ve 2 sn yavaşlatan hızlı mermi atar.',
    starPowerName: 'Pusu Nişancısı',
    starPowerDesc: 'Çalı içinden yapılan atışlar +%30 kritik hasar verir!',
    hyperName: 'Fırtına Şemsiyesi',
    hyperDesc: 'Zarif Kaçış arkasında 5 büyük bomba bırakır ve inişte hız patlaması verir!',
    primaryColor: '#ec4899',
    secondaryColor: '#38bdf8',
    accentColor: '#f9a8d4',
    hatStyle: 'umbrella_hat',
  },
  phantom: {
    id: 'phantom',
    name: 'PHANTOM',
    title: 'Zehirli Gölge',
    role: 'Suikastçı',
    rarity: 'legendary',
    unlockCostGold: 1800,
    unlockTrophies: 380,
    baseHp: 2800,
    baseDamage: 360, // x3 daggers + poison DoT!
    baseSuperDamage: 390, // x8 daggers on launch & land!
    speed: 278,
    range: 365,
    reloadSec: 1.35,
    attackType: 'poison_fan',
    attackSpreadDeg: 28,
    superName: 'Hançer Fırtınası',
    superDesc: 'Havaya sıçrayıp hedefe inerken 8 yöne zehirli hançer yağdırır!',
    gadgetName: 'Zehir Kilidi',
    gadgetDesc: 'Şu an zehirli olan tüm rakipleri 3.5 sn yavaşlatır ve ekstra hasar verir!',
    starPowerName: 'Ölümcül Zehir',
    starPowerDesc: 'Zehirlenen rakipler %20 daha az hasar verir ve +%25 daha ağır zehir yer.',
    hyperName: 'Gölge Yağmuru',
    hyperDesc: 'Hançer Fırtınası kalkış ve inişte 12’şer zehirli hançer halkası fırlatır!',
    primaryColor: '#1e1b4b',
    secondaryColor: '#22c55e',
    accentColor: '#4ade80',
    hatStyle: 'hood',
  },
};

export const BRAWLER_LIST: BrawlerSpec[] = [
  BRAWLERS.roxy,
  BRAWLERS.revolt,
  BRAWLERS.titan,
  BRAWLERS.melody,
  BRAWLERS.spark,
  BRAWLERS.boomer,
  BRAWLERS.snipa,
  BRAWLERS.phantom,
];

export const MODE_META: Record<
  BrawlMode,
  { name: string; mapName: string; desc: string; color: string; badge: string }
> = {
  showdown: {
    name: 'HESAPLAŞMA',
    mapName: 'Vahşi Kanyon',
    desc: '10 kişilik Battle Royale! Güç Küpü kutularını kır, zehir gazından kaç, son kalan ol!',
    color: '#22c55e',
    badge: '10 KİŞİ',
  },
  gem_grab: {
    name: 'ELMAS KAPMACA',
    mapName: 'Kristal Madeni',
    desc: '3v3 Takım Savaşı! Ortadaki madenden 10 Elmas topla ve 15 sn hayatta kalarak kazan!',
    color: '#a855f7',
    badge: '3v3',
  },
  brawl_ball: {
    name: 'SAVAŞ TOPU',
    mapName: 'Süper Stadyum',
    desc: '3v3 Aksiyon Futbolu! Topu kap, paslaş, Süper Şutla duvar yık ve ilk 2 golü at!',
    color: '#38bdf8',
    badge: '3v3 GOL',
  },
  knockout: {
    name: 'NAKAVT',
    mapName: 'Kadim Harabe',
    desc: '3v3 Hayatta Kalma! Elenenler raunt bitene kadar doğmaz. İlk 2 raundu kazanan zafere ulaşır!',
    color: '#f97316',
    badge: '3v3 Bo3',
  },
  heist: {
    name: 'SOYGUN',
    mapName: 'Altın Kasa',
    desc: '3v3 Kasa Baskını! Rakibin 45.000 canlı Altın Kasasını patlat, kendi kasanı savun!',
    color: '#eab308',
    badge: '3v3 KASA',
  },
};

export const TROPHY_ROAD: TrophyRoadMilestone[] = [
  { trophies: 10, rewardType: 'starr_drop', amount: 1, label: '1x Yıldız Hediyesi' },
  { trophies: 25, rewardType: 'brawler', brawlerId: 'titan', label: 'TITAN Açılır!' },
  { trophies: 45, rewardType: 'gold', amount: 250, label: '250 Altın' },
  { trophies: 60, rewardType: 'brawler', brawlerId: 'melody', label: 'MELODY Açılır!' },
  { trophies: 85, rewardType: 'starr_drop', amount: 2, label: '2x Yıldız Hediyesi' },
  { trophies: 110, rewardType: 'brawler', brawlerId: 'spark', label: 'SPARK Açılır!' },
  { trophies: 145, rewardType: 'gold', amount: 450, label: '450 Altın' },
  { trophies: 175, rewardType: 'brawler', brawlerId: 'boomer', label: 'BOOMER Açılır!' },
  { trophies: 220, rewardType: 'starr_drop', amount: 2, label: '2x Yıldız Hediyesi' },
  { trophies: 260, rewardType: 'brawler', brawlerId: 'snipa', label: 'SNIPA Açılır!' },
  { trophies: 320, rewardType: 'gold', amount: 750, label: '750 Altın' },
  { trophies: 380, rewardType: 'brawler', brawlerId: 'phantom', label: 'PHANTOM (Efsanevi)!' },
  { trophies: 460, rewardType: 'starr_drop', amount: 3, label: '3x Yıldız Hediyesi' },
];

export const BRAWL_ACHIEVEMENTS = [
  { id: 'first_win', name: 'İlk Zafer', desc: 'İlk Sun Brawl maçını kazan.' },
  { id: 'showdown_king', name: 'Kanyon Kralı', desc: 'Hesaplaşma modunda 1. ol.' },
  { id: 'hat_trick', name: 'Gol Makinesi', desc: 'Savaş Topunda toplam 5 gol at.' },
  { id: 'knockout_ace', name: 'Nakavt Ustası', desc: 'Nakavt modunda bir maç kazan.' },
  { id: 'heist_crusher', name: 'Kasa Patlatıcı', desc: 'Soygun modunda bir maç kazan.' },
  { id: 'hyper_master', name: 'Hiperşarj Patlaması', desc: 'Maç içinde Hiperşarj aktifleştir.' },
  { id: 'star_power_owner', name: 'Yıldız Gücü Sahibi', desc: 'Bir Savaşçının Yıldız Gücünü aç.' },
  { id: 'collector_5', name: 'Kadro Kurucu', desc: '5 farklı Savaşçının kilidini aç.' },
  { id: 'max_power', name: 'Maksimum Güç', desc: 'Bir Savaşçıyı Seviye 11 yap.' },
  { id: 'trophy_250', name: 'Arena Yıldızı', desc: '250 Kupaya ulaş.' },
];

export const STAR_POWER_COST_GOLD = 1000;
export const STAR_POWER_FREE_LEVEL = 7;

export const BOT_NAMES = [
  'KralKaan',
  'ŞimşekEfe',
  'GölgeArda',
  'YıldızSelin',
  'KaplanMert',
  'MaviDeniz',
  'AlevYusuf',
  'FırtınaBora',
  'KuzeyPro',
  'AtlasTR',
  'LazerTuna',
  'VortexKerem',
];

export function scaleStatByLevel(base: number, level: number): number {
  return Math.round(base * (1 + (Math.max(1, level) - 1) * 0.1));
}

export function getUpgradeCostGold(currentLevel: number): number {
  if (currentLevel >= 11) return 0;
  return 75 + (currentLevel - 1) * 85;
}

const RANK_THRESHOLDS = [0, 10, 20, 35, 50, 70, 95, 120, 150, 185, 220, 260, 300, 350, 400, 460, 520, 600, 680, 780];

export function getBrawlerRank(trophies: number): number {
  let rank = 1;
  for (let i = 0; i < RANK_THRESHOLDS.length; i++) {
    if (trophies >= RANK_THRESHOLDS[i]) rank = i + 1;
  }
  return rank;
}

export const SUN_PASS_TIER_XP = 250;

export function getSunPassTierReward(tier: number): {
  type: 'starr_drop' | 'gold' | 'gems';
  amount: number;
  label: string;
} {
  if (tier % 3 === 0) {
    return { type: 'starr_drop', amount: 1, label: '1x Yıldız Hediyesi' };
  }
  if (tier % 2 === 0) {
    return { type: 'gems', amount: 15, label: '15 Elmas' };
  }
  return { type: 'gold', amount: 160 + tier * 20, label: `${160 + tier * 20} Altın` };
}

export function createInitialQuests(): import('./types').BrawlQuest[] {
  return [
    {
      id: 'q_kills_1',
      title: 'Rakipleri Ele (5 Eleme)',
      kind: 'kills',
      target: 5,
      progress: 0,
      rewardXp: 180,
      rewardGold: 120,
      claimed: false,
    },
    {
      id: 'q_wins_1',
      title: 'Zafer Serisi (2 Galibiyet)',
      kind: 'wins',
      target: 2,
      progress: 0,
      rewardXp: 250,
      rewardGold: 180,
      claimed: false,
    },
    {
      id: 'q_dmg_1',
      title: 'Ağır Ateş (18.000 Hasar)',
      kind: 'damage',
      target: 18000,
      progress: 0,
      rewardXp: 200,
      rewardGold: 150,
      claimed: false,
    },
  ];
}

export function createReplacementQuest(kind: 'wins' | 'kills' | 'damage' | 'matches', seq: number): import('./types').BrawlQuest {
  if (kind === 'kills') {
    const target = 6 + (seq % 3) * 3;
    return {
      id: `q_kills_${seq}_${Date.now()}`,
      title: `Avcı Görevi (${target} Eleme)`,
      kind: 'kills',
      target,
      progress: 0,
      rewardXp: 200,
      rewardGold: 130 + target * 8,
      claimed: false,
    };
  }
  if (kind === 'wins') {
    const target = 2 + (seq % 2);
    return {
      id: `q_wins_${seq}_${Date.now()}`,
      title: `Şampiyon Ol (${target} Galibiyet)`,
      kind: 'wins',
      target,
      progress: 0,
      rewardXp: 250,
      rewardGold: 180 + target * 30,
      claimed: false,
    };
  }
  if (kind === 'damage') {
    const target = 20000 + (seq % 3) * 8000;
    return {
      id: `q_dmg_${seq}_${Date.now()}`,
      title: `Hasar Fırtınası (${target.toLocaleString('tr-TR')} Hasar)`,
      kind: 'damage',
      target,
      progress: 0,
      rewardXp: 220,
      rewardGold: 170,
      claimed: false,
    };
  }
  return {
    id: `q_match_${seq}_${Date.now()}`,
    title: 'Arena Müdavimi (3 Maç Oyna)',
    kind: 'matches',
    target: 3,
    progress: 0,
    rewardXp: 180,
    rewardGold: 140,
    claimed: false,
  };
}
