import { vi, describe, expect, it } from 'vitest';
// The square's joined fronts with their shops kept to hours, and the garden they plant in.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=F2,C15,E3,finShops'));
import * as THREE from 'three';
import { getMillSackGeometry } from '../../../utils/millSack';
import { MARK_STRIDE } from '../../garden/plantMarks';
import { PotPlants } from '../../garden/potPlants';
import { BASKETS_HOLD_BREAD, basketOfLoaves } from '../basketLoaves';
import { BAKER_SACKS, MARKET_SACKS, sackAtRest } from '../sackPoses';
import { BAY, plantBays } from './bayTrees';
import { HouseMesh } from './houseMesh';
import { stockedWalls } from './realShelves';
import { lightShopRoom, shopLampsAt } from './shopHours';
import { squareHouse } from './squareHouses';
import { SQUARE_HOUSES, SQUARE_PASSAGE, type SquareHouseId } from './squarePlan';
import { squareFrontTriangles } from './SquareFronts';
import { hangWashing } from './washingDay';

describe('the shops of the square (finShops)', () => {
  it('has its lamps on in opening hours and out ten minutes after closing', () => {
    expect([8, 12, 17.9].map(shopLampsAt)).toEqual([1, 1, 1]);
    expect([18.25, 22, 0, 3, 6].map(shopLampsAt)).toEqual([0, 0, 0, 0, 0]);
    expect(shopLampsAt(18.13)).toBeGreaterThan(0);
    expect(shopLampsAt(18.13)).toBeLessThan(1);
  });

  it.each(['baker', 'post', 'butcher', 'provisions'] as SquareHouseId[])(
    'darkens the shop of the %s and not the flat above it',
    (id) => {
      const place = new THREE.Matrix4();
      const house = squareHouse(id);
      const g = lightShopRoom(house.print.finish(place)!, place, house.shop);
      const { position, shopLit } = g.attributes;
      let top = 0,
        flats = 0,
        bright = 0;
      for (let i = 0; i < position.count; i++) {
        if (shopLit.getZ(i) > 0) {
          top = Math.max(top, position.getY(i));
          bright = Math.max(bright, shopLit.getX(i));
        } else if (position.getY(i) > 3.6) flats++;
      }
      expect(top).toBeGreaterThan(2.4);
      expect(top).toBeLessThan(3.5);
      expect(flats).toBeGreaterThanOrEqual(12);
      expect(bright).toBeLessThanOrEqual(1.7);
      expect(g.getAttribute('mark')).toBeUndefined();
    }
  );

  it('keeps the way under the post office clear between its folded gates', () => {
    const { trim, print, brick } = squareHouse('post');
    let gates = 0;
    for (const layer of [trim, print, brick]) {
      const at = layer.finish(new THREE.Matrix4())!.getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        const [x, y, z] = [at.getX(i) - SQUARE_PASSAGE.x, at.getY(i), at.getZ(i)];
        if (z > -0.3 || z < -SQUARE_HOUSES.post.depth || y > 1.72 || y < 0.02) continue;
        expect(Math.abs(x), `${x}, ${y}, ${z}`).toBeGreaterThanOrEqual(1.2 - 1e-6);
        if (Math.abs(x) < 1.255 && layer === trim) gates++;
      }
    }
    expect(gates).toBeGreaterThan(0);
  });

  it.each(['baker', 'provisions'] as const)(
    'stands goods on the shelves of the %s and leaves the way to the back clear',
    (shop) => {
      const m = new HouseMesh();
      const room = { x0: -2.38, x1: 2.38, top: 2.6, back: -2.6, front: -0.04, door: -1.71 };
      stockedWalls(m, shop, { ...room, lobby: 1.05 });
      expect(m.triangles).toBeGreaterThan(3_000);
      // Loaves with crusts and cuts (endSquare).
      expect(m.triangles).toBeLessThan(7_500);
      const at = m.finish(new THREE.Matrix4())!.getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
        expect(x).toBeGreaterThanOrEqual(-2.38 - 1e-6);
        // Nothing but the wall itself in the doorway, nor where the front door swings.
        if (y > 0.11 && y < 2.1 && z > -2.59) expect(Math.abs(x + 1.71)).toBeGreaterThan(0.455);
        if (z > -1.1 && x < 0) expect(x).toBeLessThan(-2.33);
      }
    }
  );

  it('stays near the triangles the fronts had', () => {
    // The goods and the laid stones of endSquare are 13,500 of these.
    expect(squareFrontTriangles()).toBeLessThan(112_000);
  });

  it('rests every sack on a side or an edge, never on a point', () => {
    const corners = getMillSackGeometry('strong').getAttribute('position');
    const p = new THREE.Vector3();
    for (const sack of [...MARKET_SACKS, ...BAKER_SACKS]) {
      const place = sackAtRest(sack);
      const box = new THREE.Box3();
      const floor = sack.on ?? 0;
      for (let i = 0; i < corners.count; i++) {
        p.fromBufferAttribute(corners, i).applyMatrix4(place);
        expect(p.y).toBeGreaterThanOrEqual(floor - 1e-6);
        if (p.y < floor + 0.012) box.expandByPoint(p);
      }
      expect(Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z)).toBeGreaterThan(0.15);
    }
  });

  it('hangs washing with no straight lower edge and fills the baskets with bread', () => {
    const line = new HouseMesh();
    hangWashing(line, [0, 2, 0], [3.2, 2, 0], ['#ffffff', '#88aacc', '#eeeeee', '#cc8899']);
    const at = line.finish(new THREE.Matrix4())!.getAttribute('position');
    const heights = new Set<string>();
    for (let i = 0; i < at.count; i++) {
      expect(at.getY(i)).toBeLessThan(2.06);
      if (at.getX(i) < 0.9 && at.getY(i) < 1.35) heights.add(at.getY(i).toFixed(3));
    }
    expect(heights.size).toBeGreaterThan(4);
    expect(BASKETS_HOLD_BREAD).toBe(true);
    const bread: THREE.BufferGeometry[] = [];
    basketOfLoaves({ add: (g) => bread.push(g) }, 0, 0.4, 0, 0.2);
    for (const g of bread) {
      g.computeBoundingBox();
      expect(g.boundingBox!.min.y).toBeGreaterThan(0.3);
      expect(Math.max(g.boundingBox!.max.x, g.boundingBox!.max.z)).toBeLessThan(0.24);
    }
  });

  it('grows the bays round their stems', () => {
    const plants = new PotPlants();
    plantBays(plants, [[2.36, 0.5, 0]], new THREE.Matrix4());
    const marks = plants.pack();
    expect(marks.length / MARK_STRIDE).toBe(22);
    for (let m = 0; m < marks.length; m += MARK_STRIDE) {
      const out = Math.hypot(marks[m + 2] - 2.36, marks[m + 4] - 0.5);
      expect(out + marks[m + 5]).toBeLessThan(BAY.round * 1.1);
      expect(marks[m + 3]).toBeGreaterThan(BAY.earth);
    }
  });
});
