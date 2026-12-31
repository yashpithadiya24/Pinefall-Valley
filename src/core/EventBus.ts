export type AppMode = "drive" | "viewer";
export type VehicleId = "trail_pickup" | "mud_buggy" | "timber_truck";
export type OutpostId = "basecamp" | "river_station" | "pine_ridge" | "summit_camp" | "firewatch_peak" | "timber_mill";
export type ContractId = "river_station" | "pine_ridge" | "summit_camp" | "firewatch_peak" | "timber_mill";
export type AccessoryId = "roof_lightbar" | "snorkel_exhaust" | "heavy_bullbar";
export type ProjectId = "east_gorge_bridge" | "summit_rockslide" | "basecamp_overhaul";
export type DeliveryPhase = "BASECAMP" | "OUTBOUND" | "UNLOAD_CHOICE" | "RETURN" | "SUMMARY";
export type RecoveryReason = "manual" | "water" | "flipped";
export type HazardKind = "bridge" | "mud" | "landslide" | "waterfall" | "wildlife" | "barricade";
export type WildlifeId = "grizzly_bank" | "stag_crossing";

export interface EventMap {
  "vehicle:swapped": { vehicleId: VehicleId; label: string };
  "vehicle:horn": { vehicleId: VehicleId; position: { x: number; y: number; z: number } };
  "vehicle:recovered": { vehicleId: VehicleId; reason: RecoveryReason };
  "mode:changed": { mode: AppMode };
  "cargo:wobble": { intensity: number; graceRatio: number; intact: number; total: number };
  "cargo:damaged": { intact: number; total: number; reason: "shock" | "flipped" };
  "delivery:state": { phase: DeliveryPhase; targetId: OutpostId | null };
  "delivery:complete": {
    outpostId: ContractId;
    coins: number;
    timber: number;
    intactPct: number;
    elapsedSec: number;
    salvage: boolean;
  };
  "hazard:mutated": { kind: HazardKind; id: string; message: string };
  "wildlife:shooed": { id: WildlifeId; bonusCoins: number; label: string };
  "barricade:smashed": { id: string; bonusCoins: number };
  "project:built": { id: ProjectId; costCoins: number };
  "accessory:changed": { vehicleId: VehicleId; accessoryId: AccessoryId; equipped: boolean };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private readonly listeners = new Map<keyof EventMap, Set<Listener<unknown>>>();

  on<K extends keyof EventMap>(event: K, listener: Listener<EventMap[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) { set = new Set(); this.listeners.set(event, set); }
    set.add(listener as Listener<unknown>);
    return () => this.off(event, listener);
  }

  off<K extends keyof EventMap>(event: K, listener: Listener<EventMap[K]>): void {
    this.listeners.get(event)?.delete(listener as Listener<unknown>);
  }

  emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) (fn as Listener<EventMap[K]>)(payload);
  }

  clear(): void { this.listeners.clear(); }
}
