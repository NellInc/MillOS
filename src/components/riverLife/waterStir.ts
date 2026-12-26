/**
 * What moves the water (art entry G6): rings that spread where a fish rises, a frog
 * goes in or a bill strikes, and the V of the swimming otter. The water's shader has
 * the eight nearest rings as four numbers each. Each frame's rings are named afresh.
 */
import * as THREE from 'three';

const RINGS = 8;
/** Seconds until a ring is gone, and metres from which none is seen. */
export const RING_LASTS = 3.8;
const RING_SEEN = 46;
/** Nothing here holds more: 3 animals, 10 frogs and the fish that rise in one place. */
const MOST = 32;

export const WATER_STIR = {
  /** x, z, seconds since, strength. */
  uStir: { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, 0, 0)) },
  /** The otter's breast: x, z, and the sine and cosine of its course. */
  uSwimmer: { value: new THREE.Vector4(0, 0, 0, 1) },
  uSwimmerWake: { value: 0 },
};

interface Ring {
  x: number;
  z: number;
  age: number;
  strength: number;
  far: number;
}
const rings: Ring[] = Array.from({ length: MOST }, () => ({
  x: 0,
  z: 0,
  age: 0,
  strength: 0,
  far: 0,
}));
let named = 0,
  eyeX = 0,
  eyeZ = 0;

export function beginStir(x: number, z: number): void {
  named = 0;
  eyeX = x;
  eyeZ = z;
}
export function stir(x: number, z: number, age: number, strength: number): void {
  if (!(age >= 0 && age < RING_LASTS) || named >= MOST) return;
  const far = Math.hypot(x - eyeX, z - eyeZ);
  if (far > RING_SEEN) return;
  // In order of distance, so that the first eight are the nearest.
  let i = named++;
  const ring = rings[i];
  while (i > 0 && rings[i - 1].far > far) {
    rings[i] = rings[i - 1];
    i--;
  }
  rings[i] = ring;
  ring.x = x;
  ring.z = z;
  ring.age = age;
  ring.strength = strength;
  ring.far = far;
}
export function endStir(): void {
  const { value } = WATER_STIR.uStir;
  for (let i = 0; i < RINGS; i++) {
    const ring = rings[i];
    if (i < named) value[i].set(ring.x, ring.z, ring.age, ring.strength);
    else value[i].w = 0;
  }
}
export function stillWater(): void {
  named = 0;
  endStir();
  WATER_STIR.uSwimmerWake.value = 0;
}

/** Slope in xy and the light on the crests in z, at a place on the water. */
export const waterStirGlsl = (swimmer: boolean): string => /* glsl */ `
uniform vec4 uStir[${RINGS}];
vec3 millosStir(vec2 p, float pixel) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${RINGS}; i++) {
    vec4 ring = uStir[i];
    if (ring.w <= 0.0) break;
    vec2 d = p - ring.xy;
    float r = length(d), front = 0.05 + 0.50 * ring.z;
    if (r > front + 0.22) continue;
    // Three or four rings behind the front; they lengthen as they go.
    float waves = 0.12 + 0.045 * ring.z;
    float behind = (r - front) / (0.12 + 0.30 * front);
    float train = exp(-behind * behind * (behind > 0.0 ? 9.0 : 1.3));
    float live = ring.w * exp(-0.55 * ring.z) * (1.0 - smoothstep(2.6, ${RING_LASTS.toFixed(1)}, ring.z))
      * (1.0 - smoothstep(0.22, 0.55, pixel / waves));
    float turn = (r - front) * 6.2832 / waves;
    sum.xy += d / max(r, 0.04) * cos(turn) * train * live * 0.46;
    sum.z += max(sin(turn), 0.0) * train * live;
  }
  return sum;
}${
  swimmer
    ? `
uniform vec4 uSwimmer;
uniform float uSwimmerWake;
vec3 millosSwimmer(vec2 p, float pixel, float time) {
  vec2 d = p - uSwimmer.xy;
  if (uSwimmerWake <= 0.0 || dot(d, d) > 90.0) return vec3(0.0);
  vec2 over = vec2(uSwimmer.w, -uSwimmer.z);
  float back = -dot(d, uSwimmer.zw), side = dot(d, over);
  // Two arms from the breast, each a few crests deep, and the water smoothed between them.
  float arm = 0.07 + 0.33 * max(back + 0.1, 0.0), e = abs(side) - arm;
  float wide = 0.07 + 0.035 * max(back, 0.0);
  float live = uSwimmerWake * smoothstep(-0.2, 0.08, back) * exp(-max(back, 0.0) * 0.34)
    * (1.0 - smoothstep(0.05, 0.13, pixel)) * exp(-e * e / (wide * wide * 2.6));
  float turn = e * 2.6 / wide + 0.6 * sin(back * 3.0 - time * 2.0);
  return vec3(over * sign(side) * cos(turn) * live * 0.52, max(sin(turn), 0.0) * live);
}`
    : ''
}
`;
/** Adds both to the water's `slope`; the crests in `stirred.z` wait for the colour. */
export const waterStirSlope = (swimmer: boolean): string =>
  `vec3 stirred = millosStir(waterCoord, tideFootprint);
          ${swimmer ? 'stirred += millosSwimmer(waterCoord, tideFootprint, uTime);\n          ' : ''}slope += stirred.xy;
          `;
/** The crests take the light of the sky, as those of a bird's V do. */
export const WATER_STIR_LIGHT = `colour = mix(colour, mix(skyColour, uSkyHorizon, 0.6), min(stirred.z * 0.42, 0.6));
          `;
