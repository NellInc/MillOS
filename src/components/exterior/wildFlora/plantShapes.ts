/**
 * The wild plants of the banks and wood floors, late in summer (art entry E15).
 *
 * Real leaves, bent under their own weight, in place of flat pictures: a lady
 * fern's shuttlecock, a flag iris gone to seed, purple loosestrife in flower,
 * fleabane, and the harebell, which is the blue bell of August. All of one
 * season: nothing of spring stands beside a toadstool.
 *
 * Each plant is one geometry with colour in its corners and no picture, rooted
 * at y 0, in metres. Its normals are the plant's (up and out), not the leaf's,
 * so a leaf is as bright from behind as from in front. The far one has the same
 * outline in a fraction of the triangles.
 */
import * as THREE from 'three';

export const WILD_KINDS = ['fern', 'iris', 'loosestrife', 'fleabane', 'harebell'] as const;
export type WildKind = (typeof WILD_KINDS)[number];

/** Heights as grown, metres, for bounds and seating. */
export const WILD_HEIGHT: Record<WildKind, number> = {
  fern: 0.72,
  iris: 0.86,
  loosestrife: 1.12,
  fleabane: 0.42,
  harebell: 0.36,
};

/** A seeded stream of numbers from 0 to 1. */
const stream = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const GOLDEN = 2.399963;

class Plant {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly color: number[] = [];
  readonly index: number[] = [];

  /** One corner. Its normal leans out from the plant's middle; `lit` is how much light reaches it. */
  at(x: number, y: number, z: number, tint: THREE.Color, lit = 1) {
    this.position.push(x, y, z);
    const out = Math.hypot(x, z) || 1;
    const lean = Math.min(0.75, Math.hypot(x, z) * 2.2);
    const up = 1 / Math.hypot(1, lean);
    this.normal.push((x / out) * lean * up, up, (z / out) * lean * up);
    this.color.push(tint.r * lit, tint.g * lit, tint.b * lit);
    return this.position.length / 3 - 1;
  }
  face(...corners: number[]) {
    this.index.push(...corners);
  }
  done(name: string) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setIndex(this.index);
    g.name = name;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const hue = (hex: string) => new THREE.Color(hex);
const mix = (a: THREE.Color, b: THREE.Color, t: number) =>
  a.clone().lerp(b, Math.min(1, Math.max(0, t)));

/** A point along a stalk that leaves at `rise` radians over the ground and bends over by `droop`. */
function arch(length: number, rise: number, droop: number, t: number) {
  // Summed in short steps: the angle falls away faster toward the tip.
  let out = 0,
    up = 0,
    angle = rise;
  const steps = 10;
  for (let i = 0; i < steps; i++) {
    const s = ((i + 0.5) / steps) * t;
    angle = rise - droop * s * s;
    out += (Math.cos(angle) * length * t) / steps;
    up += (Math.sin(angle) * length * t) / steps;
  }
  return { out, up, angle };
}

function fern(far: boolean) {
  const p = new Plant();
  const rand = stream(4021);
  const root = hue('#26361f'),
    leaf = hue('#38592a'),
    tip = hue('#527536'),
    turned = hue('#7c6f38'),
    stalk = hue('#57502f');
  const fronds = far ? 8 : 10;
  for (let f = 0; f < fronds; f++) {
    const yaw = f * GOLDEN + (rand() - 0.5) * 0.5;
    const inner = f % 3 === 0;
    const length = (inner ? 0.68 : 0.84) * (0.86 + rand() * 0.24);
    const rise = inner ? 1.36 : 1.16 + rand() * 0.12;
    const droop = (inner ? 1.25 : 1.75) + rand() * 0.45;
    const dry = rand() < 0.1 ? 0.6 : rand() * 0.1;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    // Leaflets shorten toward both ends of the frond, longest a third of the way up.
    const pairs = far ? 5 : 14;
    const width = 0.155 * (0.88 + rand() * 0.24);
    const span = (t: number) =>
      width * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, t), 0.62)), 0.85);
    const put = (
      t: number,
      side: number,
      along: number,
      sag: number,
      tint: THREE.Color,
      lit: number
    ) => {
      const { out, up, angle } = arch(length, rise, droop, t);
      const o = 0.025 + out + Math.cos(angle) * along;
      const u = up + Math.sin(angle) * along - sag;
      return p.at(sin * o + cos * side, u, cos * o - sin * side, tint, lit);
    };
    const shade = (t: number) => 0.36 + 0.64 * Math.min(1, t * 1.6);
    const colour = (t: number, outer: number) =>
      mix(
        mix(mix(root, leaf, t * 2.6), tip, t * 0.55 + outer * 0.25),
        turned,
        dry * (0.45 + t * 0.7)
      );
    if (far) {
      // A frond far off is a notched blade.
      let left = put(0.1, -0.004, 0, 0, root, 0.4),
        right = put(0.1, 0.004, 0, 0, root, 0.4);
      for (let i = 1; i <= pairs; i++) {
        const t = 0.1 + (0.9 * i) / pairs;
        const w = i === pairs ? 0.002 : span((t - 0.1) / 0.9) * 0.86;
        const l = put(t, -w, 0.03, w * 0.24, colour(t, 1), shade(t)),
          r = put(t, w, 0.03, w * 0.24, colour(t, 1), shade(t)),
          m = put(t, 0, 0, 0, colour(t, 0), shade(t));
        p.face(left, m, l, left, right, m, right, r, m);
        left = right = m;
      }
      continue;
    }
    // The stalk, a flat strip seen between the leaflets.
    let a = put(0, -0.006, 0, 0, stalk, 0.4),
      b = put(0, 0.006, 0, 0, stalk, 0.4);
    for (let i = 1; i <= 5; i++) {
      const t = i / 5;
      const c = put(t, -0.005 * (1 - t), 0, 0, mix(stalk, leaf, t), shade(t)),
        d = put(t, 0.005 * (1 - t), 0, 0, mix(stalk, leaf, t), shade(t));
      p.face(a, b, c, b, d, c);
      a = c;
      b = d;
    }
    for (let i = 0; i < pairs; i++) {
      const at = i / (pairs - 1);
      const t = 0.13 + 0.86 * at;
      const w = Math.max(0.012, span(at * 0.93 + 0.05));
      const half = ((0.86 * length) / pairs) * 0.52;
      for (const side of [-1, 1]) {
        // Each leaflet sweeps toward the tip and hangs a little below its stalk.
        const jitter = 0.86 + rand() * 0.28;
        const lit = shade(t) * (0.88 + rand() * 0.22);
        const reach = w * jitter;
        const foot = put(t, 0, -half * 0.7, 0, colour(t, 0), lit * 0.86),
          low = put(t, side * reach * 0.52, half * 0.05 - half, reach * 0.1, colour(t, 0.4), lit),
          end = put(t, side * reach, half * 1.5, reach * 0.34, colour(t, 1), lit * 1.05),
          high = put(t, side * reach * 0.46, half * 1.25, reach * 0.06, colour(t, 0.5), lit);
        p.face(foot, low, high, low, end, high);
      }
    }
  }
  return p.done(far ? 'wild-fern-far' : 'wild-fern');
}

/** A sword leaf: a strip with a fold down its middle, bending over at the tip. */
function sword(
  p: Plant,
  x: number,
  z: number,
  yaw: number,
  length: number,
  rise: number,
  droop: number,
  width: number,
  rows: number,
  low: THREE.Color,
  high: THREE.Color,
  end: THREE.Color
) {
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  let last: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const { out, up } = arch(length, rise, droop, t);
    const half = width * (r === rows ? 0.04 : Math.pow(1 - t, 0.45) * (0.78 + 0.5 * t));
    const lit = 0.4 + 0.6 * Math.min(1, t * 2.4);
    const tint = mix(mix(low, high, t * 1.4), end, (t - 0.72) * 3.4);
    const now = [-1, 0, 1].map((side) =>
      p.at(
        x + sin * (out + (side ? 0 : half * 0.35)) + cos * half * side,
        up,
        z + cos * (out + (side ? 0 : half * 0.35)) - sin * half * side,
        tint,
        lit * (side < 0 ? 0.82 : side > 0 ? 1.08 : 0.96)
      )
    );
    if (r)
      for (const k of [0, 1]) p.face(last[k], last[k + 1], now[k], last[k + 1], now[k + 1], now[k]);
    last = now;
  }
}

/** A stem of three sides, or two crossed ones far off, from the foot to `to`. */
function stem(
  p: Plant,
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  tint: THREE.Color,
  lit = 1
) {
  const ring = (at: THREE.Vector3, r: number, light: number) =>
    [0, 1, 2].map((k) =>
      p.at(at.x + Math.cos(k * 2.0944) * r, at.y, at.z + Math.sin(k * 2.0944) * r, tint, light)
    );
  const a = ring(from, radius, lit * 0.5),
    b = ring(to, radius * 0.6, lit);
  for (let k = 0; k < 3; k++) {
    const n = (k + 1) % 3;
    p.face(a[k], a[n], b[k], a[n], b[n], b[k]);
  }
}

/** A lathe standing on `foot`, along `axis`: rings of [how far along, radius, tint, light]. */
function lathe(
  p: Plant,
  foot: THREE.Vector3,
  axis: THREE.Vector3,
  sides: number,
  rings: readonly (readonly [number, number, THREE.Color, number])[],
  bumps = 0
) {
  const w = axis.clone().normalize();
  const u = new THREE.Vector3(w.z, 0, -w.x);
  if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
  u.normalize();
  const v = new THREE.Vector3().crossVectors(w, u);
  let last: number[] = [];
  const q = new THREE.Vector3();
  rings.forEach(([along, radius, tint, lit], r) => {
    const now: number[] = [];
    for (let s = 0; s < sides; s++) {
      const a = ((s + (r % 2) * 0.5) / sides) * Math.PI * 2;
      const knob = 1 + bumps * ((s * 7 + r * 5) % 3 === 0 ? 1 : -0.4);
      q.copy(foot)
        .addScaledVector(w, along)
        .addScaledVector(u, Math.cos(a) * radius * knob)
        .addScaledVector(v, Math.sin(a) * radius * knob);
      now.push(
        p.at(q.x, q.y, q.z, tint, lit * (1 + bumps * 0.5 * (((s * 5 + r * 3) % 4) / 3 - 0.5)))
      );
    }
    if (last.length)
      for (let s = 0; s < sides; s++) {
        const n = (s + 1) % sides;
        p.face(last[s], last[n], now[s], last[n], now[n], now[s]);
      }
    last = now;
  });
}

function iris(far: boolean) {
  const p = new Plant();
  const rand = stream(911);
  const low = hue('#384c27'),
    high = hue('#557135'),
    grey = hue('#68804a'),
    dry = hue('#a68b4c'),
    pod = hue('#6f8a3a'),
    ripe = hue('#7d6536');
  const leaves = far ? 12 : 26;
  for (let i = 0; i < leaves; i++) {
    // Leaves stand in fans, so a clump has two or three fronts, not a ball of blades.
    const fan = i % 3;
    const line = fan * 1.05 + 0.4;
    const along = ((i % 8) / 7 - 0.5) * 0.2;
    const x = Math.cos(line) * along + Math.cos(fan * 2.1) * 0.07,
      z = Math.sin(line) * along + Math.sin(fan * 2.1) * 0.07;
    const side = along >= 0 ? 1 : -1;
    const yaw = Math.atan2(Math.cos(line) * side, Math.sin(line) * side) + (rand() - 0.5) * 0.5;
    const length = 0.58 + rand() * 0.34;
    const flops = rand() < 0.2;
    sword(
      p,
      x,
      z,
      yaw,
      length,
      1.5 - Math.abs(along) * 2.2,
      flops ? 2.7 : 0.35 + rand() * 0.6,
      0.015 + rand() * 0.006,
      far ? 2 : flops ? 6 : 4,
      low,
      rand() < 0.4 ? grey : high,
      rand() < 0.55 ? dry : high
    );
  }
  // Flowering is over: fat green pods, one split and brown.
  for (let i = 0; i < 3; i++) {
    const a = i * 2.2 + 0.5;
    const foot = new THREE.Vector3(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05);
    const top = new THREE.Vector3(Math.cos(a) * 0.13, 0.62 + i * 0.07, Math.sin(a) * 0.13);
    stem(p, foot, top, 0.006, high);
    const tint = i === 1 ? ripe : pod;
    for (let k = 0; k < (far ? 1 : 2); k++)
      lathe(
        p,
        top.clone().setY(top.y - k * 0.1),
        new THREE.Vector3(Math.cos(a + k * 2) * 0.6, 1, Math.sin(a + k * 2) * 0.6),
        far ? 3 : 5,
        [
          [0, 0.004, tint, 0.7],
          [0.02, 0.014, tint, 0.85],
          [0.055, 0.0135, tint, 1.05],
          [0.078, 0.002, mix(tint, dry, 0.6), 1],
        ]
      );
  }
  return p.done(far ? 'wild-iris-far' : 'wild-iris');
}

const SPIKE = { plum: hue('#74336d'), magenta: hue('#a24c93'), pale: hue('#c487b8') };
/** Rings of small open flowers, each a leaf-shaped petal pair standing out and up from the stem. */
function whorledSpike(
  p: Plant,
  foot: THREE.Vector3,
  axis: THREE.Vector3,
  long: number,
  rand: () => number
) {
  const w = axis.clone().normalize();
  const u = new THREE.Vector3(w.z, 0, -w.x).normalize();
  const v = new THREE.Vector3().crossVectors(w, u);
  const whorls = Math.round(long / 0.021);
  const q = new THREE.Vector3();
  for (let r = 0; r < whorls; r++) {
    const t = r / whorls;
    const size = 0.029 * Math.min(1, 0.6 + t * 2.2) * (1 - 0.72 * t * t);
    const around = t > 0.7 ? 4 : 6;
    for (let k = 0; k < around; k++) {
      const a = ((k + (r % 2) * 0.5 + rand() * 0.35) / around) * Math.PI * 2;
      const wide = (0.8 * Math.PI) / around;
      const spot = (turn: number, reach: number, along: number, tint: THREE.Color, lit: number) => {
        q.copy(foot)
          .addScaledVector(w, t * long + along)
          .addScaledVector(u, Math.cos(turn) * reach)
          .addScaledVector(v, Math.sin(turn) * reach);
        return p.at(q.x, q.y, q.z, tint, lit);
      };
      const own = 0.8 + rand() * 0.4;
      const open = mix(SPIKE.magenta, SPIKE.pale, rand() * 0.55);
      p.face(
        spot(a, 0.003, 0, SPIKE.plum, 0.7),
        spot(a - wide, size * own, size * 0.3, open, 0.9 + 0.2 * t),
        spot(a + wide, size * own * 0.94, size * 0.5, open, 1.02 + 0.2 * t)
      );
    }
  }
}

function loosestrife(far: boolean) {
  const p = new Plant();
  const rand = stream(6133);
  const green = hue('#3c5429'),
    red = hue('#5f4433'),
    leafHigh = hue('#567034'),
    turning = hue('#8d5b3a');
  const { plum, magenta, pale } = SPIKE;
  const spikes = far ? 5 : 8;
  for (let i = 0; i < spikes; i++) {
    const a = i * GOLDEN;
    const out = 0.05 + 0.055 * Math.sqrt(i);
    const height = 0.72 + rand() * 0.42 - i * 0.02;
    const foot = new THREE.Vector3(Math.cos(a) * out * 0.6, 0, Math.sin(a) * out * 0.6);
    const lean = 0.06 + rand() * 0.12;
    const top = new THREE.Vector3(
      foot.x + Math.cos(a) * lean,
      height * 0.6,
      foot.z + Math.sin(a) * lean
    );
    stem(p, foot, top, 0.0065, mix(green, red, 0.55));
    const axis = new THREE.Vector3(
      Math.cos(a) * lean * 1.5,
      height * 0.6,
      Math.sin(a) * lean * 1.5
    );
    const long = height * 0.42;
    // The spike: whorls of small flowers, thinning to a pointed tip still in bud.
    if (!far) {
      whorledSpike(p, top, axis, long, rand);
    }
    const whorls = 4;
    const rings: [number, number, THREE.Color, number][] = [];
    for (let w = 0; w <= whorls; w++) {
      const t = w / whorls;
      // Near, only the dark heart shows between the flowers.
      rings.push([
        t * long,
        Math.max(
          0.0016,
          (far ? 0.022 : 0.012) * Math.min(1, 0.55 + t * 2) * (1 - Math.pow(t, 2.2))
        ),
        w === 0
          ? green
          : mix(w % 2 ? magenta : plum, w % 3 === 1 ? pale : plum, 0.25 + 0.3 * rand()),
        0.72 + 0.4 * t,
      ]);
    }
    lathe(p, top, axis, far ? 4 : 3, rings, far ? 0.1 : 0);
    // Pairs of narrow leaves up the stem, a few already red.
    const pairs = far ? 2 : 6;
    for (let k = 0; k < pairs; k++) {
      const t = 0.18 + (0.8 * k) / pairs;
      const turn = a + (k % 2) * 1.57;
      for (const side of [0, Math.PI]) {
        const { x, y, z } = foot.clone().lerp(top, t);
        const size = 0.15 * (1.15 - t * 0.6) * (0.85 + rand() * 0.3);
        const yaw = turn + side;
        const sin = Math.sin(yaw),
          cos = Math.cos(yaw);
        const tint = rand() < 0.16 ? turning : mix(green, leafHigh, t);
        const lit = 0.5 + 0.5 * t;
        const b = p.at(x, y, z, tint, lit * 0.8),
          l = p.at(
            x + sin * size * 0.4 + cos * 0.016,
            y + size * 0.2,
            z + cos * size * 0.4 - sin * 0.016,
            tint,
            lit
          ),
          r = p.at(
            x + sin * size * 0.4 - cos * 0.016,
            y + size * 0.2,
            z + cos * size * 0.4 + sin * 0.016,
            tint,
            lit * 0.86
          ),
          e = p.at(x + sin * size, y + size * 0.12, z + cos * size, tint, lit * 1.05);
        p.face(b, l, r, l, e, r);
      }
    }
  }
  return p.done(far ? 'wild-loosestrife-far' : 'wild-loosestrife');
}

function fleabane(far: boolean) {
  const p = new Plant();
  const rand = stream(2749);
  const grey = hue('#5f7446'),
    pale = hue('#84965f'),
    gold = hue('#e0a92a'),
    lemon = hue('#ecc64d'),
    heart = hue('#b8781c');
  const heads = far ? 9 : 15;
  for (let i = 0; i < heads; i++) {
    const a = i * GOLDEN + 0.3;
    const out = 0.2 * Math.sqrt((i + 0.4) / heads);
    const height = (0.4 - out * 0.45) * (0.86 + rand() * 0.24);
    const foot = new THREE.Vector3(Math.cos(a) * out * 0.35, 0, Math.sin(a) * out * 0.35);
    const top = new THREE.Vector3(Math.cos(a) * out, height, Math.sin(a) * out);
    if (!far) stem(p, foot, top, 0.0035, grey, 0.9);
    // A flower: a ring of rays round a raised heart, tipped a little outward.
    const size = 0.021 + rand() * 0.007;
    const rays = far ? 5 : 11;
    const tip = 0.3 + rand() * 0.35;
    const ax = new THREE.Vector3(Math.cos(a) * tip, 1, Math.sin(a) * tip).normalize();
    const u = new THREE.Vector3(ax.y, -ax.x, 0).normalize();
    const v = new THREE.Vector3().crossVectors(ax, u);
    const spot = (r: number, turn: number, lift: number, tint: THREE.Color, lit: number) =>
      p.at(
        top.x + (u.x * Math.cos(turn) + v.x * Math.sin(turn)) * r + ax.x * lift,
        top.y + (u.y * Math.cos(turn) + v.y * Math.sin(turn)) * r + ax.y * lift,
        top.z + (u.z * Math.cos(turn) + v.z * Math.sin(turn)) * r + ax.z * lift,
        tint,
        lit
      );
    const middle = spot(0, 0, 0.004, gold, 0.9);
    for (let k = 0; k < rays; k++) {
      const t = (k / rays) * Math.PI * 2;
      const half = (Math.PI / rays) * (far ? 0.98 : 0.8);
      const tint = k % 2 ? gold : lemon;
      p.face(middle, spot(size, t - half, 0.001, tint, 1), spot(size, t + half, 0, tint, 0.93));
    }
    if (!far) {
      const cap = spot(0, 0, 0.0085, heart, 1.1);
      for (let k = 0; k < 6; k++) {
        const t = (k / 6) * Math.PI * 2;
        p.face(
          cap,
          spot(size * 0.4, t, 0.0055, heart, 0.8),
          spot(size * 0.4, t + 1.05, 0.0055, heart, 0.8)
        );
      }
    }
  }
  // Soft grey leaves, all the way up.
  for (let i = 0; i < (far ? 16 : 52); i++) {
    const a = i * GOLDEN;
    const t = (i + 0.5) / (far ? 16 : 52);
    const y = 0.02 + 0.27 * t;
    const from = 0.05 + 0.1 * rand();
    const size = (far ? 0.14 : 0.105) * (1.2 - t * 0.45);
    const sin = Math.sin(a),
      cos = Math.cos(a);
    const tint = mix(grey, pale, t * 0.8 + rand() * 0.2);
    const lit = 0.45 + 0.55 * t;
    const b = p.at(sin * from, y, cos * from, tint, lit * 0.75),
      l = p.at(
        sin * (from + size * 0.45) + cos * size * 0.2,
        y + size * 0.3,
        cos * (from + size * 0.45) - sin * size * 0.2,
        tint,
        lit
      ),
      r = p.at(
        sin * (from + size * 0.45) - cos * size * 0.2,
        y + size * 0.3,
        cos * (from + size * 0.45) + sin * size * 0.2,
        tint,
        lit * 0.88
      ),
      e = p.at(sin * (from + size), y + size * 0.16, cos * (from + size), tint, lit * 1.06);
    p.face(b, l, r, l, e, r);
  }
  return p.done(far ? 'wild-fleabane-far' : 'wild-fleabane');
}

function harebell(far: boolean) {
  const p = new Plant();
  const rand = stream(5107);
  const thread = hue('#5c6f3f'),
    leaf = hue('#46602f'),
    deep = hue('#565c94'),
    blue = hue('#7a83b8'),
    rim = hue('#a2a9d0');
  const stems = far ? 6 : 9;
  for (let i = 0; i < stems; i++) {
    const a = i * GOLDEN + 1;
    const out = 0.11 * Math.sqrt((i + 0.5) / stems);
    const height = 0.22 + rand() * 0.14;
    const foot = new THREE.Vector3(Math.cos(a) * out * 0.5, 0, Math.sin(a) * out * 0.5);
    const top = new THREE.Vector3(Math.cos(a) * out * 1.5, height, Math.sin(a) * out * 1.5);
    stem(p, foot, top, far ? 0.0034 : 0.0026, thread, 0.95);
    for (let k = 0; k < (far ? 1 : 1 + (i % 2)); k++) {
      // Bells nod from a short thread bent over at the end.
      const turn = a + k * 2.3;
      const hang = foot.clone().lerp(top, 1 - k * 0.2);
      const nod = new THREE.Vector3(
        Math.cos(turn) * 0.03,
        0.006 - k * 0.004,
        Math.sin(turn) * 0.03
      );
      const neck = hang.clone().add(nod);
      if (!far) stem(p, hang, neck, 0.0014, thread);
      const axis = new THREE.Vector3(Math.cos(turn) * 0.55, -1, Math.sin(turn) * 0.55);
      const size = (far ? 1.05 : 0.82) * (0.9 + rand() * 0.25);
      lathe(p, neck, axis, far ? 4 : 6, [
        [0, 0.003 * size, thread, 0.8],
        [0.007 * size, 0.0105 * size, deep, 1],
        [0.021 * size, 0.0125 * size, blue, 1.02],
        [0.029 * size, 0.0195 * size, rim, 1.08],
      ]);
    }
  }
  for (let i = 0; i < (far ? 8 : 22); i++)
    sword(
      p,
      Math.cos(i * 2.1) * 0.03,
      Math.sin(i * 2.1) * 0.03,
      i * GOLDEN,
      0.13 + rand() * 0.12,
      1.2,
      1.6,
      far ? 0.006 : 0.004,
      2,
      leaf,
      thread,
      thread
    );
  return p.done(far ? 'wild-harebell-far' : 'wild-harebell');
}

const MAKE: Record<WildKind, (far: boolean) => THREE.BufferGeometry> = {
  fern,
  iris,
  loosestrife,
  fleabane,
  harebell,
};
export const buildPlant = (kind: WildKind, far: boolean) => MAKE[kind](far);
