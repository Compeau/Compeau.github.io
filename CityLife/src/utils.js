import * as THREE from 'three';

export const TAU = Math.PI * 2;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

export function wrapPi(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export function dampAngle(a, b, lambda, dt) {
  return a + wrapPi(b - a) * (1 - Math.exp(-lambda * dt));
}

export function headingTo(x1, z1, x2, z2) {
  return Math.atan2(x2 - x1, z2 - z1);
}

/** Small deterministic PRNG so the city looks the same every visit. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  const next = mulberry32(seed);
  const api = {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (a, b) => Math.floor(a + (b - a + 1) * next()),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    sign: () => (next() < 0.5 ? -1 : 1),
  };
  return api;
}

/** 2D oriented box, heading follows the game's convention: forward = (sin h, cos h). */
export function makeObb(x, z, heading, halfW, halfL) {
  return { x, z, heading, halfW, halfL };
}

export function obbAxes(o) {
  const c = Math.cos(o.heading);
  const s = Math.sin(o.heading);
  return [
    { x: c, z: -s }, // local +x
    { x: s, z: c },  // local +z
  ];
}

export function obbRadius(o, axis) {
  const [ax, az] = obbAxes(o);
  return o.halfW * Math.abs(ax.x * axis.x + ax.z * axis.z) +
         o.halfL * Math.abs(az.x * axis.x + az.z * axis.z);
}

export function obbOverlap(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const axes = [...obbAxes(a), ...obbAxes(b)];
  for (const axis of axes) {
    const dist = Math.abs(dx * axis.x + dz * axis.z);
    if (dist > obbRadius(a, axis) + obbRadius(b, axis)) return false;
  }
  return true;
}

export function obbCircleOverlap(o, cx, cz, r) {
  const c = Math.cos(o.heading);
  const s = Math.sin(o.heading);
  const dx = cx - o.x;
  const dz = cz - o.z;
  // world -> local (inverse of heading rotation)
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const qx = clamp(lx, -o.halfW, o.halfW);
  const qz = clamp(lz, -o.halfL, o.halfL);
  const ex = lx - qx;
  const ez = lz - qz;
  return ex * ex + ez * ez < r * r;
}

/** Push a circle out of a circle, returning the corrected position. */
export function circleOut(x, z, r, ox, oz, orad) {
  const dx = x - ox;
  const dz = z - oz;
  const d2 = dx * dx + dz * dz;
  const min = r + orad;
  if (d2 >= min * min || d2 < 1e-9) return null;
  const d = Math.sqrt(d2);
  return { x: ox + (dx / d) * min, z: oz + (dz / d) * min };
}

/** Nearest point on an OBB to a world point (2D). Used for interaction distances. */
export function obbDistance(o, x, z) {
  const c = Math.cos(o.heading);
  const s = Math.sin(o.heading);
  const dx = x - o.x;
  const dz = z - o.z;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const qx = clamp(lx, -o.halfW, o.halfW);
  const qz = clamp(lz, -o.halfL, o.halfL);
  return Math.hypot(lx - qx, lz - qz);
}

export function makeCanvasTexture(width, height, draw, { repeat = true, anisotropy = 4 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** Resize-aware pixel ratio helper. */
export function applyRendererSize(renderer, camera) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
