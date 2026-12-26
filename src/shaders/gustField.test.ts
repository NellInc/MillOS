import { describe, expect, it } from 'vitest';
import { GUST, GUST_GLSL, GUST_SPAN, gustAt, gustForce, gustSpeed, stepGust } from './gustField';

const WAY = { x: 0.82, y: 0.57 };
const length = Math.hypot(WAY.x, WAY.y);

describe('the gust field (E6)', () => {
  it('cannot be seen to wrap', () => {
    for (let i = 0; i < 40; i++) {
      const x = i * 13.7 - 200,
        z = i * 7.9 - 90;
      expect(gustAt(x, z, GUST_SPAN, WAY)).toBeCloseTo(gustAt(x, z, 0, WAY), 6);
    }
  });

  it('carries the same gust downwind', () => {
    // Where a gust is now, it was a metre upwind a metre of travel ago.
    for (let i = 0; i < 30; i++) {
      const x = i * 5.3,
        z = 40 - i * 3.1,
        go = 7;
      const there = gustAt(x + (WAY.x / length) * go, z + (WAY.y / length) * go, go * length, WAY);
      expect(there).toBeCloseTo(gustAt(x, z, 0, WAY), 1);
    }
  });

  it('has lulls and full gusts in any ten seconds at a place', () => {
    for (const wind of [0.2, 0.92]) {
      let low = 1,
        high = 0;
      for (let t = 0; t < 30; t += 0.25) {
        const g = gustAt(75, 162, t * gustSpeed(wind), WAY);
        low = Math.min(low, g);
        high = Math.max(high, g);
      }
      expect(low).toBeLessThan(0.12);
      expect(high).toBeGreaterThan(0.6);
    }
  });

  it('blows more than three times as hard in a storm, and builds up to it', () => {
    expect(gustForce(0.92) / gustForce(0.2)).toBeGreaterThan(3);
    stepGust(0.2, 0.016);
    expect(GUST.uWindStrength.value).toBeCloseTo(gustForce(0.2), 5);
    stepGust(0.92, 0.016);
    expect(GUST.uWindStrength.value).toBeLessThan(gustForce(0.3));
    for (let i = 0; i < 2000; i++) stepGust(0.92, 0.016);
    expect(GUST.uWindStrength.value).toBeCloseTo(gustForce(0.92), 2);
    expect(GUST.uGustTravel.value).toBeLessThan(GUST_SPAN);
  });

  it('is written once: the shader takes its numbers from the same table', () => {
    expect(GUST_GLSL).toContain(((2 * Math.PI * 17) / GUST_SPAN).toFixed(6));
  });
});
