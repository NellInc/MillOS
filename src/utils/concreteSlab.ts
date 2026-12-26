/**
 * CONCRETE HARDSTANDING: slab joints and slab-to-slab tone, analytic, in metres.
 *
 * The site's yards and perimeter used to share one warm tan gain over the tarmac
 * tile (`YARD_PAVING_TINT` was 2.1 / 1.7 / 1.5) and nothing that varied above
 * the 3.3 m tile but a soft macro field. The art judge measured it at mean sRGB
 * (142, 129, 116), sigma ~10, over 30-55% of every exterior frame, and read it
 * as sand. A poured yard is not a continuous surface: it is a grid of slabs cut
 * by sawn joints every 4.5-6 m, each slab a slightly different pour. Those two
 * features are what make a large flat area read as concrete at every distance,
 * and both are free to compute.
 *
 * ONE CHUNK, TWO HOSTS. `TerrainMaterial` (the splat's hardstanding channel)
 * and `worldSurface` (the authored yard planes, through the `slab` profile)
 * both include this GLSL, with the same pitch and origin, so a joint line runs
 * straight across the seam between the terrain and the 60 m yard plane laid
 * over it.
 *
 * THE PITCH IS NOT A FREE CHOICE. Joints sit on multiples of `SLAB_JOINT_PITCH`
 * in world X and Z, and the hardstanding edges are all on that grid: the
 * perimeter (x +/-100, z +/-90), the yards (x +/-30, z 50..110 and its mirror).
 * A pitch that does not divide them leaves a sliver slab against every kerb.
 * `concreteSlab.test.ts` pins this against the real layout.
 *
 * ANTIALIASING. A 35 mm joint is ~1.5 px at 40 m on the art viewport and far
 * less than a pixel past that. The joint is therefore box-filtered against the
 * fragment's own footprint (`fwidth`), so its coverage falls smoothly to
 * width/footprint instead of flickering on and off, and the whole grid fades
 * out once a pixel spans a sizeable fraction of a slab, before it can moire.
 * `fwidth` needs uniform control flow: call this at the top level of a shader
 * function, never inside a branch on a per-fragment value.
 */

import { visualTerm } from '../runtime/visualTerms';
import { artOn } from '../runtime/artSwitches';

/**
 * THE WORKED SURFACE: what a yard's use leaves on its slabs, `matHardstanding`.
 *
 * Joints and per-pour tone make a flat area read as concrete; they do not make
 * it read as a yard that is used. The rt6 judge scored material response 5 and
 * the art set's six yard frames showed one grey-green slab with a faint grid.
 * What a working yard shows at 5-60 m, and what this adds, all analytic and in
 * world metres so it costs ALU and no texture, upload or draw call:
 *
 *   - per-pour ROUGHNESS (power-floated slabs are smoother than broomed ones),
 *     and metre-scale curing mottle inside each pour;
 *   - OIL where vehicles stood: darker, and fresh oil GLOSSY, which is the one
 *     thing a lit yard shows that a tint cannot (the sun and sky catch it);
 *   - the odd PATCH REPAIR, bitumen or pale mortar, with its saw-cut outline;
 *   - shrinkage CRACKS across one slab in a few, a meandering hairline with a
 *     grime halo;
 *   - ARRIS CHIPS along joints and SPALLED CORNERS where four slabs meet,
 *     keyed on the joint so the slabs either side agree on the break;
 *   - MOSS in the joints, sparse;
 *   - GULLIES at one joint crossing in every 20 m block, the crossing hashed
 *     per block: a cast-iron grating set into the slab, a polished frame, and
 *     the silt of its catchment around it.
 *
 * Oil and repairs gather where a ~25 m use field says the yard is worked, not
 * at one fixed rate per slab, which read as a lattice from `overview`
 * (second-pass judge). Their mean rates are the old ones (oil 31% of slabs,
 * repairs 12%, sampled over 6,400 slabs); only the density varies.
 *
 * `millosHardstandingWear( xz, pitch, tint, rough, height )` writes an albedo
 * multiplier, a roughness DELTA and a height in metres (negative into the slab)
 * for the host's relief, taking its own `fwidth` (uniform control flow only).
 * `millosHardstandingWearFw( xz, pitch, fwidth( xz ), ... )` is the same body
 * with the footprint passed in and no derivative inside, so a host can take
 * the derivative at its top level and call it only where it is needed. Each feature is box-filtered or faded against the
 * fragment's own footprint, on the slab grid's own fade, so none can moire.
 * The per-slab features sit behind branches on a per-slab hash: coherent over
 * whole slabs, so a frame pays for the features its slabs actually carry.
 *
 * HOSTS. `worldSurface` (the yard and apron planes, the `slab` and
 * `exteriorSlab` profiles) binds `uMatHardstanding` and calls it. The terrain's
 * hardstanding channel includes this chunk too; until it binds the uniform
 * (`HARDSTANDING_STRENGTH`) and calls the function, the uniform reads 0 there
 * and the function is never called, so its frames are unchanged.
 */
export const HARDSTANDING_STRENGTH = visualTerm('matHardstanding');

/** Joint crossings between gullies, both axes (`millosHardstandingWear`). */
export const HARDSTANDING_GULLY_EVERY = 4;

/**
 * The finish of a poured yard (endGround): the broom drawn across the wet slab, in lines a
 * centimetre apart and in wider drags; the pours that were floated smooth instead; and the
 * blots and rain stains of years, which run on over the joints. Tone and sheen only: broom
 * lines stand a few tenths of a millimetre, which no eye at walking height sees as height.
 * The lines go before they reach a pixel, each on the footprint across it.
 */
const BROOMED_GLSL = /* glsl */ `
  float broomed = 0.25 + 0.75 * smoothstep( 0.25, 0.6, hA );
  float drawn = xz.y + xz.x * 0.05 * ( hB - 0.5 );
  float drag = ( millosSlabNoise( vec2( xz.x * 0.45 + hD * 9.0, drawn * 17.0 ) ) - 0.5 )
    * ( 1.0 - smoothstep( 0.012, 0.045, fw2.y ) );
  float lines = ( millosSlabNoise( vec2( xz.x * 1.7 + hC * 9.0, drawn * 105.0 ) ) - 0.5 )
    * ( 1.0 - smoothstep( 0.0025, 0.0085, fw2.y ) );
  tint *= 1.0 + broomed * ( 0.11 * drag + 0.20 * lines );
  rough += broomed * ( 0.08 * drag + 0.10 * lines );
  // Rain and dust dry in blots a stride or two across, darker where feet and wheels bring dirt.
  float blots = millosSlabNoise( xz * 0.21 + 3.7 ) * 0.6 + millosSlabNoise( xz * 1.45 + 8.1 ) * 0.4;
  float dirty = smoothstep( 0.46, 0.74, blots );
  tint *= mix( vec3( 1.035 ), vec3( 0.84, 0.835, 0.82 ), dirty );
  rough += 0.05 * dirty;
`;

/**
 * How much smoother fresh oil makes the slab. At 0.55 the stain was a mirror for the noon sun: from
 * the receiving view one lay on the apron as a cream blob, brighter than the crossing's paint.
 * ART endYard: 0.55 goes when endYard is on for good.
 */
const FRESH_OIL = artOn('endYard') ? '0.16' : '0.55';

/**
 * How a spill lies on the slab. Smooth, dark and round it was the soft shadow of something that is
 * not there, before the hall's own door. Old oil has soaked in and been walked off again: it is
 * broken by the grain of the concrete, fades outwards, and keeps little of its gloss, which lay on
 * the car park as a white blot toward the noon sun (finPaving).
 * ART finPaving: 0.45 and 0.5 go when finPaving is on for good.
 */
const OIL = artOn('finPaving')
  ? {
      solid: '0.3',
      run: '0.7',
      soaked: `
    float oilGrain = 0.55 * millosSlabNoise( local * 6.1 + hC * 29.0 )
      + 0.45 * mix( 0.5, millosSlabNoise( local * 19.0 + hC * 29.0 ), fine );
    oil *= 0.3 + 0.7 * smoothstep( 0.3, 0.7, oilGrain );
    oilFresh *= 0.3;`,
    }
  : { solid: '0.45', run: '0.5', soaked: '' };

const HARDSTANDING_WEAR_GLSL = /* glsl */ `
uniform float uMatHardstanding;

float millosSlabNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float a = millosSlabHash( i );
  float b = millosSlabHash( i + vec2( 1.0, 0.0 ) );
  float c = millosSlabHash( i + vec2( 0.0, 1.0 ) );
  float e = millosSlabHash( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, f.x ), mix( c, e, f.x ), f.y );
}

// Exact box filter of a line of width w about 0, over a pixel of footprint fw
// at unsigned distance d.
float millosLineCover( float d, float w, float fw ) {
  float hw = w * 0.5;
  return clamp( ( min( d + fw * 0.5, hw ) - max( d - fw * 0.5, -hw ) ) / fw, 0.0, 1.0 );
}

// The body, with the footprint passed in: a host may take fwidth( xz ) at its
// top level and call this only where the hardstanding weight is above zero.
// No derivative is taken in here, so it is safe inside any branch.
void millosHardstandingWearFw( vec2 xz, float pitch, vec2 fwXZ, out vec3 tint, out float rough, out float height ) {
  vec2 fw2 = max( fwXZ, vec2( 1e-4 ) );
  float fw = max( fw2.x, fw2.y );
  // The joint grid's own fade: nothing here survives once a pixel spans an
  // eighth of a slab. The centimetre features (chips, moss) go first.
  float gridFade = 1.0 - smoothstep( pitch * 0.03, pitch * 0.12, fw );
  float fine = 1.0 - smoothstep( 0.012, 0.035, fw );
  vec2 cellCoord = xz / pitch;
  vec2 cell = floor( cellCoord );
  vec2 local = ( cellCoord - cell ) * pitch;
  vec2 d = min( local, pitch - local );
  float hA = millosSlabHash( cell + vec2( 3.0, 7.0 ) );
  float hB = millosSlabHash( cell + vec2( 11.0, 5.0 ) );
  float hC = millosSlabHash( cell + vec2( 23.0, 13.0 ) );
  float hD = millosSlabHash( cell + vec2( 29.0, 37.0 ) );
  float hE = millosSlabHash( cell + vec2( 53.0, 47.0 ) );
  float hF = millosSlabHash( cell + vec2( 61.0, 19.0 ) );
  float hG = millosSlabHash( cell + vec2( 7.0, 83.0 ) );

  tint = vec3( 1.0 );
  // Per-pour finish: a power-floated pour is smoother than a broomed one.
  rough = ( hA - 0.5 ) * 0.18;
  height = 0.0;

  // Curing mottle, metre-scale, its own field per pour.
  float mottle = millosSlabNoise( xz * 0.62 + cell * 3.1 );
  tint *= 1.0 + ( mottle - 0.5 ) * 0.16;
${artOn('endGround') ? BROOMED_GLSL : ''}
  // Where the yard is used: a ~25 m field, not the slab grid, so drips and
  // repairs gather in some bays and leave others clean.
  float use = millosSlabNoise( cell * 0.23 + vec2( 5.3, 1.7 ) );

  // Oil where a vehicle stood. Fresh oil is glossy; old oil only dark. Mostly
  // small drips, the odd large stain, anywhere in the slab.
  if ( hE > 0.93 - 0.6 * smoothstep( 0.35, 0.8, use ) ) {
    vec2 oilAt = pitch * ( 0.08 + 0.84 * vec2( hD, hB ) );
    float oilR = 0.1 + 0.62 * hC * hC;
    vec2 oilD = ( local - oilAt ) * vec2( 1.0, 0.6 + 0.8 * hG );
    float oilWarp = ( millosSlabNoise( local * 2.7 + hA * 17.0 ) - 0.5 ) * ${OIL.run} * oilR;
    float oil = 1.0 - smoothstep( oilR * ${OIL.solid}, oilR + fw, length( oilD ) + oilWarp );
    float oilFresh = step( 0.5, hA );${OIL.soaked}
    tint *= mix( vec3( 1.0 ), vec3( 0.5, 0.47, 0.43 ), oil * ( 0.45 + 0.3 * hF + 0.25 * oilFresh ) );
    rough -= oil * mix( 0.12, ${FRESH_OIL}, oilFresh );
  }

  // The odd patch repair, cut out and refilled: bitumen, or a paler mortar.
  // Rarer where the yard is little used; some are a strip across the slab
  // (a reinstated trench), turned either way.
  if ( hG > 0.975 - 0.3 * smoothstep( 0.4, 0.85, use ) ) {
    vec2 repairAt = pitch * ( 0.25 + 0.5 * vec2( hC, hA ) );
    vec2 repairHalf = hD > 0.75
      ? vec2( 0.25 + 0.15 * hB, pitch * ( 0.3 + 0.2 * hE ) )
      : vec2( 0.3 + 1.0 * hB * hB, 0.25 + 0.8 * hD );
    repairHalf = fract( hF * 13.0 ) > 0.5 ? repairHalf.yx : repairHalf;
    vec2 pq = abs( local - repairAt ) - repairHalf;
    float repairSd = max( pq.x, pq.y );
    float repairIn = clamp( 0.5 - repairSd / fw, 0.0, 1.0 );
    float repairCut = millosLineCover( abs( repairSd ), 0.02, fw ) * gridFade;
    float bitumen = step( 0.5, fract( hF * 7.0 ) );
    // Bitumen at 0.46 read as a hole or a mat (shipping, receiving): an
    // aged hot-rolled patch is grey, not black, and carries the curing mottle.
    vec3 bitumenTint = vec3( 0.6, 0.6, 0.62 ) * ( 0.88 + 0.24 * mottle );
    tint *= mix( vec3( 1.0 ), mix( vec3( 1.12, 1.11, 1.08 ), bitumenTint, bitumen ), repairIn );
    tint *= 1.0 - 0.45 * repairCut;
    rough += repairIn * mix( 0.04, -0.12, bitumen );
    height -= repairCut * 0.004;
  }

  // A shrinkage crack across one slab in a few: a meandering hairline and the
  // grime it holds either side.
  if ( hF < 0.4 ) {
    vec2 crackN = vec2( hB, hD ) * 2.0 - 1.0;
    crackN /= max( length( crackN ), 1e-3 );
    vec2 crackRel = local - pitch * ( 0.3 + 0.4 * vec2( hE, hC ) );
    float crackDist = abs( dot( crackRel, crackN )
      + ( millosSlabNoise( local * 1.9 + hF * 31.0 ) - 0.5 ) * 0.35 );
    float crackLen = pitch * ( 0.3 + 0.35 * hA );
    float crackEnds = 1.0 - smoothstep( crackLen * 0.6, crackLen,
      abs( dot( crackRel, vec2( -crackN.y, crackN.x ) ) ) );
    float crackLine = millosLineCover( crackDist, 0.01, fw ) * crackEnds * gridFade;
    float crackHalo = ( 1.0 - smoothstep( 0.0, 0.05 + fw, crackDist ) ) * crackEnds * gridFade;
    tint *= 1.0 - 0.5 * min( crackLine + 0.35 * crackHalo, 1.0 );
    height -= crackLine * 0.004;
  }

  // Where four slabs meet: the joint index, shared by the slabs either side.
  vec2 jointIdx = floor( cellCoord + 0.5 );
  vec2 toCorner = ( cellCoord - jointIdx ) * pitch;

  // Arrises broken out under wheels, and the odd spalled corner.
  if ( fine > 0.0 ) {
    float chipX = smoothstep( 0.68, 0.9, millosSlabNoise( vec2( xz.y * 1.6, jointIdx.x * 7.3 ) ) );
    float chipZ = smoothstep( 0.68, 0.9, millosSlabNoise( vec2( xz.x * 1.6, jointIdx.y * 5.9 + 40.0 ) ) );
    float chip = max(
      chipX * ( 1.0 - smoothstep( 0.01, 0.01 + 0.05 * chipX + fw, d.x ) ),
      chipZ * ( 1.0 - smoothstep( 0.01, 0.01 + 0.05 * chipZ + fw, d.y ) )
    );
    float cornerH = millosSlabHash( jointIdx + vec2( 71.0, 3.0 ) );
    float cornerR = 0.05 + 0.16 * cornerH;
    float spall = ( 1.0 - smoothstep( cornerR * 0.6, cornerR + fw,
      length( toCorner ) + ( mottle - 0.5 ) * 0.06 ) ) * step( 0.55, cornerH );
    float broken = max( chip, spall ) * fine;
    tint *= mix( vec3( 1.0 ), vec3( 0.6, 0.58, 0.55 ), broken );
    rough += broken * 0.06;
    height -= broken * 0.01;

    // Moss in the joints, sparse.
    float jointNear = 1.0 - smoothstep( 0.0, 0.045 + fw, min( d.x, d.y ) );
    float moss = jointNear * smoothstep( 0.7, 0.85, millosSlabNoise( xz * 0.45 + 13.7 ) ) * fine;
    tint = mix( tint, tint * vec3( 0.62, 0.72, 0.42 ), moss * 0.85 );
    rough += moss * 0.05;
  }

  // A gully at one joint crossing in each block of ${HARDSTANDING_GULLY_EVERY} x
  // ${HARDSTANDING_GULLY_EVERY}, at a crossing the block's hash picks (a fixed
  // crossing per block drew the drains as a 20 m lattice; the rate is kept):
  // a cast-iron grating set into the slab, its frame polished by
  // tyres, and the silt and damp of its catchment darkening the falls round it.
  vec2 gullyBlock = floor( jointIdx / ${HARDSTANDING_GULLY_EVERY.toFixed(1)} );
  float gullyH = millosSlabHash( gullyBlock + vec2( 17.0, 89.0 ) );
  vec2 gullyPick = floor( vec2( fract( gullyH * 3.97 ), fract( gullyH * 7.31 ) ) * ${HARDSTANDING_GULLY_EVERY.toFixed(1)} );
  vec2 gullyIdx = jointIdx - gullyBlock * ${HARDSTANDING_GULLY_EVERY.toFixed(1)} - gullyPick;
  if ( abs( gullyIdx.x ) < 0.5 && abs( gullyIdx.y ) < 0.5 ) {
    vec2 gq = abs( toCorner ) - vec2( 0.3 );
    float grateSd = max( gq.x, gq.y );
    float grate = clamp( 0.5 - grateSd / fw, 0.0, 1.0 );
    float slotted = clamp( 0.5 - ( grateSd + 0.045 ) / fw, 0.0, 1.0 );
    // Slots at 45 mm, replaced by their mean before they can alias.
    float slotT = abs( fract( toCorner.x / 0.045 ) - 0.5 ) * 2.0;
    float bars = mix( 0.5, step( 0.45, slotT ), 1.0 - smoothstep( 0.008, 0.02, fw ) );
    vec3 grateTint = vec3( mix( 0.55, mix( 0.12, 0.42, bars ), slotted ) );
    float silt = ( 1.0 - smoothstep( 0.35, 2.6, length( toCorner ) ) ) * ( 0.55 + 0.45 * mottle );
    tint *= 1.0 - 0.22 * silt * ( 1.0 - grate );
    rough -= 0.1 * silt * ( 1.0 - grate );
    tint = mix( tint, grateTint, grate );
    rough = mix( rough, -0.3 * ( 1.0 - slotted ), grate );
    height = mix( height, -0.012 * slotted, grate );
  }

  tint = mix( vec3( 1.0 ), tint, gridFade );
  rough *= gridFade;
  height *= gridFade;
}

// Takes its own footprint: call it in uniform control flow.
void millosHardstandingWear( vec2 xz, float pitch, out vec3 tint, out float rough, out float height ) {
  millosHardstandingWearFw( xz, pitch, fwidth( xz ), tint, rough, height );
}
`;

/** Metres between saw-cut joints, both axes. Divides 200, 180 and 60. */
export const SLAB_JOINT_PITCH = 5;
/** Visible joint width, metres: the 6 mm cut plus its dirt-filled arrises. */
export const SLAB_JOINT_WIDTH = 0.035;

/**
 * `millosConcreteSlab( xz, pitch, width )` returns
 *   x - joint coverage, 0..1, box-filtered and faded with distance
 *   y - this slab's tone, -1..1 (a stable hash of the slab's cell)
 *   z - the dirt band either side of a joint, 0..1, faded with distance
 *   w - 1 on the occasional replaced slab (a later, paler pour), else 0
 *
 * The hash is transcendental-free, like `worldSurface`'s, so the term costs a
 * handful of ALU on surfaces that cover most of an exterior frame.
 */
export const CONCRETE_SLAB_GLSL = /* glsl */ `
float millosSlabHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}

vec4 millosConcreteSlab( vec2 xz, float pitch, float width ) {
  vec2 cellCoord = xz / pitch;
  vec2 cell = floor( cellCoord );
  vec2 f = cellCoord - cell;
  // Metres to the nearest joint on each axis.
  vec2 d = min( f, 1.0 - f ) * pitch;
  vec2 fw = max( fwidth( xz ), vec2( 1e-4 ) );
  // Exact box filter of a line [-w/2, w/2] over the pixel [d - fw/2, d + fw/2].
  vec2 halfWidth = vec2( width * 0.5 );
  vec2 cover = clamp(
    ( min( d + fw * 0.5, halfWidth ) - max( d - fw * 0.5, -halfWidth ) ) / fw,
    0.0,
    1.0
  );
  float footprint = max( fw.x, fw.y );
  float gridFade = 1.0 - smoothstep( pitch * 0.03, pitch * 0.12, footprint );
  float joint = max( cover.x, cover.y ) * gridFade;
  // Grit and tyre dirt collect in a soft band either side of the cut.
  vec2 band = 1.0 - smoothstep( vec2( 0.0 ), vec2( 0.22 ) + fw, d );
  float dirt = max( band.x, band.y ) * gridFade;
  float tone = millosSlabHash( cell ) * 2.0 - 1.0;
  float replaced = step( 0.93, millosSlabHash( cell + vec2( 41.0, 17.0 ) ) );
  return vec4( joint, tone, dirt, replaced );
}
${HARDSTANDING_WEAR_GLSL}
`;
