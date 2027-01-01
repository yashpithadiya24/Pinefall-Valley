import * as THREE from "three";
import { toPublicUrl } from "../viewer/CameraPresets.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import { MountainPropDistributor, type PropKind } from "./MountainPropPlacement.ts";
import { buildRoadsideDangerProps } from "./MountainRoadsideProps.ts";
import { sampleValleyFloorY, type MountainLayout } from "./MountainTypes.ts";

export { MountainPropDistributor } from "./MountainPropPlacement.ts";

export interface MountainSceneryRig {
  group: THREE.Group;
  cloudGroup: THREE.Group;
  flagMeshes: THREE.Mesh[];
  update(dt: number): void;
  dispose(): void;
}

function rngFactory(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Wrapper kept for unit tests: generates strictly spaced props across one kind. */
export function generateGroundedPropPlacements(
  layout: MountainLayout,
  count: number,
  seed: number,
  minY: number,
  maxY: number,
  scaleMin: number,
  scaleMax: number,
  kind: PropKind = "pine",
) {
  return new MountainPropDistributor(layout).populate(kind, count, seed, minY, maxY, scaleMin, scaleMax);
}

/** Multi-layered 360° snow-capped alpine ridge ring (pine-green lower flanks -> granite -> snow crest). */
function buildDistantAlpineRing(): THREE.BufferGeometry {
  const segs = 96;
  const rings = [
    { r: 390, hMul: 0.0, yBase: -56 },
    { r: 465, hMul: 0.36, yBase: -38 },
    { r: 530, hMul: 0.72, yBase: -24 },
    { r: 585, hMul: 1.0, yBase: -16 },
    { r: 720, hMul: 0.18, yBase: -62 },
  ];
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let ri = 0; ri < rings.length; ri++) {
    const rg = rings[ri];
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const ridgeH =
        165 +
        Math.sin(a * 5 + 0.4) * 62 +
        Math.cos(a * 11 - 0.8) * 34 +
        Math.sin(a * 23 + 1.2) * 18;
      const radJ = Math.sin(a * 7 + ri * 0.6) * 28;
      const y = rg.yBase + ridgeH * rg.hMul;
      pos.push(Math.cos(a) * (rg.r + radJ), y, Math.sin(a) * (rg.r + radJ));
      if (rg.hMul >= 0.92 && y > 130) col.push(0.92, 0.95, 0.99); // snow-dusted crest
      else if (rg.hMul >= 0.60) col.push(0.46, 0.48, 0.52); // warm grey granite cliff
      else col.push(0.19, 0.29, 0.22); // deep pine-green lower flank
    }
  }
  const stride = segs + 1;
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let s = 0; s < segs; s++) {
      const a = ri * stride + s, b = a + 1, c = a + stride + 1, d = a + stride;
      idx.push(a, d, c, a, c, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Builds deep valley gorge + river, layered alpine peak ring, cloud sea, ground-snapped foliage & roadside props. */
export async function buildMountainScenery(
  layout: MountainLayout,
  loader: ValleySceneLoader,
  valleyFloorTex: THREE.Texture | null,
): Promise<MountainSceneryRig> {
  const group = new THREE.Group();
  group.name = "mountain_scenery_world";
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const rng = rngFactory(2027);
  const dummy = new THREE.Object3D();

  // 1. Deep Alpine Valley Floor & Winding River Gorge (Y = -45 m)
  const valleyGeo = new THREE.PlaneGeometry(1500, 1500, 32, 32);
  valleyGeo.rotateX(-Math.PI * 0.5);
  const vp = valleyGeo.getAttribute("position");
  const vCols = new Float32Array(vp.count * 3);
  for (let i = 0; i < vp.count; i++) {
    const x = vp.getX(i), z = vp.getZ(i);
    vp.setY(i, sampleValleyFloorY(x, z));
    const riverZ = 215 + Math.sin(x * 0.014) * 58;
    const t = Math.min(1, Math.abs(z - riverZ) / 110);
    vCols[i * 3] = 0.21 + t * 0.12; vCols[i * 3 + 1] = 0.33 + t * 0.09; vCols[i * 3 + 2] = 0.20 + t * 0.08;
  }
  valleyGeo.setAttribute("color", new THREE.BufferAttribute(vCols, 3));
  valleyGeo.computeVertexNormals();
  const valleyMat = new THREE.MeshStandardMaterial({
    vertexColors: true, map: valleyFloorTex ?? undefined, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.12, flatShading: true,
  });
  group.add(new THREE.Mesh(valleyGeo, valleyMat));
  geos.push(valleyGeo); mats.push(valleyMat);

  const rVerts: number[] = [], rIdx: number[] = [];
  for (let i = 0, x = -650; x <= 650; x += 40, i++) {
    const rz = 215 + Math.sin(x * 0.014) * 58;
    rVerts.push(x, -42.5, rz - 26, x, -42.5, rz + 26);
    if (i > 0) { const b = i * 2 - 2; rIdx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
  }
  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute("position", new THREE.Float32BufferAttribute(rVerts, 3)); rGeo.setIndex(rIdx); rGeo.computeVertexNormals();
  const riverMat = new THREE.MeshStandardMaterial({ color: 0x26a5bd, roughness: 0.24, metalness: 0.18, envMapIntensity: 0.7 });
  group.add(new THREE.Mesh(rGeo, riverMat));
  geos.push(rGeo); mats.push(riverMat);

  // 2. Natural Snow-Capped Distant Alpine Ridge Ring (1 draw call)
  const pGeo = buildDistantAlpineRing();
  const pMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0, flatShading: true, envMapIntensity: 0.12 });
  group.add(new THREE.Mesh(pGeo, pMat));
  geos.push(pGeo); mats.push(pMat);

  // 3. Drifting Translucent Cloud Sea at Y = 95-115 m (1 draw call)
  const cloudGroup = new THREE.Group();
  cloudGroup.name = "mountain_cloud_sea";
  const cGeo = new THREE.IcosahedronGeometry(1, 1);
  const cMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.98, metalness: 0.0, transparent: true, opacity: 0.65, depthWrite: false });
  const cInst = new THREE.InstancedMesh(cGeo, cMat, 72);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2 * 2.7;
    const rad = 115 + (i % 6) * 58 + rng() * 32;
    dummy.position.set(Math.cos(a) * rad, layout.cloudSeaY - 9 + rng() * 18, 50 + Math.sin(a) * rad);
    const sx = 34 + (i % 4) * 18;
    dummy.scale.set(sx, 5.5 + (i % 3) * 2.8, sx * 0.72); dummy.rotation.y = a; dummy.updateMatrix();
    cInst.setMatrixAt(i, dummy.matrix);
  }
  cInst.instanceMatrix.needsUpdate = true; cloudGroup.add(cInst); group.add(cloudGroup);
  geos.push(cGeo); mats.push(cMat);

  // 4. Strictly spaced, non-overlapping ground-snapped foliage & scree rocks (shared Poisson spatial hash!)
  const dist = new MountainPropDistributor(layout);
  const pineAPts = dist.populate("pine", 420, 101, -46, 130, 0.95, 1.85);
  const pineBPts = dist.populate("pine", 260, 202, -46, 126, 0.90, 1.65);
  const rockPts = dist.populate("rock", 200, 303, -44, 215, 0.85, 2.05);
  const bushPts = dist.populate("bush", 160, 404, -46, 152, 0.90, 1.65);

  const mountBatch = async (pathStr: string, pts: typeof pineAPts) => {
    const g = await loader.loadGltf(toPublicUrl(pathStr));
    const meshList: THREE.Mesh[] = [];
    g.scene.traverse((o) => { if (o instanceof THREE.Mesh) meshList.push(o); });
    for (const src of meshList) {
      const m = (src.material as THREE.MeshStandardMaterial).clone();
      m.roughness = Math.max(0.92, m.roughness); m.metalness = 0.0; m.envMapIntensity = 0.12;
      const im = new THREE.InstancedMesh(src.geometry, m, pts.length);
      pts.forEach((p, k) => {
        dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.rotY, 0); dummy.scale.setScalar(p.scale); dummy.updateMatrix();
        im.setMatrixAt(k, dummy.matrix);
      });
      im.instanceMatrix.needsUpdate = true; im.castShadow = false; im.receiveShadow = false;
      group.add(im); mats.push(m);
    }
  };
  await Promise.all([
    mountBatch("public/models/pine_tree_a.glb", pineAPts),
    mountBatch("public/models/pine_tree_b.glb", pineBPts),
    mountBatch("public/models/cliff_rock.glb", rockPts),
    mountBatch("public/models/bush_cluster.glb", bushPts),
  ]);

  const flagMeshes = buildRoadsideDangerProps(layout, group, geos, mats, texs);
  let t = 0;
  return {
    group, cloudGroup, flagMeshes,
    update(dt: number) {
      t += dt; cloudGroup.rotation.y += dt * 0.0028;
      for (let i = 0; i < flagMeshes.length; i++) flagMeshes[i].rotation.x = Math.sin(t * 4.5 + i * 0.7) * 0.28;
    },
    dispose() {
      group.removeFromParent();
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const tx of texs) tx.dispose();
    },
  };
}
