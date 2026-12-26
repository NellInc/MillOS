/**
 * The rooms behind the village's windows, drawn in code (ART F3).
 *
 * Each room is two flat pictures: what stands against its far wall, and what
 * stands in the middle of the floor or hangs from the ceiling. The window shader
 * (`villageRooms.ts`) sets them at their own depths, so the table slides across
 * the dresser as somebody walks past. Measures are metres from the room's left
 * end, seen from the street, and from its floor. Nothing here is a file: the
 * pictures are drawn once, by a startup worker (`utils/startupTextureRecipes.ts`), so
 * keep React, materials and stores out of this file. Where the worker could not, they
 * are drawn when the first such window is built.
 */
import * as THREE from 'three';
import { getTexture } from '../../utils/textureGenerator';

export type RoomKind =
  | 'classroom'
  | 'mapRoom'
  | 'council'
  | 'records'
  | 'kitchen'
  | 'parlour'
  | 'bedroom'
  | 'bar';

/** In the order of the picture sheet's layers: two to a room, far wall first. */
export const ROOM_KINDS: readonly RoomKind[] = [
  'classroom',
  'mapRoom',
  'council',
  'records',
  'kitchen',
  'parlour',
  'bedroom',
  'bar',
];

export interface RoomLook {
  /** Metres the picture was drawn for; a room of another width stretches it a little. */
  width: number;
  height: number;
  floor: string;
  ceiling: string;
  /** Lamps, as x and y on the middle picture, then x and y on the far wall. y 0: none. */
  lamps: readonly [number, number, number, number];
}

export const ROOM_LOOKS: Record<RoomKind, RoomLook> = {
  classroom: {
    width: 4,
    height: 3.4,
    floor: '#9a7550',
    ceiling: '#efe9d8',
    lamps: [1, 2.42, 3, 2.42],
  },
  mapRoom: {
    width: 4,
    height: 3.4,
    floor: '#9a7550',
    ceiling: '#efe9d8',
    lamps: [1, 2.42, 3, 2.42],
  },
  council: {
    width: 3.6,
    height: 3.8,
    floor: '#6f4a30',
    ceiling: '#efe6d0',
    lamps: [1.3, 3.36, 2.3, 3.36],
  },
  records: {
    width: 3.6,
    height: 3.8,
    floor: '#6f4a30',
    ceiling: '#efe6d0',
    lamps: [0.92, 1.16, 2.4, 2.75],
  },
  kitchen: {
    width: 3.6,
    height: 2.5,
    floor: '#a4714f',
    ceiling: '#efe5cb',
    lamps: [1.75, 1.92, 1.75, 1.92],
  },
  parlour: {
    width: 3.6,
    height: 2.5,
    floor: '#7f3f38',
    ceiling: '#f0e8d6',
    lamps: [0.5, 1.5, 0.5, 1.5],
  },
  bedroom: {
    width: 3.6,
    height: 2.5,
    floor: '#a08462',
    ceiling: '#f2ebdc',
    lamps: [0.36, 1.06, 0.36, 1.06],
  },
  bar: {
    width: 3.6,
    height: 2.5,
    floor: '#5f4029',
    ceiling: '#d9c496',
    lamps: [0.95, 1.84, 2.65, 1.84],
  },
};

type Point = readonly [number, number];
type Fade = 'up' | 'down' | 'left' | 'right';
export interface RoomShape {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
  alpha: number;
  /** The colour runs out to nothing this way, between two points of the picture. */
  fade?: readonly [number, number, number, number];
}

export const ROOM_PICTURE = { width: 512, height: 384 } as const;

/** Always the same number for the same place, 0 to 1. */
function chance(a: number, b = 0): number {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** A picture as a list of shapes, in metres going in and pixels coming out. */
export class RoomPicture {
  readonly shapes: RoomShape[] = [];
  constructor(
    readonly width: number,
    readonly height: number
  ) {}
  private at([x, y]: Point): string {
    return `${((x / this.width) * ROOM_PICTURE.width).toFixed(1)} ${(
      (1 - y / this.height) *
      ROOM_PICTURE.height
    ).toFixed(1)}`;
  }
  poly(points: readonly Point[], fill: string, alpha = 1): this {
    this.shapes.push({ d: `M${points.map((p) => this.at(p)).join('L')}Z`, fill, alpha });
    return this;
  }
  /** Left edge, bottom edge, width, height. */
  rect(x: number, y: number, w: number, h: number, fill: string, alpha = 1): this {
    return this.poly(
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
      fill,
      alpha
    );
  }
  shade(x: number, y: number, w: number, h: number, to: Fade, alpha: number, fill = '#120c08') {
    this.rect(x, y, w, h, fill, alpha);
    const sx = ROOM_PICTURE.width / this.width;
    const sy = ROOM_PICTURE.height / this.height;
    const [l, r] = [x * sx, (x + w) * sx];
    const [low, high] = [(this.height - y) * sy, (this.height - y - h) * sy];
    this.shapes[this.shapes.length - 1].fade =
      to === 'up'
        ? [0, low, 0, high]
        : to === 'down'
          ? [0, high, 0, low]
          : to === 'left'
            ? [r, 0, l, 0]
            : [l, 0, r, 0];
    return this;
  }
  oval(cx: number, cy: number, rx: number, ry: number, fill: string, alpha = 1): this {
    return this.poly(
      Array.from({ length: 28 }, (_, i): Point => {
        const a = (i / 28) * Math.PI * 2;
        return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
      }),
      fill,
      alpha
    );
  }
  line(points: readonly Point[], metres: number, stroke: string, alpha = 1): this {
    this.shapes.push({
      d: `M${points.map((p) => this.at(p)).join('L')}`,
      stroke,
      width: (metres / this.height) * ROOM_PICTURE.height,
      alpha,
    });
    return this;
  }
  /** A framed panel: its edge, its face, and a lit and a shaded side. */
  panel(x: number, y: number, w: number, h: number, face: string, edge: string, rim = 0.04) {
    return this.rect(x, y, w, h, edge)
      .rect(x + rim, y + rim, w - 2 * rim, h - 2 * rim, face)
      .rect(x + rim, y + h - rim - 0.018, w - 2 * rim, 0.018, '#1a120b', 0.35)
      .rect(x, y + h - 0.012, w, 0.012, '#fff6e0', 0.35);
  }
}

const OAK = '#8a5d36';
const DARK_OAK = '#4d3220';
const BRASS = '#c79a45';

function wallOf(p: RoomPicture, upper: string, lower: string, dado: number, rail: string) {
  p.rect(0, 0, p.width, p.height, upper);
  p.rect(0, 0, p.width, dado, lower);
  p.rect(0, dado, p.width, 0.06, rail);
  p.rect(0, 0, p.width, 0.16, rail);
  p.shade(0, p.height - 0.6, p.width, 0.6, 'down', 0.22);
}

function books(p: RoomPicture, x: number, y: number, w: number, tall: number, seed: number) {
  const spines = ['#9c3b30', '#2f5a4a', '#c39a4c', '#33506e', '#6f4527', '#d8c7a0', '#7a2f43'];
  let at = x;
  for (let i = 0; at < x + w - 0.03; i++) {
    const thick = 0.035 + chance(seed, i) * 0.035;
    if (chance(seed + 3, i) > 0.12) {
      const h = tall * (0.74 + chance(seed + 1, i) * 0.24);
      const wide = Math.min(thick, x + w - at) - 0.005;
      p.rect(at, y, wide, h, spines[Math.floor(chance(seed + 2, i) * spines.length)]);
      p.rect(at, y + h * 0.72, wide, 0.014, '#ead9a8', 0.75);
      p.rect(at, y, wide * 0.25, h, '#fff', 0.12);
    }
    at += thick;
  }
}

/** Shelves with their back in shadow; `fill` puts something on each. */
function shelves(
  p: RoomPicture,
  box: readonly [number, number, number, number],
  count: number,
  wood: string,
  fill: (y: number, clear: number, row: number) => void
) {
  const [x, y, w, h] = box;
  p.shade(x + w, y, 0.16, h, 'right', 0.35);
  p.rect(x, y, w, h, wood).rect(x + 0.04, y + 0.04, w - 0.08, h - 0.08, '#2b1c12');
  const pitch = (h - 0.04) / count;
  for (let i = 0; i < count; i++) {
    const floor = y + 0.04 + i * pitch;
    p.shade(x + 0.04, floor, w - 0.08, pitch, 'down', 0.4);
    fill(floor, pitch - 0.04, i);
    p.rect(x + 0.02, floor + pitch - 0.04, w - 0.04, 0.04, wood);
  }
  p.rect(x - 0.03, y + h, w + 0.06, 0.06, wood).rect(
    x - 0.03,
    y + h + 0.045,
    w + 0.06,
    0.015,
    '#fff',
    0.2
  );
}

function clock(p: RoomPicture, x: number, y: number, r: number) {
  p.oval(x + 0.02, y - 0.03, r * 1.2, r * 1.2, '#1a120b', 0.3);
  p.oval(x, y, r * 1.18, r * 1.18, DARK_OAK).oval(x, y, r * 0.96, r * 0.96, '#f6f0dc');
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    p.line(
      [
        [x + Math.sin(a) * r * 0.72, y + Math.cos(a) * r * 0.72],
        [x + Math.sin(a) * r * 0.86, y + Math.cos(a) * r * 0.86],
      ],
      0.014,
      '#2a2420'
    );
  }
  p.line(
    [
      [x - r * 0.35, y + r * 0.35],
      [x, y],
      [x + r * 0.1, y + r * 0.66],
    ],
    0.022,
    '#2a2420'
  );
}

function pendant(p: RoomPicture, x: number, y: number, r: number, shade: string) {
  p.line(
    [
      [x, y + r * 0.7],
      [x, p.height],
    ],
    0.018,
    '#2c2620'
  );
  p.oval(x, y - r * 0.12, r * 0.42, r * 0.36, '#fff3cf');
  p.poly(
    [
      [x - r, y],
      [x - r * 0.82, y + r * 0.34],
      [x - r * 0.24, y + r * 0.7],
      [x + r * 0.24, y + r * 0.7],
      [x + r * 0.82, y + r * 0.34],
      [x + r, y],
    ],
    shade
  );
  p.poly(
    [
      [x - r * 0.72, y + r * 0.3],
      [x - r * 0.24, y + r * 0.66],
      [x - r * 0.1, y + r * 0.66],
      [x - r * 0.4, y + r * 0.1],
    ],
    '#ffffff',
    0.25
  );
}

function globe(p: RoomPicture, x: number, y: number, r: number) {
  p.rect(x - r * 0.55, y, r * 1.1, 0.03, DARK_OAK).rect(x - 0.015, y, 0.03, r * 0.5, DARK_OAK);
  const cy = y + r * 1.5;
  p.oval(x, cy, r * 1.12, r * 1.12, BRASS).oval(x, cy, r, r, '#3f7fa3');
  p.poly(
    [
      [x - r * 0.7, cy + r * 0.5],
      [x - r * 0.1, cy + r * 0.75],
      [x, cy + r * 0.2],
      [x - r * 0.5, cy - r * 0.1],
    ],
    '#c9b36a'
  );
  p.poly(
    [
      [x + r * 0.1, cy + r * 0.4],
      [x + r * 0.7, cy + r * 0.35],
      [x + r * 0.55, cy - r * 0.5],
      [x + r * 0.2, cy - r * 0.3],
    ],
    '#7fa05a'
  );
  p.oval(x - r * 0.35, cy + r * 0.4, r * 0.28, r * 0.2, '#ffffff', 0.35);
}

/** A chair seen from behind or in front: two posts, rails, and a seat on legs. */
function chair(p: RoomPicture, x: number, back: number, wood: string, pad?: string) {
  p.rect(x - 0.2, 0, 0.045, back, wood).rect(x + 0.155, 0, 0.045, back, wood);
  if (pad)
    p.rect(x - 0.17, 0.62, 0.34, back - 0.68, pad).rect(
      x - 0.17,
      back - 0.12,
      0.34,
      0.03,
      '#fff',
      0.18
    );
  else for (let y = 0.6; y < back; y += 0.14) p.rect(x - 0.17, y, 0.34, 0.055, wood);
  p.rect(x - 0.22, 0.42, 0.44, 0.06, wood);
}

function table(p: RoomPicture, x: number, w: number, top: number, wood: string, dark: string) {
  for (const leg of [x + 0.06, x + w - 0.13]) p.rect(leg, 0, 0.07, top, dark);
  p.rect(x + 0.05, top - 0.15, w - 0.1, 0.12, dark).rect(x, top - 0.045, w, 0.045, wood);
  p.rect(x, top - 0.012, w, 0.012, '#fff', 0.3);
}

function flowers(p: RoomPicture, x: number, y: number, r: number, bloom: string, seed: number) {
  for (let i = 0; i < 16; i++) {
    const a = chance(seed, i) * Math.PI * 2;
    const d = Math.sqrt(chance(seed + 1, i)) * r;
    const [cx, cy] = [x + Math.cos(a) * d, y + r * 0.7 + Math.sin(a) * d * 0.75];
    p.oval(cx, cy, r * 0.3, r * 0.26, i % 3 ? '#4f7a45' : '#365c35');
    if (i % 2) p.oval(cx + 0.01, cy + 0.015, r * 0.2, r * 0.19, i % 4 === 1 ? bloom : '#f3e6c6');
  }
}

/** Pale chalk that looks written, line by line. */
function chalk(p: RoomPicture, x: number, y: number, w: number, seed: number) {
  let at = x;
  for (let word = 0; at < x + w - 0.08; word++) {
    const end = Math.min(x + w, at + 0.12 + chance(seed, word) * 0.2);
    const points: Point[] = [];
    for (let i = 0; at + i * 0.022 < end; i++)
      points.push([at + i * 0.022, y + (chance(seed + word, i) - 0.4) * 0.05]);
    if (points.length > 1) p.line(points, 0.014, '#eef0e6', 0.85);
    at = end + 0.06;
  }
}

const SCHOOL_WALL = (p: RoomPicture) => wallOf(p, '#eee3c4', '#86a48c', 1.12, '#c9b88f');

const DRAW: Record<RoomKind, readonly [(p: RoomPicture) => void, (p: RoomPicture) => void]> = {
  classroom: [
    (p) => {
      SCHOOL_WALL(p);
      // The alphabet, one card to a letter.
      const inks = ['#b8453a', '#2f6a8a', '#c99433', '#48784a'];
      for (let i = 0; i < 13; i++) {
        p.rect(0.32 + i * 0.26, 2.62, 0.21, 0.26, '#fbf6e6');
        p.oval(0.425 + i * 0.26, 2.73 + (i % 2) * 0.03, 0.055, 0.05, inks[i % 4]);
      }
      p.shade(0.78, 1.14, 2.4, 0.18, 'down', 0.4);
      p.rect(0.74, 1.3, 2.4, 1.22, OAK).rect(0.8, 1.36, 2.28, 1.1, '#26352f');
      p.oval(1.5, 1.8, 0.7, 0.35, '#51635b', 0.35).oval(2.5, 2.1, 0.5, 0.25, '#51635b', 0.3);
      // A B C, a sum, and a windmill for the drawing lesson.
      const pen = (points: readonly Point[]) => p.line(points, 0.026, '#f4f5ec');
      pen([
        [0.95, 2.12],
        [1.04, 2.36],
        [1.13, 2.12],
      ]);
      pen([
        [0.99, 2.2],
        [1.09, 2.2],
      ]);
      pen([
        [1.24, 2.12],
        [1.24, 2.36],
        [1.36, 2.32],
        [1.26, 2.25],
        [1.38, 2.18],
        [1.24, 2.12],
      ]);
      pen([
        [1.64, 2.33],
        [1.52, 2.34],
        [1.48, 2.23],
        [1.53, 2.13],
        [1.65, 2.14],
      ]);
      for (let i = 0; i < 4; i++) chalk(p, 0.95, 1.94 - i * 0.13, 1.0 - (i % 2) * 0.2, 11 + i);
      pen([
        [2.4, 1.46],
        [2.47, 1.92],
        [2.65, 1.92],
        [2.72, 1.46],
        [2.4, 1.46],
      ]);
      pen([
        [2.28, 1.7],
        [2.84, 2.2],
      ]);
      pen([
        [2.31, 2.2],
        [2.81, 1.7],
      ]);
      p.rect(0.74, 1.24, 2.4, 0.06, OAK).rect(1.2, 1.3, 0.14, 0.03, '#fff');
      clock(p, 3.52, 2.28, 0.19);
      shelves(p, [3.24, 0, 0.7, 1.34], 3, OAK, (y, clear, row) =>
        books(p, 3.3, y, 0.58, clear * 0.9, 20 + row)
      );
      globe(p, 3.58, 1.4, 0.17);
      p.rect(0.12, 0, 0.5, 1.6, '#a77a49')
        .rect(0.17, 0.06, 0.4, 1.48, '#b98a55')
        .rect(0.36, 0.06, 0.02, 1.48, DARK_OAK);
    },
    (p) => {
      table(p, 1.2, 1.5, 0.82, '#b07a45', DARK_OAK);
      chair(p, 0.7, 1.12, OAK);
      p.rect(1.32, 0.82, 0.3, 0.05, '#9c3b30')
        .rect(1.34, 0.87, 0.27, 0.045, '#33506e')
        .rect(1.31, 0.915, 0.29, 0.05, '#c39a4c');
      p.oval(1.86, 0.87, 0.05, 0.05, '#b5302a');
      p.rect(2.3, 0.82, 0.13, 0.17, '#f3ead0')
        .line(
          [
            [2.33, 0.97],
            [2.29, 1.16],
          ],
          0.018,
          '#b8453a'
        )
        .line(
          [
            [2.38, 0.97],
            [2.41, 1.18],
          ],
          0.018,
          '#2f6a8a'
        );
      pendant(p, 1, 2.45, 0.24, '#2f5a4a');
      pendant(p, 3, 2.45, 0.24, '#2f5a4a');
    },
  ],
  mapRoom: [
    (p) => {
      SCHOOL_WALL(p);
      p.shade(0.5, 1.12, 2.2, 0.2, 'down', 0.35);
      p.rect(0.46, 2.6, 2.28, 0.07, DARK_OAK).rect(0.46, 1.24, 2.28, 0.06, DARK_OAK);
      p.rect(0.52, 1.3, 2.16, 1.3, '#f3ead0').rect(0.58, 1.36, 2.04, 1.18, '#7fb0c6');
      const land = (points: readonly Point[], fill: string) => p.poly(points, fill);
      land(
        [
          [0.68, 2.36],
          [1.0, 2.44],
          [1.16, 2.28],
          [1.02, 2.04],
          [0.9, 1.96],
          [0.82, 2.12],
        ],
        '#d98a76'
      );
      land(
        [
          [0.98, 1.92],
          [1.16, 1.86],
          [1.12, 1.6],
          [1.02, 1.42],
          [0.96, 1.66],
        ],
        '#8fae62'
      );
      land(
        [
          [1.5, 2.4],
          [1.78, 2.44],
          [1.8, 2.2],
          [1.6, 2.12],
          [1.48, 2.22],
        ],
        '#8fae62'
      );
      land(
        [
          [1.46, 2.06],
          [1.76, 2.08],
          [1.86, 1.86],
          [1.7, 1.5],
          [1.6, 1.48],
          [1.56, 1.8],
        ],
        '#e2b85a'
      );
      land(
        [
          [1.82, 2.42],
          [2.4, 2.46],
          [2.5, 2.2],
          [2.26, 1.94],
          [2.06, 1.96],
          [1.9, 2.12],
        ],
        '#d98a76'
      );
      land(
        [
          [2.22, 1.68],
          [2.5, 1.7],
          [2.52, 1.5],
          [2.28, 1.48],
        ],
        '#e2b85a'
      );
      for (const x of [1.1, 1.6, 2.1])
        p.line(
          [
            [x, 1.36],
            [x, 2.54],
          ],
          0.008,
          '#ffffff',
          0.45
        );
      p.line(
        [
          [0.58, 1.95],
          [2.62, 1.95],
        ],
        0.008,
        '#ffffff',
        0.45
      );
      // Paintings pegged on a string.
      p.line(
        [
          [2.86, 2.56],
          [3.4, 2.5],
          [3.95, 2.58],
        ],
        0.012,
        '#6b5a42'
      );
      [
        ['#5fa3c9', '#e8b83a'],
        ['#f0dcb0', '#b8453a'],
        ['#9ec27c', '#f4f0e2'],
      ].forEach(([a, b], i) => {
        const x = 2.9 + i * 0.35;
        p.rect(x, 2.16, 0.29, 0.35, '#fcf8ea').rect(x + 0.025, 2.19, 0.24, 0.29, a);
        p.oval(x + 0.145, 2.34, 0.07, 0.08, b).rect(x + 0.025, 2.19, 0.24, 0.07, '#5d8a4c');
      });
      // An upright piano with its music.
      p.shade(3.9, 0, 0.1, 1.25, 'right', 0.3);
      p.rect(2.78, 0, 1.12, 1.28, '#5a3320')
        .rect(2.84, 0.72, 1.0, 0.46, '#6d4129')
        .rect(2.74, 0.6, 1.2, 0.1, '#4a2817');
      p.rect(2.82, 0.66, 1.04, 0.045, '#fbf5e4');
      for (let i = 0; i < 14; i++) p.rect(2.86 + i * 0.072, 0.68, 0.02, 0.03, '#1d1612');
      p.rect(3.16, 0.8, 0.36, 0.26, '#fbf5e4').rect(3.335, 0.8, 0.01, 0.26, '#8d8064');
      p.rect(2.74, 1.28, 1.2, 0.05, '#7b4c30');
      flowers(p, 3.62, 1.34, 0.17, '#d9707c', 5);
      p.rect(3.55, 1.32, 0.14, 0.13, '#3f7fa3');
      shelves(p, [0.1, 0, 0.34, 1.5], 4, OAK, (y, clear, row) =>
        books(p, 0.15, y, 0.24, clear * 0.9, 40 + row)
      );
    },
    (p) => {
      table(p, 0.55, 1.35, 0.8, '#b07a45', DARK_OAK);
      // A bead frame.
      p.rect(0.72, 0.8, 0.6, 0.04, OAK)
        .rect(0.72, 1.24, 0.6, 0.04, OAK)
        .rect(0.72, 0.8, 0.04, 0.48, OAK)
        .rect(1.28, 0.8, 0.04, 0.48, OAK);
      ['#b8453a', '#e2b03a', '#2f6a8a', '#48784a'].forEach((ink, row) => {
        const y = 0.91 + row * 0.09;
        p.line(
          [
            [0.76, y],
            [1.28, y],
          ],
          0.008,
          '#3a3029'
        );
        for (let i = 0; i < 6; i++)
          p.oval(0.81 + i * 0.05 + (i > 2 + (row % 3) ? 0.15 : 0), y, 0.026, 0.036, ink);
      });
      p.rect(1.46, 0.8, 0.26, 0.045, '#9c3b30').rect(1.47, 0.845, 0.24, 0.04, '#d8c7a0');
      chair(p, 2.35, 1.1, OAK);
      pendant(p, 1, 2.45, 0.24, '#2f5a4a');
      pendant(p, 3, 2.45, 0.24, '#2f5a4a');
    },
  ],
  council: [
    (p) => {
      wallOf(p, '#d9cda6', '#7a4e2d', 1.6, '#5c3920');
      for (let i = 0; i < 6; i++)
        for (const [y, h] of [
          [0.24, 0.5],
          [0.82, 0.7],
        ] as const)
          p.panel(0.1 + i * 0.58, y, 0.5, h, '#8d5c36', '#67401f', 0.05);
      // A founder in a gilt frame, between two brass brackets.
      p.shade(1.24, 1.6, 1.2, 0.14, 'down', 0.4);
      p.rect(1.2, 1.74, 1.2, 1.5, '#a87a2e')
        .rect(1.24, 1.78, 1.12, 1.42, '#dcb45c')
        .rect(1.31, 1.85, 0.98, 1.28, '#2c3a32');
      p.oval(1.8, 2.3, 0.5, 0.6, '#48594a', 0.8);
      p.poly(
        [
          [1.36, 1.85],
          [1.44, 2.2],
          [1.66, 2.4],
          [1.94, 2.4],
          [2.16, 2.2],
          [2.24, 1.85],
        ],
        '#1d2026'
      );
      p.poly(
        [
          [1.7, 2.4],
          [1.8, 2.12],
          [1.9, 2.4],
        ],
        '#efe7d2'
      ).oval(1.8, 2.62, 0.14, 0.19, '#d3a483');
      // His beard and his eyes, so the face reads across a street.
      p.poly(
        [
          [1.67, 2.6],
          [1.72, 2.4],
          [1.8, 2.3],
          [1.88, 2.4],
          [1.93, 2.6],
          [1.86, 2.55],
          [1.74, 2.55],
        ],
        '#8d8474'
      )
        .oval(1.75, 2.67, 0.018, 0.018, '#2a2019')
        .oval(1.85, 2.67, 0.018, 0.018, '#2a2019');
      p.poly(
        [
          [1.66, 2.66],
          [1.7, 2.84],
          [1.9, 2.84],
          [1.94, 2.66],
          [1.88, 2.76],
          [1.72, 2.76],
        ],
        '#5d4b3c'
      );
      p.line(
        [
          [1.56, 2.32],
          [1.8, 2.04],
          [2.04, 2.32],
        ],
        0.035,
        '#e0b34a'
      ).oval(1.8, 2.02, 0.05, 0.05, '#e0b34a');
      for (const x of [0.32, 2.72]) {
        p.rect(x, 1.72, 0.56, 1.3, x < 1 ? '#27517a' : '#8a2f2c')
          .rect(x, 1.72, 0.56, 0.07, BRASS)
          .rect(x - 0.03, 3.0, 0.62, 0.05, BRASS);
        // The mill's wheat, and the river.
        for (let i = -2; i <= 2; i++)
          p.line(
            [
              [x + 0.28, 1.98],
              [x + 0.28 + i * 0.07, 2.6],
            ],
            0.026,
            '#e6c057'
          );
        for (let i = -2; i <= 2; i++) p.oval(x + 0.28 + i * 0.075, 2.66, 0.035, 0.1, '#f0d27a');
        p.rect(x + 0.16, 2.2, 0.24, 0.05, '#f6efd8');
      }
      // The chairman's seat.
      p.rect(1.46, 0, 0.68, 1.5, '#4a2c18')
        .rect(1.53, 0.55, 0.54, 0.85, '#8d2f2b')
        .poly(
          [
            [1.46, 1.5],
            [1.8, 1.72],
            [2.14, 1.5],
          ],
          '#4a2c18'
        );
    },
    (p) => {
      for (const x of [0.62, 1.42, 2.22, 3.02]) chair(p, x, 1.24, '#4a2c18', '#8d2f2b');
      table(p, 0.25, 3.1, 0.82, '#7b4a28', '#3f2616');
      p.rect(0.5, 0.815, 2.6, 0.015, '#2f5a4a');
      for (const x of [0.8, 1.7, 2.6]) p.rect(x, 0.83, 0.26, 0.02, '#fbf6e6');
      p.rect(2.2, 0.83, 0.1, 0.2, '#dcebea', 0.8).oval(2.25, 1.04, 0.035, 0.03, '#eef6f4');
      // Three globes on a brass arm, above the frame.
      p.line(
        [
          [1.8, 3.46],
          [1.8, 3.8],
        ],
        0.03,
        BRASS
      ).line(
        [
          [1.3, 3.48],
          [2.3, 3.48],
        ],
        0.035,
        BRASS
      );
      for (const x of [1.3, 1.8, 2.3])
        p.oval(x, 3.35, 0.11, 0.12, '#fff2cc').rect(x - 0.045, 3.45, 0.09, 0.04, BRASS);
    },
  ],
  records: [
    (p) => {
      wallOf(p, '#cfd4bd', '#cfd4bd', 0.1, '#5c3920');
      const board = '#80532f';
      for (const [x, w, seed] of [
        [0.08, 1.12, 1],
        [1.24, 1.12, 9],
        [2.4, 1.12, 17],
      ] as const)
        shelves(p, [x, 0, w, 3.05], 6, board, (y, clear, row) => {
          if ((seed + row) % 5 === 3) {
            // Rolled plans and a deed box.
            for (let i = 0; i < 5; i++)
              p.oval(x + 0.13 + i * 0.09, y + 0.05, 0.045, 0.05, '#efe3c2').oval(
                x + 0.13 + i * 0.09,
                y + 0.05,
                0.018,
                0.02,
                '#8d7a58'
              );
            p.rect(x + w - 0.48, y, 0.38, clear * 0.62, '#2f3a40').rect(
              x + w - 0.33,
              y + clear * 0.3,
              0.08,
              0.05,
              BRASS
            );
          } else books(p, x + 0.06, y, w - 0.12, clear * 0.94, seed + row * 2);
        });
      // The library ladder on its rail.
      p.line(
        [
          [0.1, 2.62],
          [3.5, 2.62],
        ],
        0.03,
        BRASS
      );
      p.line(
        [
          [1.52, 0],
          [1.66, 2.66],
        ],
        0.05,
        '#c08a4e'
      ).line(
        [
          [1.92, 0],
          [2.0, 2.66],
        ],
        0.05,
        '#c08a4e'
      );
      for (let i = 1; i < 9; i++)
        p.line(
          [
            [1.52 + i * 0.0155, i * 0.29],
            [1.92 + i * 0.009, i * 0.29],
          ],
          0.035,
          '#d09a5a'
        );
    },
    (p) => {
      table(p, 0.35, 1.9, 0.82, '#8a552e', '#472a18');
      p.rect(0.45, 0.3, 0.5, 0.4, '#5d3820').rect(0.66, 0.5, 0.08, 0.025, BRASS);
      // The clerk's green lamp.
      p.rect(0.82, 0.82, 0.2, 0.03, BRASS).rect(0.905, 0.84, 0.028, 0.32, BRASS);
      p.poly(
        [
          [0.68, 1.12],
          [0.76, 1.27],
          [1.08, 1.27],
          [1.16, 1.12],
        ],
        '#2d7a55'
      ).rect(0.7, 1.1, 0.44, 0.025, '#fff2c4');
      // A typewriter with a sheet in it.
      p.poly(
        [
          [1.36, 0.82],
          [1.42, 1.02],
          [1.74, 1.02],
          [1.8, 0.82],
        ],
        '#23282b'
      )
        .rect(1.45, 1.0, 0.26, 0.24, '#fbf6e6')
        .rect(1.38, 1.02, 0.4, 0.04, '#3a4145');
      p.rect(1.92, 0.82, 0.22, 0.05, '#9c3b30').rect(1.93, 0.87, 0.2, 0.045, '#33506e');
      chair(p, 2.75, 1.16, '#4a2c18', '#2f5a4a');
      p.line(
        [
          [2.4, 2.86],
          [2.4, 3.8],
        ],
        0.022,
        BRASS
      )
        .oval(2.4, 2.74, 0.16, 0.16, '#fff2cc')
        .rect(2.34, 2.88, 0.12, 0.05, BRASS);
    },
  ],
  kitchen: [
    (p) => {
      wallOf(p, '#f0dcab', '#dcc48f', 0.9, '#a98757');
      for (let i = 0; i < 4; i++) p.rect(0.2 + i * 1.0, 2.36, 0.16, 0.14, '#6d4a2c');
      // The dresser and its blue plates.
      p.shade(1.86, 0, 0.14, 2.0, 'right', 0.3);
      p.rect(0.22, 0, 1.64, 0.92, '#7f9c8c').rect(0.18, 0.9, 1.72, 0.06, '#b98a55');
      for (let i = 0; i < 3; i++) {
        p.panel(0.28 + i * 0.52, 0.62, 0.48, 0.22, '#90ac9b', '#6c8878', 0.02).oval(
          0.52 + i * 0.52,
          0.73,
          0.03,
          0.025,
          BRASS
        );
        p.panel(0.28 + i * 0.52, 0.08, 0.48, 0.5, '#90ac9b', '#6c8878', 0.04);
      }
      p.rect(0.28, 0.96, 1.52, 1.12, '#5f7d6d').rect(0.22, 2.06, 1.64, 0.07, '#90ac9b');
      for (const [row, y] of [0.98, 1.36, 1.72].entries()) {
        p.rect(0.26, y - 0.03, 1.56, 0.04, '#a5bfae');
        if (row)
          for (let i = 0; i < 5; i++) {
            const [x, cy] = [0.44 + i * 0.3, y + 0.155];
            p.oval(x, cy, 0.128, 0.14, '#f8f5ec')
              .oval(x, cy, 0.105, 0.115, '#3f6fa6')
              .oval(x, cy, 0.08, 0.088, '#f8f5ec')
              .oval(x, cy, 0.03, 0.035, '#3f6fa6');
          }
        else {
          for (let i = 0; i < 4; i++)
            p.rect(0.36 + i * 0.13, y, 0.09, 0.1, i % 2 ? '#c4603f' : '#f3ead0');
          p.oval(1.12, y + 0.1, 0.14, 0.1, '#c98a45')
            .rect(1.4, y, 0.12, 0.2, '#efe3c2')
            .rect(1.58, y, 0.14, 0.24, '#8a4a36');
        }
      }
      // A black range under its shelf.
      p.rect(2.16, 0, 1.3, 1.62, '#b9674c').rect(2.26, 0, 1.1, 1.28, '#3a2a22');
      for (let r = 0; r < 9; r++) p.rect(2.16, r * 0.18, 1.3, 0.012, '#8c4a36', 0.8);
      p.rect(2.3, 0, 1.02, 0.84, '#262a2d')
        .rect(2.3, 0.82, 1.02, 0.05, '#4a5156')
        .panel(2.38, 0.3, 0.4, 0.4, '#33393d', '#50585d', 0.03);
      p.rect(2.9, 0.34, 0.34, 0.3, '#e0762c').rect(2.9, 0.34, 0.34, 0.1, '#ffd27a');
      for (let i = 0; i < 4; i++) p.rect(2.93 + i * 0.085, 0.34, 0.02, 0.3, '#1b1d1f');
      p.oval(2.62, 0.98, 0.14, 0.12, '#c4713a')
        .rect(2.56, 1.08, 0.12, 0.03, '#8a4a22')
        .line(
          [
            [2.52, 1.08],
            [2.62, 1.22],
            [2.72, 1.08],
          ],
          0.02,
          '#8a4a22'
        )
        .line(
          [
            [2.74, 0.98],
            [2.85, 1.08],
          ],
          0.03,
          '#c4713a'
        );
      p.rect(2.08, 1.6, 1.46, 0.07, '#8a5d36');
      for (let i = 0; i < 5; i++)
        p.rect(
          2.2 + i * 0.26,
          1.67,
          0.14,
          0.17 + (i % 2) * 0.05,
          ['#f3ead0', '#3f6fa6', '#c4603f', '#f3ead0', '#7f9c8c'][i]
        );
      for (const [i, r] of [0.11, 0.09, 0.075].entries())
        p.oval(2.42 + i * 0.36, 2.06, r, r, '#c4713a')
          .oval(2.4 + i * 0.36, 2.09, r * 0.5, r * 0.4, '#eaa06a', 0.7)
          .line(
            [
              [2.42 + i * 0.36, 2.06 + r],
              [2.42 + i * 0.36, 2.28],
            ],
            0.022,
            '#8a4a22'
          );
    },
    (p) => {
      chair(p, 0.85, 1.08, '#a06c3c');
      chair(p, 2.7, 1.08, '#a06c3c');
      table(p, 0.95, 1.65, 0.8, '#c08a4e', '#6d4626');
      // A checked cloth over the end of it.
      p.rect(1.2, 0.62, 1.1, 0.19, '#f7f1e2');
      for (let i = 0; i < 9; i++) p.rect(1.2 + i * 0.124, 0.62, 0.062, 0.19, '#b8453a', 0.55);
      for (const y of [0.64, 0.72]) p.rect(1.2, y, 1.1, 0.04, '#b8453a', 0.45);
      p.poly(
        [
          [1.5, 0.8],
          [1.46, 0.92],
          [1.52, 1.04],
          [1.66, 1.04],
          [1.72, 0.92],
          [1.68, 0.8],
        ],
        '#f3f0e6'
      ).rect(1.48, 0.9, 0.22, 0.025, '#3f6fa6');
      flowers(p, 1.59, 1.02, 0.17, '#e2a52e', 3);
      p.oval(2.12, 0.86, 0.17, 0.085, '#b8752f')
        .line(
          [
            [2.04, 0.9],
            [2.1, 0.94],
          ],
          0.012,
          '#f0cf96'
        )
        .line(
          [
            [2.13, 0.9],
            [2.19, 0.94],
          ],
          0.012,
          '#f0cf96'
        );
      pendant(p, 1.75, 1.95, 0.2, '#f1ead6');
    },
  ],
  parlour: [
    (p) => {
      wallOf(p, '#d8c3b4', '#d8c3b4', 0.1, '#f1ead6');
      for (let i = 0; i < 18; i++) p.rect(0.05 + i * 0.2, 0.16, 0.05, 2.1, '#c7a898', 0.7);
      p.rect(0, 2.22, 3.6, 0.05, '#f1ead6');
      // The fireplace, with a fire laid.
      p.rect(1.02, 0, 1.44, 1.14, '#efe6d2')
        .rect(1.22, 0, 1.04, 0.92, '#a34e3b')
        .rect(1.36, 0, 0.76, 0.76, '#1f1815');
      p.rect(1.42, 0.1, 0.64, 0.1, '#33302e')
        .oval(1.62, 0.26, 0.14, 0.1, '#f08a2c')
        .oval(1.82, 0.28, 0.16, 0.13, '#ffb84a')
        .oval(1.74, 0.24, 0.1, 0.07, '#ffe6a0');
      p.shade(1.02, 0.96, 1.44, 0.14, 'down', 0.4).rect(0.94, 1.1, 1.6, 0.08, '#f7f0df');
      p.rect(1.6, 1.18, 0.28, 0.2, '#6d4129')
        .poly(
          [
            [1.6, 1.38],
            [1.74, 1.48],
            [1.88, 1.38],
          ],
          '#6d4129'
        )
        .oval(1.74, 1.3, 0.075, 0.075, '#f8f2de')
        .line(
          [
            [1.74, 1.34],
            [1.74, 1.3],
            [1.77, 1.29],
          ],
          0.01,
          '#222'
        );
      for (const x of [1.14, 2.34])
        p.rect(x - 0.05, 1.18, 0.1, 0.03, BRASS)
          .rect(x - 0.012, 1.2, 0.024, 0.12, BRASS)
          .rect(x - 0.016, 1.32, 0.032, 0.14, '#fbf6e6');
      // A landscape over the mantel.
      p.rect(1.22, 1.6, 1.04, 0.62, '#b98a35')
        .rect(1.28, 1.66, 0.92, 0.5, '#a9cbd8')
        .poly(
          [
            [1.28, 1.86],
            [1.6, 1.98],
            [1.9, 1.88],
            [2.2, 1.96],
            [2.2, 1.66],
            [1.28, 1.66],
          ],
          '#6d9156'
        )
        .poly(
          [
            [1.5, 1.66],
            [1.74, 1.84],
            [1.86, 1.84],
            [1.8, 1.66],
          ],
          '#cfe3e6'
        )
        .oval(2.04, 1.92, 0.08, 0.1, '#3f6238');
      shelves(p, [2.72, 0, 0.8, 1.86], 5, '#7b4c30', (y, clear, row) =>
        books(p, 2.78, y, 0.68, clear * 0.9, 60 + row)
      );
      flowers(p, 3.1, 1.96, 0.13, '#e9d9f0', 8);
      p.rect(3.04, 1.92, 0.12, 0.12, '#3f6fa6');
      // The standard lamp.
      p.rect(0.36, 0, 0.28, 0.04, DARK_OAK).rect(0.485, 0, 0.03, 1.36, DARK_OAK);
      p.poly(
        [
          [0.24, 1.32],
          [0.34, 1.68],
          [0.66, 1.68],
          [0.76, 1.32],
        ],
        '#f6d9a0'
      ).rect(0.24, 1.3, 0.52, 0.03, '#b8453a');
    },
    (p) => {
      // A wing chair with its back to the light, and a round table.
      p.poly(
        [
          [2.2, 0.16],
          [2.14, 0.62],
          [2.24, 0.66],
          [2.26, 1.12],
          [2.38, 1.24],
          [2.86, 1.24],
          [2.98, 1.12],
          [3.0, 0.66],
          [3.1, 0.62],
          [3.04, 0.16],
        ],
        '#3f6a5a'
      );
      p.poly(
        [
          [2.36, 0.5],
          [2.38, 1.1],
          [2.86, 1.1],
          [2.88, 0.5],
        ],
        '#558573'
      )
        .rect(2.3, 0.4, 0.64, 0.12, '#6a9a86')
        .rect(2.24, 0, 0.06, 0.16, DARK_OAK)
        .rect(2.94, 0, 0.06, 0.16, DARK_OAK);
      p.poly(
        [
          [2.46, 0.56],
          [2.44, 0.84],
          [2.72, 0.88],
          [2.76, 0.58],
        ],
        '#d9a441'
      );
      p.rect(1.36, 0.66, 0.66, 0.045, '#8a5d36')
        .rect(1.66, 0.06, 0.06, 0.6, DARK_OAK)
        .rect(1.5, 0, 0.38, 0.06, DARK_OAK);
      p.rect(1.42, 0.705, 0.22, 0.035, '#33506e')
        .rect(1.8, 0.705, 0.08, 0.08, '#f8f5ec')
        .line(
          [
            [1.88, 0.76],
            [1.91, 0.74],
          ],
          0.012,
          '#f8f5ec'
        );
    },
  ],
  bedroom: [
    (p) => {
      wallOf(p, '#e4e1cf', '#e4e1cf', 0.1, '#f4eedd');
      for (let i = 0; i < 70; i++) {
        const [x, y] = [
          ((i * 0.37) % 3.6) + (Math.floor(i / 10) % 2) * 0.12,
          0.3 + Math.floor(i / 10) * 0.31,
        ];
        p.oval(x, y, 0.035, 0.035, '#b7727c', 0.6).oval(
          x + 0.04,
          y - 0.03,
          0.025,
          0.015,
          '#7f9c7a',
          0.7
        );
      }
      // A brass bed under a patchwork quilt.
      for (const x of [0.72, 2.18])
        p.rect(x, 0, 0.05, 1.3, BRASS).oval(x + 0.025, 1.34, 0.05, 0.05, '#e6c36a');
      p.rect(0.72, 1.16, 1.5, 0.04, BRASS);
      for (let i = 1; i < 8; i++) p.rect(0.74 + i * 0.183, 0.7, 0.02, 0.48, BRASS);
      p.oval(1.1, 0.8, 0.32, 0.15, '#fbf8ee').oval(1.86, 0.8, 0.32, 0.15, '#fbf8ee');
      const patches = ['#b8534a', '#f0e0b8', '#4f7ba0', '#8fae7a', '#d9a441'];
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 9; c++)
          p.rect(0.68 + c * 0.176, 0.05 + r * 0.17, 0.17, 0.164, patches[(r * 2 + c * 3) % 5]);
      p.rect(1.1, 1.52, 0.76, 0.5, '#8a5d36')
        .rect(1.15, 1.57, 0.66, 0.4, '#e8dcb6')
        .oval(1.36, 1.76, 0.12, 0.14, '#b7727c')
        .oval(1.6, 1.78, 0.13, 0.12, '#7f9c7a');
      p.shade(3.4, 0, 0.12, 2, 'right', 0.3)
        .rect(2.52, 0, 0.92, 2.02, '#8b5a34')
        .rect(2.46, 2.0, 1.04, 0.07, '#6d4425')
        .panel(2.58, 0.24, 0.38, 1.68, '#a26c41', '#7b4c2a')
        .panel(3.0, 0.24, 0.38, 1.68, '#a26c41', '#7b4c2a');
      p.rect(0.12, 0, 0.46, 0.68, '#a26c41')
        .rect(0.1, 0.66, 0.5, 0.04, '#7b4c2a')
        .rect(0.33, 0.7, 0.05, 0.22, '#3f6fa6')
        .poly(
          [
            [0.2, 0.92],
            [0.27, 1.16],
            [0.45, 1.16],
            [0.52, 0.92],
          ],
          '#f8dfa8'
        );
    },
    (p) => {
      table(p, 1.9, 0.9, 0.74, '#b98a55', '#7b4c2a');
      p.oval(2.35, 1.16, 0.2, 0.27, '#8a5d36')
        .oval(2.35, 1.16, 0.165, 0.235, '#c4d6d8')
        .poly(
          [
            [2.24, 1.24],
            [2.36, 1.36],
            [2.42, 1.32],
            [2.26, 1.12],
          ],
          '#fff',
          0.5
        );
      p.rect(2.12, 0.74, 0.46, 0.04, '#8a5d36')
        .oval(2.0, 0.82, 0.08, 0.07, '#f8f5ec')
        .rect(2.66, 0.74, 0.06, 0.13, '#8fb7c9');
    },
  ],
  bar: [
    (p) => {
      wallOf(p, '#d7b878', '#5f3a22', 1.1, '#3f2616');
      shelves(p, [0.3, 1.12, 3.0, 1.12], 3, '#5f3a22', (y, clear, row) => {
        const glass = ['#4f7a45', '#8a4a22', '#c9d8d2', '#b8752f', '#2f4a5a'];
        for (let i = 0; i < 21; i++) {
          if (row === 1 && i > 7 && i < 13) continue;
          const x = 0.38 + i * 0.137;
          const h = clear * (0.62 + chance(row, i) * 0.3);
          const ink = glass[Math.floor(chance(row + 5, i) * 5)];
          p.rect(x, y, 0.075, h * 0.62, ink)
            .rect(x + 0.024, y + h * 0.55, 0.027, h * 0.45, ink)
            .rect(x + 0.01, y + h * 0.12, 0.055, h * 0.24, '#f3e6c0')
            .rect(x + 0.01, y, 0.012, h * 0.55, '#fff', 0.35);
        }
      });
      p.rect(1.42, 1.44, 0.76, 0.52, BRASS)
        .rect(1.46, 1.48, 0.68, 0.44, '#a9b8b2')
        .poly(
          [
            [1.52, 1.48],
            [1.9, 1.92],
            [2.06, 1.92],
            [1.68, 1.48],
          ],
          '#eef3ee',
          0.6
        );
    },
    (p) => {
      p.rect(0.2, 0, 3.2, 1.0, '#6d4128')
        .rect(0.1, 0.98, 3.4, 0.07, '#a8703c')
        .rect(0.1, 1.035, 3.4, 0.015, '#ffe9bd', 0.6);
      for (let i = 0; i < 6; i++)
        p.panel(0.28 + i * 0.52, 0.14, 0.46, 0.72, '#7d4c2e', '#4d2d1a', 0.05);
      for (let i = 0; i < 3; i++)
        p.rect(1.5 + i * 0.2, 1.05, 0.06, 0.12, BRASS)
          .rect(1.505 + i * 0.2, 1.16, 0.05, 0.3, '#f6f1e2')
          .rect(1.505 + i * 0.2, 1.24, 0.05, 0.04, '#2f5a4a');
      for (const x of [0.55, 0.72, 2.75])
        p.rect(x, 1.05, 0.1, 0.15, '#c9842c').rect(x, 1.17, 0.1, 0.04, '#fbf6e6');
      p.rect(0, 2.3, 3.6, 0.2, '#4d3220');
      for (const x of [0.95, 2.65]) pendant(p, x, 1.88, 0.17, '#a8432f');
      for (let i = 0; i < 6; i++)
        p.poly(
          [
            [1.35 + i * 0.16, 2.3],
            [1.36 + i * 0.16, 2.17],
            [1.44 + i * 0.16, 2.17],
            [1.45 + i * 0.16, 2.3],
          ],
          '#b9c4c4',
          0.9
        );
    },
  ],
};

/** The two pictures of a room: against its far wall, and in the middle of it. */
export function drawRoom(kind: RoomKind): readonly [RoomPicture, RoomPicture] {
  const { width, height } = ROOM_LOOKS[kind];
  return DRAW[kind].map((draw) => {
    const picture = new RoomPicture(width, height);
    draw(picture);
    return picture;
  }) as unknown as readonly [RoomPicture, RoomPicture];
}

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function paint(context: Pen, picture: RoomPicture) {
  const { width, height } = ROOM_PICTURE;
  context.clearRect(0, 0, width, height);
  context.lineJoin = context.lineCap = 'round';
  for (const { d, fill, stroke, width: thick, alpha, fade } of picture.shapes) {
    const path = new Path2D(d);
    context.globalAlpha = alpha;
    if (fill) {
      if (fade) {
        const run = context.createLinearGradient(...fade);
        run.addColorStop(0, fill);
        run.addColorStop(1, `${fill}00`);
        context.fillStyle = run;
      } else context.fillStyle = fill;
      context.fill(path);
    }
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = thick ?? 1;
      context.stroke(path);
    }
  }
}

/** Something to draw one picture on, here or in a worker; null where there is nothing (a test). */
function pen(): Pen | null {
  if (typeof Path2D === 'undefined') return null;
  const { width, height } = ROOM_PICTURE;
  if (typeof document === 'undefined')
    return typeof OffscreenCanvas === 'undefined'
      ? null
      : new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  return canvas.getContext('2d', { willReadFrequently: true });
}

/**
 * Every room's two pictures, one below another, as the bytes of a picture sheet
 * with one layer each, the middle ones multiplied by their cover.
 */
function paintRooms(context: Pen): Uint8Array {
  const { width, height } = ROOM_PICTURE;
  const size = width * height * 4;
  const sheet = new Uint8Array(size * ROOM_KINDS.length * 2);
  ROOM_KINDS.flatMap(drawRoom).forEach((picture, layer) => {
    paint(context, picture);
    const pixels = context.getImageData(0, 0, width, height).data;
    // Colour times cover, in light rather than in bytes: no dark rim round a chair.
    if (layer % 2)
      for (let i = 0; i < size; i += 4) {
        const cover = pixels[i + 3] / 255;
        if (cover === 0 || cover === 1) continue;
        const gain = cover ** (1 / 2.2);
        for (let k = 0; k < 3; k++) pixels[i + k] = Math.round(pixels[i + k] * gain);
      }
    sheet.set(pixels, layer * size);
  });
  return sheet;
}

/** The painted sheet, one tall picture that only carries the bytes; null with nothing to draw on. */
export function villageRoomSheet(): THREE.DataTexture | null {
  const context = pen();
  if (!context) return null;
  const { width, height } = ROOM_PICTURE;
  return getTexture(
    'village-rooms-v1',
    () => new THREE.DataTexture(paintRooms(context), width, height * ROOM_KINDS.length * 2)
  );
}
