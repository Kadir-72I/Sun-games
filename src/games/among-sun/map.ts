import type { LockedDoor, RoomId, SabotageKind, TaskKind } from './types';

export const MAP_WIDTH = 2800;
export const MAP_HEIGHT = 1600;
export const ACTOR_RADIUS = 18;

export interface Point2D {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Chamfers {
  tl?: number;
  tr?: number;
  br?: number;
  bl?: number;
}

export interface WalkableShape {
  bounds: Rect;
  polygon?: Point2D[];
}

export interface WallSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RoomDef {
  id: RoomId;
  name: string;
  rect: Rect;
  chamfers: Chamfers;
  /** Clockwise convex polygon matching the chamfered Skeld room footprint */
  polygon: Point2D[];
  /** Guaranteed walkable interior anchor point for navigation & tests */
  center: Point2D;
  floorColor: string;
  accentColor: string;
}

export interface VentDef {
  id: string;
  roomId: RoomId;
  label?: string;
  x: number;
  y: number;
  links: string[];
}

export interface TaskStationDef {
  id: string;
  kind: TaskKind;
  title: string;
  roomId: RoomId;
  x: number;
  y: number;
  visual?: boolean;
}

export interface SabotagePanelDef {
  id: string;
  kind: SabotageKind;
  label: string;
  roomId: RoomId;
  x: number;
  y: number;
}

export interface CameraDef {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface DoorSlotDef {
  doorId: string;
  roomId: RoomId;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WaypointNode {
  id: string;
  x: number;
  y: number;
  roomId?: RoomId;
  neighbors: string[];
}

/** Builds a clockwise convex polygon from a bounding rect + 45-degree corner chamfers */
export function buildChamferedPolygon(r: Rect, c: Chamfers = {}): Point2D[] {
  const tl = c.tl ?? 0;
  const tr = c.tr ?? 0;
  const br = c.br ?? 0;
  const bl = c.bl ?? 0;
  const pts: Point2D[] = [];
  const push = (x: number, y: number) => {
    const prev = pts[pts.length - 1];
    if (!prev || prev.x !== x || prev.y !== y) pts.push({ x, y });
  };
  push(r.x + tl, r.y);
  push(r.x + r.w - tr, r.y);
  if (tr > 0) push(r.x + r.w, r.y + tr);
  push(r.x + r.w, r.y + r.h - br);
  if (br > 0) push(r.x + r.w - br, r.y + r.h);
  push(r.x + bl, r.y + r.h);
  if (bl > 0) push(r.x, r.y + r.h - bl);
  if (tl > 0) push(r.x, r.y + tl);
  return pts;
}

function makeRoom(
  id: RoomId,
  name: string,
  rect: Rect,
  chamfers: Chamfers,
  floorColor: string,
  accentColor: string,
  center?: Point2D,
): RoomDef {
  return {
    id,
    name,
    rect,
    chamfers,
    polygon: buildChamferedPolygon(rect, chamfers),
    center: center ?? {
      x: Math.round(rect.x + rect.w / 2),
      y: Math.round(rect.y + rect.h / 2),
    },
    floorColor,
    accentColor,
  };
}

/**
 * AUTHENTIC 14-ROOM THE SKELD LAYOUT (2800 x 1600)
 * With 45-degree chamfered octagonal/angled room footprints matching Reference Image 1!
 */
export const ROOMS: RoomDef[] = [
  makeRoom(
    'cafeteria',
    'Kafeterya',
    { x: 1120, y: 70, w: 580, h: 550 },
    { tl: 95, tr: 95, br: 95, bl: 95 },
    '#8EA0B2',
    '#34d399',
    { x: 1410, y: 215 },
  ),
  makeRoom(
    'weapons',
    'Silahlar',
    { x: 1930, y: 140, w: 300, h: 300 },
    { tr: 75, bl: 45 },
    '#606D7B',
    '#4ade80',
  ),
  makeRoom(
    'o2',
    'O₂',
    { x: 1760, y: 480, w: 250, h: 220 },
    { tl: 65 },
    '#8EA59A',
    '#34d399',
  ),
  makeRoom(
    'navigation',
    'Köprü',
    { x: 2430, y: 520, w: 280, h: 380 },
    { tr: 85, br: 85 },
    '#56657A',
    '#60a5fa',
  ),
  makeRoom(
    'shields',
    'Kalkanlar',
    { x: 1995, y: 1120, w: 300, h: 310 },
    { tl: 45, br: 80 },
    '#7A7466',
    '#fbbf24',
  ),
  makeRoom(
    'communications',
    'İletişim',
    { x: 1660, y: 1365, w: 290, h: 190 },
    { bl: 45 },
    '#4E5B6B',
    '#38bdf8',
  ),
  makeRoom(
    'storage',
    'Depo',
    { x: 1180, y: 960, w: 420, h: 540 },
    { tl: 65, bl: 80, br: 75 },
    '#877868',
    '#fb923c',
    { x: 1390, y: 1090 },
  ),
  makeRoom(
    'admin',
    'Yönetim',
    { x: 1640, y: 735, w: 300, h: 310 },
    { br: 40 },
    '#6E545E',
    '#4ade80',
    { x: 1790, y: 805 },
  ),
  makeRoom(
    'electrical',
    'Elektrik',
    { x: 845, y: 890, w: 290, h: 360 },
    { br: 45 },
    '#645654',
    '#facc15',
    { x: 925, y: 1165 },
  ),
  makeRoom(
    'lower_engine',
    'Alt Motor',
    { x: 320, y: 1120, w: 320, h: 300 },
    { bl: 70 },
    '#58626E',
    '#f59e0b',
    { x: 480, y: 1215 },
  ),
  makeRoom(
    'reactor',
    'Reaktör',
    { x: 90, y: 540, w: 280, h: 450 },
    { tl: 75, bl: 75 },
    '#4A535E',
    '#38bdf8',
    { x: 265, y: 765 },
  ),
  makeRoom(
    'security',
    'Güvenlik',
    { x: 590, y: 610, w: 215, h: 330 },
    { tl: 45, tr: 45 },
    '#54606E',
    '#38bdf8',
  ),
  makeRoom(
    'upper_engine',
    'Üst Motor',
    { x: 320, y: 130, w: 320, h: 300 },
    { tl: 70 },
    '#58626E',
    '#f59e0b',
    { x: 480, y: 315 },
  ),
  makeRoom(
    'medbay',
    'Revir',
    { x: 850, y: 440, w: 235, h: 350 },
    { bl: 55 },
    '#D8EEE7',
    '#2dd4bf',
  ),
];

export const ROOM_BY_ID: Record<RoomId, RoomDef> = Object.fromEntries(
  ROOMS.map((r) => [r.id, r]),
) as Record<RoomId, RoomDef>;

/** Connected 115px-wide Skeld corridors (overlapping slightly into rooms for airtight doorways) */
export const CORRIDORS: Rect[] = [
  // 0. West Vertical Spine: Upper Engine <-> Reactor / Security <-> Lower Engine
  { x: 410, y: 415, w: 115, h: 720 },
  // 1. Reactor Connector: Reactor <-> West Spine
  { x: 355, y: 715, w: 70, h: 115 },
  // 2. Security Connector: West Spine <-> Security
  { x: 510, y: 715, w: 95, h: 115 },
  // 3. Upper Left Hallway: Upper Engine <-> MedBay branch <-> Cafeteria
  { x: 625, y: 255, w: 510, h: 115 },
  // 4. MedBay Vertical Entry Branch: Upper Left Hallway -> MedBay (single top entry!)
  { x: 905, y: 355, w: 115, h: 100 },
  // 5. Lower Left Hallway: Lower Engine <-> Electrical branch <-> Storage
  { x: 625, y: 1270, w: 570, h: 115 },
  // 6. Electrical Vertical Entry Branch: Lower Left Hallway -> Electrical (single bottom entry!)
  { x: 895, y: 1235, w: 115, h: 50 },
  // 7. Center Vertical Hallway: Cafeteria <-> Admin branch <-> Storage
  { x: 1352, y: 605, w: 116, h: 370 },
  // 8. Admin Horizontal Branch: Center Vertical -> Admin (single left entry!)
  { x: 1455, y: 755, w: 200, h: 115 },
  // 9. Upper Right Hallway: Cafeteria <-> Weapons
  { x: 1685, y: 255, w: 260, h: 115 },
  // 10. East Vertical Spine: Weapons <-> O2 / Navigation <-> Shields
  { x: 2055, y: 425, w: 115, h: 710 },
  // 11. O2 Horizontal Branch: East Spine -> O2 (single right entry!)
  { x: 1995, y: 535, w: 75, h: 115 },
  // 12. Navigation Horizontal Hallway: East Spine -> Navigation
  { x: 2155, y: 635, w: 290, h: 115 },
  // 13. Lower Right Hallway: Storage <-> Communications branch <-> Shields
  { x: 1585, y: 1210, w: 425, h: 115 },
  // 14. Communications Vertical Entry Branch: Lower Right Hallway -> Communications (single top entry!)
  { x: 1755, y: 1310, w: 115, h: 70 },
];

/** Backwards-compatible walkable rects + full chamfered polygon walkable shapes */
export const WALKABLE_RECTS: Rect[] = [...ROOMS.map((r) => r.rect), ...CORRIDORS];

export const WALKABLE_SHAPES: WalkableShape[] = [
  ...ROOMS.map((r) => ({ bounds: r.rect, polygon: r.polygon })),
  ...CORRIDORS.map((c) => ({ bounds: c })),
];

/**
 * Solid interior obstacles:
 * - Cafeteria central Emergency Table & 4 round dining tables
 * - Reactor glowing core pillar
 * - Electrical iconic L-shaped blind partition wall
 * - Storage central cargo crate stack
 * - Upper & Lower Engine turbine housings
 * - Admin central holo-table
 */
export const SOLID_OBSTACLES: Rect[] = [
  { x: 1358, y: 293, w: 104, h: 104 }, // Cafeteria central emergency table
  { x: 1211, y: 171, w: 48, h: 48 }, // Cafeteria dining table TL
  { x: 1561, y: 171, w: 48, h: 48 }, // Cafeteria dining table TR
  { x: 1211, y: 471, w: 48, h: 48 }, // Cafeteria dining table BL
  { x: 1561, y: 471, w: 48, h: 48 }, // Cafeteria dining table BR
  { x: 122, y: 715, w: 68, h: 100 }, // Reactor central core pillar
  { x: 985, y: 1055, w: 150, h: 28 }, // Electrical interior blind divider wall
  { x: 1345, y: 1165, w: 92, h: 112 }, // Storage center stacked cargo
  { x: 430, y: 182, w: 120, h: 72 }, // Upper Engine turbine body
  { x: 430, y: 1296, w: 120, h: 72 }, // Lower Engine turbine body
  { x: 1738, y: 855, w: 108, h: 64 }, // Admin central holo-table
];

export const CAFETERIA_TABLE = { x: 1410, y: 345, interactRadius: 120 };
export const SECURITY_CONSOLE = { x: 698, y: 670, roomId: 'security' as RoomId };
export const ADMIN_CONSOLE = { x: 1792, y: 815, roomId: 'admin' as RoomId };

/** Visual task FX world anchors */
export const WEAPONS_LASER_POS: Point2D = { x: 2215, y: 245 };
export const STORAGE_CHUTE_POS: Point2D = { x: 1515, y: 1475 };
export const SHIELDS_GLOW_POS: Point2D = { x: 2265, y: 1385 };

/**
 * 4 AUTHENTIC SKELD VENT NETWORKS (14 VENTS TOTAL — 100% SYMMETRIC):
 * - Net 1 (Triangle): MedBay <-> Electrical <-> Security
 * - Net 2 (Triangle): Cafeteria <-> Admin <-> East Corridor
 * - Net 3 (Western Pairs): Upper Engine <-> Reactor Top, Lower Engine <-> Reactor Bot
 * - Net 4 (Eastern Pairs): Weapons <-> Navigation Top, Shields <-> Navigation Bot
 */
export const VENTS: VentDef[] = [
  // Network 1: MedBay <-> Electrical <-> Security
  { id: 'vent_medbay', roomId: 'medbay', label: 'Revir', x: 905, y: 715, links: ['vent_electrical', 'vent_security'] },
  { id: 'vent_electrical', roomId: 'electrical', label: 'Elektrik', x: 895, y: 955, links: ['vent_medbay', 'vent_security'] },
  { id: 'vent_security', roomId: 'security', label: 'Güvenlik', x: 645, y: 890, links: ['vent_medbay', 'vent_electrical'] },
  // Network 2: Cafeteria <-> Admin <-> East Corridor
  { id: 'vent_cafe', roomId: 'cafeteria', label: 'Kafeterya', x: 1645, y: 405, links: ['vent_admin', 'vent_east_hall'] },
  { id: 'vent_admin', roomId: 'admin', label: 'Yönetim', x: 1692, y: 990, links: ['vent_cafe', 'vent_east_hall'] },
  { id: 'vent_east_hall', roomId: 'o2', label: 'Doğu Koridoru', x: 2112, y: 805, links: ['vent_cafe', 'vent_admin'] },
  // Network 3A: Upper Engine <-> Reactor Top
  { id: 'vent_upper', roomId: 'upper_engine', label: 'Üst Motor', x: 595, y: 190, links: ['vent_reactor_top'] },
  { id: 'vent_reactor_top', roomId: 'reactor', label: 'Reaktör (Üst)', x: 315, y: 600, links: ['vent_upper'] },
  // Network 3B: Lower Engine <-> Reactor Bottom
  { id: 'vent_lower', roomId: 'lower_engine', label: 'Alt Motor', x: 595, y: 1360, links: ['vent_reactor_bot'] },
  { id: 'vent_reactor_bot', roomId: 'reactor', label: 'Reaktör (Alt)', x: 315, y: 930, links: ['vent_lower'] },
  // Network 4A: Weapons <-> Navigation Top
  { id: 'vent_weapons', roomId: 'weapons', label: 'Silahlar', x: 1985, y: 195, links: ['vent_nav_top'] },
  { id: 'vent_nav_top', roomId: 'navigation', label: 'Köprü (Üst)', x: 2515, y: 580, links: ['vent_weapons'] },
  // Network 4B: Shields <-> Navigation Bottom
  { id: 'vent_shields', roomId: 'shields', label: 'Kalkanlar', x: 2055, y: 1375, links: ['vent_nav_bot'] },
  { id: 'vent_nav_bot', roomId: 'navigation', label: 'Köprü (Alt)', x: 2515, y: 840, links: ['vent_shields'] },
];

export const VENT_BY_ID: Record<string, VentDef> = Object.fromEntries(VENTS.map((v) => [v.id, v]));

/** All 12 authentic Skeld task kinds distributed cleanly across the 14 rooms */
export const TASK_STATIONS: TaskStationDef[] = [
  // Fix Wiring (6 authentic rooms)
  { id: 'task_wiring_elec', kind: 'fix_wiring', title: 'Kabloları Bağla (Elektrik)', roomId: 'electrical', x: 1032, y: 955 },
  { id: 'task_wiring_storage', kind: 'fix_wiring', title: 'Kabloları Bağla (Depo)', roomId: 'storage', x: 1245, y: 1065 },
  { id: 'task_wiring_admin', kind: 'fix_wiring', title: 'Kabloları Bağla (Yönetim)', roomId: 'admin', x: 1695, y: 785 },
  { id: 'task_wiring_cafe', kind: 'fix_wiring', title: 'Kabloları Bağla (Kafeterya)', roomId: 'cafeteria', x: 1270, y: 115 },
  { id: 'task_wiring_sec', kind: 'fix_wiring', title: 'Kabloları Bağla (Güvenlik)', roomId: 'security', x: 645, y: 710 },
  { id: 'task_wiring_nav', kind: 'fix_wiring', title: 'Kabloları Bağla (Köprü)', roomId: 'navigation', x: 2480, y: 630 },
  // Common & Core Room Tasks
  { id: 'task_card_admin', kind: 'swipe_card', title: 'Kart Okut (Yönetim)', roomId: 'admin', x: 1885, y: 885 },
  { id: 'task_reactor_start', kind: 'start_reactor', title: 'Reaktörü Başlat', roomId: 'reactor', x: 315, y: 765 },
  { id: 'task_asteroids', kind: 'clear_asteroids', title: 'Asteroidleri Temizle (Silahlar)', roomId: 'weapons', x: 2110, y: 235, visual: true },
  // Download / Upload Data (rooms -> Admin)
  { id: 'task_download_cafe', kind: 'download_data', title: 'Veri İndir (Kafeterya)', roomId: 'cafeteria', x: 1550, y: 115 },
  { id: 'task_download_weapons', kind: 'download_data', title: 'Veri İndir (Silahlar)', roomId: 'weapons', x: 2020, y: 385 },
  { id: 'task_download_nav', kind: 'download_data', title: 'Veri İndir (Köprü)', roomId: 'navigation', x: 2615, y: 765 },
  { id: 'task_download_elec', kind: 'download_data', title: 'Veri İndir (Elektrik)', roomId: 'electrical', x: 1088, y: 1015 },
  { id: 'task_download_comms', kind: 'download_data', title: 'Veri İndir (İletişim)', roomId: 'communications', x: 1735, y: 1455 },
  { id: 'task_upload_admin', kind: 'download_data', title: 'Veri Yükle (Yönetim)', roomId: 'admin', x: 1885, y: 785 },
  // Visual & Mechanical Tasks
  { id: 'task_medbay_scan', kind: 'medbay_scan', title: 'Revir Taraması (Görsel)', roomId: 'medbay', x: 1015, y: 710, visual: true },
  { id: 'task_chute_storage', kind: 'empty_chute', title: 'Çöpü Boşalt (Depo)', roomId: 'storage', x: 1515, y: 1410, visual: true },
  { id: 'task_chute_cafe', kind: 'empty_chute', title: 'Atık Kapağı (Kafeterya)', roomId: 'cafeteria', x: 1652, y: 235 },
  { id: 'task_chute_o2', kind: 'empty_chute', title: 'O₂ Filtresini Boşalt', roomId: 'o2', x: 1830, y: 645 },
  { id: 'task_shields', kind: 'prime_shields', title: 'Kalkanları Hazırla (Kalkanlar)', roomId: 'shields', x: 2185, y: 1340, visual: true },
  { id: 'task_manifolds_reactor', kind: 'unlock_manifolds', title: 'Manifoldları Aç (Reaktör)', roomId: 'reactor', x: 205, y: 650 },
  { id: 'task_distributor_elec', kind: 'calibrate_distributor', title: 'Distribütörü Kalibre Et (Elektrik)', roomId: 'electrical', x: 1088, y: 955 },
  { id: 'task_steering_nav', kind: 'stabilize_steering', title: 'Rotayı Dengele (Köprü)', roomId: 'navigation', x: 2635, y: 695 },
  { id: 'task_align_upper', kind: 'align_engine_output', title: 'Üst Motoru Hizala', roomId: 'upper_engine', x: 385, y: 305 },
  { id: 'task_align_lower', kind: 'align_engine_output', title: 'Alt Motoru Hizala', roomId: 'lower_engine', x: 385, y: 1245 },
];

/** 4 Authentic Sabotage Systems (6 repair panels across Electrical, Reactor, O2, Admin, Communications) */
export const SABOTAGE_PANELS: SabotagePanelDef[] = [
  { id: 'panel_lights', kind: 'lights', label: 'Işık Sigorta Kutusu (Elektrik)', roomId: 'electrical', x: 965, y: 955 },
  { id: 'panel_reactor_top', kind: 'reactor', label: 'Üst Reaktör El Tarayıcı', roomId: 'reactor', x: 245, y: 590 },
  { id: 'panel_reactor_bot', kind: 'reactor', label: 'Alt Reaktör El Tarayıcı', roomId: 'reactor', x: 245, y: 935 },
  { id: 'panel_o2_main', kind: 'o2', label: 'O₂ Filtre Paneli (O₂)', roomId: 'o2', x: 1945, y: 545 },
  { id: 'panel_o2_admin', kind: 'o2', label: 'O₂ Yedek Paneli (Yönetim)', roomId: 'admin', x: 1765, y: 985 },
  { id: 'panel_comms', kind: 'comms', label: 'İletişim Radyo Konsolu (İletişim)', roomId: 'communications', x: 1885, y: 1465 },
];

/** 4 Authentic Skeld Corridor CCTV Cameras */
export const SECURITY_CAMERAS: CameraDef[] = [
  { id: 'cam_west', label: 'BATI KORİDORU', x: 468, y: 772 },
  { id: 'cam_north', label: 'ÜST KORİDOR', x: 962, y: 312 },
  { id: 'cam_center', label: 'MERKEZ KORİDOR', x: 1410, y: 812 },
  { id: 'cam_east', label: 'DOĞU KORİDORU', x: 2112, y: 692 },
];

/** 7 Lockable Rooms (13 Blast Door Slots matching authentic Skeld doors!) */
export const DOOR_SLOTS: DoorSlotDef[] = [
  // Cafeteria (3 doors)
  { doorId: 'door_cafe_west', roomId: 'cafeteria', x: 1112, y: 255, w: 16, h: 115 },
  { doorId: 'door_cafe_east', roomId: 'cafeteria', x: 1692, y: 255, w: 16, h: 115 },
  { doorId: 'door_cafe_south', roomId: 'cafeteria', x: 1352, y: 612, w: 116, h: 16 },
  // Storage (3 doors)
  { doorId: 'door_storage_north', roomId: 'storage', x: 1352, y: 952, w: 116, h: 16 },
  { doorId: 'door_storage_west', roomId: 'storage', x: 1172, y: 1270, w: 16, h: 115 },
  { doorId: 'door_storage_east', roomId: 'storage', x: 1592, y: 1210, w: 16, h: 115 },
  // Upper Engine (2 doors)
  { doorId: 'door_upper_south', roomId: 'upper_engine', x: 410, y: 422, w: 115, h: 16 },
  { doorId: 'door_upper_east', roomId: 'upper_engine', x: 632, y: 255, w: 16, h: 115 },
  // Lower Engine (2 doors)
  { doorId: 'door_lower_north', roomId: 'lower_engine', x: 410, y: 1112, w: 115, h: 16 },
  { doorId: 'door_lower_east', roomId: 'lower_engine', x: 632, y: 1270, w: 16, h: 115 },
  // Single-door lockable rooms
  { doorId: 'door_medbay', roomId: 'medbay', x: 905, y: 432, w: 115, h: 16 },
  { doorId: 'door_security', roomId: 'security', x: 582, y: 715, w: 16, h: 115 },
  { doorId: 'door_electrical', roomId: 'electrical', x: 895, y: 1242, w: 115, h: 16 },
];

export const LOCKABLE_ROOMS: RoomId[] = [
  'cafeteria',
  'medbay',
  'security',
  'electrical',
  'storage',
  'upper_engine',
  'lower_engine',
];

/**
 * Exact 2D raycast shadow walls aligned with all 14 chamfered Skeld room boundaries,
 * corridor outer partitions, AND Electrical's iconic interior blind baffle wall!
 */
export const SHADOW_WALLS: WallSegment[] = [
  // === 1. CAFETERIA (octagon: 1120..1700, 70..620, chamfer 95) ===
  { x1: 1215, y1: 70, x2: 1605, y2: 70 }, // Top
  { x1: 1605, y1: 70, x2: 1700, y2: 165 }, // TR chamfer
  { x1: 1700, y1: 165, x2: 1700, y2: 255 }, // Right upper (door 255..370)
  { x1: 1700, y1: 370, x2: 1700, y2: 525 }, // Right lower
  { x1: 1700, y1: 525, x2: 1605, y2: 620 }, // BR chamfer
  { x1: 1605, y1: 620, x2: 1468, y2: 620 }, // Bottom right (door 1352..1468)
  { x1: 1352, y1: 620, x2: 1215, y2: 620 }, // Bottom left
  { x1: 1215, y1: 620, x2: 1120, y2: 525 }, // BL chamfer
  { x1: 1120, y1: 525, x2: 1120, y2: 370 }, // Left lower (door 255..370)
  { x1: 1120, y1: 255, x2: 1120, y2: 165 }, // Left upper
  { x1: 1120, y1: 165, x2: 1215, y2: 70 }, // TL chamfer

  // === 2. WEAPONS (1930..2230, 140..440, tr:75, bl:45) ===
  { x1: 1930, y1: 140, x2: 2155, y2: 140 },
  { x1: 2155, y1: 140, x2: 2230, y2: 215 }, // TR chamfer
  { x1: 2230, y1: 215, x2: 2230, y2: 440 },
  { x1: 2230, y1: 440, x2: 2170, y2: 440 }, // Bottom right (door 2055..2170)
  { x1: 2055, y1: 440, x2: 1975, y2: 440 },
  { x1: 1975, y1: 440, x2: 1930, y2: 395 }, // BL chamfer
  { x1: 1930, y1: 395, x2: 1930, y2: 370 }, // Left lower (door 255..370)
  { x1: 1930, y1: 255, x2: 1930, y2: 140 },

  // === 3. O2 (1760..2010, 480..700, tl:65; right door 535..650) ===
  { x1: 1825, y1: 480, x2: 2010, y2: 480 },
  { x1: 2010, y1: 480, x2: 2010, y2: 535 },
  { x1: 2010, y1: 650, x2: 2010, y2: 700 },
  { x1: 2010, y1: 700, x2: 1760, y2: 700 },
  { x1: 1760, y1: 700, x2: 1760, y2: 545 },
  { x1: 1760, y1: 545, x2: 1825, y2: 480 }, // TL chamfer

  // === 4. NAVIGATION (2430..2710, 520..900, tr:85, br:85; left door 635..750) ===
  { x1: 2430, y1: 520, x2: 2625, y2: 520 },
  { x1: 2625, y1: 520, x2: 2710, y2: 605 },
  { x1: 2710, y1: 605, x2: 2710, y2: 815 },
  { x1: 2710, y1: 815, x2: 2625, y2: 900 },
  { x1: 2625, y1: 900, x2: 2430, y2: 900 },
  { x1: 2430, y1: 900, x2: 2430, y2: 750 },
  { x1: 2430, y1: 635, x2: 2430, y2: 520 },

  // === 5. SHIELDS (1995..2295, 1120..1430, tl:45, br:80; top door 2055..2170, left door 1210..1325) ===
  { x1: 2040, y1: 1120, x2: 2055, y2: 1120 },
  { x1: 2170, y1: 1120, x2: 2295, y2: 1120 },
  { x1: 2295, y1: 1120, x2: 2295, y2: 1350 },
  { x1: 2295, y1: 1350, x2: 2215, y2: 1430 },
  { x1: 2215, y1: 1430, x2: 1995, y2: 1430 },
  { x1: 1995, y1: 1430, x2: 1995, y2: 1325 },
  { x1: 1995, y1: 1210, x2: 1995, y2: 1165 },
  { x1: 1995, y1: 1165, x2: 2040, y2: 1120 },

  // === 6. COMMUNICATIONS (1660..1950, 1365..1555, bl:45; top door 1755..1870) ===
  { x1: 1660, y1: 1365, x2: 1755, y2: 1365 },
  { x1: 1870, y1: 1365, x2: 1950, y2: 1365 },
  { x1: 1950, y1: 1365, x2: 1950, y2: 1555 },
  { x1: 1950, y1: 1555, x2: 1705, y2: 1555 },
  { x1: 1705, y1: 1555, x2: 1660, y2: 1510 },
  { x1: 1660, y1: 1510, x2: 1660, y2: 1365 },

  // === 7. STORAGE (1180..1600, 960..1500, tl:65, bl:80, br:75; top 1352..1468, left 1270..1385, right 1210..1325) ===
  { x1: 1245, y1: 960, x2: 1352, y2: 960 },
  { x1: 1468, y1: 960, x2: 1600, y2: 960 },
  { x1: 1600, y1: 960, x2: 1600, y2: 1210 },
  { x1: 1600, y1: 1325, x2: 1600, y2: 1425 },
  { x1: 1600, y1: 1425, x2: 1525, y2: 1500 },
  { x1: 1525, y1: 1500, x2: 1260, y2: 1500 },
  { x1: 1260, y1: 1500, x2: 1180, y2: 1420 },
  { x1: 1180, y1: 1420, x2: 1180, y2: 1385 },
  { x1: 1180, y1: 1270, x2: 1180, y2: 1025 },
  { x1: 1180, y1: 1025, x2: 1245, y2: 960 },

  // === 8. ADMIN (1640..1940, 735..1045, br:40; left door 755..870) ===
  { x1: 1640, y1: 735, x2: 1940, y2: 735 },
  { x1: 1940, y1: 735, x2: 1940, y2: 1005 },
  { x1: 1940, y1: 1005, x2: 1900, y2: 1045 },
  { x1: 1900, y1: 1045, x2: 1640, y2: 1045 },
  { x1: 1640, y1: 1045, x2: 1640, y2: 870 },
  { x1: 1640, y1: 755, x2: 1640, y2: 735 },

  // === 9. ELECTRICAL (845..1135, 890..1250, br:45; bottom door 895..1010 + ICONIC BLIND BAFFLE WALL!) ===
  { x1: 845, y1: 890, x2: 1135, y2: 890 },
  { x1: 1135, y1: 890, x2: 1135, y2: 1205 },
  { x1: 1135, y1: 1205, x2: 1090, y2: 1250 },
  { x1: 1090, y1: 1250, x2: 1010, y2: 1250 },
  { x1: 895, y1: 1250, x2: 845, y2: 1250 },
  { x1: 845, y1: 1250, x2: 845, y2: 890 },
  // Iconic Electrical interior blind partition wall (blocks sight into upper-right back alcove!)
  { x1: 985, y1: 1068, x2: 1135, y2: 1068 },

  // === 10. LOWER ENGINE (320..640, 1120..1420, bl:70; top door 410..525, right door 1270..1385) ===
  { x1: 320, y1: 1120, x2: 410, y2: 1120 },
  { x1: 525, y1: 1120, x2: 640, y2: 1120 },
  { x1: 640, y1: 1120, x2: 640, y2: 1270 },
  { x1: 640, y1: 1385, x2: 640, y2: 1420 },
  { x1: 640, y1: 1420, x2: 390, y2: 1420 },
  { x1: 390, y1: 1420, x2: 320, y2: 1350 },
  { x1: 320, y1: 1350, x2: 320, y2: 1120 },

  // === 11. REACTOR (90..370, 540..990, tl:75, bl:75; right door 715..830) ===
  { x1: 165, y1: 540, x2: 370, y2: 540 },
  { x1: 370, y1: 540, x2: 370, y2: 715 },
  { x1: 370, y1: 830, x2: 370, y2: 990 },
  { x1: 370, y1: 990, x2: 165, y2: 990 },
  { x1: 165, y1: 990, x2: 90, y2: 915 },
  { x1: 90, y1: 915, x2: 90, y2: 615 },
  { x1: 90, y1: 615, x2: 165, y2: 540 },

  // === 12. SECURITY (590..805, 610..940, tl:45, tr:45; left door 715..830) ===
  { x1: 635, y1: 610, x2: 760, y2: 610 },
  { x1: 760, y1: 610, x2: 805, y2: 655 },
  { x1: 805, y1: 655, x2: 805, y2: 940 },
  { x1: 805, y1: 940, x2: 590, y2: 940 },
  { x1: 590, y1: 940, x2: 590, y2: 830 },
  { x1: 590, y1: 715, x2: 590, y2: 655 },
  { x1: 590, y1: 655, x2: 635, y2: 610 },

  // === 13. UPPER ENGINE (320..640, 130..430, tl:70; bottom door 410..525, right door 255..370) ===
  { x1: 390, y1: 130, x2: 640, y2: 130 },
  { x1: 640, y1: 130, x2: 640, y2: 255 },
  { x1: 640, y1: 370, x2: 640, y2: 430 },
  { x1: 640, y1: 430, x2: 525, y2: 430 },
  { x1: 410, y1: 430, x2: 320, y2: 430 },
  { x1: 320, y1: 430, x2: 320, y2: 200 },
  { x1: 320, y1: 200, x2: 390, y2: 130 },

  // === 14. MEDBAY (850..1085, 440..790, bl:55; top door 905..1020) ===
  { x1: 850, y1: 440, x2: 905, y2: 440 },
  { x1: 1020, y1: 440, x2: 1085, y2: 440 },
  { x1: 1085, y1: 440, x2: 1085, y2: 790 },
  { x1: 1085, y1: 790, x2: 905, y2: 790 },
  { x1: 905, y1: 790, x2: 850, y2: 735 },
  { x1: 850, y1: 735, x2: 850, y2: 440 },

  // === CORRIDOR OUTER WALLS (prevent sight bleeding across hull voids) ===
  // West spine walls
  { x1: 410, y1: 430, x2: 410, y2: 715 },
  { x1: 410, y1: 830, x2: 410, y2: 1120 },
  { x1: 525, y1: 430, x2: 525, y2: 715 },
  { x1: 525, y1: 830, x2: 525, y2: 1120 },
  // Upper Left Hallway walls
  { x1: 640, y1: 255, x2: 1120, y2: 255 },
  { x1: 640, y1: 370, x2: 905, y2: 370 },
  { x1: 1020, y1: 370, x2: 1120, y2: 370 },
  { x1: 905, y1: 370, x2: 905, y2: 440 },
  { x1: 1020, y1: 370, x2: 1020, y2: 440 },
  // Lower Left Hallway walls
  { x1: 640, y1: 1270, x2: 895, y2: 1270 },
  { x1: 1010, y1: 1270, x2: 1180, y2: 1270 },
  { x1: 640, y1: 1385, x2: 1180, y2: 1385 },
  // Center Vertical & Admin branch walls
  { x1: 1352, y1: 620, x2: 1352, y2: 960 },
  { x1: 1468, y1: 620, x2: 1468, y2: 755 },
  { x1: 1468, y1: 870, x2: 1468, y2: 960 },
  { x1: 1468, y1: 755, x2: 1640, y2: 755 },
  { x1: 1468, y1: 870, x2: 1640, y2: 870 },
  // Upper Right Hallway walls
  { x1: 1700, y1: 255, x2: 1930, y2: 255 },
  { x1: 1700, y1: 370, x2: 1930, y2: 370 },
  // East Vertical Spine & Nav/O2 branch walls
  { x1: 2055, y1: 440, x2: 2055, y2: 535 },
  { x1: 2055, y1: 650, x2: 2055, y2: 1120 },
  { x1: 2170, y1: 440, x2: 2170, y2: 635 },
  { x1: 2170, y1: 750, x2: 2170, y2: 1120 },
  { x1: 2170, y1: 635, x2: 2430, y2: 635 },
  { x1: 2170, y1: 750, x2: 2430, y2: 750 },
  // Lower Right Hallway & Comms branch walls
  { x1: 1600, y1: 1210, x2: 1995, y2: 1210 },
  { x1: 1600, y1: 1325, x2: 1755, y2: 1325 },
  { x1: 1870, y1: 1325, x2: 1995, y2: 1325 },
  { x1: 1755, y1: 1325, x2: 1755, y2: 1365 },
  { x1: 1870, y1: 1325, x2: 1870, y2: 1365 },
];

/**
 * 36-Node Connected Waypoint Graph covering all 14 Skeld rooms, corridor junctions,
 * Electrical's blind L-corner alcove, Storage wrap-around paths, and Admin table loop!
 */
export const WAYPOINTS: WaypointNode[] = [
  // Reactor & West Spine
  { id: 'wp_reactor_mid', x: 265, y: 772, roomId: 'reactor', neighbors: ['wp_reactor_top', 'wp_reactor_bot', 'wp_west_mid'] },
  { id: 'wp_reactor_top', x: 265, y: 605, roomId: 'reactor', neighbors: ['wp_reactor_mid'] },
  { id: 'wp_reactor_bot', x: 265, y: 925, roomId: 'reactor', neighbors: ['wp_reactor_mid'] },
  { id: 'wp_west_mid', x: 468, y: 772, neighbors: ['wp_reactor_mid', 'wp_security_in', 'wp_upper_s', 'wp_lower_n'] },
  { id: 'wp_security_in', x: 695, y: 772, roomId: 'security', neighbors: ['wp_west_mid', 'wp_security_n'] },
  { id: 'wp_security_n', x: 695, y: 685, roomId: 'security', neighbors: ['wp_security_in'] },

  // Upper Engine & Upper Left Corridor & MedBay
  { id: 'wp_upper_s', x: 468, y: 312, roomId: 'upper_engine', neighbors: ['wp_west_mid', 'wp_upper_e'] },
  { id: 'wp_upper_e', x: 605, y: 312, roomId: 'upper_engine', neighbors: ['wp_upper_s', 'wp_hall_ul'] },
  { id: 'wp_hall_ul', x: 962, y: 312, neighbors: ['wp_upper_e', 'wp_medbay_door', 'wp_cafe_w'] },
  { id: 'wp_medbay_door', x: 962, y: 485, roomId: 'medbay', neighbors: ['wp_hall_ul', 'wp_medbay_mid'] },
  { id: 'wp_medbay_mid', x: 968, y: 680, roomId: 'medbay', neighbors: ['wp_medbay_door'] },

  // Cafeteria (4-way perimeter around Emergency Table!)
  { id: 'wp_cafe_w', x: 1175, y: 312, roomId: 'cafeteria', neighbors: ['wp_hall_ul', 'wp_cafe_n', 'wp_cafe_s'] },
  { id: 'wp_cafe_n', x: 1410, y: 215, roomId: 'cafeteria', neighbors: ['wp_cafe_w', 'wp_cafe_e'] },
  { id: 'wp_cafe_e', x: 1645, y: 312, roomId: 'cafeteria', neighbors: ['wp_cafe_n', 'wp_cafe_s', 'wp_weapons_w'] },
  { id: 'wp_cafe_s', x: 1410, y: 545, roomId: 'cafeteria', neighbors: ['wp_cafe_w', 'wp_cafe_e', 'wp_center_mid'] },

  // Center Corridor & Admin (wrap-around Admin table!)
  { id: 'wp_center_mid', x: 1410, y: 812, neighbors: ['wp_cafe_s', 'wp_admin_entry', 'wp_storage_n'] },
  { id: 'wp_admin_entry', x: 1690, y: 812, roomId: 'admin', neighbors: ['wp_center_mid', 'wp_admin_top', 'wp_admin_bot'] },
  { id: 'wp_admin_top', x: 1855, y: 805, roomId: 'admin', neighbors: ['wp_admin_entry', 'wp_admin_right'] },
  { id: 'wp_admin_right', x: 1885, y: 905, roomId: 'admin', neighbors: ['wp_admin_top', 'wp_admin_bot'] },
  { id: 'wp_admin_bot', x: 1765, y: 980, roomId: 'admin', neighbors: ['wp_admin_entry', 'wp_admin_right'] },

  // Storage (clean loop around center cargo stack!)
  { id: 'wp_storage_n', x: 1410, y: 1065, roomId: 'storage', neighbors: ['wp_center_mid', 'wp_storage_w', 'wp_storage_e'] },
  { id: 'wp_storage_w', x: 1265, y: 1328, roomId: 'storage', neighbors: ['wp_storage_n', 'wp_storage_s', 'wp_hall_ll'] },
  { id: 'wp_storage_e', x: 1525, y: 1268, roomId: 'storage', neighbors: ['wp_storage_n', 'wp_storage_s', 'wp_hall_lr'] },
  { id: 'wp_storage_s', x: 1410, y: 1385, roomId: 'storage', neighbors: ['wp_storage_w', 'wp_storage_e'] },

  // Lower Left Corridor, Electrical (including L-shaped back alcove!) & Lower Engine
  { id: 'wp_hall_ll', x: 952, y: 1328, neighbors: ['wp_storage_w', 'wp_elec_entry', 'wp_lower_e'] },
  { id: 'wp_elec_entry', x: 935, y: 1170, roomId: 'electrical', neighbors: ['wp_hall_ll', 'wp_elec_bend'] },
  { id: 'wp_elec_bend', x: 915, y: 1030, roomId: 'electrical', neighbors: ['wp_elec_entry', 'wp_elec_back'] },
  { id: 'wp_elec_back', x: 1045, y: 970, roomId: 'electrical', neighbors: ['wp_elec_bend'] },
  { id: 'wp_lower_e', x: 605, y: 1328, roomId: 'lower_engine', neighbors: ['wp_hall_ll', 'wp_lower_n'] },
  { id: 'wp_lower_n', x: 468, y: 1215, roomId: 'lower_engine', neighbors: ['wp_lower_e', 'wp_west_mid'] },

  // Weapons, East Spine, O2, Navigation
  { id: 'wp_weapons_w', x: 2050, y: 312, roomId: 'weapons', neighbors: ['wp_cafe_e', 'wp_east_top'] },
  { id: 'wp_east_top', x: 2112, y: 475, neighbors: ['wp_weapons_w', 'wp_east_o2'] },
  { id: 'wp_east_o2', x: 2112, y: 592, neighbors: ['wp_east_top', 'wp_o2_in', 'wp_east_nav'] },
  { id: 'wp_o2_in', x: 1905, y: 592, roomId: 'o2', neighbors: ['wp_east_o2'] },
  { id: 'wp_east_nav', x: 2112, y: 692, neighbors: ['wp_east_o2', 'wp_nav_in', 'wp_shields_top'] },
  { id: 'wp_nav_in', x: 2560, y: 692, roomId: 'navigation', neighbors: ['wp_east_nav'] },

  // Shields, Lower Right Corridor & Communications
  { id: 'wp_shields_top', x: 2112, y: 1268, roomId: 'shields', neighbors: ['wp_east_nav', 'wp_hall_lr'] },
  { id: 'wp_hall_lr', x: 1812, y: 1268, neighbors: ['wp_storage_e', 'wp_comms_in', 'wp_shields_top'] },
  { id: 'wp_comms_in', x: 1812, y: 1455, roomId: 'communications', neighbors: ['wp_hall_lr'] },
];

export const WAYPOINT_BY_ID: Record<string, WaypointNode> = Object.fromEntries(
  WAYPOINTS.map((w) => [w.id, w]),
);

function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/** Exact point-in-polygon check (works for all chamfered Skeld convex polygons) */
export function pointInPolygon(x: number, y: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    // Also treat points resting exactly on polygon edges as inside
    const onEdge =
      Math.abs((yj - yi) * (x - xi) - (xj - xi) * (y - yi)) < 1e-6 &&
      x >= Math.min(xi, xj) - 1e-6 &&
      x <= Math.max(xi, xj) + 1e-6 &&
      y >= Math.min(yi, yj) - 1e-6 &&
      y <= Math.max(yi, yj) + 1e-6;
    if (onEdge) return true;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInWalkableShape(x: number, y: number, shape: WalkableShape): boolean {
  if (!pointInRect(x, y, shape.bounds)) return false;
  if (!shape.polygon) return true;
  return pointInPolygon(x, y, shape.polygon);
}

function circleHitsRect(x: number, y: number, radius: number, r: Rect): boolean {
  const cx = Math.max(r.x, Math.min(x, r.x + r.w));
  const cy = Math.max(r.y, Math.min(y, r.y + r.h));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy < radius * radius;
}

/** Check if a circle at (x, y) is safely inside chamfered spaceship floor and clear of obstacles & locked doors */
export function isPositionWalkable(
  x: number,
  y: number,
  radius: number,
  lockedDoors: LockedDoor[] = [],
): boolean {
  const offsets = [
    [0, 0],
    [radius, 0],
    [-radius, 0],
    [0, radius],
    [0, -radius],
    [radius * 0.72, radius * 0.72],
    [-radius * 0.72, radius * 0.72],
    [radius * 0.72, -radius * 0.72],
    [-radius * 0.72, -radius * 0.72],
  ];

  for (const [ox, oy] of offsets) {
    const px = x + ox;
    const py = y + oy;
    let insideAny = false;
    for (let i = 0; i < WALKABLE_SHAPES.length; i++) {
      if (pointInWalkableShape(px, py, WALKABLE_SHAPES[i])) {
        insideAny = true;
        break;
      }
    }
    if (!insideAny) return false;
  }

  for (const obs of SOLID_OBSTACLES) {
    if (circleHitsRect(x, y, radius, obs)) return false;
  }
  for (const door of lockedDoors) {
    if (circleHitsRect(x, y, radius, door)) return false;
  }
  return true;
}

export function getRoomAt(x: number, y: number): RoomDef | null {
  for (const r of ROOMS) {
    if (pointInRect(x, y, r.rect) && pointInPolygon(x, y, r.polygon)) {
      return r;
    }
  }
  return null;
}

export function getRoomNameAt(x: number, y: number): string {
  return getRoomAt(x, y)?.name ?? 'Koridor';
}

export function getCafeteriaSpawnPositions(count: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const r = 108;
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (Math.PI * 2 * i) / Math.max(1, count);
    out.push({
      x: Math.round(CAFETERIA_TABLE.x + Math.cos(angle) * r),
      y: Math.round(CAFETERIA_TABLE.y + Math.sin(angle) * r),
    });
  }
  return out;
}

export function findNearestWaypoint(x: number, y: number): WaypointNode {
  let best = WAYPOINTS[0];
  let bestD = Infinity;
  for (const wp of WAYPOINTS) {
    const d = Math.hypot(wp.x - x, wp.y - y);
    if (d < bestD) {
      bestD = d;
      best = wp;
    }
  }
  return best;
}

/** BFS shortest path along spaceship waypoints for smooth AI navigation */
export function findWaypointPath(fromX: number, fromY: number, toX: number, toY: number): WaypointNode[] {
  const start = findNearestWaypoint(fromX, fromY);
  const goal = findNearestWaypoint(toX, toY);
  if (start.id === goal.id) return [goal];

  const queue: string[] = [start.id];
  const prev = new Map<string, string | null>([[start.id, null]]);

  while (queue.length > 0) {
    const curId = queue.shift()!;
    if (curId === goal.id) break;
    const node = WAYPOINT_BY_ID[curId];
    if (!node) continue;
    for (const nextId of node.neighbors) {
      if (!prev.has(nextId)) {
        prev.set(nextId, curId);
        queue.push(nextId);
      }
    }
  }

  if (!prev.has(goal.id)) return [goal];
  const path: WaypointNode[] = [];
  let walk: string | null = goal.id;
  while (walk) {
    const node = WAYPOINT_BY_ID[walk];
    if (node) path.unshift(node);
    walk = prev.get(walk) ?? null;
  }
  return path;
}
