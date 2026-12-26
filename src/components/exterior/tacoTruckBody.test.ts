/**
 * "La Molinita" rebuilt (art entry D17): an open hatch on a real room, a face,
 * seats behind the glass, and every part it kept still joined to it.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TACO_TRUCK_SOLIDS } from '../../constants/tacoTruckSite';
import { RAILWAY_STATION } from '../../constants/railwayLayout';
import { artOn } from '../../runtime/artSwitches';
import { WALKING_OBSTACLES } from '../../utils/walkingObstacles';
import {
  TACO_AWNING,
  TACO_HATCH,
  TACO_KITCHEN,
  TACO_SIGN_RAISE,
  TACO_TRUCK,
  tacoTruckBody,
  tacoTruckFar,
  tacoTruckKitchen,
} from './tacoTruckBody';
import {
  TACO_BOARD,
  TACO_BOARD_POSTS_Z,
  TACO_FESTOON,
  TACO_MENU_BOARD,
  TACO_VALANCE,
} from './tacoTruckSignLayout';

const both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const front = new THREE.MeshBasicMaterial();
const mesh = (g: THREE.BufferGeometry, m = both) => new THREE.Mesh(g, m);
const ray = (from: readonly number[], to: readonly number[]) => {
  const a = new THREE.Vector3(...from);
  const way = new THREE.Vector3(...to).sub(a);
  return new THREE.Raycaster(a, way.clone().normalize(), 0, way.length());
};

describe('the hatch and the kitchen', () => {
  const eye = [-4.4, 1.62, -0.5] as const;
  const { paint, matt, glass } = tacoTruckBody();

  it('is open: a look from the queue lands on the kitchen, over counter, hob and tiles', () => {
    const kitchen = mesh(tacoTruckKitchen(), front);
    for (const target of [
      [1.2, 1.62, -1.2],
      [1.2, 1.7, 0.4],
      [1.2, 1.9, 0.1],
      [1.0, 1.56, -0.9],
    ]) {
      const look = ray(eye, [target[0] + 0.2, target[1], target[2]]);
      const seen = look.intersectObject(kitchen)[0];
      expect(seen, `${target}`).toBeDefined();
      const shut = look
        .intersectObjects([mesh(paint), mesh(matt), mesh(glass)])
        .filter(({ distance }) => distance < seen.distance);
      expect(shut, `${target}`).toEqual([]);
    }
  });

  it('is lit: the wall behind the range is far brighter than the wheel well', () => {
    const g = tacoTruckKitchen();
    const p = g.getAttribute('position');
    const c = g.getAttribute('color');
    let wall = 0;
    let count = 0;
    for (let i = 0; i < p.count; i += 1)
      if (p.getX(i) > 1.25 && p.getY(i) > 1.55 && p.getY(i) < 2.4) {
        wall += c.getX(i);
        count += 1;
      }
    expect(count).toBeGreaterThan(400);
    expect(wall / count).toBeGreaterThan(0.35);
  });

  it('has room for somebody to stand and serve', () => {
    const { serve, floorY, ceilingY, aisle, prepY } = TACO_KITCHEN;
    expect(ceilingY - floorY).toBeGreaterThan(2);
    expect(serve[1]).toBe(floorY);
    expect(serve[0] - 0.25).toBeGreaterThan(aisle.minX);
    expect(serve[0] + 0.25).toBeLessThan(aisle.maxX);
    expect(serve[2]).toBeGreaterThan(TACO_HATCH.minZ);
    expect(serve[2]).toBeLessThan(TACO_HATCH.maxZ);
    expect(prepY).toBeGreaterThan(TACO_HATCH.minY);
    // Eyes a grown person has are below the hatch's top.
    expect(floorY + 1.62).toBeLessThan(TACO_HATCH.maxY);
    // Nothing solid stands where they do.
    const kitchen = mesh(tacoTruckKitchen());
    for (const [dx, dz] of [
      [0.25, 0],
      [-0.25, 0],
      [0, 0.25],
      [0, -0.25],
    ])
      for (const y of [0.9, 1.4, 1.9])
        expect(
          ray([serve[0], y, serve[2]], [serve[0] + dx, y, serve[2] + dz]).intersectObject(kitchen)
        ).toEqual([]);
  });

  it('keeps the kitchen inside the body', () => {
    const g = tacoTruckKitchen();
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    expect(min.x).toBeGreaterThan(-TACO_TRUCK.halfWidth);
    expect(max.x).toBeLessThan(TACO_TRUCK.halfWidth);
    expect(min.z).toBeGreaterThan(TACO_TRUCK.back);
    expect(max.z).toBeLessThan(TACO_TRUCK.front);
    expect(max.y).toBeLessThan(TACO_TRUCK.roof);
  });
});

describe('the cab', () => {
  const { paint, matt, glass } = tacoTruckBody();
  it('shows a seat through its windscreen on each side', () => {
    for (const x of [-0.52, 0.52]) {
      const look = ray([x, 1.8, 7], [x, 1.86, 2.5]);
      const pane = look.intersectObject(mesh(glass))[0];
      expect(pane).toBeDefined();
      const next = look.intersectObjects([mesh(paint), mesh(matt)])[0];
      expect(next.object.uuid).toBeDefined();
      expect(next.distance).toBeGreaterThan(pane.distance);
      expect(next.point.z).toBeGreaterThan(2.5);
      expect(next.point.z).toBeLessThan(3.2);
    }
  });

  it('stands on round wheels, all four on the ground', () => {
    const p = matt.getAttribute('position');
    const { frontAxleZ, rearAxleZ, track, wheelRadius } = TACO_TRUCK;
    for (const z of [frontAxleZ, rearAxleZ])
      for (const side of [-1, 1]) {
        let round = 0;
        let lowest = Infinity;
        for (let i = 0; i < p.count; i += 1) {
          if (Math.abs(p.getX(i) - side * track) > 0.16) continue;
          const r = Math.hypot(p.getY(i) - wheelRadius, p.getZ(i) - z);
          if (Math.abs(r - wheelRadius) > 0.003) continue;
          round += 1;
          lowest = Math.min(lowest, p.getY(i));
        }
        expect(round).toBeGreaterThan(50);
        expect(Math.abs(lowest)).toBeLessThan(0.006);
      }
  });
});

describe('what the truck kept', () => {
  it('stands the raised roof board on the roof', () => {
    const roof = mesh(tacoTruckBody().paint);
    for (const z of TACO_BOARD_POSTS_Z) {
      // Each post's foot, 0.27 m under the board, is down inside its shoe.
      const x = TACO_BOARD.x - 0.03;
      const shoe = ray([x, 2.9, z + 0.04], [x, 2.4, z + 0.04]).intersectObject(roof)[0];
      expect(shoe).toBeDefined();
      expect(shoe.point.y).toBeGreaterThan(TACO_BOARD.bottomY - 0.27 + TACO_SIGN_RAISE);
      expect(shoe.point.y).toBeLessThan(TACO_BOARD.bottomY + TACO_SIGN_RAISE);
    }
  });

  it('hangs the raised valance from the awning’s bar, clear of heads', () => {
    const [x, y] = TACO_VALANCE.centre;
    const top = y + TACO_VALANCE.size[1] / 2 + TACO_SIGN_RAISE;
    expect(TACO_AWNING.barX).toBe(x);
    expect(TACO_AWNING.barY - top).toBeGreaterThan(0);
    expect(TACO_AWNING.barY - top).toBeLessThan(0.05);
    expect(TACO_FESTOON.bulbY + TACO_SIGN_RAISE).toBeGreaterThan(1.8);
  });

  it('leaves the A-frame menu on the ground, out of the solids', () => {
    const [x, y, z] = RAILWAY_STATION.foodTruck.position;
    expect(y).toBe(0);
    const [mx, , mz] = TACO_MENU_BOARD.position;
    for (const s of TACO_TRUCK_SOLIDS)
      expect(x + mx > s.minX && x + mx < s.maxX && z + mz > s.minZ && z + mz < s.maxZ).toBe(false);
  });

  it('changes nothing underfoot while D17 is off', () => {
    if (artOn('D17')) return;
    expect(WALKING_OBSTACLES.some(({ id }) => id.startsWith('taco-truck'))).toBe(false);
  });
});

describe('its shapes', () => {
  it('are finite, coloured and few from across the street', () => {
    const { paint, matt, glass } = tacoTruckBody();
    const far = tacoTruckFar();
    for (const g of [paint, matt, glass, tacoTruckKitchen(), far.paint, far.glow]) {
      const p = g.getAttribute('position');
      expect((p.array as Float32Array).every(Number.isFinite)).toBe(true);
      expect(p.count).toBeLessThanOrEqual(32767);
      expect(g.getAttribute('color')).toBeDefined();
    }
    expect((far.paint.index!.count + far.glow.index!.count) / 3).toBeLessThan(2600);
  });
});
