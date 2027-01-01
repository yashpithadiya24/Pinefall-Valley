import * as THREE from "three";
import { toPublicUrl } from "../viewer/CameraPresets.ts";
import { batchStaticWorld } from "../viewer/InstancedPropBuilder.ts";
import { buildLiveCrane, type CraneRig } from "../viewer/LivePropsBuilder.ts";
import { enhanceModelMaterials, getRoadTextures } from "../viewer/MaterialEnhancer.ts";
import { buildProceduralNormalMap } from "../viewer/TerrainMaterials.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import type { TrimeshPayload } from "./MountainPhysics.ts";
import { buildMountainScenery, type MountainSceneryRig } from "./MountainSceneryBuilder.ts";
import type { MountainCheckpoint, MountainLayout } from "./MountainTypes.ts";

export interface LoadedMountainWorld {
  group: THREE.Group;
  layout: MountainLayout;
  trimeshes: TrimeshPayload[];
  cranes: CraneRig[];
  checkpointBays: Map<string, { decalMat: THREE.MeshStandardMaterial; bollards: THREE.MeshStandardMaterial[] }>;
  scenery: MountainSceneryRig;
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
    verts[i * 3] = v.x; verts[i * 3 + 1] = v.y; verts[i * 3 + 2] = v.z;
  }
  const idx = geo.getIndex();
  const indices = idx ? new Uint32Array(idx.count) : new Uint32Array(pos.count);
  if (idx) for (let i = 0; i < idx.count; i++) indices[i] = idx.getX(i);
  else for (let i = 0; i < pos.count; i++) indices[i] = i;
  return { name, vertices: verts, indices, friction };
}

function makeBayMat(label: string): THREE.MeshStandardMaterial {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 512;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "rgba(30, 34, 42, 0.78)"; ctx.fillRect(0, 0, 256, 512);
  ctx.strokeStyle = "#f5b82e"; ctx.lineWidth = 22; ctx.strokeRect(11, 11, 234, 490);
  ctx.fillStyle = "#fffdf7"; ctx.font = "bold 40px system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(label, 128, 256);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex, transparent: true, opacity: 0.9, roughness: 0.92, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
}

function prepRepeat(tex: THREE.Texture, rx: number, ry: number, isColor: boolean): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry); tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export async function loadMountainWorld(
  loader: ValleySceneLoader,
  onProgress?: (msg: string) => void,
): Promise<LoadedMountainWorld> {
  onProgress?.("Loading Mountain Pass Layout…");
  const res = await fetch(toPublicUrl("public/data/mountain_pass_layout.json"));
  if (!res.ok) throw new Error(`Mountain layout fetch failed: ${res.status}`);
  const layout = (await res.json()) as MountainLayout;

  onProgress?.("Loading Craggy Cliffs, PBR Textures & Assets…");
  const texLoader = new THREE.TextureLoader();
  const extraPaths = [
    "public/models/cargo_crane.glb", "public/models/pine_tree_a.glb",
    "public/models/pine_tree_b.glb", "public/models/cliff_rock.glb",
    "public/models/bush_cluster.glb", "public/models/waterfall_foam.glb",
    "public/models/roof_lightbar.glb", "public/models/snorkel_exhaust.glb", "public/models/heavy_bullbar.glb",
  ];
  const [worldGltf, graniteTex, floorTex] = await Promise.all([
    loader.loadGltf(layout.worldModel),
    texLoader.loadAsync("/textures/pbr/alpine_granite_albedo.png"),
    texLoader.loadAsync("/textures/pbr/forest_floor_albedo.png"),
    ...layout.assetManifest.map((p) => loader.loadGltf(p)),
    ...extraPaths.map((p) => loader.loadGltf(p)),
  ]);

  const roadTex = getRoadTextures();
  // Rotate road wheel-rut maps 90° so exact UVs (arcLength / 7.0, lateral / 5.0) align ruts along the climb!
  for (const rt of [roadTex.map, roadTex.bumpMap, roadTex.roughnessMap]) {
    rt.center.set(0.5, 0.5);
    rt.rotation = Math.PI * 0.5;
    rt.repeat.set(1, 1);
    rt.needsUpdate = true;
  }
  const rockMap = prepRepeat(graniteTex, 1.0, 1.0, true);
  const valleyMap = prepRepeat(floorTex, 22, 22, true);
  const rockNormal = prepRepeat(
    buildProceduralNormalMap(128, (u, v) => Math.sin(u * 25.13) * 0.42 + Math.cos(v * 31.4) * 0.36 + Math.sin((u + v) * 50.2) * 0.22, 2.2),
    1.0, 1.0, false,
  );

  const group = new THREE.Group();
  group.name = "mountain_pass_root";
  const trimeshes: TrimeshPayload[] = [];
  const worldClone = worldGltf.scene.clone(true);
  worldClone.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.name === "road_surface") {
      o.material = new THREE.MeshStandardMaterial({
        vertexColors: true, map: roadTex.map, bumpMap: roadTex.bumpMap, bumpScale: 0.14,
        roughnessMap: roadTex.roughnessMap, roughness: 0.96, metalness: 0.0,
        side: THREE.DoubleSide, envMapIntensity: 0.12,
      });
      o.receiveShadow = true; o.castShadow = false;
    } else if (o.name === "cliff_walls" || o.name === "retaining_walls" || o.name === "mountain_core") {
      o.material = new THREE.MeshStandardMaterial({
        vertexColors: true, map: rockMap, normalMap: rockNormal,
        normalScale: new THREE.Vector2(o.name === "mountain_core" ? 0.55 : 0.85, 0.85),
        roughness: 0.95, metalness: 0.0, flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.14,
      });
      o.receiveShadow = true; o.castShadow = o.name !== "mountain_core";
    } else {
      o.material = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.92, metalness: 0.0, flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.22,
      });
      o.receiveShadow = true; o.castShadow = true;
    }
    if (["road_surface", "cliff_walls", "retaining_walls", "snow_banks", "mountain_core"].includes(o.name)) {
      const tm = extractTrimesh(o, o.name, o.name === "road_surface" ? 0.95 : 0.72);
      if (tm) trimeshes.push(tm);
    }
  });
  group.add(worldClone);

  const staticRaw = new THREE.Group();
  for (const prop of layout.archProps) {
    const g = await loader.loadGltf(prop.model);
    const clone = g.scene.clone(true);
    enhanceModelMaterials(clone);
    clone.position.set(prop.x, prop.y, prop.z); clone.rotation.y = prop.rotY;
    staticRaw.add(clone);
    if (prop.role === "tunnel") {
      const lamp = new THREE.PointLight(0xffb454, 18, 20, 1.4);
      lamp.position.set(prop.x, prop.y + 3.8, prop.z);
      group.add(lamp);
    }
  }

  const signGltf = await loader.loadGltf("public/assets/models/mountain/passing_bay_sign.glb");
  for (const bay of layout.passingBays) {
    const sign = signGltf.scene.clone(true);
    enhanceModelMaterials(sign);
    sign.position.set(bay.signX, bay.y, bay.signZ); sign.rotation.y = bay.yaw;
    staticRaw.add(sign);
  }

  const cranes: CraneRig[] = [];
  const checkpointBays = new Map<string, { decalMat: THREE.MeshStandardMaterial; bollards: THREE.MeshStandardMaterial[] }>();
  const craneGltf = await loader.loadGltf("public/models/cargo_crane.glb");
  const bayGeo = new THREE.PlaneGeometry(4.2, 7.6); bayGeo.rotateX(-Math.PI * 0.5);
  const bolGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.66, 8);
  const bolMatBase = new THREE.MeshStandardMaterial({ color: 0x333942, roughness: 0.7 });

  for (const cp of layout.checkpoints as MountainCheckpoint[]) {
    const bayRoot = new THREE.Group();
    bayRoot.position.set(cp.x, cp.y, cp.z); bayRoot.rotation.y = cp.yaw;
    const decalMat = makeBayMat(cp.bayLabel);
    const decal = new THREE.Mesh(bayGeo, decalMat); decal.position.y = 0.08;
    bayRoot.add(decal);
    const bollards: THREE.MeshStandardMaterial[] = [];
    for (const sx of [-2.2, 2.2]) {
      for (const sz of [-3.9, 3.9]) {
        const post = new THREE.Mesh(bolGeo, bolMatBase); post.position.set(sx, 0.33, sz); bayRoot.add(post);
        const capMat = new THREE.MeshStandardMaterial({ color: 0xf5b82e, emissive: 0xf5b82e, emissiveIntensity: 0.7 });
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), capMat); cap.position.set(sx, 0.7, sz);
        bayRoot.add(cap); bollards.push(capMat);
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

  const wfGltf = await loader.loadGltf("public/models/waterfall_foam.glb");
  const wf = wfGltf.scene.clone(true);
  wf.position.set(layout.waterfallPoint.x, layout.waterfallPoint.y - 0.8, layout.waterfallPoint.z);
  wf.scale.setScalar(1.45);
  group.add(wf);
  group.add(batchStaticWorld(staticRaw, "mountain_static_props"));

  const scenery = await buildMountainScenery(layout, loader, valleyMap);
  group.add(scenery.group);

  return { group, layout, trimeshes, cranes, checkpointBays, scenery, waterfallRig: { mesh: wf, baseY: wf.position.y } };
}
