import * as THREE from "three";
import { createNoise3D } from "simplex-noise";

// PRNG kecil yang bisa di-seed, supaya bentuk basreng selalu sama tiap dimuat.
export function mulberry32(seed: number) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Satu tile tekstur = TILE satuan dunia. Lebar stik sekitar 0.82, jadi skala serpihan daun dan pori cocok dengan foto.
const TILE = 1.8;

export interface BasrengChunk {
  geometry: THREE.BufferGeometry;
  center: THREE.Vector3;
  dir: THREE.Vector3;
  dist: number;
  spin: THREE.Vector3;
  drift: THREE.Vector3;
  phase: number;
  speed: number;
}

export interface Crumb {
  start: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  stretch: THREE.Vector3;
  rot: THREE.Vector3;
}

export interface LeafFlake {
  start: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  rot: THREE.Vector3;
  tint: number;
}

interface BasrengOptions {
  seed?: number;
  L?: number;
  W?: number;
  T?: number;
  nx?: number;
  ny?: number;
  nz?: number;
}

/**
 * Satu stik basreng original daun jeruk yang sudah dipotong jadi beberapa pecahan.
 *
 * Proporsi mengikuti foto produk: stik pipih memanjang (panjang kira kira 6,5 kali lebar,
 * tebal kira kira 0,55 kali lebar), sudut membulat tipis, dan ujung potongan tidak rapi.
 *
 * Stik dibagi jadi grid kotak (BoxGeometry), lalu semua vertex dideformasi dengan fungsi
 * yang hanya bergantung pada posisi awal. Sisi yang berbagi bidang punya vertex di posisi
 * yang sama, jadi hasil deformasinya juga sama. Saat utuh permukaannya mulus tanpa celah,
 * tetapi tiap pecahan bisa terlepas dengan bidang patahan bergerigi. UV juga dihitung dari
 * posisi awal supaya tekstur menyambung antar pecahan.
 */
export function buildBasreng(opts: BasrengOptions = {}) {
  const { seed = 21, L = 5.4, W = 0.82, T = 0.45, nx = 8, ny = 2, nz = 1 } = opts;

  const rand = mulberry32(seed);
  const nA = createNoise3D(rand);
  const nB = createNoise3D(rand);
  const nC = createNoise3D(rand);
  const nF = createNoise3D(rand);
  const nS = createNoise3D(rand);
  const nV = createNoise3D(rand);

  const cuts = (n: number, size: number, jitter: number) => {
    const a = [-size / 2];
    for (let i = 1; i < n; i++) a.push(-size / 2 + (size * i) / n + (rand() - 0.5) * (size / n) * jitter);
    a.push(size / 2);
    return a;
  };
  const xs = cuts(nx, L, 0.7);
  const ys = cuts(ny, W, 0.3);
  const zs = cuts(nz, T, 0.3);

  const hx = L / 2;
  const hy = W / 2;
  const hz = T / 2;

  function deform(x0: number, y0: number, z0: number) {
    let u = y0 / hy;
    let v = z0 / hz;
    const w = x0 / hx;
    const aw = Math.abs(w);
    const edge = Math.max(Math.abs(u), Math.abs(v), aw);
    const outer = smoothstep(0.9, 1.0, edge); // 1 = kulit luar, 0 = bagian dalam (patahan)
    const interior = 1 - smoothstep(0.5, 0.98, edge);

    // Penampang kotak dengan sudut membulat tipis (superellipse pangkat 6).
    const m = Math.max(Math.abs(u), Math.abs(v));
    if (m > 1e-6) {
      const r = Math.pow(Math.pow(Math.abs(u), 6) + Math.pow(Math.abs(v), 6), 1 / 6);
      u *= m / r;
      v *= m / r;
    }

    // Di ujung, penampang sedikit mengecil dan membulat.
    const endRound = smoothstep(0.9, 1.0, aw);
    const cornerXY = endRound * Math.pow(Math.abs(u), 4) * 0.35;

    // Lebar dan tebal hampir rata (basreng diiris), sedikit bergelombang.
    const ws = 1 + 0.05 * nA(x0 * 0.45, 3.1, 7.7) - 0.06 * endRound;
    const ts = 0.96 + 0.07 * nB(x0 * 0.55, 1.3, 2.9) - 0.08 * endRound;
    let x = x0 - Math.sign(x0) * cornerXY * 0.25;
    let y = u * hy * ws;
    let z = v * hz * ts;

    // Ujung potongan tidak rapi.
    x += 0.05 * nC(y0 * 2.2, z0 * 2.2, x0 * 0.3) * smoothstep(0.8, 1, aw);

    // Bidang patahan bergerigi (hanya terasa di bagian dalam).
    x += 0.11 * interior * (1 - smoothstep(0.75, 0.95, aw)) * nA(y0 * 2.6, z0 * 2.6, x0 * 1.3 + 10);
    y += 0.035 * interior * nB(x0 * 2.3, z0 * 2.8, 5);
    z += 0.04 * interior * nC(x0 * 2.2, y0 * 2.2, 9);

    // Permukaan: benjolan lebar yang sangat halus dan gelombang kecil.
    y += 0.012 * nA(x0 * 2.2, y0 * 2.2, z0 * 2.2 + 20) + 0.004 * nV(x0 * 9, y0 * 9, z0 * 9);
    z += 0.014 * nB(x0 * 2.2, y0 * 2.2, z0 * 2.2 + 40) + 0.004 * nV(x0 * 9 + 7, y0 * 9, z0 * 9);

    // Melengkung pelan dan sedikit terpelintir seperti di foto.
    y += 0.16 * w * w - 0.06;
    z += 0.05 * w * w;
    const ang = 0.14 * w;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    return { x, y: y * c - z * s, z: y * s + z * c, outer };
  }

  // Warna dasar datang dari tekstur. Vertex color hanya variasi halus yang dikalikan ke tekstur.
  const cBase = new THREE.Color(0.93, 0.92, 0.87);
  const cInner = new THREE.Color(0.97, 0.96, 0.92);
  const cFried = new THREE.Color(0.9, 0.84, 0.74);
  const tmp = new THREE.Color();

  function colorAt(x0: number, y0: number, z0: number, outer: number) {
    tmp.copy(cInner).lerp(cBase, outer);
    // Bekas goreng tipis (basreng original hampir tidak kecoklatan).
    const fry = smoothstep(0.35, 1.0, nF(x0 * 1.4, y0 * 1.4, z0 * 1.4)) * outer;
    tmp.lerp(cFried, fry * 0.35);
    const g = 0.025 * nS(x0 * 3, y0 * 3, z0 * 3);
    tmp.r += g;
    tmp.g += g;
    tmp.b += g;
    return tmp;
  }

  // UV planar per sisi kotak dari posisi awal, konsisten antar pecahan.
  const uvOffset = {
    px: [0.13, 0.71],
    nx: [0.52, 0.29],
    py: [0.37, 0.05],
    ny: [0.81, 0.47],
    pz: [0.0, 0.0],
    nz: [0.43, 0.61],
  };
  function uvAt(nxv: number, nyv: number, nzv: number, x0: number, y0: number, z0: number) {
    if (Math.abs(nzv) > 0.5) {
      const o = nzv > 0 ? uvOffset.pz : uvOffset.nz;
      return [x0 / TILE + o[0], y0 / TILE + o[1]];
    }
    if (Math.abs(nyv) > 0.5) {
      const o = nyv > 0 ? uvOffset.py : uvOffset.ny;
      return [x0 / TILE + o[0], z0 / TILE + o[1]];
    }
    const o = nxv > 0 ? uvOffset.px : uvOffset.nx;
    return [y0 / TILE + o[0], z0 / TILE + o[1]];
  }

  const chunks: BasrengChunk[] = [];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      for (let k = 0; k < nz; k++) {
        const sx = xs[i + 1] - xs[i];
        const sy = ys[j + 1] - ys[j];
        const sz = zs[k + 1] - zs[k];
        // Jumlah segmen sama per kolom dan baris supaya vertex di bidang bersama tepat berimpit.
        const geo = new THREE.BoxGeometry(sx, sy, sz, 44, 12, 12);
        geo.translate((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2, (zs[k] + zs[k + 1]) / 2);

        const pos = geo.attributes.position;
        const nrm = geo.attributes.normal;
        const uv = geo.attributes.uv;
        const colors = new Float32Array(pos.count * 3);
        for (let n = 0; n < pos.count; n++) {
          const x0 = pos.getX(n);
          const y0 = pos.getY(n);
          const z0 = pos.getZ(n);
          const [uu, vv] = uvAt(nrm.getX(n), nrm.getY(n), nrm.getZ(n), x0, y0, z0);
          uv.setXY(n, uu, vv);
          const d = deform(x0, y0, z0);
          pos.setXYZ(n, d.x, d.y, d.z);
          const col = colorAt(x0, y0, z0, d.outer);
          colors[n * 3] = col.r;
          colors[n * 3 + 1] = col.g;
          colors[n * 3 + 2] = col.b;
        }
        geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        geo.computeVertexNormals();
        geo.computeBoundingBox();
        const center = new THREE.Vector3();
        geo.boundingBox?.getCenter(center);
        geo.translate(-center.x, -center.y, -center.z);

        // Parameter ledakan per pecahan.
        const dir = center
          .clone()
          .multiply(new THREE.Vector3(0.55, 1.8, 2.4))
          .add(new THREE.Vector3((rand() - 0.5) * 1.2, (rand() - 0.5) * 1.6, (rand() - 0.35) * 2.2))
          .normalize();
        chunks.push({
          geometry: geo,
          center,
          dir,
          dist: 1.6 + rand() * 2.6,
          spin: new THREE.Vector3((rand() - 0.5) * 7, (rand() - 0.5) * 7, (rand() - 0.5) * 7),
          drift: new THREE.Vector3((rand() - 0.5) * 0.5, (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.5),
          phase: rand() * Math.PI * 2,
          speed: 0.4 + rand() * 0.6,
        });
      }
    }
  }

  // Remahan: potongan kecil basreng dan serpihan daun jeruk.
  const inside = () => new THREE.Vector3((rand() - 0.5) * L * 0.9, (rand() - 0.5) * W * 0.6, (rand() - 0.5) * T * 0.6);
  const outward = (min: number, range: number) =>
    new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.3).normalize().multiplyScalar(min + rand() * range);
  const spinVec = () => new THREE.Vector3(rand() * 6, rand() * 6, rand() * 6);

  const crumbs: Crumb[] = [];
  for (let n = 0; n < 220; n++) {
    crumbs.push({
      start: inside(),
      vel: outward(1.5, 4.5),
      scale: 0.022 + Math.pow(rand(), 2.5) * 0.07,
      stretch: new THREE.Vector3(1 + rand() * 1.2, 0.7 + rand() * 0.5, 0.5 + rand() * 0.4),
      rot: spinVec(),
    });
  }
  const leaves: LeafFlake[] = [];
  for (let n = 0; n < 70; n++) {
    leaves.push({
      start: inside(),
      vel: outward(1.2, 4),
      scale: 0.025 + Math.pow(rand(), 2) * 0.06,
      rot: spinVec(),
      tint: rand(),
    });
  }

  return { chunks, crumbs, leaves };
}

/** Gumpalan kecil basreng untuk remahan, lengkap dengan UV dan vertex color putih. */
export function buildCrumbGeometry(seed = 5) {
  const rand = mulberry32(seed);
  const n3 = createNoise3D(rand);
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(1 + 0.28 * n3(v.x * 1.4, v.y * 1.4, v.z * 1.4) + 0.08 * n3(v.x * 4, v.y * 4, v.z * 4));
    // Dipipihkan sedikit supaya mirip patahan kotak, bukan bola.
    pos.setXYZ(
      i,
      Math.sign(v.x) * Math.pow(Math.abs(v.x), 0.75),
      Math.sign(v.y) * Math.pow(Math.abs(v.y), 0.75),
      Math.sign(v.z) * Math.pow(Math.abs(v.z), 0.75),
    );
  }
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3));
  geo.computeVertexNormals();
  return geo;
}

/** Serpihan daun jeruk: bentuk sobekan tidak beraturan yang pipih. */
export function buildLeafGeometry(seed = 9) {
  const rand = mulberry32(seed);
  const shape = new THREE.Shape();
  const k = 9;
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2;
    const r = 0.6 + rand() * 0.45;
    const x = Math.cos(a) * r * 1.3;
    const y = Math.sin(a) * r * 0.8;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}
