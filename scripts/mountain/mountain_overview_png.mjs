// Pure-Node zero-dependency PNG renderer (node:zlib) generating docs/previews/mountain/mountain_map_overview.png
// Left panel: Top-down spiral map with altitude coloring, passing bays, tunnel, overhang & checkpoints.
// Right panel: Isometric 3D elevation preview illustrating 0 m -> +220 m climb & Cloud Sea.

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", zlib.deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0))]);
}

function blendPx(buf, w, h, x, y, r, g, b, a = 255) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
  const k = (iy * w + ix) * 4;
  const alpha = a / 255;
  buf[k] = Math.round(buf[k] * (1 - alpha) + r * alpha);
  buf[k + 1] = Math.round(buf[k + 1] * (1 - alpha) + g * alpha);
  buf[k + 2] = Math.round(buf[k + 2] * (1 - alpha) + b * alpha);
  buf[k + 3] = 255;
}

function drawDisc(buf, w, h, cx, cy, rad, r, g, b, a = 255) {
  const r2 = rad * rad;
  for (let dy = -Math.ceil(rad); dy <= Math.ceil(rad); dy++) {
    for (let dx = -Math.ceil(rad); dx <= Math.ceil(rad); dx++) {
      if (dx * dx + dy * dy <= r2) blendPx(buf, w, h, cx + dx, cy + dy, r, g, b, a);
    }
  }
}

function drawLine(buf, w, h, x0, y0, x1, y1, thick, r, g, b, a = 255) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    drawDisc(buf, w, h, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, thick, r, g, b, a);
  }
}

function altColor(y) {
  if (y > 176) return [236, 242, 250];
  if (y > 118) return [245, 168, 66];
  if (y > 58) return [214, 98, 62];
  return [88, 168, 102];
}

export function renderMountainOverviewPng(outPath, samples, features) {
  const W = 1024;
  const H = 512;
  const buf = Buffer.alloc(W * H * 4);

  // Clean slate-blue drafting background with divider line
  for (let y = 0; y < H; y++) {
    const g = y / H;
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      const isRight = x >= 512;
      buf[k] = Math.round((isRight ? 26 : 22) + g * 18);
      buf[k + 1] = Math.round((isRight ? 38 : 30) + g * 24);
      buf[k + 2] = Math.round((isRight ? 54 : 42) + g * 30);
      buf[k + 3] = 255;
    }
  }
  drawLine(buf, W, H, 512, 0, 512, H, 1.5, 96, 120, 148, 220);

  // Left panel: Top-down stacked switchback face (x in [-135..135], z in [-135..135])
  const mapTop = (p) => ({ x: 256 + p.x * 1.82, y: 256 + p.z * 1.82 });
  for (let gx = -120; gx <= 120; gx += 40) {
    drawLine(buf, W, H, 256 + gx * 1.82, 20, 256 + gx * 1.82, 492, 0.5, 58, 82, 106, 95);
    drawLine(buf, W, H, 20, 256 + gx * 1.82, 492, 256 + gx * 1.82, 0.5, 58, 82, 106, 95);
  }

  // Right panel: Front-South elevation view clearly displaying ALL stacked zig-zag switchbacks!
  const mapIso = (p) => ({
    x: 768 + p.x * 1.72,
    y: 446 - p.y * 1.56 + p.z * 0.22,
  });

  // Cloud Sea translucent horizon band at Y = 104 m in elevation panel
  const cloudY = Math.round(446 - 104 * 1.56);
  for (let y = cloudY - 12; y <= cloudY + 12; y++) {
    const alpha = Math.round(70 * (1 - Math.abs(y - cloudY) / 13));
    for (let x = 524; x < W - 12; x++) blendPx(buf, W, H, x, y, 220, 236, 252, alpha);
  }

  // Draw road splines on both panels
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    const [r, g, bl] = altColor(b.y);
    const t0 = mapTop(a); const t1 = mapTop(b);
    drawLine(buf, W, H, t0.x, t0.y, t1.x, t1.y, b.isHairpin ? 4.0 : 2.8, r, g, bl, 255);
    const i0 = mapIso(a); const i1 = mapIso(b);
    drawLine(buf, W, H, i0.x, i0.y, i1.x, i1.y, b.isHairpin ? 3.8 : 2.6, r, g, bl, 255);
    // Vertical cliff drop ticks every 16th sample on iso view
    if (i % 16 === 0) {
      drawLine(buf, W, H, i1.x, i1.y + 3, i1.x, Math.min(H - 12, i1.y + 22), 0.7, 90, 108, 128, 95);
    }
  }

  // Passing Bays (cyan dots)
  for (const bay of features.passingBays) {
    const pT = mapTop(bay); const pI = mapIso(bay);
    drawDisc(buf, W, H, pT.x, pT.y, 4.5, 56, 224, 240, 255);
    drawDisc(buf, W, H, pI.x, pI.y, 4.0, 56, 224, 240, 255);
  }

  // Overhang, Waterfall & Guoliang Tunnel markers
  const mark = (idx, r, g, b, rad) => {
    const p = samples[idx];
    const t = mapTop(p); const iso = mapIso(p);
    drawDisc(buf, W, H, t.x, t.y, rad, r, g, b, 255);
    drawDisc(buf, W, H, iso.x, iso.y, rad, r, g, b, 255);
  };
  mark(features.overhangIdx, 200, 120, 248, 6.0);
  mark(features.waterfallIdx, 90, 200, 255, 6.0);
  for (const ti of features.tunnelIdxs) mark(ti, 255, 224, 96, 5.5);

  // 5 Sub-Checkpoints (gold halo + white core)
  for (const cp of features.checkpoints) {
    const p = samples[cp.idx];
    const t = mapTop(p); const iso = mapIso(p);
    drawDisc(buf, W, H, t.x, t.y, 9.5, 255, 198, 52, 235);
    drawDisc(buf, W, H, t.x, t.y, 5.0, 255, 255, 255, 255);
    drawDisc(buf, W, H, iso.x, iso.y, 9.0, 255, 198, 52, 235);
    drawDisc(buf, W, H, iso.x, iso.y, 4.6, 255, 255, 255, 255);
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, encodePng(W, H, buf));
}
