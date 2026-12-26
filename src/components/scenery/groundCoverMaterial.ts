import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { FOLIAGE_ALPHA_TEST, generateMeadowAtlas } from '../../textures/foliage';
import { composeWorldSurface } from '../../utils/worldSurface';
import {
  applyFoliageCoverage,
  applyFoliageShading,
  FOLIAGE_SHADING_VERSION,
} from './foliageShading';
import { lightBothSides } from './bothSides';
import { applyWindShader } from './WindDriver';

// The ground cover's material, in a file of its own because the lawn tufts of
// InstancedFoliage share it and GroundCover itself imports InstancedFoliage.

/** Metres from the camera at which a clump has shrunk to nothing. */
export const GROUND_COVER_REACH = 85;
/** Metres from the camera at which it starts to. */
export const GROUND_COVER_FADE = 58;

let groundCoverMaterialOnce: THREE.MeshStandardMaterial | null = null;

/** The one ground-cover material, its atlas painted on first mount, never at import. */
export function groundCoverMaterial(): THREE.MeshStandardMaterial {
  if (groundCoverMaterialOnce) return groundCoverMaterialOnce;
  const material = new THREE.MeshStandardMaterial({
    // ART finFields: the coarse sheet goes when finFields is on for good.
    map: artOn('finFields') ? generateMeadowAtlas(1024, true) : generateMeadowAtlas(512),
    roughness: 0.9,
    metalness: 0,
    alphaTest: FOLIAGE_ALPHA_TEST,
    side: THREE.DoubleSide,
  });
  applyWindShader(material, {
    heightRef: 0.7,
    strengthScale: 1,
    cacheKey: 'millos_groundcover_v1',
  });
  applyFoliageShading(material, 'meadow');
  withReachFade(material);
  if (artOn('E15')) lightBothSides(material);
  if (artOn('finFields')) liftTurfShade(material);
  composeWorldSurface(material, 'vegetation', {
    cacheKey: `millos_groundcover_v1_${FOLIAGE_SHADING_VERSION}${artOn('E15') ? '_sides' : ''}${artOn('finFields') ? '_shade1' : ''}`,
    worldRest: true,
    overrides: { weatherWet: artOn('A8') },
  });
  groundCoverMaterialOnce = applyFoliageCoverage(material);
  return material;
}

/** Long grass in the shade keeps step with the turf it stands in (`TURF_SHADE`, TerrainMaterial). */
function liftTurfShade(material: THREE.MeshStandardMaterial) {
  const host = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    host.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      'reflectedLight.indirectDiffuse *= folSky;',
      `reflectedLight.indirectDiffuse *= folSky;
    #if NUM_DIR_LIGHTS > 0
      reflectedLight.indirectDiffuse *= 1.0 + vec3( 1.0, 1.15, 0.85 )
        * smoothstep( 0.05, 0.6, dot( directionalLights[ 0 ].color, vec3( 0.2126, 0.7152, 0.0722 ) ) );
    #endif`
    );
  };
}

/** Shrink each clump to nothing over its last metres of reach, about its
 *  root, so the drawn disc has no edge. */
export function withReachFade(material: THREE.MeshStandardMaterial) {
  const host = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    host.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `{
  vec4 folCoverRoot = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
  transformed *= 1.0 - smoothstep( ${GROUND_COVER_FADE.toFixed(1)}, ${GROUND_COVER_REACH.toFixed(1)}, distance( folCoverRoot.xyz, cameraPosition ) );
}
#include <project_vertex>`
    );
  };
}
