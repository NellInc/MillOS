import * as THREE from 'three';
import { getTexture } from '../../../utils/textureGenerator';
import { BAKED, crust, type Baked } from './bakedLoaves';
import { END_SQUARE } from './endSquare';
import { GROCER_PRINT, paintGrocer } from './grocerPrint';
import { chance, type V2 } from './houseMesh';

/**
 * One small sheet for everything behind the square's glass: flat colours for
 * the goods, sash windows with their curtains, and the back wall of each shop.
 * Painted twice, by day and by lamplight, so the rooms light up at dusk
 * without a light of their own.
 */
const WIDTH = 1024,
  HEIGHT = 512;

/** Flat colours: name, by day, and how brightly the shop's own lamps show it. */
const SWATCHES = {
  floor: ['#7c5a3c', 0.42],
  tilefloor: ['#8d8476', 0.42],
  wood: ['#8a5a35', 0.5],
  dark: ['#4a3122', 0.42],
  cream: ['#e8dcc0', 0.55],
  white: ['#eceae2', 0.55],
  linen: ['#cfc3a4', 0.52],
  crust: ['#c98a45', 0.72],
  loaf: ['#a9672c', 0.72],
  flour: ['#efd9ac', 0.68],
  meat: ['#a84640', 0.66],
  ham: ['#d08a78', 0.68],
  sausage: ['#7f3a2b', 0.62],
  parsley: ['#4d7a36', 0.6],
  steel: ['#9ba3a4', 0.55],
  brass: ['#c79a45', 0.7],
  copper: ['#b8683c', 0.7],
  iron: ['#3a4144', 0.45],
  red: ['#b2352c', 0.66],
  navy: ['#2c4763', 0.62],
  teal: ['#2f6a68', 0.62],
  plum: ['#6d3f4d', 0.6],
  ochre: ['#cf9b3d', 0.68],
  sage: ['#8da07c', 0.6],
  rose: ['#d99aa0', 0.64],
  paper: ['#e3d3ac', 0.62],
  string: ['#8d6c45', 0.55],
  lamp: ['#fff0c4', 1.9],
  ceiling: ['#d9cfb8', 0.62],
  shadow: ['#1f2426', 0.05],
  bluewall: ['#7f97a0', 0.5],
  greenwall: ['#6f8769', 0.5],
} as const satisfies Record<string, readonly [string, number]>;
export type Swatch = keyof typeof SWATCHES;
const NAMES = Object.keys(SWATCHES) as Swatch[];
const CHIP = 32;

/** The middle of a flat colour's chip. */
export function chip(name: Swatch): V2 {
  const i = NAMES.indexOf(name);
  return [((i % 16) + 0.5) * (CHIP / WIDTH), (Math.floor(i / 16) + 0.5) * (CHIP / HEIGHT)];
}
export const chipColour = (name: Swatch): string => SWATCHES[name][0];

type Rect = readonly [number, number, number, number];
/**
 * Sash windows. The first four are what a house asks for; the second row is how such a
 * window may be lived in: one lamp on a table, one curtain across, a net in the lower
 * half, a fire and no lamp.
 */
const PANES = ['open', 'drawn', 'blind', 'dark', 'lamp', 'half', 'net', 'fire'] as const;
export type Pane = (typeof PANES)[number];
const PANE_W = 96,
  PANE_H = 176,
  PANE_Y = 72;
const paneAt = (i: number): Rect => [
  (i % 4) * (PANE_W + 8) + 4,
  PANE_Y + Math.floor(i / 4) * (PANE_H + 8),
  PANE_W,
  PANE_H,
];
const LIVED: Partial<Record<Pane, readonly Pane[]>> = {
  open: ['open', 'lamp', 'half', 'net', 'lamp'],
  drawn: ['drawn', 'drawn', 'half'],
  blind: ['blind', 'fire', 'net'],
};
/** The same window in one house after another, as different people keep it. */
export function lived(pane: Pane, seed: number): Pane {
  const ways = LIVED[pane];
  return ways ? ways[Math.floor(chance(seed, 61) * ways.length)] : pane;
}

const WALLS = [
  'butcher',
  'books',
  'post',
  'baker',
  'provisions',
  'ironmonger',
  'tearooms',
] as const;
export type BackWall = (typeof WALLS)[number];
const wallAt = (i: number): Rect => [512 + (i % 2) * 256 + 4, (i >> 1) * 128 + 4, 248, 120];

const uvOf = ([x, y, w, h]: Rect): [number, number, number, number] => [
  (x + 1) / WIDTH,
  (y + 1) / HEIGHT,
  (x + w - 1) / WIDTH,
  (y + h - 1) / HEIGHT,
];
export const paneUv = (pane: Pane) => uvOf(paneAt(PANES.indexOf(pane)));
export const backWallUv = (wall: BackWall) => uvOf(wallAt(WALLS.indexOf(wall)));

/**
 * Bread seen from above, two to a place (endSquare): the baker's and the grocer's walls have
 * real shelves since finShops, and an eighth wall there never was.
 */
const LOAF = 118;
const loafAt = (kind: Baked): Rect => {
  const i = BAKED.indexOf(kind);
  const [x, y] = wallAt([3, 4, 7][i >> 1]);
  return [x + (i % 2) * (LOAF + 6), y + 1, LOAF, LOAF];
};
/** A point of a loaf's picture, -1 to 1 both ways, its crown in the middle. */
export const crustUv =
  (kind: Baked) =>
  (x: number, y: number): V2 => {
    const [x0, y0, w, h] = loafAt(kind);
    return [(x0 + w / 2 + (x * (w - 3)) / 2) / WIDTH, (y0 + h / 2 + (y * (h - 3)) / 2) / HEIGHT];
  };

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const LAMPLIGHT: Rgb = [1, 0.79, 0.5];

/** Rows run upwards, as texture coordinates do. */
class Sheet {
  readonly day = new Uint8Array(WIDTH * HEIGHT * 4).fill(255);
  readonly night = new Uint8Array(WIDTH * HEIGHT * 4);

  put(x: number, y: number, day: Rgb, glow: Rgb) {
    const i = (Math.round(y) * WIDTH + Math.round(x)) * 4;
    for (let k = 0; k < 3; k++) {
      this.day[i + k] = Math.max(0, Math.min(255, day[k]));
      this.night[i + k] = Math.max(0, Math.min(255, glow[k]));
    }
    this.night[i + 3] = 255;
  }

  /** Paint a rectangle; `lamp` says how much lamplight falls on each point. */
  fill(
    [x, y, w, h]: Rect,
    colour: (u: number, v: number) => Rgb,
    lamp: (u: number, v: number) => number
  ) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const u = (i + 0.5) / w,
          v = (j + 0.5) / h;
        const c = colour(u, v),
          k = lamp(u, v);
        this.put(x + i, y + j, c, [
          c[0] * k * LAMPLIGHT[0],
          c[1] * k * LAMPLIGHT[1],
          c[2] * k * LAMPLIGHT[2],
        ]);
      }
  }
}

type FirstPane = 'open' | 'drawn' | 'blind' | 'dark';
function paintPane(sheet: Sheet, i: number, pane: FirstPane) {
  const sky: Rgb = [150, 170, 178],
    deep: Rgb = [38, 52, 58];
  const cloth: Record<FirstPane, Rgb> = {
    open: [196, 170, 128],
    drawn: [170, 122, 104],
    blind: [214, 200, 164],
    dark: [120, 134, 130],
  };
  const reach = { open: 0.24, drawn: 0.47, blind: 0, dark: 0.18 }[pane];
  const rect = paneAt(i);
  const curtain = (u: number, v: number) => {
    const from = Math.min(u, 1 - u);
    // Tied back below the middle, so the cloth hangs as cloth does.
    const tied = pane === 'open' ? reach * (0.62 + 0.5 * Math.abs(v - 0.34)) : reach;
    return pane === 'blind' ? v > 0.44 : from < tied;
  };
  sheet.fill(
    rect,
    (u, v) => {
      const slant = Math.max(0, Math.min(1, (v - 0.25 + (u - 0.5) * 0.3) * 1.5));
      const glass = mix(deep, sky, slant * slant * 0.75);
      if (!curtain(u, v)) return glass;
      const fold =
        pane === 'blind' ? (v > 0.47 ? 0.94 : 0.62) : 0.8 + 0.2 * Math.sin(u * 74 + v * 2);
      const c = cloth[pane];
      return mix([c[0] * fold, c[1] * fold, c[2] * fold], glass, 0.28);
    },
    (u, v) => {
      if (pane === 'dark') return 0.03;
      const from = Math.hypot(u - 0.5, (v - 0.72) * 1.3);
      const fall = Math.max(0.3, 1.15 - from);
      return curtain(u, v) ? fall * 0.95 : fall * 1.9;
    }
  );
  // The room itself is warm whatever the glass reflects by day.
  if (pane === 'dark') return;
  const [x, y, w, h] = rect;
  for (let j = 0; j < h; j++)
    for (let k = 0; k < w; k++) {
      const u = (k + 0.5) / w,
        v = (j + 0.5) / h;
      if (curtain(u, v)) continue;
      const fall = Math.max(0.35, 1.1 - Math.hypot(u - 0.5, (v - 0.75) * 1.2));
      const at = ((y + j) * WIDTH + x + k) * 4;
      sheet.night[at] = Math.min(255, 235 * fall);
      sheet.night[at + 1] = Math.min(255, 172 * fall);
      sheet.night[at + 2] = Math.min(255, 96 * fall);
    }
}

/** Fine cloth: folds across it, gathered at its rail and its hem. */
const folded = (c: Rgb, u: number, v: number, tight = 74): Rgb => {
  const k = 0.82 + 0.18 * Math.sin(u * tight + Math.sin(v * 5) * 0.8);
  return [c[0] * k, c[1] * k, c[2] * k];
};

/** A window somebody lives behind. Each is a cloth, a way of hanging it, and a light. */
function paintLived(sheet: Sheet, i: number, pane: 'lamp' | 'half' | 'net' | 'fire') {
  const deep: Rgb = [34, 46, 50],
    sky: Rgb = [146, 166, 174];
  const cloth: Rgb = {
    lamp: [118, 138, 122],
    half: [172, 96, 84],
    net: [226, 222, 208],
    fire: [92, 104, 128],
  }[pane] as unknown as Rgb;
  /** 0 is glass; otherwise how closely the cloth is woven. */
  const cover = (u: number, v: number): number => {
    const edge = Math.min(u, 1 - u);
    if (pane === 'half') return u < 0.52 + 0.02 * Math.sin(v * 9) || u > 0.9 ? 1 : 0;
    if (pane === 'net') return v < 0.5 ? 0.62 : edge < 0.1 ? 1 : 0;
    if (pane === 'lamp') return edge < 0.13 + 0.05 * Math.abs(v - 0.4) ? 1 : 0;
    return edge < 0.2 ? 1 : v > 0.86 ? 1 : 0;
  };
  // A lamp on the sill side of the room, its shade, and what the wall catches of it.
  const lampAt = { lamp: [0.64, 0.33], half: [0.72, 0.62], net: [0.4, 0.78], fire: [0.5, 0.08] }[
    pane
  ];
  const strength = { lamp: 0.95, half: 0.8, net: 0.62, fire: 0.4 }[pane];
  const tint: Rgb =
    pane === 'fire' ? [255, 118, 48] : pane === 'net' ? [250, 206, 140] : [244, 176, 98];
  const rect = paneAt(i);
  const shade = (u: number, v: number) =>
    pane === 'lamp' && v > 0.3 && v < 0.42 && Math.abs(u - 0.64) < 0.12 - (v - 0.3) * 0.45;
  const stem = (u: number, v: number) => pane === 'lamp' && v < 0.3 && Math.abs(u - 0.64) < 0.018;
  const glow = (u: number, v: number) => {
    const from = Math.hypot(u - lampAt[0], (v - lampAt[1]) * 1.5);
    return strength * (0.12 + 0.95 * Math.exp(-from * (pane === 'fire' ? 3.4 : 2.5)));
  };
  const day = (u: number, v: number): Rgb => {
    const slant = Math.max(0, Math.min(1, (v - 0.25 + (u - 0.5) * 0.3) * 1.5));
    const glass = mix(deep, sky, slant * slant * 0.72);
    const c = cover(u, v);
    if (!c)
      return shade(u, v) ? mix([214, 176, 120], glass, 0.35) : stem(u, v) ? [70, 58, 44] : glass;
    return mix(glass, folded(cloth, u, v, pane === 'net' ? 120 : 74), 0.72 * c);
  };
  sheet.fill(rect, day, () => 0);
  const [x, y, w, h] = rect;
  for (let j = 0; j < h; j++)
    for (let k = 0; k < w; k++) {
      const [u, v] = [(k + 0.5) / w, (j + 0.5) / h];
      const c = cover(u, v);
      let light = glow(u, v);
      let from: Rgb = tint;
      if (c) {
        const f = folded(cloth, u, v, pane === 'net' ? 120 : 74);
        // Light comes through cloth in the cloth's own colour.
        const through: Rgb = [
          (tint[0] * f[0]) / 200,
          (tint[1] * f[1]) / 200,
          (tint[2] * f[2]) / 200,
        ];
        from = mix(tint, through, c);
        light *= 1 - 0.45 * c;
      } else if (shade(u, v)) {
        from = [255, 226, 168];
        light = 1;
      } else if (stem(u, v)) light *= 0.2;
      const at = ((y + j) * WIDTH + x + k) * 4;
      for (let n = 0; n < 3; n++) sheet.night[at + n] = Math.min(255, from[n] * light);
    }
}

const STOCK: Record<
  BackWall,
  { wall: string; shelf: string; goods: readonly string[]; tall: number }
> = {
  baker: {
    wall: '#d8c6a4',
    shelf: '#7d5230',
    goods: ['#c98a45', '#a9672c', '#e2b56c'],
    tall: 0.55,
  },
  butcher: {
    wall: '#e6e6dd',
    shelf: '#8c9594',
    goods: ['#a84640', '#c98a78', '#7f3a2b'],
    tall: 0.6,
  },
  provisions: {
    wall: '#8ba0a6',
    shelf: '#6b4a30',
    goods: ['#b2352c', '#cf9b3d', '#4d7a36', '#e3d3ac', '#2c4763'],
    tall: 0.75,
  },
  books: {
    wall: '#3e4f46',
    shelf: '#5b3c25',
    goods: ['#7a2f2c', '#2c4763', '#9a7436', '#38573f', '#5d3a4c', '#c9b489'],
    tall: 0.86,
  },
  post: {
    wall: '#c9bfa2',
    shelf: '#6e4c30',
    goods: ['#e3d3ac', '#caa670', '#b48a57', '#d8cdb0'],
    tall: 0.7,
  },
  ironmonger: {
    wall: '#76856f',
    shelf: '#50382a',
    goods: ['#9ba3a4', '#b8683c', '#3a4144', '#c79a45', '#2f6a68'],
    tall: 0.72,
  },
  tearooms: {
    wall: '#c7a39a',
    shelf: '#efe6d2',
    goods: ['#eceae2', '#8fa9b3', '#d99aa0', '#cf9b3d'],
    tall: 0.4,
  },
};

function paintWall(sheet: Sheet, i: number, wall: BackWall) {
  const { wall: ground, shelf, goods, tall } = STOCK[wall];
  const base = rgb(ground),
    board = rgb(shelf),
    colours = goods.map(rgb);
  const rows = wall === 'books' ? 5 : wall === 'post' ? 5 : 4;
  const across = wall === 'books' ? 46 : wall === 'post' ? 12 : wall === 'tearooms' ? 15 : 17;
  const rect = wallAt(i);
  const colour = (u: number, v: number): Rgb => {
    // A dado below, then shelves up to the picture rail.
    if (v < 0.26) {
      const seam = (u * 12) % 1 < 0.05;
      return mix(board, [0, 0, 0], seam ? 0.45 : 0.12);
    }
    if (v > 0.95) return mix(base, [255, 255, 255], 0.15);
    const level = ((v - 0.26) / 0.69) * rows;
    const row = Math.floor(level),
      up = level - row;
    if (wall === 'post') {
      // Pigeonholes, a letter or two in each.
      const cell = (u * across) % 1;
      if (up < 0.1 || cell < 0.09) return board;
      const k = row * 97 + Math.floor(u * across);
      const full = 0.25 + 0.5 * chance(k, 3);
      return up < full && cell > 0.2 && cell < 0.86
        ? mix(
            colours[Math.floor(chance(k, 4) * colours.length)],
            [0, 0, 0],
            up % 0.13 < 0.03 ? 0.3 : 0
          )
        : mix(board, [0, 0, 0], 0.55);
    }
    if (up < 0.1) return board;
    const k = row * 89 + Math.floor(u * across);
    const cell = (u * across) % 1;
    const high = tall * (0.62 + 0.38 * chance(k, i + 1));
    const half = wall === 'books' ? 0.46 : 0.3 + 0.12 * chance(k, i + 9);
    const roundness = wall === 'books' || wall === 'provisions' ? 0 : 0.35;
    const edge = half * (1 - roundness * Math.max(0, (up - 0.1) / high - 0.3) ** 2 * 2);
    if (up - 0.1 < high && Math.abs(cell - 0.5) < edge) {
      const c = colours[Math.floor(chance(k, i + 20) * colours.length)];
      const side = 1 - 0.35 * Math.abs(cell - 0.5) * 2;
      const label =
        wall !== 'baker' && wall !== 'butcher' && Math.abs((up - 0.1) / high - 0.55) < 0.12;
      return label ? mix(c, [240, 226, 190], 0.6) : [c[0] * side, c[1] * side, c[2] * side];
    }
    return mix(base, [0, 0, 0], 0.26 + 0.2 * up);
  };
  const lamp = (u: number, v: number) => {
    const from = Math.min(
      Math.hypot(u - 0.27, (v - 0.86) * 0.6),
      Math.hypot(u - 0.76, (v - 0.86) * 0.6)
    );
    return Math.max(0.3, 1.25 - from * 1.9);
  };
  sheet.fill(rect, colour, lamp);
}

function paintPrint(): Sheet {
  const sheet = new Sheet();
  NAMES.forEach((name, i) => {
    const [hex, glow] = SWATCHES[name];
    const c = rgb(hex);
    sheet.fill(
      [(i % 16) * CHIP, Math.floor(i / 16) * CHIP, CHIP, CHIP],
      () => c,
      () => glow
    );
  });
  PANES.forEach((pane, i) => {
    if (pane === 'lamp' || pane === 'half' || pane === 'net' || pane === 'fire')
      paintLived(sheet, i, pane);
    else paintPane(sheet, i, pane);
  });
  WALLS.forEach((wall, i) => paintWall(sheet, i, wall));
  if (END_SQUARE)
    for (const kind of BAKED)
      sheet.fill(
        loafAt(kind),
        (u, v) => crust(kind, u * 2 - 1, v * 2 - 1),
        () => 0.7
      );
  if (GROCER_PRINT) paintGrocer(sheet);
  return sheet;
}

/** Both sheets, painted once for the two of them. */
export function squarePrint() {
  let painted: Sheet | undefined;
  const texture = (side: 'day' | 'night') =>
    getTexture(`square-print-${side}-v${END_SQUARE ? 2 : 1}${GROCER_PRINT ? '-named' : ''}`, () => {
      painted ??= paintPrint();
      const t = new THREE.DataTexture(painted[side], WIDTH, HEIGHT, THREE.RGBAFormat);
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    });
  return { day: texture('day'), night: texture('night') };
}
