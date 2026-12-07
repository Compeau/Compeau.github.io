import * as THREE from 'three';
import { Player } from './player.js';
import { clamp, wrapPi, obbDistance } from './utils.js';
import { groundHeightAt, CITY, isBlockedRoadNode, nearestOpenNode } from './city.js';

/* ------------------------------------------------------------------ */
/*  Random identities                                                 */
/* ------------------------------------------------------------------ */

const NAMES = [
  'James', 'Mary', 'Robert', 'Patricia', 'John', 'Jennifer', 'Michael',
  'Linda', 'David', 'Elizabeth', 'William', 'Barbara', 'Richard', 'Susan',
  'Joseph', 'Jessica', 'Thomas', 'Sarah', 'Charles', 'Karen', 'Christopher',
  'Lisa', 'Daniel', 'Nancy', 'Matthew', 'Betty', 'Anthony', 'Margaret',
  'Mark', 'Sandra', 'Donald', 'Ashley', 'Steven', 'Kimberly', 'Paul',
  'Emily', 'Joshua', 'Michelle', 'Kevin', 'Carol', 'Brian', 'Amanda',
  'George', 'Melissa', 'Edward', 'Deborah', 'Ronald', 'Stephanie',
  'Timothy', 'Rebecca', 'Jason', 'Laura', 'Jeffrey', 'Sharon', 'Ryan',
  'Cynthia', 'Jacob', 'Kathleen', 'Gary', 'Amy', 'Nicholas', 'Shirley',
  'Eric', 'Angela', 'Jonathan', 'Helen', 'Stephen', 'Anna', 'Larry',
  'Brenda', 'Justin', 'Pamela', 'Scott', 'Nicole', 'Brandon', 'Emma',
  'Benjamin', 'Samantha', 'Samuel', 'Katherine', 'Gregory', 'Christine',
  'Alexander', 'Debra', 'Patrick', 'Rachel', 'Frank', 'Carolyn', 'Raymond',
  'Janet', 'Jack', 'Maria', 'Dennis', 'Heather', 'Jerry', 'Diane', 'Tyler',
  'Julie', 'Aaron', 'Joyce', 'Jose', 'Victoria', 'Adam', 'Kelly', 'Nathan',
  'Christina', 'Henry', 'Joan', 'Douglas', 'Evelyn', 'Zachary', 'Lauren',
  'Peter', 'Judith', 'Kyle', 'Olivia', 'Walter', 'Frances', 'Ethan',
  'Martha', 'Jeremy', 'Cheryl', 'Harold', 'Megan', 'Keith', 'Andrea',
  'Christian', 'Hannah', 'Roger', 'Jacqueline', 'Noah', 'Ann', 'Gerald',
  'Jean', 'Carl', 'Alice', 'Terry', 'Kathryn', 'Sean', 'Gloria', 'Austin',
  'Teresa', 'Arthur', 'Doris', 'Lawrence', 'Sara', 'Jesse', 'Janice',
  'Dylan', 'Julia', 'Bryan', 'Marie', 'Joe', 'Madison', 'Jordan', 'Grace',
];

const SHIRTS = [
  [0xbe342b, 0x8c241f],
  [0xc73d31, 0x942921],
  [0xb02d27, 0x7f1f1b],
  [0xd0473a, 0x9c2b23],
];
const PANTS = [0x2b2f36, 0x33383f, 0x3a3f47, 0x262b32];
const SKINS = [0xc08a63, 0xa97250, 0x8a5a3d, 0xd29b74, 0x6f4630];
const HAIRS = [0x241b15, 0x3a2a1d, 0x141210, 0x5a4630, 0x2d2d2d];

const NODE_MIN = CITY.nodeMin;
const NODE_MAX = CITY.nodeMax;
const PITCH = CITY.pitch;

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function shuffledNames(count) {
  const pool = NAMES.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

/* ------------------------------------------------------------------ */
/*  Name tags                                                         */
/* ------------------------------------------------------------------ */

function makeNameTag(name) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 128);

  ctx.fillStyle = 'rgba(9, 12, 16, 0.78)';
  ctx.strokeStyle = 'rgba(255, 96, 78, 0.92)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(8, 22, 496, 84, 42);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ff6050';
  ctx.beginPath();
  ctx.arc(52, 64, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '800 46px Inter, "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#f5f1e8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.toUpperCase(), 290, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    sizeAttenuation: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.22, 0.055, 1);
  sprite.renderOrder = 20;
  return sprite;
}

/* ------------------------------------------------------------------ */
/*  Road-grid navigation                                              */
/* ------------------------------------------------------------------ */

const nodeKey = (i, j) => `${i}:${j}`;
const inGrid = (i, j) => i >= NODE_MIN && i <= NODE_MAX && j >= NODE_MIN && j <= NODE_MAX;

function nearestNode(x, z) {
  return nearestOpenNode(Math.round(x / PITCH), Math.round(z / PITCH));
}

/** Breadth-first search across the road grid. Returns nodes excluding start. */
function roadPath(from, to) {
  const start = nodeKey(from.i, from.j);
  const goal = nodeKey(to.i, to.j);
  const prev = new Map([[start, null]]);
  const queue = [{ i: from.i, j: from.j }];

  while (queue.length) {
    const cur = queue.shift();
    if (cur.i === to.i && cur.j === to.j) break;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [di, dj] of dirs) {
      const ni = cur.i + di;
      const nj = cur.j + dj;
      if (!inGrid(ni, nj)) continue;
      if (isBlockedRoadNode(ni, nj)) continue;
      const k = nodeKey(ni, nj);
      if (prev.has(k)) continue;
      prev.set(k, cur);
      queue.push({ i: ni, j: nj });
    }
  }

  if (!prev.has(goal)) return [];
  const path = [];
  let cur = { i: to.i, j: to.j };
  while (cur && nodeKey(cur.i, cur.j) !== start) {
    path.push(cur);
    cur = prev.get(nodeKey(cur.i, cur.j));
  }
  path.reverse();
  return path;
}

/* ------------------------------------------------------------------ */
/*  NPC                                                               */
/* ------------------------------------------------------------------ */

export class Npc {
  constructor(scene, world, name, x, z) {
    this.scene = scene;
    this.world = world;
    this.name = name;

    const [shirt, shirtDark] = pick(SHIRTS);
    this.actor = new Player(scene, x, z, Math.random() * Math.PI * 2, {
      shirt,
      shirtDark,
      pants: pick(PANTS),
      skin: pick(SKINS),
      hair: pick(HAIRS),
    });

    this.label = makeNameTag(name);
    scene.add(this.label);

    this.state = 'walk';
    this.car = null;
    this.targetCar = null;
    this.thinkTimer = 0.35 + Math.random() * 1.4;

    this.walkPath = null;
    this.walkIndex = 0;
    this.pathTimer = 0;
    this.stuckTimer = 0;
    this.lastX = x;
    this.lastZ = z;
    this.checkTimer = 1.1;

    this.navPath = null;
    this.navOffX = 0;
    this.navOffZ = 0;
    this.legTimer = 0;
    this.driveTimer = 0;
    this.reverseTimer = 0;
    this.handbrakeFor = 0;
    this.handbrakeTimer = 1.2 + Math.random() * 3;

    this.time = Math.random() * 100;
    this.seed = Math.random() * 10;
    this.updateLabel();
  }

  get x() { return this.car ? this.car.x : this.actor.x; }
  get z() { return this.car ? this.car.z : this.actor.z; }

  setLabelsVisible(v) {
    this.label.visible = v;
  }

  update(dt, world) {
    this.time += dt;
    if (this.car) this.updateDriving(dt, world);
    else this.updateWalking(dt, world);
    this.updateLabel();
  }

  updateLabel() {
    if (this.car) {
      const x = this.car.x;
      const z = this.car.z;
      this.label.position.set(x, groundHeightAt(x, z) + 2.25 + this.car.hopY, z);
    } else {
      this.label.position.set(
        this.actor.x,
        this.actor.y + this.actor.jumpY + 2.16,
        this.actor.z
      );
    }
  }

  /* ---------------------------- on foot ---------------------------- */

  updateWalking(dt, world) {
    this.thinkTimer -= dt;
    this.pathTimer += dt;

    if (this.targetCar) {
      if (this.targetCar.mode !== 'parked' || this.targetCar.npcDriver) {
        this.clearTarget();
      }
    }

    if (this.thinkTimer <= 0) {
      this.thinkTimer = 0.55 + Math.random() * 0.75;
      this.chooseTarget(world);
    }

    if (!this.targetCar) {
      // No car to steal nearby: shuffle around a little so they still look alive.
      this.actor.update(dt, 0, 0, false, world);
      return;
    }

    const car = this.targetCar;
    const dx = car.x - this.actor.x;
    const dz = car.z - this.actor.z;
    const dist = Math.hypot(dx, dz);

    if (obbDistance(car.obb, this.actor.x, this.actor.z) < 1.15) {
      this.steal(car, world);
      return;
    }

    if (!this.walkPath || this.pathTimer > 2.4) this.planWalk(car);

    let tx = car.x;
    let tz = car.z;
    if (this.walkPath && this.walkPath.length) {
      let wp = this.walkPath[0];
      while (wp && Math.hypot(wp.x - this.actor.x, wp.z - this.actor.z) < 2.2) {
        this.walkPath.shift();
        wp = this.walkPath[0];
      }
      if (wp) { tx = wp.x; tz = wp.z; }
    }

    const mx = tx - this.actor.x;
    const mz = tz - this.actor.z;
    const run = dist > 7;
    this.actor.update(dt, mx, mz, run, world);

    this.checkTimer -= dt;
    if (this.checkTimer <= 0) {
      this.checkTimer = 1.2;
      const moved = Math.hypot(this.actor.x - this.lastX, this.actor.z - this.lastZ);
      this.lastX = this.actor.x;
      this.lastZ = this.actor.z;
      if (moved < 0.45) {
        this.stuckTimer += 1;
        if (this.stuckTimer >= 2) {
          this.stuckTimer = 0;
          if (this.targetCar && this.targetCar === world.playerCar) this.clearTarget();
          this.thinkTimer = 0;
          this.walkPath = null;
        }
      } else {
        this.stuckTimer = 0;
      }
    }
  }

  planWalk(car) {
    this.pathTimer = 0;
    const from = nearestNode(this.actor.x, this.actor.z);
    const to = nearestNode(car.x, car.z);
    let path = roadPath(from, to);
    if (!path.length && (from.i !== to.i || from.j !== to.j)) path = [to];
    this.walkPath = path.map((n) => ({ x: n.i * PITCH, z: n.j * PITCH }));
    // If already at/near the first node, don't backtrack to it.
    while (this.walkPath.length && Math.hypot(this.walkPath[0].x - this.actor.x, this.walkPath[0].z - this.actor.z) < 2.2) {
      this.walkPath.shift();
    }
    this.walkPath.push({ x: car.x, z: car.z });
  }

  chooseTarget(world) {
    const reserved = (car) => car.npcTarget && car.npcTarget !== this;

    // The player's last car gets priority when it is sitting empty nearby.
    const playerCar = world.playerCar;
    if (playerCar && playerCar !== this.car && playerCar.mode === 'parked' && !reserved(playerCar)) {
      const d = Math.hypot(playerCar.x - this.actor.x, playerCar.z - this.actor.z);
      if (d < 150) {
        this.setTarget(playerCar);
        return;
      }
    }

    let best = null;
    let bestD = 85;
    for (const car of world.cars) {
      if (car.mode !== 'parked' || reserved(car)) continue;
      const d = Math.hypot(car.x - this.actor.x, car.z - this.actor.z);
      if (d < bestD) { bestD = d; best = car; }
    }
    if (best) this.setTarget(best);
    else if (!this.targetCar) this.thinkTimer = 0.9;
  }

  setTarget(car) {
    if (this.targetCar && this.targetCar !== car && this.targetCar.npcTarget === this) {
      this.targetCar.npcTarget = null;
    }
    this.targetCar = car;
    if (car) {
      car.npcTarget = this;
      this.walkPath = null;
      this.pathTimer = 99;
    }
  }

  clearTarget() {
    if (this.targetCar && this.targetCar.npcTarget === this) this.targetCar.npcTarget = null;
    this.targetCar = null;
    this.walkPath = null;
  }

  steal(car, world) {
    this.clearTarget();
    this.car = car;
    car.mode = 'npc';
    car.npcDriver = this;
    car.npcTarget = null;
    car.speed = 0;
    car.vx = 0;
    car.vz = 0;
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
    car.sync();

    this.actor.setVisible(false);
    this.state = 'drive';
    this.driveTimer = 18 + Math.random() * 22;
    this.navPath = null;
    this.legTimer = 0;
    this.reverseTimer = 0;
    this.handbrakeFor = 0;
    this.handbrakeTimer = 0.8 + Math.random() * 2.5;
    this.planDrivePath(world);
    world.onNpcEvent?.('steal', this, car);
  }

  /* --------------------------- driving ----------------------------- */

  updateDriving(dt, world) {
    const car = this.car;
    if (!car || car.mode !== 'npc') {
      this.car = null;
      this.actor.setVisible(true);
      this.state = 'walk';
      return;
    }

    this.driveTimer -= dt;
    if (this.driveTimer <= 0) {
      this.bailOut(world);
      return;
    }

    // While the car is spinning from an impact, the driver is just a passenger.
    if (car.knockTimer > 0) return;

    this.legTimer += dt;
    this.handbrakeTimer -= dt;
    if (this.handbrakeFor > 0) this.handbrakeFor -= dt;
    if (this.handbrakeTimer <= 0) {
      this.handbrakeTimer = 1.8 + Math.random() * 4.5;
      this.handbrakeFor = 0.2 + Math.random() * 0.42;
    }

    if (!this.navPath || !this.navPath.length || this.legTimer > 13) {
      this.planDrivePath(world);
    }

    let node = this.navPath[0];
    let tx = car.x + Math.sin(car.heading) * 40;
    let tz = car.z + Math.cos(car.heading) * 40;
    if (node) {
      let nx = node.i * PITCH + this.navOffX;
      let nz = node.j * PITCH + this.navOffZ;
      if (Math.hypot(nx - car.x, nz - car.z) < 11) {
        this.navPath.shift();
        this.legTimer = 0;
        node = this.navPath[0];
        if (!node) {
          this.planDrivePath(world);
          node = this.navPath[0];
        }
        if (node) {
          nx = node.i * PITCH + this.navOffX;
          nz = node.j * PITCH + this.navOffZ;
        }
      }
      if (node) { tx = nx; tz = nz; }
    }

    const desired = Math.atan2(tx - car.x, tz - car.z);
    const diff = wrapPi(desired - car.heading);
    let steer = clamp(-diff * 2.0, -1, 1);

    // Human-ish wobble and occasional swerves.
    const wobble = Math.sin(this.time * 3.4 + this.seed) * 0.11 +
      Math.sin(this.time * 8.7 + this.seed * 2) * 0.045;
    steer = clamp(steer + wobble, -1, 1);

    let throttle = 1;
    const speed = Math.abs(car.speed);
    if (Math.abs(diff) > 1.05) throttle = 0.3;
    else if (Math.abs(diff) > 0.5) throttle = 0.62;
    if (speed > 23) throttle *= 0.55;
    if (speed > 28) throttle = 0;

    // Unstuck manoeuvre.
    if (this.reverseTimer > 0) {
      this.reverseTimer -= dt;
      throttle = -1;
      steer = -steer;
    } else if (speed < 0.55) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 2.1) {
        this.stuckTimer = 0;
        this.reverseTimer = 1.1;
        this.navPath = null;
      }
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - dt * 1.5);
    }

    const handbrake = this.handbrakeFor > 0 && Math.abs(diff) > 0.35;
    car.updatePlayer(dt, { throttle, steer, handbrake }, world);
  }

  planDrivePath(world) {
    this.legTimer = 0;
    const from = nearestNode(this.car.x, this.car.z);
    let to;
    let path = [];

    const focus = world.playerOnFoot || world.playerCar;
    for (let attempt = 0; attempt < 8; attempt++) {
      if (focus && attempt < 2) {
        const fi = clamp(Math.round((focus.x + (Math.random() * 2 - 1) * 70) / PITCH), NODE_MIN, NODE_MAX);
        const fj = clamp(Math.round((focus.z + (Math.random() * 2 - 1) * 70) / PITCH), NODE_MIN, NODE_MAX);
        to = { i: fi, j: fj };
      } else {
        to = {
          i: NODE_MIN + Math.floor(Math.random() * (NODE_MAX - NODE_MIN + 1)),
          j: NODE_MIN + Math.floor(Math.random() * (NODE_MAX - NODE_MIN + 1)),
        };
      }
      if (to.i === from.i && to.j === from.j) continue;
      path = roadPath(from, to);
      if (path.length > 1) break;
    }

    if (!path.length) {
      to = { i: clamp(from.i + 1, NODE_MIN, NODE_MAX), j: from.j };
      if (to.i === from.i) to.i = clamp(from.i - 1, NODE_MIN, NODE_MAX);
      path = roadPath(from, to);
    }

    this.navPath = path;
    this.navOffX = Math.random() * 7 - 3.5;
    this.navOffZ = Math.random() * 7 - 3.5;
  }

  bailOut(world) {
    const car = this.car;
    if (!car) return;

    car.mode = 'parked';
    car.npcDriver = null;
    car.npcTarget = null;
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

    let spot = Player.exitSpot(car, Math.floor(Math.random() * 4));
    if (this.actor.collides(spot.x, spot.z, world)) {
      spot = Player.exitSpot(car, Math.floor(Math.random() * 4));
    }
    this.actor.teleport(spot.x, spot.z, car.heading);
    this.actor.setVisible(true);
    car.sync();

    this.car = null;
    this.state = 'walk';
    this.targetCar = null;
    this.thinkTimer = 0.35 + Math.random() * 0.9;
    this.walkPath = null;
    this.stuckTimer = 0;
    this.lastX = this.actor.x;
    this.lastZ = this.actor.z;
    world.onNpcEvent?.('exit', this, car);
  }
}

/* ------------------------------------------------------------------ */
/*  Spawning                                                          */
/* ------------------------------------------------------------------ */

export function createNpcs(scene, player, world, count = 3) {
  const names = shuffledNames(count);
  const npcs = [];

  for (let n = 0; n < count; n++) {
    const angle = (n / count) * Math.PI * 2 + Math.random() * 0.7;
    let x = player.x + Math.cos(angle) * 3.2;
    let z = player.z + Math.sin(angle) * 3.2;

    for (let attempt = 0; attempt < 24; attempt++) {
      const a = angle + attempt * 0.9;
      const r = 2.8 + (attempt % 4) * 1.1;
      const tx = player.x + Math.cos(a) * r;
      const tz = player.z + Math.sin(a) * r;
      if (!player.collides(tx, tz, world)) {
        x = tx;
        z = tz;
        break;
      }
    }

    const npc = new Npc(scene, world, names[n], x, z);
    npcs.push(npc);
  }

  return npcs;
}
