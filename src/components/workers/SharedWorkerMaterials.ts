import * as THREE from 'three';

// A soft, high window reflection carried by the two existing convex
// pupils. It follows the iris, attenuates with the room and blinks with it.
const pupil = new THREE.MeshStandardMaterial({ color: '#101a22', roughness: 0.16 });
pupil.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vPupil;`
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vPupil=position;`
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vPupil;`
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
vec2 pupilUV = vPupil.xy*vec2(1.,1.6);
float reflection = length(pupilUV-vec2(-.35,.54));
float blur = clamp(.55*fwidth(reflection),.07,.48);
float flash = (1.-smoothstep(.32-blur,.32+blur,reflection)) *
    (1.-smoothstep(.3,.48,blur))*smoothstep(.12,.49,vPupil.z);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.91,.97,1.),flash);`
    )
    .replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
reflectedLight.indirectDiffuse *= 1.+3.6*flash;`
    );
};
pupil.customProgramCacheKey = () => 'millos-window-in-pupil-v1';

// Shared, texture-free tool materials. Their lifetime is the application.
export const SHARED_WORKER_MATERIALS = {
  // Face features
  eyeWhite: new THREE.MeshStandardMaterial({ color: '#fefefe', roughness: 0.12 }),
  iris: new THREE.MeshStandardMaterial({ color: '#4a3728', roughness: 0.22 }),
  pupil,
  lips: new THREE.MeshStandardMaterial({ color: '#a0524a', roughness: 0.64 }),

  // Generic colors
  black: new THREE.MeshStandardMaterial({ color: '#0e1114', roughness: 0.58 }),
  darkGray: new THREE.MeshStandardMaterial({ color: '#1e242b', roughness: 0.54, metalness: 0.12 }),
  mediumGray: new THREE.MeshStandardMaterial({
    color: '#3b424a',
    roughness: 0.44,
    metalness: 0.22,
  }),
  white: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.68 }),
  offWhite: new THREE.MeshStandardMaterial({ color: '#e5e5e5', roughness: 0.72 }),
  reflective: new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    emissive: '#ffffff',
    emissiveIntensity: 0.22,
    metalness: 0.3,
    roughness: 0.2,
  }),
  boot: new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.52 }),
  glove: new THREE.MeshStandardMaterial({ color: '#1e40af', roughness: 0.74 }),
  safetyLens: new THREE.MeshStandardMaterial({
    color: '#c9edff',
    transparent: true,
    opacity: 0.48,
    roughness: 0.08,
    metalness: 0.05,
    depthWrite: false,
  }),
  sampleGlass: new THREE.MeshStandardMaterial({
    color: '#dbeafe',
    transparent: true,
    opacity: 0.62,
    roughness: 0.12,
    depthWrite: false,
  }),
  sampleCap: new THREE.MeshStandardMaterial({ color: '#7c3aed', roughness: 0.36 }),
  badgeWhite: new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 }),

  // Metallic
  chrome: new THREE.MeshStandardMaterial({
    color: '#c0c0c0',
    metalness: 0.8,
    roughness: 0.16,
    envMapIntensity: 1.1,
  }),
  chromeShiny: new THREE.MeshStandardMaterial({
    color: '#c0c0c0',
    metalness: 0.9,
    roughness: 0.22,
    envMapIntensity: 1.15,
  }),

  // Safety equipment
  vestOrange: new THREE.MeshStandardMaterial({
    color: '#f97316',
    emissive: '#7c2d12',
    emissiveIntensity: 0.035,
    roughness: 0.78,
  }),
  safetyGreen: new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: '#22c55e',
    emissiveIntensity: 0.5,
    roughness: 0.36,
  }),
  safetyGreenBright: new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: '#22c55e',
    emissiveIntensity: 2,
    roughness: 0.36,
  }),

  // Equipment
  screenBlue: new THREE.MeshStandardMaterial({
    color: '#1e40af',
    emissive: '#1e40af',
    emissiveIntensity: 0.3,
    roughness: 0.14,
    metalness: 0.08,
  }),
  clipboardBrown: new THREE.MeshStandardMaterial({ color: '#8b4513', roughness: 0.78 }),
  lensBlue: new THREE.MeshStandardMaterial({
    color: '#a0d8ef',
    transparent: true,
    opacity: 0.4,
    roughness: 0.08,
    metalness: 0.05,
    depthWrite: false,
  }),
  handleRed: new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.42 }),
};

/** Clear polycarbonate (A3): next to no light of its own, so the lens shows the face
 * behind it and a faint sky. A pale `color` lit it like a sheet of paper in the hall. */
export const CLEAR_LENS = new THREE.MeshPhysicalMaterial({
  color: '#26323a',
  roughness: 0.09,
  metalness: 0,
  transparent: true,
  opacity: 0.16,
  depthWrite: false,
});

// Fixed fittings have application lifetime, like the existing tool materials.
// Colour variants and rigs remain private to each person. Working if removing
// one worker leaves the other workers' glasses, badges and banding intact.
export const SHARED_WORKER_ACCESSORY_MATERIALS = {
  // Clear polycarbonate keeps the frame readable without veiling the eyes.
  // Working if near faces remain legible in day/dusk and the lenses stay lit.
  glasses: new THREE.MeshPhysicalMaterial({
    color: '#e6f2f6',
    roughness: 0.09,
    metalness: 0,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  }),
  belt: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.11 }),
  dark: new THREE.MeshStandardMaterial({
    color: '#20272d',
    roughness: 0.48,
    metalness: 0.08,
  }),
  badge: new THREE.MeshStandardMaterial({
    color: '#f4f7f8',
    roughness: 0.48,
    metalness: 0.02,
  }),
  // Retroreflective banding. The read comes from a very tight sheen lobe plus
  // an elevated environment contribution, not from an emissive cheat: at
  // 0.10 this stays below the 1.0 linear threshold that only behaves inside
  // the composer, so it looks the same on the 'low' tier where none exists.
  reflective: new THREE.MeshPhysicalMaterial({
    color: '#f2f7ea',
    emissive: '#cfe0d4',
    emissiveIntensity: 0.1,
    roughness: 0.26,
    metalness: 0,
    sheen: 1,
    sheenColor: new THREE.Color('#ffffff'),
    sheenRoughness: 0.12,
    envMapIntensity: 2.4,
  }),
};
