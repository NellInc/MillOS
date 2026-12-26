/**
 * THE GATEHOUSE (art entry finYard): a booth with openings in its walls and a room behind them.
 *
 * The booth it stands in for is one solid model, so its windows could only be cards laid on the
 * wall. This one keeps that booth's outside measures (3.5 by 3 m on a 0.3 m plinth, roof to 4.15)
 * and has a desk, a lamp, a coat, keys and the keeper in his chair behind real glass.
 *
 * The room's light is worked out once into two sets of colours, daylight through its own windows
 * and its own lamps after dark, and `GatehouseRoom.tsx` mixes them. No light is added to the scene.
 *
 * Frame: the booth's own metres, ground y 0. The road is on its +x side, the way in comes from +z.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

type V3 = [number, number, number];

export const GATEHOUSE = {
  half: [1.75, 1.5],
  floor: 0.3,
  ceiling: 3.5,
  eaves: 3.85,
  roof: 4.15,
  sill: 1.08,
  head: 3.12,
  /** Bar between the big panes and the small ones over them. */
  transom: 2.62,
} as const;
const { floor, ceiling, eaves, sill, head, transom } = GATEHOUSE;
const [HX, HZ] = GATEHOUSE.half;
const THICK = 0.12;

/** A wall, seen from outside: `u` runs to the right, `n` points out. */
interface Wall {
  readonly n: 'front' | 'back' | 'road' | 'lee';
  readonly half: number;
  /** Openings, left to right, as [from, to, bottom, top]. */
  readonly holes: readonly (readonly [number, number, number, number])[];
  readonly bars: readonly number[];
}
const DOOR = [-1.34, -0.42, floor, 2.55] as const;
const WALLS: readonly Wall[] = [
  { n: 'front', half: HX, holes: [[-1.42, 1.42, sill, head]], bars: [-0.47, 0.47] },
  { n: 'back', half: HX, holes: [[-1.42, -0.35, sill, head]], bars: [] },
  { n: 'road', half: HZ, holes: [[-1.2, 1.2, sill, head]], bars: [0] },
  { n: 'lee', half: HZ, holes: [[-1.3, 0.05, sill, head]], bars: [] },
];
/** Yaw that turns a sheet facing +z to face out of the wall, and the wall's distance. */
const TURN = {
  front: [0, HZ],
  back: [Math.PI, HZ],
  road: [Math.PI / 2, HX],
  lee: [-Math.PI / 2, HX],
} as const;

const CREAM = '#ddd6c2';
const SEAM = '#bdb6a3';
const GREEN = '#24473f';
const BRICK = '#743f31';
const STONE = '#b7ad99';
const DARK = '#1f262b';
const STEEL = '#8f9a9f';
const SHADE = '#2f7a5c';

/** Put something made in a wall's own frame (u, y, out from its face) on that wall. */
function onWall(g: PlotGeometry, wall: Wall['n'], make: (p: PlotGeometry) => void) {
  const own = new PlotGeometry();
  make(own);
  const [turn, out] = TURN[wall];
  for (const part of own.parts) g.parts.push(part.translate(0, 0, out).rotateY(turn));
}

/** The walls' outside, roof, sills, frames and door. */
export function addGatehouse(g: PlotGeometry): void {
  for (const { n, half, holes, bars } of WALLS) {
    // The front and back walls run through; the side walls stop between them.
    const end = n === 'front' || n === 'back' ? half : half - THICK;
    onWall(g, n, (p) => {
      const slab = (u0: number, u1: number, y0: number, y1: number, colour: string, out = 0) => {
        if (u1 - u0 < 0.004 || y1 - y0 < 0.004) return;
        p.box(
          [u1 - u0, y1 - y0, THICK + out],
          [(u0 + u1) / 2, (y0 + y1) / 2, (out - THICK) / 2],
          colour
        );
      };
      const [u0, u1, y0, y1] = holes[0];
      const foot = floor + 0.48;
      const door = n === 'lee' ? 0.42 : end;
      // Brick to knee height with a stone course on it, then painted boards.
      slab(-end, door, floor, foot, BRICK, 0.03);
      slab(-end, door, foot, foot + 0.07, STONE, 0.05);
      slab(-end, door, foot + 0.07, y0, CREAM);
      slab(-end, u0, y0, y1, CREAM);
      slab(u1, door, y0, y1, CREAM);
      slab(-end, end, y1, eaves, CREAM);
      if (n === 'lee') slab(1.34, end, floor, y0, CREAM);
      if (n === 'lee') slab(1.34, end, y0, y1, CREAM);
      // Joints between the boards above and beside the glass.
      const boards = Math.round((2 * end) / 0.22);
      for (let i = 1; i < boards; i++) {
        const u = -end + (i * 2 * end) / boards;
        const clear = u > u0 - 0.05 && u < u1 + 0.05;
        const byDoor = n === 'lee' && u > 0.36;
        const joint = (from: number, to: number) =>
          p.add(
            new THREE.PlaneGeometry(0.012, to - from).translate(u, (from + to) / 2, 0.003),
            SEAM
          );
        joint(y1 + 0.09, eaves - 0.16);
        if (!clear && !byDoor) joint(foot + 0.08, y1 + 0.09);
        else if (!byDoor) joint(foot + 0.08, y0 - 0.05);
      }
      // Bricks' beds and a few uprights: the wall is a stride away from whoever hands in papers.
      for (let row = 1; row < 7; row++) {
        const y = floor + (row * 0.48) / 7;
        p.add(
          new THREE.PlaneGeometry(door + end, 0.009).translate((door - end) / 2, y, 0.033),
          '#8d7566'
        );
        for (let u = -end + (row % 2 ? 0.12 : 0.24); u < door - 0.05; u += 0.24)
          p.add(new THREE.PlaneGeometry(0.008, 0.06).translate(u, y + 0.034, 0.033), '#8d7566');
      }
      // The window: a frame set into the wall, its bars, a sill that throws the rain off.
      const wide = u1 - u0;
      const mid = (u0 + u1) / 2;
      const bar = (size: V3, at: V3) => p.box(size, at, GREEN);
      for (const u of [u0 + 0.03, u1 - 0.03, ...bars])
        bar([0.06, y1 - y0, 0.07], [u, (y0 + y1) / 2, -0.045]);
      for (const y of [y0 + 0.03, y1 - 0.03, transom]) bar([wide, 0.055, 0.07], [mid, y, -0.044]);
      p.box([wide + 0.16, 0.06, 0.24], [mid, y0 - 0.02, 0.0], STONE);
      p.box([wide + 0.1, 0.09, 0.03], [mid, y1 + 0.05, 0.012], GREEN);
      // A frieze under the eaves.
      p.box([2 * end, 0.14, 0.03], [0, eaves - 0.09, 0.012], GREEN);
    });
  }
  // The door on the lee side, two panels under a small light.
  onWall(g, 'lee', (p) => {
    const [d0, d1, y0, y1] = [0.42, 1.34, DOOR[2], DOOR[3]];
    const mid = (d0 + d1) / 2;
    p.box([0.07, y1 - y0, 0.14], [d0 + 0.035, (y0 + y1) / 2, -0.05], CREAM);
    p.box([0.07, y1 - y0, 0.14], [d1 - 0.035, (y0 + y1) / 2, -0.05], CREAM);
    p.box([d1 - d0, 0.07, 0.14], [mid, y1 - 0.035, -0.05], CREAM);
    p.box([d1 - d0, eaves - y1, THICK], [mid, (y1 + eaves) / 2, -THICK / 2], CREAM);
    p.box([d1 - d0 - 0.14, 1.2, 0.05], [mid, y0 + 0.62, -0.055], GREEN);
    p.box([0.1, 0.96, 0.05], [d0 + 0.12, 1.99, -0.055], GREEN);
    p.box([0.1, 0.96, 0.05], [d1 - 0.12, 1.99, -0.055], GREEN);
    p.box([d1 - d0 - 0.14, 0.12, 0.05], [mid, 2.42, -0.055], GREEN);
    for (const y of [0.62, 1.16]) p.box([d1 - d0 - 0.36, 0.42, 0.014], [mid, y, -0.028], '#2c554b');
    p.box([d1 - d0, 0.04, 0.3], [mid, y0 + 0.02, 0.06], STONE);
    p.box([0.035, 0.16, 0.035], [d0 + 0.13, 1.36, 0.0], '#b08d4f');
  });
  // Roof: boarded soffit, a slab with a gutter lip, a felt top.
  g.box([4.3, 0.05, 3.8], [0, eaves + 0.005, 0], '#cfc8b4');
  g.box([4.36, 0.22, 3.86], [0, eaves + 0.14, 0], GREEN);
  g.box([4.42, 0.05, 3.92], [0, 4.125, 0], DARK);
  for (const [x, z] of [[1.66, -1.62] as const, [-1.66, -1.62] as const])
    g.add(new THREE.CylinderGeometry(0.035, 0.035, 3.55, 8).translate(x, 2.08, z), GREEN);
  // The hatch: a steel shelf outside the road window, and the speaking box beside it.
  g.box([0.34, 0.035, 1.16], [HX + 0.15, sill + 0.055, 0.6], STEEL);
  for (const z of [0.16, 1.04]) g.beam([HX, 0.98, z], [HX + 0.24, sill + 0.04, z], 0.035, DARK);
  g.box([0.1, 0.26, 0.18], [HX + 0.05, 2.0, 1.34], DARK);
  g.box([0.02, 0.1, 0.12], [HX + 0.105, 2.05, 1.34], STEEL);
  g.box([0.02, 0.045, 0.045], [HX + 0.105, 1.94, 1.34], '#d8a12a');
}

/** Four windows and the door's light, in one sheet of glass. */
export function gatehouseGlass(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const pane = (n: Wall['n'], u0: number, u1: number, y0: number, y1: number) =>
    onWall(g, n, (p) =>
      p.add(
        new THREE.PlaneGeometry(u1 - u0, y1 - y0).translate((u0 + u1) / 2, (y0 + y1) / 2, -0.05),
        '#ffffff'
      )
    );
  for (const { n, holes } of WALLS) pane(n, ...holes[0]);
  pane('lee', 0.59, 1.17, 1.51, 2.36);
  const glass = g.finish({ keepIndices: true });
  glass.name = 'gatehouse-glass';
  return glass;
}

/** Where the lamps burn: under the desk lamp's shade, and a small one over the key board. */
const LAMPS: readonly { at: V3; power: number; shaded: boolean }[] = [
  { at: [0.86, 1.52, 0.98], power: 0.95, shaded: true },
  { at: [-0.5, 2.62, -1.08], power: 0.2, shaded: true },
];
const WARM: V3 = [1, 0.74, 0.42];
const COOL: V3 = [0.86, 0.96, 1.08];

/** How much sky a place sees through the windows, 0 to about 1. */
function skyAt(p: THREE.Vector3, n: THREE.Vector3): number {
  let sum = 0;
  for (const wall of WALLS) {
    const [turn, out] = TURN[wall.n];
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    const [u0, u1, y0, y1] = wall.holes[0];
    const steps = 3;
    const area = ((u1 - u0) * (y1 - y0)) / (steps * 2);
    for (let i = 0; i < steps; i++)
      for (let j = 0; j < 2; j++) {
        const u = u0 + ((i + 0.5) * (u1 - u0)) / steps;
        const y = y0 + ((j + 0.5) * (y1 - y0)) / 2;
        const [dx, dy, dz] = [u * c + out * s - p.x, y - p.y, -u * s + out * c - p.z];
        const d2 = dx * dx + dy * dy + dz * dz + 0.12;
        const d = Math.sqrt(d2);
        const here = Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / d);
        const there = Math.max(0, (dx * s + dz * c) / d);
        // Windows high up see sky, low down the yard.
        sum += (area * here * there * (0.65 + 0.35 * j)) / (Math.PI * d2);
      }
  }
  return sum;
}

function lampAt(p: THREE.Vector3, n: THREE.Vector3): number {
  let sum = 0;
  for (const { at, power, shaded } of LAMPS) {
    const [dx, dy, dz] = [at[0] - p.x, at[1] - p.y, at[2] - p.z];
    const d2 = dx * dx + dy * dy + dz * dz;
    const d = Math.sqrt(d2 + 1e-6);
    const facing = Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / d);
    // A shade lets its light down in a cone, and a little through itself.
    const down = shaded ? THREE.MathUtils.smoothstep(dy / d, -0.12, 0.42) * 0.84 + 0.16 : 1;
    sum += (power * down * facing) / (0.07 + d2);
  }
  return sum;
}

export interface GatehouseRoom {
  readonly geometry: THREE.BufferGeometry;
  readonly day: Float32Array;
  readonly night: Float32Array;
  /** How much of the index is the bare room: all that shows from far off. */
  readonly lining: number;
}

/** Everything indoors in one mesh, with its colours by daylight and by lamplight. */
export function gatehouseRoom(): GatehouseRoom {
  const b = new PlotGeometry();
  const [ix, iz] = [HX - THICK - 0.004, HZ - THICK - 0.004];
  // Lining in small pieces, so the light can fall off across a wall.
  for (const { n, holes } of WALLS) {
    const across = n === 'front' || n === 'back' ? ix : iz;
    const [turn] = TURN[n];
    const deep = (n === 'front' || n === 'back' ? iz : ix) + 0.002;
    const [u0, u1, y0, y1] = holes[0];
    const cuts = (from: number, to: number, at: number[]) => {
      const edges = [from, ...at.filter((x) => x > from && x < to), to];
      return edges.slice(1).flatMap((end, i) => {
        const parts = Math.max(1, Math.round((end - edges[i]) / 0.34));
        return Array.from({ length: parts }, (_, k) => {
          const step = (end - edges[i]) / parts;
          return [edges[i] + k * step, edges[i] + (k + 1) * step] as const;
        });
      });
    };
    for (const [ua, ub] of cuts(
      -across,
      across,
      [u0, u1, 0.59, 1.17].sort((a, z) => a - z)
    ))
      for (const [ya, yb] of cuts(floor, ceiling, [y0, 1.51, 2.36, y1])) {
        const [u, y] = [(ua + ub) / 2, (ya + yb) / 2];
        if (u > u0 && u < u1 && y > y0 && y < y1) continue;
        if (n === 'lee' && u > 0.59 && u < 1.17 && y > 1.51 && y < 2.36) continue;
        b.add(
          new THREE.PlaneGeometry(ub - ua, yb - ya)
            .rotateY(Math.PI)
            .translate(u, y, deep)
            .rotateY(turn),
          y < sill ? '#5d6f62' : '#d9d0b8'
        );
      }
  }
  const flat = (y: number, up: boolean, colour: string) => {
    for (let i = 0; i < 9; i++)
      for (let k = 0; k < 8; k++)
        b.add(
          new THREE.PlaneGeometry((2 * ix) / 9 + 0.004, (2 * iz) / 8 + 0.004)
            .rotateX(up ? -Math.PI / 2 : Math.PI / 2)
            .translate(-ix + ((i + 0.5) * 2 * ix) / 9, y, -iz + ((k + 0.5) * 2 * iz) / 8),
          colour
        );
  };
  flat(floor + 0.006, true, '#5b4a3a');
  flat(ceiling, false, '#e4dcc8');
  const lining = b.parts.reduce((n, part) => n + (part.index?.count ?? 0), 0);

  // The desk along the front window, and a shelf round the corner to the hatch.
  const top = 1.04;
  for (let i = 0; i < 9; i++)
    b.box([0.342, 0.045, 0.56], [-1.4 + i * 0.342 + 0.17, top - 0.022, iz - 0.28], '#8a5c36');
  for (let i = 0; i < 5; i++)
    b.box([0.34, 0.045, 0.37], [ix - 0.17, top - 0.022, -1.18 + 0.185 + i * 0.37], '#8a5c36');
  for (const x of [-1.38, -0.42, 0.9])
    b.box([0.04, top - floor - 0.05, 0.5], [x, (top + floor) / 2, iz - 0.27], '#6f4a2c');
  // Its lamp: a brass foot and stem, a green shade, the bulb showing under it.
  const [lx, , lz] = LAMPS[0].at;
  const turned = (r0: number, r1: number, h: number, at: V3, colour: string, sides = 12) =>
    b.add(new THREE.CylinderGeometry(r0, r1, h, sides, 1).translate(...at), colour);
  turned(0.075, 0.09, 0.025, [lx + 0.1, top + 0.012, lz], '#b08d4f');
  b.beam([lx + 0.1, top + 0.02, lz], [lx + 0.1, 1.58, lz], 0.018, '#b08d4f');
  b.beam([lx + 0.1, 1.58, lz], [lx, 1.62, lz], 0.016, '#b08d4f');
  b.add(new THREE.CylinderGeometry(0.055, 0.15, 0.12, 16, 1, true).translate(lx, 1.58, lz), SHADE);
  b.add(
    new THREE.CylinderGeometry(0.052, 0.146, 0.118, 16, 1, true)
      .scale(-1, 1, 1)
      .translate(lx, 1.579, lz),
    '#f4ecd2'
  );
  b.add(new THREE.SphereGeometry(0.042, 10, 8).translate(lx, 1.54, lz), '#fff4d4');
  // The book he writes the lorries into, a mug, a telephone, papers by the hatch.
  b.box([0.44, 0.02, 0.3], [0.3, top + 0.012, 0.98], '#7a2f2a');
  b.box([0.2, 0.012, 0.27], [0.195, top + 0.027, 0.98], '#f2ecda');
  b.box([0.2, 0.012, 0.27], [0.405, top + 0.027, 0.98], '#efe8d4');
  for (let i = 0; i < 5; i++)
    b.box([0.15, 0.002, 0.012], [0.2, top + 0.034, 0.9 + i * 0.04], '#5f6a78');
  turned(0.045, 0.04, 0.1, [0.64, top + 0.05, 0.92], '#c8573f');
  b.rolled([0.22, 0.09, 0.2], [1.22, top + 0.045, 1.02], '#23282a', 0.03);
  b.rolled([0.25, 0.05, 0.06], [1.22, top + 0.115, 1.02], '#191d1f', 0.02);
  for (let i = 0; i < 4; i++)
    b.box([0.21, 0.012, 0.3], [1.44, top + 0.008 + i * 0.012, 0.42 + (i % 2) * 0.012], '#efe9da');
  const clip = new PlotGeometry();
  clip.box([0.24, 0.34, 0.012], [0, 0.17, 0], '#8a6038');
  clip.box([0.205, 0.28, 0.004], [0, 0.15, 0.008], '#f5f0e2');
  clip.box([0.1, 0.03, 0.02], [0, 0.325, 0.01], STEEL);
  for (let i = 0; i < 5; i++)
    clip.box([0.15, 0.008, 0.002], [0, 0.07 + i * 0.045, 0.011], '#7b8490');
  // One propped in the front window with its paper to the lorries, one on the wall behind him.
  for (const [at, yaw, tilt] of [
    [[-0.36, top + 0.02, iz - 0.12], 0.12, -0.2],
    [[-1.02, 1.6, -iz + 0.02], 0, 0],
  ] as const)
    for (const part of clip.parts)
      b.parts.push(part.clone().rotateX(tilt).rotateY(yaw).translate(at[0], at[1], at[2]));
  // A plant in a pot at the front window, and two box files.
  turned(0.07, 0.05, 0.11, [-1.22, top + 0.055, iz - 0.2], '#a8583a');
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const lean = 0.09 + 0.05 * (i % 3);
    b.add(
      new THREE.ConeGeometry(0.03, 0.24 + 0.03 * (i % 4), 4)
        .rotateZ(-Math.cos(a) * 0.5)
        .rotateX(Math.sin(a) * 0.5)
        .translate(
          -1.22 + Math.cos(a) * lean * 0.6,
          top + 0.21,
          iz - 0.2 + Math.sin(a) * lean * 0.5
        ),
      i % 2 ? '#3f6b35' : '#54813f'
    );
  }
  [0.31, 0.29, 0.32].forEach((tall, i) =>
    b.box(
      [0.07, tall, 0.22],
      [-0.86 + i * 0.078, top + tall / 2, iz - 0.2],
      ['#3f5d62', '#8b4636', '#8b8468'][i]
    )
  );
  // Behind him: the key board with its little lamp, a calendar, his coat and scarf on a peg.
  b.box([0.7, 0.44, 0.03], [-0.5, 2.18, -iz + 0.02], '#6f4a2c');
  for (let i = 0; i < 12; i++) {
    const [x, y] = [-0.78 + (i % 6) * 0.112, 2.32 - Math.floor(i / 6) * 0.2];
    b.box([0.02, 0.02, 0.03], [x, y, -iz + 0.05], '#b08d4f');
    if (i % 5 !== 3)
      b.box(
        [0.035, 0.1, 0.012],
        [x, y - 0.06, -iz + 0.052],
        ['#c8573f', '#d8b06a', '#dfe3df'][i % 3]
      );
  }
  b.box([0.36, 0.05, 0.1], [LAMPS[1].at[0], 2.67, -iz + 0.14], SHADE);
  b.box([0.3, 0.012, 0.07], [LAMPS[1].at[0], 2.64, -iz + 0.14], '#fff4d4');
  b.box([0.3, 0.42, 0.012], [-1.3, 2.3, -iz + 0.012], '#f2ecdc');
  b.box([0.3, 0.2, 0.014], [-1.3, 2.41, -iz + 0.014], '#6f97a8');
  b.beam([-ix, 2.18, 0.24], [-ix + 0.1, 2.2, 0.24], 0.03, '#b08d4f');
  const coat = new THREE.CylinderGeometry(0.1, 0.23, 0.98, 12, 4, true);
  const cp = coat.getAttribute('position');
  for (let i = 0; i < cp.count; i++) {
    // Folds that deepen to the hem.
    const down = 0.5 - cp.getY(i) / 0.98;
    const a = Math.atan2(cp.getZ(i), cp.getX(i));
    const fold = 1 + 0.16 * down * Math.sin(a * 6);
    cp.setX(i, cp.getX(i) * fold * 0.55);
    cp.setZ(i, cp.getZ(i) * fold);
  }
  coat.computeVertexNormals();
  b.add(coat.translate(-ix + 0.14, 1.72, 0.24), '#3d5472');
  b.add(
    new THREE.SphereGeometry(0.12, 10, 6).scale(0.6, 0.55, 1.05).translate(-ix + 0.13, 2.2, 0.24),
    '#3d5472'
  );
  b.beam([-ix + 0.2, 2.2, 0.31], [-ix + 0.26, 1.7, 0.34], 0.07, '#a5382e');

  // The keeper, made facing +z on a turned chair and then turned to his book.
  const him = new PlotGeometry();
  const coatBlue = '#35506b';
  const skin = '#d7a283';
  const seat = 0.9;
  const ball = (r: V3, at: V3, colour: string, w = 14, h = 10) =>
    him.add(new THREE.SphereGeometry(1, w, h).scale(...r).translate(...at), colour);
  const limb = (from: V3, to: V3, r0: number, r1: number, colour: string) => {
    const a = new THREE.Vector3(...from);
    const c = new THREE.Vector3(...to);
    const way = c.clone().sub(a);
    him.add(
      new THREE.CylinderGeometry(r1, r0, way.length(), 10, 1, true)
        .applyQuaternion(
          new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            way.clone().normalize()
          )
        )
        .translate(...a.add(c).multiplyScalar(0.5).toArray()),
      colour
    );
    ball([r1, r1, r1], to, colour, 8, 6);
  };
  him.box([0.44, 0.05, 0.42], [0, seat - 0.03, 0], '#5a3823');
  him.add(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8).translate(0, seat - 0.3, 0), '#2b2f31');
  for (let i = 0; i < 4; i++)
    him.beam(
      [0, 0.38, 0],
      [Math.cos(i * 1.571 + 0.78) * 0.26, 0.33, Math.sin(i * 1.571 + 0.78) * 0.26],
      0.035,
      '#2b2f31'
    );
  him.box([0.4, 0.1, 0.03], [0, seat + 0.42, -0.23], '#5a3823');
  for (const x of [-0.16, 0, 0.16])
    him.beam([x, seat, -0.2], [x, seat + 0.4, -0.23], 0.022, '#5a3823');
  // Body from hips to collar, a jumper under an open jacket.
  const body = new THREE.LatheGeometry(
    (
      [
        [0.19, 0],
        [0.2, 0.12],
        [0.205, 0.3],
        [0.2, 0.42],
        [0.16, 0.5],
        [0.075, 0.55],
        [0.06, 0.6],
      ] as const
    ).map(([r, y]) => new THREE.Vector2(r, y)),
    18
  );
  him.add(body.scale(1.05, 1, 0.72).rotateX(0.1).translate(0, seat, -0.03), coatBlue);
  him.box([0.075, 0.2, 0.02], [0, seat + 0.39, 0.158], '#e9e2cf');
  him.beam([0, seat + 0.47, 0.16], [0, seat + 0.27, 0.17], 0.035, '#8e3425');
  for (const s of [-1, 1]) {
    ball([0.085, 0.085, 0.085], [s * 0.2, seat + 0.45, 0.02], coatBlue, 10, 8);
    limb([s * 0.2, seat + 0.45, 0.02], [s * 0.27, seat + 0.2, 0.14], 0.066, 0.055, coatBlue);
    limb([s * 0.27, seat + 0.2, 0.14], [s * 0.13, seat + 0.29, 0.4], 0.055, 0.042, coatBlue);
    ball([0.042, 0.03, 0.055], [s * 0.115, seat + 0.295, 0.44], skin, 8, 6);
    limb([s * 0.1, seat + 0.07, 0], [s * 0.12, seat + 0.06, 0.38], 0.085, 0.07, '#3a3632');
    limb([s * 0.12, seat + 0.06, 0.38], [s * 0.12, 0.4, 0.36], 0.068, 0.05, '#3a3632');
    him.rolled([0.09, 0.08, 0.24], [s * 0.12, 0.35, 0.42], '#1d1b1a', 0.03);
  }
  // Head bent a little to the book: face, ears, nose, moustache, grey hair and the peaked cap.
  const face = new PlotGeometry();
  const put = (r: V3, at: V3, colour: string, w = 14, h = 10) =>
    face.add(new THREE.SphereGeometry(1, w, h).scale(...r).translate(...at), colour);
  put([0.082, 0.112, 0.098], [0, 0, 0], skin, 12, 9);
  put([0.06, 0.05, 0.07], [0, -0.07, 0.02], skin, 8, 6);
  put([0.086, 0.08, 0.09], [0, 0.012, -0.022], '#a9a297', 10, 7);
  put([0.016, 0.022, 0.024], [0, -0.012, 0.1], '#cf9477', 8, 6);
  put([0.048, 0.014, 0.018], [0, -0.042, 0.092], '#b3aca0', 10, 6);
  for (const s of [-1, 1]) {
    put([0.012, 0.026, 0.018], [s * 0.084, -0.006, 0.0], '#cf9477', 8, 6);
    put([0.009, 0.007, 0.005], [s * 0.032, 0.014, 0.092], '#27221f', 8, 6);
    face.box([0.036, 0.008, 0.012], [s * 0.032, 0.034, 0.094], '#a39c90');
  }
  face.add(new THREE.CylinderGeometry(0.104, 0.09, 0.05, 18).translate(0, 0.082, 0.0), '#20303f');
  face.add(
    new THREE.CylinderGeometry(0.114, 0.106, 0.026, 18).translate(0, 0.116, 0.004),
    '#2a3f52'
  );
  face.add(
    new THREE.CylinderGeometry(0.1, 0.1, 0.01, 18)
      .scale(0.86, 1, 0.8)
      .rotateX(0.22)
      .translate(0, 0.056, 0.07),
    '#14181b'
  );
  put([0.014, 0.014, 0.008], [0, 0.084, 0.1], '#c8a055', 8, 6);
  for (const part of face.parts) him.parts.push(part.rotateX(0.24).translate(0, seat + 0.7, 0.05));
  for (const part of him.parts) b.parts.push(part.rotateY(0.34).translate(0.14, 0, 0.42));

  const geometry = b.finish({ keepIndices: true });
  geometry.name = 'gatehouse-room';
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const paint = geometry.getAttribute('color');
  const day = new Float32Array(position.count * 3);
  const night = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const glowing = new THREE.Color('#fff4d4');
  const shade = new THREE.Color(SHADE);
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i);
    const own = [paint.getX(i), paint.getY(i), paint.getZ(i)];
    const bulb = own.every((c, k) => Math.abs(c - [glowing.r, glowing.g, glowing.b][k]) < 1e-4);
    // The desk lamp's shade lets a little of its own light through.
    const through = own.every((c, k) => Math.abs(c - [shade.r, shade.g, shade.b][k]) < 1e-4);
    const sky = skyAt(p, n) * 0.95 + 0.012;
    const lamp = lampAt(p, n);
    const soft = (3.6 * lamp) / (0.9 + 1.25 * lamp) + 0.075;
    for (let k = 0; k < 3; k++) {
      day[i * 3 + k] = 1.15 * own[k] * sky * COOL[k];
      night[i * 3 + k] = bulb ? [1.6, 1.25, 0.8][k] : own[k] * (through ? 1.5 : soft) * WARM[k];
    }
  }
  paint.array.set(day);
  return { geometry, day, night, lining };
}

/** Every part one after another: for the picture tool. */
export function gatehouseShell(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  addGatehouse(g);
  return mergeGeometries([g.finish({ keepIndices: true })]) as THREE.BufferGeometry;
}
