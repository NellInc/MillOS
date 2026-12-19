import { it, expect } from 'vitest';
import * as THREE from 'three';
import { portraitSkin } from '../../components/workers/workerPortrait';
import { patchIndoorSkyEnd } from '../interiorLighting';

it('opts physical portraits into the gallery field without requiring the hall volume', () => {
  const lib = THREE.ShaderLib.physical;
  const material = portraitSkin(new THREE.MeshPhysicalMaterial(), new THREE.Matrix4(), 'feminine');
  try {
    const shader = {
      uniforms: THREE.UniformsUtils.clone(lib.uniforms) as Record<string, THREE.IUniform>,
      vertexShader: lib.vertexShader,
      fragmentShader: lib.fragmentShader,
    };
    (material.onBeforeCompile as (s: typeof shader) => void)(shader);
    expect(material.customProgramCacheKey()).toContain('millos-portrait-v5');
    expect(lib.fragmentShader).not.toContain('MILLOS_PORTRAIT');
    const end = patchIndoorSkyEnd(THREE.ShaderChunk.lights_fragment_end);
    const assembled = shader.fragmentShader.replace('#include <lights_fragment_end>', end);
    expect(assembled).toMatch(
      /#define MILLOS_PORTRAIT[^]*!defined\( PHYSICAL \) \|\| defined\( MILLOS_PORTRAIT \)/
    );
    expect(assembled).toMatch(
      /#ifndef PHYSICAL[^]*texture\(hallRadiance[^]*irradiance \+= orbitBounce;\s*#endif\s*#endif[^]*vec3 booth =/
    );
    expect(assembled).toMatch(
      /#ifdef MILLOS_PORTRAIT[^]*irradiance \+= field[^]*RE_IndirectDiffuse\( irradiance,[^]*vec3 returnP=/
    );
  } finally {
    material.dispose();
  }
});
