import * as THREE from 'three';
import { CIVIC_WORLD_LIGHTS } from '../../../constants/civicSquareLighting';
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { WET_LAMPS } from '../../../shaders/wetGround';
import type { AtmosphereState, CelestialState } from '../../../simulation/atmosphere';

/**
 * What lights falling water (art E10): the grey of the sky, the lamps near the
 * eye, and a low sun behind the rain. One set of uniforms, shared by the
 * streaks, the splashes and the drips.
 */
const NEAR_LAMPS = 6;

/** x, y, z and reach of every lamp that rain is seen falling through. */
const [VX, , VZ] = SITE_LAYOUT.landmarks.village.position;
const LAMPS: readonly THREE.Vector4[] = [
  ...WET_LAMPS.filter(([, y]) => y > 10).map(([x, y, z]) => new THREE.Vector4(x, y, z, 7)),
  ...[1, -1].map((end) => new THREE.Vector4(0, 6.4, end * 62.5, 8)),
  ...CIVIC_WORLD_LIGHTS.filter((lamp) => lamp.kind === 'post' || lamp.kind === 'wall').map(
    ({ position: [x, y, z] }) => new THREE.Vector4(x, y, z, 2.6)
  ),
  ...[
    [-15, 20],
    [15, 20],
    [-15, -20],
    [15, -20],
    [-15, 0],
    [13.6, 0],
    [-14, 35],
    [15, 35],
  ].map(([x, z]) => new THREE.Vector4(VX + x, 4.3, VZ + z, 2.6)),
];

export const RAIN_LIGHT = {
  uColor: { value: new THREE.Color() },
  uNight: { value: 0 },
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uSunlit: { value: 0 },
  uLamps: { value: Array.from({ length: NEAR_LAMPS }, () => new THREE.Vector4(0, -999, 0, 1)) },
  /** World metres one pixel covers at a metre from the eye. */
  uPixel: { value: 0.001 },
};

export const RAIN_LIGHT_GLSL = /* glsl */ `
uniform vec3 uColor;
uniform float uNight;
uniform vec3 uSun;
uniform float uSunlit;
uniform vec4 uLamps[${NEAR_LAMPS}];
uniform float uPixel;
// Falling water has no colour of its own: it bends the sky's, and burns where a lamp or the sun is behind it.
vec4 rainLight( vec3 at ) {
  vec3 to = at - cameraPosition;
  float glow = 0.0;
  for ( int i = 0; i < ${NEAR_LAMPS}; i++ ) {
    vec3 off = at - uLamps[ i ].xyz;
    off.y *= off.y > 0.0 ? 1.6 : 0.62;
    glow += exp( -dot( off, off ) / ( uLamps[ i ].w * uLamps[ i ].w ) );
  }
  glow = min( glow, 1.4 ) * uNight;
  float into = max( dot( normalize( to ), uSun ), 0.0 );
  float gold = uSunlit * ( 0.25 + pow( into, 5.0 ) * 2.6 );
  vec3 colour = uColor + vec3( 1.0, 0.74, 0.40 ) * glow * 0.95 + vec3( 1.0, 0.88, 0.66 ) * gold * 0.5;
  return vec4( colour, 1.0 + glow * 1.5 + gold * 0.5 );
}
`;

const BASE = new THREE.Color('#c8d4de');
const eyeAt = new THREE.Vector3(Number.NaN, 0, 0);
const order = LAMPS.map((lamp) => ({ lamp, off: 0 }));

/** Once a frame while anything is wet. Lamps are chosen anew only when the eye has moved. */
export function updateRainLight(
  camera: THREE.Camera,
  pixelsHigh: number,
  sky: AtmosphereState,
  celestial: CelestialState
): void {
  const day = THREE.MathUtils.clamp(sky.daylight, 0, 1);
  RAIN_LIGHT.uColor.value
    .copy(BASE)
    .multiplyScalar(
      (0.3 + 0.7 * day) * (0.72 + 0.28 * THREE.MathUtils.clamp(sky.lightMultiplier, 0, 1))
    );
  RAIN_LIGHT.uNight.value = THREE.MathUtils.smoothstep(1 - day, 0.45, 0.95);
  RAIN_LIGHT.uSun.value.fromArray(celestial.sunDirection);
  RAIN_LIGHT.uSunlit.value = celestial.sunOpacity;
  if (camera instanceof THREE.PerspectiveCamera)
    RAIN_LIGHT.uPixel.value =
      (2 * Math.tan((camera.getEffectiveFOV() * Math.PI) / 360)) / Math.max(1, pixelsHigh);
  if (!(eyeAt.distanceToSquared(camera.position) < 9)) {
    eyeAt.copy(camera.position);
    for (const entry of order) {
      const { x, y, z } = entry.lamp;
      entry.off = (x - eyeAt.x) ** 2 + (y - eyeAt.y) ** 2 + (z - eyeAt.z) ** 2;
    }
    order.sort((a, b) => a.off - b.off);
    RAIN_LIGHT.uLamps.value.forEach((slot, i) => slot.copy(order[i].lamp));
  }
}
