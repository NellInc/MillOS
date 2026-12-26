/**
 * Sun shafts through the mill hall's dusty air.
 *
 * Adapted from gokayfem/glsl-studies (MIT, https://github.com/gokayfem/glsl-studies),
 * volumes/lib/06_slatted_window and volumes/lib/00_common: single scattering
 * of a distant lamp through a bounded medium, a Henyey-Greenstein phase and a
 * slowly drifting billow density. The study cuts its beams with an analytic
 * slat mask; here the cut is the sun's own shadow map, so the beams are the
 * clerestory bays and skylights exactly as the slab receives them. The glazing
 * and skylights deliberately cast no shadow (`OptimizedFactoryInfrastructure`,
 * "SHADOW FLAGS ARE SET HERE"), which is what lets the light in.
 *
 * WHAT IT IS AND IS NOT
 *
 *   - Additive in-scatter only. No extinction is applied to the frame: the
 *     hall's tone and the atmospheric fog stay as they were tuned, and the
 *     effect can only add the beams.
 *   - Inside the hall box only (`SITE_LAYOUT.factory.bounds`). A ray that never
 *     enters it returns before the march, so exterior views cost one slab test.
 *   - Mounted by `graphics.enableLightShafts`, which had no consumer since the
 *     cone god-rays went with the dead `components/ambient` tree. OFF in every
 *     preset (2026-11-30): three blind A/B rounds read it as a veil that greys
 *     saturated steel, with one legible beam (milling, at the dock door). The
 *     hall's walls are glazing that casts no shadow, so almost all of its air
 *     is sunlit and a beam has no edges. What would make it read: casting
 *     mullions or a dedicated occluder pass, not a different scattering
 *     number.
 *   - Its own A/B lever: `SUN_SHAFT_STRENGTH`, shared by reference and written
 *     from `perfDebug.disableLightShafts`, so `measure:surfaces
 *     --toggle-key=disableLightShafts` changes one float, not the pass list.
 *
 * Everything moves on the render clock (D-122), so the frame hold pins it.
 */
import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { SHADOW_STASH } from '../../shaders/sunShadowChunks';
import { ROOF_MASK_GLSL, roofPlane } from '../infrastructure/roofMask';

/** The sun light `SunShadowRig` owns, found by name. */
const SUN_LIGHT_NAME = 'sun-key-light';

/**
 * Art-directed scattering. `scattering` is per metre at unit density. The
 * hall's walls are mostly glazing that casts no shadow, so most of its air IS
 * sunlit at a morning sun: at 0.008 the first capture lifted the whole milling
 * frame by 11 luma levels, a veil rather than beams. At 0.0025 a 10 m lit run
 * adds about 1.5% of what the lit slab reflects side-on, so the beams through
 * the doors and roof lights carry the contrast. Halved again to 0.0012, with
 * the first metres faded in (`nearFade`), after a camera standing in a
 * doorway beam still washed the navy door column to grey: +0.04 linear, the
 * same at g 0.45 and 0.65 because Henyey-Greenstein crosses at that angle.
 */
export const SUN_SHAFTS = {
  steps: 24,
  // Restrict scattering to light entering a roof opening, away from the camera.
  scattering: 0.0048,
  /** Metres: the air in front of the camera fades in over this span. */
  nearFade: [1.5, 8] as const,
  /** Henyey-Greenstein asymmetry: flour dust scatters forward. */
  // 0.45 first: a side-scatter veil greyed saturated navy steel near the
  // camera (saturation 0.85 to 0.26, blind A/B round 2) while the one legible
  // beam looked toward the sun. 0.65 keeps that beam and cuts the veil ~3x.
  anisotropy: 0.65,
  /** Density floor and swing of the drifting billow, and its period in metres. */
  densityFloor: 0.55,
  densitySwing: 0.9,
  densityPeriod: 3.2,
} as const;

/** Same-page A/B lever, shared by reference. 0 removes the beams, nothing else. */
export const SUN_SHAFT_STRENGTH = new THREE.Uniform(1);

/** Henyey-Greenstein phase, per steradian. Mirrors the GLSL. */
export function henyeyGreenstein(mu: number, g: number): number {
  const d = 1 + g * g - 2 * g * Math.min(1, Math.max(-1, mu));
  return (1 - g * g) / (4 * Math.PI * d * Math.sqrt(d));
}

const f = (v: number) => v.toFixed(4);

/** The outer cascade's tile in the 2 x 1 shadow atlas ends at this u (sunCascades.ts). */
export const SHAFT_OUTER_TILE_U = 0.5;

/**
 * The u limit the march reads under, from the light's shadow matrix: the
 * outer tile's edge when a second cascade is stashed in row 3, else the whole
 * map. Mirrors the GLSL `uLimit`.
 */
export function shaftShadowULimit(shadowMatrix: THREE.Matrix4): number {
  return shadowMatrix.elements[SHADOW_STASH.scale] > 0.5 ? SHAFT_OUTER_TILE_U : 1;
}

const FRAGMENT = /* glsl */ `
uniform sampler2DShadow uShadow;
uniform mat4 uShadowMatrix;
uniform mat4 uInvProjection;
uniform mat4 uCameraWorld;
uniform vec3 uCameraPosition;
uniform vec3 uSunDirection;
uniform vec3 uSunRadiance;
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
uniform float uShadowBias;
uniform float uStrength;
uniform float uClock;
${ROOF_MASK_GLSL}

float sunShaftLattice( vec3 p ) {
  p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float sunShaftGrain( vec3 p ) {
  vec3 i = floor( p );
  vec3 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( mix( sunShaftLattice( i ), sunShaftLattice( i + vec3( 1, 0, 0 ) ), f.x ),
         mix( sunShaftLattice( i + vec3( 0, 1, 0 ) ), sunShaftLattice( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( sunShaftLattice( i + vec3( 0, 0, 1 ) ), sunShaftLattice( i + vec3( 1, 0, 1 ) ), f.x ),
         mix( sunShaftLattice( i + vec3( 0, 1, 1 ) ), sunShaftLattice( i + vec3( 1, 1, 1 ) ), f.x ), f.y ),
    f.z );
}
// Interleaved gradient noise: a fixed per-pixel jitter, identical every frame.
float sunShaftJitter( vec2 p ) {
  return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) );
}

void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
  outputColor = inputColor;
  if ( uStrength <= 0.0 || uSunDirection.y <= .08 || dot( uSunRadiance, vec3( 1.0 ) ) <= 0.0 ) return;

  vec4 farView = uInvProjection * vec4( uv * 2.0 - 1.0, 1.0, 1.0 );
  vec3 rayView = farView.xyz / farView.w;
  vec3 hitView = rayView * ( getViewZ( depth ) / rayView.z );
  vec3 hitWorld = ( uCameraWorld * vec4( hitView, 1.0 ) ).xyz;
  vec3 rd = hitWorld - uCameraPosition;
  float hitDistance = length( rd );
  rd /= max( hitDistance, 1e-4 );

  // The part of the ray inside the hall, and in front of the surface it hits.
  vec3 inv = 1.0 / ( rd + vec3( 1e-6 ) );
  vec3 t0 = ( uBoxMin - uCameraPosition ) * inv;
  vec3 t1 = ( uBoxMax - uCameraPosition ) * inv;
  vec3 tLow = min( t0, t1 );
  vec3 tHigh = max( t0, t1 );
  float tNear = max( max( tLow.x, tLow.y ), max( tLow.z, 0.0 ) );
  float tFar = min( min( tHigh.x, tHigh.y ), min( tHigh.z, hitDistance ) );
  if ( tFar <= tNear ) return;

  float stepLength = ( tFar - tNear ) / ${SUN_SHAFTS.steps.toFixed(1)};
  float jitter = sunShaftJitter( gl_FragCoord.xy );
  float g = ${f(SUN_SHAFTS.anisotropy)};
  float mu = dot( rd, uSunDirection );
  float denom = 1.0 + g * g - 2.0 * g * mu;
  float phase = ( 1.0 - g * g ) / ( 12.5663706 * denom * sqrt( denom ) );
  vec3 drift = vec3( 0.02, -0.035, 0.015 ) * uClock;

  float lit = 0.0;
  for ( int i = 0; i < ${SUN_SHAFTS.steps}; i++ ) {
    vec3 p = uCameraPosition + rd * ( tNear + ( float( i ) + jitter ) * stepLength );
    vec2 skylight = p.xz + uSunDirection.xz * ( (${f(roofPlane)} - p.y) / uSunDirection.y );
    float apertureWeight = millRoofMask(skylight, .65);
    if (apertureWeight <= 0.) continue;
    vec3 s = ( uShadowMatrix * vec4( p, 1.0 ) ).xyz;
    // Outside the shadow map nothing is known: no beam rather than a wall of light.
    // With two cascades (stash scale in row 3, sunShadowChunks.ts) the outer
    // tile is u in [0, 0.5]; the right half is the inner cascade's, in other
    // coordinates, so the march clamps there and reads it as unknown.
    float uLimit = uShadowMatrix[ 0 ][ 3 ] > 0.5 ? ${f(SHAFT_OUTER_TILE_U)} : 1.0;
    float known = step( 0.0, s.x ) * step( s.x, uLimit ) * step( 0.0, s.y ) * step( s.y, 1.0 ) * step( s.z, 1.0 );
    float sunlit = textureLod( uShadow, vec3( min( s.x, uLimit ), s.y, s.z + uShadowBias ), 0.0 ) * known;
    float density = ${f(SUN_SHAFTS.densityFloor)}
      + ${f(SUN_SHAFTS.densitySwing)} * sunShaftGrain( p / ${f(SUN_SHAFTS.densityPeriod)} + drift );
    float t = tNear + ( float( i ) + jitter ) * stepLength;
    lit += apertureWeight * sunlit * density * smoothstep( ${f(SUN_SHAFTS.nearFade[0])}, ${f(SUN_SHAFTS.nearFade[1])}, t );
  }
  vec3 shaft = uSunRadiance * ( ${f(SUN_SHAFTS.scattering)} * phase * lit * stepLength * uStrength );
  outputColor = vec4( inputColor.rgb + shaft, inputColor.a );
}
`;

const _sunPosition = new THREE.Vector3();
const _targetPosition = new THREE.Vector3();

export class SunShaftEffect extends Effect {
  camera: THREE.Camera | null = null;
  light: THREE.DirectionalLight | null = null;

  constructor() {
    const bounds = SITE_LAYOUT.factory.bounds;
    super('SunShaftEffect', FRAGMENT, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['uShadow', new THREE.Uniform(null)],
        ['uShadowMatrix', new THREE.Uniform(new THREE.Matrix4())],
        ['uInvProjection', new THREE.Uniform(new THREE.Matrix4())],
        ['uCameraWorld', new THREE.Uniform(new THREE.Matrix4())],
        ['uCameraPosition', new THREE.Uniform(new THREE.Vector3())],
        ['uSunDirection', new THREE.Uniform(new THREE.Vector3(0, 1, 0))],
        ['uSunRadiance', new THREE.Uniform(new THREE.Vector3())],
        ['uBoxMin', new THREE.Uniform(new THREE.Vector3(bounds.minX, bounds.minY, bounds.minZ))],
        ['uBoxMax', new THREE.Uniform(new THREE.Vector3(bounds.maxX, bounds.maxY, bounds.maxZ))],
        ['uShadowBias', new THREE.Uniform(0)],
        ['uStrength', SUN_SHAFT_STRENGTH],
        ['uClock', new THREE.Uniform(0)],
      ]),
    });
  }

  /**
   * The library calls this as the beams are drawn, just after the world. Any
   * frame hook is too early: the camera may still move after it, and on every
   * third frame (`SHADOW_REFIT_INTERVAL`) the world's own render draws the
   * sun's map again, with another matrix.
   */
  override update(): void {
    if (SUN_SHAFT_STRENGTH.value === 0) return;
    const { camera, light, uniforms: u } = this;
    const depthTexture = light?.shadow?.map?.depthTexture ?? null;
    const radiance = u.get('uSunRadiance')!.value as THREE.Vector3;
    // No light, no map yet, or a compare-less map: draw nothing.
    if (!camera || !light?.visible || !depthTexture || depthTexture.compareFunction === null) {
      radiance.set(0, 0, 0);
      return;
    }
    u.get('uShadow')!.value = depthTexture;
    (u.get('uShadowMatrix')!.value as THREE.Matrix4).copy(light.shadow.matrix);
    u.get('uShadowBias')!.value = light.shadow.bias;
    light.getWorldPosition(_sunPosition);
    light.target.getWorldPosition(_targetPosition);
    (u.get('uSunDirection')!.value as THREE.Vector3)
      .subVectors(_sunPosition, _targetPosition)
      .normalize();
    radiance.set(light.color.r, light.color.g, light.color.b).multiplyScalar(light.intensity);
    (u.get('uInvProjection')!.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
    (u.get('uCameraWorld')!.value as THREE.Matrix4).copy(camera.matrixWorld);
    (u.get('uCameraPosition')!.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
  }
}

/** Mounts the effect into the parent `EffectComposer`, and finds it the sun and the drift's clock. */
export function SunShafts() {
  const effect = useMemo(() => new SunShaftEffect(), []);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const disabled = useGraphicsStore((state) => state.graphics.perfDebug.disableLightShafts);
  const reducedMotion = useReducedMotion();
  // The dust drift's phase: render seconds, held by reduced motion and by a
  // `holdFrame` (delta 0), clamped so a long frame cannot jump it.
  const drift = useMemo(() => ({ time: 0 }), []);

  useEffect(() => {
    effect.camera = camera;
    effect.light = null;
  }, [effect, camera, scene]);
  useEffect(() => {
    SUN_SHAFT_STRENGTH.value = disabled ? 0 : 1;
  }, [disabled]);
  useEffect(
    () => () => {
      SUN_SHAFT_STRENGTH.value = 1;
      effect.dispose();
    },
    [effect]
  );

  useFrame((_, delta) => {
    if (SUN_SHAFT_STRENGTH.value === 0) return;
    if (!reducedMotion && delta > 0) drift.time += Math.min(delta, 0.1);
    effect.uniforms.get('uClock')!.value = drift.time;
    if (effect.light?.parent) return;
    const found = scene.getObjectByName(SUN_LIGHT_NAME);
    effect.light = found instanceof THREE.DirectionalLight ? found : null;
  });

  return <primitive object={effect} dispose={null} />;
}
