import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { installInteriorLighting } from '../interiorLighting';
import { sampleAtmosphere, sampleCelestial } from '../../simulation/atmosphere';

it('installs one vertex volume and separates the afternoon samples from shielding', () => {
  vi.stubGlobal('location', new URL('https://localhost/?hallGI=vertex'));
  try {
    installInteriorLighting();
  } finally {
    vi.unstubAllGlobals();
  }
  const shader = THREE.ShaderLib.physical;
  expect(shader.uniforms.hallRadiance).toBeUndefined();
  const volume = shader.uniforms.hallOrbit.value as THREE.Data3DTexture;
  expect(THREE.UniformsUtils.clone(shader.uniforms).hallOrbit.value).toBe(volume);
  expect(volume.image.depth).toBe(64);
  expect(volume.image.data).toHaveLength(80 * 12 * 64 * 4);
  expect(shader.vertexShader.match(/textureLod\(hallOrbit/g)).toHaveLength(2);
  expect(shader.fragmentShader).not.toContain('textureLod(hallOrbit');
  const bytes = volume.image.data,
    channels = Array.from({ length: 8 }, () => 0);
  for (let i = 0; i < bytes.length; i++)
    channels[(i % 4) + (i >= bytes.length / 2 ? 4 : 0)] += bytes[i];
  expect(new Set(channels).size).toBe(8);
  expect(Math.min(...channels)).toBeGreaterThan(0);
});
it('tracks the shared solar and lunar orbit through all seven taps', () => {
  for (let i = 0; i < 7; i++) {
    const hour = 6 + (12 * Math.acos(((3 - i) * Math.cos(Math.PI / 12)) / 3)) / Math.PI;
    const sun = sampleCelestial(sampleAtmosphere(1, hour, 'clear')).sunDirection;
    const moon = sampleCelestial(sampleAtmosphere(1, (hour + 12) % 24, 'clear')).moonDirection;
    for (const [x, , z] of [sun, moon])
      expect(3 - (x * 0.93969262 - z * 0.34202014) * 3.10582854).toBeCloseTo(i, 5);
  }
});
