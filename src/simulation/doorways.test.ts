import { describe, expect, it, vi } from 'vitest';

/** The village as it is with the doors shut for good (C15 off), and as it is with them hung. */
const world = async (terms: string) => {
  window.history.replaceState(null, '', `/?terms=${terms}`);
  vi.resetModules();
  const life = await import('./communityLife');
  return { ...life, ...(await import('./doorways')) };
};
const plain = await world('C10,-C15');
const hung = await world('C10,C15');
hung.layOutDoors();
const { DOORWAYS, DOORWAY_IDS, HOURS_PER_SECOND: SECOND, doorOpen, doorwayOf, passagesAt } = hung;
type Door = (typeof DOORWAYS)[keyof typeof DOORWAYS];

/** A place in a doorway's own frame: across, and out into the street. */
const seenFrom = ({ foot, yaw }: Door, [x, , z]: readonly number[]) => {
  const [dx, dz, c, s] = [x - foot[0], z - foot[2], Math.cos(yaw), Math.sin(yaw)];
  return [dx * c - dz * s, dx * s + dz * c];
};
const people = hung.COMMUNITY_ROSTER.filter(({ day }) => day && doorwayOf(day.door));
const doorOf = (person: (typeof people)[number]) => doorwayOf(person.day!.door)!;
const pose = hung.createCommunityPose();
const at = (person: (typeof people)[number], hour: number) =>
  hung.sampleCommunityPerson(person, hour, pose);

describe('doors that open', () => {
  it('gives every door the entry names somebody to come and go through it', () => {
    expect(plain.DOORS_OPEN).toBe(false);
    expect(hung.DOORS_OPEN).toBe(true);
    const used = DOORWAY_IDS.filter((id) => passagesAt(id).length);
    expect(used).toEqual(
      expect.arrayContaining(
        'baker provisions pub hall shed rose-gable bluebell-house fruiterer'.split(' ')
      )
    );
    for (const id of used)
      expect(new Set(passagesAt(id).map(({ out }) => out)), id).toEqual(new Set([true, false]));
  });

  it('keeps every hour of the day as it was, but for the steps at the door', () => {
    const before = plain.createCommunityPose();
    for (const person of hung.COMMUNITY_ROSTER.filter(({ day }) => day)) {
      const same = plain.COMMUNITY_ROSTER.find(({ id }) => id === person.id)!;
      const door = doorwayOf(person.day!.door);
      for (let hour = 5; hour < 24; hour += 0.013) {
        plain.sampleCommunityPerson(same, hour, before);
        at(person, hour);
        // From the door they walk on without the standing start they had; within a few steps the two agree.
        const near = door && Math.abs(seenFrom(door, before.position)[1]) < 4;
        const just =
          door &&
          passagesAt(door.id).some(
            ({ who, sill }) => who === person.id && Math.abs(hour - sill) < 12 * SECOND
          );
        if (near || just) continue;
        const where = `${person.id} at ${hour.toFixed(3)}`;
        expect(pose.visible, where).toBe(before.visible);
        if (!before.visible) continue;
        expect(pose.task, where).toBe(before.task);
        expect(
          Math.hypot(pose.position[0] - before.position[0], pose.position[2] - before.position[2]),
          where
        ).toBeLessThan(0.05);
      }
    }
  });

  it('lets nobody appear or vanish in sight', () => {
    for (const person of people) {
      const door = doorOf(person);
      let was = at(person, 0).visible;
      let changes = 0;
      for (let hour = 0; hour < 24; hour += SECOND / 5) {
        const { visible, position } = at(person, hour);
        if (visible === was) continue;
        was = visible;
        changes += 1;
        const [across, out] = seenFrom(door, position);
        const where = `${person.id} at ${hour.toFixed(4)}`;
        // Behind a leaf that is shut, or round the corner of the way next door.
        expect(out, where).toBeLessThan(-1.2);
        if (door.hung === 'none') expect(across, where).toBeGreaterThan(1.3);
        else expect(doorOpen(door.id, hour), where).toBeLessThan(0.02);
      }
      expect(changes, person.id).toBeGreaterThanOrEqual(2);
      expect(changes % 2, person.id).toBe(0);
    }
  });

  it('has the leaf out of the way of whoever goes through, and never sweeps it into them', () => {
    for (const person of people) {
      const door = doorOf(person);
      if (door.hung === 'none') continue;
      const pair = door.hung === 'pair';
      const body = person.mobility === 'wheelchair' ? 0.36 : 0.2;
      for (const { sill } of passagesAt(door.id).filter(({ who }) => who === person.id))
        for (let t = -5; t < 5; t += 0.05) {
          const hour = sill + t * SECOND;
          const { visible, position } = at(person, hour);
          if (!visible) continue;
          const [x, z] = seenFrom(door, position);
          const open = doorOpen(door.id, hour);
          const where = `${person.id} ${t.toFixed(2)} s from the sill of ${door.id}`;
          if (Math.abs(z) < 0.1) expect(open, where).toBeGreaterThan(0.7);
          const angle = (pair ? 1.5 : 1.62) * open;
          const long = pair ? door.width / 2 : door.width;
          for (const side of pair ? [-1, 1] : [door.hung === 'left' ? -1 : 1]) {
            const [hx, tx, tz] = [
              (side * door.width) / 2,
              -side * Math.cos(angle),
              -Math.sin(angle),
            ];
            const along = Math.max(0, Math.min(long, (x - hx) * tx + z * tz));
            const gap = Math.hypot(x - hx - along * tx, z - along * tz);
            expect(gap, where).toBeGreaterThan(body);
          }
        }
    }
  });

  it('keeps every door shut when nobody is near it', () => {
    for (const id of DOORWAY_IDS)
      for (let hour = 0; hour < 24; hour += 0.01) {
        const near = passagesAt(id).some(({ sill }) => Math.abs(hour - sill) < 6 * SECOND);
        if (!near) expect(doorOpen(id, hour), `${id} at ${hour.toFixed(2)}`).toBe(0);
      }
  });
});
