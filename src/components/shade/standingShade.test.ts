import { expect, it } from 'vitest';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { FEED_TANKER } from '../../constants/feedTankerLayout';
import { TANKER_WHEELS } from '../yardLife/feedTankerShape';
import { ShadePatches } from './shadePatches';
import { stampStanding, stampTanker, YARD_STANDING } from './standingShade';

it('puts a dark patch under every tyre of the tanker, however it stands', () => {
  for (const yaw of [0, 1.1, Math.PI]) {
    const patches = new ShadePatches();
    const [x, z] = [-15.4, 61.2];
    const middle = (FEED_TANKER.front - FEED_TANKER.back) / 2;
    const vehicle = {
      x: x + Math.sin(yaw) * middle,
      z: z + Math.cos(yaw) * middle,
      yaw,
      halfLength: (FEED_TANKER.front + FEED_TANKER.back) / 2,
      halfWidth: FEED_TANKER.half,
      present: true,
      speed: 0,
    };
    stampTanker(patches, vehicle, 1);
    expect(patches.end()).toBe(1 + 2 * TANKER_WHEELS.length);
    const place = patches.geometry.getAttribute('shadePlace');
    for (const [wx, wz] of TANKER_WHEELS)
      for (const side of [-1, 1]) {
        const px = x + side * wx * Math.cos(yaw) + wz * Math.sin(yaw);
        const pz = z - side * wx * Math.sin(yaw) + wz * Math.cos(yaw);
        const nearest = Math.min(
          ...Array.from({ length: patches.count - 1 }, (_, i) =>
            Math.hypot(place.getX(i + 1) - px, place.getZ(i + 1) - pz)
          )
        );
        expect(nearest).toBeLessThan(0.001);
      }
    patches.dispose();
  }
});

it('lays the shade of what stands in the yard on the floor it stands on', () => {
  const patches = new ShadePatches();
  for (const it of YARD_STANDING) stampStanding(patches, it, 1);
  expect(patches.end()).toBe(YARD_STANDING.length);
  const place = patches.geometry.getAttribute('shadePlace');
  YARD_STANDING.forEach((it, i) =>
    expect(place.getY(i)).toBeCloseTo(it.y ?? EXTERIOR_LAYERS.ground, 5)
  );
  patches.dispose();
});
