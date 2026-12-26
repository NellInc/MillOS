import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BRIGHT_STARS,
  buildStarGrid,
  createNightSkyUniforms,
  LUNAR_MONTH,
  moonLitShare,
  moonPhaseAngle,
  STAR_CELL_MARGIN,
  STAR_GRID,
  starCell,
  starFrame,
  starLight,
  starVector,
  updateNightSky,
  withNightSky,
} from './nightSky';
import { OPTIMIZED_SKY_FRAGMENT_SHADER } from './OptimizedSkySystem';
import { sampleAtmosphere, sampleCelestial } from '../../simulation/atmosphere';

const toWorld = (solarAngle: number, ra: number, dec: number) =>
  new THREE.Vector3(...starVector(ra, dec)).applyMatrix3(
    starFrame(solarAngle, new THREE.Matrix3()).clone().transpose()
  );

describe('the stars', () => {
  it('turn with the sun: the point twelve hours along the equator is where the sun is', () => {
    for (const hour of [3, 9, 12, 15.5, 19, 22]) {
      const atmosphere = sampleAtmosphere(0, hour, 'clear');
      const sun = new THREE.Vector3(...sampleCelestial(atmosphere).sunDirection);
      expect(toWorld(atmosphere.solarAngle, 12, 0).distanceTo(sun)).toBeLessThan(1e-5);
    }
  });

  it('have one pole, about which everything else turns', () => {
    const pole = toWorld(0.4, 5, 90);
    expect(toWorld(2.9, 17, 90).distanceTo(pole)).toBeLessThan(1e-6);
    expect(pole.y).toBeGreaterThan(0.5);
  });

  it('gives every named star a cell of its own, clear of the edges of a face', () => {
    const grid = buildStarGrid();
    let kept = 0;
    for (const [ra, dec, magnitude] of BRIGHT_STARS) {
      const at = starCell(starVector(ra, dec));
      const [cu, cv] = [Math.floor(at.u * STAR_GRID), Math.floor(at.v * STAR_GRID)];
      const texel = grid
        .subarray((cv * STAR_GRID * 6 + at.face * STAR_GRID + cu) * 4)
        .subarray(0, 4);
      if (texel[2] === Math.round(Math.sqrt(starLight(magnitude)) * 255)) kept += 1;
      for (const [place, cell] of [
        [texel[0], cu],
        [texel[1], cv],
      ]) {
        if (cell === 0) expect(place / 255).toBeGreaterThanOrEqual(STAR_CELL_MARGIN - 0.01);
        if (cell === STAR_GRID - 1)
          expect(place / 255).toBeLessThanOrEqual(1 - STAR_CELL_MARGIN + 0.01);
      }
    }
    expect(kept).toBe(BRIGHT_STARS.length);
    expect(buildStarGrid()).toEqual(grid);
  });
});

describe('the moon', () => {
  it('waxes to full and wanes, and is never quite new', () => {
    const shares = Array.from({ length: 60 }, (_, day) => moonLitShare(moonPhaseAngle(day * 720)));
    expect(Math.max(...shares)).toBeGreaterThan(0.98);
    expect(Math.min(...shares)).toBeGreaterThan(0.05);
    expect(moonPhaseAngle(0)).toBeCloseTo(moonPhaseAngle(LUNAR_MONTH * 1440), 6);
    // Three nights short of full when the mill opens, so the first night has a moon worth seeing.
    expect(shares[0]).toBeGreaterThan(0.8);
  });
});

it('goes into the dome in two places, and says so if the dome has moved on', () => {
  const dome = withNightSky(OPTIMIZED_SKY_FRAGMENT_SHADER);
  expect(dome).toContain('uniform vec4 uNightShown');
  expect(OPTIMIZED_SKY_FRAGMENT_SHADER).not.toContain('uNight');
  expect(() => withNightSky('void main() {}')).toThrow('Night sky');
  const uniforms = createNightSkyUniforms();
  updateNightSky(
    uniforms,
    sampleAtmosphere(0, 22, 'clear'),
    new THREE.Vector3(0, 1, 0),
    0,
    0,
    0,
    1
  );
  expect(uniforms.uNightShown.value.toArray()).toEqual([0, 0, 0, 1]);
});
