import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  applyFoliageShading,
  FOLIAGE_SHADING_GLSL,
  FOLIAGE_SHADING_VERSION,
} from './foliageShading';

/** Run the injection over three's own physical shader text, as the renderer would. */
function injected() {
  const material = applyFoliageShading(new THREE.MeshStandardMaterial());
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
}

describe('foliage shading injection', () => {
  it('lands every piece on its anchor', () => {
    const { vertexShader, fragmentShader } = injected();
    expect(vertexShader).toContain(FOLIAGE_SHADING_GLSL.VERTEX_PARS);
    expect(vertexShader).toContain(FOLIAGE_SHADING_GLSL.VERTEX_BODY);
    for (const piece of [
      FOLIAGE_SHADING_GLSL.FRAGMENT_PARS,
      FOLIAGE_SHADING_GLSL.FRAGMENT_LIGHT_PARS,
      FOLIAGE_SHADING_GLSL.FRAGMENT_COLOR,
      FOLIAGE_SHADING_GLSL.FRAGMENT_ALPHA_TEST,
      FOLIAGE_SHADING_GLSL.FRAGMENT_LIGHT_END,
    ])
      expect(fragmentShader).toContain(piece);
  });

  it('opts leaves out of the back-facing sun gate, before main', () => {
    const { fragmentShader } = injected();
    // Leaves take sun from behind (wrap, transmission): the lighting loop's
    // geometric-normal gate compiles as #ifndef MILLOS_SUN_BACKLIT.
    const define = fragmentShader.indexOf('#define MILLOS_SUN_BACKLIT');
    expect(define).toBeGreaterThan(-1);
    expect(define).toBeLessThan(fragmentShader.indexOf('void main'));
    // fol8: the leaf scatter terms take the directional key only (folLampScatter).
    expect(FOLIAGE_SHADING_VERSION).toBe('fol8');
  });

  it('keeps lamp light out of the leaf scatter, by the key direction', () => {
    const { fragmentShader } = injected();
    expect(fragmentShader).toContain('directionalLights[ 0 ].direction');
    expect(fragmentShader).toContain('uniform float uFolLampScatter;');
  });

  it('puts a material under folCoverage with alpha to coverage on', async () => {
    const { applyFoliageCoverage } = await import('./foliageShading');
    const material = applyFoliageCoverage(new THREE.MeshStandardMaterial({ alphaTest: 0.4 }));
    expect(material.alphaToCoverage).toBe(true);
  });
});
