import {
  PARKING_BAY_LENGTH_M,
  PARKING_BAY_WIDTH_M,
  PARKING_STOP_SPEED_MPS,
  type CheckpostSpec,
} from "./CheckpostSpecs.ts";

export type BayBadge = "PARK" | "STOP" | "READY" | null;

export interface BayAlignmentResult {
  inside: boolean;
  stopped: boolean;
  distM: number;
  localX: number;
  localZ: number;
  badge: BayBadge;
}

const BAY_MARGIN_W = 0.65;
const BAY_MARGIN_L = 0.9;
const BAY_PROMPT_DIST_M = 28.0;

/** Evaluates whether the player truck is aligned inside the loading bay and stopped (< 1.2 m/s). */
export function evaluateParkingBay(
  spec: CheckpostSpec,
  x: number,
  z: number,
  speedMps: number,
): BayAlignmentResult {
  const dx = x - spec.bayX;
  const dz = z - spec.bayZ;
  const c = Math.cos(spec.bayYaw);
  const s = Math.sin(spec.bayYaw);
  const localX = dx * c - dz * s;
  const localZ = dx * s + dz * c;
  const halfW = PARKING_BAY_WIDTH_M * 0.5 + BAY_MARGIN_W;
  const halfL = PARKING_BAY_LENGTH_M * 0.5 + BAY_MARGIN_L;
  const inside = Math.abs(localX) <= halfW && Math.abs(localZ) <= halfL;
  const stopped = Math.abs(speedMps) < PARKING_STOP_SPEED_MPS;
  const distM = Math.hypot(dx, dz);

  let badge: BayBadge = null;
  if (inside) badge = stopped ? "READY" : "STOP";
  else if (distM <= BAY_PROMPT_DIST_M) badge = "PARK";

  return { inside, stopped, distM, localX, localZ, badge };
}

export const CRANE_SEQ_STAGE1_END = 0.5;
export const CRANE_SEQ_STAGE2_END = 1.5;
export const CRANE_SEQ_TOTAL_SEC = 2.2;

export type CraneStage = "idle" | "approach" | "lift_slew" | "lower_release";
export type CraneEvent = "beep" | "latch" | "lift" | "release" | "ratchet" | "done";

export interface CraneSequenceState {
  active: boolean;
  mode: "load" | "unload";
  elapsed: number;
  stage: CraneStage;
  firedBeep: boolean;
  firedLatch: boolean;
  firedLift: boolean;
  firedRelease: boolean;
  firedRatchet: boolean;
}

export function createIdleCraneState(): CraneSequenceState {
  return {
    active: false,
    mode: "load",
    elapsed: 0,
    stage: "idle",
    firedBeep: false,
    firedLatch: false,
    firedLift: false,
    firedRelease: false,
    firedRatchet: false,
  };
}

export function startCraneState(mode: "load" | "unload"): CraneSequenceState {
  return {
    active: true,
    mode,
    elapsed: 0,
    stage: "approach",
    firedBeep: false,
    firedLatch: false,
    firedLift: false,
    firedRelease: false,
    firedRatchet: false,
  };
}

/** Deterministic 3-stage (~2.2 s) crane load/unload state machine stepper. */
export function stepCraneState(state: CraneSequenceState, dt: number): {
  events: CraneEvent[];
  stageProgress: number;
} {
  const events: CraneEvent[] = [];
  if (!state.active) return { events, stageProgress: 0 };

  if (!state.firedBeep) {
    state.firedBeep = true;
    events.push("beep");
  }
  state.elapsed = Math.min(CRANE_SEQ_TOTAL_SEC, state.elapsed + Math.max(0, dt));
  const t = state.elapsed;

  if (t < CRANE_SEQ_STAGE1_END) {
    state.stage = "approach";
    return { events, stageProgress: t / CRANE_SEQ_STAGE1_END };
  }

  if (!state.firedLatch) { state.firedLatch = true; events.push("latch"); }
  if (t < CRANE_SEQ_STAGE2_END) {
    state.stage = "lift_slew";
    if (!state.firedLift) { state.firedLift = true; events.push("lift"); }
    return { events, stageProgress: (t - CRANE_SEQ_STAGE1_END) / (CRANE_SEQ_STAGE2_END - CRANE_SEQ_STAGE1_END) };
  }

  state.stage = "lower_release";
  const p = (t - CRANE_SEQ_STAGE2_END) / (CRANE_SEQ_TOTAL_SEC - CRANE_SEQ_STAGE2_END);
  if (p >= 0.45 && !state.firedRelease) { state.firedRelease = true; events.push("release"); }
  if (p >= 0.72 && !state.firedRatchet) { state.firedRatchet = true; events.push("ratchet"); }
  if (t >= CRANE_SEQ_TOTAL_SEC) {
    state.active = false;
    state.stage = "idle";
    events.push("done");
  }
  return { events, stageProgress: Math.min(1, p) };
}
