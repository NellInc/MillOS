/**
 * The valley's one gust field (art entry E6).
 *
 * A gust is a stretch of faster air that travels downwind. Everything that
 * bends reads this one field at its own place, so a front runs over the wheat,
 * then the grass, and then the wood behind them answers. The pattern is frozen
 * and carried along: `uGustTravel` is how many metres of air have gone by, and
 * a storm's air goes by faster. No clock of its own: `WindDriver` adds to it on
 * the render clock (D-122), so a held frame holds the gusts too.
 *
 * The pattern repeats every `GUST_SPAN` metres downwind, and each wave in it
 * fits that span a whole number of times, so the wrap cannot be seen.
 */
import type * as THREE from 'three';
import { damp } from 'three/src/math/MathUtils.js';

/** Metres after which the pattern repeats, and the travel wraps. */
export const GUST_SPAN = 990;

/** Shared by reference with every material that moves in the wind. */
export const GUST = {
  /** Metres of air gone by. */
  uGustTravel: { value: 0 },
  /**
   * How hard it blows: metres of lean at the top of a reference plant, taking
   * the place of `WIND_UNIFORMS.uWindStrength` in a material's own program.
   * That one stays as it is, because the engine's steam is scaled by it.
   */
  uWindStrength: { value: 0.18 },
};

/** Metres a second at which gusts cross the valley; the weather's wind is 0.2 clear, 0.92 storm. */
export const gustSpeed = (wind: number) => 4.4 + 6.8 * wind;
/** What `uWindStrength` settles at: 0.22 in clear weather, 0.74 in a storm. */
export const gustForce = (wind: number) => 0.08 + 0.72 * wind;

let settled = false;
export function stepGust(wind: number, delta: number) {
  const dt = Math.min(delta, 0.1);
  GUST.uGustTravel.value = (GUST.uGustTravel.value + gustSpeed(wind) * dt) % GUST_SPAN;
  const force = gustForce(wind);
  // The first frame opens in the day's own weather; a change of weather builds.
  GUST.uWindStrength.value = settled ? damp(GUST.uWindStrength.value, force, 0.5, dt) : force;
  settled = true;
}

/** Whole waves in the span, their share, and how far their crests bend with the metres across. */
const LONG = [
  { waves: 17, share: 0.56, bend: 1 / 47, from: 0.4 },
  { waves: 29, share: 0.44, bend: -1 / 29, from: 2.3 },
] as const;
/** The fronts within a gust, 19 and 11 metres apart: a small plot shows two or three at once. */
const SHORT = [
  { waves: 53, share: 0.36, bend: -1 / 31, from: 2.9 },
  { waves: 89, share: 0.22, bend: 1 / 13, from: 4.4 },
] as const;
/** The long waves' part in what a stalk feels; the short ones have the rest. */
const LONG_PART = 0.42;
/** The lulls between: a long swell of the whole wind. */
const LULL = { waves: 5, share: 0.3, from: 1.1 } as const;
/** How far a crest leans forward: air arrives at once and dies away slowly. */
const STEEP = 0.62;
/** Where in the sum of waves a lull ends and a full gust begins, for a stalk and for a crown. */
const RISE = [-0.3, 0.68] as const;
const CROWN_RISE = [-0.6, 0.8] as const;

const turns = (waves: number) => (2 * Math.PI * waves) / GUST_SPAN;
const f = (n: number) => n.toFixed(6);

type Waves = readonly { waves: number; share: number; bend: number; from: number }[];
const waves = (list: Waves) =>
  list
    .map(
      ({ waves, share, bend, from }) =>
        `${f(share)} * millosFront( along * ${f(turns(waves))} + across * ${f(bend)} + ${f(from)} )`
    )
    .join(' + ');

/**
 * Needs `uWindDir`. Both give 0 in a lull and 1 in a full gust, at a place on
 * the ground (world x, z). `millosGustAt` is what a stalk feels. A crown is
 * many metres wide, so the short fronts are over it before it can move:
 * `millosBlowAt` is the same air without them.
 */
export const GUST_GLSL = /* glsl */ `
uniform float uGustTravel;
float millosFront( float x ) { return sin( x - ${f(STEEP)} * sin( x ) ); }
vec2 millosAir( vec2 at ) {
  float across = dot( at, vec2( - uWindDir.y, uWindDir.x ) );
  return vec2( dot( at, uWindDir ) - uGustTravel + 3.4 * sin( across / 23.0 ) + 1.3 * sin( across / 9.0 + 1.7 ), across );
}
float millosLull( float along ) {
  return 1.0 - ${f(LULL.share)} * ( 0.5 - 0.5 * sin( along * ${f(turns(LULL.waves))} + ${f(LULL.from)} ) );
}
float millosLong( float along, float across ) {
  return ${waves(LONG)};
}
float millosBlowAt( vec2 at ) {
  vec2 air = millosAir( at );
  return millosLull( air.x ) * smoothstep( ${f(CROWN_RISE[0])}, ${f(CROWN_RISE[1])}, millosLong( air.x, air.y ) );
}
float millosGustAt( vec2 at ) {
  vec2 air = millosAir( at );
  float along = air.x, across = air.y;
  float sum = ${f(LONG_PART)} * millosLong( along, across )
    + ${waves(SHORT)};
  return millosLull( along ) * smoothstep( ${f(RISE[0])}, ${f(RISE[1])}, sum );
}
`;

/** What a stalk feels, for code: a flag's rope, a test. `dir` is the wind's way, unit length. */
export function gustAt(x: number, z: number, travel: number, dir: { x: number; y: number }) {
  const across = -x * dir.y + z * dir.x;
  const along =
    x * dir.x + z * dir.y - travel + 3.4 * Math.sin(across / 23) + 1.3 * Math.sin(across / 9 + 1.7);
  const sumOf = (list: Waves) =>
    list.reduce((sum, { waves, share, bend, from }) => {
      const at = along * turns(waves) + across * bend + from;
      return sum + share * Math.sin(at - STEEP * Math.sin(at));
    }, 0);
  const sum = LONG_PART * sumOf(LONG) + sumOf(SHORT);
  const lull = 1 - LULL.share * (0.5 - 0.5 * Math.sin(along * turns(LULL.waves) + LULL.from));
  const t = Math.min(1, Math.max(0, (sum - RISE[0]) / (RISE[1] - RISE[0])));
  return lull * t * t * (3 - 2 * t);
}

/** The most a stalk leans, as a share of its height: however hard it blows, it is not laid flat. */
const MOST = 0.5;

/**
 * Bends one plant, for `applyWindShader`. It keeps the names the older sway had
 * (`millosGust`, `millosStiff`, `millosOffset` and the matrix columns), because
 * the wheat's own code reads them. `crown` is a tree's head: it answers later
 * and leans less, and its leaves shake more.
 *
 * Time only ever enters as a multiple of 0.1 a second, for the clock's wrap.
 */
export const gustBendGlsl = (height: string, scale: string, crown: boolean) => /* glsl */ `
  float millosPush = ${crown ? 'millosBlowAt( millosWindWorld.xz + uWindDir * 4.0 )' : 'millosGustAt( millosWindWorld.xz )'};
  // Within a gust, small waves a few metres long run on downwind through the tops.
  float millosPhase = dot( millosWindWorld.xz, uWindDir ) * 0.62 + sin( dot( millosWindWorld.xz, vec2( 0.31, -0.47 ) ) );
  float millosFlutter = 0.6 * sin( uWindTime * 3.4 - millosPhase ) + 0.4 * sin( uWindTime * 6.7 - millosPhase * 2.3 );
  float millosGust = ${crown ? '0.55 * millosPush + ( 0.10 + 0.20 * millosPush )' : '1.35 * millosPush + ( 0.10 + 0.24 * millosPush )'} * millosFlutter;
  float millosBent = millosGust * uWindStrength * ${scale} / ${height};
  millosGust /= sqrt( 1.0 + millosBent * millosBent / ${f(MOST * MOST)} );

  float millosStiff = clamp( position.y / ${height}, 0.0, 1.0 );
  millosStiff *= millosStiff;
  float millosLean = millosGust * uWindStrength * ${scale} * millosStiff;
  // What bends over also comes down.
  vec3 millosOffset = vec3( uWindDir.x * millosLean, ${
    crown ? '0.0' : `- 0.5 * millosLean * millosLean / max( position.y, 0.05 )`
  }, uWindDir.y * millosLean );
`;

export type GustProgram = Pick<
  THREE.WebGLProgramParametersWithUniforms,
  'uniforms' | 'vertexShader' | 'fragmentShader'
>;
/** Give a program the field's own numbers; the force takes the place of the older one. */
export function bindGust({ uniforms }: Pick<GustProgram, 'uniforms'>) {
  Object.assign(uniforms, GUST);
}
