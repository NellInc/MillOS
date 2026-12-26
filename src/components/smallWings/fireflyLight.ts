/**
 * The light of a firefly (art entry G9): a point with a faint halo, never a disc. Drift and
 * blink are worked out in the vertex shader from the seconds alone, so a swarm costs one
 * draw and no work, and a pause or a still picture holds every light where it is.
 */
import * as THREE from 'three';
import { BLINK, EMBER, type Swarm } from './fireflySwarms';

/** Metres at which they begin to fade, and where the last is gone. */
export const FIREFLIES_SEEN = [30, 42] as const;

const FIREFLY_UNIFORMS = {
  /** The seconds of `WingClock`. */
  uSeconds: { value: 0 },
  /** 0 to 1: how much of the swarm is out. */
  uOut: { value: 0 },
  /** 1 for somebody who has asked for less motion: they hang still and glow steadily. */
  uStill: { value: 0 },
};

/** Made when the first swarm is shown, never at import. */
export function createFireflyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'fireflies-by-the-water',
    uniforms: FIREFLY_UNIFORMS,
    vertexShader: /* glsl */ `
uniform float uSeconds;
uniform float uOut;
uniform float uStill;
attribute vec4 aHome;
attribute vec4 aPond;
attribute float aWater;
varying vec2 vAt;
varying float vLight;
varying float vMirrored;
varying float vHeart;

float glow(float along, float own) {
  float beat = uSeconds / ${BLINK.toFixed(1)} + 0.36 - along * 0.2 - own * 0.09;
  float n = floor(beat);
  float u = beat - n;
  float lit = fract(sin((n + own * 57.0) * 12.9898) * 43758.5453) < 0.2 ? 0.3 : 1.0;
  return ${EMBER.toFixed(2)} + ${(1 - EMBER).toFixed(2)} * lit * smoothstep(0.0, 0.16, u) * (1.0 - smoothstep(0.24, 0.8, u));
}

void main() {
  vAt = uv * 2.0 - 1.0;
  float own = aHome.w;
  float t = uSeconds * (1.0 - uStill);
  float turn = own * 37.0;
  // Slow loops at walking pace, with a dip under each glow.
  vec3 at = aHome.xyz + vec3(
    0.42 * sin(t * 0.31 + turn) + 0.16 * sin(t * 0.83 + turn * 2.1),
    0.12 * sin(t * 0.47 + turn * 1.7) + 0.05 * sin(t * 1.13 + turn),
    0.42 * cos(t * 0.27 + turn * 1.3) + 0.16 * sin(t * 0.71 + turn * 3.3));
  float along = fract(atan(aHome.z - aPond.y, aHome.x - aPond.x) / 6.2831853 + 0.5);
  float light = mix(glow(along, own), 0.62, uStill);
  // As dusk goes on more of them come out.
  light *= smoothstep(own, own + 0.12, uOut * 1.12);

  float away = distance(cameraPosition, at);
  vMirrored = 0.0;
  vec2 tall = vec2(1.0);
  if (gl_InstanceID % 2 == 1) {
    // Its likeness lies where the look down to it goes through the water.
    vMirrored = 1.0;
    float above = cameraPosition.y - aWater;
    float height = at.y - aWater;
    vec3 water = mix(cameraPosition, vec3(at.x, aWater - height, at.z), above / max(above + height, 0.01));
    vec2 inside = (water.xz - aPond.xy) / max(aPond.zw, vec2(0.01));
    vec3 look = normalize(water - cameraPosition);
    // Water gives back more light the flatter one looks along it.
    float glance = 0.05 + 0.95 * pow(1.0 - clamp(-look.y, 0.0, 1.0), 4.0);
    light *= above > 0.05 && aPond.z > 0.0 ? 0.62 * glance * (1.0 - smoothstep(0.88, 1.0, dot(inside, inside))) : 0.0;
    at = water + vec3(0.0, 0.02, 0.0);
    // Ripples draw it out toward whoever looks, and never let it stand quite still.
    tall = vec2(1.15, 2.6 + 0.5 * sin(t * 2.1 + turn * 5.0));
    at.xz += 0.03 * vec2(sin(t * 1.7 + turn), cos(t * 1.9 + turn * 2.0));
  }
  light *= 1.0 - smoothstep(${FIREFLIES_SEEN[0].toFixed(1)}, ${FIREFLIES_SEEN[1].toFixed(1)}, away);
  vec4 centre = viewMatrix * vec4(at, 1.0);
  // Six hundredths of a metre of halo; far off, never less than a few pixels. The light in
  // it is a point at any distance: near by the halo widens and the heart does not.
  float size = 0.055 + 0.02 * own;
  float wide = clamp(size, away * 0.0048, away * 0.022);
  vHeart = 34.0 * pow(wide / (away * 0.0048), 0.9);
  vLight = light * mix(1.0, size / wide, 0.55);
  gl_Position = light > 0.004
    ? projectionMatrix * (centre + vec4(position.xy * wide * tall, 0.0, 0.0))
    : vec4(0.0, 0.0, 2.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
varying vec2 vAt;
varying float vLight;
varying float vMirrored;
varying float vHeart;
void main() {
  float r2 = dot(vAt, vAt);
  if (r2 >= 1.0) discard;
  float edge = (1.0 - r2) * (1.0 - r2);
  float heart = exp(-vHeart * r2);
  float skirt = 0.13 / (1.0 + 18.0 * r2);
  // Nearly white where it is brightest, yellow green round it.
  vec3 colour = vec3(0.62, 1.0, 0.16) * skirt + mix(vec3(0.8, 1.0, 0.3), vec3(1.0, 1.0, 0.72), heart) * heart * (1.0 - 0.45 * vMirrored);
  gl_FragColor = vec4(colour * edge * vLight * 2.3, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
}

export const fireflyUniforms = FIREFLY_UNIFORMS;

/** One pond's lights and their likenesses in the water: every second quad is a likeness. */
export function createSwarmMesh(swarm: Swarm, material: THREE.Material): THREE.Mesh {
  const count = swarm.flies.length / 4;
  const geometry = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(2, 2);
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.getAttribute('position'));
  geometry.setAttribute('uv', plane.getAttribute('uv'));
  const home = new Float32Array(count * 8),
    pond = new Float32Array(count * 8),
    water = new Float32Array(count * 2).fill(swarm.water);
  for (let i = 0; i < count * 2; i++) {
    home.set(swarm.flies.subarray((i >> 1) * 4, (i >> 1) * 4 + 4), i * 4);
    pond.set([swarm.x, swarm.z, ...swarm.mirror], i * 4);
  }
  geometry.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 4));
  geometry.setAttribute('aPond', new THREE.InstancedBufferAttribute(pond, 4));
  geometry.setAttribute('aWater', new THREE.InstancedBufferAttribute(water, 1));
  geometry.instanceCount = count * 2;
  geometry.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(swarm.x, swarm.water + 0.8, swarm.z),
    swarm.reach + 1.5
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `fireflies-${swarm.id}`;
  mesh.userData.dynamic = mesh.userData.noStaticBatch = true;
  mesh.raycast = () => {};
  mesh.visible = false;
  // After the water, which is see-through in places.
  mesh.renderOrder = 6;
  return mesh;
}
