/**
 * THE TANKER'S BARREL (art entry D19): bare rolled metal, polished. A mirror is
 * only as good as what stands round it, and the scene's own surroundings are
 * open sky over green country: right above the horizon and wrong below it, where
 * a barrel in a yard shows tarmac. So the lower half of what it mirrors is worked
 * out here from the light on the ground: grey tarmac, dark right under the truck
 * and lit by the bay's lamps at night; the mill's front, softly, where the ray
 * meets it; the bin's legs and the bin overhead while it stands under them; and a
 * dark line of far things along the horizon. The scene's surroundings are a sky
 * without a cloud and paler than the one overhead, so its colour is drawn out and
 * clouds are laid in it. Lamps show as lines of light. The metal is brushed as well
 * as polished: part of what it sends back is the daylight from every side.
 *
 * AND THE PAINT ROUND IT: `BAY_COACH` and `BAY_STEEL` are the valley's coachwork
 * with one thing more, the light of the bay's two strip lamps, which stand in the
 * scene as glowing faces only. One program for both.
 *
 * No texture, no pass and no light of its own; nothing here shines by itself.
 */
import * as THREE from 'three';
import { FEED_BIN } from '../../constants/feedTankerLayout';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { applySeasonRoofs } from '../../shaders/seasonShade';
import { applyVehicleSurface } from '../../utils/vehicleSurface';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { NIGHT_LAMPS } from './feedBinShape';

const f = (n: number) => n.toFixed(3);

const HEAD = /* glsl */ `
uniform float uYardLamps;
varying vec3 vMirrorAt;
float mirrorHash( vec2 p ) {
  return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
}
float mirrorCloud( vec2 p ) {
  vec2 i = floor( p );
  vec2 q = p - i;
  q *= q * ( 3.0 - 2.0 * q );
  return mix( mix( mirrorHash( i ), mirrorHash( i + vec2( 1.0, 0.0 ) ), q.x ),
    mix( mirrorHash( i + vec2( 0.0, 1.0 ) ), mirrorHash( i + vec2( 1.0, 1.0 ) ), q.x ), q.y );
}
`;

const MIRROR = /* glsl */ `
#if defined( RE_IndirectSpecular )
{
  vec3 mirrorDir = transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
  // The light that falls on level ground, from the same lamps the scene has.
  vec3 fall = ambientLightColor;
  #if ( NUM_HEMI_LIGHTS > 0 )
    fall += hemisphereLights[ 0 ].skyColor;
  #endif
  #if ( NUM_DIR_LIGHTS > 0 )
    // A low sun leaves the yard to the shadows of what stands round it.
    float sunUp = transformDirectionByInverseViewMatrix( directionalLights[ 0 ].direction, viewMatrix ).y;
    fall += directionalLights[ 0 ].color * max( 0.0, sunUp ) * smoothstep( 0.12, 0.55, sunUp );
  #endif
  #ifndef USE_ENVMAP
    // No sky to mirror on this setting: the plain colour of the light from above.
    radiance += RECIPROCAL_PI * fall * mix( 1.5, 1.0, saturate( mirrorDir.y ) );
  #endif
  float up = mirrorDir.y;
  if ( up > 0.0 ) {
    // The sky as it is overhead: its own colour in full, and clouds in it.
    float grey = dot( radiance, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 blue = max( vec3( 0.0 ), mix( vec3( grey ), radiance, 1.9 ) );
    vec2 over = mirrorDir.xz / ( up + 0.22 );
    float cloud = smoothstep( 0.42, 0.72,
      0.66 * mirrorCloud( over * vec2( 1.7, 2.6 ) + 7.0 ) + 0.34 * mirrorCloud( over * vec2( 4.3, 6.1 ) ) );
    radiance = mix( blue * 0.8, radiance * 1.3, cloud );
  }
  // Far things along the horizon: trees, walls, the town. Never a hard edge.
  radiance *= 1.0 - 0.58 * ( 1.0 - smoothstep( 0.02, 0.15, up ) );
  // The mill's front, where the ray meets it.
  float away = vMirrorAt.z - 50.6;
  if ( mirrorDir.z < -0.02 && away > 0.0 && away < 30.0 ) {
    vec3 wall = vMirrorAt + mirrorDir * ( away / - mirrorDir.z );
    float on = 0.42 * ( 1.0 - smoothstep( 8.0, 17.0, wall.y ) ) *
      ( 1.0 - smoothstep( 32.0, 38.0, abs( wall.x ) ) );
    // Brick to the east of the bay, mostly glass to the west.
    vec3 front = mix( vec3( 0.13, 0.14, 0.145 ), vec3( 0.235, 0.14, 0.105 ),
      smoothstep( -19.5, -13.5, wall.x ) );
    radiance = mix( radiance, front * RECIPROCAL_PI * fall, on );
  }
  // The bin's own legs and rails, as upright lines, and the bin over the lids.
  float side = mirrorDir.x < 0.0 ? -1.0 : 1.0;
  float toLegs = ( ${f(FEED_BIN.x)} + side * ${f(FEED_BIN.postX)} - vMirrorAt.x ) / ( abs( mirrorDir.x ) + 0.001 ) * side;
  vec3 leg = vMirrorAt + mirrorDir * toLegs;
  float legs = step( 0.0, toLegs ) * step( leg.y, 5.8 ) *
    ( 1.0 - smoothstep( 0.12, 0.2, abs( abs( leg.z - ${f(FEED_BIN.z)} ) - ${f(FEED_BIN.postZ)} ) ) );
  vec2 lids = vMirrorAt.xz + mirrorDir.xz * ( ( 5.7 - vMirrorAt.y ) / max( up, 0.05 ) ) -
    vec2( ${f(FEED_BIN.x)}, ${f(FEED_BIN.z)} );
  float overhead = step( 0.05, up ) * ( 1.0 - smoothstep( 1.1, 1.75, length( lids ) ) );
  radiance = mix( radiance, vec3( 0.03, 0.09, 0.075 ) * RECIPROCAL_PI * fall, 0.85 * legs );
  radiance = mix( radiance, vec3( 0.12, 0.13, 0.13 ) * RECIPROCAL_PI * fall, 0.8 * overhead );
  // The yard.
  float down = max( 0.02, - up );
  vec2 spot = vMirrorAt.xz + mirrorDir.xz * ( ( vMirrorAt.y - ( ${f(EXTERIOR_LAYERS.ground)} ) ) / down );
  float lamp = uYardLamps * exp( -0.09 * dot( spot - vec2( ${f(FEED_BIN.x)}, ${f(FEED_BIN.z)} ), spot - vec2( ${f(FEED_BIN.x)}, ${f(FEED_BIN.z)} ) ) );
  vec3 yard = vec3( 0.135, 0.135, 0.13 ) * RECIPROCAL_PI * fall + vec3( 0.34, 0.27, 0.16 ) * lamp;
  // Its own shade under it, and tarmac that pales with distance.
  yard *= mix( 1.25, 0.3, smoothstep( 0.25, 0.95, down ) );
  radiance = mix( yard, radiance, smoothstep( -0.045, 0.015, up ) );
  // The brushed part of it.
  float open = transformDirectionByInverseViewMatrix( geometryNormal, viewMatrix ).y;
  radiance = mix( radiance, RECIPROCAL_PI * fall * ( 0.42 + 0.5 * open ), 0.2 );
  // The two strip lamps over the lids.
  if ( uYardLamps > 0.02 && up > 0.02 ) {
    vec3 at = vMirrorAt + mirrorDir * ( ( ${f(NIGHT_LAMPS.y - 0.07)} - vMirrorAt.y ) / up );
    float across = abs( abs( at.x - ( ${f(FEED_BIN.x)} ) ) - ${f(NIGHT_LAMPS.x)} );
    float along = abs( at.z - ${f(FEED_BIN.z)} );
    radiance += vec3( 2.6, 2.15, 1.4 ) * uYardLamps *
      ( 1.0 - smoothstep( 0.04, 0.16, across ) ) *
      ( 1.0 - smoothstep( ${f(NIGHT_LAMPS.length / 2 - 0.1)}, ${f(NIGHT_LAMPS.length / 2 + 0.1)}, along ) );
  }
}
#endif
`;

/** As bright as the sky it stands under. */
export const POLISHED = applyVehicleSurface(
  new THREE.MeshStandardMaterial({
    name: 'feed-tanker-polished',
    vertexColors: true,
    metalness: 1,
    roughness: 0.16,
    envMapIntensity: 1.5,
  }),
  { grime: 0.14, grimeFloor: 0.3, grimeCeiling: 1.5, ribPitch: 0, weatherWet: true }
);
const VERTEX =
  '#include <project_vertex>\nvMirrorAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;';
const vehicle = POLISHED.onBeforeCompile;
const vehicleKey = POLISHED.customProgramCacheKey();
POLISHED.onBeforeCompile = (shader, renderer) => {
  vehicle.call(POLISHED, shader, renderer);
  shader.uniforms.uYardLamps = EXTERIOR_LAMP_LEVEL;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vMirrorAt;')
    .replace('#include <project_vertex>', VERTEX);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${HEAD}`)
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${MIRROR}`);
};
POLISHED.customProgramCacheKey = () => `${vehicleKey}_feed_tanker_mirror_3`;

const lamp = (side: -1 | 1) => /* glsl */ `
    toLamp = vec3( ${f(FEED_BIN.x + side * NIGHT_LAMPS.x)}, ${f(NIGHT_LAMPS.y - 0.1)},
      clamp( vBayAt.z, ${f(FEED_BIN.z - NIGHT_LAMPS.length / 2)}, ${f(FEED_BIN.z + NIGHT_LAMPS.length / 2)} ) ) - vBayAt;
    apart = max( length( toLamp ), 0.05 );
    // A lamp under a hood: straight down in full, nothing upwards.
    bay += max( 0.0, dot( bayNormal, toLamp ) / apart ) * smoothstep( -0.05, 0.5, toLamp.y / apart ) /
      ( apart * apart + 0.8 );`;
const BAY_LIGHT = /* glsl */ `
if ( uBayLamps > 0.02 ) {
  vec3 bayNormal = transformDirectionByInverseViewMatrix( geometryNormal, viewMatrix );
  vec3 toLamp;
  float apart;
  float bay = 0.0;${lamp(-1)}${lamp(1)}
  reflectedLight.directDiffuse += vec3( 1.0, 0.8, 0.5 ) * ( 15.0 * uBayLamps * bay ) *
    BRDF_Lambert( material.diffuseColor );
}
`;
function bayLit(material: THREE.MeshStandardMaterial) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.uBayLamps = EXTERIOR_LAMP_LEVEL;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBayAt;')
      .replace(
        'vMillosHeight = (',
        'vBayAt = ( millosObjectMatrix * vec4( transformed, 1.0 ) ).xyz;\n  vMillosHeight = ('
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uBayLamps;\nvarying vec3 vBayAt;'
      )
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${BAY_LIGHT}`);
  };
  material.customProgramCacheKey = () => `${key}_feed_bay_light_2`;
  return material;
}
/** The tanker's paint, and the bin's: as the valley's cars and the yard's goods, in the light of the bay. */
export const BAY_COACH = bayLit(
  applyVehicleSurface(
    new THREE.MeshStandardMaterial({
      name: 'feed-tanker-coachwork',
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.06,
      envMapIntensity: 1.2,
    }),
    { grime: 0.2, grimeFloor: 0.08, grimeCeiling: 1.1, ribPitch: 0, weatherWet: true }
  )
);
export const BAY_STEEL = bayLit(
  applyVehicleSurface(
    new THREE.MeshStandardMaterial({
      name: 'feed-bin-steel',
      vertexColors: true,
      roughness: 0.6,
      metalness: 0.06,
    }),
    { grime: 0.24, grimeFloor: 0.05, grimeCeiling: 1.4, ribPitch: 0, weatherWet: true }
  )
);
// The bin stands out all year: snow lies on its roof and rails with E17 on. Never on the truck.
applySeasonRoofs(BAY_STEEL);
