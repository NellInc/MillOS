import { expect, it } from 'vitest';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { MOUNTAIN_RIDGE_GEOMETRIES } from '../../components/environment/OptimizedSkySystem';
import { sampleSceneryGroundHeight } from '../../components/environment/foothillGround';
import { getTerrainGridSegments } from '../../components/terrain/terrainTypes';
import { bakeRidgeLight, ridgeUniforms } from '../ridgeLight';
import { injectCloudShadow } from '../skyClouds';
import { patchInteriorLightingBegin } from '../interiorLighting';

it('bakes the drawn valley, with no missing compass bearings or extrapolated alpine peaks', () => {
  const far = MOUNTAIN_RIDGE_GEOMETRIES[0];
  const segments = getTerrainGridSegments('high');
  const work = bakeRidgeLight((x, z) => sampleSceneryGroundHeight(x, z, segments), far);
  let result = work.next();
  while (!result.done) result = work.next();
  const { atlas, skyline, inverseRange } = result.value;
  const p = far.getAttribute('position');
  let peak = 0;
  for (let i = 0; i < p.count; i++) {
    peak = Math.max(peak, p.getY(i) / Math.hypot(p.getX(i), p.getZ(i)));
  }
  expect(Math.min(...skyline)).toBeGreaterThan(0);
  expect(Math.max(...skyline)).toBeCloseTo(peak, 3);
  expect(Math.min(...inverseRange)).toBeGreaterThan(0);
  const { data, width, height, depth } = atlas.image;
  if (!(data instanceof Uint8Array)) throw new Error('Expected a populated RGBA8 atlas');
  expect(data.byteLength).toBeLessThan(1.25 * 1024 * 1024);
  let open = 0;
  let shaded = 0;
  let maxSlope = 0;
  for (let i = 0; i < data.length; i += 4) {
    const x = ((i / 4) % width) - (width - 1) / 2;
    const z = (Math.floor(i / 4 / width) % height) - (height - 1) / 2;
    // Include every bilinear neighbour of the playable disc.
    if (Math.hypot(x, z) <= SITE_LAYOUT.world.radius / 12 + Math.SQRT2) {
      maxSlope = Math.max(maxSlope, data[i] / 255);
    }
    if (data[i + 3] === 255) open++;
    if (data[i + 3] < 250) shaded++;
  }
  expect(open).toBeGreaterThan(0);
  expect(shaded).toBeGreaterThan(0);
  // The world receiver's high-sun fast path must clear the full penumbra.
  expect(maxSlope + 0.024).toBeLessThan(0.72);
  const centre = (width * height - 1) * 2;
  expect(data[centre + 2]).toBe(51);
  expect(data[centre]).not.toBe(data[centre + (width * height * depth * 4) / 2]);
  atlas.dispose();
});

it('shares the atlas under the shadow define and applies it only at the directional key', () => {
  const shader = { uniforms: {}, fragmentShader: '' } as THREE.WebGLProgramParametersWithUniforms;
  injectCloudShadow(shader);
  injectCloudShadow(shader);
  expect(shader.uniforms.uRidgeAtlas).toBe(ridgeUniforms.uRidgeAtlas);
  expect(shader.fragmentShader.match(/uniform highp sampler2DArray uRidgeAtlas/g)).toHaveLength(1);
  expect(shader.fragmentShader).toContain('#ifdef USE_SHADOWMAP\nuniform highp sampler2DArray');
  const begin = patchInteriorLightingBegin(THREE.ShaderChunk.lights_fragment_begin);
  expect(begin).toContain('ridgeP.y >= deckY');
  expect(begin.indexOf('millosRidgeLight( ridgeP )')).toBeGreaterThan(
    begin.indexOf('getDirectionalLightInfo( directionalLight, directLight )')
  );
  expect(begin).toContain('directLight.color *= ridgeExposure.x');
});
