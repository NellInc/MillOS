import { expect, it } from 'vitest';
import { Box3, Triangle, Vector3 } from 'three';
import {
  createConveyorObstacles,
  createMachineObstacles,
  DOCK_PLATFORM_OBSTACLES,
} from '../../constants/factoryObstacles';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { isWithinWalkingDomain } from '../../utils/castleNavigation';
import { moveWalkingPosition, sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { walkingObstacleBlocks } from '../../utils/walkingObstacles';
import { buildFacilityParts } from './facilityGeometry';
import {
  ACCESSIBLE_WC,
  FACILITY_FLOOR_TOP,
  facilityWalkingSolids,
  type FacilityRoomId,
} from './facilityLayout';

// Centre lines in hall metres. Each branch starts on a trunk leading to a
// door. An approach that ends inside a doorway can miss a sealed-off basin.
type XZ = readonly [number, number];
const runs: [string, XZ, ...XZ[]][] = [
  ['Welfare frontage', [-24.2, -26.9], [-12, -26.9]],
  [
    'Both washbasins',
    [-21.65, -26.9],
    [-21.65, -29.36],
    [-21.37, -29.36],
    [-21.37, -30.46],
    [-20.78, -30.46],
  ],
  ['Cubicle aisle', [-21.65, -29.36], [-24.33, -29.36]],
  ['WC transfer side', [-19.5, -26.9], [-19.5, -29.85], [-18.84, -29.85], [-18.84, -30.93]],
  ['WC basin', [-19.25, -29.85], [-18.36, -29.85], [-18.36, -30.27]],
  [
    'Lowered worktop',
    [-16.6, -26.9],
    [-16.6, -30.3],
    [-16.23, -30.3],
    [-16.23, -35.46],
    [-16.81, -35.46],
  ],
  ['Staff table near door', [-16.23, -31], [-15.64, -31]],
  ['Staff table near kitchen', [-16.23, -33.7], [-15.64, -33.7]],
  ['Sink and fridge', [-16.23, -35.38], [-12.54, -35.38]],
  ['Locker bank', [-16.23, -34.9], [-19.16, -34.9], [-19.16, -35.52], [-22, -35.52]],
  [
    'Office desk end',
    [15.65, -26.9],
    [15.65, -29.65],
    [15.12, -29.65],
    [15.12, -32.3],
    [14.51, -32.3],
  ],
  ['Meeting table near end', [20.5, -26.9], [20.5, -29.43], [19, -29.43], [19, -30.29]],
  [
    'Meeting table far end',
    [20.5, -29.43],
    [20.5, -33.26],
    [20, -33.26],
    [20, -33.41],
    [19, -33.41],
  ],
  ['Treatment couch', [22.3, -26.9], [22.3, -30.13], [23.76, -30.13], [23.76, -33.3]],
  ['Clinic sink', [22.3, -30.13], [22.21, -30.13], [22.21, -33.54]],
  ['Recovery console', [23.76, -31.23], [24.1, -31.23]],
  ['Office frontage', [12, -26.9], [24, -26.9]],
];

// One clear 1.5 m turning circle per room, including each loose furnishing
// visible at close range. The partition is tested separately from the mesh.
const turns: Record<FacilityRoomId, XZ> = {
  toilets: [-21.32, -29.48],
  'accessible-wc': [ACCESSIBLE_WC.turning.x, ACCESSIBLE_WC.turning.z],
  'staff-room': [-16.19, -34.92],
  lockers: [-19.34, -33.88],
  'manager-office': [14.48, -30.03],
  'meeting-room': [19, -29.74],
  'first-aid': [23.5, -30.18],
};

const radius = 0.4;
it('rolls to the fittings and back with the controller footprint on both grids', () => {
  const fixtures = [
    ...createMachineObstacles(0),
    ...createConveyorObstacles(),
    ...DOCK_PLATFORM_OBSTACLES,
  ];
  const blocked = (x: number, z: number) =>
    !isWithinWalkingDomain(x, z, radius) ||
    walkingObstacleBlocks(x, z, radius) ||
    fixtures.some(
      (b) =>
        x + radius > b.minX && x - radius < b.maxX && z + radius > b.minZ && z - radius < b.maxZ
    );
  for (const [label, ...path] of runs)
    for (const grid of [64, 128]) {
      for (const points of [path, [...path].reverse()]) {
        const [x, z] = points[0];
        expect(blocked(x, z), label).toBe(false);
        const p = { x, z, y: sampleWalkingGroundHeight(x, z, grid) + SEATED_EYE };
        for (const [a, b] of points.slice(1)) {
          moveWalkingPosition(p, a - p.x, b - p.z, grid, true, SEATED_EYE, blocked, 1.48, true);
          expect(Math.hypot(p.x - a, p.z - b), `${label} to ${a},${b} on ${grid}`).toBeLessThan(
            1e-5
          );
        }
      }
    }
});

it('keeps rendered furniture, handles and plants out of the entire swept volume', () => {
  // Use the actual pieces entering the batcher. A planter need not be a
  // walking solid to catch a wheel. Allow the same 20 mm as the chair step.
  const parts = buildFacilityParts();
  const tri = new Triangle();
  const sweeps = runs.flatMap(([label, ...path]) =>
    path.slice(1).map(([a, b], k) => {
      const [x, z] = path[k];
      if (x !== a && z !== b) throw new Error(`Expected an axial run: ${label}`);
      return {
        label,
        box: new Box3(
          new Vector3(Math.min(x, a) - radius, FACILITY_FLOOR_TOP + 0.02, Math.min(z, b) - radius),
          new Vector3(Math.max(x, a) + radius, 1.8, Math.max(z, b) + radius)
        ),
      };
    })
  );
  const hits = new Set<string>();
  const circles = Object.entries(turns);
  const checkTurning = (id: string, minX: number, maxX: number, minZ: number, maxZ: number) => {
    for (const [room, [x, z]] of circles) {
      const dx = Math.max(minX - x, 0, x - maxX);
      const dz = Math.max(minZ - z, 0, z - maxZ);
      if (dx * dx + dz * dz < 0.75 ** 2) hits.add(`${room} turning circle: ${id}`);
    }
  };
  for (const s of facilityWalkingSolids()) checkTurning(s.id, s.minX, s.maxX, s.minZ, s.maxZ);
  for (const [id, batch] of parts)
    for (const g of batch) {
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      if (max.y <= FACILITY_FLOOR_TOP + 0.02 || min.y >= 1.8) continue;
      checkTurning(id, min.x, max.x, min.z, max.z);
      const vertices = g.getAttribute('position');
      if (g.index) throw new Error('Expected the non-indexed facility batch input');
      for (const { label, box } of sweeps) {
        if (!box.intersectsBox(g.boundingBox!)) continue;
        for (let i = 0; i < vertices.count; i += 3) {
          tri.setFromAttributeAndIndices(vertices, i, i + 1, i + 2);
          if (box.intersectsTriangle(tri)) {
            hits.add(`${label}: ${id}`);
            break;
          }
        }
      }
    }
  expect(parts.has('dressing:foliage')).toBe(true);
  expect(parts.has('shell:oak')).toBe(true);
  expect([...hits]).toEqual([]);
});
