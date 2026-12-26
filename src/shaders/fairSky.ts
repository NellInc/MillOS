/**
 * Fair-weather cloud and a low sun that shines (art finSky).
 *
 * The dome drew two clouds at once: blots cut from a small repeating noise with
 * a step so narrow that they had scissor edges, and one photographed cumulus in
 * every square of an even grid, half see-through. Both lay evenly over the whole
 * sky. Here the photographed cloud is the cloud, laid out as real ones are:
 *
 *   ROWS. Cloud bases share one level, so a cloud's base stands as high in the
 *   sky as it is near. Five rows of cells climb from the horizon, each cloud
 *   about two and a half times as wide as its base is high, so they grow smaller
 *   and closer towards the horizon. A pixel sees its own row and the one behind,
 *   two staggered clouds in each.
 *   GATHERING. A slow wave round the sky says where cloud gathers: big ones in the
 *   heart of a bank, scraps at its edge, nothing between. It moves against
 *   the rows, so clouds grow and shrink as they go.
 *   LIGHT. The photograph gives the heaped top and the grey base; the sun's side
 *   is lighter, the edge of a cloud in front of the sun burns.
 *
 * Overhead, where a cloud is seen from below, the old field stays with a soft,
 * frayed edge and the same gathering. High streaks lie across the view instead of
 * standing on end. The sun is a small bright disc in the dome itself, behind the
 * cloud that crosses it, with a wide glow round it when it is low.
 *
 * Every wave and every column count is a whole number round the sky, so nothing
 * shows at north where the longitude jumps, nor when the drift wraps.
 * No draw of its own: the sun's three meshes go. Texture reads a pixel: about as before.
 */
import { CUMULUS_ATLAS_GLSL, SKY_CLOUD_GLSL, cloudCoverThreshold } from './skyClouds';

export const FAIR_SKY_KEY = '|fair-v1';

/** Drift is this many times the old sky's: an hour moves a far cloud by some 20 degrees. */
export const FAIR_DRIFT = 4;

/** Rows of cloud, from the horizon up: height of the base (sine), clouds round the sky, turns a drift. */
export const FAIR_ROWS: ReadonlyArray<{ base: number; count: number; turns: number }> = [
  { base: 0.034, count: 66, turns: 1 },
  { base: 0.06, count: 40, turns: 1 },
  { base: 0.106, count: 23, turns: 1 },
  { base: 0.186, count: 13, turns: 2 },
  { base: 0.33, count: 8, turns: 2 },
];

/** The sun: half as wide as the old ball, as a chord on the unit sphere, and the glow round it. */
export const FAIR_SUN = { radius: 0.0052, noon: 5, low: 7 } as const;

const f = (value: number, digits = 4): string => value.toFixed(digits);
const row = (pick: (r: (typeof FAIR_ROWS)[number]) => number): string =>
  `float[ ${FAIR_ROWS.length} ]( ${FAIR_ROWS.map((r) => f(pick(r))).join(', ')} )`;

/** Shared by the rows and the field overhead. Replaces `SKY_CLOUD_GLSL`. */
const FAIR_OVERHEAD_GLSL = /* glsl */ `
uniform sampler2D uCloudNoise;
uniform vec2 uCloudDrift;
uniform vec2 uCirrusDrift;
uniform vec3 uCloudLit;
uniform vec3 uCloudShadow;
uniform float uAtmClouds;

// How much cloud gathers at a longitude (in turns, riding with the clouds): 0 to 1.
float fairGather( float turn, float low ) {
  vec3 wave = sin( 6.28318530718 * vec3(
    turn * 2.0 + uCirrusDrift.x + 0.07,
    turn * 3.0 - uCirrusDrift.x + low * 0.55 + 0.33,
    turn * 5.0 + uCirrusDrift.y - low * 0.9 + 0.71
  ) );
  return 0.5 + dot( wave, vec3( 0.25, 0.16, 0.09 ) );
}

// Cloud seen from below: a soft grey underside, bright where it is thin.
vec4 millosSkyClouds( vec3 dir, float cloudAmount, vec3 sunDir, vec3 sunTint ) {
  float high = smoothstep( 0.54, 0.80, dir.y );
  if ( high <= 0.0 ) return vec4( 0.0 );
  vec2 p = dir.xz / ( dir.y + 0.12 ) * 0.65;
  vec2 uv = p * 0.8 + uCloudDrift;
  float cover = mix( ${f(cloudCoverThreshold(0), 2)}, ${f(cloudCoverThreshold(1), 2)}, clamp( cloudAmount, 0.0, 1.0 ) );
  float wide = textureLod( uCloudNoise, p * 0.23 + uCirrusDrift + vec2( 0.31, 0.62 ), 1.0 ).r;
  float field = textureLod( uCloudNoise, uv, 0.0 ).r;
  float fray = textureLod( uCloudNoise, uv * 3.0 + 0.17, 0.0 ).r - 0.5;
  float over = field + ( wide - 0.5 ) * 0.5 + fray * 0.16 - cover;
  float mask = smoothstep( 0.0, 0.22, over );
  float slope = textureLod( uCloudNoise, uv + sunDir.xz * 0.02, 1.0 ).r - field;
  float thick = smoothstep( 0.12, 0.42, over );
  float mu = max( dot( dir, sunDir ), 0.0 );
  vec3 lit = mix( uCloudShadow, uCloudLit,
    clamp( 0.98 - 0.62 * thick - slope * 0.9 + 0.2 * mu * mu, 0.12, 1.0 ) );
  lit += sunTint * ( 1.0 - thick ) * pow( mu, 7.0 ) * 0.5;
  return vec4( lit, mask * high * 0.94 );
}
`;

/** The rows. Replaces `CUMULUS_ATLAS_GLSL`, under the same name. */
const FAIR_BANKS_GLSL = /* glsl */ `
uniform sampler2D uCloudAtlas;
uniform float uCloudAtlasReady;
const float FAIR_BASE[ ${FAIR_ROWS.length} ] = ${row((r) => r.base)};
const float FAIR_COUNT[ ${FAIR_ROWS.length} ] = ${row((r) => r.count)};
const float FAIR_TURNS[ ${FAIR_ROWS.length} ] = ${row((r) => r.turns)};

float fairHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}

vec4 millosCumulusBanks( vec3 dir, float amount, vec3 sunDir, vec3 sunTint ) {
  // Slopes on screen are taken before any branch, and by hand across the jump in longitude.
  vec3 ddx = dFdx( dir );
  vec3 ddy = dFdy( dir );
  float flat2 = max( dot( dir.xz, dir.xz ), 0.00001 );
  vec2 turnD = vec2( dir.x * ddx.z - dir.z * ddx.x, dir.x * ddy.z - dir.z * ddy.x ) / ( 6.28318530718 * flat2 );
  float level = sqrt( flat2 );
  if ( uCloudAtlasReady < 0.5 || dir.y < 0.0 || dir.y > 0.86 ) return vec4( 0.0 );
  float turn = atan( dir.z, dir.x ) / 6.28318530718;
  float climb = asin( clamp( dir.y, -1.0, 1.0 ) );
  vec2 climbD = vec2( ddx.y, ddy.y ) / max( level, 0.05 );
  int own = dir.y < FAIR_BASE[ 1 ] ? 0 : dir.y < FAIR_BASE[ 2 ] ? 1 : dir.y < FAIR_BASE[ 3 ] ? 2 : dir.y < FAIR_BASE[ 4 ] ? 3 : 4;
  float mu = max( dot( dir, sunDir ), 0.0 );
  float lowSun = ( 1.0 - smoothstep( 0.06, 0.42, sunDir.y ) ) * smoothstep( -0.04, 0.04, sunDir.y );
  // Which way along the horizon the sun lies: the cloud's lighter side.
  float sunSide = ( dir.x * sunDir.z - dir.z * sunDir.x ) / level;
  float need = mix( 0.60, 0.04, smoothstep( 0.05, 0.75, amount ) );
  vec3 seen = vec3( 0.0 );
  float through = 1.0;
  for ( int i = 0; i < 4; ++ i ) {
    int k = own - i / 2;
    if ( k < 0 || through < 0.03 ) break;
    float count = FAIR_COUNT[ k ];
    float stagger = float( i % 2 );
    float x = ( turn + uCloudDrift.x * FAIR_TURNS[ k ] ) * count + float( k ) * 0.37 + stagger * 0.5;
    float column = mod( floor( x ), count );
    vec2 id = vec2( column + stagger * 97.0, float( k ) * 13.0 + 5.0 );
    float seed = fairHash( id );
    float other = fairHash( id + 41.0 );
    float gather = fairGather( ( column + 0.5 - stagger * 0.5 ) / count, FAIR_BASE[ k ] * 2.0 );
    float size = smoothstep( need - 0.02, need + 0.24, gather + ( seed - 0.5 ) * 0.34 );
    if ( size < 0.05 ) continue;
    size = mix( 0.16, 1.0, size ) * mix( 0.62, 1.0, other );
    float wide = 6.28318530718 / count * sqrt( 1.0 - FAIR_BASE[ k ] * FAIR_BASE[ k ] );
    float tall = wide * size * mix( 0.62, 1.02, fract( seed * 7.7 ) ) * mix( 0.62, 1.0, smoothstep( 0.2, 0.55, size ) );
    float foot = asin( FAIR_BASE[ k ] * ( 1.0 + 0.42 * fract( other * 9.1 ) ) );
    float whichOne = floor( fract( seed * 23.31 ) * 4.0 );
    vec2 tile = vec2( mod( whichOne, 2.0 ), floor( whichOne / 2.0 ) );
    float ground = tile.y < 0.5 ? 0.285 : 0.222;
    vec2 local = vec2( ( fract( x ) - 0.5 - ( fract( other * 5.3 ) - 0.5 ) * ( 1.0 - size ) ) / size, 0.0 );
    // A level foot seen in perspective sinks a little either side of its middle.
    float bow = local.x * wide * size;
    local = vec2( local.x + 0.5, ( climb * ( 1.0 + 0.5 * bow * bow ) - foot ) / tall + ground );
    if ( local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0 ) continue;
    // Fray: the outline is pushed about by the noise, most along the foot.
    float grain = floor( count * 0.42 + 0.5 ) / count;
    vec2 torn = vec2( x * grain, climb * count * grain / 6.28318530718 );
    float ragged = textureLod( uCloudNoise, torn + seed, 0.0 ).r - 0.5;
    float fine = textureLod( uCloudNoise, torn * 3.0 + other, 0.0 ).r - 0.5;
    vec2 at = local + vec2( ragged, fine ) * vec2( 0.05, 0.045 );
    float mirror = step( 0.5, fract( seed * 17.13 ) );
    at.x = mix( at.x, 1.0 - at.x, mirror );
    at = clamp( at, 0.004, 0.996 );
    vec2 slopeX = vec2( turnD.x * count / size * ( 1.0 - 2.0 * mirror ), climbD.x / tall ) * 0.5;
    vec2 slopeY = vec2( turnD.y * count / size * ( 1.0 - 2.0 * mirror ), climbD.y / tall ) * 0.5;
    vec4 cloud = textureGrad( uCloudAtlas, ( tile + at ) * 0.5, slopeX * 1.6, slopeY * 1.6 );
    // The body holds; only its thin rim is eaten by the finer grain.
    float sheer = max( length( slopeX ), length( slopeY ) ) * 1254.0;
    float inside = textureLod( uCloudAtlas, ( tile + at ) * 0.5, clamp( log2( max( sheer, 1.0 ) ) + 2.0, 4.0, 6.5 ) ).a;
    float body = cloud.a * smoothstep( 0.42, 0.98, inside + ragged * 0.35 + fine * 0.75 );
    float risen = clamp( ( local.y - ground ) / 0.30, 0.0, 1.0 );
    float heap = clamp( ( cloud.r - 0.20 ) / 0.62, 0.0, 1.0 ) * mix( 0.30, 1.0, smoothstep( -0.05, 0.75, risen ) );
    float side = ( local.x - 0.5 ) * sunSide;
    float light = clamp( heap * 1.02 - 0.06 + side * 0.34 + ( 1.0 - body ) * 0.24, -0.12, 1.0 );
    vec3 colour = mix( uCloudShadow, uCloudLit, light );
    float rim = 4.0 * body * ( 1.0 - body );
    colour += sunTint * ( pow( mu, 9.0 ) * ( 0.20 + 0.9 * rim ) * ( 0.4 + lowSun )
      + lowSun * pow( mu, 2.0 ) * 0.34 * light * light );
    // Farther rows stand behind more air.
    float air = exp( -FAIR_BASE[ k ] * 9.0 );
    colour = mix( colour, horizonColor * 1.04, air * 0.62 );
    float alpha = body * mix( 0.98, 0.72, air ) * smoothstep( 0.0, 0.03, dir.y ) * ( 1.0 - smoothstep( 0.70, 0.86, dir.y ) );
    seen += colour * ( alpha * through );
    through *= 1.0 - alpha;
  }
  float held = 1.0 - through;
  return vec4( seen / max( held, 0.001 ), held );
}
`;

const VEIL =
  'float veil = texture2D(uCloudNoise, deckUv * 0.52 + uCirrusDrift + vec2(0.53,0.71)).r;';
const WISP =
  'float wisp = texture2D(uCloudNoise, folds * vec2(0.46,1.39) + uCloudDrift + veil*.095).r;';
const STRAND = 'float strand = smoothstep(.458,.60,sheet)*(1.0-smoothstep(.51,.95,height));';
const SILK = 'vec3 silk = mix(uCloudLit, uCloudShadow, wetEdge*.89);';
const FIELD =
  'float fieldStrength = mix( 1.0, 0.64 + smoothstep( 0.4, 0.85, cloudAmount ) * 0.36, uCloudAtlasReady );';
const MIE = 'float mieTight = pow(mu, 220.0) * 1.35;';
const DUSK = 'banks.rgb = mix(banks.rgb, mix(bankShade, litFringe, bankRim*.78), embers*.81);';
const BANKS = 'sky = mix( sky, banks.rgb, banks.a * (.43 + .48 * strand) );';

const STREAKS = /* glsl */ `// High streaks lie along the horizon, combed by a wind that crosses the view.
  float highTurn = atan(direction.z, direction.x) / 6.28318530718;
  vec2 combed = vec2(highTurn * 4.0 + uCirrusDrift.x * 3.0, height * 4.2 + uCirrusDrift.y + veil * .22);
  float wisp = textureLod(uCloudNoise, combed, 0.0).r;`;

const SUN = /* glsl */ `sky = mix( sky, banks.rgb, banks.a );
  // THE SUN, in the dome, so that cloud can cross it. Low, it melts into its own light.
  float sunAway = length( direction - sunDir );
  float sunGap = ( 1.0 - banks.a ) * ( 1.0 - clouds.a );
  float sunLow = 1.0 - smoothstep( 0.05, 0.45, sunDir.y );
  float sunUp = smoothstep( -0.03, 0.02, height ) * uSunOpacity;
  vec3 sunHot = mix( vec3( 1.0, 0.98, 0.92 ), vec3( 1.0, 0.86, 0.60 ), sunLow );
  vec3 sunAir = mix( vec3( 1.0, 0.97, 0.88 ), vec3( 1.0, 0.66, 0.34 ), sunLow );
  sky += sunAir * ( ( mix( 0.45, 0.95, sunLow ) * exp( -sunAway * 24.0 ) + 0.42 * exp( -sunAway * 8.0 ) * sunLow + 0.20 * exp( -sunAway * 2.8 ) * sunLow )
    * ( 0.30 + 0.70 * sunGap ) * sunUp );
  sky += sunHot * ( ( mix( 1.2, 2.6, sunLow ) * exp( -sunAway * 80.0 ) + mix( ${f(FAIR_SUN.noon, 1)}, ${f(FAIR_SUN.low, 1)}, sunLow )
    * ( 1.0 - smoothstep( ${f(FAIR_SUN.radius * 0.86, 5)}, ${f(FAIR_SUN.radius * 1.14, 5)}, sunAway ) ) ) * sunGap * sunGap * sunUp );`;

/** The dome's shader with this sky in it. Throws if the dome has lost a line this one needs. */
export function withFairSky(domeFragmentShader: string): string {
  const swaps: ReadonlyArray<readonly [string, string]> = [
    [SKY_CLOUD_GLSL, FAIR_OVERHEAD_GLSL],
    [CUMULUS_ATLAS_GLSL, FAIR_BANKS_GLSL],
    [WISP, STREAKS],
    [
      STRAND,
      'float strand = smoothstep(.44,.72,sheet)*(1.0-smoothstep(.51,.95,height))*smoothstep(.34,.62,fairGather(highTurn,.8));',
    ],
    [SILK, 'vec3 silk = mix(uCloudLit, uCloudShadow, wetEdge*.25);'],
    [FIELD, 'float fieldStrength = 1.0;'],
    [MIE, 'float mieTight = pow(mu, 220.0) * 0.25;'],
    // After sunset the light comes from under the horizon: the heaps glow by their own relief.
    [
      DUSK,
      'float bankGlow = smoothstep(.55, 1.75, banks.r / max(uCloudLit.r, 0.05));\n' +
        '  banks.rgb = mix(banks.rgb, mix(bankShade, litFringe, clamp(bankGlow*(.35+.60*sunward) + bankRim*.18, 0.0, 1.0)), embers*.81);',
    ],
    [BANKS, SUN],
  ];
  return [[VEIL, VEIL] as const, ...swaps].reduce((dome, [from, to]) => {
    if (dome.split(from).length !== 2)
      throw new Error(`Fair sky: the dome shader no longer has one "${from.trim().slice(0, 60)}"`);
    return dome.replace(from, () => to);
  }, domeFragmentShader);
}
