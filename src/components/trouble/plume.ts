import * as THREE from 'three';

/**
 * PLUMES: smoke that rises, dust that hangs, flour that falls (B5, and for
 * whoever needs smoke next).
 *
 * Every puff is a pure function of the plume's clock: where it is, how big and
 * how thick all follow from its age. So a held frame holds the smoke, two
 * pictures of one moment are the same picture, and nothing has to be simulated
 * to find out what a plume looks like after ten minutes.
 *
 * All the plumes of one owner share one mesh and one draw: a puff is a lit
 * quad turned to the camera. An idle owner draws nothing (`mesh.visible`).
 */
export interface PlumeStyle {
  readonly puffs: number;
  /** Seconds a puff lives. */
  readonly life: number;
  /** m/s at the source (y up), and how it slows: 0 keeps it, 1 has it hang by the end. */
  readonly speed: readonly [number, number, number];
  readonly drag: number;
  /** m/s² on y: below 0 it falls. */
  readonly pull: number;
  /** Half-width at the source and at the end, m. */
  readonly size: readonly [number, number];
  /** Taller than wide: 1 is round. */
  readonly stretch: number;
  /** Sideways wander by the end, m, and how far apart puffs start. */
  readonly wander: number;
  readonly mouth: number;
  /** Thickness of one puff at its thickest, and how it goes: near 0 it stays thick to the end. */
  readonly alpha: number;
  readonly fade: number;
  /** Colour at the source and at the end. */
  readonly from: string;
  readonly to: string;
  /**
   * For steam and thin smoke out of doors (D10): it passes on the light that falls on
   * its far side, so it is lit from the sun whichever way it is seen, this many times over.
   */
  readonly light?: number;
}

/** Meal dust knocked out of a loose cover: it puffs out, hangs and settles. */
export const MEAL_DUST: PlumeStyle = {
  puffs: 20,
  life: 3.2,
  speed: [0, 0.42, 0.75],
  drag: 0.9,
  pull: -0.16,
  size: [0.16, 0.8],
  stretch: 0.9,
  wander: 0.34,
  mouth: 0.2,
  alpha: 0.46,
  fade: 0.85,
  from: '#dcc79a',
  to: '#d8cdb4',
};
export const FLOUR_DUST: PlumeStyle = { ...MEAL_DUST, from: '#efe9da', to: '#dedad0' };
export const GRAIN_DUST: PlumeStyle = { ...MEAL_DUST, from: '#dcc79a', to: '#e2d8bf', light: 0.8 };
/** Flour through the gallery's throat: a pale veil nine metres high. */
export const FLOUR_FALL: PlumeStyle = {
  puffs: 40,
  life: 2.7,
  speed: [0, -1.3, 0],
  drag: 0,
  pull: -1.42,
  size: [0.3, 0.62],
  stretch: 2.4,
  wander: 0.2,
  mouth: 0.26,
  alpha: 0.8,
  fade: 0.3,
  from: '#f2ecdd',
  to: '#e6e0d2',
};

export interface PlumeSource {
  style: PlumeStyle;
  x: number;
  y: number;
  z: number;
  /** Turns `style.speed` about y, so dust leaves the way a cover faces. */
  yaw: number;
  /** 0 to 1: thinner and smaller below 1. */
  strength: number;
  /** The plume's own clock, s, and when on it the source opened and shut. */
  time: number;
  from: number;
  to: number;
  seed: number;
  /** For a source with its own way through the air (steam in the wind, D10). */
  sample?: (source: PlumeSource, i: number, out: Puff) => Puff;
}

export const plumeSource = (style: PlumeStyle, seed = 0): PlumeSource => ({
  style,
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  strength: 0,
  time: 0,
  from: -1e4,
  to: Infinity,
  seed,
});

/** Whether any of a plume is still in the air. */
export const plumeAlive = (source: PlumeSource): boolean =>
  source.strength > 0 &&
  source.time > source.from &&
  source.time < source.to + source.style.life &&
  source.to > source.from;

const chance = (n: number, salt: number) => {
  const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

export interface Puff {
  alive: boolean;
  x: number;
  y: number;
  z: number;
  size: number;
  alpha: number;
  /** 0 at the source, 1 at the end. */
  age: number;
  turn: number;
  shape: number;
  /** How light this one is among the others: 1 leaves its paint alone. */
  shade: number;
}
export const createPuff = (): Puff => ({
  alive: false,
  x: 0,
  y: 0,
  z: 0,
  size: 0,
  alpha: 0,
  age: 0,
  turn: 0,
  shape: 0,
  shade: 1,
});

/** Puff `i` of a plume at the plume's own time. Allocates nothing. */
export function samplePuff(source: PlumeSource, i: number, out: Puff): Puff {
  const { style, time, seed } = source;
  const { life, puffs } = style;
  const beat = time / life + i / puffs + seed;
  const turn = Math.floor(beat);
  const age = beat - turn;
  const born = time - age * life;
  out.alive = born >= source.from && born <= source.to && source.strength > 0;
  if (!out.alive) return out;
  // Each puff comes back as another one, picked by its place and its round.
  const n = i + 0.37 + (turn % 997) * 61;
  const t = age * life;
  const run = t * (1 - style.drag * age * 0.5);
  const c = Math.cos(source.yaw);
  const s = Math.sin(source.yaw);
  const pace = 0.84 + 0.32 * chance(n, 1);
  const [vx, vy, vz] = style.speed;
  const wide = style.wander * age ** 1.3;
  const wx = (chance(n, 2) - 0.5) * 2 * wide + 0.35 * wide * Math.sin(t * 1.1 + n);
  const wz = (chance(n, 3) - 0.5) * 2 * wide + 0.35 * wide * Math.cos(t * 0.9 + n);
  const mx = (chance(n, 4) - 0.5) * 2 * style.mouth;
  const mz = (chance(n, 5) - 0.5) * 2 * style.mouth;
  const ax = vx * run * pace;
  const az = vz * run * pace;
  out.x = source.x + ax * c + az * s + wx + mx;
  out.z = source.z - ax * s + az * c + wz + mz;
  out.y = source.y + vy * run * pace + 0.5 * style.pull * t * t;
  out.size =
    (style.size[0] + (style.size[1] - style.size[0]) * age ** 0.75) *
    (0.8 + 0.4 * chance(n, 6)) *
    (0.55 + 0.45 * source.strength);
  const rise = Math.min(1, age / 0.035);
  out.alpha = style.alpha * rise * (1 - age) ** style.fade * (0.35 + 0.65 * source.strength);
  out.age = age;
  out.turn = (chance(n, 7) - 0.5) * 1.1 + (chance(n, 8) - 0.5) * 0.5 * t;
  out.shape = Math.floor(chance(n, 9) * 4) % 4;
  return out;
}

const SPRITE = 64;
/**
 * Four torn, lumpy puffs on one sheet, lit from above in the colour and soft
 * at every edge in the alpha. The bytes are sRGB, as paint is.
 */
export function buildPuffSheet(size = SPRITE): Uint8Array<ArrayBuffer> {
  const edge = size * 2;
  const data = new Uint8Array(edge * edge * 4);
  const lat = (x: number, y: number, k: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const soft = (x: number, y: number, k: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const u = (x - ix) ** 2 * (3 - 2 * (x - ix));
    const v = (y - iy) ** 2 * (3 - 2 * (y - iy));
    const a = lat(ix, iy, k) * (1 - u) + lat(ix + 1, iy, k) * u;
    const b = lat(ix, iy + 1, k) * (1 - u) + lat(ix + 1, iy + 1, k) * u;
    return a * (1 - v) + b * v;
  };
  const cloud = (x: number, y: number, k: number) =>
    0.55 * soft(x * 3, y * 3, k) +
    0.3 * soft(x * 6.3, y * 6.3, k + 9) +
    0.15 * soft(x * 12, y * 12, k + 17);
  for (let k = 0; k < 4; k++)
    for (let py = 0; py < size; py++)
      for (let px = 0; px < size; px++) {
        const u = ((px + 0.5) / size) * 2 - 1;
        const v = ((py + 0.5) / size) * 2 - 1;
        const lump = cloud(u + 5, v + 5, k);
        const r = Math.hypot(u, v) / (0.62 + 0.62 * lump);
        const body = r >= 1 ? 0 : (1 - r * r) ** 1.5;
        const rim = Math.max(0, 1 - Math.hypot(u, v)) ** 0.5;
        const alpha = Math.min(1, body * 1.25) * Math.min(1, rim * 1.6) * (0.72 + 0.4 * lump);
        // Row 0 is the bottom of the picture: brighter towards the top and on the lumps.
        const light = 0.74 + 0.17 * v + 0.26 * (cloud(u + 5, v + 5.16, k) - 0.5) * -1.6;
        const o = ((py + (k >> 1) * size) * edge + px + (k & 1) * size) * 4;
        const tone = Math.round(255 * Math.min(1, Math.max(0.42, light)));
        data[o] = data[o + 1] = data[o + 2] = tone;
        data[o + 3] = Math.round(255 * Math.min(1, alpha));
      }
  return data;
}

let sheet: THREE.DataTexture | null = null;
function puffSheet(): THREE.DataTexture {
  if (sheet) return sheet;
  const texture = new THREE.DataTexture(buildPuffSheet(), SPRITE * 2, SPRITE * 2, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.name = 'plume-puffs';
  texture.needsUpdate = true;
  return (sheet = texture);
}

let paint: THREE.MeshStandardMaterial | null = null;
/** One lit, soft paint for every plume. Lit, so smoke in a dark hall is dark. */
export function plumeMaterial(): THREE.MeshStandardMaterial {
  return (paint ??= new THREE.MeshStandardMaterial({
    name: 'plume',
    map: puffSheet(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.9,
  }));
}

/** The quads of up to `capacity` puffs. Its colour carries the puff's own alpha. */
export function createPlumeGeometry(capacity: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const dynamic = (size: number) => {
    const a = new THREE.BufferAttribute(new Float32Array(capacity * 4 * size), size);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  };
  g.setAttribute('position', dynamic(3));
  g.setAttribute('normal', dynamic(3));
  g.setAttribute('color', dynamic(4));
  g.setAttribute('uv', dynamic(2));
  const index = new Uint16Array(capacity * 6);
  for (let i = 0; i < capacity; i++)
    index.set(
      [0, 1, 2, 0, 2, 3].map((k) => k + i * 4),
      i * 6
    );
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.setDrawRange(0, 0);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0);
  return g;
}

/** Everything the writer needs between frames, made once per mesh. */
export interface PlumeWriter {
  write(
    geometry: THREE.BufferGeometry,
    sources: readonly PlumeSource[],
    camera: THREE.Camera,
    /** Draw every other puff, a little thicker (the low tier). */
    sparse?: boolean,
    /** Towards the sun, for a style with `light`. */
    sun?: THREE.Vector3,
    /** What a closed grey sky adds to such a style: it takes the light of the whole deck. */
    deck?: THREE.Color,
    /** How much brighter the lamps right over it make every other style: smoke glows through. */
    lamps?: number,
    /** Close under a roof: every puff takes the light the roof's own underside takes. */
    roofed?: boolean
  ): number;
}

const CORNER_X = [-1, 1, 1, -1];
const CORNER_Y = [-1, -1, 1, 1];

export function createPlumeWriter(capacity: number): PlumeWriter {
  const puff = createPuff();
  const depth = new Float32Array(capacity);
  const order = new Uint16Array(capacity);
  /** x, y, z, size, stretch, alpha, r, g, b, turn, shape, how much the sun shines through */
  const FIELDS = 12;
  const kept = new Float32Array(capacity * FIELDS);
  const ends = new WeakMap<PlumeStyle, { a: THREE.Color; b: THREE.Color }>();
  const eye = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  const plain = new THREE.Color(1, 1, 1);
  const lit = new THREE.Color();
  return {
    write(
      geometry,
      sources,
      camera,
      sparse = false,
      sun = up,
      deck = plain,
      lamps = 1,
      roofed = false
    ) {
      camera.updateMatrixWorld();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      ahead.setFromMatrixColumn(camera.matrixWorld, 2).negate();
      eye.setFromMatrixPosition(camera.matrixWorld);
      let count = 0;
      lit.setScalar(lamps);
      for (let s = 0; s < sources.length; s++) {
        const source = sources[s];
        if (!plumeAlive(source)) continue;
        const { style } = source;
        const sample = source.sample ?? samplePuff;
        const step = sparse ? 2 : 1;
        const sky = style.light ? deck : lit;
        let tint = ends.get(style);
        if (!tint) {
          tint = { a: new THREE.Color(style.from), b: new THREE.Color(style.to) };
          tint.a.multiplyScalar(style.light ?? 1);
          tint.b.multiplyScalar(style.light ?? 1);
          ends.set(style, tint);
        }
        for (let i = 0; i < style.puffs && count < capacity; i += step) {
          sample(source, i, puff);
          if (sparse) puff.alpha = Math.min(1, puff.alpha * 1.6);
          if (!puff.alive || puff.alpha < 0.004) continue;
          const o = count * FIELDS;
          const mix = puff.age ** 0.6;
          kept[o] = puff.x;
          kept[o + 1] = puff.y;
          kept[o + 2] = puff.z;
          kept[o + 3] = puff.size;
          kept[o + 4] = style.stretch;
          kept[o + 5] = puff.alpha;
          kept[o + 6] = (tint.a.r + (tint.b.r - tint.a.r) * mix) * sky.r * puff.shade;
          kept[o + 7] = (tint.a.g + (tint.b.g - tint.a.g) * mix) * sky.g * puff.shade;
          kept[o + 8] = (tint.a.b + (tint.b.b - tint.a.b) * mix) * sky.b * puff.shade;
          kept[o + 9] = style.stretch > 1.5 ? puff.turn * 0.12 : puff.turn;
          kept[o + 10] = puff.shape;
          kept[o + 11] = style.light && sun !== up ? 1.5 : 0;
          // Far to near: an insertion sort, near enough in order from the frame before.
          const d =
            (puff.x - eye.x) * ahead.x + (puff.y - eye.y) * ahead.y + (puff.z - eye.z) * ahead.z;
          depth[count] = d;
          let at = count;
          while (at > 0 && depth[order[at - 1]] < d) {
            order[at] = order[at - 1];
            at--;
          }
          order[at] = count;
          count++;
        }
      }
      const position = geometry.attributes.position as THREE.BufferAttribute;
      const normal = geometry.attributes.normal as THREE.BufferAttribute;
      const colour = geometry.attributes.color as THREE.BufferAttribute;
      const uv = geometry.attributes.uv as THREE.BufferAttribute;
      box.makeEmpty();
      for (let q = 0; q < count; q++) {
        const o = order[q] * FIELDS;
        const size = kept[o + 3];
        const tall = size * kept[o + 4];
        const c = Math.cos(kept[o + 9]);
        const s = Math.sin(kept[o + 9]);
        const col = kept[o + 10] % 2;
        const row = kept[o + 10] >= 2 ? 1 : 0;
        box.expandByPoint(point.set(kept[o] - tall, kept[o + 1] - tall, kept[o + 2] - tall));
        box.expandByPoint(point.set(kept[o] + tall, kept[o + 1] + tall, kept[o + 2] + tall));
        for (let k = 0; k < 4; k++) {
          const a = CORNER_X[k] * size;
          const b = CORNER_Y[k] * tall;
          const u = a * c - b * s;
          const v = a * s + b * c;
          const n = q * 4 + k;
          position.setXYZ(
            n,
            kept[o] + right.x * u + up.x * v,
            kept[o + 1] + right.y * u + up.y * v,
            kept[o + 2] + right.z * u + up.z * v
          );
          // Lit as a round thing seen from here: up, a little out, a little towards the eye.
          const through = kept[o + 11];
          const nx = up.x * 0.35 + right.x * CORNER_X[k] * 0.45 - ahead.x * 0.55 + sun.x * through;
          const ny = 0.75 + up.y * 0.35 * CORNER_Y[k] - ahead.y * 0.55 + sun.y * through;
          const nz = up.z * 0.35 + right.z * CORNER_X[k] * 0.45 - ahead.z * 0.55 + sun.z * through;
          const l = Math.hypot(nx, ny, nz) || 1;
          if (roofed) normal.setXYZ(n, 0, -1, 0);
          else normal.setXYZ(n, nx / l, ny / l, nz / l);
          colour.setXYZW(n, kept[o + 6], kept[o + 7], kept[o + 8], kept[o + 5]);
          uv.setXY(
            n,
            (col + 0.02 + 0.48 * (CORNER_X[k] + 1)) / 2,
            (row + 0.02 + 0.48 * (CORNER_Y[k] + 1)) / 2
          );
        }
      }
      geometry.setDrawRange(0, count * 6);
      if (count > 0) {
        position.needsUpdate = normal.needsUpdate = colour.needsUpdate = uv.needsUpdate = true;
        box.getBoundingSphere(geometry.boundingSphere!);
      }
      return count;
    },
  };
}
