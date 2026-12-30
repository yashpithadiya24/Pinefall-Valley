import { describe, expect, it } from "vitest";
import {
  AUDIO_BUS_GAINS,
  ENGINE_DUCK_FACTOR,
  ENGINE_DUCK_RECOVERY_MS,
  computeDuckMultiplier,
  computeEngineTargetGain,
} from "../src/audio/AudioMixBus.ts";
import { ENGINE_LOWPASS_MAX_HZ, computeEngineFilterCutoffHz } from "../src/audio/VehicleEngineAudio.ts";
import { COYOTE_TIME_SEC, CoyoteTimeTracker, HIT_STOP_TIME_SCALE, HitStopTimer, SquashStretchSpring } from "../src/game/EntityFeel.ts";
import { DEFAULT_DECAL_CAPACITY, DecalRingBuffer } from "../src/viewer/DecalPool.ts";

describe("4-bus auto-ducking audio mixer & warm engine", () => {
  it("enforces exact bus levels, engine idle 0.05, hard cap <= 0.18, and Soft/Low/Off modes", () => {
    expect(AUDIO_BUS_GAINS.ambience).toBe(0.42);
    expect(AUDIO_BUS_GAINS.foley).toBe(0.60);
    expect(AUDIO_BUS_GAINS.sfx).toBe(0.70);
    expect(AUDIO_BUS_GAINS.engineMax).toBe(0.18);
    expect(AUDIO_BUS_GAINS.engineIdle).toBe(0.05);

    expect(computeEngineTargetGain(0, 0, "soft")).toBeCloseTo(0.05, 4);
    expect(computeEngineTargetGain(18, 0, "soft")).toBeCloseTo(0.05, 4); // coasting tapers to idle!
    expect(computeEngineTargetGain(50, 1.0, "soft", true)).toBeLessThanOrEqual(0.18);
    expect(computeEngineTargetGain(25, 1.0, "low")).toBeLessThan(computeEngineTargetGain(25, 1.0, "soft") * 0.6);
    expect(computeEngineTargetGain(25, 1.0, "off")).toBe(0);
  });

  it("ducks engineBus by -6 dB (0.5x) and recovers smoothly over 250 ms", () => {
    expect(computeDuckMultiplier(400)).toBe(ENGINE_DUCK_FACTOR);
    expect(computeDuckMultiplier(ENGINE_DUCK_RECOVERY_MS)).toBe(0.5);
    expect(computeDuckMultiplier(ENGINE_DUCK_RECOVERY_MS * 0.5)).toBeCloseTo(0.75, 4);
    expect(computeDuckMultiplier(0)).toBe(1.0);
  });

  it("strictly caps engine low-pass filter cutoff <= 480 Hz", () => {
    expect(ENGINE_LOWPASS_MAX_HZ).toBe(480);
    expect(computeEngineFilterCutoffHz(0, 0, false)).toBeLessThanOrEqual(480);
    expect(computeEngineFilterCutoffHz(90, 1.0, true)).toBeLessThanOrEqual(480);
  });
});

describe("DecalPool 120-slot ring buffer", () => {
  it("wraps around cleanly at capacity 120 and fades slots out at end of life", () => {
    const ring = new DecalRingBuffer(DEFAULT_DECAL_CAPACITY);
    expect(ring.capacity).toBe(120);
    for (let i = 0; i < 125; i++) {
      ring.stamp(i, 0, i, 0, 0.35, 0.75, i % 2 === 0, 10.0);
    }
    expect(ring.cursor).toBe(5);
    expect(ring.slots[0]?.x).toBe(120);
    expect(ring.getFade(ring.slots[0])).toBeCloseTo(1.0, 4);
    expect(ring.step(5.0)).toBe(120);
    expect(ring.getFade(ring.slots[0])).toBeCloseTo(0.5, 4);
    expect(ring.step(5.5)).toBe(0);
  });
});

describe("Entity feel: CoyoteTime, HitStop & SquashStretch", () => {
  it("grants 0.15 s coyote grace window after leaving ground and resets on landing", () => {
    const ct = new CoyoteTimeTracker();
    ct.update(0.016, true);
    expect(ct.canTriggerAction()).toBe(true);
    expect(ct.getRemainingSec()).toBeCloseTo(COYOTE_TIME_SEC, 4);
    ct.update(0.10, false);
    expect(ct.canTriggerAction()).toBe(true);
    ct.update(0.06, false);
    expect(ct.canTriggerAction()).toBe(false);
    ct.update(0.016, true);
    expect(ct.canTriggerAction()).toBe(true);
  });

  it("pulses ~45 ms micro hit-stop time-scale and recovers cleanly to 1.0", () => {
    const hs = new HitStopTimer();
    expect(hs.step(0.016)).toBe(1.0);
    hs.trigger(0.045);
    expect(hs.isActive()).toBe(true);
    expect(hs.step(0.016)).toBe(HIT_STOP_TIME_SCALE);
    expect(hs.step(0.04)).toBe(1.0);
    expect(hs.isActive()).toBe(false);
  });

  it("applies volume-preserving squash-and-stretch impulse that settles back to 1.0", () => {
    const sp = new SquashStretchSpring();
    sp.impulse(-1.8);
    const first = sp.step(0.03);
    expect(first.scaleY).toBeLessThan(1.0);
    expect(first.scaleXZ).toBeGreaterThan(1.0);
    expect(first.scaleY * first.scaleXZ * first.scaleXZ).toBeCloseTo(1.0, 3);
    for (let i = 0; i < 120; i++) sp.step(0.02);
    expect(sp.value).toBeCloseTo(1.0, 2);
  });
});
