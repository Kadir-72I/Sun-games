import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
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
  quality: GraphicsQuality;
  fov: number;
  onPointerLockChange?: (locked: boolean) => void;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
  onAssetsLoaded?: () => void;
}

interface RemoteRigEntry {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  currentAnim: string;
  team: 'ct' | 't';
  weaponAnchor: THREE.Object3D | null;
  attachedWeaponId: string;
  attachedWeaponObj: THREE.Object3D | null;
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

const QUALITY_PRESETS: Record<
  GraphicsQuality,
  { dpr: number; shadowSize: number; maxDecals: number; maxCasings: number; fogFar: number }
> = {
  low: { dpr: 1, shadowSize: 512, maxDecals: 16, maxCasings: 12, fogFar: 115 },
  medium: { dpr: 1.4, shadowSize: 1024, maxDecals: 36, maxCasings: 24, fogFar: 145 },
  high: { dpr: 1.85, shadowSize: 2048, maxDecals: 64, maxCasings: 40, fogFar: 185 },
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
    callbacksRef.current = { onPointerLockChange, onCanvasReady, onAssetsLoaded };
  }, [onPointerLockChange, onCanvasReady, onAssetsLoaded]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const preset = QUALITY_PRESETS[qualityRef.current];

    const renderer = new THREE.WebGLRenderer({
      antialias: qualityRef.current !== 'low',
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.dpr));
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
    sun.castShadow = true;
    sun.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 165;
    sun.shadow.camera.left = -52;
    sun.shadow.camera.right = 52;
    sun.shadow.camera.top = 52;
    sun.shadow.camera.bottom = -52;
    sun.shadow.bias = -0.0006;
    scene.add(sun);

    // Subtle warm bounce inside B-Tunnels
    const bTunnelLight1 = new THREE.PointLight('#ffbf6b', 4.5, 16);
    bTunnelLight1.position.set(-29, 5.6, 6);
    scene.add(bTunnelLight1);
    const bTunnelLight2 = new THREE.PointLight('#ffbf6b', 4.5, 16);
    bTunnelLight2.position.set(-29, 5.6, -4);
    scene.add(bTunnelLight2);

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
          `${url}?v=2`,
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
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        scene.add(g.scene);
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
    let lastProcessedEventId = 0;

    // Shared VFX geometries & materials
    const tracerMat = new THREE.MeshBasicMaterial({ color: '#ffe699', transparent: true, opacity: 0.78 });
    const casingGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.020, 6);
    const casingMat = new THREE.MeshStandardMaterial({ color: '#e6b84c', metalness: 0.9, roughness: 0.25 });
    const decalGeo = new THREE.CircleGeometry(0.055, 8);
    const decalStoneMat = new THREE.MeshBasicMaterial({ color: '#1a1816', side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false });
    const decalWoodMat = new THREE.MeshBasicMaterial({ color: '#2b1e12', side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false });
    const bloodMat = new THREE.MeshBasicMaterial({ color: '#991b1b', transparent: true, opacity: 0.85 });

    // Current viewmodel state
    let vmKey = '';
    let vmWeaponObj: THREE.Object3D | null = null;
    let vmArmsObj: THREE.Object3D | null = null;
    let vmBoltNode: THREE.Object3D | null = null;
    let vmMagNode: THREE.Object3D | null = null;
    let vmBoltBaseZ = 0;
    let vmMagBaseY = 0;
    let vmRecoil = 0;
    let vmFlashTimer = 0;
    let lastLocalShotAt = 0;
    let walkBobPhase = 0;
    let smoothEyeY = 1.60;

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

      const gun = wepTpl.scene.clone(true);
      if (skinId !== 'default') applySkinToWeapon(gun, skinId);
      // Scale & orient weapon cleanly in CS2 right-hand FPS corner!
      if (activeId === 'c4') {
        gun.scale.setScalar(0.95);
        gun.position.set(0.08, -0.18, -0.34);
        gun.rotation.set(0.55, -0.25, 0.08);
      } else if (activeId.startsWith('gren_')) {
        gun.scale.setScalar(1.05);
        gun.position.set(0.16, -0.16, -0.34);
        gun.rotation.set(0.25, -0.3, 0.1);
      } else if (activeId === 'knife') {
        gun.scale.setScalar(1.05);
        gun.position.set(0.20, -0.16, -0.36);
        gun.rotation.set(0.15, -0.45, -0.22);
      } else {
        const isPistol = activeId === 'glock18' || activeId === 'usps' || activeId === 'deagle';
        gun.scale.setScalar(isPistol ? 0.96 : 0.88);
        gun.position.set(isPistol ? 0.19 : 0.21, isPistol ? -0.16 : -0.17, isPistol ? -0.36 : -0.40);
        gun.rotation.set(0.02, 0.05, 0.0);
      }
      vmWeaponObj = gun;
      vmRig.add(gun);

      // Locate articulated Bolt / Slide / Pump & Magazine for fire/reload choreography!
      vmBoltNode = gun.getObjectByName('Bolt') ?? gun.getObjectByName('Slide') ?? gun.getObjectByName('Pump') ?? null;
      vmMagNode = gun.getObjectByName('Magazine') ?? null;
      vmBoltBaseZ = vmBoltNode ? vmBoltNode.position.z : 0;
      vmMagBaseY = vmMagNode ? vmMagNode.position.y : 0;

      if (armTpl && activeId !== 'c4' && !activeId.startsWith('gren_')) {
        const arms = armTpl.scene.clone(true);
        arms.scale.setScalar(0.88);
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
      clone.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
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
        mixer,
        actions,
        currentAnim: 'Idle',
        team: p.team,
        weaponAnchor,
        attachedWeaponId: '',
        attachedWeaponObj: null,
      };
      remoteRigs.set(p.id, entry);
      return entry;
    };

    // Main Render Loop
    let rafId = 0;
    let lastMs = performance.now();

    const animate = (nowMs: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const st = stateRef.current;
      if (!st) return;

      const local =
        st.players.find((p) => p.id === localIdRef.current) ??
        st.players.find((p) => p.isLocal) ??
        st.players[0];
      if (!local) return;

      // Determine camera owner (spectate alive teammate if local player is dead!)
      const camPlayer = local.alive
        ? local
        : st.players.find((p) => p.alive && p.team === local.team) ??
          st.players.find((p) => p.alive) ??
          local;

      // Smooth crouch eye-height transition & AWP zoom FOV!
      const targetEye = getEyeHeight(camPlayer.crouching);
      smoothEyeY += (targetEye - smoothEyeY) * Math.min(1, dt * 15);
      const targetFov =
        camPlayer.scopeLevel === 2 ? 19 : camPlayer.scopeLevel === 1 ? 42 : fovRef.current;
      if (Math.abs(camera.fov - targetFov) > 0.15) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 18);
        camera.updateProjectionMatrix();
      }

      camera.position.set(camPlayer.x, camPlayer.y + smoothEyeY, camPlayer.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.set(camPlayer.pitch + vmRecoil * 0.045, camPlayer.yaw, 0);

      // Process new VFX events (tracers, wall decals, shell casings!)
      for (const ev of st.events) {
        if (ev.id <= lastProcessedEventId) continue;
        lastProcessedEventId = ev.id;
        if (ev.kind === 'shot' && ev.tx !== undefined && ev.ty !== undefined && ev.tz !== undefined) {
          if (ev.weaponId && ev.weaponId !== 'knife') {
            const suppressed = ev.weaponId === 'm4a1s' || ev.weaponId === 'usps';
            if (!suppressed || ev.actorId === camPlayer.id) {
              spawnTracer(ev.x, ev.y - 0.08, ev.z, ev.tx, ev.ty, ev.tz, st.simTime);
            }
            if (ev.surface) spawnDecal(ev.tx, ev.ty, ev.tz, ev.surface, st.simTime);
            const shooter = st.players.find((p) => p.id === ev.actorId);
            if (shooter) spawnCasing(shooter, st.simTime);
          }
        }
      }

      // First-Person Viewmodel Rig & Animations
      const showVm = camPlayer.alive && camPlayer.scopeLevel === 0;
      vmRig.visible = showVm;
      if (showVm) {
        ensureViewmodel(camPlayer);
        if (camPlayer.lastShotAt > lastLocalShotAt) {
          lastLocalShotAt = camPlayer.lastShotAt;
          vmRecoil = 1.0;
          vmFlashTimer = 0.045;
        }
        vmRecoil = Math.max(0, vmRecoil - dt * 8.5);
        vmFlashTimer = Math.max(0, vmFlashTimer - dt);

        const speed = Math.hypot(camPlayer.vx, camPlayer.vz);
        if (camPlayer.grounded && speed > 0.4) {
          walkBobPhase += dt * (camPlayer.walking ? 6.5 : 10.5);
        }
        const bobX = Math.sin(walkBobPhase) * 0.010 * Math.min(1, speed / 4.5);
        const bobY = Math.abs(Math.cos(walkBobPhase)) * 0.008 * Math.min(1, speed / 4.5);

        // Reload tilt & magazine drop choreography
        const isReloading = camPlayer.reloadingUntil > st.simTime;
        const reloadDip = isReloading ? Math.sin(st.simTime * 5.2) * 0.055 - 0.08 : 0;
        const reloadTilt = isReloading ? 0.45 : 0;

        // Inspect (`F`) 360° show-off spin!
        const inspecting = camPlayer.inspectUntil > st.simTime;
        const inspectYaw = inspecting ? Math.sin((camPlayer.inspectUntil - st.simTime) * 2.4) * 0.65 : 0;
        const inspectRoll = inspecting ? Math.sin((camPlayer.inspectUntil - st.simTime) * 2.4) * 0.35 : 0;

        vmRig.position.set(bobX, -bobY + reloadDip + vmRecoil * 0.014, vmRecoil * 0.055);
        vmRig.rotation.set(vmRecoil * 0.14 - reloadTilt * 0.5, inspectYaw, reloadTilt + inspectRoll);

        if (vmBoltNode) {
          vmBoltNode.position.z = vmBoltBaseZ + vmRecoil * 0.045;
        }
        if (vmMagNode) {
          vmMagNode.position.y = vmMagBaseY - (isReloading ? Math.abs(Math.sin(st.simTime * 3.2)) * 0.12 : 0);
        }

        const activeWepId =
          camPlayer.activeSlot === 'primary' && camPlayer.primary
            ? camPlayer.primary
            : camPlayer.activeSlot === 'secondary' && camPlayer.secondary
              ? camPlayer.secondary
              : 'knife';
        const showFlash = vmFlashTimer > 0 && activeWepId !== 'knife' && activeWepId !== 'm4a1s' && activeWepId !== 'usps';
        vmFlashMesh.visible = showFlash;
        vmFlashLight.intensity = showFlash ? 6.5 : 0;
        if (showFlash) {
          vmFlashMesh.position.set(0.19, -0.10, -0.78);
          vmFlashMesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
          vmFlashMesh.scale.setScalar(0.8 + Math.random() * 0.7);
        }
      }

      // Sync Remote Players / Bots (rigged CT SAS & T Phoenix models + 3rd-person weapons!)
      const activeIds = new Set<string>();
      for (const p of st.players) {
        if (p.id === camPlayer.id) continue;
        activeIds.add(p.id);
        const rig = ensureRemoteRig(p);
        if (!rig) continue;

        // Smooth interpolation for remote entities
        rig.root.position.lerp(new THREE.Vector3(p.x, p.y, p.z), Math.min(1, dt * 18));
        // Characters face +Z on glTF export; yaw=0 in our FPS faces -Z -> rotate by yaw + Math.PI!
        rig.root.rotation.y = p.yaw + Math.PI;

        const targetAnim = !p.alive ? 'Death' : p.lastAnim;
        if (targetAnim !== rig.currentAnim) {
          const prevAct = rig.actions.get(rig.currentAnim);
          const nextAct = rig.actions.get(targetAnim) ?? rig.actions.get('Idle');
          if (prevAct && prevAct !== nextAct) prevAct.fadeOut(0.12);
          if (nextAct) {
            nextAct.reset().fadeIn(0.12).play();
          }
          rig.currentAnim = targetAnim;
        }
        rig.mixer.update(dt);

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

      // Sync Dropped Weapons on the Ground
      const activeDropIds = new Set(st.droppedWeapons.map((d) => d.id));
      for (const dw of st.droppedWeapons) {
        let obj = droppedMeshes.get(dw.id);
        if (!obj) {
          const tpl = dw.weaponId === 'c4' ? c4Template : weaponTemplates.get(dw.weaponId);
          if (tpl) {
            obj = tpl.scene.clone(true);
            if (dw.skinId && dw.skinId !== 'default') applySkinToWeapon(obj, dw.skinId);
            obj.rotation.set(0, 0, Math.PI * 0.5);
            scene.add(obj);
            droppedMeshes.set(dw.id, obj);
          }
        }
        if (obj) obj.position.set(dw.x, dw.y, dw.z);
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
