import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { SILO_IRONWORK } from './siloIronwork';
import { NodeIO } from '@gltf-transform/core';
import { restoreGeometryOrigin } from '../models/GeneratedGeometrySurface';
import {
  SIFTER_LAYOUT,
  SITE_LAYOUT,
  BULK_STORAGE_GALLERY,
  SILO_ACCESS_LAYOUT,
  PROCESS_MACHINE_INSTALL_SCALE,
  getSiloAssemblyScale,
} from '../../constants/siteLayout';
import { MachineType } from '../../types';
import { COMMUNITY_ANCHORS } from '../../constants/communityLayout';
import { createPackerPrintMaterial, MACHINE_MATERIALS } from './machineSurfaces';
import {
  MILL_FEEDER_FASTENERS,
  PACKER_SACK_LAYOUT,
  PACKER_FILL_HEAD_GEOMETRY,
  PACKER_SACK_PRINT_GEOMETRY,
  PACKER_STATION_SHIFT_Z,
  getPackerSackPosition,
  getPackerHeadPosition,
} from './machineFinishGeometry';
import {
  MACHINE_PART_GEOMETRY,
  SILO_HARDWARE,
  MILL_FEEDER_LAYOUT,
  MACHINE_BEACON_MOUNTS,
  MACHINE_BEACON_SCALE,
  MACHINE_BEACON_BASE_SCALE,
  getMillRollerRotation,
  writeSiloFillInstance,
} from './CompactMachines';

/**
 * Machine parts are shared unit geometry instanced with hand-tuned non-uniform
 * scales, and they are positioned against each other in world space: the
 * stiffener rings stand proud of the silo shell, the roof eave overhangs it,
 * the fan grille sits buried in the mill body panel. Every one of those
 * relationships is expressed as a raw number in the instance matrices rather
 * than derived from the geometry, so reshaping a part is only safe while its
 * unit half-extents stay exactly where they were.
 *
 * These are the half-extents the instance matrices in CompactMachines assume.
 * A failure here means a geometry change moved a part relative to neighbours
 * that were never told about it - fix the geometry, not this table.
 */
const EXPECTED_HALF_EXTENTS: Record<
  keyof typeof MACHINE_PART_GEOMETRY,
  readonly [number, number, number]
> = {
  siloShell: [1, 0.5, 1],
  siloRoof: [1, 0.5, 1],
  siloOutlet: [1, 0.5, 1],
  siloRing: [1.03, 0.04, 1.03],
  hopper: [1, 0.5, 1],
  millFeeder: [0.5, 0.5, 0.5],
  millBody: [0.5, 0.5, 0.5],
  packerBody: [0.5, 0.5, 0.5],
  sifterCap: [0.5, 0.5, 0.5],
  roller: [1, 0.5, 1],
  inlet: [1, 0.5, 1],
  beacon: [1, 1, 1],
  // Cage rings lie in XY before the retained sideways motor-end mount.
  fanGrille: [1.1, 1.1, 0.1],
  packerSack: [0.5, 0.5, 0.5],
};

const halfExtents = (geometry: THREE.BufferGeometry): [number, number, number] => {
  const position = geometry.getAttribute('position');
  let x = 0;
  let y = 0;
  let z = 0;
  for (let index = 0; index < position.count; index += 1) {
    x = Math.max(x, Math.abs(position.getX(index)));
    y = Math.max(y, Math.abs(position.getY(index)));
    z = Math.max(z, Math.abs(position.getZ(index)));
  }
  return [x, y, z];
};

describe('shared machine part geometry', () => {
  it('keeps the motor guard open with fewer triangles than the original ring', () => {
    const geometry = MACHINE_PART_GEOMETRY.fanGrille;
    expect((geometry.index?.count ?? geometry.attributes.position.count) / 3).toBe(472);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    const ray = new THREE.Raycaster(new THREE.Vector3(0.47, 0.18, 1), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(mesh)).toHaveLength(0);
    ray.set(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
    ray.set(new THREE.Vector3(0.66, 0, 1), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
    material.dispose();
  });

  it('seats the sheet-joint fasteners on the actual corrugations at every silo assembly scale', () => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    try {
      for (const size of [[4.5, 16.5, 4.5], [...SITE_LAYOUT.machineDimensions.silo]] as [
        number,
        number,
        number,
      ][]) {
        const frame = new THREE.Group();
        frame.scale.set(...getSiloAssemblyScale(size));
        frame.position.set(3, 0, 7);
        const shell = new THREE.Mesh(MACHINE_PART_GEOMETRY.siloShell, material);
        shell.position.y = 8.75;
        shell.scale.set(2.25, 12.5, 2.25);
        const hardware = new THREE.Mesh(SILO_HARDWARE, material);
        frame.add(shell, hardware);
        frame.updateMatrixWorld(true);
        for (const seam of [Math.PI / 4, -Math.PI / 4])
          for (let row = 0; row < 12; row++)
            for (const side of [-1, 1]) {
              const angle = seam + side * 0.018;
              const outward = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
              const origin = outward
                .clone()
                .multiplyScalar(3)
                .setY(2.8 + row * 1.08)
                .applyMatrix4(frame.matrixWorld);
              const direction = outward.clone().negate().transformDirection(frame.matrixWorld);
              const ray = new THREE.Raycaster(origin, direction);
              const shellHit = ray.intersectObject(shell)[0];
              const fittings = ray.intersectObject(hardware);
              expect(shellHit).toBeDefined();
              expect(fittings.length).toBeGreaterThanOrEqual(2);
              expect(fittings[0].distance).toBeLessThan(shellHit.distance);
              expect(fittings[1].distance).toBeGreaterThan(shellHit.distance);
            }
      }
      expect(
        (SILO_HARDWARE.index?.count ?? SILO_HARDWARE.attributes.position.count) / 3
      ).toBeLessThan(650);
      expect(SILO_HARDWARE.boundingBox!.min.y).toBeCloseTo(0, 6);
      const positions = SILO_HARDWARE.getAttribute('position');
      for (let index = 0; index < positions.count; index++) {
        // All anchors remain within the existing roof/foundation square, and
        // the ladder and its hatch occupy the clear positive-Z service strip.
        expect(Math.abs(positions.getX(index))).toBeLessThan(2.25);
        expect(positions.getZ(index)).toBeLessThan(2.0);
        expect(Math.hypot(positions.getX(index), positions.getZ(index))).toBeLessThan(2.4);
      }
    } finally {
      material.dispose();
    }
  });

  it('retains the installed silo frame across initial and subsequent fill updates', () => {
    const mesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1, 1, 1, 16),
      new THREE.MeshBasicMaterial(),
      1
    );
    const object = new THREE.Object3D();
    const machine = {
      position: [65, 0, 59] as [number, number, number],
      size: SITE_LAYOUT.machineDimensions.silo,
    };
    const matrix = new THREE.Matrix4(),
      position = new THREE.Vector3(),
      scale = new THREE.Vector3();
    for (const fill of [0.5, 0.02, 1, 0.73]) {
      writeSiloFillInstance(mesh, 0, object, machine, fill);
      mesh.getMatrixAt(0, matrix);
      matrix.decompose(position, new THREE.Quaternion(), scale);
      expect(scale.x).toBeCloseTo((2.02 * 12) / 4.5, 5);
      expect(scale.z).toBeCloseTo(scale.x, 5);
      expect(scale.y).toBeCloseTo(fill * 23.8, 5);
      expect(position.y - scale.y / 2).toBeCloseTo(5.1, 5);
      expect(position.toArray().filter((_, axis) => axis !== 1)).toEqual([65, 59]);
    }
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
    mesh.dispose();
  });

  it('keeps the discharge enclosure cylindrical and flush with the storage pad', () => {
    const p = MACHINE_PART_GEOMETRY.siloOutlet.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const radius = Math.hypot(p.getX(i), p.getZ(i));
      if (radius > 1e-6) expect(radius).toBeCloseTo(1, 5);
    }
    const layout = SILO_ACCESS_LAYOUT;
    expect((layout.baseCentreY - layout.baseHeight / 2) * 2).toBeCloseTo(
      SITE_LAYOUT.bulkStorage.siloPad.size[1] / 2,
      6
    );
    expect((layout.baseCentreY + layout.baseHeight / 2) * 2).toBeCloseTo(5, 6);
    expect((layout.baseRadius * 12) / 4.5).toBe(6);
  });

  it('uses shallow, finite corrugation at the actual twelve-metre drum scale', () => {
    const geometry = MACHINE_PART_GEOMETRY.siloShell;
    const p = geometry.getAttribute('position'),
      n = geometry.getAttribute('normal');
    let minRadius = Infinity,
      maxRadius = 0;
    for (let i = 0; i < p.count; i++) {
      const radius = Math.hypot(p.getX(i), p.getZ(i));
      if (radius < 1e-6) continue;
      minRadius = Math.min(minRadius, radius);
      maxRadius = Math.max(maxRadius, radius);
      expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 5);
    }
    expect((maxRadius - minRadius) * 6).toBeCloseTo(0.024, 5);
    expect(geometry.index!.count / 3).toBe(10368);
  });

  it('attaches the delivered silo atlas to the current authored topology', async () => {
    const document = await new NodeIO().read('public/models/world/machine-silo-unit.glb');
    const node = document
      .getRoot()
      .listNodes()
      .find((candidate) => candidate.getMesh())!;
    const primitive = node.getMesh()!.listPrimitives()[0];
    const delivered = new THREE.BufferGeometry();
    for (const [semantic, attribute] of [
      ['POSITION', 'position'],
      ['NORMAL', 'normal'],
      ['TEXCOORD_0', 'uv'],
    ]) {
      const accessor = primitive.getAttribute(semantic)!;
      delivered.setAttribute(
        attribute,
        new THREE.BufferAttribute(new Float32Array(accessor.getArray()!), accessor.getElementSize())
      );
    }
    delivered.setIndex(Array.from(primitive.getIndices()!.getArray()!));
    const atlas = new THREE.Texture(),
      material = new THREE.MeshStandardMaterial({ normalMap: atlas });
    const mesh = new THREE.Mesh(delivered, material);
    mesh.applyMatrix4(new THREE.Matrix4().fromArray(node.getWorldMatrix()));
    const restored = restoreGeometryOrigin(mesh, MACHINE_PART_GEOMETRY.siloShell).geometry;
    try {
      expect(restored.getAttribute('uv1').count).toBe(30912);
      expect(restored.getAttribute('uv').count).toBe(30912);
      restored.computeBoundingBox();
      expect(restored.boundingBox!.min.y).toBeCloseTo(-0.5, 5);
      expect(restored.boundingBox!.max.y).toBeCloseTo(0.5, 5);
      const n = restored.getAttribute('normal');
      let maxNormalError = 0;
      for (let i = 0; i < n.count; i++)
        maxNormalError = Math.max(
          maxNormalError,
          Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1)
        );
      expect(maxNormalError).toBeLessThan(1e-5);
    } finally {
      restored.dispose();
      delivered.dispose();
      material.dispose();
      atlas.dispose();
    }
  });

  it('smooths the cast crown across courses without bowing the chamber wall', () => {
    const geometry = MACHINE_PART_GEOMETRY.millBody;
    const p = geometry.getAttribute('position');
    const n = geometry.getAttribute('normal');
    const normals = new Map<string, THREE.Vector3>();
    let sharedCorners = 0;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (Math.abs(y - 0.3) < 1e-6) expect(n.getY(i)).toBeCloseTo(0, 6);
      if (y < 0.3 - 1e-6) continue;
      const key = [p.getX(i), y, p.getZ(i)].map((v) => v.toFixed(6)).join(',');
      const value = new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i));
      expect(value.length()).toBeCloseTo(1, 5);
      const prior = normals.get(key);
      if (prior) {
        expect(value.distanceTo(prior), key).toBeLessThan(1e-6);
        sharedCorners++;
      }
      normals.set(key, value);
    }
    expect(sharedCorners).toBeGreaterThan(40);
  });

  it('seats the conveyor on each silo, leaving the signal and lens clear', () => {
    const p = SILO_IRONWORK.getAttribute('position');
    const [sx, sy, sz] = getSiloAssemblyScale(SITE_LAYOUT.machineDimensions.silo);
    const signal = new THREE.Box3(
      new THREE.Vector3(-0.138, 16.475 * sy + 0.001, -0.138),
      new THREE.Vector3(0.138, 16.475 * sy + 0.376, 0.138)
    );
    const tri = new THREE.Triangle();
    let highest = 0;
    for (let i = 0; i < p.count; i += 3) {
      let j = i;
      for (const v of [tri.a, tri.b, tri.c]) {
        v.set(p.getX(j) * sx, p.getY(j) * sy, p.getZ(j) * sz);
        j++;
        highest = Math.max(highest, v.y);
      }
      if (signal.intersectsTriangle(tri)) throw new Error('Silo signal fouled');
    }
    for (const {
      position: [x, y, z],
    } of SITE_LAYOUT.machines.silos) {
      expect(highest + y).toBeCloseTo(BULK_STORAGE_GALLERY.nearBin[1] - 0.56, 4);
      expect(x).toBe(BULK_STORAGE_GALLERY.nearBin[0]);
      expect(z).toBeGreaterThanOrEqual(BULK_STORAGE_GALLERY.nearBin[2]);
      expect(z).toBeLessThanOrEqual(BULK_STORAGE_GALLERY.farBin[2]);
    }
  });

  it('modulates each signal lens without erasing or shifting the status colour', () => {
    const lens = MACHINE_PART_GEOMETRY.beacon;
    const gain = lens.getAttribute('color');
    expect(MACHINE_MATERIALS.beacon.vertexColors).toBe(true);
    expect(gain.count).toBe(lens.getAttribute('position').count);
    for (let i = 0; i < gain.count; i++) {
      expect(gain.getX(i)).toBe(gain.getY(i));
      expect(gain.getX(i)).toBe(gain.getZ(i));
      expect(gain.getX(i)).toBeGreaterThan(0);
    }
    expect(Math.max(...gain.array)).toBeGreaterThan(1);
  });

  it('seats every compact beacon on the actual housing geometry', () => {
    type Vec3 = readonly [number, number, number];
    const surfaces: ReadonlyArray<readonly [MachineType, THREE.BufferGeometry, Vec3, Vec3]> = [
      [MachineType.SILO, MACHINE_PART_GEOMETRY.siloRoof, [0, 15.65, 0], [2.35, 1.65, 2.35]],
      [MachineType.ROLLER_MILL, MACHINE_PART_GEOMETRY.millBody, [0, 2.7, 0], [4.8, 4.7, 3.8]],
      [
        MachineType.PLANSIFTER,
        MACHINE_PART_GEOMETRY.sifterCap,
        [0, SIFTER_LAYOUT.capCentreY, 0],
        [5.6, SIFTER_LAYOUT.capHeight, 4.8],
      ],
      [MachineType.PACKER, MACHINE_PART_GEOMETRY.packerBody, [0, 2.65, 0], [3.7, 4.75, 3.45]],
    ];
    const material = new THREE.MeshBasicMaterial();
    for (const [type, geometry, position, scale] of surfaces) {
      const mount = MACHINE_BEACON_MOUNTS[type]!;
      const surface = new THREE.Mesh(geometry, material);
      surface.position.set(...position);
      surface.scale.set(...scale);
      surface.updateMatrixWorld();
      // Check the seat perimeter too: a centre-point hit could leave half the
      // mounting foot hanging over a chamfer.
      for (let corner = 0; corner < 8; corner++) {
        const angle = (corner * Math.PI) / 4;
        const origin = new THREE.Vector3(
          mount[0] + Math.cos(angle) * MACHINE_BEACON_BASE_SCALE[0],
          mount[1] + 1,
          mount[2] + Math.sin(angle) * MACHINE_BEACON_BASE_SCALE[2]
        );
        const hits = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObject(
          surface
        );
        expect(hits.length, `${type} mount perimeter ${corner}`).toBeGreaterThan(0);
        expect(hits[0].point.y, type).toBeCloseTo(mount[1], 2);
      }
    }
    expect(MACHINE_BEACON_SCALE[0]).toBeLessThan(0.12);
    expect(0.23 - MACHINE_BEACON_SCALE[1]).toBeCloseTo(0.04 + MACHINE_BEACON_BASE_SCALE[1] / 2);
    material.dispose();
  });

  it('keeps the lighter feed casting on the existing pipe connection and inside the chamber', () => {
    const feeder = MACHINE_PART_GEOMETRY.millFeeder;
    feeder.computeBoundingBox();
    const bounds = feeder.boundingBox!;
    const [width, height, depth] = MILL_FEEDER_LAYOUT.scale;
    expect(MILL_FEEDER_LAYOUT.height + bounds.max.y * height).toBeCloseTo(6.59, 5);
    expect(MILL_FEEDER_LAYOUT.height + bounds.min.y * height).toBeCloseTo(4.97, 5);
    expect((bounds.max.x - bounds.min.x) * width).toBeLessThan(4.8 * 0.6);
    expect((bounds.max.z - bounds.min.z) * depth).toBeLessThan(3.8 * 0.7);

    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(feeder, material);
    mesh.position.y = MILL_FEEDER_LAYOUT.height;
    mesh.scale.set(...MILL_FEEDER_LAYOUT.scale);
    mesh.updateMatrixWorld();
    for (const [x, y, z] of MILL_FEEDER_FASTENERS) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, y + 1, z), new THREE.Vector3(0, -1, 0));
      const hits = ray.intersectObject(mesh);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0].point.y).toBeGreaterThan(y - 0.075 / 2);
      expect(hits[0].point.y).toBeLessThan(y + 0.075 / 2 - 0.02);
    }
    material.dispose();
  });

  it('spins the chill rolls around their shafts without sweeping through the guards', () => {
    const localShaft = new THREE.Vector3(0, 1, 0);
    const localSurface = new THREE.Vector3(1, 0, 0);
    const surfacePositions: THREE.Vector3[] = [];
    for (const spin of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const rotation = new THREE.Euler(...getMillRollerRotation(spin));
      const shaft = localShaft.clone().applyEuler(rotation);
      expect(shaft.x).toBeCloseTo(-1, 8);
      expect(shaft.y).toBeCloseTo(0, 8);
      expect(shaft.z).toBeCloseTo(0, 8);
      const surface = localSurface.clone().applyEuler(rotation);
      expect(surface.x).toBeCloseTo(0, 8);
      expect(Math.hypot(surface.y, surface.z)).toBeCloseTo(1, 8);
      surfacePositions.push(surface);
    }
    expect(surfacePositions[0].distanceTo(surfacePositions[1])).toBeCloseTo(Math.SQRT2, 8);
  });

  it('keeps every shared geometry finite', () => {
    for (const [name, geometry] of Object.entries(MACHINE_PART_GEOMETRY)) {
      const position = geometry.getAttribute('position');
      expect(position, `${name} should have position data`).toBeDefined();
      for (let index = 0; index < position.count; index += 1) {
        expect(Number.isFinite(position.getX(index)), `${name} x${index}`).toBe(true);
        expect(Number.isFinite(position.getY(index)), `${name} y${index}`).toBe(true);
        expect(Number.isFinite(position.getZ(index)), `${name} z${index}`).toBe(true);
      }
    }
  });

  it('holds the unit envelope every instance matrix is tuned against', () => {
    for (const [name, expected] of Object.entries(EXPECTED_HALF_EXTENTS)) {
      const geometry = MACHINE_PART_GEOMETRY[name as keyof typeof MACHINE_PART_GEOMETRY];
      const actual = halfExtents(geometry);
      for (let axis = 0; axis < 3; axis += 1) {
        expect(actual[axis], `${name} half-extent on ${'xyz'[axis]}`).toBeCloseTo(
          expected[axis],
          4
        );
      }
    }
  });

  it('keeps the stiffener rings standing proud of the corrugated shell', () => {
    // The shell corrugation cuts inward from radius 1.0 and the rings sit at
    // 1.03. If a shell change ever pushed past the rings they would be
    // swallowed by the wall instead of reading as bolted bands.
    const [shellX] = halfExtents(MACHINE_PART_GEOMETRY.siloShell);
    const [ringX] = halfExtents(MACHINE_PART_GEOMETRY.siloRing);
    expect(ringX).toBeGreaterThan(shellX);
  });

  it('draws the stiffener rings as an open band, with no up- or down-facing cap', () => {
    // Low (probe/low12-near.png): each ring broke into white dashes. The cap
    // is the 8 cm ledge between ring and wall, under a pixel at Low's review
    // distance, and facing the bright zenith; hiding the caps alone (one page
    // load, tune-d4low12) left a clean grey band.
    const normal = MACHINE_PART_GEOMETRY.siloRing.getAttribute('normal');
    for (let index = 0; index < normal.count; index += 1) {
      expect(Math.abs(normal.getY(index)), `vertex ${index}`).toBeLessThan(0.5);
    }
  });

  it('gives the bin roof an eave lip and a peak collar', () => {
    // The silhouette features that make the roof read as a grain bin rather
    // than a cone: full radius at the rim, and a narrow collar still standing
    // at the very top instead of tapering to a point.
    const position = MACHINE_PART_GEOMETRY.siloRoof.getAttribute('position');
    let radiusAtRim = 0;
    let radiusAtPeak = 0;
    for (let index = 0; index < position.count; index += 1) {
      const y = position.getY(index);
      const radius = Math.hypot(position.getX(index), position.getZ(index));
      if (y <= -0.49) radiusAtRim = Math.max(radiusAtRim, radius);
      if (y >= 0.49) radiusAtPeak = Math.max(radiusAtPeak, radius);
    }
    expect(radiusAtRim).toBeCloseTo(1, 4);
    expect(radiusAtPeak).toBeGreaterThan(0.05);
    expect(radiusAtPeak).toBeLessThan(0.2);
  });

  it('matches the roof and ring facets to the shell so edges do not beat', () => {
    // Shared facet boundaries only line up when the segment counts agree.
    // Counting distinct angles is resolution-independent, unlike vertex counts.
    const distinctAngles = (geometry: THREE.BufferGeometry): number => {
      const position = geometry.getAttribute('position');
      const angles = new Set<string>();
      for (let index = 0; index < position.count; index += 1) {
        const x = position.getX(index);
        const z = position.getZ(index);
        if (Math.hypot(x, z) < 1e-6) continue; // poles and cap centres
        angles.add(Math.atan2(z, x).toFixed(4));
      }
      return angles.size;
    };

    const shell = distinctAngles(MACHINE_PART_GEOMETRY.siloShell);
    expect(distinctAngles(MACHINE_PART_GEOMETRY.siloRoof)).toBe(shell);
    expect(distinctAngles(MACHINE_PART_GEOMETRY.siloOutlet)).toBe(shell);
    expect(distinctAngles(MACHINE_PART_GEOMETRY.siloRing)).toBe(shell);
  });
});

it('closes the packer sack neck onto its rolled seam and seats its foot within the existing guides', () => {
  const geometry = MACHINE_PART_GEOMETRY.packerSack;
  expect((geometry.index?.count ?? geometry.attributes.position.count) / 3).toBeLessThan(588);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  for (const x of [-0.25, 0, 0.25]) {
    const hits = new THREE.Raycaster(
      new THREE.Vector3(x, 0.6, 0),
      new THREE.Vector3(0, -1, 0)
    ).intersectObject(mesh);
    expect(hits[0].point.y).toBeCloseTo(0.5, 6);
    expect(hits.some((hit) => Math.abs(hit.point.y - 0.47) < 1e-6)).toBe(true);
  }
  expect(PACKER_SACK_LAYOUT.centreY - PACKER_SACK_LAYOUT.scale[1] / 2).toBeCloseTo(0.002, 8);
  expect(PACKER_SACK_LAYOUT.scale[0] / 2).toBeLessThan(
    PACKER_SACK_LAYOUT.guideX - PACKER_SACK_LAYOUT.guideSize[0] / 2
  );
  // The full bag travels in the original output lane, clear of the body/base.
  expect(PACKER_SACK_LAYOUT.z - PACKER_SACK_LAYOUT.scale[2] / 2).toBeGreaterThan(4.25 / 2);
  for (const cycle of [0, 0.35, 1]) {
    const p = getPackerSackPosition([3, 0.2, -5], cycle);
    expect(p[0]).toBe(3);
    expect(p[1] - PACKER_SACK_LAYOUT.scale[1] / 2).toBeCloseTo(0.202, 8);
    expect(p[2]).toBeCloseTo(-5 + 2.32 + cycle * 0.24, 8);
  }
  const n = geometry.getAttribute('normal');
  for (let i = 0; i < n.count; i++)
    expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 5);
  (mesh.material as THREE.Material).dispose();
});

it('keeps the complete moving bag clear of the actual QC and packing observation posts without changing their anchors', () => {
  const geometry = MACHINE_PART_GEOMETRY.packerSack,
    p = geometry.attributes.position;
  // The bag translates rigidly with a positive z scale, so its nearest and
  // farthest vertex at every step are the same two vertices. Two expects per
  // step instead of two per vertex per step (~17 s of matcher calls at load).
  expect(PACKER_SACK_LAYOUT.scale[2]).toBeGreaterThan(0);
  let minZ = Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < p.count; i++) {
    minZ = Math.min(minZ, p.getZ(i));
    maxZ = Math.max(maxZ, p.getZ(i));
  }
  for (const [id, anchor] of [
    ['packer-0', COMMUNITY_ANCHORS.millPacking],
    ['packer-2', COMMUNITY_ANCHORS.millInspection],
  ] as const) {
    const machine = SITE_LAYOUT.machines.packers.find((m) => m.id === id)!;
    expect(machine.position[0]).toBe(anchor.position[0]);
    for (let step = 0; step <= 100; step++) {
      const position = getPackerSackPosition(machine.position, step / 100);
      expect(
        position[2] + minZ * PACKER_SACK_LAYOUT.scale[2],
        'whole bag beyond original cabinet base'
      ).toBeGreaterThan(machine.position[2] + 4.25 / 2 + 0.04);
      expect(
        position[2] + maxZ * PACKER_SACK_LAYOUT.scale[2],
        'whole sweep outside observation/approach envelope'
      ).toBeLessThan(anchor.position[2] - 0.45);
    }
  }
  expect(PACKER_SACK_LAYOUT.scale).toEqual([0.54, 0.84, 0.26]);
  expect(PACKER_SACK_LAYOUT.travel).toBeGreaterThan(0.2);
  expect(PACKER_SACK_LAYOUT.guidePosition[1] - PACKER_SACK_LAYOUT.guideSize[1] / 2).toBeCloseTo(
    0.02,
    8
  );
});

it('fits the approved MillOS raster aspect and every print vertex to the real sack while owning only its ink material', () => {
  const plate = PACKER_SACK_PRINT_GEOMETRY,
    material = new THREE.MeshBasicMaterial(),
    sack = new THREE.Mesh(MACHINE_PART_GEOMETRY.packerSack, material),
    p = plate.attributes.position,
    size = plate.boundingBox!.getSize(new THREE.Vector3());
  expect(
    (size.x * PACKER_SACK_LAYOUT.scale[0]) / (size.y * PACKER_SACK_LAYOUT.scale[1])
  ).toBeCloseTo(1536 / 379, 5);
  expect(p.count / 3).toBeGreaterThan(10);
  expect(p.count / 3).toBeLessThan(100);
  for (let i = 0; i < p.count; i++) {
    const hit = new THREE.Raycaster(
      new THREE.Vector3(p.getX(i), p.getY(i), 0.65),
      new THREE.Vector3(0, 0, -1)
    ).intersectObject(sack)[0];
    expect((p.getZ(i) - hit.point.z) * PACKER_SACK_LAYOUT.scale[2]).toBeCloseTo(0.00104, 6);
  }
  // A corner-only projection passed while triangle interiors cut through a
  // gusset. The actual clipped source triangles must seat their interiors too.
  for (let i = 0; i < p.count; i += 3) {
    for (const weights of [
      [1 / 3, 1 / 3, 1 / 3],
      [0.6, 0.2, 0.2],
    ]) {
      const point = new THREE.Vector3();
      for (let k = 0; k < 3; k++)
        point.addScaledVector(new THREE.Vector3().fromBufferAttribute(p, i + k), weights[k]);
      const hit = new THREE.Raycaster(
        new THREE.Vector3(point.x, point.y, 0.65),
        new THREE.Vector3(0, 0, -1)
      ).intersectObject(sack)[0];
      expect((point.z - hit.point.z) * PACKER_SACK_LAYOUT.scale[2]).toBeCloseTo(0.00104, 6);
    }
  }
  const texture = new THREE.Texture(),
    borrowedDispose = vi.spyOn(texture, 'dispose'),
    ink = createPackerPrintMaterial(texture);
  expect(ink.map).toBe(texture);
  expect(ink).toMatchObject({
    transparent: false,
    metalness: 0,
    roughness: 0.95,
    depthWrite: true,
  });
  expect(ink.emissive.getHex()).toBe(0);
  expect(ink.color.getHexString()).toBe('ffffff');
  expect(ink.polygonOffset).toBe(true);
  ink.dispose();
  expect(borrowedDispose).not.toHaveBeenCalled();
  borrowedDispose.mockRestore();
  texture.dispose();
  material.dispose();
});

it('gives the formed output a real open mouth and seats its moving flange in the original cabinet', () => {
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    outlet = new THREE.Mesh(PACKER_FILL_HEAD_GEOMETRY, material),
    body = new THREE.Mesh(MACHINE_PART_GEOMETRY.packerBody, material);
  body.position.set(0, 2.65, 0);
  body.scale.set(3.7, 4.75, 3.45);
  body.updateMatrixWorld(true);
  const ray = (x: number) =>
    new THREE.Raycaster(
      new THREE.Vector3(x, 0.86, PACKER_SACK_LAYOUT.z),
      new THREE.Vector3(0, 1, 0)
    ).intersectObject(outlet);
  expect(ray(0)[0]?.point.y ?? Infinity, 'centre is an aperture').toBeGreaterThan(1);
  expect(ray(0.087)[0].point.y, 'actual annular lip').toBeCloseTo(0.88, 6);
  expect(PACKER_FILL_HEAD_GEOMETRY.index!.count / 3).toBeLessThan(700);
  for (const cycle of [0, 0.25, 0.5, 1]) {
    const y = 1.72 + getPackerHeadPosition([0, 0, 0], cycle)[1];
    const hit = new THREE.Raycaster(
      new THREE.Vector3(0, y, 3),
      new THREE.Vector3(0, 0, -1)
    ).intersectObject(body)[0];
    expect(hit.point.z).toBeGreaterThan(1.43);
    expect(hit.point.z).toBeLessThan(1.55);
  }
  expect(getPackerHeadPosition([3, 0.2, -5], 1)).toEqual([3, 0.34, -5]);
  material.dispose();
});

it('keeps the real-size fill station seated on the installed cabinet and clear of people', () => {
  // The cabinet installs at PROCESS_MACHINE_INSTALL_SCALE.packer about its
  // anchor; spout, sack, guides and guards stay real size and move back by
  // PACKER_STATION_SHIFT_Z. Raycast the installed body, not a copied number.
  const k = PROCESS_MACHINE_INSTALL_SCALE.packer;
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    body = new THREE.Mesh(MACHINE_PART_GEOMETRY.packerBody, material);
  body.position.set(0, 2.65 * k, 0);
  body.scale.set(3.7 * k, 4.75 * k, 3.45 * k);
  body.updateMatrixWorld(true);
  expect(PACKER_STATION_SHIFT_Z).toBeLessThan(0);
  for (const cycle of [0, 0.25, 0.5, 1]) {
    const head = getPackerHeadPosition([0, 0, 0], cycle, PACKER_STATION_SHIFT_Z);
    const face = new THREE.Raycaster(
      new THREE.Vector3(0, 1.72 + head[1], 3),
      new THREE.Vector3(0, 0, -1)
    ).intersectObject(body)[0];
    // Same seating as the authored cabinet: the 0.12 m root flange
    // (z 1.43-1.55 in the head's frame) straddles the face it leaves.
    expect(face.point.z).toBeGreaterThan(1.43 + head[2]);
    expect(face.point.z).toBeLessThan(1.55 + head[2]);
  }
  // The spout lip still clears the real-size sack it fills.
  expect(0.88).toBeGreaterThan(PACKER_SACK_LAYOUT.centreY + PACKER_SACK_LAYOUT.scale[1] / 2);
  const geometry = MACHINE_PART_GEOMETRY.packerSack,
    p = geometry.attributes.position;
  let minZ = Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < p.count; i++) {
    minZ = Math.min(minZ, p.getZ(i));
    maxZ = Math.max(maxZ, p.getZ(i));
  }
  for (const [id, anchor] of [
    ['packer-0', COMMUNITY_ANCHORS.millPacking],
    ['packer-2', COMMUNITY_ANCHORS.millInspection],
  ] as const) {
    const machine = SITE_LAYOUT.machines.packers.find((m) => m.id === id)!;
    for (let step = 0; step <= 100; step++) {
      const position = getPackerSackPosition(machine.position, step / 100, PACKER_STATION_SHIFT_Z);
      expect(
        position[2] + minZ * PACKER_SACK_LAYOUT.scale[2],
        'whole bag beyond the installed base plate'
      ).toBeGreaterThan(machine.position[2] + (4.25 * k) / 2 + 0.04);
      expect(
        position[2] + maxZ * PACKER_SACK_LAYOUT.scale[2],
        'whole sweep outside observation/approach envelope'
      ).toBeLessThan(anchor.position[2] - 0.45);
    }
  }
  material.dispose();
});
