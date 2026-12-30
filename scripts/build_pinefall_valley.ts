import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { buildHeightfield, buildRiverPolylines } from "./map/valley_heightfield.ts";
import { writeValleyGlb } from "./map/valley_glb_writer.ts";
import { buildValleyLayout } from "./map/valley_layout_builder.ts";
import { buildRoutes } from "./map/valley_routes.ts";
import { renderTopDownAuditPng } from "./map/valley_topdown_png.ts";

async function main() {
  const rawGlb = "/tmp/pinefall_valley_terrain.raw.glb";
  const outGlb = path.resolve("public/models/pinefall_valley_terrain.glb");
  const outJson = path.resolve("public/data/pinefall_valley_layout.json");
  const outPng = path.resolve("assets/previews/pinefall_valley_map_topdown.png");

  fs.mkdirSync(path.dirname(outGlb), { recursive: true });
  fs.mkdirSync(path.dirname(outJson), { recursive: true });
  fs.mkdirSync(path.dirname(outPng), { recursive: true });

  const routes = buildRoutes();
  const river = buildRiverPolylines();
  const hf = buildHeightfield(routes, river);
  const layout = buildValleyLayout(hf, routes, river);

  const stats = await writeValleyGlb(rawGlb, hf, routes, river);
  execFileSync(
    "npx",
    [
      "gltf-transform",
      "optimize",
      rawGlb,
      outGlb,
      "--compress",
      "false",
      "--join",
      "false",
      "--palette",
      "false",
      "--flatten",
      "false",
      "--instance",
      "false",
      "--simplify",
      "false",
    ],
    { stdio: "inherit" },
  );
  fs.rmSync(rawGlb, { force: true });

  fs.writeFileSync(outJson, JSON.stringify(layout));
  renderTopDownAuditPng(outPng, layout, 1024);
  const outDocsPng = path.resolve("docs/previews/map_overview_2b.png");
  fs.mkdirSync(path.dirname(outDocsPng), { recursive: true });
  fs.copyFileSync(outPng, outDocsPng);

  const glbBytes = fs.statSync(outGlb).size;
  const jsonBytes = fs.statSync(outJson).size;
  console.log(`\nPinefall Valley generated:`);
  console.log(`  terrain GLB : ${(glbBytes / 1024).toFixed(2)} KiB / ${(glbBytes / 1000).toFixed(2)} KB (${stats.tris} tris, ${stats.verts} verts)`);
  console.log(`  layout JSON : ${(jsonBytes / 1024).toFixed(2)} KiB / ${(jsonBytes / 1000).toFixed(2)} KB`);
  console.log(`  topdown PNG : ${outPng}`);
  for (const r of routes) {
    console.log(`  route ${r.id.padEnd(11)} ${r.lengthM.toFixed(1).padStart(6)} m  maxGrade=${r.maxGradeDeg.toFixed(2)} deg`);
  }
  console.log(
    `  instances   : pine_a=${layout.instances.pine_tree_a.length} pine_b=${layout.instances.pine_tree_b.length} rocks=${layout.instances.cliff_rock.length} fences=${layout.instances.fence_post_rail.length}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
