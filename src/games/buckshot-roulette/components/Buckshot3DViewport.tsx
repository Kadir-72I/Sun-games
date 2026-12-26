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

    // Soft smoky volumetric tungsten cone beneath pendant lamp (depthWrite: false)
    const coneCanvas = document.createElement('canvas');
    coneCanvas.width = 64;
    coneCanvas.height = 128;
    const coneCtx = coneCanvas.getContext('2d');
    if (coneCtx) {
      const cg = coneCtx.createLinearGradient(0, 0, 0, 128);
      cg.addColorStop(0, 'rgba(255, 198, 120, 0.24)');
      cg.addColorStop(0.45, 'rgba(255, 180, 95, 0.08)');
      cg.addColorStop(1, 'rgba(255, 170, 80, 0)');
      coneCtx.fillStyle = cg;
      coneCtx.fillRect(0, 0, 64, 128);
    }
    const volConeTex = new THREE.CanvasTexture(coneCanvas);
    volConeTex.colorSpace = THREE.SRGBColorSpace;
    const volConeGeo = new THREE.ConeGeometry(0.92, 1.38, 22, 1, true);
    const volConeMat = new THREE.MeshBasicMaterial({
      map: volConeTex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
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

    // Layer 3: Soft Dealer face key spot (target dynamically locked to dealerHead world pos!) + eerie rim backlight
    const dealerFaceSpot = new THREE.SpotLight(0xffcf9e, 3.2, 3.8, Math.PI * 0.28, 0.78, 1.45);
    dealerFaceSpot.position.set(0, 1.18, -0.24);
    dealerFaceSpot.target.position.set(0, 0.58, -0.80);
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

    const muzzleLight = new THREE.PointLight(0xff8c24, 0, 5.5, 1.3);
    muzzleLight.position.set(0, 0.22, 0);
    scene.add(muzzleLight);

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

    const prepGlb = (root: THREE.Object3D) => {
      root.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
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
          prepGlb(gltf.scene);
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
      }
      if ((cutMask & 2) && !(prevCutMaskRef.current & 2)) {
        vfx.spawnSparks(new THREE.Vector3(0.83, 0.18, -0.20), 0xf87171, 24, 2.2);
        vfx.spawnSparks(new THREE.Vector3(0.83, 0.18, -0.20), 0xfef08a, 16, 1.8);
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

      const dur =
        fx.itemId === 'hand_saw'
          ? 0.92
          : fx.itemId === 'magnifying_glass'
            ? 0.95
            : fx.itemId === 'medkit' || fx.itemId === 'drink'
              ? 0.88
              : 0.78;

      if (fx.itemId === 'hand_saw' && fullShotgunRig && sawedShotgunRig) {
        fullShotgunRig.root.visible = true;
        sawedShotgunRig.root.visible = false;
      }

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

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    const onResize = () => {
      if (!container) return;
      camera.aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      applyRenderResolution();
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    // ================= 60 FPS CINEMATIC CHOREOGRAPHY LOOP =================
    let rafId = 0;
    let lastCrtBlink = false;
    const clock = new THREE.Clock();
    const tmpHeadWorld = new THREE.Vector3();
    const tmpSleeveMid = new THREE.Vector3();
    const tmpSleeveDir = new THREE.Vector3();
    const tmpUpAxis = new THREE.Vector3(0, 1, 0);
    const tmpShoulderPos = new THREE.Vector3();
    const tmpWristPos = new THREE.Vector3();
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
      // Connect cleanly into the back of the glove cuff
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

      // Periodic CRT hazard blink redraw when cables are cut
      const blinkNow = Math.floor(t * 2.5) % 2 === 0;
      if (blinkNow !== lastCrtBlink && (oppState.lifeSupportCut || v.seats[v.mySeat].lifeSupportCut)) {
        lastCrtBlink = blinkNow;
        if (crtCtx) {
          drawAuthenticCrtTexture(crtCtx, crtCanvas.width, crtCanvas.height, v, oppSeat, blinkNow);
          crtTexture.needsUpdate = true;
        }
      }

      // 1. Flickering overhead tungsten spotlight + physical swinging lamp + subtle CRT phosphor hum
      const flicker =
        0.93 +
        Math.sin(t * 7.8) * 0.028 +
        Math.sin(t * 21.4) * 0.018 +
        (Math.random() < 0.01 ? -0.13 : 0);
      overheadSpot.intensity = 12.5 * flicker;
      volConeMat.opacity = 0.50 * flicker;
      crtGlow.intensity = 1.58 + Math.sin(t * 17.5) * 0.09;

      lampSwingVel += (-lampSwingAngle * 6.5 - lampSwingVel * 1.4) * dt;
      lampSwingAngle += lampSwingVel * dt;
      if (overheadLampPivot) {
        overheadLampPivot.rotation.z = lampSwingAngle + Math.sin(t * 0.9) * 0.015;
        overheadLampPivot.rotation.x = Math.cos(t * 0.7) * 0.012;
      }

      muzzleLight.intensity = THREE.MathUtils.lerp(
        muzzleLight.intensity,
        p.flashKind === 'live' ? 22.0 : 0.0,
        p.flashKind === 'live' ? 0.72 : 0.22,
      );
      recoilKick = Math.max(0, recoilKick - dt * 3.8);

      // 2. 3D Item Crate rises cleanly from the REAL recessed mechanical table pit (zero clipping!)
      const targetCrateY = crateOpen ? 0.002 : -0.26;
      cratePivot.position.y = THREE.MathUtils.lerp(cratePivot.position.y, targetCrateY, 0.14);
      cratePivot.visible = crateOpen || cratePivot.position.y > -0.24;
      crateSpot.intensity = THREE.MathUtils.lerp(crateSpot.intensity, crateOpen ? 2.6 : 0.0, 0.14);
      if (crateLidPivot) {
        // Opens -85 deg (-1.48 rad) cleanly away from shotgun resting on rear gun mat (z=-0.34)!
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

      // 4. Active 9-Item 3D Choreography!
      let boltPeekOffset = 0;
      if (activeItemAnim) {
        if (activeItemAnim.itemId === 'magnifying_glass' && activeItemAnim.t < 0.55) {
          boltPeekOffset = -0.055;
        }
        const alive = stepItemChoreography(
          activeItemAnim,
          dt,
          vfx,
          shotgunPivot.position,
          (usedId) => {
            if (usedId === 'drink') triggerPumpCycle();
            if (usedId === 'hand_saw') {
              // Exact cut moment (u >= 0.78): swap full barrel -> sawed-off right as severed barrel drops!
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

      // 6. Camera parallax + Adrenaline FOV rush + Self-aim tilt + Blast Recoil Shake
      const focusTable = crateOpen || v.showRackReveal || showBriefcase;
      const adrenalineZoom = v.awaitingStealTarget || activeItemAnim?.itemId === 'adrenaline';
      const targetFov = adrenalineZoom ? 43 : p.localAimDirection === 'self' ? 46 : 50;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 0.12);
      camera.updateProjectionMatrix();

      const baseCamZ = crateOpen ? 1.42 : v.showRackReveal ? 1.38 : 1.66;
      const baseCamY = crateOpen ? 0.98 : v.showRackReveal ? 0.95 : 1.04;
      const targetCamX = pointerNormX * 0.068;
      const targetCamY = baseCamY + pointerNormY * 0.036 + Math.sin(t * 1.4) * 0.008;
      const shakeMag = p.screenShake ? 0.095 : recoilKick * 0.06;
      const shakeX = shakeMag > 0.002 ? (Math.random() - 0.5) * shakeMag : 0;
      const shakeY = shakeMag > 0.002 ? (Math.random() - 0.5) * shakeMag : 0;

      camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, 0.08) + shakeX;
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, 0.08) + shakeY;
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, baseCamZ, 0.08);
      camera.lookAt(0.05, focusTable ? 0.06 : 0.14, focusTable ? 0.08 : -0.18);

      // 7. Shotgun flush on TableSurface (Y=0.003), rear gun mat retreat (Z=-0.34) when crate opens!
      let targetGunRotY = 0;
      let targetGunRotX = loadTilt;
      let targetGunRotZ = 0;
      let targetGunY = 0.003;
      let targetGunZ = -0.32;

      if (showBriefcase || crateOpen || v.showRackReveal) {
        targetGunZ = -0.34;
        targetGunY = 0.004;
      } else if (shellLoadState.active) {
        targetGunY = 0.22 + loadHandPulse * 0.015;
        targetGunZ = -0.22;
        targetGunRotY = 0.18;
      } else if (p.localAimDirection === 'opponent') {
        targetGunRotY = Math.PI / 2;
        targetGunY = 0.24;
        targetGunZ = 0.08 + recoilKick * 0.16;
        targetGunRotZ = recoilKick * 0.20;
      } else if (p.localAimDirection === 'self') {
        targetGunRotY = -Math.PI / 2;
        targetGunY = 0.34;
        targetGunZ = 0.48 - recoilKick * 0.16;
        targetGunRotZ = -0.12 - recoilKick * 0.20;
      } else if (p.aimSelectMode) {
        targetGunY = 0.16 + Math.sin(t * 4.5) * 0.012;
        targetGunZ = -0.02;
      } else if (hoveredTag?.kind === 'shotgun' && p.canInteract) {
        targetGunY = 0.055;
        targetGunZ = -0.24;
      }

      shotgunPivot.rotation.x = THREE.MathUtils.lerp(shotgunPivot.rotation.x, targetGunRotX, 0.16);
      shotgunPivot.rotation.y = THREE.MathUtils.lerp(shotgunPivot.rotation.y, targetGunRotY, 0.18);
      shotgunPivot.rotation.z = THREE.MathUtils.lerp(shotgunPivot.rotation.z, targetGunRotZ, 0.22);
      shotgunPivot.position.y = THREE.MathUtils.lerp(shotgunPivot.position.y, targetGunY, 0.18);
      shotgunPivot.position.z = THREE.MathUtils.lerp(shotgunPivot.position.z, targetGunZ, 0.18);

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

      // 8. Articulated Trenchcoat Dealer + Clamped Hit Recoil + Dynamic Sleeves + Locked Handcuffs!
      const oppDead = oppState.hp <= 0;
      const oppHurt =
        v.dealerMood === 'hurt' ||
        (p.flashKind === 'live' && v.lastShotOutcome?.target === oppSeat);
      const isDealerTurn = v.turnSeat === oppSeat && !v.finished && !v.showRackReveal;
      const dealerAiming =
        isDealerTurn && (p.localAimDirection === 'self' || p.localAimDirection === 'opponent');

      const targetDealerY = oppDead
        ? -0.74
        : oppHurt
          ? -0.10
          : 0.02 + Math.sin(t * 1.65) * 0.016;
      const targetDealerZ = oppHurt ? -1.04 : isDealerTurn ? -0.78 : -0.84;
      // Clamped recoil (-0.16 rad max) so skull face & jaw NEVER break or clip!
      const targetDealerRotX = oppHurt ? -0.16 : v.dealerMood === 'grin' ? 0.09 : 0;

      dealerPivot.position.y = THREE.MathUtils.lerp(dealerPivot.position.y, targetDealerY, 0.12);
      dealerPivot.position.z = THREE.MathUtils.lerp(dealerPivot.position.z, targetDealerZ, 0.12);
      dealerPivot.rotation.x = THREE.MathUtils.lerp(dealerPivot.rotation.x, targetDealerRotX, 0.14);
      dealerPivot.rotation.y = THREE.MathUtils.lerp(
        dealerPivot.rotation.y,
        pointerNormX * 0.14,
        0.06,
      );

      // Clamped Jaw motion (+0.09 rad on hurt) so lower mandible stays cleanly seated
      if (dealerJawNode) {
        const jawTarget = oppHurt
          ? 0.09
          : v.dealerMood === 'grin'
            ? 0.08 + Math.sin(t * 5.5) * 0.02
            : 0.015 + Math.sin(t * 1.9) * 0.01;
        dealerJawNode.rotation.x = THREE.MathUtils.lerp(dealerJawNode.rotation.x, jawTarget, 0.15);
      }
      if (dealerHeadNode) {
        dealerHeadNode.rotation.z = THREE.MathUtils.lerp(
          dealerHeadNode.rotation.z,
          v.dealerMood === 'grin' ? Math.sin(t * 2.2) * 0.05 : 0,
          0.08,
        );
        // Lock soft dealerFaceSpot directly onto DealerHead world position!
        dealerHeadNode.getWorldPosition(tmpHeadWorld);
        dealerFaceSpot.target.position.copy(tmpHeadWorld);
        dealerFaceSpot.target.updateMatrixWorld();
      }

      // Articulated Gloved Hands + Handcuff Wrist Lock + Dynamic Trenchcoat Sleeves
      if (dealerHandL && dealerHandR) {
        const targetL = handLBase.clone();
        const targetR = handRBase.clone();
        if (oppState.handcuffed) {
          // Pull both wrists closely together in front so handcuffs lock cleanly onto both wrists!
          targetL.set(-0.072, 0.055, 0.25);
          targetR.set( 0.072, 0.055, 0.25);
        } else if (shellLoadState.active) {
          targetL.set(-0.14, 0.20, 0.44);
          targetR.set(0.06, 0.14 + loadHandPulse * 0.08, 0.42 + loadHandPulse * 0.06);
        } else if (dealerAiming) {
          targetL.set(-0.08, 0.22, 0.48);
          targetR.set(0.08, 0.20, 0.44);
        } else if (activeItemAnim && !activeItemAnim.isPlayer) {
          targetR.set(0.04, 0.22, 0.38);
          targetL.set(-0.22, 0.08, 0.26);
        } else if (isDealerTurn) {
          targetL.set(-0.20, 0.09 + Math.sin(t * 2.8) * 0.012, 0.30);
          targetR.set(0.20, 0.09 + Math.cos(t * 2.8) * 0.012, 0.30);
        } else {
          targetL.y += Math.sin(t * 1.8) * 0.008;
          targetR.y += Math.sin(t * 1.8 + 1.1) * 0.008;
        }
        dealerHandL.position.lerp(targetL, 0.14);
        dealerHandR.position.lerp(targetR, 0.14);

        // Bridge dark trenchcoat sleeves seamlessly from shoulders to wrists every frame!
        updateCoatSleeve(dealerSleeveL, dealerShoulderL, dealerHandL);
        updateCoatSleeve(dealerSleeveR, dealerShoulderR, dealerHandR);

        // Lock handcuff mesh precisely to the midpoint of both cuffed wrists!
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
      vfx.dispose();
      crtTexture.dispose();
      crtScreenMat.dispose();
      volConeGeo.dispose();
      volConeMat.dispose();
      volConeTex.dispose();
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
