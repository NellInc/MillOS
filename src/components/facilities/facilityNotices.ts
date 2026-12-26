/**
 * THE PAPERS ON THE ROOMS' NOTICE BOARDS (`finRooms`).
 *
 * The boards' sheets were rows of dashes on one flat picture, at 256 pixels a
 * metre. Each sheet is now a paper of its own with real words on it, printed at
 * 500 pixels a metre into the free corners of the rooms' print atlas and pinned
 * up a little crooked, with its foot curling off the cork. No name of a person
 * stands on any of them: the rota speaks of jobs, not people (D-058).
 *
 * The lettering is the game's own stencil (`millStamps.ts`). Painted signs stay
 * English in every language.
 */
import * as THREE from 'three';
import { fbmNoise, hash } from '../../utils/textureGenerator';
import { stampText, stampTextWidth, ink } from '../../textures/millStamps';
import type { Raster } from './facilityTextures';

type RGB = [number, number, number];
type Rect = readonly [number, number, number, number];

/** Pixels a metre of paper. */
const SCALE = 500;

/** Where each paper is printed: pixels, origin bottom left, clear of `ATLAS`. */
export const NOTICE_AT = {
  rota: [450, 2, 280, 200],
  fete: [732, 2, 160, 225],
  cricket: [2, 2, 150, 196],
  glove: [154, 2, 110, 150],
  washUp: [268, 2, 160, 115],
  milk: [894, 2, 128, 94],
  earMuffs: [894, 98, 128, 150],
  postcard: [154, 154, 100, 66],
} as const satisfies Record<string, Rect>;
export type NoticeId = keyof typeof NOTICE_AT;

/** A paper's own size in metres. */
export const noticeSize = (id: NoticeId): [number, number] => [
  NOTICE_AT[id][2] / SCALE,
  NOTICE_AT[id][3] / SCALE,
];

/** One paper on a board: its middle, metres right and up from the board's own, and its tilt. */
export interface PinnedNotice {
  readonly id: NoticeId;
  readonly u: number;
  readonly v: number;
  readonly tilt: number;
  readonly pin: string;
}

const RED = '#c8372d',
  BLUE = '#2d6fbd',
  GREEN = '#2f8f55',
  YELLOW = '#e0ae2c';

/** The staff room's cork, 1.5 by 1 m. */
export const STAFF_BOARD: readonly PinnedNotice[] = [
  { id: 'rota', u: -0.42, v: 0.25, tilt: 0.008, pin: RED },
  { id: 'fete', u: 0.045, v: 0.235, tilt: -0.028, pin: GREEN },
  { id: 'cricket', u: 0.51, v: 0.245, tilt: 0.022, pin: BLUE },
  { id: 'washUp', u: -0.5, v: -0.21, tilt: -0.03, pin: YELLOW },
  { id: 'glove', u: -0.175, v: -0.265, tilt: 0.045, pin: RED },
  { id: 'milk', u: 0.16, v: -0.21, tilt: -0.015, pin: BLUE },
  { id: 'postcard', u: 0.52, v: -0.13, tilt: 0.06, pin: RED },
];

/** The long board over the lockers, 1 by 0.4 m. */
export const LOCKER_BOARD: readonly PinnedNotice[] = [
  { id: 'earMuffs', u: -0.33, v: 0, tilt: 0.02, pin: RED },
  { id: 'washUp', u: 0.0, v: 0.03, tilt: -0.02, pin: BLUE },
  { id: 'glove', u: 0.33, v: 0.0, tilt: 0.03, pin: GREEN },
];

const rgb = (hex: string): RGB => [...ink(hex)] as RGB;
const DARK = rgb('#2b2a28');

/** One paper being printed, in its own pixels from the bottom left. */
class Paper {
  constructor(
    readonly r: Raster,
    readonly at: Rect
  ) {}
  get w() {
    return this.at[2];
  }
  get h() {
    return this.at[3];
  }
  fill(hex: string, seed: number) {
    const base = rgb(hex);
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        // Paper that has hung a while: a faint cloud, and a crease or two from a pocket.
        const cloud = 0.965 + 0.05 * fbmNoise(x * 0.03 + seed, y * 0.03, 3);
        const crease = Math.abs(y - this.h * 0.5 - 1.5 * Math.sin(x * 0.05)) < 0.8 ? 0.95 : 1;
        this.r.blend(
          this.at[0] + x,
          this.at[1] + y,
          base.map((c) => Math.min(255, c * cloud * crease)) as RGB
        );
      }
  }
  rect(x0: number, y0: number, x1: number, y1: number, hex: string, a = 1) {
    this.r.rect(this.at[0] + x0, this.at[1] + y0, this.at[0] + x1, this.at[1] + y1, rgb(hex), a);
  }
  disc(x: number, y: number, radius: number, hex: string, a = 1) {
    this.r.disc(this.at[0] + x, this.at[1] + y, radius, rgb(hex), a);
  }
  line(x0: number, y0: number, x1: number, y1: number, width: number, hex: string, a = 1) {
    const [x, y] = this.at;
    this.r.line(x + x0, y + y0, x + x1, y + y1, width, rgb(hex), a);
  }
  poly(points: readonly (readonly [number, number])[], hex: string, a = 1) {
    this.r.polygon(
      points.map(([x, y]) => [this.at[0] + x, this.at[1] + y] as const),
      rgb(hex),
      a
    );
  }
  ring(
    x: number,
    y: number,
    inner: number,
    outer: number,
    hex: string,
    from?: number,
    to?: number
  ) {
    this.r.ring(this.at[0] + x, this.at[1] + y, inner, outer, rgb(hex), from, to);
  }
  /** A line of capitals, its top at `y`, no wider than the paper lets it be. */
  text(
    words: string,
    x: number,
    y: number,
    cap: number,
    colour: RGB | string = DARK,
    most = this.w - 14
  ) {
    const tracking = 0.1;
    const wide = stampTextWidth(words, tracking) * cap;
    const height = wide > most ? (cap * most) / wide : cap;
    stampText(
      this.r,
      words,
      this.at[0] + x,
      this.r.height - (this.at[1] + y),
      height,
      typeof colour === 'string' ? rgb(colour) : colour,
      tracking
    );
  }
}

const PRINT: Record<NoticeId, (p: Paper) => void> = {
  rota(p) {
    p.fill('#fbfaf4', 1);
    p.rect(0, p.h - 46, p.w, p.h, '#26566a');
    p.text('SHIFT ROTA', p.w / 2, p.h - 11, 25, '#fbfaf4');
    const left = 84,
      top = p.h - 70,
      step = 25,
      wide = (p.w - 8 - left) / 5;
    ['M', 'T', 'W', 'T', 'F'].forEach((day, i) =>
      p.text(day, left + wide * (i + 0.5), top + 17, 12, '#26566a')
    );
    const shifts = ['#f0c14b', '#6fae7f', '#5d86bb'];
    ['MILLER', 'PACKER', 'ENGINEER', 'TESTER', 'DRIVER'].forEach((job, row) => {
      const y = top - row * step;
      if (row % 2 === 0) p.rect(6, y - step, p.w - 8, y, '#e9eee9');
      p.text(job, 44, y - 7.5, 11, DARK, 70);
      for (let day = 0; day < 5; day++) {
        const shift = (row * 2 + day + (day > 2 ? row : 0)) % 4;
        if (shift < 3)
          p.rect(
            left + wide * day + 4,
            y - step + 5,
            left + wide * (day + 1) - 4,
            y - 5,
            shifts[shift]
          );
      }
    });
    for (let i = 0; i <= 5; i++) p.line(6, top - i * step, p.w - 8, top - i * step, 1.2, '#8d968f');
    for (let i = 0; i <= 5; i++)
      p.line(left + i * wide, top, left + i * wide, top - 5 * step, 1.2, '#8d968f');
  },
  fete(p) {
    p.fill('#f7e9bd', 2);
    // Bunting across the top, and a striped marquee under the words.
    const flags = ['#c8453a', '#2f6f8f', '#e2a93b', '#3e8a5c'];
    const sag = (x: number) => p.h - 10 - 12 * (1 - ((x / p.w) * 2 - 1) ** 2);
    for (let x = 0; x < p.w; x += 4) p.line(x, sag(x), x + 4, sag(x + 4), 1.4, '#5d4a35');
    for (let i = 0; i < 8; i++) {
      const x = 3 + i * 20;
      p.poly(
        [
          [x, sag(x)],
          [x + 15, sag(x + 15)],
          [x + 7.5, sag(x + 7.5) - 18],
        ],
        flags[i % 4]
      );
    }
    p.text('VILLAGE', p.w / 2, 176, 20, '#8c2f28');
    p.text('FETE', p.w / 2, 148, 36, '#8c2f28');
    p.text('SATURDAY 2 PM', p.w / 2, 103, 11);
    p.text('ON THE GREEN', p.w / 2, 86, 11);
    const foot = 8,
      eaves = 38;
    for (let i = 0; i < 8; i++) {
      const [x0, x1] = [28 + i * 13, 41 + i * 13];
      const colour = i % 2 ? '#fbf6e6' : '#c8453a';
      p.rect(x0, foot, x1, eaves, colour);
      const lean = (x: number) => p.w / 2 + (x - p.w / 2) * 0.16;
      p.poly(
        [
          [x0 - 2, eaves],
          [x1 - 2, eaves],
          [lean(x1), 66],
          [lean(x0), 66],
        ],
        colour
      );
    }
    p.poly(
      [
        [68, foot],
        [92, foot],
        [84, 32],
        [76, 32],
      ],
      '#4c3a2c'
    );
    p.line(80, 64, 80, 74, 1.5, '#5d4a35');
    p.poly(
      [
        [80, 74],
        [92, 70.5],
        [80, 67],
      ],
      '#2f6f8f'
    );
    p.rect(0, 5, p.w, 8, '#5f9150');
  },
  cricket(p) {
    p.fill('#eef3e4', 3);
    p.rect(5, 5, p.w - 5, p.h - 5, '#2f6b43');
    p.rect(8, 8, p.w - 8, p.h - 8, '#eef3e4');
    p.text('CRICKET', p.w / 2, p.h - 20, 23, '#2f6b43', p.w - 28);
    p.text('MILL V VILLAGE', p.w / 2, p.h - 50, 12, DARK, p.w - 28);
    p.text('SUNDAY 1 PM', p.w / 2, p.h - 69, 11, DARK, p.w - 34);
    // A bat leaning on three stumps, and the ball.
    for (const x of [88, 98, 108]) p.rect(x, 20, x + 4.5, 88, '#b98a52');
    p.rect(87, 88, 99, 92, '#8b5f33');
    p.rect(101, 88, 113.5, 92, '#8b5f33');
    p.line(40, 24, 62, 72, 15, '#d9b57c');
    p.line(36, 27, 58, 75, 1.4, '#a97c43');
    p.line(62, 74, 71, 95, 6, '#4a3526');
    p.disc(124, 27, 8.5, '#a5302a');
    p.ring(124, 27, 3.8, 5, '#e9d9bd');
    p.rect(10, 15, p.w - 10, 19, '#6f9c58');
  },
  glove(p) {
    p.fill('#fff0a0', 4);
    p.text('LOST', p.w / 2, p.h - 14, 30, '#8c2f28');
    // One knitted glove, left behind.
    const wool = '#3f6f8a';
    p.poly(
      [
        [34, 34],
        [74, 34],
        [78, 66],
        [31, 66],
      ],
      wool
    );
    for (const [x, y, lean] of [
      [36, 88, -3],
      [48, 95, -1],
      [60, 94, 1],
      [72, 86, 4],
    ])
      p.line(x - lean * 0.3 + (x < 54 ? 1.5 : -1.5), 64, x + lean, y, 11, wool);
    p.line(78, 52, 94, 70, 11, wool);
    p.rect(32, 26, 76, 38, '#c8453a');
    for (let x = 34; x < 76; x += 5) p.line(x, 27, x, 37, 1.2, '#8f2c25');
    p.text('ONE GLOVE', p.w / 2, 19, 10);
  },
  washUp(p) {
    p.fill('#cfe6ea', 5);
    p.text('WASH YOUR', p.w * 0.36, p.h - 16, 17, '#1f4d5e', 92);
    p.text('MUG', p.w * 0.36, p.h - 44, 34, '#1f4d5e', 92);
    p.text('IT IS NOT MAGIC', p.w / 2, 18, 10);
    p.rect(112, 36, 142, 72, '#c8453a');
    p.ring(143, 55, 7, 11, '#c8453a', -Math.PI / 2, Math.PI / 2);
    p.rect(115, 66, 139, 71, '#5c3a26');
    for (const x of [120, 128, 136])
      for (let i = 0; i < 12; i++)
        p.disc(x + 2.5 * Math.sin(i * 0.7), 77 + i * 1.7, 1.2, '#6f98a4', 0.8 - i * 0.05);
  },
  milk(p) {
    p.fill('#fbfaf4', 6);
    for (let y = 12; y < p.h - 8; y += 11) p.line(4, y, p.w - 4, y, 0.8, '#a9c4d6');
    p.line(20, 0, 20, p.h, 0.8, '#d99a94');
    p.text('MILK', 76, p.h - 13, 25, '#26566a', 88);
    p.text('YOUR TURN', 76, p.h - 48, 11, DARK, 88);
    p.text('TO BRING IT', 76, p.h - 65, 11, DARK, 88);
    p.rect(7, 16, 26, 52, '#8fb4c6');
    p.rect(9, 18, 24, 47, '#ffffff');
    p.poly(
      [
        [7, 52],
        [26, 52],
        [21, 64],
        [12, 64],
      ],
      '#8fb4c6'
    );
    p.rect(11, 64, 22, 69, '#c8372d');
  },
  earMuffs(p) {
    p.fill('#fbfaf4', 7);
    p.disc(p.w / 2, 92, 41, '#1f5fa8');
    p.disc(p.w / 2, 88, 19, '#fbfaf4');
    p.ring(p.w / 2, 92, 23, 29, '#fbfaf4', 0, Math.PI);
    p.disc(p.w / 2 - 25, 88, 9.5, '#fbfaf4');
    p.disc(p.w / 2 + 25, 88, 9.5, '#fbfaf4');
    p.text('EAR MUFFS', p.w / 2, 42, 16, '#1f5fa8');
    p.text('ON THE MILL FLOOR', p.w / 2, 20, 10);
  },
  postcard(p) {
    p.fill('#fbf8ee', 8);
    for (let y = 4; y < p.h - 4; y++) {
      const t = (y - 4) / (p.h - 8);
      p.rect(
        4,
        y,
        p.w - 4,
        y + 1,
        t > 0.52 ? (t > 0.76 ? '#8fc4dc' : '#b7dbe4') : t > 0.3 ? '#3f86a0' : '#e6cf97'
      );
    }
    p.disc(80, 52, 5, '#f6dc86');
    for (const [x, colour] of [
      [16, '#c8453a'],
      [34, '#f2ead6'],
      [52, '#e0ae2c'],
    ] as const) {
      p.rect(x, 12, x + 13, 28, colour);
      p.poly(
        [
          [x - 2, 28],
          [x + 15, 28],
          [x + 6.5, 37],
        ],
        '#40566a'
      );
      p.rect(x + 4, 12, x + 9, 23, '#40566a');
    }
    p.line(74, 34, 86, 34, 2, '#ffffff');
    p.poly(
      [
        [79, 36],
        [86, 36],
        [79, 47],
      ],
      '#ffffff'
    );
  },
};

/** Prints every paper, and turns the old picture of a board into plain cork. */
export function paintNotices(r: Raster, board: Rect): void {
  const [x0, y0, w, h] = board;
  const cork = rgb('#b98a5a');
  // Shade under each paper, soft, a little below and beside it.
  const shade = STAFF_BOARD.map(({ id, u, v }) => {
    const [across, up] = noticeSize(id);
    return [(u + 0.006) * 256 + w / 2, (v - 0.012) * 256 + h / 2, across * 128, up * 128] as const;
  });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const grain = fbmNoise((x0 + x) * 0.3, (y0 + y) * 0.3, 2);
      const fleck = hash(x * 2.3, y * 1.9);
      let tone = 0.84 + grain * 0.22 + (fleck > 0.93 ? -0.16 : 0);
      for (const [cx, cy, hw, hh] of shade) {
        const out = Math.max(Math.abs(x - cx) - hw, Math.abs(y - cy) - hh);
        tone *= 1 - 0.42 * Math.min(1, Math.max(0, (4 - out) / 7));
      }
      // The frame shades the cork along its edge.
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      tone *= 0.8 + 0.2 * Math.min(1, edge / 7);
      r.rect(
        x0 + x,
        y0 + y,
        x0 + x + 1,
        y0 + y + 1,
        cork.map((c) => Math.min(255, c * tone)) as RGB
      );
    }
  for (const id of Object.keys(NOTICE_AT) as NoticeId[]) PRINT[id](new Paper(r, NOTICE_AT[id]));
}

/**
 * A pinned paper facing +z, its middle at the origin and its back on z = 0: flat
 * at the pin and curling away at the foot, one corner more than the other.
 */
export function curledPaper(id: NoticeId, atlas: number, seed: number): THREE.BufferGeometry {
  const [w, h] = noticeSize(id);
  const paper = new THREE.PlaneGeometry(w, h, 4, 5);
  const [x, y, rw, rh] = NOTICE_AT[id];
  const at = paper.getAttribute('position'),
    uv = paper.getAttribute('uv');
  const lift = 0.012 + 0.012 * hash(seed, 3.3);
  const side = hash(seed, 9.1) > 0.5 ? 1 : -1;
  for (let i = 0; i < at.count; i++) {
    const u = at.getX(i) / w,
      down = 0.5 - at.getY(i) / h;
    at.setZ(
      i,
      0.002 + lift * down * down * (0.55 + 0.9 * Math.max(0, u * side + 0.1)) + 0.003 * down * u * u
    );
    uv.setXY(
      i,
      (x + 0.5 + (u + 0.5) * (rw - 1)) / atlas,
      (y + 0.5 + (1 - down) * (rh - 1)) / atlas
    );
  }
  paper.computeVertexNormals();
  return paper;
}
