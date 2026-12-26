import * as THREE from "three";

export interface LightingRig {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  setMode(mode: "valley" | "gallery"): void;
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
      groundColor: { value: new THREE.Color(0x637a42) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 groundColor;
      varying vec3 vPos;
      void main() {
        float h = normalize(vPos).y;
        vec3 col = h >= 0.0 ? mix(horizonColor, topColor, pow(h, 0.55)) : mix(horizonColor, groundColor, pow(-h, 0.6));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  // Warm sun bounce disc so chrome & glass catch golden specular highlights
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff2d2 }),
  );
  sunDisc.position.set(10, 12, 10);
  envScene.add(sunDisc);

  const rt = pmrem.fromScene(envScene, 0.04);
  domeGeo.dispose();
  domeMat.dispose();
  sunDisc.geometry.dispose();
  (sunDisc.material as THREE.Material).dispose();
  pmrem.dispose();
  return rt.texture;
}

export function createLightingRig(scene: THREE.Scene, renderer: THREE.WebGLRenderer): LightingRig {
  const group = new THREE.Group();
  group.name = "lighting_rig";

  const envTex = buildProceduralEnvMap(renderer);
  scene.environment = envTex;
  scene.environmentIntensity = 0.68;

  const skyFallback = new THREE.Color(0x9bd0ee);
  const galleryBg = new THREE.Color(0xedf1f5);
  const valleyFog = new THREE.FogExp2(0xeadec6, 0.00185);

  scene.background = skyFallback;
  scene.fog = valleyFog;

  // Golden-hour sky-to-warm-meadow fill matching concept boards
  const hemi = new THREE.HemisphereLight(0xfff6e2, 0x6f8446, 1.05);
  hemi.position.set(0, 120, 0);
  group.add(hemi);

  // Warm sunlit directional light with crisp 2048x2048 soft shadows
  const sun = new THREE.DirectionalLight(0xffefd2, 2.25);
  sun.position.set(88, 112, 74);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00055;
  sun.shadow.normalBias = 0.045;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 380;
  const d = 152;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  group.add(sun);

  // Cool sky rim light from NW to carve faceted low-poly contrast
  const rim = new THREE.DirectionalLight(0xaad2f2, 0.62);
  rim.position.set(-86, 54, -96);
  group.add(rim);

  scene.add(group);

  return {
    group,
    sun,
    hemi,
    setMode(mode) {
      if (mode === "valley") {
        scene.background = skyFallback;
        scene.fog = valleyFog;
        scene.environmentIntensity = 0.68;
        sun.position.set(88, 112, 74);
        sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
        sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
        sun.shadow.camera.updateProjectionMatrix();
        hemi.intensity = 1.05;
      } else {
        scene.background = galleryBg;
        scene.fog = null;
        scene.environmentIntensity = 0.78;
        sun.position.set(14, 20, 16);
        const gd = 10;
        sun.shadow.camera.left = -gd; sun.shadow.camera.right = gd;
        sun.shadow.camera.top = gd; sun.shadow.camera.bottom = -gd;
        sun.shadow.camera.updateProjectionMatrix();
        hemi.intensity = 1.25;
      }
    },
  };
}
