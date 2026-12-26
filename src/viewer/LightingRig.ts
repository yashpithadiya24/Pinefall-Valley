import * as THREE from "three";

export interface LightingRig {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  setMode(mode: "valley" | "gallery"): void;
}

export function createLightingRig(scene: THREE.Scene): LightingRig {
  const group = new THREE.Group();
  group.name = "lighting_rig";

  const skyColor = new THREE.Color(0x9bd0ee);
  const galleryBg = new THREE.Color(0xeef2f6);
  const valleyFog = new THREE.FogExp2(0xc4dff0, 0.0021);

  scene.background = skyColor;
  scene.fog = valleyFog;

  // Sky-to-warm-meadow fill matching concept boards
  const hemi = new THREE.HemisphereLight(0xfff8ea, 0x6f8b4d, 1.05);
  hemi.position.set(0, 120, 0);
  group.add(hemi);

  // Warm sunlit directional light with soft PCF shadows
  const sun = new THREE.DirectionalLight(0xfff1d2, 2.0);
  sun.position.set(82, 118, 76);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 360;
  const d = 148;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  group.add(sun);

  // Subtle cool rim light from NW to sculpt faceted shadows
  const rim = new THREE.DirectionalLight(0xb8d9f2, 0.55);
  rim.position.set(-80, 50, -90);
  group.add(rim);

  scene.add(group);

  return {
    group,
    sun,
    hemi,
    setMode(mode) {
      if (mode === "valley") {
        scene.background = skyColor;
        scene.fog = valleyFog;
        sun.position.set(82, 118, 76);
        sun.shadow.camera.left = -d;
        sun.shadow.camera.right = d;
        sun.shadow.camera.top = d;
        sun.shadow.camera.bottom = -d;
        sun.shadow.camera.updateProjectionMatrix();
        hemi.intensity = 1.05;
      } else {
        scene.background = galleryBg;
        scene.fog = null;
        sun.position.set(14, 20, 16);
        const gd = 10;
        sun.shadow.camera.left = -gd;
        sun.shadow.camera.right = gd;
        sun.shadow.camera.top = gd;
        sun.shadow.camera.bottom = -gd;
        sun.shadow.camera.updateProjectionMatrix();
        hemi.intensity = 1.25;
      }
    },
  };
}
