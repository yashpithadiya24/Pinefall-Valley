import type * as THREE from "three";
import type { EventBus, OutpostId } from "../core/EventBus.ts";
import { SoundManager } from "../audio/SoundManager.ts";
import type { LoadedValley, ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import { CHECKPOST_SPECS } from "./CheckpostSpecs.ts";
import { buildCheckpostThemeProps, type CheckpostThemeRig } from "./CheckpostThemeProps.ts";
import { CraneSequenceController } from "./CraneSequenceController.ts";
import { evaluateParkingBay } from "./ParkingBayLogic.ts";
import { ParkingBayVisuals } from "./ParkingBayVisuals.ts";

export interface CheckpostFrameInput {
  dt: number;
  x: number; y: number; z: number;
  speedMps: number;
  groundedWheels: number;
  inMud: boolean;
  boosting: boolean;
  winchActive: boolean;
  riverDistM: number;
  waterfallDistM: number;
  stormActive: boolean;
  steelBridgeBuilt: boolean;
  targetOutpostId: OutpostId | null;
  phase: "BASECAMP" | "OUTBOUND" | "UNLOAD_CHOICE" | "RETURN" | "SUMMARY";
  hold: boolean;
}

/** Coordinates all 6 unique checkpost props, parking bays, crane load/unload arcs & WebAudio soundscape. */
export class CheckpostRuntime {
  readonly bays: ParkingBayVisuals;
  readonly crane: CraneSequenceController;
  readonly sound: SoundManager;
  private readonly theme: CheckpostThemeRig;
  private readonly groundY: (x: number, z: number) => number;
  private lastBayReadyId: OutpostId | null = null;
  private bayAlignedForTarget = false;

  constructor(
    bus: EventBus,
    scene: THREE.Scene,
    loader: ValleySceneLoader,
    loaded: LoadedValley,
    groundY: (x: number, z: number) => number,
  ) {
    this.groundY = groundY;
    this.theme = buildCheckpostThemeProps(loader, groundY);
    this.bays = new ParkingBayVisuals(groundY);
    this.crane = new CraneSequenceController(loaded.cranes);
    this.sound = new SoundManager(bus, loaded.layout);
    scene.add(this.theme.group, this.bays.group, this.crane.group);
  }

  unlockAudio(): void { this.sound.unlock(); }
  setMuted(muted: boolean): void { this.sound.setMuted(muted); }
  setPaused(paused: boolean): void { this.sound.setPaused(paused); }
  getEngineMode(): string { return this.sound.getEngineMode(); }
  cycleEngineMode(): string { return this.sound.cycleEngineMode(); }
  playBargeHorn(): void { this.sound.playBargeHorn(); }
  updateEngine(dt: number, vid: import("../core/EventBus.ts").VehicleId, speedKmh: number, throttle: number, pitchDeg: number, boosting: boolean): void {
    this.sound.updateEngine(dt, vid, speedKmh, throttle, pitchDeg, boosting);
  }
  isCraneBusy(): boolean { return this.crane.isActive(); }
  isBayAlignedForArrival(): boolean { return this.bayAlignedForTarget; }
  playWinchLatch(): void { this.sound.playWinchLatch(); }
  playRockfall(): void { this.sound.playRockfall(); }

  triggerLoad(
    outpostId: OutpostId,
    truckPos: { x: number; y: number; z: number },
    greedTier: 1 | 2 | 3,
    onImpact: () => void,
    onComplete: () => void,
  ): void {
    const spec = CHECKPOST_SPECS[outpostId];
    this.bays.setOnlyTarget(outpostId, "ready");
    this.crane.start(outpostId, "load", truckPos, this.groundY(spec.palletX, spec.palletZ), greedTier, {
      onEvent: (ev) => this.sound.handleCraneEvent(ev),
      onImpactDip: onImpact,
      onComplete: () => onComplete(),
    });
  }

  triggerUnload(
    outpostId: OutpostId,
    truckPos: { x: number; y: number; z: number },
    onImpactDip: () => void,
    onComplete: () => void,
  ): void {
    const spec = CHECKPOST_SPECS[outpostId];
    this.bays.setOnlyTarget(outpostId, "ready");
    this.crane.start(outpostId, "unload", truckPos, this.groundY(spec.palletX, spec.palletZ), 1, {
      onEvent: (ev) => this.sound.handleCraneEvent(ev),
      onImpactDip,
      onComplete: () => onComplete(),
    });
  }

  update(inp: CheckpostFrameInput): string | null {
    this.theme.update(inp.dt);
    this.bays.update(inp.dt);
    this.crane.update(inp.dt);
    this.sound.update(inp);

    const craneBadge = this.crane.getHudBadge();
    if (craneBadge) {
      this.bayAlignedForTarget = false;
      return craneBadge;
    }

    const activeLeg = inp.phase === "OUTBOUND" || inp.phase === "RETURN";
    if (!activeLeg || !inp.targetOutpostId || inp.hold) {
      this.bayAlignedForTarget = false;
      if (!activeLeg) {
        this.bays.setOnlyTarget(null);
        this.lastBayReadyId = null;
      }
      return null;
    }

    const spec = CHECKPOST_SPECS[inp.targetOutpostId];
    const evalRes = evaluateParkingBay(spec, inp.x, inp.z, inp.speedMps);
    this.bayAlignedForTarget = evalRes.inside && evalRes.stopped;

    if (this.bayAlignedForTarget) {
      this.bays.setOnlyTarget(inp.targetOutpostId, "ready");
      if (this.lastBayReadyId !== inp.targetOutpostId) {
        this.lastBayReadyId = inp.targetOutpostId;
        this.sound.playBayAligned();
      }
      return null;
    }

    this.lastBayReadyId = null;
    this.bays.setOnlyTarget(inp.targetOutpostId, "waiting");
    return evalRes.badge === "STOP" ? "STOP" : evalRes.badge === "PARK" ? "PARK" : null;
  }

  dispose(): void {
    this.theme.dispose();
    this.bays.dispose();
    this.crane.dispose();
    this.sound.dispose();
  }
}
