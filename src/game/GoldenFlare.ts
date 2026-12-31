import * as THREE from "three";
import type { ContractId } from "../core/EventBus.ts";

export const GOLDEN_FLARE_JACKPOT_COINS = 150;
export const GOLDEN_FLARE_PICKUP_RADIUS_M = 5.8;

export interface FlareSpot {
  x: number;
  z: number;
}

const FLARE_SPOTS: Record<ContractId, FlareSpot> = {
  river_station: { x: 40, z: 96 }, // Off-road shoulder beside Mud Basin
  pine_ridge: { x: -72, z: 16 }, // Meadow overlook near switchbacks
  timber_mill: { x: 112, z: 48 }, // Sunlit east meadow clearing
  summit_camp: { x: 38, z: -76 }, // Alpine clearing off Landslide Shelf
  firewatch_peak: { x: 18, z: -148 }, // Snow-dusted saddle near Peak Switchbacks
};

export function getFlareSpotForContract(contractId: ContractId): FlareSpot {
  return FLARE_SPOTS[contractId];
}

export class GoldenFlare {
  readonly group = new THREE.Group();
  private readonly crate: THREE.Mesh;
  private readonly pillar: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private pos: { x: number; y: number; z: number } | null = null;
  private active = false;
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.group.name = "golden_flare_salvage";
    this.group.visible = false;

    const crateGeo = new THREE.BoxGeometry(1.15, 0.95, 1.15);
    const crateMat = new THREE.MeshStandardMaterial({
      color: 0xf4b63f,
      emissive: 0xc97b0c,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.65,
    });
    this.crate = new THREE.Mesh(crateGeo, crateMat);
    this.crate.position.y = 0.72;
    this.crate.castShadow = true;

    const pillarGeo = new THREE.CylinderGeometry(0.45, 1.1, 28, 12, 1, true);
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xff7b1c,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.pillar = new THREE.Mesh(pillarGeo, pillarMat);
    this.pillar.position.y = 14.0;

    const ringGeo = new THREE.RingGeometry(2.6, 3.2, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffb732,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.position.y = 0.16;

    this.group.add(this.crate, this.pillar, this.ring);
    scene.add(this.group);
  }

  spawn(contractId: ContractId, groundY: number): void {
    const spot = getFlareSpotForContract(contractId);
    this.pos = { x: spot.x, y: groundY, z: spot.z };
    this.group.position.set(spot.x, groundY, spot.z);
    this.group.visible = true;
    this.active = true;
  }

  hide(): void {
    this.active = false;
    this.pos = null;
    this.group.visible = false;
  }

  getActiveSpot(): FlareSpot | null {
    return this.active && this.pos ? { x: this.pos.x, z: this.pos.z } : null;
  }

  update(dt: number, px: number, pz: number): boolean {
    if (!this.active || !this.pos) return false;
    this.time += dt;
    this.crate.rotation.y += dt * 1.4;
    this.crate.position.y = 0.78 + Math.sin(this.time * 3.4) * 0.14;
    const p = 0.92 + 0.12 * Math.sin(this.time * 4.5);
    this.ring.scale.setScalar(p);
    (this.pillar.material as THREE.MeshBasicMaterial).opacity = 0.24 + 0.14 * Math.sin(this.time * 5.0);

    if (Math.hypot(px - this.pos.x, pz - this.pos.z) <= GOLDEN_FLARE_PICKUP_RADIUS_M) {
      this.hide();
      return true;
    }
    return false;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.crate.geometry.dispose();
    (this.crate.material as THREE.Material).dispose();
    this.pillar.geometry.dispose();
    (this.pillar.material as THREE.Material).dispose();
    this.ring.geometry.dispose();
    (this.ring.material as THREE.Material).dispose();
  }
}
