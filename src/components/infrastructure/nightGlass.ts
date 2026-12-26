/**
 * THE HALL'S WINDOWS AFTER DARK (endNight).
 *
 * Seen from a lit room at night a window is a mirror as well as a view. The hall's panes used to
 * let the whole night in and gave nothing back, so the lit hall read as an open shed before a
 * painted sky. Here a pane seen from inside follows the ray it mirrors back into the hall and lays
 * the lit fittings, row behind row, and the warm light of the lining over what stands outside.
 *
 * The view stays: the arches, the valley and the yard are what these windows are for. The sky and
 * its stars are held back by half, what lies low (the yard, the street, its lamps) by a fifth.
 *
 * What a first build taught (26 December, judged blind and lost): a dark mirror takes the arches
 * away; boxes for machines hang in the glass like boxes; piers come out as red strips; a ceiling
 * that ends where the wall begins ends in a ruled edge. So only the light is mirrored, and all of
 * it fades out. The mirror also takes the pane's true plane, not its bow: over fifty metres the
 * bow bent every straight line.
 *
 * No pass, no draw and no picture: it is worked out in the glass's own shader, only for faces that
 * look into the hall, and only as far as `HALL_AFTER_DARK` has got (0 by day, exactly the old pane).
 */
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';
import { FIXTURE_GRID_X, FIXTURE_GRID_Z } from '../environment/InteriorLightRig';

const { maxX, maxZ } = SITE_LAYOUT.factory.bounds;
export const NIGHT_GLASS = {
  /** What a pane lets through: of what lies low outside, and of the sky. */
  low: 0.82,
  sky: 0.46,
  /** The rise of the eye's ray over which the one becomes the other. */
  skyFrom: [0, 0.2],
  /** The share it mirrors square on, how it climbs to a slant, and where it stops. */
  faceOn: 0.13,
  power: 3,
  most: 0.42,
  /** How far a light of glass sits out of true, in radians: enough to break a lamp at a bar. */
  tilt: 0.004,
} as const;

/** What the mirror shows, linear, about as bright as the hall itself is drawn at ten at night. */
export const NIGHT_ROOM = {
  ceiling: 21.4,
  /** The lining's light far from a row of fittings, and what a row adds. */
  lining: [0.13, 0.088, 0.048],
  pool: [0.46, 0.3, 0.155],
  floor: [0.1, 0.075, 0.05],
  /** Metres either side of the wall line over which the lining's light goes out. */
  fade: [-14, 12],
  /** The rows of fittings: height, half the length and half the width of a lit face. */
  lampY: 17.35,
  lampHalf: [1.5, 0.22],
  lamp: [5.4, 4.3, 2.9],
} as const;

const f = (n: number) => {
  const text = String(Number(n.toFixed(5)));
  return /[.e]/.test(text) ? text : `${text}.0`;
};
const v = (at: readonly number[]) => `vec${at.length}( ${at.map(f).join(', ')} )`;
const R = NIGHT_ROOM;
const G = NIGHT_GLASS;
const rows = [...FIXTURE_GRID_Z];
const lampPitch = FIXTURE_GRID_X[1] - FIXTURE_GRID_X[0];
const lampEnd = FIXTURE_GRID_X[FIXTURE_GRID_X.length - 1];

const PARS = /* glsl */ `
uniform float uHallAfterDark;
float nightRow( const in vec2 p, const in float z ) {
  vec2 d = vec2( max( abs( p.x ) - ${f(lampEnd)}, 0.0 ), p.y - z );
  return exp( - dot( d, d ) * 0.022 );
}
float nightLamp( const in vec2 under, const in float z, const in float blur ) {
  float column = clamp( floor( under.x / ${f(lampPitch)} + 0.5 ) * ${f(lampPitch)}, ${f(-lampEnd)}, ${f(lampEnd)} );
  vec2 off = abs( under - vec2( column, z ) );
  vec2 size = ${v(R.lampHalf)};
  vec2 lit = 1.0 - smoothstep( size - blur, size + blur, off );
  vec2 wide = off / vec2( 2.6, 1.5 );
  return lit.x * lit.y * min( 1.0, size.y / blur + 0.3 ) + 0.05 * exp( - dot( wide, wide ) );
}
vec3 nightRoom( const in vec3 p, const in vec3 way ) {
  if ( way.y < 0.0 ) return ${v(R.floor)} * smoothstep( 0.0, 0.35, - way.y );
  float up = max( way.y, 1e-4 );
  float far = ( ${f(R.ceiling)} - p.y ) / up;
  vec2 roof = p.xz + way.xz * far;
  vec2 past = abs( roof ) - ${v([maxX, maxZ])};
  float here = ( 1.0 - smoothstep( ${f(R.fade[0])}, ${f(R.fade[1])}, max( past.x, past.y ) ) ) * exp( - far * 0.012 );
  vec3 seen = ( ${v(R.lining)} + ${v(R.pool)} * ( ${rows.map((z) => `nightRow( roof, ${f(z)} )`).join(' + ')} ) ) * here;
  float at = ( ${f(R.lampY)} - p.y ) / up;
  if ( at > 0.0 && at < 130.0 ) {
    vec2 under = p.xz + way.xz * at;
    float blur = 0.05 + 0.004 * at;
    seen += ${v(R.lamp)} * ( ${rows.map((z) => `nightLamp( under, ${f(z)}, blur )`).join(' + ')} );
  }
  return seen;
}
`;

/** After the glass has made up its mind: `gl_FragColor` is the pane as it was. */
const BODY = /* glsl */ `
if ( uHallAfterDark > 0.001 && halOut < 0.5 ) {
  vec3 nightN = normalize( halNw + ${f(G.tilt)} * ( halAcross * ( halSeed - 0.5 ) + vec3( 0.0, halSeed2 - 0.5, 0.0 ) ) );
  float nightF = min( ${f(G.faceOn)} + ${f(1 - G.faceOn)} * pow( 1.0 - saturate( abs( dot( halEye, nightN ) ) ), ${f(G.power)} ), ${f(G.most)} )
    * ( 0.84 + 0.32 * halSeed3 );
  vec3 nightSeen = nightRoom( halWorld, reflect( - halEye, nightN ) );
  float nightThrough = ( 1.0 - nightF )
    * mix( ${f(G.low)}, ${f(G.sky)}, smoothstep( ${f(G.skyFrom[0])}, ${f(G.skyFrom[1])}, - halEye.y ) );
  float nightCov = mix( gl_FragColor.a, 1.0 - nightThrough, uHallAfterDark );
  gl_FragColor = vec4( mix( gl_FragColor.rgb * gl_FragColor.a, nightF * nightSeen, uHallAfterDark ) / max( nightCov, 1e-4 ), nightCov );
}
`;

/** With the switch off neither is in the shader at all. */
export const NIGHT_GLASS_PARS = artOn('endNight') ? PARS : '';
export const NIGHT_GLASS_BODY = artOn('endNight') ? BODY : '';
