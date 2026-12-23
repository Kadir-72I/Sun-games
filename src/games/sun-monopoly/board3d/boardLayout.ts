import * as THREE from 'three';

export const CORNER_SIZE = 1.72;
export const TILE_WIDTH = 1.08;
export const TILE_DEPTH = 1.72;
export const INNER_SPAN = TILE_WIDTH * 9; // 9.72
export const BOARD_SPAN = INNER_SPAN + CORNER_SIZE * 2; // 13.16
export const HALF_INNER = INNER_SPAN / 2; // 4.86
export const HALF_BOARD = BOARD_SPAN / 2; // 6.58
export const FRAME_OUTER = BOARD_SPAN + 1.48; // 14.64
export const BOARD_TOP_Y = 0.44;

export type TileSide = 'bottom' | 'left' | 'top' | 'right' | 'corner';

export interface TileTransform {
  index: number;
  side: TileSide;
  x: number;
  z: number;
  width: number;
  depth: number;
  /** Y rotation so local -Z points INWARD toward board center */
  rotY: number;
  /** Direction token faces when walking clockwise around this tile */
  walkYaw: number;
}

export function getTileTransform(index: number): TileTransform {
  const edgeCenter = HALF_INNER + CORNER_SIZE / 2; // 5.72

  if (index === 0) {
    return {
      index,
      side: 'corner',
      x: edgeCenter,
      z: edgeCenter,
      width: CORNER_SIZE,
      depth: CORNER_SIZE,
      rotY: 0,
      walkYaw: -Math.PI / 2, // heading -X
    };
  }
  if (index > 0 && index < 10) {
    return {
      index,
      side: 'bottom',
      x: HALF_INNER - (index - 0.5) * TILE_WIDTH,
      z: edgeCenter,
      width: TILE_WIDTH,
      depth: TILE_DEPTH,
      rotY: 0,
      walkYaw: -Math.PI / 2, // moving left (-X)
    };
  }
  if (index === 10) {
    return {
      index,
      side: 'corner',
      x: -edgeCenter,
      z: edgeCenter,
      width: CORNER_SIZE,
      depth: CORNER_SIZE,
      rotY: -Math.PI / 2,
      walkYaw: Math.PI, // heading -Z
    };
  }
  if (index > 10 && index < 20) {
    return {
      index,
      side: 'left',
      x: -edgeCenter,
      z: HALF_INNER - (index - 10 - 0.5) * TILE_WIDTH,
      width: TILE_WIDTH,
      depth: TILE_DEPTH,
      rotY: -Math.PI / 2,
      walkYaw: Math.PI, // moving north (-Z)
    };
  }
  if (index === 20) {
    return {
      index,
      side: 'corner',
      x: -edgeCenter,
      z: -edgeCenter,
      width: CORNER_SIZE,
      depth: CORNER_SIZE,
      rotY: Math.PI,
      walkYaw: Math.PI / 2, // heading +X
    };
  }
  if (index > 20 && index < 30) {
    return {
      index,
      side: 'top',
      x: -HALF_INNER + (index - 20 - 0.5) * TILE_WIDTH,
      z: -edgeCenter,
      width: TILE_WIDTH,
      depth: TILE_DEPTH,
      rotY: Math.PI,
      walkYaw: Math.PI / 2, // moving right (+X)
    };
  }
  if (index === 30) {
    return {
      index,
      side: 'corner',
      x: edgeCenter,
      z: -edgeCenter,
      width: CORNER_SIZE,
      depth: CORNER_SIZE,
      rotY: Math.PI / 2,
      walkYaw: 0, // heading +Z
    };
  }
  return {
    index,
    side: 'right',
    x: edgeCenter,
    z: -HALF_INNER + (index - 30 - 0.5) * TILE_WIDTH,
    width: TILE_WIDTH,
    depth: TILE_DEPTH,
    rotY: Math.PI / 2,
    walkYaw: 0, // moving south (+Z)
  };
}

/** Convert local (lx, lz) offset on a tile into world (x, z) */
export function tileLocalToWorld(t: TileTransform, lx: number, lz: number): THREE.Vector3 {
  const c = Math.cos(t.rotY);
  const s = Math.sin(t.rotY);
  const wx = t.x + lx * c + lz * s;
  const wz = t.z - lx * s + lz * c;
  return new THREE.Vector3(wx, BOARD_TOP_Y, wz);
}

const MULTI_SLOT_OFFSETS: [number, number][] = [
  [0, 0.22],
  [-0.25, 0.10],
  [0.25, 0.10],
  [-0.25, 0.45],
  [0.25, 0.45],
  [0, -0.05],
];

/** World resting position for a player token on a tile, respecting Jail cell vs Visiting walkway */
export function getTokenSlotPosition(
  tileIndex: number,
  slotIndex: number,
  totalOnTile: number,
  inJail: boolean,
): THREE.Vector3 {
  const t = getTileTransform(tileIndex);

  // Tile 10: Jail cell occupies inner corner; visiting tokens stand on outer edge
  if (tileIndex === 10) {
    if (inJail) {
      const cellOffsets: [number, number][] = [
        [0.14, -0.14],
        [-0.08, -0.14],
        [0.14, 0.08],
        [-0.08, 0.08],
      ];
      const [ox, oz] = cellOffsets[slotIndex % cellOffsets.length];
      return new THREE.Vector3(t.x + ox, BOARD_TOP_Y + 0.05, t.z + oz);
    }
    const visitOffsets: [number, number][] = [
      [-0.58, 0.58],
      [-0.18, 0.62],
      [-0.62, 0.18],
      [0.22, 0.62],
      [-0.62, -0.22],
      [0.52, 0.62],
    ];
    const [ox, oz] = visitOffsets[slotIndex % visitOffsets.length];
    return new THREE.Vector3(t.x + ox, BOARD_TOP_Y, t.z + oz);
  }

  if (t.side === 'corner') {
    const cornerOffsets: [number, number][] = [
      [0, 0.22],
      [-0.36, 0.28],
      [0.36, 0.28],
      [-0.34, -0.26],
      [0.34, -0.26],
      [0, 0.52],
    ];
    const [lx, lz] =
      totalOnTile <= 1 ? [0, 0.16] : cornerOffsets[slotIndex % cornerOffsets.length];
    return tileLocalToWorld(t, lx, lz);
  }

  if (totalOnTile <= 1) {
    return tileLocalToWorld(t, 0, 0.24);
  }
  const [lx, lz] = MULTI_SLOT_OFFSETS[(slotIndex + 1) % MULTI_SLOT_OFFSETS.length];
  return tileLocalToWorld(t, lx, lz);
}

/** World position and Y-rotation for house (slot 0..3) or hotel (isHotel=true) on a property tile */
export function getBuildingSlotTransform(
  tileIndex: number,
  slotIndex: number,
  totalHouses: number,
  isHotel: boolean,
): { position: THREE.Vector3; rotY: number } {
  const t = getTileTransform(tileIndex);
  if (isHotel) {
    return {
      position: tileLocalToWorld(t, 0, -0.66),
      rotY: t.rotY,
    };
  }
  const spread = 0.245;
  const startX = -((totalHouses - 1) * spread) / 2;
  const lx = startX + slotIndex * spread;
  return {
    position: tileLocalToWorld(t, lx, -0.66),
    rotY: t.rotY,
  };
}

/**
 * Exact final quaternion bringing the requested pip face (1..6) of prop_die.glb to +Y UP,
 * combined with a random natural yaw angle on the emerald felt.
 * Verified against Blender export_yup=True:
 *   1 -> +Y, 6 -> -Y, 2 -> +X, 5 -> -X, 3 -> +Z, 4 -> -Z
 */
export function getDieLandingQuaternion(value: number, yawRad: number): THREE.Quaternion {
  const faceEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  switch (value) {
    case 1:
      faceEuler.set(0, 0, 0);
      break;
    case 6:
      faceEuler.set(Math.PI, 0, 0);
      break;
    case 2:
      faceEuler.set(0, 0, Math.PI / 2);
      break;
    case 5:
      faceEuler.set(0, 0, -Math.PI / 2);
      break;
    case 3:
      faceEuler.set(-Math.PI / 2, 0, 0);
      break;
    case 4:
      faceEuler.set(Math.PI / 2, 0, 0);
      break;
    default:
      faceEuler.set(0, 0, 0);
  }
  const qFace = new THREE.Quaternion().setFromEuler(faceEuler);
  const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
  return qYaw.multiply(qFace);
}

/** Build clockwise step-by-step tile path between two board indices (0..39) */
export function buildClockwisePath(fromIdx: number, toIdx: number): number[] {
  if (fromIdx === toIdx) return [];
  const steps: number[] = [];
  let cur = fromIdx;
  let guard = 0;
  while (cur !== toIdx && guard < 40) {
    cur = (cur + 1) % 40;
    steps.push(cur);
    guard++;
  }
  return steps;
}
