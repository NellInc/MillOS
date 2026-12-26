/**
 * How a wide field is lit (E7). A crop seen across a valley is not stalks: it
 * is one soft surface, uneven at a hand and at a stride, combed by the drill,
 * crossed by the sprayer's wheel marks, and silvered where the wind lays it.
 * All of that is worked out in metres on the ground, and each part leaves as it
 * gets finer than a pixel, so nothing tiles and nothing crawls.
 */
import * as THREE from 'three';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { artOn } from '../../runtime/artSwitches';
import { bindGust, GUST_GLSL } from '../../shaders/gustField';
import { injectCloudShadow } from '../../shaders/skyClouds';
import { WIND_UNIFORMS } from '../scenery/WindDriver';
import { FOOT, FOOT_UV, SHEET_UV } from './wideWheatGeometry';
import { EVENING_KEY, standingLight, strawSky } from './wheatMaterial';
import { UNDERFOOT } from './underfoot';
import { WHEAT_NOISE } from './wheatNoise';
import { topsUv, WHEAT_CUTOFF, wheatAtlas } from './wheatAtlas';

/** The season, written by `WideWheat`. */
export const WIDE_SEASON = {
  /** Height of the crop as a share of the ripe one, then how far it is stubble, and ploughed. */
  uWideCrop: { value: new THREE.Vector3(1, 0, 0) },
  /** The first corner of a field to turn, and the last. */
  uWideEarly: { value: new THREE.Color() },
  uWideLate: { value: new THREE.Color() },
};
/** A walker by the crop: world x and z, and how far the sheet sinks round them for real stalks, 0 to 1. */
export const WIDE_EYE = { uWideEye: { value: new THREE.Vector3() } };
/** Where the sheet has sunk all the way, and where it is back up, metres from the walker. */
export const SUNK = [10, 17] as const;
/** Height of the ears over the ground in a ripe crop, metres. */
export const EARS = 0.88;
/** Lifts the painted straw to what the farm's plots show from the same height. */
const SUNLIT = 1.42;

/** ART E6: the first of each pair goes when E6 is on for good. */
const GUSTS = artOn('E6');
const SWAY = GUSTS
  ? 'float wideSway = 1.35 * millosGustAt( ( modelMatrix * vec4( position, 1.0 ) ).xz );'
  : `float widePhase = position.x * 0.35 + position.z * 0.27;
  float wideSway = sin( uWindTime * 0.9 + widePhase ) * 0.65
    + sin( uWindTime * 2.3 + widePhase * 1.7 ) * 0.25
    + sin( uWindTime * 5.1 + widePhase * 3.1 ) * 0.10;`;
const GUST_LIGHT = GUSTS
  ? `float gust = millosGustAt( at + 1.6 * vec2( broad.x - 0.5, patchy.x - 0.5 ) );
    light *= 1.0 + 1.5 * ( gust - 0.35 ) * min( 0.32 + uWindStrength, 0.64 ) * uWideCrop.x;`
  : `float phase = at.x * 0.35 + at.y * 0.27 + 5.0 * broad.x + 2.2 * patchy.x;
    float gust = sin( uWindTime * 0.9 + phase ) * 0.65 + sin( uWindTime * 2.3 + phase * 1.7 ) * 0.25;
    light *= 1.0 + 0.5 * gust * uWindStrength * uWideCrop.x;`;

const VERTEX = /* glsl */ `
  float wideRise = aCrop.x;
  bool wideCard = uv.x >= 0.0;
  // The sheet lies on the ground when nothing stands and the rim goes under it.
  // Round a walker it goes down among the stalks of WideWheatNear.tsx.
  vWideSunk = wideCard ? 0.0 : uWideEye.z * ( 1.0 - smoothstep( ${SUNK[0].toFixed(1)}, ${SUNK[1].toFixed(1)}, distance( position.xz, uWideEye.xy ) ) );
  wideRise *= 1.0 - 0.7 * vWideSunk;
  // Until the new crop closes over its soil the sheet is that soil.
  if ( ! wideCard ) wideRise *= smoothstep( 0.12, 0.34, uWideCrop.x );
  transformed.y += wideRise * uWideCrop.x * ${EARS.toFixed(2)} + ( uv.x == ${SHEET_UV.toFixed(1)} ? 0.07 : uv.x == ${FOOT_UV.toFixed(1)} ? 0.02 : 0.0 );
  if ( wideCard && uWideCrop.x < 0.06 ) transformed.y -= 2.0;
  ${SWAY}
  transformed.xz += uWindDir * wideSway * uWindStrength * 0.5 * wideRise * wideRise * uWideCrop.x;
  vWideCrop = aCrop;
  vWideLight = aLight;
  vWideAt = position.xz;`;

/**
 * endFarm: the ears where a pixel is long and thin (the field seen along the ground). They are
 * weighed at four places down its length, so what is left of them still stands side by side.
 */
const LEVEL = artOn('endFarm');
const SEEN_FAR = /* glsl */ `
    vec2 longSide = length( stepX ) > length( stepY ) ? stepX : stepY;
    float thin = min( length( stepX ), length( stepY ) );
    float farEars = smoothstep( 0.04, 0.12, fp ) * ( 1.0 - smoothstep( 0.05, 0.17, thin ) ) * ( 1.0 - aloft );
    if ( farEars > 0.0 ) {
      float ears = 0.0;
      for ( int k = 0; k < 4; k ++ ) {
        vec2 one = at + longSide * ( float( k ) * 0.25 - 0.375 );
        ears += wideNoise( one / 0.1 + 51.0 ).x + 0.7 * wideNoise( one / 0.34 + 9.0 ).x;
      }
      light += farEars * 0.95 * ( ears * 0.25 / 1.7 - 0.5 );
    }`;

/** Past the rim of a card thinner than a pixel what is read is no colour: a white speck on the field's edge. */
const SOUND = /* glsl */ `
  diffuseColor.rgb = clamp( diffuseColor.rgb, vec3( 0.01 ), vec3( 0.9 ) );
  wideTilt = clamp( wideTilt, vec2( -0.6 ), vec2( 0.6 ) );`;

const SURFACE = /* glsl */ `
  float wideKind = vMapUv.x;
  vec2 at = vWideAt;
  // Metres of ground under one pixel, along its longer side and its shorter.
  vec2 stepX = dFdx( at ), stepY = dFdy( at );
  float fp = max( length( stepX ), length( stepY ) );
  // Rows and lanes of a field seen along the ground go by the pixel's middling side.
  float fr = ${LEVEL ? 'mix( fp, sqrt( fp * min( length( stepX ), length( stepY ) ) ), 0.7 - 0.7 * smoothstep( 22.0, 70.0, length( vViewPosition ) ) )' : 'fp'};
  vec3 broad = wideNoise( at / 23.0 + 7.0 ), patchy = wideNoise( at / 8.5 + 31.0 );
  float lateness = clamp( 0.5 + 1.1 * ( broad.x - 0.5 ) + 0.55 * ( patchy.x - 0.5 ), 0.0, 1.0 );
  vec3 tone = mix( uWideEarly, uWideLate, lateness ) * ${SUNLIT.toFixed(2)};
  // From the air the edge's stalks, shade and litter run together.
  float aloft = smoothstep( 22.0, 70.0, length( vViewPosition ) );
  // How far the soil shows: all of it from harvest until the new crop closes over it.
  float bare = 1.0 - smoothstep( 0.12, 0.34, uWideCrop.x );
  if ( wideKind >= 0.0 ) {
    vec4 sheaf = texture2D( map, vMapUv );
    diffuseColor.a = sheaf.a;
    diffuseColor.rgb = tone * mix( sheaf.rgb * vWideLight, uWideTops * ( 0.62 + 0.34 * vWideCrop.x ), 0.75 * aloft );
  } else if ( wideKind < -4.0 ) {
    // The face behind the sheaves: straw on straw, going into the dark.
    float stalk = wideNoise( vec2( vWideLight / 0.013, vWideCrop.x * 3.0 ) ).x * 0.6 + wideNoise( vec2( vWideLight / 0.05, 1.0 + vWideCrop.x ) ).x * 0.4;
    diffuseColor.rgb = tone * uWideTops * ( 0.24 + 0.95 * vWideCrop.x * vWideCrop.x ) * ( 1.0 - 0.5 * vWideSunk + 0.5 * aloft ) * ( 0.45 + 1.1 * mix( 0.5, stalk, 1.0 - smoothstep( 0.02, 0.08, fp ) ) );
    // Its top is a line of separate ears.
    diffuseColor.a = 1.0 - step( 0.42 + 0.34 * wideNoise( vec2( vWideLight / 0.09, 2.5 ) ).x, vWideCrop.x );
    if ( uWideCrop.x < 0.25 ) diffuseColor.a = 0.0;
  } else if ( wideKind < -2.0 ) {
    // The foot of the crop: shaded litter under the rim, then dry grass that frays into the lawn.
    float past = -vWideCrop.y;
    float tuft = wideNoise( at / 0.10 ).x * 0.4 + wideNoise( at / vec2( 0.034, 0.016 ) ).x * 0.6;
    float blade = wideNoise( at / vec2( 0.012, 0.05 ) ).x;
    float reach = past / ${FOOT.out.toFixed(2)} + ( tuft - 0.5 ) * 1.3 + ( patchy.x - 0.5 ) * 0.5 + 0.3 * aloft;
    diffuseColor.a = 1.0 - step( 0.5, reach );
    vec3 litter = mix( vec3( 0.16, 0.115, 0.06 ), vec3( 0.44, 0.33, 0.165 ), smoothstep( 0.4, 0.7, tuft ) );
    diffuseColor.rgb = mix( litter, vec3( 0.215, 0.19, 0.075 ), smoothstep( 0.05, 0.45, reach ) );
    diffuseColor.rgb *= mix( mix( 0.4, 0.9, max( aloft, bare ) ), 1.0, smoothstep( -0.05, 0.35, past ) ) * mix( 1.0, 0.7 + 0.6 * blade, 1.0 - smoothstep( 0.006, 0.02, fp ) );
  } else {
    float inside = vWideCrop.y, across = vWideCrop.z, along = vWideCrop.w;
    // Ears, clumps of them, and the lie of the land, each while it can be seen.
    vec2 combed = vec2( across, along * 0.62 );
    float seeEar = 1.0 - smoothstep( 0.025, 0.09, fp ), seeClump = 1.0 - smoothstep( 0.1, 0.42, fr ),
      seeStride = 1.0 - smoothstep( 0.5, 1.8, fp );
    vec3 ear = seeEar > 0.0 ? wideNoise( combed / 0.052 ) : vec3( 0.5, 0.0, 0.0 );
    vec3 clump = seeClump > 0.0 ? wideNoise( combed / 0.24 + 3.0 ) : vec3( 0.5, 0.0, 0.0 );
    vec3 hand = seeClump > 0.0 ? wideNoise( at / 0.62 + 17.0 ) : vec3( 0.5, 0.0, 0.0 );
    vec3 stride = wideNoise( at / 2.4 + 11.0 );
    // The drill's own rows, a hand apart and a stride apart, long and never quite even.
    float seeRow = 1.0 - smoothstep( 0.12, 0.34, fr ), seeLane = 1.0 - smoothstep( 0.45, 1.3, fr );
    float row = seeRow > 0.0 ? wideNoise( vec2( across / 0.34, along / 4.6 ) ).x : 0.5;
    float lane = wideNoise( vec2( across / 1.15 + 5.0, along / 19.0 ) ).x;
    float bout = wideHash( vec2( floor( across / 3.0 ), 5.0 ) );
    // Laid flat by last month's rain, in a few long tongues.
    float laid = smoothstep( 0.63, 0.74, patchy.x * 0.7 + broad.x * 0.3 ) * smoothstep( 1.5, 4.0, inside );
    float light = 0.93
      + seeEar * 0.42 * ( ear.x - 0.5 )
      + seeClump * ( 0.34 * ( clump.x - 0.5 ) + 0.16 * ( hand.x - 0.5 ) )
      + seeRow * 0.42 * ( row - 0.5 ) + seeLane * 0.24 * ( lane - 0.5 )
      + seeStride * 0.08 * ( stride.x - 0.5 )
      + 0.11 * ( bout - 0.5 ) + 0.07 * ( patchy.x - 0.5 );
    light *= 1.0 + 0.1 * laid;${LEVEL ? SEEN_FAR : ''}
    // Close to, real ears stand over this sheet (WideWheatNear.tsx), and it is the shade between them.
    light *= 1.0 - 0.58 * vWideSunk;
    // The wind: a long front that breaks up as it crosses.
    ${GUST_LIGHT}
    vec3 crop = tone * uWideTops * light;
    // The sprayer's wheels, nine metres between passes, a hand wide and a hand deep.
    float weave = 0.5 * ( stride.x - 0.5 );
    float pass = abs( mod( across + 4.5, 9.0 ) - 4.5 );
    float soft = max( 0.06, fp * 0.7 );
    float wheel = 1.0 - smoothstep( 0.13, 0.13 + soft, abs( pass - 0.9 ) );
    wheel *= min( 1.0, 0.26 / max( 0.26, fp ) ) * ( 0.62 + 0.3 * hand.x ) * smoothstep( 0.4, 1.6, inside );
    crop = mix( crop, crop * vec3( 0.40, 0.36, 0.30 ), wheel );
    // New growth does not cover its soil.
    vec3 bed = vec3( 0.185, 0.122, 0.072 ) * ( 0.7 + 0.5 * stride.x + 0.3 * hand.x * seeClump );
    // The drills of PATCH (wheatPlants.ts), so painted rows run on from planted ones.
    float drill = 0.5 - 0.5 * cos( across * 33.5103 );
    float seeDrill = 1.0 - smoothstep( 0.03, 0.09, fp );
    crop = mix( bed, crop, smoothstep( 0.0, 0.3, uWideCrop.x ) * mix( 1.0, drill, seeDrill * ( 1.0 - smoothstep( 0.15, 0.4, uWideCrop.x ) ) ) );
    // Stubble: pale rows, and the combine's broad passes turned one way and back.
    float swath = 0.5 + 0.5 * sin( across * 0.8378 + 0.5 * weave );
    float strewn = seeRow > 0.0 ? wideNoise( vec2( across / 0.19 + 0.5, along / 0.9 ) ).x * 0.6 + wideNoise( at / 0.31 + 23.0 ).x * 0.4 : 0.5;
    // Beyond the last cut straws a slope is seen long and thin: this grain goes by the pixel's middling side.
    float fm = sqrt( fp * min( length( stepX ), length( stepY ) ) );
    float grain = ( wideNoise( at / 0.42 + 41.0 ).x - 0.5 ) * ( 1.0 - smoothstep( 0.12, 0.42, fm ) )
      + ( wideNoise( at / 0.17 + 13.0 ).x - 0.5 ) * ( 1.0 - smoothstep( 0.05, 0.17, fm ) );
    float straw = 0.52 + 0.16 * ( swath - 0.5 ) + 0.3 * ( stride.x - 0.5 ) + 0.4 * ( patchy.x - 0.5 ) + 0.85 * grain
      + seeRow * 1.3 * ( strewn - 0.5 ) + seeDrill * 0.7 * ( drill - 0.5 );
    vec3 stubble = mix( vec3( 0.215, 0.148, 0.082 ), vec3( 0.55, 0.415, 0.215 ), clamp( straw, 0.0, 1.0 ) )
      * ( 0.94 + 0.12 * smoothstep( 0.3, 0.7, swath ) );
    // Plough: slices turned over, light on one shoulder.
    float slice = sin( ( across + 0.4 * weave ) * 17.0 );
    vec3 furrow = vec3( 0.108, 0.069, 0.040 ) * ( 0.85 + 0.45 * slice * ( 1.0 - smoothstep( 0.08, 0.2, fp ) ) + 0.5 * ( stride.x - 0.5 ) + 0.6 * ( patchy.x - 0.5 ) );
    diffuseColor.rgb = mix( mix( crop, stubble, uWideCrop.y ), furrow, uWideCrop.z );
    if ( bare > 0.0 ) {
      diffuseColor.rgb *= 1.0 + 0.5 * bare * grain;
      vec2 soilAt = vec2( across, along );
      float soilPixel = fp, underfoot = bare * ( 1.0 - smoothstep( 0.008, 0.04, fp ) );
      float grit = 0.5, strawy = uWideCrop.y * ( 1.0 - uWideCrop.z );
      ${UNDERFOOT}
    }
    // The last stalks stand apart, so the edge is never a line, nor is the edge of the soil.
    float strays = wideNoise( at / 0.13 ).x * wideNoise( at / 0.55 + 6.0 ).x;
    diffuseColor.a = step( 0.36 + strays * mix( 0.6 * uWideCrop.x, 0.72, bare ), inside );
    // Lean the light with the same shapes, so a low sun rakes them.
    float standing = uWideCrop.x * ( 1.0 - uWideCrop.y );
    // Soil lies level: only a crop has a top to roll.
    wideTilt = standing * ( seeStride * 0.12 * stride.yz + 0.22 * seeClump * hand.yz )
      + ( 0.12 * patchy.yz * ( 0.4 + standing ) + 0.12 * broad.yz ) * mix( 1.0, 0.12, bare );
  }${LEVEL ? SOUND : ''}`;

let field: THREE.MeshLambertMaterial | undefined;

/** Mean linear colour of the painted tops, so a field and a plot are one gold. */
function topsMean(atlas: THREE.DataTexture): THREE.Vector3 {
  const { data, width, height } = atlas.image as {
    data: Uint8Array;
    width: number;
    height: number;
  };
  const [u0, v0] = topsUv(0, 0),
    [u1, v1] = topsUv(1, 1);
  const sum = new THREE.Vector3(),
    texel = new THREE.Color();
  let n = 0;
  for (let y = Math.ceil(v0 * height); y < v1 * height; y++)
    for (let x = Math.ceil(u0 * width); x < u1 * width; x++, n++) {
      const i = (y * width + x) * 4;
      texel.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace);
      sum.x += texel.r;
      sum.y += texel.g;
      sum.z += texel.b;
    }
  return sum.divideScalar(Math.max(1, n));
}

export function wideWheatMaterial(): THREE.MeshLambertMaterial {
  if (field) return field;
  const atlas = wheatAtlas();
  const material = new THREE.MeshLambertMaterial({
    name: 'wide-wheat',
    map: atlas,
    alphaTest: WHEAT_CUTOFF,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.exteriorTop.factor,
    polygonOffsetUnits: POLYGON_OFFSET.exteriorTop.units,
  });
  const tops = { value: topsMean(atlas) };
  material.onBeforeCompile = (shader) => {
    injectCloudShadow(shader);
    Object.assign(shader.uniforms, WIDE_SEASON, WIDE_EYE, WIND_UNIFORMS, { uWideTops: tops });
    if (GUSTS) bindGust(shader);
    const shared = `varying vec4 vWideCrop;
varying vec2 vWideAt;
varying float vWideLight, vWideSunk;
uniform vec3 uWideCrop;
uniform float uWindTime, uWindStrength;${GUSTS ? `\nuniform vec2 uWindDir;${GUST_GLSL}` : ''}`;
    shader.vertexShader =
      `attribute vec4 aCrop;
attribute float aLight;
${GUSTS ? '' : 'uniform vec2 uWindDir;\n'}uniform vec3 uWideEye;
${shared}
` +
      shader.vertexShader
        // The shoulder rounds with the crop's height: over bare soil it is flat.
        .replace(
          '#include <beginnormal_vertex>',
          'vec3 objectNormal = mix( vec3( 0.0, 1.0, 0.0 ), normal, uWideCrop.x );'
        )
        .replace('#include <begin_vertex>', `#include <begin_vertex>${VERTEX}`);
    shader.fragmentShader =
      `${shared}
uniform vec3 uWideEarly, uWideLate, uWideTops;
vec2 wideTilt = vec2( 0.0 );
${WHEAT_NOISE}
` +
      shader.fragmentShader.replace('#include <map_fragment>', SURFACE).replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        // The sun's facing gate reads the unperturbed one: it must not turn over with the face.
        nonPerturbedNormal = normalize( vNormal );
        normal = normalize( vNormal + ( viewMatrix * vec4( -wideTilt.x, 0.0, -wideTilt.y, 0.0 ) ).xyz );
        // Ears stand up into a low sun that lies flat along the sheet.
        if ( uWideCrop.y < 0.5 && vMapUv.x > -2.0 ) {${standingLight(0.5)}
        }`
      );
    shader.fragmentShader = strawSky(shader.fragmentShader);
  };
  material.customProgramCacheKey = () =>
    (GUSTS ? 'millos_wide_wheat_v2_gust' : 'millos_wide_wheat_v2') +
    EVENING_KEY +
    (LEVEL ? '_level' : '');
  field = material;
  return material;
}
