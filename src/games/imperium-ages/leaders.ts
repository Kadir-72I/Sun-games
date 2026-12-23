import allLeadersRaw from './allLeadersData.json';
import type { ScenarioId } from './types';

const ALL_LEADERS = allLeadersRaw as Record<string, { name: string; photoUrl?: string }>;

export interface LeaderInfo {
  name: string;
  title: string;
  wikiTitle?: string;
  photoUrl?: string;
}

const L = (slug: string) => `/imperium-leaders/${slug}.jpg`;

const SCENARIO_LEADERS: Partial<Record<ScenarioId, Record<string, LeaderInfo>>> = {
  '1444': {
    OTT: { name: 'II. Murad', title: 'Osmanlı Sultanı', photoUrl: L('murad_ii'), wikiTitle: 'Murad_II' },
    MAM: { name: 'Çakmak', title: 'Memlük Sultanı', wikiTitle: 'Sayf_ad-Din_Jaqmaq' },
    TIM: { name: 'Şahruh Mirza', title: 'Timur Hükümdarı', photoUrl: L('shah_rukh'), wikiTitle: 'Shah_Rukh' },
    AUS: { name: 'III. Friedrich', title: 'Kutsal Roma İmparatoru', photoUrl: L('frederick_iii'), wikiTitle: 'Frederick_III,_Holy_Roman_Emperor' },
    FRA: { name: 'VII. Charles', title: 'Fransa Kralı', photoUrl: L('charles_vii'), wikiTitle: 'Charles_VII_of_France' },
    CAS: { name: 'II. Juan', title: 'Kastilya Kralı', wikiTitle: 'John_II_of_Castile' },
    POR: { name: 'V. Afonso', title: 'Portekiz Kralı', wikiTitle: 'Afonso_V_of_Portugal' },
    ENG: { name: 'VI. Henry', title: 'İngiltere Kralı', photoUrl: L('henry_vi'), wikiTitle: 'Henry_VI_of_England' },
    BUR: { name: 'İyi Philip', title: 'Burgonya Dükü', wikiTitle: 'Philip_the_Good' },
    POL: { name: 'IV. Kazimierz', title: 'Lehistan Kralı', photoUrl: L('casimir_iv'), wikiTitle: 'Casimir_IV_Jagiellon' },
    MOS: { name: 'II. Vasili', title: 'Moskova Büyük Prensi', wikiTitle: 'Vasily_II_of_Moscow' },
    KAL: { name: 'Bavyeralı Christopher', title: 'Kalmar Birliği Kralı', wikiTitle: 'Christopher_of_Bavaria' },
    HRE: { name: 'III. Friedrich', title: 'Alman Kralı', photoUrl: L('frederick_iii'), wikiTitle: 'Frederick_III,_Holy_Roman_Emperor' },
    VEN: { name: 'Francesco Foscari', title: 'Venedik Doçesi', wikiTitle: 'Francesco_Foscari' },
    MNG: { name: 'İmparator Zhengtong', title: 'Ming İmparatoru', wikiTitle: 'Emperor_Yingzong_of_Ming' },
    DEL: { name: 'Alam Şah', title: 'Delhi Sultanı', wikiTitle: 'Alam_Shah' },
    JPN: { name: 'Ashikaga Yoshimasa', title: 'Şogun', wikiTitle: 'Ashikaga_Yoshimasa' },
    ETH: { name: 'Zara Yaqob', title: 'Etiyopya İmparatoru', wikiTitle: 'Zara_Yaqob' },
    AZT: { name: 'I. Moctezuma', title: 'Aztek İmparatoru', wikiTitle: 'Moctezuma_I' },
    INC: { name: 'Pachacuti', title: 'İnka İmparatoru', wikiTitle: 'Pachacuti' },
    GOL: { name: 'Küçük Muhammed', title: 'Altın Orda Hanı', wikiTitle: 'Küchük_Muhammad' },
    QAR: { name: 'Cihan Şah', title: 'Karakoyunlu Sultanı', wikiTitle: 'Jahan_Shah' },
  },
  '1914': {
    OTT: { name: 'V. Mehmed Reşad', title: 'Osmanlı Padişahı', photoUrl: L('mehmed_v'), wikiTitle: 'Mehmed_V' },
    GER: { name: 'II. Wilhelm', title: 'Alman İmparatoru', photoUrl: L('wilhelm_ii'), wikiTitle: 'Wilhelm_II,_German_Emperor' },
    AUH: { name: 'Franz Joseph I', title: 'Avusturya-Macaristan İmparatoru', photoUrl: L('franz_joseph'), wikiTitle: 'Franz_Joseph_I_of_Austria' },
    GBR: { name: 'V. George', title: 'Birleşik Krallık Kralı', photoUrl: L('george_v'), wikiTitle: 'George_V' },
    FRA: { name: 'Raymond Poincaré', title: 'Fransa Cumhurbaşkanı', photoUrl: L('poincare'), wikiTitle: 'Raymond_Poincaré' },
    RUS: { name: 'II. Nikolay', title: 'Rus Çarı', photoUrl: L('nicholas_ii'), wikiTitle: 'Nicholas_II_of_Russia' },
    ITA: { name: 'III. Vittorio Emanuele', title: 'İtalya Kralı', photoUrl: L('victor_emmanuel_iii'), wikiTitle: 'Victor_Emmanuel_III_of_Italy' },
    USA: { name: 'Woodrow Wilson', title: 'ABD Başkanı', photoUrl: L('woodrow_wilson'), wikiTitle: 'Woodrow_Wilson' },
    JPN: { name: 'İmparator Taishō', title: 'Japon İmparatoru', wikiTitle: 'Emperor_Taishō' },
    CHN: { name: 'Yuan Shikai', title: 'Çin Cumhurbaşkanı', wikiTitle: 'Yuan_Shikai' },
  },
  '1936': {
    TUR: { name: 'Mustafa Kemal Atatürk', title: 'Cumhurbaşkanı', photoUrl: L('ataturk'), wikiTitle: 'Mustafa_Kemal_Atatürk' },
    GER: { name: 'Adolf Hitler', title: 'Şansölye', photoUrl: L('hitler'), wikiTitle: 'Adolf_Hitler' },
    SOV: { name: 'Josef Stalin', title: 'Genel Sekreter', photoUrl: L('stalin'), wikiTitle: 'Joseph_Stalin' },
    GBR: { name: 'Stanley Baldwin', title: 'Başbakan', photoUrl: L('baldwin'), wikiTitle: 'Stanley_Baldwin' },
    FRA: { name: 'Albert Lebrun', title: 'Cumhurbaşkanı', wikiTitle: 'Albert_Lebrun' },
    ITA: { name: 'Benito Mussolini', title: 'Başbakan', photoUrl: L('mussolini'), wikiTitle: 'Benito_Mussolini' },
    JPN: { name: 'İmparator Hirohito', title: 'Japon İmparatoru', photoUrl: L('hirohito'), wikiTitle: 'Hirohito' },
    USA: { name: 'Franklin D. Roosevelt', title: 'ABD Başkanı', photoUrl: L('fdr'), wikiTitle: 'Franklin_D._Roosevelt' },
    YUG: { name: 'Prens Paul', title: 'Naip', wikiTitle: 'Prince_Paul_of_Yugoslavia' },
    CZS: { name: 'Edvard Beneš', title: 'Cumhurbaşkanı', wikiTitle: 'Edvard_Beneš' },
    '616': { name: 'Ignacy Mościcki', title: 'Polonya Cumhurbaşkanı', wikiTitle: 'Ignacy_Mościcki' },
    '156': { name: 'Çan Kay-şek', title: 'Çin Cumhuriyeti Başkanı', wikiTitle: 'Chiang_Kai-shek' },
  },
  '2026': {
    '792': { name: 'Recep Tayyip Erdoğan', title: 'Cumhurbaşkanı', photoUrl: L('erdogan'), wikiTitle: 'Recep_Tayyip_Erdoğan' },
    '840': { name: 'Donald Trump', title: 'ABD Başkanı', photoUrl: L('trump'), wikiTitle: 'Donald_Trump' },
    '156': { name: 'Xi Jinping', title: 'Devlet Başkanı', photoUrl: L('xi'), wikiTitle: 'Xi_Jinping' },
    '643': { name: 'Vladimir Putin', title: 'Devlet Başkanı', photoUrl: L('putin'), wikiTitle: 'Vladimir_Putin' },
    '276': { name: 'Friedrich Merz', title: 'Şansölye', photoUrl: L('merz'), wikiTitle: 'Friedrich_Merz' },
    '250': { name: 'Emmanuel Macron', title: 'Cumhurbaşkanı', photoUrl: L('macron'), wikiTitle: 'Emmanuel_Macron' },
    '826': { name: 'Keir Starmer', title: 'Başbakan', photoUrl: L('starmer'), wikiTitle: 'Keir_Starmer' },
    '356': { name: 'Narendra Modi', title: 'Başbakan', photoUrl: L('modi'), wikiTitle: 'Narendra_Modi' },
    '076': { name: 'Luiz Inácio Lula da Silva', title: 'Devlet Başkanı', photoUrl: L('lula'), wikiTitle: 'Luiz_Inácio_Lula_da_Silva' },
    '380': { name: 'Giorgia Meloni', title: 'Başbakan', photoUrl: L('meloni'), wikiTitle: 'Giorgia_Meloni' },
    '392': { name: 'Shigeru Ishiba', title: 'Başbakan', photoUrl: L('ishiba'), wikiTitle: 'Shigeru_Ishiba' },
    '724': { name: 'Pedro Sánchez', title: 'Başbakan', photoUrl: L('sanchez'), wikiTitle: 'Pedro_Sánchez' },
    '804': { name: 'Volodimir Zelenski', title: 'Cumhurbaşkanı', photoUrl: L('zelenskyy'), wikiTitle: 'Volodymyr_Zelenskyy' },
    '364': { name: 'Mesud Pezeşkiyan', title: 'Cumhurbaşkanı', wikiTitle: 'Masoud_Pezeshkian' },
    '818': { name: 'Abdülfettah es-Sisi', title: 'Cumhurbaşkanı', photoUrl: L('sisi'), wikiTitle: 'Abdel_Fattah_el-Sisi' },
    '682': { name: 'Muhammed bin Selman', title: 'Veliaht Prens & Başbakan', photoUrl: L('mbs'), wikiTitle: 'Mohammed_bin_Salman' },
    '368': { name: 'Muhammed Şiya es-Sudani', title: 'Başbakan', photoUrl: L('sudani'), wikiTitle: 'Mohammed_Shia%27_al-Sudani' },
    '760': { name: 'Ahmed eş-Şara', title: 'Geçiş Başkanı', photoUrl: L('sharaa'), wikiTitle: 'Ahmed_al-Sharaa' },
    '410': { name: 'Güney Kore Devlet Başkanı', title: 'Cumhurbaşkanı', wikiTitle: 'President_of_South_Korea' },
    '124': { name: 'Mark Carney', title: 'Başbakan', photoUrl: L('carney'), wikiTitle: 'Mark_Carney' },
    '036': { name: 'Anthony Albanese', title: 'Başbakan', photoUrl: L('albanese'), wikiTitle: 'Anthony_Albanese' },
  },
  '2026_alt': {
    KUR: { name: 'Mesud Barzani', title: 'Kürdistan Lideri', wikiTitle: 'Masoud_Barzani' },
    CAT: { name: 'Salvador Illa', title: 'Katalonya Başkanı', wikiTitle: 'Salvador_Illa' },
    SCO: { name: 'John Swinney', title: 'İskoçya Başbakanı', wikiTitle: 'John_Swinney' },
    BSQ: { name: 'Imanol Pradales', title: 'Bask Başkanı (Lehendakari)', wikiTitle: 'Imanol_Pradales' },
    FLA: { name: 'Matthias Diependaele', title: 'Flandre Başbakanı', wikiTitle: 'Matthias_Diependaele' },
    PAL: { name: 'Mahmud Abbas', title: 'Filistin Devlet Başkanı', wikiTitle: 'Mahmoud_Abbas' },
    TIB: { name: 'Penpa Tsering', title: 'Tibet Lideri', wikiTitle: 'Penpa_Tsering' },
    ETK: { name: 'Salih Hudayar', title: 'Doğu Türkistan Lideri', wikiTitle: 'Salih_Hudayar' },
    BAL: { name: 'Hyrbyair Marri', title: 'Belucistan Lideri', wikiTitle: 'Hyrbyair_Marri' },
    KAS: { name: 'Omar Abdullah', title: 'Keşmir Başbakanı', wikiTitle: 'Omar_Abdullah' },
    TAM: { name: 'Visuvanathan Rudrakumaran', title: 'Tamil Eelam Lideri', wikiTitle: 'Visuvanathan_Rudrakumaran' },
    QUE: { name: 'François Legault', title: 'Québec Başbakanı', wikiTitle: 'François_Legault' },
    WPA: { name: 'Benny Wenda', title: 'Batı Papua Lideri', wikiTitle: 'Benny_Wenda' },
  },
};

export function getLeaderInfo(
  scenarioId: ScenarioId,
  nationId: string,
  nationName: string,
  isRebel?: boolean,
): LeaderInfo {
  if (isRebel) {
    return { name: `${nationName} Komutanı`, title: 'İsyan Lideri' };
  }
  const exact = SCENARIO_LEADERS[scenarioId]?.[nationId];
  if (exact) return exact;
  if (scenarioId === '2026_alt') {
    const modern = SCENARIO_LEADERS['2026']?.[nationId];
    if (modern) return modern;
  }
  const dbEntry = ALL_LEADERS[nationId];
  if (dbEntry) {
    return {
      name: dbEntry.name,
      title: scenarioId === '1444' ? 'Hükümdar' : scenarioId === '1914' ? 'Devlet Başkanı' : 'Devlet Lideri',
      photoUrl: dbEntry.photoUrl,
    };
  }
  return {
    name: `${nationName} Lideri`,
    title: scenarioId === '1444' ? 'Hükümdar' : scenarioId === '1914' ? 'Devlet Başkanı' : 'Lider',
  };
}

const PHOTO_CACHE_KEY = 'imperium_leader_photo_cache_v1';
const memCache = new Map<string, string | null>();
let cacheLoaded = false;

function loadCache(): void {
  if (cacheLoaded) return;
  cacheLoaded = true;
  try {
    const raw = localStorage.getItem(PHOTO_CACHE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw) as Record<string, string | null>;
    for (const [k, v] of Object.entries(obj)) memCache.set(k, v);
  } catch {
    // ignore storage errors
  }
}

function persistCache(): void {
  try {
    const obj: Record<string, string | null> = {};
    for (const [k, v] of memCache.entries()) obj[k] = v;
    localStorage.setItem(PHOTO_CACHE_KEY, JSON.stringify(obj));
  } catch {
    // ignore
  }
}

export async function resolveLeaderPhotoUrl(wikiTitle: string): Promise<string | null> {
  if (!wikiTitle) return null;
  loadCache();
  if (memCache.has(wikiTitle)) {
    return memCache.get(wikiTitle) ?? null;
  }
  try {
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(decodeURIComponent(wikiTitle))}`;
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) {
      memCache.set(wikiTitle, null);
      return null;
    }
    const data = (await res.json()) as { thumbnail?: { source?: string }; originalimage?: { source?: string } };
    const found = data.thumbnail?.source ?? data.originalimage?.source ?? null;
    memCache.set(wikiTitle, found);
    persistCache();
    return found;
  } catch {
    return null;
  }
}
