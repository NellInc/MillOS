/**
 * The colours of the valley's year (E17), in one place for every surface that
 * wears them: the lawn, the hills and the far fields, the tufts that stand in the
 * lawn, hedges, and roofs in frost. One set of uniforms and one text, because
 * the lawn and the hill meet on a line and a tuft stands in its own turf: two
 * answers would draw a seam.
 *
 * `SeasonDriver` writes the numbers. At rest (`uSeasonCold.w` 0) nothing here
 * touches a colour. With E17 off none of it is in a shader.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { artOn } from '../runtime/artSwitches';
import type { SeasonLook } from '../simulation/seasonLook';

export const SEASON_UNIFORMS = {
  /** Turf: what the summer green is multiplied by, and how far it goes to straw. */
  uSeasonTurf: { value: new THREE.Vector4(1, 1, 1, 0) },
  /** Rime, old snow, fallen leaves, and 1 when any season is on. */
  uSeasonCold: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** Hedges and low growth: turned, bare, new leaf, blossom. */
  uSeasonLeaf: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** The gold fields on the hills: ploughed, and green with the next crop. */
  uSeasonCrop: { value: new THREE.Vector2(0, 0) },
};

export function setSeason(look: SeasonLook) {
  const { uSeasonTurf, uSeasonCold, uSeasonLeaf, uSeasonCrop } = SEASON_UNIFORMS;
  uSeasonTurf.value.set(look.turf[0], look.turf[1], look.turf[2], look.straw);
  uSeasonCold.value.set(look.frost, look.snow, look.litter, look.on ? 1 : 0);
  uSeasonLeaf.value.set(look.turn, look.bare, look.fresh, look.bloom);
  uSeasonCrop.value.set(look.ploughed, look.young);
}

/** Read once: a page has its seasons or it has not. */
export const SEASONS: boolean = artOn('E17');
/** Goes in the cache key of every program that carries the text. Bump by hand. */
export const SEASON_KEY = SEASONS ? '_year18' : '';

/** Bind to a shader that carries `SEASON_PARS`. Nothing with E17 off. */
export function bindSeason(uniforms: Record<string, THREE.IUniform>) {
  if (SEASONS) Object.assign(uniforms, SEASON_UNIFORMS);
}

const HASH = /* glsl */ `
float seasonHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
`;
/**
 * Two layers may both bring this into one program, so it declares itself once.
 * For a fragment: it measures a pixel.
 *
 * Winter is a hard frost with a little old snow. The rime takes some of the colour out of
 * everything; the snow lies only where a place holds it, and each caller says which.
 * - seasonSnow: how much of the ground the snow hides, for a place that holds \`most\` of
 *   it (0 none, 1 whole): ragged at its edge, never a blend.
 * - seasonTurf: grass, from its own summer colour. Rime picks out the hollows and, close by, the blades.
 * - seasonEarth: bare soil, gravel and stone, which are damp and keep their own colour.
 */
export const SEASON_PARS_ALWAYS = /* glsl */ `
#ifndef MILLOS_SEASON
#define MILLOS_SEASON
uniform vec4 uSeasonTurf;
uniform vec4 uSeasonCold;
uniform vec4 uSeasonLeaf;
${HASH}float seasonNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( seasonHash( i ), seasonHash( i + vec2( 1.0, 0.0 ) ), f.x ),
    mix( seasonHash( i + vec2( 0.0, 1.0 ) ), seasonHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
float seasonLie( vec2 xz ) {
  return seasonNoise( xz * 0.083 + 3.1 ) * 0.5 + seasonNoise( xz * 0.31 + 11.7 ) * 0.3
    + seasonNoise( xz * 1.35 + 5.3 ) * 0.2;
}
float seasonPixel( vec2 xz ) {
  return max( length( dFdx( xz ) ), length( dFdy( xz ) ) );
}
float seasonSnow( vec2 xz, float most, float pixel ) {
  if ( uSeasonCold.y <= 0.0 || most <= 0.0 ) return 0.0;
  float near = 1.0 - smoothstep( 0.05, 0.25, pixel );
  float torn = 0.5 * seasonNoise( xz * 0.45 + 11.7 )
    + 0.3 * mix( 0.5, seasonNoise( xz * 1.9 + 3.1 ), 1.0 - smoothstep( 0.15, 0.6, pixel ) )
    + 0.2 * mix( 0.5, seasonNoise( xz * 8.3 + 5.3 ), near );
  float edge = mix( 0.2, 0.09, near );
  return smoothstep( 0.0, 0.4, uSeasonCold.y ) * smoothstep( 0.5 - edge, 0.5 + edge, 1.15 * most - 0.075 + 0.9 * ( torn - 0.5 ) );
}
const vec3 SEASON_LUMA = vec3( 0.2126, 0.7152, 0.0722 );
// Nearly white, its blue left to the sky: a blue snow is grey in the sun and turns the cream walls yellow.
const vec3 SEASON_SNOW = vec3( 0.575, 0.595, 0.63 );
const vec3 SEASON_RIME = vec3( 0.45, 0.475, 0.495 );
// The same on grass, which is seen through it. No greener than grey, or a lawn in frost is mint.
const vec3 SEASON_HOAR = vec3( 0.5, 0.505, 0.455 );
// Where the noon sun stands, on the ground: what faces it has thawed. The light itself is the moon at night.
const vec2 SEASON_SUN = vec2( 0.342, 0.94 );
vec3 seasonLaid( vec3 c, vec2 xz, float most, float pixel ) {
  float snow = seasonSnow( xz, most, pixel );
  return mix( c, SEASON_SNOW * ( 0.88 + 0.16 * seasonNoise( xz * 1.3 + 2.9 ) ), snow * 0.92 );
}
vec3 seasonEarth( vec3 c, vec2 xz ) {
  if ( uSeasonCold.w < 0.5 ) return c;
  return mix( c * ( 1.0 - 0.16 * uSeasonLeaf.y ), SEASON_RIME, uSeasonCold.x * ( 0.08 + 0.46 * smoothstep( 0.4, 0.62, seasonLie( xz * 1.7 ) ) ) );
}
vec3 seasonTurf( vec3 c, vec2 xz ) {
  if ( uSeasonCold.w < 0.5 ) return c;
  float lie = seasonLie( xz );
  float grey = dot( c, SEASON_LUMA );
  c = mix( c, vec3( 1.32, 1.02, 0.5 ) * grey, clamp( uSeasonTurf.a * ( 0.4 + 1.2 * lie ), 0.0, 1.0 ) ) * uSeasonTurf.rgb;
  if ( uSeasonCold.x <= 0.0 ) return c;
  float pixel = seasonPixel( xz );
  float near = 1.0 - smoothstep( 0.012, 0.06, pixel );
  float blade = near * ( seasonNoise( xz * 31.0 + 5.3 ) + seasonNoise( xz * 73.0 ) - 1.0 );
  // White in the hollows, winter green and straw between them: one tone all over was paint.
  // From above, where the same patches would be smoke on the hills, it lies more evenly.
  float torn = mix( 1.8, 0.9, smoothstep( 0.06, 0.3, pixel ) );
  return mix( c, SEASON_HOAR, uSeasonCold.x * clamp( 0.7 + torn * ( lie - 0.5 ) + 0.7 * blade, 0.14, 0.95 ) );
}
#endif
`;
export const SEASON_PARS = SEASONS ? SEASON_PARS_ALWAYS : '';

/**
 * In the lawn, once it has its light (`TerrainMaterial.tsx`): where the sun has not reached,
 * under a wall, a hedge or a trunk, the rime of the night still stands. Told by how much of
 * the sun's light came through, so a cloud's shade, which lets a part of it by, is no shade.
 */
export const SEASON_TURF_SHADE = SEASONS
  ? /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
    if (uSeasonCold.x > 0.0) {
      float seasonUp = dot(directionalLights[0].direction, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
      float seasonFull = directionalLights[0].color.g * diffuseColor.g * RECIPROCAL_PI * seasonUp;
      float seasonShade = 1.0 - smoothstep(0.04, 0.3, reflectedLight.directDiffuse.g / max(seasonFull, 1e-4));
      seasonShade *= smoothstep(0.1, 0.3, seasonUp) * smoothstep(0.3, 1.0, directionalLights[0].color.g) * gTerrainGrassWeight;
      reflectedLight.indirectDiffuse *= mix(vec3(1.0), min(SEASON_RIME / max(diffuseColor.rgb, vec3(0.02)), vec3(3.0)), 0.8 * uSeasonCold.x * seasonShade);
    }
  #endif`
  : '';

/**
 * What a leaf material is, to the season. A `flower` dies back to its foot in
 * winter; a `bed` is flowers joined into one mesh, which have no foot to go to
 * and stand brown; `planted` flowers are joined too but carry their foot
 * (`seasonRoot`), and hold their green into the autumn; `meadow` is grass whose
 * picture has a fern in it; a `tree` minds its own leaves.
 */
export type SeasonGrowth =
  | 'grass'
  | 'meadow'
  | 'leaf'
  | 'flower'
  | 'bed'
  | 'planted'
  | 'needle'
  | 'tree';

/** Where the plant stands, how the surface faces, how high above its root, a number of its own, and the way from its root in its own size. */
export const SEASON_GROWTH_VERTEX_PARS = /* glsl */ `
varying vec4 vSeasonAt;
varying float vSeasonSeed;
varying vec3 vSeasonWay;
`;
/** After \`folRoot\` and \`folLight\` are known (\`foliageShading.ts\`). */
export const SEASON_GROWTH_VERTEX = /* glsl */ `
    #ifdef USE_INSTANCING
      mat4 seasonFrame = modelMatrix * instanceMatrix;
    #else
      mat4 seasonFrame = modelMatrix;
    #endif
    vSeasonAt = vec4( folRoot.xz, normalize( mat3( seasonFrame ) * normal ).y,
      ( seasonFrame * vec4( position, 1.0 ) ).y - folRoot.y );
    vSeasonSeed = folHash12( folCell + 53.0 );
    vSeasonWay = mat3( seasonFrame ) * position / length( seasonFrame[ 1 ].xyz );
`;

/**
 * Hedge, bush and the older trees. A third of a mixed hedge is holly, ivy or box
 * and stays green; the rest turns, withers to the colour of its twigs, and comes
 * out bright again, a part of it (the hawthorn) white with blossom. What is not
 * green is a petal, and has gone by winter.
 */
const leaf = (seed: string, keeps = '1.0', goes = '0.9') => /* glsl */ `
vec3 seasonLeaf( vec3 c ) {
  if ( uSeasonCold.w < 0.5 ) return c;
  float seed = ${seed};
  // Holly and ivy are hedge plants: whatever stands taller sheds. By degrees, or a shrub that
  // comes up to this height has a pink half over a blue one.
  float tall = smoothstep( 0.9, 1.8, vSeasonAt.w );
  float turns = max( tall, step( 0.3, seed ) );
  float grey = dot( c, SEASON_LUMA );
  vec3 turned = mix( vec3( 1.75, 0.88, 0.3 ), vec3( 1.62, 1.1, 0.3 ), fract( seed * 7.3 ) ) * grey * mix( 1.1, 1.65, tall );
  float leaves = seasonLeafOwn( 37.0, seed );
  c = mix( c, turned, turns * clamp( uSeasonLeaf.x * 1.7 - 0.7 * leaves, 0.0, 1.0 ) * ${goes} );
  c = mix( c, vec3( 1.1, 0.95, 0.74 ) * grey * mix( 0.85, 0.72, tall ), max( turns, step( c.g, max( c.r, c.b ) ) ) * uSeasonLeaf.y );
  c *= mix( vec3( 1.0 ), vec3( 1.2, 1.24, 0.68 ), turns * uSeasonLeaf.z * ( 1.0 - uSeasonLeaf.y ) );
  // A hedge has its hawthorn; a tall crown is no hawthorn.
  c = mix( c, vec3( 0.68, 0.66, 0.6 ), step( vSeasonAt.w, 2.0 ) * step( 0.3, seed ) * step( seed, 0.62 ) * step( leaves, uSeasonLeaf.w * 0.42 ) );
  float top = smoothstep( 0.1, 0.85, vSeasonAt.z );
  top *= ( 1.0 - 0.9 * tall ) * ${keeps};
  c = mix( c, SEASON_RIME, uSeasonCold.x * ( 0.12 + 0.24 * top ) * ( 1.0 - 0.7 * tall ) * ${keeps} );
  return mix( c, SEASON_SNOW, 0.22 * smoothstep( 0.0, 0.4, uSeasonCold.y ) * smoothstep( 0.5, 0.9, top * ( 0.45 + 0.9 * leaves ) ) );
}
`;
const NEEDLE = /* glsl */ `
vec3 seasonLeaf( vec3 c ) {
  if ( uSeasonCold.w < 0.5 ) return c;
  // Tuft by tuft: a whole tier painted white is a cone, not a tree.
  // None on the earth at a hedge's foot.
  float top = smoothstep( -0.1, 0.85, vSeasonAt.z ) * smoothstep( 0.15, 0.45, vSeasonAt.w );
  float tuft = seasonLeafOwn( 23.0, vSeasonSeed );
  // The one conifer that is gold is a larch: bare in winter, bright green in spring.
  float larch = smoothstep( 0.97, 1.06, c.r / max( c.g, 1e-4 ) );
  float grey = dot( c, SEASON_LUMA );
  c = mix( c, vec3( 1.16, 0.97, 0.8 ) * grey * 0.8, larch * uSeasonLeaf.y );
  c = mix( c, vec3( 0.72, 1.2, 0.42 ) * grey, larch * uSeasonLeaf.z * ( 1.0 - uSeasonLeaf.y ) );
  c = mix( c, SEASON_RIME, uSeasonCold.x * ( 0.1 + 0.3 * top ) * ( 0.5 + tuft ) );
  return mix( c, SEASON_SNOW, 0.42 * smoothstep( 0.0, 0.4, uSeasonCold.y ) * smoothstep( 0.5, 1.0, top * ( 0.4 + 0.9 * tuft ) ) );
}
`;
/** The fern is the last cell of the meadow's picture (`MEADOW_CELLS`): it goes russet, then brown. */
const FERN = /* glsl */ `
  if ( vMapUv.x > 0.5 && vMapUv.y > 0.5 ) {
    float frond = dot( c, SEASON_LUMA );
    c = mix( c, mix( vec3( 1.55, 0.98, 0.4 ), vec3( 1.85, 0.84, 0.34 ), vSeasonSeed ) * frond,
      0.88 * clamp( uSeasonLeaf.x * 1.6 - 0.6 * vSeasonSeed, 0.0, 1.0 ) );
    c = mix( c, vec3( 1.4, 0.92, 0.6 ) * frond * 0.8, uSeasonLeaf.y );
    return mix( c, SEASON_RIME, 0.4 * uSeasonCold.x );
  }
`;
const grass = (fern: string) => /* glsl */ `
vec3 seasonLeaf( vec3 c ) {
  if ( uSeasonCold.w < 0.5 ) return c;
${fern}  // Straw all winter, its tips white with rime.
  vec3 turf = seasonTurf( c, vSeasonAt.xy );
  vec3 straw = vec3( 1.3, 0.98, 0.56 ) * dot( c, SEASON_LUMA );
  // Long grass is hay by October, whatever the mown lawn does.
  turf = mix( turf, vec3( 1.42, 1.06, 0.46 ) * dot( c, SEASON_LUMA ), 0.62 * uSeasonLeaf.x * ( 1.0 - uSeasonLeaf.y ) );
  return mix( turf, mix( straw, SEASON_RIME, uSeasonCold.x * ( 0.2 + 0.4 * smoothstep( 0.04, 0.3, vSeasonAt.w ) ) ), 0.78 * uSeasonLeaf.y );
}
`;

/** Tells the world surface that this material sees to its own season. */
const GROWN = '#define MILLOS_SEASON_GROWN\n';
/** A leaf's own number from its place in the picture; the middle once it is under a pixel. */
const LEAF_OWN = /* glsl */ `
float seasonLeafOwn( float fine, float seed ) {
  #ifdef USE_MAP
    vec2 at = vMapUv * fine;
    float pixel = max( length( dFdx( at ) ), length( dFdy( at ) ) );
    // Rounded dabs, not the squares of a grid.
    return mix( seasonNoise( at + floor( seed * 91.0 ) ), 0.5, smoothstep( 0.6, 1.6, pixel ) );
  #else
    return 0.7;
  #endif
}
`;
/** Fragment declarations for a leaf material; empty with E17 off, one word for a tree. */
export const seasonGrowthPars = (growth: SeasonGrowth) =>
  !SEASONS
    ? ''
    : growth === 'tree'
      ? GROWN
      : `${GROWN}${SEASON_PARS_ALWAYS}\nvarying vec4 vSeasonAt;\nvarying float vSeasonSeed;\n${LEAF_OWN}${
          growth === 'grass' || growth === 'meadow'
            ? grass(growth === 'meadow' ? FERN : '')
            : growth === 'needle'
              ? NEEDLE
              : // Every flower goes, and none of them is a hawthorn.
                leaf(
                  growth === 'flower' || growth === 'bed' || growth === 'planted'
                    ? '0.65 + 0.35 * vSeasonSeed'
                    : 'vSeasonSeed',
                  // Dead stems hold little snow.
                  growth === 'bed' || growth === 'planted' ? '0.55' : '1.0',
                  growth === 'planted' ? '0.3' : '0.9'
                ) + (growth === 'leaf' ? COVER_PARS : '')
        }`;

/**
 * A crown of the older kind (the hill farms' trees, and all of them with E2 off) is a
 * haze of twigs in winter: each card hides half of what is behind it at the top, and more toward
 * the ground. Holes cut in it were dots. Not a hedge, which is lower than this and stays a wall.
 */
const COVER_PARS = 'float seasonCover = 1.0;\nvarying vec3 vSeasonWay;\n';
const THIN = /* glsl */ `
  seasonCover = 1.0 - 0.25 * floor( 2.4 * smoothstep( 1.1, 2.6, vSeasonAt.w ) ) * step( 0.5, uSeasonLeaf.y );
`;
/**
 * A crown on the hill (`hillTown.ts`), a few dozen pixels wide, whose leaves are cards. In
 * winter they are only the sheet a bare tree is drawn on, as the eye has it from here: limbs
 * from the crotch, forking into a haze of twigs that is open at its skin. Every card shows
 * the same tree, so where two overlap nothing thickens.
 */
const HILL_CROWN = /* glsl */ `
  if ( uSeasonLeaf.y > 0.5 ) {
    vec3 across = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
    float side = dot( vSeasonWay, across );
    vec2 way = vec2( side, max( vSeasonWay.y - 1.55, 0.02 ) );
    float far = length( way );
    float pixel = max( fwidth( side ), fwidth( vSeasonWay.y ) );
    float own = vSeasonSeed * 57.0;
    float lean = atan( way.x, way.y );
    float turn = lean + 0.2 * ( seasonNoise( vec2( lean * 1.4 + own, far * 0.55 ) ) - 0.5 ) * far;
    float skin = length( vec2( side / 2.05, ( vSeasonWay.y - 3.3 ) / 1.85 ) );
    skin += 0.42 * ( seasonNoise( vec2( lean * 2.6 + own, 1.0 ) ) - 0.5 ) + 0.3 * ( seasonNoise( vec2( lean * 8.0, own ) ) - 0.5 );
    // Each fork has twice the limbs, half as thick, and starts further out.
    float limbs = 0.0;
    for ( int fork = 0; fork < 3; fork ++ ) {
      float deep = float( fork );
      float many = 1.25 * exp2( deep );
      float at = turn * many + own * ( 1.0 + deep );
      float limb = floor( at );
      float line = abs( fract( at ) - 0.5 - 0.55 * ( seasonHash( vec2( limb, own + deep ) ) - 0.5 ) ) / many * far;
      float wide = 0.13 * exp2( - deep ) * ( 1.0 - 0.5 * min( 1.0, far / 3.4 ) );
      float start = 0.75 * deep * ( 0.6 + 0.8 * seasonHash( vec2( limb + 7.0, own ) ) );
      limbs = max( limbs, ( 1.0 - smoothstep( wide * 0.5, wide * 0.5 + pixel * 0.75, line ) )
        * min( 1.0, 1.25 * wide / pixel ) * smoothstep( start, start + 0.3, far ) );
    }
    float streak = seasonNoise( vec2( turn * 13.0 + own, far * 0.5 ) ) * 0.55 + seasonNoise( vec2( turn * 31.0, far * 0.8 + own ) ) * 0.45;
    float haze = ( 0.6 - 0.42 * skin * skin ) * smoothstep( 0.35, 1.5, far ) * clamp( 2.6 * ( streak - 0.27 ), 0.0, 1.3 );
    float cover = max( limbs * ( 1.0 - 0.35 * skin ), haze ) * ( 1.0 - smoothstep( 0.8, 1.05, skin ) );
    cover = floor( cover * 4.0 + 0.5 ) * 0.25;
    diffuseColor.a = step( 0.1, cover );
    #ifndef ALPHA_TO_COVERAGE
      if ( fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ) > cover ) diffuseColor.a = 0.0;
    #endif
    seasonCover = min( cover, 0.99 );
    diffuseColor.rgb = mix( vec3( 0.105, 0.08, 0.058 ), vec3( 0.175, 0.132, 0.095 ), smoothstep( 0.3, 1.0, skin ) ) * ( 0.85 + 0.3 * vSeasonSeed );
    diffuseColor.rgb = mix( diffuseColor.rgb, SEASON_RIME, 0.08 * uSeasonCold.x * smoothstep( 0.4, 1.0, skin ) );
  }
`;
/** The hill's crowns have a program of their own already: this puts the bare tree in it. */
export const seasonHillCrown = (fragment: string) =>
  SEASONS ? fragment.replace(THIN, HILL_CROWN) : fragment;
/** After the cut of a `leaf` (`foliageShading.ts`), in whole samples of the four a pixel has. */
export const SEASON_LEAF_COVER = SEASONS
  ? `
#if defined( USE_ALPHATEST ) && defined( ALPHA_TO_COVERAGE )
  if ( seasonCover < 1.0 ) diffuseColor.a = seasonCover * step( 0.4, diffuseColor.a );
#endif
`
  : '';
/** Last of its light: twigs finer than a pixel take the light of the whole crown. */
export const SEASON_LEAF_LIGHT = SEASONS
  ? /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
    if ( seasonCover < 1.0 )
      reflectedLight.directDiffuse = mix( reflectedLight.directDiffuse,
        directionalLights[ 0 ].color * diffuseColor.rgb * RECIPROCAL_PI * 0.4, 0.8 );
  #endif
`
  : '';
export const seasonGrowthColour = (growth: SeasonGrowth) =>
  !SEASONS || growth === 'tree'
    ? ''
    : `  diffuseColor.rgb = seasonLeaf( diffuseColor.rgb );\n${growth === 'leaf' ? THIN : ''}`;

/** Dies back: a third of its height is left through the winter. After the wind. */
const DIE_BACK = /* glsl */ `
  transformed *= 1.0 - 0.66 * uSeasonLeaf.y;
`;
const DIE_BACK_PLANTED = /* glsl */ `
  transformed = mix( transformed, seasonRoot, 0.5 * uSeasonLeaf.y );
`;

type Compile = (shader: THREE.WebGLProgramParametersWithUniforms) => void;
/** One more coat over whatever a material carries, with its own part in the cache key. */
function coat(material: THREE.Material, name: string, compile: Compile) {
  const host = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const key = Object.hasOwn(material, 'customProgramCacheKey')
    ? material.customProgramCacheKey
    : null;
  material.onBeforeCompile = (shader, renderer) => {
    host?.call(material, shader, renderer);
    bindSeason(shader.uniforms);
    compile(shader);
  };
  material.customProgramCacheKey = () =>
    `millos_${name}${SEASON_KEY}:${key?.call(material) ?? host?.toString() ?? ''}`;
  material.needsUpdate = true;
}

/**
 * The same for a plant whose material does not wear `applyFoliageShading`: a
 * loaded model's own, or a clipped hedge.
 */
export function applySeasonGrowth(material: THREE.Material, growth: SeasonGrowth): void {
  if (!SEASONS) return;
  const planted = growth === 'planted';
  coat(material, `season_${growth}`, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform vec4 uSeasonLeaf;\n${planted ? 'attribute vec3 seasonRoot;\n' : ''}${HASH}${SEASON_GROWTH_VERTEX_PARS}`
      )
      .replace(
        '#include <project_vertex>',
        `{
    #ifdef USE_INSTANCING
      vec3 folRoot = ( modelMatrix * ( instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ) ).xyz;
    #else
      vec3 folRoot = ( modelMatrix * vec4( ${planted ? 'seasonRoot' : 'vec3( 0.0 )'}, 1.0 ) ).xyz;
    #endif
    vec2 folCell = floor( folRoot.xz * 2.0 );
${SEASON_GROWTH_VERTEX.replace('folHash12', 'seasonHash')}${growth === 'flower' ? DIE_BACK : planted ? DIE_BACK_PLANTED : ''}}
#include <project_vertex>`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <clipping_planes_pars_fragment>',
        `#include <clipping_planes_pars_fragment>\n${seasonGrowthPars(growth)}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${seasonGrowthColour(growth)}`
      );
  });
}

/** A piece of turf laid by a prop of its own: what is green in it keeps the lawn's year. */
export function applySeasonTurf(material: THREE.Material): void {
  if (!SEASONS) return;
  coat(material, 'season_turf', (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSeasonTurfAt;')
      .replace(
        '#include <project_vertex>',
        'vSeasonTurfAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;\n#include <project_vertex>'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <clipping_planes_pars_fragment>',
        `#include <clipping_planes_pars_fragment>\n${SEASON_PARS_ALWAYS}varying vec2 vSeasonTurfAt;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  diffuseColor.rgb = mix( diffuseColor.rgb, seasonTurf( diffuseColor.rgb, vSeasonTurfAt ),
    smoothstep( 0.9, 0.98, diffuseColor.g / max( diffuseColor.r, 1e-4 ) ) );`
      );
  });
}

/**
 * A kitchen garden that is one mesh and one picture, by where its rows stand in its
 * own frame. What is `tender` yellows and is cleared by winter, canes left standing;
 * every other green stays, darker, a pale edge to its leaves. The earth is brown, and white
 * in the lines between the plants.
 */
const KITCHENS = {
  /** `twoKitchenBeds`: in each, beans behind, carrots down the middle, cabbages in front of -0.4. */
  farm: /* glsl */ `step( abs( vSeasonBed.x ), 1.35 ) * step( abs( vSeasonBed.z ), 0.95 ) * step( -0.4, vSeasonBed.z )
      * step( 0.37, vSeasonBed.y ) * max( green, step( c.g, 0.25 * c.r ) )`,
  /** `VILLAGE_ALLOTMENT_GEOMETRY`: the runner beans, marked in it (`markCleared`). */
  village: `step( 0.5, vSeasonOver.x )`,
};
/** Metres between the middles of the farm's two raised beds, along z. */
export const KITCHEN_BEDS_APART = 3;
/** Both beds as one mesh: a material with a season is not joined to its neighbours, and each would be drawn alone. */
export function twoKitchenBeds(bed: THREE.BufferGeometry): THREE.BufferGeometry {
  const other = bed.clone().translate(0, 0, KITCHEN_BEDS_APART);
  const both = mergeGeometries([bed, other])!;
  other.dispose();
  return both;
}
/**
 * What is taken off the plot for the winter, as `seasonTop`: 1 on it, 0 on the rest.
 */
export function markCleared(
  parts: readonly THREE.BufferGeometry[],
  cleared: readonly THREE.BufferGeometry[]
): void {
  for (const part of parts)
    part.setAttribute(
      'seasonTop',
      new THREE.BufferAttribute(
        new Float32Array(part.getAttribute('position').count).fill(cleared.includes(part) ? 1 : 0),
        1
      )
    );
}
/** The shadow of the village's plot: what is cleared takes its shadow with it. */
export function kitchenShade(): THREE.MeshDepthMaterial | undefined {
  if (!SEASONS) return undefined;
  const shade = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  shade.name = 'season-kitchen-shade';
  shade.onBeforeCompile = (shader) => {
    shader.uniforms.uSeasonLeaf = SEASON_UNIFORMS.uSeasonLeaf;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec4 uSeasonLeaf;\nattribute float seasonTop;'
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  if ( seasonTop > 0.5 && uSeasonLeaf.y > 0.5 ) transformed = vec3( 0.0 );'
      );
  };
  shade.customProgramCacheKey = () => 'millos_season_kitchen_shade_v3';
  return shade;
}
/**
 * The village's right-hand beds. Their roots are lifted by winter, and the leaves left
 * above the bare soil are leeks, pale at the foot.
 */
const ROOTS = /* glsl */ `    if ( vSeasonBed.y > 0.2004 && abs( vSeasonBed.x - 2.9 ) < 1.33 && min( abs( vSeasonBed.z + 0.35 ), abs( vSeasonBed.z - 3.65 ) ) < 1.33 ) {
      float root = step( 1.3 * c.g, c.r ) * step( vSeasonBed.y, 0.3 );
      c = mix( c, vec3( 0.075, 0.052, 0.038 ), root * uSeasonLeaf.y );
      c = mix( c, vec3( 0.5, 0.55, 0.36 ), green * uSeasonLeaf.y * 0.85 * ( 1.0 - smoothstep( 0.25, 0.4, vSeasonBed.y ) ) );
    }
`;
/**
 * Where old snow is held, 0 to 1. In the village it is known to the metre: midway between
 * two rows of a bed, a thin line along the top of a board, the shaded side of the shed's
 * roof. Its path is trodden bare, and only damp.
 */
const HELD = {
  village: /* glsl */ `    vec2 plot = vec2( abs( vSeasonBed.x ) - 2.9, vSeasonBed.z - ( vSeasonBed.z < 1.65 ? -0.35 : 3.65 ) );
    if ( vSeasonBed.y < 0.202 && max( abs( plot.x ), abs( plot.y ) ) < 1.4 ) {
      bool leeks = vSeasonBed.x < 0.0 && vSeasonBed.z < 1.65;
      float row = leeks ? ( plot.y + 1.06 ) / 0.53 : ( plot.y + 1.02 ) / 0.68;
      held = ( 0.35 + 0.65 * seasonNoise( vSeasonBed.xz * 2.7 + 4.0 ) ) * ( 1.0 - smoothstep( 0.03, leeks ? 0.24 : 0.19, abs( fract( row ) - 0.5 ) + 0.14 * ( own - 0.5 ) ) );
    } else if ( vSeasonBed.y > 0.245 && vSeasonBed.y < 0.255 ) {
      held = 0.72 * ( 1.0 - smoothstep( 0.012, 0.03, abs( max( abs( plot.x ), abs( plot.y ) ) - 1.462 ) ) );
    } else if ( vSeasonBed.y > 1.9 ) held = mix( 0.95, 0.5, smoothstep( -0.3, 0.5, vSeasonOver.y ) );
    else if ( vSeasonBed.y < 0.08 ) { held = 0.0; c *= 1.0 - 0.3 * uSeasonLeaf.y; }
`,
  farm: /* glsl */ `    held = step( 1.12 * c.g, c.r ) * 0.85 * ( 1.0 - smoothstep( 0.06, 0.24, abs( fract( vSeasonBed.z / 0.42 ) - 0.5 ) + 0.1 * ( own - 0.5 ) ) );
`,
};
export function applySeasonKitchen(material: THREE.Material, garden: keyof typeof KITCHENS): void {
  if (!SEASONS) return;
  const deep = garden === 'village';
  coat(material, `season_kitchen_${garden}`, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec4 vSeasonBed;${deep ? '\nattribute float seasonTop;\nvarying vec2 vSeasonOver;' : ''}`
      )
      .replace(
        '#include <project_vertex>',
        `vSeasonBed = vec4( position, normalize( mat3( modelMatrix ) * normal ).y );
  ${deep ? 'vSeasonOver = vec2( seasonTop, dot( normalize( mat3( modelMatrix ) * normal ).xz, vec2( 0.342, 0.94 ) ) );\n  ' : ''}${garden === 'farm' ? `if ( vSeasonBed.z > ${(KITCHEN_BEDS_APART / 2).toFixed(2)} ) vSeasonBed.z -= ${KITCHEN_BEDS_APART.toFixed(2)};\n` : ''}#include <project_vertex>`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <clipping_planes_pars_fragment>',
        `#include <clipping_planes_pars_fragment>\n${SEASON_PARS_ALWAYS}varying vec4 vSeasonBed;${deep ? '\nvarying vec2 vSeasonOver;' : ''}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  if ( uSeasonCold.w > 0.5 ) {
    vec3 c = diffuseColor.rgb;
    float grey = dot( c, SEASON_LUMA );
    float green = step( 1.12 * max( c.r, c.b ), c.g );
    float tender = ${KITCHENS[garden]};
    float own = seasonNoise( vSeasonBed.xz * 13.0 + vSeasonBed.y * 9.0 );
    if ( tender > 0.5 && uSeasonLeaf.y > 0.05 + 0.9 * own ) discard;
    c = mix( c, vec3( 1.5, 1.04, 0.36 ) * grey, green * tender * clamp( uSeasonLeaf.x * 1.7 - 0.7 * own, 0.0, 1.0 ) );
    c = mix( c, vec3( 0.7, 1.12, 0.66 ) * grey * 0.86, 0.75 * green * uSeasonLeaf.y );
${deep ? ROOTS : ''}    float lies = smoothstep( 0.3, 0.8, vSeasonBed.w );
    float held = 0.35 * ( 1.0 - green );
${HELD[garden]}    c = mix( c, SEASON_RIME, lies * uSeasonCold.x * ( 0.06 + 0.3 * own ) );
    // The rime stands on the edge of a leaf: the high and the outer part of it.
    c = mix( c, SEASON_RIME, green * uSeasonCold.x * 0.8 * smoothstep( 0.62, 1.02, own * 0.55 + 0.85 * smoothstep( 0.26, 0.6, vSeasonBed.y ) ) );
    vec2 bed = vSeasonBed.xz + vSeasonBed.y * 0.6;
    c = seasonLaid( c, bed, held * lies * ( 1.0 - green ), seasonPixel( bed ) );
    diffuseColor.rgb = c;
  }`
      );
  });
}

/**
 * Frost and old snow on roofs, sills, copings, rails and benches. Only on what stands
 * still out of doors and faces up, `from` a height: above a person's head for a
 * material nobody has said anything of, from the ground for one that was given to the
 * rain (`weatherWet`). Never on a vehicle, in a room or under a canopy. The side of a roof
 * away from the sun is still white, thinly, with its courses showing; the sunny side has
 * let go of half of it, in level bands. What is trodden is bare and damp. Gives the cover.
 */
const ROOF = /* glsl */ `
#ifndef MILLOS_SEASON_ROOF
#define MILLOS_SEASON_ROOF
float seasonRoof( inout vec3 c, vec3 at, vec3 faces, float from ) {
  if ( uSeasonCold.w < 0.5 || uSeasonCold.x + uSeasonCold.y <= 0.0 || at.y < from || faces.y < 0.3 ) return 0.0;
  float level = smoothstep( 0.3, 0.62, faces.y );
  float pixel = max( length( dFdx( at ) ), length( dFdy( at ) ) );
  if ( at.y < 0.3 ) {
    c *= 1.0 - 0.17 * uSeasonLeaf.y;
    c = mix( c, SEASON_RIME, level * uSeasonCold.x * ( 0.08 + 0.5 * smoothstep( 0.4, 0.62, seasonLie( at.xz * 1.7 ) ) ) );
    return 0.0;
  }
  float pitched = 1.0 - smoothstep( 0.94, 0.985, faces.y );
  float sunny = pitched * smoothstep( -0.35, 0.5, dot( normalize( faces.xz + 1e-4 ), SEASON_SUN ) );
  c = mix( c, SEASON_RIME, level * uSeasonCold.x * mix( 0.42, 0.14, sunny ) * ( 0.5 + seasonLie( at.xz + at.y * 0.7 ) ) );
  // Along the eaves and up the slope: it slides and thaws course by course.
  vec2 run = vec2( dot( at.xz, normalize( vec2( - faces.z, faces.x ) + 1e-4 ) ), at.y / sqrt( max( 1.0 - faces.y * faces.y, 0.04 ) ) );
  // Round a dome the run turns with every step: there it lies as on the ground.
  float round1 = step( 0.04, length( fwidth( faces.xz ) ) / max( pixel, 1e-4 ) );
  vec2 lie = mix( at.xz, mix( run * vec2( 0.8, 1.35 ), vec2( at.x + at.z, at.y * 2.0 ), round1 ), pitched );
  float course = mix( 0.5, abs( fract( run.y / 0.26 ) - 0.5 ) * 2.0, pitched * ( 1.0 - smoothstep( 0.05, 0.13, pixel ) ) );
  float cap = seasonSnow( lie, mix( mix( 0.42, 0.71, pitched ), 0.46, sunny ) + 0.12 * ( course - 0.5 ), pixel ) * level;
  c = mix( c, SEASON_SNOW * ( 0.9 + 0.12 * seasonNoise( lie * 2.1 ) ), cap * ( 0.74 + 0.16 * course ) );
  return cap;
}
#endif
`;
/** With `SEASON_PARS` in \`worldSurface.ts\`. */
export const SEASON_ROOF_PARS = SEASONS ? ROOF : '';
/**
 * Last of all in the surface body (`worldSurface.ts`). Turf and thatch share one
 * profile with the leaves, which see to themselves: what is green is turf.
 */
export const SEASON_ROOFS = SEASONS
  ? /* glsl */ `
  #ifndef MILLOS_SEASON_GROWN
  if ( uSeasonCold.w > 0.5 && uSurfSpan.w < 0.5 && gl_FrontFacing && vSurfNormalW.y > 0.05 && !surfRainSheltered( vSurfWorld ) ) {
    float seasonGreen = uSurfRib.w > 0.0 ? smoothstep( 0.9, 0.98, diffuseColor.g / max( diffuseColor.r, 1e-4 ) ) : 0.0;
    if ( seasonGreen > 0.0 ) diffuseColor.rgb = mix( diffuseColor.rgb, seasonTurf( diffuseColor.rgb, vSurfWorld.xz ), seasonGreen );
    else {
      float seasonFrom = 2.3;
      #ifndef MILL_SEPARATE_SURFACE_FIELDS
        // A lorry's yard is gritted.
        if ( millSurfaceRows[ 2 ].w > 0.5 ) seasonFrom = uSurfSlab.x > 0.0 ? 0.3 : -0.05;
        if ( millSurfaceRows[ 2 ].w > 1.5 ) {
          diffuseColor.rgb = seasonEarth( diffuseColor.rgb, vSurfWorld.xz );
          seasonFrom = 1e3;
        }
      #endif
      float seasonCap = seasonRoof( diffuseColor.rgb, vSurfWorld, vSurfNormalW, seasonFrom );
      roughnessFactor = mix( roughnessFactor, 0.9, seasonCap );
      metalnessFactor *= 1.0 - seasonCap;
      normal = normalize( mix( normal, nonPerturbedNormal, 0.5 * seasonCap ) );
    }
  }
  #endif
`
  : '';
/**
 * The same for a building whose material is a loaded model's own. Never a vehicle's.
 * `still`: GLSL that is above 0.5 at a vertex that never moves (a windmill's sails do).
 */
export function applySeasonRoofs(material: THREE.Material, still = ''): void {
  if (!SEASONS) return;
  coat(material, `season_roofs${still}`, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSeasonRoof;\nvarying vec3 vSeasonFaces;'
      )
      .replace(
        '#include <project_vertex>',
        `{
    mat4 seasonFrame = modelMatrix;
    #ifdef USE_INSTANCING
      seasonFrame = modelMatrix * instanceMatrix;
    #endif
    vSeasonRoof = ( seasonFrame * vec4( position, 1.0 ) ).xyz;
    vSeasonFaces = normalize( mat3( seasonFrame ) * normal );
${still && `    if ( ${still} < 0.5 ) vSeasonFaces = vec3( 0.0, -1.0, 0.0 );\n`}}
#include <project_vertex>`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${SEASON_PARS_ALWAYS}${ROOF}varying vec3 vSeasonRoof;\nvarying vec3 vSeasonFaces;`
      )
      .replace(
        '#include <lights_physical_fragment>',
        `{
    // The hill's trunks (\`TRUNK\` in hillTown.ts) are boxes of the town's: a bare tree is one tone.
    #ifdef USE_COLOR
      if ( uSeasonLeaf.y > 0.0 && distance( vColor.rgb, vec3( 0.0437, 0.0296, 0.0194 ) ) < 0.003 )
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.105, 0.082, 0.064 ), uSeasonLeaf.y );
    #endif
    float seasonCap = gl_FrontFacing ? seasonRoof( diffuseColor.rgb, vSeasonRoof, normalize( vSeasonFaces ), 2.3 ) : 0.0;
    roughnessFactor = mix( roughnessFactor, 0.9, seasonCap );
    metalnessFactor *= 1.0 - seasonCap;
}
#include <lights_physical_fragment>`
      );
  });
}

/**
 * The hills. `woods` and `hedges` are how much of either is here; `sward` how much
 * is grass or crop. A wood in October is every colour from green to rust, crown by
 * crown; in winter it is the brown of twigs, a little white between them.
 */
export const SEASON_HILL_PARS = SEASONS
  ? /* glsl */ `
uniform vec2 uSeasonCrop;
// What is gold at harvest is earth in November. By Christmas a third are green with the next
// crop, half still lie ploughed and the rest is old stubble; by spring all are green.
// Two in five are then rape, in flower with the blossom.
float seasonGold( vec3 c ) { return smoothstep( 0.98, 1.2, c.r / max( c.g, 1e-4 ) ); }
// c is the ground under the crop, crop the harvest's own colour, gold how much of it stands here.
vec3 seasonField( vec3 c, vec3 crop, vec2 xz, float own, float gold ) {
  float grey = dot( crop, SEASON_LUMA );
  float winter = uSeasonLeaf.y;
  float green = max( uSeasonCrop.y * mix( 1.0, step( own, 0.32 ), winter ), winter * step( own, 0.32 ) );
  c = mix( c, mix( vec3( 0.33, 0.24, 0.16 ) * grey, vec3( 0.66, 0.57, 0.41 ) * grey, winter * step( own, 0.52 ) ), gold * uSeasonCrop.x );
  c = mix( c, vec3( 0.29, 0.42, 0.13 ) * grey, gold * green );
  // Not one yellow: thin on the poor ground. Warm, or it is the green of a highlighter.
  float stand = seasonNoise( xz * 0.021 + 7.0 ) * 0.6 + seasonNoise( xz * 0.085 + 2.0 ) * 0.4;
  c = mix( c, mix( vec3( 0.32, 0.315, 0.09 ), vec3( 0.52, 0.44, 0.115 ), smoothstep( 0.2, 0.65, stand ) ), gold * uSeasonLeaf.w * step( 0.6, own ) );
  return seasonTurf( c, xz );
}
vec3 seasonWood( vec3 c, vec2 xz, float pixel, float ever ) {
  float grey = dot( c, SEASON_LUMA );
  float crown = mix( seasonNoise( xz / 4.5 + 3.0 ), 0.5, smoothstep( 1.5, 4.5, pixel ) );
  float stand = seasonNoise( xz * 0.045 + 21.0 );
  float turns = 1.0 - ever;
  vec3 turned = mix( vec3( 2.0, 0.98, 0.32 ), vec3( 1.95, 1.42, 0.36 ), clamp( crown * 0.7 + stand * 0.5 - 0.1, 0.0, 1.0 ) ) * grey;
  c = mix( c, turned, turns * smoothstep( 0.0, 1.0, uSeasonLeaf.x * 1.5 - 0.7 * stand ) );
  c = mix( c, vec3( 1.42, 1.2, 0.86 ) * grey * ( 0.8 + 0.4 * stand ), turns * uSeasonLeaf.y );
  c *= mix( vec3( 1.0 ), vec3( 1.35, 1.6, 0.8 ), turns * uSeasonLeaf.z * ( 1.0 - uSeasonLeaf.y ) );
  return mix( c, SEASON_RIME, uSeasonCold.x * mix( 0.2, 0.12, ever ) * ( 0.4 + 1.2 * crown ) );
}
`
  : '';
/** In `hillCountry.ts`, on its own names, after everything else has its colour. Its maps are `span` metres wide. */
export const seasonHill = (span: number) =>
  SEASONS
    ? /* glsl */ `
  if ( uSeasonCold.w > 0.5 ) {
    // Without its leaves a hedge is a thinner line, and the field shows where they were.
    float seasonLine = mix( atmHedge, smoothstep( 0.35, 0.95, atmHedge ), uSeasonLeaf.y );
    float seasonStand = clamp( max( atmWood, max( seasonLine, atmCrownM ) ), 0.0, 1.0 );
    vec3 seasonGround = mix( atmAlbedo, atmCrop.rgb, uSeasonLeaf.y * clamp( atmHedge - max( atmWood, atmCrownM ), 0.0, 1.0 ) );
    float seasonOwn = fract( atmField.b * 91.7 );
    // Asked of the crop itself too: where a margin or the hill's foot has tinted it, a half-turned
    // harvest was a bright line round the field.
    float seasonSown = max( seasonGold( atmAlbedo ), smoothstep( 1.02, 1.14, atmCrop.r / max( atmCrop.g, 1e-4 ) ) * ( 1.0 - atmTurned ) );
    float seasonEdge = atmField.r * 8.0 + 1.6 * ( seasonNoise( atmXZ * 0.23 ) - 0.5 );
    vec3 seasonBank = vec3( 0.1, 0.15, 0.045 ) * ( 0.85 + 0.3 * atmMottle );
    // The foot of the hill is lawn, and stays so.
    float seasonHere = seasonSown * ( 1.0 - smoothstep( 0.6, 1.0, artFoot ) );
    vec3 seasonOpen = seasonField( mix( seasonGround, seasonBank, seasonHere * max( uSeasonCrop.x, uSeasonCrop.y ) ), seasonGround,
      atmXZ, seasonOwn, seasonSown * ( 1.0 - smoothstep( 0.05, 0.85, artFoot ) ) );
    // Rape has its tramlines, and a green headland by the hedge and along the hill's foot.
    float seasonRape = seasonHere * uSeasonLeaf.w * step( 0.6, seasonOwn );
    if ( seasonRape > 0.0 ) {
      float tram = dot( atmXZ, atmRowDir ) / 12.0;
      float worn = 0.24 * atmHillStripe( tram, max( 0.07, 1.2 * fwidth( tram ) ) ) * ( 1.0 - smoothstep( 0.2, 0.42, fwidth( tram ) ) );
      worn = max( worn, max( 1.0 - smoothstep( 2.2, 4.8, seasonEdge ), smoothstep( 0.02, 0.7, artFoot ) ) );
      seasonOpen = mix( seasonOpen, seasonBank, seasonRape * worn );
    }
    if ( uSeasonCold.y > 0.0 ) {
      // The slope that faces away from the noon sun keeps the night's hoar, and the hill's shape
      // is told by it. A soft change: from the village a hard white edge is a road or torn paper.
      float seasonLean = dot( normalize( vNormal ), normalize( ( viewMatrix * vec4( SEASON_SUN.x, 0.0, SEASON_SUN.y, 0.0 ) ).xyz ) );
      seasonOpen = mix( seasonOpen, SEASON_HOAR, 0.55 * uSeasonCold.x * atmDressSward
        * ( 1.0 - smoothstep( -0.2, 0.06, seasonLean + 0.16 * ( seasonNoise( atmXZ * 0.03 + 6.0 ) - 0.5 ) ) ) );
      // Old snow, close by: a line in each furrow, a streak in the lee of each hedge. The hedge that
      // shades this ground is looked for a few steps toward the noon sun.
      float brown = max( seasonSown * step( 0.52, seasonOwn ), smoothstep( 0.75, 0.9, atmField.a ) );
      float furrow = dot( atmXZ, atmRowDir ) / 3.2;
      float held = ( 0.18 + 0.36 * seasonNoise( atmXZ * 0.05 + 3.0 ) ) * brown * atmHillStripe( furrow + 0.12 * ( seasonNoise( atmXZ * 0.11 ) - 0.5 ), 0.24 )
        * ( 1.0 - smoothstep( 0.08, 0.24, fwidth( furrow ) ) );
      float lee = texture2D( uAtmHillField, atmUV + SEASON_SUN * ${(3.4 / span).toFixed(6)} ).r * 8.0;
      held = max( held, ( 1.0 - smoothstep( 0.9, 2.6, lee ) ) * ( 1.0 - smoothstep( 0.05, 0.18, atmFp ) )
        * ( 0.1 + 0.74 * smoothstep( 0.3, 0.72, 0.7 * seasonNoise( atmXZ * 0.052 + 9.0 ) + 0.3 * seasonNoise( atmXZ * 0.31 ) ) ) );
      seasonOpen = seasonLaid( seasonOpen, atmXZ, held * atmDressSward, atmFp );
    }
    vec3 seasonTree = seasonWood( atmAlbedo, atmXZ, atmFp, step( 0.62, seasonNoise( atmXZ * 0.021 + 40.0 ) ) );
    // A hedge is a dark line of thorn, white only along its very top.
    vec3 seasonThorn = mix( vec3( 0.1, 0.081, 0.06 ) * ( 0.65 + 0.7 * atmBush ), SEASON_RIME,
      uSeasonCold.x * ( 0.03 + 0.3 * smoothstep( 0.8, 1.0, atmHedgeTop ) * atmBush * ( 1.0 - smoothstep( 0.3, 0.9, atmFp ) ) ) );
    seasonTree = mix( seasonTree, seasonThorn, uSeasonLeaf.y * atmHedge * ( 1.0 - atmWood ) * ( 1.0 - atmCrownM ) );
    atmAlbedo = mix( seasonOpen, seasonTree, seasonStand );
  }
`
    : '';
/** In `farFields.ts`: `crop` with its `hedge` and `wood`. */
export const SEASON_FAR = SEASONS
  ? /* glsl */ `
      if ( uSeasonCold.w > 0.5 )
        crop = mix( seasonField( crop, crop, p.xz * 0.4, field.y, seasonGold( crop ) ), seasonWood( crop, p.xz * 0.4, 9.0, 0.0 ), max( wood, field.z * 0.8 ) );
`
  : '';
