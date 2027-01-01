// Builds public/assets/models/mountain/mountain_pass_world.glb,
// public/data/mountain_pass_layout.json, and docs/previews/mountain/mountain_map_overview.png.

import fs from "node:fs";
import path from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { buildMountainMeshes } from "./mountain/mountain_geometry.mjs";
import { renderMountainOverviewPng } from "./mountain/mountain_overview_png.mjs";
import {
  CLOUD_SEA_Y,
  computeRoadWidths,
  generateMountainSpline,
  locateFeatureIndices,
} from "./mountain/mountain_spline.mjs";

const OUT_GLB = "public/assets/models/mountain/mountain_pass_world.glb";
const OUT_JSON = "public/data/mountain_pass_layout.json";
const OUT_PNG = "docs/previews/mountain/mountain_map_overview.png";

function makeMeshNode(doc, buf, name, data, roughness = 0.92, metalness = 0.0) {
  const mat = doc.createMaterial(name + "_mat")
    .setRoughnessFactor(roughness)
    .setMetallicFactor(metalness)
    .setDoubleSided(true);
  const pos = doc.createAccessor(name + "_pos").setArray(data.positions).setType("VEC3").setBuffer(buf);
  const nrm = doc.createAccessor(name + "_nrm").setArray(data.normals).setType("VEC3").setBuffer(buf);
  const col = doc.createAccessor(name + "_col").setArray(data.colors).setType("VEC3").setBuffer(buf);
  const uv = doc.createAccessor(name + "_uv").setArray(data.uvs).setType("VEC2").setBuffer(buf);
  const idx = doc.createAccessor(name + "_idx").setArray(data.indices).setType("SCALAR").setBuffer(buf);
  const prim = doc.createPrimitive()
    .setAttribute("POSITION", pos)
    .setAttribute("NORMAL", nrm)
    .setAttribute("COLOR_0", col)
    .setAttribute("TEXCOORD_0", uv)
    .setIndices(idx)
    .setMaterial(mat);
  const mesh = doc.createMesh(name).addPrimitive(prim);
  return doc.createNode(name).setMesh(mesh);
}

function yawFromTangent(tx, tz) {
  return Math.atan2(tx, tz);
}

async function main() {
  const { samples, totalLengthM } = generateMountainSpline(2.0);
  const features = locateFeatureIndices(samples);
  const widths = computeRoadWidths(samples, features);
  const { meshes, grid } = buildMountainMeshes(samples, widths);

  fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });

  const doc = new Document();
  const buf = doc.createBuffer("mountain_pass");
  const scene = doc.createScene("mountain_pass_world");
  for (const [name, data] of Object.entries(meshes)) {
    if (!data) continue;
    scene.addChild(makeMeshNode(doc, buf, name, data, name === "road_surface" ? 0.94 : 0.96, 0.0));
  }
  const io = new NodeIO();
  await io.write(OUT_GLB, doc);

  const checkpoints = features.checkpoints.map((cp) => {
    const p = samples[cp.idx];
    const yaw = yawFromTangent(p.tx, p.tz);
    // Beside-bay crane sits on the inner mountain side (+left), pallet adjacent along road.
    const bayX = p.x;
    const bayZ = p.z;
    const craneX = p.x + p.lx * p.innerSign * 3.9;
    const craneZ = p.z + p.lz * p.innerSign * 3.9;
    const palletX = craneX + p.tx * 3.2;
    const palletZ = craneZ + p.tz * 3.2;
    return {
      id: cp.id,
      label: cp.label,
      bayLabel: cp.bayLabel,
      multiplier: cp.multiplier,
      s: Number(p.s.toFixed(1)),
      x: Number(bayX.toFixed(2)),
      y: Number(p.y.toFixed(2)),
      z: Number(bayZ.toFixed(2)),
      yaw: Number(yaw.toFixed(4)),
      craneX: Number(craneX.toFixed(2)),
      craneZ: Number(craneZ.toFixed(2)),
      palletX: Number(palletX.toFixed(2)),
      palletZ: Number(palletZ.toFixed(2)),
    };
  });

  const passingBays = features.passingBays.map((b) => ({
    id: b.id,
    s: Number(b.s.toFixed(1)),
    x: Number(b.x.toFixed(2)),
    y: Number(b.y.toFixed(2)),
    z: Number(b.z.toFixed(2)),
    yaw: Number(yawFromTangent(b.tx, b.tz).toFixed(4)),
    signX: Number((b.x + b.lx * 5.2).toFixed(2)),
    signZ: Number((b.z + b.lz * 5.2).toFixed(2)),
    innerOffsetX: Number(b.lx.toFixed(4)),
    innerOffsetZ: Number(b.lz.toFixed(4)),
  }));

  const hairpins = (features.hairpins ?? []).map((hi, idx) => {
    const p = samples[hi];
    const ox = -p.lx * p.innerSign;
    const oz = -p.lz * p.innerSign;
    return {
      id: `hairpin_${idx + 1}`,
      s: Number(p.s.toFixed(1)),
      x: Number((p.x + ox * 4.4).toFixed(2)),
      y: Number(p.y.toFixed(2)),
      z: Number((p.z + oz * 4.4).toFixed(2)),
      rotY: Number(yawFromTangent(p.tx, p.tz).toFixed(4)),
      turnRight: p.innerSign > 0,
    };
  });

  const archProps = [];
  const ov = samples[features.overhangIdx];
  archProps.push({
    id: "cliff_overhang_1",
    model: "public/assets/models/mountain/cliff_overhang_arch.glb",
    role: "overhang",
    s: Number(ov.s.toFixed(1)),
    x: Number(ov.x.toFixed(2)),
    y: Number((ov.y - 0.1).toFixed(2)),
    z: Number(ov.z.toFixed(2)),
    rotY: Number(yawFromTangent(ov.tx, ov.tz).toFixed(4)),
  });
  features.tunnelIdxs.forEach((ti, k) => {
    const p = samples[ti];
    archProps.push({
      id: `rock_gallery_${k + 1}`,
      model: "public/assets/models/mountain/rock_gallery_tunnel.glb",
      role: "tunnel",
      s: Number(p.s.toFixed(1)),
      x: Number(p.x.toFixed(2)),
      y: Number((p.y - 0.1).toFixed(2)),
      z: Number(p.z.toFixed(2)),
      rotY: Number(yawFromTangent(p.tx, p.tz).toFixed(4)),
    });
  });

  const wf = samples[features.waterfallIdx];
  const layout = {
    version: 2,
    worldModel: OUT_GLB,
    totalLengthM: Number(totalLengthM.toFixed(1)),
    elevationGainM: 220,
    cloudSeaY: CLOUD_SEA_Y,
    surfaceGrid: {
      minX: grid.minX,
      maxX: grid.maxX,
      minZ: grid.minZ,
      maxZ: grid.maxZ,
      nx: grid.nx,
      nz: grid.nz,
      dx: Number(grid.dx.toFixed(4)),
      dz: Number(grid.dz.toFixed(4)),
      heights: Array.from(grid.heights, (v) => Number(v.toFixed(2))),
    },
    assetManifest: [
      "public/assets/models/mountain/kei_climber.glb",
      "public/assets/models/mountain/mountain_jeep.glb",
      "public/assets/models/mountain/alpine_lorry.glb",
      "public/assets/models/mountain/npc_mountain_bus.glb",
      "public/assets/models/mountain/npc_cargo_van.glb",
      "public/assets/models/mountain/cliff_overhang_arch.glb",
      "public/assets/models/mountain/rock_gallery_tunnel.glb",
      "public/assets/models/mountain/passing_bay_sign.glb",
    ],
    checkpoints,
    passingBays,
    hairpins,
    archProps,
    waterfallPoint: { s: Number(wf.s.toFixed(1)), x: Number(wf.x.toFixed(2)), y: Number(wf.y.toFixed(2)), z: Number(wf.z.toFixed(2)) },
    rockfallZones: features.rockfalls.map((ri, idx) => {
      const p = samples[ri];
      return { id: `rockfall_${idx + 1}`, s: Number(p.s.toFixed(1)), x: Number(p.x.toFixed(2)), y: Number(p.y.toFixed(2)), z: Number(p.z.toFixed(2)) };
    }),
    spline: samples.map((p, i) => ({
      s: Number(p.s.toFixed(1)),
      x: Number(p.x.toFixed(2)),
      y: Number(p.y.toFixed(2)),
      z: Number(p.z.toFixed(2)),
      tx: Number(p.tx.toFixed(4)),
      tz: Number(p.tz.toFixed(4)),
      lx: Number(p.lx.toFixed(4)),
      lz: Number(p.lz.toFixed(4)),
      innerSign: p.innerSign,
      inW: Number(widths.innerW[i].toFixed(2)),
      outW: Number(widths.outerW[i].toFixed(2)),
      grade: Number(p.gradeDeg.toFixed(1)),
      hairpin: p.isHairpin ? 1 : 0,
      edge: widths.isEdgeCrumble[i],
      slick: widths.isWetSlick[i],
      bay: widths.isPassingBay[i],
    })),
  };

  fs.writeFileSync(OUT_JSON, JSON.stringify(layout));
  renderMountainOverviewPng(OUT_PNG, samples, features);

  const maxGrade = Math.max(...samples.map((s) => Math.abs(s.gradeDeg)));
  const glbBytes = fs.statSync(OUT_GLB).size;
  const roadTris = meshes.road_surface.indices.length / 3;
  console.log(`Mountain Pass Built: len=${totalLengthM.toFixed(1)}m, gain=+220m, maxGrade=${maxGrade.toFixed(1)}deg`);
  console.log(`Checkpoints=${checkpoints.length}, PassingBays=${passingBays.length}, ArchProps=${archProps.length}, RoadTris=${roadTris}`);
  console.log(`GLB=${(glbBytes / 1024).toFixed(1)}KB, JSON=${(fs.statSync(OUT_JSON).size / 1024).toFixed(1)}KB, PNG=${OUT_PNG}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
