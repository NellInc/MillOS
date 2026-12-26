import * as THREE from 'three';
import { RAILWAY_LEVELS, RAILWAY_STATION, stationGrade } from '../../constants/railwayLayout';
import {
  END_FENCES,
  END_LAWNS,
  END_NOTICES,
  END_PATHS,
  FENCE_HEIGHT,
  STATION_ENDS,
  WICKET,
  WICKETS,
} from '../../constants/stationEndsLayout';
import { FLAG_FACE } from '../../textures/stationSurfaces';
import { RailwayGeometry, type V3 } from './railwayGeometry';
import { Faces, finishedEdge } from './stationFinish';

/**
 * RIVERSIDE STATION'S ENDS (endStation). The flags are as wide as a platform and
 * run down the ramps between a coping and a course of bricks on edge; what was a
 * field of slabs beside them is grass, behind white railings. Everything but the
 * grass goes into batches the station draws already.
 */
const P = RAILWAY_LEVELS.platformTop;
const P1 = RAILWAY_STATION.platform1;
const P2 = RAILWAY_STATION.platform2;
const COPING = 0.5;

type Rect = readonly [number, number, number, number];
type EdgeBatches = Parameters<typeof finishedEdge>[0];
type EdgeColours = Parameters<typeof finishedEdge>[1];

const chance = (a: number, b = 0) => {
  const v = Math.sin(a * 91.7 + b * 257.3) * 28461.317;
  return v - Math.floor(v);
};
/** Slow swells, 0 to 1, for wear and for grass. */
function swell(x: number, z: number): number {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [u, v] = [ease(x - i), ease(z - j)];
  const at = (a: number, b: number) => chance(a, b);
  const low = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
  const high = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
  return low + (high - low) * v;
}
/** The floor at `z`: the platform between its ramps. */
const floorAt = (z: number) => (z >= P1.minZ && z <= P1.maxZ ? P : (stationGrade(z) ?? P));

/** Where the floor changes slope, so that no face lies across a fold. */
const FOLDS = [-3.7, -1.3, 12, 88, 98, 100];
function rows(from: number, to: number, step: number): number[] {
  const stops = [from, ...FOLDS.filter((z) => z > from + 1e-6 && z < to - 1e-6), to];
  const out = [from];
  for (let i = 1; i < stops.length; i++) {
    const n = Math.max(1, Math.round((stops[i] - stops[i - 1]) / step));
    for (let k = 1; k <= n; k++) out.push(stops[i - 1] + ((stops[i] - stops[i - 1]) * k) / n);
  }
  return out;
}

/** A floor of small faces with a colour and a height at every corner. */
function sheet(
  [x0, x1, z0, z1]: Rect,
  step: number,
  colour: (x: number, z: number) => THREE.Color,
  height: (x: number, z: number) => number,
  uv: (x: number, z: number) => readonly [number, number] = (x, z) => [x, z]
): THREE.BufferGeometry {
  const zs = rows(z0, z1, step);
  const across = Math.max(1, Math.round((x1 - x0) / step));
  const xs = Array.from({ length: across + 1 }, (_, i) => x0 + ((x1 - x0) * i) / across);
  const [p, n, t, c]: number[][] = [[], [], [], []];
  const normal = new THREE.Vector3();
  const put = (x: number, z: number) => {
    p.push(x, height(x, z), z);
    const e = 0.08;
    const zs2 = [Math.max(z0, z - e), Math.min(z1, z + e)];
    normal
      .set(
        (height(x - e, z) - height(x + e, z)) / (2 * e),
        1,
        (height(x, zs2[0]) - height(x, zs2[1])) / (zs2[1] - zs2[0])
      )
      .normalize();
    n.push(normal.x, normal.y, normal.z);
    t.push(...uv(x, z));
    const k = colour(x, z);
    c.push(k.r, k.g, k.b);
  };
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < zs.length - 1; j++)
      for (const [a, b] of [
        [0, 0],
        [0, 1],
        [1, 1],
        [0, 0],
        [1, 1],
        [1, 0],
      ])
        put(xs[i + a], zs[j + b]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

// ---------------------------------------------------------------------------
// The flags
// ---------------------------------------------------------------------------

const _wear = new THREE.Color();
/** What feet, rain and sixty winters did to a flag: `inner` and `outer` are the paving's own edges. */
function wear(x: number, z: number, inner: number, outer: number, foot: number): THREE.Color {
  const wide = outer - inner;
  const across = (x - inner) / wide;
  // Trodden pale down the middle, dark and a little green where nobody walks.
  const trod = Math.exp(-(((across - 0.55) / 0.27) ** 2));
  const edge = Math.max(0, 1 - Math.abs(x - inner) / 0.75);
  const blotch = swell(x * 0.62 + 7, z * 0.5) * 0.6 + swell(x * 1.7, z * 1.4 + 31) * 0.4;
  const stain = Math.max(0, swell(x * 0.9 + 61, z * 0.8 + 17) - 0.68) / 0.32;
  const k = 0.7 + 0.15 * trod + 0.2 * (blotch - 0.35) - 0.2 * stain - 0.17 * edge - 0.12 * foot;
  const moss = edge * swell(x * 2.1 + 3, z * 0.9 + 90) * 0.22 + foot * 0.05;
  return _wear.setRGB(k * (0.98 - moss), k * (0.99 - 0.25 * moss), k * (1.04 - 1.1 * moss));
}
const footOf = (z: number) => Math.max(0, 1 - Math.min(Math.abs(z + 10), Math.abs(z - 110)) / 5);

/** One slab's own ground out of the picture, `a` by `b` metres of it, for a piece without a joint. */
function plain(a: number, b: number, seed: number): number[] {
  const { u, v, wide, high } = FLAG_FACE;
  const [du, dv] = [Math.min(wide, a), Math.min(high, b)];
  const [u0, v0] = [u + chance(seed, 1) * (wide - du), v + chance(seed, 2) * (high - dv)];
  return [u0, v0, u0, v0 + dv, u0 + du, v0 + dv, u0 + du, v0];
}

/** Floors, copings, brick courses and the mends of one platform, in the station's own batches. */
function buildFlags(b: EdgeBatches, colours: EdgeColours) {
  const lay = (r: Rect, inner: number, outer: number, step = 0.95) =>
    b.paving.keep(
      sheet(
        r,
        step,
        (x, z) => wear(x, z, inner, outer, footOf(z)),
        (_, z) => floorAt(z)
      ),
      false
    );
  const { levelInner, rampInner, kerb } = STATION_ENDS;
  const in1 = P1.maxX - COPING;
  const in2 = P2.minX + COPING;
  // Under the building and behind it, out of sight or indoors: one slab, as it was.
  b.paving.span([P1.minX, P - 0.075, 32], [levelInner, P, 68], '#ffffff');
  lay([levelInner, in1, P1.minZ, P1.maxZ], levelInner, in1);
  lay([in2, P2.maxX, P2.minZ, P2.maxZ], P2.maxX, in2);
  for (const path of END_PATHS) lay(path, path[0] - 0.4, path[1] + 0.8);
  const stone = new THREE.Color(0.93, 0.9, 0.88);
  for (const [from, to, flat] of [
    [-10, -3.7, false],
    [-3.7, -1.3, true],
    [-1.3, 12, false],
    [88, 98, false],
    [98, 100, false],
    [100, 110, false],
  ] as const) {
    // At the crossing the flags run out to the boards, with no stone to trip on.
    const edge = flat ? 0 : COPING;
    lay([rampInner, P1.maxX - edge, from, to], rampInner, in1);
    lay([P2.minX + edge, P2.maxX, from, to], P2.maxX, in2);
    if (!flat) {
      slopedEdge(b, colours, from, to, 1);
      slopedEdge(b, colours, from, to, -1);
    }
  }
  // Bricks on edge between flags and grass, and on top of the wall over the forecourt.
  const course = (x: number, from: number, to: number, seed: number) =>
    b.brick.keep(
      sheet(
        [x, x + kerb, from, to],
        0.9,
        (_, z) => stone.clone().multiplyScalar(0.72 + 0.3 * swell(z * 0.9 + seed, seed)),
        (_, z) => floorAt(z) + 0.012,
        (at, z) => [at - x + 0.002, z]
      ),
      false
    );
  course(levelInner - kerb, 12, 32, 1);
  course(levelInner - kerb, 68, 88, 2);
  course(rampInner - kerb, -10, 12, 3);
  course(rampInner - kerb, 88, 110, 4);
  course(P1.minX, -10, 32, 5);
  course(P1.minX, 68, 110, 6);
  mends(b);
  rampHeads(b, colours);
}

/**
 * Where a platform ends and its ramp begins, the blister slabs and the yellow line of
 * its edge turn and cross the flags to the fence: they had stopped in the open.
 */
function rampHeads(b: EdgeBatches, colours: EdgeColours) {
  const slabs = new Faces();
  const paint = new Faces();
  const lay = (
    into: Faces,
    [x0, x1, z0, z1]: Rect,
    y: number,
    c: THREE.Color,
    uv?: readonly number[]
  ) =>
    into.face(
      [
        [x0, y, z0],
        [x0, y, z1],
        [x1, y, z1],
        [x1, y, z0],
      ],
      c,
      [0, 1, 0],
      undefined,
      uv
    );
  const deep = 0.65;
  for (const [x0, x1] of [
    [STATION_ENDS.rampInner + 0.02, P1.maxX - COPING - deep],
    [P2.minX + COPING + deep, P2.maxX - 0.06],
  ])
    for (const [head, into] of [
      [P1.minZ + 0.3, 1],
      [P1.maxZ - 0.3, -1],
    ]) {
      const across = (near: number, far: number, a: number, c: number): Rect => {
        const [p, q] = [head + into * near, head + into * far];
        return [a, c, Math.min(p, q), Math.max(p, q)];
      };
      const n = Math.round((x1 - x0) / 0.6);
      const wide = (x1 - x0) / n;
      // Over the end of the edge's own yellow line, which lies a centimetre up.
      b.paint.span(
        [x0, P, Math.min(head, head + into * deep)],
        [x1, P + 0.012, Math.max(head, head + into * deep)],
        '#6f6757'
      );
      for (let i = 0; i < n; i++) {
        const seed = i * 7 + Math.round(x0 + head);
        const a = x0 + i * wide;
        lay(
          slabs,
          across(0.004, deep - 0.004, a + 0.004, a + wide - 0.004),
          P + 0.017,
          _mend
            .set(colours.tactile)
            .multiplyScalar(0.88 + 0.16 * chance(i, seed))
            .multiply(OFF_STONE),
          plain(wide, deep, seed)
        );
      }
      const lengths = Math.round((x1 - x0) / 1.5);
      for (let i = 0; i < lengths; i++)
        lay(
          paint,
          across(
            deep,
            deep + 0.1,
            x0 + ((x1 - x0) * i) / lengths,
            x0 + ((x1 - x0) * (i + 1)) / lengths
          ),
          P + 0.012,
          _mend.set(colours.safetyLine).multiplyScalar(0.78 + 0.22 * chance(i, x0 + head))
        );
    }
  slabs.into(b.paving, false);
  paint.into(b.paint);
}

/** The coping and its white line down a ramp: the level's own, laid on the slope. */
function slopedEdge(b: EdgeBatches, colours: EdgeColours, z0: number, z1: number, side: 1 | -1) {
  const edge = side > 0 ? P1.maxX : P2.minX;
  const paving = new RailwayGeometry();
  const paint = new RailwayGeometry();
  finishedEdge(
    { ...b, paving, paint },
    colours,
    {
      minZ: z0,
      maxZ: z1,
      outer: edge + side * 0.03,
      inner: edge - side * COPING,
      toTrack: side,
      deck: P - 0.075,
      floor: P,
      bare: true,
    },
    Math.round(z0 + 40) + side
  );
  for (const [from, into] of [
    [paving, b.paving],
    [paint, b.paint],
  ] as const) {
    const part = from.finish('station-ramp-edge');
    const at = part.getAttribute('position');
    // `floorAt` takes the fold's lower side at a landing, the same from both.
    for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) - P + floorAt(at.getZ(i)));
    part.boundingBox = part.boundingSphere = null;
    into.keep(part, false);
  }
}

const _mend = new THREE.Color();
/** Takes the flag's own sandy colour back out of a mend. Linear. */
const OFF_STONE = new THREE.Color(1 / 0.43, 1 / 0.36, 1 / 0.25);

/** Cuts right across the flags filled with cement (tarmac read as a stray shadow), and a few flags of cement. */
function mends(b: EdgeBatches) {
  const faces = new Faces();
  const patch = (x: number, z: number, wide: number, long: number, hex: string, k: number) => {
    const y = 0.007;
    faces.face(
      [
        [x, floorAt(z) + y, z],
        [x, floorAt(z + long) + y, z + long],
        [x + wide, floorAt(z + long) + y, z + long],
        [x + wide, floorAt(z) + y, z],
      ],
      _mend.set(hex).multiply(OFF_STONE),
      [0, 1, 0],
      undefined,
      plain(wide, long, k)
    );
  };
  const tar = '#8b867b';
  for (const [x, at, wide, long, hex] of [
    [150.5, 6.1, 3.94, 0.42, tar],
    [150.5, 92.6, 3.94, 0.42, tar],
    [152.4, 20.1, 0.9, 0.6, '#8d877b'],
    [149.9, 28.2, 0.75, 0.6, '#93897a'],
    [152.1, 80.3, 0.9, 1.1, '#8a857a'],
    [150.2, 74.6, 0.75, 0.5, '#968c7c'],
    [151.4, 85.7, 1.2, 0.5, tar],
    [151.7, 104.4, 0.9, 0.6, '#8d877b'],
    [153, 1.8, 0.75, 1.2, '#8a857a'],
    [163.3, 24.4, 0.9, 0.6, '#8d877b'],
    [163.4, 77.2, 0.75, 1.2, tar],
    [163, 5.2, 3.2, 0.4, tar],
  ] as const)
    patch(x, at, wide, long, hex, Math.round(at * 10));
  faces.into(b.paving, false);
}

// ---------------------------------------------------------------------------
// The fences, the wickets and the notices
// ---------------------------------------------------------------------------

const WHITE = '#dcd8cb';
const WHITE_OLD = '#c6c1b1';
const WHITE_FOOT = '#8f8c7d';
const IRON = '#252b2c';

function bar(b: RailwayGeometry, a: V3, z: V3, wide: number, high: number, colour: string) {
  const from = new THREE.Vector3(...a);
  const along = new THREE.Vector3(...z).sub(from);
  const long = along.length();
  const turn = new THREE.Matrix4().lookAt(
    along.clone().normalize(),
    new THREE.Vector3(),
    new THREE.Vector3(0, 1, 0)
  );
  b.add(
    new THREE.BoxGeometry(wide, high, long)
      .applyMatrix4(turn)
      .translate(...from.addScaledVector(along, 0.5).toArray()),
    colour
  );
}

function buildFences(paint: RailwayGeometry) {
  const wood = new Faces();
  const [white, old, foot] = [WHITE, WHITE_OLD, WHITE_FOOT].map((hex) => new THREE.Color(hex));
  /** A rail between two posts: its two faces, its top and its underside. */
  const rail = (a: V3, b: V3, c: THREE.Color) => {
    const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]);
    const put = (p: V3, side: number, up: number): V3 =>
      alongX
        ? [p[0], p[1] + up * 0.0425, p[2] + side * 0.018]
        : [p[0] + side * 0.018, p[1] + up * 0.0425, p[2]];
    for (const side of [-1, 1])
      wood.face(
        [put(a, side, -1), put(b, side, -1), put(b, side, 1), put(a, side, 1)],
        c,
        alongX ? [0, 0, side] : [side, 0, 0]
      );
    for (const up of [-1, 1])
      wood.face([put(a, -1, up), put(b, -1, up), put(b, 1, up), put(a, 1, up)], c, [0, up, 0]);
  };
  END_FENCES.forEach(({ from: [x0, z0], to: [x1, z1] }, k) => {
    const long = Math.hypot(x1 - x0, z1 - z0);
    // A post at every fold of the ramp, so that no rail bends.
    const dz = z1 - z0;
    const stops = [0, ...FOLDS.map((z) => (dz ? (z - z0) / dz : -1)), 1]
      .filter((t) => t >= 0 && t <= 1)
      .sort((a, b) => a - b);
    const posts: number[] = [0];
    const folds = new Set([0]);
    for (let i = 1; i < stops.length; i++) {
      const gap = stops[i] - stops[i - 1];
      if (gap * long < 0.4) continue;
      const n = Math.max(1, Math.round((gap * long) / 2.3));
      for (let j = 1; j <= n; j++) posts.push(stops[i - 1] + (gap * j) / n);
      folds.add(posts.length - 1);
    }
    const at = (t: number, y: number): V3 => {
      const z = z0 + dz * t;
      return [x0 + (x1 - x0) * t, floorAt(z) + y, z];
    };
    let start = 0;
    posts.forEach((t, i) => {
      const [x, y, z] = at(t, 0);
      const c = chance(i, k) > 0.72 ? old : white;
      const [low, mid, top] = [y - 0.12, y + 0.13, y + FENCE_HEIGHT];
      const sides = '+x -x +z -z';
      const [a, b] = [x - 0.055, x + 0.055];
      const [q, r] = [z - 0.055, z + 0.055];
      wood.box([a, low, q], [b, mid, r], foot, sides);
      wood.box([a, mid, q], [b, top, r], c, sides);
      // Its weathered top: four slopes to a point.
      const rim: V3[] = [
        [a - 0.008, top, q - 0.008],
        [b + 0.008, top, q - 0.008],
        [b + 0.008, top, r + 0.008],
        [a - 0.008, top, r + 0.008],
      ];
      rim.forEach((corner, k) => {
        const next = rim[(k + 1) % 4];
        const out: V3 = [(corner[0] + next[0]) / 2 - x, 0.08, (corner[2] + next[2]) / 2 - z];
        wood.face([corner, next, [x, top + 0.07, z]], c, out);
      });
      // A length of rail runs past one post to the next, unless the ramp folds there.
      if (!i || !(folds.has(i) || i - start === 2)) return;
      for (const [j, h] of [0.32, 0.64, 0.96].entries())
        rail(at(posts[start], h), at(t, h), chance(i * 3 + j, k + 7) > 0.8 ? old : white);
      start = i;
    });
  });
  wood.into(paint);
}

/** A wicket's leaf, open. Five slim pickets with even gaps: seen along the fence, wide ones made one white mass. */
function wicket(into: RailwayGeometry, { x, z, dir, out }: (typeof WICKETS)[number]) {
  const paint = new RailwayGeometry();
  const [heel, toe] = [0.035, WICKET.long - 0.035];
  // Built along +z from its hinge, the pickets on the side that is seen (+x).
  for (const q of [heel, toe])
    paint.span([-0.035, 0.1, q - 0.035], [0.035, 1.02, q + 0.035], WHITE);
  for (const h of [0.2, 0.84]) paint.span([-0.024, h, heel], [0.012, h + 0.08, toe], WHITE);
  bar(paint, [-0.012, 0.26, heel + 0.04], [-0.012, 0.86, toe - 0.04], 0.02, 0.065, WHITE_OLD);
  const pickets = 5;
  for (let i = 1; i <= pickets; i++) {
    const q = heel + ((toe - heel) * i) / (pickets + 1);
    paint.span([0.012, 0.12, q - 0.024], [0.028, 1.06, q + 0.024], WHITE);
  }
  // Strap hinges from the post along the rails, and a latch on the toe.
  for (const h of [0.24, 0.88])
    paint.span([0.029, h - 0.018, -0.09], [0.037, h + 0.018, 0.36], IRON);
  paint.span([-0.05, 0.78, toe - 0.02], [0.05, 0.8, toe + 0.07], IRON);
  const leaf = paint.finish('station-wicket');
  leaf.rotateY((dir > 0 ? 0 : Math.PI) + dir * out * WICKET.off);
  leaf.translate(x, floorAt(z + dir * 0.6), z);
  into.keep(leaf, false);
  const y = floorAt(z + dir * 0.6);
  for (const h of [0.24, 0.88])
    into.span([x, y + h - 0.022, z - 0.03], [x - out * 0.07, y + h + 0.022, z + 0.03], IRON);
}
/** Boards in a frame on two posts, ledges across the back: the lettering is the scene's own. */
function notice(paint: RailwayGeometry, n: (typeof END_NOTICES)[number]) {
  const y = floorAt(n.z) + n.rise;
  const f = n.facing;
  const x = n.x;
  const slab = (
    from: number,
    to: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    c: string
  ) => paint.span([x + f * from, y0, z0], [x + f * to, y1, z1], c);
  const [half, up] = [0.5, 0.31];
  for (const dz of [-0.36, 0.36]) {
    paint.span(
      [x - 0.045, floorAt(n.z) - 0.12, n.z + dz - 0.045],
      [x + 0.045, y + up + 0.05, n.z + dz + 0.045],
      WHITE
    );
  }
  // Three boards seen from behind, with the ledges that hold them.
  for (let i = 0; i < 3; i++) {
    const [a, b] = [y - up + (i * 2 * up) / 3, y - up + ((i + 1) * 2 * up) / 3 - 0.008];
    slab(0.046, 0.07, a, b, n.z - half, n.z + half, i === 1 ? '#8c8069' : '#96896f');
  }
  for (const dz of [-0.36, 0.36])
    slab(0.03, 0.047, y - up, y + up, n.z + dz - 0.07, n.z + dz + 0.07, '#837760');
  slab(0.071, 0.08, y - up, y + up, n.z - half, n.z + half, '#efe6cf');
  slab(0.08, 0.085, y + 0.12, y + up - 0.035, n.z - half + 0.04, n.z + half - 0.04, '#a5332c');
  for (const [z0, z1, y0, y1] of [
    [-half - 0.03, half + 0.03, up, up + 0.045],
    [-half - 0.03, half + 0.03, -up - 0.045, -up],
    [-half - 0.03, -half, -up, up],
    [half, half + 0.03, -up, up],
  ])
    slab(0.04, 0.095, y + y0, y + y1, n.z + z0, n.z + z1, '#2a3331');
}

export function buildStationEnds(b: EdgeBatches, colours: EdgeColours) {
  buildFlags(b, colours);
  buildFences(b.paint);
  WICKETS.forEach((leaf) => wicket(b.paint, leaf));
  END_NOTICES.forEach((n) => notice(b.paint, n));
}

// ---------------------------------------------------------------------------
// The grass
// ---------------------------------------------------------------------------

/** Metres to one tile of the terrain's grass picture, as on the lock's islands. */
const TILE = 3.25;
/** Turf on the platform's outer half: mown on the level, rougher down the banks. `repeat`: see canalLockLawn. */
export function createStationLawn(repeat = 1): THREE.BufferGeometry {
  const parts = new RailwayGeometry();
  const tint = new THREE.Color();
  for (const rect of END_LAWNS) {
    const [x0, x1] = rect;
    parts.keep(
      sheet(
        rect,
        1.1,
        (x, z) => {
          const grown = 0.6 * swell(x * 0.55, z * 0.55) + 0.4 * swell(x * 1.6 + 9, z * 1.5);
          // As green as the ground outside the brick edge, which the terrain tints for itself.
          const k = 0.9 + 0.38 * grown;
          const dry = 1 - grown + 0.35 * footOf(z);
          return tint.setRGB(k * (0.78 + 0.18 * dry), k, k * (0.86 - 0.16 * dry));
        },
        (x, z) => {
          const rim = Math.min(1, (x - x0) / 0.4, (x1 - x) / 0.4);
          return floorAt(z) - 0.004 + 0.02 * rim + 0.03 * rim * swell(x * 0.9 + 4, z * 0.9);
        },
        (x, z) => [x / TILE / repeat, z / TILE / repeat]
      ),
      false
    );
  }
  return parts.finish('station-lawn');
}
