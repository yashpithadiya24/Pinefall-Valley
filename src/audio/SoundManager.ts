import type { EventBus, WildlifeId } from "../core/EventBus.ts";
import type { ValleyLayout } from "../map/ValleyTypes.ts";
import type { CraneEvent } from "../game/ParkingBayLogic.ts";
import { AmbientSoundscape } from "./AmbientSoundscape.ts";
import { detectSurfaceType } from "./AudioMath.ts";
import { SurfaceFoleyAudio } from "./SurfaceFoleyAudio.ts";
import { WorldEntitySfx } from "./WorldEntitySfx.ts";

export interface SoundFrameInput {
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
}

/** Shared WebAudio coordinator unifying ambient biomes, surface foley, and world/entity SFX. */
export class SoundManager {
  private readonly layout: ValleyLayout;
  private readonly unsubs: Array<() => void> = [];
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambient: AmbientSoundscape | null = null;
  private surface: SurfaceFoleyAudio | null = null;
  private entity: WorldEntitySfx | null = null;
  private muted = false;
  private paused = false;
  private unlocked = false;
  private lastWobbleSfx = 0;

  constructor(bus: EventBus, layout: ValleyLayout) {
    this.layout = layout;
    this.unsubs.push(
      bus.on("cargo:wobble", () => {
        const now = performance.now();
        if (now - this.lastWobbleSfx > 280) { this.lastWobbleSfx = now; this.entity?.playCargoWobbleCreak(); }
      }),
      bus.on("cargo:damaged", () => this.entity?.playCargoSpill()),
      bus.on("barricade:smashed", () => this.entity?.playBarricadeShatter()),
      bus.on("wildlife:shooed", ({ id }) => this.playWildlife(id)),
      bus.on("hazard:mutated", ({ kind }) => { if (kind === "landslide") this.entity?.playRockfall(); }),
    );
  }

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
      master.gain.value = this.muted || this.paused ? 0 : 0.72;
      master.connect(ctx.destination);
      this.masterGain = master;

      const len = ctx.sampleRate * 2;
      const pinkBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const pData = pinkBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        last = (last + 0.045 * (Math.random() * 2 - 1)) / 1.045;
        pData[i] = last * 2.2;
      }

      const whiteBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const wData = whiteBuf.getChannelData(0);
      for (let i = 0; i < len; i++) wData[i] = Math.random() * 2 - 1;

      this.ambient = new AmbientSoundscape(ctx, master, pinkBuf, whiteBuf);
      this.surface = new SurfaceFoleyAudio(ctx, master, pinkBuf, whiteBuf);
      this.entity = new WorldEntitySfx(ctx, master);
      this.unlocked = true;
    } catch { /* headless */ }
  }

  setMuted(muted: boolean): void { this.muted = muted; this.syncMaster(); }
  setPaused(paused: boolean): void { this.paused = paused; this.syncMaster(); }
  private syncMaster(): void {
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(this.muted || this.paused ? 0 : 0.72, this.ctx.currentTime, 0.05);
  }

  handleCraneEvent(ev: CraneEvent): void {
    if (!this.entity) return;
    if (ev === "beep") { this.entity.playCraneBeep(); this.entity.playHydraulicHum(0.5); }
    else if (ev === "latch") { this.entity.playHookClank(); }
    else if (ev === "lift") { this.entity.playHydraulicHum(0.95); }
    else if (ev === "release") { this.entity.playCargoDropThud(); }
    else if (ev === "ratchet") { this.entity.playRatchetClick(); }
  }

  playBayAligned(): void { this.entity?.playBayAlignedChime(); }
  playWinchLatch(): void { this.entity?.playWinchClink(); }
  playRockfall(): void { this.entity?.playRockfall(); }

  private playWildlife(id: WildlifeId): void {
    if (!this.entity) return;
    if (id.includes("bear") || id.includes("grizzly")) this.entity.playBearGrowl();
    else this.entity.playStagBugle();
  }

  update(inp: SoundFrameInput): void {
    if (!this.unlocked || this.muted || this.paused) return;
    const surf = detectSurfaceType(this.layout, inp.x, inp.z, inp.groundedWheels, inp.inMud, inp.steelBridgeBuilt);
    this.ambient?.update(inp.dt, inp.y, inp.riverDistM, inp.waterfallDistM, inp.stormActive);
    this.surface?.update(inp.dt, surf, inp.speedMps);
    this.entity?.tickWinchReel(inp.dt, inp.winchActive);
    this.entity?.updateBoost(inp.boosting);
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.ambient?.dispose();
    this.surface?.dispose();
    if (this.ctx) { void this.ctx.close(); this.ctx = null; }
    this.unlocked = false;
  }
}
