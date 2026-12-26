/**
 * Where the lighter things stand on the hall's floor (`finFloor`, part 1), for the
 * soft dark that `MachineContactShadows` draws round every foot. In the machines'
 * own mesh, so it costs no draw: it takes the place of the pallets' separate one.
 */
import { MILL_BANK_BOLLARDS, MILL_BANKS_ON } from '../../constants/millBank';
import { CONVEYOR_LAYOUT, SITE_LAYOUT } from '../../constants/siteLayout';
import { floorOn } from '../../constants/floorFinish';
import { artOn } from '../../runtime/artSwitches';
import { ROLLER_LINE } from '../conveyors/rollerLineCraft';
import { QUIET_ROOM } from '../../constants/accessibilityLayout';
import { QUIET_BENCH } from '../../constants/quietRoomLayout';
import { hallLoads } from '../infrastructure/hallSackPlan';
import { HALL_PROPS, PROCESS_PAD_TOP, type HallProp } from '../infrastructure/hallDressingLayout';
import { PACKING_FIRE_POINT } from '../infrastructure/packingFloorProps';

/** x, y, z, width, depth, reach, round, strength, yaw: `pad` in `MachineContactShadows`. */
export type FloorContact = readonly [
  x: number,
  y: number,
  z: number,
  width: number,
  depth: number,
  reach: number,
  round: boolean,
  strength: number,
  yaw: number,
  /** Half the open middle, for a plate thinner than the 3 cm the dark lies up: it goes round, not over. */
  open?: number,
];

/**
 * How dark. The mesh is drawn at 0.57 where the screen's own occlusion runs, and a
 * strength of 1 is 0.69 in the middle: that left 40% under a pallet, which no one saw.
 */
const DEEP = 1.8;
const FOOT = 1.7;
/** Over the mesh's blue-black: laid on this thickly it showed as navy blue under warm lamps. */
export const DEEP_TONE = [1.3, 0.72, 0.3] as const;
/** Carts, jacks and cabinets, over their old strengths. */
export const PROP_CONTACT = 1.6;

const foot = (x: number, z: number, size: number, reach = 0.16, strength = FOOT): FloorContact => [
  x,
  0,
  z,
  size,
  size,
  reach,
  false,
  strength,
  0,
];
/**
 * Round the bolted plate of a post, whose top the dark would cover: it was a black pad under
 * every yellow post. `half` is half the plate.
 */
const roundPlate = (x: number, z: number, half: number, reach: number): FloorContact => {
  const size = half * 2 + 0.03;
  return [x, 0, z, size, size, reach, false, FOOT, 0, half];
};
/** Four feet, and the thinner dark under what they carry. */
const table = (x: number, z: number, halfX: number, halfZ: number): FloorContact[] => [
  ...[-1, 1].flatMap((i) => [-1, 1].map((j) => foot(x + i * halfX, z + j * halfZ, 0.075))),
  [x, 0, z, halfX * 1.7, halfZ * 1.5, 0.42, false, 0.7, 0],
];

type Foot = readonly [dx: number, dz: number, width: number, depth: number, reach: number];
const four = (halfX: number, halfZ: number, width: number, depth: number, reach = 0.1): Foot[] =>
  [-1, 1].flatMap((i) => [-1, 1].map((j): Foot => [i * halfX, j * halfZ, width, depth, reach]));
/**
 * What the wheeled and standing things press on the floor with, about their own middle
 * (`HallDressing.tsx`, `LoadingProps.tsx`). They had one wide soft dark each and stood on
 * nothing; forks 6 cm off the floor want a dark of their own shape right under them.
 */
const FEET_OF: Partial<Record<HallProp['kind'], readonly Foot[]>> = {
  palletJack: [
    [-0.27, -0.25, 0.14, 1.12, 0.12],
    [0.27, -0.25, 0.14, 1.12, 0.12],
    [0, 0.47, 0.34, 0.14, 0.12],
  ],
  cart: four(0.4, 0.2, 0.09, 0.05),
  toolCabinet: four(0.32, 0.18, 0.09, 0.05),
  wrapDispenser: four(0.24, 0.24, 0.09, 0.05),
  partsRack: [-1.8, 0, 1.8].flatMap((x) =>
    [-0.27, 0.27].map((z): Foot => [x, z, 0.08, 0.08, 0.12])
  ),
};

const TRUCK_FEET: readonly Foot[] = [
  [-0.205, -0.28, 0.13, 1.1, 0.13],
  [0.205, -0.28, 0.13, 1.1, 0.13],
  [0, 0.44, 0.3, 0.14, 0.13],
];
/**
 * x, z and yaw of the pallet truck in the staging hall's own mesh. The two at (5.45, -32) and
 * (8.75, 44.6) belong to `instrument-bays`, which the game does not draw.
 */
const PALLET_TRUCK = [2.15, 20.25, Math.PI / 2 - 0.35] as const;
const feetAt = (feet: readonly Foot[], x: number, y: number, z: number, yaw: number) => {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return feet.map(
    ([dx, dz, width, depth, reach]): FloorContact => [
      x + dx * cos + dz * sin,
      y,
      z - dx * sin + dz * cos,
      width,
      depth,
      reach,
      false,
      FOOT,
      yaw,
    ]
  );
};

/** `endFloor`: the legs of the long roller line, and the thinner dark beneath it, and the feet of everything set down about the hall. */
function laterFeet(): FloorContact[] {
  const [lineX, , lineZ] = CONVEYOR_LAYOUT.roller.position;
  const feet: FloorContact[] = [[lineX, 0, lineZ, 29.6, 1.7, 0.6, false, 0.5, 0]];
  for (const x of ROLLER_LINE.legs)
    for (const side of [-1, 1])
      feet.push(foot(lineX + x, lineZ + side * ROLLER_LINE.legZ, 0.16, 0.17));
  for (const { kind, x, z, baseY, rotation } of HALL_PROPS)
    feet.push(...feetAt(FEET_OF[kind] ?? [], x, baseY, z, rotation));
  const [x, z, yaw] = PALLET_TRUCK;
  feet.push([x, 0, z, 0.66, 1.42, 0.5, false, 0.95, yaw], ...feetAt(TRUCK_FEET, x, 0, z, yaw));
  return feet;
}

/** `finRooms`: the four legs of the bench outside the quiet room, and the dark beneath it. */
function benchFeet(): FloorContact[] {
  const { centre, width } = QUIET_ROOM;
  const { from, to, depth } = QUIET_BENCH;
  const x = centre[0] - width / 2 - depth / 2,
    z = centre[2] + (from + to) / 2;
  return [
    [x, 0, z, depth, to - from, 0.3, false, 1.15, 0],
    ...[-1, 1].flatMap((i) =>
      [-1, 1].map((j) =>
        foot(x + i * (depth / 2 - 0.055), z + j * ((to - from) / 2 - 0.12), 0.056, 0.1)
      )
    ),
  ];
}

/** Everything that stands on the floor or on a pad and had no dark at its foot. */
export function floorContacts(): FloorContact[] {
  const contacts: FloorContact[] = [];
  for (const { x, z, baseY, rotation } of hallLoads())
    // Under the boards of a pallet it is nearly black. One stacked on another has none.
    if (baseY === 0) contacts.push([x, 0, z, 1.24, 1.1, 0.42, false, DEEP, rotation]);
  // The platform scale and the three tables behind the packers.
  contacts.push([-11.65, PROCESS_PAD_TOP, -11.4, 0.96, 0.88, 0.32, false, DEEP, 0]);
  for (const [x, z] of [
    [-4.1, -11.6],
    [3.9, -11.6],
    [11.55, -11.4],
  ])
    contacts.push(...table(x, z, 0.46, 0.34));
  // The inspection desk before them.
  contacts.push(...table(-4.4, -4.4, 0.52, 0.32));
  if (floorOn(8)) contacts.push(foot(PACKING_FIRE_POINT.x, PACKING_FIRE_POINT.z, 0.34, 0.24));
  // ART finFloor: the old extinguisher's slab goes when finFloor is on for good
  else contacts.push([-11.8, 0, -5.8, 0.62, 0.56, 0.3, false, DEEP, 0]);
  // Posts: the row before the shipping belt, and the ones between the mills.
  for (let x = -12.5; x <= 23.5; x += 4.5) contacts.push(roundPlate(x, 36.12, 0.07, 0.17));
  if (MILL_BANKS_ON)
    for (const { x, z } of MILL_BANK_BOLLARDS) contacts.push(roundPlate(x, z, 0.08, 0.17));
  // The crash hoops at the packing pad's corners.
  const packing = SITE_LAYOUT.factory.zones.packing + 4.05;
  for (const side of [-1, 1])
    for (const x of [12.55, 11.83]) contacts.push(roundPlate(side * x, packing, 0.08, 0.16));
  if (artOn('finRooms')) contacts.push(...benchFeet());
  if (artOn('endFloor')) contacts.push(...laterFeet());
  return contacts;
}
