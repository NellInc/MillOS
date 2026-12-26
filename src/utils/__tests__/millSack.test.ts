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
} from '../millSack';
import {
  getMillSackPrint,
  paintMillSackSheet,
  SACK_SHEET_SIZE,
  sackPanelRect,
  sackPanelUv,
} from '../../textures/millSackPrint';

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
    for (const product of MILL_SACK_PRODUCTS) {
      const geometry = getMillSackGeometry(product);
      const size = sizeOf(geometry);
      expect(size.x).toBeCloseTo(MILL_SACK.width, 2);
      expect(size.y).toBeCloseTo(MILL_SACK.height, 2);
      expect(size.z).toBeCloseTo(MILL_SACK.length, 2);
      expect(geometry.getAttribute('position').count).toBe(
        getMillSackGeometry('strong').getAttribute('position').count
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
