/**
 * Crown shading for every leaf, hedge and grass material (`fol` terms).
 *
 * Before this, a crown was lit like a sheet of green card: the same green on
 * the sun side and the far side, nothing darker inside, and nothing when the
 * sun stood behind it. What a broadleaf crown actually shows is three things,
 * and this injection supplies exactly those:
 *
 * 1. OCCLUSION BY DEPTH INTO THE CROWN. Sky light reaches the outer leaves and
 *    very little of it the inner and lower ones. `folDepth` (0 on the skin,
 *    toward 1 at the core and under the crown; `leafCloud.ts` writes it as the
 *    normal's length, 1 + depth, so an unencoded geometry reads 0)
 *    scales the indirect diffuse down to 30% at the core, and the direct sun a
 *    little, because the shadow map cannot resolve a crown's self-shadow past a
 *    few tens of metres.
 * 2. LIGHT THROUGH THE LEAVES. A leaf transmits a warm yellow-green when the
 *    sun is behind it. `RE_Direct` is wrapped (the macro three's own light loop
 *    calls, so every light, its shadow and the punctual culling stay exactly
 *    as `light` owns them): a forward-scattering lobe toward the viewer,
 *    strongest on the THIN outer leaves, plus a wrap that softens the
 *    terminator the way a translucent mass does. `directLight.color` already
 *    carries the shadow, so a shaded crown does not glow.
 * 3. PER-TREE TONE. A hash of the instance root gives each tree its own
 *    lightness and a hue shift between yellow-green and blue-green. It is
 *    computed in the shader from the instance matrix, not stored as
 *    `instanceColor`, because distance LOD rewrites only matrices.
 *
 * `folCrown` (visualTerm) scales all three; 0 is the material as it was.
 * Everything here is per-vertex or a few ALU in the light loop: no texture
 * fetch, no pass, no target.
 */

import * as THREE from 'three';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import {
  bindSeason,
  SEASON_LEAF_COVER,
  SEASON_LEAF_LIGHT,
  SEASON_GROWTH_VERTEX,
  SEASON_GROWTH_VERTEX_PARS,
  seasonGrowthColour,
  seasonGrowthPars,
  type SeasonGrowth,
} from '../../shaders/seasonShade';

/** The shared strength; `setVisualTerm('folCrown', 0)` removes the term. */
export const FOL_CROWN = visualTerm('folCrown');

const coverageMaterials = new Set<THREE.Material>();
/**
 * `folCoverage` (visual term): alpha to coverage on every alpha-cut leaf, card
 * and blade material. Medium and up draw into the composer's 4-sample target
 * (COMPOSER_MULTISAMPLING) and Low into the canvas's own MSAA, so a cut edge
 * resolves to five coverage levels instead of a one-bit stair that read as a
 * dither at 1:1. The canvas is opaque (`alpha: false`), so the partial alpha
 * the material writes at an edge never reaches the page. At 0 the plain alpha
 * test returns. Switching recompiles the materials (a define).
 */
export const FOL_COVERAGE = visualTerm('folCoverage');
onVisualTerm('folCoverage', (value) => {
  for (const material of coverageMaterials) setCoverage(material, value > 0.5);
});
function setCoverage(material: THREE.Material, on: boolean) {
  if (material.alphaToCoverage === on) return;
  material.alphaToCoverage = on;
  material.needsUpdate = true;
}
/** Put an alpha-tested foliage material under `folCoverage`. */
export function applyFoliageCoverage<T extends THREE.Material>(material: T): T {
  coverageMaterials.add(material);
  setCoverage(material, FOL_COVERAGE.value > 0.5);
  return material;
}

/**
 * `folLampScatter` (visual term): the light through the leaves (forward scatter
 * and diffuse transmission) comes from the sun or moon alone, and a lamp lights
 * a leaf at 0.45 of its strength. A street lamp a metre or two from a crown
 * lit it lime-yellow at night (`village`, 22:00); scatter alone was not the
 * owner (n1: 0.4% of `village` moved). A crown is a thin, sparse shell beside a
 * fitting aimed at the ground, and its pool still reads. The directional key
 * is told apart by its direction, which is exactly `directionalLights[0].direction`.
 */
export const FOL_LAMP_SCATTER = visualTerm('folLampScatter');

/**
 * `folNightFill` (visual term): after dark (the directional key's luminance
 * under 0.05, full by 0.6) the crown's depth occlusion of the sky fill falls to
 * 0.3 of its day strength. The night fill is the only light on a crown, and at
 * the day occlusion crowns read nearly black against the hill (`forecourt` at
 * 22:00: crowns luma 5 against the hill's 9.5). Under the same term the leaf
 * scatter fades out by the same night weight (the key is the moon): moonlit
 * meadow tufts glowed pale over the dark turf there.
 */
export const FOL_NIGHT_FILL = visualTerm('folNightFill');

/** Bump by hand whenever the GLSL below changes (program cache key). */
export const FOLIAGE_SHADING_VERSION = 'fol9';

const VERTEX_PARS = /* glsl */ `
varying float vFolDepth;
varying vec3 vFolTint;
uniform float uFolCrown;
float folHash12( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
`;

const VERTEX_BODY = /* glsl */ `
  vFolDepth = clamp( length( normal ) - 1.0, 0.0, 1.0 ) * uFolCrown;
  {
    #ifdef USE_INSTANCING
      vec3 folRoot = ( modelMatrix * ( instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ) ).xyz;
    #else
      vec3 folRoot = ( modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
    #endif
    vec2 folCell = floor( folRoot.xz * 2.0 );
    float folLight = folHash12( folCell + 17.0 );
    float folHue = folHash12( folCell.yx + 91.0 ) - 0.5;
    vec3 folTint = ( 0.8 + 0.42 * folLight )
      * vec3( 1.0 + 0.12 * folHue, 1.0 + 0.03 * folHue, 1.0 - 0.2 * folHue );
    vFolTint = mix( vec3( 1.0 ), folTint, uFolCrown );
  }
`;

const FRAGMENT_PARS = /* glsl */ `
varying float vFolDepth;
varying vec3 vFolTint;
uniform float uFolCrown;
uniform float uFolLampScatter;
uniform float uFolNightFill;
`;

/**
 * Placed after `<lights_physical_pars_fragment>`, so `RE_Direct_Physical` exists.
 * (Comments live here, not in the GLSL: comments inside shader strings ship.)
 * - folBack: forward scatter, looking toward the light through the outer leaves.
 * - folWrap: a translucent mass is not black just past its terminator.
 * - D-124: the key is 1.65x brighter and the fill comes from the sky alone,
 *   so forward scatter is cut 0.9 -> 0.5 and wrap 0.32+0.2 -> 0.18+0.12.
 * - folThrough: diffuse transmission. Sun through the leaf layer lights the far
 *   side of the outer leaves, view-independent, at a tenth to a fifth of the
 *   lit face, yellow-green.
 */
const FRAGMENT_LIGHT_PARS = /* glsl */ `
void RE_Direct_Foliage( const in IncidentLight lightIn, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  IncidentLight directLight = lightIn;
  float folIsKey = 1.0;
  #if NUM_DIR_LIGHTS > 0
    folIsKey = step( 0.9999, dot( lightIn.direction, directionalLights[ 0 ].direction ) );
  #endif
  directLight.color *= mix( 1.0, mix( 0.45, 1.0, folIsKey ), uFolLampScatter );
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float folNdL = dot( geometryNormal, directLight.direction );
  float folThin = 1.0 - clamp( vFolDepth * 1.5, 0.0, 1.0 );
  float folBack = pow( clamp( dot( geometryViewDir, - directLight.direction ), 0.0, 1.0 ), 3.0 );
  float folWrap = clamp( ( folNdL + 0.5 ) / 1.5, 0.0, 1.0 ) - clamp( folNdL, 0.0, 1.0 );
  vec3 folLambert = BRDF_Lambert( material.diffuseContribution );
  vec3 folTransmit = folLambert * vec3( 1.15, 1.2, 0.45 ) * folBack * folThin * 0.5;
  vec3 folThrough = folLambert * vec3( 0.95, 1.05, 0.5 )
    * clamp( - folNdL, 0.0, 1.0 ) * ( 0.1 + 0.12 * folThin );
  float folKey = mix( 1.0, folIsKey, uFolLampScatter );
  #if NUM_DIR_LIGHTS > 0
    folKey *= 1.0 - ( 1.0 - smoothstep( 0.05, 0.6, dot( directionalLights[ 0 ].color, vec3( 0.2126, 0.7152, 0.0722 ) ) ) ) * uFolNightFill;
  #endif
  reflectedLight.directDiffuse += directLight.color
    * ( ( folTransmit + folThrough ) * folKey + folLambert * folWrap * ( 0.18 + 0.12 * folThin ) ) * uFolCrown;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Foliage
#define MILLOS_SUN_BACKLIT
`;

/**
 * Edge smoothing (4 samples) also shades a pixel whose middle lies outside the
 * card and reads the card's colour there by running its slope on past the edge.
 * On a petal or a leaf seen edge-on that slope is steep, so the colour came out
 * far below 0 and left a black point beside the plant, or far above 1 and left
 * a white one. fol9 holds the colour, and the crown depth further down, to what
 * a card can be.
 */
const FRAGMENT_COLOR = /* glsl */ `
  diffuseColor.rgb = clamp( diffuseColor.rgb, 0.0, 1.0 ) * vFolTint;
`;

/**
 * three's coverage cut, smoothstep(alphaTest, alphaTest + fwidth), puts the
 * whole edge ramp INSIDE the cut-off, so every leaf lost a pixel of coverage:
 * under `folCoverage` the r1 crowns read thinner and darker. Centring the ramp
 * on the cut-off (Golus) keeps the alpha test's own coverage with a soft edge.
 */
const FRAGMENT_ALPHA_TEST = /* glsl */ `
#ifdef USE_ALPHATEST
  #ifdef ALPHA_TO_COVERAGE
    diffuseColor.a = clamp( ( diffuseColor.a - alphaTest ) / max( fwidth( diffuseColor.a ), 1e-4 ) + 0.5, 0.0, 1.0 );
    if ( diffuseColor.a == 0.0 ) discard;
  #else
    if ( diffuseColor.a < alphaTest ) discard;
  #endif
#endif
`;

/**
 * Sky light reaches the skin of the crown, not its core or its underside.
 * D-124: the sky is the only fill, so the core keeps more of it (cut
 * 0.7 -> 0.45, direct 0.3 -> 0.2): a crown's shaded side sits in the cool
 * fill at about a quarter of the lit side instead of near black.
 * Leaf sheen (fol7): a lit leaf gets lighter and yellower, never whiter. Sky
 * sheen on the cards (1.6x under D-124) turned crowns grey and frosted, so
 * both specular terms take the leaf's own hue (albedo over its largest
 * channel), the sky sheen at 0.35 and the sun's glint at 0.6.
 */
const FRAGMENT_LIGHT_END = /* glsl */ `
  {
    float folNight = 0.0;
    #if NUM_DIR_LIGHTS > 0
      folNight = ( 1.0 - smoothstep( 0.05, 0.6, dot( directionalLights[ 0 ].color, vec3( 0.2126, 0.7152, 0.0722 ) ) ) ) * uFolNightFill;
    #endif
    float folIn = clamp( vFolDepth, 0.0, 1.0 );
    float folSky = 1.0 - 0.45 * folIn * ( 1.0 - 0.7 * folNight );
    vec3 folLeafHue = diffuseColor.rgb / max( max( diffuseColor.r, diffuseColor.g ), 1e-4 );
    vec3 folSheen = mix( vec3( 1.0 ), folLeafHue * 0.35, uFolCrown );
    reflectedLight.indirectDiffuse *= folSky;
    reflectedLight.indirectSpecular *= folSky * folSheen;
    reflectedLight.directSpecular *= mix( vec3( 1.0 ), folLeafHue * 0.6, uFolCrown );
    reflectedLight.directDiffuse *= 1.0 - 0.2 * folIn;
  }
`;

type CompileHook = (
  shader: THREE.WebGLProgramParametersWithUniforms,
  renderer: THREE.WebGLRenderer
) => void;

/**
 * Compose the crown shading onto a standard material that may already carry
 * an injection (the wind). The caller owns the cache key; include
 * `FOLIAGE_SHADING_VERSION` in it. `growth` is what the year does to it (E17):
 * materials that differ in it need cache keys that differ.
 */
export function applyFoliageShading<T extends THREE.MeshStandardMaterial>(
  material: T,
  growth: SeasonGrowth = 'leaf'
): T {
  // A tree minds its own leaves; the surface only has to know it (E17).
  const grown = seasonGrowthPars(growth);
  const seasonPars = growth === 'tree' ? '' : grown;
  const host: CompileHook | null = Object.hasOwn(material, 'onBeforeCompile')
    ? (material.onBeforeCompile as CompileHook)
    : null;
  material.onBeforeCompile = (shader, renderer) => {
    host?.call(material, shader, renderer);
    shader.uniforms.uFolCrown = FOL_CROWN;
    shader.uniforms.uFolLampScatter = FOL_LAMP_SCATTER;
    shader.uniforms.uFolNightFill = FOL_NIGHT_FILL;
    if (seasonPars) bindSeason(shader.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${VERTEX_PARS}${seasonPars && SEASON_GROWTH_VERTEX_PARS}`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n${seasonPars ? VERTEX_BODY.replace(/\}\s*$/, `${SEASON_GROWTH_VERTEX}  }\n`) : VERTEX_BODY}`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
      .replace(
        '#include <lights_physical_pars_fragment>',
        `#include <lights_physical_pars_fragment>\n${FRAGMENT_LIGHT_PARS}${grown}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${FRAGMENT_COLOR}${seasonGrowthColour(growth)}`
      )
      .replace(
        '#include <alphatest_fragment>',
        FRAGMENT_ALPHA_TEST + (growth === 'leaf' ? SEASON_LEAF_COVER : '')
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>\n${FRAGMENT_LIGHT_END}${growth === 'leaf' ? SEASON_LEAF_LIGHT : ''}`
      );
  };
  material.needsUpdate = true;
  return material;
}

/** Exposed for tests: the strings injected, so a lost anchor fails a test, not a frame. */
export const FOLIAGE_SHADING_GLSL = {
  VERTEX_PARS,
  VERTEX_BODY,
  FRAGMENT_PARS,
  FRAGMENT_LIGHT_PARS,
  FRAGMENT_COLOR,
  FRAGMENT_ALPHA_TEST,
  FRAGMENT_LIGHT_END,
};
