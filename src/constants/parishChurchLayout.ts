/**
 * The parish church's plan (ART F4), in metres in the church's own frame: +z is
 * the west front, facing the square, and +x is the street side. The churchyard
 * wall runs at x +-9.4, z -10.6 and z +11 (`WorldPublicRealm.tsx`).
 *
 * The tower stands over the west door, the nave runs back from it with steep
 * gables, and a lower chancel ends the building. The gabled porch is on the
 * street side, opposite the lychgate. The geometry, the walking solids and the
 * churchyard wall all read these numbers, so none of them can drift.
 */
export const PARISH_CHURCH = {
  tower: { half: 2.25, z0: 2.4, z1: 6.9, wallTop: 12.5 },
  nave: { half: 3.6, z0: -6.3, z1: 2.9, eaves: 4.7, ridge: 9.75 },
  chancel: { half: 2.5, z0: -9.3, z1: -6.3, eaves: 3.7, ridge: 7.2 },
  /** Projects from the nave's street wall; its open arch faces +x. */
  porch: { x0: 3.6, x1: 5.9, z: 1.25, half: 1.3, eaves: 2.3, ridge: 4.25, wall: 0.3, arch: 1.56 },
  /** Buttress lines along each side wall (z), the corner ones excepted. */
  buttresses: { street: [-3.2], yard: [-0.17, -3.23] },
  /** How far a buttress foot stands out from its wall, and half its width. */
  buttressReach: 0.62,
  buttressHalf: 0.24,
  /** Middle of the lychgate in the street wall, in line with the porch. */
  lychgateZ: 1.25,
  /** Half the gap the street wall leaves for the lychgate. */
  lychgateHalf: 1.81,
  /** Its two low walls: how far each stands to the side, half its thickness, half its length. */
  lychgate: { side: 1.6, wallHalf: 0.2, wallReach: 1.2 },
} as const;

/** The churchyard wall's line and half thickness, church frame. */
export const CHURCHYARD_WALL = {
  x: 9.4,
  back: -10.6,
  front: 11,
  half: 0.2,
  /** The gap in front of the west door. */
  frontGapHalf: 2.4,
} as const;

/** Where the church stands in the village. */
export const PARISH_CHURCH_Z = -40;
const gateZ = PARISH_CHURCH_Z + PARISH_CHURCH.lychgateZ;

/** The street wall in its two runs, either side of the lychgate; village frame. */
export const CHURCH_STREET_WALLS = [
  [
    [CHURCHYARD_WALL.x, PARISH_CHURCH_Z + CHURCHYARD_WALL.back],
    [CHURCHYARD_WALL.x, gateZ - PARISH_CHURCH.lychgateHalf],
  ],
  [
    [CHURCHYARD_WALL.x, gateZ + PARISH_CHURCH.lychgateHalf],
    [CHURCHYARD_WALL.x, PARISH_CHURCH_Z + CHURCHYARD_WALL.front],
  ],
] as const;

/** Flagged ways the new doors need, village frame: porch to street, and the west step. */
export const CHURCH_PATHS = [
  { x: 8.72, z: gateZ, halfX: 2.68, halfZ: 0.9 },
  { x: 0, z: PARISH_CHURCH_Z + 7.54, halfX: 1.7, halfZ: 0.46 },
] as const;

interface ChurchRect {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * What stops a body at the parish church: the walls and buttresses, the porch's
 * two side walls (its arch is open and its floor is walkable), and the
 * churchyard wall with its two gates left open.
 */
export function parishChurchSolids(): ChurchRect[] {
  const { tower, nave, chancel, porch, buttresses } = PARISH_CHURCH;
  const reach = PARISH_CHURCH.buttressReach;
  const half = PARISH_CHURCH.buttressHalf;
  const solids: ChurchRect[] = [
    { id: 'tower', minX: -tower.half, maxX: tower.half, minZ: nave.z1, maxZ: tower.z1 },
    { id: 'nave', minX: -nave.half, maxX: nave.half, minZ: nave.z0, maxZ: nave.z1 },
    { id: 'chancel', minX: -chancel.half, maxX: chancel.half, minZ: chancel.z0, maxZ: nave.z0 },
  ];
  for (const side of [-1, 1] as const) {
    const wall = porch.z + side * porch.half;
    solids.push({
      id: `porch-${side < 0 ? 'east' : 'west'}`,
      minX: porch.x0,
      maxX: porch.x1,
      minZ: Math.min(wall, wall - side * porch.wall),
      maxZ: Math.max(wall, wall - side * porch.wall),
    });
    // The front wall beside its arch.
    const jamb = porch.z + (side * porch.arch) / 2;
    solids.push({
      id: `porch-front-${side < 0 ? 'east' : 'west'}`,
      minX: porch.x1 - porch.wall,
      maxX: porch.x1,
      minZ: Math.min(jamb, wall),
      maxZ: Math.max(jamb, wall),
    });
    const lines = [...(side < 0 ? buttresses.yard : buttresses.street), nave.z0 + half];
    lines.forEach((z, i) =>
      solids.push({
        id: `buttress-${side < 0 ? 'yard' : 'street'}-${i}`,
        minX: side < 0 ? -nave.half - reach : nave.half,
        maxX: side < 0 ? -nave.half : nave.half + reach,
        minZ: z - half,
        maxZ: z + half,
      })
    );
    // The tower's angle buttresses: one forward and one sideways at each front corner.
    const x = side * (tower.half - half);
    solids.push(
      {
        id: `tower-buttress-front-${side}`,
        minX: x - half,
        maxX: x + half,
        minZ: tower.z1,
        maxZ: tower.z1 + reach,
      },
      {
        id: `tower-buttress-side-${side}`,
        minX: side < 0 ? -tower.half - reach : tower.half,
        maxX: side < 0 ? -tower.half : tower.half + reach,
        minZ: tower.z1 - 2 * half,
        maxZ: tower.z1,
      }
    );
  }
  const wall = CHURCHYARD_WALL;
  const gate = [
    PARISH_CHURCH.lychgateZ - PARISH_CHURCH.lychgateHalf,
    PARISH_CHURCH.lychgateZ + PARISH_CHURCH.lychgateHalf,
  ];
  const run = (id: string, x0: number, x1: number, z0: number, z1: number) =>
    solids.push({
      id: `yard-wall-${id}`,
      minX: x0 - wall.half,
      maxX: x1 + wall.half,
      minZ: z0 - wall.half,
      maxZ: z1 + wall.half,
    });
  // The lychgate's two low walls run through the opening; the way lies between them.
  const { side, wallHalf, wallReach } = PARISH_CHURCH.lychgate;
  for (const hand of [-1, 1])
    solids.push({
      id: `lychgate-wall-${hand < 0 ? 'back' : 'front'}`,
      minX: wall.x - wallReach,
      maxX: wall.x + wallReach,
      minZ: PARISH_CHURCH.lychgateZ + hand * side - wallHalf,
      maxZ: PARISH_CHURCH.lychgateZ + hand * side + wallHalf,
    });
  run('back', -wall.x, wall.x, wall.back, wall.back);
  run('west', -wall.x, -wall.x, wall.back, wall.front);
  run('east-back', wall.x, wall.x, wall.back, gate[0]);
  run('east-front', wall.x, wall.x, gate[1], wall.front);
  run('front-west', -wall.x, -wall.frontGapHalf, wall.front, wall.front);
  run('front-east', wall.frontGapHalf, wall.x, wall.front, wall.front);
  return solids;
}
