/** The garage from inside: its walls, roof, floor, doors and fittings, and the pit (art entry D12). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GARAGE, garageCeiling } from '../../../constants/garageLayout';
import { MILL_LIVERY } from '../../../constants/millLivery';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { wheelParts } from '../../../utils/coachwork';
import { clearPane } from '../../exterior/clearGlass';
import { HALL_INSIDE_PAINT } from '../../infrastructure/hallMasonry';
import { strokedLetters } from '../../yardLife/plateLetters';
import {
  BayKit,
  cylinder,
  DAY,
  ENAMEL,
  LAMP,
  LIMEWASH,
  MATT,
  PAINT,
  SHADES,
  sheet,
  STEEL,
  WORK_LAMP,
} from './bayKit';

type V3 = readonly [number, number, number];
const G = GARAGE;
const { floor, side, back, front, head, pit } = G;
const { dado, line, limewash } = HALL_INSIDE_PAINT;
const IRON = '#46605a';
const RUBBER = '#1c2022';
const BARE = '#a9b2b0';
const TIMBER = '#a27c4c';
const YELLOW = '#e2a92c';
const RED = '#a8382a';
const DADO_TOP = 1.42;

/** Doors of the delivered building: one sheet across both doorways, taken out of it whole. */
export const DOOR_PLANE = { from: 5.095, to: 5.198 } as const;
/** Where the delivered model stands in the building's frame. */
export const BODY_OFFSET_Z = 0.519999981;
/** The delivered body without its painted doors. The reveals, tracks and lintel stay. */
export function withoutBayDoors(body: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = body.getAttribute('position');
  const count = body.index?.count ?? at.count;
  const keep: number[] = [];
  const corner = (i: number) => (body.index ? body.index.getX(i) : i);
  for (let i = 0; i < count; i += 3) {
    const three = [corner(i), corner(i + 1), corner(i + 2)];
    const inPlane = three.every((c) => {
      const z = at.getZ(c) + BODY_OFFSET_Z;
      return z > DOOR_PLANE.from && z < DOOR_PLANE.to;
    });
    if (!inPlane) keep.push(...three);
  }
  body.setIndex(keep);
  return body;
}

// ---- Walls, roof and floor ----

/** A length of wall from the ground to `top`: dado, line and limewash, facing left of its run. */
function wall(
  kit: BayKit,
  a: readonly [number, number],
  b: readonly [number, number],
  top: (u: number) => number
) {
  const run: V3 = [b[0] - a[0], 0, b[1] - a[1]];
  const n = Math.max(1, Math.round(Math.hypot(run[0], run[2]) / 0.6));
  const paint = kit.of(LIMEWASH);
  const band = (y0: number, y1: (u: number) => number, rows: number, colour: string) =>
    paint.add(
      sheet([a[0], y0, a[1]], run, [0, 1, 0], n, rows, (u) => y1(u) - y0),
      colour
    );
  band(floor, () => DADO_TOP, 3, dado);
  band(DADO_TOP, () => DADO_TOP + 0.05, 1, line);
  band(DADO_TOP + 0.05, top, 7, limewash);
}

function room(kit: BayKit) {
  const paint = kit.of(LIMEWASH);
  const { halfDoor } = G;
  const gable = (from: number, to: number) => (u: number) => garageCeiling(from + (to - from) * u);
  // Every wall faces the room.
  wall(kit, [-side, back], [0, back], gable(-side, 0));
  wall(kit, [0, back], [side, back], gable(0, side));
  wall(kit, [-side, front], [-side, back], () => garageCeiling(side));
  wall(kit, [side, back], [side, front], () => garageCeiling(side));
  for (const [from, to] of [
    [side, G.open + halfDoor],
    [G.open - halfDoor, G.shut + halfDoor],
    [G.shut - halfDoor, -side],
  ] as const) {
    wall(kit, [from, front], [to, front], () => head);
    // The wall's own thickness, to the delivered reveal.
    for (const [x, out] of [
      [from, 1],
      [to, -1],
    ] as const)
      if (Math.abs(x) < side - 0.1)
        paint.add(
          sheet(
            out > 0 ? [x, floor, 5.12] : [x, floor, front],
            [0, 0, out > 0 ? front - 5.12 : 5.12 - front],
            [0, head - floor, 0],
            1,
            4
          ),
          limewash
        );
  }
  for (const [from, to] of [
    [side, 0],
    [0, -side],
  ] as const)
    paint.add(
      sheet(
        [from, head, front],
        [to - from, 0, 0],
        [0, 1, 0],
        10,
        2,
        (u) => gable(from, to)(u) - head
      ),
      limewash
    );
  for (const x of [G.open, G.shut])
    paint.add(
      sheet([x - halfDoor, head, front], [2 * halfDoor, 0, 0], [0, 0, 0.17], 5, 1).rotateX(0),
      '#b9b3a4'
    );
  // Boards under the slates, and the iron that carries them.
  for (const s of [-1, 1]) {
    const eave = garageCeiling(side);
    const ridge = garageCeiling(0);
    paint.add(
      s > 0
        ? sheet([0, ridge, front], [0, 0, back - front], [side, eave - ridge, 0], 14, 8)
        : sheet([0, ridge, back], [0, 0, front - back], [-side, eave - ridge, 0], 14, 8),
      '#c9c2ae'
    );
    for (const x of [1.45, 2.9, 4.35, 5.6])
      kit.of(MATT).box([0.09, 0.13, front - back], [s * x, garageCeiling(x) - 0.075, 0], '#8c7a5c');
  }
  const iron = kit.of(PAINT);
  const tilt = Math.atan(0.1003);
  for (const z of [-4.78, -3.12, 1.0, 4.78])
    for (const s of [-1, 1]) {
      iron.box([0.16, garageCeiling(side) - floor, 0.05], [s * (side - 0.1), 2.9, z - 0.07], IRON);
      iron.box([0.16, garageCeiling(side) - floor, 0.05], [s * (side - 0.1), 2.9, z + 0.07], IRON);
      iron.box([0.05, garageCeiling(side) - floor, 0.14], [s * (side - 0.03), 2.9, z], IRON);
      iron.box([0.34, 0.05, 0.3], [s * (side - 0.17), floor + 0.025, z], IRON);
      iron.add(
        new THREE.BoxGeometry(side + 0.03, 0.2, 0.12)
          .rotateZ(-s * tilt)
          .translate((s * side) / 2, garageCeiling(side / 2) - 0.24, z),
        IRON
      );
      // The corbel under the crane's rail.
      iron.box([0.42, 0.1, 0.16], [s * (side - 0.28), 4.44, z], IRON);
      iron.beam([s * (side - 0.12), 4.0, z], [s * (side - 0.42), 4.42, z], 0.08, IRON);
    }
  for (const s of [-1, 1]) {
    iron.box([0.16, 0.2, front - back - 0.1], [s * RAIL_X, 4.59, 0], IRON);
    kit.of(STEEL).box([0.06, 0.05, front - back - 0.12], [s * RAIL_X, 4.715, 0], BARE);
    // The windows the yard sees from outside, with the day in them.
    const x = s * (side - 0.012);
    const pane = sheet(
      s > 0 ? [x, 2.45, -2.8] : [x, 2.45, 0.6],
      [0, 0, s > 0 ? 3.4 : -3.4],
      [0, 1.5, 0],
      4,
      2
    );
    kit.of(DAY).add(pane, '#b9c7cc');
    const frame = kit.of(PAINT);
    for (const y of [2.42, 3.2, 3.98]) frame.box([0.07, 0.06, 3.52], [x - s * 0.02, y, -1.1], IRON);
    for (const z of [-2.83, -1.95, -1.1, -0.25, 0.63])
      frame.box([0.07, 1.6, z < -2.8 || z > 0.6 ? 0.07 : 0.035], [x - s * 0.02, 3.2, z], IRON);
    kit.of(LIMEWASH).box([0.16, 0.05, 3.6], [x - s * 0.07, 2.37, -1.1], '#cfc8b6');
  }
}
/** The crane's rail, along each side wall. */
export const RAIL_X = 5.62;
export const RAIL_TOP = 4.74;

/** Even steps from a to b with these edges among them. */
function steps(a: number, b: number, size: number, edges: readonly number[]) {
  const stops = [a, ...edges.filter((e) => e > a && e < b), b].sort((p, q) => p - q);
  const all: number[] = [a];
  for (let i = 1; i < stops.length; i += 1) {
    const n = Math.max(1, Math.round((stops[i] - stops[i - 1]) / size));
    for (let k = 1; k <= n; k += 1) all.push(stops[i - 1] + ((stops[i] - stops[i - 1]) * k) / n);
  }
  return all;
}

/** Oil that has been walked on: middle, reach, how dark. */
const STAINS: readonly (readonly [number, number, number, number])[] = [
  [2.3, 1.7, 0.75, 0.42],
  [1.2, -2.2, 0.8, 0.3],
  [-3.9, -2.6, 0.95, 0.3],
  [4.6, 1.4, 0.6, 0.4],
  [-1.2, 1.4, 0.7, 0.16],
  [2.0, 4.4, 0.8, 0.2],
  [-3.2, 2.4, 1.1, 0.14],
];
function slab(kit: BayKit) {
  const xs = steps(-side, side, 0.24, [pit.x - pit.half, pit.x + pit.half, -0.6]);
  const zs = steps(back, 5.15, 0.24, [pit.from, pit.to]);
  const positions: number[] = [];
  const index: number[] = [];
  for (const z of zs) for (const x of xs) positions.push(x, floor, z);
  for (let j = 0; j + 1 < zs.length; j += 1)
    for (let i = 0; i + 1 < xs.length; i += 1) {
      const [x, z] = [(xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2];
      if (Math.abs(x - pit.x) < pit.half && z > pit.from && z < pit.to) continue;
      const a = j * xs.length + i;
      index.push(a, a + xs.length, a + 1, a + 1, a + xs.length, a + xs.length + 1);
    }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  g.computeVertexNormals();
  kit.of(MATT).add(g, '#8f8c82');
  const paint = g.getAttribute('color');
  for (let i = 0; i < paint.count; i += 1) {
    const [x, z] = [positions[i * 3], positions[i * 3 + 2]];
    let tone = 1;
    for (const [sx, sz, reach, dark] of STAINS) {
      const wobble = 1 + 0.28 * Math.sin(3 * Math.atan2(z - sz, x - sx) + sx * 5);
      tone *=
        1 - dark * Math.exp(-(((x - sx) ** 2 + (z - sz) ** 2) / (reach * wobble * 0.62) ** 2));
    }
    // The way in is worn pale.
    tone *= 1 + 0.12 * Math.exp(-(((x - 1.6) / 0.7) ** 2)) * Math.min(1, Math.max(0, z / 3));
    paint.setXYZ(i, paint.getX(i) * tone, paint.getY(i) * tone, paint.getZ(i) * tone);
  }
  const dark = kit.of(MATT);
  // The slab's joints, laid a hair over it.
  for (const x of [-2.6]) dark.box([0.018, 0.003, 9.9], [x, floor + 0.001, 0], '#4c4a44');
  for (const z of [0.6]) {
    for (const [a, b] of [
      [-side + 0.05, pit.x - pit.half - 0.07],
      [pit.x + pit.half + 0.07, side - 0.05],
    ] as const)
      dark.box([b - a, 0.003, 0.018], [(a + b) / 2, floor + 0.001, z], '#4c4a44');
  }
  // A worn line round the lorry's bay.
  const worn = kit.of(PAINT);
  for (let i = 0; i < 15; i += 1) {
    const z = -4.3 + i * 0.6;
    if (i % 7 === 5) continue;
    worn.box([0.09, 0.003, 0.5 + 0.08 * Math.sin(i * 5.1)], [0.08, floor + 0.002, z], '#cfa23a');
  }
  // The door's track across both thresholds.
  for (const x of [G.open, G.shut]) {
    kit.of(STEEL).box([4, 0.016, 0.1], [x, floor + 0.006, 5.03], '#7d8583');
    dark.box([3.98, 0.004, 0.022], [x, floor + 0.0155, 5.03], '#15191a');
  }
  // The pit's iron rim, and its striped end before the lorry.
  const rim = kit.of(PAINT);
  const long = pit.to - pit.from;
  for (const s of [-1, 1])
    rim.box(
      [0.07, 0.03, long + 0.14],
      [pit.x + s * (pit.half + 0.035), floor + 0.012, pit.from + long / 2],
      '#5f6765'
    );
  rim.box([2 * pit.half, 0.03, 0.07], [pit.x, floor + 0.012, pit.from - 0.035], '#5f6765');
  for (let i = 0; i < 8; i += 1)
    rim.box(
      [(2 * pit.half + 0.14) / 8, 0.034, 0.17],
      [
        pit.x - pit.half - 0.07 + ((i + 0.5) * (2 * pit.half + 0.14)) / 8,
        floor + 0.014,
        pit.to + 0.085,
      ],
      i % 2 ? RUBBER : YELLOW
    );
  for (const s of [-1, 1])
    for (let i = 0; i < 7; i += 1)
      rim.box(
        [0.11, 0.034, 0.2],
        [pit.x + s * (pit.half + 0.125), floor + 0.014, pit.to + 0.07 - i * 0.2],
        i % 2 ? RUBBER : YELLOW
      );
}

// ---- Doors ----

const LEAF = 1.0;
const DOOR_TOP = head - 0.03;
const GLAZED_FROM = 1.62;
/** One leaf of a folding door, its hinge at x 0, reaching to +x, its outer face to +z. */
function leaf(kit: BayKit, place: THREE.Matrix4, glass: THREE.BufferGeometry[]) {
  const own = new PlotGeometry();
  const { green, greenDeep } = MILL_LIVERY;
  const w = LEAF - 0.012;
  const foot = floor + 0.03;
  const tall = DOOR_TOP - foot;
  for (const x of [0.055, w - 0.055]) own.box([0.11, tall, 0.06], [x, foot + tall / 2, 0], green);
  for (const [y, h] of [
    [foot + 0.11, 0.22],
    [GLAZED_FROM - 0.09, 0.18],
    [DOOR_TOP - 0.07, 0.14],
  ])
    own.box([w - 0.22, h, 0.056], [w / 2, y, 0], green);
  // Boards below, let in between the rails, with a brace across them.
  const low = foot + 0.22;
  const high = GLAZED_FROM - 0.18;
  for (let i = 0; i < 6; i += 1)
    own.box(
      [(w - 0.22) / 6 - 0.008, high - low, 0.026],
      [0.11 + ((i + 0.5) * (w - 0.22)) / 6, (low + high) / 2, 0],
      green
    );
  own.box([w - 0.22, high - low, 0.012], [w / 2, (low + high) / 2, 0], greenDeep);
  // Glazing bars: three panes across, five up.
  const bottom = GLAZED_FROM;
  const top = DOOR_TOP - 0.14;
  for (const u of [1 / 3, 2 / 3])
    own.box([0.028, top - bottom, 0.036], [0.11 + (w - 0.22) * u, (bottom + top) / 2, 0], green);
  for (let i = 1; i < 5; i += 1)
    own.box([w - 0.22, 0.028, 0.036], [w / 2, bottom + ((top - bottom) * i) / 5, 0], green);
  const paint = own.finish({ keepIndices: true }).applyMatrix4(place);
  const colours = paint.getAttribute('color').array;
  const joinery = kit.of(PAINT);
  joinery.add(paint, green);
  // `add` paints a whole shape: give this one its own colours back.
  (paint.getAttribute('color').array as Float32Array).set(colours);
  const iron = new PlotGeometry();
  for (const y of [0.5, 1.5, 3.0, 4.6]) iron.box([0.24, 0.05, 0.012], [0.12, y, 0.036], '#1f2a2a');
  iron.box([0.03, 0.2, 0.05], [w - 0.055, 1.12, 0.055], '#1f2a2a');
  const straps = iron.finish({ keepIndices: true }).applyMatrix4(place);
  kit.of(PAINT).add(straps, '#1f2a2a');
  const pane = clearPane(w - 0.22, top - bottom, { dust: 0.7, streak: [], edge: 0 });
  glass.push(pane.translate(w / 2, bottom, 0).applyMatrix4(place));
}
const place = new THREE.Matrix4();
const turn = new THREE.Matrix4();
const mirror = new THREE.Matrix4().makeRotationY(Math.PI);

function doors(kit: BayKit, glass: THREE.BufferGeometry[]) {
  // The shut door: four leaves in one plane.
  for (let i = 0; i < 4; i += 1)
    leaf(kit, place.makeTranslation(G.shut - 2 + i * LEAF + 0.006, 0, 5.05).clone(), glass);
  // The open one: a pair folded back at each side, standing into the room.
  for (const s of [-1, 1]) {
    const jamb = G.open + s * (G.halfDoor - 0.05);
    // Not quite square, and not quite the same.
    const lean = s > 0 ? 0.05 : 0.09;
    turn.makeRotationY(Math.PI / 2 + (s > 0 ? lean : -lean));
    leaf(kit, place.makeTranslation(jamb, 0, 5.0).multiply(turn).clone(), glass);
    turn.multiply(mirror);
    const reach = LEAF - 0.02;
    leaf(
      kit,
      place
        .makeTranslation(
          jamb - s * (0.085 + reach * Math.sin(lean)),
          0,
          5.0 - reach * Math.cos(lean)
        )
        .multiply(
          new THREE.Matrix4().makeRotationY(-Math.PI / 2 - (s > 0 ? -lean * 0.4 : lean * 0.4))
        )
        .clone(),
      glass
    );
  }
  // The rail they hang from, and the bracket of the old hood lamp over each doorway.
  for (const x of [G.open, G.shut])
    kit.of(PAINT).box([4, 0.05, 0.12], [x, head - 0.012, 5.05], '#39403f');
}

// ---- Fittings ----

/** A wheel off the lorry, flat on the ground or leaning; `at` is its middle. */
function wheel(kit: BayKit, place: THREE.Matrix4, disc: string) {
  const parts = wheelParts(0.52, 0.3, 26);
  for (const g of parts.tyre) kit.of(MATT).add(g.applyMatrix4(place), RUBBER);
  for (const g of parts.disc) kit.of(PAINT).add(g.applyMatrix4(place), disc);
  for (const g of parts.bright) kit.of(STEEL).add(g.applyMatrix4(place), BARE);
}

function toolChest(kit: BayKit) {
  const { x, z, yaw } = G.chest;
  const own = new PlotGeometry();
  const bright = new PlotGeometry();
  own.rolled([0.68, 0.72, 0.46], [0, 0.5, 0], RED, 0.02);
  own.rolled([0.66, 0.3, 0.4], [0, 1.02, -0.02], RED, 0.02);
  for (let i = 0; i < 4; i += 1) {
    own.box([0.62, 0.006, 0.01], [0, 0.31 + i * 0.16, 0.232], '#4d1712');
    bright.box([0.5, 0.022, 0.026], [0, 0.4 + i * 0.16 - 0.03, 0.242], BARE);
  }
  for (const y of [0.97, 1.09]) bright.box([0.46, 0.018, 0.022], [0, y, 0.187], BARE);
  // The lid stands up, its tools in the tray.
  own.add(new THREE.BoxGeometry(0.66, 0.38, 0.02).rotateX(-0.32).translate(0, 1.36, -0.27), RED);
  own.box([0.62, 0.01, 0.36], [0, 1.176, -0.02], '#2a2f30');
  for (let i = 0; i < 7; i += 1)
    bright.box(
      [0.022, 0.016, 0.16 + 0.02 * (i % 3)],
      [-0.25 + i * 0.08, 1.19, -0.02],
      BARE,
      0.1 * (i % 2)
    );
  for (const cx of [-0.27, 0.27])
    for (const cz of [-0.17, 0.17])
      own.add(cylinder(0.055, 0.04, 'x', [cx, 0.085, cz], 12), RUBBER);
  const turned = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  addPainted(kit.of(ENAMEL), own, turned);
  addPainted(kit.of(STEEL), bright, turned);
}
/** Puts a finished little assembly, with its own colours, into a larger one. */
export function addPainted(into: PlotGeometry, own: PlotGeometry, at: THREE.Matrix4) {
  into.parts.push(own.finish({ keepIndices: true }).applyMatrix4(at));
}

function fittings(kit: BayKit) {
  const paint = kit.of(PAINT);
  const matt = kit.of(MATT);
  const steel = kit.of(STEEL);
  // Enamel shades on their rods.
  for (const [x, y, z] of SHADES) {
    const up = garageCeiling(x) - 0.03;
    paint.beam([x, y + 0.1, z], [x, up, z], 0.022, '#2b3331');
    const dome = new THREE.LatheGeometry(
      [
        [0.24, -0.02],
        [0.225, 0.03],
        [0.15, 0.09],
        [0.06, 0.125],
        [0.045, 0.17],
        [0.001, 0.17],
      ].map(([r, h]) => new THREE.Vector2(r, h)),
      18
    );
    kit.of(ENAMEL).add(dome.translate(x, y, z), MILL_LIVERY.greenDeep);
    kit
      .of(LAMP)
      .add(
        new THREE.CircleGeometry(0.215, 18).rotateX(Math.PI / 2).translate(x, y - 0.005, z),
        '#ffe2b0'
      );
  }
  // A lamp on a stand for whoever is at the wheel.
  const { x: lx, y: ly, z: lz } = WORK_LAMP;
  for (let i = 0; i < 3; i += 1) {
    const a = 0.5 + (i * Math.PI * 2) / 3;
    paint.beam(
      [lx, 0.62, lz],
      [lx + 0.4 * Math.cos(a), floor, lz + 0.4 * Math.sin(a)],
      0.024,
      YELLOW
    );
  }
  paint.beam([lx, 0.5, lz], [lx, ly - 0.12, lz], 0.03, YELLOW);
  paint.beam([lx - 0.16, ly - 0.12, lz - 0.16], [lx + 0.16, ly - 0.12, lz + 0.16], 0.026, YELLOW);
  for (const s of [-1, 1]) {
    const headAt = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(0.32, Math.PI * 0.5 + 0.35 - s * 0.12, 0, 'YXZ'))
      .setPosition(lx + s * 0.14, ly, lz + s * 0.14);
    const own = new PlotGeometry();
    own.rolled([0.2, 0.15, 0.08], [0, 0, -0.03], '#33393a', 0.02);
    // Its yoke: an arm up each side from the bar, and a hinge.
    for (const e of [-1, 1]) own.box([0.012, 0.15, 0.03], [e * 0.108, -0.06, -0.03], YELLOW);
    own.box([0.23, 0.014, 0.03], [0, -0.128, -0.03], YELLOW);
    addPainted(paint, own, headAt);
    kit
      .of(LAMP)
      .add(
        new THREE.PlaneGeometry(0.17, 0.12).translate(0, 0, 0.0115).applyMatrix4(headAt),
        '#fff0d0'
      );
  }
  toolChest(kit);
  // Wheels off: two flat behind the pier, one leaning on it, two along the right wall.
  const flat = (y: number, x: number, z: number, yaw: number) =>
    new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(0, yaw, Math.PI / 2, 'YXZ'))
      .setPosition(x, y, z);
  const { x: wx, z: wz } = G.wheels;
  wheel(kit, flat(floor + 0.16, wx, wz, 0.4), '#b9b4a6');
  wheel(kit, flat(floor + 0.47, wx + 0.05, wz - 0.03, 1.7), '#b9b4a6');
  wheel(
    kit,
    new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(0.24, -Math.PI / 2 - 0.12, 0, 'YXZ'))
      .setPosition(0.52, floor + 0.51, 4.62),
    '#b9b4a6'
  );
  for (const z of [2.3, 3.25])
    wheel(
      kit,
      new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler(0, Math.PI + 0.06 * z, 0.16, 'YXZ'))
        .setPosition(5.6, floor + 0.52, z),
      '#b9b4a6'
    );
  // The bench along the right wall, its vice, and the tools on their board.
  matt.box([0.66, 0.07, 5.0], [5.58, 0.9, -1.75], TIMBER);
  for (const z of [-4.1, -1.75, 0.6]) {
    paint.box([0.5, 0.84, 0.09], [5.6, 0.45, z], IRON);
  }
  matt.box([0.5, 0.05, 4.7], [5.6, 0.3, -1.75], '#7f6038');
  for (const [z, c, w] of [
    [-3.6, '#5f7480', 0.42],
    [-2.8, '#8d3d2c', 0.34],
    [-1.0, '#6b6f58', 0.5],
    [0.0, '#5f7480', 0.36],
  ] as const)
    paint.rolled([0.34, 0.26, w], [5.6, 0.455, z], c, 0.02);
  paint.box([0.14, 0.16, 0.12], [5.4, 1.0, 0.35], '#33586b');
  steel.box([0.09, 0.07, 0.2], [5.32, 1.12, 0.35], BARE);
  steel.beam([5.2, 1.08, 0.23], [5.2, 1.08, 0.47], 0.018, BARE);
  matt.box([0.03, 0.92, 3.3], [side - 0.02, 1.86, -1.1], '#c8b98e');
  for (let i = 0; i < 13; i += 1) {
    const z = -2.55 + i * 0.24;
    const long = 0.42 - 0.02 * i;
    steel.box([0.012, long, 0.026], [side - 0.045, 2.16 - long / 2, z], BARE);
    steel.box([0.014, 0.05, 0.062], [side - 0.045, 2.16, z], BARE);
    steel.box([0.014, 0.045, 0.055], [side - 0.045, 2.16 - long, z], BARE);
  }
  // Racking on the back wall, with parts and tins.
  const x0 = -5.55;
  const x1 = -2.55;
  for (const x of [x0, (x0 + x1) / 2, x1])
    for (const z of [-4.88, -4.46]) paint.box([0.05, 2.5, 0.05], [x, 1.28, z], '#3f6a86');
  for (const [j, y] of [0.22, 0.86, 1.5, 2.14].entries()) {
    paint.box([x1 - x0 + 0.05, 0.05, 0.48], [(x0 + x1) / 2, y, -4.67], '#d8862c');
    let x = x0 + 0.12;
    for (let i = 0; x < x1 - 0.3; i += 1) {
      const pick = (i * 7 + j * 5) % 11;
      const w = 0.2 + 0.05 * (pick % 5);
      const h = 0.18 + 0.045 * ((pick * 3) % 6);
      const colour = ['#b08d5c', '#9d7a4a', '#7d8a8c', '#a8382a', '#c9b88a', '#4b6d7e'][pick % 6];
      if (pick === 4 || pick === 9) {
        for (const k of [0, 1])
          paint.add(cylinder(0.08, 0.22, 'y', [x + 0.09 + k * 0.18, y + 0.135, -4.6], 12), colour);
        x += 0.42;
        continue;
      }
      if (pick !== 7)
        matt.rolled([w, h, 0.34], [x + w / 2, y + 0.025 + h / 2, -4.65], colour, 0.012);
      x += w + 0.05;
    }
  }
  // Oil, in drums on their sides, and a trolley jack by the lorry's nose.
  for (const x of [2.1, 2.86]) {
    paint.add(cylinder(0.29, 0.86, 'z', [x, 0.62, -4.38], 20), x < 2.5 ? '#2f6a54' : '#33586b');
    for (const z of [-4.8, -4.52, -4.24, -3.96])
      paint.add(new THREE.TorusGeometry(0.292, 0.012, 5, 20).translate(x, 0.62, z), '#28393c');
    steel.box([0.04, 0.07, 0.07], [x, 0.42, -3.92], BARE);
  }
  for (const z of [-4.72, -4.06]) matt.box([1.6, 0.12, 0.12], [2.48, 0.31, z], '#6f5332');
  for (const x of [1.76, 2.48, 3.2]) matt.box([0.1, 0.25, 0.86], [x, 0.155, -4.39], '#6f5332');
  const jack = new PlotGeometry();
  for (const s of [-1, 1]) jack.box([0.05, 0.13, 0.78], [s * 0.15, 0.13, 0], RED);
  jack.box([0.3, 0.07, 0.3], [0, 0.13, -0.18], RED);
  jack.beam([0, 0.16, -0.05], [0, 0.3, 0.3], 0.07, '#33393a');
  jack.add(cylinder(0.06, 0.03, 'y', [0, 0.33, 0.31], 14), '#33393a');
  jack.beam([0, 0.16, -0.34], [0.02, 1.02, -0.72], 0.03, YELLOW);
  jack.box([0.2, 0.03, 0.03], [0.02, 1.02, -0.72], RUBBER);
  for (const s of [-1, 1])
    for (const z of [-0.3, 0.33])
      jack.add(cylinder(0.055, 0.05, 'x', [s * 0.2, 0.085, z], 12), RUBBER);
  addPainted(paint, jack, new THREE.Matrix4().makeRotationY(2.5).setPosition(2.08, 0, 3.62));
  // A tray under the open hub, with the nuts in it.
  steel.add(cylinder(0.24, 0.05, 'y', [2.46, floor + 0.03, 1.42], 20), '#6d7674');
  matt.add(cylinder(0.215, 0.006, 'y', [2.46, floor + 0.056, 1.42], 20), '#14181a');
  // The cradle and the stand the engine goes between.
  for (const s of [-1, 1]) {
    const { x: cx, z: cz, top } = G.cradle;
    matt.box(
      [0.16, top - 0.14 - floor, 0.8],
      [cx + s * 0.42, floor + (top - 0.14 - floor) / 2, cz],
      '#6f5332'
    );
    const { x: sx, z: sz, top: st } = G.stand;
    paint.box([0.07, 0.07, 0.62], [sx + s * 0.4, st - 0.035, sz], YELLOW);
    for (const t of [-1, 1]) {
      paint.beam(
        [sx + s * 0.4, st - 0.04, sz + t * 0.26],
        [sx + s * 0.52, 0.12, sz + t * 0.33],
        0.05,
        YELLOW
      );
      matt.add(cylinder(0.06, 0.045, 'x', [sx + s * 0.52, 0.09, sz + t * 0.33], 12), RUBBER);
    }
  }
  for (const s of [-1, 1]) {
    matt.box([1.2, 0.14, 0.15], [G.cradle.x, G.cradle.top - 0.07, G.cradle.z + s * 0.2], TIMBER);
    paint.box([1.04, 0.05, 0.05], [G.stand.x, 0.24, G.stand.z + s * 0.31], YELLOW);
  }
  // Tyres stood on a rack along the left wall: they are what the shut door's panes look in on.
  for (const y of [2.62, 3.62]) {
    for (const z of [1.02, 2.7, 4.38]) paint.box([0.5, 0.05, 0.06], [-5.66, y - 0.03, z], IRON);
    for (const x of [-5.52, -5.84]) paint.box([0.05, 0.05, 3.5], [x, y, 2.7], '#d8862c');
    for (let i = 0; i < 7; i += 1) {
      if ((i * 5 + Math.round(y)) % 7 === 3) continue;
      const lean = 0.07 * Math.sin(i * 2.1 + y);
      matt.add(
        new THREE.TorusGeometry(0.31, 0.105, 6, 14)
          .rotateY(lean)
          .translate(-5.68, y + 0.42, 1.27 + i * 0.47),
        i % 3 ? RUBBER : '#23282a'
      );
    }
  }
  for (const z of [1.02, 2.7, 4.38]) paint.box([0.06, 4.0, 0.06], [-5.88, 2.03, z], IRON);
  // Painted on the back wall, as high as a man can reach from a ladder.
  const letter = (words: string, height: number, x: number, y: number) =>
    kit
      .of(LIMEWASH)
      .add(strokedLetters(words, height, 0.8).translate(x, y, back + 0.006), '#2f5d53');
  letter('BAY 1', 0.34, 3.45, 3.86);
  // Between the hoist's rope, as it stands at the cradle, and the pendant's cable, from the yard.
  letter('BAY 2', 0.34, -3.14, 3.86);
  // An extinguisher and a bucket of sand on the pier.
  paint.add(cylinder(0.08, 0.44, 'y', [0.45, 1.02, front - 0.12], 14), '#b3261c');
  matt.add(cylinder(0.03, 0.09, 'y', [0.45, 1.28, front - 0.12], 8), RUBBER);
}

export interface GarageRoomShape {
  /** What closes the building: seen from anywhere the doorway is. */
  readonly shell: THREE.BufferGeometry;
  readonly fittings: THREE.BufferGeometry;
  readonly glass: THREE.BufferGeometry[];
}
export function buildGarageRoom(): GarageRoomShape {
  const shell = new BayKit();
  const glass: THREE.BufferGeometry[] = [];
  room(shell);
  slab(shell);
  doors(shell, glass);
  const inside = new BayKit();
  fittings(inside);
  return { shell: shell.done('garage-shell'), fittings: inside.done('garage-fittings'), glass };
}

// ---- The pit ----

/** Its lamps stand in the side walls, this far down and this far along. */
const PIT_LAMP_Y = -0.42;
const PIT_LAMPS = [3.55, 2.0, 0.45, -1.1] as const;
/** White tiles gone grey, a duckboard, and the lamps' light on them: painted, for it never changes. */
export function buildPit(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const { x, half, from, to, depth } = pit;
  const paint = (g: THREE.BufferGeometry, tone: string, lit = true) => {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = new THREE.Color();
    const values = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 1) {
      let light = 0.1;
      for (const z of PIT_LAMPS)
        for (const s of [-1, 1]) {
          const d = [x + s * half - p.getX(i), PIT_LAMP_Y - p.getY(i), z - p.getZ(i)];
          const d2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
          const facing =
            (d[0] * n.getX(i) + d[1] * n.getY(i) + d[2] * n.getZ(i)) / Math.sqrt(d2 || 1);
          light += (0.26 * Math.max(0, facing * 0.7 + 0.3)) / (d2 + 0.24);
        }
      const row = p.getY(i) < -depth + 0.4 ? 0.62 : 1;
      c.set(tone);
      if (lit) c.multiplyScalar(light * row).multiply(WARM);
      c.toArray(values, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(values, 3));
    parts.push(g);
  };
  const tile = '#c8c9bd';
  const top = floor;
  const down: V3 = [0, -depth - top, 0];
  const n = 26;
  // Each faces into the pit.
  paint(sheet([x - half, top, from], [0, 0, to - from], down, n, 10), tile);
  paint(sheet([x + half, top, to], [0, 0, from - to], down, n, 10), tile);
  paint(sheet([x + half, top, from], [-2 * half, 0, 0], down, 5, 10), tile);
  paint(sheet([x - half, top, to], [2 * half, 0, 0], down, 5, 10), tile);
  paint(sheet([x - half, -depth, to], [2 * half, 0, 0], [0, 0, from - to], 5, n), '#5c5b54');
  for (let i = 0; i < 4; i += 1)
    paint(
      new THREE.BoxGeometry(0.13, 0.04, to - from - 0.5).translate(
        x - 0.3 + i * 0.2,
        -depth + 0.08,
        (from + to) / 2
      ),
      '#8a6c45'
    );
  for (const z of PIT_LAMPS)
    for (const s of [-1, 1])
      paint(
        new THREE.PlaneGeometry(0.62, 0.11)
          .rotateY((-s * Math.PI) / 2)
          .translate(x + s * (half - 0.004), PIT_LAMP_Y, z),
        '#ffe9c2',
        false
      );
  const whole = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  if (!whole) throw new Error('Could not join the pit');
  parts.forEach((g) => g.dispose());
  whole.name = 'garage-pit';
  whole.computeBoundingSphere();
  return whole;
}
const WARM = new THREE.Color(1, 0.86, 0.66);
