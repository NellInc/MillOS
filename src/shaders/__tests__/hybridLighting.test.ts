import { expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { TerrainMaterial } from '../../components/terrain/TerrainMaterial';
import * as THREE from 'three';
import { installInteriorLighting } from '../interiorLighting';
import { setVisualTerm } from '../../runtime/visualTerms';

it('shares live bounce and spill controls across standard material clones', () => {
  installInteriorLighting(true);
  const { standard, physical } = THREE.ShaderLib;
  const clone = THREE.UniformsUtils.clone(standard.uniforms);
  expect(clone.hallOrbit.value).toBeInstanceOf(THREE.Data3DTexture);
  expect(clone.millEmitterField.value).toBeInstanceOf(THREE.DataTexture);
  expect(physical.vertexShader).toContain('millHallGain.x>0.');
  expect(physical.fragmentShader).toContain('millSpillGain.x > 0.');
  expect(setVisualTerm('hallBounce', 0)).toBe(true);
  expect(clone.millHallGain.value.x).toBe(0);
  expect(clone.millSpillGain.value.x).toBe(1);
  expect(setVisualTerm('localSpill', 0)).toBe(true);
  expect(clone.millSpillGain.value.x).toBe(0);
  setVisualTerm('hallBounce', 1);
  setVisualTerm('localSpill', 1);
});

it('keeps indoor samplers off the terrain program at the 16-texture limit', () => {
  const splatMap = new THREE.Texture();
  const { result, unmount } = renderHook(() => TerrainMaterial({ splatMap }));
  const terrain = result.current.props.object as THREE.MeshStandardMaterial;
  expect(terrain.defines).toMatchObject({ MILLOS_NO_SPILL: 1, MILLOS_NO_HALL_CACHE: 1 });
  expect(new THREE.MeshStandardMaterial().defines).not.toHaveProperty('MILLOS_NO_SPILL');
  unmount();
  splatMap.dispose();
});
