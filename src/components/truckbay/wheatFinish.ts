/**
 * WHEAT AS A SURFACE (art entry D6): a heap of it, and a sheet of it falling.
 * Two small tiles made here, no picture files. A heap's tile is 0.36 m wide, so
 * its kernels are drawn about twice life size and still read from the yard.
 */
import * as THREE from 'three';
import {
  createColorDataTexture,
  createLinearDataTexture,
  fbmNoise,
  getTexture,
} from '../../utils/textureGenerator';

const SIZE = 256;
const KERNELS = 760;

const scatter = (n: number): number => {
  let h = Math.imul(n ^ 0x2f6b1d3, 0x2545f491);
  h = Math.imul(h ^ (h >>> 15), 0x9e3779b1);
  return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
};

/** Height and kernel number at each texel: kernels laid over one another, wrapping at the edges. */
const kernels = (() => {
  let made: { height: Float32Array; which: Int16Array } | undefined;
  return () => {
    if (made) return made;
    const height = new Float32Array(SIZE * SIZE);
    const which = new Int16Array(SIZE * SIZE).fill(-1);
    for (let k = 0; k < KERNELS; k += 1) {
      const cx = scatter(k * 5 + 1) * SIZE;
      const cy = scatter(k * 5 + 2) * SIZE;
      const turn = scatter(k * 5 + 3) * Math.PI;
      const long = 10.5 + 3 * scatter(k * 5 + 4);
      const wide = long * 0.47;
      const lift = 0.35 + 0.65 * (k / KERNELS);
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      const reach = Math.ceil(long);
      for (let dy = -reach; dy <= reach; dy += 1)
        for (let dx = -reach; dx <= reach; dx += 1) {
          const u = (dx * c + dy * s) / long;
          const v = (-dx * s + dy * c) / wide;
          const r = u * u + v * v;
          if (r >= 1) continue;
          // The crease down a grain of wheat.
          const crease = 0.2 * Math.exp(-(v * v) / 0.018) * (1 - u * u);
          const h = lift + 0.42 * Math.sqrt(1 - r) - crease;
          const x = (((Math.floor(cx) + dx) % SIZE) + SIZE) % SIZE;
          const y = (((Math.floor(cy) + dy) % SIZE) + SIZE) % SIZE;
          const at = y * SIZE + x;
          if (h > height[at]) {
            height[at] = h;
            which[at] = k;
          }
        }
    }
    made = { height, which };
    return made;
  };
})();

const colourTile = () =>
  getTexture('grain-lorry-wheat', () => {
    const { height, which } = kernels();
    const data = new Uint8Array(SIZE * SIZE * 4);
    for (let i = 0; i < SIZE * SIZE; i += 1) {
      const k = which[i];
      const tone = k < 0 ? 0 : 0.84 + 0.16 * scatter(k * 3 + 11);
      const deep = k < 0 ? 0.34 : 0.7 + 0.3 * Math.min(1, height[i] / 1.25);
      const red = k >= 0 && scatter(k * 3 + 12) > 0.86 ? 1 : 0;
      const shade = tone * deep;
      data[i * 4] = Math.round((k < 0 ? 186 : 250) * (k < 0 ? 0.8 : shade));
      data[i * 4 + 1] = Math.round((k < 0 ? 130 : 194 - 26 * red) * (k < 0 ? 0.8 : shade));
      data[i * 4 + 2] = Math.round((k < 0 ? 58 : 98 - 20 * red) * (k < 0 ? 0.8 : shade));
      data[i * 4 + 3] = 255;
    }
    return createColorDataTexture(data, SIZE, SIZE);
  });

const normalTile = () =>
  getTexture('grain-lorry-wheat-normal', () => {
    const { height } = kernels();
    const at = (x: number, y: number) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
    const data = new Uint8Array(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y += 1)
      for (let x = 0; x < SIZE; x += 1) {
        const nx = -(at(x + 1, y) - at(x - 1, y)) * 1.6;
        const ny = -(at(x, y + 1) - at(x, y - 1)) * 1.6;
        const length = Math.hypot(nx, ny, 1);
        const i = (y * SIZE + x) * 4;
        data[i] = Math.round((nx / length) * 127.5 + 127.5);
        data[i + 1] = Math.round((ny / length) * 127.5 + 127.5);
        data[i + 2] = Math.round((1 / length) * 127.5 + 127.5);
        data[i + 3] = 255;
      }
    return createLinearDataTexture(data, SIZE, SIZE);
  });

/** The dock's lamps on wheat after dark: warm, and only where the wheat's own print is light. */
const LAMPLIT_WHEAT = new THREE.Color('#ffca8a');
const LAMPLIT = 0.44;
/** By day: light that finds its way out through the kernels, so a heap in the shade stays gold. */
const THROUGH = 0.11;
/**
 * Where the lamps light the yard themselves (E11), wheat straight under one
 * takes so much of it that its gold burns out to pink. There it is this dark.
 */
const UNDER_LAMPS = new THREE.Color(0.33, 0.35, 0.26);
const plain = new WeakMap<THREE.Material, THREE.Color>();
/**
 * `night` is how far the yard's lamps are up, 0..1, and `lit` how much of that
 * falls on this wheat. The painted lamp pools light nothing, so the wheat is
 * told; lamps that light by themselves (`theirOwn`) need it told darker.
 */
export function lampLightWheat(
  material: THREE.MeshStandardMaterial,
  night: number,
  lit: number,
  theirOwn: boolean
): void {
  material.emissiveIntensity = THROUGH * (1 - night) + (theirOwn ? 0 : LAMPLIT * lit);
  let own = plain.get(material);
  if (!own) plain.set(material, (own = material.color.clone()));
  const share = theirOwn ? lit : 0;
  material.color.setRGB(
    own.r * (1 + (UNDER_LAMPS.r - 1) * share),
    own.g * (1 + (UNDER_LAMPS.g - 1) * share),
    own.b * (1 + (UNDER_LAMPS.b - 1) * share)
  );
}
const lamplit = (material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
  material.emissive.copy(LAMPLIT_WHEAT);
  material.emissiveMap = material.map;
  material.emissiveIntensity = THROUGH;
  return material;
};

/** Metres of a heap one tile covers. */
const TILE_METRES = 0.36;

/**
 * A heap of wheat. Its shapes give their uv in metres. The texture is this
 * material's own copy, so a load can slide without the mound moving with it.
 */
export function createHeapMaterial(name: string): THREE.MeshStandardMaterial {
  const map = colourTile().clone();
  const normalMap = normalTile().clone();
  for (const texture of [map, normalMap]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.setScalar(1 / TILE_METRES);
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }
  return lamplit(
    new THREE.MeshStandardMaterial({
      name,
      map,
      normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.78,
      metalness: 0,
    })
  );
}

/** Noise that meets itself where the tile ends: the one end is faded over the other. */
const falling = (x: number, y: number, rows: number, per: number, octaves: number): number => {
  const over = y / rows;
  return (
    fbmNoise(x, 40 + y * per, octaves) * (1 - over) +
    fbmNoise(x, 40 + (y - rows) * per, octaves) * over
  );
};

/**
 * The falling sheet: streaks as long as a kernel falls in an eye's blink, solid
 * in the middle and coming apart at both edges. Its shape's colours carry an alpha
 * of their own (`writeSheet`): where the run is thin, the print is worn to threads.
 */
export function createSheetMaterial(): THREE.MeshStandardMaterial {
  const W = 256;
  const H = 256;
  const map = getTexture('grain-lorry-sheet', () => {
    const data = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y += 1)
      for (let x = 0; x < W; x += 1) {
        const u = (x + 0.5) / W;
        // Streaks drawn out down the fall, eight times as long as wide.
        const strand = falling(x * 0.4, y, H, 0.05, 3);
        const fleck = falling(x * 0.6 + 31, y, H, 0.17, 2);
        const light = 0.62 + 0.42 * (strand - 0.5) + 0.6 * (fleck - 0.5);
        const shade = Math.max(0.6, Math.min(1, light + 0.28));
        const rim = Math.min(u, 1 - u) * 2;
        const cover = Math.min(1, rim * 4.2) * 0.85 + 0.55 * (fleck - 0.38) + 0.3 * (strand - 0.4);
        const i = (y * W + x) * 4;
        data[i] = Math.round(252 * shade);
        data[i + 1] = Math.round(198 * shade);
        data[i + 2] = Math.round(104 * shade);
        data[i + 3] = Math.round(255 * Math.max(0, Math.min(1, cover)));
      }
    return createColorDataTexture(data, W, H);
  }).clone();
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return lamplit(
    new THREE.MeshStandardMaterial({
      name: 'grain-lorry-sheet',
      map,
      vertexColors: true,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0,
    })
  );
}

/** One puff of dust: a soft patch with torn edges, all of its shape in the alpha. */
export function createDustMaterial(): THREE.MeshStandardMaterial {
  const N = 64;
  const map = getTexture('grain-lorry-dust', () => {
    const data = new Uint8Array(N * N * 4).fill(255);
    for (let y = 0; y < N; y += 1)
      for (let x = 0; x < N; x += 1) {
        const r = Math.hypot((x + 0.5) / N - 0.5, (y + 0.5) / N - 0.5) * 2;
        const cloud = fbmNoise(x * 0.09 + 3, y * 0.09 + 7, 3);
        const soft = Math.max(0, 1 - r) ** 1.5;
        const torn = Math.max(0, Math.min(1, (cloud - 0.22) * 1.9));
        data[(y * N + x) * 4 + 3] = Math.round(255 * soft * torn);
      }
    return createColorDataTexture(data, N, N);
  });
  return new THREE.MeshStandardMaterial({
    name: 'grain-intake-dust',
    color: '#d8c193',
    map,
    transparent: true,
    opacity: 0,
    roughness: 1,
    metalness: 0,
    depthWrite: false,
  });
}
