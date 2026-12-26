import { describe, expect, it } from 'vitest';
import { CANAL_SOUTH, CANAL_X, canalEdgeX } from '../../constants/canalLockLayout';
import { castleWorldPosition, clampWalkingSpawn } from '../castleNavigation';
import {
  FIRST_PERSON_RADIUS,
  SPAWN_ESCAPE_METRES,
  canStandAt,
  canWalkAway,
  findFreeWalkingSpawn,
} from '../firstPersonSpawn';

// First person puts the player down under the orbit camera. These hold the
// rule that wherever the camera is, the player can walk away from the spot.

/** Standing room behind the castle that no walk leads out of (found 2026-12-12). */
const CASTLE_YARD = [246, -321] as const;
/** A one-metre pocket in the south-west, found by the same sweep. */
const SOUTH_WEST_POCKET = [-99.75, 136.25] as const;

describe('first-person spawn', () => {
  for (const segments of [64, 128]) {
    it(`knows the two enclosures a camera can hover over, at terrain ${segments}`, () => {
      // The defect as it was: both are free to stand on, and neither has a way out.
      for (const [x, z] of [CASTLE_YARD, SOUTH_WEST_POCKET]) {
        expect(canStandAt(x, z, segments)).toBe(true);
        expect(canWalkAway(x, z, segments)).toBe(false);
      }
    });

    it(`puts a camera over either enclosure down outside it, at terrain ${segments}`, () => {
      for (const [x, z] of [CASTLE_YARD, SOUTH_WEST_POCKET]) {
        const [sx, sz] = findFreeWalkingSpawn(x, z, segments);
        expect(canStandAt(sx, sz, segments)).toBe(true);
        expect(canWalkAway(sx, sz, segments)).toBe(true);
      }
    });

    it(`keeps the castle court, which the stairs leave, at terrain ${segments}`, () => {
      // The court by the gate, in the castle's own frame (castleNavigation.test.ts).
      const [x, , z] = castleWorldPosition(7.2, 0.2, 2);
      expect(canWalkAway(x, z, segments)).toBe(true);
      expect(findFreeWalkingSpawn(x, z, segments)).toEqual([x, z]);
    });
  }

  it('sets nobody down in the canal, whose banks let nobody out', () => {
    // North of the footbridge, by the narrowboat, in the lock's chamber and above it.
    for (const z of [-90, 15, 60, 80, 100])
      for (const chair of [false, true]) {
        const [sx, sz] = findFreeWalkingSpawn(CANAL_X, z, 64, chair);
        const edge = canalEdgeX(sx < CANAL_X ? -1 : 1, sz);
        const ashore = sz > CANAL_SOUTH || Math.abs(sx - CANAL_X) > Math.abs(edge - CANAL_X);
        expect(ashore, `from z ${z} to (${sx}, ${sz}), chair ${chair}`).toBe(true);
        expect(canWalkAway(sx, sz, 64, SPAWN_ESCAPE_METRES, chair)).toBe(true);
      }
  });

  it('leaves an open spawn where the camera is', () => {
    // The front apron, the village green, the farm track.
    for (const [x, z] of [
      [10, 70],
      [-175, 0],
      [60, 150],
    ] as const) {
      const [sx, sz] = findFreeWalkingSpawn(x, z, 64);
      expect(Math.hypot(sx - x, sz - z)).toBeLessThan(8);
      expect(canWalkAway(sx, sz, 64)).toBe(true);
    }
  });

  it('lets the player walk away from every spawn on a 20 m sweep of camera positions', () => {
    const stuck: string[] = [];
    let tested = 0;
    for (let cx = -360; cx <= 360; cx += 20)
      for (let cz = -360; cz <= 360; cz += 20) {
        const [x, z] = clampWalkingSpawn(cx, cz, FIRST_PERSON_RADIUS);
        const [sx, sz] = findFreeWalkingSpawn(x, z, 64);
        tested++;
        if (!canStandAt(sx, sz, 64) || !canWalkAway(sx, sz, 64, SPAWN_ESCAPE_METRES))
          stuck.push(`camera (${cx}, ${cz}) -> (${sx.toFixed(1)}, ${sz.toFixed(1)})`);
      }
    expect(tested).toBeGreaterThan(1300);
    expect(stuck).toEqual([]);
  }, 120_000);
});
