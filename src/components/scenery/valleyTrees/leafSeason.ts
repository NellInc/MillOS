/**
 * The one place that decides what colour the valley's leaves are and how many
 * hang on the trees (art entry E2).
 *
 * A season sets `setLeafSeason({...})`; every tree follows in the same frame,
 * because the values are uniforms shared by reference with every material given
 * `applyLeafSeason`. The defaults change nothing: summer leaves, all of them.
 *
 * `leafSeed` is a vertex attribute, 0 to 1 per spray and -1 on bark. A crown at
 * density 0.6 keeps the sprays whose seed is under 0.6, so leaves fall in a
 * fixed order and a tree looks the same each time it is seen. A geometry with
 * no such attribute reads 0 everywhere: it takes the colour and drops nothing.
 */

import * as THREE from 'three';
import { SPRAY_TONE } from './sprayPixels';
import {
  KIND_UNIFORMS,
  TREE_SEASON_COLOUR,
  TREE_SEASON_FALL,
  TREE_SEASON_PARS,
} from './treeSeason';

export interface LeafSeason {
  /** Multiplies every leaf; white leaves the kind's own green. */
  tint?: THREE.ColorRepresentation;
  /** The colour leaves turn to. */
  turned?: THREE.ColorRepresentation;
  /** How far the turn has gone, 0 to 1. Trees turn one after another. */
  turn?: number;
  /** Share of the sprays still on the tree, 0 to 1. */
  density?: number;
}

export const LEAF_SEASON = {
  uLeafTint: { value: new THREE.Color(1, 1, 1) },
  uLeafTurned: { value: new THREE.Color(1, 1, 1) },
  uLeafTurn: { value: 0 },
  uLeafDensity: { value: 1 },
};

/** Set some or all of the season; what is left out stays as it was. */
export function setLeafSeason({ tint, turned, turn, density }: LeafSeason) {
  if (tint !== undefined) LEAF_SEASON.uLeafTint.value.set(tint);
  if (turned !== undefined) LEAF_SEASON.uLeafTurned.value.set(turned);
  if (turn !== undefined) LEAF_SEASON.uLeafTurn.value = THREE.MathUtils.clamp(turn, 0, 1);
  if (density !== undefined) LEAF_SEASON.uLeafDensity.value = THREE.MathUtils.clamp(density, 0, 1);
}

/** Bump by hand when the GLSL below changes. */
export const LEAF_SEASON_VERSION = 'season1';

const PARS = /* glsl */ `
attribute float leafSeed;
uniform vec3 uLeafTint;
uniform vec3 uLeafTurned;
uniform float uLeafTurn;
uniform float uLeafDensity;
#ifdef LEAF_FADE
  attribute float treeFade;
#endif
`;

/**
 * After the leaf's own colour is in `vColor`: each tree starts to turn at its
 * own time (`leafSeasonTree`, from where it stands), and within a tree the
 * sprays follow their seeds.
 */
const COLOUR = /* glsl */ `
  if ( leafSeed >= 0.0 ) {
    float leafSeasonTree = 0.0;
    #ifdef USE_INSTANCING
      leafSeasonTree = fract( sin( dot( floor( instanceMatrix[ 3 ].xz * 2.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    #endif
    float leafSeasonTurn = clamp( uLeafTurn * 2.0 - 0.6 * leafSeasonTree - 0.4 * leafSeed, 0.0, 1.0 );
    vColor.rgb = mix( vColor.rgb, uLeafTurned * ( 0.75 + 0.5 * leafSeed ) * ${(1 / SPRAY_TONE).toFixed(3)}, leafSeasonTurn ) * uLeafTint;
  }
`;

/**
 * Just before the vertex is projected, after the wind: a spray that has fallen,
 * or that the other level of the same tree is drawing (`treeFade`), closes to a
 * point. `treeFade` f > 0 draws the seeds from f up; f < 0 those below -f.
 */
const FALL = /* glsl */ `
  if ( leafSeed >= 0.0 ) {
    bool leafGone = leafSeed >= uLeafDensity + 1e-4 && uLeafDensity < 1.0;
    #ifdef LEAF_FADE
      leafGone = leafGone || ( treeFade > 0.0 ? leafSeed < treeFade : ( treeFade < 0.0 && leafSeed >= - treeFade ) );
    #endif
    if ( leafGone ) transformed = vec3( 0.0 );
  }
`;

type CompileHook = (
  shader: THREE.WebGLProgramParametersWithUniforms,
  renderer: THREE.WebGLRenderer
) => void;

/**
 * Put the season on a material that may already carry an injection. The caller
 * owns the cache key; include `LEAF_SEASON_VERSION` in it. `fade` also reads
 * the per-tree `treeFade` that hands a tree from one level to the next. `kinds`
 * is for the valley's forest alone, whose meshes carry `treeKind` with E17 on:
 * each kind keeps its own time and colour (`treeSeason.ts`).
 */
export function applyLeafSeason<T extends THREE.Material>(
  material: T,
  fade = false,
  kinds = false
): T {
  // ART E17: COLOUR and FALL stay for leaves of no kind; the forest's way past `kinds` goes when E17 is on for good
  const pars = kinds ? TREE_SEASON_PARS : PARS,
    colour = kinds ? TREE_SEASON_COLOUR : COLOUR,
    fall = kinds ? TREE_SEASON_FALL : FALL;
  const host: CompileHook | null = Object.hasOwn(material, 'onBeforeCompile')
    ? (material.onBeforeCompile as CompileHook)
    : null;
  material.onBeforeCompile = (shader, renderer) => {
    host?.call(material, shader, renderer);
    Object.assign(shader.uniforms, kinds ? KIND_UNIFORMS : LEAF_SEASON);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${fade ? '#define LEAF_FADE\n' : ''}${pars}`
      )
      .replace('#include <color_vertex>', `#include <color_vertex>\n${colour}`)
      .replace('#include <project_vertex>', `${fall}\n#include <project_vertex>`);
  };
  material.needsUpdate = true;
  return material;
}
