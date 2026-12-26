import * as THREE from 'three';
import type { Bay } from './bayTrees';
import { SEASONS } from '../../../shaders/seasonShade';
import { SQUARE_DOORS, type SquareHouse, type SquareHouseId } from './squarePlan';
import { END_SQUARE } from './endSquare';
import { chance, headOf, HouseMesh, opening, type V2, type V3 } from './houseMesh';
import { coursedSlope, ridgeTiles, tiledSlope } from './tiledRoof';
import { trough } from './foliage';
import {
  backWallUv,
  chip,
  lived,
  paneUv,
  type BackWall,
  type Pane,
  type Swatch,
} from './squarePrint';
import { bulbShape, hasRealShelves, lampShade, stockedWalls } from './realShelves';
import { MARK, SHOPS_KEEP_HOURS, type ShopRoom } from './shopHours';

export const STONE = '#d9ccaa';
export const IRON = '#252b2e';
export const CREAM = '#efe6d0';
const LEAD = '#5b646a';
const SILL = '#c9bd9d';

/** What a wall is made of: brick takes a tint, plaster and paint a colour. */
export interface Masonry {
  readonly layer: 'brick' | 'trim';
  readonly colour: string;
}

/** The five finishes everything in the square is made of. */
export class Finishes {
  readonly trim = new HouseMesh();
  readonly brick = new HouseMesh();
  readonly print = new HouseMesh();
  readonly glass = new HouseMesh();
  readonly lettering = new HouseMesh();
  /** What a shop puts out on the pavement, and takes in when it shuts (endSquare); else part of the trim. */
  readonly goods = END_SQUARE ? new HouseMesh() : this.trim;
  /** Every rose, trough and basket, with E17 on; without it they are part of the trim. */
  readonly planted = SEASONS ? (this.trim.growing = new HouseMesh()) : null;
  /** What makes one house's windows differ from the next one's. */
  readonly seed: number = 0;
  /** The shop's room once it is built, and the corners of the print that are in it (finShops). */
  shop?: ShopRoom;
  /** The clipped bays by its doors, whose leaves grow in the garden (finShops). */
  readonly bays: Bay[] = [];
  constructor() {
    if (SHOPS_KEEP_HOURS) this.print.marks = [];
  }

  within(m: THREE.Matrix4, work: () => void) {
    const layers = [this.trim, this.brick, this.print, this.glass, this.lettering];
    if (END_SQUARE) layers.push(this.goods);
    const before = this.trim.frame.clone();
    for (const layer of layers) layer.frame.multiply(m);
    work();
    for (const layer of layers) layer.frame.copy(before);
  }
}

/** The finishes of one house, all in its own frame. */
export class House extends Finishes {
  override readonly seed: number;
  constructor(readonly plan: SquareHouse) {
    super();
    this.seed = plan.z;
  }

  /** Lay what `work` builds as if the wall at `turn` were the front one. */
  facing(turn: 'back' | 'left' | 'right', work: () => void) {
    const { width, depth } = this.plan;
    const m = new THREE.Matrix4();
    if (turn === 'back') m.makeRotationY(Math.PI).setPosition(0, 0, -depth);
    else
      m.makeRotationY(((turn === 'left' ? -1 : 1) * Math.PI) / 2).setPosition(
        ((turn === 'left' ? -1 : 1) * width) / 2,
        0,
        -depth / 2
      );
    this.within(m, work);
  }
}

interface Sash {
  readonly x: number;
  /** Sill height, and the straight height of the jambs. */
  readonly y: number;
  readonly w?: number;
  readonly h?: number;
  readonly rise?: number;
  readonly pane?: Pane;
  readonly frame?: string;
  readonly bars?: readonly [number, number];
  readonly head?: 'lintel' | 'ring' | 'soldier' | 'none';
  readonly stone?: string;
  /** Tint of the bricks in a soldier arch. */
  readonly arch?: string;
}

/** A sash window set back in its wall. Returns the hole to leave for it. */
export function sash(house: Finishes, wall: Masonry, o: Sash): V2[] {
  const {
    x,
    y,
    w = 0.98,
    h = 1.55,
    rise = 0,
    pane = 'open',
    frame = CREAM,
    bars = [2, 2],
    head = 'lintel',
    stone = STONE,
  } = o;
  const { trim, print } = house;
  const [x0, x1, y1] = [x - w / 2, x + w / 2, y + h];
  const hole = opening(x0, x1, y, y1, rise);
  const back = -0.13,
    face = -0.07;
  house[wall.layer].reveal(hole, 0, back, wall.colour);
  const top = y1 + rise;
  print.quad(
    [x0, y, back],
    [x1, y, back],
    [x1, top, back],
    [x0, top, back],
    '#ffffff',
    1,
    paneUv(lived(pane, x * 3 + y * 5 + house.seed))
  );
  const t = 0.06;
  trim.block(x0, x0 + t, y, y1, back, face, frame, 'lbtk');
  trim.block(x1 - t, x1, y, y1, back, face, frame, 'rbtk');
  trim.block(x0 + t, x1 - t, y, y + 0.08, back, face, frame, 'lrbk');
  if (rise) trim.moulding(headOf(hole), -t, 0, back, face, frame, 'ktlr');
  else trim.block(x0 + t, x1 - t, y1 - t, y1, back, face, frame, 'lrtk');
  const meet = y + (top - y) * 0.5;
  trim.block(x0 + t, x1 - t, meet - 0.03, meet + 0.03, back, face + 0.02, frame, 'lrk');
  for (let i = 1; i < bars[0]; i++) {
    const X = x0 + (w * i) / bars[0];
    trim.block(X - 0.013, X + 0.013, y + 0.06, top - 0.04, back, back + 0.03, frame, 'btk');
  }
  for (let i = 1; i < bars[1]; i++) {
    for (const from of [y, meet]) {
      const Y = from + ((top - y) * i) / (2 * bars[1]);
      if (Y < y1) trim.block(x0 + t, x1 - t, Y - 0.012, Y + 0.012, back, back + 0.03, frame, 'lrk');
    }
  }
  trim.block(x0 - 0.09, x1 + 0.09, y - 0.1, y, back, 0.09, SILL, 'k');
  if (rise) {
    trim.moulding(headOf(hole), 0, 0.15, 0, 0.045, stone, 'k');
    trim.block(x - 0.08, x + 0.08, top - 0.02, top + 0.22, 0, 0.085, stone, 'k');
  } else if (head === 'lintel') {
    trim.block(x0 - 0.12, x1 + 0.12, y1, y1 + 0.2, 0, 0.035, stone, 'k');
    trim.block(x - 0.09, x + 0.09, y1 - 0.02, y1 + 0.26, 0, 0.075, stone, 'k');
  } else if (head === 'soldier') {
    // A splayed flat arch of rubbed bricks, one quad a brick.
    const count = 9;
    for (let i = 0; i < count; i++) {
      const at = (k: number, spread: number) => x + (w / 2 + spread) * ((2 * k) / count - 1);
      trim.quad(
        [at(i, 0) + 0.006, y1, 0.012],
        [at(i + 1, 0) - 0.006, y1, 0.012],
        [at(i + 1, 0.13) - 0.006, y1 + 0.24, 0.012],
        [at(i, 0.13) + 0.006, y1 + 0.24, 0.012],
        o.arch ?? '#b4553a',
        0.86 + 0.26 * chance(i, x * 7)
      );
    }
  }
  return hole;
}

/** Louvred shutters folded back beside a window. */
export function shutters(
  house: Finishes,
  x: number,
  y: number,
  w: number,
  h: number,
  colour: string
) {
  const leaf = w * 0.46;
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? x - w / 2 - leaf - 0.05 : x + w / 2 + 0.05;
    const m = house.trim;
    m.block(x0, x0 + leaf, y, y + h, 0, 0.05, colour, 'k');
    for (let i = 0; i < 2; i++) {
      const y0 = y + 0.09 + (i * h) / 2,
        y1 = y + h / 2 - 0.05 + (i * h) / 2;
      const slats = 5;
      for (let k = 0; k < slats; k++) {
        const a = y0 + ((y1 - y0) * k) / slats,
          b = y0 + ((y1 - y0) * (k + 1)) / slats;
        m.quad(
          [x0 + 0.06, a, 0.075],
          [x0 + leaf - 0.06, a, 0.075],
          [x0 + leaf - 0.06, b, 0.052],
          [x0 + 0.06, b, 0.052],
          colour,
          [1.22, 0.66]
        );
      }
    }
  }
}

/** A planted box on two brackets under a sill. */
export function windowBox(
  house: House,
  x: number,
  y: number,
  w: number,
  colour: string,
  seed: number
) {
  const m = house.trim;
  m.block(x - w / 2, x + w / 2, y - 0.28, y - 0.1, 0.02, 0.24, colour, 'k');
  for (const side of [-1, 1])
    m.bar([x + side * w * 0.36, y - 0.46, 0.01], [x + side * w * 0.36, y - 0.29, 0.2], 0.03, IRON);
  trough(m, x, y - 0.1, 0.14, w * 0.96, seed);
}

/** The room behind a shop's glass, with everything in it lit by its own lamps. */
export function shopRoom(
  house: House,
  o: {
    readonly x0: number;
    readonly x1: number;
    readonly top: number;
    readonly back: number;
    readonly wall: BackWall;
    readonly floor: Swatch;
    readonly lamps: readonly number[];
    readonly counter?: readonly [number, number];
    readonly counterFront?: Swatch;
  }
) {
  const m = house.print;
  const { x0, x1, top, back } = o;
  const front = -0.04,
    y = 0.012;
  m.mark = MARK.shell;
  const flat = (name: Swatch): [number, number, number, number] => {
    const [u, v] = chip(name);
    return [u, v, u, v];
  };
  const white = '#ffffff';
  const door = SQUARE_DOORS[house.plan.id];
  if (hasRealShelves(o.wall))
    stockedWalls(m, o.wall, { x0, x1, top, back, front, door: door.x, lobby: door.lobby });
  else {
    // ART finShops: the painted shelves of the baker and the grocer go when finShops is on for good.
    const wide = Math.min(1, (x1 - x0) / 5);
    const [u0, v0, u1, v1] = backWallUv(o.wall);
    m.quad(
      [x0, y, back],
      [x1, y, back],
      [x1, top, back],
      [x0, top, back],
      white,
      [0.42, 0.6],
      [u0, v0, u0 + (u1 - u0) * wide, v1]
    );
    // The shelves go round the side walls too, a different length of them on each.
    const reach = (u1 - u0) * Math.min(0.6, (front - back) / 5);
    m.quad(
      [x0, y, front],
      [x0, y, back],
      [x0, top, back],
      [x0, top, front],
      white,
      [0.36, 0.5],
      [u1 - reach, v0, u1, v1]
    );
    m.quad(
      [x1, y, back],
      [x1, y, front],
      [x1, top, front],
      [x1, top, back],
      white,
      [0.36, 0.5],
      [u0 + reach * 0.3, v0, u0 + reach * 1.3, v1]
    );
  }
  m.quad(
    [x0, y, front],
    [x1, y, front],
    [x1, y, back],
    [x0, y, back],
    white,
    [0.72, 0.4],
    flat(o.floor)
  );
  m.quad(
    [x0, top, back],
    [x1, top, back],
    [x1, top, front],
    [x0, top, front],
    white,
    0.42,
    flat('ceiling')
  );
  m.mark = MARK.lamp;
  for (const x of o.lamps) {
    // A lamp near the doorway hangs behind the lobby, where the leaf cannot swing into it.
    const z = Math.abs(x - door.x) < 0.8 ? -1.37 : -0.95;
    m.bar([x, top - 0.42, z], [x, top, z], 0.016, white, chip('iron'));
    if (SHOPS_KEEP_HOURS) {
      // The one by the door hangs over whoever comes in; the others are across the shop.
      const around = z < -1 ? 16 : 10;
      lampShade(m, [x, top - 0.45, z], 0.035, 0.17, 0.13, chip('brass'), around);
      m.add(bulbShape(0.13, around).translate(x, top - 0.51, z), white, chip('lamp'));
      continue;
    }
    // ART finShops: goes when finShops is on for good.
    m.add(
      new THREE.CylinderGeometry(0.035, 0.17, 0.13, 10, 1, true).translate(x, top - 0.45, z),
      '#dddddd',
      chip('brass')
    );
    m.add(new THREE.IcosahedronGeometry(0.075, 1).translate(x, top - 0.5, z), white, chip('lamp'));
  }
  m.mark = MARK.flat;
  if (SHOPS_KEEP_HOURS) {
    // The one bulb that is left on, bare on its flex over the counter's far end.
    const bulb = [x0 + (x1 - x0) * 0.62, 1.94, back + 0.42] as const;
    house.shop = { x0, x1, top, back, bulb };
    m.add(bulbShape(0.075, 10).translate(...bulb), white, chip('lamp'));
    m.mark = MARK.goods;
    m.bar([bulb[0], bulb[1] + 0.03, bulb[2]], [bulb[0], top, bulb[2]], 0.01, white, chip('iron'));
    m.mark = MARK.flat;
  }
  if (!o.counter) return;
  const [a, b] = o.counter;
  const depth = -1.3;
  const paint = o.counterFront ?? 'wood';
  m.mark = MARK.goods;
  m.block(a, b, 0, 0.9, depth - 0.45, depth, '#a8a8a8', 'bkt', flat(paint));
  m.block(a - 0.04, b + 0.04, 0.9, 0.96, depth - 0.5, depth + 0.06, '#d6d6d6', 'b', flat('wood'));
  m.mark = MARK.flat;
}

/** Goods: one flat colour from the sheet each, shaded a little by day because the room is dim. */
export function good(house: House, g: THREE.BufferGeometry, name: Swatch, at: V3, day = '#c2c2c2') {
  house.print.add(g.translate(...at), day, chip(name));
}

export interface Shopfront {
  readonly x0: number;
  readonly x1: number;
  readonly door: number;
  readonly doorWidth?: number;
  readonly window: readonly [number, number];
  readonly paint: string;
  readonly panel: string;
  /** Height of the stallboard. */
  readonly sill?: number;
  readonly riser?: 'panel' | 'tile';
  readonly tile?: string;
  readonly mullions?: number;
}
const HEAD = 2.52;
export const SHOP_TOP = 2.66;

/**
 * Pilasters, stallboard, transom and glass. The door's leaf is not part of it:
 * `squareDoorLeaf` hangs that. Returns the hole the wall leaves for the lot.
 */
export function shopfront(house: House, o: Shopfront): V2[] {
  const { trim, glass } = house;
  const { x0, x1, paint, panel, sill = 0.68, riser = 'panel' } = o;
  const [w0, w1] = o.window;
  const half = (o.doorWidth ?? 0.96) / 2;
  const [d0, d1] = [o.door - half, o.door + half];
  const posts = [
    [x0, Math.min(d0, w0)],
    [Math.min(d1, w1), Math.max(d0, w0)],
    [Math.max(d1, w1), x1],
  ];
  for (const [a, b] of posts) {
    trim.block(a, b, 0, HEAD, -0.16, 0.05, paint, 'btk');
    const m = (a + b) / 2,
      r = Math.min(0.1, (b - a) / 2 - 0.015);
    trim.block(m - r, m + r, 0.26, HEAD - 0.2, 0.05, 0.095, panel, 'bk');
    trim.block(m - r - 0.02, m + r + 0.02, 0, 0.26, 0.05, 0.12, IRON, 'bk');
    trim.block(m - r - 0.03, m + r + 0.03, HEAD - 0.2, HEAD - 0.06, 0.05, 0.13, paint, 'k');
  }
  trim.block(x0, x1, HEAD, SHOP_TOP, -0.16, 0.05, paint, 'tk');
  // The stallboard under the glass, and the shelf that carries the sill.
  trim.block(w0, w1, 0, sill, -0.12, 0.02, riser === 'tile' ? (o.tile ?? CREAM) : paint, 'lrbk');
  const bays = Math.max(2, Math.round((w1 - w0) / 0.95));
  for (let i = 0; i < bays; i++) {
    const a = w0 + ((w1 - w0) * i) / bays + 0.07,
      b = w0 + ((w1 - w0) * (i + 1)) / bays - 0.07;
    if (riser === 'tile') {
      // Glazed bricks, laid as a tile setter lays them, with a dark skirting.
      const [rows, across] = [4, 5];
      for (let r = 0; r < rows; r++)
        for (let k = 0; k < across; k++) {
          const X0 = a - 0.06 + ((b - a + 0.12) * k) / across,
            X1 = a - 0.06 + ((b - a + 0.12) * (k + 1)) / across;
          const Y0 = 0.12 + ((sill - 0.16) * r) / rows,
            Y1 = 0.12 + ((sill - 0.16) * (r + 1)) / rows;
          trim.quad(
            [X0 + 0.006, Y0 + 0.006, 0.032],
            [X1 - 0.006, Y0 + 0.006, 0.032],
            [X1 - 0.006, Y1 - 0.006, 0.032],
            [X0 + 0.006, Y1 - 0.006, 0.032],
            r === rows - 1 ? panel : (o.tile ?? CREAM),
            0.92 + 0.2 * chance(r * 9 + k, i)
          );
        }
    } else {
      trim.block(a, b, 0.14, sill - 0.08, 0.02, 0.045, panel, 'k');
      trim.block(a + 0.07, b - 0.07, 0.21, sill - 0.15, 0.045, 0.06, paint, 'k');
    }
  }
  trim.block(
    w0 - 0.02,
    w1 + 0.02,
    sill,
    sill + 0.06,
    -0.14,
    0.1,
    riser === 'tile' ? STONE : panel,
    'k'
  );
  const mullions = o.mullions ?? 2;
  const rail = 2.06;
  for (let i = 1; i <= mullions; i++) {
    const X = w0 + ((w1 - w0) * i) / (mullions + 1);
    trim.block(X - 0.022, X + 0.022, sill + 0.06, HEAD, -0.09, -0.03, paint, 'btk');
  }
  trim.block(w0, w1, rail, rail + 0.05, -0.09, -0.02, paint, 'lrk');
  for (let i = 0; i < (mullions + 1) * 2; i++) {
    const X = w0 + ((w1 - w0) * (i + 0.5)) / ((mullions + 1) * 2);
    trim.block(X - 0.012, X + 0.012, rail + 0.05, HEAD, -0.08, -0.05, paint, 'btk');
  }
  glass.quad(
    [w0, sill + 0.06, -0.075],
    [w1, sill + 0.06, -0.075],
    [w1, HEAD, -0.075],
    [w0, HEAD, -0.075],
    '#ffffff'
  );
  // The door's own frame: a transom with a light over it, and a flush stone sill.
  const door = SQUARE_DOORS[house.plan.id];
  trim.block(d0, d1, door.height + 0.015, door.height + 0.085, -0.14, -0.02, paint, 'lrk');
  glass.quad(
    [d0, door.height + 0.085, -0.075],
    [d1, door.height + 0.085, -0.075],
    [d1, HEAD, -0.075],
    [d0, HEAD, -0.075],
    '#ffffff'
  );
  trim.block(
    (d0 + d1) / 2 - 0.012,
    (d0 + d1) / 2 + 0.012,
    door.height + 0.085,
    HEAD,
    -0.08,
    -0.05,
    paint,
    'btk'
  );
  trim.block(d0, d1, -0.02, 0.016, -0.16, 0.16, STONE, 'bk');
  return opening(x0, x1, -0.03, SHOP_TOP);
}

/**
 * A panelled leaf with a glazed top, its hinge at the origin and its foot at
 * y 0. It reaches along +x from a left hinge and along -x from a right one.
 */
export function squareDoorLeaf(
  id: SquareHouseId,
  paint: string,
  panel: string,
  /** It opens (C15): something to pull it by from inside. */
  opens = false
): THREE.BufferGeometry {
  const { width, height, hinge } = SQUARE_DOORS[id];
  const m = new HouseMesh();
  const w = width - 0.02,
    h = height - 0.02,
    t = 0.045;
  const flip = hinge === 'left' ? 0 : -w;
  const block = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    c: string,
    hidden = ''
  ) => m.block(x0 + flip, x1 + flip, y0, y1, z0, z1, c, hidden);
  const s = 0.13,
    mid = 0.92;
  block(0, s, 0.01, h, 0, t, paint);
  block(w - s, w, 0.01, h, 0, t, paint);
  block(s, w - s, 0.01, 0.24, 0, t, paint, 'lr');
  block(s, w - s, mid, mid + 0.17, 0, t, paint, 'lr');
  block(s, w - s, h - 0.15, h, 0, t, paint, 'lr');
  block(s, w - s, 0.24, mid, 0.01, t - 0.015, panel, 'lrtb');
  block(s + 0.08, w - s - 0.08, 0.32, mid - 0.08, 0.004, t - 0.002, paint, '');
  for (const k of [1, 2])
    block(
      w * (k / 3) - 0.011,
      w * (k / 3) + 0.011,
      mid + 0.17,
      h - 0.15,
      0.012,
      t - 0.012,
      paint,
      'tb'
    );
  const up = (mid + 0.17 + h - 0.15) / 2;
  block(s, w - s, up - 0.011, up + 0.011, 0.012, t - 0.012, paint, 'lr');
  const brass = '#c8a24e';
  block(s, w - s, 0.05, 0.19, t, t + 0.006, brass, 'k');
  const grip = hinge === 'left' ? w - s / 2 : s / 2;
  block(grip - 0.03, grip + 0.03, mid - 0.06, mid + 0.2, t, t + 0.008, brass, 'k');
  m.add(
    new THREE.IcosahedronGeometry(0.038, 1).translate(grip + flip, mid + 0.06, t + 0.05),
    brass
  );
  if (opens) {
    block(grip - 0.03, grip + 0.03, mid - 0.06, mid + 0.2, -0.008, 0, brass, 'f');
    m.add(new THREE.IcosahedronGeometry(0.038, 1).translate(grip + flip, mid + 0.06, -0.05), brass);
    m.add(
      new THREE.CylinderGeometry(0.014, 0.014, 0.14, 7)
        .rotateX(Math.PI / 2)
        .translate(grip + flip, mid + 0.06, t / 2),
      brass
    );
  }
  return m.finish(new THREE.Matrix4())!;
}

/** Striped canvas on a light iron frame, its hem scalloped. */
export function awning(
  house: House,
  x0: number,
  x1: number,
  o: {
    top: number;
    drop: number;
    reach: number;
    colours: readonly [string, string];
    stripe?: number;
  }
) {
  const m = house.trim;
  const count = Math.round((x1 - x0) / (o.stripe ?? 0.42));
  const [y0, y1] = [o.top, o.top - o.drop];
  const [z0, z1] = [0.06, o.reach];
  const w = (x1 - x0) / count;
  for (let i = 0; i < count; i++) {
    const [a, b] = [x0 + i * w, x0 + (i + 1) * w];
    const c = o.colours[i % 2];
    // The cloth bellies a little between the wall and the front bar.
    const mid = (z0 + z1) / 2,
      ym = (y0 + y1) / 2 - 0.025;
    m.quad([a, ym, mid], [b, ym, mid], [b, y0, z0], [a, y0, z0], c);
    m.quad([a, y1, z1], [b, y1, z1], [b, ym, mid], [a, ym, mid], c, [1, 1.02]);
    m.quad(
      [a, y0 - 0.02, z0],
      [b, y0 - 0.02, z0],
      [b, ym - 0.02, mid],
      [a, ym - 0.02, mid],
      c,
      0.7
    );
    m.quad(
      [a, ym - 0.02, mid],
      [b, ym - 0.02, mid],
      [b, y1 - 0.02, z1],
      [a, y1 - 0.02, z1],
      c,
      0.7
    );
    const hem = y1 - 0.13,
      tip = y1 - 0.2;
    for (const [z, face] of [
      [z1 + 0.004, 1],
      [z1 - 0.004, -1],
    ] as const) {
      const line: V2[] = [
        [a, y1],
        [a, hem],
        [a + w * 0.22, tip + 0.022],
        [a + w * 0.5, tip],
        [a + w * 0.78, tip + 0.022],
        [b, hem],
        [b, y1],
      ];
      m.wall(line, [], z, c, face);
    }
  }
  for (const x of [x0 + 0.03, x1 - 0.03]) {
    m.bar([x, y0 - 0.36, 0.05], [x, y1 - 0.02, z1 - 0.02], 0.024, IRON);
    m.quad([x, y0, z0], [x, y1, z1], [x, y1 - 0.03, z1], [x, y0 - 0.03, z0], IRON);
  }
  m.block(x0, x1, y1 - 0.035, y1, z1 - 0.03, z1 - 0.005, IRON, 't');
}

/** Two pitches of a roof whose ridge runs from the front wall to the back. */
export function gableRoof(
  house: House,
  o: {
    readonly eaves: number;
    readonly ridge: number;
    readonly front: number;
    readonly back: number;
    readonly half: number;
    readonly over?: number;
    readonly tile: number;
    readonly course: number;
    readonly colours: readonly string[];
    readonly rolled?: boolean;
    readonly seed: number;
    readonly crest?: string;
  }
) {
  const { eaves, ridge, front, back, half, over = 0.16 } = o;
  const run = Math.hypot(half, ridge - eaves);
  const c = half / run,
    s = (ridge - eaves) / run;
  const slope = run + over;
  const length = front - back;
  const low = eaves - over * s,
    out = half + over * c;
  const common = {
    slope,
    length,
    tile: o.tile,
    course: o.course,
    colours: o.colours,
    rolled: o.rolled,
  };
  // Both pitches look at the neighbours, far above anybody's head.
  coursedSlope(house.trim, {
    ...common,
    foot: [-out, low, back],
    along: [0, 0, 1],
    up: [c, s, 0],
    seed: o.seed,
  });
  coursedSlope(house.trim, {
    ...common,
    foot: [out, low, front],
    along: [0, 0, -1],
    up: [-c, s, 0],
    seed: o.seed + 1,
  });
  for (const side of [-1, 1] as const) gutter(house, side * out, low, back, front, side);
  ridgeTiles(
    house.trim,
    [0, ridge - 0.02, front],
    [0, ridge - 0.02, back],
    0.13,
    o.crest ?? o.colours[0],
    o.seed
  );
}

/** Two pitches of a roof whose ridge runs along the street. */
export function streetRoof(
  house: House,
  o: {
    readonly eaves: number;
    readonly ridge: number;
    readonly x0: number;
    readonly x1: number;
    readonly over?: number;
    readonly tile: number;
    readonly course: number;
    readonly colours: readonly string[];
    readonly rolled?: boolean;
    readonly seed: number;
    readonly crest?: string;
  }
) {
  const { eaves, ridge, x0, x1, over = 0.3 } = o;
  const half = house.plan.depth / 2;
  const run = Math.hypot(half, ridge - eaves);
  const c = half / run,
    s = (ridge - eaves) / run;
  const slope = run + over;
  const common = {
    slope,
    length: x1 - x0,
    tile: o.tile,
    course: o.course,
    colours: o.colours,
    rolled: o.rolled,
  };
  const low = eaves - over * s;
  tiledSlope(house.trim, {
    ...common,
    foot: [x0, low, over * c],
    along: [1, 0, 0],
    up: [0, s, -c],
    seed: o.seed,
  });
  coursedSlope(house.trim, {
    ...common,
    foot: [x1, low, -2 * half - over * c],
    along: [-1, 0, 0],
    up: [0, s, c],
    seed: o.seed + 1,
  });
  ridgeTiles(
    house.trim,
    [x0, ridge - 0.02, -half],
    [x1, ridge - 0.02, -half],
    0.13,
    o.crest ?? o.colours[0],
    o.seed
  );
  const m = house.trim;
  for (const z of [over * c, -2 * half - over * c]) {
    const front = z > 0;
    const wall = front ? 0 : -2 * half;
    if (front)
      m.quad(
        [x0, low - 0.01, wall],
        [x1, low - 0.01, wall],
        [x1, low - 0.01, z],
        [x0, low - 0.01, z],
        CREAM,
        0.72
      );
    else
      m.quad(
        [x0, low - 0.01, z],
        [x1, low - 0.01, z],
        [x1, low - 0.01, wall],
        [x0, low - 0.01, wall],
        CREAM,
        0.72
      );
    const lip = front ? 0.1 : -0.1;
    m.block(x0, x1, low - 0.07, low + 0.015, Math.min(z, z + lip), Math.max(z, z + lip), IRON, 't');
  }
}

function gutter(house: House, x: number, y: number, z0: number, z1: number, side: 1 | -1) {
  const m = house.trim;
  m.block(
    Math.min(x, x + side * 0.1),
    Math.max(x, x + side * 0.1),
    y - 0.07,
    y + 0.015,
    z0,
    z1,
    IRON,
    't'
  );
  const wall = side * (house.plan.width / 2);
  const [a, b] = side < 0 ? [x, wall] : [wall, x];
  m.quad([a, y - 0.01, z0], [b, y - 0.01, z0], [b, y - 0.01, z1], [a, y - 0.01, z1], CREAM, 0.72);
}

/** A rainwater pipe with its hopper and shoe, on the front wall. */
export function downpipe(house: Finishes, x: number, top: number, z = 0.07) {
  const m = house.trim;
  m.block(x - 0.035, x + 0.035, 0.1, top, z - 0.035, z + 0.035, IRON, 'btk');
  m.block(x - 0.1, x + 0.1, top, top + 0.2, z - 0.07, z + 0.09, IRON, 'k');
  for (const y of [0.5, top * 0.5, top - 0.5])
    m.block(x - 0.055, x + 0.055, y - 0.03, y + 0.03, z - 0.07, z + 0.05, IRON, 'k');
}

export function chimney(
  house: House,
  o: {
    readonly x: number;
    readonly z: number;
    readonly from: number;
    readonly to: number;
    readonly w?: number;
    readonly d?: number;
    readonly wall: Masonry;
    readonly pots: number;
    readonly seed?: number;
  }
) {
  const { x, z, from, to, w = 0.9, d = 0.52, wall } = o;
  house[wall.layer].block(x - w / 2, x + w / 2, from, to, z - d / 2, z + d / 2, wall.colour, 'tb');
  const m = house.trim;
  m.block(
    x - w / 2 - 0.05,
    x + w / 2 + 0.05,
    to - 0.24,
    to - 0.14,
    z - d / 2 - 0.05,
    z + d / 2 + 0.05,
    STONE
  );
  m.block(
    x - w / 2 - 0.08,
    x + w / 2 + 0.08,
    to,
    to + 0.09,
    z - d / 2 - 0.08,
    z + d / 2 + 0.08,
    STONE
  );
  for (let i = 0; i < o.pots; i++) {
    const X = x + ((i + 0.5) / o.pots - 0.5) * w * 0.92;
    const h = 0.34 + 0.16 * chance(i, o.seed ?? 3);
    m.add(
      new THREE.CylinderGeometry(0.095, 0.125, h, 9, 1, true).translate(X, to + 0.09 + h / 2, z),
      '#b06242'
    );
    m.add(
      new THREE.CylinderGeometry(0.115, 0.115, 0.06, 9).translate(X, to + 0.09 + h, z),
      '#8f4a33'
    );
  }
}

/** A gabled dormer standing on a street roof: `z` is its front face. */
export function dormer(
  house: House,
  o: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly w: number;
    readonly h: number;
    readonly rise: number;
    readonly reach: number;
    readonly pane: Pane;
    readonly paint: string;
    readonly tiles: readonly string[];
    readonly seed: number;
  }
) {
  const { x, y, z, w, h, rise, reach } = o;
  const m = house.trim;
  const half = w / 2;
  house.within(new THREE.Matrix4().makeTranslation(x, 0, z), () => {
    const wall: Masonry = { layer: 'trim', colour: o.paint };
    const hole = sash(house, wall, {
      x: 0,
      y: y + 0.12,
      w: w - 0.34,
      h: h - 0.2,
      pane: o.pane,
      head: 'none',
    });
    m.wall(
      [
        [-half, y],
        [half, y],
        [half, y + h],
        [0, y + h + rise],
        [-half, y + h],
      ],
      [hole],
      0,
      o.paint
    );
    m.quad([half, y, 0], [half, y, -reach], [half, y + h, -reach], [half, y + h, 0], o.paint, 0.9);
    m.quad(
      [-half, y, -reach],
      [-half, y, 0],
      [-half, y + h, 0],
      [-half, y + h, -reach],
      o.paint,
      0.9
    );
    const over = 0.12,
      run = Math.hypot(half, rise);
    const [c, s] = [half / run, rise / run];
    const slope = run + over;
    const common = {
      slope,
      length: reach + 0.14,
      tile: 0.24,
      course: 0.24,
      colours: o.tiles,
      lap: 0.028,
    };
    const [ox, oy] = [half + over * c, y + h - over * s];
    tiledSlope(m, {
      ...common,
      foot: [-ox, oy, -reach],
      along: [0, 0, 1],
      up: [c, s, 0],
      seed: o.seed,
    });
    tiledSlope(m, {
      ...common,
      foot: [ox, oy, 0.14],
      along: [0, 0, -1],
      up: [-c, s, 0],
      seed: o.seed + 1,
    });
    m.moulding(
      [
        [-ox, oy],
        [0, y + h + rise],
        [ox, oy],
      ],
      -0.13,
      0,
      0,
      0.13,
      CREAM,
      'kt'
    );
    ridgeTiles(m, [0, y + h + rise, 0.14], [0, y + h + rise, -reach], 0.085, o.tiles[0], o.seed);
  });
}

/** Alternating corner stones up one edge of the front wall. */
export function quoins(
  house: House,
  x: number,
  side: 1 | -1,
  y0: number,
  y1: number,
  colour: string,
  step = 0.34
) {
  const count = Math.floor((y1 - y0) / step);
  for (let i = 0; i < count; i++) {
    const long = i % 2 ? 0.26 : 0.42;
    const [a, b] = side < 0 ? [x, x + long] : [x - long, x];
    house.trim.block(
      a,
      b,
      y0 + i * step + 0.012,
      y0 + (i + 1) * step - 0.012,
      0,
      0.035,
      colour,
      side < 0 ? 'k' : 'k'
    );
  }
}

/** A stone or timber course right across the front: steps of (height, projection) from `y` up. */
export function cornice(
  house: House,
  x0: number,
  x1: number,
  y: number,
  steps: readonly (readonly [number, number])[],
  colour: string
) {
  let at = y;
  for (const [height, out] of steps) {
    house.trim.block(x0, x1, at, at + height, 0, out, colour, 'k');
    at += height;
  }
  return at;
}

/** Lead capping along the top of a flat-topped wall. */
export const leadCap = (house: House, x0: number, x1: number, y: number, z0: number, z1: number) =>
  house.trim.block(x0, x1, y, y + 0.05, z0, z1, LEAD, 'b');
