import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { ContractId, EventBus } from "../core/EventBus.ts";
import type { ValleyLayout } from "../map/ValleyTypes.ts";
import type { LightingRig } from "../viewer/LightingRig.ts";
import type { VehicleTelemetry } from "../physics/VehicleController.ts";
import { ComboSystem } from "./ComboSystem.ts";
import type { DriveHud } from "./DriveHud.ts";
import type { DriveJuice } from "./DriveJuice.ts";
import { GOLDEN_FLARE_JACKPOT_COINS, GoldenFlare, getFlareSpotForContract } from "./GoldenFlare.ts";
import { uiAudio } from "./UiAudio.ts";
import { WeatherSystem, type WeatherMode } from "./WeatherSystem.ts";
import { WinchSystem } from "./WinchSystem.ts";

export class FunRuntime {
  readonly combo = new ComboSystem();
  readonly winch: WinchSystem;
  readonly flare: GoldenFlare;
  readonly weather: WeatherSystem;
  private boostDustAccum = 0;
  private readonly _fwd = new THREE.Vector3();

  constructor(scene: THREE.Scene, layout: ValleyLayout, lighting: LightingRig, bus: EventBus, hud: DriveHud, onFlareBonus: (coins: number) => void) {
    this.winch = new WinchSystem(scene, layout);
    this.flare = new GoldenFlare(scene);
    this.weather = new WeatherSystem(scene, lighting);
    this.combo.setPopupHandler((ev) => {
      hud.showComboPopup(ev);
      hud.setComboMultiplier(ev.multiplier);
    });
    bus.on("cargo:wobble", () => this.combo.recordWobbleTick());
    bus.on("cargo:damaged", () => {
      this.combo.onCargoDamaged();
      hud.setComboMultiplier(1.0);
    });
    bus.on("wildlife:shooed", () => this.combo.award("eco_hero"));
    this.onFlareBonus = onFlareBonus;
  }

  private readonly onFlareBonus: (coins: number) => void;

  setMuted(muted: boolean): void {
    this.winch.setMuted(muted);
  }

  setWeather(mode: WeatherMode): void {
    this.weather.setMode(mode);
  }

  attachVehicle(root: THREE.Group | null): void {
    this.weather.attachVehicle(root);
  }

  onStartDelivery(contractId: ContractId, modifier: string, sampleGroundY: (x: number, z: number) => number): void {
    this.combo.resetRun();
    this.winch.detach();
    if (modifier === "flare") {
      const spot = getFlareSpotForContract(contractId);
      this.flare.spawn(contractId, sampleGroundY(spot.x, spot.z));
    } else {
      this.flare.hide();
    }
  }

  onReturnBasecamp(): void {
    this.winch.detach();
    this.flare.hide();
    this.combo.resetRun();
  }

  update(
    dt: number,
    wantWinch: boolean,
    activeLeg: boolean,
    iPos: THREE.Vector3,
    iQuat: THREE.Quaternion,
    chassis: RAPIER.RigidBody,
    massKg: number,
    tel: VehicleTelemetry,
    cargoIntact: number,
    cargoWobbling: boolean,
    hud: DriveHud,
    juice: DriveJuice | null,
  ): void {
    this.winch.update(
      dt,
      wantWinch,
      tel.position,
      tel.quaternion,
      chassis,
      massKg,
      tel.inMud,
      tel.pitchDeg,
      () => this.combo.award("winch_save"),
    );
    hud.setWinchActive(this.winch.isAttached());
    hud.setBoostLevel(tel.boostLevel, tel.boosting);

    if (tel.boosting && juice) {
      this.boostDustAccum += dt * 36;
      if (this.boostDustAccum >= 1) {
        this.boostDustAccum = 0;
        this._fwd.set(0, 0, 1).applyQuaternion(iQuat);
        juice.spawnBurst(iPos.x - this._fwd.x * 1.4, iPos.y + 0.25, iPos.z - this._fwd.z * 1.4, 2, "dirt");
      }
    }

    this.weather.update(dt, iPos);

    if (activeLeg) {
      this.combo.update(dt, tel.groundedWheels, cargoWobbling, tel.speedMps, tel.lateralAccel, cargoIntact);
      hud.setComboMultiplier(this.combo.getMultiplier());
      if (this.flare.update(dt, tel.position.x, tel.position.z)) {
        uiAudio.playSuccessChime();
        this.onFlareBonus(GOLDEN_FLARE_JACKPOT_COINS);
        hud.showComboPopup({ label: "FLARE JACKPOT!", baseCoins: GOLDEN_FLARE_JACKPOT_COINS, awardedCoins: GOLDEN_FLARE_JACKPOT_COINS, multiplier: this.combo.getMultiplier() });
      }
    }
  }

  dispose(): void {
    this.winch.dispose();
    this.flare.dispose();
    this.weather.dispose();
  }
}
