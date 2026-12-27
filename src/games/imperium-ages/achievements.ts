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
