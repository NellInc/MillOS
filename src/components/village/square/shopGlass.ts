/**
 * Plate glass (finShops). It shows what is behind it straight on and the street at a
 * slant, and after dark the lamps of the square stand in it: each pane sends the eye's
 * ray back into the street, and where that ray meets a lamp's head, there is the lamp.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { EXTERIOR_LAMP_LEVEL } from '../../exterior/ExteriorLighting';
import { LAMP_POSITIONS } from '../InstancedVillageComponents';

/** Metres: how high a lamp's flame is on a post of scale 1, and how wide its glass. */
const HEAD = 4.3;
const [X, Y, Z] = SITE_LAYOUT.landmarks.village.position;
/** The posts that stand where a window of the square can see them. */
export const MIRRORED_LAMPS = LAMP_POSITIONS.filter(
  ([x, z]) => Math.abs(x) < 17 && z > -21 && z < 21
).map(([x, z, tall = 1]) => new THREE.Vector3(X + x, Y + HEAD * tall, Z + z));

export function shopGlass(): THREE.MeshStandardMaterial {
  const pane = new THREE.MeshStandardMaterial({
    name: 'shop-glass',
    color: '#0c1012',
    roughness: 0.05,
    metalness: 0,
    envMapIntensity: 1.5,
    transparent: true,
    depthWrite: false,
    // What it reflects is added; what it hides is by the angle.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  pane.onBeforeCompile = (shader) => {
    shader.uniforms.uLampLevel = EXTERIOR_LAMP_LEVEL;
    shader.uniforms.uLamps = { value: MIRRORED_LAMPS };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaneAt;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPaneAt = ( modelMatrix * vec4( position, 1.0 ) ).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uLampLevel;
uniform vec3 uLamps[ ${MIRRORED_LAMPS.length} ];
varying vec3 vPaneAt;`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  vec3 look = normalize( vPaneAt - cameraPosition );
  vec3 face = inverseTransformDirection( normal, viewMatrix );
  // Drawn glass is not quite flat.
  face = normalize( face + 0.0035 * vec3( sin( vPaneAt.y * 7.0 ), sin( vPaneAt.z * 5.0 + vPaneAt.y * 3.0 ), sin( vPaneAt.y * 9.0 + 1.0 ) ) );
  float slant = pow( 1.0 - clamp( abs( dot( look, face ) ), 0.0, 1.0 ), 5.0 );
  diffuseColor.a = 0.05 + 0.8 * slant;
  vec3 back = reflect( look, face );
  float lamp = 0.0;
  for ( int i = 0; i < ${MIRRORED_LAMPS.length}; i ++ ) {
    vec3 to = uLamps[ i ] - vPaneAt;
    float far = length( to );
    // Metres by which the ray misses the lamp's middle.
    float ahead = dot( back, to );
    float miss = ahead > 0.0 ? sqrt( max( 0.0, far * far - ahead * ahead ) ) : 99.0;
    lamp += 0.9 * smoothstep( 0.2, 0.09, miss ) + 0.1 * exp( -2.6 * miss );
  }
  outgoingLight += uLampLevel * lamp * ( 0.55 + 0.45 * slant ) * vec3( 1.0, 0.72, 0.38 );
}
#include <opaque_fragment>`
      );
  };
  pane.customProgramCacheKey = () => `shop-glass-1-${MIRRORED_LAMPS.length}`;
  return pane;
}
