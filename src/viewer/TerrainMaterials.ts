import * as THREE from "three";
import { CHECKPOST_LIST } from "../game/CheckpostSpecs.ts";
import type { ValleyLayout } from "../map/ValleyTypes.ts";

/** Builds a procedural tangent-space normal map from a height callback (used for rock, mud & timber planks). */
export function buildProceduralNormalMap(size: number, heightAt: (u: number, v: number) => number, strength = 2.2): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const step = 1 / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x * step; const v = y * step;
      const dx = (heightAt(u + step, v) - heightAt(u - step, v)) * strength;
      const dy = (heightAt(u, v + step) - heightAt(u, v - step)) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/** Builds a single-draw-call InstancedMesh of soft contact/crevice AO darkening quads beneath structures & piers. */
export function buildGroundedAoDecals(
  layout: ValleyLayout,
  groundY: (x: number, z: number) => number,
): { mesh: THREE.InstancedMesh; dispose(): void } {
  const spots: Array<{ x: number; y: number; z: number; sx: number; sz: number }> = [];
  for (const s of layout.structures) {
    if (s.role === "ferry" || s.role === "steel_bridge") continue;
    const rad = s.role === "checkpost_mill" ? 7.8 : s.role === "checkpost_pine" ? 7.4 : s.role === "checkpost_river" || s.role === "checkpost_summit" ? 6.0 : s.role === "watchtower" ? 5.6 : s.role === "crane" ? 3.4 : 2.6;
    spots.push({ x: s.x, y: groundY(s.x, s.z) + 0.045, z: s.z, sx: rad, sz: rad });
  }
  for (const cp of CHECKPOST_LIST) {
    spots.push({ x: cp.palletX, y: groundY(cp.palletX, cp.palletZ) + 0.04, z: cp.palletZ, sx: 2.8, sz: 2.8 });
  }
  for (const hz of layout.hazards) {
    if (hz.role === "bridge" || hz.role === "log_beam") {
      spots.push({ x: hz.x, y: groundY(hz.x, hz.z) + 0.04, z: hz.z, sx: 5.4, sz: 6.2 });
    }
  }

  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const ctx = cv.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, "rgba(10, 12, 10, 0.42)");
  grad.addColorStop(0.55, "rgba(10, 12, 10, 0.20)");
  grad.addColorStop(1, "rgba(10, 12, 10, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);

  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
  mesh.name = "grounded_contact_ao";
  mesh.renderOrder = 3;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  for (let i = 0; i < spots.length; i++) {
    const sp = spots[i];
    p.set(sp.x, sp.y, sp.z); sc.set(sp.sx, 1, sp.sz);
    mesh.setMatrixAt(i, m.compose(p, q, sc));
  }
  mesh.instanceMatrix.needsUpdate = true;

  return {
    mesh,
    dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); tex.dispose(); },
  };
}
