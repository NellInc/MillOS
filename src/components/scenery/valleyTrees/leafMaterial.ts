/**
 * One material for every branching tree in the valley, leaf and bark (art entry
 * E2), and the two that go with it in the shadow pass.
 *
 * It wears the same coats as the older foliage and in the same order: wind,
 * crown shading, world surface, coverage. Two things differ. A card is one quad
 * seen from both sides, so the back-face flip of the normal is taken out: its
 * normal is the crown's, not the card's. And the season sits on top
 * (`leafSeason.ts`).
 */

import * as THREE from 'three';
import { FOLIAGE_ALPHA_TEST } from '../../../textures/foliage';
import { composeWorldSurface } from '../../../utils/worldSurface';
import {
  applyFoliageCoverage,
  applyFoliageShading,
  FOLIAGE_SHADING_VERSION,
} from '../foliageShading';
import { artOn } from '../../../runtime/artSwitches';
import { IN_CROWN, SUN_REACH_ON } from '../../../shaders/sunReach';
import { NORMAL_BOTH_SIDES } from '../bothSides';
import { applyWindShader } from '../WindDriver';
import { applyLeafSeason, LEAF_SEASON_VERSION } from './leafSeason';
import { valleySprays } from './spraySheet';
import { TREE_YEARS } from './treeSeason';
import { applyTreeWind, TREE_WIND_VERSION } from './treeWind';

/** Height at which a tree has its full sway, metres before its own scale. */
const WIND = { heightRef: 9, strengthScale: 1 } as const;
/** E6: bough by bough, on the gust field. ART E6: the WIND lines go when E6 is on for good. */
const GUSTS = artOn('E6');
const WIND_KEY = GUSTS ? `_${TREE_WIND_VERSION}` : '';

/** Bump by hand when either of the two below changes. */
const TREE_LIGHT_VERSION = 'light21';

/** Air takes the colour out of a far crown before the haze takes its tone: a quarter by 260 m. */
export const FAR_COLOUR = /* glsl */ `
  vColor.rgb = mix( vColor.rgb, vec3( 0.94, 1.0, 1.04 ) * dot( vColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ),
    0.32 * smoothstep( 45.0, 260.0, - mvPosition.z ) );
`;

/** 1 on bark, 0 on a leaf: a low sun treats the two apart. With E17, 2 on twigs without leaves. */
export const BARK_PARS = 'varying float vTreeBark;';

/**
 * The two ends of the day.
 *
 * LOW SUN (the same span as `atmosphere.ts`: sine of its height 0.52 down to
 * 0.08). Orange light on a green leaf, and the light through the leaf on top of
 * it, summed to lemon, the brightest thing in the valley. The sum now closes on
 * about half of what a leaf square to the sun gives back, green held lower than
 * red: olive and gold. Bark goes grey, not orange.
 *
 * The light is held at 0 from below: smoothing reads a card's colour a little
 * outside its edge, where it can be negative, and `exp` of that was infinite, a
 * pixel that is not a number at any hour (black on Medium, a black block through
 * the glow on High and Ultra).
 *
 * AFTER DARK the sky shows a crown's outline and no green; what a lamp lights
 * keeps its colour.
 */
export const DAY_ENDS = /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
  {
    const vec3 treeLuma = vec3( 0.2126, 0.7152, 0.0722 );
    // Under a storm the day comes from the whole sky, not from the sun: that is no night.
    float treeDull = smoothstep( 0.04, 0.18, dot( ambientLightColor, treeLuma ) );
    float treeSun = dot( directionalLights[ 0 ].color, treeLuma );
    float treeDay = treeSun + treeDull;
    float treeNight = 1.0 - smoothstep( 0.05, 0.6, treeDay );
    float treeSunUp = dot( directionalLights[ 0 ].direction, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) );
    float treeLow = ( 1.0 - treeNight ) * ( 1.0 - smoothstep( 0.08, 0.52, treeSunUp ) );
    vec3 treeMost = max( directionalLights[ 0 ].color * diffuseColor.rgb * RECIPROCAL_PI * vec3( 0.56, 0.45, 0.5 ), vec3( 1e-5 ) );
    vec3 treeLeaf = treeMost * ( 1.0 - exp( - max( reflectedLight.directDiffuse, vec3( 0.0 ) ) / treeMost ) );
    vec3 treeBark = 0.72 * mix( reflectedLight.directDiffuse, vec3( dot( reflectedLight.directDiffuse, treeLuma ) ), 0.5 );
    reflectedLight.directDiffuse = mix( reflectedLight.directDiffuse, mix( treeLeaf, treeBark, step( 0.5, vTreeBark ) ), treeLow );
    // By day the lit ground throws some light back up under the crown and onto the bole;
    // under a storm the light comes in from every side, and no crown is black.
    float treeStorm = treeDull * ( 1.0 - smoothstep( 0.15, 1.0, treeSun ) ) * ( 1.0 - 0.65 * step( 0.5, vTreeBark ) );
    reflectedLight.indirectDiffuse *= 1.0 + ( 0.8 * clamp( vFolDepth, 0.0, 1.0 ) + 1.1 * treeStorm ) * ( 1.0 - treeNight );
${
  TREE_YEARS
    ? `    // A twig on a card catches the shade of every card before it, and a bare crown broke into
    // light and dark specks. Twigs thinner than a pixel take the light of the whole crown.
    if ( vTreeBark > 1.5 )
      reflectedLight.directDiffuse = mix( reflectedLight.directDiffuse,
        directionalLights[ 0 ].color * diffuseColor.rgb * RECIPROCAL_PI * 0.52 * smoothstep( 0.0, 0.2, treeSunUp ), 0.8 );\n`
    : ''
}    float treeSky = dot( reflectedLight.indirectDiffuse, treeLuma );
    reflectedLight.indirectDiffuse = mix( reflectedLight.indirectDiffuse, vec3( 0.42, 0.5, 0.56 ) * treeSky, 0.85 * treeNight );
  }
  #endif
`;

/** On a tree, before the night's own light. The garden's plants share the rest of `DAY_ENDS`. */
const BOLE_LIGHT = /* glsl */ `
    // A bole in the shade of its own crown was a black post; the lit ground lights it from below, warmer than the sky.
    if ( vTreeBark > 0.5 && vTreeBark < 1.5 )
      reflectedLight.indirectDiffuse *= 1.0 + uTreeCold.w * ( 1.3 + 0.3 * min( 1.0, 2.0 * uTreeCold.y ) ) * ( 1.0 - treeNight ) * vec3( 1.12, 1.0, 0.8 );
`;

/**
 * endFarm: a spray is a flat card, and seen edge-on its leaves smear into one long streak.
 * It fades as it turns its edge to the eye; its neighbours, held at other angles, fill the place.
 */
const EDGE_ON = artOn('endFarm')
  ? /* glsl */ `
  if ( vTreeBark < 0.5 ) {
    vec3 sprayFace = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
    diffuseColor.a *= smoothstep( 0.03, 0.36, abs( dot( sprayFace, normalize( vViewPosition ) ) ) );
  }
`
  : '';

/**
 * E17: a bare bough hides what its twigs really hide, never a cut-out of them. A twig finer than
 * a pixel used to be drawn a pixel wide, and a crown of them was a brown clot or, let half
 * through, a flat pane. The sheet's smaller copies hold how much of each texel is wood; it is laid
 * down in whole samples of the four a pixel has, so that a crown is close at its boughs, open at
 * its skin. Two twigs over each other hide no more than one, so what is far off is laid thicker,
 * or a whole crown would be a quarter of a pixel's haze round a post.
 */
const TWIGS = /* glsl */ `
  float twigCover = min( 1.0, mix( 1.6, 2.3, smoothstep( 50.0, 120.0, vViewPosition.z ) ) * diffuseColor.a );
  if ( vTreeBark > 1.5 ) diffuseColor.a = step( 0.125, twigCover );
`;
const TWIGS_LAID = /* glsl */ `
  if ( vTreeBark > 1.5 ) {
    // Against a low sun a bare tree is a dark drawing. Laid thin it let through the sky without
    // its glow, which is added by distance, and was mint green.
    #if NUM_DIR_LIGHTS > 0
      twigCover = min( 1.0, twigCover * ( 2.4 - 1.4 * smoothstep( 0.08, 0.52,
        dot( directionalLights[ 0 ].direction, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ) ) ) );
    #endif
    #ifdef ALPHA_TO_COVERAGE
      diffuseColor.a = floor( twigCover * 4.0 + 0.5 ) * 0.25;
      if ( diffuseColor.a == 0.0 ) discard;
    #else
      if ( twigCover < fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ) ) discard;
      diffuseColor.a = 1.0;
    #endif
  }
`;
/** The same in the shadow, by a grain that lies on the bough and does not swim. */
const TWIGS_SHADE = /* glsl */ `
  if ( vTwig > 0.5 )
    diffuseColor.a = step( fract( 52.9829189 * fract( dot( floor( vMapUv * vec2( 512.0, 128.0 ) ), vec2( 0.06711056, 0.00583715 ) ) ) ), 1.3 * diffuseColor.a );
`;

export interface TreeMaterials {
  readonly tree: THREE.MeshStandardMaterial;
  /** Draws nothing in the main pass; carries picture and cut into the shadow pass. */
  readonly shadow: THREE.MeshBasicMaterial;
  readonly depth: THREE.MeshDepthMaterial;
}

function createTreeMaterials(): TreeMaterials {
  const map = valleySprays();
  const tree = new THREE.MeshStandardMaterial({
    map,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0,
    // Sky light is all a crown's shaded side has.
    envMapIntensity: 0.9,
    alphaTest: FOLIAGE_ALPHA_TEST,
    side: THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
  });
  tree.name = 'valley-tree';
  applyWindShader(tree, { ...WIND, cacheKey: 'millos_valley_tree_wind' });
  if (GUSTS) applyTreeWind(tree);
  applyFoliageShading(tree, 'tree');
  applyLeafSeason(tree, true, TREE_YEARS);
  const host = tree.onBeforeCompile;
  tree.onBeforeCompile = (shader, renderer) => {
    host.call(tree, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${BARK_PARS}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>\n  vTreeBark = step( leafSeed, -0.5 )${TREE_YEARS ? ' + seasonBareSpray' : ''};\n${FAR_COLOUR}`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${SUN_REACH_ON ? `${IN_CROWN}\n` : ''}${BARK_PARS}${TREE_YEARS ? '\nuniform vec4 uTreeCold;' : ''}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>${EDGE_ON}${TREE_YEARS ? TWIGS : ''}`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `${TREE_YEARS ? TWIGS_LAID : ''}${NORMAL_BOTH_SIDES}`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>\n${
          TREE_YEARS
            ? DAY_ENDS.replace('    float treeSky', `${BOLE_LIGHT}    float treeSky`)
            : DAY_ENDS
        }`
      );
  };
  composeWorldSurface(tree, 'vegetation', {
    cacheKey: `millos_valley_tree_v2_${FOLIAGE_SHADING_VERSION}_${LEAF_SEASON_VERSION}_${TREE_LIGHT_VERSION}${WIND_KEY}${EDGE_ON ? '_seen1' : ''}${SUN_REACH_ON ? '_sun1' : ''}`,
    worldRest: true,
  });
  applyFoliageCoverage(tree);

  const shadow = new THREE.MeshBasicMaterial({
    map,
    alphaTest: FOLIAGE_ALPHA_TEST,
    side: THREE.DoubleSide,
    colorWrite: false,
    depthWrite: false,
  });
  shadow.name = 'valley-tree-shadow';
  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map,
    alphaTest: FOLIAGE_ALPHA_TEST,
    side: THREE.DoubleSide,
  });
  applyWindShader(depth, { ...WIND, cacheKey: 'millos_valley_tree_depth_wind' });
  if (GUSTS) applyTreeWind(depth);
  applyLeafSeason(depth, false, TREE_YEARS);
  if (TREE_YEARS) {
    const leafy = depth.onBeforeCompile;
    depth.onBeforeCompile = (shader, renderer) => {
      leafy.call(depth, shader, renderer);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vTwig;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n  vTwig = seasonBareSpray;'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vTwig;')
        .replace('#include <map_fragment>', `#include <map_fragment>${TWIGS_SHADE}`);
    };
  }
  depth.customProgramCacheKey = () =>
    `millos_valley_tree_depth_v1${TREE_YEARS ? '_twigs1' : ''}_${LEAF_SEASON_VERSION}${WIND_KEY}`;
  return { tree, shadow, depth };
}

let materials: TreeMaterials | undefined;
/** Made on first use, so a page without these trees draws no picture and compiles nothing. */
export const treeMaterials = (): TreeMaterials => (materials ??= createTreeMaterials());
