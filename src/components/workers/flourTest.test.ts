import { describe, expect, it } from 'vitest';
import {
  FLOUR_TEST_BENCH,
  FLOUR_TEST_SECONDS,
  createFlourTestState,
  sampleFlourTest,
  stepFlourTest,
  type FlourTestCue,
  type TestPose,
} from './flourTest';

const at = (t: number) => sampleFlourTest(t, createFlourTestState());
const gap = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const THINGS = ['sieve', 'scoop', 'pencil', 'pan'] as const;

describe('the twelve second flour test', () => {
  it('sieves, scoops, weighs and writes, one after another', () => {
    expect(at(1.5).sieve.y).toBeGreaterThan(FLOUR_TEST_BENCH.top + 0.12);
    expect(at(1.5).falling).toBeGreaterThan(0.5);
    expect(at(5.3).inScoop).toBeGreaterThan(0.95);
    expect(at(7.4).inPan).toBeGreaterThan(0.99);
    expect(at(7.4).needle).toBeGreaterThan(1.3);
    expect(gap(at(8.3).right, at(8.3).pencil)).toBeLessThan(0.11);
    expect(at(8.1).pencil.x).toBeGreaterThan(at(8.6).pencil.x + 0.05);
  });

  it('neither makes nor loses flour, and ends as it began', () => {
    for (let t = 0; t < FLOUR_TEST_SECONDS; t += 0.02) {
      const s = at(t);
      expect(s.load + s.sifted + s.inScoop + s.inPan).toBeCloseTo(1, 9);
      for (const part of [s.load, s.sifted, s.inScoop, s.inPan])
        expect(part).toBeGreaterThanOrEqual(-1e-9);
    }
    expect(at(11.99).load).toBeCloseTo(1, 6);
  });

  it('never jumps, not even where the loop closes', () => {
    const dt = 1 / 120;
    let last = at(-dt);
    for (let t = 0; t < FLOUR_TEST_SECONDS; t += dt) {
      const now = at(t);
      for (const key of [...THINGS, 'left', 'right'] as const)
        expect(gap(now[key], last[key]) / dt, `${key} at ${t.toFixed(2)}`).toBeLessThan(1.8);
      expect(Math.abs(now.needle - last.needle) / dt).toBeLessThan(9);
      last = now;
    }
  });

  it('moves nothing that no hand is holding', () => {
    const dt = 1 / 120;
    for (let t = 0; t < FLOUR_TEST_SECONDS; t += dt) {
      const now = at(t),
        next = at(t + dt);
      for (const thing of THINGS) {
        const a: TestPose = now[thing],
          b: TestPose = next[thing];
        if (gap(a, b) < 1e-5 && Math.abs(a.roll - b.roll) < 1e-5) continue;
        const reach = Math.min(gap(now.left, a), gap(now.right, a));
        expect(reach, `${thing} at ${t.toFixed(2)}`).toBeLessThan(0.135);
      }
    }
  });

  it('puts everything back when the technician is called away', () => {
    const cue: FlourTestCue = { state: createFlourTestState(), seconds: 0, weight: 0 };
    for (let i = 0; i < 400; i++) stepFlourTest({ delta: 1 / 60, working: true, cut: false }, cue);
    expect(cue.weight).toBe(1);
    expect(cue.seconds).toBeGreaterThan(5);
    for (let i = 0; i < 90; i++) stepFlourTest({ delta: 1 / 60, working: false, cut: false }, cue);
    expect(cue.weight).toBe(0);
    expect(cue.seconds).toBe(0);
    expect(cue.state.load).toBe(1);
  });
});
