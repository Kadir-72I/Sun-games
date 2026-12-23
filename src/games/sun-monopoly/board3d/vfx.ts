import * as THREE from 'three';

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  baseScale: number;
}

/**
 * Lightweight 3D VFX system for golden build sparkles, dice impact motes,
 * property-buy celebration bursts, and ambient floating golden dust.
 */
export class MonopolyVfxSystem {
  private group = new THREE.Group();
  private bursts: BurstParticle[] = [];
  private ambientPoints: THREE.Points | null = null;
  private sharedGeo = new THREE.OctahedronGeometry(0.055, 0);

  constructor(scene: THREE.Scene, ambientCount: number) {
    scene.add(this.group);
    this.rebuildAmbient(ambientCount);
  }

  rebuildAmbient(count: number) {
    if (this.ambientPoints) {
      this.group.remove(this.ambientPoints);
      this.ambientPoints.geometry.dispose();
      (this.ambientPoints.material as THREE.Material).dispose();
      this.ambientPoints = null;
    }
    if (count <= 0) return;

    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 14.5;
      positions[i * 3 + 1] = 0.65 + Math.random() * 4.2;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 14.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xfde68a,
      size: 0.08,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ambientPoints = new THREE.Points(geo, mat);
    this.group.add(this.ambientPoints);
  }

  spawnBurst(
    origin: THREE.Vector3,
    colorHex: number,
    count = 18,
    speed = 2.8,
    scale = 1.0,
  ) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 1,
    });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sharedGeo, mat.clone());
      m.position.copy(origin);
      const angle = Math.random() * Math.PI * 2;
      const horiz = (0.35 + Math.random() * 0.85) * speed;
      const up = (0.65 + Math.random() * 0.9) * speed;
      const pScale = scale * (0.6 + Math.random() * 0.9);
      m.scale.setScalar(pScale);
      this.group.add(m);
      this.bursts.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(angle) * horiz, up, Math.sin(angle) * horiz),
        life: 0,
        maxLife: 0.55 + Math.random() * 0.45,
        gravity: 6.2,
        baseScale: pScale,
      });
    }
    mat.dispose();
  }

  update(dt: number, elapsed: number) {
    if (this.ambientPoints) {
      this.ambientPoints.rotation.y = elapsed * 0.025;
      this.ambientPoints.position.y = Math.sin(elapsed * 0.6) * 0.14;
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const p = this.bursts[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.bursts.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.y += dt * 5;
      const t = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(p.baseScale * t);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = t;
    }
  }

  dispose() {
    for (const p of this.bursts) {
      this.group.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.bursts = [];
    if (this.ambientPoints) {
      this.group.remove(this.ambientPoints);
      this.ambientPoints.geometry.dispose();
      (this.ambientPoints.material as THREE.Material).dispose();
      this.ambientPoints = null;
    }
    this.sharedGeo.dispose();
  }
}
