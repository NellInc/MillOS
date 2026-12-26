/**
 * What a petrol pump has to say (endCars, with the car at the pumps): the sale in
 * pounds and litres on a lit glass, a keypad and a card slot, the pump's number, the
 * price beside the grade, and the notices on the pump, the post between the pumps and
 * the island's bin. One sheet and one mesh, in place of the grade panels' own.
 *
 * All in the station's own metres. Painted and lit signs, so none of it is translated.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { mergeQuads } from './stationSheet';

type Vec3 = readonly [number, number, number];
type Ctx = CanvasRenderingContext2D;

const SIZE = 1024;
/** Left, top, width and height in pixels, and what the sign measures in metres. */
export const LABEL_CELLS = {
  readingUnleaded: [0, 0, 300, 389, 0.304, 0.394],
  readingDiesel: [304, 0, 300, 389, 0.304, 0.394],
  pay: [608, 0, 416, 282, 0.31, 0.21],
  name: [608, 286, 416, 96, 0.38, 0.088],
  unleaded: [0, 394, 330, 257, 0.36, 0.28],
  diesel: [334, 394, 330, 257, 0.36, 0.28],
  notice: [668, 394, 350, 280, 0.3, 0.24],
  pump1: [0, 680, 330, 80, 0.31, 0.075],
  pump2: [334, 680, 330, 80, 0.31, 0.075],
  pump3: [0, 764, 330, 80, 0.31, 0.075],
  pump4: [334, 764, 330, 80, 0.31, 0.075],
  rules: [668, 680, 350, 253, 0.47, 0.34],
  gloves: [0, 850, 170, 170, 0.215, 0.215],
  towels: [174, 850, 180, 170, 0.33, 0.312],
  litter: [358, 850, 300, 64, 0.4, 0.085],
  oil: [668, 937, 350, 61, 0.61, 0.106],
} as const;
export type LabelCell = keyof typeof LABEL_CELLS;

const CREAM = '#eee6d2';
const INK = '#1c2321';
const GREEN = '#17452f';
const RED = '#a5301f';
const GLASS = '#c3d2bb';
const FACE = '"Gill Sans", "Gill Sans MT", "Helvetica Neue", Arial, sans-serif';
const PRICES = { unleaded: '135.9', diesel: '142.9' } as const;

function letters(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  size: number,
  width: number,
  align: CanvasTextAlign = 'center',
  weight = 700
) {
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.font = `${weight} ${size}px ${FACE}`;
  const wide = ctx.measureText(text).width;
  if (wide > width) ctx.font = `${weight} ${Math.floor((size * width) / wide)}px ${FACE}`;
  ctx.fillText(text, x, y);
}

/** Paints a sign as it looks, or with `lit` only what shines of it, on black. */
type Painter = (ctx: Ctx, w: number, h: number, lit: boolean) => void;

const reading =
  (sale: string, litres: string, price: string): Painter =>
  (ctx, w, _h, lit) => {
    const rows = [
      ['£', sale, 66],
      ['litres', litres, 66],
      ['pence a litre', price, 46],
    ] as const;
    let y = 18;
    for (const [unit, figure, size] of rows) {
      const deep = size + 18;
      ctx.fillStyle = GLASS;
      ctx.fillRect(20, y, w - 40, deep);
      ctx.fillStyle = INK;
      letters(ctx, figure, w - 32, y + deep / 2 + 3, size, w - 70, 'right');
      if (!lit) {
        ctx.fillStyle = '#e8e3d3';
        letters(ctx, unit, 24, y + deep + 18, 25, w - 50, 'left', 600);
      }
      y += deep + 42;
    }
  };

const pay: Painter = (ctx, w, h, lit) => {
  if (!lit) {
    ctx.fillStyle = '#343b3e';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#7d878a';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    // Nine keys and a nought, and the green one that says yes.
    for (let i = 0; i < 12; i++) {
      const x = 26 + (i % 3) * 58;
      const y = 28 + Math.floor(i / 3) * 57;
      ctx.fillStyle = i === 9 ? RED : i === 11 ? '#2c8a4b' : '#c9cdc8';
      ctx.fillRect(x, y, 48, 46);
      ctx.fillStyle = i === 9 || i === 11 ? '#ffffff' : INK;
      letters(ctx, '123456789×0✓'[i], x + 24, y + 25, 32, 44);
    }
    ctx.fillStyle = '#0c0e0f';
    ctx.fillRect(226, 170, 160, 18);
    ctx.fillStyle = '#d8d2c2';
    ctx.fillRect(218, 156, 176, 10);
    ctx.fillRect(218, 192, 176, 10);
    letters(ctx, 'Card', 306, 236, 40, 160);
  }
  ctx.fillStyle = '#9fd0e6';
  ctx.fillRect(218, 28, 176, 104);
  ctx.fillStyle = '#12303d';
  letters(ctx, 'Pay here', 306, 62, 36, 160);
  letters(ctx, 'or in the shop', 306, 102, 24, 160, 'center', 600);
};

const grade =
  (ground: string, mark: string, name: string, price: string): Painter =>
  (ctx, w, h, lit) => {
    if (lit) return;
    ctx.fillStyle = CREAM;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = ground;
    ctx.fillRect(10, 10, w - 20, 168);
    ctx.fillStyle = '#ffffff';
    letters(ctx, mark, w / 2, 78, 112, w - 60);
    letters(ctx, name, w / 2, 150, 42, w - 60);
    ctx.fillStyle = INK;
    letters(ctx, price, w / 2 - 30, 218, 66, 190);
    letters(ctx, 'p', w / 2 + 88, 224, 42, 40);
  };

/** A red ring with a bar over whatever `draw` puts into it. */
function forbidden(ctx: Ctx, x: number, y: number, r: number, draw: () => void) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INK;
  draw();
  ctx.strokeStyle = '#c22a1c';
  ctx.lineWidth = r * 0.2;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
  ctx.moveTo(-r * 0.63, -r * 0.63);
  ctx.lineTo(r * 0.63, r * 0.63);
  ctx.stroke();
  ctx.restore();
}

function threeRings(ctx: Ctx, y: number, r: number, xs: readonly [number, number, number]) {
  forbidden(ctx, xs[0], y, r, () => {
    ctx.fillRect(-r * 0.6, r * 0.02, r * 0.95, r * 0.22);
    ctx.fillRect(r * 0.4, r * 0.02, r * 0.16, r * 0.22);
    ctx.fillRect(r * 0.4, -r * 0.4, r * 0.09, r * 0.34);
  });
  forbidden(ctx, xs[1], y, r, () => ctx.fillRect(-r * 0.24, -r * 0.52, r * 0.48, r * 1.04));
  forbidden(ctx, xs[2], y, r, () => {
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.62);
    ctx.quadraticCurveTo(r * 0.62, r * 0.1, 0, r * 0.56);
    ctx.quadraticCurveTo(-r * 0.62, r * 0.1, 0, -r * 0.62);
    ctx.fill();
  });
}

const board = (ctx: Ctx, w: number, h: number, head: number, title: string) => {
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = RED;
  ctx.fillRect(0, 0, w, head);
  ctx.fillStyle = '#fff6e4';
  letters(ctx, title, w / 2, head / 2 + 2, head * 0.68, w - 30);
  ctx.fillStyle = INK;
};

const notice: Painter = (ctx, w, h, lit) => {
  if (lit) return;
  board(ctx, w, h, 62, 'Danger  Petrol');
  threeRings(ctx, 128, 50, [64, w / 2, w - 64]);
  ctx.fillStyle = INK;
  letters(ctx, 'Switch off your engine', w / 2, 214, 34, w - 24);
  letters(ctx, 'Do not leave the nozzle', w / 2, 252, 28, w - 24, 'center', 600);
};

const rules: Painter = (ctx, w, h, lit) => {
  if (lit) return;
  board(ctx, w, h, 60, 'On the forecourt');
  ['No smoking', 'Engines off', 'No phones at the pumps'].forEach((line, i) => {
    ctx.fillStyle = RED;
    ctx.fillRect(18, 92 + i * 55, 16, 16);
    ctx.fillStyle = INK;
    letters(ctx, line, 48, 102 + i * 55, 40, w - 62, 'left', 600);
  });
};

const number =
  (n: number): Painter =>
  (ctx, w, h) => {
    ctx.fillStyle = '#f3ecd8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = GREEN;
    letters(ctx, `Pump ${n}`, w / 2, h / 2 + 3, 62, w - 30);
  };

const PAINTERS: Record<LabelCell, Painter> = {
  readingUnleaded: reading('20.00', '14.72', PRICES.unleaded),
  readingDiesel: reading('35.01', '24.50', PRICES.diesel),
  pay,
  name: (ctx, w, h, lit) => {
    if (lit) return;
    ctx.fillStyle = GREEN;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f5ecd4';
    letters(ctx, 'DEAD DINO', w / 2, h / 2 + 4, 74, w - 40);
  },
  unleaded: grade('#1c7a3d', '95', 'Unleaded', PRICES.unleaded),
  diesel: grade('#15181a', 'B7', 'Diesel', PRICES.diesel),
  notice,
  pump1: number(1),
  pump2: number(2),
  pump3: number(3),
  pump4: number(4),
  rules,
  gloves: (ctx, w, h, lit) => {
    if (lit) return;
    board(ctx, w, h, 48, 'Gloves');
    letters(ctx, 'Please take', w / 2, 74, 27, w - 16, 'center', 600);
    letters(ctx, 'a pair', w / 2, 102, 27, w - 16, 'center', 600);
    ctx.fillStyle = '#15181a';
    ctx.fillRect(28, 124, w - 56, 26);
    ctx.fillStyle = '#b9d3dd';
    ctx.fillRect(56, 134, w - 112, 26);
  },
  towels: (ctx, w, h, lit) => {
    if (lit) return;
    ctx.fillStyle = CREAM;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = GREEN;
    letters(ctx, 'Paper', w / 2, 32, 42, w - 20);
    letters(ctx, 'towels', w / 2, 72, 42, w - 20);
    ctx.fillStyle = '#15181a';
    ctx.fillRect(24, 104, w - 48, 24);
    ctx.fillStyle = '#f9f9f4';
    ctx.fillRect(40, 114, w - 80, 46);
    ctx.fillStyle = '#c9c7bd';
    ctx.fillRect(40, 157, w - 80, 3);
  },
  litter: (ctx, w, h, lit) => {
    if (lit) return;
    ctx.fillStyle = '#262b30';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f0e8d4';
    letters(ctx, 'Litter', w / 2, h / 2 + 2, 50, w - 30);
  },
  oil: (ctx, w, h, lit) => {
    if (lit) return;
    ctx.fillStyle = GREEN;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f5ecd4';
    letters(ctx, 'Oil and screenwash', w / 2, h / 2 + 2, 46, w - 20);
  },
};

function paintSheet(lit: boolean): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const scale = lit ? 0.5 : 1;
  canvas.width = canvas.height = SIZE * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.fillStyle = lit ? '#000000' : '#15191b';
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (const cell of Object.keys(LABEL_CELLS) as LabelCell[]) {
    const [x, y, w, h] = LABEL_CELLS[cell];
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.translate(x, y);
    PAINTERS[cell](ctx, w, h, lit);
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

let material: THREE.MeshStandardMaterial | null = null;
/** Enamel and paper, with the pump's own small lights behind the figures. Never dispose. */
export function pumpLabelMaterial(): THREE.MeshStandardMaterial {
  return (material ??= new THREE.MeshStandardMaterial({
    name: 'pump-labels',
    map: paintSheet(false),
    emissive: '#ffffff',
    emissiveMap: paintSheet(true),
    emissiveIntensity: 0.62,
    roughness: 0.5,
    metalness: 0,
  }));
}

function label(cell: LabelCell, at: Vec3, yaw: number, scale = 1): THREE.BufferGeometry {
  const [x, y, w, h, wide, high] = LABEL_CELLS[cell];
  const quad = new THREE.PlaneGeometry(wide * scale, high * scale);
  const uv = quad.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (x + uv.getX(i) * w) / SIZE, 1 - (y + (1 - uv.getY(i)) * h) / SIZE);
  return quad.rotateY(yaw).translate(...at);
}

/** The heights of what a pump carries on its face and its cheeks. */
export const LABEL_HEIGHTS = {
  number: 1.625,
  pay: 1.475,
  reading: 1.1,
  name: 1.525,
  notice: 1.215,
  grade: 0.63,
} as const;
const Y = LABEL_HEIGHTS;
const [LEFT, RIGHT] = [-Math.PI / 2, Math.PI / 2];

/**
 * Every sign at the pumps in one piece. `pumps` are the four pumps with the way each
 * faces; `cheek` and `face` how far a grade's panel stands from a pump's middle.
 */
export function createPumpLabels(
  pumps: readonly { readonly x: number; readonly z: number; readonly faces: number }[],
  cheek: number,
  face: number
): THREE.BufferGeometry {
  const quads = pumps.flatMap(({ x, z, faces }) => {
    const yaw = faces > 0 ? 0 : Math.PI;
    const diesel = x < 0;
    const kind = diesel ? 'diesel' : 'unleaded';
    // As on the mast above it: 1 and 2 on the road's side, 3 and 4 behind.
    const no = ((faces > 0 ? 1 : 3) + (diesel ? 0 : 1)) as 1 | 2 | 3 | 4;
    return [
      label(`pump${no}`, [x, Y.number, faces * 1.2215], yaw),
      label('pay', [x, Y.pay, faces * 1.2395], yaw),
      label(diesel ? 'readingDiesel' : 'readingUnleaded', [x, Y.reading, faces * 1.2185], yaw),
      label(kind, [x, Y.grade, z + faces * face], yaw),
      ...[-1, 1].flatMap((side) => {
        const turned = side < 0 ? LEFT : RIGHT;
        return [
          label(kind, [x + side * cheek, Y.grade, z], turned),
          label('notice', [x + side * cheek, Y.notice, z], turned),
          label('name', [x + side * cheek, Y.name, z], turned),
        ];
      }),
    ];
  });
  for (const side of [-1, 1]) {
    const yaw = side > 0 ? 0 : Math.PI;
    // The glove posts between the pumps, the island's bin, and the board of rules.
    for (const x of [-3, 3]) quads.push(label('gloves', [x, 0.68, side * 0.178], yaw));
    quads.push(label('towels', [0.26, 0.96, side * 0.3515], yaw));
    quads.push(label('oil', [-1.04, 1.21, side * 0.2275], yaw));
    quads.push(label('towels', [side * 4.35, 0.86, 0.2815], 0, 0.83));
    quads.push(label('litter', [-0.24, 0.915, side * 0.3365], yaw));
    quads.push(label('rules', [1.04 + side * 0.0365, 1.54, 0], side > 0 ? RIGHT : LEFT));
  }
  return mergeQuads(quads, 'pump-labels');
}

type AddBox = (size: Vec3, at: Vec3, hex: string) => void;
/**
 * What the paint sits on, about one pump whose face looks along +x: a frame for the
 * notice and the name, and the door that takes up most of the cheek, with its seam,
 * its hinges and its lock.
 */
export function addPumpDoor(add: AddBox, cream: string): void {
  const seam = '#3c140d';
  const steel = '#b8c2c8';
  for (const side of [-1, 1]) {
    const on = (out: number) => side * (0.25 + out);
    add([0.4, 0.108, 0.014], [0, Y.name, on(0.004)], cream);
    add([0.322, 0.262, 0.014], [0, Y.notice, on(0.004)], cream);
    // The seam goes round grade and notice; the sill is what a boot has knocked.
    for (const y of [0.33, 1.41]) add([0.466, 0.007, 0.004], [0, y, on(0.001)], seam);
    for (const x of [-0.23, 0.23]) add([0.007, 1.087, 0.004], [x, 0.87, on(0.001)], seam);
    for (const y of [0.42, 1.3]) add([0.018, 0.09, 0.014], [-0.236, y, on(0.005)], steel);
    add([0.05, 0.07, 0.008], [0.19, 0.93, on(0.003)], steel);
    add([0.012, 0.028, 0.004], [0.19, 0.93, on(0.008)], '#15191b');
  }
}

/** ART endCars: the plain red cabinets go when endCars is on for good. */
export const PUMPS_SPEAK = artOn('endCars') && artOn('finForecourt');
