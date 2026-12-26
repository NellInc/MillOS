import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  getMillPalletSacks,
  getMillSackGeometry,
  getMillSackMaterial,
  layUprightSackPrint,
  MILL_PALLET_LAYOUT,
  MILL_PALLET_SACK_SCALE,
  MILL_SACK,
  MILL_SACK_PRODUCTS,
  millCourseY,
  millSackCuts,
} from '../millSack';
import { PAPER_MARGIN, sackPaper, type PaperField } from '../../textures/millSackPaper';
import {
  getMillSackPrint,
  getMillSackRelief,
  paintMillSackSheet,
  SACK_RELIEF_GAIN,
  SACK_SHEET_SIZE,
  sackPanelRect,
  sackPanelUv,
} from '../../textures/millSackPrint';
import type { StampSheet } from '../../textures/millStamps';

const PANELS = ['face', 'side', 'end'] as const;
const sizeOf = (geometry: THREE.BufferGeometry) => {
  geometry.computeBoundingBox();
  return geometry.boundingBox!.getSize(new THREE.Vector3());
};

describe('the printed MillOS sack (B2)', () => {
  it('gives every panel of every flour its own place on the sheet', () => {
    const rects = MILL_SACK_PRODUCTS.flatMap((product) =>
      PANELS.map((panel) => ({ id: `${product} ${panel}`, ...sackPanelRect(product, panel) }))
    );
    for (const a of rects) {
      expect(a.x, a.id).toBeGreaterThanOrEqual(0);
      expect(a.y, a.id).toBeGreaterThanOrEqual(0);
      expect(a.x + a.width, a.id).toBeLessThanOrEqual(SACK_SHEET_SIZE.width);
      expect(a.y + a.height, a.id).toBeLessThanOrEqual(SACK_SHEET_SIZE.height);
      for (const b of rects) {
        if (a.id === b.id) continue;
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart, `${a.id} over ${b.id}`).toBe(true);
      }
    }
  });

  it('prints each panel at the shape of the side it goes on, so no print is squeezed', () => {
    const shapes = {
      face: MILL_SACK.length / MILL_SACK.width,
      side: MILL_SACK.height / MILL_SACK.length,
      end: MILL_SACK.height / MILL_SACK.width,
    };
    for (const panel of PANELS) {
      const { width, height } = sackPanelRect('strong', panel);
      expect(height / width / shapes[panel], panel).toBeCloseTo(1, 1);
    }
  });

  it('paints the same sheet every time, in sRGB, with a different band for each flour', () => {
    const sheet = paintMillSackSheet();
    expect(Buffer.from(paintMillSackSheet().data).equals(Buffer.from(sheet.data))).toBe(true);
    expect(getMillSackPrint().colorSpace).toBe(THREE.SRGBColorSpace);
    const bands = MILL_SACK_PRODUCTS.map((product) => {
      const { x, y, width, height } = sackPanelRect(product, 'face');
      const row = SACK_SHEET_SIZE.height - 1 - Math.round(y + height * 0.42);
      const at = (row * SACK_SHEET_SIZE.width + Math.round(x + width * 0.04)) * 4;
      return Array.from(sheet.data.slice(at, at + 3));
    });
    for (let a = 0; a < bands.length; a++)
      for (let b = a + 1; b < bands.length; b++)
        expect(Math.hypot(...bands[a].map((v, c) => v - bands[b][c]))).toBeGreaterThan(40);
  }, 60_000);

  it('is one size, whatever the flour, and keeps its print on its own panels', () => {
    for (const [product, cut] of MILL_SACK_PRODUCTS.flatMap((one) =>
      [0, 1].map((k) => [one, k] as const)
    )) {
      const { geometry } = millSackCuts(product)[cut];
      const size = sizeOf(geometry);
      expect(size.x).toBeCloseTo(MILL_SACK.width, 2);
      expect(size.y).toBeCloseTo(MILL_SACK.height, 2);
      expect(size.z).toBeCloseTo(MILL_SACK.length, 2);
      expect(geometry.getAttribute('position').count).toBe(
        millSackCuts('strong')[cut].geometry.getAttribute('position').count
      );
      const uv = geometry.getAttribute('uv');
      const boxes = PANELS.map((panel) => sackPanelUv(product, panel));
      for (let i = 0; i < uv.count; i++) {
        const inside = boxes.some(
          ([u0, v0, u1, v1]) =>
            uv.getX(i) >= u0 - 1e-6 &&
            uv.getX(i) <= u1 + 1e-6 &&
            uv.getY(i) >= v0 - 1e-6 &&
            uv.getY(i) <= v1 + 1e-6
        );
        expect(inside, `${product} corner ${i}`).toBe(true);
      }
    }
    expect(getMillSackMaterial()).toBe(getMillSackMaterial());
  });

  it('has a whole skin that faces out and shows no edge, for few triangles in a stack', () => {
    const at = new THREE.Vector3();
    // The hall alone draws some 370 of them in its stacks, most from far away.
    for (const [cut, triangles] of [640, 340, 90].entries()) {
      const size = sizeOf(millSackCuts('strong', false, true)[cut].geometry);
      expect(size.toArray().map((v) => +v.toFixed(4))).toEqual([0.55, 0.25, 1]);
      for (const standing of [false, true]) {
        const { index, attributes } = millSackCuts('strong', standing, true)[cut].geometry;
        expect(index!.count / 3).toBeLessThan(triangles);
        const spot = Array.from({ length: attributes.position.count }, (_, i) =>
          at
            .fromBufferAttribute(attributes.position, i)
            .toArray()
            .map((v) => Math.round(v * 1e5))
            .join()
        );
        const normals = new Map<string, string>();
        spot.forEach((key, i) => {
          const normal = at.fromBufferAttribute(attributes.normal, i);
          const text = normal
            .toArray()
            .map((v) => v.toFixed(3) + 0)
            .join();
          expect(normals.get(key) ?? text, `the light on both sides of ${key}`).toBe(text);
          normals.set(key, text);
        });
        const open = new Map<string, number>();
        const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
        for (let i = 0; i < index!.count; i += 3) {
          const corners = [0, 1, 2].map((k) => index!.getX(i + k));
          [a, b, c].forEach((v, k) => v.fromBufferAttribute(attributes.position, corners[k]));
          const middle = a.clone().add(b).add(c);
          expect(b.sub(a).cross(c.sub(a)).dot(middle), 'faces out').toBeGreaterThan(0);
          corners.forEach((from, k) => {
            const edge = [spot[from], spot[corners[(k + 1) % 3]]].sort().join('|');
            open.set(edge, (open.get(edge) ?? 0) + 1);
          });
        }
        for (const [edge, times] of open) {
          if (times === 2) continue;
          // Open only round the flat of an underside that lies on something.
          expect(standing && times === 1, edge).toBe(true);
          for (const end of edge.split('|')) expect(+end.split(',')[1]).toBeLessThan(-8500);
        }
      }
    }
  });

  it('strays from its finest cut by no more than each plainer one says', () => {
    const facets = ({ index, attributes }: THREE.BufferGeometry) =>
      Array.from({ length: index!.count / 3 }, (_, i) => {
        const [a, b, c] = [0, 1, 2].map((k) =>
          new THREE.Vector3().fromBufferAttribute(attributes.position, index!.getX(i * 3 + k))
        );
        return new THREE.Triangle(a, b, c);
      });
    const near = new THREE.Vector3();
    /** The most by which places all over `from` miss `to`. */
    const miss = (from: THREE.Triangle[], to: THREE.Triangle[]) => {
      let most = 0;
      for (const { a, b, c } of from)
        for (let i = 0; i <= 4; i++)
          for (let j = 0; j <= 4 - i; j++) {
            const place = new THREE.Vector3()
              .addScaledVector(a, i / 4)
              .addScaledVector(b, j / 4)
              .addScaledVector(c, 1 - (i + j) / 4);
            let least = Infinity;
            for (const facet of to)
              least = Math.min(least, facet.closestPointToPoint(place, near).distanceTo(place));
            most = Math.max(most, least);
          }
      return most;
    };
    for (const single of [false, true]) {
      const [finest, ...plainer] = millSackCuts('strong', false, single);
      expect(finest.geometry).toBe(getMillSackGeometry('strong', false, single));
      for (const { geometry, stray } of plainer) {
        const [own, plain] = [facets(finest.geometry), facets(geometry)];
        const most = Math.max(miss(own, plain), miss(plain, own));
        expect(most, geometry.name).toBeLessThan(stray);
        expect(most, geometry.name).toBeGreaterThan(stray * 0.85);
      }
    }
  });

  it('runs every crease and every patch of flour on over the edges between its panels', () => {
    const half = (panel: (typeof PANELS)[number]) => {
      const { width, height } = sackPanelRect('strong', panel);
      return sackPaper(MILL_SACK, panel, Math.round(width / 2), Math.round(height / 2));
    };
    const [face, side, end] = PANELS.map(half);
    expect([side.columns, end.columns]).toEqual([face.rows, face.columns]);
    const last = { column: face.columns - 1, row: face.rows - 1 };
    type Texel = readonly [column: number, row: number];
    const foot = { side: side.rows - 1, end: end.rows - 1 };
    /** Texels of the top or the underside along an edge, and those of the panel across it. */
    const edges: Record<string, [PaperField, number, (i: number) => Texel, (i: number) => Texel]> =
      {
        right: [side, face.rows, (i) => [last.column, i], (i) => [last.row - i, 0]],
        left: [side, face.rows, (i) => [0, i], (i) => [i, 0]],
        near: [end, face.columns, (i) => [i, last.row], (i) => [i, 0]],
        far: [end, face.columns, (i) => [i, 0], (i) => [last.column - i, 0]],
        'right, below': [side, face.rows, (i) => [last.column, i], (i) => [i, foot.side]],
        'near, below': [end, face.columns, (i) => [i, 0], (i) => [i, foot.end]],
      };
    const read = (paper: PaperField, what: 'relief' | 'flour', [column, row]: Texel) =>
      paper[what][
        (row + PAPER_MARGIN) * (paper.columns + 2 * PAPER_MARGIN) + column + PAPER_MARGIN
      ];
    for (const what of ['relief', 'flour'] as const)
      for (const [name, [other, count, own, across]] of Object.entries(edges)) {
        let step = 0;
        let turned = 0;
        for (let i = 0; i < count; i++) {
          const here = read(face, what, own(i));
          step += Math.abs(here - read(other, what, across(i)));
          turned += Math.abs(here - read(other, what, across(count - 1 - i)));
        }
        expect(turned, `${what}, ${name}`).toBeGreaterThan(0);
        expect(step / turned, `${what}, ${name}`).toBeLessThan(0.2);
      }
  });

  it('brings its own smaller copies, as bright as the sheet, with letters that stay clear', () => {
    const print = getMillSackPrint();
    const { width, height } = SACK_SHEET_SIZE;
    const levels = print.mipmaps as unknown as StampSheet[];
    expect(print.generateMipmaps).toBe(false);
    expect(levels).toHaveLength(Math.floor(Math.log2(Math.max(width, height))) + 1);
    const light = (byte: number) => ((byte / 255 + 0.055) / 1.055) ** 2.4;
    const mean = ({ data }: StampSheet) => {
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += light(data[i]);
      return sum / (data.length / 4);
    };
    levels.forEach((level, k) => {
      expect([level.width, level.height]).toEqual([
        Math.max(1, width >> k),
        Math.max(1, height >> k),
      ]);
      if (k < 6)
        expect(Math.abs(mean(level) / mean(levels[0]) - 1), `copy ${k}`).toBeLessThan(0.01);
    });
    // "ROLLER MILLED" at a quarter of its size, against four by four pixels averaged.
    const panel = sackPanelRect('strong', 'face');
    const from = { x: Math.round((panel.x + 110) / 4), y: Math.round((panel.y + 514) / 4) };
    const [clear, plain] = [[] as number[], [] as number[]];
    for (let y = from.y; y < from.y + 5; y++)
      for (let x = from.x; x < from.x + 38; x++) {
        clear.push(light(levels[2].data[((height / 4 - 1 - y) * (width / 4) + x) * 4]));
        let sum = 0;
        for (let j = 0; j < 16; j++)
          sum += light(
            levels[0].data[((height - 1 - (y * 4 + (j >> 2))) * width + x * 4 + (j & 3)) * 4]
          );
        plain.push(sum / 16);
      }
    const contrast = (values: number[]) => {
      const middle = values.reduce((a, b) => a + b, 0) / values.length;
      return Math.sqrt(values.reduce((a, b) => a + (b - middle) ** 2, 0) / values.length);
    };
    expect(contrast(plain)).toBeGreaterThan(0.05);
    expect(contrast(clear) / contrast(plain)).toBeGreaterThan(1.15);
  }, 60_000);

  it('lights its folds from a relief laid out as the print is', () => {
    const relief = getMillSackRelief();
    const { data, width, height } = relief.image as unknown as StampSheet;
    expect(relief.colorSpace).toBe(THREE.NoColorSpace);
    expect([width * 2, height * 2]).toEqual([SACK_SHEET_SIZE.width, SACK_SHEET_SIZE.height]);
    const material = getMillSackMaterial();
    expect(material.normalMap).toBe(relief);
    expect(SACK_RELIEF_GAIN * material.normalScale.x).toBeCloseTo(1, 6);
    for (const product of MILL_SACK_PRODUCTS)
      for (const panel of PANELS) {
        const rect = sackPanelRect(product, panel);
        let steep = 0;
        let lean = 0;
        let count = 0;
        for (let y = Math.ceil(rect.y / 2); y < (rect.y + rect.height) / 2 - 1; y++)
          for (let x = Math.ceil(rect.x / 2); x < (rect.x + rect.width) / 2 - 1; x++) {
            const at = ((height - 1 - y) * width + x) * 4;
            const [nx, ny] = [data[at] / 127.5 - 1, data[at + 1] / 127.5 - 1];
            steep += Math.hypot(nx, ny);
            lean += nx;
            count++;
          }
        // Folds all over it, that lean no one way.
        expect(steep / count, `${product} ${panel}`).toBeGreaterThan(0.04);
        expect(Math.abs(lean / count), `${product} ${panel}`).toBeLessThan(0.03);
      }
  });

  it('stacks twelve whole sacks on the pallet, tied course by course, none through another', () => {
    expect(MILL_PALLET_LAYOUT).toHaveLength(12);
    const long = MILL_SACK.length * MILL_PALLET_SACK_SCALE;
    const wide = MILL_SACK.width * MILL_PALLET_SACK_SCALE;
    MILL_PALLET_LAYOUT.forEach(({ position: [x, y, z], rotationY }, index) => {
      const course = Math.floor(index / 2);
      expect(y).toBeCloseTo(millCourseY(course), 6);
      const alongX = Math.abs(Math.sin(rotationY)) > 0.7;
      expect(alongX).toBe(course % 2 === 1);
      expect(Math.abs(x) + (alongX ? long : wide) / 2).toBeLessThan(0.46);
      expect(Math.abs(z) + (alongX ? wide : long) / 2).toBeLessThan(0.41);
    });
    for (let i = 0; i < 12; i += 2) {
      const [a, b] = [MILL_PALLET_LAYOUT[i].position, MILL_PALLET_LAYOUT[i + 1].position];
      expect(Math.abs(i % 4 ? a[2] - b[2] : a[0] - b[0])).toBeGreaterThan(wide * 0.96);
    }
    const one = getMillPalletSacks('strong', 1).index!.count;
    expect(getMillPalletSacks('strong', 7).index!.count).toBe(one * 7);
    expect(getMillPalletSacks('strong', 12).index!.count).toBe(one * 12);
  });

  it('fits the whole print on a standing sack, "25 kg" and all', () => {
    const box = new THREE.BoxGeometry(1, 1, 1, 4, 8, 4);
    const printed = layUprightSackPrint(box, [0.5, 0.8, 0.25], 'cornmeal');
    const [, v0, , v1] = sackPanelUv('cornmeal', 'face');
    const position = printed.getAttribute('position');
    const uv = printed.getAttribute('uv');
    let low = 1;
    let high = 0;
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(position.getZ(i)) < 0.499 || Math.abs(position.getX(i)) > 0.4) continue;
      const v = (uv.getY(i) - v0) / (v1 - v0);
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
    expect(low).toBeLessThan(0.05);
    expect(high).toBeGreaterThan(0.95);
  });
});
