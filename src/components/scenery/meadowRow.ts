import * as THREE from 'three';
import {
  BAKERY,
  MEADOW_HOME_START,
  MEADOW_ROW,
  MEADOW_ROW_SOLIDS,
  MEADOW_SEAT,
} from '../../constants/meadowWay';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { COMMUNITY_BICYCLE_GEOMETRY as bike, BICYCLE_WHEELS } from './commuterBicycle';
import { BRICK_LIFT, chance } from '../village/square/houseMesh';
import { fruit, ripened } from '../village/square/fruitCrate';
import { MEADOW_BLINDS, meadowBackTaken, meadowRowBacks, paintBackWindows } from './meadowRowBacks';
import { meadowRoofTiles } from './meadowRoofTiles';
import { waysideFlowers } from './waysideFlowers';
import { openDoorway } from '../village/doors/doorCuts';
import { BAKERY_OPENING, windowMiddle } from '../../constants/meadowBakery';
import { shopCase, stallWindow } from './shopFronts';
import { paintShopWall, WALL, WALL_PIXELS } from './shopWalls';

const { back, front: x, bay, start } = MEADOW_ROW;
/** The bakery is a room you can see into (F7), and each shop has a window of its own (F10). */
const BAKERY_LINED = artOn('F7');
const SHOPS_DRESSED = artOn('F10');
const dressed = (i: number) => SHOPS_DRESSED || (BAKERY_LINED && i === 0);
/**
 * Where a shop's hanging board is, from the middle of its bay, and how far it is lifted: on the
 * party wall over the cornice, clear of the painted names, which it used to hang before.
 */
const BLADE = SHOPS_DRESSED ? { z: -2.9, up: 0.667 } : { z: -1.34, up: 0 };
const cream = '#efe0bb',
  slate = '#364453',
  lead = '#273639',
  pane = '#364d54';
// ART F2: the first of each pair of brick tints goes when F2 is on for good.
const tint = (was: string, now: string) => (artOn('F2') ? now : was);
const homeBrick = tint('#f7ccad', '#f6e6d8');
const shops = [
  ['THE DAILY LOAF', '#174b40', tint('#ffdfcb', '#fbeade'), 6.4],
  ['RIVERSIDE CYCLES', '#683331', tint('#ac9d99', '#c0b5ad'), 8.85],
  ['ORCHARD & VINE', '#314a62', tint('#e4cabc', '#efdfd2'), 6.9],
  ['THE CHEESE ROOM', '#47634f', tint('#d6aaaa', '#dcc9bf'), 8.35],
] as const;

// Projecting stone jambs frame two tones of glass, sky over shadow.
function sash(b: PlotGeometry, face: number, y: number, z: number, side: number) {
  const X = face + 0.048 * side;
  if (artOn('finShops')) skyInPanes(b, X + 0.03 * side, y, z, side);
  else {
    // ART finShops: goes when finShops is on for good (one flat blue for every window).
    // The two panes are captive between the jambs, so need no back or returns.
    b.add(
      new THREE.PlaneGeometry(1.12, 1.62)
        .rotateY((side * Math.PI) / 2)
        .translate(X + 0.024 * side, y, z),
      pane
    );
    b.add(
      new THREE.PlaneGeometry(1.02, 0.59)
        .rotateY((side * Math.PI) / 2)
        .translate(X + 0.038 * side, y + 0.46, z),
      '#819498'
    );
  }
  // Cloth just inside the meeting rails. Throw the gathered hems to
  // alternating sides; the head and sill are still the foremost surfaces.
  if (y > 3 && side > 0) {
    const seed = Math.sin(z * 15.7 + y * 4.3);
    for (const hand of [-1, 1]) {
      const cloth = new THREE.PlaneGeometry(1, 1, 1, 2);
      const p = cloth.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const h = p.getY(i);
        const width = 0.26 + hand * seed * 0.12 - (h === 0 ? 0.107 : 0);
        const inset = (p.getX(i) + 0.5) * width;
        p.setXYZ(i, X + 0.043 + 0.007 * inset, y + h * 1.54, z + hand * (0.5 - inset));
      }
      if (hand < 0) cloth.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]);
      cloth.computeVertexNormals();
      b.add(cloth, seed > 0.29 ? '#b6a18b' : seed < -0.44 ? '#7b9892' : '#aa8373');
    }
  }
  for (const s of [-1, 1]) {
    b.box([0.15, 1.65, 0.089], [X, y, z + s * 0.56], cream);
    b.box([0.21, 0.116, 1.34], [X, y + s * 0.846, z], s === 1 ? '#d3ad86' : cream);
  }
  b.box([0.063, 0.061, 1.1], [X + 0.057 * side, y + 0.13, z], cream);
  b.box([0.038, 1.6, 0.04], [X + 0.053 * side, y, z], cream);
}

/**
 * Old glass: four panes to a window, each a degree or so out of true, so each has its own
 * piece of the sky, light towards the top and the dark of the room below (finShops).
 */
function skyInPanes(b: PlotGeometry, X: number, y: number, z: number, side: number) {
  const deep = new THREE.Color('#2b3d45'),
    sky = new THREE.Color('#a4b7bd'),
    c = new THREE.Color();
  const seed = z * 3.1 + y * 7.7 + side;
  for (let k = 0; k < 4; k++) {
    const [across, up] = [k % 2, k >> 1];
    const g = new THREE.PlaneGeometry(0.56, 0.81)
      .rotateX(0.04 * (chance(k, seed) - 0.5))
      .rotateY(0.05 * (chance(k, seed + 1) - 0.5) + (side * Math.PI) / 2)
      .translate(X, y + (up ? 0.405 : -0.405), z + (across ? 0.28 : -0.28));
    b.add(g, pane);
    const { position: p, color } = b.parts[b.parts.length - 1].attributes;
    // The upper sash looks up at the sky, the lower one across at the lane.
    const bright = (up ? 0.3 : 0.02) + 0.3 * chance(0, seed + 4) + 0.42 * chance(k, seed + 2);
    const slant = 0.35 * (chance(k, seed + 3) - 0.5);
    for (let i = 0; i < p.count; i++) {
      const top = (p.getY(i) - y) / 0.81 + 0.5 - (up ? 0.5 : 0);
      const t = bright * (0.45 + 0.9 * top) + slant * Math.sign(p.getZ(i) - z) * 0.4;
      c.copy(deep).lerp(sky, Math.max(0, Math.min(1, t)));
      color.setXYZ(i, c.r, c.g, c.b);
    }
  }
}

function stock(b: PlotGeometry, i: number, z: number) {
  const { minZ, maxZ, maxX } = MEADOW_ROW_SOLIDS[i + 1];
  const middle = (minZ + maxZ) / 2;
  const paint = shops[i][1];
  b.box([maxX - x - 0.014, 0.49, maxZ - minZ], [(maxX + x - 0.014) / 2, 0.245, middle], paint);
  b.box([0.75, 0.08, 3.86], [x + 0.38, 0.53, middle], cream);
  for (let k = 0; k < 3; k++)
    b.box([0.03, 0.34, 1.1], [maxX - 0.015, 0.25, middle + (k - 1) * 1.24], lead);
  if (dressed(i)) {
    // What stands behind the bars is in `MeadowWindows`, drawn only from near.
    if (i === 2) stallWindow(b, i, paint);
    else shopCase(b, i, paint);
    return;
  }
  // ART F10: the rest of this goes when F7 and F10 are on for good.
  if (i === 1) {
    // A roadster on the repair stand behind the stallboard.
    const frame = bike.frame.clone();
    for (const [dx, dy, dz] of BICYCLE_WHEELS)
      b.parts.push(bike.wheel.clone().translate(x + 0.38 + dx, 0.57 + dy, middle + dz));
    b.parts.push(frame.translate(x + 0.38, 0.57, middle));
    b.beam([x + 0.38, 0.57, middle - 0.29], [x + 0.38, 1.28, middle - 0.16], 0.044, lead);
    return;
  }
  for (let k = 0; k < 4; k++) {
    const Z = middle + (k - 1.5) * 0.91;
    b.box([0.57, 0.135, 0.838], [x + 0.418, 0.6375, Z], '#845235');
    b.box([0.04, 0.081, 0.85], [x + 0.706, 0.706, Z], '#c09662');
    for (let n = 0; n < (i === 2 ? 12 : 3); n++) {
      const X = x + 0.416 + (i === 2 ? ((n % 3) - 1) * 0.17 : 0);
      const v = Z + (i === 2 ? (Math.floor(n / 3) - 1.5) * 0.192 : (n - 1) * 0.263);
      if (i === 0) {
        b.round([X, 0.814, v], [0.275, 0.122, 0.127], k % 2 ? '#bf7135' : '#e6a257');
        for (const offset of [-0.102, 0, 0.102])
          b.box([0.025, 0.013, 0.094], [X + offset, offset ? 0.903 : 0.916, v], '#f3cd87', 0.38);
      } else if (i === 2 && artOn('finShops')) {
        const k0 = k * 12 + n;
        b.add(
          fruit('apple', 0.094, 6, true)
            .rotateX(0.5 * (chance(k0, 41) - 0.4))
            .rotateZ(0.7 * (chance(k0, 42) - 0.5))
            .rotateY(chance(k0, 43) * 6)
            .translate(X + 0.03 * (chance(k0, 44) - 0.5), 0.775 + 0.05 * chance(k0, 45), v),
          ripened(['#b23a34', '#dca03a', '#93ad49', '#7d3a58'][k], k0)
        );
      } else if (i === 2) {
        // ART finShops: goes when finShops is on for good (four-sided pyramids).
        b.add(
          new THREE.OctahedronGeometry(0.091).translate(X, 0.796, v),
          ['#ae3933', '#d59b34', '#91ab47', '#843443'][k]
        );
      } else {
        const h = 0.13 * (1 + ((k + n) % 3));
        b.add(
          new THREE.CylinderGeometry(0.126, 0.126, h, 12).translate(X, 0.705 + h / 2, v),
          k % 2 ? '#b03b2d' : '#e5a943'
        );
        b.box([0.016, 0.048, 0.078], [X + 0.127, 0.705 + h / 2, v], cream);
      }
    }
  }
  // The mullions divide the taller lights above the open display.
  // With finShops they come down to the sill in the shop's own paint; in cream they stopped
  // in the air over the goods. ART finShops: the else goes when finShops is on for good.
  for (const d of [-0.48, 0.81, 2.1])
    if (artOn('finShops')) b.box([0.05, 2.08, 0.05], [x + 0.087, 1.61, z + d], paint);
    else b.box([0.064, 1.35, 0.055], [x + 0.087, 1.97, z + d], cream);
}

function home(b: PlotGeometry, wall: PlotGeometry) {
  const z = MEADOW_HOME_START[1],
    centre = (x + back) / 2;
  const blue = '#164451',
    brass = '#e7b66c';
  wall.box([x - back, 5.9, 4], [centre, 2.95, z], homeBrick);
  const bell = new THREE.Shape();
  bell.moveTo(-2, 0);
  bell.lineTo(-2, 0.29);
  bell.bezierCurveTo(-0.65, 0.34, -1.18, 1.75, -0.72, 1.86);
  bell.lineTo(0.72, 1.86);
  bell.bezierCurveTo(1.18, 1.75, 0.65, 0.34, 2, 0.29);
  bell.lineTo(2, 0);
  bell.closePath();
  for (const s of [-1, 1]) {
    const face = s > 0 ? x : back;
    wall.add(
      new THREE.ExtrudeGeometry(bell, { depth: 0.21, bevelEnabled: false, curveSegments: 9 })
        .rotateY(Math.PI / 2)
        .translate(face - 0.105, 5.9, z),
      homeBrick
    );
    b.box([0.33, 0.12, 1.67], [face, 7.77, z], cream);
    b.box([0.26, 0.15, 4], [face, 5.91, z], cream);
    // ART F2: goes when F2 is on for good; `meadowRoofTiles` below lays both slopes.
    if (!artOn('F2'))
      b.add(
        new THREE.BoxGeometry(x - back, 0.105, 2.55)
          .rotateX(s * 0.664)
          .translate(centre, 6.66, z + s),
        slate
      );
    b.add(
      new THREE.CylinderGeometry(0.412, 0.412, 0.205, 16)
        .rotateZ(Math.PI / 2)
        .translate(face + s * 0.13, 6.84, z),
      cream
    );
    b.add(
      new THREE.CircleGeometry(0.307, 16)
        .rotateY((s * Math.PI) / 2)
        .translate(face + s * 0.235, 6.84, z),
      blue
    );
    for (const d of [-1, 1]) sash(b, face, 4.32, z + d, s);
    if (!(artOn('F2') && meadowBackTaken(z + s))) sash(b, back, 1.68, z + s, -1);
  }
  if (artOn('F2'))
    b.parts.push(meadowRoofTiles({ z, eave: 5.94, rise: 1.54, half: 2, kind: 'slate', seed: 90 }));
  const from = b.parts.length;
  for (const y of [1.65, 4.33]) for (const d of [-2.1, 0, 2.1]) sash(b, 0, y, d, 1);
  for (const g of b.parts.slice(from)) g.rotateY(Math.PI / 2).translate(centre, 0, z - 2);
  b.box([0.127, 2.73, 1.59], [x + 0.061, 1.365, z], cream);
  b.box([0.037, 2.31, 1.32], [x + 0.112, 1.155, z], blue);
  b.box([0.031, 0.271, 1.3], [x + 0.116, 2.503, z], pane);
  for (const s of [-1, 1]) {
    for (const y of [0.56, 1.69])
      b.box([0.025, 0.844, 0.48], [x + 0.137, y, z + s * 0.301], '#28606b');
    b.box([0.118, 2.94, 0.105], [x + 0.096, 1.47, z + s * 1.82], cream);
  }
  b.box([0.022, 0.078, 0.402], [x + 0.145, 1.131, z], brass);
  b.box([0.38, 0.136, 1.83], [x + 0.172, 2.807, z], cream);
  b.box([0.031, 0.187, 0.03], [x + 0.144, 1.023, z + 0.557], brass);
  const { x: u, z: v } = MEADOW_SEAT;
  for (const side of [-1, 1]) {
    const end = v + side * 0.799;
    b.box([0.54, 0.065, 0.072], [u, 0.42, end], lead);
    for (const d of [-0.201, 0.201]) b.box([0.064, 0.424, 0.072], [u + d, 0.212, end], lead);
    b.beam([u + 0.199, 0.424, end], [u + 0.265, 0.997, end], 0.052, lead);
  }
  for (let j = 0; j < 4; j++) {
    b.box([0.113, 0.048, 1.972], [u - 0.21 + j * 0.126, 0.476, v], '#985938');
    if (j < 3) b.box([0.055, 0.116, 1.972], [u + 0.18 + j * 0.016, 0.645 + j * 0.14, v], '#b67643');
  }
}

// Open bakehouse. Keep the queue and turning space together by recessing
// the bread shelves into the wall behind a low, continuous oak counter.
function bakery(b: PlotGeometry, wall: PlotGeometry, brick: string, paint: string, eave: number) {
  const { left, right, end } = BAKERY;
  const centre = (x + back) / 2;
  const z = (start + end) / 2;
  wall.box([x - back, eave - 2.7, bay], [centre, (eave + 2.7) / 2, z], brick);
  wall.box([x - back, 2.7, left - start], [centre, 1.35, (left + start) / 2], brick);
  wall.box([0.2, 2.7, bay], [back + 0.1, 1.35, z], brick);
  // The front with its window in it (F7). ART F7: the else goes when F7 is on for good.
  const { from, to, sill, head } = BAKERY_OPENING;
  for (const [z0, z1, y0, y1] of BAKERY_LINED
    ? [
        [right, from, 0, 2.7],
        [to, end, 0, 2.7],
        [from, to, 0, sill - 0.01],
        [from, to, head, 2.7],
      ]
    : [[right, end, 0, 2.7]]) {
    wall.box([0.2, y1 - y0, z1 - z0], [x - 0.1, (y0 + y1) / 2, (z0 + z1) / 2], brick);
    b.box([0.069, y1 - y0, z1 - z0], [x + 0.034, (y0 + y1) / 2, (z0 + z1) / 2], paint);
  }
  b.box([0.069, 2.7, 0.28], [x + 0.034, 1.35, start + 0.22], paint);
  b.box([0.069, 0.32, right - left], [x + 0.034, 2.54, (right + left) / 2], paint);
  // The counter, pendants and rear shelving share the light-mapped
  // interior draw in BakeryCounter. Leave only masonry and street trim here.
}

// Masonry uses the mill's running bond. All the other finishes join the
// existing ironwork draw; even the shop fascias share Meadow's enamel.
export function meadowRow(b: PlotGeometry) {
  const wall = new PlotGeometry();
  const blooms = waysideFlowers();
  home(b, wall);
  for (const [i, [, paint, brick, eave]] of shops.entries()) {
    const z = start + (i + 0.5) * bay;
    const centre = (x + back) / 2;
    if (i === 0) bakery(b, wall, brick, paint, eave);
    else wall.box([x - back, eave, bay], [centre, eave / 2, z], brick);
    if (i === shops.length - 1) {
      const side = 1;
      const end = z + (side * bay) / 2;
      const from = b.parts.length;
      for (let y = 1.65; y < eave - 0.9; y += 2.91)
        for (const d of [-2.14, 0, 2.14]) sash(b, 0, y, d, 1);
      for (const p of b.parts.slice(from))
        p.rotateY((-side * Math.PI) / 2).translate(centre, 0, end);
      for (const d of [-3.35, 3.35])
        b.box([0.124, eave, 0.134], [centre + d, eave / 2, end + side * 0.08], lead);
    }
    const rise = 2.12;
    const pitch = Math.atan2(rise, bay / 2);
    if (artOn('F2'))
      b.parts.push(
        meadowRoofTiles({
          z,
          eave: eave + 0.03,
          rise,
          half: bay / 2,
          kind: i % 2 ? 'slate' : 'pantile',
          seed: 70 + 4 * i,
        })
      );
    for (const s of [-1, 1]) {
      // ART F2: goes when F2 is on for good, with `pitch`.
      if (!artOn('F2'))
        b.add(
          new THREE.BoxGeometry(x - back, 0.119, Math.hypot(rise, bay / 2))
            .rotateX(s * pitch)
            .translate(centre, eave + rise / 2, z + (s * bay) / 4),
          i % 2 ? slate : '#8e4939'
        );
      const face = s === 1 ? x : back;
      // Broad shoulder steps on the baker and fruiterer, narrow raised
      // necks and lifting beams on the two taller former warehouses.
      const steps = i % 2 ? 4 : 6;
      for (let k = 0; k < steps; k++) {
        const width = bay * (1 - k / steps);
        const h = rise / steps + (k === steps - 1 && i % 2 ? 0.7 : 0);
        const y = eave + (k * rise) / steps;
        wall.box([0.31, h, width], [face, y + h / 2, z], brick);
        for (const side of [-1, 1]) {
          const span = k === steps - 1 ? width / 2 : bay / (2 * steps);
          b.box([0.405, 0.103, span], [face, y + h, z + (side * (width - span)) / 2], cream);
        }
      }
      for (let y = 4.76; y < eave - 0.78; y += 2.48)
        for (const d of [-1.82, 0, 1.82]) sash(b, face, y, z + d, s);
      sash(b, face + s * 0.155, eave + 1, z, s);
      b.box([0.255, 0.15, bay], [face, eave - 0.055, z], cream);
      if (s < 0)
        for (const d of [-1.82, 0, 1.82])
          if (!(artOn('F2') && meadowBackTaken(z + d))) sash(b, face, 1.76, z + d, s);
    }
    if (i % 2) {
      b.box([1.46, 0.144, 0.164], [x + 0.45, eave + 2.36, z], lead);
      b.beam([x + 0.14, eave + 1.93, z], [x + 0.84, eave + 2.36, z], 0.065, lead);
      b.add(new THREE.TorusGeometry(0.104, 0.031, 5, 10).translate(x + 1.04, eave + 2.22, z), lead);
    }
    const chimneyZ = z - 1.31;
    wall.box([0.82, 2.24, 0.61], [back + 1.47, eave + 1.95, chimneyZ], brick);
    b.box([0.943, 0.105, 0.726], [back + 1.47, eave + 3.07, chimneyZ], cream);
    for (const d of [1.26, 1.69])
      b.add(
        new THREE.CylinderGeometry(0.123, 0.146, 0.49, 9).translate(
          back + d,
          eave + 3.35,
          chimneyZ
        ),
        '#a35435'
      );
    if (i !== 0) b.box([0.073, 3.04, 5.85], [x + 0.033, 1.52, z], paint);
    if (!(BAKERY_LINED && i === 0)) b.box([0.041, 2.11, 3.79], [x + 0.081, 1.594, z + 0.79], lead);
    for (const dz of [-2.78, -1.26, 2.81]) {
      b.box([0.158, 3.18, 0.174], [x + 0.079, 1.59, z + dz], paint);
      b.box([0.16, 0.268, 0.27], [x + 0.08, 0.134, z + dz], lead);
    }
    if (i !== 0) {
      b.box([0.04, 2.32, 1.19], [x + 0.092, 1.16, z - 2], slate);
      b.box([0.022, 1.27, 0.98], [x + 0.115, 1.52, z - 2], pane);
      b.box([0.045, 0.253, 0.035], [x + 0.136, 1.04, z - 1.53], '#e0b357');
    }
    b.box([0.24, 0.522, 5.96], [x + 0.106, 3.155, z], paint);
    b.box([0.412, 0.13, 6], [x + 0.124, 3.43, z], cream);
    for (let k = 0; k < 12; k++) {
      const Z = z - 2.75 + k * 0.5,
        colour = k % 2 ? cream : paint;
      b.add(
        new THREE.BoxGeometry(1.43, 0.036, 0.5).rotateZ(-0.304).translate(x + 0.79, 2.683, Z),
        colour
      );
      b.box([0.044, 0.174, 0.5], [x + 1.46, 2.389, Z], colour);
    }
    stock(b, i, z);
    // Clear of a window that stands out: between two shops, and higher.
    // Far enough along that the corner of the window does not cut it in half for whoever comes up.
    const pot = z + (dressed(i) ? (SHOPS_DRESSED && i < 3 ? 3.27 : 3) : 2.38);
    const lift = dressed(i) ? 0.35 : 0;
    const X = x + (SHOPS_DRESSED ? 0.47 : 0.433);
    b.add(
      new THREE.CylinderGeometry(0.223, 0.121, 0.166, 9).translate(X, 1.873 + lift, pot),
      '#975435'
    );
    for (const s of [-1, 1]) {
      b.beam([X, 1.95 + lift, pot + s * 0.2], [X, 2.8, pot], 0.015, lead);
      blooms.plant(
        X,
        1.951 + lift,
        pot + s * 0.084,
        1.13,
        i * 2 + s,
        s > 0 ? '#ffe0a2' : ['#dc3926', '#b66fde', '#ff4469', '#d83228'][i]
      );
    }
    // Enamel blades address the pedestrian head-on, above the canvas.
    const [bz, up] = [z + BLADE.z, BLADE.up];
    b.box([2.13, 0.054, 0.054], [x + 1.065, 3.373 + up, bz], lead);
    b.beam([x + 0.18 * +!up, 2.97 + up, bz], [x + 0.95, 3.37 + up, bz], 0.045, lead);
    b.box([1.328, 0.496, 0.069], [x + 1.417, 3.113 + up, bz], cream);
  }
  blooms.finish(b, 'meadow');
  if (artOn('F2')) {
    for (const { attributes } of wall.parts)
      for (let i = 0; i < attributes.color.count; i++)
        attributes.color.setXYZ(
          i,
          attributes.color.getX(i) * BRICK_LIFT[0],
          attributes.color.getY(i) * BRICK_LIFT[1],
          attributes.color.getZ(i) * BRICK_LIFT[2]
        );
    meadowRowBacks(b, wall);
  }
  // C15: the fruiterer's painted-on door comes out; a real one hangs there.
  b.parts = b.parts.map((part) => openDoorway('meadow-row', part));
  const course = artOn('F2') ? 1.2 : 1.92; // ART F2: 1.92 goes when F2 is on for good
  const g = wall.finish({ keepIndices: true });
  const { position: p, normal: n, uv } = g.attributes;
  for (let i = 0; i < p.count; i++)
    uv.setXY(
      i,
      (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / 1.92,
      (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / course
    );
  return openDoorway('meadow-passage', openDoorway('meadow-row', g));
}

/** The painted walls, which have lamps on them by day too, so `MeadowWindows` draws them. */
export const SHOP_WALLS: THREE.BufferGeometry[] = [];
/** The far side of one shop, painted where four walls of boxes were, two abreast (F10). */
function shopWall(c: CanvasRenderingContext2D, i: number) {
  const { width, height } = WALL_PIXELS;
  const [left, top] = [(i % 2) * width, 660 + (i >> 1) * height];
  c.putImageData(new ImageData(paintShopWall(i), width, height), left, top);
  const g = new THREE.PlaneGeometry(WALL.wide, WALL.high)
    .rotateY(Math.PI / 2)
    .translate(x + 0.106, WALL.foot + WALL.high / 2, windowMiddle(i));
  const uv = g.attributes.uv;
  for (let j = 0; j < uv.count; j++)
    uv.setXY(
      j,
      (left + 1 + uv.getX(j) * (width - 2)) / c.canvas.width,
      1 - (top + 1 + (1 - uv.getY(j)) * (height - 2)) / c.canvas.height
    );
  SHOP_WALLS.push(g);
}

export function rowFascias(b: PlotGeometry, c: CanvasRenderingContext2D) {
  const height = c.canvas.height;
  const panel = (
    w: number,
    h: number,
    X: number,
    y: number,
    z: number,
    turn: number,
    top: number,
    span: number
  ) => {
    const g = new THREE.PlaneGeometry(w, h).rotateY(turn).translate(X, y, z);
    const uv = g.attributes.uv;
    for (let j = 0; j < uv.count; j++) uv.setY(j, 1 - (top + (1 - uv.getY(j)) * span) / height);
    b.add(g, '#ffffff');
  };
  c.font = 'bold 78px Georgia, serif';
  for (const [i, [name, paint]] of shops.entries()) {
    const y = 180 + 120 * i;
    c.fillStyle = paint;
    c.fillRect(0, y, 1024, 120);
    c.fillStyle = cream;
    c.fillText(name, 512, y + 60, 924);
    const z = start + (i + 0.5) * bay;
    panel(4.4, 0.47, x + 0.229, 3.155, z, Math.PI / 2, y + 4, 112);
    const blade = 1460 + i * 120;
    c.fillStyle = paint;
    c.fillRect(0, blade, 1024, 120);
    c.fillStyle = cream;
    c.save();
    c.translate(512, blade + 60);
    c.scale(2.38, 1);
    c.fillText(['BAKER', 'CYCLES', 'FRUIT', 'CHEESE'][i], 0, 0, 398);
    c.restore();
    for (const s of [-1, 1])
      panel(
        1.27,
        0.411,
        x + 1.417,
        3.113 + BLADE.up,
        z + BLADE.z + s * 0.039,
        s > 0 ? 0 : Math.PI,
        blade + 4,
        112
      );
    if (dressed(i)) {
      if (!(BAKERY_LINED && i === 0)) shopWall(c, i);
      continue;
    }
    // ART F10: the rest of this turn goes when F10 is on for good.
    // Backlit shelves behind the real counter. Each pendant pools light
    // across one bay; the mullions and the goods stay in front of it.
    const top = 660 + i * 200;
    c.save();
    c.translate(0, top);
    c.scale(1, 0.5);
    c.fillStyle = '#38271e';
    c.fillRect(0, 0, 1024, 400);
    for (let k = 0; k < 3; k++) {
      const u = 170 + k * 342;
      const light = c.createRadialGradient(u, 79, 0, u, 105, 224);
      light.addColorStop(0, '#ffedb7');
      light.addColorStop(0.51, '#ce8146');
      light.addColorStop(1, '#422e29');
      c.fillStyle = light;
      c.fillRect(u - 170, 0, 341, 400);
      c.fillStyle = '#ffedbe';
      c.fillRect(u - 32, 62, 64, 11);
      c.fillStyle = paint;
      c.fillRect(u - 3, 0, 6, 42);
      c.beginPath();
      c.moveTo(u - 41, 63);
      c.lineTo(u - 14, 37);
      c.lineTo(u + 14, 37);
      c.lineTo(u + 41, 63);
      c.fill();
      for (const shelf of [192, 310]) {
        c.fillStyle = '#543020';
        c.fillRect(u - 170, shelf, 340, 13);
        for (let n = 0; n < 7; n++) {
          const X = u - 148 + n * 43;
          const h = 35 + ((n * 13 + shelf + i * 17 + k * 9) % 49);
          c.fillStyle = ['#734438', '#394e4b', '#a8612d', '#5c3531'][(n + k + i) % 4];
          c.fillRect(X, shelf - h, 32, h);
          c.fillStyle = '#e0b579';
          c.fillRect(X + 2, shelf - 31, 28, 15);
        }
      }
    }
    c.restore();
    panel(3.76, 1.48, x + 0.107, 1.87, z + 0.79, Math.PI / 2, top + 2, 196);
  }
  c.fillStyle = '#ffd799';
  c.fillRect(0, 1940, 1024, 108);
  c.fillStyle = '#164451';
  c.font = 'bold 74px Georgia, serif';
  c.fillText('42', 512, 1994);
  panel(1.26, 0.238, x + 0.136, 2.503, MEADOW_HOME_START[1], Math.PI / 2, 1944, 100);
  if (artOn('F2')) {
    // The plate of No. 42 has room at its ends for the curtains and blinds at the back.
    const across = (from: number, to: number) => {
      const uv = b.parts[b.parts.length - 1].attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setX(j, from + (to - from) * uv.getX(j));
    };
    across(0.2, 0.8);
    paintBackWindows(c, 1940);
    MEADOW_BLINDS.forEach(([y, z], i) => {
      const half = i % 2; // a blind half down, or curtains to the sill
      panel(
        1.02,
        half ? 0.86 : 1.5,
        back - 0.089,
        y + (half ? 0.34 : 0.02),
        z,
        -Math.PI / 2,
        1944,
        100
      );
      const at = [0, 0.8, 0.1, 0.9][i % 4];
      across(at + 0.004, at + 0.096);
    });
  }
}
