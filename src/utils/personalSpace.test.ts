import { Group, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { AID_ROOM, PersonalSpace, ROOM, SEATED_ROOM, SQUEEZE } from './personalSpace';

const DT = 1 / 60;

function world(people: { x: number; z: number; y?: number; data?: object }[]) {
  const scene = new Scene();
  const group = new Group();
  group.name = 'world-personnel';
  scene.add(group);
  const nodes = people.map(({ x, z, y = 0, data = {} }) => {
    const node = new Group();
    node.position.set(x, y, z);
    node.userData = { ...data };
    group.add(node);
    return node;
  });
  return { scene, nodes };
}

/** A player who may walk anywhere `blocked` does not say no. */
function player(x: number, z: number, blocked: (x: number, z: number) => boolean = () => false) {
  const at = { x, z };
  const space = new PersonalSpace();
  const move = (dx: number, dz: number) => {
    if (!blocked(at.x + dx, at.z)) at.x += dx;
    if (!blocked(at.x, at.z + dz)) at.z += dz;
  };
  return {
    at,
    space,
    frame(scene: Scene, vx = 0, vz = 0, { chair = false, still = false } = {}) {
      space.gather(scene, at.x, at.z, 0, chair, DT);
      const before = { ...at };
      space.makeWay(at, DT, still, move);
      const step = { x: vx * DT, z: vz * DT };
      space.bend(at.x, at.z, step, DT);
      move(step.x, step.z);
      return Math.hypot(at.x - before.x, at.z - before.z);
    },
  };
}
const apart = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

describe('a player walking up to somebody', () => {
  it('stops at arm’s length, and closer to somebody sitting', () => {
    for (const [data, room] of [
      [{}, ROOM],
      [{ seated: true }, SEATED_ROOM],
      [{ mobility: 'wheelchair' }, ROOM + AID_ROOM],
    ] as const) {
      const { scene, nodes } = world([{ x: 0, z: 0, data }]);
      const me = player(0, 3);
      for (let i = 0; i < 85; i += 1) me.frame(scene, 0, -1.9);
      expect(apart(me.at, nodes[0].position)).toBeCloseTo(room, 1);
      expect(apart(me.at, nodes[0].position)).toBeGreaterThan(room - 0.01);
    }
  });

  it('slides round them when not dead on', () => {
    const { scene, nodes } = world([{ x: 0, z: 0 }]);
    const me = player(0.25, 2);
    let nearest = Infinity;
    for (let i = 0; i < 240; i += 1) {
      me.frame(scene, 0, -1.9);
      nearest = Math.min(nearest, apart(me.at, nodes[0].position));
    }
    expect(nearest).toBeGreaterThan(ROOM - 0.01);
    expect(me.at.z).toBeLessThan(-1.5);
  });

  it('is led round somebody they keep walking straight at, at their own arm’s length', () => {
    const { scene, nodes } = world([{ x: 0, z: 0 }]);
    const me = player(0, 1.2);
    let nearest = Infinity;
    for (let i = 0; i < 240; i += 1) {
      me.frame(scene, 0, -1.9);
      nearest = Math.min(nearest, apart(me.at, nodes[0].position));
    }
    expect(me.at.z).toBeLessThan(-1.5);
    expect(nearest).toBeGreaterThan(ROOM - 0.01);
  });

  it('never moves faster than was asked, and not at all without being asked', () => {
    const { scene } = world([
      { x: -0.5, z: 0 },
      { x: 0.5, z: 0 },
    ]);
    const me = player(0.02, 1.2);
    for (let i = 0; i < 60; i += 1) expect(me.frame(scene, 0, -1.9)).toBeLessThan(1.9 * DT + 1e-6);
    const alone = player(0, 0.8);
    for (let i = 0; i < 60; i += 1) expect(alone.frame(world([{ x: 0, z: 0 }]).scene)).toBe(0);
  });

  it('squeezes past two people in a doorway after pressing on, and only then', () => {
    const { scene, nodes } = world([
      { x: -0.42, z: 0 },
      { x: 0.42, z: 0 },
    ]);
    const wall = (x: number, z: number) => Math.abs(z) < 0.3 && Math.abs(x) > 0.45;
    const me = player(0, 1.5, wall);
    for (let i = 0; i < 60; i += 1) me.frame(scene, 0, -1.9);
    expect(me.at.z).toBeGreaterThan(0.5);
    let nearest = Infinity;
    for (let i = 0; i < 360; i += 1) {
      me.frame(scene, 0, -1.9);
      for (const node of nodes) nearest = Math.min(nearest, apart(me.at, node.position));
    }
    expect(me.at.z).toBeLessThan(-0.7);
    expect(nearest).toBeGreaterThan(ROOM * SQUEEZE - 0.02);
  });

  it('takes no notice of anybody aboard, hidden or on another floor', () => {
    const { scene, nodes } = world([
      { x: 0, z: 0, data: { aboard: true } },
      { x: 0, z: -1 },
      { x: 0, z: -2, y: 5 },
    ]);
    nodes[1].visible = false;
    const me = player(0, 1);
    for (let i = 0; i < 180; i += 1) me.frame(scene, 0, -1.9);
    expect(me.at.z).toBeCloseTo(1 - 1.9 * 3, 1);
  });

  it('does nothing in a scene with nobody in it, or no scene', () => {
    const me = player(0, 0);
    me.space.gather(undefined, 0, 0, 0, false, DT);
    expect(me.frame(new Scene(), 1, 0)).toBeCloseTo(DT, 6);
  });
});

describe('somebody walking at a player who stands still', () => {
  const pass = (across: number, still: boolean, blocked?: (x: number, z: number) => boolean) => {
    const { scene, nodes } = world([{ x: 0, z: -4 }]);
    const me = player(across, 0, blocked);
    let nearest = Infinity;
    let fastest = 0;
    let moves = 0;
    for (let i = 0; i < 60 * 7; i += 1) {
      nodes[0].position.z += 1.3 * DT;
      const moved = me.frame(scene, 0, 0, { still });
      nearest = Math.min(nearest, apart(me.at, nodes[0].position));
      fastest = Math.max(fastest, moved / DT);
      if (moved > 0) moves += 1;
    }
    return { me, nearest, fastest, moves };
  };

  it('is stepped aside for, to the side the player is on, and nobody is pushed along', () => {
    for (const across of [0, 0.2, -0.2, 0.5]) {
      const { me, nearest, fastest } = pass(across, false);
      expect(nearest, `${across}`).toBeGreaterThan(0.55);
      expect(fastest).toBeLessThan(2.3);
      expect(Math.abs(me.at.z)).toBeLessThan(0.35);
      expect(Math.abs(me.at.x)).toBeLessThan(1);
      if (across !== 0) expect(Math.sign(me.at.x)).toBe(Math.sign(across));
    }
  });

  it('is passed on the other side when a wall is in the way', () => {
    const { me, nearest } = pass(0.1, false, (x) => x > 0.3);
    expect(me.at.x).toBeLessThanOrEqual(0.3);
    expect(nearest).toBeGreaterThan(0.4);
  });

  it('is left alone when they pass wide', () => {
    expect(pass(1.2, false).moves).toBe(0);
  });

  it('gets one short step and no gliding when motion is reduced', () => {
    const { nearest, moves } = pass(0.1, true);
    expect(moves).toBeGreaterThan(0);
    expect(moves).toBeLessThanOrEqual(3);
    expect(nearest).toBeGreaterThan(0.4);
  });

  it('is not flinched from when the plant is paused', () => {
    // Walking, by their own account, but not moving.
    const { scene } = world([{ x: 0, z: -1, data: { groundSpeed: 1.3 } }]);
    const me = player(0, 0);
    for (let i = 0; i < 60; i += 1) expect(me.frame(scene)).toBe(0);
  });
});
