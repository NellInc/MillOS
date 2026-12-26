/**
 * CANVAS OVER WHAT STANDS ABOUT IN THE SQUARE (art entry C11): the handcart's load, and the
 * crates, baskets and sacks on the ground, which no awning keeps dry; and a sheet let down
 * at the end of each stall that the rain comes from, so that the counters stay open to look
 * at. One mesh, cut the first time it rains and drawn only while any of it is out.
 */
import * as THREE from 'three';
import { MARKET_STALLS, VILLAGE_X } from '../../constants/marketLayout';
import { MARKET_MATERIAL } from '../market/marketThings';
import { instanceScale, instanceYaw } from '../models/GeneratedModel';
import type { LoosePlace } from './TakenIn';
import { drape, SHEET_COLUMNS, SHEET_ROWS, type Box, type Sheet } from './drapedCloth';

const OLIVE = '#5f6a4b';
const KHAKI = '#8c7d58';
const SLATE = '#4f606b';
const ROPE = '#c9b88c';
const END = '#b8ab88';

interface Tarp extends Sheet {
  readonly dye: string;
}
/** A sheet's length lies along z at no yaw; this turns it to lie along `x, z`. */
const towards = (x: number, z: number) => Math.atan2(x, z);
/** The crate of apples by each stall (`stallProps`, `VillageArea.tsx`). */
const crate = (x: number, z: number, yaw: number, dye: string): Tarp => ({
  at: [x, z],
  yaw: yaw + Math.PI / 2,
  // Down to the stones on every side, over a board on the apples: square, as the crate is.
  size: [1.5, 1.68],
  square: 0,
  over: [{ at: [x, z], half: [0.32, 0.235], top: 0.47, yaw }],
  dye,
});
/** Of the handcart: its yaw, and a place in it. */
const CART = 0.62;
const inCart = (x: number, z: number): [number, number] => [
  6.75 + x * Math.cos(CART) + z * Math.sin(CART),
  -1.55 - x * Math.sin(CART) + z * Math.cos(CART),
];
export const TARPS: readonly Tarp[] = [
  {
    at: inCart(0, 0),
    yaw: CART,
    size: [1.56, 1.9],
    over: [
      { at: inCart(0, 0), half: [0.5, 0.75], top: 0.955, yaw: CART },
      { at: inCart(-0.16, -0.34), half: [0.21, 0.1], top: 0.97, yaw: CART },
      { at: inCart(0.18, -0.18), radius: 0.18, top: 0.97 },
      { at: inCart(0.03, 0.36), radius: 0.2, top: 0.965 },
      ...[-0.54, 0.54].map(
        (side): Box => ({ at: inCart(side, 0.04), half: [0.08, 0.36], top: 0.84, yaw: CART })
      ),
    ],
    dye: OLIVE,
  },
  crate(5.95, 1.55, 0.22, KHAKI),
  crate(-5.85, 9.65, -0.28, OLIVE),
  crate(-5.95, 2.35, 0.18, OLIVE),
  crate(5.95, 9.65, -0.22, SLATE),
  // Loaves in two baskets on their stand, and in one on the stones beside it.
  {
    at: [7.86, 0.24],
    yaw: towards(0.96, 0.27),
    size: [1.0, 1.36],
    over: [
      { at: [7.85, 0.25], half: [0.39, 0.26], top: 0.26, yaw: -0.28 },
      { at: [7.68, 0.29], radius: 0.25, top: 0.48 },
      { at: [7.68, 0.29], radius: 0.18, top: 0.61 },
      { at: [8.05, 0.19], radius: 0.23, top: 0.46 },
      { at: [8.05, 0.19], radius: 0.17, top: 0.58 },
    ],
    dye: KHAKI,
  },
  {
    at: [6.85, 0.45],
    yaw: 0.2,
    size: [0.94, 0.94],
    over: [
      { at: [6.85, 0.45], radius: 0.28, top: 0.27 },
      { at: [6.85, 0.45], radius: 0.19, top: 0.38 },
    ],
    dye: SLATE,
  },
  // By the baker's stall: hearth loaves in a crate.
  {
    at: [-7.65, 0.05],
    yaw: 0.26 + Math.PI / 2,
    size: [1.7, 1.98],
    square: 0,
    over: [{ at: [-7.65, 0.05], half: [0.4, 0.26], top: 0.59, yaw: 0.26 }],
    dye: SLATE,
  },
  // The rack of jars next to it, its board at the back and its lower shelf in front.
  {
    at: [-6.65, 0.48],
    yaw: -0.42 + Math.PI / 2,
    size: [2.3, 2.9],
    square: 0.12,
    over: [{ at: [-6.65, 0.48], half: [0.485, 0.2], top: 0.96, yaw: -0.42 }],
    dye: KHAKI,
  },
  // The cheeses on their crate.
  {
    at: [7.75, 7.95],
    yaw: towards(0.98, 0.18),
    size: [1.08, 1.42],
    over: [
      { at: [7.75, 7.95], half: [0.44, 0.265], top: 0.38, yaw: -0.18 },
      { at: [7.57, 7.9], radius: 0.185, top: 0.62 },
      { at: [7.87, 7.92], radius: 0.15, top: 0.5 },
      { at: [7.96, 8.1], half: [0.14, 0.12], top: 0.48, yaw: -0.18 },
    ],
    dye: KHAKI,
  },
];

/**
 * What is not covered but taken in: the chalk boards, the tub and the sack beside each crate,
 * the long loaves and the flour. Village metres; each goes while nobody looks its way.
 */
export const LOOSE_IN_SQUARE: readonly LoosePlace[] = [
  ...(
    [
      [5.95, 1.55],
      [-5.85, 9.65],
      [-5.95, 2.35],
      [5.95, 9.65],
    ] as const
  ).map(([x, z]): LoosePlace => ({ at: [x, z], reach: 0.85 })),
  { at: [8.85, 3.05], reach: 0.6 },
  { at: [-8.32, -0.05], reach: 0.6 },
  { at: [-6.15, -0.55], reach: 1.1 },
  { at: [3.55, -0.35], reach: 1.1 },
];

/** Rows of points, drawn out from its first row; `along` says how far down each lies, 0 to 1. */
interface Piece {
  readonly first: number;
  readonly rows: number;
  readonly columns: number;
  readonly along: readonly number[];
  readonly late: number;
}
const paint = new THREE.Color();
/** Over an end sheet, side to side: two widths of canvas are sewn to a third. */
const SEAM = 0.36;
const ACROSS = [
  -1,
  -0.97,
  -0.8,
  -0.6,
  -0.375,
  -SEAM,
  -0.345,
  -0.12,
  0.12,
  0.345,
  SEAM,
  0.375,
  0.6,
  0.8,
  0.97,
  1,
];

export class MarketTarps {
  readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), MARKET_MATERIAL);
  private readonly pieces: Piece[] = [];
  private readonly p: number[] = [];
  private readonly c: number[] = [];
  private readonly index: number[] = [];
  private spread = new Float32Array(0);
  private made = 0;
  private work: Generator<undefined> | null = null;
  private amount = 0;

  constructor() {
    this.mesh.name = 'market-tarps';
    this.mesh.castShadow = true;
    // Its own shadow lay on it in dots: a sheet this thin is behind itself by less than a texel.
    this.mesh.receiveShadow = false;
    this.mesh.visible = false;
    this.mesh.raycast = () => {};
  }

  private lay(
    rows: readonly (readonly THREE.Vector3[])[],
    along: readonly number[],
    late: number,
    tone: (row: number, column: number) => THREE.Color,
    both = false
  ) {
    const first = this.p.length / 3;
    const columns = rows[0].length;
    this.pieces.push({ first, rows: rows.length, columns, along, late });
    rows.forEach((row, r) =>
      row.forEach((at, k) => {
        this.p.push(at.x, at.y, at.z);
        const { r: red, g, b } = tone(r, k);
        this.c.push(red, g, b);
        if (!r || !k) return;
        const d = first + r * columns + k;
        this.index.push(d - columns - 1, d - 1, d - columns, d - columns, d - 1, d);
      })
    );
    if (!both) return;
    // Seen from under the awning as well.
    this.lay(
      rows.map((row) => [...row].reverse()),
      along,
      late,
      (r, k) => tone(r, columns - 1 - k)
    );
  }

  private *tarp(n: number): Generator<undefined> {
    const { dye, ...sheet } = TARPS[n];
    const lies = yield* drape(sheet);
    const rows = Array.from({ length: SHEET_ROWS }, (_, r) =>
      Array.from({ length: SHEET_COLUMNS }, (_, k) => {
        const i = (r * SHEET_COLUMNS + k) * 3;
        return new THREE.Vector3(VILLAGE_X + lies[i], lies[i + 1], lies[i + 2]);
      })
    );
    const along = rows.map((_, r) => r / (SHEET_ROWS - 1));
    const middle = new THREE.Vector3();
    this.lay(rows, along, n * 0.1, (r, k) => {
      // Darker down in a fold, paler along its edge; a turned hem all round.
      const hem = !r || !k || r === SHEET_ROWS - 1 || k === SHEET_COLUMNS - 1;
      let shade = hem ? 0.72 : 1;
      if (!hem) {
        middle
          .copy(rows[r - 1][k])
          .add(rows[r + 1][k])
          .add(rows[r][k - 1])
          .add(rows[r][k + 1])
          .multiplyScalar(0.25)
          .sub(rows[r][k]);
        const out = Math.hypot(rows[r][k].x - VILLAGE_X - sheet.at[0], rows[r][k].z - sheet.at[1]);
        const inward =
          (middle.x * (VILLAGE_X + sheet.at[0] - rows[r][k].x) +
            middle.z * (sheet.at[1] - rows[r][k].z)) /
          Math.max(0.1, out);
        shade += THREE.MathUtils.clamp((inward - middle.y) * 9, -0.2, 0.16);
      }
      return paint.set(dye).multiplyScalar(shade + 0.03 * Math.sin(r * 1.9 + k * 1.3 + n));
    });
    // Two cords over it, a finger thick.
    for (const t of sheet.square === undefined ? [0.3, 0.7] : [0.42, 0.58]) {
      const row = t * (SHEET_ROWS - 1);
      const low = Math.floor(row);
      const line = Array.from({ length: SHEET_COLUMNS }, (_, k) =>
        rows[low][k].clone().lerp(rows[low + 1][k], row - low)
      );
      const step = new THREE.Vector3().subVectors(rows[low + 1][8], rows[low][8]).setY(0);
      step.normalize().multiplyScalar(0.011);
      const centre = new THREE.Vector3(VILLAGE_X + sheet.at[0], 0, sheet.at[1]);
      const lift = line.map((at, k) => {
        const [a, b] = [line[Math.max(0, k - 1)], line[Math.min(line.length - 1, k + 1)]];
        const up = new THREE.Vector3().subVectors(b, a).cross(step).normalize();
        if (up.dot(middle.set(at.x - centre.x, 0.4, at.z - centre.z)) < 0) up.negate();
        return up;
      });
      this.lay(
        [-1, 0, 1].map((side) =>
          line.map((at, k) =>
            at
              .clone()
              .addScaledVector(step, side)
              .addScaledVector(lift[k], side ? 0.003 : 0.015)
          )
        ),
        [t, t, t],
        n * 0.1,
        (r) => paint.set(ROPE).multiplyScalar(r === 1 ? 1 : 0.7)
      );
    }
  }

  /** The end sheet of a stall, on the side the rain drives from (`RainField.tsx`: from -x and -z). */
  private end(n: number) {
    const { x, z } = MARKET_STALLS[n];
    const place = [x, 0, z] as const;
    const turn = new THREE.Matrix4()
      .makeRotationY(instanceYaw(place))
      .scale(new THREE.Vector3().setScalar(instanceScale(place)))
      .setPosition(VILLAGE_X + x, 0, z);
    const down = [0, 0.03, 0.18, 0.36, 0.54, 0.72, 0.9, 0.955, 0.975, 1];
    const rows = down.map((t, r) =>
      ACROSS.map((u) => {
        // Under the slope of the awning, straight across at the foot, a batten in its hem.
        const top = 2.185 - 0.3 * Math.abs(u) * 0.64;
        const batten = r > 6 ? [0, 0.014, 0.014, 0][r - 6] : 0;
        // It fills like a sail between its cords, in three slack folds from the slope to the batten.
        const slack = Math.sin(Math.PI * Math.min(1, t * 0.98)) ** 0.7;
        const belly = 0.075 * slack * (1 - u * u);
        const ripple = 0.036 * Math.sin(u * 8 + n * 2 + t * 1.6) * slack;
        return new THREE.Vector3(
          u * 0.64,
          top + (0.8 - top) * t,
          -1.412 - belly - ripple - batten
        ).applyMatrix4(turn);
      })
    );
    this.lay(
      rows,
      down,
      0.25 + n * 0.07,
      (r, k) =>
        r > 6
          ? paint.set('#5d4326')
          : paint
              .set(END)
              .multiplyScalar(
                (k === 0 || k === ACROSS.length - 1 || r < 2 ? 0.8 : 1) *
                  (Math.abs(ACROSS[k]) === SEAM ? 0.66 : 1) *
                  (r % 2 ? 1 : 0.93) *
                  (1 + 0.12 * Math.cos(ACROSS[k] * 8 + n * 2 + r * 0.5))
              ),
      true
    );
  }

  /** A little more of the cutting, or with `all` the whole of it; true once it is done. */
  cut(all: boolean): boolean {
    const whole = TARPS.length + MARKET_STALLS.length;
    if (this.made === whole) return true;
    do {
      if (this.made >= TARPS.length) this.end(this.made++ - TARPS.length);
      else if ((this.work ??= this.tarp(this.made)).next().done) {
        this.work = null;
        this.made++;
      }
    } while (all && this.made < whole);
    if (this.made < whole) return false;
    const { geometry } = this.mesh;
    geometry.setIndex(this.index);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    this.spread = Float32Array.from(this.p);
    this.p.length = this.c.length = this.index.length = 0;
    return true;
  }

  /** Draw them over (or off) by `step` of the way. */
  draw(wet: boolean, step: number, settle: boolean) {
    if ((!wet && !this.amount) || !this.cut(settle)) return;
    const target = Number(wet);
    const next = settle ? target : THREE.MathUtils.clamp(this.amount + (wet ? step : -step), 0, 1);
    if (next === this.amount) return;
    this.amount = next;
    this.mesh.visible = next > 0;
    if (!next) return;
    const position = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const to = position.array as Float32Array;
    const { spread } = this;
    const last = Math.max(...this.pieces.map(({ late }) => late));
    for (const { first, rows, columns, along, late } of this.pieces) {
      // What is not drawn out yet lies rolled at the edge of what is.
      const own = THREE.MathUtils.clamp(next * (1 + last) - late, 0, 1);
      let row = 0;
      while (row < rows - 2 && along[row + 1] < own) row++;
      const part = THREE.MathUtils.clamp(
        (own - along[row]) / (along[row + 1] - along[row] || 1),
        0,
        1
      );
      for (let r = 0; r < rows; r++)
        for (let k = 0; k < columns; k++) {
          const i = (first + r * columns + k) * 3;
          const out = along[r] <= own;
          const a = out ? i : (first + row * columns + k) * 3;
          const b = out ? i : a + columns * 3;
          for (let n = 0; n < 3; n++)
            to[i + n] = spread[a + n] + (spread[b + n] - spread[a + n]) * part;
        }
    }
    position.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
  dispose() {
    this.mesh.geometry.dispose();
  }
}
