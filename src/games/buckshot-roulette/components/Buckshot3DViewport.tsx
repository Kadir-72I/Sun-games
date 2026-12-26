import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { AdaptivePerfController, detectGpuTier } from '../../../engine/gpuPerf';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ItemId, PublicBuckshotView, SeatIndex, ShellType } from '../types';
import {
  BuckshotVfxManager,
  drawAuthenticCrtTexture,
  stepItemChoreography,
  type ActiveItemChoreography,
  type PumpCycleState,
  type ShellLoadState,
} from './buckshotChoreography';

export interface CrateQueueEntry {
  slotIndex: number;
  itemId: ItemId;
}

interface Buckshot3DViewportProps {
  view: PublicBuckshotView;
  focusedOppSeat?: SeatIndex;
  localAimDirection: 'neutral' | 'opponent' | 'self';
  aimSelectMode: boolean;
  aimPreviewTarget?: 'none' | 'opponent' | 'self';
  busyAnimating?: boolean;
  ps1Mode?: boolean;
  flashKind: 'none' | 'live' | 'blank' | 'eject';
  ejectedShell: ShellType | null;
  screenShake: boolean;
  canInteract: boolean;
  crateQueue: CrateQueueEntry[];
  lastPlacedCrateItem: { seq: number; slotIndex: number; itemId: ItemId } | null;
  onPullFromCrate: () => void;
  onToggleAimMode: () => void;
  onShootTarget: (targetSeat: SeatIndex) => void;
  onUseItem: (slotIndex: number) => void;
  onStealItem: (oppSlotIndex: number) => void;
  onHoverItem: (info: { itemId: ItemId; slotIndex: number; owner: 'me' | 'opp' } | null) => void;
  onHoverLabel: (label: string | null) => void;
}

const ITEM_MODEL_FILES: Record<ItemId, string> = {
  magnifying_glass: 'item_magnifying_glass.glb',
  hand_saw: 'item_hand_saw.glb',
  drink: 'item_drink.glb',
  medkit: 'item_medkit.glb',
  handcuffs: 'item_handcuffs.glb',
  inverter: 'item_inverter.glb',
  burner_phone: 'item_burner_phone.glb',
  adrenaline: 'item_adrenaline.glb',
  expired_medicine: 'item_expired_medicine.glb',
};

interface InteractiveTag {
  kind: 'shotgun' | 'dealer' | 'my_item' | 'opp_item' | 'crate';
  slotIndex?: number;
  itemId?: ItemId;
}

interface FlyingItemAnim {
  obj: THREE.Object3D;
  start: THREE.Vector3;
  end: THREE.Vector3;
  t: number;
  duration: number;
  slotIndex: number;
}

interface ShotgunRigNodes {
  root: THREE.Group;
  pump: THREE.Object3D | null;
  pumpBaseX: number;
  bolt: THREE.Object3D | null;
  boltBaseX: number;
  trigger: THREE.Object3D | null;
  muzzle: THREE.Object3D | null;
  eject: THREE.Object3D | null;
}

function resolveOppSeat(view: PublicBuckshotView, preferred?: SeatIndex): SeatIndex {
  if (
    preferred !== undefined &&
    preferred !== view.mySeat &&
    view.seats[preferred] &&
    view.seats[preferred].hp > 0
  ) {
    return preferred;
  }
  const alive = view.seats.find((s) => s.seat !== view.mySeat && s.hp > 0);
  if (alive) return alive.seat;
  const other = view.seats.find((s) => s.seat !== view.mySeat);
  return other ? other.seat : ((view.mySeat === 0 ? 1 : 0) as SeatIndex);
}

export const Buckshot3DViewport: React.FC<Buckshot3DViewportProps> = ({
  view,
  focusedOppSeat,
  localAimDirection,
  aimSelectMode,
  aimPreviewTarget = 'none',
  busyAnimating = false,
  ps1Mode = false,
  flashKind,
  ejectedShell,
  screenShake,
  canInteract,
  crateQueue,
  lastPlacedCrateItem,
  onPullFromCrate,
  onToggleAimMode,
  onShootTarget,
  onUseItem,
  onStealItem,
  onHoverItem,
  onHoverLabel,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [loadedModelsCount, setLoadedModelsCount] = useState(0);

  const propsRef = useRef({
    view,
    focusedOppSeat,
    localAimDirection,
    aimSelectMode,
    aimPreviewTarget,
    busyAnimating,
    ps1Mode,
    flashKind,
    ejectedShell,
    screenShake,
    canInteract,
    crateQueue,
    onPullFromCrate,
    onToggleAimMode,
    onShootTarget,
    onUseItem,
    onStealItem,
    onHoverItem,
    onHoverLabel,
  });
  propsRef.current = {
    view,
    focusedOppSeat,
    localAimDirection,
    aimSelectMode,
    aimPreviewTarget,
    busyAnimating,
    ps1Mode,
    flashKind,
    ejectedShell,
    screenShake,
    canInteract,
    crateQueue,
    onPullFromCrate,
    onToggleAimMode,
    onShootTarget,
    onUseItem,
    onStealItem,
    onHoverItem,
    onHoverLabel,
  };

  const sceneSyncRef = useRef<{
    syncDynamicObjects?: () => void;
    triggerEjectShell?: (type: ShellType) => void;
    triggerCrateItemFlight?: (slotIndex: number, itemId: ItemId) => void;
    triggerItemChoreography?: () => void;
    triggerMuzzleBlast?: () => void;
    triggerShellLoadSeq?: (count: number) => void;
    triggerPumpCycle?: () => void;
    applyRenderMode?: () => void;
  }>({});

  const lastPlayedItemSeqRef = useRef<number>(0);
  const lastBlastSeqRef = useRef<number>(0);
  const lastLoadSeqRef = useRef<number>(0);
  const prevCutMaskRef = useRef<number>(0);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060708);
    scene.fog = new THREE.FogExp2(0x070809, 0.095);

    const camera = new THREE.PerspectiveCamera(
      50,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.05,
      30,
    );
    camera.position.set(0, 1.04, 1.66);
    camera.lookAt(0.05, 0.14, -0.18);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const gpuTier = detectGpuTier(renderer.getContext());
    const maxNormalDpr = gpuTier === 'low' ? 1.0 : gpuTier === 'medium' ? 1.25 : 1.5;
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    let perfCtrl: AdaptivePerfController | null = null;

    // Poly Haven darkened industrial reflection map (PMREM IBL for realistic gunmetal, brass & rust sheen!)
    let pmrem: THREE.PMREMGenerator | null = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    let envRT: THREE.WebGLRenderTarget | null = null;
    let envSourceTex: THREE.Texture | null = null;
    let disposed = false;
    const texLoader = new THREE.TextureLoader();
    texLoader.load(
      '/assets/buckshot/room_env.jpg',
      (tex) => {
        if (disposed || !pmrem) {
          tex.dispose();
          return;
        }
        envSourceTex = tex;
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        envRT = pmrem.fromEquirectangular(tex);
        scene.environment = envRT.texture;
        (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.28;
      },
      undefined,
      () => {},
    );

    const applyTextureFilterMode = (root: THREE.Object3D, isPs1: boolean) => {
      root.traverse((child) => {
        if (!(child as THREE.Mesh).isMesh) return;
        const mats = Array.isArray((child as THREE.Mesh).material)
          ? ((child as THREE.Mesh).material as THREE.Material[])
          : [(child as THREE.Mesh).material as THREE.Material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const) {
            const t = std[key];
            if (!t) continue;
            t.magFilter = isPs1 ? THREE.NearestFilter : THREE.LinearFilter;
            t.minFilter = isPs1 ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
            t.anisotropy = isPs1 ? 1 : maxAniso;
            t.needsUpdate = true;
          }
        }
      });
    };

    const applyRenderResolution = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const isPs1 = propsRef.current.ps1Mode;
      const dpr = isPs1 ? 0.56 : Math.min(window.devicePixelRatio || 1, maxNormalDpr);
      renderer.setPixelRatio(dpr);
      perfCtrl?.setTargetBounds(dpr, isPs1 ? 0.52 : 0.72, dpr);
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.imageRendering = isPs1 ? 'pixelated' : 'auto';
      applyTextureFilterMode(scene, isPs1);
    };
    applyRenderResolution();
    renderer.shadowMap.enabled = gpuTier !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    container.appendChild(renderer.domElement);

    // ================= 3-LAYER INDUSTRIAL HORROR LIGHTING =================
    const ambient = new THREE.AmbientLight(0x28231d, 0.34);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0x4c4234, 0x090a0c, 0.36);
    scene.add(hemi);

    // Layer 1: Swinging overhead warm tungsten spotlight (#FFBA6B) + soft PCF shadows
    const overheadSpot = new THREE.SpotLight(0xffba6b, 12.5, 9.2, Math.PI * 0.36, 0.72, 1.32);
    overheadSpot.position.set(0, 1.40, 0.04);
    overheadSpot.target.position.set(0, 0, -0.08);
    overheadSpot.castShadow = gpuTier !== 'low';
    const bsShadowSize = gpuTier === 'high' ? 2048 : 1024;
    overheadSpot.shadow.mapSize.set(bsShadowSize, bsShadowSize);
    overheadSpot.shadow.bias = -0.00015;
    overheadSpot.shadow.normalBias = 0.015;
    scene.add(overheadSpot);
    scene.add(overheadSpot.target);

    // Soft Fresnel-faded smoky volumetric tungsten light cone (ZERO sharp pyramid edges!)
    const volConeGeo = new THREE.ConeGeometry(0.96, 1.44, 28, 1, true);
    const volConeMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xffba6b) },
        uOpacity: { value: 0.13 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float verticalFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
          float fresnel = pow(clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0), 2.6);
          float wisp = 0.88 + 0.12 * sin(vUv.x * 18.84 + uTime * 0.45) * cos(vUv.y * 8.0 - uTime * 0.35);
          float alpha = verticalFade * fresnel * wisp * uOpacity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });
    const volConeMesh = new THREE.Mesh(volConeGeo, volConeMat);
    volConeMesh.position.set(0, -1.72, 0);

    perfCtrl = new AdaptivePerfController({
      renderer,
      initialDpr: Math.min(window.devicePixelRatio || 1, maxNormalDpr),
      minDpr: 0.65,
      maxDpr: Math.min(window.devicePixelRatio || 1, maxNormalDpr),
      shadowLights: [overheadSpot],
      shadowIntervalFrames: gpuTier === 'high' ? 2 : 3,
    });

    // Layer 3: Steeper top-down Rembrandt horror face spot (deep brow & eye socket contrast!) + cool rim
    const dealerFaceSpot = new THREE.SpotLight(0xffc994, 2.25, 3.6, Math.PI * 0.21, 0.86, 1.62);
    dealerFaceSpot.position.set(0, 1.46, -0.52);
    dealerFaceSpot.target.position.set(0, 0.56, -0.80);
    scene.add(dealerFaceSpot);
    scene.add(dealerFaceSpot.target);

    const dealerRimLight = new THREE.PointLight(0x6389ad, 1.75, 3.4, 1.65);
    dealerRimLight.position.set(0, 0.96, -1.32);
    scene.add(dealerRimLight);

    // Layer 2: Right-side emerald green CRT phosphor PointLight (#2CE58B) spilling onto table & right items
    const crtGlow = new THREE.PointLight(0x2ce58b, 1.65, 2.2, 1.85);
    crtGlow.position.set(0.84, 0.24, -0.14);
    scene.add(crtGlow);

    // Crate reveal light
    const crateSpot = new THREE.PointLight(0xfbbf24, 0, 1.6, 1.8);
    crateSpot.position.set(0, 0.44, 0.22);
    scene.add(crateSpot);

    const muzzleLight = new THREE.PointLight(0xff8c24, 0, 3.4, 1.8);
    muzzleLight.position.set(0, 0.22, 0);
    scene.add(muzzleLight);

    // Local short-range spark light strictly beside the severed defibrillator cables (never washes out the room!)
    const wireSparkLight = new THREE.PointLight(0x38d389, 0, 1.1, 2.2);
    wireSparkLight.position.set(0.79, 0.20, -0.20);
    scene.add(wireSparkLight);

    // ================= LIVE CRT MONOCHROME CANVAS TEXTURE =================
    const crtCanvas = document.createElement('canvas');
    crtCanvas.width = 512;
    crtCanvas.height = 320;
    const crtCtx = crtCanvas.getContext('2d');
    const crtTexture = new THREE.CanvasTexture(crtCanvas);
    crtTexture.colorSpace = THREE.SRGBColorSpace;
    crtTexture.flipY = false;
    crtTexture.magFilter = THREE.NearestFilter;
    crtTexture.minFilter = THREE.NearestFilter;
    const crtScreenMat = new THREE.MeshBasicMaterial({ map: crtTexture });

    // ================= SCENE HIERARCHY & VFX =================
    const shotgunPivot = new THREE.Group();
    shotgunPivot.position.set(0, 0.003, -0.02);
    scene.add(shotgunPivot);

    const dealerPivot = new THREE.Group();
    dealerPivot.position.set(0, 0.02, -0.84);
    scene.add(dealerPivot);

    // Dynamic dark worn trenchcoat sleeves bridging DealerShoulderL/R -> DealerHandL/R every frame!
    const sleeveGeo = new THREE.CylinderGeometry(0.056, 0.044, 1.0, 12);
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0x1a1714,
      roughness: 0.92,
      metalness: 0.0,
    });
    const dealerSleeveL = new THREE.Mesh(sleeveGeo, sleeveMat);
    const dealerSleeveR = new THREE.Mesh(sleeveGeo, sleeveMat);
    dealerSleeveL.castShadow = true;
    dealerSleeveR.castShadow = true;
    dealerSleeveL.visible = false;
    dealerSleeveR.visible = false;
    dealerPivot.add(dealerSleeveL, dealerSleeveR);

    const cratePivot = new THREE.Group();
    cratePivot.position.set(0, -0.26, 0.22);
    scene.add(cratePivot);
    const cratePreviewPivot = new THREE.Group();
    cratePreviewPivot.position.set(0, 0.16, 0);
    cratePivot.add(cratePreviewPivot);
    let crateLidPivot: THREE.Object3D | null = null;

    // 3D Cash Briefcase (appears on Double or Nothing / Classic Victory!)
    const briefcasePivot = new THREE.Group();
    briefcasePivot.position.set(0, -0.55, 0.02);
    briefcasePivot.visible = false;
    scene.add(briefcasePivot);
    let briefcaseLidPivot: THREE.Object3D | null = null;

    const myItemsGroup = new THREE.Group();
    const oppItemsGroup = new THREE.Group();
    const rackShellsGroup = new THREE.Group();
    const spentShellsGroup = new THREE.Group();
    const flyingItemsGroup = new THREE.Group();
    const activeItemAnimGroup = new THREE.Group();
    scene.add(
      myItemsGroup,
      oppItemsGroup,
      rackShellsGroup,
      spentShellsGroup,
      flyingItemsGroup,
      activeItemAnimGroup,
    );

    const vfx = new BuckshotVfxManager();
    scene.add(vfx.group);

    const activeFlyingItems: FlyingItemAnim[] = [];
    let activeItemAnim: ActiveItemChoreography | null = null;
    let wireCutCloseupTimer = 0;
    let wireSparkTimer = 0;

    // 3D shell revealed physically inside the open shotgun bolt during Magnifying Glass inspection!
    const peekShellGroup = new THREE.Group();
    peekShellGroup.visible = false;
    shotgunPivot.add(peekShellGroup);
    const peekLight = new THREE.PointLight(0xff4444, 0, 0.55, 2.0);
    peekLight.position.set(-0.02, 0.14, 0.08);
    shotgunPivot.add(peekLight);

    const flyingShellPivot = new THREE.Group();
    flyingShellPivot.visible = false;
    scene.add(flyingShellPivot);
    const flyingState = { active: false, t: 0, vel: new THREE.Vector3(), rot: new THREE.Vector3() };

    const shellLoadState: ShellLoadState = {
      active: false,
      total: 0,
      loaded: 0,
      timer: 0,
      stepInterval: 0.22,
      shellMesh: null,
    };

    const pumpCycle: PumpCycleState = { active: false, t: 0, duration: 0.34 };
    let lampSwingVel = 0;
    let lampSwingAngle = 0;
    let recoilKick = 0;

    // Rig node references populated on GLB load
    let fullShotgunRig: ShotgunRigNodes | null = null;
    let sawedShotgunRig: ShotgunRigNodes | null = null;
    let dealerHeadNode: THREE.Object3D | null = null;
    let dealerJawNode: THREE.Object3D | null = null;
    let dealerShoulderL: THREE.Object3D | null = null;
    let dealerShoulderR: THREE.Object3D | null = null;
    let dealerHandL: THREE.Object3D | null = null;
    let dealerHandR: THREE.Object3D | null = null;
    let handLBase = new THREE.Vector3(-0.24, 0.035, 0.24);
    let handRBase = new THREE.Vector3(0.24, 0.035, 0.24);
    let dealerCuffsObj: THREE.Group | null = null;
    let overheadLampPivot: THREE.Object3D | null = null;
    let playerWireIntact: THREE.Object3D | null = null;
    let playerWireCut: THREE.Object3D | null = null;
    let dealerWireIntact: THREE.Object3D | null = null;
    let dealerWireCut: THREE.Object3D | null = null;

    const loader = new GLTFLoader();
    const templates = new Map<string, THREE.Group>();
    const interactiveRoots: { obj: THREE.Object3D; tag: InteractiveTag }[] = [];

    const prepGlb = (root: THREE.Object3D, fileName = '') => {
      const isInverter = fileName === 'item_inverter.glb';
      const isShotgun = fileName === 'shotgun.glb' || fileName === 'shotgun_sawed.glb';
      if (isShotgun) {
        // Close the subtle visual seam between StockBody / Buttpad / PistolGrip and the steel Receiver
        const stockBody = root.getObjectByName('StockBody');
        const buttpad = root.getObjectByName('Buttpad');
        const pistolGrip = root.getObjectByName('PistolGrip');
        if (stockBody) {
          stockBody.position.x += 0.036;
          stockBody.position.y += 0.010;
        }
        if (buttpad) {
          buttpad.position.x += 0.036;
          buttpad.position.y += 0.010;
        }
        if (pistolGrip) {
          pistolGrip.position.x += 0.016;
          pistolGrip.position.y += 0.012;
        }
      }
      root.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (isInverter) {
            const mesh = child as THREE.Mesh;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            const isEnergyTube =
              /tube|glow/i.test(mesh.name) ||
              mats.some((m) => /tube|glow/i.test(m?.name ?? ''));
            for (const m of mats) {
              const std = m as THREE.MeshStandardMaterial;
              if (!std || !std.isMeshStandardMaterial) continue;
              if (isEnergyTube) {
                std.color.setHex(0x4cb8c4);
                std.emissive.setHex(0x22d3ee);
                std.emissiveIntensity = 0.34;
                std.roughness = Math.max(0.32, std.roughness);
              } else {
                std.color.multiplyScalar(0.56);
                std.roughness = Math.max(0.58, std.roughness);
                std.emissiveIntensity = Math.min(0.18, std.emissiveIntensity ?? 0);
              }
              std.needsUpdate = true;
            }
          }
        }
      });
      applyTextureFilterMode(root, propsRef.current.ps1Mode);
    };

    const loadGlb = (file: string, onLoaded: (g: THREE.Group) => void) => {
      loader.load(
        `/models/buckshot/${file}?v=7`,
        (gltf) => {
          if (disposed) {
            disposeObjectTree(gltf.scene);
            return;
          }
          prepGlb(gltf.scene, file);
          templates.set(file, gltf.scene);
          onLoaded(gltf.scene);
          setLoadedModelsCount((c) => c + 1);
        },
        undefined,
        () => {},
      );
    };

    // Helper for thorough GPU memory cleanup
    const disposeObjectTree = (root: THREE.Object3D) => {
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      const disposedTexs = new Set<THREE.Texture>();
      root.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const matRaw = mesh.material;
        if (matRaw) {
          const mats = Array.isArray(matRaw) ? matRaw : [matRaw];
          for (const mat of mats) {
            if (!mat || disposedMats.has(mat)) continue;
            disposedMats.add(mat);
            const std = mat as THREE.MeshStandardMaterial;
            for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'] as const) {
              const t = std[key];
              if (t && !disposedTexs.has(t)) {
                disposedTexs.add(t);
                t.dispose();
              }
            }
            mat.dispose();
          }
        }
      });
    };

    // 1. Table & Underground Club Room + Cuttable Defib Wires + Swinging Overhead Lamp + Volumetric Cone
    loadGlb('table_room.glb', (g) => {
      overheadLampPivot = g.getObjectByName('OverheadLampPivot') ?? null;
      if (overheadLampPivot) {
        overheadLampPivot.add(volConeMesh);
      }
      playerWireIntact = g.getObjectByName('PlayerDefibWireIntact') ?? null;
      playerWireCut = g.getObjectByName('PlayerDefibWireCut') ?? null;
      dealerWireIntact = g.getObjectByName('DealerDefibWireIntact') ?? null;
      dealerWireCut = g.getObjectByName('DealerDefibWireCut') ?? null;
      if (playerWireCut) playerWireCut.visible = false;
      if (dealerWireCut) dealerWireCut.visible = false;
      scene.add(g);
      renderer.shadowMap.needsUpdate = true;
      sceneSyncRef.current.syncDynamicObjects?.();
    });

    // 2. CRT-09 Industrial Monitor (angled cleanly in right-side view!)
    loadGlb('crt_monitor.glb', (g) => {
      g.position.set(1.06, 0.0, -0.26);
      g.rotation.y = -0.58;
      g.scale.setScalar(0.92);
      g.traverse((child) => {
        if ((child as THREE.Mesh).isMesh && child.name.includes('CRTScreen')) {
          (child as THREE.Mesh).material = crtScreenMat;
        }
      });
      scene.add(g);
      renderer.shadowMap.needsUpdate = true;
    });

    // 3. Articulated Buckshot Dealer (Trenchcoat Torso + Skull + Jaw + Gloved Hands + Dynamic Sleeves!)
    loadGlb('dealer.glb', (g) => {
      g.scale.setScalar(1.0);
      dealerHeadNode = g.getObjectByName('DealerHead') ?? null;
      dealerJawNode = g.getObjectByName('DealerJaw') ?? null;
      dealerShoulderL = g.getObjectByName('DealerShoulderL') ?? null;
      dealerShoulderR = g.getObjectByName('DealerShoulderR') ?? null;
      dealerHandL = g.getObjectByName('DealerHandL') ?? null;
      dealerHandR = g.getObjectByName('DealerHandR') ?? null;
      if (dealerHandL) handLBase.copy(dealerHandL.position);
      if (dealerHandR) handRBase.copy(dealerHandR.position);
      dealerSleeveL.visible = Boolean(dealerShoulderL && dealerHandL);
      dealerSleeveR.visible = Boolean(dealerShoulderR && dealerHandR);
      dealerPivot.add(g);
      interactiveRoots.push({ obj: dealerPivot, tag: { kind: 'dealer' } });
      renderer.shadowMap.needsUpdate = true;
    });

    // 4. Hinged Steel Item Crate (exact 1.0 scale fitting recessed pit!)
    loadGlb('item_crate.glb', (g) => {
      g.scale.setScalar(1.0);
      crateLidPivot = g.getObjectByName('CrateLidPivot') ?? null;
      cratePivot.add(g);
      interactiveRoots.push({ obj: cratePivot, tag: { kind: 'crate' } });
      sceneSyncRef.current.syncDynamicObjects?.();
    });

    // 5. Heavy Cash Briefcase (Double or Nothing / Victory!)
    loadGlb('cash_briefcase.glb', (g) => {
      g.scale.setScalar(1.1);
      briefcaseLidPivot = g.getObjectByName('BriefcaseLidPivot') ?? null;
      briefcasePivot.add(g);
    });

    // 6. Articulated Full & Sawed-Off Shotguns
    const extractShotgunRig = (g: THREE.Group): ShotgunRigNodes => {
      const pump = g.getObjectByName('PumpForendGroup') ?? g.getObjectByName('PumpForend') ?? null;
      const bolt = g.getObjectByName('Bolt') ?? null;
      return {
        root: g,
        pump,
        pumpBaseX: pump ? pump.position.x : 0.24,
        bolt,
        boltBaseX: bolt ? bolt.position.x : -0.02,
        trigger: g.getObjectByName('Trigger') ?? null,
        muzzle: g.getObjectByName('MuzzleAnchor') ?? null,
        eject: g.getObjectByName('EjectAnchor') ?? null,
      };
    };

    const shotgunHitBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.18, 0.20),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    shotgunHitBox.position.set(0.06, 0.08, 0);

    loadGlb('shotgun.glb', (g) => {
      g.scale.setScalar(0.96);
      fullShotgunRig = extractShotgunRig(g);
      shotgunPivot.add(g);
      shotgunPivot.add(shotgunHitBox);
      interactiveRoots.push({ obj: shotgunPivot, tag: { kind: 'shotgun' } });
      sceneSyncRef.current.syncDynamicObjects?.();
    });
    loadGlb('shotgun_sawed.glb', (g) => {
      g.scale.setScalar(0.96);
      g.visible = false;
      sawedShotgunRig = extractShotgunRig(g);
      shotgunPivot.add(g);
      sceneSyncRef.current.syncDynamicObjects?.();
    });

    // 7. Shells
    loadGlb('shell_live.glb', () => sceneSyncRef.current.syncDynamicObjects?.());
    loadGlb('shell_blank.glb', () => sceneSyncRef.current.syncDynamicObjects?.());

    // 8. All 9 Authentic Textured Items
    (Object.values(ITEM_MODEL_FILES) as string[]).forEach((file) => {
      loadGlb(file, (g) => {
        if (file === 'item_handcuffs.glb' && !dealerCuffsObj) {
          dealerCuffsObj = g.clone(true);
          dealerCuffsObj.scale.setScalar(1.05);
          dealerCuffsObj.position.set(0, 0.06, 0.26);
          dealerCuffsObj.visible = false;
          dealerPivot.add(dealerCuffsObj);
        }
        sceneSyncRef.current.syncDynamicObjects?.();
      });
    });

    // ================= DYNAMIC SCENE SYNC (Change-Hash Guarded — No Redundant Cloning!) =================
    const clearGroup = (grp: THREE.Group) => {
      while (grp.children.length > 0) grp.remove(grp.children[0]);
    };

    let lastMyItemsSig = '';
    let lastOppItemsSig = '';
    let lastRackSig = '';
    let lastSpentSig = '';
    let lastCratePreviewSig = '';

    const syncDynamicObjects = () => {
      const p = propsRef.current;
      const v = p.view;
      const mySeat = v.mySeat;
      const oppSeat: SeatIndex = resolveOppSeat(v, p.focusedOppSeat);
      const myState = v.seats[mySeat];
      const oppState = v.seats[oppSeat];

      if (crtCtx) {
        drawAuthenticCrtTexture(crtCtx, crtCanvas.width, crtCanvas.height, v, oppSeat, false);
        crtTexture.needsUpdate = true;
      }

      // Defer visual swap to sawedShotgunRig until hand_saw reaches cut point (u >= 0.78)!
      const sawingPending =
        activeItemAnim?.itemId === 'hand_saw' &&
        activeItemAnim.t / Math.max(0.01, activeItemAnim.duration) < 0.78;
      if (fullShotgunRig && sawedShotgunRig) {
        const showSawed = v.sawedOff && !sawingPending;
        fullShotgunRig.root.visible = !showSawed;
        sawedShotgunRig.root.visible = showSawed;
      }

      if (dealerCuffsObj) dealerCuffsObj.visible = oppState.handcuffed;

      // Sync physical Round 3 Cuttable Defibrillator Wires + emit spark burst when severed!
      const pCut = myState.lifeSupportCut;
      const dCut = oppState.lifeSupportCut;
      const cutMask = (pCut ? 1 : 0) | (dCut ? 2 : 0);
      if (playerWireIntact && playerWireCut) {
        playerWireIntact.visible = !pCut;
        playerWireCut.visible = pCut;
      }
      if (dealerWireIntact && dealerWireCut) {
        dealerWireIntact.visible = !dCut;
        dealerWireCut.visible = dCut;
      }
      if ((cutMask & 1) && !(prevCutMaskRef.current & 1)) {
        vfx.spawnSparks(new THREE.Vector3(0.76, 0.18, -0.20), 0x34d399, 24, 2.2);
        vfx.spawnSparks(new THREE.Vector3(0.76, 0.18, -0.20), 0xfef08a, 16, 1.8);
        wireSparkLight.color.setHex(0x38d389);
        wireSparkLight.position.set(0.76, 0.20, -0.20);
        wireSparkTimer = 0.65;
        wireCutCloseupTimer = 1.25;
      }
      if ((cutMask & 2) && !(prevCutMaskRef.current & 2)) {
        vfx.spawnSparks(new THREE.Vector3(0.83, 0.18, -0.20), 0xf87171, 24, 2.2);
        vfx.spawnSparks(new THREE.Vector3(0.83, 0.18, -0.20), 0xfef08a, 16, 1.8);
        wireSparkLight.color.setHex(0xf59e0b);
        wireSparkLight.position.set(0.83, 0.20, -0.20);
        wireSparkTimer = 0.65;
        wireCutCloseupTimer = 1.25;
      }
      prevCutMaskRef.current = cutMask;

      const hiddenSlots = new Set<number>(p.crateQueue.map((q) => q.slotIndex));
      for (const f of activeFlyingItems) hiddenSlots.add(f.slotIndex);

      const tplVer = templates.size;

      // Crate preview item
      const cratePreviewSig = `${tplVer}|${p.crateQueue[0]?.itemId ?? ''}`;
      if (cratePreviewSig !== lastCratePreviewSig) {
        lastCratePreviewSig = cratePreviewSig;
        clearGroup(cratePreviewPivot);
        if (p.crateQueue.length > 0) {
          const nextInCrate = p.crateQueue[0];
          const tpl = templates.get(ITEM_MODEL_FILES[nextInCrate.itemId]);
          if (tpl) {
            const clone = tpl.clone(true);
            clone.scale.setScalar(1.35);
            cratePreviewPivot.add(clone);
          }
        }
      }

      // Player's 8-slot table tray items (rebuilt ONLY if items/hiddenSlots/loaded templates changed!)
      const hiddenKey = Array.from(hiddenSlots).sort((a, b) => a - b).join(',');
      const mySig = `${tplVer}|${myState.items.join(',')}|${hiddenKey}`;
      const oppSig = `${tplVer}|${oppSeat}|${oppState.items.join(',')}`;

      if (mySig !== lastMyItemsSig || oppSig !== lastOppItemsSig) {
        for (let i = interactiveRoots.length - 1; i >= 0; i--) {
          if (
            interactiveRoots[i].tag.kind === 'my_item' ||
            interactiveRoots[i].tag.kind === 'opp_item'
          ) {
            interactiveRoots.splice(i, 1);
          }
        }

        lastMyItemsSig = mySig;
        clearGroup(myItemsGroup);
        myState.items.forEach((itemId, idx) => {
          if (hiddenSlots.has(idx)) return;
          const tpl = templates.get(ITEM_MODEL_FILES[itemId]);
          if (!tpl) return;
          const clone = tpl.clone(true);
          const sx = -0.77 + idx * 0.22;
          clone.position.set(sx, 0.004, 0.52);
          clone.scale.setScalar(1.26);
          clone.userData = { baseY: 0.004, slotIndex: idx, itemId };
          myItemsGroup.add(clone);
          interactiveRoots.push({
            obj: clone,
            tag: { kind: 'my_item', slotIndex: idx, itemId },
          });
        });

        lastOppItemsSig = oppSig;
        clearGroup(oppItemsGroup);
        oppState.items.forEach((itemId, idx) => {
          const tpl = templates.get(ITEM_MODEL_FILES[itemId]);
          if (!tpl) return;
          const clone = tpl.clone(true);
          const sx = -0.77 + idx * 0.22;
          clone.position.set(sx, 0.004, -0.54);
          clone.rotation.y = Math.PI;
          clone.scale.setScalar(1.20);
          clone.userData = { baseY: 0.004, slotIndex: idx, itemId };
          oppItemsGroup.add(clone);
          interactiveRoots.push({
            obj: clone,
            tag: { kind: 'opp_item', slotIndex: idx, itemId },
          });
        });
        renderer.shadowMap.needsUpdate = true;
      }

      // Open 3D Shell Rack Lineup
      const rackSig = `${tplVer}|${v.showRackReveal && p.crateQueue.length === 0 ? `${v.revealedLoadout.live}:${v.revealedLoadout.blank}` : 'off'}`;
      if (rackSig !== lastRackSig) {
        lastRackSig = rackSig;
        clearGroup(rackShellsGroup);
        if (v.showRackReveal && p.crateQueue.length === 0) {
          const shells: ShellType[] = [];
          for (let i = 0; i < v.revealedLoadout.live; i++) shells.push('live');
          for (let i = 0; i < v.revealedLoadout.blank; i++) shells.push('blank');
          const spacing = 0.076;
          const startX = -((shells.length - 1) * spacing) / 2;
          shells.forEach((sh, i) => {
            const tpl = templates.get(sh === 'live' ? 'shell_live.glb' : 'shell_blank.glb');
            if (!tpl) return;
            const clone = tpl.clone(true);
            clone.position.set(startX + i * spacing, 0.004, -0.02);
            clone.scale.setScalar(1.9);
            rackShellsGroup.add(clone);
          });
          renderer.shadowMap.needsUpdate = true;
        }
      }

      // Spent brass shells on left outer edge
      const spentSig = `${tplVer}|${v.ejectedHistory.map((e) => `${e.id}:${e.shell}`).join(',')}`;
      if (spentSig !== lastSpentSig) {
        lastSpentSig = spentSig;
        clearGroup(spentShellsGroup);
        v.ejectedHistory.forEach((ej, i) => {
          const tpl = templates.get(ej.shell === 'live' ? 'shell_live.glb' : 'shell_blank.glb');
          if (!tpl) return;
          const clone = tpl.clone(true);
          const col = i % 4;
          const row = Math.floor(i / 4);
          clone.position.set(-0.92 + col * 0.068, 0.012, -0.14 + row * 0.09);
          clone.rotation.set(Math.PI / 2, 0.4 + ((ej.id * 1.7) % 2.4), 0);
          clone.scale.setScalar(1.4);
          spentShellsGroup.add(clone);
        });
        renderer.shadowMap.needsUpdate = true;
      }
    };

    const triggerPumpCycle = () => {
      pumpCycle.active = true;
      pumpCycle.t = 0;
    };

    const triggerMuzzleBlast = () => {
      const p = propsRef.current;
      const rig = p.view.sawedOff ? sawedShotgunRig : fullShotgunRig;
      const worldPos = new THREE.Vector3(0, 0.22, 0);
      const worldQuat = new THREE.Quaternion();
      if (rig?.muzzle) {
        rig.muzzle.getWorldPosition(worldPos);
        rig.root.getWorldQuaternion(worldQuat);
      } else {
        shotgunPivot.getWorldPosition(worldPos);
        shotgunPivot.getWorldQuaternion(worldQuat);
      }
      vfx.triggerMuzzleBlast(worldPos, worldQuat, p.view.sawedOff);
      lampSwingVel += (Math.random() > 0.5 ? 1 : -1) * 1.65;
      recoilKick = 1.0;
      triggerPumpCycle();
    };

    const triggerShellLoadSeq = (count: number) => {
      if (shellLoadState.shellMesh) {
        scene.remove(shellLoadState.shellMesh);
        shellLoadState.shellMesh = null;
      }
      const tpl = templates.get('shell_live.glb');
      if (tpl) {
        const sh = tpl.clone(true);
        sh.scale.setScalar(1.8);
        sh.visible = false;
        scene.add(sh);
        shellLoadState.shellMesh = sh;
      }
      shellLoadState.active = true;
      shellLoadState.total = Math.max(2, Math.min(8, count));
      shellLoadState.loaded = 0;
      shellLoadState.timer = 0;
      shellLoadState.stepInterval = 0.20;
    };

    const triggerItemChoreography = () => {
      const p = propsRef.current;
      const fx = p.view.lastItemFx;
      if (!fx || fx.seq === lastPlayedItemSeqRef.current) return;
      lastPlayedItemSeqRef.current = fx.seq;

      clearGroup(activeItemAnimGroup);
      activeItemAnim = null;

      const tpl = templates.get(ITEM_MODEL_FILES[fx.itemId]);
      if (!tpl) return;
      const clone = tpl.clone(true);
      clone.scale.setScalar(1.55);
      activeItemAnimGroup.add(clone);

      if (fx.itemId === 'hand_saw' && fullShotgunRig && sawedShotgunRig) {
        fullShotgunRig.root.visible = true;
        sawedShotgunRig.root.visible = false;
      }

      // If Player uses Magnifying Glass, physically expose the real red/blue shell inside the open bolt!
      clearGroup(peekShellGroup);
      peekShellGroup.visible = false;
      if (
        fx.itemId === 'magnifying_glass' &&
        fx.actorSeat === p.view.mySeat &&
        (fx.outcome === 'live' || fx.outcome === 'blank')
      ) {
        const shTpl = templates.get(fx.outcome === 'live' ? 'shell_live.glb' : 'shell_blank.glb');
        if (shTpl) {
          const shClone = shTpl.clone(true);
          shClone.scale.setScalar(1.55);
          shClone.rotation.set(0, 0, Math.PI / 2);
          shClone.position.set(0.02, 0.096, 0.024);
          peekShellGroup.add(shClone);
          peekShellGroup.visible = true;
          peekLight.color.setHex(fx.outcome === 'live' ? 0xef4444 : 0x38bdf8);
        }
      }

      const dur =
        fx.itemId === 'hand_saw'
          ? 0.96
          : fx.itemId === 'magnifying_glass'
            ? 1.28
            : fx.itemId === 'burner_phone'
              ? 1.05
              : fx.itemId === 'medkit' || fx.itemId === 'drink'
                ? 0.88
                : 0.78;

      activeItemAnim = {
        itemId: fx.itemId,
        isPlayer: fx.actorSeat === p.view.mySeat,
        obj: clone,
        t: 0,
        duration: dur,
        outcome: fx.outcome,
        midTriggered: false,
      };
    };

    const triggerCrateItemFlight = (slotIndex: number, itemId: ItemId) => {
      const tpl = templates.get(ITEM_MODEL_FILES[itemId]);
      if (!tpl) {
        syncDynamicObjects();
        return;
      }
      const clone = tpl.clone(true);
      clone.scale.setScalar(1.26);
      const start = new THREE.Vector3(0, 0.22, 0.22);
      const end = new THREE.Vector3(-0.77 + slotIndex * 0.22, 0.004, 0.52);
      clone.position.copy(start);
      flyingItemsGroup.add(clone);
      activeFlyingItems.push({ obj: clone, start, end, t: 0, duration: 0.40, slotIndex });
      syncDynamicObjects();
    };

    const triggerEjectShell = (shellType: ShellType) => {
      clearGroup(flyingShellPivot);
      const tpl = templates.get(shellType === 'live' ? 'shell_live.glb' : 'shell_blank.glb');
      if (!tpl) return;
      const clone = tpl.clone(true);
      clone.scale.setScalar(1.85);
      flyingShellPivot.add(clone);
      const rig = propsRef.current.view.sawedOff ? sawedShotgunRig : fullShotgunRig;
      if (rig?.eject) {
        rig.eject.getWorldPosition(flyingShellPivot.position);
      } else {
        flyingShellPivot.position.set(0.05, 0.16, 0.02);
      }
      flyingShellPivot.rotation.set(0, 0, 0);
      flyingShellPivot.visible = true;
      flyingState.active = true;
      flyingState.t = 0;
      flyingState.vel.set(-0.92, 1.48, 0.24);
      flyingState.rot.set(12, 9, 15);
      triggerPumpCycle();
    };

    sceneSyncRef.current = {
      syncDynamicObjects,
      triggerEjectShell,
      triggerCrateItemFlight,
      triggerItemChoreography,
      triggerMuzzleBlast,
      triggerShellLoadSeq,
      triggerPumpCycle,
      applyRenderMode: applyRenderResolution,
    };

    // ================= RAYCASTING =================
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(0, 0);
    let hoveredTag: InteractiveTag | null = null;
    let pointerNormX = 0;
    let pointerNormY = 0;

    const findInteractiveHit = (): InteractiveTag | null => {
      raycaster.setFromCamera(pointer, camera);
      const roots = interactiveRoots
        .filter((r) => {
          const crateOpen = propsRef.current.crateQueue.length > 0;
          if (crateOpen) return r.tag.kind === 'crate';
          return r.tag.kind !== 'crate';
        })
        .map((r) => r.obj);
      const hits = raycaster.intersectObjects(roots, true);
      if (hits.length === 0) return null;
      let cur: THREE.Object3D | null = hits[0].object;
      while (cur) {
        const match = interactiveRoots.find((r) => r.obj === cur);
        if (match) return match.tag;
        cur = cur.parent;
      }
      return null;
    };

    const onPointerMove = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      pointerNormX = pointer.x;
      pointerNormY = pointer.y;

      const p = propsRef.current;
      if (!p.canInteract && p.crateQueue.length === 0) {
        hoveredTag = null;
        renderer.domElement.style.cursor = 'default';
        p.onHoverItem(null);
        p.onHoverLabel(null);
        return;
      }
      const hit = findInteractiveHit();
      hoveredTag = hit;

      if (!hit) {
        renderer.domElement.style.cursor = 'default';
        p.onHoverItem(null);
        p.onHoverLabel(null);
        return;
      }

      if (hit.kind === 'crate' && p.crateQueue.length > 0) {
        p.onHoverItem({
          itemId: p.crateQueue[0].itemId,
          slotIndex: p.crateQueue[0].slotIndex,
          owner: 'me',
        });
        p.onHoverLabel(`📦 KUTUDAN AL VE MASAYA KOY (${p.crateQueue.length} KALDI)`);
        renderer.domElement.style.cursor = 'pointer';
      } else if (hit.kind === 'my_item' && hit.itemId && hit.slotIndex !== undefined) {
        p.onHoverItem({ itemId: hit.itemId, slotIndex: hit.slotIndex, owner: 'me' });
        p.onHoverLabel(null);
        renderer.domElement.style.cursor =
          p.canInteract && !p.view.awaitingStealTarget ? 'pointer' : 'default';
      } else if (hit.kind === 'opp_item' && hit.itemId && hit.slotIndex !== undefined) {
        p.onHoverItem({ itemId: hit.itemId, slotIndex: hit.slotIndex, owner: 'opp' });
        const canSteal =
          p.canInteract && p.view.awaitingStealTarget && hit.itemId !== 'adrenaline';
        p.onHoverLabel(canSteal ? '💉 ÇALMAK İÇİN TIKLA!' : null);
        renderer.domElement.style.cursor = canSteal ? 'pointer' : 'default';
      } else if (hit.kind === 'shotgun') {
        p.onHoverItem(null);
        const active = p.canInteract && !p.view.showRackReveal && !p.view.awaitingStealTarget;
        p.onHoverLabel(active ? '🔫 TÜFEĞİ AL / NİŞAN AL' : null);
        renderer.domElement.style.cursor = active ? 'pointer' : 'default';
      } else if (hit.kind === 'dealer') {
        p.onHoverItem(null);
        if (p.aimSelectMode && p.canInteract) {
          const oppSeat: SeatIndex = resolveOppSeat(p.view, p.focusedOppSeat);
          p.onHoverLabel(`🎯 ${p.view.seats[oppSeat].name}'E ATEŞ ET!`);
          renderer.domElement.style.cursor = 'crosshair';
        } else {
          p.onHoverLabel(null);
          renderer.domElement.style.cursor = 'default';
        }
      }
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      const p = propsRef.current;
      const hit = findInteractiveHit();
      if (!hit) return;

      if (hit.kind === 'crate' && p.crateQueue.length > 0) {
        p.onPullFromCrate();
        return;
      }

      if (!p.canInteract || p.view.showRackReveal || p.crateQueue.length > 0) return;

      if (hit.kind === 'my_item' && !p.view.awaitingStealTarget && hit.slotIndex !== undefined) {
        p.onUseItem(hit.slotIndex);
      } else if (
        hit.kind === 'opp_item' &&
        p.view.awaitingStealTarget &&
        hit.slotIndex !== undefined &&
        hit.itemId !== 'adrenaline'
      ) {
        p.onStealItem(hit.slotIndex);
      } else if (hit.kind === 'shotgun' && !p.view.awaitingStealTarget) {
        p.onToggleAimMode();
      } else if (hit.kind === 'dealer' && p.aimSelectMode && !p.view.awaitingStealTarget) {
        const oppSeat: SeatIndex = resolveOppSeat(p.view, p.focusedOppSeat);
        p.onShootTarget(oppSeat);
      }
    };

    const onPointerLeave = () => {
      hoveredTag = null;
      renderer.domElement.style.cursor = 'default';
      propsRef.current.onHoverItem(null);
      propsRef.current.onHoverLabel(null);
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const onResize = () => {
      if (!container) return;
      camera.aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      applyRenderResolution();
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    // ================= 60 FPS CINEMATIC CAMERA DIRECTOR & CHOREOGRAPHY LOOP =================
    let rafId = 0;
    let lastCrtBlink = false;
    const clock = new THREE.Clock();
    const tmpHeadWorld = new THREE.Vector3();
    const tmpGazeTarget = new THREE.Vector3();
    const tmpGazeDelta = new THREE.Vector3();
    const tmpSleeveMid = new THREE.Vector3();
    const tmpSleeveDir = new THREE.Vector3();
    const tmpUpAxis = new THREE.Vector3(0, 1, 0);
    const tmpShoulderPos = new THREE.Vector3();
    const tmpWristPos = new THREE.Vector3();
    const camCurPos = new THREE.Vector3(0, 1.04, 1.66);
    const camCurLook = new THREE.Vector3(0.05, 0.14, -0.18);
    const camTargetPos = new THREE.Vector3();
    const camTargetLook = new THREE.Vector3();
    let camCurRoll = 0;
    let prevShotgunPosX = shotgunPivot.position.x;
    let prevShotgunPosZ = shotgunPivot.position.z;
    let prevShotgunPosY = shotgunPivot.position.y;
    let prevShotgunRotY = shotgunPivot.rotation.y;
    let prevCrateY = cratePivot.position.y;

    const updateCoatSleeve = (
      sleeve: THREE.Mesh,
      shoulder: THREE.Object3D | null,
      hand: THREE.Object3D | null,
    ) => {
      if (!shoulder || !hand) return;
      tmpShoulderPos.copy(shoulder.position);
      tmpWristPos.copy(hand.position);
      tmpWristPos.z -= 0.055;
      tmpWristPos.y += 0.015;
      tmpSleeveDir.subVectors(tmpWristPos, tmpShoulderPos);
      const len = tmpSleeveDir.length();
      if (len < 0.02) return;
      tmpSleeveMid.addVectors(tmpShoulderPos, tmpWristPos).multiplyScalar(0.5);
      sleeve.position.copy(tmpSleeveMid);
      sleeve.scale.set(1, len + 0.03, 1);
      sleeve.quaternion.setFromUnitVectors(tmpUpAxis, tmpSleeveDir.normalize());
    };

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      if (document.hidden) return;
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.elapsedTime;
      const p = propsRef.current;
      const v = p.view;
      const oppSeat: SeatIndex = resolveOppSeat(v, p.focusedOppSeat);
      const oppState = v.seats[oppSeat];
      const crateOpen = p.crateQueue.length > 0;
      const showBriefcase =
        v.awaitingCashOutChoice || (v.finished && v.winnerSeat === v.mySeat && v.cashPot > 0);
      const isDealerTurn = v.turnSeat === oppSeat && !v.finished && !v.showRackReveal;

      if (wireCutCloseupTimer > 0) wireCutCloseupTimer = Math.max(0, wireCutCloseupTimer - dt);
      if (wireSparkTimer > 0) {
        wireSparkTimer = Math.max(0, wireSparkTimer - dt);
        const burst = (wireSparkTimer / 0.65) * (0.5 + Math.random() * 0.8);
        wireSparkLight.intensity = burst * 3.1;
      } else if (wireSparkLight.intensity > 0.01) {
        wireSparkLight.intensity = 0;
      }

      // Periodic CRT hazard blink redraw when cables are cut
      const blinkNow = Math.floor(t * 2.5) % 2 === 0;
      if (blinkNow !== lastCrtBlink && (oppState.lifeSupportCut || v.seats[v.mySeat].lifeSupportCut)) {
        lastCrtBlink = blinkNow;
        if (crtCtx) {
          drawAuthenticCrtTexture(crtCtx, crtCanvas.width, crtCanvas.height, v, oppSeat, blinkNow);
          crtTexture.needsUpdate = true;
        }
      }

      // 1. Flickering overhead tungsten spotlight + Fresnel volumetric shader + CRT glow
      const flicker =
        0.93 +
        Math.sin(t * 7.8) * 0.028 +
        Math.sin(t * 21.4) * 0.018 +
        (Math.random() < 0.01 ? -0.13 : 0);
      overheadSpot.intensity = 12.5 * flicker;
      volConeMat.uniforms.uOpacity.value = 0.13 * flicker;
      volConeMat.uniforms.uTime.value = t;
      crtGlow.intensity = 1.58 + Math.sin(t * 17.5) * 0.09;

      lampSwingVel += (-lampSwingAngle * 6.5 - lampSwingVel * 1.4) * dt;
      lampSwingAngle += lampSwingVel * dt;
      if (overheadLampPivot) {
        overheadLampPivot.rotation.z = lampSwingAngle + Math.sin(t * 0.9) * 0.015;
        overheadLampPivot.rotation.x = Math.cos(t * 0.7) * 0.012;
      }

      muzzleLight.intensity = THREE.MathUtils.lerp(
        muzzleLight.intensity,
        p.flashKind === 'live' && wireCutCloseupTimer <= 0 ? 11.5 : 0.0,
        p.flashKind === 'live' ? 0.72 : 0.28,
      );
      recoilKick = Math.max(0, recoilKick - dt * 3.6);

      // 2. 3D Item Crate rises cleanly from the REAL recessed mechanical table pit (zero clipping!)
      const targetCrateY = crateOpen ? 0.002 : -0.26;
      cratePivot.position.y = THREE.MathUtils.lerp(cratePivot.position.y, targetCrateY, 0.14);
      cratePivot.visible = crateOpen || cratePivot.position.y > -0.24;
      crateSpot.intensity = THREE.MathUtils.lerp(crateSpot.intensity, crateOpen ? 2.6 : 0.0, 0.14);
      if (crateLidPivot) {
        crateLidPivot.rotation.x = THREE.MathUtils.lerp(
          crateLidPivot.rotation.x,
          crateOpen ? -1.48 : 0.0,
          0.14,
        );
      }
      if (crateOpen) {
        cratePreviewPivot.position.y = 0.20 + Math.sin(t * 3.8) * 0.016;
        cratePreviewPivot.rotation.y += dt * 1.4;
      }

      // 2b. 3D Cash Briefcase rise & open on Double or Nothing / Classic Victory!
      briefcasePivot.visible = showBriefcase || briefcasePivot.position.y > -0.48;
      briefcasePivot.position.y = THREE.MathUtils.lerp(
        briefcasePivot.position.y,
        showBriefcase ? 0.004 : -0.55,
        0.10,
      );
      if (briefcaseLidPivot) {
        briefcaseLidPivot.rotation.x = THREE.MathUtils.lerp(
          briefcaseLidPivot.rotation.x,
          showBriefcase && briefcasePivot.position.y > -0.05 ? -1.60 : 0.0,
          0.10,
        );
      }

      // 3. Parabolic 3D Flight of pulled items from Crate -> Table Slot
      for (let i = activeFlyingItems.length - 1; i >= 0; i--) {
        const f = activeFlyingItems[i];
        f.t += dt;
        const u = Math.min(1, f.t / f.duration);
        const ease = 1 - (1 - u) * (1 - u);
        f.obj.position.lerpVectors(f.start, f.end, ease);
        f.obj.position.y += Math.sin(u * Math.PI) * 0.28;
        f.obj.rotation.y = (1 - ease) * Math.PI * 1.5;
        if (u >= 1) {
          flyingItemsGroup.remove(f.obj);
          activeFlyingItems.splice(i, 1);
          syncDynamicObjects();
        }
      }

      // 4. Active 9-Item 3D Choreography + 3D Magnifier Chamber Shell Peek!
      let boltPeekOffset = 0;
      const isMagnifierPeek =
        activeItemAnim?.itemId === 'magnifying_glass' &&
        activeItemAnim.t / Math.max(0.01, activeItemAnim.duration) < 0.68;
      if (isMagnifierPeek) {
        boltPeekOffset = -0.078;
      }
      if (peekShellGroup.visible) {
        peekShellGroup.visible = Boolean(isMagnifierPeek);
      }
      peekLight.intensity = THREE.MathUtils.lerp(
        peekLight.intensity,
        isMagnifierPeek && peekShellGroup.children.length > 0 ? 1.45 : 0,
        0.22,
      );

      if (activeItemAnim) {
        const alive = stepItemChoreography(
          activeItemAnim,
          dt,
          vfx,
          shotgunPivot.position,
          (usedId) => {
            if (usedId === 'drink') triggerPumpCycle();
            if (usedId === 'hand_saw') {
              if (fullShotgunRig && sawedShotgunRig && propsRef.current.view.sawedOff) {
                fullShotgunRig.root.visible = false;
                sawedShotgunRig.root.visible = true;
                renderer.shadowMap.needsUpdate = true;
              }
              lampSwingVel += 0.6;
            }
          },
        );
        if (!alive) {
          clearGroup(activeItemAnimGroup);
          clearGroup(peekShellGroup);
          peekShellGroup.visible = false;
          activeItemAnim = null;
          if (fullShotgunRig && sawedShotgunRig) {
            fullShotgunRig.root.visible = !propsRef.current.view.sawedOff;
            sawedShotgunRig.root.visible = propsRef.current.view.sawedOff;
          }
        }
      }

      // 5. Shell-by-Shell Loading Sequence into Shotgun LoadingGate!
      let loadTilt = 0;
      let loadHandPulse = 0;
      if (shellLoadState.active) {
        shellLoadState.timer += dt;
        loadTilt = 0.65;
        const localU = (shellLoadState.timer % shellLoadState.stepInterval) / shellLoadState.stepInterval;
        loadHandPulse = Math.sin(localU * Math.PI);
        if (shellLoadState.shellMesh) {
          shellLoadState.shellMesh.visible = true;
          shellLoadState.shellMesh.position.set(
            0.04,
            THREE.MathUtils.lerp(0.06, 0.24, localU),
            THREE.MathUtils.lerp(-0.28, -0.08, localU),
          );
          shellLoadState.shellMesh.rotation.set(Math.PI * 0.5, 0, 0);
        }
        const expectedLoaded = Math.floor(shellLoadState.timer / shellLoadState.stepInterval);
        if (expectedLoaded > shellLoadState.loaded) {
          shellLoadState.loaded = expectedLoaded;
          if (shellLoadState.loaded >= shellLoadState.total) {
            shellLoadState.active = false;
            if (shellLoadState.shellMesh) shellLoadState.shellMesh.visible = false;
            triggerPumpCycle();
          }
        }
      }

      // === SINGLE-SOURCE-OF-TRUTH SHOTGUN POSE STATE MACHINE ===
      // Guarantees the shotgun ALWAYS returns to table_rest/table_back whenever player is not actively aiming or firing!
      type ShotgunPoseState =
        | 'table_rest'
        | 'table_back'
        | 'loading'
        | 'magnifier_peek'
        | 'aim_opponent'
        | 'aim_self'
        | 'dealer_hold_player'
        | 'dealer_hold_self';

      const isPlayerHoldingGun =
        !crateOpen &&
        !showBriefcase &&
        !v.showRackReveal &&
        !shellLoadState.active &&
        !isMagnifierPeek &&
        !v.finished &&
        !v.awaitingStealTarget &&
        p.canInteract &&
        p.aimSelectMode;

      const isPlayerFiringShot =
        !crateOpen &&
        !showBriefcase &&
        !v.showRackReveal &&
        !shellLoadState.active &&
        !isDealerTurn &&
        Boolean(p.busyAnimating) &&
        p.localAimDirection !== 'neutral';

      const isPlayerAiming = isPlayerHoldingGun || isPlayerFiringShot;

      const dealerAimingAtPlayer =
        isDealerTurn && !crateOpen && !v.showRackReveal && p.localAimDirection === 'self';
      const dealerAimingAtSelf =
        isDealerTurn && !crateOpen && !v.showRackReveal && p.localAimDirection === 'opponent';

      let shotgunState: ShotgunPoseState = 'table_rest';
      if (showBriefcase || crateOpen || v.showRackReveal) {
        shotgunState = 'table_back';
      } else if (isMagnifierPeek) {
        shotgunState = 'magnifier_peek';
      } else if (shellLoadState.active) {
        shotgunState = 'loading';
      } else if (dealerAimingAtPlayer) {
        shotgunState = 'dealer_hold_player';
      } else if (dealerAimingAtSelf) {
        shotgunState = 'dealer_hold_self';
      } else if (isPlayerAiming) {
        const aimingSelf = isPlayerFiringShot
          ? p.localAimDirection === 'self'
          : p.aimPreviewTarget === 'self';
        shotgunState = aimingSelf ? 'aim_self' : 'aim_opponent';
      } else {
        shotgunState = 'table_rest';
      }

      const playerAimSelf = shotgunState === 'aim_self';
      const playerAimOpponent = shotgunState === 'aim_opponent';

      // 3-4 Player LAN horizontal seat camera shift (-1 / 0 / +1)
      let lanShift = 0;
      if (v.seats.length > 2) {
        const oppList = v.seats.filter((s) => s.seat !== v.mySeat);
        const idx = oppList.findIndex((s) => s.seat === oppSeat);
        if (oppList.length === 2) lanShift = idx === 0 ? -0.75 : 0.75;
        else if (oppList.length >= 3) lanShift = idx === 0 ? -1 : idx === 2 ? 1 : 0;
      }

      // 6. MULTI-STATE CINEMATIC FIRST-PERSON CAMERA DIRECTOR (Exp-Decay Spring Damp!)
      let targetFov = 50;
      let targetRoll = 0;
      let allowParallax = false;

      if (wireCutCloseupTimer > 0) {
        // Dramatic 1.2s cut to CRT & sparking severed defibrillator wires
        camTargetPos.set(0.46, 0.62, 0.72);
        camTargetLook.set(0.84, 0.20, -0.22);
        targetFov = 40;
      } else if (shotgunState === 'magnifier_peek' && activeItemAnim?.isPlayer) {
        // Close-up straight into shotgun ejection port so red/blue shell is physically readable in 3D!
        camTargetPos.set(0.02, 0.44, 0.56);
        camTargetLook.set(shotgunPivot.position.x - 0.01, shotgunPivot.position.y + 0.11, shotgunPivot.position.z);
        targetFov = 37;
      } else if (activeItemAnim?.itemId === 'hand_saw') {
        camTargetPos.set(0.28, 0.56, 0.88);
        camTargetLook.set(shotgunPivot.position.x + 0.36, shotgunPivot.position.y + 0.11, shotgunPivot.position.z);
        targetFov = 42;
      } else if (activeItemAnim?.itemId === 'burner_phone' && activeItemAnim.isPlayer) {
        camTargetPos.set(-0.14, 0.88, 1.44);
        camTargetLook.set(-0.08, 0.34, 0.15);
        targetFov = 46;
      } else if (shotgunState === 'dealer_hold_player') {
        // Dealer pointing dark shotgun bore directly into your face!
        camTargetPos.set(0.0, 0.96, 1.72);
        camTargetLook.set(0.0, 0.36, -0.35);
        targetFov = 45;
      } else if (shotgunState === 'aim_self') {
        // Maximum dread: shotgun turned a TRUE 180 deg so dark muzzle bore & front sight stare right into camera!
        camTargetPos.set(0.0, 0.86, 1.58);
        camTargetLook.set(0.01, 0.54, 0.72);
        targetFov = 42;
        targetRoll = -0.028 + Math.sin(t * 15) * 0.005;
      } else if (shotgunState === 'aim_opponent') {
        // Reference first-person right-shoulder aiming pose toward Dealer!
        camTargetPos.set(0.08 + lanShift * 0.14, 0.91, 1.45);
        camTargetLook.set(0.0 + lanShift * 0.12, 0.44, -0.78);
        targetFov = 45;
        allowParallax = true;
      } else if (crateOpen) {
        // Lean forward & down right into the open 4-compartment pit crate
        camTargetPos.set(0.0, 0.84, 1.08);
        camTargetLook.set(0.0, 0.08, 0.21);
        targetFov = 44;
      } else if (v.showRackReveal || shellLoadState.active) {
        // Focus cleanly on the open shell rack / loading gate
        camTargetPos.set(0.0, 0.88, 1.24);
        camTargetLook.set(0.0, shellLoadState.active ? 0.18 : 0.05, shellLoadState.active ? -0.22 : -0.02);
        targetFov = 45;
      } else if (showBriefcase) {
        camTargetPos.set(0.0, 0.88, 1.24);
        camTargetLook.set(0.0, 0.10, 0.04);
        targetFov = 44;
      } else {
        // Table idle + subtle 3-4P LAN focus shift
        camTargetPos.set(lanShift * 0.22, 1.02, 1.64);
        camTargetLook.set(0.04 + lanShift * 0.16, 0.14, -0.18);
        targetFov = v.awaitingStealTarget || activeItemAnim?.itemId === 'adrenaline' ? 43 : 50;
        allowParallax = true;
      }

      if (allowParallax) {
        camTargetPos.x += pointerNormX * 0.055;
        camTargetPos.y += pointerNormY * 0.032 + Math.sin(t * 1.4) * 0.006;
      } else {
        camTargetPos.y += Math.sin(t * 1.6) * 0.004;
      }

      const camDamp = 1 - Math.exp(-6.5 * dt);
      camCurPos.lerp(camTargetPos, camDamp);
      camCurLook.lerp(camTargetLook, camDamp);
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-7.0 * dt));
      camera.updateProjectionMatrix();

      // Violent blast throw / recoil camera shake
      const hitMeNow =
        p.flashKind === 'live' && v.lastShotOutcome?.target === v.mySeat;
      const shakeMag = hitMeNow ? 0.14 : p.screenShake ? 0.095 : recoilKick * 0.055;
      const shakeX = shakeMag > 0.002 ? (Math.random() - 0.5) * shakeMag : 0;
      const shakeY = shakeMag > 0.002 ? (Math.random() - 0.5) * shakeMag : 0;
      if (hitMeNow) targetRoll += 0.14;
      camCurRoll = THREE.MathUtils.lerp(camCurRoll, targetRoll, 1 - Math.exp(-9.0 * dt));

      camera.position.set(camCurPos.x + shakeX, camCurPos.y + shakeY, camCurPos.z);
      camera.lookAt(camCurLook);
      if (Math.abs(camCurRoll) > 0.0005) {
        camera.rotateZ(camCurRoll);
      }

      // 7. SINGLE-SOURCE SHOTGUN POSES & HEAVY RECOIL!
      let targetGunX = 0.0;
      let targetGunY = 0.003;
      let targetGunZ = -0.32;
      let targetGunRotX = loadTilt;
      let targetGunRotY = 0;
      let targetGunRotZ = 0;

      if (shotgunState === 'table_back') {
        targetGunZ = -0.34;
        targetGunY = 0.004;
      } else if (shotgunState === 'magnifier_peek') {
        targetGunX = 0.0;
        targetGunY = 0.09;
        targetGunZ = -0.18;
        targetGunRotX = 0.24;
        targetGunRotY = 0.08;
      } else if (shotgunState === 'loading') {
        targetGunY = 0.22 + loadHandPulse * 0.015;
        targetGunZ = -0.22;
        targetGunRotY = 0.18;
      } else if (shotgunState === 'dealer_hold_player') {
        // Dealer points dark bore straight up toward player camera!
        targetGunX = -0.02;
        targetGunY = 0.36;
        targetGunZ = -0.24 - recoilKick * 0.14;
        targetGunRotY = -Math.PI / 2;
        targetGunRotZ = 0.18 + recoilKick * 0.20;
      } else if (shotgunState === 'dealer_hold_self') {
        // Dealer turns barrel toward himself!
        targetGunX = 0.02;
        targetGunY = 0.36;
        targetGunZ = -0.38 + recoilKick * 0.12;
        targetGunRotY = Math.PI / 2;
        targetGunRotZ = 0.14 + recoilKick * 0.18;
      } else if (shotgunState === 'aim_self') {
        // Dramatic TRUE 180-deg self-aim: MuzzleAnchor sits ~0.36m in front of camera lens (zero near-plane clipping!)
        // Dark bore hole & front sight bead stare straight at player's chin/eyes with visible nervous tremor!
        const tremorX = Math.sin(t * 22.0) * 0.0065 + Math.cos(t * 37.0) * 0.0025;
        const tremorY = Math.cos(t * 18.5) * 0.0065;
        targetGunX = 0.02 + tremorX;
        targetGunY = 0.44 + tremorY;
        targetGunZ = 0.60 - recoilKick * 0.14;
        targetGunRotY = -Math.PI / 2 + 0.04;
        targetGunRotZ = 0.34 + recoilKick * 0.24;
        targetGunRotX = 0.02;
      } else if (shotgunState === 'aim_opponent') {
        // Reference first-person right-lower shoulder aiming pose toward Dealer's chest/face!
        const swayX = Math.sin(t * 2.2) * 0.005 + Math.sin(t * 13.0) * 0.0018;
        const swayY = Math.cos(t * 1.9) * 0.0045;
        targetGunX = 0.21 + swayX;
        targetGunY = 0.40 + swayY;
        targetGunZ = 0.84 + recoilKick * 0.18;
        targetGunRotY = Math.PI / 2 + 0.17;
        targetGunRotZ = 0.06 + recoilKick * 0.24;
        targetGunRotX = -0.04;
      } else {
        // table_rest: cleanly grounded on the table mat (subtle hover lift only when directly hovered & interactive)
        if (hoveredTag?.kind === 'shotgun' && p.canInteract) {
          targetGunY = 0.042;
          targetGunZ = -0.24;
        }
      }

      const gunDamp = 1 - Math.exp(-(shotgunState === 'aim_self' ? 8.5 : 10.5) * dt);
      shotgunPivot.position.x = THREE.MathUtils.lerp(shotgunPivot.position.x, targetGunX, gunDamp);
      shotgunPivot.position.y = THREE.MathUtils.lerp(shotgunPivot.position.y, targetGunY, gunDamp);
      shotgunPivot.position.z = THREE.MathUtils.lerp(shotgunPivot.position.z, targetGunZ, gunDamp);
      shotgunPivot.rotation.x = THREE.MathUtils.lerp(shotgunPivot.rotation.x, targetGunRotX, gunDamp);
      shotgunPivot.rotation.y = THREE.MathUtils.lerp(shotgunPivot.rotation.y, targetGunRotY, gunDamp);
      shotgunPivot.rotation.z = THREE.MathUtils.lerp(shotgunPivot.rotation.z, targetGunRotZ, gunDamp);

      // Animate PumpForendGroup + Bolt!
      let pumpOffset = 0;
      let boltOffset = boltPeekOffset;
      if (pumpCycle.active) {
        pumpCycle.t += dt;
        const pu = Math.min(1, pumpCycle.t / pumpCycle.duration);
        const slide = Math.sin(pu * Math.PI);
        pumpOffset = -0.095 * slide;
        boltOffset = -0.068 * slide;
        if (pu >= 1) pumpCycle.active = false;
      }
      for (const rig of [fullShotgunRig, sawedShotgunRig]) {
        if (!rig) continue;
        if (rig.pump) rig.pump.position.x = rig.pumpBaseX + pumpOffset;
        if (rig.bolt) rig.bolt.position.x = rig.boltBaseX + boltOffset;
      }

      // 8. Articulated Trenchcoat Dealer + Eerie Gaze Tracking + Asymmetric Natural Weapon Grip!
      const oppDead = oppState.hp <= 0;
      const oppHurt =
        v.dealerMood === 'hurt' ||
        (p.flashKind === 'live' && v.lastShotOutcome?.target === oppSeat);

      const targetDealerY = oppDead
        ? -0.74
        : oppHurt
          ? -0.10
          : 0.02 + Math.sin(t * 1.65) * 0.014;
      const targetDealerZ = oppHurt ? -1.04 : isDealerTurn ? -0.78 : -0.84;
      const targetDealerRotX = oppHurt ? -0.16 : v.dealerMood === 'grin' ? 0.08 : 0;

      dealerPivot.position.y = THREE.MathUtils.lerp(dealerPivot.position.y, targetDealerY, 0.12);
      dealerPivot.position.z = THREE.MathUtils.lerp(dealerPivot.position.z, targetDealerZ, 0.12);
      dealerPivot.rotation.x = THREE.MathUtils.lerp(dealerPivot.rotation.x, targetDealerRotX, 0.14);
      dealerPivot.rotation.y = THREE.MathUtils.lerp(
        dealerPivot.rotation.y,
        lanShift * -0.12,
        0.06,
      );

      // Clamped Jaw motion (+0.09 rad on hurt) so lower mandible stays cleanly seated
      if (dealerJawNode) {
        const jawTarget = oppHurt
          ? 0.09
          : v.dealerMood === 'grin'
            ? 0.075 + Math.sin(t * 5.5) * 0.018
            : 0.015 + Math.sin(t * 1.9) * 0.008;
        dealerJawNode.rotation.x = THREE.MathUtils.lerp(dealerJawNode.rotation.x, jawTarget, 0.15);
      }

      // Eerie Gaze Tracking on DealerHead (watches hovered item, lifted shotgun, or stares into player's eyes!)
      if (dealerHeadNode) {
        dealerHeadNode.getWorldPosition(tmpHeadWorld);
        dealerFaceSpot.target.position.copy(tmpHeadWorld);
        dealerFaceSpot.target.updateMatrixWorld();

        if (playerAimOpponent || playerAimSelf) {
          tmpGazeTarget.copy(shotgunPivot.position);
        } else if (hoveredTag?.kind === 'my_item' && hoveredTag.slotIndex !== undefined) {
          tmpGazeTarget.set(-0.77 + hoveredTag.slotIndex * 0.22, 0.05, 0.52);
        } else if (hoveredTag?.kind === 'opp_item' && hoveredTag.slotIndex !== undefined) {
          tmpGazeTarget.set(-0.77 + hoveredTag.slotIndex * 0.22, 0.05, -0.54);
        } else if (crateOpen) {
          tmpGazeTarget.set(0, 0.16, 0.22);
        } else if (isDealerTurn) {
          tmpGazeTarget.copy(camera.position);
        } else {
          tmpGazeTarget.set(pointerNormX * 0.85, 0.55 + pointerNormY * 0.35, 1.4);
        }

        tmpGazeDelta.subVectors(tmpGazeTarget, tmpHeadWorld);
        const yawRaw = Math.atan2(tmpGazeDelta.x, Math.max(0.25, tmpGazeDelta.z));
        const horizDist = Math.max(0.25, Math.hypot(tmpGazeDelta.x, tmpGazeDelta.z));
        const pitchRaw = -Math.atan2(tmpGazeDelta.y, horizDist);

        const targetHeadYaw = THREE.MathUtils.clamp(yawRaw * 0.65, -0.34, 0.34);
        const targetHeadPitch = THREE.MathUtils.clamp(pitchRaw * 0.55, -0.20, 0.24);
        const targetHeadTilt =
          playerAimOpponent
            ? 0.075 // Menacing slight head tilt when stared down the barrel!
            : v.dealerMood === 'grin'
              ? Math.sin(t * 2.2) * 0.06
              : isDealerTurn
                ? -0.055
                : 0;

        const gazeDamp = 1 - Math.exp(-5.5 * dt);
        dealerHeadNode.rotation.y = THREE.MathUtils.lerp(dealerHeadNode.rotation.y, targetHeadYaw, gazeDamp);
        dealerHeadNode.rotation.x = THREE.MathUtils.lerp(dealerHeadNode.rotation.x, targetHeadPitch, gazeDamp);
        dealerHeadNode.rotation.z = THREE.MathUtils.lerp(dealerHeadNode.rotation.z, targetHeadTilt, gazeDamp);
      }

      // Articulated Gloved Hands — Asymmetric Natural Shotgun Grip (Right=Grip/Trigger, Left=Wooden Forend!)
      if (dealerHandL && dealerHandR) {
        const targetL = handLBase.clone();
        const targetR = handRBase.clone();
        if (oppState.handcuffed) {
          targetL.set(-0.072, 0.055, 0.25);
          targetR.set( 0.072, 0.055, 0.25);
        } else if (shellLoadState.active) {
          targetL.set(-0.14, 0.20, 0.44);
          targetR.set(0.06, 0.14 + loadHandPulse * 0.08, 0.42 + loadHandPulse * 0.06);
        } else if (dealerAimingAtPlayer) {
          // Asymmetric: Dealer's RIGHT hand (viewer left, -X) on rear grip/trigger, LEFT hand (+X) forward on pump!
          targetL.set(-0.06, 0.27, 0.40);
          targetR.set( 0.05, 0.31, 0.62);
        } else if (dealerAimingAtSelf) {
          targetL.set(-0.08, 0.30, 0.44);
          targetR.set( 0.06, 0.33, 0.30);
        } else if (activeItemAnim && !activeItemAnim.isPlayer) {
          targetR.set(0.04, 0.22, 0.38);
          targetL.set(-0.22, 0.08, 0.26);
        } else if (isDealerTurn) {
          targetL.set(-0.21, 0.08 + Math.sin(t * 2.8) * 0.010, 0.29);
          targetR.set( 0.21, 0.08 + Math.cos(t * 2.8) * 0.010, 0.29);
        } else {
          targetL.y += Math.sin(t * 1.8) * 0.008;
          targetR.y += Math.sin(t * 1.8 + 1.1) * 0.008;
        }
        dealerHandL.position.lerp(targetL, 0.14);
        dealerHandR.position.lerp(targetR, 0.14);

        updateCoatSleeve(dealerSleeveL, dealerShoulderL, dealerHandL);
        updateCoatSleeve(dealerSleeveR, dealerShoulderR, dealerHandR);

        if (dealerCuffsObj && oppState.handcuffed) {
          dealerCuffsObj.position
            .addVectors(dealerHandL.position, dealerHandR.position)
            .multiplyScalar(0.5);
          dealerCuffsObj.position.z -= 0.018;
          dealerCuffsObj.position.y += 0.012;
        }
      }

      // 9. Hover float on table items
      myItemsGroup.children.forEach((child) => {
        const isHov =
          !crateOpen &&
          hoveredTag?.kind === 'my_item' &&
          hoveredTag.slotIndex === child.userData.slotIndex;
        const baseY = (child.userData.baseY as number) || 0.004;
        child.position.y = THREE.MathUtils.lerp(
          child.position.y,
          isHov && p.canInteract ? baseY + 0.05 : baseY,
          0.18,
        );
        if (isHov && p.canInteract) child.rotation.y += dt * 1.8;
      });

      oppItemsGroup.children.forEach((child) => {
        const canSteal =
          !crateOpen &&
          p.canInteract &&
          v.awaitingStealTarget &&
          child.userData.itemId !== 'adrenaline';
        const isHov =
          hoveredTag?.kind === 'opp_item' && hoveredTag.slotIndex === child.userData.slotIndex;
        const baseY = (child.userData.baseY as number) || 0.004;
        const targetY = canSteal
          ? baseY + 0.05 + Math.sin(t * 6 + Number(child.userData.slotIndex)) * 0.018 + (isHov ? 0.03 : 0)
          : baseY;
        child.position.y = THREE.MathUtils.lerp(child.position.y, targetY, 0.16);
      });

      // 10. Flying ejected brass shell physics
      if (flyingState.active) {
        flyingState.t += dt;
        flyingShellPivot.position.addScaledVector(flyingState.vel, dt);
        flyingState.vel.y -= 5.8 * dt;
        flyingShellPivot.rotation.x += flyingState.rot.x * dt;
        flyingShellPivot.rotation.y += flyingState.rot.y * dt;
        flyingShellPivot.rotation.z += flyingState.rot.z * dt;
        if (flyingShellPivot.position.y < 0.015 || flyingState.t > 0.72) {
          flyingState.active = false;
          flyingShellPivot.visible = false;
        }
      }

      // Instant shadow refresh on motion so shotgun/crate shadows NEVER lag behind!
      const moved =
        Math.abs(shotgunPivot.position.x - prevShotgunPosX) > 0.002 ||
        Math.abs(shotgunPivot.position.z - prevShotgunPosZ) > 0.002 ||
        Math.abs(shotgunPivot.position.y - prevShotgunPosY) > 0.002 ||
        Math.abs(shotgunPivot.rotation.y - prevShotgunRotY) > 0.005 ||
        Math.abs(cratePivot.position.y - prevCrateY) > 0.002 ||
        pumpCycle.active ||
        shellLoadState.active ||
        activeFlyingItems.length > 0 ||
        activeItemAnim !== null;
      if (moved && renderer.shadowMap.enabled) {
        renderer.shadowMap.needsUpdate = true;
      }
      prevShotgunPosX = shotgunPivot.position.x;
      prevShotgunPosZ = shotgunPivot.position.z;
      prevShotgunPosY = shotgunPivot.position.y;
      prevShotgunRotY = shotgunPivot.rotation.y;
      prevCrateY = cratePivot.position.y;

      // 11. Step all 3D particles & muzzle flash
      perfCtrl?.tick(dt);
      vfx.update(dt);

      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      vfx.dispose();
      crtTexture.dispose();
      crtScreenMat.dispose();
      volConeGeo.dispose();
      volConeMat.dispose();
      sleeveGeo.dispose();
      sleeveMat.dispose();
      shotgunHitBox.geometry.dispose();
      (shotgunHitBox.material as THREE.Material).dispose();
      for (const tpl of templates.values()) {
        disposeObjectTree(tpl);
      }
      templates.clear();
      disposeObjectTree(scene);
      envRT?.dispose();
      envSourceTex?.dispose();
      pmrem?.dispose();
      pmrem = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    sceneSyncRef.current.applyRenderMode?.();
  }, [ps1Mode]);

  useEffect(() => {
    sceneSyncRef.current.syncDynamicObjects?.();
  }, [view, focusedOppSeat, crateQueue, loadedModelsCount]);

  useEffect(() => {
    if (view.lastItemFx && view.lastItemFx.seq !== lastPlayedItemSeqRef.current) {
      sceneSyncRef.current.triggerItemChoreography?.();
    }
  }, [view.lastItemFx?.seq, loadedModelsCount]);

  useEffect(() => {
    if (flashKind === 'live' && view.animSeq !== lastBlastSeqRef.current) {
      lastBlastSeqRef.current = view.animSeq;
      sceneSyncRef.current.triggerMuzzleBlast?.();
    }
  }, [flashKind, view.animSeq]);

  useEffect(() => {
    if (view.anim === 'loading_shells' && view.animSeq !== lastLoadSeqRef.current) {
      lastLoadSeqRef.current = view.animSeq;
      const count = view.revealedLoadout.live + view.revealedLoadout.blank;
      sceneSyncRef.current.triggerShellLoadSeq?.(count);
    }
  }, [view.anim, view.animSeq, view.revealedLoadout.live, view.revealedLoadout.blank]);

  useEffect(() => {
    if (ejectedShell) {
      sceneSyncRef.current.triggerEjectShell?.(ejectedShell);
    }
  }, [ejectedShell, view.animSeq]);

  useEffect(() => {
    if (lastPlacedCrateItem) {
      sceneSyncRef.current.triggerCrateItemFlight?.(
        lastPlacedCrateItem.slotIndex,
        lastPlacedCrateItem.itemId,
      );
    }
  }, [lastPlacedCrateItem?.seq]);

  return <div ref={mountRef} className="absolute inset-0 w-full h-full z-0" />;
};
