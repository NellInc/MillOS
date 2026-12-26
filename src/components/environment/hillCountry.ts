/**
 * The site-anchored foothills as farmed lowland country (term `atmCountry`).
 *
 * WHY A LIT MATERIAL. The ridge ShaderMaterial lit the hills with a model of
 * its own, a wrapped key and a fill that gave the same albedo about 60% of the
 * light the terrain's grass takes, and its own haze. Every blind read of the
 * three hill-field reworks held the same things against both arms: the hills
 * greyer than the lawn in front, a hard join, no low sun at 17.25 and a murky
 * wall at dusk (D-127). Those are properties of the light model, not of the
 * field pattern. Here the hills are a MeshStandardMaterial: the same key,
 * hemisphere and environment as the lawn, the same fog chunk for distance
 * (atmosphericFog.ts), so the join and the hour cannot disagree with the site.
 *
 * WHY A BAKE. A field pattern evaluated per fragment (nine Voronoi sites, a
 * nine-crown canopy loop) aliased into dashes and sparkle at range and cost a
 * loop on a quarter of every exterior frame. The layout is baked once
 * (`hillMaps.ts`) at about 0.94 m a texel: field colour in one texture, and in
 * a second the DISTANCES that edges are drawn from (hedge, wood), so an edge
 * stays sharp when the texture is magnified and mip-filters away when it is
 * not. Crown texture and crop lines are a few noise terms in the shader on top.
 *
 * Woods also stand up from the fields in the ring GEOMETRY
 * (`hillCanopyAt`), so a wooded crest breaks the skyline. The castle, its
 * trail and the hill town keep their ground exactly (`hillKeepOut`).
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import {
  bindSeason,
  SEASON_HILL_PARS,
  SEASON_KEY,
  SEASON_PARS,
  seasonHill,
  SEASONS,
} from '../../shaders/seasonShade';
import { artOn } from '../../runtime/artSwitches';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { CASTLE_ROCK_OUTLINE, CASTLE_ROCK_SINK } from '../../constants/castleAccess';
import {
  HILL_FIELDS_BEARING,
  HILL_FIELDS_FOOT,
  HILL_FIELDS_HEDGE,
  HILL_FIELDS_HEDGE_RELIEF,
  HILL_FIELDS_HEDGE_TONE,
  HILL_FIELDS_LIGHT,
  HILL_FIELDS_NORMAL,
  HILL_FIELDS_PARS,
  HILL_FIELDS_PASTURE,
  HILL_FIELDS_ROWS,
  HILL_FIELDS_SLOPE,
  HILL_FIELDS_SWARD,
  hillFieldsKey,
  injectHillFields,
} from './hillFields';
import {
  EXTENT,
  fbm,
  hasRows,
  hash,
  HILL_COUNTRY,
  HILL_HEDGE_FORM,
  hillCountryMaps,
  hillKeepOut,
  holdingAt,
  holdingUse,
  N,
  noise,
  pairHedged,
  smooth,
  TEXEL,
  trailStart as castleTrailFoot,
  wheat,
} from './hillMaps';
import { HILL_SHADE_JOINED, joinedShadeGlsl } from './hillShade';
import { groveShade, type GroveForm } from './hillGrove';
import { hedgeTreeShare, HILL_HEDGES, layHillHedges, type HillHedges } from './hillHedges';
import { GRASS_BLADE_LEAN, GRASS_BLADE_LEAN_GLSL, TER_BLADE } from '../terrain/groundCharacter';

export {
  HILL_COUNTRY,
  HILL_FIELD_CHARACTER,
  HILL_HEDGE_FORM,
  HILL_WHEAT,
  hillKeepOut,
} from './hillMaps';

/**
 * finHills: the near hills as a patchwork held together by its hedges. Each number
 * below names the old one beside it, which goes when finHills is on for good.
 */
const FIN_HILLS = artOn('finHills');
/** endHills: hedges and trees that stand (`hillHedges.ts`, `hillGrove.ts`), and what the ground shows of them. */
export const END_HILLS = artOn('endHills');

const ATM_HILL_AIR = visualTerm('atmHillAir');
/**
 * Round 3 (judge #3: "pastel mint polygons with hard edges", "uniform dark
 * Voronoi outlines that read as cracks at night", "the near hill meets the
 * hazed plain with a hard step", "haze leans cyan"). One term per change so
 * each is read and bisected on its own; 0 restores the look before it.
 * - atmFieldCrop: tone drift across and within holdings, a few ploughed and
 *   fallow fields, drill rows and pasture patches that survive distance.
 * - atmHedgeForm: hedges of varied width with gaps and gates, a softer edge,
 *   and no relief rim once a hedge is narrower than a few pixels.
 * - atmHedgeTrees (authored off, below): crowns along some hedge runs and
 *   their shadow across the field (one more fetch of the field texture).
 * - atmHillJoin: the backdrop air rises from the ring's foot, not from the
 *   camera, so the foot takes the lawn's air (farm: blue 123 over 78).
 * - atmHazeWarm: that air, and the bounce, toward a warm blue-grey.
 */
const ATM_FIELD_CROP = visualTerm('atmFieldCrop');
const ATM_HEDGE_FORM = visualTerm('atmHedgeForm');
const ATM_HEDGE_TREES = visualTerm('atmHedgeTrees');
// Authored off (round 3, two forms, both missed their own rule): with a 2.2 m
// swell and every hedge casting, each hedge drew as a smeared double line at
// noon (vs9-noon village); with a 3 m swell and crowns alone casting, the low
// sun lit each crown's dome as a pale angular ledge, "Z" shapes along the
// hedges (vs9-gold village x 0-1100). `setVisualTerm('atmHedgeTrees', 1)`
// shows the second form; at 0 its extra fetch is skipped.
ATM_HEDGE_TREES.value = 0;
const ATM_HILL_JOIN = visualTerm('atmHillJoin');
/**
 * Round 4 (fidelity judge: "single flat colours with dark groove borders and
 * no crop rows or hedgerows"). 0 restores round 3.
 * - atmFieldRows: drill rows and sprayer passes at 1.6 m and 4.8 m, headland
 *   strips turned along the hedge, windrows on cut hay, furrows and lands on
 *   the ploughed fields, and dark clumps in the pasture, all by day at a
 *   strength the village camera resolves, each fading by its own footprint.
 * - atmHedgeRow: a hedge is a raised band, wider, green, paler on its ragged
 *   top, and casts its shadow across the field away from the sun.
 * - atmHillDress: the dress texture's tracks, yards, gardens and the shadows of
 *   the crowns and buildings standing on the hill (`HILL_DRESS`).
 */
const ATM_FIELD_ROWS = visualTerm('atmFieldRows');
const ATM_HEDGE_ROW = visualTerm('atmHedgeRow');
export const ATM_HILL_DRESS = visualTerm('atmHillDress');
/** Shared with the town on the hill (NearHorizonCity), which takes the same air. */
export const ATM_HAZE_WARM = visualTerm('atmHazeWarm');

const castle = SITE_LAYOUT.landmarks.castle.position;
const castleRotation = SITE_LAYOUT.landmarks.castle.rotation[1];
const castleScale = SITE_LAYOUT.landmarks.castle.scale;
/** The rock's foot: where the castle's limestone footing meets grade. */
const castleFoot = castle[1] - CASTLE_ROCK_SINK * castleScale;

/**
 * The hill under the castle (term-free geometry). The rock stood on the ring
 * where the slope fell away under its terrace, so from the site its white
 * footing hung over a hollow: "an overhanging plinth that looks ungrounded"
 * (overview x 1380-1600). The ground rises to the rock's foot all round its
 * outline and falls away from it at `slope`, never above the foot, so the
 * open court and the steps keep the ground `castleSeat.test.ts` asks of them.
 * -Infinity where the mound does not reach.
 */
export const CASTLE_MOUND = { slope: 0.42, reach: 30 } as const;
export function hillMoundAt(x: number, z: number): number {
  const dx = (x - castle[0]) / castleScale,
    dz = (z - castle[2]) / castleScale;
  const cos = Math.cos(castleRotation),
    sin = Math.sin(castleRotation);
  const lx = dx * cos - dz * sin,
    lz = dx * sin + dz * cos;
  let inside = false;
  let nearest = Infinity;
  const outline = CASTLE_ROCK_OUTLINE;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, az] = outline[j];
    const [bx, bz] = outline[i];
    if (bz > lz !== az > lz && lx < ((ax - bx) * (lz - bz)) / (az - bz) + bx) inside = !inside;
    const ex = bx - ax,
      ez = bz - az;
    const t = Math.min(1, Math.max(0, ((lx - ax) * ex + (lz - az) * ez) / (ex * ex + ez * ez)));
    nearest = Math.min(nearest, Math.hypot(lx - ax - t * ex, lz - az - t * ez));
  }
  const outside = inside ? 0 : nearest * castleScale;
  if (outside > CASTLE_MOUND.reach) return -Infinity;
  return castleFoot - outside * CASTLE_MOUND.slope;
}

/**
 * ART E7. Whether (x, z) is open ground a farmer works, where no tree stands: a
 * sown or turned field, more than `margin` metres in from its hedge, and no wood.
 */
export function hillSownAt(x: number, z: number, margin: number): boolean {
  if (!wheat || hillCanopyAt(x, z) > 0.3) return false;
  const { id, edge } = holdingAt(x, z);
  const { crop, turned } = holdingUse(id, Math.hypot(x, z));
  return edge > margin && (hasRows(crop) || turned);
}

/**
 * The bake comes in two arms per term (`atmFieldCrop` the albedo,
 * `atmHedgeForm` the boundary distance), so a term at 0 binds the bytes that
 * shipped before it. Only the arm in use is baked; the other is baked the first
 * time its term is switched. The wood distance and `depth`, which shape the
 * ring geometry, are the same in every arm.
 */
let depthBake: Float32Array | null = null;
const albedoUniform: { value: THREE.DataTexture | null } = { value: null };
const fieldUniform: { value: THREE.DataTexture | null } = { value: null };

const armOf = (value: number) => (value > 0.5 ? 1 : 0);
/** Bind the arms the two terms ask for, baking any not yet made (`hillMaps.ts`). */
function bindArms() {
  const maps = hillCountryMaps(armOf(ATM_FIELD_CROP.value), armOf(ATM_HEDGE_FORM.value));
  albedoUniform.value = maps.albedo;
  fieldUniform.value = maps.field;
  if (depthBake) return;
  const { buffer, byteOffset, byteLength } = maps.depth.image.data as Uint8Array<ArrayBuffer>;
  depthBake = new Float32Array(buffer, byteOffset, byteLength / 4);
}

let bound = false;
function getBake() {
  if (!bound) {
    bound = true;
    bindArms();
    onVisualTerm('atmFieldCrop', bindArms);
    onVisualTerm('atmHedgeForm', bindArms);
  }
  return { albedo: albedoUniform, field: fieldUniform, depth: depthBake! };
}
/** The bound textures (shared uniforms) and the geometry depth, for tests. */
export const hillCountryBake = () => getBake();

/** Bilinear sample of the geometry-scale wood depth (m), -30 outside the bake. */
function sampleDepth(x: number, z: number): number {
  const gx = (x + EXTENT) / TEXEL - 0.5,
    gz = (z + EXTENT) / TEXEL - 0.5;
  if (gx < 0 || gz < 0 || gx > N - 2 || gz > N - 2) return -30;
  const { depth } = getBake();
  const i = Math.floor(gx),
    j = Math.floor(gz),
    fx = gx - i,
    fz = gz - j;
  const k = j * N + i;
  const top = depth[k] + (depth[k + 1] - depth[k]) * fx;
  const bottom = depth[k + N] + (depth[k + N + 1] - depth[k + N]) * fx;
  return top + (bottom - top) * fz;
}

/**
 * Metres of canopy standing on the ring at (x, z): the wood's height, ramped
 * up over its first metres in from the edge, broken by crown-group noise.
 */
export function hillCanopyAt(x: number, z: number): number {
  const d = sampleDepth(x, z);
  if (d <= -4) return 0;
  const [low, high] = HILL_COUNTRY.canopy;
  const crowns = low + (high - low) * fbm(x / 23, z / 23, 13);
  // Over 24 m, not 18: the canopy's rise at a wood's edge seen end-on read as
  // a step in the skyline (c6-night overview).
  return crowns * smooth(d, -4, 20);
}

/** Metres of broad ground undulation at (x, z), before the ring's own envelope. */
export function hillReliefAt(x: number, z: number): number {
  const [metres, wavelength] = HILL_COUNTRY.relief;
  return (fbm(x / wavelength, z / wavelength, 14) - 0.5) * 2 * metres * (1 - hillKeepOut(x, z));
}

/**
 * finHills: round copses of oak and ash where 106 clumps of one fir stood (angle,
 * radius, spread, trees, as `HILL_DRESS.copses`). Every one lies whole in a pasture, but
 * the last: a field corner where a hedge runs straight away from the huts over a flat step.
 * Painted on the ground and seen end-on it was a dark smear, a tree's ghost, so trees
 * stand on it.
 */
const HILL_COPSES: ReadonlyArray<readonly [number, number, number, number]> = [
  [-3.04, 430, 14, 12],
  [-2.74, 318, 10, 8],
  [-2.5, 440, 16, 13],
  [-2.15, 414, 13, 10],
  [-1.48, 384, 15, 12],
  [-1.46, 340, 10, 7],
  [-0.46, 440, 15, 12],
  [0.05, 440, 14, 11],
  [0.45, 422, 12, 9],
  [0.86, 344, 12, 9],
  [1.25, 390, 15, 12],
  [1.34, 330, 11, 8],
  [1.64, 366, 14, 11],
  [1.92, 446, 15, 12],
  [2.47, 406, 12, 9],
  [2.99, 354, 12, 9],
  [-3.108, 319, 6.5, 9],
];

/**
 * THE NEAR HILL AS WORKED COUNTRY (term `atmHillDress`, fidelity judge:
 * "single flat colours with dark groove borders, no hedgerows"). Hedgerow
 * standards, copses and farmsteads stand on the near hill as geometry
 * (NearHorizonCity draws them, hillTown.ts builds them), so a crown has a lit
 * side, a shaded side and a shadow; the shader takes the shadow, the tracks,
 * the yards and the town's gardens from one dress texture (`hillDress`).
 * Angles are atan2(z, x) in radians, radii in metres from the mill.
 */
export const HILL_DRESS = {
  /** Farmsteads: angle, radius, yaw (rad). Two in the village camera, one under the town. */
  farmsteads: [
    [-2.74, 333, 0.42],
    [-2.37, 346, -0.1],
    // finHills: beside the lane to the castle, where it stood across it.
    FIN_HILLS ? [-1.11, 326, 0.6] : [-0.95, 318, 0.6],
  ],
  /** Copses: angle, radius, spread (m), trees. */
  copses: [
    [-3.0, 366, 15, 20],
    [-2.55, 398, 19, 26],
    [-2.12, 372, 14, 18],
    [-1.62, 334, 14, 18],
    ...(FIN_HILLS ? HILL_COPSES : []),
  ],
  /** Hedgerow standards: the band of the near hill they stand in (m), spacing (m), share of runs. */
  ring: [294, FIN_HILLS ? 462 : 436],
  standardSpacing: 12,
  standardShare: FIN_HILLS ? 0.6 : 0.42,
  /** Track half-width (m), and the hedge gap either side of it. */
  track: 1.6,
  /** Crown centre height (m) the shadow is cast from. */
  shadowHeight: 5,
} as const;

export interface HillDressTree {
  readonly x: number;
  readonly z: number;
  /** Scale on the oak crown habit (radius 2 m). */
  readonly scale: number;
  readonly tone: number;
  /** endHills: what it is; without it the one crown of the game before. */
  readonly form?: GroveForm;
}
export interface HillDressGate {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}
export interface HillDressLayout {
  readonly trees: HillDressTree[];
  readonly farmsteads: Array<{ readonly x: number; readonly z: number; readonly yaw: number }>;
  readonly gates: HillDressGate[];
  readonly tracks: Array<Array<[number, number]>>;
  /** endHills: the hedges that stand between the fields. */
  readonly hedges?: HillHedges;
}

let dressLayout: HillDressLayout | null = null;
/** Where the near hill's trees, farmsteads, tracks and gates stand (x/z only). */
export function hillDressLayout(): HillDressLayout {
  if (dressLayout) return dressLayout;
  const polar = (angle: number, radius: number) =>
    [Math.cos(angle) * radius, Math.sin(angle) * radius] as [number, number];
  const farmsteads = HILL_DRESS.farmsteads.map(([angle, radius, yaw]) => {
    const [x, z] = polar(angle, radius);
    return { x, z, yaw };
  });
  // A track from each yard down to the hill's foot, and a lane on the contour
  // between the two farms the village sees.
  const tracks: Array<Array<[number, number]>> = HILL_DRESS.farmsteads.map(([angle, radius], f) => {
    const points: Array<[number, number]> = [];
    for (let t = 0; t <= 1.0001; t += 1 / 24) {
      const r = radius - 12 - (radius - 12 - 284) * t;
      points.push(polar(angle + Math.sin(t * 3.4 + f * 1.7) * 0.012 * (1 - t), r));
    }
    return points;
  });
  const [fa, fb] = HILL_DRESS.farmsteads;
  const lane: Array<[number, number]> = [];
  for (let t = 0; t <= 1.0001; t += 1 / 32)
    lane.push(
      polar(fa[0] + (fb[0] - fa[0]) * t, fa[1] + (fb[1] - fa[1]) * t + Math.sin(t * Math.PI) * 9)
    );
  tracks.push(lane);
  // Each track's box, so that a point far from it asks no further.
  const boxes = tracks.map((track) => {
    const xs = track.map((p) => p[0]),
      zs = track.map((p) => p[1]);
    return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] as const;
  });
  const nearTrack = (x: number, z: number, reach: number) =>
    tracks.some((track, t) => {
      const [x0, x1, z0, z1] = boxes[t];
      if (x < x0 - reach || x > x1 + reach || z < z0 - reach || z > z1 + reach) return false;
      return track.some(
        ([px, pz], i) => i > 0 && segmentDistance(x, z, track[i - 1], [px, pz]) < reach
      );
    });
  // A gate where a track crosses a hedged boundary, across the track.
  const gates: HillDressGate[] = [];
  for (const track of tracks) {
    let last = -1;
    for (let i = 1; i < track.length; i++) {
      const [ax, az] = track[i - 1],
        [bx, bz] = track[i];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
      for (let s = 0; s < steps; s++) {
        const x = ax + ((bx - ax) * s) / steps,
          z = az + ((bz - az) * s) / steps;
        const h = holdingAt(x, z);
        if (last >= 0 && h.id !== last && pairHedged(h.id, last) && hillKeepOut(x, z) < 0.05)
          gates.push({ x, z, yaw: Math.atan2(bx - ax, bz - az) + Math.PI / 2 });
        last = h.id;
      }
    }
  }
  const trees: HillDressTree[] = [];
  const cells = new Map<number, HillDressTree[]>();
  const CELL = 10;
  const clear = (x: number, z: number, gap: number) => {
    const cx = Math.floor(x / CELL),
      cz = Math.floor(z / CELL);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const t of cells.get((cx + i) * 100003 + cz + j) ?? [])
          if (Math.hypot(t.x - x, t.z - z) < gap) return false;
    return true;
  };
  const plant = (tree: HillDressTree) => {
    const key = Math.floor(tree.x / CELL) * 100003 + Math.floor(tree.z / CELL);
    const list = cells.get(key);
    if (list) list.push(tree);
    else cells.set(key, [tree]);
    trees.push(tree);
  };
  const open = (x: number, z: number) =>
    hillKeepOut(x, z) < 0.02 &&
    hillCanopyAt(x, z) < 0.3 &&
    !nearTrack(x, z, HILL_DRESS.track + 2.5) &&
    farmsteads.every((f) => Math.hypot(f.x - x, f.z - z) > 24);
  if (END_HILLS) {
    // Hedges run closer to the castle than the hill's own changes may: up to its court and its trail.
    const turnC = Math.cos(castleRotation),
      turnS = Math.sin(castleRotation);
    const stairFoot = [
      castle[0] + castleScale * (7.2 * turnC + 28 * turnS),
      castle[2] + castleScale * (-7.2 * turnS + 28 * turnC),
    ] as const;
    const castleOrTown = (x: number, z: number) => {
      if (Math.abs(Math.atan2(z, x) + 0.2) < 0.47) return hillKeepOut(x, z) > 0.9;
      return (
        Math.hypot(x - castle[0], z - castle[2]) < 50 ||
        segmentDistance(x, z, castleTrailFoot, stairFoot) < 6
      );
    };
    const hedges = layHillHedges(
      (x, z) =>
        castleOrTown(x, z) ||
        hillCanopyAt(x, z) > 0.5 ||
        nearTrack(x, z, HILL_DRESS.track + 0.9) ||
        farmsteads.some((f) => Math.hypot(f.x - x, f.z - z) < 17)
    );
    gates.push(...hedges.gates);
    growHillTrees(hedges, farmsteads, polar, open, plant);
    dressLayout = { trees, farmsteads, gates, tracks, hedges };
    return dressLayout;
  }
  // Copses first: a stand of 18-26 crowns, the middle ones the largest.
  HILL_DRESS.copses.forEach(([angle, radius, spread, count], c) => {
    const [cx, cz] = polar(angle, radius);
    for (let n = 0, tries = 0; n < count && tries < count * 12; tries++) {
      const a = hash(c, tries, 41) * Math.PI * 2,
        d = Math.sqrt(hash(c, tries, 42)) * spread;
      const x = cx + Math.cos(a) * d * 1.3,
        z = cz + Math.sin(a) * d;
      if (!open(x, z) || !clear(x, z, 4.6)) continue;
      plant({
        x,
        z,
        scale: 1.25 + (1 - d / spread) * 0.8 + hash(c, tries, 43) * 0.4,
        tone: hash(c, tries, 44),
      });
      n++;
    }
  });
  // Farm trees: a few round each yard.
  farmsteads.forEach((f, i) => {
    for (let n = 0; n < 7; n++) {
      const a = f.yaw + 0.9 + n * 0.85 + hash(i, n, 45) * 0.4,
        d = 20 + hash(i, n, 46) * 9;
      const x = f.x + Math.cos(a) * d,
        z = f.z + Math.sin(a) * d;
      if (hillKeepOut(x, z) > 0.02 || nearTrack(x, z, HILL_DRESS.track + 2) || !clear(x, z, 5))
        continue;
      plant({ x, z, scale: 1.2 + hash(i, n, 47) * 0.7, tone: hash(i, n, 48) });
    }
  });
  // Hedgerow standards along about two runs in five, at about 12 m.
  const [inner, outer] = HILL_DRESS.ring;
  for (let r = inner; r < outer; r += 3)
    for (let a = -Math.PI, step = 3 / r; a < Math.PI; a += step) {
      const x = Math.cos(a) * r + (hash(Math.round(r), Math.round(a * 1000), 49) - 0.5) * 2.5,
        z = Math.sin(a) * r + (hash(Math.round(r), Math.round(a * 1000), 50) - 0.5) * 2.5;
      const h = holdingAt(x, z);
      if (h.edge > 0.7 || !pairHedged(h.id, h.second)) continue;
      if (noise(x / 70, z / 70, 51) < 1 - HILL_DRESS.standardShare) continue;
      if (!open(x, z) || !clear(x, z, HILL_DRESS.standardSpacing)) continue;
      plant({
        x,
        z,
        scale: 1.05 + hash(Math.round(x * 7), Math.round(z * 7), 52) * 0.85,
        tone: noise(x / 9, z / 9, 53),
      });
    }
  dressLayout = { trees, farmsteads, gates, tracks };
  return dressLayout;
}

/** endHills: a form's sizes: smallest and largest `scale`, and the room it needs (m) for `scale` 1. */
const FORM_SIZE: Record<GroveForm, readonly [number, number, number]> = {
  oak: [1.6, 2.7, 1.7],
  ash: [1.6, 2.5, 1.35],
  lime: [1.5, 2.3, 1.45],
  maple: [1.25, 2, 1.5],
  thorn: [1.1, 1.7, 1.3],
  bush: [0.8, 1.6, 0.8],
};
const pickForm = (roll: number, forms: ReadonlyArray<readonly [GroveForm, number]>) =>
  forms.find(([, share]) => roll < share)![0];

/**
 * endHills: the hills' trees. Copses are a few big trees with smaller ones and bushes
 * round them; along the hedges stand trees of every size at no even distance, some runs
 * with none; a few old ones stand by themselves in the pastures.
 */
function growHillTrees(
  hedges: HillHedges,
  farmsteads: HillDressLayout['farmsteads'],
  polar: (angle: number, radius: number) => [number, number],
  open: (x: number, z: number) => boolean,
  plant: (tree: HillDressTree) => void
) {
  const standing: Array<{ x: number; z: number; room: number }> = [];
  const put = (x: number, z: number, form: GroveForm, size: number, key: number) => {
    const [least, most, room] = FORM_SIZE[form];
    const scale = least + (most - least) * size;
    const own = room * scale;
    if (standing.some((t) => Math.hypot(t.x - x, t.z - z) < (t.room + own) * 0.86)) return false;
    standing.push({ x, z, room: own });
    plant({ x, z, scale, tone: hash(key, 3, 81), form });
    return true;
  };
  HILL_DRESS.copses.forEach(([angle, radius, spread, count], c) => {
    const [cx, cz] = polar(angle, radius);
    const big = Math.round(count * 0.55);
    for (let n = 0, tries = 0; n < count + 3 && tries < count * 26; tries++) {
      const key = c * 977 + tries;
      const under = n >= big;
      const a = hash(key, 1, 82) * Math.PI * 2;
      const d = Math.sqrt(hash(key, 2, 82)) * spread * (under ? 1.12 : 0.86);
      const x = cx + Math.cos(a) * d * 1.3,
        z = cz + Math.sin(a) * d;
      if (!open(x, z)) continue;
      const form = under
        ? pickForm(hash(key, 4, 82), [
            ['maple', 0.3],
            ['thorn', 0.6],
            ['bush', 1],
          ])
        : pickForm(hash(key, 4, 82), [
            ['oak', 0.5],
            ['ash', 0.8],
            ['lime', 1],
          ]);
      if (put(x, z, form, hash(key, 5, 82) * (under ? 1 : 0.5 + 0.5 * (1 - d / spread)), key)) n++;
    }
  });
  farmsteads.forEach((f, i) => {
    for (let n = 0; n < 7; n++) {
      const key = 60000 + i * 50 + n;
      const a = f.yaw + 0.9 + n * 0.85 + hash(i, n, 45) * 0.4,
        d = 20 + hash(i, n, 46) * 9;
      const x = f.x + Math.cos(a) * d,
        z = f.z + Math.sin(a) * d;
      if (hillKeepOut(x, z) > 0.02) continue;
      put(x, z, (['lime', 'maple', 'ash', 'maple', 'oak', 'bush', 'thorn'] as const)[n], hash(key, 5, 82), key); // prettier-ignore
    }
  });
  const from = hedges.lines.length;
  hedges.lines.forEach((line, l) => {
    // Metres to the next tree: now two together, now a long bare stretch.
    let left = hash(l, 1, 83) * 24;
    for (let i = 1; i < line.length; i++) {
      left -= Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      if (left > 0) continue;
      const key = (l + from) * 131 + i;
      const [x, z] = line[i];
      const share = hedgeTreeShare(x, z);
      left = 6 + (0.4 + hash(key, 1, 83) ** 1.6 * 1.6) * (19 + 66 * (1 - share));
      if (Math.hypot(x, z) < HILL_DRESS.ring[0] - 6 || Math.hypot(x, z) > HILL_DRESS.ring[1])
        continue;
      if (!open(x, z)) continue;
      const form = pickForm(hash(key, 2, 83), [
        ['oak', 0.36],
        ['ash', 0.6],
        ['maple', 0.78],
        ['thorn', 0.94],
        ['lime', 1],
      ]);
      put(x, z, form, hash(key, 4, 83) ** 1.3, key);
    }
  });
  // Old trees left standing in the grass when a hedge was taken out.
  for (let n = 0, stood = 0; n < 240 && stood < 16; n++) {
    const [x, z] = polar(hash(n, 1, 84) * Math.PI * 2, 306 + hash(n, 2, 84) * 130);
    const { id, edge } = holdingAt(x, z);
    const { crop, turned } = holdingUse(id, Math.hypot(x, z));
    if (edge < 9 || turned || hasRows(crop) || !open(x, z)) continue;
    if (put(x, z, n % 3 ? 'oak' : 'lime', 0.5 + 0.5 * hash(n, 3, 84), n + 90000)) stood++;
  }
}

function segmentDistance(
  x: number,
  z: number,
  [ax, az]: readonly [number, number],
  [bx, bz]: readonly [number, number]
): number {
  const ex = bx - ax,
    ez = bz - az;
  const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - ax - t * ex, z - az - t * ez);
}

/** A disc (tree crown, m) or a turned rectangle (building, garden, yard) on the dress. */
export interface HillDressPatch {
  readonly x: number;
  readonly z: number;
  /** Disc radius, or a rectangle's half extents along and across `yaw`. */
  readonly radius?: number;
  readonly half?: readonly [number, number];
  readonly yaw?: number;
  /** 'shade' casts (crowns, buildings); 'garden' and 'yard' are ground. */
  readonly kind: 'shade' | 'garden' | 'yard';
}

/**
 * The dress texture, on the bake's grid. r: cover that casts (crowns and
 * buildings), soft-edged; g: signed track distance, 128 + 16 a metre (8 m);
 * b: 128 a garden, 255 a yard. Built with the hill's own trees, farmsteads
 * and tracks; the town adds its buildings, trees and gardens. a (endHills):
 * where a hedge stands, its openings left out.
 */
const dressData = new Uint8Array(N * N * 4);
const dressTexture = createLinearDataTexture(dressData, N, N);
dressTexture.wrapS = dressTexture.wrapT = THREE.ClampToEdgeWrapping;
const dressUniform = { value: dressTexture };
let dressPainted = false;

function paintDressPatch(patch: HillDressPatch) {
  const reach = (patch.radius ?? Math.hypot(...(patch.half ?? [1, 1]))) + TEXEL * 2;
  const ci = (patch.x + EXTENT) / TEXEL - 0.5,
    cj = (patch.z + EXTENT) / TEXEL - 0.5;
  const span = Math.ceil(reach / TEXEL);
  const cos = Math.cos(patch.yaw ?? 0),
    sin = Math.sin(patch.yaw ?? 0);
  for (let j = Math.max(0, Math.floor(cj) - span); j <= Math.min(N - 1, cj + span); j++)
    for (let i = Math.max(0, Math.floor(ci) - span); i <= Math.min(N - 1, ci + span); i++) {
      const dx = (i - ci) * TEXEL,
        dz = (j - cj) * TEXEL;
      // Metres inside the patch (negative outside).
      let inside: number;
      if (patch.radius !== undefined) inside = patch.radius - Math.hypot(dx, dz);
      else {
        const [hu, hv] = patch.half!;
        const u = dx * cos - dz * sin,
          v = dx * sin + dz * cos;
        inside = Math.min(hu - Math.abs(u), hv - Math.abs(v));
      }
      const k = (j * N + i) * 4;
      if (patch.kind === 'shade') {
        // Soft over a texel either side, deeper toward a crown's middle.
        const cover = Math.min(1, Math.max(0, 0.5 + inside / (TEXEL * 1.5)));
        dressData[k] = Math.max(dressData[k], cover * 255);
      } else if (inside > -TEXEL * 0.5) {
        const value = patch.kind === 'yard' ? 255 : 128;
        dressData[k + 2] = Math.max(dressData[k + 2], value * Math.min(1, 0.5 + inside / TEXEL));
      }
    }
  dressTexture.needsUpdate = true;
}

/** endHills: one piece of a standing hedge, into the dress texture's alpha. */
function paintDressHedge(
  a: { readonly x: number; readonly z: number; readonly width: number },
  b: { readonly x: number; readonly z: number }
) {
  const half = a.width / 2 + 0.15;
  const reach = half + TEXEL;
  const cell = (v: number) => (v + EXTENT) / TEXEL - 0.5;
  for (
    let j = Math.ceil(cell(Math.min(a.z, b.z) - reach));
    j <= cell(Math.max(a.z, b.z) + reach);
    j++
  )
    for (
      let i = Math.ceil(cell(Math.min(a.x, b.x) - reach));
      i <= cell(Math.max(a.x, b.x) + reach);
      i++
    ) {
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const d = segmentDistance(
        -EXTENT + (i + 0.5) * TEXEL,
        -EXTENT + (j + 0.5) * TEXEL,
        [a.x, a.z],
        [b.x, b.z]
      );
      const k = (j * N + i) * 4 + 3;
      const cover = Math.min(1, Math.max(0, 0.5 + (half - d) / TEXEL));
      dressData[k] = Math.max(dressData[k], cover * 255);
    }
}

function paintDress() {
  if (dressPainted) return;
  dressPainted = true;
  for (let k = 0; k < N * N; k++) dressData[k * 4 + 1] = 255;
  const { trees, farmsteads, tracks, hedges } = hillDressLayout();
  // Signed distance to the nearest track, so bilinear sampling keeps the
  // centreline (an unsigned distance's kink rounds off between texels).
  const best = new Float32Array(N * N).fill(8);
  for (const track of tracks)
    for (let s = 1; s < track.length; s++) {
      const a = track[s - 1],
        b = track[s];
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - 8 + EXTENT) / TEXEL)),
        i1 = Math.min(N - 1, Math.ceil((Math.max(a[0], b[0]) + 8 + EXTENT) / TEXEL)),
        j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - 8 + EXTENT) / TEXEL)),
        j1 = Math.min(N - 1, Math.ceil((Math.max(a[1], b[1]) + 8 + EXTENT) / TEXEL));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = -EXTENT + (i + 0.5) * TEXEL,
            z = -EXTENT + (j + 0.5) * TEXEL;
          const d = segmentDistance(x, z, a, b);
          const k = j * N + i;
          if (d >= best[k]) continue;
          best[k] = d;
          const side = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0 ? -1 : 1;
          dressData[k * 4 + 1] = Math.round(128 + Math.max(-8, Math.min(7.9, d * side)) * 16);
        }
    }
  for (const tree of trees)
    paintDressPatch({
      x: tree.x,
      z: tree.z,
      radius: tree.form ? groveShade(tree.form) * tree.scale : 2 * tree.scale * 0.9,
      kind: 'shade',
    });
  for (const run of hedges?.runs ?? [])
    for (let i = 1; i < run.length; i++) paintDressHedge(run[i - 1], run[i]);
  for (const f of farmsteads)
    paintDressPatch({ x: f.x, z: f.z, half: [14, 10], yaw: f.yaw, kind: 'yard' });
}

/** Add the town's (or a farmstead's) buildings, crowns and gardens to the dress. */
export function addHillDressPatches(patches: readonly HillDressPatch[]): void {
  paintDress();
  for (const patch of patches) paintDressPatch(patch);
}

/** The dress texture uniform, painted on first use. */
export function hillDressMap() {
  paintDress();
  return dressUniform;
}

/**
 * ART E7: the wheat seen from the yard, 300 to 600 m off. A field there is a few
 * pixels deep, so tramlines 1 m wide and a hedge drawn as a line on the ground were
 * both gone, and the haze turned the gold to peach: a sand dune. From afar the
 * tramlines are drawn 14 m apart and wide enough to last, and a hedge stands: it hides
 * the ground behind it for as far as its height does. The gold is deeper and yellower
 * than close by, and takes a little less of the haze, which puts back what the air took.
 * Nothing goes in the cache key: the switch is read once, for every hill alike.
 */
const WHEAT_FROM_AFAR = {
  /** Metres from the eye over which all of it comes in. */
  from: [150, 380],
  tramlines: 14,
  hedgeHeight: FIN_HILLS ? 3 : 2.4,
  /** The longest shadow of sight behind a hedge, metres. */
  reach: 13,
  /** The gold's own correction comes in with the air it answers, further off. */
  airFrom: [260, 540],
  tone: FIN_HILLS ? [0.94, 0.95, 0.68] : [0.78, 0.9, 0.34],
  air: FIN_HILLS ? 0.1 : 0.35,
  /** The same two under a low orange sun, which turned the gold to salmon. */
  toneLow: FIN_HILLS ? [0.8, 1.04, 0.36] : [0.74, 1.16, 0.1],
  airLow: FIN_HILLS ? 0.15 : 0.55,
} as const;
// `artGold` leaves the colour step as the share of the haze the wheat is spared.
const WHEAT_PARS = wheat ? 'float artGold = 0.0;\nfloat artAfar = 0.0;\n' : '';
const WHEAT_ROWS = wheat
  ? /* glsl */ `  {
    artAfar = smoothstep(${WHEAT_FROM_AFAR.from.map((m) => m.toFixed(1)).join(', ')}, length(vViewPosition));
    float sown = smoothstep(${FIN_HILLS ? '1.17, 1.27' : '1.2, 1.5'}, atmCrop.r / max(atmCrop.g, 1e-4)) * atmRows * (1.0 - atmTurned) * artAfar;
    float bearing = texelFetch(uAtmHillField, ivec2(clamp(atmUV, 0.0, 0.9999) * ${N.toFixed(1)}), 0).b * 3.14159;
    float run = dot(atmXZ, vec2(cos(bearing), sin(bearing))) / ${WHEAT_FROM_AFAR.tramlines.toFixed(1)};
    atmAlbedo *= 1.0 - 0.34 * sown * atmHillStripe(run, 0.16) * (1.0 - smoothstep(0.2, 0.45, fwidth(run)));
    artGold = sown * smoothstep(${WHEAT_FROM_AFAR.airFrom.map((m) => m.toFixed(1)).join(', ')}, length(vViewPosition))${SEASONS ? ' * (1.0 - uSeasonCrop.x) * (1.0 - uSeasonCrop.y) * (1.0 - uSeasonCold.y)' : ''};
    float low = 0.0;
    #if NUM_DIR_LIGHTS > 0
      low = 1.0 - smoothstep(0.45, 0.85, directionalLights[0].color.g / max(directionalLights[0].color.r, 1e-4));
    #endif
    atmAlbedo *= mix(vec3(1.0), mix(vec3(${WHEAT_FROM_AFAR.tone.map((v) => v.toFixed(2)).join(', ')}),
      vec3(${WHEAT_FROM_AFAR.toneLow.map((v) => v.toFixed(2)).join(', ')}), low), artGold);
    artGold *= mix(${WHEAT_FROM_AFAR.air.toFixed(2)}, ${WHEAT_FROM_AFAR.airLow.toFixed(2)}, low);
  }
`
  : '';
/** After `atmLine`: a hedge between the eye and this ground, by two steps toward the eye. */
const WHEAT_HEDGE = wheat
  ? /* glsl */ `  float artStood = 0.0;
  if (artAfar > 0.0) {
    vec3 eye = normalize(cameraPosition - vAtmHillPos);
    vec3 up = normalize(cross(dFdx(vAtmHillPos), dFdy(vAtmHillPos)));
    float steep = dot(eye, up);
    vec3 along = normalize(eye - up * steep + vec3(1e-5));
    float reach = min(${WHEAT_FROM_AFAR.hedgeHeight.toFixed(1)} / max(abs(steep), 0.05), ${WHEAT_FROM_AFAR.reach.toFixed(1)});
    float bent = atmHedgeD - atmField.r * 8.0;
    float soft = min(length(dFdx(atmXZ)), length(dFdy(atmXZ))) * 0.75 + 0.2;
    vec2 gx = dFdx(atmUV), gy = dFdy(atmUV);
    float at = 0.0, near = atmHedgeD;
    for (int i = 0; i < 2; i++) {
      at = min(1.0, at + max(near - atmHalf * 0.5, 0.3) / reach);
      near = textureGrad(uAtmHillField, atmUV + along.xz * at * reach / ${(EXTENT * 2).toFixed(1)}, gx, gy).r * 8.0 + bent;
      float seen = (1.0 - smoothstep(atmHalf - soft, atmHalf + soft, near)) * (1.0 - smoothstep(0.8, 1.0, at));
      if (seen > atmLine) {
        atmLine = mix(atmLine, seen, artAfar);
        artStood = (1.0 - at) * artAfar;
      }
    }
  }
`
  : '';
const WHEAT_HEDGE_TONE = wheat
  ? `  atmHedgeTone *= 1.0 + ${FIN_HILLS ? '0.2' : '0.5'} * artStood;\n`
  : '';
const WHEAT_LAST = wheat
  ? '  artGold *= (1.0 - atmHedge) * (1.0 - atmWood) * atmDressSward;\n'
  : '';

/**
 * Half-width of a hedge as drawn (m), before `atmHedgeRow`'s third. finHills: 3 m of
 * thorn close by and 3.6 m from afar, where it is darker too and does not fade: it is
 * what holds the fields together, and it was gone from the station platform.
 */
const HEDGE_AFAR = 'smoothstep(110.0, 280.0, length(vViewPosition))';
const HEDGE_HALF = FIN_HILLS
  ? `mix(1.12, 1.4, ${HEDGE_AFAR})`
  : HILL_COUNTRY.hedgeMetres.toFixed(2);
const HEDGE_DARK = FIN_HILLS ? `  atmHedgeTone *= mix(0.9, 0.6, ${HEDGE_AFAR});\n` : '';

/**
 * endHills: inside the ring where hedges stand (`HILL_HEDGES.ring`) the painted band is a
 * verge: long rough grass along the boundary, right through its openings, and bare shaded
 * earth under the hedge itself (the dress texture's alpha).
 */
const END_VERGE = END_HILLS
  ? /* glsl */ `  float endPaint = smoothstep(${(HILL_HEDGES.ring[1] - 4).toFixed(1)}, ${(HILL_HEDGES.ring[1] + 4).toFixed(1)}, length(atmXZ));
  {
    float endVerge = (1.0 - smoothstep(1.2, 3.4, atmField.r * 8.0 + (atmHillNoise(atmXZ * 0.31 + 2.9) - 0.5) * 2.2))
      * (1.0 - endPaint);
    vec3 endRank = mix(atmAlbedo * vec3(0.72, 0.78, 0.62), vec3(0.085, 0.105, 0.038), 0.55) * (0.8 + 0.4 * atmHillNoise(atmXZ * 1.1 + 5.2));
    atmAlbedo = mix(atmAlbedo, endRank, endVerge * 0.7);
    atmAlbedo = mix(atmAlbedo, vec3(0.028, 0.034, 0.016), smoothstep(0.25, 0.7, atmDress.a) * 0.85);
    // The lawn's own tufts run on up the foot of the hill (meadowSward.ts), so the two have no seam.
    float endTuft = (atmHillNoise(mat2(0.8, -0.6, 0.6, 0.8) * atmXZ * vec2(0.95, 1.2)) - 0.5) * (1.0 - smoothstep(0.3, 1.0, atmFp))
      + (atmHillNoise(mat2(0.6, 0.8, -0.8, 0.6) * atmXZ * vec2(3.4, 2.5) + 3.1) - 0.5) * (1.0 - smoothstep(0.1, 0.34, atmFp));
    float endGrass = max(1.0 - smoothstep(287.0, 318.0, length(atmXZ)), max(0.45, endVerge) * (1.0 - atmRows) * (1.0 - atmTurned));
    atmAlbedo *= 1.0 + 0.9 * endTuft * endGrass;
    atmHedge *= endPaint;
    atmLine *= endPaint;
  }
`
  : '';
/**
 * endHills: the lawn's green as the lawn is drawn. Read off the pictures at noon, at dusk and
 * at night, the foot of the hill was the same third too dark and too brown along the line
 * where the two meet, all round the valley's western side.
 */
const END_FOOT = END_HILLS
  ? /* glsl */ `  if (uArtE1 > 0.0)
    atmAlbedo *= mix(vec3(1.0), vec3(1.28, 1.5, 1.34), artFoot * (1.0 - smoothstep(0.2, 0.6, atmDress.a)));
`
  : '';
/** endHills: a standing hedge's shade on the field, read where it stands and not where it is painted. */
const END_HEDGE_SHADE = END_HILLS
  ? /* glsl */ `    vec2 endOff = atmSunXZ * min(length(atmSunW.xz) / max(atmSunW.y, 0.05) * 1.9, 6.0) / ${(EXTENT * 2).toFixed(1)};
    float endCast = max(smoothstep(0.2, 0.75, texture2D(uAtmHillDressMap, atmUV + endOff * 0.45).a),
      smoothstep(0.2, 0.75, texture2D(uAtmHillDressMap, atmUV + endOff * 0.9).a));
    atmAlbedo *= 1.0 - 0.5 * endCast * smoothstep(0.08, 0.3, atmSunW.y) * mix(0.3, 1.0, atmDay);
`
  : '';

const COUNTRY_PARS_FRAGMENT = /* glsl */ `
uniform sampler2D uAtmHillAlbedo;
uniform sampler2D uAtmHillField;
uniform float uAtmHillAir;
uniform float uAtmFieldCrop;
uniform float uAtmHedgeForm;
uniform float uAtmHedgeTrees;
uniform float uAtmHillJoin;
uniform float uAtmHazeWarm;
uniform float uAtmFieldRows;
uniform float uAtmHedgeRow;
uniform float uAtmHillDress;
uniform sampler2D uAtmHillDressMap;
varying vec3 vAtmHillPos;
float atmHillRelief = 0.0;
// A soft periodic stripe: 1 on the line, 0 between, width a share of the period.
float atmHillStripe(float c, float width) {
  float d = abs(fract(c) - 0.5);
  float aa = fwidth(c) + 0.02;
  return smoothstep(width * 0.5 + aa, width * 0.5 - aa, 0.5 - d);
}
float atmHillSward = 1.0;
${WHEAT_PARS}uniform float uTerBlade;
uniform float uTerSheen;
${GRASS_BLADE_LEAN_GLSL}
float atmHillHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float atmHillNoise(vec2 p) {
  vec2 c = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(atmHillHash(c), atmHillHash(c + vec2(1.0, 0.0)), f.x),
    mix(atmHillHash(c + vec2(0.0, 1.0)), atmHillHash(c + vec2(1.0)), f.x), f.y);
}
${HILL_FIELDS_PARS}`;

const COUNTRY_COLOR = /* glsl */ `
{
  vec2 atmXZ = vAtmHillPos.xz;
  vec2 atmUV = (atmXZ + ${EXTENT.toFixed(1)}) / ${(EXTENT * 2).toFixed(1)};
  vec4 atmCrop = texture2D(uAtmHillAlbedo, atmUV);
  vec4 atmField = texture2D(uAtmHillField, atmUV);
  vec4 atmDress = texture2D(uAtmHillDressMap, atmUV);
${HILL_FIELDS_BEARING}  float atmTrackD = abs(atmDress.g * 255.0 - 128.0) / 16.0;
  float atmDressSward = 1.0;
  vec3 atmSunW = vec3(0.0, 1.0, 0.0);
  #if NUM_DIR_LIGHTS > 0
    atmSunW = normalize((vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz);
  #endif
  // Metres per pixel on the ground: every detail below fades as it nears it.
  float atmFp = max(length(fwidth(atmXZ)), 0.001);
  float atmNear = 1.0 - smoothstep(0.35, 1.6, atmFp);
  // 1 under the sun, 0 under the moon (whose key is blue: r/b about 0.4).
  float atmDay = 1.0;
  #if NUM_DIR_LIGHTS > 0
    atmDay = smoothstep(0.55, 0.9, directionalLights[0].color.r / max(directionalLights[0].color.b, 1e-4));
  #endif
  // Field: grass mottle and, on cereal and hay, tramlines 18 m apart.
  // Within 100 m (castle camera) a field at 0.16 of mottle was one flat
  // fill: tussocks at 0.6 m join the 2 m and 8 m drifts as they resolve.
  float atmTuft = mix(atmHillNoise(atmXZ * 1.7 + 5.3), 0.5, smoothstep(0.06, 0.3, atmFp));
  float atmMottle = atmHillNoise(atmXZ * 0.45) * 0.5 + atmHillNoise(atmXZ * 0.13 + 3.1) * 0.3
    + atmTuft * 0.2;
  vec3 atmAlbedo = atmCrop.rgb * (1.0 + (atmMottle - 0.5) * 0.3 * atmNear);
  float atmRowAngle = atmField.b * 3.14159;
  vec2 atmRowDir = vec2(cos(atmRowAngle), sin(atmRowAngle));
  float atmRowD = abs(fract(dot(atmXZ, atmRowDir) / 18.0) - 0.5) * 18.0;
  float atmRows = step(0.05, atmField.b);
  // Turned holdings (field.a: 0.5 fallow, 1 ploughed) carry no tramlines.
  float atmTurned = smoothstep(0.25, 0.4, atmField.a);
  float atmTram = (1.0 - smoothstep(0.3, 0.3 + atmFp, atmRowD)) * atmRows
    * min(1.0, 0.6 / atmFp) * (1.0 - atmTurned * uAtmFieldCrop);
  atmAlbedo *= 1.0 - 0.18 * atmTram;
  // FIELD CHARACTER (atmFieldCrop). Drill rows 3.2 m apart and furrows 1.4 m
  // apart fade by their own coordinate's footprint (rows seen end-on stay,
  // rows seen across go), gone by 6 px a period; at 0.12, fading from 8 px to
  // 4 px, the rows drew as corduroy on the stubble at night (vs9-night).
  // Pasture keeps patches at 11 m and 27 m out to 3.6 and 9 m a pixel, where
  // it was one fill.
  float atmDrillC = dot(atmXZ, atmRowDir) / 3.2;
  float atmDrill = (0.5 + 0.5 * cos(atmDrillC * 6.28318))
    * (1.0 - smoothstep(0.08, 0.16, fwidth(atmDrillC)));
  float atmFurrowAngle = atmCrop.a * 3.14159;
  float atmFurrowC = dot(atmXZ, vec2(cos(atmFurrowAngle), sin(atmFurrowAngle))) / 1.4;
  float atmFurrow = (0.5 + 0.5 * cos(atmFurrowC * 6.28318))
    * (1.0 - smoothstep(0.08, 0.16, fwidth(atmFurrowC)));
  float atmPatch = mix(0.5, atmHillNoise(atmXZ * 0.09 + 2.7), 1.0 - smoothstep(1.8, 3.6, atmFp)) * 0.55
    + mix(0.5, atmHillNoise(atmXZ * 0.037 + 6.1), 1.0 - smoothstep(4.5, 9.0, atmFp)) * 0.45;
  vec3 atmCharacter = vec3(1.0 - 0.09 * atmDrill * atmRows * (1.0 - atmTurned));
  atmCharacter *= mix(vec3(1.0), mix(vec3(0.9, 0.94, 0.97), vec3(1.08, 1.05, 0.93), atmPatch),
    (1.0 - atmRows) * (1.0 - atmTurned));
  atmCharacter *= 1.0 - 0.2 * atmFurrow * smoothstep(0.75, 0.9, atmField.a);
  atmAlbedo *= mix(vec3(1.0), atmCharacter, uAtmFieldCrop);
  // FIELD ROWS (atmFieldRows). At the village camera a field 200-300 m off is
  // 0.11-0.14 m a pixel across and 0.3-0.4 m up the slope, so rows at 1.6 m
  // and passes at 4.8 m resolve at 6-14 px whichever way they run; each fades
  // out between 6 and 3 px a period by its own footprint, never aliasing.
  // Full strength by day only: under the moon rows this strong were the
  // corduroy of vs9-night.
  {
    float atmDayW = mix(0.3, 1.0, atmDay);
    float atmPasture = (1.0 - atmRows) * (1.0 - atmTurned);
    float atmEdgeD = atmField.r * 8.0;
    // Headland: a grass margin by the hedge, then rows turned along it.
    float atmMargin = 1.0 - smoothstep(2.0, 2.6, atmEdgeD);
    float atmHead = smoothstep(2.0, 2.6, atmEdgeD) * (1.0 - smoothstep(6.2, 7.0, atmEdgeD));
${HILL_FIELDS_ROWS}    float atmC1 = dot(atmXZ, atmRowDir) / 1.6;
    float atmC2 = dot(atmXZ, atmRowDir) / 4.8;
    float atmCh = atmEdgeD / 1.6;
    float atmMain = 0.2 * atmHillStripe(atmC1, 0.4) * (1.0 - smoothstep(0.17, 0.34, fwidth(atmC1)))
      + 0.1 * atmHillStripe(atmC2, 0.3) * (1.0 - smoothstep(0.17, 0.34, fwidth(atmC2)));
    // Headland rows fade on the worst-direction footprint too: run toward the
    // camera they resolved across but not along, and at 17.25 read as long
    // dark streaks down a golden field (look9 lake, 2440-2560, 150-300).
    float atmTurn = 0.2 * atmHillStripe(atmCh, 0.4)
      * (1.0 - smoothstep(0.17, 0.34, max(fwidth(atmCh), atmFp)));
    // Cut hay in about a third of the row fields: windrows 5.5 m apart on pale stubble.
    float atmMown = step(fract(atmField.b * 53.7), 0.34);
    float atmC3 = dot(atmXZ, atmRowDir) / 5.5;
    float atmWind = atmHillStripe(atmC3, 0.24) * (1.0 - smoothstep(0.17, 0.34, fwidth(atmC3)));
    vec3 atmRowTone = vec3(1.0 - mix(atmMain, atmTurn, atmHead) * (1.0 - atmMown));
    atmRowTone *= mix(vec3(1.0), mix(vec3(1.1, 1.08, 1.0), vec3(0.72, 0.8, 0.58), atmWind),
      atmMown * (1.0 - atmHead));
    atmRowTone = mix(atmRowTone, vec3(0.86, 1.02, 0.8), atmMargin * 0.8);
    vec3 atmK = mix(vec3(1.0), atmRowTone, atmRows * (1.0 - atmTurned));
    // Ploughed: furrows at 1.4 m deepened, and the plough's lands at 13 m.
    float atmLandC = atmFurrowC / 9.3;
    float atmPloughK = 1.0
      - 0.3 * atmHillStripe(atmFurrowC, 0.45) * (1.0 - smoothstep(0.17, 0.34, fwidth(atmFurrowC)))
      - 0.1 * (0.5 + 0.5 * cos(atmLandC * 6.28318)) * (1.0 - smoothstep(0.17, 0.34, fwidth(atmLandC)));
    atmK *= mix(1.0, atmPloughK, smoothstep(0.75, 0.9, atmField.a));
    // Pasture: dark clumps (rush, thistle) at about 3 m and 1 m, and a coarser
    // sward grain that carries the lawn's up the hill's foot.
    // atmFp is the footprint up the slope (0.3-0.8 m there), so the clumps
    // fade on it later than a level patch would: at 0.35-0.7 they had gone
    // from every pasture on the village camera's hill (v13-noon).
    float atmClump = smoothstep(0.56, 0.72, atmHillNoise(atmXZ * 0.35 + 1.7))
        * (1.0 - smoothstep(0.7, 1.3, atmFp)) * 0.32
      + smoothstep(0.6, 0.76, atmHillNoise(atmXZ * 0.55 + 4.2)) * (1.0 - smoothstep(0.3, 0.6, atmFp)) * 0.22
      + (atmHillNoise(atmXZ * 0.085 + 6.3) - 0.5) * 0.08 * (1.0 - smoothstep(2.5, 5.0, atmFp));
${HILL_FIELDS_PASTURE}    float atmSwardGrain = (atmHillNoise(atmXZ * 1.2 + 8.1) - 0.5) * (1.0 - smoothstep(0.15, 0.35, atmFp)) * 0.3;
    atmK *= mix(vec3(1.0), vec3(1.0 - atmClump + atmSwardGrain) * mix(vec3(1.0), vec3(0.92, 0.96, 0.86), max(atmClump, 0.0)),
      atmPasture);
    atmAlbedo *= mix(vec3(1.0), mix(vec3(1.0), atmK, atmDayW), uAtmFieldRows);
  }
${WHEAT_ROWS}  // Hedge: drawn from its distance, never narrower than a pixel, thinned in
  // tone (coverage) once it is narrower than that.
  float atmHedgeD = atmField.r * 8.0;
  // Close up a hedge's side is bushes, not a ruled line (atmHedgeForm).
  // Its 1.1 m period goes by 6 px: under that, seen across at a low camera,
  // it drew every hedge edge as pixel stairs (c6-noon lake).
  atmHedgeD += (atmHillNoise(atmXZ * 0.9 + 4.4) - 0.5) * 0.6
    * (1.0 - smoothstep(0.1, 0.19, atmFp)) * uAtmHedgeForm;
  // Runs left open and gates, near only (HILL_HEDGE_FORM.gap).
  atmHedgeD += 9.0 * uAtmHedgeForm * max(
    (1.0 - smoothstep(${(HILL_HEDGE_FORM.gap - 0.04).toFixed(2)}, ${(HILL_HEDGE_FORM.gap + 0.04).toFixed(2)},
      atmHillNoise(atmXZ / 38.0 + vec2(7.7, 2.3)))) * (1.0 - smoothstep(1.2, 2.4, atmFp)),
    (1.0 - smoothstep(${(HILL_HEDGE_FORM.gate - 0.03).toFixed(2)}, ${HILL_HEDGE_FORM.gate.toFixed(2)},
      atmHillNoise(atmXZ / 7.0 + vec2(3.1, 5.9)))) * (1.0 - smoothstep(0.6, 1.2, atmFp)));
  // A track runs through the hedge (atmHillDress).
  atmHedgeD += 9.0 * uAtmHillDress
    * (1.0 - smoothstep(${(HILL_DRESS.track + 0.8).toFixed(2)}, ${(HILL_DRESS.track + 1.6).toFixed(2)}, atmTrackD));
  // HEDGEROW (atmHedgeRow): wider, with a ragged edge at 6 m and 2 m.
  atmHedgeD += ((atmHillNoise(atmXZ * 0.17 + 2.2) - 0.5) * 0.9 * (1.0 - smoothstep(0.35, 0.8, atmFp))
    + (atmHillNoise(atmXZ * 0.5 + 6.6) - 0.5) * 0.5 * (1.0 - smoothstep(0.12, 0.25, atmFp))) * uAtmHedgeRow;
${HILL_FIELDS_HEDGE}  float atmHalf = max(${HEDGE_HALF} * mix(1.0, 1.3, uAtmHedgeRow), atmFp * 0.6);
  float atmAa = atmFp * mix(0.5, 0.75, uAtmHedgeForm);
  float atmLine = 1.0 - smoothstep(atmHalf - atmAa, atmHalf + atmAa, atmHedgeD);
${WHEAT_HEDGE}  // HEDGE TREES (atmHedgeTrees). Along about a third of hedge runs, crowns of
  // about 7 m swell out of the line, domed, lit on top, each with its shadow
  // across the field. Not stamped into the field as D-142's were: a crown
  // alone in a field read as a dark oval decal. Past 1.4 m a pixel the crowns
  // merge to a wider, unbroken run. A first form (2.2 m swell, dark canopy,
  // every hedge casting) drew each hedge as a smeared double line (vs9-noon).
  vec2 atmBeltAt = atmXZ * 0.011 + vec2(4.2, 1.9);
  vec2 atmLobeAt = atmXZ * 0.155 + 1.3;
  float atmLobeFar = smoothstep(0.9, 1.8, atmFp);
  float atmCrownW = smoothstep(0.6, 0.72, atmHillNoise(atmBeltAt))
    * smoothstep(0.38, 0.72, mix(atmHillNoise(atmLobeAt), 0.6, atmLobeFar)) * 3.0 * uAtmHedgeTrees;
  float atmCrownM = max(0.0,
    1.0 - smoothstep(atmHalf - atmAa, atmHalf + atmAa, atmHedgeD - atmCrownW) - atmLine);
  // A hedge thins in places and, past 250 m, gives way to the holdings' own
  // tones: drawn at full strength to the crest the network read as leading
  // in a window (c3-noon farm). Under the moon it is a softer line still.
  float atmFar = smoothstep(250.0, 520.0, length(vViewPosition));
  float atmHedge = atmLine
    * min(1.0, ${FIN_HILLS ? '1.82' : HILL_COUNTRY.hedgeMetres.toFixed(2)} / atmHalf)
    * mix(0.55 + 0.45 * atmHillNoise(atmXZ * 0.045), 0.85 + 0.15 * atmHillNoise(atmXZ * 0.045), uAtmHedgeRow)
    * mix(1.0, ${FIN_HILLS ? '1.0' : wheat ? '0.8' : '0.4'}, atmFar)
    * (1.0 - 0.35 * (1.0 - atmDay) * uAtmHedgeForm);
${END_VERGE}  // Close up a hedge is a row of bushes: lumps of about 1.5 m along it,
  // each lit on its sunward side through the relief below.
  float atmBush = atmHillNoise(atmXZ * 0.65 + 9.1);
  vec3 atmHedgeTone = mix(atmCrop.rgb * 0.5, vec3(0.036, 0.054, 0.024), 0.5)
    * (0.75 + 0.5 * atmBush);
  // A hedgerow is green, and paler on its ragged, sky-lit top.
  float atmHedgeTop = max(0.0, 1.0 - atmHedgeD * atmHedgeD / (atmHalf * atmHalf));
  // Dark inside and at its flanks, as leaves shade leaves (at 0.05 it read as
  // a flat olive band, v14-noon village).
  atmHedgeTone = mix(atmHedgeTone, vec3(0.03, 0.056, 0.019) * (0.8 + 0.4 * atmBush)
    * (0.75 + 0.9 * atmHedgeTop * (0.5 + atmHillNoise(atmXZ * 0.4 + 3.3))), uAtmHedgeRow);
${HILL_FIELDS_HEDGE_TONE}${WHEAT_HEDGE_TONE}${HEDGE_DARK}  // The shadow of a 4 m crown, read from the boundary distance toward the
  // sun (one more fetch), capped at four heights. Crowns only: the hedge
  // line casting too doubled every hedge.
  #if NUM_DIR_LIGHTS > 0
  if (uAtmHedgeTrees > 0.001) {
    vec2 atmToCaster = atmSunW.xz / max(atmSunW.y, 0.25) * 4.0;
    float atmCasterD = texture2D(uAtmHillField, atmUV + atmToCaster / ${(EXTENT * 2).toFixed(1)}).r * 8.0;
    float atmCasterW = smoothstep(0.6, 0.72, atmHillNoise(atmBeltAt + atmToCaster * 0.011))
      * smoothstep(0.38, 0.72, mix(atmHillNoise(atmLobeAt + atmToCaster * 0.155), 0.6, atmLobeFar)) * 3.0;
    float atmCast = (1.0 - smoothstep(atmHalf - atmAa, atmHalf + atmAa + 0.5, atmCasterD - atmCasterW))
      * smoothstep(atmHalf, atmHalf + 0.5, atmCasterD)
      * smoothstep(0.05, 0.2, atmSunW.y) * atmDay * uAtmHedgeTrees * mix(1.0, 0.5, atmFar);
    atmAlbedo *= 1.0 - 0.38 * atmCast * (1.0 - atmLine);
  }
  #endif
  // The hedgerow's shadow across the field away from the sun, from a 2.2 m
  // top (one more fetch of the boundary distance). Only while it spans more
  // than a pixel or two: thinner, a hedge and its shadow drew a double line.
  #if NUM_DIR_LIGHTS > 0
  if (uAtmHedgeRow > 0.001) {
    // Capped at 2.4 m so the shadow stays attached to its hedge, and gone as
    // the sun drops: a shifted copy 12 m off drew detached dark streaks down
    // the golden fields (look9 lake 17.25, 2440-2560, 150-300).
    vec2 atmSunXZ = atmSunW.xz / max(length(atmSunW.xz), 1e-4);
    vec2 atmHedgeOff = atmSunXZ * min(length(atmSunW.xz) / max(atmSunW.y, 0.05) * 2.6, 2.4);
    float atmHedgeCastD = texture2D(uAtmHillField, atmUV + atmHedgeOff / ${(EXTENT * 2).toFixed(1)}).r * 8.0;
    float atmHedgeCast = (1.0 - smoothstep(atmHalf - atmAa, atmHalf + atmAa, atmHedgeCastD))
      * smoothstep(1.0, 2.5, length(atmHedgeOff) / atmFp)
      * smoothstep(0.12, 0.4, atmSunW.y) * mix(0.3, 1.0, atmDay) * mix(1.0, 0.5, atmFar);
    atmAlbedo *= 1.0 - 0.55 * atmHedgeCast * uAtmHedgeRow${END_HILLS ? ' * endPaint' : ''};
${END_HEDGE_SHADE}  }
  #endif
  atmAlbedo = mix(atmAlbedo, atmHedgeTone, atmHedge);
  // A crown seen from above is canopy lit from the sky, a step paler than
  // the hedge it stands in; its dome (relief below) gives it a sun side.
  atmAlbedo = mix(atmAlbedo,
    mix(vec3(0.075, 0.1, 0.046), vec3(0.11, 0.136, 0.06), atmCrop.a) * (0.9 + 0.2 * atmBush),
    atmCrownM * mix(1.0, 0.6, atmFar));
  // Wood: canopy edge from its distance; crowns of about 3.5 m in groups of
  // about 9 m, dark gaps between them, sunlit and shaded through the relief.
  float atmWoodAa = fwidth(atmField.g) * 0.75 + 0.004;
  float atmWood = smoothstep(0.5 - atmWoodAa, 0.5 + atmWoodAa, atmField.g);
  float atmCrown = atmHillNoise(atmXZ * 0.29) * 0.62 + atmHillNoise(atmXZ * 0.11 + 7.7) * 0.38;
  float atmCrownSeen = 1.0 - smoothstep(0.6, 2.4, atmFp);
  float atmCrownTone = mix(0.5, atmCrown, atmCrownSeen);
  vec3 atmCanopy = mix(vec3(0.048, 0.068, 0.034), vec3(0.076, 0.098, 0.046), atmCrop.a)
    * (0.75 + 0.5 * atmCrownTone);
  atmAlbedo = mix(atmAlbedo, atmCanopy, atmWood);
  // DRESS (atmHillDress): tracks with ruts and a green crest, farm yards, the
  // town's gardens, and the shade of the crowns and buildings on the hill
  // (the dress cover, read again toward the sun from the crowns' height).
  if (uAtmHillDress > 0.001) {
    float atmTrack = 1.0 - smoothstep(${HILL_DRESS.track.toFixed(2)} - atmFp * 0.6,
      ${HILL_DRESS.track.toFixed(2)} + atmFp * 0.6, atmTrackD);
    float atmRut = (1.0 - smoothstep(0.18, 0.34, abs(atmTrackD - 0.8))) * (1.0 - smoothstep(0.08, 0.2, atmFp));
    float atmTrackCrest = (1.0 - smoothstep(0.25, 0.45, atmTrackD)) * (1.0 - smoothstep(0.1, 0.25, atmFp));
    vec3 atmTrackTone = mix(vec3(0.22, 0.19, 0.13) * (0.85 + 0.3 * atmHillNoise(atmXZ * 0.7)) * (1.0 - 0.3 * atmRut),
      atmCrop.rgb * 0.9, atmTrackCrest * 0.7);
    // A yard's edge is trodden into the grass, not ruled.
    float atmYard = smoothstep(0.62, 0.95, atmDress.b + (atmHillNoise(atmXZ * 0.35 + 2.0) - 0.5) * 0.35);
    float atmGarden = smoothstep(0.25, 0.4, atmDress.b) * (1.0 - atmYard);
    float atmBedC = length(atmXZ) / 1.3;
    float atmBedRow = atmHillStripe(atmBedC, 0.45) * (1.0 - smoothstep(0.17, 0.34, fwidth(atmBedC)));
    vec3 atmGardenTone = mix(vec3(0.12, 0.17, 0.06) * (0.9 + 0.2 * atmHillNoise(atmXZ * 0.5)),
      mix(vec3(0.16, 0.12, 0.075), vec3(0.08, 0.13, 0.045), atmBedRow),
      step(0.55, atmHillNoise(atmXZ / 9.0 + 3.7)));
    vec3 atmDressed = mix(atmAlbedo, atmGardenTone, atmGarden * (1.0 - atmWood));
    atmDressed = mix(atmDressed, vec3(0.17, 0.15, 0.1) * (0.75 + 0.5 * atmHillNoise(atmXZ * 0.3 + 5.0)), atmYard);
    atmDressed = mix(atmDressed, atmTrackTone, atmTrack);
    float atmShade = 0.22 * smoothstep(0.3, 0.9, atmDress.r);
    #if NUM_DIR_LIGHTS > 0
      // At most 7 m long, and fading out below 0.4 of sun height (look9 lake streaks).
      vec2 atmCoverOff = atmSunW.xz / max(length(atmSunW.xz), 1e-4)
        * min(length(atmSunW.xz) / max(atmSunW.y, 0.05) * ${HILL_DRESS.shadowHeight.toFixed(1)}, 7.0);
${
  // ART E2: the one read goes when E2 is on for good
  HILL_SHADE_JOINED
    ? joinedShadeGlsl((EXTENT * 2).toFixed(1))
    : `      float atmCover = texture2D(uAtmHillDressMap, atmUV + atmCoverOff / ${(EXTENT * 2).toFixed(1)}).r;`
}
      atmShade = max(atmShade, 0.5 * ${HILL_SHADE_JOINED ? 'atmCast' : 'smoothstep(0.15, 0.6, atmCover)'}
        * smoothstep(0.12, 0.4, atmSunW.y) * mix(0.35, 1.0, atmDay));
    #endif
    atmAlbedo = mix(atmAlbedo, atmDressed * (1.0 - atmShade), uAtmHillDress);
    atmDressSward = 1.0 - (atmTrack + atmYard * (1.0 - atmTrack)) * uAtmHillDress;
  }
${HILL_FIELDS_FOOT}${END_FOOT}${seasonHill(EXTENT * 2)}  diffuseColor.rgb = atmAlbedo;
  // 2.6 m of crown relief lit every crown on a shaded slope brighter than
  // the field round it: pale discs (c1-noon village).
  // A crown is a dome, rounded from its wood distance (metres in, up to 3):
  // flat, a hedge tree read as a dark hole in the field (c4-gold village).
  // A hedge's relief needs the hedge to span a few pixels (atmHedgeForm):
  // narrower, its bump's derivative is one lit and one dark pixel along every
  // line, the bright-edged crack of the night frames. By day 0.6 of it stays
  // while the hedge spans 1.5 px or more: on a slope seen edge-on the lit rim
  // is most of what draws a hedge (vs9-gold); thinner, its derivative stepped
  // with the pixel quads (c6-noon lake). A wood's 3 m edge swell fades the
  // same way: bump-mapped across fewer than 2 px it drew pixel stairs along
  // every wood edge seen from the lake (c6-noon lake, 700-1500, 225-300).
  float atmWoodIn = clamp((atmField.g * 255.0 - 128.0) / 10.6, 0.0, 3.0)
    * smoothstep(2.0, 5.0, 3.0 / atmFp);
  float atmRimKeep = 0.6 * atmDay * smoothstep(1.5, 3.0, 2.0 * atmHalf / atmFp);
  atmHillRelief = (atmWood * ((atmCrown - 0.5) * 0.8 * atmCrownSeen + atmWoodIn * 0.9)
    + atmHedge * max(0.0, 1.0 - atmHedgeD * atmHedgeD / (atmHalf * atmHalf))
      * (0.9 + 0.8 * atmBush) * atmNear
      * mix(1.0, 1.3 * (0.7 + 0.6 * atmHillNoise(atmXZ * 0.25 + 1.1)), uAtmHedgeRow)
      * mix(1.0, atmRimKeep + (1.0 - atmRimKeep) * smoothstep(3.0, 6.0, 2.0 * atmHalf / atmFp),
        uAtmHedgeForm)
    + atmCrownM * (atmCrownW - max(0.0, atmHedgeD - atmHalf)) * 1.1
      * smoothstep(1.5, 3.0, atmCrownW / atmFp)
    + (atmMottle - 0.5) * 0.22 * atmNear);
${HILL_FIELDS_HEDGE_RELIEF}  atmHillSward = (1.0 - atmWood) * (1.0 - atmHedge) * (1.0 - atmCrownM) * atmDressSward;
${HILL_FIELDS_SWARD}${WHEAT_LAST}}
`;

const COUNTRY_NORMAL = /* glsl */ `
{
  vec3 atmGeometric = normal;
  // Relief in METRES against view-space metres (perturbNormalArb's units).
  vec3 atmP = -vViewPosition;
  vec3 atmDx = dFdx(atmP), atmDy = dFdy(atmP);
  vec3 atmR1 = cross(atmDy, normal), atmR2 = cross(normal, atmDx);
  float atmDet = dot(atmDx, atmR1);
  vec2 atmDr = vec2(dFdx(atmHillRelief), dFdy(atmHillRelief));
${HILL_FIELDS_SLOPE}  vec3 atmBumped = abs(atmDet) * normal - sign(atmDet) * (atmDr.x * atmR1 + atmDr.y * atmR2);
  float atmLen = length(atmBumped);
  if (abs(atmDet) > 1e-9 && atmLen > 1e-6) normal = atmBumped / atmLen;
${HILL_FIELDS_NORMAL}  // The sward stands toward a low sun as the lawn's does (groundCharacter.ts,
  // terBlade), so the hill foot and the meadow below it take one light.
  #if NUM_DIR_LIGHTS > 0
    float atmLean = atmHillSward * uTerBlade * ${GRASS_BLADE_LEAN.meadow.toFixed(3)};
    if (atmLean > 0.0005) {
      vec3 atmUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      normal = terBladeLean(normal, atmGeometric, atmUp, directionalLights[0].direction, atmLean);
    }
  #endif
}
`;

/**
 * Light the hills take beyond the lawn's (term `atmHillAir`). A slope turned
 * from the sun is lit, in the valley, by the sunlit fields facing it as well
 * as by the sky; with only the sky it went near black against the lawn when
 * a camera looks toward the sun (c1-noon village). And the backdrop carries
 * more air than the fog chunk's at 300-500 m, toward the horizon colour, as a
 * landscape photograph does. Both start past the ring's foot, so the join to
 * the lawn is the fog chunk's alone. Shared with the town on the hill.
 */
export const HILL_BOUNCE = 0.45;
// To 0.45 by 640 m: the mid ring's far slopes stand inside the far range's
// foot from the farm camera and, at 0.32 by 520 m, read as a darker flat lens
// against its paler flank (c4-gold farm).
// finHills: 0.22. A wooded crest at 400 m went to the sky's own tone from the gate, and
// its trees, which stand up out of it, were left hanging.
export const HILL_BACKDROP_AIR = [265, 640, FIN_HILLS ? 0.22 : 0.45] as const;
/**
 * The air's colour and spread (term `atmHazeWarm`). The fog colour weighted
 * 0.85 / 1.0 / 1.15 by channel tinted the hills cyan over green fields (farm
 * hill 149,175,180, b/r 1.21; judge #3 "haze leans cyan"). Warm: the fog
 * colour 40% toward its own grey, red up and blue down a little, and the
 * spread nearly even, as the far range's `hazeGrey` treats its own air.
 */
export const HILL_HAZE_WARM = {
  grey: 0.4,
  tint: [1.04, 1.0, 0.95],
  spread: [1.0, 1.0, 1.04],
} as const;
/** The hills' air colour: the scene fog, greyed and warmed by `atmHazeWarm`. */
export const HILL_AIR_COLOUR = /* glsl */ `mix(fogColor, mix(fogColor, vec3(dot(fogColor, vec3(0.2126, 0.7152, 0.0722))),
  ${HILL_HAZE_WARM.grey.toFixed(2)}) * vec3(${HILL_HAZE_WARM.tint.map((v) => v.toFixed(2)).join(', ')}), uAtmHazeWarm)`;
/**
 * finHills: and the fog chunk's own share is held back a little on the hills, their
 * trees and their town alike, most where it is half way. At 480 m it took 0.63 of a
 * hill and left no hill; in thick weather, where it takes nearly all, nothing changes.
 * Like the backdrop's air it comes in up the slope (`foot`), so the join keeps the lawn's.
 */
/**
 * endTown: under rain the fog chunk took 0.94 of the hill and its town, and left one pale
 * sheet with a jagged top. In air that thick (density above any clear day's) hill, trees
 * and houses keep three tenths of their own dark, so they stand slate grey under the cloud.
 * It comes in up the slope, by the place itself and alike for ground, leaf and wall: while the
 * ground had one ramp and the trees none, hedge and copse drew a ragged dark shore over it.
 */
const END_SHOWER_AIR = artOn('endTown')
  ? /* glsl */ `  #ifdef FOG_EXP2
  float hillOut = length(cameraPosition.xz + (vec4(vFogViewPosition, 0.0) * viewMatrix).xz);
  hillHeld = min(hillHeld, vec3(mix(1.0, 0.7, smoothstep(0.0030, 0.0038, abs(fogDensity))
    * smoothstep(250.0, 340.0, length(vFogViewPosition)) * smoothstep(283.0, 352.0, hillOut))));
  #endif
`
  : '';
const heldAirGlsl = (foot: string) =>
  FIN_HILLS
    ? /* glsl */ `
{
  vec3 hillClear = max(1.0 - fogFactor, vec3(0.02));
  vec3 hillHeld = fogFactor * (1.0 - 0.6 * hillClear * smoothstep(250.0, 450.0, length(vFogViewPosition)) * ${foot});
${END_SHOWER_AIR}  gl_FragColor.rgb = fogColor * hillHeld + (gl_FragColor.rgb - fogColor * fogFactor) / hillClear * (1.0 - hillHeld);
}`
    : '';
const backdropAirGlsl = (foot: string) => /* glsl */ `
#ifdef USE_FOG${heldAirGlsl(foot)}
gl_FragColor.rgb = mix(gl_FragColor.rgb, ${HILL_AIR_COLOUR}, smoothstep(${HILL_BACKDROP_AIR[0].toFixed(1)}, ${HILL_BACKDROP_AIR[1].toFixed(1)},
  length(vFogViewPosition)) * ${HILL_BACKDROP_AIR[2].toFixed(2)} * uAtmHillAir * ${foot}
  * mix(vec3(0.85, 1.0, 1.15), vec3(${HILL_HAZE_WARM.spread.map((v) => v.toFixed(2)).join(', ')}), uAtmHazeWarm));
#endif
`;
/** For the town on the hill, which declares `uAtmHillAir` and `uAtmHazeWarm`. */
export const HILL_BACKDROP_AIR_GLSL = backdropAirGlsl('1.0');
/**
 * Radius (m) over which the hills' backdrop air comes in (term `atmHillJoin`).
 * Keyed on the camera alone, a far camera met the ring's foot already deep in
 * it while the lawn in front had none: farm, x 0.058, blue 123 over 78 in one
 * pixel row. From the foot it rises up the slope instead.
 */
export const HILL_JOIN = [285, 390] as const;
const COUNTRY_BACKDROP_AIR = backdropAirGlsl(
  `mix(1.0, smoothstep(${HILL_JOIN[0].toFixed(1)}, ${HILL_JOIN[1].toFixed(1)}, length(vAtmHillPos.xz)), uAtmHillJoin)${wheat ? ' * (1.0 - artGold)' : ''}`
);
const COUNTRY_BOUNCE = /* glsl */ `
// The lawn's grazing sheen (TerrainMaterial, terSheen) on the hills' sward.
reflectedLight.directDiffuse *= 1.0 + vec3(0.16, 0.15, 0.06)
  * pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 2.0) * atmHillSward * uTerSheen;
#ifdef USE_FOG
reflectedLight.indirectDiffuse += diffuseColor.rgb * ${HILL_AIR_COLOUR} * ${HILL_BOUNCE.toFixed(2)} * uAtmHillAir
  * smoothstep(275.0, 350.0, length(vAtmHillPos.xz)) * (1.0 - artFoot)
  * (0.6 + 0.4 * inverseTransformDirection(normal, viewMatrix).y);
#endif
${HILL_FIELDS_LIGHT}`;

const inject = (source: string, anchor: string, addition: string) => {
  if (!source.includes(anchor)) throw new Error(`hillCountry: anchor ${anchor} missing`);
  return source.replace(anchor, `${anchor}\n${addition}`);
};

// v7: hedge edge noise fades by its own footprint (c6-noon lake).
// v8: field rows, hedgerows and the dress texture (round 4).
// v9: hedge and crown shadows capped in length and faded at low sun; headland
// rows fade on the worst-direction footprint.
export const HILL_COUNTRY_CACHE_KEY = 'millos-atm-hill-country-v9';

/** The lit country material for both site-anchored rings. */
export function createHillCountryMaterial(name: string): THREE.MeshStandardMaterial {
  const { albedo, field } = getBake();
  const dressMap = hillDressMap();
  const material = new THREE.MeshStandardMaterial({ name, roughness: 0.94, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAtmHillAlbedo = albedo;
    shader.uniforms.uAtmHillField = field;
    shader.uniforms.uAtmHillAir = ATM_HILL_AIR;
    shader.uniforms.uAtmFieldCrop = ATM_FIELD_CROP;
    shader.uniforms.uAtmHedgeForm = ATM_HEDGE_FORM;
    shader.uniforms.uAtmHedgeTrees = ATM_HEDGE_TREES;
    shader.uniforms.uAtmHillJoin = ATM_HILL_JOIN;
    shader.uniforms.uAtmHazeWarm = ATM_HAZE_WARM;
    shader.uniforms.uAtmFieldRows = ATM_FIELD_ROWS;
    shader.uniforms.uAtmHedgeRow = ATM_HEDGE_ROW;
    shader.uniforms.uAtmHillDress = ATM_HILL_DRESS;
    shader.uniforms.uAtmHillDressMap = dressMap;
    shader.uniforms.uTerBlade = TER_BLADE;
    shader.uniforms.uTerSheen = visualTerm('terSheen');
    injectHillFields(shader);
    bindSeason(shader.uniforms);
    shader.vertexShader = inject(
      inject(shader.vertexShader, '#include <common>', 'varying vec3 vAtmHillPos;'),
      '#include <worldpos_vertex>',
      'vAtmHillPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
    );
    let fragment = inject(
      shader.fragmentShader,
      '#include <common>',
      SEASON_PARS + SEASON_HILL_PARS + COUNTRY_PARS_FRAGMENT
    );
    fragment = inject(fragment, '#include <color_fragment>', COUNTRY_COLOR);
    fragment = inject(fragment, '#include <normal_fragment_maps>', COUNTRY_NORMAL);
    fragment = inject(fragment, '#include <lights_fragment_end>', COUNTRY_BOUNCE);
    shader.fragmentShader = inject(fragment, '#include <fog_fragment>', COUNTRY_BACKDROP_AIR);
  };
  material.customProgramCacheKey = () =>
    HILL_COUNTRY_CACHE_KEY +
    hillFieldsKey() +
    (HILL_SHADE_JOINED ? '_shade' : '') +
    (FIN_HILLS ? '_patchwork1' : '') +
    (END_HILLS ? '_hedged3' : '') +
    (artOn('endTown') ? '_shower2' : '') +
    SEASON_KEY;
  return material;
}
