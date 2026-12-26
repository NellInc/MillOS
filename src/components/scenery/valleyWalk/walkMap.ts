/**
 * The map on the valley walk's two boards (art entry E9), drawn from the walk's own
 * points, so a path that moves moves on the map. North is up. The words are painted
 * signs: English, never translated.
 */
import { SITE_LAYOUT } from '../../../constants/siteLayout';
import { VALLEY_WALK, VALLEY_WALK_LENGTH, WALK_BENCHES } from '../../../constants/valleyWalk';
import { fillBlock, fillRings, ink, stampGrain, stampText } from '../../../textures/millStamps';
import type { Ink, StampSheet } from '../../../textures/millStamps';

/** Sheet pixels. The board's face has the same shape. */
export const MAP = { width: 780, height: 552, head: 78, margin: 14 } as const;
/** World metres: what lies in the middle of the drawn part, and pixels to a metre. */
const MIDDLE = { x: -20, z: 50 } as const;
const SCALE = 1.58;

const LAND = ink('#d3dcb6');
const WOOD = ink('#93ab76');
const WATER = ink('#7fb3bd');
const SHORE = ink('#5b8f9b');
const ROAD = ink('#f7f1df');
const KERB = ink('#a9a68f');
const ROOF = ink('#b1583f');
const STONE = ink('#94876f');
const WHEAT = ink('#e0b850');
const GREEN = ink('#1d4a39');
const CREAM = ink('#f4eedd');

/** A place in the valley on the map, in sheet pixels from its top left. */
export const onMap = (x: number, z: number): [number, number] => [
  MAP.width / 2 + (x - MIDDLE.x) * SCALE,
  (MAP.height + MAP.head - MAP.margin) / 2 + (z - MIDDLE.z) * SCALE,
];

type Way = readonly (readonly [number, number])[];
const ROADS: readonly { way: Way; width: number }[] = [
  {
    way: [
      [-242, 140],
      [12, 140],
    ],
    width: 6,
  },
  {
    way: [
      [20, 155],
      [36, 151],
      [39.5, 143],
      [39.5, 100],
      [48, 92.5],
      [215, 92.5],
    ],
    width: 6,
  },
  {
    way: [
      [20, 215],
      [20, 50],
    ],
    width: 13,
  },
];
/** Middle and half size of what a walker would know the place by. */
const HOUSES: readonly (readonly [number, number, number, number])[] = [
  [-170, 5, 4, 4],
  [-170, -10, 4, 4],
  [-168, 40, 4, 6],
  [-165, 55, 4, 4],
  [-165, -35, 4, 4],
  [-165, -50, 4, 4],
  [-215, -15, 4, 5],
  [-210, 30, 4, 4],
  [-215, 45, 4, 4],
  [-215, -35, 4, 4],
  [-8, 161, 5, 10],
  [75, 120, 5, 6],
  [87, 109, 3.5, 3.5],
  [-75, 104, 7, 9],
];

export function paintWalkMap(sheet: StampSheet, left: number, top: number) {
  const { width, height, head, margin } = MAP;
  const inner = {
    x0: left + margin,
    x1: left + width - margin,
    y0: top + head,
    y1: top + height - margin,
  };
  const put = (x: number, z: number): [number, number] => {
    const [px, py] = onMap(x, z);
    return [left + px, top + py];
  };
  const hold = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  /** A closed outline in pixels, held inside the frame. */
  const shape = (points: Way, colour: Ink, strength = 1) =>
    fillRings(
      sheet,
      [points.flatMap(([x, y]) => [hold(x, inner.x0, inner.x1), hold(y, inner.y0, inner.y1)])],
      0,
      0,
      1,
      colour,
      strength
    );
  const block = (x: number, z: number, hx: number, hz: number, colour: Ink, grow = 0) => {
    const [a, b] = put(x - hx, z - hz);
    const [c, d] = put(x + hx, z + hz);
    shape(
      [
        [a - grow, b - grow],
        [c + grow, b - grow],
        [c + grow, d + grow],
        [a - grow, d + grow],
      ],
      colour
    );
  };
  const oval = (px: number, py: number, rx: number, ry: number, colour: Ink, strength = 1) =>
    shape(
      Array.from({ length: 36 }, (_, i) => [
        px + rx * Math.cos((i * Math.PI) / 18),
        py + ry * Math.sin((i * Math.PI) / 18),
      ]),
      colour,
      strength
    );
  const line = (way: Way, thick: number, colour: Ink) => {
    const px = way.map(([x, z]) => put(x, z));
    px.forEach(([x, y], i) => {
      oval(x, y, thick / 2, thick / 2, colour);
      const next = px[i + 1];
      if (!next) return;
      const far = Math.hypot(next[0] - x, next[1] - y) || 1;
      const [nx, ny] = [(((next[1] - y) / far) * thick) / 2, (((next[0] - x) / far) * -thick) / 2];
      shape(
        [
          [x + nx, y + ny],
          [next[0] + nx, next[1] + ny],
          [next[0] - nx, next[1] - ny],
          [x - nx, y - ny],
        ],
        colour
      );
    });
  };
  const word = (text: string, x: number, z: number, cap = 16, colour: Ink = GREEN) => {
    const [px, py] = put(x, z);
    stampText(sheet, text, px, py - cap / 2, cap, colour, 0.12);
  };

  // The head: the walk's name on its own green.
  fillBlock(sheet, left, top, width, height, GREEN);
  stampGrain(sheet, left + margin + 22, top + 18, 44, CREAM);
  stampText(sheet, 'THE VALLEY WALK', left + 282, top + 24, 32, CREAM, 0.1);
  const km = `${(VALLEY_WALK_LENGTH / 1000).toFixed(1)} KM`;
  stampText(sheet, km, left + width - 84, top + 27, 26, CREAM, 0.1);
  fillBlock(sheet, inner.x0, inner.y0, inner.x1 - inner.x0, inner.y1 - inner.y0, LAND);

  // Woods at the edges, water, roads, roofs.
  const chance = (n: number) => {
    const v = Math.sin(n * 127.1) * 43758.5453;
    return v - Math.floor(v);
  };
  const woods = [
    { x: -245, z: 168, wide: 90, deep: 50, trees: 26 },
    { x: -150, z: 178, wide: 80, deep: 36, trees: 20 },
    { x: -248, z: 66, wide: 26, deep: 90, trees: 18 },
    { x: -248, z: -98, wide: 40, deep: 34, trees: 14 },
    { x: 165, z: -30, wide: 50, deep: 95, trees: 30 },
    { x: 150, z: 160, wide: 65, deep: 55, trees: 30 },
    { x: -95, z: -98, wide: 40, deep: 26, trees: 12 },
  ];
  let seed = 1;
  for (const { x, z, wide, deep, trees } of woods)
    for (let i = 0; i < trees; i++) {
      const [px, py] = put(x + chance(seed++) * wide, z + chance(seed++) * deep);
      const size = 5 + chance(seed++) * 4;
      oval(px, py, size, size * 0.92, WOOD, 0.85);
    }
  const { canal, canalBranch, lake, ponds } = SITE_LAYOUT.exteriorFeatures;
  const [cx, , cz] = canal.position;
  block(cx, cz, canal.width / 2, canal.length / 2, SHORE, 2);
  block(canalBranch.position[0], canalBranch.position[2], 10, 14, SHORE, 2);
  block(canalBranch.position[0], canalBranch.position[2], 10, 14, WATER);
  block(cx, cz, canal.width / 2, canal.length / 2, WATER);
  const pools = [
    { at: put(lake.position[0], lake.position[2]), rx: 20.5 * SCALE, ry: 15.5 * SCALE },
    ...ponds.map((p) => ({
      at: put(p.position[0], p.position[2]),
      rx: p.radius * SCALE,
      ry: p.radius * SCALE,
    })),
  ];
  for (const { at, rx, ry } of pools) {
    oval(at[0], at[1], rx + 2, ry + 2, SHORE);
    oval(at[0], at[1], rx, ry, WATER);
  }
  for (const { way, width: thick } of ROADS) line(way, thick + 3, KERB);
  for (const { way, width: thick } of ROADS) line(way, thick, ROAD);
  block(76, 172, 25, 17, WHEAT);
  for (let i = -3; i <= 3; i++) block(76 + i * 7, 172, 0.5, 17, ink('#c79c35'));
  block(0, 2, 45, 48, ROOF);
  for (const [x, w] of [
    [0, 45],
    [-22, 1],
    [22, 1],
  ])
    block(x, 2, w, w === 45 ? 1 : 48, ink('#93432f'));
  for (const [x, z, hx, hz] of HOUSES) block(x, z, hx, hz, ROOF);
  block(-190, -42, 4, 9, STONE); // the church
  block(-190, 20, 7, 7, STONE); // the town hall

  // The two windmills, as a map has them: a tower and four sails.
  for (const [x, z] of [
    [61, 134],
    [-168, -75],
  ]) {
    const [px, py] = put(x, z);
    for (const s of [1, -1])
      shape(
        [
          [px - 12, py - s * 12 - 2],
          [px + 12, py + s * 12 - 2],
          [px + 12, py + s * 12 + 2],
          [px - 12, py - s * 12 + 2],
        ],
        GREEN
      );
    oval(px, py, 5.5, 5.5, CREAM);
    oval(px, py, 3.5, 3.5, GREEN);
  }

  // The walk itself, over everything, and its seats.
  line(VALLEY_WALK, 11, CREAM);
  line(VALLEY_WALK, 6.5, GREEN);
  for (const { x, z } of WALK_BENCHES) {
    const [px, py] = put(x, z);
    oval(px, py, 6, 6, GREEN);
    oval(px, py, 3.5, 3.5, CREAM);
  }

  word('MILL', 0, -21, 26, CREAM);
  word('VILLAGE', -217, 3);
  word('LOCK', -103, 50);
  word('POND', -79, 87);
  word('MEADOW', -72, 150);
  word('BUS STOP', -48, 187);
  word('WHEAT', 77, 172, 14);
  word('FARM', 65, 105);
  word('LAKE', 120, 120, 14);
}
