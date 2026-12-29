import type { ContractId } from "../core/EventBus.ts";
import type { ValleyLayout } from "../map/ValleyTypes.ts";
import { CONTRACT_ORDER, DELIVERY_CONTRACTS } from "./Contracts.ts";
import type { DeliverySummary, WalletBalance } from "./DeliveryLoop.ts";
import type { ProgressionSnapshot } from "./ProgressionStore.ts";
import { renderRouteMapSvg } from "./RouteMapSvg.ts";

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

export function renderContractsModalHtml(
  layout: ValleyLayout | null,
  selectedContract: ContractId,
  prog: ProgressionSnapshot,
  wallet: WalletBalance,
  activeVehicleLabel: string,
): string {
  const mapHtml = layout ? renderRouteMapSvg(layout, selectedContract) : "";
  return `
    <div class="parchment-card contracts-card modal-has-close">
      <button class="modal-close-x" id="btn-close-contracts" type="button" aria-label="Close Contracts">✕</button>
      <div class="basecamp-header">
        <div>
          <div class="modal-kicker">Basecamp Dispatch · ${activeVehicleLabel}</div>
          <h2>Delivery Contracts</h2>
        </div>
        <div class="wallet-pill">
          <span class="gold">${wallet.coins} Coins</span>
          <span class="sep">·</span>
          <span class="pine">${wallet.timber} Timber</span>
        </div>
      </div>
      <div class="route-picker-row wide">
        ${mapHtml}
        <div class="contract-list">${renderContractsHtml(selectedContract, prog)}</div>
      </div>
      <div class="basecamp-footer">
        <div class="footer-left">
          <span class="legend-note"><i class="leg-safe"></i> Safe Road &nbsp; <i class="leg-risk"></i> Shortcut Hazard</span>
          <button class="btn" id="btn-contracts-to-garage" type="button">Open Garage</button>
        </div>
        <button class="btn play-cta" id="btn-play-delivery" type="button">PLAY</button>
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
