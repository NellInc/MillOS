/**
 * One small sheet of paint for every insect (art entry G9): eight columns by four rows.
 * Columns 0 to 6 are kinds of butterfly and a moth: upper side of the front wing, its
 * underside, upper side of the hind wing, its underside. Column 7 holds a butterfly's
 * body, a honey bee, a bumble bee and the blur of a bee's wing. Painted once, when the
 * first insect is wanted.
 */
import * as THREE from 'three';

export const KINDS = [
  'peacock',
  'tortoiseshell',
  'admiral',
  'white',
  'brimstone',
  'blue',
  'moth',
] as const;
export type WingKind = (typeof KINDS)[number];
export const COLUMNS = 8,
  ROWS = 4;
const CELL = 64;

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const over = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** 1 inside a spot, soft at its edge. */
const spot = (u: number, v: number, x: number, y: number, r: number, soft = 0.03) =>
  1 - step(r - soft, r + soft, Math.hypot(u - x, v - y));
const grain = (u: number, v: number) => {
  const n = Math.sin(u * 311.7 + v * 127.1) * 43758.5453;
  return n - Math.floor(n);
};

/**
 * `u` runs from the shoulder to the tip, `v` from the leading edge back. Each answers how
 * far inside the wing the point lies, 0 at the edge.
 */
function frontWing(u: number, v: number): number {
  const lead = 0.13 - 0.1 * Math.sin(Math.PI * Math.min(1, u * 0.92));
  const scallop = 0.018 * Math.sin(v * 34);
  const trail = u < 0.7 ? 0.36 + 0.58 * (u / 0.7) ** 0.85 : 0.94;
  // The outer edge leans in from the tip to the rear corner, a little hollow.
  const outer =
    0.985 - 0.27 * clamp((v - 0.14) / 0.8) ** 1.25 - 0.03 * Math.sin(Math.PI * v) + scallop;
  const tip = 1 - Math.max(0, u - 0.86) ** 2 * 9 - lead > v ? 1 : 0.6;
  return Math.min(v - lead, trail - v, (outer - u) * tip, u + 0.02);
}
function hindWing(u: number, v: number): number {
  const t = step(0, 0.42, u);
  const middle = 0.2 + 0.32 * t,
    half = 0.13 + 0.34 * t;
  const round = u < 0.42 ? 1 : Math.sqrt(Math.max(0, 1 - ((u - 0.42) / 0.555) ** 2.3));
  const scallop = 0.02 * Math.sin(Math.atan2(v - 0.5, u - 0.3) * 17) * step(0.4, 0.7, u);
  return Math.min(half * round - Math.abs(v - middle) + scallop, u + 0.02);
}

type Paint = (u: number, v: number, inside: number) => Rgb;
interface Look {
  front: Paint;
  frontUnder: Paint;
  hind: Paint;
  hindUnder: Paint;
}
const veins = (u: number, v: number) =>
  Math.max(0, Math.cos(Math.atan2(v - 0.12, u + 0.05) * 22)) ** 14;

const LOOKS: Record<WingKind, Look> = {
  peacock: (() => {
    const red = rgb('#8f3320'),
      black = rgb('#1c1512'),
      cream = rgb('#e6cf8e'),
      blue = rgb('#5f7fc6'),
      dusk = rgb('#5a4538'),
      grey = rgb('#a99c88');
    const front: Paint = (u, v, inside) => {
      let c = over(red, dusk, 1 - step(0.02, 0.09, inside));
      c = over(c, black, Math.max(spot(u, v, 0.36, 0.14, 0.09), spot(u, v, 0.57, 0.12, 0.085)));
      c = over(c, cream, spot(u, v, 0.46, 0.12, 0.05));
      c = over(c, cream, spot(u, v, 0.79, 0.3, 0.17));
      c = over(c, red, spot(u, v, 0.765, 0.33, 0.115));
      c = over(c, blue, spot(u, v, 0.83, 0.33, 0.07));
      return over(c, black, spot(u, v, 0.745, 0.3, 0.055));
    };
    const hind: Paint = (u, v, inside) => {
      let c = over(red, dusk, 1 - step(0.03, 0.16, inside));
      c = over(c, grey, spot(u, v, 0.68, 0.33, 0.2));
      c = over(c, black, spot(u, v, 0.68, 0.33, 0.145));
      return over(c, blue, spot(u, v, 0.69, 0.33, 0.085, 0.05));
    };
    const under: Paint = (u, v) =>
      over(rgb('#2b231e'), rgb('#4b3d31'), 0.5 + 0.5 * Math.sin(u * 40 + Math.sin(v * 21) * 2));
    return { front, frontUnder: under, hind, hindUnder: under };
  })(),
  tortoiseshell: (() => {
    const orange = rgb('#c9601f'),
      black = rgb('#1e1712'),
      yellow = rgb('#e3bd62'),
      blue = rgb('#5b83c9');
    const edge = (c: Rgb, v: number, inside: number) => {
      const band = 1 - step(0.075, 0.1, inside);
      const bead = band * step(0.5, 0.8, Math.sin(v * 42) * 0.5 + 0.5) * step(0.025, 0.05, inside);
      return over(over(c, black, band), blue, bead);
    };
    const front: Paint = (u, v, inside) => {
      let c = edge(orange, v, inside);
      const costa = 1 - step(0.2, 0.25, v);
      const block = Math.sin(u * 21 + 0.6) > 0 ? 1 : 0;
      if (u > 0.2 && u < 0.86) c = over(c, block ? black : yellow, costa);
      c = over(c, black, Math.max(spot(u, v, 0.6, 0.42, 0.05), spot(u, v, 0.56, 0.6, 0.045)));
      c = over(c, black, spot(u, v, 0.4, 0.68, 0.075));
      return over(c, rgb('#f0eadb'), spot(u, v, 0.87, 0.2, 0.035));
    };
    const hind: Paint = (u, v, inside) =>
      over(edge(orange, v, inside), black, 1 - step(0.4, 0.5, u));
    const under: Paint = (u, v, inside) =>
      over(
        rgb('#33291f'),
        rgb('#a88a5a'),
        step(0.42, 0.55, u) * step(0.05, 0.12, inside) * (0.75 + 0.25 * grain(u, v))
      );
    return { front, frontUnder: under, hind, hindUnder: under };
  })(),
  admiral: (() => {
    const black = rgb('#1b1614'),
      brown = rgb('#33261e'),
      red = rgb('#c8431f'),
      white = rgb('#ece8dd');
    const front: Paint = (u, v) => {
      let c = over(brown, black, step(0.35, 0.6, u));
      const band = Math.abs(u - (0.42 + 0.33 * (v - 0.1)) - 0.05 * Math.sin(v * 9));
      c = over(c, red, 1 - step(0.06, 0.09, band));
      c = over(c, white, spot(u, v, 0.77, 0.17, 0.06));
      return over(
        c,
        white,
        Math.max(
          spot(u, v, 0.87, 0.24, 0.028),
          spot(u, v, 0.86, 0.36, 0.028),
          spot(u, v, 0.83, 0.46, 0.022)
        )
      );
    };
    const hind: Paint = (u, v, inside) => {
      const band = step(0.02, 0.04, inside) * (1 - step(0.13, 0.16, inside)) * step(0.5, 0.62, u);
      const dots = band * step(0.7, 0.9, Math.sin(v * 38) * 0.5 + 0.5) * step(0.06, 0.08, inside);
      return over(over(brown, red, band), black, dots);
    };
    const under: Paint = (u, v) =>
      over(rgb('#3a2e26'), rgb('#7a6650'), grain(Math.floor(u * 11), Math.floor(v * 9)) * 0.8);
    const frontUnder: Paint = (u, v, inside) => over(front(u, v, inside), rgb('#5a4a3c'), 0.4);
    return { front, frontUnder, hind, hindUnder: under };
  })(),
  white: (() => {
    const white = rgb('#e9e6d9'),
      black = rgb('#2b2826'),
      pale = rgb('#dcd7ae');
    const front: Paint = (u, v) => {
      let c = over(white, rgb('#d5d1c0'), veins(u, v) * 0.5);
      c = over(c, rgb('#8f8d86'), 1 - step(0, 0.16, u));
      c = over(c, black, step(0.74, 0.8, u + (0.32 - v) * 0.42) * step(0.6, 0.7, u));
      return over(c, black, Math.max(spot(u, v, 0.63, 0.38, 0.05), spot(u, v, 0.6, 0.68, 0.05)));
    };
    const hind: Paint = (u, v) =>
      over(over(white, rgb('#d5d1c0'), veins(u, v) * 0.5), black, spot(u, v, 0.58, 0.13, 0.05));
    const under: Paint = (u, v) => over(pale, rgb('#c0bb8d'), veins(u, v) * 0.6);
    return {
      front,
      frontUnder: (u) => over(white, pale, step(0.5, 0.9, u)),
      hind,
      hindUnder: under,
    };
  })(),
  brimstone: (() => {
    const lemon = rgb('#dcd458'),
      green = rgb('#cfd391');
    const upper: Paint = (u, v) =>
      over(
        over(lemon, rgb('#bdb544'), veins(u, v) * 0.5),
        rgb('#c9671f'),
        spot(u, v, 0.52, 0.46, 0.028)
      );
    const under: Paint = (u, v) =>
      over(
        over(green, rgb('#a9b06c'), veins(u, v) * 0.7),
        rgb('#8a6a3a'),
        spot(u, v, 0.52, 0.46, 0.022)
      );
    return { front: upper, frontUnder: under, hind: upper, hindUnder: under };
  })(),
  blue: (() => {
    const blue = rgb('#6f86cf'),
      black = rgb('#24222a'),
      fringe = rgb('#e8e6e0'),
      buff = rgb('#ab9a82');
    const upper: Paint = (u, v, inside) => {
      const c = over(
        over(blue, rgb('#8fa3de'), veins(u, v) * 0.6),
        black,
        1 - step(0.05, 0.07, inside)
      );
      return over(c, fringe, 1 - step(0.022, 0.032, inside));
    };
    const under: Paint = (u, v, inside) => {
      const [x, y] = [(u * 6) % 1, (v * 6 + Math.floor(u * 6) * 0.5) % 1];
      const dot = Math.hypot(x - 0.5, y - 0.5);
      let c = over(buff, fringe, 1 - step(0.26, 0.34, dot));
      c = over(c, black, 1 - step(0.13, 0.2, dot));
      c = over(c, rgb('#cd7a2c'), (1 - step(0.1, 0.13, inside)) * step(0.05, 0.08, inside));
      return over(c, fringe, 1 - step(0.022, 0.032, inside));
    };
    return { front: upper, frontUnder: under, hind: upper, hindUnder: under };
  })(),
  moth: (() => {
    const buff = rgb('#a8967a'),
      dark = rgb('#5d4d3b'),
      pale = rgb('#cabca2');
    const front: Paint = (u, v, inside) => {
      let c = over(buff, dark, 0.35 * grain(Math.floor(u * 24), Math.floor(v * 24)));
      for (const at of [0.3, 0.56, 0.8])
        c = over(
          c,
          dark,
          0.8 * (1 - step(0.012, 0.03, Math.abs(u - at - 0.025 * Math.sin(v * 40))))
        );
      c = over(c, pale, spot(u, v, 0.46, 0.32, 0.055));
      return over(c, dark, 0.6 * (1 - step(0.02, 0.05, inside)));
    };
    const hind: Paint = (u, _v, inside) =>
      over(over(pale, buff, 0.5), dark, 0.45 * step(0.6, 0.9, u) * step(0.04, 0.07, inside));
    const under: Paint = () => over(pale, buff, 0.35);
    return { front, frontUnder: under, hind, hindUnder: under };
  })(),
};

const bands = (v: number, rows: readonly (readonly [until: number, colour: string])[]): Rgb =>
  rgb((rows.find(([until]) => v < until) ?? rows[rows.length - 1])[1]);

/** Column 7. `v` runs from the tail to the head. */
const BODIES: readonly ((u: number, v: number) => readonly [Rgb, number])[] = [
  (u, v) => [over(rgb('#2a221c'), rgb('#6a5641'), grain(u * 9, v * 9) * (v > 0.5 ? 0.9 : 0.35)), 1],
  (u, v) => [
    over(
      bands(v, [
        [0.07, '#3a2a1a'],
        [0.15, '#d1923a'],
        [0.21, '#2c2015'],
        [0.3, '#dc9d42'],
        [0.36, '#2c2015'],
        [0.46, '#e0a64c'],
        [0.5, '#241a12'],
        [0.76, '#a8824a'],
        [1, '#33271b'],
      ]),
      rgb('#d9b67a'),
      0.35 * grain(u * 13, v * 17)
    ),
    1,
  ],
  (u, v) => [
    over(
      bands(v, [
        [0.13, '#e2dccb'],
        [0.29, '#1d1a17'],
        [0.4, '#d9a92c'],
        [0.68, '#1b1815'],
        [0.8, '#dcae30'],
        [1, '#1a1714'],
      ]),
      rgb('#57493a'),
      0.4 * grain(u * 13, v * 17)
    ),
    1,
  ],
  (u, v) => {
    const out = Math.hypot((u - 0.52) / 0.48, (v - 0.5) / 0.42);
    return [
      over(rgb('#cfc8b8'), rgb('#8d8474'), step(0.75, 0.95, out)),
      0.42 * (1 - step(0.86, 1, out)),
    ];
  },
];

export function paintInsects(): Uint8Array {
  const wide = COLUMNS * CELL;
  const data = new Uint8Array(wide * ROWS * CELL * 4);
  for (let column = 0; column < COLUMNS; column++)
    for (let row = 0; row < ROWS; row++)
      for (let y = 0; y < CELL; y++)
        for (let x = 0; x < CELL; x++) {
          const u = (x + 0.5) / CELL,
            v = (y + 0.5) / CELL;
          let colour: Rgb, alpha: number;
          if (column < KINDS.length) {
            const inside = (row < 2 ? frontWing : hindWing)(u, v);
            const look = LOOKS[KINDS[column]];
            colour = [look.front, look.frontUnder, look.hind, look.hindUnder][row](
              u,
              v,
              Math.max(0, inside)
            );
            alpha = step(-0.012, 0.012, inside);
          } else [colour, alpha] = BODIES[row](u, v);
          const at = ((row * CELL + y) * wide + column * CELL + x) * 4;
          data[at] = colour[0];
          data[at + 1] = colour[1];
          data[at + 2] = colour[2];
          data[at + 3] = alpha * 255;
        }
  return data;
}

let sheet: THREE.DataTexture | null = null;
/** The one sheet; it stays for as long as the page does. */
export function insectSheet(): THREE.DataTexture {
  if (sheet) return sheet;
  sheet = new THREE.DataTexture(paintInsects(), COLUMNS * CELL, ROWS * CELL);
  sheet.name = 'small-insects';
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.magFilter = THREE.LinearFilter;
  sheet.generateMipmaps = true;
  sheet.anisotropy = 4;
  sheet.needsUpdate = true;
  return sheet;
}
