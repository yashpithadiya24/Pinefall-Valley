import * as THREE from "three";

export interface RoadTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface EnhancedWater {
  material: THREE.MeshPhysicalMaterial;
  bumpMap: THREE.CanvasTexture;
  update(dt: number): void;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedRoad: RoadTextures | null = null;
let cachedDetail: THREE.CanvasTexture | null = null;
let cachedWaterBump: THREE.CanvasTexture | null = null;

function configureRepeat(tex: THREE.CanvasTexture, rx = 1, ry = 1, isColor = false): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural 256x256 dirt road texture: warm ochre center, dual packed tire ruts, soft grass shoulders. */
export function getRoadTextures(): RoadTextures {
  if (cachedRoad) return cachedRoad;
  const sz = 256;
  const col = document.createElement("canvas");
  const bmp = document.createElement("canvas");
  const rgh = document.createElement("canvas");
  col.width = col.height = bmp.width = bmp.height = rgh.width = rgh.height = sz;
  const c = col.getContext("2d")!;
  const b = bmp.getContext("2d")!;
  const rg = rgh.getContext("2d")!;
  const rng = makeRng(4411);

  for (let x = 0; x < sz; x++) {
    const u = x / sz;
    const edge = Math.min(u, 1 - u);
    // Soft olive-grass shoulder blend at u < 0.13 and u > 0.87
    const grassT = edge < 0.13 ? 1 - edge / 0.13 : 0;
    // Dual dark packed tire ruts around u = 0.30 and u = 0.70
    const rutL = Math.exp(-Math.pow((u - 0.31) / 0.068, 2));
    const rutR = Math.exp(-Math.pow((u - 0.69) / 0.068, 2));
    const rut = Math.max(rutL, rutR);

    const r = Math.round((208 - rut * 42) * (1 - grassT) + 114 * grassT);
    const g = Math.round((171 - rut * 36) * (1 - grassT) + 144 * grassT);
    const bl = Math.round((112 - rut * 24) * (1 - grassT) + 70 * grassT);
    c.fillStyle = `rgb(${r},${g},${bl})`;
    c.fillRect(x, 0, 1, sz);

    const bv = Math.round(145 - rut * 70 + grassT * 30);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(x, 0, 1, sz);

    const rv = Math.round(230 - rut * 45 + grassT * 15);
    rg.fillStyle = `rgb(${rv},${rv},${rv})`;
    rg.fillRect(x, 0, 1, sz);
  }

  // Subtle gravel & pebble speckle
  for (let i = 0; i < 2400; i++) {
    const px = rng() * sz, py = rng() * sz, rad = 0.7 + rng() * 1.9;
    const d = rng() < 0.5 ? -18 : 16;
    c.fillStyle = d > 0 ? "rgba(242,226,188,0.22)" : "rgba(105,78,48,0.20)";
    c.beginPath(); c.arc(px, py, rad, 0, Math.PI * 2); c.fill();
    b.fillStyle = d > 0 ? "rgba(220,220,220,0.35)" : "rgba(70,70,70,0.35)";
    b.fillRect(px, py, rad + 0.5, rad + 0.5);
  }

  cachedRoad = {
    map: configureRepeat(new THREE.CanvasTexture(col), 1, 1, true),
    bumpMap: configureRepeat(new THREE.CanvasTexture(bmp), 1, 1, false),
    roughnessMap: configureRepeat(new THREE.CanvasTexture(rgh), 1, 1, false),
  };
  return cachedRoad;
}

/** Tactile grass/rock micro-grain detail texture for terrain_surface. */
export function getTerrainDetailTexture(): THREE.CanvasTexture {
  if (cachedDetail) return cachedDetail;
  const sz = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = sz;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, sz, sz);
  const rng = makeRng(8821);
  for (let i = 0; i < 3200; i++) {
    const v = Math.round(100 + rng() * 58);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rng() * sz, rng() * sz, 2 + rng() * 3, 2 + rng() * 3);
  }
  cachedDetail = configureRepeat(new THREE.CanvasTexture(cv), 1, 1, false);
  return cachedDetail;
}

/** Animated stylized turquoise river water material with scrolling ripple bump map. */
export function createAnimatedWater(): EnhancedWater {
  if (!cachedWaterBump) {
    const sz = 256;
    const cv = document.createElement("canvas");
    cv.width = cv.height = sz;
    const ctx = cv.getContext("2d")!;
    const img = ctx.createImageData(sz, sz);
    for (let y = 0; y < sz; y++) {
      for (let x = 0; x < sz; x++) {
        const u = (x / sz) * Math.PI * 2;
        const v = (y / sz) * Math.PI * 2;
        const w =
          Math.sin(u * 3 + v * 2) * 0.35 +
          Math.sin(u * 5 - v * 4) * 0.25 +
          Math.cos(u * 2 + v * 6) * 0.22 +
          0.5;
        const val = Math.round(Math.max(0, Math.min(1, w)) * 255);
        const i = (y * sz + x) * 4;
        img.data[i] = val; img.data[i + 1] = val; img.data[i + 2] = val; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    cachedWaterBump = configureRepeat(new THREE.CanvasTexture(cv), 1, 1, false);
  }

  const material = new THREE.MeshPhysicalMaterial({
    color: 0x26b2ca,
    roughness: 0.12,
    metalness: 0.12,
    transparent: true,
    opacity: 0.87,
    bumpMap: cachedWaterBump,
    bumpScale: 0.18,
    clearcoat: 0.75,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  return {
    material,
    bumpMap: cachedWaterBump,
    update(dt: number) {
      cachedWaterBump!.offset.y = (cachedWaterBump!.offset.y - dt * 0.22) % 1;
      cachedWaterBump!.offset.x = Math.sin(performance.now() * 0.0005) * 0.04;
    },
  };
}

/** Upgrades glass, chrome, headlights, beacons & optional warm cabin windows on a loaded GLB scene. */
export function enhanceModelMaterials(root: THREE.Object3D, opts?: { warmWindows?: boolean }): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material;
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;
    const n = mat.name.toLowerCase();

    if (n.includes("window_glass")) {
      if (opts?.warmWindows) {
        mat.color.setHex(0xffe09c);
        mat.emissive.setHex(0xffb347);
        mat.emissiveIntensity = 1.25;
        mat.roughness = 0.22;
      } else {
        mat.color.setHex(0x1f3a4d);
        mat.roughness = 0.08;
        mat.metalness = 0.18;
        mat.envMapIntensity = 1.55;
      }
    } else if (n.includes("headlight")) {
      mat.emissive.setHex(0xfff0c8);
      mat.emissiveIntensity = 1.65;
      mat.roughness = 0.12;
    } else if (n.includes("amber") || n.includes("beacon")) {
      mat.emissive.setHex(0xff9c24);
      mat.emissiveIntensity = 1.35;
    } else if (n.includes("tail_light")) {
      mat.emissive.setHex(0xe82a20);
      mat.emissiveIntensity = 1.2;
    } else if (n.includes("chrome") || n.includes("brushed_steel") || n.includes("alu_frame") || n.includes("wheel_rim")) {
      mat.envMapIntensity = 1.4;
    } else if (n.includes("solar_cell") || n.includes("puddle_water")) {
      mat.roughness = 0.08;
      mat.metalness = 0.28;
      mat.envMapIntensity = 1.45;
    }
  });
}
