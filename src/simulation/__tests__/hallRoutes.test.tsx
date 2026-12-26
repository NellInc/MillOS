/**
 * Everybody's whole day on foot, and the engineer's way to every fault, walked
 * against the drawn hall (A21).
 *
 * The hall is mounted once. The last two tests put back what A21 moved, so a
 * walker that finds nothing is known to be able to find something.
 * The yard and the valley are walked by `yardRoutes.test.ts` and, against the
 * whole mounted exterior, by the job `jobs/motion/routes.tsx` (too slow here).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.hoisted(() => {
  window.history.replaceState({}, '', '/?terms=A21');
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

// Painted words wait for a font worker that is not here, and lie flat on signs.
vi.mock('../../components/shared/SceneText', async (original) => ({
  ...(await original<object>()),
  SceneText: () => null,
}));

// The two at the consoles sit behind the control room's walls, which stand here.
vi.mock('../../components/models/WorkerModel', async (original) => ({
  ...(await original<object>()),
  WorkerModel: () => null,
  default: () => null,
}));

import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artTerm } from '../../runtime/artSwitches';
import { hallParts, picturesArriveAtOnce } from '../../test/hallParts';
import {
  daySteps,
  describeHit,
  findRouteHits,
  inspectionSteps,
  mountSolids,
  RouteSolids,
  solidsUnder,
  withoutMeant,
  type MeantContact,
  type RouteStep,
} from '../../test/routeWalk';
import { buildSafetyRails } from '../../components/infrastructure/OptimizedFactoryInfrastructure';
import { COMMUNITY_ROSTER, MILL_ROUTINE_HOURS, routineDuration } from '../communityLife';
import { hallFloorHeight } from '../hallFloor';

const MEANT: readonly MeantContact[] = [
  {
    solid: 'front-entrance/front-door',
    why: 'the front doors, which open for whoever comes near (FrontEntrance, stepDoors)',
  },
  {
    person: 'mill-packing-quiet',
    solid: 'quiet-room/Group/Mesh',
    why: 'the glass door, which slides aside as its user comes (AccessFittings, doorOpen)',
  },
  {
    person: 'mill-packing-quiet',
    solid: 'quiet-room/Mesh',
    at: [-27, 10.25],
    why: 'on their feet with their calves at the armchair, about to sit or just up (C2)',
  },
  {
    person: 'mill-quality-bench',
    solid: 'qc-tea-table',
    why: 'a wheelchair drawn up with the knees under the table top',
  },
  {
    person: 'mill-quality-bench',
    solid: 'flour-lab-joinery',
    at: [-20, 1.92],
    why: 'the same at the laboratory bench (B18)',
  },
  {
    person: 'mill-quality-bench',
    solid: 'facility-fittings-oak',
    at: [-15.3, -31],
    why: 'the same at the staff room table (B18)',
  },
  {
    person: 'mill-engineer',
    solid: 'facility-',
    at: [-14.6, -31.68],
    why: 'stepping in between the chair and the table to sit, or just up (C4)',
  },
  {
    person: 'mill-operator-east',
    solid: 'facility-',
    at: [-13.82, -30.9],
    why: 'stepping in between the chair and the table to sit, or just up (C4)',
  },
  {
    person: 'mill-operator-west',
    solid: 'facility-',
    at: [-14.6, -30.32],
    why: 'stepping in between the chair and the table to sit, or just up (C4)',
  },
];
/** Each must be in the mounted hall, or the walk below proves nothing about it.
 * Where another entry replaces a thing, its successor counts. */
const MUST_STAND: readonly (string | readonly string[])[] = [
  'packer-pad-craft',
  'roller-aisle-floor-craft',
  'hall-sacks',
  'hall-pallets',
  'staff-facilities',
  ['qc-sit-stand-bench', 'flour-laboratory'],
  'quiet-room',
  'workpost-alert-lamp',
  'exit-sign-posts',
  'assembly-signs',
  ['mill-anatomy-0', 'mill-bank-frames'],
  'silo-ring-footings',
  'packer-control-cabinets',
  'conveyor-support-legs',
  ['pallet-line-steel'],
];

const engineer = COMMUNITY_ROSTER.find(({ id }) => id === 'mill-engineer')!;
const { rollerMills, sifters, packers } = SITE_LAYOUT.machines;
const faults = [...rollerMills, ...sifters, ...packers].map(({ id }) => id);
const lines = (steps: readonly RouteStep[], solids: RouteSolids) =>
  withoutMeant(findRouteHits(steps, solids), MEANT).map(describeHit);

/** Steps along straight lines on the hall floor, for a way nobody walks any more. */
function along(person: string, points: readonly (readonly [number, number])[]): RouteStep[] {
  const steps: RouteStep[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1);
    for (let k = 0; k <= n; k += 1) {
      const x = ax + ((bx - ax) * k) / n;
      const z = az + ((bz - az) * k) / n;
      const y = hallFloorHeight(x, z);
      steps.push({ person, hour: 0, x, y, z, task: '', radius: 0.2 });
    }
  }
  return steps;
}

describe('nobody walks through the hall’s things', () => {
  let solids: RouteSolids;
  let errors: string[];
  let day: RouteStep[];
  beforeAll(async () => {
    picturesArriveAtOnce();
    ({ solids, errors } = await mountSolids(await hallParts()));
    day = COMMUNITY_ROSTER.flatMap((person) => daySteps(person));
  }, 400_000);

  it('mounts the whole hall', () => {
    expect(errors.join('\n')).toBe('');
    expect(MUST_STAND.filter((names) => ![names].flat().some((name) => solids.has(name)))).toEqual(
      []
    );
    expect(solids.triangles.data.length / 10).toBeGreaterThan(400_000);
  });

  it('walks every person’s whole day without touching anything', { timeout: 60_000 }, () => {
    const walked = new Set(day.map(({ person }) => person));
    const inHall = COMMUNITY_ROSTER.filter(({ id }) => id.startsWith('mill-'));
    expect(inHall.length).toBeGreaterThan(8);
    expect(inHall.filter(({ id }) => !walked.has(id)).map(({ id }) => id)).toEqual([]);
    expect(lines(day, solids)).toEqual([]);
    // The three who sit down to tea touch no furniture before they are at their chairs.
    const toTea = ['mill-engineer', 'mill-operator-east', 'mill-operator-west'];
    const onTheWay = day.filter(
      ({ person, x, z }) => toTea.includes(person) && Math.hypot(x + 14.5, z + 31) > 0.95
    );
    expect(onTheWay.length).toBeGreaterThan(100);
    expect(
      findRouteHits(onTheWay, solids)
        .filter(({ solid }) => solid.includes('facility-'))
        .map(describeHit)
    ).toEqual([]);
  });

  it(
    'gets the engineer to every fault and back without touching anything',
    { timeout: 60_000 },
    () => {
      for (const id of faults) {
        if (id === 'rm-102') continue; // Their own mill: they stand at it already.
        const steps = inspectionSteps(engineer, id);
        const [x, , z] = SITE_LAYOUT.machines[
          id.startsWith('rm') ? 'rollerMills' : id.startsWith('sifter') ? 'sifters' : 'packers'
        ].find((anchor) => anchor.id === id)!.position;
        const near = Math.min(...steps.map((step) => Math.hypot(step.x - x, step.z - z)));
        expect(near, id).toBeLessThan(6.5);
        expect(lines(steps, solids), id).toEqual([]);
      }
    }
  );

  it('and so when they walk in steps, round their corners (C2)', { timeout: 120_000 }, () => {
    const walking = artTerm('C2');
    walking.value = 1;
    try {
      const steps = COMMUNITY_ROSTER.flatMap((person) => daySteps(person));
      for (const id of faults) if (id !== 'rm-102') steps.push(...inspectionSteps(engineer, id));
      const found = lines(steps, solids).join('\n');
      expect(found, found).toBe('');
    } finally {
      walking.value = 0;
    }
  });

  it('would have caught the old barrier, desk and fault way', () => {
    // As the switch leaves the barriers now, nobody is near one.
    expect(buildSafetyRails(true)).not.toEqual(buildSafetyRails(false));
    const boxes = buildSafetyRails(false);
    const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), undefined, boxes.length);
    const matrix = new THREE.Matrix4();
    boxes.forEach(({ position: [x, y, z], scale }, i) =>
      rails.setMatrixAt(i, matrix.makeScale(...scale).setPosition(x, y, z))
    );
    const old = new RouteSolids(solidsUnder(rails, 'old-barrier'));
    const through = new Set(findRouteHits(day, old).map(({ person }) => person));
    expect([...through].sort()).toEqual(
      expect.arrayContaining(['mill-engineer', 'mill-operator-east', 'mill-operator-west'])
    );
    // The old line to the quiet room, and the old way to the packers.
    const desk = lines(
      along('desk', [
        [1, -4.4],
        [-9.4, -4.4],
      ]),
      solids
    );
    expect(desk.join()).toContain('packer-pad-craft');
    expect(
      lines(
        along('sacks', [
          [-16, 32.9],
          [-16, -7.5],
        ]),
        solids
      ).length
    ).toBeGreaterThan(0);
  });
});

it('leaves every hour of the mill’s day where it was', () => {
  for (const person of COMMUNITY_ROSTER)
    if (person.id.startsWith('mill-') && !person.day)
      expect(routineDuration(person), person.id).toBeCloseTo(MILL_ROUTINE_HOURS, 6);
});
