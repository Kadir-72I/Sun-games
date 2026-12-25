import type {
  AmongColorSpec,
  AmongHatSpec,
  AmongMatchSettings,
  AmongPetSpec,
  AmongRole,
  AmongSkinSpec,
  BotPersonality,
} from './types';

export const AMONG_COLORS: AmongColorSpec[] = [
  { id: 'red', name: 'Kırmızı', body: '#dc2626', shade: '#991b1b', visor: '#bae6fd' },
  { id: 'blue', name: 'Mavi', body: '#2563eb', shade: '#1e3a8a', visor: '#bae6fd' },
  { id: 'green', name: 'Yeşil', body: '#16a34a', shade: '#14532d', visor: '#bbf7d0' },
  { id: 'pink', name: 'Pembe', body: '#ec4899', shade: '#9d174d', visor: '#fce7f3' },
  { id: 'orange', name: 'Turuncu', body: '#ea580c', shade: '#9a3412', visor: '#ffedd5' },
  { id: 'yellow', name: 'Sarı', body: '#eab308', shade: '#a16207', visor: '#fef9c3' },
  { id: 'black', name: 'Siyah', body: '#334155', shade: '#0f172a', visor: '#94a3b8' },
  { id: 'white', name: 'Beyaz', body: '#e2e8f0', shade: '#94a3b8', visor: '#7dd3fc' },
  { id: 'purple', name: 'Mor', body: '#9333ea', shade: '#581c87', visor: '#e9d5ff' },
  { id: 'brown', name: 'Kahverengi', body: '#854d0e', shade: '#451a03', visor: '#fde68a' },
  { id: 'cyan', name: 'Camgöbeği', body: '#06b6d4', shade: '#155e75', visor: '#cffafe' },
  { id: 'lime', name: 'Limon', body: '#84cc16', shade: '#3f6212', visor: '#ecfccb' },
];

export const COLOR_BY_ID: Record<string, AmongColorSpec> = Object.fromEntries(
  AMONG_COLORS.map((c) => [c.id, c]),
);

export const AMONG_HATS: AmongHatSpec[] = [
  { id: 'none', name: 'Şapkasız' },
  { id: 'captain', name: 'Kaptan Şapkası' },
  { id: 'crown', name: 'Altın Taç' },
  { id: 'sprout', name: 'Yeşil Filiz' },
  { id: 'headphones', name: 'Kulaklık' },
  { id: 'visor_gold', name: 'Altın Vizör' },
  { id: 'wizard', name: 'Büyücü Şapkası' },
  { id: 'cat', name: 'Kedi Kulağı' },
  { id: 'police', name: 'Polis Şapkası' },
  { id: 'astronaut_helmet', name: 'Uzay Kaskı' },
  { id: 'ninja', name: 'Ninja Bandı' },
  { id: 'mini_crew', name: 'Mini Yavru' },
];

export const AMONG_SKINS: AmongSkinSpec[] = [
  { id: 'none', name: 'Klasik Tulum', desc: 'Standart uzay giysisi' },
  { id: 'captain', name: 'Kaptan Üniforması', desc: 'Altın apoletli lacivert ceket' },
  { id: 'doctor', name: 'Doktor Önlüğü', desc: 'Stetoskoplu steril önlük' },
  { id: 'mechanic', name: 'Mühendis Tulumu', desc: 'Alet kemerli turuncu-kot tulum' },
  { id: 'suit', name: 'Ajan Takımı', desc: 'Kırmızı kravatlı siyah takım' },
  { id: 'astro', name: 'Ağır Uzay Zırhı', desc: 'NASA tarzı beyaz-turuncu zırh' },
  { id: 'cyber', name: 'Siber Zırh', desc: 'Parlayan neon şeritli koyu zırh' },
  { id: 'royal', name: 'Kraliyet Cübbesi', desc: 'Altın yakalı kırmızı pelerin' },
];

export const AMONG_PETS: AmongPetSpec[] = [
  { id: 'none', name: 'Evcil Hayvan Yok', desc: 'Yalnız dolaş' },
  { id: 'mini_crew', name: 'Mini Astronot', desc: 'Senin renginde minik arkadaş' },
  { id: 'astro_dog', name: 'Uzay Köpeği', desc: 'Cam kasklı neşeli dost' },
  { id: 'hover_drone', name: 'Güvenlik Dronu', desc: 'Süzülen camgöbeği gözlü bot' },
  { id: 'space_cat', name: 'Uzay Kedisi', desc: 'Kasklı sevimli kedi' },
  { id: 'slime', name: 'Uzaylı Jöle', desc: 'Zıplayan yarı şeffaf yaratık' },
  { id: 'robo_bot', name: 'Tamir Robotu', desc: 'Tekerlekli minik sevimli bot' },
];

export const BOT_PERSONALITIES: BotPersonality[] = [
  'detective',
  'anxious',
  'calm',
  'aggressive',
  'observer',
];

export const BOT_NAMES = [
  'KaptanVega',
  'Nova',
  'Orion',
  'Lyra',
  'Atlas',
  'Draco',
  'Siren',
  'Kuzey',
  'Yıldız',
  'Valkür',
  'Komet',
  'Tars',
];

export const DEFAULT_AMONG_SETTINGS: AmongMatchSettings = {
  maxPlayers: 8,
  impostorCount: 1,
  tasksPerPlayer: 7,
  botTaskSpeed: 'balanced',
  botDifficulty: 'standard',
  killCooldownSec: 22,
  sheriffCooldownSec: 24,
  playerSpeed: 1,
  discussionSec: 25,
  votingSec: 35,
  enableEngineer: true,
  enableScientist: true,
  enableShapeshifter: true,
  enableSheriff: true,
  enableJester: true,
  enableGuardianAngel: true,
  visualTasksEnabled: true,
  confirmEjects: true,
};

export const ROLE_INFO: Record<
  AmongRole,
  { name: string; teamLabel: string; color: string; desc: string }
> = {
  crewmate: {
    name: 'MÜRETTEBAT',
    teamLabel: 'Mürettebat',
    color: '#34d399',
    desc: 'Tüm görevleri tamamla veya aranızdaki Sahtekârı oylamayla uzaya fırlat.',
  },
  engineer: {
    name: 'MÜHENDİS',
    teamLabel: 'Mürettebat (Özel)',
    color: '#38bdf8',
    desc: 'Mürettebat tarafındasın ve kısa süreliğine havalandırmaları (V) kullanabilirsin!',
  },
  scientist: {
    name: 'BİLİM İNSANI',
    teamLabel: 'Mürettebat (Özel)',
    color: '#2dd4bf',
    desc: 'Her yerden Vitals (C) nabız monitörünü açıp kimin hayatta veya ölü olduğunu takip edebilirsin!',
  },
  sheriff: {
    name: 'ŞERİF',
    teamLabel: 'Mürettebat (Özel)',
    color: '#fbbf24',
    desc: 'Sahtekâr olduğundan emin olduğun hedefi (F) vurabilirsin! Ancak masum birine sıkarsan kendin ölürsün.',
  },
  guardian_angel: {
    name: 'KORUYUCU MELEK',
    teamLabel: 'Mürettebat (Hayalet)',
    color: '#67e8f9',
    desc: 'Öteki taraftan görevlerini sürdür ve [C] ile yaşayan bir arkadaşına 10 sn görünmez Koruma Kalkanı ver!',
  },
  jester: {
    name: 'SOYTARI',
    teamLabel: 'Tarafsız (Tek Başına)',
    color: '#f472b6',
    desc: 'Ne Mürettebat ne Sahtekârsın! Toplantıda kendini şüpheli gösterip uzaya fırlatılırsan tek başına kazanırsın!',
  },
  impostor: {
    name: 'SAHTEKÂR',
    teamLabel: 'Sahtekâr',
    color: '#f43f5e',
    desc: 'Mürettebatı gizlice avla, havalandırmalardan kaç ve kritik sabotajlarla gemiyi ele geçir.',
  },
  shapeshifter: {
    name: 'ŞEKİL DEĞİŞTİREN',
    teamLabel: 'Sahtekâr (Özel)',
    color: '#fb7185',
    desc: 'Sahtekâr tarafındasın! Başka bir oyuncunun kılığına (X) girip suçu onun üzerine atabilirsin.',
  },
};

export interface AmongAchievementSpec {
  id: string;
  name: string;
  description: string;
  category: string;
  rewardText?: string;
}

export const AMONG_ACHIEVEMENTS: AmongAchievementSpec[] = [
  {
    id: 'first_crew_win',
    name: 'Güvenli Yörünge',
    description: 'Mürettebat tarafında ilk zaferini kazan.',
    category: 'Mürettebat',
  },
  {
    id: 'first_imp_win',
    name: 'Gölgedeki Hançer',
    description: 'Sahtekâr olarak ilk zaferini kazan.',
    category: 'Sahtekâr',
  },
  {
    id: 'task_master',
    name: 'Görev Makinesi',
    description: 'Toplamda 25 uzay gemisi görevi tamamla.',
    category: 'Mürettebat',
  },
  {
    id: 'sherlock_space',
    name: 'Uzay Dedektifi',
    description: 'Oylamada 3 kez gerçek bir Sahtekârı doğru tespit et.',
    category: 'Dedektiflik',
  },
  {
    id: 'sabotage_hero',
    name: 'Kriz Kahramanı',
    description: '3 kez aktif sabotajı (Işıklar, Reaktör veya O₂) tamir et.',
    category: 'Mürettebat',
  },
  {
    id: 'silent_hunter',
    name: 'Sessiz Avcı',
    description: 'Sahtekâr olarak toplamda 10 suikast gerçekleştir.',
    category: 'Sahtekâr',
  },
  {
    id: 'flawless_impostor',
    name: 'Kusursuz İhanet',
    description: 'Hiç oy almadan Sahtekâr olarak bir maçı kazan.',
    category: 'Sahtekâr',
  },
  {
    id: 'medbay_clear',
    name: 'Temiz Rapor',
    description: 'Revir taraması görevini başarıyla tamamla.',
    category: 'Mürettebat',
  },
  {
    id: 'veteran_astronaut',
    name: 'Kıdemli Astronot',
    description: 'Toplamda 10 AMONG SUN maçı oyna.',
    category: 'Kariyer',
  },
  {
    id: 'ghost_helper',
    name: 'Öteki Taraftan Yardım',
    description: 'Hayalet halindeyken bir görev tamamla.',
    category: 'Mürettebat',
  },
  {
    id: 'sheriff_justice',
    name: 'Şerif Adaleti',
    description: 'Şerif olarak gerçek bir Sahtekârı başarıyla vur.',
    category: 'Mürettebat',
  },
  {
    id: 'jester_master',
    name: 'Usta Soytarı',
    description: 'Soytarı olarak oylamada uzaya fırlatıl ve tek başına kazan.',
    category: 'Tarafsız',
  },
  {
    id: 'guardian_savior',
    name: 'Koruyucu Kalkan',
    description: 'Koruyucu Melek kalkanıyla bir mürettebatı Sahtekâr saldırısından kurtar.',
    category: 'Mürettebat',
  },
];
