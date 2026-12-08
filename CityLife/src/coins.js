import * as THREE from 'three';
import { CITY, groundHeightAt, inDistrictCore } from './city.js';

export const COIN_TOTAL = 100;

const SPAWN = { x: 27.2, z: 43.4 };
const HOVER = 1.15;
const PICKUP_RADIUS_CAR = 3.4;
const PICKUP_RADIUS_FOOT = 2.25;
const MAX_PICKUP_HEIGHT = 3.2;

function makeGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 248, 204, 0.95)');
  grad.addColorStop(0.18, 'rgba(255, 220, 110, 0.7)');
  grad.addColorStop(0.48, 'rgba(255, 178, 46, 0.22)');
  grad.addColorStop(1, 'rgba(255, 150, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCoinGeometry() {
  // A beveled disc with a raised rim, built as a surface of revolution.
  const profile = [
    new THREE.Vector2(0.00, 0.085),
    new THREE.Vector2(0.45, 0.085),
    new THREE.Vector2(0.59, 0.073),
    new THREE.Vector2(0.67, 0.040),
    new THREE.Vector2(0.70, 0.000),
    new THREE.Vector2(0.67, -0.040),
    new THREE.Vector2(0.59, -0.073),
    new THREE.Vector2(0.45, -0.085),
    new THREE.Vector2(0.00, -0.085),
  ];
  const geo = new THREE.LatheGeometry(profile, 30);
  // Lathe builds around +Y; stand the coin on edge so it can spin like a
  // classic pickup.
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------ */
/*  Coin field                                                        */
/* ------------------------------------------------------------------ */

export class Coins {
  constructor(scene, rng) {
    this.scene = scene;
    this.total = COIN_TOTAL;
    this.collected = 0;
    this.items = [];
    this.complete = false;
    this.onCollect = null;
    this.onComplete = null;

    this.geometry = makeCoinGeometry();
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffc83d,
      emissive: 0xff9c1f,
      emissiveIntensity: 0.55,
      metalness: 0.95,
      roughness: 0.22,
    });
    this.glowTexture = makeGlowTexture();
    this.glowMaterial = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: 0xffd36a,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = this.pickPoints(rng);
    for (let i = 0; i < points.length; i++) {
      this.items.push(this.makeCoin(points[i], i));
    }
  }

  /* Build a shuffled field of road points and pick a well-spaced subset.
     Every candidate sits on a road centreline, so a car can reach it. */
  pickPoints(rng) {
    const candidates = [];
    const alongs = [];
    for (let t = -286; t <= 286; t += 26) alongs.push(t);
    for (let k = -6; k <= 6; k++) {
      const line = k * CITY.pitch;
      for (const t of alongs) {
        candidates.push({ x: line, z: t });
        candidates.push({ x: t, z: line });
      }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }

    const chosen = [];
    let gap = 18;
    while (chosen.length < this.total && gap >= 10) {
      for (const p of candidates) {
        if (chosen.length >= this.total) break;
        if (Math.abs(p.x) > 302 || Math.abs(p.z) > 302) continue;
        if (inDistrictCore(p.x, p.z)) continue;
        if (Math.hypot(p.x - SPAWN.x, p.z - SPAWN.z) < 16) continue;

        let clear = true;
        for (const q of chosen) {
          const dx = p.x - q.x;
          const dz = p.z - q.z;
          if (dx * dx + dz * dz < gap * gap) {
            clear = false;
            break;
          }
        }
        if (clear) chosen.push(p);
      }
      gap -= 2;
    }

    return chosen.slice(0, this.total);
  }

  makeCoin(point, index) {
    const group = new THREE.Group();
    const baseY = groundHeightAt(point.x, point.z) + HOVER;

    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);

    const glow = new THREE.Sprite(this.glowMaterial);
    glow.scale.set(3.4, 3.4, 1);
    group.add(glow);

    group.position.set(point.x, baseY, point.z);
    group.rotation.y = (index * 2.399) % (Math.PI * 2);
    this.scene.add(group);

    return {
      x: point.x,
      z: point.z,
      baseY,
      phase: (index * 2.399) % (Math.PI * 2),
      group,
      mesh,
      collected: false,
    };
  }

  update(dt, elapsed, focus) {
    const spin = elapsed * 2.1;
    for (const coin of this.items) {
      if (coin.collected) continue;

      coin.group.rotation.y = spin + coin.phase;
      coin.group.position.y = coin.baseY + Math.sin(elapsed * 1.8 + coin.phase) * 0.16;

      if (!focus) continue;
      const dx = focus.x - coin.x;
      const dz = focus.z - coin.z;
      const radius = focus.radius || PICKUP_RADIUS_FOOT;
      if (dx * dx + dz * dz > radius * radius) continue;
      if (focus.y !== undefined && focus.y - coin.baseY > MAX_PICKUP_HEIGHT) continue;

      this.collect(coin);
    }
  }

  collect(coin) {
    if (coin.collected) return;
    coin.collected = true;
    coin.group.visible = false;
    this.collected++;
    this.onCollect?.(this.collected, this.total);
    if (this.collected === this.total && !this.complete) {
      this.complete = true;
      this.onComplete?.();
    }
  }

  focusFor(player, car) {
    if (car) {
      return {
        x: car.x,
        z: car.z,
        y: car.kind === 'plane' ? car.y : groundHeightAt(car.x, car.z) + (car.hopY || 0),
        radius: car.kind === 'plane' ? 4.0 : PICKUP_RADIUS_CAR,
      };
    }
    return {
      x: player.x,
      z: player.z,
      y: player.y + (player.jumpY || 0),
      radius: PICKUP_RADIUS_FOOT,
    };
  }
}
