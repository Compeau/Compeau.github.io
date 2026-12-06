import * as THREE from 'three';
import { buildAtmosphere, buildCity, groundHeightAt } from './city.js';
import { spawnParkedCars, spawnTrafficCars, nearestCar, Car } from './cars.js';
import { Pedestrians } from './pedestrians.js';
import { Player } from './player.js';
import { createNpcs } from './npcs.js';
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
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 1200);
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
  new Car(scene, { x: 30.2, z: 46.1, heading: Math.PI / 2, type: 'sedan', color: '#354f72', mode: 'parked' }),
  new Car(scene, { x: 20.5, z: 46.1, heading: Math.PI / 2, type: 'hatch', color: '#c9a26a', mode: 'parked' }),
];
const parked = [];
for (const car of parkedRaw) {
  if (showcase.some((s) => Math.hypot(car.x - s.x, car.z - s.z) < 7.2)) {
    scene.remove(car.group);
  } else {
    parked.push(car);
  }
}
const traffic = spawnTrafficCars(scene, makeRng(8817), 150 - parked.length - showcase.length, [...parked, ...showcase], SPAWN);
const cars = [...parked, ...showcase, ...traffic];

const peds = new Pedestrians(scene, city, 168);
const sound = new Sound();

const world = {
  buildings: city.buildings,
  obstacles: city.obstacles,
  cars,
  playerOnFoot: { x: player.x, z: player.z },
  playerCar: null,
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

world.onImpact = (kind, intensity, source) => {
  const focus = currentCar || player;
  const near = !source || Math.hypot(source.x - focus.x, source.z - focus.z) < 60;
  if (kind === 'car') {
    if (!near) return;
    sound.crash(intensity);
    shake = Math.min(0.45, shake + intensity * 0.012);
  } else if (kind === 'ped') {
    sound.scream(intensity);
    shake = Math.min(0.18, shake + intensity * 0.003);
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
/*  Minimap base                                                      */
/* ------------------------------------------------------------------ */

const mapBase = document.createElement('canvas');
mapBase.width = 320;
mapBase.height = 320;
{
  const ctx = mapBase.getContext('2d');
  const worldToMap = (x, z) => [160 - x * 0.9, 160 - z * 0.9];

  ctx.fillStyle = '#20272d';
  ctx.fillRect(0, 0, 320, 320);

  // soft grid of streets
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  for (let k = -4; k <= 4; k++) {
    ctx.beginPath();
    const p = 160 + k * 52 * 0.9;
    ctx.moveTo(p, 0); ctx.lineTo(p, 320);
    ctx.moveTo(0, p); ctx.lineTo(320, p);
    ctx.stroke();
  }

  for (const b of city.blocks) {
    const [x, y] = worldToMap(b.cx + 19, b.cz + 19);
    const w = 38 * 0.9;
    ctx.fillStyle = '#39434a';
    ctx.beginPath();
    ctx.roundRect(x, y, w, w, 2.5);
    ctx.fill();
  }
  // city limit
  ctx.strokeStyle = 'rgba(255,176,85,0.28)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(160 - 167 * 0.9, 160 - 167 * 0.9, 167 * 0.9 * 2, 167 * 0.9 * 2);
}

function drawMinimap() {
  mapCtx.clearRect(0, 0, 320, 320);
  mapCtx.drawImage(mapBase, 0, 0);
  const toMap = (x, z) => [160 - x * 0.9, 160 - z * 0.9];

  mapCtx.fillStyle = 'rgba(240,240,235,0.4)';
  for (const p of peds.peds) {
    const [x, y] = toMap(p.x, p.z);
    mapCtx.fillRect(x - 1, y - 1, 2, 2);
  }

  for (const car of cars) {
    if (car === currentCar || car.mode === 'npc') continue;
    const [x, y] = toMap(car.x, car.z);
    mapCtx.fillStyle = car.mode === 'traffic' ? 'rgba(220,232,236,0.7)' : 'rgba(165,180,189,0.62)';
    mapCtx.beginPath();
    mapCtx.arc(x, y, car.mode === 'traffic' ? 2.7 : 2.2, 0, Math.PI * 2);
    mapCtx.fill();
  }

  for (const npc of npcs) {
    const [x, y] = toMap(npc.x, npc.z);
    mapCtx.fillStyle = '#ff6050';
    mapCtx.shadowColor = 'rgba(255,80,64,0.9)';
    mapCtx.shadowBlur = 6;
    mapCtx.beginPath();
    mapCtx.arc(x, y, 3.2, 0, Math.PI * 2);
    mapCtx.fill();
    mapCtx.shadowBlur = 0;
  }

  const focus = currentCar || player;
  const [px, py] = toMap(focus.x, focus.z);
  mapCtx.save();
  mapCtx.translate(px, py);
  mapCtx.rotate(-focus.heading);
  mapCtx.fillStyle = '#ffb055';
  mapCtx.shadowColor = 'rgba(255,176,85,0.9)';
  mapCtx.shadowBlur = 8;
  mapCtx.beginPath();
  mapCtx.moveTo(0, -7);
  mapCtx.lineTo(5.2, 5.5);
  mapCtx.lineTo(0, 2.8);
  mapCtx.lineTo(-5.2, 5.5);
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
  if (mode === 'driving') {
    hintEl.innerHTML = '<b>WASD</b> drive <span class="sep">·</span> <b>SPACE</b> handbrake <span class="sep">·</span> <b>H</b> horn <span class="sep">·</span> <b>E</b> get out <span class="sep">·</span> <b>R</b> reset';
    speedoEl.classList.remove('hidden');
  } else {
    hintEl.innerHTML = '<b>WASD</b> walk <span class="sep">·</span> <b>SHIFT</b> run <span class="sep">·</span> <b>SPACE</b> jump <span class="sep">·</span> drag to look <span class="sep">·</span> <b>E</b> drive <span class="sep">·</span> <b>R</b> respawn';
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

/* ------------------------------------------------------------------ */
/*  Enter / exit                                                      */
/* ------------------------------------------------------------------ */

function findNearbyCar() {
  return nearestCar(cars, player.x, player.z, 2.55);
}

function enterCar(car) {
  if (!car || mode !== 'onFoot' || car.mode === 'npc' || car.mode === 'driving') return;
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
  drivePitch = 0.16;
  driveDist = 7.8;
  sound.setDriving(true);
  updateHints();
  toast('YOU HAVE THE WHEEL');
}

function exitCar() {
  if (!currentCar || mode !== 'driving') return;
  const car = currentCar;
  car.mode = 'parked';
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
    currentCar.resetToRoad();
    toast('CAR RESET');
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
  const handled = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  if (handled.includes(e.code)) e.preventDefault();
  keys[e.code] = true;

  if (!started) {
    if (e.code === 'Enter') startGame();
    return;
  }
  if (e.repeat) return;
  if (e.code === 'KeyE') toggleVehicle();
  else if (e.code === 'KeyH' && mode === 'driving') sound.horn();
  else if (e.code === 'Space' && mode === 'onFoot') player.jump();
  else if (e.code === 'KeyR') resetAction();
  else if (e.code === 'KeyM') toast(sound.toggleMute() ? 'SOUND OFF' : 'SOUND ON');
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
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
  if (y < 0.35) return true;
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
  return desiredPos.set(
    target.x + (desired.x - target.x) * t,
    Math.max(0.65, target.y + (desired.y - target.y) * t),
    target.z + (desired.z - target.z) * t
  );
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
    if (!dragging && time - lastDragAt > 1.2) {
      driveYaw = dampAngle(driveYaw, 0, 1.8, dt);
      drivePitch = damp(drivePitch, 0.16, 1.2, dt);
    }
    const angle = car.heading + Math.PI + driveYaw;
    const cp = Math.cos(drivePitch);
    const dist = driveDist + clamp(Math.abs(car.speed) * 0.05, 0, 1.1);
    camTarget.set(
      car.x + Math.sin(car.heading) * clamp(car.speed * 0.035, -0.6, 0.9),
      1.35,
      car.z + Math.cos(car.heading) * clamp(car.speed * 0.035, -0.6, 0.9)
    );
    desiredPos.set(
      camTarget.x + Math.sin(angle) * cp * dist,
      camTarget.y + Math.sin(drivePitch) * dist + 0.55,
      camTarget.z + Math.cos(angle) * cp * dist
    );
    const resolved = resolveCamera(camTarget, desiredPos);
    camPos.lerp(resolved, 1 - Math.exp(-9 * dt));
    camera.position.copy(camPos);
    applyShake();
    camera.lookAt(camTarget.x, camTarget.y + 0.25, camTarget.z);
    fovTarget = 62 + clamp(Math.abs(car.speed) / 30, 0, 1) * 10;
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

function update(dt) {
  shake = Math.max(0, shake - dt * 2.4);
  const shift = !!(keys.ShiftLeft || keys.ShiftRight);
  world.playerOnFoot = mode === 'onFoot' ? { x: player.x, z: player.z } : null;

  if (mode === 'onFoot') {
    let ix = 0;
    let iz = 0;
    if (keys.KeyW || keys.ArrowUp) iz += 1;
    if (keys.KeyS || keys.ArrowDown) iz -= 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;

    const fx = -Math.sin(camYaw);
    const fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw);
    const rz = -Math.sin(camYaw);
    const mx = fx * iz + rx * ix;
    const mz = fz * iz + rz * ix;
    player.update(dt, mx, mz, shift, world);
  } else if (mode === 'driving' && currentCar) {
    const throttle = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const steer = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const handbrake = !!keys.Space;
    currentCar.updatePlayer(dt, { throttle, steer, handbrake }, world);
  }

  for (const npc of npcs) npc.update(dt, world);

  for (const car of cars) {
    if (car.mode === 'driving') continue;
    car.tickImpact(dt, world);
    if (car.mode === 'traffic' && car.knockTimer <= 0) car.updateTraffic(dt, world);
  }

  peds.hitTest(currentCar);
  peds.update(dt);

  // shadow camera follows the action
  const focus = currentCar || player;
  const sx = Math.round(focus.x / 4) * 4;
  const sz = Math.round(focus.z / 4) * 4;
  sun.position.set(sx + 78, 118, sz + 52);
  sun.target.position.set(sx, 0, sz);
  sun.target.updateMatrixWorld();

  updateCamera(dt);
  updateHud();

  const carSpeed = currentCar ? currentCar.speed : 0;
  const throttle = currentCar
    ? (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0)
    : 0;
  sound.update(carSpeed, throttle);
}

function updateHud() {
  if (mode === 'driving' && currentCar) {
    promptEl.classList.remove('hidden');
    promptLabel.textContent = 'GET OUT';
    const kmh = Math.round(Math.abs(currentCar.speed) * 3.6);
    speedVal.textContent = String(kmh);
    speedFill.style.width = `${clamp(kmh / 110, 0, 1) * 100}%`;
    gearEl.textContent = currentCar.speed < -0.3 ? 'R' : 'D';
    stateEl.textContent = keys.Space ? 'HANDBRAKE' : (kmh < 1 ? 'IDLING' : 'DRIVING');
  } else {
    const nearby = findNearbyCar();
    if (nearby) {
      promptEl.classList.remove('hidden');
      promptLabel.textContent = 'DRIVE';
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
    peds.update(dt);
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
}

loadingEl.classList.add('done');
frame();

/* debug handle for tuning in the console */
window.__game = {
  get mode() { return mode; },
  get currentCar() { return currentCar; },
  player,
  cars,
  city,
  peds,
  npcs,
  world,
  start: startGame,
  enterCar,
  exitCar,
  toggleVehicle,
  teleport(x, z, heading = 0) {
    if (mode === 'driving') exitCar();
    player.teleport(x, z, heading);
    camYaw = heading + Math.PI;
  },
};
