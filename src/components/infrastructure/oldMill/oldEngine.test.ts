import { expect, it, vi } from 'vitest';

// Layout is read once, as the page loads, so the switches go in the address first.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=B20,B25'));

import * as THREE from 'three';
import {
  FLYWHEEL,
  FLYWHEEL_RAIL,
  LINE_SHAFT,
  OLD_ENGINE_ON,
} from '../../../constants/oldMillLayout';
import { ENGINE, enginePose } from './engineMotion';
import { Ironwork } from './ironwork';
import {
  addEngineLagging,
  addOldEngine,
  buildConnectingRod,
  buildCrosshead,
  buildGovernor,
} from './oldEngineGeometry';
import { buildFlywheel } from './oldMachineryGeometry';
// The old mill's own rules on the hall's floor, asked again with the engine and its longer rail.
import './oldMillFloor.test';

const pose = () => ({ pinX: 0, pinY: 0, slope: 0, crosshead: 0 });
const turns = Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2);
const still = () => {
  const g = new Ironwork(true);
  addOldEngine(g);
  addEngineLagging(g);
  return g.finish({ keepIndices: true });
};

it('is on, so that the rest of this file means something', () => {
  expect(OLD_ENGINE_ON).toBe(true);
  expect(FLYWHEEL_RAIL.maxZ).toBe(18.5);
});

it('keeps the rod on the wheel’s own pin all the way round, and never stretches it', () => {
  // The pin as it is drawn: what stands furthest south on the wheel, away from its middle.
  const wheel = buildFlywheel().getAttribute('position');
  const pin = new THREE.Vector3();
  let south = -Infinity;
  for (let i = 0; i < wheel.count; i++) south = Math.max(south, wheel.getZ(i));
  let n = 0;
  for (let i = 0; i < wheel.count; i++)
    if (wheel.getZ(i) > south - 1e-4) {
      pin.add(new THREE.Vector3().fromBufferAttribute(wheel, i));
      n++;
    }
  pin.divideScalar(n);
  expect(Math.hypot(pin.x, pin.y)).toBeCloseTo(ENGINE.throw, 1);
  for (const angle of turns) {
    const at = enginePose(angle, pose());
    const drawn = pin.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), -angle);
    expect(Math.hypot(drawn.x - at.pinX, drawn.y - at.pinY), `${angle}`).toBeLessThan(0.03);
    expect(Math.hypot(at.crosshead - at.pinX, at.pinY)).toBeCloseTo(ENGINE.rod, 9);
    // The rod's far end, turned by its slope, lands on the crosshead's pin.
    expect(at.pinX + ENGINE.rod * Math.cos(at.slope)).toBeCloseTo(at.crosshead, 9);
    expect(at.pinY + ENGINE.rod * Math.sin(at.slope)).toBeCloseTo(0, 9);
  }
});

it('keeps the crosshead on its bars and the piston rod in its cylinder', () => {
  const { guides, crosshead, gland, cylinder } = ENGINE;
  const slide = buildCrosshead();
  slide.computeBoundingBox();
  for (const angle of turns) {
    const { crosshead: u } = enginePose(angle, pose());
    expect(u - crosshead.half).toBeGreaterThanOrEqual(guides.from);
    expect(u + crosshead.half).toBeLessThanOrEqual(guides.to);
    const end = u + slide.boundingBox!.max.x;
    expect(end).toBeGreaterThan(gland);
    expect(end).toBeLessThan(cylinder.to + 0.06);
  }
});

it('stands inside its rail, clear of the wheel and of the iron column', () => {
  const g = still();
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    expect(x).toBeLessThan(FLYWHEEL_RAIL.maxX - 0.1);
    expect(z).toBeLessThan(FLYWHEEL_RAIL.maxZ - 0.1);
    // South of the rim, but for the small pulley on the shaft.
    if (Math.hypot(x - FLYWHEEL.x, y - FLYWHEEL.y) > 0.2)
      expect(z).toBeGreaterThan(FLYWHEEL.z + 0.2);
    expect(Math.hypot(x - LINE_SHAFT.columnX, z - LINE_SHAFT.columns[1])).toBeGreaterThan(0.24);
  }
});

it('costs no more than one small machine', () => {
  const size = (g: THREE.BufferGeometry) => g.index!.count / 3;
  const moving = [buildConnectingRod(), buildCrosshead(), buildGovernor()];
  expect(size(still()) + moving.reduce((n, g) => n + size(g), 0)).toBeLessThan(5500);
  const far = new Ironwork(false);
  addOldEngine(far);
  addEngineLagging(far);
  expect(size(far.finish({ keepIndices: true })) + size(buildConnectingRod(false))).toBeLessThan(
    1700
  );
});
