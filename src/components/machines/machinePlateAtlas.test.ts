import { describe, expect, it } from 'vitest';
import { MILL_BANKS_ON } from '../../constants/millBank';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { MachineData, MachineType } from '../../types';
import { DECAL_ATLAS_CELL_COUNT, DECAL_CELL } from './machineDecalAtlas';
import { MACHINE_DECAL_MATERIAL, planMachineDecals, writeDecalUvRects } from './machineDecals';
import { ENGRAVED_GLYPHS, engravedDistance, engravedWidth } from './engravedLettering';
import {
  getMachinePlateAtlas,
  PLATE_ATLAS_H,
  PLATE_ATLAS_W,
  PLATE_CELLS,
  plateRect,
} from './machinePlateAtlas';
import * as THREE from 'three';

const roster = (
  anchors: readonly { readonly id: string }[],
  type: MachineType,
  size: readonly number[]
) => anchors.map((anchor) => ({ ...anchor, type, size: [...size] }) as unknown as MachineData);

const { machines, machineDimensions: sizes } = SITE_LAYOUT;
const placements = planMachineDecals({
  silos: roster(machines.silos, MachineType.SILO, sizes.silo),
  mills: roster(machines.rollerMills, MachineType.ROLLER_MILL, sizes.rollerMill),
  sifters: roster(machines.sifters, MachineType.PLANSIFTER, sizes.sifter),
  packers: roster(machines.packers, MachineType.PACKER, sizes.packer),
});
const NAMES = new Set<number>(
  Object.entries(DECAL_CELL)
    .filter(([key]) => /^(mill1|silo|sifter|packer|pack|line)/i.test(key))
    .map(([, cell]) => cell)
);

describe('machine plates (art B10)', () => {
  it('has a cell for every placard, inside the picture and clear of its neighbours', () => {
    expect(PLATE_CELLS).toHaveLength(DECAL_ATLAS_CELL_COUNT);
    PLATE_CELLS.forEach((a, i) => {
      expect(a.x + a.w).toBeLessThanOrEqual(PLATE_ATLAS_W);
      expect(a.y + a.h).toBeLessThanOrEqual(PLATE_ATLAS_H);
      for (const b of PLATE_CELLS.slice(i + 1)) {
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart, `${JSON.stringify(a)} and ${JSON.stringify(b)}`).toBe(true);
      }
    });
  });

  it('draws every name plate in the shape of the plate it lands on, at 2 mm a texel or finer', () => {
    const named = placements.filter(({ cell }) => NAMES.has(cell));
    // Five silos, three sifters, three packers, and four mills with two plates each;
    // a bank's two boards are solid letters (B11), held by `millNameplates.test.ts`.
    expect(named.length).toBeGreaterThanOrEqual(MILL_BANKS_ON ? 11 : 19);
    for (const { cell, size, machineId } of named) {
      const [width, height] = size;
      const plate = PLATE_CELLS[cell];
      expect(plate.aspect / (width / height), machineId).toBeGreaterThan(0.94);
      expect(plate.aspect / (width / height), machineId).toBeLessThan(1.06);
      if (!machineId.startsWith('silo')) expect(height / plate.h, machineId).toBeLessThan(0.002);
    }
  });

  it('feathers a letter over its edge instead of stepping it', () => {
    const { data } = getMachinePlateAtlas().image;
    const cell = PLATE_CELLS[DECAL_CELL.sifterA];
    const bright = (x: number, y: number) =>
      (data as Uint8Array)[((cell.y + y) * PLATE_ATLAS_W + cell.x + x) * 4];
    // A slanted stroke of the A: each row's edge has to fall on a new part of a texel.
    const shares = new Set<number>();
    for (let y = 40; y < 84; y += 1) {
      for (let x = 200; x < 300; x += 1) {
        const v = bright(x, y);
        if (v > 60 && v < 215) shares.add(Math.round(v / 12));
      }
    }
    expect(shares.size).toBeGreaterThan(8);
  });

  it('has a letter for every name and gives a narrow figure less room', () => {
    for (const letter of 'R.M.SILOFTERPACKLINEALPHABETAGAMMADELTAEPSILON0123450%') {
      expect(ENGRAVED_GLYPHS[letter], letter).toBeDefined();
    }
    expect(engravedWidth('101', 0.2)).toBeLessThan(engravedWidth('104', 0.2));
    expect(engravedDistance('I', 0, 0.5)).toBeCloseTo(0, 5);
  });

  it('is the picture every plate is drawn from, each from its own cell', () => {
    expect(MACHINE_DECAL_MATERIAL.map).toBe(getMachinePlateAtlas());
    const quad = new THREE.PlaneGeometry(1, 1);
    writeDecalUvRects(quad, placements);
    const rects = quad.getAttribute('aDecalUvRect');
    placements.forEach(({ cell }, i) => {
      const written = [rects.getX(i), rects.getY(i), rects.getZ(i), rects.getW(i)];
      expect(written).toEqual(plateRect(cell).map(Math.fround));
    });
  });
});
