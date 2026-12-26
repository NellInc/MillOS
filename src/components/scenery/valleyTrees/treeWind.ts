/**
 * How a branching tree answers the gust field (art entry E6).
 *
 * The bole hardly moves. A bough swings from where it leaves the bole, its
 * wood and its leaves together, so no spray comes away from its twig. Leaves
 * shake on top of that, limes the most. A willow's withies hang from the crown
 * like ropes: they follow late, swing far and come back past the middle.
 *
 * `leafSway` is built with the tree: x is how far out along its bough a vertex
 * is (0 at the bole, 1 at the crown's edge), y how many metres it hangs below
 * where its strand is held, z how freely it shakes (0 on wood).
 *
 * Every number that multiplies the clock is a multiple of 0.1 (`WIND_PERIOD`).
 */
import * as THREE from 'three';
import { bindGust, GUST_GLSL } from '../../../shaders/gustField';
import { WIND_UNIFORMS } from '../WindDriver';
import type { LeafDress } from './treeLevels';
import type { TreeShape } from './treeShape';

/** Bump by hand when the GLSL below changes. */
export const TREE_WIND_VERSION = 'gust4';

/** Height at which a tree has its full lean, metres before its own scale. */
const TOP = 9;
/** A leaf on a long stalk shakes; an oak's hardly does. */
const SHAKE: Partial<Record<LeafDress['cells'][number], number>> = { heart: 1.5, birch: 1.35 };

/** `position` as x, y, z and `seed` as built by `buildTreeLevel`: -1 on wood, sprays four at a time. */
export function buildLeafSway(
  position: readonly number[],
  seed: readonly number[],
  { crown }: TreeShape,
  { habit, cells }: LeafDress
): Float32Array {
  const sway = new Float32Array(seed.length * 3);
  const shake = SHAKE[cells[0]] ?? 1;
  const reach = Math.max(crown.halfX, crown.halfZ);
  for (let i = 0; i < seed.length; ) {
    const card = seed[i] >= 0;
    for (let k = 0; k < (card ? 4 : 1); k++, i++) {
      const y = position[i * 3 + 1];
      const out = Math.hypot(position[i * 3] - crown.x, position[i * 3 + 2] - crown.z) / reach;
      sway[i * 3] = Math.min(1.2, out);
      if (habit === 'hang') {
        // The dome the withies fall from.
        const dome = crown.y + crown.halfY * (1 - 0.75 * Math.min(1.1, out) ** 2);
        if (card) sway[i * 3 + 1] = Math.max(0, dome - y);
      }
      // Corners 2 and 3 are a card's top, which is the free end unless it hangs.
      if (card) sway[i * 3 + 2] = shake * (k > 1 === (habit !== 'hang') ? 1 : 0.2);
    }
  }
  return sway;
}

const PARS = /* glsl */ `
attribute vec3 leafSway;
uniform float uWindTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
${GUST_GLSL}`;

const BEND = /* glsl */ `
{
  mat4 swayFrame = modelMatrix;
  #ifdef USE_INSTANCING
    swayFrame = modelMatrix * instanceMatrix;
  #endif
  vec3 swayAt = ( swayFrame * vec4( transformed, 1.0 ) ).xyz;
  // A tree is slow: it bends to the air that passed a moment ago.
  float swayPush = millosBlowAt( swayAt.xz + uWindDir * 3.0 );
  float swayStiff = clamp( position.y / ${TOP.toFixed(1)}, 0.0, 1.15 );
  float swayTree = dot( swayFrame[ 3 ].xz, vec2( 0.37, 0.61 ) );
  // One slow rock of the whole crown, then each side of it by itself.
  float swayRock = sin( uWindTime * 1.2 + swayTree );
  float swayBough = dot( position.xz, vec2( 0.52, 0.71 ) ) + position.y * 0.33 + swayTree;
  float swayOut = leafSway.x * leafSway.x;
  float swayAlong = swayStiff * swayStiff * ( 1.05 * swayPush + 0.18 * ( 0.3 + swayPush ) * swayRock )
    + swayOut * ( 0.52 * swayPush + 0.38 * ( 0.25 + swayPush ) * sin( uWindTime * 1.9 - swayBough ) );
  float swayUp = swayOut * ( 0.26 * ( 0.25 + swayPush ) * sin( uWindTime * 2.3 - swayBough * 1.3 ) - 0.12 * swayPush );
  float swaySide = swayOut * 0.16 * ( 0.25 + swayPush ) * sin( uWindTime * 1.6 + swayBough );

  if ( leafSway.y > 0.0 ) {
    float drop = pow( leafSway.y, 1.25 );
    float late = millosBlowAt( swayAt.xz + uWindDir * ( 4.0 + 1.6 * leafSway.y ) );
    float strand = swayTree + dot( position.xz, vec2( 0.9, 0.6 ) );
    float swing = 0.52 * late + 0.17 * ( 0.35 + late ) * sin( uWindTime * 1.3 - leafSway.y * 0.42 + strand );
    swing *= drop / sqrt( 1.0 + pow( drop * swing * uWindStrength / ( 0.6 * leafSway.y + 0.1 ), 2.0 ) );
    swayAlong += swing;
    swaySide += 0.10 * drop * ( 0.35 + late ) * sin( uWindTime * 1.1 + strand * 1.7 );
    // A strand that swings out also lifts.
    swayUp += 0.5 * swing * swing * uWindStrength / ( leafSway.y + 0.2 );
  }

  float shake = 0.115 * leafSway.z * ( 0.22 + swayPush );
  float shakeAt = leafSeed * 37.0 + swayTree;
  swayAlong += shake * sin( uWindTime * 6.1 + shakeAt );
  swayUp += shake * sin( uWindTime * 7.3 + shakeAt * 1.7 );
  swaySide += shake * sin( uWindTime * 5.2 + shakeAt * 2.3 );

  vec3 sway = uWindStrength * vec3(
    uWindDir.x * swayAlong - uWindDir.y * swaySide,
    swayUp,
    uWindDir.y * swayAlong + uWindDir.x * swaySide
  );
  // Back into the tree's own frame. A tree may be wider than tall, so each axis has its own scale.
  transformed += vec3(
    dot( swayFrame[ 0 ].xyz, sway ) / dot( swayFrame[ 0 ].xyz, swayFrame[ 0 ].xyz ),
    dot( swayFrame[ 1 ].xyz, sway ) / dot( swayFrame[ 1 ].xyz, swayFrame[ 1 ].xyz ),
    dot( swayFrame[ 2 ].xyz, sway ) / dot( swayFrame[ 2 ].xyz, swayFrame[ 2 ].xyz )
  );
  #ifdef USE_COLOR
    // Leaves turn over in a gust and show their paler backs.
    vColor.rgb *= 1.0 + min( leafSway.z, 1.0 ) * min( uWindStrength * 1.1, 0.42 ) * ( swayPush - 0.35 );
  #endif
}
`;

/** Takes the place of `applyWindShader` on the valley trees' two moving materials. `leafSeed` must be declared by a later coat. */
export function applyTreeWind(material: THREE.Material) {
  material.onBeforeCompile = (shader) => {
    const { uWindTime, uWindDir } = WIND_UNIFORMS;
    Object.assign(shader.uniforms, { uWindTime, uWindDir });
    bindGust(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${BEND}`);
  };
  material.needsUpdate = true;
}
