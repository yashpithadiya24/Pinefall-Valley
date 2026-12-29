import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { InstancedPropTransform } from "../map/ValleyTypes.ts";

export type MaterialBucket = "matte" | "semi_gloss" | "metallic" | "glossy" | "emissive";

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/** Pure helper writing an InstancedPropTransform into a Matrix4 (safe for Node tests). */
export function composeInstanceMatrix(t: InstancedPropTransform, out = new THREE.Matrix4()): THREE.Matrix4 {
  _pos.set(t.x, t.y, t.z);
  _quat.setFromAxisAngle(_up, t.rotY);
  const s = t.scale ?? 1;
  _scale.set(s, s, s);
  return out.compose(_pos, _quat, _scale);
}

export interface SpatialChunk {
  cx: number;
  cz: number;
  items: Array<{ transform: InstancedPropTransform; originalIndex: number }>;
}

/** Partitions instanced transforms into a gridDim x gridDim spatial grid (e.g. 4x4 = up to 16 chunks). */
export function partitionSpatialGrid(
  transforms: InstancedPropTransform[],
  gridDim = 4,
): SpatialChunk[] {
  if (transforms.length === 0) return [];
  if (gridDim <= 1) {
    return [{ cx: 0, cz: 0, items: transforms.map((transform, originalIndex) => ({ transform, originalIndex })) }];
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const t of transforms) {
    if (t.x < minX) minX = t.x;
    if (t.x > maxX) maxX = t.x;
    if (t.z < minZ) minZ = t.z;
    if (t.z > maxZ) maxZ = t.z;
  }
  const spanX = Math.max(1e-3, maxX - minX);
  const spanZ = Math.max(1e-3, maxZ - minZ);
  const buckets = new Map<string, SpatialChunk>();
  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i];
    const cx = Math.min(gridDim - 1, Math.max(0, Math.floor(((t.x - minX) / spanX) * gridDim)));
    const cz = Math.min(gridDim - 1, Math.max(0, Math.floor(((t.z - minZ) / spanZ) * gridDim)));
    const key = `${cx}_${cz}`;
    let ch = buckets.get(key);
    if (!ch) {
      ch = { cx, cz, items: [] };
      buckets.set(key, ch);
    }
    ch.items.push({ transform: t, originalIndex: i });
  }
  return [...buckets.values()];
}

function classifyMaterial(mat: THREE.Material): MaterialBucket {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return "matte";
  const em = mat.emissive;
  if (em && em.r + em.g + em.b > 0.08 && mat.emissiveIntensity > 0) return "emissive";
  if (mat.metalness >= 0.25) return "metallic";
  if (mat.roughness < 0.20) return "glossy";
  if (mat.roughness < 0.62) return "semi_gloss";
  return "matte";
}

function makeBucketMaterial(bucket: MaterialBucket): THREE.Material {
  switch (bucket) {
    case "matte":
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.12 });
    case "semi_gloss":
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, metalness: 0.06, envMapIntensity: 0.35 });
    case "metallic":
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.84, envMapIntensity: 0.85 });
    case "glossy":
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.10, metalness: 0.18, envMapIntensity: 0.85 });
    case "emissive":
      return new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.2 });
  }
}

function toVertexColoredNonIndexed(mesh: THREE.Mesh, transform: THREE.Matrix4): THREE.BufferGeometry {
  const src = mesh.geometry;
  const geo = src.index ? src.toNonIndexed() : src.clone();
  geo.applyMatrix4(transform);
  if (!geo.getAttribute("normal")) geo.computeVertexNormals();
  const count = geo.getAttribute("position").count;
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const col = new THREE.Color(1, 1, 1);
  if (mat instanceof THREE.MeshStandardMaterial) {
    col.copy(mat.color);
    if (classifyMaterial(mat) === "emissive") col.lerp(mat.emissive, 0.55).multiplyScalar(Math.min(1.5, 0.85 + mat.emissiveIntensity * 0.35));
  }
  const existing = geo.getAttribute("color");
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r * (existing ? existing.getX(i) : 1);
    colors[i * 3 + 1] = col.g * (existing ? existing.getY(i) : 1);
    colors[i * 3 + 2] = col.b * (existing ? existing.getZ(i) : 1);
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
    const arr = buckets.get(bucket) ?? [];
    arr.push(toVertexColoredNonIndexed(obj, localMat));
    buckets.set(bucket, arr);
  });
  return buckets;
}

function seededUnit(i: number, seed: number): number {
  const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Builds THREE.InstancedMesh batches, optionally split into a spatialGrid x spatialGrid frustum-culled grid. */
export function buildInstancedBatches(
  protoScene: THREE.Object3D,
  transforms: InstancedPropTransform[],
  label: string,
  castShadow = true,
  tintPalette?: number[],
  tintSeed = 1,
  spatialGrid = 1,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `instanced_${label}`;
  if (transforms.length === 0) return group;

  const buckets = collectBucketGeos(protoScene);
  const chunks = partitionSpatialGrid(transforms, spatialGrid);
  const mat4 = new THREE.Matrix4();
  const tint = new THREE.Color();

  for (const [bucket, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const material = makeBucketMaterial(bucket);

    for (const chunk of chunks) {
      const inst = new THREE.InstancedMesh(merged, material, chunk.items.length);
      inst.name = spatialGrid > 1 ? `${label}_${bucket}_${chunk.cx}_${chunk.cz}` : `${label}_${bucket}`;
      inst.castShadow = castShadow;
      inst.receiveShadow = true;
      inst.frustumCulled = true;
      for (let i = 0; i < chunk.items.length; i++) {
        const entry = chunk.items[i];
        composeInstanceMatrix(entry.transform, mat4);
        inst.setMatrixAt(i, mat4);
        if (tintPalette && tintPalette.length > 0) {
          const idx = Math.floor(seededUnit(entry.originalIndex, tintSeed) * tintPalette.length) % tintPalette.length;
          tint.setHex(tintPalette[idx]);
          inst.setColorAt(i, tint);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }
  }
  return group;
}

export interface FoliageChunkEntry {
  mesh: THREE.InstancedMesh;
  layer: string;
  center: THREE.Vector3;
  radius: number;
}

/** Main-pass and shadow-pass distance culling over 4x4 spatial InstancedMesh chunks. */
export function updateFoliageCulling(
  chunks: FoliageChunkEntry[],
  focusPos: THREE.Vector3,
  isLite: boolean,
): void {
  for (const ch of chunks) {
    const dist = Math.max(0, ch.center.distanceTo(focusPos) - ch.radius);
    if (ch.layer === "grass_tuft" || ch.layer === "wildflower_patch") {
      ch.mesh.visible = !isLite && dist < 75;
      ch.mesh.castShadow = false;
    } else if (ch.layer === "bush_cluster" || ch.layer === "roadside_stone") {
      ch.mesh.visible = dist < 115;
      ch.mesh.castShadow = false;
    } else if (ch.layer === "pine_tree_a" || ch.layer === "pine_tree_b") {
      ch.mesh.visible = dist < (isLite ? 135 : 195);
      ch.mesh.castShadow = !isLite && dist < 70;
    }
  }
}

export function collectFoliageChunks(group: THREE.Object3D, layer: string): FoliageChunkEntry[] {
  const out: FoliageChunkEntry[] = [];
  group.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return;
    if (!o.boundingSphere) o.computeBoundingSphere();
    if (!o.boundingSphere) return;
    out.push({
      mesh: o,
      layer,
      center: o.boundingSphere.center.clone(),
      radius: o.boundingSphere.radius,
    });
  });
  return out;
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
