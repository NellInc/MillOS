/**
 * The garden plants' material (art entry E3). It wears the valley trees' coats,
 * so leaf light, dusk, night and the season's turn are theirs, with a sheet of
 * its own and a cell of it for each plant.
 */
import * as THREE from 'three';
import { SEASON_KEY, SEASONS } from '../../shaders/seasonShade';
import { FOLIAGE_ALPHA_TEST } from '../../textures/foliage';
import { NORMAL_BOTH_SIDES } from '../scenery/bothSides';
import {
  applyFoliageCoverage,
  applyFoliageShading,
  FOLIAGE_SHADING_VERSION,
} from '../scenery/foliageShading';
import { BARK_PARS, DAY_ENDS, FAR_COLOUR } from '../scenery/valleyTrees/leafMaterial';
import { applyLeafSeason, LEAF_SEASON_VERSION } from '../scenery/valleyTrees/leafSeason';
import { WIND_UNIFORMS } from '../scenery/WindDriver';
import { gardenSeason } from './gardenSeason';
import { HEAD_SEED, HEART_SEED, SPIKE_SEED } from './gardenShapes';
import { gardenSheet } from './gardenSheet';

const WIND = {
  uWindTime: WIND_UNIFORMS.uWindTime,
  uWindStrength: WIND_UNIFORMS.uWindStrength,
};
const PARS = `attribute vec2 gardenCell;
uniform float uWindTime;
uniform float uWindStrength;`;
const CELL = '#include <uv_vertex>\n  vMapUv += gardenCell;';
/** Leaves stir a finger's breadth; a tree's sway starts far above them. */
const STIR = /* glsl */ `
  transformed.xz += uWindStrength * 0.16 * ( position.y + 0.6 ) * vec2(
    sin( uWindTime * 2.3 + position.x * 5.0 + instanceMatrix[ 3 ].x * 1.7 ),
    cos( uWindTime * 1.9 + position.z * 5.0 + instanceMatrix[ 3 ].z * 1.7 ) );
`;
/** A flower is a head or a spike: what its cell is no picture of closes to a point, and so does a daisy's second row. */
const HALF = `
  if ( leafSeed < -0.1 && ( gardenCell.x > 0.7 ) != ( leafSeed < ${((HEAD_SEED + SPIKE_SEED) / 2).toFixed(3)} ) ) transformed = vec3( 0.0 );
  if ( leafSeed < -0.1 && leafSeed > ${((HEAD_SEED + HEART_SEED) / 2).toFixed(3)} && abs( gardenCell.x - 0.25 ) < 0.1 ) transformed = vec3( 0.0 );
${SEASONS ? '  if ( leafSeed < -0.1 && !gardenPansy() ) transformed *= 1.0 - uSeasonLeaf.y; // E17: the pansies stay; the rest are over\n' : ''}`;

function create() {
  const map = gardenSheet();
  const plant = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.85,
    metalness: 0,
    envMapIntensity: 0.9,
    alphaTest: FOLIAGE_ALPHA_TEST,
    side: THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
  });
  plant.name = 'garden-plant';
  applyFoliageShading(plant, 'tree');
  // ART E17: this line goes when E17 is on for good; `gardenSeason` is in its place
  if (!SEASONS) applyLeafSeason(plant);
  const host = plant.onBeforeCompile;
  plant.onBeforeCompile = (shader, renderer) => {
    host.call(plant, shader, renderer);
    Object.assign(shader.uniforms, WIND);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${BARK_PARS}\n${PARS}`)
      .replace('#include <uv_vertex>', CELL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${STIR}${HALF}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>\n  vTreeBark = 0.0;\n${FAR_COLOUR}`
      );
    if (SEASONS) gardenSeason(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${BARK_PARS}`)
      .replace('#include <normal_fragment_begin>', NORMAL_BOTH_SIDES)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${DAY_ENDS}`);
  };
  plant.customProgramCacheKey = () =>
    `millos_garden_plant_v3_${FOLIAGE_SHADING_VERSION}_${LEAF_SEASON_VERSION}${SEASON_KEY}`;
  applyFoliageCoverage(plant);

  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map,
    alphaTest: FOLIAGE_ALPHA_TEST,
    side: THREE.DoubleSide,
  });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, WIND);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <uv_vertex>', CELL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${STIR}`);
  };
  depth.customProgramCacheKey = () => `millos_garden_plant_depth_v1${SEASON_KEY}`;
  return { plant, depth };
}

let made: ReturnType<typeof create> | undefined;
/** Made on first use, so a page without the entry draws no picture and compiles nothing. */
export const gardenMaterials = () => (made ??= create());
