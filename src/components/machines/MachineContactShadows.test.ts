import { expect, it } from 'vitest';
import { canonicalProcessMachines } from '../../simulation/materialTransport';
import { MachineType } from '../../types';
import { FLOOR_LAYERS } from '../../constants/renderLayers';
import { machineContactGeometry } from './MachineContactShadows';

it('grounds each installed footprint on its real deck and feathers to zero in one indexed draw', () => {
  expect(FLOOR_LAYERS.wornSecondary).toBe(0.03);
  const machines = canonicalProcessMachines();
  const geometry = machineContactGeometry(machines);
  expect(geometry.groups).toHaveLength(0);
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  const triangles = geometry.getIndex()!;
  expect(color.itemSize).toBe(4);
  expect(color.count).toBe(position.count);
  expect(triangles.count / 3).toBeLessThan(8000);
  for (const machine of machines) {
    const part = machineContactGeometry([machine]);
    part.computeBoundingBox();
    const level =
      machine.position[1] +
      FLOOR_LAYERS.wornSecondary -
      (machine.type === MachineType.PLANSIFTER ? 0.15 : 0);
    expect(part.boundingBox!.min.y).toBeCloseTo(level);
    expect(part.boundingBox!.max.y).toBeCloseTo(level);
    const alpha = part.getAttribute('color');
    expect(alpha.getW(0)).toBeGreaterThan(0.5);
    expect(alpha.getW(alpha.count - 1)).toBe(0);
    part.dispose();
  }
  let minArea = Infinity;
  for (let n = 0; n < triangles.count; n += 3) {
    const a = triangles.getX(n),
      b = triangles.getX(n + 1),
      c = triangles.getX(n + 2);
    const up =
      (position.getZ(b) - position.getZ(a)) * (position.getX(c) - position.getX(a)) -
      (position.getX(b) - position.getX(a)) * (position.getZ(c) - position.getZ(a));
    minArea = Math.min(minArea, up);
  }
  expect(minArea).toBeGreaterThan(0);
  geometry.dispose();
});
