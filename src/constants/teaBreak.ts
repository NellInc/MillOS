/**
 * THE TEA BREAK (C4): who takes it together at the staff room's round table (B18), where
 * each one sits, and the way there. The flour tester keeps the west side, which has no
 * chair and stays clear for a wheelchair; the others have a chair each.
 *
 * Plain numbers with no three.js: the routes, the room that is drawn and the hands all
 * read this file. It is read once, when the page loads.
 */
import { artOn } from '../runtime/artSwitches';
import { FLOUR_LAB_ON, FLOUR_LAB_TO_TEA, FLOUR_TESTER, STAFF_TEA_TABLE } from './flourLab';
import type { Vec3Tuple } from './siteLayout';

/** The table they sit at came with B18. */
export const TEA_BREAK_ON = FLOUR_LAB_ON && artOn('C4');

export type TeaSeat = 'w' | 'n' | 'e' | 's';

/** The old miller tells the story, the engineer pours, the east operator laughs loudest. */
export const TEA_PARTY: Readonly<Record<TeaSeat, string>> = {
  w: FLOUR_TESTER,
  n: 'mill-operator-west',
  s: 'mill-engineer',
  e: 'mill-operator-east',
};
export const TEA_SEATS = Object.keys(TEA_PARTY) as TeaSeat[];

/** Seconds after the flour tester that each of the others sits down. */
export const TEA_ARRIVES = { s: -6, n: 6, e: 12 } as const;

/**
 * How far a chair's middle stands from the table's: room to stand up between the two
 * without walking through either.
 */
const CHAIR_OUT = 0.95;
/** Chairs on the other three sides, from the table's centre, as STAFF_TEA_TABLE.chairs. */
export const TEA_CHAIRS = Object.freeze([
  Object.freeze({ id: 'e' as const, dx: CHAIR_OUT, dz: 0, rotation: -Math.PI / 2 }),
  Object.freeze({ id: 'n' as const, dx: 0, dz: CHAIR_OUT, rotation: Math.PI }),
  Object.freeze({ id: 's' as const, dx: 0, dz: -CHAIR_OUT, rotation: 0 }),
]);

const [cx, , cz] = STAFF_TEA_TABLE.centre;
/** Where each one's root is when they sit, and the way they face: the table's middle. */
export const TEA_ROOTS: Readonly<Record<TeaSeat, { x: number; z: number; yaw: number }>> = {
  w: { x: STAFF_TEA_TABLE.place[0], z: STAFF_TEA_TABLE.place[2], yaw: STAFF_TEA_TABLE.facing },
  ...(Object.fromEntries(
    TEA_CHAIRS.map(({ id, dx, dz, rotation }) => [id, { x: cx + dx, z: cz + dz, yaw: rotation }])
  ) as Record<'n' | 'e' | 's', { x: number; z: number; yaw: number }>),
};

/**
 * What lies where on the table (metres from its middle), so that the pourer reaches the
 * pot and nobody's mug stands in the way of another's. `mug` and `offer` are in the
 * drinker's own frame: x to their left, z ahead. The engineer has the pot in her right
 * hand, so her mug stands on her left.
 */
export const TEA_LAID = Object.freeze({
  pot: { x: -0.1, z: -0.29, yaw: -0.98 },
  jug: { x: 0.0, z: 0.07 },
  sugar: { x: -0.13, z: 0.2 },
  plate: { x: 0.17, z: 0.19 },
  paper: { x: -0.05, z: 0.42 },
});
export const TEA_MUG_PLACES: Readonly<
  Record<TeaSeat, { mug: { x: number; z: number }; offer?: { x: number; z: number } }>
> = {
  w: { mug: { x: -0.2, z: 0.52 }, offer: { x: 0.14, z: 0.66 } },
  n: { mug: { x: -0.2, z: 0.49 } },
  e: { mug: { x: -0.2, z: 0.49 }, offer: { x: -0.26, z: 0.58 } },
  s: { mug: { x: 0.17, z: 0.5 } },
};

/** The hall floor and then the room's, 12 mm up. */
const F = 0.012;
/** From the door of the staff room to each chair, round the backs of the others. */
const IN_THE_ROOM: Readonly<Record<'n' | 'e' | 's', readonly Vec3Tuple[]>> = {
  n: [
    [-16.6, F, -29.4],
    [cx - 0.64, F, -30.33],
  ],
  e: [
    [-16.6, F, -29.3],
    [cx + 0.63, F, -29.3],
    [cx + 0.63, F, -30.4],
  ],
  s: [
    [-16.6, F, -29.4],
    [-16.6, F, -31.68],
  ],
};
/** Down their own lane by the west wall, then the tester's way: clear of every forklift. */
export const teaWay = (seat: 'n' | 'e' | 's', lane: number): readonly Vec3Tuple[] => [
  [lane, 0, -13],
  ...FLOUR_LAB_TO_TEA.slice(3, -2),
  ...IN_THE_ROOM[seat],
];
