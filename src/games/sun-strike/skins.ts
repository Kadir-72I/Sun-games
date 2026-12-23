import type { SkinId, WeaponId } from './types';

export interface WeaponSkinDef {
  id: SkinId;
  name: string;
  rarity: 'Standart' | 'Sınıflandırılmış' | 'Gizli' | 'Efsanevi';
  rarityColor: string;
  priceCredits: number;
  weapons: WeaponId[] | 'all';
  previewGradient: string;
  metalness: number;
  roughness: number;
}

export const WEAPON_SKINS: Record<SkinId, WeaponSkinDef> = {
  default: {
    id: 'default',
    name: 'Fabrika Çıkışı',
    rarity: 'Standart',
    rarityColor: '#94a3b8',
    priceCredits: 0,
    weapons: 'all',
    previewGradient: 'linear-gradient(135deg, #272c34, #475569)',
    metalness: 0.75,
    roughness: 0.38,
  },
  redline: {
    id: 'redline',
    name: 'Redline Karbon',
    rarity: 'Sınıflandırılmış',
    rarityColor: '#ec4899',
    priceCredits: 350,
    weapons: ['ak47', 'awp', 'm4a1s', 'deagle', 'glock18', 'usps'],
    previewGradient: 'linear-gradient(135deg, #111318 45%, #ef4444 55%, #18181b 70%)',
    metalness: 0.55,
    roughness: 0.34,
  },
  asiimov: {
    id: 'asiimov',
    name: 'Asiimov Prototip',
    rarity: 'Gizli',
    rarityColor: '#f43f5e',
    priceCredits: 600,
    weapons: ['awp', 'ak47', 'm4a1s', 'mp9', 'deagle', 'nova'],
    previewGradient: 'linear-gradient(135deg, #f8fafc 35%, #f97316 55%, #0f172a 85%)',
    metalness: 0.25,
    roughness: 0.32,
  },
  vulcan: {
    id: 'vulcan',
    name: 'Vulcan Spor',
    rarity: 'Gizli',
    rarityColor: '#f43f5e',
    priceCredits: 650,
    weapons: ['ak47', 'm4a1s', 'mp9', 'mac10', 'usps'],
    previewGradient: 'linear-gradient(135deg, #0ea5e9 25%, #f8fafc 55%, #0f172a 85%)',
    metalness: 0.42,
    roughness: 0.28,
  },
  printstream: {
    id: 'printstream',
    name: 'Printstream İnci',
    rarity: 'Gizli',
    rarityColor: '#f43f5e',
    priceCredits: 700,
    weapons: ['deagle', 'm4a1s', 'usps', 'glock18', 'ak47'],
    previewGradient: 'linear-gradient(135deg, #f8fafc 30%, #e9d5ff 60%, #1e293b 95%)',
    metalness: 0.50,
    roughness: 0.16,
  },
  fade: {
    id: 'fade',
    name: 'Fade Krom',
    rarity: 'Efsanevi',
    rarityColor: '#f59e0b',
    priceCredits: 950,
    weapons: 'all',
    previewGradient: 'linear-gradient(135deg, #facc15 10%, #f97316 40%, #ec4899 70%, #6366f1 100%)',
    metalness: 0.92,
    roughness: 0.14,
  },
  hyper_beast: {
    id: 'hyper_beast',
    name: 'Hyper Beast Neon',
    rarity: 'Gizli',
    rarityColor: '#f43f5e',
    priceCredits: 800,
    weapons: ['awp', 'm4a1s', 'nova', 'mac10', 'ak47'],
    previewGradient: 'linear-gradient(135deg, #06b6d4 15%, #a855f7 50%, #f97316 85%)',
    metalness: 0.45,
    roughness: 0.28,
  },
  gold_arabesque: {
    id: 'gold_arabesque',
    name: 'Altın Arabesk',
    rarity: 'Efsanevi',
    rarityColor: '#f59e0b',
    priceCredits: 1200,
    weapons: ['ak47', 'deagle', 'awp', 'm4a1s', 'knife'],
    previewGradient: 'linear-gradient(135deg, #fde047 15%, #d97706 55%, #78350f 95%)',
    metalness: 0.96,
    roughness: 0.18,
  },
  sun_lore: {
    id: 'sun_lore',
    name: 'Sun Lore Ejderha',
    rarity: 'Efsanevi',
    rarityColor: '#f59e0b',
    priceCredits: 1500,
    weapons: ['awp', 'ak47', 'deagle', 'm4a1s'],
    previewGradient: 'linear-gradient(135deg, #b45309 10%, #fbbf24 45%, #dc2626 80%, #1c1917 100%)',
    metalness: 0.80,
    roughness: 0.22,
  },
  doppler_sapphire: {
    id: 'doppler_sapphire',
    name: 'Doppler Safir',
    rarity: 'Efsanevi',
    rarityColor: '#38bdf8',
    priceCredits: 1400,
    weapons: ['knife', 'deagle', 'awp', 'usps'],
    previewGradient: 'linear-gradient(135deg, #020617 10%, #1d4ed8 45%, #38bdf8 85%)',
    metalness: 0.96,
    roughness: 0.10,
  },
  doppler_ruby: {
    id: 'doppler_ruby',
    name: 'Doppler Yakut',
    rarity: 'Efsanevi',
    rarityColor: '#f43f5e',
    priceCredits: 1400,
    weapons: ['knife', 'deagle', 'ak47', 'glock18'],
    previewGradient: 'linear-gradient(135deg, #2a0408 10%, #be123c 48%, #fb7185 88%)',
    metalness: 0.96,
    roughness: 0.10,
  },
};

export const ALL_SKIN_IDS = Object.keys(WEAPON_SKINS) as SkinId[];

export function getSkinsForWeapon(weaponId: WeaponId): WeaponSkinDef[] {
  return ALL_SKIN_IDS.map((id) => WEAPON_SKINS[id]).filter(
    (s) => s.weapons === 'all' || s.weapons.includes(weaponId),
  );
}

/** Draw a crisp procedural CS2 PBR texture onto an HTMLCanvasElement for Three.js CanvasTexture! */
export function drawSkinTextureCanvas(skinId: SkinId): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || skinId === 'default') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const w = 512;
  const h = 512;

  if (skinId === 'fade') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0.0, '#facc15');
    g.addColorStop(0.32, '#f97316');
    g.addColorStop(0.65, '#ec4899');
    g.addColorStop(1.0, '#4f46e5');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (skinId === 'redline') {
    ctx.fillStyle = '#12151b';
    ctx.fillRect(0, 0, w, h);
    // Carbon fiber weave
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let y = 0; y < h; y += 12) {
      for (let x = (y % 24 === 0 ? 0 : 6); x < w; x += 12) {
        ctx.fillRect(x, y, 5, 5);
      }
    }
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 10;
    for (let y = 64; y < h; y += 128) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y - 34);
      ctx.stroke();
    }
  } else if (skinId === 'asiimov') {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(0, 120);
    ctx.lineTo(w, 40);
    ctx.lineTo(w, 180);
    ctx.lineTo(0, 270);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(0, 320);
    ctx.lineTo(w, 250);
    ctx.lineTo(w, 345);
    ctx.lineTo(0, 415);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5;
    ctx.strokeRect(24, 24, w - 48, h - 48);
  } else if (skinId === 'vulcan') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f8fafc';
    for (let i = -2; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 120, 0);
      ctx.lineTo(i * 120 + 55, 0);
      ctx.lineTo(i * 120 - 80, h);
      ctx.lineTo(i * 120 - 135, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#0ea5e9';
    for (let i = -2; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 120 + 55, 0);
      ctx.lineTo(i * 120 + 82, 0);
      ctx.lineTo(i * 120 - 53, h);
      ctx.lineTo(i * 120 - 80, h);
      ctx.closePath();
      ctx.fill();
    }
  } else if (skinId === 'printstream') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, '#f5d0fe');
    g.addColorStop(1, '#bae6fd');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, h * 0.68, w, h * 0.32);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    for (let x = 40; x < w; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x - 14, 140);
      ctx.lineTo(x + 14, 168);
      ctx.moveTo(x + 14, 140);
      ctx.lineTo(x - 14, 168);
      ctx.stroke();
    }
  } else if (skinId === 'gold_arabesque') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(0.45, '#eab308');
    g.addColorStop(1, '#a16207');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(113, 63, 18, 0.45)';
    ctx.lineWidth = 4;
    for (let y = 32; y < h; y += 64) {
      for (let x = 32; x < w; x += 64) {
        ctx.beginPath();
        ctx.arc(x, y, 24, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else if (skinId === 'sun_lore') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#78350f');
    g.addColorStop(0.45, '#d97706');
    g.addColorStop(0.75, '#facc15');
    g.addColorStop(1, '#451a03');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Fiery dragon flame waves
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 14;
    for (let y = 40; y < h; y += 72) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const py = y + Math.sin(x * 0.045 + y) * 20;
        if (x === 0) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
      }
      ctx.stroke();
    }
  } else if (skinId === 'hyper_beast') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#06b6d4');
    g.addColorStop(0.35, '#9333ea');
    g.addColorStop(0.7, '#ef4444');
    g.addColorStop(1, '#facc15');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 8;
    for (let i = 0; i < 18; i++) {
      ctx.beginPath();
      ctx.arc((i * 73) % w, (i * 97) % h, 26 + (i % 4) * 14, 0, Math.PI * 1.4);
      ctx.stroke();
    }
  } else if (skinId === 'doppler_sapphire' || skinId === 'doppler_ruby') {
    const isSapphire = skinId === 'doppler_sapphire';
    const g = ctx.createRadialGradient(w * 0.4, h * 0.4, 20, w * 0.5, h * 0.5, w * 0.72);
    g.addColorStop(0, isSapphire ? '#38bdf8' : '#fb7185');
    g.addColorStop(0.45, isSapphire ? '#1d4ed8' : '#be123c');
    g.addColorStop(1, isSapphire ? '#020617' : '#26030a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = isSapphire ? 'rgba(186,230,253,0.35)' : 'rgba(254,205,211,0.35)';
    ctx.lineWidth = 10;
    for (let y = 0; y < h; y += 44) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 20) {
        const py = y + Math.sin(x * 0.03 + y * 0.05) * 28;
        if (x === 0) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
      }
      ctx.stroke();
    }
  }

  return c;
}

export interface CsRankInfo {
  name: string;
  tier: string;
  color: string;
  minElo: number;
}

export const CS2_RANKS: CsRankInfo[] = [
  { name: 'Gümüş I', tier: 'S1', color: '#94a3b8', minElo: 0 },
  { name: 'Gümüş Elit', tier: 'SE', color: '#cbd5e1', minElo: 3500 },
  { name: 'Altın Nova II', tier: 'GN2', color: '#facc15', minElo: 6000 },
  { name: 'Altın Nova Usta', tier: 'GNM', color: '#eab308', minElo: 8500 },
  { name: 'Usta Muhafız II', tier: 'MG2', color: '#38bdf8', minElo: 11000 },
  { name: 'Seçkin Muhafız', tier: 'DMG', color: '#3b82f6', minElo: 14000 },
  { name: 'Efsanevi Kartal', tier: 'LE', color: '#a855f7', minElo: 17000 },
  { name: 'Yüce Usta', tier: 'SMFC', color: '#ec4899', minElo: 20500 },
  { name: 'Küresel Elit', tier: 'GE', color: '#f59e0b', minElo: 25000 },
];

export function getRankForElo(elo: number): CsRankInfo {
  let cur = CS2_RANKS[0];
  for (const r of CS2_RANKS) {
    if (elo >= r.minElo) cur = r;
  }
  return cur;
}
