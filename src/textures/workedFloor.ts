/**
 * THE WORKED FLOOR (B17): the hall's slab and the paint on it.
 *
 * What was there drew the open floor as one even grey speckle, the walkways as
 * a green film over it, and the yellow lines with a row of smooth bites taken
 * out of them. Here every 5 m slab has a shade and a shine of its own and the
 * sweep of the power trowel in it; the ways people walk are worn smooth; a few
 * long cracks start where concrete does crack; and paint is a solid coat, worn
 * through where feet and tyres cross it.
 *
 * Nothing here is laid out in cells of equal size, so no two chips are alike:
 * a chip is a rare rise in a slow noise along the edge, its outline a fast one.
 * Slab and paint ask the same functions at the same places, so a break beside a
 * joint runs on under the paint.
 */
import * as THREE from 'three';
import { FLOOR_GRIT_CELL, SURFACE_GRIT_GLSL } from '../utils/surfaceGrit';
import {
  FLOOR_CONTRACTION_PITCH,
  FLOOR_DEPTH,
  FLOOR_JOINT_PITCH,
  FLOOR_WEAR,
  FLOOR_WEAR_GLSL_FUNCTIONS,
  FLOOR_WIDTH,
  FLOUR_LINEAR,
  WEAR_PADS,
  floorTrackGlsl,
  paintWearVertexGlsl,
  type FloorPaintPlane,
} from './factoryFloorMacro';
import { CRACK_REACH, SLAB, SLAB_TEXELS, workedFloorTexture } from './workedFloorMap';

/** A number as GLSL. */
const g = (value: number): string => {
  const text = String(Number(value.toFixed(5)));
  return /[.e]/.test(text) ? text : `${text}.0`;
};
const vec = (values: readonly number[]) => `vec${values.length}( ${values.map(g).join(', ')} )`;

export const WORKED_FLOOR = {
  /** A slab's shade either side of the pour's own, and its shine. */
  slabTone: 0.2,
  slabShine: 0.2,
  /** Sand, stones and grit: half of what they were, and less where feet have polished. */
  speckle: 0.11,
  /** The trowel's arcs: a sheen that shows in raking light. */
  trowelTone: 0.03,
  trowelShine: 0.05,
  /** A path people have walked smooth. */
  footTone: 0.32,
  footRoughness: 0.26,
  /** The crack: its line (m) and the dirt that lies along it. */
  crackWidth: 0.004,
  crackInk: 0.62,
  crackDirt: 0.2,
  /** Broken edges along the joints: the deepest (m), and how dark. */
  spallDepth: 0.034,
  spallDark: 0.5,
  sealWidth: 0.015,
} as const;

/** Shared by slab and paint. Needs `halLine`, `halNoise1` and `millosGritNoise`. */
const WORKED_GLSL_FUNCTIONS = /* glsl */ `
uniform sampler2D uWorkedFloor;
// A noise that settles on its middle before its lumps are a pixel wide.
float wfNoise( vec2 p, float cell, float f ) {
  return mix( millosGritNoise( p / cell ), 0.5, smoothstep( cell * 0.4, cell * 1.1, f ) );
}
// How far a broken edge has gone back at s metres along it. Whole for metres, then
// a hand's length of ragged damage.
float wfBite( float s, float seed, float deepest, float rare ) {
  float here = smoothstep( rare, rare + 0.2, halNoise1( s / 0.47 + seed * 17.3 ) );
  return deepest * here * ( 0.25 + 0.75 * halNoise1( s / 0.052 + seed * 5.1 ) )
    + 0.003 * halNoise1( s / 0.021 + seed * 3.7 );
}
// Both sides of one sawn joint: e the signed distance to it, s along it, k which joint.
float wfSpall( float e, float s, float k, float rough, float f ) {
  float side = e < 0.0 ? 1.0 : 2.0;
  float bite = wfBite( s, k * 1.9 + side * 7.7, ${g(WORKED_FLOOR.spallDepth)}, 0.72 );
  return halLine( e, 2.0 * bite * ( 0.55 + 0.9 * rough ), f );
}
// The crack: how much of this pixel it is, and the dirt along it.
vec2 wfCrack( vec4 sheet, vec2 p, float f ) {
  float d = ( sheet.g - 0.5 ) * ${g(2 * CRACK_REACH)};
  d += ( halNoise1( ( p.x * 0.9 + p.y * 1.3 ) / 0.075 ) - 0.5 ) * 0.03
    + ( millosGritNoise( p / 0.014 ) - 0.5 ) * 0.007;
  float open = sheet.b;
  return vec2( halLine( d, ${g(WORKED_FLOOR.crackWidth)} * ( 0.35 + 0.95 * open ), f ) * smoothstep( 0.0, 0.2, open ),
    ( 1.0 - smoothstep( 0.0, 0.045, abs( d ) ) ) * open );
}`;

/** After `#include <common>` in the slab's fragment shader. */
export const WORKED_SLAB_GLSL_COMMON = /* glsl */ `
${SURFACE_GRIT_GLSL}${FLOOR_WEAR_GLSL_FUNCTIONS}${WORKED_GLSL_FUNCTIONS}`;

/**
 * The slab, after `#include <map_fragment>`. `jointRelief` is the recess in the
 * close joints; it needs `halW`, `halFoot` and gives `slabOcclusion`. Leaves
 * `halWork`, `halTyre`, `halPol`, `halBuild`, `halWearDust`, `wfFoot` and
 * `wfShine` for the passes after it.
 */
export function workedSlabGlsl(jointRelief: string, dustKeep: string): string {
  const w = FLOOR_WEAR;
  const n = WORKED_FLOOR;
  const [mills, packing] = WEAR_PADS;
  const slab = g(SLAB);
  return /* glsl */ `
vec3 halWork = texture2D( uHalFloorWorkMap, vMapUv ).rgb;
halWork.r *= ${dustKeep};
vec4 wfSheet = texture2D( uWorkedFloor, vMapUv );
// Slab metres from the sheet's corner, then world x and z, and a pixel's size in them.
vec2 halM = vMapUv * vec2( ${g(FLOOR_WIDTH)}, ${g(FLOOR_DEPTH)} );
vec2 halW = vec2( halM.x - ${g(FLOOR_WIDTH / 2)}, ${g(FLOOR_DEPTH / 2)} - halM.y );
float halFx = max( fwidth( halW.x ), 1e-5 );
float halFz = max( fwidth( halW.y ), 1e-5 );
float halFoot = max( halFx, halFz );
float halFg = sqrt( halFx * halFz );
float halTyre = 0.0;
float halPol = 0.0;
float halBuild = 0.0;
float halWearDust = 0.0;
float wfFoot = 0.0;
float wfShine = 0.0;
{
  ${jointRelief}
  // Which slab, its shade, and numbers of its own.
  vec2 wfCell = clamp( floor( halM / ${slab} ), vec2( 0.0 ), ${vec([FLOOR_WIDTH / SLAB - 1, FLOOR_DEPTH / SLAB - 1])} );
  float wfShade = texelFetch( uWorkedFloor, ivec2( wfCell * ${g(SLAB_TEXELS)} + ${g(SLAB_TEXELS / 2)} ), 0 ).a * 2.0 - 1.0;
  float wfA = millosGritHash( wfCell + 3.1 );
  float wfB = millosGritHash( wfCell + 19.7 );
  // The trowel went over it in rows, turning: arcs, one row one way and the next the other.
  vec2 wfIn = fract( halM / ${slab} ) * ${slab};
  if ( wfA > 0.5 ) wfIn = wfIn.yx;
  float wfAcross = wfIn.y / 0.86 + wfB;
  float wfRow = floor( wfAcross );
  float wfC = ( wfAcross - wfRow - 0.5 ) * 0.86;
  float wfS = wfIn.x * ( mod( wfRow, 2.0 ) * 2.0 - 1.0 ) + sqrt( max( 0.38 - wfC * wfC, 0.0 ) );
  float wfArc = ( 0.6 * halNoise1( wfS / 0.13 + wfRow * 7.3 + wfA * 40.0 )
    + 0.4 * halNoise1( wfS / 0.043 + wfRow * 3.1 + wfB * 40.0 ) - 0.5 )
    * ( 1.0 - smoothstep( 0.02, 0.09, halFg ) ) * smoothstep( 0.43, 0.3, abs( wfC ) );
  // Where people walk: worn smooth and a little dark, ragged at its sides.
  wfFoot = clamp( wfSheet.r * ( 0.7 + 0.6 * wfNoise( halW, 0.42, halFg ) ), 0.0, 1.0 );
${floorTrackGlsl()}
  float wfWorn = max( wfFoot, halPol );
  // Sand, stones and pores, a hand's width at a time, gone before they are a pixel wide.
  vec2 wfPit = halM / 0.013 + 3.7;
  float wfSand = 0.8 * millosGrit( halM, ${g(FLOOR_GRIT_CELL)} )
    + 1.2 * ( millosGritHash( floor( halM / 0.0045 ) ) * 2.0 - 1.0 ) * ( 1.0 - smoothstep( 0.004, 0.009, halFoot ) )
    - 3.0 * step( 0.965, millosGritHash( floor( wfPit ) ) ) * ( 1.0 - smoothstep( 0.12, 0.34, length( fract( wfPit ) - 0.5 ) ) )
      * ( 1.0 - smoothstep( 0.005, 0.012, halFoot ) );
  wfSand *= 1.0 - 0.6 * wfWorn;
  diffuseColor.rgb *= 1.0 + ${g(n.speckle)} * wfSand + ${g(n.slabTone)} * wfShade + ${g(n.trowelTone)} * 2.0 * wfArc;
  // One pour a shade warmer than the next.
  diffuseColor.rgb *= vec3( 1.0 ) + ( wfB - 0.5 ) * vec3( 0.05, 0.0, -0.06 );
  wfShine = ${g(n.slabShine)} * ( 0.6 * wfShade + 0.8 * ( wfA - 0.5 ) ) + ${g(n.trowelShine)} * 2.0 * wfArc;
  diffuseColor.rgb *= 1.0 - ${g(n.footTone)} * wfFoot;
  // Joints: a clean line of sealant every 10 m, a sawn cut every 5 m, and here and
  // there a broken edge beside them with rough stone in it.
  vec2 halCs = ( fract( halW / ${g(FLOOR_CONTRACTION_PITCH)} + 0.5 ) - 0.5 ) * ${g(FLOOR_CONTRACTION_PITCH)};
  vec2 halCk = floor( halW / ${g(FLOOR_CONTRACTION_PITCH)} + 0.5 );
  vec2 halJe = abs( fract( halW / ${g(FLOOR_JOINT_PITCH)} + 0.5 ) - 0.5 ) * ${g(FLOOR_JOINT_PITCH)};
  float wfRough = wfNoise( halW, 0.0085, halFg );
  float wfBroken = max( wfSpall( halCs.x, halW.y, halCk.x, wfRough, halFx ),
    wfSpall( halCs.y, halW.x, halCk.y + 31.0, wfRough, halFz ) );
  float halSeal = max( halLine( halJe.x, ${g(n.sealWidth)}, halFx ), halLine( halJe.y, ${g(n.sealWidth)}, halFz ) );
  float halCut = max( halLine( halCs.x, ${g(w.cutWidth)}, halFx ), halLine( halCs.y, ${g(w.cutWidth)}, halFz ) ) * ( 1.0 - halSeal );
  float halMargin = max( halLine( halCs.x, ${g(w.jointMarginWidth)}, halFx ), halLine( halCs.y, ${g(w.jointMarginWidth)}, halFz ) );
  vec2 wfLine = wfCrack( wfSheet, halW, halFg );
  // Dirt packed against the pads and the walls.
  float halPk = halRect( halW, ${vec(packing)} );
  float halMl = halRect( halW, ${vec(mills)} );
  float halWallD = min( ${g(FLOOR_WIDTH / 2)} - abs( halW.x ), ${g(FLOOR_DEPTH / 2)} - abs( halW.y ) );
  float halEdge = min( min( halPk, halMl ), halWallD );
  halBuild = min( 1.0, ( 1.0 - smoothstep( 0.0, ${g(w.buildLine)}, halEdge ) ) * 0.8
    + ( 1.0 - smoothstep( 0.05, ${g(w.buildHalo)}, halEdge ) ) * 0.35 );
  // Flour drifted against the packing pad (and lighter at the mills), its edge
  // ragged along the pad face, lying in the joints for a few metres out.
  float halRag = halNoise1( ( halW.x + halW.y ) / 0.6 );
  float halDrift = max( 1.0 - smoothstep( 0.1, ${g(w.flourReach)} * ( 0.6 + 0.8 * halRag ), halPk ),
    0.5 * ( 1.0 - smoothstep( 0.1, ${g(w.flourReach * 0.7)} * ( 0.6 + 0.8 * halRag ), halMl ) ) );
  float halJointFlour = ( 1.0 - smoothstep( 1.5, 7.0, halPk ) ) * max( halSeal, halCut );
  halWearDust = max( halDrift * ( 0.55 + 0.45 * wfNoise( halW, 0.06, halFg ) ), halJointFlour ) * ( 1.0 - 0.7 * wfFoot );
  diffuseColor.rgb *= 1.0 - 0.38 * slabOcclusion;
  diffuseColor.rgb *= 1.0 - wfBroken * ( ${g(n.spallDark)} - 0.5 * ( wfRough - 0.5 ) );
  diffuseColor.rgb *= 1.0 - max( max( ${g(w.sealDarken)} * halSeal, ${g(w.cutDarken)} * halCut ), ${g(w.jointMarginDarken)} * halMargin ) * ( 1.0 - halJointFlour );
  diffuseColor.rgb *= ( 1.0 - ${g(n.crackInk)} * wfLine.x ) * ( 1.0 - ${g(n.crackDirt)} * wfLine.y );
  diffuseColor.rgb *= ( 1.0 - ${g(w.tyreDarken)} * halTyre ) * ( 1.0 - ${g(w.polishDarken)} * halPol );
  diffuseColor.rgb *= ( 1.0 - ${g(w.buildDarken)} * halBuild ) * ( 1.0 - 0.6 * halWork.g );
  float halDust = max( clamp( halWork.r * ( 1.0 + 0.5 * wfSand ), 0.0, 1.0 ), halWearDust ) * ( 1.0 - 0.8 * max( halTyre, 0.7 * wfFoot ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, ${vec(FLOUR_LINEAR)}, halDust * 0.85 );
  wfShine += 0.3 * wfBroken;
}`;
}

/**
 * After `#include <aomap_fragment>`: the sun on the floor by the glass, a stop nearer to
 * the floor beside it, or it is a white sheet with neither slab nor paint in it.
 */
export const WORKED_SUN_GLSL = 'reflectedLight.directDiffuse *= 0.84;';

/** After `#include <roughnessmap_fragment>` in the slab. */
export const WORKED_SLAB_ROUGHNESS_GLSL = /* glsl */ `
roughnessFactor = clamp( roughnessFactor + wfShine, 0.16, 1.0 );
roughnessFactor = mix( roughnessFactor, ${g(WORKED_FLOOR.footRoughness)}, wfFoot * 0.7 );
roughnessFactor = mix( roughnessFactor, ${g(FLOOR_WEAR.polishRoughness)}, halPol * 0.8 );
roughnessFactor = mix( roughnessFactor, 0.55, halTyre * 0.6 );
roughnessFactor = mix( roughnessFactor, 0.9, max( halBuild * 0.7, halWork.g * 0.6 ) );
roughnessFactor = mix( roughnessFactor, 0.95, max( halWearDust, clamp( halWork.r * 1.3, 0.0, 1.0 ) ) );`;

export const WORN_PAINT = {
  /** The walkways' green, sRGB. */
  green: '#5c8a74',
  /** How far a coat has gone where feet or tyres have worn it most. */
  through: 0.56,
  /** Chips along a line's edge, metres. */
  chipDepth: 0.026,
  /** Paint rubbed thin but not through. */
  thin: 0.5,
  tyreDarken: 0.35,
  roller: 0.05,
  /** Wear nobody can keep off a painted floor, even beside the ways. */
  everywhere: 0.34,
  roughness: 0.46,
  wornRoughness: 0.68,
  /** The slab's mean tone, linear, for a paint that cannot let the slab show. */
  concrete: [0.3, 0.29, 0.27],
} as const;

const WORN_PAINT_GLSL_COMMON = /* glsl */ `
varying vec3 vHalPw;
varying vec4 vHalPq;${FLOOR_WEAR_GLSL_FUNCTIONS}${SURFACE_GRIT_GLSL}${WORKED_GLSL_FUNCTIONS}`;

/**
 * The coat's wear, before `#include <color_fragment>`: `wpCoat`, how much of this
 * pixel is paint; `wpThin`, how thin it is there; `halTyre`, the rubber on it.
 */
function wornPaintGlsl(lane: boolean): string {
  const n = WORN_PAINT;
  return /* glsl */ `
float wpCoat = 1.0;
float wpThin = 0.0;
float wpTone = 1.0;
float halTyre = 0.0;
{
  float halPol = 0.0;
  vec2 halW = vHalPw.xz;
  float halFx = max( fwidth( halW.x ), 1e-5 );
  float halFz = max( fwidth( halW.y ), 1e-5 );
  float halFg = sqrt( halFx * halFz );
${floorTrackGlsl()}
  vec4 wfSheet = texture2D( uWorkedFloor, vec2( halW.x / ${g(FLOOR_WIDTH)} + 0.5, 0.5 - halW.y / ${g(FLOOR_DEPTH)} ) );
  bool wpLongX = vHalPq.z >= vHalPq.w;
  // Worn through where the wear is more than the coat was thick, thin around it.
  float wpUse = clamp( max( wfSheet.r, 0.75 * halPol ) + 0.45 * halTyre, ${g(n.everywhere)}, 1.0 );
  // Drawn out along the way people go, and fine: boots scuff a coat away, they do not cut shapes in it.
  vec2 wpAlong = wpLongX ? vec2( halW.x * 0.26, halW.y ) : vec2( halW.x, halW.y * 0.26 );
  float wpN = 0.3 * wfNoise( wpAlong, 0.24, halFg ) + 0.33 * wfNoise( wpAlong + 9.0, 0.063, halFg )
    + 0.37 * wfNoise( halW + 23.0, 0.015, halFg );
  float wpSoft = 0.012 + 0.09 * smoothstep( 0.004, 0.06, halFg );
  float wpAt = ${g(lane ? n.through : n.through * 0.76)} * wpUse;
  float wpBare = 1.0 - smoothstep( wpAt - wpSoft, wpAt + wpSoft, wpN );
  wpThin = ${g(n.thin)} * ( 1.0 - smoothstep( wpAt, wpAt + 0.22, wpN ) ) * smoothstep( 0.0, 0.7, wpUse );
  // The band's own length and breadth, and a seed no other band has.
  vec2 halQ = vHalPq.xy;
  vec2 halE = vHalPq.zw - abs( halQ );
  vec2 halFq = max( fwidth( halQ ), vec2( 1e-5 ) );
  float wpS = wpLongX ? halQ.x : halQ.y;
  float wpC = wpLongX ? halQ.y : halQ.x;
  float wpE = wpLongX ? halE.y : halE.x;
  float wpFe = wpLongX ? halFq.y : halFq.x;
  float wpSeed = fract( dot( vHalPq.zw, vec2( 7.31, 3.17 ) ) + 0.0137 * floor( wpLongX ? halW.y : halW.x ) ) * 90.0;
  float wfRough = wfNoise( halW, 0.0085, halFg );
${
  lane
    ? // The coat stops under the middle of its yellow lines.
      `  float wpGone = 1.0 - smoothstep( 0.06, 0.08, wpE );
`
    : `  float wpGone = halLine( wpE, 2.0 * wfBite( wpS, wpSeed + ( wpC < 0.0 ? 0.0 : 11.3 ), ${g(n.chipDepth)}, 0.76 ) * ( 0.45 + 1.1 * wfRough ), wpFe );
`
}  // The slab's own joints and cracks come through it, at the very same places.
  vec2 halCs = ( fract( halW / ${g(FLOOR_CONTRACTION_PITCH)} + 0.5 ) - 0.5 ) * ${g(FLOOR_CONTRACTION_PITCH)};
  vec2 halCk = floor( halW / ${g(FLOOR_CONTRACTION_PITCH)} + 0.5 );
  float wpJoint = max( halLine( halCs.x, 0.008, halFx ), halLine( halCs.y, 0.008, halFz ) );
  float wpBroken = max( wfSpall( halCs.x, halW.y, halCk.x, wfRough, halFx ),
    wfSpall( halCs.y, halW.x, halCk.y + 31.0, wfRough, halFz ) );
  vec2 wfLine = wfCrack( wfSheet, halW, halFg );
  // Some of the coat stays in the concrete's pores where it has gone. A joint or a crack is a
  // dark line through it, not a bright one.
  wpCoat = 1.0 - max( wpBare * ( 0.66 + 0.26 * wfRough ), max( 0.8 * wpBroken, wpGone ) );
  // Roller laps, a coat heavier here than there, and dirt trodden into it.
  wpTone = 1.0 + ${g(n.roller)} * ( halHash1( floor( wpC / 0.23 ) + floor( wpSeed ) ) - 0.5 )
    + 0.2 * ( wfNoise( halW + 41.0, 0.9, halFg ) - 0.5 ) + 0.1 * ( wfNoise( halW + 57.0, 0.11, halFg ) - 0.5 )
    + 0.08 * ( wfRough - 0.5 );
  wpTone *= ( 1.0 - 0.6 * max( wpJoint, wfLine.x ) ) * ( 1.0 - 0.18 * wpUse ) * ( 1.0 - 0.25 * wfLine.y ) * ( 1.0 - ${g(n.tyreDarken)} * halTyre );
}`;
}

/** A coat that fades lets the slab under it show, yet is drawn with the solid things, under what comes after. */
export function coatOver(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  material.transparent = false;
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.SrcAlphaFactor;
  material.blendDst = THREE.OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = THREE.OneFactor;
  material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return material;
}

/**
 * Wear a floor paint, over any host injection. `lane` is a broad walkway, whose
 * edges lie under its yellow lines. A material made with `coatOver` thins to the
 * slab itself; any other has its bare places cut out. `beforeColor` and
 * `afterEmissive` let a caller add its own statements (the dock's stripes).
 */
export function applyWornPaint<T extends THREE.Material>(
  material: T,
  options: {
    readonly plane: FloorPaintPlane;
    readonly cacheKey: string;
    readonly lane?: boolean;
    readonly beforeColor?: string;
    readonly afterEmissive?: string;
  }
): T {
  const n = WORN_PAINT;
  const host = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const over = material.blending === THREE.CustomBlending;
  material.onBeforeCompile = (shader, renderer) => {
    host?.call(material, shader, renderer);
    shader.uniforms.uWorkedFloor = { value: workedFloorTexture() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHalPw;\nvarying vec4 vHalPq;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>${paintWearVertexGlsl(options.plane)}`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${WORN_PAINT_GLSL_COMMON}`)
      .replace(
        '#include <color_fragment>',
        `${wornPaintGlsl(options.lane ?? false)}
${options.beforeColor ?? ''}
diffuseColor.rgb *= wpTone;
${
  over
    ? 'diffuseColor.a *= wpCoat * ( 1.0 - wpThin );'
    : `if ( wpCoat < 0.5 ) discard;
diffuseColor.rgb = mix( diffuseColor.rgb, ${vec(n.concrete)}, wpThin );`
}
#include <color_fragment>`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix( roughnessFactor, ${g(n.wornRoughness)}, wpThin );`
      )
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${WORKED_SUN_GLSL}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance *= wpCoat * ( 1.0 - wpThin );
${options.afterEmissive ?? ''}`
      );
  };
  material.customProgramCacheKey = () => options.cacheKey;
  material.needsUpdate = true;
  return material;
}
