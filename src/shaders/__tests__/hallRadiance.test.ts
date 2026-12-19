import { expect, it, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import { installInteriorLighting } from '../interiorLighting';
import { SITE_LAYOUT } from '../../constants/siteLayout';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('leaves the standard shader unchanged on ordinary visits', () => {
  const original = THREE.ShaderLib.physical.fragmentShader;
  installInteriorLighting();
  expect(THREE.ShaderLib.physical.fragmentShader).toBe(original);
  expect(THREE.ShaderLib.physical.uniforms.hallRadiance).toBeUndefined();
});

it('shares one linear volume across standard draws and keeps physical materials independent', () => {
  vi.stubGlobal('location', new URL('https://localhost/?hallGI=1'));
  installInteriorLighting();
  const lib = THREE.ShaderLib.standard;
  const field = lib.uniforms.hallRadiance.value as THREE.Data3DTexture;
  installInteriorLighting();
  expect(THREE.UniformsUtils.clone(lib.uniforms).hallRadiance.value).toBe(field);
  expect(THREE.ShaderLib.physical.fragmentShader).not.toContain(
    'uniform highp sampler3D hallRadiance'
  );
  expect(THREE.ShaderLib.physical.fragmentShader).toContain('#define MILLOS_HALL_CACHE');
  expect(THREE.ShaderLib.physical.uniforms.hallRadiance.value).toBe(field);
  expect(THREE.ShaderChunk.lights_pars_begin).toContain(
    '#if defined( MILLOS_HALL_CACHE ) && !defined( PHYSICAL ) && !defined( MILLOS_NO_HALL_CACHE )'
  );
  expect(field.colorSpace).toBe(THREE.NoColorSpace);
  expect(field.minFilter).toBe(THREE.LinearFilter);
  expect(field.image.data).toHaveLength(80 * 12 * 32 * 4);
  const at = (x: number, y: number, z: number) =>
    field.image.data[((z * 12 + y) * 80 + x + 40) * 4];
  for (const {
    position: [x],
  } of SITE_LAYOUT.machines.rollerMills) {
    expect(at(x, 1, 16)).toBe(0);
    expect(at(x - 3, 1, 16)).toBeGreaterThan(at(x + 3, 1, 16));
  }
});
