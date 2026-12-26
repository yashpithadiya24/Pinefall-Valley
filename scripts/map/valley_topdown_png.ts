import fs from "node:fs";
import zlib from "node:zlib";
import type { ValleyLayout } from "../../src/map/ValleyTypes.ts";
import { sampleHeightfield } from "./valley_heightfield.ts";

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const t = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function writePng(path: string, w: number, h: number, rgba: Buffer): void {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    rgba.copy(raw, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 6 });
  fs.writeFileSync(path, Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0))]));
}

export function renderTopDownAuditPng(outPath: string, layout: ValleyLayout, size = 1024): void {
  const img = Buffer.alloc(size * size * 4);
  const setPx = (px: number, py: number, r: number, g: number, b: number, a = 255) => {
    if (px < 0 || py < 0 || px >= size || py >= size) return;
    const i = (py * size + px) * 4;
    const t = a / 255;
    img[i] = Math.round(img[i] * (1 - t) + r * t);
    img[i + 1] = Math.round(img[i + 1] * (1 - t) + g * t);
    img[i + 2] = Math.round(img[i + 2] * (1 - t) + b * t);
    img[i + 3] = 255;
  };
  const toPx = (wx: number, wz: number): [number, number] => [
    Math.round(((wx + 160) / 320) * (size - 1)),
    Math.round(((wz + 160) / 320) * (size - 1)),
  ];
  const drawDisc = (wx: number, wz: number, radPx: number, r: number, g: number, b: number, a = 255) => {
    const [cx, cy] = toPx(wx, wz);
    const r2 = radPx * radPx;
    for (let dy = -Math.ceil(radPx); dy <= Math.ceil(radPx); dy++) {
      for (let dx = -Math.ceil(radPx); dx <= Math.ceil(radPx); dx++) {
        if (dx * dx + dy * dy <= r2) setPx(cx + dx, cy + dy, r, g, b, a);
      }
    }
  };
  const drawLine = (x0: number, y0: number, x1: number, y1: number, rad: number, r: number, g: number, b: number) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 0; i <= steps; i++) {
      const px = Math.round(x0 + ((x1 - x0) * i) / steps);
      const py = Math.round(y0 + ((y1 - y0) * i) / steps);
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (dx * dx + dy * dy <= rad * rad) setPx(px + dx, py + dy, r, g, b);
        }
      }
    }
  };

  // 1. Elevation shading + subtle 2 m contour lines
  for (let py = 0; py < size; py++) {
    const wz = (py / (size - 1)) * 320 - 160;
    for (let px = 0; px < size; px++) {
      const wx = (px / (size - 1)) * 320 - 160;
      const h = sampleHeightfield(layout.heightfield, wx, wz);
      let r = 122, g = 152, b = 82;
      if (h > 28) { r = 236; g = 240; b = 244; }
      else if (h > 21) { r = 152; g = 148; b = 136; }
      else if (h > 13) { r = 104; g = 132; b = 78; }
      else if (h > 6) { r = 114; g = 144; b = 80; }
      const c = Math.abs((h % 3) - 1.5);
      const shade = c > 1.38 ? 0.88 : 1.0;
      setPx(px, py, Math.round(r * shade), Math.round(g * shade), Math.round(b * shade));
    }
  }

  // 2. River ribbons (turquoise)
  for (const pts of [layout.river.upperPoints, layout.river.lowerPoints]) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = toPx(pts[i].x, pts[i].z);
      const [x1, y1] = toPx(pts[i + 1].x, pts[i + 1].z);
      drawLine(x0, y0, x1, y1, 18, 42, 168, 192);
    }
  }
  drawDisc(layout.river.waterfallPoint.x, layout.river.waterfallPoint.z, 18, 224, 246, 255);

  // 3. Roads: two-pass outline then solid inner fill so splines look continuous
  for (const rt of layout.routes) {
    for (let i = 0; i < rt.samples.length - 1; i++) {
      const [x0, y0] = toPx(rt.samples[i].x, rt.samples[i].z);
      const [x1, y1] = toPx(rt.samples[i + 1].x, rt.samples[i + 1].z);
      drawLine(x0, y0, x1, y1, 10, 44, 40, 36);
    }
  }
  for (const rt of layout.routes) {
    const [r, g, b] = rt.tier === "safe" ? [46, 178, 86] : [232, 126, 34];
    for (let i = 0; i < rt.samples.length - 1; i++) {
      const [x0, y0] = toPx(rt.samples[i].x, rt.samples[i].z);
      const [x1, y1] = toPx(rt.samples[i + 1].x, rt.samples[i + 1].z);
      drawLine(x0, y0, x1, y1, 7, r, g, b);
    }
  }

  // 4. Instanced trees, cliff rocks, and fence lines
  for (const p of layout.instances.pine_tree_a) drawDisc(p.x, p.z, 5.5 * p.scale, 28, 82, 46, 235);
  for (const p of layout.instances.pine_tree_b) drawDisc(p.x, p.z, 4.5 * p.scale, 46, 108, 52, 235);
  for (const p of layout.instances.cliff_rock) drawDisc(p.x, p.z, 4.0 * p.scale, 132, 126, 114, 220);
  for (const p of layout.instances.fence_post_rail) drawDisc(p.x, p.z, 2.5, 110, 74, 42);

  // 5. Outpost pads + structure/hazard/wildlife markers
  for (const op of layout.outposts) {
    drawDisc(op.x, op.z, (op.padRadius / 320) * size, 212, 186, 140, 215);
    drawDisc(op.x, op.z, 10, 192, 48, 42);
    drawDisc(op.x, op.z, 5, 250, 240, 220);
  }
  for (const hz of layout.hazards) {
    const col = hz.role === "bridge" ? [146, 98, 52] : hz.role === "mud" ? [92, 60, 36] : hz.role === "sawhorse" ? [242, 184, 24] : hz.role === "boulder" ? [108, 100, 92] : [255, 255, 255];
    drawDisc(hz.x, hz.z, hz.role === "bridge" ? 9 : 7, col[0], col[1], col[2]);
  }
  for (const w of layout.wildlife) drawDisc(w.x, w.z, 8, 124, 62, 26);

  // Crisp 3x5 bitmap labels for legend & outposts (zero external deps)
  const FONT: Record<string, string> = {
    A:"010101111101101", B:"110101110101110", C:"011100100100011", D:"110101101101110",
    E:"111100110100111", F:"111100110100100", G:"011100101101011", H:"101101111101101", I:"111010010010111",
    K:"101101110101101", L:"100100100100111", M:"101111101101101", N:"111101101101101",
    O:"010101101101010", P:"110101110100100", R:"110101110101101", S:"011100010001110",
    T:"111010010010010", U:"101101101101111", V:"101101101101010", Y:"101101010010010",
    " ":"000000000000000",
  };
  const drawText = (px: number, py: number, text: string, scale: number, r: number, g: number, b: number) => {
    for (let i = 0; i < text.length; i++) {
      const glyph = FONT[text[i].toUpperCase()] ?? FONT[" "];
      for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 3; gx++) {
        if (glyph[gy * 3 + gx] === "1") {
          for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
            setPx(px + i * 4 * scale + gx * scale + sx, py + gy * scale + sy, r, g, b);
          }
        }
      }
    }
  };

  for (const op of layout.outposts) {
    const [ox, oy] = toPx(op.x, op.z);
    const label = op.id === "river_station" ? "RIVER STN" : op.id.replace("_", " ").toUpperCase();
    drawText(ox - label.length * 4 + 2, oy + 16, label, 2, 24, 24, 24);
    drawText(ox - label.length * 4 + 1, oy + 15, label, 2, 252, 248, 236);
  }

  // Legend box (bottom-left)
  for (let py = size - 104; py < size - 16; py++) {
    for (let px = 16; px < 228; px++) setPx(px, py, 24, 28, 32, 220);
  }
  drawDisc(34 / size * 320 - 160, (size - 82) / size * 320 - 160, 7, 46, 178, 86);
  drawText(52, size - 87, "SAFE ROAD", 2, 235, 242, 238);
  drawDisc(34 / size * 320 - 160, (size - 60) / size * 320 - 160, 7, 232, 126, 34);
  drawText(52, size - 65, "RISKY SHORTCUT", 2, 235, 242, 238);
  drawDisc(34 / size * 320 - 160, (size - 38) / size * 320 - 160, 7, 192, 48, 42);
  drawText(52, size - 43, "OUTPOST", 2, 235, 242, 238);

  writePng(outPath, size, size, img);
}
