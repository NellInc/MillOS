/**
 * endHills: what a lawn is made of when you stand back from it.
 *
 * Close to, the turf has blades; from twenty metres up the lawn by the lake was a soft
 * green blur in light and dark clouds. Added here is what lies between the two: tufts a
 * hand to a stride across, rough grass gone to seed where nobody mows, daisies in the
 * mown grass and buttercups in the long. Round the lake it also knows the place: the
 * strip somebody mows on either side of the path, the way worn from the path to the picnic
 * tables, and the bare earth at the feet of the trees and the tables.
 *
 * Arithmetic only: no texture read, no draw. Each part fades by the pixel's own footprint
 * to the mean it varies about, so nothing glitters and the lawn keeps its colour.
 */
import { artOn } from '../../runtime/artSwitches';
import { SEASONS } from '../../shaders/seasonShade';

export const SWARD_ON = artOn('endHills');

/** The lake loop's middle line and half its width (`LAKE_FOOT_RINGS` in GroundCover). */
export const LAKE_LAWN = {
  x: 120,
  z: 120,
  rx: 24.5,
  rz: 19.5,
  half: 1,
  /** Metres mown outside the path and inside it. */
  mown: [1.75, 1.2],
  reach: 48,
} as const;
/** The two picnic tables' middles. */
export const LAKE_TABLES = [
  [141.6, 137.4],
  [150, 130],
] as const;
/** The way worn to the tables: off the path, by the one, by the other, and back to the path. */
export const LAKE_SHORT_CUT = [
  [144.6, 125.6],
  [147.4, 128.6],
  [146.2, 132.4],
  [143.2, 135.4],
  [139.6, 135.6],
  [136.6, 134.6],
] as const;
/** Bare or thin ground: middle and reach. Feet of the conifers, and by the tables. */
export const LAKE_BARE: readonly (readonly [number, number, number])[] = [
  [141.7, 145.5, 1.9],
  [144.4, 142.5, 1.8],
  [139, 148, 1.7],
  [125.7, 147.5, 2.2],
  [121.3, 149.6, 1.8],
  [124.5, 154.1, 2.2],
  [141.6, 137.4, 1.5],
  [150, 130, 1.4],
  [134.6, 143.1, 1.5],
];

const f = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const v2 = (p: readonly number[]) => `vec2(${f(p[0])}, ${f(p[1])})`;

/** `swardPlace`: how mown and how worn the lawn by the lake is. `swardTone`: its tufts and flowers. */
export const SWARD_PARS = SWARD_ON
  ? /* glsl */ `
  float swardLine(vec2 p, vec2 a, vec2 b) {
    vec2 e = b - a;
    return length(p - a - e * clamp(dot(p - a, e) / dot(e, e), 0.0, 1.0));
  }
  void swardPlace(vec2 p, inout float kept, inout float wear) {
    vec2 d = p - ${v2([LAKE_LAWN.x, LAKE_LAWN.z])};
    if (dot(d, d) > ${f(LAKE_LAWN.reach ** 2)}) return;
    vec2 q = d / ${v2([LAKE_LAWN.rx, LAKE_LAWN.rz])};
    float ring = max(length(q), 1e-4);
    float off = (ring - 1.0) * ring / length(q / ${v2([LAKE_LAWN.rx, LAKE_LAWN.rz])});
    float ragged = millosGritNoise(p * 1.7) - 0.5;
    float strip = off > 0.0
      ? 1.0 - smoothstep(${f(LAKE_LAWN.half + LAKE_LAWN.mown[0] - 0.12)}, ${f(LAKE_LAWN.half + LAKE_LAWN.mown[0] + 0.16)}, off + ragged * 0.18)
      : 1.0;
    // Outside its strip the grass is let grow; inside the loop it is all cut.
    kept = off > 0.0
      ? mix(kept, strip * 0.92, 1.0 - smoothstep(32.0, ${f(LAKE_LAWN.reach - 2)}, length(d)))
      : max(kept, strip * 0.8);
    float cut = 1e3;
${LAKE_SHORT_CUT.slice(1)
  .map((b, i) => `    cut = min(cut, swardLine(p, ${v2(LAKE_SHORT_CUT[i])}, ${v2(b)}));`)
  .join('\n')}
    float trod = (1.0 - smoothstep(0.05, 0.85, cut + ragged * 0.5)) * (0.62 + 0.5 * millosGritNoise(p * 0.55 + 4.0));
    float bare = 0.0;
${LAKE_BARE.map(([x, z, r]) => `    bare = max(bare, 1.0 - length(p - ${v2([x, z])}) / ${f(r)});`).join('\n')}
    bare = smoothstep(0.12, 0.62, bare + ragged * 0.55);
    wear = max(wear, max(trod * 0.62, bare * 0.72) * step(0.0, off));
  }
  void swardTone(vec2 p, float kept, float lush, float patchy, vec2 footprint, float grass, inout vec3 albedo) {
    float px = max(footprint.x, footprint.y);
    if (grass < 0.02 || px > 1.1) return;
    float wild = (1.0 - smoothstep(0.35, 0.75, kept)) * grass;
    // Tufts a stride across, then a hand; long grass lies in drifts.
    float drift = smoothstep(0.34, 0.66, millosGritNoise(p * 0.13 + 7.3) * 0.7 + patchy * 0.3);
    float tufts = (millosGritNoise(mat2(0.8, -0.6, 0.6, 0.8) * p * vec2(0.95, 1.2)) - 0.5) * (1.0 - smoothstep(0.1, 0.55, px));
    float blades = (millosGritNoise(mat2(0.6, 0.8, -0.8, 0.6) * p * vec2(3.4, 2.5) + 3.1) - 0.5) * (1.0 - smoothstep(0.07, 0.3, px));
    float tone = tufts * mix(0.34, 0.95, drift) + blades * mix(0.55, 0.9, drift);
    albedo *= 1.0 + tone * mix(0.26, 0.56, wild) * grass;
    // Seed heads: the tops of the long tufts are straw.
    float seed = wild * drift * smoothstep(0.02, 0.5, tone);
    albedo = mix(albedo, dot(albedo, vec3(0.3, 0.6, 0.1)) * vec3(1.5, 1.32, 0.68), seed * 0.42);
    // One flower to a cell at most, a thumbnail across and in companies: white in the short
    // grass, yellow in the long. One smaller than the pixel gives it its share, no more.
    if (px < 0.1) {
      vec2 cell = p / 0.28;
      vec2 id = floor(cell);
      vec3 roll = vec3(millosGritHash(id), millosGritHash(id + 31.7), millosGritHash(id + 67.1));
      float bed = smoothstep(0.52, 0.7, millosGritNoise(p * 0.17 + 21.0));
      float company = smoothstep(0.52, 0.74, millosGritNoise(p * 0.9 + 5.0));
      float open = step(roll.x, bed * company * 0.5) * grass${SEASONS ? ' * step(uSeasonCold.w, 0.5)' : ''};
      float r = max(0.008 + 0.005 * roll.y, px * 0.7);
      float there = 1.0 - smoothstep(r * 0.6, r * 1.15, length((cell - id - 0.25 - 0.5 * roll.yz) * 0.28));
      vec3 petal = mix(vec3(0.62, 0.61, 0.56), vec3(0.62, 0.42, 0.03), step(0.45, wild) * step(0.3, roll.z));
      albedo = mix(albedo, petal, there * open * min(1.0, 0.00018 / (r * r) + 0.05) * (1.0 - smoothstep(0.05, 0.1, px)));
    }
  }
`
  : '';

/** In `computeTerrain`: after the character map is read, and after the tile's own detail. */
export const SWARD_PLACE = SWARD_ON
  ? /* glsl */ `
    swardPlace(worldXZ, terKept, terWear);
    gTerrainKept = terKept;`
  : '';
export const SWARD_TONE = SWARD_ON
  ? /* glsl */ `
    swardTone(worldXZ, terKept, terLush, turfPatchy, terFootprint, weights.r, albedo);`
  : '';
export const SWARD_KEY = SWARD_ON ? '_sward4' : '';
