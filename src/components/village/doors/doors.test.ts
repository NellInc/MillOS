import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=C15'));
const life = await import('../../../simulation/communityLife');
const { atDoorway, DOORWAYS, DOORWAY_IDS, HOURS_PER_SECOND, passagesAt } =
  await import('../../../simulation/doorways');
const { walkingObstacleAt } = await import('../../../utils/walkingObstacles');
const { cutOpening } = await import('./cutOpening');
const { openDoorway } = await import('./doorCuts');
const { createDoorCue, HAND_DOORS, reachForDoor } = await import('./doorHand');
const { doorTriangles } = await import('./ValleyDoors');

const areaOf = (g: THREE.BufferGeometry) => {
  const p = g.attributes.position;
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, g.index?.getX(i) ?? i);
  let sum = 0;
  for (let i = 0; i < (g.index?.count ?? p.count); i += 3)
    sum += new THREE.Triangle(at(i), at(i + 1), at(i + 2)).getArea();
  return sum;
};

describe('the doorways', () => {
  it('cuts a real opening and leaves the rest of the wall as it was', () => {
    const wall = new THREE.PlaneGeometry(4, 3, 3, 2);
    const cut = cutOpening(wall, [
      [
        [-0.4, -1.5, -0.1],
        [0.5, 0.6, 0.1],
      ],
    ]);
    expect(areaOf(cut)).toBeCloseTo(12 - 0.9 * 2.1, 5);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 2), new THREE.Vector3(0, 0, -1));
    const mesh = new THREE.Mesh(cut, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    expect(ray.intersectObject(mesh)).toHaveLength(0);
    ray.ray.origin.x = 0.6;
    expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
    // A model without a doorway, or out of the box's reach, is the very same one.
    expect(openDoorway('church', wall)).toBe(wall);
    expect(
      cutOpening(wall, [
        [
          [9, 9, 9],
          [10, 10, 10],
        ],
      ])
    ).toBe(wall);
  });

  it('stays inside the budget', () => {
    const [village, meadow] = [doorTriangles('village'), doorTriangles('meadow')];
    expect(village.leaves + village.rooms).toBeLessThan(24_000);
    // With mouldings on the doors and something in the rooms behind them (finShops).
    expect(meadow.leaves + meadow.rooms).toBeLessThan(7_600);
  });

  it('puts a hand on every door that is opened by hand, within an arm of the shoulder', () => {
    life.layOutDoors();
    const cue = createDoorCue();
    for (const { id } of HAND_DOORS)
      for (const passage of passagesAt(id)) {
        const person = life.COMMUNITY_ROSTER.find((p) => p.id === passage.who)!;
        if (person.mobility) continue;
        let held = 0;
        for (let hour = passage.stands; hour < passage.shuts; hour += HOURS_PER_SECOND / 20) {
          const pose = life.sampleCommunityPerson(person, hour);
          const hand = reachForDoor(cue, [passage], pose, pose.rotation, hour);
          if (!hand || hand.weight < 0.8) continue;
          held += 1 / 20;
          const { left, right } = hand.state;
          const far = [left, right].map((h, i) =>
            Math.hypot(h.x - (i ? -0.18 : 0.18), h.y - 1.38, h.z)
          );
          expect(Math.max(...far), `${id} ${passage.who}`).toBeLessThan(0.95);
        }
        expect(held, `${id} ${passage.who} ${passage.out ? 'out' : 'in'}`).toBeGreaterThan(0.4);
      }
  });

  it('lets somebody on foot into the lobby of each shop, and no further', () => {
    const shops = DOORWAY_IDS.map((id) => DOORWAYS[id]).filter(({ open }) => open);
    expect(shops).toHaveLength(7);
    for (const door of shops) {
      const blocked = (x: number, z: number) => {
        const [wx, , wz] = atDoorway(door, x, 0, z);
        return !!walkingObstacleAt(wx, wz, 0.05);
      };
      for (let z = 1; z > -door.lobby! + 0.1; z -= 0.1)
        expect(blocked(0, z), `${door.id} ${z.toFixed(1)}`).toBe(false);
      expect(blocked(0, -door.lobby! - 0.3), door.id).toBe(true);
      expect(blocked(door.width / 2 + 0.3, -0.4), door.id).toBe(true);
    }
  });
});
