/**
 * The ground of a wheat plot (E7), in place of one ribbed brown sheet with four
 * straight sides: worked earth and straw litter under the crop, worn wheelings
 * where the combine turns, and the lawn coming back in tufts at every edge.
 *
 * One painted picture lies over both plots in one draw. Its alpha is the soft
 * edge. The plough is drawn over it in the shader, so the year moves without a
 * second picture. Relief is the world surface's own clods; there are no ribs.
 */
import * as THREE from 'three';
import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../../constants/renderLayers';
import { composeWorldSurface } from '../../utils/worldSurface';
import { receiveHarvestLight } from '../scenery/harvestLights';
import { GAP, GROUND, LEFT, RIGHT, wheatGroundPicture } from './soilPicture';
import { artOn } from '../../runtime/artSwitches';
import { CORN } from './cornStubble';
import { UNDERFOOT } from './underfoot';
import { WHEAT_NOISE } from './wheatNoise';

export { GROUND };

/**
 * The plough and the seedbed. x is the front, in metres from the middle of the
 * plot (everything east of it is turned), y how fresh the furrows are, 1 to 0,
 * and z how much of the worked earth shows over the summer's ground.
 */
export const TILLAGE = { value: new THREE.Vector3(99, 0, 0) };

/** ART endFarm: the soil stays sharp as far off as a walker can see it. */
const CRISP = artOn('endFarm');
/**
 * ART endFarm: under a low sun what lies in shade has only the blue sky, and brown earth went as
 * dark and blue as wet tarmac beside the gold. The lit straw round it sends some warmth back.
 */
const WARM_EARTH = /* glsl */ `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
    reflectedLight.indirectDiffuse *= 1.0 + vec3( 1.1, 0.66, 0.2 )
      * ( 1.0 - smoothstep( 0.2, 0.56, dot( directionalLights[ 0 ].direction, viewMatrix[ 1 ].xyz ) ) )
      * smoothstep( 0.05, 0.6, dot( directionalLights[ 0 ].color, vec3( 0.2126, 0.7152, 0.0722 ) ) );
  #endif`;
const TILL = /* glsl */ `
  // Crumbs and chaff at hand's size: the same picture again, eleven times finer.
  float crumbs = dot( texture2D( map, vMapUv * vec2( 11.0, 9.0 ) + 0.37 ).rgb, vec3( 1.6, 1.9, 0.9 ) );
  vec2 soilAt = ( vMapUv - 0.5 ) * vec2( ${GROUND.width.toFixed(1)}, ${GROUND.depth.toFixed(1)} );
  float soilPixel = max( length( dFdx( soilAt ) ), length( dFdy( soilAt ) ) );
  ${
    CRISP
      ? `// Seen along the ground a pixel is long and thin: what lies there goes by its middling side.
  soilPixel = mix( soilPixel, sqrt( soilPixel * min( length( dFdx( soilAt ) ), length( dFdy( soilAt ) ) ) ), 0.8 );\n  `
      : ''
  }float underfoot = 1.0 - smoothstep( 0.008, 0.04, soilPixel );
  float grit = 0.5, strawy = 1.0;${artOn('finFields') ? CORN : ''}
  diffuseColor.rgb *= mix( 0.5 + 0.7 * min( crumbs, 1.7 ), 1.08, 0.8 * underfoot );
  ${UNDERFOOT}
  // The turf meets the soil tuft by tuft near to, and softly from the air.
  float ragged = diffuseColor.a + 0.55 * ( grit - 0.5 );
  diffuseColor.a = mix( diffuseColor.a, smoothstep( 0.30, 0.50, ragged ), underfoot );
  if ( uTillage.z > 0.0 ) {
    vec2 plot = ( vMapUv - 0.5 ) * vec2( ${GROUND.width.toFixed(1)}, ${GROUND.depth.toFixed(1)} );
    // The picture's own mottle stands in for noise: it is fixed to the ground.
    float mottle = diffuseColor.g * 2.4;
    float sway = 0.16 * sin( plot.y * 0.41 ) + 0.09 * sin( plot.y * 1.13 + 1.7 ) + 0.3 * mottle;
    float side = max( ${LEFT.toFixed(3)} - plot.x, plot.x - ${RIGHT.toFixed(3)} );
    float inside = ( 1.0 - smoothstep( -0.35, 0.25, side + 0.5 * mottle ) )
      * ( 1.0 - smoothstep( 7.5, 8.2, abs( plot.y ) + 0.5 * mottle ) )
      * ( 1.0 - smoothstep( -1.2, -0.7, -abs( plot.x - ${((GAP[0] + GAP[1]) / 2).toFixed(3)} ) + 0.4 * mottle )
      );
    float turned = inside * uTillage.z * smoothstep( uTillage.x - 0.12, uTillage.x + 0.12, plot.x + sway );
    // Furrow slices, uneven along their length and gone where they get finer than a pixel.
    float slice = ( plot.x + sway ) * 3.1;
    float seen = 1.0 - smoothstep( 0.18, 0.5, fwidth( slice ) );
    float turnedOver = 0.5 + 0.5 * sin( slice * 6.2832 + 2.2 * mottle );
    vec3 fresh = vec3( 0.105, 0.066, 0.038 ) * ( 0.75 + 0.5 * mix( 0.5, turnedOver, seen ) + 0.35 * mottle );
    vec3 bed = vec3( 0.185, 0.122, 0.072 ) * ( 0.78 + 0.6 * mottle );
    diffuseColor.rgb = mix( diffuseColor.rgb, mix( bed, fresh, uTillage.y ), turned );
    diffuseColor.a = max( diffuseColor.a, turned );
  }`;

const KEY =
  (artOn('finFields') ? 'millos_wheat_ground_v3_corn' : 'millos_wheat_ground_v2') +
  (CRISP ? '_crisp2' : '');
let ground: THREE.MeshStandardMaterial | undefined;

export function wheatGroundMaterial(): THREE.MeshStandardMaterial {
  if (ground) return ground;
  const map = wheatGroundPicture();
  const material = receiveHarvestLight(
    new THREE.MeshStandardMaterial({
      name: 'wheat-ground',
      map,
      roughness: 0.97,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: POLYGON_OFFSET.strong.factor,
      polygonOffsetUnits: POLYGON_OFFSET.strong.units,
    }),
    KEY,
    true
  );
  const lit = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    lit.call(material, shader, renderer);
    shader.uniforms.uTillage = TILLAGE;
    if (artOn('finFields'))
      shader.vertexShader =
        'attribute float aCorn;\nvarying float vCorn;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvCorn = aCorn;'
        );
    shader.fragmentShader =
      `${artOn('finFields') ? 'varying float vCorn;\n' : ''}uniform vec3 uTillage;\n${WHEAT_NOISE}\n` +
      shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n${TILL}`);
    if (CRISP)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        WARM_EARTH
      );
  };
  ground = composeWorldSurface(material, 'masonry', {
    cacheKey: KEY,
    overrides: {
      grime: 0,
      dust: 0,
      edge: 0,
      lichen: 0,
      mesoPeriod: 0.13,
      meso: 0.24,
      reliefMetres: 0.014,
      mesoFadeMetres: 30,
      snows: 'soil',
    },
  });
  return ground;
}

let sheet: THREE.BufferGeometry | undefined;
export function wheatGroundGeometry(): THREE.BufferGeometry {
  if (sheet) return sheet;
  sheet = new THREE.PlaneGeometry(GROUND.width, GROUND.depth, 1, 1)
    .rotateX(-Math.PI / 2)
    .translate(GROUND.x, EXTERIOR_LAYERS.ground, GROUND.z);
  // Row 0 of the picture is the low z edge; three's plane starts at the other.
  const uv = sheet.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  sheet.name = 'wheat-ground';
  return sheet;
}
