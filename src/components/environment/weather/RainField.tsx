import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import {
  createAtmosphereState,
  createCelestialState,
  sampleAtmosphere,
  sampleCelestial,
} from '../../../simulation/atmosphere';
import { SHELTER_GLSL } from '../../../simulation/rainShelters';
import { useGameSimulationStore } from '../../../stores/gameSimulationStore';
import { useGraphicsStore, type GraphicsQuality } from '../../../stores/graphicsStore';
import { RAIN_LIGHT, RAIN_LIGHT_GLSL, updateRainLight } from './rainLight';

/**
 * Falling rain (art E10), in place of `Precipitation`'s lines.
 *
 * Those were 3,200 lines of one length and one pixel, over a metre long, and
 * read as scratches on the lens. Here each drop is a sliver as wide as it is or
 * as a pixel, fainter the thinner it would be; big drops fall faster, longer
 * and brighter than small ones. Three fields share one draw: drops close to the
 * eye, drops around it, and a wide thin field that greys the far side of a yard
 * and fills a view from above.
 */
export const RAIN_FIELD = {
  perTier: { low: 5200, medium: 14000, high: 17000, ultra: 21000 } satisfies Record<
    GraphicsQuality,
    number
  >,
  /** Share of the instances in the near field and in the wide one. */
  near: 0.22,
  wide: 0.36,
  fall: 8.6,
  /** Metres a second of drift at full wind, the way `WindDriver` and the fronts go. */
  drift: 4.2,
} as const;

export function rainDrops(quality: GraphicsQuality, precipitation: number): number {
  if (!(precipitation > 0.01)) return 0;
  return Math.round(RAIN_FIELD.perTier[quality] * Math.min(1, 0.12 + 0.88 * precipitation));
}

const vertexShader = /* glsl */ `
attribute vec4 aSeed;
attribute vec2 aDrop;
uniform vec3 uTravel;
uniform vec3 uFalling;
uniform float uHard;
varying vec4 vLight;
varying vec3 vWorld;
varying float vAlong;
${RAIN_LIGHT_GLSL}
void main() {
  float broad = step( ${(2).toFixed(1)}, aDrop.y );
  float nearField = step( 1.0, aDrop.y ) - broad;
  vec3 size = mix( mix( vec3( 52.0, 30.0, 52.0 ), vec3( 15.0, 11.0, 15.0 ), nearField ),
    vec3( 130.0, 56.0, 130.0 ), broad );
  // 0.7 to 1.25: a small drop hangs, a big one plunges.
  float rate = 0.7 + 0.55 * aSeed.w;
  vec3 origin = cameraPosition - size * vec3( 0.5, 0.42, 0.5 );
  vec3 at = origin + mod( aSeed.xyz * size + uTravel * rate - origin, size );
  vec3 along = normalize( uFalling + vec3( aDrop.x - 0.5, 0.0, 0.5 - aDrop.x ) * 0.13 );
  vec3 toEye = cameraPosition - at;
  float far = max( length( toEye ), 0.05 );
  vec3 side = normalize( cross( along, toEye ) );
  float pixel = far * uPixel;
  // No drop draws a line longer than a twentieth of the view: close ones would read as scratches.
  float tall = mix( min( 0.20 + 0.34 * aSeed.w * aSeed.w, far * ( 0.03 + 0.03 * aSeed.w ) ), 0.7 + 0.5 * aSeed.w, broad );
  float real = 0.0018 + 0.0020 * aSeed.w;
  float wide = max( real, 1.2 * pixel );
  vec3 world = at + side * position.x * wide - along * position.y * tall;
  vWorld = world;
  float edge = 1.0 - smoothstep( 0.62, 1.0, 2.0 * max( abs( at.x - cameraPosition.x ), abs( at.z - cameraPosition.z ) ) / size.x );
  float shown = mix( pow( clamp( real / wide, 0.0, 1.0 ), 0.55 ) * ( 0.24 + 0.36 * aSeed.w ) * smoothstep( 1.1, 4.0, far ),
    ( 0.11 + 0.13 * aSeed.w ) * smoothstep( 14.0, 30.0, far ), broad );
  vLight = rainLight( at );
  vLight.a *= shown * edge * uHard;
  vAlong = position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4( world, 1.0 );
}
`;

const fragmentShader = /* glsl */ `
varying vec4 vLight;
varying vec3 vWorld;
varying float vAlong;
bool rainSheltered( vec3 p ) {
  float within = 0.0;
${SHELTER_GLSL}
  return within > 0.0;
}
void main() {
  float a = vLight.a * smoothstep( 0.0, 0.16, vAlong ) * ( 1.0 - smoothstep( 0.45, 1.0, vAlong ) );
  if ( a <= 0.002 || rainSheltered( vWorld ) ) discard;
  gl_FragColor = vec4( vLight.rgb, min( a, 0.9 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Seeded, so every load and both sides of a pair have the same rain. */
export function rainRandom(seed: number): () => number {
  let state = seed | 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function createRainFieldGeometry(): THREE.InstancedBufferGeometry {
  const count = RAIN_FIELD.perTier.ultra;
  const random = rainRandom(0x9e3779b9);
  const seeds = new Float32Array(count * 4);
  const drops = new Float32Array(count * 2);
  for (let i = 0; i < count; i += 1) {
    for (let k = 0; k < 4; k += 1) seeds[i * 4 + k] = random();
    // Every field keeps its share however many are drawn.
    const pick = random();
    const field = pick < RAIN_FIELD.wide ? 2 : pick < RAIN_FIELD.wide + RAIN_FIELD.near ? 1 : 0;
    drops[i * 2] = random();
    drops[i * 2 + 1] = field;
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3)
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.setAttribute('aDrop', new THREE.InstancedBufferAttribute(drops, 2));
  geometry.instanceCount = 0;
  return geometry;
}

const air = createAtmosphereState();
const celestial = createCelestialState();
const falling = new THREE.Vector3();

export function RainField() {
  const reducedMotion = useReducedMotion();
  const gl = useThree((state) => state.gl);
  const mesh = useMemo(() => {
    const material = new THREE.ShaderMaterial({
      name: 'rain-field',
      vertexShader,
      fragmentShader,
      uniforms: {
        ...RAIN_LIGHT,
        uTravel: { value: new THREE.Vector3() },
        uFalling: { value: new THREE.Vector3(0, -1, 0) },
        uHard: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const field = new THREE.Mesh(createRainFieldGeometry(), material);
    field.name = 'rain-field';
    // The volume follows the eye, so its bounds are wherever the eye is.
    field.frustumCulled = false;
    field.renderOrder = 5;
    field.visible = false;
    return field;
  }, []);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
    [mesh]
  );

  useFrame(({ camera }, delta) => {
    const { gameDay, gameTime, weather, isTabVisible } = useGameSimulationStore.getState();
    sampleAtmosphere(gameDay, gameTime, weather, air);
    if (isTabVisible && air.wetness > 0.03) {
      sampleCelestial(air, celestial);
      updateRainLight(camera, gl.domElement.height, air, celestial);
    }
    const drops = rainDrops(useGraphicsStore.getState().graphics.quality, air.precipitation);
    mesh.visible = drops > 0 && isTabVisible;
    if (!mesh.visible) return;
    mesh.geometry.instanceCount = drops;
    const u = mesh.material.uniforms;
    // Drift is summed, not worked out from the hour: a rising wind must not throw the drops about.
    const wind = air.wind * RAIN_FIELD.drift;
    falling.set(wind * 0.82, -RAIN_FIELD.fall, wind * 0.57);
    (u.uFalling.value as THREE.Vector3).copy(falling).normalize();
    const travel = u.uTravel.value as THREE.Vector3;
    if (!reducedMotion) travel.addScaledVector(falling, Math.min(delta, 0.1));
    if (travel.y < -30000) travel.set(0, 0, 0);
    u.uHard.value = 0.72 + 0.28 * air.precipitation;
  });

  return <primitive object={mesh} />;
}
