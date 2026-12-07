import * as THREE from 'three';
import { clamp, damp, dampAngle, headingTo, obbCircleOverlap } from './utils.js';
import { groundHeightAt, CITY } from './city.js';

const JACKET = 0x2f5f9e;
const JACKET_DARK = 0x24466f;
const JEANS = 0x2f3d51;
const SKIN = 0xc08a63;
const HAIR = 0x241b15;
const SHOE = 0x22201e;

export class Player {
  constructor(scene, x, z, heading, options = {}) {
    const shirt = options.shirt ?? JACKET;
    const shirtDark = options.shirtDark ?? JACKET_DARK;
    const pants = options.pants ?? JEANS;
    const skin = options.skin ?? SKIN;
    const hairColor = options.hair ?? HAIR;
    const shoeColor = options.shoe ?? SHOE;
    this.scene = scene;
    this.x = x;
    this.z = z;
    this.y = groundHeightAt(x, z);
    this.heading = heading;
    this.radius = 0.38;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.walkPhase = 0;
    this.idleTime = 0;
    this.moving = false;
    this.jumpY = 0;
    this.vy = 0;
    this.airborne = false;

    this.root = new THREE.Group();
    this.root.position.set(x, this.y, z);
    this.root.rotation.y = heading;
    scene.add(this.root);

    const mat = (color, rough = 0.8) => new THREE.MeshStandardMaterial({ color, roughness: rough });

    const box = (w, h, d, color, x2, y2, z2, rough) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, rough));
      m.position.set(x2, y2, z2);
      m.castShadow = true;
      return m;
    };

    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    // hips
    this.bodyGroup.add(box(0.42, 0.22, 0.28, 0x3a312c, 0, 0.96, 0));
    // torso jacket
    this.bodyGroup.add(box(0.54, 0.62, 0.31, shirt, 0, 1.24, 0));
    // jacket hem
    this.bodyGroup.add(box(0.56, 0.08, 0.33, shirtDark, 0, 0.96, 0));
    // zipper
    this.bodyGroup.add(box(0.035, 0.56, 0.025, 0x2a221e, 0, 1.24, 0.158));
    // collar
    this.bodyGroup.add(box(0.3, 0.09, 0.2, shirtDark, 0, 1.54, 0));
    // neck
    this.bodyGroup.add(box(0.13, 0.1, 0.13, skin, 0, 1.58, 0));

    // head
    this.head = new THREE.Group();
    this.head.position.set(0, 1.72, 0);
    this.bodyGroup.add(this.head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.172, 12, 10), mat(skin, 0.7));
    skull.scale.set(1, 1.1, 0.96);
    skull.castShadow = true;
    this.head.add(skull);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.58), mat(hairColor, 0.9));
    hair.position.y = 0.035;
    hair.castShadow = true;
    this.head.add(hair);
    // eyes + nose
    const eyeMat = mat(0x15181a, 0.6);
    for (const ex of [-0.062, 0.062]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.02), eyeMat);
      eye.position.set(ex, 0.015, 0.162);
      this.head.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.055), mat(0xab7650, 0.8));
    nose.position.set(0, -0.04, 0.17);
    this.head.add(nose);

    // arms
    const armGeo = new THREE.BoxGeometry(0.15, 0.56, 0.17);
    armGeo.translate(0, -0.28, 0);
    const handGeo = new THREE.BoxGeometry(0.135, 0.13, 0.15);
    handGeo.translate(0, -0.6, 0);
    this.arms = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.34, 1.47, 0);
      const arm = new THREE.Mesh(armGeo, mat(shirt, 0.85));
      arm.castShadow = true;
      const hand = new THREE.Mesh(handGeo, mat(skin, 0.7));
      hand.castShadow = true;
      pivot.add(arm, hand);
      pivot.rotation.z = side * 0.04;
      this.root.add(pivot);
      this.arms.push(pivot);
    }

    // legs
    const legGeo = new THREE.BoxGeometry(0.19, 0.82, 0.22);
    legGeo.translate(0, -0.41, 0);
    const shoeGeo = new THREE.BoxGeometry(0.205, 0.13, 0.34);
    shoeGeo.translate(0, -0.83, 0.045);
    this.legs = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.13, 0.9, 0);
      const leg = new THREE.Mesh(legGeo, mat(pants, 0.9));
      leg.castShadow = true;
      const shoe = new THREE.Mesh(shoeGeo, mat(shoeColor, 0.8));
      shoe.castShadow = true;
      pivot.add(leg, shoe);
      this.root.add(pivot);
      this.legs.push(pivot);
    }

    this.cameraTarget = new THREE.Vector3(x, this.y + 1.5, z);
  }

  setVisible(v) {
    this.root.visible = v;
  }

  jump() {
    if (this.airborne) return;
    this.airborne = true;
    this.vy = 6.2;
  }

  teleport(x, z, heading = this.heading) {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.y = groundHeightAt(x, z);
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.jumpY = 0;
    this.vy = 0;
    this.airborne = false;
    this.root.position.set(x, this.y, z);
    this.root.rotation.y = heading;
  }

  collides(x, z, world) {
    const r = this.radius;
    if (Math.abs(x) > CITY.limit || Math.abs(z) > CITY.limit) return true;

    for (const b of world.buildings) {
      if (x + r < b.minX || x - r > b.maxX || z + r < b.minZ || z - r > b.maxZ) continue;
      const qx = clamp(x, b.minX, b.maxX);
      const qz = clamp(z, b.minZ, b.maxZ);
      if ((x - qx) ** 2 + (z - qz) ** 2 < r * r) return true;
    }
    for (const car of world.cars) {
      if (Math.abs(car.x - x) > 4 || Math.abs(car.z - z) > 4) continue;
      if (obbCircleOverlap(car.obb, x, z, r + 0.04)) return true;
    }
    for (const o of world.obstacles) {
      if (o.dead) continue;
      if (Math.abs(o.x - x) > 2 || Math.abs(o.z - z) > 2) continue;
      const rr = r + o.r;
      if ((o.x - x) ** 2 + (o.z - z) ** 2 < rr * rr) return true;
    }
    return false;
  }

  update(dt, moveX, moveZ, run, world) {
    const len = Math.hypot(moveX, moveZ);
    this.moving = len > 0.01;
    const targetSpeed = this.moving ? (run ? 5.9 : 3.15) : 0;
    let dx = 0, dz = 0;
    if (this.moving) {
      dx = moveX / len;
      dz = moveZ / len;
    }

    const lambda = this.moving ? 11 : 14;
    this.vx = damp(this.vx, dx * targetSpeed, lambda, dt);
    this.vz = damp(this.vz, dz * targetSpeed, lambda, dt);
    this.speed = Math.hypot(this.vx, this.vz);

    if (this.moving) {
      const desiredHeading = headingTo(0, 0, dx, dz);
      this.heading = dampAngle(this.heading, desiredHeading, 14, dt);
    }

    const stepX = this.vx * dt;
    const stepZ = this.vz * dt;
    if (Math.abs(stepX) > 0) {
      const nx = this.x + stepX;
      if (!this.collides(nx, this.z, world)) this.x = nx;
      else this.vx *= 0.2;
    }
    if (Math.abs(stepZ) > 0) {
      const nz = this.z + stepZ;
      if (!this.collides(this.x, nz, world)) this.z = nz;
      else this.vz *= 0.2;
    }

    // gentle dynamic push out of cars (in case a car rolls into us)
    for (const car of world.cars) {
      const ddx = this.x - car.x;
      const ddz = this.z - car.z;
      const d = Math.hypot(ddx, ddz);
      if (d < 2.2 && obbCircleOverlap(car.obb, this.x, this.z, this.radius)) {
        const push = (2.2 - d) * 0.5 + 0.05;
        const nx = this.x + (ddx / (d || 1)) * push;
        const nz = this.z + (ddz / (d || 1)) * push;
        if (!this.collides(nx, nz, world)) {
          this.x = nx;
          this.z = nz;
        }
      }
    }

    const edge = CITY.limit - 0.5;
    this.x = clamp(this.x, -edge, edge);
    this.z = clamp(this.z, -edge, edge);

    const targetY = groundHeightAt(this.x, this.z);
    if (this.airborne) {
      this.vy -= 18 * dt;
      this.jumpY += this.vy * dt;
      this.y = targetY;
      if (this.jumpY <= 0) {
        this.jumpY = 0;
        this.vy = 0;
        this.airborne = false;
      }
    } else {
      this.jumpY = 0;
      this.y = damp(this.y, targetY, 18, dt);
    }

    // animation
    if (this.speed > 0.15) {
      this.walkPhase += this.speed * dt * 2.35;
      this.idleTime = 0;
    } else {
      this.idleTime += dt;
    }
    const amp = clamp(this.speed / 3.4, 0, 1) * 0.62;
    const swing = Math.sin(this.walkPhase) * amp;
    const bob = this.airborne ? 0 : Math.abs(Math.sin(this.walkPhase)) * 0.038 * clamp(this.speed / 3, 0, 1);
    if (this.airborne) {
      this.legs[0].rotation.x = 0.48;
      this.legs[1].rotation.x = 0.18;
      this.arms[0].rotation.x = -0.75;
      this.arms[1].rotation.x = -0.75;
    } else {
      this.legs[0].rotation.x = swing;
      this.legs[1].rotation.x = -swing;
      this.arms[0].rotation.x = -swing * 0.75;
      this.arms[1].rotation.x = swing * 0.75;
    }
    const idleBreath = this.idleTime > 0 ? Math.sin(this.idleTime * 1.8) * 0.008 : 0;
    this.bodyGroup.position.y = bob + idleBreath;
    this.bodyGroup.rotation.x = clamp(this.speed / 7, 0, 1) * 0.055;
    this.head.rotation.y = this.idleTime > 0.8 ? Math.sin(this.idleTime * 0.5) * 0.18 : 0;

    this.root.position.set(this.x, this.y + this.jumpY + bob * 0.35, this.z);
    this.root.rotation.y = this.heading;
    this.cameraTarget.set(this.x, this.y + this.jumpY + 1.52 + bob * 0.4, this.z);
  }

  /** Spot next to a car to stand when leaving it. */
  static exitSpot(car, index) {
    const c = Math.cos(car.heading);
    const s = Math.sin(car.heading);
    const left = { lx: -(car.halfW + 0.95), lz: 0.1 };
    const right = { lx: car.halfW + 0.95, lz: 0.1 };
    const back = { lx: 0, lz: -(car.halfL + 0.95) };
    const front = { lx: 0, lz: car.halfL + 0.95 };
    const opts = [left, right, back, front];
    const o = opts[index % opts.length];
    return {
      x: car.x + o.lx * c + o.lz * s,
      z: car.z - o.lx * s + o.lz * c,
    };
  }
}
