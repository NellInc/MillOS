import type * as THREE from 'three';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
} from '../utils/textureGenerator';

/**
 * The pigs' wallow (art entry G8): churned mud in a trodden rim, standing water
 * in the hollows and trotter prints over all of it. One height in metres makes
 * the shape, the normals, the colour and the wet, so they always agree. Pure
 * arithmetic with no DOM: the bake worker runs it.
 */

/** Metres across the sheet, and the pen's own middle at its middle. */
export const WALLOW_SIZE = 5.6;
const PIXELS = 768;
/** Standing water lies at this height over the pen's zero. */
const WATER = 0.0045;

/** How far the wallow reaches in a direction. */
export const wallowReach = (angle: number): number =>
  1.98 +
  0.17 * Math.sin(2 * angle + 0.6) +
  0.13 * Math.sin(3 * angle + 2.1) +
  0.06 * Math.sin(7 * angle);

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const step = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/**
 * Value noise on whole-number hashes, -0.5 to 0.5. The shared `fbmNoise` hashes
 * with sines and took six times as long over this sheet.
 */
function corner(x: number, z: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, z: number, octaves: number): number {
  let value = 0;
  let share = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    let fx = x - ix;
    let fz = z - iz;
    fx = fx * fx * (3 - 2 * fx);
    fz = fz * fz * (3 - 2 * fz);
    const near = corner(ix, iz) * (1 - fx) + corner(ix + 1, iz) * fx;
    const far = corner(ix, iz + 1) * (1 - fx) + corner(ix + 1, iz + 1) * fx;
    value += (near * (1 - fz) + far * fz) * share;
    total += share;
    share *= 0.5;
    x = x * 2 + 17.3;
    z = z * 2 + 5.9;
  }
  return value / total - 0.5;
}

/** 0 in the middle, 1 on the rim, more beyond it. */
export function wallowEdge(x: number, z: number): number {
  return Math.hypot(x, z) / wallowReach(Math.atan2(z, x));
}

/** The shape a mesh can carry: bowl, heaped rim and the trodden skirt outside it. */
export function wallowHeight(x: number, z: number): number {
  const edge = wallowEdge(x, z);
  const heap = 0.6 + 0.9 * (0.5 + noise(x * 1.9 + 31, z * 1.9 + 7, 3));
  const rim = 0.062 * heap * Math.exp(-(((edge - 1) / 0.13) ** 2));
  const churn = 0.05 * noise(x * 1.6 + 5, z * 1.6 + 19, 3) * (1 - step(1, 1.25, edge));
  const floor = 0.004 + 0.014 * step(0.35, 0.95, edge) - 0.024 * step(1.02, 1.3, edge);
  // Never under the turf, whose own surface is at -0.02.
  return Math.max(-0.014, floor + rim + churn);
}

interface Print {
  x: number;
  z: number;
  sin: number;
  cos: number;
  depth: number;
}

/**
 * Trotter prints along the pigs' own wanderings. They amble, stop, shuffle about in one
 * place and go on, so no two steps are of one length and the prints lie thick and thin.
 */
export function wallowPrints(): Print[] {
  let state = 0x51f3a7;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const prints: Print[] = [];
  for (let walk = 0; walk < 13; walk++) {
    let x = (random() - 0.5) * 3.6;
    let z = (random() - 0.5) * 3.6;
    let heading = random() * Math.PI * 2;
    let dawdle = 0;
    for (let i = 0; i < 18; i++) {
      if (random() < 0.16) dawdle = 3;
      const pace = dawdle-- > 0 ? 0.03 + 0.07 * random() : 0.13 + 0.2 * random();
      heading += (random() - 0.5) * (dawdle > 0 ? 1.7 : 0.55);
      x += Math.sin(heading) * pace;
      z += Math.cos(heading) * pace;
      if (wallowEdge(x, z) > 1.12) {
        heading += 1.9;
        continue;
      }
      const side = (i & 1 ? 1 : -1) * (0.05 + 0.07 * random());
      const turn = heading + (random() - 0.5) * 0.6;
      prints.push({
        x: x + Math.cos(heading) * side,
        z: z - Math.sin(heading) * side,
        sin: Math.sin(turn),
        cos: Math.cos(turn),
        // Most have half closed again; a few are fresh.
        depth: 0.0022 + 0.014 * random() ** 2.4,
      });
    }
  }
  return prints;
}

/** Everything too fine for the mesh: clods, prints and ripples, in metres. */
function fineField() {
  const fine = new Float32Array(PIXELS * PIXELS);
  const full = new Float32Array(PIXELS * PIXELS);
  const water = new Float32Array(PIXELS * PIXELS);
  // Prints dent the mud and take no part in the pools, nor in how dry it is.
  const trod = new Float32Array(PIXELS * PIXELS);
  const metre = WALLOW_SIZE / PIXELS;
  for (let j = 0; j < PIXELS; j++) {
    const z = (j + 0.5) * metre - WALLOW_SIZE / 2;
    for (let i = 0; i < PIXELS; i++) {
      const x = (i + 0.5) * metre - WALLOW_SIZE / 2;
      fine[j * PIXELS + i] =
        0.03 * noise(x * 6 + 3, z * 6 + 11, 3) + 0.0055 * noise(x * 34 + 17, z * 34 + 2, 2);
    }
  }
  // Two toes to a print, pushed in, with the mud they moved standing round them.
  for (const { x, z, sin, cos, depth } of wallowPrints()) {
    const reach = 0.12;
    const i0 = Math.max(0, Math.floor((x - reach + WALLOW_SIZE / 2) / metre));
    const i1 = Math.min(PIXELS - 1, Math.ceil((x + reach + WALLOW_SIZE / 2) / metre));
    const j0 = Math.max(0, Math.floor((z - reach + WALLOW_SIZE / 2) / metre));
    const j1 = Math.min(PIXELS - 1, Math.ceil((z + reach + WALLOW_SIZE / 2) / metre));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) * metre - WALLOW_SIZE / 2 - x;
        const dz = (j + 0.5) * metre - WALLOW_SIZE / 2 - z;
        const along = dx * sin + dz * cos;
        const across = Math.abs(dx * cos - dz * sin);
        // The toes lean together at the tip.
        const toe = Math.hypot((across - 0.024 + along * 0.1) / 0.019, along / 0.052);
        const round = Math.hypot(across / 0.062, along / 0.07);
        const print =
          0.16 * depth * Math.exp(-(((round - 1) / 0.26) ** 2)) -
          depth * (1 - step(0.55, 1.25, toe));
        fine[j * PIXELS + i] += print;
        trod[j * PIXELS + i] += print;
      }
  }
  for (let j = 0; j < PIXELS; j++) {
    const z = (j + 0.5) * metre - WALLOW_SIZE / 2;
    for (let i = 0; i < PIXELS; i++) {
      const x = (i + 0.5) * metre - WALLOW_SIZE / 2;
      const at = j * PIXELS + i;
      full[at] = wallowHeight(x, z) + fine[at] - trod[at];
      // Water stands only inside the rim.
      // It creeps up into the mud round it: no cut edge, a hand of wet slurry.
      water[at] =
        (1 - step(WATER - 0.007, WATER + 0.0045, full[at])) *
        (1 - step(0.8, 0.96, wallowEdge(x, z)));
    }
  }
  return { fine, full, trod, water };
}

let field: ReturnType<typeof fineField> | undefined;
const heights = () => (field ??= fineField());

function paint(
  linear: boolean,
  write: (data: Uint8Array, at: number, i: number, j: number) => void
): THREE.DataTexture {
  const data = new Uint8Array(PIXELS * PIXELS * 4);
  for (let j = 0; j < PIXELS; j++)
    for (let i = 0; i < PIXELS; i++) write(data, (j * PIXELS + i) * 4, i, j);
  return (linear ? createLinearDataTexture : createColorDataTexture)(data, PIXELS, PIXELS);
}

const byte = (value: number) => Math.round(255 * clamp(value));

/** Colour, and in alpha how the trodden edge gives way to the grass. */
export const pigWallowColour = (): THREE.DataTexture =>
  getTexture('pig-wallow-colour', () => {
    const { full, trod, water } = heights();
    const metre = WALLOW_SIZE / PIXELS;
    return paint(false, (data, at, i, j) => {
      const x = (i + 0.5) * metre - WALLOW_SIZE / 2;
      const z = (j + 0.5) * metre - WALLOW_SIZE / 2;
      const height = full[j * PIXELS + i];
      const edge = wallowEdge(x, z);
      const pool = water[j * PIXELS + i];
      const dry = step(0.006, 0.075, height) * 0.8 + 0.2 * step(0.95, 1.15, edge);
      const grain =
        (1 + 0.32 * noise(x * 23 + 41, z * 23 + 13, 3)) *
        (1 + 26 * Math.min(0, trod[j * PIXELS + i]));
      // Where the water gives out the mud is dark with it, not bright.
      const soaked = 1 - 0.9 * pool * (1 - pool);
      const mix = (deep: number, wet: number, pale: number) =>
        ((wet + (pale - wet) * dry) * grain * (1 - pool) + deep * pool) * soaked;
      // Pigs keep it stirred: the water is the brown of the mud, thickest where it is shallow.
      const stirred = 0.9 + 0.35 * noise(x * 2.6 + 7, z * 2.6 + 3, 2) + 0.2 * (1 - pool);
      data[at] = byte(mix(0.33 * stirred, 0.29, 0.44));
      data[at + 1] = byte(mix(0.255 * stirred, 0.225, 0.355));
      data[at + 2] = byte(mix(0.175 * stirred, 0.16, 0.262));
      const ragged = 0.34 * noise(x * 5 + 9, z * 5 + 27, 4);
      data[at + 3] = byte(1 - step(1.06, 1.24, edge + ragged));
    });
  });

export const pigWallowNormal = (): THREE.DataTexture =>
  getTexture('pig-wallow-normal', () => {
    const { fine, water } = heights();
    const metre = WALLOW_SIZE / PIXELS;
    const read = (i: number, j: number) =>
      fine[Math.min(PIXELS - 1, Math.max(0, j)) * PIXELS + Math.min(PIXELS - 1, Math.max(0, i))];
    return paint(true, (data, at, i, j) => {
      // The slurry lies flat before it is deep enough to shine.
      const still = 1 - step(0, 0.6, water[j * PIXELS + i]);
      const dx = ((read(i + 1, j) - read(i - 1, j)) / (2 * metre)) * still;
      const dz = ((read(i, j + 1) - read(i, j - 1)) / (2 * metre)) * still;
      const length = Math.hypot(dx, dz, 1);
      // u runs along +x and v along +z (`PigWallow.tsx` lays the sheet that way).
      data[at] = byte(0.5 - (0.5 * dx) / length);
      data[at + 1] = byte(0.5 - (0.5 * dz) / length);
      data[at + 2] = byte(0.5 + 0.5 / length);
      data[at + 3] = 255;
    });
  });

export const pigWallowRoughness = (): THREE.DataTexture =>
  getTexture('pig-wallow-roughness', () => {
    const { full, water } = heights();
    return paint(true, (data, at, i, j) => {
      const height = full[j * PIXELS + i];
      const pool = water[j * PIXELS + i];
      // Wet mud shines, but it is lumpy: at 0.46 the sun turned all of it to silver.
      const damp = 0.6 + 0.3 * step(0.006, 0.07, height);
      // From damp to mirror within a texel: halfway, the sun drew the pools' outline in silver.
      const value = byte(damp + (0.09 - damp) * step(0.9, 0.92, pool));
      data[at] = data[at + 1] = data[at + 2] = value;
      data[at + 3] = 255;
    });
  });
