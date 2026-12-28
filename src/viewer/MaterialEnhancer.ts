import * as THREE from "three";

export interface RoadTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface TerrainPbrMaps {
  grassMap: THREE.Texture;
  grassNormal: THREE.Texture;
  soilFallback: THREE.Texture;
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
let cachedWaterBump: THREE.CanvasTexture | null = null;

function configureRepeat(tex: THREE.Texture, rx = 1, ry = 1, isColor = false): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Loads lightweight 256x256 CC0 Poly Haven photogrammetry maps (credited to wrong-nebula/rootcause). */
export async function loadTerrainPbrMaps(): Promise<TerrainPbrMaps> {
  const loader = new THREE.TextureLoader();
  const [grassMap, grassNormal, soilFallback] = await Promise.all([
    loader.loadAsync("/textures/pbr/meadow_grass_albedo.png"),
    loader.loadAsync("/textures/pbr/meadow_grass_nor_gl.png"),
    loader.loadAsync("/textures/pbr/forest_floor_albedo.png"),
  ]);
  return {
    grassMap: configureRepeat(grassMap, 1, 1, true),
    grassNormal: configureRepeat(grassNormal, 1, 1, false),
    soilFallback: configureRepeat(soilFallback, 1, 1, true),
  };
}

/** Procedural 512x512 high-contrast warm sandy-ochre dirt road (#b88a58) + dark brown tire ruts (#6e4b2c). */
export function getRoadTextures(): RoadTextures {
  if (cachedRoad) return cachedRoad;
  const sz = 512;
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
    const shoulder = edge < 0.09 ? 1 - edge / 0.09 : 0;
    const rutL = Math.exp(-Math.pow((u - 0.30) / 0.072, 2));
    const rutR = Math.exp(-Math.pow((u - 0.70) / 0.072, 2));
    const rut = Math.max(rutL, rutR);
    // Warm packed dirt #b88a58 (184,138,88) blended deeply into dark tire tracks #6e4b2c (110,75,44)
    const crown = Math.sin(u * Math.PI) * 10;
    const r = Math.round(184 * (1 - rut) + 110 * rut + crown - shoulder * 36);
    const g = Math.round(138 * (1 - rut) + 75 * rut + crown * 0.7 - shoulder * 30);
    const bl = Math.round(88 * (1 - rut) + 44 * rut + crown * 0.4 - shoulder * 22);
    c.fillStyle = `rgb(${Math.max(0, Math.min(255, r))},${Math.max(0, Math.min(255, g))},${Math.max(0, Math.min(255, bl))})`;
    c.fillRect(x, 0, 1, sz);

    const bv = Math.round(162 - rut * 95);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(x, 0, 1, sz);

    const rv = Math.round(244 - rut * 10);
    rg.fillStyle = `rgb(${rv},${rv},${rv})`;
    rg.fillRect(x, 0, 1, sz);
  }

  for (let i = 0; i < 8500; i++) {
    const px = rng() * sz, py = rng() * sz, rad = 0.8 + rng() * 2.6;
    c.fillStyle = rng() < 0.48 ? "rgba(224,186,138,0.24)" : "rgba(82,54,32,0.28)";
    c.beginPath(); c.arc(px, py, rad, 0, Math.PI * 2); c.fill();
    b.fillStyle = rng() < 0.5 ? "rgba(232,232,232,0.44)" : "rgba(48,48,48,0.44)";
    b.fillRect(px, py, rad + 0.6, rad + 0.6);
  }

  cachedRoad = {
    map: configureRepeat(new THREE.CanvasTexture(col), 1, 1, true) as THREE.CanvasTexture,
    bumpMap: configureRepeat(new THREE.CanvasTexture(bmp), 1, 1, false) as THREE.CanvasTexture,
    roughnessMap: configureRepeat(new THREE.CanvasTexture(rgh), 1, 1, false) as THREE.CanvasTexture,
  };
  return cachedRoad;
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
        const u = (x / sz) * Math.PI * 2, v = (y / sz) * Math.PI * 2;
        const w = Math.sin(u * 3 + v * 2) * 0.35 + Math.sin(u * 5 - v * 4) * 0.25 + Math.cos(u * 2 + v * 6) * 0.22 + 0.5;
        const val = Math.round(Math.max(0, Math.min(1, w)) * 255);
        const i = (y * sz + x) * 4;
        img.data[i] = val; img.data[i + 1] = val; img.data[i + 2] = val; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    cachedWaterBump = configureRepeat(new THREE.CanvasTexture(cv), 1, 1, false) as THREE.CanvasTexture;
  }

  const material = new THREE.MeshPhysicalMaterial({
    color: 0x26b2ca,
    roughness: 0.11,
    metalness: 0.12,
    transparent: true,
    opacity: 0.88,
    bumpMap: cachedWaterBump,
    bumpScale: 0.16,
    clearcoat: 0.72,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  return {
    material,
    bumpMap: cachedWaterBump,
    update(dt: number) {
      cachedWaterBump!.offset.y = (cachedWaterBump!.offset.y - dt * 0.22) % 1;
      cachedWaterBump!.offset.x = Math.sin(performance.now() * 0.0005) * 0.03;
    },
  };
}

/** Upgrades glass, chrome, headlights, beacons & strictly clamps matte materials (zero plastic sheen). */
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
        mat.emissiveIntensity = 1.15;
        mat.roughness = 0.22;
      } else {
        mat.color.setHex(0x1f3a4d);
        mat.roughness = 0.09;
        mat.metalness = 0.18;
        mat.envMapIntensity = 0.9;
      }
    } else if (n.includes("headlight")) {
      mat.emissive.setHex(0xfff0c8);
      mat.emissiveIntensity = 1.5;
      mat.roughness = 0.14;
    } else if (n.includes("amber") || n.includes("beacon")) {
      mat.emissive.setHex(0xff9c24);
      mat.emissiveIntensity = 1.25;
    } else if (n.includes("tail_light")) {
      mat.emissive.setHex(0xe82a20);
      mat.emissiveIntensity = 1.1;
    } else if (n.includes("chrome") || n.includes("brushed_steel") || n.includes("alu_frame") || n.includes("wheel_rim")) {
      mat.envMapIntensity = 0.85;
    } else if (n.includes("solar_cell") || n.includes("puddle_water")) {
      mat.roughness = 0.10;
      mat.metalness = 0.24;
      mat.envMapIntensity = 0.85;
    } else if (mat.metalness < 0.2 && mat.roughness >= 0.65) {
      // Bark, foliage, stone, timber, mud, grass, flowers: pure matte, zero plastic shine!
      mat.metalness = 0.0;
      mat.roughness = Math.max(0.92, mat.roughness);
      mat.envMapIntensity = 0.12;
    }
  });
}
