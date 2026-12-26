/**
 * THE SACK-CLOSING BENCH at the east end of the packing pad (`endFloor`).
 *
 * It was plain cylinders and boxes on a table. The things are the same: rolls
 * of film, stock on the shelf below, and the head that sews a sack shut, each
 * made so that a stranger can name it. The table's top and its four legs are
 * where they were: the sack that is being sampled lies on it (`SAMPLED_SACK`),
 * and the walker's block goes round it. All of it joins the packing pad's mesh.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import {
  bar,
  bentBar,
  lathe,
  openBox,
  place,
  rolled,
  steady,
  turned,
  type V3,
} from '../facilities/roomCraft';

const DARK = '#2d3740';
const STEEL = '#9ca8ae';
const BRIGHT = '#aab3b6';
const CREAM = '#dcd5c2';
const BOARD = '#a9835a';
const BOARD_INSIDE = '#7b5c3c';
const TAPE = '#c9ae83';
const PAPER = '#eee9da';
const INK = '#4c4a45';
const FILM = ['#cdd7da', '#dbe2e3', '#c3ced2'];
const CORE = '#8c6a47';
const HOLE = '#231c16';
const THREAD = '#efe8d6';
const BLACK = '#1b1e20';

/** Top of the table over the pad. */
export const BENCH_TOP = 0.9775;

type Put = (geometry: THREE.BufferGeometry, colour: string) => void;

function table(put: Put) {
  for (const x of [-0.46, 0.46])
    for (const z of [-0.34, 0.34]) {
      put(rolled([0.048, 0.93, 0.048], [x, 0.465, z], 0.006), DARK);
      put(rolled([0.1, 0.012, 0.1], [x, 0.006, z], 0.004), DARK);
    }
  for (const z of [-0.34, 0.34]) put(rolled([0.87, 0.06, 0.028], [0, 0.89, z], 0.004), DARK);
  for (const x of [-0.46, 0.46]) put(rolled([0.028, 0.06, 0.63], [x, 0.89, 0], 0.004), DARK);
  // A pressed tray for a shelf, its lip turned up all round.
  put(rolled([0.96, 0.02, 0.72], [0, 0.245, 0], 0.004), STEEL);
  for (const z of [-0.355, 0.355]) put(rolled([0.96, 0.035, 0.012], [0, 0.262, z], 0.003), STEEL);
  // The top: a sheet folded down over its edges, and turned up along the back.
  put(rolled([1.04, 0.05, 0.78], [0, BENCH_TOP - 0.025, 0], 0.009), BRIGHT);
  put(rolled([1.04, 0.05, 0.014], [0, BENCH_TOP + 0.022, -0.383], 0.005), BRIGHT);
  // A shallow drawer under the front edge.
  put(rolled([0.4, 0.088, 0.02], [0.2, 0.876, 0.362], 0.005), CREAM);
  put(bar([0.12, 0.876, 0.39], [0.28, 0.876, 0.39], 0.006, 6), STEEL);
  for (const x of [0.13, 0.27]) put(bar([x, 0.876, 0.37], [x, 0.876, 0.392], 0.005, 6), STEEL);
}

/** Stretch film as it comes: wound on a card tube, a loose end blown away from the roll. */
function filmRoll(put: Put, [x, y, z]: V3, turn: number) {
  const radius = 0.084;
  const tall = 0.44;
  const foot = y + 0.022;
  // Wound a little unevenly, so its side has wide soft bands of its own.
  for (const [i, [from, to]] of (
    [
      [0, 0.13],
      [0.13, 0.31],
      [0.31, tall],
    ] as const
  ).entries())
    put(
      lathe(
        [x, foot, z],
        [
          [radius - (i ? 0 : 0.003), from],
          [radius + 0.0012 * (i % 2), from + 0.004],
          [radius + 0.0012 * (i % 2), to - 0.004],
          [radius - (i === 2 ? 0.003 : 0), to],
        ],
        20
      ),
      FILM[i]
    );
  // The turns on its upper end, then the tube that stands out of it.
  const rings = [0.081, 0.068, 0.055, 0.041];
  for (let i = 0; i < rings.length - 1; i++)
    put(
      new THREE.RingGeometry(rings[i + 1], rings[i], 20)
        .rotateX(-Math.PI / 2)
        .translate(x, foot + tall - 0.0005 * i, z),
      FILM[(i + 1) % 3]
    );
  put(turned([x, y, z], 0.041, 0.041, tall + 0.052, 16, true), CORE);
  put(
    new THREE.RingGeometry(0.034, 0.041, 16)
      .rotateX(-Math.PI / 2)
      .translate(x, y + tall + 0.052, z),
    TAPE
  );
  put(
    new THREE.CircleGeometry(0.0345, 16).rotateX(-Math.PI / 2).translate(x, y + tall + 0.05, z),
    HOLE
  );
  // The loose end leaves the roll and hangs a hand's width off it.
  const tail = new THREE.PlaneGeometry(1, tall * 0.94, 6, 1);
  const at = tail.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const t = at.getX(i) + 0.5;
    const a = turn + t * 0.75;
    const r = radius + 0.002 + 0.042 * t * t;
    at.setXYZ(i, Math.sin(a) * r, at.getY(i) * (1 - 0.1 * t) - 0.012 * t, Math.cos(a) * r);
  }
  tail.computeVertexNormals();
  put(tail.translate(x, foot + tall / 2, z), '#e3e9ea');
}

/** A taped carton with a printed label on its front. */
function carton(put: Put, [x, y, z]: V3, [w, h, d]: V3, yaw: number) {
  const on = (geometry: THREE.BufferGeometry, colour: string) =>
    put(geometry.rotateY(yaw).translate(x, y, z), colour);
  on(rolled([w, h, d], [0, h / 2, 0], 0.005), BOARD);
  on(rolled([w + 0.001, 0.002, 0.05], [0, h, 0], 0.0005), TAPE);
  for (const s of [-1, 1])
    on(rolled([0.002, 0.07, 0.05], [(s * w) / 2, h - 0.035, 0], 0.0005), TAPE);
  // Where the flaps meet, and the crease along the top of the front.
  on(openBox([0.004, h * 0.98, 0.002], [w / 2 - 0.03, h / 2, d / 2], [4]), BOARD_INSIDE);
  on(openBox([0.13, 0.09, 0.002], [-0.06, h * 0.56, d / 2], [0, 1, 2, 3, 4]), PAPER);
  for (let i = 0; i < 4; i++)
    on(
      openBox(
        [0.1 - 0.03 * steady(i, 5), i ? 0.005 : 0.014, 0.002],
        [-0.06, h * 0.56 + 0.028 - i * 0.017, d / 2 + 0.0012],
        [4]
      ),
      INK
    );
}

/** A carton standing open, its four flaps out, with cones of thread in it. */
function openCarton(put: Put, [x, y, z]: V3, [w, h, d]: V3, yaw: number) {
  const on = (geometry: THREE.BufferGeometry, colour: string) =>
    put(geometry.rotateY(yaw).translate(x, y, z), colour);
  for (const s of [-1, 1]) {
    on(rolled([w, h, 0.007], [0, h / 2, (s * d) / 2], 0.002), BOARD);
    on(rolled([0.007, h, d], [(s * w) / 2, h / 2, 0], 0.002), BOARD);
    // The long flaps hang further than the short ones.
    on(
      place(
        rolled([w - 0.01, 0.005, 0.12], [0, 0, s * 0.06], 0.0015),
        [0, h, (s * d) / 2],
        0,
        s * 0.75
      ),
      BOARD
    );
    on(
      place(
        rolled([0.1, 0.005, d - 0.01], [s * 0.05, 0, 0], 0.0015),
        [(s * w) / 2, h, 0],
        0,
        0,
        s * -0.42
      ),
      BOARD
    );
  }
  on(openBox([w - 0.01, 0.004, d - 0.01], [0, 0.03, 0], [2]), HOLE);
  for (const [cx, cz] of [
    [-0.085, -0.07],
    [0.07, -0.075],
    [-0.075, 0.08],
    [0.085, 0.07],
  ])
    on(threadCone([cx, h - 0.15, cz]), cx < 0 && cz > 0 ? '#c9a25a' : THREAD);
}

const threadCone = (at: V3, scale = 1) =>
  lathe(
    at,
    [
      [0.052 * scale, 0],
      [0.055 * scale, 0.012 * scale],
      [0.032 * scale, 0.13 * scale],
      [0.024 * scale, 0.136 * scale],
      [0.014 * scale, 0.138 * scale],
      [0.012 * scale, 0.165 * scale],
      [0, 0.165 * scale],
    ],
    12
  );

/**
 * The bag closer: a sewing head on an arm, its foot and needle over the table, a cone of
 * thread above it and the wheel that turns it by hand.
 */
function closer(put: Put) {
  const px = -0.38;
  const pz = -0.28;
  put(rolled([0.13, 0.016, 0.13], [px, BENCH_TOP + 0.008, pz], 0.004), DARK);
  put(turned([px, BENCH_TOP + 0.016, pz], 0.021, 0.021, 0.62, 12), STEEL);
  put(turned([px, 1.42, pz], 0.036, 0.036, 0.075, 12), DARK);
  put(bar([px + 0.03, 1.455, pz + 0.02], [px + 0.03, 1.455, pz + 0.075], 0.007, 6), BLACK);
  // Arm, body with its rounded back, and the nose that carries the needle.
  put(rolled([0.12, 0.05, 0.05], [px + 0.07, 1.457, pz], 0.008), DARK);
  put(rolled([0.2, 0.13, 0.11], [px + 0.2, 1.47, pz], 0.022), CREAM);
  put(rolled([0.075, 0.19, 0.095], [px + 0.265, 1.43, pz], 0.018), CREAM);
  put(rolled([0.115, 0.026, 0.115], [px + 0.2, 1.545, pz], 0.008), DARK);
  // Needle bar, presser and the plate the sack's mouth slides over.
  put(bar([px + 0.275, 1.27, pz + 0.012], [px + 0.275, 1.35, pz + 0.012], 0.0065, 8), BRIGHT);
  put(bar([px + 0.255, 1.275, pz + 0.012], [px + 0.255, 1.35, pz + 0.012], 0.0045, 6), BRIGHT);
  put(rolled([0.065, 0.007, 0.03], [px + 0.262, 1.268, pz + 0.012], 0.002), BRIGHT);
  put(rolled([0.13, 0.02, 0.075], [px + 0.24, 1.245, pz], 0.005), STEEL);
  put(rolled([0.045, 0.19, 0.05], [px + 0.165, 1.33, pz - 0.018], 0.008), CREAM);
  // Hand wheel and the motor behind.
  put(bar([px + 0.2, 1.475, pz + 0.056], [px + 0.2, 1.475, pz + 0.078], 0.014, 8), BRIGHT);
  put(new THREE.TorusGeometry(0.043, 0.0085, 6, 18).translate(px + 0.2, 1.475, pz + 0.076), DARK);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    put(
      bar(
        [px + 0.2, 1.475, pz + 0.074],
        [px + 0.2 + Math.cos(a) * 0.042, 1.475 + Math.sin(a) * 0.042, pz + 0.076],
        0.005,
        5
      ),
      DARK
    );
  }
  put(bar([px + 0.17, 1.47, pz - 0.05], [px + 0.17, 1.47, pz - 0.095], 0.047, 14), DARK);
  // Thread: a cone on a pin, up over a guide and down to the needle.
  put(turned([px + 0.17, 1.558, pz], 0.035, 0.035, 0.006, 12), STEEL);
  put(threadCone([px + 0.17, 1.564, pz], 0.82), THREAD);
  put(
    bentBar(
      [
        [px + 0.245, 1.555, pz + 0.03],
        [px + 0.245, 1.72, pz + 0.03],
        [px + 0.215, 1.755, pz + 0.015],
        [px + 0.18, 1.745, pz],
      ],
      0.0035,
      8,
      5
    ),
    STEEL
  );
  put(bar([px + 0.236, 1.742, pz + 0.026], [px + 0.277, 1.5, pz + 0.05], 0.0014, 3, true), THREAD);
  // Its lead, looped to the post.
  put(
    bentBar(
      [
        [px + 0.16, 1.43, pz - 0.085],
        [px + 0.08, 1.33, pz - 0.075],
        [px + 0.03, 1.24, pz - 0.03],
        [px + 0.028, 1.12, pz - 0.022],
        [px + 0.026, BENCH_TOP + 0.02, pz - 0.028],
      ],
      0.006,
      14,
      5
    ),
    BLACK
  );
}

/** The bench about `at`, the point on the pad under its middle; its front is towards +z. */
export function addClosingBench(plot: PlotGeometry, at: V3) {
  const put: Put = (geometry, colour) => plot.add(geometry.translate(...at), colour);
  table(put);
  carton(put, [-0.23, 0.255, 0.02], [0.42, 0.3, 0.36], 0.05);
  carton(put, [-0.25, 0.555, 0.0], [0.34, 0.2, 0.3], -0.09);
  openCarton(put, [0.25, 0.255, 0.01], [0.33, 0.26, 0.34], -0.04);
  filmRoll(put, [0.32, BENCH_TOP, -0.2], 0.3);
  filmRoll(put, [0.36, BENCH_TOP, 0.04], -0.5);
  closer(put);
}
