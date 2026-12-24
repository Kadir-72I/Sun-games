import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { DUST2, getActiveColliders, getWalkableFloorY } from '../dust2Data';
import { AdaptivePerfController, detectGpuTier } from '../../../engine/gpuPerf';
import { getEyeHeight } from '../physics';
import { drawSkinTextureCanvas, WEAPON_SKINS } from '../skins';
import type {
  GraphicsQuality,
  GrenadeId,
  SkinId,
  StrikeGameState,
  StrikePlayer,
  WeaponId,
} from '../types';
import { ALL_GRENADE_IDS, ALL_WEAPON_IDS, GRENADES, WEAPONS } from '../weapons';

interface Strike3DViewportProps {
  stateRef: React.MutableRefObject<StrikeGameState | null>;
  localPlayerId: string;
  spectateIndex?: number;
  quality: GraphicsQuality;
  fov: number;
  onPointerLockChange?: (locked: boolean) => void;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
  onAssetsLoaded?: () => void;
}

interface RagdollJoint {
  bone: THREE.Object3D;
  baseRot: THREE.Euler;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  tx: number;
  ty: number;
  tz: number;
}

interface RagdollState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  pitch: number;
  roll: number;
  yaw: number;
  vPitch: number;
  vRoll: number;
  vYaw: number;
  targetPitch: number;
  targetRoll: number;
  bounces: number;
  bloodSpawned: boolean;
  elapsed: number;
  joints: RagdollJoint[];
}

interface RemoteRigEntry {
  root: THREE.Group;
  clone: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  currentAnim: string;
  team: 'ct' | 't';
  weaponAnchor: THREE.Object3D | null;
  attachedWeaponId: string;
  attachedWeaponObj: THREE.Object3D | null;
  bones: Map<string, THREE.Object3D>;
  restRots: Map<string, THREE.Euler>;
  wasAlive: boolean;
  ragdoll: RagdollState | null;
}

interface BloodPoolItem {
  mesh: THREE.Mesh;
  targetScale: number;
  expiresAt: number;
}

interface TracerItem {
  mesh: THREE.Mesh;
  expiresAt: number;
}

interface CasingItem {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  expiresAt: number;
}

interface DecalItem {
  mesh: THREE.Mesh;
  expiresAt: number;
}

interface ImpactParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  grow: number;
  expiresAt: number;
  maxLife: number;
}

const QUALITY_PRESETS: Record<
  GraphicsQuality,
  { dpr: number; shadowSize: number; maxDecals: number; maxCasings: number; fogFar: number }
> = {
  low: { dpr: 0.85, shadowSize: 0, maxDecals: 10, maxCasings: 8, fogFar: 105 },
  medium: { dpr: 1.0, shadowSize: 512, maxDecals: 24, maxCasings: 16, fogFar: 135 },
  high: { dpr: 1.35, shadowSize: 1024, maxDecals: 48, maxCasings: 28, fogFar: 175 },
};

const skinTextureCache = new Map<SkinId, THREE.CanvasTexture>();

function getSkinTexture(skinId: SkinId): THREE.CanvasTexture | null {
  if (skinId === 'default') return null;
  const cached = skinTextureCache.get(skinId);
  if (cached) return cached;
  const canvas = drawSkinTextureCanvas(skinId);
  if (!canvas) return null;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  skinTextureCache.set(skinId, tex);
  return tex;
}

function applySkinToWeapon(root: THREE.Object3D, skinId: SkinId): void {
  const def = WEAPON_SKINS[skinId] ?? WEAPON_SKINS.default;
  const tex = getSkinTexture(skinId);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const nextMats = mats.map((m) => {
      if (m.name !== 'SkinSurface') return m;
      const cloned = m.clone() as THREE.MeshStandardMaterial;
      if (tex) {
        cloned.map = tex;
        cloned.color.set('#ffffff');
        cloned.metalness = def.metalness;
        cloned.roughness = def.roughness;
      }
      cloned.needsUpdate = true;
      return cloned;
    });
    mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
  });
}

function createSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(195, 24, 16);
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Bright CS2 Mediterranean Dust II desert sky gradient!
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#1d5da8');
  grad.addColorStop(0.32, '#5a9ad8');
  grad.addColorStop(0.50, '#bfd9ec');
  grad.addColorStop(0.56, '#f4dfc0');
  grad.addColorStop(1.0, '#d8be96');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  // Bright golden sun halo
  const sg = ctx.createRadialGradient(185, 86, 4, 185, 86, 42);
  sg.addColorStop(0, 'rgba(255,252,235,1)');
  sg.addColorStop(0.35, 'rgba(255,232,175,0.65)');
  sg.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(130, 35, 110, 110);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false });
  return new THREE.Mesh(geo, mat);
}

export const Strike3DViewport: React.FC<Strike3DViewportProps> = ({
  stateRef,
  localPlayerId,
  spectateIndex = 0,
  quality,
  fov,
  onPointerLockChange,
  onCanvasReady,
  onAssetsLoaded,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const qualityRef = useRef(quality);
  const fovRef = useRef(fov);
  const localIdRef = useRef(localPlayerId);
  const spectateIdxRef = useRef(spectateIndex);
  const callbacksRef = useRef({ onPointerLockChange, onCanvasReady, onAssetsLoaded });

  useEffect(() => {
    qualityRef.current = quality;
  }, [quality]);
  useEffect(() => {
    fovRef.current = fov;
  }, [fov]);
  useEffect(() => {
    localIdRef.current = localPlayerId;
  }, [localPlayerId]);
  useEffect(() => {
    spectateIdxRef.current = spectateIndex;
  }, [spectateIndex]);
  useEffect(() => {
    callbacksRef.current = { onPointerLockChange, onCanvasReady, onAssetsLoaded };
  }, [onPointerLockChange, onCanvasReady, onAssetsLoaded]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const preset = QUALITY_PRESETS[qualityRef.current];

    const renderer = new THREE.WebGLRenderer({
      antialias: qualityRef.current === 'high',
      powerPreference: 'high-performance',
    });
    const gpuTier = detectGpuTier(renderer.getContext());
    const effectiveShadowSize = gpuTier === 'low' ? 0 : preset.shadowSize;
    const initialDpr = Math.min(
      window.devicePixelRatio || 1,
      gpuTier === 'low' ? Math.min(0.88, preset.dpr) : preset.dpr,
    );
    renderer.setPixelRatio(initialDpr);
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    renderer.shadowMap.enabled = effectiveShadowSize > 0;
    renderer.shadowMap.type =
      gpuTier === 'high' && qualityRef.current === 'high' ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.autoClear = false;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    callbacksRef.current.onCanvasReady?.(renderer.domElement);

    const handleLockChange = () => {
      callbacksRef.current.onPointerLockChange?.(document.pointerLockElement === renderer.domElement);
    };
    document.addEventListener('pointerlockchange', handleLockChange);

    // 1. Main World Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#8cbce4');
    scene.fog = new THREE.Fog('#e6d3b3', 48, preset.fogFar);
    scene.add(createSkyDome());

    const camera = new THREE.PerspectiveCamera(
      fovRef.current,
      (container.clientWidth || 1280) / Math.max(1, container.clientHeight || 720),
      0.08,
      260,
    );

    // Golden CS2 Mediterranean Sunlight + Warm-Cool Sky/Sand Bounce Hemisphere
    const hemi = new THREE.HemisphereLight('#c4e0ff', '#c9a678', 0.92);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff2d4', 2.45);
    sun.position.set(38, 62, 28);
    sun.castShadow = effectiveShadowSize > 0;
    if (effectiveShadowSize > 0) {
      sun.shadow.mapSize.set(effectiveShadowSize, effectiveShadowSize);
    }
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 165;
    sun.shadow.camera.left = -52;
    sun.shadow.camera.right = 52;
    sun.shadow.camera.top = 52;
    sun.shadow.camera.bottom = -52;
    sun.shadow.bias = -0.0006;
    scene.add(sun);

    const perfCtrl = new AdaptivePerfController({
      renderer,
      initialDpr,
      minDpr: 0.56,
      maxDpr: initialDpr,
      shadowLights: [sun],
      shadowIntervalFrames: gpuTier === 'high' ? 2 : 4,
    });

    // Subtle warm bounce inside B-Tunnels (skip extra dynamic point lights on low-end GPUs)
    if (gpuTier !== 'low') {
      const bTunnelLight1 = new THREE.PointLight('#ffbf6b', 4.5, 16);
      bTunnelLight1.position.set(-29, 5.6, 6);
      scene.add(bTunnelLight1);
      const bTunnelLight2 = new THREE.PointLight('#ffbf6b', 4.5, 16);
      bTunnelLight2.position.set(-29, 5.6, -4);
      scene.add(bTunnelLight2);
    }

    // 2. Separate Depth-Cleared First-Person Viewmodel Scene (weapon NEVER clips walls!)
    const vmScene = new THREE.Scene();
    const vmCamera = new THREE.PerspectiveCamera(64, camera.aspect, 0.02, 12);
    vmScene.add(new THREE.HemisphereLight('#d6e8ff', '#b89468', 1.15));
    const vmSun = new THREE.DirectionalLight('#fff4de', 2.2);
    vmSun.position.set(2.5, 4.0, 2.0);
    vmScene.add(vmSun);
    const vmFlashLight = new THREE.PointLight('#ffaa33', 0, 3.2);
    vmFlashLight.position.set(0.18, -0.08, -0.68);
    vmScene.add(vmFlashLight);

    const vmRig = new THREE.Group();
    vmScene.add(vmRig);

    // Muzzle flash billboard sprite inside viewmodel
    const flashGeo = new THREE.OctahedronGeometry(0.065, 0);
    const flashMat = new THREE.MeshBasicMaterial({ color: '#ffcf5c', transparent: true, opacity: 0.92 });
    const vmFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    vmFlashMesh.visible = false;
    vmRig.add(vmFlashMesh);

    // Asset caches
    const loader = new GLTFLoader();
    const charTemplates: Partial<Record<'ct' | 't', GLTF>> = {};
    const weaponTemplates = new Map<string, GLTF>();
    const armTemplates: Partial<Record<'ct' | 't', GLTF>> = {};
    let c4Template: GLTF | null = null;
    let disposed = false;

    const loadOne = (url: string) =>
      new Promise<GLTF | null>((resolve) => {
        loader.load(
          `${url}?v=4`,
          (gltf) => resolve(gltf),
          undefined,
          () => resolve(null),
        );
      });

    // Load Dust II + Characters + Arms + Weapons + Grenades + C4 in parallel!
    Promise.all([
      loadOne('/models/sun-strike/map_dust2.glb').then((g) => {
        if (!g || disposed) return;
        g.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = gpuTier === 'high' && effectiveShadowSize > 0;
            mesh.receiveShadow = effectiveShadowSize > 0;
          }
        });
        scene.add(g.scene);
        renderer.shadowMap.needsUpdate = true;
      }),
      loadOne('/models/sun-strike/char_ct_sas.glb').then((g) => {
        if (g) charTemplates.ct = g;
      }),
      loadOne('/models/sun-strike/char_t_phoenix.glb').then((g) => {
        if (g) charTemplates.t = g;
      }),
      loadOne('/models/sun-strike/weapons/arms_ct.glb').then((g) => {
        if (g) armTemplates.ct = g;
      }),
      loadOne('/models/sun-strike/weapons/arms_t.glb').then((g) => {
        if (g) armTemplates.t = g;
      }),
      loadOne('/models/sun-strike/weapons/item_c4.glb').then((g) => {
        if (g) c4Template = g;
      }),
      ...ALL_WEAPON_IDS.map((wid) =>
        loadOne(WEAPONS[wid].modelFile).then((g) => {
          if (g) weaponTemplates.set(wid, g);
        }),
      ),
      ...ALL_GRENADE_IDS.map((gid) =>
        loadOne(GRENADES[gid].modelFile).then((g) => {
          if (g) weaponTemplates.set(`gren_${gid}`, g);
        }),
      ),
    ]).then(() => {
      if (!disposed) callbacksRef.current.onAssetsLoaded?.();
    });

    // Dynamic world entity pools
    const remoteRigs = new Map<string, RemoteRigEntry>();
    const smokeMeshes = new Map<string, THREE.Group>();
    const fireMeshes = new Map<string, THREE.Group>();
    const grenadeMeshes = new Map<string, THREE.Object3D>();
    const droppedMeshes = new Map<string, THREE.Object3D>();
    let plantedC4Group: THREE.Group | null = null;
    let plantedC4Light: THREE.PointLight | null = null;

    const tracers: TracerItem[] = [];
    const casings: CasingItem[] = [];
    const decals: DecalItem[] = [];
    const particles: ImpactParticle[] = [];
    const bloodPools: BloodPoolItem[] = [];
    let lastProcessedEventId = 0;

    // Shared VFX geometries & materials
    const tracerMat = new THREE.MeshBasicMaterial({ color: '#ffe699', transparent: true, opacity: 0.82 });
    const casingGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.020, 6);
    const casingMat = new THREE.MeshStandardMaterial({ color: '#e6b84c', metalness: 0.9, roughness: 0.25 });
    const decalGeo = new THREE.CircleGeometry(0.055, 8);
    const bloodPoolGeo = new THREE.CircleGeometry(0.58, 18);
    bloodPoolGeo.rotateX(-Math.PI * 0.5);
    const bloodPoolMat = new THREE.MeshBasicMaterial({
      color: '#5a090c',
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    const decalStoneMat = new THREE.MeshBasicMaterial({ color: '#1a1816', side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false });
    const decalWoodMat = new THREE.MeshBasicMaterial({ color: '#2b1e12', side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false });
    const bloodMat = new THREE.MeshBasicMaterial({ color: '#991b1b', transparent: true, opacity: 0.88 });
    const sparkGeo = new THREE.BoxGeometry(0.022, 0.022, 0.055);
    const dustGeo = new THREE.IcosahedronGeometry(0.055, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffdd66', transparent: true, opacity: 0.95 });
    const dustMat = new THREE.MeshBasicMaterial({ color: '#d8c39e', transparent: true, opacity: 0.65 });
    const woodSplinterMat = new THREE.MeshBasicMaterial({ color: '#9a6838', transparent: true, opacity: 0.9 });
    const bloodDropMat = new THREE.MeshBasicMaterial({ color: '#b91c1c', transparent: true, opacity: 0.92 });

    // Current viewmodel & death-cam state
    let vmKey = '';
    let vmWeaponObj: THREE.Object3D | null = null;
    let vmArmsObj: THREE.Object3D | null = null;
    let vmBoltNode: THREE.Object3D | null = null;
    let vmMagNode: THREE.Object3D | null = null;
    let vmMuzzleNode: THREE.Object3D | null = null;
    let vmBoltBaseZ = 0;
    let vmMagBaseY = 0;
    let vmRecoil = 0;
    let vmRecoilRoll = 0;
    let vmSlash = 0;
    let vmStab = 0;
    let vmFlashTimer = 0;
    let lastLocalShotAt = 0;
    let lastLocalAltAt = 0;
    let lastLocalSwitchedAt = -1;
    let vmDrawProgress = 1;
    let walkBobPhase = 0;
    let smoothEyeY = 1.60;
    let wasGrounded = true;
    let landingDip = 0;
    let prevCamYaw = 0;
    let prevCamPitch = 0;
    let vmSwayX = 0;
    let vmSwayY = 0;
    let localDeathRollDir = 1;
    let localWasAlive = true;
    const tmpMuzzlePos = new THREE.Vector3();

    const spawnBloodPool = (x: number, y: number, z: number, now: number) => {
      if (bloodPools.length >= 16) {
        const old = bloodPools.shift()!;
        scene.remove(old.mesh);
      }
      const m = new THREE.Mesh(bloodPoolGeo, bloodPoolMat);
      m.position.set(x, y + 0.025, z);
      m.scale.setScalar(0.15);
      scene.add(m);
      bloodPools.push({ mesh: m, targetScale: 0.78 + Math.random() * 0.55, expiresAt: now + 35 });
    };

    const spawnImpactBurst = (x: number, y: number, z: number, surface: string | undefined, now: number) => {
      const count = surface === 'flesh' ? 7 : surface === 'metal' ? 6 : 5;
      const mat =
        surface === 'flesh'
          ? bloodDropMat
          : surface === 'metal'
            ? sparkMat
            : surface === 'wood'
              ? woodSplinterMat
              : dustMat;
      const geo = surface === 'stone' || !surface ? dustGeo : sparkGeo;
      for (let i = 0; i < count; i++) {
        if (particles.length >= 64) {
          const old = particles.shift()!;
          scene.remove(old.mesh);
        }
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        const speed = surface === 'metal' ? 4.5 : surface === 'flesh' ? 2.6 : 1.9;
        const life = surface === 'stone' ? 0.36 : 0.24;
        m.scale.setScalar(surface === 'stone' ? 0.8 + Math.random() * 0.7 : 0.7 + Math.random() * 0.6);
        scene.add(m);
        particles.push({
          mesh: m,
          vx: (Math.random() - 0.5) * speed * 2,
          vy: (Math.random() * 0.8 + 0.15) * speed,
          vz: (Math.random() - 0.5) * speed * 2,
          gravity: surface === 'stone' ? 1.8 : 11.5,
          grow: surface === 'stone' ? 2.8 : -0.8,
          expiresAt: now + life,
          maxLife: life,
        });
      }
    };

    const spawnTracer = (sx: number, sy: number, sz: number, ex: number, ey: number, ez: number, now: number) => {
      const a = new THREE.Vector3(sx, sy, sz);
      const b = new THREE.Vector3(ex, ey, ez);
      const dist = a.distanceTo(b);
      if (dist < 0.4) return;
      const geo = new THREE.CylinderGeometry(0.008, 0.008, Math.min(dist, 42), 4);
      geo.rotateX(Math.PI * 0.5);
      const m = new THREE.Mesh(geo, tracerMat);
      m.position.copy(a).lerp(b, 0.5);
      m.lookAt(b);
      scene.add(m);
      tracers.push({ mesh: m, expiresAt: now + 0.08 });
    };

    const spawnDecal = (x: number, y: number, z: number, surface: string | undefined, now: number) => {
      const mat = surface === 'flesh' ? bloodMat : surface === 'wood' ? decalWoodMat : decalStoneMat;
      const m = new THREE.Mesh(decalGeo, mat);
      m.position.set(x, y, z);
      m.lookAt(camera.position);
      scene.add(m);
      decals.push({ mesh: m, expiresAt: now + 18 });
      const cap = QUALITY_PRESETS[qualityRef.current].maxDecals;
      while (decals.length > cap) {
        const old = decals.shift()!;
        scene.remove(old.mesh);
      }
    };

    const spawnCasing = (p: StrikePlayer, now: number) => {
      const cap = QUALITY_PRESETS[qualityRef.current].maxCasings;
      if (casings.length >= cap) {
        const old = casings.shift()!;
        scene.remove(old.mesh);
      }
      const m = new THREE.Mesh(casingGeo, casingMat);
      const rightX = Math.cos(p.yaw);
      const rightZ = -Math.sin(p.yaw);
      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      m.position.set(
        p.x + rightX * 0.25 + fwdX * 0.35,
        p.y + getEyeHeight(p.crouching) - 0.14,
        p.z + rightZ * 0.25 + fwdZ * 0.35,
      );
      scene.add(m);
      casings.push({
        mesh: m,
        vx: rightX * (2.2 + Math.random()) + (Math.random() - 0.5) * 0.6,
        vy: 1.6 + Math.random() * 0.9,
        vz: rightZ * (2.2 + Math.random()) + (Math.random() - 0.5) * 0.6,
        expiresAt: now + 2.2,
      });
    };

    const ensureViewmodel = (local: StrikePlayer) => {
      const activeId =
        local.activeSlot === 'primary' && local.primary
          ? local.primary
          : local.activeSlot === 'secondary' && local.secondary
            ? local.secondary
            : local.activeSlot === 'grenade'
              ? `gren_${local.activeGrenade}`
              : local.activeSlot === 'c4'
                ? 'c4'
                : 'knife';
      const skinId: SkinId =
        local.activeSlot === 'primary' || local.activeSlot === 'secondary' || local.activeSlot === 'knife'
          ? (local.equippedSkins[activeId as WeaponId] ?? 'default')
          : 'default';
      const nextKey = `${local.team}:${activeId}:${skinId}`;
      if (nextKey === vmKey) return;

      const wepTpl = activeId === 'c4' ? c4Template : weaponTemplates.get(activeId);
      const armTpl = armTemplates[local.team];
      if (!wepTpl) return;

      vmKey = nextKey;
      if (vmWeaponObj) vmRig.remove(vmWeaponObj);
      if (vmArmsObj) vmRig.remove(vmArmsObj);
      vmWeaponObj = null;
      vmArmsObj = null;
      vmBoltNode = null;
      vmMagNode = null;
      vmMuzzleNode = null;

      const gun = wepTpl.scene.clone(true);
      if (skinId !== 'default') applySkinToWeapon(gun, skinId);
      // Authentic CS2 weapon-specific FPS viewmodel framing!
      if (activeId === 'c4') {
        gun.scale.setScalar(0.95);
        gun.position.set(0.08, -0.18, -0.34);
        gun.rotation.set(0.55, -0.25, 0.08);
      } else if (activeId.startsWith('gren_')) {
        gun.scale.setScalar(1.05);
        gun.position.set(0.16, -0.16, -0.34);
        gun.rotation.set(0.25, -0.3, 0.1);
      } else if (activeId === 'knife') {
        gun.scale.setScalar(1.12);
        gun.position.set(0.20, -0.15, -0.35);
        gun.rotation.set(0.14, -0.42, -0.18);
      } else if (activeId === 'awp') {
        gun.scale.setScalar(0.84);
        gun.position.set(0.22, -0.175, -0.38);
        gun.rotation.set(0.015, 0.045, 0.0);
      } else if (activeId === 'glock18' || activeId === 'usps' || activeId === 'deagle') {
        gun.scale.setScalar(0.98);
        gun.position.set(0.185, -0.155, -0.35);
        gun.rotation.set(0.02, 0.04, 0.0);
      } else {
        gun.scale.setScalar(0.88);
        gun.position.set(0.205, -0.165, -0.39);
        gun.rotation.set(0.018, 0.048, 0.0);
      }
      vmWeaponObj = gun;
      vmRig.add(gun);

      // Locate articulated Bolt / Slide / Pump, Magazine & MuzzleAnchor for live recoil/flash choreography!
      vmBoltNode = gun.getObjectByName('Bolt') ?? gun.getObjectByName('Slide') ?? gun.getObjectByName('Pump') ?? null;
      vmMagNode = gun.getObjectByName('Magazine') ?? null;
      vmMuzzleNode = gun.getObjectByName('MuzzleAnchor') ?? null;
      vmBoltBaseZ = vmBoltNode ? vmBoltNode.position.z : 0;
      vmMagBaseY = vmMagNode ? vmMagNode.position.y : 0;

      if (armTpl && activeId !== 'c4' && !activeId.startsWith('gren_')) {
        const arms = armTpl.scene.clone(true);
        arms.scale.setScalar(gun.scale.x);
        arms.position.copy(gun.position);
        arms.rotation.copy(gun.rotation);
        vmArmsObj = arms;
        vmRig.add(arms);
      }
    };

    const ensureRemoteRig = (p: StrikePlayer): RemoteRigEntry | null => {
      const existing = remoteRigs.get(p.id);
      if (existing && existing.team === p.team) return existing;
      if (existing) {
        scene.remove(existing.root);
        remoteRigs.delete(p.id);
      }
      const tpl = charTemplates[p.team];
      if (!tpl) return null;

      const clone = SkeletonUtils.clone(tpl.scene) as THREE.Group;
      const bones = new Map<string, THREE.Object3D>();
      const restRots = new Map<string, THREE.Euler>();
      clone.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
        }
        if ((o as THREE.Bone).isBone || o.type === 'Bone') {
          bones.set(o.name, o);
          restRots.set(o.name, o.rotation.clone());
        }
      });
      const mixer = new THREE.AnimationMixer(clone);
      const actions = new Map<string, THREE.AnimationAction>();
      for (const clip of tpl.animations) {
        const act = mixer.clipAction(clip);
        if (clip.name === 'Death') {
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
        }
        actions.set(clip.name, act);
      }
      const idle = actions.get('Idle');
      if (idle) idle.play();

      const weaponAnchor =
        clone.getObjectByName('WeaponSocket') ?? clone.getObjectByName('Hand_R') ?? null;
      const root = new THREE.Group();
      root.add(clone);
      scene.add(root);

      const entry: RemoteRigEntry = {
        root,
        clone,
        mixer,
        actions,
        currentAnim: 'Idle',
        team: p.team,
        weaponAnchor,
        attachedWeaponId: '',
        attachedWeaponObj: null,
        bones,
        restRots,
        wasAlive: p.alive,
        ragdoll: null,
      };
      remoteRigs.set(p.id, entry);
      return entry;
    };

    /** Launch authentic multi-bone 3D CS2 Physics Ragdoll from fatal hit impulse! */
    const startRagdoll = (rig: RemoteRigEntry, p: StrikePlayer) => {
      rig.mixer.stopAllAction();
      const imp = p.deathImpulse ?? {
        x: (Math.random() - 0.5) * 4.0,
        y: 2.2,
        z: (Math.random() - 0.5) * 4.0,
        hitZone: 'chest' as const,
      };
      const vx = Math.max(-11, Math.min(11, imp.x * 0.72 + p.vx * 0.5));
      const vz = Math.max(-11, Math.min(11, imp.z * 0.72 + p.vz * 0.5));
      const vy = Math.max(0.8, Math.min(7.5, imp.y * 0.65 + (p.grounded ? 1.1 : 0.4)));

      // Determine fall direction (shot in front -> falls flat on back; shot in back -> falls face-down!)
      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      const frontDot = vx * fwdX + vz * fwdZ;
      const fallBackward = frontDot <= 0; // bullet going opposite to facing -> fall backward!
      const isHeadshot = imp.hitZone === 'head';
      const targetPitch = fallBackward ? -Math.PI * 0.49 : Math.PI * 0.49;
      const sideSign = Math.random() < 0.5 ? -1 : 1;
      const targetRoll = sideSign * (0.18 + Math.random() * 0.28);

      const joints: RagdollJoint[] = [];
      const addJoint = (name: string, tx: number, ty: number, tz: number, kickX = 0, kickZ = 0) => {
        const b = rig.bones.get(name);
        const rest = rig.restRots.get(name);
        if (!b || !rest) return;
        joints.push({
          bone: b,
          baseRot: rest.clone(),
          rx: b.rotation.x - rest.x,
          ry: b.rotation.y - rest.y,
          rz: b.rotation.z - rest.z,
          vrx: kickX,
          vry: (Math.random() - 0.5) * 2.4,
          vrz: kickZ,
          tx,
          ty,
          tz,
        });
      };

      // Sculpt natural asymmetric CS2 limp ragdoll target joint poses!
      const hsMult = isHeadshot ? 1.65 : 1.0;
      addJoint('Spine', fallBackward ? -0.22 : 0.28, sideSign * 0.14, sideSign * 0.12, (fallBackward ? -3.5 : 3.2) * hsMult, sideSign * 1.8);
      addJoint('Chest', fallBackward ? -0.18 : 0.22, -sideSign * 0.10, sideSign * 0.10, (fallBackward ? -3.8 : 2.8) * hsMult, 0);
      addJoint('Head', (fallBackward ? -0.52 : 0.45) * hsMult, sideSign * 0.55, sideSign * 0.35, (fallBackward ? -9.5 : 6.0) * hsMult, sideSign * 4.5);
      // Arms fling out asymmetrically & splay limp onto Dust II sand!
      addJoint('UpperArm_L', -0.45 + Math.random() * 0.5, 0.25, -0.75 - Math.random() * 0.45, -4.5, -5.2);
      addJoint('Forearm_L', 0.35 + Math.random() * 0.5, 0.1, -0.35, 3.2, -2.5);
      addJoint('UpperArm_R', -0.35 - Math.random() * 0.4, -0.25, 0.65 + Math.random() * 0.55, -3.8, 5.6);
      addJoint('Forearm_R', 0.42 + Math.random() * 0.45, -0.15, 0.35, 2.8, 2.8);
      // Legs buckle at knees & sprawl naturally
      addJoint('Thigh_L', fallBackward ? 0.22 : -0.18, 0.18, -0.22 - Math.random() * 0.2, 2.2, -1.8);
      addJoint('Shin_L', 0.45 + Math.random() * 0.55, 0, 0, 4.5, 0);
      addJoint('Thigh_R', fallBackward ? 0.14 : -0.24, -0.20, 0.24 + Math.random() * 0.25, 1.8, 2.1);
      addJoint('Shin_R', 0.25 + Math.random() * 0.65, 0, 0, 3.6, 0);

      rig.ragdoll = {
        active: true,
        x: rig.root.position.x,
        y: rig.root.position.y,
        z: rig.root.position.z,
        vx,
        vy,
        vz,
        pitch: 0,
        roll: 0,
        yaw: rig.root.rotation.y,
        vPitch: (fallBackward ? -5.8 : 5.8) * (isHeadshot ? 1.25 : 1.0),
        vRoll: sideSign * (1.8 + Math.random() * 1.4),
        vYaw: sideSign * (1.2 + Math.random() * 1.8),
        targetPitch,
        targetRoll,
        bounces: 0,
        bloodSpawned: false,
        elapsed: 0,
        joints,
      };
    };

    const stepRagdoll = (rig: RemoteRigEntry, dt: number, now: number, wingman: boolean) => {
      const rd = rig.ragdoll;
      if (!rd || !rd.active) return;
      rd.elapsed += dt;

      // Gravity & horizontal travel
      rd.vy -= 18.5 * dt;
      let nx = rd.x + rd.vx * dt;
      let ny = rd.y + rd.vy * dt;
      let nz = rd.z + rd.vz * dt;

      // Elastic wall-slap collision against Dust II walls & crates!
      const colliders = getActiveColliders(wingman);
      for (const box of colliders) {
        if (ny + 0.9 < box.y0 || ny > box.y1) continue;
        if (nx > box.x0 - 0.36 && nx < box.x1 + 0.36 && nz > box.z0 - 0.36 && nz < box.z1 + 0.36) {
          const dLeft = Math.abs(nx - (box.x0 - 0.36));
          const dRight = Math.abs(nx - (box.x1 + 0.36));
          const dFront = Math.abs(nz - (box.z0 - 0.36));
          const dBack = Math.abs(nz - (box.z1 + 0.36));
          const m = Math.min(dLeft, dRight, dFront, dBack);
          if (m === dLeft || m === dRight) {
            nx = m === dLeft ? box.x0 - 0.38 : box.x1 + 0.38;
            rd.vx = -rd.vx * 0.35;
          } else {
            nz = m === dFront ? box.z0 - 0.38 : box.z1 + 0.38;
            rd.vz = -rd.vz * 0.35;
          }
          rd.vYaw *= -0.5;
        }
      }
      nx = Math.max(DUST2.bounds.minX + 1.2, Math.min(DUST2.bounds.maxX - 1.2, nx));
      nz = Math.max(DUST2.bounds.minZ + 1.2, Math.min(DUST2.bounds.maxZ - 1.2, nz));

      // Floor / Stair / Ramp contact & bounce damping!
      const floorY = getWalkableFloorY(nx, nz, rd.y, wingman);
      const bodyThickness = 0.14;
      if (ny <= floorY + bodyThickness) {
        ny = floorY + bodyThickness;
        if (Math.abs(rd.vy) > 1.6 && rd.bounces < 2) {
          rd.vy = -rd.vy * 0.26;
          rd.vx *= 0.52;
          rd.vz *= 0.52;
          rd.bounces += 1;
        } else {
          rd.vy = 0;
          const groundDrag = Math.exp(-9.5 * dt);
          rd.vx *= groundDrag;
          rd.vz *= groundDrag;
        }
        if (!rd.bloodSpawned) {
          rd.bloodSpawned = true;
          spawnBloodPool(nx, floorY, nz, now);
        }
      }

      rd.x = nx;
      rd.y = ny;
      rd.z = nz;

      // Angular body fall spring-damper settling flat onto Dust II surface!
      const kAng = 26.0;
      const dAng = 7.2;
      rd.vPitch += ((rd.targetPitch - rd.pitch) * kAng - rd.vPitch * dAng) * dt;
      rd.vRoll += ((rd.targetRoll - rd.roll) * kAng - rd.vRoll * dAng) * dt;
      rd.vYaw *= Math.exp(-5.5 * dt);
      rd.pitch += rd.vPitch * dt;
      rd.roll += rd.vRoll * dt;
      rd.yaw += rd.vYaw * dt;

      rig.root.position.set(rd.x, rd.y, rd.z);
      rig.root.rotation.order = 'YXZ';
      rig.root.rotation.set(rd.pitch, rd.yaw, rd.roll);

      // Step every articulated limb bone spring-damper!
      const kJ = 24.0;
      const dJ = 6.2;
      for (const j of rd.joints) {
        j.vrx += ((j.tx - j.rx) * kJ - j.vrx * dJ) * dt;
        j.vry += ((j.ty - j.ry) * kJ - j.vry * dJ) * dt;
        j.vrz += ((j.tz - j.rz) * kJ - j.vrz * dJ) * dt;
        j.rx += j.vrx * dt;
        j.ry += j.vry * dt;
        j.rz += j.vrz * dt;
        j.bone.rotation.set(j.baseRot.x + j.rx, j.baseRot.y + j.ry, j.baseRot.z + j.rz);
      }

      if (rd.elapsed > 3.6 && Math.hypot(rd.vx, rd.vz) < 0.05 && Math.abs(rd.vy) < 0.05) {
        rd.active = false;
      }
    };

    const resetRigFromRagdoll = (rig: RemoteRigEntry) => {
      rig.ragdoll = null;
      rig.root.rotation.set(0, rig.root.rotation.y, 0);
      for (const [name, rest] of rig.restRots.entries()) {
        const b = rig.bones.get(name);
        if (b) b.rotation.copy(rest);
      }
      const idle = rig.actions.get('Idle');
      if (idle) {
        rig.currentAnim = 'Idle';
        idle.reset().play();
      }
    };

    // Main Render Loop
    let rafId = 0;
    let lastMs = performance.now();
    const tmpLerpPos = new THREE.Vector3();

    const animate = (nowMs: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      if (document.hidden) return;
      perfCtrl.tick(dt);

      const st = stateRef.current;
      if (!st) return;

      const local =
        st.players.find((p) => p.id === localIdRef.current) ??
        st.players.find((p) => p.isLocal) ??
        st.players[0];
      if (!local) return;

      // Track local death moment for 2.1s First-Person CS2 Ragdoll Death Cam before Spectator cut!
      if (localWasAlive && !local.alive) {
        localDeathRollDir = Math.random() < 0.5 ? -1 : 1;
      }
      localWasAlive = local.alive;
      const deathAge = !local.alive ? Math.max(0, st.simTime - local.deathAt) : 0;
      const inDeathCam = !local.alive && deathAge < 2.15;

      // Determine camera owner (alive local -> death cam -> cycleable teammate spectator!)
      const specCandidates = st.players.filter((p) => p.alive && p.team === local.team);
      const allAlive = specCandidates.length > 0 ? specCandidates : st.players.filter((p) => p.alive);
      const camPlayer =
        local.alive || inDeathCam
          ? local
          : allAlive[Math.abs(spectateIdxRef.current) % Math.max(1, allAlive.length)] ?? local;

      // Smooth crouch eye-height transition, jump landing shock dip & AWP zoom FOV!
      const targetEye = getEyeHeight(camPlayer.crouching);
      smoothEyeY += (targetEye - smoothEyeY) * Math.min(1, dt * 15);
      if (camPlayer.grounded && !wasGrounded) {
        landingDip = 0.085;
      }
      wasGrounded = camPlayer.grounded;
      landingDip = Math.max(0, landingDip - dt * 0.48);

      const targetFov =
        camPlayer.alive && camPlayer.scopeLevel === 2
          ? 19
          : camPlayer.alive && camPlayer.scopeLevel === 1
            ? 42
            : fovRef.current;
      if (Math.abs(camera.fov - targetFov) > 0.15) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 18);
        camera.updateProjectionMatrix();
      }

      if (inDeathCam) {
        // Authentic CS2 First-Person Ragdoll Collapse Cam: drops smoothly to floor with head roll & sky/killer tilt!
        const tFall = Math.min(1, deathAge / 0.72);
        const ease = 1 - Math.pow(1 - tFall, 3);
        const imp = local.deathImpulse;
        const drift = ease * 0.35;
        const eyeDrop = 1.56 * (1 - ease) + 0.26 * ease;
        camera.position.set(
          local.x + (imp ? Math.max(-1.2, Math.min(1.2, imp.x * 0.08)) * drift : 0),
          local.y + eyeDrop,
          local.z + (imp ? Math.max(-1.2, Math.min(1.2, imp.z * 0.08)) * drift : 0),
        );
        camera.rotation.order = 'YXZ';
        camera.rotation.set(
          local.pitch + ease * 0.42,
          local.yaw + ease * localDeathRollDir * 0.25,
          ease * localDeathRollDir * 0.85,
        );
      } else {
        // Authentic CS2 Camera Viewpunch Tracking (view_recoil_tracking ≈ 0.52 pitch / 0.45 yaw!)
        const punchPitch = camPlayer.aimPunchPitch ?? 0;
        const punchYaw = camPlayer.aimPunchYaw ?? 0;
        camera.position.set(camPlayer.x, camPlayer.y + smoothEyeY - landingDip, camPlayer.z);
        camera.rotation.order = 'YXZ';
        camera.rotation.set(
          camPlayer.pitch + punchPitch * 0.52,
          camPlayer.yaw + punchYaw * 0.45,
          vmRecoilRoll * 0.018,
        );
      }

      // Process new VFX events (tracers, wall decals, impact sparks/dust/blood, shell casings!)
      for (const ev of st.events) {
        if (ev.id <= lastProcessedEventId) continue;
        lastProcessedEventId = ev.id;
        if (ev.kind === 'shot' && ev.tx !== undefined && ev.ty !== undefined && ev.tz !== undefined) {
          if (ev.weaponId && ev.weaponId !== 'knife') {
            const suppressed =
              ev.suppressed !== undefined ? ev.suppressed : ev.weaponId === 'm4a1s' || ev.weaponId === 'usps';
            if (!suppressed || ev.actorId === camPlayer.id) {
              spawnTracer(ev.x, ev.y - 0.06, ev.z, ev.tx, ev.ty, ev.tz, st.simTime);
            }
            if (ev.surface) {
              spawnDecal(ev.tx, ev.ty, ev.tz, ev.surface, st.simTime);
              spawnImpactBurst(ev.tx, ev.ty, ev.tz, ev.surface, st.simTime);
            }
            const shooter = st.players.find((p) => p.id === ev.actorId);
            if (shooter) spawnCasing(shooter, st.simTime);
          }
        }
      }

      // First-Person Viewmodel Rig & Full CS2 Animation Suite!
      const showVm = camPlayer.alive && camPlayer.scopeLevel === 0;
      vmRig.visible = showVm;
      if (showVm) {
        ensureViewmodel(camPlayer);
        const activeWepId =
          camPlayer.activeSlot === 'primary' && camPlayer.primary
            ? camPlayer.primary
            : camPlayer.activeSlot === 'secondary' && camPlayer.secondary
              ? camPlayer.secondary
              : 'knife';

        // Buttery CS2 Mouse-Turn Weapon Inertia Sway!
        const dYaw = Math.atan2(Math.sin(camPlayer.yaw - prevCamYaw), Math.cos(camPlayer.yaw - prevCamYaw));
        const dPitch = camPlayer.pitch - prevCamPitch;
        prevCamYaw = camPlayer.yaw;
        prevCamPitch = camPlayer.pitch;
        vmSwayX += (Math.max(-0.045, Math.min(0.045, dYaw * 0.45)) - vmSwayX) * Math.min(1, dt * 11);
        vmSwayY += (Math.max(-0.035, Math.min(0.035, -dPitch * 0.35)) - vmSwayY) * Math.min(1, dt * 11);

        // Weapon draw / equip pull-up animation
        if (camPlayer.switchedAt !== lastLocalSwitchedAt) {
          lastLocalSwitchedAt = camPlayer.switchedAt;
          vmDrawProgress = 0;
        }
        vmDrawProgress = Math.min(1, vmDrawProgress + dt * 4.4);
        const drawEase = 1 - Math.pow(1 - vmDrawProgress, 3);
        const drawDropY = (1 - drawEase) * -0.18;
        const drawTiltX = (1 - drawEase) * -0.42;

        if (camPlayer.lastAltActionAt > lastLocalAltAt) {
          lastLocalAltAt = camPlayer.lastAltActionAt;
          if (activeWepId === 'knife') vmStab = 1.0;
        }
        if (camPlayer.lastShotAt > lastLocalShotAt) {
          lastLocalShotAt = camPlayer.lastShotAt;
          if (activeWepId === 'knife') {
            if (vmStab < 0.5) vmSlash = 1.0;
          } else {
            vmRecoil = 1.0;
            vmRecoilRoll = (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6);
            vmFlashTimer = 0.048;
          }
        }
        vmRecoil = Math.max(0, vmRecoil - dt * 9.2);
        vmRecoilRoll *= Math.exp(-14 * dt);
        vmSlash = Math.max(0, vmSlash - dt * 4.5);
        vmStab = Math.max(0, vmStab - dt * 2.8);
        vmFlashTimer = Math.max(0, vmFlashTimer - dt);

        const speed = Math.hypot(camPlayer.vx, camPlayer.vz);
        if (camPlayer.grounded && speed > 0.4) {
          walkBobPhase += dt * (camPlayer.walking ? 6.5 : 10.5);
        }
        const bobX = Math.sin(walkBobPhase) * 0.009 * Math.min(1, speed / 4.5);
        const bobY = Math.abs(Math.cos(walkBobPhase)) * 0.007 * Math.min(1, speed / 4.5);

        // Multi-Phase CS2 Reload Choreography (0-30% eject mag -> 30-70% slap mag in -> 70-100% bolt rack!)
        const isReloading = camPlayer.reloadingUntil > st.simTime;
        const wepDef = WEAPONS[activeWepId];
        const reloadFrac =
          isReloading && wepDef.reloadSec > 0
            ? Math.max(0, Math.min(1, 1 - (camPlayer.reloadingUntil - st.simTime) / wepDef.reloadSec))
            : 0;
        let reloadDip = 0;
        let reloadTilt = 0;
        let magDropOffset = 0;
        let reloadBoltPull = 0;
        if (isReloading) {
          if (reloadFrac < 0.28) {
            const p = reloadFrac / 0.28;
            reloadDip = -0.06 * p;
            reloadTilt = 0.52 * p;
            magDropOffset = 0.14 * p;
          } else if (reloadFrac < 0.68) {
            const p = (reloadFrac - 0.28) / 0.40;
            reloadDip = -0.06 + Math.sin(p * Math.PI) * -0.03;
            reloadTilt = 0.52;
            magDropOffset = 0.14 * (1 - p);
          } else {
            const p = (reloadFrac - 0.68) / 0.32;
            reloadDip = -0.06 * (1 - p);
            reloadTilt = 0.52 * (1 - p);
            reloadBoltPull = Math.sin(p * Math.PI) * 0.055;
          }
        }

        // Silencer Unscrew / Screw Animation (`silencerToggleUntil`)
        const togglingSilencer = (camPlayer.silencerToggleUntil ?? 0) > st.simTime;
        const silPhase = togglingSilencer ? Math.sin(((camPlayer.silencerToggleUntil - st.simTime) / 0.85) * Math.PI) : 0;

        // C4 Keypad Typing Animation (`plantingProgress > 0`)
        const planting = camPlayer.plantingProgress > 0;
        const plantBob = planting ? Math.abs(Math.sin(st.simTime * 14)) * 0.014 : 0;

        // Inspect (`F`) — Continuous CS2 Karambit Finger-Ring Spin vs Rifle Tilt Inspect!
        const inspecting = camPlayer.inspectUntil > st.simTime;
        const inspectRem = inspecting ? camPlayer.inspectUntil - st.simTime : 0;
        const isKnife = activeWepId === 'knife';
        const inspectYaw = inspecting ? (isKnife ? 0.35 : Math.sin(inspectRem * 2.4) * 0.72) : 0;
        const inspectRoll = inspecting ? (isKnife ? inspectRem * 12.5 : Math.sin(inspectRem * 2.4) * 0.38) : 0;

        // Karambit Left-Click Slash Arc vs Right-Click Heavy Backstab Forward Thrust!
        const slashArc = Math.sin(vmSlash * Math.PI);
        const stabArc = Math.sin(vmStab * Math.PI);
        const slashX = -slashArc * 0.19 - stabArc * 0.06;
        const slashY = -slashArc * 0.07 + stabArc * 0.03;
        const slashZ = -slashArc * 0.11 - stabArc * 0.26;

        const kickScale = activeWepId === 'awp' || activeWepId === 'nova' ? 1.45 : activeWepId === 'deagle' ? 1.3 : 1.0;
        vmRig.position.set(
          bobX + vmSwayX + slashX - silPhase * 0.06,
          -bobY + vmSwayY - landingDip * 0.32 + drawDropY + reloadDip + slashY + plantBob - silPhase * 0.05 + vmRecoil * 0.016 * kickScale,
          slashZ + vmRecoil * 0.068 * kickScale,
        );
        vmRig.rotation.set(
          drawTiltX + vmRecoil * 0.16 * kickScale - reloadTilt * 0.45 - slashArc * 0.45 - stabArc * 0.28 + silPhase * 0.42 + (planting ? 0.22 : 0),
          inspectYaw + slashArc * 0.75 + silPhase * 0.55,
          reloadTilt + inspectRoll + vmRecoilRoll * 0.055 - vmSwayX * 1.4 - slashArc * 0.55 - stabArc * 0.35 + silPhase * 0.3,
        );

        if (vmBoltNode) {
          vmBoltNode.position.z =
            vmBoltBaseZ + Math.max(vmRecoil * (activeWepId === 'nova' ? 0.085 : 0.048), reloadBoltPull);
        }
        if (vmMagNode) {
          vmMagNode.position.y = vmMagBaseY - magDropOffset;
        }

        const isSilencedNow =
          (activeWepId === 'm4a1s' || activeWepId === 'usps') && (camPlayer.silencerAttached ?? true);
        const showFlash = vmFlashTimer > 0 && activeWepId !== 'knife' && !isSilencedNow;
        vmFlashMesh.visible = showFlash;
        vmFlashLight.intensity = showFlash ? 7.5 : 0;
        if (showFlash) {
          if (vmMuzzleNode && vmWeaponObj) {
            vmWeaponObj.updateMatrixWorld(true);
            vmMuzzleNode.getWorldPosition(tmpMuzzlePos);
            vmRig.worldToLocal(tmpMuzzlePos);
            vmFlashMesh.position.copy(tmpMuzzlePos);
          } else {
            vmFlashMesh.position.set(0.19, -0.10, -0.78);
          }
          vmFlashMesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
          vmFlashMesh.scale.setScalar((activeWepId === 'awp' || activeWepId === 'nova' ? 1.35 : 0.78) + Math.random() * 0.65);
        }
      }

      // Sync Remote Players / Bots (Living Rig Animations + LIVE 3D PHYSICS RAGDOLLS ON DEATH!)
      const activeIds = new Set<string>();
      const isWingman = st.mode === 'wingman';
      for (const p of st.players) {
        if (p.id === camPlayer.id && (p.alive || inDeathCam)) continue;
        activeIds.add(p.id);
        const rig = ensureRemoteRig(p);
        if (!rig) continue;

        // Detect Alive <-> Dead transitions for real multi-bone 3D Ragdoll physics!
        if (rig.wasAlive && !p.alive) {
          startRagdoll(rig, p);
        } else if (!rig.wasAlive && p.alive) {
          resetRigFromRagdoll(rig);
          rig.root.position.set(p.x, p.y, p.z);
        }
        rig.wasAlive = p.alive;

        if (!p.alive) {
          if (rig.ragdoll) {
            stepRagdoll(rig, dt, st.simTime, isWingman);
          }
        } else {
          // Smooth interpolation for living remote players/bots
          tmpLerpPos.set(p.x, p.y, p.z);
          rig.root.position.lerp(tmpLerpPos, Math.min(1, dt * 18));
          rig.root.rotation.order = 'YXZ';
          rig.root.rotation.set(0, p.yaw + Math.PI, 0);

          const targetAnim = p.plantingProgress > 0 || p.defusingProgress > 0 ? 'CrouchIdle' : p.lastAnim;
          if (targetAnim !== rig.currentAnim) {
            const prevAct = rig.actions.get(rig.currentAnim);
            const nextAct = rig.actions.get(targetAnim) ?? rig.actions.get('Idle');
            if (prevAct && prevAct !== nextAct) prevAct.fadeOut(0.12);
            if (nextAct) nextAct.reset().fadeIn(0.12).play();
            rig.currentAnim = targetAnim;
          }
          rig.mixer.update(dt);
        }

        // Attach visible 3rd-person weapon to character's right-hand WeaponSocket!
        const wepKey =
          p.activeSlot === 'primary' && p.primary
            ? p.primary
            : p.activeSlot === 'secondary' && p.secondary
              ? p.secondary
              : 'knife';
        if (rig.weaponAnchor && rig.attachedWeaponId !== wepKey) {
          if (rig.attachedWeaponObj) rig.weaponAnchor.remove(rig.attachedWeaponObj);
          const tpl = weaponTemplates.get(wepKey);
          if (tpl) {
            const wObj = tpl.scene.clone(true);
            wObj.scale.setScalar(0.92);
            wObj.rotation.set(Math.PI * 0.5, 0, Math.PI);
            rig.weaponAnchor.add(wObj);
            rig.attachedWeaponObj = wObj;
            rig.attachedWeaponId = wepKey;
          }
        }
        if (rig.attachedWeaponObj) rig.attachedWeaponObj.visible = p.alive;
      }
      for (const [id, rig] of remoteRigs.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(rig.root);
          remoteRigs.delete(id);
        }
      }

      // Sync CS2 Volumetric Smoke Clouds (multi-layered soft expanding billows!)
      const activeSmokeIds = new Set(st.smokes.map((s) => s.id));
      for (const sm of st.smokes) {
        let grp = smokeMeshes.get(sm.id);
        if (!grp) {
          grp = new THREE.Group();
          const puffMat = new THREE.MeshStandardMaterial({
            color: '#c9ccd1',
            roughness: 0.98,
            metalness: 0.0,
            transparent: true,
            opacity: 0.90,
          });
          const offsets = [
            [0, 1.1, 0, 1.8],
            [1.3, 0.9, 0.8, 1.4],
            [-1.3, 1.0, -0.7, 1.45],
            [0.8, 1.5, -1.2, 1.35],
            [-0.9, 1.6, 1.1, 1.35],
            [0, 2.2, 0.1, 1.3],
          ];
          for (const [ox, oy, oz, r] of offsets) {
            const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), puffMat);
            puff.position.set(ox, oy, oz);
            grp.add(puff);
          }
          grp.position.set(sm.x, sm.y, sm.z);
          scene.add(grp);
          smokeMeshes.set(sm.id, grp);
        }
        const age = st.simTime - sm.createdAt;
        const remain = sm.expiresAt - st.simTime;
        const bloom = Math.min(1, age / 0.85) * Math.min(1, remain / 1.5);
        grp.scale.setScalar(Math.max(0.05, bloom));
        grp.rotation.y += dt * 0.12;
      }
      for (const [id, grp] of smokeMeshes.entries()) {
        if (!activeSmokeIds.has(id)) {
          scene.remove(grp);
          smokeMeshes.delete(id);
        }
      }

      // Sync Molotov Fire Pools
      const activeFireIds = new Set(st.fires.map((f) => f.id));
      for (const fi of st.fires) {
        let grp = fireMeshes.get(fi.id);
        if (!grp) {
          grp = new THREE.Group();
          const disc = new THREE.Mesh(
            new THREE.CircleGeometry(fi.radius, 18),
            new THREE.MeshBasicMaterial({ color: '#ff5500', transparent: true, opacity: 0.65, side: THREE.DoubleSide }),
          );
          disc.rotation.x = -Math.PI * 0.5;
          disc.position.y = 0.04;
          grp.add(disc);
          const fMat = new THREE.MeshBasicMaterial({ color: '#ff9922', transparent: true, opacity: 0.8 });
          for (let k = 0; k < 7; k++) {
            const a = (k / 7) * Math.PI * 2;
            const r = k === 0 ? 0 : fi.radius * 0.55;
            const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.05, 6), fMat);
            cone.position.set(Math.cos(a) * r, 0.45, Math.sin(a) * r);
            grp.add(cone);
          }
          const fl = new THREE.PointLight('#ff6611', 5, 8);
          fl.position.y = 0.8;
          grp.add(fl);
          grp.position.set(fi.x, fi.y, fi.z);
          scene.add(grp);
          fireMeshes.set(fi.id, grp);
        }
        grp.children.forEach((ch, idx) => {
          if (idx >= 1 && idx <= 7) {
            ch.scale.y = 0.75 + Math.sin(st.simTime * 16 + idx * 1.7) * 0.35;
          }
        });
      }
      for (const [id, grp] of fireMeshes.entries()) {
        if (!activeFireIds.has(id)) {
          scene.remove(grp);
          fireMeshes.delete(id);
        }
      }

      // Sync Thrown Grenades in flight
      const activeGrenIds = new Set(st.grenades.map((g) => g.id));
      for (const g of st.grenades) {
        let obj = grenadeMeshes.get(g.id);
        if (!obj) {
          const tpl = weaponTemplates.get(`gren_${g.kind}`);
          obj = tpl
            ? tpl.scene.clone(true)
            : new THREE.Mesh(new THREE.SphereGeometry(0.08), new THREE.MeshStandardMaterial({ color: GRENADES[g.kind].color }));
          obj.scale.setScalar(1.35);
          scene.add(obj);
          grenadeMeshes.set(g.id, obj);
        }
        obj.position.set(g.x, g.y, g.z);
        obj.rotation.x += dt * 7;
        obj.rotation.z += dt * 5;
      }
      for (const [id, obj] of grenadeMeshes.entries()) {
        if (!activeGrenIds.has(id)) {
          scene.remove(obj);
          grenadeMeshes.delete(id);
        }
      }

      // Sync Physical Dropped Weapons with mid-air spin & Dust II bounce!
      const activeDropIds = new Set(st.droppedWeapons.map((d) => d.id));
      for (const dw of st.droppedWeapons) {
        let obj = droppedMeshes.get(dw.id);
        if (!obj) {
          const tpl = dw.weaponId === 'c4' ? c4Template : weaponTemplates.get(dw.weaponId);
          if (tpl) {
            obj = tpl.scene.clone(true);
            if (dw.skinId && dw.skinId !== 'default') applySkinToWeapon(obj, dw.skinId);
            obj.rotation.set(0, dw.yaw ?? 0, Math.PI * 0.5);
            scene.add(obj);
            droppedMeshes.set(dw.id, obj);
          }
        }
        if (obj) {
          obj.position.set(dw.x, dw.y, dw.z);
          if (!dw.settled) {
            obj.rotation.y = dw.yaw ?? 0;
            obj.rotation.x += dt * 6.5;
          } else {
            obj.rotation.x *= Math.exp(-10 * dt);
            obj.rotation.z = Math.PI * 0.5;
          }
        }
      }
      for (const [id, obj] of droppedMeshes.entries()) {
        if (!activeDropIds.has(id)) {
          scene.remove(obj);
          droppedMeshes.delete(id);
        }
      }

      // Sync Planted C4 + Pulsing Red Warning Light
      if (st.c4) {
        if (!plantedC4Group && c4Template) {
          plantedC4Group = new THREE.Group();
          const c4m = c4Template.scene.clone(true);
          c4m.scale.setScalar(1.25);
          plantedC4Group.add(c4m);
          plantedC4Light = new THREE.PointLight('#ff1100', 3.5, 5);
          plantedC4Light.position.set(0, 0.18, 0);
          plantedC4Group.add(plantedC4Light);
          scene.add(plantedC4Group);
        }
        if (plantedC4Group && plantedC4Light) {
          plantedC4Group.position.set(st.c4.x, st.c4.y, st.c4.z);
          const rem = Math.max(0.5, st.c4.explodeAt - st.simTime);
          const freq = rem < 5 ? 16 : rem < 12 ? 9 : 4;
          plantedC4Light.intensity = Math.sin(st.simTime * freq) > 0.35 ? 6.0 : 0.2;
        }
      } else if (plantedC4Group) {
        scene.remove(plantedC4Group);
        plantedC4Group = null;
        plantedC4Light = null;
      }

      // Step Tracers, Casings & Decals
      for (let i = tracers.length - 1; i >= 0; i--) {
        if (st.simTime >= tracers[i].expiresAt) {
          scene.remove(tracers[i].mesh);
          tracers[i].mesh.geometry.dispose();
          tracers.splice(i, 1);
        }
      }
      for (let i = casings.length - 1; i >= 0; i--) {
        const c = casings[i];
        if (st.simTime >= c.expiresAt) {
          scene.remove(c.mesh);
          casings.splice(i, 1);
          continue;
        }
        c.vy -= 14 * dt;
        c.mesh.position.x += c.vx * dt;
        c.mesh.position.y += c.vy * dt;
        c.mesh.position.z += c.vz * dt;
        c.mesh.rotation.x += dt * 12;
        c.mesh.rotation.z += dt * 9;
      }
      for (let i = decals.length - 1; i >= 0; i--) {
        if (st.simTime >= decals[i].expiresAt) {
          scene.remove(decals[i].mesh);
          decals.splice(i, 1);
        }
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        if (st.simTime >= pt.expiresAt) {
          scene.remove(pt.mesh);
          particles.splice(i, 1);
          continue;
        }
        pt.vy -= pt.gravity * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        pt.mesh.rotation.x += dt * 10;
        pt.mesh.rotation.y += dt * 8;
        if (pt.grow !== 0) {
          const s = Math.max(0.05, pt.mesh.scale.x + pt.grow * dt);
          pt.mesh.scale.setScalar(s);
        }
      }

      for (let i = bloodPools.length - 1; i >= 0; i--) {
        const bp = bloodPools[i];
        if (st.simTime >= bp.expiresAt) {
          scene.remove(bp.mesh);
          bloodPools.splice(i, 1);
          continue;
        }
        const curS = bp.mesh.scale.x;
        if (curS < bp.targetScale) {
          bp.mesh.scale.setScalar(Math.min(bp.targetScale, curS + dt * 0.65));
        }
      }

      // Render Pass 1: World + Shadows
      renderer.clear();
      renderer.render(scene, camera);
      // Render Pass 2: Crisp First-Person Viewmodel on top (zero wall clipping!)
      if (showVm) {
        renderer.clearDepth();
        renderer.render(vmScene, vmCamera);
      }
    };

    rafId = window.requestAnimationFrame(animate);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 1280;
      const h = Math.max(1, container.clientHeight || 720);
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      vmCamera.aspect = w / h;
      vmCamera.updateProjectionMatrix();
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('pointerlockchange', handleLockChange);
      callbacksRef.current.onCanvasReady?.(null);
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-slate-950 select-none"
    />
  );
};
