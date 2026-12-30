import * as THREE from "three";
import { CoyoteTimeTracker, HitStopTimer, SecondaryAntennaRig, SquashStretchSpring } from "../game/EntityFeel.ts";
import { VEHICLE_WORLD_SCALE } from "../game/VehicleConfigs.ts";
import type { LoadedValley } from "./ValleySceneLoader.ts";
import { DecalPool } from "./DecalPool.ts";
import { createGpuParticles, type GpuParticleRig } from "./GpuParticles.ts";
import type { LightingRig } from "./LightingRig.ts";
import { PostEffects } from "./PostEffects.ts";
import {
  applyFoliageWindAndSss,
  applyFresnelRim,
  applyTerrainFbmDetail,
  updateSharedVisualUniforms,
} from "./ShaderInjections.ts";
import { buildGroundedAoDecals, buildProceduralNormalMap } from "./TerrainMaterials.ts";
import { createGerstnerWater, type GerstnerWaterRig } from "./WaterShader.ts";

/**
 * Coordinates the 25 visual & game-feel upgrades:
 * HDRI/GI weather sync, Fresnel rim, foliage wind/SSS, terrain FBM, Gerstner water + caustics + planar reflections,
 * contact AO, tire-track decals, GPU pollen/fireflies, selective bloom + color grading + showcase DoF,
 * coyote time, micro hit-stop, squash/stretch & whip antenna.
 */
export class RenderPipeline {
  readonly post: PostEffects;
  readonly decals: DecalPool;
  readonly particles: GpuParticleRig;
  readonly water: GerstnerWaterRig;
  readonly coyote = new CoyoteTimeTracker();
  readonly hitStop = new HitStopTimer();
  readonly chassisSpring = new SquashStretchSpring();
  readonly antenna = new SecondaryAntennaRig();
  private readonly ao: { mesh: THREE.InstancedMesh; dispose(): void };
  private readonly procNormals: THREE.CanvasTexture[] = [];
  private wasAirborne = false;
  private airTimeSec = 0;
  private lastStorm = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    lighting: LightingRig,
    loaded: LoadedValley,
    groundY: (x: number, z: number) => number,
  ) {
    this.post = new PostEffects(renderer, scene, camera);
    this.decals = new DecalPool(scene);
    this.particles = createGpuParticles(220);
    scene.add(this.particles.points);

    const piers = [
      { x: -20, z: 44 },
      { x: -42.6, z: -14 },
      { x: 48, z: 136 },
    ];
    this.water = createGerstnerWater(loaded.layout.river.lowerWaterY, piers);
    this.ao = buildGroundedAoDecals(loaded.layout, groundY);
    scene.add(this.ao.mesh);

    // Inject FBM detail, procedural normal maps, Gerstner water, foliage wind/SSS & Fresnel rim!
    const rockNormal = buildProceduralNormalMap(128, (u, v) => Math.sin(u * 25.13) * 0.4 + Math.cos(v * 31.4) * 0.35 + Math.sin((u + v) * 50.2) * 0.25, 1.8);
    this.procNormals.push(rockNormal);

    loaded.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material;
      if (!(mat instanceof THREE.MeshStandardMaterial)) return;
      if (obj.name === "terrain_surface") {
        applyTerrainFbmDetail(mat);
      } else if (obj.name === "water_surface") {
        obj.material = this.water.material;
      } else if (obj.name.startsWith("pine_tree_") || obj.name.startsWith("bush_") || obj.name.startsWith("grass_") || obj.name.startsWith("wildflower_")) {
        const amp = obj.name.startsWith("grass_") || obj.name.startsWith("wildflower_") ? 1.5 : 0.72;
        applyFoliageWindAndSss(mat, amp);
      } else if (obj.name.startsWith("cliff_rock") || obj.name.startsWith("roadside_stone")) {
        mat.normalMap = rockNormal;
        mat.normalScale.set(0.35, 0.35);
      } else if (obj.name.includes("valley_placed_static") || obj.name.startsWith("grizzly_") || obj.name.startsWith("stag_")) {
        applyFresnelRim(mat, 0.85);
      }
    });
    // Ensure lighting starts in matching Clear HDRI mode
    lighting.setWeatherEnv("sunny");
  }

  attachVehicle(root: THREE.Group | null): void {
    this.antenna.attachTo(root);
    if (!root) return;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        applyFresnelRim(obj.material, 1.15);
      }
    });
  }

  setHighQuality(high: boolean): void {
    this.post.setEnabled(high);
    this.water.setHighQuality(high);
    this.decals.mesh.visible = true;
    this.particles.points.visible = !high ? true : true;
  }

  triggerImpact(hitStopSec = 0.045, squashDelta = -1.6): void {
    this.hitStop.trigger(hitStopSec);
    this.chassisSpring.impulse(squashDelta);
  }

  stepFrame(
    realDt: number,
    lighting: LightingRig,
    camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    focusPos: THREE.Vector3,
    vehRoot: THREE.Group | null,
    vehQuat: THREE.Quaternion,
    speedMps: number,
    steerAngle: number,
    groundedWheels: number,
    inMud: boolean,
    halfTrack: number,
    rearOffset: number,
    stormActive: boolean,
    showcaseActive: boolean,
    groundY: (x: number, z: number) => number,
  ): number {
    // 1. Weather HDRI / Post-Processing sync
    if (stormActive !== this.lastStorm) {
      this.lastStorm = stormActive;
      lighting.setWeatherEnv(stormActive ? "dusk_storm" : "sunny");
      this.water.setStorm(stormActive);
      this.post.setWeather(stormActive);
    }
    this.post.setShowcaseDof(showcaseActive, showcaseActive ? 5.6 : 12.0);

    // 2. Coyote time & jump landing hit-stop + squash/stretch
    const grounded = groundedWheels > 0;
    this.coyote.update(realDt, grounded);
    if (!grounded) {
      this.wasAirborne = true;
      this.airTimeSec += realDt;
    } else if (this.wasAirborne) {
      if (this.airTimeSec >= 0.42) this.triggerImpact(0.04, -2.0);
      else if (this.airTimeSec >= 0.16) this.chassisSpring.impulse(-1.0);
      this.wasAirborne = false;
      this.airTimeSec = 0;
    }

    const timeScale = this.hitStop.step(realDt);
    const visualDt = realDt * timeScale;

    // 3. Shared wind/SSS/rim uniforms, water, particles, tire decals & whip antenna
    updateSharedVisualUniforms(visualDt, stormActive);
    this.water.update(visualDt, camera, renderer, scene.getObjectByName("atmosphere_effects") ?? null);
    this.particles.update(visualDt, focusPos, stormActive);
    this.decals.update(visualDt, focusPos, vehQuat, groundedWheels, inMud, halfTrack, rearOffset, groundY);
    this.antenna.update(visualDt, speedMps, steerAngle);

    if (vehRoot) {
      const sq = this.chassisSpring.step(realDt);
      const s = VEHICLE_WORLD_SCALE;
      vehRoot.scale.set(s * sq.scaleXZ, s * sq.scaleY, s * sq.scaleXZ);
    }
    return timeScale;
  }

  resize(width: number, height: number): void { this.post.resize(width, height); }
  render(): void { this.post.render(); }

  dispose(): void {
    this.post.dispose();
    this.decals.dispose();
    this.particles.dispose();
    this.water.dispose();
    this.ao.dispose();
    this.antenna.dispose();
    for (const t of this.procNormals) t.dispose();
  }
}
