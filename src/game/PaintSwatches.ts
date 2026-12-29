export type PaintId = "classic" | "sunflower" | "ranger" | "crimson" | "alpine" | "terracotta";

export interface PaintSwatch {
  id: PaintId;
  label: string;
  hex: string | null; // null keeps vehicle's original .glb paint color
  previewHex: string;
}

export const PAINT_ORDER: readonly PaintId[] = [
  "classic",
  "sunflower",
  "ranger",
  "crimson",
  "alpine",
  "terracotta",
];

export const PAINT_SWATCHES: Record<PaintId, PaintSwatch> = {
  classic: { id: "classic", label: "Classic Default", hex: null, previewHex: "#c99f62" },
  sunflower: { id: "sunflower", label: "Sunflower Gold", hex: "#eab308", previewHex: "#eab308" },
  ranger: { id: "ranger", label: "Forest Ranger", hex: "#3d6f44", previewHex: "#3d6f44" },
  crimson: { id: "crimson", label: "Rescue Crimson", hex: "#c0392b", previewHex: "#c0392b" },
  alpine: { id: "alpine", label: "Alpine Teal", hex: "#2b8fa3", previewHex: "#2b8fa3" },
  terracotta: { id: "terracotta", label: "Burnt Terracotta", hex: "#c96a24", previewHex: "#c96a24" },
};

export function isValidPaintId(v: unknown): v is PaintId {
  return (
    v === "classic" ||
    v === "sunflower" ||
    v === "ranger" ||
    v === "crimson" ||
    v === "alpine" ||
    v === "terracotta"
  );
}
