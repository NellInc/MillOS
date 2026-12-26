/**
 * The valley trees' one picture: eight cells of 256, drawn in code.
 *
 * Seven cells hold a SPRAY, a twig with its leaves on it, and the last holds
 * bark. A single leaf blown up to fill a card reads as a cabbage; a spray holds
 * its scale from fifteen metres to the skyline, so the near, middle and far
 * crowns all draw from this one sheet. Tones sit about `SPRAY_TONE` in linear
 * light with no hue of their own: a tree's green rides its vertex colours, and
 * the season's rides on top (`leafSeason.ts`).
 */

import { artOn } from '../../../runtime/artSwitches';

export const SPRAY_CELL = 256;
export const SPRAY_COLUMNS = 4;
export const SPRAY_ROWS = 2;
/** Mean linear reflectance of a leaf or of bark in the sheet. */
export const SPRAY_TONE = 0.4;

export const SPRAY_CELLS = {
  broad: 0,
  broadLoose: 1,
  heart: 2,
  birch: 3,
  rowan: 4,
  willow: 5,
  whip: 6,
  bark: 7,
} as const;
export type SprayCell = keyof typeof SPRAY_CELLS;

/**
 * endFarm: boughs of many small leaves, each with its own shade under it. The old fans' leaves
 * were as long as a hand on a big tree and ran together into one flat green.
 */
export const SMALL_LEAVES = artOn('endFarm');

/** Small deterministic stream (mulberry32): the sheet is identical every load. */
export function stream(seed: number) {
  let a = Math.floor(seed * 1e6) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Half width of a leaf at `t` along it, as a share of its greatest half width. */
const OUTLINES = {
  // Lobed oak: four waves down each side.
  oak: (t: number) =>
    Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.85)))) *
    (0.8 + 0.2 * Math.cos(t * 25 + 0.6)),
  // Heart: broad shoulders at the stalk and a drawn-out tip.
  heart: (t: number) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.55))), 0.75),
  // Birch: a small rounded triangle.
  birch: (t: number) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.62))), 0.9),
  // Willow and rowan leaflets: a plain blade.
  blade: (t: number) => Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.8),
} as const;
type Outline = keyof typeof OUTLINES;

/** One 256 x 256 cell of straight-alpha linear tones, 0 to 1. */
class Cell {
  readonly tone = new Float32Array(SPRAY_CELL * SPRAY_CELL);
  readonly alpha = new Float32Array(SPRAY_CELL * SPRAY_CELL);

  /** `bare` draws the same twigs and none of the leaves (E17). */
  constructor(private readonly bare = false) {}

  /** A leaf from (x, y) along `angle`, in cell units (0 to 1, y up). */
  leaf(
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    tone: number,
    outline: Outline
  ) {
    if (this.bare) return;
    const N = SPRAY_CELL;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    const cx = x + (cos * length) / 2,
      cy = y + (sin * length) / 2;
    const reach = length / 2 + width;
    const shape = OUTLINES[outline];
    const i0 = Math.max(2, Math.floor((cx - reach) * N)),
      i1 = Math.min(N - 3, Math.ceil((cx + reach) * N));
    const j0 = Math.max(2, Math.floor((cy - reach) * N)),
      j1 = Math.min(N - 3, Math.ceil((cy + reach) * N));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) / N - x,
          dy = (j + 0.5) / N - y;
        const t = (dx * cos + dy * sin) / length;
        if (t <= 0 || t >= 1) continue;
        const s = (-dx * sin + dy * cos) / (width / 2);
        const half = shape(t);
        // Edge softened over about a pixel, so the cut has a slope to test.
        const cover = Math.min(1, Math.max(0, ((half - Math.abs(s)) * width * N) / 2 + 0.5));
        if (cover <= 0) continue;
        // One half of a leaf turns from the light, the midrib shows pale, and
        // the rib side veins ride across it.
        const vein = Math.abs(s) < 0.09 ? 0.16 : 0.035 * Math.cos((t * 6 - Math.abs(s) * 1.6) * 7);
        const value = tone * (1 + (s > 0 ? 0.08 : -0.1) + vein - 0.14 * (1 - t));
        const k = j * N + i;
        this.tone[k] += (value - this.tone[k]) * cover;
        this.alpha[k] = Math.max(this.alpha[k], cover);
      }
  }

  /** The shade a leaf throws on the leaves behind it, a little below and beside itself. */
  shade(x: number, y: number, angle: number, length: number, width: number, keep: number) {
    const N = SPRAY_CELL;
    const cx = x + (Math.cos(angle) * length) / 2 + 0.007,
      cy = y + (Math.sin(angle) * length) / 2 - 0.011;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    const reach = length * 0.62;
    for (let j = Math.max(2, Math.floor((cy - reach) * N)); j <= (cy + reach) * N && j < N - 2; j++)
      for (let i = Math.max(2, Math.floor((cx - reach) * N)); i <= (cx + reach) * N; i++) {
        if (i > N - 3) break;
        const dx = (i + 0.5) / N - cx,
          dy = (j + 0.5) / N - cy;
        const d = Math.hypot(
          (dx * cos + dy * sin) / (length * 0.58),
          (-dx * sin + dy * cos) / (width * 0.74)
        );
        if (d < 1) this.tone[j * N + i] *= 1 - (1 - keep) * Math.min(1, (1 - d) * 2.2);
      }
  }

  /** A tapering twig between two points, in cell units. */
  twig(x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, tone: number) {
    const N = SPRAY_CELL;
    if (this.bare) {
      w0 *= 1.4;
      w1 *= 1.4;
    }
    const length = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.ceil(length * N * 1.5);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const x = x0 + (x1 - x0) * t,
        y = y0 + (y1 - y0) * t;
      const r = (w0 + (w1 - w0) * t) / 2;
      const px = Math.max(1, Math.ceil(r * N));
      const ci = Math.floor(x * N),
        cj = Math.floor(y * N);
      for (let j = cj - px; j <= cj + px; j++)
        for (let i = ci - px; i <= ci + px; i++) {
          if (i < 2 || j < 2 || i > N - 3 || j > N - 3) continue;
          const d = Math.hypot((i + 0.5) / N - x, (j + 0.5) / N - y);
          const cover = Math.min(1, Math.max(0, (r - d) * N + 0.5));
          if (cover <= 0) continue;
          const index = j * N + i;
          this.tone[index] += (tone - this.tone[index]) * cover;
          this.alpha[index] = Math.max(this.alpha[index], cover);
        }
    }
  }
}

/** A flat, layered bough end: forking twigs with leaves held out on both sides. */
function fan(
  cell: Cell,
  seed: number,
  spec: {
    twigs: number;
    spread: number;
    /** Leaves along one twig, and how far each is held out from it, radians. */
    leaves: number;
    splay: number;
    length: number;
    width: number;
    outline: Outline;
  }
) {
  const rand = stream(seed);
  const T = SPRAY_TONE;
  const twigs: { x: number; y: number; angle: number; reach: number; from: number }[] = [];
  for (let i = 0; i < spec.twigs; i++) {
    const share = i / (spec.twigs - 1);
    const angle = Math.PI / 2 + (share - 0.5) * spec.spread + (rand() - 0.5) * 0.2;
    const reach = (0.74 + rand() * 0.14) * (1 - 0.24 * Math.abs(share - 0.5));
    twigs.push({ x: 0.5, y: 0.03, angle, reach, from: 0.12 });
    // Two side shoots each, one to a side.
    for (const side of [-1, 1]) {
      const at = 0.34 + rand() * 0.3;
      twigs.push({
        x: 0.5 + Math.cos(angle) * reach * at,
        y: 0.03 + Math.sin(angle) * reach * at,
        angle: angle + side * (0.55 + rand() * 0.3),
        reach: reach * (0.36 + rand() * 0.14),
        from: 0.1,
      });
    }
  }
  for (const { x, y, angle, reach } of twigs)
    cell.twig(
      x,
      y,
      x + Math.cos(angle) * reach,
      y + Math.sin(angle) * reach,
      0.011 * Math.sqrt(reach),
      0.004,
      T * 0.55
    );
  const leaves = twigs.flatMap((twig) => {
    const count = Math.max(4, Math.round(spec.leaves * (0.3 + 0.7 * twig.reach)));
    return Array.from({ length: count }, (_, n) => ({ twig, t: n / (count - 1), n, key: rand() }));
  });
  // Darker leaves first, so the ones on top of the spray are the bright ones.
  leaves.sort((a, b) => a.key - b.key);
  leaves.forEach(({ twig, t, n }, order) => {
    const along = twig.reach * (twig.from + (1 - twig.from) * t);
    const side = n % 2 === 0 ? 1 : -1;
    const turn = twig.angle + side * spec.splay * (0.75 + rand() * 0.5) * (1 - 0.8 * t * t);
    const size = 0.78 + rand() * 0.4;
    const tone = T * (0.66 + 0.42 * (order / leaves.length) + rand() * 0.2);
    const x = twig.x + Math.cos(twig.angle) * along + Math.cos(turn) * 0.012,
      y = twig.y + Math.sin(twig.angle) * along + Math.sin(turn) * 0.012;
    // A leaf that would reach over the cell's edge would be cut off straight.
    const tipX = x + Math.cos(turn) * spec.length * size,
      tipY = y + Math.sin(turn) * spec.length * size;
    if (Math.min(tipX, tipY) < 0.02 || Math.max(tipX, tipY) > 0.98) return;
    cell.leaf(x, y, turn, spec.length * size, spec.width * size, tone, spec.outline);
  });
}

/**
 * endFarm: the end of a bough in leaf. One bent stem bears side shoots to its left and right,
 * the longer of them fork again, and small leaves stand along them all with sky between.
 */
function leafyBough(
  cell: Cell,
  seed: number,
  spec: {
    shoots: number;
    reach: number;
    gap: number;
    length: number;
    width: number;
    outline: Outline;
    /** Each leaf is a stalk with this many pairs of leaflets, and `width` is a leaflet's. */
    pairs?: number;
  }
) {
  const rand = stream(seed);
  const T = SPRAY_TONE;
  interface Shoot {
    x: number;
    y: number;
    angle: number;
    reach: number;
    bend: number;
    /** Leaves start here, a share of its length. */
    from: number;
  }
  const at = (s: Shoot, t: number) => {
    const mid = s.angle + s.bend * t * 0.5;
    return {
      x: s.x + Math.cos(mid) * s.reach * t,
      y: s.y + Math.sin(mid) * s.reach * t,
      angle: s.angle + s.bend * t,
    };
  };
  const stem: Shoot = {
    x: 0.5,
    y: 0.02,
    angle: Math.PI / 2 + (rand() - 0.5) * 0.24,
    reach: 0.86,
    bend: (rand() - 0.5) * 0.5,
    from: 0.42,
  };
  const shoots = [stem];
  for (let i = 0; i < spec.shoots; i++) {
    const t = 0.1 + (0.8 * (i + rand() * 0.7)) / spec.shoots;
    const side = i % 2 === 0 ? 1 : -1;
    const from = at(stem, t);
    const shoot: Shoot = {
      x: from.x,
      y: from.y,
      angle: from.angle + side * (1.12 - 0.5 * t + (rand() - 0.5) * 0.4),
      reach: spec.reach * (1.08 - 0.6 * t) * (0.78 + rand() * 0.4),
      bend: -side * (0.15 + rand() * 0.45),
      from: 0.16,
    };
    shoots.push(shoot);
    for (const fork of [1, -1]) {
      if (shoot.reach < 0.24 || rand() < 0.2) continue;
      const base = at(shoot, 0.28 + rand() * 0.34);
      shoots.push({
        x: base.x,
        y: base.y,
        angle: base.angle + fork * (0.6 + rand() * 0.4),
        reach: shoot.reach * (0.36 + rand() * 0.2),
        bend: (rand() - 0.5) * 0.5,
        from: 0.2,
      });
    }
  }
  for (const s of shoots)
    for (let k = 0; k < 4; k++) {
      const a = at(s, k / 4),
        b = at(s, (k + 1) / 4);
      const wide = 0.013 * Math.sqrt(s.reach);
      cell.twig(a.x, a.y, b.x, b.y, wide * (1 - k * 0.19), wide * (0.81 - k * 0.19), T * 0.5);
    }
  const leaves = shoots.flatMap((s) => {
    const count = Math.max(3, Math.round((s.reach * (1 - s.from)) / spec.gap));
    return Array.from({ length: count }, (_, n) => ({
      s,
      t: s.from + ((1 - s.from) * (n + 0.5 + (rand() - 0.5) * 0.5)) / count,
      side: n % 2 === 0 ? 1 : -1,
      key: rand(),
    }));
  });
  leaves.sort((a, b) => a.key - b.key);
  leaves.forEach(({ s, t, side }, order) => {
    const stand = at(s, t);
    const turn = stand.angle + side * (1.15 - 0.95 * t * t) * (0.7 + rand() * 0.6);
    const size = 0.72 + rand() * 0.5;
    const length = spec.length * size,
      // Some are seen from the side.
      width = spec.width * size * (rand() < 0.3 ? 0.5 : 0.85 + rand() * 0.25);
    const x = stand.x + Math.cos(turn) * 0.008,
      y = stand.y + Math.sin(turn) * 0.008;
    const tipX = x + Math.cos(turn) * length,
      tipY = y + Math.sin(turn) * length;
    if (Math.min(tipX, tipY) < 0.02 || Math.max(tipX, tipY) > 0.98) return;
    // The young leaves at a shoot's end are the lightest, those by the stem stand in shade.
    const tone = T * (0.5 + 0.34 * (order / leaves.length) + 0.26 * t + rand() ** 2 * 0.42);
    if (!spec.pairs) {
      cell.shade(x, y, turn, length, width, 0.62);
      cell.leaf(x, y, turn, length, width, tone, spec.outline);
      return;
    }
    cell.twig(x, y, tipX, tipY, 0.005, 0.004, T * 0.55);
    for (let p = 0; p <= spec.pairs; p++)
      for (const wing of p === spec.pairs ? [0] : [-1, 1]) {
        const along = 0.18 + (0.72 * p) / spec.pairs;
        const px = x + (tipX - x) * along,
          py = y + (tipY - y) * along;
        const leaflet = length * 0.36 * (1 - 0.35 * Math.abs(along - 0.5));
        const out = turn + wing * 1.05;
        cell.shade(px, py, out, leaflet, spec.width, 0.7);
        cell.leaf(px, py, out, leaflet, spec.width, tone * (0.9 + rand() * 0.2), spec.outline);
      }
  });
}

/** endFarm: thin withies of many lengths, their blades close along them. */
function fineWillow(cell: Cell, seed: number) {
  const rand = stream(seed);
  const T = SPRAY_TONE;
  for (let k = 0; k < 14; k++) {
    const x0 = 0.07 + (((k * 5) % 14) / 13) * 0.86 + (rand() - 0.5) * 0.05;
    const drop = 0.55 + rand() * 0.42;
    const sway = (rand() - 0.5) * 0.13;
    const tone = T * (0.6 + 0.036 * k + rand() * 0.2);
    let x = x0,
      y = 0.985;
    const steps = Math.round(drop * 30);
    for (let i = 0; i < steps; i++) {
      const t = (i + 1) / steps;
      const nx = Math.min(0.96, Math.max(0.04, x0 + sway * Math.sin(t * 2.4))),
        ny = 0.985 - t * drop;
      cell.twig(x, y, nx, ny, 0.006, 0.004, T * 0.6);
      const side = i % 2 === 0 ? 1 : -1;
      const length = (0.07 + rand() * 0.028) * (1.1 - 0.4 * t);
      if (ny > length + 0.02)
        cell.leaf(
          nx,
          ny,
          -Math.PI / 2 + side * (0.3 + rand() * 0.42),
          length,
          0.022,
          tone * (0.78 + rand() * 0.5),
          'blade'
        );
      x = nx;
      y = ny;
    }
  }
}

/**
 * The winter end of a bough (E17): one stem that forks and forks again into long
 * fine twigs, each a little bent, the way an etching has it. Short dashes in every
 * direction read as dead leaves.
 */
function winterBough(
  cell: Cell,
  seed: number,
  {
    limbs,
    spread,
    forks,
    open,
    droop,
  }: Record<'limbs' | 'spread' | 'forks' | 'open' | 'droop', number>
) {
  const rand = stream(seed);
  const grow = (x: number, y: number, angle: number, reach: number, wide: number, deep: number) => {
    const STEPS = 7;
    const bend = (rand() - 0.5) * 0.5;
    const from = angle;
    for (let i = 0; i < STEPS; i++) {
      const t = (i + 1) / STEPS;
      angle = from + bend * t * t + (rand() - 0.5) * 0.1;
      // Fine wood hangs a little at its end, or reaches up, by its kind.
      if (deep < 2) angle += (Math.cos(angle) > 0 ? -1 : 1) * droop * t;
      const nx = x + (Math.cos(angle) * reach) / STEPS,
        ny = y + (Math.sin(angle) * reach) / STEPS;
      if (nx < 0.03 || nx > 0.97 || ny < 0.02 || ny > 0.97) return;
      const at = (n: number) => Math.max(0.0046, wide * (1 - 0.72 * n));
      cell.twig(x, y, nx, ny, at(i / STEPS), at(t), SPRAY_TONE * (0.62 + 0.1 * (2 - deep)));
      x = nx;
      y = ny;
      if (deep > 0 && i >= (deep === 2 ? 1 : 0) && i < STEPS - 1 && rand() < forks) {
        const side = (i + deep) % 2 === 0 ? 1 : -1;
        const child = reach * (0.62 - 0.36 * t) * (0.8 + rand() * 0.45);
        grow(x, y, angle + side * open * (0.75 + rand() * 0.5), child, wide * 0.58, deep - 1);
      }
    }
  };
  for (let i = 0; i < limbs; i++) {
    const side = limbs > 1 ? i / (limbs - 1) - 0.5 : 0;
    const reach = (0.88 + rand() * 0.08) * (1 - 0.3 * Math.abs(side));
    grow(0.5, 0.02, Math.PI / 2 + side * spread + (rand() - 0.5) * 0.15, reach, 0.0125, 2);
  }
}

function rowan(cell: Cell, seed: number) {
  const rand = stream(seed);
  const T = SPRAY_TONE;
  // Seven feathered leaves, each a stalk with six pairs of leaflets.
  for (let k = 0; k < 9; k++) {
    const angle = Math.PI / 2 + ((k * 0.62) % 1.9) - 0.95 + (rand() - 0.5) * 0.2;
    const x0 = 0.5 + (rand() - 0.5) * 0.12,
      y0 = 0.05 + rand() * 0.3;
    const reach = 0.46 + rand() * 0.14;
    const bend = (rand() - 0.5) * 0.5;
    let x = x0,
      y = y0,
      a = angle;
    const tone = T * (0.72 + 0.06 * k + rand() * 0.12);
    cell.twig(0.5, 0.04, x0, y0, 0.012, 0.008, T * 0.5);
    for (let i = 0; i < 7; i++) {
      const nx = x + (Math.cos(a) * reach) / 7,
        ny = y + (Math.sin(a) * reach) / 7;
      cell.twig(x, y, nx, ny, 0.006, 0.005, T * 0.6);
      const leaflet = 0.115 * (1 - 0.045 * Math.abs(i - 2.5));
      if (i < 6)
        for (const side of [-1, 1])
          cell.leaf(nx, ny, a + side * 1.05, leaflet, 0.042, tone * (0.92 + rand() * 0.2), 'blade');
      else cell.leaf(nx, ny, a, leaflet, 0.042, tone * 1.05, 'blade');
      x = nx;
      y = ny;
      a += bend / 7;
    }
  }
}

/** Six withies hanging from the top edge, their blades trailing down them. */
function willow(cell: Cell, seed: number) {
  const rand = stream(seed);
  const T = SPRAY_TONE;
  for (let k = 0; k < 8; k++) {
    const x0 = 0.1 + (k / 7) * 0.8 + (rand() - 0.5) * 0.05;
    const drop = 0.72 + rand() * 0.24;
    const sway = (rand() - 0.5) * 0.1;
    const tone = T * (0.74 + rand() * 0.36);
    let x = x0,
      y = 0.985;
    const steps = 17;
    for (let i = 0; i < steps; i++) {
      const nx = x0 + sway * Math.sin((i / steps) * 2.6),
        ny = 0.985 - ((i + 1) / steps) * drop;
      cell.twig(x, y, nx, ny, 0.007, 0.004, T * 0.62);
      for (const side of [-1, 1])
        if (rand() > 0.08)
          cell.leaf(
            nx,
            ny,
            -Math.PI / 2 + side * (0.34 + rand() * 0.3),
            0.1 + rand() * 0.035,
            0.021,
            tone * (0.86 + rand() * 0.3),
            'blade'
          );
      x = nx;
      y = ny;
    }
  }
}

/**
 * E17: a weeping willow's withies without their leaves. They run from edge to edge and stand at the same
 * places at both, whichever way round the card is laid: the next length of the strand goes on where
 * this one ends (`treeLevels.ts`).
 */
function bareWithies(cell: Cell, seed: number) {
  const rand = stream(seed);
  const T = SPRAY_TONE;
  // Five tresses, the same from either side: far off, where no withy can be told, they are the streaks.
  const half = [0.045, 0.215, 0.39].flatMap((x, n) =>
    Array.from({ length: n < 2 ? 5 : 1 }, (_, k) => x + k * 0.024 + (rand() - 0.5) * 0.009)
  );
  for (const at of [...half, 0.47, 0.5, ...[...half, 0.47].map((x) => 1 - x)]) {
    const [one, two] = [(rand() - 0.5) * 0.05, (rand() - 0.5) * 0.03];
    const tone = T * (0.56 + rand() * 0.42);
    let x = at;
    for (let i = 1; i <= 20; i++) {
      const t = i / 20;
      const to = at + one * Math.sin(t * Math.PI) + two * Math.sin(t * Math.PI * 2);
      cell.twig(x, 1 - t + 0.05, to, 1 - t, 0.0098, 0.0098, tone);
      x = to;
    }
  }
}

/** Straight young poles off a pollard's head, leafed all the way up. */
function whip(cell: Cell, seed: number) {
  const rand = stream(seed);
  const T = SPRAY_TONE;
  for (let k = 0; k < 6; k++) {
    const x0 = 0.24 + (k / 5) * 0.52;
    const lean = (x0 - 0.5) * 0.75 + (rand() - 0.5) * 0.08;
    const rise = 0.82 + rand() * 0.14;
    const tone = T * (0.76 + rand() * 0.32);
    // Each pole comes into leaf at its own height, or a crown shows its cards' straight feet.
    const from = 0.04 + rand() * 0.34;
    cell.twig(
      x0 + lean * 0.5 * from,
      0.02 + (rise - 0.02) * from,
      x0 + lean * 0.5,
      rise,
      0.012,
      0.004,
      T * 0.6
    );
    for (let i = 0; i < 17; i++) {
      const t = from + (i / 17) * (1 - from);
      const x = x0 + lean * 0.5 * t,
        y = 0.02 + (rise - 0.02) * t;
      for (const side of [-1, 1])
        cell.leaf(
          x,
          y,
          Math.PI / 2 + side * (0.5 + rand() * 0.45),
          0.1 + rand() * 0.04,
          0.024,
          tone * (0.84 + rand() * 0.34),
          'blade'
        );
    }
  }
}

/**
 * A birch's marks are dashes a finger to a hand long, at every height and never level with
 * one another, and a few black chevrons where a branch was. `quarter` texels go once round
 * the bole, so a bar may take a fifth of it and no more.
 */
export const SHORT_BARS = artOn('finWater');
function birchBars(cell: Cell, rand: () => number, left: number, quarter: number) {
  const N = SPRAY_CELL;
  const mod = (n: number, m: number) => ((n % m) + m) % m;
  const dab = (x: number, y: number, depth: number) => {
    const k = mod(y, N) * N + left + mod(x, quarter);
    cell.tone[k] = Math.max(cell.tone[k] * (1 - depth), SPRAY_TONE * 0.1);
  };
  for (let n = 0; n < 96; n++) {
    const y = rand() * N,
      x = rand() * quarter;
    const large = rand() ** 3;
    const w = 1.2 + large * 5.4,
      h = 0.35 + large * 1.1;
    const depth = 0.3 + rand() * 0.34 + large * 0.2;
    // Each lies a little off the level, and curls up at one end.
    const tilt = (rand() - 0.5) * 0.24;
    for (let i = Math.floor(x - w); i <= x + w; i++) {
      const across = (i - x) / w;
      const middle = y + (i - x) * tilt;
      for (let j = Math.floor(middle - h - 1); j <= middle + h + 1; j++) {
        const cover = Math.min(
          1,
          h * Math.sqrt(Math.max(0, 1 - across ** 2)) + 0.6 - Math.abs(j - middle)
        );
        if (cover > 0) dab(i, j, depth * cover);
      }
    }
  }
  for (let n = 0; n < 7; n++) {
    const x = rand() * quarter,
      y = ((n + rand() * 0.8) / 7) * N;
    const w = 3 + rand() * 3.5;
    // A scar under a brow: the brow comes down on either side of it.
    for (let i = Math.floor(-w * 2); i <= w * 2; i++)
      for (let j = -9; j <= 5; j++) {
        const brow = 2.5 - Math.abs(i) * 0.5;
        const on = Math.abs(i) <= w * 2 && Math.abs(j - brow) < 1.1 - Math.abs(i) / (w * 2.2);
        const scar = Math.abs(i) / w + Math.abs(j + 1) / (w * 0.7) < 1;
        if (on || scar) dab(Math.round(x + i), Math.round(y + j), scar ? 0.82 : 0.6);
      }
  }
}

/** Left half: furrowed bark. Third quarter: birch, pale with dark bars. Last: a beech's smooth skin. */
function bark(cell: Cell, seed: number) {
  const rand = stream(seed);
  const N = SPRAY_CELL;
  const T = SPRAY_TONE;
  const phase = Array.from({ length: 12 }, () => rand() * Math.PI * 2);
  const half = N / 2,
    quarter = N / 4;
  const RIBS = 17,
    PLATES = 5;
  const mod = (n: number, m: number) => ((n % m) + m) % m;
  const plates = Array.from({ length: RIBS * PLATES }, () => ({
    x: 0.14 + rand() * 0.72,
    y: 0.08 + rand() * 0.84,
    tone: rand(),
  }));
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const u = ((i % half) / half) * Math.PI * 2,
        v = (j / N) * Math.PI * 2;
      if (i < half) {
        // Upright plates with dark cracks between them, their edges a little ragged.
        const x =
          (i / half) * RIBS + 0.22 * Math.sin(v * 3 + phase[0]) + 0.1 * Math.sin(v * 11 + u);
        const y = (j / N) * PLATES + 0.1 * Math.sin(u * 9 + phase[1]);
        let near = 9,
          next = 9,
          own = 0;
        for (let q = -1; q <= 1; q++)
          for (let p = -1; p <= 1; p++) {
            const column = Math.floor(x) + p,
              row = Math.floor(y) + q;
            const plate = plates[mod(row, PLATES) * RIBS + mod(column, RIBS)];
            // Plates are long: height counts for less than breadth.
            const d = Math.hypot(column + plate.x - x, (row + plate.y - y) * 0.8);
            if (d < near) {
              next = near;
              near = d;
              own = plate.tone;
            } else if (d < next) next = d;
          }
        const crack = Math.min(1, (next - near) / 0.34);
        // Each plate is fissured down its length and crossed by the odd hairline.
        const grain =
          0.5 +
          0.3 * Math.sin(u * 27 + own * 40 + v * 2) +
          0.2 * Math.sin(u * 13 - v * 31 + own * 9);
        cell.tone[k] =
          T * (0.56 + 0.38 * crack * crack * (3 - 2 * crack) * (0.72 + 0.5 * own) + 0.18 * grain);
      } else if (i < half * 1.5) {
        cell.tone[k] = T * (1.06 + 0.05 * Math.sin(u * 2 + v * 3 + phase[4]));
      } else {
        // Soft folds and a faint weather stain.
        const fold = Math.sin(v * 4 + 0.8 * Math.sin(u * 2 + phase[6]) + phase[7]);
        const stain = Math.sin(u * 4 + 1.4 * Math.sin(v * 2 + phase[8]) + phase[9]);
        cell.tone[k] = T * (0.94 + 0.05 * fold + 0.09 * stain - (fold > 0.97 ? 0.12 : 0));
      }
      cell.alpha[k] = 1;
    }
  // Birch bars and the odd dark diamond where a branch was.
  // ART finWater: the long bars, which met round the bole as hoops, go when finWater is on for good.
  if (SHORT_BARS) return birchBars(cell, rand, half, quarter);
  for (let n = 0; n < 34; n++) {
    const y = rand() * N,
      x = half + (rand() * half) / 2;
    const w = 4 + rand() * 18,
      h = 0.7 + rand() * 1.8;
    const depth = 0.35 + rand() * 0.45;
    for (let j = Math.floor(y - h - 1); j <= y + h + 1; j++)
      for (let i = Math.floor(x - w); i <= x + w; i++) {
        const jj = ((j % N) + N) % N,
          ii = half + ((((i - half) % quarter) + quarter) % quarter);
        const e = 1 - Math.max(Math.abs(i - x) / w, Math.abs(j - y) / (h + 0.5));
        if (e <= 0) continue;
        const k = jj * N + ii;
        cell.tone[k] *= 1 - depth * Math.min(1, e * 2.5);
      }
  }
}

/** Blossom out before the leaf: the same forking twig, set along its length with flowers. */
function blossom(cell: Cell, seed: number) {
  const rand = stream(seed);
  const T = SPRAY_TONE;
  const flower = (x: number, y: number, size: number, tone: number) => {
    const turn = rand() * 6.283;
    for (let k = 0; k < 5; k++)
      cell.leaf(x, y, turn + k * 1.2566, size, size * 0.86, tone * (0.9 + rand() * 0.2), 'heart');
    cell.twig(x, y, x + 0.004, y, 0.012, 0.01, T * 0.62);
  };
  for (let i = 0; i < 7; i++) {
    const angle = Math.PI / 2 + (i / 6 - 0.5) * 1.7 + (rand() - 0.5) * 0.16;
    const reach = 0.62 + rand() * 0.26;
    const x1 = 0.5 + Math.cos(angle) * reach,
      y1 = 0.03 + Math.sin(angle) * reach;
    cell.twig(0.5, 0.03, x1, y1, 0.013, 0.005, T * 0.36);
    // Small clusters with air and young leaf between them: petals edge to edge are paper.
    for (let n = 0; n < 9; n++) {
      const t = 0.2 + ((n + rand() * 0.6) / 9) * 0.8;
      const x = 0.5 + (x1 - 0.5) * t,
        y = 0.03 + (y1 - 0.03) * t;
      const leafy = rand() < 0.4;
      for (let k = leafy ? 3 : 2 + Math.floor(rand() * 4); k > 0; k--) {
        const px = x + (rand() - 0.5) * 0.085,
          py = y + (rand() - 0.5) * 0.085;
        if (px < 0.06 || px > 0.94 || py < 0.06 || py > 0.94) continue;
        if (leafy) cell.leaf(px, py, angle + (rand() - 0.5) * 2.2, 0.07, 0.04, T * 0.34, 'birch');
        else flower(px, py, 0.021 + rand() * 0.012, T * (0.8 + rand() * 0.36));
      }
    }
  }
}

/**
 * The whole sheet as straight-alpha linear tones, row 0 at the bottom. With
 * `year` (E17) it is twice as wide: the same cells again without their leaves,
 * and blossom where the second bark would be.
 */
export function drawSprays(year = false): {
  width: number;
  height: number;
  tone: Float32Array;
  alpha: Float32Array;
} {
  const summer = drawCells();
  const winter = year ? drawWinter() : [];
  const columns = SPRAY_COLUMNS * (year ? 2 : 1);
  const cells = Array.from({ length: columns * SPRAY_ROWS }, (_, index) => {
    const column = index % columns;
    const from = Math.floor(index / columns) * SPRAY_COLUMNS + (column % SPRAY_COLUMNS);
    return (column < SPRAY_COLUMNS ? summer : winter)[from];
  });

  const width = SPRAY_CELL * columns,
    height = SPRAY_CELL * SPRAY_ROWS;
  const tone = new Float32Array(width * height),
    alpha = new Float32Array(width * height);
  cells.forEach((cell, index) => {
    const ox = (index % columns) * SPRAY_CELL,
      oy = Math.floor(index / columns) * SPRAY_CELL;
    for (let j = 0; j < SPRAY_CELL; j++) {
      const from = j * SPRAY_CELL,
        to = (oy + j) * width + ox;
      tone.set(cell.tone.subarray(from, from + SPRAY_CELL), to);
      alpha.set(cell.alpha.subarray(from, from + SPRAY_CELL), to);
    }
  });
  return { width, height, tone, alpha };
}

function drawWinter(): Cell[] {
  const cells = Array.from({ length: SPRAY_COLUMNS * SPRAY_ROWS }, () => new Cell(true));
  const bough = (name: SprayCell, ...rest: [number, Parameters<typeof winterBough>[2]]) =>
    winterBough(cells[SPRAY_CELLS[name]], ...rest);
  bough('broad', 11.3, { limbs: 3, spread: 1.15, forks: 0.95, open: 0.72, droop: -0.15 });
  bough('broadLoose', 23.9, { limbs: 3, spread: 1.35, forks: 0.85, open: 0.85, droop: 0.1 });
  bough('heart', 5.1, { limbs: 3, spread: 0.95, forks: 1, open: 0.6, droop: -0.2 });
  bough('birch', 8.7, { limbs: 4, spread: 1.3, forks: 1, open: 0.55, droop: 0.5 });
  bough('rowan', 3.3, { limbs: 3, spread: 1.1, forks: 0.8, open: 0.7, droop: -0.3 });
  // ART endFarm: the withies that end where they like go when endFarm is on for good.
  (SMALL_LEAVES ? bareWithies : willow)(cells[SPRAY_CELLS.willow], 17.2);
  whip(cells[SPRAY_CELLS.whip], 41.7);
  blossom((cells[SPRAY_CELLS.bark] = new Cell()), 6.4);
  return cells;
}

function drawCells(): Cell[] {
  const cells = Array.from({ length: SPRAY_COLUMNS * SPRAY_ROWS }, () => new Cell());
  // ART endFarm: the fans go when endFarm is on for good.
  if (SMALL_LEAVES) {
    const bough = (name: SprayCell, ...rest: [number, Parameters<typeof leafyBough>[2]]) =>
      leafyBough(cells[SPRAY_CELLS[name]], ...rest);
    const oak = { length: 0.082, width: 0.046, outline: 'oak' } as const;
    bough('broad', 11.3, { shoots: 10, reach: 0.52, gap: 0.024, ...oak });
    bough('broadLoose', 23.9, { shoots: 8, reach: 0.54, gap: 0.027, ...oak });
    bough('heart', 5.1, {
      ...{ shoots: 9, reach: 0.48, gap: 0.027 },
      ...{ length: 0.074, width: 0.058, outline: 'heart' },
    });
    bough('birch', 8.7, {
      ...{ shoots: 8, reach: 0.5, gap: 0.022 },
      ...{ length: 0.056, width: 0.042, outline: 'birch' },
    });
    bough('rowan', 3.3, {
      ...{ shoots: 8, reach: 0.44, gap: 0.075, pairs: 5 },
      ...{ length: 0.19, width: 0.024, outline: 'blade' },
    });
    fineWillow(cells[SPRAY_CELLS.willow], 17.2);
    whip(cells[SPRAY_CELLS.whip], 41.7);
    bark(cells[SPRAY_CELLS.bark], 2.9);
    return cells;
  }
  fan(cells[SPRAY_CELLS.broad], 11.3, {
    twigs: 4,
    spread: 1.6,
    leaves: 16,
    splay: 0.95,
    length: 0.118,
    width: 0.068,
    outline: 'oak',
  });
  fan(cells[SPRAY_CELLS.broadLoose], 23.9, {
    twigs: 3,
    spread: 1.5,
    leaves: 15,
    splay: 1.05,
    length: 0.12,
    width: 0.068,
    outline: 'oak',
  });
  fan(cells[SPRAY_CELLS.heart], 5.1, {
    twigs: 5,
    spread: 1.6,
    leaves: 14,
    splay: 1,
    length: 0.1,
    width: 0.088,
    outline: 'heart',
  });
  fan(cells[SPRAY_CELLS.birch], 8.7, {
    twigs: 5,
    spread: 1.7,
    leaves: 14,
    splay: 1.1,
    length: 0.082,
    width: 0.064,
    outline: 'birch',
  });
  rowan(cells[SPRAY_CELLS.rowan], 3.3);
  willow(cells[SPRAY_CELLS.willow], 17.2);
  whip(cells[SPRAY_CELLS.whip], 41.7);
  bark(cells[SPRAY_CELLS.bark], 2.9);
  return cells;
}

/** One row of the mip chain, ready for a texture. */
export interface SprayLevel {
  width: number;
  height: number;
  data: Uint8Array<ArrayBuffer>;
}

const toByte = (linear: number) => {
  const l = Math.min(1, Math.max(0, linear));
  return Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055));
};

/**
 * The sheet and its smaller copies. Colour is averaged by coverage, so no dark
 * fringe creeps in, and each cell's alpha is scaled until the same share of it
 * passes the cut as at full size: without that a far crown thins to nothing.
 * Bare twigs (E17) are averaged and no more: their alpha is how much of a texel is wood,
 * which the tree's material lays down as cover (`TWIGS`, leafMaterial.ts).
 */
export function sprayLevels(alphaTest: number, year = false): SprayLevel[] {
  const base = drawSprays(year);
  const columns = SPRAY_COLUMNS * (year ? 2 : 1);
  let { width, height, tone, alpha } = base;
  const covers: number[] = [];
  const cover = (w: number, h: number, a: Float32Array, cell: number, scale: number) => {
    const cw = w / columns,
      ch = h / SPRAY_ROWS;
    const ox = (cell % columns) * cw,
      oy = Math.floor(cell / columns) * ch;
    let hit = 0;
    for (let j = 0; j < ch; j++)
      for (let i = 0; i < cw; i++) if (a[(oy + j) * w + ox + i] * scale >= alphaTest) hit++;
    return hit / (cw * ch);
  };
  for (let c = 0; c < columns * SPRAY_ROWS; c++) covers.push(cover(width, height, alpha, c, 1));
  const levels: SprayLevel[] = [];
  const write = (scales: readonly number[] | null) => {
    const data = new Uint8Array(width * height * 4);
    const cw = width / columns,
      ch = height / SPRAY_ROWS;
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const k = j * width + i;
        const cell =
          scales && cw >= 1 && ch >= 1 ? Math.floor(j / ch) * columns + Math.floor(i / cw) : -1;
        // Bare texels carry the mean leaf tone, never black.
        const value = toByte(alpha[k] > 0.004 ? tone[k] : SPRAY_TONE * 0.8);
        data[k * 4] = data[k * 4 + 1] = data[k * 4 + 2] = value;
        const column = Math.floor((i / width) * columns),
          row = Math.floor((j / height) * SPRAY_ROWS);
        if (
          SMALL_LEAVES &&
          column < SPRAY_COLUMNS &&
          row * SPRAY_COLUMNS + column !== SPRAY_CELLS.bark &&
          alpha[k] > 0.004
        ) {
          // A light leaf is a yellow one, a leaf in shade a blue one.
          const over = tone[k] / SPRAY_TONE - 0.9;
          data[k * 4] = toByte(tone[k] * (1 + 0.3 * over));
          data[k * 4 + 2] = toByte(tone[k] * (1 - 0.55 * over));
        }
        data[k * 4 + 3] = Math.round(
          255 * Math.min(1, alpha[k] * (scales && cell >= 0 ? scales[cell] : 1))
        );
      }
    levels.push({ width, height, data });
  };
  const bare = (cell: number) =>
    cell % columns >= SPRAY_COLUMNS && cell !== columns * SPRAY_ROWS - 1;
  write(null);
  while (width > 1 || height > 1) {
    const w = Math.max(1, width >> 1),
      h = Math.max(1, height >> 1);
    const nextTone = new Float32Array(w * h),
      nextAlpha = new Float32Array(w * h);
    const sx = width / w,
      sy = height / h;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        let sum = 0,
          weighted = 0;
        for (let y = 0; y < sy; y++)
          for (let x = 0; x < sx; x++) {
            const k = (j * sy + y) * width + i * sx + x;
            sum += alpha[k];
            weighted += alpha[k] * tone[k];
          }
        const k = j * w + i;
        nextAlpha[k] = sum / (sx * sy);
        nextTone[k] = sum > 0 ? weighted / sum : 0;
      }
    width = w;
    height = h;
    tone = nextTone;
    alpha = nextAlpha;
    if (w >= columns * 2 && h >= SPRAY_ROWS * 2) {
      write(
        covers.map((target, cell) => {
          if (bare(cell)) return 1;
          let low = 0.5,
            high = 6;
          for (let n = 0; n < 12; n++) {
            const mid = (low + high) / 2;
            if (cover(w, h, alpha, cell, mid) < target) low = mid;
            else high = mid;
          }
          return high;
        })
      );
    } else write(null);
  }
  return levels;
}
