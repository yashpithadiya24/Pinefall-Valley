import type { ContractId } from "../core/EventBus.ts";
import type { ValleyLayout } from "../map/ValleyTypes.ts";
import {
  CONTRACT_MODIFIERS, CONTRACT_ORDER, DELIVERY_CONTRACTS, GREED_TIERS, MODIFIER_ORDER,
  type ContractModifier, type GreedTier,
} from "./Contracts.ts";
import { DAILY_MEDAL_BONUS, type DailyChallengeSpec, type DailyStreakState } from "./DailyChallenge.ts";
import type { DeliverySummary, WalletBalance } from "./DeliveryLoop.ts";
import type { ProgressionSnapshot } from "./ProgressionStore.ts";
import { renderRouteMapSvg } from "./RouteMapSvg.ts";
import { VEHICLE_CONFIGS } from "./VehicleConfigs.ts";
import type { WeatherMode } from "./WeatherSystem.ts";

export function formatModalTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function renderStars(earned: number): string {
  const c = Math.max(0, Math.min(3, Math.round(earned)));
  return `<span class="star-row" aria-label="${c} of 3 stars">${[0, 1, 2].map((i) => `<span class="star${i < c ? " lit" : ""}">★</span>`).join("")}</span>`;
}

export function renderContractsHtml(selectedContract: ContractId, prog: ProgressionSnapshot): string {
  return CONTRACT_ORDER.map((id) => {
    const c = DELIVERY_CONTRACTS[id]; const rec = prog.contractRecords[id];
    const best = rec.bestTimeSec !== null ? `Best ${formatModalTime(rec.bestTimeSec)}` : "No record";
    return `
      <button class="contract-card${id === selectedContract ? " selected" : ""}" data-contract="${id}" type="button">
        <div class="contract-head"><strong>${c.label}</strong><span class="badge">${c.lengthLabel} · ${c.difficulty}</span></div>
        <div class="contract-routes">${c.routesSummary}</div>
        <div class="contract-foot">
          <span class="contract-reward">${c.rewardCoins} c · ${c.rewardTimber} t</span>
          <span class="contract-record">${renderStars(rec.stars)} <small>${best}</small></span>
        </div>
      </button>`;
  }).join("");
}

function renderDailyCard(spec: DailyChallengeSpec | null, state: DailyStreakState | null): string {
  if (!spec || !state) return "";
  const claimedToday = state.claimedDate === spec.dateKey;
  const routeLabel = DELIVERY_CONTRACTS[spec.contractId].label;
  const vehLabel = VEHICLE_CONFIGS[spec.vehicleId].shortLabel;
  const sky = spec.weather === "dusk_storm" ? "⛈ Storm" : "☀ Clear";
  const badge = claimedToday ? `✓ ${state.claimedMedal.toUpperCase()}` : `🔥 ${state.streak} DAY STREAK`;
  return `
    <div class="daily-card">
      <div class="daily-meta">
        <div class="daily-top"><strong>★ DAILY CHALLENGE</strong><span class="daily-streak">${badge}</span></div>
        <div class="daily-desc">${routeLabel} · ${vehLabel} · ${sky} · <strong>${spec.label}</strong></div>
        <div class="daily-medals">
          <span>🥇 ${formatModalTime(spec.goldSec)} (+${DAILY_MEDAL_BONUS.gold}c)</span>
          <span>🥈 ${formatModalTime(spec.silverSec)} (+${DAILY_MEDAL_BONUS.silver}c)</span>
          <span>🥉 ${formatModalTime(spec.bronzeSec)} (+${DAILY_MEDAL_BONUS.bronze}c)</span>
        </div>
      </div>
      <button class="btn daily-play-btn" id="btn-play-daily" type="button">${claimedToday ? "REPLAY" : "PLAY DAILY"}</button>
    </div>`;
}

export function renderContractsModalHtml(
  layout: ValleyLayout | null, selectedContract: ContractId, prog: ProgressionSnapshot,
  wallet: WalletBalance, activeVehicleLabel: string, greed: GreedTier, modifier: ContractModifier,
  weather: WeatherMode, dailySpec: DailyChallengeSpec | null = null, dailyState: DailyStreakState | null = null,
): string {
  const mapHtml = layout ? renderRouteMapSvg(layout, selectedContract) : "";
  const greedHtml = ([1, 2, 3] as const).map((g) => `<button class="chip-btn${g === greed ? " active greed-" + g : ""}" data-greed="${g}" type="button">${GREED_TIERS[g].label} <strong>${GREED_TIERS[g].mult}×</strong></button>`).join("");
  const modHtml = MODIFIER_ORDER.map((m) => `<button class="chip-btn${m === modifier ? " active" : ""}" data-mod="${m}" type="button" title="${CONTRACT_MODIFIERS[m].badgeText}">${CONTRACT_MODIFIERS[m].shortLabel}</button>`).join("");
  return `
    <div class="parchment-card contracts-card modal-has-close">
      <button class="modal-close-x" id="btn-close-contracts" type="button" aria-label="Close Contracts">✕</button>
      <div class="basecamp-header">
        <div><div class="modal-kicker">Basecamp Dispatch · ${activeVehicleLabel}</div><h2>Delivery Contracts</h2></div>
        <div class="wallet-pill"><span class="gold">${wallet.coins} Coins</span><span class="sep">·</span><span class="pine">${wallet.timber} Timber</span></div>
      </div>
      ${renderDailyCard(dailySpec, dailyState)}
      <div class="route-picker-row wide">${mapHtml}<div class="contract-list">${renderContractsHtml(selectedContract, prog)}</div></div>
      <div class="fun-picker-rows">
        <div class="picker-group"><span class="picker-label">Stack</span>${greedHtml}</div>
        <div class="picker-group"><span class="picker-label">Mode</span>${modHtml}</div>
        <div class="picker-group"><span class="picker-label">Sky</span>
          <button class="chip-btn${weather === "sunny" ? " active" : ""}" data-weather="sunny" type="button">☀ Sunny</button>
          <button class="chip-btn${weather === "dusk_storm" ? " active storm" : ""}" data-weather="dusk_storm" type="button">⛈ Storm</button>
        </div>
      </div>
      <div class="basecamp-footer">
        <div class="footer-left">
          <span class="legend-note"><i class="leg-safe"></i> Safe &nbsp; <i class="leg-risk"></i> Shortcut</span>
          <button class="btn" id="btn-contracts-to-garage" type="button">Garage</button>
          <button class="btn" id="btn-contracts-to-rebuild" type="button">🏗 Rebuild</button>
        </div>
        <button class="btn play-cta" id="btn-play-delivery" type="button">PLAY (${greed}×)</button>
      </div>
    </div>`;
}

export function renderSummaryHtml(
  summary: DeliverySummary, wallet: WalletBalance, stars: number, bestTimeSec: number | null,
): string {
  const bestLabel = bestTimeSec !== null ? formatModalTime(bestTimeSec) : formatModalTime(summary.elapsedSec);
  const starHint = stars >= 3 ? "Perfect run with Return Salvage!" : stars === 2 ? "Bring 100% cargo + Return Salvage for ★★★" : "Keep >= 75% cargo intact for ★★";
  return `
    <div class="parchment-card compact-card">
      <div class="modal-kicker">${summary.greedTier}× ${CONTRACT_MODIFIERS[summary.modifier].label}${summary.rushWon ? " · RUSH WON" : ""}</div>
      <h2>${summary.outpostLabel} Round Trip</h2>
      <div class="summary-stars">${renderStars(stars)}</div>
      <div class="modal-sub">${starHint}${summary.comboBonusCoins > 0 ? ` · Combos +${summary.comboBonusCoins}c` : ""}${summary.flareBonusCoins > 0 ? ` · Flare +${summary.flareBonusCoins}c` : ""}</div>
      <div class="summary-grid">
        <div class="sum-stat"><span class="k">Coins Earned</span><span class="v gold">+${summary.coinsEarned}</span></div>
        <div class="sum-stat"><span class="k">Timber Earned</span><span class="v pine">+${summary.timberEarned}</span></div>
        <div class="sum-stat"><span class="k">Cargo Intact</span><span class="v">${summary.intactPct}%</span></div>
        <div class="sum-stat"><span class="k">Time (Best ${bestLabel})</span><span class="v">${formatModalTime(summary.elapsedSec)}</span></div>
      </div>
      <div class="modal-wallet-note">Total Balance: <strong>${wallet.coins} Coins</strong> · <strong>${wallet.timber} Timber</strong></div>
      <button class="btn play-cta" id="btn-next-delivery" type="button">NEXT DELIVERY</button>
    </div>`;
}
