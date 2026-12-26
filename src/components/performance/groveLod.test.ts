import { expect, it } from 'vitest';
import { type BufferGeometry, Matrix4, Vector3 } from 'three';
import {
  denseWoodland,
  MAIN_EXTERIOR_TREES,
  PARK_CROWN_LEVELS,
  TREE_FOLIAGE_VARIANTS,
  treeJitterFromPosition,
  WOODLAND_TRUNK_SPACING,
} from '../exterior/ExteriorVegetation';
import { clusterGroves, simplifyGrove } from './groveLod';

it('keeps the planted trees and adds only spaced infill', () => {
  const trees = denseWoodland();
  expect(trees.slice(0, MAIN_EXTERIOR_TREES.length)).toEqual(MAIN_EXTERIOR_TREES);
  const xs = trees.map(({ position }) => new Matrix4().makeTranslation(...position));
  const groups = clusterGroves(xs);
  // Compare the two far representations of the same original planting
  // plus the new infill in the clustered arm. Exclude shadows and boles.
  const triangles = (g: BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;
  const original = MAIN_EXTERIOR_TREES.reduce(
    (count, tree) =>
      count + triangles(PARK_CROWN_LEVELS[treeJitterFromPosition(tree.position).variant].far),
    0
  );
  const clustered = groups.length * triangles(TREE_FOLIAGE_VARIANTS[1]);
  expect(clustered).toBeLessThan(original);
  if (process.env.MILLOS_TREE_COUNTS) {
    process.stdout.write(
      JSON.stringify({
        originalTrees: MAIN_EXTERIOR_TREES.length,
        denseTrees: trees.length,
        groups: groups.length,
        original,
        clustered,
      }) + '\n'
    );
  }
  expect(trees.length).toBeGreaterThan(MAIN_EXTERIOR_TREES.length);
  expect(groups.length).toBeLessThan(trees.length);
  for (let i = MAIN_EXTERIOR_TREES.length; i < trees.length; i++) {
    const [x, , z] = trees[i].position;
    expect(
      trees
        .slice(0, i)
        .every(({ position: [a, , b] }) => Math.hypot(x - a, z - b) >= WOODLAND_TRUNK_SPACING)
    ).toBe(true);
  }
  expect(new Set(groups.flatMap((g) => g.trees)).size).toBe(xs.length);
});

it('fits the proxy to both canopies and keeps its level in the hysteresis band', () => {
  const [group] = clusterGroves([
    new Matrix4().makeTranslation(1, 2, 1),
    new Matrix4().makeTranslation(8, 2, 1),
  ]);
  const centre = new Vector3(0, 5.7, 0).applyMatrix4(group.proxy);
  expect(centre.distanceTo(group.sphere.center)).toBeLessThan(0.00001);
  expect(simplifyGrove(false, 150, 45)).toBe(true);
  expect(simplifyGrove(true, 135, 70)).toBe(true);
  expect(simplifyGrove(false, 135, 70)).toBe(false);
  expect(simplifyGrove(true, 155, 90)).toBe(false);
  expect(simplifyGrove(true, 100, 30)).toBe(false);
});
