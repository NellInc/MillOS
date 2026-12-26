import * as THREE from 'three';
import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../../../constants/renderLayers';
import { housePlace } from './squareHouses';
import { SHOPS_KEEP_HOURS } from './shopHours';
import { PASSAGE_LANTERN } from './passageWork';
import { SQUARE_HOUSES, SQUARE_PASSAGE, type SquareHouseId } from './squarePlan';
import { CHURCH_RAILING, PUB_GATEWAY, WHARF_GATEWAY } from './squareWallsPlan';

/**
 * WHAT THE SHOP WINDOWS THROW ON THE PAVEMENT AFTER DARK (F2), and the pools under the
 * gateways' lanterns: one additive sheet, not drawn by day.
 */

/** The lit glass of each front, along the house, and the colour of the shop behind it. */
const WINDOWS: readonly (readonly [SquareHouseId, number, number, string])[] = [
  ['butcher', -0.96, 2.4, '#ffd9a4'],
  ['books', -1.4, 0, '#ffb56c'],
  ['post', 0.08, 1.7, '#ffc27c'],
  ['baker', -0.96, 2.4, '#ffbe74'],
  ['provisions', -0.96, 2.4, '#ffc684'],
  ['tearooms', -1.64, 0.44, '#ffba78'],
  ['ironmonger', -0.54, 1.56, '#ffb064'],
];
const REACH = 3.1;

/** Pools on the ground: x, z, radius. */
const w = WHARF_GATEWAY;
const POOLS: readonly (readonly [number, number, number])[] = [
  [PUB_GATEWAY.x + 0.5, (PUB_GATEWAY.from + PUB_GATEWAY.to) / 2 - 1.2, 1.9],
  [w.x - 0.5, w.middle - w.half + 0.36, 2],
  [w.x - 0.5, w.middle + w.half - 0.36, 2],
  [0, CHURCH_RAILING.z, 2.4],
];

export function squareLightSheet() {
  const at: number[] = [],
    rgb: number[] = [],
    index: number[] = [];
  const Y = EXTERIOR_LAYERS.groundOverlay + 0.012;
  const p = new THREE.Vector3(),
    tint = new THREE.Color();
  const patch = (
    columns: number,
    rows: number,
    spot: (u: number, v: number) => readonly [x: number, z: number, strength: number],
    place: THREE.Matrix4,
    colour: string
  ) => {
    const first = at.length / 3;
    tint.set(colour);
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= columns; i++) {
        const [x, z, k] = spot(i / columns, j / rows);
        p.set(x, 0, z).applyMatrix4(place);
        at.push(p.x, Y, p.z);
        rgb.push(tint.r * k, tint.g * k, tint.b * k);
        if (!i || !j) continue;
        const b = first + j * (columns + 1) + i,
          a = b - columns - 1;
        index.push(a - 1, b - 1, a, a, b - 1, b);
      }
  };
  for (const [id, x0, x1, colour] of WINDOWS) {
    const middle = (x0 + x1) / 2,
      half = (x1 - x0) / 2;
    patch(
      24,
      9,
      (u, v) => {
        const out = 0.22 + (REACH - 0.22) * v;
        // Light leaves the glass spreading; the glazing bars leave soft stripes in it.
        const f = (u - 0.5) * 2;
        const edge = Math.min(1, (1 - Math.abs(f)) / 0.24);
        const bars = 1 - 0.3 * Math.cos(f * Math.PI * 3) ** 8 * (1 - v);
        const fade = Math.min(1, v * 7) * (1 - v) ** 1.7;
        return [middle + f * (half + 0.42 * out), out, 0.34 * edge * edge * bars * fade];
      },
      housePlace(id),
      colour
    );
  }
  const windows = rgb.length;
  const here = new THREE.Matrix4();
  for (const [x, z, r] of POOLS)
    patch(
      18,
      5,
      (u, v) => {
        const a = u * Math.PI * 2;
        return [x + Math.sin(a) * r * v, z + Math.cos(a) * r * v, 0.3 * (1 - v) ** 1.6];
      },
      here,
      '#ffbd70'
    );
  if (SHOPS_KEEP_HOURS) lanternOnBrick(at, rgb, index, Y);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  const { factor, units } = POLYGON_OFFSET.exteriorOverlay;
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    opacity: 0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: factor,
    polygonOffsetUnits: units,
  });
  return { geometry, material, shopsLit: SHOPS_KEEP_HOURS ? windowsBy(geometry, windows) : null };
}

/** What the lantern under the post office throws on the brick round it and on the flags (finShops). */
function lanternOnBrick(at: number[], rgb: number[], index: number[], ground: number) {
  const { x: way, halfWidth, spring, height } = SQUARE_PASSAGE;
  const place = housePlace('post');
  const depth = SQUARE_HOUSES.post.depth;
  const lamp = new THREE.Vector3(way, height - 0.7, -depth + PASSAGE_LANTERN);
  // The lamp's gold as the brick gives it back.
  const tint = new THREE.Color('#e39350');
  const p = new THREE.Vector3(),
    to = new THREE.Vector3();
  const ROWS = 14;
  // Up one side, over the vault and down the other, a finger's breadth off the brick.
  const w = halfWidth - 0.012;
  const line: (readonly [number, number, number, number])[] = [];
  for (const y of [0.05, 0.5, 1, 1.45]) line.push([way + w, y, -1, 0]);
  for (let i = 0; i <= 10; i++) {
    const a = (Math.PI * i) / 10;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    line.push([way + w * c, spring + (height - spring - 0.012) * s, -c, -s]);
  }
  for (const y of [1.45, 1, 0.5, 0.05]) line.push([way - w, y, 1, 0]);
  const flags: (readonly [number, number, number, number])[] = Array.from({ length: 7 }, (_, i) => [
    way + w * (i / 3 - 1),
    0,
    0,
    1,
  ]);
  for (const strip of [line, flags]) {
    const first = at.length / 3;
    for (let j = 0; j <= ROWS; j++)
      strip.forEach(([x, y, nx, ny], i) => {
        const z = -0.02 - ((depth - 0.03) * j) / ROWS;
        p.set(x, y, z);
        to.copy(lamp).sub(p);
        const far = to.length();
        const facing = Math.max(0, (to.x * nx + to.y * ny) / far);
        const k = (1.5 * facing) / (0.55 + far * far);
        p.applyMatrix4(place);
        at.push(p.x, strip === flags ? ground : p.y, p.z);
        rgb.push(tint.r * k, tint.g * k, tint.b * k);
        if (!i || !j) return;
        const b = first + j * strip.length + i,
          a = b - strip.length;
        index.push(a - 1, b - 1, a, a, b - 1, b);
      });
  }
}

/** The windows' part of the sheet, the first `count` numbers of its colours, follows the shops' lamps. */
function windowsBy(geometry: THREE.BufferGeometry, count: number) {
  const colour = geometry.getAttribute('color') as THREE.BufferAttribute;
  const full = (colour.array as Float32Array).slice(0, count);
  let shown = 1;
  return (lamps: number) => {
    // Sixty-four steps from lit to dark: written only while the lamps go on or off.
    const step = Math.round(lamps * 64) / 64;
    if (step === shown) return;
    shown = step;
    for (let i = 0; i < count; i++) colour.array[i] = full[i] * step;
    colour.needsUpdate = true;
  };
}
