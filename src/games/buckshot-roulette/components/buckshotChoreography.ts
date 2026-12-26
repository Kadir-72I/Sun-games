import * as THREE from 'three';
import type { ItemId, LastItemFx, SeatIndex, ShellType } from '../types';

export interface ActiveParticle {
  mesh: THREE.Object3D;
  mat: THREE.Material & { opacity: number };
  isSprite?: boolean;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  baseScale: number;
  growRate: number;
  startOpacity: number;
}

export interface ActiveItemChoreography {
  itemId: ItemId;
  isPlayer: boolean;
  obj: THREE.Object3D;
  t: number;
  duration: number;
  outcome?: LastItemFx['outcome'];
  midTriggered: boolean;
}

export interface ShellLoadState {
  active: boolean;
  total: number;
  loaded: number;
  timer: number;
  stepInterval: number;
  shellMesh: THREE.Object3D | null;
}

export interface PumpCycleState {
  active: boolean;
  t: number;
  duration: number;
}

function createSoftSmokeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const rad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  rad.addColorStop(0, 'rgba(230, 226, 218, 0.92)');
  rad.addColorStop(0.35, 'rgba(195, 190, 182, 0.52)');
  rad.addColorStop(0.7, 'rgba(130, 126, 120, 0.16)');
  rad.addColorStop(1, 'rgba(80, 80, 80, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 128, 128);
  // Subtle wispy cloud lobes so puffs look organic, not geometric circles
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const lx = 64 + Math.cos(a) * 18;
    const ly = 64 + Math.sin(a) * 18;
    const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, 28);
    lg.addColorStop(0, 'rgba(220, 216, 208, 0.25)');
    lg.addColorStop(1, 'rgba(220, 216, 208, 0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(lx, ly, 28, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class BuckshotVfxManager {
  public readonly group = new THREE.Group();
  private particles: ActiveParticle[] = [];
  private smokeTex: THREE.CanvasTexture | null = createSoftSmokeTexture();
  private sparkGeo = new THREE.BoxGeometry(0.008, 0.008, 0.022);
  private shardGeo = new THREE.TetrahedronGeometry(0.014, 0);
  public readonly muzzleFlashMesh: THREE.Group;
  private muzzleFlashTimer = 0;
  private barrelPiece: { mesh: THREE.Mesh; vel: THREE.Vector3; rot: THREE.Vector3; life: number } | null = null;

  constructor() {
    this.muzzleFlashMesh = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff8c1a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xfff4cc,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coneOuter = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.28, 8, 1, true), outerMat);
    coneOuter.rotation.z = -Math.PI / 2;
    coneOuter.position.x = 0.14;
    const coneInner = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.16, 7, 1, true), innerMat);
    coneInner.rotation.z = -Math.PI / 2;
    coneInner.position.x = 0.08;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), innerMat);
    this.muzzleFlashMesh.add(coneOuter, coneInner, core);
    this.muzzleFlashMesh.visible = false;
    this.group.add(this.muzzleFlashMesh);
  }

  triggerMuzzleBlast(worldPos: THREE.Vector3, worldQuat: THREE.Quaternion, sawedOff: boolean) {
    this.muzzleFlashMesh.position.copy(worldPos);
    this.muzzleFlashMesh.quaternion.copy(worldQuat);
    const sc = sawedOff ? 1.55 : 1.15;
    this.muzzleFlashMesh.scale.set(sc, sc, sc);
    this.muzzleFlashMesh.visible = true;
    this.muzzleFlashTimer = 0.11;

    // Thick gunpowder smoke plume
    for (let i = 0; i < 12; i++) {
      this.spawnSmoke(worldPos, 0x9c968d, 0.42, 0.35 + Math.random() * 0.55, 0.75 + Math.random() * 0.65);
    }
    // Hot orange blast sparks
    this.spawnSparks(worldPos, 0xffaa33, sawedOff ? 22 : 14, 2.2);
  }

  spawnSmoke(
    origin: THREE.Vector3,
    colorHex: number,
    opacity = 0.34,
    spread = 0.22,
    maxLife = 1.25,
  ) {
    const mat = new THREE.SpriteMaterial({
      map: this.smokeTex ?? undefined,
      color: colorHex,
      transparent: true,
      opacity,
      depthWrite: false,
      rotation: Math.random() * Math.PI * 2,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(origin);
    sprite.position.x += (Math.random() - 0.5) * 0.045;
    sprite.position.y += (Math.random() - 0.5) * 0.025;
    sprite.position.z += (Math.random() - 0.5) * 0.045;
    const baseScale = 0.08 + Math.random() * 0.06;
    sprite.scale.set(baseScale, baseScale, 1);
    this.group.add(sprite);
    this.particles.push({
      mesh: sprite,
      mat,
      isSprite: true,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * spread,
        0.22 + Math.random() * 0.20,
        (Math.random() - 0.5) * spread,
      ),
      rotVel: new THREE.Vector3(0, 0, (Math.random() - 0.5) * 1.4),
      life: 0,
      maxLife,
      gravity: -0.045,
      baseScale,
      growRate: 2.35,
      startOpacity: opacity,
    });
  }

  spawnSparks(origin: THREE.Vector3, colorHex: number, count = 12, speed = 1.6) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(origin);
      this.group.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * speed,
          0.35 + Math.random() * speed * 0.75,
          (Math.random() - 0.5) * speed,
        ),
        rotVel: new THREE.Vector3(12, 14, 10),
        life: 0,
        maxLife: 0.26 + Math.random() * 0.28,
        gravity: 4.8,
        baseScale: 1,
        growRate: -0.85,
        startOpacity: 0.95,
      });
    }
  }

  spawnGlassShards(origin: THREE.Vector3) {
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        roughness: 0.15,
        metalness: 0.2,
        transparent: true,
        opacity: 0.85,
      });
      const mesh = new THREE.Mesh(this.shardGeo, mat);
      mesh.position.copy(origin);
      this.group.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.1,
          0.45 + Math.random() * 0.7,
          (Math.random() - 0.5) * 1.1,
        ),
        rotVel: new THREE.Vector3(10, 14, 9),
        life: 0,
        maxLife: 0.55 + Math.random() * 0.25,
        gravity: 5.5,
        baseScale: 1,
        growRate: 0,
        startOpacity: 0.85,
      });
    }
  }

  spawnSeveredBarrel(origin: THREE.Vector3) {
    if (this.barrelPiece) {
      this.group.remove(this.barrelPiece.mesh);
      this.barrelPiece.mesh.geometry.dispose();
      (this.barrelPiece.mesh.material as THREE.Material).dispose();
    }
    const geo = new THREE.CylinderGeometry(0.015, 0.015, 0.21, 14);
    geo.rotateZ(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x22262b,
      roughness: 0.4,
      metalness: 0.9,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    mesh.castShadow = true;
    this.group.add(mesh);
    this.barrelPiece = {
      mesh,
      vel: new THREE.Vector3(0.45, 0.55, 0.22),
      rot: new THREE.Vector3(4, 7, 9),
      life: 0,
    };
  }

  update(dt: number) {
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      this.muzzleFlashMesh.rotation.x += dt * 45;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlashMesh.visible = false;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      const u = p.life / p.maxLife;
      if (u >= 1) {
        this.group.remove(p.mesh);
        p.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.012 && p.gravity > 0) {
        p.mesh.position.y = 0.012;
        p.vel.y *= -0.35;
        p.vel.x *= 0.6;
        p.vel.z *= 0.6;
      }
      if (p.isSprite) {
        const sm = p.mat as THREE.SpriteMaterial;
        sm.rotation += p.rotVel.z * dt;
        const sc = p.baseScale * Math.max(0.1, 1 + p.growRate * u);
        p.mesh.scale.set(sc, sc, 1);
        sm.opacity = p.startOpacity * Math.pow(1 - u, 1.3);
      } else {
        p.mesh.rotation.x += p.rotVel.x * dt;
        p.mesh.rotation.y += p.rotVel.y * dt;
        const sc = p.baseScale * Math.max(0.05, 1 + p.growRate * u);
        p.mesh.scale.setScalar(sc);
        p.mat.opacity = p.startOpacity * (1 - u);
      }
    }

    if (this.barrelPiece) {
      const bp = this.barrelPiece;
      bp.life += dt;
      if (bp.mesh.position.y > 0.018 || bp.vel.y > 0) {
        bp.vel.y -= 5.8 * dt;
        bp.mesh.position.addScaledVector(bp.vel, dt);
        bp.mesh.rotation.x += bp.rot.x * dt;
        bp.mesh.rotation.y += bp.rot.y * dt;
        bp.mesh.rotation.z += bp.rot.z * dt;
        if (bp.mesh.position.y <= 0.018) {
          bp.mesh.position.y = 0.018;
          bp.vel.y *= -0.25;
          bp.vel.x *= 0.45;
          bp.vel.z *= 0.45;
          if (Math.abs(bp.vel.y) < 0.08) bp.vel.set(0, 0, 0);
        }
      }
      if (bp.life > 4.2) {
        this.group.remove(bp.mesh);
        bp.mesh.geometry.dispose();
        (bp.mesh.material as THREE.Material).dispose();
        this.barrelPiece = null;
      }
    }
  }

  dispose() {
    this.sparkGeo.dispose();
    this.shardGeo.dispose();
    this.smokeTex?.dispose();
    this.smokeTex = null;
    const disposedMats = new Set<THREE.Material>();
    this.muzzleFlashMesh.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat && !disposedMats.has(mat)) {
            disposedMats.add(mat);
            mat.dispose();
          }
        }
      }
    });
    if (this.barrelPiece) {
      this.group.remove(this.barrelPiece.mesh);
      this.barrelPiece.mesh.geometry.dispose();
      (this.barrelPiece.mesh.material as THREE.Material).dispose();
      this.barrelPiece = null;
    }
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      p.mat.dispose();
    }
    this.particles = [];
  }
}

/** Update an active 3D item animation (works for both Player POV and Dealer across the table!) */
export function stepItemChoreography(
  anim: ActiveItemChoreography,
  dt: number,
  vfx: BuckshotVfxManager,
  shotgunPos: THREE.Vector3,
  onMidAction?: (itemId: ItemId) => void,
): boolean {
  anim.t += dt;
  const u = Math.min(1, anim.t / anim.duration);
  const sign = anim.isPlayer ? 1 : -1; // +Z is Player, -Z is Dealer

  if (anim.itemId === 'magnifying_glass') {
    if (u < 0.68) {
      const p = Math.min(1, u / 0.28);
      anim.obj.position.set(
        THREE.MathUtils.lerp(0.18 * sign, shotgunPos.x - 0.01, p),
        THREE.MathUtils.lerp(0.06, shotgunPos.y + 0.24, p),
        THREE.MathUtils.lerp(0.45 * sign, shotgunPos.z + 0.06 * sign, p),
      );
      anim.obj.rotation.set(0.32 * sign, Math.sin(u * 9) * 0.12, 0.08);
    } else {
      // Smash down onto table & shatter!
      const smash = (u - 0.68) / 0.16;
      if (smash < 1) {
        anim.obj.position.y = THREE.MathUtils.lerp(shotgunPos.y + 0.24, 0.02, smash * smash);
      } else {
        anim.obj.visible = false;
        if (!anim.midTriggered) {
          anim.midTriggered = true;
          vfx.spawnGlassShards(new THREE.Vector3(shotgunPos.x - 0.01, 0.04, shotgunPos.z + 0.06 * sign));
          onMidAction?.('magnifying_glass');
        }
      }
    }
  } else if (anim.itemId === 'medkit') {
    // Cigarette Pack: rises toward smoker, glows ember, curls smoke up into lamp cone!
    const arc = Math.sin(u * Math.PI);
    anim.obj.position.set(
      0.16 * sign,
      0.08 + arc * 0.36,
      anim.isPlayer ? 0.52 + arc * 0.24 : -0.52 - arc * 0.12,
    );
    anim.obj.rotation.set(arc * 0.3 * sign, u * 1.1, Math.sin(u * 10) * 0.08);
    if (u > 0.25 && u < 0.85 && Math.random() < 0.42) {
      vfx.spawnSmoke(
        new THREE.Vector3(anim.obj.position.x, anim.obj.position.y + 0.09, anim.obj.position.z),
        0xcbd5e1,
        0.24,
        0.16,
        1.45,
      );
    }
  } else if (anim.itemId === 'drink') {
    // Beer Can: tilt to drink + splash, then slam down & trigger shotgun pump!
    const arc = Math.sin(u * Math.PI);
    anim.obj.position.set(
      -0.16 * sign,
      0.06 + arc * 0.36,
      anim.isPlayer ? 0.50 + arc * 0.22 : -0.50 - arc * 0.12,
    );
    anim.obj.rotation.set(-arc * 1.15 * sign, 0, arc * 0.22);
    if (u >= 0.48 && !anim.midTriggered) {
      anim.midTriggered = true;
      vfx.spawnSparks(anim.obj.position.clone().add(new THREE.Vector3(0, 0.08, 0)), 0xfde68a, 8, 0.8);
      onMidAction?.('drink');
    }
  } else if (anim.itemId === 'hand_saw') {
    // Hand Saw: locks right onto front shotgun barrel, saws 4x spraying orange sparks toward camera!
    const sawStroke = Math.sin(u * Math.PI * 8) * 0.095;
    anim.obj.position.set(
      shotgunPos.x + 0.42,
      shotgunPos.y + 0.135,
      shotgunPos.z + sawStroke,
    );
    anim.obj.rotation.set(0, Math.PI / 2, -0.16);
    if (u > 0.10 && u < 0.84 && Math.random() < 0.72) {
      vfx.spawnSparks(
        new THREE.Vector3(shotgunPos.x + 0.42, shotgunPos.y + 0.115, shotgunPos.z + 0.02),
        0xffaa22,
        4,
        2.1,
      );
    }
    if (u >= 0.78 && !anim.midTriggered) {
      anim.midTriggered = true;
      vfx.spawnSeveredBarrel(new THREE.Vector3(shotgunPos.x + 0.50, shotgunPos.y + 0.11, shotgunPos.z));
      onMidAction?.('hand_saw');
    }
  } else if (anim.itemId === 'handcuffs') {
    // Handcuffs arc across the table onto the opponent's side!
    const zStart = 0.45 * sign;
    const zEnd = -0.55 * sign;
    anim.obj.position.set(
      0,
      0.05 + Math.sin(u * Math.PI) * 0.34,
      THREE.MathUtils.lerp(zStart, zEnd, Math.min(1, u * 1.15)),
    );
    anim.obj.rotation.set(u * 2.2, u * 5.0, Math.sin(u * 14) * 0.25);
  } else if (anim.itemId === 'inverter') {
    // Polarity Inverter clicks onto receiver & bursts violet-cyan electric sparks!
    const p = Math.sin(u * Math.PI);
    anim.obj.position.set(shotgunPos.x - 0.02, shotgunPos.y + 0.14 + (1 - p) * 0.18, shotgunPos.z);
    anim.obj.rotation.set(0, u * 0.8, Math.sin(u * 35) * 0.06);
    if (u >= 0.42 && !anim.midTriggered) {
      anim.midTriggered = true;
      vfx.spawnSparks(new THREE.Vector3(shotgunPos.x - 0.02, shotgunPos.y + 0.12, shotgunPos.z), 0xc084fc, 16, 1.8);
      vfx.spawnSparks(new THREE.Vector3(shotgunPos.x - 0.02, shotgunPos.y + 0.12, shotgunPos.z), 0x22d3ee, 10, 1.5);
      onMidAction?.('inverter');
    }
  } else if (anim.itemId === 'burner_phone') {
    // Retro brick phone lifts smoothly to camera left side with glowing green LCD
    const arc = Math.sin(u * Math.PI);
    if (anim.isPlayer) {
      anim.obj.position.set(
        THREE.MathUtils.lerp(-0.18, -0.26, arc),
        0.16 + arc * 0.42,
        0.58 + arc * 0.44,
      );
      anim.obj.rotation.set(-1.12 * arc, 0.38 * arc, -0.18 * arc);
    } else {
      anim.obj.position.set(
        -0.24,
        0.12 + arc * 0.36,
        -0.56 - arc * 0.12,
      );
      anim.obj.rotation.set(0.95 * arc, -0.35, -0.15);
    }
  } else if (anim.itemId === 'adrenaline') {
    // Crimson Syringe lifts and plunges downward sharply!
    const jab = u < 0.45 ? u / 0.45 : 1 - (u - 0.45) / 0.55;
    const plunge = u > 0.45 && u < 0.62 ? -0.14 : 0;
    anim.obj.position.set(
      -0.22 * sign,
      0.16 + jab * 0.28 + plunge,
      anim.isPlayer ? 0.58 : -0.54,
    );
    anim.obj.rotation.set(Math.PI * 0.45, 0, -0.35 * sign);
    if (u >= 0.46 && !anim.midTriggered) {
      anim.midTriggered = true;
      vfx.spawnSparks(anim.obj.position.clone(), 0xf43f5e, 14, 1.4);
      onMidAction?.('adrenaline');
    }
  } else if (anim.itemId === 'expired_medicine') {
    // Pill bottle shakes aggressively then pops!
    const shake = Math.sin(u * 48) * 0.045;
    const arc = Math.sin(u * Math.PI);
    anim.obj.position.set(
      shake,
      0.12 + arc * 0.34,
      anim.isPlayer ? 0.54 + arc * 0.16 : -0.54 - arc * 0.10,
    );
    anim.obj.rotation.set(arc * 0.65 * sign, u * 2.5, shake * 8);
    if (u >= 0.55 && !anim.midTriggered) {
      anim.midTriggered = true;
      const col = anim.outcome === 'heal' ? 0x34d399 : 0xeab308;
      vfx.spawnSparks(anim.obj.position.clone(), col, 14, 1.3);
      onMidAction?.('expired_medicine');
    }
  }

  return u < 1;
}

/** Authentic Monochrome Phosphor CRT Monitor with Lightning-Bolt ⚡ Charges & Sudden Death Skulls! */
export function drawAuthenticCrtTexture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  view: {
    mode: string;
    stage: number;
    setNumber: number;
    chamberCount: number;
    cashPot: number;
    finished: boolean;
    turnSeat: SeatIndex;
    mySeat: SeatIndex;
    seats: {
      seat: SeatIndex;
      name: string;
      hp: number;
      maxHp: number;
      lifeSupportCut: boolean;
      handcuffed: boolean;
    }[];
  },
  oppSeat: SeatIndex,
  blinkPhase: boolean,
) {
  const myState = view.seats[view.mySeat];
  const oppState = view.seats[oppSeat];

  // Deep CRT dark olive-black phosphor backdrop
  ctx.fillStyle = '#021007';
  ctx.fillRect(0, 0, w, h);

  // Subtle scanlines
  ctx.fillStyle = 'rgba(34, 197, 94, 0.075)';
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);

  // Outer industrial CRT bezel border
  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Top Header Strip
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 20px monospace';
  const stageText =
    view.mode === 'classic'
      ? `ROUND ${view.stage}/3`
      : view.mode === 'double_or_nothing'
        ? `DOUBLE • SET ${view.setNumber}`
        : `LAN • TUR ${view.stage}`;
  ctx.fillText(stageText, 22, 36);

  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(`FİŞEK:${view.chamberCount}`, w - 132, 36);

  const drawLightningBolt = (cx: number, cy: number, bh: number, fill: string, stroke: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(4, -bh * 0.45);
    ctx.lineTo(-8, bh * 0.04);
    ctx.lineTo(1, bh * 0.04);
    ctx.lineTo(-5, bh * 0.46);
    ctx.lineTo(9, -bh * 0.04);
    ctx.lineTo(0, -bh * 0.04);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  };

  const drawSeatPanel = (seat: typeof myState, yTop: number, tag: string) => {
    const active = view.turnSeat === seat.seat && !view.finished;
    const isCut = seat.lifeSupportCut;
    ctx.fillStyle = isCut
      ? blinkPhase
        ? 'rgba(153, 27, 27, 0.58)'
        : 'rgba(69, 10, 10, 0.45)'
      : active
        ? 'rgba(6, 78, 59, 0.58)'
        : 'rgba(0, 0, 0, 0.4)';
    ctx.fillRect(20, yTop, w - 40, 108);

    ctx.strokeStyle = isCut ? '#ef4444' : active ? '#4ade80' : '#065f46';
    ctx.lineWidth = active || isCut ? 3 : 2;
    ctx.strokeRect(20, yTop, w - 40, 108);

    // Nameplate
    ctx.fillStyle = isCut ? '#fca5a5' : '#bbf7d0';
    ctx.font = 'bold 21px monospace';
    ctx.fillText(`${active ? '▶ ' : ''}${seat.name} ${tag}`, 30, yTop + 28);

    // Charge count
    ctx.fillStyle = isCut ? '#f87171' : '#4ade80';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(`${seat.hp}/${seat.maxHp}`, w - 98, yTop + 28);

    // Authentic Buckshot Lightning Bolt Charge Cells (with Stage 3 faded last-2 sudden death styling!)
    const gap = 8;
    const totalW = w - 64;
    const count = Math.max(1, seat.maxHp);
    const cellW = Math.floor((totalW - gap * (count - 1)) / count);
    const isStage3 = view.mode === 'classic' && view.stage === 3;

    for (let i = 0; i < count; i++) {
      const bx = 32 + i * (cellW + gap);
      const filled = i < seat.hp;
      const isFadedSlot = isStage3 && i < 2; // First 2 charges are sudden-death zone!

      ctx.fillStyle = !filled
        ? '#041a0d'
        : isCut
          ? '#7f1d1d'
          : isFadedSlot
            ? '#134e4a'
            : '#065f46';
      ctx.fillRect(bx, yTop + 40, cellW, 40);
      ctx.strokeStyle = isCut
        ? '#ef4444'
        : isFadedSlot
          ? '#f59e0b'
          : filled
            ? '#4ade80'
            : '#064e3b';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, yTop + 40, cellW, 40);

      if (filled) {
        drawLightningBolt(
          bx + cellW / 2,
          yTop + 60,
          28,
          isCut ? '#f87171' : isFadedSlot ? '#fbbf24' : '#4ade80',
          '#ecfdf5',
        );
      } else {
        ctx.strokeStyle = '#14532d';
        ctx.beginPath();
        ctx.moveTo(bx + 6, yTop + 74);
        ctx.lineTo(bx + cellW - 6, yTop + 46);
        ctx.stroke();
      }
    }

    if (isCut) {
      ctx.fillStyle = blinkPhase ? '#fef08a' : '#f87171';
      ctx.font = 'bold 15px monospace';
      ctx.fillText('☠ KABLO KOPTU — İYİLEŞME YOK! ☠', 30, yTop + 99);
    } else if (seat.handcuffed) {
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 15px monospace';
      ctx.fillText('⛓ KELEPÇELİ — TUR ATLAR', 30, yTop + 99);
    }
  };

  drawSeatPanel(oppState, 52, '');
  drawSeatPanel(myState, 172, '(SEN)');

  if (view.cashPot > 0) {
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 19px monospace';
    ctx.fillText(`KASA: $${view.cashPot.toLocaleString('tr-TR')}`, 22, h - 18);
  }
}
