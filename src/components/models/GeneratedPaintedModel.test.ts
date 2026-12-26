import { expect, it } from 'vitest';
import * as THREE from 'three';
import { applyGeneratedPaint } from './GeneratedPaintedModel';

it('keeps paint colours in uniforms and shader cache keys stable across colour variants', () => {
  const red = new THREE.MeshStandardMaterial();
  const blue = new THREE.MeshStandardMaterial();
  applyGeneratedPaint(red, '#ff0000', 'ochre');
  applyGeneratedPaint(blue, '#0000ff', 'ochre');
  expect(red.customProgramCacheKey()).toBe(blue.customProgramCacheKey());
  const shader = { uniforms: {}, fragmentShader: '#include <map_fragment>' } as Parameters<
    typeof red.onBeforeCompile
  >[0];
  red.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(shader.uniforms.millosPaintColor.value).toEqual(new THREE.Color('#ff0000'));
  expect(shader.fragmentShader).toContain('#include <map_fragment>');
  expect(shader.fragmentShader).toContain('diffuseColor.rgb = mix');
  red.dispose();
  blue.dispose();
});

it('masks each palette by its own rule in one stable program for all of them', () => {
  const programs = (['ochre', 'blue', 'green'] as const).map((profile) => {
    const material = new THREE.MeshStandardMaterial();
    applyGeneratedPaint(material, '#ffcc00', profile);
    const shader = { uniforms: {}, fragmentShader: '#include <map_fragment>' } as Parameters<
      typeof material.onBeforeCompile
    >[0];
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    material.dispose();
    return {
      key: material.customProgramCacheKey(),
      text: shader.fragmentShader,
      kind: shader.uniforms.millosPaintKind.value as number,
    };
  });
  const [{ key, text }] = programs;
  expect(key).toBe('millos-generated-paint-v2');
  expect(programs.every((other) => other.key === key && other.text === text)).toBe(true);
  // What the shader takes each number for, in the order its rules stand.
  expect(programs.map(({ kind }) => kind)).toEqual([0, 1, 2]);
  const [ochre, blue, green] = [
    'paintSample.r - paintSample.b)',
    'paintSample.b - max(paintSample.r, paintSample.g)',
    'paintSample.g - max(paintSample.r, paintSample.b)',
  ].map((rule) => text.indexOf(rule));
  expect(text.indexOf('millosPaintKind == 0')).toBeLessThan(ochre);
  expect(ochre).toBeLessThan(text.indexOf('millosPaintKind == 1'));
  expect(text.indexOf('millosPaintKind == 1')).toBeLessThan(blue);
  expect(blue).toBeLessThan(green);
});
