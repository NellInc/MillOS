/**
 * THE FLOUR ON THE PACKING FLOOR, painted (B4).
 *
 * One sheet with three spills, one for each packer, and a strip of single marks.
 * Each spill is drawn in metres from above: x across the packer, z out from the
 * cabinet's face to the edge of the pad. What makes it flour and not a pale stain
 * is what has happened to it: it lies thickest where the sacks are filled, a sack
 * stands in it, boots have trodden it and carried it away, wheels have run
 * through it and a vacuum has taken broad clean strokes out of it.
 *
 * Plain numbers and arrays: no three, so it runs in the startup texture worker.
 */
export const SPILL = {
  /** Metres across and out from the cabinet, and pixels to the metre. */
  width: 3.5,
  depth: 3.3,
  scale: 148,
} as const;
/** The strip of single marks under the spills, metres deep. */
export const MARKS_DEPTH = 0.9;

const SPILLS = 3;
const px = (metres: number) => Math.round(metres * SPILL.scale);
export const FLOUR_SHEET = {
  width: px(SPILL.width) * SPILLS,
  height: px(SPILL.depth) + px(MARKS_DEPTH),
} as const;

export interface FlourPatch {
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
  readonly width: number;
  readonly depth: number;
}
const patch = (x: number, y: number, width: number, depth: number): FlourPatch => ({
  u0: x / FLOUR_SHEET.width,
  v0: y / FLOUR_SHEET.height,
  u1: (x + px(width)) / FLOUR_SHEET.width,
  v1: (y + px(depth)) / FLOUR_SHEET.height,
  width,
  depth,
});
export const spillPatch = (i: number): FlourPatch =>
  patch(i * px(SPILL.width), 0, SPILL.width, SPILL.depth);

const MARKS_Y = px(SPILL.depth);
/** The single marks: a left and a right sole, fresh and worn, and a drift along a wall's foot. */
export const FLOUR_MARKS = {
  sole: [0, 1, 2, 3].map((i) => patch(px(0.2) * i, MARKS_Y, 0.2, 0.4)),
  drift: patch(px(1), MARKS_Y, 3, 0.8),
  dusting: patch(px(4.2), MARKS_Y, 1.6, 0.8),
  /** The soft shade under something round that stands on the floor. */
  shade: patch(px(6), MARKS_Y, 0.9, 0.9),
} as const;

const clamp = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const chance = (n: number, salt: number) => {
  const s = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** One tile of smooth noise, read at any scale: cheap enough for two million pixels. */
const NOISE = 128;
function noiseTile(salt: number): Float32Array {
  const cells = 32;
  const lattice = new Float32Array(cells * cells);
  for (let i = 0; i < lattice.length; i++) lattice[i] = chance(i + 1, salt);
  const tile = new Float32Array(NOISE * NOISE);
  for (let y = 0; y < NOISE; y++)
    for (let x = 0; x < NOISE; x++) {
      const gx = (x / NOISE) * cells;
      const gy = (y / NOISE) * cells;
      const ix = Math.floor(gx);
      const iy = Math.floor(gy);
      const u = (gx - ix) ** 2 * (3 - 2 * (gx - ix));
      const v = (gy - iy) ** 2 * (3 - 2 * (gy - iy));
      const at = (a: number, b: number) => lattice[(b % cells) * cells + (a % cells)];
      tile[y * NOISE + x] =
        (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) +
        (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v;
    }
  return tile;
}
/** 0 to 1, about 0.5; a lump is `1 / f` metres. */
type Noise = (x: number, z: number, f: number) => number;
function noiseOf(tile: Float32Array): Noise {
  return (x, z, f) => {
    // Four tile pixels to a lump, read between them.
    const gx = (x * f + 40) * 4;
    const gz = (z * f + 40) * 4;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const u = gx - ix;
    const v = gz - iz;
    const a = (iz & 127) * NOISE;
    const b = ((iz + 1) & 127) * NOISE;
    const l = ix & 127;
    const r = (ix + 1) & 127;
    return (
      (tile[a + l] * (1 - u) + tile[a + r] * u) * (1 - v) +
      (tile[b + l] * (1 - u) + tile[b + r] * u) * v
    );
  };
}

/**
 * A work boot's sole about its own middle, toe towards +y, in metres: how deep in the
 * tread this point is (0 outside, up to 1 on a lug), and how near the outline.
 */
export function soleAt(x: number, y: number, right: boolean): { lug: number; rim: number } {
  const side = right ? x : -x;
  const length = 0.148;
  if (Math.abs(y) > length + 0.02 || Math.abs(x) > 0.08) return { lug: 0, rim: 0 };
  // Narrow waist, wide ball, and the inner edge straighter than the outer.
  const t = y / length;
  const half = 0.041 + 0.012 * smooth(-0.3, 0.4, t);
  const waist = 0.01 * Math.max(0, 1 - Math.abs(t + 0.2) / 0.28);
  const middle = side < 0 ? 0.002 : 0.004 + 0.004 * t;
  const w = half - (side < 0 ? waist : waist * 0.3) + middle;
  const roundEnd = Math.sqrt(Math.max(0, 1 - Math.max(0, (Math.abs(t) - 0.66) / 0.34) ** 2));
  const inside = w * roundEnd - Math.abs(side);
  const rim = 1 - clamp(Math.abs(inside) / 0.009);
  if (inside <= 0) return { lug: 0, rim: rim * 0.7 };
  // Heel block, a gap under the arch, and chevrons across the ball.
  const bars = Math.abs((((y + Math.abs(side) * 0.55 + 1) * 46) % 1) - 0.5) > 0.2 ? 1 : 0;
  const arch = t > -0.42 && t < -0.16 ? 0 : 1;
  const edge = inside < 0.008 ? 1 : 0;
  return { lug: Math.max(edge, bars * arch) * smooth(0, 0.004, inside), rim };
}

interface Print {
  readonly x: number;
  readonly z: number;
  /** Where the toe points, radians from +z. */
  readonly turn: number;
  readonly right: boolean;
  /** How much flour the boot was carrying: what it leaves on a clean floor. */
  readonly carried: number;
}
interface Stroke {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly bend: number;
  /** Half the nozzle's width. */
  readonly half: number;
}
interface Spill {
  readonly seed: number;
  /** Where the flour falls: middle, half-widths, how much. */
  readonly falls: readonly (readonly [number, number, number, number, number])[];
  readonly prints: readonly Print[];
  readonly strokes: readonly Stroke[];
  readonly wheels: readonly Stroke[];
  /** Whether a sack stands in it at the spout. */
  readonly stands: boolean;
  readonly amount: number;
}

/** A line of steps from one place to another, left and right, the flour wearing off the boots. */
function walk(
  from: readonly [number, number],
  to: readonly [number, number],
  carried: number,
  seed: number
): Print[] {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const length = Math.hypot(dx, dz);
  const turn = Math.atan2(dx, dz);
  const steps = Math.max(1, Math.round(length / 0.62));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const right = i % 2 === 0;
    const t = i / steps;
    const across = (right ? -0.1 : 0.1) + (chance(i + seed, 3) - 0.5) * 0.05;
    return {
      x: from[0] + dx * t + Math.cos(turn) * across,
      z: from[1] + dz * t - Math.sin(turn) * across,
      turn: turn + (right ? -0.13 : 0.13) + (chance(i + seed, 5) - 0.5) * 0.22,
      right,
      carried: carried * (1 - 0.72 * t),
    };
  });
}
/** Somebody standing at work: the same two boots put down again and again. */
const standing = (x: number, z: number, turn: number, seed: number): Print[] =>
  Array.from({ length: 6 }, (_, i) => ({
    x: x + (i % 2 ? 0.12 : -0.12) + (chance(i + seed, 1) - 0.5) * 0.24,
    z: z + (chance(i + seed, 2) - 0.5) * 0.3,
    turn: turn + (i % 2 ? -0.2 : 0.2) + (chance(i + seed, 4) - 0.5) * 0.5,
    right: i % 2 === 0,
    carried: 0.75,
  }));

/**
 * The sack at the spout, 0.54 by 0.26: its middle, out from the cabinet's face, and how
 * far the packer's stroke slides it. The flour lies most just in front of it.
 */
export const SACK_FOOT = { z: 0.622, slide: 0.24 } as const;
const FOOT_Z = 0.87;

/** Under a hand spout: the core where the sacks stand, and what has been knocked off sideways. */
const SPILL_PLANS: readonly Spill[] = [
  {
    seed: 11,
    amount: 1,
    falls: [
      [0.05, FOOT_Z + 0.05, 0.52, 0.36, 1.35],
      [-0.5, FOOT_Z + 0.42, 0.62, 0.4, 0.62],
      [0.62, FOOT_Z - 0.3, 0.46, 0.3, 0.5],
    ],
    prints: [
      ...standing(-0.62, FOOT_Z + 0.34, Math.PI - 0.5, 1),
      ...walk([-0.45, FOOT_Z + 0.6], [-1.1, 3.1], 0.9, 20),
      ...walk([0.9, 3.05], [0.42, FOOT_Z + 0.62], 0.45, 40),
    ],
    strokes: [],
    wheels: [{ from: [0.55, FOOT_Z + 0.2], to: [1.5, 3.2], bend: 0.3, half: 0.26 }],
    stands: true,
  },
  {
    seed: 47,
    amount: 0.95,
    falls: [
      [-0.04, FOOT_Z + 0.02, 0.5, 0.34, 1.3],
      [0.56, FOOT_Z + 0.3, 0.7, 0.44, 0.66],
      [-0.9, FOOT_Z + 0.1, 0.5, 0.36, 0.42],
    ],
    prints: [
      ...standing(0.66, FOOT_Z + 0.26, Math.PI + 0.6, 7),
      ...walk([0.4, FOOT_Z + 0.55], [0.75, 3.15], 0.95, 60),
    ],
    // Half done: four pulls of the nozzle, side by side.
    strokes: [
      { from: [-1.62, 1.12], to: [-0.36, 1.5], bend: 0.08, half: 0.16 },
      { from: [-1.6, 1.42], to: [-0.22, 1.83], bend: 0.1, half: 0.16 },
      { from: [-1.5, 1.74], to: [0.0, 2.14], bend: 0.06, half: 0.16 },
      { from: [-1.3, 2.08], to: [0.16, 2.44], bend: 0.09, half: 0.16 },
    ],
    wheels: [],
    stands: true,
  },
  {
    seed: 83,
    amount: 1.02,
    falls: [
      [0.02, FOOT_Z + 0.06, 0.56, 0.38, 1.35],
      [-0.7, FOOT_Z + 0.5, 0.56, 0.36, 0.6],
      [0.3, FOOT_Z + 0.75, 0.5, 0.4, 0.5],
    ],
    prints: [
      ...standing(-0.7, FOOT_Z + 0.2, Math.PI - 0.7, 13),
      ...walk([-0.7, FOOT_Z + 0.62], [-0.35, 3.15], 0.9, 80),
      ...walk([1.45, 2.5], [0.55, FOOT_Z + 0.35], 0.5, 95),
    ],
    strokes: [{ from: [1.6, 1.6], to: [0.5, 2.05], bend: -0.1, half: 0.16 }],
    wheels: [{ from: [-0.35, FOOT_Z + 0.3], to: [-1.55, 2.9], bend: -0.25, half: 0.26 }],
    stands: true,
  },
];

/** Under the turning packer (B1) flour lies along the whole front of its cabinet instead. */
const RING_SPILL: Spill = {
  ...SPILL_PLANS[0],
  falls: [
    [-0.45, 0.1, 0.75, 0.42, 1.2],
    [0.55, 0.12, 0.7, 0.36, 1.05],
    [-0.1, 0.62, 0.95, 0.4, 0.55],
  ],
  prints: [
    ...standing(-0.3, 0.72, Math.PI - 0.2, 1),
    ...walk([-0.35, 1.05], [-1.05, 3.1], 0.9, 20),
    ...walk([0.95, 3.05], [0.5, 0.75], 0.45, 40),
  ],
  wheels: [],
  stands: false,
};

/** With the sack up on a scale (`endHall`) no foot leaves its place clear, and flour falls nearer the machine. */
const under = (plan: Spill): Spill => ({
  ...plan,
  falls: plan.falls.map(([x, z, wide, deep, much]) => [x, z - 0.36, wide, deep, much] as const),
  stands: false,
});

/** How far along (0 to 1) and how far beside a bent stroke a point lies. */
function along(stroke: Stroke, x: number, z: number, out: { t: number; aside: number }) {
  const [ax, az] = stroke.from;
  const dx = stroke.to[0] - ax;
  const dz = stroke.to[1] - az;
  const length = Math.hypot(dx, dz);
  const t = ((x - ax) * dx + (z - az) * dz) / (length * length);
  const bow = stroke.bend * 4 * t * (1 - t);
  out.t = t;
  out.aside = ((x - ax) * dz - (z - az) * dx) / length - bow;
  return length;
}

/** The paint itself, sRGB: a warm white, a little greyer where it is thin or trodden. */
const FRESH = [233, 225, 206] as const;
const TRODDEN = [205, 197, 179] as const;

/**
 * Paints the whole sheet. `ring` gives the first packer the turning packer's spill; the
 * sacks at the other two then stand still (B1). `raised` has them on a scale.
 */
export function paintPackingFlour(ring = false, raised = false): Uint8Array<ArrayBuffer> {
  const { width, height } = FLOUR_SHEET;
  const data = new Uint8Array(width * height * 4);
  const noise = noiseOf(noiseTile(7));
  const other = noiseOf(noiseTile(29));
  const put = (at: number, cover: number, tread: number, light: number) => {
    for (let c = 0; c < 3; c++)
      data[at + c] = Math.round(Math.min(255, mix(FRESH[c], TRODDEN[c], tread) * light));
    data[at + 3] = Math.round(255 * clamp(cover));
  };
  const reach = { t: 0, aside: 0 };
  const slide = ring ? 0 : SACK_FOOT.slide;

  for (let s = 0; s < SPILLS; s++) {
    const plan = s === 0 && ring ? RING_SPILL : raised ? under(SPILL_PLANS[s]) : SPILL_PLANS[s];
    const left = s * px(SPILL.width);
    const columns = px(SPILL.width);
    const rows = px(SPILL.depth);
    // How thick the flour lies, 0 to about 1, then what has been done to it.
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const x = (column + 0.5) / SPILL.scale - SPILL.width / 2;
        const z = (row + 0.5) / SPILL.scale;
        const nx = x + plan.seed;
        const wx = x + 0.8 * (noise(nx, z, 1.5) - 0.5) + 0.22 * (other(nx, z, 5) - 0.5);
        const wz = z + 0.6 * (other(nx, z, 1.5) - 0.5) + 0.22 * (noise(nx, z, 5) - 0.5);
        let thick = 0;
        for (const [fx, fz, hx, hz, much] of plan.falls) {
          const d = ((wx - fx) / hx) ** 2 + ((wz - fz) / hz) ** 2;
          thick += much * Math.exp(-d * 1.1);
          // A thin skirt far beyond the heap.
          thick += much * 0.16 * Math.exp(-d * 0.2);
        }
        thick *= plan.amount;
        // Swept often and never quite: the bristles leave fine bent lines.
        const sweep = z + 0.22 * Math.sin(x * 1.3 + plan.seed) + 0.05 * x;
        const bristles = 0.6 * noise(nx * 0.35, sweep * 1.0, 26) + 0.4 * other(nx * 0.3, sweep, 58);
        // Turned off the lattice of the noise, or the grains would stand in rows.
        const gx = nx * 0.82 + z * 0.57;
        const gz = z * 0.82 - nx * 0.57;
        const grit = noise(gx, gz, 104);
        const lumps = 0.6 * other(nx, z, 9) + 0.4 * noise(nx, z, 22);
        // Settled flour breaks up at its edge; beyond it lie grains and a breath of dust.
        const worked =
          thick * (1 - 0.45 * smooth(0.35, 0.65, bristles) * smooth(1.25, 0.35, thick));
        const body = smooth(0.2, 0.52, worked + (lumps - 0.5) * 0.4 + (grit - 0.5) * 0.26);
        // Single grains: small, soft, thinning out with distance from the heap.
        const grain =
          grit * 0.5 +
          other(nx * 0.34 - z * 0.94, z * 0.34 + nx * 0.94, 118) * 0.5 +
          (raised ? Math.min(thick, 0.45) : thick) * 0.5;
        const specks = 0.62 * smooth(0.78, 0.92, grain);
        const film = 0.34 * smooth(0.03, 0.34, thick) * (0.4 + lumps * 0.5 + 0.6 * (1 - bristles));
        let cover = Math.max(
          // Swept up after every sack from the scale: a thin coat with the floor in it, no heap.
          body *
            (raised
              ? 0.24 + 0.2 * lumps
              : mix(0.45, 0.95, smooth(0.3, 1, worked + (lumps - 0.5) * 0.3))),
          specks * smooth(0.015, 0.07, thick),
          film
        );
        let tread = 1 - smooth(0.4, 1, thick);
        let light = 0.93 + 0.14 * lumps * body;

        // Round the foot of the sack: a clean gap as wide as its stroke, with a ridge pushed up.
        if (plan.stands) {
          const lx = Math.abs(x) - 0.215;
          const dz = z - SACK_FOOT.z;
          const lz = Math.abs(dz - Math.min(Math.max(dz, 0), slide)) - 0.075;
          // The rounded foot of a sack, not a box.
          const out =
            Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) +
            Math.min(Math.max(lx, lz), 0) -
            0.065 +
            0.03 * (lumps - 0.5);
          if (out < 0.05) {
            // Dark right under it, smeared where it only slides to.
            const smear = smooth(0.12, 0.17, dz) * (0.35 + 0.5 * noise(nx, z * 0.12, 24));
            cover *= mix(0.3 + smear, 1, smooth(-0.02, 0.008, out));
            const ridge = Math.max(0, 1 - Math.abs(out - 0.018) / 0.018) * smooth(0.25, 0.7, thick);
            cover = Math.max(cover, ridge);
            light += ridge * 0.05;
          }
        }
        for (const wheel of plan.wheels) {
          along(wheel, x, z, reach);
          if (reach.t < 0 || reach.t > 1) continue;
          const tyre = Math.abs(Math.abs(reach.aside) - wheel.half);
          if (tyre > 0.03) continue;
          const on = 1 - smooth(0.014, 0.02, tyre);
          const left2 = 0.42 * (1 - reach.t) ** 0.8 * (0.5 + lumps);
          cover = mix(cover, Math.min(cover * 0.3 + left2, 0.6), on);
          tread = mix(tread, 1, on);
        }
        for (const print of plan.prints) {
          const dx = x - print.x;
          const dz = z - print.z;
          if (dx * dx + dz * dz > 0.03) continue;
          const c = Math.cos(print.turn);
          const n = Math.sin(print.turn);
          const { lug, rim } = soleAt(dx * c - dz * n, dx * n + dz * c, print.right);
          if (lug === 0 && rim === 0) continue;
          const deep = smooth(0.18, 0.5, cover);
          // Trodden out of the flour where it lies, and printed in flour where it does not.
          const pressed = cover * (1 - 0.72 * lug) + rim * 0.12;
          const left3 = Math.max(
            cover,
            lug * print.carried * (0.35 + 0.5 * lumps) * smooth(0.2, 0.55, lumps + 0.18)
          );
          cover = mix(left3, pressed, deep);
          tread = Math.max(tread, lug * deep);
          light -= 0.05 * lug * deep;
        }
        for (const stroke of plan.strokes) {
          const length = along(stroke, x, z, reach);
          const end = Math.max(-reach.t * length, (reach.t - 1) * length);
          const side = Math.abs(reach.aside) - stroke.half + 0.07;
          const tail = end + 0.07;
          const beyond =
            Math.hypot(Math.max(side, 0), Math.max(tail, 0)) +
            Math.min(Math.max(side, tail), 0) -
            0.07 +
            0.03 * (lumps - 0.5);
          if (beyond > 0.03) continue;
          // It leaves a little behind, most where it lay thickest, and turns at the end.
          const missed = 0.1 + 0.22 * smooth(0.52, 0.75, bristles) * smooth(0.3, 0.9, thick);
          cover *= mix(missed, 1, smooth(-0.03, 0.012, beyond));
          // The nozzle leaves a fine line of flour at its edge.
          const line = Math.max(0, 1 - Math.abs(beyond - 0.006) / 0.008) * smooth(0.05, 0.4, thick);
          cover = Math.max(cover, line * 0.62 * smooth(0.36, 0.6, lumps));
        }
        // Whatever the paint does, the edge of the patch is never seen.
        const edge = Math.min(SPILL.width / 2 - Math.abs(x), SPILL.depth - z);
        cover *= smooth(0, 0.22, edge);
        put((row * width + left + column) * 4, cover, tread, light);
      }
  }

  // The strip of single marks.
  const mark = (at: FlourPatch, paint: (x: number, y: number) => readonly [number, number]) => {
    const x0 = Math.round(at.u0 * width);
    const y0 = Math.round(at.v0 * height);
    for (let row = 0; row < px(at.depth); row++)
      for (let column = 0; column < px(at.width); column++) {
        const x = (column + 0.5) / SPILL.scale;
        const y = (row + 0.5) / SPILL.scale;
        const [cover, tread] = paint(x, y);
        put(((y0 + row) * width + x0 + column) * 4, cover, tread, 0.98);
      }
  };
  FLOUR_MARKS.sole.forEach((at, i) =>
    mark(at, (x, y) => {
      const { lug } = soleAt(x - at.width / 2, y - at.depth / 2, i % 2 === 0);
      const worn = 0.6 * other(x + i, y, 16) + 0.4 * noise(x + i, y, 40);
      return [
        lug * (i < 2 ? 0.95 : 0.75) * smooth(i < 2 ? 0.22 : 0.4, i < 2 ? 0.5 : 0.62, worn),
        0.8,
      ];
    })
  );
  // Along the foot of a wall (y = 0): a thin line of it, with tongues reaching out.
  mark(FLOUR_MARKS.drift, (x, y) => {
    const { width: w, depth } = FLOUR_MARKS.drift;
    const reachOut = 0.07 + 0.3 * noise(x, 3, 2.4) ** 2 + 0.1 * other(x, 5, 9);
    const lumps = 0.6 * other(x, y, 10) + 0.4 * noise(x, y, 26);
    const thick = 1 - y / reachOut + (lumps - 0.5) * 0.9;
    const ends = smooth(0, 0.35, Math.min(x, w - x)) * smooth(0, 0.1, depth - y);
    const grains = noise(x, y, 70) > 0.8 - 0.1 * thick && y < reachOut * 2.2 ? 0.5 : 0;
    return [
      ends * Math.max(0.78 * smooth(0.12, 0.5, thick), grains * smooth(-1.2, 0, thick)),
      0.45,
    ];
  });
  // A little spilt and left: a few grains round a thin heart.
  mark(FLOUR_MARKS.dusting, (x, y) => {
    const { width: w, depth } = FLOUR_MARKS.dusting;
    const lumps = 0.6 * other(x + 9, y, 8) + 0.4 * noise(x + 9, y, 24);
    // Pulled out of round, and thrown one way: it fell off something that was moving.
    const wx = x - 0.62 + 0.5 * (noise(x + 9, y, 2.2) - 0.5);
    const wy = y - depth / 2 + 0.34 * (other(x + 9, y, 2.2) - 0.5);
    const heart = Math.exp(-((wx / (wx < 0 ? 0.26 : 0.55)) ** 2) - (wy / 0.17) ** 2);
    const thick = heart + (lumps - 0.5) * 0.9;
    const grains = noise(x + 9, y, 66) > 0.9 - 0.3 * heart ? 0.55 : 0;
    const d = Math.hypot((x - w / 2) / (w / 2), (y - depth / 2) / (depth / 2));
    const worn = 0.3 + 0.55 * smooth(0.5, 1.1, thick);
    const ends = smooth(1, 0.75, d);
    return [
      ends * Math.max(worn * smooth(0.36, 0.62, thick), grains * smooth(0.03, 0.2, heart)),
      0.55,
    ];
  });
  {
    const at = FLOUR_MARKS.shade;
    mark(at, (x, y) => [0.8 * (1 - smooth(0.16, 0.445, Math.hypot(x - 0.45, y - 0.45))) ** 1.3, 0]);
    const x0 = Math.round(at.u0 * width);
    const y0 = Math.round(at.v0 * height);
    for (let row = 0; row < px(at.depth); row++)
      for (let column = 0; column < px(at.width); column++)
        data.fill(
          12,
          ((y0 + row) * width + x0 + column) * 4,
          ((y0 + row) * width + x0 + column) * 4 + 3
        );
  }
  return data;
}
