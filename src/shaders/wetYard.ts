/**
 * What stands round the yard, for its puddles (art finSky).
 *
 * `wetGround.ts` traces the hall, the clock tower and the silos behind a pool. The
 * things nearer than those were missing from it: the truck wash, the dock canopy,
 * the pallets on their island, the gate hut and the gate keeper's shack. Here they
 * are as plain boxes and, for the wash's open frame, four planes with holes in them.
 *
 * Only standing water sees them, only in the two yards, so everything else pays for
 * three comparisons. `rainOnThings.test.ts` holds the numbers to the layouts.
 */
import { TRUCK_WASH } from '../constants/truckWashLayout';

type V3 = readonly [number, number, number];
export interface WetYardBox {
  readonly at: V3;
  readonly half: V3;
  /** Its paint, linear light, as a wall under an open sky shows it. */
  readonly tone: V3;
}

/** In both yards, the receiving one half a turn round: the canopy, its posts, the keeper's shack. */
export const WET_YARD_BOTH: readonly WetYardBox[] = [
  { at: [0, 5.85, 58.1], half: [10.25, 0.35, 2.6], tone: [0.055, 0.065, 0.08] },
  { at: [-9, 2.75, 58], half: [0.3, 2.75, 1.8], tone: [0.05, 0.06, 0.075] },
  { at: [9, 2.75, 58], half: [0.3, 2.75, 1.8], tone: [0.05, 0.06, 0.075] },
  { at: [45, 1.4, 60], half: [1.5, 1.4, 1.5], tone: [0.5, 0.53, 0.55] },
];
/** At the shipping end alone: the gate hut with its roof, and the pallets on their island. */
export const WET_YARD_FRONT: readonly WetYardBox[] = [
  { at: [-25, 2, 115], half: [3, 2, 2.5], tone: [0.2, 0.25, 0.3] },
  { at: [-25, 4.3, 115], half: [3.25, 0.25, 2.75], tone: [0.07, 0.08, 0.1] },
  { at: [9.2, 0.9, 84.3], half: [0.6, 0.78, 0.5], tone: [0.36, 0.24, 0.13] },
  { at: [8.8, 0.62, 85.6], half: [0.6, 0.5, 0.5], tone: [0.36, 0.24, 0.13] },
  { at: [12.2, 0.8, 83.9], half: [0.55, 0.68, 0.6], tone: [0.62, 0.56, 0.43] },
  { at: [13.5, 0.8, 85.85], half: [0.6, 0.68, 1.25], tone: [0.62, 0.56, 0.43] },
];
/** The wash's frame: its planes, its splash panels, its boards. */
export const WET_WASH = {
  x: TRUCK_WASH.x,
  z: TRUCK_WASH.z,
  columnX: TRUCK_WASH.columnX,
  columnsZ: TRUCK_WASH.columnsZ,
  beam: [TRUCK_WASH.beamY, TRUCK_WASH.topY],
  panel: [0.4, 1.32],
  boardZ: 4.2,
  board: { half: 2.62, bottom: 4.24, shoulder: 4.96, crown: 5.24 },
  brush: { x: 1.95, z: TRUCK_WASH.sideBrushZ, half: 0.4, top: 3.27 },
} as const;
/** Beyond this from the middle of a yard no pool shows them. */
export const WET_YARD_REACH = { x: 62, from: 50, to: 132 } as const;

const n = (value: number, digits = 3): string => value.toFixed(digits);
const v3 = (v: V3): string => `vec3( ${v.map((x) => n(x)).join(', ')} )`;
const boxes = (list: readonly WetYardBox[]): string =>
  list
    .map(
      ({ at, half, tone }) =>
        `  millosWetStand( p, inv, ${v3(at)}, ${v3(half)}, ${v3(tone)} * light, soft, seen, reach );`
    )
    .join('\n');
const W = WET_WASH;

/** `millosWetYard`: puts them in front of what `millosWetMill` saw. */
export const WET_YARD_GLSL = /* glsl */ `
void millosWetOver( vec3 tone, float cover, float far, inout vec4 seen, inout float reach ) {
  if ( cover <= 0.0 || far > reach ) return;
  float all = cover + seen.a * ( 1.0 - cover );
  seen = vec4( mix( seen.rgb, tone, cover / max( all, 1.0e-3 ) ), all );
  if ( cover > 0.5 ) reach = far;
}
// A box: its edge is as soft as the piece the ray cuts off it is short.
void millosWetStand( vec3 p, vec3 inv, vec3 at, vec3 size, vec3 tone, float soft, inout vec4 seen, inout float reach ) {
  vec3 mid = ( at - p ) * inv;
  vec3 ext = size * abs( inv );
  float near = max( mid.x - ext.x, max( mid.y - ext.y, mid.z - ext.z ) );
  float gone = min( mid.x + ext.x, min( mid.y + ext.y, mid.z + ext.z ) );
  if ( near <= 0.0 || gone <= near ) return;
  // The side turned from the sky's light is a shade darker.
  float side = step( mid.x - ext.x, mid.z - ext.z );
  millosWetOver( tone * ( 0.8 + 0.2 * side ), smoothstep( 0.0, 0.05 + 3.0 * soft * near, gone - near ), near, seen, reach );
}
// Between two heights or two sides, soft at both.
float millosWetBand( float v, float from, float to, float blur ) {
  return smoothstep( from - blur, from + blur, v ) * ( 1.0 - smoothstep( to - blur, to + blur, v ) );
}
void millosWetYard( vec3 p, vec3 ray, vec3 sky, float lamps, float soft, inout vec4 seen, inout float reach ) {
  bool front = p.z > 0.0;
  // The receiving yard is the shipping one, half a turn round.
  if ( ! front ) { p.xz = -p.xz; ray.xz = -ray.xz; }
  if ( abs( p.x ) > ${n(WET_YARD_REACH.x, 1)} || p.z < ${n(WET_YARD_REACH.from, 1)} || p.z > ${n(WET_YARD_REACH.to, 1)} ) return;
  vec3 light = sky * 1.35 + vec3( 0.16, 0.13, 0.09 ) * lamps;
  vec3 safe = mix( vec3( 1.0e-4 ), ray, step( 1.0e-4, abs( ray ) ) );
  vec3 inv = 1.0 / safe;
${boxes(WET_YARD_BOTH)}
  if ( ! front ) return;
${boxes(WET_YARD_FRONT)}
  // The wash: the far side and end first, then the near ones.
  vec3 green = vec3( 0.03, 0.105, 0.075 ) * light;
  vec3 cream = vec3( 0.66, 0.59, 0.43 ) * light;
  for ( int i = 0; i < 4; ++ i ) {
    float way = i < 2 ? 1.0 : -1.0;
    vec3 q;
    float far;
    if ( i % 2 == 0 ) {
      way *= sign( safe.x );
      far = ( ${n(W.x)} + way * ${n(W.columnX)} - p.x ) * inv.x;
      q = p + ray * far - vec3( ${n(W.x)}, 0.0, ${n(W.z)} );
      if ( far <= 0.0 || abs( q.z ) > 4.4 || q.y > 5.0 ) continue;
      float blur = 0.012 + soft * far;
      float post = min( abs( q.z - ${n(W.columnsZ[0])} ), min( abs( q.z - ${n(W.columnsZ[1])} ), abs( q.z - ${n(W.columnsZ[2])} ) ) );
      float ends = 1.0 - smoothstep( 4.08 - blur, 4.08 + blur, abs( q.z ) );
      float bars = max( 1.0 - smoothstep( 0.1 - blur, 0.1 + blur, post ), millosWetBand( q.y, ${n(W.beam[0])}, ${n(W.beam[1])}, blur ) )
        * ( 1.0 - smoothstep( ${n(W.beam[1])} - blur, ${n(W.beam[1])} + blur, q.y ) ) * ends;
      float panel = millosWetBand( q.y, ${n(W.panel[0])}, ${n(W.panel[1])}, blur ) * ends;
      millosWetOver( mix( cream, green, bars / max( bars + panel, 1.0e-3 ) ), max( bars, panel ), far, seen, reach );
    } else {
      way *= sign( safe.z );
      far = ( ${n(W.z)} + way * ${n(W.boardZ)} - p.z ) * inv.z;
      q = p + ray * far - vec3( ${n(W.x)}, 0.0, ${n(W.z)} );
      if ( far <= 0.0 || abs( q.x ) > 3.0 || q.y > 5.6 ) continue;
      float blur = 0.012 + soft * far;
      float bow = q.x / ${n(W.board.half)};
      float top = ${n(W.board.shoulder)} + ${n(W.board.crown - W.board.shoulder)} * max( 1.0 - bow * bow, 0.0 );
      float board = millosWetBand( q.y, ${n(W.board.bottom)}, top, blur )
        * ( 1.0 - smoothstep( ${n(W.board.half)} - blur, ${n(W.board.half)} + blur, abs( q.x ) ) );
      // Its lettering, as a row of dark strokes.
      float word = millosWetBand( q.y, 4.52, 4.80, blur ) * step( abs( q.x ), 1.9 )
        * step( 0.42, millosWetHash( vec2( floor( q.x * 9.0 ), 3.0 ) ) ) * ( 1.0 - smoothstep( 0.03, 0.14, blur ) );
      float post = ( 1.0 - smoothstep( 0.1 - blur, 0.1 + blur, abs( abs( q.x ) - ${n(W.columnX)} ) ) ) * ( 1.0 - step( 4.4, q.y ) );
      vec3 face = mix( cream * ( 1.0 - 0.75 * word ), green, post * ( 1.0 - board ) );
      millosWetOver( face, max( board, post ), far, seen, reach );
      // Its two brushes stand just inside the first pair of posts.
      if ( i == 1 ) {
        millosWetStand( p, inv, vec3( ${n(W.x - W.brush.x)}, 1.75, ${n(W.z + W.brush.z)} ), vec3( ${n(W.brush.half)}, ${n(W.brush.top - 1.75)}, ${n(W.brush.half)} ), green * 0.9, soft, seen, reach );
        millosWetStand( p, inv, vec3( ${n(W.x + W.brush.x)}, 1.75, ${n(W.z + W.brush.z)} ), vec3( ${n(W.brush.half)}, ${n(W.brush.top - 1.75)}, ${n(W.brush.half)} ), green * 0.9, soft, seen, reach );
      }
    }
  }
}
`;
