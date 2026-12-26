import { BlendFunction, BloomEffect } from 'postprocessing';
import { describe, expect, it } from 'vitest';
import { BLOOM, composerDisplayLevels } from '../../constants/colorGrade';
import { LampGlowEffect } from './FilmLook';
import { guardGlowSource, HAZE_MOST, heldGlow, SCENE_GLOW, SCENE_GLOW_SETTINGS } from './sceneGlow';

type Rgb = [number, number, number];
const each = (a: Rgb, f: (v: number, i: number) => number) => a.map(f) as Rgb;

describe('the guard before the glow (A2)', () => {
  it.each([
    ['the scene glow', new BloomEffect({ luminanceThreshold: 1, luminanceSmoothing: 0.2 })],
    ['the lamp glow', new LampGlowEffect()],
  ])('stands in front of every read of %s, once', (_name, effect) => {
    const material = effect.luminanceMaterial;
    expect(guardGlowSource(material)).toBe(true);
    const guarded = material.fragmentShader;
    const [guard, main] = [
      guarded.slice(0, guarded.indexOf('void main')),
      guarded.split('void main')[1],
    ];
    expect(main).toContain('glowSource(inputBuffer,');
    expect(main).not.toContain('texture2D(');
    // By the bits: a compiler may drop `isnan` and `x != x`.
    expect(guard).toContain('floatBitsToUint');
    expect(guard).not.toMatch(/uniform (lowp|mediump) sampler2D/);
    expect(guardGlowSource(material)).toBe(true);
    expect(material.fragmentShader).toBe(guarded);
    effect.dispose();
  });

  it('says so, and changes nothing, when the library reads its picture another way', () => {
    const other = {
      fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }',
      needsUpdate: false,
    };
    expect(guardGlowSource(other)).toBe(false);
    expect(other).toEqual({
      fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }',
      needsUpdate: false,
    });
  });
});

describe('the glow on a sunlit wall (A1)', () => {
  // Cream stone at 17.25 on Ultra, and the wide blur of the same wall round it.
  const wall: Rgb = [2.4, 1.45, 0.95];
  const veil = (share: number) => each(wall, (v) => v * share);
  const screen = (a: Rgb, b: Rgb) => each(a, (v, i) => v + b[i] - Math.min(v * b[i], 1));
  const add = (a: Rgb, b: Rgb) => each(a, (v, i) => v + b[i]);

  it('never takes green away while it gives red, as the old mixing did', () => {
    const plain = composerDisplayLevels(wall, 0);
    const old = composerDisplayLevels(screen(wall, veil(BLOOM.intensity)), 0);
    expect(old[0]).toBeGreaterThan(plain[0]);
    expect(old[1] - old[2]).toBeLessThan(plain[1] - plain[2]);
    for (const most of [HAZE_MOST.day, HAZE_MOST.night]) {
      const glow = heldGlow(veil(SCENE_GLOW.intensity), most) as Rgb;
      const now = composerDisplayLevels(add(wall, glow), 0);
      expect(now[1], `green at ${most}`).toBeGreaterThanOrEqual(plain[1]);
    }
  });

  it('lays no fog on a dark doorway in a bright wall, and leaves a lamp its halo', () => {
    const [most] = heldGlow(veil(SCENE_GLOW.intensity), HAZE_MOST.day);
    expect(most).toBeLessThan(HAZE_MOST.day);
    const halo = [0.05, 0.036, 0.015];
    const held = heldGlow(halo, HAZE_MOST.night);
    expect(held[0]).toBeGreaterThan(halo[0] * 0.7);
    expect(held[2] / held[0]).toBeCloseTo(halo[2] / halo[0], 10);
    expect(heldGlow([0, 0, 0], HAZE_MOST.day)).toEqual([0, 0, 0]);
  });

  it('is added to the picture, not screened', () => {
    expect(SCENE_GLOW_SETTINGS).toEqual({
      ...BLOOM,
      ...SCENE_GLOW,
      blendFunction: BlendFunction.ADD,
    });
  });
});
