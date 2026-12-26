/**
 * The flour laboratory (B18), built once from `constants/flourLab.ts`.
 *
 * A mill joiner's glazed office of about 1900: boarded to bench height, small
 * panes above, a cornice, and a low glass roof to keep the hall's dust off the
 * samples. Against its solid west wall stand the things a flour is judged by:
 * jars from white to bran, a dough mixer, a small test oven, and the loaves
 * that came out of it. Everything is world metres, joined by finish.
 */
import * as THREE from 'three';
import { FLOUR_LAB } from '../../constants/flourLab';
import { QC_BENCH } from '../../constants/accessibilityLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { FLOUR_TEST_BENCH } from '../workers/flourTest';
import {
  addLoaf,
  bar,
  bentBar,
  drawScoop,
  drawSieve,
  heap,
  lampShade,
  lathe,
  openBox,
  place,
  ring,
  rolled,
  shadeBy,
  softBox,
  steady,
  turned,
  type V3,
} from './roomCraft';

const L = FLOUR_LAB;
const GREEN = '#2f5243';
const GREEN_DARK = '#223d32';
const CREAM = '#e8dfc8';
const OAK = '#a87a45';
const OAK_DARK = '#7d5730';
const SLATE = '#cfcdc4';
const BLACK = '#23282a';
const BRASS = '#c09a4e';
const STEEL = '#c3c9cc';
const PAPER = '#f4efdf';
const INK = '#3b3a40';
const FLOUR = '#f3ead6';

interface LabPlots {
  /** Posts, rails, bars and roof: what throws the room's shadow. */
  frame: PlotGeometry;
  /** Boards, tiles, shelves, counter and bench. */
  shell: PlotGeometry;
  things: PlotGeometry;
  metal: PlotGeometry;
  glass: PlotGeometry;
  /** The jars' glass, seen only near by like what is in them. */
  jars: PlotGeometry;
  glow: PlotGeometry;
}

// ---------------------------------------------------------------------------
// The room
// ---------------------------------------------------------------------------

type Side = 'north' | 'south' | 'east' | 'west';
const LENGTH = { x: L.maxX - L.minX, z: L.maxZ - L.minZ };

/** A box along a side: `u` along it from its west or south end, `d` in from its outer face. */
function sideBox(
  plot: PlotGeometry,
  side: Side,
  [u0, u1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  [d0, d1]: readonly [number, number],
  colour: string,
  soft = 0,
  seen?: readonly number[]
) {
  const across = side === 'north' || side === 'south';
  const mid = (u0 + u1) / 2,
    depth = (d0 + d1) / 2;
  const at: V3 = across
    ? [L.minX + mid, (y0 + y1) / 2, side === 'north' ? L.maxZ - depth : L.minZ + depth]
    : [side === 'east' ? L.maxX - depth : L.minX + depth, (y0 + y1) / 2, L.minZ + mid];
  const size: V3 = across ? [u1 - u0, y1 - y0, d1 - d0] : [d1 - d0, y1 - y0, u1 - u0];
  if (seen) plot.add(openBox(size, at, seen), colour);
  else if (soft) plot.add(rolled(size, at, soft), colour);
  else plot.box(size, at, colour);
}

const POST = 0.115;
const BAR = 0.04;
/**
 * Upright boards with a shadow gap between, a little uneven in tone. The gap is
 * all that shows of a board but its face, so its back and its ends are not drawn.
 */
function boards(
  plot: PlotGeometry,
  side: Side,
  [from, to]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  [d0, d1]: readonly [number, number],
  colour: string
) {
  const count = Math.max(1, Math.round((to - from) / 0.105));
  const pitch = (to - from) / count;
  const tone = new THREE.Color();
  const across = side === 'north' || side === 'south';
  // Boards near the outer face look out of the room, the others into it.
  const out = d0 < L.wall / 2;
  const plus = side === 'north' || side === 'east' ? out : !out;
  const seen = across ? [0, 1, plus ? 4 : 5] : [plus ? 0 : 1, 4, 5];
  for (let i = 0; i < count; i++) {
    tone.set(colour).multiplyScalar(0.94 + 0.12 * steady(i + 1, from * 7 + d0 * 90));
    const u = from + i * pitch;
    sideBox(
      plot,
      side,
      [u + 0.004, u + pitch - 0.004],
      [y0, y1],
      [d0, d1],
      `#${tone.getHexString()}`,
      0,
      seen
    );
  }
}

/** One wall: posts, boards, rails, bars, panes. `gap` is the open doorway along it. */
function wall(p: LabPlots, side: Side, gap?: readonly [number, number]) {
  const length = side === 'north' || side === 'south' ? LENGTH.x : LENGTH.z;
  const solid = side === 'west';
  // Corner posts belong to the long walls; the short ones run between them.
  const from = side === 'north' || side === 'south' ? POST : POST - 0.002;
  const to = length - from;
  const runs: (readonly [number, number])[] = gap
    ? [
        [from, gap[0] - 0.07],
        [gap[1] + 0.07, to],
      ]
    : [[from, to]];
  const T = L.wall;
  const boarded = solid ? L.glassTop : L.dado - 0.03;
  for (const [a, b] of runs) {
    boards(p.shell, side, [a, b], [0.13, boarded], [0.012, 0.03], GREEN);
    boards(p.shell, side, [a, b], [0.1, boarded], [T - 0.03, T - 0.012], CREAM);
    sideBox(p.frame, side, [a, b], [0.05, boarded], [0.031, T - 0.031], GREEN_DARK);
    sideBox(p.frame, side, [a, b], [0, 0.14], [0, T], GREEN_DARK, 0.008);
    if (solid) continue;
    // The sill throws a shadow over the boards and gives the glass a seat.
    sideBox(p.frame, side, [a, b], [L.dado - 0.045, L.dado], [-0.022, T + 0.022], GREEN, 0.01);
    sideBox(p.frame, side, [a, b], [L.dado - 0.075, L.dado - 0.045], [-0.006, T + 0.006], GREEN);
    const bays = Math.max(1, Math.round((b - a) / 0.6));
    for (let i = gap ? 0 : 1; i < bays + (gap ? 1 : 0); i++) {
      const u = a + ((b - a) * i) / bays;
      if (u - a < 0.02 || b - u < 0.02) continue;
      sideBox(
        p.frame,
        side,
        [u - BAR / 2, u + BAR / 2],
        [L.dado, L.glassTop],
        [0.012, 0.074],
        GREEN,
        0.008
      );
    }
    // Small lights over the transom, two to a bay.
    sideBox(p.frame, side, [a, b], [1.94, 1.985], [0.008, 0.078], GREEN, 0.008);
    for (let i = 0; i < bays; i++) {
      const u = a + ((b - a) * (i + 0.5)) / bays;
      sideBox(p.frame, side, [u - 0.013, u + 0.013], [1.98, L.glassTop], [0.024, 0.062], GREEN);
    }
    sideBox(p.glass, side, [a, b], [L.dado, L.glassTop], [0.04, 0.046], '#ffffff');
  }
  if (gap) {
    for (const u of [gap[0] - 0.07, gap[1]])
      sideBox(p.frame, side, [u, u + 0.07], [0, L.glassTop], [-0.008, T + 0.008], GREEN, 0.008);
    sideBox(
      p.frame,
      side,
      gap,
      [L.door.head, L.door.head + 0.06],
      [-0.004, T + 0.004],
      GREEN,
      0.008
    );
    for (const k of [1, 2, 3]) {
      const u = gap[0] + ((gap[1] - gap[0]) * k) / 4;
      sideBox(
        p.frame,
        side,
        [u - 0.013, u + 0.013],
        [L.door.head + 0.06, L.glassTop],
        [0.024, 0.062],
        GREEN
      );
    }
    sideBox(p.glass, side, gap, [L.door.head + 0.06, L.glassTop], [0.04, 0.046], '#ffffff');
    // A brass strip where the boards of the hall floor meet the tiles.
    sideBox(p.metal, side, gap, [0, 0.008], [0.03, 0.06], BRASS);
  }
  // Head, frieze and a stepped cornice.
  const reach = side === 'north' || side === 'south' ? 0 : POST;
  const across = [reach, length - reach] as const;
  sideBox(
    p.frame,
    side,
    across,
    [L.glassTop - 0.02, L.glassTop + 0.05],
    [-0.006, T + 0.006],
    GREEN,
    0.008
  );
  sideBox(p.frame, side, across, [L.glassTop + 0.05, L.height - 0.07], [0.006, T - 0.006], GREEN);
  const out = side === 'north' || side === 'south' ? 0.055 : 0;
  sideBox(
    p.frame,
    side,
    [across[0] - out * 0.5, across[1] + out * 0.5],
    [L.height - 0.075, L.height - 0.04],
    [-0.028, T + 0.01],
    GREEN,
    0.01
  );
  sideBox(
    p.frame,
    side,
    [across[0] - out, across[1] + out],
    [L.height - 0.042, L.height],
    [-0.055, T + 0.02],
    GREEN,
    0.012
  );
}

const FLIP = new THREE.Matrix3().set(-1, 0, 0, 0, -1, 0, 0, 0, -1);
const RIDGE = L.height + 0.42;
/** A low roof of glass on slim bars, with glazed ends. */
function roof(p: LabPlots) {
  const mid = (L.minZ + L.maxZ) / 2;
  const x0 = L.minX + 0.05,
    x1 = L.maxX - 0.05,
    y0 = L.height - 0.01;
  p.frame.add(rolled([x1 - x0 + 0.06, 0.07, 0.055], [(x0 + x1) / 2, RIDGE, mid], 0.012), GREEN);
  const bays = 8;
  for (const z of [L.minZ + 0.03, L.maxZ - 0.03]) {
    for (let i = 0; i <= bays; i++) {
      const x = x0 + ((x1 - x0) * i) / bays;
      p.frame.beam([x, y0, z], [x, RIDGE - 0.01, mid], i % bays ? 0.028 : 0.05, GREEN);
    }
    const slope = Math.hypot(mid - z, RIDGE - y0);
    p.glass.add(
      new THREE.BoxGeometry(x1 - x0, 0.006, slope)
        .rotateX(Math.atan2(RIDGE - y0, mid - z) * (z < mid ? -1 : -1))
        .translate((x0 + x1) / 2, (y0 + RIDGE) / 2 - 0.006, (z + mid) / 2),
      '#ffffff'
    );
  }
  for (const x of [x0, x1]) {
    const pane = new THREE.BufferGeometry();
    const w = L.maxZ - L.minZ - 0.08;
    pane.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, -w / 2, 0, 0, w / 2, 0, RIDGE - y0 - 0.03, 0], 3)
    );
    pane.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
    pane.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
    // One face, turned outward: each pane is then drawn once, as the walls' are.
    pane.setIndex(x > -20 ? [0, 2, 1] : [0, 1, 2]);
    if (x < -20) (pane.getAttribute('normal') as THREE.BufferAttribute).applyNormalMatrix(FLIP);
    p.glass.add(pane.translate(x, y0 + 0.01, mid), '#ffffff');
    for (const dz of [-0.55, 0, 0.55])
      p.frame.beam(
        [x, y0, mid + dz],
        [x, y0 + (RIDGE - y0) * (1 - Math.abs(dz) / (w / 2)) - 0.02, mid + dz],
        0.026,
        GREEN
      );
  }
  // Two ties hold the walls together; the lamps hang from them.
  for (const x of [-21.2, -18.8])
    p.frame.add(
      rolled([0.05, 0.075, L.maxZ - L.minZ - 0.1], [x, L.height - 0.1, mid], 0.008),
      GREEN
    );
}

/** Quarry tiles, each a little different, in place of the hall's concrete. */
function floor(p: LabPlots) {
  const nx = 16,
    nz = 11;
  const w = (LENGTH.x - 0.1) / nx,
    d = (LENGTH.z - 0.1) / nz;
  const tone = new THREE.Color();
  p.shell.box(
    [LENGTH.x - 0.06, 0.004, LENGTH.z - 0.06],
    [(L.minX + L.maxX) / 2, 0.003, (L.minZ + L.maxZ) / 2],
    '#5d5148'
  );
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const edge = i === 0 || j === 0 || i === nx - 1 || j === nz - 1;
      tone
        .set(edge ? '#6b625a' : (i + j) % 2 ? '#a65c43' : '#cdb999')
        .multiplyScalar(0.9 + 0.18 * steady(i, j));
      const tile = new THREE.PlaneGeometry(w - 0.008, d - 0.008)
        .rotateX(-Math.PI / 2)
        .translate(L.minX + 0.05 + (i + 0.5) * w, 0.008, L.minZ + 0.05 + (j + 0.5) * d);
      p.shell.add(tile, `#${tone.getHexString()}`);
    }
}

// ---------------------------------------------------------------------------
// The things on the west wall
// ---------------------------------------------------------------------------

const NECK = '#a9b8b1';
/** A stoppered glass jar with a paper label turned to the room. */
function jar(p: LabPlots, at: V3, radius: number, height: number, colour: string, full: number) {
  p.things.add(
    turned([at[0], at[1] + 0.006, at[2]], radius * 0.9, radius * 0.9, height * full, 12),
    colour
  );
  p.jars.add(
    lathe(
      at,
      [
        [0, 0],
        [radius, 0],
        [radius, height * 0.86],
        [radius * 0.74, height * 0.96],
        [radius * 0.74, height],
      ],
      14
    ),
    '#ffffff'
  );
  // Thick glass at the neck, bright where it bends: the stopper is seen to sit in something.
  p.things.add(
    lathe(
      at,
      [
        [radius * 0.98, height * 0.84],
        [radius * 0.99, height * 0.865],
        [radius * 0.75, height * 0.965],
        [radius * 0.75, height],
      ],
      14
    ),
    NECK
  );
  p.things.add(
    turned([at[0], at[1] + height - 0.004, at[2]], radius * 0.7, radius * 0.78, 0.03, 12),
    OAK
  );
  const label = (y: number, h: number, wide: number, out: number, ink: string) =>
    p.things.add(
      new THREE.CylinderGeometry(
        radius + out,
        radius + out,
        h,
        5,
        1,
        true,
        Math.PI / 2 - wide / 2,
        wide
      ).translate(at[0], at[1] + y, at[2]),
      ink
    );
  label(height * 0.42, height * 0.34, 1.5, 0.0012, PAPER);
  label(height * 0.48, 0.008, 1.0, 0.0022, INK);
  label(height * 0.37, 0.004, 1.15, 0.0022, INK);
}

const FLOURS = [
  '#f6f0e2',
  '#f2e9d5',
  '#ecdfc4',
  '#e2cfab',
  '#d3b98c',
  '#c0a072',
  '#a98558',
  '#8f6a43',
];
const GRAINS = [
  '#c98f3f',
  '#b67a35',
  '#d8a857',
  '#a4662c',
  '#caa15c',
  '#8d5a2b',
  '#e3bd72',
  '#b98547',
];

function shelves(p: LabPlots) {
  const x = L.minX + L.wall;
  const z0 = 0.35,
    z1 = 2.95;
  [
    { y: 1.3, set: FLOURS, r: 0.062, h: 0.2 },
    { y: 1.66, set: GRAINS, r: 0.056, h: 0.18 },
  ].forEach(({ y, set, r, h }, row) => {
    p.shell.add(rolled([0.19, 0.026, z1 - z0], [x + 0.095, y, (z0 + z1) / 2], 0.005), OAK);
    for (const z of [z0 + 0.22, (z0 + z1) / 2, z1 - 0.22]) {
      p.shell.add(rolled([0.15, 0.02, 0.026], [x + 0.08, y - 0.022, z], 0.004), OAK_DARK);
      p.shell.beam([x + 0.005, y - 0.15, z], [x + 0.14, y - 0.026, z], 0.02, OAK_DARK);
    }
    set.forEach((colour, i) => {
      const z = z0 + 0.14 + ((z1 - z0 - 0.28) * i) / (set.length - 1);
      jar(p, [x + 0.095, y + 0.013, z], r, h, colour, 0.68 + 0.16 * steady(i, row + 3));
    });
  });
  // The top shelf: sample tins in brass and enamel, and a sheaf of the wheat itself.
  const y = 2.0;
  p.shell.add(rolled([0.17, 0.026, z1 - z0], [x + 0.085, y, (z0 + z1) / 2], 0.005), OAK);
  for (let i = 0; i < 9; i++) {
    const z = z0 + 0.12 + i * 0.125;
    const h = 0.12;
    p.metal.add(turned([x + 0.09, y + 0.013, z], 0.047, 0.047, h, 14), i % 3 ? BRASS : STEEL);
    p.metal.add(
      turned([x + 0.09, y + 0.013 + h, z], 0.05, 0.048, 0.016, 14),
      i % 3 ? BRASS : STEEL
    );
  }
  for (let i = 0; i < 26; i++) {
    // Laid along the shelf, ears to the north, tied in the middle.
    const a = steady(i, 5) - 0.5,
      b = steady(i, 9) - 0.5;
    const from: V3 = [x + 0.09 + a * 0.09, y + 0.05 + b * 0.05, 1.62];
    const tie: V3 = [x + 0.09 + a * 0.05, y + 0.05 + b * 0.045, 1.98];
    const to: V3 = [x + 0.09 + a * 0.15, y + 0.075 + b * 0.09, 2.36 + steady(i, 2) * 0.1];
    p.things.add(bar(from, tie, 0.0028, 4), '#c9a45a');
    p.things.add(bar(tie, to, 0.0026, 4), '#c9a45a');
    p.things.add(
      place(new THREE.IcosahedronGeometry(1, 0).scale(0.0095, 0.0095, 0.045), to, 0, -0.1 * b, 0),
      i % 2 ? '#d6ad59' : '#c39443'
    );
  }
  p.things.add(
    place(new THREE.TorusGeometry(0.042, 0.007, 6, 14), [x + 0.09, y + 0.05, 1.98]),
    '#8a3b2c'
  );
}

/** A bench mixer: a cast pillar, a round head over a steel bowl, a hook in the dough. */
function mixer(p: LabPlots, z: number) {
  const top = L.counter.top;
  const x = L.counter.minX + 0.27;
  const enamel = '#c9dccf';
  p.things.add(softBox([0.36, 0.05, 0.23], [x + 0.02, top + 0.031, z], 0.018, 2), enamel);
  p.things.add(softBox([0.115, 0.36, 0.14], [x - 0.105, top + 0.22, z], 0.03, 2), enamel);
  p.things.add(
    new THREE.CapsuleGeometry(0.076, 0.24, 4, 14)
      .rotateZ(Math.PI / 2)
      .translate(x + 0.01, top + 0.412, z),
    enamel
  );
  p.metal.add(
    new THREE.CylinderGeometry(0.034, 0.034, 0.02, 14)
      .rotateZ(Math.PI / 2)
      .translate(x + 0.205, top + 0.412, z),
    BRASS
  );
  p.metal.add(ring([x + 0.07, top + 0.336, z], 0.052, 0.008, 18), STEEL);
  p.metal.add(turned([x + 0.07, top + 0.285, z], 0.016, 0.03, 0.055, 12), STEEL);
  // The hook: down, round and under.
  p.metal.add(
    bentBar(
      [
        [x + 0.07, top + 0.3, z],
        [x + 0.095, top + 0.25, z + 0.012],
        [x + 0.05, top + 0.21, z + 0.02],
        [x + 0.075, top + 0.17, z - 0.01],
      ],
      0.008,
      14,
      7
    ),
    STEEL
  );
  p.metal.add(
    lathe(
      [x + 0.07, top + 0.058, z],
      [
        [0.045, 0],
        [0.05, 0.012],
        [0.082, 0.03],
        [0.106, 0.075],
        [0.112, 0.15],
        [0.118, 0.156],
        [0.108, 0.152],
        [0.1, 0.075],
        [0.06, 0.035],
        [0, 0.03],
      ],
      24
    ),
    STEEL
  );
  p.things.add(heap([x + 0.07, top + 0.155, z], 0.098, 0.05, 16), '#ecdfc0');
  p.metal.add(
    bar([x + 0.0, top + 0.41, z + 0.07], [x + 0.0, top + 0.45, z + 0.135], 0.006, 6),
    STEEL
  );
  p.things.add(new THREE.SphereGeometry(0.014, 8, 6).translate(x, top + 0.456, z + 0.142), BLACK);
}

/** The small electric oven, two test loaves browning behind its window. */
function oven(p: LabPlots, z: number) {
  const top = L.counter.top;
  const x0 = L.counter.minX + 0.03,
    x1 = L.counter.maxX - 0.09;
  const w = 0.5,
    h = 0.42,
    y0 = top + 0.035;
  const front = x1;
  const body = '#2c3a38';
  const door = { y0: y0 + 0.075, y1: y0 + h - 0.085, z0: z - 0.17, z1: z + 0.17 };
  const mid = (a: number, b: number) => (a + b) / 2;
  // Five sides and a front with a hole in it, so the window has depth behind it.
  p.things.add(rolled([x1 - x0, 0.03, w], [mid(x0, x1), y0 + 0.015, z], 0.008), body);
  p.things.add(rolled([x1 - x0, 0.03, w], [mid(x0, x1), y0 + h - 0.015, z], 0.01), body);
  for (const s of [-1, 1])
    p.things.add(
      rolled([x1 - x0, h, 0.03], [mid(x0, x1), y0 + h / 2, z + s * (w / 2 - 0.015)], 0.008),
      body
    );
  p.things.box([0.02, h - 0.03, w - 0.03], [x0 + 0.01, y0 + h / 2, z], body);
  p.things.box([0.022, door.y0 - y0, w - 0.05], [front - 0.011, mid(y0, door.y0), z], body);
  p.things.box([0.022, y0 + h - door.y1, w - 0.05], [front - 0.011, mid(door.y1, y0 + h), z], body);
  for (const s of [-1, 1])
    p.things.box(
      [0.022, door.y1 - door.y0, w / 2 - 0.17],
      [front - 0.011, mid(door.y0, door.y1), z + s * (0.17 + (w / 2 - 0.17) / 2)],
      body
    );
  // The door's own frame stands proud, with a brass bar to pull it down by.
  for (const y of [door.y0, door.y1])
    p.things.add(rolled([0.024, 0.032, 0.37], [front + 0.012, y, z], 0.006), '#3d4f4b');
  for (const s of [-1, 1])
    p.things.add(
      rolled(
        [0.024, door.y1 - door.y0 + 0.032, 0.032],
        [front + 0.012, mid(door.y0, door.y1), z + s * 0.17],
        0.006
      ),
      '#3d4f4b'
    );
  p.metal.add(
    bar(
      [front + 0.052, door.y1 + 0.004, z - 0.15],
      [front + 0.052, door.y1 + 0.004, z + 0.15],
      0.009,
      8
    ),
    BRASS
  );
  for (const s of [-1, 1])
    p.metal.add(
      bar(
        [front + 0.02, door.y1 + 0.004, z + s * 0.13],
        [front + 0.052, door.y1 + 0.004, z + s * 0.13],
        0.006,
        6
      ),
      BRASS
    );
  // The hot inside: walls that shine and two tins on a rack.
  const hot = new THREE.PlaneGeometry(0.31, door.y1 - door.y0, 6, 4)
    .rotateY(Math.PI / 2)
    .translate(x0 + 0.09, mid(door.y0, door.y1), z);
  shadeBy(p.glow, hot, (_x, y, pz) => {
    const off = Math.hypot((pz - z) / 0.2, (y - door.y1) / 0.24);
    return _warm.set('#ffb054').multiplyScalar(1.05 - 0.5 * Math.min(1, off));
  });
  for (const s of [-1, 1]) {
    p.things.box(
      [0.1, 0.055, 0.12],
      [mid(x0, x1) + 0.03, door.y0 + 0.052, z + s * 0.078],
      '#2a2523'
    );
    addLoaf(p.things, [mid(x0, x1) + 0.03, door.y0 + 0.022, z + s * 0.078], {
      scale: 0.95,
      yaw: Math.PI / 2,
      from: -0.52,
      to: 0.52,
    });
  }
  p.glass.box(
    [0.005, door.y1 - door.y0, 0.33],
    [front - 0.004, mid(door.y0, door.y1), z],
    '#ffffff'
  );
  // Dial and two switches along the top.
  p.metal.add(
    new THREE.CylinderGeometry(0.03, 0.03, 0.014, 18)
      .rotateZ(Math.PI / 2)
      .translate(front + 0.006, y0 + h - 0.042, z),
    BRASS
  );
  p.things.add(
    new THREE.CylinderGeometry(0.024, 0.024, 0.004, 18)
      .rotateZ(Math.PI / 2)
      .translate(front + 0.0145, y0 + h - 0.042, z),
    PAPER
  );
  p.things.box([0.003, 0.021, 0.004], [front + 0.018, y0 + h - 0.036, z + 0.003], '#8e2a22');
  for (const s of [-1, 1])
    p.things.add(
      new THREE.CylinderGeometry(0.016, 0.018, 0.02, 10)
        .rotateZ(-Math.PI / 2)
        .translate(front + 0.008, y0 + h - 0.042, z + s * 0.14),
      BLACK
    );
  for (const [dx, dz] of [
    [0.03, -0.2],
    [0.03, 0.2],
  ])
    for (const x of [x0 + dx, x1 - dx])
      p.things.add(turned([x, top + 0.0, z + dz], 0.016, 0.02, 0.038, 8), BLACK);
}
const _warm = new THREE.Color();

function counter(p: LabPlots) {
  const c = L.counter;
  const mid = [(c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2] as const;
  p.shell.add(
    rolled([c.maxX - c.minX, 0.036, c.maxZ - c.minZ], [mid[0], c.top - 0.018, mid[1]], 0.007),
    SLATE
  );
  // Drawers at either end and open knee space between them.
  for (const [z0, z1] of [
    [c.minZ + 0.02, c.minZ + 0.52],
    [c.maxZ - 0.52, c.maxZ - 0.02],
  ]) {
    const zm = (z0 + z1) / 2;
    p.shell.box(
      [0.5, c.top - 0.12, z1 - z0],
      [mid[0] - 0.02, (c.top - 0.036 + 0.084) / 2, zm],
      OAK
    );
    p.shell.box([0.46, 0.08, z1 - z0 - 0.02], [mid[0] - 0.03, 0.045, zm], BLACK);
    for (let i = 0; i < 4; i++) {
      const y = 0.17 + i * 0.158;
      p.shell.add(
        rolled([0.02, 0.142, z1 - z0 - 0.03], [mid[0] + 0.238, y, zm], 0.005),
        i % 2 ? '#b08350' : '#a47442'
      );
      p.metal.add(
        new THREE.TorusGeometry(0.03, 0.005, 6, 10, Math.PI)
          .rotateY(Math.PI / 2)
          .rotateX(Math.PI)
          .translate(mid[0] + 0.252, y + 0.012, zm),
        BRASS
      );
    }
  }
  for (const z of [mid[1]]) {
    p.shell.beam([c.minX + 0.05, 0.36, z], [c.maxX - 0.12, c.top - 0.04, z], 0.035, OAK_DARK);
    p.shell.box([0.5, 0.05, 0.035], [mid[0] - 0.02, c.top - 0.06, z], OAK_DARK);
  }
  mixer(p, 0.5);
  // Two doughs proving under a cloth's edge, in their tins.
  for (const [i, z] of [0.92, 1.08].entries()) {
    const x = mid[0] - 0.02;
    p.metal.add(
      new THREE.CylinderGeometry(0.062 * Math.SQRT2, 0.052 * Math.SQRT2, 0.08, 4, 1, true)
        .rotateY(Math.PI / 4)
        .scale(1.5, 1, 1)
        .translate(x, c.top + 0.041, z),
      '#8d9396'
    );
    p.things.add(
      new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(0.087, 0.035 + i * 0.012, 0.058)
        .translate(x, c.top + 0.066, z),
      '#eee2c6'
    );
  }
  oven(p, 1.52);
  // What came out: a wire rack of cooling loaves, and a board with one cut to judge the crumb.
  const rz = 2.12;
  for (let i = 0; i < 7; i++)
    p.metal.add(
      bar(
        [mid[0] - 0.2, c.top + 0.035, rz - 0.21 + i * 0.07],
        [mid[0] + 0.2, c.top + 0.035, rz - 0.21 + i * 0.07],
        0.0025,
        5
      ),
      STEEL
    );
  for (const s of [-1, 1]) {
    p.metal.add(
      bar(
        [mid[0] + s * 0.2, c.top + 0.035, rz - 0.22],
        [mid[0] + s * 0.2, c.top + 0.035, rz + 0.22],
        0.004,
        5
      ),
      STEEL
    );
    for (const e of [-1, 1])
      p.metal.add(
        bar(
          [mid[0] + s * 0.2, c.top, rz + e * 0.2],
          [mid[0] + s * 0.2, c.top + 0.035, rz + e * 0.2],
          0.004,
          5
        ),
        STEEL
      );
  }
  addLoaf(p.things, [mid[0] + 0.01, c.top + 0.038, rz - 0.13], { yaw: Math.PI / 2 + 0.05 });
  addLoaf(p.things, [mid[0] - 0.01, c.top + 0.038, rz + 0.035], {
    yaw: Math.PI / 2 - 0.04,
    bake: 1.35,
  });
  addLoaf(p.things, [mid[0] + 0.02, c.top + 0.038, rz + 0.19], {
    yaw: Math.PI / 2 + 0.02,
    bake: 0.6,
  });
  p.things.add(
    place(rolled([0.36, 0.018, 0.24], [0, 0, 0], 0.006), [mid[0] + 0.02, c.top + 0.01, 2.68], 0.12),
    OAK
  );
  addLoaf(p.things, [mid[0] - 0.03, c.top + 0.019, 2.7], { yaw: Math.PI / 2 + 0.12, to: 0.35 });
  addLoaf(p.things, [mid[0] + 0.1, c.top + 0.03, 2.67], {
    yaw: Math.PI / 2 + 0.12,
    from: 0.35,
    to: 0.47,
    pitch: 0,
    roll: -1.35,
  });
}

// ---------------------------------------------------------------------------
// The test bench
// ---------------------------------------------------------------------------

/** From the technician's root to the world: they face +z. */
const at = (x: number, y: number, z: number): V3 => [L.post[0] + x, y, L.post[2] + z];

function bench(p: LabPlots) {
  const { width, depth, topHeight } = QC_BENCH;
  const [cx, , cz] = QC_BENCH.centre;
  // The same sit-stand bench as before: two lifting columns, clear knees between.
  for (const side of [-1, 1]) {
    const x = cx + side * (width / 2 - 0.16);
    p.shell.add(
      rolled([0.09, topHeight - 0.32, 0.07], [x, (topHeight - 0.32) / 2 + 0.04, cz + 0.12], 0.01),
      '#46534f'
    );
    p.shell.add(rolled([0.074, 0.3, 0.056], [x, topHeight - 0.2, cz + 0.12], 0.008), STEEL);
    p.shell.add(rolled([0.07, 0.036, depth - 0.05], [x, 0.03, cz], 0.008), '#46534f');
    p.shell.add(rolled([0.05, 0.03, depth - 0.1], [x, topHeight - 0.05, cz], 0.006), '#46534f');
  }
  p.shell.box([width - 0.4, 0.06, 0.05], [cx, topHeight - 0.2, cz + 0.3], '#46534f');
  p.shell.add(
    rolled(
      [0.12, 0.022, 0.06],
      [cx - width / 2 + 0.2, topHeight - 0.05, cz - depth / 2 + 0.05],
      0.006
    ),
    BLACK
  );
  p.shell.add(rolled([width, 0.012, depth], [cx, topHeight - 0.006, cz], 0.004), '#e9e6dc');
  p.shell.add(
    rolled([width + 0.012, 0.024, depth + 0.012], [cx, topHeight - 0.024, cz], 0.008),
    OAK
  );

  const B = FLOUR_TEST_BENCH;
  const T = topHeight;
  // The tray, its lip rolled, with the dust that always stays in it.
  const { x: tx, z: tz, halfX, halfZ } = B.tray;
  p.metal.box([halfX * 2, 0.004, halfZ * 2], at(tx, T + 0.004, tz), STEEL);
  for (const s of [-1, 1]) {
    p.metal.add(
      bar(
        at(tx - halfX, T + 0.024, tz + s * halfZ),
        at(tx + halfX, T + 0.024, tz + s * halfZ),
        0.0045,
        6
      ),
      STEEL
    );
    p.metal.add(
      bar(
        at(tx + s * halfX, T + 0.024, tz - halfZ),
        at(tx + s * halfX, T + 0.024, tz + halfZ),
        0.0045,
        6
      ),
      STEEL
    );
    p.metal.box([halfX * 2, 0.024, 0.003], at(tx, T + 0.013, tz + s * halfZ), STEEL);
    p.metal.box([0.003, 0.024, halfZ * 2], at(tx + s * halfX, T + 0.013, tz), STEEL);
  }
  p.things.add(heap(at(tx, T + 0.0065, tz), 0.092, 0.003, 18), FLOUR);

  // A turned ring for the sieve to rest on, and the two finer sieves nested behind it.
  const S = B.sieve;
  p.things.add(ring(at(S.restX, T + 0.02, S.restZ), 0.084, 0.0145, 24), OAK_DARK);
  for (const [i, mesh] of ['#b9b2a0', '#cfc9ba'].entries()) {
    const y = T + i * 0.062;
    p.things.add(turned(at(0.62, y, 0.78), 0.098, 0.098, 0.058, 24, true), i ? OAK : OAK_DARK);
    p.metal.add(ring(at(0.62, y + 0.058, 0.78), 0.098, 0.0035, 24), BRASS);
    if (i) p.metal.add(turned(at(0.62, y + 0.014, 0.78), 0.096, 0.096, 0.002, 24), mesh);
  }

  // The dial scale: a cast foot, a pillar for the pan, a two-faced dial on a neck.
  const D = B.scale;
  const cast = '#8e2f26';
  p.things.add(softBox([0.2, 0.034, 0.25], at(D.x, T + 0.026, D.z + 0.055), 0.014, 2), cast);
  p.things.add(softBox([0.15, 0.05, 0.19], at(D.x, T + 0.066, D.z + 0.06), 0.02, 2), cast);
  p.metal.add(turned(at(D.x, T + 0.088, D.z), 0.014, 0.014, 0.044, 10), BRASS);
  p.metal.add(
    lathe(
      at(D.x, T + 0.122, D.z),
      [
        [0.014, 0],
        [0.05, 0.007],
        [0.05, 0.011],
        [0, 0.0115],
      ],
      16
    ),
    BRASS
  );
  p.things.add(softBox([0.05, 0.13, 0.04], at(D.x, T + 0.145, D.dialZ), 0.012, 2), cast);
  p.things.add(
    new THREE.CylinderGeometry(0.094, 0.094, 0.042, 28)
      .rotateX(Math.PI / 2)
      .translate(...at(D.x, D.dialY, D.dialZ)),
    cast
  );
  for (const s of [-1, 1]) {
    p.metal.add(
      new THREE.TorusGeometry(0.09, 0.006, 6, 28).translate(
        ...at(D.x, D.dialY, D.dialZ + s * 0.022)
      ),
      BRASS
    );
    p.things.add(
      new THREE.CircleGeometry(0.086, 28)
        .rotateY(s < 0 ? Math.PI : 0)
        .translate(...at(D.x, D.dialY, D.dialZ + s * 0.0225)),
      '#fbf8ee'
    );
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2,
        long = i % 6 === 0;
      p.things.add(
        new THREE.BoxGeometry(long ? 0.005 : 0.0025, long ? 0.018 : 0.01, 0.0015)
          .translate(0, long ? 0.069 : 0.073, 0)
          .rotateZ(a)
          .translate(...at(D.x, D.dialY, D.dialZ + s * 0.0235)),
        INK
      );
    }
  }

  // The laboratory's book, open at today, with the lines already filled in.
  const K = B.book;
  const page = (side: number) =>
    place(
      rolled([0.125, 0.014, 0.19], [side * 0.063, 0, 0], 0.004),
      at(K.x, T + 0.0125, K.z),
      0,
      0,
      side * -0.02
    );
  p.things.box([0.268, 0.005, 0.2], at(K.x, T + 0.0035, K.z), '#6b2f29');
  for (const side of [-1, 1]) {
    p.things.add(page(side), PAPER);
    for (let i = 0; i < 6; i++) {
      // Today's page still has room below for the two lines being written.
      if (side > 0 && i > 3) continue;
      const wide = 0.06 + 0.04 * steady(i, side + 4);
      p.things.box(
        [wide, 0.0012, 0.0035],
        at(K.x + side * 0.063 + (0.1 - wide) / 2, T + 0.0202, K.z + 0.072 - i * 0.022),
        INK
      );
    }
  }
  p.things.box([0.012, 0.0012, 0.09], at(K.x + 0.004, T + 0.021, K.z - 0.075), '#9c2f2a');

  // Three dishes for the eye to compare: white, brown and bran.
  ['#f7f1e3', '#d8bd8d', '#a47b4b'].forEach((colour, i) => {
    const x = -0.18 - i * 0.125,
      z = 0.79;
    p.things.add(
      lathe(
        at(x, T, z),
        [
          [0.024, 0],
          [0.028, 0.006],
          [0.05, 0.02],
          [0.052, 0.022],
          [0.046, 0.019],
          [0, 0.011],
        ],
        18
      ),
      '#f6f4ec'
    );
    p.things.add(heap(at(x, T + 0.012, z), 0.042, 0.02, 14), colour);
    p.things.box([0.05, 0.024, 0.002], at(x, T + 0.012, z + 0.068), PAPER);
    p.things.box([0.032, 0.004, 0.003], at(x, T + 0.015, z + 0.068), INK);
  });

  // The loaf this flour made, on its board by the glass where a passer-by sees it.
  const bx = 0.71,
    bz = 0.48;
  p.things.add(
    place(rolled([0.26, 0.018, 0.34], [0, 0, 0], 0.006), at(bx, T + 0.01, bz), 0.15),
    '#c08f55'
  );
  addLoaf(p.things, at(bx - 0.01, T + 0.019, bz - 0.04), { yaw: 0.2, to: 0.4 });
  addLoaf(p.things, at(bx + 0.02, T + 0.03, bz + 0.07), {
    yaw: 0.2,
    from: 0.4,
    to: 0.52,
    pitch: 1.25,
  });

  // Tall jars at the far end: the wheat, the flour, the bran.
  ['#c98f3f', '#f6f0e2', '#9b6f42'].forEach((colour, i) => {
    const x = -0.62 - i * 0.115 * 0.9;
    jarNorth(p, at(x, T, 0.86 - i * 0.02), 0.05, 0.2, colour);
  });
}

function jarNorth(p: LabPlots, a: V3, r: number, h: number, colour: string) {
  jar(p, a, r, h, colour, 0.83);
  p.things.add(
    new THREE.CylinderGeometry(r + 0.0012, r + 0.0012, h * 0.34, 5, 1, true, -0.75, 1.5).translate(
      a[0],
      a[1] + h * 0.42,
      a[2]
    ),
    PAPER
  );
  p.things.add(
    new THREE.CylinderGeometry(r + 0.0022, r + 0.0022, 0.008, 5, 1, true, -0.5, 1).translate(
      a[0],
      a[1] + h * 0.48,
      a[2]
    ),
    INK
  );
}

function lamps(p: LabPlots) {
  for (const [x, z, y] of [
    [-20, 2.42, 1.86],
    [-21.95, 1.5, 2.12],
  ]) {
    const lamp = lampShade([x, y, z], 1);
    p.things.add(lamp.outside, GREEN_DARK);
    shadeBy(p.glow, lamp.inside, (px, py, pz) => {
      const off = Math.hypot(px - x, pz - z) / 0.215;
      return _warm.set('#ffdba6').multiplyScalar(0.92 - 0.42 * off - 0.3 * Math.max(0, py - y));
    });
    p.metal.add(lamp.holder, BRASS);
    p.glow.add(lamp.bulb, '#fff4dc');
    p.things.add(bar([x, y + 0.2, z], [x, L.height + 0.1, z], 0.0045, 6), BLACK);
  }
  // The flexes run up to a batten between the two ties.
  p.shell.box([2.45, 0.04, 0.05], [-20, L.height - 0.045 + 0.13, 2.42], GREEN);
  p.shell.box([1.25, 0.04, 0.05], [-21.78, L.height + 0.085, 1.5], GREEN);
}

export interface FlourLabParts {
  frame: THREE.BufferGeometry;
  jars: THREE.BufferGeometry;
  shell: THREE.BufferGeometry;
  things: THREE.BufferGeometry;
  metal: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
}

export function buildFlourLab(): FlourLabParts {
  const p: LabPlots = {
    frame: new PlotGeometry(),
    jars: new PlotGeometry(),
    shell: new PlotGeometry(),
    things: new PlotGeometry(),
    metal: new PlotGeometry(),
    glass: new PlotGeometry(),
    glow: new PlotGeometry(),
  };
  floor(p);
  const doorAt = L.door.x - L.minX;
  wall(p, 'north');
  wall(p, 'south', [doorAt - L.door.halfWidth, doorAt + L.door.halfWidth]);
  wall(p, 'east');
  wall(p, 'west');
  for (const x of [L.minX, L.maxX])
    for (const z of [L.minZ, L.maxZ])
      p.frame.add(
        rolled(
          [POST, L.height - 0.05, POST],
          [
            x + (x < -20 ? 1 : -1) * (POST / 2 - 0.006),
            (L.height - 0.05) / 2,
            z + (z < 1 ? 1 : -1) * (POST / 2 - 0.006),
          ],
          0.014
        ),
        GREEN
      );
  roof(p);
  shelves(p);
  counter(p);
  bench(p);
  lamps(p);
  return {
    frame: p.frame.finish({ keepIndices: true }),
    jars: p.jars.finish({ keepIndices: true }),
    shell: p.shell.finish({ keepIndices: true }),
    things: p.things.finish({ keepIndices: true }),
    metal: p.metal.finish({ keepIndices: true }),
    glass: p.glass.finish({ keepIndices: true }),
    glow: p.glow.finish({ keepIndices: true }),
  };
}

// ---------------------------------------------------------------------------
// The things that are picked up, each about the origin `flourTest.ts` moves
// ---------------------------------------------------------------------------

export function buildFlourTools() {
  const S = FLOUR_TEST_BENCH.sieve;
  const sieve = new PlotGeometry();
  drawSieve((g, colour) => sieve.add(g, colour), S.radius, S.height);

  const scoop = new PlotGeometry();
  drawScoop((g, colour) => scoop.add(g, colour));

  const pencil = new PlotGeometry();
  pencil.add(turned([0, 0, 0], 0.0004, 0.0036, 0.016, 6), '#d9b98a');
  pencil.add(turned([0, 0.016, 0], 0.0038, 0.0038, 0.125, 6), '#7c2f28');
  pencil.add(turned([0, 0.141, 0], 0.004, 0.004, 0.012, 8), BRASS);

  const pan = new PlotGeometry();
  const r = FLOUR_TEST_BENCH.scale.panRadius;
  pan.add(
    lathe(
      [0, 0, 0],
      [
        [0, 0.001],
        [r * 0.62, 0],
        [r * 0.9, 0.009],
        [r, 0.022],
        [r + 0.003, 0.023],
        [r * 0.89, 0.012],
        [r * 0.61, 0.004],
        [0, 0.004],
      ],
      26
    ),
    BRASS
  );

  const needle = new PlotGeometry();
  for (const s of [-1, 1]) {
    needle.box([0.0045, 0.082, 0.002], [0, 0.027, s * 0.0262], '#1d1d20');
    needle.add(
      new THREE.CylinderGeometry(0.008, 0.008, 0.004, 12)
        .rotateX(Math.PI / 2)
        .translate(0, 0, s * 0.026),
      BRASS
    );
  }

  /** One heap, radius and height 1, scaled to whatever flour lies in each thing. */
  const flour = new PlotGeometry();
  flour.add(heap([0, 0, 0], 1, 1, 18), FLOUR);
  const mote = new PlotGeometry();
  mote.add(new THREE.OctahedronGeometry(1, 0), FLOUR);
  return {
    sieve: sieve.finish({ keepIndices: true }),
    scoop: scoop.finish({ keepIndices: true }),
    pencil: pencil.finish({ keepIndices: true }),
    pan: pan.finish({ keepIndices: true }),
    needle: needle.finish({ keepIndices: true }),
    flour: flour.finish({ keepIndices: true }),
    mote: mote.finish({ keepIndices: true }),
  };
}
