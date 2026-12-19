import { expect, it } from 'vitest';
import { MEADOW_ROW_SOLIDS } from '../../constants/meadowWay';
import {
  COMMUNITY_ROSTER,
  communityWorkResponse,
  sampleCommunityPerson,
  teaNeighbour,
} from '../communityLife';

it('visits each Meadow display on foot and only comes and goes at doors', () => {
  const shoppers = COMMUNITY_ROSTER.filter((p) => p.district === 'meadow');
  const visited = new Set<string>();
  for (const shopper of shoppers) {
    const [doorX, , doorZ] = shopper.day!.door;
    let previous = sampleCommunityPerson(shopper, 0);
    let clearance = Infinity;
    for (let i = 1; i <= 24000; i++) {
      const pose = sampleCommunityPerson(shopper, i / 1000);
      const [x, , z] = pose.position;
      if (previous.visible !== pose.visible)
        expect(Math.hypot(x - doorX, z - doorZ)).toBeLessThan(0.16);
      previous = pose;
      if (!pose.visible) continue;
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
  const actors = ['mill-operator-west', 'mill-engineer'].map((id) => {
    const person = COMMUNITY_ROSTER.find((p) => p.id === id)!;
    return { person, pose: sampleCommunityPerson(person, 3) };
  });
  const [west, engineer] = actors;
  expect(teaNeighbour(west.person, west.pose, actors)).toBe(engineer);
  expect(teaNeighbour(engineer.person, engineer.pose, actors)).toBe(west);
  const operations = {
    machines: [],
    batches: [],
    workOrders: [{ machineId: 'rm-104', phase: 'awaiting_parts' as const }],
    bakeryStocked: true,
  };
  expect(communityWorkResponse(engineer.person, engineer.pose, operations).activity).toBe('break');
  engineer.pose = sampleCommunityPerson(engineer.person, 0);
  expect(teaNeighbour(west.person, west.pose, actors)).toBeUndefined();
  expect(communityWorkResponse(engineer.person, engineer.pose, operations)).toEqual({
    activity: 'idle',
    task: 'Waiting for maintenance parts',
  });
});
