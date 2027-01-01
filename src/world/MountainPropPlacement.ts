import { sampleMountainSlopeDeg, sampleMountainSurfaceY, type MountainLayout } from "./MountainTypes.ts";

export type PropKind = "pine" | "rock" | "bush";

export interface PlacedProp {
  kind: PropKind;
  x: number;
  y: number;
  groundY: number;
  z: number;
  rotY: number;
  scale: number;
}

function rngFactory(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Required center-to-center separation between two prop kinds (prevents crossing/overlapping!). */
export function requiredPropSpacing(a: PropKind, b: PropKind): number {
  if (a === "pine" && b === "pine") return 5.0;
  if (a === "rock" && b === "rock") return 3.0;
  return 2.5;
}

/** Spatial-hash minimum-distance Poisson generator enforcing road+4.5m clearance & slope <= 40°. */
export class MountainPropDistributor {
  private readonly cellSize = 6.0;
  private readonly cells = new Map<string, PlacedProp[]>();
  readonly all: PlacedProp[] = [];
  private readonly layout: MountainLayout;

  constructor(layout: MountainLayout) {
    this.layout = layout;
  }

  private isNearRoad(x: number, z: number): boolean {
    for (let i = 0; i < this.layout.spline.length; i++) {
      const s = this.layout.spline[i];
      const halfW = Math.max(s.inW, s.outW);
      if (Math.hypot(x - s.x, z - s.z) < halfW + 4.5) return true;
    }
    for (const bay of this.layout.passingBays) if (Math.hypot(x - bay.x, z - bay.z) < 11.0) return true;
    for (const cp of this.layout.checkpoints) if (Math.hypot(x - cp.x, z - cp.z) < 14.0) return true;
    return false;
  }

  private hasSpace(kind: PropKind, x: number, z: number): boolean {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.cells.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const o of list) {
          const minD = requiredPropSpacing(kind, o.kind);
          if ((x - o.x) * (x - o.x) + (z - o.z) * (z - o.z) < minD * minD) return false;
        }
      }
    }
    return true;
  }

  private insert(p: PlacedProp): void {
    const key = `${Math.floor(p.x / this.cellSize)},${Math.floor(p.z / this.cellSize)}`;
    let list = this.cells.get(key);
    if (!list) { list = []; this.cells.set(key, list); }
    list.push(p);
    this.all.push(p);
  }

  populate(
    kind: PropKind,
    count: number,
    seed: number,
    minY: number,
    maxY: number,
    scaleMin: number,
    scaleMax: number,
  ): PlacedProp[] {
    const rng = rngFactory(seed);
    const placed: PlacedProp[] = [];
    for (let attempt = 0; attempt < count * 20 && placed.length < count; attempt++) {
      const onMountain = rng() < 0.42;
      const x = onMountain ? (rng() - 0.5) * 360 : (rng() - 0.5) * 620;
      const z = onMountain ? -198 + rng() * 340 : 158 + rng() * 235;
      if (!onMountain) {
        const riverZ = 215 + Math.sin(x * 0.014) * 58;
        if (Math.abs(z - riverZ) < 32) continue;
      }
      if (this.isNearRoad(x, z)) continue;
      const groundY = sampleMountainSurfaceY(this.layout, x, z);
      if (groundY < minY || groundY > maxY) continue;
      if (sampleMountainSlopeDeg(this.layout, x, z) > 40) continue;
      if (!this.hasSpace(kind, x, z)) continue;

      const p: PlacedProp = {
        kind, x, groundY, y: groundY - 0.4, z,
        rotY: rng() * Math.PI * 2,
        scale: scaleMin + rng() * (scaleMax - scaleMin),
      };
      this.insert(p);
      placed.push(p);
    }
    return placed;
  }
}
