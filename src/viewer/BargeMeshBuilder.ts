import * as THREE from "three";
import type { ModelPlacement } from "../map/ValleyTypes.ts";
import { batchStaticWorld } from "./InstancedPropBuilder.ts";
import { enhanceModelMaterials } from "./MaterialEnhancer.ts";

export interface LiveBargeRig {
  group: THREE.Group;
  rampPivot: THREE.Object3D | null;
  baseY: number;
  baseRotY: number;
}

// Builds the interactive river_barge keeping its bow ramp_front live at [0, 0.85, 3.75].
export function buildLiveBarge(proto: THREE.Object3D, p: ModelPlacement): LiveBargeRig {
  const inst = proto.clone(true) as THREE.Group;
  inst.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
      o.material = o.material.clone();
    }
  });
  enhanceModelMaterials(inst);
  inst.updateMatrixWorld(true);

  const hullRaw = new THREE.Group();
  let rampSrc: THREE.Object3D | null = null;
  for (const ch of [...inst.children]) {
    if (ch.children.length > 0 && !(ch instanceof THREE.Mesh)) {
      for (const sub of [...ch.children]) {
        if (sub.name === "ramp_front") rampSrc = sub;
        else hullRaw.add(sub);
      }
    } else if (ch.name === "ramp_front") {
      rampSrc = ch;
    } else {
      hullRaw.add(ch);
    }
  }

  const group = new THREE.Group();
  group.name = "live_river_barge";
  group.position.set(p.x, p.y, p.z);
  group.rotation.set(0, p.rotY, 0);

  const hullBatched = batchStaticWorld(hullRaw, "river_barge_hull");
  hullBatched.traverse((m) => {
    if (m instanceof THREE.Mesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  group.add(hullBatched);

  let rampPivot: THREE.Object3D | null = null;
  if (rampSrc) {
    rampPivot = new THREE.Group();
    rampPivot.name = "barge_ramp_pivot";
    rampPivot.position.copy(rampSrc.position);
    rampSrc.position.set(0, 0, 0);
    const rw = new THREE.Group();
    rw.add(rampSrc);
    const rBatched = batchStaticWorld(rw, "river_barge_ramp");
    rBatched.traverse((m) => {
      if (m instanceof THREE.Mesh) {
        m.castShadow = false;
        m.receiveShadow = true;
      }
    });
    rampPivot.add(rBatched);
    group.add(rampPivot);
  }

  return { group, rampPivot, baseY: p.y, baseRotY: p.rotY };
}
