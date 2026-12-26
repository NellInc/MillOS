/**
 * THE ROUND TEA TABLE IN THE STAFF ROOM (B18): an oak pedestal table with four
 * places, three chairs and one side left open for a wheelchair, and what stands
 * on it. Shapes only: `facilityGeometry.ts` bakes them into the room, and
 * `StaffTeaMugs.tsx` draws the mugs apart, because a hand lifts a mug.
 *
 * Everything is measured from the table's centre at floor level.
 */
import * as THREE from 'three';
import { STAFF_TEA_TABLE } from '../../constants/flourLab';
import { TEA_BREAK_ON, TEA_LAID } from '../../constants/teaBreak';
import type { Vec3Tuple } from '../../constants/siteLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { bar, bentBar, lathe, place, softBox, turned, type V3 } from './roomCraft';

type Draw = (
  key: 'oak' | 'satin' | 'paint' | 'metal' | 'fabric',
  geometry: THREE.BufferGeometry,
  colour: string
) => void;

const { radius: R, height: TOP } = STAFF_TEA_TABLE;

/** The table: a bull-nosed top on a turned post with four swept feet. */
export function drawTeaTable(draw: Draw, floor: number) {
  draw(
    'oak',
    lathe(
      [0, 0, 0],
      [
        [0, TOP - 0.032],
        [R - 0.022, TOP - 0.032],
        [R - 0.006, TOP - 0.027],
        [R, TOP - 0.016],
        [R - 0.005, TOP - 0.004],
        [R - 0.016, TOP],
        [0, TOP],
      ],
      44
    ),
    '#eacb9d'
  );
  draw('oak', turned([0, TOP - 0.075, 0], 0.2, 0.235, 0.044, 28), '#c89c67');
  draw(
    'oak',
    lathe(
      [0, 0, 0],
      [
        [0.03, 0.12],
        [0.062, 0.135],
        [0.07, 0.19],
        [0.07, 0.27],
        [0.05, 0.285],
        [0.056, 0.3],
        [0.044, 0.318],
        [0.062, 0.375],
        [0.066, 0.43],
        [0.05, 0.52],
        [0.038, 0.59],
        [0.048, 0.606],
        [0.04, 0.624],
        [0.075, 0.672],
      ],
      20
    ),
    '#c89c67'
  );
  // The feet stand on the diagonals, so a footplate runs in between two of them.
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const at = (r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
    draw(
      'oak',
      bentBar([at(0.05, 0.235), at(0.15, 0.215), at(0.26, 0.1), at(0.35, 0.032)], 0.025, 10, 8),
      '#c89c67'
    );
    draw('oak', turned(at(0.352, floor), 0.034, 0.028, 0.036, 12), '#a97d4c');
  }
}

/** The brown teapot, standing on a 7 mm mat at `pot`, its spout along +x before it turns. */
function drawTeapot(draw: Draw, pot: V3, potYaw: number) {
  const potPart = (g: THREE.BufferGeometry) => place(g, pot, potYaw);
  draw(
    'satin',
    lathe(
      [pot[0], pot[1] + 0.007, pot[2]],
      [
        [0.046, 0],
        [0.05, 0.007],
        [0.075, 0.024],
        [0.088, 0.056],
        [0.084, 0.09],
        [0.062, 0.117],
        [0.046, 0.125],
        [0.048, 0.129],
        [0.036, 0.138],
        [0.012, 0.144],
        [0.008, 0.15],
        [0.0135, 0.158],
        [0.012, 0.167],
        [0, 0.171],
      ],
      26
    ),
    '#5b2d18'
  );
  draw(
    'satin',
    potPart(
      new THREE.CylinderGeometry(0.0095, 0.021, 0.098, 12).rotateZ(-0.78).translate(0.108, 0.08, 0)
    ),
    '#5b2d18'
  );
  draw(
    'satin',
    potPart(
      bentBar(
        [
          [-0.07, 0.112, 0],
          [-0.118, 0.118, 0],
          [-0.137, 0.085, 0],
          [-0.118, 0.05, 0],
          [-0.08, 0.043, 0],
        ],
        0.0075,
        14,
        7
      )
    ),
    '#5b2d18'
  );
}

/** A brown teapot, milk, sugar, shortbread on a plate and somebody's newspaper. */
export function drawTeaThings(draw: Draw) {
  const on = (x: number, z: number): V3 => [x, TOP, z];
  // The pot sits on a cork mat, its spout towards the window.
  // ART C4: the places written here go when C4 is on for good.
  const pot = TEA_BREAK_ON ? on(TEA_LAID.pot.x, TEA_LAID.pot.z) : on(0.05, 0);
  draw('oak', turned(pot, 0.098, 0.098, 0.007, 24), '#b98d58');
  // C4: somebody pours from it, so it is drawn with the mugs.
  if (!TEA_BREAK_ON) drawTeapot(draw, pot, 0.7);
  // Cream milk jug with a blue band.
  const jug = TEA_BREAK_ON ? on(TEA_LAID.jug.x, TEA_LAID.jug.z) : on(-0.09, -0.15);
  draw(
    'satin',
    lathe(
      jug,
      [
        [0.03, 0],
        [0.036, 0.004],
        [0.043, 0.028],
        [0.039, 0.058],
        [0.031, 0.078],
        [0.036, 0.094],
        [0.033, 0.094],
        [0.028, 0.079],
        [0, 0.074],
      ],
      18
    ),
    '#efe7d3'
  );
  draw(
    'satin',
    turned([jug[0], jug[1] + 0.026, jug[2]], 0.0438, 0.0436, 0.008, 18, true),
    '#3f6f92'
  );
  draw(
    'satin',
    place(
      bentBar(
        [
          [0.034, 0.083, 0],
          [0.062, 0.076, 0],
          [0.066, 0.046, 0],
          [0.041, 0.024, 0],
        ],
        0.0045,
        10,
        6
      ),
      jug,
      2.4
    ),
    '#efe7d3'
  );
  // Sugar in an open bowl with a spoon standing in it.
  const bowl = TEA_BREAK_ON ? on(TEA_LAID.sugar.x, TEA_LAID.sugar.z) : on(-0.13, 0.07);
  draw(
    'satin',
    lathe(
      bowl,
      [
        [0.026, 0],
        [0.03, 0.006],
        [0.047, 0.026],
        [0.051, 0.045],
        [0.048, 0.045],
        [0.043, 0.034],
      ],
      20
    ),
    '#3f6f92'
  );
  draw(
    'paint',
    lathe(
      bowl,
      [
        [0.043, 0.034],
        [0.02, 0.041],
        [0, 0.043],
      ],
      16
    ),
    '#f3ecdd'
  );
  draw(
    'metal',
    bar(
      [bowl[0], bowl[1] + 0.034, bowl[2]],
      [bowl[0] + 0.04, bowl[1] + 0.105, bowl[2] + 0.03],
      0.0026,
      6
    ),
    '#d8dcde'
  );
  // Shortbread fingers and round biscuits on a white plate.
  const plate = TEA_BREAK_ON ? on(TEA_LAID.plate.x, TEA_LAID.plate.z) : on(0.22, 0.17);
  draw(
    'satin',
    lathe(
      plate,
      [
        [0.055, 0],
        [0.06, 0.004],
        [0.098, 0.0145],
        [0.1, 0.0165],
        [0.097, 0.0175],
        [0.06, 0.008],
        [0, 0.007],
      ],
      26
    ),
    '#f4f0e6'
  );
  const finger = (x: number, y: number, z: number, yaw: number) =>
    draw(
      'paint',
      place(
        softBox([0.074, 0.013, 0.024], [0, 0.0065, 0], 0.004),
        [plate[0] + x, TOP + y, plate[2] + z],
        yaw
      ),
      '#d9ab63'
    );
  finger(-0.034, 0.008, -0.022, 0.25);
  finger(-0.03, 0.008, 0.012, 0.32);
  finger(-0.032, 0.0212, -0.006, -0.3);
  for (const [x, y, z, tone] of [
    [0.034, 0.008, 0.026, '#b87f3d'],
    [0.042, 0.008, -0.03, '#b87f3d'],
    [0.036, 0.0172, -0.002, '#a96f33'],
  ] as const)
    draw(
      'paint',
      lathe(
        [plate[0] + x, TOP + y, plate[2] + z],
        [
          [0.026, 0],
          [0.029, 0.003],
          [0.028, 0.008],
          [0.024, 0.0095],
          [0, 0.009],
        ],
        16
      ),
      tone
    );
  // The day's paper, folded twice, headline up.
  const paper = TEA_BREAK_ON ? on(TEA_LAID.paper.x, TEA_LAID.paper.z) : on(0.17, -0.3);
  const sheet = (size: V3, at: V3, colour: string, key: 'paint' | 'satin' = 'paint') =>
    draw(key, place(softBox(size, at, 0.003), paper, -0.42), colour);
  sheet([0.215, 0.007, 0.15], [0, 0.0035, 0], '#e4dccb');
  sheet([0.212, 0.007, 0.147], [0.002, 0.0105, 0.001], '#f0ebde');
  const print = (w: number, d: number, x: number, z: number, colour: string) =>
    draw(
      'satin',
      place(new THREE.BoxGeometry(w, 0.0012, d).translate(x, 0.0146, z), paper, -0.42),
      colour
    );
  print(0.176, 0.018, 0.002, -0.053, '#2b2f33');
  print(0.082, 0.062, -0.045, 0, '#8d959a');
  for (let i = 0; i < 5; i++) print(0.076, 0.0055, 0.05, -0.028 + i * 0.0145, '#9a9890');
  for (let i = 0; i < 2; i++) print(0.17, 0.0055, 0.002, 0.045 + i * 0.013, '#9a9890');
}

/**
 * The four mugs, one to a place, on the drinker's right with the handle
 * outward. `seat` is the place it belongs to: 'w' is the open side.
 */
export const TEA_MUGS: readonly {
  readonly seat: 'w' | 'e' | 'n' | 's';
  readonly position: Vec3Tuple;
  readonly yaw: number;
  readonly colour: string;
}[] = (
  [
    ['w', -0.34, 0.13, '#cf6a4b'],
    ['e', 0.34, -0.13, '#f0e6d0'],
    ['n', 0.13, 0.34, '#7fa9a2'],
    ['s', -0.13, -0.34, '#e0ae4a'],
  ] as const
).map(([seat, x, z, colour]) => ({
  seat,
  position: [STAFF_TEA_TABLE.centre[0] + x, TOP, STAFF_TEA_TABLE.centre[2] + z] as Vec3Tuple,
  // The handle (local +x) points away from the pot and to the drinker's right.
  yaw: { w: -Math.PI / 2 - 0.5, e: Math.PI / 2 - 0.5, n: -0.5, s: Math.PI - 0.5 }[seat],
  colour,
}));

export const TEA_MUG = { radius: 0.041, height: 0.092, handleReach: 0.075 } as const;

/**
 * One stoneware mug with tea in it, its foot at the origin and its handle along +x.
 * `empty` leaves the tea out and shows the inside: C4 pours it (`TeaBreakThings.tsx`).
 */
export function buildTeaMug(empty = false): THREE.BufferGeometry {
  const { radius: r, height: h } = TEA_MUG;
  const parts: [THREE.BufferGeometry, string][] = [
    [
      lathe(
        [0, 0, 0],
        [
          [0, 0.002],
          [r - 0.006, 0],
          [r - 0.001, 0.005],
          [r, 0.014],
          [r, h - 0.004],
          [r - 0.002, h],
          [r - 0.0045, h - 0.002],
          [r - 0.005, h - 0.016],
          ...(empty
            ? ([
                [r - 0.006, 0.011],
                [0, 0.008],
              ] as const)
            : []),
        ],
        22
      ),
      '#ffffff',
    ],
    // ART C4: the standing tea goes when C4 is on for good.
    ...(empty
      ? []
      : ([
          [
            new THREE.CircleGeometry(r - 0.0045, 22)
              .rotateX(-Math.PI / 2)
              .translate(0, h - 0.014, 0),
            '#8a4d25',
          ],
        ] as [THREE.BufferGeometry, string][])),
    [
      bentBar(
        [
          [r - 0.003, h - 0.018, 0],
          [r + 0.022, h - 0.017, 0],
          [r + 0.031, h - 0.042, 0],
          [r + 0.019, h - 0.066, 0],
          [r - 0.003, h - 0.07, 0],
        ],
        0.0052,
        14,
        7
      ),
      '#ffffff',
    ],
  ];
  const plot = new PlotGeometry();
  for (const [g, tint] of parts) plot.add(g, tint);
  return plot.finish();
}

const plot = (draw: (put: Draw) => void) => {
  const all = new PlotGeometry();
  draw((_key, g, colour) => all.add(g, colour));
  return all.finish();
};
/** The pot by itself, its foot at the origin and its spout along +x (C4). */
export const buildTeapot = () => plot((put) => drawTeapot(put, [0, -0.007, 0], 0));
/** Tea: one unit cylinder, its top at 0, laid flat in a mug or drawn out from the spout (C4). */
export const buildTea = () =>
  plot((put) =>
    put('satin', new THREE.CylinderGeometry(1, 1, 1, 16).translate(0, -0.5, 0), '#8a4d25')
  );
