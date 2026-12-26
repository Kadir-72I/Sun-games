import type { ItemId, ItemSpec } from './types';

export const ITEMS: Record<ItemId, ItemSpec> = {
  magnifying_glass: {
    id: 'magnifying_glass',
    name: 'Büyüteç',
    shortName: 'Büyüteç',
    desc: 'Namludaki sıradaki fişeğin DOLU mu BOŞ mu olduğunu gizlice inceler.',
    color: '#38bdf8',
    accent: '#bae6fd',
    hotkey: '1',
  },
  hand_saw: {
    id: 'hand_saw',
    name: 'El Testeresi',
    shortName: 'Testere',
    desc: 'Tüfeğin namlusunu keser: sıradaki Dolu atış 1 yerine 2 HASAR verir!',
    color: '#ef4444',
    accent: '#fca5a5',
    hotkey: '2',
  },
  drink: {
    id: 'drink',
    name: 'Bira',
    shortName: 'Bira',
    desc: 'Bir yudum alıp tüfeğin pompasını çeker; namludaki mevcut fişeği ateşlemeden dışarı fırlatır.',
    color: '#f59e0b',
    accent: '#fde68a',
    hotkey: '3',
  },
  medkit: {
    id: 'medkit',
    name: 'Sigara Paketi',
    shortName: 'Sigara',
    desc: 'Bir sigara yakıp sinirlerini yatıştırır ve +1 Şarj (Can) yeniler. (Yaşam desteği kesikken çalışmaz!)',
    color: '#ef4444',
    accent: '#fecaca',
    hotkey: '4',
  },
  handcuffs: {
    id: 'handcuffs',
    name: 'Çelik Kelepçe',
    shortName: 'Kelepçe',
    desc: 'Rakibi masaya kilitler — sıradaki 1 turunu tamamen pas geçer!',
    color: '#94a3b8',
    accent: '#e2e8f0',
    hotkey: '5',
  },
  inverter: {
    id: 'inverter',
    name: 'Polarite Çevirici',
    shortName: 'Çevirici',
    desc: 'Namludaki mevcut fişeğin türünü tersine çevirir (DOLU ⇄ BOŞ)!',
    color: '#a855f7',
    accent: '#e9d5ff',
    hotkey: '6',
  },
  burner_phone: {
    id: 'burner_phone',
    name: 'Eski Telefon',
    shortName: 'Telefon',
    desc: 'Gizemli bir ses namlunun ilerisindeki bir fişeğin sırasını ve türünü fısıldar.',
    color: '#14b8a6',
    accent: '#99f6e4',
    hotkey: '7',
  },
  adrenaline: {
    id: 'adrenaline',
    name: 'Adrenalin İğnesi',
    shortName: 'Adrenalin',
    desc: 'Masanın karşısına uzanıp rakibin tepsisinden 1 eşyayı çalar ve anında kullanırsın!',
    color: '#f43f5e',
    accent: '#fecdd3',
    hotkey: '8',
  },
  expired_medicine: {
    id: 'expired_medicine',
    name: 'Süresi Geçmiş İlaç',
    shortName: 'Şüpheli İlaç',
    desc: 'Kumar: %40 ihtimalle +2 Şarj iyileştirir, %60 ihtimalle zehirleyip -1 Şarj götürür!',
    color: '#eab308',
    accent: '#fef08a',
    hotkey: '9',
  },
};

export const CLASSIC_ITEM_IDS: ItemId[] = [
  'magnifying_glass',
  'hand_saw',
  'drink',
  'medkit',
  'handcuffs',
];

export const ALL_ITEM_IDS: ItemId[] = [
  'magnifying_glass',
  'hand_saw',
  'drink',
  'medkit',
  'handcuffs',
  'inverter',
  'burner_phone',
  'adrenaline',
  'expired_medicine',
];

export const CLASSIC_STAGE_CONFIG: Record<
  number,
  {
    title: string;
    subtitle: string;
    maxHp: number;
    itemsPerReload: number;
    minShells: number;
    maxShells: number;
    suddenDeathAtHp: number; // 0 = disabled; 2 = cut life support when <= 2 HP!
  }
> = {
  1: {
    title: 'I. TUR — SAF OLASILIK',
    subtitle: '2 Şarj. Eşya yok. Yalnızca namludaki fişekleri say ve sinirlerine hakim ol.',
    maxHp: 2,
    itemsPerReload: 0,
    minShells: 3,
    maxShells: 5,
    suddenDeathAtHp: 0,
  },
  2: {
    title: 'II. TUR — KANLI TEPSİ',
    subtitle: '4 Şarj. Eşya kutusu açıldı — her yüklemede 2 klasik eşya dağıtılır.',
    maxHp: 4,
    itemsPerReload: 2,
    minShells: 4,
    maxShells: 6,
    suddenDeathAtHp: 0,
  },
  3: {
    title: 'III. TUR — SON HESAPLAŞMA',
    subtitle: '6 Şarj. DİKKAT: Son 2 şarja düşüldüğünde DEFİBRİLATÖR KABLOSU KOPAR — artık dönüş yok!',
    maxHp: 6,
    itemsPerReload: 4,
    minShells: 5,
    maxShells: 8,
    suddenDeathAtHp: 2,
  },
};

export const BUCKSHOT_ACHIEVEMENTS = [
  {
    id: 'beat_dealer',
    name: 'Kruvpiye Düştü',
    desc: 'Klasik 3 Turluk ölüm masasını sağ tamamla.',
  },
  {
    id: 'cold_nerves',
    name: 'Çelik Sinirler',
    desc: 'Tek bir maçta kendine 4 kez Boş fişek sıkıp ekstra tur kazan.',
  },
  {
    id: 'sawed_execution',
    name: 'Çifte İnfaz',
    desc: 'El Testeresi ile kesilmiş namluyla tek atışta 2 şarj sil.',
  },
  {
    id: 'high_roller',
    name: 'Ya Hep Ya Hiç',
    desc: 'Ya Hep Ya Hiç modunda en az $140.000 nakitle masadan sağ çık.',
  },
  {
    id: 'millionaire',
    name: 'Yeraltı Milyoneri',
    desc: 'Ya Hep Ya Hiç modunda $500.000 barajını aş ve çekil.',
  },
  {
    id: 'thief',
    name: 'Masadan Çal',
    desc: 'Adrenalin kullanarak rakibin tepsisinden eşya çal.',
  },
  {
    id: 'first_blood',
    name: 'İlk Kan',
    desc: 'Herhangi bir maçta rakibe ilk Dolu fişek isabetini kaydet.',
  },
  {
    id: 'doctor_visit',
    name: '200J Yeniden Doğuş',
    desc: 'Klasik 1. veya 2. Turda düşüp Doktorun defibrilatörüyle masaya geri dön.',
  },
  {
    id: 'russian_nerves',
    name: 'Rus Siniri',
    desc: 'Tek bir şarjörde arka arkaya 2 kez kendine Boş fişek sık.',
  },
  {
    id: 'gambler_luck',
    name: 'Kumarbaz Şansı',
    desc: 'Süresi Geçmiş İlaç içip zehirlenmeden +2 Şarj iyileş.',
  },
  {
    id: 'saboteur',
    name: 'Ters Köşe',
    desc: 'Polarite Çevirici kullandıktan hemen sonraki atışta rakibi Dolu fişekle vur.',
  },
  {
    id: 'table_survivor',
    name: 'Masa Sağ Kalanı',
    desc: 'Ya Hep Ya Hiç modunda en az 2. Seti tamamlayıp hayatta kal.',
  },
];

export const DEALER_QUIPS = {
  welcome: 'Feragatnameyi imzaladın. Şimdi fişeklere iyi bak...',
  reload: 'Fişekler rastgele sırayla namluya sürülüyor.',
  yourTurn: 'Tüfek masada. Seçimini yap.',
  dealerTurn: 'Kruvpiye gölgelerin içinden tüfeğe uzanıyor...',
  cutWires: 'UYARI: Defibrilatör kabloları koptu — artık iyileşme yok!',
  doctorRevive: 'Doktor seni banyoda defibrilatörle geri getirdi... Masaya dön.',
  doubleOffer: 'Çanta masada. Parayı alıp çıkacak mısın, yoksa ikiye mi katlayacaksın?',
};
