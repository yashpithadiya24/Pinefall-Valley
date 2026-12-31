import type { SurfaceKind } from "./AudioMath.ts";

/** Continuous surface driving foley: gravel crunch, mud squelch/splash, wood planks, steel deck & jump landing. */
export class SurfaceFoleyAudio {
  private readonly ctx: AudioContext;
  private readonly bus: GainNode;
  private readonly dirtFilter: BiquadFilterNode;
  private readonly dirtGain: GainNode;
  private readonly steelOsc: OscillatorNode;
  private readonly steelGain: GainNode;
  private readonly airFilter: BiquadFilterNode;
  private readonly airGain: GainNode;
  private readonly onDuck?: (ms: number) => void;
  private readonly sources: AudioBufferSourceNode[] = [];
  private plankAccum = 0;
  private steelJointAccum = 0;
  private mudSplashAccum = 0;
  private airTime = 0;
  private wasAirborne = false;
  private creakCooldown = 0;

  constructor(ctx: AudioContext, foleyBus: GainNode, pinkBuf: AudioBuffer, whiteBuf: AudioBuffer, onDuck?: (ms: number) => void) {
    this.ctx = ctx;
    this.onDuck = onDuck;
    this.bus = ctx.createGain();
    this.bus.gain.value = 1.0;
    this.bus.connect(foleyBus);

    // Dirt / gravel rolling tire crunch
    const dSrc = ctx.createBufferSource(); dSrc.buffer = whiteBuf; dSrc.loop = true;
    this.dirtFilter = ctx.createBiquadFilter(); this.dirtFilter.type = "bandpass"; this.dirtFilter.frequency.value = 900; this.dirtFilter.Q.value = 1.2;
    this.dirtGain = ctx.createGain(); this.dirtGain.gain.value = 0;
    dSrc.connect(this.dirtFilter).connect(this.dirtGain).connect(this.bus); dSrc.start();

    // Steel bridge deck metallic hum
    this.steelOsc = ctx.createOscillator(); this.steelOsc.type = "sawtooth"; this.steelOsc.frequency.value = 112;
    const sFilter = ctx.createBiquadFilter(); sFilter.type = "bandpass"; sFilter.frequency.value = 220; sFilter.Q.value = 2.8;
    this.steelGain = ctx.createGain(); this.steelGain.gain.value = 0;
    this.steelOsc.connect(sFilter).connect(this.steelGain).connect(this.bus); this.steelOsc.start();

    // Airborne jump wind whoosh
    const aSrc = ctx.createBufferSource(); aSrc.buffer = pinkBuf; aSrc.loop = true;
    this.airFilter = ctx.createBiquadFilter(); this.airFilter.type = "bandpass"; this.airFilter.frequency.value = 780; this.airFilter.Q.value = 1.1;
    this.airGain = ctx.createGain(); this.airGain.gain.value = 0;
    aSrc.connect(this.airFilter).connect(this.airGain).connect(this.bus); aSrc.start();

    this.sources.push(dSrc, aSrc);
  }

  update(dt: number, surface: SurfaceKind, speedMps: number): void {
    const absSpd = Math.abs(speedMps);
    const spdN = Math.min(1, absSpd / 12.0);
    const now = this.ctx.currentTime;
    this.creakCooldown = Math.max(0, this.creakCooldown - dt);

    // 1. Dirt / gravel tire crunch
    const dirtTarget = surface === "dirt" ? spdN * 0.048 : surface === "mud" ? spdN * 0.022 : 0;
    this.dirtGain.gain.setTargetAtTime(dirtTarget, now, 0.08);
    this.dirtFilter.frequency.setTargetAtTime(620 + spdN * 780, now, 0.08);

    // 2. Mud rut wet squelch & splash bursts
    if (surface === "mud" && absSpd > 0.6) {
      this.mudSplashAccum += dt * (1.2 + spdN * 2.8);
      if (this.mudSplashAccum >= 1) {
        this.mudSplashAccum = 0;
        this.playMudSplash(spdN);
      }
    }

    // 3. Wooden plank / log-beam hollow rhythmic clack-clack
    if (surface === "wood_bridge" && absSpd > 0.5) {
      this.plankAccum += absSpd * dt;
      if (this.plankAccum >= 0.62) {
        this.plankAccum -= 0.62;
        this.playWoodPlankClack(spdN);
      }
      if (this.creakCooldown <= 0 && absSpd > 1.8) {
        this.creakCooldown = 1.2 + Math.random() * 1.4;
        this.playTimberGroan();
      }
    } else this.plankAccum = 0;

    // 4. Steel bridge metallic hum + expansion-joint thump
    const steelTarget = surface === "steel_bridge" ? spdN * 0.06 : 0;
    this.steelGain.gain.setTargetAtTime(steelTarget, now, 0.07);
    this.steelOsc.frequency.setTargetAtTime(86 + spdN * 78, now, 0.07);
    if (surface === "steel_bridge" && absSpd > 0.6) {
      this.steelJointAccum += absSpd * dt;
      if (this.steelJointAccum >= 5.8) {
        this.steelJointAccum -= 5.8;
        this.playSteelJointThump(spdN);
      }
    } else this.steelJointAccum = 0;

    // 5. Airborne wind whoosh & landing thud
    if (surface === "airborne") {
      this.airTime += dt;
      this.wasAirborne = true;
      const whoosh = Math.min(0.11, this.airTime * 0.14);
      this.airGain.gain.setTargetAtTime(whoosh, now, 0.08);
      this.airFilter.frequency.setTargetAtTime(620 + Math.min(800, this.airTime * 720), now, 0.1);
    } else {
      this.airGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.wasAirborne && this.airTime >= 0.16) {
        this.playLandingThud(Math.min(1, this.airTime / 0.85));
      }
      this.wasAirborne = false;
      this.airTime = 0;
    }
  }

  private playWoodPlankClack(spdN: number): void {
    this.onDuck?.(160);
    const now = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.055 + spdN * 0.04, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    g.connect(this.bus);
    const o = this.ctx.createOscillator();
    o.type = "triangle";
    const base = 185 + Math.random() * 55;
    o.frequency.setValueAtTime(base, now);
    o.frequency.exponentialRampToValueAtTime(92, now + 0.065);
    o.connect(g); o.start(now); o.stop(now + 0.075);
  }

  private playTimberGroan(): void {
    this.onDuck?.(240);
    const now = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.036, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    g.connect(this.bus);
    const o = this.ctx.createOscillator(); o.type = "sawtooth";
    o.frequency.setValueAtTime(92, now);
    o.frequency.linearRampToValueAtTime(64, now + 0.28);
    const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 260;
    o.connect(lp).connect(g); o.start(now); o.stop(now + 0.34);
  }

  private playMudSplash(spdN: number): void {
    this.onDuck?.(220);
    const now = this.ctx.currentTime;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.16), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = this.ctx.createBufferSource(); s.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = "bandpass";
    f.frequency.setValueAtTime(420, now); f.frequency.exponentialRampToValueAtTime(160, now + 0.15);
    const g = this.ctx.createGain(); g.gain.value = 0.055 + spdN * 0.05;
    s.connect(f).connect(g).connect(this.bus); s.start(now);
  }

  private playSteelJointThump(spdN: number): void {
    this.onDuck?.(200);
    const now = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.075 + spdN * 0.04, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    g.connect(this.bus);
    const o = this.ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(115, now); o.frequency.exponentialRampToValueAtTime(46, now + 0.11);
    o.connect(g); o.start(now); o.stop(now + 0.12);
  }

  private playLandingThud(intensity: number): void {
    this.onDuck?.(320);
    const now = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.14 + intensity * 0.14, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    g.connect(this.bus);
    const o = this.ctx.createOscillator(); o.type = "triangle";
    o.frequency.setValueAtTime(128, now); o.frequency.exponentialRampToValueAtTime(36, now + 0.24);
    o.connect(g); o.start(now); o.stop(now + 0.26);
  }

  dispose(): void {
    for (const s of this.sources) { try { s.stop(); } catch { /* ignore */ } }
    try { this.steelOsc.stop(); } catch { /* ignore */ }
    this.sources.length = 0;
  }
}
