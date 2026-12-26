import * as THREE from 'three';
import type { Vec3Tuple } from '../../constants/siteLayout';
import { PALLET_LINE } from '../../constants/palletLineLayout';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { flourGrain, flourOn } from '../../utils/flourOn';
import { bigFirst } from './castBig';
import { HAND_SACK_BAND, HAND_SACK_SIZE } from './handSack';
import {
  leaf,
  louvres,
  onSide,
  quarterTurn,
  stud,
  swingHandle,
  type Parts,
} from './machineDoorCraft';

/**
 * THE HAND PACKERS, PACK LINES 2 AND 3 (`endHall`), in metres about their place on
 * the floor. The weigher stands on four posts over an open waist: the sack hangs
 * by its gathered mouth from a swan-necked spout, on a platform scale at the front, and goes out on
 * rollers underneath. Folded steel leaves with real gaps, 2 cm corners. It fills
 * the outline of the cabinet it replaces, so the plate, the roundel, the screen,
 * the lamp, the hopper and the cover that comes loose in trouble keep their places.
 */
export const HAND_PACKERS = PALLET_LINE && artOn('endHall');

const TEAL = '#3a8481';
const DEEP = '#27595a';
const BONE = '#e4d9bb';
const OCHRE = '#c98439';
const INK = '#17262b';
const STEEL = '#b4bfbd';
const PALE = '#cfd8d6';
const IRON = '#2c3437';

/** Top of the base plate, foot of the weigher, its top, and its four outer faces. */
const PLINTH = 0.336;
const HEAD = 1.3;
const TOP = 3;
const X = 1.15;
const FRONT = 1.07;
const BACK = -1.035;
/** The leaves' faces: the plate and the roundel hang 9 mm before the front one. */
const LEAF = { front: 1.086, side: 1.168, back: 1.052 } as const;

/** Where the sack stands: its foot on the scale's plate, under the spout. */
export const SCALE_PLATE = { y: 0.43, z: 1.45 } as const;
export const handSackPosition = ([x, y, z]: Vec3Tuple): [number, number, number] => [
  x,
  y + SCALE_PLATE.y + HAND_SACK_SIZE[1] / 2 + 0.002,
  z + SCALE_PLATE.z,
];
/** Where the spout's lip ends, inside the sack and below the band that holds it. */
export const SPOUT_LIP = SCALE_PLATE.y + HAND_SACK_BAND.y - 0.06;

const lathe = (points: readonly (readonly [number, number])[], sides = 20) =>
  new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    sides
  );
const tube = (points: readonly Vec3Tuple[], radius: number, rows: number, sides = 10) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(...p)),
      false,
      'centripetal'
    ),
    rows,
    radius,
    sides,
    false
  );

export function createHandPackerGeometry(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const leaves = new Set<THREE.BufferGeometry>();
  const paint = (colour: string, build: (parts: Parts) => void) => {
    const parts: Parts = [];
    build(parts);
    for (const part of parts) {
      leaves.add(part);
      g.add(part.index ? part : indexed(part), colour);
    }
  };
  /** Flour on what faces up, thin and broken. */
  const floured = (part: THREE.BufferGeometry, colour: string, much: number) => {
    g.add(part, colour);
    const normal = part.getAttribute('normal');
    flourOn(
      part,
      (x, y, z, i) =>
        much *
        (0.35 + 0.65 * Math.max(0, normal.getY(i))) *
        THREE.MathUtils.smoothstep(flourGrain(x * 23, y * 19, z * 23), 0.2, 0.7)
    );
  };

  waist(g, floured);
  weigher(g, paint);
  scale(g, floured);
  spout(g, floured);

  // The hopper's neck: a flange, its clamps and the ribs up the cone, as on the turning packer.
  g.add(new THREE.CylinderGeometry(1.06, 1.06, 0.05, 32).translate(0, TOP + 0.02, 0), STEEL);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.add(new THREE.BoxGeometry(0.07, 0.09, 0.06).translate(0, TOP + 0.045, 1.03).rotateY(a), INK);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    g.beam(
      [Math.sin(a), 3.03, Math.cos(a)],
      [0.48 * Math.sin(a), 3.866, 0.48 * Math.cos(a)],
      0.04,
      STEEL
    );
  }
  g.add(new THREE.CylinderGeometry(0.5, 0.5, 0.065, 24).translate(0, 3.88, 0), OCHRE);
  g.add(new THREE.CylinderGeometry(0.47, 0.47, 0.065, 24).translate(0, 3.945, 0), STEEL);
  // What throws a shadow that can be seen goes first: `userData.casting` corners of the index. The
  // leaves lie on the box behind them, and nothing thinner than a hand shows on the floor.
  const size = new THREE.Vector3();
  const casts = (part: THREE.BufferGeometry) => {
    if (leaves.has(part)) return false;
    part.computeBoundingBox();
    const [thin, middle, long] = part
      .boundingBox!.getSize(size)
      .toArray()
      .sort((a, b) => a - b);
    const corners = part.index?.count ?? part.getAttribute('position').count;
    return thin >= 0.03 && middle >= 0.09 && long >= 0.24 && (thin >= 0.1 || corners < 390);
  };
  const { parts, casting } = bigFirst(g.parts, casts);
  g.parts = parts;
  const done = g.finish({ keepIndices: true });
  done.name = 'hand-packer';
  done.userData.casting = casting;
  return done;
}

/** A small lift-off hinge: its pin, and the strap folded onto the leaf. */
function hinge(
  parts: Parts,
  [x, y, z]: Vec3Tuple,
  into: 1 | -1,
  length: number,
  strap: number,
  face: number
) {
  parts.push(
    new THREE.CylinderGeometry(0.013, 0.013, length, 6).translate(x, y, z),
    new THREE.BoxGeometry(strap, length * 0.62, 0.012).translate(
      x + (into * strap) / 2,
      y,
      face + 0.006
    )
  );
}

const indexed = (part: THREE.BufferGeometry) =>
  part.setIndex(Array.from({ length: part.getAttribute('position').count }, (_, i) => i));

type Floured = (part: THREE.BufferGeometry, colour: string, much: number) => void;

/** Four posts, low side panels, and the roller bed the full sacks leave on. */
function waist(g: PlotGeometry, floured: Floured) {
  const tall = HEAD - PLINTH + 0.04;
  for (const sx of [-1, 1]) {
    for (const z of [FRONT - 0.07, BACK + 0.07]) {
      g.rolled([0.11, tall, 0.11], [sx * (X - 0.075), PLINTH + tall / 2, z], TEAL, 0.02);
      g.rolled([0.2, 0.03, 0.2], [sx * (X - 0.075), PLINTH + 0.015, z], IRON, 0.008);
    }
    const middle = (FRONT + BACK) / 2;
    const run = FRONT - BACK - 0.25;
    g.rolled([0.035, 0.36, run], [sx * (X - 0.06), PLINTH + 0.24, middle], TEAL, 0.012);
    g.rolled([0.06, 0.045, run], [sx * (X - 0.06), PLINTH + 0.44, middle], OCHRE, 0.012);
    for (let k = 0; k < 4; k++)
      g.box([0.012, 0.02, 0.62], [sx * (X - 0.038), PLINTH + 0.17 + k * 0.055, middle], INK);
  }
  floured(
    new THREE.PlaneGeometry(2 * X - 0.24, FRONT - BACK - 0.1, 9, 9)
      .rotateX(-Math.PI / 2)
      .translate(0, PLINTH + 0.012, 0),
    '#7f7e77',
    0.42
  );
  // Channels, rollers in them, and their stands on the plate.
  const [from, to] = [-1.24, 1.2];
  for (const s of [-1, 1]) {
    g.rolled([0.03, 0.09, to - from], [s * 0.375, 0.395, (from + to) / 2], TEAL, 0.008);
    for (const z of [-0.85, 0, 0.85]) g.box([0.05, 0.04, 0.07], [s * 0.375, 0.352, z], IRON);
  }
  for (let z = from + 0.07; z < to; z += 0.124)
    g.add(
      new THREE.CylinderGeometry(0.026, 0.026, 0.72, 7, 1, true)
        .rotateZ(Math.PI / 2)
        .translate(0, 0.4, z),
      STEEL
    );
  // The end stop, so that nothing runs off at the back by itself.
  g.rolled([0.8, 0.12, 0.03], [0, 0.44, from - 0.005], OCHRE, 0.01);
}

/** The weigher: a frame of rails with folded leaves standing in it. */
function weigher(g: PlotGeometry, paint: (colour: string, build: (p: Parts) => void) => void) {
  const deep = FRONT - BACK;
  const middle = (FRONT + BACK) / 2;
  const tall = TOP - HEAD;
  // What is behind every gap, the pale underside, the deck.
  g.box([2 * X - 0.06, tall - 0.06, deep - 0.06], [0, HEAD + tall / 2, middle], INK);
  g.box([2 * X - 0.14, 0.016, deep - 0.14], [0, HEAD + 0.02, middle], PALE);
  g.rolled([2 * X + 0.03, 0.05, deep + 0.03], [0, TOP - 0.025, middle], TEAL, 0.016);
  g.rolled([2 * X + 0.012, 0.034, deep + 0.012], [0, TOP - 0.095, middle], OCHRE, 0.01);
  for (const s of [-1, 1]) {
    for (const z of [FRONT - 0.05, BACK + 0.05])
      g.rolled([0.1, tall - 0.03, 0.1], [s * (X - 0.05), HEAD + tall / 2, z], TEAL, 0.02);
    // The rail round the foot, and the one under the top bead.
    for (const [y, high] of [
      [HEAD + 0.055, 0.11],
      [TOP - 0.15, 0.09],
    ]) {
      const z = s > 0 ? FRONT - 0.03 : BACK + 0.03;
      g.rolled([2 * X - 0.14, high, 0.06], [0, y, z], TEAL, 0.014);
      g.rolled([0.06, high, deep - 0.14], [s * (X - 0.03), y, middle], TEAL, 0.014);
    }
  }
  const low = HEAD + 0.118;
  const high = TOP - 0.202;
  const fold = { corner: 0.02, fold: 0.006, round: 1 };
  const step = 0.03;

  // Front: a bolted cover with the spout on it, a door beside it, the instrument panel above.
  const seam = 0.402;
  const under = 2.256;
  g.rolled([2 * X - 0.18, 0.036, 0.05], [0, under + 0.022, FRONT - 0.02], TEAL, 0.01);
  paint(DEEP, (p) => {
    leaf(p, [-1.044, seam - 0.005], [low, under], LEAF.front, step, fold);
    leaf(p, [seam + 0.005, 1.044], [low, under], LEAF.front, step, fold);
    louvres(p, [-0.68, 1.6, LEAF.front], 0.44, 4, 0.05, 0.018);
  });
  paint(BONE, (p) => leaf(p, [-1.044, 1.044], [under + 0.044, high], FRONT - 0.004, 0.024, fold));
  paint(STEEL, (p) => {
    for (const x of [-0.99, 0.35])
      for (const y of [low + 0.05, (low + under) / 2, under - 0.05])
        quarterTurn(p, [x, y, LEAF.front], 0.02);
    for (const y of [low + 0.13, under - 0.13])
      hinge(p, [1.03, y, LEAF.front + 0.012], -1, 0.13, 0.09, LEAF.front - 0.002);
    swingHandle(p, [0.47, 1.9, LEAF.front], 0.17);
  });
  instruments(g);

  // Sides: a door with its lever towards the front, and a louvred leaf behind it.
  for (const s of [-1, 1] as const) {
    const side = (colour: string, build: (own: Parts, front: 1 | -1) => void) =>
      paint(colour, (p) => onSide(p, (s * Math.PI) / 2, (own) => build(own, -s as 1 | -1)));
    const across = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
    side(BONE, (p, f) => {
      leaf(p, across(f * -0.07, f * 0.955), [low, high], LEAF.side, step, fold);
      leaf(p, across(f * -0.92, f * -0.08), [low, high], LEAF.side, step, fold);
      louvres(p, [f * -0.5, 2.36, LEAF.side], 0.56, 6, 0.055, 0.02);
    });
    side(STEEL, (p, f) => {
      for (const y of [low + 0.2, high - 0.2])
        hinge(p, [f * -0.056, y, LEAF.side + 0.012], f, 0.14, 0.1, LEAF.side - 0.002);
      swingHandle(p, [f * 0.87, 2.05, LEAF.side], 0.18);
      for (const y of [low + 0.06, high - 0.06])
        for (const x of [-0.86, -0.14]) stud(p, [f * x, y, LEAF.side], 0.013, 0.008);
    });
  }

  // Back: a pair of doors.
  const back = (colour: string, build: (own: Parts) => void) =>
    paint(colour, (p) => onSide(p, Math.PI, build));
  back(TEAL, (p) => {
    leaf(p, [-1.044, -0.005], [low, high], LEAF.back, step, fold);
    leaf(p, [0.005, 1.044], [low, high], LEAF.back, step, fold);
    for (const x of [-0.52, 0.52]) louvres(p, [x, 1.66, LEAF.back], 0.6, 5, 0.055, 0.02);
  });
  back(STEEL, (p) => {
    for (const s of [-1, 1] as const)
      for (const y of [low + 0.2, high - 0.2])
        hinge(p, [s * 1.03, y, LEAF.back + 0.012], -s as 1 | -1, 0.14, 0.1, LEAF.back - 0.002);
    swingHandle(p, [0.07, 2.1, LEAF.back], 0.18);
  });
}

/** A round thing standing on a face: its wall and its front, nothing behind it. */
function front(
  g: PlotGeometry,
  x: number,
  y: number,
  z: number,
  radius: number,
  thick: number,
  sides: number,
  colour: string
) {
  const parts: Parts = [];
  stud(parts, [x, y, z], radius, thick, sides);
  for (const part of parts) g.add(part, colour);
}

/** Round the live screen: its bezel, a gauge, three lamps, two keys and the stop. */
function instruments(g: PlotGeometry) {
  const z = FRONT - 0.004;
  const y = 2.43;
  const disc = (x: number, up: number, r: number, thick: number, colour: string, out = 0) =>
    front(g, x, up, z + out, r, thick, 14, colour);
  for (const s of [-1, 1]) {
    g.box([0.02, 0.36, 0.04], [s * 0.231, y, z + 0.016], IRON);
    g.box([0.482, 0.026, 0.04], [0, y + s * 0.167, z + 0.016], IRON);
  }
  // The pressure of the air that clamps the sack.
  disc(-0.62, y, 0.105, 0.03, OCHRE);
  disc(-0.62, y, 0.09, 0.004, '#f3efe2', 0.03);
  for (let i = 0; i < 9; i++) {
    const a = -2.2 + (i / 8) * 4.4;
    g.add(
      new THREE.BoxGeometry(0.005, 0.018, 0.002)
        .translate(0, 0.074, 0)
        .rotateZ(-a)
        .translate(-0.62, y, z + 0.036),
      INK
    );
  }
  g.add(
    new THREE.BoxGeometry(0.007, 0.076, 0.003)
      .translate(0, 0.026, 0)
      .rotateZ(-0.7)
      .translate(-0.62, y, z + 0.038),
    '#a5352a'
  );
  for (const [i, colour] of ['#3f8f57', '#c98a2b', '#a5352a'].entries()) {
    disc(0.4 + i * 0.09, y + 0.09, 0.026, 0.012, STEEL);
    disc(0.4 + i * 0.09, y + 0.09, 0.019, 0.022, colour);
  }
  for (const i of [0, 1])
    g.rolled([0.07, 0.07, 0.03], [0.41 + i * 0.1, y - 0.06, z + 0.012], PALE, 0.01);
  g.rolled([0.15, 0.15, 0.02], [0.72, y - 0.03, z + 0.01], '#d9a520', 0.01);
  disc(0.72, y - 0.03, 0.026, 0.05, IRON);
  disc(0.72, y - 0.03, 0.05, 0.03, '#b2342c', 0.045);
}

/** The platform scale, half before the base plate, with its dial on a column. */
function scale(g: PlotGeometry, floured: Floured) {
  const { y, z } = SCALE_PLATE;
  const floor = 0.174;
  g.rolled([0.66, 0.075, 0.42], [0, y - 0.075, z + 0.005], IRON, 0.012);
  for (const s of [-1, 1]) {
    g.box([0.06, y - 0.11 - floor, 0.06], [s * 0.28, (floor + y - 0.11) / 2, z + 0.15], IRON);
    g.box([0.12, 0.014, 0.12], [s * 0.28, floor + 0.007, z + 0.15], IRON);
  }
  floured(
    new THREE.BoxGeometry(0.64, 0.03, 0.4, 8, 1, 5).translate(0, y - 0.015, z + 0.005),
    STEEL,
    0.6
  );
  // Hoops that keep the sack upright.
  for (const s of [-1, 1])
    g.add(
      tube(
        [
          [s * 0.325, y - 0.05, z - 0.13],
          [s * 0.325, y + 0.36, z - 0.13],
          [s * 0.325, y + 0.46, z - 0.08],
          [s * 0.325, y + 0.46, z + 0.08],
          [s * 0.325, y + 0.36, z + 0.13],
          [s * 0.325, y - 0.05, z + 0.13],
        ],
        0.013,
        12,
        5
      ),
      STEEL
    );
  // A stay from each hoop to the channel under the machine.
  for (const s of [-1, 1])
    g.beam([s * 0.325, y + 0.3, z - 0.13], [s * 0.375, 0.42, 1.19], 0.022, STEEL);
  // The column and its dial, turned a little towards whoever packs.
  const [cx, cz] = [-0.47, z - 0.09];
  g.rolled([0.15, 0.02, 0.15], [cx, floor + 0.01, cz + 0.09], IRON, 0.006);
  g.rolled([0.2, 0.05, 0.07], [cx + 0.1, y - 0.075, cz + 0.09], IRON, 0.01);
  g.add(
    new THREE.CylinderGeometry(0.026, 0.034, 0.86, 12).translate(cx, floor + 0.43, cz + 0.09),
    TEAL
  );
  const head = new PlotGeometry();
  const face = (r: number, thick: number, out: number, colour: string) =>
    front(head, 0, 0, out, r, thick, 22, colour);
  // Its case is seen from behind as well.
  head.add(
    new THREE.CylinderGeometry(0.155, 0.155, 0.075, 22)
      .rotateX(Math.PI / 2)
      .translate(0, 0, -0.0075),
    TEAL
  );
  head.add(new THREE.TorusGeometry(0.15, 0.013, 5, 20).translate(0, 0, 0.032), OCHRE);
  face(0.142, 0.004, 0.028, '#f5f1e4');
  for (let i = 0; i < 25; i++) {
    const a = -2.5 + (i / 24) * 5;
    const long = i % 5 ? 0.012 : 0.024;
    head.add(
      new THREE.PlaneGeometry(i % 5 ? 0.003 : 0.005, long)
        .translate(0, 0.13 - long / 2, 0)
        .rotateZ(-a)
        .translate(0, 0, 0.0335),
      INK
    );
  }
  // 25 kg of thirty, as printed on the sack.
  const needle = -2.5 + (25 / 30) * 5;
  head.add(
    new THREE.BoxGeometry(0.007, 0.135, 0.003)
      .translate(0, 0.042, 0)
      .rotateZ(-needle)
      .translate(0, 0, 0.037),
    '#a5352a'
  );
  face(0.013, 0.01, 0.034, INK);
  for (const part of head.parts)
    g.parts.push(
      part
        .rotateX(-0.16)
        .rotateY(0.14)
        .translate(cx, floor + 0.98, cz + 0.09)
    );
}

/** From the cover on the front: a swan neck, a slide gate, the hood and the rolled lip. */
function spout(g: PlotGeometry, floured: Floured) {
  const { z } = SCALE_PLATE;
  const from = 1.72;
  const flange = (at: number, r: number, thick: number, colour: string) =>
    front(g, 0, from, at, r, thick, 22, colour);
  flange(LEAF.front - 0.002, 0.155, 0.02, STEEL);
  flange(LEAF.front + 0.018, 0.13, 0.016, DEEP);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    g.add(
      new THREE.CylinderGeometry(0.011, 0.011, 0.014, 6)
        .rotateX(Math.PI / 2)
        .translate(0.142 * Math.sin(a), from + 0.142 * Math.cos(a), LEAF.front + 0.025),
      IRON
    );
  }
  floured(
    tube(
      [
        [0, from, LEAF.front + 0.01],
        [0, from, LEAF.front + 0.12],
        [0, from - 0.05, z - 0.075],
        [0, from - 0.17, z - 0.004],
        [0, from - 0.27, z],
      ],
      0.092,
      10,
      12
    ),
    PALE,
    0.35
  );
  g.add(
    lathe([
      [0.092, -0.012],
      [0.106, -0.012],
      [0.106, 0.012],
      [0.092, 0.012],
    ]).translate(0, from - 0.195, z),
    OCHRE
  );
  // The slide gate and its pull.
  g.rolled([0.27, 0.03, 0.25], [0, 1.445, z], IRON, 0.008);
  g.box([0.2, 0.012, 0.16], [0.2, 1.445, z], STEEL);
  g.add(
    new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8).rotateX(Math.PI / 2).translate(0.3, 1.445, z),
    IRON
  );
  // The hood that draws the dust off, its edge rolled outwards.
  floured(
    lathe(
      [
        [0.182, 1.327],
        [0.196, 1.325],
        [0.202, 1.335],
        [0.194, 1.346],
        [0.176, 1.36],
        [0.15, 1.384],
        [0.108, 1.4],
        [0.098, 1.44],
      ],
      18
    ).translate(0, 0, z),
    PALE,
    0.6
  );
  g.add(
    lathe(
      [
        [0.09, 1.392],
        [0.14, 1.378],
        [0.17, 1.35],
        [0.182, 1.327],
      ],
      18
    ).translate(0, 0, z),
    INK
  );
  // The spout itself: a short pipe with a rolled lip that the sack is held to.
  floured(
    lathe(
      [
        [0.066, SPOUT_LIP + 0.012],
        [0.069, SPOUT_LIP],
        [0.077, SPOUT_LIP - 0.004],
        [0.083, SPOUT_LIP + 0.006],
        [0.082, SPOUT_LIP + 0.018],
        [0.076, SPOUT_LIP + 0.026],
        [0.076, 1.43],
      ],
      18
    ).translate(0, 0, z),
    STEEL,
    0.8
  );
  // The band that clamps the sack's mouth to it, with its over-centre latch.
  const band = SCALE_PLATE.y + HAND_SACK_BAND.y;
  const [r, half] = [HAND_SACK_BAND.radius + 0.012, HAND_SACK_BAND.high / 2];
  g.add(
    lathe(
      [
        [r - 0.012, band - half],
        [r, band - half],
        [r + 0.004, band],
        [r, band + half],
        [r - 0.012, band + half],
      ],
      24
    ).translate(0, 0, z),
    OCHRE
  );
  g.rolled([0.062, 0.05, 0.022], [0.012, band, z + r + 0.01], STEEL, 0.006);
  g.rolled([0.09, 0.016, 0.014], [0.05, band + 0.004, z + r + 0.022], IRON, 0.004);
  // What the hood takes goes up a steel pipe and in at the front.
  floured(
    tube(
      [
        [0.15, 1.375, z - 0.03],
        [0.235, 1.42, z - 0.05],
        [0.27, 1.56, z - 0.08],
        [0.27, 1.86, z - 0.11],
        [0.27, 1.98, z - 0.2],
        [0.27, 2.0, LEAF.front],
      ],
      0.036,
      11,
      7
    ),
    STEEL,
    0.3
  );
  g.add(
    new THREE.CylinderGeometry(0.062, 0.062, 0.02, 16)
      .rotateX(Math.PI / 2)
      .translate(0.27, 2.0, LEAF.front + 0.008),
    IRON
  );
  g.add(new THREE.CylinderGeometry(0.045, 0.045, 0.024, 14).translate(0.27, 1.7, z - 0.095), IRON);
}
