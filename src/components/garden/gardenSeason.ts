/**
 * What the year does to a garden plant (E17), by the kind of leaf it has, which its
 * cell of the sheet tells. Of what climbs or trails half turns in autumn and is bronze in
 * winter. Tubs, troughs and beds are planted for the winter: pansies in dark leaves, and
 * heather where lavender stood. Every plant keeps the leaves it has in summer: thinned, a
 * mound read as a stone or a cabbage, and what was left of a trail hung in the air.
 * In late summer nothing here moves a point or a colour.
 */
import type * as THREE from 'three';
import { SEASON_UNIFORMS } from '../../shaders/seasonShade';

const PARS = /* glsl */ `
uniform vec4 uSeasonLeaf;
uniform vec4 uSeasonCold;
/** Its own number, one to a plant. */
float gardenOwn() {
  return fract( sin( dot( floor( instanceMatrix[ 3 ].xyz * 5.0 ), vec3( 12.9898, 41.37, 78.233 ) ) ) * 43758.5453 );
}
bool gardenRose() { return gardenCell.x > 0.2 && gardenCell.x < 0.3; }
bool gardenHerb() { return gardenCell.x > 0.7; }
/** A bunch or a daisy is a winter pansy; every other flower is over. */
bool gardenPansy() { return gardenCell.x > 0.2 && gardenCell.x < 0.6; }
`;

const COLOUR = /* glsl */ `
  if ( leafSeed >= 0.0 && uSeasonCold.w > 0.5 ) {
    float own = gardenOwn();
    float grey = dot( vColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 green = mix( vColor.rgb, vec3( 0.86, 1.1, 0.6 ) * grey, 0.35 );
    float sheds = gardenRose() ? step( 0.5, own ) : 0.0;
    vec3 turned = gardenRose()
      ? mix( vec3( 2.0, 0.72, 0.36 ), vec3( 1.7, 1.02, 0.34 ), fract( own * 7.3 ) ) * grey
      : mix( vColor.rgb, vec3( 1.42, 1.04, 0.42 ) * grey, 0.45 * own );
    vColor.rgb = mix( vColor.rgb, turned, 0.85 * sheds * clamp( uSeasonLeaf.x * 1.7 - 0.7 * own, 0.0, 1.0 ) );
    float top = smoothstep( 0.3, 0.95, normalize( normal ).y );
    vec3 bare = sheds > 0.5
      ? mix( green, vec3( 1.32, 0.98, 0.62 ) * grey, 0.5 ) * 0.8
      : gardenHerb() ? mix( green * 0.8, mix( vec3( 0.56, 0.2, 0.36 ), vec3( 0.7, 0.5, 0.58 ), step( 0.55, fract( own * 6.1 ) ) ),
        0.45 * smoothstep( 0.5, 0.95, top ) )
      : green * 0.82;
    vColor.rgb = mix( vColor.rgb, bare, uSeasonLeaf.y );
    vColor.rgb *= mix( vec3( 1.0 ), vec3( 1.14, 1.16, 0.74 ), uSeasonLeaf.z * ( 1.0 - uSeasonLeaf.y ) );
    // Rime on the upper leaves, and a little snow on what is close and round.
    vColor.rgb = mix( vColor.rgb, vec3( 1.1, 1.16, 1.2 ), uSeasonCold.x * ( 0.03 + 0.2 * top ) );
    vColor.rgb = mix( vColor.rgb, vec3( 1.4, 1.45, 1.52 ),
      ( gardenRose() || gardenHerb() ? 0.1 : 0.2 ) * smoothstep( 0.0, 0.4, uSeasonCold.y ) * top * ( 0.35 + 0.65 * fract( own * 3.7 ) ) );
  } else if ( leafSeed < -0.1 && uSeasonLeaf.y > 0.0 ) {
    float own = fract( gardenOwn() * 11.3 );
    vColor.rgb = mix( vColor.rgb, own < 0.3 ? vec3( 0.165, 0.045, 0.2 ) : own < 0.6 ? vec3( 0.3, 0.2, 0.56 )
      : own < 0.85 ? vec3( 1.15, 1.04, 0.8 ) : vec3( 0.32, 0.035, 0.06 ), uSeasonLeaf.y );
  }
`;

/** Declares what `applyLeafSeason` would, so a material wears one or the other. `gardenCell` is the host's. */
export function gardenSeason(shader: THREE.WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, SEASON_UNIFORMS);
  shader.vertexShader = shader.vertexShader
    .replace(
      'attribute vec2 gardenCell;',
      `attribute vec2 gardenCell;\nattribute float leafSeed;\n${PARS}`
    )
    .replace('#include <color_vertex>', `#include <color_vertex>\n${COLOUR}`);
}
