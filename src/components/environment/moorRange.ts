/**
 * finHills: the far range as English upland, in place of the alpine one.
 *
 * Three long whaleback ridges stand behind one another round the ring, each on its
 * own radius and higher than the one before it, so that from the ground and from the
 * high cameras alike three edges can be counted, paler with distance. Their backs are
 * broad and rounded, dropped at the ends, and cut by shallow cloughs down the near
 * face only; no edge comes to a point. Fields climb the lower slopes (`farFields.ts`
 * draws them), rough grazing lies above, then bracken, bent grass and heather.
 *
 * Pure numbers, like `alpineRange.ts`, which bakes the light and air from them.
 */
import { artOn } from '../../runtime/artSwitches';
import { periodicNoise } from './alpineRange';

/** Whether the far range is moor. The alpine shape goes when finHills is on for good. */
export const MOOR_RANGE = artOn('finHills');

/**
 * The ridges, near to far: distance from the ring's foot and its wander (m), half
 * width on the near and far face (m), lowest and highest crest over the foot (m),
 * whalebacks round the ring, and a seed.
 */
export const MOOR_RIDGES = [
  { at: 62, wander: 20, near: 44, far: 52, low: 17, high: 42, backs: 17, seed: 11 },
  { at: 168, wander: 26, near: 62, far: 60, low: 23, high: 62, backs: 14, seed: 23 },
  { at: 285, wander: 24, near: 74, far: 60, low: 30, high: 82, backs: 11, seed: 37 },
] as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Crest height of a ridge at ring fraction `a01`, metres over the foot. */
export function moorCrest(ridge: (typeof MOOR_RIDGES)[number], a01: number): number {
  const { low, high, backs, seed } = ridge;
  const n =
    periodicNoise(a01 * backs, 0.37, backs, seed) * 2.3 +
    periodicNoise(a01 * backs * 3, 2.71, backs * 3, seed + 5) * 0.6;
  // A long back with its ends let down: rounded over, never level and never a point.
  const back = 0.5 + (0.5 * n) / Math.sqrt(1 + n * n);
  return low + (high - low) * back + periodicNoise(a01 * backs * 7, 5.3, backs * 7, seed + 9) * 1.4;
}

/** Height over the foot at ring fraction `a01` and `from` metres behind the foot. */
export function moorHeight(a01: number, from: number): number {
  let sum = 0;
  for (const ridge of MOOR_RIDGES) {
    const crest = moorCrest(ridge, a01);
    const middle =
      ridge.at + ridge.wander * 1.4 * periodicNoise(a01 * 11, 1.9, 11, ridge.seed + 13);
    const off = from - middle;
    const d = off / (off < 0 ? ridge.near : ridge.far);
    // Shallow side valleys down the near face, gone at the crest.
    const face = off < 0 ? smooth(0.15, 0.8, -d) * (1 - smooth(1.2, 2, -d)) : 0;
    const clough = periodicNoise(a01 * 64, from / 120, 64, ridge.seed + 17);
    const h = crest * Math.exp(-d * d) - face * 7 * Math.abs(clough) * (crest / 50);
    // Added as a soft maximum, so a ridge meets the next in a valley, not a crease.
    sum += Math.exp(h / 4.5);
  }
  const height = 4.5 * Math.log(sum / MOOR_RIDGES.length);
  return Math.max(0, height) * smooth(0, 26, from);
}

/** True albedo, linear, per cover. */
const COVER = {
  pasture: [0.085, 0.104, 0.043],
  rough: [0.125, 0.124, 0.062],
  bent: [0.15, 0.132, 0.077],
  bracken: [0.064, 0.082, 0.032],
  heather: [0.082, 0.059, 0.06],
  wood: [0.028, 0.041, 0.021],
} as const;

/**
 * Ground cover at a vertex: height over the foot, hollow (curvature, 1 a gully) and
 * position. Written into `out`.
 */
export function moorCover(
  a01: number,
  from: number,
  height: number,
  hollow: number,
  out: [number, number, number]
): void {
  const broad = periodicNoise(a01 * 70, from / 60, 70, 401);
  const fine = periodicNoise(a01 * 260, from / 22, 260, 409);
  const patch = broad * 1.1 + fine * 0.5;
  const top = smooth(27, 46, height + patch * 13);
  const grazed = smooth(14, 30, height + patch * 12);
  const heather = top * smooth(0.02, 0.3, periodicNoise(a01 * 44, from / 90, 44, 431));
  const bracken = grazed * (1 - top * 0.7) * smooth(0.08, 0.34, -patch);
  const wood = (1 - top) * smooth(0.1, 0.34, hollow * 0.55 + broad * 0.9);
  const shade = 0.92 + fine * 0.18;
  for (let k = 0; k < 3; k++) {
    let c = COVER.pasture[k] + (COVER.rough[k] - COVER.pasture[k]) * grazed;
    c += (COVER.bent[k] - c) * top;
    c += (COVER.bracken[k] - c) * bracken * 0.8;
    c += (COVER.heather[k] - c) * heather * 0.75;
    c += (COVER.wood[k] - c) * wood;
    out[k] = c * shade;
  }
}

/**
 * Each ridge back stands in more air than the last: metres from the eye over which the
 * haze is raised, and by what share of what is still clear.
 */
export const MOOR_AIR = { from: 600, to: 880, share: 0.34 } as const;
export const MOOR_AIR_GLSL = MOOR_RANGE
  ? /* glsl */ `
  atmAerial = mix(atmAerial, vec3(1.0), ${MOOR_AIR.share.toFixed(2)}
    * smoothstep(${MOOR_AIR.from.toFixed(1)}, ${MOOR_AIR.to.toFixed(1)}, vAtmDistance));`
  : '';

/** The range's own numbers in place of the alpine ones: a smooth hill needs half the mesh. */
export const MOOR_RANGE_SPEC = {
  columns: 512,
  rows: 30,
  // The third ridge's highest back as it stands; no summit is over D-127's 80 m.
  peakMetres: 72,
  land: { height: moorHeight, cover: moorCover },
};
