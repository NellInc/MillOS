/**
 * Where the canal's drainage mill stands and how big it is (art entry E2): the
 * drawing, the walker and the tests all read these numbers. No three.js here.
 * `scenery/valleyTrees/drainageMillShape.ts` builds it.
 */
type Point = readonly [number, number, number];

/** World metres; everything but `position` is measured from the middle of the mill. */
export const DRAINAGE_MILL = {
  /** Middle of the mill, on level grass between the canal walk and the lane. */
  position: [-163.6, 0, -76] as Point,
  /** Half the width across the flats of the eight-sided brick base. */
  base: 2.2,
  baseTop: 0.95,
  /** The same at the top of the boarding, under the cap. */
  curb: 1.28,
  curbY: 6.3,
  /** The cap has been winded a little south of east, up the canal. */
  capYaw: 0.35,
  /** Middle of the sails: height, how far in front of the mill, and the shaft's rise. */
  hub: { y: 6.98, out: 2.24, rise: 0.13 },
  sail: 4.4,
  wheel: { z: 2.98, y: 1.02, radius: 1.42, width: 0.44 },
  /** Water in the brick race: from the drain's end to the culvert under the walk. */
  race: { west: -2.6, east: 5.1, half: 0.36, wall: 0.24, top: 0.46, water: 0.36 },
  drain: { west: -15.4, half: 0.85, water: 0.07 },
  /** Turns of the wheel for one of the sails: a slow lift. */
  gearing: 0.42,
} as const;

/** Half the length of an octagon's side for half its width across the flats. */
export const octagonSide = (flat: number) => flat * Math.tan(Math.PI / 8);

/** Plan boxes a walker cannot enter: the eight-sided mill in three, then its water and banks. */
export function drainageMillSolids() {
  const {
    position: [x, , z],
    base,
    wheel,
    race: r,
    drain,
  } = DRAINAGE_MILL;
  const out = base + 0.05,
    side0 = octagonSide(base);
  const water = r.half + r.wall + 0.03;
  return [
    { id: 'drainage-mill', minX: x - out, maxX: x + out, minZ: z - side0, maxZ: z + side0 },
    { id: 'drainage-mill-across', minX: x - side0, maxX: x + side0, minZ: z - out, maxZ: z + out },
    { id: 'drainage-mill-middle', minX: x - 1.75, maxX: x + 1.75, minZ: z - 1.75, maxZ: z + 1.75 },
    {
      id: 'drainage-mill-race',
      minX: x + r.west,
      maxX: x + r.east + 0.45,
      minZ: z + wheel.z - water,
      maxZ: z + wheel.z + water,
    },
    {
      id: 'drainage-mill-drain',
      minX: x + drain.west,
      maxX: x + r.west,
      minZ: z + wheel.z - drain.half - 0.4,
      maxZ: z + wheel.z + drain.half + 0.4,
    },
  ];
}
