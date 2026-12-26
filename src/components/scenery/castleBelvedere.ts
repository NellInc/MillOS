/**
 * The terrace at the top of the castle climb (art entry F5): a walled forecourt
 * right of the head of the steps with a round bastion on its front, a turned
 * balustrade, a compass rose in the floor and a brass telescope aimed over the
 * valley. Built in the castle's own units, 1.5 m each, into the castle's own
 * vertex-coloured stone, so it costs no draw. Where it stands and what a walker
 * may do there is in `constants/castleCourt.ts`.
 */
import * as THREE from 'three';
import {
  LANDING_RAIL,
  RAMP_LANDING,
  TELESCOPE,
  TERRACE,
  TERRACE_GATE_Z,
  TERRACE_RAIL,
} from '../../constants/castleCourt';
import type { GardenPlot } from '../garden/gardenPlot';
import { SPECIES } from '../garden/plantMarks';

type P2 = readonly [number, number];
const F = TERRACE.floor;

const STONE = ['#dfe5e8', '#d3dbdf', '#c9d2d7', '#dadfdf', '#cfd6d6', '#c2ccd2'] as const;
const LIGHT = '#e6ebed';
const MID = '#ccd4d9';
const DARK = '#aab4ba';
const JOINT = '#8d979d';
const IRON = '#262e32';
const BRASS = '#b88a3e';
const BRASS_DARK = '#8c6428';

/** The same number for the same stone, 0 to 1. */
const pick = (i: number, j: number) => {
  const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const stoneAt = (i: number, j: number) => STONE[Math.floor(pick(i, j) * STONE.length)];

/** A turned shape on its own axis: pairs of radius and height. */
export const turned = (profile: readonly P2[], sides: number) =>
  new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)),
    sides
  );

/** The walls' outer face, from the steps round to the gatehouse: left to right as seen from below. */
const ROUND = 22;
const OUTLINE: readonly P2[] = (() => {
  const { minX, maxX, minZ, maxZ, bastion } = TERRACE;
  const arc = Array.from({ length: ROUND + 1 }, (_, i) => {
    const a = Math.PI - (Math.PI * i) / ROUND;
    return [bastion.x + bastion.radius * Math.cos(a), bastion.z + bastion.radius * Math.sin(a)];
  }) as unknown as P2[];
  return [[minX, minZ], [minX, maxZ], ...arc, [maxX, maxZ], [maxX, minZ]];
})();

/** The outline let out by `by`, corners kept sharp. */
function grown(by: number): P2[] {
  return OUTLINE.map((p, i) => {
    const a = OUTLINE[Math.max(0, i - 1)],
      b = OUTLINE[Math.min(OUTLINE.length - 1, i + 1)];
    const side = (q: P2, r: P2): P2 => {
      const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
      return [-(r[1] - q[1]) / l, (r[0] - q[0]) / l];
    };
    const n1 = i === 0 ? side(p, b) : side(a, p);
    const n2 = i === OUTLINE.length - 1 ? n1 : side(p, b);
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    return [p[0] + ((n1[0] + n2[0]) / k) * by, p[1] + ((n1[1] + n2[1]) / k) * by] as const;
  });
}

/** One quad a stone: `a`, `b` along the bottom, `c`, `d` along the top, seen from outside. */
class Faces {
  readonly at: number[] = [];
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
    for (const p of [a, b, c, a, c, d]) this.at.push(p.x, p.y, p.z);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((this.at.length / 3) * 2), 2));
    g.computeVertexNormals();
    return g;
  }
}

/** A band round the walls from `low` to `high`, standing `out` of them, with its top and its soffit. */
function band(b: GardenPlot, low: number, high: number, out: number, colour: string, lift = out) {
  const f = new Faces();
  const [inner, foot, head] = [OUTLINE, grown(out), grown(lift)];
  for (let i = 1; i < OUTLINE.length; i++) {
    const v = (list: readonly P2[], k: number, y: number) =>
      new THREE.Vector3(list[k][0], y, list[k][1]);
    f.quad(v(foot, i - 1, low), v(foot, i, low), v(head, i, high), v(head, i - 1, high));
    f.quad(v(head, i - 1, high), v(head, i, high), v(inner, i, high), v(inner, i - 1, high));
    f.quad(v(inner, i - 1, low), v(inner, i, low), v(foot, i, low), v(foot, i - 1, low));
  }
  b.add(f.geometry(), colour);
}

/** Ashlar: stones in courses, each let back at its joints, on a wall that spreads toward its foot. */
function ashlar(b: GardenPlot) {
  const top = F - 0.52;
  const high = 0.31;
  const courses = Math.ceil((top - TERRACE.foot) / high);
  const batter = (y: number) => (top - y) * 0.055;
  const stones = new Map<string, Faces>();
  const back = new Faces();
  // Length along the outline, so that stones run on round the bastion.
  const reach = [0];
  for (let i = 1; i < OUTLINE.length; i++)
    reach.push(
      reach[i - 1] +
        Math.hypot(OUTLINE[i][0] - OUTLINE[i - 1][0], OUTLINE[i][1] - OUTLINE[i - 1][1])
    );
  const total = reach[reach.length - 1];
  const corners = [0, reach[1], reach[2], reach[2 + ROUND], reach[3 + ROUND], total];
  const on = (list: readonly P2[], s: number, y: number) => {
    let i = 1;
    while (i < reach.length - 1 && reach[i] < s - 1e-6) i++;
    const t = (s - reach[i - 1]) / (reach[i] - reach[i - 1]);
    return new THREE.Vector3(
      list[i - 1][0] + (list[i][0] - list[i - 1][0]) * t,
      y,
      list[i - 1][1] + (list[i][1] - list[i - 1][1]) * t
    );
  };
  for (let c = 0; c < courses; c++) {
    const y1 = top - c * high,
      y0 = y1 - high;
    const [low, up] = [grown(batter(y0)), grown(batter(y1))];
    const [lowFace, upFace] = [grown(batter(y0) + 0.018), grown(batter(y1) + 0.018)];
    for (let i = 1; i < OUTLINE.length; i++) {
      const v = (list: readonly P2[], k: number, y: number) =>
        new THREE.Vector3(list[k][0], y, list[k][1]);
      back.quad(v(low, i - 1, y0), v(low, i, y0), v(up, i, y1), v(up, i - 1, y1));
    }
    for (let k = 1; k < corners.length; k++) {
      const [from, to] = [corners[k - 1], corners[k]];
      const n = Math.max(1, Math.round((to - from) / 0.62));
      const step = (to - from) / n;
      const slip = c % 2 ? 0.5 : 0;
      const cuts = [from];
      for (let i = 1; i < n + (slip ? 1 : 0); i++) cuts.push(from + (i - slip) * step);
      cuts.push(to);
      for (let i = 1; i < cuts.length; i++) {
        const [s0, s1] = [cuts[i - 1] + 0.012, cuts[i] - 0.012];
        const colour = stoneAt(c * 7 + k, Math.round(cuts[i] * 31));
        let f = stones.get(colour);
        if (!f) stones.set(colour, (f = new Faces()));
        const [y0i, y1i] = [y0 + 0.012, y1 - 0.012];
        // Two faces to a stone, so that those of the bastion follow its round.
        const mid = (s0 + s1) / 2;
        for (const [p, q] of k === 3
          ? [
              [s0, mid],
              [mid, s1],
            ]
          : [[s0, s1]])
          f.quad(on(lowFace, p, y0i), on(lowFace, q, y0i), on(upFace, q, y1i), on(upFace, p, y1i));
        // The chamfers under and over it catch the light and the shade.
        f.quad(on(upFace, s0, y1i), on(upFace, s1, y1i), on(up, s1, y1), on(up, s0, y1));
        f.quad(on(low, s0, y0), on(low, s1, y0), on(lowFace, s1, y0i), on(lowFace, s0, y0i));
      }
    }
  }
  b.add(back.geometry(), JOINT);
  stones.forEach((f, colour) => b.add(f.geometry(), colour));
}

/** The row of small round arches on corbels under the paving, as on the castle's own towers. */
function corbelTable(b: GardenPlot) {
  const [y0, y1] = [F - 0.52, F - 0.2];
  const out = 0.13;
  const walk = grown(0);
  const pitch = 0.42;
  for (let i = 1; i < walk.length; i++) {
    const [ax, az] = walk[i - 1],
      [bx, bz] = walk[i];
    const long = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(long / pitch));
    const wide = long / n;
    // The wall's own direction is turned so that +z of a piece looks out.
    const turn = Math.atan2(-(bz - az), bx - ax);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
      const arch = new THREE.Shape();
      const r = wide * 0.33;
      arch.moveTo(-wide / 2, y1);
      arch.lineTo(-wide / 2, y0 + 0.1);
      arch.lineTo(-r, y0 + 0.1);
      arch.absarc(0, y0 + 0.1, r, Math.PI, 0, true);
      arch.lineTo(wide / 2, y0 + 0.1);
      arch.lineTo(wide / 2, y1);
      arch.closePath();
      b.add(
        new THREE.ExtrudeGeometry(arch, { depth: out, bevelEnabled: false, curveSegments: 3 })
          .rotateY(turn)
          .translate(x, 0, z),
        k % 2 ? LIGHT : STONE[1]
      );
      // The corbel between two arches: two stones let into the wall, the lower one the smaller. A
      // straight run has one at its far end as well; on the round the next stone brings it.
      for (const side of k === n - 1 && n > 1 ? [-1, 1] : [-1])
        for (const [w, high, deep, up] of [
          [0.14, 0.09, 0.125, 0.055],
          [0.1, 0.08, 0.075, -0.03],
        ] as const)
          b.add(
            new THREE.BoxGeometry(w, high, deep + 0.03)
              .translate((side * wide) / 2, y0 + up, (deep - 0.03) / 2)
              .rotateY(turn)
              .translate(x, 0, z),
            up > 0 ? LIGHT : MID
          );
    }
  }
}

function floor(b: GardenPlot) {
  const { minX, maxX, minZ, maxZ, bastion } = TERRACE;
  // Bedding, which shows as the joints.
  const bed = new THREE.Shape(grown(0.1).map(([x, z]) => new THREE.Vector2(x, -z)));
  b.add(new THREE.ShapeGeometry(bed).rotateX(-Math.PI / 2).translate(0, F - 0.012, 0), JOINT);
  // The sill through the cheek of the steps, on stone of its own.
  b.box(
    [0.2, F - 0.012, TERRACE_GATE_Z - 15.7],
    [8.95, (F - 0.012) / 2, (TERRACE_GATE_Z + 15.7) / 2],
    MID
  );
  const slab = (x0: number, x1: number, z0: number, z1: number, i: number, j: number) =>
    b.box(
      [x1 - x0 - 0.014, 0.05, z1 - z0 - 0.014],
      [(x0 + x1) / 2, F - 0.025, (z0 + z1) / 2],
      stoneAt(i + 40, j + 90)
    );
  slab(8.85, minX, 15.76, 16.34, 0, 0);
  slab(8.85, minX, 16.34, TERRACE_GATE_Z, 1, 0);
  const rows = 4,
    deep = (maxZ - minZ) / rows;
  for (let j = 0; j < rows; j++) {
    const cuts: number[] = [minX];
    for (let x = minX + (j % 2 ? 0.45 : 0.9); x < maxX - 0.35; x += 0.9) cuts.push(x);
    cuts.push(maxX);
    for (let i = 1; i < cuts.length; i++)
      slab(cuts[i - 1], cuts[i], minZ + j * deep, minZ + (j + 1) * deep, i, j);
  }
  // The bastion's floor in rings about its middle.
  const wedge = (r0: number, r1: number, a0: number, a1: number, colour: string, y = F) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r1, a0, a1, false);
    s.absarc(0, 0, r0, a1, a0, true);
    b.add(
      new THREE.ShapeGeometry(s, 4).rotateX(-Math.PI / 2).translate(bastion.x, y, bastion.z),
      colour
    );
  };
  const rings = [0.001, 0.62, 1.24, bastion.radius];
  for (let k = 1; k < rings.length; k++) {
    const n = 2 + k * 3;
    for (let i = 0; i < n; i++) {
      const gap = 0.007 / rings[k];
      wedge(
        rings[k - 1] + 0.006,
        rings[k] - 0.006,
        Math.PI + (Math.PI * i) / n + gap,
        Math.PI + (Math.PI * (i + 1)) / n - gap,
        stoneAt(i + 11, k + 60)
      );
    }
  }
  rose(b, TELESCOPE.x, TELESCOPE.z);
}

/** A compass rose let into the paving, its long point to the true north of the valley. */
function rose(b: GardenPlot, x: number, z: number) {
  const y = F + 0.008;
  const ring = (r0: number, r1: number, colour: string, up: number) =>
    b.add(new THREE.RingGeometry(r0, r1, 40).rotateX(-Math.PI / 2).translate(x, y + up, z), colour);
  ring(0.001, 0.98, '#dfe3e2', 0);
  ring(0.9, 0.98, '#1f4a86', 0.005);
  ring(0.8, 0.825, '#1f4a86', 0.005);
  // The castle is turned 0.95 on its hill: that much brings its z back to the valley's.
  const north = Math.PI + 0.95;
  for (let i = 0; i < 16; i++) {
    const a = north + (i * Math.PI) / 8;
    const long = i % 4 === 0 ? 0.88 : i % 2 === 0 ? 0.62 : 0.42;
    const wide = i % 4 === 0 ? 0.17 : i % 2 === 0 ? 0.13 : 0.08;
    const w = Math.PI / 8;
    const at = (r: number, t: number) =>
      new THREE.Vector3(
        x + r * Math.sin(t),
        y + 0.01 + (i % 2 ? 0 : i % 4 ? 0.004 : 0.008),
        z + r * Math.cos(t)
      );
    for (const side of [-1, 1]) {
      const f = new Faces();
      const [o, tip, wing] = [at(0, 0), at(long, a), at(wide, a + side * w)];
      const list = side > 0 ? [o, tip, wing] : [o, wing, tip];
      for (const p of list) f.at.push(p.x, p.y, p.z);
      const g = f.geometry();
      // Seen from above, whichever way round the three came.
      if (g.getAttribute('normal').getY(0) < 0) {
        const p = f.at.slice();
        f.at.splice(3, 3, ...p.slice(6, 9));
        f.at.splice(6, 3, ...p.slice(3, 6));
        g.dispose();
        b.add(f.geometry(), side > 0 ? '#1b4076' : i % 4 === 0 ? '#c08a26' : '#5b7ea8');
      } else b.add(g, side > 0 ? '#1b4076' : i % 4 === 0 ? '#c08a26' : '#5b7ea8');
    }
  }
}

const BALUSTER: readonly P2[] = [
  [0.062, 0],
  [0.06, 0.04],
  [0.036, 0.06],
  [0.066, 0.18],
  [0.03, 0.36],
  [0.052, 0.395],
  [0.036, 0.42],
  [0.06, 0.47],
];
const PLINTH = 0.1;
const COPING_AT = PLINTH + 0.47;

function pier(b: GardenPlot, x: number, z: number, wide: number) {
  b.box([wide + 0.06, 0.12, wide + 0.06], [x, F + 0.06, z], MID);
  b.box([wide, COPING_AT - 0.12, wide], [x, F + (COPING_AT + 0.12) / 2, z], LIGHT);
  for (const [w, y, h, c] of [
    [wide + 0.05, COPING_AT + 0.02, 0.04, MID],
    [wide + 0.1, COPING_AT + 0.075, 0.07, LIGHT],
    [wide + 0.02, COPING_AT + 0.13, 0.04, MID],
  ] as const)
    b.box([w, h, w], [x, F + y, z], c);
  // A sunk panel on each face.
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const t = wide / 2 + 0.004;
    b.box(
      [dx ? 0.012 : wide * 0.6, 0.26, dz ? 0.012 : wide * 0.6],
      [x + dx * t, F + 0.345, z + dz * t],
      DARK
    );
  }
}

/** A moulding along `line`, its section given as pairs of how far aside and how high; every turn is mitred. */
function moulding(
  b: GardenPlot,
  line: readonly P2[],
  section: readonly P2[],
  colour: (i: number) => string
) {
  const side = (p: P2, q: P2): P2 => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
  };
  // At each joint, the way a point goes that lies one aside of the line.
  const aside = line.map((p, i): P2 => {
    const n1 = i ? side(line[i - 1], p) : side(p, line[1]);
    const n2 = i < line.length - 1 ? side(p, line[i + 1]) : n1;
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    return [(n1[0] + n2[0]) / k, (n1[1] + n2[1]) / k];
  });
  const v = (i: number, [w, y]: P2) =>
    new THREE.Vector3(line[i][0] + aside[i][0] * w, F + y, line[i][1] + aside[i][1] * w);
  for (let i = 1; i < line.length; i++) {
    const f = new Faces();
    for (let k = 1; k < section.length; k++)
      f.quad(
        v(i - 1, section[k - 1]),
        v(i - 1, section[k]),
        v(i, section[k]),
        v(i, section[k - 1])
      );
    b.add(f.geometry(), colour(i));
  }
}

function balustrade(b: GardenPlot, line: readonly P2[] = TERRACE_RAIL) {
  const plain = () => MID;
  const box = (half: number, low: number, high: number): P2[] => [
    [-half, low],
    [-half, high],
    [half, high],
    [half, low],
    [-half, low],
  ];
  moulding(b, line, box(0.11, 0, PLINTH), plain);
  moulding(b, line, box(0.1, COPING_AT, COPING_AT + 0.045), plain);
  const c = COPING_AT + 0.044;
  moulding(
    b,
    line,
    [
      [-0.135, c],
      [-0.135, c + 0.035],
      [-0.09, c + 0.068],
      [0.09, c + 0.068],
      [0.135, c + 0.035],
      [0.135, c],
      [-0.135, c],
    ],
    (i) => (i % 4 < 2 ? LIGHT : '#dfe6e9')
  );
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1],
      [bx, bz] = line[i];
    const long = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round((long - 0.12) / 0.215));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      b.add(
        turned(BALUSTER, 6).translate(ax + (bx - ax) * t, F + PLINTH, az + (bz - az) * t),
        LIGHT
      );
    }
  }
}

function standing(b: GardenPlot) {
  const { minX, maxX, minZ, maxZ, bastion, railIn } = TERRACE;
  const z = maxZ - railIn;
  const gate = [minX + railIn - 0.06, TERRACE_GATE_Z + 0.16] as const;
  const piers: readonly (readonly [number, number, number, 'ball' | 'urn' | ''])[] = [
    [gate[0], gate[1], 0.36, 'ball'],
    [minX + railIn, z, 0.3, 'ball'],
    [bastion.x - bastion.radius + 0.03, z, 0.32, 'urn'],
    [bastion.x + bastion.radius - 0.03, z, 0.32, 'urn'],
    [maxX - railIn, z, 0.3, 'ball'],
    [maxX - railIn, minZ + 0.02, 0.3, ''],
  ];
  for (const [x, pz, wide, on] of piers) {
    pier(b, x, pz, wide);
    const y = F + COPING_AT + 0.15;
    if (on === 'ball')
      b.add(
        turned(
          [
            [0.09, 0],
            [0.1, 0.03],
            [0.05, 0.06],
            [0.05, 0.09],
            [0.1, 0.13],
            [0.135, 0.2],
            [0.135, 0.25],
            [0.1, 0.32],
            [0.04, 0.36],
            [0, 0.365],
          ],
          12
        ).translate(x, y, pz),
        LIGHT
      );
    if (on === 'urn') urn(b, x, y, pz);
  }
  // The cheek of the steps ends against the gate pier.
  b.box([0.24, F + 0.02, 0.34], [8.97, (F + 0.02) / 2, gate[1]], MID);
}

/** Left of the steps: the landing the step-free way comes in on, its pier and its parapet. */
function rampLanding(b: GardenPlot) {
  const { minX, maxX, maxZ } = RAMP_LANDING;
  const [from, foot] = [15.9, 1];
  b.box(
    [maxX - minX, F - 0.05 - foot, maxZ - from],
    [(minX + maxX) / 2, (F - 0.05 + foot) / 2, (maxZ + from) / 2],
    STONE[1]
  );
  b.box([0.1, 0.1, maxZ - from], [minX - 0.02, F - 0.1, (maxZ + from) / 2], LIGHT);
  // Through the cheek, on stone of its own.
  b.box([0.2, F - 0.05, maxZ - 15.7], [maxX + 0.1, (F - 0.05) / 2, (maxZ + 15.7) / 2], MID);
  const cuts = [minX, 4.3, 4.86, 5.55] as const;
  const rows = [15.93, 16.42, maxZ] as const;
  for (let j = 1; j < rows.length; j++)
    for (let i = 1; i < cuts.length; i++)
      b.box(
        [cuts[i] - cuts[i - 1] - 0.014, 0.05, rows[j] - rows[j - 1] - 0.014],
        [(cuts[i] + cuts[i - 1]) / 2, F - 0.025, (rows[j] + rows[j - 1]) / 2],
        stoneAt(i + 23, j + 71)
      );
  balustrade(b, LANDING_RAIL);
  pier(b, minX + 0.02, maxZ + 0.02, 0.24);
  // The pier the cheek of the steps ends against, as on the other side; the lantern stands on it.
  const gate = [5.24, TERRACE_GATE_Z + 0.16] as const;
  pier(b, gate[0], gate[1], 0.36);
  b.box([0.24, F + 0.02, 0.34], [5.43, (F + 0.02) / 2, gate[1]], MID);
}

function urn(b: GardenPlot, x: number, y: number, z: number) {
  b.add(
    turned(
      [
        [0.11, 0],
        [0.11, 0.035],
        [0.05, 0.07],
        [0.06, 0.11],
        [0.13, 0.17],
        [0.165, 0.26],
        [0.16, 0.3],
        [0.2, 0.32],
        [0.2, 0.345],
        [0.165, 0.345],
        [0.15, 0.31],
        [0, 0.31],
      ],
      14
    ).translate(x, y, z),
    LIGHT
  );
  b.leaves([x, y + 0.42, z], [0.2, 0.13, 0.2], '#3f6a3d', SPECIES.geranium);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const r = 0.07 + 0.02 * (i % 4);
    b.bloom(
      [x + Math.cos(a) * r * 1.5, y + 0.5 - (i % 3) * 0.035, z + Math.sin(a) * r * 1.5],
      0.045,
      i % 3 ? '#b83232' : '#e6a9ad',
      [Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5],
      SPECIES.truss
    );
  }
  // Some hang over the rim, toward the valley and toward the walk.
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + 0.4;
    b.leaves(
      [x + Math.cos(a) * 0.2, y + 0.29, z + Math.sin(a) * 0.2],
      [0.07, 0.11, 0.07],
      '#4d7a49',
      SPECIES.rose
    );
  }
}

/** The arms of the valley's old kingdom on the bastion's face, for whoever comes up the steps. */
function arms(b: GardenPlot) {
  const { bastion } = TERRACE;
  const z = bastion.z + bastion.radius + 0.075;
  const y = F - 1.02;
  const shield = (w: number, h: number) => {
    const s = new THREE.Shape();
    s.moveTo(-w, h);
    s.lineTo(w, h);
    s.lineTo(w, 0);
    s.quadraticCurveTo(w, -h * 0.7, 0, -h);
    s.quadraticCurveTo(-w, -h * 0.7, -w, 0);
    s.closePath();
    return s;
  };
  const cut = (s: THREE.Shape, deep: number, at: number, c: string) =>
    b.add(
      new THREE.ExtrudeGeometry(s, {
        depth: deep,
        bevelEnabled: false,
        curveSegments: 6,
      }).translate(bastion.x, y, at),
      c
    );
  cut(shield(0.32, 0.36), 0.1, z - 0.06, LIGHT);
  cut(shield(0.255, 0.295), 0.03, z + 0.03, '#d4a63a');
  cut(shield(0.225, 0.265), 0.03, z + 0.045, '#1d4f8a');
  b.box([0.46, 0.07, 0.03], [bastion.x, y + 0.02, z + 0.07], '#d4a63a');
}

/** A brass telescope on an iron pillar: a tube in a fork, with its hood, its finder and its eyepiece. */
function telescope(b: GardenPlot) {
  const { x, z, bearing, dip } = TELESCOPE;
  b.add(
    turned(
      [
        [0.21, 0],
        [0.21, 0.03],
        [0.17, 0.05],
        [0.16, 0.08],
        [0.075, 0.13],
        [0.06, 0.2],
        [0.075, 0.24],
        [0.05, 0.28],
        [0.045, 0.6],
        [0.06, 0.64],
        [0.06, 0.68],
        [0.035, 0.72],
        [0, 0.72],
      ],
      14
    ).translate(x, F, z),
    IRON
  );
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.4;
    b.add(
      new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6).translate(
        x + Math.cos(a) * 0.185,
        F + 0.045,
        z + Math.sin(a) * 0.185
      ),
      BRASS_DARK
    );
  }
  // Everything that turns, built along +z about the pivot, then aimed.
  const aim = new THREE.Matrix4()
    .makeTranslation(x, F + 0.86, z)
    .multiply(new THREE.Matrix4().makeRotationY(bearing));
  const tilt = aim.clone().multiply(new THREE.Matrix4().makeRotationX(dip));
  const add = (g: THREE.BufferGeometry, c: string, m = tilt) => b.add(g.applyMatrix4(m), c);
  // The fork.
  add(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 10).translate(0, -0.13, 0), BRASS_DARK, aim);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.022, 0.2, 0.05).translate(s * 0.098, -0.04, 0), IRON, aim);
    add(
      new THREE.CylinderGeometry(0.03, 0.03, 0.02, 10)
        .rotateZ(Math.PI / 2)
        .translate(s * 0.118, 0, 0),
      BRASS,
      aim
    );
  }
  add(new THREE.BoxGeometry(0.218, 0.025, 0.05).translate(0, -0.135, 0), IRON, aim);
  const along = (profile: readonly P2[], sides = 16) => turned(profile, sides).rotateX(Math.PI / 2);
  // Tube, hood, draw tube and eyepiece, one turned piece, the wide end to the valley.
  add(
    along([
      [0.02, -0.56],
      [0.036, -0.555],
      [0.036, -0.51],
      [0.022, -0.49],
      [0.022, -0.44],
      [0.034, -0.43],
      [0.034, -0.31],
      [0.052, -0.3],
      [0.052, -0.27],
      [0.046, -0.26],
    ]),
    BRASS
  );
  add(
    along([
      [0.046, -0.265],
      [0.066, 0.38],
    ]),
    '#2b4a72'
  );
  add(
    along([
      [0.064, 0.37],
      [0.076, 0.375],
      [0.076, 0.4],
      [0.07, 0.41],
      [0.072, 0.6],
      [0.08, 0.605],
      [0.08, 0.625],
      [0.066, 0.625],
      [0.066, 0.5],
      [0.001, 0.5],
    ]),
    BRASS
  );
  add(
    along([
      [0.05, -0.02],
      [0.066, -0.015],
      [0.066, 0.03],
      [0.055, 0.035],
    ]),
    BRASS_DARK
  );
  // The finder on its two rings.
  add(
    along(
      [
        [0.008, -0.2],
        [0.016, -0.2],
        [0.016, 0.1],
        [0.02, 0.11],
        [0.02, 0.15],
        [0, 0.15],
      ],
      8
    ).translate(0, 0.095, 0),
    BRASS
  );
  for (const at of [-0.12, 0.06])
    add(new THREE.BoxGeometry(0.012, 0.05, 0.016).translate(0, 0.068, at), BRASS_DARK);
}

/** Everything of the terrace, into the castle's craft geometry. */
export function addBelvedere(b: GardenPlot) {
  ashlar(b);
  corbelTable(b);
  band(b, F - 0.54, F - 0.18, 0, JOINT);
  band(b, F - 0.2, F - 0.13, 0.15, MID);
  band(b, F - 0.13, F, 0.1, LIGHT, 0.17);
  band(b, F - 1.78, F - 1.7, 0.13, LIGHT, 0.1);
  floor(b);
  balustrade(b);
  standing(b);
  rampLanding(b);
  arms(b);
  telescope(b);
}
