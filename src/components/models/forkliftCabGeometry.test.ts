import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  FORKLIFT_CAB_FLOOR,
  FORKLIFT_CAB_LAMP,
  FORKLIFT_CAB_ROOF,
  FORKLIFT_CAB_SEAT,
  FORKLIFT_CAB_WHEEL,
} from '../../constants/forkliftCab';
import {
  createForkliftGuardGeometry,
  FORKLIFT_GUARD_TOP,
  FORKLIFT_TIER_FOOTPRINT_LIMITS,
} from './forkliftGuardGeometry';
import { cutForkliftWheels, openForkliftWheelWells } from './ForkliftRollingWheels';
import { joinForkliftStillParts } from './forkliftStillParts';
import { FORKLIFT_FULL_LOCK } from '../../simulation/vehicles/forkliftTurn';

const corners = (geometry: THREE.BufferGeometry): THREE.Vector3[] => {
  const position = geometry.getAttribute('position');
  return Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i)
  );
};
const triangles = (geometry: THREE.BufferGeometry) =>
  (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3;

describe('the roomier forklift cab (art D1)', () => {
  for (const cast of [false, true]) {
    const plain = createForkliftGuardGeometry(cast);
    const raised = createForkliftGuardGeometry(cast, true);

    it(`raises the roof inside the envelope the docks measure${cast ? ', cast tail' : ''}`, () => {
      const box = raised.boundingBox!;
      expect(box.max.y).toBeCloseTo(FORKLIFT_CAB_ROOF.authored.top, 2);
      expect(box.max.y - FORKLIFT_GUARD_TOP).toBeGreaterThan(0.12);
      expect(box.max.z).toBeLessThanOrEqual(FORKLIFT_TIER_FOOTPRINT_LIMITS.mastFaceZ + 0.005);
      expect(box.min.z).toBeGreaterThanOrEqual(FORKLIFT_TIER_FOOTPRINT_LIMITS.rearZ);
      expect(Math.max(-box.min.x, box.max.x)).toBeLessThanOrEqual(
        FORKLIFT_TIER_FOOTPRINT_LIMITS.halfWidth
      );
      expect(triangles(raised) - triangles(plain)).toBeLessThan(900);
    });

    it(`leaves the driver's own space empty${cast ? ', cast tail' : ''}`, () => {
      // From the knees up to the roof, about the seat and as wide as the shoulders.
      const [, , seatZ] = FORKLIFT_CAB_SEAT.authored;
      const inside = corners(raised).filter(
        ({ x, y, z }) =>
          Math.abs(x) < 0.26 &&
          y > 0.95 &&
          y < FORKLIFT_CAB_ROOF.authored.bottom - 0.001 &&
          z > seatZ - 0.08 &&
          z < FORKLIFT_CAB_WHEEL.authored.z + 0.12
      );
      expect(inside.map((at) => at.toArray())).toEqual([]);
    });
  }

  it('lays a floor plate under the boots, wide enough for both', () => {
    const plate = corners(createForkliftGuardGeometry(false, true)).filter(
      ({ y }) => Math.abs(y - FORKLIFT_CAB_FLOOR.top) < 0.012
    );
    const box = new THREE.Box3().setFromPoints(plate);
    expect(box.max.x - box.min.x).toBeGreaterThan(0.45);
    expect(box.min.z).toBeLessThan(0.02);
    expect(box.max.z).toBeGreaterThan(0.2);
  });

  it('draws the chair as one where its parts stood, from packed corners too', () => {
    const root = new THREE.Group();
    const material = new THREE.MeshStandardMaterial();
    for (const [name, y] of [
      ['forklift-chair-37', 1.1],
      ['forklift-chair-sides-38', 1.4],
    ] as const) {
      const packed = new THREE.BoxGeometry(2, 2, 2);
      const whole = Int16Array.from(packed.getAttribute('position').array, (v) => v * 32767);
      packed.setAttribute('position', new THREE.BufferAttribute(whole, 3, true));
      const part = new THREE.Mesh(packed, material);
      part.name = name;
      part.position.set(0, y, -0.4);
      part.scale.setScalar(0.2);
      root.add(part);
    }
    root.updateMatrixWorld(true);
    const before = new THREE.Box3().setFromObject(root);
    joinForkliftStillParts(root);
    const drawn = root.children.filter((child) => child.visible) as THREE.Mesh[];
    expect(drawn).toHaveLength(1);
    drawn[0].geometry.computeBoundingBox();
    const after = drawn[0].geometry.boundingBox!;
    expect(after.min.distanceTo(before.min)).toBeLessThan(1e-3);
    expect(after.max.distanceTo(before.max)).toBeLessThan(1e-3);
  });

  it('turns its lamp slowly enough for anyone', () => {
    expect(FORKLIFT_CAB_LAMP.rate).toBeLessThan(3);
  });
});

describe('the forklift axles cut into wheels (art D3)', () => {
  it('keeps every triangle, and turns each wheel about its own hub', () => {
    const rubber = new THREE.MeshStandardMaterial({ name: 'industrial-rubber' });
    const steel = new THREE.MeshStandardMaterial({ name: 'galvanized-steel' });
    const root = new THREE.Group();
    const axle = (z: number, radius: number, track: number) => {
      const group = new THREE.Group();
      group.position.set(0, radius, z);
      let count = 0;
      for (const [size, material] of [
        [radius, rubber],
        [radius * 0.6, steel],
      ] as const)
        for (const x of [track, -track]) {
          const wheel = new THREE.CylinderGeometry(size, size, 0.2, 24).rotateZ(Math.PI / 2);
          count += triangles(wheel);
          const mesh = new THREE.Mesh(wheel, material);
          mesh.position.x = x;
          group.add(mesh);
        }
      root.add(group);
      return { group, count };
    };
    const front = axle(0.55, 0.316, 0.39);
    const rear = axle(-0.97, 0.25, 0.41);
    // Standing anywhere, it is cut in its own metres.
    root.position.set(5, 0, -3);
    root.rotation.y = 0.7;
    const wheels = cutForkliftWheels(root, front.group, rear.group);
    expect(wheels).toHaveLength(4);
    expect(
      wheels.reduce((sum, wheel) => sum + triangles(wheel.rubber) + triangles(wheel.steel), 0)
    ).toBe(front.count + rear.count);
    const expected = [
      [0.39, 0.316, 0.55],
      [-0.39, 0.316, 0.55],
      [0.41, 0.25, -0.97],
      [-0.41, 0.25, -0.97],
    ];
    wheels.forEach((wheel, i) => {
      wheel.centre.toArray().forEach((value, k) => expect(value).toBeCloseTo(expected[i][k], 3));
      expect(wheel.radius).toBeCloseTo(expected[i][1], 2);
      const middle = wheel.rubber.boundingBox!.getCenter(new THREE.Vector3());
      expect(middle.length()).toBeLessThan(1e-4);
    });
  });

  it('opens the shell for a back wheel at any lock, and closes it again', async () => {
    await MeshoptDecoder.ready;
    const rig = await new NodeIO()
      .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
      .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
      .readBinary(new Uint8Array(readFileSync('public/models/forklift/forklift.glb')));
    const node = rig
      .getRoot()
      .listNodes()
      .find((candidate) => candidate.getMesh()?.getName() === 'forklift-base-24')!;
    const primitive = node.getMesh()!.listPrimitives()[0];
    const source = primitive.getAttribute('POSITION')!;
    const values: number[] = [];
    for (let i = 0; i < source.getCount(); i += 1) values.push(...source.getElement(i, [0, 0, 0]));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(values, 3));
    geometry.setIndex(Array.from(primitive.getIndices()!.getArray()!));
    const shell = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    shell.applyMatrix4(new THREE.Matrix4().fromArray(node.getWorldMatrix()));
    const root = new THREE.Group().add(shell);
    const size = new THREE.Box3().setFromObject(root, true);

    // The delivered back wheel: 0.2501 m tyre, 0.11 m wide, on its hub.
    const hubs = [1, -1].map((side) => ({
      centre: new THREE.Vector3(side * 0.414, 0.2569, -0.9698),
    }));
    const wheels = [hubs[0], hubs[1], hubs[0], hubs[1]];
    const ray = new THREE.Raycaster();
    /** Tyre corners, over every lock, that stand behind some part of the shell. */
    const buried = () => {
      let count = 0;
      root.updateMatrixWorld(true);
      for (const { centre } of hubs)
        for (let lock = -FORKLIFT_FULL_LOCK; lock <= FORKLIFT_FULL_LOCK + 1e-6; lock += 0.25)
          for (let k = 0; k < 12; k += 1)
            for (const across of [-0.055, 0.055]) {
              const angle = (k / 12) * Math.PI * 2;
              const at = new THREE.Vector3(across, Math.sin(angle) * 0.25, Math.cos(angle) * 0.25)
                .applyAxisAngle(new THREE.Vector3(0, 1, 0), lock)
                .add(centre);
              ray.set(at, new THREE.Vector3(Math.sign(centre.x), 0, 0));
              if (ray.intersectObject(shell).length) count += 1;
            }
      return count;
    };
    const closed = buried();
    expect(closed).toBeGreaterThan(40);
    const close = openForkliftWheelWells(shell, root, wheels);
    expect(buried()).toBe(0);
    // Nothing outside the wells moved.
    const open = new THREE.Box3().setFromObject(root, true);
    expect(open.min.distanceTo(size.min) + open.max.distanceTo(size.max)).toBeLessThan(1e-6);
    close();
    expect(buried()).toBe(closed);
  });
});
