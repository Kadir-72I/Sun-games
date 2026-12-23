import type { ChanceCard } from './types';

export const CHANCE_CARDS: ChanceCard[] = [
  { id: 'ch_1', deck: 'chance', title: 'Başlangıca Dön', text: 'Başlangıç karesine ilerle ve ₺200 maaşını al.', effect: { kind: 'move_to', tileIndex: 0, collectGo: true } },
  { id: 'ch_2', deck: 'chance', title: 'Boğaz / Metropol Zirvesi', text: 'Tahtanın en değerli karesine (39) git!', effect: { kind: 'move_to', tileIndex: 39, collectGo: true } },
  { id: 'ch_3', deck: 'chance', title: 'Banka Temettüsü', text: 'Banka sana ₺50 temettü ödedi.', effect: { kind: 'cash', amount: 50 } },
  { id: 'ch_4', deck: 'chance', title: 'Hız Cezası', text: 'Trafik cezası öde: ₺15.', effect: { kind: 'cash', amount: -15 } },
  { id: 'ch_5', deck: 'chance', title: 'Ekspres Sefer', text: 'En yakın istasyona / havalimanına uç! Sahibi varsa 2× kira öde.', effect: { kind: 'nearest_station', doubleRent: true } },
  { id: 'ch_6', deck: 'chance', title: '3 Kare Geri', text: 'Haritayı karıştırdın, 3 kare geri git.', effect: { kind: 'move_steps', steps: -3 } },
  { id: 'ch_7', deck: 'chance', title: 'Hapisten Ücretsiz Çık', text: 'Bu kartı sakla, hapisten ücretsiz çıkmak için kullan.', effect: { kind: 'jail_free_card' } },
  { id: 'ch_8', deck: 'chance', title: 'Doğrudan Hapse!', text: 'Başlangıçtan geçmeden doğruca hapse git.', effect: { kind: 'go_to_jail' } },
  { id: 'ch_9', deck: 'chance', title: 'Genel Tadilat', text: 'Her ev için ₺25, her otel için ₺100 tadilat öde.', effect: { kind: 'repairs', perHouse: 25, perHotel: 100 } },
  { id: 'ch_10', deck: 'chance', title: 'Yatırım Kredisi Vadesi', text: 'Yatırımların tuttu! ₺150 kazan.', effect: { kind: 'cash', amount: 150 } },
  { id: 'ch_11', deck: 'chance', title: 'Yönetim Kurulu Başkanı', text: 'Her oyuncuya ₺50 öde.', effect: { kind: 'pay_each', amount: 50 } },
  { id: 'ch_12', deck: 'chance', title: 'Turizm Fuarı', text: '24. kareye ilerle (geçersen ₺200 al).', effect: { kind: 'move_to', tileIndex: 24, collectGo: true } },
  { id: 'ch_13', deck: 'chance', title: 'Kültür Başkenti', text: '11. kareye ilerle (geçersen ₺200 al).', effect: { kind: 'move_to', tileIndex: 11, collectGo: true } },
  { id: 'ch_14', deck: 'chance', title: 'Teknoloji Girişimi', text: 'Yeni uygulaman patladı! ₺100 al.', effect: { kind: 'cash', amount: 100 } },
  { id: 'ch_15', deck: 'chance', title: 'Belediye Harcı', text: 'Tabela ve çevre harcı: ₺40 öde.', effect: { kind: 'cash', amount: -40 } },
  { id: 'ch_16', deck: 'chance', title: 'Şanslı Buluşma', text: 'Her oyuncudan ₺25 danışmanlık ücreti topla.', effect: { kind: 'collect_each', amount: 25 } },
];

export const COMMUNITY_CARDS: ChanceCard[] = [
  { id: 'cm_1', deck: 'community', title: 'Başlangıç Bonusu', text: 'Başlangıç karesine git ve ₺200 al.', effect: { kind: 'move_to', tileIndex: 0, collectGo: true } },
  { id: 'cm_2', deck: 'community', title: 'Banka Hatası Lehine!', text: 'Bankadan ₺200 kazandın.', effect: { kind: 'cash', amount: 200 } },
  { id: 'cm_3', deck: 'community', title: 'Doktor Ücreti', text: 'Sağlık kontrolü: ₺50 öde.', effect: { kind: 'cash', amount: -50 } },
  { id: 'cm_4', deck: 'community', title: 'Hisse Satışı', text: 'Hisselerin yükseldi! ₺50 al.', effect: { kind: 'cash', amount: 50 } },
  { id: 'cm_5', deck: 'community', title: 'Hapisten Ücretsiz Çık', text: 'Bu kartı istediğin zaman hapisten çıkmak için kullan.', effect: { kind: 'jail_free_card' } },
  { id: 'cm_6', deck: 'community', title: 'Hapse Git', text: 'Vergi incelemesi! Doğruca hapse git.', effect: { kind: 'go_to_jail' } },
  { id: 'cm_7', deck: 'community', title: 'Doğum Günün Kutlu Olsun!', text: 'Her oyuncudan ₺10 hediye topla.', effect: { kind: 'collect_each', amount: 10 } },
  { id: 'cm_8', deck: 'community', title: 'Vergi İadesi', text: 'Devletten ₺20 vergi iadesi al.', effect: { kind: 'cash', amount: 20 } },
  { id: 'cm_9', deck: 'community', title: 'Yatırım Fonu Getirisi', text: 'Tasarruf fonundan ₺100 kazan.', effect: { kind: 'cash', amount: 100 } },
  { id: 'cm_10', deck: 'community', title: 'Hastane Masrafı', text: 'Sigortasız işlem: ₺100 öde.', effect: { kind: 'cash', amount: -100 } },
  { id: 'cm_11', deck: 'community', title: 'Eğitim Bağışı', text: 'Üniversite burs fonuna ₺50 öde.', effect: { kind: 'cash', amount: -50 } },
  { id: 'cm_12', deck: 'community', title: 'Danışmanlık Geliri', text: 'Proje danışmanlığından ₺25 kazan.', effect: { kind: 'cash', amount: 25 } },
  { id: 'cm_13', deck: 'community', title: 'Yol ve Altyapı Onarımı', text: 'Her ev için ₺40, her otel için ₺115 öde.', effect: { kind: 'repairs', perHouse: 40, perHotel: 115 } },
  { id: 'cm_14', deck: 'community', title: 'Güzellik Yarışması İkincisi', text: 'Tebrikler! ₺10 ödül kazandın.', effect: { kind: 'cash', amount: 10 } },
  { id: 'cm_15', deck: 'community', title: 'Miras Kaldı', text: 'Uzak bir akrabandan ₺100 miras aldın.', effect: { kind: 'cash', amount: 100 } },
  { id: 'cm_16', deck: 'community', title: 'Kira Sübvansiyonu', text: 'Her oyuncudan ₺20 katkı payı topla.', effect: { kind: 'collect_each', amount: 20 } },
];

export const CARD_BY_ID: Record<string, ChanceCard> = Object.fromEntries(
  [...CHANCE_CARDS, ...COMMUNITY_CARDS].map((c) => [c.id, c]),
);
