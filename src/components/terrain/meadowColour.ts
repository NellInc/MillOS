/**
 * The colour of the lawn, in one place.
 *
 * ART A4. The turf shader, the clumps that stand in it, the foot of the hills
 * and any field edge or mat laid beside them all take their green from here, so
 * a change to the meadow moves everything that has to match it.
 *
 * WHAT WENT WRONG BEFORE
 * The turf's pasture step kept 59% of the red in fresh grass and added 35% of
 * its green to the blue, against a display toe that has since been replaced
 * (`hueTrueToe` keeps the hue of dark pixels, so nothing clips blue to zero any
 * more). Fresh grass came out teal, dry grass tan, and the two met in stains.
 * Now both ends are the same olive meadow, the dry one a little warmer, and
 * blue comes only from the grass itself plus `MEADOW_PASTURE`'s small share.
 *
 * USE IT
 * - `meadowAlbedoAt(x, z)`: the turf's mean linear albedo as it is drawn now.
 *   It follows the A4 switch, so a caller needs no branch of its own.
 * - `MEADOW_MEAN`: the same, averaged over ordinary ground, for something with
 *   no place of its own (a texture, a shared vertex colour).
 * - `MEADOW_TURF_GLSL`: the two steps, for a shader.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { GRASS_PALETTE, grassAlbedoAt, groundCharacterAt, groundTint } from './groundCharacter';
import { generateTerrainMacro } from './terrainTextures';

type Triple = readonly [number, number, number];

/**
 * The pasture step: red and green are multiplied, blue gains a share of green.
 * `fresh` and `ripe` are the two ends of the 175 m field of drier and damper
 * ground. Close together on purpose: the difference reads as weather, not stain.
 */
export const MEADOW_PASTURE: { fresh: Triple; ripe: Triple } = {
  fresh: [0.98, 1.02, 0.03],
  ripe: [1.09, 1.0, 0.045],
};
/** Ripeness where no macro map is bound (Low), and the middle of the field. */
export const MEADOW_RIPE_MEAN = 0.38;
/** The macro tint at the middle of its field, and the share of its swing kept on grass. */
export const MEADOW_MACRO: { mean: Triple; swing: number } = {
  mean: [0.97, 1.03, 0.81],
  swing: 0.65,
};
/** The share of its own luminance the sward is pulled toward (the terrain's `TER_LAWN_DESATURATE`). */
export const LAWN_GREY = 0.16;

const glsl = (v: Triple) => `vec3(${v.map((c) => c.toFixed(4)).join(', ')})`;

/**
 * `meadowPasture(grass, ripe)` is the turf's hue step; `meadowMacro(tint)` calms
 * the 175 m macro tint. Plain functions of their arguments, no sampler.
 */
export const MEADOW_TURF_GLSL = /* glsl */ `
  vec3 meadowPasture(vec3 grass, float ripe) {
    vec3 step = mix(${glsl(MEADOW_PASTURE.fresh)}, ${glsl(MEADOW_PASTURE.ripe)}, ripe);
    return vec3(grass.rg * step.rg, grass.b + step.b * grass.g);
  }
  vec3 meadowMacro(vec3 tint) {
    return mix(${glsl(MEADOW_MACRO.mean)}, tint, ${MEADOW_MACRO.swing.toFixed(3)});
  }
`;

/**
 * From above and far off the 6.5 m turf tile draws a weave. `meadowCalm` is its mean
 * colour on this ground (`kind`: lush, dry, mown) and `meadowCalmAt` how much of it
 * to lay over the tile: none within a few metres of the eye, then in patches as
 * uneven as the field itself, so no part of the lattice goes far.
 */
export const MEADOW_CALM_GLSL = /* glsl */ `
  vec3 meadowCalm(vec3 kind, float lawnTone) {
    vec3 mean = ${glsl(new THREE.Color(GRASS_PALETTE.meadow).toArray() as [number, number, number])} * kind;
    return mix(mean, vec3(dot(mean, vec3(0.2126, 0.7152, 0.0722))), ${LAWN_GREY.toFixed(2)} * lawnTone);
  }
  float meadowCalmAt(vec2 footprint, float patchy) {
    return smoothstep(0.05, 0.3, max(footprint.x, footprint.y))
      * mix(0.25, 0.85, smoothstep(0.3, 0.7, patchy));
  }
`;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The pasture step on the CPU; the same numbers as `meadowPasture`. */
export function meadowPasture(grass: Triple, ripe: number): [number, number, number] {
  const { fresh, ripe: dry } = MEADOW_PASTURE;
  return [
    grass[0] * (fresh[0] + (dry[0] - fresh[0]) * ripe),
    grass[1] * (fresh[1] + (dry[1] - fresh[1]) * ripe),
    grass[2] + (fresh[2] + (dry[2] - fresh[2]) * ripe) * grass[1],
  ];
}

/** The turf's albedo for a given character and macro field. Pure. */
export function meadowTurf(
  lush: number,
  kept: number,
  ripe: number = MEADOW_RIPE_MEAN,
  macro: Triple = MEADOW_MACRO.mean
): [number, number, number] {
  const tint = groundTint(lush, kept);
  const r = MEADOW_LINEAR.r * tint[0],
    g = MEADOW_LINEAR.g * tint[1],
    b = MEADOW_LINEAR.b * tint[2];
  const grey = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const olive: Triple = [
    r + (grey - r) * LAWN_GREY,
    g + (grey - g) * LAWN_GREY,
    b + (grey - b) * LAWN_GREY,
  ];
  const { mean, swing } = MEADOW_MACRO;
  const turf = meadowPasture(olive, ripe);
  return [
    turf[0] * (mean[0] + (macro[0] - mean[0]) * swing),
    turf[1] * (mean[1] + (macro[1] - mean[1]) * swing),
    turf[2] * (mean[2] + (macro[2] - mean[2]) * swing),
  ];
}

const MEADOW_LINEAR = new THREE.Color(GRASS_PALETTE.meadow);
const EARTH_LINEAR = new THREE.Color(GRASS_PALETTE.earth);

/**
 * The turf's albedo as it is DRAWN with A4 off, for what E1 paints to meet it:
 * `grassAlbedoAt` never knew the cold pasture step.
 * ART A4: goes when A4 is on for good, and `lawnDrawnAt` is `meadowAlbedoAt`.
 */
function coldTurf(lush: number, kept: number, ripe: number, macro: Triple) {
  const sward = groundTint(lush, kept).map((t, k) => t * MEADOW_LINEAR.toArray()[k]);
  const grey = sward[0] * 0.2126 + sward[1] * 0.7152 + sward[2] * 0.0722;
  const [r, g, b] = sward.map((v) => v + (grey - v) * LAWN_GREY);
  const step = (fresh: number, dry: number) => fresh + (dry - fresh) * ripe;
  return [
    r * step(0.59, 1.16) * macro[0],
    g * step(0.83, 0.79) * macro[1],
    (b + step(0.35, 0.16) * g) * macro[2],
  ] as const;
}
/** Mean linear albedo of the lawn exactly as the terrain draws it, whatever A4 is. */
export function lawnDrawnAt(x: number, z: number, target = new THREE.Color()): THREE.Color {
  if (artOn('A4')) return meadowAlbedoAt(x, z, target);
  const { lush, kept, wear } = groundCharacterAt(x, z);
  const { ripe, tint } = macroFieldAt(x, z);
  return target.setRGB(...coldTurf(lush, kept, ripe, tint)).lerp(EARTH_LINEAR, wear);
}

/** Ordinary meadow, linear: what the lawn averages to in the open valley. */
export const MEADOW_MEAN = new THREE.Color(...meadowTurf(0.5, 0));

type Pixels = { data: Uint8Array; width: number };
/** The macro map's own pixels: every clump of grass asks, and finding the map by name took longer. */
let macro: Pixels | undefined;
/** The 175 m macro field at a world point, as the shader's far tap reads it. */
function macroFieldAt(x: number, z: number): { ripe: number; tint: [number, number, number] } {
  const { data, width: n } = (macro ??= generateTerrainMacro(256).image as Pixels);
  const u = (x / 175) * n - 0.5;
  const v = (z / 175) * n - 0.5;
  const ix = Math.floor(u);
  const iy = Math.floor(v);
  const fx = u - ix;
  const fy = v - iy;
  // The four texels round it, wrapped.
  const x0 = ((ix % n) + n) % n,
    x1 = (x0 + 1) % n,
    y0 = (((iy % n) + n) % n) * n,
    y1 = (y0 + n) % (n * n);
  const a = (y0 + x0) * 4,
    b = (y0 + x1) * 4,
    d = (y1 + x0) * 4,
    e = (y1 + x1) * 4;
  const tap = (c: number) =>
    ((data[a + c] / 255) * (1 - fx) + (data[b + c] / 255) * fx) * (1 - fy) +
    ((data[d + c] / 255) * (1 - fx) + (data[e + c] / 255) * fx) * fy -
    0.5;
  const dry = clamp01(0.5 + tap(0) * 0.738241);
  const soil = clamp01(0.5 + tap(1) * 0.710634);
  const hue = tap(2) * 1.16619;
  const exposure = dry + hue * 0.38 - (soil - 0.5) * 0.22 + tap(3) * 0.85;
  const shade = 1.06 - 0.12 * soil;
  return {
    ripe: THREE.MathUtils.smoothstep(exposure, 0.19, 0.87),
    tint: [
      (0.72 + 0.5 * dry) * shade + hue * 0.12,
      (0.8 + 0.46 * dry) * shade + hue * 0.03,
      (0.66 + 0.3 * dry) * shade - hue * 0.09,
    ],
  };
}

/**
 * Mean LINEAR albedo of the turf at world (x, z) as the terrain draws it now,
 * without its tile detail. With A4 off this is `grassAlbedoAt`, as before.
 */
export function meadowAlbedoAt(x: number, z: number, target = new THREE.Color()): THREE.Color {
  // ART A4: goes when A4 is on for good
  if (!artOn('A4')) return grassAlbedoAt(x, z, target);
  const { lush, kept, wear } = groundCharacterAt(x, z);
  const { ripe, tint } = macroFieldAt(x, z);
  return target.setRGB(...meadowTurf(lush, kept, ripe, tint)).lerp(EARTH_LINEAR, wear);
}

/**
 * What a card clump needs to look like the turf it stands in. Its blades let the
 * sun through (`foliageShading.ts`), which adds red: measured on the riverside
 * drifts at noon, a clump of the turf's own albedo came out straw yellow, red
 * and green level where the lawn has a quarter less red. This takes that out
 * and leaves the brightness alone.
 */
export const MEADOW_CLUMP_GAIN: Triple = [0.76, 1.06, 1.0];

const within = (v: number) => Math.max(0.7, Math.min(1.3, v));
/**
 * An instance tint for a clump painted on `GRASS_PALETTE.meadow`, from the turf
 * under it. Kept inside a range, so a clump on bare earth stays grass.
 */
export function meadowClumpTint(turf: THREE.Color): [number, number, number] {
  return [
    within(turf.r / MEADOW_LINEAR.r) * MEADOW_CLUMP_GAIN[0],
    within(turf.g / MEADOW_LINEAR.g) * MEADOW_CLUMP_GAIN[1],
    within(turf.b / MEADOW_LINEAR.b) * MEADOW_CLUMP_GAIN[2],
  ];
}
