import { describe, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import {
  COMMUNITY_ROSTER,
  createCommunityPose,
  followInspection,
  MILL_ROUTINE_HOURS,
  sampleCommunityPerson,
  WALK_HOURS_PER_METRE,
  type CommunityOperationsSnapshot,
} from '../../simulation/communityLife';
import { hallFloorHeight } from '../../simulation/hallFloor';
import { walkingCollides } from '../../utils/firstPersonSpawn';
import { hallDressingSolids } from '../infrastructure/hallDressingLayout';
import { aimVisitor, troubledMachine, troubleVisitor } from './troubleVisit';

const { rollerMills, sifters, packers } = SITE_LAYOUT.machines;
const machines = [...rollerMills, ...sifters, ...packers];
const mill = COMMUNITY_ROSTER.filter((person) => person.district === 'mill');
const engineer = mill.find((person) => person.id === 'mill-engineer')!;
const solids = hallDressingSolids().filter(
  // An air hose lies flat on the floor; anybody steps over it.
  (solid) => solid.onFloor && solid.baseY < 1.8 && !solid.id.startsWith('hose-rm')
);

type Status = CommunityOperationsSnapshot['machines'][number]['status'];
const plant = (...bad: [string, Status][]): CommunityOperationsSnapshot => ({
  machines: machines.map(({ id }) => ({
    id,
    status: bad.find(([name]) => name === id)?.[1] ?? 'running',
  })),
  workOrders: [],
  batches: [],
  bakeryStocked: false,
});

describe('who comes to a machine in trouble', () => {
  it('is the engineer, and the operator whose own mill it is; nobody else is sent', () => {
    const goers = COMMUNITY_ROSTER.filter((person) => troubleVisitor(person));
    expect(goers).toContain(engineer);
    for (const person of goers)
      if (person !== engineer)
        expect([person.role, person.machineId?.slice(0, 3)]).toEqual(['Operator', 'rm-']);
    expect(troubledMachine(plant())).toBeUndefined();
    expect(troubledMachine(plant(['rm-104', 'warning'], ['packer-1', 'critical']))).toBe(
      'packer-1'
    );
    expect(troubledMachine(plant(['rm-104', 'warning'], ['rm-101', 'warning']), 'rm-101')).toBe(
      'rm-101'
    );
  });

  it.each(machines)(
    'walks a clear way right up to $id, looks at it, and goes back',
    (unit) => {
      const { id } = unit;
      const visitor = troubleVisitor(engineer)!;
      const pose = createCommunityPose();
      const operations = plant([id, 'critical']);
      const step = 0.1 * WALK_HOURS_PER_METRE;
      // From the moment they are back at their post, a whole stretch of work before their break.
      let hour = MILL_ROUTINE_HOURS - (engineer.phase % MILL_ROUTINE_HOURS);
      sampleCommunityPerson(engineer, hour, pose);
      const home = [...pose.position];
      const route = visitor.route(id)!;
      // Setting off, corners and stopping take a stride longer than the distance alone (C2).
      const legs = Math.ceil((route.length * 1.1) / 0.1) + 60;
      let longest = 0;
      let blocked = '';
      for (let i = 0; i < legs * 2 + 10; i++) {
        const was = [...pose.position];
        hour += step;
        if (i === legs) operations.machines = plant().machines;
        sampleCommunityPerson(engineer, hour, pose);
        aimVisitor(visitor, engineer, operations, undefined);
        followInspection(engineer, pose, operations, hour, step, false, visitor);
        const [x, , z] = pose.position;
        longest = Math.max(longest, Math.hypot(x - was[0], z - was[2]));
        // The way home is the way out again, so half the walk is enough to look at.
        if (i < legs) {
          // Their own post is at arm's length from a mill, nearer than anybody walks past one.
          if (Math.hypot(x - home[0], z - home[2]) >= 0.4 && walkingCollides(x, z))
            blocked = `${x.toFixed(2)}, ${z.toFixed(2)}`;
          for (const solid of solids) {
            const dx = Math.max(solid.minX - x, x - solid.maxX, 0);
            const dz = Math.max(solid.minZ - z, z - solid.maxZ, 0);
            if (Math.hypot(dx, dz) < 0.26) blocked = `${solid.id} ${x.toFixed(2)}, ${z.toFixed(2)}`;
          }
        }
        if (i === legs - 1) {
          expect(pose.activity).toBe('working');
          expect(Math.hypot(x - unit.position[0], z - unit.position[2])).toBeLessThan(3.2);
          // Turned to it, within a third of a turn.
          const to = Math.atan2(unit.position[0] - x, unit.position[2] - z);
          expect(Math.cos(to - pose.rotation)).toBeGreaterThan(0.5);
        }
      }
      expect(blocked).toBe('');
      expect(longest).toBeLessThan(0.1075);
      expect(pose.inspectionTrip).toBeUndefined();
      expect(pose.position).toEqual(home);
    },
    60_000
  );

  it('steps up the pad and down again without a jump', () => {
    expect(hallFloorHeight(0, 0)).toBe(0);
    expect(hallFloorHeight(rollerMills[1].position[0] + 1, 31.9)).toBe(0.16);
    let last = hallFloorHeight(-16, 36);
    for (let z = 36; z > 28; z -= 0.02) {
      const y = hallFloorHeight(-16, z);
      expect(Math.abs(y - last)).toBeLessThan(0.012);
      last = y;
    }
  });

  it('keeps everyone apart, and on time for their breaks, whatever fails', () => {
    const goers = mill.map((person) => ({
      person,
      visitor: troubleVisitor(person),
      pose: createCommunityPose(),
    }));
    let closest = Infinity;
    let where = '';
    const step = 2 * WALK_HOURS_PER_METRE * 0.3;
    for (const unit of machines) {
      const operations = plant([unit.id, 'critical']);
      for (const actor of goers) actor.pose.inspectionTrip = undefined;
      for (let hour = 0; hour < 8; hour += step) {
        const attended = goers.find(({ person }) => person === engineer)!.pose.inspectionTrip?.id;
        for (const { person, visitor, pose } of goers) {
          sampleCommunityPerson(person, hour, pose);
          if (!visitor) continue;
          const resting = pose.activity === 'break';
          const before = [...pose.position];
          aimVisitor(visitor, person, operations, attended);
          followInspection(person, pose, operations, hour, step, false, visitor);
          if (resting) expect(pose.position).toEqual(before);
        }
        for (const { person, visitor, pose } of goers) {
          if (!visitor || !pose.inspectionTrip) continue;
          for (const other of goers) {
            if (other.person === person) continue;
            const away = Math.hypot(
              other.pose.position[0] - pose.position[0],
              other.pose.position[2] - pose.position[2]
            );
            if (Math.abs(other.pose.position[1] - pose.position[1]) < 2 && away < closest) {
              closest = away;
              where = `${unit.id} ${person.id} ${other.person.id} at ${pose.position.map((v) => v.toFixed(2))} h ${hour.toFixed(3)}`;
            }
          }
        }
      }
    }
    expect(closest, where).toBeGreaterThanOrEqual(0.6);
  }, 120_000);
});
