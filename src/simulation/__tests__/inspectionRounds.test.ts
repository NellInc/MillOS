import { expect, it } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { walkingCollides } from '../../utils/firstPersonSpawn';
import {
  COMMUNITY_ROSTER,
  MILL_ROUTINE_HOURS,
  WALK_HOURS_PER_METRE,
  createCommunityPose,
  followInspection,
  sampleCommunityPerson,
  type CommunityOperationsSnapshot,
} from '../communityLife';

const engineer = COMMUNITY_ROSTER.find((p) => p.id === 'mill-engineer')!;
const { rollerMills, sifters, packers } = SITE_LAYOUT.machines;
/** The engineer is back at the post here, with a whole stretch of work before the break. */
const START = MILL_ROUTINE_HOURS - (engineer.phase % MILL_ROUTINE_HOURS);

function round() {
  const pose = createCommunityPose();
  const operations: CommunityOperationsSnapshot = {
    machines: [],
    workOrders: [],
    batches: [],
    bakeryStocked: false,
  };
  let hour = START;
  sampleCommunityPerson(engineer, hour, pose);
  function step(id?: string, metres = 0.2) {
    const elapsed = metres * WALK_HOURS_PER_METRE;
    hour += elapsed;
    operations.workOrders = id ? [{ machineId: id, phase: 'verification' }] : [];
    sampleCommunityPerson(engineer, hour, pose);
    followInspection(engineer, pose, operations, hour, elapsed);
  }
  return { pose, step, time: () => hour - START };
}

it.each([...rollerMills, ...sifters, ...packers])(
  'walks a clear round to $id and back',
  ({ id, position }) => {
    const { pose, step } = round();
    const home = [...pose.position];
    let longest = 0,
      blocked = false;
    for (let i = 0; i < 1300; i++) {
      const [x, , z] = pose.position;
      step(i < 650 ? id : undefined);
      longest = Math.max(longest, Math.hypot(pose.position[0] - x, pose.position[2] - z));
      // The stand itself is at arm's length from the mill, nearer than anybody walks past it.
      const [atX, , atZ] = pose.position;
      const working = Math.hypot(atX - home[0], atZ - home[2]) < 0.2;
      blocked ||= !working && walkingCollides(atX, atZ);
      if (i === 649) {
        expect(pose.activity).toBe('working');
        expect(
          Math.hypot(pose.position[0] - position[0], pose.position[2] - position[2])
        ).toBeLessThan(6.5);
      }
    }
    expect(blocked).toBe(false);
    expect(longest).toBeLessThanOrEqual(0.215);
    expect(pose.position).toEqual(home);
    expect(pose.inspectionTrip).toBeUndefined();
  }
);

it('holds in the aisle and returns before the break even with an open order', () => {
  const { pose, step, time } = round();
  const home = [...pose.position];
  const id = packers[2].id;
  for (let i = 0; i < 40; i++) step(id);
  const aisle = [...pose.position];
  expect(aisle).not.toEqual(home);
  step(id, 0);
  expect(pose.position).toEqual(aisle);
  // To the last seconds of the stay at the post: the walk to the break comes next.
  while (time() < engineer.stops[0].hours - 0.035) step(id);
  expect(pose.inspectionTrip).toBeUndefined();
  expect(pose.position).toEqual(home);
});
