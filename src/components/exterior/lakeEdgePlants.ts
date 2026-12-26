/**
 * What grows in the shallows (finWater): flag iris standing among its own sword leaves,
 * bulrush with the stalk running through its brown, and water-lily leaves with their
 * notch. They take the places of gold balls on rods, brown tubes and plain green discs,
 * in the same meshes, and cost about what those did.
 *
 * Every piece carries its own vertex colour, so it is pushed on to a plot's `parts`
 * as it is: `PlotGeometry.add` would paint it one colour.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';

type V3 = readonly [number, number, number];
type Rgb = readonly [number, number, number];

const linear = (hex: string): Rgb => new THREE.Color(hex).toArray() as [number, number, number];
const chance = (n: number, k: number) => {
  const v = Math.sin(n * 91.7 + k * 217.3) * 43758.5453;
  return v - Math.floor(v);
};
const mixed = (a: Rgb, b: Rgb, t: number, tone = 1): Rgb => [
  (a[0] + (b[0] - a[0]) * t) * tone,
  (a[1] + (b[1] - a[1]) * t) * tone,
  (a[2] + (b[2] - a[2]) * t) * tone,
];

/**
 * endWater: leaves that keep their green to the tip in a low sun, irises with petals that
 * arch over, and loosestrife in florets. ART endWater: always, when it is on for good.
 */
const FINE = artOn('endWater');
const SWORD = {
  foot: linear(FINE ? '#294a23' : '#2f5129'),
  tip: linear(FINE ? '#68873e' : '#7d9a4e'),
};
const RUSH = {
  foot: linear(FINE ? '#35522a' : '#3c5a2c'),
  tip: linear(FINE ? '#758748' : '#8a9a55'),
};
const STALK = linear('#64793c');
const BROWN = { foot: linear('#4a2f1c'), tip: linear('#6d4a2d') };
const SPENT = linear('#a98d5c');
const YELLOW = linear('#e6b20c');
const YELLOW_DEEP = linear('#a86a0c');
const PAD = [linear('#3c6b34'), linear('#6a8a3f')] as const;
const PAD_RIM = [linear('#2c5230'), linear('#7a7a3c')] as const;
const PURPLE = [
  linear(FINE ? '#8a3b8e' : '#7d3a78'),
  linear(FINE ? '#c266b2' : '#a3588f'),
] as const;

/** Triangles with a colour at each corner. */
class Sprig {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly c: number[] = [];
  tri(a: V3, b: V3, c: V3, ca: Rgb, cb: Rgb, cc: Rgb, normal?: V3) {
    let n = normal;
    if (!n) {
      const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(x, y, z) || 1;
      n = [x / l, y / l, z / l];
    }
    this.p.push(...a, ...b, ...c);
    this.n.push(...n, ...n, ...n);
    this.c.push(...ca, ...cb, ...cc);
  }
  /** With a direction of its own at each corner. */
  round(a: V3, b: V3, c: V3, ca: Rgb, cb: Rgb, cc: Rgb, na: V3, nb: V3, nc: V3) {
    this.p.push(...a, ...b, ...c);
    this.n.push(...na, ...nb, ...nc);
    this.c.push(...ca, ...cb, ...cc);
  }
  /** Seen from both sides, and lit alike from both: a leaf lets the light through. */
  leaf(a: V3, b: V3, c: V3, ca: Rgb, cb: Rgb, cc: Rgb, normal: V3) {
    this.tri(a, b, c, ca, cb, cc, normal);
    this.tri(a, c, b, ca, cc, cb, normal);
  }
  finish(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    // The directions above are written as they are thought of, not to the length of one.
    g.normalizeNormals();
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((this.p.length / 3) * 2), 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}

/** A long leaf in three lengths, `lean` metres out at its tip, bowed over by `bow`. */
function blade(
  s: Sprig,
  [x, y, z]: V3,
  yaw: number,
  height: number,
  wide: number,
  lean: number,
  bow: number,
  colours: { foot: Rgb; tip: Rgb },
  tone: number
) {
  // The flat of the leaf faces across the way it leans.
  const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
  const steps = [0, 0.45, 0.8, 1] as const;
  const widths = [0.85, 1, 0.62, 0] as const;
  const at = steps.map((t): V3 => {
    const out = lean * t + bow * t * t * t;
    return [x + dx * out, y + height * (t - bow * 0.35 * t * t * t), z + dz * out];
  });
  const edge = (i: number, side: number): V3 => [
    at[i][0] + dz * wide * widths[i] * side,
    at[i][1],
    at[i][2] - dx * wide * widths[i] * side,
  ];
  for (let i = 0; i < 3; i++) {
    const [ca, cb] = [
      mixed(colours.foot, colours.tip, steps[i], tone),
      mixed(colours.foot, colours.tip, steps[i + 1], tone),
    ];
    // Turned well up toward the sky, so a stand is lit as one soft thing.
    const n: V3 = [dx * 0.5, 0.75, dz * 0.43];
    s.leaf(edge(i, -1), edge(i, 1), edge(i + 1, -1), ca, ca, cb, n);
    if (i < 2) s.leaf(edge(i, 1), edge(i + 1, 1), edge(i + 1, -1), ca, cb, cb, n);
  }
}

/** A tube of `sides` between two heights on a leaning line, closed by nothing. */
function tube(s: Sprig, from: V3, to: V3, r0: number, r1: number, sides: number, a: Rgb, b: Rgb) {
  const ring = (at: V3, r: number, k: number): V3 => {
    const w = (k / sides) * Math.PI * 2;
    return [at[0] + Math.cos(w) * r, at[1], at[2] + Math.sin(w) * r];
  };
  const facing = (k: number): V3 => {
    const w = (k / sides) * Math.PI * 2;
    return [Math.cos(w) * 0.95, 0.31, Math.sin(w) * 0.95];
  };
  for (let k = 0; k < sides; k++) {
    const n = facing(k + 0.5);
    const [p, q, u, v] = [
      ring(from, r0, k),
      ring(from, r0, k + 1),
      ring(to, r1, k),
      ring(to, r1, k + 1),
    ];
    if (FINE && sides > 3) {
      // Lit as the round thing it is: a brown head was a six-sided block beside the eye.
      const [n0, n1] = [facing(k), facing(k + 1)];
      if (r0 > 0) s.round(p, u, q, a, b, a, n0, n0, n1);
      if (r1 > 0) s.round(q, u, v, a, b, b, n1, n0, n1);
      continue;
    }
    if (r0 > 0) s.tri(p, u, q, a, b, a, n);
    if (r1 > 0) s.tri(q, u, v, a, b, b, n);
  }
}
const up = ([x, y, z]: V3, dy: number, lean: readonly [number, number]): V3 => [
  x + lean[0] * dy,
  y + dy,
  z + lean[1] * dy,
];

/**
 * A petal along `turn` from rows of [out, up, half width, how far the middle stands over the
 * edges], each with its colour. The last row may be a point.
 */
type PetalRow = readonly [number, number, number, number, Rgb];
function petal(
  s: Sprig,
  at: V3,
  turn: number,
  size: number,
  rows: readonly PetalRow[],
  above = false
) {
  // One that hangs over is only ever seen from above: its underside is not drawn.
  const face = (a: V3, b: V3, c: V3, ca: Rgb, cb: Rgb, cc: Rgb, n: V3, side: number) => {
    if (!above) s.leaf(a, b, c, ca, cb, cc, n);
    else if (side > 0) s.tri(a, b, c, ca, cb, cc, n);
    else s.tri(a, c, b, ca, cc, cb, n);
  };
  const [dx, dz] = [Math.cos(turn), Math.sin(turn)];
  const point = ([out, y, wide, keel]: PetalRow, side: number): V3 => [
    at[0] + (dx * out - dz * wide * side) * size,
    at[1] + (y + (side ? 0 : keel)) * size,
    at[2] + (dz * out + dx * wide * side) * size,
  ];
  for (let i = 0; i + 1 < rows.length; i++) {
    const [a, b] = [rows[i], rows[i + 1]];
    for (const side of [-1, 1]) {
      const n: V3 = [dx * 0.4 - dz * side * 0.3, 0.86, dz * 0.4 + dx * side * 0.3];
      const [am, ae, bm] = [point(a, 0), point(a, side), point(b, 0)];
      face(am, ae, bm, a[4], a[4], b[4], n, side);
      if (b[2] > 0) face(ae, point(b, side), bm, a[4], b[4], b[4], n, side);
    }
  }
}

/** The same flower with its falls arched over and standards that lean in (endWater). */
function archedFlag(s: Sprig, at: V3, turn: number, size: number) {
  const pale = mixed(YELLOW, [1, 0.86, 0.3], 0.25);
  const shade = mixed(YELLOW, YELLOW_DEEP, 0.35);
  for (let k = 0; k < 3; k++) {
    const a = turn + (k * Math.PI * 2) / 3;
    petal(
      s,
      at,
      a,
      size,
      [
        [0.05, 0, 0.12, 0.05, YELLOW_DEEP],
        [0.62, 0.27, 0.31, 0.07, YELLOW],
        [1.08, -0.08, 0.41, 0.04, pale],
        [1.17, -0.7, 0, 0, shade],
      ],
      true
    );
    // The standards are flat: two triangles to a side, broad above the middle.
    const b = a + Math.PI / 3;
    const [ex, ez] = [Math.cos(b), Math.sin(b)];
    const on = (out: number, y: number, side: number): V3 => [
      at[0] + (ex * out - ez * side) * size,
      at[1] + y * size,
      at[2] + (ez * out + ex * side) * size,
    ];
    const [l, r] = [on(0.26, 0.5, -0.2), on(0.26, 0.5, 0.2)];
    const n: V3 = [ex * 0.5, 0.8, ez * 0.5];
    s.leaf(on(0.04, 0, 0), l, r, shade, pale, pale, n);
    s.leaf(l, on(0.16, 0.98, 0), r, pale, YELLOW, pale, n);
  }
}

/** The flower of a yellow flag: three broad petals that fall and three that stand. */
function flag(s: Sprig, at: V3, turn: number, size: number) {
  if (FINE) return archedFlag(s, at, turn, size);
  // ART endWater: goes when endWater is on for good.
  for (let k = 0; k < 3; k++) {
    const a = turn + (k * Math.PI * 2) / 3;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const point = (out: number, y: number, side: number): V3 => [
      at[0] + (dx * out - dz * side) * size,
      at[1] + y * size,
      at[2] + (dz * out + dx * side) * size,
    ];
    const n: V3 = [dx * 0.35, 0.9, dz * 0.35];
    // Out from the throat, broad at the turn, and down to a blunt tip.
    const throat = point(0, 0.05, 0);
    const [l, r] = [point(0.6, 0.16, -0.38), point(0.6, 0.16, 0.38)];
    const [ltip, rtip] = [point(1.0, -0.4, -0.2), point(1.0, -0.4, 0.2)];
    s.leaf(throat, l, r, YELLOW_DEEP, YELLOW, YELLOW, n);
    s.leaf(l, ltip, r, YELLOW, YELLOW, YELLOW, n);
    s.leaf(r, ltip, rtip, YELLOW, YELLOW, YELLOW, n);
    // Between two falls a narrow petal stands up.
    const b = a + Math.PI / 3;
    const [ex, ez] = [Math.cos(b), Math.sin(b)];
    s.leaf(
      [at[0] - ez * 0.15 * size, at[1] + 0.05 * size, at[2] + ex * 0.15 * size],
      [at[0] + ez * 0.15 * size, at[1] + 0.05 * size, at[2] - ex * 0.15 * size],
      [at[0] + ex * 0.3 * size, at[1] + 0.72 * size, at[2] + ez * 0.3 * size],
      YELLOW,
      YELLOW,
      YELLOW,
      [ex * 0.5, 0.8, ez * 0.5]
    );
  }
}

/** Flag iris: a flat fan or two of sword leaves, and flowers at about their height. */
function flagClump(s: Sprig, at: V3, seed: number, size: number) {
  const fans = 2;
  for (let f = 0; f < fans; f++) {
    const yaw = seed * 1.9 + f * 1.15;
    const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
    const leaves = 4;
    for (let k = 0; k < leaves; k++) {
      const across = (k - (leaves - 1) / 2) / leaves;
      const n = seed * 7 + f * 11 + k;
      const foot: V3 = [
        at[0] + dx * across * 0.13 + dz * f * 0.09,
        at[1],
        at[2] + dz * across * 0.13 - dx * f * 0.09,
      ];
      const height = size * (0.98 - 0.5 * Math.abs(across) + 0.18 * chance(n, 1));
      blade(
        s,
        foot,
        yaw + (across < 0 ? Math.PI : 0),
        height,
        0.021 + 0.006 * chance(n, 2),
        Math.abs(across) * 0.62 * size,
        0.1 * chance(n, 3),
        SWORD,
        0.85 + 0.3 * chance(n, 4)
      );
    }
  }
  for (let k = 0; k < 2; k++) {
    const n = seed * 5 + k;
    const lean = [(chance(n, 5) - 0.5) * 0.22, (chance(n, 6) - 0.5) * 0.22] as const;
    const tall = size * (0.86 + 0.24 * k + 0.1 * chance(n, 7));
    const root: V3 = [at[0] + (k - 0.5) * 0.1, at[1], at[2] + (0.5 - k) * 0.08];
    const head = up(root, tall, lean);
    tube(s, root, head, 0.009, 0.006, 3, SWORD.foot, STALK);
    flag(s, head, seed + k * 2.1, 0.088);
    // A bud below it, in its green sheath with the yellow showing.
    const bud = up(root, tall * 0.8, lean);
    const out = up(bud, 0.11, [lean[0] + 0.45, lean[1] - 0.3]);
    tube(s, bud, out, 0.011, 0, 3, STALK, YELLOW);
  }
}

/** Bulrush: long narrow leaves, and stalks that run on through the brown to a spent tip. */
function bulrushClump(s: Sprig, at: V3, seed: number, size: number, heads: number) {
  const leaves = 5;
  for (let k = 0; k < leaves; k++) {
    const n = seed * 13 + k;
    const yaw = (k / leaves) * Math.PI * 2 + chance(n, 1) * 0.9;
    const r = 0.03 + 0.1 * chance(n, 2);
    blade(
      s,
      [at[0] + Math.sin(yaw) * r, at[1], at[2] + Math.cos(yaw) * r],
      yaw,
      size * (0.72 + 0.42 * chance(n, 3)),
      0.0115 + 0.003 * chance(n, 4),
      0.08 + 0.12 * chance(n, 5),
      0.05 + 0.24 * chance(n, 6),
      RUSH,
      0.82 + 0.34 * chance(n, 7)
    );
  }
  for (let k = 0; k < heads; k++) {
    const n = seed * 17 + k;
    const yaw = seed + k * 2.3;
    const lean = [(chance(n, 1) - 0.5) * 0.16, (chance(n, 2) - 0.5) * 0.16] as const;
    const root: V3 = [at[0] + Math.sin(yaw) * 0.09, at[1], at[2] + Math.cos(yaw) * 0.09];
    const tall = size * (1.02 + 0.22 * chance(n, 3));
    const [low, high] = [tall - 0.2 - 0.05 * chance(n, 4), tall - 0.03];
    tube(s, root, up(root, low, lean), 0.0085, 0.0065, 3, RUSH.foot, STALK);
    const [a, b, c, d] = [low, low + 0.018, high - 0.02, high].map((h) => up(root, h, lean));
    tube(s, a, b, 0.0065, 0.0165, 5, BROWN.foot, BROWN.foot);
    tube(s, b, c, 0.0165, 0.0155, 5, BROWN.foot, BROWN.tip);
    tube(s, c, d, 0.0155, 0.005, 5, BROWN.tip, SPENT);
    tube(
      s,
      d,
      up(root, tall + (FINE ? 0.085 : 0.13), lean),
      FINE ? 0.0032 : 0.0045,
      0,
      3,
      FINE ? BROWN.tip : SPENT,
      SPENT
    );
  }
}

/** Purple loosestrife: the colour of an August bank, a few spires on leafy stems. */
function loosestrife(s: Sprig, at: V3, seed: number, size: number) {
  for (let k = 0; k < 4; k++) {
    const n = seed * 23 + k;
    const a = seed + k * 1.7;
    const root: V3 = [at[0] + Math.cos(a) * 0.09, at[1], at[2] + Math.sin(a) * 0.09];
    const lean = [Math.cos(a) * 0.12, Math.sin(a) * 0.12] as const;
    const tall = size * (0.72 + 0.4 * chance(n, 1));
    const foot = up(root, tall * 0.52, lean);
    tube(s, root, foot, 0.009, 0.007, 3, SWORD.foot, STALK);
    const belly = up(root, tall * 0.62, lean);
    if (FINE) {
      // Whorls of small ragged flowers stand off a dark stem, broad and close below, smaller
      // toward the buds at the tip: each flower opens outward, and no whorl repeats the last.
      const top = up(root, tall * 1.1, lean);
      const heart = mixed(PURPLE[0], STALK, 0.35, 0.4);
      tube(s, foot, top, 0.0095, 0.002, 3, heart, mixed(PURPLE[0], STALK, 0.5, 0.8));
      const whorls = 14;
      for (let w = 0; w < whorls; w++) {
        const t = w / (whorls - 1);
        const mid = up(root, tall * (0.53 + 0.55 * t ** 0.92), lean);
        const reach = (0.0085 + 0.026 * (1 - t) ** 0.7) * (0.85 + size * 0.2);
        for (let f = 0; f < 3; f++) {
          const q = n * 7 + w * 4 + f;
          const turn = w * 2.4 + (f / 3) * Math.PI * 2 + (chance(q, 1) - 0.5) * 0.9;
          const out = reach * (0.75 + 0.5 * chance(q, 2));
          const wide = reach * (0.52 + 0.28 * chance(q, 3));
          const tip = chance(q, 6) < 0.5 ? -1 : 1;
          const [dx, dz] = [Math.cos(turn), Math.sin(turn)];
          const lift = (chance(q, 4) - 0.5) * 0.016;
          const outer = (side: number): V3 => [
            mid[0] + dx * out - dz * wide * side,
            mid[1] + lift + out * (0.12 + 0.3 * chance(q, 5)) + side * tip * (0.009 + reach * 0.5),
            mid[2] + dz * out + dx * wide * side,
          ];
          const hue = mixed(
            PURPLE[1],
            PURPLE[0],
            chance(q, 7) * 0.7 + t * 0.3,
            0.72 + 0.5 * chance(q, 8)
          );
          const throat: V3 = [mid[0], mid[1] + lift - 0.004, mid[2]];
          s.leaf(throat, outer(-1), outer(1), heart, hue, hue, [dx * 0.72, 0.69, dz * 0.72]);
        }
      }
    } else {
      // ART endWater: goes when endWater is on for good.
      tube(s, foot, belly, 0.006, 0.021, 5, PURPLE[0], PURPLE[1]);
      tube(s, belly, up(root, tall, lean), 0.021, 0, 5, PURPLE[1], PURPLE[0]);
    }
    for (let l = 0; l < (FINE ? 2 : 3); l++)
      blade(
        s,
        up(root, tall * (0.12 + 0.13 * l), lean),
        a + l * 2.4,
        0.09,
        0.013,
        0.1,
        0.02,
        SWORD,
        1
      );
  }
}

/**
 * One wet corner of the shore round (x, z), in place of six or seven rods: `ground` is
 * the height the rods stood at, or the river's bank itself. The caller seats the pieces of
 * the sunk lake on its bank.
 */
export function lakeEdgeClump(
  x: number,
  ground: number | ((x: number, z: number) => number),
  z: number,
  seed: number
): THREE.BufferGeometry[] {
  const pieces: THREE.BufferGeometry[] = [];
  const plant = (draw: (s: Sprig, at: V3) => void, angle: number, out: number) => {
    const s = new Sprig();
    const [px, pz] = [x + Math.cos(angle) * out, z + Math.sin(angle) * out * 0.9];
    draw(s, [px, typeof ground === 'number' ? ground : ground(px, pz), pz]);
    pieces.push(s.finish());
  };
  const turn = seed * 0.83;
  plant((s, at) => flagClump(s, at, seed + 0.4, 0.86), turn, 0.5);
  plant((s, at) => bulrushClump(s, at, seed + 1.7, 1.12, 3), turn + 2.2, 0.62);
  plant((s, at) => bulrushClump(s, at, seed + 3.1, 0.86, 1), turn + 3.5, 0.8);
  if (seed % 2 < 1) plant((s, at) => flagClump(s, at, seed + 5.3, 0.7), turn + 4.5, 0.62);
  else plant((s, at) => loosestrife(s, at, seed + 2.9, 0.95), turn + 4.9, 0.6);
  return pieces;
}

/** A flag iris in a flower bed (endWater): two fans of sword leaves and two flowers, `size` m tall. */
export function bedFlag(
  x: number,
  soil: number,
  z: number,
  seed: number,
  size = 0.62
): THREE.BufferGeometry {
  const s = new Sprig();
  flagClump(s, [x, soil - 0.01, z], seed + 0.7, size);
  return s.finish();
}

/**
 * The same plants at places the caller knows to be wet (endWater): along a pond's rim or a
 * ditch, where a round clump would stand half on the stone.
 */
export function lakeEdgeRow(places: readonly V3[], seed: number, size = 1): THREE.BufferGeometry[] {
  return places.map((at, k) => {
    const s = new Sprig();
    const kind = (k + Math.floor(seed)) % 4;
    const n = seed * 1.3 + k * 2.7;
    if (kind === 1) bulrushClump(s, at, n, 1.05 * size, 3);
    else if (kind === 3) bulrushClump(s, at, n, 0.82 * size, 1);
    else flagClump(s, at, n, (kind ? 0.68 : 0.8) * size);
    return s.finish();
  });
}

/** A water-lily leaf with its notch, a little turned up at the rim, on water at `y`. */
export function lilyLeaf(
  x: number,
  y: number,
  z: number,
  radius: number,
  seed: number
): THREE.BufferGeometry {
  const s = new Sprig();
  const parts = FINE ? 17 : 11;
  const notch = 0.42;
  const turn = seed * 2.399;
  const old = chance(seed, 1) < 0.3 ? 1 : 0;
  const tone = 0.86 + 0.3 * chance(seed, 2);
  const [middle, edge] = [
    mixed(PAD[0], PAD[1], 0.35 + 0.65 * chance(seed, 3), tone),
    mixed(PAD_RIM[old], PAD[0], 0.3, tone),
  ];
  const rim = (k: number): V3 => {
    const a = turn + notch / 2 + ((Math.PI * 2 - notch) * k) / parts;
    const r = radius * (1 + 0.035 * Math.sin(a * 5 + seed));
    return [x + Math.cos(a) * r, y + 0.006 + 0.008 * chance(seed + k, 4), z + Math.sin(a) * r];
  };
  const heart: V3 = [
    x + Math.cos(turn) * radius * 0.08,
    y + 0.004,
    z + Math.sin(turn) * radius * 0.08,
  ];
  // endWater: every other rib a little paler, so the leaf is ribbed from its heart.
  const rib = (k: number) => (FINE && k % 2 ? mixed(edge, middle, 0.55, 1.12) : edge);
  for (let k = 0; k < parts; k++)
    s.tri(heart, rim(k + 1), rim(k), middle, rib(k + 1), rib(k), [0, 1, 0]);
  return s.finish();
}

/** A water-lily flower: two rings of cupped petals round a yellow middle. */
export function lilyFlower(
  x: number,
  y: number,
  z: number,
  colour: string,
  seed: number
): THREE.BufferGeometry {
  const s = new Sprig();
  const outer = linear(colour);
  const inner = mixed(outer, [1, 0.98, 0.94], 0.55);
  for (const [ring, count, reach, rise, wide] of [
    [0, 8, 0.092, 0.036, 0.026],
    [1, 6, 0.06, 0.068, 0.022],
  ] as const)
    for (let k = 0; k < count; k++) {
      const a = seed + ((k + ring * 0.5) / count) * Math.PI * 2;
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      const [mx, mz, my] = [x + dx * reach * 0.55, z + dz * reach * 0.55, y + rise * 0.42];
      const n: V3 = [-dx * 0.3, 0.92, -dz * 0.3];
      const foot: V3 = [x, y, z];
      const tip: V3 = [x + dx * reach, y + rise, z + dz * reach];
      const l: V3 = [mx - dz * wide, my, mz + dx * wide];
      const r: V3 = [mx + dz * wide, my, mz - dx * wide];
      s.leaf(foot, l, r, inner, outer, outer, n);
      s.leaf(l, tip, r, outer, inner, outer, n);
    }
  tube(s, [x, y + 0.012, z], [x, y + 0.045, z], 0.02, 0, 5, YELLOW_DEEP, YELLOW);
  return s.finish();
}

/** A leaf on the water at `y`, with its flower if it has one. */
export function lily(
  x: number,
  y: number,
  z: number,
  radius: number,
  flower: string | null | undefined,
  seed: number
): THREE.BufferGeometry[] {
  // No two leaves of a raft are one size.
  const size = radius * (0.78 + 0.5 * chance(seed, 6));
  const leaf = lilyLeaf(x, y, z, size, seed);
  return flower ? [leaf, lilyFlower(x + size * 0.5, y, z + size * 0.3, flower, seed)] : [leaf];
}

/**
 * One clump of the lake's great reed beds (endWater), rooted at `at`: bulrush in its own long
 * leaves. `ripe` is the tallest of its bed, with a plump head that a dragonfly can stand on.
 */
export function reedBedClump(at: V3, seed: number, size: number, heads: number, ripe = 0) {
  const s = new Sprig();
  bulrushClump(s, at, seed, size, heads);
  bulrushClump(s, [at[0] + 0.14, at[1], at[2] - 0.12], seed + 4.3, size * 0.78, 0);
  if (seed % 3 < 1.5)
    bulrushClump(s, [at[0] - 0.16, at[1], at[2] + 0.09], seed + 8.1, size * 0.9, 0);
  if (ripe) {
    const lean = [0.03, -0.02] as const;
    const point = (h: number) => up(at, h, lean);
    tube(s, at, point(ripe - 0.17), 0.0095, 0.007, 4, RUSH.foot, STALK);
    const rings = [
      [0.17, 0.007],
      [0.158, 0.0185],
      [0.03, 0.0195],
      [0.008, 0.014],
      [0, 0],
    ] as const;
    for (let i = 0; i + 1 < rings.length; i++)
      tube(
        s,
        point(ripe - rings[i][0]),
        point(ripe - rings[i + 1][0]),
        rings[i][1],
        rings[i + 1][1],
        8,
        BROWN.foot,
        i > 1 ? SPENT : BROWN.tip
      );
  }
  return s.finish();
}
