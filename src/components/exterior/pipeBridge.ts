/**
 * The bridge under the wheat pipes (art entry finYard): two trestles, a light lattice girder on
 * either side of the pipes, a cross-bar with a strap to each pipe every so often, and a
 * sheet-metal box with four sleeves where they go through the mill's wall.
 *
 * Four pipes ran 18 m through the air, straight as a ruler, and vanished into the wall. They
 * stay exactly where they were (`flow/spoutFan.ts`): their length times the grain.
 */
import * as THREE from 'three';
import { PIPE_BRIDGE, PIPE_BRIDGE_PAD } from '../../constants/pipeBridge';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { SPOUT_FAN } from '../flow/spoutFan';

const STEEL = '#3f6b5c';
const STEEL_LOW = '#365c50';
const ZINC = '#a2abad';
const PAD = '#8e8c84';

const { y, z, pitch } = SPOUT_FAN.intake;
const PIPES = [0, 1, 2, 3];
const UNDER = y - SPOUT_FAN.radius.intake;

/** The mill's own steel post beside the pipes: the middle of its outer face. */
const HALL_POST = { x: 40.68, z: 27.06 } as const;
/** The bearer between the two silos, a little before the girder's end. */
const BEARER_X = 61.7;

/** What each end rests on: a bracket on the hall's post, and a bearer from silo to silo. */
function carryEnds(g: PlotGeometry, top: number, bottom: number) {
  const { from, to, head, middleZ: mid } = PIPE_BRIDGE;
  const seat = bottom - 0.12;
  // Uprights and cross-pieces close the lattice.
  for (const x of [from + 0.34, to - 0.04]) {
    for (const side of [-1, 1])
      g.box([0.08, top - bottom, 0.09], [x, (top + bottom) / 2, mid + side * head], STEEL);
    for (const level of [top, bottom]) g.box([0.08, 0.08, 2 * head], [x, level, mid], STEEL_LOW);
  }
  // The hall: a plate bolted to the post, a seat across it, and a knee out to either girder.
  const { x: face, z: post } = HALL_POST;
  g.box([0.14, 0.14, 2 * head + 0.26], [face + 0.14, seat, mid], STEEL);
  g.box([0.5, 0.09, 0.09], [from + 0.22, seat, mid - head], STEEL_LOW);
  g.box([0.03, 1.45, 0.28], [face + 0.015, seat - 0.6, post], ZINC);
  for (const down of [0.4, 0.85, 1.22])
    for (const side of [-1, 1])
      g.box([0.03, 0.035, 0.035], [face + 0.04, seat - down, post + side * 0.1], '#6f7a7c');
  g.box([0.12, 0.09, 0.09], [face + 0.06, seat - 1.2, post], STEEL);
  for (const side of [-1, 1])
    g.beam(
      [face + 0.08, seat - 1.18, post],
      [face + 1.05, bottom - 0.05, mid + side * head],
      0.075,
      STEEL
    );
  // The silos: a plate against each shell, and the bearer let into both.
  const { silo } = SITE_LAYOUT.machineDimensions;
  const walls = SITE_LAYOUT.machines.silos
    .map(({ position: [x, , z] }) => ({ x, z, side: Math.sign(mid - z) }))
    .filter(({ z: at }) => Math.abs(at - mid) < silo[2] / 2 + 1.5)
    .map(({ x, z: at, side }) => {
      const deep = Math.sqrt((silo[2] / 2) ** 2 - (x - BEARER_X) ** 2);
      return { side, z: at + side * deep, yaw: Math.atan2(BEARER_X - x, side * deep) };
    });
  for (const { side, z: wall, yaw } of walls) {
    g.box([0.34, 0.62, 0.05], [BEARER_X, bottom - 0.3, wall], ZINC, yaw);
    g.beam(
      [BEARER_X, bottom - 0.55, wall],
      [BEARER_X, seat - 0.04, wall + side * 0.42],
      0.07,
      STEEL_LOW
    );
  }
  const [near, far] = [Math.min(...walls.map((w) => w.z)), Math.max(...walls.map((w) => w.z))];
  g.box([0.14, 0.14, far - near], [BEARER_X, seat, (near + far) / 2], STEEL);
}

export function addPipeBridge(g: PlotGeometry): void {
  const { from, to, trestles, foot, head, middleZ: mid } = PIPE_BRIDGE;
  const long = to - from;
  const bays = 18;
  const [top, bottom] = [UNDER - 0.13, UNDER - 0.62];
  for (const side of [-1, 1]) {
    const at = mid + side * head;
    for (const level of [top, bottom])
      g.box([long, 0.1, 0.07], [(from + to) / 2, level, at], STEEL);
    for (let i = 0; i < bays; i++) {
      const [a, b] = [from + (long * i) / bays, from + (long * (i + 1)) / bays];
      const up = i % 2 === 0;
      g.beam([a, up ? bottom : top, at], [b, up ? top : bottom, at], 0.045, STEEL_LOW);
    }
  }
  // A cross-bar under the pipes at every other joint, and a strap over each pipe on it.
  for (let i = 1; i < bays / 2; i++) {
    const x = from + (long * i) / (bays / 2);
    g.box([0.08, 0.09, 2 * head + 0.07], [x, UNDER - 0.045, mid], STEEL_LOW);
    for (const lane of PIPES)
      g.add(
        new THREE.CylinderGeometry(
          SPOUT_FAN.radius.intake + 0.012,
          SPOUT_FAN.radius.intake + 0.012,
          0.05,
          5,
          1,
          true,
          0,
          Math.PI
        )
          .rotateZ(Math.PI / 2)
          .translate(x, y, z + lane * pitch),
        ZINC
      );
  }
  for (const x of trestles) {
    const cap = bottom - 0.12;
    g.box([0.2, 0.14, 2 * head + 0.3], [x, cap, mid], STEEL);
    const legAt = (h: number) => foot + ((head - foot) * (h - 0.2)) / (cap - 0.2);
    for (const side of [-1, 1]) {
      g.box([2 * PIPE_BRIDGE_PAD, 0.2, 2 * PIPE_BRIDGE_PAD], [x, 0.1, mid + side * foot], PAD);
      g.box([0.3, 0.025, 0.3], [x, 0.21, mid + side * foot], ZINC);
      g.beam([x, 0.2, mid + side * foot], [x, cap, mid + side * head], 0.15, STEEL);
      // Black and yellow round the leg as high as a lorry's bumper: it stands in the yard's way.
      for (let i = 0; i < 4; i++)
        g.beam(
          [x, 0.24 + i * 0.26, mid + side * legAt(0.24 + i * 0.26)],
          [x, 0.5 + i * 0.26, mid + side * legAt(0.5 + i * 0.26)],
          0.166,
          i % 2 ? '#1d2122' : '#dba526'
        );
    }
    const levels = [0.5, 3.2, cap - 0.2];
    for (let i = 0; i < 2; i++) {
      const [lo, hi] = [levels[i], levels[i + 1]];
      for (const side of [-1, 1])
        g.beam(
          [x + side * 0.04, lo, mid - side * legAt(lo)],
          [x + side * 0.04, hi, mid + side * legAt(hi)],
          0.055,
          STEEL_LOW
        );
      g.box([0.08, 0.1, 2 * legAt(hi)], [x, hi, mid], STEEL_LOW);
    }
  }
  carryEnds(g, top, bottom);
  // Through the wall: a flashed box with its little roof, and a flanged sleeve to each pipe.
  const wide = 3 * pitch + 0.62;
  g.box([0.5, 0.62, wide], [from - 0.05, y, mid], ZINC);
  g.box([0.05, 0.78, wide + 0.16], [from - 0.04, y, mid], '#8b9497');
  g.add(
    new THREE.BoxGeometry(0.36, 0.03, wide + 0.2)
      .rotateZ(-0.3)
      .translate(from + 0.18, y + 0.37, mid),
    '#8b9497'
  );
  for (const lane of PIPES)
    for (const [r, deep, out] of [
      [0.15, 0.2, 0.28],
      [0.185, 0.03, 0.36],
    ])
      g.add(
        new THREE.CylinderGeometry(r, r, deep, 12, 1, r < 0.16)
          .rotateZ(Math.PI / 2)
          .translate(from + out, y, z + lane * pitch),
        r > 0.16 ? '#8b9497' : ZINC
      );
}
