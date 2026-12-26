import * as THREE from 'three';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { CONTACT_BAKE, shdContactTexture } from '../../shaders/contactOcclusion';
import { LOW_CAST } from './lowCast';

/**
 * The paint for the shade under feet and wheels (art entries A25 and G8).
 *
 * It is not a second shadow light (D-014): each patch is a flat dark quad, dark
 * in the middle and gone at its edge. The shader asks the one sun map whether
 * the spot is in the sun, and a sunlit patch loses the share its owner gives up
 * (`shadePlace.w`), because there the sun's own shadow does most of the work. Indoors, under a canopy or by night the patch stands at full strength.
 */

/**
 * How far each patch is brought up its own line of sight, as a height over its
 * floor. The picture of the patch does not move; it only wins against what lies
 * on the floor under it: a rubber mat (3 cm), a paving joint, short turf.
 */
export const SHADE_LIFT = 0.042;
/** For feet a finger thick, which the full lift would paint over: under the toes' tops. */
export const SMALL_FEET_LIFT = 0.008;

// ART B13: these four go into the text below when B13 is on for good.
const glsl = (value: number) => value.toFixed(1);
const CAST_VERTEX_PARS = LOW_CAST ? 'varying vec2 vShadePlan;\n' : '';
const CAST_VERTEX = LOW_CAST ? '\nvShadePlan = transformed.xz;' : '';
const CAST_FRAGMENT_PARS = LOW_CAST
  ? 'varying vec2 vShadePlan;\nuniform sampler2D shdContactMap;\n'
  : '';
/** A shade thrown on Low (`lowCast.ts`): only where the plan of heights says sun, and as strong as the sun. */
const CAST_FRAGMENT = LOW_CAST
  ? /* glsl */ `
if ( vShadeSun < 0.0 ) {
	float shadeCast = 0.0;
	#if ! defined( USE_SHADOWMAP ) && NUM_DIR_LIGHTS > 0
		vec4 shadePlan = texture2D( shdContactMap, ( vShadePlan - vec2( ${glsl(CONTACT_BAKE.originX)}, ${glsl(CONTACT_BAKE.originZ)} ) ) / ${glsl(CONTACT_BAKE.size)} );
		float shadeAlong = clamp( 0.5 + 0.5 * vShadeAt.y / vShadeBox.y, 0.0, 1.0 );
		if ( vShadeSun < - 1.5 ) {
			// Legs, shoulders, head.
			float shadeBody = mix( 0.6, 1.0, smoothstep( 0.35, 0.5, shadeAlong ) ) * ( 1.0 - 0.5 * smoothstep( 0.8, 0.86, shadeAlong ) );
			shadeOut.x = max( abs( vShadeAt.x ) - vShadeBox.x * shadeBody, 0.0 ) / vShadeBox.z;
			shadeSoft = max( 0.0, 1.0 - dot( shadeOut, shadeOut ) );
		}
		shadeCast = step( 0.5, shadePlan.b ) * ( 1.0 - clamp( shadePlan.b - 1.0, 0.0, 1.0 ) ) * mix( 1.0, 0.7, shadeAlong )
			* smoothstep( 0.0, 1.6, dot( directionalLights[ 0 ].color, vec3( 0.3333 ) ) );
	#endif
	gl_FragColor = vec4( color, opacity * shadeSoft * shadeSoft * vShadeBox.w * shadeCast );
}`
  : '';

const VERTEX_PARS = /* glsl */ `
attribute vec4 shadePlace;
attribute vec4 shadeBox;
attribute vec4 shadeLie;
attribute float shadeLift;
varying vec2 vShadeAt;
varying vec4 vShadeBox;
varying float vShadeSun;
${CAST_VERTEX_PARS}#include <common>`;

const VERTEX_BEGIN = /* glsl */ `
vec2 shadeAt = position.xz * ( shadeBox.xy + shadeBox.z );
vec2 shadeTurned = vec2(
	shadeAt.x * shadeLie.y + shadeAt.y * shadeLie.x,
	shadeAt.y * shadeLie.y - shadeAt.x * shadeLie.x
);
vec3 transformed = shadePlace.xyz + vec3( shadeTurned.x, dot( shadeTurned, shadeLie.zw ), shadeTurned.y );
vShadeAt = shadeAt;
vShadeBox = shadeBox;
vShadeSun = shadePlace.w;${CAST_VERTEX}`;

const VERTEX_PROJECT = /* glsl */ `
#include <project_vertex>
float shadeRise = max( cameraPosition.y - transformed.y, 0.05 );
mvPosition.xyz *= 1.0 - min( shadeLift / shadeRise, 0.2 );
gl_Position = projectionMatrix * mvPosition;`;

const FRAGMENT_PARS = /* glsl */ `
varying vec2 vShadeAt;
varying vec4 vShadeBox;
varying float vShadeSun;
${CAST_FRAGMENT_PARS}#include <common>`;

const STOCK_COLOUR = 'gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );';
const FRAGMENT_COLOUR = /* glsl */ `
vec2 shadeOut = max( abs( vShadeAt ) - vShadeBox.xy, 0.0 ) / vShadeBox.z;
float shadeSoft = max( 0.0, 1.0 - dot( shadeOut, shadeOut ) );
float shadeSun = 0.0;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	shadeSun = getShadowMask() * smoothstep( 0.0, 1.6, dot( directionalLights[ 0 ].color, vec3( 0.3333 ) ) );
#endif
gl_FragColor = vec4( color, opacity * shadeSoft * shadeSoft * vShadeBox.w * ( 1.0 - vShadeSun * shadeSun ) );${CAST_FRAGMENT}`;

export function createMoverShadeMaterial(): THREE.ShadowMaterial {
  const material = new THREE.ShadowMaterial({
    name: 'mover-shade',
    color: '#0d0a10',
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
    polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
  });
  material.onBeforeCompile = (shader) => {
    if (LOW_CAST) shader.uniforms.shdContactMap = { value: shdContactTexture };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERTEX_PARS)
      .replace('#include <begin_vertex>', VERTEX_BEGIN)
      .replace('#include <project_vertex>', VERTEX_PROJECT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAGMENT_PARS)
      .replace(STOCK_COLOUR, FRAGMENT_COLOUR);
  };
  material.customProgramCacheKey = () => (LOW_CAST ? 'mover_shade_v3' : 'mover_shade_v2');
  return material;
}
