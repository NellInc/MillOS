/**
 * Chalk on the barn door (art entry B25): a stroke for every shift the mill has
 * worked, tied in fives, and an ear of wheat for every harvest brought home.
 *
 * Laid out in the barn's own frame, metres, on the oak planks between the door's
 * middle rail and its lower brace, where a hand reaches. The door is the fitted
 * joinery of `createBarnJoineryGeometry`: planks to z 4.373, rails to 4.41, each
 * leaf 1.84 m wide about x -0.98 and 0.98.
 */
import * as THREE from 'three';

/** Just proud of the planks. */
const FACE = 4.381;
/** The door's planks: where the first one starts, and how broad each is (`barnJoinery`). */
const PLANK = 0.32525;
const FIRST_PLANK = -1.9515;
/** How near a joint of two planks the chalk still catches. */
const JOINT = 0.0055;
/** The last of the door a hand draws on, out from its middle. */
const EDGE = 1.915;
/** From a joint, across the door: 0 on it. */
const fromJoint = (x: number) => x - FIRST_PLANK - Math.round((x - FIRST_PLANK) / PLANK) * PLANK;
const FIVE = 0.235;
/** Rows of fives on a leaf from the outside in: height of their middle, and where they start and end. */
const ROWS = [
  { y: 1.69, from: 0.82, fives: 4 },
  { y: 1.45, from: 0.94, fives: 4 },
  { y: 1.21, from: 1.2, fives: 3 },
] as const;
const EARS = [
  { y: 2.19, from: 0.86, ears: 5 },
  { y: 2.56, from: 1.12, ears: 4 },
] as const;
const EAR_PITCH = 0.215;

const leafPlaces = <T>(
  rows: readonly T[],
  each: (row: T) => readonly (readonly [number, number])[]
) =>
  // The leaf on the left is filled first, from left to right on both.
  [-1, 1].flatMap((side) =>
    rows.flatMap((row) => {
      const at = each(row);
      return side < 0 ? at.map(([x, y]) => [-x, y] as const).reverse() : at;
    })
  );

/** Where each group of five goes, in the order they are written. */
export const FIVES = leafPlaces(ROWS, ({ y, from, fives }) =>
  Array.from({ length: fives }, (_, i) => [from + (i + 0.5) * FIVE, y] as const)
);
/** Where each ear goes, in the order they are drawn. */
export const EAR_PLACES = leafPlaces(EARS, ({ y, from, ears }) =>
  Array.from({ length: ears }, (_, i) => [from + (i + 0.5) * EAR_PITCH, y] as const)
);
/** As many as the door has room for: five weeks of shifts, and eighteen harvests. */
export const MOST_SHIFTS = FIVES.length * 5;
export const MOST_HARVESTS = EAR_PLACES.length;

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Soft chalk: strokes with thin edges, broken where the plank's grain is hollow. */
class Chalk {
  private readonly at: number[] = [];
  private readonly ink: number[] = [];
  private readonly faces: number[] = [];
  private drawn = 0;

  /** One pull of the chalk through some points, `width` metres wide. */
  line(points: readonly (readonly [number, number])[], width: number, press = 1) {
    const seed = ++this.drawn;
    const way = new THREE.CatmullRomCurve3(
      points.map(([x, y]) => new THREE.Vector3(THREE.MathUtils.clamp(x, -EDGE, EDGE), y, 0))
    );
    const long = way.getLength();
    const steps = Math.max(3, Math.min(9, Math.round(long / 0.022)));
    const first = this.at.length / 3;
    const p = new THREE.Vector3(),
      t = new THREE.Vector3();
    // The joint between two planks takes no chalk: a row at each lip of it, and one between.
    const pulls = Array.from({ length: steps + 1 }, (_, i) => i / steps);
    let last = fromJoint(way.getPointAt(0, p).x);
    for (let k = 1; k <= 48; k++) {
      const now = fromJoint(way.getPointAt(k / 48, p).x);
      if (last * now <= 0 && Math.abs(last - now) < PLANK / 2) {
        const u = (k - last / (last - now || 1)) / 48;
        const lip = JOINT / long;
        pulls.push(...[-2.2, -1, 1, 2.2].map((o) => THREE.MathUtils.clamp(u + o * lip, 0, 1)));
      }
      last = now;
    }
    pulls.sort((one, other) => one - other);
    for (let i = 0; i < pulls.length; i++) {
      const u = pulls[i];
      way.getPointAt(u, p);
      way.getTangentAt(u, t);
      const wide = width * (0.8 + 0.45 * hash(seed * 7.3 + i));
      const gap = Math.abs(fromJoint(p.x)) < JOINT * 1.3 ? 0 : 1;
      const lift = u > 0.85 ? 0.62 : 1;
      const strength = press * gap * lift * (0.66 + 0.34 * hash(seed * 3.1 + i * 1.7));
      for (const [k, a] of [
        [-0.5, 0],
        [-0.22, 1],
        [0.22, 1],
        [0.5, 0],
      ]) {
        this.at.push(p.x - t.y * wide * k, p.y + t.x * wide * k, FACE);
        this.ink.push(0.86, 0.84, 0.78, a * strength);
      }
      if (i === 0) continue;
      const b = first + i * 4,
        a = b - 4;
      for (let k = 0; k < 3; k++)
        this.faces.push(a + k, a + k + 1, b + k + 1, a + k, b + k + 1, b + k);
    }
  }

  finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.ink, 4));
    const normals = new Float32Array(this.at.length);
    for (let i = 2; i < normals.length; i += 3) normals[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    // Whichever way a stroke was pulled, its face is to the yard.
    const p = this.at;
    for (let i = 0; i < this.faces.length; i += 3) {
      const [a, b, c] = [this.faces[i] * 3, this.faces[i + 1] * 3, this.faces[i + 2] * 3];
      const up = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]);
      if (up < 0) [this.faces[i + 1], this.faces[i + 2]] = [this.faces[i + 2], this.faces[i + 1]];
    }
    g.setIndex(this.faces);
    g.computeBoundingSphere();
    return g;
  }
}

/** One ear of wheat, 23 to 30 cm tall: no two by the same hand on the same day. */
function ear(chalk: Chalk, at: readonly [number, number], seed: number, wear: number) {
  const own = (k: number) => hash(seed * 5.9 + k * 17.3);
  const [x, y] = [at[0] + (own(1) - 0.5) * 0.045, at[1] + (own(2) - 0.5) * 0.09];
  const size = 0.86 + 0.26 * own(3);
  const lean = (own(4) - 0.5) * 0.15;
  // Bent over by its own weight at the top, one way or the other.
  const stalk = (v: number): [number, number] => [
    x + (lean * (v - 0.5) + lean * 0.6 * v * v) * size,
    y + (v * 0.27 - 0.14) * size,
  ];
  // Somebody's sleeve went over the foot of one and the side of another.
  const rubbed = wear * own(5);
  const low = own(6) > 0.45;
  const press = (v: number, s: number) =>
    (0.72 + 0.28 * own(7)) *
    (1 - 0.35 * wear) *
    (1 - 0.92 * rubbed * (low ? 1 - v : THREE.MathUtils.clamp(0.5 + 0.7 * s, 0, 1)));
  const broad = 0.85 + 0.4 * own(8);
  chalk.line([stalk(0), stalk(0.35), stalk(0.7)], 0.011 * broad, 0.9 * press(0.3, 0));
  const pairs = 3 + Math.floor(own(9) * 3);
  for (let i = 0; i < pairs; i++) {
    const v = 0.4 + (i * 0.5) / pairs;
    const [cx, cy] = stalk(v);
    for (const s of [-1, 1]) {
      const slip = own(20 + i * 2 + s);
      // A grain left out here and there.
      if (slip > 0.94) continue;
      const long = size * (0.8 + 0.4 * slip) * (1 - 0.07 * i);
      chalk.line(
        [
          [cx + s * 0.004, cy + 0.008 * (slip - 0.5)],
          [cx + s * 0.026 * long + lean * 0.05, cy + 0.018 * long],
          [cx + s * (0.02 + 0.008 * slip) * long + lean * 0.12, cy + 0.046 * long],
        ],
        0.0165 * broad * (0.85 + 0.3 * slip),
        press(v, s)
      );
    }
  }
  const [tx, ty] = stalk(0.92);
  chalk.line(
    [
      [tx, ty],
      [tx + lean * 0.3, ty + 0.045 * size],
    ],
    0.016 * broad,
    press(0.95, 0)
  );
  for (const s of own(10) > 0.35 ? [-1, 0, 1] : [-0.6, 0.7]) {
    const flick = own(40 + s) - 0.5;
    chalk.line(
      [
        [tx + s * 0.012 + lean * 0.2, ty + 0.03 * size],
        [tx + s * 0.034 + lean * 0.5 + flick * 0.02, ty + (0.085 + flick * 0.03) * size],
      ],
      0.006,
      0.7 * press(1, s)
    );
  }
}

/** What is chalked on the door after so many shifts and harvests; null while it is bare. */
export function buildHarvestChalk(shifts: number, harvests: number): THREE.BufferGeometry | null {
  const strokes = Math.min(shifts, MOST_SHIFTS);
  const ears = Math.min(harvests, MOST_HARVESTS);
  if (strokes + ears <= 0) return null;
  const chalk = new Chalk();
  for (let n = 0; n < strokes; n++) {
    const five = Math.floor(n / 5);
    // Every five a little askew, and set down where the hand happened to be.
    const cx = FIVES[five][0] + (hash(five * 9.1 + 2) - 0.5) * 0.02;
    const cy = FIVES[five][1] + (hash(five * 6.3 + 5) - 0.5) * 0.035;
    const skew = (hash(five * 3.7 + 1) - 0.5) * 0.05;
    const tall = 0.074 + 0.022 * hash(five * 8.9 + 3);
    const k = n % 5;
    const wander = (hash(n * 2.3) - 0.5) * 0.026,
      tilt = (hash(n * 4.1) - 0.5) * 0.024;
    // The oldest are half gone: rain on some, a shoulder against others.
    const age = 1 - n / strokes;
    const rubbed = hash(five * 5.3 + 9) * age;
    const press = (0.74 + 0.26 * hash(n * 3.9)) * (1 - 0.72 * rubbed);
    const width = 0.0135 + 0.004 * hash(n * 7.7);
    if (k < 4) {
      let x = cx - 0.066 + k * 0.044 + wander * 0.4;
      // Nobody draws down a joint between planks.
      const joint = fromJoint(x);
      if (Math.abs(joint) < 0.014) x += Math.sign(joint || 1) * 0.014 - joint;
      const top = cy + tall + wander + skew * (k - 1.5) * 0.3,
        foot = cy - tall + (hash(n * 6.7) - 0.5) * 0.03 + skew * (k - 1.5) * 0.3;
      chalk.line(
        [
          [x + tilt + skew * 0.4, top],
          [x + wander * 0.3, cy],
          [x - tilt * 0.4 - skew * 0.4, foot],
        ],
        width,
        press
      );
    } else
      chalk.line(
        [
          [cx - 0.095 - 0.012 * hash(five), cy - 0.052 + wander],
          [cx, cy + wander * 0.4],
          [cx + 0.095 + 0.012 * hash(five + 0.5), cy + 0.056 + tilt],
        ],
        width,
        press
      );
  }
  for (let n = 0; n < ears; n++)
    ear(chalk, EAR_PLACES[n], n + 1, ears > 1 ? 1 - n / (ears - 1) : 0);
  return chalk.finish();
}
