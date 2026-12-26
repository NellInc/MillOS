import * as THREE from 'three';
import type { TroublePage } from './troubleState';

/**
 * WHAT A MACHINE'S OWN SCREEN SAYS WHEN IT IS NOT SIMPLY RUNNING (B5).
 *
 * Pictures and colour, no words (D-012): a warning triangle on red, the same on
 * amber, a spanner, a tick, a stopped square. They are laid over the working
 * page as one mesh, which is not drawn while every machine runs.
 */
export const SCREEN_PAGES = ['fault', 'warning', 'repair', 'ready', 'stopped'] as const;
export type ScreenPage = (typeof SCREEN_PAGES)[number];
const CELL = [128, 80] as const;
/** Two rows: the page, and the same page between blinks. */
const SHEET = [SCREEN_PAGES.length, 2] as const;

type RGB = readonly [number, number, number];
const INK: RGB = [9, 20, 28];
const SKIN: Readonly<Record<ScreenPage, { ground: RGB; bar: RGB; mark: RGB }>> = {
  fault: { ground: [176, 26, 20], bar: [255, 236, 226], mark: [255, 244, 236] },
  warning: { ground: [226, 146, 12], bar: [40, 24, 4], mark: [30, 18, 4] },
  repair: { ground: [18, 72, 118], bar: [190, 222, 240], mark: [236, 246, 252] },
  ready: { ground: [16, 92, 62], bar: [196, 236, 214], mark: [236, 252, 242] },
  stopped: { ground: [38, 50, 58], bar: [150, 166, 172], mark: [206, 216, 218] },
};

/** Signed distance to a thick line between two points. */
const line = (x: number, y: number, ax: number, ay: number, bx: number, by: number, w: number) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t) - w;
};
const box = (x: number, y: number, w: number, h: number) =>
  Math.max(Math.abs(x) - w, Math.abs(y) - h);

/** Distance to each page's mark; (0, 0) is the middle, y up, the page 1.6 wide and 1 high. */
const MARKS: Readonly<Record<ScreenPage, (x: number, y: number) => number>> = {
  fault: triangle,
  warning: triangle,
  repair(x, y) {
    // A spanner lying across the page: a jaw at the top, a ring at the bottom.
    const u = x * 0.8 + y * 0.6;
    const v = -x * 0.6 + y * 0.8;
    const shaft = box(u, v, 0.24, 0.05);
    const ring = Math.abs(Math.hypot(u + 0.27, v) - 0.075) - 0.035;
    const jaw = Math.max(Math.hypot(u - 0.27, v) - 0.125, -box(u - 0.36, v, 0.12, 0.05));
    return Math.min(shaft, ring, jaw);
  },
  ready: (x, y) =>
    Math.min(
      line(x, y, -0.2, 0.0, -0.05, -0.16, 0.045),
      line(x, y, -0.05, -0.16, 0.24, 0.2, 0.045)
    ),
  stopped: (x, y) => Math.min(box(x + 0.09, y, 0.05, 0.18), box(x - 0.09, y, 0.05, 0.18)),
};
function triangle(x: number, y: number): number {
  const side = Math.min(
    line(x, y, -0.29, -0.23, 0.29, -0.23, 0.036),
    line(x, y, 0.29, -0.23, 0, 0.27, 0.036),
    line(x, y, 0, 0.27, -0.29, -0.23, 0.036)
  );
  return Math.min(side, line(x, y, 0, 0.09, 0, -0.05, 0.036), Math.hypot(x, y + 0.14) - 0.042);
}

export function buildScreenSheet(): Uint8Array<ArrayBuffer> {
  const [w, h] = CELL;
  const wide = w * SHEET[0];
  const data = new Uint8Array(wide * h * SHEET[1] * 4);
  SCREEN_PAGES.forEach((page, column) => {
    const { ground, bar, mark } = SKIN[page];
    for (let row = 0; row < SHEET[1]; row++)
      for (let py = 0; py < h; py++)
        for (let px = 0; px < w; px++) {
          const x = ((px + 0.5) / w - 0.5) * 1.6;
          const y = (py + 0.5) / h - 0.5;
          // Row 1 is the page between blinks: the same mark on a dark ground.
          const field = row === 0 ? ground : ground.map((c) => c * 0.24 + 6);
          const cover = Math.min(1, Math.max(0, 0.5 - MARKS[page](x, y) * h * 0.75));
          const rim = box(x, y, 0.765, 0.47);
          // A ruled bar along the top and a row of stopped cells below, as a control page has.
          const top = box(x, y - 0.385, 0.68, 0.02) < 0;
          const cells =
            Math.abs(y + 0.385) < 0.03 && Math.abs(x) < 0.68 && ((x + 0.68) / 0.17) % 1 < 0.72;
          const o = ((row * h + py) * wide + column * w + px) * 4;
          for (let c = 0; c < 3; c++) {
            let value = rim > 0 ? INK[c] : field[c];
            if (rim <= 0 && (top || cells)) value += (bar[c] - value) * (row === 0 ? 0.8 : 0.5);
            value += (mark[c] - value) * cover * (row === 0 ? 1 : 0.86);
            data[o + c] = Math.round(value);
          }
          data[o + 3] = 255;
        }
  });
  return data;
}

let paint: THREE.MeshStandardMaterial | null = null;
/** Backlit glass, like the page it covers; `gain` is that page's own glow. */
export function screenPageMaterial(): THREE.MeshStandardMaterial {
  if (paint) return paint;
  const sheet = new THREE.DataTexture(
    buildScreenSheet(),
    CELL[0] * SHEET[0],
    CELL[1] * SHEET[1],
    THREE.RGBAFormat
  );
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.magFilter = THREE.LinearFilter;
  sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.anisotropy = 8;
  sheet.needsUpdate = true;
  return (paint = new THREE.MeshStandardMaterial({
    name: 'machine-screen-pages',
    map: sheet,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: sheet,
    emissiveIntensity: 1,
    roughness: 0.14,
    metalness: 0,
  }));
}

/** One quad per screen; `pageUv` picks what each shows. */
export function createScreenPagesGeometry(screens: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const make = (size: number) => {
    const a = new THREE.BufferAttribute(new Float32Array(screens * 4 * size), size);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  };
  g.setAttribute('position', make(3));
  g.setAttribute('normal', make(3));
  g.setAttribute('uv', make(2));
  const index = new Uint16Array(screens * 6);
  for (let i = 0; i < screens; i++)
    index.set(
      [0, 1, 2, 0, 2, 3].map((k) => k + i * 4),
      i * 6
    );
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.setDrawRange(0, 0);
  return g;
}

/** Over the screen's glass and under the near instrument's pane, in the screen's own box. */
export const PAGE_PANE = { halfW: 0.462, halfH: 0.45, z: 0.525 } as const;

const CELLS = SCREEN_PAGES.map(
  (_, column) =>
    [
      [column, 0],
      [column, 1],
    ] as const
);
/** The page's cell in the sheet, lit or between blinks; null for the working page. */
export function pageCell(page: TroublePage, lit: boolean): readonly [number, number] | null {
  const column = SCREEN_PAGES.indexOf(page as ScreenPage);
  return column < 0 ? null : CELLS[column][lit ? 0 : 1];
}
export const PAGE_COLUMNS = SHEET[0];
export const PAGE_ROWS = SHEET[1];
