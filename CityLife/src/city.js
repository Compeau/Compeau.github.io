import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clamp, makeRng, makeCanvasTexture, lerp } from './utils.js';

export const CITY = {
  pitch: 52,
  grid: 12,
  blockHalf: 19,
  blockSize: 38,
  roadHalf: 7,
  nodeMin: -6,
  nodeMax: 6,
  limit: 324,
  sidewalkY: 0.16,
  blockOffset: 26, // block centers are 26 + 52*k
};

const SPAWN = { x: 27.2, z: 43.4 };

export function blockCenter(i) {
  return (i - (CITY.grid - 1) / 2) * CITY.pitch;
}

/* ------------------------------------------------------------------ */
/*  Big park                                                          */
/* ------------------------------------------------------------------ */

export const PARK = {
  iMin: 3,
  iMax: 5,
  jMin: 5,
  jMax: 7,
  height: 0.9,
};
PARK.minX = blockCenter(PARK.iMin) - CITY.blockHalf;
PARK.maxX = blockCenter(PARK.iMax) + CITY.blockHalf;
PARK.minZ = blockCenter(PARK.jMin) - CITY.blockHalf;
PARK.maxZ = blockCenter(PARK.jMax) + CITY.blockHalf;
PARK.cx = (PARK.minX + PARK.maxX) / 2;
PARK.cz = (PARK.minZ + PARK.maxZ) / 2;

export function isParkBlock(i, j) {
  return i >= PARK.iMin && i <= PARK.iMax && j >= PARK.jMin && j <= PARK.jMax;
}

export function inPark(x, z) {
  return x >= PARK.minX && x <= PARK.maxX && z >= PARK.minZ && z <= PARK.maxZ;
}

/* ------------------------------------------------------------------ */
/*  Terrain                                                           */
/* ------------------------------------------------------------------ */

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// One elevation per city block. Blocks stay flat (buildings, parks,
// sidewalks) while the roads between them become ramps.
const BLOCK_HEIGHTS = new Float32Array(CITY.grid * CITY.grid);
for (let j = 0; j < CITY.grid; j++) {
  for (let i = 0; i < CITY.grid; i++) {
    if (isParkBlock(i, j)) {
      BLOCK_HEIGHTS[i * CITY.grid + j] = PARK.height;
      continue;
    }
    const cx = blockCenter(i);
    const cz = blockCenter(j);
    const distToSpawn = Math.hypot(cx - SPAWN.x, cz - SPAWN.z);
    const fade = smoothstep(62, 190, distToSpawn);
    const edge = Math.min(i, CITY.grid - 1 - i, j, CITY.grid - 1 - j);
    const edgeFade = edge === 0 ? 0 : edge === 1 ? 0.5 : 1;
    const raw =
      Math.sin(cx * 0.0071 + 0.6) * Math.cos(cz * 0.0063 - 0.35) * 0.62 +
      Math.sin((cx + cz) * 0.0043 + 1.1) * 0.42 +
      Math.cos((cx - cz) * 0.0037 - 0.7) * 0.3;
    BLOCK_HEIGHTS[i * CITY.grid + j] =
      clamp(raw, -1, 1) * 7.5 * fade * edgeFade;
  }
}

export function blockElevation(i, j) {
  const bi = clamp(i, 0, CITY.grid - 1);
  const bj = clamp(j, 0, CITY.grid - 1);
  return BLOCK_HEIGHTS[bi * CITY.grid + bj];
}

/** Height of the ground surface, including raised sidewalks. */
export function groundHeightAt(x, z) {
  const rawI = Math.round((x - CITY.blockOffset) / CITY.pitch);
  const rawJ = Math.round((z - CITY.blockOffset) / CITY.pitch);
  const half = CITY.grid / 2;
  if (rawI >= -half && rawI < half && rawJ >= -half && rawJ < half) {
    const cx = CITY.blockOffset + rawI * CITY.pitch;
    const cz = CITY.blockOffset + rawJ * CITY.pitch;
    if (Math.abs(x - cx) <= CITY.blockHalf - 0.15 &&
        Math.abs(z - cz) <= CITY.blockHalf - 0.15) {
      return BLOCK_HEIGHTS[(rawI + half) * CITY.grid + (rawJ + half)] + CITY.sidewalkY;
    }
  }
  return terrainHeightAt(x, z);
}

/** Height of the underlying terrain mesh (flat across each city block). */
export function terrainHeightAt(x, z) {
  const rawI = Math.round((x - CITY.blockOffset) / CITY.pitch);
  const rawJ = Math.round((z - CITY.blockOffset) / CITY.pitch);
  const half = CITY.grid / 2;
  if (rawI >= -half && rawI < half && rawJ >= -half && rawJ < half) {
    const cx = CITY.blockOffset + rawI * CITY.pitch;
    const cz = CITY.blockOffset + rawJ * CITY.pitch;
    if (Math.abs(x - cx) <= CITY.blockHalf &&
        Math.abs(z - cz) <= CITY.blockHalf) {
      return BLOCK_HEIGHTS[(rawI + half) * CITY.grid + (rawJ + half)];
    }
  }

  // Roads: ramp between the block elevations on either side. The full
  // height difference is spread across the 14 m road gap, so streets become
  // proper hills instead of flat trenches between terraces.
  const cx = CITY.blockOffset + rawI * CITY.pitch;
  const cz = CITY.blockOffset + rawJ * CITY.pitch;
  const dx = x - cx;
  const dz = z - cz;
  const inX = Math.abs(dx) <= CITY.blockHalf;
  const inZ = Math.abs(dz) <= CITY.blockHalf;

  const H = (kx, kz) => {
    const i = clamp(kx + half, 0, CITY.grid - 1);
    const j = clamp(kz + half, 0, CITY.grid - 1);
    return BLOCK_HEIGHTS[i * CITY.grid + j];
  };

  const sx = dx >= 0 ? 1 : -1;
  const sz = dz >= 0 ? 1 : -1;
  const tx = clamp((Math.abs(dx) - CITY.blockHalf) / (CITY.pitch - CITY.blockHalf * 2), 0, 1);
  const tz = clamp((Math.abs(dz) - CITY.blockHalf) / (CITY.pitch - CITY.blockHalf * 2), 0, 1);

  if (!inX && !inZ) {
    const h00 = H(rawI, rawJ);
    const h10 = H(rawI + sx, rawJ);
    const h01 = H(rawI, rawJ + sz);
    const h11 = H(rawI + sx, rawJ + sz);
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) +
           (h01 * (1 - tx) + h11 * tx) * tz;
  }
  if (!inX) {
    return H(rawI, rawJ) * (1 - tx) + H(rawI + sx, rawJ) * tx;
  }
  return H(rawI, rawJ) * (1 - tz) + H(rawI, rawJ + sz) * tz;
}

/* ------------------------------------------------------------------ */
/*  Textures                                                          */
/* ------------------------------------------------------------------ */

function facadeTexture(aniso) {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#d9d6cf';
    ctx.fillRect(0, 0, w, h);

    // subtle grain
    for (let i = 0; i < 2600; i++) {
      const g = 150 + Math.random() * 90;
      ctx.fillStyle = `rgba(${g},${g},${g - 6},0.045)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }

    // panel seams
    ctx.strokeStyle = 'rgba(120,118,112,0.20)';
    ctx.lineWidth = 2;
    for (let y = 0; y <= h; y += 128) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.moveTo(0, y + 3.5); ctx.lineTo(w, y + 3.5); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,118,112,0.20)';
    }
    for (let x = 0; x <= w; x += 128) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
    }

    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const x = col * 128 + 28;
        const y = row * 128 + 30;
        const ww = 72;
        const hh = 66;

        // recess
        ctx.fillStyle = 'rgba(70,72,74,0.34)';
        ctx.fillRect(x - 4, y - 4, ww + 8, hh + 8);

        // glass
        const grad = ctx.createLinearGradient(x, y, x + ww, y + hh);
        grad.addColorStop(0, '#394a5b');
        grad.addColorStop(0.48, '#22303e');
        grad.addColorStop(1, '#151f2b');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, ww, hh);

        // reflected sky
        ctx.fillStyle = 'rgba(180,205,222,0.16)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + ww, y);
        ctx.lineTo(x + ww, y + hh * 0.42);
        ctx.closePath();
        ctx.fill();

        // mullion
        ctx.fillStyle = 'rgba(205,202,194,0.55)';
        ctx.fillRect(x + ww * 0.49, y, 2, hh);

        // sill + lintel
        ctx.fillStyle = 'rgba(250,248,242,0.55)';
        ctx.fillRect(x - 6, y + hh + 2, ww + 12, 5);
        ctx.fillStyle = 'rgba(90,88,84,0.18)';
        ctx.fillRect(x - 6, y - 7, ww + 12, 3);
      }
    }

    // plain patch used for roofs / solid faces
    ctx.fillStyle = '#d9d6cf';
    ctx.fillRect(0, 0, 18, 18);
  }, { anisotropy: aniso });
}

function shopTexture(aniso) {
  return makeCanvasTexture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#242321';
    ctx.fillRect(0, 0, w, h);

    for (let s = 0; s < 4; s++) {
      const x = s * 128;
      // warm window
      const grad = ctx.createLinearGradient(x + 12, 0, x + 116, 0);
      grad.addColorStop(0, '#b97837');
      grad.addColorStop(0.45, '#ffd08a');
      grad.addColorStop(1, '#a7602a');
      ctx.fillStyle = grad;
      ctx.fillRect(x + 11, 26, 106, 78);

      // interior silhouettes
      ctx.fillStyle = 'rgba(50,32,18,0.55)';
      ctx.fillRect(x + 22, 66, 18, 38);
      ctx.fillRect(x + 54, 58, 10, 46);
      ctx.fillRect(x + 78, 62, 24, 42);
      ctx.fillStyle = 'rgba(255,244,214,0.5)';
      ctx.fillRect(x + 30, 44, 8, 4);
      ctx.fillRect(x + 68, 40, 8, 4);

      // glass shine
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(x + 16, 104);
      ctx.lineTo(x + 58, 26);
      ctx.lineTo(x + 74, 26);
      ctx.lineTo(x + 32, 104);
      ctx.closePath();
      ctx.fill();

      // frame
      ctx.strokeStyle = '#161513';
      ctx.lineWidth = 7;
      ctx.strokeRect(x + 10, 25, 108, 80);

      // awning band
      ctx.fillStyle = s % 2 ? '#413d36' : '#4c4136';
      ctx.fillRect(x, 8, 128, 18);
      ctx.fillStyle = 'rgba(255,210,150,0.08)';
      ctx.fillRect(x, 8, 128, 3);

      ctx.fillStyle = '#1a1917';
      ctx.fillRect(x + 126, 0, 4, h);
    }
    // solid patch for tops
    ctx.fillStyle = '#242321';
    ctx.fillRect(0, 0, 18, 18);
  }, { anisotropy: aniso });
}

function concreteTexture(aniso) {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#a8a59b';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3200; i++) {
      const g = 120 + Math.random() * 90;
      ctx.fillStyle = `rgba(${g},${g},${g - 4},0.08)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2.5, 2.5);
    }
    // paving joints
    ctx.strokeStyle = 'rgba(70,70,64,0.30)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 2; i++) {
      const p = i * 128;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    for (let i = 0; i <= 2; i++) {
      const p = i * 128 + 3;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
    }
    ctx.fillStyle = '#a8a59b';
    ctx.fillRect(0, 0, 18, 18);
  }, { anisotropy: aniso });
}

function asphaltTexture(aniso) {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#5c5e60';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const g = 55 + Math.random() * 65;
      ctx.fillStyle = `rgba(${g},${g},${g},${0.06 + Math.random() * 0.1})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
    }
    ctx.strokeStyle = 'rgba(35,35,36,0.20)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      let x = Math.random() * w;
      let y = Math.random() * h;
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += (Math.random() - 0.5) * 40;
        y += (Math.random() - 0.5) * 40;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, { anisotropy: aniso });
}

/* ------------------------------------------------------------------ */
/*  Geometry helpers                                                  */
/* ------------------------------------------------------------------ */

const FACE = { PX: 0, NX: 1, PY: 2, NY: 3, PZ: 4, NZ: 5 };

function scaleFaceUV(geo, face, u1, v1) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < 4; i++) {
    const k = face * 4 + i;
    uv.setXY(k, uv.getX(k) * u1, uv.getY(k) * v1);
  }
}

function solidFaceUV(geo, face, u = 0.012, v = 0.012) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < 4; i++) {
    const k = face * 4 + i;
    uv.setXY(k, u, v);
  }
}

function paint(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function facadeBox(w, h, d, uTile = 10.4, vTile = 12.8) {
  const g = new THREE.BoxGeometry(w, h, d);
  scaleFaceUV(g, FACE.PX, d / uTile, h / vTile);
  scaleFaceUV(g, FACE.NX, d / uTile, h / vTile);
  scaleFaceUV(g, FACE.PZ, w / uTile, h / vTile);
  scaleFaceUV(g, FACE.NZ, w / uTile, h / vTile);
  solidFaceUV(g, FACE.PY);
  solidFaceUV(g, FACE.NY);
  return g;
}

function shopBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  scaleFaceUV(g, FACE.PX, d / 12, 1);
  scaleFaceUV(g, FACE.NX, d / 12, 1);
  scaleFaceUV(g, FACE.PZ, w / 12, 1);
  scaleFaceUV(g, FACE.NZ, w / 12, 1);
  solidFaceUV(g, FACE.PY, 0.01, 0.01);
  solidFaceUV(g, FACE.NY, 0.01, 0.01);
  return g;
}

function sidewalkBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  scaleFaceUV(g, FACE.PY, w / 3.6, d / 3.6);
  for (const f of [FACE.PX, FACE.NX, FACE.PZ, FACE.NZ]) solidFaceUV(g, f, 0.01, 0.01);
  solidFaceUV(g, FACE.NY, 0.01, 0.01);
  return g;
}

function quad(w, l, x, z, color, rotY = 0, y = 0.018) {
  const g = new THREE.PlaneGeometry(w, l, 1, 1);
  g.rotateX(-Math.PI / 2);
  if (rotY) g.rotateY(rotY);
  g.translate(x, 0, z);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, terrainHeightAt(pos.getX(i), pos.getZ(i)) + y);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return paint(g, color);
}

function mergeToMesh(geos, material, { cast = false, receive = true } = {}) {
  if (!geos.length) return null;
  const merged = mergeGeometries(geos, false);
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

/* ------------------------------------------------------------------ */
/*  Atmosphere                                                        */
/* ------------------------------------------------------------------ */

export function buildAtmosphere(scene, renderer) {
  const aniso = renderer.capabilities.getMaxAnisotropy();

  const skyTex = makeCanvasTexture(512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2f5f96');
    grad.addColorStop(0.42, '#7ea5c4');
    grad.addColorStop(0.68, '#d9d6c6');
    grad.addColorStop(0.82, '#f4cfa2');
    grad.addColorStop(1, '#9b8f7d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    const sun = ctx.createRadialGradient(w * 0.72, h * 0.35, 4, w * 0.72, h * 0.35, 70);
    sun.addColorStop(0, 'rgba(255,244,214,0.95)');
    sun.addColorStop(0.3, 'rgba(255,205,140,0.45)');
    sun.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
  });
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = skyTex;

  scene.fog = new THREE.Fog(0xcbd5d6, 150, 1000);

  const hemi = new THREE.HemisphereLight(0xbcd8ff, 0x8e7a60, 1.25);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe2b4, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -72;
  sun.shadow.camera.right = 72;
  sun.shadow.camera.top = 72;
  sun.shadow.camera.bottom = -72;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 280;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  const skyGeo = new THREE.SphereGeometry(1500, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color('#3f6fa5') },
      horizonColor: { value: new THREE.Color('#f6d9b4') },
      sunColor: { value: new THREE.Color('#ffe6ba') },
      sunDir: { value: new THREE.Vector3(0.62, 0.24, 0.75).normalize() },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y * 1.6 + 0.08, 0.0, 1.0);
        vec3 col = mix(horizonColor, topColor, pow(h, 0.78));
        float sunAmount = max(dot(normalize(vDir), sunDir), 0.0);
        col += sunColor * pow(sunAmount, 180.0) * 1.4;
        col += sunColor * pow(sunAmount, 8.0) * 0.16;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  return { sun, sky, aniso };
}

/* ------------------------------------------------------------------ */
/*  City                                                              */
/* ------------------------------------------------------------------ */

export function buildCity(scene, renderer, aniso) {
  const rng = makeRng(20261206);
  const blocks = [];
  const buildings = [];
  const treeSpots = [];
  const lampSpots = [];
  const obstacles = [];
  const lawnGeos = [];
  const detailGeos = [];
  const shopGeos = [];
  const buildingGeos = [];
  const sidewalkGeos = [];
  const curbGeos = [];
  const markingGeos = [];
  const waterGeos = [];
  const sprayGeos = [];

  const facadeTex = facadeTexture(aniso);
  const shopTex = shopTexture(aniso);
  const concreteTex = concreteTexture(aniso);
  const asphaltTex = asphaltTexture(aniso);
  asphaltTex.repeat.set(144, 144);

  const buildingMat = new THREE.MeshStandardMaterial({
    map: facadeTex, vertexColors: true, roughness: 0.9, metalness: 0.02,
  });
  const shopMat = new THREE.MeshStandardMaterial({
    map: shopTex, vertexColors: true, roughness: 0.62, metalness: 0.04,
    emissive: new THREE.Color('#ffd7a0'), emissiveMap: shopTex, emissiveIntensity: 0.35,
  });
  const detailMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.72, metalness: 0.12,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: concreteTex, vertexColors: true, roughness: 0.95, metalness: 0.0,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.82, metalness: 0.0,
  });
  const markingMat = new THREE.MeshBasicMaterial({
    vertexColors: true, toneMapped: false,
  });
  const lawnMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 0,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x3f7f8c, roughness: 0.12, metalness: 0.5,
  });
  const sprayMat = new THREE.MeshStandardMaterial({
    color: 0xd8edf2, roughness: 0.25, metalness: 0.05,
    transparent: true, opacity: 0.3, depthWrite: false,
  });

  const groundGeo = new THREE.PlaneGeometry(680, 680, 226, 226);
  groundGeo.rotateX(-Math.PI / 2);
  {
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, terrainHeightAt(pos.getX(i), pos.getZ(i)));
    }
    pos.needsUpdate = true;
    groundGeo.computeVertexNormals();
  }
  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: asphaltTex, roughness: 0.96, metalness: 0.02 })
  );
  ground.receiveShadow = true;
  scene.add(ground);

  const outer = new THREE.Mesh(
    new THREE.PlaneGeometry(2000, 2000),
    new THREE.MeshStandardMaterial({ color: 0x6f7761, roughness: 1 })
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.12;
  scene.add(outer);

  const lim = CITY.limit + 3;
  const wallLen = lim * 2;
  const wallGeos = [];
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xa9a69c, roughness: 0.9 });
  const walls = [
    [0, -lim, wallLen, 0.8], [0, lim, wallLen, 0.8],
    [-lim, 0, 0.8, wallLen], [lim, 0, 0.8, wallLen],
  ];
  for (const [x, z, w, d] of walls) {
    const g = new THREE.BoxGeometry(w, 1.1, d);
    g.translate(x, 0.55, z);
    wallGeos.push(g);
  }
  scene.add(mergeToMesh(wallGeos, wallMat, { receive: true }));

  // building tints
  const tints = [
    0xf1ece0, 0xd9d4c6, 0xc4cfd4, 0xd9c8b5, 0xb9c4bd,
    0xe4d3c0, 0xcbb9a8, 0xd8dde0, 0xe8dcc8, 0xbfc0bb,
  ];

  function addBuilding(cx, cz, w, d, h, color, baseY) {
    const g = facadeBox(w, h, d);
    paint(g, color);
    g.translate(cx, baseY + CITY.sidewalkY + h / 2, cz);
    buildingGeos.push(g);

    buildings.push({
      minX: cx - w / 2 - 0.2, maxX: cx + w / 2 + 0.2,
      minZ: cz - d / 2 - 0.2, maxZ: cz + d / 2 + 0.2,
      height: baseY + CITY.sidewalkY + h,
      cx, cz, baseY,
    });

    // ground floor shop band
    if (h > 6.5 && rng.chance(0.78)) {
      const bandH = 3.5;
      const sg = shopBox(w + 0.22, bandH, d + 0.22);
      paint(sg, rng.pick([0xffffff, 0xf0e2cd, 0xd9d3c8, 0xe8d5b8]));
      sg.translate(cx, baseY + CITY.sidewalkY + bandH / 2, cz);
      shopGeos.push(sg);
    }

    // parapet ring
    const py = baseY + CITY.sidewalkY + h;
    const pt = 0.42;
    for (const [dx, dz, pw, pd] of [
      [0, d / 2 - 0.1, w + 0.35, 0.4],
      [0, -d / 2 + 0.1, w + 0.35, 0.4],
      [w / 2 - 0.1, 0, 0.4, d + 0.35],
      [-w / 2 + 0.1, 0, 0.4, d + 0.35],
    ]) {
      const gg = new THREE.BoxGeometry(pw, pt, pd);
      paint(gg, color * 0.82);
      gg.translate(cx + dx, py + pt / 2, cz + dz);
      detailGeos.push(gg);
    }

    // rooftop clutter
    const acCount = rng.int(1, 3);
    for (let i = 0; i < acCount; i++) {
      const aw = rng.range(1.2, 2.8);
      const ad = rng.range(1.0, 2.2);
      const ah = rng.range(0.6, 1.4);
      const gg = new THREE.BoxGeometry(aw, ah, ad);
      paint(gg, rng.pick([0x7d8184, 0x9a9c98, 0x6e7478]));
      gg.translate(
        cx + rng.range(-w * 0.32, w * 0.32),
        py + ah / 2 + 0.1,
        cz + rng.range(-d * 0.32, d * 0.32)
      );
      detailGeos.push(gg);
    }
    if (h < 42 && rng.chance(0.34)) {
      const tx = cx + rng.range(-w * 0.24, w * 0.24);
      const tz = cz + rng.range(-d * 0.24, d * 0.24);
      const tank = new THREE.CylinderGeometry(1.15, 1.25, 2.0, 10);
      paint(tank, 0x8b6f56);
      tank.translate(tx, py + 2.1, tz);
      detailGeos.push(tank);
      const roof = new THREE.ConeGeometry(1.4, 0.8, 10);
      paint(roof, 0x6d5745);
      roof.translate(tx, py + 3.5, tz);
      detailGeos.push(roof);
    }
    if (h > 30 && rng.chance(0.4)) {
      const ant = new THREE.CylinderGeometry(0.06, 0.09, rng.range(3, 7), 5);
      paint(ant, 0x60666a);
      ant.translate(cx, py + 3, cz);
      detailGeos.push(ant);
    }
  }

  function addTree(x, z, groundY = CITY.sidewalkY, scale = 1) {
    treeSpots.push({ x, z, y: groundY, scale });
    obstacles.push({ x, z, r: 0.34 * scale, kind: 'tree' });
  }

  function addLamp(x, z, rot, baseY = 0) {
    lampSpots.push({ x, z, rot, y: baseY + CITY.sidewalkY });
    obstacles.push({ x, z, r: 0.2, kind: 'lamp' });
  }

  function addBench(x, z, rot, groundY) {
    const seat = new THREE.BoxGeometry(3.2, 0.26, 0.9);
    seat.rotateY(rot);
    seat.translate(x, groundY + 0.44, z);
    detailGeos.push(paint(seat, 0x7a5638));

    const back = new THREE.BoxGeometry(3.2, 0.58, 0.16);
    back.translate(0, 0.5, -0.42);
    back.rotateY(rot);
    back.translate(x, groundY + 0.36, z);
    detailGeos.push(paint(back, 0x7a5638));

    const legs = new THREE.BoxGeometry(2.9, 0.46, 0.14);
    legs.rotateY(rot);
    legs.translate(x, groundY + 0.23, z);
    detailGeos.push(paint(legs, 0x3b3a36));
  }

  for (let bi = 0; bi < CITY.grid; bi++) {
    for (let bj = 0; bj < CITY.grid; bj++) {
      const cx = blockCenter(bi);
      const cz = blockCenter(bj);
      const baseY = blockElevation(bi, bj);
      blocks.push({ cx, cz, bi, bj, baseY });

      if (isParkBlock(bi, bj)) {
        const parkY = baseY + CITY.sidewalkY;
        const isCenter = bi === 4 && bj === 6;

        // full-block lawn
        const lawn = new THREE.BoxGeometry(CITY.blockSize, 0.34, CITY.blockSize);
        paint(lawn, rng.pick([0x628a4f, 0x6b9455, 0x57804a, 0x6f9a58]));
        lawn.translate(cx, parkY - 0.17, cz);
        lawnGeos.push(lawn);

        // low stone edging
        for (const [dx, dz, w, d] of [
          [0, 18.8, 38, 0.38], [0, -18.8, 38, 0.38],
          [18.8, 0, 0.38, 38], [-18.8, 0, 0.38, 38],
        ]) {
          const g = new THREE.BoxGeometry(w, 0.24, d);
          paint(g, 0xd7d0bd);
          g.translate(cx + dx, parkY + 0.04, cz + dz);
          curbGeos.push(g);
        }

        // paved loop for the sidewalk crowd
        for (const [dx, dz, w, d] of [
          [0, 17.1, 34.6, 2.5], [0, -17.1, 34.6, 2.5],
          [17.1, 0, 2.5, 34.6], [-17.1, 0, 2.5, 34.6],
        ]) {
          const g = new THREE.BoxGeometry(w, 0.05, d);
          paint(g, 0xcec4a9);
          g.translate(cx + dx, parkY + 0.02, cz + dz);
          lawnGeos.push(g);
        }

        if (isCenter) {
          // pond, fountain and a stone ring path
          const rimSide = new THREE.CylinderGeometry(11.6, 12.0, 0.7, 32, 1, true);
          paint(rimSide, 0xcfc6b0);
          rimSide.translate(cx, parkY + 0.06, cz);
          detailGeos.push(rimSide);

          const rimTop = new THREE.RingGeometry(10.8, 11.7, 40);
          rimTop.rotateX(-Math.PI / 2);
          paint(rimTop, 0xd9d1bc);
          rimTop.translate(cx, parkY + 0.41, cz);
          detailGeos.push(rimTop);

          const water = new THREE.CylinderGeometry(10.9, 10.9, 0.14, 32);
          water.translate(cx, parkY + 0.3, cz);
          waterGeos.push(water);

          const ring = new THREE.RingGeometry(11.9, 14.6, 44);
          ring.rotateX(-Math.PI / 2);
          paint(ring, 0xc8bd9f);
          ring.translate(cx, parkY + 0.035, cz);
          lawnGeos.push(ring);

          const base = new THREE.CylinderGeometry(3.0, 3.4, 0.7, 24);
          paint(base, 0xd0c7b2);
          base.translate(cx, parkY + 0.36, cz);
          detailGeos.push(base);

          const column = new THREE.CylinderGeometry(0.95, 1.3, 2.0, 16);
          paint(column, 0xc4bcaa);
          column.translate(cx, parkY + 1.65, cz);
          detailGeos.push(column);

          const bowl = new THREE.CylinderGeometry(2.35, 1.35, 0.5, 24);
          paint(bowl, 0xd8d0bd);
          bowl.translate(cx, parkY + 2.7, cz);
          detailGeos.push(bowl);

          const jet = new THREE.ConeGeometry(0.5, 2.7, 12, 1, true);
          jet.translate(cx, parkY + 4.2, cz);
          sprayGeos.push(jet);

          const crown = new THREE.SphereGeometry(0.38, 8, 6);
          crown.translate(cx, parkY + 5.55, cz);
          sprayGeos.push(crown);

          obstacles.push({ x: cx, z: cz, r: 11.3, kind: 'pond' });

          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            addBench(
              cx + Math.sin(ang) * 15.6,
              cz + Math.cos(ang) * 15.6,
              ang + Math.PI,
              parkY
            );
          }
        } else {
          for (let f = 0; f < 5; f++) {
            const fx = cx + rng.range(-13.5, 13.5);
            const fz = cz + rng.range(-13.5, 13.5);
            const shrub = new THREE.SphereGeometry(rng.range(0.7, 1.15), 7, 5);
            shrub.scale(1.2, 0.85, 1.2);
            paint(shrub, rng.pick([0x4f7a43, 0x5c8a4b, 0x466d3d]));
            shrub.translate(fx, parkY + 0.5, fz);
            detailGeos.push(shrub);

            if (rng.chance(0.45)) {
              const bloom = new THREE.SphereGeometry(rng.range(0.16, 0.3), 6, 4);
              paint(bloom, rng.pick([0xf25f7a, 0xf2c64a, 0xd96fd0, 0xf08a3c]));
              bloom.translate(fx + rng.range(-0.5, 0.5), parkY + 1.2, fz + rng.range(-0.5, 0.5));
              detailGeos.push(bloom);
            }
          }

          for (let b = 0; b < 3; b++) {
            const ang = rng.range(0, Math.PI * 2);
            addBench(
              cx + Math.sin(ang) * 15.4,
              cz + Math.cos(ang) * 15.4,
              ang + Math.PI,
              parkY
            );
          }
        }

        // scattered trees, clear of the fountain
        const treeCount = isCenter ? 6 : 9;
        for (let n = 0; n < treeCount; n++) {
          let tx = 0, tz = 0, tries = 0;
          do {
            tx = cx + rng.range(-14.2, 14.2);
            tz = cz + rng.range(-14.2, 14.2);
            tries++;
          } while (isCenter && Math.hypot(tx - cx, tz - cz) < 16.4 && tries < 30);
          addTree(tx, tz, parkY, rng.range(0.95, 1.45));
        }

        addLamp(cx + 16.3, cz + 16.3, Math.PI * 0.25, baseY);
        addLamp(cx - 16.3, cz - 16.3, Math.PI * 1.25, baseY);
        continue;
      }

      // sidewalk slab (thick enough to form a terrace/retaining wall)
      const slabH = 6.2;
      const slab = sidewalkBox(CITY.blockSize, slabH, CITY.blockSize);
      paint(slab, rng.pick([0xffffff, 0xf6f2e8, 0xece8df]));
      slab.translate(cx, baseY + CITY.sidewalkY - slabH / 2, cz);
      sidewalkGeos.push(slab);

      // curb rim
      for (const [dx, dz, w, d] of [
        [0, 18.72, 38, 0.42], [0, -18.72, 38, 0.42],
        [18.72, 0, 0.42, 38], [-18.72, 0, 0.42, 38],
      ]) {
        const g = new THREE.BoxGeometry(w, 0.05, d);
        paint(g, 0xe2ddd0);
        g.translate(cx + dx, baseY + CITY.sidewalkY + 0.02, cz + dz);
        curbGeos.push(g);
      }

      // trees on the sidewalk edges
      for (const side of [0, 1, 2, 3]) {
        for (const t of [-12, 0, 12]) {
          if (rng.chance(0.35)) {
            let x = cx, z = cz;
            if (side === 0) { x += t; z += 17.1; }
            if (side === 1) { x += t; z -= 17.1; }
            if (side === 2) { x += 17.1; z += t; }
            if (side === 3) { x -= 17.1; z += t; }
            addTree(x, z, baseY + CITY.sidewalkY, rng.range(0.82, 1.18));
          }
        }
      }

      // corner lamps
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          if (rng.chance(0.34)) {
            addLamp(cx + sx * 16.3, cz + sz * 16.3, Math.atan2(sx, sz), baseY);
          }
        }
      }

      const park = rng.chance(0.1);
      if (park) {
        // park block
        const lawn = new THREE.BoxGeometry(31, 0.1, 31);
        paint(lawn, rng.pick([0x657a4f, 0x6e8054, 0x5d7149]));
        lawn.translate(cx, baseY + CITY.sidewalkY + 0.05, cz);
        lawnGeos.push(lawn);

        const pathA = new THREE.BoxGeometry(31, 0.035, 3.2);
        paint(pathA, 0xd2cab9);
        pathA.translate(cx, baseY + CITY.sidewalkY + 0.12, cz);
        lawnGeos.push(pathA);
        const pathB = new THREE.BoxGeometry(3.2, 0.035, 31);
        paint(pathB, 0xd2cab9);
        pathB.translate(cx, baseY + CITY.sidewalkY + 0.12, cz);
        lawnGeos.push(pathB);

        for (let i = 0; i < 7; i++) {
          addTree(
            cx + rng.range(-12.5, 12.5),
            cz + rng.range(-12.5, 12.5),
            baseY + CITY.sidewalkY + 0.12,
            rng.range(0.9, 1.35)
          );
        }
        // a couple of benches
        for (let i = 0; i < 2; i++) {
          const bx = cx + rng.range(-10, 10);
          const bz = cz + rng.range(-10, 10);
          const bench = new THREE.BoxGeometry(3.4, 0.32, 0.8);
          paint(bench, 0x7a5638);
          bench.translate(bx, baseY + CITY.sidewalkY + 0.45, bz);
          detailGeos.push(bench);
          const legs = new THREE.BoxGeometry(3.2, 0.35, 0.18);
          paint(legs, 0x3b3a36);
          legs.translate(bx, baseY + CITY.sidewalkY + 0.23, bz);
          detailGeos.push(legs);
        }
        continue;
      }

      const pattern = rng.pick(['quad', 'quad', 'quad', 'duo', 'tower', 'duo']);
      const distToCenter = Math.max(Math.abs(cx), Math.abs(cz)) / 260;
      const heightScale = clamp(1.35 - distToCenter, 0.38, 1.15);

      if (pattern === 'tower') {
        const w = rng.range(21, 25);
        const d = rng.range(21, 25);
        const h = rng.range(24, 42) + rng.range(0, 34) * heightScale;
        const color = rng.pick(tints);
        addBuilding(cx, cz, w, d, h, color, baseY);
        if (rng.chance(0.55)) {
          const w2 = w * 0.68;
          const d2 = d * 0.68;
          const h2 = rng.range(10, 24);
          addBuilding(cx, cz, w2, d2, h + h2, color, baseY);
        }
      } else if (pattern === 'duo') {
        const alongX = rng.chance(0.5);
        for (const s of [-1, 1]) {
          const w = alongX ? rng.range(13, 15) : rng.range(20, 24);
          const d = alongX ? rng.range(20, 24) : rng.range(13, 15);
          const x = cx + (alongX ? s * 7.8 : 0) + rng.range(-0.4, 0.4);
          const z = cz + (alongX ? 0 : s * 7.8) + rng.range(-0.4, 0.4);
          const h = rng.range(10, 22) + rng.range(0, 26) * heightScale;
          addBuilding(x, z, w, d, h, rng.pick(tints), baseY);
        }
      } else {
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            if (rng.chance(0.16)) {
              // little plaza with a tree
              addTree(cx + sx * 8 + rng.range(-2, 2), cz + sz * 8 + rng.range(-2, 2), baseY + CITY.sidewalkY, rng.range(0.85, 1.1));
              continue;
            }
            const w = rng.range(10.5, 14);
            const d = rng.range(10.5, 14);
            const x = cx + sx * 7.9 + rng.range(-0.7, 0.7);
            const z = cz + sz * 7.9 + rng.range(-0.7, 0.7);
            const h = rng.range(7, 16) + rng.range(0, 26) * heightScale;
            addBuilding(x, z, w, d, h, rng.pick(tints), baseY);
          }
        }
      }
    }
  }

  // road markings
  const white = 0xf2efe6;
  const yellow = 0xe8c35c;
  const roadLines = [];
  for (let k = CITY.nodeMin; k <= CITY.nodeMax; k++) roadLines.push(k * CITY.pitch);
  const dashEnd = CITY.nodeMax * CITY.pitch - 7;
  for (const line of roadLines) {
    // dashes along north-south roads
    for (let z = -dashEnd; z <= dashEnd; z += 9) {
      if (Math.abs(z - CITY.pitch * Math.round(z / CITY.pitch)) < 11) continue;
      markingGeos.push(quad(0.16, 3.4, line, z, yellow));
    }
    // dashes along east-west roads
    for (let x = -dashEnd; x <= dashEnd; x += 9) {
      if (Math.abs(x - CITY.pitch * Math.round(x / CITY.pitch)) < 11) continue;
      markingGeos.push(quad(3.4, 0.16, x, line, yellow));
    }
  }
  for (let i = CITY.nodeMin; i <= CITY.nodeMax; i++) {
    for (let j = CITY.nodeMin; j <= CITY.nodeMax; j++) {
      const x0 = i * CITY.pitch;
      const z0 = j * CITY.pitch;
      for (const s of [-5, -3, -1, 1, 3, 5]) {
        markingGeos.push(quad(1.05, 2.7, x0 + s, z0 - 9.6, white));
        markingGeos.push(quad(1.05, 2.7, x0 + s, z0 + 9.6, white));
        markingGeos.push(quad(1.05, 2.7, x0 - 9.6, z0 + s, white, Math.PI / 2));
        markingGeos.push(quad(1.05, 2.7, x0 + 9.6, z0 + s, white, Math.PI / 2));
      }
    }
  }

  scene.add(mergeToMesh(buildingGeos, buildingMat, { cast: true, receive: true }));
  scene.add(mergeToMesh(shopGeos, shopMat, { cast: true, receive: true }));
  scene.add(mergeToMesh(detailGeos, detailMat, { cast: true, receive: true }));
  scene.add(mergeToMesh(sidewalkGeos, sidewalkMat, { cast: true, receive: true }));
  scene.add(mergeToMesh(curbGeos, curbMat, { cast: false, receive: true }));
  scene.add(mergeToMesh(lawnGeos, lawnMat, { cast: false, receive: true }));
  scene.add(mergeToMesh(waterGeos, waterMat, { cast: false, receive: true }));
  scene.add(mergeToMesh(sprayGeos, sprayMat, { cast: false, receive: false }));
  scene.add(mergeToMesh(markingGeos, markingMat, { cast: false, receive: false }));

  /* -------- trees (instanced) -------- */
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.23, 2.5, 6);
  trunkGeo.translate(0, 1.25, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4b34, roughness: 0.95 });
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;

  const blobs = [];
  const blobDefs = [
    [0, 3.4, 0, 1.65], [0.85, 3.0, 0.35, 1.05], [-0.8, 3.05, -0.3, 1.0],
    [0.2, 2.65, -0.75, 0.9], [-0.25, 3.9, 0.35, 0.85],
  ];
  for (const [x, y, z, r] of blobDefs) {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1, 0.92, 1);
    g.translate(x, y, z);
    blobs.push(g);
  }
  const leafGeo = mergeGeometries(blobs, false);
  const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.0 });
  const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, treeSpots.length);
  leafMesh.castShadow = true;
  leafMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const leafColors = ['#557a3c', '#63854a', '#486d36', '#6d8a4a', '#3f6233'];
  const trunkColor = new THREE.Color(0xffffff);
  treeSpots.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    trunkMesh.setMatrixAt(i, dummy.matrix);
    leafMesh.setMatrixAt(i, dummy.matrix);
    trunkMesh.setColorAt(i, trunkColor);
    leafMesh.setColorAt(i, new THREE.Color(rng.pick(leafColors)));
  });
  trunkMesh.instanceMatrix.needsUpdate = true;
  leafMesh.instanceMatrix.needsUpdate = true;
  scene.add(trunkMesh, leafMesh);

  /* -------- street lamps (instanced) -------- */
  const poleGeos = [];
  const pole = new THREE.CylinderGeometry(0.075, 0.11, 4.7, 6);
  pole.translate(0, 2.35, 0);
  poleGeos.push(pole);
  const arm = new THREE.BoxGeometry(0.95, 0.09, 0.1);
  arm.translate(0.42, 4.66, 0);
  poleGeos.push(arm);
  const poleMesh = new THREE.InstancedMesh(
    mergeGeometries(poleGeos, false),
    new THREE.MeshStandardMaterial({ color: 0x2e3336, roughness: 0.55, metalness: 0.5 }),
    lampSpots.length
  );
  poleMesh.castShadow = true;

  const headGeo = new THREE.BoxGeometry(0.52, 0.12, 0.26);
  headGeo.translate(0.86, 4.58, 0);
  const headMesh = new THREE.InstancedMesh(
    headGeo,
    new THREE.MeshStandardMaterial({
      color: 0xffe6b8, emissive: 0xffd08a, emissiveIntensity: 0.6, roughness: 0.4,
    }),
    lampSpots.length
  );
  lampSpots.forEach((l, i) => {
    dummy.position.set(l.x, l.y, l.z);
    dummy.rotation.set(0, l.rot, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poleMesh.setMatrixAt(i, dummy.matrix);
    headMesh.setMatrixAt(i, dummy.matrix);
  });
  poleMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
  scene.add(poleMesh, headMesh);

  /* -------- distant skyline -------- */
  const skylineGeos = [];
  const skyTints = [0x8d9da5, 0x7e909a, 0x9aa7ab, 0x74868f, 0xa3adaf];
  for (let i = 0; i < 110; i++) {
    const a = rng.range(0, Math.PI * 2);
    const radius = rng.range(400, 620);
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    const w = rng.range(12, 30);
    const d = rng.range(12, 30);
    const h = rng.range(18, 74) + (rng.chance(0.15) ? rng.range(20, 55) : 0);
    const g = new THREE.BoxGeometry(w, h, d);
    paint(g, rng.pick(skyTints));
    g.translate(x, h / 2 - 0.2, z);
    skylineGeos.push(g);
  }
  const skyline = mergeToMesh(
    skylineGeos,
    new THREE.MeshLambertMaterial({ vertexColors: true }),
    { cast: false, receive: false }
  );
  scene.add(skyline);

  return {
    blocks,
    buildings,
    treeSpots,
    lampSpots,
    obstacles,
    groundHeightAt,
    terrainHeightAt,
    blockElevation,
    park: PARK,
  };
}
