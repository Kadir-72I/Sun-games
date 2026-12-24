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
  ps1Mode = true,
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
    scene.background = new THREE.Color(0x010101);
    scene.fog = new THREE.FogExp2(0x010101, 0.25);

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.05,
      30,
    );
    camera.position.set(0, 1.04, 1.66);
    camera.lookAt(0.06, 0.14, -0.18);

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    const gpuTier = detectGpuTier(renderer.getContext());
    const maxNormalDpr = gpuTier === 'low' ? 0.9 : gpuTier === 'medium' ? 1.15 : 1.5;
    let perfCtrl: AdaptivePerfController | null = null;
    const applyRenderResolution = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const isPs1 = propsRef.current.ps1Mode;
      const dpr = isPs1 ? 0.56 : Math.min(window.devicePixelRatio || 1, maxNormalDpr);
      renderer.setPixelRatio(dpr);
      perfCtrl?.setTargetBounds(dpr, isPs1 ? 0.52 : 0.58, dpr);
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.imageRendering = isPs1 ? 'pixelated' : 'auto';
    };
    applyRenderResolution();
    renderer.shadowMap.enabled = gpuTier !== 'low';
    renderer.shadowMap.type = gpuTier === 'high' ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    // ================= INDUSTRIAL HORROR LIGHTING =================
    const ambient = new THREE.AmbientLight(0x26211c, 0.36);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0x4a4034, 0x050404, 0.32);
    scene.add(hemi);

    const overheadSpot = new THREE.SpotLight(0xffdca0, 10.2, 8.2, Math.PI * 0.34, 0.68, 1.35);
    overheadSpot.position.set(0, 1.44, 0.04);
    overheadSpot.target.position.set(0, 0, -0.06);
    overheadSpot.castShadow = gpuTier !== 'low';
    const bsShadowSize = gpuTier === 'high' ? 1024 : 512;
    overheadSpot.shadow.mapSize.set(bsShadowSize, bsShadowSize);
    overheadSpot.shadow.bias = -0.0005;
    scene.add(overheadSpot);
    scene.add(overheadSpot.target);

    perfCtrl = new AdaptivePerfController({
      renderer,
      initialDpr: Math.min(window.devicePixelRatio || 1, maxNormalDpr),
      minDpr: 0.56,
      maxDpr: Math.min(window.devicePixelRatio || 1, maxNormalDpr),
      shadowLights: [overheadSpot],
      shadowIntervalFrames: gpuTier === 'high' ? 2 : 3,
    });

    // Low eerie tungsten uplight highlighting Dealer's cheekbones & teeth while eye voids stay pitch black!
    const dealerFaceSpot = new THREE.SpotLight(0xffcba0, 3.6, 3.4, Math.PI * 0.28, 0.72, 1.55);
    dealerFaceSpot.position.set(0, 1.16, -0.30);
    dealerFaceSpot.target.position.set(0, 0.56, -0.84);
    scene.add(dealerFaceSpot);
    scene.add(dealerFaceSpot.target);

    // Cold blue-grey industrial rim behind Dealer
    const dealerRim = new THREE.PointLight(0x527598, 1.3, 2.8, 1.8);
    dealerRim.position.set(0, 0.88, -1.26);
    scene.add(dealerRim);

    // Green CRT spill on right edge
    const crtGlow = new THREE.PointLight(0x22c55e, 1.05, 1.6, 2.0);
    crtGlow.position.set(0.96, 0.28, -0.26);
    scene.add(crtGlow);

    // Crate reveal light
    const crateSpot = new THREE.PointLight(0xfbbf24, 0, 1.5, 2.0);
    crateSpot.position.set(0, 0.42, 0.22);
    scene.add(crateSpot);

    const muzzleLight = new THREE.PointLight(0xff8c24, 0, 5.5, 1.3);
    muzzleLight.position.set(0, 0.25, 0);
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
    shotgunPivot.position.set(0, 0.075, 0.02);
    scene.add(shotgunPivot);

    const dealerPivot = new THREE.Group();
    dealerPivot.position.set(0, 0.02, -0.84);
    scene.add(dealerPivot);

    const cratePivot = new THREE.Group();
    cratePivot.position.set(0, -0.55, 0.22);
    scene.add(cratePivot);
    const cratePreviewPivot = new THREE.Group();
    cratePreviewPivot.position.set(0, 0.13, 0);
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
    let dealerHandL: THREE.Object3D | null = null;
    let dealerHandR: THREE.Object3D | null = null;
    let handLBase = new THREE.Vector3(-0.30, 0.12, 0.22);
    let handRBase = new THREE.Vector3(0.30, 0.12, 0.22);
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
          const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (mat && mat.map) {
            mat.map.magFilter = THREE.NearestFilter;
            mat.map.minFilter = THREE.NearestFilter;
            mat.map.needsUpdate = true;
          }
        }
      });
    };

    const loadGlb = (file: string, onLoaded: (g: THREE.Group) => void) => {
      loader.load(
        `/models/buckshot/${file}?v=6`,
        (gltf) => {
          prepGlb(gltf.scene);
          templates.set(file, gltf.scene);
          onLoaded(gltf.scene);
          setLoadedModelsCount((c) => c + 1);
        },
        undefined,
        () => {},
      );
    };

    // 1. Table & Underground Club Room + Cuttable Defib Wires + Swinging Overhead Lamp
    loadGlb('table_room.glb', (g) => {
      overheadLampPivot = g.getObjectByName('OverheadLampPivot') ?? null;
      playerWireIntact = g.getObjectByName('PlayerDefibWireIntact') ?? null;
      playerWireCut = g.getObjectByName('PlayerDefibWireCut') ?? null;
      dealerWireIntact = g.getObjectByName('DealerDefibWireIntact') ?? null;
      dealerWireCut = g.getObjectByName('DealerDefibWireCut') ?? null;
      if (playerWireCut) playerWireCut.visible = false;
      if (dealerWireCut) dealerWireCut.visible = false;
      scene.add(g);
      sceneSyncRef.current.syncDynamicObjects?.();
    });

    // 2. CRT-09 Industrial Monitor (angled cleanly in right-side view!)
    loadGlb('crt_monitor.glb', (g) => {
      g.position.set(1.02, 0.0, -0.26);
      g.rotation.y = -0.58;
      g.scale.setScalar(0.92);
      g.traverse((child) => {
        if ((child as THREE.Mesh).isMesh && child.name.includes('CRTScreen')) {
          (child as THREE.Mesh).material = crtScreenMat;
        }
      });
      scene.add(g);
    });

    // 3. Articulated Buckshot Dealer (Head + Jaw + Floating Hands!)
    loadGlb('dealer.glb', (g) => {
      g.scale.setScalar(1.22);
      dealerHeadNode = g.getObjectByName('DealerHead') ?? null;
      dealerJawNode = g.getObjectByName('DealerJaw') ?? null;
      dealerHandL = g.getObjectByName('DealerHandL') ?? null;
      dealerHandR = g.getObjectByName('DealerHandR') ?? null;
      if (dealerHandL) handLBase.copy(dealerHandL.position);
      if (dealerHandR) handRBase.copy(dealerHandR.position);
      dealerPivot.add(g);
      interactiveRoots.push({ obj: dealerPivot, tag: { kind: 'dealer' } });
    });

    // 4. Hinged Steel Item Crate
    loadGlb('item_crate.glb', (g) => {
      g.scale.setScalar(1.25);
      crateLidPivot = g.getObjectByName('CrateLidPivot') ?? null;
      cratePivot.add(g);
      interactiveRoots.push({ obj: cratePivot, tag: { kind: 'crate' } });
      sceneSyncRef.current.syncDynamicObjects?.();
    });

    // 5. Heavy Cash Briefcase (Double or Nothing / Victory!)
    loadGlb('cash_briefcase.glb', (g) => {
      g.scale.setScalar(1.15);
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

    loadGlb('shotgun.glb', (g) => {
      g.scale.setScalar(0.95);
      fullShotgunRig = extractShotgunRig(g);
      shotgunPivot.add(g);
      // Generous invisible hitbox so clicking the 3D shotgun to raise diegetic aiming reticles always hits!
      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(1.12, 0.18, 0.20),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      hitBox.position.set(0.06, 0.01, 0);
      shotgunPivot.add(hitBox);
      interactiveRoots.push({ obj: shotgunPivot, tag: { kind: 'shotgun' } });
      sceneSyncRef.current.syncDynamicObjects?.();
    });
    loadGlb('shotgun_sawed.glb', (g) => {
      g.scale.setScalar(0.95);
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
          dealerCuffsObj.scale.setScalar(2.4);
          dealerCuffsObj.position.set(0, 0.14, 0.24);
          dealerCuffsObj.visible = false;
          dealerPivot.add(dealerCuffsObj);
        }
        sceneSyncRef.current.syncDynamicObjects?.();
      });
    });

    // ================= DYNAMIC SCENE SYNC =================
    const clearGroup = (grp: THREE.Group) => {
      while (grp.children.length > 0) grp.remove(grp.children[0]);
    };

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

      if (fullShotgunRig && sawedShotgunRig) {
        fullShotgunRig.root.visible = !v.sawedOff;
        sawedShotgunRig.root.visible = v.sawedOff;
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
        vfx.spawnSparks(new THREE.Vector3(0.94, 0.18, -0.20), 0x34d399, 24, 2.2);
        vfx.spawnSparks(new THREE.Vector3(0.94, 0.18, -0.20), 0xfef08a, 16, 1.8);
      }
      if ((cutMask & 2) && !(prevCutMaskRef.current & 2)) {
        vfx.spawnSparks(new THREE.Vector3(1.03, 0.18, -0.20), 0xf87171, 24, 2.2);
        vfx.spawnSparks(new THREE.Vector3(1.03, 0.18, -0.20), 0xfef08a, 16, 1.8);
      }
      prevCutMaskRef.current = cutMask;

      // Which player slots are still waiting inside the crate or mid-flight?
      const hiddenSlots = new Set<number>(p.crateQueue.map((q) => q.slotIndex));
      for (const f of activeFlyingItems) hiddenSlots.add(f.slotIndex);

      clearGroup(cratePreviewPivot);
      if (p.crateQueue.length > 0) {
        const nextInCrate = p.crateQueue[0];
        const tpl = templates.get(ITEM_MODEL_FILES[nextInCrate.itemId]);
        if (tpl) {
          const clone = tpl.clone(true);
          clone.scale.setScalar(1.45);
          cratePreviewPivot.add(clone);
        }
      }

      for (let i = interactiveRoots.length - 1; i >= 0; i--) {
        if (
          interactiveRoots[i].tag.kind === 'my_item' ||
          interactiveRoots[i].tag.kind === 'opp_item'
        ) {
          interactiveRoots.splice(i, 1);
        }
      }

      // Player's 8-slot table tray items
      clearGroup(myItemsGroup);
      myState.items.forEach((itemId, idx) => {
        if (hiddenSlots.has(idx)) return;
        const tpl = templates.get(ITEM_MODEL_FILES[itemId]);
        if (!tpl) return;
        const clone = tpl.clone(true);
        const sx = -0.77 + idx * 0.22;
        clone.position.set(sx, 0.006, 0.48);
        clone.scale.setScalar(1.32);
        clone.userData = { baseY: 0.006, slotIndex: idx, itemId };
        myItemsGroup.add(clone);
        interactiveRoots.push({
          obj: clone,
          tag: { kind: 'my_item', slotIndex: idx, itemId },
        });
      });

      // Opponent's 8-slot table tray items
      clearGroup(oppItemsGroup);
      oppState.items.forEach((itemId, idx) => {
        const tpl = templates.get(ITEM_MODEL_FILES[itemId]);
        if (!tpl) return;
        const clone = tpl.clone(true);
        const sx = -0.77 + idx * 0.22;
        clone.position.set(sx, 0.006, -0.48);
        clone.rotation.y = Math.PI;
        clone.scale.setScalar(1.24);
        clone.userData = { baseY: 0.006, slotIndex: idx, itemId };
        oppItemsGroup.add(clone);
        interactiveRoots.push({
          obj: clone,
          tag: { kind: 'opp_item', slotIndex: idx, itemId },
        });
      });

      // Open 3D Shell Rack Lineup
      clearGroup(rackShellsGroup);
      if (v.showRackReveal && p.crateQueue.length === 0) {
        const shells: ShellType[] = [];
        for (let i = 0; i < v.revealedLoadout.live; i++) shells.push('live');
        for (let i = 0; i < v.revealedLoadout.blank; i++) shells.push('blank');
        const spacing = 0.078;
        const startX = -((shells.length - 1) * spacing) / 2;
        shells.forEach((sh, i) => {
          const tpl = templates.get(sh === 'live' ? 'shell_live.glb' : 'shell_blank.glb');
          if (!tpl) return;
          const clone = tpl.clone(true);
          clone.position.set(startX + i * spacing, 0.010, 0.14);
          clone.scale.setScalar(1.95);
          rackShellsGroup.add(clone);
        });
      }

      // Spent brass shells on left outer edge
      clearGroup(spentShellsGroup);
      v.ejectedHistory.forEach((ej, i) => {
        const tpl = templates.get(ej.shell === 'live' ? 'shell_live.glb' : 'shell_blank.glb');
        if (!tpl) return;
        const clone = tpl.clone(true);
        const col = i % 4;
        const row = Math.floor(i / 4);
        clone.position.set(-0.92 + col * 0.068, 0.015, -0.14 + row * 0.09);
        clone.rotation.set(Math.PI / 2, 0.4 + ((ej.id * 1.7) % 2.4), 0);
        clone.scale.setScalar(1.42);
        spentShellsGroup.add(clone);
      });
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
      clone.scale.setScalar(1.32);
      const start = new THREE.Vector3(0, 0.22, 0.22);
      const end = new THREE.Vector3(-0.77 + slotIndex * 0.22, 0.006, 0.48);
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

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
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

      // 1. Flickering overhead tungsten spotlight + physical swinging lamp!
      const flicker =
        0.92 +
        Math.sin(t * 7.8) * 0.03 +
        Math.sin(t * 21.4) * 0.02 +
        (Math.random() < 0.012 ? -0.15 : 0);
      overheadSpot.intensity = 10.2 * flicker;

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

      // 2. 3D Item Crate rise & lid open
      const targetCrateY = crateOpen ? 0.008 : -0.55;
      cratePivot.position.y = THREE.MathUtils.lerp(cratePivot.position.y, targetCrateY, 0.14);
      crateSpot.intensity = THREE.MathUtils.lerp(crateSpot.intensity, crateOpen ? 2.5 : 0.0, 0.14);
      if (crateLidPivot) {
        crateLidPivot.rotation.x = THREE.MathUtils.lerp(
          crateLidPivot.rotation.x,
          crateOpen ? -1.78 : 0.0,
          0.14,
        );
      }
      if (crateOpen) {
        cratePreviewPivot.position.y = 0.155 + Math.sin(t * 3.8) * 0.016;
        cratePreviewPivot.rotation.y += dt * 1.4;
      }

      // 2b. 3D Cash Briefcase rise & open on Double or Nothing / Classic Victory!
      briefcasePivot.visible = showBriefcase || briefcasePivot.position.y > -0.48;
      briefcasePivot.position.y = THREE.MathUtils.lerp(
        briefcasePivot.position.y,
        showBriefcase ? 0.008 : -0.55,
        0.10,
      );
      if (briefcaseLidPivot) {
        briefcaseLidPivot.rotation.x = THREE.MathUtils.lerp(
          briefcaseLidPivot.rotation.x,
          showBriefcase && briefcasePivot.position.y > -0.05 ? -1.65 : 0.0,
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
              lampSwingVel += 0.6;
            }
          },
        );
        if (!alive) {
          clearGroup(activeItemAnimGroup);
          activeItemAnim = null;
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
      const targetFov = adrenalineZoom ? 44 : p.localAimDirection === 'self' ? 47 : 52;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 0.12);
      camera.updateProjectionMatrix();

      const baseCamZ = crateOpen ? 1.38 : v.showRackReveal ? 1.34 : 1.66;
      const baseCamY = crateOpen ? 0.96 : v.showRackReveal ? 0.94 : 1.04;
      const targetCamX = pointerNormX * 0.068;
      const targetCamY = baseCamY + pointerNormY * 0.036 + Math.sin(t * 1.4) * 0.008;
      const shakeMag = p.screenShake ? 0.095 : recoilKick * 0.06;
      const shakeX = shakeMag > 0.002 ? (Math.random() - 0.5) * shakeMag : 0;
      const shakeY = shakeMag > 0.002 ? (Math.random() - 0.5) * shakeMag : 0;

      camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, 0.08) + shakeX;
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, 0.08) + shakeY;
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, baseCamZ, 0.08);
      camera.lookAt(0.05, focusTable ? 0.06 : 0.14, focusTable ? 0.12 : -0.18);

      // 7. Shotgun positioning, aiming, shell-load tilt & articulated Pump/Bolt cycle!
      let targetGunRotY = 0;
      let targetGunRotX = loadTilt;
      let targetGunRotZ = 0;
      let targetGunY = 0.075;
      let targetGunZ = 0.02;

      if (showBriefcase) {
        targetGunZ = -0.34;
        targetGunY = 0.065;
      } else if (shellLoadState.active) {
        targetGunY = 0.28 + loadHandPulse * 0.015;
        targetGunZ = -0.18;
        targetGunRotY = 0.18;
      } else if (crateOpen || v.showRackReveal) {
        targetGunZ = -0.22;
      } else if (p.localAimDirection === 'opponent') {
        targetGunRotY = Math.PI / 2;
        targetGunY = 0.29;
        targetGunZ = 0.10 + recoilKick * 0.16;
        targetGunRotZ = recoilKick * 0.22;
      } else if (p.localAimDirection === 'self') {
        targetGunRotY = -Math.PI / 2;
        targetGunY = 0.38;
        targetGunZ = 0.50 - recoilKick * 0.18;
        targetGunRotZ = -0.12 - recoilKick * 0.22;
      } else if (p.aimSelectMode) {
        targetGunY = 0.21 + Math.sin(t * 4.5) * 0.012;
        targetGunZ = 0.14;
      } else if (hoveredTag?.kind === 'shotgun' && p.canInteract) {
        targetGunY = 0.125;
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

      // 8. Eerie Articulated Buckshot Dealer (Head, Jaw & Floating Hands!)
      const oppDead = oppState.hp <= 0;
      const oppHurt =
        v.dealerMood === 'hurt' ||
        (p.flashKind === 'live' && v.lastShotOutcome?.target === oppSeat);
      const isDealerTurn = v.turnSeat === oppSeat && !v.finished && !v.showRackReveal;
      const dealerAiming =
        isDealerTurn && (p.localAimDirection === 'self' || p.localAimDirection === 'opponent');

      const targetDealerY = oppDead
        ? -0.72
        : oppHurt
          ? -0.22
          : 0.02 + Math.sin(t * 1.65) * 0.022;
      const targetDealerZ = oppHurt ? -1.26 : isDealerTurn ? -0.76 : -0.84;
      const targetDealerRotX = oppHurt ? -0.45 : v.dealerMood === 'grin' ? 0.12 : 0;

      dealerPivot.position.y = THREE.MathUtils.lerp(dealerPivot.position.y, targetDealerY, 0.11);
      dealerPivot.position.z = THREE.MathUtils.lerp(dealerPivot.position.z, targetDealerZ, 0.11);
      dealerPivot.rotation.x = THREE.MathUtils.lerp(dealerPivot.rotation.x, targetDealerRotX, 0.14);
      dealerPivot.rotation.y = THREE.MathUtils.lerp(
        dealerPivot.rotation.y,
        pointerNormX * 0.18,
        0.06,
      );

      // Articulated Jaw motion (wide grin / hurt drop / subtle creepy breathing)
      if (dealerJawNode) {
        const jawTarget = oppHurt
          ? 0.26
          : v.dealerMood === 'grin'
            ? 0.12 + Math.sin(t * 6) * 0.03
            : 0.02 + Math.sin(t * 1.9) * 0.015;
        dealerJawNode.rotation.x = THREE.MathUtils.lerp(dealerJawNode.rotation.x, jawTarget, 0.15);
      }
      if (dealerHeadNode) {
        dealerHeadNode.rotation.z = THREE.MathUtils.lerp(
          dealerHeadNode.rotation.z,
          v.dealerMood === 'grin' ? Math.sin(t * 2.2) * 0.06 : 0,
          0.08,
        );
      }

      // Articulated Floating Hands (Shell loading, gripping shotgun, using item, or idle creep!)
      if (dealerHandL && dealerHandR) {
        const targetL = handLBase.clone();
        const targetR = handRBase.clone();
        if (shellLoadState.active) {
          targetL.set(-0.14, 0.24, 0.50);
          targetR.set(0.06, 0.16 + loadHandPulse * 0.10, 0.48 + loadHandPulse * 0.08);
        } else if (dealerAiming) {
          targetL.set(-0.08, 0.26, 0.56);
          targetR.set(0.08, 0.24, 0.50);
        } else if (activeItemAnim && !activeItemAnim.isPlayer) {
          targetR.set(0.04, 0.26, 0.44);
          targetL.set(-0.26, 0.14, 0.28);
        } else if (isDealerTurn) {
          targetL.set(-0.22, 0.17 + Math.sin(t * 2.8) * 0.015, 0.34);
          targetR.set(0.22, 0.17 + Math.cos(t * 2.8) * 0.015, 0.34);
        } else {
          targetL.y += Math.sin(t * 1.8) * 0.018;
          targetR.y += Math.sin(t * 1.8 + 1.1) * 0.018;
        }
        dealerHandL.position.lerp(targetL, 0.14);
        dealerHandR.position.lerp(targetR, 0.14);
      }

      // 9. Hover float on table items
      myItemsGroup.children.forEach((child) => {
        const isHov =
          !crateOpen &&
          hoveredTag?.kind === 'my_item' &&
          hoveredTag.slotIndex === child.userData.slotIndex;
        const baseY = (child.userData.baseY as number) || 0.006;
        child.position.y = THREE.MathUtils.lerp(
          child.position.y,
          isHov && p.canInteract ? baseY + 0.055 : baseY,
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
        const baseY = (child.userData.baseY as number) || 0.006;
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

      // 11. Step all 3D particles & muzzle flash
      if (document.hidden) return;
      perfCtrl?.tick(dt);
      vfx.update(dt);

      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      vfx.dispose();
      crtTexture.dispose();
      crtScreenMat.dispose();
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
