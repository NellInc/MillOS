/**
 * What a surface shows from an arm's length (A12): how its noise joins from one
 * grid cell to the next, how cloth is woven, and how rain runs down a steel door.
 *
 * Read by `worldSurface.ts` and `surfaceAgeing.ts`, whose shared program carries
 * all of it behind one switch.
 */
import * as THREE from 'three';
import { artTerm } from '../runtime/artSwitches';
import { visualTerm } from '../runtime/visualTerms';

const on = artTerm('A12');
const weave = visualTerm('artA12weave');
const runs = visualTerm('artA12runs');
const packed = new THREE.Vector3();

/** The three looks: x the joined noise, y the fine weave, z the straight runs. */
export const CLOSE_SURFACE = {
  get value() {
    return packed.set(on.value, on.value * weave.value, on.value * runs.value);
  },
};

/**
 * Value noise on whole numbers.
 *
 * The first hash multiplied `cell * 0.3183099 + c`, and each corner's `+ 1` could
 * be folded into `c`. The same corner then came out one bit different from the
 * cell on its other side, and the hash turns one bit into another number, so the
 * height jumped along the cell's face: the dashed lines across faces, sleeves and
 * doors. Whole numbers cannot round. A corner is the same corner from every side.
 */
export const LATTICE_HASH_GLSL = /* glsl */ `
// What the page was opened with, as a constant, so a card compiles one side (see artConst).
const vec3 uArtA12 = vec3( ${CLOSE_SURFACE.value
  .toArray()
  .map((v) => v.toFixed(1))
  .join(', ')} );
const uvec3 MILLOS_LATTICE = uvec3( 1597334677u, 3812015801u, 2798796415u );
float millosLatticeMix( uint h ) {
  h = ( h ^ ( h >> 15u ) ) * 0x85ebca6bu;
  h = ( h ^ ( h >> 13u ) ) * 0xc2b2ae35u;
  h ^= h >> 16u;
  return float( h >> 8u ) / 16777216.0;
}
float millosLatticeHash( ivec3 cell ) {
  uvec3 k = uvec3( cell ) * MILLOS_LATTICE;
  return millosLatticeMix( k.x ^ k.y ^ k.z );
}
float millosLatticeNoise( vec3 p ) {
  vec3 cell = floor( p );
  vec3 f = p - cell;
  f = f * f * ( 3.0 - 2.0 * f );
  uvec3 a = uvec3( ivec3( cell ) ) * MILLOS_LATTICE;
  uvec3 b = a + MILLOS_LATTICE;
  return mix(
    mix(
      mix( millosLatticeMix( a.x ^ a.y ^ a.z ), millosLatticeMix( b.x ^ a.y ^ a.z ), f.x ),
      mix( millosLatticeMix( a.x ^ b.y ^ a.z ), millosLatticeMix( b.x ^ b.y ^ a.z ), f.x ),
      f.y ),
    mix(
      mix( millosLatticeMix( a.x ^ a.y ^ b.z ), millosLatticeMix( b.x ^ a.y ^ b.z ), f.x ),
      mix( millosLatticeMix( a.x ^ b.y ^ b.z ), millosLatticeMix( b.x ^ b.y ^ b.z ), f.x ),
      f.y ),
    f.z
  );
}
`;

/** `millosLatticeHash` in TypeScript, bit for bit. */
export function latticeHash(x: number, y: number, z: number): number {
  let h = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801 | 0) ^ Math.imul(z, 2798796415 | 0);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b | 0);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35 | 0);
  h ^= h >>> 16;
  return (h >>> 8) / 16777216;
}

/** The diagonal of the twill, ribs per metre along each rest axis: 1.28 mm a rib. */
export const TWILL = [416, 539.5, -377] as const;
/** Real ribs per metre on the surface between which a rib is let in: 2 mm to 1.8 mm. */
export const TWILL_FINE_ENOUGH = [500, 556] as const;

/**
 * Cloth, spliced into FRAGMENT_BODY. Reads `surfMesoRaw`, `surfNear`; adds to
 * `surfMeso` (tone and roughness) and sets `surfWeaveSlope` (light).
 *
 * Two layers, each faded by its own pixel footprint. The twill is seen with your
 * nose to it. From there to a few steps back the eye has the yarn instead: warp
 * and weft threads a little lighter or darker than their neighbours.
 *
 * `uSurfFibre.x` is 1 for cloth woven all over, or 2 + h for cloth woven only
 * below h metres at rest (`weaveOnlyBelow`), so hair, leather and hats go without.
 * A host shader may take its tape out with `MILLOS_WEAVE_KEEP`.
 */
export const CLOTH_WEAVE_GLSL = /* glsl */ `
    float surfWoven = uSurfFibre.x < 1.5 ? 1.0 : step( vSurfObject.y, uSurfFibre.x - 2.0 );
    #ifdef MILLOS_WEAVE_KEEP
      surfWoven *= MILLOS_WEAVE_KEEP;
    #endif
    float surfAcross = dot( vSurfObject.xz, vec2( 0.72, -0.69 ) );
    float surfYarn = dot( vSurfObject, vec3( ${TWILL.map((v) => v.toFixed(1)).join(', ')} ) ) + surfMesoRaw;
    float surfPick = surfAcross * 900.0;
    vec2 surfYarnD = vec2( dFdx( surfYarn ), dFdy( surfYarn ) );
    // How fine the rib really is here, in ribs per metre of the surface as it
    // stands. On a face the diagonal meets almost head on, or on a small shape
    // scaled up, it would stretch back into a stripe: there it is left out.
    vec3 surfPx = dFdx( vViewPosition );
    vec3 surfPy = dFdy( vViewPosition );
    float surfPxx = dot( surfPx, surfPx );
    float surfPyy = dot( surfPy, surfPy );
    float surfPxy = dot( surfPx, surfPy );
    float surfRibRate = sqrt( max( 0.0, surfYarnD.x * surfYarnD.x * surfPyy
      - 2.0 * surfYarnD.x * surfYarnD.y * surfPxy + surfYarnD.y * surfYarnD.y * surfPxx )
      / max( surfPxx * surfPyy - surfPxy * surfPxy, 1e-20 ) );
    float surfTwillSeen = surfWoven * surfNear
      * ( 1.0 - smoothstep( 0.13, 0.36, max( abs( surfYarnD.x ) + abs( surfYarnD.y ), fwidth( surfPick ) ) ) )
      * smoothstep( ${TWILL_FINE_ENOUGH.map((v) => v.toFixed(1)).join(', ')}, surfRibRate );
    // Each rib is a row of short floats; floor() steps only where its weight is nil.
    float surfRibHigh = cos( surfYarn * 6.2831853 );
    float surfTwill = 0.75 * surfRibHigh
      + 0.125 * ( 1.0 - surfRibHigh ) * cos( ( surfPick + 0.5 * floor( surfYarn ) ) * 6.2831853 );
    surfWeaveSlope = vec2( dFdx( surfTwill ), dFdy( surfTwill ) ) * surfTwillSeen * 0.19;
    vec3 surfWarp = vec3( surfAcross * 520.0, vSurfObject.y * 30.0, vSurfObject.z * 9.0 );
    vec3 surfWeft = vec3( surfAcross * 26.0, vSurfObject.y * 520.0, vSurfObject.z * 9.0 );
    vec2 surfThread = 1.0 - smoothstep( vec2( 0.24 ), vec2( 0.62 ),
      vec2( fwidth( surfWarp.x ), fwidth( surfWeft.y ) ) );
    float surfSlub = 0.0;
    if ( surfThread.x * surfWoven > 0.0 ) surfSlub += ( surfNoise( surfWarp ) - 0.5 ) * surfThread.x;
    if ( surfThread.y * surfWoven > 0.0 ) surfSlub += ( surfNoise( surfWeft ) - 0.5 ) * surfThread.y;
    surfMeso += 0.17 * surfTwill * surfTwillSeen + 0.3 * surfSlub * surfWoven * surfNear;`;

/**
 * Run-off on a painted door (A12), beside `AGEING_STREAK`, which it replaces.
 *
 * Water running down sheet steel falls straight and stays narrow. The first runs
 * were up to 25 cm wide and wandered, so neighbours crossed and drew loops. These
 * are 6 to 25 mm, plumb but for a hair of drift, darkest where they start and
 * thinning to nothing. They come in groups, a few long ones among many short.
 *
 *   pitchShare    column width as a share of the profile's `streakPitch`
 *   storeyPitches height of a band, in columns
 *   group         columns that share one likelihood of a run
 *   live          that likelihood, least and most
 *   halfWidth     at the top, in columns: a + b h
 *   taper         share of that width left at the tail
 *   top           where a run starts, in storeys: a + b h
 *   length        how far it falls, in storeys: a + 1.5 b h h, so the mean is a + b / 2
 *   fade          power of its darkness from tail to start
 *   drift         sideways, in columns
 *   gain          how much darker than the broad runs, which had more to show
 */
export const PLUMB_RUN = {
  pitchShare: 0.24,
  storeyPitches: 17,
  group: 5,
  live: [0.05, 0.85],
  halfWidth: [0.015, 0.045],
  taper: 0.35,
  top: [0.8, 0.18],
  length: [0.1, 0.46],
  fade: 1.35,
  drift: 0.025,
  gain: 1.45,
} as const;

/** Down a run, 0 at its tail and 1 at its source: how dark, before its width. */
export function plumbRunDepth(t: number): number {
  return t <= 0 || t > 1 ? 0 : PLUMB_RUN.gain * t ** PLUMB_RUN.fade;
}

/** Mean darkness of a wall under these runs, for the distance where they blur. */
export function plumbRunMean(): number {
  const r = PLUMB_RUN;
  const live = (r.live[0] + r.live[1]) / 2;
  const width = (r.halfWidth[0] + r.halfWidth[1] / 2) * Math.sqrt(Math.PI);
  const length = r.length[0] + r.length[1] / 2;
  const STEPS = 2000;
  let down = 0;
  for (let i = 0; i < STEPS; i++) {
    const t = (i + 0.5) / STEPS;
    down += (plumbRunDepth(t) * (r.taper + (1 - r.taper) * t)) / STEPS;
  }
  return live * width * length * down;
}

/** The near pattern at (u, y) metres on lane `lane`, as the shader draws it. */
export function plumbRunCoverage(u: number, y: number, streakPitch: number, lane: number): number {
  const r = PLUMB_RUN;
  const pitch = streakPitch * r.pitchShare;
  const storey = pitch * r.storeyPitches;
  const row = Math.floor(y / storey);
  const yIn = y / storey - row;
  const base = Math.floor(u / pitch);
  let cover = 0;
  for (let k = -1; k <= 1; k++) {
    const col = base + k;
    const h = (n: number) => latticeHash(col, row, lane * 8 + n);
    const chance = latticeHash(Math.floor(col / r.group), row, lane * 8 + 7);
    if (h(0) >= r.live[0] + (r.live[1] - r.live[0]) * chance) continue;
    const top = r.top[0] + r.top[1] * h(1);
    const t = 1 - (top - yIn) / (r.length[0] + r.length[1] * h(2) * h(2) * 1.5);
    const depth = plumbRunDepth(t);
    if (depth === 0) continue;
    const line = col + 0.2 + 0.6 * h(3) + r.drift * Math.sin(yIn * 7 + 6.2832 * h(4));
    const w = (r.halfWidth[0] + r.halfWidth[1] * h(5)) * (r.taper + (1 - r.taper) * t);
    const d = u / pitch - line;
    cover = Math.max(cover, depth * Math.exp(-(d * d) / (w * w)));
  }
  return cover;
}

const f = (v: number) => v.toFixed(4);
const R = PLUMB_RUN;

/** `plumbRunCoverage`, filtered to the pixel. Spliced in after `LATTICE_HASH_GLSL`. */
export const PLUMB_RUN_GLSL = /* glsl */ `
float surfPlumbRun( float u, float y, float streakPitch, float lane, float fw ) {
  float pitch = streakPitch * ${f(R.pitchShare)};
  float cu = u / pitch;
  float px = fw / pitch;
  // Under 4 px a column, its mean: the wall keeps its tone as you walk away.
  float far = smoothstep( 0.1, 0.25, px );
  if ( far >= 1.0 ) return ${plumbRunMean().toFixed(5)};
  float yy = y / ( pitch * ${f(R.storeyPitches)} );
  float row = floor( yy );
  float yIn = yy - row;
  float base = floor( cu );
  int seed = int( floor( lane + 0.5 ) ) * 8;
  float cover = 0.0;
  for ( int k = -1; k <= 1; k++ ) {
    float col = base + float( k );
    ivec3 id = ivec3( int( col ), int( row ), seed );
    float chance = millosLatticeHash( ivec3( int( floor( col / ${f(R.group)} ) ), id.y, seed + 7 ) );
    if ( millosLatticeHash( id ) >= mix( ${f(R.live[0])}, ${f(R.live[1])}, chance ) ) continue;
    float top = ${f(R.top[0])} + ${f(R.top[1])} * millosLatticeHash( id + ivec3( 0, 0, 1 ) );
    float run = millosLatticeHash( id + ivec3( 0, 0, 2 ) );
    float t = 1.0 - ( top - yIn ) / ( ${f(R.length[0])} + ${f(R.length[1] * 1.5)} * run * run );
    if ( t <= 0.0 || t > 1.0 ) continue;
    float line = col + 0.2 + 0.6 * millosLatticeHash( id + ivec3( 0, 0, 3 ) )
      + ${f(R.drift)} * sin( yIn * 7.0 + 6.2832 * millosLatticeHash( id + ivec3( 0, 0, 4 ) ) );
    float w = ( ${f(R.halfWidth[0])} + ${f(R.halfWidth[1])} * millosLatticeHash( id + ivec3( 0, 0, 5 ) ) )
      * mix( ${f(R.taper)}, 1.0, t );
    // Never thinner than the pixel, and no darker for it.
    float fp = max( w, px * 0.6 );
    float d = cu - line;
    // The start is a soft edge a centimetre deep, not a cut.
    float start = 1.0 - smoothstep( 0.985, 1.0, t );
    cover = max( cover, ${f(R.gain)} * pow( t, ${f(R.fade)} ) * start * exp( -( d * d ) / ( fp * fp ) ) * ( w / fp ) );
  }
  return mix( cover, ${plumbRunMean().toFixed(5)}, far );
}
`;
