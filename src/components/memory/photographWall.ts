/**
 * The staff room's photographs of good shifts (art entry B25): which picture hangs
 * on which nail, and the frames, all as one shape. No captions (D-012).
 *
 * The pictures are the game's own, already shipped with its front page
 * (`public/landing/media`), so a wall full of them adds nothing to the download;
 * a mill with no past asks for none of them.
 */
import * as THREE from 'three';
import { facilityRoom, roomInterior } from '../facilities/facilityLayout';
import type { Photograph } from '../../simulation/millMemory';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

/** A cut-out of a shipped picture: its file, and the part of it, 0 to 1 from the top left. */
interface Print {
  readonly file: string;
  readonly crop: readonly [x: number, y: number, width: number, height: number];
  /** Pixels of the whole file. */
  readonly size: readonly [number, number];
}

interface Nail extends Print {
  readonly wall: 'west' | 'north';
  /** Along the wall (z on the west wall, x on the north), and up. */
  readonly at: readonly [along: number, y: number];
  /** The print itself, metres wide; its height follows from the cut-out. */
  readonly width: number;
  readonly frame: string;
  /** Radians it has slipped on its nail. */
  readonly slip: number;
  readonly border: number;
  /** Extra light at the enlarger, for a picture taken late in the day; none if left out. */
  readonly lift?: number;
}

const OAK = '#8a6238',
  DARK = '#33271d',
  BLACK = '#1d1e1f',
  GREEN = '#2c4a3d',
  GILT = '#a5803f';

/** Round the two old prints of the first mill, which stay where they are. */
export const NAILS: Readonly<Record<Photograph, Nail>> = {
  'first-load': {
    file: 'delivery-ops.jpg',
    size: [1280, 720],
    crop: [0.02, 0.312, 0.44, 0.688],
    wall: 'west',
    at: [-31.72, 1.63],
    width: 0.36,
    frame: BLACK,
    slip: 0.006,
    border: 0.035,
    lift: 0.9,
  },
  'good-shift': {
    file: 'milling-floor.jpg',
    size: [1152, 648],
    crop: [0.1, 0.16, 0.78, 0.84],
    wall: 'west',
    at: [-30.72, 2.08],
    width: 0.62,
    frame: OAK,
    slip: -0.004,
    border: 0.045,
  },
  'first-programme': {
    file: 'hall-exterior.jpg',
    size: [1152, 648],
    crop: [0.16, 0.1, 0.72, 0.72],
    wall: 'west',
    at: [-31.5, 2.12],
    width: 0.56,
    frame: DARK,
    slip: 0.008,
    border: 0.04,
  },
  'first-harvest': {
    file: 'valley.webp',
    size: [960, 540],
    crop: [0.02, 0.1, 0.8, 0.8],
    wall: 'west',
    at: [-30.02, 2.06],
    width: 0.46,
    frame: GILT,
    slip: 0,
    border: 0.03,
  },
  mended: {
    file: 'hall-light.webp',
    size: [960, 540],
    crop: [0.12, 0.05, 0.5, 0.87],
    wall: 'west',
    at: [-30.7, 1.545],
    width: 0.225,
    frame: GREEN,
    slip: -0.012,
    border: 0.022,
  },
  'a-week': {
    file: 'hall-dusk.jpg',
    size: [1280, 720],
    crop: [0.17, 0.1, 0.72, 0.72],
    wall: 'west',
    at: [-31.13, 2.56],
    width: 0.44,
    frame: BLACK,
    slip: -0.006,
    border: 0.03,
  },
  village: {
    file: 'valley-square-dusk.jpg',
    size: [1080, 607],
    crop: [0.02, 0, 0.72, 0.92],
    wall: 'west',
    at: [-30.36, 2.57],
    width: 0.36,
    frame: OAK,
    slip: 0.005,
    border: 0.032,
  },
  'a-month': {
    file: 'silo.webp',
    size: [1440, 1000],
    crop: [0.5, 0.03, 0.25, 0.6],
    wall: 'north',
    at: [-15.72, 2.14],
    width: 0.25,
    frame: DARK,
    slip: 0.007,
    border: 0.035,
  },
};

/** The sheet all the prints are copied onto: three across, three down, the last left white. */
export const SHEET = { width: 1536, height: 1152, cell: [512, 384] } as const;
const ORDER = Object.keys(NAILS) as Photograph[];
/** Where frames and mounts take their white from. */
const WHITE: readonly [number, number] = [(2.5 * 512) / 1536, (0.5 * 384) / 1152];

/** Height of a print over its width. */
export function printShape({ size, crop }: Print): number {
  return (size[1] * crop[3]) / (size[0] * crop[2]);
}

/** A print's place on the sheet in pixels from the top left, its own shape kept. */
export function sheetPlace(kind: Photograph) {
  const i = ORDER.indexOf(kind);
  const [w, h] = SHEET.cell;
  const shape = printShape(NAILS[kind]);
  const width = Math.min(w - 4, Math.floor((h - 4) / shape));
  return {
    x: (i % 3) * w + 2,
    y: Math.floor(i / 3) * h + 2,
    width,
    height: Math.floor(width * shape),
  };
}

const DEPTH = 0.024;
const RAIL = 0.026;

/** One framed print, facing +z with its back at z 0 and its middle at the origin. */
function framed(kind: Photograph): THREE.BufferGeometry {
  const nail = NAILS[kind];
  const g = new PlotGeometry();
  const w = nail.width / 2,
    h = (nail.width * printShape(nail)) / 2;
  const outer = [w + nail.border + RAIL, h + nail.border + RAIL] as const;
  // Four mitred rails: an outer face, a bevel that catches the lamp, and an inner lip.
  const steps: readonly (readonly [inset: number, z: number])[] = [
    [0, 0],
    [0, DEPTH * 0.75],
    [0.005, DEPTH],
    [RAIL * 0.55, DEPTH * 0.92],
    [RAIL, DEPTH * 0.55],
    [RAIL, 0.008],
  ];
  const corner = (inset: number, z: number, k: number): [number, number, number] => [
    (k === 0 || k === 3 ? -1 : 1) * (outer[0] - inset),
    (k < 2 ? -1 : 1) * (outer[1] - inset),
    z,
  ];
  for (let side = 0; side < 4; side++)
    for (let s = 1; s < steps.length; s++) {
      const [a, b] = [steps[s - 1], steps[s]];
      const next = (side + 1) % 4;
      const q = [
        corner(a[0], a[1], side),
        corner(a[0], a[1], next),
        corner(b[0], b[1], next),
        corner(b[0], b[1], side),
      ];
      const face = new THREE.BufferGeometry();
      face.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [0, 1, 2, 0, 2, 3].flatMap((i) => q[i]),
          3
        )
      );
      face.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(12), 2));
      face.computeVertexNormals();
      g.add(face, nail.frame);
    }
  // The mount, with its cut edge a shade lighter round the print.
  const flat = (width: number, height: number, z: number, colour: string) =>
    g.add(new THREE.PlaneGeometry(width, height).translate(0, 0, z), colour);
  flat((outer[0] - RAIL) * 2, (outer[1] - RAIL) * 2, 0.008, '#e9e2d2');
  flat(w * 2 + 0.007, h * 2 + 0.007, 0.0095, '#fbf8f0');
  const frame = g.finish();
  const uv = frame.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ...WHITE);

  const picture = new PlotGeometry();
  picture.add(new THREE.PlaneGeometry(w * 2, h * 2).translate(0, 0, 0.011), '#ffffff');
  const print = picture.finish();
  const at = sheetPlace(kind);
  const own = print.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < own.count; i++)
    own.setXY(
      i,
      (at.x + 0.5 + own.getX(i) * (at.width - 1)) / SHEET.width,
      1 - (at.y + 0.5 + (1 - own.getY(i)) * (at.height - 1)) / SHEET.height
    );
  const both = new PlotGeometry();
  both.parts = [frame, print];
  return both.finish().rotateZ(nail.slip);
}

/** The photographs that hang, as one shape in the hall's own frame. */
export function buildPhotographs(kinds: readonly Photograph[]): THREE.BufferGeometry | null {
  if (kinds.length === 0) return null;
  const room = roomInterior(facilityRoom('staff-room'));
  const wall = new PlotGeometry();
  wall.parts = kinds.map((kind) => {
    const { wall: on, at } = NAILS[kind];
    const picture = framed(kind);
    return on === 'west'
      ? picture.rotateY(Math.PI / 2).translate(room.minX + 0.001, at[1], at[0])
      : picture.rotateY(Math.PI).translate(at[0], at[1], room.maxZ - 0.001);
  });
  const g = wall.finish();
  // The rooms' own lamplight falls on them as on the wall (`withRoomGlow`).
  const lit = new Float32Array(g.getAttribute('position').count).fill(1);
  g.setAttribute('glow', new THREE.BufferAttribute(lit, 1));
  return g;
}

/** Copies a print onto the sheet, a little faded: the blacks lifted, the paper warmed. */
export function paintPrint(
  pen: CanvasRenderingContext2D,
  image: CanvasImageSource,
  kind: Photograph
): void {
  const { crop, size, lift = 0 } = NAILS[kind];
  const { x, y, width, height } = sheetPlace(kind);
  pen.save();
  pen.beginPath();
  pen.rect(x, y, width, height);
  pen.clip();
  pen.imageSmoothingQuality = 'high';
  const print = () =>
    pen.drawImage(
      image,
      crop[0] * size[0],
      crop[1] * size[1],
      crop[2] * size[0],
      crop[3] * size[1],
      x,
      y,
      width,
      height
    );
  print();
  if (lift > 0) {
    pen.globalCompositeOperation = 'lighter';
    pen.globalAlpha = lift;
    print();
    pen.globalAlpha = 1;
  }
  pen.globalCompositeOperation = 'lighten';
  pen.fillStyle = '#2a2622';
  pen.fillRect(x, y, width, height);
  pen.globalCompositeOperation = 'source-over';
  pen.fillStyle = 'rgba(236, 214, 170, 0.1)';
  pen.fillRect(x, y, width, height);
  pen.restore();
}
