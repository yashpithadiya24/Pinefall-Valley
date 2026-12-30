import * as THREE from "three";
import type { OutpostId } from "../core/EventBus.ts";
import {
  CHECKPOST_LIST,
  PARKING_BAY_LENGTH_M,
  PARKING_BAY_WIDTH_M,
  type CheckpostSpec,
} from "./CheckpostSpecs.ts";

export type BayVisualState = "idle" | "waiting" | "ready";

interface BayEntry {
  spec: CheckpostSpec;
  state: BayVisualState;
  decalMat: THREE.MeshStandardMaterial;
  bollardMats: THREE.MeshStandardMaterial[];
  tex: THREE.CanvasTexture;
  palletCargo: THREE.Group;
}

function makeBayTexture(label: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "rgba(30, 34, 40, 0.72)";
  ctx.fillRect(0, 0, 256, 512);

  // Diagonal hazard stripe perimeter border
  ctx.save();
  ctx.strokeStyle = "#f5b82e";
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, 234, 490);
  ctx.strokeStyle = "#1f242b";
  ctx.lineWidth = 22;
  ctx.setLineDash([28, 28]);
  ctx.strokeRect(11, 11, 234, 490);
  ctx.restore();

  // Entry chevrons
  ctx.strokeStyle = "rgba(250, 224, 120, 0.85)";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const cy of [118, 412]) {
    ctx.beginPath();
    ctx.moveTo(78, cy + 22);
    ctx.lineTo(128, cy - 18);
    ctx.lineTo(178, cy + 22);
    ctx.stroke();
  }

  // Bay stencil label
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 46px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 128, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Ground-hugging painted loading bays with amber/green hazard bollards & staging pallets. */
export class ParkingBayVisuals {
  readonly group = new THREE.Group();
  private readonly entries = new Map<OutpostId, BayEntry>();
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private time = 0;

  constructor(groundY: (x: number, z: number) => number) {
    this.group.name = "parking_bays";
    const bayGeo = new THREE.PlaneGeometry(PARKING_BAY_WIDTH_M, PARKING_BAY_LENGTH_M);
    bayGeo.rotateX(-Math.PI * 0.5);
    const postGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.62, 8);
    const capGeo = new THREE.SphereGeometry(0.14, 10, 8);
    const palletGeo = new THREE.BoxGeometry(1.7, 0.16, 1.7);
    const crateGeo = new THREE.BoxGeometry(0.72, 0.62, 0.72);
    this.sharedGeos.push(bayGeo, postGeo, capGeo, palletGeo, crateGeo);

    const postMat = new THREE.MeshStandardMaterial({ color: 0x30363f, roughness: 0.72, metalness: 0.35 });
    const palletMat = new THREE.MeshStandardMaterial({ color: 0x8b623c, roughness: 0.9 });
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xc98a4b, roughness: 0.84 });
    this.sharedMats.push(postMat, palletMat, crateMat);

    for (const spec of CHECKPOST_LIST) {
      const bayY = groundY(spec.bayX, spec.bayZ);
      const root = new THREE.Group();
      root.name = `bay_${spec.outpostId}`;
      root.position.set(spec.bayX, bayY, spec.bayZ);
      root.rotation.y = spec.bayYaw;

      const tex = makeBayTexture(spec.bayLabel);
      const decalMat = new THREE.MeshStandardMaterial({
        map: tex, transparent: true, opacity: 0.86, roughness: 0.92, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      });
      const decal = new THREE.Mesh(bayGeo, decalMat);
      decal.position.y = 0.085;
      decal.receiveShadow = true;
      root.add(decal);

      const bollardMats: THREE.MeshStandardMaterial[] = [];
      const hw = PARKING_BAY_WIDTH_M * 0.5 + 0.16;
      const hl = PARKING_BAY_LENGTH_M * 0.5 + 0.16;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const b = new THREE.Mesh(postGeo, postMat);
          b.position.set(sx * hw, 0.31, sz * hl);
          b.castShadow = true;
          root.add(b);
          const capMat = new THREE.MeshStandardMaterial({
            color: 0x9ca3af, emissive: 0x4b5563, emissiveIntensity: 0.4, roughness: 0.25,
          });
          const cap = new THREE.Mesh(capGeo, capMat);
          cap.position.set(sx * hw, 0.68, sz * hl);
          root.add(cap);
          bollardMats.push(capMat);
        }
      }
      this.group.add(root);

      const palY = groundY(spec.palletX, spec.palletZ);
      const pallet = new THREE.Mesh(palletGeo, palletMat);
      pallet.position.set(spec.palletX, palY + 0.08, spec.palletZ);
      pallet.receiveShadow = true;
      this.group.add(pallet);

      const palletCargo = new THREE.Group();
      palletCargo.position.set(spec.palletX, palY + 0.47, spec.palletZ);
      for (const [cx, cz] of [[-0.38, -0.34], [0.38, 0.34]]) {
        const cr = new THREE.Mesh(crateGeo, crateMat);
        cr.position.set(cx, 0, cz);
        cr.castShadow = true;
        palletCargo.add(cr);
      }
      this.group.add(palletCargo);

      this.entries.set(spec.outpostId, { spec, state: "idle", decalMat, bollardMats, tex, palletCargo });
    }
  }

  setState(outpostId: OutpostId, state: BayVisualState): void {
    const e = this.entries.get(outpostId);
    if (e) e.state = state;
  }

  setOnlyTarget(activeOutpostId: OutpostId | null, activeState: BayVisualState = "waiting"): void {
    for (const [id, e] of this.entries) {
      e.state = id === activeOutpostId ? activeState : "idle";
    }
  }

  update(dt: number): void {
    this.time += dt;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 5.2);
    for (const e of this.entries.values()) {
      const hex = e.state === "ready" ? 0x22c55e : e.state === "waiting" ? 0xf59e0b : 0x6b7280;
      const emis = e.state === "ready" ? 1.2 + pulse * 1.4 : e.state === "waiting" ? 0.9 + pulse * 0.65 : 0.25;
      e.decalMat.opacity = e.state === "ready" ? 0.92 + pulse * 0.08 : e.state === "waiting" ? 0.84 : 0.58;
      e.decalMat.color.setHex(e.state === "ready" ? 0x86efac : e.state === "waiting" ? 0xfde68a : 0xd1d5db);
      for (const bm of e.bollardMats) {
        bm.color.setHex(hex);
        bm.emissive.setHex(hex);
        bm.emissiveIntensity = emis;
      }
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const e of this.entries.values()) {
      e.tex.dispose(); e.decalMat.dispose();
      for (const m of e.bollardMats) m.dispose();
    }
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
  }
}
