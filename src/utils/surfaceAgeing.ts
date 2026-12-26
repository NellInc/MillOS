/**
 * Ageing terms for the world surface treatment: rain run-off, rising damp,
 * lichen and paint failure over rusting steel.
 *
 * ===========================================================================
 * PROVENANCE
 * ===========================================================================
 *
 * Adapted from gokayfem/glsl-studies (MIT, https://github.com/gokayfem/glsl-studies),
 * "Wear, deposits and ageing" and "Sculpt" collections:
 *
 *   wear/lib/09_rain_cleaned_tracks_through_dust  -> `surfStreak` (channels
 *        hashed per column, meandering by a sum of sines, a sediment tail)
 *   wear/lib/06_salt_efflorescence_on_masonry     -> the damp term's wet band
 *        below a meandering tide and the salt veil along its front
 *   wear/lib/16_water_staining                    -> the dried tide line
 *        (rim at the front) and the ochre tail where a run stopped
 *   wear/lib/13_lichen_growth                     -> colonies thresholded from
 *        fbm, a dark prothallus margin, an areole mosaic near the camera
 *   wear/lib/12_rust_spread                       -> a ragged corrosion front
 *        with a dark rim and a pale lifted paint margin
 *   wear/lib/04_pitting_corrosion                 -> enamel lost along a noisy
 *        edge over an oxide bed (the pits themselves are sub-pixel here)
 *   sculpt/lib/18_peellayer                       -> topcoat and primer failing
 *        at separate fronts, a primer band between paint and bare steel
 *
 * The studies are full-screen pictures of one object each, in screen units.
 * Only the field logic is taken: every coordinate here is METRES in world or
 * object space (see `worldSurface.ts`, "COORDINATE SPACES"), every line is
 * filtered against its own pixel footprint, and every term runs inside the one
 * shared world-surface program behind a uniform branch, so a profile that does
 * not opt in pays one comparison.
 *
 * ===========================================================================
 * WHY THESE TERMS ARE GATED THE WAY THEY ARE
 * ===========================================================================
 *
 * RAIN-DRIVEN TERMS (run-off, lichen, corrosion) need open sky. The profiles
 * reach interior walls too: the hall's cladding is one `painted` material on
 * both faces. So exposure is read from `RAIN_SHELTERS` at a point 0.35 m OUT
 * ALONG THE FACE NORMAL. An exterior wall face looks out of the hall box and is
 * exposed; the same wall's inner face looks into it and is sheltered; a roof
 * looks up past the box's top. The rain particles and the wet-ground finish
 * read the same boxes, so the three can never disagree about where it rains.
 *
 * RISING DAMP climbs from the ground, so it is gated by height above the
 * profile's datum and by the face being vertical. It is drawn on OUTSIDE faces
 * only, by the same probe: the hall's slab is sealed, and the first capture's
 * tide line along an indoor floor upstand read as a defect, not as age.
 *
 * LINES ARE FILTERED, NOT FADED. A run-off channel, a tide line and a paint
 * front are thin features at site-scale distances. Each is drawn as a profile
 * whose width is at least its pixel footprint and whose integral is preserved
 * (`w / footprint`), the trick `wear/01_directional_scuff_scratches` uses for
 * scratches. Once a whole streak column is under ~4 px (`STREAK_FAR_FADE`) the
 * pattern is replaced by its exact mean coverage (`STREAK_MEAN_COVERAGE`), so a
 * wall's average tone does not change with distance. CLAUDE.md procedural rule
 * 5 and the rib filter in `worldSurface.ts` are the precedent.
 *
 * NO WALL CLOCK. Nothing here animates.
 */

import * as THREE from 'three';
import { PLUMB_RUN_GLSL } from './surfaceClose';

/**
 * Run-off streak layout, all as fractions so the TS mirror and the GLSL read one
 * table. Each hash value `h` is uniform in [0, 1).
 *
 *   live        column carries a streak when h >= liveThreshold
 *   halfWidth   gaussian half-width, pitch x (a + b h)
 *   top         source height in a storey band, storey x (a + b h)
 *   length      run length, storey x (a + b h)
 *   fadeFloor   share of full darkness left at the tail (heaviest at the source)
 *   onsetShare  the run fades in over this share of its length below the tail
 *   meander     sideways wander, pitch x amplitude, two sines
 */
export const AGEING_STREAK = {
  liveThreshold: 0.62,
  halfWidth: [0.06, 0.08],
  storeyPitches: 4,
  top: [0.82, 0.16],
  length: [0.25, 0.55],
  fadeFloor: 0.35,
  onsetShare: 0.15,
  meander: [0.06, 0.03],
  /** Metres: vertical half-height of the dried stain at a run's tail. */
  tailMetres: 0.06,
} as const;

/**
 * Footprint, in pitches a pixel, over which the streak pattern hands over to
 * its mean: 10 px a column to 4 px a column.
 */
export const STREAK_FAR_FADE = { from: 0.1, to: 0.25 } as const;

/**
 * The source's soft top, in storeys, so the whole profile scales with the pitch
 * and `STREAK_MEAN_COVERAGE` holds at any `streakPitch`.
 */
const TOP_FADE = [0.008, 0.014] as const;

/** The run-off's vertical darkness profile at `yIn` in a run from `bottom` to `top`. */
export function streakVerticalProfile(
  yIn: number,
  bottom: number,
  top: number,
  storey: number
): number {
  const len = Math.max(top - bottom, 1e-3);
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const along = Math.min(1, Math.max(0, (yIn - bottom) / len));
  const span =
    smooth(bottom, bottom + AGEING_STREAK.onsetShare * len, yIn) *
    (1 - smooth(top - TOP_FADE[0] * storey, top + TOP_FADE[1] * storey, yIn));
  return span * (AGEING_STREAK.fadeFloor + (1 - AGEING_STREAK.fadeFloor) * along);
}

/**
 * Exact mean coverage of the near-field streak pattern, per unit wall area.
 *
 * Across a column, the gaussian integrates to `w sqrt(pi)`. Down it, the
 * vertical profile is integrated numerically over the length and source-height
 * distributions. The live share multiplies both. Overlap between neighbouring
 * columns is ignored (the shader takes a max): with the widest streak at 14% of
 * a pitch and centres held 0.2-0.8 pitch apart the overlap is under 1% of the
 * coverage, which `surfaceAgeing.test.ts` checks against a sampled mirror.
 */
export function computeStreakMeanCoverage(pitch = 1): number {
  const s = AGEING_STREAK;
  const storey = pitch * s.storeyPitches;
  const live = 1 - s.liveThreshold;
  const meanHalfWidth = pitch * (s.halfWidth[0] + s.halfWidth[1] / 2);
  const acrossPerPitch = (meanHalfWidth * Math.sqrt(Math.PI)) / pitch;
  const N = 48;
  const STEPS = 240;
  let vertical = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const top = storey * (s.top[0] + s.top[1] * ((i + 0.5) / N));
      const len = storey * (s.length[0] + s.length[1] * ((j + 0.5) / N));
      const bottom = top - len;
      let sum = 0;
      for (let k = 0; k < STEPS; k++) {
        const y = ((k + 0.5) / STEPS) * storey;
        sum += streakVerticalProfile(y, bottom, top, storey);
      }
      vertical += sum / STEPS;
    }
  }
  vertical /= N * N;
  return live * acrossPerPitch * vertical;
}

/** Baked into the GLSL; the test recomputes it from the sampled mirror. */
export const STREAK_MEAN_COVERAGE = computeStreakMeanCoverage();

/** `surfHash` from `worldSurface.ts`, in float64. Statistics only. */
export function surfHashMirror(x: number, y: number, z: number): number {
  const fract = (v: number) => v - Math.floor(v);
  const px = fract(x * 0.3183099 + 0.71) * 17;
  const py = fract(y * 0.3183099 + 0.113) * 17;
  const pz = fract(z * 0.3183099 + 0.419) * 17;
  return fract(px * py * pz * (px + py + pz));
}

/**
 * The near-field streak coverage at (u, y), mirroring `surfStreak` with a zero
 * pixel footprint. Used to check `STREAK_MEAN_COVERAGE` by sampling.
 */
export function streakCoverageMirror(u: number, y: number, pitch: number, lane: number): number {
  const s = AGEING_STREAK;
  const storey = pitch * s.storeyPitches;
  const row = Math.floor(y / storey);
  const yIn = y - row * storey;
  const base = Math.floor(u / pitch);
  let cover = 0;
  for (let k = -1; k <= 1; k++) {
    const col = base + k;
    const h = (dx: number, dy: number, dz: number) => surfHashMirror(col + dx, row + dy, lane + dz);
    const live = h(3.1, 0, 0) >= s.liveThreshold ? 1 : 0;
    const seed = 6.2832 * h(0, 0, 0);
    const centre = (col + 0.5 + 0.6 * (h(0, 7.7, 0) - 0.5)) * pitch;
    const top = storey * (s.top[0] + s.top[1] * h(1.3, 2.9, 0));
    const len = storey * (s.length[0] + s.length[1] * h(5.1, 0, 2.3));
    const line =
      centre +
      pitch *
        (s.meander[0] * Math.sin(1.9 * yIn + seed) +
          s.meander[1] * Math.sin(4.3 * yIn + 0.4 * seed));
    const w = pitch * (s.halfWidth[0] + s.halfWidth[1] * h(9, 4, 1));
    const d = u - line;
    const across = Math.exp(-(d * d) / (w * w));
    cover = Math.max(cover, live * across * streakVerticalProfile(yIn, top - len, top, storey));
  }
  return cover;
}

/** A display (sRGB) hex as the LINEAR triple the shader works in, as GLSL. */
function linearVec3(hex: string): string {
  const c = new THREE.Color(hex);
  return `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`;
}

/**
 * Metres. The shelter boxes stop at the eave; a pitched roof's liner, purlins
 * and trusses sit up to this far above that. A face not looking up must be
 * sheltered at this depth too. Mirrored by `ageingFaceOpen`.
 */
export const AGEING_ROOF_ALLOWANCE = 2.5;

/** The ageing exposure rule in TS: is the face at `p` with normal `n` open to rain? */
export function ageingFaceOpen(
  p: readonly [number, number, number],
  n: readonly [number, number, number],
  reaches: (x: number, y: number, z: number) => boolean
): boolean {
  const q = [p[0] + n[0] * 0.35, p[1] + n[1] * 0.35, p[2] + n[2] * 0.35];
  if (!reaches(q[0], q[1], q[2])) return false;
  if (n[1] < 0.3 && !reaches(q[0], q[1] - AGEING_ROOF_ALLOWANCE, q[2])) return false;
  return true;
}

/** Display colours of the deposits, authored as sRGB hexes (procedural rule 2). */
export const AGEING_COLOURS = {
  /** wear/06's salt powder. */
  salt: '#e3dcc4',
  /**
   * The dried tide line and run-off tail, as a MULTIPLIER on the surface:
   * wear/16's ochre, desaturated. The study's ochre (red:blue about 5:1)
   * turned grey concrete orange and a blind A/B judge read it as paint.
   */
  tideStain: '#c9b79c',
  /** wear/13's yellow-green areole plate, greyed for concrete and render. */
  lichen: '#a4a679',
  /** Xanthoria, the orange lichen of roofs and copings. */
  lichenOrange: '#c38a3c',
  /** wear/13's black prothallus margin. */
  prothallus: '#2b2c25',
  /** sculpt/18's red-oxide primer. */
  primer: '#8a4d3a',
  /** wear/12's oxide, dark and bright ends. */
  oxideDark: '#3d2216',
  oxideBright: '#9c5128',
} as const;

const S = AGEING_STREAK;
const f = (v: number, digits = 4) => v.toFixed(digits);

/**
 * Declarations. Appended to `worldSurface.ts`'s FRAGMENT_PARS after `surfHash`,
 * `surfNoise` and `surfFbm`, which these call.
 */
export const AGEING_PARS_GLSL = /* glsl */ `
uniform float uSurfAgeing;
uniform vec4 uSurfAge;
uniform vec4 uSurfAgeSpan;
${PLUMB_RUN_GLSL}
// wear/09: drainage channels, one candidate per column of width pitch, in a
// band of STOREY pitches. u runs along the wall, y is world height, both in
// metres; lane decorrelates walls. x = coverage, y = the dried tail stain.
vec2 surfStreak( float u, float y, float pitch, float lane ) {
  float fw = max( fwidth( u ), 1e-4 );
  float fwy = max( fwidth( y ), 1e-4 );
  if ( uArtA12.z > 0.5 ) return vec2( surfPlumbRun( u, y, pitch, lane, fw ), 0.0 );
  // ART A12: the rest goes when A12 is on for good, with AGEING_STREAK and its mean.
  // Under ~4 px a column the pattern aliases; hand over to its exact mean.
  // Both fwidth() calls have already run in uniform control flow above.
  float far = smoothstep( ${f(STREAK_FAR_FADE.from, 2)}, ${f(STREAK_FAR_FADE.to, 2)}, fw / pitch );
  if ( far >= 1.0 ) return vec2( ${f(STREAK_MEAN_COVERAGE, 5)}, 0.0 );
  float storey = pitch * ${f(S.storeyPitches, 1)};
  float row = floor( y / storey );
  float yIn = y - row * storey;
  float base = floor( u / pitch );
  float cover = 0.0;
  float tail = 0.0;
  for ( int k = -1; k <= 1; k++ ) {
    float col = base + float( k );
    vec3 id = vec3( col, row, lane );
    float live = step( ${f(S.liveThreshold)}, surfHash( id + vec3( 3.1, 0.0, 0.0 ) ) );
    if ( live <= 0.0 ) continue;
    float seed = 6.2832 * surfHash( id );
    float centre = ( col + 0.5 + 0.6 * ( surfHash( id + vec3( 0.0, 7.7, 0.0 ) ) - 0.5 ) ) * pitch;
    float top = storey * ( ${f(S.top[0])} + ${f(S.top[1])} * surfHash( id + vec3( 1.3, 2.9, 0.0 ) ) );
    float len = storey * ( ${f(S.length[0])} + ${f(S.length[1])} * surfHash( id + vec3( 5.1, 0.0, 2.3 ) ) );
    float bottom = top - len;
    float line = centre + pitch * ( ${f(S.meander[0])} * sin( 1.9 * yIn + seed )
      + ${f(S.meander[1])} * sin( 4.3 * yIn + 0.4 * seed ) );
    float w = pitch * ( ${f(S.halfWidth[0])} + ${f(S.halfWidth[1])} * surfHash( id + vec3( 9.0, 4.0, 1.0 ) ) );
    // Never narrower than the pixel, and the integral kept: a streak under a
    // pixel wide still darkens the pixel by the share it covers.
    float fp = max( w, fw * 0.6 );
    float d = u - line;
    float across = exp( -( d * d ) / ( fp * fp ) ) * ( w / fp );
    float along = clamp( ( yIn - bottom ) / len, 0.0, 1.0 );
    float span = smoothstep( bottom, bottom + ${f(S.onsetShare)} * len, yIn )
      * ( 1.0 - smoothstep( top - ${f(TOP_FADE[0])} * storey, top + ${f(TOP_FADE[1])} * storey, yIn ) );
    cover = max( cover, live * across * span * ( ${f(S.fadeFloor)} + ${f(1 - S.fadeFloor)} * along ) );
    // wear/16: where a run stopped, the water dried and left its load.
    float tp = max( ${f(S.tailMetres)}, fwy * 0.6 );
    float ty = yIn - bottom;
    tail = max( tail, live * exp( -( d * d ) / ( 2.2 * fp * fp ) ) * ( w / fp )
      * exp( -( ty * ty ) / ( tp * tp ) ) * ( ${f(S.tailMetres)} / tp ) );
  }
  return vec2( mix( cover, ${f(STREAK_MEAN_COVERAGE, 5)}, far ), tail * ( 1.0 - far ) );
}

// wear/13: a 3x3 cellular mosaic; x = distance to the cell border, y = cell seed.
vec2 surfAreole( vec2 p ) {
  vec2 cell = floor( p );
  float first = 8.0;
  float second = 8.0;
  float seed = 0.0;
  for ( int y = -1; y <= 1; y++ ) {
    for ( int x = -1; x <= 1; x++ ) {
      vec2 id = cell + vec2( float( x ), float( y ) );
      vec2 v = id + 0.12 + 0.76 * vec2( surfHash( vec3( id, 1.7 ) ), surfHash( vec3( id, 8.3 ) ) ) - p;
      float d = dot( v, v );
      if ( d < first ) {
        second = first;
        first = d;
        seed = surfHash( vec3( id, 6.7 ) );
      } else {
        second = min( second, d );
      }
    }
  }
  return vec2( sqrt( second ) - sqrt( first ), seed );
}
`;

/**
 * The ageing stage. Spliced into `worldSurface.ts`'s FRAGMENT_BODY after the
 * roughness and metalness edits and before the relief, so it sees the finished
 * albedo and roughness and writes over them. Reads `surfKill`, `surfUp`,
 * `surfSide`, `surfGround`, `surfHeight`, `surfLedge`, `surfMacro`,
 * `surfMesoRaw` and `surfNear` from the body.
 *
 * Its own kill switch, `uSurfAgeing`, multiplies the treatment's: switching
 * the whole treatment off switches this off, and `disableSurfaceAgeing`
 * isolates it alone. The branch on `uSurfAge` is a uniform branch, so the
 * derivatives inside it are defined.
 */
export const AGEING_BODY_GLSL = /* glsl */ `
  if ( dot( uSurfAge, vec4( 1.0 ) ) > 0.0 ) {
    float surfAgeKill = clamp( uSurfAgeing, 0.0, 1.0 ) * surfKill;
    vec3 surfAgeP = mix( vSurfWorld, vSurfObject, uSurfSpan.w );
    // Open sky, read 0.35 m out along the face: see surfaceAgeing.ts. A face
    // that does not look up must also be clear ROOF_ALLOWANCE lower, because
    // a shelter box stops at the eave and a pitched roof's liner and trusses
    // sit above it (the first capture rusted the hall ceiling).
    vec3 surfProbe = vSurfWorld + vSurfNormalW * 0.35;
    bool surfUnderRoof = vSurfNormalW.y < 0.3
      && surfRainSheltered( surfProbe - vec3( 0.0, ${f(AGEING_ROOF_ALLOWANCE, 2)}, 0.0 ) );
    float surfOpen = ( surfRainSheltered( surfProbe ) || surfUnderRoof ) ? 0.0 : 1.0;
    float surfWall = smoothstep( 0.75, 0.95, 1.0 - abs( vSurfNormalW.y ) );
    // Along-wall coordinate: z on a face looking along X, x on one looking
    // along Z, blended over the diagonal so a round post has no seam.
    vec2 surfFacing = abs( vSurfNormalW.xz );
    float surfAxisZ = smoothstep( 0.35, 0.65, surfFacing.x / max( surfFacing.x + surfFacing.y, 1e-4 ) );
    float surfAlong = mix( surfAgeP.x, surfAgeP.z, surfAxisZ );

    float surfRust = 0.0;
    if ( uSurfAge.w > 0.0 ) {
      // wear/12 + wear/04 + sculpt/18: paint failing over steel. A ragged
      // field, biased to the splash zone and to ledges where water stands;
      // the topcoat lets go first, a primer band survives, then oxide.
      float surfCorr = surfFbm( surfAgeP * ( 1.0 / uSurfAgeSpan.w ) + vec3( 31.7, 3.1, 17.9 ) )
        + 0.18 * surfGround + 0.08 * surfUp + 0.1 * ( surfMesoRaw - 0.5 );
      float surfCorrD = surfCorr - ( 0.86 - 0.25 * uSurfAge.w );
      float surfCorrW = max( fwidth( surfCorrD ), 1e-4 );
      float surfTopLost = smoothstep( -surfCorrW, surfCorrW, surfCorrD );
      float surfBare = smoothstep( 0.035 - surfCorrW, 0.035 + surfCorrW, surfCorrD );
      float surfLipW = max( 0.012, surfCorrW );
      float surfLip = exp( -( surfCorrD * surfCorrD ) / ( surfLipW * surfLipW ) ) * ( 0.012 / surfLipW );
      // Never at ground level: road paint and kerbs are not steel.
      float surfCorrAmt = surfOpen * surfLedge * surfAgeKill;
      vec3 surfOxide = mix( ${linearVec3(AGEING_COLOURS.oxideDark)}, ${linearVec3(AGEING_COLOURS.oxideBright)},
        clamp( surfMesoRaw * 1.3 - 0.15, 0.0, 1.0 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, ${linearVec3(AGEING_COLOURS.primer)}, surfTopLost * surfCorrAmt );
      diffuseColor.rgb = mix( diffuseColor.rgb, surfOxide, surfBare * surfCorrAmt );
      // The dark rim of the front, then the lifted paint margin ahead of it.
      diffuseColor.rgb *= 1.0 - 0.35 * surfLip * surfTopLost * surfCorrAmt;
      diffuseColor.rgb += 0.06 * surfLip * ( 1.0 - surfTopLost ) * surfCorrAmt;
      roughnessFactor = mix( roughnessFactor, 0.92, surfTopLost * surfCorrAmt );
      metalnessFactor = mix( metalnessFactor, 0.0, surfTopLost * surfCorrAmt );
      surfRust = surfCorrAmt;
    }

    if ( uSurfAge.x > 0.0 ) {
      // wear/09 + wear/16: run-off down open walls, darkest at its source.
      // The coordinate ACROSS the face (x on a face looking along X), so two
      // parallel walls 6 m or more apart draw different runs.
      float surfLane = floor( dot( surfAgeP.xz, vec2( surfAxisZ, 1.0 - surfAxisZ ) ) / 6.0 );
      float surfSign = step( 0.0, dot( vSurfNormalW.xz, vec2( surfAxisZ, 1.0 - surfAxisZ ) ) );
      float surfPitch = uSurfAgeSpan.x;
      vec2 surfRunZ = surfStreak( surfAgeP.z, surfAgeP.y, surfPitch, surfLane * 4.0 + surfSign * 2.0 );
      vec2 surfRunX = surfStreak( surfAgeP.x, surfAgeP.y, surfPitch, surfLane * 4.0 + surfSign * 2.0 + 1.0 );
      vec2 surfRun = mix( surfRunX, surfRunZ, surfAxisZ );
      // Run-off starts at ledges: from 1.2-2.2 m up. Below that the profiles
      // also reach sacks, drums, bollards and signs, and a blind A/B judge
      // found the streaks on those (2026-11-30, round 2).
      float surfRunAmt = uSurfAge.x * surfWall * surfOpen * surfAgeKill * smoothstep( 1.2, 2.2, surfHeight );
      // Steel that is rusting stains its run-off.
      vec3 surfRunTint = mix( uSurfGrime, ${linearVec3(AGEING_COLOURS.oxideBright)}, 0.55 * step( 0.001, surfRust ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, surfRunTint * 0.8, clamp( surfRun.x * surfRunAmt, 0.0, 0.6 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * ${linearVec3(AGEING_COLOURS.tideStain)},
        clamp( surfRun.y * surfRunAmt, 0.0, 0.5 ) );
      roughnessFactor = mix( roughnessFactor, 0.9, clamp( surfRun.x * surfRunAmt, 0.0, 0.6 ) );
    }

    if ( uSurfAge.y > 0.0 ) {
      // wear/06 + wear/16: rising damp. A tide that meanders along the wall,
      // the wet band below it darker, the dried front a thin ochre line, and
      // salt blooming patchily just under the front.
      float surfTide = uSurfAgeSpan.y * ( 0.7 + 0.6 * ( surfMacro + 0.5 ) )
        + 0.12 * uSurfAgeSpan.y * sin( surfAlong * 1.7 ) + 0.08 * ( surfMesoRaw - 0.5 );
      float surfWet = surfTide - surfHeight;
      float surfWetW = max( fwidth( surfWet ), 1e-4 );
      float surfSoak = smoothstep( -0.07, 0.28, surfWet );
      float surfRimW = max( 0.02, surfWetW * 0.75 );
      float surfRim = exp( -abs( surfWet ) / surfRimW ) * ( 0.02 / surfRimW );
      float surfSaltBand = exp( -pow( ( surfWet - 0.07 ) / 0.11, 2.0 ) );
      // Faint: at 0.55 the bloom left a pale smear on a grey bollard, the most
      // visible ageing defect in the third blind A/B round.
      float surfSalt = surfSaltBand * smoothstep( 0.42, 0.72, surfMesoRaw + 0.18 * surfMacro );
      float surfDampAmt = uSurfAge.y * surfWall * surfOpen * surfAgeKill * step( -0.05, surfHeight );
      // Salt blooms on masonry and render, not on bark, which the colour-blind
      // batcher also hands this profile: light substrates only.
      surfSalt *= smoothstep( 0.06, 0.18, dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );
      // Wet masonry is 30-40% darker; at 0.3 x 0.55 the band was judged
      // plausible but invisible at 1x (round 2).
      diffuseColor.rgb *= 1.0 - 0.6 * surfSoak * surfDampAmt;
      diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * ${linearVec3(AGEING_COLOURS.tideStain)},
        clamp( surfRim * surfDampAmt, 0.0, 0.7 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, ${linearVec3(AGEING_COLOURS.salt)}, 0.2 * surfSalt * surfDampAmt );
      roughnessFactor = clamp( roughnessFactor * ( 1.0 - 0.12 * surfSoak * surfDampAmt ), 0.04, 1.0 );
    }

    if ( uSurfAge.z > 0.0 ) {
      // wear/13: lichen on open tops - copings, sills, roofs - never on the
      // ground plane (surfLedge) and never on a wall face.
      float surfTopFace = smoothstep( 0.35, 0.8, vSurfNormalW.y );
      float surfLichenAmt = uSurfAge.z * surfTopFace * surfOpen * surfLedge * surfAgeKill;
      vec2 surfLp = surfAgeP.xz / uSurfAgeSpan.z;
      float surfColony = surfFbm( vec3( surfLp, 3.7 ) ) + 0.09 * ( surfMesoRaw - 0.5 );
      float surfColD = surfColony - ( 0.86 - 0.22 * uSurfAge.z );
      float surfColW = max( fwidth( surfColD ), 1e-4 );
      float surfThallus = smoothstep( -surfColW, surfColW, surfColD - 0.015 );
      float surfMargin = smoothstep( -surfColW, surfColW, surfColD + 0.02 ) * ( 1.0 - surfThallus );
      // Areoles 4 cm across: drawn only while a cell spans ~6 px, then their mean.
      vec2 surfAreoleP = surfAgeP.xz / 0.04;
      float surfAreoleFade = 1.0 - smoothstep( 0.08, 0.18, max( fwidth( surfAreoleP.x ), fwidth( surfAreoleP.y ) ) );
      vec2 surfCell = ( surfAreoleFade > 0.0 && surfThallus * surfLichenAmt > 0.0 )
        ? surfAreole( surfAreoleP )
        : vec2( 0.0, 0.5 );
      float surfCrack = mix( 0.85, smoothstep( 0.03, 0.14, surfCell.x ), surfAreoleFade );
      vec3 surfPlate = mix( ${linearVec3(AGEING_COLOURS.lichen)}, ${linearVec3(AGEING_COLOURS.lichenOrange)},
        step( 0.7, surfHash( floor( vec3( surfLp * 1.5, 2.0 ) ) ) ) );
      surfPlate *= 0.8 + 0.25 * mix( 0.5, surfCell.y, surfAreoleFade );
      diffuseColor.rgb = mix( diffuseColor.rgb, ${linearVec3(AGEING_COLOURS.prothallus)}, 0.8 * surfMargin * surfLichenAmt );
      diffuseColor.rgb = mix( diffuseColor.rgb, surfPlate * surfCrack + ${linearVec3(AGEING_COLOURS.prothallus)} * ( 1.0 - surfCrack ),
        surfThallus * surfLichenAmt );
      roughnessFactor = mix( roughnessFactor, 0.95, surfThallus * surfLichenAmt );
      metalnessFactor = mix( metalnessFactor, 0.0, surfThallus * surfLichenAmt );
    }
  }
`;
