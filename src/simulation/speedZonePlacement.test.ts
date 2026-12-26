import { describe, expect, it } from 'vitest';
import { defaultSavedLogisticsLayout } from '../stores/logisticsLayoutStore';
import { speedZoneLimit } from '../stores/safetyStore';
import { drivenLogisticsRoute } from './logisticsRuntime';
import { busiestIncidentSpot, zoneFromFields, zoneTouchesRoute } from './speedZonePlacement';

const { routes } = defaultSavedLogisticsLayout().layout;
const driven = (['shipping', 'receiving'] as const).map(
  (dock) => drivenLogisticsRoute(dock, routes[dock]).path
);

describe('the zone a form would add', () => {
  it('reads unreadable boxes as their defaults and never a zone of no size', () => {
    expect(zoneFromFields({ x: '', z: '-', radius: '' })).toEqual({ x: 0, z: 0, radius: 4 });
    expect(zoneFromFields({ x: '-12.5', z: '3', radius: '-2' })).toEqual({
      x: -12.5,
      z: 3,
      radius: 0.5,
    });
  });

  it('finds the hottest cell of the incident map, skipping entries it cannot read', () => {
    expect(busiestIncidentSpot([])).toBeNull();
    expect(busiestIncidentSpot([{ x: 1, z: 2, intensity: 0 }])).toBeNull();
    expect(
      busiestIncidentSpot([
        { x: 1, z: 2, intensity: 2 },
        { x: NaN, z: 2, intensity: 9 },
        { x: 5, z: 6, intensity: 4 },
        { x: 7, z: 8, intensity: 4 },
      ])
    ).toEqual({ x: 5, z: 6 });
    expect(busiestIncidentSpot(null as never)).toBeNull();
  });

  it('knows a zone at 0, 0 touches no route, and one beside a lane slows a forklift in it', () => {
    expect(zoneTouchesRoute({ x: 0, z: 0, radius: 4 }, driven)).toBe(false);
    for (const path of driven)
      for (let i = 0; i < path.length; i += 7) {
        const [x, , z] = path[i];
        const zone = { id: 'z', name: 'z', x: x + 2, z, radius: 4 };
        expect(zoneTouchesRoute(zone, driven)).toBe(true);
        expect(speedZoneLimit(x, z, [zone], 0.5, 3.5)).toBeLessThan(3.5);
      }
  });

  it('counts the leg that closes the loop', () => {
    const square = [
      [0, 0, 0],
      [10, 0, 0],
      [10, 0, 10],
      [0, 0, 10],
    ] as const;
    expect(zoneTouchesRoute({ x: -1, z: 5, radius: 1 }, [square])).toBe(true);
    expect(zoneTouchesRoute({ x: 5, z: 5, radius: 4 }, [square])).toBe(false);
  });
});
