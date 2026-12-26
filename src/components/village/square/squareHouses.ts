import * as THREE from 'three';
import { LOAF_ON } from '../../../constants/loafPlaces';
import { END_SQUARE } from './endSquare';
import { SQUARE_DOORS, SQUARE_HOUSES, SQUARE_PASSAGE, type SquareHouseId } from './squarePlan';
import { BRICK, chance, curve, headOf, opening, type V2 } from './houseMesh';
import { coursedSlope, ridgeTiles, tiledSlope } from './tiledRoof';
import {
  awning,
  chimney,
  cornice,
  CREAM,
  dormer,
  downpipe,
  gableRoof,
  House,
  IRON,
  leadCap,
  quoins,
  sash,
  SHOP_TOP,
  shopfront,
  shopRoom,
  shutters,
  streetRoof,
  windowBox,
  type Masonry,
} from './squareJoinery';
import {
  bayTree,
  doorMat,
  hardware,
  lanternBracket,
  stand,
  teaTable,
  tradeSign,
  windowGoods,
} from './squareStreetware';
import { boardField, boardUv, type Board } from './squareLettering';
import { chip, paneUv } from './squarePrint';
import { backDoor, soilPipe } from './yardKit';
import { passageWork } from './passageWork';
import { SHOPS_KEEP_HOURS } from './shopHours';
import { wedgeStones } from './wedgeStones';

/** Under the pavement, so that no wall shows its foot on uneven cobbles. */
const FOOT = -0.12;
const CLAY = ['#a04c36', '#8d4030', '#b05d40', '#80392c', '#a5573c'] as const;
const PAN = ['#b9573a', '#a94a31', '#c66645', '#9c432d'] as const;
const SLATE = ['#46525d', '#3c4750', '#525e68', '#4a5160', '#3a4249'] as const;

/** The joinery of each door, for the leaf that hangs in it. */
export const DOOR_PAINT: Readonly<Record<SquareHouseId, readonly [string, string]>> = {
  butcher: ['#2f4a3d', '#4a6857'],
  books: ['#1f4a47', '#35666a'],
  post: ['#8f2a25', '#ab463a'],
  baker: ['#6b3c43', '#85565b'],
  provisions: ['#223f58', '#3a5a76'],
  ironmonger: ['#a06f28', '#c08d42'],
  tearooms: ['#33595c', '#4f7a7a'],
};

const box = (x0: number, x1: number, y0: number, y1: number): V2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** A side or back wall: an outline, its windows, and nothing else. */
function plain(house: House, wall: Masonry, outline: V2[], holes: V2[][]) {
  house[wall.layer].wall(outline, holes, 0, wall.colour);
}

/** A stone plinth along the foot of a wall. */
const plinth = (house: House, x0: number, x1: number, colour = '#a69c86') =>
  house.trim.block(x0, x1, FOOT, 0.42, 0, 0.055, colour, 'bk');

/** Fascia board, cornice and end brackets over a shopfront. */
function fascia(house: House, x0: number, x1: number, paint: string, board?: Board) {
  const m = house.trim;
  const top = board ? 3.22 : 3.66;
  m.block(x0, x1, SHOP_TOP, top, 0, 0.13, paint, 'k');
  m.block(x0 - 0.03, x1 + 0.03, top, top + 0.07, 0, 0.2, paint, 'k');
  m.block(x0 - 0.09, x1 + 0.09, top + 0.07, top + 0.13, 0, 0.27, CREAM, 'k');
  if (!board) return;
  for (const x of [x0 + 0.08, x1 - 0.08])
    m.block(x - 0.08, x + 0.08, SHOP_TOP - 0.12, top, 0.13, 0.21, paint, 'k');
  const [a, b] = [x0 + 0.2, x1 - 0.2];
  // Lettering keeps its own proportions, so a long board carries plain ends.
  const wide = Math.min(b - a, (top - SHOP_TOP - 0.1) * 8);
  const middle = (a + b) / 2;
  const [y0, y1] = [SHOP_TOP + 0.05, top - 0.05];
  m.block(a, b, y0, y1, 0.13, 0.142, boardField(board), 'k');
  house.lettering.quad(
    [middle - wide / 2, y0 + 0.01, 0.146],
    [middle + wide / 2, y0 + 0.01, 0.146],
    [middle + wide / 2, y1 - 0.01, 0.146],
    [middle - wide / 2, y1 - 0.01, 0.146],
    '#ffffff',
    1,
    boardUv(board)
  );
}

/** The pentagon at the end of a house whose ridge runs along the street. */
function endWall(
  house: House,
  wall: Masonry,
  eaves: number,
  ridge: number,
  holes: V2[][],
  from = FOOT
) {
  const half = house.plan.depth / 2;
  plain(
    house,
    wall,
    [
      [-half, from],
      [half, from],
      [half, eaves],
      [0, ridge],
      [-half, eaves],
    ],
    holes
  );
}

/** White boards along the slopes of an end wall, under the last tiles. */
function verge(house: House, eaves: number, ridge: number, colour = CREAM) {
  const half = house.plan.depth / 2;
  const run = Math.hypot(half, ridge - eaves);
  const [c, s] = [half / run, (ridge - eaves) / run];
  house.trim.moulding(
    [
      [-half - 0.3 * c, eaves - 0.3 * s],
      [0, ridge],
      [half + 0.3 * c, eaves - 0.3 * s],
    ],
    -0.17,
    0.03,
    0,
    0.09,
    colour,
    'k'
  );
}

const backWindows = (
  house: House,
  wall: Masonry,
  at: readonly (readonly [number, number])[],
  w = 0.9
) =>
  at.map(([x, y], i) =>
    sash(house, wall, {
      x,
      y,
      w,
      h: 1.32,
      head: 'soldier',
      arch: wall.layer === 'brick' ? '#a9543a' : '#d8ccb0',
      pane: i % 2 ? 'dark' : 'blind',
    })
  );

/** Fieldgate Butchers: red brick, dormers, glazed tiles, and hams in the window. */
function butcher(house: House) {
  const brick: Masonry = { layer: 'brick', colour: BRICK.red };
  const half = house.plan.width / 2;
  const [paint, panel] = DOOR_PAINT.butcher;
  const { x: door } = SQUARE_DOORS.butcher;
  const EAVES = 6.02,
    RIDGE = 8.1;
  const front = [
    shopfront(house, {
      x0: -half + 0.09,
      x1: half - 0.09,
      door,
      window: [-0.98, 2.42],
      paint,
      panel,
      riser: 'tile',
      tile: '#ece5d2',
      mullions: 2,
    }),
    ...[-1.72, 0, 1.72].map((x, i) =>
      sash(house, brick, {
        x,
        y: 3.98,
        h: 1.42,
        w: 1.02,
        head: 'soldier',
        arch: '#c4603f',
        pane: (['open', 'blind', 'open'] as const)[i],
      })
    ),
  ];
  plain(house, brick, box(-half, half, FOOT, EAVES), front);
  fascia(house, -half + 0.03, half - 0.03, paint);
  // Brick dentils under a cream eaves course.
  for (let i = 0; i < 22; i++) {
    const x = -half + 0.08 + (i * (house.plan.width - 0.28)) / 21;
    house.brick.block(x, x + 0.12, 5.7, 5.82, 0, 0.07, brick.colour, 'kt');
  }
  cornice(
    house,
    -half,
    half,
    5.82,
    [
      [0.08, 0.09],
      [0.08, 0.16],
    ],
    CREAM
  );
  for (const x of [-0.86, 0.86]) {
    house.trim.block(x - 0.16, x + 0.16, 4.35, 4.39, 0, 0.025, IRON, 'k');
    house.trim.block(x - 0.02, x + 0.02, 4.2, 4.54, 0, 0.03, IRON, 'k');
  }
  shopRoom(house, {
    x0: -half + 0.12,
    x1: half - 0.12,
    top: 2.6,
    back: -2.6,
    wall: 'butcher',
    floor: 'tilefloor',
    lamps: [-1.4, 0.2, 1.7],
    counter: [-0.5, 2.3],
    counterFront: 'white',
  });
  windowGoods(house, 'butcher', -0.96, 2.4, 0.74);
  awning(house, -half + 0.06, half - 0.06, {
    top: 2.85,
    drop: 0.17,
    reach: 0.86,
    colours: ['#4f8a66', '#efe8d4'],
  });
  streetRoof(house, {
    eaves: EAVES,
    ridge: RIDGE,
    x0: -half - 0.1,
    x1: half,
    tile: 0.27,
    course: 0.27,
    colours: CLAY,
    seed: 2,
  });
  for (const [i, x] of [-1.25, 1.25].entries())
    dormer(house, {
      x,
      y: 6.42,
      z: -0.42,
      w: 1.24,
      h: 0.98,
      rise: 0.46,
      reach: 1.7,
      pane: i ? 'dark' : 'open',
      paint: '#e6dcc3',
      tiles: CLAY,
      seed: 5 + i,
    });
  house.facing('left', () => {
    endWall(house, brick, EAVES, RIDGE, [
      sash(house, brick, { x: 0.75, y: 1.0, h: 1.3, w: 0.95, head: 'soldier', pane: 'drawn' }),
      sash(house, brick, { x: -0.85, y: 4.0, h: 1.35, w: 0.95, head: 'soldier', pane: 'open' }),
      sash(house, brick, { x: 0.85, y: 4.0, h: 1.35, w: 0.95, head: 'soldier', pane: 'dark' }),
    ]);
    plinth(house, -house.plan.depth / 2, house.plan.depth / 2);
    verge(house, EAVES, RIDGE);
  });
  house.facing('right', () => endWall(house, brick, EAVES, RIDGE, [], 5));
  house.facing('back', () => {
    plain(house, brick, box(-half, half, FOOT, EAVES), [
      backDoor(house, brick, 1.52, '#3f5f4c'),
      ...backWindows(house, brick, [
        [-1.38, 1.02],
        [-1.38, 3.98],
        [1.38, 3.98],
      ]),
    ]);
    plinth(house, -half, 0.95);
    plinth(house, 2.09, half);
    downpipe(house, 0.12 - half, 5.6);
    soilPipe(house, 0.62, 0.98, 3.5, 5.5);
  });
  chimney(house, {
    x: -half + 0.5,
    z: -house.plan.depth / 2,
    from: 6.6,
    to: 9.15,
    w: 0.52,
    d: 1.15,
    wall: brick,
    pots: 1,
  });
  chimney(house, {
    x: half - 0.35,
    z: -house.plan.depth / 2 - 0.5,
    from: 6.6,
    to: 8.9,
    w: 0.6,
    d: 0.9,
    wall: brick,
    pots: 2,
  });
  lanternBracket(house, -2.36, 2.11, 0.288);
  tradeSign(house, 'cleaver', -half + 0.16, 4.7);
  bayTree(house, 2.36, 0.5);
  stand(house, 0.72, 0.42, ['#f0dcb8', '#c98a62'], true);
  doorMat(house, door);
}

/** Lock & Lantern Books: a tall brown-brick canal house with a neck gable and a hoist. */
function books(house: House) {
  const brick: Masonry = { layer: 'brick', colour: BRICK.brown };
  const half = house.plan.width / 2;
  const [paint, panel] = DOOR_PAINT.books;
  const SHOULDER = 7.28,
    NECK = 0.8;
  const claw = (side: 1 | -1): V2[] => {
    const line: V2[] = [
      [side * (half - 0.06), SHOULDER + 0.16],
      ...curve(
        [side * (half - 0.06), SHOULDER + 0.16],
        [side * 0.98, SHOULDER + 0.22],
        [side * (NECK + 0.02), SHOULDER + 0.75],
        [side * NECK, SHOULDER + 1.55],
        8
      ),
    ];
    return line;
  };
  const right = claw(1),
    left = claw(-1);
  const TOP = 9.72;
  const outline: V2[] = [
    [-half, FOOT],
    [half, FOOT],
    [half, SHOULDER + 0.16],
    ...right,
    [NECK, TOP],
    [-NECK, TOP],
    ...left.slice().reverse(),
    [-half, SHOULDER + 0.16],
  ];
  const { x: door } = SQUARE_DOORS.books;
  const hatch = opening(-0.4, 0.4, 7.62, 8.62, 0.22);
  const stone = '#dccda8';
  const holes = [
    shopfront(house, {
      x0: -half + 0.1,
      x1: half - 0.1,
      door,
      window: [-1.42, 0.02],
      paint,
      panel,
      mullions: 2,
    }),
    ...[-0.78, 0.78].map((x, i) =>
      sash(house, brick, { x, y: 3.92, h: 1.5, w: 0.96, stone, pane: i ? 'drawn' : 'open' })
    ),
    ...[-0.78, 0.78].map((x, i) =>
      sash(house, brick, { x, y: 5.9, h: 1.1, w: 0.96, stone, pane: i ? 'open' : 'dark' })
    ),
    hatch,
  ];
  plain(house, brick, outline, holes);
  // The loft doors under the hoist.
  house.brick.reveal(hatch, 0, -0.1, brick.colour);
  house.trim.block(-0.4, 0.4, 7.62, 8.86, -0.12, -0.1, panel, 'lrtbk');
  for (const x of [-0.4, 0, 0.4])
    house.trim.block(x - 0.03, x + 0.03, 7.62, 8.8, -0.1, -0.06, paint, 'btk');
  for (const y of [7.85, 8.42]) house.trim.block(-0.36, 0.36, y, y + 0.05, -0.1, -0.07, IRON, 'k');
  house.trim.moulding(headOf(hatch), 0, 0.12, 0, 0.05, stone, 'k');
  house.trim.block(-0.5, 0.5, 7.52, 7.62, -0.1, 0.09, stone, 'k');
  house.trim.block(-0.07, 0.07, 9.0, 9.16, -0.2, 0.92, '#5e4027', 'k');
  house.trim.add(
    new THREE.TorusGeometry(0.07, 0.022, 5, 10).rotateY(Math.PI / 2).translate(0, 8.9, 0.8),
    IRON
  );
  house.trim.bar([0, 8.32, 0.8], [0, 8.85, 0.8], 0.02, '#a58a5c');
  house.trim.add(
    new THREE.TorusGeometry(0.05, 0.016, 4, 8, Math.PI * 1.4)
      .rotateX(Math.PI)
      .translate(0, 8.28, 0.8),
    IRON
  );
  // Sandstone claws up the shoulders, a cornice, and a rounded pediment.
  for (const line of [left, right.slice().reverse()])
    house.trim.moulding(line, -0.17, 0.05, -0.2, 0.07, stone);
  for (const side of [-1, 1]) {
    const at = side * (half - 0.12);
    house.trim.add(
      new THREE.SphereGeometry(0.15, 10, 7).translate(at, SHOULDER + 0.42, -0.06),
      stone
    );
    house.trim.block(at - 0.12, at + 0.12, SHOULDER + 0.16, SHOULDER + 0.29, -0.2, 0.1, stone, 'b');
  }
  cornice(
    house,
    -half,
    half,
    SHOULDER - 0.06,
    [
      [0.09, 0.07],
      [0.1, 0.13],
    ],
    stone
  );
  cornice(
    house,
    -NECK - 0.04,
    NECK + 0.04,
    TOP - 0.02,
    [
      [0.07, 0.08],
      [0.08, 0.16],
    ],
    stone
  );
  const crown = opening(-NECK - 0.02, NECK + 0.02, TOP + 0.12, TOP + 0.13, 0.52, 10);
  house.trim.wall(crown, [], 0.03, stone);
  house.trim.wall(crown, [], -0.2, stone, -1);
  house.trim.moulding(headOf(crown), 0, 0.09, -0.22, 0.13, stone, 'lr');
  house.trim.add(
    new THREE.SphereGeometry(0.17, 12, 8).scale(1, 1, 0.4).translate(0, TOP + 0.34, 0.05),
    '#b98f3f'
  );
  house.trim.block(-0.09, 0.09, TOP + 0.68, TOP + 0.82, -0.14, 0.06, stone, 'b');
  house.trim.add(new THREE.SphereGeometry(0.11, 9, 7).translate(0, TOP + 0.92, -0.04), stone);
  house.brick.block(-NECK, NECK, SHOULDER, TOP, -0.2, -0.19, brick.colour, 'tbf');
  fascia(house, -half + 0.03, half - 0.03, paint, 'books');
  shopRoom(house, {
    x0: -half + 0.12,
    x1: half - 0.12,
    top: 2.6,
    back: -2.2,
    wall: 'books',
    floor: 'floor',
    lamps: [-0.7, 0.8],
    counter: [-1.4, -0.1],
    counterFront: 'dark',
  });
  windowGoods(house, 'books', -1.4, 0, 0.74);
  gableRoof(house, {
    eaves: 7.02,
    ridge: 8.62,
    front: -0.12,
    back: -house.plan.depth,
    half,
    over: 0.02,
    tile: 0.27,
    course: 0.27,
    colours: CLAY,
    seed: 11,
  });
  for (const side of ['left', 'right'] as const)
    house.facing(side, () =>
      plain(house, brick, box(-house.plan.depth / 2, house.plan.depth / 2, 5.4, 7.06), [])
    );
  house.facing('back', () =>
    plain(
      house,
      brick,
      [
        [-half, FOOT],
        [half, FOOT],
        [half, 7.0],
        [0, 8.6],
        [-half, 7.0],
      ],
      backWindows(house, brick, [
        [-0.8, 1.02],
        [0.8, 3.92],
        [-0.8, 3.92],
        [0, 5.75],
      ])
    )
  );
  chimney(house, { x: 0.95, z: -3.5, from: 7, to: 9.6, w: 0.62, d: 0.5, wall: brick, pots: 2 });
  tradeSign(house, 'book', -half + 0.14, 4.95);
}

/** A flagged walk through the arch between two margins of setts, 14 mm proud of them. */
function flags(house: House, middle: number) {
  const FLAG = ['#a39b8a', '#978f7f', '#aca493', '#9c9484', '#8f8878'] as const;
  const [from, to, half] = [1.5, -house.plan.depth - 0.5, 0.76];
  const rows = 9;
  for (let row = 0; row < rows; row++) {
    const z1 = from + ((to - from) * row) / rows,
      z0 = from + ((to - from) * (row + 1)) / rows;
    const split = middle + (row % 2 ? 0.17 : -0.2) + 0.1 * (chance(row, 5) - 0.5);
    for (const [k, [a, b]] of [
      [middle - half, split],
      [split, middle + half],
    ].entries())
      house.trim.block(
        a + 0.006,
        b - 0.006,
        0,
        0.014,
        z0 + 0.006,
        z1 - 0.006,
        FLAG[Math.floor(chance(row * 2 + k, 9) * FLAG.length)],
        'b'
      );
  }
}

/**
 * The way through as it was: a limewashed vault over a painted dado, with a lantern in
 * the middle. ART finShops: goes when finShops is on for good (`passageWork`).
 */
function limewashedWay(house: House, arch: V2[], stone: string) {
  const { x: way, halfWidth, height } = SQUARE_PASSAGE;
  const depth = house.plan.depth;
  const ring = headOf(arch);
  const lime = '#e4dcc6';
  house.trim.reveal(arch, 0, -depth, lime, 0.74);
  for (const side of [-1, 1] as const) {
    const x = way + side * halfWidth;
    const [a, b] = side < 0 ? [x, x + 0.03] : [x - 0.03, x];
    house.trim.block(a, b, 0, 1.02, -depth, 0, '#6f8276', side < 0 ? 'lb' : 'rb');
    house.trim.block(
      side < 0 ? a : a - 0.02,
      side < 0 ? b + 0.02 : b,
      1.02,
      1.09,
      -depth,
      0,
      stone,
      side < 0 ? 'l' : 'r'
    );
  }
  for (const z of [-0.5, -depth / 2, -depth + 0.5])
    house.trim.moulding(ring, -0.13, 0, z - 0.12, z + 0.12, stone, 't');
  const lampY = height - 0.72;
  house.trim.bar([way, lampY + 0.2, -depth / 2 + 0.6], [way, height, -depth / 2 + 0.6], 0.02, IRON);
  house.trim.add(
    new THREE.ConeGeometry(0.17, 0.13, 6).translate(way, lampY + 0.2, -depth / 2 + 0.6),
    IRON
  );
  house.trim.add(
    new THREE.CylinderGeometry(0.09, 0.05, 0.05, 6).translate(way, lampY - 0.15, -depth / 2 + 0.6),
    IRON
  );
  house.print.add(
    new THREE.CylinderGeometry(0.115, 0.085, 0.25, 6).translate(way, lampY, -depth / 2 + 0.6),
    '#ffffff',
    chip('lamp')
  );
}

/** The wedges over the way through; the opening has two steps to each. */
const ARCH_STONES = 13;

/** The post office, over the way through to the gardens. Plaster, stone and a parapet. */
function post(house: House) {
  const wall: Masonry = { layer: 'trim', colour: '#c3cfc3' };
  const half = house.plan.width / 2;
  const [paint, panel] = DOOR_PAINT.post;
  const { x: door } = SQUARE_DOORS.post;
  const { x: way, halfWidth, spring, height } = SQUARE_PASSAGE;
  const TOP = 6.95;
  const stone = '#e8dfc6';
  const arch = opening(
    way - halfWidth,
    way + halfWidth,
    FOOT + 0.02,
    spring,
    height - spring,
    END_SQUARE ? 2 * ARCH_STONES : 16
  );
  const holes = [
    arch,
    shopfront(house, {
      x0: -0.16,
      x1: half - 0.1,
      door,
      window: [0.06, 1.72],
      paint,
      panel,
      mullions: 1,
    }),
    ...[-2.06, 0, 2.06].map((x, i) =>
      sash(house, wall, {
        x,
        y: 4.0,
        h: 1.62,
        w: 1.08,
        stone,
        pane: (['drawn', 'open', 'blind'] as const)[i],
      })
    ),
  ];
  plain(house, wall, box(-half, half, FOOT, TOP), holes);
  // Channelled plaster below the string course, and wedge stones round the arch.
  const jambs = [
    [-half, way - halfWidth - 0.24],
    [way + halfWidth + 0.24, -0.2],
  ];
  for (let y = 0.5; y < 3.3; y += 0.4)
    for (const [a, b] of y < 1.8 ? jambs : [])
      if (b > a) house.trim.block(a, b, y + 0.012, y + 0.388, 0, 0.03, stone, 'k');
  for (const [a, b] of jambs)
    if (b > a) house.trim.block(a, b, FOOT, 0.48, 0, 0.06, '#b9ae95', 'bk');
  if (END_SQUARE)
    wedgeStones(house.trim, {
      middle: way,
      halfWidth,
      spring,
      rise: height - spring,
      stones: ARCH_STONES,
      deep: 0.31,
      keyDeep: 0.46,
      out: 0.052,
      key: stone,
    });
  const ring = END_SQUARE ? [] : headOf(arch);
  // ART endSquare: these blocks and the plain key stone go when it is on for good.
  for (let i = 0; i < ring.length - 1; i++)
    house.trim.moulding(
      [ring[i], ring[i + 1]],
      0,
      i % 2 ? 0.34 : 0.27,
      0,
      i % 2 ? 0.055 : 0.04,
      stone,
      'k'
    );
  if (!END_SQUARE)
    house.trim.block(way - 0.14, way + 0.14, height - 0.06, height + 0.46, 0, 0.12, stone, 'k');
  for (const side of [-1, 1]) {
    const x = way + side * (halfWidth + 0.12);
    house.trim.block(x - 0.12, x + 0.12, FOOT, spring, 0, 0.05, stone, 'bk');
    house.trim.block(x - 0.15, x + 0.15, spring - 0.02, spring + 0.14, 0, 0.09, stone, 'k');
  }
  const depth = house.plan.depth;
  flags(house, way);
  if (SHOPS_KEEP_HOURS) passageWork(house, arch, stone);
  else limewashedWay(house, arch, stone);
  cornice(
    house,
    -half,
    half,
    3.5,
    [
      [0.1, 0.07],
      [0.09, 0.12],
    ],
    stone
  );
  quoins(house, -half, -1, 3.72, 6.0, stone);
  quoins(house, half, 1, 3.72, 6.0, stone);
  cornice(
    house,
    -half,
    half,
    6.02,
    [
      [0.1, 0.07],
      [0.1, 0.16],
      [0.09, 0.27],
    ],
    stone
  );
  for (const x of [-2.06, 0, 2.06])
    house.trim.block(x - 0.78, x + 0.78, 6.44, 6.84, 0, 0.03, stone, 'k');
  house.trim.block(-half, half, TOP, TOP + 0.12, -0.32, 0.09, stone);
  house.trim.wall(box(-half, half, 5.9, TOP), [], -0.26, wall.colour, -1);
  for (const x of [-half + 0.22, half - 0.22]) {
    house.trim.block(x - 0.17, x + 0.17, TOP + 0.12, TOP + 0.32, -0.29, 0.05, stone, 'b');
    house.trim.add(new THREE.SphereGeometry(0.19, 10, 7).translate(x, TOP + 0.5, -0.12), stone);
  }
  fascia(house, -0.26, half - 0.03, paint, 'post');
  shopRoom(house, {
    x0: -0.14,
    x1: half - 0.12,
    top: 2.6,
    back: -2.3,
    wall: 'post',
    floor: 'floor',
    lamps: [0.6, 2.3],
    counter: [0, 1.7],
    counterFront: 'wood',
  });
  windowGoods(house, 'post', 0.08, 1.7, 0.74);
  streetRoof(house, {
    eaves: 6.1,
    ridge: 7.5,
    x0: -half,
    x1: half,
    over: -0.2,
    tile: 0.34,
    course: 0.28,
    colours: SLATE,
    seed: 21,
    crest: '#6b7177',
  });
  for (const side of ['left', 'right'] as const)
    house.facing(side, () => {
      const d = depth / 2;
      plain(
        house,
        wall,
        [
          [-d, 5.2],
          [d, 5.2],
          [d, 6.1],
          [0, 7.5],
          [-d, 6.1],
        ],
        []
      );
    });
  house.facing('back', () => {
    const rear = opening(
      -way - halfWidth,
      -way + halfWidth,
      FOOT + 0.02,
      spring,
      height - spring,
      16
    );
    plain(house, wall, box(-half, half, FOOT, 6.12), [
      rear,
      ...backWindows(house, wall, [
        [-1.0, 1.02],
        [-2.2, 4.0],
        [0, 4.0],
        [2.2, 4.0],
      ]),
    ]);
    house.trim.moulding(headOf(rear), 0, 0.2, 0, 0.05, stone, 'k');
    // Down the joint with the wedge that closes the terrace against the baker's.
    downpipe(house, 0.1 - half, 6.0);
  });
  // Close the wedge that the two houses' angles leave at the back, against the baker's.
  house.trim.block(
    half - 0.1,
    half + 0.46,
    FOOT,
    5.7,
    -depth - 0.02,
    -depth + 0.3,
    wall.colour,
    'b'
  );
  chimney(house, {
    x: half - 0.4,
    z: -depth / 2,
    from: 6.6,
    to: 8.85,
    w: 0.56,
    d: 1.3,
    wall: { layer: 'brick', colour: BRICK.red },
    pots: 1,
  });
  chimney(house, {
    x: -half + 0.4,
    z: -depth / 2 - 0.4,
    from: 6.6,
    to: 8.5,
    w: 0.56,
    d: 0.9,
    wall: { layer: 'brick', colour: BRICK.red },
    pots: 1,
  });
  downpipe(house, half - 0.06, 5.7, 0.09);
  tradeSign(house, 'horn', -1.03, 5.05);
}

/** Riverside Bakers: cream plaster and a bell gable, with the bakehouse chimney behind. */
function baker(house: House) {
  const wall: Masonry = { layer: 'trim', colour: '#ecdfc0' };
  const half = house.plan.width / 2;
  const [paint, panel] = DOOR_PAINT.baker;
  const { x: door } = SQUARE_DOORS.baker;
  const stone = '#d2bd90';
  const [EAVES, RIDGE] = [5.72, 7.72];
  const shoulder = EAVES + 0.42;
  const side = (s: 1 | -1): V2[] => {
    const from: V2 = [s * half, shoulder];
    return [
      from,
      ...curve(
        from,
        [s * 1.3, shoulder + 0.1],
        [s * 1.95, shoulder + 1.8],
        [s * 0.98, shoulder + 2.05],
        12
      ),
    ];
  };
  const crown = Array.from({ length: 9 }, (_, i): V2 => {
    const a = (Math.PI * (i + 1)) / 10;
    return [0.98 * Math.cos(a), shoulder + 2.05 + 0.56 * Math.sin(a)];
  });
  const right = side(1),
    left = side(-1);
  const top = [...left, ...crown.slice().reverse(), ...right.slice().reverse()];
  const outline: V2[] = [
    [-half, FOOT],
    [half, FOOT],
    ...right,
    ...crown,
    ...left.slice().reverse(),
  ];
  const holes = [
    shopfront(house, {
      x0: -half + 0.09,
      x1: half - 0.09,
      door,
      window: [-0.98, 2.42],
      paint,
      panel,
      mullions: 3,
    }),
    ...[-1.3, 1.3].map((x, i) =>
      sash(house, wall, { x, y: 4.0, h: 1.4, w: 1.0, stone, pane: i ? 'open' : 'drawn' })
    ),
  ];
  plain(house, wall, outline, holes);
  house.trim.wall(
    [[-half, 5.4], [half, 5.4], ...right, ...crown, ...left.slice().reverse()],
    [],
    -0.24,
    wall.colour,
    -1
  );
  house.trim.moulding(top, -0.02, 0.1, -0.3, 0.1, stone);
  house.trim.add(new THREE.SphereGeometry(0.15, 10, 7).translate(0, shoulder + 2.84, -0.1), stone);
  for (const s of [-1, 1]) {
    const x = s * (half - 0.16);
    house.trim.block(x - 0.16, x + 0.16, shoulder + 0.08, shoulder + 0.26, -0.28, 0.08, stone, 'b');
    house.trim.add(new THREE.SphereGeometry(0.15, 10, 7).translate(x, shoulder + 0.4, -0.1), stone);
  }
  fascia(house, -half + 0.03, half - 0.03, paint);
  for (const [i, x] of [-1.3, 1.3].entries()) {
    shutters(house, x, 4.0, 1.0, 1.4, paint);
    windowBox(house, x, 4.0, 1.15, panel, 3 + i);
  }
  cornice(
    house,
    -half,
    half,
    5.78,
    [
      [0.07, 0.06],
      [0.08, 0.12],
    ],
    stone
  );
  quoins(house, -half, -1, 3.84, 5.76, stone);
  quoins(house, half, 1, 3.84, 5.76, stone);
  // The old gable's eight-sided vent, kept, with a wheatsheaf's worth of slats.
  const vent = (r: number, z0: number, z1: number, colour: string) =>
    house.trim.add(
      new THREE.CylinderGeometry(r, r, z1 - z0, 8)
        .rotateX(Math.PI / 2)
        .rotateZ(Math.PI / 8)
        .translate(0, 7.0, (z0 + z1) / 2),
      colour
    );
  vent(0.48, 0, 0.07, '#f3ecd8');
  vent(0.37, 0.02, 0.08, '#4e3522');
  for (let i = 0; i < 5; i++) {
    const w = 0.29 - Math.abs(i - 2) * 0.045;
    house.trim.block(-w, w, 6.76 + i * 0.105, 6.81 + i * 0.105, 0.08, 0.115, '#2c231c', 'k');
  }
  shopRoom(house, {
    x0: -half + 0.12,
    x1: half - 0.12,
    top: 2.6,
    back: -2.6,
    wall: 'baker',
    floor: 'floor',
    lamps: [-1.4, 0.2, 1.7],
    counter: [-0.5, 2.3],
  });
  windowGoods(house, 'bakery', -0.96, 2.4, 0.74);
  awning(house, -half + 0.06, half - 0.06, {
    top: 2.85,
    drop: 0.17,
    reach: 0.86,
    colours: ['#b0596a', '#f4ecd8'],
  });
  gableRoof(house, {
    eaves: EAVES,
    ridge: RIDGE,
    front: -0.14,
    back: -house.plan.depth - 0.1,
    half,
    tile: 0.3,
    course: 0.36,
    colours: PAN,
    rolled: true,
    seed: 31,
  });
  const depth = house.plan.depth / 2;
  house.facing('right', () => {
    plain(house, wall, box(-depth, depth, FOOT, EAVES + 0.05), [
      sash(house, wall, { x: 0.73, y: 1.02, w: 0.92, h: 1.3, stone, pane: 'open' }),
      sash(house, wall, { x: 1.15, y: 4.0, w: 0.92, h: 1.3, stone, pane: 'dark' }),
    ]);
    plinth(house, -depth, depth);
    // An enamelled board for the mill's own flour, where the lane comes into the square.
    house.trim.block(-1.72, 0.36, 3.45, 5.0, 0, 0.05, '#c8a24e', 'k');
    house.lettering.quad(
      [-1.68, 3.49, 0.056],
      [0.32, 3.49, 0.056],
      [0.32, 4.96, 0.056],
      [-1.68, 4.96, 0.056],
      '#ffffff',
      1,
      boardUv('flour')
    );
  });
  house.facing('left', () => plain(house, wall, box(-depth, depth, FOOT, EAVES + 0.05), []));
  house.facing('back', () => {
    plain(
      house,
      wall,
      [
        [-half, FOOT],
        [half, FOOT],
        [half, EAVES],
        [0, RIDGE],
        [-half, EAVES],
      ],
      [
        backDoor(house, wall, -1.38, '#6f4a50'),
        ...backWindows(house, wall, [
          [1.38, 1.02],
          [-1.38, 3.95],
          [1.38, 3.95],
        ]),
      ]
    );
    plinth(house, -half, -1.95);
    plinth(house, -0.81, half);
    soilPipe(house, -0.5, -0.9, 3.5, 5.6);
  });
  chimney(house, {
    x: 1.55,
    z: -3.55,
    from: 6,
    to: 9.75,
    w: 0.8,
    d: 0.8,
    wall: { layer: 'brick', colour: BRICK.red },
    pots: 2,
  });
  lanternBracket(house, -2.36, 2.11, 0.288);
  tradeSign(house, 'pretzel', half - 0.2, 4.72);
  // ART C13: goes when C13 is on for good (the baker stands in front of it, and it grew from her head).
  if (!LOAF_ON) bayTree(house, 2.36, 0.5, 1);
  stand(house, 0.72, 0.42, ['#d69c46', '#c4362e']);
  doorMat(house, door);
}

/** Canalside Provisions: a freestanding grain warehouse, banded in stone, with its hoist. */
function provisions(house: House) {
  const brick: Masonry = { layer: 'brick', colour: BRICK.buff };
  const half = house.plan.width / 2;
  const [paint, panel] = DOOR_PAINT.provisions;
  const { x: door } = SQUARE_DOORS.provisions;
  const stone = '#e6dab9';
  const [EAVES, RIDGE] = [6.2, 8.5];
  const spout: V2[] = [
    [-half, EAVES + 0.3],
    [-half + 0.34, EAVES + 0.3],
    [-0.5, RIDGE + 0.28],
    [-0.5, RIDGE + 0.95],
    [0.5, RIDGE + 0.95],
    [0.5, RIDGE + 0.28],
    [half - 0.34, EAVES + 0.3],
    [half, EAVES + 0.3],
  ];
  const loft = opening(-0.56, 0.56, 3.92, 5.5, 0.34),
    store = opening(-0.45, 0.45, 6.5, 7.5, 0.28);
  const holes = [
    shopfront(house, {
      x0: -half + 0.09,
      x1: half - 0.09,
      door,
      window: [-0.98, 2.42],
      paint,
      panel,
      mullions: 2,
    }),
    ...[-1.72, 1.72].map((x, i) =>
      sash(house, brick, {
        x,
        y: 4.05,
        w: 0.96,
        h: 1.12,
        rise: 0.4,
        stone,
        pane: i ? 'blind' : 'open',
      })
    ),
    loft,
    store,
  ];
  plain(house, brick, [[-half, FOOT], [half, FOOT], ...spout.slice().reverse()], holes);
  house.brick.wall(
    [[-half, 5.8], [half, 5.8], ...spout.slice().reverse()],
    [],
    -0.24,
    brick.colour,
    -1
  );
  house.trim.moulding(spout, -0.02, 0.11, -0.3, 0.1, stone);
  for (const [hole, y0, y1, w] of [
    [loft, 3.92, 5.84, 0.56],
    [store, 6.5, 7.78, 0.45],
  ] as const) {
    house.brick.reveal(hole, 0, -0.12, brick.colour);
    house.trim.block(-w, w, y0, y1, -0.14, -0.12, panel, 'lrtbk');
    for (const s of [-1, 1]) {
      house.trim.block(
        Math.min(0, s * 0.05),
        Math.max(0, s * 0.05),
        y0,
        y1 - 0.04,
        -0.12,
        -0.08,
        paint,
        'btk'
      );
      house.trim.bar([s * 0.07, y0 + 0.12, -0.1], [s * (w - 0.07), y1 - 0.5, -0.1], 0.045, paint);
      for (const y of [y0 + 0.1, y1 - 0.52])
        house.trim.block(
          Math.min(s * 0.05, s * w),
          Math.max(s * 0.05, s * w),
          y,
          y + 0.055,
          -0.12,
          -0.07,
          IRON,
          'k'
        );
    }
    house.trim.moulding(headOf(hole), 0, 0.15, 0, 0.05, stone, 'k');
    house.trim.block(-w - 0.12, w + 0.12, y0 - 0.12, y0, -0.12, 0.12, stone, 'k');
  }
  // Stone bands between the openings, the Dutch warehouse's bacon.
  const bands: [number, number, number][] = [];
  for (const y of [3.98, 4.62, 5.26])
    for (const [a, b] of [
      [-half, -2.36],
      [-1.08, -0.74],
      [0.74, 1.08],
      [2.36, half],
    ])
      bands.push([y, a, b]);
  for (const y of [6.86, 7.5])
    for (const s of [-1, 1]) {
      const edge =
        half - 0.34 - ((y + 0.16 - EAVES - 0.3) * (half - 0.84)) / (RIDGE - EAVES - 0.02);
      bands.push([y, s < 0 ? -edge : 0.64, s < 0 ? -0.64 : edge]);
    }
  for (const [y, a, b] of bands)
    if (b - a > 0.05) house.trim.block(a, b, y, y + 0.16, 0, 0.018, stone, 'k');
  cornice(
    house,
    -half,
    half,
    5.98,
    [
      [0.08, 0.05],
      [0.08, 0.1],
    ],
    stone
  );
  house.trim.block(-0.08, 0.08, 8.3, 8.5, -0.3, 1.05, '#5e4027', 'k');
  house.trim.add(
    new THREE.CylinderGeometry(0.13, 0.13, 0.07, 12).rotateZ(Math.PI / 2).translate(0, 8.16, 0.9),
    IRON
  );
  for (const z of [0.79, 1.02])
    house.trim.bar([0, z > 1 ? 7.35 : 6.0, z], [0, 8.16, z], 0.018, '#b49765');
  house.trim.add(
    new THREE.TorusGeometry(0.06, 0.018, 4, 8, Math.PI * 1.4)
      .rotateX(Math.PI)
      .translate(0, 7.28, 1.02),
    IRON
  );
  fascia(house, -half + 0.03, half - 0.03, paint);
  shopRoom(house, {
    x0: -half + 0.12,
    x1: half - 0.12,
    top: 2.6,
    back: -2.6,
    wall: 'provisions',
    floor: 'floor',
    lamps: [-1.4, 0.2, 1.7],
    counter: [-0.5, 2.3],
    counterFront: 'navy',
  });
  windowGoods(house, 'provisions', -0.96, 2.4, 0.74);
  awning(house, -half + 0.06, half - 0.06, {
    top: 2.85,
    drop: 0.17,
    reach: 0.86,
    colours: ['#4b7ba8', '#efe8d4'],
  });
  gableRoof(house, {
    eaves: EAVES,
    ridge: RIDGE,
    front: -0.14,
    back: -house.plan.depth - 0.12,
    half,
    tile: 0.34,
    course: 0.28,
    colours: SLATE,
    seed: 41,
    crest: '#8d5a45',
  });
  const depth = house.plan.depth / 2;
  for (const side of ['left', 'right'] as const)
    house.facing(side, () => {
      plain(house, brick, box(-depth, depth, FOOT, EAVES + 0.05), [
        ...(side === 'right'
          ? [
              sash(house, brick, {
                x: -0.73,
                y: 1.02,
                w: 0.92,
                h: 1.3,
                head: 'soldier',
                arch: '#d9764a',
                pane: 'blind',
              }),
            ]
          : []),
        ...[-1.05, 1.05].map((x, i) =>
          sash(house, brick, {
            x,
            y: 4.05,
            w: 0.92,
            h: 1.12,
            rise: 0.34,
            stone,
            pane: i ? 'dark' : 'drawn',
          })
        ),
      ]);
      plinth(house, -depth, depth);
      house.trim.block(-depth, depth, 3.5, 3.62, 0, 0.03, stone, 'k');
    });
  house.facing('back', () => {
    plain(
      house,
      brick,
      [
        [-half, FOOT],
        [half, FOOT],
        [half, EAVES],
        [0, RIDGE],
        [-half, EAVES],
      ],
      backWindows(house, brick, [
        [-1.38, 1.02],
        [1.38, 1.02],
        [-1.38, 4.0],
        [1.38, 4.0],
      ])
    );
    plinth(house, -half, half);
    house.trim.block(-half, half, 3.5, 3.62, 0, 0.03, stone, 'k');
  });
  chimney(house, { x: -1.3, z: -3.5, from: 6.6, to: 9.3, w: 0.72, d: 0.52, wall: brick, pots: 2 });
  lanternBracket(house, -2.36, 2.11, 0.288);
  tradeSign(house, 'ship', -half + 0.2, 4.75);
  bayTree(house, 2.36, 0.5, 2);
  bayTree(house, -2.62, 0.46, 3);
  stand(house, 0.72, 0.42, ['#7f9a4a', '#c4362e']);
  doorMat(house, door);
}

/** The Copper Kettle: rose plaster, an oriel over the door, tables out at the front. */
function tearooms(house: House) {
  const wall: Masonry = { layer: 'trim', colour: '#dca98f' };
  const half = house.plan.width / 2;
  const [paint, panel] = DOOR_PAINT.tearooms;
  const { x: door } = SQUARE_DOORS.tearooms;
  const [EAVES, RIDGE] = [5.75, 8.15];
  const stone = CREAM;
  const middle = -0.15;
  const GABLE = 1.32,
    PEAK = 7.75;
  const outline: V2[] = [
    [-half, FOOT],
    [half, FOOT],
    [half, EAVES],
    [middle + GABLE, EAVES],
    [middle + GABLE, 6.35],
    [middle, PEAK],
    [middle - GABLE, 6.35],
    [middle - GABLE, EAVES],
    [-half, EAVES],
  ];
  plain(house, wall, outline, [
    shopfront(house, {
      x0: -half + 0.1,
      x1: half - 0.08,
      door,
      window: [-1.66, 0.46],
      paint,
      panel,
      mullions: 2,
    }),
    sash(house, wall, { x: 1.45, y: 4.1, w: 0.56, h: 1.25, bars: [1, 2], stone, pane: 'drawn' }),
  ]);
  // The oriel: three lights wide, a splayed one each side, a lead roof over it.
  const m = house.trim;
  const [a, b, out, cut] = [middle - 0.95, middle + 0.95, 0.52, 0.34];
  const [y0, y1] = [4.0, 5.62];
  const plan: V2[] = [
    [a, 0],
    [a + cut, out],
    [b - cut, out],
    [b, 0],
  ];
  const shell = (low: number, high: number, grow: number, colour: string, shade = 1) => {
    const at = plan.map(([x, z], i): V2 => [x + (i < 2 ? -1 : 1) * grow, z ? z + grow : 0]);
    for (let i = 0; i < 3; i++) {
      const [p, q] = [at[i], at[i + 1]];
      m.quad(
        [p[0], low, p[1]],
        [q[0], low, q[1]],
        [q[0], high, q[1]],
        [p[0], high, p[1]],
        colour,
        shade
      );
    }
    m.quad(
      [at[1][0], high, at[1][1]],
      [at[2][0], high, at[2][1]],
      [at[3][0], high, 0],
      [at[0][0], high, 0],
      colour
    );
    m.quad(
      [at[0][0], low, 0],
      [at[3][0], low, 0],
      [at[2][0], low, at[2][1]],
      [at[1][0], low, at[1][1]],
      colour,
      0.7
    );
  };
  shell(y0 - 0.52, y0, 0, wall.colour);
  shell(y0 - 0.06, y0 + 0.03, 0.06, stone);
  shell(y1, y1 + 0.13, 0.08, stone);
  const [u0, v0, u1, v1] = paneUv('open');
  for (let i = 0; i < 3; i++) {
    const [p, q] = [plan[i], plan[i + 1]];
    house.print.quad(
      [p[0], y0, p[1]],
      [q[0], y0, q[1]],
      [q[0], y1, q[1]],
      [p[0], y1, p[1]],
      '#ffffff',
      1,
      [i === 2 ? u0 + (u1 - u0) * 0.5 : u0, v0, i === 0 ? u0 + (u1 - u0) * 0.5 : u1, v1]
    );
    const lights = i === 1 ? 3 : 1;
    const dx = q[0] - p[0],
      dz = q[1] - p[1],
      l = Math.hypot(dx, dz);
    const lift = (t: number, d: number): [number, number] => [
      p[0] + dx * t - (dz / l) * d,
      p[1] + dz * t + (dx / l) * d,
    ];
    for (let k = 0; k <= lights; k++) {
      const [X, Z] = lift(k / lights, 0.012);
      m.bar([X, y0, Z], [X, y1, Z], k === 0 || k === lights ? 0.085 : 0.055, stone);
    }
    for (const y of [y0 + 0.05, y0 + 1.08, y1 - 0.04]) {
      const [X, Z] = lift(0, 0.012),
        [U, W] = lift(1, 0.012);
      m.bar([X, y, Z], [U, y, W], 0.055, stone);
    }
  }
  // Its roof, hipped back to the wall in lead.
  const eave = plan.map(([x, z], i): V2 => [x + (i < 2 ? -0.08 : 0.08), z ? z + 0.08 : 0]);
  const peak = y1 + 0.5;
  for (let i = 0; i < 3; i++) {
    const [p, q] = [eave[i], eave[i + 1]];
    m.quad(
      [p[0], y1 + 0.13, p[1]],
      [q[0], y1 + 0.13, q[1]],
      [i === 0 ? middle - 0.5 : middle + 0.5, peak, 0.01],
      [i === 2 ? middle + 0.5 : middle - 0.5, peak, 0.01],
      '#66757a',
      i === 1 ? 1 : 0.86
    );
  }
  // Carved bargeboards on the little gable, with a round light under them.
  m.moulding(
    [
      [middle - GABLE - 0.12, 6.24],
      [middle, PEAK + 0.02],
      [middle + GABLE + 0.12, 6.24],
    ],
    -0.2,
    0.02,
    0,
    0.13,
    stone,
    'k'
  );
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.7) / 6.4;
      const x = middle + s * (GABLE + 0.1) * (1 - t),
        y = 6.24 + (PEAK - 6.24) * t - 0.25;
      m.add(
        new THREE.CylinderGeometry(0.075, 0.075, 0.05, 8).rotateX(Math.PI / 2).translate(x, y, 0.1),
        stone
      );
    }
  m.add(
    new THREE.CylinderGeometry(0.27, 0.27, 0.06, 16)
      .rotateX(Math.PI / 2)
      .translate(middle, 6.68, 0.03),
    stone
  );
  house.print.add(
    new THREE.CircleGeometry(0.21, 16).translate(middle, 6.68, 0.065),
    '#ffffff',
    chip('ochre')
  );
  m.block(middle - 0.012, middle + 0.012, 6.47, 6.89, 0.06, 0.08, stone, 'k');
  m.block(middle - 0.21, middle + 0.21, 6.668, 6.692, 0.06, 0.08, stone, 'k');
  m.bar([middle, PEAK - 0.05, 0.08], [middle, PEAK + 0.42, 0.08], 0.05, stone);
  // The little gable's own roof, running back into the big one.
  const gRise = PEAK - 6.35;
  const gRun = Math.hypot(GABLE, gRise);
  const [gc, gs] = [GABLE / gRun, gRise / gRun];
  const back = 2.05;
  const lap = {
    tile: 0.3,
    course: 0.34,
    colours: PAN,
    rolled: true,
    slope: gRun + 0.14,
    length: back + 0.12,
  };
  tiledSlope(m, {
    ...lap,
    foot: [middle - GABLE - 0.14 * gc, 6.35 - 0.14 * gs, -back],
    along: [0, 0, 1],
    up: [gc, gs, 0],
    seed: 55,
  });
  tiledSlope(m, {
    ...lap,
    foot: [middle + GABLE + 0.14 * gc, 6.35 - 0.14 * gs, 0.12],
    along: [0, 0, -1],
    up: [-gc, gs, 0],
    seed: 56,
  });
  ridgeTiles(m, [middle, PEAK, 0.12], [middle, PEAK, -back - 0.3], 0.11, PAN[1], 57);
  streetRoof(house, {
    eaves: EAVES,
    ridge: RIDGE,
    x0: -half - 0.1,
    x1: half,
    over: 0.22,
    tile: 0.3,
    course: 0.36,
    colours: PAN,
    rolled: true,
    seed: 51,
  });
  fascia(house, -half + 0.03, half - 0.03, paint, 'tearooms');
  cornice(house, -half, a - 0.02, 3.62, [[0.09, 0.06]], stone);
  shopRoom(house, {
    x0: -half + 0.12,
    x1: half - 0.1,
    top: 2.6,
    back: -2.4,
    wall: 'tearooms',
    floor: 'floor',
    lamps: [-1.1, 0.0, 1.2],
    counter: [-1.6, 0.4],
    counterFront: 'teal',
  });
  windowGoods(house, 'tearooms', -1.64, 0.44, 0.74);
  awning(house, -half + 0.1, 0.62, {
    top: 2.62,
    drop: 0.2,
    reach: 0.95,
    colours: ['#d9939a', '#f6eedc'],
    stripe: 0.36,
  });
  const depth = house.plan.depth / 2;
  house.facing('left', () => {
    endWall(house, wall, EAVES, RIDGE, [
      sash(house, wall, { x: 0.9, y: 1.02, w: 0.95, h: 1.35, stone, pane: 'open' }),
      sash(house, wall, { x: 0.9, y: 4.05, w: 0.95, h: 1.3, stone, pane: 'open' }),
    ]);
    plinth(house, -depth, depth);
    verge(house, EAVES, RIDGE);
    shutters(house, 0.9, 1.02, 0.95, 1.35, panel);
    windowBox(house, 0.9, 1.02, 1.1, panel, 9);
    windowBox(house, 0.9, 4.05, 1.1, panel, 12);
  });
  house.facing('right', () => endWall(house, wall, EAVES, RIDGE, [], 5));
  house.facing('back', () => {
    plain(house, wall, box(-half, half, FOOT, EAVES), [
      backDoor(house, wall, 1.0, '#3f6468'),
      ...backWindows(house, wall, [
        [-1.0, 1.02],
        [-1.0, 4.0],
        [1.0, 4.0],
      ]),
    ]);
    plinth(house, -half, 0.43);
    plinth(house, 1.57, half);
    soilPipe(house, 0.1, 0.5, 3.55, 5.4);
  });
  chimney(house, {
    x: -half + 0.42,
    z: -depth,
    from: 6.8,
    to: 9.1,
    w: 0.56,
    d: 1.1,
    wall: { layer: 'brick', colour: BRICK.red },
    pots: 1,
  });
  tradeSign(house, 'kettle', half - 0.09, 4.9);
  teaTable(house, -0.72, 0.98);
  bayTree(house, -half + 0.24, 0.36, 4);
}

/** Weir Lane Ironmongers: plum brick under a slate mansard, a gilt key over the door. */
function ironmonger(house: House) {
  const brick: Masonry = { layer: 'brick', colour: BRICK.plum };
  const half = house.plan.width / 2;
  const [paint, panel] = DOOR_PAINT.ironmonger;
  const { x: door } = SQUARE_DOORS.ironmonger;
  const stone = '#dfd3b4';
  const EAVES = 5.85,
    TOP = 8.0;
  const depth = house.plan.depth;
  plain(house, brick, box(-half, half, FOOT, EAVES), [
    shopfront(house, {
      x0: -half + 0.08,
      x1: half - 0.1,
      door,
      window: [-0.56, 1.58],
      paint,
      panel,
      mullions: 2,
    }),
    ...[-1.16, 0, 1.16].map((x, i) =>
      sash(house, brick, {
        x,
        y: 3.95,
        w: 0.86,
        h: 1.24,
        rise: 0.17,
        stone,
        pane: (['blind', 'open', 'dark'] as const)[i],
      })
    ),
  ]);
  cornice(
    house,
    -half,
    half,
    EAVES - 0.13,
    [
      [0.09, 0.08],
      [0.1, 0.17],
      [0.07, 0.26],
    ],
    stone
  );
  const lean = 0.95,
    from = 0.02;
  const run = Math.hypot(lean, TOP - EAVES - 0.1);
  const [c, s] = [lean / run, (TOP - EAVES - 0.1) / run];
  const slate = { length: house.plan.width, slope: run, tile: 0.3, course: 0.24, colours: SLATE };
  tiledSlope(house.trim, {
    ...slate,
    foot: [-half, EAVES + 0.1, from],
    along: [1, 0, 0],
    up: [0, s, -c],
    seed: 61,
  });
  coursedSlope(house.trim, {
    ...slate,
    foot: [half, EAVES + 0.1, -depth - from],
    along: [-1, 0, 0],
    up: [0, s, c],
    seed: 62,
  });
  leadCap(house, -half, half, TOP, -depth + lean - 0.06, -lean + 0.06);
  house.trim.block(-half, half, TOP - 0.07, TOP + 0.06, -lean - 0.02, -lean + 0.12, '#66757a', 'k');
  // Two round-headed dormers in stone.
  for (const [i, x] of [-0.86, 0.86].entries()) {
    house.within(new THREE.Matrix4().makeTranslation(x, 0, -0.16), () => {
      const face: Masonry = { layer: 'trim', colour: stone };
      const hole = sash(house, face, {
        x: 0,
        y: 6.18,
        w: 0.72,
        h: 0.92,
        rise: 0.3,
        stone,
        pane: i ? 'open' : 'drawn',
      });
      const front = opening(-0.52, 0.52, 6.0, 7.12, 0.48, 10);
      house.trim.wall(front, [hole], 0, stone);
      const rim = headOf(front);
      house.trim.moulding(rim, 0, 0.09, -1.2, 0.1, '#66757a', 'k');
      house.trim.quad(
        [0.52, 6, 0],
        [0.52, 6, -0.9],
        [0.52, 7.12, -0.9],
        [0.52, 7.12, 0],
        stone,
        0.86
      );
      house.trim.quad(
        [-0.52, 6, -0.9],
        [-0.52, 6, 0],
        [-0.52, 7.12, 0],
        [-0.52, 7.12, -0.9],
        stone,
        0.86
      );
    });
  }
  // The end walls stand up through the roof, coped in stone.
  for (const side of [-1, 1] as const) {
    const [a, b] = side < 0 ? [-half - 0.02, -half + 0.26] : [half - 0.26, half + 0.02];
    const profile: V2[] = [
      [-depth / 2 - 0.05, FOOT],
      [depth / 2 + 0.05, FOOT],
      [depth / 2 + 0.05, EAVES + 0.42],
      [depth / 2 - lean, TOP + 0.34],
      [-depth / 2 + lean, TOP + 0.34],
      [-depth / 2 - 0.05, EAVES + 0.42],
    ];
    const crest = profile.slice(2).reverse();
    house.facing(side < 0 ? 'left' : 'right', () => {
      // This wall stands 2 cm out, and its windows with it.
      const holes: V2[][] = [];
      if (side > 0)
        house.within(new THREE.Matrix4().makeTranslation(0, 0, 0.02), () =>
          holes.push(
            sash(house, brick, {
              x: -0.6,
              y: 1.02,
              w: 0.92,
              h: 1.24,
              rise: 0.17,
              stone,
              pane: 'dark',
            }),
            sash(house, brick, {
              x: 0.9,
              y: 3.95,
              w: 0.86,
              h: 1.24,
              rise: 0.17,
              stone,
              pane: 'open',
            }),
            sash(house, brick, {
              x: -0.9,
              y: 3.95,
              w: 0.86,
              h: 1.24,
              rise: 0.17,
              stone,
              pane: 'blind',
            })
          )
        );
      house.brick.wall(
        side > 0 ? profile : [[-depth / 2, 5], [depth / 2 + 0.05, 5], ...profile.slice(2)],
        holes,
        0.02,
        brick.colour
      );
      house.brick.wall(
        [[-depth / 2, 5.6], [depth / 2 + 0.05, 5.6], ...profile.slice(2)],
        [],
        -0.26,
        brick.colour,
        -1
      );
      house.trim.moulding(crest, -0.01, 0.1, -0.31, 0.07, stone);
      if (side > 0) plinth(house, -depth / 2, depth / 2);
    });
    house.brick.quad(
      [a, 5.6, 0.05],
      [b, 5.6, 0.05],
      [b, EAVES + 0.42, 0.05],
      [a, EAVES + 0.42, 0.05],
      brick.colour
    );
    chimney(house, {
      x: (a + b) / 2 + side * -0.12,
      z: -depth / 2,
      from: TOP - 0.3,
      to: 9.35,
      w: 0.54,
      d: 1.25,
      wall: brick,
      pots: 1,
      seed: side,
    });
  }
  house.facing('back', () => {
    plain(house, brick, box(-half, half, FOOT, EAVES + 0.12), [
      backDoor(house, brick, -0.3, '#7d5a24'),
      ...backWindows(house, brick, [
        [1.0, 1.02],
        [-1.1, 3.95],
        [1.1, 3.95],
      ]),
    ]);
    plinth(house, -half, -0.87);
    plinth(house, 0.27, half);
    downpipe(house, half - 0.1, 5.6);
  });
  fascia(house, -half + 0.03, half - 0.03, paint, 'ironmonger');
  shopRoom(house, {
    x0: -half + 0.12,
    x1: half - 0.12,
    top: 2.6,
    back: -2.4,
    wall: 'ironmonger',
    floor: 'floor',
    lamps: [-1.0, 0.7],
    counter: [-0.3, 1.5],
    counterFront: 'dark',
  });
  windowGoods(house, 'ironmonger', -0.54, 1.56, 0.74);
  downpipe(house, -half + 0.05, 5.5, 0.08);
  tradeSign(house, 'key', -half + 0.13, 4.95);
  hardware(house, 1.0, 0.32);
}

const BUILD: Readonly<Record<SquareHouseId, (house: House) => void>> = {
  butcher,
  books,
  post,
  baker,
  provisions,
  ironmonger,
  tearooms,
};

/** The baker, the butcher and the stores were here before; these take their places. */
export const SQUARE_OLD_SHOPS = ['baker', 'butcher', 'provisions'] as const;

export function squareHouse(id: SquareHouseId): House {
  const house = new House(SQUARE_HOUSES[id]);
  BUILD[id](house);
  return house;
}

/** Where a house stands in the village. */
export function housePlace(id: SquareHouseId): THREE.Matrix4 {
  const { x, z, yaw, scale } = SQUARE_HOUSES[id];
  return new THREE.Matrix4()
    .makeRotationY(yaw)
    .scale(new THREE.Vector3(scale, scale, scale))
    .setPosition(x, 0, z);
}
