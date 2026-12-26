/**
 * The things in the yard that A21 moved: the assembly sign, the shelter's post
 * and the turning circle's first post and tub. The whole exterior is walked by
 * `_audit/art-build-2026-12-24/jobs/motion/routes.tsx` (part=exterior); mounting
 * it takes minutes, so what is checked here is each moved thing and its way.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState({}, '', '/?terms=A21'));

import { BUS_SHELTER_SITE } from '../../constants/publicRealmLayout';
import { ASSEMBLY_SIGN_ASIDE } from '../../components/accessibility/StepFreeExits';
import { createGatehouseVergeCraftGeometry } from '../../components/FactoryExterior';
import { artOn } from '../../runtime/artSwitches';
import { daySteps } from '../../test/routeWalk';
import {
  COMMUNITY_ROSTER,
  STANDARD_HOURS_PER_REAL_SECOND,
  communityPassengerWalkHours,
  createCommunityPose,
  sampleCommunityBus,
  sampleCommunityPerson,
} from '../communityLife';

afterAll(() => window.history.replaceState({}, '', '/'));

/** How deep the coach's body reaches over any corner of these shapes in a whole turn, m. */
function coachOver(clear: boolean): number {
  const { body, lens } = createGatehouseVergeCraftGeometry(clear);
  const at = body.getAttribute('position');
  let deepest = -Infinity;
  for (let hour = 6; hour < 10; hour += STANDARD_HOURS_PER_REAL_SECOND / 10) {
    const bus = sampleCommunityBus(hour);
    if (!bus.visible || Math.hypot(bus.x - 17.5, bus.z - 125) > 24) continue;
    const c = Math.cos(bus.rotation);
    const s = Math.sin(bus.rotation);
    for (let i = 0; i < at.count; i += 1) {
      const y = at.getY(i);
      if (y < 0.12 || y > 3) continue;
      const dx = at.getX(i) - bus.x;
      const dz = at.getZ(i) - bus.z;
      // 2.6 m wide with its mirrors in, 8.2 m long.
      const over = Math.min(1.3 - Math.abs(dx * c - dz * s), 4.1 - Math.abs(dx * s + dz * c));
      deepest = Math.max(deepest, over);
    }
  }
  body.dispose();
  lens.dispose();
  return deepest;
}

describe('the coach’s way round the turning circle', () => {
  it('passes the posts and flower tubs with room to spare', () => {
    expect(coachOver(true)).toBeLessThan(-0.25);
  });
  it('drove over the first post and tub before', () => {
    expect(coachOver(false)).toBeGreaterThan(0);
  });
});

/** The shelter's two front uprights, measured off the mounted model: site axes, m. */
const POSTS = [-1.84, 1.84].map((along) => [
  BUS_SHELTER_SITE.position[0] - 1.0,
  BUS_SHELTER_SITE.position[2] + along,
]);

describe('the people at the shelter', () => {
  const riders = COMMUNITY_ROSTER.filter(({ district }) => district === 'bus');
  it.each(riders)('$id goes round its posts', (person) => {
    const steps = daySteps(person);
    expect(steps.length).toBeGreaterThan(30);
    const nearest = Math.min(
      ...steps.flatMap(({ x, z }) => POSTS.map(([px, pz]) => Math.hypot(x - px, z - pz)))
    );
    expect(nearest).toBeGreaterThan(0.3);
  });

  it('walks the bend at the shared walking speed, without a jump', () => {
    const pose = createCommunityPose();
    const second = STANDARD_HOURS_PER_REAL_SECOND;
    for (const { id } of riders)
      for (const start of [6, 10, 14, 18]) {
        let last: [number, number] | undefined;
        let quickest = 0;
        const person = COMMUNITY_ROSTER.find((one) => one.id === id)!;
        for (let hour = start + 1.1; hour < start + 1.7; hour += second / 50) {
          sampleCommunityPerson(person, hour, pose);
          if (!pose.visible) {
            last = undefined;
            continue;
          }
          const [x, , z] = pose.position;
          if (last) quickest = Math.max(quickest, Math.hypot(x - last[0], z - last[1]) * 50);
          last = [x, z];
        }
        // In steps (C2) they make up the moment a start and a stop take.
        expect(quickest, `${id} from ${start}`).toBeLessThan(artOn('C2') ? 1.345 : 1.26);
        expect(communityPassengerWalkHours(id, 'alight') / second).toBeLessThan(4);
      }
  });
});

it('stands the assembly sign a metre and more beside the commuters’ way', () => {
  // finYard: 65 cm further from their way.
  expect(ASSEMBLY_SIGN_ASIDE).toBe(1.95);
  const commuters = COMMUNITY_ROSTER.filter(({ id }) => id.startsWith('mill-east-r'));
  expect(commuters.length).toBe(2);
  for (const person of commuters) {
    // The sign's own line, z 66.3: where they cross it.
    const crossing = daySteps(person).filter(({ z }) => Math.abs(z - 66.3) < 0.2);
    expect(crossing.length).toBeGreaterThan(0);
    for (const { x } of crossing)
      expect(Math.abs(x - (37 + ASSEMBLY_SIGN_ASIDE))).toBeGreaterThan(0.8);
  }
});
