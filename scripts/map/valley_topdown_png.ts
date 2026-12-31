import fs from "node:fs";
import zlib from "node:zlib";
import type { ValleyLayout } from "../../src/map/ValleyTypes.ts";
import { sampleHeightfield } from "./valley_heightfield.ts";

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) { c ^= buf[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const t = Buffer.from(type, "ascii"), len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function writePng(path: string, w: number, h: number, rgba: Buffer): void {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) { raw[y * (1 + w * 4)] = 0; rgba.copy(raw, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  fs.writeFileSync(path, Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", zlib.deflateSync(raw, { level: 6 })), pngChunk("IEND", Buffer.alloc(0))]));
}

export function renderTopDownAuditPng(outPath: string, layout: ValleyLayout, size = 1024): void {
  const worldSize = layout.worldSizeM;
  const half = worldSize / 2;
  const img = Buffer.alloc(size * size * 4);
  const setPx = (px: number, py: number, r: number, g: number, b: number, a = 255) => {
    if (px < 0 || py < 0 || px >= size || py >= size) return;
    const i = (py * size + px) * 4, t = a / 255;
    img[i] = Math.round(img[i] * (1 - t) + r * t); img[i + 1] = Math.round(img[i + 1] * (1 - t) + g * t);
    img[i + 2] = Math.round(img[i + 2] * (1 - t) + b * t); img[i + 3] = 255;
  };
  const toPx = (wx: number, wz: number): [number, number] => [
    Math.round(((wx + half) / worldSize) * (size - 1)), Math.round(((wz + half) / worldSize) * (size - 1)),
  ];
  const drawDisc = (wx: number, wz: number, radPx: number, r: number, g: number, b: number, a = 255) => {
    const [cx, cy] = toPx(wx, wz), r2 = radPx * radPx, mr = Math.ceil(radPx);
    for (let dy = -mr; dy <= mr; dy++) for (let dx = -mr; dx <= mr; dx++) if (dx * dx + dy * dy <= r2) setPx(cx + dx, cy + dy, r, g, b, a);
  };
  const drawLine = (x0: number, y0: number, x1: number, y1: number, rad: number, r: number, g: number, b: number) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 0; i <= steps; i++) {
      const px = Math.round(x0 + ((x1 - x0) * i) / steps), py = Math.round(y0 + ((y1 - y0) * i) / steps);
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) if (dx * dx + dy * dy <= rad * rad) setPx(px + dx, py + dy, r, g, b);
    }
  };

  for (let py = 0; py < size; py++) {
    const wz = (py / (size - 1)) * worldSize - half;
    for (let px = 0; px < size; px++) {
      const wx = (px / (size - 1)) * worldSize - half;
      const h = sampleHeightfield(layout.heightfield, wx, wz);
      let r = 122, g = 152, b = 82;
      if (h > 35.5) { r = 238; g = 242; b = 248; }
      else if (h > 27) { r = 152; g = 148; b = 136; }
      else if (h > 17) { r = 104; g = 132; b = 78; }
      else if (h > 7) { r = 114; g = 144; b = 80; }
      const shade = Math.abs((h % 4) - 2.0) > 1.84 ? 0.88 : 1.0;
      setPx(px, py, Math.round(r * shade), Math.round(g * shade), Math.round(b * shade));
    }
  }
  for (const pts of [layout.river.upperPoints, layout.river.lowerPoints]) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = toPx(pts[i].x, pts[i].z), [x1, y1] = toPx(pts[i + 1].x, pts[i + 1].z);
      drawLine(x0, y0, x1, y1, 13, 42, 168, 192);
    }
  }
  drawDisc(layout.river.waterfallPoint.x, layout.river.waterfallPoint.z, 13, 224, 246, 255);

  for (const rt of layout.routes) {
    for (let i = 0; i < rt.samples.length - 1; i++) {
      const [x0, y0] = toPx(rt.samples[i].x, rt.samples[i].z), [x1, y1] = toPx(rt.samples[i + 1].x, rt.samples[i + 1].z);
      drawLine(x0, y0, x1, y1, rt.tier === "shortcut" ? 6 : 8, 44, 40, 36);
    }
  }
  for (const rt of layout.routes) {
    const [r, g, b] =
      rt.tier === "safe" ? [46, 178, 86] :
      rt.tier === "express" ? [56, 138, 224] :
      rt.tier === "shortcut" ? [232, 68, 118] : [232, 126, 34];
    for (let i = 0; i < rt.samples.length - 1; i++) {
      if ((rt.tier === "shortcut" || rt.tier === "express") && i % 2 === 1) continue;
      const [x0, y0] = toPx(rt.samples[i].x, rt.samples[i].z), [x1, y1] = toPx(rt.samples[i + 1].x, rt.samples[i + 1].z);
      drawLine(x0, y0, x1, y1, rt.tier === "shortcut" ? 4 : 6, r, g, b);
    }
  }
  for (const p of layout.instances.pine_tree_a) drawDisc(p.x, p.z, 3.6 * p.scale, 28, 82, 46, 235);
  for (const p of layout.instances.pine_tree_b) drawDisc(p.x, p.z, 3.0 * p.scale, 46, 108, 52, 235);
  for (const p of layout.instances.cliff_rock) drawDisc(p.x, p.z, 3.0 * p.scale, 132, 126, 114, 220);
  for (const p of layout.instances.fence_post_rail) drawDisc(p.x, p.z, 1.8, 110, 74, 42);

  for (const op of layout.outposts) {
    drawDisc(op.x, op.z, (op.padRadius / worldSize) * size, 212, 186, 140, 225);
    drawDisc(op.x, op.z, 8, 192, 48, 42); drawDisc(op.x, op.z, 4, 250, 240, 220);
  }
  for (const st of layout.structures) {
    if (st.role === "watchtower") drawDisc(st.x, st.z, 9, 255, 220, 72);
    if (st.role === "steel_bridge") drawDisc(st.x, st.z, 10, 176, 52, 40);
  }
  for (const hz of layout.hazards) {
    const col = hz.role === "bridge" ? [146, 98, 52] : hz.role === "log_beam" ? [168, 116, 48] : hz.role === "ramp_jump" ? [250, 204, 21] : hz.role === "barricade" ? [220, 38, 38] : hz.role === "mud" ? [92, 60, 36] : hz.role === "sawhorse" ? [242, 184, 24] : hz.role === "boulder" ? [108, 100, 92] : [255, 255, 255];
    drawDisc(hz.x, hz.z, hz.role === "ramp_jump" || hz.role === "log_beam" ? 9 : 6, col[0], col[1], col[2]);
  }
  for (const w of layout.wildlife) drawDisc(w.x, w.z, 7, 124, 62, 26);

  const FONT: Record<string, string> = {
    A:"010101111101101", B:"110101110101110", C:"011100100100011", D:"110101101101110", E:"111100110100111", F:"111100110100100",
    G:"011100101101011", H:"101101111101101", I:"111010010010111", J:"001001001101010", K:"101101110101101", L:"100100100100111",
    M:"101111101101101", N:"111101101101101", O:"010101101101010", P:"110101110100100", R:"110101110101101", S:"011100010001110",
    T:"111010010010010", U:"101101101101111", V:"101101101101010", W:"101101101111101", X:"101101010101101", Y:"101101010010010", " ":"000000000000000",
  };
  const drawText = (px: number, py: number, text: string, sc: number, r: number, g: number, b: number) => {
    for (let i = 0; i < text.length; i++) {
      const gl = FONT[text[i].toUpperCase()] ?? FONT[" "];
      for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 3; gx++) if (gl[gy * 3 + gx] === "1")
        for (let sy = 0; sy < sc; sy++) for (let sx = 0; sx < sc; sx++) setPx(px + i * 4 * sc + gx * sc + sx, py + gy * sc + sy, r, g, b);
    }
  };
  for (const op of layout.outposts) {
    const [ox, oy] = toPx(op.x, op.z);
    const label = op.id === "river_station" ? "RIVER STN" : op.id === "firewatch_peak" ? "FIREWATCH" : op.id.replace("_", " ").toUpperCase();
    drawText(ox - label.length * 4 + 2, oy + 14, label, 2, 24, 24, 24);
    drawText(ox - label.length * 4 + 1, oy + 13, label, 2, 252, 248, 236);
  }
  const legendY = size - 168;
  for (let py = legendY; py < size - 16; py++) for (let px = 16; px < 268; px++) setPx(px, py, 24, 28, 32, 222);
  const legRows: Array<[number, number, number, string]> = [
    [46, 178, 86, "SAFE ROAD"], [232, 126, 34, "RISKY ROUTE"], [232, 68, 118, "HIDDEN SHORTCUT"],
    [56, 138, 224, "STEEL EXPRESS"], [250, 204, 21, "RAMP JUMP"], [176, 52, 40, "STEEL BRIDGE"], [192, 48, 42, "OUTPOST"],
  ];
  legRows.forEach(([r, g, b, lbl], idx) => {
    const py = legendY + 18 + idx * 19;
    drawDisc((34 / size) * worldSize - half, (py / size) * worldSize - half, 6, r, g, b);
    drawText(52, py - 5, lbl, 2, 238, 242, 240);
  });
  writePng(outPath, size, size, img);
}
