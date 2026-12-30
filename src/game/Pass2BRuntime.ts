import type * as THREE from "three";
import type { EventBus, ProjectId } from "../core/EventBus.ts";
import type { ValleyLayout } from "../map/ValleyTypes.ts";
import type { PhysicsWorld } from "../physics/PhysicsWorld.ts";
import type { ValleySceneLoader } from "../viewer/ValleySceneLoader.ts";
import { BarricadeManager } from "./BarricadeManager.ts";
import type { ChaseCamera } from "./ChaseCamera.ts";
import type { DriveHud } from "./DriveHud.ts";
import type { DriveJuice } from "./DriveJuice.ts";
import { RebuildWorldController } from "./RebuildWorldController.ts";
import { RollingBoulderSystem } from "./RollingBoulderSystem.ts";
import type { ValleyProjectsStore } from "./ValleyProjectsStore.ts";

/** Owns live Pass 2B interactive set-pieces (barricades, rolling boulders & rebuildable landmarks). */
export class Pass2BRuntime {
  readonly barricades: BarricadeManager;
  readonly boulders: RollingBoulderSystem;
  readonly rebuild: RebuildWorldController;
  private readonly projects: ValleyProjectsStore;

  constructor(
    bus: EventBus,
    scene: THREE.Scene,
    loader: ValleySceneLoader,
    layout: ValleyLayout,
    physics: PhysicsWorld,
    projects: ValleyProjectsStore,
  ) {
    this.projects = projects;
    this.barricades = new BarricadeManager(bus, scene, loader, layout, physics);
    this.boulders = new RollingBoulderSystem(scene, loader, layout, physics);
    this.rebuild = new RebuildWorldController(scene, loader, layout, physics, projects);
  }

  onProjectBuilt(id: ProjectId): void {
    this.rebuild.syncAll();
    if (id === "summit_rockslide") this.boulders.clearAll();
  }

  resetForNewDelivery(): void {
    this.barricades.resetForNewDelivery();
    this.boulders.clearAll();
  }

  update(
    dt: number,
    pos: { x: number; y: number; z: number },
    speedMps: number,
    boosting: boolean,
    hasBullbar: boolean,
    juice: DriveJuice | null,
    hud: DriveHud,
    chaseCam: ChaseCamera | null,
    onBonusCoins: (coins: number) => void,
  ): void {
    this.barricades.update(
      dt,
      pos,
      speedMps,
      boosting,
      hasBullbar,
      juice,
      () => hud.showSign("warn", "BOOST!", 1300),
      (_id, coins) => {
        chaseCam?.addShake(0.24);
        onBonusCoins(coins);
        hud.showComboPopup({ label: "SHORTCUT SMASH!", baseCoins: coins, awardedCoins: coins, multiplier: 1 });
      },
    );
    this.boulders.update(
      dt,
      this.projects.isBuilt("summit_rockslide"),
      pos,
      juice,
      () => {
        chaseCam?.addShake(0.26);
        hud.showSign("danger", "ROCKFALL!", 2000);
      },
    );
  }

  dispose(): void {
    this.barricades.dispose();
    this.boulders.dispose();
    this.rebuild.dispose();
  }
}
