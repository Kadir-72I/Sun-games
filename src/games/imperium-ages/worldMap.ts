import { feature, neighbors as topoNeighbors } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldAtlas50Raw from 'world-atlas/countries-50m.json';
import type { ProvinceGeometry, ResourceType, TerrainType } from './types';
import { REAL_COUNTRY_POP_MILLIONS } from './scenarios';
import { COUNTRY_CITIES } from './worldCities';
import worldCitiesDataRaw from './worldCitiesData.json';

export const MAP_W = 4800;
export const MAP_H = 2400;

const GRID_CELL = 40;
const GRID_COLS = Math.ceil(MAP_W / GRID_CELL);
const GRID_ROWS = Math.ceil(MAP_H / GRID_CELL);

const SKIP_IDS = new Set(['010', '260', '239', '334', '086', 'IOT', 'SIA']);

type CompactCityTuple = [string, number, number, 0 | 1];
const WORLD_CITIES_DATA = worldCitiesDataRaw as unknown as Record<string, CompactCityTuple[]>;

export const TURKISH_COUNTRY_NAMES: Record<string, string> = {
  '792': 'Türkiye',
  '300': 'Yunanistan',
  '100': 'Bulgaristan',
  '642': 'Romanya',
  '688': 'Sırbistan',
  '070': 'Bosna-Hersek',
  '191': 'Hırvatistan',
  '705': 'Slovenya',
  '008': 'Arnavutluk',
  '807': 'Kuzey Makedonya',
  '499': 'Karadağ',
  'XKX': 'Kosova',
  '196': 'Kıbrıs',
  'NCY': 'KKTC',
  '348': 'Macaristan',
  '040': 'Avusturya',
  '203': 'Çekya',
  '703': 'Slovakya',
  '616': 'Polonya',
  '276': 'Almanya',
  '250': 'Fransa',
  '380': 'İtalya',
  '724': 'İspanya',
  '620': 'Portekiz',
  '826': 'Birleşik Krallık',
  '372': 'İrlanda',
  '528': 'Hollanda',
  '056': 'Belçika',
  '442': 'Lüksemburg',
  '756': 'İsviçre',
  '208': 'Danimarka',
  '578': 'Norveç',
  '752': 'İsveç',
  '246': 'Finlandiya',
  '352': 'İzlanda',
  '233': 'Estonya',
  '428': 'Letonya',
  '440': 'Litvanya',
  '112': 'Belarus',
  '804': 'Ukrayna',
  '498': 'Moldova',
  '643': 'Rusya',
  '268': 'Gürcistan',
  '051': 'Ermenistan',
  '031': 'Azerbaycan',
  '364': 'İran',
  '368': 'Irak',
  '760': 'Suriye',
  '422': 'Lübnan',
  '376': 'İsrail',
  '275': 'Filistin',
  '400': 'Ürdün',
  '682': 'Suudi Arabistan',
  '887': 'Yemen',
  '512': 'Umman',
  '784': 'BAE',
  '634': 'Katar',
  '414': 'Kuveyt',
  '818': 'Mısır',
  '434': 'Libya',
  '788': 'Tunus',
  '012': 'Cezayir',
  '504': 'Fas',
  '732': 'Batı Sahra',
  '729': 'Sudan',
  '728': 'Güney Sudan',
  '231': 'Etiyopya',
  '706': 'Somali',
  '404': 'Kenya',
  '834': 'Tanzanya',
  '710': 'Güney Afrika',
  '566': 'Nijerya',
  '450': 'Madagaskar',
  '398': 'Kazakistan',
  '860': 'Özbekistan',
  '795': 'Türkmenistan',
  '417': 'Kırgızistan',
  '762': 'Tacikistan',
  '004': 'Afganistan',
  '586': 'Pakistan',
  '356': 'Hindistan',
  '050': 'Bangladeş',
  '144': 'Sri Lanka',
  '156': 'Çin',
  '158': 'Tayvan',
  '496': 'Moğolistan',
  '408': 'Kuzey Kore',
  '410': 'Güney Kore',
  '392': 'Japonya',
  '704': 'Vietnam',
  '764': 'Tayland',
  '104': 'Myanmar',
  '458': 'Malezya',
  '360': 'Endonezya',
  '608': 'Filipinler',
  '036': 'Avustralya',
  '554': 'Yeni Zelanda',
  '840': 'ABD',
  '124': 'Kanada',
  '484': 'Meksika',
  '192': 'Küba',
  '076': 'Brezilya',
  '032': 'Arjantin',
  '152': 'Şili',
  '170': 'Kolombiya',
  '862': 'Venezuela',
  '604': 'Peru',
  '068': 'Bolivya',
  '304': 'Grönland',
};

const SEA_LANE_PAIRS: [string, string][] = [
  ['792', '300'], ['792', '196'], ['792', 'NCY'], ['792', '804'], ['792', '818'],
  ['196', '818'], ['196', '760'], ['300', '380'], ['300', '434'], ['380', '788'],
  ['380', '191'], ['250', '012'], ['724', '504'], ['826', '250'], ['826', '372'],
  ['826', '578'], ['826', '352'], ['352', '304'], ['304', '124'], ['208', '752'],
  ['752', '246'], ['246', '233'], ['818', '682'], ['887', '262'], ['887', '706'],
  ['364', '784'], ['364', '512'], ['512', '356'], ['356', '144'], ['392', '410'],
  ['392', '156'], ['392', '643'], ['392', '158'], ['158', '156'], ['158', '608'],
  ['608', '360'], ['608', '704'], ['360', '458'], ['360', '036'], ['598', '036'],
  ['036', '554'], ['450', '508'], ['840', '192'], ['192', '332'], ['192', '484'],
  ['840', '826'], ['724', '192'], ['620', '076'], ['076', '686'], ['840', '392'],
  ['643', '840'], ['032', '238'], ['044', '840'], ['388', '192'], ['214', '630'],
  ['780', '862'],
  // Expanded AoH2-style amphibious sea lanes (Mediterranean, Black Sea, Baltic, Atlantic, Indian, Pacific)
  ['792', '380'], ['792', '434'], ['792', '643'], ['792', '268'], ['792', '100'], ['792', '642'],
  ['380', '724'], ['380', '250'], ['380', '818'], ['380', '434'], ['380', '008'],
  ['724', '826'], ['724', '840'], ['724', '076'], ['724', '012'], ['724', '788'],
  ['250', '840'], ['250', '724'], ['250', '788'], ['250', '686'], ['250', '384'],
  ['826', '528'], ['826', '276'], ['826', '208'], ['826', '710'], ['826', '356'], ['826', '036'], ['826', '124'],
  ['276', '752'], ['276', '578'], ['276', '616'], ['276', '246'],
  ['616', '752'], ['616', '246'], ['643', '752'], ['643', '246'], ['643', '100'],
  ['818', '760'], ['818', '422'], ['818', '376'], ['818', '729'], ['818', '887'],
  ['356', '818'], ['356', '404'], ['356', '710'], ['356', '360'], ['356', '036'], ['356', '764'], ['356', '458'],
  ['156', '036'], ['156', '360'], ['156', '608'], ['156', '704'], ['156', '840'], ['156', '410'],
  ['840', '484'], ['840', '076'], ['840', '032'], ['840', '036'], ['840', '410'],
  ['076', '032'], ['076', '710'], ['076', '566'], ['076', '250'],
  ['604', '152'], ['604', '484'], ['152', '036'], ['710', '036'], ['710', '450'],
];

const OIL_IDS = new Set(['682', '364', '368', '784', '634', '414', '643', '840', '862', '434', '012', '566', '031', '398', '578', '124']);
const GOLD_IDS = new Set(['710', '036', '604', '288', '466', '792', '076', '484', '860', '756']);
const IRON_IDS = new Set(['276', '752', '826', '250', '616', '804', '156', '356', '392', '410', '152', '040', '203']);
const SILK_IDS = new Set(['380', '724', '300', '818', '764', '704', '360', '458', '504', '788', '422']);
const URANIUM_IDS = new Set(['398', '124', '036', '516', '562', '643', '860', '840', '156', '356', '710', '364', '792', '804', '076']);

export function projectLonLat(lon: number, lat: number): [number, number] {
  const x = ((lon + 180) / 360) * MAP_W;
  const clampedLat = Math.max(-58, Math.min(82, lat));
  const y = ((82 - clampedLat) / 140) * MAP_H;
  return [x, y];
}

function classifyTerrain(lat: number, id: string, seedIdx = 0): TerrainType {
  if (lat > 62) return 'tundra';
  if (['682', '434', '012', '818', '504', '732', '368', '887', '512', '784', '634', '729', '562', '148', '478', '466', '036', '516'].includes(id)) {
    return seedIdx % 5 === 0 ? 'hills' : 'desert';
  }
  if (['756', '040', '004', '524', '064', '152', '604', '068', '364', '792', '051', '268', '762', '417', '578'].includes(id)) {
    return seedIdx % 3 === 0 ? 'hills' : seedIdx % 5 === 0 ? 'plains' : 'mountains';
  }
  if (Math.abs(lat) < 14 && ['076', '180', '178', '360', '458', '598', '170', '862', '704', '116', '104'].includes(id)) {
    return 'jungle';
  }
  if (lat > 48 && lat <= 62) return seedIdx % 3 === 0 ? 'plains' : 'forest';
  if (['300', '380', '724', '620', '392', '410', '408', '484', '231'].includes(id)) {
    return seedIdx % 3 === 0 ? 'plains' : 'hills';
  }
  return seedIdx % 4 === 0 ? 'hills' : 'plains';
}

function pickResource(id: string, terrain: TerrainType, seedIdx = 0): ResourceType {
  if (URANIUM_IDS.has(id) && seedIdx % 7 === 2) return 'uranium';
  const pool: ResourceType[] = ['grain', 'iron', 'gold', 'oil', 'silk', 'timber'];
  if (seedIdx % 4 === 0) {
    if (OIL_IDS.has(id)) return 'oil';
    if (GOLD_IDS.has(id)) return 'gold';
    if (IRON_IDS.has(id)) return 'iron';
    if (SILK_IDS.has(id)) return 'silk';
  }
  if (terrain === 'mountains') return seedIdx % 2 === 0 ? 'iron' : 'gold';
  if (terrain === 'forest' || terrain === 'jungle' || terrain === 'tundra') return 'timber';
  if (terrain === 'desert') return OIL_IDS.has(id) ? 'oil' : 'gold';
  return pool[seedIdx % pool.length === 3 && !OIL_IDS.has(id) ? 0 : seedIdx % pool.length];
}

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

function simplifyRingDP(ring: [number, number][], tol: number): [number, number][] {
  if (ring.length <= 6) return ring;
  const tolSq = tol * tol;
  const keep = new Uint8Array(ring.length);
  keep[0] = 1;
  keep[ring.length - 1] = 1;
  const stack: [number, number][] = [[0, ring.length - 1]];

  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDistSq = 0;
    let index = -1;
    const [ax, ay] = ring[start];
    const [bx, by] = ring[end];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    for (let i = start + 1; i < end; i++) {
      const [px, py] = ring[i];
      let dSq: number;
      if (lenSq < 1e-8) {
        dSq = (px - ax) ** 2 + (py - ay) ** 2;
      } else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
        const cx = ax + t * dx;
        const cy = ay + t * dy;
        dSq = (px - cx) ** 2 + (py - cy) ** 2;
      }
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        index = i;
      }
    }

    if (maxDistSq > tolSq && index !== -1) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }

  const out: [number, number][] = [];
  for (let i = 0; i < ring.length; i++) {
    if (keep[i]) out.push(ring[i]);
  }
  return out.length >= 3 ? out : ring;
}

function ringAreaAndCentroid(ring: [number, number][]): { area: number; cx: number; cy: number } {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % ring.length];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  area *= 0.5;
  if (Math.abs(area) < 1e-4) {
    let sx = 0;
    let sy = 0;
    for (const [x, y] of ring) {
      sx += x;
      sy += y;
    }
    return { area: 0.5, cx: sx / Math.max(1, ring.length), cy: sy / Math.max(1, ring.length) };
  }
  return { area: Math.abs(area), cx: cx / (6 * area), cy: cy / (6 * area) };
}

/** Sutherland-Hodgman half-plane clip: keep region closer to A than B */
function clipRingToHalfPlane(
  ring: [number, number][],
  ax: number,
  ay: number,
  bx: number,
  by: number,
): [number, number][] {
  if (ring.length < 3) return [];
  const nx = bx - ax;
  const ny = by - ay;
  const mx = (ax + bx) * 0.5;
  const my = (ay + by) * 0.5;

  const out: [number, number][] = [];
  let prev = ring[ring.length - 1];
  let prevDist = (prev[0] - mx) * nx + (prev[1] - my) * ny;
  let prevIn = prevDist <= 1e-6;

  for (let i = 0; i < ring.length; i++) {
    const curr = ring[i];
    const currDist = (curr[0] - mx) * nx + (curr[1] - my) * ny;
    const currIn = currDist <= 1e-6;

    if (currIn) {
      if (!prevIn) {
        const t = prevDist / (prevDist - currDist);
        out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
      }
      out.push(curr);
    } else if (prevIn) {
      const t = prevDist / (prevDist - currDist);
      out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
    }
    prev = curr;
    prevDist = currDist;
    prevIn = currIn;
  }

  return out;
}

export interface WorldMapData {
  provinces: ProvinceGeometry[];
  byId: Record<string, ProvinceGeometry>;
  citiesByCountry: Record<string, string[]>;
  capitalCityByCountry: Record<string, string>;
  seaLanes: [string, string][];
  hitGrid: ProvinceGeometry[][];
}

let cachedWorldMap: WorldMapData | null = null;

export function getWorldMap(): WorldMapData {
  if (cachedWorldMap) return cachedWorldMap;

  const topo = worldAtlas50Raw as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
  const fc = feature(topo, topo.objects.countries);
  const rawGeoms = topo.objects.countries.geometries;
  const rawNeighbors = topoNeighbors(rawGeoms);

  const idxToCountryId: (string | null)[] = rawGeoms.map((g) => {
    const name = (g.properties as { name?: string } | undefined)?.name ?? 'Unknown';
    const id = getStableId(g.id, name);
    return SKIP_IDS.has(id) ? null : id;
  });

  const provinces: ProvinceGeometry[] = [];
  const byId: Record<string, ProvinceGeometry> = {};
  const citiesByCountry: Record<string, string[]> = {};
  const capitalCityByCountry: Record<string, string> = {};
  const countryLandPairs: [string, string][] = [];
  const seenCountryPair = new Set<string>();

  const majorHubIds = new Set([
    '792', '276', '250', '826', '380', '724', '643', '156', '356', '840',
    '392', '076', '818', '364', '616', '804', '484', '360', '586', '682',
  ]);

  fc.features.forEach((feat, idx) => {
    const countryId = idxToCountryId[idx];
    if (!countryId) return;
    const isoName = feat.properties?.name ?? countryId;
    const countryNameTr = TURKISH_COUNTRY_NAMES[countryId] ?? isoName;
    const geom = feat.geometry;
    if (!geom) return;

    for (const nIdx of rawNeighbors[idx] ?? []) {
      const nid = idxToCountryId[nIdx];
      if (!nid || nid === countryId) continue;
      const pk = countryId < nid ? `${countryId}|${nid}` : `${nid}|${countryId}`;
      if (!seenCountryPair.has(pk)) {
        seenCountryPair.add(pk);
        countryLandPairs.push([countryId, nid]);
      }
    }

    const rawPolys: number[][][][] =
      geom.type === 'Polygon'
        ? [geom.coordinates]
        : geom.type === 'MultiPolygon'
          ? geom.coordinates
          : [];

    const countryRings: [number, number][][] = [];
    let countryArea = 0;
    let avgLatSum = 0;
    let avgLatCount = 0;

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

      const rawProjRing: [number, number][] = cleanOuter.map(([lon, lat]) => {
        avgLatSum += lat;
        avgLatCount++;
        return projectLonLat(lon, lat);
      });
      const projRing = simplifyRingDP(rawProjRing, 0.85);
      const { area } = ringAreaAndCentroid(projRing);
      if (area < 1.5) continue; // skip sub-pixel 50m rocks
      countryArea += area;
      countryRings.push(projRing);
    }

    // Skip microscopic uninhabited micro-territories unless curated
    if (countryRings.length === 0 || (countryArea < 25 && !COUNTRY_CITIES[countryId])) return;

    const avgLat = avgLatCount > 0 ? avgLatSum / avgLatCount : 25;
    const isMajorHub = majorHubIds.has(countryId);

    // Lookup curated terrain/resource overrides by city name
    const curatedOverrides = new Map<string, { terrain?: TerrainType; resource?: ResourceType }>();
    for (const c of COUNTRY_CITIES[countryId] ?? []) {
      curatedOverrides.set(c.nameTr.toLocaleLowerCase('tr-TR'), {
        terrain: c.terrain,
        resource: c.resource,
      });
    }

    const compactSeeds = WORLD_CITIES_DATA[countryId];
    const createdCityIds: string[] = [];
    const targetCountryPop =
      REAL_COUNTRY_POP_MILLIONS[countryId] !== undefined
        ? Math.round(REAL_COUNTRY_POP_MILLIONS[countryId] * 1_000_000)
        : Math.max(250_000, Math.min(32_000_000, Math.round(countryArea * (isMajorHub ? 24_000 : 12_000))));

    if (compactSeeds && compactSeeds.length > 1) {
      const projSeeds = compactSeeds.map(([name, lon, lat, isCap]) => {
        const [x, y] = projectLonLat(lon, lat);
        return { name, lon, lat, isCap: isCap === 1, x, y };
      });

      // Precompute bounding box of each country ring to fast-skip distant rings during Voronoi clipping
      const ringBoxes = countryRings.map((ring) => {
        let b0 = Infinity, b1 = Infinity, b2 = -Infinity, b3 = -Infinity;
        for (const [x, y] of ring) {
          if (x < b0) b0 = x;
          if (y < b1) b1 = y;
          if (x > b2) b2 = x;
          if (y > b3) b3 = y;
        }
        return [b0, b1, b2, b3] as const;
      });

      // Sort neighbor seeds by distance for each seed so half-plane clipping shrinks polygon immediately!
      for (let si = 0; si < projSeeds.length; si++) {
        const sA = projSeeds[si];
        const others = projSeeds
          .map((sB, sj) => ({
            sB,
            sj,
            d2: (sA.x - sB.x) ** 2 + (sA.y - sB.y) ** 2,
          }))
          .filter((o) => o.sj !== si)
          .sort((a, b) => a.d2 - b.d2);

        const clippedRings: [number, number][][] = [];
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        let totalArea = 0;
        let bestArea = -1;
        let bestCenter: [number, number] = [sA.x, sA.y];

        for (let rIdx = 0; rIdx < countryRings.length; rIdx++) {
          let cur = countryRings[rIdx];
          // Quick check: if another seed is strictly closer to EVERY corner of ringBox than sA, skip!
          const [rb0, rb1, rb2, rb3] = ringBoxes[rIdx];
          let dominated = false;
          for (let k = 0; k < Math.min(8, others.length); k++) {
            const sB = others[k].sB;
            const nx = sB.x - sA.x;
            const ny = sB.y - sA.y;
            const mx = (sA.x + sB.x) * 0.5;
            const my = (sA.y + sB.y) * 0.5;
            if (
              (rb0 - mx) * nx + (rb1 - my) * ny > 1 &&
              (rb2 - mx) * nx + (rb1 - my) * ny > 1 &&
              (rb0 - mx) * nx + (rb3 - my) * ny > 1 &&
              (rb2 - mx) * nx + (rb3 - my) * ny > 1
            ) {
              dominated = true;
              break;
            }
          }
          if (dominated) continue;

          for (let k = 0; k < others.length; k++) {
            const sB = others[k].sB;
            cur = clipRingToHalfPlane(cur, sA.x, sA.y, sB.x, sB.y);
            if (cur.length < 3) break;
          }

          if (cur.length >= 3) {
            const { area, cx, cy } = ringAreaAndCentroid(cur);
            if (area >= 1.2) {
              clippedRings.push(cur);
              totalArea += area;
              if (area > bestArea) {
                bestArea = area;
                bestCenter = [cx, cy];
              }
              for (const [x, y] of cur) {
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
              }
            }
          }
        }

        if (clippedRings.length === 0) continue;

        const cityId = `${countryId}:${si}`;
        const ov = curatedOverrides.get(sA.name.toLocaleLowerCase('tr-TR'));
        const terrain = ov?.terrain ?? classifyTerrain(sA.lat, countryId, si);
        const resource = ov?.resource ?? pickResource(countryId, terrain, si);

        // Normalize population & economy cleanly across 81-city Türkiye / 91-city Russia / etc.
        const cityNorm = 1 / Math.pow(Math.max(1, projSeeds.length), 0.72);
        const areaFactor = Math.min(1.8, Math.max(0.55, Math.sqrt(totalArea) / 26));
        const capBoost = sA.isCap ? 1.75 : 1.0;

        const prov: ProvinceGeometry = {
          id: cityId,
          countryId,
          isoName,
          countryNameTr,
          nameTr: sA.name,
          isCountryCapital: sA.isCap,
          rings: clippedRings,
          center: bestCenter,
          bounds: [minX, minY, maxX, maxY],
          area: totalArea,
          neighbors: [],
          seaNeighbors: [],
          terrain,
          resource,
          // Temporary weight; normalized immediately below to match real country population!
          basePopulation: Math.max(1, Math.round(areaFactor * (sA.isCap ? 2.4 : 1.0) * 1000)),
          baseEconomy: Math.round((isMajorHub ? 880 : 440) * areaFactor * cityNorm * capBoost),
        };
        provinces.push(prov);
        byId[cityId] = prov;
        createdCityIds.push(cityId);
        if (sA.isCap) capitalCityByCountry[countryId] = cityId;
      }

      // Distribute authentic country population across its cities proportionally by weight
      if (createdCityIds.length > 0) {
        let weightSum = 0;
        for (const cid of createdCityIds) weightSum += byId[cid].basePopulation;
        for (const cid of createdCityIds) {
          const p = byId[cid];
          p.basePopulation = Math.max(
            25_000,
            Math.round((p.basePopulation / Math.max(1, weightSum)) * targetCountryPop),
          );
        }
      }
    }

    // Single-city country fallback
    if (createdCityIds.length === 0) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      let totalArea = 0;
      let bestArea = -1;
      let bestCenter: [number, number] = [MAP_W * 0.5, MAP_H * 0.5];

      for (const ring of countryRings) {
        for (const [x, y] of ring) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
        const { area, cx, cy } = ringAreaAndCentroid(ring);
        totalArea += area;
        if (area > bestArea) {
          bestArea = area;
          bestCenter = [cx, cy];
        }
      }

      const cityName = compactSeeds?.[0]?.[0] ?? COUNTRY_CITIES[countryId]?.[0]?.nameTr ?? countryNameTr;
      const terrain = classifyTerrain(avgLat, countryId, 0);
      const resource = pickResource(countryId, terrain, 0);
      const areaFactor = Math.min(2.0, Math.max(0.6, Math.sqrt(totalArea) / 42));

      const prov: ProvinceGeometry = {
        id: countryId,
        countryId,
        isoName,
        countryNameTr,
        nameTr: cityName,
        isCountryCapital: true,
        rings: countryRings,
        center: bestCenter,
        bounds: [minX, minY, maxX, maxY],
        area: totalArea,
        neighbors: [],
        seaNeighbors: [],
        terrain,
        resource,
        basePopulation: targetCountryPop,
        baseEconomy: Math.round((isMajorHub ? 780 : 380) * areaFactor),
      };
      provinces.push(prov);
      byId[countryId] = prov;
      createdCityIds.push(countryId);
      capitalCityByCountry[countryId] = countryId;
    }

    citiesByCountry[countryId] = createdCityIds;
    if (!capitalCityByCountry[countryId]) {
      capitalCityByCountry[countryId] = createdCityIds[0];
      byId[createdCityIds[0]].isCountryCapital = true;
    }
  });

  // === ULTRA-FAST O(V) SPATIAL-VERTEX ADJACENCY DETECTION ===
  // Uses Set-backed neighbor maps during build to eliminate O(N) Array.includes() overhead!
  const neighborSets = new Map<string, Set<string>>();
  const seaNeighborSets = new Map<string, Set<string>>();
  const linkFast = (a: ProvinceGeometry, b: ProvinceGeometry, isSea = false) => {
    if (a.id === b.id) return;
    let sa = neighborSets.get(a.id);
    if (!sa) {
      sa = new Set<string>();
      neighborSets.set(a.id, sa);
    }
    if (!sa.has(b.id)) {
      sa.add(b.id);
      a.neighbors.push(b.id);
    }
    let sb = neighborSets.get(b.id);
    if (!sb) {
      sb = new Set<string>();
      neighborSets.set(b.id, sb);
    }
    if (!sb.has(a.id)) {
      sb.add(a.id);
      b.neighbors.push(a.id);
    }
    if (isSea) {
      let ssa = seaNeighborSets.get(a.id);
      if (!ssa) {
        ssa = new Set<string>();
        seaNeighborSets.set(a.id, ssa);
      }
      if (!ssa.has(b.id)) {
        ssa.add(b.id);
        a.seaNeighbors.push(b.id);
      }
      let ssb = seaNeighborSets.get(b.id);
      if (!ssb) {
        ssb = new Set<string>();
        seaNeighborSets.set(b.id, ssb);
      }
      if (!ssb.has(a.id)) {
        ssb.add(a.id);
        b.seaNeighbors.push(a.id);
      }
    }
  };

  const vBuckets = new Map<number, ProvinceGeometry[]>();
  const registerVertex = (x: number, y: number, prov: ProvinceGeometry) => {
    const gx = Math.round(x * 0.3333333);
    const gy = Math.round(y * 0.3333333);
    const key = (gx << 12) ^ gy;
    let list = vBuckets.get(key);
    if (!list) {
      vBuckets.set(key, [prov]);
    } else if (list[list.length - 1] !== prov && !list.includes(prov)) {
      list.push(prov);
    }
  };

  for (let pi = 0; pi < provinces.length; pi++) {
    const p = provinces[pi];
    for (let ri = 0; ri < p.rings.length; ri++) {
      const ring = p.rings[ri];
      const len = ring.length;
      for (let i = 0; i < len; i++) {
        const [x0, y0] = ring[i];
        const [x1, y1] = ring[(i + 1) % len];
        registerVertex(x0, y0, p);
        if (Math.abs(x1 - x0) + Math.abs(y1 - y0) > 6) {
          registerVertex((x0 + x1) * 0.5, (y0 + y1) * 0.5, p);
        }
      }
    }
  }

  for (const list of vBuckets.values()) {
    const len = list.length;
    if (len < 2 || len > 10) continue;
    for (let i = 0; i < len; i++) {
      const pa = list[i];
      for (let j = i + 1; j < len; j++) {
        linkFast(pa, list[j], false);
      }
    }
  }

  // Sea lanes & island connectivity
  const validSeaLanes: [string, string][] = [];
  const seenSeaLane = new Set<string>();
  const recordSeaLane = (a: ProvinceGeometry, b: ProvinceGeometry) => {
    const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
    if (seenSeaLane.has(key)) return;
    seenSeaLane.add(key);
    validSeaLanes.push([a.id, b.id]);
    linkFast(a, b, true);
  };

  // Guarantee every multi-city country is a single connected component (O(1) head-pointer BFS)
  for (const cityIds of Object.values(citiesByCountry)) {
    if (cityIds.length <= 1) continue;
    const citySet = new Set(cityIds);
    const visited = new Set<string>();
    const components: string[][] = [];

    for (const cid of cityIds) {
      if (visited.has(cid)) continue;
      const comp: string[] = [];
      const queue = [cid];
      let head = 0;
      visited.add(cid);
      while (head < queue.length) {
        const cur = queue[head++];
        comp.push(cur);
        const nbrs = byId[cur].neighbors;
        for (let ni = 0; ni < nbrs.length; ni++) {
          const nid = nbrs[ni];
          if (citySet.has(nid) && !visited.has(nid)) {
            visited.add(nid);
            queue.push(nid);
          }
        }
      }
      components.push(comp);
    }

    while (components.length > 1) {
      const main = components[0];
      const other = components.pop()!;
      let bestPair: [ProvinceGeometry, ProvinceGeometry] | null = null;
      let bestDist = Infinity;
      for (const aId of main) {
        const pa = byId[aId];
        for (const bId of other) {
          const pb = byId[bId];
          const d = Math.hypot(pa.center[0] - pb.center[0], pa.center[1] - pb.center[1]);
          if (d < bestDist) {
            bestDist = d;
            bestPair = [pa, pb];
          }
        }
      }
      if (bestPair) recordSeaLane(bestPair[0], bestPair[1]);
      main.push(...other);
    }
  }

  // Ensure every TopoJSON land-bordering country pair has at least 1 city-to-city crossing
  for (const [cA, cB] of countryLandPairs) {
    const citiesA = citiesByCountry[cA];
    const citiesB = citiesByCountry[cB];
    if (!citiesA || !citiesB) continue;
    const setB = new Set(citiesB);
    const alreadyLinked = citiesA.some((aId) => byId[aId].neighbors.some((n) => setB.has(n)));
    if (alreadyLinked) continue;

    let bestA = byId[citiesA[0]];
    let bestB = byId[citiesB[0]];
    let bestDist = Infinity;
    for (const aId of citiesA) {
      const pa = byId[aId];
      for (const bId of citiesB) {
        const pb = byId[bId];
        const d = Math.hypot(pa.center[0] - pb.center[0], pa.center[1] - pb.center[1]);
        if (d < bestDist) {
          bestDist = d;
          bestA = pa;
          bestB = pb;
        }
      }
    }
    if (bestA && bestB) linkFast(bestA, bestB, false);
  }

  // Curated international sea lanes
  for (const [cA, cB] of SEA_LANE_PAIRS) {
    const citiesA = citiesByCountry[cA];
    const citiesB = citiesByCountry[cB];
    if (!citiesA || !citiesB) continue;
    let bestA = byId[citiesA[0]];
    let bestB = byId[citiesB[0]];
    let bestDist = Infinity;
    for (const aId of citiesA) {
      const pa = byId[aId];
      for (const bId of citiesB) {
        const pb = byId[bId];
        let dx = Math.abs(pa.center[0] - pb.center[0]);
        if (dx > MAP_W * 0.5) dx = MAP_W - dx;
        const d = Math.hypot(dx, pa.center[1] - pb.center[1]);
        if (d < bestDist) {
          bestDist = d;
          bestA = pa;
          bestB = pb;
        }
      }
    }
    if (bestA && bestB) recordSeaLane(bestA, bestB);
  }

  // Guarantee ZERO isolated islands
  for (const prov of provinces) {
    if (prov.neighbors.length > 0) continue;
    let nearest: ProvinceGeometry | null = null;
    let bestDist = Infinity;
    for (const other of provinces) {
      if (other.id === prov.id) continue;
      let dx = Math.abs(prov.center[0] - other.center[0]);
      if (dx > MAP_W * 0.5) dx = MAP_W - dx;
      const d = Math.hypot(dx, prov.center[1] - other.center[1]);
      if (d < bestDist) {
        bestDist = d;
        nearest = other;
      }
    }
    if (nearest) recordSeaLane(prov, nearest);
  }

  // AoH2-style Clickable Sea Zones (armies & AI can embark onto ocean zones and invade across continents!)
  const SEA_ZONES: { id: string; nameTr: string; lon: number; lat: number; rx: number; ry: number; coastCountries: string[]; seaLinks: string[] }[] = [
    { id: 'SEA_BLACK', nameTr: 'Karadeniz', lon: 34.5, lat: 43.3, rx: 42, ry: 20, coastCountries: ['792', '804', '643', '268', '100', '642'], seaLinks: ['SEA_AEGEAN'] },
    { id: 'SEA_AEGEAN', nameTr: 'Ege Denizi', lon: 25.0, lat: 38.4, rx: 22, ry: 22, coastCountries: ['792', '300'], seaLinks: ['SEA_BLACK', 'SEA_EAST_MED'] },
    { id: 'SEA_EAST_MED', nameTr: 'Doğu Akdeniz', lon: 27.5, lat: 33.8, rx: 56, ry: 22, coastCountries: ['792', '300', '818', '760', '422', '376', '196', '434'], seaLinks: ['SEA_AEGEAN', 'SEA_WEST_MED', 'SEA_RED_SEA'] },
    { id: 'SEA_WEST_MED', nameTr: 'Batı Akdeniz', lon: 7.5, lat: 39.2, rx: 66, ry: 26, coastCountries: ['380', '250', '724', '012', '788', '504', '434'], seaLinks: ['SEA_EAST_MED', 'SEA_MID_ATL'] },
    { id: 'SEA_BALTIC', nameTr: 'Baltık Denizi', lon: 19.5, lat: 57.5, rx: 32, ry: 28, coastCountries: ['752', '246', '616', '276', '208', '233', '428', '440', '643'], seaLinks: ['SEA_NORTH_SEA'] },
    { id: 'SEA_NORTH_SEA', nameTr: 'Kuzey Denizi', lon: 3.0, lat: 56.5, rx: 34, ry: 30, coastCountries: ['826', '578', '208', '276', '528', '056', '250'], seaLinks: ['SEA_BALTIC', 'SEA_NORTH_ATL'] },
    { id: 'SEA_NORTH_ATL', nameTr: 'Kuzey Atlantik', lon: -26.0, lat: 52.0, rx: 95, ry: 52, coastCountries: ['826', '372', '352', '304', '124', '840', '250', '724'], seaLinks: ['SEA_NORTH_SEA', 'SEA_MID_ATL'] },
    { id: 'SEA_MID_ATL', nameTr: 'Orta Atlantik', lon: -36.0, lat: 30.0, rx: 110, ry: 60, coastCountries: ['724', '620', '504', '840', '192', '076', '686'], seaLinks: ['SEA_NORTH_ATL', 'SEA_WEST_MED', 'SEA_CARIBBEAN', 'SEA_SOUTH_ATL'] },
    { id: 'SEA_CARIBBEAN', nameTr: 'Karayip Denizi', lon: -74.0, lat: 17.5, rx: 58, ry: 30, coastCountries: ['840', '484', '192', '170', '862'], seaLinks: ['SEA_MID_ATL', 'SEA_SOUTH_PAC'] },
    { id: 'SEA_SOUTH_ATL', nameTr: 'Güney Atlantik', lon: -14.0, lat: -18.0, rx: 105, ry: 70, coastCountries: ['076', '032', '710', '566', '686', '024'], seaLinks: ['SEA_MID_ATL', 'SEA_INDIAN'] },
    { id: 'SEA_RED_SEA', nameTr: 'Kızıldeniz', lon: 38.2, lat: 20.5, rx: 22, ry: 38, coastCountries: ['818', '682', '729', '887', '232'], seaLinks: ['SEA_EAST_MED', 'SEA_ARABIAN'] },
    { id: 'SEA_PERSIAN', nameTr: 'Basra Körfezi', lon: 51.8, lat: 26.8, rx: 28, ry: 18, coastCountries: ['364', '368', '682', '784', '634', '414', '512'], seaLinks: ['SEA_ARABIAN'] },
    { id: 'SEA_ARABIAN', nameTr: 'Umman Denizi', lon: 63.0, lat: 15.0, rx: 66, ry: 42, coastCountries: ['356', '586', '364', '512', '887', '706'], seaLinks: ['SEA_RED_SEA', 'SEA_PERSIAN', 'SEA_INDIAN'] },
    { id: 'SEA_INDIAN', nameTr: 'Hint Okyanusu', lon: 78.0, lat: -14.0, rx: 110, ry: 72, coastCountries: ['356', '144', '360', '036', '710', '450', '404'], seaLinks: ['SEA_ARABIAN', 'SEA_SOUTH_ATL', 'SEA_SOUTH_CHINA', 'SEA_SOUTH_PAC'] },
    { id: 'SEA_SOUTH_CHINA', nameTr: 'Güney Çin Denizi', lon: 114.0, lat: 13.5, rx: 46, ry: 42, coastCountries: ['156', '704', '608', '458', '360', '764', '158'], seaLinks: ['SEA_INDIAN', 'SEA_EAST_CHINA', 'SEA_SOUTH_PAC'] },
    { id: 'SEA_EAST_CHINA', nameTr: 'Doğu Çin & Japonya Denizi', lon: 131.0, lat: 34.5, rx: 48, ry: 36, coastCountries: ['156', '392', '410', '408', '643', '158'], seaLinks: ['SEA_SOUTH_CHINA', 'SEA_NORTH_PAC'] },
    { id: 'SEA_NORTH_PAC', nameTr: 'Kuzey Pasifik', lon: -162.0, lat: 36.0, rx: 110, ry: 60, coastCountries: ['840', '124', '643', '392'], seaLinks: ['SEA_EAST_CHINA', 'SEA_SOUTH_PAC'] },
    { id: 'SEA_SOUTH_PAC', nameTr: 'Güney Pasifik', lon: -130.0, lat: -18.0, rx: 115, ry: 70, coastCountries: ['036', '554', '604', '152', '484', '840'], seaLinks: ['SEA_NORTH_PAC', 'SEA_CARIBBEAN', 'SEA_INDIAN', 'SEA_SOUTH_CHINA'] },
  ];

  for (const sz of SEA_ZONES) {
    const [cx, cy] = projectLonLat(sz.lon, sz.lat);
    const ring: [number, number][] = [];
    const sides = 8;
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2 + Math.PI / 8;
      ring.push([cx + Math.cos(a) * sz.rx, cy + Math.sin(a) * sz.ry]);
    }
    ring.push(ring[0]);
    const seaProv: ProvinceGeometry = {
      id: sz.id,
      countryId: 'SEA',
      isoName: sz.nameTr,
      countryNameTr: 'Uluslararası Deniz',
      nameTr: sz.nameTr,
      isCountryCapital: false,
      rings: [ring],
      center: [cx, cy],
      bounds: [cx - sz.rx, cy - sz.ry, cx + sz.rx, cy + sz.ry],
      area: Math.PI * sz.rx * sz.ry,
      neighbors: [],
      seaNeighbors: [],
      terrain: 'plains',
      resource: 'grain',
      basePopulation: 0,
      baseEconomy: 0,
      isSea: true,
    };
    provinces.push(seaProv);
    byId[sz.id] = seaProv;
  }

  // Link Sea Zones to each other AND to their nearest coastal cities!
  for (const sz of SEA_ZONES) {
    const seaProv = byId[sz.id];
    if (!seaProv) continue;
    for (const linkedSea of sz.seaLinks) {
      const otherSea = byId[linkedSea];
      if (otherSea) linkFast(seaProv, otherSea, true);
    }
    for (const cId of sz.coastCountries) {
      const cids = citiesByCountry[cId];
      if (!cids || cids.length === 0) continue;
      // Pick up to 2 closest cities of that country to this sea zone
      const sorted = [...cids]
        .map((id) => byId[id])
        .filter((g): g is ProvinceGeometry => Boolean(g))
        .sort((a, b) => {
          let da = Math.abs(a.center[0] - seaProv.center[0]);
          if (da > MAP_W * 0.5) da = MAP_W - da;
          let db = Math.abs(b.center[0] - seaProv.center[0]);
          if (db > MAP_W * 0.5) db = MAP_W - db;
          return Math.hypot(da, a.center[1] - seaProv.center[1]) - Math.hypot(db, b.center[1] - seaProv.center[1]);
        })
        .slice(0, 2);
      for (const coastCity of sorted) {
        linkFast(seaProv, coastCity, true);
      }
    }
  }

  // GLOBAL CONNECTED COMPONENTS GUARANTEE:
  // Ensures ZERO disconnected island nations (Samoa, Fiji, Vanuatu, Comoros, Cabo Verde, Mauritius, etc.)!
  // Every single province on Earth is guaranteed 100% reachable for World Conquest!
  const visitedGlobal = new Set<string>();
  const globalComponents: ProvinceGeometry[][] = [];
  for (const prov of provinces) {
    if (visitedGlobal.has(prov.id)) continue;
    const comp: ProvinceGeometry[] = [];
    const q: ProvinceGeometry[] = [prov];
    visitedGlobal.add(prov.id);
    let qh = 0;
    while (qh < q.length) {
      const cur = q[qh++];
      comp.push(cur);
      for (const nid of cur.neighbors) {
        if (!visitedGlobal.has(nid) && byId[nid]) {
          visitedGlobal.add(nid);
          q.push(byId[nid]);
        }
      }
    }
    globalComponents.push(comp);
  }
  if (globalComponents.length > 1) {
    globalComponents.sort((a, b) => b.length - a.length);
    const mainComp = globalComponents[0];
    const mainSeaNodes = mainComp.filter((p) => p.isSea);
    const mainTargets = mainSeaNodes.length > 0 ? mainSeaNodes : mainComp;
    for (let ci = 1; ci < globalComponents.length; ci++) {
      const islandComp = globalComponents[ci];
      let bestA: ProvinceGeometry | null = null;
      let bestB: ProvinceGeometry | null = null;
      let bestDist = Infinity;
      for (const a of islandComp) {
        for (const b of mainTargets) {
          let dx = Math.abs(a.center[0] - b.center[0]);
          if (dx > MAP_W * 0.5) dx = MAP_W - dx;
          const d = Math.hypot(dx, a.center[1] - b.center[1]);
          if (d < bestDist) {
            bestDist = d;
            bestA = a;
            bestB = b;
          }
        }
      }
      if (bestA && bestB) {
        recordSeaLane(bestA, bestB);
      }
    }
  }

  // Build O(1) Spatial Hit-Test Grid (120 x 60 cells)
  const hitGrid: ProvinceGeometry[][] = Array.from({ length: GRID_COLS * GRID_ROWS }, () => []);
  for (const p of provinces) {
    const c0 = Math.max(0, Math.floor(p.bounds[0] / GRID_CELL));
    const r0 = Math.max(0, Math.floor(p.bounds[1] / GRID_CELL));
    const c1 = Math.min(GRID_COLS - 1, Math.floor(p.bounds[2] / GRID_CELL));
    const r1 = Math.min(GRID_ROWS - 1, Math.floor(p.bounds[3] / GRID_CELL));
    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * GRID_COLS;
      for (let c = c0; c <= c1; c++) {
        hitGrid[rowOffset + c].push(p);
      }
    }
  }

  cachedWorldMap = {
    provinces,
    byId,
    citiesByCountry,
    capitalCityByCountry,
    seaLanes: validSeaLanes,
    hitGrid,
  };
  return cachedWorldMap;
}

/** O(1) Spatial-grid accelerated point-in-polygon hit test on 4800x2400 world coordinates */
export function hitTestProvince(wx: number, wy: number): ProvinceGeometry | null {
  if (wx < 0 || wx >= MAP_W || wy < 0 || wy >= MAP_H) return null;
  const { hitGrid } = getWorldMap();
  const c = Math.floor(wx / GRID_CELL);
  const r = Math.floor(wy / GRID_CELL);
  const candidates = hitGrid[r * GRID_COLS + c];
  if (!candidates || candidates.length === 0) return null;

  for (let k = 0; k < candidates.length; k++) {
    const p = candidates[k];
    if (p.isSea) continue;
    const [minX, minY, maxX, maxY] = p.bounds;
    if (wx < minX || wx > maxX || wy < minY || wy > maxY) continue;
    for (const ring of p.rings) {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0];
        const yi = ring[i][1];
        const xj = ring[j][0];
        const yj = ring[j][1];
        const intersect = yi > wy !== yj > wy && wx < ((xj - xi) * (wy - yi)) / (yj - yi + 1e-9) + xi;
        if (intersect) inside = !inside;
      }
      if (inside) return p;
    }
  }
  return null;
}
