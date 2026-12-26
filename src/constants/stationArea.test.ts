import { expect, it } from 'vitest';
import { destinations, WALK_ROUTES } from '../components/game/walkDirections';
import { RAILWAY_STATION } from './railwayLayout';
import { inStationArea } from './stationArea';

it('is the forecourt, the building and both platforms with their ramps, and nothing of the mill', () => {
  const { platform1, platform2, forecourt, centreZ } = RAILWAY_STATION;
  for (const [x, z] of [
    destinations.railway,
    [forecourt.minX + 1, centreZ],
    [platform1.maxX, platform1.minZ],
    [platform2.maxX, platform2.maxZ],
  ])
    expect(inStationArea(x, z)).toBe(true);
  for (const place of ['hall', 'lift', 'millStop', 'meadowStop', 'zoneSilos', 'home'] as const)
    expect(inStationArea(...destinations[place]), place).toBe(false);
  // The walk there comes in from outside it.
  expect(inStationArea(...WALK_ROUTES.station[0])).toBe(false);
});
