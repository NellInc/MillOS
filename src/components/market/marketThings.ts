/**
 * What goes through the hands at the market (art entry C10), and what stands on
 * the counters for it: vertex-coloured shapes on one material, metres.
 */
import * as THREE from 'three';
import {
  LOW_LEDGE,
  MARKET_STALLS,
  VILLAGE_X,
  stallOf,
  type MarketStall,
} from '../../constants/marketLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

type Point = [number, number, number];

export const MARKET_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'market-things',
  vertexColors: true,
  roughness: 0.82,
  metalness: 0,
});

const tube = (b: PlotGeometry, points: Point[], radius: number, colour: string, sides = 5) =>
  b.add(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
      points.length * 3,
      radius,
      sides
    ),
    colour
  );
const ball = (b: PlotGeometry, at: Point, size: Point, colour: string, sides = 9) =>
  b.add(new THREE.SphereGeometry(1, sides, 7).scale(...size).translate(...at), colour);

/** An oval willow basket with a hoop handle. The hand is at its origin, the hoop runs along z. */
export function shoppingBasket(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const floor = -0.4;
  const rim = -0.2;
  const oval = (radius: number, y: number, tubeRadius: number, colour: string) =>
    b.add(
      new THREE.TorusGeometry(radius, tubeRadius, 5, 20)
        .rotateX(Math.PI / 2)
        .scale(0.72, 1, 1)
        .translate(0, y, 0),
      colour
    );
  const wall = new THREE.CylinderGeometry(0.2, 0.15, rim - floor, 20, 1, true);
  b.add(wall.scale(0.72, 1, 1).translate(0, (rim + floor) / 2, 0), '#a8763f');
  const lining = new THREE.CylinderGeometry(0.193, 0.145, rim - floor, 20, 1, true);
  // Seen from inside: turned about, so its faces look inward.
  lining.scale(-0.72, 1, 1).translate(0, (rim + floor) / 2, 0);
  const turned = lining.index!;
  for (let i = 0; i < turned.count; i += 3) {
    const [p, q] = [turned.getX(i + 1), turned.getX(i + 2)];
    turned.setX(i + 1, q);
    turned.setX(i + 2, p);
  }
  b.add(lining, '#7d552c');
  for (let i = 0; i < 4; i++) {
    const u = i / 4;
    oval(
      0.155 + 0.05 * u,
      floor + 0.012 + (rim - floor) * u,
      0.0085,
      i % 2 ? '#bd8a4e' : '#93652f'
    );
  }
  oval(0.203, rim, 0.013, '#c4935a');
  oval(0.203, rim + 0.014, 0.008, '#8d602e');
  // The hoop, wound where the hand goes.
  const hoop: Point[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI;
    hoop.push([0, rim - 0.03 + 0.225 * Math.sin(a), -0.2 * Math.cos(a)]);
  }
  tube(b, hoop, 0.0105, '#b98548', 6);
  tube(
    b,
    [
      [0, -0.006, -0.06],
      [0, -0.002, 0],
      [0, -0.006, 0.06],
    ],
    0.0145,
    '#8a5b2b',
    6
  );
  // Already inside: a cloth, a loaf, two leeks, apples.
  b.add(
    new THREE.CylinderGeometry(0.182, 0.17, 0.03, 16)
      .scale(0.72, 1, 1)
      .translate(0, rim - 0.062, 0),
    '#e8e0cc'
  );
  ball(b, [0.045, rim - 0.018, -0.07], [0.045, 0.036, 0.1], '#c98f4a');
  ball(b, [0.045, rim + 0.006, -0.07], [0.034, 0.02, 0.085], '#dba964');
  for (const [x, lean] of [
    [-0.05, 0.03],
    [-0.018, -0.015],
  ] as const) {
    b.beam([x, rim - 0.04, 0.02], [x + lean, rim + 0.075, 0.15], 0.021, '#e6ead0');
    b.beam([x + lean, rim + 0.075, 0.15], [x + lean * 1.8, rim + 0.15, 0.2], 0.03, '#4f8a43');
  }
  ball(b, [0.06, rim - 0.02, 0.075], [0.034, 0.033, 0.034], '#b8372f');
  ball(b, [0.02, rim - 0.022, 0.13], [0.033, 0.032, 0.033], '#c9803a');
  return named(b, 'market-basket');
}

/** A full paper bag with its top folded down. Its origin is where two hands hold it. */
export function paperBag(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  b.rolled([0.15, 0.17, 0.1], [0, -0.02, 0], '#cda873', 0.012, 0.12);
  b.rolled([0.146, 0.045, 0.062], [0, 0.083, 0], '#bf9760', 0.012);
  b.box([0.15, 0.03, 0.012], [0, 0.098, 0.034], '#d9b988');
  b.box([0.05, 0.05, 0.003], [0, -0.01, 0.0515], '#7c4a35');
  return named(b, 'market-paper-bag');
}

/** One of whatever the stall sells; the instance colours it. */
export function oneOfThem(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  ball(b, [0, 0, 0], [0.042, 0.038, 0.048], '#ffffff', 10);
  return named(b, 'market-one-of-them');
}

/** A dial scale, its pan toward -z of the stall's seller, whose side is -x. */
function dialScale(b: PlotGeometry, [x, y, z]: Point) {
  b.rolled([0.17, 0.05, 0.2], [x, y + 0.025, z], '#5a2b26', 0.012);
  b.rolled([0.06, 0.15, 0.17], [x + 0.03, y + 0.12, z], '#6d332c', 0.02);
  const face = (side: number) => {
    b.add(
      new THREE.CylinderGeometry(0.066, 0.066, 0.012, 20)
        .rotateZ(Math.PI / 2)
        .translate(x + 0.03 + side * 0.034, y + 0.135, z),
      '#f3ecd9'
    );
    b.box([0.004, 0.05, 0.006], [x + 0.03 + side * 0.042, y + 0.15, z], '#a3231d');
  };
  face(-1);
  face(1);
  b.box([0.02, 0.055, 0.02], [x + 0.03, y + 0.215, z], '#8d8f8a');
  b.add(
    new THREE.CylinderGeometry(0.125, 0.085, 0.032, 20).translate(x + 0.02, y + 0.255, z),
    '#c9c6bb'
  );
  b.add(
    new THREE.CylinderGeometry(0.112, 0.08, 0.004, 20).translate(x + 0.02, y + 0.272, z),
    '#9b998f'
  );
}

/** Scales, paper, string, a cloth and the two low boards, on and about the counters. */
export function counterThings(): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const top = COUNTER_TOP;
  for (const { id, x, seller } of MARKET_STALLS) {
    if (id === 'cheese') continue;
    // The seller faces +x, so what is on their left lies toward -z.
    const edge = x - 0.6;
    const at = (left: number) => seller[1] - left;
    dialScale(b, [edge, top, at(SCALE_LEFT)]);
    // Paper bags, flat, in a pile that slid a little.
    for (let i = 0; i < 5; i++)
      b.box(
        [0.15, 0.004, 0.2],
        [edge + 0.004 * i, top + 0.004 + i * 0.0045, at(-0.34 - 0.006 * i)],
        i % 2 ? '#c9a470' : '#d8b685',
        0.05 * i
      );
    b.add(
      new THREE.CylinderGeometry(0.032, 0.036, 0.07, 10).translate(edge, top + 0.035, at(-0.53)),
      '#d9cdb0'
    );
    b.box(
      [0.12, 0.014, 0.17],
      [edge - 0.01, top + 0.007, at(0.1)],
      id === 'bread' ? '#c4544a' : '#7f9dae',
      0.3
    );
  }
  // The cheesemonger's low board, on two brackets under the counter's own.
  const { x } = stallOf('cheese');
  const board = (side: 1 | -1, middle: number, long: number) => {
    const inner = x + side * 0.66;
    const outer = x + side * (0.66 + LOW_LEDGE.deep);
    const cx = (inner + outer) / 2;
    b.rolled([LOW_LEDGE.deep, 0.032, long], [cx, LOW_LEDGE.top - 0.016, middle], '#5f3d20', 0.008);
    b.box([0.03, 0.05, long], [outer - side * 0.02, LOW_LEDGE.top - 0.045, middle], '#4d3018');
    for (const e of [-1, 1])
      b.beam(
        [inner, LOW_LEDGE.top - 0.34, middle + e * (long / 2 - 0.09)],
        [outer - side * 0.06, LOW_LEDGE.top - 0.04, middle + e * (long / 2 - 0.09)],
        0.032,
        '#432913'
      );
  };
  board(-1, LOW_LEDGE.seller, 1.16);
  board(1, LOW_LEDGE.customer, 0.92);
  // On it: a slab, the cheese being cut, paper, the scale at a seated arm's reach.
  const work = LOW_LEDGE.top;
  const near = x - 0.66 - LOW_LEDGE.deep / 2;
  const mid = LOW_LEDGE.seller;
  b.rolled([0.24, 0.018, 0.34], [near, work + 0.009, mid - 0.06], '#d8d3c6', 0.006);
  b.add(
    new THREE.CylinderGeometry(0.085, 0.085, 0.075, 18, 1, false, 0.5, Math.PI * 1.55).translate(
      near,
      work + 0.055,
      mid - 0.13
    ),
    '#e8c04f'
  );
  b.add(
    new THREE.CylinderGeometry(0.087, 0.087, 0.01, 18, 1, false, 0.5, Math.PI * 1.55).translate(
      near,
      work + 0.096,
      mid - 0.13
    ),
    '#b98a2c'
  );
  b.box([0.05, 0.05, 0.09], [near + 0.02, work + 0.043, mid + 0.02], '#efd06c', 0.4);
  for (let i = 0; i < 4; i++)
    b.box(
      [0.2, 0.003, 0.22],
      [near, work + 0.003 + 0.0035 * i, mid + 0.3],
      i % 2 ? '#f2ede0' : '#e6dfcc',
      0.06 * i
    );
  dialScale(b, [near + 0.03, work, mid - 0.43]);
  const geometry = named(b, 'market-counter-things');
  geometry.translate(VILLAGE_X, 0, 0);
  geometry.computeBoundingSphere();
  return geometry;
}
const COUNTER_TOP = 0.93;
/** How far to the seller's left the scale stands; its pan, for what is laid on it. */
const SCALE_LEFT = 0.32;
export const panOf = ({ x, seller }: MarketStall): readonly [number, number, number] => [
  VILLAGE_X + x - 0.58,
  COUNTER_TOP + 0.31,
  seller[1] - SCALE_LEFT,
];

function named(b: PlotGeometry, name: string) {
  const geometry = b.finish({ keepIndices: true });
  geometry.name = name;
  return geometry;
}
