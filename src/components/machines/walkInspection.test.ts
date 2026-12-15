import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { clearGallery, GALLERY_DECK_TOP } from '../../constants/galleryLayout';
import { SITE_LAYOUT, getMachineAssemblyScale } from '../../constants/siteLayout';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { MachineType } from '../../types';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import { registerInspectionTarget } from '../../utils/sceneInteractables';
import { activateAimedInteractable, findAimedInteractable } from '../../utils/worldInteractables';
import { borrowInspectionLens, machineInspectionCamera } from './machineInspectionCamera';
import {
  STOCK_COUNT,
  fineStock,
  sampleMachineInspectionGrain,
  createMachineInspectionGeometry,
} from './machineInspectionGeometry';
import {
  gateClears,
  gateTravel,
  modelGateCycle,
  sampleTravel,
  siftedSample,
} from '../../simulation/inspectionSample';

const { machines, machineDimensions } = SITE_LAYOUT;
const installations = [
  ['mill', MachineType.ROLLER_MILL, machines.rollerMills, machineDimensions.rollerMill],
  ['packer', MachineType.PACKER, machines.packers, machineDimensions.packer],
  ['sifter', MachineType.PLANSIFTER, machines.sifters, machineDimensions.sifter],
  ['silo', MachineType.SILO, machines.silos, machineDimensions.silo],
] as const;

describe('inspection from the walking and wheelchair cameras', () => {
  it.each([SEATED_EYE, FIRST_PERSON_EYE_HEIGHT])(
    'reaches every installation at %s m, on its own floor',
    (eye) => {
      const store = useProcessInspectionStore;
      const release: Array<() => void> = [];
      let inspected = 0;
      try {
        for (const [kind, type, anchors, size] of installations) {
          for (const { id, position } of anchors) {
            const subject = { id, name: id, kind };
            release.push(store.getState().register(subject));
            release.push(
              registerInspectionTarget(
                { id, name: id, type, size: [...size], position: [...position] },
                kind
              )
            );
          }
        }
        for (const [kind, , anchors] of installations) {
          for (const {
            id,
            position: [x, , z],
          } of anchors) {
            const origin =
              kind === 'silo'
                ? new THREE.Vector3(x + 8, eye, z)
                : new THREE.Vector3(x, eye + (kind === 'sifter' ? GALLERY_DECK_TOP : 0), z + 3.8);
            const direction =
              kind === 'silo' ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 0, -1);
            if (kind === 'sifter') {
              expect(clearGallery(origin.x, origin.z)).toBe(true);
              const below = origin.clone().setY(eye);
              expect(
                findAimedInteractable(below, new THREE.Vector3(0, 9, -3.8).normalize())
              ).toBeNull();
            }
            expect(findAimedInteractable(origin, direction)).toMatchObject({
              name: id,
              prompt: 'inspectMachine',
            });
            expect(activateAimedInteractable(origin, direction)).toBe(true);
            expect(store.getState()).toMatchObject({ fromWalk: true, active: { id, kind } });
            expect(activateAimedInteractable(origin, direction)).toBe(false);
            store.getState().close();
            inspected++;
          }
        }
        expect(inspected).toBe(15);
      } finally {
        release.reverse().forEach((fn) => fn());
      }
      expect(
        findAimedInteractable(new THREE.Vector3(-24, eye, 33), new THREE.Vector3(0, 0, -1))
      ).toBeNull();
    }
  );

  it.each([
    [1440, 900],
    [680, 800],
    [390, 844],
    [600, 340],
  ])(
    'centres all four stages clear of the card at %i x %i and hands the exact lens back',
    (width, height) => {
      const camera = new THREE.PerspectiveCamera(75, width / height, 0.16, 500);
      camera.position.set(6, 10.07, 23);
      camera.rotation.set(0.18, -1.4, 0, 'YXZ');
      camera.zoom = 1.2;
      camera.setViewOffset(width, height, 5, 12, width, height);
      const before = camera.clone();
      for (const [kind, type, anchors, size] of installations) {
        const scale = getMachineAssemblyScale({ type, size });
        for (let stage = 0; stage < 4; stage++) {
          const pose = machineInspectionCamera(kind, stage, anchors[0].position, scale);
          const restore = borrowInspectionLens(camera, pose, width, height);
          const target = new THREE.Vector3(...pose.target).project(camera);
          expect(target.x).toBeCloseTo(width >= 680 ? -Math.min(352 / width, 0.42) : 0, 7);
          expect(target.y).toBeCloseTo(width < 680 ? 0.5 : 0, 7);
          restore();
          expect(camera.position).toEqual(before.position);
          expect(camera.quaternion.toArray()).toEqual(before.quaternion.toArray());
          expect(camera.projectionMatrix).toEqual(before.projectionMatrix);
          expect(camera.view).toEqual(before.view);
        }
      }
    }
  );
});

it('keeps each stream in its own sifter outlet and separates fines before the deck end', () => {
  const point = new THREE.Vector3();
  const outlets = new Set<number>();
  for (let i = 0; i < STOCK_COUNT; i++) {
    const fine = fineStock('sifter', i);
    for (const u of [0, 0.4999, 0.5001, 1]) {
      sampleMachineInspectionGrain('sifter', 3, u, point, i);
      expect(Math.abs(point.z - (fine ? -1.1 : 1.1))).toBeLessThan(0.12);
      outlets.add(Math.sign(point.z));
    }
    sampleMachineInspectionGrain('sifter', 2, 1, point, i);
    expect(point.y).toBeLessThan(2.26);
    if (fine) expect(point.x).toBeLessThan(2);
    else expect(point.x).toBeGreaterThan(2.8);
  }
  expect(outlets.size).toBe(2);
});

it('counts the actual particles below the screen at every slider stop, leaving the overs a clear slot', () => {
  const machine = {
    type: MachineType.PLANSIFTER,
    size: [...machineDimensions.sifter] as [number, number, number],
  };
  const parts = createMachineInspectionGeometry(machine);
  const surface = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const solids = [parts.screens, parts.brass, parts.lining, parts.shell].map(
    (g) => new THREE.Mesh(g!, surface)
  );
  const p = new THREE.Vector3();
  const scale = new THREE.Vector3(...getMachineAssemblyScale(machine));
  const deckY = 0.62 + 2 * 0.82;
  try {
    for (let step = 0; step <= 50; step++) {
      let through = 0,
        over = 0;
      for (let i = 0; i < STOCK_COUNT; i++) {
        const progress = sampleTravel(step / 50, i);
        sampleMachineInspectionGrain('sifter', 2, progress, p, i);
        if (p.y >= deckY) continue;
        if (fineStock('sifter', i)) through++;
        else over++;
        if (step === 50 && !fineStock('sifter', i)) {
          const ray = new THREE.Raycaster(
            p.setY(deckY + 0.1).multiply(scale),
            new THREE.Vector3(0, -1, 0),
            0,
            0.6 * scale.y
          );
          expect(ray.intersectObjects(solids)).toHaveLength(0);
        }
      }
      expect(siftedSample(step / 50)).toEqual({ through, over });
    }
  } finally {
    Object.values(parts).forEach((part) => part?.dispose());
    surface.dispose();
  }
});

it('allows a model charge only while the slide has fully cleared the hopper', () => {
  let open = 0;
  for (let step = 0; step <= 50; step++) {
    const cycle = modelGateCycle(step / 50);
    const edge = gateTravel(cycle) - 0.75 / 2;
    expect(gateClears(cycle)).toBe(edge > 0.44 / 2);
    if (gateClears(cycle)) open++;
    if (step === 0 || step === 50) expect(edge).toBeLessThan(-0.44 / 2);
  }
  expect(open).toBeGreaterThan(0);
  expect(open).toBeLessThan(25);
});
