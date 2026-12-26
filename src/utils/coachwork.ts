/**
 * COACHWORK: vehicle bodies as one analytic skin, with real openings in it.
 *
 * A body is a stack of plan outlines up its height (`BodyRing`): rounded front
 * and back corners, a bowed front, sides that lean in. `bodySkin` gives a point
 * and an outward direction anywhere on it, and everything else is cut from or
 * laid on that one surface, so a window's frame, its glass, its rubber and the
 * gold line under it all meet: `skinPanels` lays the sheet metal round windows
 * and wheel arches, `skinPatch` cuts the pane, `bead` runs a moulding along it.
 *
 * Position round the body is `u`, in eight sections: 0-1 the +x side from back
 * to front, 1-2 the front corner, 2-3 the front from +x to -x, 3-4 the other
 * front corner, 4-5 the -x side from front to back, 5-6, 6-7 and 7-8 the back.
 * Height is `y` in metres. +z is forwards. Geometry only: build once, keep.
 */
import * as THREE from 'three';

export interface BodyRing {
  readonly y: number;
  /** Half the width. */
  readonly w: number;
  /** z of the front and of the back. */
  readonly f: number;
  readonly b: number;
  /** Plan radius of the front and back corners. */
  readonly rf: number;
  readonly rb: number;
  /** How far the front bows forward at the middle. */
  readonly bow?: number;
}

export type SkinPoint = readonly [u: number, y: number];
export type Vec3 = readonly [number, number, number];

export interface BodySkin {
  readonly rings: readonly BodyRing[];
  /** The plan at a height, between the rings above and below. */
  ring(y: number): BodyRing;
  at(u: number, y: number, out?: number): THREE.Vector3;
  normal(u: number, y: number): THREE.Vector3;
  /** `u` of a point on a side at `z`, or on the front or back at `x`. */
  side(side: -1 | 1, z: number, y: number): number;
  front(x: number, y: number): number;
  back(x: number, y: number): number;
}

const HALF_PI = Math.PI / 2;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function bodySkin(rings: readonly BodyRing[]): BodySkin {
  const last = rings.length - 1;
  const ring = (y: number): BodyRing => {
    let i = 0;
    while (i < last - 1 && y > rings[i + 1].y) i += 1;
    const a = rings[i];
    const c = rings[Math.min(last, i + 1)];
    const t = c.y > a.y ? clamp01((y - a.y) / (c.y - a.y)) : 0;
    return {
      y: mix(a.y, c.y, t),
      w: mix(a.w, c.w, t),
      f: mix(a.f, c.f, t),
      b: mix(a.b, c.b, t),
      rf: mix(a.rf, c.rf, t),
      rb: mix(a.rb, c.rb, t),
      bow: mix(a.bow ?? 0, c.bow ?? 0, t),
    };
  };
  const plan = (r: BodyRing, u: number): [number, number] => {
    const lap = ((u % 8) + 8) % 8;
    const section = Math.floor(lap);
    const t = lap - section;
    const { w, f, b, rf, rb } = r;
    const bow = r.bow ?? 0;
    const turn = t * HALF_PI;
    switch (section) {
      case 0:
        return [w, mix(b + rb, f - rf, t)];
      case 1:
        return [w - rf + rf * Math.cos(turn), f - rf + rf * Math.sin(turn)];
      case 2: {
        const x = mix(w - rf, -(w - rf), t);
        return [x, f + bow * (1 - (2 * t - 1) ** 2)];
      }
      case 3:
        return [-(w - rf) - rf * Math.sin(turn), f - rf + rf * Math.cos(turn)];
      case 4:
        return [-w, mix(f - rf, b + rb, t)];
      case 5:
        return [-w + rb - rb * Math.cos(turn), b + rb - rb * Math.sin(turn)];
      case 6:
        return [mix(-(w - rb), w - rb, t), b];
      default:
        return [w - rb + rb * Math.sin(turn), b + rb - rb * Math.cos(turn)];
    }
  };
  const point = (u: number, y: number) => {
    const [x, z] = plan(ring(y), u);
    return new THREE.Vector3(x, y, z);
  };
  const bottom = rings[0].y;
  const top = rings[last].y;
  const normal = (u: number, y: number) => {
    const du = 1e-3;
    const dy = 2e-3;
    const round = point(u + du, y).sub(point(u - du, y));
    const up = point(u, Math.min(top, y + dy)).sub(point(u, Math.max(bottom, y - dy)));
    return up.cross(round).normalize();
  };
  return {
    rings,
    ring,
    normal,
    at: (u, y, out = 0) => {
      const p = point(u, y);
      return out ? p.addScaledVector(normal(u, y), out) : p;
    },
    side: (side, z, y) => {
      const r = ring(y);
      const t = clamp01((z - (r.b + r.rb)) / (r.f - r.rf - r.b - r.rb));
      return side > 0 ? t : 5 - t;
    },
    front: (x, y) => {
      const r = ring(y);
      return 2 + clamp01(0.5 - x / (2 * (r.w - r.rf)));
    },
    back: (x, y) => {
      const r = ring(y);
      return 6 + clamp01(0.5 + x / (2 * (r.w - r.rb)));
    },
  };
}

/** A grid of points as an indexed surface, its normals from `normalAt`. */
function gridGeometry(
  columns: readonly (readonly THREE.Vector3[])[],
  normals: readonly (readonly THREE.Vector3[])[],
  flip = false
): THREE.BufferGeometry {
  const rows = columns[0].length;
  const positions: number[] = [];
  const directions: number[] = [];
  const uv: number[] = [];
  columns.forEach((column, i) =>
    column.forEach((p, j) => {
      const n = normals[i][j];
      positions.push(p.x, p.y, p.z);
      directions.push(flip ? -n.x : n.x, flip ? -n.y : n.y, flip ? -n.z : n.z);
      uv.push(i / Math.max(1, columns.length - 1), j / Math.max(1, rows - 1));
    })
  );
  const index: number[] = [];
  for (let i = 0; i + 1 < columns.length; i += 1)
    for (let j = 0; j + 1 < rows; j += 1) {
      const a = i * rows + j;
      const b = a + rows;
      const open = columns[i][j].distanceToSquared(columns[i][j + 1]) > 1e-10;
      const wide = columns[i + 1][j].distanceToSquared(columns[i + 1][j + 1]) > 1e-10;
      if (open) index.push(...(flip ? [a, b, a + 1] : [a, a + 1, b]));
      if (wide) index.push(...(flip ? [b, b + 1, a + 1] : [b, a + 1, b + 1]));
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(directions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

const CORNER_STEPS = 5;

/** The places a strip from `from` to `to` bends, and so needs a column. */
export function skinColumns(from: number, to: number, extra: readonly number[] = []): number[] {
  const at = new Set<number>([from, to]);
  for (const u of extra) if (u > from + 1e-6 && u < to - 1e-6) at.add(u);
  for (let section = Math.floor(from); section < to; section += 1) {
    const kind = ((section % 8) + 8) % 8;
    const steps = kind % 2 ? CORNER_STEPS : kind === 2 ? 6 : 1;
    for (let k = 0; k <= steps; k += 1) {
      const u = section + k / steps;
      if (u > from + 1e-6 && u < to - 1e-6) at.add(u);
    }
  }
  return [...at].sort((a, b) => a - b).filter((u, i, all) => i === 0 || u - all[i - 1] > 1e-6);
}

type Edge = number | ((u: number) => number);
const edgeAt = (edge: Edge, u: number) => (typeof edge === 'number' ? edge : edge(u));

interface PatchOptions {
  readonly from: number;
  readonly to: number;
  readonly low: Edge;
  readonly high: Edge;
  /** More columns, for edges that curve. */
  readonly columns?: readonly number[];
  /** Metres proud of the skin; negative is inside. */
  readonly out?: number;
  /** Faces inwards instead. */
  readonly inside?: boolean;
}

/** One piece of the skin between two heights, which may follow a curve. */
export function skinPatch(skin: BodySkin, options: PatchOptions): THREE.BufferGeometry {
  const { from, to, low, high, columns = [], out = 0, inside = false } = options;
  const us = skinColumns(from, to, columns);
  const lowest = Math.min(...us.map((u) => edgeAt(low, u)));
  const highest = Math.max(...us.map((u) => edgeAt(high, u)));
  // A row at every ring the patch meets anywhere, held within its edges, so two
  // patches that share an upright edge bend at the same heights and never gape.
  const bends = skin.rings.map((r) => r.y).filter((y) => y > lowest + 1e-4 && y < highest - 1e-4);
  const heights = us.map((u) => {
    const [from, to] = [edgeAt(low, u), edgeAt(high, u)];
    return [from, ...bends.map((y) => Math.max(from, Math.min(to, y))), to];
  });
  const points = us.map((u, i) => heights[i].map((y) => skin.at(u, y, out)));
  const normals = us.map((u, i) => heights[i].map((y) => skin.normal(u, y)));
  return gridGeometry(points, normals, inside);
}

/** A window or hatch: straight sides at two values of `u`, rounded corners. */
export interface SkinOpening {
  readonly from: number;
  readonly to: number;
  readonly bottom: (u: number) => number;
  readonly top: (u: number) => number;
  readonly columns: readonly number[];
  /** Its outline, once round, for a rubber or a frame. */
  readonly loop: readonly SkinPoint[];
}

export function skinOpening(
  skin: BodySkin,
  from: number,
  to: number,
  low: number,
  high: number,
  radius = 0
): SkinOpening {
  const middle = (low + high) / 2;
  // Metres along the skin from the opening's start, by columns, so corners are
  // round in metres on a flat side and on a bowed front alike.
  const table = skinColumns(
    from,
    to,
    Array.from({ length: 41 }, (_, i) => mix(from, to, i / 40))
  );
  const lengths = [0];
  for (let i = 1; i < table.length; i += 1)
    lengths.push(
      lengths[i - 1] + skin.at(table[i], middle).distanceTo(skin.at(table[i - 1], middle))
    );
  const whole = lengths[lengths.length - 1];
  const metres = (u: number) => {
    let i = 1;
    while (i < table.length - 1 && u > table[i]) i += 1;
    const t = (u - table[i - 1]) / (table[i] - table[i - 1]);
    return mix(lengths[i - 1], lengths[i], clamp01(t));
  };
  const atMetres = (d: number) => {
    let i = 1;
    while (i < table.length - 1 && d > lengths[i]) i += 1;
    const t = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
    return mix(table[i - 1], table[i], clamp01(t));
  };
  const r = Math.min(radius, whole / 2 - 1e-3, (high - low) / 2 - 1e-3);
  const inset = (u: number) => {
    if (r <= 0) return 0;
    const d = metres(u);
    const near = Math.min(d, whole - d);
    return near >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - near) ** 2));
  };
  const columns: number[] = [];
  if (r > 0)
    for (let k = 1; k <= 4; k += 1) {
      const d = r * (1 - Math.cos((k / 4) * HALF_PI));
      columns.push(atMetres(d), atMetres(whole - d));
    }
  const bottom = (u: number) => low + inset(u);
  const top = (u: number) => high - inset(u);
  const across = skinColumns(from, to, columns);
  return {
    from,
    to,
    bottom,
    top,
    columns,
    loop: [
      ...across.map((u): SkinPoint => [u, bottom(u)]),
      ...[...across].reverse().map((u): SkinPoint => [u, top(u)]),
    ],
  };
}

/** A wheel arch in one side: a half circle over the axle. */
export interface SkinArch {
  readonly from: number;
  readonly to: number;
  readonly top: (u: number) => number;
  readonly columns: readonly number[];
  readonly loop: readonly SkinPoint[];
}

export function skinArch(
  skin: BodySkin,
  side: -1 | 1,
  z: number,
  y: number,
  radius: number,
  /** The skin's lower edge: the arch is cut from here up. */
  base: number
): SkinArch {
  const rise = Math.max(0, base - y);
  const half = Math.sqrt(radius * radius - rise * rise);
  const zAt = (u: number) => skin.at(u, y + radius * 0.6).z;
  const steps = 14;
  const start = Math.asin(rise / radius);
  const loop = Array.from({ length: steps + 1 }, (_, i): SkinPoint => {
    const angle = mix(start, Math.PI - start, i / steps);
    const height = y + radius * Math.sin(angle);
    return [skin.side(side, z + radius * Math.cos(angle), height), height];
  }).sort((a, b) => a[0] - b[0]);
  const ends = [skin.side(side, z - half, base), skin.side(side, z + half, base)];
  return {
    from: Math.min(...ends),
    to: Math.max(...ends),
    top: (u) => {
      const dz = zAt(u) - z;
      return Math.max(base, y + Math.sqrt(Math.max(0, radius * radius - dz * dz)));
    },
    columns: loop.map(([u]) => u),
    loop,
  };
}

/** The sheet metal of one strip, laid round its openings and arches. */
export function skinPanels(
  skin: BodySkin,
  options: PatchOptions & {
    readonly openings?: readonly SkinOpening[];
    readonly arches?: readonly SkinArch[];
  }
): THREE.BufferGeometry[] {
  const { from, to, low, high, openings = [], arches = [] } = options;
  const cuts = [...openings, ...arches].flatMap((hole) => [hole.from, hole.to]);
  const marks = [from, to, ...cuts.filter((u) => u > from + 1e-6 && u < to - 1e-6)].sort(
    (a, b) => a - b
  );
  const panels: THREE.BufferGeometry[] = [];
  for (let i = 0; i + 1 < marks.length; i += 1) {
    const [a, b] = [marks[i], marks[i + 1]];
    if (b - a < 1e-6) continue;
    const middle = (a + b) / 2;
    const over = <T extends { from: number; to: number }>(holes: readonly T[]) =>
      holes.filter((hole) => middle > hole.from && middle < hole.to);
    const arch = over(arches)[0];
    const holes = over(openings).sort((p, q) => p.bottom(middle) - q.bottom(middle));
    const columns = [
      ...(options.columns ?? []),
      ...(arch?.columns ?? []),
      ...holes.flatMap((hole) => hole.columns),
    ];
    let floor: Edge = arch ? (u) => Math.max(edgeAt(low, u), arch.top(u)) : low;
    for (const hole of holes) {
      panels.push(
        skinPatch(skin, { ...options, from: a, to: b, low: floor, high: hole.bottom, columns })
      );
      floor = hole.top;
    }
    panels.push(skinPatch(skin, { ...options, from: a, to: b, low: floor, high, columns }));
  }
  return panels;
}

/** The return round an opening: how thick the body is, seen in its edge. */
export function openingReveal(
  skin: BodySkin,
  loop: readonly SkinPoint[],
  depth: number,
  closed = true
): THREE.BufferGeometry {
  const ring = closed ? [...loop, loop[0]] : [...loop];
  const outer = ring.map(([u, y]) => skin.at(u, y));
  const inner = ring.map(([u, y]) => skin.at(u, y, -depth));
  return strip(outer, inner);
}

/** Flat-shaded quads between two lines of points, facing right of the first line. */
export function strip(
  a: readonly (THREE.Vector3 | Vec3)[],
  b: readonly (THREE.Vector3 | Vec3)[]
): THREE.BufferGeometry {
  const vector = (p: THREE.Vector3 | Vec3) =>
    p instanceof THREE.Vector3 ? p : new THREE.Vector3(p[0], p[1], p[2]);
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i + 1 < a.length; i += 1) {
    const corners = [a[i], b[i], a[i + 1], b[i + 1]].map(vector);
    const base = positions.length / 3;
    corners.forEach((p) => positions.push(p.x, p.y, p.z));
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)
  );
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Half-round section: across, and out from the surface. */
const BEAD: readonly (readonly [number, number])[] = [
  [-0.5, 0],
  [-0.42, 0.62],
  [0, 1],
  [0.42, 0.62],
  [0.5, 0],
];

/** A half-round moulding laid along points, standing `height` off along `normals`. */
export function bead(
  points: readonly THREE.Vector3[],
  normals: readonly THREE.Vector3[],
  width: number,
  height: number,
  closed = false
): THREE.BufferGeometry {
  const n = points.length;
  const columns: THREE.Vector3[][] = [];
  const directions: THREE.Vector3[][] = [];
  const count = closed ? n + 1 : n;
  for (let k = 0; k < count; k += 1) {
    const i = k % n;
    const before = closed ? points[(i - 1 + n) % n] : points[Math.max(0, i - 1)];
    const after = closed ? points[(i + 1) % n] : points[Math.min(n - 1, i + 1)];
    const along = after.clone().sub(before).normalize();
    const out = normals[i];
    const across = along.clone().cross(out).normalize();
    // Widen at a bend, so the moulding keeps its width round a corner.
    const leg = points[(i + 1) % n].clone().sub(points[i]);
    const bend = leg.lengthSq() > 0 && (closed || k < n - 1) ? leg.normalize().dot(along) : 1;
    const wide = width / Math.max(0.6, bend);
    columns.push(
      BEAD.map(([x, h]) =>
        points[i]
          .clone()
          .addScaledVector(across, x * wide)
          .addScaledVector(out, h * height)
      )
    );
    directions.push(
      BEAD.map(([x, h]) =>
        across
          .clone()
          .multiplyScalar(x * 1.9)
          .addScaledVector(out, 0.15 + h)
          .normalize()
      )
    );
  }
  return gridGeometry(columns, directions);
}

/** A moulding along a line on the skin. */
export function skinBead(
  skin: BodySkin,
  line: readonly SkinPoint[],
  width: number,
  height: number,
  { closed = false, out = 0 } = {}
): THREE.BufferGeometry {
  return bead(
    line.map(([u, y]) => skin.at(u, y, out)),
    line.map(([u, y]) => skin.normal(u, y)),
    width,
    height,
    closed
  );
}

/** A level line round the skin. */
export function skinLevel(from: number, to: number, y: Edge): SkinPoint[] {
  return skinColumns(from, to).map((u): SkinPoint => [u, edgeAt(y, u)]);
}

/** The dark well over a wheel, seen past the tyre: its roof and its inner side. */
export function archWell(skin: BodySkin, arch: SkinArch, innerX: number): THREE.BufferGeometry[] {
  const outer = arch.loop.map(([u, y]) => skin.at(u, y, -0.004));
  const side = Math.sign(outer[0].x);
  const inner = outer.map((p) => new THREE.Vector3(side * innerX, p.y, p.z));
  // `u` runs forwards on +x and backwards on -x, so the same order faces the wheel on both.
  const roof = strip(inner, outer);
  const wall = new THREE.BufferGeometry().setFromPoints(inner);
  const index: number[] = [];
  for (let i = 1; i + 1 < inner.length; i += 1) index.push(0, i, i + 1);
  wall.setIndex(index);
  wall.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(inner.length * 2), 2));
  wall.computeVertexNormals();
  return [roof, wall];
}

/** Closes a skin at height `y`, domed by `crown`. `down` makes it a floor. */
export function skinCap(skin: BodySkin, y: number, crown = 0, down = false): THREE.BufferGeometry {
  const us = skinColumns(0, 8).slice(0, -1);
  const rim = us.map((u) => skin.at(u, y));
  const r = skin.ring(y);
  const centre = new THREE.Vector3(0, y, (r.f + r.b) / 2);
  const hoops = crown > 0 ? [1, 0.82, 0.55, 0.25] : [1];
  const positions: number[] = [];
  for (const s of hoops)
    for (const p of rim)
      positions.push(
        centre.x + (p.x - centre.x) * s,
        y + crown * (1 - s * s),
        centre.z + (p.z - centre.z) * s
      );
  const middle = positions.length / 3;
  positions.push(centre.x, y + crown, centre.z);
  const n = rim.length;
  const index: number[] = [];
  const face = (a: number, b: number, c: number) =>
    down ? index.push(a, c, b) : index.push(a, b, c);
  for (let k = 0; k + 1 < hoops.length; k += 1)
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      face(k * n + i, (k + 1) * n + i, k * n + j);
      face(k * n + j, (k + 1) * n + i, (k + 1) * n + j);
    }
  const inner = (hoops.length - 1) * n;
  for (let i = 0; i < n; i += 1) face(inner + i, middle, inner + ((i + 1) % n));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)
  );
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Turned about the x axle, from (radius, across) points; +x is the outer face. */
export function turned(
  profile: readonly (readonly [radius: number, across: number])[],
  segments = 28
): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    profile.map(([r, x]) => new THREE.Vector2(r, x)),
    segments
  ).rotateZ(-HALF_PI);
}

export interface WheelParts {
  /** Matt: tyre, valve and the holes in the disc. */
  readonly tyre: THREE.BufferGeometry[];
  /** Painted steel disc. */
  readonly disc: THREE.BufferGeometry[];
  /** Bright: rim lip, hub cap and nuts. */
  readonly bright: THREE.BufferGeometry[];
}

/**
 * One wheel on the x axle, its outer face to +x: a tyre with rounded shoulders,
 * a dished disc with round holes, a hub cap and nuts.
 */
export function wheelParts(radius: number, width: number, segments = 32): WheelParts {
  const w = width / 2;
  const R = radius;
  const bead = R * 0.62;
  const tyre = turned(
    [
      [bead, w * 0.82],
      [bead + (R - bead) * 0.3, w],
      [bead + (R - bead) * 0.62, w * 1.02],
      [R - 0.022, w * 0.93],
      [R, w * 0.8],
      [R, -w * 0.8],
      [R - 0.022, -w * 0.93],
      [bead + (R - bead) * 0.62, -w * 1.02],
      [bead + (R - bead) * 0.3, -w],
      [bead, -w * 0.82],
    ].reverse() as [number, number][],
    segments
  );
  const disc = turned(
    [
      [bead * 0.94, w * 0.62],
      [bead * 0.86, w * 0.3],
      [bead * 0.72, w * 0.2],
      [bead * 0.5, w * 0.36],
      [bead * 0.32, w * 0.44],
      [0.001, w * 0.44],
    ],
    segments
  );
  const lip = turned(
    [
      [bead * 0.94, w * 0.6],
      [bead * 0.95, w * 0.8],
      [bead * 1.0, w * 0.9],
      [bead * 1.04, w * 0.84],
    ].reverse() as [number, number][],
    segments
  );
  const cap = turned(
    [
      [bead * 0.27, w * 0.42],
      [bead * 0.26, w * 0.58],
      [bead * 0.2, w * 0.7],
      [bead * 0.1, w * 0.76],
      [0.001, w * 0.78],
    ],
    20
  );
  const holes: THREE.BufferGeometry[] = [];
  const nuts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const r = bead * 0.63;
    holes.push(
      new THREE.CircleGeometry(bead * 0.1, 10)
        .rotateY(HALF_PI)
        .rotateZ(0.5)
        .translate(w * 0.272 + 0.006, r, 0)
        .rotateX(a)
    );
  }
  for (let i = 0; i < 6; i += 1) {
    const a = ((i + 0.5) / 6) * Math.PI * 2;
    nuts.push(
      new THREE.CylinderGeometry(0.011, 0.011, 0.026, 6)
        .rotateZ(HALF_PI)
        .translate(w * 0.44 + 0.01, bead * 0.38, 0)
        .rotateX(a)
    );
  }
  const back = new THREE.CircleGeometry(bead * 1.02, 20)
    .rotateY(-HALF_PI)
    .translate(-w * 0.5, 0, 0);
  return { tyre: [tyre, back, ...holes], disc: [disc], bright: [lip, cap, ...nuts] };
}

/** The bright bowl behind a round lamp's glass, its mouth to +z at z 0. */
export function lampBowl(radius: number, segments = 24): THREE.BufferGeometry {
  return turned(
    [
      [radius, 0],
      [radius * 0.86, -radius * 0.2],
      [radius * 0.6, -radius * 0.38],
      [radius * 0.3, -radius * 0.47],
      [0.001, -radius * 0.5],
    ],
    segments
  ).rotateY(-HALF_PI);
}
