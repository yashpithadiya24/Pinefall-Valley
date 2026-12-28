import * as THREE from "three";
import type { OutpostPlacement } from "../map/ValleyTypes.ts";
import type { CraneRig } from "../viewer/ValleySceneLoader.ts";

export class OutpostBeacon {
  readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly pillar: THREE.Mesh;
  private readonly pillarMat: THREE.ShaderMaterial;
  private readonly cranes: CraneRig[];
  private activeCrane: CraneRig | null = null;
  private craneAnimTimer = 0;
  private time = 0;

  constructor(cranes: CraneRig[]) {
    this.cranes = cranes;
    this.group.name = "outpost_target_beacon";
    this.group.visible = false;

    const ringGeo = new THREE.RingGeometry(4.2, 5.2, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf4b63f,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.position.y = 0.22;
    this.group.add(this.ring);

    const pillarGeo = new THREE.CylinderGeometry(1.15, 2.5, 24, 20, 1, true);
    this.pillarMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(0xffd066) },
        uPulse: { value: 1.0 },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uColor; uniform float uPulse; varying vec2 vUv;
        void main() {
          float fade = pow(1.0 - vUv.y, 1.8) * (0.28 + 0.14 * uPulse);
          gl_FragColor = vec4(uColor, fade);
        }
      `,
    });
    this.pillar = new THREE.Mesh(pillarGeo, this.pillarMat);
    this.pillar.position.y = 12.2;
    this.group.add(this.pillar);
  }

  setTarget(outpost: OutpostPlacement | null): void {
    if (!outpost) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.position.set(outpost.x, outpost.y, outpost.z);
  }

  triggerCraneFor(outpost: OutpostPlacement | null): void {
    if (!outpost || this.cranes.length === 0) return;
    let best = this.cranes[0];
    let bestD = Infinity;
    for (const c of this.cranes) {
      const d = Math.hypot(c.x - outpost.x, c.z - outpost.z);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    this.activeCrane = best;
    this.craneAnimTimer = 5.5;
  }

  update(dt: number): void {
    this.time += dt;
    if (this.group.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 3.0);
      this.ring.scale.setScalar(0.95 + pulse * 0.1);
      (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.58 + pulse * 0.34;
      this.pillarMat.uniforms.uPulse.value = pulse;
      this.pillar.rotation.y += dt * 0.45;
    }

    if (this.activeCrane && this.craneAnimTimer > 0) {
      this.craneAnimTimer = Math.max(0, this.craneAnimTimer - dt);
      const t = (5.5 - this.craneAnimTimer);
      if (this.activeCrane.turret) {
        this.activeCrane.turret.rotation.y = this.activeCrane.baseTurretY + Math.sin(t * 1.1) * 0.55;
      }
      if (this.activeCrane.hook) {
        this.activeCrane.hook.position.y = this.activeCrane.baseHookY - (0.5 - 0.5 * Math.cos(t * 1.8)) * 1.15;
      }
    }
  }
}
