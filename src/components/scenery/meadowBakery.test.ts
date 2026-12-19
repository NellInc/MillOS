import * as THREE from 'three';
import { expect, it } from 'vitest';
import { BAKERY, MEADOW_HOME_START } from '../../constants/meadowWay';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { moveWalkingPosition, sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { walkingObstacleAt } from '../../utils/walkingObstacles';
import { meadowRow } from './meadowRow';

const entry = (BAKERY.left + BAKERY.right) / 2;

it.each([64, 128])('rolls to the bakery counter, turns and returns on grid %i', (segments) => {
  const [x, z] = MEADOW_HOME_START;
  const y = sampleWalkingGroundHeight(x, z, segments);
  const p = { x, y: y + SEATED_EYE, z };
  const blocked = (u: number, v: number) => !!walkingObstacleAt(u, v, 0.5);
  const go = (u: number, v: number) => {
    moveWalkingPosition(p, u - p.x, v - p.z, segments, true, SEATED_EYE, blocked, 1.8, true);
    expect(p.x).toBeCloseTo(u);
    expect(p.z).toBeCloseTo(v);
    expect(p.y).toBeCloseTo(y + SEATED_EYE);
  };
  go(x, entry);
  go(-7, entry);
  go(-7, 151);
  expect(walkingObstacleAt(-7, 151, 0.85)).toBeNull();
  go(BAKERY.counter + 0.55, 151);
  expect(walkingObstacleAt(BAKERY.counter, 151)?.id).toBe('meadow-bakery-counter');
  go(-7, 151);
  go(-7, entry);
  go(x, entry);
  go(x, z);
});

it('leaves the rendered doorway clear from castor to standing height', () => {
  const trim = new PlotGeometry();
  const shell = meadowRow(trim);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const meshes = [shell, trim.finish({ keepIndices: true })].map(
    (g) => new THREE.Mesh(g, material)
  );
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(-1, 0, 0), 0, 5);
  try {
    for (const y of [0.06, 0.7, SEATED_EYE, 1.85]) {
      for (const offset of [-0.55, 0, 0.55]) {
        ray.ray.origin.set(-2, y, entry + offset);
        expect(ray.intersectObjects(meshes)).toHaveLength(0);
      }
      ray.ray.origin.set(-2, y, entry + 0.8);
      expect(ray.intersectObjects(meshes).length).toBeGreaterThan(0);
    }
  } finally {
    for (const mesh of meshes) mesh.geometry.dispose();
    material.dispose();
  }
});
