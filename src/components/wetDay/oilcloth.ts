/**
 * OILCLOTH (art entry C11): what every waterproof is made of. Its creases are a picture
 * of slopes, made here once, the first time it rains; the folds you see from across the
 * square are in the cloth itself (`rainMac.ts`).
 */
import * as THREE from 'three';

const SIZE = 256;
/** Metres of cloth to one repeat of it. */
export const CREASE_METRES = 0.46;

/** Smooth hills and hollows that repeat, `nx` by `ny` to the picture. */
function hills(nx: number, ny: number, seed: number) {
  const slope = Float32Array.from({ length: nx * ny * 2 }, (_, i) => {
    const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  });
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (u: number, v: number) => {
    const x = (u - Math.floor(u)) * nx;
    const y = (v - Math.floor(v)) * ny;
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [a, b] = [x - i, y - j];
    const at = (di: number, dj: number) => {
      const k = (((j + dj) % ny) * nx + ((i + di) % nx)) * 2;
      return slope[k] * (a - di) + slope[k + 1] * (b - dj);
    };
    const s = fade(a);
    const top = at(0, 0) + (at(1, 0) - at(0, 0)) * s;
    const low = at(0, 1) + (at(1, 1) - at(0, 1)) * s;
    return top + (low - top) * fade(b);
  };
}

/** How high the cloth stands at a place, 0 to 1 and a little over: ridges where it has been folded. */
export function creases() {
  const bend = hills(3, 3, 1);
  const turn = hills(4, 3, 2);
  const long = hills(5, 3, 3);
  const cross = hills(4, 6, 4);
  const small = hills(11, 9, 5);
  const ridge = (h: number) => (1 - Math.min(1, Math.abs(h) * 2.6)) ** 2;
  return (u: number, v: number) => {
    const x = u + 0.09 * bend(u, v);
    const y = v + 0.09 * turn(u, v);
    return 0.62 * ridge(long(x, y)) + 0.42 * ridge(cross(x, y)) + 0.16 * ridge(small(x, y));
  };
}

function creaseMap(): THREE.DataTexture {
  const height = creases();
  const h = new Float32Array(SIZE * SIZE);
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) h[j * SIZE + i] = height(i / SIZE, j / SIZE);
  const data = new Uint8Array(SIZE * SIZE * 4);
  const normal = new THREE.Vector3();
  const wrap = (i: number) => (i + SIZE) % SIZE;
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      normal
        .set(
          h[j * SIZE + wrap(i - 1)] - h[j * SIZE + wrap(i + 1)],
          h[wrap(j - 1) * SIZE + i] - h[wrap(j + 1) * SIZE + i],
          0.12
        )
        .normalize();
      const k = (j * SIZE + i) * 4;
      data[k] = 127.5 + normal.x * 127.5;
      data[k + 1] = 127.5 + normal.y * 127.5;
      data[k + 2] = 127.5 + normal.z * 127.5;
      data[k + 3] = 255;
    }
  const map = new THREE.DataTexture(data, SIZE, SIZE);
  map.name = 'oilcloth-creases';
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

let cloth: THREE.MeshStandardMaterial | null = null;
/** Wet waxed cotton: a soft shine that the creases break up. */
export const oilcloth = () =>
  (cloth ??= new THREE.MeshStandardMaterial({
    name: 'rain-mac',
    vertexColors: true,
    roughness: 0.56,
    metalness: 0,
    side: THREE.DoubleSide,
    normalMap: creaseMap(),
    normalScale: new THREE.Vector2(0.52, 0.52),
  }));
