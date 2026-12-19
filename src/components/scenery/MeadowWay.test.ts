import { expect, it } from 'vitest';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { CLOCK_AT } from '../infrastructure/MillFrontage';
import * as THREE from 'three';
import {
  CAB_SEAT,
  drivingPosition,
  createCoachDrive,
  steerCoach,
  saloonJoinery,
} from './CoachCabin';
import { addParkedCycles, BICYCLE_WHEELS, COMMUNITY_BICYCLE_GEOMETRY } from './commuterBicycle';
import {
  FARM_GATES,
  MILL_STOP_FITTINGS,
  MILL_CYCLE_STAND,
  MILL_VERGE_LANTERNS,
  WAY_SOLIDS,
  WAY_LAMPS,
  WAY_RAILS,
  WAY_TREES,
} from '../../constants/meadowWay';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { sampleCommunityBus } from '../../simulation/communityLife';
import { landing, Route42 } from '../../simulation/route42';
import { meadowIronwork } from './meadowIronwork';
import { valleyBorders } from './valleyBorders';

it('keeps cab joinery and the swept rim clear of the boarding lift and windscreen', () => {
  const { base, rim } = drivingPosition(),
    drive = createCoachDrive();
  const p = new THREE.Vector3(),
    bounds = new THREE.Box3(),
    seat = new THREE.Vector3(...CAB_SEAT);
  base.computeBoundingBox();
  bounds.copy(base.boundingBox!);
  for (let n = -10; n <= 10; n++) {
    steerCoach(drive, n / 10, 0);
    const orientation = new THREE.Euler(-drive.tilt, 0, -drive.rimTurn);
    const pos = rim.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyEuler(orientation);
      p.y += drive.wheelY;
      p.z += drive.wheelZ;
      bounds.expandByPoint(p);
    }
  }
  bounds.translate(seat);
  expect(bounds.min.z).toBeGreaterThan(3);
  expect(bounds.max.z).toBeLessThan(3.96);
  expect(bounds.max.x).toBeLessThan(1.04);
  expect(bounds.min.x).toBeGreaterThan(0);
  steerCoach(drive, 0, 1);
  expect(drive.lookYaw).toBeLessThan(-0.5);
  base.dispose();
  rim.dispose();
});
import { vergeGround, hedgeGeometry } from './waySurfaces';
import { walkingBlocks } from '../../utils/stepFreeNavigation';
import { walkingCollides } from '../../utils/firstPersonSpawn';
import { walkingObstacleAt } from '../../utils/walkingObstacles';

it('builds finite approach meshes at full scale, including the caps, lamp glass and contact patches', () => {
  const ground = vergeGround();
  const { grain, ...iron } = meadowIronwork();
  expect(grain.colorSpace).toBe('srgb');
  grain.dispose();
  const members = {
    ...iron,
    hedge: hedgeGeometry(),
    path: ground.g,
    borders: valleyBorders(),
  };
  for (const [part, geo] of Object.entries(members)) {
    for (const [name, attr] of Object.entries(geo.attributes))
      expect(attr.array.every(Number.isFinite), part + '.' + name).toBe(true);
    geo.computeBoundingSphere();
    expect(geo.boundingSphere?.radius, part).toBeGreaterThan(0);
    geo.dispose();
  }
  expect(ground.material.normalMap?.colorSpace).toBe('');
  ground.material.normalMap?.dispose();
  ground.material.map?.dispose();
  ground.material.dispose();
});

it('seats Mill Gate shadows on the same flags as their fittings and keeps the approaches clear', () => {
  const { occlusion, ...parts } = meadowIronwork();
  const p = occlusion.attributes.position;
  for (const [id, x, z, w, d, y] of MILL_STOP_FITTINGS) {
    expect(walkingObstacleAt(x, z, 0.001)?.id, id).toBe('mill-stop-' + id);
    expect(walkingCollides(x, z), id).toBe(true);
    let ground = false;
    for (let i = 0; i < p.count; i += 6) {
      const u = (p.getX(i) + p.getX(i + 5)) / 2;
      const v = (p.getZ(i) + p.getZ(i + 5)) / 2;
      if (Math.abs(u - x) > w || Math.abs(v - z) > d) continue;
      expect(p.getY(i) + EXTERIOR_LAYERS.groundOverlay, id).toBeCloseTo(y, 6);
      ground = true;
    }
    expect(ground, id).toBe(true);
  }
  occlusion.dispose();
  for (const part of Object.values(parts)) part.dispose();
  for (let step = 0; step <= 100; step++) {
    const u = step / 100;
    clear(27.4, 140 + 5 * u);
    clear(27.41 + 3.07 * u, 137.23);
    clear(30.48, 137.23 - 2.23 * u);
    clear(31.68, 137.23 + 10.8 * u);
  }
});

it('puts all four parked tyres on the stand and leaves the moving cyclist alone', () => {
  const g = new PlotGeometry();
  const spare = COMMUNITY_BICYCLE_GEOMETRY.wheel;
  const before = spare.attributes.position.array.slice();
  addParkedCycles(g);
  const bikes = g.finish();
  expect(spare.attributes.position.array).toEqual(before);
  const p = bikes.attributes.position;
  const [, cx, cz, width, depth] = MILL_STOP_FITTINGS.find(([name]) => name === 'cycles')!;
  const { top, scale } = MILL_CYCLE_STAND;
  const [lx, lz] = MILL_VERGE_LANTERNS[1];
  let edge = Infinity,
    lamp = Infinity;
  const contacts = new Set<string>();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      y = p.getY(i);
    edge = Math.min(edge, width - Math.abs(x - cx), depth - Math.abs(z - cz), y - top);
    lamp = Math.min(lamp, Math.hypot(x - lx, z - lz));
    if (Math.abs(y - top) > 1e-5) continue;
    for (const offset of [-0.55, 0.55])
      for (const [, , dz] of BICYCLE_WHEELS)
        if (Math.hypot(x - cx - offset, z - cz - scale * dz) < 1e-5)
          contacts.add(offset + '/' + dz);
  }
  expect(edge).toBeGreaterThan(-1e-5);
  expect(lamp).toBeGreaterThan(0.21);
  expect(contacts.size).toBe(4);
  bikes.dispose();
});

it.each([
  [29.8, 135.6, 0.5],
  [29.8, 136.7, 0.5],
  [29.57, 136.34, 0.4],
  [28.95, 137, 0.5],
])('turns the boarding chair around the postbox from %s,%s', (x, z, radius) => {
  const bus = new Route42();
  const regular = sampleCommunityBus(11.38);
  expect(walkingObstacleAt(x, z, radius)).toBeNull();
  bus.call('mill', x, z);
  bus.step(regular, 0.025, false);
  const eye = { x, y: 1.22, z };
  expect(bus.phase).toBe('board');
  for (let i = 0; i < 800 && bus.phase === 'board'; i++) {
    bus.step(regular, 0.025, false);
    bus.rider(eye, 1.22);
    const obstacle = walkingObstacleAt(eye.x, eye.z, radius);
    if (obstacle) throw Error(obstacle.id + ' at ' + eye.x + ', ' + eye.z);
  }
  expect(bus.phase).toBe('close');
  expect(bus.transfer).toBe(1);
});

it('keeps the whole clock dial clear of the avenue from both sides of the mill approach', () => {
  // A plan-view test protects both seated and standing eyes. Include even
  // the outer leaf cards, beyond the two-metre crown, in the sightline.
  const [cx, , cz] = CLOCK_AT;
  let clearance = Infinity;
  for (let z = 125; z <= 135; z += 0.25)
    for (let x = 33.75; x <= 35; x += 0.25)
      for (const [tx, tz, scale] of WAY_TREES)
        for (const u of [-3.1, 0, 3.1]) {
          const dx = cx + u - x,
            dz = cz - z;
          const t = Math.max(0, Math.min(1, ((tx - x) * dx + (tz - z) * dz) / (dx * dx + dz * dz)));
          clearance = Math.min(
            clearance,
            Math.hypot(tx - x - dx * t, tz - z - dz * t) - 2.45 * scale
          );
        }
  expect(clearance).toBeGreaterThan(0);
});

function clear(x: number, z: number) {
  expect(walkingBlocks(x, z, -0.02, 0.5), 'structure at ' + x + ', ' + z).toBe(false);
  expect(walkingCollides(x, z), 'player collision at ' + x + ', ' + z).toBe(false);
  expect(walkingObstacleAt(x, z, 0.5)?.id, 'equipment at ' + x + ', ' + z).toBeUndefined();
}

it('includes every new solid in the step-free world and leaves the landings and station footway open', () => {
  expect(WAY_SOLIDS).toHaveLength(
    WAY_LAMPS.length + WAY_RAILS.length + WAY_TREES.length + FARM_GATES.length
  );
  expect(new Set(WAY_SOLIDS.map((s) => s.id)).size).toBe(WAY_SOLIDS.length);
  for (const { minX, maxX, minZ, maxZ, id } of WAY_SOLIDS)
    expect(walkingCollides((minX + maxX) / 2, (minZ + maxZ) / 2), id).toBe(true);
  for (const stop of ['meadow', 'mill'] as const) {
    const p = landing(stop);
    clear(p.x, p.z);
  }
  for (let i = 0; i <= 152; i++) {
    const z = 97 + i * 0.25;
    clear(34.26, z);
  }
});

it.each([
  [125, 59.5],
  [134, 54.2],
])('leaves both sides of the farm opening at %s clear for a chair', (z, end) => {
  for (let x = 34.7; x < end; x += 0.2) {
    clear(x, z);
    if (x < 49) {
      clear(x, z - 0.65);
      clear(x, z + 0.65);
    }
  }
});

it.each([8.7, 11.38])(
  'rolls the blind on arrival at Meadow, including when the caller borrows a scheduled coach at %s',
  (time) => {
    const regular = sampleCommunityBus(time);
    const bus = new Route42();
    expect(bus.destination).toBeNull();
    bus.call('meadow');
    const legs = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      bus.step(regular, 0.08, false);
      if (bus.phase === 'travel') {
        const name = bus.stop === 'mill' ? 'meadow' : 'mill';
        expect(bus.destination).toBe(name);
        legs.add(name);
      } else if (bus.phase === 'board' || bus.phase === 'exit')
        expect(bus.destination).toBe('mill');
      if (bus.released) break;
    }
    expect([...legs]).toEqual(['meadow', 'mill']);
    expect(bus.released).toBe('mill');
    expect(bus.destination).toBeNull();
  }
);

it('cancelling a call never leaves a false destination on the scheduled service', () => {
  const r = new Route42();
  r.call('meadow');
  r.call('meadow');
  r.step(sampleCommunityBus(11.38), 0.1, false);
  expect(r.active).toBe(false);
  expect(r.destination).toBeNull();
});

it('keeps the parcel racks and cases above the seats, off the windows and clear of the lift', () => {
  const b = new PlotGeometry();
  saloonJoinery(b);
  const luggage = b.parts.filter((g) => {
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const inner = min.x > 0 ? min.x : -max.x;
    expect(inner).toBeGreaterThan(0.365);
    expect(max.z).toBeLessThan(1.65);
    expect(max.y).toBeLessThan(2.64);
    expect(Math.max(Math.abs(max.x), Math.abs(min.x))).toBeLessThan(1.055);
    if (max.y > 1.8) expect(inner).toBeGreaterThan(0.61);
    return min.y > 2.45 && max.z - min.z > 0.58 && max.y - min.y > 0.15;
  });
  expect(luggage).toHaveLength(2);
  for (const g of luggage) expect(g.boundingBox!.min.y).toBeCloseTo(2.453, 5);
  const merged = b.finish({ keepIndices: true });
  expect(merged.index!.count / 3).toBeLessThan(2600);
  for (const attr of Object.values(merged.attributes))
    expect(attr.array.every(Number.isFinite)).toBe(true);
  merged.dispose();
});
