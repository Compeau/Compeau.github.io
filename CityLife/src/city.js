import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clamp, makeRng, makeCanvasTexture, lerp } from './utils.js';

export const CITY = {
  pitch: 52,
  grid: 6,
  blockHalf: 19,
  blockSize: 38,
  roadHalf: 7,
  nodeMin: -3,
  nodeMax: 3,
  limit: 164,
  sidewalkY: 0.16,
  blockOffset: 26, // block centers are 26 + 52*k
};

export function blockCenter(i) {
  return (i - (CITY.grid - 1) / 2) * CITY.pitch;
}

export function groundHeightAt(x, z) {
  const cx = CITY.blockOffset + CITY.pitch * Math.round((x - CITY.blockOffset) / CITY.pitch);
  const cz = CITY.blockOffset + CITY.pitch * Math.round((z - CITY.blockOffset) / CITY.pitch);
  if (Math.abs(x - cx) <= CITY.blockHalf - 0.15 && Math.abs(z - cz) <= CITY.blockHalf - 0.15) {
    return CITY.sidewalkY;
  }
  return 0;
}

/* ------------------------------------------------------------------ */
/*  Textures                                                          */
/* ------------------------------------------------------------------ */

function facadeTexture(aniso) {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#d9d6cf';
    ctx.fillRect(0, 0, w, h);

    // subtle grain
    for (let i = 0; i < 2600; i++) {
      const g = 150 + Math.random() * 90;
      ctx.fillStyle = `rgba(${g},${g},${g - 6},0.045)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }

    // panel seams
    ctx.strokeStyle = 'rgba(120,118,112,0.20)';
    ctx.lineWidth = 2;
    for (let y = 0; y <= h; y += 128) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.moveTo(0, y + 3.5); ctx.lineTo(w, y + 3.5); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,118,112,0.20)';
    }
    for (let x = 0; x <= w; x += 128) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
    }

    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const x = col * 128 + 28;
        const y = row * 128 + 30;
        const ww = 72;
        const hh = 66;

        // recess
        ctx.fillStyle = 'rgba(70,72,74,0.34)';
        ctx.fillRect(x - 4, y - 4, ww + 8, hh + 8);

        // glass
        const grad = ctx.createLinearGradient(x, y, x + ww, y + hh);
        grad.addColorStop(0, '#394a5b');
        grad.addColorStop(0.48, '#22303e');
        grad.addColorStop(1, '#151f2b');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, ww, hh);

        // reflected sky
        ctx.fillStyle = 'rgba(180,205,222,0.16)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + ww, y);
        ctx.lineTo(x + ww, y + hh * 0.42);
        ctx.closePath();
        ctx.fill();

        // mullion
        ctx.fillStyle = 'rgba(205,202,194,0.55)';
        ctx.fillRect(x + ww * 0.49, y, 2, hh);

        // sill + lintel
        ctx.fillStyle = 'rgba(250,248,242,0.55)';
        ctx.fillRect(x - 6, y + hh + 2, ww + 12, 5);
        ctx.fillStyle = 'rgba(90,88,84,0.18)';
        ctx.fillRect(x - 6, y - 7, ww + 12, 3);
      }
    }

    // plain patch used for roofs / solid faces
    ctx.fillStyle = '#d9d6cf';
    ctx.fillRect(0, 0, 18, 18);
  }, { anisotropy: aniso });
}

function shopTexture(aniso) {
  return makeCanvasTexture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#242321';
    ctx.fillRect(0, 0, w, h);

    for (let s = 0; s < 4; s++) {
      const x = s * 128;
      // warm window
      const grad = ctx.createLinearGradient(x + 12, 0, x + 116, 0);
      grad.addColorStop(0, '#b97837');
      grad.addColorStop(0.45, '#ffd08a');
      grad.addColorStop(1, '#a7602a');
      ctx.fillStyle = grad;
      ctx.fillRect(x + 11, 26, 106, 78);

      // interior silhouettes
      ctx.fillStyle = 'rgba(50,32,18,0.55)';
      ctx.fillRect(x + 22, 66, 18, 38);
      ctx.fillRect(x + 54, 58, 10, 46);
      ctx.fillRect(x + 78, 62, 24, 42);
      ctx.fillStyle = 'rgba(255,244,214,0.5)';
      ctx.fillRect(x + 30, 44, 8, 4);
      ctx.fillRect(x + 68, 40, 8, 4);

      // glass shine
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(x + 16, 104);
      ctx.lineTo(x + 58, 26);
      ctx.lineTo(x + 74, 26);
      ctx.lineTo(x + 32, 104);
      ctx.closePath();
      ctx.fill();

      // frame
      ctx.strokeStyle = '#161513';
      ctx.lineWidth = 7;
      ctx.strokeRect(x + 10, 25, 108, 80);

      // awning band
      ctx.fillStyle = s % 2 ? '#413d36' : '#4c4136';
      ctx.fillRect(x, 8, 128, 18);
      ctx.fillStyle = 'rgba(255,210,150,0.08)';
      ctx.fillRect(x, 8, 128, 3);

      ctx.fillStyle = '#1a1917';
      ctx.fillRect(x + 126, 0, 4, h);
    }
    // solid patch for tops
    ctx.fillStyle = '#242321';
    ctx.fillRect(0, 0, 18, 18);
  }, { anisotropy: aniso });
}

function concreteTexture(aniso) {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#a8a59b';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3200; i++) {
      const g = 120 + Math.random() * 90;
      ctx.fillStyle = `rgba(${g},${g},${g - 4},0.08)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2.5, 2.5);
    }
    // paving joints
    ctx.strokeStyle = 'rgba(70,70,64,0.30)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 2; i++) {
      const p = i * 128;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    for (let i = 0; i <= 2; i++) {
      const p = i * 128 + 3;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
    }
    ctx.fillStyle = '#a8a59b';
    ctx.fillRect(0, 0, 18, 18);
  }, { anisotropy: aniso });
}

function asphaltTexture(aniso) {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#5c5e60';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const g = 55 + Math.random() * 65;
      ctx.fillStyle = `rgba(${g},${g},${g},${0.06 + Math.random() * 0.1})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
    }
    ctx.strokeStyle = 'rgba(35,35,36,0.20)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      let x = Math.random() * w;
      let y = Math.random() * h;
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += (Math.random() - 0.5) * 40;
        y += (Math.random() - 0.5) * 40;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, { anisotropy: aniso });
}

/* ------------------------------------------------------------------ */
/*  Geometry helpers                                                  */
/* ------------------------------------------------------------------ */

const FACE = { PX: 0, NX: 1, PY: 2, NY: 3, PZ: 4, NZ: 5 };

function scaleFaceUV(geo, face, u1, v1) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < 4; i++) {
    const k = face * 4 + i;
    uv.setXY(k, uv.getX(k) * u1, uv.getY(k) * v1);
  }
}

function solidFaceUV(geo, face, u = 0.012, v = 0.012) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < 4; i++) {
    const k = face * 4 + i;
    uv.setXY(k, u, v);
  }
}

function paint(geo, color) {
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

function facadeBox(w, h, d, uTile = 10.4, vTile = 12.8) {
  const g = new THREE.BoxGeometry(w, h, d);
  scaleFaceUV(g, FACE.PX, d / uTile, h / vTile);
  scaleFaceUV(g, FACE.NX, d / uTile, h / vTile);
  scaleFaceUV(g, FACE.PZ, w / uTile, h / vTile);
  scaleFaceUV(g, FACE.NZ, w / uTile, h / vTile);
  solidFaceUV(g, FACE.PY);
  solidFaceUV(g, FACE.NY);
  return g;
}

function shopBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  scaleFaceUV(g, FACE.PX, d / 12, 1);
  scaleFaceUV(g, FACE.NX, d / 12, 1);
  scaleFaceUV(g, FACE.PZ, w / 12, 1);
  scaleFaceUV(g, FACE.NZ, w / 12, 1);
  solidFaceUV(g, FACE.PY, 0.01, 0.01);
  solidFaceUV(g, FACE.NY, 0.01, 0.01);
  return g;
}

function sidewalkBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  scaleFaceUV(g, FACE.PY, w / 3.6, d / 3.6);
  for (const f of [FACE.PX, FACE.NX, FACE.PZ, FACE.NZ]) solidFaceUV(g, f, 0.01, 0.01);
  solidFaceUV(g, FACE.NY, 0.01, 0.01);
  return g;
}

function quad(w, l, x, z, color, rotY = 0, y = 0.016) {
  const g = new THREE.PlaneGeometry(w, l);
  g.rotateX(-Math.PI / 2);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return paint(g, color);
}

function mergeToMesh(geos, material, { cast = false, receive = true } = {}) {
  if (!geos.length) return null;
  const merged = mergeGeometries(geos, false);
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

/* ------------------------------------------------------------------ */
/*  Atmosphere                                                        */
/* ------------------------------------------------------------------ */

export function buildAtmosphere(scene, renderer) {
  const aniso = renderer.capabilities.getMaxAnisotropy();

  const skyTex = makeCanvasTexture(512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2f5f96');
    grad.addColorStop(0.42, '#7ea5c4');
    grad.addColorStop(0.68, '#d9d6c6');
    grad.addColorStop(0.82, '#f4cfa2');
    grad.addColorStop(1, '#9b8f7d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    const sun = ctx.createRadialGradient(w * 0.72, h * 0.35, 4, w * 0.72, h * 0.35, 70);
    sun.addColorStop(0, 'rgba(255,244,214,0.95)');
    sun.addColorStop(0.3, 'rgba(255,205,140,0.45)');
    sun.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
  });
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = skyTex;

  scene.fog = new THREE.Fog(0xcbd5d6, 95, 470);

  const hemi = new THREE.HemisphereLight(0xbcd8ff, 0x8e7a60, 1.25);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe2b4, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -72;
  sun.shadow.camera.right = 72;
  sun.shadow.camera.top = 72;
  sun.shadow.camera.bottom = -72;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 280;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  const skyGeo = new THREE.SphereGeometry(850, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color('#3f6fa5') },
      horizonColor: { value: new THREE.Color('#f6d9b4') },
      sunColor: { value: new THREE.Color('#ffe6ba') },
      sunDir: { value: new THREE.Vector3(0.62, 0.24, 0.75).normalize() },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y * 1.6 + 0.08, 0.0, 1.0);
        vec3 col = mix(horizonColor, topColor, pow(h, 0.78));
        float sunAmount = max(dot(normalize(vDir), sunDir), 0.0);
        col += sunColor * pow(sunAmount, 180.0) * 1.4;
        col += sunColor * pow(sunAmount, 8.0) * 0.16;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  return { sun, sky, aniso };
}

/* ------------------------------------------------------------------ */
/*  City                                                              */
/* ------------------------------------------------------------------ */

export function buildCity(scene, renderer, aniso) {
  const rng = makeRng(20261206);
  const blocks = [];
  const buildings = [];
  const treeSpots = [];
  const lampSpots = [];
  const obstacles = [];
  const lawnGeos = [];
  const detailGeos = [];
  const shopGeos = [];
  const buildingGeos = [];
  const sidewalkGeos = [];
  const curbGeos = [];
  const markingGeos = [];

  const facadeTex = facadeTexture(aniso);
  const shopTex = shopTexture(aniso);
  const concreteTex = concreteTexture(aniso);
  const asphaltTex = asphaltTexture(aniso);
  asphaltTex.repeat.set(72, 72);

  const buildingMat = new THREE.MeshStandardMaterial({
    map: facadeTex, vertexColors: true, roughness: 0.9, metalness: 0.02,
  });
  const shopMat = new THREE.MeshStandardMaterial({
    map: shopTex, vertexColors: true, roughness: 0.62, metalness: 0.04,
    emissive: new THREE.Color('#ffd7a0'), emissiveMap: shopTex, emissiveIntensity: 0.35,
  });
  const detailMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.72, metalness: 0.12,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: concreteTex, vertexColors: true, roughness: 0.95, metalness: 0.0,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.82, metalness: 0.0,
  });
  const markingMat = new THREE.MeshBasicMaterial({
    vertexColors: true, toneMapped: false,
  });
  const lawnMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 0,
  });

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(342, 342),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: asphaltTex, roughness: 0.96, metalness: 0.02 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const outer = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 1400),
    new THREE.MeshStandardMaterial({ color: 0x6f7761, roughness: 1 })
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.06;
  scene.add(outer);

  const wallGeos = [];
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xa9a69c, roughness: 0.9 });
  const walls = [
    [0, -167, 336, 0.8], [0, 167, 336, 0.8],
    [-167, 0, 0.8, 336], [167, 0, 0.8, 336],
  ];
  for (const [x, z, w, d] of walls) {
    const g = new THREE.BoxGeometry(w, 1.1, d);
    g.translate(x, 0.55, z);
    wallGeos.push(g);
  }
  scene.add(mergeToMesh(wallGeos, wallMat, { receive: true }));

  // building tints
  const tints = [
    0xf1ece0, 0xd9d4c6, 0xc4cfd4, 0xd9c8b5, 0xb9c4bd,
    0xe4d3c0, 0xcbb9a8, 0xd8dde0, 0xe8dcc8, 0xbfc0bb,
  ];

  function addBuilding(cx, cz, w, d, h, color) {
    const g = facadeBox(w, h, d);
    paint(g, color);
    g.translate(cx, CITY.sidewalkY + h / 2, cz);
    buildingGeos.push(g);

    buildings.push({
      minX: cx - w / 2 - 0.2, maxX: cx + w / 2 + 0.2,
      minZ: cz - d / 2 - 0.2, maxZ: cz + d / 2 + 0.2,
      height: CITY.sidewalkY + h,
      cx, cz,
    });

    // ground floor shop band
    if (h > 6.5 && rng.chance(0.78)) {
      const bandH = 3.5;
      const sg = shopBox(w + 0.22, bandH, d + 0.22);
      paint(sg, rng.pick([0xffffff, 0xf0e2cd, 0xd9d3c8, 0xe8d5b8]));
      sg.translate(cx, CITY.sidewalkY + bandH / 2, cz);
      shopGeos.push(sg);
    }

    // parapet ring
    const py = CITY.sidewalkY + h;
    const pt = 0.42;
    for (const [dx, dz, pw, pd] of [
      [0, d / 2 - 0.1, w + 0.35, 0.4],
      [0, -d / 2 + 0.1, w + 0.35, 0.4],
      [w / 2 - 0.1, 0, 0.4, d + 0.35],
      [-w / 2 + 0.1, 0, 0.4, d + 0.35],
    ]) {
      const gg = new THREE.BoxGeometry(pw, pt, pd);
      paint(gg, color * 0.82);
      gg.translate(cx + dx, py + pt / 2, cz + dz);
      detailGeos.push(gg);
    }

    // rooftop clutter
    const acCount = rng.int(1, 3);
    for (let i = 0; i < acCount; i++) {
      const aw = rng.range(1.2, 2.8);
      const ad = rng.range(1.0, 2.2);
      const ah = rng.range(0.6, 1.4);
      const gg = new THREE.BoxGeometry(aw, ah, ad);
      paint(gg, rng.pick([0x7d8184, 0x9a9c98, 0x6e7478]));
      gg.translate(
        cx + rng.range(-w * 0.32, w * 0.32),
        py + ah / 2 + 0.1,
        cz + rng.range(-d * 0.32, d * 0.32)
      );
      detailGeos.push(gg);
    }
    if (h < 42 && rng.chance(0.34)) {
      const tx = cx + rng.range(-w * 0.24, w * 0.24);
      const tz = cz + rng.range(-d * 0.24, d * 0.24);
      const tank = new THREE.CylinderGeometry(1.15, 1.25, 2.0, 10);
      paint(tank, 0x8b6f56);
      tank.translate(tx, py + 2.1, tz);
      detailGeos.push(tank);
      const roof = new THREE.ConeGeometry(1.4, 0.8, 10);
      paint(roof, 0x6d5745);
      roof.translate(tx, py + 3.5, tz);
      detailGeos.push(roof);
    }
    if (h > 30 && rng.chance(0.4)) {
      const ant = new THREE.CylinderGeometry(0.06, 0.09, rng.range(3, 7), 5);
      paint(ant, 0x60666a);
      ant.translate(cx, py + 3, cz);
      detailGeos.push(ant);
    }
  }

  function addTree(x, z, groundY = CITY.sidewalkY, scale = 1) {
    treeSpots.push({ x, z, y: groundY, scale });
    obstacles.push({ x, z, r: 0.34 * scale, kind: 'tree' });
  }

  function addLamp(x, z, rot) {
    lampSpots.push({ x, z, rot, y: CITY.sidewalkY });
    obstacles.push({ x, z, r: 0.2, kind: 'lamp' });
  }

  for (let bi = 0; bi < CITY.grid; bi++) {
    for (let bj = 0; bj < CITY.grid; bj++) {
      const cx = blockCenter(bi);
      const cz = blockCenter(bj);
      blocks.push({ cx, cz, bi, bj });

      // sidewalk slab
      const slab = sidewalkBox(CITY.blockSize, CITY.sidewalkY, CITY.blockSize);
      paint(slab, rng.pick([0xffffff, 0xf6f2e8, 0xece8df]));
      slab.translate(cx, CITY.sidewalkY / 2, cz);
      sidewalkGeos.push(slab);

      // curb rim
      for (const [dx, dz, w, d] of [
        [0, 18.72, 38, 0.42], [0, -18.72, 38, 0.42],
        [18.72, 0, 0.42, 38], [-18.72, 0, 0.42, 38],
      ]) {
        const g = new THREE.BoxGeometry(w, 0.05, d);
        paint(g, 0xe2ddd0);
        g.translate(cx + dx, CITY.sidewalkY + 0.02, cz + dz);
        curbGeos.push(g);
      }

      // trees on the sidewalk edges
      for (const side of [0, 1, 2, 3]) {
        for (const t of [-12, 0, 12]) {
          if (rng.chance(0.35)) {
            let x = cx, z = cz;
            if (side === 0) { x += t; z += 17.1; }
            if (side === 1) { x += t; z -= 17.1; }
            if (side === 2) { x += 17.1; z += t; }
            if (side === 3) { x -= 17.1; z += t; }
            addTree(x, z, CITY.sidewalkY, rng.range(0.82, 1.18));
          }
        }
      }

      // corner lamps
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          if (rng.chance(0.34)) {
            addLamp(cx + sx * 16.3, cz + sz * 16.3, Math.atan2(sx, sz));
          }
        }
      }

      const park = rng.chance(0.1);
      if (park) {
        // park block
        const lawn = new THREE.BoxGeometry(31, 0.1, 31);
        paint(lawn, rng.pick([0x657a4f, 0x6e8054, 0x5d7149]));
        lawn.translate(cx, CITY.sidewalkY + 0.05, cz);
        lawnGeos.push(lawn);

        const pathA = new THREE.BoxGeometry(31, 0.035, 3.2);
        paint(pathA, 0xd2cab9);
        pathA.translate(cx, CITY.sidewalkY + 0.12, cz);
        lawnGeos.push(pathA);
        const pathB = new THREE.BoxGeometry(3.2, 0.035, 31);
        paint(pathB, 0xd2cab9);
        pathB.translate(cx, CITY.sidewalkY + 0.12, cz);
        lawnGeos.push(pathB);

        for (let i = 0; i < 7; i++) {
          addTree(
            cx + rng.range(-12.5, 12.5),
            cz + rng.range(-12.5, 12.5),
            CITY.sidewalkY + 0.12,
            rng.range(0.9, 1.35)
          );
        }
        // a couple of benches
        for (let i = 0; i < 2; i++) {
          const bx = cx + rng.range(-10, 10);
          const bz = cz + rng.range(-10, 10);
          const bench = new THREE.BoxGeometry(3.4, 0.32, 0.8);
          paint(bench, 0x7a5638);
          bench.translate(bx, CITY.sidewalkY + 0.45, bz);
          detailGeos.push(bench);
          const legs = new THREE.BoxGeometry(3.2, 0.35, 0.18);
          paint(legs, 0x3b3a36);
          legs.translate(bx, CITY.sidewalkY + 0.23, bz);
          detailGeos.push(legs);
        }
        continue;
      }

      const pattern = rng.pick(['quad', 'quad', 'quad', 'duo', 'tower', 'duo']);
      const distToCenter = Math.max(Math.abs(cx), Math.abs(cz)) / 130;
      const heightScale = clamp(1.35 - distToCenter, 0.38, 1.15);

      if (pattern === 'tower') {
        const w = rng.range(21, 25);
        const d = rng.range(21, 25);
        const h = rng.range(24, 42) + rng.range(0, 34) * heightScale;
        const color = rng.pick(tints);
        addBuilding(cx, cz, w, d, h, color);
        if (rng.chance(0.55)) {
          const w2 = w * 0.68;
          const d2 = d * 0.68;
          const h2 = rng.range(10, 24);
          addBuilding(cx, cz, w2, d2, h + h2, color);
        }
      } else if (pattern === 'duo') {
        const alongX = rng.chance(0.5);
        for (const s of [-1, 1]) {
          const w = alongX ? rng.range(13, 15) : rng.range(20, 24);
          const d = alongX ? rng.range(20, 24) : rng.range(13, 15);
          const x = cx + (alongX ? s * 7.8 : 0) + rng.range(-0.4, 0.4);
          const z = cz + (alongX ? 0 : s * 7.8) + rng.range(-0.4, 0.4);
          const h = rng.range(10, 22) + rng.range(0, 26) * heightScale;
          addBuilding(x, z, w, d, h, rng.pick(tints));
        }
      } else {
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            if (rng.chance(0.16)) {
              // little plaza with a tree
              addTree(cx + sx * 8 + rng.range(-2, 2), cz + sz * 8 + rng.range(-2, 2), CITY.sidewalkY, rng.range(0.85, 1.1));
              continue;
            }
            const w = rng.range(10.5, 14);
            const d = rng.range(10.5, 14);
            const x = cx + sx * 7.9 + rng.range(-0.7, 0.7);
            const z = cz + sz * 7.9 + rng.range(-0.7, 0.7);
            const h = rng.range(7, 16) + rng.range(0, 26) * heightScale;
            addBuilding(x, z, w, d, h, rng.pick(tints));
          }
        }
      }
    }
  }

  // road markings
  const white = 0xf2efe6;
  const yellow = 0xe8c35c;
  for (const line of [-156, -104, -52, 0, 52, 104, 156]) {
    // dashes along north-south roads
    for (let z = -149; z <= 149; z += 9) {
      if (Math.abs(z - 52 * Math.round(z / 52)) < 11) continue;
      markingGeos.push(quad(0.16, 3.4, line, z, yellow));
    }
    // dashes along east-west roads
    for (let x = -149; x <= 149; x += 9) {
      if (Math.abs(x - 52 * Math.round(x / 52)) < 11) continue;
      markingGeos.push(quad(3.4, 0.16, x, line, yellow));
    }
  }
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const x0 = i * CITY.pitch;
      const z0 = j * CITY.pitch;
      for (const s of [-5, -3, -1, 1, 3, 5]) {
        markingGeos.push(quad(1.05, 2.7, x0 + s, z0 - 9.6, white));
        markingGeos.push(quad(1.05, 2.7, x0 + s, z0 + 9.6, white));
        markingGeos.push(quad(1.05, 2.7, x0 - 9.6, z0 + s, white, Math.PI / 2));
        markingGeos.push(quad(1.05, 2.7, x0 + 9.6, z0 + s, white, Math.PI / 2));
      }
    }
  }

  scene.add(mergeToMesh(buildingGeos, buildingMat, { cast: true, receive: true }));
  scene.add(mergeToMesh(shopGeos, shopMat, { cast: true, receive: true }));
  scene.add(mergeToMesh(detailGeos, detailMat, { cast: true, receive: true }));
  scene.add(mergeToMesh(sidewalkGeos, sidewalkMat, { cast: true, receive: true }));
  scene.add(mergeToMesh(curbGeos, curbMat, { cast: false, receive: true }));
  scene.add(mergeToMesh(lawnGeos, lawnMat, { cast: false, receive: true }));
  scene.add(mergeToMesh(markingGeos, markingMat, { cast: false, receive: false }));

  /* -------- trees (instanced) -------- */
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.23, 2.5, 6);
  trunkGeo.translate(0, 1.25, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4b34, roughness: 0.95 });
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;

  const blobs = [];
  const blobDefs = [
    [0, 3.4, 0, 1.65], [0.85, 3.0, 0.35, 1.05], [-0.8, 3.05, -0.3, 1.0],
    [0.2, 2.65, -0.75, 0.9], [-0.25, 3.9, 0.35, 0.85],
  ];
  for (const [x, y, z, r] of blobDefs) {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1, 0.92, 1);
    g.translate(x, y, z);
    blobs.push(g);
  }
  const leafGeo = mergeGeometries(blobs, false);
  const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.0 });
  const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, treeSpots.length);
  leafMesh.castShadow = true;
  leafMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const leafColors = ['#557a3c', '#63854a', '#486d36', '#6d8a4a', '#3f6233'];
  const trunkColor = new THREE.Color(0xffffff);
  treeSpots.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    trunkMesh.setMatrixAt(i, dummy.matrix);
    leafMesh.setMatrixAt(i, dummy.matrix);
    trunkMesh.setColorAt(i, trunkColor);
    leafMesh.setColorAt(i, new THREE.Color(rng.pick(leafColors)));
  });
  trunkMesh.instanceMatrix.needsUpdate = true;
  leafMesh.instanceMatrix.needsUpdate = true;
  scene.add(trunkMesh, leafMesh);

  /* -------- street lamps (instanced) -------- */
  const poleGeos = [];
  const pole = new THREE.CylinderGeometry(0.075, 0.11, 4.7, 6);
  pole.translate(0, 2.35, 0);
  poleGeos.push(pole);
  const arm = new THREE.BoxGeometry(0.95, 0.09, 0.1);
  arm.translate(0.42, 4.66, 0);
  poleGeos.push(arm);
  const poleMesh = new THREE.InstancedMesh(
    mergeGeometries(poleGeos, false),
    new THREE.MeshStandardMaterial({ color: 0x2e3336, roughness: 0.55, metalness: 0.5 }),
    lampSpots.length
  );
  poleMesh.castShadow = true;

  const headGeo = new THREE.BoxGeometry(0.52, 0.12, 0.26);
  headGeo.translate(0.86, 4.58, 0);
  const headMesh = new THREE.InstancedMesh(
    headGeo,
    new THREE.MeshStandardMaterial({
      color: 0xffe6b8, emissive: 0xffd08a, emissiveIntensity: 0.6, roughness: 0.4,
    }),
    lampSpots.length
  );
  lampSpots.forEach((l, i) => {
    dummy.position.set(l.x, l.y, l.z);
    dummy.rotation.set(0, l.rot, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poleMesh.setMatrixAt(i, dummy.matrix);
    headMesh.setMatrixAt(i, dummy.matrix);
  });
  poleMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
  scene.add(poleMesh, headMesh);

  /* -------- distant skyline -------- */
  const skylineGeos = [];
  const skyTints = [0x8d9da5, 0x7e909a, 0x9aa7ab, 0x74868f, 0xa3adaf];
  for (let i = 0; i < 74; i++) {
    const a = rng.range(0, Math.PI * 2);
    const radius = rng.range(220, 340);
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    const w = rng.range(12, 30);
    const d = rng.range(12, 30);
    const h = rng.range(18, 74) + (rng.chance(0.15) ? rng.range(20, 55) : 0);
    const g = new THREE.BoxGeometry(w, h, d);
    paint(g, rng.pick(skyTints));
    g.translate(x, h / 2 - 0.2, z);
    skylineGeos.push(g);
  }
  const skyline = mergeToMesh(
    skylineGeos,
    new THREE.MeshLambertMaterial({ vertexColors: true }),
    { cast: false, receive: false }
  );
  scene.add(skyline);

  return {
    blocks,
    buildings,
    treeSpots,
    lampSpots,
    obstacles,
    groundHeightAt,
  };
}
