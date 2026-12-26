import type { DropshipPose } from './types';

export interface DropshipRosterSpec {
  id: string;
  name: string;
  colorId: string;
  hatId: string;
  skinId: string;
  petId: string;
  isMe: boolean;
  isHuman: boolean;
}

export interface DropshipActor {
  id: string;
  name: string;
  colorId: string;
  hatId: string;
  skinId: string;
  petId: string;
  petX: number;
  petY: number;
  petFacing: 1 | -1;
  petPhase: number;
  isMe: boolean;
  isHuman: boolean;
  inLaptop: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  walkPhase: number;
  targetX: number;
  targetY: number;
  waitUntil: number;
  spawnedAt: number;
  seatX: number;
  seatY: number;
  beamSoundPlayed: boolean;
}

// Cabin walkable interior bounds (logical Dropship coordinates: 920 x 560)
export const CABIN = { x: 185, y: 120, w: 550, h: 325 };
export const LAPTOP_POS = { x: 460, y: 158, interactR: 96 };

export const DROPSHIP_SEATS: { x: number; y: number; hopY: number }[] = [
  { x: 235, y: 152, hopY: 212 },
  { x: 274, y: 152, hopY: 212 },
  { x: 313, y: 152, hopY: 212 },
  { x: 607, y: 152, hopY: 212 },
  { x: 646, y: 152, hopY: 212 },
  { x: 685, y: 152, hopY: 212 },
  { x: 235, y: 404, hopY: 348 },
  { x: 285, y: 404, hopY: 348 },
  { x: 625, y: 404, hopY: 348 },
  { x: 675, y: 404, hopY: 348 },
];

/**
 * Pure incremental actor reconciliation by ID:
 * NEVER resets existing actors' live (x, y, petX, petY, spawnedAt) positions during countdowns or cosmetic updates!
 */
export function reconcileDropshipActors(
  prevActors: DropshipActor[],
  specs: DropshipRosterSpec[],
  nowSim: number,
  isInitial: boolean,
  remotePoses: Record<string, DropshipPose> = {},
): { actors: DropshipActor[]; newlyArrivedName: string | null } {
  const prevMap = new Map(prevActors.map((a) => [a.id, a]));
  let newlyArrivedName: string | null = null;

  const actors = specs.map((spec, idx) => {
    const existing = prevMap.get(spec.id);
    if (existing) {
      // Preserve live coordinates, facing, walkPhase, pet coordinates, and spawn state!
      existing.name = spec.name;
      existing.colorId = spec.colorId;
      existing.hatId = spec.hatId;
      existing.skinId = spec.skinId;
      existing.petId = spec.petId;
      existing.isMe = spec.isMe;
      existing.isHuman = spec.isHuman;
      return existing;
    }

    if (!isInitial && spec.isHuman && !spec.isMe) {
      newlyArrivedName = spec.name;
    }

    const seat = DROPSHIP_SEATS[idx % DROPSHIP_SEATS.length];
    const remote = !spec.isMe && spec.isHuman ? remotePoses[spec.id] : undefined;
    const startX = remote ? remote.x : seat.x;
    const startY = remote ? remote.y : seat.y;
    const spawnDelay = remote ? -2 : isInitial ? idx * 0.16 : 0.03;
    const landX = spec.isMe ? 460 : remote ? remote.x : seat.x;
    const landY = spec.isMe ? 292 : remote ? remote.y : seat.hopY;
    // Play join chime ONLY when a new real human joins an already-open lobby (never on mount/return/bots!)
    const shouldPlayJoinBeam = !isInitial && spec.isHuman && !spec.isMe && !remote;

    return {
      ...spec,
      x: startX,
      y: startY,
      petX: startX - 26,
      petY: startY + 8,
      petFacing: (startX >= 460 ? -1 : 1) as 1 | -1,
      petPhase: 0,
      inLaptop: Boolean(remote?.inLaptop),
      vx: 0,
      vy: 0,
      facing: remote ? remote.facing : seat.x >= 460 ? -1 : 1,
      walkPhase: 0,
      targetX: landX,
      targetY: landY,
      waitUntil: nowSim + Math.max(0, spawnDelay) + 1.8 + Math.random() * 1.8,
      spawnedAt: nowSim + spawnDelay,
      seatX: seat.x,
      seatY: seat.y,
      beamSoundPlayed: !shouldPlayJoinBeam,
    };
  });

  return { actors, newlyArrivedName };
}
