import * as THREE from 'three';
import { WET_LOOK, WET_LOOK_GLSL } from './wetGround';

/**
 * Wet exterior ground.
 *
 * `AtmosphereState.wetness` was read only by the water shaders, so in rain the
 * apron and roads darkened with the light and stayed matte - which reads as
 * dusk, not as wet. One shared uniform object carries a damped wetness into
 * every ground material that opts in; changing it never recompiles anything.
 *
 * Water darkens a porous surface (the film fills the pores, so less light is
 * scattered back out) and lowers its roughness toward a thin specular sheet.
 */
export const SURFACE_WETNESS = {
  value: 0,
  /** The look that wetness takes (`uWetLook`, `wetGround.ts`); bind it wherever the chunk below goes. */
  look: WET_LOOK,
};

/** Albedo kept and roughness kept at full wetness. */
export const WET_GROUND = { albedo: 0.7, roughness: 0.42 } as const;

/** Rate (1/s) at which the ground follows the weather: rain soaks in over seconds. */
export const WETTING_RATE = 0.9;

export function wetGroundResponse(wetness: number): { albedo: number; roughness: number } {
  const w = Number.isFinite(wetness) ? THREE.MathUtils.clamp(wetness, 0, 1) : 0;
  return {
    albedo: 1 - (1 - WET_GROUND.albedo) * w,
    roughness: 1 - (1 - WET_GROUND.roughness) * w,
  };
}

export function dampSurfaceWetness(current: number, target: number, delta: number): number {
  if (!Number.isFinite(target) || !Number.isFinite(delta)) return current;
  return THREE.MathUtils.damp(current, THREE.MathUtils.clamp(target, 0, 1), WETTING_RATE, delta);
}

/** Declares the uniform and `millosWetGround`; inject once per fragment shader. */
export const WET_GROUND_GLSL = /* glsl */ `
uniform float uSurfaceWetness;
void millosWetGround( inout vec3 albedo, inout float roughness ) {
  albedo *= 1.0 - ${(1 - WET_GROUND.albedo).toFixed(3)} * uSurfaceWetness;
  roughness *= 1.0 - ${(1 - WET_GROUND.roughness).toFixed(3)} * uSurfaceWetness;
}
`;

/**
 * Single-source wet puddle & storm Mill curtain-wall reflection helper shared
 * by `worldSurface.ts` and `TerrainMaterial.tsx` so terrain asphalt and poured
 * apron slabs share bit-identical wet mirror sheen and 2700K Mill bounce.
 */
// ART A8: `OLD_PUDDLE_GLSL` goes when A8 is on for good; the chunk is then `WET_LOOK_GLSL`.
export const OLD_PUDDLE_GLSL = /* glsl */ `
void millosWetPuddleReflection(
  vec3 worldPos,
  vec3 worldNormal,
  vec3 viewNormal,
  vec3 viewDir,
  float puddleMask,
  float wetFilm,
  vec3 skySample,
  inout vec3 directSpecular,
  inout vec3 indirectSpecular
) {
  float wetNdotV = clamp( dot( viewNormal, viewDir ), 0.0, 1.0 );
  float puddleFresnel = pow( 1.0 - wetNdotV, 4.0 );
  float skyLuma = dot( skySample, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec3 puddleSky = mix( vec3( skyLuma ), skySample, 0.72 );
  // Deterministic rain-beaten micro-shimmer breaks static reflections into
  // textured wet streaks across rain-soaked asphalt and concrete aprons.
  float rainShimmer = 0.84 + 0.16 * sin( worldPos.x * 7.4 + sin( worldPos.z * 5.2 ) * 1.4 )
    * cos( worldPos.z * 8.1 - sin( worldPos.x * 4.6 ) * 1.3 );
  float wetWeight = max( puddleMask, wetFilm * 0.28 );
  indirectSpecular += puddleSky * rainShimmer * ( puddleMask * ( 0.07 + 0.74 * puddleFresnel )
    + wetFilm * ( 1.0 - puddleMask ) * ( 0.022 + 0.20 * puddleFresnel ) );
  directSpecular *= 1.0 + wetWeight * ( 0.52 + 1.65 * puddleFresnel );
  // Glowing Mill glass curtain-wall & shipping-bay amber reflections stretching
  // across wet storm aprons outside the Mill at dusk/night (strictly zero indoors or dry).
  float nightStorm = 1.0 - smoothstep( 0.08, 0.28, skyLuma );
  if ( nightStorm > 0.001 && worldPos.y < 1.2 ) {
    vec2 millDelta = max( abs( worldPos.xz ) - vec2( 58.0, 48.0 ), vec2( 0.0 ) );
    float millDist = length( millDelta );
    if ( millDist > 0.01 && millDist < 58.0 ) {
      vec3 viewW = normalize( viewDir * mat3( viewMatrix ) );
      vec3 reflW = reflect( -viewW, worldNormal );
      vec2 toMill = normalize( vec2(
        clamp( worldPos.x, -56.0, 56.0 ) - worldPos.x,
        clamp( worldPos.z, -46.0, 46.0 ) - worldPos.z
      ) );
      float align = pow( max( dot( normalize( reflW.xz + vec2( 1e-4 ) ), toMill ), 0.0 ), 2.6 );
      float mullion = 0.56 + 0.44 * sin( ( worldPos.x + worldPos.z ) * 1.05 );
      float dockBay = ( 1.0 - smoothstep( 12.0, 32.0, abs( worldPos.x ) ) )
        * smoothstep( 46.0, 52.0, abs( worldPos.z ) ) * ( 1.0 - smoothstep( 68.0, 96.0, abs( worldPos.z ) ) );
      float millBounce = exp( -millDist * 0.056 ) * ( align * mullion + dockBay * 0.48 ) * nightStorm * rainShimmer;
      float puddleMirror = pow( puddleMask, 1.55 );
      indirectSpecular += vec3( 1.0, 0.56, 0.15 ) * millBounce
        * ( puddleMirror * ( 0.24 + 0.92 * puddleFresnel )
          + wetFilm * ( 1.0 - puddleMask ) * ( 0.048 + 0.18 * puddleFresnel ) );
    }
  }
}
`;

export const WET_PUDDLE_REFLECTION_GLSL = `${WET_LOOK_GLSL}${OLD_PUDDLE_GLSL}`;
