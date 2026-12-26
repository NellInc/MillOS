/**
 * Open lattice frames for the belt conveyors (art entry B10).
 *
 * Each run was a solid box half a metre deep with a belt laid on it, so nothing
 * showed what carried the belt or where it went. The box is now what it stood
 * for: a channel under each edge of the belt, an angle along the bottom, posts
 * and diagonals between them, idlers under the carrying side, and the return
 * strand running home underneath on idlers of its own.
 *
 * Frame and idlers take materials the line already draws with, so they batch with
 * the tension units beside them, and the rubber is one mesh as before. All of it
 * stays inside the box's old envelope (2.2 m wide, 0.5 m deep), except the
 * nose of the one belt end that is free.
 *
 * Frame: metres about the belt group, whose floor is y -0.5 and whose carrying
 * surface is y 0.35. Local +x is the way the cargo goes.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { floorOn } from '../../constants/floorFinish';
import { CONVEYOR_LAYOUT } from '../../constants/siteLayout';

type Parts = THREE.BufferGeometry[];

/**
 * A belt as wide as its sacks need. The belts were 2 m of rubber, a road with one
 * row of sacks down the middle; a sack is 0.39 m across, and a mill carries it on
 * 0.6 m between two guides (`beltGuides.ts`).
 */
// ART finFloor: the 2.2 m frame goes when finFloor is on for good
export const SLIM_BELT = floorOn(4);

/** Section of a lattice, shared with the tests. */
export const BELT_FRAME = {
  /** Outer face of the stringers, as the box's was. */
  outer: SLIM_BELT ? 0.44 : 1.1,
  stringer: { y: [0.125, 0.25], web: 0.018, flange: 0.055 },
  chord: { y: [-0.25, -0.19], leg: 0.06 },
  post: 0.05,
  /** Posts stand on the legs, which are 10 m apart about the middle. */
  bay: 2.5,
  idler: { radius: 0.07, y: 0.18, pitch: 1.25 },
  /** Top face of the return strand, at the bottom of the end pulleys. */
  strand: { y: -0.15, thick: 0.035 },
  /** The legs stand under the channels: the return strand runs between them. */
  leg: { z: SLIM_BELT ? 0.395 : 1.055, thick: 0.09 },
} as const;

export interface BeltRun {
  readonly length: number;
  /** Metres left off each end of the +z and -z sides, where another run crosses. */
  readonly trim?: {
    readonly near: readonly [number, number];
    readonly far: readonly [number, number];
  };
  /** A free end at +x: the belt turns round a pulley there instead of ending square. */
  readonly nose?: boolean;
  /** Metres the whole run stops short at each end, where a curve takes the sacks. */
  readonly cut?: readonly [number, number];
}

const HALF_WIDTH = 1.1;
/** Half the belt's own width. */
export const HALF_BELT = SLIM_BELT ? 0.3 : 1;
/**
 * The transfer starts over the main belt and ends over the shipping one, so its
 * inner side stops at their frames; its outer side closes both corners.
 */
const WIDE_RUNS: readonly BeltRun[] = [
  { length: CONVEYOR_LAYOUT.main.length },
  {
    length: CONVEYOR_LAYOUT.transfer.length,
    trim: { near: [HALF_WIDTH, HALF_WIDTH], far: [0, 0] },
  },
  { length: CONVEYOR_LAYOUT.shipping.length, nose: true },
];
/** Slim runs end where the sacks' 1 m turns begin; a curve of rollers joins them. */
const SLIM_RUNS: readonly BeltRun[] = [
  { length: CONVEYOR_LAYOUT.main.length, cut: [0, 1] },
  { length: CONVEYOR_LAYOUT.transfer.length, cut: [1, 1] },
  { length: CONVEYOR_LAYOUT.shipping.length, cut: [1, 0], nose: true },
];
const RUNS = SLIM_BELT ? SLIM_RUNS : WIDE_RUNS;

export const beltRunOf = (length: number): BeltRun =>
  RUNS.find((run) => run.length === length) ?? { length };

/** Where a run starts and ends along its own x. */
export const beltEnds = ({ length, cut }: BeltRun): readonly [number, number] => [
  -length / 2 + (cut?.[0] ?? 0),
  length / 2 - (cut?.[1] ?? 0),
];

/** The drive: a metre in from the start, clear of a curve if there is one. */
export const beltMotor = (run: BeltRun): { readonly x: number; readonly z: number } => ({
  x: beltEnds(run)[0] + 1,
  z: BELT_FRAME.outer + 0.2,
});

/**
 * How far behind the motor's middle the drum it drives lies: a gearbox at the motor's
 * end turns the shaft into the frame there. The wide belts' motor stands beside its drum.
 */
export const GEARBOX_BACK = SLIM_BELT ? 0.56 : 0;

/** Plain paint takes one texel of the shared steel maps: no print on a 5 cm bar. */
export function plainUv(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2).fill(0.4), 2));
  return geometry;
}

export function join(parts: Parts, name: string): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error(`Cannot assemble ${name}`);
  parts.forEach((part) => part.dispose());
  merged.name = name;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** A rolled section along x: its outline in (z, y), counter-clockwise seen from +x. */
export function rolled(
  parts: Parts,
  outline: readonly (readonly [number, number])[],
  from: number,
  to: number
): void {
  const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(-z, y)));
  const bar = new THREE.ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false, steps: 1 });
  bar.clearGroups();
  parts.push(plainUv(bar.rotateY(Math.PI / 2).translate(from, 0, 0)));
}

/** A square bar between two points, its ends left open: they are always inside another part. */
export function bar(
  parts: Parts,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  width: number,
  thick: number
): void {
  const from = new THREE.Vector3(...a);
  const along = new THREE.Vector3(...b).sub(from);
  const box = new THREE.BoxGeometry(width, along.length(), thick);
  // BoxGeometry's faces run +x -x +y -y +z -z, six indices each.
  const index = Array.from(box.index!.array);
  box.setIndex([...index.slice(0, 12), ...index.slice(24)]);
  box.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize())
  );
  parts.push(plainUv(box.toNonIndexed().translate(...from.addScaledVector(along, 0.5).toArray())));
  box.dispose();
}

export function solid(
  parts: Parts,
  centre: readonly [number, number, number],
  size: readonly [number, number, number]
) {
  parts.push(plainUv(new THREE.BoxGeometry(...size).toNonIndexed().translate(...centre)));
}

/** The posts of one side, `bay` apart about the middle, inside `from`..`to`. */
export function postsAt(from: number, to: number): number[] {
  const { bay } = BELT_FRAME;
  const first = Math.ceil((from + 0.2) / bay);
  const last = Math.floor((to - 0.2) / bay);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * bay);
}

/** Channels, bottom angles, lattice, end members and the motor's stools. */
export function createBeltFrame(run: BeltRun): THREE.BufferGeometry {
  const { trim } = run;
  const [start, end] = beltEnds(run);
  const parts: Parts = [];
  const { outer, stringer, chord, post } = BELT_FRAME;
  const [low, high] = stringer.y;
  const [foot, angleTop] = chord.y;
  for (const side of [1, -1] as const) {
    const [atStart, atEnd] = (side > 0 ? trim?.near : trim?.far) ?? [0, 0];
    const from = start + atStart;
    const to = end - atEnd;
    const w = stringer.web;
    const inner = outer - stringer.flange;
    // A channel with its toes outward: the lip shadows its own web along the whole run.
    const channel: [number, number][] = [
      [inner, low],
      [outer, low],
      [outer, low + w],
      [inner + w, low + w],
      [inner + w, high - w],
      [outer, high - w],
      [outer, high],
      [inner, high],
    ];
    const angle: [number, number][] = [
      [outer - chord.leg, foot],
      [outer - 0.006, foot],
      [outer - 0.006, angleTop],
      [outer - 0.006 - w, angleTop],
      [outer - 0.006 - w, foot + w],
      [outer - chord.leg, foot + w],
    ];
    const place = (outline: [number, number][]) =>
      (side > 0 ? outline : [...outline].reverse()).map(([z, y]) => [z * side, y] as const);
    rolled(parts, place(channel), from, to);
    rolled(parts, place(angle), from, to);
    const z = side * (outer - 0.037);
    const posts = [from + post / 2, ...postsAt(from, to), to - post / 2];
    posts.forEach((x, i) => {
      bar(parts, [x, foot + 0.02, z], [x, low + 0.01, z], post, 0.03);
      if (i === 0) return;
      // Diagonals fall toward the nearer leg, so each pair meets over the ground it stands on.
      const before = posts[i - 1];
      const rising = i % 2 === 0;
      bar(
        parts,
        [before, rising ? foot + 0.04 : low, z],
        [x, rising ? low : foot + 0.04, z],
        SLIM_BELT ? 0.045 : 0.034,
        SLIM_BELT ? 0.02 : 0.012
      );
    });
  }
  // Ties under the return strand, and an end plate at each end of the outer side.
  for (const x of postsAt(start + 0.6, end - 0.6)) {
    if (Math.abs(x % 5) > 0.01)
      bar(parts, [x, foot + 0.01, -outer + 0.05], [x, foot + 0.01, outer - 0.05], 0.02, 0.05);
  }
  if (trim) {
    for (const x of [start + 0.03, end - 0.03]) solid(parts, [x, 0.19, -0.78], [0.05, 0.12, 0.6]);
  }
  // The drive motor was bolted to the box and hung 10 cm off the floor.
  const motor = beltMotor(run);
  for (const dx of [-0.26, 0.26]) solid(parts, [motor.x + dx, -0.45, motor.z], [0.12, 0.1, 0.46]);
  return join(parts, 'belt-lattice-frame');
}

/** A roller across the belt. Its ends stand inside the channels unless it is `closed`. */
function roller(
  parts: Parts,
  x: number,
  y: number,
  radius: number,
  half: number,
  sides: number,
  closed = false
): void {
  parts.push(
    new THREE.CylinderGeometry(radius, radius, half * 2, sides, 1, !closed)
      .rotateX(Math.PI / 2)
      .translate(x, y, 0)
  );
}

/** Where the carrying idlers sit: between the posts, never behind one. */
export function idlerXs(length: number): number[] {
  const { pitch } = BELT_FRAME.idler;
  const count = Math.floor((length - 1) / pitch);
  return Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * pitch).map((x) =>
    Math.abs(x % BELT_FRAME.bay) < 0.05 ? x + pitch * 0.25 : x
  );
}

/** Idlers under both strands, the drive drum on the motor's shaft, the free end's pulley. */
export function createBeltRollers(run: BeltRun): THREE.BufferGeometry {
  const { length, nose } = run;
  const parts: Parts = [];
  const { idler, strand, outer } = BELT_FRAME;
  const [start, end] = beltEnds(run);
  for (const x of idlerXs(length)) {
    if (x > start + 0.3 && x < end - 0.3) roller(parts, x, idler.y, idler.radius, outer - 0.05, 7);
  }
  // The strand coming home is light: an idler at every other post carries it.
  for (const x of postsAt(start + 0.6, end - 0.6)) {
    if (Math.abs(x % (BELT_FRAME.bay * 2)) > 0.01) continue;
    roller(parts, x + 0.3, strand.y - strand.thick - 0.045, 0.045, outer - 0.04, 6);
  }
  roller(parts, beltMotor(run).x - GEARBOX_BACK, -0.02, 0.1, outer - 0.06, 14, true);
  if (nose) roller(parts, end, 0.05, 0.2, HALF_BELT - 0.01, 18);
  return join(parts, 'belt-idlers');
}

/**
 * The whole loop of rubber: carrying side, wrap round a free end, and the strand
 * that runs home. One surface with one running length, so the belt material's
 * scroll carries a cleat over the top, round the nose and back underneath.
 * Edges and inner faces show the plain selvedge, not a squashed cleat.
 */
export function createBeltLoop(run: BeltRun): THREE.BufferGeometry {
  const { length, nose } = run;
  const [start, end] = beltEnds(run);
  const { strand } = BELT_FRAME;
  const [top, under] = [0.35, 0.25];
  const below = strand.y - strand.thick;
  const steps = nose ? 12 : 1;
  const centre = (under + strand.y) / 2;
  const inside = (under - strand.y) / 2;
  type Row = { out: Point2; in: Point2; normal: Point2; u: number };
  type Point2 = readonly [number, number];
  const rows: Row[] = [];
  const add = (out: Point2, inner: Point2, normal: Point2) => {
    const last = rows[rows.length - 1];
    const gone = last ? Math.hypot(out[0] - last.out[0], out[1] - last.out[1]) : 0;
    rows.push({ out, in: inner, normal, u: last ? last.u + gone / length : 0 });
  };
  add([start, top], [start, under], [0, 1]);
  if (nose) {
    for (let i = 0; i <= steps; i += 1) {
      const turn = Math.PI / 2 - (i / steps) * Math.PI;
      const normal: Point2 = [Math.cos(turn), Math.sin(turn)];
      // From the 10 cm carrying slab down to the thin strand.
      const r = THREE.MathUtils.lerp(top - centre, centre - below, i / steps);
      add(
        [end + normal[0] * r, centre + normal[1] * r],
        [end + normal[0] * inside, centre + normal[1] * inside],
        normal
      );
    }
  } else {
    add([end, top], [end, under], [0, 1]);
  }
  const breaks = rows.length;
  if (!nose) rows.push({ out: [end, below], in: [end, strand.y], normal: [0, -1], u: 1 });
  const last = rows[rows.length - 1];
  rows.push({ out: [start, below], in: [start, strand.y], normal: [0, -1], u: last.u + 1 });

  const position: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  type Corner = [Point2, number, Point2 | number, number, number];
  // Corner: (x, y), z, normal in the plane or a z facing, u, v.
  const quad = (...corners: [Corner, Corner, Corner, Corner]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [at, z, facing, u, v] = corners[k];
      position.push(at[0], at[1], z);
      if (typeof facing === 'number') normals.push(0, 0, facing);
      else normals.push(facing[0], facing[1], 0);
      uvs.push(u, v);
    }
  };
  const w = HALF_BELT;
  for (let i = 1; i < rows.length; i += 1) {
    // The carrying slab and the strand of a run with no nose do not meet.
    if (!nose && i === breaks) continue;
    const a = rows[i - 1];
    const c = rows[i];
    const back = (n: Point2): Point2 => [-n[0], -n[1]];
    quad(
      [a.out, w, a.normal, a.u, 0],
      [c.out, w, c.normal, c.u, 0],
      [c.out, -w, c.normal, c.u, 1],
      [a.out, -w, a.normal, a.u, 1]
    );
    quad(
      [a.in, -w, back(a.normal), a.u, 0.015],
      [c.in, -w, back(c.normal), c.u, 0.015],
      [c.in, w, back(c.normal), c.u, 0.03],
      [a.in, w, back(a.normal), a.u, 0.03]
    );
    quad(
      [a.in, w, 1, a.u, 0.002],
      [c.in, w, 1, c.u, 0.002],
      [c.out, w, 1, c.u, 0.043],
      [a.out, w, 1, a.u, 0.043]
    );
    quad(
      [a.out, -w, -1, a.u, 0.043],
      [c.out, -w, -1, c.u, 0.043],
      [c.in, -w, -1, c.u, 0.002],
      [a.in, -w, -1, a.u, 0.002]
    );
  }
  // Cut faces of the carrying slab where there is no nose to close it.
  for (const way of nose ? [-1] : [-1, 1]) {
    const x = way < 0 ? start : end;
    const facing: Point2 = [way, 0];
    const u = way < 0 ? 0 : 1;
    quad(
      [[x, under], way * w, facing, u, 0.002],
      [[x, under], -way * w, facing, u, 0.002],
      [[x, top], -way * w, facing, u, 0.043],
      [[x, top], way * w, facing, u, 0.043]
    );
  }
  const loop = new THREE.BufferGeometry();
  loop.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  loop.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  loop.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  loop.name = 'belt-loop';
  loop.computeBoundingBox();
  loop.computeBoundingSphere();
  return loop;
}

/**
 * The roller line's bed: two sills on the legs and a tie every 2.5 m, where a
 * slab filled the space between the rollers. Same 30 x 0.2 x 2.5 m, same place.
 */
export function createRollerBedFrame(): THREE.BufferGeometry {
  const parts: Parts = [];
  for (const side of [1, -1]) solid(parts, [0, 0, side * 1.15], [30, 0.2, 0.2]);
  for (let x = -14.9; x <= 14.95; x += 2.4833) solid(parts, [x, -0.02, 0], [0.12, 0.12, 2.12]);
  // Flat ties, crossed: they are seen edge-on between the rollers.
  for (let i = 0; i < 6; i += 1) {
    const x = -12.4165 + i * 4.9667;
    const lean = i % 2 === 0 ? 1 : -1;
    bar(parts, [x - 1.2, -0.07, -1.06 * lean], [x + 1.2, -0.07, 1.06 * lean], 0.014, 0.06);
  }
  return join(parts, 'roller-line-bed');
}
