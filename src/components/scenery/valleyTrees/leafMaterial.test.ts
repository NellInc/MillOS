import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { FOLIAGE_ALPHA_TEST } from '../../../textures/foliage';
import { NORMAL_BOTH_SIDES } from '../bothSides';
import { treeMaterials } from './leafMaterial';
import { LEAF_SEASON, setLeafSeason } from './leafSeason';
import { sprayLevels } from './sprayPixels';
import { KIND_UNIFORMS } from './treeSeason';

const compile = (
  material: THREE.Material,
  lib: { vertexShader: string; fragmentShader: string }
) => {
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: lib.vertexShader,
    fragmentShader: lib.fragmentShader,
  };
  material.onBeforeCompile(shader as never, null as never);
  return shader;
};

afterEach(() => setLeafSeason({ tint: '#ffffff', turned: '#ffffff', turn: 0, density: 1 }));

describe('the one leaf and bark material', () => {
  it('carries wind, season, crown shading and the handover between levels', () => {
    const { vertexShader, fragmentShader, uniforms } = compile(
      treeMaterials().tree,
      THREE.ShaderLib.standard
    );
    // Every kind of tree has a year of its own (E17).
    for (const name of ['uWindTime', 'uWindStrength', 'uKindNow', 'uKindTurnedA', 'uKindTwig'])
      expect(uniforms[name], name).toBeDefined();
    expect(uniforms.uKindNow).toBe(KIND_UNIFORMS.uKindNow);
    expect(vertexShader).toContain('attribute float leafSeed');
    expect(vertexShader).toContain('attribute float treeKind');
    expect(vertexShader).toContain('#define LEAF_FADE');
    expect(vertexShader).toContain('seasonShed( now, tree )');
    // A sprig closes to a point after the wind has moved it and before it is projected.
    const gone = vertexShader.indexOf('if ( leafSeed >= 0.0 && ( treeFade > 0.0');
    const moved = vertexShader.indexOf('dot( swayFrame[ 0 ].xyz, sway )');
    expect(moved).toBeGreaterThan(0);
    expect(gone).toBeGreaterThan(moved);
    expect(gone).toBeLessThan(vertexShader.indexOf('#include <project_vertex>'));
    expect(NORMAL_BOTH_SIDES).not.toContain('gl_FrontFacing');
    expect(fragmentShader).not.toContain('gl_FrontFacing ? 1.0 : - 1.0');
  });

  it('bends and drops the same leaves in the shadow pass', () => {
    const { vertexShader, uniforms } = compile(treeMaterials().depth, THREE.ShaderLib.depth);
    expect(vertexShader).toContain('dot( swayFrame[ 0 ].xyz, sway )');
    expect(vertexShader).toContain('seasonShed( now, tree )');
    expect(uniforms.uKindNow).toBe(KIND_UNIFORMS.uKindNow);
  });

  it('has a program name that never changes', () => {
    const { tree, depth } = treeMaterials();
    expect(tree.customProgramCacheKey()).toBe(tree.customProgramCacheKey());
    expect(depth.customProgramCacheKey()).not.toBe(tree.customProgramCacheKey());
    expect(treeMaterials().tree).toBe(tree);
  });
});

describe('the season', () => {
  it('sets what it is given and leaves the rest', () => {
    setLeafSeason({ density: 0.4, tint: '#ffddaa' });
    setLeafSeason({ turn: 3 });
    expect(LEAF_SEASON.uLeafDensity.value).toBe(0.4);
    expect(LEAF_SEASON.uLeafTurn.value).toBe(1);
    expect(LEAF_SEASON.uLeafTint.value.getHexString()).toBe('ffddaa');
  });
});

describe('the sheet of sprays', () => {
  const levels = sprayLevels(FOLIAGE_ALPHA_TEST);
  it('has every smaller copy down to one texel, as a picture without gaps must', () => {
    expect([levels[0].width, levels[0].height]).toEqual([1024, 512]);
    levels.forEach((level, i) => {
      expect(level.width).toBe(Math.max(1, 1024 >> i));
      expect(level.height).toBe(Math.max(1, 512 >> i));
      expect(level.data.length).toBe(level.width * level.height * 4);
    });
    expect([levels.at(-1)!.width, levels.at(-1)!.height]).toEqual([1, 1]);
  });
  it('keeps the leaves as full in the small copies as in the large', () => {
    const cover = ({ data }: (typeof levels)[number]) => {
      let n = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] / 255 >= FOLIAGE_ALPHA_TEST) n++;
      return n / (data.length / 4);
    };
    const full = cover(levels[0]);
    expect(full).toBeGreaterThan(0.25);
    for (let i = 1; i < 6; i++)
      expect(Math.abs(cover(levels[i]) - full), `level ${i}`).toBeLessThan(0.08);
  });
});
