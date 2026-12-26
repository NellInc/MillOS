import { describe, expect, it } from 'vitest';
import {
  canJoin,
  destinations,
  GALLERY_ROUTE,
  walkDirection,
  WALK_ROUTES,
} from '../components/game/walkDirections';
import type { RealmPoint } from '../constants/publicRealmLayout';
import { workApproach, workGoal, WORK_SITES } from './workSites';

const metres = (a: RealmPoint, b: RealmPoint) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The walk's own steps, in the lengths a direction allows. */
function walks(a: RealmPoint, b: RealmPoint, upstairs: boolean, chair: boolean, segments: number) {
  const parts = Math.max(1, Math.ceil(metres(a, b) / 11));
  const at = (i: number): RealmPoint => [
    a[0] + ((b[0] - a[0]) * i) / parts,
    a[1] + ((b[1] - a[1]) * i) / parts,
  ];
  for (let i = 0; i < parts; i++)
    if (!canJoin(at(i), at(i + 1), upstairs, chair, segments)) return false;
  return true;
}

// One work for each place: works at the same place share its way.
const places = [
  ...new Map(Object.entries(WORK_SITES).map(([id, { place }]) => [place, id])).entries(),
];

describe('the way to a finished work on foot', () => {
  it.each(places)(
    'the %s (%s) can be walked and wheeled, there and back',
    (_place, id) => {
      const goal = workGoal(id);
      const approach = workApproach(goal)!;
      const { path, upstairs } = approach;
      const stand = path[path.length - 1];
      const runs = upstairs ? [GALLERY_ROUTE] : Object.values(WALK_ROUTES);
      const onRun = runs.some((run) =>
        run.some(
          (p, i) =>
            i > 0 &&
            Math.abs(metres(run[i - 1], path[0]) + metres(path[0], p) - metres(run[i - 1], p)) <
              1e-4
        )
      );
      expect(onRun, 'joins the walk').toBe(true);
      for (const chair of [false, true])
        for (const segments of [64, 128])
          for (let i = 1; i < path.length; i++) {
            const leg = `${path[i - 1]} to ${path[i]}, chair ${chair}, ${segments}`;
            expect(walks(path[i - 1], path[i], upstairs, chair, segments), leg).toBe(true);
            expect(walks(path[i], path[i - 1], upstairs, chair, segments), `${leg} back`).toBe(
              true
            );
          }
      const go = (from: RealmPoint, up: boolean, chair: boolean) =>
        walkDirection(from, 0, goal, up, chair, 128, false, approach);
      for (const chair of [false, true]) {
        const there = go(destinations.hall, false, chair)!;
        expect(there).toBeTruthy();
        if (upstairs) expect(there).toMatchObject({ next: 'lift', change: 'lift' });
        else expect(there.path.at(-1)).toEqual(stand);
        const arrived = go(stand, upstairs, chair)!;
        expect(arrived).toMatchObject({ next: goal, change: null });
        expect(arrived.metres).toBeCloseTo(0, 5);
        // And away again: a place off the marked walk still leads back to it.
        const back = walkDirection(stand, 0, 'hall', upstairs, chair, 128, false, null, true)!;
        expect(back, 'the way back').toBeTruthy();
        if (!upstairs) expect(back.path.at(-1)).toEqual(destinations.hall);
      }
    },
    60_000
  );

  it('gives no direction to a work without a place', () => {
    const goal = workGoal('members-library');
    expect(
      walkDirection(destinations.hall, 0, goal, false, false, 64, false, workApproach(goal))
    ).toBeNull();
  });

  it('adds the bay only to a walk that concerns a work', () => {
    const stand = workApproach(workGoal('spare-parts-store'))!.path.at(-1)!;
    expect(walkDirection(stand, 0, 'hall', false, false, 64)).toBeNull();
  });
});
