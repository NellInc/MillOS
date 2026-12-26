import * as THREE from 'three';
import { visualTerm } from '../../runtime/visualTerms';

/**
 * OLD WINDOW GLASS BY DAY (finStation): a dim room behind a mirror.
 *
 * Plain see-through paint shows the room alike from everywhere, because what it
 * mirrors is multiplied by how opaque it is. Here the mirror is added at full
 * strength: a quarter of the light face on, nearly all of it at a slant. The sky
 * probe holds three smooth bands, which say nothing in a pane, so clouds, a ragged
 * line of trees and the ground are put in front of it, lit by what lights the yard.
 * Each pane sits a hair out of true (in its normals), and drawn glass waves.
 *
 * `strength` is 1 by day out of doors and 0 by lamplight or from within: at 0 the
 * pane is exactly the material's own. No light, no draw, no picture.
 */
export const WINDOW_SHINE = visualTerm('artFinStationGlass');

/** Of the light that falls square on a pane, the share it mirrors by day. */
const FACE_ON = 0.2;
/** How much of the material's own film stays under the mirror. */
const FILM = 0.62;

const PARS = /* glsl */ `
uniform float uShine;
uniform vec4 uShineRoof;
uniform float uShineWave;
varying vec3 vShineAt;
float shineHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float shineNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = p - i;
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( shineHash( i ), shineHash( i + vec2( 1.0, 0.0 ) ), f.x ),
    mix( shineHash( i + vec2( 0.0, 1.0 ) ), shineHash( i + 1.0 ), f.x ), f.y );
}
`;

const BODY = /* glsl */ `
if ( uShine > 0.001 ) {
  vec3 shineN = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
  vec3 shineP = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
  vec3 shineEye = normalize( cameraPosition - shineP );
  float shineRun = vShineAt.x + vShineAt.z;
  vec2 shineWave = uShineWave * vec2( sin( shineRun * 9.0 + 2.6 * sin( vShineAt.y * 5.0 ) ),
    sin( vShineAt.y * 11.0 + 2.1 * sin( shineRun * 6.0 ) ) );
  shineN = normalize( shineN + vec3( - shineN.z, 0.0, shineN.x ) * shineWave.x + vec3( 0.0, shineWave.y, 0.0 ) );
  float shineCos = saturate( dot( shineN, shineEye ) );
  vec3 shineR = reflect( - shineEye, shineN );
  vec3 shineUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  vec3 shineLit = vec3( 0.0 );
  #if NUM_HEMI_LIGHTS > 0
    for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ )
      shineLit += getHemisphereLightIrradiance( hemisphereLights[ i ], shineUp );
  #endif
  vec3 shineSun = vec3( 0.0 );
  #if NUM_DIR_LIGHTS > 0
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ )
      shineSun += directionalLights[ i ].color * max( dot( directionalLights[ i ].direction, shineUp ), 0.0 );
  #endif
  vec3 shineSky = shineLit * RECIPROCAL_PI;
  #if defined( USE_ENVMAP ) && defined( STANDARD )
    vec3 shineLook = normalize( ( viewMatrix * vec4( shineR.x, max( shineR.y, 0.0 ) + 0.01, shineR.z, 0.0 ) ).xyz );
    shineSky = min( getIBLRadiance( shineLook, shineLook, 0.06 ) / max( envMapIntensity, 1e-3 ), vec3( 1.6 ) );
  #endif
  float shineBright = dot( shineSky, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec2 shineHigh = shineR.xz / ( max( shineR.y, 0.0 ) + 0.16 );
  float shineCloud = 0.6 * shineNoise( shineHigh * 1.5 + 7.0 ) + 0.27 * shineNoise( shineHigh * 3.4 + 19.0 )
    + 0.13 * shineNoise( shineHigh * 7.8 + 3.0 );
  shineCloud = smoothstep( 0.36, 0.84, shineCloud );
  vec3 shineSeen = mix( shineSky * 0.92, vec3( shineBright * 1.2 ) + 0.05 * shineSun, 0.8 * shineCloud );
  // Trees over the way, then the ground.
  float shineAz = atan( shineR.z, shineR.x );
  float shineTops = 0.05 + 0.1 * shineNoise( vec2( shineAz * 5.0, 1.7 ) ) + 0.05 * shineNoise( vec2( shineAz * 19.0, 5.1 ) )
    + 0.025 * shineNoise( vec2( shineAz * 63.0, 9.4 ) );
  // From under the platform's roof the other platform and its train stand higher.
  shineTops += 0.13 * uShineRoof.w * step( uShineRoof.x, shineP.x );
  // As soft as the glass swims: a sharp edge, bent back on itself by that, lay in the pane in shreds.
  float shineSoft = max( fwidth( shineR.y ), 12.0 * uShineWave );
  vec3 shineTrees = vec3( 0.05, 0.075, 0.032 ) * ( 0.65 + 0.7 * shineNoise( vec2( shineAz * 47.0, shineR.y * 60.0 ) ) )
    * ( shineLit + 0.45 * shineSun ) * RECIPROCAL_PI + 0.1 * shineSky;
  shineSeen = mix( shineTrees, shineSeen, smoothstep( shineTops - shineSoft, shineTops + shineSoft, shineR.y ) );
  vec3 shineGround = vec3( 0.105, 0.1, 0.088 ) * ( shineLit + 0.7 * shineSun ) * RECIPROCAL_PI;
  shineSeen = mix( shineGround, shineSeen, smoothstep( - 0.03 - shineSoft, 0.0, shineR.y ) );
  // Under the platform's roof a pane that looks up sees its boards.
  float shineReach = shineP.x + shineR.x * max( uShineRoof.y - shineP.y, 0.0 ) / max( shineR.y, 1e-3 );
  float shineRoofed = uShineRoof.w * step( uShineRoof.x, shineP.x ) * step( 0.0, shineR.y )
    * ( 1.0 - smoothstep( uShineRoof.z - 0.08, uShineRoof.z + 0.08, shineReach ) );
  shineSeen = mix( shineSeen, vec3( 0.5, 0.46, 0.38 ) * ( 0.3 * shineLit + 0.03 * shineSun ) * RECIPROCAL_PI, shineRoofed );
  float shineF = uShine * ( ${FACE_ON.toFixed(3)} + ${(1 - FACE_ON).toFixed(3)} * pow( 1.0 - shineCos, 3.5 ) );
  float shineFilm = diffuseColor.a * mix( 1.0, ${FILM.toFixed(3)}, uShine );
  // Far off the panes are solid, and stay so.
  shineFilm = mix( shineFilm, diffuseColor.a, smoothstep( 0.6, 1.0, diffuseColor.a ) );
  vec3 shineOwn = outgoingLight - uShine * totalSpecular;
  float shineAlpha = 1.0 - ( 1.0 - shineF ) * ( 1.0 - shineFilm );
  vec3 shineAll = ( 1.0 - shineF ) * shineFilm * shineOwn + shineF * shineSeen
    + uShine * min( reflectedLight.directSpecular, vec3( 1.5 ) );
  gl_FragColor = vec4( shineAll / max( shineAlpha, 1e-3 ), shineAlpha );
}
`;

export interface WindowShine {
  /** 1 by day from outside, 0 by lamplight or from within. */
  readonly strength: { value: number };
}

/**
 * Gives `material` the shine. `roof` is a flat roof over the panes past `x`:
 * they see its underside, `y` high, out to the edge at `toX`. `wave` is how much
 * the glass itself swims, in radians: drawn window glass more than a coach's plate.
 */
export function shineByDay(
  material: THREE.MeshStandardMaterial,
  roof?: { x: number; y: number; toX: number },
  wave = 0.005
): WindowShine {
  const strength = { value: 0 };
  const over = {
    value: new THREE.Vector4(roof?.x ?? 0, roof?.y ?? 0, roof?.toX ?? 0, roof ? 1 : 0),
  };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uShine = strength;
    shader.uniforms.uShineRoof = over;
    shader.uniforms.uShineWave = { value: wave };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vShineAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShineAt = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${BODY}`);
  };
  material.customProgramCacheKey = () => 'window_shine_v3';
  return { strength };
}
