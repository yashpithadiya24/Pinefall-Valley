import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "../map/ValleyTypes.ts";

export interface AtmosphereSystem {
  group: THREE.Group;
  update(dt: number): void;
}

function makeSoftCircleSprite(): THREE.CanvasTexture {
  const sz = 64;
  const cv = document.createElement("canvas");
  cv.width = cv.height = sz;
  const ctx = cv.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, sz, sz);
  return new THREE.CanvasTexture(cv);
}

function makeCloudClusterGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const puffs: Array<[number, number, number, number, number, number]> = [
    [0, 0.8, 0, 5.4, 2.5, 3.6],
    [-4.2, -0.1, 0.4, 3.8, 2.0, 2.8],
    [4.4, -0.2, -0.3, 4.0, 1.9, 3.0],
    [-1.4, 1.8, -0.6, 3.2, 1.7, 2.6],
    [2.0, 1.4, 0.8, 2.8, 1.5, 2.4],
  ];
  for (const [x, y, z, sx, sy, sz] of puffs) {
    const g = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return merged;
}

/** Sky gradient dome, 14 drifting low-poly clouds (1 draw call), waterfall mist & valley pollen (2 draw calls). */
export function createAtmosphereEffects(waterfallPos: Vec3): AtmosphereSystem {
  const group = new THREE.Group();
  group.name = "atmosphere_effects";

  // 1. Golden-hour sky gradient dome (azure zenith -> cream-gold horizon)
  const skyGeo = new THREE.SphereGeometry(480, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: new THREE.Color(0x4b8fd6) },
      mid: { value: new THREE.Color(0x92c8ec) },
      horizon: { value: new THREE.Color(0xf8e5c2) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform vec3 zenith; uniform vec3 mid; uniform vec3 horizon;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = h < 0.25 ? mix(horizon, mid, h / 0.25) : mix(mid, zenith, pow((h - 0.25) / 0.75, 0.75));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.name = "sky_dome";
  group.add(sky);

  // 2. Stylized faceted clouds (14 clusters in ONE InstancedMesh draw call!)
  const cloudCount = 14;
  const cloudMesh = new THREE.InstancedMesh(
    makeCloudClusterGeo(),
    new THREE.MeshStandardMaterial({ color: 0xfdf8ee, roughness: 0.96, metalness: 0.0, flatShading: true }),
    cloudCount,
  );
  cloudMesh.name = "lowpoly_clouds";
  cloudMesh.castShadow = false;
  cloudMesh.receiveShadow = false;

  const cloudData = Array.from({ length: cloudCount }, (_, i) => {
    const a = (i / cloudCount) * Math.PI * 2 + 0.35;
    const rad = 52 + ((i * 53) % 145);
    return {
      x: Math.cos(a) * rad,
      y: 66 + ((i * 19) % 24),
      z: Math.sin(a) * rad,
      scale: 0.95 + ((i * 31) % 10) * 0.09,
      rotY: (i * 1.1) % (Math.PI * 2),
      speed: 1.4 + (i % 4) * 0.55,
    };
  });
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  const syncClouds = () => {
    for (let i = 0; i < cloudCount; i++) {
      const c = cloudData[i];
      p.set(c.x, c.y, c.z);
      q.setFromAxisAngle(up, c.rotY);
      sc.set(c.scale, c.scale * 0.85, c.scale);
      cloudMesh.setMatrixAt(i, m4.compose(p, q, sc));
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
  };
  syncClouds();
  group.add(cloudMesh);

  // 3. Natural billowing waterfall splash mist (horizontal spawn, soft outward drift + scale-up/fade, 1 draw call!)
  const sprite = makeSoftCircleSprite();
  const mistCount = 68;
  const mistPos = new Float32Array(mistCount * 3);
  const mistVel = new Float32Array(mistCount * 3);
  const mistLife = new Float32Array(mistCount);
  const mistRate = new Float32Array(mistCount);
  const mistAlpha = new Float32Array(mistCount);
  const mistSize = new Float32Array(mistCount);
  const resetMist = (i: number, initLife: number) => {
    mistLife[i] = initLife;
    mistRate[i] = 0.28 + Math.random() * 0.22;
    mistPos[i * 3] = waterfallPos.x + (Math.random() - 0.5) * 4.4;
    mistPos[i * 3 + 1] = waterfallPos.y + 0.2 + initLife * 1.4;
    mistPos[i * 3 + 2] = waterfallPos.z + 0.35 + Math.random() * 1.3;
    mistVel[i * 3] = (Math.random() - 0.5) * 0.95;
    mistVel[i * 3 + 1] = 0.7 + Math.random() * 0.7;
    mistVel[i * 3 + 2] = (Math.random() - 0.5) * 0.8 + 0.25;
  };
  for (let i = 0; i < mistCount; i++) resetMist(i, Math.random());
  const mistGeo = new THREE.BufferGeometry();
  mistGeo.setAttribute("position", new THREE.BufferAttribute(mistPos, 3));
  mistGeo.setAttribute("aAlpha", new THREE.BufferAttribute(mistAlpha, 1));
  mistGeo.setAttribute("aSize", new THREE.BufferAttribute(mistSize, 1));
  const mistMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uMap: { value: sprite } },
    vertexShader: `
      attribute float aAlpha; attribute float aSize; varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (260.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap; varying float vAlpha;
      void main() {
        vec4 t = texture2D(uMap, gl_PointCoord);
        if (t.a * vAlpha < 0.01) discard;
        gl_FragColor = vec4(0.95, 0.985, 1.0, t.a * vAlpha);
      }
    `,
  });
  const mist = new THREE.Points(mistGeo, mistMat);
  mist.name = "waterfall_mist";
  group.add(mist);

  // 4. Sunlit valley dust / pollen motes (1 draw call)
  const dustCount = 150;
  const dustPos = new Float32Array(dustCount * 3);
  const dustPhase = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 210;
    dustPos[i * 3 + 1] = 4 + Math.random() * 26;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 210;
    dustPhase[i] = Math.random() * Math.PI * 2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({ map: sprite, color: 0xfff3c8, size: 0.85, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  dust.name = "valley_pollen";
  group.add(dust);

  return {
    group,
    update(dt: number) {
      for (const c of cloudData) {
        c.x += c.speed * dt;
        if (c.x > 250) c.x = -250;
      }
      syncClouds();

      const mp = mistGeo.getAttribute("position") as THREE.BufferAttribute;
      const ma = mistGeo.getAttribute("aAlpha") as THREE.BufferAttribute;
      const ms = mistGeo.getAttribute("aSize") as THREE.BufferAttribute;
      for (let i = 0; i < mistCount; i++) {
        mistLife[i] += mistRate[i] * dt;
        if (mistLife[i] >= 1) resetMist(i, 0);
        const l = mistLife[i];
        mp.setXYZ(i, mp.getX(i) + mistVel[i * 3] * dt, mp.getY(i) + mistVel[i * 3 + 1] * dt, mp.getZ(i) + mistVel[i * 3 + 2] * dt);
        ma.setX(i, Math.sin(l * Math.PI) * 0.42 * (1 - l * 0.35));
        ms.setX(i, 1.4 + l * 3.2);
      }
      mp.needsUpdate = true; ma.needsUpdate = true; ms.needsUpdate = true;

      const dp = dustGeo.getAttribute("position") as THREE.BufferAttribute;
      const t = performance.now() * 0.0004;
      for (let i = 0; i < dustCount; i++) {
        dp.setY(i, dp.getY(i) + Math.sin(t * 2 + dustPhase[i]) * dt * 0.35);
      }
      dp.needsUpdate = true;
    },
  };
}
