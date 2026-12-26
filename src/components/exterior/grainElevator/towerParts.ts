/**
 * THE GRAIN ELEVATOR'S BODY (art entry B12): two cased legs with long windows in
 * them, the buckets behind the glass, and a sheeted head house on top.
 *
 * Elevator metres, 0 at the yard, as in `GrainElevator`. The full buckets go up
 * in the leg on the -x side, where the hopper stands, and come down empty in the
 * other. Shapes only; what moves is in `elevatorMotion.ts`.
 */
import * as THREE from 'three';
import { MILL_LIVERY } from '../../../constants/millLivery';
import type { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { lampLitCopy } from '../../../utils/lampLitCopy';
import { madeInTwo, madeOnce, onSheet, quads, sheet, type Facing } from './partShapes';

export const LEG = {
  /** A leg's middle, and half its width. */
  x: 1.2,
  half: 0.675,
  /** From the boot's lid to the head house's floor. */
  bottom: 3.6,
  top: 43.02,
  /** Where the belt hangs, and how far a bucket stands out from it. */
  beltX: 0.9,
  bucketReach: 0.52,
  bucketWidth: 0.96,
  bucketHeight: 0.4,
} as const;

/** The windows' lower and upper edges: one for each bay of the tower's bracing, and a short one on top. */
export const LEG_WINDOWS: readonly (readonly [number, number])[] = [
  ...Array.from({ length: 6 }, (_, i) => [4.75 + 6 * i, 9.25 + 6 * i] as const),
  [40.75, 42.4],
];
/** Half the opening's width. */
const OPEN = LEG.half - 0.13;

const { green, greenDeep, steel } = MILL_LIVERY;
const CASING = '#c9c5b4';
const CASING_SHADE = '#aaa798';
/** Dark by day, so the buckets stand out against it; by night the leg's own lamps light it. */
const LINING = '#5a584e';
const BELT = '#25231f';

/** The faces with windows: the yard's side of both legs, and each leg's outer side. */
const windowed = (side: number): Facing[] => ['+z', side > 0 ? '+x' : '-x'];
const plane = (side: number, facing: Facing, inset = 0): number =>
  facing === '+z' ? LEG.half - inset : side * (LEG.x + LEG.half - inset);
const middle = (side: number, facing: Facing): number => (facing === '+z' ? side * LEG.x : 0);

/** The blank bands between the windows. */
const bands = (): [number, number][] => {
  const out: [number, number][] = [];
  let from: number = LEG.bottom;
  for (const [low, high] of LEG_WINDOWS) {
    out.push([from, low]);
    from = high;
  }
  out.push([from, LEG.top]);
  return out;
};

function leg(g: PlotGeometry, near: PlotGeometry, side: number) {
  const { x, half, bottom, top } = LEG;
  const run: [number, number] = [bottom, top];
  const inner = side * (x - half);
  // Whole sheets at the back and between the legs.
  quads(
    g,
    [
      sheet('-z', -half, [side * x - half, side * x + half], run),
      sheet(side > 0 ? '-x' : '+x', inner, [-half, half], run),
    ],
    CASING_SHADE
  );
  for (const facing of windowed(side)) {
    const at = plane(side, facing);
    const mid = middle(side, facing);
    quads(
      g,
      bands().map((band) => sheet(facing, at, [mid - half, mid + half], band)),
      CASING
    );
    for (const [low, high] of LEG_WINDOWS) {
      // Frame: two long stiles that carry on past the corners, a head and a sill that throws water.
      const tall = high - low;
      const y = (low + high) / 2;
      for (const s of [-1, 1])
        onSheet(
          near,
          facing,
          at - 0.05,
          mid + s * (OPEN + 0.02),
          y,
          [0.07, tall + 0.2, 0.1],
          green
        );
      onSheet(near, facing, at - 0.05, mid, high + 0.05, [2 * OPEN, 0.1, 0.1], green);
      onSheet(near, facing, at - 0.05, mid, low - 0.05, [2 * OPEN + 0.16, 0.1, 0.17], greenDeep);
      const panes = Math.max(1, Math.round(tall / 1.5));
      for (let i = 1; i < panes; i += 1)
        onSheet(
          near,
          facing,
          at - 0.04,
          mid,
          low + (tall * i) / panes,
          [2 * OPEN, 0.045, 0.06],
          green
        );
    }
  }
  // Angles down the four corners, and a bolted flange at every joint of the casing.
  for (const cx of [-1, 1])
    for (const cz of [-1, 1])
      g.box(
        [0.12, top - bottom, 0.12],
        [side * x + cx * (half - 0.035), (top + bottom) / 2, cz * (half - 0.035)],
        CASING
      );
  for (const [low, high] of bands().slice(0, -1)) {
    const y = low === bottom ? low + 0.06 : (low + high) / 2;
    for (const s of [-1, 1]) {
      near.box([2 * half + 0.2, 0.09, 0.1], [side * x, y, s * (half + 0.05)], steel);
      near.box([0.1, 0.09, 2 * half], [side * x + s * (half + 0.05), y, 0], steel);
    }
  }
  // The belt, in the leg: behind its buckets from the outside, on edge from the yard.
  g.box([0.03, top - bottom + 0.6, 1.02], [side * LEG.beltX, (top + bottom) / 2, 0], BELT);
}

/** Pressed sheeting on the four walls of the head house, and the legs' own sheets. */
export const HEAD = { width: 9, depth: 7, floor: 43, top: 50 } as const;
const RIB = { pitch: 0.6, foot: 0.2, crest: 0.1, proud: 0.1 } as const;

/** The ribs' middles along one wall, clear of the corner flashings. */
export function ribRuns(length: number): number[] {
  const count = Math.floor((length - 0.5) / RIB.pitch);
  return Array.from({ length: count + 1 }, (_, i) => (i - count / 2) * RIB.pitch);
}
const LOUVRE = { half: 1.12, low: 45.65, high: 47.15 } as const;

function headHouse(g: PlotGeometry, near: PlotGeometry) {
  const { width, depth, floor, top } = HEAD;
  const [w, d] = [width / 2, depth / 2];
  g.box([width, top - floor, depth], [0, (top + floor) / 2, 0], '#3a7571');
  for (const facing of ['+z', '-z', '+x', '-x'] as const) {
    const out = facing[0] === '+' ? 1 : -1;
    const wide = facing[1] === 'z';
    const face = out * (wide ? d : w);
    const crest = face + out * RIB.proud;
    const point = (run: number, y: number, at: number): [number, number, number] =>
      wide ? [run, y, at] : [at, y, run];
    const turns = (wide ? out : -out) > 0;
    for (const run of ribRuns(wide ? width : depth)) {
      const cut = !wide && Math.abs(run) < LOUVRE.half + 0.1;
      for (const [y0, y1] of cut
        ? [
            [floor + 0.1, LOUVRE.low - 0.06],
            [LOUVRE.high + 0.06, top],
          ]
        : [[floor + 0.1, top]]) {
        const strip = [
          [run - RIB.foot / 2, face],
          [run - RIB.crest / 2, crest],
          [run + RIB.crest / 2, crest],
          [run + RIB.foot / 2, face],
        ] as const;
        for (let i = 0; i < 3; i += 1) {
          const [a, b] = turns ? [strip[i], strip[i + 1]] : [strip[i + 1], strip[i]];
          quads(
            g,
            [
              [
                point(a[0], y0, a[1]),
                point(b[0], y0, b[1]),
                point(b[0], y1, b[1]),
                point(a[0], y1, a[1]),
              ],
            ],
            i === 1 ? '#468882' : '#2c6162'
          );
        }
      }
    }
    // The drip at the foot of the sheets.
    onSheet(
      g,
      facing,
      face,
      0,
      floor + 0.05,
      [(wide ? width : depth) + 0.2, 0.16, 0.12],
      greenDeep
    );
    if (wide) continue;
    // Louvres in the two ends.
    const y = (LOUVRE.low + LOUVRE.high) / 2;
    const tall = LOUVRE.high - LOUVRE.low;
    onSheet(g, facing, face, 0, y, [2 * LOUVRE.half - 0.1, tall - 0.1, 0.02], '#17292b');
    for (const s of [-1, 1]) {
      onSheet(near, facing, face, s * (LOUVRE.half - 0.05), y, [0.1, tall, 0.14], greenDeep);
      onSheet(
        near,
        facing,
        face,
        0,
        y + s * (tall / 2 - 0.05),
        [2 * LOUVRE.half, 0.1, 0.16],
        greenDeep
      );
    }
    for (let i = 0; i < 6; i += 1) {
      const slat = new THREE.BoxGeometry(2 * LOUVRE.half - 0.2, 0.03, 0.2)
        .rotateX(0.62)
        .rotateY(wide ? 0 : (out * Math.PI) / 2)
        .translate(face + out * 0.06, LOUVRE.low + 0.24 + i * 0.205, 0);
      near.add(slat, '#8d9a99');
    }
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.box(
        [0.22, top - floor + 0.04, 0.22],
        [sx * (w + 0.02), (top + floor) / 2, sz * (d + 0.02)],
        greenDeep
      );
  // The floor's joists, seen from the yard below.
  for (let i = -3; i <= 3; i += 1)
    near.box([0.14, 0.22, depth - 0.3], [i * 1.35, floor - 0.1, 0], '#5d6a69');
  for (const s of [-1, 1]) g.box([width - 0.3, 0.3, 0.2], [0, floor - 0.14, s * 2.5], '#566362');
  // Roof: a flat cap with a deep edge and a drip under it.
  g.box([width + 0.8, 0.26, depth + 0.8], [0, top + 0.27, 0], '#7f8b88');
  g.box([width + 0.5, 0.16, depth + 0.5], [0, top + 0.07, 0], '#5d6a69');
}

/** Hand rail, vents and the lamp's mast on the roof: as before, in one piece. */
function crown(g: PlotGeometry) {
  const yellow = '#d9a420';
  const dark = '#33474a';
  const galv = '#9aa6a8';
  const base = HEAD.top + 0.4;
  const [w, d] = [4.6, 3.6];
  const posts: [number, number][] = [];
  for (const s of [-1, 1]) {
    for (const x of [-w, -w / 3, w / 3, w]) posts.push([x, s * d]);
    for (const z of [-1.2, 1.2]) posts.push([s * w, z]);
    for (const y of [0.58, 1.12]) {
      g.box([2 * w, 0.06, 0.06], [0, base + y, s * d], yellow);
      g.box([0.06, 0.06, 2 * d], [s * w, base + y, 0], yellow);
    }
    g.box([2 * w, 0.14, 0.03], [0, base + 0.07, s * d], dark);
    g.box([0.03, 0.14, 2 * d], [s * w, base + 0.07, 0], dark);
  }
  for (const [x, z] of posts) g.box([0.07, 1.15, 0.07], [x, base + 0.575, z], yellow);
  for (const x of [-2.45, 2.45]) {
    g.box([1.5, 0.32, 1.5], [x, base + 0.16, -1.15], dark);
    g.add(new THREE.CylinderGeometry(0.46, 0.52, 0.95, 16).translate(x, base + 0.78, -1.15), galv);
    g.add(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 16).translate(x, base + 1.2, -1.15), galv);
    g.add(new THREE.ConeGeometry(0.76, 0.42, 16).translate(x, base + 1.44, -1.15), dark);
  }
  g.add(new THREE.CylinderGeometry(0.24, 0.32, 0.22, 12).translate(0, base + 0.11, 0.6), dark);
  g.add(new THREE.CylinderGeometry(0.055, 0.085, 2.6, 10).translate(0, base + 1.45, 0.6), galv);
  g.box([0.85, 0.06, 0.06], [0, base + 2.48, 0.6], dark);
}

/** Legs, head house and roof in one paint, its colours in the vertices. */
export const towerGeometry = madeInTwo('grain-elevator-tower', (g, near) => {
  leg(g, near, -1);
  leg(g, near, 1);
  headHouse(g, near);
  crown(g);
  // The beam under the gallery's last bay, between the tower's two yard-side columns.
  g.box([6.9, 0.3, 0.24], [0, 41.02, 2.5], '#6d7a78');
});

/** Folded seams of the casing's sheets, a plate's length apart. */
const SEAM = '#201e19';
const PLATE = 1.5;

/** The legs' insides, which lamps light after dark: seen only through the glass. */
export const liningGeometry = madeOnce('grain-elevator-lining', (g) => {
  const inset = 0.012;
  const rows = Math.round((LEG.top - LEG.bottom) / 0.5);
  const row = (LEG.top - LEG.bottom) / rows;
  for (const side of [-1, 1]) {
    const { x, half, bottom, top } = LEG;
    const a = side * x - half + inset;
    const b = side * x + half - inset;
    const backs = [
      ['+z', -half + inset, [a, b]],
      [side > 0 ? '+x' : '-x', side * (x - half + inset), [-half + inset, half - inset]],
    ] as const;
    // In small pieces, so that the lamps' light can fall off along them (`liningLitGeometry`).
    const pieces = backs.flatMap(([facing, at, [from, to]]) =>
      Array.from({ length: rows * 3 }, (_, i) => {
        const [column, up] = [i % 3, bottom + Math.floor(i / 3) * row];
        const wide = (to - from) / 3;
        return sheet(
          facing,
          at,
          [from + column * wide, from + (column + 1) * wide],
          [up, up + row]
        );
      })
    );
    for (const [facing, at, run] of backs) {
      const proud = at + (facing === '-x' ? -0.014 : 0.014);
      const seams = [];
      for (let y = bottom + PLATE; y < top; y += PLATE)
        seams.push(sheet(facing, proud, run, [y - 0.045, y + 0.045]));
      quads(g, seams, SEAM);
    }
    quads(
      g,
      [
        ...pieces,
        // The backs of the blank bands, for whoever looks up through a window.
        ...bands().flatMap((band) => [
          sheet('-z', half - inset, [a, b], band),
          sheet(
            side > 0 ? '-x' : '+x',
            side * (x + half - inset),
            [-half + inset, half - inset],
            band
          ),
        ]),
      ],
      LINING
    );
  }
});

/**
 * The lining once more in its own lamplight: a lamp behind the casing at the head and the
 * foot of every window, so the light pools at both ends and is thinner between.
 */
let litLining: THREE.BufferGeometry | undefined;
export const liningLitGeometry = (): THREE.BufferGeometry =>
  (litLining ??= lampLitCopy(
    [liningGeometry()],
    [-1, 1].flatMap((side) =>
      LEG_WINDOWS.flatMap(([low, high]) =>
        [low - 0.25, high + 0.25].map((y) => ({
          at: [side * (LEG.x + 0.2), y, LEG.half - 0.4] as const,
          power: 2.4,
        }))
      )
    ),
    { least: 0.05 }
  ));

/** Every pane in one piece. */
export const glassGeometry = madeOnce('grain-elevator-glass', (g) => {
  for (const side of [-1, 1])
    quads(
      g,
      windowed(side).flatMap((facing) =>
        LEG_WINDOWS.map((window) => {
          const mid = middle(side, facing);
          return sheet(facing, plane(side, facing, 0.03), [mid - OPEN, mid + OPEN], window);
        })
      ),
      '#ffffff'
    );
});

/** A bucket's side: from the belt outward (-x), mouth up. The back is flat on the belt. */
const { bucketReach: R, bucketHeight: H, bucketWidth: W } = LEG;
const PROFILE: readonly (readonly [number, number])[] = [
  [0, H],
  [-R, H * 0.72],
  [-R * 0.96, H * 0.42],
  [-R * 0.72, H * 0.12],
  [-R * 0.36, -0.02],
  [0, 0],
];

/** One pressed steel bucket, its hollow shown by a dark floor a little below the rim. */
export const bucketGeometry = madeOnce('grain-elevator-bucket', (g) => {
  const z = W / 2;
  for (let i = 1; i + 1 < PROFILE.length; i += 1) {
    const [a, b] = [PROFILE[i], PROFILE[i + 1]];
    quads(
      g,
      [
        [
          [a[0], a[1], -z],
          [b[0], b[1], -z],
          [b[0], b[1], z],
          [a[0], a[1], z],
        ],
      ],
      '#c3cbca'
    );
  }
  for (const s of [-1, 1])
    for (let i = 1; i + 1 < PROFILE.length; i += 1) {
      const [o, a, b] = [PROFILE[0], PROFILE[i], PROFILE[i + 1]];
      const [p, q] = s > 0 ? [a, b] : [b, a];
      quads(
        g,
        [
          [
            [o[0], o[1], s * z],
            [p[0], p[1], s * z],
            [q[0], q[1], s * z],
            [q[0], q[1], s * z],
          ],
        ],
        '#737f83'
      );
    }
  // Inside, dark; and the bright worn lip that digs into the grain.
  quads(
    g,
    [
      [
        [0, H - 0.09, -z + 0.02],
        [-R + 0.02, H * 0.72 - 0.07, -z + 0.02],
        [-R + 0.02, H * 0.72 - 0.07, z - 0.02],
        [0, H - 0.09, z - 0.02],
      ],
    ],
    '#1d2224'
  );
  g.box([0.035, 0.05, W + 0.02], [-R, H * 0.72, 0], '#c3cbc8');
});

/** The wheat a full bucket carries: a heap over its rim. */
export const bucketWheatGeometry = madeOnce('grain-elevator-bucket-wheat', (g) => {
  const z = W / 2 - 0.02;
  const [backY, lipY] = [H - 0.03, H * 0.72 - 0.01];
  const crown: [number, number, number][] = [
    [-R * 0.6, H + 0.19, -z * 0.4],
    [-R * 0.6, H + 0.21, z * 0.36],
  ];
  const corners: [number, number, number][] = [
    [0, backY, -z],
    [0, backY, z],
    [-R, lipY, z],
    [-R, lipY, -z],
  ];
  const [a, b, c, d] = corners;
  const [m, n] = crown;
  quads(
    g,
    [
      [a, m, n, b],
      [b, n, c, c],
      [c, n, m, d],
      [d, m, a, a],
    ],
    '#eeb245'
  );
});
