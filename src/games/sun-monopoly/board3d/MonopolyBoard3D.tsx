import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AdaptivePerfController, detectGpuTier } from '../../../engine/gpuPerf';
import { Loader2 } from 'lucide-react';
import { MONOPOLY_ASSET_PORTRAITS } from '../constants';
import { getBoardForState, getCurrentPlayer } from '../engine';
import type { MonopolyState, TokenId } from '../types';
import { instantiateMonopolyAsset, preloadMonopolyAssets } from './assetLoader';
import {
  BOARD_SPAN,
  BOARD_TOP_Y,
  FRAME_OUTER,
  INNER_SPAN,
  buildClockwisePath,
  getBuildingSlotTransform,
  getDieLandingQuaternion,
  getTileTransform,
  getTokenSlotPosition,
  tileLocalToWorld,
} from './boardLayout';
import {
  createCenterBaizeTexture,
  createMahoganyTexture,
  createTileTexture,
} from './tileTextures';
import { MonopolyVfxSystem } from './vfx';

export type GraphicsQuality = 'low' | 'medium' | 'high';
export type CameraPreset = 'overview' | 'follow' | 'top';

export interface MonopolyBoard3DProps {
  state: MonopolyState;
  diceRollSeq: number;
  quality: GraphicsQuality;
  camPreset: CameraPreset;
  camRequestSeq: number;
  onTileClick: (tileIndex: number) => void;
  onHoverTile: (tileIndex: number | null) => void;
}

interface TokenRig {
  playerId: string;
  token: TokenId;
  color: string;
  group: THREE.Group;
  visualTile: number;
  inJail: boolean;
  queue: number[];
  stepProgress: number;
  stepFrom: THREE.Vector3;
  stepTo: THREE.Vector3;
  targetPos: THREE.Vector3;
  targetYaw: number;
  squash: number;
  jailJump: boolean;
}

interface BuildingRig {
  key: string;
  group: THREE.Group;
  targetY: number;
  dropProgress: number;
}

interface DieAnimState {
  active: boolean;
  elapsed: number;
  duration: number;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startQuat: THREE.Quaternion;
  endQuat: THREE.Quaternion;
  spinAxis: THREE.Vector3;
  bounce1Triggered: boolean;
  bounce2Triggered: boolean;
}

function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export const MonopolyBoard3D: React.FC<MonopolyBoard3DProps> = ({
  state,
  diceRollSeq,
  quality,
  camPreset,
  camRequestSeq,
  onTileClick,
  onHoverTile,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [assetsReady, setAssetsReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState({ loaded: 0, total: 17 });

  const stateRef = useRef(state);
  stateRef.current = state;
  const onTileClickRef = useRef(onTileClick);
  onTileClickRef.current = onTileClick;
  const onHoverTileRef = useRef(onHoverTile);
  onHoverTileRef.current = onHoverTile;
  const qualityRef = useRef<GraphicsQuality>(quality);
  qualityRef.current = quality;
  const camPresetRef = useRef<CameraPreset>(camPreset);
  camPresetRef.current = camPreset;

  const sceneCtxRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    keyLight: THREE.DirectionalLight;
    vfx: MonopolyVfxSystem;
    tileMeshes: THREE.Mesh[];
    tileTexKey: string[];
    tokens: Map<string, TokenRig>;
    buildings: Map<string, BuildingRig>;
    dice: [THREE.Group | null, THREE.Group | null];
    dieAnims: [DieAnimState, DieAnimState];
    turnHalo: THREE.Mesh;
    hoverOutline: THREE.Mesh;
    sunMonument: THREE.Group | null;
    goToJailCorner: THREE.Group | null;
    chanceDeck: THREE.Group | null;
    communityDeck: THREE.Group | null;
    centerBaizeMat: THREE.MeshStandardMaterial;
    loadedBoardId: string;
    camAutoLerp: boolean;
    camGoalPos: THREE.Vector3;
    camGoalTarget: THREE.Vector3;
    lastDiceSeq: number;
    prevDrawnCardId: string | null;
    cardLiftTimer: { deck: 'chance' | 'community' | null; t: number };
    syncState: (st: MonopolyState) => void;
    triggerDiceRoll: (v1: number, v2: number) => void;
    applyCameraPreset: (preset: CameraPreset) => void;
    applyQuality: (q: GraphicsQuality) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    let disposed = false;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x030e09);
    scene.fog = new THREE.FogExp2(0x030e09, 0.015);

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 95);
    camera.position.set(0, 14.2, 13.0);

    const renderer = new THREE.WebGLRenderer({
      antialias: quality !== 'low',
      powerPreference: 'high-performance',
    });
    const gpuTier = detectGpuTier(renderer.getContext());
    const initDpr = Math.min(
      window.devicePixelRatio || 1,
      gpuTier === 'low' ? 0.92 : gpuTier === 'medium' ? 1.15 : 1.45,
    );
    renderer.setPixelRatio(initDpr);
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = gpuTier !== 'low';
    renderer.shadowMap.type = gpuTier === 'high' ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.88;

    const hemi = new THREE.HemisphereLight(0xfff6dc, 0x0a2e1e, 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1d0, 2.2);
    keyLight.position.set(8.5, 17.5, 9.5);
    keyLight.castShadow = gpuTier !== 'low';
    const monoShadowSize = gpuTier === 'high' ? 1024 : 512;
    keyLight.shadow.mapSize.set(monoShadowSize, monoShadowSize);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    const dShadow = 10.5;
    keyLight.shadow.camera.left = -dShadow;
    keyLight.shadow.camera.right = dShadow;
    keyLight.shadow.camera.top = dShadow;
    keyLight.shadow.camera.bottom = -dShadow;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const perfCtrl = new AdaptivePerfController({
      renderer,
      initialDpr: initDpr,
      minDpr: 0.6,
      maxDpr: initDpr,
      shadowLights: [keyLight],
      shadowIntervalFrames: gpuTier === 'high' ? 3 : 5,
    });

    const rimLight = new THREE.DirectionalLight(0x4ade80, 0.65);
    rimLight.position.set(-10, 9, -11);
    scene.add(rimLight);

    const warmCenterGlow = new THREE.PointLight(0xffd27d, 4.4, 11.5, 1.5);
    warmCenterGlow.position.set(0, 2.8, 0);
    scene.add(warmCenterGlow);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 6.2;
    controls.maxDistance = 24.5;
    controls.maxPolarAngle = Math.PI / 2.25;
    controls.minPolarAngle = 0.08;
    controls.target.set(0, 0.35, 0.35);
    controls.update();

    const studioFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70),
      new THREE.MeshStandardMaterial({
        color: 0x04130c,
        roughness: 0.78,
        metalness: 0.08,
      }),
    );
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.position.y = -0.01;
    studioFloor.receiveShadow = true;
    scene.add(studioFloor);

    const mahoganyTex = createMahoganyTexture();
    const mahoganyMat = new THREE.MeshStandardMaterial({
      map: mahoganyTex,
      roughness: 0.28,
      metalness: 0.06,
    });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xe6b84c,
      metalness: 0.94,
      roughness: 0.22,
    });

    const boardBase = new THREE.Mesh(
      new THREE.BoxGeometry(FRAME_OUTER, BOARD_TOP_Y, FRAME_OUTER),
      mahoganyMat,
    );
    boardBase.position.y = BOARD_TOP_Y / 2;
    boardBase.receiveShadow = true;
    boardBase.castShadow = true;
    scene.add(boardBase);

    const boardApron = new THREE.Mesh(
      new THREE.BoxGeometry(FRAME_OUTER + 0.36, 0.14, FRAME_OUTER + 0.36),
      mahoganyMat,
    );
    boardApron.position.y = 0.07;
    boardApron.receiveShadow = true;
    scene.add(boardApron);

    const makeFrameBars = (span: number, thickness: number, heightY: number) => {
      const h = 0.055;
      const g = new THREE.Group();
      const n = new THREE.Mesh(new THREE.BoxGeometry(span + thickness, h, thickness), goldTrimMat);
      n.position.set(0, heightY, -span / 2);
      const s = n.clone();
      s.position.set(0, heightY, span / 2);
      const e = new THREE.Mesh(new THREE.BoxGeometry(thickness, h, span + thickness), goldTrimMat);
      e.position.set(span / 2, heightY, 0);
      const w = e.clone();
      w.position.set(-span / 2, heightY, 0);
      g.add(n, s, e, w);
      return g;
    };
    scene.add(makeFrameBars(BOARD_SPAN + 0.14, 0.11, BOARD_TOP_Y + 0.015));
    scene.add(makeFrameBars(INNER_SPAN + 0.06, 0.075, BOARD_TOP_Y + 0.014));

    const initialBoardId = stateRef.current.rules.boardId;
    const centerBaizeTex = createCenterBaizeTexture(initialBoardId);
    const centerBaizeMat = new THREE.MeshStandardMaterial({
      map: centerBaizeTex,
      roughness: 0.86,
      metalness: 0.04,
    });
    const centerBaize = new THREE.Mesh(
      new THREE.PlaneGeometry(INNER_SPAN, INNER_SPAN),
      centerBaizeMat,
    );
    centerBaize.rotation.x = -Math.PI / 2;
    centerBaize.position.y = BOARD_TOP_Y + 0.008;
    centerBaize.receiveShadow = true;
    scene.add(centerBaize);

    const initialBoard = getBoardForState(stateRef.current);
    const tileMeshes: THREE.Mesh[] = [];
    const tileTexKey: string[] = [];

    for (let i = 0; i < 40; i++) {
      const t = getTileTransform(i);
      const tileData = initialBoard[i];
      const tex = createTileTexture(tileData, null, false);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.42,
        metalness: 0.04,
      });
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(t.width - 0.025, t.depth - 0.025),
        mat,
      );
      plane.rotation.order = 'YXZ';
      plane.rotation.x = -Math.PI / 2;
      plane.rotation.y = t.rotY;
      plane.position.set(t.x, BOARD_TOP_Y + 0.014, t.z);
      plane.receiveShadow = true;
      plane.userData.tileIndex = i;
      scene.add(plane);
      tileMeshes.push(plane);
      tileTexKey.push(`${initialBoardId}|none|0`);
    }

    const turnHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.30, 0.44, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    turnHalo.rotation.x = -Math.PI / 2;
    turnHalo.position.y = BOARD_TOP_Y + 0.025;
    scene.add(turnHalo);

    const hoverOutline = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    hoverOutline.rotation.order = 'YXZ';
    hoverOutline.rotation.x = -Math.PI / 2;
    hoverOutline.visible = false;
    scene.add(hoverOutline);

    const vfx = new MonopolyVfxSystem(scene, 90);
    const propsGroup = new THREE.Group();
    const tokensGroup = new THREE.Group();
    const buildingsGroup = new THREE.Group();
    scene.add(propsGroup, tokensGroup, buildingsGroup);

    const makeIdleDieAnim = (pos: THREE.Vector3): DieAnimState => ({
      active: false,
      elapsed: 0,
      duration: 0.88,
      startPos: pos.clone(),
      endPos: pos.clone(),
      startQuat: new THREE.Quaternion(),
      endQuat: new THREE.Quaternion(),
      spinAxis: new THREE.Vector3(1, 0.4, 0.7).normalize(),
      bounce1Triggered: false,
      bounce2Triggered: false,
    });

    const ctxObj = {
      scene,
      camera,
      renderer,
      controls,
      keyLight,
      vfx,
      tileMeshes,
      tileTexKey,
      tokens: new Map<string, TokenRig>(),
      buildings: new Map<string, BuildingRig>(),
      dice: [null, null] as [THREE.Group | null, THREE.Group | null],
      dieAnims: [
        makeIdleDieAnim(new THREE.Vector3(-0.92, BOARD_TOP_Y + 0.24, 2.35)),
        makeIdleDieAnim(new THREE.Vector3(0.92, BOARD_TOP_Y + 0.24, 2.35)),
      ] as [DieAnimState, DieAnimState],
      turnHalo,
      hoverOutline,
      sunMonument: null as THREE.Group | null,
      goToJailCorner: null as THREE.Group | null,
      chanceDeck: null as THREE.Group | null,
      communityDeck: null as THREE.Group | null,
      centerBaizeMat,
      loadedBoardId: initialBoardId,
      camAutoLerp: false,
      camGoalPos: new THREE.Vector3(0, 14.2, 13.0),
      camGoalTarget: new THREE.Vector3(0, 0.35, 0.35),
      lastDiceSeq: diceRollSeq,
      prevDrawnCardId: stateRef.current.drawnCard?.card.id ?? null,
      cardLiftTimer: { deck: null as 'chance' | 'community' | null, t: 0 },

      applyQuality(q: GraphicsQuality) {
        const dpr = window.devicePixelRatio || 1;
        if (q === 'low' || gpuTier === 'low') {
          const targetDpr = Math.min(dpr, 0.92);
          perfCtrl.setTargetBounds(targetDpr, 0.58, targetDpr);
          renderer.shadowMap.enabled = false;
          keyLight.castShadow = false;
          scene.environmentIntensity = 0.6;
          vfx.rebuildAmbient(0);
        } else if (q === 'medium' || gpuTier === 'medium') {
          const targetDpr = Math.min(dpr, 1.15);
          perfCtrl.setTargetBounds(targetDpr, 0.62, targetDpr);
          renderer.shadowMap.enabled = true;
          keyLight.castShadow = true;
          keyLight.shadow.mapSize.set(512, 512);
          keyLight.shadow.map?.dispose();
          keyLight.shadow.map = null;
          renderer.shadowMap.needsUpdate = true;
          scene.environmentIntensity = 0.78;
          vfx.rebuildAmbient(28);
        } else {
          const targetDpr = Math.min(dpr, 1.45);
          perfCtrl.setTargetBounds(targetDpr, 0.72, targetDpr);
          renderer.shadowMap.enabled = true;
          keyLight.castShadow = true;
          keyLight.shadow.mapSize.set(1024, 1024);
          keyLight.shadow.map?.dispose();
          keyLight.shadow.map = null;
          renderer.shadowMap.needsUpdate = true;
          scene.environmentIntensity = 0.92;
          vfx.rebuildAmbient(60);
        }
      },

      applyCameraPreset(preset: CameraPreset) {
        if (preset === 'overview') {
          ctxObj.camGoalPos.set(0, 14.2, 13.0);
          ctxObj.camGoalTarget.set(0, 0.35, 0.35);
          ctxObj.camAutoLerp = true;
        } else if (preset === 'top') {
          ctxObj.camGoalPos.set(0, 18.2, 2.8);
          ctxObj.camGoalTarget.set(0, 0.35, 0);
          ctxObj.camAutoLerp = true;
        } else if (preset === 'follow') {
          const curP = getCurrentPlayer(stateRef.current);
          if (curP) {
            const rig = ctxObj.tokens.get(curP.id);
            const focus = rig
              ? rig.group.position.clone()
              : getTokenSlotPosition(curP.position, 0, 1, curP.inJail);
            const outward = new THREE.Vector3(focus.x, 0, focus.z);
            if (outward.lengthSq() < 0.1) outward.set(0, 0, 1);
            outward.normalize();
            ctxObj.camGoalTarget.set(focus.x * 0.72, BOARD_TOP_Y + 0.3, focus.z * 0.72);
            ctxObj.camGoalPos.set(
              focus.x + outward.x * 5.8,
              BOARD_TOP_Y + 7.2,
              focus.z + outward.z * 5.8,
            );
            ctxObj.camAutoLerp = true;
          }
        }
      },

      triggerDiceRoll(v1: number, v2: number) {
        const vals = [v1, v2];
        const targets = [
          new THREE.Vector3(-0.92 + (Math.random() - 0.5) * 0.35, BOARD_TOP_Y + 0.24, 2.32 + (Math.random() - 0.5) * 0.3),
          new THREE.Vector3(0.92 + (Math.random() - 0.5) * 0.35, BOARD_TOP_Y + 0.24, 2.38 + (Math.random() - 0.5) * 0.3),
        ];
        for (let i = 0; i < 2; i++) {
          const die = ctxObj.dice[i];
          const anim = ctxObj.dieAnims[i];
          if (!die) continue;
          anim.active = true;
          anim.elapsed = 0;
          anim.duration = 0.85 + i * 0.12;
          anim.startPos.set(i === 0 ? -2.4 : 2.4, BOARD_TOP_Y + 3.4, 3.3);
          anim.endPos.copy(targets[i]);
          anim.startQuat.setFromEuler(
            new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
          );
          anim.endQuat.copy(getDieLandingQuaternion(vals[i], (Math.random() - 0.5) * 1.1));
          anim.spinAxis
            .set(0.6 + Math.random(), 0.4 + Math.random(), 0.5 + Math.random())
            .normalize();
          anim.bounce1Triggered = false;
          anim.bounce2Triggered = false;
        }
      },

      syncState(st: MonopolyState) {
        const curBoard = getBoardForState(st);

        if (ctxObj.loadedBoardId !== st.rules.boardId) {
          ctxObj.loadedBoardId = st.rules.boardId;
          const oldMap = ctxObj.centerBaizeMat.map;
          ctxObj.centerBaizeMat.map = createCenterBaizeTexture(st.rules.boardId);
          ctxObj.centerBaizeMat.needsUpdate = true;
          oldMap?.dispose();
        }

        for (let i = 0; i < 40; i++) {
          const own = st.properties[i];
          const owner = own ? st.players.find((p) => p.id === own.ownerId) : null;
          const key = `${st.rules.boardId}|${owner?.color ?? 'none'}|${own?.mortgaged ? '1' : '0'}`;
          if (ctxObj.tileTexKey[i] !== key) {
            const wasUnowned = ctxObj.tileTexKey[i].includes('|none|');
            ctxObj.tileTexKey[i] = key;
            const mat = ctxObj.tileMeshes[i].material as THREE.MeshStandardMaterial;
            const oldTex = mat.map;
            mat.map = createTileTexture(curBoard[i], owner?.color ?? null, Boolean(own?.mortgaged));
            mat.needsUpdate = true;
            oldTex?.dispose();
            if (wasUnowned && owner) {
              const tt = getTileTransform(i);
              ctxObj.vfx.spawnBurst(
                new THREE.Vector3(tt.x, BOARD_TOP_Y + 0.25, tt.z),
                new THREE.Color(owner.color).getHex(),
                18,
                2.5,
                1.0,
              );
            }
          }
        }

        const activeIds = new Set<string>();
        const occupantsByTile = new Map<number, string[]>();
        for (const p of st.players) {
          if (p.bankrupt) continue;
          activeIds.add(p.id);
          const list = occupantsByTile.get(p.position) ?? [];
          list.push(p.id);
          occupantsByTile.set(p.position, list);
        }

        for (const [pid, rig] of ctxObj.tokens.entries()) {
          if (!activeIds.has(pid)) {
            tokensGroup.remove(rig.group);
            ctxObj.tokens.delete(pid);
          }
        }

        for (const p of st.players) {
          if (p.bankrupt) continue;
          const occ = occupantsByTile.get(p.position) ?? [p.id];
          const slotIdx = Math.max(0, occ.indexOf(p.id));
          const destPos = getTokenSlotPosition(p.position, slotIdx, occ.length, p.inJail);
          const destYaw = getTileTransform(p.position).walkYaw;

          let rig = ctxObj.tokens.get(p.id);
          if (!rig) {
            const mesh = instantiateMonopolyAsset(`token_${p.token}`, p.color);
            mesh.scale.setScalar(0.62);
            mesh.position.copy(destPos);
            mesh.rotation.y = destYaw;
            tokensGroup.add(mesh);
            rig = {
              playerId: p.id,
              token: p.token,
              color: p.color,
              group: mesh,
              visualTile: p.position,
              inJail: p.inJail,
              queue: [],
              stepProgress: 1,
              stepFrom: destPos.clone(),
              stepTo: destPos.clone(),
              targetPos: destPos.clone(),
              targetYaw: destYaw,
              squash: 0,
              jailJump: false,
            };
            ctxObj.tokens.set(p.id, rig);
          } else {
            const lastPlannedTile =
              rig.queue.length > 0 ? rig.queue[rig.queue.length - 1] : rig.visualTile;
            if (p.position !== lastPlannedTile) {
              if (p.inJail && p.position === 10 && !rig.inJail) {
                rig.queue = [10];
                rig.jailJump = true;
                const jailT = getTileTransform(10);
                ctxObj.vfx.spawnBurst(
                  new THREE.Vector3(jailT.x, BOARD_TOP_Y + 0.65, jailT.z),
                  0xef4444,
                  22,
                  3.2,
                  1.15,
                );
              } else {
                const path = buildClockwisePath(lastPlannedTile, p.position);
                rig.queue.push(...path);
                rig.jailJump = false;
              }
            }
            rig.inJail = p.inJail;
            rig.targetPos.copy(destPos);
            rig.targetYaw = destYaw;
          }
        }

        const desiredBuildings = new Set<string>();
        for (const [tiStr, own] of Object.entries(st.properties)) {
          const ti = Number(tiStr);
          if (!own || own.houses <= 0) continue;
          if (own.houses === 5) {
            const key = `${ti}:hotel`;
            desiredBuildings.add(key);
            if (!ctxObj.buildings.has(key)) {
              const slot = getBuildingSlotTransform(ti, 0, 1, true);
              const mesh = instantiateMonopolyAsset('building_hotel');
              mesh.scale.setScalar(0.58);
              mesh.position.set(slot.position.x, BOARD_TOP_Y + 2.2, slot.position.z);
              mesh.rotation.y = slot.rotY;
              buildingsGroup.add(mesh);
              ctxObj.buildings.set(key, {
                key,
                group: mesh,
                targetY: BOARD_TOP_Y + 0.014,
                dropProgress: 0,
              });
              ctxObj.vfx.spawnBurst(
                new THREE.Vector3(slot.position.x, BOARD_TOP_Y + 0.55, slot.position.z),
                0xfacc15,
                26,
                3.4,
                1.25,
              );
            }
          } else {
            for (let hi = 0; hi < own.houses; hi++) {
              const key = `${ti}:h:${hi}:${own.houses}`;
              desiredBuildings.add(key);
              const slot = getBuildingSlotTransform(ti, hi, own.houses, false);
              if (!ctxObj.buildings.has(key)) {
                const mesh = instantiateMonopolyAsset('building_house');
                mesh.scale.setScalar(0.45);
                mesh.position.set(slot.position.x, BOARD_TOP_Y + 1.8, slot.position.z);
                mesh.rotation.y = slot.rotY;
                buildingsGroup.add(mesh);
                ctxObj.buildings.set(key, {
                  key,
                  group: mesh,
                  targetY: BOARD_TOP_Y + 0.014,
                  dropProgress: 0,
                });
                ctxObj.vfx.spawnBurst(
                  new THREE.Vector3(slot.position.x, BOARD_TOP_Y + 0.35, slot.position.z),
                  0x34d399,
                  14,
                  2.3,
                  0.9,
                );
              }
            }
          }
        }

        for (const [bKey, bRig] of ctxObj.buildings.entries()) {
          if (!desiredBuildings.has(bKey)) {
            buildingsGroup.remove(bRig.group);
            ctxObj.buildings.delete(bKey);
          }
        }

        const curCardId = st.drawnCard?.card.id ?? null;
        if (curCardId && curCardId !== ctxObj.prevDrawnCardId) {
          ctxObj.cardLiftTimer = {
            deck: st.drawnCard!.card.deck,
            t: 0.001,
          };
        }
        ctxObj.prevDrawnCardId = curCardId;
      },
    };

    sceneCtxRef.current = ctxObj;
    ctxObj.applyQuality(qualityRef.current);

    const onControlStart = () => {
      ctxObj.camAutoLerp = false;
    };
    controls.addEventListener('start', onControlStart);

    preloadMonopolyAssets((loaded, total) => {
      if (!disposed) setLoadProgress({ loaded, total });
    }).then(() => {
      if (disposed) return;

      const sun = instantiateMonopolyAsset('prop_sun_monument');
      sun.scale.setScalar(1.38);
      sun.position.set(0, BOARD_TOP_Y + 0.01, 0);
      propsGroup.add(sun);
      ctxObj.sunMonument = sun;

      const commDeck = instantiateMonopolyAsset('prop_card_deck');
      commDeck.scale.setScalar(1.1);
      commDeck.position.set(-2.38, BOARD_TOP_Y + 0.01, -2.06);
      commDeck.rotation.y = Math.PI / 4;
      commDeck.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.name === 'top_card') {
          const m = ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).clone();
          m.color.setHex(0x38bdf8);
          (o as THREE.Mesh).material = m;
        }
      });
      propsGroup.add(commDeck);
      ctxObj.communityDeck = commDeck;

      const chanceDeck = instantiateMonopolyAsset('prop_card_deck');
      chanceDeck.scale.setScalar(1.1);
      chanceDeck.position.set(2.38, BOARD_TOP_Y + 0.01, 2.06);
      chanceDeck.rotation.y = Math.PI / 4;
      propsGroup.add(chanceDeck);
      ctxObj.chanceDeck = chanceDeck;

      const tGo = getTileTransform(0);
      const goArch = instantiateMonopolyAsset('corner_go');
      goArch.scale.setScalar(0.95);
      goArch.position.set(tGo.x + 0.34, BOARD_TOP_Y + 0.01, tGo.z + 0.34);
      goArch.rotation.y = -Math.PI / 4;
      propsGroup.add(goArch);

      const tJail = getTileTransform(10);
      const jailCell = instantiateMonopolyAsset('corner_jail');
      jailCell.scale.setScalar(0.96);
      jailCell.position.set(tJail.x + 0.14, BOARD_TOP_Y + 0.01, tJail.z - 0.14);
      propsGroup.add(jailCell);

      const tPark = getTileTransform(20);
      const fountain = instantiateMonopolyAsset('corner_parking');
      fountain.scale.setScalar(0.92);
      fountain.position.set(tPark.x - 0.18, BOARD_TOP_Y + 0.01, tPark.z - 0.18);
      propsGroup.add(fountain);

      const tGtj = getTileTransform(30);
      const police = instantiateMonopolyAsset('corner_go_to_jail');
      police.scale.setScalar(0.94);
      police.position.set(tGtj.x + 0.22, BOARD_TOP_Y + 0.01, tGtj.z - 0.22);
      police.rotation.y = -Math.PI * 0.75;
      propsGroup.add(police);
      ctxObj.goToJailCorner = police;

      const initDice = stateRef.current.lastDice ?? [5, 2];
      for (let i = 0; i < 2; i++) {
        const die = instantiateMonopolyAsset('prop_die');
        die.scale.setScalar(0.82);
        die.position.copy(ctxObj.dieAnims[i].endPos);
        die.quaternion.copy(getDieLandingQuaternion(initDice[i], i === 0 ? 0.28 : -0.35));
        propsGroup.add(die);
        ctxObj.dice[i] = die;
      }

      ctxObj.syncState(stateRef.current);
      setAssetsReady(true);
    });

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let lastHovered: number | null = null;

    const hitTileAtEvent = (ev: PointerEvent): number | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(tileMeshes, false);
      if (hits.length > 0 && typeof hits[0].object.userData.tileIndex === 'number') {
        return hits[0].object.userData.tileIndex as number;
      }
      return null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerMove = (ev: PointerEvent) => {
      const idx = hitTileAtEvent(ev);
      if (idx !== lastHovered) {
        lastHovered = idx;
        onHoverTileRef.current(idx);
        renderer.domElement.style.cursor = idx !== null ? 'pointer' : 'grab';
        if (idx !== null) {
          const t = getTileTransform(idx);
          hoverOutline.visible = true;
          hoverOutline.scale.set(t.width, t.depth, 1);
          hoverOutline.position.set(t.x, BOARD_TOP_Y + 0.022, t.z);
          hoverOutline.rotation.y = t.rotY;
        } else {
          hoverOutline.visible = false;
        }
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (dist > 6) return;
      const idx = hitTileAtEvent(ev);
      if (idx !== null) {
        onTileClickRef.current(idx);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    let prevTime = performance.now();
    let elapsed = 0;

    const animate = (nowMs: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      if (document.hidden) {
        prevTime = nowMs;
        return;
      }
      const dt = Math.min((nowMs - prevTime) / 1000, 0.05);
      prevTime = nowMs;
      elapsed += dt;

      if (ctxObj.sunMonument) {
        const outer = ctxObj.sunMonument.getObjectByName('sun_outer_ring');
        const inner = ctxObj.sunMonument.getObjectByName('sun_inner_ring');
        const core = ctxObj.sunMonument.getObjectByName('sun_core_orb');
        if (outer) outer.rotation.y += dt * 0.42;
        if (inner) {
          inner.rotation.x += dt * 0.62;
          inner.rotation.z -= dt * 0.35;
        }
        if (core) {
          core.rotation.y -= dt * 0.75;
          core.position.y = 0.92 + Math.sin(elapsed * 2.2) * 0.04;
        }
      }

      if (ctxObj.goToJailCorner) {
        const red = ctxObj.goToJailCorner.getObjectByName('beacon_red') as THREE.Mesh | undefined;
        const blue = ctxObj.goToJailCorner.getObjectByName('beacon_blue') as THREE.Mesh | undefined;
        const flash = Math.sin(elapsed * 7.0) > 0;
        if (red && red.material) {
          (red.material as THREE.MeshStandardMaterial).emissiveIntensity = flash ? 4.8 : 0.45;
        }
        if (blue && blue.material) {
          (blue.material as THREE.MeshStandardMaterial).emissiveIntensity = flash ? 0.45 : 4.8;
        }
      }

      if (ctxObj.cardLiftTimer.deck && ctxObj.cardLiftTimer.t > 0) {
        ctxObj.cardLiftTimer.t += dt;
        const deckObj =
          ctxObj.cardLiftTimer.deck === 'chance' ? ctxObj.chanceDeck : ctxObj.communityDeck;
        const topCard = deckObj?.getObjectByName('top_card');
        if (topCard) {
          const p = Math.min(ctxObj.cardLiftTimer.t / 1.4, 1);
          const lift = Math.sin(p * Math.PI) * 0.55;
          topCard.position.y = 0.198 + lift;
          topCard.rotation.y = Math.sin(p * Math.PI) * 0.35;
          if (p >= 1) {
            topCard.position.y = 0.198;
            topCard.rotation.y = 0;
            ctxObj.cardLiftTimer.t = 0;
          }
        }
      }

      for (let i = 0; i < 2; i++) {
        const die = ctxObj.dice[i];
        const anim = ctxObj.dieAnims[i];
        if (!die || !anim.active) continue;
        anim.elapsed += dt;
        const u = Math.min(anim.elapsed / anim.duration, 1);
        const horizEase = 1 - Math.pow(1 - u, 2.4);
        die.position.x = THREE.MathUtils.lerp(anim.startPos.x, anim.endPos.x, horizEase);
        die.position.z = THREE.MathUtils.lerp(anim.startPos.z, anim.endPos.z, horizEase);

        let bounceH = 0;
        if (u < 0.45) {
          const b = u / 0.45;
          bounceH = (1 - b * b) * 3.15;
        } else if (u < 0.78) {
          if (!anim.bounce1Triggered) {
            anim.bounce1Triggered = true;
            ctxObj.vfx.spawnBurst(
              new THREE.Vector3(die.position.x, BOARD_TOP_Y + 0.08, die.position.z),
              0xfde68a,
              10,
              1.6,
              0.65,
            );
          }
          const b = (u - 0.45) / 0.33;
          bounceH = Math.sin(b * Math.PI) * 1.1;
        } else {
          if (!anim.bounce2Triggered) {
            anim.bounce2Triggered = true;
            ctxObj.vfx.spawnBurst(
              new THREE.Vector3(die.position.x, BOARD_TOP_Y + 0.08, die.position.z),
              0xfde68a,
              6,
              1.1,
              0.5,
            );
          }
          const b = (u - 0.78) / 0.22;
          bounceH = Math.sin(b * Math.PI) * 0.32;
        }
        die.position.y = anim.endPos.y + bounceH;

        if (u < 0.65) {
          const spinQ = new THREE.Quaternion().setFromAxisAngle(
            anim.spinAxis,
            dt * (18 * (1 - u * 0.5)),
          );
          die.quaternion.premultiply(spinQ);
        } else {
          const settleT = Math.min((u - 0.65) / 0.35, 1);
          die.quaternion.slerp(anim.endQuat, Math.min(1, settleT * 0.32 + dt * 10));
        }

        if (u >= 1) {
          die.position.copy(anim.endPos);
          die.quaternion.copy(anim.endQuat);
          anim.active = false;
        }
      }

      const activePlayer = getCurrentPlayer(stateRef.current);
      for (const rig of ctxObj.tokens.values()) {
        if (rig.stepProgress >= 1 && rig.queue.length > 0) {
          const nextTile = rig.queue.shift()!;
          rig.visualTile = nextTile;
          rig.stepFrom.copy(rig.group.position);
          if (rig.queue.length === 0) {
            rig.stepTo.copy(rig.targetPos);
          } else {
            const tt = getTileTransform(nextTile);
            rig.stepTo.copy(tileLocalToWorld(tt, 0, 0.24));
          }
          rig.targetYaw = getTileTransform(nextTile).walkYaw;
          rig.stepProgress = 0;
        }

        if (rig.stepProgress < 1) {
          const stepDur = rig.jailJump ? 0.52 : 0.145;
          rig.stepProgress = Math.min(rig.stepProgress + dt / stepDur, 1);
          const t = rig.stepProgress;
          const arcH = rig.jailJump ? 2.4 : 0.52;
          rig.group.position.lerpVectors(rig.stepFrom, rig.stepTo, t);
          rig.group.position.y += Math.sin(t * Math.PI) * arcH;
          rig.group.rotation.y = lerpAngle(rig.group.rotation.y, rig.targetYaw, dt * 14);

          if (t >= 1) {
            rig.squash = 1;
            rig.jailJump = false;
            if (rig.queue.length === 0) {
              ctxObj.vfx.spawnBurst(
                new THREE.Vector3(rig.stepTo.x, BOARD_TOP_Y + 0.12, rig.stepTo.z),
                new THREE.Color(rig.color).getHex(),
                10,
                1.7,
                0.7,
              );
              if (camPresetRef.current === 'follow' && activePlayer?.id === rig.playerId) {
                ctxObj.applyCameraPreset('follow');
              }
            }
          }
        } else {
          rig.group.position.x = THREE.MathUtils.lerp(rig.group.position.x, rig.targetPos.x, dt * 8);
          rig.group.position.z = THREE.MathUtils.lerp(rig.group.position.z, rig.targetPos.z, dt * 8);
          const isActive = activePlayer?.id === rig.playerId;
          const hoverBob = isActive ? Math.sin(elapsed * 3.4) * 0.045 + 0.045 : 0;
          rig.group.position.y = THREE.MathUtils.lerp(
            rig.group.position.y,
            rig.targetPos.y + hoverBob,
            dt * 10,
          );
          rig.group.rotation.y = lerpAngle(rig.group.rotation.y, rig.targetYaw, dt * 8);
        }

        if (rig.squash > 0) {
          rig.squash = Math.max(0, rig.squash - dt * 5.5);
          const sq = Math.sin(rig.squash * Math.PI) * 0.14;
          rig.group.scale.set(0.62 * (1 + sq * 0.6), 0.62 * (1 - sq), 0.62 * (1 + sq * 0.6));
        } else {
          rig.group.scale.setScalar(0.62);
        }

        if (activePlayer?.id === rig.playerId) {
          ctxObj.turnHalo.visible = true;
          ctxObj.turnHalo.position.set(rig.group.position.x, BOARD_TOP_Y + 0.026, rig.group.position.z);
          const pulse = 1 + Math.sin(elapsed * 4.5) * 0.14;
          ctxObj.turnHalo.scale.setScalar(pulse);
          (ctxObj.turnHalo.material as THREE.MeshBasicMaterial).color.set(rig.color);
        }
      }

      for (const bRig of ctxObj.buildings.values()) {
        if (bRig.dropProgress < 1) {
          bRig.dropProgress = Math.min(bRig.dropProgress + dt * 2.3, 1);
          const e = easeOutBack(bRig.dropProgress);
          bRig.group.position.y = THREE.MathUtils.lerp(
            BOARD_TOP_Y + 1.9,
            bRig.targetY,
            Math.min(e, 1.05),
          );
          if (bRig.dropProgress >= 1) {
            bRig.group.position.y = bRig.targetY;
          }
        }
      }

      if (ctxObj.camAutoLerp) {
        camera.position.lerp(ctxObj.camGoalPos, Math.min(1, dt * 4.2));
        controls.target.lerp(ctxObj.camGoalTarget, Math.min(1, dt * 4.8));
        if (
          camera.position.distanceTo(ctxObj.camGoalPos) < 0.05 &&
          controls.target.distanceTo(ctxObj.camGoalTarget) < 0.05
        ) {
          ctxObj.camAutoLerp = false;
        }
      }

      perfCtrl.tick(dt);
      ctxObj.vfx.update(dt, elapsed);
      controls.update();
      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      vfx.dispose();
      mahoganyTex.dispose();
      centerBaizeMat.map?.dispose();
      centerBaizeMat.dispose();
      for (const m of tileMeshes) {
        (m.material as THREE.MeshStandardMaterial).map?.dispose();
        (m.material as THREE.MeshStandardMaterial).dispose();
        m.geometry.dispose();
      }
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneCtxRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || !assetsReady) return;
    ctx.syncState(state);
    if (camPresetRef.current === 'follow') {
      ctx.applyCameraPreset('follow');
    }
  }, [state, assetsReady]);

  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || !assetsReady) return;
    if (diceRollSeq > ctx.lastDiceSeq && state.lastDice) {
      ctx.lastDiceSeq = diceRollSeq;
      ctx.triggerDiceRoll(state.lastDice[0], state.lastDice[1]);
    }
  }, [diceRollSeq, state.lastDice, assetsReady]);

  useEffect(() => {
    sceneCtxRef.current?.applyQuality(quality);
  }, [quality]);

  useEffect(() => {
    if (camRequestSeq > 0) {
      sceneCtxRef.current?.applyCameraPreset(camPreset);
    }
  }, [camPreset, camRequestSeq]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#030e09] select-none">
      <div ref={mountRef} className="h-full w-full" />

      {!assetsReady && (
        <div
          className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 text-amber-100"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(12, 48, 33, 0.96), rgba(3, 11, 8, 0.99))',
          }}
        >
          <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-amber-400/50 bg-black/50 shadow-2xl">
            <img
              src={MONOPOLY_ASSET_PORTRAITS.die}
              alt=""
              className="h-14 w-14 object-contain mono-portrait-drop"
            />
            <Loader2 className="absolute -bottom-2 -right-2 h-6 w-6 animate-spin text-amber-400" />
          </div>
          <div className="mono-serif text-base font-black tracking-[0.24em] text-amber-300">
            KRALİYET MASASI HAZIRLANIYOR
          </div>
          <div className="h-2 w-60 overflow-hidden rounded-full border border-amber-400/40 bg-black/60">
            <div
              className="h-full bg-gradient-to-r from-amber-500 via-yellow-300 to-emerald-400 transition-all duration-200"
              style={{
                width: `${Math.round((loadProgress.loaded / Math.max(loadProgress.total, 1)) * 100)}%`,
              }}
            />
          </div>
          <span className="font-mono text-[11px] text-emerald-300/90">
            {loadProgress.loaded} / {loadProgress.total} Blender 3D PBR Modeli
          </span>
        </div>
      )}
    </div>
  );
};
