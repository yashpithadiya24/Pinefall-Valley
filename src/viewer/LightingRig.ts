import * as THREE from "three";

export type LightingWeather = "sunny" | "dusk_storm";

export interface LightingRig {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  bounceFill: THREE.DirectionalLight;
  setMode(mode: "valley" | "gallery" | "drive"): void;
  setWeatherEnv(weather: LightingWeather): void;
  setShadowSize(size: 1024 | 2048): void;
  followTarget(worldPos: THREE.Vector3): void;
  dispose(): void;
}

/** Builds a procedural 360° PMREM HDRI sky/sun environment map (warm golden Clear or cool Dusk Rainstorm). */
function buildProceduralEnvMap(renderer: THREE.WebGLRenderer, weather: LightingWeather): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const storm = weather === "dusk_storm";

  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(20, 28, 18);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      topColor: { value: new THREE.Color(storm ? 0x1e2c44 : 0x3f84d1) },
      horizonColor: { value: new THREE.Color(storm ? 0x5c6f89 : 0xffe4be) },
      groundColor: { value: new THREE.Color(storm ? 0x1c2624 : 0x4f6834) },
    },
    vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 groundColor; varying vec3 vPos;
      void main() {
        float h = normalize(vPos).y;
        vec3 col = h >= 0.0 ? mix(horizonColor, topColor, pow(h, 0.55)) : mix(horizonColor, groundColor, pow(-h, 0.6));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(storm ? 3.4 : 2.6, 12, 8),
    new THREE.MeshBasicMaterial({ color: storm ? 0xf2b98a : 0xfff3d4 }),
  );
  sunDisc.position.set(storm ? -12 : 10, storm ? 6.5 : 12, storm ? -10 : 10);
  envScene.add(sunDisc);

  const rt = pmrem.fromScene(envScene, storm ? 0.08 : 0.04);
  domeGeo.dispose(); domeMat.dispose(); sunDisc.geometry.dispose(); (sunDisc.material as THREE.Material).dispose();
  pmrem.dispose();
  return rt.texture;
}

export function createLightingRig(scene: THREE.Scene, renderer: THREE.WebGLRenderer): LightingRig {
  const group = new THREE.Group();
  group.name = "lighting_rig";

  const sunnyEnv = buildProceduralEnvMap(renderer, "sunny");
  let stormEnv: THREE.Texture | null = null;
  scene.environment = sunnyEnv;
  scene.environmentIntensity = 0.88; // matte materials clamp envMapIntensity = 0.12

  const skyFallback = new THREE.Color(0x78b6ea);
  const galleryBg = new THREE.Color(0xedf1f5);
  const valleyFog = new THREE.Fog(0xbfd8ee, 140, 520);

  scene.background = skyFallback;
  scene.fog = valleyFog;

  // Deep cobalt-sky / warm-rock HemisphereLight for rich 3D cliff facets & contrast
  const hemi = new THREE.HemisphereLight(0x5b9bd5, 0x7c5a3c, 0.62);
  hemi.position.set(0, 120, 0);
  group.add(hemi);

  // Subtle upward warm ground-bounce fill illuminating vehicle undersides & rock overhangs
  const bounceFill = new THREE.DirectionalLight(0xc8a478, 0.28);
  bounceFill.position.set(-42, -38, 60);
  bounceFill.castShadow = false;
  group.add(bounceFill);

  // Crisp golden sunlit directional key light casting sharp-edged soft shadows
  const sun = new THREE.DirectionalLight(0xffdfad, 2.75);
  sun.position.set(110, 125, 80);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2.0;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 560;
  const d = 225;
  sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
  sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
  group.add(sun);

  const rim = new THREE.DirectionalLight(0x9ec4e0, 0.42);
  rim.position.set(-86, 54, -96);
  group.add(rim);

  scene.add(group);

  const sunOffset = new THREE.Vector3(110, 125, 80);
  let activeHalfExtent = d;
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _dir = sunOffset.clone().normalize();
  _right.set(0, 1, 0).cross(_dir).normalize();
  _up.copy(_dir).cross(_right).normalize();

  return {
    group,
    sun,
    hemi,
    bounceFill,
    setMode(mode) {
      if (mode === "valley" || mode === "drive") {
        scene.background = skyFallback;
        scene.fog = valleyFog;
        activeHalfExtent = mode === "drive" ? 65 : d;
        sun.position.copy(sunOffset);
        sun.target.position.set(0, 0, 0);
        sun.target.updateMatrixWorld();
        sun.shadow.camera.left = -activeHalfExtent; sun.shadow.camera.right = activeHalfExtent;
        sun.shadow.camera.top = activeHalfExtent; sun.shadow.camera.bottom = -activeHalfExtent;
        sun.shadow.camera.updateProjectionMatrix();
        hemi.intensity = 0.68;
        bounceFill.intensity = 0.34;
      } else {
        scene.background = galleryBg;
        scene.fog = null;
        sun.position.set(14, 20, 16);
        sun.target.position.set(0, 0, 0);
        sun.target.updateMatrixWorld();
        activeHalfExtent = 10;
        sun.shadow.camera.left = -10; sun.shadow.camera.right = 10;
        sun.shadow.camera.top = 10; sun.shadow.camera.bottom = -10;
        sun.shadow.camera.updateProjectionMatrix();
        hemi.intensity = 0.95;
        bounceFill.intensity = 0.22;
      }
    },
    setWeatherEnv(weather) {
      if (weather === "dusk_storm") {
        if (!stormEnv) stormEnv = buildProceduralEnvMap(renderer, "dusk_storm");
        scene.environment = stormEnv;
        scene.environmentIntensity = 0.68;
        scene.fog = new THREE.Fog(0x4c5d73, 45, 230);
        bounceFill.color.setHex(0x526b82);
        bounceFill.intensity = 0.26;
      } else {
        scene.environment = sunnyEnv;
        scene.environmentIntensity = 0.88;
        scene.fog = valleyFog;
        bounceFill.color.setHex(0xc8a478);
        bounceFill.intensity = 0.28;
      }
    },
    setShadowSize(size) {
      if (sun.shadow.mapSize.x === size && sun.shadow.mapSize.y === size) return;
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(size, size);
      sun.shadow.needsUpdate = true;
    },
    followTarget(worldPos) {
      const texel = (activeHalfExtent * 2) / Math.max(1, sun.shadow.mapSize.x);
      const u = Math.round(worldPos.dot(_right) / texel) * texel;
      const v = Math.round(worldPos.dot(_up) / texel) * texel;
      const w = worldPos.dot(_dir);
      sun.target.position.set(0, 0, 0)
        .addScaledVector(_right, u)
        .addScaledVector(_up, v)
        .addScaledVector(_dir, w);
      sun.position.copy(sun.target.position).add(sunOffset);
      sun.target.updateMatrixWorld();
    },
    dispose() {
      sunnyEnv.dispose();
      stormEnv?.dispose();
    },
  };
}
