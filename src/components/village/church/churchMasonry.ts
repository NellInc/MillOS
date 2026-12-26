/**
 * Plane-faced building work for the parish church (ART F4): panels, prisms,
 * swept mouldings and pointed arches, all written into one indexed geometry.
 *
 * Every point is in metres and every face takes its picture from where it
 * stands: a wall's courses follow its height and a roof's slates climb its
 * slope, so faces that meet agree without any bookkeeping. A band of the sheet
 * cannot repeat by itself, so faces are cut wherever one repeat ends.
 */
import * as THREE from 'three';
import {
  CHURCH_BANDS,
  CHURCH_SHEET_HEIGHT,
  SHEET_METRES,
  type ChurchBand,
} from '../../../textures/parishChurchTextures';

export type P3 = readonly [number, number, number];
export type P2 = readonly [number, number];
type Tint = readonly [number, number, number];

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: P3): P3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A wall to build on: `s` runs along it, `t` up it and `n` out of it. */
export interface Frame {
  readonly o: P3;
  readonly s: P3;
  readonly t: P3;
  readonly n: P3;
}
/** An upright frame whose face looks along (nx, nz). */
export const wallFrame = (o: P3, nx: number, nz: number): Frame => ({
  o,
  n: [nx, 0, nz],
  t: [0, 1, 0],
  s: [nz, 0, -nx],
});
export const onFrame = (f: Frame, s: number, t: number, d = 0): P3 => [
  f.o[0] + f.s[0] * s + f.t[0] * t + f.n[0] * d,
  f.o[1] + f.s[1] * s + f.t[1] * t + f.n[1] * d,
  f.o[2] + f.s[2] * s + f.t[2] * t + f.n[2] * d,
];

const area2 = (points: readonly P2[]) =>
  points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2;

/** The part of a polygon on one side of a line: keep where axis value >= limit (or <=). */
export function clipPolygon(points: readonly P2[], axis: 0 | 1, limit: number, above: boolean) {
  const inside = (p: P2) => (above ? p[axis] >= limit - 1e-9 : p[axis] <= limit + 1e-9);
  const result: P2[] = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    if (inside(p)) result.push(p);
    if (inside(p) !== inside(q)) {
      const k = (limit - p[axis]) / (q[axis] - p[axis]);
      result.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
    }
  });
  return result;
}

export interface PanelOptions {
  /** Which way the face looks; the points may then be listed either way round. */
  out?: P3;
  holes?: readonly (readonly P3[])[];
  /** Turn the picture a quarter, for boards that stand on end. */
  turn?: boolean;
  /** Set when the outline is not convex. */
  concave?: boolean;
  /** Which way a timber's grain runs; its face is then one plank, not boards. */
  grain?: P3;
}

export class ChurchMasonry {
  private position: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];
  private color: number[] = [];
  private index: number[] = [];

  get triangles() {
    return this.index.length / 3;
  }

  /** One flat face. */
  panel(points: readonly P3[], band: ChurchBand, tint: Tint, options: PanelOptions = {}) {
    let n: P3 = [0, 0, 0];
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      const c = cross(sub(p, points[0]), sub(q, points[0]));
      n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]];
    });
    if (Math.hypot(...n) < 1e-9) return;
    n = unit(n);
    if (options.out && dot(n, options.out) < 0) n = [-n[0], -n[1], -n[2]];
    // A level face reads along x and z; any other reads along and up itself.
    const level = Math.abs(n[1]) > 0.98;
    let along: P3 = level
      ? unit([1 - n[0] * n[0], -n[0] * n[1], -n[0] * n[2]])
      : unit(cross([0, 1, 0], n));
    let up: P3 = unit(cross(n, along));
    if (options.turn) [along, up] = [up, [-along[0], -along[1], -along[2]]];
    // A face across the grain is an end: it keeps the usual lie.
    const grain = options.grain && unit(options.grain);
    const down = grain ? dot(grain, n) : 1;
    const grained = Math.abs(down) < 0.9;
    if (grain && grained) {
      along = unit([grain[0] - n[0] * down, grain[1] - n[1] * down, grain[2] - n[2] * down]);
      up = unit(cross(n, along));
    }
    const lift = dot(points[0], n);
    const { from, to, metres } = CHURCH_BANDS[band];
    const span = (axis: P3) => {
      const reach = points.map((p) => dot(p, axis));
      return [Math.min(...reach), Math.max(...reach)];
    };
    // Dressed stone has no courses: lay its long way along the sheet, and start
    // the picture where the face starts, so a moulding is not cut up for nothing.
    let base = 0;
    if (band === 'dressed') {
      const [a0, a1] = span(along);
      const [b0, b1] = span(up);
      if (b1 - b0 > a1 - a0) [along, up] = [up, [-along[0], -along[1], -along[2]]];
    }
    if (band === 'dressed' || band === 'oak') [base] = span(up);
    if (grained) {
      // Set the timber in the middle of a plank, so no joint is drawn along it.
      const [low, high] = span(up);
      base = (low + high) / 2 - metres / 6;
    }
    const flat = (p: P3): P2 => [dot(p, along), dot(p, up) - base];
    const outline = points.map(flat);
    const pieces: P2[][] = [];
    if (options.holes?.length || options.concave) {
      const contour = outline.map((p) => new THREE.Vector2(...p));
      const holes = (options.holes ?? []).map((h) => h.map((p) => new THREE.Vector2(...flat(p))));
      const all = [contour, ...holes].flat();
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, holes))
        pieces.push([a, b, c].map((i) => [all[i].x, all[i].y] as const));
    } else pieces.push(outline);
    const seen = new Map<string, number>();
    const half = 0.5 / CHURCH_SHEET_HEIGHT;
    const v0 = from / CHURCH_SHEET_HEIGHT + half;
    const v1 = to / CHURCH_SHEET_HEIGHT - half;
    for (const raw of pieces) {
      const piece = area2(raw) < 0 ? [...raw].reverse() : raw;
      const low = Math.min(...piece.map((p) => p[1]));
      const high = Math.max(...piece.map((p) => p[1]));
      // The plain band is one colour, so it never repeats.
      const plain = band === 'plain';
      const first = plain ? 0 : Math.floor(low / metres + 1e-6);
      const last = plain ? 1 : Math.max(first + 1, Math.ceil(high / metres - 1e-6));
      for (let k = first; k < last; k++) {
        let part: P2[] = [...piece];
        if (k > first) part = clipPolygon(part, 1, k * metres, true);
        if (k < last - 1) part = clipPolygon(part, 1, (k + 1) * metres, false);
        if (part.length < 3 || Math.abs(area2(part)) < 1e-7) continue;
        const ids = part.map(([s, t]) => {
          const key = `${k}|${s.toFixed(4)}|${t.toFixed(4)}`;
          const known = seen.get(key);
          if (known !== undefined) return known;
          const id = this.position.length / 3;
          seen.set(key, id);
          this.position.push(
            along[0] * s + up[0] * (t + base) + n[0] * lift,
            along[1] * s + up[1] * (t + base) + n[1] * lift,
            along[2] * s + up[2] * (t + base) + n[2] * lift
          );
          this.normal.push(...n);
          const rise = plain ? 0.5 : Math.min(1, Math.max(0, t / metres - k));
          this.uv.push(s / SHEET_METRES, v0 + (v1 - v0) * rise);
          this.color.push(...tint);
          return id;
        });
        for (let i = 1; i < ids.length - 1; i++) this.index.push(ids[0], ids[i], ids[i + 1]);
      }
    }
  }

  /** A face drawn on a wall frame at depth `d`, looking out of the wall (or in). */
  face(
    f: Frame,
    outline: readonly P2[],
    d: number,
    band: ChurchBand,
    tint: Tint,
    options: {
      holes?: readonly (readonly P2[])[];
      turn?: boolean;
      concave?: boolean;
      back?: boolean;
      grain?: P3;
    } = {}
  ) {
    this.panel(
      outline.map(([s, t]) => onFrame(f, s, t, d)),
      band,
      tint,
      {
        turn: options.turn,
        concave: options.concave,
        grain: options.grain,
        holes: options.holes?.map((h) => h.map(([s, t]) => onFrame(f, s, t, d))),
        out: options.back ? [-f.n[0], -f.n[1], -f.n[2]] : f.n,
      }
    );
  }

  /**
   * An outline given thickness from depth `d0` to `d1`. The back is left off
   * unless asked for; `skip` names edges nobody can see.
   */
  prism(
    f: Frame,
    points: readonly P2[],
    d0: number,
    d1: number,
    band: ChurchBand,
    tint: Tint,
    options: {
      back?: boolean;
      noFront?: boolean;
      concave?: boolean;
      turn?: boolean;
      edge?: ChurchBand;
      grain?: P3;
      skip?: (edge: number) => boolean;
    } = {}
  ) {
    const outline = area2(points) < 0 ? [...points].reverse() : points;
    if (!options.noFront) this.face(f, outline, d1, band, tint, { ...options, back: false });
    if (options.back) this.face(f, outline, d0, band, tint, { ...options, back: true });
    outline.forEach((p, i) => {
      if (options.skip?.(i)) return;
      const q = outline[(i + 1) % outline.length];
      const ds = q[0] - p[0];
      const dt = q[1] - p[1];
      const out: P3 = [
        f.s[0] * dt - f.t[0] * ds,
        f.s[1] * dt - f.t[1] * ds,
        f.s[2] * dt - f.t[2] * ds,
      ];
      this.panel(
        [onFrame(f, ...p, d0), onFrame(f, ...q, d0), onFrame(f, ...q, d1), onFrame(f, ...p, d1)],
        options.edge ?? band,
        tint,
        { out, turn: options.turn, grain: options.grain }
      );
    });
  }

  /** An upright box by its corners, without its underside. */
  box(
    min: P3,
    max: P3,
    band: ChurchBand,
    tint: Tint,
    options: { under?: boolean; turn?: boolean } = {}
  ) {
    const f = wallFrame([0, 0, 0], 0, 1);
    this.prism(
      f,
      [
        [min[0], min[1]],
        [max[0], min[1]],
        [max[0], max[1]],
        [min[0], max[1]],
      ],
      min[2],
      max[2],
      band,
      tint,
      { back: true, turn: options.turn, skip: options.under ? undefined : (edge) => edge === 0 }
    );
  }

  /**
   * A moulding carried round a run of walls and mitred at the corners. The
   * ground path is walked with the outside on its left as seen from above
   * (+x across the back, +z up the street side); the profile gives (out, y)
   * from its lowest point round the outside to its top.
   */
  skirt(path: readonly P2[], profile: readonly P2[], band: ChurchBand, tint: Tint, closed = false) {
    const count = closed ? path.length : path.length - 1;
    const outward = Array.from({ length: count }, (_, i) => {
      const a = path[i];
      const b = path[(i + 1) % path.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] as const;
    });
    const mitre = path.map((_, i) => {
      const before = closed ? outward[(i + count - 1) % count] : outward[Math.max(0, i - 1)];
      const after = closed ? outward[i % count] : outward[Math.min(count - 1, i)];
      const k = 1 + before[0] * after[0] + before[1] * after[1];
      return [(before[0] + after[0]) / k, (before[1] + after[1]) / k] as const;
    });
    const at = (i: number, [out, y]: P2): P3 => [
      path[i][0] + mitre[i][0] * out,
      y,
      path[i][1] + mitre[i][1] * out,
    ];
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % path.length;
      for (let k = 0; k < profile.length - 1; k++) {
        const p = profile[k];
        const q = profile[k + 1];
        const rise = q[1] - p[1];
        this.panel([at(i, p), at(j, p), at(j, q), at(i, q)], band, tint, {
          out: [outward[i][0] * rise, p[0] - q[0], outward[i][1] * rise],
        });
      }
    }
    if (closed) return;
    for (const [i, o] of [
      [0, outward[0]],
      [path.length - 1, outward[count - 1]],
    ] as const)
      this.panel(
        profile.map((p) => at(i, p)),
        band,
        tint,
        { out: i ? [-o[1], 0, o[0]] : [o[1], 0, -o[0]], concave: true }
      );
  }

  /** A flat-sided bar that follows a line drawn on a wall frame. */
  bar(
    f: Frame,
    line: readonly P2[],
    width: number,
    d0: number,
    d1: number,
    band: ChurchBand,
    tint: Tint,
    closed = false,
    /** Set when the line's left side (a ring's inner one, an arch's outer) cannot be seen. */
    hideLeft = false,
    grain?: P3
  ) {
    const [left, right] = [
      offsetLine(line, width / 2, closed),
      offsetLine(line, -width / 2, closed),
    ];
    if (closed) {
      const [wide, narrow] =
        Math.abs(area2(left)) > Math.abs(area2(right)) ? [left, right] : [right, left];
      this.face(f, wide, d1, band, tint, { holes: [narrow], grain });
    } else
      this.face(f, [...left, ...[...right].reverse()], d1, band, tint, { concave: true, grain });
    const count = closed ? line.length : line.length - 1;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % line.length;
      const ds = line[j][0] - line[i][0];
      const dt = line[j][1] - line[i][1];
      for (const [edge, sign] of [
        [left, 1],
        [right, -1],
      ] as const) {
        if (hideLeft && sign > 0) continue;
        this.panel(
          [
            onFrame(f, ...edge[i], d0),
            onFrame(f, ...edge[j], d0),
            onFrame(f, ...edge[j], d1),
            onFrame(f, ...edge[i], d1),
          ],
          band,
          tint,
          {
            grain,
            out: [
              sign * (-f.s[0] * dt + f.t[0] * ds),
              sign * (-f.s[1] * dt + f.t[1] * ds),
              sign * (-f.s[2] * dt + f.t[2] * ds),
            ],
          }
        );
      }
    }
  }

  /** The side of an opening cut in a wall, from the wall's face back to `depth`. */
  reveal(
    f: Frame,
    front: readonly P2[],
    back: readonly P2[],
    d0: number,
    d1: number,
    band: ChurchBand,
    tint: Tint
  ) {
    const middle = front.reduce<P2>(
      (m, p) => [m[0] + p[0] / front.length, m[1] + p[1] / front.length],
      [0, 0]
    );
    front.forEach((p, i) => {
      const j = (i + 1) % front.length;
      const q = front[j];
      const s = middle[0] - (p[0] + q[0]) / 2;
      const t = middle[1] - (p[1] + q[1]) / 2;
      this.panel(
        [
          onFrame(f, ...p, d0),
          onFrame(f, ...q, d0),
          onFrame(f, ...back[j], d1),
          onFrame(f, ...back[i], d1),
        ],
        band,
        tint,
        { out: [f.s[0] * s + f.t[0] * t, f.s[1] * s + f.t[1] * t, f.s[2] * s + f.t[2] * t] }
      );
    });
  }

  /** An upright round bar, hexagonal or more, without ends. */
  post(
    x: number,
    z: number,
    y0: number,
    y1: number,
    r0: number,
    r1: number,
    sides: number,
    band: ChurchBand,
    tint: Tint
  ) {
    for (let i = 0; i < sides; i++) {
      const [a, b] = [i, i + 1].map((k) => (k / sides) * Math.PI * 2);
      this.panel(
        [
          [x + Math.cos(a) * r0, y0, z + Math.sin(a) * r0],
          [x + Math.cos(b) * r0, y0, z + Math.sin(b) * r0],
          [x + Math.cos(b) * r1, y1, z + Math.sin(b) * r1],
          [x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1],
        ],
        band,
        tint,
        { out: [Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2)] }
      );
    }
  }

  finish(name: string): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.name = name;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    geometry.setIndex(this.index);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** A line moved sideways by `distance` (to its left), mitred at each turn. */
export function offsetLine(line: readonly P2[], distance: number, closed = false): P2[] {
  const n = line.length;
  return line.map((p, i) => {
    const before = closed ? line[(i + n - 1) % n] : line[Math.max(0, i - 1)];
    const after = closed ? line[(i + 1) % n] : line[Math.min(n - 1, i + 1)];
    const side = (a: P2, b: P2): P2 | null => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return l < 1e-9 ? null : [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    };
    const a = side(before, p) ?? side(p, after)!;
    const b = side(p, after) ?? a;
    const k = Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + ((a[0] + b[0]) / k) * distance, p[1] + ((a[1] + b[1]) / k) * distance];
  });
}

/** An equal-sided pointed arch: up the left jamb, over the point, down the right. */
export function pointedArch(
  centre: number,
  width: number,
  sill: number,
  spring: number,
  steps: number
): P2[] {
  const points: P2[] = [[centre - width / 2, sill]];
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI - (i / steps) * (Math.PI / 3);
    points.push([centre + width / 2 + Math.cos(a) * width, spring + Math.sin(a) * width]);
  }
  for (let i = steps - 1; i >= 0; i--) {
    const a = (i / steps) * (Math.PI / 3);
    points.push([centre - width / 2 + Math.cos(a) * width, spring + Math.sin(a) * width]);
  }
  points.push([centre + width / 2, sill]);
  return points;
}
/** Height of an equal-sided arch above its springing. */
export const archRise = (width: number) => (width * Math.sqrt(3)) / 2;

export const circle = (s: number, t: number, r: number, count: number, turn = 0): P2[] =>
  Array.from({ length: count }, (_, i) => {
    const a = ((i + turn) / count) * Math.PI * 2;
    return [s + Math.cos(a) * r, t + Math.sin(a) * r];
  });
