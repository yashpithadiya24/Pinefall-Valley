import type { ContractId, VehicleId } from "../core/EventBus.ts";
import { CONTRACT_ORDER, DELIVERY_CONTRACTS } from "./Contracts.ts";
import type { DeliverySummary, WalletBalance } from "./DeliveryLoop.ts";
import {
  UPGRADE_CONFIGS,
  UPGRADE_KEYS,
  VEHICLE_UNLOCK_COSTS,
  type ProgressionSnapshot,
  type UpgradeKey,
} from "./ProgressionStore.ts";
import { renderRouteMapSvg } from "./RouteMapSvg.ts";
import type { ValleyLayout } from "../map/ValleyTypes.ts";
import { VEHICLE_CONFIGS, VEHICLE_ORDER } from "./VehicleConfigs.ts";

export function formatModalTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function renderStars(earned: number): string {
  const clamped = Math.max(0, Math.min(3, Math.round(earned)));
  return `<span class="star-row" aria-label="${clamped} of 3 stars">${[0, 1, 2]
    .map((i) => `<span class="star${i < clamped ? " lit" : ""}">★</span>`)
    .join("")}</span>`;
}

export function renderVehicleCardsHtml(
  selectedVehicle: VehicleId,
  prog: ProgressionSnapshot,
  wallet: WalletBalance,
): string {
  return VEHICLE_ORDER.map((id) => {
    const cfg = VEHICLE_CONFIGS[id];
    const unlocked = prog.sandboxUnlockAll || prog.unlockedVehicles.includes(id);
    const active = id === selectedVehicle ? " selected" : "";
    const cost = VEHICLE_UNLOCK_COSTS[id];
    const canAfford = wallet.coins >= cost.coins && wallet.timber >= cost.timber;
    const speedKmh = Math.round(cfg.maxSpeedMps * (1 + 0.07 * prog.upgrades.turboLowGear) * 3.6);
    const lockFooter = unlocked
      ? `<div class="veh-card-meta">${speedKmh} km/h · ${cfg.wheels.length}WD</div>`
      : `<div class="veh-lock-row">
           <span class="veh-price">Locked · ${cost.coins} c · ${cost.timber} t</span>
           <span class="unlock-btn${canAfford ? "" : " disabled"}" data-unlock="${id}">UNLOCK</span>
         </div>`;

    return `
      <button class="veh-card${active}${unlocked ? "" : " locked"}" data-vehicle="${id}" type="button">
        <div class="veh-card-head">
          <span class="veh-card-name">${unlocked ? "" : "🔒 "}${cfg.label}</span>
          <span class="veh-card-cat">${cfg.category}</span>
        </div>
        <div class="veh-stats">
          <span class="k">Power</span><div class="stat-bar"><div class="stat-fill power" style="width:${cfg.stats.power * 10}%"></div></div>
          <span class="k">Grip</span><div class="stat-bar"><div class="stat-fill" style="width:${cfg.stats.grip * 10}%"></div></div>
          <span class="k">Cargo</span><div class="stat-bar"><div class="stat-fill cargo" style="width:${cfg.stats.cargo * 10}%"></div></div>
        </div>
        ${lockFooter}
      </button>
    `;
  }).join("");
}

export function renderGarageUpgradesHtml(prog: ProgressionSnapshot, wallet: WalletBalance): string {
  const items = UPGRADE_KEYS.map((key: UpgradeKey) => {
    const cfg = UPGRADE_CONFIGS[key];
    const lvl = prog.upgrades[key];
    const nextCost: number | null = lvl === 3 ? null : cfg.costs[lvl];
    const canAfford = nextCost !== null && wallet.coins >= nextCost;
    const pips = [0, 1, 2].map((i) => `<i class="upg-pip${i < lvl ? " on" : ""}"></i>`).join("");
    const btnLabel = nextCost === null ? "MAX" : `${nextCost} c`;
    return `
      <div class="upg-card">
        <div class="upg-head"><strong>${cfg.label}</strong><span class="upg-pips">${pips}</span></div>
        <div class="upg-effect">${cfg.effectLabel}</div>
        <button class="btn upg-btn${nextCost === null ? " maxed" : ""}" data-upgrade="${key}" ${canAfford ? "" : "disabled"} type="button">${btnLabel}</button>
      </div>
    `;
  }).join("");
  return `<div class="garage-section"><div class="section-label">Garage Upgrades</div><div class="upg-grid">${items}</div></div>`;
}

export function renderContractsHtml(selectedContract: ContractId, prog: ProgressionSnapshot): string {
  return CONTRACT_ORDER.map((id) => {
    const c = DELIVERY_CONTRACTS[id];
    const rec = prog.contractRecords[id];
    const active = id === selectedContract ? " selected" : "";
    const best = rec.bestTimeSec !== null ? `Best ${formatModalTime(rec.bestTimeSec)}` : "No record";
    return `
      <button class="contract-card${active}" data-contract="${id}" type="button">
        <div class="contract-head">
          <strong>${c.label}</strong>
          <span class="badge">${c.lengthLabel} · ${c.difficulty}</span>
        </div>
        <div class="contract-routes">${c.routesSummary}</div>
        <div class="contract-foot">
          <span class="contract-reward">${c.rewardCoins} c · ${c.rewardTimber} t</span>
          <span class="contract-record">${renderStars(rec.stars)} <small>${best}</small></span>
        </div>
      </button>
    `;
  }).join("");
}

export function renderBasecampHtml(
  layout: ValleyLayout | null,
  selectedVehicle: VehicleId,
  selectedContract: ContractId,
  prog: ProgressionSnapshot,
  wallet: WalletBalance,
): string {
  const selectedUnlocked = prog.sandboxUnlockAll || prog.unlockedVehicles.includes(selectedVehicle);
  const mapHtml = layout ? renderRouteMapSvg(layout, selectedContract) : "";
  return `
    <div class="parchment-card basecamp-card">
      <div class="basecamp-header">
        <div>
          <div class="modal-kicker">Basecamp Outpost — Vehicle Select</div>
          <h2>Pinefall Valley Dispatch</h2>
        </div>
        <div class="wallet-pill">
          <span class="gold">${wallet.coins} Coins</span>
          <span class="sep">·</span>
          <span class="pine">${wallet.timber} Timber</span>
        </div>
      </div>
      <div class="basecamp-body">
        <div class="basecamp-col">
          <div class="section-label">1. Select Hero Vehicle</div>
          <div class="veh-card-grid">${renderVehicleCardsHtml(selectedVehicle, prog, wallet)}</div>
        </div>
        <div class="basecamp-col">
          <div class="section-label">2. Wilderness Route Map</div>
          <div class="route-picker-row">
            ${mapHtml}
            <div class="contract-list">${renderContractsHtml(selectedContract, prog)}</div>
          </div>
          ${renderGarageUpgradesHtml(prog, wallet)}
        </div>
      </div>
      <div class="basecamp-footer">
        <div class="footer-left">
          <span class="legend-note"><i class="leg-safe"></i> Safe Road &nbsp; <i class="leg-risk"></i> Shortcut Hazard</span>
          <label class="sandbox-toggle"><input type="checkbox" id="chk-sandbox-unlock"${prog.sandboxUnlockAll ? " checked" : ""}/> Sandbox: Unlock All</label>
        </div>
        <button class="btn play-cta" id="btn-play-delivery" ${selectedUnlocked ? "" : "disabled"} type="button">${selectedUnlocked ? "PLAY" : "LOCKED"}</button>
      </div>
    </div>
  `;
}

export function renderSummaryHtml(
  summary: DeliverySummary,
  wallet: WalletBalance,
  stars: number,
  bestTimeSec: number | null,
): string {
  const bestLabel = bestTimeSec !== null ? formatModalTime(bestTimeSec) : formatModalTime(summary.elapsedSec);
  const starHint =
    stars >= 3
      ? "Perfect run with Return Salvage!"
      : stars === 2
        ? "Bring 100% cargo + Return Salvage for ★★★"
        : "Keep >= 75% cargo intact for ★★";
  return `
    <div class="parchment-card compact-card">
      <div class="modal-kicker">${summary.salvage ? "Return Salvage Complete" : "Delivery Complete"}</div>
      <h2>${summary.outpostLabel} Round Trip</h2>
      <div class="summary-stars">${renderStars(stars)}</div>
      <div class="modal-sub">${starHint}</div>
      <div class="summary-grid">
        <div class="sum-stat"><span class="k">Coins Earned</span><span class="v gold">+${summary.coinsEarned}</span></div>
        <div class="sum-stat"><span class="k">Timber Earned</span><span class="v pine">+${summary.timberEarned}</span></div>
        <div class="sum-stat"><span class="k">Cargo Intact</span><span class="v">${summary.intactPct}%</span></div>
        <div class="sum-stat"><span class="k">Time (Best ${bestLabel})</span><span class="v">${formatModalTime(summary.elapsedSec)}</span></div>
      </div>
      <div class="modal-wallet-note">Total Balance: <strong>${wallet.coins} Coins</strong> · <strong>${wallet.timber} Timber</strong></div>
      <button class="btn play-cta" id="btn-next-delivery" type="button">NEXT DELIVERY</button>
    </div>
  `;
}
