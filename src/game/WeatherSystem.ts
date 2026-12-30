import * as THREE from "three";
import type { LightingRig } from "../viewer/LightingRig.ts";

export type WeatherMode = "sunny" | "dusk_storm";

const RAIN_COUNT = 220;
const RAIN_BOX_XZ = 36;
const RAIN_BOX_Y = 22;

export class WeatherSystem {
  private readonly scene: THREE.Scene;
  private readonly lighting: LightingRig;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPos: Float32Array;
  private readonly rainAttr: THREE.BufferAttribute;
  private readonly headlights = new THREE.Group();
  private readonly coneMat: THREE.MeshBasicMaterial;
  private floodlightBoost = false;
  private mode: WeatherMode = "sunny";
  private attachedRoot: THREE.Object3D | null = null;
  private readonly sunnyBg = new THREE.Color(0x9bd0ee);
  private readonly sunnyFog = new THREE.FogExp2(0xcde0e4, 0.0016);
  private readonly stormBg = new THREE.Color(0x28344f);
  private readonly stormFog = new THREE.FogExp2(0x3a435e, 0.0046);

  constructor(scene: THREE.Scene, lighting: LightingRig) {
    this.scene = scene;
    this.lighting = lighting;

    // Single-draw-call pooled slanted rain streaks.
    this.rainPos = new Float32Array(RAIN_COUNT * 6);
    for (let i = 0; i < RAIN_COUNT; i++) {
      this.resetDrop(i, Math.random() * RAIN_BOX_Y);
    }
    const geo = new THREE.BufferGeometry();
    this.rainAttr = new THREE.BufferAttribute(this.rainPos, 3);
    this.rainAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", this.rainAttr);
    const mat = new THREE.LineBasicMaterial({
      color: 0xcfe8ff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.name = "weather_rain_streaks";
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    scene.add(this.rainLines);

    // Lightweight additive volumetric headlight cones (zero shadow cost).
    this.headlights.name = "vehicle_headlight_cones";
    const coneGeo = new THREE.ConeGeometry(2.1, 13.5, 16, 1, true);
    coneGeo.translate(0, -6.75, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.coneMat = coneMat;
    for (const side of [-0.54, 0.54]) {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(side, 0.72, 1.9);
      this.headlights.add(cone);
    }
    this.headlights.visible = false;
  }

  private resetDrop(i: number, y: number): void {
    const x = (Math.random() - 0.5) * RAIN_BOX_XZ;
    const z = (Math.random() - 0.5) * RAIN_BOX_XZ;
    const i6 = i * 6;
    this.rainPos[i6] = x;
    this.rainPos[i6 + 1] = y;
    this.rainPos[i6 + 2] = z;
    this.rainPos[i6 + 3] = x + 0.35;
    this.rainPos[i6 + 4] = y - 1.45;
    this.rainPos[i6 + 5] = z + 0.25;
  }

  attachVehicle(modelRoot: THREE.Group | null): void {
    this.headlights.removeFromParent();
    this.attachedRoot = modelRoot;
    if (modelRoot) {
      modelRoot.add(this.headlights);
      this.headlights.visible = this.mode === "dusk_storm";
    }
  }

  setFloodlightBoost(enabled: boolean): void {
    this.floodlightBoost = enabled;
    this.headlights.scale.set(enabled ? 1.6 : 1, enabled ? 1.3 : 1, enabled ? 1.45 : 1);
    this.coneMat.opacity = enabled ? 0.30 : 0.16;
  }
  getFloodlightBoost(): boolean { return this.floodlightBoost; }
  getMode(): WeatherMode { return this.mode; }
  getGripMultiplier(): number { return this.mode === "dusk_storm" ? 0.8 : 1.0; }

  setMode(mode: WeatherMode): void {
    this.mode = mode;
    const storm = mode === "dusk_storm";
    this.scene.background = storm ? this.stormBg : this.sunnyBg;
    this.scene.fog = storm ? this.stormFog : this.sunnyFog;
    this.lighting.sun.color.setHex(storm ? 0xe8a26d : 0xffe7c2);
    this.lighting.sun.intensity = storm ? 0.92 : 2.35;
    this.lighting.hemi.color.setHex(storm ? 0x6f85b8 : 0xfff2dc);
    this.lighting.hemi.groundColor.setHex(storm ? 0x202a2a : 0x3b5330);
    this.lighting.hemi.intensity = storm ? 0.5 : 0.62;
    this.rainLines.visible = storm;
    this.headlights.visible = storm && this.attachedRoot !== null;
  }

  update(dt: number, focusPos: THREE.Vector3): void {
    if (this.mode !== "dusk_storm") return;
    this.rainLines.position.set(focusPos.x, focusPos.y + 1.5, focusPos.z);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const i6 = i * 6;
      this.rainPos[i6] += 4.2 * dt;
      this.rainPos[i6 + 1] -= 21 * dt;
      this.rainPos[i6 + 2] += 2.6 * dt;
      this.rainPos[i6 + 3] = this.rainPos[i6] + 0.35;
      this.rainPos[i6 + 4] = this.rainPos[i6 + 1] - 1.45;
      this.rainPos[i6 + 5] = this.rainPos[i6 + 2] + 0.25;
      if (this.rainPos[i6 + 1] < -2.5) {
        this.resetDrop(i, RAIN_BOX_Y - Math.random() * 3);
      }
    }
    this.rainAttr.needsUpdate = true;
  }

  dispose(): void {
    this.rainLines.removeFromParent();
    this.rainLines.geometry.dispose();
    (this.rainLines.material as THREE.Material).dispose();
    this.headlights.removeFromParent();
  }
}
