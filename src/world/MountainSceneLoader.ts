import * as THREE from "three";
import { toPublicUrl } from "../viewer/CameraPresets.ts";
import { batchStaticWorld } from "../viewer/InstancedPropBuilder.ts";
import { buildLiveCrane, type CraneRig } from "../viewer/LivePropsBuilder.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import type { TrimeshPayload } from "./MountainPhysics.ts";
import type { MountainCheckpoint, MountainLayout } from "./MountainTypes.ts";

export interface LoadedMountainWorld {
  group: THREE.Group;
  layout: MountainLayout;
  trimeshes: TrimeshPayload[];
  cranes: CraneRig[];
  checkpointBays: Map<string, { decalMat: THREE.MeshStandardMaterial; bollards: THREE.MeshStandardMaterial[] }>;
  cloudGroup: THREE.Group;
  waterfallRig: { mesh: THREE.Object3D; baseY: number } | null;
}

function extractTrimesh(mesh: THREE.Mesh, name: string, friction: number): TrimeshPayload | null {
  const geo = mesh.geometry as THREE.BufferGeometry;
  const pos = geo.getAttribute("position");
  if (!pos) return null;
  mesh.updateWorldMatrix(true, false);
  const verts = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    verts[i * 3] = v.x;
    verts[i * 3 + 1] = v.y;
    verts[i * 3 + 2] = v.z;
  }
  let indices: Uint32Array;
  const idx = geo.getIndex();
  if (idx) {
    indices = new Uint32Array(idx.count);
    for (let i = 0; i < idx.count; i++) indices[i] = idx.getX(i);
  } else {
    indices = new Uint32Array(pos.count);
    for (let i = 0; i < pos.count; i++) indices[i] = i;
  }
  return { name, vertices: verts, indices, friction };
}

function makeBayMat(label: string): THREE.MeshStandardMaterial {
  const cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 512;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "rgba(30, 34, 42, 0.78)";
  ctx.fillRect(0, 0, 256, 512);
  ctx.strokeStyle = "#f5b82e";
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, 234, 490);
  ctx.fillStyle = "#fffdf7";
  ctx.font = "bold 40px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 128, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex, transparent: true, opacity: 0.9, roughness: 0.9, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
}

function buildCloudSea(y: number): THREE.Group {
  const group = new THREE.Group();
  group.name = "mountain_cloud_sea";
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xf4f7fb, roughness: 0.96, metalness: 0.0, transparent: true, opacity: 0.86,
  });
  const count = 90;
  const inst = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 * 3.7;
    const rad = 112 + (i % 7) * 44 + Math.sin(i * 1.9) * 20;
    dummy.position.set(Math.cos(ang) * rad, y - 6 + Math.sin(i * 2.3) * 7, Math.sin(ang) * rad);
    const sx = 28 + (i % 5) * 14;
    dummy.scale.set(sx, 7.5 + (i % 3) * 3.5, sx * 0.78);
    dummy.rotation.y = ang;
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.receiveShadow = false;
  inst.castShadow = false;
  group.add(inst);
  return group;
}

export async function loadMountainWorld(
  loader: ValleySceneLoader,
  onProgress?: (msg: string) => void,
): Promise<LoadedMountainWorld> {
  onProgress?.("Loading Mountain Pass Layout…");
  const res = await fetch(toPublicUrl("public/data/mountain_pass_layout.json"));
  if (!res.ok) throw new Error(`Mountain layout fetch failed: ${res.status}`);
  const layout = (await res.json()) as MountainLayout;

  onProgress?.("Loading Spiral Cliffs & Mountain Assets…");
  const extraPaths = [
    "public/models/cargo_crane.glb",
    "public/models/pine_tree_a.glb",
    "public/models/waterfall_foam.glb",
    "public/models/roof_lightbar.glb",
    "public/models/snorkel_exhaust.glb",
    "public/models/heavy_bullbar.glb",
  ];
  const [worldGltf] = await Promise.all([
    loader.loadGltf(layout.worldModel),
    ...layout.assetManifest.map((p) => loader.loadGltf(p)),
    ...extraPaths.map((p) => loader.loadGltf(p)),
  ]);

  const group = new THREE.Group();
  group.name = "mountain_pass_root";
  const trimeshes: TrimeshPayload[] = [];
  const worldClone = worldGltf.scene.clone(true);
  worldClone.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.material = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: o.name === "road_surface" ? 0.94 : 0.96, metalness: 0.0,
      flatShading: o.name !== "road_surface", side: THREE.DoubleSide, envMapIntensity: 0.25,
    });
    o.receiveShadow = true;
    o.castShadow = o.name !== "road_surface";
    if (["road_surface", "cliff_walls", "retaining_walls", "snow_banks"].includes(o.name)) {
      const tm = extractTrimesh(o, o.name, o.name === "road_surface" ? 0.95 : 0.72);
      if (tm) trimeshes.push(tm);
    }
  });
  group.add(worldClone);

  const staticRaw = new THREE.Group();
  // Arch overhangs & Guoliang rock galleries + warm lantern glows
  for (const prop of layout.archProps) {
    const g = await loader.loadGltf(prop.model);
    const clone = g.scene.clone(true);
    enhanceModelMaterials(clone);
    clone.position.set(prop.x, prop.y, prop.z);
    clone.rotation.y = prop.rotY;
    staticRaw.add(clone);
    if (prop.role === "tunnel") {
      const lamp = new THREE.PointLight(0xffb454, 14, 18, 1.5);
      lamp.position.set(prop.x, prop.y + 3.8, prop.z);
      group.add(lamp);
    }
  }

  // Passing Bay convex blind-corner mirrors + stone KM markers
  const signGltf = await loader.loadGltf("public/assets/models/mountain/passing_bay_sign.glb");
  for (const bay of layout.passingBays) {
    const sign = signGltf.scene.clone(true);
    enhanceModelMaterials(sign);
    sign.position.set(bay.signX, bay.y, bay.signZ);
    sign.rotation.y = bay.yaw;
    staticRaw.add(sign);
  }

  // Sparse instanced alpine pines along lower inner ledges (< 105 m)
  const pineGltf = await loader.loadGltf("public/models/pine_tree_a.glb");
  for (let i = 6; i < layout.spline.length; i += 14) {
    const s = layout.spline[i];
    if (s.y > 105 || s.bay === 1 || s.hairpin === 1) continue;
    const tree = pineGltf.scene.clone(true);
    tree.position.set(s.x + s.lx * (s.inW + 3.2), s.y + 1.8, s.z + s.lz * (s.inW + 3.2));
    tree.rotation.y = i * 1.1;
    tree.scale.setScalar(0.95 + (i % 4) * 0.16);
    staticRaw.add(tree);
  }

  // Painted checkpoint parking bays + beside-bay animated cranes
  const cranes: CraneRig[] = [];
  const checkpointBays = new Map<string, { decalMat: THREE.MeshStandardMaterial; bollards: THREE.MeshStandardMaterial[] }>();
  const craneGltf = await loader.loadGltf("public/models/cargo_crane.glb");
  const bayGeo = new THREE.PlaneGeometry(4.2, 7.6);
  bayGeo.rotateX(-Math.PI * 0.5);
  const bolGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.66, 8);
  const bolMatBase = new THREE.MeshStandardMaterial({ color: 0x333942, roughness: 0.7 });

  for (const cp of layout.checkpoints as MountainCheckpoint[]) {
    const bayRoot = new THREE.Group();
    bayRoot.position.set(cp.x, cp.y, cp.z);
    bayRoot.rotation.y = cp.yaw;
    const decalMat = makeBayMat(cp.bayLabel);
    const decal = new THREE.Mesh(bayGeo, decalMat);
    decal.position.y = 0.08;
    bayRoot.add(decal);
    const bollards: THREE.MeshStandardMaterial[] = [];
    for (const sx of [-2.2, 2.2]) {
      for (const sz of [-3.9, 3.9]) {
        const post = new THREE.Mesh(bolGeo, bolMatBase);
        post.position.set(sx, 0.33, sz);
        bayRoot.add(post);
        const capMat = new THREE.MeshStandardMaterial({ color: 0xf5b82e, emissive: 0xf5b82e, emissiveIntensity: 0.7 });
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), capMat);
        cap.position.set(sx, 0.7, sz);
        bayRoot.add(cap);
        bollards.push(capMat);
      }
    }
    group.add(bayRoot);
    checkpointBays.set(cp.id, { decalMat, bollards });

    const rig = buildLiveCrane(
      craneGltf.scene,
      { id: cp.id, model: "public/models/cargo_crane.glb", role: "crane", x: cp.craneX, y: cp.y, z: cp.craneZ, rotY: cp.yaw + Math.PI * 0.5 },
      staticRaw,
    );
    if (rig.turret?.parent) group.add(rig.turret.parent);
    cranes.push(rig);
  }

  // Waterfall cascade over the slick ledge
  const wfGltf = await loader.loadGltf("public/models/waterfall_foam.glb");
  const wf = wfGltf.scene.clone(true);
  wf.position.set(layout.waterfallPoint.x, layout.waterfallPoint.y - 0.8, layout.waterfallPoint.z);
  wf.scale.setScalar(1.35);
  group.add(wf);

  group.add(batchStaticWorld(staticRaw, "mountain_static_props"));
  const cloudGroup = buildCloudSea(layout.cloudSeaY);
  group.add(cloudGroup);

  return { group, layout, trimeshes, cranes, checkpointBays, cloudGroup, waterfallRig: { mesh: wf, baseY: wf.position.y } };
}
