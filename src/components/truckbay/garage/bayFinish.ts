/** What the garage's room and its pit are drawn with (art entry D12). No light is added. */
import * as THREE from 'three';
import { GARAGE } from '../../../constants/garageLayout';

/** The lamps' light and glow, and how much day stands in the windows. Set each frame. */
export const BAY_LAMPS = { value: new THREE.Color(1, 0.8, 0.55) };
export const BAY_GLOW = { value: 1 };
export const BAY_DAY = { value: 1 };

/** One finish for everything: roughness, metal and lamplight ride in `aBay` (`bayKit.ts`). */
export const BAY_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'garage-room',
  vertexColors: true,
  roughness: 1,
  metalness: 1,
});
BAY_MATERIAL.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, {
    uBayLamps: BAY_LAMPS,
    uBayGlow: BAY_GLOW,
    uBayDay: BAY_DAY,
  });
  shader.vertexShader =
    `attribute vec4 aBay;\nvarying vec4 vBay;\nvarying vec3 vBayAt;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvBay = aBay;\nvBayAt = position;'
    );
  shader.fragmentShader = `
uniform vec3 uBayLamps;
uniform float uBayGlow;
uniform float uBayDay;
varying vec4 vBay;
varying vec3 vBayAt;
float bayHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float bayNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(bayHash(i), bayHash(i + vec3(1, 0, 0)), f.x),
        mix(bayHash(i + vec3(0, 1, 0)), bayHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(bayHash(i + vec3(0, 0, 1)), bayHash(i + vec3(1, 0, 1)), f.x),
        mix(bayHash(i + vec3(0, 1, 1)), bayHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
${shader.fragmentShader}`
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
  // Work has been done here: soft marks on what is matt, fine grain on all of it.
  float bayMarks = bayNoise(vBayAt * 2.3) * 0.36 + bayNoise(vBayAt * 9.7) * 0.32
    + bayNoise(vBayAt * 41.0) * 0.32;
  // Oily concrete, tyres and timber show it most; paint little; limewash is even.
  float bayMatt = smoothstep(0.45, 0.8, vBay.z) * (1.0 - 0.62 * smoothstep(0.84, 0.94, vBay.z));
  diffuseColor.rgb *= 1.0 + (bayMarks - 0.52) * mix(0.1, 0.42, bayMatt);`
    )
    .replace(
      '#include <roughnessmap_fragment>',
      'float roughnessFactor = clamp(vBay.z + (bayMarks - 0.5) * 0.18, 0.06, 1.0);'
    )
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vBay.w;')
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
  totalEmissiveRadiance += diffuseColor.rgb * (uBayLamps * vBay.x
    + max(vBay.y, 0.0) * uBayGlow + max(-vBay.y, 0.0) * uBayDay);`
    );
};
BAY_MATERIAL.customProgramCacheKey = () => 'millos-garage-room-v2';

/** Panes: the doors' and the cab's. Their strength rides in the fourth part of the colour. */
export const BAY_GLASS = new THREE.MeshStandardMaterial({
  name: 'garage-glass',
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  forceSinglePass: true,
  roughness: 0.12,
  metalness: 0,
});

/**
 * The pit is under the yard, which is one unbroken sheet. Each point of it is
 * drawn only where the eye looks through the pit's mouth, and lies, for the
 * depth buffer, in that mouth: before the yard, and behind whatever stands over it.
 * What is nearer in the pit lies a finger's breadth nearer in the mouth, so the
 * duckboards hide the floor and not the other way about.
 */
const { pit, floor } = GARAGE;
export const PIT_MATERIAL = new THREE.MeshBasicMaterial({ name: 'garage-pit', vertexColors: true });
PIT_MATERIAL.onBeforeCompile = (shader) => {
  shader.vertexShader =
    `varying vec3 vPitAt;\nvarying vec3 vPitEye;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vPitAt = position;
vPitEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;`
    );
  shader.fragmentShader = `
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
varying vec3 vPitAt;
varying vec3 vPitEye;
${shader.fragmentShader}`.replace(
    '#include <logdepthbuf_fragment>',
    `vec3 pitRay = vPitAt - vPitEye;
  if (vPitEye.y <= ${floor.toFixed(3)} || pitRay.y >= 0.0) discard;
  vec3 pitMouth = vPitEye + pitRay * ((${(floor + 0.004).toFixed(3)} - vPitEye.y) / pitRay.y);
  if (abs(pitMouth.x - ${pit.x.toFixed(3)}) > ${pit.half.toFixed(3)}
    || pitMouth.z < ${pit.from.toFixed(3)} || pitMouth.z > ${pit.to.toFixed(3)}) discard;
  float pitDeep = clamp(distance(vPitAt, pitMouth) / 6.0, 0.0, 1.0);
  pitMouth -= normalize(pitRay) * 0.03 * (1.0 - pitDeep);
  vec4 pitClip = projectionMatrix * modelViewMatrix * vec4(pitMouth, 1.0);
  #if defined( USE_LOGARITHMIC_DEPTH_BUFFER ) || defined( USE_LOGDEPTHBUF )
    gl_FragDepth = log2(1.0 + pitClip.w) * logDepthBufFC * 0.5;
  #elif defined( USE_REVERSED_DEPTH_BUFFER )
    gl_FragDepth = pitClip.z / pitClip.w;
  #else
    gl_FragDepth = pitClip.z / pitClip.w * 0.5 + 0.5;
  #endif`
  );
};
PIT_MATERIAL.customProgramCacheKey = () => 'millos-garage-pit-v2';
