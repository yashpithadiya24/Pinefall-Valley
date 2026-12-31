import * as THREE from "three";

export const DEFAULT_DECAL_CAPACITY = 120;

export interface DecalStamp {
  x: number;
  y: number;
  z: number;
  yaw: number;
  age: number;
  life: number;
  scaleX: number;
  scaleZ: number;
  isMud: boolean;
}

/** Pure ring-buffered decal pool logic (directly unit-testable in Node). */
export class DecalRingBuffer {
  readonly capacity: number;
  readonly slots: Array<DecalStamp | null>;
  cursor = 0;

  constructor(capacity = DEFAULT_DECAL_CAPACITY) {
    this.capacity = Math.max(1, capacity);
    this.slots = new Array<DecalStamp | null>(this.capacity).fill(null);
  }

  stamp(x: number, y: number, z: number, yaw: number, scaleX = 0.36, scaleZ = 0.72, isMud = false, life = 16.0): number {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.slots[idx] = { x, y, z, yaw, age: 0, life, scaleX, scaleZ, isMud };
    return idx;
  }

  step(dt: number): number {
    let active = 0;
    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (!s) continue;
      s.age += dt;
      if (s.age >= s.life) this.slots[i] = null;
      else active++;
    }
    return active;
  }

  getFade(slot: DecalStamp | null): number {
    if (!slot) return 0;
    return Math.max(0, 1 - slot.age / slot.life);
  }

  clear(): void {
    this.slots.fill(null);
    this.cursor = 0;
  }
}

/** Single-draw-call InstancedMesh tire track & skid scuff decal pool (~120 fading quads). */
export class DecalPool {
  readonly ring = new DecalRingBuffer(DEFAULT_DECAL_CAPACITY);
  readonly mesh: THREE.InstancedMesh;
  private readonly mat = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly col = new THREE.Color();
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly tex: THREE.CanvasTexture;
  private distAccum = 0;
  private lastX = 0;
  private lastZ = 0;
  private hasLast = false;

  constructor(scene: THREE.Scene) {
    const cv = document.createElement("canvas");
    cv.width = 64; cv.height = 64;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "rgba(40, 28, 18, 0.72)";
    for (let y = 4; y < 60; y += 12) {
      ctx.fillRect(10, y, 18, 8);
      ctx.fillRect(36, y + 3, 18, 8);
    }
    this.tex = new THREE.CanvasTexture(cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;

    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI * 0.5);
    const material = new THREE.MeshBasicMaterial({
      map: this.tex, transparent: true, opacity: 0.65, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
    });
    this.mesh = new THREE.InstancedMesh(geo, material, this.ring.capacity);
    this.mesh.name = "tire_track_decals";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;

    const hidden = new THREE.Matrix4().makeTranslation(0, -9999, 0);
    for (let i = 0; i < this.ring.capacity; i++) {
      this.mesh.setMatrixAt(i, hidden);
      this.mesh.setColorAt(i, new THREE.Color(0x3a2a1c));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);
  }

  update(
    dt: number,
    vehPos: THREE.Vector3,
    vehQuat: THREE.Quaternion,
    groundedWheels: number,
    inMud: boolean,
    halfTrack: number,
    rearOffset: number,
    groundY: (x: number, z: number) => number,
  ): void {
    this.ring.step(dt);
    if (groundedWheels > 0) {
      if (this.hasLast) {
        const d = Math.hypot(vehPos.x - this.lastX, vehPos.z - this.lastZ);
        this.distAccum += d;
        if (this.distAccum >= 0.85 && d < 6.0) {
          this.distAccum = 0;
          this._fwd.set(0, 0, 1).applyQuaternion(vehQuat);
          this._right.set(-this._fwd.z, 0, this._fwd.x).normalize();
          const yaw = Math.atan2(this._fwd.x, this._fwd.z);
          for (const side of [-1, 1]) {
            const tx = vehPos.x - this._fwd.x * rearOffset + this._right.x * side * halfTrack;
            const tz = vehPos.z - this._fwd.z * rearOffset + this._right.z * side * halfTrack;
            this.ring.stamp(tx, groundY(tx, tz) + 0.06, tz, yaw, inMud ? 0.44 : 0.34, 0.78, inMud);
          }
        }
      }
      this.lastX = vehPos.x; this.lastZ = vehPos.z; this.hasLast = true;
    } else this.hasLast = false;

    for (let i = 0; i < this.ring.capacity; i++) {
      const s = this.ring.slots[i];
      if (!s) {
        this.pos.set(0, -9999, 0); this.scale.set(0.01, 0.01, 0.01);
        this.mesh.setMatrixAt(i, this.mat.compose(this.pos, this.quat, this.scale));
        continue;
      }
      const fade = this.ring.getFade(s);
      this.pos.set(s.x, s.y, s.z);
      this.quat.setFromAxisAngle(this.up, s.yaw);
      this.scale.set(s.scaleX * (0.7 + 0.3 * fade), 1, s.scaleZ);
      this.mesh.setMatrixAt(i, this.mat.compose(this.pos, this.quat, this.scale));
      this.col.setHex(s.isMud ? 0x261a10 : 0x5c4632).multiplyScalar(0.55 + 0.45 * fade);
      this.mesh.setColorAt(i, this.col);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.tex.dispose();
  }
}
