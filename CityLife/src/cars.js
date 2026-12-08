import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import {
  clamp, damp, wrapPi, headingTo, makeObb, obbOverlap, obbCircleOverlap, obbDistance, obbRadius,
} from './utils.js';
import {
  groundHeightAt, CITY, isParkBlock, isGroveBlock, isAirportBlock, isBlockedRoadNode, nearestOpenNode,
  inDistrictCore,
} from './city.js';

export const TRAFFIC_DIRS = [
  { x: 0, z: 1, angle: 0, lx: 2.9, lz: 0 },      // north
  { x: 1, z: 0, angle: Math.PI / 2, lx: 0, lz: -2.9 }, // east
  { x: 0, z: -1, angle: Math.PI, lx: -2.9, lz: 0 },   // south
  { x: -1, z: 0, angle: -Math.PI / 2, lx: 0, lz: 2.9 }, // west
];

/* Traffic junctions are single-file: a car claims the node it is about to
   cross and holds it until it is clear on the far side. This stops four
   directions piling into the same box and freezing each other. */
const intersectionClaims = new Map();
const CLAIM_KEY = (i, j) => `${i},${j}`;
const APPROACH = 18;   // start planning / asking for the node this far out
const STOP_LINE = 11.5; // stop line before the junction box
const INSIDE = 7.0;     // closer than this and the car is committed

let carSerial = 0;

const SPECS = {
  sedan: { L: 4.55, W: 1.86, bodyH: 0.60, cabH: 0.47, cabL: 0.44, cabZ: -0.05, wheel: 0.35 },
  hatch: { L: 4.05, W: 1.79, bodyH: 0.57, cabH: 0.51, cabL: 0.53, cabZ: -0.11, wheel: 0.33 },
  sport: { L: 4.35, W: 1.94, bodyH: 0.50, cabH: 0.39, cabL: 0.41, cabZ: -0.04, wheel: 0.34 },
  sports: { L: 4.45, W: 1.88, bodyH: 0.52, cabH: 0.42, cabL: 0.43, cabZ: -0.05, wheel: 0.34 }, // convertible
  van:   { L: 5.05, W: 2.02, bodyH: 1.00, cabH: 0.58, cabL: 0.56, cabZ: 0.02, wheel: 0.38 },
  taxi:  { L: 4.55, W: 1.86, bodyH: 0.60, cabH: 0.47, cabL: 0.44, cabZ: -0.05, wheel: 0.35 },
};

const BODY_COLORS = [
  '#c8ccce', '#e9e7e0', '#2a2e33', '#5d666d', '#9a2d2d', '#2d4f7a',
  '#3f6b52', '#c9a26a', '#bd5a2f', '#7a8b99', '#d8d2c2', '#4b3a56',
  '#365b63', '#8e9294', '#b33a3a',
];

let carMaterial = null;
function getCarMaterial() {
  if (!carMaterial) {
    carMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, metalness: 0.28, roughness: 0.38,
      envMapIntensity: 0.9,
    });
  }
  return carMaterial;
}

function paintGeo(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function box(w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return paintGeo(g, color);
}

function wheelGeo(x, z, r, width) {
  const tire = new THREE.CylinderGeometry(r, r, width, 12);
  tire.rotateZ(Math.PI / 2);
  tire.translate(x, r, z);
  paintGeo(tire, '#16181a');

  const hub = new THREE.CylinderGeometry(r * 0.55, r * 0.55, width + 0.035, 10);
  hub.rotateZ(Math.PI / 2);
  hub.translate(x, r, z);
  paintGeo(hub, '#9ba0a3');

  return [tire, hub];
}

export function createCarMesh(type, bodyColor) {
  const s = SPECS[type] || SPECS.sedan;
  const W = s.W, L = s.L;
  const bottom = 0.43;
  const bodyTop = bottom + s.bodyH;
  const cabW = W * 0.83;
  const cabL = L * s.cabL;
  const cabBottom = bodyTop - 0.035;
  const cabTop = cabBottom + s.cabH;
  const roofY = cabTop + 0.035;
  const glass = '#18222d';
  const trim = '#23262a';
  const geos = [];

  // main body + hood/trunk mass
  geos.push(box(W, s.bodyH, L, 0, bottom + s.bodyH / 2, 0, bodyColor));
  geos.push(box(W * 0.97, 0.11, L * 0.98, 0, bodyTop + 0.02, 0, bodyColor));
  geos.push(box(W * 0.94, 0.09, L * 0.86, 0, bottom + 0.16, 0, trim));

  // cabin glass and roof
  geos.push(box(cabW, s.cabH, cabL, 0, cabBottom + s.cabH / 2, L * s.cabZ, glass));
  if (type !== 'sports') {
    geos.push(box(cabW * 0.92, 0.07, cabL * 0.92, 0, roofY, L * s.cabZ, bodyColor));
  }
  // pillars
  geos.push(box(0.07, s.cabH, 0.18, cabW / 2 - 0.01, cabBottom + s.cabH / 2, L * s.cabZ + cabL / 2 - 0.05, bodyColor));
  geos.push(box(0.07, s.cabH, 0.18, -cabW / 2 + 0.01, cabBottom + s.cabH / 2, L * s.cabZ + cabL / 2 - 0.05, bodyColor));
  geos.push(box(0.07, s.cabH, 0.18, cabW / 2 - 0.01, cabBottom + s.cabH / 2, L * s.cabZ - cabL / 2 + 0.05, bodyColor));
  geos.push(box(0.07, s.cabH, 0.18, -cabW / 2 + 0.01, cabBottom + s.cabH / 2, L * s.cabZ - cabL / 2 + 0.05, bodyColor));

  // bumpers
  geos.push(box(W * 0.99, 0.17, 0.16, 0, bottom + 0.1, L / 2 + 0.02, trim));
  geos.push(box(W * 0.99, 0.17, 0.16, 0, bottom + 0.1, -L / 2 - 0.02, trim));
  // side mirrors
  geos.push(box(0.14, 0.10, 0.2, W / 2 + 0.05, cabBottom + 0.12, L * s.cabZ + cabL / 2 - 0.18, bodyColor));
  geos.push(box(0.14, 0.10, 0.2, -W / 2 - 0.05, cabBottom + 0.12, L * s.cabZ + cabL / 2 - 0.18, bodyColor));

  // lights
  const lightY = bottom + s.bodyH * 0.62;
  const lightZ = L / 2 + 0.035;
  geos.push(box(0.34, 0.12, 0.06, W * 0.31, lightY, lightZ, '#fff2c4'));
  geos.push(box(0.34, 0.12, 0.06, -W * 0.31, lightY, lightZ, '#fff2c4'));
  geos.push(box(0.3, 0.12, 0.06, W * 0.31, lightY, -lightZ, '#e63628'));
  geos.push(box(0.3, 0.12, 0.06, -W * 0.31, lightY, -lightZ, '#e63628'));
  // plates
  geos.push(box(0.44, 0.12, 0.02, 0, bottom + 0.17, L / 2 + 0.11, '#e8e6dc'));
  geos.push(box(0.44, 0.12, 0.02, 0, bottom + 0.17, -L / 2 - 0.11, '#e8e6dc'));

  // wheels
  const wheelZ = L * 0.31;
  const wheelX = W / 2 - 0.04;
  for (const wz of [wheelZ, -wheelZ]) {
    for (const wx of [wheelX, -wheelX]) {
      geos.push(...wheelGeo(wx, wz, s.wheel, 0.25));
    }
  }

  if (type === 'taxi') {
    geos.push(box(0.56, 0.17, 0.3, 0, roofY + 0.16, L * s.cabZ, '#fff0b5'));
    geos.push(box(W + 0.015, 0.06, L * 0.72, 0, bottom + s.bodyH - 0.18, 0, '#2b2b2b'));
  }
  if (type === 'van') {
    geos.push(box(W * 0.86, 0.06, L * 0.34, 0, roofY + 0.1, -L * 0.18, '#9a9d9c'));
  }
  if (type === 'sports') {
    // Convertible: a low fabric roof that stays inside the cabin footprint.
    // The old tapered cylinder stuck up through the body and produced
    // stray polygons.
    geos.push(box(cabW * 0.94, 0.11, cabL * 0.94, 0, roofY + 0.02, L * s.cabZ, '#d9d3c6'));
    geos.push(box(cabW * 0.86, 0.05, cabL * 0.84, 0, roofY + 0.1, L * s.cabZ, '#c4beb1'));
  }

  const geo = mergeGeometries(geos, false);
  const mesh = new THREE.Mesh(geo, getCarMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  return { mesh, halfW: W / 2, halfL: L / 2 };
}

function lanePoint(i, j, dir) {
  const d = TRAFFIC_DIRS[dir];
  return { x: i * CITY.pitch + d.lx, z: j * CITY.pitch + d.lz };
}

/** True when the first stretch of a junction's exit lane is free enough. */
function exitLaneClear(car, nodeI, nodeJ, exitDir, world) {
  const d = TRAFFIC_DIRS[exitDir];
  const baseX = nodeI * CITY.pitch + d.lx;
  const baseZ = nodeJ * CITY.pitch + d.lz;
  const ex = d.x;
  const ez = d.z;
  for (const other of world.cars) {
    if (other === car) continue;
    const dx = other.x - baseX;
    const dz = other.z - baseZ;
    if (Math.abs(dx) > 19 || Math.abs(dz) > 19) continue;
    const along = dx * ex + dz * ez;
    if (along < 1.5 || along > 15) continue;
    const side = dz * ex - dx * ez;
    if (Math.abs(side) < 2.7) return false;
  }
  return true;
}

export class Car {
  constructor(scene, { x, z, heading, type, color, mode = 'parked' }) {
    this.scene = scene;
    this.kind = 'car';
    this.type = type;
    this.color = color;
    const { mesh, halfW, halfL } = createCarMesh(type, color);
    this.group = new THREE.Group();
    this.group.add(mesh);
    this.body = mesh;
    scene.add(this.group);

    this.x = x;
    this.z = z;
    this.heading = heading;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.steer = 0;
    this.halfW = halfW;
    this.halfL = halfL;
    this.mode = mode;
    this.roll = 0;
    this.pitch = 0;
    this.npcDriver = null;
    this.npcTarget = null;

    // knockback physics used when another car rams us
    this.knockTimer = 0;
    this.knockVx = 0;
    this.knockVz = 0;
    this.knockSpin = 0;
    this.hitCooldown = 0;
    this.hopY = 0;
    this.hopVy = 0;
    this.prevX = x;
    this.prevZ = z;

    this.dir = 0;
    this.nodeI = 0;
    this.nodeJ = 0;
    this.targetX = x;
    this.targetZ = z;
    this.baseSpeed = 9;

    this.serial = ++carSerial;
    this.claim = null;
    this.pending = null;
    this.stuckTime = 0;
    this.claimCooldown = 0;

    this.sync();
  }

  sync() {
    this.group.position.set(
      this.x,
      groundHeightAt(this.x, this.z) + 0.015 + this.hopY,
      this.z
    );
    this.group.rotation.y = this.heading;

    // Fit the body to the slope of the road under the wheels.
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const front = groundHeightAt(this.x + fx * this.halfL, this.z + fz * this.halfL);
    const back = groundHeightAt(this.x - fx * this.halfL, this.z - fz * this.halfL);
    const slope = clamp(Math.atan2(front - back, this.halfL * 2), -0.42, 0.42);

    this.body.rotation.z = this.roll;
    this.body.rotation.x = this.pitch - slope;
  }

  setPose(x, z, heading) {
    this.releaseClaim();
    this.pending = null;
    this.claimCooldown = 0;
    this.stuckTime = 0;
    this.x = x;
    this.z = z;
    this.prevX = x;
    this.prevZ = z;
    this.heading = heading;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.knockTimer = 0;
    this.knockVx = 0;
    this.knockVz = 0;
    this.knockSpin = 0;
    this.hopY = 0;
    this.hopVy = 0;
    this.sync();
  }

  get obb() {
    return makeObb(this.x, this.z, this.heading, this.halfW, this.halfL);
  }

  /* ---------------------------------------------------------------- */
  updateTraffic(dt, world) {
    if (this.mode !== 'traffic') {
      this.releaseClaim();
      return;
    }

    this.claimCooldown = Math.max(0, this.claimCooldown - dt);

    const dxT = this.targetX - this.x;
    const dzT = this.targetZ - this.z;
    const distT = Math.hypot(dxT, dzT);

    let wanted = this.baseSpeed;
    if (distT < 21) wanted = Math.min(wanted, 4.4 + distT * 0.16);

    // keep distance from things ahead
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const rx = Math.cos(this.heading);
    const rz = -Math.sin(this.heading);

    if (world.playerOnFoot) {
      const px = world.playerOnFoot.x - this.x;
      const pz = world.playerOnFoot.z - this.z;
      const ahead = px * fx + pz * fz;
      const side = px * rx + pz * rz;
      if (ahead > 0 && ahead < 10 && Math.abs(side) < 1.7) wanted = 0;
    }

    let nearestAhead = Infinity;
    for (const other of world.cars) {
      if (other === this) continue;
      const dx = other.x - this.x;
      const dz = other.z - this.z;
      if (Math.abs(dx) > 14 || Math.abs(dz) > 14) continue;
      const ahead = dx * fx + dz * fz;
      if (ahead <= 0.5) continue;
      const side = dx * rx + dz * rz;

      // Only queue behind traffic that is travelling our way. Oncoming or
      // crossing cars are handled by the junction claim; treating them as
      // obstacles makes two cars meet nose-to-nose and freeze forever.
      if (other.mode !== 'parked') {
        const dot = fx * Math.sin(other.heading) + fz * Math.cos(other.heading);
        if (dot < 0.35) continue;
      }

      const clearance = other.mode === 'parked' ? 1.3 : 2.5;
      if (ahead < 13 && Math.abs(side) < clearance) {
        if (ahead < nearestAhead) nearestAhead = ahead;
        const stopGap = other.mode === 'parked' ? 2.6 : 5.2;
        const free = ahead - stopGap;
        wanted = Math.min(wanted, free <= 0 ? 0 : free * 1.55);
      }
    }

    // --- Junction right-of-way -------------------------------------
    const nodeX = this.nodeI * CITY.pitch;
    const nodeZ = this.nodeJ * CITY.pitch;
    const lane = TRAFFIC_DIRS[this.dir];
    // Positive while still approaching, negative once past the node.
    const along = (nodeX - this.x) * lane.x + (nodeZ - this.z) * lane.z;
    const nodeKey = CLAIM_KEY(this.nodeI, this.nodeJ);

    // A car stuck behind the queue leader gains nothing from holding the
    // junction and would only starve the cross street.
    if (this.claim && this.claim.key === nodeKey && along > INSIDE && nearestAhead < 8) {
      this.releaseClaim();
    }

    if (!this.pending && along > -4 && along < APPROACH) {
      this.pending = this.planNext(world);
    }

    if (along > -4 && along < APPROACH + 2) {
      if (this.claimCooldown <= 0 && intersectionClaims.get(nodeKey) !== this) {
        this.acquireClaim();
      }

      if (intersectionClaims.get(nodeKey) === this && this.pending && along > INSIDE) {
        if (!exitLaneClear(this, this.nodeI, this.nodeJ, this.pending.dir, world)) {
          this.releaseClaim();
          this.claimCooldown = 0.9 + Math.random() * 0.6;
        }
      }

      if (intersectionClaims.get(nodeKey) !== this && along > INSIDE) {
        // Hold at the stop line until the box is ours.
        wanted = Math.min(wanted, Math.max(0, (along - STOP_LINE) * 1.5));
      }
    }

    // Always crawl clear once the nose is in the box, even if traffic is
    // backed up on the far side. Traffic cars do not physically collide,
    // so a slow overlap is preferable to a permanent four-way lock.
    if (this.claim) {
      const cdx = this.claim.nodeX - this.x;
      const cdz = this.claim.nodeZ - this.z;
      const cDist = Math.hypot(cdx, cdz);
      const cToward = cdx * Math.sin(this.heading) + cdz * Math.cos(this.heading);
      if (cDist < 12 && cToward < 0 && nearestAhead > 2.6 && wanted < 3.0) {
        wanted = 3.0;
      }
    }

    if (along < INSIDE && along > -2.5 && nearestAhead > 4.0 && wanted < 2.4) {
      wanted = 2.4;
    }

    const blocked = wanted < 0.2 && Math.abs(this.speed) < 0.5;
    this.stuckTime = blocked ? this.stuckTime + dt : 0;

    if (this.speed < wanted) this.speed = Math.min(wanted, this.speed + 4.2 * dt);
    else this.speed = Math.max(wanted, this.speed - 13 * dt);

    const desired = headingTo(this.x, this.z, this.targetX, this.targetZ);
    const diff = wrapPi(desired - this.heading);
    const maxTurn = (1.1 + 3.2 / (this.speed + 1.2)) * dt;
    this.heading += clamp(diff, -maxTurn, maxTurn);

    this.x += Math.sin(this.heading) * this.speed * dt;
    this.z += Math.cos(this.heading) * this.speed * dt;
    this.roll = damp(this.roll, clamp(diff, -1, 1) * 0.035 * clamp(this.speed / 10, 0, 1), 4, dt);

    if (distT < 4.4) {
      this.applyRoute(this.pending || this.planNext(world));
      this.pending = null;
    }

    this.trimClaim();
    this.sync();
  }

  /* Pick the next road at the node, without committing to it yet. */
  planNext(world) {
    const straight = this.dir;
    const right = (this.dir + 1) % 4;
    const left = (this.dir + 3) % 4;
    const options = [];
    const push = (dir, weight) => {
      const ni = this.nodeI + TRAFFIC_DIRS[dir].x;
      const nj = this.nodeJ + TRAFFIC_DIRS[dir].z;
      if (ni < CITY.nodeMin || ni > CITY.nodeMax || nj < CITY.nodeMin || nj > CITY.nodeMax) return;
      if (isBlockedRoadNode(ni, nj) || isBlockedRoadNode(this.nodeI, this.nodeJ)) return;
      options.push({ dir, ni, nj, weight });
    };
    push(straight, 0.56);
    push(right, 0.25);
    push(left, 0.19);

    if (!options.length) {
      const back = (this.dir + 2) % 4;
      const ni = clamp(this.nodeI + TRAFFIC_DIRS[back].x, CITY.nodeMin, CITY.nodeMax);
      const nj = clamp(this.nodeJ + TRAFFIC_DIRS[back].z, CITY.nodeMin, CITY.nodeMax);
      const open = nearestOpenNode(ni, nj);
      return { dir: back, ni: open.i, nj: open.j };
    }

    // Skip exits that are already queued solid, so cars spread out instead of
    // all feeding into the same jammed street.
    if (world) {
      const clear = options.filter(o => exitLaneClear(this, this.nodeI, this.nodeJ, o.dir, world));
      if (clear.length && clear.length < options.length) {
        options.length = 0;
        for (const o of clear) options.push(o);
      }
    }

    let total = options.reduce((s, o) => s + o.weight, 0);
    let r = Math.random() * total;
    let chosen = options[0];
    for (const o of options) {
      r -= o.weight;
      if (r <= 0) { chosen = o; break; }
    }
    return chosen;
  }

  applyRoute(choice) {
    this.dir = choice.dir;
    this.nodeI = choice.ni;
    this.nodeJ = choice.nj;
    const p = lanePoint(this.nodeI, this.nodeJ, this.dir);
    this.targetX = p.x;
    this.targetZ = p.z;
  }

  acquireClaim() {
    const key = CLAIM_KEY(this.nodeI, this.nodeJ);
    const nodeX = this.nodeI * CITY.pitch;
    const nodeZ = this.nodeJ * CITY.pitch;
    // Drop the previous junction before taking the next one, otherwise a
    // stale entry keeps an empty box reserved while we drive to the next.
    if (this.claim && this.claim.key !== key) this.releaseClaim();
    const owner = intersectionClaims.get(key);
    if (owner && owner !== this && owner.mode === 'traffic') {
      const ownerDist = Math.hypot(owner.x - nodeX, owner.z - nodeZ);
      if (ownerDist < 26) {
        const myDist = Math.hypot(this.x - nodeX, this.z - nodeZ);
        const ownerInside = ownerDist < INSIDE;
        // A jammed car that has not entered yet forfeits its claim.
        const ownerStuck = owner.stuckTime > 3 && !ownerInside;
        if (!ownerStuck && (ownerInside || myDist > ownerDist - 3)) return false;
      }
    }
    intersectionClaims.set(key, this);
    this.claim = { key, nodeX, nodeZ };
    return true;
  }

  releaseClaim() {
    if (this.claim && intersectionClaims.get(this.claim.key) === this) {
      intersectionClaims.delete(this.claim.key);
    }
    this.claim = null;
  }

  trimClaim() {
    if (!this.claim) return;
    const c = this.claim;
    if (intersectionClaims.get(c.key) !== this) {
      this.claim = null;
      return;
    }
    const dx = c.nodeX - this.x;
    const dz = c.nodeZ - this.z;
    const dist = Math.hypot(dx, dz);
    const toward = dx * Math.sin(this.heading) + dz * Math.cos(this.heading);
    if (dist > 26 || toward < -7.5) this.releaseClaim();
  }

  /* ---------------------------------------------------------------- */
  updatePlayer(dt, input, world) {
    if (this.mode !== 'driving' && this.mode !== 'npc') return;

    this.prevX = this.x;
    this.prevZ = this.z;

    const throttle = input.throttle;
    const targetSteer = input.steer;
    const handbrake = input.handbrake;
    const turbo = !!input.turbo && this.mode === 'driving';

    this.steer = damp(this.steer, targetSteer, 7.5, dt);

    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const rx = Math.cos(this.heading);
    const rz = -Math.sin(this.heading);
    let vForward = this.vx * fx + this.vz * fz;
    let vSide = this.vx * rx + this.vz * rz;

    // engine / brakes
    if (throttle > 0) {
      const force = vForward < 0
        ? 18
        : turbo
          ? 34 * (1 - clamp(vForward / 75, 0, 0.82))
          : 11.5 * (1 - clamp(vForward / 30, 0, 0.86));
      this.vx += fx * force * dt;
      this.vz += fz * force * dt;
    } else if (throttle < 0) {
      if (vForward > 0.7) {
        this.vx -= fx * 20 * dt;
        this.vz -= fz * 20 * dt;
      } else {
        const force = vForward > -7 ? 7 : 0;
        this.vx -= fx * force * dt;
        this.vz -= fz * force * dt;
      }
    }

    // drag
    const drag = handbrake ? 1.45 : turbo && throttle > 0 ? 0.34 : 0.42;
    const dragFactor = Math.exp(-drag * dt);
    this.vx *= dragFactor;
    this.vz *= dragFactor;

    // lateral grip (handbrake lets the rear slide)
    vForward = this.vx * fx + this.vz * fz;
    vSide = this.vx * rx + this.vz * rz;
    const grip = handbrake ? 1.1 : 7.2;
    vSide *= Math.exp(-grip * dt);
    this.vx = fx * vForward + rx * vSide;
    this.vz = fz * vForward + rz * vSide;

    // cap speed
    const maxForward = turbo ? 58 : 30;
    const maxReverse = 8;
    vForward = this.vx * fx + this.vz * fz;
    if (vForward > maxForward) {
      const over = vForward - maxForward;
      this.vx -= fx * over; this.vz -= fz * over;
    } else if (vForward < -maxReverse) {
      const over = vForward + maxReverse;
      this.vx -= fx * over; this.vz -= fz * over;
    }

    // steering
    vForward = this.vx * fx + this.vz * fz;
    const dirSign = vForward < -0.2 ? -1 : 1;
    const speedAbs = Math.abs(vForward);
    const yawRate = -this.steer * 2.6 * clamp(speedAbs / 2.5, 0, 1) / (1 + speedAbs * 0.075) * dirSign;
    const oldHeading = this.heading;
    this.heading += yawRate * dt;
    if (this.collidesAt(this.x, this.z, this.heading, world, true)) {
      this.heading = oldHeading;
      this.vx *= 0.7;
      this.vz *= 0.7;
    }

    // integrate with axis-separated collision (cars are handled as impacts below)
    const oldX = this.x;
    const oldZ = this.z;
    this.x += this.vx * dt;
    if (this.collidesAt(this.x, this.z, this.heading, world, true)) {
      this.x = oldX;
      this.vx *= -0.12;
    }
    this.z += this.vz * dt;
    if (this.collidesAt(this.x, this.z, this.heading, world, true)) {
      this.z = oldZ;
      this.vz *= -0.12;
    }

    const edge = CITY.limit - 2;
    this.x = clamp(this.x, -edge, edge);
    this.z = clamp(this.z, -edge, edge);

    this.resolveCarImpacts(world);
    this.resolvePropImpacts(world);

    vForward = this.vx * fx + this.vz * fz;
    this.speed = vForward;

    const lean = clamp(this.steer * speedAbs * 0.012, -0.07, 0.07);
    this.roll = damp(this.roll, -lean, 5, dt);
    const accelPitch = throttle > 0 ? -0.012 : throttle < 0 ? 0.016 : 0;
    this.pitch = damp(this.pitch, accelPitch * clamp(speedAbs / 8, 0, 1), 4, dt);
    this.sync();
  }

  /* ---------------------------------------------------------------- */
  /*  Impact physics                                                    */
  /* ---------------------------------------------------------------- */

  /** Shove any car the player is touching. The faster the hit, the harder
   *  the other car is launched (and the more the player's car is slowed). */
  resolveCarImpacts(world) {
    const me = this.obb;
    for (const other of world.cars) {
      if (other === this || other.mode === 'driving') continue;
      if (Math.abs(other.x - this.x) > 9 || Math.abs(other.z - this.z) > 9) continue;
      if (!obbOverlap(me, other.obb)) continue;

      let nx = other.x - this.x;
      let nz = other.z - this.z;
      const dist = Math.hypot(nx, nz);
      if (dist > 1e-4) { nx /= dist; nz /= dist; }
      else { nx = Math.sin(this.heading); nz = Math.cos(this.heading); }

      // push the struck car out of the player's body
      const axis = { x: nx, z: nz };
      const extent = obbRadius(me, axis) + obbRadius(other.obb, axis);
      const depth = extent - dist;
      if (depth > 0) {
        other.x += nx * (depth + 0.03);
        other.z += nz * (depth + 0.03);
      }

      if (other.hitCooldown <= 0) {
        const closing = this.vx * nx + this.vz * nz;
        if (closing > 0.45) {
          const impact = clamp(closing, 0, 32);
          const punch = impact * 1.18 + 2.4;
          other.knockVx = nx * punch + this.vx * 0.14;
          other.knockVz = nz * punch + this.vz * 0.14;
          other.knockSpin = (Math.random() * 2 - 1) * (0.7 + impact * 0.09);
          other.knockTimer = Math.max(other.knockTimer, 1.0 + impact * 0.05);
          other.hopVy = Math.max(other.hopVy, Math.min(6.4, 1.3 + impact * 0.22));
          other.hitCooldown = 0.32;
          other.roll = (Math.random() * 2 - 1) * 0.05;
          other.pitch = -0.07;

          // energy transfer: the player's car loses a bit of speed
          this.vx *= 0.88;
          this.vz *= 0.88;

          world.onImpact?.('car', impact, this);
        }
      }

      other.sync();
    }
  }

  /** Drive through (and knock over) trees and street lamps at speed. */
  resolvePropImpacts(world) {
    const speed = Math.hypot(this.vx, this.vz);
    if (speed < 5.5) return;
    const me = this.obb;
    for (const o of world.obstacles) {
      if (!o.breakable || o.dead) continue;
      if (Math.abs(o.x - this.x) > 7 || Math.abs(o.z - this.z) > 7) continue;
      if (!obbCircleOverlap(me, o.x, o.z, o.r + 0.25)) continue;
      const dx = this.vx / (speed || 1);
      const dz = this.vz / (speed || 1);
      if (world.breakProp?.(o, dx, dz, speed)) {
        // A small speed penalty keeps ploughing through furniture weighty.
        this.vx *= 0.955;
        this.vz *= 0.955;
      }
    }
  }

  /** Run a knocked car's slide/hop until it settles or rejoins traffic. */
  tickImpact(dt, world) {
    if (this.hitCooldown > 0) this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    if (this.knockTimer <= 0) return;

    this.knockTimer -= dt;

    this.heading += this.knockSpin * dt;
    this.knockSpin *= Math.exp(-1.8 * dt);

    this.hopVy -= 26 * dt;
    this.hopY += this.hopVy * dt;
    if (this.hopY <= 0) {
      this.hopY = 0;
      if (this.hopVy < 0) this.hopVy = 0;
    }

    const drag = Math.exp(-2.15 * dt);
    this.knockVx *= drag;
    this.knockVz *= drag;

    const ox = this.x;
    const oz = this.z;
    this.x += this.knockVx * dt;
    this.z += this.knockVz * dt;
    if (this.collidesAt(this.x, this.z, this.heading, world)) {
      this.x = ox;
      this.z = oz;
      this.knockVx *= -0.38;
      this.knockVz *= -0.38;
      this.knockSpin *= -0.5;
    }
    const edge = CITY.limit - 2;
    this.x = clamp(this.x, -edge, edge);
    this.z = clamp(this.z, -edge, edge);

    this.roll = damp(this.roll, 0, 4, dt);
    this.pitch = damp(this.pitch, 0, 4, dt);
    this.sync();

    if (this.knockTimer <= 0) {
      this.knockTimer = 0;
      this.knockVx = 0;
      this.knockVz = 0;
      this.knockSpin = 0;
      this.hopY = 0;
      this.hopVy = 0;
      this.roll = 0;
      this.pitch = 0;
      if (this.mode === 'traffic') this.resumeTraffic();
      else this.sync();
    }
  }

  /** Snap a knocked traffic car back onto the nearest lane. */
  resumeTraffic() {
    this.releaseClaim();
    this.pending = null;
    this.claimCooldown = 0;
    this.stuckTime = 0;
    let best = 0;
    let bestDiff = Infinity;
    for (let d = 0; d < 4; d++) {
      const diff = Math.abs(wrapPi(TRAFFIC_DIRS[d].angle - this.heading));
      if (diff < bestDiff) { bestDiff = diff; best = d; }
    }
    const d = TRAFFIC_DIRS[best];
    this.dir = best;

    if (d.x === 0) {
      const i = clamp(Math.round((this.x - d.lx) / CITY.pitch), CITY.nodeMin, CITY.nodeMax);
      let j = Math.round((this.z - d.lz) / CITY.pitch) + (d.z > 0 ? 1 : -1);
      j = clamp(j, CITY.nodeMin, CITY.nodeMax);
      this.nodeI = i;
      this.nodeJ = j;
    } else {
      const j = clamp(Math.round((this.z - d.lz) / CITY.pitch), CITY.nodeMin, CITY.nodeMax);
      let i = Math.round((this.x - d.lx) / CITY.pitch) + (d.x > 0 ? 1 : -1);
      i = clamp(i, CITY.nodeMin, CITY.nodeMax);
      this.nodeI = i;
      this.nodeJ = j;
    }

    const open = nearestOpenNode(this.nodeI, this.nodeJ);
    this.nodeI = open.i;
    this.nodeJ = open.j;

    const p = lanePoint(this.nodeI, this.nodeJ, best);
    this.targetX = p.x;
    this.targetZ = p.z;
    if (Math.hypot(p.x - this.x, p.z - this.z) < 2.5) {
      this.targetX = this.x + d.x * CITY.pitch;
      this.targetZ = this.z + d.z * CITY.pitch;
    }
    this.heading = Math.atan2(this.targetX - this.x, this.targetZ - this.z);
    this.speed = 0;
    this.sync();
  }

  collidesAt(x, z, heading, world, ignoreCars = false) {
    const edge = CITY.limit - 0.5;
    if (Math.abs(x) > edge || Math.abs(z) > edge) return true;
    const me = makeObb(x, z, heading, this.halfW, this.halfL);

    for (const b of world.buildings) {
      if (x + 10 < b.minX || x - 10 > b.maxX || z + 10 < b.minZ || z - 10 > b.maxZ) continue;
      const box = makeObb(
        (b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, 0,
        (b.maxX - b.minX) / 2, (b.maxZ - b.minZ) / 2
      );
      if (obbOverlap(me, box)) return true;
    }

    if (!ignoreCars) {
      for (const other of world.cars) {
        if (other === this || other.mode === 'driving') continue;
        if (Math.abs(other.x - x) > 6 || Math.abs(other.z - z) > 6) continue;
        if (obbOverlap(me, other.obb)) return true;
      }
    }

    const breakSpeed = Math.hypot(this.vx, this.vz);
    for (const o of world.obstacles) {
      if (o.dead) continue;
      if (Math.abs(o.x - x) > 4 || Math.abs(o.z - z) > 4) continue;
      // Trees and lamps get flattened above a certain speed instead of
      // stopping the car dead.
      if (o.breakable && breakSpeed > 5.5) continue;
      if (obbCircleOverlap(me, o.x, o.z, o.r + 0.05)) return true;
    }
    return false;
  }

  resetToRoad() {
    this.releaseClaim();
    this.pending = null;
    this.claimCooldown = 0;
    this.stuckTime = 0;
    const rx = Math.round(this.x / CITY.pitch) * CITY.pitch;
    const rz = Math.round(this.z / CITY.pitch) * CITY.pitch;
    if (Math.abs(this.x - rx) <= Math.abs(this.z - rz)) {
      const north = Math.cos(this.heading) >= 0;
      this.x = rx + (north ? 2.9 : -2.9);
      this.heading = north ? 0 : Math.PI;
    } else {
      const east = Math.sin(this.heading) >= 0;
      this.z = rz + (east ? -2.9 : 2.9);
      this.heading = east ? Math.PI / 2 : -Math.PI / 2;
    }
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.steer = 0;
    this.roll = 0;
    this.pitch = 0;
    this.knockTimer = 0;
    this.knockVx = 0;
    this.knockVz = 0;
    this.knockSpin = 0;
    this.hopY = 0;
    this.hopVy = 0;
    this.sync();
  }
}

/* ------------------------------------------------------------------ */
/*  Spawning                                                          */
/* ------------------------------------------------------------------ */

export function spawnParkedCars(scene, rng, blocks, avoid) {
  const cars = [];
  const types = ['sedan', 'sedan', 'sedan', 'hatch', 'hatch', 'sport', 'sports', 'van', 'taxi'];

  for (const block of blocks) {
    // Parkland, woodland and the airport apron have no street parking.
    if (isParkBlock(block.bi, block.bj) || isGroveBlock(block.bi, block.bj) ||
        isAirportBlock(block.bi, block.bj)) continue;
    const edges = [];
    const edgeCount = rng.chance(0.7) ? 1 : 2;
    const pool = [0, 1, 2, 3];
    for (let i = 0; i < edgeCount; i++) {
      const e = pool.splice(rng.int(0, pool.length - 1), 1)[0];
      edges.push(e);
    }

    for (const edge of edges) {
      const count = rng.chance(0.18) ? 2 : 1;
      const used = [];
      for (let i = 0; i < count; i++) {
        let t = rng.range(-12.5, 12.5);
        let guard = 0;
        while (used.some((u) => Math.abs(u - t) < 6.5) && guard++ < 12) {
          t = rng.range(-12.5, 12.5);
        }
        used.push(t);

        const off = 20.2;
        let x = block.cx;
        let z = block.cz;
        let heading = 0;
        if (edge === 0) { x += t; z += off; heading = Math.PI / 2; }       // south edge -> east
        else if (edge === 1) { x += t; z -= off; heading = -Math.PI / 2; } // north edge -> west
        else if (edge === 2) { x += off; z += t; heading = Math.PI; }      // east edge -> south
        else { x -= off; z += t; heading = 0; }                            // west edge -> north

        if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 3.4) continue;

        const type = rng.pick(types);
        const color = type === 'taxi' ? '#e6b33c' : rng.pick(BODY_COLORS);
        const car = new Car(scene, { x, z, heading, type, color, mode: 'parked' });
        cars.push(car);
      }
    }
  }
  return cars;
}

export function spawnTrafficCars(scene, rng, count, parked, avoid) {
  const cars = [];
  const types = ['sedan', 'sedan', 'hatch', 'sport', 'sports', 'van', 'taxi'];
  const all = () => [...parked, ...cars];

  let attempts = 0;
  while (cars.length < count && attempts < count * 80) {
    attempts++;
    const i = rng.int(CITY.nodeMin, CITY.nodeMax);
    const j = rng.int(CITY.nodeMin, CITY.nodeMax);
    const dir = rng.int(0, 3);
    const d = TRAFFIC_DIRS[dir];
    const ni = i + d.x;
    const nj = j + d.z;
    if (ni < CITY.nodeMin || ni > CITY.nodeMax || nj < CITY.nodeMin || nj > CITY.nodeMax) continue;
    if (isBlockedRoadNode(i, j) || isBlockedRoadNode(ni, nj)) continue;

    const aim = lanePoint(i, j, dir);
    const behind = rng.range(10, 43);
    const x = aim.x - d.x * behind;
    const z = aim.z - d.z * behind;
    if (Math.abs(x) > CITY.limit - 5 || Math.abs(z) > CITY.limit - 5) continue;
    // The road behind a perimeter node can run through the park or across the
    // runway where the internal streets were removed. Never spawn there.
    if (inDistrictCore(x, z)) continue;
    if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 16) continue;

    let tooClose = false;
    for (const c of all()) {
      if (Math.hypot(c.x - x, c.z - z) < 7.5) { tooClose = true; break; }
    }
    if (tooClose) continue;

    const type = rng.pick(types);
    const color = type === 'taxi' ? '#e6b33c' : rng.pick(BODY_COLORS);
    const car = new Car(scene, { x, z, heading: d.angle, type, color, mode: 'traffic' });
    car.dir = dir;
    car.nodeI = i;
    car.nodeJ = j;
    car.targetX = aim.x;
    car.targetZ = aim.z;
    car.baseSpeed = rng.range(8, 12.5);
    car.speed = car.baseSpeed * rng.range(0.4, 1);
    car.sync();
    cars.push(car);
  }
  return cars;
}

export function nearestCar(cars, x, z, maxSurfaceDist = 2.6) {
  let best = null;
  let bestD = maxSurfaceDist;
  for (const car of cars) {
    if (car.mode === 'driving' || car.mode === 'npc') continue;
    if (Math.abs(car.x - x) > 8 || Math.abs(car.z - z) > 8) continue;
    const d = obbDistance(car.obb, x, z);
    if (d < bestD) {
      bestD = d;
      best = car;
    }
  }
  return best;
}
