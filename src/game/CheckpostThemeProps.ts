import * as THREE from "three";
import { CHECKPOST_SPECS } from "./CheckpostSpecs.ts";
import { batchStaticWorld } from "../viewer/InstancedPropBuilder.ts";
import { enhanceModelMaterials } from "../viewer/MaterialEnhancer.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";

export interface CheckpostThemeRig {
  group: THREE.Group;
  update(dt: number): void;
  dispose(): void;
}

function makeHelipadTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = "rgba(46, 52, 58, 0.88)";
  ctx.beginPath(); ctx.arc(128, 128, 122, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#f5b82e";
  ctx.lineWidth = 14;
  ctx.beginPath(); ctx.arc(128, 128, 102, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 16;
  ctx.lineCap = "square";
  ctx.beginPath();
  ctx.moveTo(88, 72); ctx.lineTo(88, 184);
  ctx.moveTo(168, 72); ctx.lineTo(168, 184);
  ctx.moveTo(88, 128); ctx.lineTo(168, 128);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addPropClone(
  loader: ValleySceneLoader,
  path: string,
  parent: THREE.Group,
  x: number, y: number, z: number,
  rotY: number, scale = 1.0,
): void {
  const g = loader.cache.get(path.replace(/^public/, ""));
  if (!g) return;
  const inst = g.scene.clone(true);
  inst.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
      o.material = o.material.clone();
      o.castShadow = true; o.receiveShadow = true;
    }
  });
  enhanceModelMaterials(inst);
  inst.position.set(x, y, z); inst.rotation.set(0, rotY, 0);
  if (scale !== 1) inst.scale.setScalar(scale);
  parent.add(inst);
}

/** Builds unique visual dressing for every one of the 6 themed checkposts. */
export function buildCheckpostThemeProps(
  loader: ValleySceneLoader,
  groundY: (x: number, z: number) => number,
): CheckpostThemeRig {
  const group = new THREE.Group();
  group.name = "checkpost_theme_props";
  const staticRaw = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5332, roughness: 0.86, metalness: 0.0 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4f3520, roughness: 0.88, metalness: 0.0 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.45, metalness: 0.72 });
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffa834, emissiveIntensity: 1.6, roughness: 0.2 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xe85a1c, roughness: 0.45, metalness: 0.15 });
  const sockOrange = new THREE.MeshStandardMaterial({ color: 0xf4511e, roughness: 0.75, side: THREE.DoubleSide });
  const sockWhite = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.78, side: THREE.DoubleSide });

  // 1. BASECAMP: Dispatch gate arch + glowing lanterns straddling BAY 01 north exit
  const archZ = 166.2;
  const archY = groundY(0, archZ);
  for (const sx of [-3.3, 3.3]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.38, 4.9, 0.38), darkWoodMat);
    post.position.set(sx, archY + 2.45, archZ); post.castShadow = true; staticRaw.add(post);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), lanternMat);
    lantern.position.set(sx * 0.85, archY + 4.15, archZ); staticRaw.add(lantern);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.44, 0.48), woodMat);
  beam.position.set(0, archY + 4.82, archZ); beam.castShadow = true; staticRaw.add(beam);
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.56, 0.14), darkWoodMat);
  signBoard.position.set(0, archY + 4.82, archZ - 0.28); staticRaw.add(signBoard);

  // 2. RIVER STN: Waterfront mooring bollards + crate stacks beside booth
  const rs = CHECKPOST_SPECS.river_station;
  for (let i = 0; i < 4; i++) {
    const bx = rs.bayX - 4.2 + i * 2.8;
    const bz = 39.2;
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.72, 10), ironMat);
    bollard.position.set(bx, groundY(bx, bz) + 0.36, bz); bollard.castShadow = true; staticRaw.add(bollard);
  }
  addPropClone(loader, "public/models/supply_crate.glb", staticRaw, 22.8, groundY(22.8, 37.2), 37.2, 0.25, 0.92);
  addPropClone(loader, "public/models/supply_crate.glb", staticRaw, 29.5, groundY(29.5, 37.4), 37.4, -0.4, 0.92);

  // 3. PINE RIDGE: Ranger checkpoint low fencing + stacked firewood
  const pr = CHECKPOST_SPECS.pine_ridge;
  for (const dz of [-4.2, 0, 4.2]) {
    const fz = pr.bayZ + dz;
    const fx = -130.0;
    const fy = groundY(fx, fz);
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 0.14), darkWoodMat);
    p.position.set(fx, fy + 0.45, fz); p.castShadow = true; staticRaw.add(p);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 8.6), woodMat);
  rail.position.set(-130.0, groundY(-130.0, pr.bayZ) + 0.72, pr.bayZ); staticRaw.add(rail);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.05, 8), woodMat);
      log.rotation.x = Math.PI * 0.5;
      log.position.set(-132.2 + col * 0.24, groundY(-132.0, -37.8) + 0.11 + row * 0.2, -37.8);
      staticRaw.add(log);
    }
  }

  // 4. TIMBER MILL: Extra stacked logging yard piles flanking sawmill shed
  const tm = CHECKPOST_SPECS.timber_mill;
  addPropClone(loader, "public/models/timber_bundle.glb", staticRaw, tm.bayX + 5.2, groundY(tm.bayX + 5.2, 31.8), 31.8, 0.1, 1.0);
  addPropClone(loader, "public/models/timber_bundle.glb", staticRaw, tm.bayX + 7.6, groundY(tm.bayX + 7.6, 45.2), 45.2, -0.35, 1.0);

  // 5. SUMMIT CAMP: Animated alpine wind-sock pole + weather supply barrels
  const sc = CHECKPOST_SPECS.summit_camp;
  const sockX = sc.bayX - 6.8; const sockZ = sc.bayZ - 3.6;
  const sockY = groundY(sockX, sockZ);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 4.4, 8), ironMat);
  pole.position.set(sockX, sockY + 2.2, sockZ); pole.castShadow = true; staticRaw.add(pole);
  const windSockPivot = new THREE.Group();
  windSockPivot.position.set(sockX, sockY + 4.25, sockZ);
  for (let i = 0; i < 4; i++) {
    const r0 = 0.26 - i * 0.035; const r1 = 0.225 - i * 0.035;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 0.42, 10, 1, true), i % 2 === 0 ? sockOrange : sockWhite);
    seg.rotation.z = -Math.PI * 0.5;
    seg.position.x = 0.22 + i * 0.42;
    windSockPivot.add(seg);
  }
  group.add(windSockPivot);
  for (const [bx, bz] of [[sc.bayX + 5.6, sc.bayZ - 4.4], [sc.bayX + 6.3, sc.bayZ - 4.1]]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.86, 12), barrelMat);
    b.position.set(bx, groundY(bx, bz) + 0.43, bz); b.castShadow = true; staticRaw.add(b);
  }

  // 6. FIREWATCH PEAK: Painted highland helipad ring + radio crates near tower
  const heli = CHECKPOST_SPECS.firewatch_peak.helipad!;
  const heliTex = makeHelipadTexture();
  const heliMat = new THREE.MeshStandardMaterial({
    map: heliTex, transparent: true, roughness: 0.9, metalness: 0.0, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  const heliMesh = new THREE.Mesh(new THREE.PlaneGeometry(heli.radius * 2, heli.radius * 2), heliMat);
  heliMesh.rotation.x = -Math.PI * 0.5;
  heliMesh.position.set(heli.x, groundY(heli.x, heli.z) + 0.09, heli.z);
  heliMesh.receiveShadow = true;
  group.add(heliMesh);
  addPropClone(loader, "public/models/supply_crate.glb", staticRaw, -20.5, groundY(-20.5, -184.2), -184.2, 0.5, 0.95);
  addPropClone(loader, "public/models/camp_gear_pack.glb", staticRaw, -19.2, groundY(-19.2, -184.6), -184.6, -0.35, 1.0);

  group.add(batchStaticWorld(staticRaw, "checkpost_theme_static"));
  let time = 0;

  return {
    group,
    update(dt: number): void {
      time += dt;
      windSockPivot.rotation.y = 0.5 + Math.sin(time * 1.4) * 0.35;
      windSockPivot.rotation.z = -0.06 + Math.sin(time * 5.2) * 0.08;
    },
    dispose(): void {
      group.removeFromParent();
      heliTex.dispose(); heliMat.dispose();
      woodMat.dispose(); darkWoodMat.dispose(); ironMat.dispose();
      lanternMat.dispose(); barrelMat.dispose(); sockOrange.dispose(); sockWhite.dispose();
    },
  };
}
