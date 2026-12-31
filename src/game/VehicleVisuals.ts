import * as THREE from "three";
import type { RecoveryReason } from "../core/EventBus.ts";
import type { PhysicsWorld } from "../physics/PhysicsWorld.ts";
import { batchStaticWorld } from "../viewer/InstancedPropBuilder.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import { PAINT_SWATCHES, type PaintId } from "./PaintSwatches.ts";

const PRIMARY_PAINT_MATERIALS = new Set([
  "mustard_yellow",
  "olive_green",
  "barn_red",
  "kei_cream",
  "jeep_olive",
  "lorry_turq",
]);

function extractPaintMeshes(node: THREE.Object3D, out: THREE.Mesh[]): boolean {
  if (!(node instanceof THREE.Mesh)) return false;
  const mat = node.material;
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false;
  if (!PRIMARY_PAINT_MATERIALS.has(mat.name)) return false;
  out.push(node);
  return true;
}

/** Applies a curated paint swatch live to the vehicle's primary body material(s) with zero .glb edits. */
export function applyVehiclePaint(root: THREE.Group | null, paintId: PaintId): void {
  if (!root) return;
  const mats = root.userData.paintMaterials as THREE.MeshStandardMaterial[] | undefined;
  if (!mats || mats.length === 0) return;
  const swatch = PAINT_SWATCHES[paintId] ?? PAINT_SWATCHES.classic;
  for (const mat of mats) {
    const def = mat.userData.defaultPaintColor as THREE.Color | undefined;
    if (swatch.hex === null) {
      if (def) mat.color.copy(def);
    } else {
      mat.color.set(swatch.hex);
    }
    mat.needsUpdate = true;
  }
}

// Collapses non-wheel, non-paint chassis nodes into <=3 PBR-bucketed meshes and keeps primary paint swappable.
export async function loadVehicleMesh(
  loader: ValleySceneLoader,
  modelPath: string,
  paintId: PaintId = "classic",
): Promise<THREE.Group> {
  const gltf = await loader.loadGltf(modelPath);
  const src = gltf.scene.clone(true);
  src.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
      o.material = o.material.clone();
    }
  });
  enhanceModelMaterials(src);

  const root = new THREE.Group();
  root.name = "hero_vehicle_batched";

  const wheels: THREE.Object3D[] = [];
  const paintMeshes: THREE.Mesh[] = [];
  const bodyRaw = new THREE.Group();
  src.updateMatrixWorld(true);
  const children = [...src.children];
  for (const ch of children) {
    // Handle GLTF root wrapper node containing meshes & wheels.
    if (ch.children.length > 0 && !(ch instanceof THREE.Mesh)) {
      for (const sub of [...ch.children]) {
        if (sub.name.startsWith("wheel_")) wheels.push(sub);
        else if (!extractPaintMeshes(sub, paintMeshes)) bodyRaw.add(sub);
      }
    } else if (ch.name.startsWith("wheel_")) {
      wheels.push(ch);
    } else if (!extractPaintMeshes(ch, paintMeshes)) {
      bodyRaw.add(ch);
    }
  }
  root.add(batchStaticWorld(bodyRaw, "vehicle_body"));

  if (paintMeshes.length > 0) {
    const sharedMat = paintMeshes[0].material as THREE.MeshStandardMaterial;
    sharedMat.userData.defaultPaintColor = sharedMat.color.clone();
    const paintGroup = new THREE.Group();
    paintGroup.name = "vehicle_body_paint";
    for (const pm of paintMeshes) {
      pm.material = sharedMat;
      paintGroup.add(pm);
    }
    root.add(paintGroup);
    root.userData.paintMaterials = [sharedMat];
    applyVehiclePaint(root, paintId);
  }

  for (const w of wheels) {
    const pos = w.position.clone();
    const quat = w.quaternion.clone();
    const scl = w.scale.clone();
    w.position.set(0, 0, 0);
    w.quaternion.identity();
    w.scale.set(1, 1, 1);
    const wrap = new THREE.Group();
    wrap.add(w);
    const batched = batchStaticWorld(wrap, w.name);
    batched.name = w.name;
    batched.position.copy(pos);
    batched.quaternion.copy(quat);
    batched.scale.copy(scl);
    root.add(batched);
  }
  // Prevent jagged self-shadow stripes across hood, cab & wheels.
  root.traverse((m) => {
    if (m instanceof THREE.Mesh) {
      m.castShadow = true;
      m.receiveShadow = false;
    }
  });
  return root;
}

// Lightweight radial-gradient oval contact shadow glued beneath the active vehicle chassis.
export function createContactShadow(widthM: number, lengthM: number): THREE.Mesh {
  const sz = 128;
  const cv = document.createElement("canvas");
  cv.width = cv.height = sz;
  const ctx = cv.getContext("2d")!;
  const grad = ctx.createRadialGradient(sz / 2, sz / 2, sz * 0.08, sz / 2, sz / 2, sz * 0.48);
  grad.addColorStop(0, "rgba(18, 16, 12, 0.34)");
  grad.addColorStop(0.58, "rgba(18, 16, 12, 0.16)");
  grad.addColorStop(1, "rgba(18, 16, 12, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, sz, sz);
  const tex = new THREE.CanvasTexture(cv);

  const geo = new THREE.PlaneGeometry(widthM, lengthM);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "vehicle_contact_shadow";
  mesh.renderOrder = 4;
  return mesh;
}

export function resolveRecoveryTarget(
  physics: PhysicsWorld,
  pos: THREE.Vector3,
  quat: THREE.Quaternion,
  reason: RecoveryReason,
): { x: number; y: number; z: number; yaw: number } {
  if (reason === "water") return physics.findNearestSafeRoadPoint(pos.x, pos.z);
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
  return { x: pos.x, y: Math.max(pos.y, physics.sampleGroundHeight(pos.x, pos.z)), z: pos.z, yaw: Math.atan2(fwd.x, fwd.z) };
}

export function updateContactShadowPose(
  shadow: THREE.Mesh | null,
  physics: PhysicsWorld,
  pos: THREE.Vector3,
  quat: THREE.Quaternion,
): void {
  if (!shadow) return;
  const groundY = physics.raycastDown(pos.x, pos.y + 0.5, pos.z, 8)?.y ?? physics.sampleGroundHeight(pos.x, pos.z);
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
  shadow.position.set(pos.x, groundY + 0.055, pos.z);
  shadow.rotation.y = Math.atan2(fwd.x, fwd.z);
}
