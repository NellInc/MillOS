import { describe, expect, it } from 'vitest';
import { APRON_PAINT_GEOMETRY } from './DockYardDressing';

describe('apron paint', () => {
  // A strip whose end took a wrong height would draw a line up into the air
  // (round 3, the c6 "cable" from the car-park lamp). Paint stays on the slab.
  it('keeps every ribbon vertex below 0.2 m', () => {
    const p = APRON_PAINT_GEOMETRY.getAttribute('position');
    let top = -Infinity;
    for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
    expect(p.count).toBeGreaterThan(0);
    expect(top).toBeLessThan(0.2);
  });
});
