/**
 * THE TWO ROOMS BEHIND THE TELEMETRY HUT'S WINDOWS after dark (art step endYard): the clerk's
 * back, at a screen under the rota and the keys, and a lamp left on by a chair with a coat over it. They
 * were one blank orange sheet each. Flat paint before the glass, drawn in the one mesh of
 * `litOfficePanes.ts`; the frames, the bar and the sill stand in front of it.
 *
 * Each room is laid out about the middle of its pane, metres, +x to the right as one looks in.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { HUT_WINDOW } from '../truckbay/hutWindowCraft';

const { width: WIDE, y: Y, x: CENTRES, glass: GLASS } = HUT_WINDOW;
const HALF = WIDE / 2;
const TALL = Y[1] - Y[0];
const FOOT = -TALL / 2;
const HEAD = TALL / 2;
/** Clear of the blind and the things painted on the glass by day, inside the frame's face. */
const OUT = 0.027;

const WALL_HIGH = new THREE.Color('#d9ac6a');
const WALL_LOW = new THREE.Color('#a8733f');
const wallAt = (y: number, out = new THREE.Color()) =>
  out.copy(WALL_LOW).lerp(WALL_HIGH, THREE.MathUtils.clamp((y - FOOT) / TALL, 0, 1));

export function addHutRooms(g: PlotGeometry): void {
  const { position, rotation } = SITE_LAYOUT.serviceYard.fleetTelemetryHub;
  const hut = new THREE.Matrix4().makeRotationY(rotation).setPosition(...position);
  CENTRES.forEach((centre, room) => {
    const place = new THREE.Matrix4()
      .makeTranslation(centre, (Y[0] + Y[1]) / 2, GLASS + OUT)
      .premultiply(hut);
    let layer = 0;
    const lay = (part: THREE.BufferGeometry, colour: string) =>
      g.add(part.translate(0, 0, (layer += 1) * 0.0002).applyMatrix4(place), colour);
    const box = (x: number, y: number, w: number, h: number, colour: string) =>
      lay(new THREE.PlaneGeometry(w, h).translate(x, y, 0), colour);
    const shape = (points: readonly (readonly [number, number])[], colour: string) =>
      lay(
        new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))),
        colour
      );
    /** Colours a part's corners by where they are. */
    const tint = (part: THREE.BufferGeometry, by: (x: number, y: number) => THREE.Color) => {
      const at = part.getAttribute('position').clone();
      lay(part, '#ffffff');
      const paint = part.getAttribute('color');
      for (let i = 0; i < at.count; i += 1) {
        const c = by(at.getX(i), at.getY(i));
        paint.setXYZ(i, c.r, c.g, c.b);
      }
    };
    /** A pool of light on the wall, fading out into it. */
    const glow = (x: number, y: number, r: number, squash: number, core: string) => {
      const light = new THREE.Color(core);
      const mid = new THREE.Color();
      tint(new THREE.RingGeometry(0, r, 24, 3).scale(1, squash, 1).translate(x, y, 0), (px, py) => {
        const d = Math.hypot(px - x, (py - y) / squash) / r;
        return mid.copy(light).lerp(wallAt(py), Math.min(1, Math.sqrt(d)));
      });
    };
    // The back wall, the ceiling over it, and the side wall going back into its own shade.
    tint(new THREE.PlaneGeometry(WIDE, TALL), (_x, y) => wallAt(y));
    const inner = room === 0 ? 1 : -1;
    shape(
      [
        [-HALF, HEAD],
        [HALF, HEAD],
        [HALF - (inner > 0 ? 0.27 : 0), HEAD - 0.13],
        [-HALF + (inner < 0 ? 0.27 : 0), HEAD - 0.13],
      ],
      '#c79a5e'
    );
    shape(
      [
        [inner * HALF, HEAD],
        [inner * HALF, FOOT],
        [inner * (HALF - 0.27), FOOT + 0.12],
        [inner * (HALF - 0.27), HEAD - 0.13],
      ],
      '#80552f'
    );
    if (room === 0) {
      // The rota: a pale board of days and shifts, some of them taken.
      box(-0.42, 0.2, 0.7, 0.46, '#6b4a2f');
      box(-0.42, 0.2, 0.66, 0.42, '#efe3c4');
      box(-0.42, 0.375, 0.66, 0.05, '#3c5f55');
      for (let day = 1; day < 7; day += 1) box(-0.75 + day * 0.0943, 0.175, 0.005, 0.35, '#b59d72');
      for (let row = 0; row < 4; row += 1) {
        box(-0.42, 0.29 - row * 0.066, 0.66, 0.005, '#b59d72');
        for (let day = 0; day < 7; day += 1)
          if ((day * 5 + row * 3) % 7 < 3)
            box(
              -0.703 + day * 0.0943,
              0.257 - row * 0.066,
              0.07,
              0.042,
              ['#b4532f', '#4f7d6d', '#c99a3a'][(day + row * 2) % 3]
            );
      }
      // The keys: two rows of hooks on a dark rack, a tag to each and two gone.
      box(0.29, 0.24, 0.36, 0.3, '#553820');
      for (let row = 0; row < 2; row += 1)
        for (let k = 0; k < 6; k += 1) {
          if (k + row * 6 === 2 || k + row * 6 === 9) continue;
          const [x, y] = [0.155 + k * 0.054, 0.32 - row * 0.14];
          box(x, y, 0.008, 0.03, '#d8d2c0');
          box(x, y - 0.05, 0.026, 0.062, ['#c8452f', '#e0b23e', '#5a8f7c'][(k + row) % 3]);
        }
      // The clerk at the desk by the far wall, seen from behind: the screen beyond him is the
      // brightest thing in the room, and he is in front of it.
      const x = -0.2;
      const screen = x + 0.27;
      glow(screen, FOOT + 0.49, 0.37, 0.5, '#e6e2c4');
      box(0, FOOT + 0.25, WIDE, 0.026, '#c0905a');
      tint(new THREE.PlaneGeometry(WIDE, 0.24).translate(0, FOOT + 0.12, 0), (_x, y) =>
        new THREE.Color('#5d3d24').lerp(new THREE.Color('#7d5634'), (y - FOOT) / 0.24)
      );
      box(screen, FOOT + 0.3, 0.05, 0.09, '#20282b');
      box(screen, FOOT + 0.268, 0.22, 0.018, '#20282b');
      box(screen, FOOT + 0.49, 0.5, 0.32, '#20282b');
      box(screen, FOOT + 0.49, 0.462, 0.282, '#cfe0d6');
      box(screen, FOOT + 0.606, 0.462, 0.05, '#4f7d74');
      for (let row = 0; row < 5; row += 1)
        for (const [dx, w] of [
          [-0.13, 0.15],
          [0.03, 0.11],
          [0.155, 0.08],
        ])
          box(
            screen + dx,
            FOOT + 0.552 - row * 0.04,
            w * (0.7 + 0.3 * ((row * 3 + 1) % 2)),
            0.014,
            row === 2 ? '#b8652f' : '#7da197'
          );
      // A mug and the day's sheets to his right, a tray of papers to his left.
      box(0.55, FOOT + 0.31, 0.075, 0.095, '#a8412c');
      box(0.597, FOOT + 0.312, 0.02, 0.05, '#a8412c');
      box(-0.66, FOOT + 0.285, 0.3, 0.045, '#53402c');
      box(-0.65, FOOT + 0.32, 0.27, 0.03, '#e6d8b4');
      // Him: jumper, collar, neck, ears, and the light of the screen along one side.
      const oval = (cx: number, cy: number, rx: number, ry: number, colour: string) =>
        lay(new THREE.CircleGeometry(1, 22).scale(rx, ry, 1).translate(cx, cy, 0), colour);
      const back = (wide: number, dx: number, colour: string) =>
        shape(
          [
            [x + dx - 0.3 * wide, FOOT],
            [x + dx - 0.292 * wide, FOOT + 0.2],
            [x + dx - 0.262 * wide, FOOT + 0.3],
            [x + dx - 0.19 * wide, FOOT + 0.355],
            [x + dx - 0.07 * wide, FOOT + 0.395],
            [x + dx + 0.07 * wide, FOOT + 0.395],
            [x + dx + 0.19 * wide, FOOT + 0.355],
            [x + dx + 0.262 * wide, FOOT + 0.3],
            [x + dx + 0.292 * wide, FOOT + 0.2],
            [x + dx + 0.3 * wide, FOOT],
          ],
          colour
        );
      back(1, 0, '#7f8f78');
      back(0.97, -0.009, '#33483f');
      box(x, FOOT + 0.42, 0.1, 0.1, '#96633f');
      shape(
        [
          [x - 0.075, FOOT + 0.375],
          [x + 0.075, FOOT + 0.375],
          [x + 0.055, FOOT + 0.42],
          [x - 0.055, FOOT + 0.42],
        ],
        '#d8d6c2'
      );
      oval(x - 0.092, FOOT + 0.53, 0.016, 0.03, '#96633f');
      oval(x + 0.093, FOOT + 0.53, 0.017, 0.03, '#d0986a');
      oval(x + 0.004, FOOT + 0.553, 0.096, 0.122, '#6d4c31');
      oval(x - 0.002, FOOT + 0.553, 0.093, 0.12, '#33221a');
      // The chair he sits in.
      shape(
        [
          [x - 0.2, FOOT],
          [x + 0.2, FOOT],
          [x + 0.205, FOOT + 0.19],
          [x + 0.17, FOOT + 0.235],
          [x - 0.17, FOOT + 0.235],
          [x - 0.205, FOOT + 0.19],
        ],
        '#2b211a'
      );
      box(x, FOOT + 0.115, 0.33, 0.16, '#4a392b');
    } else {
      // Files on two shelves, and the way they lean.
      for (const [row, y] of [0.32, 0].entries()) {
        box(0.36, y - 0.02, 0.86, 0.026, '#5d3f25');
        for (let i = 0; i < 10; i += 1) {
          if (i === 6 + row) continue;
          const high = 0.21 + 0.03 * ((i * 7 + row * 3) % 3);
          lay(
            new THREE.PlaneGeometry(0.066, high)
              .rotateZ(i === 7 + row ? 0.16 : 0)
              .translate(-0.02 + i * 0.083, y + high / 2, 0),
            ['#8c4a33', '#3f6460', '#b59a63', '#5b6468', '#7a5a3a'][(i * 3 + row) % 5]
          );
          box(-0.02 + i * 0.083, y + 0.09, 0.034, 0.05, '#e4d7b5');
        }
      }
      // A coat and a cap on their hooks.
      box(-0.36, 0.34, 0.3, 0.025, '#553820');
      shape(
        [
          [-0.45, 0.31],
          [-0.36, 0.33],
          [-0.27, 0.31],
          [-0.22, -0.2],
          [-0.3, -0.27],
          [-0.48, -0.25],
          [-0.51, -0.18],
        ],
        '#2f4038'
      );
      box(-0.365, 0.02, 0.012, 0.52, '#1f2c26');
      // The lamp: its pool on the wall and the desk, the shade, the arm.
      const [lx, ly] = [0.5, FOOT + 0.46];
      glow(lx - 0.04, ly - 0.14, 0.42, 0.72, '#fff2cc');
      // The chair's back, before the desk.
      shape(
        [
          [-HALF, FOOT],
          [HALF, FOOT],
          [HALF, FOOT + 0.13],
          [-HALF + 0.16, FOOT + 0.13],
        ],
        '#7d5634'
      );
      lay(
        new THREE.CircleGeometry(0.3, 20).scale(1, 0.16, 1).translate(lx - 0.04, FOOT + 0.085, 0),
        '#e9c88c'
      );
      box(0.08, FOOT + 0.122, 1.68, 0.016, '#c0905a');
      box(0.12, FOOT + 0.15, 0.3, 0.04, '#e6d8b4');
      box(lx + 0.12, FOOT + 0.135, 0.17, 0.024, '#23413a');
      for (const [a, b] of [
        [
          [lx + 0.12, FOOT + 0.14],
          [lx + 0.21, FOOT + 0.36],
        ],
        [
          [lx + 0.21, FOOT + 0.36],
          [lx, ly + 0.05],
        ],
      ]) {
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        lay(
          new THREE.PlaneGeometry(long, 0.016)
            .rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0]))
            .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0),
          '#23413a'
        );
      }
      shape(
        [
          [lx - 0.12, ly - 0.04],
          [lx + 0.08, ly - 0.04],
          [lx + 0.03, ly + 0.07],
          [lx - 0.05, ly + 0.07],
        ],
        '#2d5449'
      );
      box(lx - 0.02, ly - 0.044, 0.18, 0.014, '#fffbe8');
      shape(
        [
          [-0.6, FOOT],
          [-0.18, FOOT],
          [-0.2, FOOT + 0.36],
          [-0.28, FOOT + 0.42],
          [-0.5, FOOT + 0.42],
          [-0.58, FOOT + 0.36],
        ],
        '#3a2c22'
      );
      box(-0.39, FOOT + 0.22, 0.28, 0.26, '#4a392b');
    }
    // The blind, let down to its own height in each.
    const slat = 0.052;
    const drawn = room === 0 ? 7 : 4;
    box(0, HEAD - (drawn * slat) / 2 - 0.006, WIDE, drawn * slat + 0.012, '#b0854b');
    for (let i = 0; i < drawn; i += 1)
      box(
        0,
        HEAD - 0.012 - (i + 0.5) * slat,
        WIDE - 0.03,
        slat * 0.8,
        i % 2 ? '#e2b777' : '#d3a566'
      );
    box(0, HEAD - 0.024 - drawn * slat, WIDE - 0.03, 0.022, '#8f6a3f');
  });
}
