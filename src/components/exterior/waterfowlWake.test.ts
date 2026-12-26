import { describe, expect, it } from 'vitest';
import { visualTerm } from '../../runtime/visualTerms';
import { BIRD_WAKE_SHAPE, birdWakeArm, layBirdWake } from './waterfowlWake';
import { birdAt, birdsOf, createWaterfowl, type BirdPlace } from './Waterfowl';

const n = BIRD_WAKE_SHAPE.points;
const arm = () => ({
  x: new Float64Array(n + 1),
  z: new Float64Array(n + 1),
  s: new Float64Array(n + 1),
});
const place = (): BirdPlace => ({ x: 0, z: 0, heading: 0, speed: 0 });
const swimmers = [...birdsOf('lake'), ...birdsOf('lock')];

describe('the V behind a swimming bird (ART A17)', () => {
  it('spreads and dies away behind, and is gone at its end', () => {
    for (const bird of swimmers) {
      for (let t = 3; t < 60; t += 7.3) {
        const left = arm(),
          right = arm();
        birdWakeArm(bird, t, -1, left.x, left.z, left.s);
        birdWakeArm(bird, t, 1, right.x, right.z, right.s);
        const gap = (i: number) => Math.hypot(left.x[i] - right.x[i], left.z[i] - right.z[i]);
        expect(gap(n)).toBeGreaterThan(gap(0) + 1);
        expect(left.s[n]).toBe(0);
        expect(Math.max(...left.s)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('bends along the way the bird came, whatever way it faces now', () => {
    // Each point is the place the bird had then, moved straight out from its heading then.
    const bird = swimmers.find((b) => b.tall)!;
    const { x, z, s } = arm();
    let bent = 0;
    for (let t = 5; t < 65; t += 2.5) {
      birdWakeArm(bird, t, 1, x, z, s);
      const now = birdAt(bird, t, place()),
        then = birdAt(bird, t - BIRD_WAKE_SHAPE.life, place());
      expect(Math.hypot(x[n] - then.x, z[n] - then.z)).toBeLessThan(2.4);
      const turn = Math.abs(
        Math.atan2(Math.sin(now.heading - then.heading), Math.cos(now.heading - then.heading))
      );
      bent = Math.max(bent, turn);
    }
    expect(bent).toBeGreaterThan(0.5);
  });

  it('writes only inside its own quarter, and the same again at the same time', () => {
    const bird = birdsOf('lake').find((b) => b.tall)!;
    const side = 192,
      size = 384,
      at = birdAt(bird, 20, place());
    const draw = () => {
      const field = new Uint8ClampedArray(size * size * 4).fill(128);
      // The quarter's edge runs through the bird, so half its wake has nowhere to go.
      layBirdWake(
        { field, size, side, scale: side / 12, x0: at.x - 12, z0: at.z - 6, ox: 0, oy: 192 },
        bird,
        20,
        1
      );
      return field;
    };
    const first = draw();
    let inside = 0,
      outside = 0;
    first.forEach((v, i) => {
      if (v === 128) return;
      const texel = i >> 2,
        u = texel % size,
        w = Math.floor(texel / size);
      if (u < side && w >= 192) inside++;
      else outside++;
    });
    expect(outside).toBe(0);
    expect(inside).toBeGreaterThan(60);
    expect(draw()).toEqual(first);
  });

  it('takes the green spikes off the birds, and keeps them while it is off', () => {
    const triangles = (on: number) => {
      visualTerm('artA17').value = on;
      const flock = createWaterfowl('lake');
      const count = flock.mesh.geometry.index!.count / 3;
      flock.dispose();
      return count;
    };
    const old = visualTerm('artA17').value;
    try {
      expect(triangles(1)).toBeLessThan(triangles(0));
    } finally {
      visualTerm('artA17').value = old;
    }
  });
});
