import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../runtime/artSwitches', async (real) => ({
  ...(await real<object>()),
  artOn: (id: string) => ['D7', 'D9', 'E16', 'F13'].includes(id),
}));
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { RETAIL_FAR_GEOMETRY, RETAIL_GEOMETRY } from '../scenery/StationRetailDetails';
import { SHOP_BOARDS, SLUSH_TANKS, slushScrewPlace } from '../scenery/shopMachines';
import { CAR_PLANS } from '../yardLife/valleyCars';
import { registration, strokedLetters } from '../yardLife/plateLetters';
import { LAYBY_CARS, lotCars, PARKED_PAINTS, parkedPlace } from './ParkedCars';
import {
  addCopingLantern,
  COPING_LANTERN,
  HEN_BOARDS,
  litterBin,
  oldBench,
  waysideSign,
  weatherBoards,
} from './waysideThings';

const boxOf = (g: THREE.BufferGeometry) =>
  new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);

/** Where a ray from the front first meets a shape. */
function firstHit(g: THREE.BufferGeometry, from: THREE.Vector3Tuple, toward: THREE.Vector3Tuple) {
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  return new THREE.Raycaster(
    new THREE.Vector3(...from),
    new THREE.Vector3(...toward).normalize()
  ).intersectObject(mesh)[0];
}

describe('parked cars (D9)', () => {
  it('parks all four kinds of car in the lot, no two alike, in the bays they were given', () => {
    const bays = Array.from({ length: 6 }, (_, i) => [i * 3.5, 0, Math.PI / 2] as const);
    const cars = lotCars(bays);
    expect(new Set(cars.map((car) => car.kind)).size).toBe(4);
    expect(new Set(cars.map((car) => car.paint)).size).toBe(6);
    expect(new Set([...cars, ...LAYBY_CARS].map((car) => registration(car.seed))).size).toBe(9);
    for (const car of [...cars, ...LAYBY_CARS]) {
      expect(PARKED_PAINTS).toContain(car.paint);
      // The middle of the bodywork, not the rear axle, stands on the given place.
      const middle = new THREE.Vector3(0, 0, CAR_PLANS[car.kind].fit[4]);
      middle.applyMatrix4(parkedPlace(car));
      expect(Math.hypot(middle.x - car.x, middle.z - car.z)).toBeLessThan(1e-6);
    }
  });

  it('has a stroke for every letter it is asked to paint', () => {
    const empty = strokedLetters(' ', 1).getAttribute('position').count;
    const asked = [...LAYBY_CARS.map((car) => registration(car.seed)), 'LITTER', 'FRESH BEANS'];
    for (const { text } of SHOP_BOARDS) asked.push(text);
    for (const letter of new Set(asked.join('').replaceAll(' ', '')))
      expect(strokedLetters(letter, 1).getAttribute('position').count, letter).toBeGreaterThan(
        empty
      );
  });
});

describe('small things by the way (E16)', () => {
  it('leaves a dark gap between every two slats of the bin', () => {
    const bin = litterBin();
    const colours = bin.getAttribute('color');
    let changes = 0;
    let last: boolean | undefined;
    const steps = 720;
    for (let i = 0; i <= steps; i++) {
      const turn = (i / steps) * Math.PI * 2 + 0.01;
      const [s, c] = [Math.sin(turn), Math.cos(turn)];
      const hit = firstHit(bin, [s * 2, 0.3, c * 2], [-s, 0, -c]);
      const pale = colours.getY(hit.face!.a) > 0.15;
      if (last !== undefined && pale !== last) changes++;
      last = pale;
    }
    expect(changes).toBe(40);
  });

  it('stands the sign on two posts with nothing between them below the board', () => {
    const sign = waysideSign();
    // The words are written at z 0.12; nothing of the board may cover them.
    for (const x of [-0.35, 0, 0.35])
      expect(firstHit(sign, [x, 1.3, 2], [0, 0, -1]).point.z).toBeLessThan(0.115);
    expect(firstHit(sign, [0, 0.7, -2], [0, 0, 1])).toBeUndefined();
    for (const side of [-1, 1])
      expect(firstHit(sign, [side * 0.445, 0.7, -2], [0, 0, 1])).toBeDefined();
    // And a wall of boards behind.
    expect(firstHit(sign, [0.06, 1.3, -2], [0, 0, 1]).point.z).toBeLessThan(0.075);
  });

  it('carries the lantern from the coping to the light without a break', () => {
    const g = new PlotGeometry();
    addCopingLantern(g, 0, 1.08, 0, 0);
    const parts = g.parts.map(boxOf).sort((a, b) => a.min.y - b.min.y);
    expect(parts[0].min.y).toBeCloseTo(0, 5);
    let reach = parts[0].max.y;
    for (const part of parts) {
      expect(part.min.y).toBeLessThanOrEqual(reach + 0.002);
      reach = Math.max(reach, part.max.y);
    }
    expect(reach).toBeGreaterThan(1.08 + COPING_LANTERN.high + 0.2);
  });

  it('turns only the wood of the bench grey, and leaves the new bench alone', () => {
    const bench = new THREE.BufferGeometry();
    const uv = [0.05, 0.9, 0.3, 0.95, 0.75, 0.9, 0.2, 0.2];
    const sawnEnd = oldBench(
      new THREE.BufferGeometry().setAttribute(
        'uv',
        new THREE.Float32BufferAttribute([0.75, 0.25], 2)
      )
    ).getAttribute('uv');
    expect([sawnEnd.getX(0), sawnEnd.getY(0)].map((n) => Math.floor(n * 6))).toEqual([3, 5]);
    bench.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    bench.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const moved = Array.from(oldBench(bench).getAttribute('uv').array);
    expect(moved[0]).toBeCloseTo(0.55, 5);
    expect(moved[2]).toBeCloseTo(0.3 + 2 / 6, 5);
    expect(moved.slice(4)).toEqual(Array.from(new Float32Array(uv.slice(4))));
    expect(Array.from(bench.getAttribute('uv').array)).toEqual(Array.from(new Float32Array(uv)));
  });

  it('weathers the hen house boards to brown and keeps their joints', () => {
    const wide = 32;
    const rgba = new Uint8ClampedArray(wide * 32 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      const joint = Math.floor(i / 4 / wide) % 16 < 2;
      rgba.set(joint ? [70, 35, 12, 255] : [196, 118, 48, 255], i);
    }
    weatherBoards(rgba, wide);
    const at = (row: number) => Array.from(rgba.slice(row * wide * 4, row * wide * 4 + 3));
    const [board, joint] = [at(8), at(0)];
    // Brown: red leads blue, but no longer by four to one.
    expect(board[0] / board[2]).toBeGreaterThan(1.1);
    expect(board[0] / board[2]).toBeLessThan(2.1);
    expect(joint[0]).toBeLessThan(board[0] * 0.7);
    expect(HEN_BOARDS.right).toBeLessThan(0.31);
  });
});

describe('the petrol shop (F13)', () => {
  const meet = (geometry: THREE.BufferGeometry, ...ray: [THREE.Vector3Tuple, THREE.Vector3Tuple]) =>
    firstHit(geometry, ...ray)?.point;

  it('stands each machine on the floor where the model stood', () => {
    const { hardware } = RETAIL_GEOMETRY;
    // Slush case, grill case and rack, met from the aisle.
    expect(meet(hardware, [-10.17, 0.55, 0], [0, 0, -1])!.z).toBeCloseTo(-0.25, 1);
    expect(meet(hardware, [-10.42, 0.25, -1.3], [0, 0, -1])!.z).toBeCloseTo(-1.745, 1);
    expect(meet(hardware, [-12, 0.42, -0.35], [1, 0, 0])!.x).toBeCloseTo(-10.297, 1);
    for (const kit of [RETAIL_GEOMETRY, RETAIL_FAR_GEOMETRY])
      expect(kit.hardware.boundingBox!.min.y).toBeGreaterThan(0.07);
  });

  it('keeps each screw of slush inside its tank, clear of the walls and the floor', () => {
    RETAIL_GEOMETRY.glass.computeBoundingBox();
    for (const [i, x] of SLUSH_TANKS.entries()) {
      const [sx, sy, sz] = slushScrewPlace(i as 0 | 1);
      expect(sx).toBe(x);
      const front = meet(RETAIL_GEOMETRY.glass, [x, sy, -1], [0, 0, -1])!;
      expect(front.z).toBeGreaterThan(sz + 0.37);
      const side = meet(RETAIL_GEOMETRY.glass, [x - 0.5, sy, -2], [1, 0, 0])!;
      if (i === 0) expect(x - side.x).toBeGreaterThan(0.121);
      expect(sy - 0.12).toBeGreaterThan(1.0);
    }
  });

  it('opens the rack: covers on three shelves, and light between them', () => {
    const source = readFileSync('src/utils/startupAssetPreload.ts', 'utf8');
    expect(source).toMatch(/stationMagazineRack: 'F13'/);
    const { goods, hardware } = RETAIL_GEOMETRY;
    for (const y of [0.35, 0.67, 0.99])
      for (const x of [-10.736, -10.5, -10.264]) {
        const cover = meet(goods, [x, y, 4], [0, 0, -1])!;
        const behind = meet(hardware, [x, y, 4], [0, 0, -1])!;
        expect(cover.z).toBeGreaterThan(behind.z);
      }
    // From the side, over the lowest magazines, one sees through.
    const through = meet(hardware, [-11.5, 0.47, 3.05], [1, 0, 0]);
    expect(through?.x ?? 0).toBeGreaterThan(-10.2);
  });
});
