import { afterEach, expect, it } from 'vitest';
import * as THREE from 'three';
import { WATER_SHADE, updateWaterShade } from './waterShade';

const scenes: THREE.Scene[] = [];
afterEach(() => scenes.splice(0).forEach((scene) => scene.clear()));

it('reads the sun map while the sun casts one, and calls all water sunlit when it does not (ART E5)', () => {
  const scene = new THREE.Scene();
  scenes.push(scene);
  updateWaterShade(scene);
  expect(WATER_SHADE.uShadeKnown.value).toBe(0);

  const sun = new THREE.DirectionalLight();
  sun.name = 'sun-key-light';
  sun.castShadow = true;
  sun.shadow.map = new THREE.WebGLRenderTarget(8, 8);
  const depth = new THREE.DepthTexture(8, 8);
  depth.compareFunction = THREE.LessEqualCompare;
  sun.shadow.map.depthTexture = depth;
  sun.shadow.matrix.makeTranslation(3, 4, 5);
  sun.shadow.bias = -0.001;
  scene.add(sun);
  updateWaterShade(scene);
  expect(WATER_SHADE.uShadeKnown.value).toBe(1);
  expect(WATER_SHADE.uShadeMap.value).toBe(depth);
  // The very matrix three moves with each new map; a copy would lag behind the map by a frame.
  expect(WATER_SHADE.uShadeMatrix.value).toBe(sun.shadow.matrix);
  expect(WATER_SHADE.uShadeBias.value).toBe(-0.001);

  // A map without a comparison cannot be read by the shader's sampler.
  depth.compareFunction = null;
  updateWaterShade(scene);
  expect(WATER_SHADE.uShadeKnown.value).toBe(0);
  depth.compareFunction = THREE.LessEqualCompare;
  sun.castShadow = false;
  updateWaterShade(scene);
  expect(WATER_SHADE.uShadeKnown.value).toBe(0);
  // Low has no map: the sampler still gets an uploaded comparison texture, never null.
  const none = WATER_SHADE.uShadeMap.value;
  expect(none).not.toBe(depth);
  expect(none.version).toBeGreaterThan(0);
  expect(none.compareFunction).toBe(THREE.LessEqualCompare);
});
