import { act, cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const probe = vi.hoisted(() => ({
  scene: null as unknown,
  frames: new Set<() => void>(),
}));
vi.mock('@react-three/fiber', async () => {
  const { useEffect } = await import('react');
  return {
    useThree: (pick: (state: { scene: unknown }) => unknown) => pick({ scene: probe.scene }),
    useFrame: (callback: () => void) => {
      useEffect(() => {
        probe.frames.add(callback);
        return () => void probe.frames.delete(callback);
      });
    },
  };
});

import { setVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { GLAZING_ON_DEFINE, UPLIGHT_ON_DEFINE } from '../../shaders/interiorLighting';
import { IndoorSkyOcclusion } from './IndoorSkyOcclusion';

const lit = () => new THREE.MeshStandardMaterial();
const mount = (scene: THREE.Scene, material: THREE.Material) => {
  scene.add(new THREE.Mesh(new THREE.BufferGeometry(), material));
  return material as THREE.MeshStandardMaterial;
};
const frames = (count: number) =>
  act(() => {
    for (let i = 0; i < count; i++) for (const callback of [...probe.frames]) callback();
  });
const terms = ['litUplight', 'litGlazing'] as const;

describe('the light terms with a control', () => {
  let scene: THREE.Scene;
  let rest: number[];
  beforeEach(() => {
    scene = new THREE.Scene();
    probe.scene = scene;
    rest = terms.map((term) => visualTerm(term).value);
  });
  afterEach(() => {
    act(() => terms.forEach((term, i) => setVisualTerm(term, rest[i])));
    cleanup();
  });

  it('leave every material alone at rest, however late it mounts', () => {
    const early = mount(scene, lit());
    const before = [early.version, { ...early.defines }];
    render(<IndoorSkyOcclusion />);
    frames(45);
    const late = mount(scene, lit());
    const lateBefore = [late.version, { ...late.defines }];
    frames(600);
    expect([early.version, early.defines]).toEqual(before);
    expect([late.version, late.defines]).toEqual(lateBefore);
  });

  it('compile a term authored off in while its control is above 0, for late materials too', () => {
    const early = mount(scene, lit());
    const own = { ...early.defines };
    render(<IndoorSkyOcclusion />);
    for (const [term, define] of [
      ['litGlazing', GLAZING_ON_DEFINE],
      ['litUplight', UPLIGHT_ON_DEFINE],
    ] as const) {
      act(() => setVisualTerm(term, 1));
      expect(early.defines).toEqual({ ...own, [define]: '' });
      const late = mount(scene, lit());
      frames(31);
      expect(late.defines).toHaveProperty(define);
      act(() => setVisualTerm(term, 0));
      expect(early.defines).toEqual(own);
      expect(late.defines).not.toHaveProperty(define);
    }
  });

  it('take a term authored on out at 0', () => {
    const material = mount(scene, lit());
    const own = { ...material.defines };
    render(<IndoorSkyOcclusion />);
    act(() => setVisualTerm('litSunFacing', 0));
    expect(material.defines).toHaveProperty('MILLOS_SUN_FACING_OFF');
    act(() => setVisualTerm('litSunFacing', 1));
    expect(material.defines).toEqual(own);
  });
});
