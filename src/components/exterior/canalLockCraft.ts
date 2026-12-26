/**
 * What stands on the working lock (ART E8): the coping round the chamber, flags
 * and grass on the two islands, brick heel grips under the balance beams, pale
 * quoins at the gates, ladders, bollards, the steps up with their handrails, two
 * lamps, and the bollards of the landing above. One still mesh in the lockside
 * furniture's own material, so it travels with that; the lamp glass is apart.
 *
 * `fitCraftToLock` moves what already stood here onto the higher coping.
 */
import { CANAL_BOAT_BUILT } from '../../constants/canalBoatShape';
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { artOn } from '../../runtime/artSwitches';
import { flagLie } from '../../shaders/wetGround';
import { carryGarden } from '../garden/gardenPlot';
import { addCanalHead } from './canalHead';
import {
  CANAL_COPING_RISE,
  CANAL_GATES,
  CANAL_HALF_OUTER,
  CANAL_LANDING_EYES,
  CANAL_LEVELS,
  CANAL_LOCK,
  CANAL_X,
  GATE_CLOSED_ANGLE,
  LOCK_STEPS,
  LOCK_STEP_TREADS,
  canalEdgeX,
  canalWaterEdge,
  clipOutline,
  gateRecess,
  type PlanPoint,
} from '../../constants/canalLockLayout';

const COPING = ['#a79d8a', '#9b917f', '#b0a692', '#93897a'] as const;
const FLAG = ['#8f8778', '#857d70', '#99907f', '#7d766a'] as const;
const QUOIN = ['#c2b8a3', '#b6ab95', '#cabfa9'] as const;
const BRICK = ['#7c4a3a', '#6d4236', '#865241'] as const;
const IRON = '#242b2d';
const WHITE = '#e9e5d8';
const HEMP = '#b89f6d';
const OAK = '#6f5b41';

const SIDES = [-1, 1] as const;
type Side = (typeof SIDES)[number];
const TOP = CANAL_LEVELS.highCoping;

/** A steady number in 0..1 for a place, so every page lays the same stones. */
export function lockChance(a: number, b = 0): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const pick = <T>(from: readonly T[], a: number, b = 0) =>
  from[Math.floor(lockChance(a, b) * from.length) % from.length];

/** A four-cornered stone with a flat top and upright sides, its foot open. */
function slab(corners: readonly PlanPoint[], foot: number, top: number) {
  const g = new THREE.BufferGeometry();
  const p: number[] = [];
  const area = corners.reduce((sum, [x, z], i) => {
    const [nx, nz] = corners[(i + 1) % corners.length];
    return sum + x * nz - nx * z;
  }, 0);
  // Seen from above with z down the page, a positive area runs clockwise.
  const c = area > 0 ? [...corners].reverse() : corners;
  const plan = c.map(([x, z]) => new THREE.Vector2(x, z));
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(plan, [])) {
    const [a, b, d] = [c[i], c[j], c[k]];
    const up = (b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1]) > 0;
    for (const [x, z] of up ? [a, b, d] : [a, d, b]) p.push(x, top, z);
  }
  for (let i = 0; i < c.length; i++) {
    const [ax, az] = c[i];
    const [bx, bz] = c[(i + 1) % c.length];
    p.push(ax, top, az, ax, foot, az, bx, foot, bz, ax, top, az, bx, foot, bz, bx, top, bz);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

/** The same without its sides, for paving nobody sees the edge of. */
function sheet(corners: readonly PlanPoint[], top: number) {
  const g = slab(corners, top - 0.01, top);
  const faces = (corners.length - 2) * 3;
  const flat = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv'] as const) {
    const { itemSize, array } = g.getAttribute(name);
    flat.setAttribute(
      name,
      new THREE.BufferAttribute((array as Float32Array).slice(0, faces * itemSize), itemSize)
    );
  }
  g.dispose();
  return flat;
}

/** The runs of the water's edge between square corners: walls, recess backs, wings. */
function edgeRuns(side: Side, from: number, to: number): PlanPoint[][] {
  const points = clipOutline(canalWaterEdge(side), from, to);
  const runs: PlanPoint[][] = [[]];
  points.forEach((point, i) => {
    runs[runs.length - 1].push(point);
    const next = points[i + 1];
    // A recess's 0.35 m return goes straight across the wall.
    if (next && Math.abs(next[1] - point[1]) < 1e-4 && Math.abs(next[0] - point[0]) > 0.01)
      runs.push([]);
  });
  return runs.filter((run) => run.length > 1);
}

/** Dressed stones along the water, a hand's breadth out over it. */
function coping(g: PlotGeometry, side: Side) {
  const { northNose, southNose, raiseZ } = CANAL_LOCK;
  for (const [from, to, level] of [
    [northNose, raiseZ, CANAL_LEVELS.lowCoping],
    [raiseZ, southNose, TOP],
  ] as const)
    for (const run of edgeRuns(side, from, to)) {
      const along: number[] = [0];
      for (let i = 1; i < run.length; i++)
        along.push(along[i - 1] + Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]));
      const length = along[along.length - 1];
      const at = (s: number) => {
        let i = 1;
        while (i < along.length - 1 && along[i] < s) i++;
        const t = (s - along[i - 1]) / (along[i] - along[i - 1] || 1);
        const [ax, az] = run[i - 1];
        const [bx, bz] = run[i];
        return [ax + (bx - ax) * t, az + (bz - az) * t] as const;
      };
      const stones = Math.max(1, Math.round(length / 1.15));
      for (let k = 0; k < stones; k++) {
        const s0 = (length * k) / stones + 0.006;
        const s1 = (length * (k + 1)) / stones - 0.006;
        const a = at(s0);
        const lip = -0.035;
        const deep = 0.5 + 0.05 * lockChance(a[1], side);
        const lift = 0.042 + 0.008 * lockChance(a[1], side + 5);
        // Round the wings each stone is cut to the curve.
        const cuts = run.length > 2 ? 3 : 1;
        const edge = (away: number) =>
          Array.from({ length: cuts + 1 }, (_, i): PlanPoint => {
            const s = s0 + ((s1 - s0) * i) / cuts;
            const [px, pz] = at(Math.max(0, s - 0.12));
            const [qx, qz] = at(Math.min(length, s + 0.12));
            const span = Math.hypot(qx - px, qz - pz) || 1;
            const [x, z] = at(s);
            // Landward, to the side of the way north to south.
            return [x + (side * (qz - pz) * away) / span, z - (side * (qx - px) * away) / span];
          });
        g.add(
          slab([...edge(lip), ...edge(deep).reverse()], level - 0.17, level + lift),
          pick(COPING, a[1] * 3.7, side)
        );
      }
    }
}

/** How far out from a heel post the paved quarter circle goes. */
const QUADRANT = 3.54;
/** Where it starts, from straight across: a little behind the shut beam. */
const SWEEP_FROM = GATE_CLOSED_ANGLE - 0.16;
/** Is this place under a balance beam's sweep, or where its pusher walks? */
function inSwing(across: number, z: number, margin = 0): boolean {
  return CANAL_GATES.heels.some((heel) => {
    const dx = across - CANAL_GATES.heelX;
    const dz = heel - z;
    return (
      dx > -0.3 && Math.atan2(dz, dx) > SWEEP_FROM + 0.04 && Math.hypot(dx, dz) < QUADRANT + margin
    );
  });
}

export interface Lawn {
  from: number;
  to: number;
}
/** Grass between the two pairs of gates, and above the upper pair. */
export const LAWNS: readonly Lawn[] = [
  { from: 52.75, to: 63.05 },
  { from: 68.1, to: 73.6 },
];
export const LAWN_OUT = CANAL_HALF_OUTER - 0.85;
/** How far from the middle of the canal the grass starts. */
export const lawnIn = (side: Side, z: number) => Math.abs(canalEdgeX(side, z) - CANAL_X) + 1.15;

/** endGround: each flag's own lie, for the rain that stands on the low ones (`flagLie`). */
const FLAGS_LIE = artOn('endGround') && artOn('finSky');
function lieOf(flag: THREE.PlaneGeometry, x: number, z: number): THREE.PlaneGeometry {
  if (!FLAGS_LIE) return flag;
  const { width, height } = flag.parameters;
  const uv = flag.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, ...flagLie(uv.getX(i), 1 - uv.getY(i), width, height, x, z, 0.8));
  return flag;
}

function flags(g: PlotGeometry, side: Side) {
  const north = CANAL_LOCK.northNose + 0.4;
  const south = CANAL_LOCK.southNose - 0.1;
  const step = CANAL_LOCK.raiseZ;
  // Rows up to the step onto the lockside, and rows from it.
  const below = 3;
  const rows = below + 36;
  for (let r = 0; r < rows; r++) {
    const [from, to, k0, n] =
      r < below ? [north, step, r, below] : [step, south, r - below, rows - below];
    const z0 = from + ((to - from) * k0) / n;
    const z1 = from + ((to - from) * (k0 + 1)) / n;
    const middle = (z0 + z1) / 2;
    const level = middle < CANAL_LOCK.raiseZ ? CANAL_LEVELS.lowCoping : TOP;
    const inner =
      Math.max(
        Math.abs(canalEdgeX(side, z0 + 0.01) - CANAL_X),
        Math.abs(canalEdgeX(side, z1 - 0.01) - CANAL_X)
      ) + 0.1;
    const outer = CANAL_HALF_OUTER - 0.04;
    if (outer - inner < 0.35) continue;
    // ART E8boat: a bed of mortar, so the joints between the flags are one colour and
    // not the wall's own courses showing through in dashes.
    if (CANAL_BOAT_BUILT)
      g.add(
        new THREE.PlaneGeometry(outer - inner + 0.08, z1 - z0)
          .rotateX(-Math.PI / 2)
          .translate(CANAL_X + (side * (inner - 0.08 + outer)) / 2, level + 0.006, middle),
        '#655f54'
      );
    const parts = Math.max(1, Math.round((outer - inner) / 0.95));
    // Broken joints: every other row starts with a half stone.
    let a = inner;
    for (let k = 0; k <= parts; k++) {
      const wide = ((outer - inner) / parts) * (k === 0 || k === parts ? 0.5 : 1);
      const b = Math.min(outer, a + (r % 2 ? wide : (outer - inner) / parts));
      const across = (a + b) / 2;
      const lawn = LAWNS.some(
        (l) => middle > l.from && middle < l.to && a > lawnIn(side, middle) && b < LAWN_OUT
      );
      if (b - a > 0.12 && !lawn && !inSwing(across, middle, -0.28)) {
        const x0 = CANAL_X + side * (a + 0.008);
        const x1 = CANAL_X + side * (b - 0.008);
        const y = level + 0.012 + 0.006 * lockChance(r, k + side * 9);
        const flag = lieOf(
          new THREE.PlaneGeometry(Math.abs(x1 - x0), z1 - z0 - 0.016)
            .rotateX(-Math.PI / 2)
            .translate((x0 + x1) / 2, y, middle),
          (x0 + x1) / 2,
          middle
        );
        g.add(flag, pick(FLAG, r * 1.7 + 0.3, k + side * 3));
      }
      a = b;
      if (a >= outer - 1e-4) break;
    }
  }
}

/** Brick underfoot in the beam's quarter circle, with raised courses to push against. */
function heelGrips(g: PlotGeometry, side: Side) {
  for (const heel of CANAL_GATES.heels) {
    const centre = CANAL_X + side * CANAL_GATES.heelX;
    const point = (r: number, a: number): PlanPoint => [
      centre + side * r * Math.cos(a),
      heel - r * Math.sin(a),
    ];
    const from = SWEEP_FROM;
    const to = Math.PI / 2;
    const sectors = 15;
    for (let i = 0; i < sectors; i++) {
      const a0 = from + ((to - from) * i) / sectors;
      const a1 = from + ((to - from) * (i + 1)) / sectors;
      for (const [r0, r1] of [
        [1.62, 2.1],
        [2.1, 2.58],
        [2.58, 3.06],
        [3.06, QUADRANT],
      ] as const)
        g.add(
          sheet(
            [point(r0, a0), point(r1, a0), point(r1, a1 - 0.006), point(r0, a1 - 0.006)],
            TOP + 0.034
          ),
          pick(BRICK, i * 2.1 + heel, r0 * 5 + side)
        );
      // Stone where nobody pushes, up to the coping: three rings, wider sectors.
      if (i % 3 === 0) {
        const a3 = from + ((to - from) * (i + 3)) / sectors - 0.008;
        for (const [r0, r1] of [
          [0.26, 0.8],
          [0.812, 1.2],
          [1.212, 1.608],
        ] as const) {
          const mid = (a0 + a3) / 2;
          g.add(
            sheet(
              [
                point(r0, a0),
                point(r1, a0),
                point(r1, mid),
                point(r1, a3),
                point(r0, a3),
                point(r0, mid),
              ],
              TOP + 0.03
            ),
            pick(FLAG, i * 1.3 + heel, r0 * 7 + side)
          );
        }
      }
      if (i % 2 === 0) continue;
      const half = 0.036;
      const [rx0, rz0] = point(1.95, a0);
      const [rx1, rz1] = point(3.5, a0);
      const nx = -side * Math.sin(a0) * half;
      const nz = -Math.cos(a0) * half;
      g.add(
        slab(
          [
            [rx0 - nx, rz0 - nz],
            [rx1 - nx, rz1 - nz],
            [rx1 + nx, rz1 + nz],
            [rx0 + nx, rz0 + nz],
          ],
          TOP,
          TOP + 0.066
        ),
        '#a29883'
      );
    }
  }
}

/** Pale dressed blocks up each square corner of the gate recesses. */
function quoins(g: PlotGeometry, side: Side) {
  const face = CANAL_X + side * CANAL_LOCK.chamberHalf;
  const colour = new THREE.Color();
  const foot = -0.42;
  const courses = 6;
  const high = (TOP - 0.17 - foot) / courses;
  for (const heel of CANAL_GATES.heels)
    gateRecess(heel).forEach((z, end) => {
      const away = end ? 1 : -1;
      for (let k = 0; k < courses; k++) {
        const long = k % 2 ? 0.34 : 0.6;
        const y = foot + high * (k + 0.5);
        colour.set(QUOIN[(k + end) % 3]);
        // The lower blocks stand in the water twice in every voyage.
        if (y < CANAL_LEVELS.high) colour.multiplyScalar(y < CANAL_LEVELS.low ? 0.42 : 0.66);
        g.box(
          [0.05, high - 0.012, long],
          [face + side * 0.009, y, z + (away * long) / 2],
          `#${colour.getHexString()}`
        );
      }
    });
}

function bollard(g: PlotGeometry, x: number, y: number, z: number, coil = false) {
  g.add(new THREE.CylinderGeometry(0.17, 0.2, 0.07, 9).translate(x, y + 0.035, z), IRON);
  g.add(new THREE.CylinderGeometry(0.095, 0.125, 0.4, 9, 1, true).translate(x, y + 0.26, z), IRON);
  g.add(new THREE.CylinderGeometry(0.15, 0.1, 0.08, 9, 1, true).translate(x, y + 0.49, z), IRON);
  g.add(
    new THREE.SphereGeometry(0.15, 9, 3, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(1, 0.45, 1)
      .translate(x, y + 0.53, z),
    WHITE
  );
  if (!coil) return;
  for (const [r, up] of [
    [0.19, 0.024],
    [0.25, 0.024],
    [0.22, 0.062],
  ] as const)
    g.add(
      new THREE.TorusGeometry(r, 0.023, 4, 11)
        .rotateX(Math.PI / 2)
        .translate(x + 0.02, y + up, z + 0.52),
      HEMP
    );
}

/** An iron ladder let into the wall, its stiles turned over onto the coping. */
function ladder(g: PlotGeometry, side: Side, z: number) {
  const face = CANAL_X + side * CANAL_LOCK.chamberHalf;
  const out = face - side * 0.11;
  for (const dz of [-0.19, 0.19]) {
    g.beam([out, -0.35, z + dz], [out, TOP + 0.13, z + dz], 0.036, IRON);
    g.beam([out, TOP + 0.13, z + dz], [face + side * 0.34, TOP + 0.13, z + dz], 0.036, IRON);
    g.beam(
      [face + side * 0.34, TOP + 0.13, z + dz],
      [face + side * 0.34, TOP, z + dz],
      0.036,
      IRON
    );
    for (const y of [0.35, 1.02]) g.beam([out, y, z + dz], [face, y, z + dz], 0.03, IRON);
  }
  for (let y = -0.2; y < TOP; y += 0.27)
    g.beam([out, y, z - 0.19], [out, y, z + 0.19], 0.026, IRON);
}

/** The flight up: solid stone treads between two iron handrails. */
function steps(g: PlotGeometry, side: Side) {
  const { minZ, maxZ, going } = LOCK_STEPS;
  const middle = (minZ + maxZ) / 2;
  const flight = LOCK_STEP_TREADS.filter((tread) => tread.side === side);
  const wall = CANAL_X + side * CANAL_HALF_OUTER;
  flight.forEach((tread, i) => {
    const x = (tread.minX + tread.maxX) / 2;
    // Each rise is a course of long stones running back to the wall, laid as a
    // mason lays them, so the flight's side shows beds and broken joints.
    const foot = flight[i + 1]?.top ?? -0.06;
    const out = (i + 1) * going;
    const stones = Math.max(1, Math.round(out / 0.62));
    for (let k = 0; k < stones; k++) {
      const near = k ? (out * (k + (i % 2 ? 0.32 : -0.22))) / stones : 0;
      const far = k < stones - 1 ? (out * (k + (i % 2 ? 1.32 : 0.78))) / stones - 0.006 : out;
      g.box(
        [far - near, tread.top - foot - 0.006, maxZ - minZ],
        [wall + side * ((near + far) / 2), (tread.top + foot + 0.006) / 2, middle],
        FLAG[(i * 3 + k * 2 + (side > 0 ? 1 : 0)) % 4]
      );
    }
    // A worn, paler nosing.
    g.box(
      [0.09, 0.035, maxZ - minZ + 0.03],
      [x + side * (going / 2 - 0.04), tread.top - 0.012, middle],
      COPING[(i + 2) % 4]
    );
  });
  const first = CANAL_X + side * (CANAL_HALF_OUTER - 0.28);
  const last = flight[flight.length - 1];
  const footX = (last.minX + last.maxX) / 2;
  for (const z of [minZ + 0.07, maxZ - 0.07]) {
    const head = [first, TOP + 0.92, z] as const;
    const toe = [footX, last.top + 0.92, z] as const;
    g.beam(head, toe, 0.042, IRON);
    g.beam([first, TOP + 0.48, z], [footX, last.top + 0.48, z], 0.026, IRON);
    // The rail runs on level for a hand's length, and its end turns down.
    g.beam(toe, [footX + side * 0.3, last.top + 0.92, z], 0.042, IRON);
    g.beam(
      [footX + side * 0.3, last.top + 0.93, z],
      [footX + side * 0.3, last.top + 0.7, z],
      0.042,
      IRON
    );
    for (const [x, y] of [
      [first, TOP],
      [(flight[2].minX + flight[2].maxX) / 2, flight[2].top],
      [footX, last.top],
    ] as const)
      g.beam(
        [x, y - 0.02, z],
        [x, y + 0.92 + (x === first || x === footX ? 0 : 0.02), z],
        0.038,
        IRON
      );
  }
}

/** Where the two lockside lamps stand, and the height of their light. */
export const LOCK_LAMPS = [
  { x: CANAL_X - 5.95, z: 53.35 },
  { x: CANAL_X + 5.95, z: 64.4 },
].map(({ x, z }) => ({ x, z, foot: TOP, light: TOP + 2.62 }));

function lamp(g: PlotGeometry, lens: PlotGeometry, at: (typeof LOCK_LAMPS)[number]) {
  const { x, z, foot, light } = at;
  g.add(new THREE.CylinderGeometry(0.13, 0.17, 0.12, 8).translate(x, foot + 0.06, z), IRON);
  g.add(new THREE.CylinderGeometry(0.075, 0.1, 0.5, 8).translate(x, foot + 0.35, z), IRON);
  g.add(new THREE.CylinderGeometry(0.036, 0.05, 1.86, 8).translate(x, foot + 1.5, z), IRON);
  g.box([0.5, 0.032, 0.032], [x, foot + 2.2, z], IRON);
  g.add(new THREE.CylinderGeometry(0.1, 0.045, 0.09, 6).translate(x, foot + 2.42, z), IRON);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    g.beam(
      [x + 0.098 * Math.cos(a), foot + 2.46, z + 0.098 * Math.sin(a)],
      [x + 0.145 * Math.cos(a), foot + 2.78, z + 0.145 * Math.sin(a)],
      0.016,
      IRON
    );
  }
  g.add(new THREE.CylinderGeometry(0.05, 0.185, 0.17, 6).translate(x, foot + 2.86, z), IRON);
  g.add(new THREE.SphereGeometry(0.035, 6, 5).translate(x, foot + 2.97, z), IRON);
  lens.add(
    new THREE.CylinderGeometry(0.13, 0.088, 0.31, 6).rotateY(Math.PI / 6).translate(x, light, z),
    '#ffe6ba'
  );
}

/** What shows the depth: white marks on the wall below the gates, a foot apart. */
function depthMarks(g: PlotGeometry) {
  for (let i = 0; i < 6; i++)
    g.box(
      [0.012, 0.03, i % 2 ? 0.12 : 0.22],
      [CANAL_X - CANAL_LOCK.chamberHalf + 0.012, 0.2 + i * 0.17, 54.4 + (i % 2 ? 0.05 : 0)],
      WHITE
    );
}

export function createCanalLockCraft() {
  const g = new PlotGeometry();
  const lens = new PlotGeometry();
  for (const side of SIDES) {
    coping(g, side);
    flags(g, side);
    heelGrips(g, side);
    quoins(g, side);
    steps(g, side);
    ladder(g, side, side < 0 ? 57 : 61.5);
    const inner = CANAL_X + side * (CANAL_LOCK.chamberHalf + 0.85);
    bollard(g, inner, TOP, 55.4, side < 0);
    bollard(g, inner, TOP, 62.7, side > 0);
    // A plank bridge hook and a spare pole lean nowhere: they lie along the grass.
    g.beam(
      [CANAL_X + side * 5.72, TOP + 0.05, 58.2],
      [CANAL_X + side * 5.76, TOP + 0.05, 61.9],
      0.045,
      OAK
    );
  }
  depthMarks(g);
  for (const at of LOCK_LAMPS) lamp(g, lens, at);
  // The landing in the pound above, where the boat calls.
  for (const [x, , z] of CANAL_LANDING_EYES) bollard(g, x - 0.02, TOP, z, true);
  if (CANAL_BOAT_BUILT) addCanalHead(g);
  const body = g.finish();
  body.name = 'canal-lock-craft';
  const glass = lens.finish();
  glass.name = 'canal-lock-lamp-glass';
  return { body, lens: glass };
}

/** A box of the world, and what happens to what stands in it. */
export interface CraftRule {
  x: readonly [number, number];
  y: readonly [number, number];
  z: readonly [number, number];
  /** Metres to move it, or null to leave it out. */
  move: readonly [number, number, number] | null;
}

/**
 * Take a finished mesh of furniture and move or drop the pieces whose middle
 * lies in a rule's box, triangle by triangle. The first rule that fits wins.
 */
export function fitCraft(geometry: THREE.BufferGeometry, rules: readonly CraftRule[]) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = flat.getAttribute('position');
  const kept: number[] = [];
  const inside = (v: number, [lo, hi]: readonly [number, number]) => v >= lo && v <= hi;
  for (let i = 0; i < position.count; i += 3) {
    const mean = (get: (k: number) => number) => (get(i) + get(i + 1) + get(i + 2)) / 3;
    const x = mean((k) => position.getX(k));
    const y = mean((k) => position.getY(k));
    const z = mean((k) => position.getZ(k));
    const rule = rules.find((r) => inside(x, r.x) && inside(y, r.y) && inside(z, r.z));
    if (rule && !rule.move) continue;
    if (rule?.move)
      for (let k = i; k < i + 3; k++)
        position.setXYZ(
          k,
          position.getX(k) + rule.move[0],
          position.getY(k) + rule.move[1],
          position.getZ(k) + rule.move[2]
        );
    kept.push(i, i + 1, i + 2);
  }
  const out = new THREE.BufferGeometry();
  out.name = geometry.name;
  for (const [name, attribute] of Object.entries(flat.attributes)) {
    const size = attribute.itemSize;
    const array = new Float32Array(kept.length * size);
    kept.forEach((from, to) => {
      for (let k = 0; k < size; k++) array[to * size + k] = attribute.array[from * size + k];
    });
    out.setAttribute(name, new THREE.BufferAttribute(array, size));
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  carryGarden(out, geometry, (x, y, z) => {
    const rule = rules.find((r) => inside(x, r.x) && inside(y, r.y) && inside(z, r.z));
    if (!rule) return [x, y, z];
    return rule.move && [x + rule.move[0], y + rule.move[1], z + rule.move[2]];
  });
  if (flat !== geometry) flat.dispose();
  geometry.dispose();
  return out;
}

const RISE = CANAL_COPING_RISE;
/** The two depth boards' old place, and where the west one now stands, on the wing. */
export const LOCK_DEPTH_BOARD_SHIFT = -14.6;
export const LOCKSIDE_CRAFT_RULES: readonly CraftRule[] = [
  // The depth board on the east wall, brass cap and all: the chamber has its own marks.
  { x: [-139.7, -139.4], y: [-0.5, 2], z: [56.4, 56.8], move: null },
  // Bollard, lantern, milepost and rope on the east coping: up with it.
  { x: [-139.45, -138.2], y: [1, 5], z: [46.2, 75], move: [0, RISE, 0] },
  // The depth board on the west wall, to the bank below the lock.
  {
    x: [-150.6, -150.4],
    y: [-0.2, 1.2],
    z: [55.4, 56],
    move: [0, 0, LOCK_DEPTH_BOARD_SHIFT],
  },
  // Reeds, birds and anything else in what is now the lock.
  { x: [-150.9, -139.2], y: [-0.5, 2], z: [46, 75], move: null },
];
export const TOWPATH_CRAFT_RULES: readonly CraftRule[] = [
  { x: [-151.6, -150.3], y: [1, 3.5], z: [46.2, 104], move: [0, RISE, 0] },
];
const OLD_WHARF_LOADS: readonly CraftRule[] = [
  { x: [-153.2, -151.9], y: [0.115, 1], z: [5.5, 6.75], move: null },
  { x: [-154.3, -152.9], y: [0, 1.4], z: [19.1, 20.5], move: null },
  { x: [-151.4, -150.7], y: [1.16, 1.7], z: [23.52, 24.1], move: null },
  { x: [-152.6, -151.6], y: [0, 1], z: [16.05, 18.35], move: null },
];
/** The ropes that were tied to the hull for good: the boat has its own now. */
export const WHARF_CRAFT_RULES: readonly CraftRule[] = [
  { x: [-151.0, -150.2], y: [0.92, 1.42], z: [7.98, 9.1], move: null },
  { x: [-151.0, -150.2], y: [0.92, 1.42], z: [20.9, 22.02], move: null },
  // ART E8boat: the old loads of round grey lumps; the mill's own sacks stand here now.
  // So do the crane and its trays, where one trough of flowers was.
  ...(CANAL_BOAT_BUILT ? OLD_WHARF_LOADS : []),
];
