import * as THREE from '../vendor/three.module.js';

/* ============================================================
   COLOR ROYALE — a colourful 3D third-person battle island
   ============================================================ */

/* ----------------------------- helpers ----------------------------- */
const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const rand = (a = 1, b = 0) => b + Math.random() * (a - b);
const randInt = (a, b) => Math.floor(rand(a + 1, b));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const TAU = Math.PI * 2;

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

const UP = new THREE.Vector3(0, 1, 0);

/* ----------------------------- dom ----------------------------- */
const canvas = $('game-canvas');
const ui = {
  hud: $('hud'),
  menu: $('menu'),
  pause: $('pause'),
  end: $('end'),
  playBtn: $('play-btn'),
  resumeBtn: $('resume-btn'),
  restartPauseBtn: $('restart-pause-btn'),
  menuPauseBtn: $('menu-pause-btn'),
  retryBtn: $('retry-btn'),
  menuEndBtn: $('menu-end-btn'),
  waveNum: $('wave-num'),
  waveMax: $('wave-max'),
  killNum: $('kill-num'),
  hostileCount: $('hostile-count'),
  stormStatus: $('storm-status'),
  stormFill: $('storm-fill'),
  stormRadius: $('storm-radius'),
  stormHint: $('storm-hint'),
  stormOverlay: $('storm-overlay'),
  stormWarning: $('storm-warning'),
  damageFlash: $('damage-flash'),
  lowHealth: $('low-health'),
  healthFill: $('health-fill'),
  healthValue: $('health-value'),
  shieldFill: $('shield-fill'),
  shieldValue: $('shield-value'),
  weaponName: $('weapon-name'),
  reloadStatus: $('reload-status'),
  ammoMag: $('ammo-mag'),
  ammoReserve: $('ammo-reserve'),
  weaponSlots: $('weapon-slots'),
  reticle: $('reticle'),
  hitmarker: $('hitmarker'),
  killfeed: $('killfeed'),
  banner: $('banner'),
  bannerKicker: $('banner-kicker'),
  bannerText: $('banner-text'),
  bannerSub: $('banner-sub'),
  pickupToast: $('pickup-toast'),
  damageLayer: $('damage-layer'),
  minimap: $('minimap'),
  endKicker: $('end-kicker'),
  endTitle: $('end-title'),
  endSub: $('end-sub'),
  statWave: $('stat-wave'),
  statKills: $('stat-kills'),
  statAcc: $('stat-acc'),
  statTime: $('stat-time'),
  statScore: $('stat-score'),
  bestScore: $('best-score'),
  confetti: $('confetti'),
  muteToast: $('toast-mute'),
};

/* ----------------------------- renderer / scene ----------------------------- */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xb8e5ff, 135, 360);

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 600);
camera.position.set(45, 32, 55);

/* lighting */
const hemi = new THREE.HemisphereLight(0xd9f5ff, 0x274225, 1.35);
scene.add(hemi);

const sunLight = new THREE.DirectionalLight(0xfff2c9, 2.6);
sunLight.position.set(65, 105, 35);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -105;
sunLight.shadow.camera.right = 105;
sunLight.shadow.camera.top = 105;
sunLight.shadow.camera.bottom = -105;
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 260;
sunLight.shadow.bias = -0.0004;
sunLight.shadow.normalBias = 0.03;
scene.add(sunLight);
scene.add(sunLight.target);

const fillLight = new THREE.DirectionalLight(0xff82d8, 0.62);
fillLight.position.set(-60, 38, -45);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0x51e5ff, 0.45);
rimLight.position.set(20, 25, 70);
scene.add(rimLight);

/* ----------------------------- shared visuals ----------------------------- */
function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.16, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.32)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const glowTexture = makeGlowTexture();

/* sky */
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    uTop: { value: new THREE.Color(0x2e5bff) },
    uMid: { value: new THREE.Color(0x8b75ff) },
    uHorizon: { value: new THREE.Color(0xffb5df) },
  },
  vertexShader: `
    varying vec3 vWorld;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    varying vec3 vWorld;
    uniform vec3 uTop;
    uniform vec3 uMid;
    uniform vec3 uHorizon;
    void main() {
      float h = normalize(vWorld).y;
      vec3 col = mix(uHorizon, uMid, smoothstep(-0.04, 0.28, h));
      col = mix(col, uTop, smoothstep(0.2, 0.72, h));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 18), skyMat);
scene.add(sky);

const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
  map: glowTexture,
  color: 0xfff2a8,
  transparent: true,
  opacity: 0.9,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: false,
}));
sunSprite.position.set(150, 125, 125);
sunSprite.scale.set(85, 85, 1);
scene.add(sunSprite);

/* clouds */
const clouds = [];
const cloudMatA = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  emissive: 0xffd8f3,
  emissiveIntensity: 0.55,
  roughness: 1,
  transparent: true,
  opacity: 0.9,
  flatShading: true,
});
const cloudMatB = new THREE.MeshStandardMaterial({
  color: 0xffe4f9,
  emissive: 0xffb8ea,
  emissiveIntensity: 0.5,
  roughness: 1,
  transparent: true,
  opacity: 0.88,
  flatShading: true,
});
const cloudSphere = new THREE.SphereGeometry(1, 7, 5);
for (let i = 0; i < 11; i++) {
  const cloud = new THREE.Group();
  const puffs = randInt(4, 7);
  for (let p = 0; p < puffs; p++) {
    const puff = new THREE.Mesh(cloudSphere, p % 3 === 0 ? cloudMatB : cloudMatA);
    puff.position.set(rand(-10, 10), rand(-1.6, 1.6), rand(-5, 5));
    puff.scale.set(rand(5, 10), rand(2.7, 5), rand(4, 7));
    puff.rotation.y = rand(0, TAU);
    cloud.add(puff);
  }
  cloud.position.set(rand(-145, 145), rand(54, 88), rand(-145, 145));
  cloud.userData.speed = rand(0.35, 0.9);
  cloud.userData.startX = cloud.position.x;
  scene.add(cloud);
  clouds.push(cloud);
}

/* ----------------------------- game state ----------------------------- */
const game = {
  mode: 'menu', // menu | playing | paused | over | victory
  time: 0,
  elapsed: 0,
  wave: 0,
  maxWaves: 5,
  phase: 'intro', // intro | combat | intermission
  intermission: 2.2,
  spawnQueue: [],
  spawnTimer: 0,
  kills: 0,
  shotsFired: 0,
  shotsHit: 0,
  stormRadius: 84,
  stormTarget: 84,
  stormTick: 0,
  outsideStorm: false,
  menuAngle: 1.1,
  musicTimer: 0,
  musicStep: 0,
  minimapTimer: 0,
  cameraSnap: true,
  camFollow: new THREE.Vector3(),
  camPivot: new THREE.Vector3(),
  camBoom: 3.5,
  camDist: 3.5,
  camShoulder: 1.05,
  best: 0,
};
try { game.best = Number(localStorage.getItem('colorRoyaleBest')) || 0; } catch (e) { game.best = 0; }

const WEAPON_DEFS = [
  {
    id: 'pistol', name: 'POP PISTOL', short: 'PISTOL', color: '#ffd447', colorHex: 0xffd447,
    damage: 26, fireRate: 0.27, mag: 12, reserveStart: Infinity, reserveMax: Infinity,
    reload: 1.15, spread: 0.011, pellets: 1, range: 120, recoil: 0.016, aimFov: 55,
    tracer: 0xffe36a, impact: 0xffe36a, gunLength: 0.6,
  },
  {
    id: 'smg', name: 'BUBBLE SMG', short: 'SMG', color: '#39efff', colorHex: 0x39efff,
    damage: 11, fireRate: 0.078, mag: 30, reserveStart: 120, reserveMax: 240,
    reload: 1.55, spread: 0.026, pellets: 1, range: 90, recoil: 0.0065, aimFov: 58,
    tracer: 0x6ffbff, impact: 0x6ffbff, gunLength: 0.8,
  },
  {
    id: 'shotgun', name: 'SPLAT SHOTGUN', short: 'SHOTGUN', color: '#ff3fbf', colorHex: 0xff3fbf,
    damage: 9, fireRate: 0.82, mag: 6, reserveStart: 24, reserveMax: 48,
    reload: 1.95, spread: 0.072, pellets: 8, range: 44, recoil: 0.05, aimFov: 61,
    tracer: 0xff84e2, impact: 0xff84e2, gunLength: 1.0, falloff: true,
  },
  {
    id: 'rifle', name: 'LASER RIFLE', short: 'RIFLE', color: '#cbff3c', colorHex: 0xcbff3c,
    damage: 84, fireRate: 1.0, mag: 5, reserveStart: 15, reserveMax: 25,
    reload: 2.2, spread: 0.0015, pellets: 1, range: 220, recoil: 0.065, aimFov: 34,
    tracer: 0x8affff, impact: 0x8affff, gunLength: 1.25,
  },
];

/* ----------------------------- island terrain ----------------------------- */
const WORLD = {
  size: 220,
  segments: 52,
  waterLevel: -2.15,
  mapRadius: 95,
};
WORLD.step = WORLD.size / WORLD.segments;

const COLOR_ZONES = [
  { x: -34, z: -20, r: 27, color: new THREE.Color('#ff58cc') },
  { x: 32, z: 18, r: 26, color: new THREE.Color('#9865ff') },
  { x: 4, z: 40, r: 23, color: new THREE.Color('#ff9c3d') },
  { x: -38, z: 27, r: 21, color: new THREE.Color('#25e0c4') },
  { x: 12, z: -44, r: 20, color: new THREE.Color('#4d8dff') },
  { x: -2, z: 6, r: 18, color: new THREE.Color('#41e6d2') },
  { x: 22, z: 34, r: 18, color: new THREE.Color('#ff79c5') },
];
const GREEN_PALETTE = ['#4dce68', '#7ee35f', '#31c58d', '#a8e84f', '#46d9b8', '#68dd7a', '#2fc9a5'];

function terrainHeight(x, z) {
  const d = Math.hypot(x, z);
  const waves =
    Math.sin(x * 0.048) * 1.35 +
    Math.cos(z * 0.052) * 1.15 +
    Math.sin((x + z) * 0.035) * 1.6 +
    Math.sin(x * 0.11 + z * 0.07) * 0.45;
  const plateau = 2.2 * Math.max(0, 1 - d / 58);
  const fall = smoothstep(70, 102, d) * 15;
  return waves + plateau - fall - 0.4;
}

function terrainColor(x, z, h) {
  if (h < -1.55) {
    return new THREE.Color().setHSL(0.56, 0.68, 0.28 + hash2(x, z) * 0.035);
  }
  if (h < 0.35) {
    const c = new THREE.Color('#f4d072');
    c.offsetHSL(0, 0, (hash2(Math.floor(x / 3), Math.floor(z / 3)) - 0.5) * 0.055);
    return c;
  }
  const baseIndex = Math.floor(hash2(Math.floor(x / 9), Math.floor(z / 9)) * GREEN_PALETTE.length);
  const col = new THREE.Color(GREEN_PALETTE[baseIndex % GREEN_PALETTE.length]);
  for (const zone of COLOR_ZONES) {
    const d = Math.hypot(x - zone.x, z - zone.z);
    if (d < zone.r) {
      const mix = 1 - smoothstep(zone.r * 0.42, zone.r, d);
      col.lerp(zone.color, mix * 0.9);
    }
  }
  col.offsetHSL(0, 0, (hash2(Math.floor(x / 4), Math.floor(z / 4)) - 0.5) * 0.05);
  return col;
}

const terrainPositions = [];
const terrainColors = [];
const half = WORLD.size / 2;
for (let iz = 0; iz < WORLD.segments; iz++) {
  for (let ix = 0; ix < WORLD.segments; ix++) {
    const x0 = -half + ix * WORLD.step;
    const z0 = -half + iz * WORLD.step;
    const x1 = x0 + WORLD.step;
    const z1 = z0 + WORLD.step;
    const h00 = terrainHeight(x0, z0);
    const h10 = terrainHeight(x1, z0);
    const h01 = terrainHeight(x0, z1);
    const h11 = terrainHeight(x1, z1);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const col = terrainColor(cx, cz, (h00 + h10 + h01 + h11) / 4);
    const slope = (Math.abs(h10 - h00) + Math.abs(h01 - h00)) * 0.045;
    const shade = clamp(1 - slope, 0.78, 1.04);
    const r = col.r * shade;
    const g = col.g * shade;
    const b = col.b * shade;
    // triangle a, c, b
    terrainPositions.push(x0, h00, z0, x0, h01, z1, x1, h10, z0);
    // triangle b, c, d
    terrainPositions.push(x1, h10, z0, x0, h01, z1, x1, h11, z1);
    for (let i = 0; i < 6; i++) terrainColors.push(r, g, b);
  }
}
const terrainGeo = new THREE.BufferGeometry();
terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(terrainPositions, 3));
terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(terrainColors, 3));
terrainGeo.computeVertexNormals();
const terrainMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.96,
  metalness: 0,
  flatShading: true,
});
const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
terrainMesh.receiveShadow = true;
scene.add(terrainMesh);

const waterGeo = new THREE.PlaneGeometry(640, 640, 1, 1);
waterGeo.rotateX(-Math.PI / 2);
const waterMat = new THREE.MeshStandardMaterial({
  color: 0x167ad3,
  roughness: 0.22,
  metalness: 0.18,
  transparent: true,
  opacity: 0.86,
});
const water = new THREE.Mesh(waterGeo, waterMat);
water.position.y = WORLD.waterLevel;
water.receiveShadow = true;
scene.add(water);

// soft foam shelf around the island
const foamGeo = new THREE.RingGeometry(69, 87, 80);
foamGeo.rotateX(-Math.PI / 2);
const foamMat = new THREE.MeshBasicMaterial({
  color: 0x9cefff,
  transparent: true,
  opacity: 0.13,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const foam = new THREE.Mesh(foamGeo, foamMat);
foam.position.y = WORLD.waterLevel + 0.04;
scene.add(foam);

/* ----------------------------- floating particles ----------------------------- */
const particlePositions = [];
const particleColors = [];
const particlePalette = [new THREE.Color('#ff6fd7'), new THREE.Color('#6cf8ff'), new THREE.Color('#cbff3c')];
for (let i = 0; i < 240; i++) {
  const a = rand(0, TAU);
  const r = rand(8, 78);
  const x = Math.cos(a) * r;
  const z = Math.sin(a) * r;
  const y = terrainHeight(x, z) + rand(1.2, 12);
  particlePositions.push(x, y, z);
  const c = pick(particlePalette);
  particleColors.push(c.r, c.g, c.b);
}
const moteGeo = new THREE.BufferGeometry();
moteGeo.setAttribute('position', new THREE.Float32BufferAttribute(particlePositions, 3));
moteGeo.setAttribute('color', new THREE.Float32BufferAttribute(particleColors, 3));
const moteMat = new THREE.PointsMaterial({
  size: 0.18,
  vertexColors: true,
  transparent: true,
  opacity: 0.7,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  sizeAttenuation: true,
});
const motes = new THREE.Points(moteGeo, moteMat);
scene.add(motes);

/* ----------------------------- colliders / world data ----------------------------- */
const movementColliders = [];
const bulletBlockers = [terrainMesh];
const houses = [];
const coverPieces = [];
const pickups = [];
const effects = [];
let enemyHitMeshes = [];

function addCircleCollider(x, z, r) {
  movementColliders.push({ x, z, r });
}
function resolveCircleCollisions(pos, radius) {
  for (const c of movementColliders) {
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const min = radius + c.r;
    const d2 = dx * dx + dz * dz;
    if (d2 < min * min) {
      const d = Math.sqrt(d2) || 0.0001;
      const push = (min - d) / d;
      pos.x += dx * push;
      pos.z += dz * push;
    }
  }
}

/* ----------------------------- storm wall ----------------------------- */
const stormMat = new THREE.ShaderMaterial({
  transparent: true,
  side: THREE.DoubleSide,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: {
    uTime: { value: 0 },
    uColorA: { value: new THREE.Color(0x7c2cff) },
    uColorB: { value: new THREE.Color(0xff4fe0) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec2 vUv;
    uniform float uTime;
    uniform vec3 uColorA;
    uniform vec3 uColorB;
    void main() {
      float band = sin(vUv.x * 120.0 + uTime * 2.2 + sin(vUv.y * 12.0) * 1.4) * 0.5 + 0.5;
      float band2 = sin(vUv.x * 37.0 - uTime * 1.3) * 0.5 + 0.5;
      float vertical = smoothstep(0.0, 0.2, vUv.y) * (0.5 + 0.5 * (1.0 - vUv.y));
      float alpha = 0.05 + band * 0.09 + band2 * 0.06;
      vec3 col = mix(uColorA, uColorB, band * 0.7 + vUv.y * 0.3);
      gl_FragColor = vec4(col, alpha * (0.45 + vertical));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
});
const stormWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 96, 96, 1, true), stormMat);
stormWall.position.y = 38;
stormWall.scale.set(84, 1, 84);
stormWall.visible = false;
stormWall.renderOrder = 4;
scene.add(stormWall);

const stormRingGeo = new THREE.RingGeometry(0.992, 1, 128);
stormRingGeo.rotateX(-Math.PI / 2);
const stormRing = new THREE.Mesh(stormRingGeo, new THREE.MeshBasicMaterial({
  color: 0xc85cff,
  transparent: true,
  opacity: 0.72,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
}));
stormRing.position.y = WORLD.waterLevel + 0.12;
stormRing.visible = false;
stormRing.renderOrder = 5;
scene.add(stormRing);

/* ----------------------------- world structures ----------------------------- */
function addHouse(x, z, rot, bodyHex, roofHex, accentHex, scale = 1) {
  const group = new THREE.Group();
  group.position.set(x, terrainHeight(x, z), z);
  group.rotation.y = rot;

  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.82, metalness: 0.02, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: roofHex, roughness: 0.8, metalness: 0.02, flatShading: true });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x18203a, roughness: 0.7, flatShading: true });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x0e2a3e,
    emissive: accentHex,
    emissiveIntensity: 1.8,
    roughness: 0.5,
    flatShading: true,
  });

  const foundation = new THREE.Mesh(new THREE.BoxGeometry(7.2 * scale, 0.8 * scale, 7.2 * scale), darkMat);
  foundation.position.y = 0.35 * scale;
  foundation.receiveShadow = true;
  group.add(foundation);

  const body = new THREE.Mesh(new THREE.BoxGeometry(6.1 * scale, 3.2 * scale, 6.1 * scale), bodyMat);
  body.position.y = 2.15 * scale;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.2 * scale, 2.5 * scale, 4, 1), roofMat);
  roof.position.y = 4.95 * scale;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(6.3 * scale, 0.18 * scale, 6.3 * scale), glowMat);
  trim.position.y = 3.72 * scale;
  group.add(trim);

  const door = new THREE.Mesh(new THREE.BoxGeometry(1.25 * scale, 2.15 * scale, 0.14 * scale), darkMat);
  door.position.set(0, 1.55 * scale, 3.08 * scale);
  group.add(door);

  const doorGlow = new THREE.Mesh(new THREE.BoxGeometry(1.45 * scale, 0.13 * scale, 0.09 * scale), glowMat);
  doorGlow.position.set(0, 2.74 * scale, 3.12 * scale);
  group.add(doorGlow);

  for (const sx of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.05 * scale, 0.68 * scale, 0.1 * scale), glowMat);
    win.position.set(sx * 1.55 * scale, 2.4 * scale, 3.07 * scale);
    group.add(win);
  }
  for (const sx of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.1 * scale, 0.68 * scale, 1.05 * scale), glowMat);
    win.position.set(sx * 3.07 * scale, 2.4 * scale, 1.4 * scale);
    group.add(win);
  }

  // a little rooftop antenna
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * scale, 0.06 * scale, 1.8 * scale, 5), darkMat);
  pole.position.set(1.5 * scale, 6.2 * scale, -1.1 * scale);
  group.add(pole);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.15 * scale, 8, 6), glowMat);
  tip.position.set(1.5 * scale, 7.15 * scale, -1.1 * scale);
  group.add(tip);

  scene.add(group);
  addCircleCollider(x, z, 4.75 * scale);
  bulletBlockers.push(foundation, body, roof);
  houses.push({ x, z, r: 4.75 * scale, rot, scale });
  return group;
}

function addCoverWall(x, z, rot, length, colorHex) {
  const group = new THREE.Group();
  group.position.set(x, terrainHeight(x, z), z);
  group.rotation.y = rot;
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.78, flatShading: true });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(length, 1.35, 0.58), mat);
  wall.position.y = 0.68;
  wall.castShadow = true;
  wall.receiveShadow = true;
  group.add(wall);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(length * 0.92, 0.12, 0.62), new THREE.MeshStandardMaterial({
    color: 0x10172b, emissive: colorHex, emissiveIntensity: 0.3, roughness: 0.8, flatShading: true,
  }));
  stripe.position.y = 1.22;
  group.add(stripe);
  scene.add(group);
  bulletBlockers.push(wall);
  for (const t of [-0.34, 0, 0.34]) {
    addCircleCollider(x + Math.cos(rot) * length * t, z - Math.sin(rot) * length * t, 0.7);
  }
  coverPieces.push({ x, z, rot, length });
  return group;
}

function addCrate(x, z, scale, colorHex) {
  const group = new THREE.Group();
  group.position.set(x, terrainHeight(x, z) + scale * 0.5, z);
  group.rotation.y = rand(0, TAU);
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.8, flatShading: true });
  const box = new THREE.Mesh(new THREE.BoxGeometry(scale, scale, scale), mat);
  box.castShadow = true;
  box.receiveShadow = true;
  group.add(box);
  const band = new THREE.Mesh(new THREE.BoxGeometry(scale * 1.04, scale * 0.18, scale * 1.04), new THREE.MeshStandardMaterial({
    color: 0x101628, roughness: 0.7, flatShading: true,
  }));
  band.position.y = 0;
  group.add(band);
  scene.add(group);
  addCircleCollider(x, z, scale * 0.68);
  bulletBlockers.push(box);
  return group;
}

// layouts
addHouse(-31, -20, 0.35, 0xffca4d, 0x8a52ff, 0xfff28a, 1);
addHouse(30, -25, -0.6, 0x3edcff, 0xff4fbf, 0xa9f8ff, 1.05);
addHouse(34, 18, 2.5, 0xb369ff, 0x3ee6bd, 0xffc9ff, 0.95);
addHouse(-24, 34, -0.2, 0xff7a5c, 0x43e0ff, 0xffe2a8, 0.9);
addHouse(2, -50, 0.1, 0x75ea65, 0x9e64ff, 0xf4ffb0, 0.9);

addCoverWall(11, 8, -0.45, 8.5, 0xffd447);
addCoverWall(-13, -5, 0.65, 9, 0x39efff);
addCoverWall(6, -22, 0.15, 7, 0xff3fbf);
addCoverWall(-16, 15, -0.9, 6.5, 0xb66cff);
addCoverWall(20, 34, 1.1, 7.5, 0xcbff3c);
addCoverWall(-40, 3, 0.2, 8, 0xff8b3d);

for (let i = 0; i < 12; i++) {
  const a = rand(0, TAU);
  const d = rand(10, 58);
  const x = Math.cos(a) * d;
  const z = Math.sin(a) * d;
  if (terrainHeight(x, z) > 0.2) addCrate(x, z, rand(1.0, 1.9), pick([0xffd447, 0xff3fbf, 0x39efff, 0xcbff3c, 0x925dff]));
}

/* ----------------------------- trees, rocks, crystals ----------------------------- */
const treeCrownColors = [0xff58c7, 0x9b6bff, 0x39efff, 0xcbff3c, 0xff9c3d, 0x3fe3b0];
const treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x6b3d31, roughness: 1, flatShading: true });

function positionIsClear(x, z, clearance) {
  for (const c of movementColliders) {
    if (Math.hypot(x - c.x, z - c.z) < c.r + clearance) return false;
  }
  return true;
}

function addTree(x, z, scale) {
  const group = new THREE.Group();
  const ground = terrainHeight(x, z);
  group.position.set(x, ground, z);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.46 * scale, 2.5 * scale, 6), treeTrunkMat);
  trunk.position.y = 1.25 * scale;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  const crownMat = new THREE.MeshStandardMaterial({
    color: pick(treeCrownColors),
    roughness: 0.86,
    flatShading: true,
  });
  const crownGeo = new THREE.IcosahedronGeometry(1.35 * scale, 0);
  for (let i = 0; i < 3; i++) {
    const crown = new THREE.Mesh(crownGeo, crownMat);
    crown.position.set(rand(-0.65, 0.65) * scale, (2.6 + i * 0.62) * scale, rand(-0.65, 0.65) * scale);
    crown.scale.set(rand(0.75, 1.15), rand(0.7, 1.05), rand(0.75, 1.15));
    crown.rotation.set(rand(0, 1), rand(0, TAU), rand(0, 1));
    crown.castShadow = true;
    group.add(crown);
  }
  scene.add(group);
  addCircleCollider(x, z, 0.58 * scale);
  bulletBlockers.push(trunk);
}

let placed = 0;
for (let i = 0; i < 140 && placed < 48; i++) {
  const a = rand(0, TAU);
  const r = rand(12, 69);
  const x = Math.cos(a) * r;
  const z = Math.sin(a) * r;
  if (terrainHeight(x, z) < 0.35) continue;
  if (!positionIsClear(x, z, 2.2)) continue;
  if (Math.hypot(x, z - 22) < 7) continue;
  addTree(x, z, rand(0.78, 1.5));
  placed++;
}

const rockMats = [
  new THREE.MeshStandardMaterial({ color: 0x68748f, roughness: 0.9, flatShading: true }),
  new THREE.MeshStandardMaterial({ color: 0x876cff, roughness: 0.85, flatShading: true }),
  new THREE.MeshStandardMaterial({ color: 0x4ea6a0, roughness: 0.9, flatShading: true }),
];
const rockGeo = new THREE.DodecahedronGeometry(1, 0);
for (let i = 0; i < 40; i++) {
  const a = rand(0, TAU);
  const r = rand(10, 70);
  const x = Math.cos(a) * r;
  const z = Math.sin(a) * r;
  if (terrainHeight(x, z) < 0.15) continue;
  if (!positionIsClear(x, z, 2.8)) continue;
  if (Math.hypot(x, z - 22) < 8) continue;
  const s = rand(0.7, 2.1);
  const rock = new THREE.Mesh(rockGeo, pick(rockMats));
  rock.position.set(x, terrainHeight(x, z) + s * 0.35, z);
  rock.scale.set(s, s * rand(0.55, 0.95), s);
  rock.rotation.set(rand(0, 1.2), rand(0, TAU), rand(0, 1.2));
  rock.castShadow = true;
  rock.receiveShadow = true;
  scene.add(rock);
  bulletBlockers.push(rock);
  addCircleCollider(x, z, s * 0.7);
}

const crystalColors = [0xff5bd6, 0x64f5ff, 0xc9ff4e, 0xa373ff];
for (let i = 0; i < 18; i++) {
  const a = rand(0, TAU);
  const r = rand(14, 68);
  const x = Math.cos(a) * r;
  const z = Math.sin(a) * r;
  if (terrainHeight(x, z) < 0.3 || !positionIsClear(x, z, 1.2)) continue;
  const color = pick(crystalColors);
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.4,
    roughness: 0.35,
    metalness: 0.2,
    flatShading: true,
  });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(rand(0.35, 0.75), 0), mat);
  crystal.position.set(x, terrainHeight(x, z) + rand(1.2, 2.3), z);
  crystal.scale.y = rand(1.5, 2.6);
  crystal.rotation.set(rand(-0.3, 0.3), rand(0, TAU), rand(-0.3, 0.3));
  scene.add(crystal);
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture,
    color,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  aura.position.copy(crystal.position);
  aura.scale.set(2.5, 2.5, 1);
  scene.add(aura);
}

/* ----------------------------- minimap ----------------------------- */
const mapBase = document.createElement('canvas');
mapBase.width = mapBase.height = 360;
const mapBaseCtx = mapBase.getContext('2d');
const mapSize = 360;
const mapCenter = mapSize / 2;
const mapScale = 1.62;

function buildMinimapBase() {
  const ctx = mapBaseCtx;
  ctx.clearRect(0, 0, mapSize, mapSize);
  ctx.save();
  ctx.beginPath();
  ctx.arc(mapCenter, mapCenter, 176, 0, TAU);
  ctx.clip();
  const ocean = ctx.createRadialGradient(mapCenter, mapCenter, 30, mapCenter, mapCenter, 176);
  ocean.addColorStop(0, '#0f3e73');
  ocean.addColorStop(1, '#061125');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, mapSize, mapSize);

  const cell = 4.2;
  for (let z = -98; z <= 98; z += cell) {
    for (let x = -98; x <= 98; x += cell) {
      const h = terrainHeight(x, z);
      if (h < -1.7) continue;
      const c = terrainColor(x, z, h);
      ctx.fillStyle = `rgb(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)})`;
      const px = mapCenter + x * mapScale;
      const py = mapCenter + z * mapScale;
      ctx.fillRect(px - 2.4, py - 2.4, cell * mapScale + 1, cell * mapScale + 1);
    }
  }

  // buildings
  for (const h of houses) {
    const px = mapCenter + h.x * mapScale;
    const py = mapCenter + h.z * mapScale;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-h.rot);
    ctx.fillStyle = 'rgba(10,14,30,0.75)';
    ctx.fillRect(-4.5, -4.5, 9, 9);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-4.5, -4.5, 9, 9);
    ctx.restore();
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  for (let r = 20; r < 100; r += 20) {
    ctx.beginPath();
    ctx.arc(mapCenter, mapCenter, r * mapScale, 0, TAU);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,220,130,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(mapCenter, mapCenter, 76 * mapScale, 0, TAU);
  ctx.stroke();
  ctx.restore();
}
buildMinimapBase();

const mapCtx = ui.minimap.getContext('2d');

/* ----------------------------- audio ----------------------------- */
class SoundSystem {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = false;
  }
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    const length = Math.floor(this.ctx.sampleRate * 1.2);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
  }
  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
  }
  tone(freq, duration, type = 'sine', gain = 0.1, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }
  noise(duration, gain, freq, q = 1.2, delay = 0, type = 'bandpass') {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.03);
  }
  shot(kind, enemy = false) {
    if (!this.ctx) return;
    const v = enemy ? 0.55 : 1;
    if (kind === 'pistol') {
      this.noise(0.09, 0.15 * v, 1100, 0.8);
      this.tone(150, 0.1, 'square', 0.09 * v, 55);
    } else if (kind === 'smg') {
      this.noise(0.055, 0.1 * v, 1900, 1);
      this.tone(210, 0.06, 'square', 0.045 * v, 100);
    } else if (kind === 'shotgun') {
      this.noise(0.2, 0.24 * v, 620, 0.55);
      this.tone(95, 0.2, 'sawtooth', 0.14 * v, 36);
    } else if (kind === 'rifle') {
      this.tone(1350, 0.18, 'sawtooth', 0.08 * v, 180);
      this.noise(0.12, 0.1 * v, 2600, 1.4);
    }
  }
  enemyShot(kind) {
    this.shot(kind, true);
  }
  reloadStart() {
    this.tone(640, 0.045, 'square', 0.035, 500);
    this.tone(420, 0.05, 'square', 0.03, 300, 0.13);
  }
  reloadDone() {
    this.tone(740, 0.06, 'square', 0.04, 960);
    this.noise(0.05, 0.04, 3000, 1.5);
  }
  hit(headshot = false) {
    if (headshot) {
      this.tone(1280, 0.09, 'triangle', 0.09, 1900);
      this.tone(1920, 0.06, 'sine', 0.045, 2400, 0.02);
    } else {
      this.tone(900, 0.055, 'square', 0.055, 640);
    }
  }
  kill() {
    this.tone(520, 0.08, 'triangle', 0.07, 880);
    this.tone(1040, 0.12, 'triangle', 0.06, 1560, 0.05);
    this.noise(0.14, 0.045, 700, 0.8, 0.02);
  }
  hurt() {
    this.tone(120, 0.16, 'sawtooth', 0.1, 55);
    this.noise(0.09, 0.08, 380, 0.6);
  }
  pickup() {
    this.tone(660, 0.09, 'sine', 0.06, 880);
    this.tone(990, 0.12, 'sine', 0.05, 1320, 0.07);
  }
  jump() { this.tone(280, 0.07, 'sine', 0.03, 420); }
  swap() { this.tone(500, 0.04, 'square', 0.035, 700); }
  empty() { this.tone(160, 0.05, 'square', 0.04, 100); }
  waveHorn() {
    this.tone(220, 0.3, 'sawtooth', 0.05, 220);
    this.tone(330, 0.34, 'sawtooth', 0.04, 330, 0.05);
    this.tone(440, 0.38, 'triangle', 0.045, 440, 0.1);
    this.noise(0.3, 0.04, 900, 0.7);
  }
  waveClear() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.06, f, i * 0.08));
  }
  victory() {
    [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.07, f, i * 0.11));
    [262, 330, 392].forEach((f) => this.tone(f, 1.6, 'sawtooth', 0.025, f, 0.2));
  }
  defeat() {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.45, 'triangle', 0.06, f * 0.94, i * 0.16));
  }
  music() {
    if (!this.ctx || this.muted) return;
    const step = game.musicStep % 16;
    const bassNotes = [55, 55, 65.4, 49, 55, 73.4, 65.4, 49];
    if (step % 2 === 0) {
      this.tone(bassNotes[(step / 2) % bassNotes.length], 0.16, 'triangle', 0.035, bassNotes[(step / 2) % bassNotes.length] * 0.99);
    }
    if (step % 4 === 0) this.tone(65, 0.09, 'sine', 0.04, 38);
    const arp = [523, 659, 784, 1046, 784, 659, 587, 440];
    if (step % 2 === 1) this.tone(arp[step % arp.length] * 0.5, 0.09, 'sine', 0.012, arp[step % arp.length] * 0.5);
  }
}
const audio = new SoundSystem();

/* ----------------------------- effects ----------------------------- */
const tracerGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
const particleGeoTemplate = new THREE.BufferGeometry();

function spawnTracer(from, to, color, radius = 0.018, life = 0.075) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  if (len < 0.02) return;
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(tracerGeo, mat);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  mesh.scale.set(radius, len, radius);
  scene.add(mesh);
  effects.push({ type: 'tracer', mesh, mat, life, maxLife: life });
}

function spawnBurst(pos, color, count = 7, speed = 4.5, size = 0.11, life = 0.5) {
  const positions = new Float32Array(count * 3);
  const velocities = [];
  for (let i = 0; i < count; i++) {
    velocities.push(new THREE.Vector3(rand(-1, 1), rand(-0.2, 1.2), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.35, 1)));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.position.copy(pos);
  scene.add(points);
  effects.push({ type: 'burst', points, geo, mat, velocities, life, maxLife: life, gravity: 9 });
}

function spawnMuzzleFlash(pos, color, scale = 0.9) {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture,
    color,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.copy(pos);
  sprite.scale.set(scale, scale, 1);
  sprite.material.rotation = rand(0, TAU);
  scene.add(sprite);
  effects.push({ type: 'flash', sprite, mat, life: 0.065, maxLife: 0.065 });
}

function spawnBeam(pos, color, height = 18, radius = 0.5, life = 0.7) {
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.55, height, 12, 1, true), mat);
  mesh.position.set(pos.x, pos.y + height / 2, pos.z);
  scene.add(mesh);
  effects.push({ type: 'beam', mesh, mat, life, maxLife: life });
}

function spawnRing(pos, color, radius = 2, life = 0.55) {
  const geo = new THREE.RingGeometry(0.82, 1, 40);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(pos);
  mesh.position.y += 0.05;
  mesh.scale.setScalar(radius);
  scene.add(mesh);
  effects.push({ type: 'ring', mesh, geo, mat, life, maxLife: life, grow: 2.5 });
}

function updateEffects(dt) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i];
    e.life -= dt;
    const t = clamp(e.life / e.maxLife, 0, 1);
    if (e.type === 'tracer') {
      e.mat.opacity = 0.9 * t;
    } else if (e.type === 'burst') {
      const arr = e.geo.attributes.position.array;
      for (let p = 0; p < e.velocities.length; p++) {
        const v = e.velocities[p];
        v.y -= e.gravity * dt;
        arr[p * 3] += v.x * dt;
        arr[p * 3 + 1] += v.y * dt;
        arr[p * 3 + 2] += v.z * dt;
      }
      e.geo.attributes.position.needsUpdate = true;
      e.mat.opacity = t;
    } else if (e.type === 'flash') {
      e.mat.opacity = t;
      const s = 1 + (1 - t) * 0.8;
      e.sprite.scale.set(s, s, 1);
    } else if (e.type === 'beam') {
      e.mat.opacity = 0.55 * t;
      e.mesh.scale.x = e.mesh.scale.z = 1 + (1 - t) * 1.6;
    } else if (e.type === 'ring') {
      e.mat.opacity = 0.72 * t;
      const s = 1 + (1 - t) * e.grow;
      e.mesh.scale.set(s, 1, s);
    }
    if (e.life <= 0) {
      scene.remove(e.mesh || e.points || e.sprite);
      if (e.geo) e.geo.dispose();
      if (e.mat) e.mat.dispose();
      effects.splice(i, 1);
    }
  }
}

function clearEffects() {
  for (const e of effects) {
    scene.remove(e.mesh || e.points || e.sprite);
    if (e.geo) e.geo.dispose();
    if (e.mat) e.mat.dispose();
  }
  effects.length = 0;
}

/* ----------------------------- damage numbers + feedback ----------------------------- */
function spawnDamageNumber(worldPos, amount, kind = '') {
  const projected = worldPos.clone().project(camera);
  if (projected.z > 1 || projected.z < -1) return;
  const x = (projected.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-projected.y * 0.5 + 0.5) * window.innerHeight;
  if (x < -50 || x > window.innerWidth + 50 || y < -50 || y > window.innerHeight + 50) return;
  const el = document.createElement('div');
  el.className = 'dmg-num' + (kind ? ` ${kind}` : '');
  el.textContent = Math.round(amount);
  el.style.left = `${x + rand(-10, 10)}px`;
  el.style.top = `${y + rand(-6, 6)}px`;
  ui.damageLayer.appendChild(el);
  window.setTimeout(() => el.remove(), 780);
}

function showHitmarker(kind = '') {
  ui.hitmarker.className = '';
  void ui.hitmarker.offsetWidth;
  ui.hitmarker.className = `active ${kind}`;
}

let pickupToastTimer = 0;
function showToast(text, color = '#ffffff') {
  ui.pickupToast.textContent = text;
  ui.pickupToast.style.color = color;
  ui.pickupToast.classList.remove('show');
  void ui.pickupToast.offsetWidth;
  ui.pickupToast.classList.add('show');
  window.clearTimeout(pickupToastTimer);
  pickupToastTimer = window.setTimeout(() => ui.pickupToast.classList.remove('show'), 1500);
}

let bannerTimer = 0;
function announce(kicker, text, sub) {
  ui.bannerKicker.textContent = kicker;
  ui.bannerText.innerHTML = text;
  ui.bannerSub.textContent = sub;
  ui.banner.classList.remove('show');
  void ui.banner.offsetWidth;
  ui.banner.classList.add('show');
  window.clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => ui.banner.classList.remove('show'), 2550);
}

let damageFlashTimer = 0;
function flashDamage(color = 'red') {
  ui.damageFlash.style.opacity = color === 'purple' ? '0.3' : '0.85';
  window.clearTimeout(damageFlashTimer);
  damageFlashTimer = window.setTimeout(() => { ui.damageFlash.style.opacity = '0'; }, 130);
}

function addKillFeed(name, headshot = false) {
  const entry = document.createElement('div');
  entry.className = `kill-entry${headshot ? ' head' : ''}`;
  entry.innerHTML = `<b>YOU</b> &nbsp;▸&nbsp; <span class="victim">${name}</span>`;
  ui.killfeed.prepend(entry);
  while (ui.killfeed.children.length > 5) ui.killfeed.lastElementChild.remove();
  window.setTimeout(() => entry.remove(), 4200);
}

/* ----------------------------- player ----------------------------- */
const player = {
  pos: new THREE.Vector3(0, 2, 22),
  vel: new THREE.Vector3(),
  vy: 0,
  onGround: true,
  yaw: Math.PI,
  pitch: 0.02,
  radius: 0.43,
  health: 100,
  shield: 50,
  alive: true,
  aiming: false,
  active: 0,
  weapons: WEAPON_DEFS.map((d) => ({
    ammo: d.mag,
    reserve: d.reserveStart,
  })),
  fireTimer: 0,
  reloading: false,
  reloadTimer: 0,
  reloadIndex: -1,
  walkPhase: 0,
  moveAmount: 0,
  recoilKick: 0,
  shake: 0,
  model: null,
  gunGroup: null,
  gunMeshes: [],
  muzzles: [],
  legL: null,
  legR: null,
  armL: null,
  armR: null,
  head: null,
  footstepTimer: 0,
  stormTick: 0,
  emptyToast: 0,
};

function makeGunModel(def) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: def.colorHex, roughness: 0.5, metalness: 0.25, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b2238, roughness: 0.55, metalness: 0.35, flatShading: true });
  const glow = new THREE.MeshStandardMaterial({
    color: 0x142033,
    emissive: def.colorHex,
    emissiveIntensity: 1.6,
    roughness: 0.4,
    flatShading: true,
  });

  if (def.id === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.58), mat);
    slide.position.set(0, 0.02, 0.3);
    group.add(slide);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 8), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.05, 0.68);
    group.add(barrel);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.17), dark);
    grip.position.set(0, -0.18, 0.08);
    grip.rotation.x = -0.22;
    group.add(grip);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.06), glow);
    sight.position.set(0, 0.13, 0.47);
    group.add(sight);
  } else if (def.id === 'smg') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.7), mat);
    body.position.set(0, 0.01, 0.32);
    group.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.3, 8), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.82);
    group.add(barrel);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.38, 0.2), dark);
    mag.position.set(0, -0.27, 0.3);
    mag.rotation.x = -0.12;
    group.add(mag);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.17), dark);
    grip.position.set(0, -0.2, 0.02);
    grip.rotation.x = -0.18;
    group.add(grip);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.32), dark);
    stock.position.set(0, 0.03, -0.16);
    group.add(stock);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.04, 0.38), glow);
    strip.position.set(0, 0.12, 0.3);
    group.add(strip);
  } else if (def.id === 'shotgun') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.72), mat);
    body.position.set(0, 0.02, 0.36);
    group.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.75, 10), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.095, 0.8);
    group.add(barrel);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.19, 0.24), mat);
    pump.position.set(0, 0.015, 0.55);
    group.add(pump);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.22, 0.42), mat);
    stock.position.set(0, -0.06, -0.12);
    group.add(stock);
    const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.05, 0.4), glow);
    glowStrip.position.set(0, 0.14, 0.35);
    group.add(glowStrip);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.95), mat);
    body.position.set(0, 0.02, 0.45);
    group.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.6, 8), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.08, 1.08);
    group.add(barrel);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.35, 10), dark);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.22, 0.45);
    group.add(scope);
    const scopeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.3), glow);
    scopeGlow.position.set(0, 0.28, 0.45);
    group.add(scopeGlow);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.24, 0.38), mat);
    stock.position.set(0, -0.05, -0.06);
    group.add(stock);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.25, 0.18), dark);
    mag.position.set(0, -0.24, 0.38);
    group.add(mag);
    const energy = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 6), glow);
    energy.rotation.x = Math.PI / 2;
    energy.position.set(0.09, 0.02, 1.02);
    group.add(energy);
  }

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, def.id === 'shotgun' ? 0.095 : 0.06, def.gunLength + 0.12);
  group.add(muzzle);
  return { group, muzzle };
}

function buildPlayerModel() {
  const model = new THREE.Group();
  model.rotation.order = 'YXZ';
  const suit = new THREE.MeshStandardMaterial({ color: 0x29d9ff, roughness: 0.62, metalness: 0.12, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x172142, roughness: 0.7, metalness: 0.12, flatShading: true });
  const glow = new THREE.MeshStandardMaterial({ color: 0x182840, emissive: 0x6ef7ff, emissiveIntensity: 2.2, roughness: 0.4, flatShading: true });
  const skin = new THREE.MeshStandardMaterial({ color: 0xffd9c2, roughness: 0.8, flatShading: true });
  const lime = new THREE.MeshStandardMaterial({ color: 0xcbff3c, roughness: 0.55, metalness: 0.1, flatShading: true });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.9, 0.42), suit);
  torso.position.y = 1.32;
  torso.castShadow = true;
  model.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.46), dark);
  chest.position.set(0, 1.38, 0.02);
  model.add(chest);
  const chestGlow = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.08, 0.48), glow);
  chestGlow.position.set(0, 1.46, 0.02);
  model.add(chestGlow);

  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.4), dark);
  hips.position.y = 0.83;
  hips.castShadow = true;
  model.add(hips);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.64, 0.26), dark);
  backpack.position.set(0, 1.35, -0.31);
  backpack.castShadow = true;
  model.add(backpack);
  const packStripe = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.28), lime);
  packStripe.position.set(0, 1.48, -0.31);
  model.add(packStripe);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.88, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), skin);
  head.position.y = 0.02;
  head.castShadow = true;
  headPivot.add(head);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.06), glow);
  visor.position.set(0, 0.06, 0.21);
  headPivot.add(visor);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.42), lime);
  cap.position.set(0, 0.23, 0);
  headPivot.add(cap);
  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.18), lime);
  capBrim.position.set(0, 0.18, 0.27);
  headPivot.add(capBrim);
  model.add(headPivot);

  function makeArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.49, 1.63, 0);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.2), suit);
    upper.position.y = -0.27;
    upper.castShadow = true;
    pivot.add(upper);
    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.22), dark);
    glove.position.y = -0.62;
    pivot.add(glove);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.06, 0.21), glow);
    band.position.y = -0.45;
    pivot.add(band);
    model.add(pivot);
    return pivot;
  }
  const armL = makeArm(1);
  const armR = makeArm(-1);
  armR.rotation.x = -1.12;
  armR.rotation.z = 0.16;

  function makeLeg(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.2, 0.78, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.66, 0.26), dark);
    leg.position.y = -0.33;
    leg.castShadow = true;
    pivot.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.2, 0.38), suit);
    boot.position.set(0, -0.69, 0.06);
    boot.castShadow = true;
    pivot.add(boot);
    model.add(pivot);
    return pivot;
  }
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  const gunGroup = new THREE.Group();
  gunGroup.position.set(-0.56, 1.28, 0.16);
  gunGroup.rotation.x = -0.02;
  gunGroup.rotation.y = 0.06;
  player.gunMeshes = WEAPON_DEFS.map((def) => {
    const gun = makeGunModel(def);
    gun.group.visible = false;
    gunGroup.add(gun.group);
    return gun;
  });
  model.add(gunGroup);

  model.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  scene.add(model);
  player.model = model;
  player.gunGroup = gunGroup;
  player.gunMeshes[player.active].group.visible = true;
  player.muzzles = player.gunMeshes.map((g) => g.muzzle);
  player.legL = legL;
  player.legR = legR;
  player.armL = armL;
  player.armR = armR;
  player.head = headPivot;
}
buildPlayerModel();

/* ----------------------------- player functions ----------------------------- */
function currentWeaponDef() { return WEAPON_DEFS[player.active]; }
function currentWeaponState() { return player.weapons[player.active]; }

function resetPlayerForRun(inMenu = false) {
  player.pos.set(0, terrainHeight(0, 22), 22);
  player.vel.set(0, 0, 0);
  player.vy = 0;
  player.onGround = true;
  player.yaw = Math.PI;
  player.pitch = 0.02;
  player.health = 100;
  player.shield = 75;
  player.alive = true;
  player.aiming = false;
  player.active = 0;
  player.weapons = WEAPON_DEFS.map((d) => ({ ammo: d.mag, reserve: d.reserveStart }));
  player.fireTimer = 0;
  player.reloading = false;
  player.reloadTimer = 0;
  player.reloadIndex = -1;
  player.walkPhase = 0;
  player.recoilKick = 0;
  player.shake = 0;
  player.stormTick = 0;
  player.moveAmount = 0;
  if (player.model) {
    player.model.visible = true;
    player.model.position.copy(player.pos);
    player.model.rotation.set(0, player.yaw, 0);
    player.gunGroup.rotation.x = -player.pitch;
  }
  for (let i = 0; i < player.gunMeshes.length; i++) {
    player.gunMeshes[i].group.visible = i === player.active;
  }
}

function setWeapon(index) {
  if (index < 0 || index >= WEAPON_DEFS.length || index === player.active) return;
  player.active = index;
  player.reloading = false;
  player.reloadTimer = 0;
  for (let i = 0; i < player.gunMeshes.length; i++) {
    player.gunMeshes[i].group.visible = i === player.active;
  }
  player.recoilKick = Math.max(player.recoilKick, 0.6);
  audio.swap();
  updateHUD();
}

function startReload() {
  if (player.reloading) return;
  const def = currentWeaponDef();
  const state = currentWeaponState();
  if (state.ammo >= def.mag) return;
  if (state.reserve <= 0) return;
  player.reloading = true;
  player.reloadTimer = def.reload;
  player.reloadIndex = player.active;
  audio.reloadStart();
}

function finishReload() {
  if (!player.reloading) return;
  const index = player.reloadIndex;
  const def = WEAPON_DEFS[index];
  const state = player.weapons[index];
  const needed = def.mag - state.ammo;
  if (state.reserve === Infinity) {
    state.ammo = def.mag;
  } else {
    const take = Math.min(needed, state.reserve);
    state.ammo += take;
    state.reserve -= take;
  }
  player.reloading = false;
  player.reloadTimer = 0;
  player.reloadIndex = -1;
  audio.reloadDone();
}

function updatePlayer(dt) {
  if (!player.alive || game.mode !== 'playing') return;
  const def = currentWeaponDef();

  // keyboard look fallback (also handy with pointer lock)
  const keys = input.keys;
  if (keys.has('ArrowLeft')) player.yaw += dt * 1.9;
  if (keys.has('ArrowRight')) player.yaw -= dt * 1.9;
  if (keys.has('ArrowUp')) player.pitch = clamp(player.pitch + dt * 1.4, -1.14, 1.16);
  if (keys.has('ArrowDown')) player.pitch = clamp(player.pitch - dt * 1.4, -1.14, 1.16);

  // movement vectors
  const forward = new THREE.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw));
  const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
  let ix = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  let iz = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  const wish = new THREE.Vector3();
  if (ix !== 0 || iz !== 0) {
    wish.addScaledVector(forward, iz).addScaledVector(right, ix).normalize();
  }

  const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = player.aiming ? 5.4 : (sprinting ? 12.4 : 8.6);
  const accel = player.onGround ? 14 : 4.2;
  player.vel.x = damp(player.vel.x, wish.x * speed, accel, dt);
  player.vel.z = damp(player.vel.z, wish.z * speed, accel, dt);

  const oldX = player.pos.x;
  const oldZ = player.pos.z;
  player.pos.x += player.vel.x * dt;
  player.pos.z += player.vel.z * dt;
  resolveCircleCollisions(player.pos, player.radius);

  // don't walk into the ocean
  if (terrainHeight(player.pos.x, player.pos.z) < -1.3) {
    if (terrainHeight(oldX, player.pos.z) >= -1.3) {
      player.pos.x = oldX;
    } else if (terrainHeight(player.pos.x, oldZ) >= -1.3) {
      player.pos.z = oldZ;
    } else {
      player.pos.x = oldX;
      player.pos.z = oldZ;
    }
  }

  const ground = terrainHeight(player.pos.x, player.pos.z);
  if (input.jumpQueued && player.onGround) {
    player.vy = 8.6;
    player.onGround = false;
    audio.jump();
  }
  input.jumpQueued = false;
  if (!player.onGround) {
    player.vy -= 25 * dt;
    player.pos.y += player.vy * dt;
    if (player.pos.y <= ground) {
      player.pos.y = ground;
      player.vy = 0;
      player.onGround = true;
    }
  } else {
    player.pos.y = ground;
  }

  const horizSpeed = Math.hypot(player.vel.x, player.vel.z);
  player.moveAmount = clamp(horizSpeed / 12.4, 0, 1);
  if (player.onGround && horizSpeed > 1.2) {
    player.walkPhase += dt * (6 + horizSpeed * 0.8);
    player.footstepTimer -= dt;
    if (player.footstepTimer <= 0) {
      player.footstepTimer = sprinting ? 0.25 : 0.38;
    }
  } else {
    player.walkPhase += dt * 1.4;
  }
  player.aiming = input.aim;

  // timers
  player.fireTimer = Math.max(0, player.fireTimer - dt);
  player.recoilKick = Math.max(0, player.recoilKick - dt * 7.5);
  player.shake = Math.max(0, player.shake - dt * 2.8);
  if (player.emptyToast > 0) player.emptyToast -= dt;
  if (player.reloading) {
    player.reloadTimer -= dt;
    if (player.reloadTimer <= 0) finishReload();
  }

  if (player.reloadIndex !== player.active) {
    player.reloading = false;
  }

  // model animation
  const path = player.model;
  path.position.copy(player.pos);
  path.rotation.y = player.yaw;
  const move = clamp(horizSpeed / 8, 0, 1.3);
  const swing = Math.sin(player.walkPhase) * (player.onGround ? move : 0.2);
  player.legL.rotation.x = swing * 0.7;
  player.legR.rotation.x = -swing * 0.7;
  player.armL.rotation.x = -swing * 0.55;
  player.armL.rotation.z = 0.08;
  player.armR.rotation.x = -1.08 + Math.sin(player.walkPhase * 0.5) * 0.03;
  player.armR.rotation.z = 0.16;
  player.head.rotation.x = -player.pitch * 0.35;
  player.gunGroup.rotation.x = -player.pitch;
  player.gunGroup.position.z = 0.16 - player.recoilKick * 0.1;
  player.gunGroup.position.y = 1.28 - player.recoilKick * 0.025;
  const bob = player.onGround ? Math.sin(player.walkPhase) * 0.035 * move : 0;
  path.position.y = player.pos.y + bob;
}

function damagePlayer(amount, source = null, storm = false) {
  if (game.mode !== 'playing' || !player.alive) return;
  let damage = Math.max(1, Math.round(amount));
  if (player.shield > 0) {
    const absorbed = Math.min(player.shield, damage);
    player.shield -= absorbed;
    damage -= absorbed;
  }
  player.health = Math.max(0, player.health - damage);
  player.shake = Math.min(0.42, player.shake + (storm ? 0.025 : 0.13));
  if (!storm) {
    flashDamage();
    audio.hurt();
  } else {
    flashDamage('purple');
  }
  if (player.health <= 0) {
    player.health = 0;
    player.alive = false;
    endMatch(false);
  }
}

function updateCamera(dt) {
  if (game.mode === 'menu') return;
  const def = currentWeaponDef();
  const aiming = player.aiming && game.mode === 'playing';
  const dir = new THREE.Vector3(
    Math.sin(player.yaw) * Math.cos(player.pitch),
    Math.sin(player.pitch),
    Math.cos(player.yaw) * Math.cos(player.pitch)
  );
  const flat = new THREE.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw));
  const right = new THREE.Vector3().crossVectors(flat, UP).normalize();
  const followPoint = player.pos.clone().add(new THREE.Vector3(0, 1.68, 0));

  // Close over-the-shoulder boom. Aiming pulls the camera in tight.
  const dist = aiming ? (def.id === 'rifle' ? 2.15 : 2.7) : 3.5;
  const shoulder = aiming ? 0.92 : 1.05;
  const lift = aiming ? 0.18 : 0.22;

  const snapped = game.cameraSnap;
  if (snapped) {
    game.camFollow.copy(followPoint);
    game.camDist = dist;
    game.camShoulder = shoulder;
  } else {
    // Only the follow point is smoothed — the orbit itself is rebuilt from the
    // live yaw/pitch every frame, so mouse look never trails behind.
    const follow = player.onGround ? 24 : 12;
    game.camFollow.x = damp(game.camFollow.x, followPoint.x, follow, dt);
    game.camFollow.y = damp(game.camFollow.y, followPoint.y, follow, dt);
    game.camFollow.z = damp(game.camFollow.z, followPoint.z, follow, dt);
    game.camDist = damp(game.camDist, dist, 18, dt);
    game.camShoulder = damp(game.camShoulder, shoulder, 18, dt);
  }

  const pivot = game.camPivot.copy(game.camFollow).addScaledVector(flat, 0.5);

  const desired = pivot.clone()
    .addScaledVector(dir, -game.camDist)
    .addScaledVector(right, game.camShoulder)
    .add(new THREE.Vector3(0, lift, 0));

  // camera collision with terrain and world blockers
  const toCam = desired.clone().sub(game.camPivot);
  const camDist = toCam.length();
  toCam.normalize();
  cameraRay.set(game.camPivot, toCam);
  cameraRay.far = camDist + 0.4;
  const camHits = cameraRay.intersectObjects(bulletBlockers, false);
  let allowed = camDist;
  if (camHits.length > 0 && camHits[0].distance < camDist) {
    allowed = Math.max(1.55, camHits[0].distance - 0.3);
  }

  if (snapped) {
    game.camBoom = allowed;
  } else {
    // pull in fast so walls never clip, ease back out so it doesn't pop
    game.camBoom = damp(game.camBoom, allowed, allowed < game.camBoom ? 60 : 7, dt);
  }

  camera.position.copy(game.camPivot).addScaledVector(toCam, game.camBoom);
  const minY = terrainHeight(camera.position.x, camera.position.z) + 0.5;
  if (camera.position.y < minY) camera.position.y = minY;
  // Never sink below the player's shoulders when looking up, or the camera
  // ends up inside their own model.
  const headY = followPoint.y - 0.15;
  if (camera.position.y < headY) camera.position.y = headY;

  const lookTarget = game.camPivot.clone().addScaledVector(dir, 30);
  camera.lookAt(lookTarget);
  if (player.shake > 0.001) {
    const s = player.shake;
    camera.position.x += rand(-s, s) * 0.55;
    camera.position.y += rand(-s, s) * 0.55;
    camera.position.z += rand(-s, s) * 0.55;
  }
  const targetFov = aiming ? def.aimFov : 68;
  camera.fov = damp(camera.fov, targetFov, 12, dt);
  camera.updateProjectionMatrix();
  game.cameraSnap = false;
}

const cameraRay = new THREE.Raycaster();

/* ----------------------------- weapons / shooting ----------------------------- */
const shootRay = new THREE.Raycaster();
const losRay = new THREE.Raycaster();

function hasLineOfSight(from, to) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const dist = dir.length();
  if (dist < 0.1) return true;
  dir.multiplyScalar(1 / dist);
  losRay.set(from, dir);
  losRay.far = dist - 0.2;
  const hits = losRay.intersectObjects(bulletBlockers, false);
  return hits.length === 0;
}

function fireWeapon() {
  if (game.mode !== 'playing' || !player.alive || player.reloading) return;
  const def = currentWeaponDef();
  const state = currentWeaponState();
  if (player.fireTimer > 0) return;
  if (state.ammo <= 0) {
    if (state.reserve > 0) {
      startReload();
    } else {
      if (player.emptyToast <= 0) {
        showToast('OUT OF AMMO — SWAP WEAPONS', '#ff6f9f');
        player.emptyToast = 2;
      }
      audio.empty();
    }
    return;
  }

  state.ammo--;
  player.fireTimer = def.fireRate;
  player.recoilKick = 1;
  player.shake = Math.min(0.32, player.shake + def.recoil * 1.8);
  player.pitch = clamp(player.pitch + def.recoil, -1.18, 1.2);
  game.shotsFired++;

  const spreadMultiplier = (player.aiming ? 0.42 : 1) * (1 + player.moveAmount * 0.75) * (player.onGround ? 1 : 1.35);
  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  const camRight = new THREE.Vector3().crossVectors(camDir, UP).normalize();
  const camUp = new THREE.Vector3().crossVectors(camRight, camDir).normalize();
  const muzzlePos = new THREE.Vector3();
  player.muzzles[player.active].getWorldPosition(muzzlePos);
  const origin = camera.position.clone();

  const summaries = new Map();
  let hitAnything = false;

  for (let p = 0; p < def.pellets; p++) {
    const dir = camDir.clone();
    const spread = def.spread * spreadMultiplier;
    dir.addScaledVector(camRight, rand(-spread, spread));
    dir.addScaledVector(camUp, rand(-spread, spread));
    dir.normalize();

    shootRay.set(origin, dir);
    shootRay.far = def.range;
    const worldHits = shootRay.intersectObjects(bulletBlockers, false);
    const enemyHits = shootRay.intersectObjects(enemyHitMeshes, false);
    let eHit = null;
    for (const h of enemyHits) {
      if (!h.object.userData.enemy.dead) { eHit = h; break; }
    }
    const wHit = worldHits[0] || null;
    let hit = null;
    let hitEnemy = null;
    let enemyPart = 'body';
    if (eHit && (!wHit || eHit.distance < wHit.distance)) {
      hit = eHit;
      hitEnemy = eHit.object.userData.enemy;
      enemyPart = eHit.object.userData.part;
    } else if (wHit) {
      hit = wHit;
    }

    const endpoint = hit ? hit.point.clone() : origin.clone().addScaledVector(dir, def.range);
    spawnTracer(muzzlePos, endpoint, def.tracer, def.id === 'rifle' ? 0.032 : 0.016, def.id === 'rifle' ? 0.11 : 0.07);

    if (hitEnemy) {
      hitAnything = true;
      const dist = hit.distance;
      let amount = def.damage;
      if (def.falloff) amount *= clamp(1 - dist / 48, 0.32, 1);
      amount *= enemyPart === 'head' ? 2 : 1;
      const prev = summaries.get(hitEnemy);
      if (prev) {
        prev.amount += amount;
        prev.head = prev.head || enemyPart === 'head';
      } else {
        summaries.set(hitEnemy, {
          amount,
          head: enemyPart === 'head',
          point: hit.point.clone(),
        });
      }
      spawnBurst(endpoint, enemyPart === 'head' ? 0xffe36a : 0xff5f91, 3, 3.5, 0.075, 0.32);
    } else if (hit) {
      spawnBurst(endpoint, def.impact, 3, 3, 0.065, 0.28);
    }
  }

  spawnMuzzleFlash(muzzlePos, def.colorHex, def.id === 'shotgun' ? 1.35 : 0.95);
  audio.shot(def.id);

  if (hitAnything) {
    game.shotsHit++;
    let anyHead = false;
    let anyKill = false;
    for (const [enemy, summary] of summaries) {
      const killed = damageEnemy(enemy, summary.amount, summary.head);
      if (summary.head) anyHead = true;
      if (killed) anyKill = true;
      spawnDamageNumber(summary.point, summary.amount, killed ? 'kill' : (summary.head ? 'head' : ''));
    }
    showHitmarker(anyKill ? 'kill' : (anyHead ? 'head' : ''));
    audio.hit(anyHead);
    if (anyKill) audio.kill();
  }

  if (state.ammo === 0) {
    if (state.reserve > 0) startReload();
  }
  updateHUD();
}

function updateFiring() {
  if (game.mode !== 'playing' || !player.alive) return;
  if (input.fire) fireWeapon();
  if (player.reloading) {
    const state = currentWeaponState();
    if (state.ammo === 0 && state.reserve === 0) player.reloading = false;
  }
}

function damageEnemy(enemy, amount, headshot = false) {
  return enemy.takeDamage(amount, headshot);
}

/* ----------------------------- pickups / loot ----------------------------- */
const pickupColors = {
  health: { main: 0xff3f6f, glow: 0xff6f92, label: 'HEALTH +30', css: '#ff6f92' },
  shield: { main: 0x39efff, glow: 0x7cf8ff, label: 'SHIELD +35', css: '#7cf8ff' },
  ammo: { main: 0xffd447, glow: 0xffe47c, label: 'AMMO RESUPPLIED', css: '#ffe47c' },
};

function createPickup(kind, pos) {
  const group = new THREE.Group();
  const cfg = pickupColors[kind];
  group.position.copy(pos);
  group.position.y = terrainHeight(pos.x, pos.z) + 0.7;
  group.userData.baseY = group.position.y;

  const ringGeo = new THREE.RingGeometry(0.58, 0.78, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
    color: cfg.glow,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  ring.position.y = 0.05;
  group.add(ring);

  const mat = new THREE.MeshStandardMaterial({
    color: cfg.main,
    emissive: cfg.glow,
    emissiveIntensity: 0.55,
    roughness: 0.45,
    metalness: 0.2,
    flatShading: true,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x111a30, roughness: 0.6, flatShading: true });

  if (kind === 'health') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.5), mat);
    box.position.y = 0.3;
    group.add(box);
    const crossMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.4 });
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.52), crossMat);
    c1.position.y = 0.3;
    group.add(c1);
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.52), crossMat);
    c2.position.y = 0.3;
    group.add(c2);
  } else if (kind === 'shield') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 0.55, 8), mat);
    body.position.y = 0.3;
    group.add(body);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.16, 8), dark);
    neck.position.y = 0.66;
    group.add(neck);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 8), mat);
    cap.position.y = 0.78;
    group.add(cap);
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.46), mat);
    box.position.y = 0.28;
    group.add(box);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 0.5), dark);
    band.position.y = 0.31;
    group.add(band);
    for (const x of [-0.16, 0, 0.16]) {
      const bullet = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 6), dark);
      bullet.position.set(x, 0.51, 0);
      bullet.rotation.x = 0.2;
      group.add(bullet);
    }
  }

  const aura = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture,
    color: cfg.glow,
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  aura.position.y = 0.4;
  aura.scale.set(2.2, 2.2, 1);
  group.add(aura);

  group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(group);
  const pickup = { kind, group, ring, aura, life: 32, phase: rand(0, TAU), baseY: group.userData.baseY };
  pickups.push(pickup);
  return pickup;
}

function dropLoot(pos) {
  if (Math.random() > 0.88) return;
  const roll = Math.random();
  let kind = 'ammo';
  if (roll < 0.33) kind = 'health';
  else if (roll < 0.65) kind = 'shield';
  else kind = 'ammo';
  createPickup(kind, new THREE.Vector3(pos.x, 0, pos.z));
}

function collectPickup(p) {
  const cfg = pickupColors[p.kind];
  let picked = false;
  if (p.kind === 'health') {
    if (player.health < 100) {
      player.health = Math.min(100, player.health + 30);
      picked = true;
    }
  } else if (p.kind === 'shield') {
    if (player.shield < 100) {
      player.shield = Math.min(100, player.shield + 35);
      picked = true;
    }
  } else {
    const add = { smg: 45, shotgun: 8, rifle: 5 };
    for (let i = 1; i < WEAPON_DEFS.length; i++) {
      const def = WEAPON_DEFS[i];
      const state = player.weapons[i];
      if (state.reserve < def.reserveMax) {
        state.reserve = Math.min(def.reserveMax, state.reserve + add[def.id]);
        picked = true;
      }
    }
    if (!picked) {
      player.health = Math.min(100, player.health + 8);
      picked = true;
    }
  }
  if (picked) {
    showToast(cfg.label, cfg.css);
    audio.pickup();
    spawnBurst(p.group.position.clone().add(new THREE.Vector3(0, 0.4, 0)), cfg.glow, 12, 4, 0.09, 0.5);
  }
  scene.remove(p.group);
  const idx = pickups.indexOf(p);
  if (idx >= 0) pickups.splice(idx, 1);
}

function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.life -= dt;
    p.phase += dt * 2.2;
    p.group.rotation.y += dt * 1.7;
    p.group.position.y = p.baseY + Math.sin(p.phase) * 0.14;
    p.ring.rotation.z += dt * 1.2;
    if (p.life < 4) p.group.scale.setScalar(clamp(p.life / 4, 0.2, 1));
    const dx = player.pos.x - p.group.position.x;
    const dz = player.pos.z - p.group.position.z;
    const dy = (player.pos.y + 0.8) - p.group.position.y;
    if (dx * dx + dz * dz < 2.4 && Math.abs(dy) < 2.2) {
      collectPickup(p);
      continue;
    }
    if (p.life <= 0) {
      scene.remove(p.group);
      pickups.splice(i, 1);
    }
  }
}

function clearPickups() {
  for (const p of pickups) scene.remove(p.group);
  pickups.length = 0;
}

/* ----------------------------- enemies ----------------------------- */
const ENEMY_TYPES = {
  grunt: {
    label: 'GRUNT', color: 0xff7a3d, accent: 0xffe066, hp: 72, speed: 5.0, scale: 1,
    preferred: 12, damage: 6, interval: 1.15, accuracy: 0.38, range: 42, tracer: 0xff8b4d,
  },
  runner: {
    label: 'RUNNER', color: 0xff3fbf, accent: 0x7cf8ff, hp: 56, speed: 7.3, scale: 0.92,
    preferred: 9, damage: 3, interval: 0.28, accuracy: 0.25, range: 30, tracer: 0xff5bd0,
  },
  brute: {
    label: 'BRUTE', color: 0x925dff, accent: 0xcbff3c, hp: 170, speed: 4.0, scale: 1.28,
    preferred: 8, damage: 11, interval: 1.9, accuracy: 0.44, range: 23, tracer: 0xb879ff,
  },
  sniper: {
    label: 'SCOUT', color: 0x2ee6ff, accent: 0xcbff3c, hp: 78, speed: 4.7, scale: 1.02,
    preferred: 26, damage: 14, interval: 2.5, accuracy: 0.55, range: 65, tracer: 0x5ff5ff,
  },
};

const enemyNames = [
  'NeonNinja', 'PixelPunk', 'GlitchGoblin', 'LavaLlama', 'BubbleBoi', 'FizzWizard',
  'CandyRaider', 'TurboToad', 'VaporVixen', 'MangoMarauder', 'StaticSly', 'ChromaKid',
  'JellyJammer', 'RiffRascal', 'PlasmaPanda', 'SlushySlayer', 'EchoBandit', 'ZigZagZoom',
];
const enemyNamesUsed = new Set();

function makeEnemyName() {
  for (let i = 0; i < 20; i++) {
    const name = pick(enemyNames);
    if (!enemyNamesUsed.has(name)) {
      enemyNamesUsed.add(name);
      return name;
    }
  }
  return `${pick(enemyNames)}X${randInt(1, 99)}`;
}

class Enemy {
  constructor(typeKey, pos, wave) {
    this.typeKey = typeKey;
    this.type = ENEMY_TYPES[typeKey];
    this.wave = wave;
    this.hpMax = Math.round(this.type.hp * (1 + Math.max(0, wave - 1) * 0.09));
    this.hp = this.hpMax;
    this.damage = this.type.damage * (1 + Math.max(0, wave - 1) * 0.06);
    this.pos = pos.clone();
    this.pos.y = terrainHeight(pos.x, pos.z);
    this.dead = false;
    this.deathTimer = 0;
    this.removeTimer = 0;
    this.spawnTimer = 0.5;
    this.baseScale = this.type.scale;
    this.name = makeEnemyName();
    this.fireTimer = rand(1.4, 2.6);
    this.losTimer = rand(0, 0.25);
    this.hasLos = false;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeTimer = rand(0.8, 2.4);
    this.walkPhase = rand(0, TAU);
    this.flash = 0;
    this.spawnAnim = 0.5;
    this.group = new THREE.Group();
    this.group.position.copy(this.pos);
    this.group.rotation.y = rand(0, TAU);
    this.hitMeshes = [];
    this._build();
    scene.add(this.group);
    this.bar = this._buildHealthBar();
    scene.add(this.bar.group);
    for (const mesh of this.hitMeshes) {
      mesh.userData.enemy = this;
      enemyHitMeshes.push(mesh);
    }
    this.group.scale.setScalar(this.baseScale * 0.01);
    this.bar.group.visible = false;
    spawnBeam(this.pos, this.type.color, 17, 0.55, 0.7);
    spawnRing(this.pos, this.type.color, 1.6, 0.6);
    spawnBurst(this.pos.clone().add(new THREE.Vector3(0, 0.3, 0)), this.type.color, 12, 3.4, 0.08, 0.55);
  }

  _build() {
    const mat = new THREE.MeshStandardMaterial({
      color: this.type.color,
      roughness: 0.72,
      metalness: 0.08,
      flatShading: true,
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x141b30, roughness: 0.68, metalness: 0.16, flatShading: true });
    const visor = new THREE.MeshStandardMaterial({
      color: 0x101a30,
      emissive: this.type.accent,
      emissiveIntensity: 2.0,
      roughness: 0.4,
      flatShading: true,
    });
    this.mat = mat;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.0, 0.48), mat);
    torso.position.y = 1.33;
    torso.castShadow = true;
    torso.userData.part = 'body';
    this.group.add(torso);
    this.hitMeshes.push(torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.34, 0.52), dark);
    chest.position.set(0, 1.42, 0.02);
    this.group.add(chest);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.54), visor);
    stripe.position.set(0, 1.38, 0.01);
    this.group.add(stripe);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), mat);
    head.position.y = 2.02;
    head.castShadow = true;
    head.userData.part = 'head';
    this.group.add(head);
    this.hitMeshes.push(head);
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.06), visor);
    face.position.set(0, 2.06, 0.21);
    this.group.add(face);
    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.44), dark);
    helmet.position.set(0, 2.25, 0);
    this.group.add(helmet);

    const hips = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.28, 0.42), dark);
    hips.position.y = 0.83;
    this.group.add(hips);

    this.legL = new THREE.Group();
    this.legL.position.set(-0.2, 0.78, 0);
    const legMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.68, 0.26), dark);
    legMeshL.position.y = -0.34;
    legMeshL.castShadow = true;
    this.legL.add(legMeshL);
    this.group.add(this.legL);

    this.legR = new THREE.Group();
    this.legR.position.set(0.2, 0.78, 0);
    const legMeshR = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.68, 0.26), dark);
    legMeshR.position.y = -0.34;
    legMeshR.castShadow = true;
    this.legR.add(legMeshR);
    this.group.add(this.legR);

    this.armL = new THREE.Group();
    this.armL.position.set(-0.51, 1.62, 0);
    const armMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.2), mat);
    armMeshL.position.y = -0.28;
    armMeshL.castShadow = true;
    this.armL.add(armMeshL);
    this.armL.rotation.x = -0.2;
    this.group.add(this.armL);

    this.armR = new THREE.Group();
    this.armR.position.set(0.51, 1.62, 0);
    const armMeshR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.2), mat);
    armMeshR.position.y = -0.28;
    armMeshR.castShadow = true;
    this.armR.add(armMeshR);
    this.armR.rotation.x = -1.1;
    this.group.add(this.armR);

    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 0.24), dark);
    backpack.position.set(0, 1.4, -0.33);
    this.group.add(backpack);

    // weapon
    const gun = new THREE.Group();
    const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, 0.72), dark);
    gunBody.position.z = 0.25;
    gun.add(gunBody);
    const gunGlow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.3), visor);
    gunGlow.position.set(0, 0.1, 0.22);
    gun.add(gunGlow);
    gun.position.set(0.5, 1.35, 0.48);
    this.group.add(gun);
    this.gun = gun;
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0.5, 1.37, 1.0);
    this.group.add(this.muzzle);

    this.group.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }

  _buildHealthBar() {
    const group = new THREE.Group();
    const bg = new THREE.Sprite(new THREE.SpriteMaterial({
      color: 0x080b19,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }));
    bg.scale.set(1.42, 0.2, 1);
    group.add(bg);
    const fill = new THREE.Sprite(new THREE.SpriteMaterial({
      color: 0x72ff8a,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }));
    fill.scale.set(1.3, 0.12, 1);
    fill.position.z = 0.01;
    group.add(fill);
    group.position.set(this.pos.x, this.pos.y + 2.85 * this.baseScale, this.pos.z);
    return { group, bg, fill };
  }

  update(dt) {
    if (this.dead) {
      this.deathTimer += dt;
      this.group.rotation.z = damp(this.group.rotation.z, this.deathSide * 1.45, 6, dt);
      this.group.rotation.x = damp(this.group.rotation.x, 0.18, 3, dt);
      if (this.deathTimer > 1.2) {
        this.group.position.y = this.pos.y - (this.deathTimer - 1.2) * 1.15;
      }
      if (this.deathTimer > 2.8) this._dispose();
      return;
    }
    if (game.mode !== 'playing' || !player.alive) return;

    // spawn-in animation
    if (this.spawnAnim > 0) {
      this.spawnAnim -= dt;
      const p = 1 - clamp(this.spawnAnim / 0.5, 0, 1);
      const s = smoothstep(0, 1, p);
      this.group.scale.setScalar(this.baseScale * (0.05 + 0.95 * s));
      if (this.spawnAnim <= 0) {
        this.group.scale.setScalar(this.baseScale);
        this.bar.group.visible = true;
      }
    }

    if (this.flash > 0) {
      this.flash -= dt;
      this.mat.emissive.setRGB(1, 1, 1);
      this.mat.emissiveIntensity = clamp(this.flash * 8, 0, 1.1);
    } else {
      this.mat.emissiveIntensity = 0;
      this.mat.emissive.setRGB(0, 0, 0);
    }

    const toPlayer = new THREE.Vector3(player.pos.x - this.pos.x, 0, player.pos.z - this.pos.z);
    const dist = toPlayer.length();
    const dir = dist > 0.001 ? toPlayer.clone().multiplyScalar(1 / dist) : new THREE.Vector3();
    this.group.rotation.y = Math.atan2(dir.x, dir.z);

    // movement intent
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = rand(1.0, 2.6);
    }
    const move = new THREE.Vector3();
    const preferred = this.type.preferred;
    if (dist > preferred + 2.2) {
      move.addScaledVector(dir, 1);
    } else if (dist < Math.max(4, preferred - 3)) {
      move.addScaledVector(dir, -0.9);
    } else {
      move.x += -dir.z * this.strafeDir * 0.85;
      move.z += dir.x * this.strafeDir * 0.85;
    }

    // stay inside the eye
    const centerDist = Math.hypot(this.pos.x, this.pos.z);
    if (centerDist > game.stormRadius - 4) {
      move.x += -this.pos.x / (centerDist || 1) * 1.8;
      move.z += -this.pos.z / (centerDist || 1) * 1.8;
    }

    // avoid cover
    for (const c of movementColliders) {
      const dx = this.pos.x - c.x;
      const dz = this.pos.z - c.z;
      const d = Math.hypot(dx, dz);
      const avoid = c.r + 2.2;
      if (d < avoid && d > 0.001) {
        const force = (1 - d / avoid) * 2.4;
        move.x += (dx / d) * force;
        move.z += (dz / d) * force;
      }
    }
    // avoid other enemies
    for (const other of enemies) {
      if (other === this || other.dead) continue;
      const dx = this.pos.x - other.pos.x;
      const dz = this.pos.z - other.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.9 && d > 0.001) {
        move.x += (dx / d) * (1 - d / 1.9) * 1.8;
        move.z += (dz / d) * (1 - d / 1.9) * 1.8;
      }
    }
    if (move.lengthSq() > 0.001) {
      move.normalize();
      const oldX = this.pos.x;
      const oldZ = this.pos.z;
      this.pos.x += move.x * this.type.speed * dt;
      this.pos.z += move.z * this.type.speed * dt;
      resolveCircleCollisions(this.pos, 0.42 * this.baseScale);
      if (terrainHeight(this.pos.x, this.pos.z) < -0.8) {
        this.pos.x = oldX;
        this.pos.z = oldZ;
      }
      this.pos.y = terrainHeight(this.pos.x, this.pos.z);
      this.walkPhase += dt * (5 + this.type.speed);
    }
    this.group.position.copy(this.pos);
    const swing = Math.sin(this.walkPhase) * 0.55;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    this.armL.rotation.x = -swing * 0.4 - 0.1;

    // shooting
    this.fireTimer -= dt;
    this.losTimer -= dt;
    if (this.losTimer <= 0) {
      const eye = this.pos.clone().add(new THREE.Vector3(0, 1.95 * this.baseScale, 0));
      const chest = player.pos.clone().add(new THREE.Vector3(0, 1.15, 0));
      this.hasLos = hasLineOfSight(eye, chest);
      this.losTimer = rand(0.22, 0.4);
    }
    if (this.spawnAnim <= 0 && this.hasLos && dist < this.type.range && this.fireTimer <= 0) {
      this._shoot();
      this.fireTimer = this.type.interval * rand(0.86, 1.25);
    }
    if (!this.hasLos) this.fireTimer = Math.min(this.fireTimer, 1.1);

    // health bar
    const ratio = clamp(this.hp / this.hpMax, 0, 1);
    this.bar.group.position.set(this.pos.x, this.pos.y + 2.82 * this.baseScale, this.pos.z);
    this.bar.fill.scale.x = Math.max(0.001, 1.3 * ratio);
    this.bar.fill.position.x = -1.3 * (1 - ratio) / 2;
    this.bar.fill.material.color.setHex(ratio > 0.55 ? 0x72ff8a : ratio > 0.25 ? 0xffd447 : 0xff4f6f);
  }

  _shoot() {
    if (game.mode !== 'playing' || !player.alive) return;
    const muzzle = new THREE.Vector3();
    this.muzzle.getWorldPosition(muzzle);
    const chest = player.pos.clone().add(new THREE.Vector3(0, 1.2, 0));
    const dist = muzzle.distanceTo(chest);
    const chance = clamp(
      this.type.accuracy * (1.16 - dist / (this.type.range * 1.55)) * (1 - player.moveAmount * 0.25),
      0.06,
      0.92
    );
    const hit = Math.random() < chance;
    let endpoint = chest.clone();
    if (hit) {
      endpoint.add(new THREE.Vector3(rand(-0.22, 0.22), rand(-0.12, 0.22), rand(-0.22, 0.22)));
    } else {
      const side = new THREE.Vector3(rand(-1.6, 1.6), rand(-0.4, 2.1), rand(-1.6, 1.6));
      const away = chest.clone().sub(muzzle).normalize();
      endpoint = chest.clone().add(side).addScaledVector(away, rand(0.5, 3));
    }
    spawnTracer(muzzle, endpoint, this.type.tracer, 0.016, 0.08);
    spawnMuzzleFlash(muzzle, this.type.tracer, 0.7);
    const soundMap = { grunt: 'pistol', runner: 'smg', brute: 'shotgun', sniper: 'rifle' };
    audio.enemyShot(soundMap[this.typeKey] || 'pistol');
    if (hit) {
      spawnBurst(endpoint, 0xff5f91, 4, 3, 0.08, 0.35);
      damagePlayer(this.damage, this);
    }
  }

  takeDamage(amount, headshot = false) {
    if (this.dead) return false;
    this.hp -= amount;
    this.flash = 0.14;
    if (!headshot) this.flash = 0.1;
    if (this.hp <= 0) {
      this.die(headshot);
      return true;
    }
    this.fireTimer = Math.min(this.fireTimer, 0.9);
    return false;
  }

  die(headshot) {
    if (this.dead) return;
    this.dead = true;
    this.hp = 0;
    this.deathTimer = 0;
    this.deathSide = Math.random() < 0.5 ? -1 : 1;
    this.bar.group.visible = false;
    this.group.scale.setScalar(this.baseScale);
    for (const m of this.hitMeshes) {
      const i = enemyHitMeshes.indexOf(m);
      if (i >= 0) enemyHitMeshes.splice(i, 1);
    }
    this.hitMeshes.length = 0;
    game.kills++;
    addKillFeed(this.name, headshot);
    dropLoot(this.pos);
    spawnBurst(this.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), this.type.color, 24, 5.5, 0.12, 0.8);
    spawnRing(this.pos, this.type.color, 1.4, 0.55);
    updateHUD();
  }

  _dispose() {
    scene.remove(this.group);
    scene.remove(this.bar.group);
    this.bar.bg.material.dispose();
    this.bar.fill.material.dispose();
    this.group.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        if (o.material && o.material !== this.mat) o.material.dispose();
      }
    });
    if (this.mat) this.mat.dispose();
    enemyNamesUsed.delete(this.name);
    const i = enemies.indexOf(this);
    if (i >= 0) enemies.splice(i, 1);
  }
}

const enemies = [];

/* ----------------------------- HUD ----------------------------- */
const weaponSlotEls = [];
function buildWeaponSlots() {
  ui.weaponSlots.innerHTML = '';
  WEAPON_DEFS.forEach((def, i) => {
    const slot = document.createElement('div');
    slot.className = 'weapon-slot';
    slot.innerHTML = `
      <span class="slot-key">${i + 1}</span>
      <span class="slot-name">${def.short}</span>
      <span class="slot-ammo">0</span>
      <span class="slot-bar"><i></i></span>
    `;
    ui.weaponSlots.appendChild(slot);
    weaponSlotEls.push({
      root: slot,
      ammo: slot.querySelector('.slot-ammo'),
      bar: slot.querySelector('.slot-bar i'),
    });
  });
}
buildWeaponSlots();

function updateHUD() {
  if (!ui.hud || game.mode === 'menu') return;
  const def = currentWeaponDef();
  const state = currentWeaponState();
  ui.waveNum.textContent = Math.max(1, game.wave);
  ui.waveMax.textContent = game.maxWaves;
  ui.killNum.textContent = game.kills;
  const remaining = game.spawnQueue.length + enemies.filter((e) => !e.dead).length;
  ui.hostileCount.textContent = remaining;

  ui.healthFill.style.width = `${clamp(player.health, 0, 100)}%`;
  ui.shieldFill.style.width = `${clamp(player.shield, 0, 100)}%`;
  ui.healthValue.textContent = Math.round(player.health);
  ui.shieldValue.textContent = Math.round(player.shield);
  document.querySelector('.health-vital')?.classList.toggle('low', player.health < 35);
  ui.lowHealth.classList.toggle('active', player.health < 32 && game.mode === 'playing');

  ui.weaponName.textContent = def.name;
  ui.ammoMag.textContent = state.ammo;
  ui.ammoReserve.textContent = state.reserve === Infinity ? '∞' : state.reserve;
  if (player.reloading) {
    ui.reloadStatus.textContent = `RELOADING ${Math.max(0, player.reloadTimer).toFixed(1)}s`;
  } else if (state.ammo === 0 && state.reserve === 0) {
    ui.reloadStatus.textContent = 'EMPTY — SWAP WEAPON';
  } else {
    ui.reloadStatus.innerHTML = '&nbsp;';
  }

  for (let i = 0; i < weaponSlotEls.length; i++) {
    const ws = player.weapons[i];
    const wd = WEAPON_DEFS[i];
    const el = weaponSlotEls[i];
    el.root.classList.toggle('active', i === player.active);
    el.root.classList.toggle('empty', ws.ammo === 0 && ws.reserve === 0);
    el.ammo.textContent = ws.reserve === Infinity ? `${ws.ammo}/∞` : `${ws.ammo}/${ws.reserve}`;
    el.bar.style.width = `${clamp((ws.ammo / wd.mag) * 100, 0, 100)}%`;
  }

  ui.reticle.classList.toggle('aim', player.aiming);
  const gap = clamp(8 + player.moveAmount * 7 + (player.onGround ? 0 : 3) - (player.aiming ? 4 : 0), 4, 18);
  ui.reticle.style.setProperty('--gap', `${gap}px`);

  const stormPct = clamp(game.stormRadius / 84, 0, 1) * 100;
  ui.stormFill.style.width = `${stormPct}%`;
  ui.stormRadius.textContent = `${Math.round(game.stormRadius)}m`;
  const closing = Math.abs(game.stormRadius - game.stormTarget) > 0.25;
  ui.stormStatus.textContent = game.outsideStorm ? 'STORM DAMAGE' : (closing ? 'STORM CLOSING' : 'STORM EYE');
  ui.stormHint.textContent = game.outsideStorm ? 'GET TO THE EYE' : (closing ? 'SEEK THE EYE' : 'STORM HOLDING');
  ui.stormWarning.classList.toggle('on', game.outsideStorm);

  ui.stormOverlay.style.opacity = game.outsideStorm ? '1' : '0';
}

function drawMinimap() {
  const ctx = mapCtx;
  const cx = mapCenter;
  const cy = mapCenter;
  ctx.clearRect(0, 0, mapSize, mapSize);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 174, 0, TAU);
  ctx.clip();
  ctx.drawImage(mapBase, 0, 0);

  // storm area
  const stormPx = clamp(game.stormRadius * mapScale, 0, 174);
  ctx.beginPath();
  ctx.arc(cx, cy, 174, 0, TAU);
  ctx.arc(cx, cy, stormPx, 0, TAU, true);
  ctx.fillStyle = 'rgba(135, 50, 255, 0.34)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(222, 133, 255, 0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, stormPx, 0, TAU);
  ctx.stroke();

  // pickups
  for (const p of pickups) {
    const px = cx + p.group.position.x * mapScale;
    const py = cy + p.group.position.z * mapScale;
    ctx.fillStyle = pickupColors[p.kind].css;
    ctx.fillRect(px - 2, py - 2, 4, 4);
  }

  // enemies
  for (const e of enemies) {
    if (e.dead) continue;
    const px = cx + e.pos.x * mapScale;
    const py = cy + e.pos.z * mapScale;
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, TAU);
    ctx.fillStyle = '#ff5b75';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, TAU);
    ctx.fillStyle = 'rgba(255, 70, 100, 0.16)';
    ctx.fill();
  }

  // player arrow
  const px = cx + player.pos.x * mapScale;
  const py = cy + player.pos.z * mapScale;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(Math.PI - player.yaw);
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.5, 6);
  ctx.lineTo(0, 3.2);
  ctx.lineTo(-5.5, 6);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#cbff3c';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  // heading tick
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, 20);
  ctx.restore();
}

/* ----------------------------- waves + storm ----------------------------- */
const STORM_TARGETS = [84, 68, 57, 46, 36, 27];

function pickEnemyType(wave) {
  const pool = [{ key: 'grunt', weight: 5 }];
  if (wave >= 2) pool.push({ key: 'runner', weight: 3 });
  if (wave >= 3) pool.push({ key: 'brute', weight: 2 });
  if (wave >= 4) pool.push({ key: 'sniper', weight: 2 });
  if (wave >= 5) {
    pool[0].weight = 3;
    pool[1].weight = 3;
    pool[2].weight = 3;
    pool[3].weight = 3;
  }
  const total = pool.reduce((a, b) => a + b.weight, 0);
  let roll = Math.random() * total;
  for (const item of pool) {
    roll -= item.weight;
    if (roll <= 0) return item.key;
  }
  return 'grunt';
}

function findEnemySpawn() {
  const maxR = Math.max(15, Math.min(56, game.stormRadius - 7));
  for (let attempt = 0; attempt < 50; attempt++) {
    const a = rand(0, TAU);
    const r = rand(16, maxR);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (terrainHeight(x, z) < 0.3) continue;
    if (Math.hypot(x - player.pos.x, z - player.pos.z) < 12) continue;
    if (!positionIsClear(x, z, 1.2)) continue;
    return new THREE.Vector3(x, 0, z);
  }
  return new THREE.Vector3(rand(-12, 12), 0, rand(-12, 12));
}

function spawnEnemyFromQueue() {
  if (game.spawnQueue.length === 0) return;
  const key = game.spawnQueue.shift();
  const pos = findEnemySpawn();
  const enemy = new Enemy(key, pos, game.wave);
  enemies.push(enemy);
  game.spawnTimer = rand(0.48, 0.9);
  updateHUD();
}

function startWave(wave) {
  game.wave = wave;
  game.phase = 'combat';
  game.intermission = 0;
  game.spawnTimer = 0;
  game.stormTarget = STORM_TARGETS[Math.min(wave, STORM_TARGETS.length - 1)];
  const count = 2 + wave * 2;
  game.spawnQueue = [];
  for (let i = 0; i < count; i++) game.spawnQueue.push(pickEnemyType(wave));
  announce('INCOMING', `WAVE ${wave}`, `${count} HOSTILES // STORM EYE ${game.stormTarget}m`);
  audio.waveHorn();
  updateHUD();
}

function completeWave() {
  if (game.phase === 'intermission' || game.phase === 'intro') return;
  if (game.wave >= game.maxWaves) {
    endMatch(true);
    return;
  }
  game.phase = 'intermission';
  game.intermission = 6.8;
  player.health = Math.min(100, player.health + 25);
  player.shield = Math.min(100, player.shield + 20);
  announce('WAVE CLEARED', 'NICE WORK', `+25 HEALTH // +20 SHIELD // NEXT WAVE IN 6`);
  audio.waveClear();
  updateHUD();
}

function updateWaveManager(dt) {
  if (game.phase === 'intro' || game.phase === 'intermission') {
    game.intermission -= dt;
    if (game.intermission <= 0) {
      startWave(game.wave + 1);
    }
    return;
  }
  if (game.phase !== 'combat') return;
  const active = enemies.filter((e) => !e.dead).length;
  if (game.spawnQueue.length > 0) {
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0 && active < 9) {
      spawnEnemyFromQueue();
    }
  } else if (active === 0) {
    completeWave();
  }
}

function updateStorm(dt) {
  const diff = game.stormTarget - game.stormRadius;
  if (Math.abs(diff) > 0.05) {
    const rate = 1.2 + game.wave * 0.18;
    game.stormRadius += clamp(diff, -rate * dt, rate * dt);
  } else {
    game.stormRadius = game.stormTarget;
  }
  stormWall.scale.set(game.stormRadius, 1, game.stormRadius);
  stormRing.scale.set(game.stormRadius, 1, game.stormRadius);
  stormMat.uniforms.uTime.value += dt;
  stormRing.material.opacity = 0.55 + Math.sin(game.time * 2.2) * 0.14;

  const centerDist = Math.hypot(player.pos.x, player.pos.z);
  game.outsideStorm = centerDist > game.stormRadius - 0.6;
  if (game.outsideStorm) {
    player.stormTick += dt;
    if (player.stormTick > 0.55) {
      player.stormTick = 0;
      damagePlayer(2.4 + game.wave * 0.8, null, true);
    }
  } else {
    player.stormTick = 0;
  }
}

/* ----------------------------- game flow ----------------------------- */
function clearDynamic() {
  for (const e of enemies) {
    scene.remove(e.group);
    scene.remove(e.bar.group);
    e.bar.bg.material.dispose();
    e.bar.fill.material.dispose();
  }
  enemies.length = 0;
  enemyHitMeshes = [];
  enemyNamesUsed.clear();
  clearPickups();
  clearEffects();
  ui.killfeed.innerHTML = '';
  ui.damageLayer.innerHTML = '';
  ui.banner.classList.remove('show');
  ui.pickupToast.classList.remove('show');
}

function startGame() {
  audio.init();
  clearDynamic();
  resetPlayerForRun();
  game.mode = 'playing';
  game.elapsed = 0;
  game.wave = 0;
  game.phase = 'intro';
  game.intermission = 2.2;
  game.spawnQueue = [];
  game.spawnTimer = 0;
  game.kills = 0;
  game.shotsFired = 0;
  game.shotsHit = 0;
  game.stormRadius = 84;
  game.stormTarget = 84;
  game.stormTick = 0;
  game.outsideStorm = false;
  game.cameraSnap = true;
  game.musicTimer = 0;
  game.musicStep = 0;
  stormWall.visible = true;
  stormRing.visible = true;
  stormWall.scale.set(84, 1, 84);
  stormRing.scale.set(84, 1, 84);
  ui.menu.classList.add('hidden');
  ui.pause.classList.add('hidden');
  ui.end.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  ui.damageFlash.style.opacity = '0';
  ui.stormOverlay.style.opacity = '0';
  ui.stormWarning.classList.remove('on');
  ui.lowHealth.classList.remove('active');
  input.keys.clear();
  input.fire = false;
  input.aim = false;
  input.jumpQueued = false;
  announce('DEPLOYING', 'COLOR ROYALE', 'SURVIVE 5 WAVES // ARMED NPCS INBOUND');
  updateHUD();
  requestPointerLock();
}

function endMatch(victory) {
  if (game.mode !== 'playing') return;
  game.mode = victory ? 'victory' : 'over';
  input.fire = false;
  input.aim = false;
  input.keys.clear();
  player.alive = victory ? player.alive : false;
  if (document.pointerLockElement) document.exitPointerLock();
  const accuracy = game.shotsFired > 0 ? (game.shotsHit / game.shotsFired) * 100 : 0;
  const waves = victory ? game.maxWaves : Math.max(1, game.wave);
  const score = game.kills * 120 + waves * 500 + Math.round(accuracy * 2.5);
  if (score > game.best) {
    game.best = score;
    try { localStorage.setItem('colorRoyaleBest', String(score)); } catch (e) { /* ignore */ }
  }
  ui.statWave.textContent = victory ? `${game.maxWaves}/${game.maxWaves}` : `${Math.max(1, game.wave)}/${game.maxWaves}`;
  ui.statKills.textContent = game.kills;
  ui.statAcc.textContent = `${Math.round(accuracy)}%`;
  ui.statTime.textContent = formatTime(game.elapsed);
  ui.statScore.textContent = score;
  ui.bestScore.textContent = `BEST // ${game.best}`;
  ui.endKicker.textContent = victory ? 'COLOR ROYALE CHAMPION' : 'MATCH OVER';
  ui.endTitle.textContent = victory ? 'VICTORY ROYALE' : 'ELIMINATED';
  ui.endSub.textContent = victory ? 'You outlived the island and the storm.' : 'The storm got the last word. Queue up and drop again.';
  ui.end.classList.remove('hidden');
  ui.end.querySelector('.end-modal').classList.toggle('victory', victory);
  ui.hud.classList.add('hidden');
  ui.stormWarning.classList.remove('on');
  ui.stormOverlay.style.opacity = '0';
  ui.lowHealth.classList.remove('active');
  if (victory) {
    spawnVictoryConfetti();
    audio.victory();
  } else {
    ui.confetti.innerHTML = '';
    audio.defeat();
  }
}

function spawnVictoryConfetti() {
  ui.confetti.innerHTML = '';
  const colors = ['#cbff3c', '#ff3fbf', '#39efff', '#ffd447', '#925dff', '#ffffff'];
  for (let i = 0; i < 54; i++) {
    const piece = document.createElement('i');
    piece.style.left = `${rand(0, 100)}%`;
    piece.style.background = pick(colors);
    piece.style.animationDuration = `${rand(2.6, 5.5)}s`;
    piece.style.animationDelay = `${rand(0, 2.5)}s`;
    piece.style.width = `${rand(5, 11)}px`;
    piece.style.height = `${rand(8, 16)}px`;
    piece.style.transform = `rotate(${rand(0, 360)}deg)`;
    ui.confetti.appendChild(piece);
  }
}

function pauseGame() {
  if (game.mode !== 'playing') return;
  game.mode = 'paused';
  input.fire = false;
  input.aim = false;
  input.keys.clear();
  ui.pause.classList.remove('hidden');
  if (document.pointerLockElement) document.exitPointerLock();
}

function resumeGame() {
  if (game.mode !== 'paused') return;
  game.mode = 'playing';
  ui.pause.classList.add('hidden');
  game.cameraSnap = false;
  audio.init();
  requestPointerLock();
}

function showMenu() {
  if (document.pointerLockElement) document.exitPointerLock();
  game.mode = 'menu';
  clearDynamic();
  resetPlayerForRun(true);
  game.stormRadius = 84;
  game.stormTarget = 84;
  game.outsideStorm = false;
  stormWall.visible = false;
  stormRing.visible = false;
  ui.hud.classList.add('hidden');
  ui.pause.classList.add('hidden');
  ui.end.classList.add('hidden');
  ui.menu.classList.remove('hidden');
  ui.stormOverlay.style.opacity = '0';
  ui.stormWarning.classList.remove('on');
  ui.damageFlash.style.opacity = '0';
  ui.lowHealth.classList.remove('active');
  ui.confetti.innerHTML = '';
  game.cameraSnap = true;
  game.menuAngle = 1.1;
}

function requestPointerLock() {
  try {
    const req = canvas.requestPointerLock?.();
    if (req && req.catch) req.catch(notePointerLockFailure);
  } catch (e) {
    notePointerLockFailure();
  }
}

function updateEnemies(dt) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (!e) continue;
    e.update(dt);
    if (game.mode !== 'playing') break;
  }
}

/* ----------------------------- input ----------------------------- */
const input = {
  keys: new Set(),
  fire: false,
  aim: false,
  jumpQueued: false,
  pointerLocked: false,
  lookDrag: false,
};

let pointerLockWarned = false;
function notePointerLockFailure() {
  if (pointerLockWarned) return;
  pointerLockWarned = true;
  showToast('MOUSE LOCK BLOCKED — RIGHT-DRAG OR ARROW KEYS TO LOOK', '#ffd447');
}

let muteToastTimer = 0;
function toggleMute() {
  audio.init();
  audio.setMuted(!audio.muted);
  ui.muteToast.textContent = audio.muted ? 'AUDIO MUTED' : 'AUDIO ON';
  ui.muteToast.classList.add('show');
  window.clearTimeout(muteToastTimer);
  muteToastTimer = window.setTimeout(() => ui.muteToast.classList.remove('show'), 1400);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !e.repeat) {
    toggleMute();
    e.preventDefault();
    return;
  }
  if (game.mode === 'menu' && e.code === 'Enter') {
    startGame();
    return;
  }
  if (game.mode === 'paused' && e.code === 'Enter') {
    resumeGame();
    return;
  }
  if (game.mode !== 'playing') return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) {
    e.preventDefault();
  }
  if (e.code === 'Space') {
    input.jumpQueued = true;
  }
  if (e.code === 'KeyR' && !e.repeat) startReload();
  if (e.code.startsWith('Digit')) {
    const n = Number(e.code.slice(5));
    if (n >= 1 && n <= WEAPON_DEFS.length) setWeapon(n - 1);
  }
  if (e.code === 'Escape' && !input.pointerLocked) {
    pauseGame();
  }
  input.keys.add(e.code);
});

window.addEventListener('keyup', (e) => {
  input.keys.delete(e.code);
});

window.addEventListener('mousedown', (e) => {
  if (game.mode !== 'playing') return;
  if (!input.pointerLocked) requestPointerLock();
  if (e.button === 0) input.fire = true;
  if (e.button === 2) {
    input.aim = true;
    input.lookDrag = true;
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) input.fire = false;
  if (e.button === 2) {
    input.aim = false;
    input.lookDrag = false;
  }
});

window.addEventListener('mousemove', (e) => {
  if (game.mode !== 'playing') return;
  if (!input.pointerLocked && !input.lookDrag) return;
  // Guard against pointer-lock spikes without throttling fast flicks.
  const mx = clamp(e.movementX, -360, 360);
  const my = clamp(e.movementY, -360, 360);
  player.yaw -= mx * 0.00225;
  player.pitch = clamp(player.pitch - my * 0.00225, -1.14, 1.16);
});

window.addEventListener('wheel', (e) => {
  if (game.mode !== 'playing') return;
  const next = (player.active + (e.deltaY > 0 ? 1 : -1) + WEAPON_DEFS.length) % WEAPON_DEFS.length;
  setWeapon(next);
}, { passive: true });

window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('blur', () => {
  input.keys.clear();
  input.fire = false;
  input.aim = false;
  if (game.mode === 'playing') pauseGame();
});

document.addEventListener('pointerlockchange', () => {
  input.pointerLocked = document.pointerLockElement === canvas;
  if (input.pointerLocked) input.lookDrag = false;
  if (!input.pointerLocked && game.mode === 'playing') pauseGame();
});

document.addEventListener('pointerlockerror', notePointerLockFailure);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

ui.playBtn.addEventListener('click', startGame);
ui.resumeBtn.addEventListener('click', resumeGame);
ui.restartPauseBtn.addEventListener('click', startGame);
ui.menuPauseBtn.addEventListener('click', showMenu);
ui.retryBtn.addEventListener('click', startGame);
ui.menuEndBtn.addEventListener('click', showMenu);

/* ----------------------------- per-frame updates ----------------------------- */
function updateMenu(dt) {
  game.menuAngle += dt * 0.065;
  const angle = game.menuAngle;
  const r = 63;
  camera.position.set(
    Math.sin(angle) * r,
    35 + Math.sin(angle * 1.35) * 3.2,
    Math.cos(angle) * r
  );
  camera.lookAt(0, 2.5, 7);
  camera.fov = 54;
  camera.updateProjectionMatrix();

  if (player.model) {
    player.model.position.copy(player.pos);
    player.model.rotation.y = Math.PI + Math.sin(game.time * 0.35) * 0.16;
    player.gunGroup.rotation.x = -0.04 + Math.sin(game.time * 0.8) * 0.02;
    player.armL.rotation.x = Math.sin(game.time * 0.8) * 0.04;
    player.armR.rotation.x = -1.08;
    player.legL.rotation.x = 0;
    player.legR.rotation.x = 0;
    player.head.rotation.x = 0;
  }
}

function updateAtmosphere(dt) {
  for (const cloud of clouds) {
    cloud.position.x += cloud.userData.speed * dt;
    if (cloud.position.x > 165) cloud.position.x = -165;
  }
  motes.rotation.y += dt * 0.006;
  motes.position.y = Math.sin(game.time * 0.45) * 0.25;
  foamMat.opacity = 0.1 + Math.sin(game.time * 1.1) * 0.025;
  sunSprite.material.opacity = 0.82 + Math.sin(game.time * 0.7) * 0.06;
}

function updateGame(dt) {
  game.elapsed += dt;
  updatePlayer(dt);
  updateCamera(dt);
  updateFiring();
  if (game.mode !== 'playing') return;
  updateEnemies(dt);
  if (game.mode !== 'playing') return;
  updatePickups(dt);
  updateWaveManager(dt);
  if (game.mode !== 'playing') return;
  updateStorm(dt);
  updateEffects(dt);
  updateAtmosphere(dt);
  updateHUD();
  game.minimapTimer -= dt;
  if (game.minimapTimer <= 0) {
    game.minimapTimer = 0.05;
    drawMinimap();
  }
  game.musicTimer -= dt;
  if (game.musicTimer <= 0) {
    audio.music();
    game.musicStep++;
    game.musicTimer = clamp(0.43 - game.wave * 0.012, 0.32, 0.43);
  }
}

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  game.time += dt;
  if (game.mode === 'menu') {
    updateMenu(dt);
    updateEffects(dt);
    updateAtmosphere(dt);
  } else if (game.mode === 'playing') {
    updateGame(dt);
  } else if (game.mode === 'paused') {
    // frozen, but keep rendering the scene
  } else {
    updateEffects(dt);
    updateAtmosphere(dt);
  }
  renderer.render(scene, camera);
}

/* ----------------------------- boot ----------------------------- */
showMenu();
ui.waveMax.textContent = game.maxWaves;
animate();

window.COLOR_ROYALE = {
  state: game,
  player,
  enemies,
  scene,
  camera,
  renderer,
  start: startGame,
  menu: showMenu,
  pause: pauseGame,
  resume: resumeGame,
  setWeapon,
  fire: fireWeapon,
  reload: startReload,
  startWave,
  spawnEnemy(key = 'grunt', x = 8, z = 6) {
    const e = new Enemy(key, new THREE.Vector3(x, 0, z), Math.max(1, game.wave));
    enemies.push(e);
    return e;
  },
  damagePlayer,
  aim(value) {
    input.aim = !!value;
    player.aiming = input.aim;
  },
  look(yaw, pitch) {
    if (typeof yaw === 'number') player.yaw = yaw;
    if (typeof pitch === 'number') player.pitch = clamp(pitch, -1.14, 1.16);
  },
  setPointerLocked(value) {
    input.pointerLocked = !!value;
  },
  clear() {
    clearDynamic();
  },
};

