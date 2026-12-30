import type { VehicleId } from "../core/EventBus.ts";
import { computeEngineTargetGain, type AudioMixBus } from "./AudioMixBus.ts";

export const ENGINE_LOWPASS_MAX_HZ = 480;

/** Pure clamped engine low-pass cutoff (strictly <= 480 Hz to prevent harsh >800 Hz buzz). */
export function computeEngineFilterCutoffHz(speedKmh: number, throttle: number, boosting: boolean): number {
  const load = Math.abs(throttle);
  const speedFrac = Math.min(1, speedKmh / 32);
  const raw = 175 + speedFrac * 170 + load * 95 + (boosting ? 45 : 0);
  return Math.min(ENGINE_LOWPASS_MAX_HZ, Math.max(140, raw));
}

/**
 * Warm, non-fatiguing vehicle engine purr using sine + triangle sub-fundamental (45-105 Hz)
 * and a softly filtered mechanical layer strictly low-pass capped at <= 480 Hz.
 */
export class VehicleEngineAudio {
  private readonly ctx: AudioContext;
  private readonly mixer: AudioMixBus;
  private readonly fundOsc: OscillatorNode;
  private readonly subOsc: OscillatorNode;
  private readonly mechOsc: OscillatorNode;
  private readonly lowpass: BiquadFilterNode;
  private readonly layerGain: GainNode;
  private targetBusGain = 0.05;

  constructor(ctx: AudioContext, mixer: AudioMixBus) {
    this.ctx = ctx;
    this.mixer = mixer;

    this.lowpass = ctx.createBiquadFilter();
    this.lowpass.type = "lowpass";
    this.lowpass.frequency.value = 210;
    this.lowpass.Q.value = 0.85;

    this.layerGain = ctx.createGain();
    this.layerGain.gain.value = 0.9;
    this.lowpass.connect(this.layerGain).connect(mixer.engineBus);

    // Warm sine fundamental (45-105 Hz)
    this.fundOsc = ctx.createOscillator();
    this.fundOsc.type = "sine";
    this.fundOsc.frequency.value = 52;
    const fGain = ctx.createGain(); fGain.gain.value = 0.62;
    this.fundOsc.connect(fGain).connect(this.lowpass);
    this.fundOsc.start();

    // Soft triangle sub-fundamental (half-octave rumble)
    this.subOsc = ctx.createOscillator();
    this.subOsc.type = "triangle";
    this.subOsc.frequency.value = 26;
    const sGain = ctx.createGain(); sGain.gain.value = 0.34;
    this.subOsc.connect(sGain).connect(this.lowpass);
    this.subOsc.start();

    // Very soft triangle mechanical warmth (zero harsh sawtooth/square harmonics)
    this.mechOsc = ctx.createOscillator();
    this.mechOsc.type = "triangle";
    this.mechOsc.frequency.value = 104;
    const mGain = ctx.createGain(); mGain.gain.value = 0.14;
    this.mechOsc.connect(mGain).connect(this.lowpass);
    this.mechOsc.start();
  }

  update(
    dt: number,
    vehicleId: VehicleId,
    speedKmh: number,
    throttle: number,
    pitchDeg: number,
    boosting = false,
  ): void {
    const now = this.ctx.currentTime;
    const baseHz = vehicleId === "timber_truck" ? 45 : vehicleId === "mud_buggy" ? 62 : 52;
    const load = Math.abs(throttle);
    const uphillLoad = Math.max(0, pitchDeg - 3) * 0.025;
    const speedFrac = Math.min(1, speedKmh / 32);

    const fundHz = Math.min(105, baseHz + speedFrac * 28 + load * 10 + uphillLoad * 12 + (boosting ? 8 : 0));
    const cutoff = computeEngineFilterCutoffHz(speedKmh, throttle, boosting);

    this.fundOsc.frequency.setTargetAtTime(fundHz, now, 0.09);
    this.subOsc.frequency.setTargetAtTime(fundHz * 0.5, now, 0.09);
    this.mechOsc.frequency.setTargetAtTime(fundHz * 2.0, now, 0.09);
    this.lowpass.frequency.setTargetAtTime(cutoff, now, 0.09);

    this.targetBusGain = computeEngineTargetGain(speedKmh, throttle, this.mixer.getEngineMode(), boosting);
    this.mixer.tick(dt, this.targetBusGain);
  }

  playBargeHorn(): void {
    this.mixer.duckEngine(900);
    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    gain.connect(this.mixer.sfxBus);
    for (const freq of [130.8, 164.8]) {
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 1.0);
    }
  }

  dispose(): void {
    for (const o of [this.fundOsc, this.subOsc, this.mechOsc]) {
      try { o.stop(); } catch { /* ignore */ }
    }
  }
}
