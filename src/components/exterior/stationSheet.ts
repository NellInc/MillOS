/**
 * One painted sheet for the small boards at the station, the bus stop and the pumps
 * (finishing round, station 12 and 11): the timetable, three finger-post arms, the
 * platform's board and the names on the pumps. Each board is a quad on this sheet,
 * so they share a texture and a material.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SIZE = 1024;
/** Left, top, width and height in pixels, and what the board measures in metres. */
export const SHEET_CELLS = {
  timetable: [0, 0, 940, 632, 1.1, 0.74],
  /** The same trains without the heading, for the notice on posts. */
  trains: [0, 104, 940, 528, 0.94, 0.528],
  mill: [0, 640, 508, 100, 0.86, 0.17],
  farm: [512, 640, 508, 100, 0.86, 0.17],
  village: [0, 744, 508, 100, 0.86, 0.17],
  platform: [512, 744, 508, 100, 1.44, 0.284],
  unleaded: [0, 848, 230, 172, 0.36, 0.27],
  diesel: [234, 848, 230, 172, 0.36, 0.27],
  reading: [468, 848, 300, 172, 0.42, 0.24],
  lake: [772, 848, 250, 84, 0.5, 0.168],
  wheat: [772, 936, 250, 84, 0.5, 0.168],
} as const;
export type SheetCell = keyof typeof SHEET_CELLS;

const INK = '#17241f';
const GREEN = '#17452f';
const CREAM = '#f2ead6';
const FACE = '"Gill Sans", "Gill Sans MT", "Helvetica Neue", Arial, sans-serif';

type Ctx = CanvasRenderingContext2D;

/** Text as large as it can be: `size` pixels, or less if `width` would not hold it. */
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

function paintTimetable(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, w, 104);
  ctx.fillStyle = '#f8f2e2';
  letters(ctx, 'Trains from Riverside', w / 2, 55, 66, w - 90);
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);
  const columns: readonly [string, readonly [string, string][]][] = [
    [
      'Platform 1',
      [
        ['08.15', 'Millford'],
        ['10.30', 'Highcrest'],
        ['14.15', 'Millford'],
        ['18.05', 'Highcrest'],
      ],
    ],
    [
      'Platform 2',
      [
        ['09.00', 'Valley Jct'],
        ['12.00', 'Harbour'],
        ['15.35', 'Valley Jct'],
        ['16.45', 'Harbour'],
      ],
    ],
  ];
  columns.forEach(([name, trains], c) => {
    const x = 32 + c * ((w - 40) / 2);
    const wide = (w - 40) / 2 - 24;
    ctx.fillStyle = '#9c2b22';
    letters(ctx, name, x + 4, 146, 46, wide, 'left');
    trains.forEach(([time, place], i) => {
      const y = 208 + i * 82;
      ctx.fillStyle = i % 2 ? '#f8f2e2' : '#e4dabf';
      ctx.fillRect(x - 6, y - 37, wide + 12, 74);
      ctx.fillStyle = INK;
      letters(ctx, time, x + 6, y + 2, 52, 136, 'left');
      letters(ctx, place, x + 152, y + 2, 50, wide - 156, 'left', 600);
    });
  });
  ctx.fillStyle = GREEN;
  ctx.fillRect(26, 516, w - 52, 3);
  letters(ctx, 'Tickets at the booking hall', w / 2, 568, 46, w - 90, 'center', 600);
}

/**
 * The heading over the notice on posts, painted down the sheet's right edge and hung
 * level: large enough to read from across the forecourt.
 */
export const HEADING = [940, 0, 84, 448, 0.96, 0.18] as const;
function paintHeading(ctx: Ctx) {
  const [x, y, deep, long] = HEADING;
  ctx.save();
  ctx.translate(x + deep, y);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, long, deep);
  ctx.fillStyle = '#f8f2e2';
  letters(ctx, 'Trains', long / 2, deep / 2 + 4, 82, long - 40);
  ctx.restore();
}

function paintArm(ctx: Ctx, w: number, h: number, name: string) {
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = GREEN;
  letters(ctx, name, w / 2, h / 2 + 4, 82, w * 0.84);
}

function paintPlatform(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.fillStyle = INK;
  letters(ctx, 'Valley Jct and Harbour', w / 2, h / 2 + 4, 56, w * 0.9);
}

function paintGrade(ctx: Ctx, w: number, h: number, ground: string, name: string, mark: string) {
  ctx.fillStyle = '#eeeae0';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = ground;
  ctx.fillRect(8, 8, w - 16, h - 16);
  ctx.fillStyle = '#ffffff';
  letters(ctx, mark, w / 2, 70, 92, w - 40);
  letters(ctx, name, w / 2, 134, 36, w - 36);
}

/** What the pump last gave: three rows of figures on a pale glass. */
function paintReading(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#1b2023';
  ctx.fillRect(0, 0, w, h);
  (
    [
      ['£', '20.00'],
      ['litres', '14.71'],
      ['pence', '135.9'],
    ] as const
  ).forEach(([unit, figure], i) => {
    const y = 34 + i * 52;
    ctx.fillStyle = '#b9c7b4';
    ctx.fillRect(16, y - 21, w - 116, 42);
    ctx.fillStyle = '#141a16';
    letters(ctx, figure, w - 112, y + 2, 40, w - 130, 'right');
    ctx.fillStyle = '#e7e4d8';
    letters(ctx, unit, w - 90, y + 2, 28, 82, 'left', 600);
  });
}

function createSheet(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, SIZE, SIZE);
  const paint = (cell: SheetCell, draw: (ctx: Ctx, w: number, h: number) => void) => {
    const [x, y, w, h] = SHEET_CELLS[cell];
    ctx.save();
    ctx.translate(x, y);
    draw(ctx, w, h);
    ctx.restore();
  };
  paint('timetable', paintTimetable);
  paintHeading(ctx);
  paint('mill', (c, w, h) => paintArm(c, w, h, 'The Mill'));
  paint('farm', (c, w, h) => paintArm(c, w, h, 'Farm'));
  paint('village', (c, w, h) => paintArm(c, w, h, 'Village'));
  paint('lake', (c, w, h) => paintArm(c, w, h, 'Lake'));
  paint('wheat', (c, w, h) => paintArm(c, w, h, 'Wheat'));
  paint('platform', paintPlatform);
  paint('unleaded', (c, w, h) => paintGrade(c, w, h, '#1c7a3d', 'Unleaded', '95'));
  paint('diesel', (c, w, h) => paintGrade(c, w, h, '#15181a', 'Diesel', 'B7'));
  paint('reading', paintReading);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

let material: THREE.MeshStandardMaterial | null = null;
/** Painted board, lit like the wood round it. Shared; never dispose. */
export function stationSheetMaterial(): THREE.MeshStandardMaterial {
  return (material ??= new THREE.MeshStandardMaterial({
    name: 'station-sheet',
    map: createSheet(),
    roughness: 0.62,
    metalness: 0,
  }));
}

/** A board of its own size at `at`, its face turned by `yaw` from +z. */
export function sheetQuad(
  cell: SheetCell,
  at: readonly [number, number, number],
  yaw: number,
  scale = 1
): THREE.BufferGeometry {
  const [x, y, w, h, wide, high] = SHEET_CELLS[cell];
  const quad = new THREE.PlaneGeometry(wide * scale, high * scale);
  const uv = quad.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (x + uv.getX(i) * w) / SIZE, 1 - (y + (1 - uv.getY(i)) * h) / SIZE);
  return quad.rotateY(yaw).translate(...at);
}

/** The heading "Trains" at `at`, its face turned by `yaw` from +z. */
export function headingQuad(
  at: readonly [number, number, number],
  yaw: number
): THREE.BufferGeometry {
  const [x, y, deep, long, wide, high] = HEADING;
  const quad = new THREE.PlaneGeometry(wide, high);
  const uv = quad.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (x + uv.getY(i) * deep) / SIZE, 1 - (y + uv.getX(i) * long) / SIZE);
  return quad.rotateY(yaw).translate(...at);
}

export function mergeQuads(quads: THREE.BufferGeometry[], name: string): THREE.BufferGeometry {
  const merged = mergeGeometries(quads)!;
  quads.forEach((quad) => quad.dispose());
  merged.name = name;
  return merged;
}
