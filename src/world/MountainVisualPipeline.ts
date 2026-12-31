import * as THREE from "three";
import { CoyoteTimeTracker, HitStopTimer, SecondaryAntennaRig, SquashStretchSpring } from "../game/EntityFeel.ts";
import { DecalPool } from "../viewer/DecalPool.ts";
import { createGpuParticles, type GpuParticleRig } from "../viewer/GpuParticles.ts";
import type { LightingRig } from "../viewer/LightingRig.ts";
import { PostEffects } from "../viewer/PostEffects.ts";
import { applyFresnelRim, updateSharedVisualUniforms } from "../viewer/ShaderInjections.ts";

/** Reuses the valley's 25-keyword lighting/post/particle/decal pipeline for the Mountain Trail world. */
export class MountainVisualPipeline {
  readonly post: PostEffects;
  readonly decals: DecalPool;
  readonly particles: GpuParticleRig;
  readonly coyote = new CoyoteTimeTracker();
  readonly hitStop = new HitStopTimer();
  readonly chassisSpring = new SquashStretchSpring();
  readonly antenna = new SecondaryAntennaRig();
  private highQuality = true;
  private wasAirborne = false;
  private airTimeSec = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    worldGroup: THREE.Group,
  ) {
    this.post = new PostEffects(renderer, scene, camera);
    this.decals = new DecalPool(scene);
    this.particles = createGpuParticles(240);
    scene.add(this.particles.points);

    worldGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        if (obj.name !== "road_surface" && obj.name !== "cliff_walls" && obj.name !== "retaining_walls") {
          applyFresnelRim(obj.material, 0.24);
        }
      }
    });
  }

  attachVehicle(modelRoot: THREE.Group): void {
    this.antenna.attachTo(modelRoot);
    modelRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        applyFresnelRim(obj.material, 0.34);
      }
    });
  }

  triggerImpact(hitStopSec = 0.045, springImpulse = -1.2): void {
    this.hitStop.trigger(hitStopSec);
    this.chassisSpring.impulse(springImpulse);
  }

  setHighQuality(enabled: boolean): void {
    this.highQuality = enabled;
    this.post.setEnabled(enabled);
    this.particles.points.visible = enabled;
  }

  resize(w: number, h: number): void {
    this.post.resize(w, h);
  }

  stepFrame(
    dt: number,
    _lighting: LightingRig,
    _camera: THREE.PerspectiveCamera,
    pos: THREE.Vector3,
    modelRoot: THREE.Group | null,
    quat: THREE.Quaternion,
    speedMps: number,
    steerAngle: number,
    groundedWheels: number,
    onEdge: boolean,
    halfTrack: number,
    wheelBaseHalf: number,
    showcase: boolean,
    groundY: (x: number, z: number) => number,
  ): number {
    const timeScale = this.hitStop.step(dt);
    const sDt = dt * timeScale;
    this.coyote.update(sDt, groundedWheels > 0);

    if (groundedWheels === 0) {
      this.wasAirborne = true;
      this.airTimeSec += sDt;
    } else if (this.wasAirborne) {
      if (this.airTimeSec > 0.24) this.chassisSpring.impulse(-Math.min(2.6, this.airTimeSec * 3.8));
      this.wasAirborne = false;
      this.airTimeSec = 0;
    }

    const sc = this.chassisSpring.step(sDt);
    if (modelRoot) {
      modelRoot.scale.set(sc.scaleXZ * 0.78, sc.scaleY * 0.78, sc.scaleXZ * 0.78);
      this.antenna.update(sDt, speedMps, steerAngle);
    }

    if (this.highQuality) {
      this.post.setShowcaseDof(showcase, showcase ? 5.6 : 12.0);
      this.decals.update(sDt, pos, quat, groundedWheels, onEdge, halfTrack, wheelBaseHalf, groundY);
      this.particles.update(sDt, pos, false);
    }
    updateSharedVisualUniforms(sDt, false);
    return timeScale;
  }

  render(): void {
    this.post.render();
  }

  dispose(): void {
    this.post.dispose();
    this.decals.dispose();
    this.particles.dispose();
    this.antenna.dispose();
  }
}
