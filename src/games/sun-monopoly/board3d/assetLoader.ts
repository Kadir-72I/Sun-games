import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { TokenId } from '../types';

export type MonopolyAssetKey =
  | `token_${TokenId}`
  | 'building_house'
  | 'building_hotel'
  | 'corner_go'
  | 'corner_jail'
  | 'corner_parking'
  | 'corner_go_to_jail'
  | 'prop_die'
  | 'prop_sun_monument'
  | 'prop_card_deck';

const ASSET_URLS: Record<MonopolyAssetKey, string> = {
  token_crown: '/assets/monopoly-3d/tokens/token_crown.glb',
  token_car: '/assets/monopoly-3d/tokens/token_car.glb',
  token_plane: '/assets/monopoly-3d/tokens/token_plane.glb',
  token_yacht: '/assets/monopoly-3d/tokens/token_yacht.glb',
  token_rocket: '/assets/monopoly-3d/tokens/token_rocket.glb',
  token_diamond: '/assets/monopoly-3d/tokens/token_diamond.glb',
  token_cat: '/assets/monopoly-3d/tokens/token_cat.glb',
  token_mask: '/assets/monopoly-3d/tokens/token_mask.glb',
  building_house: '/assets/monopoly-3d/buildings/building_house.glb',
  building_hotel: '/assets/monopoly-3d/buildings/building_hotel.glb',
  corner_go: '/assets/monopoly-3d/corners/corner_go.glb',
  corner_jail: '/assets/monopoly-3d/corners/corner_jail.glb',
  corner_parking: '/assets/monopoly-3d/corners/corner_parking.glb',
  corner_go_to_jail: '/assets/monopoly-3d/corners/corner_go_to_jail.glb',
  prop_die: '/assets/monopoly-3d/props/prop_die.glb',
  prop_sun_monument: '/assets/monopoly-3d/props/prop_sun_monument.glb',
  prop_card_deck: '/assets/monopoly-3d/props/prop_card_deck.glb',
};

const ALL_KEYS = Object.keys(ASSET_URLS) as MonopolyAssetKey[];

const cachedTemplates = new Map<MonopolyAssetKey, THREE.Group>();
let preloadPromise: Promise<void> | null = null;

function createFallbackMesh(key: MonopolyAssetKey): THREE.Group {
  const g = new THREE.Group();
  const isHotel = key === 'building_hotel';
  const isHouse = key === 'building_house';
  const color = isHotel ? 0xb91c1c : isHouse ? 0x059669 : 0xd97706;
  const geom = isHotel
    ? new THREE.BoxGeometry(0.6, 0.85, 0.5)
    : isHouse
      ? new THREE.BoxGeometry(0.42, 0.4, 0.38)
      : new THREE.CylinderGeometry(0.28, 0.35, 0.65, 20);
  const mat = new THREE.MeshStandardMaterial({ color, metalness: 0.7, roughness: 0.25 });
  const m = new THREE.Mesh(geom, mat);
  m.position.y = isHotel ? 0.425 : isHouse ? 0.2 : 0.325;
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  return g;
}

export async function preloadMonopolyAssets(
  onProgress?: (loaded: number, total: number) => void,
): Promise<void> {
  if (cachedTemplates.size === ALL_KEYS.length) {
    onProgress?.(ALL_KEYS.length, ALL_KEYS.length);
    return;
  }

  if (!preloadPromise) {
    const loader = new GLTFLoader();
    let done = 0;

    preloadPromise = Promise.all(
      ALL_KEYS.map(async (key) => {
        if (cachedTemplates.has(key)) {
          done++;
          onProgress?.(done, ALL_KEYS.length);
          return;
        }
        try {
          const gltf = await loader.loadAsync(ASSET_URLS[key]);
          const root = gltf.scene;
          root.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
            }
          });
          cachedTemplates.set(key, root);
        } catch (err) {
          console.warn(`[Monopoly3D] Asset fallback used for ${key}:`, err);
          cachedTemplates.set(key, createFallbackMesh(key));
        } finally {
          done++;
          onProgress?.(done, ALL_KEYS.length);
        }
      }),
    ).then(() => {});
  }

  await preloadPromise;
  onProgress?.(ALL_KEYS.length, ALL_KEYS.length);
}

/**
 * Clones a preloaded Blender GLB model cleanly.
 * If `accentColorHex` is supplied (for player tokens), ONLY materials named 'PlayerAccent'
 * are cloned and tinted so brushed gold, platinum, gems, and glowing eyes stay pristine!
 */
export function instantiateMonopolyAsset(
  key: MonopolyAssetKey,
  accentColorHex?: string,
): THREE.Group {
  const tpl = cachedTemplates.get(key) ?? createFallbackMesh(key);
  const clone = tpl.clone(true);

  if (accentColorHex) {
    const color = new THREE.Color(accentColorHex);
    clone.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const applyMat = (m: THREE.Material): THREE.Material => {
        if (m.name && m.name.toLowerCase().includes('playeraccent')) {
          const clonedMat = m.clone() as THREE.MeshStandardMaterial;
          clonedMat.color.copy(color);
          clonedMat.emissive.copy(color);
          clonedMat.emissiveIntensity = 0.25;
          return clonedMat;
        }
        return m;
      };
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(applyMat);
      } else if (mesh.material) {
        mesh.material = applyMat(mesh.material);
      }
    });
  }

  return clone;
}
