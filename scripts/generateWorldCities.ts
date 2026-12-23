import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldAtlas50 from 'world-atlas/countries-50m.json';
import countriesRaw from '../node_modules/country-state-city/lib/assets/country.json';
import statesRaw from '../node_modules/country-state-city/lib/assets/state.json';
import citiesRaw from '../node_modules/country-state-city/lib/assets/city.json';
import { COUNTRY_CITIES } from '../src/games/imperium-ages/worldCities';

const MAP_W = 4800;
const MAP_H = 2400;

const SKIP_COUNTRY_IDS = new Set([
  '010', // Antarctica
  '260', // Fr. S. Antarctic Lands
  '239', // S. Geo. and the Is.
  '334', // Heard I.
  '086', // British Indian Ocean Ter.
  'IOT',
  'SIA', // Siachen Glacier
]);

// Explicit mapping from countries-50m.json numeric/stable ID -> ISO2 countryCode in country-state-city
const NUM_TO_ISO2: Record<string, string> = {
  '004': 'AF', '008': 'AL', '012': 'DZ', '016': 'AS', '020': 'AD', '024': 'AO', '028': 'AG',
  '031': 'AZ', '032': 'AR', '036': 'AU', '040': 'AT', '044': 'BS', '048': 'BH', '050': 'BD',
  '051': 'AM', '052': 'BB', '056': 'BE', '060': 'BM', '064': 'BT', '068': 'BO', '070': 'BA',
  '072': 'BW', '076': 'BR', '084': 'BZ', '090': 'SB', '092': 'VG', '096': 'BN', '100': 'BG',
  '104': 'MM', '108': 'BI', '112': 'BY', '116': 'KH', '120': 'CM', '124': 'CA', '132': 'CV',
  '136': 'KY', '140': 'CF', '144': 'LK', '148': 'TD', '152': 'CL', '156': 'CN', '158': 'TW',
  '170': 'CO', '174': 'KM', '178': 'CG', '180': 'CD', '184': 'CK', '188': 'CR', '191': 'HR',
  '192': 'CU', '196': 'CY', '203': 'CZ', '204': 'BJ', '208': 'DK', '212': 'DM', '214': 'DO',
  '218': 'EC', '222': 'SV', '226': 'GQ', '231': 'ET', '232': 'ER', '233': 'EE', '234': 'FO',
  '238': 'FK', '242': 'FJ', '246': 'FI', '250': 'FR', '258': 'PF', '262': 'DJ', '266': 'GA',
  '268': 'GE', '270': 'GM', '275': 'PS', '276': 'DE', '288': 'GH', '296': 'KI', '300': 'GR',
  '304': 'GL', '308': 'GD', '316': 'GU', '320': 'GT', '324': 'GN', '328': 'GY', '332': 'HT',
  '340': 'HN', '344': 'HK', '348': 'HU', '352': 'IS', '356': 'IN', '360': 'ID', '364': 'IR',
  '368': 'IQ', '372': 'IE', '376': 'IL', '380': 'IT', '384': 'CI', '388': 'JM', '392': 'JP',
  '398': 'KZ', '400': 'JO', '404': 'KE', '408': 'KP', '410': 'KR', '414': 'KW', '417': 'KG',
  '418': 'LA', '422': 'LB', '426': 'LS', '428': 'LV', '430': 'LR', '434': 'LY', '438': 'LI',
  '440': 'LT', '442': 'LU', '446': 'MO', '450': 'MG', '454': 'MW', '458': 'MY', '462': 'MV',
  '466': 'ML', '470': 'MT', '478': 'MR', '480': 'MU', '484': 'MX', '492': 'MC', '496': 'MN',
  '498': 'MD', '499': 'ME', '500': 'MS', '504': 'MA', '508': 'MZ', '512': 'OM', '516': 'NA',
  '520': 'NR', '524': 'NP', '528': 'NL', '531': 'CW', '533': 'AW', '534': 'SX', '540': 'NC',
  '548': 'VU', '554': 'NZ', '558': 'NI', '562': 'NE', '566': 'NG', '570': 'NU', '574': 'NF',
  '578': 'NO', '580': 'MP', '583': 'FM', '584': 'MH', '585': 'PW', '586': 'PK', '591': 'PA',
  '598': 'PG', '600': 'PY', '604': 'PE', '608': 'PH', '616': 'PL', '620': 'PT', '624': 'GW',
  '626': 'TL', '630': 'PR', '634': 'QA', '642': 'RO', '643': 'RU', '646': 'RW', '652': 'BL',
  '654': 'SH', '659': 'KN', '660': 'AI', '662': 'LC', '663': 'MF', '666': 'PM', '670': 'VC',
  '674': 'SM', '678': 'ST', '682': 'SA', '686': 'SN', '688': 'RS', '690': 'SC', '694': 'SL',
  '702': 'SG', '703': 'SK', '704': 'VN', '705': 'SI', '706': 'SO', '710': 'ZA', '716': 'ZW',
  '724': 'ES', '728': 'SS', '729': 'SD', '732': 'EH', '740': 'SR', '748': 'SZ', '752': 'SE',
  '756': 'CH', '760': 'SY', '762': 'TJ', '764': 'TH', '768': 'TG', '776': 'TO', '780': 'TT',
  '784': 'AE', '788': 'TN', '792': 'TR', '795': 'TM', '796': 'TC', '798': 'TV', '800': 'UG',
  '804': 'UA', '807': 'MK', '818': 'EG', '826': 'GB', '831': 'GG', '832': 'JE', '833': 'IM',
  '834': 'TZ', '840': 'US', '850': 'VI', '854': 'BF', '858': 'UY', '860': 'UZ', '862': 'VE',
  '876': 'WF', '882': 'WS', '887': 'YE', '894': 'ZM', 'XKX': 'XK',
};

function getStableId(rawId: string | number | undefined, name: string): string {
  if (rawId !== undefined && rawId !== null && String(rawId).trim() !== '') {
    return String(rawId).padStart(3, '0');
  }
  if (name.includes('Kosovo')) return 'XKX';
  if (name.includes('N. Cyprus')) return 'NCY';
  if (name.includes('Somaliland')) return 'SML';
  if (name.includes('Indian Ocean')) return 'IOT';
  if (name.includes('Siachen')) return 'SIA';
  return name.slice(0, 3).toUpperCase();
}

function project(lon: number, lat: number): [number, number] {
  const x = ((lon + 180) / 360) * MAP_W;
  const clampedLat = Math.max(-58, Math.min(82, lat));
  const y = ((82 - clampedLat) / 140) * MAP_H;
  return [x, y];
}

function cleanAdminName(raw: string): string {
  return raw
    .replace(/\s+(Province|Governorate|Region|District|Oblast|Krai|Republic|State|Prefecture|Department|Municipality|Voivodeship|County|Canton|Parish|Division|Autonomous Region|Special Administrative Region|Metropolitan City|Capital Territory|Federal District|Island|Islands)$/i, '')
    .replace(/^(State of|Province of|Region of|Department of|Republic of|Autonomous Republic of|Canton of)\s+/i, '')
    .trim();
}

function pointInRing(px: number, py: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function ringArea(ring: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % ring.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) * 0.5;
}

// Group states & cities by ISO2
const statesByIso2 = new Map<string, { name: string; lat: number; lon: number }[]>();
for (const s of statesRaw as { name: string; countryCode: string; latitude?: string | null; longitude?: string | null }[]) {
  const lat = Number(s.latitude);
  const lon = Number(s.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) continue;
  if (!statesByIso2.has(s.countryCode)) statesByIso2.set(s.countryCode, []);
  statesByIso2.get(s.countryCode)!.push({ name: cleanAdminName(s.name), lat, lon });
}

const citiesByIso2 = new Map<string, { name: string; lat: number; lon: number }[]>();
for (const c of citiesRaw as { name: string; countryCode: string; latitude?: string | null; longitude?: string | null }[]) {
  const lat = Number(c.latitude);
  const lon = Number(c.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  if (!citiesByIso2.has(c.countryCode)) citiesByIso2.set(c.countryCode, []);
  citiesByIso2.get(c.countryCode)!.push({ name: c.name.trim(), lat, lon });
}

const countryByIso2 = new Map<string, { name: string; lat: number; lon: number }>();
for (const c of countriesRaw as { name: string; isoCode: string; latitude: string; longitude: string }[]) {
  countryByIso2.set(c.isoCode, { name: c.name, lat: Number(c.latitude), lon: Number(c.longitude) });
}

const topo = worldAtlas50 as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const fc = feature(topo, topo.objects.countries);

// Compact tuple: [name, lon, lat, isCap (1 or 0)]
type CompactCity = [string, number, number, 0 | 1];
const output: Record<string, CompactCity[]> = {};

let totalCities = 0;
let totalCountries = 0;
let trCount = 0;

for (const feat of fc.features) {
  const isoName = feat.properties?.name ?? 'Unknown';
  const countryId = getStableId(feat.id, isoName);
  if (SKIP_COUNTRY_IDS.has(countryId)) continue;
  const geom = feat.geometry;
  if (!geom) continue;

  const rawPolys: number[][][][] =
    geom.type === 'Polygon'
      ? [geom.coordinates]
      : geom.type === 'MultiPolygon'
        ? geom.coordinates
        : [];

  const rings: [number, number][][] = [];
  let totalArea = 0;

  for (const poly of rawPolys) {
    const outer = poly[0];
    if (!outer || outer.length < 3) continue;
    let hasJump = false;
    let eastCount = 0;
    let westCount = 0;
    for (let i = 0; i < outer.length; i++) {
      if (outer[i][0] >= 0) eastCount++;
      else westCount++;
      if (i > 0 && Math.abs(outer[i][0] - outer[i - 1][0]) > 180) hasJump = true;
    }
    const cleanOuter: [number, number][] = hasJump
      ? outer.map(([lon, lat]) => {
          if (eastCount >= westCount) return [lon < -100 ? 179.95 : lon, lat];
          return [lon > 100 ? -179.95 : lon, lat];
        })
      : outer.map(([lon, lat]) => [lon, lat]);
    const projRing = cleanOuter.map(([lon, lat]) => project(lon, lat));
    const a = ringArea(projRing);
    if (a < 1.5) continue;
    rings.push(projRing);
    totalArea += a;
  }

  // Drop microscopic micro-territories (< 25 px² on 4800x2400) unless it's a curated nation
  if (rings.length === 0 || (totalArea < 25 && !COUNTRY_CITIES[countryId])) continue;

  totalCountries++;
  const iso2 = NUM_TO_ISO2[countryId];
  const isTurkey = countryId === '792';

  // Target max cities proportional to real polygon area on 4800x2400 map
  // Turkey gets ALL 81 provinces! Large nations get 40-110+ provinces, medium 8-35, small 1-6.
  const minDistPx = isTurkey
    ? 2.0
    : totalArea > 40000
      ? 14
      : totalArea > 12000
        ? 11.5
        : totalArea > 3500
          ? 8.8
          : totalArea > 800
            ? 7.5
            : 6.5;

  const maxCities = isTurkey
    ? 81
    : Math.max(1, Math.min(130, Math.round(Math.sqrt(totalArea) * 0.56)));

  const chosen: { name: string; lon: number; lat: number; x: number; y: number; isCap: 0 | 1 }[] = [];

  const isInsideCountry = (x: number, y: number) => rings.some((r) => pointInRing(x, y, r));
  const tryAdd = (name: string, lon: number, lat: number, isCap: 0 | 1, strictInside = true, forceMinDist?: number) => {
    if (!name || name.length < 2) return false;
    if (chosen.length >= maxCities) return false;
    if (lat < -57 || lat > 81) return false;
    const [x, y] = project(lon, lat);
    if (strictInside && !isInsideCountry(x, y)) return false;
    const dMin = forceMinDist ?? minDistPx;
    const norm = name.toLocaleLowerCase('tr-TR');
    for (const c of chosen) {
      if (c.name.toLocaleLowerCase('tr-TR') === norm) return false;
      if (Math.hypot(c.x - x, c.y - y) < dMin) return false;
    }
    chosen.push({
      name,
      lon: Number(lon.toFixed(2)),
      lat: Number(lat.toFixed(2)),
      x,
      y,
      isCap,
    });
    return true;
  };

  if (isTurkey) {
    // 100% of Türkiye's 81 official provinces (with Ankara as capital!)
    const trStates = statesByIso2.get('TR') ?? [];
    // Add Ankara first as capital
    const ankara = trStates.find((s) => s.name === 'Ankara');
    if (ankara) tryAdd('Ankara', ankara.lon, ankara.lat, 1, false, 0);
    for (const s of trStates) {
      if (s.name === 'Ankara') continue;
      // Fix any English name quirks if present
      const cleanName = s.name === 'Afyon' ? 'Afyonkarahisar' : s.name;
      tryAdd(cleanName, s.lon, s.lat, 0, false, 0);
    }
    trCount = chosen.length;
  } else {
    // 1. Curated Turkish-named cities first (priority capitals & major cities!)
    const curated = COUNTRY_CITIES[countryId] ?? [];
    for (const c of curated) {
      tryAdd(c.nameTr, c.lon, c.lat, c.isCapital ? 1 : 0, false, Math.min(minDistPx * 0.72, 7.5));
    }

    // 2. Official administrative states/provinces from country-state-city
    const adminStates = iso2 ? statesByIso2.get(iso2) ?? [] : [];
    for (const s of adminStates) {
      tryAdd(s.name, s.lon, s.lat, chosen.length === 0 ? 1 : 0, true);
    }

    // 3. Supplement large countries with spatially spread real cities from city.json!
    if (chosen.length < Math.min(maxCities, Math.max(4, Math.round(totalArea / 900))) && iso2) {
      const extraCities = citiesByIso2.get(iso2) ?? [];
      const step = Math.max(1, Math.floor(extraCities.length / 320));
      for (let i = 0; i < extraCities.length && chosen.length < maxCities; i += step) {
        const ec = extraCities[i];
        tryAdd(ec.name, ec.lon, ec.lat, chosen.length === 0 ? 1 : 0, true, Math.max(minDistPx * 1.05, 9));
      }
    }

    // 4. Special geographic additions for huge territories sparse in state.json
    if (countryId === '304') {
      // Grönland
      for (const [nm, ln, lt, cap] of [
        ['Nuuk', -51.72, 64.18, 1],
        ['Sisimiut', -53.67, 66.94, 0],
        ['Ilulissat', -51.10, 69.22, 0],
        ['Qaqortoq', -46.03, 60.72, 0],
        ['Tasiilaq', -37.64, 65.61, 0],
        ['Ittoqqortoormiit', -21.96, 70.49, 0],
        ['Qaanaaq', -69.23, 77.47, 0],
      ] as [string, number, number, 0 | 1][]) {
        tryAdd(nm, ln, lt, cap, false, 4);
      }
    } else if (countryId === '732') {
      for (const [nm, ln, lt, cap] of [
        ['Layun', -13.20, 27.15, 1],
        ['Dahle', -15.93, 23.71, 0],
        ['Smara', -11.67, 26.74, 0],
      ] as [string, number, number, 0 | 1][]) {
        tryAdd(nm, ln, lt, cap, false, 4);
      }
    } else if (countryId === 'SML') {
      tryAdd('Hargeysa', 44.06, 9.56, 1, false, 4);
      tryAdd('Berbera', 45.01, 10.44, 0, false, 4);
    } else if (countryId === 'NCY') {
      tryAdd('Lefkoşa (KKTC)', 33.36, 35.19, 1, false, 4);
      tryAdd('Gazimağusa', 33.94, 35.12, 0, false, 4);
    }
  }

  if (chosen.length > 0) {
    // Ensure at least one capital
    if (!chosen.some((c) => c.isCap === 1)) {
      chosen[0].isCap = 1;
    }
    output[countryId] = chosen.map((c) => [c.name, c.lon, c.lat, c.isCap]);
    totalCities += chosen.length;
  }
}

const outPath = resolve('src/games/imperium-ages/worldCitiesData.json');
writeFileSync(outPath, JSON.stringify(output));
const bytes = Buffer.byteLength(JSON.stringify(output));

console.log({
  totalCountries,
  countriesWithCityData: Object.keys(output).length,
  totalCities,
  trCount,
  ruCount: output['643']?.length,
  usCount: output['840']?.length,
  cnCount: output['156']?.length,
  deCount: output['276']?.length,
  frCount: output['250']?.length,
  syCount: output['760']?.length,
  iqCount: output['368']?.length,
  irCount: output['364']?.length,
  glCount: output['304']?.length,
  jsonKB: Math.round(bytes / 1024),
});
