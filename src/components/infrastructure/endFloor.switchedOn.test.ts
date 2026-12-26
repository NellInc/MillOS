// What stands on the hall's floor (`endFloor`), as the hall mounts it with the switch on.
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=endFloor,A13,B1,B2,B10'));

import * as THREE from 'three';
import { LANE } from '../../constants/palletLineLayout';
import { CONVEYOR_LAYOUT, SITE_LAYOUT } from '../../constants/siteLayout';
import { SAMPLED_SACK } from '../../constants/workPosts';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { EXIT_SIGNS, SIGN_BOX_DEPTH } from '../accessibility/exitSignLayout';
import { IDLER_ROLLER_COUNT, idlerRollerX } from '../ConveyorSystem';
import { createRollerLineFrame, createZincRoller, ROLLER_LINE } from '../conveyors/rollerLineCraft';
import { floorContacts } from '../machines/floorContacts';
import { cornerBrace, flutedShaft } from './dockEndCraft';
import { PROCESS_PAD_TOP } from './hallDressingLayout';
import { addClosingBench, BENCH_TOP } from './packingBench';
import { addFirePoint } from './packingFloorProps';
import { buildServiceDoorway, SERVICE_DOOR } from './serviceDoorway';

const corners = (g: THREE.BufferGeometry) => {
  const at = g.getAttribute('position');
  return Array.from({ length: at.count }, (_, i) => [at.getX(i), at.getY(i), at.getZ(i)] as const);
};
const sound = (g: THREE.BufferGeometry) => {
  for (const name of ['position', 'normal', 'uv'])
    expect(Array.from(g.getAttribute(name).array).every(Number.isFinite)).toBe(true);
};

describe.each([true, false])('the service doorway (glazed %s)', (glazed) => {
  const all = buildServiceDoorway(glazed).finish();
  it('leaves the whole opening clear', () => {
    sound(all);
    const { halfWidth, height } = SITE_LAYOUT.portals.eastService;
    const inTheWay = corners(all).filter(([u, y]) => Math.abs(u) <= halfWidth && y <= height);
    expect(inTheWay).toEqual([]);
  });
  it('keeps its folded doors against the wall', () => {
    for (const [, y, v] of corners(all)) {
      expect(y).toBeGreaterThanOrEqual(-1e-6);
      expect(v).toBeGreaterThan(-0.56);
    }
  });
});

it('hangs the exit signs on the brackets of the girder', () => {
  for (const sign of EXIT_SIGNS.filter(({ zone }) => zone === 'west' || zone === 'east')) {
    const portal = SITE_LAYOUT.portals[sign.zone === 'west' ? 'westService' : 'eastService'];
    const back = Math.abs(portal.centre[0]) - Math.abs(sign.at[0]) - SIGN_BOX_DEPTH;
    expect(back).toBeCloseTo(-SERVICE_DOOR.stiffener, 2);
    expect(sign.at[1] - sign.width / 4).toBeGreaterThan(SERVICE_DOOR.head);
  }
});

describe('the long roller line', () => {
  const line = CONVEYOR_LAYOUT.roller;
  it('carries the sacks at the height it always did', () => {
    const roller = createZincRoller();
    sound(roller);
    const radius = Math.max(...corners(roller).map(([x, , z]) => Math.hypot(x, z)));
    expect(0.5 + ROLLER_LINE.y + radius).toBeCloseTo(LANE.top, 6);
    expect(idlerRollerX(0)).toBeCloseTo(-14.8, 9);
    expect(idlerRollerX(IDLER_ROLLER_COUNT - 1)).toBeCloseTo(14.4, 9);
    expect(ROLLER_LINE.pitch).toBeGreaterThan(2 * ROLLER_LINE.radius);
  });
  it('stands on the floor on legs two metres apart, each with its dark', () => {
    const frame = createRollerLineFrame();
    sound(frame);
    expect(frame.boundingBox!.min.y + 0.5).toBeCloseTo(0, 6);
    expect(frame.boundingBox!.max.z).toBeLessThan(line.width / 2);
    expect(-frame.boundingBox!.min.x).toBeLessThanOrEqual(line.length / 2);
    const feet = floorContacts();
    for (const x of ROLLER_LINE.legs)
      for (const side of [-1, 1])
        expect(
          feet.some(
            (f) =>
              Math.abs(f[0] - line.position[0] - x) < 0.01 &&
              Math.abs(f[2] - line.position[2] - side * ROLLER_LINE.legZ) < 0.01
          )
        ).toBe(true);
    const [a, b] = ROLLER_LINE.legs;
    expect(b - a).toBeLessThanOrEqual(2.1 + 1e-9);
  });
});

it('keeps the sampled sack lying on the closing bench', () => {
  expect(SAMPLED_SACK.y).toBeCloseTo(PROCESS_PAD_TOP + BENCH_TOP, 6);
  const plot = new PlotGeometry();
  addClosingBench(plot, [0, 0, 0]);
  addFirePoint(plot, [3, 0, 0]);
  sound(plot.finish());
});

describe('the dock ends', () => {
  it('runs each brace into both corners of its field', () => {
    for (const up of [1, -1] as const)
      for (const side of [1, -1] as const) {
        const brace = cornerBrace(0.5, [0.34, 2.36], up, side);
        sound(brace);
        const at = corners(brace);
        for (const [x, y] of [
          [-up * 0.5, 0.34],
          [up * 0.5, 2.36],
        ])
          expect(at.some((p) => Math.hypot(p[0] - x, p[1] - y) < 1e-6)).toBe(true);
        // Its face looks out of the leaf, and is wound that way.
        const p = brace.getAttribute('position');
        const [a, b, c] = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(p, i));
        expect(b.sub(a).cross(c.sub(a)).z * side).toBeGreaterThan(0);
      }
  });
  it('cuts the flutes inwards and faces them out', () => {
    const shaft = flutedShaft([2.15, 6.4], [0.184, 0.163]);
    sound(shaft);
    const p = shaft.getAttribute('position');
    const n = shaft.getAttribute('normal');
    const [a, b, c, normal] = Array.from({ length: 4 }, () => new THREE.Vector3());
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1).sub(a);
      c.fromBufferAttribute(p, i + 2).sub(a);
      normal.fromBufferAttribute(n, i);
      expect(Math.hypot(a.x, a.z)).toBeLessThan(0.1841);
      expect(b.cross(c).dot(normal)).toBeGreaterThan(0);
    }
  });
});
