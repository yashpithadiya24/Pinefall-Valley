import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { NodeIO } from "@gltf-transform/core";

export const LOCKED_COMMIT = "436f02e";
const MODELS_DIR = "public/models";
const TOL = 0.05;

/** Locked 436f02e Hero asset dimensions [W, H, L] (meters), max Y_min, and required named nodes. */
export const HERO_SPECS = {
  "trail_pickup.glb": { size: [1.85, 1.749, 4.2], nodes: ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"] },
  "mud_buggy.glb": { size: [1.95, 1.749, 3.787], nodes: ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"] },
  "timber_truck.glb": { size: [2.25, 2.549, 6.43], nodes: ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr", "wheel_rl2", "wheel_rr2"] },
  "bridge_segment.glb": {
    size: [4.4, 1.4, 6.0],
    nodes: ["plank_01", "plank_02", "plank_03", "plank_04", "plank_05", "plank_06", "plank_07", "plank_08", "plank_09", "plank_10"],
  },
  "basecamp_dock.glb": { size: [10.88, 1.88, 6.0], nodes: [] },
  "ranger_outpost.glb": { size: [6.22, 4.0, 4.712], nodes: [] },
  "cargo_crane.glb": { size: [2.2, 5.107, 3.362], nodes: ["crane_base", "crane_turret", "crane_boom", "crane_hook"] },
  "river_barge.glb": { size: [4.201, 2.8, 9.284], nodes: ["ramp_front"] },
  "supply_crate.glb": { size: [0.9, 0.9, 0.9], nodes: [] },
  "timber_bundle.glb": { size: [1.15, 0.866, 2.848], nodes: [] },
  "camp_gear_pack.glb": { size: [0.922, 0.664, 0.72], nodes: [] },
  "fork_signpost.glb": { size: [1.562, 2.4, 0.676], nodes: [] },
  "waterfall_foam.glb": { size: [4.5, 6.0, 2.58], nodes: ["water_sheet", "foam_base"] },
  "mud_rut_patch.glb": { size: [4.4, 0.22, 6.0], nodes: ["puddle_surface"] },
  "roadblock_sawhorse.glb": { size: [1.602, 0.95, 0.68], nodes: [] },
  "landslide_boulder_a.glb": { size: [1.681, 1.364, 1.409], nodes: [] },
  "landslide_boulder_b.glb": { size: [1.26, 0.842, 0.987], nodes: [] },
  "grizzly_bear.glb": { size: [0.88, 1.235, 2.14], nodes: ["head"] },
  "valley_stag.glb": { size: [0.745, 1.651, 1.746], nodes: ["head_antlers"] },
  // Fun Pass 2A new set-pieces & truck accessories (all grounded flush at Y_min = 0)
  "firewatch_tower.glb": { size: [4.6, 11.5, 4.62], nodes: ["cabin_windows", "radio_mast", "mast_beacon"] },
  "log_beam_bridge.glb": { size: [3.4, 0.893, 10.0], nodes: ["main_logs", "cross_sleepers", "iron_bands"] },
  "ramp_jump_bridge.glb": { size: [4.6, 1.887, 6.88], nodes: ["trestle_frame", "hazard_amber", "hazard_black"] },
  "steel_bridge.glb": { size: [4.869, 3.2, 12.0], nodes: ["steel_truss", "bearing_shoes", "deck_a", "deck_b"] },
  "breakable_barricade.glb": { size: [4.201, 1.4, 0.5], nodes: ["post_left", "post_mid", "post_right", "plank_upper_red", "plank_lower_white"] },
  "roof_lightbar.glb": { size: [1.2, 0.22, 0.218], nodes: ["chrome_body", "lamp_lenses"] },
  "snorkel_exhaust.glb": { size: [0.18, 1.15, 0.335], nodes: ["snorkel_body", "hardware"] },
  "heavy_bullbar.glb": { size: [1.534, 0.651, 0.472], nodes: ["brush_guard", "tow_shackles"] },
};

const PASS2A_NEW_GLBS = new Set([
  "firewatch_tower.glb", "log_beam_bridge.glb", "ramp_jump_bridge.glb", "steel_bridge.glb",
  "breakable_barricade.glb", "roof_lightbar.glb", "snorkel_exhaust.glb", "heavy_bullbar.glb",
]);

function inspectBoundsAndFinite(doc) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let badVerts = 0, vertCount = 0;

  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      if (!pos) continue;
      for (let i = 0; i < pos.getCount(); i++) {
        const v = pos.getElement(i, [0, 0, 0]);
        vertCount++;
        const wx = m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12];
        const wy = m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13];
        const wz = m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14];
        if (!Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(wz)) { badVerts++; continue; }
        if (wx < minX) minX = wx; if (wy < minY) minY = wy; if (wz < minZ) minZ = wz;
        if (wx > maxX) maxX = wx; if (wy > maxY) maxY = wy; if (wz > maxZ) maxZ = wz;
      }
    }
  }
  return { badVerts, vertCount, minY, size: [maxX - minX, maxY - minY, maxZ - minZ] };
}

export async function verifyAllPhase1Assets() {
  const io = new NodeIO();
  const absDir = path.resolve(MODELS_DIR);
  const files = fs.readdirSync(absDir).filter((f) => f.endsWith(".glb")).sort();
  const errors = [];
  let totalVerts = 0;

  for (const file of files) {
    const doc = await io.read(path.join(absDir, file));
    const stats = inspectBoundsAndFinite(doc);
    totalVerts += stats.vertCount;
    if (stats.badVerts > 0) errors.push(`${file}: ${stats.badVerts} NaN/Infinity vertices`);
    if (stats.vertCount === 0) errors.push(`${file}: zero vertices`);

    const spec = HERO_SPECS[file];
    if (spec) {
      if (stats.minY > 0.02 || stats.minY < -0.02) errors.push(`${file}: minY=${stats.minY.toFixed(4)} outside [-0.02, 0.02]`);
      const labels = ["W(X)", "H(Y)", "L(Z)"];
      for (let i = 0; i < 3; i++) {
        if (Math.abs(stats.size[i] - spec.size[i]) > TOL) errors.push(`${file}: ${labels[i]}=${stats.size[i].toFixed(3)} != locked ${spec.size[i]} (±${TOL})`);
      }
      const nodeNames = new Set(doc.getRoot().listNodes().map((n) => n.getName()).filter(Boolean));
      for (const req of spec.nodes) {
        if (!nodeNames.has(req)) errors.push(`${file}: missing required node "${req}"`);
      }
    }
  }

  // Strictly block any modification/deletion/rename of the 27 original Hero GLBs vs LOCKED_COMMIT.
  const modOut = execFileSync("git", ["diff", "--diff-filter=MDRCT", "--name-only", LOCKED_COMMIT, "--", MODELS_DIR], { encoding: "utf8" }).trim();
  const modifiedGlbs = modOut ? modOut.split(/\r?\n/).filter(Boolean) : [];
  const unexpectedMod = modifiedGlbs.filter((p) => p !== `${MODELS_DIR}/pinefall_valley_terrain.glb`);
  if (unexpectedMod.length > 0) {
    errors.push(`Read-only Hero GLB lock violated (modified vs ${LOCKED_COMMIT}): ${unexpectedMod.join(", ")}`);
  }

  const addOut = execFileSync("git", ["diff", "--diff-filter=A", "--name-only", LOCKED_COMMIT, "--", MODELS_DIR], { encoding: "utf8" }).trim();
  const addedGlbs = addOut ? addOut.split(/\r?\n/).filter(Boolean) : [];
  const unexpectedAdd = addedGlbs.filter((p) => !PASS2A_NEW_GLBS.has(path.basename(p)));
  if (unexpectedAdd.length > 0) {
    errors.push(`Unexpected added GLBs vs ${LOCKED_COMMIT}: ${unexpectedAdd.join(", ")}`);
  }
  if (files.length !== 36) {
    errors.push(`Expected 36 GLBs (27 locked + 8 new + 1 terrain), found ${files.length}`);
  }
  return { checkedFiles: files.length, totalVerts, changedGlbs: [...modifiedGlbs, ...addedGlbs], errors };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const res = await verifyAllPhase1Assets();
  console.log(`Checked ${res.checkedFiles} GLBs (${res.totalVerts.toLocaleString()} verts)`);
  console.log(`Changed vs ${LOCKED_COMMIT}: ${res.changedGlbs.length ? res.changedGlbs.join(", ") : "(none)"}`);
  if (res.errors.length > 0) {
    for (const e of res.errors) console.error(`FAIL: ${e}`);
    process.exit(1);
  }
  console.log("PASS: All 27 locked + 8 new Hero GLBs finite, grounded, sized, and byte-locked.");
}
