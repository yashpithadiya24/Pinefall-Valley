import type { VehicleId } from "../core/EventBus.ts";

// Pure Web Audio procedural engine purr, wilderness breeze/river ambience & barge horn.
export class EngineAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private riverGain: GainNode | null = null;
  private externalAmbience = false;
  private muted = false;
  private paused = false;
  private unlocked = false;

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted || this.paused ? 0 : 0.65;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine dual oscillator through warm low-pass filter.
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 180;
      const engGain = ctx.createGain();
      engGain.gain.value = 0.025;
      filter.connect(engGain).connect(master);

      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = 54;
      osc.connect(filter);
      osc.start();

      const sub = ctx.createOscillator();
      sub.type = "triangle";
      sub.frequency.value = 27;
      sub.connect(filter);
      sub.start();

      this.engineOsc = osc;
      this.engineSub = sub;
      this.engineFilter = filter;
      this.engineGain = engGain;

      // Shared filtered noise buffer for wilderness breeze + river flow.
      const bufLen = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufLen; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.04 * white) / 1.04;
        lastOut = data[i];
      }

      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = "bandpass";
      windFilter.frequency.value = 420;
      windFilter.Q.value = 0.7;
      const wGain = ctx.createGain();
      wGain.gain.value = 0.045;
      windSrc.connect(windFilter).connect(wGain).connect(master);
      windSrc.start();
      this.windGain = wGain;

      const riverSrc = ctx.createBufferSource();
      riverSrc.buffer = noiseBuf;
      riverSrc.loop = true;
      const riverFilter = ctx.createBiquadFilter();
      riverFilter.type = "lowpass";
      riverFilter.frequency.value = 520;
      const rGain = ctx.createGain();
      rGain.gain.value = 0.0;
      riverSrc.connect(riverFilter).connect(rGain).connect(master);
      riverSrc.start();
      this.riverGain = rGain;

      this.unlocked = true;
    } catch {
      // Optional audio in headless/restricted browsers.
    }
  }

  setExternalAmbience(enabled: boolean): void { this.externalAmbience = enabled; }
  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMaster();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncMaster();
  }

  private syncMaster(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted || this.paused ? 0 : 0.65;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
  }

  update(
    vehicleId: VehicleId,
    speedKmh: number,
    throttle: number,
    pitchDeg: number,
    riverDistM: number,
    boosting = false,
  ): void {
    if (!this.ctx || !this.engineOsc || !this.engineSub || !this.engineFilter || !this.engineGain) return;
    const now = this.ctx.currentTime;
    const baseHz = vehicleId === "timber_truck" ? 38 : vehicleId === "mud_buggy" ? 64 : 49;
    const load = Math.abs(throttle);
    const uphillLoad = Math.max(0, pitchDeg - 3) * 0.025;
    const speedFactor = Math.min(1, speedKmh / 32);

    const freq = (baseHz + speedFactor * (vehicleId === "timber_truck" ? 34 : 58) + load * 12 + uphillLoad * 18) * (boosting ? 1.24 : 1.0);
    const cutoff = (140 + speedFactor * 260 + load * 170 + uphillLoad * 90) * (boosting ? 1.48 : 1.0);
    const gain = (0.026 + load * 0.032 + speedFactor * 0.014) * (boosting ? 1.55 : 1.0);

    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.07);
    this.engineSub.frequency.setTargetAtTime(freq * 0.5, now, 0.07);
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.08);
    this.engineGain.gain.setTargetAtTime(gain, now, 0.08);

    if (this.windGain) this.windGain.gain.setTargetAtTime(this.externalAmbience ? 0 : 0.032 + speedFactor * 0.03, now, 0.2);
    if (this.riverGain) {
      const riverMix = Math.max(0, 1 - riverDistM / 46);
      this.riverGain.gain.setTargetAtTime(this.externalAmbience ? 0 : riverMix * riverMix * 0.085, now, 0.2);
    }
  }

  playBargeHorn(): void {
    if (!this.ctx || !this.masterGain || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    gain.connect(this.masterGain);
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
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.unlocked = false;
  }
}
