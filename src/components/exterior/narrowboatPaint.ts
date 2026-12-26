/**
 * The narrowboat's painted sheet (ART E8boat): her sides with the name, a castle and
 * roses for the cabin doors, and the cratch board. Boat painters worked in a few
 * strokes to a petal, so the pictures here are drawn the same way.
 *
 * Her name is painted signage and stays as painted in every language.
 */
import * as THREE from 'three';

export type BoatPaintArea = 'side' | 'door' | 'cratch' | 'plain';
/** Areas of the sheet in pixels: left, top, width, height. */
export const BOAT_PAINT: Record<BoatPaintArea, readonly [number, number, number, number]> = {
  side: [4, 4, 1016, 332],
  door: [4, 344, 62, 162],
  cratch: [80, 344, 330, 162],
  plain: [980, 470, 32, 32],
};
const WIDTH = 1024;
const HEIGHT = 512;

/** Where a point of an area lies in the sheet; `u` and `v` 0 to 1, v up. */
export function boatPaintUv(area: BoatPaintArea, u: number, v: number): [number, number] {
  const [x, y, w, h] = BOAT_PAINT[area];
  return [(x + u * w) / WIDTH, 1 - (y + (1 - v) * h) / HEIGHT];
}

const GREEN = '#1c3f30';
const RED = '#8f2a1e';
const CREAM = '#ecdcae';
const GOLD = '#e0ae45';
const LEAF = '#3d7a45';

type Ctx = CanvasRenderingContext2D;

/** Block letters with slab feet, as strokes in a box one high: no font file decides them. */
const LETTERS: Record<string, { wide: number; draw: (c: Ctx) => void }> = {
  F: {
    wide: 0.72,
    draw: (c) => {
      c.moveTo(0.2, 0.08);
      c.lineTo(0.2, 0.92);
      c.moveTo(0.1, 0.08);
      c.lineTo(0.68, 0.08);
      c.moveTo(0.2, 0.47);
      c.lineTo(0.55, 0.47);
      c.moveTo(0.04, 0.92);
      c.lineTo(0.38, 0.92);
    },
  },
  L: {
    wide: 0.72,
    draw: (c) => {
      c.moveTo(0.2, 0.08);
      c.lineTo(0.2, 0.92);
      c.lineTo(0.68, 0.92);
      c.moveTo(0.04, 0.08);
      c.lineTo(0.38, 0.08);
    },
  },
  O: {
    wide: 0.9,
    draw: (c) => {
      c.moveTo(0.79, 0.5);
      c.ellipse(0.45, 0.5, 0.34, 0.42, 0, 0, Math.PI * 2);
    },
  },
  U: {
    wide: 0.88,
    draw: (c) => {
      c.moveTo(0.18, 0.08);
      c.lineTo(0.18, 0.6);
      c.bezierCurveTo(0.18, 1.03, 0.7, 1.03, 0.7, 0.6);
      c.lineTo(0.7, 0.08);
      c.moveTo(0.03, 0.08);
      c.lineTo(0.35, 0.08);
      c.moveTo(0.55, 0.08);
      c.lineTo(0.86, 0.08);
    },
  },
  R: {
    wide: 0.85,
    draw: (c) => {
      c.moveTo(0.2, 0.92);
      c.lineTo(0.2, 0.08);
      c.lineTo(0.45, 0.08);
      c.bezierCurveTo(0.78, 0.08, 0.78, 0.5, 0.45, 0.5);
      c.lineTo(0.2, 0.5);
      c.moveTo(0.45, 0.5);
      c.lineTo(0.72, 0.92);
      c.lineTo(0.83, 0.92);
      c.moveTo(0.04, 0.92);
      c.lineTo(0.36, 0.92);
    },
  },
  I: {
    wide: 0.44,
    draw: (c) => {
      c.moveTo(0.22, 0.08);
      c.lineTo(0.22, 0.92);
      c.moveTo(0.05, 0.08);
      c.lineTo(0.39, 0.08);
      c.moveTo(0.05, 0.92);
      c.lineTo(0.39, 0.92);
    },
  },
  S: {
    wide: 0.74,
    draw: (c) => {
      c.moveTo(0.63, 0.24);
      c.bezierCurveTo(0.56, 0.0, 0.1, 0.02, 0.12, 0.28);
      c.bezierCurveTo(0.14, 0.54, 0.65, 0.44, 0.65, 0.71);
      c.bezierCurveTo(0.65, 1.0, 0.14, 1.0, 0.09, 0.74);
    },
  },
  H: {
    wide: 0.94,
    draw: (c) => {
      c.moveTo(0.2, 0.08);
      c.lineTo(0.2, 0.92);
      c.moveTo(0.74, 0.08);
      c.lineTo(0.74, 0.92);
      c.moveTo(0.2, 0.5);
      c.lineTo(0.74, 0.5);
      for (const x of [0.2, 0.74])
        for (const y of [0.08, 0.92]) {
          c.moveTo(x - 0.16, y);
          c.lineTo(x + 0.16, y);
        }
    },
  },
};

function lettering(c: Ctx, word: string, cx: number, top: number, high: number, space: number) {
  const total = [...word].reduce((sum, l) => sum + LETTERS[l].wide * high + space, -space);
  const pass = (dx: number, dy: number, colour: string, width: number) => {
    let x = cx - total / 2;
    c.strokeStyle = colour;
    for (const l of word) {
      c.save();
      c.translate(x + dx, top + dy);
      c.scale(high, high);
      c.beginPath();
      LETTERS[l].draw(c);
      c.restore();
      c.lineWidth = width;
      c.stroke();
      x += LETTERS[l].wide * high + space;
    }
  };
  c.lineJoin = 'miter';
  c.lineCap = 'butt';
  // The block shade falls down and to the left, dark at its foot; then the face.
  for (let i = 9; i > 0; i--) pass(-i, i, i > 5 ? '#2a0d0a' : '#b7702c', high * 0.17);
  pass(0, 0, '#3a120d', high * 0.205);
  pass(0, 0, CREAM, high * 0.165);
}

const disc = (c: Ctx, x: number, y: number, r: number, colour: string) => {
  c.fillStyle = colour;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
};
/** One stroke of a loaded brush: round where it lands and pointed where it lifts. */
function stroke(c: Ctx, x: number, y: number, r: number, angle: number, colour: string) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(0, -r * 0.2);
  c.bezierCurveTo(r * 0.5, -r * 0.55, r * 1.05, -r * 0.2, r, r * 0.1);
  c.bezierCurveTo(r * 0.75, r * 0.32, r * 0.35, r * 0.16, 0, -r * 0.2);
  c.fill();
  c.restore();
}
function rose(c: Ctx, x: number, y: number, r: number, [deep, mid, light]: readonly string[]) {
  disc(c, x, y, r, deep);
  disc(c, x, y + r * 0.12, r * 0.72, mid);
  for (let i = 0; i < 5; i++)
    stroke(c, x + r * 0.1, y + r * 0.2, r * 0.86, Math.PI * (0.12 + i * 0.19), light);
  for (const k of [-1, 1]) stroke(c, x, y - r * 0.25, r * 0.62 * k, k * 0.5, light);
  disc(c, x, y - r * 0.18, r * 0.2, deep);
  for (let i = 0; i < 4; i++)
    disc(c, x + (i - 1.5) * r * 0.13, y - r * 0.26, Math.max(0.7, r * 0.05), GOLD);
}
function leaf(c: Ctx, x: number, y: number, r: number, angle: number) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.fillStyle = LEAF;
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(r * 0.5, -r * 0.5, r, 0);
  c.quadraticCurveTo(r * 0.5, r * 0.5, 0, 0);
  c.fill();
  c.strokeStyle = '#d9c65a';
  c.lineWidth = Math.max(0.8, r * 0.07);
  c.beginPath();
  c.moveTo(r * 0.1, 0);
  c.lineTo(r * 0.85, 0);
  c.stroke();
  c.restore();
}
const ROSE_RED = ['#6e1712', '#b5281d', '#f0a08a'] as const;
const ROSE_WHITE = ['#b98a4a', '#efe3c4', '#ffffff'] as const;
const ROSE_YELLOW = ['#a5651b', '#e5ae38', '#fff0a8'] as const;

/** A spray of three roses in their leaves, `r` the size of the middle one. */
function spray(c: Ctx, x: number, y: number, r: number) {
  for (const a of [-2.7, -2.2, -0.95, -0.4, 0.35, 0.9, 2.2, 2.75])
    leaf(c, x + Math.cos(a) * r * 1.15, y + Math.sin(a) * r * 0.75, r * 1.05, a);
  rose(c, x - r * 1.35, y + r * 0.12, r * 0.78, ROSE_WHITE);
  rose(c, x + r * 1.35, y + r * 0.12, r * 0.78, ROSE_YELLOW);
  rose(c, x, y - r * 0.1, r, ROSE_RED);
}

/** A castle by a lake, under a warm sky, in the space given. */
function castle(c: Ctx, x: number, y: number, w: number, h: number) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.translate(x, y);
  c.scale(w / 100, h / 100);
  const sky = c.createLinearGradient(0, 0, 0, 62);
  sky.addColorStop(0, '#6ea3b8');
  sky.addColorStop(1, '#f3d8a0');
  c.fillStyle = sky;
  c.fillRect(0, 0, 100, 100);
  const shape = (colour: string, d: string) => {
    c.fillStyle = colour;
    c.fill(new Path2D(d));
  };
  shape('#7d93a0', 'M0 58L18 40L34 52L55 34L78 52L100 42V70H0Z');
  shape('#567a4a', 'M0 62Q30 50 55 60T100 58V80H0Z');
  shape('#4d86a0', 'M0 74Q50 66 100 74V100H0Z');
  shape('#e9d9b4', 'M38 62V36H46V44H58V30H67V62Z');
  shape('#c9b48c', 'M62 30H67V62H62ZM43 36H46V62H43Z');
  shape('#a83224', 'M36 36L42 22L48 36ZM56 30L62.500 14L69 30ZM46 44L52 38L58 44Z');
  shape('#3a2a20', 'M49 62V54Q52 50 55 54V62ZM40 42H43V46H40ZM60 36H64V41H60Z');
  shape('#2f5a34', 'M0 82Q14 60 26 80T44 88L30 100H0ZM72 100Q80 70 100 78V100Z');
  shape('#cfe3e6', 'M44 80H66V81.500H44ZM40 86H70V87.500H40Z');
  shape('#8a6a48', 'M26 72H44V75H26Z');
  c.restore();
}

function panel(c: Ctx, x: number, y: number, w: number, h: number, fill: string) {
  // Corners cut round inward, as a coachbuilder lines a panel.
  const outline = (inset: number, r: number) => {
    const [l, t, wide, high] = [x + inset, y + inset, w - inset * 2, h - inset * 2];
    c.beginPath();
    c.moveTo(l + r, t);
    c.lineTo(l + wide - r, t);
    c.arc(l + wide, t, r, Math.PI, Math.PI / 2, true);
    c.lineTo(l + wide, t + high - r);
    c.arc(l + wide, t + high, r, -Math.PI / 2, Math.PI, true);
    c.lineTo(l + r, t + high);
    c.arc(l, t + high, r, 0, -Math.PI / 2, true);
    c.lineTo(l, t + r);
    c.arc(l, t, r, Math.PI / 2, 0, true);
    c.closePath();
  };
  outline(0, 14);
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = CREAM;
  c.lineWidth = 4.5;
  c.stroke();
  outline(9, 12);
  c.strokeStyle = GOLD;
  c.lineWidth = 1.6;
  c.stroke();
}

function paintSide(c: Ctx, w: number, h: number) {
  c.fillStyle = GREEN;
  c.fillRect(0, 0, w, h);
  // A cream line under the cornice, and a dark foot where the deck's wet reaches.
  c.fillStyle = CREAM;
  c.fillRect(0, 16, w, 3);
  c.fillRect(0, h - 20, w, 2.5);
  c.fillStyle = 'rgba(8,16,12,0.45)';
  c.fillRect(0, h - 12, w, 12);
  const end = 212;
  panel(c, 16, 36, end, h - 74, RED);
  panel(c, w - 16 - end, 36, end, h - 74, RED);
  panel(c, 16 + end + 20, 36, w - 2 * (end + 36), h - 74, RED);
  for (const x of [16 + end / 2, w - 16 - end / 2]) {
    // The porthole's own surround (the brass is a ring on the boat), and roses under it.
    spray(c, x, h - 86, 24);
  }
  lettering(c, 'FLOURISH', w / 2, 84, 68, 3);
  c.strokeStyle = GOLD;
  c.lineWidth = 3;
  c.lineCap = 'round';
  for (const k of [-1, 1]) {
    c.beginPath();
    c.moveTo(w / 2 + k * 62, h - 100);
    c.bezierCurveTo(w / 2 + k * 100, h - 128, w / 2 + k * 130, h - 72, w / 2 + k * 178, h - 104);
    c.stroke();
    disc(c, w / 2 + k * 181, h - 105, 4.5, GOLD);
  }
  spray(c, w / 2, h - 94, 21);
  // Weather: a little chalk at the top, a few runs from the rail's studs.
  const chalk = c.createLinearGradient(0, 0, 0, h);
  chalk.addColorStop(0, 'rgba(230,225,205,0.10)');
  chalk.addColorStop(0.3, 'rgba(230,225,205,0)');
  chalk.addColorStop(0.75, 'rgba(20,16,10,0)');
  chalk.addColorStop(1, 'rgba(20,16,10,0.2)');
  c.fillStyle = chalk;
  c.fillRect(0, 0, w, h);
}

function paintDoor(c: Ctx, w: number, h: number) {
  c.fillStyle = GREEN;
  c.fillRect(0, 0, w, h);
  panel(c, 5, 5, w - 10, h * 0.5 - 6, '#d9b466');
  castle(c, 11, 12, w - 22, h * 0.5 - 20);
  panel(c, 5, h * 0.5 + 5, w - 10, h * 0.5 - 10, '#12291f');
  spray(c, w / 2, h * 0.76, 12.5);
}

function paintCratch(c: Ctx, w: number, h: number) {
  c.fillStyle = GREEN;
  c.fillRect(0, 0, w, h);
  // Diamonds in four colours along the foot, and a compass star above.
  const size = 27;
  const tones = [CREAM, RED, GOLD, '#2f5f86'];
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 2; j++) {
      const x = w / 2 + (i - 5.5) * size;
      const y = h - 24 - j * size;
      c.fillStyle = tones[(i + j * 2) % 4];
      c.beginPath();
      c.moveTo(x, y - size / 2);
      c.lineTo(x + size / 2, y);
      c.lineTo(x, y + size / 2);
      c.lineTo(x - size / 2, y);
      c.fill();
    }
  c.fillStyle = CREAM;
  c.fillRect(0, h - 5, w, 5);
  c.fillRect(0, h - 72, w, 3);
  spray(c, w / 2, h * 0.36, 21);
}

let sheet: THREE.CanvasTexture | null = null;

/** The sheet, painted the first time a boat asks for it. */
export function getBoatPaint(): THREE.CanvasTexture {
  if (sheet) return sheet;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const c = canvas.getContext('2d');
  if (c) {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, WIDTH, HEIGHT);
    for (const [area, paint] of [
      ['side', paintSide],
      ['door', paintDoor],
      ['cratch', paintCratch],
    ] as const) {
      const [x, y, w, h] = BOAT_PAINT[area];
      c.save();
      c.translate(x, y);
      paint(c, w, h);
      c.restore();
    }
  }
  sheet = new THREE.CanvasTexture(canvas);
  sheet.name = 'canal-boat-paint';
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.anisotropy = 8;
  return sheet;
}
