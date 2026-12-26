/**
 * WET GROUND (art entry A8): what rain does to stone, concrete and grass.
 *
 * Rain used to ADD light to the ground: a flat fog colour over broad soft
 * patches, which read as thin snow by day, and at night an amber wash cut by a
 * sine wave across world x + z, which read as zebra stripes. Wet ground does two
 * other things, and this module holds both.
 *
 *   1. IT DARKENS. Water fills the pores, so a dry pale slab loses about a third
 *      of its light and a road that is nearly black already loses less
 *      (`WET_SOAK`). The film it wears is thin and broken, so it stays nearly
 *      matt: only its margin beside standing water goes satin.
 *   2. IT HOLDS WATER WHERE IT LIES LOW. A slab settles and tips a few
 *      millimetres, so water lies against its low joint and stops dead along the
 *      saw cut (`millosWetPools`). The edge is a waterline, centimetres wide, not
 *      a fade. A pool is a flat mirror with water's own Fresnel: dark looked
 *      into, bright at a glancing eye.
 *
 * WHAT A POOL MIRRORS. The sky is three's own environment reflection. In front of
 * it stand the things a visitor would look for, traced as outlines in the same
 * fragment, so no second drawing of the scene: the hall with its gables, piers
 * and glazing bars, the lamp rows seen through its glass, the clock tower and its
 * dial, the silos, and the yard's masts and dock floods. Where one stands it
 * REPLACES the sky. A mirror is never brighter than what it mirrors, so the
 * hall's own light is set from pictures of the real frontage (`WET_HALL`): the
 * first version glowed all over and lay in the yard like sheets of card. The damp
 * film shows the same light, faint, broken by the grain of the stone and smeared
 * towards the eye. There is no pattern in world space anywhere here.
 *
 * ONE FIELD, TWO HOSTS. `TerrainMaterial` and `worldSurface` both include this
 * text, so a pool runs across the seam between the terrain and a yard slab.
 * Slab joints sit on multiples of 5 m, as in `utils/concreteSlab.ts`.
 *
 * COST. No draw, no texture, no sampler. One float uniform shared by reference
 * (`WET_LOOK`). Everything sits behind it and behind the ground's wetness, so a
 * dry day pays for two comparisons. The text is long, and a driver compiles it
 * for every program that holds it, so only ground takes it (`SURF_RAINED` in
 * `worldSurface.ts`), and it traces the mill once a pixel, not once for the pool
 * and once for the film.
 *
 * `uWetLook` is 0 with A8 off, and 1 plus the exterior lamp level (0 to 1) with
 * it on: one value to bind instead of two.
 */
import { artOn, artTerm } from '../runtime/artSwitches';
import { onVisualTerm } from '../runtime/visualTerms';
import { WET_YARD_GLSL } from './wetYard';
import { WET_RUTS, WET_RUTS_GLSL, wetRut } from './wetRuts';
import { WEST_MASTS } from '../components/truckbay/frontMasts';

/** The things round the yard in its puddles, a mirror the rain blurs, pools that keep to the flags. */
const FAIR = artOn('finSky');
/** Water in the wheel tracks, and a road that shines from end to end while it rains. */
const SHINING = FAIR && artOn('endGround');
/** Tarmac, which is neither cut into slabs nor laid in pieces. */
const isRoad = (hold: number, slab: number, small: number): boolean =>
  slab < 0.5 && small < 0.05 && hold > 0.5;

/** 0: the old look. 1 to 2: the new look, plus the exterior lamps' level. */
export const WET_LOOK = { value: 0 };

let lampLevel = 0;
/** Fifteenths of a downpour falling now (finSky): 4 a step in `uWetLook`, over the lamps. */
let rainStep = 0;
const writeLook = (on: number): void => {
  WET_LOOK.value = on > 0 ? 1 + lampLevel + 4 * rainStep : 0;
};
onVisualTerm('artA8', writeLook);

/** The exterior lamp driver's level, so pools light with the lamps they mirror. */
export function setWetLookLamps(level: number): void {
  lampLevel = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
  writeLook(artTerm('A8').value);
}

/** How hard it rains now, 0 to 1: it blurs what a pool mirrors. Nothing with finSky off. */
export function setWetLookRain(precipitation: number): void {
  const on = artTerm('finSky').value > 0 && Number.isFinite(precipitation);
  const step = on ? Math.round(15 * Math.min(1, Math.max(0, precipitation))) : 0;
  if (step === rainStep) return;
  rainStep = step;
  writeLook(artTerm('A8').value);
}

/**
 * Light kept by soaked ground at full wetness, by how light it is dry. `dark` is
 * tarmac (linear 0.03 and below), `pale` is concrete, stone and gravel (0.14 and
 * above). `grass` is the terrain's sward, `film` the roughness the thin sheet
 * leaves, `margin` the roughness beside standing water.
 */
export const WET_SOAK = {
  dark: 0.78,
  pale: FAIR ? 0.5 : 0.6,
  darkLuma: 0.03,
  paleLuma: 0.14,
  grass: 0.8,
  /** Pigment deepens as it wets: the share of the grey taken out. */
  deepen: 0.12,
  film: 0.68,
  /** The same for flags and setts, which wear smooth: a satin sheen at a low angle. */
  flagFilm: 0.58,
  margin: 0.4,
  /** Share of the sky and the mill that the thin sheet shows by day, at a glancing eye. */
  sheen: 0.5,
  /** The same while it pours (endGround): the sheet is whole then, and the far road is a mirror. */
  pour: 1,
  /** Light the bed of a pool keeps, on top of the soak. */
  bed: 0.6,
} as const;

/** The standing water: field periods in metres, the lie of a slab, the waterline. */
export const WET_POOLS = {
  jointPitch: 5,
  /** Field value the water stands to at full fill; the field's mean is 0.5. */
  level: 0.355,
  /** How far one slab tips across its 5 m, and how far it has settled, in field units. */
  tilt: 0.16,
  settle: 0.07,
  /** Extra depth in a saw-cut joint. */
  joint: 0.09,
  /** `hold` between which unslabbed ground turns from an even road to uneven paving. */
  unevenFrom: 0.65,
  unevenFull: 0.8,
  /** How much higher water stands in uneven paving, field units: sunk flags do not drain. */
  uneven: 0.05,
  /** Half the waterline's width in field units, before a pixel widens it. */
  edge: 0.006,
  /** Field units per metre of ground, typical: turns a pixel's footprint into an edge. */
  slope: 0.09,
  /** The damp margin above the water. */
  margin: 0.075,
  /**
   * Share of the mirror lost once a pixel spans half a metre: from the overview
   * a yard shows where water lies, and no longer a white sky in every dip.
   */
  far: 0.45,
  /**
   * The same on setts and flags (endGround), whose puddles are a step across: from ten paces
   * they lay on the lane like camouflage. `soft` widens their edge as a pixel grows, and
   * between the footprints `from` and `gone` (metres) they lose the share `far`.
   */
  dips: { soft: 2.4, far: 0.85, from: 0.035, gone: 0.2 },
  /** Wetness at which water begins to lie, and at which the dips are full. */
  from: 0.3,
  full: 0.92,
} as const;

/**
 * Flags that carry their own lie (finSky, `flagLie`). A flag tips a few millimetres
 * toward one corner, so water lies along its two low joints and stops dead there.
 */
export const WET_FLAGS = {
  /** `wetPools` of a surface whose `uv` holds the lie of each flag. */
  hold: 0.93,
  /** Metres of water from the low corner on the flag that lies lowest, at full fill. */
  reach: 1.05,
  /** How low a flag has to lie, 0 to 1, before it holds any. */
  from: 0.38,
  /** How far the sunk places of the path as a whole move that, metres. */
  sunk: 1.5,
  /** Light a soaked flag keeps on top of the soak: the lowest, which drinks most, and the highest. */
  keep: [0.7, 0.96],
  /** Raggedness of the waterline, metres. */
  ragged: 0.2,
} as const;

/**
 * The `uv` of one corner of a flag: metres from its low sides, with the flag's own
 * number (1 to 15, how low it lies) times 4 on the first. `u` and `v` run 0 to 1
 * over the flag. `worn` is 1 in the trodden middle of a path.
 */
export function flagLie(
  u: number,
  v: number,
  width: number,
  length: number,
  x: number,
  z: number,
  worn: number
): [number, number] {
  const low = wetHash(Math.round(x * 20) + 3, Math.round(z * 20) + 11);
  const side = wetHash(Math.round(x * 20) + 37, Math.round(z * 20) + 5);
  const k = 1 + Math.round(14 * Math.min(1, low * 0.8 + 0.2 * worn));
  const uu = side < 0.5 ? u : 1 - u;
  const vv = side * 2 - Math.floor(side * 2) < 0.5 ? v : 1 - v;
  return [4 * k + uu * width, vv * length];
}

/** The mill as outlines, metres. `wetGround.test.ts` holds them to the site layout. */
export const WET_MILL = {
  halfX: 40,
  halfZ: 50,
  eave: 22,
  /** Dutch gables over the end bays: height above the eave, half width, bay centres. */
  gable: { rise: 4.9, half: 9.2, dockX: 30, sideZ: 20 },
  /** The dock opening: half its width in the shipping end and the receiving end. */
  portal: { half: 15, backHalf: 9, height: 14 },
  /**
   * What stands in the openings with B14 on (`dockEndWall.ts`): folding doors, and
   * a band of windows over them with brick between. x, half width of each brick.
   */
  dockWall: {
    doorsTop: 7.04,
    sill: 9.6,
    crown: 13.12,
    bricks: [
      [1.95, 0.45],
      [6.25, 0.75],
      [10.55, 0.35],
    ],
    backBricks: [
      [0, 0.45],
      [4.425, 0.975],
    ],
  },
  /** Foot of the glass: over the base course, or over B15's solid back and west walls. */
  glassFoot: { base: 0.9, walled: 4.24 },
  tower: { z: 46.22, half: 4.6, eave: 31, top: 38 },
  dial: { y: 27.42, z: 51.2, radius: 2.8 },
  silos: { x: 65, z: [59, 46, 33, 20, 7], radius: 6, height: 32 },
  /** The hall's ceiling lamps, seen through the glass (`FIXTURE_GRID_X`, `FIXTURE_GRID_Z`). */
  tubes: { y: 18.09, pitchX: 14, reachX: 31, halfLength: 2.78, rows: [-16, 22, 30] },
} as const;

/**
 * What the frontage gives a mirror, as linear light. `day` shares are of the sky's
 * own brightness, `night` is added at full lamps. Read off the running game at
 * noon in rain and at 22:00: the glazing stands at about four fifths of the sky by
 * day and near black after dark, and only the lamps in it are bright.
 */
export const WET_HALL = {
  glassDay: 0.72,
  brickDay: 1.7,
  bayNight: 0.045,
  dockNight: 0.1,
  pierNight: [0.21, 0.105, 0.042],
  tube: 1.7,
} as const;

/**
 * The lamps a yard pool can show: each yard's four masts, then the two dock
 * floods at each end. x, y, z of the lens and its half width, world metres. The
 * shader holds one quarter of them and mirrors it (`WET_LAMP_QUARTER`).
 */
export const WET_LAMPS: ReadonlyArray<readonly [number, number, number, number]> = [
  ...[1, -1].flatMap((end) =>
    [85, 105].flatMap((z) => [-30, 30].map((x) => [x, 13.97, end * z, 0.6] as const))
  ),
  ...[1, -1].flatMap((end) => [-6.2, 6.2].map((x) => [x, 5.44, end * 48.45, 0.25] as const)),
];

/** The lamps at x and z above 0. The other end's stand behind the hall, so nobody sees them. */
export const WET_LAMP_QUARTER = WET_LAMPS.filter(([x, , z]) => x > 0 && z > 0);

const n = (value: number, digits = 3): string => value.toFixed(digits);

/** ART endView: the front yard's two western masts no longer mirror the eastern ones. */
const WEST_MASTS_MOVED = artOn('endView')
  ? `    if ( p.z >= 0.0 && ( i == 1 || i == 3 ) ) to = ( i == 1 ? ${WEST_MASTS.map(
      ([x, z]) => `vec3( ${n(x, 2)}, 13.97, ${n(z + 50, 2)} )`
    ).join(' : ')} ) - p;\n`
  : '';
const smooth = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/* ---- The TypeScript mirror of the field, for tests and for measuring. ---- */

const fract = (x: number): number => x - Math.floor(x);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

function wetHash(x: number, y: number): number {
  let a = fract(x * 0.1031);
  let b = fract(y * 0.103);
  let c = fract(x * 0.0973);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}

function wetNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const low = wetHash(ix, iy) * (1 - ux) + wetHash(ix + 1, iy) * ux;
  const high = wetHash(ix, iy + 1) * (1 - ux) + wetHash(ix + 1, iy + 1) * ux;
  return low * (1 - uy) + high * uy;
}

export interface WetPoolSample {
  /** Standing water, 0 to 1. */
  pool: number;
  /** The damp margin round it, 0 to 1. */
  margin: number;
}

/** `millosWetPools`, line for line. */
export function wetPools(
  x: number,
  z: number,
  footprint: number,
  wetness: number,
  hold: number,
  slab: number
): WetPoolSample {
  const P = WET_POOLS;
  const fill = smooth(P.from, P.full, wetness);
  if (fill <= 0 || hold <= 0) return { pool: 0, margin: 0 };
  const small = (1 - slab) * smooth(P.unevenFrom, P.unevenFull, hold);
  let field =
    wetNoise(x * 0.13 + 4.2, z * 0.13 + 9.7) * (0.6 - 0.35 * small) +
    wetNoise(x * 0.37 + 13.1, z * 0.37 + 2.8) * (0.31 - 0.06 * small);
  if (FAIR && small > 0) {
    // Bent and broken up: with one round octave alone a puddle was a disc.
    const bx = x + small * 1.1 * (wetNoise(x * 1.7 + 31, z * 1.7 + 3) - 0.5);
    const bz = z + small * 1.1 * (wetNoise(x * 1.7 + 8, z * 1.7 + 47) - 0.5);
    field +=
      wetNoise(bx * 1.13 + 7.4, bz * 1.13 + 19.3) * (0.09 + 0.25 * small) +
      wetNoise(bx * 3.7 + 1.9, bz * 3.7 + 5.3) * 0.16 * small;
  } else field += wetNoise(x * 1.13 + 7.4, z * 1.13 + 19.3) * (0.09 + 0.41 * small);
  if (slab > 0) {
    const cx = Math.floor(x / P.jointPitch);
    const cz = Math.floor(z / P.jointPitch);
    const lx = x / P.jointPitch - cx;
    const lz = z / P.jointPitch - cz;
    let lie =
      ((lx - 0.5) * (wetHash(cx + 13, cz + 71) - 0.5) +
        (lz - 0.5) * (wetHash(cx + 47, cz + 29) - 0.5)) *
        2 *
        P.tilt +
      (wetHash(cx + 5, cz + 97) - 0.5) * P.settle;
    const toJoint = Math.min(lx, 1 - lx, lz, 1 - lz) * P.jointPitch;
    lie -= P.joint * (1 - smooth(0.015, 0.06, toJoint)) * (1 - smooth(0.012, 0.05, footprint));
    field += lie * slab;
  }
  let level = (P.level + P.uneven * small) * fill - (1 - hold) * 0.35;
  if (SHINING && isRoad(hold, slab, small)) {
    field -= WET_RUTS.deep * wetRut(x, z);
    level += WET_RUTS.level * fill;
  }
  const dips = SHINING ? small : 0;
  const soft = P.edge + footprint * P.slope * (1 + P.dips.soft * dips);
  const far = mix(P.far, P.dips.far, dips);
  return {
    pool:
      (1 - smooth(level - soft, level + soft, field)) *
      (1 - far * smooth(mix(0.08, P.dips.from, dips), mix(0.5, P.dips.gone, dips), footprint)),
    margin: 1 - smooth(level, level + P.margin + soft, field),
  };
}

/** `millosWetFlags`, line for line: water on a flag that carries its own lie (`flagLie`). */
export function wetFlags(
  x: number,
  z: number,
  lieU: number,
  lieV: number,
  footprint: number,
  wetness: number
): WetPoolSample {
  const F = WET_FLAGS;
  const fill = smooth(WET_POOLS.from, WET_POOLS.full, wetness);
  if (fill <= 0) return { pool: 0, margin: 0 };
  const k = Math.floor(lieU / 4);
  const low = (k - 1) / 14;
  const lean = fract(k * 0.618);
  const from = (lieU - 4 * k) * (0.25 + 0.75 * lean) + lieV * (1 - 0.75 * lean);
  const ragged =
    (0.65 * wetNoise(x * 3.1 + 4.4, z * 3.1 + 8.1) + 0.35 * wetNoise(x * 9.3, z * 9.3) - 0.5) *
    F.ragged *
    2;
  const sunk = (wetNoise(x * 0.31 + 2.2, z * 0.31 + 6.6) - 0.56) * F.sunk;
  const edge = ((low - F.from) / (1 - F.from)) * F.reach * fill + sunk * fill;
  const soft = 0.012 + footprint;
  return {
    pool:
      (1 - smooth(edge - soft, edge + soft, from + ragged)) *
      (1 - WET_POOLS.far * smooth(0.08, 0.5, footprint)),
    margin: 1 - smooth(edge, edge + 0.22 + soft, from + ragged),
  };
}

/** Light kept by soaked mineral ground of this dry luminance: `millosWetSoak`. */
export function wetSoakKeep(luma: number, wetness: number): number {
  const S = WET_SOAK;
  const full = S.dark + (S.pale - S.dark) * smooth(S.darkLuma, S.paleLuma, luma);
  return 1 - (1 - full) * smooth(0.05, 0.8, wetness);
}

/* ---- The shader text. ---- */

const S = WET_SOAK;
const P = WET_POOLS;
const M = WET_MILL;
const H = WET_HALL;

/** Distance outside the nearest brick of a window band, by `aside` metres off its middle. */
const outsideBricks = (bricks: ReadonlyArray<readonly [number, number]>): string =>
  bricks
    .map(([x, half]) => `abs( aside - ${n(x)} ) - ${n(half)}`)
    .reduce((nearest, brick) => `min( ${nearest}, ${brick} )`);

// ART finSky: `ROUND_POOLS` goes when finSky is on for good.
const ROUND_POOLS = `
    + millosWetNoise( xz * 1.13 + vec2( 7.4, 19.3 ) ) * ( 0.09 + 0.41 * small );`;
const BENT_POOLS = /* glsl */ `
  if ( small > 0.0 ) {
    vec2 bent = xz + small * 1.1 * ( vec2( millosWetNoise( xz * 1.7 + vec2( 31.0, 3.0 ) ), millosWetNoise( xz * 1.7 + vec2( 8.0, 47.0 ) ) ) - 0.5 );
    field += millosWetNoise( bent * 1.13 + vec2( 7.4, 19.3 ) ) * ( 0.09 + 0.25 * small )
      + millosWetNoise( bent * 3.7 + vec2( 1.9, 5.3 ) ) * 0.16 * small;
  } else field += millosWetNoise( xz * 1.13 + vec2( 7.4, 19.3 ) ) * 0.09;`;

const F = WET_FLAGS;
/** Water on flags that carry their own lie: along the low joints, in the worn and sunk places. */
const WET_FLAGS_GLSL = /* glsl */ `
// One flag drinks more than the next, and round standing water every one is full.
float millosWetFlagKeep( float lie, float margin, float wetness ) {
  float low = ( floor( lie * 0.25 ) - 1.0 ) / 14.0;
  return 1.0 - smoothstep( 0.1, 0.8, wetness ) * ( 1.0 - mix( ${n(F.keep[1])}, ${n(F.keep[0])}, max( low, margin ) ) );
}
vec2 millosWetFlags( vec2 xz, vec2 lie, float footprint, float wetness ) {
  float fill = smoothstep( ${n(P.from)}, ${n(P.full)}, wetness );
  if ( fill <= 0.0 ) return vec2( 0.0 );
  float k = floor( lie.x * 0.25 );
  float low = ( k - 1.0 ) / 14.0;
  float lean = fract( k * 0.618 );
  float from = ( lie.x - 4.0 * k ) * ( 0.25 + 0.75 * lean ) + lie.y * ( 1.0 - 0.75 * lean );
  from += ( 0.65 * millosWetNoise( xz * 3.1 + vec2( 4.4, 8.1 ) ) + 0.35 * millosWetNoise( xz * 9.3 ) - 0.5 ) * ${n(2 * F.ragged)};
  float edge = ( ( low - ${n(F.from)} ) * ${n(F.reach / (1 - F.from))}
    + ( millosWetNoise( xz * 0.31 + vec2( 2.2, 6.6 ) ) - 0.56 ) * ${n(F.sunk)} ) * fill;
  float soft = 0.012 + footprint;
  return vec2(
    ( 1.0 - smoothstep( edge - soft, edge + soft, from ) ) * ( 1.0 - ${n(P.far)} * smoothstep( 0.08, 0.5, footprint ) ),
    1.0 - smoothstep( edge, edge + 0.22 + soft, from )
  );
}
`;

/** The soak and the standing water: all that ground without a view of the mill needs. */
export const WET_FIELD_GLSL = /* glsl */ `
uniform float uWetLook;
const float WET_FILM_ROUGHNESS = ${n(S.film)};
const float WET_FLAG_ROUGHNESS = ${n(S.flagFilm)};
const float WET_MARGIN_ROUGHNESS = ${n(S.margin)};
const float WET_BED_SHADE = ${n(1 - S.bed)};

float millosWetHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}

float millosWetNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = p - i;
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( millosWetHash( i ), millosWetHash( i + vec2( 1.0, 0.0 ) ), f.x ),
    mix( millosWetHash( i + vec2( 0.0, 1.0 ) ), millosWetHash( i + vec2( 1.0, 1.0 ) ), f.x ),
    f.y
  );
}

// Water darkens a porous surface and deepens its colour. mineral 1 takes the
// full soak by its own lightness; sward 1 is grass, which stays matt.
void millosWetSoak( inout vec3 albedo, float mineral, float sward, float wetness ) {
  float luma = dot( albedo, vec3( 0.2126, 0.7152, 0.0722 ) );
  float keep = mix( ${n(S.dark)}, ${n(S.pale)}, smoothstep( ${n(S.darkLuma)}, ${n(S.paleLuma)}, luma ) );
  keep = mix( keep, ${n(S.grass)}, sward );
  float soaked = smoothstep( 0.05, 0.8, wetness ) * mineral;
  vec3 deep = max( mix( vec3( luma ), albedo, ${n(1 + S.deepen)} ), vec3( 0.0 ) );
  albedo = mix( albedo, deep * keep, soaked );
}

// How far ground is laid in pieces that sink one by one, 0 to 1: flags, setts, gravel.
float millosWetUneven( float hold, float slab ) {
  return ( 1.0 - slab ) * smoothstep( ${n(P.unevenFrom)}, ${n(P.unevenFull)}, hold );
}

${SHINING ? WET_RUTS_GLSL : ''}
// Standing water. x: the pool, 0 to 1 across a waterline. y: the damp margin.
// footprint is the pixel in metres, taken by the caller where control flow is
// uniform; hold is how well this ground keeps water (0 none, 1 a poured yard);
// slab is 1 on ground cut into slabs.
vec2 millosWetPools( vec2 xz, float footprint, float wetness, float hold, float slab ) {
  float fill = smoothstep( ${n(P.from)}, ${n(P.full)}, wetness );
  if ( fill <= 0.0 || hold <= 0.0 ) return vec2( 0.0 );
  // Pieces that sink one by one hold puddles a step across.
  float small = millosWetUneven( hold, slab );
  float field = millosWetNoise( xz * 0.13 + vec2( 4.2, 9.7 ) ) * ( 0.60 - 0.35 * small )
    + millosWetNoise( xz * 0.37 + vec2( 13.1, 2.8 ) ) * ( 0.31 - 0.06 * small )${FAIR ? ';' + BENT_POOLS : ROUND_POOLS}
  if ( slab > 0.0 ) {
    vec2 cell = floor( xz / ${n(P.jointPitch)} );
    vec2 lie2 = xz / ${n(P.jointPitch)} - cell;
    vec2 tip = vec2( millosWetHash( cell + vec2( 13.0, 71.0 ) ), millosWetHash( cell + vec2( 47.0, 29.0 ) ) ) - 0.5;
    float lie = dot( lie2 - 0.5, tip ) * ${n(2 * P.tilt)}
      + ( millosWetHash( cell + vec2( 5.0, 97.0 ) ) - 0.5 ) * ${n(P.settle)};
    vec2 toJoint = min( lie2, 1.0 - lie2 ) * ${n(P.jointPitch)};
    lie -= ${n(P.joint)} * ( 1.0 - smoothstep( 0.015, 0.06, min( toJoint.x, toJoint.y ) ) )
      * ( 1.0 - smoothstep( 0.012, 0.05, footprint ) );
    field += lie * slab;
  }
  float level = ( ${n(P.level)} + ${n(P.uneven)} * small ) * fill - ( 1.0 - hold ) * 0.35;
${
  SHINING
    ? `  if ( slab < 0.5 && small < 0.05 && hold > 0.5 ) {
    field -= ${n(WET_RUTS.deep)} * millosWetRut( xz );
    level += ${n(WET_RUTS.level)} * fill;
  }
`
    : ''
}${
  SHINING
    ? `  float soft = ${n(P.edge)} + footprint * ${n(P.slope)} * ( 1.0 + ${n(P.dips.soft)} * small );
  float far = mix( ${n(P.far)}, ${n(P.dips.far)}, small )
    * smoothstep( mix( 0.08, ${n(P.dips.from)}, small ), mix( 0.5, ${n(P.dips.gone)}, small ), footprint );`
    : `  float soft = ${n(P.edge)} + footprint * ${n(P.slope)};
  float far = ${n(P.far)} * smoothstep( 0.08, 0.5, footprint );`
}
  return vec2(
    ( 1.0 - smoothstep( level - soft, level + soft, field ) ) * ( 1.0 - far ),
    1.0 - smoothstep( level, level + ${n(P.margin)} + soft, field )
  );
}
${FAIR ? WET_FLAGS_GLSL : ''}`;

// ART finSky: `LAMPS_ONLY` goes when finSky is on for good.
const LAMPS_ONLY = '  float lamps = clamp( uWetLook - 1.0, 0.0, 1.0 );';
const RAIN_AND_LAMPS = /* glsl */ `  float falls = floor( uWetLook * 0.25 );
  float lamps = clamp( uWetLook - 4.0 * falls - 1.0, 0.0, 1.0 );
  // Drops break a pool up: what stands in it goes soft while it rains, more the farther off it is.
  falls /= 15.0;`;

/**
 * While it rains the sheet is whole, thick in the hollows of the stone, and shines there. From
 * farther off the hollows run together: seen from above they lay on the yard like camouflage.
 */
const RAIN_SHEET = /* glsl */ `  float hollow = 0.6 * millosWetNoise( p.xz * 1.3 + 23.0 )
    + 0.4 * mix( millosWetNoise( p.xz * 5.1 + 41.0 ), 0.5, smoothstep( 0.05, 0.25, footprint ) );
  float whole = mix( ${SHINING ? '0.62 + 0.80' : '0.30 + 1.70'} * smoothstep( 0.36, 0.70, hollow ), 0.55 + 0.90 * patchy,
    smoothstep( 0.02, 0.07, footprint ) );
  float sheet = mix( 0.3 + 0.7 * patchy, whole, falls );
`;

/** The reflection over it. Needs `WET_FIELD_GLSL` first. */
export const WET_MIRROR_GLSL = /* glsl */ `
const bool WET_DOCK_WALLED = ${artOn('B14')};
const bool WET_HALL_WALLED = ${artOn('B15')};

// Into the hall through the glass at q: dim, with the lamp rows overhead where they
// really hang, so they slide as the eye moves. dock is 1 at the big openings.
vec3 millosWetHall( vec3 q, vec3 ray, vec3 sky, float lamps, float soft, float blur, float dock ) {
  vec3 seen = sky * ${n(H.glassDay)}
    + vec3( 1.0, 0.98, 0.90 ) * ( lamps * mix( ${n(H.bayNight)}, ${n(H.dockNight)}, dock ) );
  // Machines, stacks and guards ten metres in: nothing to name, but upright things
  // with edges, dark against the far glass, and one in six catching a lamp.
  vec3 c = q + ray * 10.0;
  vec2 bay = vec2( ( c.x + c.z ) * 0.42, c.y * 0.36 );
  vec2 stand = floor( bay );
  vec2 inBay = abs( bay - stand - 0.5 );
  float which = millosWetHash( stand + 31.0 );
  float edge = 0.03 + 0.4 * blur;
  float things = ( 1.0 - smoothstep( 0.44 - 0.25 * which - edge, 0.44 - 0.25 * which + edge, inBay.x ) )
    * ( 1.0 - smoothstep( 0.42 - edge, 0.42 + edge, inBay.y ) )
    * ( 1.0 - smoothstep( 6.0, 9.0, c.y ) ) * ( 1.0 - smoothstep( 0.4, 2.0, blur ) );
  seen *= 1.0 - things * ( 0.25 + 0.4 * which );
  seen += vec3( 0.13, 0.125, 0.10 ) * ( lamps * things * step( 0.83, which ) );
  float climb = ( ${n(M.tubes.y)} - q.y ) / ray.y;
  if ( climb > 0.0 && climb < 130.0 ) {
    vec2 r = q.xz + ray.xz * climb;
    float sx = 0.10 + blur + soft * climb;
    float sz = sx / max( ray.y, 0.12 );
    float past = abs( fract( r.x / ${n(M.tubes.pitchX)} + 0.5 ) - 0.5 ) * ${n(M.tubes.pitchX)} - ${n(M.tubes.halfLength)};
    float off = ${M.tubes.rows.map((z) => `abs( r.y - ${n(z)} )`).reduce((a, b) => `min( ${a}, ${b} )`)};
    seen += vec3( 1.0, 0.93, 0.76 ) * ( ${n(H.tube)} * ( 0.35 + 0.65 * lamps )
      * ( 1.0 - smoothstep( -sx, sx, past ) ) * ( 1.0 - smoothstep( 0.0, 0.30 + sz, off ) )
      * step( abs( r.x ), ${n(M.tubes.reachX)} ) / ( 1.0 + 0.45 * sz ) );
  }
  return seen;
}

// The mill in front of the sky, along a rising ray. rgb is what stands there,
// a its cover, reach how far off it is. sky is the sky's own brightness, lamps
// the exterior lamp level, soft the blur in metres per metre travelled.
vec4 millosWetMill( vec3 p, vec3 ray, vec3 sky, float lamps, float soft, out float reach ) {
  reach = 1.0e4;
  vec4 seen = vec4( 0.0 );
  vec3 wall = vec3( 0.30, 0.150, 0.100 );
  vec3 paint = vec3( 0.035, 0.115, 0.095 );
  // Horizontal run of the ray, for things found in plan.
  float run = max( length( ray.xz ), 1.0e-3 );
  vec2 way = ray.xz / run;
  float rise = ray.y / run;

  // The hall: a box entered from outside, so the near face is the last entered.
  vec2 inv = ( 2.0 * step( vec2( 0.0 ), ray.xz ) - 1.0 ) / max( abs( ray.xz ), vec2( 1.0e-3 ) );
  vec2 mid = -p.xz * inv;
  vec2 ext = vec2( ${n(M.halfX)}, ${n(M.halfZ)} ) * abs( inv );
  float enter = max( mid.x - ext.x, mid.y - ext.y );
  float leave = min( mid.x + ext.x, mid.y + ext.y );
  if ( enter > 0.0 && leave > enter ) {
    vec3 q = p + ray * enter;
    float blur = 0.03 + soft * enter;
    // An end wall (faces z) or a side wall (faces x): the bay it is cut into.
    float end = step( mid.x - ext.x, mid.y - ext.y );
    float u = mix( q.z, q.x, end );
    float aside = abs( u );
    float bay = aside - mix( ${n(M.gable.sideZ)}, ${n(M.gable.dockX)}, end );
    float top = ${n(M.eave)} + max( 0.0, ${n(M.gable.rise)} * ( 1.0 - abs( bay ) / ${n(M.gable.half)} ) );
    float cover = ( 1.0 - smoothstep( top - blur, top + blur, q.y ) )
      * smoothstep( 0.0, 5.0 * blur, leave - enter );
    // Piers every 20 m on the sides; on the ends they frame the dock. After dark
    // each is washed from the lamps on it, brightest under the lamp.
    float pier = mix(
      abs( abs( fract( u / 20.0 ) - 0.5 ) * 20.0 ),
      min( abs( aside - 18.2 ) - 1.1, abs( aside - 39.5 ) ),
      end
    );
    vec3 day = sky * ${n(H.brickDay)};
    vec3 face = wall * day + vec3( ${H.pierNight.map((v) => n(v)).join(', ')} )
      * ( lamps * ( 0.35 + 0.65 * fract( q.y / 9.6 ) ) * ( 1.0 - step( 20.0, q.y ) ) );
    bool walled = WET_HALL_WALLED && mix( q.x, q.z, end ) < 0.0;
    float foot = walled ? ${n(M.glassFoot.walled)} : ${n(M.glassFoot.base)};
    float glass = smoothstep( 0.75 - blur, 0.75 + blur, pier )
      * smoothstep( foot - blur, foot + blur, q.y ) * ( 1.0 - smoothstep( 20.0 - blur, 20.0 + blur, q.y ) );
    float portal = q.z > 0.0 ? ${n(M.portal.half)} : ${n(M.portal.backHalf)};
    float dock = end * ( 1.0 - smoothstep( portal - blur, portal + blur, aside ) )
      * ( 1.0 - smoothstep( ${n(M.portal.height)} - blur, ${n(M.portal.height)} + blur, q.y ) );
    vec3 hall = millosWetHall( q, ray, sky, lamps, soft, blur, dock );
    // Glazing bars, and the painted girder across the middle of every bay.
    float bars = smoothstep( 0.03, 0.09 + 0.5 * blur, abs( fract( u / 2.2 ) - 0.5 ) * 2.2 )
      * smoothstep( 0.35, 0.40 + blur, abs( q.y - 8.95 ) );${FAIR ? '\n    // Blurred past telling apart they are a little shade, not fat dark stripes.\n    bars = mix( bars, 0.88, smoothstep( 0.10, 0.60, blur ) );' : ''}
    face = mix( face, mix( paint * day * 0.5, hall, 0.12 + 0.88 * bars ), glass );
    face = mix( face, paint * day, smoothstep( 20.0 - blur, 20.0 + blur, q.y ) * ( 1.0 - smoothstep( 22.0 - blur, 22.0 + blur, q.y ) ) );
    vec3 inDock = hall;
    if ( WET_DOCK_WALLED ) {
      float clear = q.z > 0.0 ? ${outsideBricks(M.dockWall.bricks)}
        : ${outsideBricks(M.dockWall.backBricks)};
      float pane = smoothstep( -blur, blur, clear )
        * smoothstep( ${n(M.dockWall.sill)} - blur, ${n(M.dockWall.sill)} + blur, q.y )
        * ( 1.0 - smoothstep( ${n(M.dockWall.crown)} - blur, ${n(M.dockWall.crown)} + blur, q.y ) );
      inDock = mix( paint, wall,
        smoothstep( ${n(M.dockWall.doorsTop)} - blur, ${n(M.dockWall.doorsTop)} + blur, q.y ) ) * ( day + 0.05 * lamps );
      inDock = mix( inDock, hall, pane );
    } else {
      // The canopy and the leveller under it: one dark shape against the hall.
      inDock *= 1.0 - 0.72 * ( 1.0 - smoothstep( 8.0 - blur, 8.0 + blur, aside ) )
        * ( 1.0 - smoothstep( 5.6 - blur, 5.6 + blur, q.y ) );
    }
    face = mix( face, inDock, dock );
    seen = vec4( face, cover );
    reach = enter;
  }

  // The clock tower, as a flat outline facing the ray, behind or over the gable.
  vec2 toTower = vec2( 0.0, ${n(M.tower.z)} ) - p.xz;
  float along = dot( toTower, way );
  if ( along > 1.0 ) {
    float across = abs( dot( toTower, vec2( -way.y, way.x ) ) );
    float y = p.y + rise * along;
    float blur = 0.08 + soft * along;
    float halfWide = ${n(M.tower.half)} * ( 1.0 + 0.5 * abs( way.x * way.y ) )
      * ( 1.0 - 0.88 * clamp( ( y - ${n(M.tower.eave)} ) / ${n(M.tower.top - M.tower.eave)}, 0.0, 1.0 ) );
    float cover = ( 1.0 - smoothstep( halfWide - blur, halfWide + blur, across ) )
      * ( 1.0 - smoothstep( ${n(M.tower.top)} - blur, ${n(M.tower.top)} + blur, y ) )
      * step( ${n(M.eave)}, y );
    vec3 face = mix( wall, vec3( 0.13, 0.19, 0.18 ), step( ${n(M.tower.eave)}, y ) ) * ( sky * 1.5 + 0.10 * lamps );
    // The dial looks down the shipping yard.
    if ( ray.z < -0.01 && p.z > ${n(M.dial.z)} ) {
      vec3 d = p + ray * ( ( ${n(M.dial.z)} - p.z ) / ray.z );
      float dial = length( d.xy - vec2( 0.0, ${n(M.dial.y)} ) );
      face = mix( face, sky * 1.1 + vec3( 1.0, 0.84, 0.56 ) * lamps,
        1.0 - smoothstep( ${n(M.dial.radius)} - blur, ${n(M.dial.radius)} + blur, dial ) );
    }
    float over = cover * ( 1.0 - seen.a );
    seen = vec4( mix( seen.rgb, face, over / max( seen.a + over, 1.0e-3 ) ), seen.a + over );
    if ( cover > 0.5 ) reach = min( reach, along / run );
  }

  // The silos stand in one row down the east side, so the ray meets the row's line
  // near one of them. Round, so shaded across, and washed from below after dark.
  float line = ( ${n(M.silos.x)} - p.x ) * inv.x;
  if ( line > 0.0 && line < reach ) {
    float which = clamp( floor( ( ${n(M.silos.z[0])} - p.z - ray.z * line ) / ${n(M.silos.z[0] - M.silos.z[1])} + 0.5 ), 0.0, ${n(M.silos.z.length - 1)} );
    vec2 toSilo = vec2( ${n(M.silos.x)}, ${n(M.silos.z[0])} - ${n(M.silos.z[0] - M.silos.z[1])} * which ) - p.xz;
    float far = dot( toSilo, way );
    float side = dot( toSilo, vec2( -way.y, way.x ) ) / ${n(M.silos.radius)};
    float blur = 0.06 + soft * far;
    float y = p.y + rise * ( far - ${n(M.silos.radius)} );
    float cover = step( ${n(M.silos.radius)}, far )
      * ( 1.0 - smoothstep( 1.0 - blur * 0.16, 1.0 + blur * 0.16, abs( side ) ) )
      * ( 1.0 - smoothstep( ${n(M.silos.height)} - blur, ${n(M.silos.height)} + blur, y ) );
    vec3 face = vec3( 0.46, 0.47, 0.46 ) * sky * ( 1.3 - 0.5 * side * side )
      + vec3( 0.16, 0.135, 0.10 ) * ( lamps * clamp( 1.0 - y / 16.0, 0.0, 1.0 ) );
    seen.rgb = mix( seen.rgb, face, cover );
    seen.a = max( seen.a, cover );
    if ( cover > 0.5 ) reach = far / run;
  }
  return seen;
}

${FAIR ? WET_YARD_GLSL : ''}
const vec4 millosWetLamps[ ${WET_LAMP_QUARTER.length} ] = vec4[ ${WET_LAMP_QUARTER.length} ](
${WET_LAMP_QUARTER.map((l) => `  vec4( ${l.map((v) => n(v, 2)).join(', ')} )`).join(',\n')}
);

// Lamps along the ray. Rain never lets a pool lie quite still, so a lamp is
// drawn out below itself: spread.x is the lobe's growth across per metre,
// spread.y its growth up and down.
float millosWetLampLight( vec3 p, vec3 ray, float reach, vec2 spread ) {
  float light = 0.0;
  vec3 side = normalize( vec3( -ray.z, 0.0, ray.x ) + vec3( 1.0e-4, 0.0, 0.0 ) );
  vec3 up = cross( ray, side );
  vec3 to = -p;
  for ( int i = 0; i < ${WET_LAMP_QUARTER.length * 2}; i ++ ) {
    // This end of the yard, one side and then the other.
    vec4 lamp = millosWetLamps[ i / 2 ];
    to = lamp.xyz * vec3( i % 2 == 0 ? 1.0 : -1.0, 1.0, p.z < 0.0 ? -1.0 : 1.0 ) - p;
${WEST_MASTS_MOVED}    float along = dot( to, ray );
    vec2 size = vec2( lamp.w ) + spread * max( along, 0.0 );
    vec2 off = vec2( dot( to, side ), dot( to, up ) ) / size;
    // The same light over a wider lobe: dimmer as it spreads.
    light += exp( -min( dot( off, off ), 30.0 ) ) * ( lamp.w * lamp.w * 4.0 + 0.2 ) / ( size.x * ( size.x + 0.35 ) )
      * step( 0.5, along ) * step( along, reach + 4.0 ) * ( 1.0 - smoothstep( 55.0, 90.0, along ) );
  }
  return light;
}

// Lay the reflection. sky is the sky's radiance along the mirror ray, with
// three's own reflection of it already in indirectSpecular.
void millosWetMirror(
  vec3 p,
  vec3 groundNormal,
  vec3 viewWorld,
  float pool,
  float film,
  float footprint,
  vec3 sky,
  inout vec3 indirectSpecular
) {
  if ( pool <= 0.0 && film <= 0.0 ) return;
${FAIR ? RAIN_AND_LAMPS : LAMPS_ONLY}
  float facing = clamp( dot( groundNormal, viewWorld ), 0.0, 1.0 );
  // Water: a few percent straight down, all of it at the horizon.
  float grazing = 1.0 - facing;
  float grazing2 = grazing * grazing;
  float fresnel = 0.04 + 0.96 * grazing2 * grazing2;
  // Water or film, never both: one trace a pixel. A breath of wind wavers a pool
  // by a few milliradians; the film lies over the stone's own grain, which breaks
  // a lamp's streak into glints.
  bool water = pool > 0.5;
  float close = 1.0 - smoothstep( 0.03, 0.30, footprint );
  // The breeze comes in patches, so one pool lies glassy while the next is ruffled.
  vec2 at = p.xz * ( water ? 1.9 : 25.0 );
  float patchy = smoothstep( 0.25, 0.85, millosWetNoise( p.xz * 0.31 + 5.0 ) );
  float breeze = water ? 0.030 * patchy${FAIR ? ' + 0.012 * falls' : ''} : ${SHINING ? 'mix( 0.06, 0.20, lamps )' : '0.20'};
  vec2 waver = ( vec2( millosWetNoise( at ), millosWetNoise( at.yx * 1.13 + 17.0 ) ) - 0.5 )
    * ( breeze * close );
  vec3 ray = reflect( -viewWorld, normalize( groundNormal + vec3( waver.x, 0.0, waver.y ) ) );
  ray.y = max( ray.y, 0.004 );
  float reach;
  float haze = water ? ${FAIR ? '0.004 + 0.006 * falls' : '0.004'} : mix( ${SHINING ? '0.1' : '0.05'}, 0.16, lamps );
  vec4 mill = millosWetMill( p, ray, sky, lamps, haze, reach );${FAIR ? '\n  if ( water' + (SHINING ? ' || ( falls > 0.0 && fresnel > 0.16 )' : '') + ' ) millosWetYard( p, ray, sky, lamps, haze, mill, reach );' : ''}
  vec3 lamp = vec3( 0.0 );
  if ( lamps > 0.0 ) {
    lamp = vec3( 1.0, 0.72, 0.40 ) * ( 3.4 * lamps * millosWetLampLight( p, ray,
      mill.a > 0.5 ? reach : 1.0e4, water ? vec2( 0.004, 0.030 ) : vec2( 0.016, 0.200 ) ) );
  }
  float damp = film * ( 1.0 - pool );
  // The film is rough: whatever stands there hides that much sky, and what
  // light it has reaches the eye as a long soft smear.
  indirectSpecular *= 1.0 - 0.5 * mill.a * damp;
  indirectSpecular += ( mill.rgb * ( mill.a * lamps ) + lamp ) * ( ( 0.008 + 0.13 * fresnel ) * damp );
${FAIR ? RAIN_SHEET : ''}  // By day it is the sky and the brickwork that shine in it, only at a low angle and
  // more where the sheet lies thicker. Held short of a mirror, or a far path turns white.
  indirectSpecular += mix( sky, mill.rgb, mill.a )
    * ( ${SHINING ? `mix( ${n(S.sheen)}, ${n(S.pour)}, falls ) * min( fresnel, mix( 0.4, 0.62, falls ) )` : `${n(S.sheen)} * min( fresnel, 0.4 )`} * ${FAIR ? 'sheet' : '( 0.3 + 0.7 * patchy )'} * damp * ( 1.0 - lamps ) );
  indirectSpecular = mix( indirectSpecular, ( mix( sky, mill.rgb, mill.a ) + lamp ) * fresnel, pool );
}
`;

/**
 * After `millosWetMirror`, in a lit fragment. The rain's cloud lets the sun through as a soft
 * light from nowhere, but it stayed a point to the wet film, and laid a path of glitter down
 * the village street at noon under a closed sky. Lamps keep theirs.
 */
export const WET_CLOSED_SKY_GLSL = SHINING
  ? `reflectedLight.directSpecular *= 1.0 - min( floor( uWetLook * 0.25 ) / 7.0, 1.0 )
        * ( 1.0 - clamp( uWetLook - 4.0 * floor( uWetLook * 0.25 ) - 1.0, 0.0, 1.0 ) );`
  : '';

/** Both, for ground in sight of the mill. */
export const WET_LOOK_GLSL = `${WET_FIELD_GLSL}${WET_MIRROR_GLSL}`;
