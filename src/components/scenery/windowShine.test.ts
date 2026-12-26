import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { shineByDay } from './windowShine';

/** ART finStation: the glass by day. */
function compiled() {
  const material = new THREE.MeshStandardMaterial({ transparent: true });
  const shine = shineByDay(material, { x: 149, y: 5.2, toX: 154.6 });
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  material.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    null as unknown as THREE.WebGLRenderer
  );
  return { material, shine, shader };
}

describe('window glass by day', () => {
  it('finds all four of its places in the standard shader', () => {
    const { shader } = compiled();
    expect(shader.vertexShader).toContain('varying vec3 vShineAt;');
    expect(shader.vertexShader).toContain('vShineAt = position;');
    expect(shader.fragmentShader).toContain('float shineNoise(');
    // After the material's own output and before the tone, the mirror goes on top.
    const own = shader.fragmentShader.indexOf('#include <opaque_fragment>');
    const mirror = shader.fragmentShader.indexOf('if ( uShine > 0.001 )');
    const tone = shader.fragmentShader.indexOf('#include <tonemapping_fragment>');
    expect(own).toBeGreaterThan(0);
    expect(mirror).toBeGreaterThan(own);
    expect(tone).toBeGreaterThan(mirror);
  });

  it('starts dark, follows its owner, and is one program for good', () => {
    const { material, shine, shader } = compiled();
    expect(shine.strength.value).toBe(0);
    shine.strength.value = 0.6;
    expect(shader.uniforms.uShine.value).toBe(0.6);
    expect(material.customProgramCacheKey()).toBe(compiled().material.customProgramCacheKey());
  });
});
