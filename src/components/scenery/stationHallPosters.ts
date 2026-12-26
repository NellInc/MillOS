import * as THREE from 'three';
import { HALL_FLOOR as F } from '../../constants/stationHallLayout';
import type { HallParts } from './stationHallLight';

/**
 * Travel posters for Riverside Station (art entry F6), in the flat colours of
 * a 1930s railway print: cut shapes laid over one another, no picture files.
 * The names are the places on the departures board.
 */
type Point = readonly [number, number];
interface Layer {
  /** Corners in the picture's own 0 to 1, or a disc. */
  readonly shape: readonly Point[] | { readonly at: Point; readonly r: number };
  readonly colour: string;
}
interface Picture {
  readonly sky: string;
  readonly layers: readonly Layer[];
}

const hill = (heights: readonly number[], colour: string): Layer => ({
  shape: [[0, 0], [1, 0], ...heights.map((h, i): Point => [1 - i / (heights.length - 1), h])],
  colour,
});
const strip = (x0: number, x1: number, y0: number, y1: number, colour: string): Layer => ({
  shape: [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ],
  colour,
});
const rays = (at: Point, colour: string): Layer[] =>
  Array.from({ length: 7 }, (_, i) => {
    const a = 0.25 + i * 0.44;
    const w = 0.09;
    const far = 1.3;
    const clip = ([x, y]: Point): Point => [
      Math.min(1, Math.max(0, x)),
      Math.min(1, Math.max(0, y)),
    ];
    return {
      shape: [
        at,
        clip([at[0] + far * Math.cos(a - w), at[1] + far * Math.sin(a - w)]),
        clip([at[0] + far * Math.cos(a + w), at[1] + far * Math.sin(a + w)]),
      ],
      colour,
    };
  });
/** A blade of a mill's sail. */
const sail = (cx: number, cy: number, a: number, colour: string): Layer => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = (u: number, v: number): Point => [cx + u * c - v * s, cy + (u * s + v * c) * 0.72];
  return { shape: [at(0.05, 0), at(0.36, 0), at(0.36, 0.075), at(0.05, 0.075)], colour };
};

const PICTURES = {
  /** A train on the viaduct, the river under it. */
  valley: {
    sky: '#f3c66b',
    layers: [
      ...rays([0.7, 0.62], '#f7d88f'),
      { shape: { at: [0.7, 0.66], r: 0.115 }, colour: '#e9683a' },
      hill([0.62, 0.74, 0.6, 0.7, 0.56], '#7c93a8'),
      hill([0.5, 0.58, 0.52, 0.6, 0.5], '#3f6d78'),
      hill([0.42, 0.36, 0.4, 0.33, 0.38], '#2c5a45'),
      {
        shape: [
          [0.3, 0],
          [0.86, 0],
          [0.62, 0.2],
          [0.56, 0.36],
          [0.5, 0.36],
          [0.5, 0.2],
        ],
        colour: '#7fb6c4',
      },
      strip(0, 1, 0.42, 0.475, '#e8dcc0'),
      ...[0.06, 0.24, 0.42, 0.6, 0.78, 0.94].map((x) =>
        strip(x - 0.022, x + 0.022, 0.16, 0.42, '#d8c8a4')
      ),
      strip(0.12, 0.27, 0.478, 0.525, '#1f5a42'),
      strip(0.285, 0.44, 0.478, 0.525, '#1f5a42'),
      strip(0.455, 0.6, 0.478, 0.53, '#7a2a22'),
      strip(0.565, 0.585, 0.53, 0.56, '#2a2422'),
      { shape: { at: [0.53, 0.6], r: 0.034 }, colour: '#fbf1da' },
      { shape: { at: [0.46, 0.635], r: 0.045 }, colour: '#fbf1da' },
      { shape: { at: [0.36, 0.66], r: 0.05 }, colour: '#fbf1da' },
    ],
  },
  /** The windmill over its corn. */
  mill: {
    sky: '#8fc3cc',
    layers: [
      { shape: { at: [0.24, 0.84], r: 0.06 }, colour: '#eaf3ea' },
      { shape: { at: [0.32, 0.86], r: 0.075 }, colour: '#eaf3ea' },
      { shape: { at: [0.42, 0.84], r: 0.05 }, colour: '#eaf3ea' },
      hill([0.4, 0.46, 0.38, 0.44, 0.36], '#5d8f6b'),
      {
        shape: [
          [0.5, 0.3],
          [0.8, 0.3],
          [0.73, 0.68],
          [0.57, 0.68],
        ],
        colour: '#f6ecd4',
      },
      {
        shape: [
          [0.65, 0.3],
          [0.8, 0.3],
          [0.73, 0.68],
          [0.65, 0.68],
        ],
        colour: '#d9c39a',
      },
      {
        shape: [
          [0.55, 0.68],
          [0.75, 0.68],
          [0.7, 0.76],
          [0.6, 0.76],
        ],
        colour: '#7a2a22',
      },
      ...[0.35, 1.92, 3.49, 5.06].map((a) => sail(0.62, 0.7, a, '#43240f')),
      hill([0.3, 0.34, 0.31, 0.36, 0.32], '#e2a93a'),
      hill([0.2, 0.25, 0.2, 0.24, 0.22], '#c9812a'),
      {
        shape: [
          [0.36, 0],
          [0.62, 0],
          [0.55, 0.3],
          [0.52, 0.3],
        ],
        colour: '#f3dfae',
      },
    ],
  },
  /** A sail on the lake below the crags. */
  lake: {
    sky: '#f5e3bb',
    layers: [
      { shape: { at: [0.28, 0.78], r: 0.09 }, colour: '#f0a93f' },
      {
        shape: [
          [0, 0.44],
          [1, 0.44],
          [1, 0.62],
          [0.82, 0.8],
          [0.66, 0.6],
          [0.5, 0.7],
          [0.3, 0.52],
          [0.14, 0.6],
          [0, 0.5],
        ],
        colour: '#6a7fa0',
      },
      {
        shape: [
          [0.82, 0.8],
          [0.76, 0.725],
          [0.83, 0.71],
          [0.89, 0.725],
        ],
        colour: '#fbf6e8',
      },
      strip(0, 1, 0, 0.46, '#2f7f8c'),
      strip(0.1, 0.7, 0.38, 0.395, '#8fcfd0'),
      strip(0.3, 0.95, 0.31, 0.325, '#8fcfd0'),
      strip(0.05, 0.5, 0.23, 0.245, '#8fcfd0'),
      {
        shape: [
          [0.44, 0.26],
          [0.72, 0.26],
          [0.66, 0.2],
          [0.5, 0.2],
        ],
        colour: '#7a2a22',
      },
      {
        shape: [
          [0.565, 0.28],
          [0.565, 0.62],
          [0.42, 0.28],
        ],
        colour: '#fbf6e8',
      },
      {
        shape: [
          [0.585, 0.28],
          [0.7, 0.28],
          [0.585, 0.56],
        ],
        colour: '#e9683a',
      },
      {
        shape: [
          [0, 0],
          [0.32, 0],
          [0.2, 0.12],
          [0, 0.17],
        ],
        colour: '#17412f',
      },
    ],
  },
  /** An engine coming straight at you. */
  engine: {
    sky: '#1d3f57',
    layers: [
      ...rays([0.5, 0.42], '#2a5873'),
      { shape: { at: [0.34, 0.84], r: 0.11 }, colour: '#e9dfc4' },
      { shape: { at: [0.5, 0.88], r: 0.1 }, colour: '#f6efdb' },
      { shape: { at: [0.66, 0.85], r: 0.12 }, colour: '#d8ceb2' },
      {
        shape: [
          [0.1, 0],
          [0.9, 0],
          [0.62, 0.3],
          [0.38, 0.3],
        ],
        colour: '#8a6a45',
      },
      {
        shape: [
          [0.24, 0],
          [0.3, 0],
          [0.43, 0.3],
          [0.41, 0.3],
        ],
        colour: '#e6e2d6',
      },
      {
        shape: [
          [0.7, 0],
          [0.76, 0],
          [0.59, 0.3],
          [0.57, 0.3],
        ],
        colour: '#e6e2d6',
      },
      strip(0.2, 0.8, 0.2, 0.29, '#c22a1e'),
      strip(0.455, 0.545, 0.68, 0.8, '#17191a'),
      { shape: { at: [0.5, 0.5], r: 0.235 }, colour: '#17191a' },
      { shape: { at: [0.5, 0.5], r: 0.195 }, colour: '#1f5a42' },
      { shape: { at: [0.5, 0.5], r: 0.05 }, colour: '#d9a848' },
      { shape: { at: [0.27, 0.26], r: 0.045 }, colour: '#d9a848' },
      { shape: { at: [0.73, 0.26], r: 0.045 }, colour: '#d9a848' },
      { shape: { at: [0.5, 0.73], r: 0.04 }, colour: '#fbe7a4' },
    ],
  },
} as const satisfies Record<string, Picture>;

export interface HallPoster {
  readonly picture: keyof typeof PICTURES;
  readonly name: string;
  /** The middle of the sheet, on the wall's face. */
  readonly at: readonly [number, number, number];
  /** Radians about the vertical; 0 faces the south. */
  readonly yaw: number;
  readonly width: number;
}

const EAST_WALL = -Math.PI / 2;
export const HALL_POSTERS: readonly HallPoster[] = [
  { picture: 'valley', name: 'VALLEY JCT', at: [148.75, 3.72, 55.52], yaw: EAST_WALL, width: 0.76 },
  { picture: 'mill', name: 'MILLFORD', at: [148.75, 3.72, 59.26], yaw: EAST_WALL, width: 0.76 },
  { picture: 'lake', name: 'HIGHCREST', at: [144.68, F + 1.98, 52.1], yaw: 0, width: 0.8 },
  { picture: 'engine', name: 'RIVERSIDE', at: [142.6, F + 1.98, 46.05], yaw: 0, width: 0.96 },
  { picture: 'valley', name: 'VALLEY JCT', at: [147.4, F + 1.98, 46.05], yaw: 0, width: 0.96 },
  { picture: 'lake', name: 'HIGHCREST', at: [146.45, F + 1.98, 51.9], yaw: Math.PI, width: 0.96 },
];

export const POSTER_RATIO = 1.5;
/** Where the name goes, as shares of the sheet's height below its middle. */
export const POSTER_NAME_DROP = 0.4;

export function hangPoster(b: HallParts, { picture, at, yaw, width }: HallPoster): void {
  const from = b.parts.length;
  const height = width * POSTER_RATIO;
  const w = width / 2;
  const h = height / 2;
  b.slab([-w - 0.05, -h - 0.05, 0], [w + 0.05, h + 0.05, 0.018], '#43240f', 0.4);
  b.slab([-w - 0.012, -h - 0.012, 0.018], [w + 0.012, h + 0.012, 0.024], '#d9a848', 0.4);
  b.slab([-w, -h, 0.024], [w, h, 0.028], '#f6ecd2', 0.4);
  // The print stops short of the sheet: a margin all round, and the name's band.
  const [x0, x1, y0, y1] = [-w * 0.92, w * 0.92, -h * 0.64, h * 0.95];
  const { sky, layers }: Picture = PICTURES[picture];
  const place = (shape: THREE.Shape, colour: string, order: number) =>
    b.add(new THREE.ShapeGeometry(shape, 14).translate(0, 0, 0.0286 + order * 0.0009), colour);
  const at2 = ([x, y]: Point) => new THREE.Vector2(x0 + x * (x1 - x0), y0 + y * (y1 - y0));
  place(
    new THREE.Shape(
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map((p) => at2(p as unknown as Point))
    ),
    sky,
    0
  );
  layers.forEach(({ shape, colour }, i) => {
    if ('r' in shape) {
      const c = at2(shape.at);
      place(
        new THREE.Shape().absarc(
          c.x,
          c.y,
          shape.r * (x1 - x0),
          0,
          Math.PI * 2,
          false
        ) as THREE.Shape,
        colour,
        i + 1
      );
    } else {
      const outline = shape.map(at2);
      if (THREE.ShapeUtils.isClockWise(outline)) outline.reverse();
      place(new THREE.Shape(outline), colour, i + 1);
    }
  });
  const turn = new THREE.Matrix4().makeRotationY(yaw).setPosition(...at);
  for (const part of b.parts.slice(from)) part.applyMatrix4(turn);
}
