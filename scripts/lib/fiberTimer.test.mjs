import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createFiberClock, useFiberTimer } from './fiberTimer.ts';

describe('Fiber Timer bridge', () => {
  it('holds a manual timeline and excludes the pause on resume', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(100);
    try {
      const clock = createFiberClock(THREE);
      expect(clock.getDelta()).toBe(0);
      now.mockReturnValue(125);
      expect(clock.getDelta()).toBeCloseTo(0.025);
      clock.stop();
      clock.elapsedTime = 12;
      now.mockReturnValue(7125);
      expect(clock.getElapsedTime()).toBe(12);
      clock.start();
      clock.elapsedTime = 12;
      now.mockReturnValue(7141);
      expect(clock.getElapsedTime()).toBeCloseTo(12.016);
    } finally {
      now.mockRestore();
    }
  });

  it.each(['THREE', 'THREE__namespace'])('uses the renderer namespace %s', (name) => {
    const source = useFiberTimer(`clock: new ${name}.Clock()`);
    expect(source).toContain('new Timer()');
    expect(source.endsWith(`)(${name})`)).toBe(true);
  });
});
