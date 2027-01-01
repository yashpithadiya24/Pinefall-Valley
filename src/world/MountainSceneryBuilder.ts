import * as THREE from "three";
import { toPublicUrl } from "../viewer/CameraPresets.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import { buildRoadsideDangerProps } from "./MountainRoadsideProps.ts";
import type { MountainLayout } from "./MountainTypes.ts";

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

/** Builds deep valley gorge + winding river, 360° snow-capped distant peaks, cloud sea, 1,400+ foliage & roadside props. */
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

  // 1. Deep Alpine Valley Floor & Winding River Gorge (Y = -45 m) — 2 draw calls
  const valleyGeo = new THREE.PlaneGeometry(1500, 1500, 28, 28);
  valleyGeo.rotateX(-Math.PI * 0.5);
  const vp = valleyGeo.getAttribute("position");
  const vCols = new Float32Array(vp.count * 3);
  for (let i = 0; i < vp.count; i++) {
    const x = vp.getX(i), z = vp.getZ(i);
    const riverZ = 215 + Math.sin(x * 0.014) * 58;
    const distR = Math.abs(z - riverZ);
    const bankLift = Math.min(28, Math.max(0, (distR - 22) * 0.24));
    vp.setY(i, -45 + bankLift + Math.sin(x * 0.04) * Math.cos(z * 0.035) * 5);
    const t = Math.min(1, distR / 110);
    vCols[i * 3] = 0.22 + t * 0.14;
    vCols[i * 3 + 1] = 0.34 + t * 0.10;
    vCols[i * 3 + 2] = 0.21 + t * 0.09;
  }
  valleyGeo.setAttribute("color", new THREE.BufferAttribute(vCols, 3));
  valleyGeo.computeVertexNormals();
  const valleyMat = new THREE.MeshStandardMaterial({
    vertexColors: true, map: valleyFloorTex ?? undefined, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.12, flatShading: true,
  });
  group.add(new THREE.Mesh(valleyGeo, valleyMat));
  geos.push(valleyGeo); mats.push(valleyMat);

  const riverVerts: number[] = [];
  const riverIdx: number[] = [];
  for (let i = 0, x = -650; x <= 650; x += 40, i++) {
    const rz = 215 + Math.sin(x * 0.014) * 58;
    riverVerts.push(x, -42.5, rz - 26, x, -42.5, rz + 26);
    if (i > 0) { const b = i * 2 - 2; riverIdx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
  }
  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute("position", new THREE.Float32BufferAttribute(riverVerts, 3));
  rGeo.setIndex(riverIdx);
  rGeo.computeVertexNormals();
  const riverMat = new THREE.MeshStandardMaterial({ color: 0x26a5bd, roughness: 0.24, metalness: 0.18, envMapIntensity: 0.7 });
  group.add(new THREE.Mesh(rGeo, riverMat));
  geos.push(rGeo); mats.push(riverMat);

  // 2. 360° Ring of Distant Snow-Capped Mountain Peaks (R = 420-750 m, H = 180-340 m) — 1 draw call
  const peakPos: number[] = [], peakCol: number[] = [], peakIdx: number[] = [];
  const addPeak = (cx: number, cz: number, rad: number, h: number) => {
    const base = peakPos.length / 3;
    const segs = 7;
    peakPos.push(cx, -50 + h, cz); peakCol.push(0.95, 0.97, 1.0);
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const rr = rad * (0.82 + rng() * 0.36);
      peakPos.push(cx + Math.cos(a) * rr * 0.45, -50 + h * 0.54, cz + Math.sin(a) * rr * 0.45);
      peakCol.push(0.56, 0.60, 0.68);
      peakPos.push(cx + Math.cos(a) * rr, -55, cz + Math.sin(a) * rr);
      peakCol.push(0.28, 0.35, 0.42);
    }
    for (let s = 0; s < segs; s++) {
      const s2 = (s + 1) % segs;
      const m0 = base + 1 + s * 2, m1 = base + 1 + s2 * 2;
      peakIdx.push(base, m1, m0, m0, m1, m1 + 1, m0, m1 + 1, m0 + 1);
    }
  };
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const dist = 420 + rng() * 320;
    addPeak(Math.cos(a) * dist, Math.sin(a) * dist, 115 + rng() * 75, 180 + rng() * 165);
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.Float32BufferAttribute(peakPos, 3));
  pGeo.setAttribute("color", new THREE.Float32BufferAttribute(peakCol, 3));
  pGeo.setIndex(peakIdx); pGeo.computeVertexNormals();
  const pMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0, flatShading: true, envMapIntensity: 0.18 });
  group.add(new THREE.Mesh(pGeo, pMat));
  geos.push(pGeo); mats.push(pMat);

  // 3. Drifting Translucent Cloud Sea around Y = 95-115 m (1 draw call)
  const cloudGroup = new THREE.Group();
  cloudGroup.name = "mountain_cloud_sea";
  const cGeo = new THREE.IcosahedronGeometry(1, 1);
  const cMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.98, metalness: 0.0, transparent: true, opacity: 0.68, depthWrite: false });
  const cInst = new THREE.InstancedMesh(cGeo, cMat, 72);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2 * 2.7;
    const rad = 115 + (i % 6) * 58 + rng() * 32;
    dummy.position.set(Math.cos(a) * rad, layout.cloudSeaY - 9 + rng() * 18, 50 + Math.sin(a) * rad);
    const sx = 34 + (i % 4) * 18;
    dummy.scale.set(sx, 5.5 + (i % 3) * 2.8, sx * 0.72);
    dummy.rotation.y = a;
    dummy.updateMatrix();
    cInst.setMatrixAt(i, dummy.matrix);
  }
  cInst.instanceMatrix.needsUpdate = true;
  cloudGroup.add(cInst);
  group.add(cloudGroup);
  geos.push(cGeo); mats.push(cMat);

  // 4. 1,400+ Instanced Pines, Rocks & Bushes strictly outside road clearance (< 8 draw calls)
  const isNearRoad = (x: number, y: number, z: number, pad: number): boolean => {
    for (let i = 0; i < layout.spline.length; i += 3) {
      const s = layout.spline[i];
      if (Math.abs(s.y - y) > 15) continue;
      if (Math.hypot(x - s.x, z - s.z) < s.inW + pad) return true;
    }
    return false;
  };
  const scatter = async (pathStr: string, count: number, minY: number, maxY: number, scaleMin: number, scaleMax: number) => {
    const g = await loader.loadGltf(toPublicUrl(pathStr));
    const meshList: THREE.Mesh[] = [];
    g.scene.traverse((o) => { if (o instanceof THREE.Mesh) meshList.push(o); });
    const matsOut: THREE.Matrix4[] = [];
    for (let i = 0; i < count * 2 && matsOut.length < count; i++) {
      let x = 0, y = -45, z = 0;
      if (rng() < 0.52) {
        const sp = layout.spline[Math.floor(rng() * layout.spline.length)];
        if (sp.y > maxY) continue;
        const side = rng() < 0.65 ? (sp.innerSign ?? 1) : -(sp.innerSign ?? 1);
        const off = sp.inW + 6.5 + rng() * 26;
        x = sp.x + sp.lx * side * off; z = sp.z + sp.lz * side * off;
        y = side === (sp.innerSign ?? 1) ? sp.y + 4 + rng() * 14 : sp.y - 6 - rng() * 18;
      } else {
        x = (rng() - 0.5) * 520; z = 40 + rng() * 340;
        const distR = Math.abs(z - (215 + Math.sin(x * 0.014) * 58));
        if (distR < 32) continue;
        y = -45 + Math.min(28, Math.max(0, (distR - 22) * 0.24));
      }
      if (y < minY || y > maxY || isNearRoad(x, y, z, 4.8)) continue;
      dummy.position.set(x, y, z); dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(scaleMin + rng() * (scaleMax - scaleMin)); dummy.updateMatrix();
      matsOut.push(dummy.matrix.clone());
    }
    for (const src of meshList) {
      const m = (src.material as THREE.MeshStandardMaterial).clone();
      m.roughness = Math.max(0.92, m.roughness); m.metalness = 0.0; m.envMapIntensity = 0.12;
      const im = new THREE.InstancedMesh(src.geometry, m, matsOut.length);
      matsOut.forEach((mx, k) => im.setMatrixAt(k, mx));
      im.instanceMatrix.needsUpdate = true; im.castShadow = false; im.receiveShadow = false;
      group.add(im); mats.push(m);
    }
  };
  await Promise.all([
    scatter("public/models/pine_tree_a.glb", 660, -46, 148, 0.95, 1.95),
    scatter("public/models/pine_tree_b.glb", 360, -46, 136, 0.9, 1.7),
    scatter("public/models/cliff_rock.glb", 220, -44, 218, 0.85, 2.3),
    scatter("public/models/bush_cluster.glb", 160, -46, 132, 0.9, 1.8),
  ]);

  const flagMeshes = buildRoadsideDangerProps(layout, group, geos, mats, texs);
  let t = 0;
  return {
    group, cloudGroup, flagMeshes,
    update(dt: number) {
      t += dt;
      cloudGroup.rotation.y += dt * 0.0028;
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
