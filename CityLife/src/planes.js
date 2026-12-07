import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clamp, damp, makeObb } from './utils.js';
import { groundHeightAt, CITY, AIRPORT } from './city.js';

function paintGeo(geo, color) {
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

function box(w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return paintGeo(g, color);
}

let planeMaterial = null;
function getPlaneMaterial() {
  if (!planeMaterial) {
    planeMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, metalness: 0.32, roughness: 0.42,
      envMapIntensity: 0.9,
    });
  }
  return planeMaterial;
}

function createPlaneMesh(bodyColor) {
  const geos = [];
  const dark = '#20252a';
  const glass = '#18232d';
  const trim = '#a7adb0';

  // fuselage
  const fuselage = new THREE.CylinderGeometry(0.68, 0.42, 6.8, 10);
  fuselage.rotateX(Math.PI / 2);
  fuselage.translate(0, 1.08, 0.1);
  geos.push(paintGeo(fuselage, bodyColor));

  // nose cone
  const nose = new THREE.ConeGeometry(0.68, 1.4, 10);
  nose.rotateX(-Math.PI / 2);
  nose.translate(0, 1.08, 3.8);
  geos.push(paintGeo(nose, bodyColor));

  // tail cone
  const tail = new THREE.ConeGeometry(0.42, 1.5, 8);
  tail.rotateX(Math.PI / 2);
  tail.translate(0, 1.08, -3.85);
  geos.push(paintGeo(tail, bodyColor));

  // wings
  geos.push(box(12.2, 0.16, 1.85, 0, 0.98, 0.35, bodyColor));
  geos.push(box(12.2, 0.06, 0.5, 0, 1.07, 0.35, trim));
  // wing tips
  geos.push(box(0.45, 0.3, 1.85, 6.0, 1.05, 0.35, bodyColor));
  geos.push(box(0.45, 0.3, 1.85, -6.0, 1.05, 0.35, bodyColor));

  // tailplane
  geos.push(box(4.8, 0.12, 1.1, 0, 1.02, -3.1, bodyColor));
  // vertical stabiliser
  geos.push(box(0.16, 1.5, 1.35, 0, 1.65, -3.0, bodyColor));

  // cockpit
  geos.push(box(1.25, 0.52, 1.5, 0, 1.48, 0.65, glass));
  geos.push(box(1.35, 0.1, 1.6, 0, 1.77, 0.65, bodyColor));

  // engine cowling and exhausts
  geos.push(box(0.9, 0.5, 1.5, 0, 0.84, 2.9, dark));
  geos.push(box(0.18, 0.18, 0.5, 0.46, 0.84, 2.4, '#6e7376'));
  geos.push(box(0.18, 0.18, 0.5, -0.46, 0.84, 2.4, '#6e7376'));

  // stripe down the fuselage
  geos.push(box(0.12, 0.28, 5.8, 0.7, 1.25, 0.1, '#d9482b'));
  geos.push(box(0.12, 0.28, 5.8, -0.7, 1.25, 0.1, '#d9482b'));

  // landing gear
  const wheelGeo = (x, z) => {
    const w = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
    w.rotateZ(Math.PI / 2);
    w.translate(x, 0.34, z);
    geos.push(paintGeo(w, '#141618'));
    geos.push(box(0.1, 0.7, 0.1, x, 0.7, z, '#555b5f'));
  };
  wheelGeo(0, 2.4);
  wheelGeo(2.2, 0.4);
  wheelGeo(-2.2, 0.4);

  const geo = mergeGeometries(geos, false);
  const mesh = new THREE.Mesh(geo, getPlaneMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = false;

  const propGroup = new THREE.Group();
  const blade = new THREE.BoxGeometry(0.13, 3.1, 0.09);
  blade.translate(0, 0, 0);
  const bladeMesh = new THREE.Mesh(paintGeo(blade, '#282d31'), getPlaneMaterial());
  bladeMesh.castShadow = true;
  const blade2 = new THREE.Mesh(paintGeo(new THREE.BoxGeometry(3.1, 0.13, 0.09), '#282d31'), getPlaneMaterial());
  blade2.castShadow = true;
  propGroup.add(bladeMesh, blade2);
  propGroup.position.set(0, 1.08, 4.55);

  const group = new THREE.Group();
  group.add(mesh, propGroup);
  group.rotation.order = 'YXZ';

  return { group, mesh, propGroup, halfW: 6.2, halfL: 5.2 };
}

export class Plane {
  constructor(scene, { x, z, heading = 0, color = '#e9e4d6' }) {
    this.kind = 'plane';
    this.mode = 'plane';
    this.scene = scene;
    this.color = color;

    const built = createPlaneMesh(color);
    this.group = built.group;
    this.body = built.mesh;
    this.propGroup = built.propGroup;
    this.halfW = built.halfW;
    this.halfL = built.halfL;
    scene.add(this.group);

    this.home = { x, z, heading };
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.speed = 0;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.steer = 0;
    this.roll = 0;
    this.pitch = 0;
    this.grounded = true;
    this.y = groundHeightAt(x, z) + 0.04;
    this.prevX = x;
    this.prevZ = z;
    this.propT = 0;

    // Fields used by the car impact / collision systems.
    this.knockTimer = 0;
    this.knockVx = 0;
    this.knockVz = 0;
    this.knockSpin = 0;
    this.hitCooldown = 0;
    this.hopY = 0;
    this.hopVy = 0;
    this.npcDriver = null;
    this.npcTarget = null;

    this.sync();
  }

  get obb() {
    return makeObb(this.x, this.z, this.heading, this.halfW, this.halfL);
  }

  groundY() {
    return groundHeightAt(this.x, this.z) + 0.04;
  }

  sync() {
    this.group.position.set(this.x, this.y + this.hopY, this.z);
    this.group.rotation.set(this.pitch, this.heading, this.roll);
    this.propGroup.rotation.z = this.propT;
    this.propGroup.rotation.x = 0;
  }

  setPose(x, z, heading) {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.speed = 0;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.pitch = 0;
    this.roll = 0;
    this.steer = 0;
    this.grounded = true;
    this.y = this.groundY();
    this.knockTimer = 0;
    this.knockVx = 0;
    this.knockVz = 0;
    this.knockSpin = 0;
    this.hopY = 0;
    this.hopVy = 0;
    this.prevX = x;
    this.prevZ = z;
    this.sync();
  }

  resetToRunway() {
    this.setPose(AIRPORT.runwayX, AIRPORT.runway.minZ + 12, 0);
  }

  updatePlayer(dt, input, world) {
    this.prevX = this.x;
    this.prevZ = this.z;
    this.propT += (this.grounded ? Math.abs(this.speed) * 0.35 : 28) * dt;

    const throttle = input.throttle || 0;
    const steer = input.steer || 0;
    const climb = !!input.climb;
    const dive = !!input.dive;

    this.steer = damp(this.steer, steer, 6, dt);
    const ground = this.groundY();

    if (this.grounded) {
      // Taxi / takeoff roll.
      if (throttle > 0) this.speed += (this.speed < 30 ? 13 : 7) * dt;
      else if (throttle < 0) this.speed -= 17 * dt;
      else this.speed *= Math.exp(-0.35 * dt);

      this.speed = clamp(this.speed, 0, 58);
      const turnRate = clamp(this.speed / 9, 0.15, 1.1);
      this.heading -= this.steer * turnRate * dt;

      this.x += Math.sin(this.heading) * this.speed * dt;
      this.z += Math.cos(this.heading) * this.speed * dt;

      this.y = this.groundY();
      this.pitch = damp(this.pitch, 0, 4, dt);
      this.roll = damp(this.roll, 0, 4, dt);

      // A pulls the nose up once there is enough airspeed.
      if (climb && this.speed > 25) {
        this.grounded = false;
        this.vy = 8.5;
        this.y = ground + 0.7;
        this.pitch = -0.18;
      }
    } else {
      // Airborne: throttle keeps airspeed up, bank turns the plane.
      if (throttle > 0) this.speed += 8.5 * dt;
      else if (throttle < 0) this.speed -= 12 * dt;
      else this.speed -= 1.8 * dt;
      this.speed = clamp(this.speed, 16, 78);

      // The model points along +Z, so a negative X rotation lifts the nose.
      const pitchTarget = climb ? -0.3 : dive ? 0.3 : 0;
      this.pitch = damp(this.pitch, pitchTarget, 2.6, dt);

      const bankTarget = this.steer * 0.55;
      this.roll = damp(this.roll, bankTarget, 3.2, dt);
      this.heading -= this.steer * (0.45 + this.speed * 0.008) * dt;

      // Nose-up is negative pitch, so invert it when deriving climb rate.
      const targetVy = -Math.sin(this.pitch) * this.speed * 0.95;
      this.vy = damp(this.vy, targetVy, 2.2, dt);
      this.y += this.vy * dt;

      this.x += Math.sin(this.heading) * this.speed * dt;
      this.z += Math.cos(this.heading) * this.speed * dt;

      // Touch down when the wheels meet the ground.
      const floor = this.groundY();
      if (this.y <= floor) {
        this.y = floor;
        this.grounded = true;
        this.vy = 0;
        this.pitch = 0;
        this.roll = 0;
        this.speed = Math.min(this.speed, 32);
      }
    }

    this.y = clamp(this.y, 0.1, 240);
    // Keep the aircraft over the playable city; the skyline ring is scenery.
    const edge = CITY.limit - 2;
    this.x = clamp(this.x, -edge, edge);
    this.z = clamp(this.z, -edge, edge);

    this.sync();
  }

  /** Parked planes can be nudged by the player's car. */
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

    const drag = Math.exp(-2.2 * dt);
    this.knockVx *= drag;
    this.knockVz *= drag;
    this.x += this.knockVx * dt;
    this.z += this.knockVz * dt;

    if (this.grounded) this.y = this.groundY();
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
      this.sync();
    }
  }
}
