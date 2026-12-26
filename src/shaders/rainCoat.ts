/**
 * Rain on what stands (art finSky): roofs, boards, posts, carts.
 *
 * The ground took the rain with A8 and everything on it stayed dry. The owners of
 * some three hundred outdoor materials had asked for it long before
 * (`weatherWet: true`), and `worldSurface.ts` left them dry until somebody had
 * looked at them wet. This is how they look:
 *
 *   A ROOF takes all of it: darker, and smooth enough to give back some sky.
 *   A WALL takes it in runs, more at its foot where the drops splash up, and is dry
 *   under its eaves with a ragged edge (`RAIN_EAVES`, the farm's three buildings).
 *   WOOD AND STONE drink, so they lose more light than paint does.
 *   What faces down, and what stands inside those walls, is dry.
 *
 * Two hosts: `worldSurface.ts` for everything that wears the shared finish, and
 * `applyRainCoat` for a loaded model with a hook of its own. The field is in world
 * metres and stands still. No draw, no texture, no new program: the text sits in
 * programs that are there already, behind the wetness.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { artOn, artTerm } from '../runtime/artSwitches';
import { SURFACE_WETNESS } from './surfaceWetness';

const ON = artTerm('finSky');

/** The wetness of what stands. Shared by reference, 0 with finSky or A8 off. */
export const RAINED_WORK = {
  get value() {
    return ON.value > 0 && SURFACE_WETNESS.look.value > 0.5 ? SURFACE_WETNESS.value : 0;
  },
};

/** On a material's `userData`: it stands in the rain. A clone keeps it, a merge asks for it. */
export const RAINED_KEY = 'millosRained';

/** Light kept, and the roughness of the film, by how much a surface drinks. */
export const RAIN_COAT = {
  keepPaint: 0.76,
  keepPorous: 0.5,
  filmPaint: 0.36,
  /** A soaked wall stays matt: it faces trees and yards, and the dome has only sky to mirror. */
  filmPorous: 0.66,
  filmRoof: 0.34,
  /** A level top keeps its water: the roughness of a damp part and of one it stands on. */
  filmFlat: [0.36, 0.1],
} as const;

const [farmX, , farmZ] = SITE_LAYOUT.landmarks.farm.position;
/**
 * Roofs that keep a wall dry, world metres. The farm is turned half round, so what
 * stands at (x, z) in it stands at (farmX - x, farmZ - z). `roofs` are the lines of
 * the roof over a point that far (metres) from the ridge: height at the ridge, fall
 * a metre. Read off the shipped models.
 */
export const RAIN_EAVES = {
  barn: { x: farmX, z: farmZ, halfX: 4.7, halfZ: 5.05, wallX: 4.05, wallZ: 3.95, fall: 'x' },
  house: {
    x: farmX + 10,
    z: farmZ - 12,
    halfX: 3.05,
    halfZ: 3.0,
    wallX: 2.2,
    wallZ: 2.2,
    fall: 'z',
  },
  barnRoofs: [
    [8.05, 0.36],
    [9.6, 1.3],
  ],
  houseRoofs: [[5.05, 1]],
  /** The windmill's cap overhangs its tower all round. */
  mill: { x: farmX - 15, z: farmZ + 15, radius: 2.9, eave: 5.35 },
} as const;

const n = (value: number, digits = 3): string => value.toFixed(digits);
const under = (roofs: ReadonlyArray<readonly [number, number]>, far: string): string =>
  roofs
    .map(([ridge, fall]) => `${n(ridge)} - ${n(fall)} * ${far}`)
    .reduce((low, line) => `min( ${low}, ${line} )`);
const E = RAIN_EAVES;
const roofOver = (
  b: (typeof RAIN_EAVES)['barn' | 'house'],
  roofs: ReadonlyArray<readonly [number, number]>
): string => /* glsl */ `
  q = abs( p.xz - vec2( ${n(b.x)}, ${n(b.z)} ) );
  if ( q.x < ${n(b.halfX)} && q.y < ${n(b.halfZ)} ) {
    float roof = ${under(roofs, b.fall === 'x' ? 'q.x' : 'q.y')} - p.y;
    return vec2( roof, step( max( q.x - ${n(b.wallX)}, q.y - ${n(b.wallZ)} ), 0.0 ) * step( 0.15, roof ) );
  }`;

/** `millosRainCoat( albedo, roughness, world place, world normal, wetness )`. */
export const RAIN_COAT_GLSL = /* glsl */ `
#ifndef MILLOS_RAIN_COAT
#define MILLOS_RAIN_COAT
float rainCoatHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float rainCoatNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = p - i;
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( rainCoatHash( i ), rainCoatHash( i + vec2( 1.0, 0.0 ) ), f.x ),
    mix( rainCoatHash( i + vec2( 0.0, 1.0 ) ), rainCoatHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
// x: how far under a farm roof this lies, metres; y: whether it is indoors.
vec2 rainCoatRoof( vec3 p ) {
  vec2 q = abs( p.xz - vec2( ${n(farmX)}, ${n(farmZ)} ) );
  if ( max( q.x, q.y ) > 24.0 ) return vec2( 99.0, 0.0 );${roofOver(E.barn, E.barnRoofs)}${roofOver(E.house, E.houseRoofs)}
  if ( distance( p.xz, vec2( ${n(E.mill.x)}, ${n(E.mill.z)} ) ) < ${n(E.mill.radius)} ) return vec2( ${n(E.mill.eave)} - p.y, 0.0 );
  return vec2( 99.0, 0.0 );
}
void millosRainCoat( inout vec3 albedo, inout float rough, vec3 p, vec3 up3, float wetness ) {
  if ( wetness <= 0.0 ) return;
  float up = smoothstep( 0.12, 0.60, up3.y );
  // Runs down a wall, finer ones inside broad ones.
  // By the wall's own side: worked out of the normal, its least wobble drew wood grain.
  float along = abs( up3.x ) > abs( up3.z ) ? p.z : p.x;
  // Where a wall takes the weather and where it hardly does; the runs crowd and thin out with it.
  float bare = rainCoatNoise( vec2( along * 0.71 + 5.0, p.y * 0.23 + 19.0 ) );
  float runs = 0.6 * rainCoatNoise( vec2( along * 2.1 + bare * 2.6, p.y * 0.43 + 7.0 ) )
    + 0.4 * rainCoatNoise( vec2( along * 7.3 - bare * 3.1, p.y * 0.83 + 3.0 ) );
  // Most of the wet is what splashes up from the ground.
  float wall = min( 0.36 + 0.26 * smoothstep( 0.32, 0.74, runs ) * smoothstep( 0.2, 0.75, bare )
    + 0.52 * ( 1.0 - smoothstep( 0.12, 0.72, p.y + ( runs - 0.5 ) * 0.5 ) ), 1.0 );
  vec2 roof = rainCoatRoof( p );
  float dry = step( -0.2, roof.x ) * ( 1.0 - smoothstep( 0.7, 2.1, roof.x + ( runs - 0.5 ) * 1.1 ) );
  float soaked = wetness * mix( wall * ( 1.0 - dry ), 1.0, up )
    * ( 1.0 - smoothstep( 0.15, 0.60, -up3.y ) ) * ( 1.0 - roof.y );
  float drinks = smoothstep( 0.42, 0.80, rough );
  float luma = dot( albedo, vec3( 0.2126, 0.7152, 0.0722 ) );
  float keep = mix( ${n(RAIN_COAT.keepPaint)}, ${n(RAIN_COAT.keepPorous)}, drinks * smoothstep( 0.008, 0.07, luma ) );
  vec3 deep = max( mix( vec3( luma ), albedo, 1.13 ), vec3( 0.0 ) );
  albedo = mix( albedo, deep * keep, soaked );
  float film = mix( mix( ${n(RAIN_COAT.filmPaint)}, ${n(RAIN_COAT.filmPorous)}, drinks ), ${n(RAIN_COAT.filmRoof)}, up ) + 0.16 * ( 0.5 - runs );
  float level = smoothstep( 0.90, 0.98, up3.y );
  if ( level > 0.0 ) {
    float lies = 0.65 * rainCoatNoise( p.xz * 1.9 ) + 0.35 * rainCoatNoise( p.xz * 6.3 + 11.0 );
    film = mix( film, mix( ${n(RAIN_COAT.filmFlat[0])}, ${n(RAIN_COAT.filmFlat[1])}, smoothstep( 0.42, 0.62, lies ) ), level );
  }
  rough = mix( rough, min( rough, film ), soaked * mix( 0.8, 0.98, up ) );
}
#endif
`;

/** Rain on a loaded model whose material has a hook of its own. Nothing with finSky off. */
export function applyRainCoat(material: THREE.Material): void {
  if (!artOn('finSky')) return;
  const host = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const key = Object.hasOwn(material, 'customProgramCacheKey')
    ? material.customProgramCacheKey
    : null;
  material.onBeforeCompile = (shader, renderer) => {
    host?.call(material, shader, renderer);
    shader.uniforms.uRainCoat = RAINED_WORK;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vRainAt;\nvarying vec3 vRainUp;'
      )
      .replace(
        '#include <project_vertex>',
        `{
  mat4 rainFrame = modelMatrix;
  #ifdef USE_INSTANCING
    rainFrame = rainFrame * instanceMatrix;
  #endif
  vRainAt = ( rainFrame * vec4( transformed, 1.0 ) ).xyz;
  vRainUp = mat3( rainFrame ) * objectNormal;
}
#include <project_vertex>`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uRainCoat;\nvarying vec3 vRainAt;\nvarying vec3 vRainUp;\n${RAIN_COAT_GLSL}`
      )
      .replace(
        '#include <lights_physical_fragment>',
        `if ( uRainCoat > 0.0 ) millosRainCoat( diffuseColor.rgb, roughnessFactor, vRainAt, normalize( vRainUp ) * faceDirection, uRainCoat );
#include <lights_physical_fragment>`
      );
  };
  material.customProgramCacheKey = () =>
    `millos_rain_coat_v1:${key?.call(material) ?? host?.toString() ?? ''}`;
  material.needsUpdate = true;
}
