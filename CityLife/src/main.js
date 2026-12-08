import * as THREE from 'three';
import { buildAtmosphere, buildCity, groundHeightAt, CITY, isParkBlock, isGroveBlock, isAirportBlock, PARK, AIRPORT } from './city.js';
import { spawnParkedCars, spawnTrafficCars, nearestCar, Car } from './cars.js';
import { Plane } from './planes.js';
import { Pedestrians } from './pedestrians.js';
import { Player } from './player.js';
import { createNpcs } from './npcs.js';
import { Coins } from './coins.js';
import { Sound } from './audio.js';
import { applyRendererSize, clamp, damp, dampAngle, makeRng } from './utils.js';

/* ------------------------------------------------------------------ */
/*  Renderer / scene                                                  */
/* ------------------------------------------------------------------ */

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 2200);
applyRendererSize(renderer, camera);

const { sun, aniso } = buildAtmosphere(scene, renderer);

/* ------------------------------------------------------------------ */
/*  World                                                             */
/* ------------------------------------------------------------------ */

const city = buildCity(scene, renderer, aniso);

const SPAWN = { x: 27.2, z: 43.4 };
const player = new Player(scene, SPAWN.x, SPAWN.z, 0);

const parkedRaw = spawnParkedCars(scene, makeRng(4411), city.blocks, SPAWN);

// A couple of cars parked right outside the start point, so the first thing
// you see is a car you can get into.
const showcase = [
  new Car(scene, { x: 30.2, z: 46.1, heading: Math.PI / 2, type: 'sport', color: '#d9482b', mode: 'parked' }),
  new Car(scene, { x: 20.5, z: 46.1, heading: Math.PI / 2, type: 'sports', color: '#d9c26a', mode: 'parked' }),
];
const parked = [];
for (const car of parkedRaw) {
  if (showcase.some((s) => Math.hypot(car.x - s.x, car.z - s.z) < 7.2)) {
    scene.remove(car.group);
  } else {
    parked.push(car);
  }
}
const traffic = spawnTrafficCars(scene, makeRng(8817), 600 - parked.length - showcase.length, [...parked, ...showcase], SPAWN);
const cars = [...parked, ...showcase, ...traffic];
const planes = city.airport.planeSpots.map((spot) => new Plane(scene, spot));
const vehicles = [...cars, ...planes];

const peds = new Pedestrians(scene, city, 672);
const sound = new Sound();

const world = {
  buildings: city.buildings,
  obstacles: city.obstacles,
  props: city.props,
  cars: vehicles,
  planes,
  playerOnFoot: { x: player.x, z: player.z },
  playerCar: null,
};
world.breakProp = (obstacle, dirX, dirZ, speed) => {
  if (!city.props.breakProp(obstacle, dirX, dirZ)) return false;
  world.onImpact?.('prop', Math.min(26, speed * 0.7), obstacle);
  return true;
};

const npcs = createNpcs(scene, player, world, 3);
world.npcs = npcs;
npcs.forEach((npc, i) => {
  npc.setLabelsVisible(false);
  npc.thinkTimer = 2.0 + i * 1.7 + Math.random() * 1.6;
});

/* ------------------------------------------------------------------ */
/*  State                                                             */
/* ------------------------------------------------------------------ */

const keys = Object.create(null);

/* ------------------------------------------------------------------ */
/*  Gamepad                                                           */
/* ------------------------------------------------------------------ */

// Standard-mapping gamepad:
//   left stick / D-pad ....... move, steer or plane climb/descend
//   right stick .............. camera
//   RT / LT .................. sprint, throttle / brake (analog)
//   A ........................ jump or turbo
//   B ........................ handbrake
//   X ........................ horn
//   Y ........................ enter / exit a vehicle
//   Start .................... reset / respawn
//   Back ..................... mute
const pad = {
  connected: false,
  id: '',
  steer: 0,
  move: 0,
  throttle: 0,
  trigger: 0,
  lookX: 0,
  lookY: 0,
  buttons: [],
  prevButtons: [],
};

function padAxis(value, dead = 0.18) {
  const a = Math.abs(value || 0);
  if (a < dead) return 0;
  return Math.sign(value) * Math.min(1, (a - dead) / (1 - dead));
}

const padHeld = (i) => pad.connected && !!pad.buttons[i];

function turnInput() {
  const keyboard =
    (keys.KeyD || keys.ArrowRight ? 1 : 0) -
    (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  return clamp(keyboard + (pad.connected ? pad.steer : 0), -1, 1);
}

function throttleInput(isPlane) {
  const keyboard = isPlane
    ? (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0)
    : (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  // Planes use the triggers for throttle so the left stick's vertical axis
  // is free for climb / descend.
  const gamepad = isPlane ? pad.trigger : pad.throttle;
  return clamp(keyboard + (pad.connected ? gamepad : 0), -1, 1);
}

let started = false;
let mode = 'onFoot';
let currentCar = null;
let camYaw = Math.PI;
let camPitch = 0.24;
let camDist = 5.8;
let driveYaw = 0;
let drivePitch = 0.16;
let driveDist = 7.8;
let dragging = false;
let lastPointer = { x: 0, y: 0 };
let lastDragAt = -10;
let time = 0;
let toastTimer = 0;
let shake = 0;
let hornKey = false;
let hornPad = false;
let hornSounding = false;

function refreshHorn() {
  const want = started && mode === 'driving' && (hornKey || hornPad);
  if (want && !hornSounding) {
    sound.startHorn();
    hornSounding = true;
  } else if (!want && hornSounding) {
    sound.stopHorn();
    hornSounding = false;
  }
}

// Which device produced the most recent input. The bottom hint bar follows
// this, so it shows keyboard prompts while playing with keys and swaps to
// gamepad prompts the moment the pad is touched.
let inputSource = 'keyboard';

function setInputSource(source) {
  if (inputSource === source) return;
  inputSource = source;
  if (!started) return;
  updateHints();
  promptKey.textContent = source === 'gamepad' ? 'Y' : 'E';
}

world.onImpact = (kind, intensity, source) => {
  const focus = currentCar || player;
  const near = !source || Math.hypot(source.x - focus.x, source.z - focus.z) < 60;
  if (kind === 'car') {
    if (!near) return;
    sound.crash(intensity);
    shake = Math.min(0.6, shake + intensity * 0.018);
  } else if (kind === 'ped') {
    sound.scream(intensity);
    shake = Math.min(0.18, shake + intensity * 0.003);
  } else if (kind === 'prop') {
    if (!near) return;
    sound.propBreak(intensity);
    shake = Math.min(0.16, shake + intensity * 0.0025);
  } else {
    shake = Math.min(0.2, shake + intensity * 0.002);
  }
};
peds.onHit = (intensity) => world.onImpact('ped', intensity);

world.onNpcEvent = (kind, npc, car) => {
  if (kind !== 'steal') return;
  if (car === world.playerCar) {
    toast(`${npc.name.toUpperCase()} STOLE YOUR CAR!`, 3000);
  } else {
    const near = Math.hypot(car.x - player.x, car.z - player.z) < 70;
    if (near) toast(`${npc.name.toUpperCase()} STOLE A CAR`, 1800);
  }
};

const $ = (id) => document.getElementById(id);
const introEl = $('intro');
const hudEl = $('hud');
const promptEl = $('prompt');
const promptKey = $('prompt-key');
const promptLabel = $('prompt-label');
const speedoEl = $('speedo');
const speedVal = $('speedo-value');
const speedFill = $('speedo-fill');
const gearEl = $('speedo-gear');
const stateEl = $('speedo-state');
const hintEl = $('hintbar');
const toastEl = $('toast');
const loadingEl = $('loading');
const minimap = $('minimap');
const mapCtx = minimap.getContext('2d');

/* ------------------------------------------------------------------ */
/*  Coins                                                             */
/* ------------------------------------------------------------------ */

const coins = new Coins(scene, makeRng(5150));
const coinEl = $('coin-counter');
const coinCountEl = $('coin-count');

function updateCoinCounter(pop = false) {
  coinCountEl.textContent = String(coins.collected);
  if (!pop) return;
  coinEl.classList.remove('pop');
  void coinEl.offsetWidth;
  coinEl.classList.add('pop');
}
updateCoinCounter();

coins.onCollect = () => {
  updateCoinCounter(true);
  sound.coin();
};
coins.onComplete = () => {
  toast('ALL 100 COINS COLLECTED!', 3200);
};

/* ------------------------------------------------------------------ */
/*  Minimap base                                                      */
/* ------------------------------------------------------------------ */

const MAP_SIZE = 320;
// The minimap canvas is rendered at 1.5x its logical resolution so the
// larger widget stays as crisp as the old one.
const MAP_PIXEL_RATIO = 1.5;
// The minimap is a zoomed, player-centred window: five blocks across.
const MAP_VIEW = CITY.pitch * 5;
const MAP_BASE_WORLD = 1100; // metres covered by the pre-rendered base map
const MAP_BASE_PX = 1650;
const MAP_BASE_SCALE = MAP_BASE_PX / MAP_BASE_WORLD;
const MAP_BASE_HALF = MAP_BASE_PX / 2;

const mapBase = document.createElement('canvas');
mapBase.width = MAP_BASE_PX;
mapBase.height = MAP_BASE_PX;
{
  const ctx = mapBase.getContext('2d');
  const worldToMap = (x, z) => [
    MAP_BASE_HALF - x * MAP_BASE_SCALE,
    MAP_BASE_HALF - z * MAP_BASE_SCALE,
  ];

  ctx.fillStyle = '#20272d';
  ctx.fillRect(0, 0, MAP_BASE_PX, MAP_BASE_PX);

  // soft grid of streets
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 2;
  for (let k = CITY.nodeMin; k <= CITY.nodeMax; k++) {
    ctx.beginPath();
    const p = MAP_BASE_HALF - k * CITY.pitch * MAP_BASE_SCALE;
    ctx.moveTo(p, 0); ctx.lineTo(p, MAP_BASE_PX);
    ctx.moveTo(0, p); ctx.lineTo(MAP_BASE_PX, p);
    ctx.stroke();
  }

  for (const b of city.blocks) {
    const [x, y] = worldToMap(b.cx + CITY.blockHalf, b.cz + CITY.blockHalf);
    const w = CITY.blockSize * MAP_BASE_SCALE;
    ctx.fillStyle = isParkBlock(b.bi, b.bj)
      ? '#3d6b41'
      : isGroveBlock(b.bi, b.bj)
        ? '#467a3e'
        : isAirportBlock(b.bi, b.bj) ? '#4b535a' : '#39434a';
    ctx.beginPath();
    ctx.roundRect(x, y, w, w, 3.5);
    ctx.fill();
  }

  // pond in the middle of the big park
  const [pondX, pondY] = worldToMap(PARK.cx, PARK.cz);
  ctx.fillStyle = '#2f6270';
  ctx.beginPath();
  ctx.arc(pondX, pondY, 10.9 * MAP_BASE_SCALE, 0, Math.PI * 2);
  ctx.fill();

  // runway and apron so the airfield is easy to find
  const rect = (minX, minZ, maxX, maxZ, color) => {
    const [ax, ay] = worldToMap(minX, minZ);
    const [bx, by] = worldToMap(maxX, maxZ);
    ctx.fillStyle = color;
    ctx.fillRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
  };
  const rw = AIRPORT.runway;
  rect(rw.minX, rw.minZ, rw.maxX, rw.maxZ, '#23292d');
  ctx.strokeStyle = 'rgba(240,238,225,0.55)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  const [cx1, cz1] = worldToMap(AIRPORT.runwayX, rw.minZ + 4);
  const [cx2, cz2] = worldToMap(AIRPORT.runwayX, rw.maxZ - 4);
  ctx.moveTo(cx1, cz1);
  ctx.lineTo(cx2, cz2);
  ctx.stroke();
  ctx.setLineDash([]);
  rect(AIRPORT.cx + 3, AIRPORT.cz - 48, AIRPORT.cx + 57, AIRPORT.cz + 48, '#3d454a');
  ctx.fillStyle = '#c9cdc9';
  ctx.beginPath();
  const [twX, twY] = worldToMap(AIRPORT.cx + 58, AIRPORT.cz + 62);
  ctx.arc(twX, twY, 2.6, 0, Math.PI * 2);
  ctx.fill();

  // city limit
  const lim = CITY.limit * MAP_BASE_SCALE;
  ctx.strokeStyle = 'rgba(255,176,85,0.3)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(MAP_BASE_HALF - lim, MAP_BASE_HALF - lim, lim * 2, lim * 2);
}

/* ------------------------------------------------------------------ */
/*  Nearest-coin compass                                              */
/* ------------------------------------------------------------------ */

const compassEl = $('compass');
const compassDistEl = $('compass-dist');
const compassScene = new THREE.Scene();
const compassCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
compassCamera.position.set(0, 0, 3);
compassCamera.lookAt(0, 0, 0);

const compassFace = new THREE.Mesh(
  new THREE.CircleGeometry(0.98, 48),
  new THREE.MeshBasicMaterial({
    color: 0x0b0f14,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  })
);
compassFace.position.z = -0.22;
compassScene.add(compassFace);

const compassRing = new THREE.Mesh(
  new THREE.TorusGeometry(0.9, 0.034, 8, 48),
  new THREE.MeshStandardMaterial({
    color: 0xffc83d,
    emissive: 0xff9c1f,
    emissiveIntensity: 0.45,
    metalness: 0.7,
    roughness: 0.3,
  })
);
compassRing.position.z = -0.12;
compassScene.add(compassRing);

const compassPivot = new THREE.Group();
compassScene.add(compassPivot);

{
  const shape = new THREE.Shape();
  shape.moveTo(-0.12, -0.62);
  shape.lineTo(0.12, -0.62);
  shape.lineTo(0.12, 0.12);
  shape.lineTo(0.34, 0.12);
  shape.lineTo(0, 0.70);
  shape.lineTo(-0.34, 0.12);
  shape.lineTo(-0.12, 0.12);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.028,
    bevelSegments: 2,
    steps: 1,
  });
  geo.center();

  const arrow = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: 0xffcf4d,
    emissive: 0xff9c1f,
    emissiveIntensity: 0.55,
    metalness: 0.8,
    roughness: 0.24,
  }));
  compassPivot.add(arrow);
}

compassScene.add(new THREE.AmbientLight(0xffffff, 1.5));
const compassLight = new THREE.DirectionalLight(0xfff2d0, 2.4);
compassLight.position.set(-2, 3, 4);
compassScene.add(compassLight);
const compassRim = new THREE.DirectionalLight(0xffb055, 1.4);
compassRim.position.set(2, -2, 3);
compassScene.add(compassRim);

let compassAngle = 0;
let compassTarget = null;
const compassFwd = new THREE.Vector3();
const compassRight = new THREE.Vector3();
const compassUp = new THREE.Vector3(0, 1, 0);

function nearestCoin(focus) {
  let best = null;
  let bestD2 = Infinity;
  for (const coin of coins.items) {
    if (coin.collected) continue;
    const dx = coin.x - focus.x;
    const dz = coin.z - focus.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = coin;
    }
  }
  return best;
}

function pulseCompass() {
  compassEl.classList.remove('switch');
  void compassEl.offsetWidth;
  compassEl.classList.add('switch');
}

function updateCompass(dt) {
  if (!started || coins.collected >= coins.total) {
    compassTarget = null;
    compassDistEl.textContent = '';
    compassEl.classList.remove('visible');
    return;
  }

  const focus = mode === 'driving' && currentCar ? currentCar : player;
  const nearest = nearestCoin(focus);
  if (!nearest) return;

  // Re-scan every coin every frame. The target only moves on to a different
  // coin once the current one is collected, or when another coin is clearly
  // closer (a small margin stops two near-equidistant coins flickering).
  let switched = false;
  if (!compassTarget || compassTarget.collected) {
    compassTarget = nearest;
    switched = true;
  } else if (nearest !== compassTarget) {
    const dCur = (compassTarget.x - focus.x) ** 2 + (compassTarget.z - focus.z) ** 2;
    const dNew = (nearest.x - focus.x) ** 2 + (nearest.z - focus.z) ** 2;
    if (dNew < dCur - 0.5) {
      compassTarget = nearest;
      switched = true;
    }
  }
  if (!compassTarget) return;

  camera.getWorldDirection(compassFwd);
  compassFwd.y = 0;
  if (compassFwd.lengthSq() < 1e-6) return;
  compassFwd.normalize();
  compassRight.crossVectors(compassFwd, compassUp).normalize();

  const dx = compassTarget.x - focus.x;
  const dz = compassTarget.z - focus.z;
  const len = Math.hypot(dx, dz) || 1;
  const side = (dx * compassRight.x + dz * compassRight.z) / len;
  const ahead = (dx * compassFwd.x + dz * compassFwd.z) / len;
  const desired = Math.atan2(side, ahead);

  if (switched) {
    // Snap straight onto the new coin so the swap is immediately obvious.
    compassAngle = desired;
    pulseCompass();
  } else {
    compassAngle = dampAngle(compassAngle, desired, 18, dt);
  }
  compassPivot.rotation.z = -compassAngle;

  compassDistEl.textContent = `${Math.round(len)} m`;
  compassEl.classList.add('visible');
}

function renderCompass() {
  if (!started || coins.collected >= coins.total) return;
  const rect = compassEl.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;

  const x = rect.left;
  const y = window.innerHeight - rect.bottom;
  const w = rect.width;
  const h = rect.height;

  const autoClear = renderer.autoClear;
  renderer.autoClear = false;
  renderer.setScissorTest(true);
  renderer.setScissor(x, y, w, h);
  renderer.setViewport(x, y, w, h);
  renderer.clearDepth();
  renderer.render(compassScene, compassCamera);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  renderer.autoClear = autoClear;
}

function drawMinimap() {
  const focus = currentCar || player;
  const scale = MAP_SIZE / MAP_VIEW; // screen pixels per metre

  // Draw in the original 320-unit coordinate space; the canvas is physically
  // 480px wide, so everything stays sharp on the larger widget.
  mapCtx.setTransform(MAP_PIXEL_RATIO, 0, 0, MAP_PIXEL_RATIO, 0, 0);

  mapCtx.clearRect(0, 0, MAP_SIZE, MAP_SIZE);
  mapCtx.fillStyle = '#20272d';
  mapCtx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);

  // Crop a five-block-wide window out of the base map, centred on the player.
  const viewPx = MAP_VIEW * MAP_BASE_SCALE;
  const sx = MAP_BASE_HALF - (focus.x + MAP_VIEW / 2) * MAP_BASE_SCALE;
  const sy = MAP_BASE_HALF - (focus.z + MAP_VIEW / 2) * MAP_BASE_SCALE;
  mapCtx.drawImage(mapBase, sx, sy, viewPx, viewPx, 0, 0, MAP_SIZE, MAP_SIZE);

  const toMap = (x, z) => [
    MAP_SIZE / 2 - (x - focus.x) * scale,
    MAP_SIZE / 2 - (z - focus.z) * scale,
  ];
  const visible = (x, y) => x > -8 && x < MAP_SIZE + 8 && y > -8 && y < MAP_SIZE + 8;

  mapCtx.fillStyle = 'rgba(240,240,235,0.34)';
  for (const p of peds.peds) {
    const [x, y] = toMap(p.x, p.z);
    if (!visible(x, y)) continue;
    mapCtx.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
  }

  for (const car of cars) {
    if (car === currentCar || car.mode === 'npc') continue;
    const [x, y] = toMap(car.x, car.z);
    if (!visible(x, y)) continue;
    mapCtx.fillStyle = car.mode === 'traffic' ? 'rgba(220,232,236,0.66)' : 'rgba(165,180,189,0.58)';
    mapCtx.beginPath();
    mapCtx.arc(x, y, car.mode === 'traffic' ? 2.2 : 1.8, 0, Math.PI * 2);
    mapCtx.fill();
  }

  for (const plane of planes) {
    if (plane === currentCar) continue;
    const [x, y] = toMap(plane.x, plane.z);
    if (!visible(x, y)) continue;
    mapCtx.fillStyle = 'rgba(238,238,230,0.8)';
    mapCtx.beginPath();
    mapCtx.arc(x, y, 2.6, 0, Math.PI * 2);
    mapCtx.fill();
  }

  for (const npc of npcs) {
    const [x, y] = toMap(npc.x, npc.z);
    if (!visible(x, y)) continue;
    mapCtx.fillStyle = '#ff6050';
    mapCtx.shadowColor = 'rgba(255,80,64,0.9)';
    mapCtx.shadowBlur = 7;
    mapCtx.beginPath();
    mapCtx.arc(x, y, 3.4, 0, Math.PI * 2);
    mapCtx.fill();
    mapCtx.shadowBlur = 0;
  }

  const px = MAP_SIZE / 2;
  const py = MAP_SIZE / 2;
  mapCtx.save();
  mapCtx.translate(px, py);
  mapCtx.rotate(-focus.heading);
  mapCtx.fillStyle = '#ffb055';
  mapCtx.shadowColor = 'rgba(255,176,85,0.9)';
  mapCtx.shadowBlur = 9;
  mapCtx.beginPath();
  mapCtx.moveTo(0, -8);
  mapCtx.lineTo(6, 6);
  mapCtx.lineTo(0, 3.2);
  mapCtx.lineTo(-6, 6);
  mapCtx.closePath();
  mapCtx.fill();
  mapCtx.restore();
}

/* ------------------------------------------------------------------ */
/*  UI helpers                                                        */
/* ------------------------------------------------------------------ */

function toast(message, ms = 2100) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

function updateHints() {
  const usingPad = inputSource === 'gamepad';
  if (mode === 'driving') {
    if (currentCar && currentCar.kind === 'plane') {
      hintEl.innerHTML = usingPad
        ? '<b>RT/LT</b> throttle <span class="sep">·</span> <b>STICK</b> steer <span class="sep">·</span> <b>STICK ↓/↑</b> climb/descend <span class="sep">·</span> <b>Y</b> get out <span class="sep">·</span> <b>START</b> reset'
        : '<b>W/S</b> throttle <span class="sep">·</span> <b>A/D</b> steer <span class="sep">·</span> <b>↑/↓</b> climb/descend <span class="sep">·</span> <b>E</b> get out <span class="sep">·</span> <b>R</b> reset';
    } else {
      hintEl.innerHTML = usingPad
        ? '<b>RT/LT</b> drive <span class="sep">·</span> <b>STICK</b> steer <span class="sep">·</span> <b>A</b> turbo <span class="sep">·</span> <b>B</b> handbrake <span class="sep">·</span> <b>X</b> horn <span class="sep">·</span> <b>Y</b> get out <span class="sep">·</span> <b>START</b> reset'
        : '<b>WASD</b> drive <span class="sep">·</span> <b>SPACE</b> turbo <span class="sep">·</span> <b>Q</b> handbrake <span class="sep">·</span> <b>H</b> horn <span class="sep">·</span> <b>E</b> get out <span class="sep">·</span> <b>R</b> reset';
    }
    speedoEl.classList.remove('hidden');
  } else {
    hintEl.innerHTML = usingPad
      ? '<b>STICK</b> walk <span class="sep">·</span> <b>RT</b> run <span class="sep">·</span> <b>A</b> jump <span class="sep">·</span> <b>Y</b> drive/fly <span class="sep">·</span> <b>R-STICK</b> look <span class="sep">·</span> <b>START</b> respawn'
      : '<b>WASD</b> walk <span class="sep">·</span> <b>SHIFT</b> run <span class="sep">·</span> <b>SPACE</b> jump <span class="sep">·</span> drag to look <span class="sep">·</span> <b>E</b> drive/fly <span class="sep">·</span> <b>R</b> respawn';
    speedoEl.classList.add('hidden');
  }
}

function startGame() {
  if (started) return;
  started = true;
  sound.init();
  introEl.classList.add('gone');
  hudEl.classList.remove('hidden');
  updateHints();
  camYaw = Math.PI;
  camPitch = 0.24;
  camDist = 5.8;
  for (const npc of npcs) npc.setLabelsVisible(true);
  setTimeout(() => toast('NO GOAL — JUST DRIVE'), 450);
}

function pollGamepad() {
  let gp = null;
  try {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of list) {
      if (p && p.connected) {
        gp = p;
        break;
      }
    }
  } catch {
    gp = null;
  }

  const prev = pad.prevButtons || [];
  const down = [];
  if (gp && gp.buttons) {
    for (let i = 0; i < gp.buttons.length; i++) {
      const b = gp.buttons[i];
      down[i] = !!b && (b.pressed || (b.value ?? 0) > 0.35);
    }
  }
  const pressed = (i) => !!down[i] && !prev[i];
  const released = (i) => !down[i] && !!prev[i];

  pad.connected = !!gp;
  pad.id = gp ? gp.id : '';
  pad.buttons = down;
  pad.prevButtons = down;

  if (!gp) {
    pad.steer = 0;
    pad.move = 0;
    pad.throttle = 0;
    pad.trigger = 0;
    pad.lookX = 0;
    pad.lookY = 0;
    if (hornPad) {
      hornPad = false;
      refreshHorn();
    }
    if (inputSource === 'gamepad') setInputSource('keyboard');
    return;
  }

  const axes = gp.axes || [];
  const axis = (i) => (axes.length > i ? axes[i] : 0);
  const dpadX = (down[15] ? 1 : 0) - (down[14] ? 1 : 0);
  const dpadY = (down[12] ? 1 : 0) - (down[13] ? 1 : 0);

  pad.steer = clamp(padAxis(axis(0)) + dpadX, -1, 1);
  pad.move = clamp(-padAxis(axis(1)) + dpadY, -1, 1);
  pad.lookX = padAxis(axis(2));
  pad.lookY = padAxis(axis(3));

  // Standard mapping puts the triggers on buttons 6/7. A few pads expose
  // them as axes 4/5 instead, so accept either.
  let rt = gp.buttons && gp.buttons[7] ? (gp.buttons[7].value ?? 0) : 0;
  let lt = gp.buttons && gp.buttons[6] ? (gp.buttons[6].value ?? 0) : 0;
  if (rt < 0.03 && axes.length > 5) rt = Math.max(rt, clamp((axis(5) + 1) / 2, 0, 1));
  if (lt < 0.03 && axes.length > 4) lt = Math.max(lt, clamp((axis(4) + 1) / 2, 0, 1));
  const trigger = clamp(rt - lt, -1, 1);
  const stickThrottle = -padAxis(axis(1));
  pad.trigger = trigger;
  pad.throttle = Math.abs(trigger) > 0.04 ? trigger : stickThrottle;

  const anyButton = down.some(Boolean);
  const anyAxis =
    Math.abs(axis(0)) > 0.28 || Math.abs(axis(1)) > 0.28 ||
    Math.abs(axis(2)) > 0.28 || Math.abs(axis(3)) > 0.28;
  if (anyButton || anyAxis || rt > 0.15 || lt > 0.15) setInputSource('gamepad');

  if (!started) {
    if (pressed(9) || pressed(0)) startGame();
    return;
  }

  if (pressed(0) || pressed(2) || pressed(3) || pressed(7) || pressed(9)) sound.init();
  if (pressed(9)) resetAction();
  if (pressed(8)) toast(sound.toggleMute() ? 'SOUND OFF' : 'SOUND ON');
  if (pressed(3)) toggleVehicle();
  if (mode === 'onFoot' && pressed(0)) player.jump();

  if (mode === 'driving') {
    if (pressed(2)) {
      hornPad = true;
      refreshHorn();
    }
    if (released(2)) {
      hornPad = false;
      refreshHorn();
    }
  } else if (hornPad) {
    hornPad = false;
    refreshHorn();
  }
}

/* ------------------------------------------------------------------ */
/*  Enter / exit                                                      */
/* ------------------------------------------------------------------ */

function findNearbyCar() {
  return nearestCar(vehicles, player.x, player.z, 2.55);
}

function enterCar(car) {
  if (!car || mode !== 'onFoot' || car.mode === 'npc' || car.mode === 'driving') return;
  // A hijacked traffic car must give up any junction it was queuing for.
  if (car.releaseClaim) car.releaseClaim();
  currentCar = car;
  world.playerCar = car;
  car.npcTarget = null;
  car.mode = 'driving';
  if (car.speed === undefined) car.speed = 0;
  car.vx = Math.sin(car.heading) * (car.speed || 0);
  car.vz = Math.cos(car.heading) * (car.speed || 0);
  car.steer = 0;
  car.roll = 0;
  car.pitch = 0;
  car.knockTimer = 0;
  car.knockVx = 0;
  car.knockVz = 0;
  car.knockSpin = 0;
  car.hopY = 0;
  car.hopVy = 0;
  car.prevX = car.x;
  car.prevZ = car.z;
  player.setVisible(false);
  mode = 'driving';
  driveYaw = 0;
  drivePitch = car.kind === 'plane' ? 0.24 : 0.16;
  driveDist = car.kind === 'plane' ? 15 : 7.8;
  sound.setDriving(true);
  updateHints();
  toast(car.kind === 'plane'
    ? (inputSource === 'gamepad'
      ? 'CLEARED FOR TAKEOFF — HOLD RT, THEN STICK DOWN'
      : 'CLEARED FOR TAKEOFF — HOLD W, THEN ↑')
    : 'YOU HAVE THE WHEEL');
}

function exitCar() {
  if (!currentCar || mode !== 'driving') return;
  const car = currentCar;
  if (car.kind === 'plane' && !car.grounded) {
    toast('LAND THE PLANE FIRST');
    return;
  }
  car.mode = car.kind === 'plane' ? 'plane' : 'parked';
  world.playerCar = car;
  car.speed = 0;
  car.vx = 0;
  car.vz = 0;
  car.steer = 0;
  car.knockTimer = 0;
  car.knockVx = 0;
  car.knockVz = 0;
  car.knockSpin = 0;
  car.hopY = 0;
  car.hopVy = 0;

  let spot = null;
  for (let i = 0; i < 4; i++) {
    const s = Player.exitSpot(car, i);
    if (!player.collides(s.x, s.z, world)) {
      spot = s;
      break;
    }
  }
  if (!spot) spot = Player.exitSpot(car, 1);

  player.teleport(spot.x, spot.z, car.heading);
  player.setVisible(true);
  mode = 'onFoot';
  camYaw = car.heading + Math.PI;
  camPitch = 0.25;
  camDist = 5.8;

  currentCar = null;
  hornKey = false;
  hornPad = false;
  refreshHorn();
  sound.setDriving(false);
  updateHints();
  toast('BACK ON FOOT');
}

function toggleVehicle() {
  if (!started) return;
  if (mode === 'onFoot') {
    const car = findNearbyCar();
    if (car) enterCar(car);
  } else {
    exitCar();
  }
}

function resetAction() {
  if (!started) return;
  if (mode === 'driving' && currentCar) {
    if (currentCar.kind === 'plane') {
      currentCar.resetToRunway();
      toast('PLANE RESET TO RUNWAY');
    } else {
      currentCar.resetToRoad();
      toast('CAR RESET');
    }
  } else {
    player.teleport(SPAWN.x, SPAWN.z, 0);
    camYaw = Math.PI;
    camPitch = 0.24;
    camDist = 5.8;
    toast('BACK AT THE START');
  }
}

/* ------------------------------------------------------------------ */
/*  Input                                                             */
/* ------------------------------------------------------------------ */

$('start-btn').addEventListener('click', startGame);

window.addEventListener('keydown', (e) => {
  setInputSource('keyboard');
  const handled = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  if (handled.includes(e.code)) e.preventDefault();
  keys[e.code] = true;

  if (!started) {
    if (e.code === 'Enter') startGame();
    return;
  }
  if (e.repeat) return;
  if (e.code === 'KeyE') toggleVehicle();
  else if (e.code === 'KeyH' && mode === 'driving') {
    hornKey = true;
    refreshHorn();
  }
  else if (e.code === 'Space' && mode === 'onFoot') player.jump();
  else if (e.code === 'KeyR') resetAction();
  else if (e.code === 'KeyM') toast(sound.toggleMute() ? 'SOUND OFF' : 'SOUND ON');
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'KeyH') {
    hornKey = false;
    refreshHorn();
  }
});
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
  hornKey = false;
  hornPad = false;
  refreshHorn();
  dragging = false;
  canvas.classList.remove('dragging');
});

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  lastPointer.x = e.clientX;
  lastPointer.y = e.clientY;
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('dragging');
  if (started) sound.init();
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastPointer.x;
  const dy = e.clientY - lastPointer.y;
  lastPointer.x = e.clientX;
  lastPointer.y = e.clientY;
  if (mode === 'driving') {
    driveYaw -= dx * 0.0055;
    drivePitch = clamp(drivePitch + dy * 0.0035, 0.02, 0.72);
  } else {
    camYaw -= dx * 0.0052;
    camPitch = clamp(camPitch + dy * 0.0038, 0.02, 0.95);
  }
  lastDragAt = time;
});
const endDrag = (e) => {
  dragging = false;
  canvas.classList.remove('dragging');
  if (e && e.pointerId !== undefined && canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (mode === 'driving') {
    driveDist = clamp(driveDist + e.deltaY * 0.0045, 4.6, 13);
  } else {
    camDist = clamp(camDist + e.deltaY * 0.0035, 2.5, 10.5);
  }
}, { passive: false });

window.addEventListener('resize', () => applyRendererSize(renderer, camera));
window.addEventListener('contextmenu', (e) => e.preventDefault());

/* ------------------------------------------------------------------ */
/*  Camera                                                            */
/* ------------------------------------------------------------------ */

function pointBlocked(x, y, z) {
  if (y < groundHeightAt(x, z) + 0.35) return true;
  for (const b of city.buildings) {
    if (x > b.minX - 0.2 && x < b.maxX + 0.2 &&
        z > b.minZ - 0.2 && z < b.maxZ + 0.2 && y < b.height + 0.2) {
      return true;
    }
  }
  return false;
}

const camPos = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const desiredPos = new THREE.Vector3();

function resolveCamera(target, desired) {
  let lastGood = 0.12;
  const steps = 16;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = target.x + (desired.x - target.x) * t;
    const y = target.y + (desired.y - target.y) * t;
    const z = target.z + (desired.z - target.z) * t;
    if (pointBlocked(x, y, z)) break;
    lastGood = t;
  }
  const t = Math.max(0.14, lastGood - 0.015);
  const x = target.x + (desired.x - target.x) * t;
  const y = target.y + (desired.y - target.y) * t;
  const z = target.z + (desired.z - target.z) * t;
  return desiredPos.set(x, Math.max(groundHeightAt(x, z) + 0.65, y), z);
}

function applyShake() {
  if (shake <= 0.001) return;
  camera.position.x += (Math.random() - 0.5) * shake;
  camera.position.y += (Math.random() - 0.5) * shake * 0.7;
  camera.position.z += (Math.random() - 0.5) * shake;
}

function updateCamera(dt) {
  let fovTarget = 62;

  if (mode === 'driving' && currentCar) {
    const car = currentCar;
    const isPlane = car.kind === 'plane';
    if (!dragging && time - lastDragAt > 1.2) {
      driveYaw = dampAngle(driveYaw, 0, 1.8, dt);
      drivePitch = damp(drivePitch, isPlane ? 0.2 : 0.16, 1.2, dt);
    }
    const angle = car.heading + Math.PI + driveYaw;
    const cp = Math.cos(drivePitch);
    const dist = isPlane ? driveDist + 3 : driveDist;
    camTarget.set(
      car.x + Math.sin(car.heading) * clamp(car.speed * 0.035, -0.6, 0.9),
      isPlane ? car.y + 1.25 : groundHeightAt(car.x, car.z) + 1.35 + car.hopY,
      car.z + Math.cos(car.heading) * clamp(car.speed * 0.035, -0.6, 0.9)
    );
    desiredPos.set(
      camTarget.x + Math.sin(angle) * cp * dist,
      camTarget.y + Math.sin(drivePitch) * dist + (isPlane ? 1.2 : 0.55),
      camTarget.z + Math.cos(angle) * cp * dist
    );
    const resolved = resolveCamera(camTarget, desiredPos);
    camPos.lerp(resolved, 1 - Math.exp(-9 * dt));
    camera.position.copy(camPos);
    applyShake();
    camera.lookAt(camTarget.x, camTarget.y + 0.25, camTarget.z);
  } else {
    const target = player.cameraTarget;
    const cp = Math.cos(camPitch);
    desiredPos.set(
      target.x + Math.sin(camYaw) * cp * camDist,
      target.y + Math.sin(camPitch) * camDist,
      target.z + Math.cos(camYaw) * cp * camDist
    );
    const resolved = resolveCamera(target, desiredPos);
    const rate = camPos.lengthSq() === 0 ? 1 : 1 - Math.exp(-11 * dt);
    camPos.lerp(resolved, rate);
    camera.position.copy(camPos);
    applyShake();
    camera.lookAt(target.x, target.y + 0.1, target.z);
    fovTarget = 62;
  }

  if (Math.abs(camera.fov - fovTarget) > 0.02) {
    camera.fov = damp(camera.fov, fovTarget, 4, dt);
    camera.updateProjectionMatrix();
  }
}

function updateIdleCamera(dt) {
  const t = time;
  camYaw = Math.PI + Math.sin(t * 0.09) * 0.55;
  camPitch = 0.22 + Math.sin(t * 0.05) * 0.03;
  camDist = 7.5;
  const target = player.cameraTarget;
  const cp = Math.cos(camPitch);
  desiredPos.set(
    target.x + Math.sin(camYaw) * cp * camDist,
    target.y + Math.sin(camPitch) * camDist,
    target.z + Math.cos(camYaw) * cp * camDist
  );
  const resolved = resolveCamera(target, desiredPos);
  camPos.lerp(resolved, 1 - Math.exp(-4 * dt));
  camera.position.copy(camPos);
  camera.lookAt(target.x, target.y + 0.15, target.z);
  if (camera.fov !== 62) {
    camera.fov = damp(camera.fov, 62, 3, dt);
    camera.updateProjectionMatrix();
  }
}

/* ------------------------------------------------------------------ */
/*  Simulation                                                        */
/* ------------------------------------------------------------------ */

function applyPadLook(dt) {
  const lx = pad.lookX;
  const ly = pad.lookY;
  if (Math.abs(lx) < 0.001 && Math.abs(ly) < 0.001) return;
  if (mode === 'driving') {
    driveYaw -= lx * 2.4 * dt;
    drivePitch = clamp(drivePitch + ly * 1.5 * dt, 0.02, 0.72);
  } else {
    camYaw -= lx * 2.4 * dt;
    camPitch = clamp(camPitch + ly * 1.5 * dt, 0.02, 0.95);
  }
  lastDragAt = time;
}

function update(dt) {
  shake = Math.max(0, shake - dt * 2.4);
  const shift = !!(keys.ShiftLeft || keys.ShiftRight) || (pad.connected && pad.trigger > 0.35);
  world.playerOnFoot = mode === 'onFoot' ? { x: player.x, z: player.z } : null;

  applyPadLook(dt);

  if (mode === 'onFoot') {
    let ix = 0;
    let iz = 0;
    if (keys.KeyW || keys.ArrowUp) iz += 1;
    if (keys.KeyS || keys.ArrowDown) iz -= 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;
    if (pad.connected) {
      ix += pad.steer;
      iz += pad.move;
    }

    const fx = -Math.sin(camYaw);
    const fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw);
    const rz = -Math.sin(camYaw);
    const mx = fx * iz + rx * ix;
    const mz = fz * iz + rz * ix;
    player.update(dt, mx, mz, shift, world);
  } else if (mode === 'driving' && currentCar) {
    const isPlane = currentCar.kind === 'plane';
    const throttle = throttleInput(isPlane);
    const steer = turnInput();
    if (isPlane) {
      // Left stick down climbs, left stick up descends. pad.move is already
      // inverted for stick-up, so invert it once more for climb intent.
      const stickClimb = pad.connected ? -pad.move : 0;
      currentCar.updatePlayer(dt, {
        throttle,
        steer,
        climb: !!keys.ArrowUp || stickClimb > 0.25,
        dive: !!keys.ArrowDown || stickClimb < -0.25,
      }, world);
    } else {
      currentCar.updatePlayer(dt, {
        throttle,
        steer,
        handbrake: !!keys.KeyQ || padHeld(1),
        turbo: !!keys.Space || padHeld(0),
      }, world);
    }
  }

  for (const npc of npcs) npc.update(dt, world);

  for (const car of cars) {
    if (car.mode === 'driving') continue;
    car.tickImpact(dt, world);
    if (car.mode === 'traffic' && car.knockTimer <= 0) car.updateTraffic(dt, world);
  }
  for (const plane of planes) {
    if (plane.mode !== 'driving') plane.tickImpact(dt, world);
  }

  peds.hitTest(currentCar);
  peds.update(dt);
  city.props.update(dt);
  coins.update(dt, time, coins.focusFor(player, mode === 'driving' ? currentCar : null));

  // shadow camera follows the action
  const focus = currentCar || player;
  const sx = Math.round(focus.x / 4) * 4;
  const sz = Math.round(focus.z / 4) * 4;
  sun.position.set(sx + 78, 118, sz + 52);
  sun.target.position.set(sx, 0, sz);
  sun.target.updateMatrixWorld();

  updateCamera(dt);
  updateCompass(dt);
  updateHud();

  const carSpeed = currentCar ? currentCar.speed : 0;
  const throttle = currentCar ? throttleInput(currentCar.kind === 'plane') : 0;
  sound.update(carSpeed, throttle);
}

function updateHud() {
  if (mode === 'driving' && currentCar) {
    promptEl.classList.remove('hidden');
    promptKey.textContent = inputSource === 'gamepad' ? 'Y' : 'E';
    const isPlane = currentCar.kind === 'plane';
    promptLabel.textContent = isPlane
      ? (currentCar.grounded ? 'GET OUT' : 'LAND TO EXIT')
      : 'GET OUT';
    const kmh = Math.round(Math.abs(currentCar.speed) * 3.6);
    speedVal.textContent = String(kmh);
    speedFill.style.width = `${clamp(kmh / (isPlane ? 280 : 180), 0, 1) * 100}%`;
    if (isPlane) {
      gearEl.textContent = currentCar.grounded ? 'G' : 'F';
      stateEl.textContent = currentCar.grounded
        ? (Math.abs(currentCar.speed) > 1 ? 'TAXI' : 'READY')
        : (currentCar.vy > 2 ? 'CLIMBING' : currentCar.vy < -2 ? 'DESCENDING' : 'FLYING');
    } else {
      gearEl.textContent = currentCar.speed < -0.3 ? 'R' : 'D';
      stateEl.textContent = (keys.KeyQ || padHeld(1))
        ? 'HANDBRAKE'
        : ((keys.Space || padHeld(0)) && kmh > 2 ? 'TURBO' : (kmh < 1 ? 'IDLING' : 'DRIVING'));
    }
  } else {
    const nearby = findNearbyCar();
    if (nearby) {
      promptEl.classList.remove('hidden');
      promptLabel.textContent = nearby.kind === 'plane' ? 'FLY' : 'DRIVE';
    } else {
      promptEl.classList.add('hidden');
    }
    speedoEl.classList.add('hidden');
  }
  drawMinimap();
}

/* ------------------------------------------------------------------ */
/*  Main loop                                                         */
/* ------------------------------------------------------------------ */

const clock = new THREE.Clock();
camPos.copy(player.cameraTarget).add(new THREE.Vector3(0.1, 2.4, 7));

function frame() {
  requestAnimationFrame(frame);
  pollGamepad();
  const dt = Math.min(clock.getDelta(), 0.05);
  time += dt;

  // keep the background city alive even behind the title screen
  if (started) update(dt);
  else {
    world.playerOnFoot = { x: player.x, z: player.z };
    for (const car of cars) {
      if (car.mode === 'driving') continue;
      car.tickImpact(dt, world);
      if (car.mode === 'traffic' && car.knockTimer <= 0) car.updateTraffic(dt, world);
    }
    for (const plane of planes) {
      if (plane.mode !== 'driving') plane.tickImpact(dt, world);
    }
    peds.update(dt);
    coins.update(dt, time, null);
    updateIdleCamera(dt);
    drawMinimap();
    const focus = player;
    const sx = Math.round(focus.x / 4) * 4;
    const sz = Math.round(focus.z / 4) * 4;
    sun.position.set(sx + 78, 118, sz + 52);
    sun.target.position.set(sx, 0, sz);
    sun.target.updateMatrixWorld();
  }

  // sky follows the camera so the horizon never slides away
  const sky = scene.children.find((o) => o.material && o.material.uniforms && o.material.uniforms.sunDir);
  if (sky) sky.position.set(camera.position.x, 0, camera.position.z);

  renderer.render(scene, camera);
  renderCompass();
}

loadingEl.classList.add('done');
frame();

/* debug handle for tuning in the console */
window.__game = {
  get mode() { return mode; },
  get currentCar() { return currentCar; },
  camera,
  renderer,
  scene,
  sound,
  player,
  cars,
  city,
  peds,
  npcs,
  coins,
  compass: {
    pivot: compassPivot,
    nearestCoin,
    update: updateCompass,
    render: renderCompass,
    get target() { return compassTarget; },
  },
  world,
  pad,
  pollGamepad,
  update,
  start: startGame,
  enterCar,
  exitCar,
  toggleVehicle,
  teleport(x, z, heading = 0) {
    if (mode === 'driving') exitCar();
    player.teleport(x, z, heading);
    camYaw = heading + Math.PI;
  },
  setCam(yaw, pitch, dist) {
    camYaw = yaw;
    camPitch = clamp(pitch, 0.02, 1.32);
    if (dist) camDist = clamp(dist, 2.5, 13);
    lastDragAt = time;
  },
};
