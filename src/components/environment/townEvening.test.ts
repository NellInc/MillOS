import { describe, expect, it } from 'vitest';
import { applyTownEvening, windowsLit } from './townEvening';
import { artOn } from '../../runtime/artSwitches';
import { createHillTownMaterial } from './hillTown';

describe("the hill town's evening (E12)", () => {
  it('lights most windows at supper, one in three or four at ten, hardly any at three', () => {
    expect(windowsLit(19.5)).toBeGreaterThan(0.38);
    expect(windowsLit(22)).toBeGreaterThan(0.22);
    expect(windowsLit(22)).toBeLessThan(0.34);
    expect(windowsLit(3)).toBeLessThan(0.08);
    expect(windowsLit(6)).toBeGreaterThan(windowsLit(4.5));
    for (let hour = 0; hour < 24; hour += 0.05)
      expect(Math.abs(windowsLit(hour + 0.05) - windowsLit(hour))).toBeLessThan(0.02);
  });

  it('finds its places in the town shader, and leaves it alone while the switch is off', () => {
    const material = createHillTownMaterial();
    const before = material.customProgramCacheKey();
    applyTownEvening(material);
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <project_vertex>',
      fragmentShader:
        '#include <common>\nvoid main() {\n#include <color_fragment>\n#include <emissivemap_fragment>\n#include <fog_fragment>\n}',
    };
    material.onBeforeCompile(shader as never, {} as never);
    expect(shader.fragmentShader.includes('uTownWake')).toBe(artOn('E12'));
    expect(material.customProgramCacheKey() === before).toBe(!artOn('E12'));
  });
});
