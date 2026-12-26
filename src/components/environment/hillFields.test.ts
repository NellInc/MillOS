import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { artTerm } from '../../runtime/artSwitches';
import { setVisualTerm } from '../../runtime/visualTerms';
import '../../test/blankPictures';
import {
  FAR_FIELDS_AIR,
  FAR_FIELDS_COLOUR,
  FAR_FIELDS_CLEAR,
  farFieldsUniforms,
} from './farFields';
import {
  HILL_FIELDS_BEARING,
  HILL_FIELDS_FOOT,
  HILL_FIELDS_HEDGE,
  HILL_FIELDS_HEDGE_RELIEF,
  HILL_FIELDS_HEDGE_TONE,
  HILL_FIELDS_LIGHT,
  HILL_FIELDS_NORMAL,
  HILL_FIELDS_PARS,
  HILL_FIELDS_PASTURE,
  HILL_FIELDS_ROWS,
  HILL_FIELDS_SLOPE,
  HILL_FOOT_RISE,
  hillFieldsKey,
  injectHillFields,
} from './hillFields';

// E1 and E6 are on for everybody: a case that checks the other side starts from here.
beforeEach(() => {
  setVisualTerm('artE1', 0);
  setVisualTerm('artE6', 0);
});

const program = () =>
  ({
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>',
  }) as unknown as THREE.WebGLProgramParametersWithUniforms;

describe('the hills meeting the lawn (E1)', () => {
  it('leaves the hill program and its cache key alone until the switch is on', () => {
    const shader = program();
    injectHillFields(shader);
    expect(hillFieldsKey()).toBe('');
    expect(shader.vertexShader).toBe(program().vertexShader);
    expect(shader.fragmentShader).toBe(program().fragmentShader);
    expect(shader.uniforms.uArtE1.value).toBe(0);
    expect(shader.uniforms.uArtTurf.value).toBeNull(); // no texture asked for

    setVisualTerm('artE1', 1);
    injectHillFields(shader);
    expect(hillFieldsKey()).not.toBe('');
    expect(shader.uniforms.uArtE1).toBe(artTerm('E1'));
    expect(shader.uniforms.uArtA4).toBe(artTerm('A4'));
    expect(shader.uniforms.uArtTurf.value).toBeInstanceOf(THREE.Texture);
  });

  it('puts every step behind the shared strength', () => {
    for (const step of [
      HILL_FIELDS_BEARING,
      HILL_FIELDS_ROWS,
      HILL_FIELDS_PASTURE,
      HILL_FIELDS_HEDGE,
      HILL_FIELDS_HEDGE_TONE,
      HILL_FIELDS_FOOT,
      HILL_FIELDS_HEDGE_RELIEF,
      HILL_FIELDS_SLOPE,
      HILL_FIELDS_LIGHT,
    ])
      expect(step).toContain('if (uArtE1 > 0.0)');
  });

  it('lets the lawn climb unevenly, so its edge is no ruled line', () => {
    const [low, high] = HILL_FOOT_RISE;
    expect(low).toBeGreaterThan(0.5);
    expect(high / low).toBeGreaterThan(3);
  });

  it('takes the light of the level lawn at the join, in all three normals and the ridge', () => {
    for (const normal of ['normal', 'atmGeometric', 'nonPerturbedNormal'])
      expect(HILL_FIELDS_NORMAL).toContain(
        `${normal} = normalize(mix(${normal}, artUp, artLevel))`
      );
    expect(HILL_FIELDS_PARS).toMatch(/mix\(vec2\(1\.0\), millosRidgeLight\(.*\), artLevel\)/);
    expect(HILL_FIELDS_FOOT).toMatch(/artLevel = .*uArtE1;/);
  });

  it('gives the far range its fields through the same shared strength', () => {
    expect(farFieldsUniforms().uArtE1).toBe(artTerm('E1'));
    // Both start from zero low ground, so at 0 the colour and the air are untouched.
    expect(FAR_FIELDS_COLOUR).toContain('uArtE1');
    expect(FAR_FIELDS_CLEAR).toContain('artLow');
    expect(FAR_FIELDS_AIR).toContain('artLow');
  });
});
