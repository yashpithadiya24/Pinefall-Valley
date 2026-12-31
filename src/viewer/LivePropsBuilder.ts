import * as THREE from "three";
import type { WildlifeId } from "../core/EventBus.ts";
import type { ModelPlacement } from "../map/ValleyTypes.ts";
import { batchStaticWorld } from "./InstancedPropBuilder.ts";
import { enhanceModelMaterials } from "./MaterialEnhancer.ts";

export interface CraneRig {
  id: string;
  x: number;
  z: number;
  y: number;
  scale: number;
  turret: THREE.Object3D | null;
  hook: THREE.Object3D | null;
  baseTurretY: number;
  baseHookY: number;
}

export interface LiveBridgePlank {
  bridgeId: string;
  plankName: string;
  pivot: THREE.Object3D;
  baseY: number;
}

export interface LiveWildlifeRig {
  id: WildlifeId;
  group: THREE.Group;
  head: THREE.Object3D | null;
  basePos: THREE.Vector3;
  baseYaw: number;
  trotOffset: THREE.Vector3;
  trotProgress: number;
}

export interface LiveMudRig {
  group: THREE.Group;
  baseY: number;
  materials: THREE.MeshStandardMaterial[];
}

function cloneEnhanced(scene: THREE.Object3D, opts?: { warmWindows?: boolean }): THREE.Group {
  const c = scene.clone(true) as THREE.Group;
  c.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
      o.material = o.material.clone();
    }
  });
  enhanceModelMaterials(c, opts);
  c.updateMatrixWorld(true);
  return c;
}

function unpackChildren(src: THREE.Group): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  for (const ch of [...src.children]) {
    if (ch.children.length > 0 && !(ch instanceof THREE.Mesh)) out.push(...ch.children);
    else out.push(ch);
  }
  return out;
}

export function buildLiveCrane(
  proto: THREE.Object3D,
  p: ModelPlacement,
  staticRaw: THREE.Group,
): CraneRig {
  const inst = cloneEnhanced(proto);
  const children = unpackChildren(inst);
  const base = children.find((c) => c.name === "crane_base");
  const turretSrc = children.find((c) => c.name === "crane_turret");
  const boomSrc = children.find((c) => c.name === "crane_boom");
  const hookSrc = children.find((c) => c.name === "crane_hook");

  const sc = p.scale ?? 1.0;
  if (base) {
    const bw = new THREE.Group();
    base.position.set(0, 0, 0);
    bw.add(base);
    bw.position.set(p.x, p.y, p.z);
    bw.rotation.set(0, p.rotY, 0);
    bw.scale.setScalar(sc);
    staticRaw.add(bw);
  }

  const root = new THREE.Group();
  root.name = `live_${p.id}`;
  root.position.set(p.x, p.y, p.z);
  root.rotation.set(0, p.rotY, 0);
  root.scale.setScalar(sc);

  const turretPivot = new THREE.Group();
  turretPivot.position.copy(turretSrc?.position ?? new THREE.Vector3(0, 1.18, 0));
  const turretRaw = new THREE.Group();
  if (turretSrc) { turretSrc.position.set(0, 0, 0); turretRaw.add(turretSrc); }
  if (boomSrc) { boomSrc.position.sub(turretPivot.position); turretRaw.add(boomSrc); }
  const turretBatched = batchStaticWorld(turretRaw, `${p.id}_turret_boom`);
  turretBatched.traverse((m) => { if (m instanceof THREE.Mesh) m.castShadow = true; });
  turretPivot.add(turretBatched);

  let hookPivot: THREE.Object3D | null = null;
  if (hookSrc) {
    hookPivot = new THREE.Group();
    hookPivot.position.copy(hookSrc.position).sub(turretPivot.position);
    hookSrc.position.set(0, 0, 0);
    const hw = new THREE.Group(); hw.add(hookSrc);
    const hBatched = batchStaticWorld(hw, `${p.id}_hook`);
    hBatched.traverse((m) => { if (m instanceof THREE.Mesh) m.castShadow = false; });
    hookPivot.add(hBatched);
    turretPivot.add(hookPivot);
  }
  root.add(turretPivot);
  return { id: p.id, x: p.x, z: p.z, y: p.y, scale: sc, turret: turretPivot, hook: hookPivot, baseTurretY: turretPivot.rotation.y, baseHookY: hookPivot?.position.y ?? 0 };
}

// Which planks mutate per bridge segment (4 live planks per bridge = 8 total across both bridges).
const MUTABLE_PLANK_MAP: Record<string, string[]> = {
  bridge_wf_2: ["plank_03", "plank_07"],
  bridge_wf_3: ["plank_04", "plank_08"],
  bridge_safe_2: ["plank_02", "plank_06"],
  bridge_safe_3: ["plank_05", "plank_09"],
};

export function buildLiveBridgeSegment(
  proto: THREE.Object3D,
  p: ModelPlacement,
  staticRaw: THREE.Group,
): LiveBridgePlank[] {
  const mutSet = new Set(MUTABLE_PLANK_MAP[p.id] ?? []);
  if (mutSet.size === 0) {
    const inst = cloneEnhanced(proto);
    inst.position.set(p.x, p.y, p.z);
    inst.rotation.set(0, p.rotY, 0);
    staticRaw.add(inst);
    return [];
  }

  const bridgeId = p.id.replace(/_\d+$/, "");
  const inst = cloneEnhanced(proto);
  const statWrap = new THREE.Group();
  statWrap.position.set(p.x, p.y, p.z);
  statWrap.rotation.set(0, p.rotY, 0);

  const livePlanks: LiveBridgePlank[] = [];
  for (const ch of unpackChildren(inst)) {
    if (mutSet.has(ch.name)) {
      const localPos = ch.position.clone();
      ch.position.set(0, 0, 0);
      const pWrap = new THREE.Group();
      pWrap.add(ch);
      const batched = batchStaticWorld(pWrap, `${p.id}_${ch.name}`);
      batched.traverse((m) => { if (m instanceof THREE.Mesh) m.castShadow = false; });

      const worldPivot = new THREE.Group();
      worldPivot.position.set(p.x, p.y, p.z);
      worldPivot.rotation.set(0, p.rotY, 0);
      batched.position.copy(localPos);
      worldPivot.add(batched);
      // Use inner batched group as mutable pivot so tilt/drop act in bridge-local coordinates.
      livePlanks.push({ bridgeId, plankName: ch.name, pivot: batched, baseY: localPos.y });
      // Attach wrapper directly to static parent via caller returning parent objects.
      (batched.userData as { worldWrapper?: THREE.Group }).worldWrapper = worldPivot;
    } else {
      statWrap.add(ch);
    }
  }
  staticRaw.add(statWrap);
  return livePlanks;
}

export function buildLiveMudPuddles(
  proto: THREE.Object3D,
  mudPlacements: ModelPlacement[],
  staticRaw: THREE.Group,
): LiveMudRig {
  const puddleRaw = new THREE.Group();
  for (let i = 0; i < mudPlacements.length; i++) {
    const p = mudPlacements[i];
    // Stagger alternating mud patches by 8 mm to eliminate overlap z-fighting.
    const staggerY = (i % 2) * 0.008;
    const inst = cloneEnhanced(proto);
    const baseWrap = new THREE.Group();
    baseWrap.position.set(p.x, p.y + staggerY, p.z);
    baseWrap.rotation.set(0, p.rotY, 0);
    const pudWrap = new THREE.Group();
    pudWrap.position.set(p.x, p.y + staggerY, p.z);
    pudWrap.rotation.set(0, p.rotY, 0);
    for (const ch of unpackChildren(inst)) {
      if (ch.name === "puddle_surface") pudWrap.add(ch);
      else baseWrap.add(ch);
    }
    staticRaw.add(baseWrap);
    puddleRaw.add(pudWrap);
  }
  const group = batchStaticWorld(puddleRaw, "mud_puddles_live");
  const materials: THREE.MeshStandardMaterial[] = [];
  group.traverse((m) => {
    if (m instanceof THREE.Mesh) {
      m.castShadow = false;
      m.receiveShadow = true;
      if (m.material instanceof THREE.MeshStandardMaterial) {
        m.material.polygonOffset = true;
        m.material.polygonOffsetFactor = -1;
        m.material.polygonOffsetUnits = -1;
        materials.push(m.material);
      }
    }
  });
  return { group, baseY: group.position.y, materials };
}

export function buildLiveWildlife(proto: THREE.Object3D, p: ModelPlacement): LiveWildlifeRig {
  const inst = cloneEnhanced(proto);
  const headName = p.id === "grizzly_bank" ? "head" : "head_antlers";
  const bodyRaw = new THREE.Group();
  let headSrc: THREE.Object3D | null = null;
  for (const ch of unpackChildren(inst)) {
    if (ch.name === headName) headSrc = ch;
    else bodyRaw.add(ch);
  }
  const group = new THREE.Group();
  group.name = `live_${p.id}`;
  group.position.set(p.x, p.y, p.z);
  group.rotation.set(0, p.rotY, 0);
  const bodyBatched = batchStaticWorld(bodyRaw, `${p.id}_body`);
  bodyBatched.traverse((m) => { if (m instanceof THREE.Mesh) m.castShadow = true; });
  group.add(bodyBatched);

  let headPivot: THREE.Object3D | null = null;
  if (headSrc) {
    headPivot = new THREE.Group(); headPivot.position.copy(headSrc.position); headSrc.position.set(0, 0, 0);
    const hw = new THREE.Group(); hw.add(headSrc);
    const hBatched = batchStaticWorld(hw, `${p.id}_head`);
    hBatched.traverse((m) => { if (m instanceof THREE.Mesh) m.castShadow = false; });
    headPivot.add(hBatched); group.add(headPivot);
  }
  const trotOffset = p.id === "grizzly_bank" ? new THREE.Vector3(-8, 0, -5) : new THREE.Vector3(-9, 0, -4);
  return { id: p.id as WildlifeId, group, head: headPivot, basePos: new THREE.Vector3(p.x, p.y, p.z), baseYaw: p.rotY, trotOffset, trotProgress: 0 };
}
