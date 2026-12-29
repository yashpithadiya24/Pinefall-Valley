import * as THREE from "three";

export interface LightingRig {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  setMode(mode: "valley" | "gallery" | "drive"): void;
  setShadowSize(size: 1024 | 2048): void;
  followTarget(worldPos: THREE.Vector3): void;
}

/** Builds a lightweight procedural sky-to-meadow PMREM environment map (zero HDR downloads). */
function buildProceduralEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(20, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      topColor: { value: new THREE.Color(0x4a8dd4) },
      horizonColor: { value: new THREE.Color(0xfce7c4) },
      groundColor: { value: new THREE.Color(0x556b38) },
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
    new THREE.SphereGeometry(2.4, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff2d2 }),
  );
  sunDisc.position.set(10, 12, 10);
  envScene.add(sunDisc);

  const rt = pmrem.fromScene(envScene, 0.04);
  domeGeo.dispose(); domeMat.dispose(); sunDisc.geometry.dispose(); (sunDisc.material as THREE.Material).dispose();
  pmrem.dispose();
  return rt.texture;
}

export function createLightingRig(scene: THREE.Scene, renderer: THREE.WebGLRenderer): LightingRig {
  const group = new THREE.Group();
  group.name = "lighting_rig";

  scene.environment = buildProceduralEnvMap(renderer);
  scene.environmentIntensity = 0.85; // individual matte materials clamp envMapIntensity = 0.12

  const skyFallback = new THREE.Color(0x9bd0ee);
  const galleryBg = new THREE.Color(0xedf1f5);
  // Distant blue-green alpine mountain mist (low density keeps foreground trees & roads vivid!)
  const valleyFog = new THREE.FogExp2(0xcde0e4, 0.0023);

  scene.background = skyFallback;
  scene.fog = valleyFog;

  // Warm golden-hour sky-to-forest hemisphere bounce
  const hemi = new THREE.HemisphereLight(0xfff2dc, 0x3b5330, 0.62);
  hemi.position.set(0, 120, 0);
  group.add(hemi);

  // Crisp golden-hour directional sun with 2048x2048 PCFSoftShadowMap shadows
  const sun = new THREE.DirectionalLight(0xffe7c2, 2.35);
  sun.position.set(92, 108, 72);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.045;
  sun.shadow.radius = 3;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 390;
  const d = 158;
  sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
  sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
  group.add(sun);

  const rim = new THREE.DirectionalLight(0x9ec4e0, 0.38);
  rim.position.set(-86, 54, -96);
  group.add(rim);

  scene.add(group);

  const sunOffset = new THREE.Vector3(92, 108, 72);
  let activeHalfExtent = d;
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _dir = sunOffset.clone().normalize();
  // Match Three.js Object3D.lookAt() basis using world up (0, 1, 0) so texel snapping is axis-exact.
  _right.set(0, 1, 0).cross(_dir).normalize();
  _up.copy(_dir).cross(_right).normalize();

  return {
    group,
    sun,
    hemi,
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
        hemi.intensity = 0.62;
      } else {
        scene.background = galleryBg;
        scene.fog = null;
        sun.position.set(14, 20, 16);
        sun.target.position.set(0, 0, 0);
        sun.target.updateMatrixWorld();
        const gd = 10;
        activeHalfExtent = gd;
        sun.shadow.camera.left = -gd; sun.shadow.camera.right = gd;
        sun.shadow.camera.top = gd; sun.shadow.camera.bottom = -gd;
        sun.shadow.camera.updateProjectionMatrix();
        hemi.intensity = 0.95;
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
      // Snap focus to shadow-map texel increments in light space to prevent shadow shimmer.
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
  };
}
