import { describe, expect, it } from 'vitest';
import { walkingObstacleBlocks } from '../../utils/walkingObstacles';
import {
  buildProcessGallery,
  SIFTER_MEZZANINE_CRAFT_GEOMETRY as equipment,
} from './OptimizedFactoryInfrastructure';
import { hallDressingSolids } from './hallDressingLayout';

import {
  PerspectiveCamera,
  Box3,
  Triangle,
  Vector3,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
} from 'three';
import { GALLERY_DECK_TOP as TOP, clearGallery, walkGallery } from '../../constants/galleryLayout';
import { galleryLift as lift, requestGallery, useLiftPrompt } from '../../stores/galleryLift';
import { sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import { buildLift, positionLiftDoors } from './GalleryLift';

describe('sifting gallery landings', () => {
  it('leaves a 1.30 m clear doorway between posts, including the toe board', () => {
    const rails = buildProcessGallery().rails.filter(
      ({ position: [x, , z], scale: [w, , d] }) =>
        x + w / 2 > 15.35 && x - w / 2 < 16.65 && z - d / 2 < 14.8 && z + d / 2 > 14.5
    );
    expect(rails).toEqual([]);
  });

  it('reserves the whole well from floor traffic and a clear forecourt to turn in', () => {
    const well = hallDressingSolids().find((s) => s.id === 'sifter-gallery-lift');
    expect(well?.onFloor).toBe(true);
    expect(walkingObstacleBlocks(16, 12.8)).toBe(true);
    expect(walkingObstacleBlocks(16, 10, 0.75)).toBe(false);
  });
});

const liftGeometry = buildLift();
function withLift(visit: (camera: PerspectiveCamera) => void) {
  const camera = new PerspectiveCamera(75, 1.5, 0.8, 960);
  lift.installed = true;
  try {
    visit(camera);
  } finally {
    lift.reset();
    lift.installed = false;
    lift.reduced = false;
    lift.drill = false;
  }
}

describe('a through car, in both directions', () => {
  for (const eye of [SEATED_EYE, FIRST_PERSON_EYE_HEIGHT])
    it('keeps both sets of doors interlocked and rolls through at eye ' + eye, () =>
      withLift((camera) => {
        const { leaf } = liftGeometry;
        const doors = new InstancedMesh(leaf, new MeshStandardMaterial(), 8);
        const m = new Matrix4(),
          width = leaf.boundingBox!.max.x;
        camera.position.set(16.96, eye, 10.42);
        for (const up of [true, false]) {
          expect(lift.carry(camera, eye, 0)).toBe(false);
          expect(useLiftPrompt.getState().label).toBe(up ? 'liftUp' : 'liftDown');
          expect(requestGallery()).toBe(true);
          let first = false,
            last = false;
          for (let i = 0; i < 250 && lift.moving; i++) {
            const y = lift.height;
            lift.carry(camera, eye, 0.05);
            if (lift.lower > 0) expect(lift.height).toBe(0);
            if (lift.upper > 0) expect(lift.height).toBe(TOP);
            if (y !== lift.height) {
              expect(lift.lower + lift.upper).toBe(0);
              expect(camera.position.z).toBeCloseTo(12.84);
            }
            expect(camera.position.y).toBeCloseTo(lift.height + eye);
            if (Math.abs(Math.abs(camera.position.z - 12.84) - 1.4) < 0.45) {
              const bottom = camera.position.z < 12.84;
              first ||= bottom === up;
              last ||= bottom !== up;
              positionLiftDoors(doors, lift.height, lift.lower, lift.upper);
              for (const row of [0, 4]) {
                doors.getMatrixAt(row + (bottom ? 1 : 3), m);
                expect(m.elements[12] - width).toBeGreaterThan(0.65);
              }
              expect(camera.position.x).toBeCloseTo(16);
              if (bottom)
                expect(walkingObstacleBlocks(camera.position.x, camera.position.z)).toBe(false);
            }
          }
          expect([first, last, lift.moving, lift.upstairs]).toEqual([true, true, false, up]);
          expect(camera.position.z).toBeCloseTo(up ? 15.78 : 9.9);
          expect(walkingObstacleBlocks(16, 12.84)).toBe(true);
        }
        expect(sampleWalkingGroundHeight(16, 15.78, 64)).toBe(0);
        lift.reset();
        expect(camera.near).toBe(0.8);
      })
    );

  it('closes on exit at every phase, restores projection and rejects stale, driving and drill calls', () =>
    withLift((camera) => {
      for (const elapsed of [0.4, 1.2, 3.5, 5.2, 8.8, 10.5, 11.6, 12.2]) {
        camera.position.set(16, 1.2, 10);
        lift.carry(camera, 1.2, 0, true);
        expect(requestGallery()).toBe(false);
        lift.carry(camera, 1.2, 0);
        camera.position.x = 12;
        expect(requestGallery()).toBe(false);
        camera.position.x = 16;
        lift.drill = true;
        expect(requestGallery()).toBe(false);
        lift.drill = false;
        expect(requestGallery()).toBe(true);
        for (let i = 0; i < elapsed * 10; i++) lift.carry(camera, 1.2, 0.1);
        const held = camera.position.clone();
        lift.carry(camera, 1.2, 0);
        expect(camera.position.equals(held)).toBe(true);
        lift.reset();
        expect(camera.near).toBe(0.8);
        expect([lift.upstairs, lift.moving, lift.lower, lift.upper, lift.height]).toEqual([
          false,
          false,
          0,
          0,
          0,
        ]);
        expect(useLiftPrompt.getState().label).toBeNull();
        expect(requestGallery()).toBe(false);
      }
    }));

  it('can inspect with reduced motion, stop at the rail, and return after a drill', () =>
    withLift((camera) => {
      camera.position.set(16, 1.7, 10);
      lift.reduced = true;
      lift.carry(camera, 1.7, 0);
      requestGallery();
      lift.carry(camera, 1.7, 0.01);
      expect(lift.upstairs).toBe(true);
      lift.walk(camera, 0, 1, false, 5);
      expect(camera.position.z).toBeGreaterThan(15.3);
      lift.drill = true;
      lift.carry(camera, 1.7, 0);
      expect(useLiftPrompt.getState().label).toBe('liftHeld');
      lift.drill = false;
      expect(requestGallery()).toBe(true);
      lift.carry(camera, 1.7, 0.01);
      expect(camera.position.y).toBe(1.7);
    }));
});

// Start at the landing, visit the three inspection mats, both sampling
// benches and all three console faces. Reverse each spur back to the car.
const spine = [
  [16, 15.78],
  [18.5, 15.78],
  [18.5, 23.48],
];
const branches = [
  [[14, 23.48]],
  [[0, 23.48]],
  [[-14, 23.48]],
  [
    [-9.3, 23.48],
    [-9.3, 18.43],
    [-7, 18.43],
  ],
  [
    [9.3, 23.48],
    [9.3, 18.43],
    [7, 18.43],
  ],
  [
    [-18.5, 23.48],
    [-18.5, 15.8],
    [-17.35, 15.8],
  ],
  [
    [-4.12, 23.48],
    [-4.12, 15.8],
    [-3.35, 15.8],
  ],
  [
    [9.84, 23.48],
    [9.84, 15.89],
    [10.65, 15.89],
    [10.65, 15.8],
  ],
];

it('reaches the working faces and returns past the real deck furniture without a raised threshold', () => {
  const box = new Box3(),
    triangle = new Triangle(),
    p = equipment.getAttribute('position');
  for (const branch of branches) {
    const run = [...spine, ...branch];
    const point = { x: 16, z: 15.78 };
    for (const [x, z] of [...run, ...run.slice().reverse()]) {
      box.min.set(Math.min(x, point.x) - 0.44, TOP + 0.02001, Math.min(z, point.z) - 0.44);
      box.max.set(Math.max(x, point.x) + 0.44, TOP + 2, Math.max(z, point.z) + 0.44);
      for (let i = 0; i < p.count; i += 3) {
        if (p.getY(i) <= box.min.y && p.getY(i + 1) <= box.min.y && p.getY(i + 2) <= box.min.y)
          continue;
        triangle.setFromAttributeAndIndices(p, i, i + 1, i + 2);
        if (box.intersectsTriangle(triangle))
          throw Error(
            'Equipment at ' +
              triangle.getMidpoint(new Vector3()).toArray() +
              ' en route to ' +
              x +
              ',' +
              z
          );
      }
      walkGallery(point, x - point.x, z - point.z);
      expect(point.x).toBeCloseTo(x, 7);
      expect(point.z).toBeCloseTo(z, 7);
    }
  }
  for (const [x, z] of [...spine, [-18.5, 23.48], [-14, 23.48], [0, 23.48], [14, 23.48]])
    expect(clearGallery(x, z, 0.75)).toBe(true);
  for (const x of [-14, 0, 14]) expect(clearGallery(x, 20)).toBe(false);
});
