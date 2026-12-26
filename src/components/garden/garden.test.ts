import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setVisualTerm } from '../../runtime/visualTerms';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { GARDEN_TIERS, GardenField } from './GardenField';
import { gardenOf, GardenPlot } from './gardenPlot';
import { sheetLevels } from './gardenSheet';
import { MARK_STRIDE, PLANT } from './plantMarks';

type Point = readonly [number, number, number];
const ball = (r: number, at: Point) => new THREE.DodecahedronGeometry(r, 0).translate(...at);

/** A tub with two mounds, a flower and its eye; an apple and a brass knob stand apart from it. */
function tub(plot: PlotGeometry) {
  plot.box([0.8, 0.4, 0.5], [0, 0.2, 0], '#8a5a3c');
  plot.add(ball(0.2, [-0.2, 0.5, 0]), '#4f7a3a');
  plot.add(ball(0.18, [0.2, 0.5, 0]), '#3f6b39');
  plot.add(ball(0.05, [0.2, 0.7, 0.05]), '#d8627c');
  plot.add(ball(0.02, [0.2, 0.74, 0.05]), '#e8c43a');
  plot.add(ball(0.05, [2, 0.8, 0]), '#c43d2b');
  plot.add(ball(0.04, [0, 0.45, 0.24]), '#d4a63a');
  return plot.finish();
}
const kinds = (marks: Float32Array) =>
  Array.from({ length: marks.length / MARK_STRIDE }, (_, i) => marks[i * MARK_STRIDE]);

describe('garden plants with E3 off', () => {
  beforeEach(() => setVisualTerm('artE3', 0));

  it('is the plot it was, to the last number', () => {
    const now = tub(new GardenPlot()),
      before = tub(new PlotGeometry());
    expect(gardenOf(now)).toBeNull();
    for (const name of ['position', 'normal', 'color'])
      expect(now.getAttribute(name).array).toEqual(before.getAttribute(name).array);
  });
});

describe('garden plants with E3 on', () => {
  beforeEach(() => setVisualTerm('artE3', 1));
  afterEach(() => setVisualTerm('artE3', 0));

  it('takes leaves and petals, gives a flower its bunch, and leaves the tub, the apple and the knob', () => {
    const plot = new GardenPlot();
    const marks = gardenOf(tub(plot))!;
    // One head to be seen from far off, and the bunch that is drawn close by (finShops).
    expect(kinds(marks)).toEqual([PLANT.leaf, PLANT.leaf, PLANT.far, ...Array(7).fill(PLANT.near)]);
    expect(plot.parts).toHaveLength(3);
    expect(marks[2]).toBeCloseTo(-0.2);
    // A mound's leaves sit on their soil, a little under the ball's middle (finShops).
    expect(marks[3]).toBeCloseTo(0.461);
  });

  it('draws what stands before the camera, near leaves with a shadow, and nothing behind it', () => {
    const marks = gardenOf(tub(new GardenPlot()))!;
    const field = new GardenField();
    field.plant([
      { place: new THREE.Matrix4(), marks },
      { place: new THREE.Matrix4().makeTranslation(0, 0, 300), marks },
    ]);
    const camera = new THREE.PerspectiveCamera(55, 1.6, 0.5, 300);
    camera.position.set(0, 1.6, 4);
    camera.updateMatrixWorld();
    const shown = () =>
      field.group.children.map((mesh) => (mesh.visible ? (mesh as THREE.InstancedMesh).count : 0));
    expect(field.update(camera, GARDEN_TIERS.medium)).toBe(true);
    expect(shown()).toEqual([2, 0, 7]);
    expect(field.group.children.map((mesh) => mesh.castShadow)).toEqual([true, false, false]);
    expect(field.update(camera, GARDEN_TIERS.medium)).toBe(false);
    camera.rotation.y = Math.PI;
    camera.updateMatrixWorld();
    field.update(camera, GARDEN_TIERS.medium);
    expect(shown()).toEqual([0, 0, 0]);
    field.dispose();
  });

  it('plants the edges of a window that is made wider while the camera stands still', () => {
    const field = new GardenField();
    const bearing = THREE.MathUtils.degToRad(42);
    const place = new THREE.Matrix4().makeTranslation(
      30 * Math.sin(bearing),
      0,
      -30 * Math.cos(bearing)
    );
    field.plant([{ place, marks: gardenOf(tub(new GardenPlot()))! }]);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 300);
    camera.position.set(0, 1.6, 0);
    camera.updateMatrixWorld();
    const leaves = () => (field.group.children[1] as THREE.InstancedMesh).count;
    field.update(camera, GARDEN_TIERS.medium);
    expect(leaves()).toBe(0);
    camera.aspect = 2.4;
    camera.updateProjectionMatrix();
    expect(field.update(camera, GARDEN_TIERS.medium)).toBe(true);
    expect(leaves()).toBe(2);
    expect(field.update(camera, GARDEN_TIERS.medium)).toBe(false);
    field.dispose();
  });
});

describe('the plant sheet', () => {
  it('goes down to a single texel and keeps as much leaf at every size', () => {
    const levels = sheetLevels(0.4);
    const last = levels[levels.length - 1];
    expect([last.width, last.height]).toEqual([1, 1]);
    const cover = ({ data, width }: (typeof levels)[number]) => {
      let hit = 0;
      for (let j = 0; j < width / 4; j++)
        for (let i = 0; i < width / 4; i++) if (data[(j * width + i) * 4 + 3] >= 102) hit++;
      return hit / (width / 4) ** 2;
    };
    for (const level of levels.slice(1, 5))
      expect(Math.abs(cover(level) - cover(levels[0]))).toBeLessThan(0.05);
  });
});
