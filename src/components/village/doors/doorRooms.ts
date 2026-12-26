/**
 * What there is behind the doors that open (C15): a hallway, a taproom, a tool shed, and
 * the way through to the back of the two shops. Each is only as deep as an open door
 * shows. Colours come from the square's print sheet, which also says how brightly each
 * one answers a lamp, so all of it is one draw with the square's own finish.
 */
import * as THREE from 'three';
import { DOORWAYS, LOAF_PASSAGE, type DoorwayId } from '../../../simulation/doorways';
import { MEADOW_ROW } from '../../../constants/meadowWay';
import { breadRack } from '../square/bakerGoods';
import { getMillSackGeometry } from '../../../utils/millSack';
import { sackAtRest } from '../sackPoses';
import { fruit } from '../square/fruitCrate';
import { chance, HouseMesh } from '../square/houseMesh';
import { bulbShape, lampShade } from '../square/realShelves';
import { lightShopRoom, MARK, SHOPS_KEEP_HOURS, type ShopRoom } from '../square/shopHours';
import { pubOn } from '../../../constants/pubFinish';
import { SQUARE_HOUSES, type SquareHouseId } from '../square/squarePlan';
import { chip, type Swatch } from '../square/squarePrint';
import { storeCounter } from '../square/grocerGoods';
import { GROCER_PRINT } from '../square/grocerPrint';
import { doorPlace, SHOP_BACK, SHOPS_WITH_A_BACK } from './doorCuts';

type Uv = readonly [number, number, number, number];
const flat = (name: Swatch): Uv => {
  const [u, v] = chip(name);
  return [u, v, u, v];
};
/** Lit from above by one lamp: surfaces are painted a little under the sheet's colours. */
const DIM = '#b4b4b4';

class Room {
  readonly m = new HouseMesh();
  /** A shop's room, for the light it is seen by (finShops). */
  shop?: ShopRoom;
  constructor() {
    if (SHOPS_KEEP_HOURS) this.m.marks = [];
  }
  box(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    name: Swatch,
    shade = DIM,
    hidden = ''
  ) {
    this.m.block(x0, x1, y0, y1, z0, z1, shade, hidden, flat(name));
  }
  add(g: THREE.BufferGeometry, x: number, y: number, z: number, name: Swatch, shade = DIM) {
    this.m.add(g.translate(x, y, z), shade, chip(name));
  }
  /** Four walls, floor and ceiling seen from inside, with the thickness of the wall round the door. */
  shell(o: {
    readonly x0: number;
    readonly x1: number;
    readonly top: number;
    readonly back: number;
    /** The front wall's inner and outer faces. */
    readonly front: number;
    readonly face: number;
    readonly width: number;
    readonly height: number;
    readonly wall: Swatch;
    readonly dado?: Swatch;
    readonly rail?: number;
    readonly floor: Swatch;
    readonly reveal: Swatch;
    readonly ceiling?: Swatch;
  }) {
    const { m } = this;
    const { x0, x1, top, back, front, face, width, height } = o;
    const w = width / 2;
    const white = '#ffffff';
    const sides = (y0: number, y1: number, name: Swatch, low: number, high: number, inset = 0) => {
      const uv = flat(name);
      const [l, r, b] = [x0 + inset, x1 - inset, back + inset];
      m.quad([l, y0, b], [r, y0, b], [r, y1, b], [l, y1, b], white, [low, high], uv);
      m.quad(
        [l, y0, front],
        [l, y0, b],
        [l, y1, b],
        [l, y1, front],
        white,
        [low * 0.86, high * 0.9],
        uv
      );
      m.quad(
        [r, y0, b],
        [r, y0, front],
        [r, y1, front],
        [r, y1, b],
        white,
        [low * 0.86, high * 0.9],
        uv
      );
      for (const [a, c, from] of [
        [l, -w, y0],
        [w, r, y0],
        [-w, w, Math.max(y0, height)],
      ])
        if (from < y1)
          m.quad(
            [c, from, front],
            [a, from, front],
            [a, y1, front],
            [c, y1, front],
            white,
            [low * 0.7, high * 0.75],
            uv
          );
    };
    const rail = o.dado ? (o.rail ?? 1) : 0;
    sides(rail, top, o.wall, 0.62, 0.74);
    if (o.dado) {
      sides(0, rail, o.dado, 0.42, 0.62);
      // Skirting and dado rail, along the walls that show.
      for (const [y, h, d] of [
        [0, 0.12, 0.02],
        [rail - 0.02, 0.05, 0.035],
      ]) {
        this.box(x0, x1, y, y + h, back, back + d, o.reveal, DIM, 'lrkb');
        this.box(x0, x0 + d, y, y + h, back, front, o.reveal, '#9a9a9a', 'lkfb');
        this.box(x1 - d, x1, y, y + h, back, front, o.reveal, '#9a9a9a', 'rkfb');
      }
    }
    const floor = flat(o.floor);
    m.quad(
      [x0, 0, front],
      [x1, 0, front],
      [x1, 0, back],
      [x0, 0, back],
      white,
      [0.74, 0.52],
      floor
    );
    m.quad(
      [x0, top, back],
      [x1, top, back],
      [x1, top, front],
      [x0, top, front],
      white,
      0.6,
      flat(o.ceiling ?? 'ceiling')
    );
    const jamb = flat(o.reveal);
    m.quad([-w, 0, face], [w, 0, face], [w, 0, front], [-w, 0, front], white, 0.62, floor);
    m.quad(
      [-w, 0, face],
      [-w, 0, front],
      [-w, height, front],
      [-w, height, face],
      white,
      0.66,
      jamb
    );
    m.quad([w, 0, front], [w, 0, face], [w, height, face], [w, height, front], white, 0.66, jamb);
    m.quad(
      [-w, height, front],
      [w, height, front],
      [w, height, face],
      [-w, height, face],
      white,
      0.5,
      jamb
    );
  }
  /** Runs of boards or tiles: thin lines on the floor from the door to the back wall. */
  boards(x0: number, x1: number, back: number, front: number, step: number, name: Swatch) {
    for (let x = x0 + step; x < x1 - 0.02; x += step)
      this.m.quad(
        [x - 0.004, 0.003, front],
        [x + 0.004, 0.003, front],
        [x + 0.004, 0.003, back],
        [x - 0.004, 0.003, back],
        '#ffffff',
        0.5,
        flat(name)
      );
  }
  lamp(x: number, y: number, z: number, top: number, r = 0.15, shade: Swatch = 'cream') {
    this.box(x - 0.008, x + 0.008, y + 0.06, top, z - 0.008, z + 0.008, 'iron', DIM, 'tb');
    if (SHOPS_KEEP_HOURS) {
      lampShade(this.m, [x, y + 0.04, z], r * 0.3, r, r * 0.8, chip(shade));
      this.add(bulbShape(r * 0.8), x, y - 0.02, z, 'lamp', '#ffffff');
      return;
    }
    // ART finShops: goes when finShops is on for good.
    this.add(
      new THREE.CylinderGeometry(r * 0.3, r, r * 0.8, 12, 1, true),
      x,
      y + 0.04,
      z,
      shade,
      '#dddddd'
    );
    this.add(new THREE.SphereGeometry(r * 0.48, 10, 7), x, y - 0.02, z, 'lamp', '#ffffff');
  }
}

/** Behind the shop: a white passage that turns the corner to the stairs, a lamp round the bend. */
function shopBack(r: Room, id: SquareHouseId) {
  const back = SHOP_BACK - 1;
  if (SHOPS_KEEP_HOURS) {
    // It goes dark with the shop, whose one bulb does not reach round the wall.
    r.shop = { x0: -0.45, x1: 1.5, top: 2.25, back: back - 0.7, bulb: [2.4, 1.94, SHOP_BACK] };
    r.m.mark = MARK.shell;
  }
  r.shell({
    x0: -0.45,
    x1: 1.5,
    top: 2.25,
    back,
    front: SHOP_BACK - 0.1,
    face: SHOP_BACK,
    width: 0.8,
    height: 2.02,
    wall: SHOPS_KEEP_HOURS ? 'cream' : 'white',
    dado: id === 'baker' ? 'sage' : 'teal',
    rail: 0.95,
    floor: 'tilefloor',
    reveal: 'wood',
  });
  for (const s of [-1, 1])
    r.box(
      s * 0.44 - 0.04,
      s * 0.44 + 0.04,
      0,
      2.1,
      SHOP_BACK - 0.02,
      SHOP_BACK + 0.03,
      'wood',
      DIM,
      'kb'
    );
  r.box(-0.48, 0.48, 2.02, 2.1, SHOP_BACK - 0.02, SHOP_BACK + 0.035, 'wood', DIM, 'k');
  if (SHOPS_KEEP_HOURS) r.m.mark = MARK.lamp;
  r.lamp(0.55, 1.95, back + 0.4, 2.25, 0.13);
  if (SHOPS_KEEP_HOURS) r.m.mark = MARK.goods;
  if (id === 'baker' && SHOPS_KEEP_HOURS) {
    breadRack(r.m, -0.38, 0.4, back + 0.05);
    // The next bake's flour, slid in under the lowest tray, in the mill's own sack.
    const under = sackAtRest({ x: 0.03, z: back + 0.27, yaw: Math.PI / 2 - 0.05 }, 0.7);
    r.m.add(getMillSackGeometry('strong').clone().applyMatrix4(under), '#d8d8d8', chip('linen'));
  } else if (id === 'baker') {
    // ART finShops: goes when finShops is on for good.
    // An apron on its hook, and a flour sack under it.
    r.box(-0.1, 0.12, 1.05, 1.62, back + 0.02, back + 0.05, 'linen', '#e8e8e8', 'k');
    r.add(
      new THREE.SphereGeometry(0.2, 10, 7).scale(1, 1.35, 0.8),
      -0.16,
      0.25,
      back + 0.2,
      'flour',
      '#cfcfcf'
    );
  } else if (id === 'provisions' && GROCER_PRINT) storeCounter(r.m, -0.36, 0.62, back);
  else {
    // ART endStreet: goes when endStreet is on for good.
    // Tea chests, one on the other.
    r.box(-0.4, 0.06, 0, 0.44, back + 0.04, back + 0.46, 'wood', '#c4c4c4', 'kb');
    r.box(-0.36, 0.02, 0.44, 0.82, back + 0.06, back + 0.42, 'ochre', '#a4a4a4', 'kb');
    r.box(-0.28, -0.06, 0.52, 0.72, back + 0.42, back + 0.425, 'paper', '#dddddd', 'k');
  }
}

/** A coat on a peg: shoulders, body and a sleeve, in one colour. */
function coat(r: Room, x: number, y: number, z: number, side: 1 | -1, name: Swatch) {
  r.add(
    new THREE.CapsuleGeometry(0.1, 0.5, 3, 8).scale(0.7, 1, 1.3),
    x + side * 0.08,
    y - 0.42,
    z,
    name
  );
  r.add(
    new THREE.CapsuleGeometry(0.045, 0.36, 3, 6).rotateX(0.12),
    x + side * 0.1,
    y - 0.42,
    z + 0.15,
    name,
    '#a0a0a0'
  );
  r.add(new THREE.SphereGeometry(0.02, 6, 5), x + side * 0.05, y + 0.06, z, 'brass');
}

function picture(
  r: Room,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  sky: Swatch,
  land: Swatch
) {
  r.box(x - w / 2, x + w / 2, y - h / 2, y + h / 2, z, z + 0.02, 'brass', DIM, 'k');
  r.box(
    x - w / 2 + 0.03,
    x + w / 2 - 0.03,
    y - 0.02,
    y + h / 2 - 0.03,
    z + 0.02,
    z + 0.022,
    sky,
    '#dcdcdc',
    'klrtb'
  );
  r.box(
    x - w / 2 + 0.03,
    x + w / 2 - 0.03,
    y - h / 2 + 0.03,
    y - 0.02,
    z + 0.02,
    z + 0.022,
    land,
    '#cccccc',
    'klrtb'
  );
}

/** A cottage hallway: runner, coats, a lamp on the table, and the kitchen door ajar at the end. */
function hallway(r: Room, rose: boolean) {
  const [x0, x1, back, front] = [-1.0, 1.2, -2.3, -0.24];
  r.shell({
    x0,
    x1,
    top: 2.38,
    back,
    front,
    face: -0.016,
    width: 0.94,
    height: 1.97,
    wall: rose ? 'rose' : 'cream',
    dado: rose ? 'cream' : 'bluewall',
    rail: 0.98,
    floor: 'floor',
    reveal: 'white',
  });
  r.boards(x0, x1, back, front, 0.17, 'dark');
  // The runner, with a border.
  const rug: Swatch = rose ? 'plum' : 'red';
  r.box(-0.34, 0.42, 0.002, 0.012, back + 0.25, -0.42, 'ochre', '#a8a8a8', 'b');
  r.box(-0.29, 0.37, 0.012, 0.016, back + 0.31, -0.48, rug, '#c0c0c0', 'b');
  for (let i = 0; i < 4; i++)
    r.add(
      new THREE.BoxGeometry(0.14, 0.004, 0.14).rotateY(Math.PI / 4),
      0.04,
      0.018,
      back + 0.55 + i * 0.35,
      'cream',
      '#cfcfcf'
    );
  // The kitchen beyond, ajar, with its own light.
  r.box(-0.52, 0.2, 0, 1.98, back, back + 0.03, 'wood', DIM, 'kb');
  r.box(-0.46, 0.14, 0, 1.92, back + 0.03, back + 0.034, 'lamp', '#8a7350', 'klrtb');
  r.box(-0.46, -0.02, 0, 1.92, back + 0.034, back + 0.07, rose ? 'sage' : 'white', DIM, 'kb');
  r.add(new THREE.SphereGeometry(0.026, 8, 6), -0.07, 0.95, back + 0.1, 'brass');
  // Coats and a hat on the right, over the boots.
  coat(r, x1 - 0.17, 1.62, -1.0, 1, rose ? 'navy' : 'ochre');
  coat(r, x1 - 0.17, 1.6, -1.42, 1, rose ? 'teal' : 'plum');
  r.box(x1 - 0.03, x1, 1.6, 1.7, -1.75, -0.75, 'wood', DIM, 'r');
  for (const [z, h] of [
    [-0.95, 0.3],
    [-1.08, 0.3],
    [-1.36, 0.24],
    [-1.49, 0.24],
  ]) {
    r.add(new THREE.CylinderGeometry(0.05, 0.05, h, 8), x1 - 0.2, h / 2, z, 'dark');
    r.box(x1 - 0.34, x1 - 0.16, 0, 0.07, z - 0.045, z + 0.045, 'dark', DIM, 'b');
  }
  // A narrow table against the back wall, a lamp and the post on it.
  r.box(0.45, 1.12, 0.72, 0.76, back + 0.03, back + 0.36, 'wood', '#cfcfcf');
  for (const x of [0.5, 1.07])
    for (const z of [back + 0.07, back + 0.32])
      r.box(x - 0.02, x + 0.02, 0, 0.72, z - 0.02, z + 0.02, 'wood', DIM, 'tb');
  r.add(
    new THREE.CylinderGeometry(0.03, 0.06, 0.2, 10),
    0.92,
    0.86,
    back + 0.2,
    rose ? 'teal' : 'navy'
  );
  r.add(
    new THREE.CylinderGeometry(0.07, 0.14, 0.17, 12, 1, true),
    0.92,
    1.06,
    back + 0.2,
    'lamp',
    '#d8c08a'
  );
  r.box(0.52, 0.7, 0.76, 0.775, back + 0.12, back + 0.24, 'paper', '#e4e4e4', 'b');
  picture(r, 0.8, 1.55, back, 0.42, 0.34, 'bluewall', 'parsley');
  r.lamp(0.05, 2.02, -1.35, 2.38, 0.15, rose ? 'rose' : 'cream');
}

/**
 * Behind the bar (ART finPub): three bays of old mirror in a dark frame under a cornice.
 * The glass is brown with smoke, darker below, and shows the room's two lamps again.
 */
function backBar(r: Room, back: number) {
  const [x0, x1, low, high] = [-1.38, 1.28, 1.24, 2.36];
  r.box(x0, x1, low, high, back, back + 0.016, 'dark', '#8a8a8a', 'k');
  r.box(x0 - 0.05, x1 + 0.05, high, high + 0.09, back, back + 0.15, 'wood', '#9a9a9a', 'k');
  r.box(x0 - 0.08, x1 + 0.08, high + 0.09, high + 0.12, back, back + 0.2, 'dark', '#d0d0d0', 'k');
  const bay = (x1 - x0) / 3;
  for (let n = 0; n < 3; n += 1) {
    const [l, h] = [x0 + n * bay + 0.07, x0 + (n + 1) * bay - 0.07];
    const z = back + 0.018;
    const middle = low + 0.62;
    const glass = flat('string');
    for (const [y0, y1, shade] of [
      [low + 0.05, middle, [0.3, 0.62]],
      [middle, high - 0.06, [0.62, 1]],
    ] as const)
      r.m.quad([l, y0, z], [h, y0, z], [h, y1, z], [l, y1, z], '#e8dcc8', shade, glass);
    r.add(
      new THREE.CircleGeometry(0.06, 14).scale(1, 0.8, 1),
      (l + h) / 2 + 0.1,
      2.16,
      z + 0.002,
      'lamp',
      '#a88a58'
    );
    // The posts between.
    if (n) r.box(l - 0.12, l - 0.02, low, high, back, back + 0.05, 'wood', '#b0b0b0', 'kb');
  }
  picture(r, 1.49, 1.72, back, 0.28, 0.34, 'sage', 'parsley');
}

/** The taproom: the bar at the back with its pumps, bottles in the lamplight, a table by the wall. */
function taproom(r: Room) {
  const [x0, x1, back, front] = [-1.7, 1.7, -3.2, -0.3];
  r.shell({
    x0,
    x1,
    top: 2.7,
    back,
    front,
    face: 0.02,
    width: 1.22,
    height: 2.27,
    wall: pubOn('door') ? 'flour' : 'ochre',
    dado: 'wood',
    rail: 1.1,
    floor: 'floor',
    reveal: 'dark',
    ceiling: 'cream',
  });
  r.boards(x0, x1, back, front, 0.2, 'dark');
  for (const z of [-0.95, -1.75, -2.55])
    r.box(x0, x1, 2.52, 2.7, z - 0.07, z + 0.07, 'dark', DIM, 'tlr');
  // The bar, panelled, with a brass foot rail and three pumps.
  const bar = -2.52;
  r.box(x0, 1.0, 0, 1.06, bar - 0.4, bar, 'wood', '#a4a4a4', 'lkb');
  r.box(x0, 1.05, 1.06, 1.12, bar - 0.45, bar + 0.06, 'dark', '#ffffff', 'lb');
  for (let x = x0 + 0.24; x < 0.9; x += 0.5)
    r.box(x - 0.18, x + 0.18, 0.24, 0.9, bar, bar + 0.02, 'dark', '#d0d0d0', 'k');
  r.box(x0, 1.0, 0.13, 0.16, bar + 0.1, bar + 0.13, 'brass', '#ffffff', 'l');
  for (const x of [-0.55, -0.33, -0.11]) {
    r.box(x - 0.03, x + 0.03, 1.12, 1.2, bar - 0.2, bar - 0.14, 'brass', '#ffffff', 'b');
    r.add(
      new THREE.CylinderGeometry(0.022, 0.014, 0.3, 8),
      x,
      1.35,
      bar - 0.17,
      'white',
      '#e6e6e6'
    );
    r.add(new THREE.SphereGeometry(0.026, 8, 6), x, 1.51, bar - 0.17, 'brass', '#ffffff');
  }
  // Shelves of bottles before a warm mirror.
  if (pubOn('door')) backBar(r, back);
  else r.box(-1.3, 1.2, 1.3, 2.3, back, back + 0.02, 'brass', '#9a8456', 'klr'); // ART finPub: goes when finPub is on for good
  const drink = ['parsley', 'loaf', 'teal', 'ochre', 'red', 'cream', 'plum', 'crust'] as const;
  for (const [row, y] of [1.34, 1.74, 2.08].entries()) {
    r.box(-1.34, 1.24, y - 0.03, y, back + 0.02, back + 0.2, 'dark', '#ffffff', 'klr');
    for (let i = 0; i < 15; i++) {
      const x = -1.2 + i * 0.165 + (i % 3) * 0.012;
      const h = 0.17 + ((i * 7 + row * 5) % 4) * 0.018;
      const name = drink[(i * 3 + row * 2) % drink.length];
      r.add(
        new THREE.CylinderGeometry(0.034, 0.034, h, 6),
        x,
        y + h / 2,
        back + 0.11,
        name,
        '#e0e0e0'
      );
      r.add(
        new THREE.CylinderGeometry(0.012, 0.014, 0.08, 5),
        x,
        y + h + 0.04,
        back + 0.11,
        name,
        '#c0c0c0'
      );
    }
  }
  // Two glasses on the bar, one half drunk.
  for (const [x, h] of [
    [0.32, 0.12],
    [0.47, 0.06],
  ]) {
    r.add(
      new THREE.CylinderGeometry(0.036, 0.03, h, 10),
      x,
      1.12 + h / 2,
      bar - 0.12,
      'crust',
      '#ffffff'
    );
    r.add(
      new THREE.CylinderGeometry(0.037, 0.036, 0.022, 10),
      x,
      1.13 + h,
      bar - 0.12,
      'white',
      '#ffffff'
    );
  }
  // A settle and a round table along the right wall.
  r.box(1.28, x1, 0.4, 0.46, -2.0, -0.6, 'dark', '#e0e0e0', 'r');
  r.box(1.6, x1, 0.46, 1.25, -2.0, -0.6, 'wood', DIM, 'r');
  r.add(new THREE.CylinderGeometry(0.3, 0.3, 0.035, 18), 1.12, 0.72, -1.3, 'wood', '#e4e4e4');
  r.add(new THREE.CylinderGeometry(0.03, 0.13, 0.7, 8), 1.12, 0.35, -1.3, 'iron');
  r.add(new THREE.CylinderGeometry(0.04, 0.034, 0.13, 10), 1.08, 0.8, -1.24, 'crust', '#ffffff');
  r.lamp(-0.75, 1.96, -2.3, 2.7, 0.17, 'red');
  r.lamp(0.55, 1.96, -2.3, 2.7, 0.17, 'red');
}

/** The hall's vestibule: tiles, panelling, the inner doors and the roll of names. */
function vestibule(r: Room) {
  const [x0, x1, back, front] = [-2.55, 2.55, -4.0, -0.42];
  r.shell({
    x0,
    x1,
    top: 3.72,
    back,
    front,
    face: 0.05,
    width: 2.515,
    height: 3.4,
    wall: 'cream',
    dado: 'wood',
    rail: 1.25,
    floor: 'tilefloor',
    reveal: 'cream',
  });
  // Black and white tiles, laid square.
  const tile = 0.425;
  for (let i = 0; i < 12; i++)
    for (let k = 0; k < 9; k++) {
      if ((i + k) % 2) continue;
      const [x, z] = [x0 + i * tile, front - (k + 1) * tile];
      if (z < back + 0.1) continue;
      r.m.quad(
        [x, 0.002, z + tile],
        [x + tile, 0.002, z + tile],
        [x + tile, 0.002, z],
        [x, 0.002, z],
        '#ffffff',
        0.6,
        flat('shadow')
      );
    }
  // A red runner to the inner doors.
  r.box(-0.62, 0.62, 0.003, 0.012, back + 0.05, -0.5, 'brass', '#a0a0a0', 'bk');
  r.box(-0.56, 0.56, 0.012, 0.016, back + 0.05, -0.56, 'red', '#b8b8b8', 'bk');
  // Panels in the wainscot.
  for (let i = 0; i < 9; i++) {
    const z = front - 0.22 - i * 0.39;
    if (z < back + 0.2) break;
    for (const [s, x] of [
      [1, x0],
      [-1, x1],
    ] as const)
      r.box(
        Math.min(x, x + s * 0.015),
        Math.max(x, x + s * 0.015),
        0.24,
        1.08,
        z - 0.15,
        z + 0.15,
        'dark',
        '#d8d8d8',
        s > 0 ? 'l' : 'r'
      );
  }
  // The inner doors: glazed, with the light of the great room behind them.
  r.box(-0.98, 0.98, 0, 2.72, back, back + 0.06, 'wood', '#cccccc', 'kb');
  for (const s of [-1, 1]) {
    r.box(
      s * 0.45 - 0.42,
      s * 0.45 + 0.42,
      0.02,
      2.58,
      back + 0.06,
      back + 0.1,
      'dark',
      '#ffffff',
      'kb'
    );
    for (const y of [1.18, 1.62, 2.06])
      for (const d of [-0.18, 0.18])
        r.box(
          s * 0.45 + d - 0.15,
          s * 0.45 + d + 0.15,
          y - 0.19,
          y + 0.19,
          back + 0.1,
          back + 0.104,
          'lamp',
          '#9c8154',
          'klrtb'
        );
    r.box(
      s * 0.45 - 0.3,
      s * 0.45 + 0.3,
      0.2,
      0.82,
      back + 0.1,
      back + 0.115,
      'wood',
      '#dddddd',
      'k'
    );
    r.box(
      s * 0.09 - 0.02,
      s * 0.09 + 0.02,
      0.95,
      1.2,
      back + 0.1,
      back + 0.14,
      'brass',
      '#ffffff',
      'k'
    );
  }
  // A pediment over them, and the clock.
  r.box(-1.08, 1.08, 2.72, 2.84, back, back + 0.14, 'cream', '#dddddd', 'k');
  r.add(
    new THREE.CylinderGeometry(0.24, 0.24, 0.05, 24).rotateX(Math.PI / 2),
    0,
    3.22,
    back + 0.04,
    'dark',
    '#ffffff'
  );
  r.add(
    new THREE.CylinderGeometry(0.2, 0.2, 0.01, 24).rotateX(Math.PI / 2),
    0,
    3.22,
    back + 0.07,
    'white',
    '#ffffff'
  );
  r.box(-0.008, 0.008, 3.22, 3.36, back + 0.076, back + 0.08, 'shadow', '#ffffff', 'k');
  r.box(0, 0.1, 3.212, 3.228, back + 0.076, back + 0.08, 'shadow', '#ffffff', 'k');
  // Boards of names in gilt either side.
  for (const s of [-1, 1]) {
    r.box(s * 1.75 - 0.42, s * 1.75 + 0.42, 1.45, 2.75, back, back + 0.03, 'dark', '#ffffff', 'k');
    for (let i = 0; i < 11; i++) {
      const w = 0.24 + ((i * 5) % 4) * 0.03;
      r.box(
        s * 1.75 - w,
        s * 1.75 + w,
        2.56 - i * 0.095,
        2.585 - i * 0.095,
        back + 0.03,
        back + 0.032,
        'brass',
        '#ffffff',
        'klrtb'
      );
    }
  }
  // The parish banner's colours on the left, a bench on the right, a palm by the door.
  r.box(x1 - 0.42, x1 - 0.02, 0.42, 0.47, -3.0, -1.3, 'wood', '#dddddd', 'r');
  for (const z of [-2.9, -1.4])
    r.box(x1 - 0.4, x1 - 0.06, 0, 0.42, z - 0.03, z + 0.03, 'dark', '#ffffff', 'b');
  r.add(
    new THREE.CylinderGeometry(0.19, 0.14, 0.34, 14),
    x0 + 0.42,
    0.17,
    -3.45,
    'teal',
    '#dddddd'
  );
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4;
    r.add(
      new THREE.ConeGeometry(0.055, 0.86, 4)
        .scale(1, 1, 0.25)
        .translate(0, 0.43, 0)
        .rotateX(0.35 + (i % 3) * 0.2)
        .rotateY(a),
      x0 + 0.42,
      0.34,
      -3.45,
      'parsley',
      i % 2 ? '#d0d0d0' : '#a0a0a0'
    );
  }
  // Two globes on long rods.
  for (const x of [-1.3, 1.3]) {
    r.box(x - 0.01, x + 0.01, 2.98, 3.72, -2.21, -2.19, 'brass', '#cccccc', 'tb');
    r.add(new THREE.CylinderGeometry(0.06, 0.09, 0.07, 12), x, 2.97, -2.2, 'brass', '#ffffff');
    r.add(new THREE.SphereGeometry(0.15, 14, 10), x, 2.81, -2.2, 'lamp', '#ffffff');
  }
}

/** The tool shed: boards, a bench of pots, long tools on their nails, and a lantern. */
function shed(r: Room) {
  const [x0, x1, back, front] = [-1.16, 1.16, -2.08, -0.09];
  r.shell({
    x0,
    x1,
    top: 2.0,
    back,
    front,
    face: -0.055,
    width: 0.86,
    height: 1.86,
    wall: 'wood',
    floor: 'floor',
    reveal: 'cream',
    ceiling: 'dark',
  });
  for (let x = x0 + 0.17; x < x1; x += 0.17)
    r.box(x - 0.006, x + 0.006, 0, 2.0, back, back + 0.004, 'dark', '#ffffff', 'klrtb');
  for (let z = back + 0.17; z < front; z += 0.17)
    for (const [x, d] of [
      [x0, 1],
      [x1, -1],
    ])
      r.box(
        Math.min(x, x + d * 0.004),
        Math.max(x, x + d * 0.004),
        0,
        2.0,
        z - 0.006,
        z + 0.006,
        'dark',
        '#ffffff',
        'kftb'
      );
  r.boards(x0, x1, back, front, 0.2, 'dark');
  // The bench at the back on the right, with its shelf of pots.
  r.box(0.2, x1, 0.78, 0.83, back, back + 0.44, 'wood', '#e0e0e0', 'kr');
  for (const x of [0.24, 1.1])
    r.box(x - 0.03, x + 0.03, 0, 0.78, back + 0.36, back + 0.42, 'wood', DIM, 'tb');
  r.box(0.1, x1, 1.32, 1.35, back, back + 0.2, 'wood', '#e0e0e0', 'kr');
  const pot = (x: number, y: number, z: number, s = 1) => {
    r.add(
      new THREE.CylinderGeometry(0.066 * s, 0.045 * s, 0.11 * s, 10),
      x,
      y + 0.055 * s,
      z,
      'copper',
      '#d4d4d4'
    );
    r.add(
      new THREE.CylinderGeometry(0.074 * s, 0.074 * s, 0.028 * s, 10),
      x,
      y + 0.112 * s,
      z,
      'copper',
      '#e8e8e8'
    );
  };
  for (let i = 0; i < 5; i++) pot(0.24 + i * 0.2, 1.35, back + 0.1, 0.85 + (i % 3) * 0.14);
  for (const y of [0.83, 0.9, 0.97]) pot(0.42, y, back + 0.22, 1.1);
  pot(0.72, 0.83, back + 0.18, 1.25);
  for (let i = 0; i < 6; i++)
    r.add(
      new THREE.ConeGeometry(0.016, 0.2, 4)
        .translate(0, 0.1, 0)
        .rotateX(0.4)
        .rotateY(i * 1.05),
      0.72,
      0.96,
      back + 0.18,
      'parsley',
      '#d8d8d8'
    );
  // Fork, spade and rake on the back wall; a coil of hose and a riddle on the left.
  for (const [i, x] of [-0.2, -0.46, -0.72].entries()) {
    r.box(x - 0.016, x + 0.016, 0.62, 1.68, back + 0.03, back + 0.06, 'string', '#dcdcdc', 'b');
    r.box(x - 0.06, x + 0.06, 1.68, 1.72, back + 0.03, back + 0.06, 'string', '#dcdcdc');
    if (i === 1)
      r.box(x - 0.09, x + 0.09, 0.32, 0.64, back + 0.035, back + 0.05, 'steel', '#dddddd');
    else {
      r.box(x - 0.1, x + 0.1, 0.6, 0.63, back + 0.035, back + 0.055, 'steel', '#cccccc');
      for (const d of [-0.09, -0.03, 0.03, 0.09])
        r.box(
          x + d - 0.008,
          x + d + 0.008,
          0.34,
          0.6,
          back + 0.04,
          back + 0.055,
          'steel',
          '#dddddd',
          't'
        );
    }
  }
  r.add(
    new THREE.TorusGeometry(0.17, 0.03, 6, 18).rotateY(Math.PI / 2),
    x0 + 0.05,
    1.35,
    -1.5,
    'parsley',
    '#c4c4c4'
  );
  r.add(
    new THREE.TorusGeometry(0.15, 0.028, 6, 18).rotateY(Math.PI / 2),
    x0 + 0.09,
    1.33,
    -1.5,
    'parsley',
    '#a8a8a8'
  );
  // A sack of seed potatoes and a watering can.
  r.add(
    new THREE.SphereGeometry(0.2, 10, 7).scale(1, 1.2, 0.9),
    -0.86,
    0.22,
    back + 0.28,
    'string',
    '#e0e0e0'
  );
  r.add(new THREE.CylinderGeometry(0.1, 0.12, 0.22, 12), 0.66, 0.11, back + 0.3, 'teal', '#dddddd');
  r.box(0.76, 0.95, 0.12, 0.15, back + 0.29, back + 0.31, 'teal', '#dddddd');
  // The lantern on its hook.
  r.box(-0.105, -0.095, 1.86, 2.0, -1.205, -1.195, 'iron', DIM, 'tb');
  r.add(new THREE.CylinderGeometry(0.03, 0.075, 0.05, 8), -0.1, 1.84, -1.2, 'iron', '#ffffff');
  r.add(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 10), -0.1, 1.75, -1.2, 'lamp', '#ffffff');
  r.add(new THREE.CylinderGeometry(0.075, 0.075, 0.025, 10), -0.1, 1.68, -1.2, 'iron', '#ffffff');
}

/** Behind the fruiterer's: crates in tiers, scales on the counter, a string of onions. */
function fruiterer(r: Room) {
  const [x0, x1, back, front] = [-1.9, 0.9, -2.7, -0.2];
  if (SHOPS_KEEP_HOURS) return fruitShop(r, [x0, x1, back, front]);
  // ART finShops: the rest goes when finShops is on for good.
  r.shell({
    x0,
    x1,
    top: 2.6,
    back,
    front,
    face: 0.024,
    width: 1.02,
    height: 2.2,
    wall: 'cream',
    dado: 'sage',
    rail: 1.1,
    floor: 'tilefloor',
    reveal: 'navy',
  });
  r.boards(x0, x1, back, front, 0.3, 'shadow');
  const fruit = ['red', 'ochre', 'parsley', 'plum', 'crust', 'rose'] as const;
  for (const [tier, [y, z]] of [
    [0.3, back + 0.62],
    [0.72, back + 0.4],
    [1.14, back + 0.18],
  ].entries())
    for (let c = 0; c < 4; c++) {
      const x = x0 + 0.42 + c * 0.62;
      r.box(x - 0.28, x + 0.28, y - 0.12, y, z - 0.18, z + 0.18, 'wood', '#d4d4d4', 'kb');
      for (let i = 0; i < 8; i++)
        r.add(
          // Only the upper half shows over the crate.
          new THREE.SphereGeometry(0.066, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2),
          x - 0.2 + (i % 4) * 0.133,
          y + 0.02,
          z - 0.08 + Math.floor(i / 4) * 0.15,
          fruit[(c + tier * 2) % 6],
          i % 2 ? '#d8d8d8' : '#f0f0f0'
        );
    }
  r.box(x0, x1 - 0.2, 0, 0.16, back, back + 0.86, 'dark', '#ffffff', 'kb');
  // Onions by the door frame, a paper of prices on the wall.
  for (let i = 0; i < 7; i++)
    r.add(
      new THREE.IcosahedronGeometry(0.05, 1),
      x1 - 0.1,
      1.95 - i * 0.09,
      -1.5 + (i % 2) * 0.06,
      'crust',
      '#e8e8e8'
    );
  r.box(-0.3, 0.3, 1.7, 2.1, back, back + 0.01, 'dark', '#ffffff', 'k');
  for (let i = 0; i < 4; i++)
    r.box(
      -0.22,
      0.05 + (i % 2) * 0.12,
      2.0 - i * 0.08,
      2.02 - i * 0.08,
      back + 0.01,
      back + 0.012,
      'white',
      '#ffffff',
      'klrtb'
    );
  r.lamp(-0.3, 2.0, -1.75, 2.6, 0.17, 'sage');
}

/**
 * The same room as the lit shelves in the window beside it: dark boards, two long shelves
 * of jars and tins under a pendant, and below them the crates, one kind of fruit to each.
 */
function fruitShop(r: Room, [x0, x1, back, front]: readonly number[]) {
  r.shop = { x0, x1, top: 2.6, back, bulb: [-1.3, 2.05, back + 0.4] };
  r.m.mark = MARK.shell;
  r.shell({
    x0,
    x1,
    top: 2.6,
    back,
    front,
    face: 0.024,
    width: 1.02,
    height: 2.2,
    wall: 'wood',
    dado: 'dark',
    rail: 1.18,
    floor: 'floor',
    reveal: 'navy',
    ceiling: 'wood',
  });
  r.m.mark = MARK.goods;
  r.boards(x0, x1, back, front, 0.16, 'shadow');
  // The shelves run on round the wall you see first through the door.
  for (const y of [1.36, 1.8]) {
    r.box(x0, x1, y - 0.03, y, back, back + 0.2, 'wood', '#dcdcdc', 'kr');
    for (let n = 0; n < 13; n++) {
      const x = x0 + 0.14 + n * 0.21;
      const h = 0.15 + 0.12 * chance(n, y * 10);
      if (x > x1 - 0.1 || chance(n, y * 7) < 0.12) continue;
      const name = (['red', 'teal', 'crust', 'plum', 'ochre'] as const)[
        Math.floor(chance(n, y * 3) * 5)
      ];
      r.add(
        new THREE.CylinderGeometry(0.066, 0.07, h, 9),
        x,
        y + h / 2,
        back + 0.1,
        name,
        '#d0d0d0'
      );
      r.add(
        new THREE.CylinderGeometry(0.0715, 0.0725, h * 0.34, 9, 1, true),
        x,
        y + h * 0.45,
        back + 0.1,
        'paper',
        '#f0f0f0'
      );
    }
  }
  const swatch = ['red', 'ochre', 'parsley', 'plum', 'crust'] as const;
  for (const [tier, [y, z]] of [
    [0.34, back + 0.62],
    [0.78, back + 0.36],
  ].entries())
    for (let c = 0; c < 4; c++) {
      const x = x0 + 0.42 + c * 0.62;
      const kind = (c + tier * 2) % swatch.length;
      r.box(x - 0.28, x + 0.28, y - 0.13, y, z - 0.19, z + 0.19, 'wood', '#e8e8e8', 'kb');
      r.box(x - 0.262, x + 0.262, y, y + 0.002, z - 0.172, z + 0.172, 'dark', '#909090', 'kblrf');
      for (let i = 0; i < 12; i++) {
        const heap = i >= 9;
        const k = heap ? i - 9 : i;
        r.add(
          fruit('apple', 0.062, 6)
            .rotateX(0.4 * (chance(i, c + 3) - 0.4))
            .rotateY(chance(i, c) * 6),
          x + (heap ? (k - 1) * 0.13 + 0.03 : ((k % 5) - 2) * 0.104 + 0.012 * (chance(i, 4) - 0.5)),
          y + (heap ? 0.085 : 0.02),
          z + (heap ? 0 : k > 4 ? 0.075 : -0.06),
          swatch[kind],
          i % 3 ? '#e4e4e4' : '#ffffff'
        );
      }
    }
  r.box(x0, x1 - 0.2, 0, 0.21, back, back + 0.86, 'dark', '#ffffff', 'kb');
  r.box(x0, x1 - 0.2, 0.21, 0.65, back, back + 0.5, 'dark', '#d0d0d0', 'kb');
  // Onions by the door frame.
  for (let i = 0; i < 7; i++)
    r.add(
      new THREE.IcosahedronGeometry(0.05, 1),
      x1 - 0.1,
      1.95 - i * 0.09,
      -1.5 + (i % 2) * 0.06,
      'crust',
      '#e8e8e8'
    );
  r.m.mark = MARK.lamp;
  r.lamp(-0.3, 2.0, -1.75, 2.6, 0.17, 'sage');
}

/** The Daily Loaf's way through to the house next door, in the row's own frame. */
function loafPassage(r: Room) {
  const { x, width, height } = LOAF_PASSAGE;
  const wall = MEADOW_ROW.start + 0.36;
  // Out of the bakehouse is +z, so the opening can use the same shell.
  r.m.frame.makeTranslation(x, 0.012, wall);
  r.shell({
    x0: -width / 2,
    x1: 1.65,
    top: 2.35,
    back: -1.35,
    front: -0.36,
    face: 0.002,
    width,
    height,
    wall: 'cream',
    dado: 'sage',
    rail: 0.95,
    floor: 'floor',
    reveal: 'wood',
  });
  for (const s of [-1, 1])
    r.box(
      s * (width / 2 + 0.04) - 0.04,
      s * (width / 2 + 0.04) + 0.04,
      0,
      height + 0.08,
      -0.02,
      0.035,
      'wood',
      DIM,
      'kb'
    );
  r.box(-width / 2, width / 2, height, height + 0.08, -0.02, 0.035, 'wood', DIM, 'k');
  r.lamp(0.3, 2.02, -0.85, 2.35, 0.13);
  picture(r, -0.05, 1.45, -1.349, 0.3, 0.38, 'bluewall', 'ochre');
}

/** The room behind one door, or null where the square's own room is already there. */
export function roomBehind(id: DoorwayId, into: THREE.Matrix4): THREE.BufferGeometry | null {
  const r = new Room();
  if (id === 'daily-loaf') {
    loafPassage(r);
    return finished(r, into);
  }
  if (id in SQUARE_HOUSES) {
    if (!(SHOPS_WITH_A_BACK as readonly string[]).includes(id)) return null;
    shopBack(r, id as SquareHouseId);
  } else if (id === 'pub') taproom(r);
  else if (id === 'hall') vestibule(r);
  else if (id === 'shed') shed(r);
  else if (id === 'fruiterer') fruiterer(r);
  else hallway(r, id === 'rose-gable');
  return finished(r, into.clone().multiply(doorPlace(DOORWAYS[id])));
}

function finished(r: Room, place: THREE.Matrix4) {
  const g = r.m.finish(place);
  if (!SHOPS_KEEP_HOURS || !g) return g;
  return lightShopRoom(g, place, r.shop);
}
