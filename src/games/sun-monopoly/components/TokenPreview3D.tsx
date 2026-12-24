import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { detectGpuTier } from '../../../engine/gpuPerf';
import { instantiateMonopolyAsset, preloadMonopolyAssets } from '../board3d/assetLoader';
import type { TokenId } from '../types';

interface TokenPreview3DProps {
  token: TokenId;
  color: string;
}

/**
 * Live spinning 3D studio pedestal inside the SUN MONOPOLY lobby.
 * Displays the user's selected Blender .glb token tinted with their chosen accent color.
 */
export const TokenPreview3D: React.FC<TokenPreview3DProps> = ({ token, color }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const pivotRef = useRef<THREE.Group | null>(null);
  const ringMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const readyRef = useRef(false);
  const latestRef = useRef({ token, color });
  latestRef.current = { token, color };

  const mountToken = (tok: TokenId, col: string) => {
    const pivot = pivotRef.current;
    if (!pivot || !readyRef.current) return;
    while (pivot.children.length > 0) {
      pivot.remove(pivot.children[0]);
    }
    const mesh = instantiateMonopolyAsset(`token_${tok}`, col);
    // Normalize scale & center smoothly on pedestal
    const box = new THREE.Box3().setFromObject(mesh);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);
    const scale = 1.45 / maxDim;
    mesh.scale.setScalar(scale);
    const scaledBox = new THREE.Box3().setFromObject(mesh);
    mesh.position.y = -scaledBox.min.y + 0.14;
    pivot.add(mesh);

    if (ringMatRef.current) {
      ringMatRef.current.color.set(col);
      ringMatRef.current.emissive.set(col);
    }
  };

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;
    let disposed = false;

    const w = Math.max(container.clientWidth, 220);
    const h = Math.max(container.clientHeight, 220);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 30);
    camera.position.set(0, 1.85, 3.65);
    camera.lookAt(0, 0.78, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
    const gpuTier = detectGpuTier(renderer.getContext());
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, gpuTier === 'low' ? 0.9 : 1.15));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = new RoomEnvironment();
    const envRT = pmrem.fromScene(env, 0.04);
    env.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.95;

    const key = new THREE.DirectionalLight(0xfff1cc, 2.2);
    key.position.set(3, 5, 4);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x34d399, 1.0);
    rim.position.set(-4, 3, -3);
    scene.add(rim);

    // Sculpted Mahogany & Gold Pedestal Turntable
    const pedGroup = new THREE.Group();
    scene.add(pedGroup);

    const baseWood = new THREE.Mesh(
      new THREE.CylinderGeometry(1.12, 1.24, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: 0x240c06, roughness: 0.25, metalness: 0.12 }),
    );
    baseWood.position.y = 0.05;
    pedGroup.add(baseWood);

    const goldRim = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.032, 16, 48),
      new THREE.MeshStandardMaterial({ color: 0xe6b84c, metalness: 0.95, roughness: 0.2 }),
    );
    goldRim.rotation.x = Math.PI / 2;
    goldRim.position.y = 0.125;
    pedGroup.add(goldRim);

    const glowRingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(latestRef.current.color),
      emissive: new THREE.Color(latestRef.current.color),
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.5,
    });
    ringMatRef.current = glowRingMat;
    const accentRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.018, 12, 48), glowRingMat);
    accentRing.rotation.x = Math.PI / 2;
    accentRing.position.y = 0.132;
    pedGroup.add(accentRing);

    const pivot = new THREE.Group();
    scene.add(pivot);
    pivotRef.current = pivot;

    preloadMonopolyAssets().then(() => {
      if (disposed) return;
      readyRef.current = true;
      mountToken(latestRef.current.token, latestRef.current.color);
    });

    const ro = new ResizeObserver(() => {
      if (!container || disposed) return;
      const cw = Math.max(container.clientWidth, 180);
      const ch = Math.max(container.clientHeight, 180);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch);
    });
    ro.observe(container);

    let raf = 0;
    let prev = performance.now();
    let lastRender = 0;
    let elapsed = 0;
    const tick = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      if (document.hidden || now - lastRender < 33) return;
      lastRender = now;
      const dt = Math.min((now - prev) / 1000, 0.05);
      prev = now;
      elapsed += dt;
      pivot.rotation.y += dt * 0.72;
      pivot.position.y = Math.sin(elapsed * 2.1) * 0.035;
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      pivotRef.current = null;
      ringMatRef.current = null;
    };
  }, []);

  useEffect(() => {
    mountToken(token, color);
  }, [token, color]);

  return (
    <div
      ref={hostRef}
      className="relative h-56 w-full select-none"
      aria-label="3D Piyon Önizleme"
    />
  );
};
