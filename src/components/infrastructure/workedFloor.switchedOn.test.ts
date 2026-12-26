// The worked floor (`B17`) as the hall mounts it, with its switch on.
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=B17'));

import * as THREE from 'three';
import { floorTrackSegments } from '../../textures/factoryFloorMacro';
import { WORN_PAINT, applyWornPaint, coatOver } from '../../textures/workedFloor';
import { FLOOR_MATERIAL } from './OptimizedFactoryInfrastructure';

const built = (material: THREE.Material) => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
  const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader, fragmentShader };
  material.onBeforeCompile(shader as never, undefined as never);
  return shader;
};
const count = (text: string, part: string) => text.split(part).length - 1;

describe('the worked floor, switched on', () => {
  it('draws the slab from the new sheet, in the place of the old grain', () => {
    const { uniforms, fragmentShader } = built(FLOOR_MATERIAL);
    expect(uniforms.uWorkedFloor.value).toBeInstanceOf(THREE.DataTexture);
    // One texture in, one out: the slab is near the card's sixteen.
    expect(uniforms.uFloorDetail).toBeUndefined();
    expect(fragmentShader).not.toContain('texture2D( uFloorDetail');
    expect(fragmentShader).not.toContain('textureGrad( uFloorDetail');
    expect(fragmentShader).toContain('wfShade');
    expect(fragmentShader).toContain('roughnessFactor + wfShine');
    // What comes after still finds what it reads.
    for (const name of ['vec3 halWork', 'vec2 halW ', 'slabOcclusion = 0.'])
      expect(count(fragmentShader, name), name).toBe(1);
  });

  it('wears the paint on the same tracks and lets the slab show through', () => {
    const paint = coatOver(new THREE.MeshStandardMaterial());
    applyWornPaint(paint, { plane: 'xz', cacheKey: 'test' });
    const { fragmentShader } = built(paint);
    expect(count(fragmentShader, 'halSeg( halW')).toBe(floorTrackSegments().length);
    expect(fragmentShader).toContain('diffuseColor.a *= wpCoat');
    expect(fragmentShader).not.toContain('discard;\ndiffuseColor');
    // With the solid things, so that the yellow lines laid over a lane stay over it.
    expect(paint.transparent).toBe(false);
    expect(paint.blending).toBe(THREE.CustomBlending);
    // Any other paint keeps its place in the queue and is cut out instead.
    const solid = applyWornPaint(new THREE.MeshStandardMaterial(), { plane: 'xy', cacheKey: 't' });
    expect(built(solid).fragmentShader).toContain('wpCoat < 0.5 ) discard');
    expect(WORN_PAINT.through).toBeLessThan(0.7);
  });
});
