import * as THREE from "three";
import type { MountainLayout } from "./MountainTypes.ts";

function makeChevronTexture(turnRight: boolean): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 128;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#f5b81e";
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = "#181a1d";
  ctx.lineWidth = 22;
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";
  const dir = turnRight ? 1 : -1;
  for (const cx of [52, 128, 204]) {
    ctx.beginPath();
    ctx.moveTo(cx - dir * 24, 24);
    ctx.lineTo(cx + dir * 20, 64);
    ctx.lineTo(cx - dir * 24, 104);
    ctx.stroke();
  }
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 118);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Adds red/white stone edge markers (with intentional gaps), hairpin chevron signs & prayer flags. */
export function buildRoadsideDangerProps(
  layout: MountainLayout,
  group: THREE.Group,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
  texs: THREE.Texture[],
): THREE.Mesh[] {
  const dummy = new THREE.Object3D();
  const flagMeshes: THREE.Mesh[] = [];

  // 1. Red/white painted stone cliff-edge markers along the outer drop (2 draw calls)
  const postGeo = new THREE.BoxGeometry(0.24, 0.72, 0.24);
  const capGeo = new THREE.BoxGeometry(0.26, 0.24, 0.26);
  const wMat = new THREE.MeshStandardMaterial({ color: 0xf0eee8, roughness: 0.92 });
  const rMat = new THREE.MeshStandardMaterial({ color: 0xd9382a, roughness: 0.88 });
  const markerMats: THREE.Matrix4[] = [];
  for (let i = 14; i < layout.spline.length - 12; i += 14) {
    const s = layout.spline[i];
    if (s.bay === 1 || (s.edge === 1 && i % 42 === 0)) continue; // intentional missing gaps!
    const side = -(s.innerSign ?? 1);
    const x = s.x + s.lx * side * (s.outW - 0.14);
    const z = s.z + s.lz * side * (s.outW - 0.14);
    dummy.position.set(x, s.y + 0.36, z);
    dummy.rotation.set(0, Math.atan2(s.tx, s.tz), 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    markerMats.push(dummy.matrix.clone());
  }
  const mBase = new THREE.InstancedMesh(postGeo, wMat, markerMats.length);
  const mCap = new THREE.InstancedMesh(capGeo, rMat, markerMats.length);
  markerMats.forEach((mx, k) => {
    mBase.setMatrixAt(k, mx);
    const c = mx.clone();
    c.elements[13] += 0.28;
    mCap.setMatrixAt(k, c);
  });
  mBase.instanceMatrix.needsUpdate = mCap.instanceMatrix.needsUpdate = true;
  group.add(mBase, mCap);
  geos.push(postGeo, capGeo);
  mats.push(wMat, rMat);

  // 2. Yellow/black Hairpin Chevron Signs (<<< / >>>) on outer apex of every 180° hairpin
  const chevL = makeChevronTexture(false);
  const chevR = makeChevronTexture(true);
  texs.push(chevL, chevR);
  const signGeo = new THREE.PlaneGeometry(2.8, 1.35);
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.07, 1.9, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.72 });
  const signMatL = new THREE.MeshBasicMaterial({ map: chevL, side: THREE.DoubleSide });
  const signMatR = new THREE.MeshBasicMaterial({ map: chevR, side: THREE.DoubleSide });
  geos.push(signGeo, poleGeo);
  mats.push(poleMat, signMatL, signMatR);
  for (const hp of layout.hairpins ?? []) {
    const sg = new THREE.Mesh(signGeo, hp.turnRight ? signMatR : signMatL);
    sg.position.set(hp.x, hp.y + 1.8, hp.z);
    sg.rotation.y = hp.rotY;
    const pl = new THREE.Mesh(poleGeo, poleMat);
    pl.position.set(hp.x, hp.y + 0.95, hp.z);
    group.add(sg, pl);
  }

  // 3. Fluttering Himalayan prayer-flag strings across Chai Point, Cloud Ridge & Sky Peak
  const flagCols = [0x2563eb, 0xf8fafc, 0xdc2626, 0x16a34a, 0xfacc15];
  const fGeo = new THREE.PlaneGeometry(0.38, 0.48);
  const fMats = flagCols.map((hex) => new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide }));
  geos.push(fGeo);
  mats.push(...fMats);
  for (const cp of layout.checkpoints) {
    if (cp.id !== "chai_point" && cp.id !== "cloud_ridge" && cp.id !== "sky_peak") continue;
    const px = Math.cos(cp.yaw);
    const pz = -Math.sin(cp.yaw);
    for (let k = -6; k <= 6; k++) {
      const t = k / 6;
      const fm = new THREE.Mesh(fGeo, fMats[(k + 6) % 5]);
      fm.position.set(cp.x + px * (k * 0.72), cp.y + 4.9 - (1 - t * t) * 0.65, cp.z + pz * (k * 0.72));
      fm.rotation.y = cp.yaw;
      group.add(fm);
      flagMeshes.push(fm);
    }
  }
  return flagMeshes;
}
