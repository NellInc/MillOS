import { describe, expect, it } from 'vitest';
import type { RealmPoint } from '../../constants/publicRealmLayout';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { createTranslator } from '../../i18n';
import { FORKLIFT_FLEET_TAGS } from '../../stores/forkliftDriveStore';
import { palletMessages } from './PalletJob.messages';
import {
  fromCab,
  jobActive,
  jobLine,
  jobPlace,
  meetingPoint,
  PALLET_PATHS,
  placeName,
  stationStand,
} from './palletGuide';
import { canJoin, destinations, walkDirection, WALK_ROUTES } from './walkDirections';

const en = createTranslator(palletMessages, 'en');
const pt = createTranslator(palletMessages, 'pt-BR');
const { forklifts } = SITE_LAYOUT.routes;
const lanes = Object.fromEntries(
  Object.entries(forklifts).map(([dock, { points }]) => [
    dock === 'shipping' ? 'forklift-1' : 'forklift-2',
    points.map(([x, , z]): RealmPoint => [x, z]),
  ])
);
const between = (p: RealmPoint, a: RealmPoint, b: RealmPoint) => {
  const x = b[0] - a[0];
  const z = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * z) / (x * x + z * z || 1))
  );
  return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * z);
};
const offLane = (p: RealmPoint, lane: readonly RealmPoint[]) =>
  Math.min(...lane.slice(1).map((b, i) => between(p, lane[i], b)));

describe('the job’s line and place', () => {
  it('says what the job is doing in the Fleet Map’s own words', () => {
    const line = (phase: 'waiting' | 'carrying' | 'delivered' | 'returned') =>
      jobLine({ forklift: 'forklift-1', phase }, FORKLIFT_FLEET_TAGS, en);
    expect(line('waiting')).toBe('FLT01 · Waiting for pickup');
    expect(line('carrying')).toBe('FLT01 · On the forks');
    expect(line('delivered')).toBe('FLT01 · Set down at destination');
    expect(line('returned')).toBe('FLT01 · Returned to pickup');
    expect(jobLine({ prediction: 'forklift-2', phase: 'waiting' }, FORKLIFT_FLEET_TAGS, pt)).toBe(
      'Doca de recebimento · Aguardando coleta'
    );
  });

  it('is at the forklift, then the pickup, then the drop, then nowhere', () => {
    const job = { forklift: 'forklift-1', phase: 'waiting' as const };
    const at = (toPickup: number | undefined, driving = false) => jobPlace(job, toPickup, driving);
    expect(at(14)).toEqual({ forklift: 'forklift-1', at: 'forklift' });
    expect(at(6)).toEqual({ forklift: 'forklift-1', at: 'pickup' });
    expect(at(undefined)?.at).toBe('pickup');
    expect(jobPlace({ ...job, phase: 'carrying' }, 6, false)?.at).toBe('dropoff');
    for (const phase of ['delivered', 'returned'] as const) {
      expect(jobPlace({ ...job, phase }, 6, false)).toBeNull();
      expect(jobActive({ ...job, phase })).toBe(false);
    }
    expect(jobPlace(undefined, 6, false)).toBeNull();
    // From the cab it is always a station, never the forklift being driven.
    expect(at(14, true)?.at).toBe('pickup');
    // A chosen bay has no forklift of its own yet.
    expect(jobPlace({ prediction: 'forklift-2', phase: 'waiting' }, 30, false)).toEqual({
      forklift: 'forklift-2',
      at: 'pickup',
    });
    expect(jobPlace({ forklift: 'forklift-9', phase: 'waiting' }, 30, false)).toBeNull();
  });

  it('names each place as the Fleet Map does', () => {
    const name = (forklift: string, at: 'forklift' | 'pickup' | 'dropoff') =>
      placeName({ forklift, at }, FORKLIFT_FLEET_TAGS, en);
    expect(name('forklift-1', 'forklift')).toBe('FLT01');
    expect(name('forklift-1', 'pickup')).toBe('Collection point');
    expect(name('forklift-1', 'dropoff')).toBe('Shipping dock');
    expect(name('forklift-2', 'pickup')).toBe('Receiving dock');
    expect(name('forklift-2', 'dropoff')).toBe('Packing store');
  });

  it('gives the way from the cab, not from where the driver looks', () => {
    const cab = { x: 0, z: 42, dirX: -1, dirZ: 0 };
    expect(fromCab(cab, [-16, 42])).toEqual({ metres: 16, turn: 0 });
    // Heading west, north is to the right and south to the left.
    expect(fromCab(cab, [0, 32]).turn).toBeCloseTo(Math.PI / 2);
    expect(fromCab(cab, [0, 52]).turn).toBeCloseTo(-Math.PI / 2);
    expect(Math.abs(fromCab(cab, [10, 42]).turn)).toBeCloseTo(Math.PI);
  });
});

describe('the way to it on foot', () => {
  const stands = Object.keys(lanes).flatMap((id) =>
    (['pickup', 'dropoff'] as const).map((at) => [id, at, stationStand(id, at)] as const)
  );

  it('stands clear of both lanes, beside the right station', () => {
    for (const [id, at, stand] of stands) {
      for (const lane of Object.values(lanes))
        expect(offLane(stand, lane), `${id} ${at}`).toBeGreaterThanOrEqual(4);
      // Close enough to watch the load change hands.
      const lane = lanes[id];
      const spur = at === 'pickup' ? (id === 'forklift-1' ? [-16, 42] : [0, -47.56]) : null;
      const drop = id === 'forklift-1' ? [0, 47.56] : [-28, -22];
      const [x, z] = spur ?? drop;
      expect(lane.some((p) => p[0] === x && p[1] === z)).toBe(true);
      expect(Math.hypot(stand[0] - x, stand[1] - z), `${id} ${at}`).toBeLessThan(8);
    }
  });

  it('meets a moving forklift off its lane, indoors and never far from it', () => {
    const { bounds } = SITE_LAYOUT.factory;
    for (const lane of Object.values(lanes))
      for (let i = 1; i < lane.length; i++)
        for (let t = 0; t <= 1; t += 0.05) {
          const [a, b] = [lane[i - 1], lane[i]];
          const x = a[0] + (b[0] - a[0]) * t;
          const z = a[1] + (b[1] - a[1]) * t;
          const at = meetingPoint(x, z);
          expect(offLane(at, lane), `${x},${z}`).toBeGreaterThanOrEqual(3.99);
          expect(Math.hypot(at[0] - x, at[1] - z), `${x},${z}`).toBeLessThan(14);
          expect(at[0]).toBeGreaterThan(bounds.minX);
          expect(at[0]).toBeLessThan(bounds.maxX);
          expect(Math.abs(at[1])).toBeLessThan(bounds.maxZ);
        }
  });

  it.each([false, true])(
    'can be walked there and back (chair=%s)',
    (chair) => {
      const walks = (a: RealmPoint, b: RealmPoint) => {
        const parts = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 11));
        const at = (i: number): RealmPoint => [
          a[0] + ((b[0] - a[0]) * i) / parts,
          a[1] + ((b[1] - a[1]) * i) / parts,
        ];
        return Array.from({ length: parts }, (_, i) => i).every((i) =>
          canJoin(at(i), at(i + 1), false, chair, 128)
        );
      };
      for (const path of [...PALLET_PATHS, WALK_ROUTES.mills, WALK_ROUTES.millAisle])
        for (let i = 1; i < path.length; i++) {
          expect(walks(path[i - 1], path[i]), `${path[i - 1]} to ${path[i]}`).toBe(true);
          expect(walks(path[i], path[i - 1]), `${path[i]} to ${path[i - 1]}`).toBe(true);
        }
      const way = (from: RealmPoint, to: RealmPoint) =>
        walkDirection(from, 0, 'pallet', false, chair, 128, false, {
          path: [to],
          upstairs: false,
        })!;
      for (const [id, at, stand] of stands)
        for (const from of [
          destinations.hall,
          destinations.gate,
          destinations.lift,
          destinations.wc,
          ...stands.map(([, , other]) => other),
        ]) {
          const there = way(from, stand);
          expect(there, `${id} ${at} from ${from}`).toBeTruthy();
          expect(there.path.at(-1)).toEqual(stand);
          expect(there.next).toBe('pallet');
        }
      // Every meeting point is on the network.
      for (const lane of Object.values(lanes))
        for (const [x, z] of lane)
          expect(way(destinations.hall, meetingPoint(x, z)), `${x},${z}`).toBeTruthy();
      // And away again: the marked places are still found from beside a lane.
      for (const [, , stand] of stands)
        expect(
          walkDirection(stand, 0, 'lift', false, chair, 128) ??
            walkDirection(stand, 0, 'lift', false, chair, 128, false, null, true)
        ).toBeTruthy();
    },
    60_000
  );

  it('takes the lift down from the gallery first, and has no way to nowhere', () => {
    const approach = { path: [stationStand('forklift-1', 'pickup')], upstairs: false };
    expect(
      walkDirection(destinations.gallery, 0, 'pallet', true, false, 64, false, approach)
    ).toMatchObject({ next: 'lift', change: 'lift' });
    expect(walkDirection(destinations.hall, 0, 'pallet', false, false, 64)).toBeNull();
  });
});
