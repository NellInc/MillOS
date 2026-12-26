import { renderToString } from 'react-dom/server';
import * as THREE from 'three';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CIVIC_LAMPS } from '../../../constants/civicSquareLighting';
import { COMMUNITY_ANCHORS, COMMUNITY_PATHS } from '../../../constants/communityLayout';
import {
  inRealmPath,
  inRealmPatch,
  VILLAGE_REALM_PATCHES,
  VILLAGE_REALM_PATHS,
} from '../../../constants/publicRealmLayout';
import { SITE_LAYOUT, VILLAGE_ALLOTMENT } from '../../../constants/siteLayout';
import { artTerm } from '../../../runtime/artSwitches';
import { roundTheLobby } from '../../../simulation/doorways';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { VILLAGE_SHOP_PLACEMENTS, villageShopPose } from '../../../utils/walkingObstacles';
import { VILLAGE_TREES } from '../../exterior/landmarkTreePositions';
import { meadowRow } from '../../scenery/meadowRow';
import { LAMP_POSITIONS } from '../InstancedVillageComponents';
import { townHallAshlar } from './hallAshlar';
import { clearedForFronts } from './squareClearing';
import {
  SquareJoinedFronts,
  squareDoorHinge,
  squareFrontTriangles,
  TownHallAshlar,
} from './SquareFronts';
import { squareHouse } from './squareHouses';
import {
  onHouse,
  SQUARE_DOORS,
  SQUARE_HOUSES,
  SQUARE_NEW_SOLIDS,
  SQUARE_PASSAGE,
  SQUARE_PAVING,
  SQUARE_SWEPT,
  type SquareHouse,
  type SquareHouseId,
} from './squarePlan';

const IDS = Object.keys(SQUARE_HOUSES) as SquareHouseId[];
const F2 = artTerm('F2');
const before = F2.value;
beforeEach(() => {
  F2.value = 0;
});
afterAll(() => {
  F2.value = before;
});

/** A village point in a house's own frame. */
function inHouse(house: SquareHouse, x: number, z: number): [number, number] {
  const [dx, dz] = [x - house.x, z - house.z];
  const [c, s] = [Math.cos(house.yaw), Math.sin(house.yaw)];
  return [(dx * c - dz * s) / house.scale, (dx * s + dz * c) / house.scale];
}
/** How far a point stands outside every new solid; negative inside one. */
const clearance = (x: number, z: number) =>
  Math.min(
    ...SQUARE_NEW_SOLIDS.map((box) => {
      const house = SQUARE_HOUSES[box.house];
      const [u, v] = inHouse(house, x, z);
      return house.scale * Math.max(box.minX - u, u - box.maxX, box.minZ - v, v - box.maxZ);
    })
  );
const village = SITE_LAYOUT.landmarks.village.position;

describe('where the houses stand', () => {
  it('keeps the three old shops on their own walls', () => {
    for (const [id, name] of [
      ['butcher', 'butcher'],
      ['baker', 'baker'],
      ['provisions', 'general-store'],
    ] as const) {
      const placement = VILLAGE_SHOP_PLACEMENTS.find((p) => p.name === name)!;
      const { yaw, scale } = villageShopPose(placement);
      const house = SQUARE_HOUSES[id];
      expect(house.yaw).toBeCloseTo(yaw, 9);
      expect(house.scale).toBeCloseTo(scale, 9);
      const [x, z] = onHouse(house, 0, -2.302);
      expect(x).toBeCloseTo(placement.position[0], 6);
      expect(z).toBeCloseTo(placement.position[2], 6);
    }
  });

  it('joins the fronts corner to corner', () => {
    const corner = (id: SquareHouseId, side: number) =>
      onHouse(SQUARE_HOUSES[id], (side * SQUARE_HOUSES[id].width) / 2, 0);
    for (const [a, b] of [
      ['butcher', 'books'],
      ['books', 'post'],
      ['post', 'baker'],
      ['tearooms', 'ironmonger'],
    ] as const) {
      const [p, q] = [corner(a, 1), corner(b, -1)];
      expect(Math.hypot(p[0] - q[0], p[1] - q[1]), `${a} meets ${b}`).toBeLessThan(0.002);
    }
  });

  it('clears the lamps, the trees, the ways, the people and the allotment', () => {
    for (const [x, z] of LAMP_POSITIONS)
      expect(clearance(x, z), `lamp ${x}, ${z}`).toBeGreaterThan(0.5);
    for (const { id, position } of CIVIC_LAMPS)
      expect(clearance(position[0], position[2]), id).toBeGreaterThan(0.3);
    for (const { position } of VILLAGE_TREES)
      expect(clearance(position[0], position[2])).toBeGreaterThan(2);
    for (const [name, { position }] of Object.entries(COMMUNITY_ANCHORS))
      expect(clearance(position[0] - village[0], position[2]), name).toBeGreaterThan(0.45);
    for (const path of Object.values(COMMUNITY_PATHS))
      for (const [x, , z] of path) expect(clearance(x - village[0], z)).toBeGreaterThan(0.6);
    // Paving that people walk: nothing new may stand on the paths, nor in the pub's court.
    for (let x = -34; x <= 34; x += 0.25)
      for (let z = -20; z <= 36; z += 0.25) {
        const walked =
          VILLAGE_REALM_PATHS.some((p) => inRealmPath(x, z, p, 0)) ||
          inRealmPatch(x, z, VILLAGE_REALM_PATCHES[0], 0);
        if (walked) expect(clearance(x, z), `${x}, ${z}`).toBeGreaterThan(0);
        const plot = VILLAGE_ALLOTMENT;
        if (Math.abs(x - plot.x) < plot.halfX && Math.abs(z - plot.z) < plot.halfZ)
          expect(clearance(x, z), `allotment ${x}, ${z}`).toBeGreaterThan(0);
      }
  });

  it('leaves the way under the post office level and 2.4 m wide', () => {
    expect(SQUARE_PASSAGE.halfWidth * 2).toBeGreaterThanOrEqual(2.4);
    const { post } = SQUARE_HOUSES;
    for (let z = 1.2; z >= -post.depth - 1; z -= 0.1)
      for (const x of [-0.6, 0, 0.6]) {
        const [u, v] = onHouse(post, SQUARE_PASSAGE.x + x, z);
        // Half a wheelchair's turning width to either side of the middle line.
        expect(clearance(u, v)).toBeGreaterThan(0.55);
      }
    const { trim, print } = squareHouse('post');
    for (const layer of [trim, print]) {
      const at = layer.finish(new THREE.Matrix4())!.getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
        const way = Math.abs(x - SQUARE_PASSAGE.x) < 1.1 && z < 0 && z > -post.depth;
        // The vault's ribs start at the spring, 13 cm in from each side.
        if (way) expect(y > 1.72 || y < 0.02, `${x}, ${y}, ${z}`).toBe(true);
      }
    }
  });

  it('paves up to every new door and sweeps the ground before it', () => {
    const inside = (areas: typeof SQUARE_PAVING, x: number, z: number) =>
      areas.some((r) => Math.abs(x - r.x) <= r.halfX && Math.abs(z - r.z) <= r.halfZ);
    for (const id of ['books', 'post', 'tearooms', 'ironmonger'] as const) {
      const { x } = SQUARE_DOORS[id];
      for (const z of [0, 0.5, 1]) {
        const at = onHouse(SQUARE_HOUSES[id], x, z);
        expect(inside(SQUARE_PAVING, ...at), id).toBe(true);
        expect(inside(SQUARE_SWEPT, onHouse(SQUARE_HOUSES[id], x, z * 0.9)[0], at[1]), id).toBe(
          true
        );
      }
    }
  });
});

describe('what the houses are made of', () => {
  const place = new THREE.Matrix4();
  const layers = (id: SquareHouseId) => {
    const { trim, brick, print, glass, lettering } = squareHouse(id);
    return Object.entries({ trim, brick, print, glass, lettering }).flatMap(([name, mesh]) => {
      const g = mesh.finish(place);
      return g ? [{ name, g }] : [];
    });
  };

  it.each(IDS)('leaves %s a doorway with a lit lobby behind the leaf', (id) => {
    const door = SQUARE_DOORS[id];
    const ray = new THREE.Raycaster();
    const meshes = layers(id).map(({ name, g }) => {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      m.name = name;
      return m;
    });
    for (const dx of [-0.42, 0, 0.42])
      for (const y of [0.1, 0.6, 1.2, 1.8, 2.1]) {
        ray.set(new THREE.Vector3(door.x + dx, y, 0.12), new THREE.Vector3(0, 0, -1));
        const [hit] = ray.intersectObjects(meshes);
        expect(hit, `${id} at ${dx}, ${y}`).toBeDefined();
        // Nothing between the street and the end of the lobby but the leaf itself.
        expect(hit.distance - 0.12).toBeGreaterThan(-door.z + door.lobby);
        // What closes it is the room, which lights up with the street lamps.
        expect(hit.object.name).toBe('print');
      }
    const hinge = new THREE.Vector3().setFromMatrixPosition(squareDoorHinge(id));
    const side = door.hinge === 'left' ? -1 : 1;
    const [x, z] = onHouse(SQUARE_HOUSES[id], door.x + side * (door.width / 2 - 0.01), door.z);
    expect(Math.hypot(hinge.x - x, hinge.z - z)).toBeLessThan(0.001);
    // The way to the door: a wheelchair's width, a metre and a half out.
    for (const out of [0.45, 0.9, 1.4]) {
      const [u, v] = onHouse(SQUARE_HOUSES[id], door.x, out);
      expect(clearance(u, v), `${id} door, ${out} m out`).toBeGreaterThan(0.42);
    }
  });

  it('can travel in the shared batches and stays inside its budget', () => {
    for (const id of IDS)
      for (const { name, g } of layers(id)) {
        expect(g.index!.count, `${id} ${name}`).toBeLessThanOrEqual(34_000);
        const { position } = g.attributes;
        expect(position.count, `${id} ${name}`).toBeLessThanOrEqual(32_767);
        for (const attribute of Object.values(g.attributes))
          expect(attribute.array.every(Number.isFinite), `${id} ${name}`).toBe(true);
      }
    // Houses about 49,000, walls and yards 15,000, and 27,000 for solid goods on the shelves,
    // washing and the way under the post office (finShops), which is all drawn in the same
    // batches. The shops and street furniture these replace cost about 45,000. Leaves and
    // latches cast no shadow of their own.
    // 13,500 of these are the goods and the laid stones of endSquare.
    expect(squareFrontTriangles()).toBeLessThan(112_000);
  });

  it('puts what stands proud at walking height inside a solid', () => {
    for (const id of IDS)
      for (const { name, g } of layers(id)) {
        const at = g.getAttribute('position');
        for (let i = 0; i < at.count; i++) {
          const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
          if (y < 0.05 || y > 1.9 || z < 0.3) continue;
          const held = SQUARE_NEW_SOLIDS.some(
            (s) =>
              s.house === id &&
              x > s.minX - 0.06 &&
              x < s.maxX + 0.06 &&
              z > s.minZ - 0.06 &&
              z < s.maxZ + 0.06
          );
          expect(held, `${id} ${name} at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`).toBe(
            true
          );
        }
      }
  });
});

describe('what it replaces', () => {
  it('takes out what stood in the gap and leaves the stepping stones beyond the arch', () => {
    const g = new PlotGeometry();
    g.box([0.96, 0.032, 1.46], [23.61, 0.016, -2.5], '#999999'); // a stone in the gardens
    g.box([0.96, 0.032, 1.46], [18.97, 0.016, -2.5], '#999999'); // one the flags replace
    g.box([1, 0.9, 0.4], [20, 0.45, -5], '#ff0000'); // a bed where the bookshop stands
    g.box([0.5, 1, 0.5], [17.1, 0.5, -4.4], '#00ff00'); // the urn in the bookshop's doorway
    const out = clearedForFronts(g.finish({ keepIndices: true }));
    const at = out.getAttribute('position');
    const points = Array.from({ length: at.count }, (_, i) => [at.getX(i), at.getY(i), at.getZ(i)]);
    expect(points.filter(([x]) => x > 23)).toHaveLength(36);
    expect(points.filter(([x, , z]) => x < 20 && z > -3.5)).toHaveLength(0);
    // Of the bed only its foot is left, on the ground under the bookshop's floor.
    for (const [, y] of points.filter(([x]) => x > 19.4 && x < 21)) expect(y).toBeLessThan(0.05);
    const zs = points.filter(([x]) => x < 18).map(([, , z]) => z);
    expect(zs).toHaveLength(36);
    expect(Math.min(...zs)).toBeCloseTo(-4.43, 5);
    expect(Math.max(...zs)).toBeCloseTo(-3.93, 5);
  });

  it('draws nothing at all while the switch is off', () => {
    const material = new THREE.MeshStandardMaterial();
    const empty = { body: new THREE.BufferGeometry(), lens: new THREE.BufferGeometry() };
    expect(renderToString(<SquareJoinedFronts passage={empty} passageFinish={material} />)).toBe(
      ''
    );
    expect(renderToString(<TownHallAshlar />)).toBe('');
  });

  it('gives the walking player the new houses only with the switch on', async () => {
    const solids = async (address: string) => {
      window.history.replaceState({}, '', address);
      vi.resetModules();
      const { WALKING_OBSTACLES, walkingObstacleAt } =
        await import('../../../utils/walkingObstacles');
      const mine = WALKING_OBSTACLES.filter(({ id }) => id.startsWith('village-square-'));
      return { mine: mine.length, at: walkingObstacleAt };
    };
    const off = await solids('/?terms=none');
    expect(off.mine).toBe(0);
    const on = await solids('/?terms=F2');
    window.history.replaceState({}, '', '/');
    vi.resetModules();
    // A house whose door opens stands in three pieces round the floor behind it (C15).
    const pieces = SQUARE_NEW_SOLIDS.flatMap((solid) => roundTheLobby(solid.house, solid));
    expect(on.mine).toBe(pieces.length);
    const [bx, bz] = onHouse(SQUARE_HOUSES.books, 0, -1);
    expect(on.at(bx + village[0], bz, 0.3)?.id).toMatch(/^village-square-books(-left|-right)?$/);
    expect(off.at(bx + village[0], bz, 0.3)).toBeNull();
    // Through the arch, from the square to the gardens.
    for (let x = 16; x < 24; x += 0.1) expect(on.at(x + village[0], -2.5, 0.5)).toBeNull();
  });
});

describe('the town hall and the Meadow row', () => {
  it('faces the hall in stone behind its quoins and clear of its glass', () => {
    const g = townHallAshlar();
    // The arches' stones are cut and laid (endSquare).
    expect(g.index!.count / 3).toBeLessThan(6000);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ray = new THREE.Raycaster();
    const meets = (x: number, y: number) => {
      ray.set(new THREE.Vector3(x, y, 8), new THREE.Vector3(0, 0, -1));
      ray.far = 3.2;
      return ray.intersectObject(mesh).map((h) => h.point.z)[0];
    };
    // Through the middle of a window and of the doors, no stone at all.
    for (const [x, y] of [
      [-4.25, 3.3],
      [4.25, 3.3],
      [0, 2],
    ])
      expect(meets(x, y)).toBeUndefined();
    // On the wall it stays behind the quoins (5.030) and before the plaster (5.000).
    for (const [x, y] of [
      [-3.1, 3],
      [3.1, 2.2],
      [1.7, 3],
      [-5, 6],
    ]) {
      expect(meets(x, y)).toBeGreaterThan(5.002);
      expect(meets(x, y)).toBeLessThan(5.03);
    }
  });

  it('lays the Meadow row in courses, on the same ridges and eaves', () => {
    const built = () => {
      const trim = new PlotGeometry();
      const shell = meadowRow(trim);
      const roofs = trim.finish({ keepIndices: true });
      return { triangles: (shell.index!.count + roofs.index!.count) / 3, box: roofs.boundingBox! };
    };
    const plain = built();
    F2.value = 1;
    const tiled = built();
    expect(tiled.triangles - plain.triangles).toBeGreaterThan(4000);
    expect(tiled.triangles).toBeLessThan(32_000);
    expect(tiled.box.max.y).toBeCloseTo(plain.box.max.y, 1);
    expect(tiled.box.min.z).toBeGreaterThan(plain.box.min.z - 0.2);
    expect(tiled.box.max.z).toBeLessThan(plain.box.max.z + 0.2);
  });
});
