import { expect, it } from 'vitest';
import { MEADOW_ROW_SOLIDS } from '../../constants/meadowWay';
import {
  COMMUNITY_ROSTER,
  communityWorkResponse,
  sampleCommunityPerson,
  teaNeighbour,
} from '../communityLife';
import { atDoorway, doorwayOf } from '../doorways';

it('visits each Meadow display on foot and only comes and goes at doors', () => {
  const shoppers = COMMUNITY_ROSTER.filter((p) => p.district === 'meadow');
  const visited = new Set<string>();
  for (const shopper of shoppers) {
    // They come and go at the back of the room behind the door (C15).
    const step = shopper.day!.door;
    const door = doorwayOf(step)!;
    const [doorX, , doorZ] = atDoorway(door, door.end[0], 0, door.end[1]);
    let previous = sampleCommunityPerson(shopper, 0);
    let clearance = Infinity;
    for (let i = 1; i <= 24000; i++) {
      const pose = sampleCommunityPerson(shopper, i / 1000);
      const [x, , z] = pose.position;
      if (previous.visible !== pose.visible)
        expect(Math.hypot(x - doorX, z - doorZ)).toBeLessThan(0.16);
      previous = pose;
      if (!pose.visible) continue;
      if (x < step[0] - 1e-6) {
        // Through their own door, and no further along the row than the room next to it.
        expect(Math.abs(z - step[2])).toBeLessThan(1.6);
        continue;
      }
      for (const s of MEADOW_ROW_SOLIDS) {
        const gap = Math.hypot(
          Math.max(s.minX - x, x - s.maxX, 0),
          Math.max(s.minZ - z, z - s.maxZ, 0)
        );
        clearance = Math.min(clearance, gap, -2 - x);
        if (gap < 0.52 && pose.activity === 'idle' && s.id.startsWith('meadow-counter-'))
          visited.add(s.id);
      }
    }
    expect(clearance).toBeGreaterThan(0.35);
    expect(sampleCommunityPerson(shopper, 12).visible).toBe(true);
  }
  expect(visited.size).toBe(4);
});

it('lets neighbours acknowledge a shared tea break and preserves it through a parts delay', () => {
  const at = (id: string, hour: number) => {
    const person = COMMUNITY_ROSTER.find((p) => p.id === id)!;
    return { person, pose: sampleCommunityPerson(person, hour) };
  };
  // On the long bench. The four at the round table look at one another by their own script (C4).
  const quality = at('mill-quality', 3);
  const supervisor = at('mill-supervisor', 3);
  const actors = [quality, supervisor];
  expect(teaNeighbour(quality.person, quality.pose, actors)).toBe(supervisor);
  expect(teaNeighbour(supervisor.person, supervisor.pose, actors)).toBe(quality);
  supervisor.pose = sampleCommunityPerson(supervisor.person, 0);
  expect(teaNeighbour(quality.person, quality.pose, actors)).toBeUndefined();
  const operations = {
    machines: [],
    batches: [],
    workOrders: [{ machineId: 'rm-104', phase: 'awaiting_parts' as const }],
    bakeryStocked: true,
  };
  const engineer = at('mill-engineer', 1);
  expect(communityWorkResponse(engineer.person, engineer.pose, operations).activity).toBe('break');
  engineer.pose = sampleCommunityPerson(engineer.person, 3);
  expect(communityWorkResponse(engineer.person, engineer.pose, operations)).toEqual({
    activity: 'idle',
    task: 'Waiting for maintenance parts',
  });
});
