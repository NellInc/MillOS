import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() =>
  window.history.replaceState(
    null,
    '',
    '/?terms=none,E1,E5,E8,E8boat,G5,G6,C11,finWater,endYard,endWater'
  )
);

import { CANAL_OUTLET_WALLS } from '../../constants/canalOutletWalls';
import { createCanalCargo, sampleCanalCargo, TRAY } from '../../simulation/canalWork';
import { FALLING_WHITE_GLSL } from '../../shaders/fallingWhite';
import { CANAL_LAMPS, LAKE_LAMPS } from '../../shaders/lampTrail';
import { RIVER_MIRROR_GLSL } from '../../shaders/riverMirror';
import { WEIR_FROTH_GLSL } from '../../shaders/weirFroth';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { walkingObstacleBlocks } from '../../utils/walkingObstacles';
import { CANAL_OUTLET, createOutletStoneGeometry } from './canalOutletGeometry';
import { createCargoSheets } from './cargoSheets';
import { createLakeDragonflyContacts, createLakeDragonflyPerches } from './LakeDragonflies';
import { createLakeShoreDetails } from './lakeShoreDetails';
import { ropeAlong, ropesOf } from './mooringRope';
import { createOrganicLakeBankGeometry } from './organicLakeGeometry';
import { stainWaterline } from './waterlineStain';

const finite = (g: THREE.BufferGeometry) =>
  Array.from(g.getAttribute('position').array).every(Number.isFinite);

describe('endWater', () => {
  it('grows whole reeds that the dragonflies can still hold', () => {
    const details = createLakeShoreDetails(createOrganicLakeBankGeometry(19, 14, 21.2, 16.2));
    expect(finite(details.vegetation)).toBe(true);
    const perches = createLakeDragonflyPerches(details.vegetation);
    const contacts = createLakeDragonflyContacts(details.vegetation, perches);
    expect(contacts).toHaveLength(4);
    for (const feet of contacts) for (const foot of feet) expect(foot.length()).toBeLessThan(0.12);
  });

  it('lays rope where a plain ring was, and nothing else', () => {
    const hemp = new THREE.TorusGeometry(0.14, 0.024, 6, 12).rotateX(Math.PI / 2);
    const plain = new THREE.BoxGeometry(1, 1, 1);
    expect(finite(ropeAlong([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)], 0.02))).toBe(true);
    expect(ropesOf([hemp, plain])).toContain(plain);
  });

  it('shuts the way through the walls of the outlet', () => {
    for (const { minX, maxX, minZ, maxZ } of CANAL_OUTLET_WALLS)
      expect(walkingObstacleBlocks((minX + maxX) / 2, (minZ + maxZ) / 2, 0.3)).toBe(true);
  });

  it('gives each lamp to one water, and leaves no number unwritten in a shader', () => {
    expect(CANAL_LAMPS.every(([x]) => x < -100)).toBe(true);
    expect(LAKE_LAMPS.length).toBeGreaterThan(0);
    for (const text of [FALLING_WHITE_GLSL, RIVER_MIRROR_GLSL, WEIR_FROTH_GLSL])
      expect(text).not.toMatch(/NaN|undefined|\$\{/);
  });

  it('covers every load in the rain with one sheet a stack, and none on a dry day', () => {
    const sheets = createCargoSheets(TRAY.count + 1, new THREE.Sphere(new THREE.Vector3(), 9));
    const cargo = sampleCanalCargo(12, createCanalCargo());
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(90, 9, 0);
    camera.updateMatrixWorld(true);
    const boat = new THREE.Matrix4();
    useGameSimulationStore.setState({ weather: 'clear' });
    sheets.follow(cargo, boat, [boat], camera);
    expect(sheets.mesh.visible).toBe(false);
    useGameSimulationStore.setState({ weather: 'rain' });
    sheets.follow(cargo, boat, [boat], camera);
    expect(sheets.mesh.visible).toBe(true);
    const m = new THREE.Matrix4();
    const box = new THREE.Box3();
    sheets.mesh.geometry.computeBoundingBox();
    cargo.trays.forEach((tray, i) => {
      sheets.mesh.getMatrixAt(i, m);
      box.copy(sheets.mesh.geometry.boundingBox!).applyMatrix4(m);
      const lowest = cargo.trays.every(
        (other) => Math.hypot(other.x - tray.x, other.z - tray.z) > 0.1 || other.y <= tray.y
      );
      if (!lowest) expect(m.determinant()).toBe(0);
      else expect(box.max.y - tray.y).toBeCloseTo(0.88, 1);
    });
    sheets.dispose();
    useGameSimulationStore.setState({ weather: 'clear' });
  });

  it('stains the river walls along the water and leaves them whole above it', () => {
    const origin = [CANAL_OUTLET.east, -1.725, CANAL_OUTLET.north] as const;
    const dry = createOutletStoneGeometry(0.8, 5.55, 12, origin, false, true);
    const before = dry.clone();
    const wall = stainWaterline(dry, CANAL_OUTLET.lowerLevel - origin[1], origin);
    expect(finite(wall)).toBe(true);
    expect(wall.index!.count / 3).toBeLessThan(1500);
    const area = (g: THREE.BufferGeometry) => {
      const p = g.getAttribute('position');
      const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
      let sum = 0;
      for (let i = 0; i < g.index!.count; i += 3) {
        [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, g.index!.getX(i + k)));
        sum += b.sub(a).cross(c.sub(a)).length() / 2;
      }
      return sum;
    };
    expect(area(wall)).toBeCloseTo(area(before), 2);
    const green = (low: number, high: number) => {
      const p = wall.getAttribute('position');
      const c = wall.getAttribute('color');
      const found: number[] = [];
      for (let i = 0; i < p.count; i++) {
        const over = p.getY(i) + origin[1] - CANAL_OUTLET.lowerLevel;
        if (over > low && over < high) found.push(c.getY(i) / c.getX(i));
      }
      return found;
    };
    expect(Math.min(...green(0.05, 0.15))).toBeGreaterThan(1.1);
    expect(Math.max(...green(0.59, 1.7))).toBeLessThan(1.1);
  });
});
