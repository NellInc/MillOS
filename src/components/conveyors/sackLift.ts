import * as THREE from 'three';
import { floorOn } from '../../constants/floorFinish';
import { PALLET_LINE, RING_PACKER_INDEX } from '../../constants/palletLineLayout';
import { addArmFence } from './armFenceCraft';
import { PACKER_SPUR, SACK_ARM_FOOT, SACK_LIFT, SACK_TABLE } from '../../constants/sackLineLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { MILL_PALLET_SACK_SCALE, MILL_SACK } from '../../utils/millSack';
import { applyWorldSurface } from '../../utils/worldSurface';
import { ARM, type SackArmPlace } from './sackArmMotion';
import { BELT_TOP, SPUR_X } from './sackPath';

/**
 * WHERE THE LINE'S SACKS COME FROM AND WHERE THEY END (B2), in world metres.
 *
 * A spur at the back of each packer brings its sacks out through a strip
 * curtain and onto the main belt. At the west end of the shipping run the sacks
 * go through another into the sack lift: a closed spiral that sends pairs out
 * to the arm's table and the rest down to the dispatch store. The arm then
 * stacks the pallet FLT01 collects.
 */
const DARK = '#29323a';
const INSIDE = '#10161a';
const TEAL = '#24544e';
const CREAM = '#d9d4c4';
const STEEL = '#a3adb2';
const RED = '#b3261e';
/** The arm's post: dark enough to belong to it, pale enough to keep its shape against the light. */
const POST = '#5d6a71';
const RUBBER = '#20262a';

const SHIPPING_Z = 38;

const LIFT = SACK_LIFT;
const TABLE = SACK_TABLE;
/** The openings' size. */
const MOUTH = { half: 0.56, top: 1.4 } as const;

const sackHalfHeight = (MILL_SACK.height * MILL_PALLET_SACK_SCALE) / 2;

/**
 * The arm stands in line with the belt, past the end of its table, so the
 * walkway beside the belt keeps its full width to the lane's edge. It reaches
 * over that walkway to the pallet with everything above head height.
 */
export const DISPATCH_ARM: SackArmPlace = {
  base: [SACK_ARM_FOOT.x, 0, SACK_ARM_FOOT.z],
  pick: [-16.72, TABLE.top + sackHalfHeight, SHIPPING_Z],
  // The sacks point along the table.
  pickHeading: -Math.PI / 2,
  carryY: 2.12,
};

/** Back of the packers' cabinets, and where their hoods' strips hang. */
const PACKER_BACK_Z = PACKER_SPUR.fromZ;
const HOOD_Z = PACKER_BACK_Z - 0.46;
const SPUR_END_Z = PACKER_SPUR.toZ;
const SPUR_HALF_WIDTH = PACKER_SPUR.halfWidth;
/** A spur reaches on to the slim belt, so its far end stands on legs of its own. */
const SLIM_SPUR = floorOn(4);

/** One paint for the lot: the colours are in the geometry. */
export const SACK_CELL_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'sack-cell-paint',
    vertexColors: true,
    roughness: 0.44,
  }),
  'painted',
  { indoorBounce: 0.85 }
);

const hasSpur = (packer: number) => !(PALLET_LINE && packer === RING_PACKER_INDEX);

/** One curtain's own frame: hung at its place, `heading` the way sacks go through. */
export interface Curtain {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly half: number;
}
export const CURTAIN_TOP = 1.38;
export const CURTAIN_STRIPS = 7;
export const CURTAINS: readonly Curtain[] = [
  ...SPUR_X.map((x, packer) => ({
    x,
    z: HOOD_Z,
    heading: Math.PI,
    // The turning packer has no hood, so its strips have no width.
    half: hasSpur(packer) ? SPUR_HALF_WIDTH - 0.05 : 0,
  })),
  { x: LIFT.maxX - 0.02, z: SHIPPING_Z, heading: -Math.PI / 2, half: MOUTH.half },
  { x: LIFT.minX + 0.02, z: SHIPPING_Z, heading: -Math.PI / 2, half: MOUTH.half },
];

/** One strip, hung from its top edge, 1 wide so each curtain sets its own. */
export const CURTAIN_STRIP = new THREE.BoxGeometry(1, 1, 0.006).translate(0, -0.5, 0);
export const CURTAIN_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({ name: 'sack-curtain-vinyl', color: '#93a19b', roughness: 0.3 }),
  'painted',
  { indoorBounce: 0.85, grime: 0 }
);

/** A bed of rollers between two channels, its length along x, about its own middle. */
function rollerBed(
  g: PlotGeometry,
  [cx, cz]: readonly [number, number],
  length: number,
  half: number,
  top: number,
  along: 'x' | 'z',
  pitch = 0.125
) {
  const at = (a: number, y: number, b: number): [number, number, number] =>
    along === 'x' ? [cx + a, y, cz + b] : [cx + b, y, cz + a];
  const size = (a: number, y: number, b: number): [number, number, number] =>
    along === 'x' ? [a, y, b] : [b, y, a];
  for (const side of [-1, 1]) {
    g.box(size(length, 0.13, 0.045), at(0, top - 0.055, side * (half + 0.02)), TEAL);
    // A guide standing over the edge, on short brackets.
    g.box(size(length - 0.04, 0.03, 0.025), at(0, top + 0.075, side * (half + 0.02)), STEEL);
    for (const a of [-length / 2 + 0.12, 0, length / 2 - 0.12])
      g.box(size(0.03, 0.09, 0.02), at(a, top + 0.045, side * (half + 0.045)), DARK);
  }
  const count = Math.floor((length - 0.06) / pitch);
  for (let i = 0; i < count; i++) {
    const roller = new THREE.CylinderGeometry(0.038, 0.038, half * 2, 8, 1);
    if (along === 'x') roller.rotateX(Math.PI / 2);
    else roller.rotateZ(Math.PI / 2);
    g.add(roller.translate(...at((i - (count - 1) / 2) * pitch, top - 0.038, 0)), STEEL);
  }
  // A tray under the rollers, so nothing shows between them.
  g.box(size(length, 0.012, half * 2), at(0, top - 0.115, 0), INSIDE);
}

function legs(g: PlotGeometry, spots: readonly (readonly [number, number])[], top: number) {
  for (const [x, z] of spots) {
    g.box([0.06, top, 0.06], [x, top / 2, z], DARK);
    g.box([0.15, 0.016, 0.15], [x, 0.008, z], DARK);
  }
}

/** The three spurs and their hoods. */
export function createPackerSpurGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const w = SPUR_HALF_WIDTH;
  for (const x of SPUR_X.filter((_, packer) => hasSpur(packer))) {
    const bedLength = PACKER_BACK_Z - SPUR_END_Z - 0.02;
    rollerBed(
      g,
      [x, (PACKER_BACK_Z + SPUR_END_Z) / 2],
      bedLength,
      w - 0.05,
      BELT_TOP - 0.004,
      'z',
      0.13
    );
    legs(
      g,
      [
        [x - w, -14.62],
        [x + w, -14.62],
        ...(SLIM_SPUR ? ([-1, 1] as const).map((s) => [x + s * w, SPUR_END_Z + 0.1] as const) : []),
      ],
      BELT_TOP - 0.12
    );
    g.box([w * 2, 0.05, 0.05], [x, 0.3, -14.62], DARK);
    // The hood: two cheeks, a sloping lid and a lintel the strips hang from.
    const back = PACKER_BACK_Z + 0.03;
    const depth = back - HOOD_Z;
    const midZ = (back + HOOD_Z) / 2;
    for (const side of [-1, 1])
      g.rolled(
        [0.05, CURTAIN_TOP + 0.06 - 0.62, depth],
        [x + side * (w + 0.045), (CURTAIN_TOP + 0.06 + 0.62) / 2, midZ],
        CREAM,
        0.012
      );
    // Each cheek has a teal foot rail and a louvred hatch, as the packer's own panels do.
    for (const side of [-1, 1]) {
      const face = x + side * (w + 0.071);
      g.rolled([0.062, 0.05, depth + 0.012], [x + side * (w + 0.045), 0.645, midZ], TEAL, 0.012);
      for (let k = 0; k < 4; k++)
        g.box([0.008, 0.016, depth * 0.52], [face, 0.8 + k * 0.045, midZ + 0.02], DARK);
    }
    g.rolled([w * 2 + 0.16, 0.1, 0.07], [x, CURTAIN_TOP + 0.03, HOOD_Z + 0.02], TEAL, 0.014);
    const lid = new THREE.BoxGeometry(w * 2 + 0.16, 0.035, depth + 0.05);
    lid.rotateX(-0.22).translate(x, CURTAIN_TOP + 0.13, midZ);
    g.add(lid, CREAM);
    // Dark behind the strips.
    g.box([w * 2, CURTAIN_TOP - 0.7, 0.01], [x, (CURTAIN_TOP + 0.7) / 2, back - 0.05], INSIDE);
    // A lamp and a stop button on the cheek.
    g.box([0.09, 0.15, 0.07], [x + w + 0.1, 1.2, HOOD_Z + 0.12], DARK);
    g.add(
      new THREE.CylinderGeometry(0.024, 0.024, 0.03, 10)
        .rotateX(Math.PI / 2)
        .translate(x + w + 0.1, 1.23, HOOD_Z + 0.075),
      RED
    );
  }
  return g.finish({ keepIndices: true });
}

/** The lift, its table, the arm's post and the guard round them. */
export function createSackLiftGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const { minX, maxX, minZ, maxZ, height } = LIFT;
  const cx = (minX + maxX) / 2;
  const cz = SHIPPING_Z;
  const length = maxX - minX;
  const width = maxZ - minZ;

  // Cabinet: a frame of posts and rails with the panels set back in it.
  g.box([length - 0.04, 0.1, width - 0.04], [cx, 0.05, cz], DARK);
  for (const x of [minX + 0.045, maxX - 0.045])
    for (const z of [minZ + 0.045, maxZ - 0.045])
      g.rolled([0.09, height - 0.1, 0.09], [x, 0.1 + (height - 0.1) / 2, z], TEAL, 0.014);
  for (const z of [minZ + 0.045, maxZ - 0.045])
    for (const y of [0.15, height - 0.05])
      g.rolled([length - 0.16, 0.1, 0.09], [cx, y, z], TEAL, 0.014);
  for (const x of [minX + 0.045, maxX - 0.045])
    g.rolled([0.09, 0.1, width - 0.16], [x, height - 0.05, cz], TEAL, 0.014);
  // Roof: a shallow hip with a round inspection cap and a vent.
  g.rolled([length + 0.04, 0.06, width + 0.04], [cx, height + 0.02, cz], CREAM, 0.018);
  g.add(
    new THREE.CylinderGeometry(0.52, 0.6, 0.16, 20).translate(cx - 0.1, height + 0.12, cz),
    TEAL
  );
  g.add(
    new THREE.CylinderGeometry(0.44, 0.5, 0.04, 20).translate(cx - 0.1, height + 0.22, cz),
    STEEL
  );
  g.box([0.34, 0.12, 0.3], [maxX - 0.36, height + 0.1, minZ + 0.42], DARK);

  // Long sides: two doors each, with a window onto the spiral.
  for (const side of [-1, 1]) {
    const z = side < 0 ? minZ : maxZ;
    const face = z - side * 0.035;
    for (const [i, doorX] of [cx - (length - 0.2) / 4, cx + (length - 0.2) / 4].entries()) {
      const doorWidth = (length - 0.2) / 2 - 0.02;
      g.rolled([doorWidth, height - 0.34, 0.05], [doorX, height / 2 + 0.05, face], CREAM, 0.012);
      // Hinges on the outside edge, a lever handle on the inside.
      const out = i ? 1 : -1;
      for (const y of [0.42, height - 0.36])
        g.box(
          [0.05, 0.12, 0.03],
          [doorX + out * (doorWidth / 2 - 0.02), y, z - side * 0.005],
          DARK
        );
      const handleX = doorX - out * (doorWidth / 2 - 0.09);
      g.box([0.045, 0.16, 0.02], [handleX, 1.02, z - side * 0.002], DARK);
      g.box([0.022, 0.022, 0.05], [handleX, 1.06, z + side * 0.018], STEEL);
      g.rolled([0.024, 0.13, 0.024], [handleX, 1.005, z + side * 0.04], STEEL, 0.006);
      // Louvres low down.
      for (let k = 0; k < 4; k++)
        g.box([doorWidth * 0.55, 0.018, 0.012], [doorX, 0.34 + k * 0.045, z - side * 0.007], DARK);
    }
    // Window: a dark recess in a frame, with the spiral's turns showing pale.
    const winX = cx - (length - 0.2) / 4;
    g.rolled([0.62, 0.56, 0.02], [winX, 1.36, z - side * 0.004], DARK, 0.012);
    g.box([0.54, 0.48, 0.012], [winX, 1.36, z + side * 0.004], INSIDE);
    for (let k = 0; k < 3; k++) {
      const turn = new THREE.BoxGeometry(0.53, 0.045, 0.006).rotateZ(side * 0.16);
      turn.translate(winX, 1.2 + k * 0.16, z + side * 0.012);
      g.add(turn, STEEL);
    }
    g.box([0.045, 0.48, 0.008], [winX - 0.02, 1.36, z + side * 0.015], DARK);
  }

  // The two ends: a panel round each mouth, dark inside.
  for (const [x, side, bottom] of [
    [maxX, 1, 0.76],
    [minX, -1, TABLE.top - 0.12],
  ] as const) {
    const face = x - side * 0.03;
    const inner = width - 0.18;
    const cheek = inner / 2 - MOUTH.half;
    for (const s of [-1, 1])
      g.rolled(
        [0.05, height - 0.24, cheek],
        [face, height / 2 + 0.02, cz + s * (MOUTH.half + cheek / 2)],
        CREAM,
        0.012
      );
    g.rolled(
      [0.05, height - 0.12 - MOUTH.top, MOUTH.half * 2 + 0.02],
      [face, (height - 0.12 + MOUTH.top) / 2, cz],
      CREAM,
      0.012
    );
    g.rolled(
      [0.05, bottom - 0.12, MOUTH.half * 2 + 0.02],
      [face, (bottom + 0.12) / 2, cz],
      CREAM,
      0.012
    );
    // A lip round the mouth and a dark back to it.
    g.rolled(
      [0.08, 0.07, MOUTH.half * 2 + 0.16],
      [x + side * 0.01, MOUTH.top + 0.035, cz],
      TEAL,
      0.014
    );
    for (const s of [-1, 1])
      g.rolled(
        [0.08, MOUTH.top - bottom, 0.07],
        [x + side * 0.01, (MOUTH.top + bottom) / 2, cz + s * (MOUTH.half + 0.045)],
        TEAL,
        0.014
      );
  }
  g.box([0.02, 1.1, width - 0.2], [cx, 1.1, cz], INSIDE);
  g.box([length - 0.2, 0.02, MOUTH.half * 2 + 0.1], [cx, MOUTH.top + 0.06, cz], INSIDE);
  for (const s of [-1, 1])
    g.box([length - 0.2, 0.8, 0.02], [cx, 1.05, cz + s * (MOUTH.half + 0.07)], INSIDE);

  // Its panel, at the height of a hand, on the side people walk past.
  g.rolled([0.34, 0.46, 0.12], [maxX - 0.42, 1.3, minZ - 0.05], DARK, 0.016);
  g.box([0.22, 0.13, 0.012], [maxX - 0.42, 1.41, minZ - 0.115], '#8fb7a6');
  for (const [dx, colour] of [
    [-0.08, '#4d8f5b'],
    [0, CREAM],
    [0.08, RED],
  ] as const)
    g.add(
      new THREE.CylinderGeometry(0.022, 0.022, 0.03, 10)
        .rotateX(Math.PI / 2)
        .translate(maxX - 0.42 + dx, 1.2, minZ - 0.12),
      colour
    );

  // The table.
  const tableLength = TABLE.maxX - TABLE.minX + 0.05;
  rollerBed(
    g,
    [(TABLE.minX + TABLE.maxX + 0.05) / 2, cz],
    tableLength,
    0.56,
    TABLE.top,
    'x',
    0.105
  );
  g.rolled([0.06, 0.24, 1.2], [TABLE.minX - 0.01, TABLE.top + 0.02, cz], DARK, 0.012);
  g.box([0.02, 0.13, 1.04], [TABLE.minX + 0.03, TABLE.top + 0.07, cz], RUBBER);
  legs(
    g,
    [
      [TABLE.minX + 0.12, cz - 0.52],
      [TABLE.minX + 0.12, cz + 0.52],
    ],
    TABLE.top - 0.12
  );
  g.box([0.05, 0.05, 1.04], [TABLE.minX + 0.12, 0.26, cz], DARK);

  // The arm's post: a flanged column on a bolted plate.
  const [bx, , bz] = DISPATCH_ARM.base;
  g.rolled([SACK_ARM_FOOT.half * 2, 0.035, SACK_ARM_FOOT.half * 2], [bx, 0.0175, bz], DARK, 0.008);
  g.add(
    new THREE.CylinderGeometry(0.2, 0.25, ARM.shoulderY - 0.62, 18).translate(
      bx,
      (ARM.shoulderY - 0.62) / 2 + 0.03,
      bz
    ),
    POST
  );
  for (const y of [0.06, ARM.shoulderY - 0.6])
    g.add(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 18).translate(bx, y, bz), POST);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    g.add(
      new THREE.CylinderGeometry(0.022, 0.022, 0.03, 6).translate(
        bx + Math.sin(a) * 0.27,
        0.095,
        bz + Math.cos(a) * 0.27
      ),
      STEEL
    );
  }
  if (floorOn(10)) addArmFence(g);
  return g.finish({ keepIndices: true });
}
