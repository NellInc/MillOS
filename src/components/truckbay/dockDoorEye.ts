/**
 * What the dock's doors show, let go no faster than doors go (art entry endCars).
 *
 * `readDockMotion` gives the look for the step the lorry is on. Two things it cannot
 * know: a forklift a player has driven into the doorway, which the rolling door came
 * down through, and a lorry whose service was cut short because it was loaded late,
 * whose doors were shut from one picture to the next. Every real rolling door has an
 * eye across its opening: with something in the beam it stops and goes up again.
 *
 * Only what is drawn. The controller's `doorsOpen` and its steps never pass through here.
 */
import { artOn } from '../../runtime/artSwitches';
import { positionRegistry } from '../../utils/positionRegistry';
import type { DockId, DockMotion } from './dockServiceMotion';

/** A second's worth of travel, at most: the fastest either goes in the planned visit is 0.41 and 1. */
const SHUTTER_PACE = 0.5;
const TRAILER_DOOR_PACE = 1.2;
/** The opening's half width, and what hangs in it (z 47.93), with a hand's breadth either way. */
const OPENING = { half: 2, from: 47.7, to: 48.3 } as const;
/** A forklift from its counterweight to the far edge of its pallet. */
const REACH = { behind: 1.27, ahead: 1.55 } as const;

/** Whether a forklift stands in that dock's doorway, under the leaf. */
export function forkliftUnderDoor(dock: DockId): boolean {
  const end = dock === 'shipping' ? 1 : -1;
  for (const lift of positionRegistry.getAllEntities()) {
    if (lift.kind === 'truck' || Math.abs(lift.x) > OPENING.half) continue;
    const along = (lift.dirZ ?? 1) * end;
    const back = lift.z * end - REACH.behind * along;
    const front = lift.z * end + REACH.ahead * along;
    if (Math.max(back, front) > OPENING.from && Math.min(back, front) < OPENING.to) return true;
  }
  return false;
}

interface Shown {
  shutter: number;
  trailerDoors: number;
  askedShutter: number;
  askedDoors: number;
}
const shown: Partial<Record<DockId, Shown>> = {};

const towards = (from: number, to: number, most: number) =>
  from + Math.max(-most, Math.min(most, to - from));

/** Takes the look asked for in `now` and leaves in it the look to draw, `seconds` of the plant on. */
export function easeDockDoors(dock: DockId, now: DockMotion, seconds: number): void {
  if (!artOn('endCars')) return;
  const { shutter, trailerDoors } = now;
  const last = shown[dock];
  // The first look, and another moment asked for while the clock stands, are taken as they are.
  if (
    !last ||
    (seconds <= 0 && (last.askedShutter !== shutter || last.askedDoors !== trailerDoors))
  )
    shown[dock] = { shutter, trailerDoors, askedShutter: shutter, askedDoors: trailerDoors };
  else {
    const held = shutter < last.shutter && last.shutter > 0.05 && forkliftUnderDoor(dock);
    last.shutter = towards(last.shutter, held ? 1 : shutter, SHUTTER_PACE * Math.max(0, seconds));
    last.trailerDoors = towards(
      last.trailerDoors,
      trailerDoors,
      TRAILER_DOOR_PACE * Math.max(0, seconds)
    );
    last.askedShutter = shutter;
    last.askedDoors = trailerDoors;
  }
  now.shutter = shown[dock]!.shutter;
  now.trailerDoors = shown[dock]!.trailerDoors;
}
