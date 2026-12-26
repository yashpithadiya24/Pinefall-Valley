import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { InstancedPropTransform } from "../map/ValleyTypes.ts";

export type MaterialBucket = "matte" | "semi_gloss" | "metallic" | "glossy" | "emissive";

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/** Pure helper writing an InstancedPropTransform into a Matrix4 (safe for Node tests). */
export function composeInstanceMatrix(
  t: InstancedPropTransform,
  out = new THREE.Matrix4(),
): THREE.Matrix4 {
  _pos.set(t.x, t.y, t.z);
  _quat.setFromAxisAngle(_up, t.rotY);
  const s = t.scale ?? 1;
  _scale.set(s, s, s);
  return out.compose(_pos, _quat, _scale);
}

function classifyMaterial(mat: THREE.Material): MaterialBucket {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return "matte";
  const em = mat.emissive;
  if (em && em.r + em.g + em.b > 0.08 && mat.emissiveIntensity > 0) return "emissive";
  if (mat.metalness >= 0.25) return "metallic";
  if (mat.roughness < 0.22) return "glossy";
  if (mat.roughness < 0.62) return "semi_gloss";
  return "matte";
}

function makeBucketMaterial(bucket: MaterialBucket): THREE.Material {
  switch (bucket) {
    case "matte":
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.02, flatShading: false });
    case "semi_gloss":
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, metalness: 0.08 });
    case "metallic":
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.30, metalness: 0.78 });
    case "glossy":
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.16 });
    case "emissive":
      return new THREE.MeshBasicMaterial({ vertexColors: true });
  }
}

function toVertexColoredNonIndexed(
  mesh: THREE.Mesh,
  transform: THREE.Matrix4,
): THREE.BufferGeometry {
  const src = mesh.geometry;
  const geo = src.index ? src.toNonIndexed() : src.clone();
  geo.applyMatrix4(transform);

  if (!geo.getAttribute("normal")) geo.computeVertexNormals();
  const posAttr = geo.getAttribute("position");
  const count = posAttr.count;
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const col = new THREE.Color(1, 1, 1);
  if (mat instanceof THREE.MeshStandardMaterial) {
    col.copy(mat.color);
    if (classifyMaterial(mat) === "emissive") {
      col.lerp(mat.emissive, 0.45);
    }
  }

  const existing = geo.getAttribute("color");
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = existing ? existing.getX(i) : 1;
    const g = existing ? existing.getY(i) : 1;
    const b = existing ? existing.getZ(i) : 1;
    colors[i * 3] = col.r * r;
    colors[i * 3 + 1] = col.g * g;
    colors[i * 3 + 2] = col.b * b;
  }

  for (const attr of Object.keys(geo.attributes)) {
    if (attr !== "position" && attr !== "normal") geo.deleteAttribute(attr);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

function collectBucketGeos(root: THREE.Object3D): Map<MaterialBucket, THREE.BufferGeometry[]> {
  root.updateMatrixWorld(true);
  const buckets = new Map<MaterialBucket, THREE.BufferGeometry[]>();
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const localMat = new THREE.Matrix4();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    localMat.multiplyMatrices(invRoot, obj.matrixWorld);
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const bucket = classifyMaterial(mat);
    const geo = toVertexColoredNonIndexed(obj, localMat);
    const arr = buckets.get(bucket) ?? [];
    arr.push(geo);
    buckets.set(bucket, arr);
  });
  return buckets;
}

/** Builds minimal THREE.InstancedMesh batches from a GLB prototype and transform array. */
export function buildInstancedBatches(
  protoScene: THREE.Object3D,
  transforms: InstancedPropTransform[],
  label: string,
  castShadow = true,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `instanced_${label}`;
  if (transforms.length === 0) return group;

  const buckets = collectBucketGeos(protoScene);
  const mat4 = new THREE.Matrix4();

  for (const [bucket, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const inst = new THREE.InstancedMesh(merged, makeBucketMaterial(bucket), transforms.length);
    inst.name = `${label}_${bucket}`;
    inst.castShadow = castShadow;
    inst.receiveShadow = true;
    for (let i = 0; i < transforms.length; i++) {
      composeInstanceMatrix(transforms[i], mat4);
      inst.setMatrixAt(i, mat4);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }
  return group;
}

/** Collapses static placed landmarks/vehicles/hazards into <= 5 PBR-bucketed draw calls. */
export function batchStaticWorld(root: THREE.Object3D, label: string): THREE.Group {
  const out = new THREE.Group();
  out.name = label;
  const buckets = collectBucketGeos(root);

  for (const [bucket, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, makeBucketMaterial(bucket));
    mesh.name = `${label}_${bucket}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}
