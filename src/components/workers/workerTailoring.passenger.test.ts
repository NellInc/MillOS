import { expect, it } from 'vitest';
import * as THREE from 'three';
import { lightInCoach } from '../scenery/coachLighting';
import { WORKER_HAIR_GEOMETRIES } from './SharedWorkerGeometries';
import { consoleForelock } from './consoleSculpt';
import { portraitSkin } from './workerPortrait';
import { getWorkerAppearance } from './workerTypes';

it('lights each saloon portrait from the real windows without a second blue return', () => {
  const lib = THREE.ShaderLib.physical;
  const tones = new Set<string>();
  for (const id of ['meadow-post', 'meadow-traveller', 'route-42-driver']) {
    const a = getWorkerAppearance('Passenger', '', id);
    const material = portraitSkin(
      new THREE.MeshPhysicalMaterial({ color: a.skinTone }),
      new THREE.Matrix4(),
      a.bodyType,
      !!a.coachRole
    );
    try {
      tones.add(a.skinTone);
      expect(material.color.r).toBeGreaterThan(material.color.g);
      expect(material.color.g).toBeGreaterThan(material.color.b);
      lightInCoach(material);
      const shader = {
        uniforms: THREE.UniformsUtils.clone(lib.uniforms) as Record<string, THREE.IUniform>,
        vertexShader: lib.vertexShader,
        fragmentShader: lib.fragmentShader,
      };
      (material.onBeforeCompile as (s: typeof shader) => void)(shader);
      expect(material.customProgramCacheKey()).toContain('millos-portrait-saloon-v1');
      expect(shader.fragmentShader.match(/vec3 daylight =/g)).toHaveLength(1);
      expect(shader.fragmentShader).toContain('hatShade');
      expect(shader.fragmentShader).not.toContain('returnP*dimP');
    } finally {
      material.dispose();
    }
  }
  expect(tones.size).toBe(3);
});

it.each(['meadow-post', 'meadow-traveller'])('fits a bounded swept fringe to %s', (id) => {
  const a = getWorkerAppearance('Passenger', '', id);
  const hair = WORKER_HAIR_GEOMETRIES[a.hairStyle];
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  const mesh = hair && consoleForelock(hair, a, material);
  try {
    expect(mesh).toBeTruthy();
    expect(mesh!.material).toBe(material);
    expect(mesh!.geometry.index!.count / 3).toBeLessThanOrEqual(672);
    expect(mesh!.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
  } finally {
    mesh?.geometry.dispose();
    material.dispose();
  }
});
