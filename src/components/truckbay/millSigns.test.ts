import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import * as SIGNS from './millSignList';
import { DOCK_FACADE_BOARD } from './dockApronLayout';
import { MILL_SIGN_GLYPHS } from './millSignGlyphs';
import { millSignGeometry, type SignSpec } from './millSigns';
import { lettering } from './truckWashBody';
import {
  dieselShelterGeometry,
  keypadGeometry,
  SHELTER,
  tyreDeckGeometry,
} from './yardStationShapes';

const all: [string, SignSpec][] = [
  ['shipping', SIGNS.DOCK_SIGN.shipping.yard],
  ['receiving', SIGNS.DOCK_SIGN.receiving.both],
  ['gate', SIGNS.GATE_SIGN],
  ['garage', SIGNS.GARAGE_SIGN],
  ['hub', SIGNS.HUB_SIGN],
  ['tyre', SIGNS.TYRE_SIGN],
  ['diesel', SIGNS.DIESEL_SIGN],
];
const bounds = (parts: THREE.BufferGeometry[]) => {
  const box = new THREE.Box3();
  for (const part of parts) {
    part.computeBoundingBox();
    box.union(part.boundingBox!);
  }
  return box;
};

describe("the mill's signs (D14)", () => {
  it.each(all)('keeps every word of the %s sign inside its painted line', (_name, sign) => {
    for (const { text, height, y, spacing = 90, weight = 24 } of sign.lines) {
      const box = bounds(lettering(text, height, y, spacing, weight, MILL_SIGN_GLYPHS));
      const line = Math.min(0.09, sign.height * 0.055) * 2.44;
      const free = sign.badges ? sign.badges.x - sign.badges.radius : sign.width / 2 - line;
      expect(box.max.x).toBeLessThan(free);
      expect(box.max.y).toBeLessThan(sign.height / 2 - line);
      expect(-box.min.y).toBeLessThan(sign.height / 2 - line);
    }
  });

  it('cuts every letter as one that closes: filled area equals outlined area', () => {
    for (const [letter, { contours }] of Object.entries(MILL_SIGN_GLYPHS)) {
      const outline = contours.reduce((sum, flat) => {
        const ring = Array.from(
          { length: flat.length / 2 },
          (_, i) => new THREE.Vector2(flat[i * 2], flat[i * 2 + 1])
        );
        return sum - THREE.ShapeUtils.area(ring);
      }, 0);
      const [part] = lettering(letter, 1000, 0, 0, 0, MILL_SIGN_GLYPHS);
      const p = part.getAttribute('position');
      const index = part.index!;
      let filled = 0;
      const corner = (i: number) => new THREE.Vector2(p.getX(index.getX(i)), p.getY(index.getX(i)));
      for (let i = 0; i < index.count; i += 3)
        filled += Math.abs(THREE.ShapeUtils.area([corner(i), corner(i + 1), corner(i + 2)]));
      expect(filled / outline, letter).toBeCloseTo(1, 1);
    }
  });

  it('hangs the dock board where the old one was measured clear of the canopy', () => {
    const board = millSignGeometry(SIGNS.DOCK_SIGN.shipping.yard);
    board.computeBoundingBox();
    const { min, max } = board.boundingBox!;
    expect(max.y - min.y).toBeCloseTo(DOCK_FACADE_BOARD.top - DOCK_FACADE_BOARD.bottom, 5);
    expect(max.x - min.x).toBeCloseTo(DOCK_FACADE_BOARD.width, 5);
  });
});

describe('the yard stations (D18)', () => {
  it('stands the keypad on the ground on its own post, within what lorries are kept off', () => {
    const { body } = keypadGeometry();
    body.computeBoundingBox();
    const { min, max } = body.boundingBox!;
    expect(min.y).toBeLessThan(0);
    expect(max.y).toBeLessThan(2.1);
    // `truckController.test.ts` gives it 0.7 m along the road and 0.3 m toward it.
    expect(Math.max(-min.x, max.x)).toBeLessThan(0.7);
    expect(max.z).toBeLessThan(0.45);
    // A cable goes into the ground beside it: something thin and dark below knee height.
    const p = body.getAttribute('position');
    const low = Array.from({ length: p.count }, (_, i) => i).filter(
      (i) => p.getY(i) < 0.3 && p.getY(i) > 0.1 && p.getX(i) > 0.09 && p.getX(i) < 0.1
    );
    expect(low.length).toBeGreaterThan(0);
  });

  it('keeps the tyre deck low and inside its old plan', () => {
    const deck = tyreDeckGeometry();
    deck.computeBoundingBox();
    const { min, max } = deck.boundingBox!;
    expect(max.y).toBeLessThanOrEqual(0.102);
    expect(max.x - min.x).toBeCloseTo(4, 2);
    expect(max.z - min.z).toBeLessThan(8.02);
  });

  it('leaves a lorry room under the diesel shelter', () => {
    const roof = dieselShelterGeometry();
    roof.computeBoundingBox();
    const p = roof.getAttribute('position');
    for (let i = 0; i < p.count; i += 1)
      // Lower than the roof there is only a post, in its old place.
      if (p.getY(i) < 4.15)
        expect(Math.hypot(Math.abs(p.getX(i)) - 2.5, Math.abs(p.getZ(i)) - 4)).toBeLessThan(0.2);
    expect(roof.boundingBox!.max.y).toBeLessThan(SHELTER.high + 0.1);
  });
});
