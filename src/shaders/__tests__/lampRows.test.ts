import * as THREE from 'three';
import { expect, it } from 'vitest';
import { lightRows } from '../lampRows';
import { applyCivicLampShadows, CIVIC_SHADOW_ATLAS } from '../civicLampShadows';
import { setVisualTerm } from '../../runtime/visualTerms';

const lamp = () => ({
  position: new THREE.Vector3(1, 2, 3),
  distance: 4,
  color: new THREE.Color(5, 6, 7),
  decay: 8,
  direction: new THREE.Vector3(9, 10, 11),
  coneCos: 0.75,
  penumbraCos: 0.875,
});
it('packs every point and cone field, rereads motion and isolates reflected arrays', () => {
  const a = [lamp(), lamp()],
    b = [lamp()];
  const rows = lightRows(a, false, 1);
  expect([...rows]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8]);
  expect([...lightRows(b, true, 1)]).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0.75, 0.875, 0, 0, 0,
  ]);
  a[1].position.x = -3;
  a[0].color.r = 0;
  expect(lightRows(a, false, 2)).toBe(rows);
  expect(rows[8]).toBe(-3);
  expect(rows[4]).toBe(0);
  expect(lightRows(b, true, 2)[4]).toBe(5);
  a.pop();
  expect(lightRows(a, false, 3).length).toBe(8);
});
it('preserves the stock shader variant and its light bindings across a same-page switch', () => {
  const m = new THREE.MeshStandardMaterial();
  const saved = CIVIC_SHADOW_ATLAS.value;
  const tex = new THREE.Texture();
  CIVIC_SHADOW_ATLAS.value = tex;
  const render = {
    info: { render: { frame: 1 } },
    xr: { isPresenting: false },
  } as THREE.WebGLRenderer;
  const compile = () => {
    const s = {
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
      uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms),
    } as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(s, render);
    return s;
  };
  try {
    applyCivicLampShadows(m);
    expect(m.customProgramCacheKey()).not.toContain('lamp-rows-v1');
    expect(compile().fragmentShader).not.toContain('millPointRows');
    setVisualTerm('routeLightRows', 1);
    const key = m.customProgramCacheKey();
    expect(key).toContain('lamp-rows-v1');
    const first = compile();
    const fragment = first.fragmentShader;
    m.onBeforeCompile(first, render);
    expect(first.fragmentShader).toBe(fragment);
    expect(first.fragmentShader).toContain('millPointAt(UNROLLED_LOOP_INDEX)');
    expect(first.fragmentShader).toContain('millSpotAt(UNROLLED_LOOP_INDEX)');
    expect(first.fragmentShader).toContain('civicVisibility(pointLight.position');
    const version = m.version;
    setVisualTerm('routeLightRows', 0);
    expect(m.version).toBeGreaterThan(version);
    const reference = compile();
    expect(reference.fragmentShader).not.toContain('millPointRows');
    expect(m.customProgramCacheKey()).not.toEqual(key);
    setVisualTerm('routeLightRows', 1);
    expect(m.customProgramCacheKey()).toEqual(key);
    reference.uniforms.pointLights.value = [lamp()];
    expect([...reference.uniforms.millPointRows.value]).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  } finally {
    setVisualTerm('routeLightRows', 0);
    m.dispose();
    tex.dispose();
    CIVIC_SHADOW_ATLAS.value = saved;
  }
});
