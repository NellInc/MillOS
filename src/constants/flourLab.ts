/**
 * THE MILL'S FLOUR LABORATORY AND ITS TEA (B18).
 *
 * A mill of this age has a small glazed room on the floor where each batch is
 * sieved, weighed and baked before it is sold. It is built round the quality
 * technician's bench, which stays where it was. Their tea is taken in the staff
 * room: nothing is eaten or drunk where flour stands open.
 *
 * Plain numbers in world metres, with no three.js: the room that is drawn, the
 * technician's way, the walls a player meets and the tests all read this file.
 * It is read once, when the page loads, so the room, the table and the way to
 * it always change together.
 */
import { artOn } from '../runtime/artSwitches';
import type { Vec3Tuple } from './siteLayout';

export const FLOUR_LAB_ON = artOn('B18');

/** Who works there (agreedAdjustments.ts). */
export const FLOUR_TESTER = 'mill-quality-bench';

export const FLOUR_LAB = Object.freeze({
  /** The outside of the four walls. */
  minX: -22.45,
  maxX: -17.55,
  minZ: -0.35,
  maxZ: 3.15,
  wall: 0.09,
  /** The boarded part, level with the bench, so a visitor sees over it. */
  dado: 0.78,
  /** Top of the glass, and of the cornice over it. */
  glassTop: 2.42,
  height: 2.72,
  /** An open doorway in the south wall, with no threshold and no leaf to pull. */
  door: Object.freeze({ x: -20, halfWidth: 0.62, head: 2.12 }),
  /** The worktop down the west wall, at the bench's height with room for knees. */
  counter: Object.freeze({ minX: -22.36, maxX: -21.78, minZ: 0.1, maxZ: 3.06, top: 0.76 }),
  /** Clear floor for a wheelchair to turn. */
  turning: Object.freeze({ x: -20, z: 0.72, radius: 0.75 }),
  /** Where the technician sits at the bench: a little nearer than on the open floor. */
  post: Object.freeze([-20, 0, 1.92] as Vec3Tuple),
});

/**
 * The round table in the staff room that takes the place of its north one. The
 * technician comes in from the west, so that side never has a chair.
 */
export const STAFF_TEA_TABLE = Object.freeze({
  centre: Object.freeze([-14.5, 0, -31.0] as Vec3Tuple),
  radius: 0.55,
  height: 0.74,
  // ART C4: the nearer place goes when C4 is on for good. A lap is clear of the table's edge
  // from here, and a hand still reaches a mug.
  place: Object.freeze([artOn('C4') ? -15.42 : -15.3, 0, -31.0] as Vec3Tuple),
  /** Yaw at their place: facing the table and the sofa corner past it. */
  facing: Math.PI / 2,
  /** Chairs on the other three sides, from the table's centre. */
  chairs: Object.freeze([
    Object.freeze({ id: 'e', dx: 0.78, dz: 0, rotation: -Math.PI / 2 }),
    Object.freeze({ id: 'n', dx: 0.06, dz: 0.78, rotation: Math.PI }),
    Object.freeze({ id: 's', dx: 0.06, dz: -0.78, rotation: 0 }),
  ]),
});

/**
 * The technician's level way from the lab to the staff room: out of the door,
 * down the west side past the end of the belts, between the finished pallets and
 * the forklift's lane, and along the open floor in front of the welfare rooms. It
 * keeps east of the operators' lanes (x -30.9 to -33) and 2.2 m from the nearest
 * line a forklift drives: one waits for a wheelchair within 1.5 m, so no trip
 * takes longer for it.
 */
export const FLOUR_LAB_TO_TEA: readonly Vec3Tuple[] = Object.freeze([
  [-20, 0, -1.5],
  [-29.6, 0, -1.5],
  [-29.6, 0, -13.6],
  [-31.3, 0, -13.6],
  [-31.3, 0, -18.9],
  [-25.75, 0, -18.9],
  [-25.75, 0, -23.2],
  [-16.6, 0, -23.2],
  [-16.6, 0, -27.7],
  [-16.6, 0.012, -29.4],
  [-16.6, 0.012, -31.0],
] as Vec3Tuple[]);

interface LabSolid {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly height: number;
}

/** The walls, the bench and the worktop, for walking and for a driven forklift. */
export function flourLabSolids(): LabSolid[] {
  const L = FLOUR_LAB;
  const wall = (id: string, minX: number, maxX: number, minZ: number, maxZ: number) => ({
    id: `flour-lab-${id}`,
    minX,
    maxX,
    minZ,
    maxZ,
    height: L.height,
  });
  return [
    wall('west', L.minX, L.minX + L.wall, L.minZ, L.maxZ),
    wall('east', L.maxX - L.wall, L.maxX, L.minZ, L.maxZ),
    wall('north', L.minX, L.maxX, L.maxZ - L.wall, L.maxZ),
    wall('south-west', L.minX, L.door.x - L.door.halfWidth, L.minZ, L.minZ + L.wall),
    wall('south-east', L.door.x + L.door.halfWidth, L.maxX, L.minZ, L.minZ + L.wall),
    { ...wall('bench', -20.9, -19.1, 2.175, 2.925), height: 0.74 },
    {
      ...wall('counter', L.counter.minX, L.counter.maxX, L.counter.minZ, L.counter.maxZ),
      height: 0.76,
    },
  ];
}
