import type { LockedDoor, RoomId, SabotageKind, TaskKind } from './types';

export const MAP_WIDTH = 2400;
export const MAP_HEIGHT = 1400;
export const ACTOR_RADIUS = 18;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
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
  floorColor: string;
  accentColor: string;
}

export interface VentDef {
  id: string;
  roomId: RoomId;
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

export const ROOMS: RoomDef[] = [
  { id: 'reactor', name: 'Reaktör', rect: { x: 80, y: 490, w: 280, h: 420 }, floorColor: '#4A535E', accentColor: '#38bdf8' },
  { id: 'upper_engine', name: 'Üst Motor', rect: { x: 340, y: 120, w: 320, h: 280 }, floorColor: '#58626E', accentColor: '#f59e0b' },
  { id: 'lower_engine', name: 'Alt Motor', rect: { x: 340, y: 1000, w: 320, h: 280 }, floorColor: '#58626E', accentColor: '#f59e0b' },
  { id: 'security', name: 'Güvenlik', rect: { x: 470, y: 530, w: 240, h: 340 }, floorColor: '#54606E', accentColor: '#38bdf8' },
  { id: 'medbay', name: 'Revir', rect: { x: 760, y: 150, w: 280, h: 310 }, floorColor: '#D8EEE7', accentColor: '#2dd4bf' },
  { id: 'electrical', name: 'Elektrik', rect: { x: 760, y: 940, w: 280, h: 300 }, floorColor: '#645654', accentColor: '#facc15' },
  { id: 'cafeteria', name: 'Kafeterya', rect: { x: 1080, y: 120, w: 500, h: 440 }, floorColor: '#8EA0B2', accentColor: '#34d399' },
  { id: 'storage', name: 'Depo', rect: { x: 1120, y: 860, w: 420, h: 420 }, floorColor: '#877868', accentColor: '#fb923c' },
  { id: 'admin', name: 'Yönetim', rect: { x: 1580, y: 580, w: 300, h: 280 }, floorColor: '#54606E', accentColor: '#4ade80' },
  { id: 'weapons_o2', name: 'Silah & O₂', rect: { x: 1700, y: 140, w: 360, h: 320 }, floorColor: '#637382', accentColor: '#a78bfa' },
  { id: 'navigation', name: 'Köprü', rect: { x: 2040, y: 500, w: 280, h: 400 }, floorColor: '#5C6D80', accentColor: '#60a5fa' },
];

export const ROOM_BY_ID: Record<RoomId, RoomDef> = Object.fromEntries(
  ROOMS.map((r) => [r.id, r]),
) as Record<RoomId, RoomDef>;

export const CORRIDORS: Rect[] = [
  // Left vertical spine connecting Upper Engine <-> Reactor/Security <-> Lower Engine
  { x: 355, y: 380, w: 105, h: 640 },
  // Reactor <-> Left Spine
  { x: 340, y: 635, w: 60, h: 130 },
  // Security <-> Left Spine
  { x: 440, y: 640, w: 50, h: 120 },
  // Upper Hallway: Upper Engine <-> MedBay <-> Cafeteria
  { x: 640, y: 245, w: 460, h: 100 },
  // Lower Hallway: Lower Engine <-> Electrical <-> Storage
  { x: 640, y: 1045, w: 500, h: 100 },
  // Center Vertical: Cafeteria <-> Storage
  { x: 1275, y: 540, w: 110, h: 340 },
  // Admin Hallway: Center Vertical <-> Admin
  { x: 1370, y: 665, w: 230, h: 105 },
  // Upper Right Hallway: Cafeteria <-> Weapons & O2
  { x: 1560, y: 245, w: 160, h: 100 },
  // Right Vertical Spine: Weapons & O2 <-> Navigation <-> Lower Right
  { x: 1915, y: 440, w: 105, h: 705 },
  // Navigation <-> Right Spine
  { x: 1995, y: 640, w: 65, h: 120 },
  // Lower Right Hallway: Storage <-> Right Spine
  { x: 1520, y: 1045, w: 495, h: 100 },
];

export const WALKABLE_RECTS: Rect[] = [...ROOMS.map((r) => r.rect), ...CORRIDORS];

/** Solid interior obstacles (Cafeteria round table, Reactor core pillar) */
export const SOLID_OBSTACLES: Rect[] = [
  { x: 1278, y: 288, w: 104, h: 104 }, // Cafeteria meeting table
  { x: 118, y: 655, w: 68, h: 90 }, // Reactor glowing core
];

export const CAFETERIA_TABLE = { x: 1330, y: 340, interactRadius: 112 };
export const SECURITY_CONSOLE = { x: 590, y: 575, roomId: 'security' as RoomId };
export const ADMIN_CONSOLE = { x: 1730, y: 645, roomId: 'admin' as RoomId };

export const VENTS: VentDef[] = [
  // Network A: MedBay <-> Security <-> Electrical
  { id: 'vent_medbay', roomId: 'medbay', x: 810, y: 405, links: ['vent_security', 'vent_electrical'] },
  { id: 'vent_security', roomId: 'security', x: 655, y: 815, links: ['vent_medbay', 'vent_electrical'] },
  { id: 'vent_electrical', roomId: 'electrical', x: 815, y: 985, links: ['vent_medbay', 'vent_security'] },
  // Network B: Reactor <-> Upper Engine <-> Lower Engine
  { id: 'vent_reactor', roomId: 'reactor', x: 240, y: 540, links: ['vent_upper', 'vent_lower'] },
  { id: 'vent_upper', roomId: 'upper_engine', x: 605, y: 175, links: ['vent_reactor', 'vent_lower'] },
  { id: 'vent_lower', roomId: 'lower_engine', x: 605, y: 1225, links: ['vent_reactor', 'vent_upper'] },
  // Network C: Cafeteria <-> Admin <-> Navigation
  { id: 'vent_cafe', roomId: 'cafeteria', x: 1525, y: 495, links: ['vent_admin', 'vent_nav'] },
  { id: 'vent_admin', roomId: 'admin', x: 1825, y: 810, links: ['vent_cafe', 'vent_nav'] },
  { id: 'vent_nav', roomId: 'navigation', x: 2255, y: 560, links: ['vent_cafe', 'vent_admin'] },
];

export const VENT_BY_ID: Record<string, VentDef> = Object.fromEntries(VENTS.map((v) => [v.id, v]));

export const TASK_STATIONS: TaskStationDef[] = [
  { id: 'task_wiring_elec', kind: 'fix_wiring', title: 'Kabloları Bağla (Elektrik)', roomId: 'electrical', x: 965, y: 985 },
  { id: 'task_wiring_cafe', kind: 'fix_wiring', title: 'Kabloları Bağla (Kafeterya)', roomId: 'cafeteria', x: 1140, y: 168 },
  { id: 'task_wiring_storage', kind: 'fix_wiring', title: 'Kabloları Bağla (Depo)', roomId: 'storage', x: 1195, y: 925 },
  { id: 'task_card_admin', kind: 'swipe_card', title: 'Kart Okut (Yönetim)', roomId: 'admin', x: 1810, y: 635 },
  { id: 'task_reactor_start', kind: 'start_reactor', title: 'Reaktörü Başlat', roomId: 'reactor', x: 295, y: 840 },
  { id: 'task_asteroids', kind: 'clear_asteroids', title: 'Asteroidleri Temizle', roomId: 'weapons_o2', x: 1955, y: 205, visual: true },
  { id: 'task_download_nav', kind: 'download_data', title: 'Veri İndir (Köprü)', roomId: 'navigation', x: 2245, y: 720 },
  { id: 'task_download_upper', kind: 'download_data', title: 'Motor Verisi İndir', roomId: 'upper_engine', x: 420, y: 175 },
  { id: 'task_download_sec', kind: 'download_data', title: 'Kamera Verisi İndir (Güvenlik)', roomId: 'security', x: 530, y: 815 },
  { id: 'task_medbay_scan', kind: 'medbay_scan', title: 'Revir Taraması (Görsel)', roomId: 'medbay', x: 955, y: 385, visual: true },
  { id: 'task_chute_storage', kind: 'empty_chute', title: 'Çöpü Boşalt (Depo)', roomId: 'storage', x: 1475, y: 1215, visual: true },
  { id: 'task_chute_cafe', kind: 'empty_chute', title: 'Atık Kapağı (Kafeterya)', roomId: 'cafeteria', x: 1515, y: 175 },
  { id: 'task_shields', kind: 'prime_shields', title: 'Kalkanları Hazırla (Alt Motor)', roomId: 'lower_engine', x: 430, y: 1225, visual: true },
  { id: 'task_shields_nav', kind: 'prime_shields', title: 'Ön Kalkan Kalibrasyonu (Köprü)', roomId: 'navigation', x: 2240, y: 835 },
  { id: 'task_manifolds_reactor', kind: 'unlock_manifolds', title: 'Manifoldları Aç (Reaktör)', roomId: 'reactor', x: 175, y: 580 },
  { id: 'task_distributor_elec', kind: 'calibrate_distributor', title: 'Distribütörü Kalibre Et', roomId: 'electrical', x: 995, y: 1185 },
  { id: 'task_steering_nav', kind: 'stabilize_steering', title: 'Rotayı Dengele (Köprü)', roomId: 'navigation', x: 2260, y: 695 },
  { id: 'task_align_upper', kind: 'align_engine_output', title: 'Üst Motoru Hizala', roomId: 'upper_engine', x: 395, y: 265 },
  { id: 'task_align_lower', kind: 'align_engine_output', title: 'Alt Motoru Hizala', roomId: 'lower_engine', x: 395, y: 1135 },
];

export const SABOTAGE_PANELS: SabotagePanelDef[] = [
  { id: 'panel_lights', kind: 'lights', label: 'Işık Sigorta Kutusu', roomId: 'electrical', x: 890, y: 985 },
  { id: 'panel_reactor_top', kind: 'reactor', label: 'Üst Reaktör El Tarayıcı', roomId: 'reactor', x: 225, y: 530 },
  { id: 'panel_reactor_bot', kind: 'reactor', label: 'Alt Reaktör El Tarayıcı', roomId: 'reactor', x: 225, y: 865 },
  { id: 'panel_o2_weapons', kind: 'o2', label: 'O₂ Filtre Paneli (Silah)', roomId: 'weapons_o2', x: 1775, y: 395 },
  { id: 'panel_o2_admin', kind: 'o2', label: 'O₂ Yedek Paneli (Yönetim)', roomId: 'admin', x: 1640, y: 805 },
  { id: 'panel_comms', kind: 'comms', label: 'İletişim Radyo Konsolu (Yönetim)', roomId: 'admin', x: 1825, y: 745 },
];

export const SECURITY_CAMERAS: CameraDef[] = [
  { id: 'cam_west', label: 'KAM-1: Batı Koridoru', x: 408, y: 700 },
  { id: 'cam_north', label: 'KAM-2: Revir Koridoru', x: 900, y: 295 },
  { id: 'cam_center', label: 'KAM-3: Yönetim Kavşağı', x: 1330, y: 715 },
  { id: 'cam_east', label: 'KAM-4: Köprü Koridoru', x: 1968, y: 700 },
];

export const DOOR_SLOTS: DoorSlotDef[] = [
  { doorId: 'door_cafe_south', roomId: 'cafeteria', x: 1275, y: 552, w: 110, h: 16 },
  { doorId: 'door_cafe_west', roomId: 'cafeteria', x: 1072, y: 245, w: 16, h: 100 },
  { doorId: 'door_medbay', roomId: 'medbay', x: 752, y: 245, w: 16, h: 100 },
  { doorId: 'door_security', roomId: 'security', x: 462, y: 640, w: 16, h: 120 },
  { doorId: 'door_electrical', roomId: 'electrical', x: 752, y: 1045, w: 16, h: 100 },
  { doorId: 'door_storage', roomId: 'storage', x: 1275, y: 852, w: 110, h: 16 },
  { doorId: 'door_upper', roomId: 'upper_engine', x: 355, y: 392, w: 105, h: 16 },
  { doorId: 'door_lower', roomId: 'lower_engine', x: 355, y: 992, w: 105, h: 16 },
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
 * Shadow-casting wall segments outlining room partitions (leaving corridor doorways open).
 * Used by visibility.ts to cast authentic Among Us-style raycast line-of-sight shadows.
 */
export const SHADOW_WALLS: WallSegment[] = [
  // Reactor partitions (right wall split around y 635..765)
  { x1: 360, y1: 490, x2: 360, y2: 635 },
  { x1: 360, y1: 765, x2: 360, y2: 910 },
  // Security partitions (left wall split around y 640..760, right wall solid)
  { x1: 470, y1: 530, x2: 470, y2: 640 },
  { x1: 470, y1: 760, x2: 470, y2: 870 },
  { x1: 470, y1: 530, x2: 710, y2: 530 },
  { x1: 470, y1: 870, x2: 710, y2: 870 },
  { x1: 710, y1: 530, x2: 710, y2: 870 },
  // Upper Engine partitions (bottom split at 355..460, right split at 245..345)
  { x1: 460, y1: 400, x2: 660, y2: 400 },
  { x1: 660, y1: 120, x2: 660, y2: 245 },
  { x1: 660, y1: 345, x2: 660, y2: 400 },
  // Lower Engine partitions
  { x1: 460, y1: 1000, x2: 660, y2: 1000 },
  { x1: 660, y1: 1000, x2: 660, y2: 1045 },
  { x1: 660, y1: 1145, x2: 660, y2: 1280 },
  // MedBay walls (left/right split around y 245..345, solid bottom)
  { x1: 760, y1: 150, x2: 760, y2: 245 },
  { x1: 760, y1: 345, x2: 760, y2: 460 },
  { x1: 1040, y1: 150, x2: 1040, y2: 245 },
  { x1: 1040, y1: 345, x2: 1040, y2: 460 },
  { x1: 760, y1: 460, x2: 1040, y2: 460 },
  // Electrical walls
  { x1: 760, y1: 940, x2: 1040, y2: 940 },
  { x1: 760, y1: 940, x2: 760, y2: 1045 },
  { x1: 760, y1: 1145, x2: 760, y2: 1240 },
  { x1: 1040, y1: 940, x2: 1040, y2: 1045 },
  { x1: 1040, y1: 1145, x2: 1040, y2: 1240 },
  // Cafeteria walls (left/right split at 245..345, bottom split at 1275..1385)
  { x1: 1080, y1: 120, x2: 1080, y2: 245 },
  { x1: 1080, y1: 345, x2: 1080, y2: 560 },
  { x1: 1580, y1: 120, x2: 1580, y2: 245 },
  { x1: 1580, y1: 345, x2: 1580, y2: 560 },
  { x1: 1080, y1: 560, x2: 1275, y2: 560 },
  { x1: 1385, y1: 560, x2: 1580, y2: 560 },
  // Storage walls
  { x1: 1120, y1: 860, x2: 1275, y2: 860 },
  { x1: 1385, y1: 860, x2: 1540, y2: 860 },
  { x1: 1120, y1: 860, x2: 1120, y2: 1045 },
  { x1: 1120, y1: 1145, x2: 1120, y2: 1280 },
  { x1: 1540, y1: 860, x2: 1540, y2: 1045 },
  { x1: 1540, y1: 1145, x2: 1540, y2: 1280 },
  // Admin walls (left split around y 665..770)
  { x1: 1580, y1: 580, x2: 1580, y2: 665 },
  { x1: 1580, y1: 770, x2: 1580, y2: 860 },
  { x1: 1580, y1: 580, x2: 1880, y2: 580 },
  { x1: 1580, y1: 860, x2: 1880, y2: 860 },
  { x1: 1880, y1: 580, x2: 1880, y2: 860 },
  // Weapons & O2 walls
  { x1: 1700, y1: 140, x2: 1700, y2: 245 },
  { x1: 1700, y1: 345, x2: 1700, y2: 460 },
  { x1: 1700, y1: 460, x2: 1915, y2: 460 },
  // Navigation walls (left split around y 640..760)
  { x1: 2040, y1: 500, x2: 2040, y2: 640 },
  { x1: 2040, y1: 760, x2: 2040, y2: 900 },
];

/** Connected waypoint graph so AI bots smoothly traverse corridors without snagging */
export const WAYPOINTS: WaypointNode[] = [
  { id: 'wp_reactor', x: 250, y: 700, roomId: 'reactor', neighbors: ['wp_spine_mid'] },
  { id: 'wp_spine_mid', x: 408, y: 700, neighbors: ['wp_reactor', 'wp_security', 'wp_upper', 'wp_lower'] },
  { id: 'wp_security', x: 585, y: 700, roomId: 'security', neighbors: ['wp_spine_mid'] },
  { id: 'wp_upper', x: 408, y: 295, roomId: 'upper_engine', neighbors: ['wp_spine_mid', 'wp_upper_east'] },
  { id: 'wp_upper_east', x: 600, y: 295, roomId: 'upper_engine', neighbors: ['wp_upper', 'wp_medbay'] },
  { id: 'wp_medbay', x: 900, y: 295, roomId: 'medbay', neighbors: ['wp_upper_east', 'wp_cafe_west'] },
  { id: 'wp_cafe_west', x: 1140, y: 295, roomId: 'cafeteria', neighbors: ['wp_medbay', 'wp_cafe_south', 'wp_cafe_north'] },
  { id: 'wp_cafe_north', x: 1330, y: 215, roomId: 'cafeteria', neighbors: ['wp_cafe_west', 'wp_cafe_east'] },
  { id: 'wp_cafe_east', x: 1515, y: 295, roomId: 'cafeteria', neighbors: ['wp_cafe_north', 'wp_cafe_south', 'wp_weapons'] },
  { id: 'wp_cafe_south', x: 1330, y: 485, roomId: 'cafeteria', neighbors: ['wp_cafe_west', 'wp_cafe_east', 'wp_center'] },
  { id: 'wp_center', x: 1330, y: 715, neighbors: ['wp_cafe_south', 'wp_admin', 'wp_storage_n'] },
  { id: 'wp_admin', x: 1715, y: 715, roomId: 'admin', neighbors: ['wp_center'] },
  { id: 'wp_storage_n', x: 1330, y: 940, roomId: 'storage', neighbors: ['wp_center', 'wp_storage_s'] },
  { id: 'wp_storage_s', x: 1330, y: 1095, roomId: 'storage', neighbors: ['wp_storage_n', 'wp_electrical', 'wp_right_bot'] },
  { id: 'wp_electrical', x: 900, y: 1095, roomId: 'electrical', neighbors: ['wp_storage_s', 'wp_lower_east'] },
  { id: 'wp_lower_east', x: 600, y: 1095, roomId: 'lower_engine', neighbors: ['wp_electrical', 'wp_lower'] },
  { id: 'wp_lower', x: 408, y: 1095, roomId: 'lower_engine', neighbors: ['wp_lower_east', 'wp_spine_mid'] },
  { id: 'wp_weapons', x: 1860, y: 295, roomId: 'weapons_o2', neighbors: ['wp_cafe_east', 'wp_right_top'] },
  { id: 'wp_right_top', x: 1968, y: 420, roomId: 'weapons_o2', neighbors: ['wp_weapons', 'wp_right_mid'] },
  { id: 'wp_right_mid', x: 1968, y: 700, neighbors: ['wp_right_top', 'wp_nav', 'wp_right_bot'] },
  { id: 'wp_nav', x: 2170, y: 700, roomId: 'navigation', neighbors: ['wp_right_mid'] },
  { id: 'wp_right_bot', x: 1968, y: 1095, neighbors: ['wp_right_mid', 'wp_storage_s'] },
];

export const WAYPOINT_BY_ID: Record<string, WaypointNode> = Object.fromEntries(
  WAYPOINTS.map((w) => [w.id, w]),
);

function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function circleHitsRect(x: number, y: number, radius: number, r: Rect): boolean {
  const cx = Math.max(r.x, Math.min(x, r.x + r.w));
  const cy = Math.max(r.y, Math.min(y, r.y + r.h));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy < radius * radius;
}

/** Check if a circle at (x, y) is safely inside walkable spaceship floor and clear of obstacles & locked doors */
export function isPositionWalkable(
  x: number,
  y: number,
  radius: number,
  lockedDoors: LockedDoor[] = [],
): boolean {
  // Sample center + 8 perimeter points: every point must fall inside at least one walkable room/corridor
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
    for (let i = 0; i < WALKABLE_RECTS.length; i++) {
      if (pointInRect(px, py, WALKABLE_RECTS[i])) {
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
    if (pointInRect(x, y, r.rect)) return r;
  }
  return null;
}

export function getRoomNameAt(x: number, y: number): string {
  return getRoomAt(x, y)?.name ?? 'Koridor';
}

export function getCafeteriaSpawnPositions(count: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const r = 112;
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
