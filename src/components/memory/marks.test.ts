import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GATE_POST, pathDistance, PATH_WIDTH } from '../../constants/frontEntrance';
import { PHOTOGRAPHS } from '../../simulation/millMemory';
import { KIND_SIZE } from '../scenery/valleyTrees/placing';
import { walkingObstacleBlocks } from '../../utils/walkingObstacles';
import { GATE_TREE } from './gateTreePlace';
import { buildHarvestChalk, MOST_HARVESTS, MOST_SHIFTS } from './harvestChalk';
import { buildPhotographs, NAILS, printShape, sheetPlace, SHEET } from './photographWall';
import { buildMendedPlates, MOST_PLATES } from './plateShapes';
import { BED_RADIUS, buildWhip, rowanScale, treeHeight, WHIP_DAYS } from './youngTree';

const box = (g: THREE.BufferGeometry) => {
  g.computeBoundingBox();
  return g.boundingBox!;
};

describe('the marks of the past', () => {
  it('hangs only pictures that ship, whole, each on its own piece of the sheet', () => {
    for (const kind of PHOTOGRAPHS) {
      const { file, crop } = NAILS[kind];
      expect(existsSync(join(process.cwd(), 'public/landing/media', file)), file).toBe(true);
      expect(crop[0] + crop[2]).toBeLessThanOrEqual(1);
      expect(crop[1] + crop[3]).toBeLessThanOrEqual(1);
      const at = sheetPlace(kind);
      expect(at.width / at.height).toBeCloseTo(1 / printShape(NAILS[kind]), 1);
      expect(at.x + at.width).toBeLessThanOrEqual(SHEET.width);
      expect(at.y + at.height).toBeLessThanOrEqual(SHEET.height);
    }
  });

  it('hangs none over another, nor over what is on the wall already', () => {
    const hung = PHOTOGRAPHS.filter((kind) => NAILS[kind].wall === 'west').map((kind) => {
      const { min, max } = box(buildPhotographs([kind])!);
      return { id: kind as string, minZ: min.z, maxZ: max.z, minY: min.y, maxY: max.y };
    });
    // The two old prints, the notice board, the clock and the door's open leaf (`facilityGeometry.ts`).
    const there = [
      ['photoWaterMill', -31.15, 1.55, 0.54, 0.42],
      ['photoWagons', -30.25, 1.55, 0.54, 0.42],
      ['noticeBoard', -32.8, 1.55, 1.56, 1.06],
      ['leaf', -29.2, 1.03, 0.95, 2.06],
    ] as const;
    const all = [
      ...hung,
      ...there.map(([id, z, y, w, h]) => ({
        id: id as string,
        minZ: z - w / 2,
        maxZ: z + w / 2,
        minY: y - h / 2,
        maxY: y + h / 2,
      })),
    ];
    for (const a of hung)
      for (const b of all)
        if (a.id !== b.id)
          expect(
            a.maxZ <= b.minZ || b.maxZ <= a.minZ || a.maxY <= b.minY || b.maxY <= a.minY,
            `${a.id} over ${b.id}`
          ).toBe(true);
  });

  it('chalks a stroke for each shift, and keeps to the planks of the door', () => {
    expect(buildHarvestChalk(0, 0)).toBeNull();
    const [four, five] = [buildHarvestChalk(4, 0)!, buildHarvestChalk(5, 0)!];
    expect(five.index!.count).toBeGreaterThan(four.index!.count);
    const { min, max } = box(buildHarvestChalk(MOST_SHIFTS + 9, MOST_HARVESTS + 9)!);
    expect(max.x).toBeLessThan(1.94);
    expect(min.x).toBeGreaterThan(-1.94);
    expect(min.y).toBeGreaterThan(1.05);
    expect(max.y).toBeLessThan(2.85);
    // Proud of the planks (4.373), under the rails (4.409).
    expect(min.z).toBeGreaterThan(4.374);
    expect(max.z).toBeLessThan(4.4);
  });

  it('lets the rowan grow without a jump when it becomes one of the valley’s own', () => {
    for (let days = 0; days < 120; days += 0.25) {
      const step = treeHeight(days + 0.25) - treeHeight(days);
      expect(step, `day ${days}`).toBeGreaterThan(0);
      expect(step, `day ${days}`).toBeLessThan(0.15);
    }
    for (const days of [0, 6, WHIP_DAYS]) {
      const { max } = box(buildWhip(days));
      expect(Math.abs(max.y - treeHeight(days))).toBeLessThan(0.35);
    }
    expect(buildWhip(5, { density: 0, turn: 1 }).index!.count).toBeLessThan(
      buildWhip(5).index!.count
    );
  });

  it('plants it by the gate, clear of the brick path and of everything that stands there', () => {
    const { x, z } = GATE_TREE;
    expect(Math.hypot(x - GATE_POST.x, z - GATE_POST.z)).toBeLessThan(14);
    expect(pathDistance(x, z)).toBeGreaterThan(PATH_WIDTH / 2 + BED_RADIUS + 0.5);
    expect(walkingObstacleBlocks(x, z, BED_RADIUS)).toBe(false);
    // Full grown, its crown stops short of the LAKE arm's point, 0.85 m east of the post.
    const crown = KIND_SIZE.rowan[0] * rowanScale(3650).out;
    expect(Math.hypot(x - 36.65, z - 92.6)).toBeGreaterThan(crown);
  });

  it('marks a machine as often as it was mended, up to three times, and where it stands', () => {
    const one = (times: number, x = 0) =>
      buildMendedPlates([{ id: 'packer-0', position: [x, 0, -12], times }])!;
    expect(box(one(1, 5)).min.x - box(one(1)).min.x).toBeCloseTo(5, 5);
    const size = (g: THREE.BufferGeometry) => g.getAttribute('position').count;
    expect(size(one(2))).toBeGreaterThan(size(one(1)));
    expect(size(one(MOST_PLATES + 4))).toBe(size(one(MOST_PLATES)));
    expect(buildMendedPlates([{ id: 'silo-0', position: [0, 0, 0], times: 2 }])).toBeNull();
  });
});
