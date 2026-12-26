/**
 * The factory slab's macro albedo and packed AO/roughness maps.
 *
 * Moved verbatim out of `OptimizedFactoryInfrastructure.tsx`, which built the
 * 1024^2 pair at module evaluation of the scene chunk (~0.36 s of main-thread
 * work in the startup profile). This module is free of React and DOM access so
 * the startup bake worker can build the maps first; `getFloorMacroMaps` puts
 * both behind `getTexture` keys, so the scene finds them already cached.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { artOn } from '../runtime/artSwitches';
import { getTexture, hash } from '../utils/textureGenerator';
import { FLOOR_GRIT_CELL, SURFACE_GRIT_GLSL } from '../utils/surfaceGrit';

export const FLOOR_WIDTH = SITE_LAYOUT.factory.floor.width;
export const FLOOR_DEPTH = SITE_LAYOUT.factory.floor.depth;

/** Expansion-joint pitch in metres. Also the detail-map tile pitch. */
export const FLOOR_JOINT_PITCH = 10;
export const FLOOR_JOINT_TILES_X = FLOOR_WIDTH / FLOOR_JOINT_PITCH;
export const FLOOR_JOINT_TILES_Z = FLOOR_DEPTH / FLOOR_JOINT_PITCH;

/**
 * Saw-cut contraction joints halve each expansion bay: a slab poured in
 * 10 m bays is cut at about 5 m so it cracks in the cut, not across the
 * panel. runtime-triage-20261106 read the 10 m grid alone as "a soft mottled
 * blob with no joints" from milling and packing.
 */
export const FLOOR_CONTRACTION_PITCH = FLOOR_JOINT_PITCH / 2;

/**
 * Macro map resolution.
 *
 * 1024 over 80 x 100 m is 12.8 x 10.2 texel/m. That is deliberately a MACRO budget:
 * the aggregate, the pores and the saw-cut grain come from the tiled detail
 * maps, and this layer only has to carry things that vary over metres - pour
 * blotch, traffic polish, staining, expansion joints. Painted lane edges are
 * drawn a quarter of a metre wide here because anything narrower is one texel
 * and would crawl; the crisp painted lanes stay as their own quads.
 */
export const FLOOR_MACRO_SIZE = 1024;

/** Resolution of the low-frequency noise fields the macro map samples. */
const FLOOR_FIELD_SIZE = 128;

const clamp01 = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * clamp01(t);

/** 1 inside a band of half-width `halfWidth`, feathering to 0 outside it. */
function bandMask(value: number, centre: number, halfWidth: number, feather: number): number {
  return 1 - smoothstep(halfWidth - feather, halfWidth + feather, Math.abs(value - centre));
}

/**
 * `Math.sqrt`, not `Math.hypot`. V8's `hypot` is variadic and overflow-safe and
 * costs several times a plain square root - which shows up when this runs a
 * million times at load, and never matters at these magnitudes.
 */
function radialMask(dx: number, dz: number, radius: number, feather: number): number {
  const outer = radius + feather;
  if (dx > outer || dx < -outer || dz > outer || dz < -outer) return 0;
  return 1 - smoothstep(radius - feather, outer, Math.sqrt(dx * dx + dz * dz));
}

/**
 * Low-frequency field, evaluated on a coarse grid and read back bilinearly.
 *
 * The macro fields vary over tens of metres, so evaluating fbm at every one of
 * the 1024^2 texels would be sixty-four times the work for no extra detail.
 */
function buildField(size: number, sample: (u: number, v: number) => number): Float32Array {
  const field = new Float32Array(size * size);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      field[j * size + i] = sample((i + 0.5) / size, (j + 0.5) / size);
    }
  }
  return field;
}

function sampleField(field: Float32Array, size: number, u: number, v: number): number {
  const x = clamp01(u) * size - 0.5;
  const y = clamp01(v) * size - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const cx0 = Math.min(size - 1, Math.max(0, x0));
  const cy0 = Math.min(size - 1, Math.max(0, y0));
  const cx1 = Math.min(size - 1, cx0 + 1);
  const cy1 = Math.min(size - 1, cy0 + 1);
  const n00 = field[cy0 * size + cx0];
  const n10 = field[cy0 * size + cx1];
  const n01 = field[cy1 * size + cx0];
  const n11 = field[cy1 * size + cx1];
  return (n00 * (1 - fx) + n10 * fx) * (1 - fy) + (n01 * (1 - fx) + n11 * fx) * fy;
}

/** Value noise on the coarse grid, without pulling the tiling fbm helpers in. */
function fieldNoise(u: number, v: number, scale: number, seed: number): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = scale;
  let total = 0;
  for (let octave = 0; octave < 3; octave += 1) {
    const x = u * frequency + seed;
    const y = v * frequency + seed * 1.7;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const tx = x - ix;
    const ty = y - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const n00 = hash(ix, iy);
    const n10 = hash(ix + 1, iy);
    const n01 = hash(ix, iy + 1);
    const n11 = hash(ix + 1, iy + 1);
    value += (mix(n00, n10, sx) * (1 - sy) + mix(n01, n11, sx) * sy) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return value / total;
}

/** Pedestrian lanes: narrow, lightly polished, matching `FloorWayfinding`. */
export const WALKWAY_LANES = [
  { axis: 'x' as const, centre: -(FLOOR_WIDTH / 2 - 3), halfWidth: 1.5, from: -43, to: 43 },
  { axis: 'x' as const, centre: FLOOR_WIDTH / 2 - 3, halfWidth: 1.5, from: -43, to: 43 },
  { axis: 'z' as const, centre: -39, halfWidth: 1.75, from: -36, to: 36 },
  { axis: 'z' as const, centre: 39, halfWidth: 1.75, from: -36, to: 36 },
];

/** Forklift routes: wide, hard-polished, on the painted aisle centre lines. */
export const FORKLIFT_ROUTES = [
  { axis: 'x' as const, centre: -31, halfWidth: 3.1, from: -44, to: 44 },
  { axis: 'x' as const, centre: 31, halfWidth: 3.1, from: -44, to: 44 },
  { axis: 'z' as const, centre: -43, halfWidth: 2.6, from: -32, to: 32 },
  { axis: 'z' as const, centre: 43, halfWidth: 2.6, from: -32, to: 32 },
];

// ART endNight: the ring's four routes stopped dead at its corners, one at x 32 and the next at
// z 44, so the square between them was left dull with two ruled edges; by the front door the noon
// sun showed it as a pale sheet on the floor. Each end is round now, as trucks turn.
const ROUND_ENDS = artOn('endNight');

/** How well (0 to 1) a point is polished by a route's traffic. */
function routePolish(
  route: (typeof FORKLIFT_ROUTES)[number],
  worldX: number,
  worldZ: number,
  feather = 1.1
): number {
  const along = route.axis === 'x' ? worldZ : worldX;
  const across = Math.abs((route.axis === 'x' ? worldX : worldZ) - route.centre);
  const past = Math.max(route.from - along, along - route.to, 0);
  if (past === 0) return bandMask(across, 0, route.halfWidth, feather);
  if (!ROUND_ENDS) return 0;
  // Softer the further past the end: a short ramp from gloss to matt showed the noon sun as rings.
  const soft = feather + Math.min(past, 2.5);
  return bandMask(Math.sqrt(across * across + past * past), 0, route.halfWidth, soft);
}

/** Dock aprons take the heaviest traffic in the building. */
const DOCK_APRONS = [
  { halfWidth: 15, minZ: 30, maxZ: 50 },
  { halfWidth: 9, minZ: -50, maxZ: -30 },
];

const OIL_SOURCES = SITE_LAYOUT.machines.rollerMills.map(({ position }) => ({
  x: position[0],
  z: position[2],
}));
const DUST_SOURCES = [
  ...SITE_LAYOUT.machines.packers.map(({ position }) => ({ x: position[0], z: position[2] })),
  ...SITE_LAYOUT.machines.silos.map(({ position }) => ({ x: position[0], z: position[2] })),
];

/** Old spills, [x, z, radius] in world metres, clear of the open-slab reference points. */
const FLOOR_SPILLS: readonly (readonly [number, number, number])[] = [
  [-8, 6, 0.9],
  [12, -4, 0.7],
  [-27, 18, 1.1],
  [24, 28, 0.8],
  [6, -30, 1.0],
  [-14, -38, 0.6],
  [28, -20, 0.9],
  [-33, 2, 0.7],
];

/** Radius of the turning arc through each corner of the forklift route ring. */
const TURN_RADIUS = 4.5;

/** Twin tyre tracks on the turning arcs at the four corners of the route ring. */
function turningArcs(worldX: number, worldZ: number): number {
  let arc = 0;
  for (const x of [-31, 31]) {
    for (const z of [-43, 43]) {
      const cx = x - Math.sign(x) * TURN_RADIUS;
      const cz = z - Math.sign(z) * TURN_RADIUS;
      const dx = worldX - cx;
      const dz = worldZ - cz;
      if (dx * Math.sign(x) < 0 || dz * Math.sign(z) < 0) continue;
      if (Math.abs(dx) > TURN_RADIUS + 2 || Math.abs(dz) > TURN_RADIUS + 2) continue;
      const r = Math.sqrt(dx * dx + dz * dz);
      arc = Math.max(
        arc,
        bandMask(r, TURN_RADIUS - 0.95, 0.3, 0.25),
        bandMask(r, TURN_RADIUS + 0.95, 0.3, 0.25)
      );
    }
  }
  return arc;
}

/** Shunting swirls on the dock aprons: partial arcs of hashed centre and radius. */
function apronSwirls(worldX: number, worldZ: number): number {
  const az = Math.abs(worldZ);
  if (az < 30 || Math.abs(worldX) > 16) return 0;
  const sign = worldZ < 0 ? -1 : 1;
  let swirl = 0;
  for (let k = 0; k < 7; k += 1) {
    const h1 = hash(k * 7 + (sign > 0 ? 3 : 11), 41);
    const h2 = hash(k * 13 + 5, sign > 0 ? 17 : 29);
    const h3 = hash(k * 3 + 1, 59 + sign);
    const cx = (h1 - 0.5) * 22;
    const cz = sign * (35 + h2 * 11);
    const radius = 2.6 + h3 * 4.4;
    const dx = worldX - cx;
    const dz = worldZ - cz;
    if (Math.abs(dx) > radius + 1 || Math.abs(dz) > radius + 1) continue;
    const r = Math.sqrt(dx * dx + dz * dz);
    // Each swirl is about half a turn, starting at a hashed angle.
    const angle = Math.atan2(dz, dx);
    const start = h2 * Math.PI * 2;
    const turn = (((angle - start) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const along = 1 - smoothstep(Math.PI * 0.6, Math.PI * 1.1, turn);
    swirl = Math.max(swirl, bandMask(r, radius, 0.16, 0.2) * along);
  }
  return swirl;
}

export interface FloorMacroSample {
  /** Base albedo level in sRGB, before the per-channel concrete tint. */
  readonly tone: number;
  readonly roughness: number;
  readonly ao: number;
}

/**
 * The slab, as a pure function of world position.
 *
 * Split out from the texture writer so the layout can be asserted without
 * allocating a megapixel: a lane has to come out smoother than the field
 * beside it, a joint darker than the pour around it, and the wall line more
 * occluded than the middle of the floor.
 */
function floorMacroInto(
  out: { tone: number; roughness: number; ao: number },
  worldX: number,
  worldZ: number,
  pour: number,
  grain: number,
  wear: number
): void {
  // Maintained power-trowelled concrete, authored sRGB. Broad pour variation
  // survives at aisle distance; the finer aggregate should not read as mud.
  // Working if the slab catches broad daylight while staying rougher than the
  // traffic routes, with joints and local process staining still visible.
  // D-124: 0.606 with the channel split below is #a09b92, the handbook's
  // concrete #9a968d lifted a step so the maintained slab keeps its
  // separation from the process stains (OPEN_FLOOR >= 0.58; it was 0.615,
  // #a29d94, set under the old flat amber light).
  let tone = 0.606 + (pour - 0.5) * 0.12;
  let roughness = 0.78 + (grain - 0.5) * 0.08;
  let ao = 1;

  // General ground-in dirt. Mid-frequency, so it breaks the pour blotch up
  // without competing with the traffic layout below it.
  const soiling = clamp01((wear - 0.35) * 1.3);
  tone -= 0.04 * soiling;
  roughness = mix(roughness, 0.9, soiling * 0.5);

  // --- traffic ---------------------------------------------------------
  let walk = 0;
  for (const lane of WALKWAY_LANES) {
    const along = lane.axis === 'x' ? worldZ : worldX;
    if (along < lane.from || along > lane.to) continue;
    const across = lane.axis === 'x' ? worldX : worldZ;
    walk = Math.max(walk, bandMask(across, lane.centre, lane.halfWidth, 0.7));
  }

  let drive = 0;
  let tyre = 0;
  for (const route of FORKLIFT_ROUTES) {
    drive = Math.max(drive, routePolish(route, worldX, worldZ));
    const along = route.axis === 'x' ? worldZ : worldX;
    if (along < route.from || along > route.to) continue;
    const across = route.axis === 'x' ? worldX : worldZ;
    // Twin tyre tracks, scuffed darker than the polish around them.
    tyre = Math.max(
      tyre,
      Math.max(
        bandMask(across, route.centre - 0.95, 0.34, 0.28),
        bandMask(across, route.centre + 0.95, 0.34, 0.28)
      )
    );
  }
  for (const apron of DOCK_APRONS) {
    if (worldZ < apron.minZ || worldZ > apron.maxZ) continue;
    drive = Math.max(drive, bandMask(worldX, 0, apron.halfWidth, 2.4));
  }

  // Where the routes turn, the trucks scrub rubber in arcs: two tracks on a
  // ~4.5 m radius through each corner of the route ring, and loose swirls
  // where they shunt on the dock aprons (2026-12-09; the slab
  // read as "a uniform pale floor with painted lines").
  tyre = Math.max(tyre, turningArcs(worldX, worldZ));
  const swirl = apronSwirls(worldX, worldZ) * (0.5 + wear * 0.5);

  const polish = clamp01(walk * 0.7 + drive);
  tone += 0.075 * polish - 0.075 * tyre * (0.4 + wear * 0.6) - 0.05 * swirl;
  roughness = mix(roughness, 0.24, polish);
  roughness = mix(roughness, 0.4, Math.max(tyre, swirl) * 0.6);

  // Spills that were mopped but never came out: darker, glossier, soft-rimmed.
  let spill = 0;
  for (const [sx, sz, radius] of FLOOR_SPILLS) {
    spill = Math.max(spill, radialMask(worldX - sx, worldZ - sz, radius, radius * 0.6));
  }
  tone -= 0.07 * spill;
  roughness = mix(roughness, 0.3, spill * 0.8);

  // --- process staining ------------------------------------------------
  let oil = 0;
  for (const source of OIL_SOURCES) {
    oil = Math.max(oil, radialMask(worldX - source.x, worldZ - source.z, 3.2, 2.4));
  }
  oil *= 0.35 + wear * 0.65;
  tone -= 0.14 * oil;
  roughness = mix(roughness, 0.26, oil);
  ao = mix(ao, 0.78, oil);

  // Each cut panel cured and wore on its own: a small hashed step in tone and
  // finish that stops at the joints. This is what reads as a poured slab from
  // across the hall, where the aggregate and the fields are long gone. Traffic
  // polish and soaked oil level it out, as they do on a real floor.
  const panel =
    (hash(
      Math.floor(worldX / FLOOR_CONTRACTION_PITCH) + 71,
      Math.floor(worldZ / FLOOR_CONTRACTION_PITCH) + 19
    ) -
      0.5) *
    (1 - Math.max(polish, oil));
  tone += panel * 0.05;
  roughness += panel * 0.065;

  let dust = 0;
  for (const source of DUST_SOURCES) {
    dust = Math.max(dust, radialMask(worldX - source.x, worldZ - source.z, 4.6, 3.8));
  }
  dust *= 0.4 + grain * 0.6;
  tone += 0.11 * dust;
  roughness = mix(roughness, 0.97, dust);

  // --- grime at the wall line ------------------------------------------
  const edge = Math.min(FLOOR_WIDTH / 2 - Math.abs(worldX), FLOOR_DEPTH / 2 - Math.abs(worldZ));
  const grime = 1 - smoothstep(0.4, 4.5, edge);
  tone -= 0.1 * grime;
  ao = mix(ao, 0.68, grime);

  // --- expansion joints -------------------------------------------------
  // Drawn ~0.2 m wide: at ~10 texel/m anything narrower is a single texel and
  // crawls under motion. Mipmaps fade them out with distance, which is what a
  // real saw cut does.
  const jointX = Math.abs(worldX - Math.round(worldX / FLOOR_JOINT_PITCH) * FLOOR_JOINT_PITCH);
  const jointZ = Math.abs(worldZ - Math.round(worldZ / FLOOR_JOINT_PITCH) * FLOOR_JOINT_PITCH);
  const joint = Math.max(1 - smoothstep(0.035, 0.09, jointX), 1 - smoothstep(0.035, 0.09, jointZ));
  tone -= 0.065 * joint;
  roughness = mix(roughness, 0.96, joint);
  ao = mix(ao, 0.82, joint);

  // Contraction cuts between them: narrower and lighter, still ~1.5 texels so
  // they do not crawl. Then the dirt both kinds collect: a soft dark margin a
  // third of a metre either side, which also keeps a cut legible a mip down.
  const cutPitch = FLOOR_CONTRACTION_PITCH;
  const cutX = Math.abs(worldX - Math.round(worldX / cutPitch) * cutPitch);
  const cutZ = Math.abs(worldZ - Math.round(worldZ / cutPitch) * cutPitch);
  const cut = Math.max(1 - smoothstep(0.025, 0.07, cutX), 1 - smoothstep(0.025, 0.07, cutZ));
  const contraction = cut * (1 - joint);
  tone -= 0.045 * contraction;
  roughness = mix(roughness, 0.94, contraction);
  ao = mix(ao, 0.88, contraction);
  const margin = Math.max(1 - smoothstep(0.06, 0.35, cutX), 1 - smoothstep(0.06, 0.35, cutZ));
  tone -= 0.018 * margin * (0.5 + wear * 0.5) * (1 - Math.max(joint, contraction));

  out.tone = clamp01(tone);
  out.roughness = clamp01(roughness);
  out.ao = clamp01(ao);
}

export function sampleFloorMacro(
  worldX: number,
  worldZ: number,
  pour: number = 0.5,
  grain: number = 0.5,
  wear: number = 0.5
): FloorMacroSample {
  const out = { tone: 0, roughness: 0, ao: 0 };
  floorMacroInto(out, worldX, worldZ, pour, grain, wear);
  return out;
}

export interface FloorMacroMaps {
  readonly albedo: THREE.DataTexture;
  readonly surface: THREE.DataTexture;
}

/**
 * Build the slab's macro albedo and its packed AO/roughness map.
 *
 * UV orientation: `FLOOR_PLANE` is rotated -90 degrees about X, so u runs
 * -40 -> +40 in world X and v runs +50 -> -50 in world Z. `DataTexture` does
 * not flip Y, so row 0 is v = 0.
 */
export function buildFloorMacroMaps(size: number = FLOOR_MACRO_SIZE): FloorMacroMaps {
  const albedoData = new Uint8Array(size * size * 4);
  const surfaceData = new Uint8Array(size * size * 4);

  // One reusable result object. A million per-pixel literals is a million
  // short-lived allocations for no benefit.
  const sample = { tone: 0, roughness: 0, ao: 0 };
  const pourField = buildField(FLOOR_FIELD_SIZE, (u, v) => fieldNoise(u, v, 3.1, 11));
  const grainField = buildField(FLOOR_FIELD_SIZE, (u, v) => fieldNoise(u, v, 7.4, 29));
  const wearField = buildField(FLOOR_FIELD_SIZE, (u, v) => fieldNoise(u, v, 12.6, 53));

  for (let row = 0; row < size; row += 1) {
    const v = (row + 0.5) / size;
    const worldZ = FLOOR_DEPTH / 2 - v * FLOOR_DEPTH;
    for (let column = 0; column < size; column += 1) {
      const u = (column + 0.5) / size;
      const worldX = -FLOOR_WIDTH / 2 + u * FLOOR_WIDTH;
      const offset = (row * size + column) * 4;

      floorMacroInto(
        sample,
        worldX,
        worldZ,
        sampleField(pourField, FLOOR_FIELD_SIZE, u, v),
        sampleField(grainField, FLOOR_FIELD_SIZE, u, v),
        sampleField(wearField, FLOOR_FIELD_SIZE, u, v)
      );

      // Per-texel speckle keeps the macro layer from banding where the fields
      // are almost flat. One hash, no octaves.
      const speckle = (hash(column, row) - 0.5) * 0.022;
      const tone = clamp01(sample.tone + speckle);

      // Concrete is very slightly warm and slightly blue-deficient.
      albedoData[offset] = Math.round(clamp01(tone * 1.035) * 255);
      albedoData[offset + 1] = Math.round(tone * 255);
      albedoData[offset + 2] = Math.round(clamp01(tone * 0.945) * 255);
      albedoData[offset + 3] = 255;

      // glTF ORM packing: R = AO, G = roughness, B = metalness. three reads
      // `aoMap.r`, `roughnessMap.g` and `metalnessMap.b`, so this one texture
      // can serve both slots without a channel mismatch.
      surfaceData[offset] = Math.round(sample.ao * 255);
      surfaceData[offset + 1] = Math.round(sample.roughness * 255);
      surfaceData[offset + 2] = 0;
      surfaceData[offset + 3] = 255;
    }
  }

  const albedo = new THREE.DataTexture(albedoData, size, size, THREE.RGBAFormat);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.ClampToEdgeWrapping;
  albedo.wrapT = THREE.ClampToEdgeWrapping;
  albedo.magFilter = THREE.LinearFilter;
  albedo.minFilter = THREE.LinearMipmapLinearFilter;
  albedo.generateMipmaps = true;
  albedo.anisotropy = 8;
  albedo.needsUpdate = true;

  const surface = new THREE.DataTexture(surfaceData, size, size, THREE.RGBAFormat);
  surface.colorSpace = THREE.NoColorSpace;
  surface.wrapS = THREE.ClampToEdgeWrapping;
  surface.wrapT = THREE.ClampToEdgeWrapping;
  surface.magFilter = THREE.LinearFilter;
  surface.minFilter = THREE.LinearMipmapLinearFilter;
  surface.generateMipmaps = true;
  surface.anisotropy = 8;
  surface.needsUpdate = true;

  return { albedo, surface };
}

// ===========================================================================
// THE WORKED FLOOR (2026-12-11)
// ===========================================================================

/**
 * A mill floor is floured, not clean (the fidelity judge: "clean rather than
 * worked: no flour dust, aisle wear, grime at machine bases"). A separate map
 * so the macro pair, its goldens and the startup bake stay as they are:
 * R flour dust, G grime, B a scuffed traffic film, each 0..1, sampled with
 * the macro's UV (u -40 -> +40 in x, v +50 -> -50 in z).
 *
 * 0.31 m a texel: the drifts are metres across and bilinear filtering keeps
 * the wall-foot line soft but present. 384 x 480 cost ~0.7 s of main thread
 * at load on the render box (vitest timing), 2.25 times this.
 */
export const FLOOR_WORK_SIZE = [256, 320] as const;

const MILLING_Z = SITE_LAYOUT.factory.zones.milling;
const PACKING_Z = SITE_LAYOUT.factory.zones.packing;

/** Process pads the machines stand on, [minX, maxX, minZ, maxZ] (buildProcessPads). */
const WORK_PADS: readonly (readonly [number, number, number, number, number])[] = [
  // [minX, maxX, minZ, maxZ, flour spill]
  [-29.5, 23.5, MILLING_Z - 3.5, MILLING_Z + 3.5, 0.75],
  [-13, 13, PACKING_Z - 4.5, PACKING_Z + 4.5, 1],
];

/** Sifters over the gallery: their fines settle on the floor under the deck. */
const WORK_SIFTERS = SITE_LAYOUT.machines.sifters.map(({ position }) => [
  position[0] - 1.75,
  position[0] + 1.75,
  position[2] - 1.75,
  position[2] + 1.75,
]);

/** Column and gallery-post feet, where mop water and fines collect. */
const WORK_FEET: readonly (readonly [number, number])[] = [
  ...[-20, -10, 0, 10, 20].flatMap((x) => [
    [x, SITE_LAYOUT.factory.zones.sifting - 4.8] as const,
    [x, SITE_LAYOUT.factory.zones.sifting + 4.8] as const,
  ]),
  ...[-30, -10, 10, 30].flatMap((z) => [
    [-FLOOR_WIDTH / 2 + 0.45, z] as const,
    [FLOOR_WIDTH / 2 - 0.45, z] as const,
  ]),
];

/** Distance (m) from a point to an axis-aligned rectangle; 0 inside it. */
function rectDistance(x: number, z: number, box: readonly number[]) {
  const dx = Math.max(box[0] - x, 0, x - box[1]);
  const dz = Math.max(box[2] - z, 0, z - box[3]);
  return Math.sqrt(dx * dx + dz * dz);
}

export interface FloorWorkSample {
  readonly dust: number;
  readonly grime: number;
  readonly scuff: number;
}

/**
 * The worked floor at a world point. `drift` and `fleck` are 0..1 noise at
 * about 2 m and 0.5 m, so the dust lies in drifts with ragged edges.
 */
export function sampleFloorWork(
  worldX: number,
  worldZ: number,
  drift: number = 0.5,
  fleck: number = 0.5
): FloorWorkSample {
  let dust = 0;
  let grime = 0;
  for (const pad of WORK_PADS) {
    const spill = pad[4];
    const d = rectDistance(worldX, worldZ, pad);
    if (d <= 0) continue;
    // A dark line of trodden-in dirt along each pad's foot, then flour
    // spilling off it in drifts that thin out over a few metres.
    grime = Math.max(grime, (1 - smoothstep(0.04, 0.75, d)) * (0.6 + 0.4 * fleck));
    // Thresholded, so the flour lies in drifts with edges, thinning into
    // separate patches a few metres out (a smooth falloff read as a lighter
    // floor, not as flour).
    const reach = spill * Math.exp(-d / 2.6);
    dust = Math.max(dust, smoothstep(0.35, 0.6, reach * (0.3 + drift) + (fleck - 0.5) * 0.6));
  }
  // Fines under the sifters: a broad pale fall under each, heaviest straight below.
  for (const sifter of WORK_SIFTERS) {
    const d = rectDistance(worldX, worldZ, sifter);
    const fall = 0.7 * Math.exp(-d / 1.4) * (0.5 + drift) + (fleck - 0.5) * 0.3;
    dust = Math.max(dust, 0.8 * smoothstep(0.2, 0.5, fall));
  }
  for (const [fx, fz] of WORK_FEET) {
    const dx = worldX - fx;
    const dz = worldZ - fz;
    if (Math.abs(dx) > 1.6 || Math.abs(dz) > 1.6) continue;
    const r = Math.sqrt(dx * dx + dz * dz);
    grime = Math.max(grime, (1 - smoothstep(0.35, 0.9, r)) * 0.7);
    dust = Math.max(dust, (1 - smoothstep(0.4, 1.5, r)) * 0.45 * drift);
  }
  // The foot of every wall: a narrow contact line where the slab meets the
  // plinth (routed from `shade`: its top-down bake leaves vertical walls no
  // footprint). The macro's broad wall-line grime sits under it.
  const wallGap = Math.min(FLOOR_WIDTH / 2 - Math.abs(worldX), FLOOR_DEPTH / 2 - Math.abs(worldZ));
  grime = Math.max(grime, (1 - smoothstep(0.03, 0.4, wallGap)) * 0.85);
  // Flour walked and driven out along the routes: a faint pale film where
  // the forklifts run, scuffed by tyres (the macro's polish and arcs lie under it).
  let route = 0;
  for (const lane of FORKLIFT_ROUTES) {
    route = Math.max(route, routePolish(lane, worldX, worldZ, 1.2));
  }
  const scuff = route * (0.3 + 0.7 * fleck);
  dust = Math.max(dust, route * 0.18 * drift);
  return { dust: clamp01(dust), grime: clamp01(grime), scuff: clamp01(scuff) };
}

/** Bake the worked-floor map once at load: R dust, G grime, B scuff, linear. */
export function buildFloorWorkMap(
  width: number = FLOOR_WORK_SIZE[0],
  height: number = FLOOR_WORK_SIZE[1]
): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  // Evaluated per texel: on the 128 grid these scales would alias. About 3.3 m
  // and 2 m across the 80 m width; the finest octave stays above 1.6 texels.
  for (let row = 0; row < height; row += 1) {
    const v = (row + 0.5) / height;
    const worldZ = FLOOR_DEPTH / 2 - v * FLOOR_DEPTH;
    for (let column = 0; column < width; column += 1) {
      const u = (column + 0.5) / width;
      const worldX = -FLOOR_WIDTH / 2 + u * FLOOR_WIDTH;
      // Every term rises with `drift` and `fleck`, so a texel that is clean at
      // both 1 is clean at any noise: most of the slab skips the two noises.
      const bound = sampleFloorWork(worldX, worldZ, 1, 1);
      if (bound.dust === 0 && bound.grime === 0 && bound.scuff === 0) {
        data[(row * width + column) * 4 + 3] = 255;
        continue;
      }
      const sample = sampleFloorWork(
        worldX,
        worldZ,
        fieldNoise(u, v, 24, 71),
        fieldNoise(u, v, 40, 97)
      );
      const offset = (row * width + column) * 4;
      data[offset] = Math.round(sample.dust * 255);
      data[offset + 1] = Math.round(sample.grime * 255);
      data[offset + 2] = Math.round(sample.scuff * 255);
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

// ===========================================================================
// THE WORN FLOOR (2026-12-11, round 3): `halFloorWear`
// ===========================================================================

/**
 * What the judge found missing at the forklift and milling cameras ("grain
 * and faint joints but no wear"), drawn analytically in slab metres so it is
 * as sharp at 6 m as the pixel allows and never a cloud: tyre paths on the
 * forklifts' real routes, pivot scrub where they turn, sealed and sawn joints
 * box-filtered to the pixel, dirt packed against the pads and the walls, and
 * flour drifted along the packing pad and lying in its joints.
 */
export const FLOOR_WEAR = {
  /** Half the wheel track, metres (a 1.5 t counterbalance truck runs ~0.95 m). */
  wheelHalfTrack: 0.47,
  /** Rubber laid on the slab, and the tyre path's polish. */
  tyreDarken: 0.4,
  polishHalfWidth: 1.0,
  // 0.05 and 0.1 did not carry the lane past 20 m in `milling` (hl9-noon, -noon2).
  polishDarken: 0.15,
  polishRoughness: 0.3,
  /** Expansion joints (10 m) filled with dark sealant; sawn contraction cuts (5 m). */
  sealWidth: 0.016,
  sealChipWidth: 0.04,
  sealDarken: 0.62,
  cutWidth: 0.006,
  cutDarken: 0.5,
  jointMarginWidth: 0.07,
  jointMarginDarken: 0.1,
  /** Dirt packed against a pad or a wall: a crisp line and a short halo. */
  buildLine: 0.09,
  buildHalo: 0.4,
  buildDarken: 0.42,
  /** Flour drifted against the packing and milling pads, metres from the pad face. */
  flourReach: 0.85,
  /** Fine aggregate mottle under the forklift camera, metres. */
  aggregateCell: 0.012,
  aggregateSwing: 0.3,
  /** The map's metre-scale flour drifts are kept at this share (they read as cloud). */
  mapDustKeep: 0.55,
} as const;

type FloorPoint = readonly [number, number];

/** A straight piece of a forklift route on the slab: from `a`, unit direction `t`, `length` m. */
export interface FloorTrackSegment {
  readonly a: FloorPoint;
  readonly t: FloorPoint;
  readonly length: number;
}

function routePolylines(): FloorPoint[][] {
  return Object.values(SITE_LAYOUT.routes.forklifts).map((route) => {
    const points: FloorPoint[] = [];
    for (const [x, , z] of route.points) {
      const last = points[points.length - 1];
      if (!last || last[0] !== x || last[1] !== z) points.push([x, z]);
    }
    if (route.closed && points.length > 1) {
      const [fx, fz] = points[0];
      const [lx, lz] = points[points.length - 1];
      if (fx === lx && fz === lz) points.pop();
    }
    return points;
  });
}

function routeLegs(closed: boolean, points: FloorPoint[]): [FloorPoint, FloorPoint][] {
  const legs: [FloorPoint, FloorPoint][] = [];
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i += 1) legs.push([points[i], points[(i + 1) % points.length]]);
  return legs;
}

/**
 * The forklifts' routes as the slab wears them: every leg, with legs that run
 * over the same line (out and back to a dock) merged into one.
 */
export function floorTrackSegments(): FloorTrackSegment[] {
  const lines = new Map<string, { axis: 'x' | 'z'; at: number; from: number; to: number }[]>();
  const free: [FloorPoint, FloorPoint][] = [];
  const routes = Object.values(SITE_LAYOUT.routes.forklifts);
  routePolylines().forEach((points, index) => {
    for (const [p, q] of routeLegs(routes[index].closed, points)) {
      const axis = p[1] === q[1] ? 'x' : p[0] === q[0] ? 'z' : null;
      if (!axis) {
        free.push([p, q]);
        continue;
      }
      const at = axis === 'x' ? p[1] : p[0];
      const span = axis === 'x' ? [p[0], q[0]] : [p[1], q[1]];
      const key = `${axis}:${at}`;
      const list = lines.get(key) ?? [];
      list.push({ axis, at, from: Math.min(...span), to: Math.max(...span) });
      lines.set(key, list);
    }
  });
  const segments: FloorTrackSegment[] = [];
  for (const list of lines.values()) {
    list.sort((a, b) => a.from - b.from);
    let run = { ...list[0] };
    const flush = () => {
      const a: FloorPoint = run.axis === 'x' ? [run.from, run.at] : [run.at, run.from];
      const t: FloorPoint = run.axis === 'x' ? [1, 0] : [0, 1];
      segments.push({ a, t, length: run.to - run.from });
    };
    for (const leg of list.slice(1)) {
      if (leg.from <= run.to) run.to = Math.max(run.to, leg.to);
      else {
        flush();
        run = { ...leg };
      }
    }
    flush();
  }
  for (const [p, q] of free) {
    const dx = q[0] - p[0];
    const dz = q[1] - p[1];
    const length = Math.sqrt(dx * dx + dz * dz);
    segments.push({ a: p, t: [dx / length, dz / length], length });
  }
  return segments;
}

/** Where a route turns or reverses: the forklift scrubs its tyres round on the spot. */
export function floorTrackPivots(): FloorPoint[] {
  const pivots: FloorPoint[] = [];
  const routes = Object.values(SITE_LAYOUT.routes.forklifts);
  routePolylines().forEach((points, index) => {
    const closed = routes[index].closed;
    points.forEach((point, i) => {
      if (!closed && (i === 0 || i === points.length - 1)) return;
      const prev = points[(i - 1 + points.length) % points.length];
      const next = points[(i + 1) % points.length];
      const ax = point[0] - prev[0];
      const az = point[1] - prev[1];
      const bx = next[0] - point[0];
      const bz = next[1] - point[1];
      // Collinear and onward: no turn.
      if (Math.abs(ax * bz - az * bx) < 1e-6 && ax * bx + az * bz > 0) return;
      if (!pivots.some(([px, pz]) => px === point[0] && pz === point[1])) pivots.push(point);
    });
  });
  return pivots;
}

/** The hall's pads standing on the slab, [minX, maxX, minZ, maxZ] (buildProcessPads). */
export const WEAR_PADS: readonly (readonly [number, number, number, number])[] = WORK_PADS.map(
  ([minX, maxX, minZ, maxZ]) => [minX, maxX, minZ, maxZ] as const
);

/**
 * Share of a pixel of footprint `footprint` that a line `width` wide covers,
 * `distance` from its centre line (all metres): a box filter, so a joint keeps
 * its ink as it narrows below a pixel instead of shimmering or vanishing.
 */
export function floorLineCoverage(distance: number, width: number, footprint: number): number {
  const f = Math.max(footprint, 1e-4);
  const lo = Math.max(distance - f / 2, -width / 2);
  const hi = Math.min(distance + f / 2, width / 2);
  return clamp01((hi - lo) / f);
}

const g = (value: number): string => {
  const text = Number.isInteger(value) ? value.toFixed(1) : String(Number(value.toFixed(5)));
  return text.includes('.') || text.includes('e') ? text : `${text}.0`;
};

/** The wear helpers alone, shared by the slab and the floor paint. */
export const FLOOR_WEAR_GLSL_FUNCTIONS = /* glsl */ `
float halLine( float e, float w, float f ) {
  f = max( f, 1e-4 );
  return clamp( ( min( e + 0.5 * f, 0.5 * w ) - max( e - 0.5 * f, -0.5 * w ) ) / f, 0.0, 1.0 );
}
float halHash1( float n ) { return fract( sin( n * 127.1 + 3.7 ) * 43758.5453 ); }
float halNoise1( float x ) {
  float i = floor( x );
  float f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( halHash1( i ), halHash1( i + 1.0 ), f );
}
// One pair of wheel paths: a main pass and two fainter ones either side of it,
// wandering a few centimetres, the rubber laid unevenly along the run.
float halWheels( float d, float s, float fd, float seed ) {
  float a = abs( d );
  float w = 0.03 * sin( s * 0.37 + seed ) + 0.02 * sin( s * 1.13 + seed * 2.1 );
  float t = halLine( a - ${g(FLOOR_WEAR.wheelHalfTrack)} - w, 0.17, fd )
    + 0.55 * halLine( a - ${g(FLOOR_WEAR.wheelHalfTrack + 0.08)} + 0.5 * w, 0.11, fd )
    + 0.4 * halLine( a - ${g(FLOOR_WEAR.wheelHalfTrack - 0.09)} - 0.7 * w, 0.09, fd );
  return min( t, 1.0 ) * ( 0.4 + 0.6 * halNoise1( s / 1.3 + seed * 5.0 ) );
}
float halSeg( vec2 p, vec2 a, vec2 t, float len, float seed, float fx, float fz, inout float pol ) {
  vec2 ap = p - a;
  float s = dot( ap, t );
  float d = ap.x * -t.y + ap.y * t.x;
  float inRun = smoothstep( -0.9, -0.3, s ) * ( 1.0 - smoothstep( len + 0.3, len + 0.9, s ) );
  pol = max( pol, ( 1.0 - smoothstep( ${g(FLOOR_WEAR.polishHalfWidth - 0.3)}, ${g(FLOOR_WEAR.polishHalfWidth + 0.15)}, abs( d ) ) ) * inRun );
  if ( abs( d ) > 0.8 || inRun <= 0.0 ) return 0.0;
  return halWheels( d, s, abs( t.y ) * fx + abs( t.x ) * fz, seed ) * inRun;
}
// Where a truck turns on the spot: a soft worn polish, a little rubber in it.
// Never a line: the scrub rings and their streaks read as a decal (c6 blind).
float halPivot( vec2 p, vec2 c ) {
  float r = length( p - c );
  return 1.0 - smoothstep( 0.15, 1.5, r );
}
float halRect( vec2 p, vec4 r ) {
  vec2 d = max( vec2( r.x - p.x, r.z - p.y ), vec2( p.x - r.y, p.y - r.w ) );
  return length( max( d, 0.0 ) );
}
`;

/** Helpers for the wear block; inserted after `#include <common>`. */
export const FLOOR_WEAR_GLSL_COMMON = /* glsl */ `
uniform float uHalFloorWear;${FLOOR_WEAR_GLSL_FUNCTIONS}`;

/**
 * The forklift tracks and turning points as GLSL statements: they need `halW`,
 * `halFx`, `halFz`, `halTyre` and `halPol` in scope. One source for the slab and
 * the paint over it, so a wheel path runs on across a painted line.
 */
export function floorTrackGlsl(): string {
  const segments = floorTrackSegments()
    .map(
      (s, i) =>
        `  halTyre = max( halTyre, halSeg( halW, vec2( ${g(s.a[0])}, ${g(s.a[1])} ), vec2( ${g(s.t[0])}, ${g(s.t[1])} ), ${g(s.length)}, ${g(i * 1.7 + 0.3)}, halFx, halFz, halPol ) );`
    )
    .join('\n');
  const pivots = floorTrackPivots()
    .map(
      ([x, z]) => `  { float halPv = halPivot( halW, vec2( ${g(x)}, ${g(z)} ) );
    halPol = max( halPol, halPv ); halTyre = max( halTyre, 0.2 * halPv * halPv ); }`
    )
    .join('\n');
  return `${segments}\n${pivots}`;
}

/**
 * The wear block, inserted at the END of the floor's `<map_fragment>` work.
 * Needs `halW` (slab metres, world x and z), `halFx`/`halFz`/`halFg` (their
 * pixel footprints, and the geometric mean) and `halWear` declared before it, and leaves `halTyre`, `halPol`,
 * `halBuild` and `halWearDust` for the roughness pass.
 */
export function floorWearGlsl(): string {
  const w = FLOOR_WEAR;
  const pads = WEAR_PADS.map(
    (r) => `  halPadD = min( halPadD, halRect( halW, vec4( ${r.map(g).join(', ')} ) ) );`
  ).join('\n');
  const [ml, pk] = WEAR_PADS;
  return /* glsl */ `
float halTyre = 0.0;
float halPol = 0.0;
float halBuild = 0.0;
float halWearDust = 0.0;
{
${floorTrackGlsl()}
  halTyre *= halWear;
  halPol *= halWear;
  // Joints: sealant in the 10 m expansion joints, chipped at the arris in
  // places; sawn cuts at 5 m; a little dirt along both.
  vec2 halJe = abs( fract( halW / ${g(FLOOR_JOINT_PITCH)} + 0.5 ) - 0.5 ) * ${g(FLOOR_JOINT_PITCH)};
  vec2 halCe = abs( fract( halW / ${g(FLOOR_CONTRACTION_PITCH)} + 0.5 ) - 0.5 ) * ${g(FLOOR_CONTRACTION_PITCH)};
  float halChipX = step( 0.84, halHash1( floor( halW.y / 0.11 ) + 17.0 ) );
  float halChipZ = step( 0.84, halHash1( floor( halW.x / 0.11 ) + 61.0 ) );
  float halSeal = max( halLine( halJe.x, mix( ${g(w.sealWidth)}, ${g(w.sealChipWidth)}, halChipX ), halFx ),
    halLine( halJe.y, mix( ${g(w.sealWidth)}, ${g(w.sealChipWidth)}, halChipZ ), halFz ) );
  float halCut = max( halLine( halCe.x, ${g(w.cutWidth)}, halFx ), halLine( halCe.y, ${g(w.cutWidth)}, halFz ) ) * ( 1.0 - halSeal );
  float halMargin = max( halLine( halCe.x, ${g(w.jointMarginWidth)}, halFx ), halLine( halCe.y, ${g(w.jointMarginWidth)}, halFz ) );
  // Dirt packed against the pads and the walls.
  float halPadD = 1e3;
${pads}
  float halWallD = min( ${g(FLOOR_WIDTH / 2)} - abs( halW.x ), ${g(FLOOR_DEPTH / 2)} - abs( halW.y ) );
  float halEdge = min( halPadD, halWallD );
  halBuild = min( 1.0, ( 1.0 - smoothstep( 0.0, ${g(w.buildLine)}, halEdge ) ) * 0.8
    + ( 1.0 - smoothstep( 0.05, ${g(w.buildHalo)}, halEdge ) ) * 0.35 ) * halWear;
  // Flour drifted against the packing pad (and lighter at the mills), its edge
  // ragged along the pad face, lying in the joints for a few metres out.
  float halPk = halRect( halW, vec4( ${pk.map(g).join(', ')} ) );
  float halMl = halRect( halW, vec4( ${ml.map(g).join(', ')} ) );
  float halRag = halNoise1( ( halW.x + halW.y ) / 0.6 );
  float halDrift = max( 1.0 - smoothstep( 0.1, ${g(w.flourReach)} * ( 0.6 + 0.8 * halRag ), halPk ),
    0.5 * ( 1.0 - smoothstep( 0.1, ${g(w.flourReach * 0.7)} * ( 0.6 + 0.8 * halRag ), halMl ) ) );
  float halJointFlour = ( 1.0 - smoothstep( 1.5, 7.0, halPk ) ) * max( halSeal, halCut ) ;
  halWearDust = max( halDrift * ( 0.75 + 0.25 * halNoise1( halW.x / 0.05 + halW.y / 0.07 ) ), halJointFlour ) * halWear;
  // Fine aggregate where the camera is close enough (geometric-mean footprint,
  // so a grazing view keeps the detail across the view).
  float halAgg = millosGritNoise( halW / ${g(w.aggregateCell)} + 7.0 ) - 0.5;
  float halAggFade = 1.0 - smoothstep( ${g(w.aggregateCell * 0.5)}, ${g(w.aggregateCell * 1.2)}, halFg );
  // A second, finer octave, turned, so no lattice lines up (sand in the paste).
  float halAgg2 = millosGritNoise( mat2( 0.8, -0.6, 0.6, 0.8 ) * halW / ${g(w.aggregateCell / 2.3)} + 3.0 ) - 0.5;
  float halAgg2Fade = 1.0 - smoothstep( ${g(w.aggregateCell / 4.6)}, ${g((w.aggregateCell * 1.2) / 2.3)}, halFg );
  diffuseColor.rgb *= 1.0 + halWear * ( halAgg * halAggFade + 0.7 * halAgg2 * halAgg2Fade ) * ${g(w.aggregateSwing)};
  diffuseColor.rgb *= 1.0 - halWear * ( ${g(w.sealDarken)} * halSeal + ${g(w.cutDarken)} * halCut
    + ${g(w.jointMarginDarken)} * halMargin ) * ( 1.0 - halJointFlour );
  diffuseColor.rgb *= ( 1.0 - ${g(w.tyreDarken)} * halTyre ) * ( 1.0 - ${g(w.polishDarken)} * halPol );
  diffuseColor.rgb *= 1.0 - ${g(w.buildDarken)} * halBuild;
  // Tyres carry the flour off: their paths cut through it.
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${FLOUR_LINEAR.map(g).join(', ')} ), halWearDust * ( 1.0 - 0.8 * halTyre ) * 0.85 );
}`;
}

/** Linear flour colour (sRGB #cfc8b8), shared with `FLOOR_WORK.flour`. */
export const FLOUR_LINEAR = [0.624, 0.578, 0.479] as const;

/** The wear's roughness, inserted after `<roughnessmap_fragment>`. */
export const FLOOR_WEAR_ROUGHNESS_GLSL = /* glsl */ `
roughnessFactor = mix( roughnessFactor, ${g(FLOOR_WEAR.polishRoughness)}, halPol * 0.8 );
roughnessFactor = mix( roughnessFactor, 0.55, halTyre * 0.6 );
roughnessFactor = mix( roughnessFactor, 0.9, halBuild * 0.7 );
roughnessFactor = mix( roughnessFactor, 0.95, halWearDust );
`;

// --- WORN FLOOR PAINT (2026-12-12, fidelity judge c8 forklift: "the yellow
// walkway paint is flat and unworn next to well-textured concrete") -----------
//
// The hall's paint (walkway film, lane edges, aisle lines, dock threshold) as
// the slab under it wears: the same forklift tracks thin it and leave rubber
// on it, so a wheel path runs on across a line instead of stopping at it; it
// is chipped along its own edges and cracked over the sawn joints; a little
// flour lies on it. Every term is placed (a route, an edge, a joint), none is
// a noise cloud. `uHalPaintWear` at 0 is the plain paint, exactly.

export const PAINT_WEAR = {
  /** Paint lost in a wheel path (fraction thinned toward the concrete). */
  tyreThin: 0.55,
  /** Paint scuffed thin across a travel corridor. */
  polishThin: 0.22,
  /** Rubber on the paint in a wheel path. */
  tyreDarken: 0.35,
  /** Edge chips: cell along the edge (m), share of cells chipped, deepest bite (m). */
  edgeChipCell: 0.09,
  edgeChipChance: 0.32,
  edgeChipDepth: 0.035,
  /** Paint broken over a sawn joint (m), and the chips either side of the crack. */
  jointCrack: 0.014,
  jointChipCell: 0.06,
  jointChipChance: 0.5,
  jointChipDepth: 0.03,
  /** Scuffs across the band: cell along it, row across it (m), share marked, and more in a corridor. */
  scuffCell: 0.07,
  scuffRow: 0.45,
  scuffDensity: 0.3,
  scuffCorridor: 0.45,
  /** Paint a scuff takes off. */
  scuffThin: 0.6,
  /** Scrub streaks along the band: row across it, span along it (m), share marked. */
  streakRow: 0.1,
  streakSpan: 1.2,
  streakDensity: 0.12,
  streakCorridor: 0.3,
  /** The slab grit through the coat (the slab itself takes 0.28). */
  gritSwing: 0.2,
  /** Roller laps (m) and their tone swing; reload length (m) and its swing. */
  rollerWidth: 0.23,
  rollerSwing: 0.1,
  reloadLength: 1.3,
  reloadSwing: 0.06,
  /** Flour lying on the paint, off the wheel paths, and banked along its edges (m). */
  dust: 0.12,
  rimDust: 0.14,
  rimWidth: 0.03,
  /** Linear concrete the thinned paint shows (the slab's mean tone). */
  concrete: [0.34, 0.33, 0.31],
} as const;

/** The paint's plane in its geometry: a unit box's top (`xz`) or a unit plane (`xy`). */
export type FloorPaintPlane = 'xz' | 'xy';

export const paintWearVertexGlsl = (plane: FloorPaintPlane): string => {
  const across = plane === 'xz' ? 2 : 1;
  return /* glsl */ `
{
  mat4 halPm = modelMatrix;
  #ifdef USE_INSTANCING
    halPm = halPm * instanceMatrix;
  #endif
  vHalPw = ( halPm * vec4( transformed, 1.0 ) ).xyz;
  vec2 halPs = vec2( length( halPm[ 0 ].xyz ), length( halPm[ ${across} ].xyz ) );
  vHalPq = vec4( position.${plane} * halPs, 0.5 * halPs );
}`;
};

/** Fragment declarations for the paint; after `#include <common>`. */
export const PAINT_WEAR_GLSL_COMMON = /* glsl */ `
uniform float uHalPaintWear;
varying vec3 vHalPw;
varying vec4 vHalPq;${FLOOR_WEAR_GLSL_FUNCTIONS}${SURFACE_GRIT_GLSL}
// A row of chips along an edge: s runs along it, e is the distance in from it.
// Each chipped cell takes a rounded bite; a cell under a pixel fades out.
float halChips( float s, float e, float cell, float chance, float depth, float seed, float fs, float fe ) {
  float k = floor( s / cell );
  float on = step( 1.0 - chance, halHash1( k + seed ) );
  // A bite of random width at a random place in its cell, so the row never
  // reads as teeth (hl9-r6: equal bites on a 9 cm pitch did).
  float wd = 0.3 + 0.7 * halHash1( k * 4.1 + seed + 5.0 );
  float a = ( 1.0 - wd ) * halHash1( k * 2.9 + seed + 3.0 );
  float t = clamp( ( fract( s / cell ) - a ) / wd, 0.0, 1.0 );
  float d = depth * ( 0.35 + 0.65 * halHash1( k * 1.31 + seed + 7.0 ) ) * sqrt( max( sin( 3.14159 * t ), 0.0 ) );
  return on * ( 1.0 - smoothstep( d - fe, d + fe, e ) ) * ( 1.0 - smoothstep( cell * 0.4, cell, fs ) );
}
`;

/**
 * The paint's wear, inserted before `#include <color_fragment>`. Leaves
 * `halPaintCover` (1 paint, 0 chipped or cracked away), `halPaintThin`,
 * `halTyre`, `halPaintDust` and `halPaintTone` in scope.
 */
export function paintWearGlsl(): string {
  const w = PAINT_WEAR;
  return /* glsl */ `
float halPaintCover = 1.0;
float halPaintThin = 0.0;
float halPaintDust = 0.0;
float halPaintTone = 1.0;
float halTyre = 0.0;
{
  float halPwr = clamp( uHalPaintWear, 0.0, 1.0 );
  float halPol = 0.0;
  vec2 halW = vHalPw.xz;
  float halFx = max( fwidth( halW.x ), 1e-5 );
  float halFz = max( fwidth( halW.y ), 1e-5 );
${floorTrackGlsl()}
  // Chips along the band's own edges; the seed follows its size, so two bands
  // of different lengths never chip alike.
  vec2 halQ = vHalPq.xy;
  vec2 halE = vHalPq.zw - abs( halQ );
  vec2 halFq = max( fwidth( halQ ), vec2( 1e-5 ) );
  float halSeed = floor( fract( dot( vHalPq.zw, vec2( 7.31, 3.17 ) ) ) * 97.0 );
  float halChip = max(
    halChips( halQ.x, halE.y, ${g(w.edgeChipCell)}, ${g(w.edgeChipChance)}, ${g(w.edgeChipDepth)}, halSeed + 11.0 + 31.0 * step( 0.0, halQ.y ), halFq.x, halFq.y ),
    halChips( halQ.y, halE.x, ${g(w.edgeChipCell)}, ${g(w.edgeChipChance)}, ${g(w.edgeChipDepth)}, halSeed + 5.0 + 23.0 * step( 0.0, halQ.x ), halFq.y, halFq.x ) );
  // Cracked over the sawn joints (every expansion joint is on that grid too),
  // and bitten either side of the crack.
  vec2 halCe = abs( fract( halW / ${g(FLOOR_CONTRACTION_PITCH)} + 0.5 ) - 0.5 ) * ${g(FLOOR_CONTRACTION_PITCH)};
  float halCrack = max( halLine( halCe.x, ${g(w.jointCrack)}, halFx ), halLine( halCe.y, ${g(w.jointCrack)}, halFz ) );
  float halJchip = max(
    halChips( halW.y, halCe.x, ${g(w.jointChipCell)}, ${g(w.jointChipChance)}, ${g(w.jointChipDepth)}, 3.0, halFz, halFx ),
    halChips( halW.x, halCe.y, ${g(w.jointChipCell)}, ${g(w.jointChipChance)}, ${g(w.jointChipDepth)}, 9.0, halFx, halFz ) );
  halPaintCover = 1.0 - max( max( halChip, halJchip ), halCrack ) * halPwr;
  // Scuffs square to the band's length, where wheels, pallets and boots cross
  // it: short marks in rows, denser in a travel corridor, some of them rubber.
  bool halLongX = vHalPq.z >= vHalPq.w;
  float halA = halLongX ? halQ.x : halQ.y;
  float halC = halLongX ? halQ.y : halQ.x;
  float halFa = halLongX ? halFq.x : halFq.y;
  float halK = floor( halA / ${g(w.scuffCell)} );
  float halRowOff = halHash1( halK * 0.37 + halSeed );
  float halRow = floor( halC / ${g(w.scuffRow)} + halRowOff );
  float halH = halHash1( halK * 1.7 + halRow * 13.1 + halSeed );
  float halMark = 0.0;
  if ( halH > 1.0 - ( ${g(w.scuffDensity)} + ${g(w.scuffCorridor)} * halPol ) ) {
    float halCa = ( halK + 0.2 + 0.6 * halHash1( halH * 91.0 ) ) * ${g(w.scuffCell)};
    float halWm = 0.006 + 0.016 * halHash1( halH * 37.0 );
    float halLen = 0.12 + 0.28 * halHash1( halH * 53.0 );
    float halCc = ( halRow + 0.5 - halRowOff ) * ${g(w.scuffRow)} + ( halHash1( halH * 71.0 ) - 0.5 ) * ( ${g(w.scuffRow)} - halLen );
    halMark = halLine( halA - halCa, halWm, halFa ) * ( 1.0 - smoothstep( 0.3 * halLen, 0.5 * halLen, abs( halC - halCc ) ) );
  }
  halMark *= ( 1.0 - smoothstep( ${g(w.scuffCell * 0.25)}, ${g(w.scuffCell * 0.8)}, halFa ) ) * halPwr;
  float halRubber = step( 0.7, halHash1( halH * 19.0 ) );
  // Scrub streaks along the band, where a wheel slewed on it: longer and
  // sparser, and resolved where the scuffs are not (a grazing view along it).
  float halFc = halLongX ? halFq.y : halFq.x;
  float halSr = floor( halC / ${g(w.streakRow)} );
  float halSo = halHash1( halSr * 3.3 + halSeed );
  float halSk = floor( halA / ${g(w.streakSpan)} + halSo );
  float halSh = halHash1( halSr * 5.1 + halSk * 17.3 + halSeed + 41.0 );
  float halStreak = 0.0;
  if ( halSh > 1.0 - ( ${g(w.streakDensity)} + ${g(w.streakCorridor)} * halPol ) ) {
    float halSc0 = ( halSr + 0.2 + 0.6 * halHash1( halSh * 23.0 ) ) * ${g(w.streakRow)};
    float halSw = 0.008 + 0.022 * halHash1( halSh * 29.0 );
    float halSl = ( 0.35 + 0.6 * halHash1( halSh * 31.0 ) ) * ${g(w.streakSpan)};
    float halSa0 = ( halSk + 0.5 - halSo ) * ${g(w.streakSpan)} + ( halHash1( halSh * 43.0 ) - 0.5 ) * ( ${g(w.streakSpan)} - halSl );
    halStreak = halLine( halC - halSc0, halSw, halFc ) * ( 1.0 - smoothstep( 0.3 * halSl, 0.5 * halSl, abs( halA - halSa0 ) ) );
  }
  halStreak *= ( 1.0 - smoothstep( ${g(w.streakRow * 0.25)}, ${g(w.streakRow * 0.8)}, halFc ) ) * halPwr;
  float halStreakRubber = step( 0.4, halHash1( halSh * 19.0 ) );
  halTyre = max( halTyre * halPwr, 0.8 * max( halMark * halRubber, halStreak * halStreakRubber ) );
  halPaintThin = clamp( ${g(w.tyreThin)} * halTyre + ${g(w.polishThin)} * halPol * halPwr
    + ${g(w.scuffThin)} * max( halMark * ( 1.0 - halRubber ), halStreak * ( 1.0 - halStreakRubber ) ), 0.0, 1.0 );
  // Roller laps along the band, and the coat a little heavier or lighter
  // where the roller was reloaded.
  // The slab's own grit, the same field in the same slab metres, carried up
  // through the thin coat at a lower swing (the paint fills the finest pores).
  vec2 halSlab = vec2( halW.x + ${g(FLOOR_WIDTH / 2)}, ${g(FLOOR_DEPTH / 2)} - halW.y );
  float halGrit = millosGrit( halSlab, ${g(FLOOR_GRIT_CELL)} );
  halPaintTone = 1.0 + halPwr * ( ${g(w.gritSwing)} * halGrit + ${g(w.rollerSwing)} * ( halHash1( floor( halC / ${g(w.rollerWidth)} ) + halSeed * 3.0 ) - 0.5 )
    + ${g(w.reloadSwing)} * ( halNoise1( halA / ${g(w.reloadLength)} + halSeed ) - 0.5 ) );
  // Flour on it, off the wheel paths, and banked along its raised edges.
  float halRim = 1.0 - smoothstep( 0.0, ${g(w.rimWidth)}, min( halE.x, halE.y ) );
  halPaintDust = ( ${g(w.dust)} + ${g(w.rimDust)} * halRim ) * ( 1.0 - 0.8 * halTyre ) * halPwr;
}`;
}

/**
 * Wear a floor-paint material, composing over any host injection.
 *
 * `film` is a translucent paint (the walkway): its alpha thins and nothing is
 * discarded. Opaque paint is decal-thin over the slab with no depth write, so a
 * chip discards and the real concrete shows through it; thinning mixes toward
 * the slab's tone. `beforeColor` and `afterEmissive` let a caller add its own
 * statements in the same scope (the dock threshold draws its stripes there).
 */
export function applyFloorPaintWear<T extends THREE.Material>(
  material: T,
  options: {
    readonly wear: { value: number };
    readonly plane: FloorPaintPlane;
    readonly cacheKey: string;
    readonly film?: boolean;
    readonly beforeColor?: string;
    readonly afterEmissive?: string;
  }
): T {
  const w = PAINT_WEAR;
  const host = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const apply = options.film
    ? `diffuseColor.a *= halPaintCover * ( 1.0 - halPaintThin );`
    : `if ( halPaintCover < 0.5 ) discard;
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${w.concrete.map(g).join(', ')} ), halPaintThin );`;
  material.onBeforeCompile = (shader, renderer) => {
    host?.call(material, shader, renderer);
    shader.uniforms.uHalPaintWear = options.wear;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHalPw;\nvarying vec4 vHalPq;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>${paintWearVertexGlsl(options.plane)}`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${PAINT_WEAR_GLSL_COMMON}`)
      .replace(
        '#include <color_fragment>',
        `${paintWearGlsl()}
${options.beforeColor ?? ''}
${apply}
diffuseColor.rgb *= halPaintTone * ( 1.0 - ${g(w.tyreDarken)} * halTyre );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${FLOUR_LINEAR.map(g).join(', ')} ), halPaintDust );
#include <color_fragment>`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance *= halPaintCover * ( 1.0 - halPaintThin );
${options.afterEmissive ?? ''}`
      );
  };
  material.customProgramCacheKey = () => options.cacheKey;
  material.needsUpdate = true;
  return material;
}

/**
 * The scene's one pair of floor macro maps, through the texture cache: the
 * startup bake builds them off the main thread and seeds both keys, and the
 * scene chunk's call is then two cache hits. Built together on a miss, as
 * before, and each texture is exactly what `buildFloorMacroMaps` returns.
 */
export function getFloorMacroMaps(size: number = FLOOR_MACRO_SIZE): FloorMacroMaps {
  let built: FloorMacroMaps | null = null;
  const build = () => (built ??= buildFloorMacroMaps(size));
  // A name of its own, or the bake worker, which cannot see the page's switches, hands in the old one.
  const ends = ROUND_ENDS ? '-round2' : '';
  const albedo = getTexture(`factory-floor-macro-albedo-v4${ends}-${size}`, () => build().albedo);
  const surface = getTexture(
    `factory-floor-macro-surface-v3${ends}-${size}`,
    () => build().surface
  );
  return { albedo, surface };
}
