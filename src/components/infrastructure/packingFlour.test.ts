/** B4: flour lies on floors, under the packers' spouts, and nowhere else. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  PACKER_BASE_PLATE_SCALE,
  PROCESS_MACHINE_INSTALL_SCALE,
  SITE_LAYOUT,
} from '../../constants/siteLayout';
import {
  FLOUR_SHEET,
  paintPackingFlour,
  SACK_FOOT,
  SPILL,
  spillPatch,
} from '../../textures/packingFlourPaint';
import { FILL_HOOD } from '../machines/flouryFillHead';
import { getPackerSackPosition, PACKER_STATION_SHIFT_Z } from '../machines/machineFinishGeometry';
import { sackBreath, sampleBreath } from '../machines/sackBreath';
import { flourOn } from '../../utils/flourOn';
import { createPackingFlourGeometry, packingFlourPieces } from './packingFlourGeometry';

const strengthIn = (data: Uint8Array, u: number, v: number) =>
  data[
    (Math.round(v * FLOUR_SHEET.height) * FLOUR_SHEET.width + Math.round(u * FLOUR_SHEET.width)) *
      4 +
      3
  ] / 255;

describe('flour on the packing floor', () => {
  it('lies flat on the hall floor, the pad and the mats, never on a ledge', () => {
    const position = createPackingFlourGeometry().getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      expect(position.getY(i)).toBeGreaterThan(0.003);
      expect(position.getY(i)).toBeLessThan(0.2);
      expect(position.getZ(i)).toBeLessThan(-4.5);
      expect(Math.abs(position.getX(i))).toBeLessThan(17);
    }
    expect(packingFlourPieces().length).toBeLessThan(90);
  });

  it('leaves its gap where the sack stands, from one end of its stroke to the other', () => {
    const face = (PACKER_BASE_PLATE_SCALE[2] * PROCESS_MACHINE_INSTALL_SCALE.packer) / 2;
    const at = (cycle: number) =>
      getPackerSackPosition([0, 0, 0], cycle, PACKER_STATION_SHIFT_Z)[2] - face;
    expect(at(0)).toBeCloseTo(SACK_FOOT.z, 2);
    expect(at(1) - at(0)).toBeCloseTo(SACK_FOOT.slide, 6);
  });

  it('is painted the same twice, thick at the packer and gone at every edge of its patch', () => {
    const sheet = paintPackingFlour(false);
    const again = paintPackingFlour(false);
    expect(again.every((value, i) => value === sheet[i])).toBe(true);
    SITE_LAYOUT.machines.packers.forEach((_, i) => {
      const { u0, v0, u1, v1 } = spillPatch(i);
      let near = 0;
      for (let n = 0; n <= 40; n++) {
        const t = 0.02 + (0.96 * n) / 40;
        const u = u0 + (u1 - u0) * t;
        near = Math.max(near, strengthIn(sheet, u, v0 + (v1 - v0) * (0.5 / SPILL.depth)));
        // A cut edge would show as a line on the floor.
        expect(strengthIn(sheet, u, v1 - 0.004)).toBeLessThan(0.06);
        for (const side of [u0 + 0.003, u1 - 0.003])
          expect(strengthIn(sheet, side, v0 + (v1 - v0) * t)).toBeLessThan(0.06);
      }
      expect(near, `packer ${i}`).toBeGreaterThan(0.6);
    });
  }, 40_000);

  it('puts one coat on a shape: never lighter than flour, and clean where it is not laid', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.setAttribute(
      'color',
      new THREE.BufferAttribute(
        new Float32Array(box.getAttribute('position').count * 3).fill(0.2),
        3
      )
    );
    const colour = box.getAttribute('color');
    flourOn(box, (_x, y) => (y > 0 ? 1 : 0));
    // Whoever holds the garment's own colours still holds them.
    expect(box.getAttribute('color')).toBe(colour);
    for (let i = 0; i < colour.count; i++)
      expect(colour.getX(i) > 0.5).toBe(box.getAttribute('position').getY(i) > 0);
  });

  it('breathes a small puff that is drawn into the hood and gone within a second', () => {
    const source = sackBreath(3);
    Object.assign(source, { y: 0, toY: 0.2, strength: 1 });
    const puff = { x: 0, y: 0, z: 0, size: 0, alpha: 0, age: 0, turn: 0, shape: 0, alive: false };
    let most = 0;
    for (let t = 0; t < 1.6; t += 0.05) {
      source.since = t;
      let seen = 0;
      for (let i = 0; i < source.style.puffs; i++) {
        sampleBreath(source, i, puff);
        if (!puff.alive) continue;
        seen++;
        expect(Math.hypot(puff.x, puff.z)).toBeLessThan(0.36);
        // In the end it is under the hood, close to nothing.
        if (puff.age > 0.95) expect(puff.alpha).toBeLessThan(0.08);
      }
      most = Math.max(most, seen);
      if (t > 1.3) expect(seen).toBe(0);
    }
    expect(most).toBeGreaterThan(6);
    expect(FILL_HOOD).toBeDefined();
  });
});
