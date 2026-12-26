/**
 * THE VILLAGE HOUSES' SLATES AND LIMEWASH (endStreet).
 *
 * A roof was one flat slab with five battens a side, which read as planks, and a wall was
 * one flat colour from the ground to the gable. Here a roof is laid in courses of slates,
 * each a little different from its neighbours, under a row of half-round ridge tiles, and
 * a wall is lime over rough render: cloudy, paler where it has flaked, green and grey where
 * the ground's damp climbs, with rain marks under the sills. It is all plain vertex colour
 * in the houses' one mesh and one finish, so none of it costs a draw.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

type P3 = readonly [number, number, number];

const fraction = (n: number) => n - Math.floor(n);
/** A repeatable number from 0 to 1 for a place on a grid. */
const chance = (a: number, b = 0, c = 0) =>
  fraction(Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + 0.37) * 43758.5453);
const smooth = (t: number) => t * t * (3 - 2 * t);
const ramp = (from: number, to: number, v: number) =>
  smooth(Math.min(1, Math.max(0, (v - from) / (to - from))));

/** Soft unevenness, 0 to 1, continuous round the corners of a house. */
function cloud(x: number, y: number, z: number, size: number, seed: number): number {
  const [u, v, w] = [x / size + 40, y / size + 40, z / size + 40];
  const [i, j, k] = [Math.floor(u), Math.floor(v), Math.floor(w)];
  const [a, b, c] = [smooth(u - i), smooth(v - j), smooth(w - k)];
  let sum = 0;
  for (let n = 0; n < 8; n++) {
    const [p, q, r] = [n & 1, (n >> 1) & 1, n >> 2];
    const share = (p ? a : 1 - a) * (q ? b : 1 - b) * (r ? c : 1 - c);
    sum += share * chance(i + p + seed * 17, j + q, k + r);
  }
  return sum;
}

/** Faces gathered with a colour at each corner, then laid into the plot as one part. */
class Painted {
  private readonly at: number[] = [];
  private readonly rgb: number[] = [];
  private readonly corners: number[] = [];
  /** Corners run anticlockwise as the face is seen. */
  quad(points: readonly [P3, P3, P3, P3], colours: readonly THREE.Color[]) {
    const base = this.at.length / 3;
    points.forEach((p, i) => {
      this.at.push(...p);
      const c = colours[i % colours.length];
      this.rgb.push(c.r, c.g, c.b);
    });
    this.corners.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  lay(b: PlotGeometry) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((this.at.length / 3) * 2), 2));
    g.setIndex(this.corners);
    g.computeVertexNormals();
    b.add(g, '#ffffff');
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
  }
}

/**
 * `butt` is the dark line under each course. The slates lie flat, all in one plane.
 */
const SLATE = { wide: 0.25, gauge: 0.2, butt: 0.026 };
const TILE = { wide: 0.19, gauge: 0.16, butt: 0.02 };
const LAID = 0.012;
/** What one slate can lean towards: green, plum, rust, and the plain one most often. */
const SLATE_CASTS = ['#5f6b5e', '#5d5663', '#6b6058'].map((c) => new THREE.Color(c));
const TILE_CASTS = ['#7c4a3a', '#b0714c', '#6d5146'].map((c) => new THREE.Color(c));

/**
 * Slate is matt. `worldSurface.ts` reads a surface's kind from its colour, and one more colourful
 * than 0.25 (the spread of its channels over the strongest) is gloss paint: a few such slates among
 * matt ones shone as white squares under the moon. This holds every slate under that line and
 * keeps its brightness, so slates differ in how light they are and hardly in hue.
 */
const MOST_COLOUR = 0.23;
function matt(c: THREE.Color): THREE.Color {
  const top = Math.max(c.r, c.g, c.b);
  const spread = (top - Math.min(c.r, c.g, c.b)) / top;
  if (spread <= MOST_COLOUR) return c;
  const keep = MOST_COLOUR / spread;
  const luma = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  c.setRGB(top + (c.r - top) * keep, top + (c.g - top) * keep, top + (c.b - top) * keep);
  return c.multiplyScalar(luma / (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b));
}

/**
 * The covering of a straight two-sided roof whose slab tops out at `y + rise` over a ridge
 * along z: courses from the eaves up, joints staggered by half, and ridge tiles.
 */
export function slatedRoof(
  b: PlotGeometry,
  width: number,
  depth: number,
  y: number,
  rise: number,
  colour: string
) {
  const base = new THREE.Color(colour);
  const clay = base.r > base.b * 1.4;
  if (!clay) matt(base).multiplyScalar(1.3);
  const { wide, gauge, butt } = clay ? TILE : SLATE;
  const casts = clay ? TILE_CASTS : SLATE_CASTS;
  const half = width / 2;
  const slope = Math.hypot(half, rise);
  const courses = Math.max(2, Math.round((slope + 0.03) / gauge));
  const step = (slope + 0.03) / courses;
  const face = new Painted();
  const c = new THREE.Color();
  // A hair past the slab at both gables, whose end faces would share a plane with the slates' sides.
  const end = depth / 2 + 0.004;
  for (const side of [-1, 1]) {
    // `up` metres above the eave along the slope, `off` metres out of it.
    const at = (up: number, off: number, z: number): P3 => {
      const t = up / slope;
      return [
        side * (half * (1 - t) + (off * rise) / slope),
        y + rise * t + (off * half) / slope,
        z,
      ];
    };
    const corners = (low: number, high: number, a: number, d: number): [P3, P3, P3, P3] => {
      // Seen from outside, z runs to the left on the +x side.
      const [l, r] = side > 0 ? [d, a] : [a, d];
      return [at(low, LAID, l), at(low, LAID, r), at(high, LAID, r), at(high, LAID, l)];
    };
    for (let k = 0; k < courses; k++) {
      const low = -0.03 + k * step;
      const high = low + step;
      const shift = (k % 2) * 0.5 + (chance(k, side, 3) - 0.5) * 0.16;
      let from = -end;
      for (let n = 0; from < end - 0.001; n++) {
        const next = Math.min(end, -end + (n + 1 - shift) * wide);
        const to = end - next < 0.05 ? end : next;
        if (to - from < 0.02) continue;
        const roll = chance(k * 3 + side, n, depth);
        c.copy(base).multiplyScalar(
          clay ? 0.82 + 0.4 * chance(n, k, side * 5) : 0.66 + 0.72 * chance(n, k, side * 5)
        );
        if (roll > 0.55) c.lerp(casts[Math.floor(roll * 97) % 3], 0.32);
        // Moss keeps to the lowest courses, where a roof dries last.
        if (k < 3 && chance(k, n, side + 9) > 0.62) c.lerp(SLATE_CASTS[0], 0.55);
        if (!clay) matt(c);
        // The joint to the next slate is a dark line that one edge of each carries.
        const edge = c.clone().multiplyScalar(0.72);
        face.quad(
          corners(low + butt, high, from, to),
          side > 0 ? [c.clone(), edge, edge, c.clone()] : [edge, c.clone(), c.clone(), edge]
        );
        from = to;
      }
      // Their lower edges, one strip along the course, and the foot of the roof below the first.
      const dark = base.clone().multiplyScalar(clay ? 0.42 : 0.3);
      face.quad(corners(low, low + butt, -end, end), [dark]);
      const [l, r] = side > 0 ? [end, -end] : [-end, end];
      if (!k)
        face.quad(
          [at(low, -0.06, l), at(low, -0.06, r), at(low, LAID, r), at(low, LAID, l)],
          [dark]
        );
    }
    // The sides of the slates at both gables.
    const verge = base.clone().multiplyScalar(0.7);
    for (const gable of [-1, 1]) {
      const z = gable * end;
      const [p, q] = side * gable > 0 ? [-0.03, slope] : [slope, -0.03];
      face.quad(
        [at(p, -0.06, z), at(q, -0.06, z), at(q, LAID, z), at(p, LAID, z)].reverse() as [
          P3,
          P3,
          P3,
          P3,
        ],
        [verge]
      );
    }
  }
  face.lay(b);

  // Half-round ridge tiles, each with its rolled joint.
  const count = Math.max(2, Math.round((depth + 0.06) / 0.42));
  const length = (depth + 0.06) / count;
  const tile = clay ? '#8c4f3a' : '#5e6266';
  for (let i = 0; i < count; i++) {
    const z = -(depth + 0.06) / 2 + (i + 0.5) * length;
    const tone = `#${new THREE.Color(tile).multiplyScalar(0.86 + 0.3 * chance(i, depth, 2)).getHexString()}`;
    const roll = (radius: number, long: number, middle: number) =>
      b.add(
        new THREE.CylinderGeometry(
          radius,
          radius,
          long,
          6,
          1,
          true,
          -Math.PI * 0.76,
          Math.PI * 1.52
        )
          // The arc opens downwards once the tile lies along the ridge.
          .rotateX(-Math.PI / 2)
          .translate(0, y + rise + 0.012, middle),
        tone
      );
    roll(0.098, length, z);
    if (i) roll(0.11, 0.05, z - length / 2);
  }
  for (const end of [-1, 1])
    b.add(
      new THREE.CircleGeometry(0.098, 8)
        .rotateY(end > 0 ? 0 : Math.PI)
        .translate(0, y + rise + 0.012, (end * (depth + 0.06)) / 2),
      tile
    );
}

/** Straw: how wide a bundle shows, and how long a stretch of it keeps one tone down the slope. */
const STRAW = { wide: 0.1, course: 0.5, out: 0.009 };

/**
 * The coat of a thatched roof over `profile`: combed straw in streaks, each faded its own
 * way, greener towards the eaves, where its cut ends hang unevenly. Along the top lies a block ridge
 * with a scalloped foot, pinned with crossed hazel spars.
 */
export function thatchedRoof(
  b: PlotGeometry,
  width: number,
  depth: number,
  profile: (x: number) => number,
  colour: string
) {
  const base = new THREE.Color(colour);
  const old = new THREE.Color('#7d7058'),
    moss = new THREE.Color('#6d7350');
  const hw = width / 2;
  const straw = new Painted();
  const c = new THREE.Color();
  const columns = Math.round(depth / STRAW.wide);
  const rows = Math.max(3, Math.round((hw * 1.35) / STRAW.course));
  // One streak runs down the whole slope; along it the straw fades and greens.
  const tone = (row: number, column: number, side: number) => {
    const streak = chance(column, side, 21);
    const patch = cloud(column * STRAW.wide, row * STRAW.course, side * 4, 0.9, 6);
    const own = chance(column, row, side * 3 + 5);
    c.copy(base).multiplyScalar(0.68 + 0.16 * streak + 0.28 * own);
    c.lerp(old, 0.55 * ramp(0.35, 0.75, patch));
    return c.lerp(moss, 0.5 * ramp(0.62, 1, row / rows) * (0.3 + 0.7 * patch)).clone();
  };
  for (const side of [-1, 1]) {
    const at = (down: number, column: number): P3 => {
      const x = side * hw * (down / rows);
      const lift = down === 0 ? 0.01 : 0.008 + STRAW.out * chance(column, side, 31);
      return [x, profile(x) + lift, -depth / 2 + (column * depth) / columns];
    };
    for (let n = 0; n < columns; n++) {
      const [p, q] = side > 0 ? [n + 1, n] : [n, n + 1];
      for (let row = 0; row < rows; row++) {
        const [high, low] = [tone(row, n, side), tone(row + 1, n, side)];
        straw.quad(
          [at(row + 1, p), at(row + 1, q), at(row, q), at(row, p)],
          [low, low, high, high]
        );
      }
      // The eave: the straw's cut ends, hanging unevenly.
      const hang = (k: number, foot: boolean): P3 => {
        const [x, y, z] = at(rows, k);
        return foot
          ? [x + side * 0.012, y - 0.26 - 0.06 * chance(k, side, 41), z]
          : [x + side * 0.006, y, z];
      };
      const end = tone(rows, n, side);
      const under = end.clone().multiplyScalar(0.5);
      straw.quad(
        [hang(p, true), hang(q, true), hang(q, false), hang(p, false)],
        [under, under, end, end]
      );
    }
  }
  // The block ridge: a second coat over the top, cut in scallops.
  const pale = base.clone().lerp(new THREE.Color('#c9b88a'), 0.4);
  const reach = Math.min(0.5, hw * 0.3);
  const scallops = Math.max(4, Math.round(depth / 0.52));
  const parts = scallops * 4;
  const over = (x: number, z: number, off: number): P3 => [x, profile(x) + off, z];
  for (const side of [-1, 1])
    for (let i = 0; i < parts; i++) {
      const foot = (k: number) =>
        side * (reach - 0.13 * Math.abs(Math.cos((k / parts) * scallops * Math.PI)));
      const z = (k: number) => -depth / 2 - 0.03 + (k * (depth + 0.06)) / parts;
      const [p, q] = side > 0 ? [i + 1, i] : [i, i + 1];
      const shade = pale.clone().multiplyScalar(0.7 + 0.3 * chance(i, side, 51));
      const root = shade.clone().multiplyScalar(0.86);
      straw.quad(
        [
          over(foot(p), z(p), 0.075),
          over(foot(q), z(q), 0.075),
          over(0, z(q), 0.1),
          over(0, z(p), 0.1),
        ],
        [shade, shade, root, root]
      );
      const cut = base.clone().multiplyScalar(0.45);
      straw.quad(
        [
          over(foot(p), z(p), -0.13),
          over(foot(q), z(q), -0.13),
          over(foot(q), z(q), 0.075),
          over(foot(p), z(p), 0.075),
        ],
        [cut]
      );
    }
  // Both ends of the ridge.
  for (const end of [-1, 1]) {
    const z = end * (depth / 2 + 0.03);
    const run = [-reach * 0.75, 0, reach * 0.75];
    for (let i = 0; i < 2; i++) {
      const [l, r] = end > 0 ? [run[i], run[i + 1]] : [run[i + 1], run[i]];
      const top = (x: number) => (x === 0 ? 0.1 : 0.075);
      straw.quad(
        [over(l, z, -0.06), over(r, z, -0.06), over(r, z, top(r)), over(l, z, top(l))],
        [base.clone().multiplyScalar(0.55)]
      );
    }
  }
  straw.lay(b);
  // Hazel: two long rods a side and the crossed spars between them.
  const hazel = '#6b5236';
  const pin = (x: number, z: number, side: number): [number, number, number] => [
    side * x,
    profile(side * x) + 0.088,
    z,
  ];
  for (const side of [-1, 1]) {
    const [near, far] = [reach * 0.28, reach * 0.62];
    for (const x of [near, far])
      b.beam(pin(x, -depth / 2, side), pin(x, depth / 2, side), 0.018, hazel);
    const cells = scallops;
    for (let i = 0; i < cells; i++) {
      const [z0, z1] = [i, i + 1].map((k) => -depth / 2 + (k * depth) / cells);
      b.beam(pin(i % 2 ? near : far, z0, side), pin(i % 2 ? far : near, z1, side), 0.016, hazel);
    }
  }
}

/** Splits every triangle whose longest edge passes `longest`, so that a colour can vary over a flat wall. */
function divided(part: THREE.BufferGeometry, longest: (y: number) => number) {
  const p = part.getAttribute('position'),
    n = part.getAttribute('normal');
  const at: number[] = [],
    out: number[] = [];
  const a = new THREE.Vector3(),
    normal = new THREE.Vector3();
  const count = part.index?.count ?? p.count;
  const split = (t: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3], depth: number) => {
    let far = 0,
      long = 0;
    for (let i = 0; i < 3; i++) {
      const l = t[i].distanceTo(t[(i + 1) % 3]);
      if (l > long + 1e-6) [far, long] = [i, l];
    }
    const low = Math.min(t[0].y, t[1].y, t[2].y);
    if (depth > 12 || long <= longest(low) || Math.abs(normal.y) > 0.5) {
      for (const v of t) {
        at.push(v.x, v.y, v.z);
        out.push(normal.x, normal.y, normal.z);
      }
      return;
    }
    const [q, r, s] = [t[far], t[(far + 1) % 3], t[(far + 2) % 3]];
    const middle = q.clone().add(r).multiplyScalar(0.5);
    split([q, middle, s], depth + 1);
    split([middle, r, s], depth + 1);
  };
  for (let i = 0; i < count; i += 3) {
    const v = [0, 1, 2].map((k) => part.index?.getX(i + k) ?? i + k);
    normal.fromBufferAttribute(n, v[0]);
    split(
      v.map((k) => a.fromBufferAttribute(p, k).clone()) as [
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
      ],
      0
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  return g;
}

const DAMP = new THREE.Color('#6f7564');
const BARE = new THREE.Color('#d8cfbd');
const HOUSE_SEEDS = 5;

/** What years of weather made of a wall painted `base`, at one place on the house. */
function limewashAt(
  base: THREE.Color,
  x: number,
  y: number,
  z: number,
  seed: number,
  into: THREE.Color
) {
  const broad = cloud(x, y, z, 1.5, seed),
    fine = cloud(x, y, z, 0.42, seed + 3);
  into.copy(base).multiplyScalar(0.86 + 0.2 * broad + 0.1 * fine);
  // Lime flakes; bare brick (a strong red) does not.
  if (base.r < base.b * 2.4)
    into.lerp(BARE, 0.4 * ramp(0.6, 0.78, cloud(x, y * 1.4, z, 0.95, seed + 7)));
  return into.lerp(DAMP, 0.62 * ramp(0.82, 0.22, y + 0.35 * (fine - 0.5) + 0.2 * (broad - 0.5)));
}

/**
 * Weathers the walls among a house's parts, in place, and draws the rain's marks below its
 * window sills. `faces` are the distances of the wall's outer planes along z, so that a mark
 * lies on the wall its window is in; `side` is the one along x, `eaves` the walls' height.
 */
export function limewash(
  b: PlotGeometry,
  walls: readonly THREE.BufferGeometry[],
  sills: readonly THREE.BufferGeometry[],
  colour: string,
  index: number,
  faces: readonly number[],
  side: number,
  eaves: number
) {
  const seed = index % HOUSE_SEEDS;
  const base = new THREE.Color(colour);
  const c = new THREE.Color();
  for (const wall of walls) {
    const place = b.parts.indexOf(wall);
    if (place < 0) continue;
    const own = wall.getAttribute('color');
    base.setRGB(own.getX(0), own.getY(0), own.getZ(0));
    const g = divided(wall, (y) => (y < 0.8 ? 0.8 : 1.5));
    const p = g.getAttribute('position');
    const rgb = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++)
      limewashAt(base, p.getX(i), p.getY(i), p.getZ(i), seed, c).toArray(rgb, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    b.parts[place] = g;
    wall.dispose();
  }
  base.set(colour);
  const marks = new Painted();
  const middle = new THREE.Vector3();
  sills.forEach((sill, n) => {
    sill.computeBoundingBox();
    const box = sill.boundingBox!;
    box.getCenter(middle);
    const alongX = box.max.x - box.min.x > box.max.z - box.min.z;
    const out = alongX ? middle.z : middle.x;
    const planes = alongX ? faces : [side];
    const plane = Math.max(...planes.filter((f) => f < Math.abs(out)));
    if (!Number.isFinite(plane)) return;
    const half = (alongX ? box.max.x - box.min.x : box.max.z - box.min.z) / 2;
    for (let k = 0; k < 5; k++) {
      const roll = chance(n * 5 + k, index, 11);
      const along =
        (alongX ? middle.x : middle.z) +
        (k < 2 ? (k ? 1 : -1) * (half - 0.05) : (roll - 0.5) * 1.5 * half);
      const wide = 0.035 + 0.04 * chance(k, n, 5);
      const top = box.min.y + 0.01;
      // The band at the eaves throws the water of a gable's window clear of the wall.
      const ends = top > eaves ? eaves + 0.11 : 0.3;
      const foot = Math.max(ends, top - (k < 2 ? 0.62 : 0.3) * (0.7 + 0.8 * roll));
      if (foot > top - 0.08) continue;
      // Each a little before the last: where two cross in one plane, they would flicker.
      const face = Math.sign(out) * (plane + 0.007 + 0.003 * k);
      const to = (s: number, y: number): P3 => (alongX ? [s, y, face] : [face, y, s]);
      const wall = (s: number, y: number) => {
        const [px, py, pz] = to(s, y);
        return limewashAt(base, px, py, pz, seed, new THREE.Color());
      };
      const mark = wall(along, top).multiplyScalar(k < 2 ? 0.75 : 0.84);
      // Anticlockwise as seen from outside this wall.
      const turn = alongX ? Math.sign(out) : -Math.sign(out);
      const [l, r] = [along - turn * wide, along + turn * wide];
      marks.quad(
        [to(l, foot), to(along, foot), to(along, top), to(l, top)],
        [wall(l, foot), wall(along, foot), mark, wall(l, top)]
      );
      marks.quad(
        [to(along, foot), to(r, foot), to(r, top), to(along, top)],
        [wall(along, foot), wall(r, foot), wall(r, top), mark]
      );
    }
  });
  marks.lay(b);
}
