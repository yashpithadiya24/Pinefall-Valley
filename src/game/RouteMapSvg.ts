import type { ContractId } from "../core/EventBus.ts";
import type { ValleyLayout } from "../map/ValleyTypes.ts";
import { CONTRACT_ORDER, DELIVERY_CONTRACTS } from "./Contracts.ts";

function mapCoord(v: number, size: number): number {
  return ((v + 160) / 320) * size;
}

// Renders a compact interactive wilderness route map directly from pinefall_valley_layout.json.
export function renderRouteMapSvg(layout: ValleyLayout, selected: ContractId): string {
  const sz = 240;
  const activeRouteIds = new Set(DELIVERY_CONTRACTS[selected].routeIds);

  const riverPts = layout.river.lowerPoints
    .map((p) => `${mapCoord(p.x, sz).toFixed(1)},${mapCoord(p.z, sz).toFixed(1)}`)
    .join(" ");

  const routePaths = layout.routes
    .map((rt) => {
      const pts = rt.samples
        .map((s) => `${mapCoord(s.x, sz).toFixed(1)},${mapCoord(s.z, sz).toFixed(1)}`)
        .join(" ");
      const active = activeRouteIds.has(rt.id);
      const stroke = active ? (rt.tier === "risky" ? "#c96a24" : "#3d6f44") : "rgba(94,76,54,0.34)";
      const dash = rt.tier === "risky" ? `stroke-dasharray="5 4"` : "";
      const width = active ? 3.2 : 1.8;
      return `<polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${dash} />`;
    })
    .join("");

  const pins = layout.outposts
    .map((op) => {
      const cx = mapCoord(op.x, sz).toFixed(1);
      const cy = mapCoord(op.z, sz).toFixed(1);
      const isBase = op.id === "basecamp";
      const isSel = op.id === selected;
      const selectable = !isBase && CONTRACT_ORDER.includes(op.id as ContractId);
      const fill = isBase ? "#3d6f44" : isSel ? "#c96a24" : "#fffdf7";
      const stroke = isBase ? "#fffdf7" : isSel ? "#fffdf7" : "#4a3f34";
      const r = isSel ? 7.5 : isBase ? 6.5 : 5.8;
      const labelY = op.z > 90 ? Number(cy) - 11 : Number(cy) + 16;
      const attrs = selectable ? `data-contract="${op.id}" class="map-pin clickable"` : `class="map-pin"`;
      return `
        <g ${attrs}>
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2" />
          <text x="${cx}" y="${labelY}" text-anchor="middle" font-size="9.5" font-weight="750" fill="#2c2620">${op.label}</text>
        </g>
      `;
    })
    .join("");

  return `
    <svg viewBox="0 0 ${sz} ${sz}" class="route-map-svg" aria-label="Wilderness Route Map">
      <rect x="0" y="0" width="${sz}" height="${sz}" rx="12" fill="#e5ecd4" stroke="rgba(94,76,54,0.28)" />
      <polyline points="${riverPts}" fill="none" stroke="#5fb8cf" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" opacity="0.72" />
      <circle cx="${mapCoord(-32, sz).toFixed(1)}" cy="${mapCoord(-44, sz).toFixed(1)}" r="8" fill="#5fb8cf" opacity="0.72" />
      ${routePaths}
      ${pins}
    </svg>
  `;
}
