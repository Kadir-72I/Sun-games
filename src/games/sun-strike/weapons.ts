import type { GrenadeId, HitZone, WeaponDef, WeaponId } from './types';

// Authentic CS2 deterministic recoil curves: [pitchKickDeg, yawKickDeg]
const AK47_RECOIL: ReadonlyArray<readonly [number, number]> = [
  [0.15, 0.0], [0.75, 0.05], [1.45, -0.08], [2.15, 0.12], [2.85, -0.15],
  [3.45, 0.35], [3.95, 0.85], [4.30, 1.45], [4.55, 1.85], [4.65, 1.40],
  [4.70, 0.45], [4.65, -0.85], [4.60, -1.75], [4.55, -2.15], [4.50, -1.90],
  [4.45, -1.10], [4.45, 0.25], [4.50, 1.35], [4.55, 1.95], [4.60, 1.65],
];

const M4A1S_RECOIL: ReadonlyArray<readonly [number, number]> = [
  [0.10, 0.0], [0.55, 0.02], [1.05, -0.04], [1.55, 0.06], [2.00, 0.18],
  [2.40, 0.48], [2.75, 0.82], [2.95, 1.05], [3.05, 0.72], [3.10, -0.15],
  [3.05, -0.85], [3.00, -1.25], [2.98, -1.05], [2.95, -0.45], [2.98, 0.45],
  [3.02, 0.95], [3.05, 0.80], [3.05, 0.25], [3.00, -0.35], [3.00, -0.75],
];

const SMG_RECOIL: ReadonlyArray<readonly [number, number]> = [
  [0.12, 0.0], [0.45, 0.08], [0.82, -0.12], [1.20, 0.20], [1.58, -0.25],
  [1.90, 0.45], [2.15, 0.85], [2.30, 0.60], [2.35, -0.35], [2.38, -0.95],
  [2.40, -0.65], [2.42, 0.35], [2.45, 0.90], [2.45, 0.40], [2.45, -0.50],
];

const PISTOL_RECOIL: ReadonlyArray<readonly [number, number]> = [
  [0.12, 0.0], [0.55, 0.06], [0.95, -0.08], [1.35, 0.10], [1.65, -0.12],
];

const DEAGLE_RECOIL: ReadonlyArray<readonly [number, number]> = [
  [0.20, 0.0], [2.60, 0.22], [4.20, -0.35], [5.10, 0.45],
];

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  knife: {
    id: 'knife',
    name: 'Karambit Bıçak',
    shortName: 'KARAMBIT',
    category: 'knife',
    slot: 'knife',
    price: 0,
    killReward: 1500,
    baseDamage: 55,
    armorPen: 0.85,
    rpm: 150,
    automatic: false,
    magSize: 0,
    reserveMax: 0,
    reloadSec: 0,
    moveSpeed: 5.55,
    rangeFalloff: 0,
    pellets: 1,
    baseSpread: 0,
    moveSpread: 0,
    crouchFactor: 1,
    modelFile: '/models/sun-strike/weapons/weapon_knife_karambit.glb',
    recoilPattern: [[0, 0]],
  },
  glock18: {
    id: 'glock18',
    name: 'Glock-18',
    shortName: 'GLOCK-18',
    category: 'pistol',
    slot: 'secondary',
    teamOnly: 't',
    price: 200,
    killReward: 300,
    baseDamage: 30,
    armorPen: 0.47,
    rpm: 400,
    automatic: false,
    magSize: 20,
    reserveMax: 120,
    reloadSec: 2.1,
    moveSpeed: 5.32,
    rangeFalloff: 0.12,
    pellets: 1,
    baseSpread: 0.008,
    moveSpread: 0.022,
    crouchFactor: 0.65,
    modelFile: '/models/sun-strike/weapons/weapon_glock18.glb',
    recoilPattern: PISTOL_RECOIL,
  },
  usps: {
    id: 'usps',
    name: 'USP-S',
    shortName: 'USP-S',
    category: 'pistol',
    slot: 'secondary',
    teamOnly: 'ct',
    price: 200,
    killReward: 300,
    baseDamage: 35,
    armorPen: 0.505,
    rpm: 353,
    automatic: false,
    magSize: 12,
    reserveMax: 24,
    reloadSec: 2.1,
    moveSpeed: 5.32,
    rangeFalloff: 0.09,
    pellets: 1,
    baseSpread: 0.005,
    moveSpread: 0.028,
    crouchFactor: 0.62,
    suppressed: true,
    modelFile: '/models/sun-strike/weapons/weapon_usps.glb',
    recoilPattern: PISTOL_RECOIL,
  },
  deagle: {
    id: 'deagle',
    name: 'Desert Eagle',
    shortName: 'DEAGLE',
    category: 'pistol',
    slot: 'secondary',
    price: 700,
    killReward: 300,
    baseDamage: 53,
    armorPen: 0.932,
    rpm: 267,
    automatic: false,
    magSize: 7,
    reserveMax: 35,
    reloadSec: 2.2,
    moveSpeed: 5.10,
    rangeFalloff: 0.14,
    pellets: 1,
    baseSpread: 0.004,
    moveSpread: 0.068,
    crouchFactor: 0.58,
    modelFile: '/models/sun-strike/weapons/weapon_deagle.glb',
    recoilPattern: DEAGLE_RECOIL,
  },
  mp9: {
    id: 'mp9',
    name: 'MP9',
    shortName: 'MP9',
    category: 'smg',
    slot: 'primary',
    teamOnly: 'ct',
    price: 1250,
    killReward: 600,
    baseDamage: 26,
    armorPen: 0.60,
    rpm: 857,
    automatic: true,
    magSize: 30,
    reserveMax: 120,
    reloadSec: 2.1,
    moveSpeed: 5.32,
    rangeFalloff: 0.13,
    pellets: 1,
    baseSpread: 0.009,
    moveSpread: 0.024,
    crouchFactor: 0.72,
    modelFile: '/models/sun-strike/weapons/weapon_mp9.glb',
    recoilPattern: SMG_RECOIL,
  },
  mac10: {
    id: 'mac10',
    name: 'MAC-10',
    shortName: 'MAC-10',
    category: 'smg',
    slot: 'primary',
    teamOnly: 't',
    price: 1050,
    killReward: 600,
    baseDamage: 29,
    armorPen: 0.575,
    rpm: 800,
    automatic: true,
    magSize: 30,
    reserveMax: 100,
    reloadSec: 2.3,
    moveSpeed: 5.32,
    rangeFalloff: 0.16,
    pellets: 1,
    baseSpread: 0.011,
    moveSpread: 0.025,
    crouchFactor: 0.72,
    modelFile: '/models/sun-strike/weapons/weapon_mac10.glb',
    recoilPattern: SMG_RECOIL,
  },
  nova: {
    id: 'nova',
    name: 'Nova Pompalı',
    shortName: 'NOVA',
    category: 'shotgun',
    slot: 'primary',
    price: 1050,
    killReward: 900,
    baseDamage: 26,
    armorPen: 0.50,
    rpm: 68,
    automatic: false,
    magSize: 8,
    reserveMax: 32,
    reloadSec: 2.4,
    moveSpeed: 4.88,
    rangeFalloff: 0.28,
    pellets: 9,
    baseSpread: 0.052,
    moveSpread: 0.024,
    crouchFactor: 0.85,
    modelFile: '/models/sun-strike/weapons/weapon_nova.glb',
    recoilPattern: [[1.6, 0]],
  },
  ak47: {
    id: 'ak47',
    name: 'AK-47',
    shortName: 'AK-47',
    category: 'rifle',
    slot: 'primary',
    teamOnly: 't',
    price: 2700,
    killReward: 300,
    baseDamage: 36,
    armorPen: 0.775,
    rpm: 600,
    automatic: true,
    magSize: 30,
    reserveMax: 90,
    reloadSec: 2.45,
    moveSpeed: 4.78,
    rangeFalloff: 0.02,
    pellets: 1,
    baseSpread: 0.004,
    moveSpread: 0.072,
    crouchFactor: 0.56,
    modelFile: '/models/sun-strike/weapons/weapon_ak47.glb',
    recoilPattern: AK47_RECOIL,
  },
  m4a1s: {
    id: 'm4a1s',
    name: 'M4A1-S',
    shortName: 'M4A1-S',
    category: 'rifle',
    slot: 'primary',
    teamOnly: 'ct',
    price: 2900,
    killReward: 300,
    baseDamage: 38,
    armorPen: 0.70,
    rpm: 600,
    automatic: true,
    magSize: 20,
    reserveMax: 80,
    reloadSec: 2.3,
    moveSpeed: 4.98,
    rangeFalloff: 0.03,
    pellets: 1,
    baseSpread: 0.0032,
    moveSpread: 0.064,
    crouchFactor: 0.55,
    suppressed: true,
    modelFile: '/models/sun-strike/weapons/weapon_m4a1s.glb',
    recoilPattern: M4A1S_RECOIL,
  },
  awp: {
    id: 'awp',
    name: 'AWP Keskin Nişancı',
    shortName: 'AWP',
    category: 'sniper',
    slot: 'primary',
    price: 4750,
    killReward: 100,
    baseDamage: 115,
    armorPen: 0.975,
    rpm: 41,
    automatic: false,
    magSize: 5,
    reserveMax: 30,
    reloadSec: 3.4,
    moveSpeed: 4.45,
    rangeFalloff: 0.01,
    pellets: 1,
    baseSpread: 0.0006,
    moveSpread: 0.095,
    crouchFactor: 0.55,
    hasScope: true,
    modelFile: '/models/sun-strike/weapons/weapon_awp.glb',
    recoilPattern: [[3.2, 0]],
  },
};

export const GRENADES: Record<
  GrenadeId,
  { id: GrenadeId; name: string; shortName: string; price: number; maxCarry: number; modelFile: string; color: string }
> = {
  he: {
    id: 'he',
    name: 'El Bombası (HE)',
    shortName: 'HE',
    price: 300,
    maxCarry: 1,
    modelFile: '/models/sun-strike/weapons/grenade_he.glb',
    color: '#ef4444',
  },
  flash: {
    id: 'flash',
    name: 'Flaş Bombası',
    shortName: 'FLASH',
    price: 200,
    maxCarry: 2,
    modelFile: '/models/sun-strike/weapons/grenade_flash.glb',
    color: '#38bdf8',
  },
  smoke: {
    id: 'smoke',
    name: 'Sis Bombası',
    shortName: 'SMOKE',
    price: 300,
    maxCarry: 1,
    modelFile: '/models/sun-strike/weapons/grenade_smoke.glb',
    color: '#94a3b8',
  },
  molotov: {
    id: 'molotov',
    name: 'Molotof / Yanıcı',
    shortName: 'MOLOTOV',
    price: 400,
    maxCarry: 1,
    modelFile: '/models/sun-strike/weapons/grenade_molotov.glb',
    color: '#f97316',
  },
};

export const GEAR_PRICES = {
  kevlar: 650,
  helmetUpgrade: 350,
  kevlarHelmet: 1000,
  defuseKit: 400,
} as const;

export const ECONOMY = {
  startMoney: 800,
  maxMoney: 16000,
  winElimination: 3250,
  winBombOrDefuse: 3500,
  plantBonus: 800,
  lossBase: 1400,
  lossStep: 500,
  lossMax: 3400,
} as const;

export const HITZONE_MULTIPLIER: Record<HitZone, number> = {
  head: 4.0,
  chest: 1.0,
  stomach: 1.25,
  limb: 0.75,
};

/**
 * Authentic CS2 damage formula with hitzone multiplier, range falloff,
 * wallbang penetration scaling, and Kevlar + Helmet armor absorption.
 */
export function computeBulletDamage(params: {
  weapon: WeaponDef;
  hitZone: HitZone;
  distanceM: number;
  wallbangFactor: number; // 1.0 = unobstructed, 0.62 = wood door, etc.
  targetArmor: number;
  targetHelmet: boolean;
}): { hpDamage: number; armorDamage: number; dinked: boolean } {
  const { weapon, hitZone, distanceM, wallbangFactor, targetArmor, targetHelmet } = params;
  const distFactor = Math.pow(Math.max(0.45, 1 - weapon.rangeFalloff), distanceM / 15);
  const raw = weapon.baseDamage * HITZONE_MULTIPLIER[hitZone] * distFactor * wallbangFactor;

  const armorProtects =
    targetArmor > 0 &&
    ((hitZone === 'head' && targetHelmet) || hitZone === 'chest' || hitZone === 'stomach');

  if (!armorProtects) {
    return { hpDamage: Math.max(1, Math.round(raw)), armorDamage: 0, dinked: false };
  }

  const hpAfterArmor = raw * weapon.armorPen;
  const absorbed = Math.max(1, Math.round((raw - hpAfterArmor) * 0.5));
  return {
    hpDamage: Math.max(1, Math.round(hpAfterArmor)),
    armorDamage: Math.min(targetArmor, absorbed),
    dinked: hitZone === 'head' && targetHelmet,
  };
}

export function getRecoilOffset(weapon: WeaponDef, shotIndex: number): { pitchDeg: number; yawDeg: number } {
  const pat = weapon.recoilPattern;
  const idx = Math.min(shotIndex, pat.length - 1);
  return { pitchDeg: pat[idx][0], yawDeg: pat[idx][1] };
}

export function getWeaponFireIntervalSec(weapon: WeaponDef): number {
  return 60 / Math.max(20, weapon.rpm);
}

export const ALL_WEAPON_IDS: WeaponId[] = [
  'knife',
  'glock18',
  'usps',
  'deagle',
  'mp9',
  'mac10',
  'nova',
  'ak47',
  'm4a1s',
  'awp',
];

export const ALL_GRENADE_IDS: GrenadeId[] = ['he', 'flash', 'smoke', 'molotov'];
