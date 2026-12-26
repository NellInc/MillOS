import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import '../../test/blankPictures';
import { firShadePatches, joinedShadeGlsl } from './hillShade';

/** Painting the hills' maps takes a slow machine half a minute, and only the program is read here. */
vi.mock('./hillMaps', async (real) => {
  const blank = new (await import('three')).DataTexture(new Uint8Array(4), 1, 1);
  const hillCountryMaps = () => ({ albedo: blank, field: blank, depth: blank });
  return { ...(await real<typeof import('./hillMaps')>()), hillCountryMaps };
});

const program = (material: THREE.Material) => {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  material.onBeforeCompile(shader as never, null as never);
  return shader.fragmentShader;
};

/** The hill's material with E2 off or on, each from a fresh load. */
async function hill(on: boolean) {
  vi.resetModules();
  const terms = await import('../../runtime/visualTerms');
  await import('../../runtime/artSwitches');
  terms.setVisualTerm('artE2', on ? 1 : 0);
  return import('./hillCountry');
}

describe('shade that reaches the foot (art entry E2)', () => {
  it('reads the cover once with E2 off and four times with it on, under its own program name', async () => {
    const off = await hill(false);
    const plain = off.createHillCountryMaterial('hill');
    const before = program(plain);
    expect(before.split('atmUV + atmCoverOff')).toHaveLength(2);
    expect(before).toContain('0.5 * smoothstep(0.15, 0.6, atmCover)');
    const name = plain.customProgramCacheKey();

    const joined = (await hill(true)).createHillCountryMaterial('hill');
    const after = program(joined);
    expect(after.split('atmUV + atmCoverOff')).toHaveLength(5);
    expect(after).toContain('0.5 * atmCast');
    expect(after).not.toContain('float atmCover =');
    // The patchwork of fields (finHills) puts its own name after it.
    expect(joined.customProgramCacheKey()).toBe(name.replace(/(?=_patchwork1|$)/, '_shade'));
  }, 60_000);

  it('narrows towards the foot', () => {
    const lows = [...joinedShadeGlsl('960.0').matchAll(/smoothstep\(([\d.]+)/g)].map((m) =>
      Number(m[1])
    );
    expect(lows).toEqual([...lows].sort((a, b) => a - b));
    expect(lows).toHaveLength(4);
  });

  it('starts a fir’s shade under its skirt', () => {
    const [patch] = firShadePatches([{ x: 3, z: 4, radius: 2 }]);
    expect(patch).toMatchObject({ x: 3, z: 4, kind: 'shade' });
    expect(patch.radius).toBeLessThan(2);
    expect(patch.radius).toBeGreaterThan(1);
  });
});
