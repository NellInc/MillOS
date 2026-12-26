/**
 * THE SQUARE'S JOINED FRONTS (F2): where each house stands, in one place.
 *
 * Everything is in the village's own frame, in metres (`authored-village-site`,
 * at world x -190). The three shops keep the walls, the yaw and the scale they
 * have always had; the new houses fill the gap between the butcher and the
 * baker, and the open west side between the pub's court and the allotment.
 *
 * A house has a frame of its own: x runs along the street, to the right as you
 * stand in the square and look at it, y is up, z comes out of the front wall
 * towards you. The front wall is z 0 and the back wall z -depth.
 *
 * No three.js here: `walkingObstacles.ts` reads this file.
 */
export type SquareHouseId =
  | 'butcher'
  | 'books'
  | 'post'
  | 'baker'
  | 'provisions'
  | 'ironmonger'
  | 'tearooms';

export interface SquareHouse {
  readonly id: SquareHouseId;
  /** The middle of the front wall's foot. */
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
  /** Before `scale`. */
  readonly width: number;
  readonly depth: number;
}

/** `instanceNoise` from `GeneratedModel.tsx`, which turns and sizes the three shops. */
function shopNoise(x: number, z: number, seed: number): number {
  const value = Math.sin(x * 12.9898 + z * 78.233 + seed * 37.719) * 43758.5453;
  return value - Math.floor(value);
}

/** The old shop model's front and back wall planes and half its width. */
const SHOP_WALLS = { front: 2.302, back: -2.315, half: 2.758 } as const;

function oldShop(id: SquareHouseId, x: number, z: number, rotation: number): SquareHouse {
  const yaw = rotation + (shopNoise(x, z, 1) - 0.5) * 0.12;
  const scale = 0.96 + shopNoise(x, z, 2) * 0.08;
  const out = SHOP_WALLS.front * scale;
  return {
    id,
    x: x + out * Math.sin(yaw),
    z: z + out * Math.cos(yaw),
    yaw,
    scale,
    width: SHOP_WALLS.half * 2,
    depth: SHOP_WALLS.front - SHOP_WALLS.back,
  };
}

/** A point of a house's own frame, in the village. */
export function onHouse(house: SquareHouse, x: number, z: number): [number, number] {
  const c = Math.cos(house.yaw) * house.scale,
    s = Math.sin(house.yaw) * house.scale;
  return [house.x + x * c + z * s, house.z - x * s + z * c];
}

const butcher = oldShop('butcher', 20, -10, -Math.PI / 2);
const baker = oldShop('baker', 20, 5, -Math.PI / 2);
const provisions = oldShop('provisions', -20, 30, Math.PI / 2);

/** The new houses share one straight front from the butcher's corner to the baker's. */
const [ax, az] = onHouse(butcher, butcher.width / 2, 0);
const [bx, bz] = onHouse(baker, -baker.width / 2, 0);
export const SQUARE_INFILL_LENGTH = Math.hypot(bx - ax, bz - az);
const infillYaw = Math.atan2(az - bz, bx - ax);
const BOOKS_WIDTH = 3.4;

function infill(id: SquareHouseId, from: number, to: number): SquareHouse {
  const t = (from + to) / 2 / SQUARE_INFILL_LENGTH;
  return {
    id,
    x: ax + (bx - ax) * t,
    z: az + (bz - az) * t,
    yaw: infillYaw,
    scale: 1,
    width: to - from,
    depth: 4.62,
  };
}

/** Where the west side's front wall stands, and its two ends. */
export const SQUARE_WEST = { x: -17.6, south: -4.72, north: 2.95, depth: 5.2 } as const;
const PARTY_WALL = -1.05;
const westHouse = (id: SquareHouseId, north: number, south: number): SquareHouse => ({
  id,
  x: SQUARE_WEST.x,
  z: (north + south) / 2,
  yaw: Math.PI / 2,
  scale: 1,
  width: north - south,
  depth: SQUARE_WEST.depth,
});

export const SQUARE_HOUSES: Readonly<Record<SquareHouseId, SquareHouse>> = {
  butcher,
  books: infill('books', 0, BOOKS_WIDTH),
  post: infill('post', BOOKS_WIDTH, SQUARE_INFILL_LENGTH),
  baker,
  provisions,
  tearooms: westHouse('tearooms', SQUARE_WEST.north, PARTY_WALL),
  ironmonger: westHouse('ironmonger', PARTY_WALL, SQUARE_WEST.south),
};

/**
 * The way through under the post office, on the old stepping path (village z
 * -2.5): `x` in the post office's frame. Clear from the square to the rear
 * gardens, step-free, 2.4 m wide and 2.95 m high in the middle.
 */
export const SQUARE_PASSAGE = (() => {
  const post = SQUARE_HOUSES.post;
  // The point of the front wall whose village z is the path's.
  const x = (post.z - -2.5) / Math.sin(post.yaw);
  return { x, halfWidth: 1.2, spring: 1.75, height: 2.95 } as const;
})();

export interface SquareDoor {
  readonly house: SquareHouseId;
  /** The opening's middle and size, in the house's frame. */
  readonly x: number;
  readonly width: number;
  readonly height: number;
  /** Which jamb the leaf hangs on, seen from the square. It opens inwards. */
  readonly hinge: 'left' | 'right';
  /** The leaf's own plane, behind the front wall. */
  readonly z: number;
  /** Clear floor behind the leaf, front to back. */
  readonly lobby: number;
}

/**
 * Real openings: a leaf of its own (`squareDoorLeaf`), its foot flush with the
 * street, and a lit room behind it. A later lane can turn the leaf about its
 * hinge and send people in.
 */
export const SQUARE_DOORS: Readonly<Record<SquareHouseId, SquareDoor>> = {
  butcher: door('butcher', -1.71, 'left'),
  baker: door('baker', -1.71, 'left'),
  provisions: door('provisions', -1.71, 'left'),
  books: door('books', 0.68, 'right'),
  post: door('post', 2.38, 'right'),
  tearooms: door('tearooms', 1.15, 'right'),
  ironmonger: door('ironmonger', -1.2, 'left'),
};

function door(house: SquareHouseId, x: number, hinge: 'left' | 'right'): SquareDoor {
  return { house, x, width: 0.96, height: 2.14, hinge, z: -0.1, lobby: 1.05 };
}

/** A plan box in its house's own frame, before `scale`. */
export interface SquareSolid {
  readonly id: string;
  readonly house: SquareHouseId;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** What nobody walks through: the new houses, and what the shops put out in front. */
export const SQUARE_NEW_SOLIDS: readonly SquareSolid[] = (() => {
  const { books, post, tearooms, ironmonger } = SQUARE_HOUSES;
  const whole = (house: SquareHouse) => ({
    id: house.id,
    house: house.id,
    minX: -house.width / 2,
    maxX: house.width / 2,
    minZ: -house.depth,
    maxZ: 0,
  });
  const { x, halfWidth } = SQUARE_PASSAGE;
  return [
    whole(books),
    { ...whole(post), id: 'post-pier', maxX: x - halfWidth },
    { ...whole(post), id: 'post-office', minX: x + halfWidth },
    whole(tearooms),
    whole(ironmonger),
    ...(['butcher', 'baker', 'provisions'] as const).flatMap((house) => [
      put(house, 'bay', 2.36, 0.5, 0.26, 0.26),
      put(house, 'stand', 0.72, 0.42, 0.69, 0.26),
    ]),
    put('provisions', 'second-bay', -2.62, 0.46, 0.26, 0.26),
    put('tearooms', 'table', -0.72, 0.98, 0.82, 0.34),
    put('tearooms', 'bay', -1.76, 0.36, 0.26, 0.26),
    put('ironmonger', 'hardware', 1.02, 0.32, 0.8, 0.2),
  ];
})();

function put(
  house: SquareHouseId,
  id: string,
  x: number,
  z: number,
  halfX: number,
  halfZ: number
): SquareSolid {
  return {
    id: `${house}-${id}`,
    house,
    minX: x - halfX,
    maxX: x + halfX,
    minZ: z - halfZ,
    maxZ: z + halfZ,
  };
}

interface Rect {
  readonly x: number;
  readonly z: number;
  readonly halfX: number;
  readonly halfZ: number;
}

/** Village plan boxes that hold a house and the swept pavement before it: nothing grows there. */
export const SQUARE_SWEPT: readonly Rect[] = Object.values(SQUARE_HOUSES).map((house) => {
  const corners = [-1, 1].flatMap((side) => [
    onHouse(house, (side * house.width) / 2, 1),
    onHouse(house, (side * house.width) / 2, -house.depth),
  ]);
  const xs = corners.map(([x]) => x),
    zs = corners.map(([, z]) => z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, halfX: (x1 - x0) / 2, halfZ: (z1 - z0) / 2 };
});

/** Setts from the square to the new thresholds, and through the way under the post office. */
export const SQUARE_PAVING: readonly Rect[] = [
  { x: 16.9, z: -2.4, halfX: 1.4, halfZ: 5.4 },
  { x: 20.4, z: -2.5, halfX: 2.9, halfZ: 1.35 },
  { x: -16.8, z: (SQUARE_WEST.north + SQUARE_WEST.south) / 2, halfX: 1.4, halfZ: 4.2 },
];
