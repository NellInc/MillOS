import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyShoreWetness } from '../../utils/waterAppearance';
import { levelLakeLip, matteLakeLip } from './lakeLip';
import { createOrganicLakeBankGeometry } from './organicLakeGeometry';

describe('the rim of the lake (ART E5)', () => {
  it('is lit as level ground on every row, and nothing else of the bank moves', () => {
    const plain = createOrganicLakeBankGeometry(13, 13, 15, 15);
    const level = levelLakeLip(createOrganicLakeBankGeometry(13, 13, 15, 15));
    const up = (bank: THREE.BufferGeometry) =>
      Math.min(
        ...Array.from({ length: bank.attributes.normal.count }, (_, i) =>
          bank.attributes.normal.getZ(i)
        )
      );
    expect(up(level)).toBeGreaterThan(0.97);
    expect(up(plain)).toBeLessThan(up(level));
    expect(level.attributes.position.array).toEqual(plain.attributes.position.array);
  });

  it('finds the gloss it takes away from under the water', () => {
    const material = matteLakeLip(
      applyShoreWetness(new THREE.MeshStandardMaterial(), { attribute: true })
    );
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toContain('smoothstep(-0.02, 0.05, vWatShore)');
    expect(material.customProgramCacheKey()).toContain('matte-lip');
  });
});
