import type { EventBus, VehicleId, WildlifeId } from "../core/EventBus.ts";

export interface BridgeWearRecord {
  id: string;
  crossedOutbound: boolean;
  wearLevel: number;
  tiltedIndices: number[];
}

export interface FallenBoulderRecord {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  variant: "a" | "b";
}

export interface WildlifeState {
  id: WildlifeId;
  label: string;
  shooed: boolean;
  spooked: boolean;
}

export interface SerializedTrailState {
  bridges: BridgeWearRecord[];
  mudDeepened: boolean;
  mudDragExtra: number;
  landslideTriggered: boolean;
  boulders: FallenBoulderRecord[];
  waterfallEnteredCount: number;
  wildlife: WildlifeState[];
}

export const ECO_WILDLIFE_BONUS_COINS = 25;

// Serializable Living Trail ledger tracking persistent outbound hazard mutations for the return trip.
export class TrailStateLedger {
  private readonly bus: EventBus;
  private readonly bridges = new Map<string, BridgeWearRecord>();
  private readonly wildlife = new Map<WildlifeId, WildlifeState>();
  mudDeepened = false;
  mudDragExtra = 0;
  landslideTriggered = false;
  boulders: FallenBoulderRecord[] = [];
  waterfallEnteredCount = 0;
  inWaterfallSpray = false;

  constructor(bus: EventBus) {
    this.bus = bus;
    this.reset();
  }

  reset(): void {
    this.bridges.clear();
    this.bridges.set("bridge_wf", { id: "bridge_wf", crossedOutbound: false, wearLevel: 0, tiltedIndices: [] });
    this.bridges.set("bridge_safe", { id: "bridge_safe", crossedOutbound: false, wearLevel: 0, tiltedIndices: [] });
    this.mudDeepened = false;
    this.mudDragExtra = 0;
    this.landslideTriggered = false;
    this.boulders = [];
    this.waterfallEnteredCount = 0;
    this.inWaterfallSpray = false;
    this.wildlife.clear();
    this.wildlife.set("grizzly_bank", { id: "grizzly_bank", label: "Grizzly Bear", shooed: false, spooked: false });
    this.wildlife.set("stag_crossing", { id: "stag_crossing", label: "Valley Stag", shooed: false, spooked: false });
  }

  recordBridgeWear(bridgeId: string, vehicleId: VehicleId, plankIndices: number[]): boolean {
    const rec = this.bridges.get(bridgeId);
    if (!rec || rec.crossedOutbound) return false;
    rec.crossedOutbound = true;
    rec.wearLevel = vehicleId === "timber_truck" ? 1.5 : 1.0;
    rec.tiltedIndices = [...plankIndices];
    this.bus.emit("hazard:mutated", {
      kind: "bridge",
      id: bridgeId,
      message: "Bridge planks weakened — drive slow on return!",
    });
    return true;
  }

  getBridge(bridgeId: string): BridgeWearRecord | undefined {
    return this.bridges.get(bridgeId);
  }

  recordMudDeepened(): boolean {
    if (this.mudDeepened) return false;
    this.mudDeepened = true;
    this.mudDragExtra = 0.30;
    this.bus.emit("hazard:mutated", {
      kind: "mud",
      id: "mud_basin",
      message: "Mud ruts deepened — +30% drag on return!",
    });
    return true;
  }

  recordLandslide(boulders: FallenBoulderRecord[]): boolean {
    if (this.landslideTriggered) return false;
    this.landslideTriggered = true;
    this.boulders = boulders.map((b) => ({ ...b }));
    this.bus.emit("hazard:mutated", {
      kind: "landslide",
      id: "landslide_shelf",
      message: "Landslide! Boulders on cliff shelf for return!",
    });
    return true;
  }

  setWaterfallSpray(inside: boolean): boolean {
    const changed = inside && !this.inWaterfallSpray;
    this.inWaterfallSpray = inside;
    if (changed) {
      this.waterfallEnteredCount += 1;
      if (this.waterfallEnteredCount === 1) {
        this.bus.emit("hazard:mutated", {
          kind: "waterfall",
          id: "waterfall_spray",
          message: "Waterfall spray — slick grip (-25%)!",
        });
      }
    }
    return changed;
  }

  shooWildlife(id: WildlifeId): boolean {
    const rec = this.wildlife.get(id);
    if (!rec || rec.shooed) return false;
    rec.shooed = true;
    this.bus.emit("wildlife:shooed", { id, bonusCoins: ECO_WILDLIFE_BONUS_COINS, label: rec.label });
    this.bus.emit("hazard:mutated", {
      kind: "wildlife",
      id,
      message: `${rec.label} shooed safely (+${ECO_WILDLIFE_BONUS_COINS} c)!`,
    });
    return true;
  }

  spookWildlife(id: WildlifeId): boolean {
    const rec = this.wildlife.get(id);
    if (!rec || rec.shooed || rec.spooked) return false;
    rec.spooked = true;
    this.bus.emit("hazard:mutated", {
      kind: "wildlife",
      id,
      message: `${rec.label} startled! Honk (H) next time!`,
    });
    return true;
  }

  getWildlife(id: WildlifeId): WildlifeState | undefined {
    return this.wildlife.get(id);
  }

  serialize(): SerializedTrailState {
    return {
      bridges: [...this.bridges.values()].map((b) => ({ ...b, tiltedIndices: [...b.tiltedIndices] })),
      mudDeepened: this.mudDeepened,
      mudDragExtra: this.mudDragExtra,
      landslideTriggered: this.landslideTriggered,
      boulders: this.boulders.map((b) => ({ ...b })),
      waterfallEnteredCount: this.waterfallEnteredCount,
      wildlife: [...this.wildlife.values()].map((w) => ({ ...w })),
    };
  }
}
