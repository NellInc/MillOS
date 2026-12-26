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
  getPackerHeadPosition,
  getPackerSackPosition,
  PACKER_STATION_SHIFT_Z,
} from './machineFinishGeometry';
import {
  STOCK_COUNT,
  fineStock,
  inspectionKernel,
  kernelScale,
  sampleMachineInspectionGrain,
  createMachineInspectionGeometry,
} from './machineInspectionGeometry';
import {
  gateClears,
  gateTravel,
  modelGateCycle,
  packingStroke,
  sampleSackFill,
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

it('fills the sample sack only while the gate is clear, in either direction', () => {
  for (let step = 0; step <= 50; step++) {
    const progress = step / 50;
    const fill = sampleSackFill(progress);
    expect(fill).toBeCloseTo(1 - sampleSackFill(1 - progress));
    if (gateClears(modelGateCycle(progress))) {
      expect(fill).toBeGreaterThan(0);
      expect(fill).toBeLessThan(1);
    } else expect(fill).toBe(progress < 0.5 ? 0 : 1);
  }
  expect(sampleSackFill(0.5)).toBeCloseTo(0.5);
});

it('passes whole particles between the real wires, including their full turning radius', () => {
  const machine = {
    type: MachineType.PLANSIFTER,
    size: [...machineDimensions.sifter] as THREE.Vector3Tuple,
  };
  const parts = createMachineInspectionGeometry(machine);
  const scale = new THREE.Vector3(...getMachineAssemblyScale(machine));
  const stock = inspectionKernel();
  const cloth = parts.screens!;
  const vertices = cloth.attributes.position;
  const indices = cloth.index!;
  const face = new THREE.Triangle();
  const path = new THREE.Box3();
  const start = new THREE.Vector3();
  const end = new THREE.Vector3();
  const collisions: [number, number][] = [];
  try {
    stock.computeBoundingSphere();
    for (const stage of [1, 2]) {
      for (let i = 0; i < STOCK_COUNT; i++) {
        sampleMachineInspectionGrain('sifter', stage, 0, start, i).multiply(scale);
        sampleMachineInspectionGrain('sifter', stage, 1, end, i).multiply(scale);
        expect(start.y - end.y).toBeGreaterThan(0.35);
        const r = stock.boundingSphere!.radius * kernelScale('sifter', i);
        path.min.set(end.x - r, end.y, end.z - r);
        path.max.set(end.x + r, start.y, end.z + r);
        for (let j = 0; j < indices.count; j += 3) {
          face.setFromAttributeAndIndices(
            vertices,
            indices.getX(j),
            indices.getX(j + 1),
            indices.getX(j + 2)
          );
          if (path.intersectsTriangle(face)) {
            collisions.push([stage, i]);
            break;
          }
        }
      }
    }
    expect(collisions).toEqual([]);
  } finally {
    Object.values(parts).forEach((part) => part?.dispose());
    stock.dispose();
  }
});

it('seats the filling head and sack before the live gate moves on every line', () => {
  machines.packers.forEach(({ position }, index) => {
    const head = (lift: number) => getPackerHeadPosition(position, lift, PACKER_STATION_SHIFT_Z);
    const sack = (lift: number) => getPackerSackPosition(position, lift, PACKER_STATION_SHIFT_Z);
    expect(packingStroke(null, index)).toBe(0);
    let seated = 0;
    let advanced = 0;
    for (let step = 0; step < 600; step++) {
      const stroke = packingStroke((step * 2 * Math.PI) / (600 * 3.2), index);
      const gate = Math.max(0, -stroke);
      const lift = Math.max(0, stroke);
      if (gateTravel(gate) > 0) {
        expect(head(lift)).toEqual(head(0));
        expect(sack(lift)).toEqual(sack(0));
      }
      if (gateClears(gate)) seated++;
      if (sack(lift)[2] - sack(0)[2] > 0.23 && head(lift)[1] - head(0)[1] > 0.13) advanced++;
    }
    expect(seated).toBeGreaterThan(0);
    expect(advanced).toBeGreaterThan(0);
  });
});

it('shows the inside of the hopper before the outer skin, with an open throat', () => {
  const machine = {
    type: MachineType.PACKER,
    size: [...machineDimensions.packer] as THREE.Vector3Tuple,
  };
  const parts = createMachineInspectionGeometry(machine);
  const material = new THREE.MeshBasicMaterial();
  const [scale] = getMachineAssemblyScale(machine);
  const bowl = new THREE.Mesh(parts.lining!, material);
  try {
    const ray = new THREE.Raycaster(
      new THREE.Vector3(0, 3.8 * scale, 0),
      new THREE.Vector3(0, 0, -1)
    );
    const bore = ray.intersectObject(bowl)[0];
    expect(bore.distance / scale).toBeCloseTo((1.12 + 0.22) / 2, 5);
    expect(bore.face!.normal.z).toBeGreaterThan(0);
    ray.ray.direction.set(0, -1, 0);
    expect(ray.intersectObject(bowl)).toHaveLength(0);
  } finally {
    Object.values(parts).forEach((part) => part?.dispose());
    material.dispose();
  }
});

it('keeps both extremes of the silo gauge in view at every level, on both lesson pages', () => {
  const machine = {
    type: MachineType.SILO,
    size: [...machineDimensions.silo] as THREE.Vector3Tuple,
  };
  const scale = getMachineAssemblyScale(machine);
  const parts = createMachineInspectionGeometry(machine);
  try {
    parts.grain!.computeBoundingBox();
    const span = parts.grain!.boundingBox!.max;
    for (const [w, h] of [
      [1440, 1000],
      [390, 844],
      [600, 340],
    ]) {
      const camera = new THREE.PerspectiveCamera(75, w / h, 0.24, 500);
      for (const stage of [0, 1]) {
        for (const { position } of machines.silos) {
          const pose = machineInspectionCamera('silo', stage, position, scale);
          const restore = borrowInspectionLens(camera, pose, w, h);
          for (const level of [0, 1]) {
            for (const side of [-1, 1]) {
              const point = new THREE.Vector3(...position);
              point.z += side * span.x;
              point.y += 2.55 * scale[1] + level * 11.9 * span.y;
              point.project(camera);
              expect(point.y).toBeLessThan(1);
              expect(point.y).toBeGreaterThan(w < 680 ? 0 : -1);
              expect(point.x).toBeGreaterThan(-1);
              expect(point.x).toBeLessThan(w < 680 ? 1 : 1 - 704 / w);
            }
          }
          restore();
        }
      }
    }
  } finally {
    Object.values(parts).forEach((part) => part?.dispose());
  }
});
