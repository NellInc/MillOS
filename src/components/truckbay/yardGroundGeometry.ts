/**
 * The yard's paving, lanes and planted strips as geometry (art entry D20), from
 * the plan in `yardGroundLayout.ts` and the trim sheet in
 * `textures/yardPaving.ts`.
 *
 * Everything the trim sheet covers is one geometry for both yards, so all of it
 * is one draw. The tarmac wears the valley road's own material and runs on from
 * the road's own texture coordinates, so lane and road are one surface where
 * they meet, and the static batcher can merge them.
 */
import * as THREE from 'three';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { YARD_SHEET, type YardSheetBand } from '../../textures/yardPaving';
import { windowSpillAt } from '../infrastructure/windowSpill';
import {
  BED_KERB,
  BED_SOIL,
  EDGING_WIDTH,
  GUTTER_WIDTH,
  LANE_CHANNEL,
  SETT_COURSE,
  SETT_RUNS,
  YARD_BEDS,
  bedSoilHeight,
  laneMeetsPaving,
  yardLaneLoops,
  type PlanPoint,
  type SettRun,
  type YardBed,
  type YardSide,
} from './yardGroundLayout';

const GROUND = EXTERIOR_LAYERS.ground;
type Vertex = readonly [x: number, y: number, z: number];

/** Collects quads into one indexed geometry. */
class SheetBuilder {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly index: number[] = [];

  /**
   * A strip between two edges, `a` and `b`, point for point. `u` is metres along
   * and `va`/`vb` metres across the sheet. Faces the way `up` points.
   */
  strip(
    a: readonly Vertex[],
    b: readonly Vertex[],
    u: readonly number[],
    va: number,
    vb: number,
    normals: readonly Vertex[] | Vertex,
    /** Metres along at `b`'s points, where a mitre makes them differ from `a`'s. */
    ub: readonly number[] = u
  ): void {
    const from = this.position.length / 3;
    const each = typeof normals[0] === 'number';
    for (let i = 0; i < a.length; i += 1) {
      const n = (each ? normals : (normals as readonly Vertex[])[i]) as Vertex;
      this.position.push(...a[i], ...b[i]);
      this.normal.push(...n, ...n);
      this.uv.push(u[i] / YARD_SHEET.metres, va / YARD_SHEET.metres);
      this.uv.push(ub[i] / YARD_SHEET.metres, vb / YARD_SHEET.metres);
    }
    for (let i = 0; i + 1 < a.length; i += 1) {
      const o = from + i * 2;
      const n = (each ? normals : (normals as readonly Vertex[])[i]) as Vertex;
      const [p, q, r] = [a[i], a[i + 1], b[i]];
      const e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const f = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const facing =
        (e[1] * f[2] - e[2] * f[1]) * n[0] +
        (e[2] * f[0] - e[0] * f[2]) * n[1] +
        (e[0] * f[1] - e[1] * f[0]) * n[2];
      if (facing >= 0) this.index.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
      else this.index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  }

  get points(): number {
    return this.position.length / 3;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.index);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

const UP: Vertex = [0, 1, 0];
const bandEnd = (band: YardSheetBand) => band.from + band.width;
/** Seconds into the sheet, per run and bed, so neighbours never show the same stones. */
const slide = (index: number) => (index * 2.37) % YARD_SHEET.metres;

/**
 * How often the setts are cut along a wall, to draw the panes of light from its
 * windows, and how far out the light is at its full strength. By the gutter the
 * panes have run together, so what lies beyond the setts is cut less.
 */
const LIGHT_STEP = { setts: 0.84, beyond: 2.6 } as const;
const LIGHT_FULL = 1.2;

function addSettRun(sheet: SheetBuilder, run: SettRun, index: number): void {
  const alongZ = run.out.endsWith('x');
  const sign = run.out.startsWith('-') ? -1 : 1;
  const [from, to] = alongZ ? [run.minZ, run.maxZ] : [run.minX, run.maxX];
  const wall = alongZ ? (sign > 0 ? run.minX : run.maxX) : sign > 0 ? run.minZ : run.maxZ;
  const at = (along: number, out: number): Vertex =>
    alongZ ? [wall + sign * out, GROUND, along] : [along, GROUND, wall + sign * out];
  const start = slide(index);
  const { setts, gutter, edging } = YARD_SHEET;
  const inner = [from + EDGING_WIDTH, to - EDGING_WIDTH] as const;
  const depth = run.courses * SETT_COURSE;
  const lay = (
    a0: number,
    a1: number,
    out0: number,
    out1: number,
    v0: number,
    v1: number,
    shift = 0
  ) => {
    const { setts: near, beyond } = LIGHT_STEP;
    const steps = Math.ceil((a1 - a0) / (out0 < depth ? near : beyond));
    const stops = Array.from({ length: steps + 1 }, (_, i) => a0 + ((a1 - a0) * i) / steps);
    const rows = out0 === 0 ? [out0, LIGHT_FULL, out1] : [out0, out1];
    const v = (out: number) => v0 + ((v1 - v0) * (out - out0)) / (out1 - out0);
    for (let r = 0; r + 1 < rows.length; r += 1)
      sheet.strip(
        stops.map((along) => at(along, rows[r])),
        stops.map((along) => at(along, rows[r + 1])),
        stops.map((along) => along + start + shift),
        v(rows[r]),
        v(rows[r + 1]),
        UP
      );
  };
  // The band's top is its damp, mossy side and lies against the wall. Ground
  // deeper than the band continues with the band turned over, from its own
  // foot, and slid along so no stone meets its twin.
  const first = Math.min(depth, setts.width);
  lay(...inner, 0, first, bandEnd(setts), bandEnd(setts) - first);
  if (depth > first) lay(...inner, first, depth, setts.from, setts.from + depth - first, 3.17);
  lay(...inner, depth, depth + GUTTER_WIDTH, gutter.from, bandEnd(gutter));
  const total = depth + GUTTER_WIDTH;
  lay(from, to, total, total + EDGING_WIDTH, edging.from, bandEnd(edging));
  // The two ends, short of the outer edging.
  for (const [a0, a1] of [
    [from, from + EDGING_WIDTH],
    [to - EDGING_WIDTH, to],
  ])
    sheet.strip(
      [at(a0, 0), at(a0, total)],
      [at(a1, 0), at(a1, total)],
      [start, start + total],
      edging.from,
      bandEnd(edging),
      UP
    );
}

/** The flush granite row (endGround: three) round a lane's edge, left off where it meets other paving. */
function addLaneEdging(sheet: SheetBuilder, side: YardSide): void {
  const turn = side === 'shipping' ? 1 : -1;
  // endGround: three courses of the setts, from the foot of their band, away from its moss.
  const channel = LANE_CHANNEL.within > 0 ? YARD_SHEET.setts : YARD_SHEET.edging;
  for (const loop of yardLaneLoops(side)) {
    const n = loop.length;
    const outward = loop.map((p, i) => {
      const q = loop[(i + 1) % n];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [(q[1] - p[1]) / length, -(q[0] - p[0]) / length] as const;
    });
    const open = loop.map((p, i) => {
      const q = loop[(i + 1) % n];
      const flip = ([x, z]: PlanPoint): PlanPoint => [x * turn, z * turn];
      return laneMeetsPaving(flip(p), flip(q));
    });
    // Start just after a gap, so a run is never cut at the loop's own seam.
    const gap = open.indexOf(true);
    let inner: Vertex[] = [];
    let outer: Vertex[] = [];
    let u: number[] = [];
    let run = 0;
    const flush = () => {
      if (inner.length > 1)
        sheet.strip(inner, outer, u, channel.from, channel.from + LANE_CHANNEL.width, UP);
      inner = [];
      outer = [];
      u = [];
    };
    for (let k = 0; k <= n; k += 1) {
      const i = (gap + 1 + k) % n;
      const before = (i + n - 1) % n;
      const last = k === n;
      const entering = !(open[before] || (last && gap < 0 && inner.length === 0));
      const leaving = !open[i] && !last;
      if (entering || leaving) {
        // Mitred at a bend; square to the one edge there is at a run's end.
        const a = entering || gap < 0 ? outward[before] : outward[i];
        const b = leaving || gap < 0 ? outward[i] : outward[before];
        const mx = a[0] + b[0];
        const mz = a[1] + b[1];
        const scale = Math.min(2, 2 / Math.max(0.2, mx * mx + mz * mz)) * LANE_CHANNEL.width;
        const [x, z] = loop[i];
        inner.push([x, GROUND, z]);
        outer.push([x + mx * scale, GROUND, z + mz * scale]);
        u.push(run);
      }
      if (!leaving) flush();
      const next = loop[(i + 1) % n];
      run += Math.hypot(next[0] - loop[i][0], next[1] - loop[i][1]);
    }
    flush();
  }
}

/** A raised bed: kerb stones mitred round it, soil and rough grass crowned within. */
function addBed(sheet: SheetBuilder, bed: YardBed, index: number): void {
  const ring = (inset: number, y: number): Vertex[] => [
    [bed.minX + inset, y, bed.minZ + inset],
    [bed.maxX - inset, y, bed.minZ + inset],
    [bed.maxX - inset, y, bed.maxZ - inset],
    [bed.minX + inset, y, bed.maxZ - inset],
  ];
  const { kerb, bed: grass } = YARD_SHEET;
  const { width, top } = BED_KERB;
  const face = top - GROUND;
  const round = 0.02;
  const start = slide(index + 11);
  const foot = ring(0, GROUND);
  const shoulder = ring(0, top - round);
  const lip = ring(round, top);
  const back = ring(width, top);
  const soil = ring(width, BED_SOIL.edge - 0.03);
  const out: Vertex[] = [
    [0, 0, -1],
    [1, 0, 0],
    [0, 0, 1],
    [-1, 0, 0],
  ];
  // Across the kerb band: its face takes the lower part, its top the rest.
  const v = (metres: number) => kerb.from + Math.min(kerb.width, metres);
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    const n = out[i];
    const from = start + i * 1.3;
    // A joint runs straight up the face and over the top, so both read the same
    // metre along the stone however far a mitre has drawn an edge in.
    const u = (ring: Vertex[]) =>
      [ring[i], ring[j]].map(
        (p) =>
          from +
          Math.abs(n[0]) * Math.abs(p[2] - foot[i][2]) +
          Math.abs(n[2]) * Math.abs(p[0] - foot[i][0])
      );
    const side = (a: Vertex[], b: Vertex[], va: number, vb: number, normal: Vertex) =>
      sheet.strip([a[i], a[j]], [b[i], b[j]], u(a), va, vb, normal, u(b));
    side(foot, shoulder, v(0), v(face - round), n);
    side(shoulder, lip, v(face - round), v(face), [
      n[0] * Math.SQRT1_2,
      Math.SQRT1_2,
      n[2] * Math.SQRT1_2,
    ]);
    side(lip, back, v(face), v(face + width - round), UP);
    side(back, soil, v(0.06), v(0), [-n[0], 0, -n[2]]);
  }
  // The planting: a low swell along the bed, a little uneven, down to the kerb.
  const alongX = bed.maxX - bed.minX > bed.maxZ - bed.minZ;
  const x0 = bed.minX + width;
  const x1 = bed.maxX - width;
  const z0 = bed.minZ + width;
  const z1 = bed.maxZ - width;
  const length = alongX ? x1 - x0 : z1 - z0;
  const across = alongX ? z1 - z0 : x1 - x0;
  const steps = Math.max(3, Math.round(length / 1.6));
  const rows = [0, 0.16, 0.36, 0.64, 0.84, 1];
  const place = (s: number, t: number): Vertex => {
    const x = alongX ? x0 + length * s : x0 + across * t;
    const z = alongX ? z0 + across * t : z0 + length * s;
    return [x, bedSoilHeight(bed, x, z), z];
  };
  for (let r = 0; r + 1 < rows.length; r += 1) {
    const line = (t: number) => Array.from({ length: steps + 1 }, (_, i) => place(i / steps, t));
    const u = Array.from({ length: steps + 1 }, (_, i) => start + (i / steps) * length);
    const slope = (rows[r] + rows[r + 1]) / 2 - 0.5;
    // The swell is a few centimetres in metres: enough lean to catch low sun.
    const lean = slope * 0.22;
    const n = Math.hypot(1, lean);
    const normal: Vertex = alongX ? [0, 1 / n, lean / n] : [lean / n, 1 / n, 0];
    sheet.strip(
      line(rows[r]),
      line(rows[r + 1]),
      u,
      grass.from + grass.width * rows[r],
      grass.from + grass.width * rows[r + 1],
      normal
    );
  }
}

/**
 * Setts, gutters, edgings and planted beds: everything on the trim sheet. The
 * setts carry the light the hall's windows throw on them (`windowSpill.ts`).
 */
export function buildYardPavingGeometry(solidWalls = false): THREE.BufferGeometry {
  const sheet = new SheetBuilder();
  SETT_RUNS.forEach((run, index) => addSettRun(sheet, run, index));
  const lit = sheet.points;
  addLaneEdging(sheet, 'shipping');
  addLaneEdging(sheet, 'receiving');
  YARD_BEDS.forEach((bed, index) => addBed(sheet, bed, index));
  const geometry = sheet.build();
  const at = geometry.getAttribute('position');
  const light = new Float32Array(at.count);
  for (let i = 0; i < lit; i += 1) light[i] = windowSpillAt(at.getX(i), at.getZ(i), solidWalls);
  geometry.setAttribute('windowLight', new THREE.BufferAttribute(light, 1));
  return geometry;
}

/** One yard's tarmac, on the valley road's own texture coordinates. */
export function buildYardLaneGeometry(side: YardSide): THREE.BufferGeometry {
  // Outer edges first, then holes: the tracer keeps tarmac on the left of both.
  const area = (loop: readonly PlanPoint[]) =>
    loop.reduce((sum, [x, z], i) => {
      const [nx, nz] = loop[(i + 1) % loop.length];
      return sum + x * nz - nx * z;
    }, 0);
  const loops = [...yardLaneLoops(side)].sort((a, b) => area(b) - area(a));
  const rings = loops.map((loop) => loop.map(([x, z]) => new THREE.Vector2(x, z)));
  const [contour, ...holes] = rings;
  const faces = THREE.ShapeUtils.triangulateShape(contour, holes);
  const points = rings.flat();
  const position = new Float32Array(points.length * 3);
  const normal = new Float32Array(points.length * 3);
  const uv = new Float32Array(points.length * 2);
  points.forEach(({ x, y: z }, i) => {
    position.set([x, GROUND, z], i * 3);
    normal[i * 3 + 1] = 1;
    // The road planes' own mapping (`TruckBay.tsx`): 16 m wide, 120 m long.
    if (side === 'shipping') uv.set([(x - 12) / 16, (225 - z) / 120], i * 2);
    else uv.set([(x + 28) / 16, (-105 - z) / 120], i * 2);
  });
  const index: number[] = [];
  for (const [a, b, c] of faces) {
    const p = points[a];
    const q = points[b];
    const r = points[c];
    const turn = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    // Upward in a frame whose second axis is z runs the other way round.
    if (turn > 0) index.push(a, c, b);
    else index.push(a, b, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}
