/**
 * The painted back wall of each Meadow shop (F10): a baker's tiled wall with bread and baskets, a
 * cycle maker's board of tools, a fruiterer's jars and boxes, a cheesemonger's cellar shelves.
 * The goods in front are solid; this is the far side of the shop, soft and in its own lamplight.
 * It fills the four strips of the row's one sheet where a shelf of boxes was painted four times,
 * and makes that sheet no larger. Seen from too far for the goods, it stands in for them.
 */
import { chance } from '../village/square/houseMesh';

export const WALL_PIXELS = { width: 512, height: 400 } as const;
/** Metres. The wall's foot is at `foot`; x runs from the left as you look in. */
export const WALL = { wide: 3.76, foot: 0.6, high: 1.92 } as const;

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Paints shapes given by their distance, so that every edge is smooth. */
/** The few letters the bills here need, as strokes in a square of one: pairs of ends. */
const LETTERS: Readonly<Record<string, readonly (readonly [number, number, number, number])[]>> = {
  A: [
    [0, 0, 0.5, 1],
    [0.5, 1, 1, 0],
    [0.2, 0.36, 0.8, 0.36],
  ],
  C: [
    [1, 0.95, 0.15, 0.95],
    [0.05, 0.85, 0.05, 0.15],
    [0.15, 0.05, 1, 0.05],
  ],
  D: [
    [0.05, 0, 0.05, 1],
    [0.05, 1, 0.65, 0.95],
    [0.65, 0.95, 0.95, 0.5],
    [0.95, 0.5, 0.65, 0.05],
    [0.65, 0.05, 0.05, 0],
  ],
  E: [
    [0.05, 0, 0.05, 1],
    [0.05, 0.95, 1, 0.95],
    [0.05, 0.5, 0.8, 0.5],
    [0.05, 0.05, 1, 0.05],
  ],
  N: [
    [0.05, 0, 0.05, 1],
    [0.05, 1, 0.95, 0],
    [0.95, 0, 0.95, 1],
  ],
  R: [
    [0.05, 0, 0.05, 1],
    [0.05, 0.95, 0.85, 0.95],
    [0.92, 0.85, 0.92, 0.58],
    [0.85, 0.48, 0.05, 0.48],
    [0.45, 0.48, 1, 0],
  ],
  S: [
    [0.95, 0.95, 0.1, 0.95],
    [0.05, 0.85, 0.05, 0.6],
    [0.1, 0.52, 0.9, 0.48],
    [0.95, 0.4, 0.95, 0.15],
    [0.9, 0.05, 0.05, 0.05],
  ],
  U: [
    [0.05, 1, 0.05, 0.15],
    [0.12, 0.05, 0.88, 0.05],
    [0.95, 0.15, 0.95, 1],
  ],
  Y: [
    [0, 1, 0.5, 0.5],
    [1, 1, 0.5, 0.5],
    [0.5, 0.5, 0.5, 0],
  ],
};

class Wall {
  readonly at: Float32Array;
  private readonly sx = WALL_PIXELS.width / WALL.wide;
  private readonly sy = WALL_PIXELS.height / WALL.high;

  constructor(ground: (x: number, y: number) => Rgb) {
    const { width, height } = WALL_PIXELS;
    this.at = new Float32Array(width * height * 3);
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) this.at.set(ground(...this.place(i, j)), (j * width + i) * 3);
  }

  private place(i: number, j: number): [number, number] {
    return [(i + 0.5) / this.sx, WALL.foot + WALL.high - (j + 0.5) / this.sy];
  }

  /** `far` is negative inside; `soft` widens the edge, for shadows. */
  shape(
    [x0, x1, y0, y1]: readonly [number, number, number, number],
    far: (x: number, y: number) => number,
    colour: string | ((x: number, y: number) => Rgb),
    alpha = 1,
    soft = 0.005
  ) {
    const { width, height } = WALL_PIXELS;
    const flat = typeof colour === 'string' ? rgb(colour) : null;
    const top = WALL.foot + WALL.high;
    const [i0, i1] = [
      Math.max(0, Math.floor((x0 - soft) * this.sx)),
      Math.min(width, Math.ceil((x1 + soft) * this.sx)),
    ];
    const [j0, j1] = [
      Math.max(0, Math.floor((top - y1 - soft) * this.sy)),
      Math.min(height, Math.ceil((top - y0 + soft) * this.sy)),
    ];
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const [x, y] = this.place(i, j);
        const k = alpha * clamp(0.5 - far(x, y) / (2 * soft));
        if (k <= 0) continue;
        const c = flat ?? (colour as (x: number, y: number) => Rgb)(x, y);
        const at = (j * width + i) * 3;
        for (let n = 0; n < 3; n++) this.at[at + n] += (c[n] - this.at[at + n]) * k;
      }
  }

  /** Painted capitals from `x`, `y`: each letter's width, the gap after it, height and stroke. */
  words(
    text: string,
    x: number,
    y: number,
    wide: number,
    gap: number,
    high: number,
    stroke: number,
    colour: string
  ) {
    [...text].forEach((letter, i) => {
      const left = x + i * (wide + gap);
      for (const [a, b, c, d] of LETTERS[letter] ?? [])
        this.line(left + a * wide, y + b * high, left + c * wide, y + d * high, stroke, colour);
    });
  }

  /** A box with rounded corners, lit from above on its upper edge. */
  box(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    colour: string,
    r = 0,
    alpha = 1,
    soft?: number
  ) {
    const [cx, cy, w, h] = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2 - r, (y1 - y0) / 2 - r];
    const c = rgb(colour);
    this.shape(
      [x0, x1, y0, y1],
      (x, y) => {
        const [a, b] = [Math.abs(x - cx) - w, Math.abs(y - cy) - h];
        return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b)) - r;
      },
      (x, y) => {
        // Round things turn from the light at their sides.
        const side = r ? 1 - 0.32 * ((x - cx) / (w + r)) ** 2 : 1;
        const k = side * (0.86 + (0.2 * (y - y0)) / (y1 - y0));
        return [c[0] * k, c[1] * k, c[2] * k];
      },
      alpha,
      soft
    );
  }

  disc(cx: number, cy: number, r: number, colour: string, tall = 1, ring = 0) {
    const c = rgb(colour);
    this.shape(
      [cx - r - ring, cx + r + ring, cy - r * tall - ring, cy + r * tall + ring],
      (x, y) => {
        const d = Math.hypot(x - cx, (y - cy) / tall) - r;
        return ring ? Math.abs(d) - ring : d;
      },
      (x, y) => {
        const k = ring ? 1 : 0.92 + (0.16 * (y - cy)) / (r * tall) - 0.16 * ((x - cx) / r) ** 2;
        return [c[0] * k, c[1] * k, c[2] * k];
      }
    );
  }

  line(x0: number, y0: number, x1: number, y1: number, w: number, colour: string) {
    const [dx, dy] = [x1 - x0, y1 - y0];
    const l2 = dx * dx + dy * dy;
    this.shape(
      [Math.min(x0, x1) - w, Math.max(x0, x1) + w, Math.min(y0, y1) - w, Math.max(y0, y1) + w],
      (x, y) => {
        const t = clamp(((x - x0) * dx + (y - y0) * dy) / l2);
        return Math.hypot(x - x0 - t * dx, y - y0 - t * dy) - w;
      },
      colour
    );
  }

  shadow(x0: number, x1: number, y0: number, y1: number, alpha: number) {
    this.box(x0, x1, y0, y1, '#120b07', 0, alpha, 0.05);
  }

  /** A shelf with its shadow under it. */
  shelf(y: number, colour: string, x0 = 0, x1: number = WALL.wide) {
    this.shadow(x0, x1, y - 0.16, y - 0.03, 0.5);
    this.box(x0, x1, y - 0.03, y, colour);
    this.box(x0, x1, y - 0.006, y, '#d9b184', 0, 0.35);
  }

  /** Lamplight: pools under the lamps, dusk in the corners. */
  finish(lamps: readonly number[], tint: Rgb, least: number, reach: number) {
    const { width, height } = WALL_PIXELS;
    const out = new Uint8ClampedArray(width * height * 4);
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const [x, y] = this.place(i, j);
        let k = least;
        for (const lamp of lamps) {
          const d2 = (x - lamp) ** 2 + ((y - 2.2) * 0.8) ** 2;
          k += (1 - least) * Math.exp(-d2 / (reach * reach));
        }
        const a = (j * width + i) * 3;
        // The awning keeps the daylight off, so the paint itself is a tone lighter.
        for (let n = 0; n < 3; n++)
          out[(j * width + i) * 4 + n] =
            255 *
            ((this.at[a + n] * Math.min(1.12, k) * (1 + (tint[n] - 1) * Math.min(1, k))) / 255) **
              0.86;
        out[(j * width + i) * 4 + 3] = 255;
      }
    return out;
  }
}

const mixed = (hex: string, k: number): Rgb => {
  const c = rgb(hex);
  return [c[0] * k, c[1] * k, c[2] * k];
};
/** Boards standing side by side, no two of quite one tone. */
const boarded = (colour: string, wide: number, seed: number) => (x: number, y: number) => {
  const n = Math.floor(x / wide);
  const seam = Math.abs(x / wide - n - 0.5) > 0.46 ? 0.72 : 1;
  return mixed(colour, seam * (0.92 + 0.14 * chance(n, seed) + 0.02 * Math.sin(y * 23 + n)));
};

function bakerWall() {
  // Cream tiles, a green course, and bread to the ceiling.
  const [w, h] = [0.16, 0.12];
  const wall = new Wall((x, y) => {
    const row = Math.floor(y / h);
    const u = x / w + (row % 2) / 2;
    const joint =
      Math.min(u - Math.floor(u), 1 - u + Math.floor(u)) * w < 0.004 || (y / h - row) * h < 0.007;
    if (joint) return mixed('#a08d6b', 1);
    return mixed(
      row === 17 ? '#2f6b57' : '#eadbb8',
      0.93 + 0.12 * chance(Math.floor(u) + 31 * row, 3)
    );
  });
  const loaf = (x: number, y: number, r: number, tall: number, k: number) => {
    wall.shadow(x - r * 0.9, x + r * 1.15, y - 0.01, y + r * tall, 0.35);
    wall.disc(x, y + r * tall * 0.7, r, k % 3 ? '#c4843f' : '#a7652b', tall);
    for (const s of [-0.45, 0, 0.45])
      wall.line(
        x + s * r - 0.012,
        y + r * tall * 1.18,
        x + s * r + 0.018,
        y + r * tall * 1.45,
        0.006,
        '#f3dba6'
      );
  };
  for (const [row, y] of [0.86, 1.2, 1.6, 2.0].entries()) {
    let x = 0.1;
    for (let k = 0; x < 3.6; k++) {
      const r = 0.085 + 0.06 * chance(Math.floor(k / 3), row + 5);
      if (chance(k, row + 9) > 0.15) loaf(x + r, y, r, r > 0.115 ? 0.55 : 0.78, k + row);
      x += 2 * r + 0.03;
    }
    wall.shelf(y, '#8a5a34');
  }
  return wall.finish([0.93, 2.83], [1, 0.95, 0.84], 0.46, 0.95);
}

function cycleWall() {
  const wall = new Wall(boarded('#8b957c', 0.13, 4));
  // Where each tool hangs is painted round, so that a gap shows.
  const board = (x0: number, x1: number, y0: number, y1: number) => {
    wall.shadow(x0, x1 + 0.05, y0 - 0.05, y1, 0.4);
    wall.box(x0, x1, y0, y1, '#c9a96a');
  };
  const spanner = (x: number, y: number, long: number, w = 0.012) => {
    wall.line(x, y, x, y + long, w, '#394043');
    for (const [Y, r] of [
      [y, w * 2.3],
      [y + long, w * 2],
    ] as const)
      wall.disc(x, Y, r, '#394043');
    wall.disc(x, y - w * 1.4, w * 1.1, '#c9a96a');
  };
  board(1.18, 2.36, 0.95, 1.62);
  for (let k = 0; k < 6; k++)
    spanner(1.27 + k * 0.075, 1.2 - 0.012 * k, 0.32 - 0.028 * k, 0.012 - 0.0006 * k);
  for (const [x, r] of [
    [1.9, 0.1],
    [2.15, 0.075],
  ] as const) {
    for (let t = 0; t < 20; t++)
      wall.disc(
        x + (r + 0.008) * Math.cos((t * Math.PI) / 10),
        1.42 + (r + 0.008) * Math.sin((t * Math.PI) / 10),
        0.008,
        '#32383a'
      );
    wall.disc(x, 1.42, r, '#32383a', 1, 0.012);
    for (let t = 0; t < 5; t++)
      wall.line(
        x,
        1.42,
        x + r * Math.cos(t * 1.257),
        1.42 + r * Math.sin(t * 1.257),
        0.008,
        '#32383a'
      );
  }
  wall.line(1.82, 1.08, 2.24, 1.08, 0.014, '#8a3127');
  wall.line(1.82, 1.05, 1.82, 1.13, 0.02, '#394043');
  wall.line(1.82, 1.2, 2.2, 1.2, 0.01, '#394043');
  // A bill for the summer's races, and a calendar.
  wall.shadow(0.2, 0.86, 1.66, 2.36, 0.35);
  wall.box(0.17, 0.82, 1.7, 2.4, '#efe2c0');
  wall.box(0.2, 0.79, 1.73, 1.92, '#a8372b');
  wall.disc(0.495, 2.13, 0.15, '#2f5f6b', 1, 0.014);
  wall.disc(0.495, 2.13, 0.03, '#2f5f6b');
  for (let t = 0; t < 8; t++)
    wall.line(
      0.495,
      2.13,
      0.495 + 0.15 * Math.cos(t * 0.785),
      2.13 + 0.15 * Math.sin(t * 0.785),
      0.004,
      '#2f5f6b'
    );
  wall.words('RACES', 0.225, 1.803, 0.092, 0.022, 0.1, 0.016, '#efe2c0');
  wall.words('SUNDAY', 0.268, 1.745, 0.058, 0.02, 0.04, 0.009, '#efe2c0');
  wall.box(3.2, 3.52, 1.82, 2.3, '#efe8d6');
  wall.box(3.2, 3.52, 2.14, 2.3, '#40708c');
  for (let r = 0; r < 4; r++)
    for (let k = 0; k < 6; k++)
      wall.box(3.225 + k * 0.047, 3.25 + k * 0.047, 1.86 + r * 0.062, 1.885 + r * 0.062, '#6b6459');
  // Tins and boxes of parts along the foot and high up.
  for (const [row, y] of [0.88, 2.12].entries()) {
    const [x0, x1] = row ? [0.98, 3.04] : [0, WALL.wide];
    wall.shelf(y, '#5d4029', x0, x1);
    for (let k = 0, x = x0 + 0.06; x < x1 - 0.16; k++) {
      const [w, h] = [0.08 + 0.09 * chance(k, row + 21), 0.09 + 0.13 * chance(k, row + 22)];
      const round = chance(k, row + 23) > 0.5;
      const colour = ['#2f5d78', '#b98a34', '#8f342a', '#48604c', '#cbbb94'][
        Math.floor(5 * chance(k, row + 24))
      ];
      wall.box(x, x + w, y, y + h, colour, round ? 0.012 : 0.002);
      wall.box(x + 0.006, x + w - 0.006, y + h * 0.35, y + h * 0.65, '#eadfc2');
      x += w + 0.015 + 0.06 * chance(k, 25);
    }
  }
  return wall.finish([0.93, 2.83], [1, 0.98, 0.92], 0.5, 1.05);
}

function fruitWall() {
  const wall = new Wall(boarded('#5f7a62', 0.17, 6));
  // Boxes of fruit in tiers, and above them preserves: jars that the lamps shine through.
  const colours = ['#b0302a', '#df7d22', '#8fae42', '#e8c53a', '#6a2f55', '#c9563a'];
  for (const [row, y] of [0.72, 1.04, 1.36].entries())
    for (let k = 0; k < 5; k++) {
      const x = 0.06 + 0.74 * k;
      const colour = colours[(k * 2 + row * 3) % 6];
      wall.shadow(x, x + 0.7, y - 0.04, y + 0.2, 0.4);
      for (let n = 0; n < 16; n++)
        wall.disc(
          x + 0.06 + 0.083 * (n % 8) + 0.02 * chance(n, k + row),
          y + 0.135 + 0.055 * (n >> 3) - 0.012 * chance(n, k),
          0.045,
          colour
        );
      wall.box(x, x + 0.68, y, y + 0.055, '#c29a60');
      wall.box(x, x + 0.68, y + 0.07, y + 0.13, '#b48a52');
    }
  const jam = ['#8c1f2b', '#c9762a', '#6d2b4a', '#d9a531', '#a13a24', '#7f8d3a'];
  for (const [row, y] of [1.72, 2.1].entries()) {
    wall.shelf(y, '#6b4a30');
    for (let k = 0; k < 24; k++) {
      if (chance(k, row + 31) < 0.1) continue;
      const x = 0.05 + k * 0.153 + 0.015 * chance(k, row + 32);
      const [w, h] = [0.105, 0.15 + 0.07 * (Math.floor(k / 4) % 2)];
      wall.shadow(x + 0.02, x + w + 0.03, y, y + h * 0.9, 0.3);
      wall.box(x, x + w, y, y + h, jam[(Math.floor(k / 3) + row * 2) % 6], 0.02);
      wall.box(x + 0.012, x + 0.024, y + 0.03, y + h - 0.03, '#ffe9c0', 0.004, 0.5);
      wall.box(x + 0.012, x + w - 0.012, y + h * 0.28, y + h * 0.62, '#f3e8cd');
      wall.box(
        x + 0.004,
        x + w - 0.004,
        y + h - 0.012,
        y + h + 0.026,
        k % 4 ? '#cfa24a' : '#e9e0cb',
        0.006
      );
    }
  }
  return wall.finish([0.6, 1.88, 3.16], [1, 0.98, 0.88], 0.52, 0.85);
}

function cheeseWall() {
  // Limewashed brick, with the maker's shelves across it.
  const wall = new Wall((x, y) => {
    const row = Math.floor(y / 0.075);
    const u = x / 0.23 + (row % 2) / 2;
    const joint =
      Math.min(u - Math.floor(u), 1 - u + Math.floor(u)) * 0.23 < 0.006 ||
      (y / 0.075 - row) * 0.075 < 0.008;
    return mixed('#d9cfb8', (joint ? 0.8 : 0.94) + 0.08 * chance(Math.floor(u) + 17 * row, 8));
  });
  const rind = ['#c08b45', '#e2c27c', '#8d7a5c', '#d8933c', '#a4402e', '#ddc9a0'];
  for (const [row, y] of [0.78, 1.14, 1.63, 2.08].entries()) {
    let x = 0.06;
    for (let k = 0; x < 3.55; k++) {
      const n = chance(k, row + 41);
      const colour = rind[Math.floor(6 * chance(Math.floor(k / 2), row + 42))];
      if (n > 0.62) {
        // One on its edge, its face to the street.
        const r = 0.12 + 0.04 * chance(k, 43);
        wall.shadow(x + 0.02, x + 2 * r + 0.05, y, y + 1.7 * r, 0.35);
        wall.disc(x + r, y + r, r, colour);
        wall.disc(x + r, y + r, r * 0.72, colour, 1, 0.004);
        wall.box(x + r - 0.04, x + r + 0.04, y + r - 0.018, y + r + 0.018, '#f1e6ca');
        x += 2 * r + 0.04;
      } else {
        const [w, h] = [0.24 + 0.1 * chance(k, 44), 0.09 + 0.05 * chance(k, 45)];
        const stack = n < 0.3 ? 2 : 1;
        wall.shadow(x + 0.02, x + w + 0.04, y, y + h * stack, 0.35);
        for (let s = 0; s < stack; s++)
          wall.box(
            x + 0.01 * s,
            x + w - 0.012 * s,
            y + h * s,
            y + h * (s + 1) - 0.004,
            s ? rind[(k + 3) % 6] : colour,
            0.022
          );
        x += w + 0.05;
      }
    }
    wall.shelf(y, '#5b3d26');
  }
  return wall.finish([0.93, 2.83], [1, 0.9, 0.7], 0.42, 0.82);
}

const PAINTERS = [bakerWall, cycleWall, fruitWall, cheeseWall] as const;
/** RGBA, the top row first, as a canvas wants it. */
export const paintShopWall = (i: number): Uint8ClampedArray<ArrayBuffer> => PAINTERS[i]();
