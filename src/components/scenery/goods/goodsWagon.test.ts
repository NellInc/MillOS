import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  GOODS_WAGON,
  placeGoodsWagon,
  placeRailwayConsist,
  PLATFORM_EDGE_OFFSET,
  RAILWAY_CONSIST,
  RAILWAY_STATION,
  RAILWAY_TRAIN_LENGTH,
  railwayTrainLength,
  sampleRailwayTrain,
} from '../../../constants/railwayLayout';
import { setVisualTerm } from '../../../runtime/visualTerms';
import { doorAt } from './GoodsWagon';
import { buildVan, buildVanDoor, buildVanInside, VAN, vanSacks } from './vanShapes';

afterEach(() => setVisualTerm('artE8wagon', 0));
const hours = Array.from({ length: 12 }, (_, i) => i * 2);
const place = () => ({ s: 0, x: 0, z: 0, yaw: 0 });

describe('the goods wagon (E8)', () => {
  it('leaves the train as it was while it is off', () => {
    setVisualTerm('artE8wagon', 0);
    for (const hour of hours) {
      const pose = sampleRailwayTrain(hour);
      expect(pose).not.toHaveProperty('goods');
      expect(railwayTrainLength(pose)).toBe(RAILWAY_TRAIN_LENGTH);
    }
  });

  it('runs behind some trains in each direction, and the coaches stop where they did', () => {
    const before = hours.map((hour) => sampleRailwayTrain(hour).headS);
    setVisualTerm('artE8wagon', 1);
    const poses = hours.map((hour) => sampleRailwayTrain(hour));
    expect(poses.map((pose) => pose.headS)).toEqual(before);
    expect(hours.filter((_, i) => poses[i].goods)).toEqual([4, 6, 12, 14, 20, 22]);
    expect(new Set(poses.filter((p) => p.goods).map((p) => p.direction)).size).toBe(2);
    // The same trains tomorrow.
    expect(hours.map((h) => sampleRailwayTrain(h + 24).goods)).toEqual(poses.map((p) => p.goods));
  });

  it('stands buffer to buffer with the last coach, all along the platform', () => {
    setVisualTerm('artE8wagon', 1);
    for (const hour of [12, 14]) {
      const pose = sampleRailwayTrain(hour);
      const coaches = RAILWAY_CONSIST.map(place);
      const wagon = place();
      placeRailwayConsist(pose, coaches);
      placeGoodsWagon(pose, wagon);
      const gap =
        Math.abs(wagon.z - coaches[3].z) - (RAILWAY_CONSIST[3].length + GOODS_WAGON.length) / 2;
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(0.1);
      const { minZ, maxZ } = RAILWAY_STATION.platform1;
      expect(wagon.z - GOODS_WAGON.length / 2).toBeGreaterThan(minZ);
      expect(wagon.z + GOODS_WAGON.length / 2).toBeLessThan(maxZ);
    }
  });

  it('opens its door only while she stands', () => {
    for (let at = -60; at <= 60; at += 0.25)
      if (Math.abs(at) >= 13) expect(doorAt(at, 15), `${at} s`).toBe(0);
    expect(doorAt(0, 15)).toBe(1);
  });

  it('keeps to the loading gauge, door open or shut, and its sacks inside', () => {
    for (const geometry of [buildVan(), buildVanDoor()]) {
      const { min, max } = geometry.boundingBox!;
      expect(Math.max(-min.x, max.x)).toBeLessThan(PLATFORM_EDGE_OFFSET - 0.08);
      expect(max.y).toBeLessThan(3.95);
      expect(Math.max(-min.z, max.z)).toBeLessThanOrEqual(GOODS_WAGON.length / 2 + 0.001);
      expect(min.z - (geometry.name.endsWith('door') ? VAN.slide : 0)).toBeGreaterThan(
        -GOODS_WAGON.length / 2 - 0.001
      );
    }
    const inside = buildVanInside();
    inside.computeBoundingBox();
    expect(inside.boundingBox!.max.x).toBeLessThan(VAN.side);
    const at = new THREE.Vector3();
    for (const sack of vanSacks()) {
      at.setFromMatrixPosition(sack);
      expect(Math.abs(at.x)).toBeLessThan(VAN.side - 0.3);
      expect(Math.abs(at.z)).toBeLessThan(VAN.end - 0.3);
      expect(at.y).toBeGreaterThan(VAN.floor);
    }
  });
});
