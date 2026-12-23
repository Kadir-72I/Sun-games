import type { BotPersonality, ColorGroupId, MonopolyRules, TokenId } from './types';

export const MONOPOLY_TOKENS: {
  id: TokenId;
  label: string;
  emoji: string;
  portrait: string;
}[] = [
  { id: 'crown', label: 'Altın Taç', emoji: '👑', portrait: '/assets/monopoly-3d/portraits/token_crown.png' },
  { id: 'car', label: 'Spor Araba', emoji: '🏎️', portrait: '/assets/monopoly-3d/portraits/token_car.png' },
  { id: 'plane', label: 'Özel Jet', emoji: '✈️', portrait: '/assets/monopoly-3d/portraits/token_plane.png' },
  { id: 'yacht', label: 'Lüks Yat', emoji: '🛥️', portrait: '/assets/monopoly-3d/portraits/token_yacht.png' },
  { id: 'rocket', label: 'Roket', emoji: '🚀', portrait: '/assets/monopoly-3d/portraits/token_rocket.png' },
  { id: 'diamond', label: 'Elmas', emoji: '💎', portrait: '/assets/monopoly-3d/portraits/token_diamond.png' },
  { id: 'cat', label: 'Şans Kedisi', emoji: '🐈', portrait: '/assets/monopoly-3d/portraits/token_cat.png' },
  { id: 'mask', label: 'Doom Maskesi', emoji: '🎭', portrait: '/assets/monopoly-3d/portraits/token_mask.png' },
];

export const MONOPOLY_ASSET_PORTRAITS = {
  house: '/assets/monopoly-3d/portraits/building_house.png',
  hotel: '/assets/monopoly-3d/portraits/building_hotel.png',
  die: '/assets/monopoly-3d/portraits/prop_die.png',
} as const;

export function getTokenPortrait(tokenId: TokenId): string {
  return (
    MONOPOLY_TOKENS.find((t) => t.id === tokenId)?.portrait ??
    '/assets/monopoly-3d/portraits/token_crown.png'
  );
}

export const PLAYER_COLORS: { id: string; hex: string; label: string }[] = [
  { id: 'emerald', hex: '#10b981', label: 'Zümrüt' },
  { id: 'gold', hex: '#eab308', label: 'Altın' },
  { id: 'crimson', hex: '#ef4444', label: 'Yakut' },
  { id: 'sapphire', hex: '#3b82f6', label: 'Safir' },
  { id: 'violet', hex: '#8b5cf6', label: 'Ametist' },
  { id: 'coral', hex: '#f97316', label: 'Kehribar' },
];

export const COLOR_GROUP_HEX: Record<ColorGroupId, string> = {
  brown: '#92400e',
  lightblue: '#38bdf8',
  pink: '#ec4899',
  orange: '#f97316',
  red: '#ef4444',
  yellow: '#eab308',
  green: '#16a34a',
  darkblue: '#1d4ed8',
};

export const COLOR_GROUP_LABEL: Record<ColorGroupId, string> = {
  brown: 'Kahverengi',
  lightblue: 'Açık Mavi',
  pink: 'Pembe',
  orange: 'Turuncu',
  red: 'Kırmızı',
  yellow: 'Sarı',
  green: 'Yeşil',
  darkblue: 'Lacivert',
};

export const BOT_PERSONALITIES: Record<
  BotPersonality,
  { name: string; title: string; defaultToken: TokenId; defaultColor: string }
> = {
  baron: { name: 'Baron', title: 'Agresif Yatırımcı', defaultToken: 'crown', defaultColor: '#ef4444' },
  trader: { name: 'Tüccar', title: 'Pazarlık Ustası', defaultToken: 'diamond', defaultColor: '#eab308' },
  cautious: { name: 'Temkinli', title: 'Nakit Koruyucu', defaultToken: 'yacht', defaultColor: '#3b82f6' },
  lucky: { name: 'Şanslı', title: 'Cesur Riskçi', defaultToken: 'rocket', defaultColor: '#8b5cf6' },
};

export const DEFAULT_MONOPOLY_RULES: MonopolyRules = {
  boardId: 'turkey',
  startingCash: 1500,
  freeParkingPot: true,
  doubleGoSalary: false,
  quickStart: false,
  turnTimerSec: 0,
};

export const MONOPOLY_ACHIEVEMENTS: {
  id: string;
  title: string;
  description: string;
  category: string;
}[] = [
  { id: 'first_win', title: 'Emlak Kralı', description: 'İlk SUN MONOPOLY maçını kazan.', category: 'Zafer' },
  { id: 'hotel_tycoon', title: 'Otel İmparatoru', description: 'Toplam 10 ev veya otel inşa et.', category: 'İnşaat' },
  { id: 'smart_trader', title: 'Kurnaz Tüccar', description: 'Oyuncularla 3 başarılı takas tamamla.', category: 'Ticaret' },
  { id: 'auction_hunter', title: 'Açık Artırma Avcısı', description: 'Açık artırmadan 3 tapu kazan.', category: 'Ticaret' },
  { id: 'bankrupt_maker', title: 'İflas Ettirici', description: 'Bir rakibi iflas ettir.', category: 'Rekabet' },
  { id: 'turkey_tour', title: 'Türkiye Gezgini', description: 'Türkiye Turu tahtasında zafer kazan.', category: 'Harita' },
  { id: 'world_tour', title: 'Dünya Vatandaşı', description: 'Dünya Metropolleri tahtasında zafer kazan.', category: 'Harita' },
  { id: 'millionaire', title: 'Büyük Kasa', description: 'Bir maçı en az ₺3.000 nakitle bitir.', category: 'Servet' },
  { id: 'veteran_5', title: 'Masa Müdavimi', description: 'Toplam 5 maç tamamla.', category: 'Deneyim' },
  { id: 'collector_20', title: 'Şehir Mimarı', description: 'Toplam 25 ev/otel inşa et.', category: 'İnşaat' },
];

export const GO_SALARY = 200;
export const JAIL_BAIL = 50;
export const JAIL_TILE_INDEX = 10;
export const GO_TO_JAIL_INDEX = 30;
