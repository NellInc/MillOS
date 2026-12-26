import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { addHutWindows, createHutGlass, HUT_WINDOW } from './hutWindowCraft';
import {
  BALER,
  balerRamHeight,
  createBalerRamGeometry,
  createYardCompactorGeometry,
  foldedCarton,
} from './yardCompactorCraft';

const box = (g: THREE.BufferGeometry) => new THREE.Box3().setFromObject(new THREE.Mesh(g));
const triangles = (g: THREE.BufferGeometry) =>
  (g.index ? g.index.count : g.getAttribute('position').count) / 3;

describe('yard baler (art B10)', () => {
  it('stands on the ground, taller than a person and cheap to draw', () => {
    const body = createYardCompactorGeometry();
    const size = box(body);
    // Its pad is bedded in the ground.
    expect(size.min.y).toBeGreaterThan(-0.2);
    expect(size.min.y).toBeLessThan(0.02);
    expect(size.max.y).toBeGreaterThan(2.4);
    expect(size.max.y).toBeLessThan(3.4);
    // With the pad, its bollards and the cage of flat boxes.
    expect(triangles(body) + triangles(createBalerRamGeometry())).toBeLessThan(6000);
  });

  it('presses down and comes back without a jump, never into the load', () => {
    const plate = box(createBalerRamGeometry()).min.y;
    let before = balerRamHeight(0);
    for (let t = 0.05; t <= 32; t += 0.05) {
      const now = balerRamHeight(t);
      expect(Math.abs(now - before)).toBeLessThan(0.02);
      expect(now + plate).toBeGreaterThan(BALER.load);
      expect(now).toBeLessThanOrEqual(BALER.ram.top);
      before = now;
    }
    expect(balerRamHeight(16)).toBeCloseTo(balerRamHeight(0), 9);
    expect(balerRamHeight(4.4)).toBeCloseTo(BALER.ram.bottom, 6);
    expect(balerRamHeight(12)).toBe(BALER.ram.top);
  });

  it('gives a flattened carton two walls and four flaps', () => {
    const g = new PlotGeometry();
    foldedCarton(g, [0.6, 0.9], '#a87d4e', 3, (part) => part);
    const carton = g.finish({ keepIndices: true });
    expect(triangles(carton)).toBe(6 * 12);
    const size = box(carton);
    expect(size.min.y).toBeGreaterThan(-0.02);
    expect(size.max.y).toBeGreaterThan(0.025);
    expect(size.max.y).toBeLessThan(0.16);
  });
});

describe('hut windows (art B10)', () => {
  it('sets each pane inside its frame, in front of the wall and behind the frame', () => {
    const g = new PlotGeometry();
    addHutWindows(g);
    const walls = g.finish({ keepIndices: true });
    const glass = createHutGlass();
    const pane = box(glass);
    expect(triangles(glass)).toBe(4);
    expect(pane.min.z).toBeCloseTo(HUT_WINDOW.glass, 6);
    // A ray at each pane's middle meets the glass before anything opaque.
    const mesh = new THREE.Mesh(walls, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    for (const x of HUT_WINDOW.x) {
      const eye = new THREE.Vector3(x - 0.3, 1.5, 6);
      const hit = new THREE.Raycaster(eye, new THREE.Vector3(0, 0, -1)).intersectObject(mesh)[0];
      expect(hit.point.z).toBeLessThan(HUT_WINDOW.glass);
      expect(hit.point.z).toBeGreaterThan(HUT_WINDOW.glass - 0.02);
    }
  });
});
