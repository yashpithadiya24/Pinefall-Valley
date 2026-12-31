import type { ContractId, DeliveryPhase, EventBus, OutpostId, VehicleId } from "../core/EventBus.ts";
import type { OutpostPlacement } from "../map/ValleyTypes.ts";
import { CONTRACT_MODIFIERS, DELIVERY_CONTRACTS, SALVAGE_BONUS_MULTIPLIER, type ContractModifier, type GreedTier } from "./Contracts.ts";

export const ARRIVAL_RADIUS_M = 11.0;
export const ARRIVAL_MAX_SPEED_MPS = 4.5;
const STORAGE_KEY = "pinefall_valley_wallet_v1";

export interface WalletBalance { coins: number; timber: number; }
export interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void; }

export interface DeliverySnapshot {
  phase: DeliveryPhase; contractId: ContractId; vehicleId: VehicleId; targetId: OutpostId | null;
  progressPct: number; elapsedSec: number; rushTimeLeftSec: number | null;
  salvageLoaded: boolean; greedTier: GreedTier; modifier: ContractModifier;
  cargoIntact: number; cargoTotal: number; comboBonusCoins: number; wallet: WalletBalance;
}

export interface DeliverySummary {
  outpostId: ContractId; outpostLabel: string; coinsEarned: number; timberEarned: number;
  comboBonusCoins: number; flareBonusCoins: number; greedTier: GreedTier; modifier: ContractModifier;
  rushWon: boolean; intactPct: number; elapsedSec: number; salvage: boolean;
}

function defaultStorage(): StorageLike | null { try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; } }

export class DeliveryLoop {
  private readonly outposts = new Map<OutpostId, OutpostPlacement>();
  private readonly bus: EventBus;
  private readonly storage: StorageLike | null;
  private phase: DeliveryPhase = "BASECAMP";
  private contractId: ContractId = "river_station";
  private vehicleId: VehicleId = "trail_pickup";
  private greedTier: GreedTier = 1;
  private modifier: ContractModifier = "standard";
  private elapsedSec = 0;
  private legStartDist = 1;
  private progressPct = 0;
  private outboundRatio = 1;
  private salvageLoaded = false;
  private cargoIntact = 0;
  private cargoTotal = 0;
  private comboBonusCoins = 0;
  private flareBonusCoins = 0;
  private payoutBonusMult = 1.0;
  private wallet: WalletBalance = { coins: 0, timber: 0 };
  private lastSummary: DeliverySummary | null = null;

  constructor(bus: EventBus, outposts: OutpostPlacement[], storage: StorageLike | null = defaultStorage()) {
    this.bus = bus; this.storage = storage;
    for (const op of outposts) this.outposts.set(op.id, op);
    this.wallet = this.loadWallet();
  }

  private loadWallet(): WalletBalance {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (!raw) return { coins: 0, timber: 0 };
      const p = JSON.parse(raw) as Partial<WalletBalance>;
      return { coins: Number.isFinite(p.coins) ? Math.max(0, Math.round(p.coins!)) : 0, timber: Number.isFinite(p.timber) ? Math.max(0, Math.round(p.timber!)) : 0 };
    } catch { return { coins: 0, timber: 0 }; }
  }
  private saveWallet(): void { try { this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.wallet)); } catch { /* blocked */ } }

  getPhase(): DeliveryPhase { return this.phase; }
  getContractId(): ContractId { return this.contractId; }
  getVehicleId(): VehicleId { return this.vehicleId; }
  getGreedTier(): GreedTier { return this.greedTier; }
  getModifier(): ContractModifier { return this.modifier; }
  getWallet(): WalletBalance { return { ...this.wallet }; }
  getLastSummary(): DeliverySummary | null { return this.lastSummary; }

  addBonusCoins(amount: number): void {
    this.wallet = { ...this.wallet, coins: this.wallet.coins + Math.max(0, Math.round(amount)) };
    this.saveWallet();
  }
  recordFlareBonus(amount: number): void {
    this.flareBonusCoins += Math.max(0, Math.round(amount));
    this.addBonusCoins(amount);
  }
  setRunComboBonus(amount: number): void { this.comboBonusCoins = Math.max(0, Math.round(amount)); }
  setPayoutMultiplier(mult: number): void { this.payoutBonusMult = Math.max(1.0, mult); }

  spend(coins: number, timber = 0): boolean {
    const c = Math.max(0, Math.round(coins)); const t = Math.max(0, Math.round(timber));
    if (this.wallet.coins < c || this.wallet.timber < t) return false;
    this.wallet = { coins: this.wallet.coins - c, timber: this.wallet.timber - t };
    this.saveWallet();
    return true;
  }

  resetSave(): void { this.wallet = { coins: 0, timber: 0 }; this.saveWallet(); }

  getTargetId(): OutpostId | null {
    if (this.phase === "OUTBOUND") return this.contractId;
    if (this.phase === "RETURN") return "basecamp";
    return null;
  }
  getTargetOutpost(): OutpostPlacement | null { const id = this.getTargetId(); return id ? this.outposts.get(id) ?? null : null; }

  openBasecamp(): void {
    this.phase = "BASECAMP"; this.progressPct = 0; this.elapsedSec = 0; this.salvageLoaded = false;
    this.comboBonusCoins = 0; this.flareBonusCoins = 0;
    this.emitState();
  }

  startDelivery(
    vehicleId: VehicleId, contractId: ContractId, cargoTotal: number,
    greedTier: GreedTier = 1, modifier: ContractModifier = "standard",
  ): void {
    this.vehicleId = vehicleId; this.contractId = contractId; this.greedTier = greedTier; this.modifier = modifier;
    this.phase = "OUTBOUND"; this.elapsedSec = 0; this.salvageLoaded = false; this.outboundRatio = 1;
    this.cargoTotal = cargoTotal; this.cargoIntact = cargoTotal; this.progressPct = 0;
    this.comboBonusCoins = 0; this.flareBonusCoins = 0;
    const base = this.outposts.get("basecamp"); const target = this.outposts.get(contractId);
    this.legStartDist = base && target ? Math.max(20, Math.hypot(target.x - base.x, target.z - base.z)) : 120;
    this.emitState();
  }

  syncCargo(intact: number, total: number): void { this.cargoIntact = intact; this.cargoTotal = total; }

  getRushTimeLeftSec(): number | null {
    if (this.modifier !== "rush") return null;
    return Math.max(0, DELIVERY_CONTRACTS[this.contractId].rushLimitSec - this.elapsedSec);
  }

  update(dt: number, x: number, z: number, speedMps: number, allowArrival = true): DeliveryPhase | null {
    if (this.phase !== "OUTBOUND" && this.phase !== "RETURN") return null;
    this.elapsedSec += dt;
    const target = this.getTargetOutpost();
    if (!target) return null;
    const dist = Math.hypot(x - target.x, z - target.z);
    this.progressPct = Math.max(0, Math.min(100, Math.round((1 - dist / this.legStartDist) * 100)));
    if (allowArrival && dist <= ARRIVAL_RADIUS_M && Math.abs(speedMps) <= ARRIVAL_MAX_SPEED_MPS) {
      if (this.phase === "OUTBOUND") {
        this.outboundRatio = this.cargoTotal > 0 ? this.cargoIntact / this.cargoTotal : 1;
        this.phase = "UNLOAD_CHOICE"; this.progressPct = 100; this.emitState(); return "UNLOAD_CHOICE";
      }
      this.completeDelivery(); return "SUMMARY";
    }
    return null;
  }

  chooseReturn(loadSalvage: boolean, salvageCargoTotal = 0): void {
    if (this.phase !== "UNLOAD_CHOICE") return;
    this.salvageLoaded = loadSalvage;
    this.cargoTotal = loadSalvage ? salvageCargoTotal : 0; this.cargoIntact = this.cargoTotal;
    this.phase = "RETURN"; this.progressPct = 0;
    const base = this.outposts.get("basecamp"); const from = this.outposts.get(this.contractId);
    this.legStartDist = base && from ? Math.max(20, Math.hypot(base.x - from.x, base.z - from.z)) : 120;
    this.emitState();
  }

  private completeDelivery(): void {
    const contract = DELIVERY_CONTRACTS[this.contractId];
    const returnRatio = this.salvageLoaded && this.cargoTotal > 0 ? this.cargoIntact / this.cargoTotal : 1;
    const combinedRatio = this.salvageLoaded ? this.outboundRatio * 0.65 + returnRatio * 0.35 : this.outboundRatio;
    const intactPct = Math.round(Math.max(0, Math.min(1, combinedRatio)) * 100);
    const integrityFactor = 0.5 + 0.5 * Math.max(0, Math.min(1, combinedRatio));
    const salvageMult = this.salvageLoaded ? SALVAGE_BONUS_MULTIPLIER : 1.0;
    const rushWon = this.modifier === "rush" && this.elapsedSec <= contract.rushLimitSec;
    const modMult =
      this.modifier === "rush" ? (rushWon ? CONTRACT_MODIFIERS.rush.bonusMult : 1.0) :
      this.modifier === "fragile" ? (intactPct >= 100 ? CONTRACT_MODIFIERS.fragile.bonusMult : 1.0) :
      this.modifier === "storm" ? CONTRACT_MODIFIERS.storm.bonusMult : 1.0;

    const totalMult = this.greedTier * integrityFactor * salvageMult * modMult * this.payoutBonusMult;
    const coinsEarned = Math.round(contract.rewardCoins * totalMult) + this.comboBonusCoins;
    const timberEarned = Math.round(contract.rewardTimber * totalMult);

    this.wallet = { coins: this.wallet.coins + coinsEarned, timber: this.wallet.timber + timberEarned };
    this.saveWallet();
    this.phase = "SUMMARY"; this.progressPct = 100;
    this.lastSummary = {
      outpostId: this.contractId, outpostLabel: contract.label,
      coinsEarned: coinsEarned + this.flareBonusCoins, timberEarned,
      comboBonusCoins: this.comboBonusCoins, flareBonusCoins: this.flareBonusCoins,
      greedTier: this.greedTier, modifier: this.modifier, rushWon, intactPct,
      elapsedSec: this.elapsedSec, salvage: this.salvageLoaded,
    };
    this.emitState();
    this.bus.emit("delivery:complete", {
      outpostId: this.contractId, coins: this.lastSummary.coinsEarned, timber: timberEarned,
      intactPct, elapsedSec: this.elapsedSec, salvage: this.salvageLoaded,
    });
  }

  getSnapshot(): DeliverySnapshot {
    return {
      phase: this.phase, contractId: this.contractId, vehicleId: this.vehicleId, targetId: this.getTargetId(),
      progressPct: this.progressPct, elapsedSec: this.elapsedSec, rushTimeLeftSec: this.getRushTimeLeftSec(),
      salvageLoaded: this.salvageLoaded, greedTier: this.greedTier, modifier: this.modifier,
      cargoIntact: this.cargoIntact, cargoTotal: this.cargoTotal,
      comboBonusCoins: this.comboBonusCoins, wallet: { ...this.wallet },
    };
  }
  private emitState(): void { this.bus.emit("delivery:state", { phase: this.phase, targetId: this.getTargetId() }); }
}
