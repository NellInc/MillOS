import * as THREE from 'three';
import { chance, type V3 } from './houseMesh';
import { IRON, good, type House } from './squareJoinery';
import { chip, type Swatch } from './squarePrint';
import { bakerWindow } from './bakerGoods';
import { BAY, BAYS_GROW } from './bayTrees';
import { fruitCrate } from './fruitCrate';
import { labelledWindow } from './grocerGoods';
import { GROCER_PRINT } from './grocerPrint';
import { MARK, SHOPS_KEEP_HOURS } from './shopHours';

const GILT = '#d6a945';
const OAK = '#8b623c',
  DARK_OAK = '#5e4027';

/** A clipped bay in a clay pot, as every other shop door has one. */
export function bayTree(house: House, x: number, z: number, seed = 0) {
  const m = house.trim;
  m.add(new THREE.CylinderGeometry(0.23, 0.17, 0.38, 10, 1).translate(x, 0.19, z), '#b0573a');
  m.add(new THREE.CylinderGeometry(0.255, 0.245, 0.07, 10).translate(x, 0.39, z), '#c46a48');
  m.add(new THREE.CylinderGeometry(0.022, 0.03, 0.62, 6, 1, true).translate(x, 0.7, z), DARK_OAK);
  if (BAYS_GROW) {
    // The heart of the crown; its leaves grow in the garden (`plantBays`).
    m.add(new THREE.IcosahedronGeometry(0.24, 1).translate(x, BAY.crown, z), '#2a4f25');
    m.add(
      new THREE.CircleGeometry(0.235, 10).rotateX(-Math.PI / 2).translate(x, 0.427, z),
      '#3d2b1f'
    );
    house.bays.push([x, z, seed]);
    return;
  }
  // ART finShops: goes when finShops is on for good (a green ball over six cut stones).
  m.add(
    new THREE.IcosahedronGeometry(0.3, 1).rotateY(seed).scale(1, 0.96, 1).translate(x, 1.18, z),
    '#33602f'
  );
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + seed;
    m.add(
      new THREE.OctahedronGeometry(0.05).translate(
        x + Math.cos(a) * 0.17,
        0.45,
        z + Math.sin(a) * 0.17
      ),
      ['#d8413f', '#f1e7dc', '#e8b440'][i % 3]
    );
  }
}

/** A slatted stand under the window with two baskets of whatever the shop sells. */
export function stand(
  house: House,
  x: number,
  z: number,
  fill: readonly [string, string],
  egg = false
) {
  const m = house.trim;
  for (const side of [-0.6, 0.6]) {
    m.block(x + side - 0.03, x + side + 0.03, 0, 0.52, z - 0.2, z - 0.14, OAK, 'bt');
    m.block(x + side - 0.03, x + side + 0.03, 0, 0.42, z + 0.14, z + 0.2, OAK, 'bt');
    m.bar([x + side, 0.16, z - 0.18], [x + side, 0.16, z + 0.18], 0.04, OAK);
  }
  m.block(x - 0.66, x + 0.66, 0.12, 0.155, z - 0.17, z + 0.17, OAK, '');
  m.add(new THREE.BoxGeometry(1.38, 0.045, 0.48).rotateX(0.22).translate(x, 0.5, z), OAK);
  if (SHOPS_KEEP_HOURS) {
    for (const [k, colour] of fill.entries())
      fruitCrate(
        house.goods,
        [x + (k ? 0.34 : -0.34), 0.51, z],
        0.22,
        egg ? 'egg' : 'apple',
        colour,
        x + z + k
      );
    return;
  }
  // ART finShops: goes when finShops is on for good (six cut stones to a basket).
  for (const [k, colour] of fill.entries()) {
    const X = x + (k ? 0.34 : -0.34);
    m.add(new THREE.BoxGeometry(0.54, 0.16, 0.38).rotateX(0.22).translate(X, 0.59, z), '#b88e52');
    for (let i = 0; i < 6; i++)
      m.add(
        new THREE.IcosahedronGeometry(egg ? 0.062 : 0.08, 0)
          .scale(1.12, 0.8, 1)
          .rotateY(i * 2.1)
          .translate(
            X + ((i % 3) - 1) * 0.15,
            0.685 - (i > 2 ? 0.035 : 0),
            z + (i > 2 ? 0.09 : -0.07)
          ),
        colour
      );
  }
}

export function doorMat(house: House, x: number) {
  house.trim.block(x - 0.42, x + 0.42, 0, 0.022, 0.2, 0.62, '#8a6a42', 'b');
}

/** The scrolled iron a hanging sign swings from. It stands out from the wall. */
function bracket(house: House, x: number, y: number, reach: number) {
  const m = house.trim;
  m.block(x - 0.03, x + 0.03, y - 0.46, y + 0.08, 0, 0.03, IRON, 'k');
  m.bar([x, y, 0.02], [x, y, reach + 0.08], 0.032, IRON);
  m.bar([x, y - 0.42, 0.02], [x, y - 0.02, reach * 0.55], 0.024, IRON);
  m.add(
    new THREE.TorusGeometry(0.085, 0.013, 4, 12).rotateY(Math.PI / 2).translate(x, y - 0.11, 0.13),
    IRON
  );
  m.add(new THREE.OctahedronGeometry(0.045).translate(x, y, reach + 0.11), GILT);
}
const hang = (house: House, x: number, y: number, z: number, drop: number) =>
  house.trim.bar([x, y - drop, z], [x, y, z], 0.014, IRON);

/** Each trade's gilded emblem, big enough to know across the square. */
export function tradeSign(
  house: House,
  trade: 'pretzel' | 'cleaver' | 'book' | 'horn' | 'key' | 'kettle' | 'ship',
  x: number,
  y: number
) {
  const m = house.trim;
  const reach = 0.78,
    z = 0.44;
  bracket(house, x, y, reach);
  const put = (g: THREE.BufferGeometry, colour = GILT) => m.add(g.translate(x, y, z), colour);
  if (trade === 'pretzel') {
    hang(house, x, y, z, 0.16);
    const loop = (dz: number, turn: number) =>
      put(
        new THREE.TorusGeometry(0.125, 0.036, 6, 14, Math.PI * 1.55)
          .rotateZ(turn)
          .translate(dz, -0.3, 0)
          .rotateY(-Math.PI / 2)
      );
    loop(-0.12, 0.55);
    loop(0.12, 1.05);
    put(
      new THREE.TorusGeometry(0.17, 0.036, 6, 12, Math.PI)
        .rotateZ(Math.PI)
        .translate(0, -0.36, 0)
        .rotateY(-Math.PI / 2)
    );
    return;
  }
  if (trade === 'book') {
    for (const side of [-1, 1]) {
      hang(house, x, y, z + side * 0.2, 0.17);
      put(
        new THREE.BoxGeometry(0.045, 0.36, 0.27)
          .rotateY(side * 0.32)
          .translate(-0.03, -0.35, side * 0.135),
        '#7a2f2c'
      );
      put(
        new THREE.BoxGeometry(0.05, 0.31, 0.24)
          .rotateY(side * 0.32)
          .translate(0.012, -0.35, side * 0.135),
        '#f0e3c0'
      );
    }
    return;
  }
  if (trade === 'horn') {
    for (const side of [-1, 1]) hang(house, x, y, z + side * 0.12, 0.16);
    put(new THREE.TorusGeometry(0.13, 0.026, 6, 16).translate(0, -0.29, 0).rotateY(Math.PI / 2));
    put(
      new THREE.CylinderGeometry(0.03, 0.115, 0.26, 9)
        .rotateZ(1.15)
        .translate(0.25, -0.4, 0)
        .rotateY(-Math.PI / 2)
    );
    return;
  }
  if (trade === 'key') {
    hang(house, x, y, z, 0.13);
    put(new THREE.TorusGeometry(0.12, 0.034, 6, 14).translate(0, -0.25, 0).rotateY(Math.PI / 2));
    put(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 7).translate(0, -0.6, 0));
    put(new THREE.BoxGeometry(0.035, 0.11, 0.17).translate(0, -0.79, 0.09));
    put(new THREE.BoxGeometry(0.035, 0.06, 0.12).translate(0, -0.66, 0.07));
    return;
  }
  if (trade === 'kettle') {
    const copper = '#c06f42';
    hang(house, x, y, z, 0.13);
    put(
      new THREE.TorusGeometry(0.15, 0.018, 5, 12, Math.PI)
        .translate(0, -0.3, 0)
        .rotateY(Math.PI / 2),
      IRON
    );
    put(new THREE.SphereGeometry(0.2, 12, 8).scale(1, 0.82, 1).translate(0, -0.44, 0), copper);
    put(new THREE.CylinderGeometry(0.075, 0.09, 0.05, 10).translate(0, -0.28, 0), GILT);
    put(
      new THREE.CylinderGeometry(0.022, 0.05, 0.26, 7).rotateX(0.85).translate(0, -0.4, 0.25),
      copper
    );
    return;
  }
  // A painted board for the butcher and the stores, with the emblem raised on both faces.
  const field = trade === 'ship' ? '#223f58' : '#24473a';
  for (const side of [-1, 1]) hang(house, x, y, z + side * 0.2, 0.12);
  m.block(x - 0.022, x + 0.022, y - 0.58, y - 0.12, z - 0.29, z + 0.29, GILT);
  m.block(x - 0.03, x + 0.03, y - 0.55, y - 0.15, z - 0.26, z + 0.26, field, 'tbkf');
  for (const side of [-1, 1]) {
    const X = side * 0.036;
    if (trade === 'cleaver') {
      put(new THREE.BoxGeometry(0.02, 0.17, 0.25).translate(X, -0.31, 0.05), '#dfe3e0');
      put(new THREE.BoxGeometry(0.024, 0.055, 0.19).translate(X, -0.26, -0.16), GILT);
    } else {
      put(new THREE.BoxGeometry(0.02, 0.07, 0.34).translate(X, -0.45, 0), GILT);
      put(new THREE.BoxGeometry(0.02, 0.2, 0.15).translate(X, -0.3, -0.03), '#f0e3c0');
      put(new THREE.BoxGeometry(0.018, 0.25, 0.018).translate(X, -0.31, 0.07), GILT);
    }
  }
}

/** The old wall lantern's bracket and hood; its lens and its pool of light are the shop's own. */
export function lanternBracket(house: House, x: number, y: number, z: number) {
  const m = house.trim;
  m.block(x - 0.045, x + 0.045, y - 0.02, y + 0.28, 0.05, 0.085, IRON, 'k');
  m.bar([x, y + 0.21, 0.08], [x, y + 0.21, z], 0.034, IRON);
  m.bar([x, y + 0.04, 0.08], [x, y + 0.21, z * 0.72], 0.022, IRON);
  m.add(new THREE.ConeGeometry(0.14, 0.11, 6).translate(x, y + 0.15, z), IRON);
  m.add(new THREE.CylinderGeometry(0.08, 0.04, 0.06, 6).translate(x, y - 0.13, z), IRON);
}

type Goods = 'bakery' | 'butcher' | 'provisions' | 'books' | 'post' | 'ironmonger' | 'tearooms';

/** What stands in the window, on the shelf behind the glass, and on the counter. */
export function windowGoods(house: House, goods: Goods, x0: number, x1: number, shelf: number) {
  house.print.mark = MARK.goods;
  if (goods === 'bakery' && SHOPS_KEEP_HOURS) bakerWindow(house, x0, x1, shelf);
  else layGoods(house, goods, x0, x1, shelf);
  house.print.mark = MARK.flat;
}

function layGoods(house: House, goods: Goods, x0: number, x1: number, shelf: number) {
  const m = house.print;
  const put = (g: THREE.BufferGeometry, name: Swatch, at: V3, day?: string) =>
    good(house, g, name, at, day);
  const w = x1 - x0;
  const z = -0.38;
  put(new THREE.BoxGeometry(w - 0.02, 0.05, 0.6), 'wood', [(x0 + x1) / 2, shelf - 0.025, z]);
  const across = (n: number, inset = 0.16) =>
    Array.from({ length: n }, (_, i) => x0 + inset + ((w - 2 * inset) * (i + 0.5)) / n);
  // ART finShops: goes when finShops is on for good (`bakerWindow`).
  if (goods === 'bakery') {
    for (const [i, x] of across(5).entries()) {
      put(new THREE.BoxGeometry(0.5, 0.05, 0.42).rotateX(0.3), 'wood', [x, shelf + 0.09, z]);
      for (let k = 0; k < 3; k++)
        put(
          i % 2
            ? new THREE.IcosahedronGeometry(0.1, 1).scale(1.05, 0.72, 1.05)
            : new THREE.CapsuleGeometry(0.055, 0.24, 3, 7).rotateX(Math.PI / 2 - 0.3),
          (i + k) % 3 ? 'crust' : 'loaf',
          [x + (k - 1) * 0.155, shelf + 0.17, z],
          '#dcdcdc'
        );
    }
    // A cake on a stand, and baguettes in a basket behind.
    put(new THREE.CylinderGeometry(0.17, 0.05, 0.13, 10), 'white', [
      x1 - 0.32,
      shelf + 0.4,
      z - 0.16,
    ]);
    put(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 12), 'rose', [
      x1 - 0.32,
      shelf + 0.525,
      z - 0.16,
    ]);
    put(new THREE.CylinderGeometry(0.15, 0.12, 0.34, 8), 'string', [
      x0 + 0.3,
      shelf + 0.17,
      z - 0.2,
    ]);
    for (let i = 0; i < 6; i++)
      put(
        new THREE.CapsuleGeometry(0.032, 0.56, 2, 6)
          .rotateZ((i - 2.5) * 0.09)
          .rotateX((i % 3) * 0.07),
        'crust',
        [x0 + 0.3 + (i - 2.5) * 0.045, shelf + 0.5, z - 0.2],
        '#dcdcdc'
      );
  } else if (goods === 'butcher') {
    m.bar([x0 + 0.05, 2.02, z], [x1 - 0.05, 2.02, z], 0.024, '#c9c9c9', chip('steel'));
    // Hams, a side of bacon and strings of sausages: no two hung at one height or turned one way.
    for (const [i, X] of across(8).entries()) {
      const x = X + 0.05 * (chance(i, 71) - 0.5),
        size = 0.78 + 0.3 * chance(i, 72),
        turn = chance(i, 73) * 3;
      put(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 4), 'steel', [x, 1.96, z]);
      if (i === 3 || i === 6)
        put(
          new THREE.CapsuleGeometry(0.115, 0.26, 3, 9).scale(1, 1, 0.42).rotateY(turn * 0.3),
          'ham',
          [x, 1.66, z],
          '#dcdcdc'
        );
      else if (i % 3 === 1)
        for (let k = 0; k < 4; k++)
          put(
            new THREE.CapsuleGeometry(0.032, 0.1, 2, 6).rotateZ(k % 2 ? 0.25 : -0.25),
            'sausage',
            [x + (k % 2 ? 0.025 : -0.025), 1.83 - k * 0.15, z]
          );
      else
        put(
          new THREE.LatheGeometry(
            [
              new THREE.Vector2(0.001, -0.3),
              new THREE.Vector2(0.11, -0.22),
              new THREE.Vector2(0.125, -0.08),
              new THREE.Vector2(0.06, 0.12),
              new THREE.Vector2(0.03, 0.2),
              new THREE.Vector2(0.001, 0.22),
            ],
            12
          )
            .scale(size, size, size * 0.8)
            .rotateZ(0.1 * (chance(i, 74) - 0.5))
            .rotateY(turn),
          i % 3 ? 'ham' : 'meat',
          [x, 1.9 - 0.2 * size, z],
          '#dcdcdc'
        );
    }
    for (const [i, x] of across(4, 0.1).entries()) {
      put(new THREE.BoxGeometry(0.66, 0.04, 0.4).rotateX(0.2), 'white', [x, shelf + 0.06, z]);
      const joints = i % 2 ? 5 : 3;
      for (let k = 0; k < joints; k++)
        put(
          i % 2
            ? new THREE.CapsuleGeometry(0.04, 0.15, 3, 7).rotateX(Math.PI / 2 - 0.2)
            : new THREE.SphereGeometry(0.095, 9, 6).scale(1, 0.62, 1.2).rotateY(k * 0.7),
          (i + k) % 3 ? 'meat' : i % 2 ? 'sausage' : 'ham',
          [x + ((k + 0.5) / joints - 0.5) * 0.58, shelf + 0.115, z]
        );
      put(new THREE.OctahedronGeometry(0.055).scale(1.6, 0.8, 1), 'parsley', [
        x + 0.36,
        shelf + 0.1,
        z + 0.12,
      ]);
    }
  } else if (goods === 'provisions' && GROCER_PRINT) {
    labelledWindow(m, across(3, 0.12), across(6, 0.05), shelf, z);
  } else if (goods === 'provisions') {
    // ART endStreet: goes when endStreet is on for good.
    for (const [i, x] of across(3, 0.12).entries()) {
      const rows = 4;
      for (let r = 0; r < rows; r++)
        for (let k = 0; k < rows - r; k++)
          put(
            new THREE.CylinderGeometry(0.075, 0.075, 0.16, 9),
            (['red', 'ochre', 'navy'] as const)[(i + r) % 3],
            [x + (k - (rows - r - 1) / 2) * 0.17, shelf + 0.08 + r * 0.165, z - 0.05]
          );
    }
    for (const [i, x] of across(6, 0.05).entries()) {
      put(new THREE.CylinderGeometry(0.055, 0.06, 0.15, 8), i % 2 ? 'rose' : 'sage', [
        x,
        shelf + 0.075,
        z + 0.18,
      ]);
      put(new THREE.CylinderGeometry(0.058, 0.058, 0.03, 8), 'cream', [x, shelf + 0.165, z + 0.18]);
    }
  } else if (goods === 'books') {
    const tones: Swatch[] = ['red', 'navy', 'ochre', 'teal', 'plum', 'cream', 'parsley'];
    let x = x0 + 0.08;
    for (let i = 0; x < x1 - 0.12; i++) {
      const t = 0.035 + 0.035 * chance(i, 31),
        h = 0.24 + 0.1 * chance(i, 32);
      const tone = tones[Math.floor(chance(i, 33) * tones.length)];
      if (i % 7 !== 5)
        put(new THREE.BoxGeometry(t - 0.004, h, 0.2), tone, [x + t / 2, shelf + h / 2, z - 0.08]);
      x += t + (i % 7 === 5 ? 0.14 : 0);
    }
    for (const [i, X] of across(3, 0.1).entries())
      for (const side of [-1, 1])
        put(
          new THREE.BoxGeometry(0.17, 0.02, 0.22).rotateZ(side * -0.16).rotateX(0.3),
          i === 1 ? 'cream' : 'paper',
          [X + side * 0.085, shelf + 0.08, z + 0.16]
        );
    // A globe among them.
    put(new THREE.CylinderGeometry(0.05, 0.075, 0.1, 8), 'dark', [
      x1 - 0.24,
      shelf + 0.05,
      z - 0.02,
    ]);
    put(
      new THREE.IcosahedronGeometry(0.13, 1),
      'teal',
      [x1 - 0.24, shelf + 0.24, z - 0.02],
      '#dcdcdc'
    );
  } else if (goods === 'post') {
    for (let i = 0; i < 9; i++) {
      const s = 0.16 + 0.16 * chance(i, 41);
      const X = x0 + 0.24 + ((w - 0.48) * (i % 5)) / 4;
      const y = shelf + (i > 4 ? 0.3 : 0) + s * 0.4;
      put(
        new THREE.BoxGeometry(s * 1.25, s * 0.8, s).rotateY((chance(i, 42) - 0.5) * 0.7),
        i % 3 ? 'paper' : 'linen',
        [X, y, z - (i % 2) * 0.1]
      );
      put(
        new THREE.BoxGeometry(0.018, s * 0.81 + 0.004, s * 1.02).rotateY(
          (chance(i, 42) - 0.5) * 0.7
        ),
        'string',
        [X, y, z - (i % 2) * 0.1]
      );
    }
    for (let i = 0; i < 12; i++)
      put(
        new THREE.BoxGeometry(0.11, 0.075, 0.006).rotateX(-0.2),
        (['navy', 'rose', 'sage', 'ochre'] as const)[i % 4],
        [x0 + 0.2 + (i % 4) * 0.14, 1.55 + Math.floor(i / 4) * 0.11, z - 0.1]
      );
  } else if (goods === 'ironmonger') {
    m.bar([x0 + 0.05, 2.0, z], [x1 - 0.05, 2.0, z], 0.02, '#c9c9c9', chip('iron'));
    for (const [i, x] of across(6).entries()) {
      if (i % 2) {
        put(
          new THREE.CylinderGeometry(0.12, 0.085, 0.2, 9, 1, true),
          i % 4 === 1 ? 'copper' : 'steel',
          [x, 1.72, z]
        );
        put(new THREE.TorusGeometry(0.1, 0.008, 4, 9, Math.PI), 'iron', [x, 1.82, z]);
      } else {
        // Hurricane lamps, one of them lit.
        put(new THREE.CylinderGeometry(0.06, 0.075, 0.05, 8), 'red', [x, 1.62, z]);
        put(new THREE.CylinderGeometry(0.05, 0.05, 0.13, 8), i === 2 ? 'lamp' : 'cream', [
          x,
          1.71,
          z,
        ]);
        put(new THREE.ConeGeometry(0.08, 0.08, 8), 'red', [x, 1.81, z]);
      }
    }
    for (const [i, x] of across(5, 0.1).entries()) {
      if (i % 2 === 0) {
        put(new THREE.SphereGeometry(0.13, 10, 6).scale(1, 0.8, 1), i ? 'copper' : 'teal', [
          x,
          shelf + 0.11,
          z,
        ]);
        put(new THREE.CylinderGeometry(0.018, 0.03, 0.17, 6).rotateZ(-0.8), i ? 'copper' : 'teal', [
          x + 0.15,
          shelf + 0.15,
          z,
        ]);
      } else
        for (let k = 0; k < 3; k++)
          put(new THREE.CylinderGeometry(0.13 - k * 0.022, 0.115 - k * 0.022, 0.09, 10), 'iron', [
            x,
            shelf + 0.045 + k * 0.09,
            z,
          ]);
    }
  } else {
    put(new THREE.BoxGeometry(w - 0.1, 0.02, 0.5), 'white', [(x0 + x1) / 2, shelf + 0.012, z]);
    for (const [i, x] of across(4, 0.1).entries()) {
      if (i % 2) {
        // Three tiers of cakes.
        put(new THREE.CylinderGeometry(0.012, 0.012, 0.52, 5), 'brass', [x, shelf + 0.28, z]);
        for (let t = 0; t < 3; t++) {
          const r = 0.2 - t * 0.045;
          put(new THREE.CylinderGeometry(r, r, 0.012, 12), 'white', [x, shelf + 0.1 + t * 0.18, z]);
          for (let k = 0; k < 5 - t; k++) {
            const a = (k / (5 - t)) * Math.PI * 2 + t;
            put(
              new THREE.IcosahedronGeometry(0.042, 0).scale(1, 0.8, 1),
              (['rose', 'crust', 'flour'] as const)[(k + t) % 3],
              [x + Math.cos(a) * r * 0.66, shelf + 0.14 + t * 0.18, z + Math.sin(a) * r * 0.66]
            );
          }
        }
      } else {
        const pot: Swatch = i ? 'copper' : 'bluewall';
        put(
          new THREE.SphereGeometry(0.12, 10, 7).scale(1, 0.86, 1),
          pot,
          [x, shelf + 0.12, z],
          '#dcdcdc'
        );
        put(new THREE.CylinderGeometry(0.014, 0.028, 0.16, 6).rotateZ(-0.9), pot, [
          x + 0.15,
          shelf + 0.14,
          z,
        ]);
        put(new THREE.SphereGeometry(0.02, 6, 4), 'brass', [x, shelf + 0.235, z]);
        for (const side of [-1, 1])
          put(new THREE.CylinderGeometry(0.05, 0.032, 0.06, 8), 'white', [
            x + side * 0.2,
            shelf + 0.045,
            z + 0.16,
          ]);
      }
    }
  }
}

/** A brown teapot: foot, belly, lid and knob in one turned piece, a spout and a looped handle. */
function teapot(m: House['trim'], x: number, y: number, z: number, yaw: number) {
  const glaze = '#5f3018';
  const profile = [
    [0, 0],
    [0.04, 0],
    [0.042, 0.007],
    [0.063, 0.024],
    [0.072, 0.052],
    [0.066, 0.079],
    [0.046, 0.101],
    [0.049, 0.105],
    [0.03, 0.117],
    [0.009, 0.121],
    [0.007, 0.128],
    [0.013, 0.137],
    [0, 0.146],
  ].map(([r, h]) => new THREE.Vector2(r, h));
  const put = (g: THREE.BufferGeometry) => m.add(g.rotateY(yaw).translate(x, y, z), glaze);
  put(new THREE.LatheGeometry(profile, 14));
  put(new THREE.CylinderGeometry(0.008, 0.019, 0.088, 7).rotateZ(-0.75).translate(0.087, 0.068, 0));
  put(
    new THREE.TorusGeometry(0.036, 0.007, 5, 10, Math.PI * 1.1)
      .rotateZ(Math.PI * 0.45)
      .scale(0.92, 1.08, 1)
      .translate(-0.058, 0.062, 0)
  );
}

/** A round table and two bentwood chairs outside the tea rooms. */
export function teaTable(house: House, x: number, z: number) {
  const m = house.trim;
  m.add(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 14).translate(x, 0.73, z), '#e9e2d0');
  m.add(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6, 1, true).translate(x, 0.37, z), IRON);
  m.add(new THREE.CylinderGeometry(0.06, 0.2, 0.06, 8).translate(x, 0.03, z), IRON);
  teapot(m, x + 0.03, 0.745, z - 0.03, 0.6);
  for (const side of [-1, 1]) {
    m.add(
      new THREE.CylinderGeometry(0.035, 0.025, 0.05, 7).translate(x + side * 0.2, 0.77, z + 0.08),
      '#f4efe2'
    );
    const X = x + side * 0.62;
    m.add(new THREE.CylinderGeometry(0.19, 0.19, 0.035, 10).translate(X, 0.45, z), '#a5683d');
    for (const [dx, dz] of [
      [-0.12, -0.12],
      [0.12, -0.12],
      [-0.12, 0.12],
      [0.12, 0.12],
    ])
      m.bar([X + dx * 1.15, 0, z + dz * 1.15], [X + dx, 0.45, z + dz], 0.026, DARK_OAK);
    m.add(
      new THREE.TorusGeometry(0.17, 0.015, 4, 10, Math.PI)
        .rotateY(Math.PI / 2)
        .translate(X + side * 0.17, 0.72, z),
      DARK_OAK
    );
    for (const dz of [-0.17, 0.17])
      m.bar(
        [X + side * 0.15, 0.45, z + dz * 0.8],
        [X + side * 0.17, 0.72, z + dz],
        0.024,
        DARK_OAK
      );
  }
}

/** Buckets, a watering can and brooms, put out every morning. */
export function hardware(house: House, x: number, z: number) {
  const m = house.trim;
  const zinc = '#a7aeac';
  for (let k = 0; k < 3; k++)
    m.add(
      new THREE.CylinderGeometry(0.17, 0.12, 0.26, 10, 1, true).translate(x, 0.13 + k * 0.09, z),
      zinc
    );
  m.add(new THREE.CylinderGeometry(0.155, 0.155, 0.01, 10).translate(x, 0.4, z), '#6c7371');
  const can = x + 0.46;
  m.add(new THREE.CylinderGeometry(0.13, 0.14, 0.26, 10).translate(can, 0.13, z), '#3f6b52');
  m.bar([can + 0.1, 0.08, z], [can + 0.33, 0.32, z], 0.03, '#3f6b52');
  m.add(
    new THREE.CylinderGeometry(0.06, 0.03, 0.05, 8).rotateZ(-0.8).translate(can + 0.35, 0.34, z),
    '#c8a24e'
  );
  m.add(new THREE.TorusGeometry(0.12, 0.012, 4, 9, Math.PI).translate(can, 0.25, z), '#3f6b52');
  for (let k = 0; k < 3; k++) {
    const X = x - 0.42 - k * 0.1;
    m.bar([X, 0.24, z + 0.02], [X + 0.05 * (k - 1), 1.42, z - 0.24], 0.024, '#b98a55');
    m.add(
      new THREE.BoxGeometry(0.09, 0.24, 0.13).translate(X, 0.13, z + 0.03),
      ['#c79a45', '#8a5a35', '#a4452f'][k]
    );
  }
}
