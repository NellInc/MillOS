import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DOCK_DECK, TRAILER_BED_Y } from '../../constants/dockLoading';
import {
  DOCK_DOORWAY,
  DOCK_HOOD,
  DOCK_PLATE,
  DOCK_SHUTTER,
  DOCK_V,
  buildDockLip,
  buildDockPlate,
  buildShutterLights,
  buildShutterPanel,
  lipPitch,
  placeShutterPanel,
  platePitch,
} from './dockDoorParts';
import { DOCK_PLATE_TIP } from './dockServiceMotion';
import { DOCK_BUMPER_FACE_Z } from './truckController';

const leafAt = (open: number): THREE.Box3 => {
  const panel = buildShutterPanel();
  const at = new THREE.Object3D();
  const box = new THREE.Box3();
  for (let i = 0; i < DOCK_SHUTTER.panels; i += 1) {
    placeShutterPanel(i, open, at);
    const copy = panel.clone().applyMatrix4(at.matrix);
    copy.computeBoundingBox();
    box.union(copy.boundingBox!);
  }
  return box;
};

/** The plate and its lip in the dock frame, at a tip height and lip angle. */
const plateAt = (tip: number, lip: number) => {
  const plate = new THREE.Mesh(buildDockPlate());
  plate.position.set(0, DOCK_DECK.topY, DOCK_PLATE.hingeU);
  plate.rotation.x = platePitch(tip);
  const flap = new THREE.Mesh(buildDockLip());
  flap.position.z = DOCK_PLATE.length;
  flap.rotation.x = lipPitch(lip, plate.rotation.x);
  plate.add(flap);
  plate.updateMatrixWorld(true);
  const box = (mesh: THREE.Mesh) => {
    const shape = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    shape.computeBoundingBox();
    return shape.boundingBox!;
  };
  return { plate: box(plate), lip: box(flap) };
};

describe('the rolling door', () => {
  it('covers the whole clear way when shut', () => {
    const box = leafAt(0);
    expect(box.min.y).toBeLessThan(0.05);
    expect(box.max.y).toBeGreaterThan(DOCK_DOORWAY.height + 0.05);
    expect(box.max.x).toBeGreaterThan(DOCK_DOORWAY.half + 0.1);
    expect(box.min.x).toBeLessThan(-DOCK_DOORWAY.half - 0.1);
  });

  it('leaves nothing across the doorway when open', () => {
    expect(leafAt(1).min.y).toBeGreaterThan(DOCK_DOORWAY.height);
  });

  it('keeps its panels hinge to hinge all the way up', () => {
    const at = new THREE.Object3D();
    const end = new THREE.Vector3();
    const start = new THREE.Vector3();
    for (let open = 0; open <= 1.0001; open += 0.05)
      for (let i = 1; i < DOCK_SHUTTER.panels; i += 1) {
        placeShutterPanel(i - 1, open, at);
        end.set(0, DOCK_SHUTTER.pitch / 2, 0).applyMatrix4(at.matrix);
        placeShutterPanel(i, open, at);
        start.set(0, -DOCK_SHUTTER.pitch / 2, 0).applyMatrix4(at.matrix);
        expect(end.distanceTo(start), `joint ${i} at ${open}`).toBeLessThan(0.05);
      }
  });

  it('is drawn with a colour, a normal and the painted leaf’s own uv', () => {
    for (const shape of [buildShutterPanel(), buildShutterLights()]) {
      expect(Object.keys(shape.attributes).sort()).toEqual(['color', 'normal', 'position', 'uv']);
      expect(shape.index!.count).toBeLessThan(24_000);
    }
  });
});

describe('the dock plate', () => {
  const bumper = DOCK_BUMPER_FACE_Z - 48 - DOCK_V;

  it('works at the height of the trailer floor, as the old deck did', () => {
    const { plate } = plateAt(0, 1);
    expect(DOCK_DECK.topY).toBe(TRAILER_BED_Y);
    expect(plate.min.z).toBeCloseTo(DOCK_DECK.nearU, 1);
    expect(plate.max.y - TRAILER_BED_Y).toBeLessThan(0.02);
  });

  it('puts its lip in over the trailer’s sill, on the floor and not under it', () => {
    const { lip } = plateAt(0, 1);
    // The box's rear sill stands 0.31 m in from the bumpers' faces.
    expect(lip.max.z).toBeGreaterThan(bumper + 0.31 + 0.12);
    expect(lip.max.y - TRAILER_BED_Y).toBeLessThan(0.04);
  });

  it('hangs behind the bumpers and off the ground when stowed, clear of a backing trailer', () => {
    const { plate, lip } = plateAt(DOCK_PLATE_TIP.stowed, 0);
    expect(Math.max(plate.max.z, lip.max.z)).toBeLessThanOrEqual(bumper);
    expect(lip.min.y).toBeGreaterThan(0.02);
  });

  it('swings its lip out over the trailer floor', () => {
    for (const out of [0.2, 0.4, 0.6, 0.8])
      expect(plateAt(DOCK_PLATE_TIP.raised, out).lip.min.y, `lip ${out}`).toBeGreaterThan(
        TRAILER_BED_Y - 0.12
      );
  });
});

it('leaves a trailer room between the hood’s flaps', () => {
  expect(DOCK_HOOD.flapInner).toBeGreaterThan(1.3);
  expect(DOCK_HOOD.half).toBeGreaterThan(DOCK_DOORWAY.half);
});
