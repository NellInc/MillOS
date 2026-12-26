import { describe, expect, it } from 'vitest';
import { createDriverHoldState, stepDriverHold } from './driverHold';
import { createManualForkliftState, type ManualFootprintBlocked } from './forkliftManualDrive';

const FRAME = 1 / 60;
const clear: ManualFootprintBlocked = () => false;
/** Something solid 2 cm in front of the body; the forklift faces +z from the origin. */
const ahead: ManualFootprintBlocked = (_x, z, radius) => z + radius > 1.32;
const at = (over: object = {}) => createManualForkliftState({ x: 0, z: 0, heading: 0, ...over });

describe('why the driven forklift is not moving', () => {
  it('names a person on foot while the driver holds the throttle, and only then', () => {
    const state = createDriverHoldState();
    const step = (throttle: number, yielding: boolean) =>
      stepDriverHold(state, at(), throttle, yielding, false, FRAME, clear, clear);
    expect(step(0, true)).toBeNull();
    expect(step(1, true)).toBe('pedestrian');
    expect(step(0, true)).toBeNull();
  });

  it('keeps the words over a gap of a few frames, then lets them go', () => {
    const state = createDriverHoldState();
    const step = (yielding: boolean) =>
      stepDriverHold(state, at(), 1, yielding, false, FRAME, clear, clear);
    step(true);
    for (let i = 0; i < 10; i++) expect(step(false)).toBe('pedestrian');
    for (let i = 0; i < 20; i++) step(false);
    expect(step(false)).toBeNull();
  });

  it('tells a wall from another vehicle', () => {
    const blocked = at({ blocked: true });
    expect(
      stepDriverHold(createDriverHoldState(), blocked, 1, false, false, FRAME, ahead, ahead)
    ).toBe('obstacle');
    expect(
      stepDriverHold(createDriverHoldState(), blocked, 1, false, false, FRAME, ahead, clear)
    ).toBe('vehicle');
  });

  it('stands while the forklift noses up to a wall, and goes once it drives on or turns back', () => {
    const state = createDriverHoldState();
    const step = (vehicle: object, throttle = 1) =>
      stepDriverHold(state, at(vehicle), throttle, false, false, 1, ahead, ahead);
    expect(step({ blocked: true })).toBe('obstacle');
    expect(step({ z: 0.02 })).toBe('obstacle');
    expect(step({ z: 0.3 })).toBeNull();
    expect(step({ blocked: true })).toBe('obstacle');
    expect(step({}, -1)).toBeNull();
  });
});
