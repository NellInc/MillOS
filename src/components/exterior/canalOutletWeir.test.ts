import { expect, it } from 'vitest';
import { createCanalOutletWeirCraftGeometry } from './canalOutletWeir';

it('preserves the two weir batches and seats the lantern over its light pool', () => {
  const { body, lens, lanternPoolY, lifebuoyBaseY } = createCanalOutletWeirCraftGeometry();
  try {
    expect(body.name).toBe('canal-outlet-weir-craft');
    expect(lens.name).toBe('canal-outlet-weir-lens');
    for (const [geometry, count] of [
      [body, 43146],
      [lens, 36],
    ] as const) {
      for (const attribute of ['position', 'normal', 'color', 'uv']) {
        expect(geometry.getAttribute(attribute).count).toBe(count);
      }
    }
    lens.computeBoundingBox();
    expect(lens.boundingBox?.min.y).toBeCloseTo(lanternPoolY + 2.935);
    expect(lens.boundingBox?.max.y).toBeCloseTo(lanternPoolY + 3.235);
    expect(lifebuoyBaseY).toBeCloseTo(-1.0991);
  } finally {
    body.dispose();
    lens.dispose();
  }
});
