import * as THREE from 'three';
import { expect, it, vi } from 'vitest';

// The share of the light a wall gives back is a constant of the page, so it is on from the start.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=endView'));

const { LOW_SUN_BRICK, LOW_SUN_STONE, lowSunNow, lowSunOn } = await import('./lowSunWalls');
const { LOW_SUN_KEY_GAIN_APPLIED, keyLightColour } = await import('../environment/keyLight');

/** `goldenHour` is 0 by day and at night, and 0.83 at 17:15. */
const at = (goldenHour: number) => {
  keyLightColour(new THREE.Color(), goldenHour, 0);
  return lowSunNow();
};

it('leaves the walls alone by day and at night', () => {
  expect(at(0)).toBe(0);
  expect(lowSunOn(new THREE.Color(0.7, 0.7, 0.7), LOW_SUN_BRICK).r).toBe(0.7);
});

it('gives back the most red in the evening, and never a whole wall', () => {
  expect(at(0.83)).toBeCloseTo(0.83, 6);
  for (const keep of [LOW_SUN_BRICK, LOW_SUN_STONE]) {
    const wall = lowSunOn(new THREE.Color(1, 1, 1), keep);
    expect(wall.r).toBeLessThan(wall.g);
    expect(wall.g).toBeLessThan(wall.b);
    expect(wall.r).toBeGreaterThan(0.55);
  }
  LOW_SUN_KEY_GAIN_APPLIED.value = 1;
});
