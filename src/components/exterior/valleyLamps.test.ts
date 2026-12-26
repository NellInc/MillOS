import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { findLamps, glassParts, LAMP_GROUND_LUX, lampPhase, valleyLamps } from './valleyLampList';
import { lampSight, valleySightWalls, type SightWall } from './lampSight';
import { sightDirection } from '../../shaders/lampField';
import { SITE_LAYOUT, landmarkLocalToWorld } from '../../constants/siteLayout';
import { onHouse, SQUARE_HOUSES } from '../village/square/squarePlan';
import { lampsLightGround, stepValleyLamps, VALLEY_LAMPS } from './ValleyLamps';
import { buildWestWallLamps, WEST_WALL_BURNER, WEST_WALL_LAMPS } from './WestWallLamps';
import { HALL_SIDES, HALL_WALL } from '../infrastructure/hallMasonry';
import { alongHall, hallDoorways, hallLowWindows, LOW_WINDOW } from '../infrastructure/hallWalls';
import { WALKING_OBSTACLES } from '../../utils/walkingObstacles';

const glass = new THREE.MeshStandardMaterial();
const pool = new THREE.MeshBasicMaterial();
const find = (scene: THREE.Object3D) => {
  scene.updateMatrixWorld(true);
  return findLamps(scene, (mesh) => mesh.material === glass, pool);
};
const disc = (x: number, z: number, radius: number) => {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), pool);
  mesh.position.set(x, 0, z);
  mesh.scale.set(radius, 1, radius);
  return mesh;
};

describe('the lamps in the scene', () => {
  it('takes a merged lens apart: the town hall pair is two lamps, four panes are one', () => {
    const pair = mergeGeometries([
      new THREE.BoxGeometry(0.28, 0.44, 0.28).translate(-1.85, 3.5, 0),
      new THREE.BoxGeometry(0.28, 0.44, 0.28).translate(1.85, 3.5, 0),
    ])!;
    expect(glassParts(pair)).toHaveLength(2);
    const lantern = mergeGeometries(
      [0, 1, 2, 3].map((i) =>
        new THREE.PlaneGeometry(0.2, 0.3).translate(0, 0, 0.12).rotateY((i * Math.PI) / 2)
      )
    )!;
    expect(glassParts(lantern)).toHaveLength(1);
  });

  it('puts the light in the glass over the disc, and gives it five lux below', () => {
    const scene = new THREE.Scene();
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), glass);
    head.position.set(10.2, 4.3, 20);
    scene.add(disc(10, 20, 5.5), head);
    const { glasses, pools } = find(scene);
    expect(glasses).toHaveLength(1);
    expect(pools[0].radius).toBeCloseTo(5.5, 1);
    const [lamp] = valleyLamps(glasses, pools, []);
    expect(lamp.x).toBeCloseTo(10.2);
    expect(lamp.y).toBeCloseTo(4.3);
    expect(lamp.candela / 4.3 ** 2).toBeCloseTo(LAMP_GROUND_LUX);
    expect(lamp.up).toBeGreaterThan(0.2);
  });

  it('counts a lamp once however many discs and copies it has, and leaves moving ones out', () => {
    const scene = new THREE.Scene();
    const moving = ['railway-train', 'canal-boat-under-way'].map((name) => {
      const group = new THREE.Group();
      group.name = name;
      return group.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.1), glass));
    });
    scene.add(disc(0, 0, 4), disc(0.1, 0, 4), ...moving);
    // The boat is known by its name alone, so the name must be the one it is drawn with.
    const lock = readFileSync('src/components/exterior/CanalLockWorks.tsx', 'utf8');
    expect(lock).toContain('name="canal-boat-under-way"');
    const { glasses, pools } = find(scene);
    expect(glasses).toHaveLength(0);
    expect(valleyLamps(glasses, pools, [])).toHaveLength(1);
  });

  it("does not light the ground twice where one of the renderer's own lights already stands", () => {
    const lamps = valleyLamps([], [{ x: 0, y: 0, z: 0, radius: 5 }], [{ x: 0.2, y: 3.4, z: 0 }]);
    expect(lamps[0].candela).toBe(0);
  });

  it('finds a burner that is marked inside a larger mesh', () => {
    const scene = new THREE.Scene();
    const mark = new THREE.Object3D();
    mark.position.set(3, 3.85, 4);
    mark.userData.lampBurner = 0.17;
    scene.add(mark);
    expect(find(scene).glasses[0]).toMatchObject({ x: 3, z: 4, half: 0.17, drawn: true });
  });
});

describe('the order of lighting', () => {
  it('runs out from the square, and is always the same for the same lamp', () => {
    const near: number[] = [];
    const far: number[] = [];
    for (let i = 0; i < 40; i += 1) {
      near.push(lampPhase(-190 + (i % 7), 8 + i * 0.7));
      far.push(lampPhase(130 + (i % 7), 50 + i * 0.7));
    }
    const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
    expect(mean(far) - mean(near)).toBeGreaterThan(0.5);
    expect(Math.min(...near)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...far)).toBeLessThanOrEqual(1);
    expect(new Set(near.map((phase) => phase.toFixed(3))).size).toBeGreaterThan(30);
    expect(lampPhase(-187, 13)).toBe(lampPhase(-187, 13));
  });
});

describe('what a lamp sees', () => {
  const wall: SightWall = { x: 3, z: 0, halfX: 0.2, halfZ: 6, cos: 1, sin: 0 };
  const toward = (sight: Float32Array, dx: number, dz: number) => {
    let best = -1;
    let at = 0;
    for (let bin = 0; bin < sight.length; bin += 1) {
      const [x, z] = sightDirection(bin);
      if (x * dx + z * dz > best) [best, at] = [x * dx + z * dz, bin];
    }
    return sight[at];
  };
  it('stops at a wall, sees past its ends, and keeps no list on open ground', () => {
    const sight = lampSight(0, 0, 12, [wall])!;
    expect(toward(sight, 1, 0)).toBeCloseTo(2.8, 1);
    expect(toward(sight, -1, 0)).toBeGreaterThan(20);
    expect(lampSight(0, 0, 2, [{ ...wall, x: 30 }])).toBeNull();
  });
  it('stands a lamp that is fixed to a wall just outside it', () => {
    const sight = lampSight(2.85, 0, 8, [wall])!;
    expect(toward(sight, 1, 0)).toBeLessThan(0.2);
    expect(toward(sight, -1, 0)).toBeGreaterThan(20);
  });
  // The names are written out, so a building that is rebuilt under new ones is missed here.
  it.each([
    ...['tower', 'nave', 'chancel'].map((part) => `village-church-${part}`),
    ...['east', 'west', 'front-east', 'front-west'].map((part) => `village-church-porch-${part}`),
    ...['town-hall', 'pub', 'school', 'forge'].map((name) => `village-${name}-walls`),
    ...['baker', 'butcher', 'general-store'].map((name) => `village-${name}-walls`),
    ...['honey-cottage', 'rose-gable', 'bluebell-house'].map((name) => `village-${name}-home`),
    ...['brick-and-sage', 'pearl-cottage'].map((name) => `village-${name}-home`),
    ...['meadow-terrace', 'meadow-shops', 'station-shop-frontage'],
  ])('is stopped by %s', (name) => {
    // A shop whose door opens is a wall on either side of it.
    const solids = WALKING_OBSTACLES.filter(({ id }) => id.replace(/-(left|right)$/, '') === name);
    expect(solids.length).toBeGreaterThan(0);
    for (const { frame, minX, maxX, minZ, maxZ } of solids) {
      const x = frame?.x ?? (minX + maxX) / 2;
      const z = frame?.z ?? (minZ + maxZ) / 2;
      const [halfX, halfZ] = [frame?.halfX ?? (maxX - minX) / 2, frame?.halfZ ?? (maxZ - minZ) / 2];
      const same = (wall: SightWall) =>
        Math.hypot(wall.x - x, wall.z - z, wall.halfX - halfX, wall.halfZ - halfZ) < 0.01;
      expect(valleySightWalls().some(same)).toBe(true);
    }
  });
});

it('finds every house round the square in the way of its lamps, the new ones too', () => {
  for (const house of Object.values(SQUARE_HOUSES)) {
    const [hx, hz] = onHouse(house, 0, -house.depth / 2);
    const [x, , z] = landmarkLocalToWorld(SITE_LAYOUT.landmarks.village, [hx, 0, hz]);
    const holds = ({ x: wx, z: wz, halfX, halfZ, cos, sin }: SightWall) =>
      Math.abs((x - wx) * cos - (z - wz) * sin) < halfX &&
      Math.abs((x - wx) * sin + (z - wz) * cos) < halfZ;
    expect(valleySightWalls().some(holds), house.id).toBe(true);
  }
});

it.skipIf(VALLEY_LAMPS)('does nothing with the switch off', () => {
  stepValleyLamps(1);
  expect(lampsLightGround()).toBe(false);
});

describe('the lamps on the west wall', () => {
  const west = HALL_SIDES.find((side) => side.id === 'west')!;
  it('hang clear of the windows, the door and everybody under them', () => {
    const { iron, glass: lenses } = buildWestWallLamps();
    expect(iron.boundingBox!.min.y).toBeGreaterThan(2.6);
    expect(iron.boundingBox!.max.y).toBeLessThan(HALL_WALL.copingTop);
    // The plate is on the brick, not in front of it and not lost in it.
    const face = -(west.reach + HALL_WALL.half);
    expect(iron.boundingBox!.max.x).toBeGreaterThan(face - 0.002);
    expect(iron.boundingBox!.max.x).toBeLessThan(face + 0.02);
    for (const [, , z] of WEST_WALL_LAMPS) {
      const u = alongHall(west, z);
      for (const window of hallLowWindows(west))
        expect(Math.abs(window - u)).toBeGreaterThan(LOW_WINDOW.half + 0.3);
      for (const door of hallDoorways(west))
        expect(Math.abs(door.u - u)).toBeGreaterThan(door.half + 0.3);
    }
    expect(glassParts(lenses)).toHaveLength(WEST_WALL_LAMPS.length);
  });

  it('are found by the field, one light to a lamp', () => {
    const scene = new THREE.Scene();
    for (const at of WEST_WALL_LAMPS) {
      const burner = new THREE.Object3D();
      burner.position.set(...at);
      burner.userData = { ...WEST_WALL_BURNER };
      scene.add(burner);
    }
    scene.add(new THREE.Mesh(buildWestWallLamps().glass, glass));
    const { glasses, pools } = find(scene);
    const lamps = valleyLamps(glasses, pools, []);
    expect(lamps).toHaveLength(WEST_WALL_LAMPS.length);
    for (const lamp of lamps) {
      expect(lamp.candela).toBeCloseTo(45 * WEST_WALL_BURNER.lampBurner);
    }
  });
});
