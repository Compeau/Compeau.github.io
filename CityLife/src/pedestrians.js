import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { makeRng, clamp } from './utils.js';
import { blockCenter } from './city.js';

const SHIRTS = [
  '#c25b45', '#3f6f8f', '#d8c3a2', '#5a7a54', '#8b5d83', '#d2a24a',
  '#33404f', '#b3546a', '#7d8b93', '#e3ddd0', '#46707a', '#9a6a44',
];
const PANTS = ['#3b4755', '#2d3038', '#6a655b', '#4a4037', '#5b6470', '#35424d'];
const SKINS = ['#c8936c', '#e0b28b', '#8e5e40', '#5e3d29', '#d8a077', '#b47c55'];
const HAIRS = ['#2a211b', '#171513', '#4c3524', '#6a4c2f', '#8d857b'];

function buildPath(cx, cz) {
  const H = 18.0;
  const R = 2.6;
  const step = 0.95;
  const pts = [];
  const add = (x, z) => {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(x - last.x, z - last.z) > 0.35) pts.push({ x, z });
  };

  // east side, heading +z
  for (let z = -H + R; z <= H - R; z += step) add(cx + H, cz + z);
  // NE corner
  for (let a = 0; a <= Math.PI / 2; a += step / R) {
    add(cx + H - R + Math.cos(a) * R, cz + H - R + Math.sin(a) * R);
  }
  // north side, heading -x
  for (let x = H - R; x >= -H + R; x -= step) add(cx + x, cz + H);
  // NW corner
  for (let a = Math.PI / 2; a <= Math.PI; a += step / R) {
    add(cx - H + R + Math.cos(a) * R, cz + H - R + Math.sin(a) * R);
  }
  // west side, heading -z
  for (let z = H - R; z >= -H + R; z -= step) add(cx - H, cz + z);
  // SW corner
  for (let a = Math.PI; a <= Math.PI * 1.5; a += step / R) {
    add(cx - H + R + Math.cos(a) * R, cz - H + R + Math.sin(a) * R);
  }
  // south side, heading +x
  for (let x = -H + R; x <= H - R; x += step) add(cx + x, cz - H);
  // SE corner
  for (let a = Math.PI * 1.5; a <= Math.PI * 2; a += step / R) {
    add(cx + H - R + Math.cos(a) * R, cz - H + R + Math.sin(a) * R);
  }

  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    pts[i].d = total;
    const next = pts[(i + 1) % pts.length];
    total += Math.hypot(next.x - pts[i].x, next.z - pts[i].z);
  }
  const path = { points: pts, total };

  path.sample = (s, lateral = 0) => {
    let d = ((s % total) + total) % total;
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pts[mid].d <= d) lo = mid; else hi = mid - 1;
    }
    const a = pts[lo];
    const b = pts[(lo + 1) % pts.length];
    const segLen = (b.d > a.d ? b.d - a.d : total - a.d) || 0.001;
    let t = (d - a.d) / segLen;
    t = clamp(t, 0, 1);
    const tx = (b.x - a.x) / segLen;
    const tz = (b.z - a.z) / segLen;
    const nx = tz;
    const nz = -tx;
    return {
      x: a.x + (b.x - a.x) * t + nx * lateral,
      z: a.z + (b.z - a.z) * t + nz * lateral,
      tx, tz,
    };
  };
  return path;
}

export class Pedestrians {
  constructor(scene, city, count = 52) {
    const rng = makeRng(90210);
    this.scene = scene;
    this.peds = [];
    this.paths = new Map();

    const pathFor = (bi, bj) => {
      const key = `${bi}:${bj}`;
      if (!this.paths.has(key)) {
        this.paths.set(key, buildPath(blockCenter(bi), blockCenter(bj)));
      }
      return this.paths.get(key);
    };

    for (let i = 0; i < count; i++) {
      const bi = rng.int(0, 5);
      const bj = rng.int(0, 5);
      const path = pathFor(bi, bj);
      const idle = rng.chance(0.06);
      this.peds.push({
        path,
        s: rng.range(0, path.total),
        dir: rng.chance(0.5) ? 1 : -1,
        speed: idle ? 0 : rng.range(1.0, 1.55),
        lateral: rng.range(-0.5, 0.5),
        scale: rng.range(0.92, 1.06),
        phase: rng.range(0, Math.PI * 2),
        x: 0, z: 0, heading: 0,
        shirt: new THREE.Color(rng.pick(SHIRTS)),
        pants: new THREE.Color(rng.pick(PANTS)),
        skin: new THREE.Color(rng.pick(SKINS)),
        hair: new THREE.Color(rng.pick(HAIRS)),
      });
    }

    /* Instanced limb / body meshes */
    const torsoGeo = mergeGeometries([
      new THREE.BoxGeometry(0.46, 0.60, 0.26),
      new THREE.BoxGeometry(0.12, 0.50, 0.14).translate(-0.295, 0.02, 0),
      new THREE.BoxGeometry(0.12, 0.50, 0.14).translate(0.295, 0.02, 0),
    ], false);
    const headGeo = new THREE.SphereGeometry(0.155, 9, 7);
    headGeo.scale(1, 1.12, 0.96);
    const hairGeo = new THREE.SphereGeometry(0.163, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.55);
    hairGeo.translate(0, 0.035, 0);
    const legGeo = new THREE.BoxGeometry(0.155, 0.72, 0.17);
    legGeo.translate(0, -0.36, 0);

    const mat = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0.02 });
    const n = this.peds.length;
    this.torso = new THREE.InstancedMesh(torsoGeo, mat, n);
    this.head = new THREE.InstancedMesh(headGeo, mat.clone(), n);
    this.hair = new THREE.InstancedMesh(hairGeo, mat.clone(), n);
    this.legs = new THREE.InstancedMesh(legGeo, mat.clone(), n * 2);
    this.torso.castShadow = true;
    this.head.castShadow = true;
    this.hair.castShadow = true;
    this.legs.castShadow = true;
    this.torso.receiveShadow = false;
    scene.add(this.torso, this.head, this.hair, this.legs);

    this.peds.forEach((p, i) => {
      this.torso.setColorAt(i, p.shirt);
      this.head.setColorAt(i, p.skin);
      this.hair.setColorAt(i, p.hair);
      this.legs.setColorAt(i * 2, p.pants);
      this.legs.setColorAt(i * 2 + 1, p.pants);
    });

    this.dummy = new THREE.Object3D();
    this.dummy.rotation.order = 'YXZ';
    this.t = 0;

    // initial pose
    for (const p of this.peds) {
      const sm = p.path.sample(p.s, p.lateral);
      p.x = sm.x;
      p.z = sm.z;
      p.heading = Math.atan2(sm.tx * p.dir, sm.tz * p.dir);
    }
    this.update(0);
  }

  update(dt) {
    const d = this.dummy;
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      if (p.speed > 0) {
        p.s += p.speed * p.dir * dt;
        p.phase += p.speed * dt * 5.4;
      }
      const sm = p.path.sample(p.s, p.lateral);
      p.x = sm.x;
      p.z = sm.z;
      p.heading = Math.atan2(sm.tx * p.dir, sm.tz * p.dir);

      const bob = p.speed > 0 ? Math.abs(Math.sin(p.phase)) * 0.028 : Math.sin(this.t * 1.4 + i) * 0.006;
      const baseY = 0.16;
      const s = p.scale;

      d.rotation.set(0, p.heading, 0);
      d.position.set(p.x, baseY + (1.16 + bob) * s, p.z);
      d.scale.setScalar(s);
      d.updateMatrix();
      this.torso.setMatrixAt(i, d.matrix);

      d.position.y = baseY + (1.68 + bob) * s;
      d.updateMatrix();
      this.head.setMatrixAt(i, d.matrix);
      this.hair.setMatrixAt(i, d.matrix);

      const rx = Math.cos(p.heading);
      const rz = -Math.sin(p.heading);
      for (let l = 0; l < 2; l++) {
        const side = l === 0 ? -1 : 1;
        const swing = p.speed > 0
          ? Math.sin(p.phase + (l ? Math.PI : 0)) * 0.58
          : Math.sin(this.t * 1.2 + i + l) * 0.02;
        d.position.set(p.x + rx * 0.125 * side * s, baseY + (0.86 + bob) * s, p.z + rz * 0.125 * side * s);
        d.rotation.set(swing, p.heading, 0);
        d.scale.setScalar(s);
        d.updateMatrix();
        this.legs.setMatrixAt(i * 2 + l, d.matrix);
      }
    }
    this.t += dt;
    this.torso.instanceMatrix.needsUpdate = true;
    this.head.instanceMatrix.needsUpdate = true;
    this.hair.instanceMatrix.needsUpdate = true;
    this.legs.instanceMatrix.needsUpdate = true;
  }
}
