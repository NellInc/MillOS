import { vi, describe, expect, it } from 'vitest';
// The garden plants with their habits.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=E3,finShops'));
import * as THREE from 'three';
import { VILLAGE_ALLOTMENT_GEOMETRY } from '../scenery/VillageGardens';
import { GARDEN_TIERS, GardenField, plantMatrix } from './GardenField';
import { gardenOf, GardenPlot } from './gardenPlot';
import { WIDEST_HEAD } from './plantHabits';
import { MARK_STRIDE, PLANT } from './plantMarks';

type Point = readonly [number, number, number];
const ball = (r: number, at: Point) => new THREE.DodecahedronGeometry(r, 0).translate(...at);
/** A pot of one green ball with one flower on it. */
function pot(x: number, y = 0.5) {
  const plot = new GardenPlot();
  plot.box([0.4, 0.4, 0.4], [x, y - 0.3, 0], '#8a5a3c');
  plot.add(ball(0.2, [x, y, 0]), '#4f7a3a');
  plot.add(ball(0.06, [x + 0.1, y + 0.18, 0.08]), '#d8627c');
  return gardenOf(plot.finish())!;
}
const each = (marks: Float32Array, kind: number) =>
  Array.from({ length: marks.length / MARK_STRIDE }, (_, i) => i).filter(
    (i) => marks[i * MARK_STRIDE] === kind
  );

describe('how the garden plants carry themselves (finShops)', () => {
  it.each([
    ['a cushion', 0],
    ['a tuft', 1.1],
    ['a pair', 2.2],
    ['one that hangs', 3.3],
  ])('sets a loose bunch on %s, no head over nine centimetres, all on leaves', (_, x) => {
    const marks = pot(x);
    const heads = each(marks, PLANT.near);
    expect(heads.length).toBeGreaterThanOrEqual(3);
    expect(heads.length).toBeLessThanOrEqual(8);
    expect(each(marks, PLANT.far)).toHaveLength(1);
    const at = new THREE.Vector3(),
      m = new THREE.Matrix4();
    for (const i of heads) {
      plantMatrix(marks, i, m, WIDEST_HEAD);
      expect(m.getMaxScaleOnAxis()).toBeLessThanOrEqual(WIDEST_HEAD + 1e-6);
      at.setFromMatrixPosition(m);
      const beyond = Math.min(
        ...each(marks, PLANT.leaf).map((leaf) => {
          const o = leaf * MARK_STRIDE;
          return Math.hypot(
            (at.x - marks[o + 2]) / marks[o + 5],
            (at.y - marks[o + 3]) / marks[o + 6],
            (at.z - marks[o + 4]) / marks[o + 7]
          );
        })
      );
      expect(beyond).toBeLessThan(1.12);
    }
  });

  it('gives pots that stand side by side another outline', () => {
    const outline = (marks: Float32Array) => {
      const box = new THREE.Box3();
      for (const i of each(marks, PLANT.leaf)) {
        const o = i * MARK_STRIDE;
        const [x, y, a, b] = [marks[o + 2], marks[o + 3], marks[o + 5], marks[o + 6]];
        box.expandByPoint(new THREE.Vector3(x - a, y - b, 0));
        box.expandByPoint(new THREE.Vector3(x + a, y + b, 0));
      }
      return (box.max.y - box.min.y) / (box.max.x - box.min.x);
    };
    const shapes = [0, 1.1, 2.2, 3.3].map((x) => outline(pot(x)));
    for (let i = 1; i < shapes.length; i++)
      expect(Math.abs(Math.log(shapes[i] / shapes[i - 1]))).toBeGreaterThan(0.2);
  });

  it('hangs a basket over its rim by no more than thirty centimetres', () => {
    const plot = new GardenPlot();
    for (let i = 0; i < 6; i++)
      plot.add(ball(0.1, [Math.cos(i * 1.05) * 0.2, 2, Math.sin(i * 1.05) * 0.2]), '#4f7a3a');
    const marks = gardenOf(plot.finish())!;
    const lows = each(marks, PLANT.leaf).map(
      (i) => marks[i * MARK_STRIDE + 3] - marks[i * MARK_STRIDE + 6]
    );
    expect(Math.min(...lows)).toBeLessThan(1.85);
    expect(Math.min(...lows)).toBeGreaterThan(1.6);
  });

  it('draws the bunch close by and one head for it further off', () => {
    const marks = pot(0);
    const field = new GardenField();
    field.plant([{ place: new THREE.Matrix4(), marks }]);
    const camera = new THREE.PerspectiveCamera(55, 1.6, 0.5, 300);
    const heads = (z: number) => {
      camera.position.set(0, 1.6, z);
      camera.updateMatrixWorld();
      field.update(camera, GARDEN_TIERS.medium);
      return (field.group.children[2] as THREE.InstancedMesh).count;
    };
    expect(heads(4)).toBe(each(marks, PLANT.near).length);
    expect(heads(20)).toBe(1);
    field.dispose();
  });

  it('plants leeks in the far bed, and leaves two gaps among the cabbages', () => {
    const plot = new THREE.Mesh(VILLAGE_ALLOTMENT_GEOMETRY);
    const ray = new THREE.Raycaster();
    const over = (x: number, z: number) => {
      ray.set(new THREE.Vector3(x, 1.5, z), new THREE.Vector3(0, -1, 0));
      return 1.5 - (ray.intersectObject(plot)[0]?.distance ?? 1.5);
    };
    const bare = Array.from({ length: 16 }, (_, k) =>
      over(-3.875 + (k % 4) * 0.675, 3.65 - 1.02 + Math.floor(k / 4) * 0.68)
    ).filter((y) => y < 0.23);
    expect(bare).toHaveLength(2);
    const { max } = new THREE.Box3().setFromObject(plot);
    expect(max.y).toBeGreaterThan(1);
    let tall = 0;
    const at = VILLAGE_ALLOTMENT_GEOMETRY.getAttribute('position');
    for (let i = 0; i < at.count; i++)
      if (at.getX(i) < -1.5 && Math.abs(at.getZ(i) + 0.35) < 1.3 && at.getY(i) > 0.55) tall++;
    expect(tall).toBeGreaterThan(40);
  });

  it('makes a hollyhock of any flowers up a stalk: smaller to the top, buds, a thin stem', () => {
    const plot = new GardenPlot();
    plot.add(ball(0.2, [0, 0.2, 0]), '#4f7a3a');
    plot.add(new THREE.CylinderGeometry(0.016, 0.023, 0.9, 6).translate(0.1, 0.75, 0), '#3c6e3d');
    for (const [i, colour] of ['#d47088', '#f4f0e4', '#f4f0e4', '#e8d9b0'].entries())
      plot.add(ball(0.056 - i * 0.006, [0.1 + 0.04 * (i % 2 ? 1 : -1), 0.54 + i * 0.2, 0]), colour);
    const geometry = plot.finish();
    // No ball is left over, and what remains is the stem.
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect(max.x - min.x).toBeLessThan(0.017);
    expect(max.y).toBeCloseTo(1.2, 3);
    const marks = gardenOf(geometry)!;
    const up = each(marks, PLANT.near).map((i) => [
      marks[i * MARK_STRIDE + 3],
      marks[i * MARK_STRIDE + 5],
    ]);
    expect(up.length).toBeGreaterThan(8);
    expect(up[up.length - 1][1]).toBeLessThan(0.7 * up[0][1]);
    expect(Math.max(...up.map(([y]) => y))).toBeLessThan(1.12);
    const buds = each(marks, PLANT.leaf).filter((i) => marks[i * MARK_STRIDE + 3] > 1.09);
    expect(buds.length).toBeGreaterThanOrEqual(4);
  });
});
